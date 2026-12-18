"""
BeeYield Secure Stripe Checkout Sessions & Webhook Endpoint
===========================================================
Provides:
  - GET  /api/v1/stripe/catalog
  - POST /api/v1/stripe/checkout   (and /api/checkout alias)
  - POST /api/v1/stripe/webhook

Security controls:
  - Authoritative server-side catalog & Stripe Price IDs (client cannot tamper with KES prices).
  - Strict quantity (1..100), email, and redirect-URL domain allowlist validation (prevents open redirects).
  - Idempotency-Key forwarding to Stripe to prevent duplicate charges/sessions on retries.
  - Constant-time HMAC-SHA256 Stripe webhook signature verification with replay tolerance (300s).
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._security_guards import strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.stripe_checkout")

STRIPE_API_BASE = "https://api.stripe.com/v1"

STRIPE_CORS_HEADERS: Dict[str, str] = strict_cors_headers(None)
_PROCESSED_STRIPE_WEBHOOK_EVENTS: set[str] = set()

# Authoritative server-side catalog — prices are NEVER trusted from the client.
# IDs match the active BeeYield Stripe products/prices (overridable via env vars for live mode).
HONEY_STRIPE_CATALOG: Dict[str, Dict[str, Any]] = {
    "250g": {
        "sku": "beeyield-acacia-250g",
        "name": "BeeYield Pure Acacia Honey — 250g",
        "size": "250g",
        "currency": "kes",
        "price_kes": 250,
        "unit_amount": 25000,
        "stripe_product_id": os.environ.get("STRIPE_PRODUCT_HONEY_250G", "prod_VmN9YD68pveifE"),
        "stripe_price_id": os.environ.get("STRIPE_PRICE_HONEY_250G", "price_1UkoPOIC5v48Dn1sJauNHsTB"),
    },
    "500g": {
        "sku": "beeyield-acacia-500g",
        "name": "BeeYield Pure Acacia Honey — 500g",
        "size": "500g",
        "currency": "kes",
        "price_kes": 500,
        "unit_amount": 50000,
        "stripe_product_id": os.environ.get("STRIPE_PRODUCT_HONEY_500G", "prod_VmN9ghBTgolgbG"),
        "stripe_price_id": os.environ.get("STRIPE_PRICE_HONEY_500G", "price_1UkoPPIC5v48Dn1svAn9CwbN"),
    },
    "1kg": {
        "sku": "beeyield-acacia-1kg",
        "name": "BeeYield Pure Acacia Honey — 1kg",
        "size": "1kg",
        "currency": "kes",
        "price_kes": 1000,
        "unit_amount": 100000,
        "stripe_product_id": os.environ.get("STRIPE_PRODUCT_HONEY_1KG", "prod_VmN9VdaXzluy6X"),
        "stripe_price_id": os.environ.get("STRIPE_PRICE_HONEY_1KG", "price_1UkoPQIC5v48Dn1srvufwKdY"),
    },
}

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ALLOWED_REDIRECT_HOSTS = {"beeyield.com", "www.beeyield.com", "localhost", "127.0.0.1"}


def _normalize_size_key(raw: str) -> Optional[str]:
    key = (raw or "").strip().lower().replace(" ", "")
    if key in HONEY_STRIPE_CATALOG:
        return key
    for size_key, item in HONEY_STRIPE_CATALOG.items():
        if key in (
            item["sku"].lower(),
            item["stripe_product_id"].lower(),
            item["stripe_price_id"].lower(),
        ):
            return size_key
    # Map shop variant IDs like vh1-1 / vh2-2 / vh3-3
    if key.endswith("-1"):
        return "250g"
    if key.endswith("-2"):
        return "500g"
    if key.endswith("-3"):
        return "1kg"
    return None


def _is_allowed_redirect_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("https", "http"):
        return False
    host = (parsed.hostname or "").lower()
    if not host:
        return False
    if parsed.scheme == "http" and host not in ("localhost", "127.0.0.1"):
        return False
    custom_domain = (os.environ.get("PUBLIC_DOMAIN") or os.environ.get("NEXT_PUBLIC_DOMAIN") or "").strip()
    custom_host = (urlparse(custom_domain).hostname or "").lower() if custom_domain else ""
    allowed = set(_ALLOWED_REDIRECT_HOSTS)
    if custom_host:
        allowed.add(custom_host)
    return host in allowed or host.endswith(".beeyield.com") or host.endswith(".vercel.app")


def _get_public_domain() -> str:
    raw = (
        os.environ.get("PUBLIC_DOMAIN")
        or os.environ.get("NEXT_PUBLIC_DOMAIN")
        or "https://www.beeyield.com"
    ).strip().rstrip("/")
    return raw if raw.startswith(("https://", "http://")) else f"https://{raw}"


def validate_checkout_payload(
    payload: Dict[str, Any],
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[str]]:
    """Validates and normalizes cart/single-item checkout requests against the server catalog."""
    raw_items = payload.get("items")
    if raw_items is None:
        product_ref = str(
            payload.get("size")
            or payload.get("productId")
            or payload.get("product_id")
            or payload.get("variant_id")
            or ""
        )
        if not product_ref:
            return None, "Missing `items` or `size`/`productId` in request body."
        raw_items = [{"size": product_ref, "quantity": payload.get("quantity", 1)}]

    if not isinstance(raw_items, list) or len(raw_items) == 0 or len(raw_items) > 25:
        return None, "`items` must be a non-empty list (max 25 line items)."

    resolved: List[Dict[str, Any]] = []
    for entry in raw_items:
        if not isinstance(entry, dict):
            return None, "Each item must be an object with `size`/`productId` and `quantity`."
        ref = str(
            entry.get("size")
            or entry.get("productId")
            or entry.get("product_id")
            or entry.get("variant_id")
            or ""
        )
        size_key = _normalize_size_key(ref)
        if not size_key:
            return None, f"Unknown honey product or size: '{ref}'. Valid sizes: 250g, 500g, 1kg."

        raw_qty = entry.get("quantity", 1)
        if isinstance(raw_qty, bool) or not isinstance(raw_qty, int) or raw_qty < 1 or raw_qty > 100:
            return None, f"Invalid quantity for {size_key}: must be an integer between 1 and 100."

        cat = HONEY_STRIPE_CATALOG[size_key]
        resolved.append(
            {
                "size": size_key,
                "name": cat["name"],
                "sku": cat["sku"],
                "stripe_product_id": cat["stripe_product_id"],
                "stripe_price_id": cat["stripe_price_id"],
                "price_kes": cat["price_kes"],
                "quantity": raw_qty,
                "subtotal_kes": cat["price_kes"] * raw_qty,
            }
        )

    email = (payload.get("email") or payload.get("customer_email") or "").strip()
    if email and not _EMAIL_RE.match(email):
        return None, "Invalid customer email format."

    return resolved, None


def verify_stripe_webhook_signature(
    payload_bytes: bytes,
    sig_header: str,
    webhook_secret: str,
    tolerance_seconds: int = 300,
    now_ts: Optional[int] = None,
) -> Tuple[bool, str]:
    """Verifies Stripe's `Stripe-Signature` header using constant-time HMAC-SHA256."""
    if not sig_header or not webhook_secret:
        return False, "Missing Stripe-Signature header or webhook secret."

    parts: Dict[str, List[str]] = {}
    for item in sig_header.split(","):
        if "=" in item:
            k, v = item.split("=", 1)
            parts.setdefault(k.strip(), []).append(v.strip())

    timestamps = parts.get("t") or []
    signatures = parts.get("v1") or []
    if not timestamps or not signatures:
        return False, "Malformed Stripe-Signature header."

    try:
        ts = int(timestamps[0])
    except ValueError:
        return False, "Invalid timestamp in Stripe-Signature header."

    current = int(now_ts if now_ts is not None else time.time())
    if abs(current - ts) > tolerance_seconds:
        return False, "Stripe webhook timestamp outside tolerance window."

    signed_payload = f"{ts}.".encode("utf-8") + payload_bytes
    expected = hmac.new(
        webhook_secret.encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    for candidate in signatures:
        if hmac.compare_digest(expected, candidate):
            return True, "ok"
    return False, "Invalid Stripe webhook signature."


async def create_stripe_checkout_session(
    items: List[Dict[str, Any]],
    *,
    customer_email: Optional[str] = None,
    user_id: Optional[str] = None,
    success_url: Optional[str] = None,
    cancel_url: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    secret_key: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """Calls Stripe's /v1/checkout/sessions API with server-validated Price IDs."""
    key = (secret_key if secret_key is not None else os.environ.get("STRIPE_SECRET_KEY", "")).strip()
    if not key or "REPLACE" in key.upper() or not key.startswith(("sk_test_", "sk_live_", "rk_test_", "rk_live_")):
        return None, "Stripe secret key is not configured on the server.", 503

    domain = _get_public_domain()
    final_success = (success_url or f"{domain}/shop?checkout=success&session_id={{CHECKOUT_SESSION_ID}}").strip()
    final_cancel = (cancel_url or f"{domain}/shop?checkout=cancelled").strip()

    if not _is_allowed_redirect_url(final_success) or not _is_allowed_redirect_url(final_cancel):
        return None, "Redirect URLs must belong to an allowed BeeYield domain.", 400

    form_data: Dict[str, str] = {
        "mode": "payment",
        "success_url": final_success,
        "cancel_url": final_cancel,
        "metadata[source]": "beeyield_shop",
        "metadata[currency]": "kes",
    }
    if user_id:
        form_data["metadata[user_id]"] = str(user_id)[:128]
    if customer_email:
        form_data["customer_email"] = customer_email

    total_kes = 0
    for idx, item in enumerate(items):
        form_data[f"line_items[{idx}][price]"] = item["stripe_price_id"]
        form_data[f"line_items[{idx}][quantity]"] = str(item["quantity"])
        form_data[f"metadata[item_{idx}_size]"] = item["size"]
        total_kes += int(item["subtotal_kes"])
    form_data["metadata[total_kes]"] = str(total_kes)

    headers = {"Authorization": f"Bearer {key}"}
    if idempotency_key:
        headers["Idempotency-Key"] = str(idempotency_key)[:255]

    try:
        if client is not None:
            resp = await client.post(
                f"{STRIPE_API_BASE}/checkout/sessions",
                data=form_data,
                headers=headers,
            )
        else:
            async with httpx.AsyncClient(timeout=20.0) as local_client:
                resp = await local_client.post(
                    f"{STRIPE_API_BASE}/checkout/sessions",
                    data=form_data,
                    headers=headers,
                )
    except Exception as exc:
        logger.error("Stripe Checkout Session request failed: %s", exc)
        return None, "Unable to reach Stripe Checkout API.", 502

    if resp.status_code >= 400:
        logger.warning("Stripe API returned %s: %s", resp.status_code, resp.text[:300])
        return None, "Failed to create Stripe Checkout Session.", 502

    session = resp.json()
    return (
        {
            "sessionId": session.get("id"),
            "url": session.get("url"),
            "currency": "kes",
            "total_kes": total_kes,
            "line_items": items,
        },
        None,
        200,
    )


def _supabase_service_config() -> Tuple[str, str]:
    url = (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or os.environ.get("SUPABASE_URL_SHOP")
        or ""
    ).strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_SHOP")
        or ""
    ).strip()
    return url, key


async def mark_supabase_order_paid_from_stripe(order_id: str) -> bool:
    """Mark a Supabase order as paid/processing and decrement variant stock once."""
    clean_id = (order_id or "").strip()
    sb_url, sb_key = _supabase_service_config()
    if not clean_id or not sb_url or not sb_key:
        return False

    headers = {
        "apikey": sb_key,
        "Authorization": f"Bearer {sb_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            o_resp = await client.get(
                f"{sb_url}/rest/v1/orders?id=eq.{quote(clean_id, safe='')}&select=id,status,payment_status&limit=1",
                headers=headers,
            )
            if o_resp.status_code != 200:
                return False
            rows = o_resp.json()
            if not isinstance(rows, list) or not rows:
                return False
            order_row = rows[0]
            was_paid = str(order_row.get("payment_status") or "").strip().lower() == "paid"
            curr_status = str(order_row.get("status") or "pending").strip().lower()

            patch_data: Dict[str, Any] = {"payment_status": "paid"}
            if curr_status in ("", "pending", "processing"):
                patch_data["status"] = "processing"

            upd = await client.patch(
                f"{sb_url}/rest/v1/orders?id=eq.{quote(clean_id, safe='')}",
                json=patch_data,
                headers={**headers, "Prefer": "return=minimal"},
            )
            if upd.status_code >= 400:
                logger.warning("Failed to mark order %s paid (%s): %s", clean_id, upd.status_code, upd.text[:200])
                return False

            if not was_paid:
                it_resp = await client.get(
                    f"{sb_url}/rest/v1/order_items?order_id=eq.{quote(clean_id, safe='')}&select=variant_id,quantity",
                    headers=headers,
                )
                if it_resp.status_code == 200 and isinstance(it_resp.json(), list):
                    for item in it_resp.json():
                        vid = str(item.get("variant_id") or "").strip()
                        qty = int(item.get("quantity") or 0)
                        if not vid or qty <= 0:
                            continue
                        v_resp = await client.get(
                            f"{sb_url}/rest/v1/product_variants?id=eq.{quote(vid, safe='')}&select=id,stock_quantity&limit=1",
                            headers=headers,
                        )
                        if v_resp.status_code == 200 and isinstance(v_resp.json(), list) and v_resp.json():
                            cur_stock = int(v_resp.json()[0].get("stock_quantity") or 0)
                            new_stock = max(0, cur_stock - qty)
                            await client.patch(
                                f"{sb_url}/rest/v1/product_variants?id=eq.{quote(vid, safe='')}",
                                json={"stock_quantity": new_stock, "is_available": new_stock > 0},
                                headers={**headers, "Prefer": "return=minimal"},
                            )
            return True
    except Exception as exc:
        logger.warning("mark_supabase_order_paid_from_stripe error for %s: %s", clean_id, exc)
        return False


async def record_stripe_webhook_event_and_mark_order(event: Dict[str, Any]) -> Dict[str, Any]:
    """
    Idempotently log a verified Stripe webhook event into `stripe_webhook_events`
    and mark any referenced `order_id` as `payment_status='paid'`, `status='processing'`.
    """
    event_id = str(event.get("id") or "").strip()
    event_type = str(event.get("type") or "").strip()
    obj = (event.get("data") or {}).get("object") or {}
    if not isinstance(obj, dict):
        obj = {}
    metadata = obj.get("metadata") if isinstance(obj.get("metadata"), dict) else {}
    order_id = str(metadata.get("order_id") or metadata.get("orderId") or "").strip() or None
    user_id = str(metadata.get("user_id") or metadata.get("userId") or "").strip() or None

    if event_id and event_id in _PROCESSED_STRIPE_WEBHOOK_EVENTS:
        return {"duplicate": True, "order_updated": False, "logged": False}

    sb_url, sb_key = _supabase_service_config()
    logged = False
    if event_id and sb_url and sb_key:
        headers = {
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                chk = await client.get(
                    f"{sb_url}/rest/v1/stripe_webhook_events?event_id=eq.{quote(event_id, safe='')}&select=event_id&limit=1",
                    headers=headers,
                )
                if chk.status_code == 200 and isinstance(chk.json(), list) and len(chk.json()) > 0:
                    if len(_PROCESSED_STRIPE_WEBHOOK_EVENTS) >= 5000:
                        _PROCESSED_STRIPE_WEBHOOK_EVENTS.clear()
                    _PROCESSED_STRIPE_WEBHOOK_EVENTS.add(event_id)
                    return {"duplicate": True, "order_updated": False, "logged": False}

                row: Dict[str, Any] = {
                    "event_id": event_id,
                    "event_type": event_type,
                }
                if order_id and re.fullmatch(
                    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
                    order_id,
                    re.IGNORECASE,
                ):
                    row["order_id"] = order_id
                ins = await client.post(
                    f"{sb_url}/rest/v1/stripe_webhook_events?on_conflict=event_id",
                    json=row,
                    headers={**headers, "Prefer": "resolution=ignore-duplicates,return=minimal"},
                )
                if ins.status_code >= 400:
                    ins = await client.post(
                        f"{sb_url}/rest/v1/stripe_webhook_events",
                        json=row,
                        headers={**headers, "Prefer": "return=minimal"},
                    )
                logged = ins.status_code < 400
        except Exception as exc:
            logger.warning("Failed to record stripe_webhook_events for %s: %s", event_id, exc)

    if event_id:
        if len(_PROCESSED_STRIPE_WEBHOOK_EVENTS) >= 5000:
            _PROCESSED_STRIPE_WEBHOOK_EVENTS.clear()
        _PROCESSED_STRIPE_WEBHOOK_EVENTS.add(event_id)

    order_updated = False
    is_paid_event = (
        event_type == "payment_intent.succeeded"
        or event_type == "checkout.session.async_payment_succeeded"
        or (
            event_type == "checkout.session.completed"
            and str(obj.get("payment_status") or "").strip().lower() in ("paid", "no_payment_required")
        )
    )
    if is_paid_event and order_id:
        order_updated = await mark_supabase_order_paid_from_stripe(order_id)

    return {"duplicate": False, "order_updated": order_updated, "logged": logged}


def register_stripe_checkout_routes(app: FastAPI) -> None:
    @app.get("/api/v1/stripe/catalog")
    @app.get("/api/stripe/catalog")
    async def get_stripe_catalog(request: Request) -> JSONResponse:
        return JSONResponse(
            content={"currency": "kes", "products": list(HONEY_STRIPE_CATALOG.values())},
            headers=strict_cors_headers(request),
        )

    @app.post("/api/v1/stripe/checkout")
    @app.post("/api/checkout")
    async def create_checkout_endpoint(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"error": "Invalid JSON body."},
                headers=cors,
            )

        if not isinstance(payload, dict):
            return JSONResponse(
                status_code=400,
                content={"error": "Request body must be a JSON object."},
                headers=cors,
            )

        items, err = validate_checkout_payload(payload)
        if err or not items:
            return JSONResponse(
                status_code=400,
                content={"error": err or "Invalid checkout items."},
                headers=cors,
            )

        idem_key = request.headers.get("Idempotency-Key") or payload.get("idempotency_key")
        result, stripe_err, status_code = await create_stripe_checkout_session(
            items,
            customer_email=(payload.get("email") or payload.get("customer_email") or "").strip() or None,
            user_id=(payload.get("userId") or payload.get("user_id") or "").strip() or None,
            success_url=payload.get("success_url") or payload.get("successUrl"),
            cancel_url=payload.get("cancel_url") or payload.get("cancelUrl"),
            idempotency_key=str(idem_key) if idem_key else None,
        )
        if stripe_err or not result:
            return JSONResponse(
                status_code=status_code,
                content={"error": stripe_err or "Checkout session creation failed."},
                headers=cors,
            )

        return JSONResponse(content=result, headers=cors)

    @app.post("/api/v1/stripe/webhook")
    @app.post("/api/stripe/webhook")
    async def stripe_webhook_endpoint(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        webhook_secret = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()
        if not webhook_secret:
            return JSONResponse(
                status_code=503,
                content={"error": "STRIPE_WEBHOOK_SECRET is not configured."},
                headers=cors,
            )

        raw_body = await request.body()
        sig = request.headers.get("Stripe-Signature") or request.headers.get("stripe-signature") or ""
        ok, reason = verify_stripe_webhook_signature(raw_body, sig, webhook_secret)
        if not ok:
            logger.warning("Rejected Stripe webhook: %s", reason)
            return JSONResponse(status_code=400, content={"error": reason}, headers=cors)

        try:
            event = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid webhook JSON."}, headers=cors)
        if not isinstance(event, dict):
            return JSONResponse(status_code=400, content={"error": "Invalid webhook payload."}, headers=cors)

        event_type = str(event.get("type") or "")
        event_id = str(event.get("id") or "")
        logger.info("Verified Stripe webhook %s (%s)", event_id, event_type)

        hook_result = await record_stripe_webhook_event_and_mark_order(event)
        if hook_result.get("duplicate"):
            return JSONResponse(
                content={
                    "received": True,
                    "duplicate": True,
                    "event_id": event_id,
                    "type": event_type,
                    "subscription_synced": False,
                },
                headers=cors,
            )

        synced_subscription = False
        if event_type.startswith("customer.subscription.") or event_type in (
            "invoice.payment_failed",
            "invoice.payment_succeeded",
        ):
            try:
                try:
                    from _stripe_subscriptions import sync_subscription_from_stripe_event  # type: ignore
                except ImportError:
                    from api._stripe_subscriptions import sync_subscription_from_stripe_event  # type: ignore
                synced_subscription = await sync_subscription_from_stripe_event(event)
            except Exception as exc:
                logger.warning("Subscription webhook sync error for %s: %s", event_id, exc)

        return JSONResponse(
            content={
                "received": True,
                "duplicate": False,
                "event_id": event_id,
                "type": event_type,
                "order_updated": bool(hook_result.get("order_updated")),
                "subscription_synced": synced_subscription,
            },
            headers=cors,
        )
