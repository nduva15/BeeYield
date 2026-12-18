"""
BeeYield Pattern 2 — Production Stripe Subscription Billing API
===============================================================
Implements recurring customer lifecycle management natively on Vercel FastAPI + Supabase:
  - GET  /api/v1/subscriptions/plans
  - GET  /api/v1/subscriptions/me
  - POST /api/v1/subscriptions/create     (direct PaymentMethod OR hosted Checkout mode=subscription)
  - POST /api/v1/subscriptions/cancel     (graceful cancel_at_period_end=true + ownership check + email)
  - POST /api/v1/subscriptions/reactivate (undo scheduled cancellation before period end)

Security & lifecycle guarantees:
  - Authoritative server-side plan catalog & Stripe Price IDs (zero client price tampering).
  - Verifies Supabase Bearer JWT when provided and enforces strict ownership on cancel/reactivate
    against both Supabase `public.subscriptions` and Stripe `subscription.metadata.user_id`.
  - Forwards `Idempotency-Key` to Stripe to prevent duplicate subscriptions on network retries.
  - Persists & updates `public.subscriptions` via Supabase REST (service role key).
  - Supports webhook synchronization (`sync_subscription_from_stripe_object`) for
    `customer.subscription.created|updated|deleted` and `invoice.payment_failed|succeeded`.
"""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import os
import re
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

logger = logging.getLogger("beeyield.stripe_subscriptions")

STRIPE_API_BASE = "https://api.stripe.com/v1"

SUB_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "https://www.beeyield.com",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
}

try:
    from api._security_guards import strict_cors_headers as _strict_sub_cors  # type: ignore
except ImportError:
    from _security_guards import strict_cors_headers as _strict_sub_cors  # type: ignore

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ALLOWED_REDIRECT_HOSTS = {"beeyield.com", "www.beeyield.com", "localhost", "127.0.0.1"}

# Authoritative BeeYield subscription tiers (KES monthly; Stripe Price IDs overridable via env)
SUBSCRIPTION_PLANS: Dict[str, Dict[str, Any]] = {
    "pro": {
        "tier": "Pro",
        "name": "Precision Pro",
        "price_kes": 2500,
        "currency": "kes",
        "interval": "month",
        "trial_period_days": 14,
        "stripe_price_id": os.environ.get("STRIPE_PRICE_SUB_PRO", "").strip(),
    },
    "enterprise": {
        "tier": "Enterprise",
        "name": "Colony Core",
        "price_kes": 15000,
        "currency": "kes",
        "interval": "month",
        "trial_period_days": 14,
        "stripe_price_id": os.environ.get("STRIPE_PRICE_SUB_ENTERPRISE", "").strip(),
    },
}

# Map Stripe subscription statuses to public.subscriptions CHECK constraint:
# ('active', 'cancelled', 'past_due', 'trialing', 'paused')
_STRIPE_TO_DB_STATUS: Dict[str, str] = {
    "active": "active",
    "trialing": "trialing",
    "past_due": "past_due",
    "unpaid": "past_due",
    "incomplete": "past_due",
    "incomplete_expired": "cancelled",
    "canceled": "cancelled",
    "cancelled": "cancelled",
    "paused": "paused",
}


def _get_stripe_key() -> str:
    return (os.environ.get("STRIPE_SECRET_KEY") or "").strip()


def _get_public_domain() -> str:
    raw = (os.environ.get("PUBLIC_DOMAIN") or os.environ.get("NEXT_PUBLIC_DOMAIN") or "https://www.beeyield.com").strip()
    return raw.rstrip("/")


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
    return host in _ALLOWED_REDIRECT_HOSTS or host.endswith(".beeyield.com") or host.endswith(".vercel.app")


def _get_supabase_admin_config() -> Tuple[str, str]:
    url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    return url, key


def _iso_from_unix(ts: Any) -> Optional[str]:
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
    except Exception:
        return None


def _map_stripe_status(raw_status: str) -> str:
    return _STRIPE_TO_DB_STATUS.get((raw_status or "").strip().lower(), "active")


def resolve_plan(plan_or_price: str) -> Optional[Dict[str, Any]]:
    raw = (plan_or_price or "").strip()
    if not raw:
        return None
    low = raw.lower()
    env_price_map = {
        "pro": os.environ.get("STRIPE_PRICE_SUB_PRO", "").strip(),
        "enterprise": os.environ.get("STRIPE_PRICE_SUB_ENTERPRISE", "").strip(),
    }
    if low in SUBSCRIPTION_PLANS:
        plan = dict(SUBSCRIPTION_PLANS[low])
        if env_price_map.get(low):
            plan["stripe_price_id"] = env_price_map[low]
        return plan
    for key, base_plan in SUBSCRIPTION_PLANS.items():
        plan = dict(base_plan)
        if env_price_map.get(key):
            plan["stripe_price_id"] = env_price_map[key]
        if plan["stripe_price_id"] and raw == plan["stripe_price_id"]:
            return plan
        if low in (plan["tier"].lower(), plan["name"].lower()):
            return plan
    return None


async def verify_supabase_bearer_user(
    authorization_header: str,
    client: Optional[httpx.AsyncClient] = None,
) -> Optional[Dict[str, Any]]:
    """Verify a Supabase JWT via /auth/v1/user and return {id, email}."""
    if not authorization_header or not authorization_header.lower().startswith("bearer "):
        return None
    token = authorization_header[7:].strip()
    if not token:
        return None
    sb_url, sb_key = _get_supabase_admin_config()
    anon_key = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY") or sb_key).strip()
    if not sb_url or not anon_key:
        return None

    headers = {"Authorization": f"Bearer {token}", "apikey": anon_key}
    try:
        if client is not None:
            resp = await client.get(f"{sb_url}/auth/v1/user", headers=headers)
        else:
            async with httpx.AsyncClient(timeout=10.0) as local_client:
                resp = await local_client.get(f"{sb_url}/auth/v1/user", headers=headers)
        if resp.status_code == 200:
            data = resp.json()
            if isinstance(data, dict) and data.get("id"):
                return {"id": str(data["id"]), "email": str(data.get("email") or "").strip()}
    except Exception as exc:
        logger.warning("Supabase JWT verification failed: %s", exc)
    return None


async def _supabase_upsert_subscription(
    *,
    user_id: str,
    stripe_customer_id: str,
    stripe_subscription_id: str,
    status: str,
    cancel_at_period_end: bool = False,
    current_period_start: Optional[str] = None,
    current_period_end: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> bool:
    sb_url, sb_key = _get_supabase_admin_config()
    if not sb_url or not sb_key or not user_id:
        return False

    headers = {
        "apikey": sb_key,
        "Authorization": f"Bearer {sb_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    now_iso = datetime.now(timezone.utc).isoformat()
    row: Dict[str, Any] = {
        "user_id": user_id,
        "stripe_customer_id": stripe_customer_id,
        "stripe_subscription_id": stripe_subscription_id,
        "status": _map_stripe_status(status),
        "cancel_at_period_end": bool(cancel_at_period_end),
        "updated_at": now_iso,
    }
    if current_period_start:
        row["current_period_start"] = current_period_start
    if current_period_end:
        row["current_period_end"] = current_period_end

    try:
        async def _run(c: httpx.AsyncClient) -> bool:
            existing = await c.get(
                f"{sb_url}/rest/v1/subscriptions",
                params={"stripe_subscription_id": f"eq.{stripe_subscription_id}", "select": "id"},
                headers=headers,
            )
            if existing.status_code == 200 and existing.json():
                patch = await c.patch(
                    f"{sb_url}/rest/v1/subscriptions",
                    params={"stripe_subscription_id": f"eq.{stripe_subscription_id}"},
                    json=row,
                    headers=headers,
                )
                return patch.status_code < 400
            ins = await c.post(f"{sb_url}/rest/v1/subscriptions", json=row, headers=headers)
            return ins.status_code < 400

        if client is not None:
            return await _run(client)
        async with httpx.AsyncClient(timeout=12.0) as local_client:
            return await _run(local_client)
    except Exception as exc:
        logger.warning("Supabase subscription upsert failed: %s", exc)
        return False


async def _supabase_get_subscription(
    *,
    stripe_subscription_id: Optional[str] = None,
    user_id: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Optional[Dict[str, Any]]:
    sb_url, sb_key = _get_supabase_admin_config()
    if not sb_url or not sb_key:
        return None
    headers = {"apikey": sb_key, "Authorization": f"Bearer {sb_key}"}
    params: Dict[str, str] = {"select": "*", "order": "updated_at.desc", "limit": "1"}
    if stripe_subscription_id:
        params["stripe_subscription_id"] = f"eq.{stripe_subscription_id}"
    elif user_id:
        params["user_id"] = f"eq.{user_id}"
    else:
        return None

    try:
        if client is not None:
            resp = await client.get(f"{sb_url}/rest/v1/subscriptions", params=params, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=10.0) as local_client:
                resp = await local_client.get(f"{sb_url}/rest/v1/subscriptions", params=params, headers=headers)
        if resp.status_code == 200:
            rows = resp.json()
            if isinstance(rows, list) and rows:
                return rows[0]
    except Exception as exc:
        logger.warning("Supabase subscription lookup failed: %s", exc)
    return None


async def _send_cancellation_email(email: str, period_end_iso: Optional[str]) -> bool:
    resend_key = (os.environ.get("RESEND_API_KEY") or "").strip()
    if not resend_key or not email or not _EMAIL_RE.match(email):
        return False
    from_addr = (os.environ.get("RESEND_FROM_EMAIL") or "BeeYield Billing <billing@beeyield.com>").strip()
    end_str = period_end_iso[:10] if period_end_iso else "the end of your current billing period"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
                json={
                    "from": from_addr,
                    "to": [email],
                    "subject": "BeeYield Subscription Cancellation Scheduled",
                    "html": (
                        f"<p>Your BeeYield subscription is scheduled to cancel at the end of your current billing period "
                        f"(<strong>{end_str}</strong>). You retain full access until then and can reactivate anytime from "
                        f"your BeeYield Dashboard.</p>"
                    ),
                },
            )
            return resp.status_code < 400
    except Exception as exc:
        logger.warning("Cancellation email dispatch failed: %s", exc)
        return False


async def _find_or_create_stripe_customer(
    client: httpx.AsyncClient,
    stripe_key: str,
    *,
    email: str,
    user_id: str,
) -> Tuple[Optional[str], Optional[str]]:
    headers = {"Authorization": f"Bearer {stripe_key}"}
    lst = await client.get(
        f"{STRIPE_API_BASE}/customers",
        params={"email": email, "limit": "1"},
        headers=headers,
    )
    if lst.status_code < 400:
        data = lst.json().get("data") or []
        if data:
            return str(data[0]["id"]), None

    created = await client.post(
        f"{STRIPE_API_BASE}/customers",
        data={"email": email, "metadata[user_id]": user_id},
        headers=headers,
    )
    if created.status_code >= 400:
        logger.warning("Stripe customer create failed (%s): %s", created.status_code, created.text[:250])
        return None, "Failed to create Stripe customer."
    return str(created.json()["id"]), None


async def create_subscription_flow(
    *,
    user_id: str,
    email: str,
    plan_key_or_price_id: str,
    payment_method_id: Optional[str] = None,
    trial_period_days: Optional[int] = 14,
    success_url: Optional[str] = None,
    cancel_url: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """
    Create a recurring Stripe subscription:
      - If `payment_method_id` is supplied: attaches PM, sets default PM, and creates subscription directly
        (Pattern 2 direct flow), persisting to Supabase `public.subscriptions`.
      - If `payment_method_id` is omitted: creates a Stripe Hosted Checkout Session (`mode=subscription`)
        and returns `{checkoutUrl, sessionId}` so the frontend never handles raw card numbers.
    """
    stripe_key = _get_stripe_key()
    if not stripe_key:
        return None, "Stripe is not configured on this server (missing STRIPE_SECRET_KEY).", 503

    if not email or not _EMAIL_RE.match(email):
        return None, "A valid customer email is required.", 400
    if not user_id:
        return None, "Authenticated userId is required.", 401

    plan = resolve_plan(plan_key_or_price_id)
    if not plan:
        return None, "Unknown subscription plan or invalid Stripe priceId.", 400
    price_id = plan["stripe_price_id"]
    if not price_id:
        env_var = "STRIPE_PRICE_SUB_PRO" if plan["tier"] == "Pro" else "STRIPE_PRICE_SUB_ENTERPRISE"
        return None, f"Stripe recurring Price ID is not configured ({env_var}).", 503

    headers = {"Authorization": f"Bearer {stripe_key}"}
    if idempotency_key:
        headers["Idempotency-Key"] = str(idempotency_key)[:255]

    async def _execute(c: httpx.AsyncClient) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
        customer_id, cust_err = await _find_or_create_stripe_customer(c, stripe_key, email=email, user_id=user_id)
        if cust_err or not customer_id:
            return None, cust_err or "Failed to resolve Stripe customer.", 502

        # Branch A: Direct PaymentMethod subscription creation (Pattern 2)
        if payment_method_id:
            pm = payment_method_id.strip()
            attach_resp = await c.post(
                f"{STRIPE_API_BASE}/payment_methods/{pm}/attach",
                data={"customer": customer_id},
                headers={"Authorization": f"Bearer {stripe_key}"},
            )
            if attach_resp.status_code >= 400:
                logger.warning("PM attach failed (%s): %s", attach_resp.status_code, attach_resp.text[:250])
                return None, "Failed to attach payment method to customer.", 402

            upd_resp = await c.post(
                f"{STRIPE_API_BASE}/customers/{customer_id}",
                data={"invoice_settings[default_payment_method]": pm},
                headers={"Authorization": f"Bearer {stripe_key}"},
            )
            if upd_resp.status_code >= 400:
                return None, "Failed to set default payment method.", 502

            sub_form: Dict[str, str] = {
                "customer": customer_id,
                "items[0][price]": price_id,
                "payment_settings[save_default_payment_method]": "on_subscription",
                "metadata[user_id]": user_id,
                "metadata[tier]": plan["tier"],
                "cancel_at_period_end": "false",
            }
            if trial_period_days and int(trial_period_days) > 0:
                sub_form["trial_period_days"] = str(min(90, int(trial_period_days)))

            sub_resp = await c.post(f"{STRIPE_API_BASE}/subscriptions", data=sub_form, headers=headers)
            if sub_resp.status_code >= 400:
                logger.warning("Stripe subscription create failed (%s): %s", sub_resp.status_code, sub_resp.text[:300])
                return None, "Failed to create Stripe subscription.", 502

            sub = sub_resp.json()
            sub_id = str(sub["id"])
            status = str(sub.get("status") or "active")
            period_start = _iso_from_unix(sub.get("current_period_start"))
            period_end = _iso_from_unix(sub.get("current_period_end"))

            persisted = await _supabase_upsert_subscription(
                user_id=user_id,
                stripe_customer_id=customer_id,
                stripe_subscription_id=sub_id,
                status=status,
                cancel_at_period_end=bool(sub.get("cancel_at_period_end", False)),
                current_period_start=period_start,
                current_period_end=period_end,
                client=c,
            )
            return (
                {
                    "subscriptionId": sub_id,
                    "customerId": customer_id,
                    "status": status,
                    "tier": plan["tier"],
                    "currentPeriodEnd": period_end,
                    "cancelAtPeriodEnd": bool(sub.get("cancel_at_period_end", False)),
                    "persisted": persisted,
                },
                None,
                200,
            )

        # Branch B: Hosted Stripe Checkout Session (mode=subscription)
        domain = _get_public_domain()
        final_success = (success_url or f"{domain}/beeyield-dashboard?tab=billing&sub=success&session_id={{CHECKOUT_SESSION_ID}}").strip()
        final_cancel = (cancel_url or f"{domain}/beeyield-dashboard?tab=billing&sub=cancelled").strip()
        if not _is_allowed_redirect_url(final_success) or not _is_allowed_redirect_url(final_cancel):
            return None, "Redirect URLs must belong to an allowed BeeYield domain.", 400

        chk_form: Dict[str, str] = {
            "mode": "subscription",
            "customer": customer_id,
            "success_url": final_success,
            "cancel_url": final_cancel,
            "line_items[0][price]": price_id,
            "line_items[0][quantity]": "1",
            "subscription_data[metadata][user_id]": user_id,
            "subscription_data[metadata][tier]": plan["tier"],
            "metadata[user_id]": user_id,
            "metadata[tier]": plan["tier"],
            "metadata[source]": "beeyield_subscription",
        }
        if trial_period_days and int(trial_period_days) > 0:
            chk_form["subscription_data[trial_period_days]"] = str(min(90, int(trial_period_days)))

        chk_resp = await c.post(f"{STRIPE_API_BASE}/checkout/sessions", data=chk_form, headers=headers)
        if chk_resp.status_code >= 400:
            logger.warning("Stripe subscription checkout failed (%s): %s", chk_resp.status_code, chk_resp.text[:300])
            return None, "Failed to create Stripe Subscription Checkout Session.", 502

        session = chk_resp.json()
        return (
            {
                "mode": "checkout",
                "sessionId": session.get("id"),
                "checkoutUrl": session.get("url"),
                "customerId": customer_id,
                "tier": plan["tier"],
            },
            None,
            200,
        )

    try:
        if client is not None:
            return await _execute(client)
        async with httpx.AsyncClient(timeout=20.0) as local_client:
            return await _execute(local_client)
    except Exception as exc:
        logger.error("Stripe subscription flow error: %s", exc)
        return None, "Unable to reach Stripe Subscription API.", 502


async def update_subscription_cancellation(
    *,
    user_id: str,
    subscription_id: str,
    cancel_at_period_end: bool,
    user_email: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
    """Verify ownership and gracefully cancel (or reactivate) a Stripe subscription."""
    stripe_key = _get_stripe_key()
    if not stripe_key:
        return None, "Stripe is not configured on this server (missing STRIPE_SECRET_KEY).", 503
    if not user_id:
        return None, "Authentication required.", 401
    if not subscription_id or not subscription_id.startswith("sub_"):
        return None, "A valid Stripe subscriptionId (sub_...) is required.", 400

    headers = {"Authorization": f"Bearer {stripe_key}"}

    async def _execute(c: httpx.AsyncClient) -> Tuple[Optional[Dict[str, Any]], Optional[str], int]:
        # 1. Verify ownership via Supabase AND Stripe metadata
        db_sub = await _supabase_get_subscription(stripe_subscription_id=subscription_id, client=c)
        if db_sub and str(db_sub.get("user_id") or "") != str(user_id):
            return None, "Unauthorized: subscription does not belong to this user.", 403

        ret = await c.get(f"{STRIPE_API_BASE}/subscriptions/{subscription_id}", headers=headers)
        if ret.status_code >= 400:
            return None, "Subscription not found in Stripe.", 404
        stripe_sub = ret.json()
        meta_uid = str((stripe_sub.get("metadata") or {}).get("user_id") or "")
        if not db_sub and meta_uid != str(user_id):
            return None, "Unauthorized: subscription ownership could not be verified.", 403
        if meta_uid and meta_uid != str(user_id):
            return None, "Unauthorized: subscription does not belong to this user.", 403

        # 2. Update cancel_at_period_end in Stripe (graceful cancellation)
        upd = await c.post(
            f"{STRIPE_API_BASE}/subscriptions/{subscription_id}",
            data={"cancel_at_period_end": "true" if cancel_at_period_end else "false"},
            headers=headers,
        )
        if upd.status_code >= 400:
            logger.warning("Stripe cancel update failed (%s): %s", upd.status_code, upd.text[:250])
            return None, "Failed to update subscription in Stripe.", 502

        updated = upd.json()
        period_end = _iso_from_unix(updated.get("current_period_end"))
        period_start = _iso_from_unix(updated.get("current_period_start"))
        customer_id = str(updated.get("customer") or "")
        status = str(updated.get("status") or "active")

        # 3. Sync Supabase record
        await _supabase_upsert_subscription(
            user_id=user_id,
            stripe_customer_id=customer_id,
            stripe_subscription_id=subscription_id,
            status=status,
            cancel_at_period_end=bool(updated.get("cancel_at_period_end", cancel_at_period_end)),
            current_period_start=period_start,
            current_period_end=period_end,
            client=c,
        )

        # 4. Send graceful cancellation confirmation email if configured
        email_sent = False
        if cancel_at_period_end and user_email:
            email_sent = await _send_cancellation_email(user_email, period_end)

        return (
            {
                "subscriptionId": subscription_id,
                "status": "cancel_at_period_end" if cancel_at_period_end else status,
                "cancelAtPeriodEnd": bool(updated.get("cancel_at_period_end", cancel_at_period_end)),
                "currentPeriodEnd": period_end,
                "emailSent": email_sent,
            },
            None,
            200,
        )

    try:
        if client is not None:
            return await _execute(client)
        async with httpx.AsyncClient(timeout=20.0) as local_client:
            return await _execute(local_client)
    except Exception as exc:
        logger.error("Stripe cancellation error: %s", exc)
        return None, "Cancellation failed.", 500


async def sync_subscription_from_stripe_event(event: Dict[str, Any]) -> bool:
    """Called by the verified Stripe webhook handler to keep Supabase `public.subscriptions` in sync."""
    event_type = str(event.get("type") or "")
    obj = (event.get("data") or {}).get("object") or {}
    if not isinstance(obj, dict):
        return False

    if event_type in (
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
    ):
        sub_id = str(obj.get("id") or "")
        customer_id = str(obj.get("customer") or "")
        meta = obj.get("metadata") or {}
        user_id = str(meta.get("user_id") or "")
        if not user_id and sub_id:
            existing = await _supabase_get_subscription(stripe_subscription_id=sub_id)
            if existing:
                user_id = str(existing.get("user_id") or "")
        if not sub_id or not user_id:
            return False
        return await _supabase_upsert_subscription(
            user_id=user_id,
            stripe_customer_id=customer_id,
            stripe_subscription_id=sub_id,
            status="cancelled" if event_type == "customer.subscription.deleted" else str(obj.get("status") or "active"),
            cancel_at_period_end=bool(obj.get("cancel_at_period_end", False)),
            current_period_start=_iso_from_unix(obj.get("current_period_start")),
            current_period_end=_iso_from_unix(obj.get("current_period_end")),
        )

    if event_type in ("invoice.payment_failed", "invoice.payment_succeeded"):
        sub_id = str(obj.get("subscription") or "")
        customer_id = str(obj.get("customer") or "")
        if not sub_id:
            return False
        existing = await _supabase_get_subscription(stripe_subscription_id=sub_id)
        if not existing or not existing.get("user_id"):
            return False
        new_status = "past_due" if event_type == "invoice.payment_failed" else "active"
        return await _supabase_upsert_subscription(
            user_id=str(existing["user_id"]),
            stripe_customer_id=customer_id or str(existing.get("stripe_customer_id") or ""),
            stripe_subscription_id=sub_id,
            status=new_status,
            cancel_at_period_end=bool(existing.get("cancel_at_period_end", False)),
        )

    return False


def register_stripe_subscription_routes(app: FastAPI) -> None:
    @app.get("/api/v1/subscriptions/plans")
    @app.get("/api/subscriptions/plans")
    async def get_subscription_plans(request: Request) -> JSONResponse:
        return JSONResponse(
            content={
                "stripeConfigured": bool(_get_stripe_key()),
                "plans": list(SUBSCRIPTION_PLANS.values()),
            },
            headers=_strict_sub_cors(request),
        )

    @app.get("/api/v1/subscriptions/me")
    @app.get("/api/subscriptions/me")
    async def get_my_subscription(request: Request) -> JSONResponse:
        cors = _strict_sub_cors(request)
        auth_user = await verify_supabase_bearer_user(request.headers.get("Authorization", ""))
        if not auth_user:
            return JSONResponse(status_code=401, content={"error": "Unauthorized"}, headers=cors)
        sub = await _supabase_get_subscription(user_id=auth_user["id"])
        return JSONResponse(content={"subscription": sub}, headers=cors)

    @app.post("/api/v1/subscriptions/create")
    @app.post("/api/subscriptions/create")
    async def create_subscription_endpoint(request: Request) -> JSONResponse:
        cors = _strict_sub_cors(request)
        auth_user = await verify_supabase_bearer_user(request.headers.get("Authorization", ""))
        if not auth_user:
            return JSONResponse(status_code=401, content={"error": "Authentication required."}, headers=cors)

        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body."}, headers=cors)
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "Body must be a JSON object."}, headers=cors)

        user_id = str(auth_user["id"]).strip()
        email = str(auth_user.get("email") or payload.get("email") or "").strip()
        plan_or_price = str(payload.get("priceId") or payload.get("price_id") or payload.get("plan") or payload.get("tier") or "").strip()
        pm_id = str(payload.get("paymentMethodId") or payload.get("payment_method_id") or "").strip() or None
        trial_days = payload.get("trialPeriodDays", payload.get("trial_period_days", 14))
        idem_key = request.headers.get("Idempotency-Key") or payload.get("idempotencyKey")

        result, err, code = await create_subscription_flow(
            user_id=user_id,
            email=email,
            plan_key_or_price_id=plan_or_price,
            payment_method_id=pm_id,
            trial_period_days=int(trial_days) if trial_days is not None else 14,
            success_url=payload.get("successUrl") or payload.get("success_url"),
            cancel_url=payload.get("cancelUrl") or payload.get("cancel_url"),
            idempotency_key=str(idem_key) if idem_key else None,
        )
        if err or not result:
            return JSONResponse(status_code=code, content={"error": err or "Subscription creation failed."}, headers=cors)
        return JSONResponse(content=result, headers=cors)

    @app.post("/api/v1/subscriptions/cancel")
    @app.post("/api/subscriptions/cancel")
    async def cancel_subscription_endpoint(request: Request) -> JSONResponse:
        cors = _strict_sub_cors(request)
        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body."}, headers=cors)
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "Body must be a JSON object."}, headers=cors)

        auth_user = await verify_supabase_bearer_user(request.headers.get("Authorization", ""))
        if not auth_user:
            return JSONResponse(status_code=401, content={"error": "Authentication required to cancel a subscription."}, headers=cors)

        sub_id = str(payload.get("subscriptionId") or payload.get("subscription_id") or "").strip()
        result, err, code = await update_subscription_cancellation(
            user_id=auth_user["id"],
            subscription_id=sub_id,
            cancel_at_period_end=True,
            user_email=auth_user.get("email") or payload.get("email"),
        )
        if err or not result:
            return JSONResponse(status_code=code, content={"error": err or "Cancellation failed."}, headers=cors)
        return JSONResponse(content=result, headers=cors)

    @app.post("/api/v1/subscriptions/reactivate")
    @app.post("/api/subscriptions/reactivate")
    async def reactivate_subscription_endpoint(request: Request) -> JSONResponse:
        cors = _strict_sub_cors(request)
        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body."}, headers=cors)
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "Body must be a JSON object."}, headers=cors)

        auth_user = await verify_supabase_bearer_user(request.headers.get("Authorization", ""))
        if not auth_user:
            return JSONResponse(status_code=401, content={"error": "Authentication required."}, headers=cors)

        sub_id = str(payload.get("subscriptionId") or payload.get("subscription_id") or "").strip()
        result, err, code = await update_subscription_cancellation(
            user_id=auth_user["id"],
            subscription_id=sub_id,
            cancel_at_period_end=False,
            user_email=auth_user.get("email"),
        )
        if err or not result:
            return JSONResponse(status_code=code, content={"error": err or "Reactivation failed."}, headers=cors)
        return JSONResponse(content=result, headers=cors)
