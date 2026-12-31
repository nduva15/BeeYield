"""
Vercel-Native Shop Checkout & Order Settlement Endpoints.

Zero imports from /backend (excluded by .vercelignore on Vercel).
Uses Shop Supabase helpers from _shop_ceba, strict CORS/rate-limiting from
_security_guards, and authoritative catalog pricing fallback from _stripe_checkout.

Provides both non-trailing-slash and trailing-slash routes plus OPTIONS handlers:
  - POST /api/v1/shop/checkout/init
  - POST /api/v1/shop/checkout/coupon/validate
  - POST /api/v1/shop/checkout/mpesa-push
  - POST /api/v1/shop/checkout/confirm-mpesa
  - GET  /api/v1/shop/checkout/status/{idempotency_key}
  - POST /api/v1/shop/orders/{order_id}/cancel
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import hashlib
import hmac
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
import httpx

try:
    from api._security_guards import check_rate_limit, strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

try:
    from api._shop_ceba import (  # type: ignore
        extract_bearer_token,
        get_shop_anon_key,
        get_shop_service_role_key,
        get_shop_supabase_url,
        verify_bearer_token,
    )
except ImportError:
    from _shop_ceba import (  # type: ignore
        extract_bearer_token,
        get_shop_anon_key,
        get_shop_service_role_key,
        get_shop_supabase_url,
        verify_bearer_token,
    )

try:
    from api._stripe_checkout import HONEY_STRIPE_CATALOG, _normalize_size_key  # type: ignore
except ImportError:
    from _stripe_checkout import HONEY_STRIPE_CATALOG, _normalize_size_key  # type: ignore

logger = logging.getLogger("beeyield.shop_checkout")

_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def _is_uuid(value: Any) -> bool:
    return bool(value and _UUID_RE.match(str(value).strip()))


def _get_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return (request.client.host if request.client else "") or "unknown"


def _phone_tail(phone_value: Any) -> str:
    digits = "".join(ch for ch in str(phone_value or "") if ch.isdigit())
    return digits[-9:] if len(digits) >= 9 else digits


def _normalize_ke_phone(phone_value: Any) -> str:
    digits = "".join(ch for ch in str(phone_value or "") if ch.isdigit())
    if not digits:
        return ""
    if digits.startswith("0"):
        return "254" + digits[1:]
    if not digits.startswith("254"):
        return "254" + digits
    return digits


_GUEST_ORDER_TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _guest_token_secret() -> bytes:
    secret = (
        os.environ.get("GUEST_ORDER_TOKEN_SECRET")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("JWT_SECRET")
        or "beeyield-guest-order-dev-secret"
    ).strip()
    return secret.encode("utf-8")


def _issue_guest_order_token(order_id: str, phone: Any) -> str:
    exp = int(time.time()) + _GUEST_ORDER_TOKEN_TTL_SECONDS
    tail = _phone_tail(phone)
    payload = f"{order_id}|{tail}|{exp}"
    sig = hmac.new(_guest_token_secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    raw = f"{payload}|{sig}".encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _extract_guest_token(request: Request) -> str:
    return (
        request.headers.get("x-guest-order-token")
        or request.headers.get("X-Guest-Order-Token")
        or request.query_params.get("token")
        or ""
    ).strip()


def _verify_guest_order_token(token: str, order_id: str, order_phone: Any = None) -> bool:
    if not token or not order_id:
        return False
    try:
        padded = token + "=" * ((4 - len(token) % 4) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        parts = decoded.split("|")
        if len(parts) != 4:
            return False
        tok_oid, tok_tail, tok_exp_str, tok_sig = parts
        if tok_oid != str(order_id):
            return False
        if int(tok_exp_str) < int(time.time()):
            return False
        expected_payload = f"{tok_oid}|{tok_tail}|{tok_exp_str}"
        expected_sig = hmac.new(_guest_token_secret(), expected_payload.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(tok_sig, expected_sig):
            return False
        order_tail = _phone_tail(order_phone)
        if order_tail and tok_tail and not hmac.compare_digest(tok_tail, order_tail):
            return False
        return True
    except Exception:
        return False


def _compute_shipping_kes(delivery_method: str, subtotal: float, city: str = "") -> float:
    if delivery_method != "delivery" or subtotal >= 2500.0:
        return 0.0
    city_low = (city or "").strip().lower()
    if "nairobi" in city_low:
        return 250.0
    return 350.0


def _verify_mpesa_callback_origin(request: Request) -> Optional[JSONResponse]:
    cors = strict_cors_headers(request)
    is_prod = (os.environ.get("VERCEL_ENV") or os.environ.get("ENV") or "").strip().lower() in ("production", "prod")
    expected_secret = (os.environ.get("MPESA_WEBHOOK_SECRET") or os.environ.get("MPESA_CALLBACK_TOKEN") or "").strip()
    raw_allowlist = (os.environ.get("MPESA_SAFARICOM_IP_ALLOWLIST") or "").strip()
    allowlist = {ip.strip() for ip in raw_allowlist.split(",") if ip.strip()}

    if not expected_secret and not allowlist:
        if is_prod and (os.environ.get("MPESA_ALLOW_UNSIGNED_CALLBACK") or "").strip().lower() != "true":
            return JSONResponse(status_code=403, content={"detail": "mpesa_callback_security_not_configured"}, headers=cors)
        return None

    if expected_secret:
        auth_header = request.headers.get("authorization") or request.headers.get("Authorization") or ""
        bearer = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        supplied = (
            request.headers.get("x-mpesa-webhook-secret")
            or request.headers.get("x-webhook-secret")
            or bearer
            or request.query_params.get("token")
            or ""
        ).strip()
        if not supplied or not hmac.compare_digest(supplied, expected_secret):
            return JSONResponse(status_code=403, content={"detail": "invalid_mpesa_webhook_secret"}, headers=cors)

    if allowlist:
        source_ip = _get_client_ip(request)
        if source_ip not in allowlist:
            return JSONResponse(status_code=403, content={"detail": "source_ip_not_allowed"}, headers=cors)

    return None


async def _decrement_order_stock_once(order_id: str) -> None:
    """Decrement product_variants.stock_quantity for an order's items once."""
    oi_code, oi_rows = await _shop_rest_request(
        f"order_items?order_id=eq.{quote(order_id, safe='')}&select=variant_id,quantity",
        method="GET",
    )
    if oi_code >= 400 or not isinstance(oi_rows, list):
        return
    for item in oi_rows:
        if not isinstance(item, dict):
            continue
        vid = str(item.get("variant_id") or "").strip()
        qty = int(item.get("quantity") or 0)
        if not _is_uuid(vid) or qty <= 0:
            continue
        v_code, v_rows = await _shop_rest_request(
            f"product_variants?id=eq.{quote(vid, safe='')}&select=stock_quantity&limit=1",
            method="GET",
        )
        if v_code < 400 and isinstance(v_rows, list) and v_rows and isinstance(v_rows[0], dict):
            cur = v_rows[0].get("stock_quantity")
            if cur is not None:
                next_qty = max(0, int(cur) - qty)
                await _shop_rest_request(
                    f"product_variants?id=eq.{quote(vid, safe='')}",
                    method="PATCH",
                    body={"stock_quantity": next_qty},
                    prefer="return=minimal",
                )


def _shop_rest_headers(
    *,
    user_token: Optional[str] = None,
    prefer: Optional[str] = None,
) -> Tuple[str, Dict[str, str]]:
    sb_url = get_shop_supabase_url()
    svc_key = get_shop_service_role_key()
    anon_key = get_shop_anon_key()
    api_key = svc_key or anon_key
    auth_token = svc_key or user_token or anon_key
    headers: Dict[str, str] = {
        "apikey": api_key,
        "Authorization": f"Bearer {auth_token}" if auth_token else "",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return sb_url, headers


async def _shop_rest_request(
    path: str,
    *,
    method: str = "GET",
    body: Any = None,
    user_token: Optional[str] = None,
    prefer: Optional[str] = None,
    timeout: float = 12.0,
) -> Tuple[int, Any]:
    sb_url, headers = _shop_rest_headers(user_token=user_token, prefer=prefer)
    if not sb_url or not headers.get("apikey"):
        return 503, {"detail": "Shop database is not configured."}
    url = f"{sb_url}/rest/v1/{path}"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.request(method, url, json=body, headers=headers)
        if resp.content:
            try:
                data = resp.json()
            except Exception:
                data = resp.text
        else:
            data = None
        return resp.status_code, data
    except Exception as exc:
        logger.warning("[ShopCheckout] Supabase REST error (%s %s): %s", method, path, exc)
        return 502, {"detail": "Unable to reach shop database."}


def _daraja_config() -> Optional[Dict[str, str]]:
    consumer_key = (os.environ.get("MPESA_CONSUMER_KEY") or "").strip()
    consumer_secret = (os.environ.get("MPESA_CONSUMER_SECRET") or "").strip()
    shortcode = (os.environ.get("MPESA_BUSINESS_SHORTCODE") or "").strip()
    passkey = (os.environ.get("MPESA_PASSKEY") or "").strip()
    if not (consumer_key and consumer_secret and shortcode and passkey):
        return None
    env = (os.environ.get("MPESA_ENV") or os.environ.get("MPESA_ENVIRONMENT") or "sandbox").strip().lower()
    base_url = "https://api.safaricom.co.ke" if env in ("production", "prod", "live") else "https://sandbox.safaricom.co.ke"
    callback_url = (
        os.environ.get("MPESA_CALLBACK_URL")
        or "https://www.beeyield.com/api/v1/shop/checkout/callback/mpesa"
    ).strip()
    return {
        "consumer_key": consumer_key,
        "consumer_secret": consumer_secret,
        "shortcode": shortcode,
        "passkey": passkey,
        "base_url": base_url,
        "callback_url": callback_url,
    }


async def _get_daraja_token(cfg: Dict[str, str]) -> Optional[str]:
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"{cfg['base_url']}/oauth/v1/generate?grant_type=client_credentials",
                auth=(cfg["consumer_key"], cfg["consumer_secret"]),
            )
        if resp.status_code == 200:
            data = resp.json()
            return str(data.get("access_token") or "").strip() or None
    except Exception as exc:
        logger.warning("[ShopCheckout] Daraja OAuth error: %s", exc)
    return None


async def _dispatch_daraja_stk_push(
    *,
    phone: str,
    amount: float,
    order_number: str,
    order_id: str,
    idempotency_key: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    cfg = _daraja_config()
    if cfg is None:
        return None, "mpesa_not_configured"
    formatted_phone = _normalize_ke_phone(phone)
    if len(formatted_phone) < 11:
        return None, "invalid_phone"
    access_token = await _get_daraja_token(cfg)
    if not access_token:
        return None, "mpesa_auth_failed"

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    password = base64.b64encode(
        f"{cfg['shortcode']}{cfg['passkey']}{timestamp}".encode("utf-8")
    ).decode("utf-8")
    payload = {
        "BusinessShortCode": cfg["shortcode"],
        "Password": password,
        "Timestamp": timestamp,
        "TransactionType": "CustomerPayBillOnline",
        "Amount": max(1, int(round(amount))),
        "PartyA": formatted_phone,
        "PartyB": cfg["shortcode"],
        "PhoneNumber": formatted_phone,
        "CallBackURL": cfg["callback_url"],
        "AccountReference": str(order_number or order_id)[:12],
        "TransactionDesc": f"BeeYield {order_number}"[:13],
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{cfg['base_url']}/mpesa/stkpush/v1/processrequest",
                json=payload,
                headers={"Authorization": f"Bearer {access_token}"},
            )
        if resp.status_code == 200:
            data = resp.json()
            if str(data.get("ResponseCode")) == "0":
                checkout_id = str(data.get("CheckoutRequestID") or "").strip()
                result = {
                    "success": True,
                    "CheckoutRequestID": checkout_id,
                    "MerchantRequestID": data.get("MerchantRequestID"),
                    "ResponseCode": "0",
                    "CustomerMessage": data.get("CustomerMessage", "STK push sent."),
                    "phone": formatted_phone,
                    "amount": amount,
                    "mode": "live",
                }
                if idempotency_key or checkout_id:
                    await _shop_rest_request(
                        "billing_ledger",
                        method="POST",
                        body={
                            "idempotency_key": idempotency_key or checkout_id,
                            "checkout_request_id": checkout_id,
                            "payment_status": "processing",
                            "amount": str(amount),
                            "currency": "KES",
                            "metadata": {
                                "checkout_request_id": checkout_id,
                                "order_id": order_id,
                                "order_number": order_number,
                                "phone": formatted_phone,
                            },
                        },
                        prefer="return=minimal",
                    )
                return result, None
            logger.warning("[ShopCheckout] Daraja STK rejected: %s", data)
        else:
            logger.warning("[ShopCheckout] Daraja STK HTTP %s: %s", resp.status_code, resp.text[:300])
    except Exception as exc:
        logger.warning("[ShopCheckout] Daraja STK exception: %s", exc)
    return None, "mpesa_stk_failed"


async def _query_daraja_stk_status(checkout_request_id: str) -> Optional[Dict[str, Any]]:
    cfg = _daraja_config()
    if cfg is None or not checkout_request_id:
        return None
    access_token = await _get_daraja_token(cfg)
    if not access_token:
        return None
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    password = base64.b64encode(
        f"{cfg['shortcode']}{cfg['passkey']}{timestamp}".encode("utf-8")
    ).decode("utf-8")
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{cfg['base_url']}/mpesa/stkpushquery/v1/query",
                json={
                    "BusinessShortCode": cfg["shortcode"],
                    "Password": password,
                    "Timestamp": timestamp,
                    "CheckoutRequestID": checkout_request_id,
                },
                headers={"Authorization": f"Bearer {access_token}"},
            )
        if resp.status_code == 200:
            data = resp.json()
            if isinstance(data, dict):
                return data
    except Exception as exc:
        logger.warning("[ShopCheckout] Daraja STK query failed for %s: %s", checkout_request_id, exc)
    return None


async def _validate_coupon_in_supabase(
    code: str,
    total_amount: float,
    *,
    user_token: Optional[str] = None,
) -> Dict[str, Any]:
    normalized = (code or "").strip().upper()
    if not normalized:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "Invalid or expired coupon code.",
        }

    status_code, rows = await _shop_rest_request(
        f"coupons?code=eq.{quote(normalized, safe='')}&limit=1",
        method="GET",
        user_token=user_token,
    )
    if status_code >= 400 or not isinstance(rows, list) or not rows:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "Invalid or expired coupon code.",
        }

    rule = rows[0] if isinstance(rows[0], dict) else {}
    if rule.get("is_active") is False:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "This coupon is no longer active.",
        }

    expires_raw = rule.get("expires_at")
    if expires_raw:
        try:
            exp_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
            if exp_dt < datetime.now(timezone.utc):
                return {
                    "valid": False,
                    "code": normalized,
                    "discount_percent": 0.0,
                    "discount_amount": 0.0,
                    "message": "This coupon has expired.",
                }
        except ValueError:
            pass

    max_uses = rule.get("max_uses")
    uses_count = rule.get("uses_count") or 0
    if max_uses is not None and int(uses_count) >= int(max_uses):
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "This coupon has reached its redemption limit.",
        }

    min_amount = float(rule.get("minimum_amount") or rule.get("min_order_kes") or 0.0)
    discount_pct = float(rule.get("discount_percent") or 0.0)
    fixed_discount = float(rule.get("discount_amount") or 0.0)
    if total_amount < min_amount:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": discount_pct,
            "discount_amount": 0.0,
            "message": f"Coupon requires a minimum cart value of KES {int(min_amount)}.",
        }

    if discount_pct > 0:
        discount_amount = min(total_amount, round((discount_pct / 100.0) * total_amount, 2))
    else:
        discount_amount = min(total_amount, round(max(0.0, fixed_discount), 2))

    return {
        "valid": True,
        "code": normalized,
        "discount_percent": discount_pct,
        "discount_amount": discount_amount,
        "message": f"Coupon {normalized} applied successfully.",
    }


async def _find_order_by_ref(
    order_ref: str,
    *,
    user_token: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    clean_ref = str(order_ref or "").strip()
    if not clean_ref:
        return None
    columns = "id" if _is_uuid(clean_ref) else "order_number"
    cols_to_try = [columns] if columns == "order_number" else ["id", "order_number"]
    for col in cols_to_try:
        status_code, rows = await _shop_rest_request(
            f"orders?{col}=eq.{quote(clean_ref, safe='')}&limit=1",
            method="GET",
            user_token=user_token,
        )
        if status_code < 400 and isinstance(rows, list) and rows:
            if isinstance(rows[0], dict):
                return rows[0]
    return None


async def _authorize_order_access(
    order: Dict[str, Any],
    request: Request,
    *,
    phone: Optional[str] = None,
    require_phone_for_guest: bool = True,
) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    cors = strict_cors_headers(request)
    token = extract_bearer_token(request)
    verified_user = await verify_bearer_token(token) if token else None

    order_user_id = str(order.get("user_id") or "").strip()
    if order_user_id:
        if not verified_user:
            return None, JSONResponse(
                status_code=401,
                content={"detail": "Authentication required"},
                headers=cors,
            )
        if str(verified_user.get("id") or "") != order_user_id:
            return None, JSONResponse(
                status_code=403,
                content={"detail": "Access denied"},
                headers=cors,
            )
        return verified_user, None

    if require_phone_for_guest:
        shipping_addr = order.get("shipping_address") or {}
        order_phone = (
            order.get("mpesa_phone")
            or (shipping_addr.get("mpesa_phone") if isinstance(shipping_addr, dict) else None)
            or (shipping_addr.get("phone") if isinstance(shipping_addr, dict) else None)
        )
        guest_token = _extract_guest_token(request)
        if guest_token and _verify_guest_order_token(guest_token, str(order.get("id") or ""), order_phone):
            return verified_user, None

        req_tail = _phone_tail(phone)
        order_tail = _phone_tail(order_phone)
        if not order_tail or not req_tail or req_tail != order_tail:
            return None, JSONResponse(
                status_code=403,
                content={"detail": "Access denied"},
                headers=cors,
            )
    return verified_user, None


async def _resolve_item_price_and_ids(
    entry: Dict[str, Any],
    *,
    user_token: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    raw_qty = entry.get("quantity")
    if isinstance(raw_qty, bool) or not isinstance(raw_qty, int) or raw_qty < 1 or raw_qty > 999:
        return None, "Invalid quantity: must be an integer between 1 and 999."

    product_id = str(entry.get("product_id") or "").strip()
    variant_id = str(entry.get("variant_id") or "").strip()
    variant_size = str(entry.get("variant_size") or entry.get("size") or "").strip()

    matched_price: Optional[float] = None
    resolved_product_id: Optional[str] = product_id if _is_uuid(product_id) else None
    resolved_variant_id: Optional[str] = variant_id if _is_uuid(variant_id) else None

    if _is_uuid(variant_id):
        v_code, v_rows = await _shop_rest_request(
            f"product_variants?id=eq.{quote(variant_id, safe='')}&select=id,product_id,size,price_kes,stock_quantity,is_available&limit=1",
            method="GET",
            user_token=user_token,
        )
        if v_code < 400 and isinstance(v_rows, list) and v_rows and isinstance(v_rows[0], dict):
            v_row = v_rows[0]
            if v_row.get("is_available") is False:
                return None, f"Selected variant {v_row.get('size') or variant_id} is currently unavailable."
            stock_val = v_row.get("stock_quantity")
            if stock_val is not None and int(stock_val) < raw_qty:
                return None, f"Insufficient stock for variant {v_row.get('size') or variant_id}. Available: {int(stock_val)}."
            p_check_id = str(v_row.get("product_id") or resolved_product_id or "").strip()
            if _is_uuid(p_check_id):
                resolved_product_id = p_check_id
                p_code, p_rows = await _shop_rest_request(
                    f"products?id=eq.{quote(p_check_id, safe='')}&select=id,is_active&limit=1",
                    method="GET",
                    user_token=user_token,
                )
                if p_code < 400 and isinstance(p_rows, list) and p_rows and isinstance(p_rows[0], dict):
                    if p_rows[0].get("is_active") is False:
                        return None, f"Product {p_check_id} is currently inactive."
            price_num = float(v_row.get("price_kes") or 0.0)
            if price_num <= 0:
                return None, f"Invalid price configured for variant {variant_id}."
            matched_price = price_num

    if matched_price is None:
        size_key = (
            _normalize_size_key(variant_id)
            or _normalize_size_key(variant_size)
            or _normalize_size_key(product_id)
        )
        if size_key and size_key in HONEY_STRIPE_CATALOG:
            matched_price = float(HONEY_STRIPE_CATALOG[size_key]["price_kes"])

    if matched_price is None or matched_price <= 0:
        return None, f"Unknown or unavailable product variant: '{variant_id or product_id}'."

    return {
        "product_id": resolved_product_id,
        "variant_id": resolved_variant_id,
        "quantity": raw_qty,
        "unit_price": round(matched_price, 2),
        "line_total": round(matched_price * raw_qty, 2),
    }, None


def register_shop_checkout_routes(app: FastAPI) -> None:
    """Register Vercel-native Shop checkout & order settlement routes."""

    @app.options("/api/v1/shop/checkout/init")
    @app.options("/api/v1/shop/checkout/init/")
    @app.options("/api/v1/shop/checkout/coupon/validate")
    @app.options("/api/v1/shop/checkout/coupon/validate/")
    @app.options("/api/v1/shop/checkout/mpesa-push")
    @app.options("/api/v1/shop/checkout/mpesa-push/")
    @app.options("/api/v1/shop/checkout/confirm-mpesa")
    @app.options("/api/v1/shop/checkout/confirm-mpesa/")
    @app.options("/api/v1/shop/checkout/callback/mpesa")
    @app.options("/api/v1/shop/checkout/callback/mpesa/")
    @app.options("/api/v1/shop/checkout/status/{idempotency_key}")
    @app.options("/api/v1/shop/checkout/status/{idempotency_key}/")
    @app.options("/api/v1/shop/orders/{order_id}")
    @app.options("/api/v1/shop/orders/{order_id}/")
    @app.options("/api/v1/shop/orders/{order_id}/cancel")
    @app.options("/api/v1/shop/orders/{order_id}/cancel/")
    async def shop_checkout_options(request: Request) -> Response:
        return Response(status_code=200, headers=strict_cors_headers(request))

    @app.post("/api/v1/shop/checkout/init")
    @app.post("/api/v1/shop/checkout/init/")
    async def shop_checkout_init(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"shop_checkout_init:{ip}", max_requests=10, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many checkout requests. Please wait a moment."},
                headers=cors,
            )

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"detail": "Request body must be a JSON object."}, headers=cors)

        token = extract_bearer_token(request)
        verified_user = await verify_bearer_token(token) if token else None
        user_id = str(verified_user["id"]).strip() if verified_user and verified_user.get("id") else None

        raw_items = body.get("items")
        if not isinstance(raw_items, list) or len(raw_items) == 0 or len(raw_items) > 50:
            return JSONResponse(
                status_code=400,
                content={"detail": "Order must contain between 1 and 50 items."},
                headers=cors,
            )

        idempotency_key = str(body.get("idempotency_key") or "").strip() or None
        if idempotency_key:
            ex_code, ex_rows = await _shop_rest_request(
                f"orders?idempotency_key=eq.{quote(idempotency_key, safe='')}&select=id,order_number,total_kes,payment_status,status,shipping_address,user_id&limit=1",
                method="GET",
                user_token=token,
            )
            if ex_code < 400 and isinstance(ex_rows, list) and ex_rows and isinstance(ex_rows[0], dict):
                existing = ex_rows[0]
                ex_addr = existing.get("shipping_address") if isinstance(existing.get("shipping_address"), dict) else {}
                ex_phone = ex_addr.get("mpesa_phone") or ex_addr.get("phone") or body.get("mpesa_phone")
                ex_guest_tok = _issue_guest_order_token(str(existing["id"]), ex_phone) if not existing.get("user_id") else None
                return JSONResponse(
                    content={
                        "status": "success",
                        "order_id": existing["id"],
                        "order_number": existing.get("order_number"),
                        "guest_token": ex_guest_tok,
                        "message": "Found existing order for this key (Idempotent recovery).",
                        "payment_info": {},
                    },
                    headers=cors,
                )

        resolved_items: List[Dict[str, Any]] = []
        subtotal = 0.0
        for entry in raw_items:
            if not isinstance(entry, dict):
                return JSONResponse(status_code=400, content={"detail": "Each item must be an object."}, headers=cors)
            resolved, err = await _resolve_item_price_and_ids(entry, user_token=token)
            if err or resolved is None:
                return JSONResponse(status_code=400, content={"detail": err or "Invalid item."}, headers=cors)
            resolved_items.append(resolved)
            subtotal += resolved["line_total"]

        discount = 0.0
        coupon_code = str(body.get("coupon_code") or "").strip().upper()
        if coupon_code:
            coupon_res = await _validate_coupon_in_supabase(coupon_code, subtotal, user_token=token)
            if not coupon_res.get("valid"):
                return JSONResponse(
                    status_code=400,
                    content={"detail": coupon_res.get("message") or "Coupon validation failed."},
                    headers=cors,
                )
            discount = float(coupon_res.get("discount_amount") or 0.0)

        delivery_method = str(body.get("delivery_method") or "delivery").strip().lower()
        if delivery_method not in ("delivery", "pickup"):
            delivery_method = "delivery"
        raw_shipping_pre = body.get("shipping_address")
        ship_city_pre = str((raw_shipping_pre or {}).get("city") or (raw_shipping_pre or {}).get("county") or "") if isinstance(raw_shipping_pre, dict) else ""
        shipping = _compute_shipping_kes(delivery_method, subtotal, ship_city_pre)
        min_total = round(max(0.0, subtotal + shipping - discount), 2)

        raw_client_total = body.get("total_kes")
        if raw_client_total is not None:
            try:
                client_total = float(raw_client_total)
            except (TypeError, ValueError):
                return JSONResponse(status_code=400, content={"detail": "Invalid total_kes value."}, headers=cors)
            if client_total < min_total - 1.0:
                return JSONResponse(
                    status_code=400,
                    content={"detail": f"Price mismatch. Minimum required {min_total}, got {client_total}."},
                    headers=cors,
                )
            # VAT-inclusive honest pricing: allow exact server total or optional tree donation/tip up to +KES 500
            max_allowed = round(min_total + 500.0, 2)
            final_total = round(max(min_total, min(client_total, max_allowed)), 2)
        else:
            final_total = min_total

        payment_method = str(body.get("payment_method") or "mpesa").strip().lower()
        if payment_method not in ("mpesa", "card"):
            payment_method = "mpesa"

        raw_shipping = body.get("shipping_address")
        shipping_address = dict(raw_shipping) if isinstance(raw_shipping, dict) else {}
        shipping_address["delivery_method"] = delivery_method
        shipping_address["shipping_kes"] = shipping
        shipping_address["discount_kes"] = discount
        if coupon_code:
            shipping_address["coupon_code"] = coupon_code
        ref_batch_code = str(body.get("ref_batch_code") or "").strip()[:64] or None
        whatsapp_opt_in = bool(body.get("whatsapp_opt_in"))
        if ref_batch_code:
            shipping_address["ref_batch_code"] = ref_batch_code
        if whatsapp_opt_in:
            shipping_address["whatsapp_opt_in"] = True

        mpesa_phone_raw = (
            body.get("mpesa_phone")
            or shipping_address.get("mpesa_phone")
            or shipping_address.get("phone")
            or ""
        )
        guest_phone_hash = (
            hashlib.sha256(_phone_tail(mpesa_phone_raw).encode("utf-8")).hexdigest()[:32]
            if (not user_id and _phone_tail(mpesa_phone_raw))
            else None
        )

        order_number = f"BY-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
        order_payload: Dict[str, Any] = {
            "user_id": user_id,
            "order_number": order_number,
            "total_kes": final_total,
            "status": "pending",
            "payment_status": "pending",
            "shipping_address": shipping_address,
            "payment_method": payment_method,
            "notes": str(body.get("notes") or "").strip() or None,
            "idempotency_key": idempotency_key,
        }
        extended_order_cols: Dict[str, Any] = {}
        if ref_batch_code:
            extended_order_cols["ref_batch_code"] = ref_batch_code
        if guest_phone_hash:
            extended_order_cols["guest_phone_hash"] = guest_phone_hash
        if whatsapp_opt_in:
            extended_order_cols["whatsapp_opt_in"] = True

        ins_code, ins_data = await _shop_rest_request(
            "orders",
            method="POST",
            body={**order_payload, **extended_order_cols},
            user_token=token,
            prefer="return=representation",
        )
        if ins_code >= 400 and extended_order_cols:
            # Backward-compatible retry if optional PRD #4 columns are not yet migrated
            ins_code, ins_data = await _shop_rest_request(
                "orders",
                method="POST",
                body=order_payload,
                user_token=token,
                prefer="return=representation",
            )
        if ins_code >= 400 or not isinstance(ins_data, list) or not ins_data:
            logger.error("[ShopCheckout] Order insert failed (%s): %s", ins_code, str(ins_data)[:300])
            return JSONResponse(
                status_code=502 if ins_code >= 500 or ins_code == 404 else 400,
                content={"detail": "Could not create order in database."},
                headers=cors,
            )

        order_row = ins_data[0]
        order_id = str(order_row.get("id") or "")
        order_number = str(order_row.get("order_number") or order_number)
        guest_token = _issue_guest_order_token(order_id, mpesa_phone_raw) if not user_id else None

        order_items_payload = [
            {
                "order_id": order_id,
                "product_id": it["product_id"],
                "variant_id": it["variant_id"],
                "quantity": it["quantity"],
                "price_at_purchase": it["unit_price"],
            }
            for it in resolved_items
        ]
        items_code, items_data = await _shop_rest_request(
            "order_items",
            method="POST",
            body=order_items_payload,
            user_token=token,
            prefer="return=minimal",
        )
        if items_code >= 400:
            logger.error("[ShopCheckout] Order items insert failed (%s): %s", items_code, str(items_data)[:300])
            await _shop_rest_request(
                f"orders?id=eq.{quote(order_id, safe='')}",
                method="DELETE",
                user_token=token,
            )
            return JSONResponse(
                status_code=502,
                content={"detail": "Failed to persist order items."},
                headers=cors,
            )

        # Best-effort tracking record creation
        now_iso = datetime.now(timezone.utc).isoformat()
        await _shop_rest_request(
            "order_tracking",
            method="POST",
            body={
                "order_id": order_id,
                "status": "pending",
                "estimated_delivery": None,
                "events": [
                    {
                        "status": "pending",
                        "location": shipping_address.get("city"),
                        "description": "Order received and queued for fulfillment.",
                        "created_at": now_iso,
                    }
                ],
                "created_at": now_iso,
                "updated_at": now_iso,
            },
            user_token=token,
            prefer="return=minimal",
        )

        payment_info: Dict[str, Any] = {}
        checkout_request_id: Optional[str] = None
        if payment_method == "mpesa":
            mpesa_phone = (
                body.get("mpesa_phone")
                or shipping_address.get("mpesa_phone")
                or shipping_address.get("phone")
                or ""
            )
            if _daraja_config() is not None and mpesa_phone:
                stk_res, _stk_err = await _dispatch_daraja_stk_push(
                    phone=str(mpesa_phone),
                    amount=final_total,
                    order_number=order_number,
                    order_id=order_id,
                    idempotency_key=idempotency_key,
                )
                if stk_res:
                    payment_info = stk_res
                    checkout_request_id = stk_res.get("CheckoutRequestID")
                else:
                    payment_info = {
                        "status": "manual_paybill",
                        "message": "Order created. Complete payment via M-Pesa Paybill or retry STK prompt.",
                    }
            else:
                payment_info = {
                    "status": "manual_paybill",
                    "message": "Order created. Complete payment via M-Pesa Paybill or prompt.",
                }

        return JSONResponse(
            content={
                "status": "success",
                "order_id": order_id,
                "order_number": order_number,
                "total_kes": final_total,
                "shipping_kes": shipping,
                "discount_kes": discount,
                "guest_token": guest_token,
                "message": "Order placed successfully.",
                "payment_info": payment_info,
                "checkout_request_id": checkout_request_id,
            },
            headers=cors,
        )

    @app.post("/api/v1/shop/checkout/coupon/validate")
    @app.post("/api/v1/shop/checkout/coupon/validate/")
    async def shop_validate_coupon(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"detail": "Request body must be a JSON object."}, headers=cors)
        code = str(body.get("code") or "").strip()
        try:
            amount = float(body.get("amount") or 0.0)
        except (TypeError, ValueError):
            amount = 0.0
        token = extract_bearer_token(request)
        result = await _validate_coupon_in_supabase(code, max(0.0, amount), user_token=token)
        return JSONResponse(content=result, headers=cors)

    @app.post("/api/v1/shop/checkout/mpesa-push")
    @app.post("/api/v1/shop/checkout/mpesa-push/")
    async def shop_mpesa_push(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"detail": "Request body must be a JSON object."}, headers=cors)

        order_id_in = str(body.get("order_id") or "").strip()
        phone = str(body.get("phone") or "").strip()
        if not order_id_in or not phone:
            return JSONResponse(status_code=400, content={"detail": "order_id and phone are required."}, headers=cors)

        if not check_rate_limit(f"shop_mpesa_push:{order_id_in}:{_phone_tail(phone)}", max_requests=3, window_seconds=300):
            return JSONResponse(
                status_code=429,
                content={"detail": {"error": "rate_limited", "message": "Too many STK push attempts. Please wait a few minutes or check your M-Pesa SMS."}},
                headers=cors,
            )

        order = await _find_order_by_ref(order_id_in)
        if not order:
            return JSONResponse(status_code=404, content={"detail": "Order not found"}, headers=cors)

        _, auth_err = await _authorize_order_access(order, request, phone=phone, require_phone_for_guest=True)
        if auth_err is not None:
            return auth_err

        order_total = float(order.get("total_kes") or 0.0)
        amount = order_total if order_total > 0 else float(body.get("amount") or 0.0)
        stk_res, stk_err = await _dispatch_daraja_stk_push(
            phone=phone,
            amount=amount,
            order_number=str(order.get("order_number") or order_id_in),
            order_id=str(order.get("id") or order_id_in),
            idempotency_key=str(order.get("idempotency_key") or "").strip() or None,
        )
        if stk_res is None:
            if stk_err == "mpesa_not_configured":
                return JSONResponse(
                    status_code=503,
                    content={"detail": {"error": "mpesa_not_configured", "message": "M-Pesa Daraja gateway is not configured."}},
                    headers=cors,
                )
            if stk_err == "invalid_phone":
                return JSONResponse(
                    status_code=400,
                    content={"detail": {"error": "invalid_phone", "message": "Invalid M-Pesa phone number."}},
                    headers=cors,
                )
            return JSONResponse(
                status_code=502,
                content={"detail": {"error": "mpesa_stk_failed", "message": "Unable to dispatch M-Pesa STK push via Daraja."}},
                headers=cors,
            )
        return JSONResponse(content=stk_res, headers=cors)

    @app.post("/api/v1/shop/checkout/confirm-mpesa")
    @app.post("/api/v1/shop/checkout/confirm-mpesa/")
    async def shop_confirm_mpesa(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"detail": "Request body must be a JSON object."}, headers=cors)

        order_id_in = str(body.get("order_id") or "").strip()
        mpesa_code = str(body.get("mpesa_code") or "").strip().upper()
        checkout_req_id = str(body.get("checkout_request_id") or "").strip()
        phone = str(body.get("phone") or "").strip() or None
        if not order_id_in:
            return JSONResponse(status_code=400, content={"detail": "order_id is required."}, headers=cors)

        order = await _find_order_by_ref(order_id_in)
        if not order:
            return JSONResponse(status_code=404, content={"detail": "Order not found"}, headers=cors)

        _, auth_err = await _authorize_order_access(order, request, phone=phone, require_phone_for_guest=True)
        if auth_err is not None:
            return auth_err

        verified_order_id = str(order.get("id") or order_id_in)
        order_number = str(order.get("order_number") or "")
        expected_kes = float(order.get("total_kes") or 0.0)
        if str(order.get("payment_status") or "").strip().lower() == "paid":
            return JSONResponse(
                content={
                    "status": "success",
                    "paid": True,
                    "order_id": verified_order_id,
                    "order_number": order_number,
                    "mpesa_code": order.get("mpesa_code"),
                    "payment_status": "paid",
                    "message": "Payment already confirmed.",
                },
                headers=cors,
            )

        req_id = checkout_req_id or str(order.get("idempotency_key") or "").strip()
        verified_evidence = False
        verified_code = mpesa_code

        # 1. Check billing_ledger for settled STK or C2B transaction
        ledger_tx: Optional[Dict[str, Any]] = None
        if req_id:
            l_code, l_rows = await _shop_rest_request(
                f"billing_ledger?checkout_request_id=eq.{quote(req_id, safe='')}&limit=1",
                method="GET",
            )
            if l_code < 400 and isinstance(l_rows, list) and l_rows and isinstance(l_rows[0], dict):
                ledger_tx = l_rows[0]
            else:
                l_code2, l_rows2 = await _shop_rest_request(
                    f"billing_ledger?idempotency_key=eq.{quote(req_id, safe='')}&limit=1",
                    method="GET",
                )
                if l_code2 < 400 and isinstance(l_rows2, list) and l_rows2 and isinstance(l_rows2[0], dict):
                    ledger_tx = l_rows2[0]
        if ledger_tx is None and mpesa_code:
            l_code3, l_rows3 = await _shop_rest_request(
                f"billing_ledger?trans_id=eq.{quote(mpesa_code, safe='')}&limit=1",
                method="GET",
            )
            if l_code3 < 400 and isinstance(l_rows3, list) and l_rows3 and isinstance(l_rows3[0], dict):
                ledger_tx = l_rows3[0]

        if ledger_tx and str(ledger_tx.get("payment_status") or "").strip().lower() in ("completed", "paid"):
            meta = ledger_tx.get("metadata") if isinstance(ledger_tx.get("metadata"), dict) else {}
            ledger_order_id = str(meta.get("order_id") or ledger_tx.get("routing_target_id") or "").strip()
            ledger_bill_ref = str(ledger_tx.get("bill_ref_number") or "").strip()
            ledger_amt = float(ledger_tx.get("amount") or 0.0)
            order_matches = (
                (ledger_order_id and ledger_order_id == verified_order_id)
                or (order_number and ledger_bill_ref in (order_number, f"ORD:{order_number}"))
            )
            if order_matches and (expected_kes <= 0 or ledger_amt >= expected_kes - 1.0):
                verified_evidence = True
                verified_code = str(ledger_tx.get("trans_id") or verified_code or req_id).strip().upper()

        # 2. Check mpesa_c2b_audit_logs for processed C2B transaction
        if not verified_evidence and mpesa_code:
            a_code, a_rows = await _shop_rest_request(
                f"mpesa_c2b_audit_logs?trans_id=eq.{quote(mpesa_code, safe='')}&disposition=eq.processed&limit=1",
                method="GET",
            )
            if a_code < 400 and isinstance(a_rows, list) and a_rows and isinstance(a_rows[0], dict):
                arow = a_rows[0]
                matched_id = str(arow.get("matched_entity_id") or "").strip()
                bill_ref = str(arow.get("bill_ref_number") or "").strip()
                a_amt = float(arow.get("amount") or 0.0)
                if (
                    (matched_id == verified_order_id or (order_number and bill_ref in (order_number, f"ORD:{order_number}")))
                    and (expected_kes <= 0 or a_amt >= expected_kes - 1.0)
                ):
                    verified_evidence = True
                    verified_code = mpesa_code

        # 3. Query Daraja STK Query API when credentials & checkout_request_id exist
        if not verified_evidence and req_id:
            daraja_q = await _query_daraja_stk_status(req_id)
            if (
                isinstance(daraja_q, dict)
                and str(daraja_q.get("ResponseCode")) == "0"
                and str(daraja_q.get("ResultCode")) == "0"
            ):
                verified_evidence = True
                verified_code = verified_code or req_id

        if not verified_evidence:
            return JSONResponse(
                status_code=400,
                content={
                    "detail": "M-Pesa settlement not yet verified. Complete the STK PIN prompt or wait for Safaricom confirmation.",
                },
                headers=cors,
            )

        patch_code, _ = await _shop_rest_request(
            f"orders?id=eq.{quote(verified_order_id, safe='')}",
            method="PATCH",
            body={
                "payment_status": "paid",
                "status": "processing",
                "mpesa_code": verified_code,
            },
            prefer="return=minimal",
        )
        if patch_code >= 400:
            return JSONResponse(
                status_code=502,
                content={"detail": "Verified M-Pesa payment could not be recorded on order."},
                headers=cors,
            )

        return JSONResponse(
            content={
                "status": "completed",
                "paid": True,
                "order_id": verified_order_id,
                "order_number": order_number,
                "mpesa_code": verified_code,
                "payment_status": "paid",
                "message": f"M-Pesa payment confirmed (Ref: {verified_code})",
            },
            headers=cors,
        )

    @app.get("/api/v1/shop/checkout/status/{idempotency_key}")
    @app.get("/api/v1/shop/checkout/status/{idempotency_key}/")
    async def shop_checkout_status(request: Request, idempotency_key: str) -> JSONResponse:
        cors = strict_cors_headers(request)
        key = str(idempotency_key or "").strip()
        phone = request.query_params.get("phone")
        if not key:
            return JSONResponse(status_code=400, content={"detail": "Missing status key."}, headers=cors)

        order: Optional[Dict[str, Any]] = None
        for col in (("id", "order_number", "idempotency_key") if _is_uuid(key) else ("order_number", "idempotency_key")):
            st_code, rows = await _shop_rest_request(
                f"orders?{col}=eq.{quote(key, safe='')}&limit=1",
                method="GET",
            )
            if st_code < 400 and isinstance(rows, list) and rows and isinstance(rows[0], dict):
                order = rows[0]
                break

        if order is not None:
            _, auth_err = await _authorize_order_access(order, request, phone=phone, require_phone_for_guest=True)
            if auth_err is not None:
                return auth_err
            pay_status = str(order.get("payment_status") or "pending").strip().lower()
            is_paid = pay_status in ("paid", "completed", "settled")
            return JSONResponse(
                content={
                    "status": "completed" if is_paid else pay_status,
                    "paid": is_paid,
                    "order_id": order.get("id"),
                    "order_number": order.get("order_number"),
                    "amount": float(order.get("total_kes") or 0.0),
                    "mpesa_code": order.get("mpesa_code"),
                },
                headers=cors,
            )

        ledger: Optional[Dict[str, Any]] = None
        for col in ("idempotency_key", "checkout_request_id"):
            st_code, rows = await _shop_rest_request(
                f"billing_ledger?{col}=eq.{quote(key, safe='')}&limit=1",
                method="GET",
            )
            if st_code < 400 and isinstance(rows, list) and rows and isinstance(rows[0], dict):
                ledger = rows[0]
                break

        if ledger is not None:
            meta = ledger.get("metadata") if isinstance(ledger.get("metadata"), dict) else {}
            tx_uid = str(ledger.get("user_id") or meta.get("user_id") or "").strip()
            token = extract_bearer_token(request)
            verified_user = await verify_bearer_token(token) if token else None
            if tx_uid:
                if not verified_user:
                    return JSONResponse(status_code=401, content={"detail": "Authentication required"}, headers=cors)
                if str(verified_user.get("id") or "") != tx_uid:
                    return JSONResponse(status_code=403, content={"detail": "Access denied"}, headers=cors)
            else:
                tx_phone = _phone_tail(meta.get("phone") or ledger.get("msisdn_normalized"))
                req_phone = _phone_tail(phone)
                if not verified_user and (not tx_phone or not req_phone or tx_phone != req_phone):
                    return JSONResponse(status_code=403, content={"detail": "Access denied"}, headers=cors)
            pay_status = str(ledger.get("payment_status") or "pending").strip().lower()
            is_paid = pay_status in ("paid", "completed", "settled")
            return JSONResponse(
                content={
                    "status": "completed" if is_paid else pay_status,
                    "paid": is_paid,
                    "order_id": meta.get("order_id"),
                    "order_number": meta.get("order_number"),
                    "amount": float(ledger.get("amount") or 0.0),
                    "mpesa_code": ledger.get("trans_id"),
                },
                headers=cors,
            )

        token = extract_bearer_token(request)
        verified_user = await verify_bearer_token(token) if token else None
        if not verified_user and not _phone_tail(phone):
            return JSONResponse(status_code=401, content={"detail": "Authentication required"}, headers=cors)
        return JSONResponse(content={"status": "pending", "paid": False}, headers=cors)

    @app.post("/api/v1/shop/checkout/callback/mpesa")
    @app.post("/api/v1/shop/checkout/callback/mpesa/")
    async def shop_mpesa_callback(request: Request) -> JSONResponse:
        """Vercel-native Safaricom Daraja STK Push callback handler."""
        cors = strict_cors_headers(request)
        origin_err = _verify_mpesa_callback_origin(request)
        if origin_err is not None:
            return origin_err

        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"ResultCode": 1, "ResultDesc": "Invalid JSON"}, headers=cors)
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"ResultCode": 1, "ResultDesc": "Invalid payload"}, headers=cors)

        stk = (payload.get("Body") or {}).get("stkCallback") or {}
        checkout_id = str(stk.get("CheckoutRequestID") or "").strip()
        res_code = stk.get("ResultCode")
        if not checkout_id:
            return JSONResponse(status_code=400, content={"ResultCode": 1, "ResultDesc": "Missing CheckoutRequestID"}, headers=cors)

        mpesa_code: Optional[str] = None
        cb_amount: Optional[float] = None
        items = (stk.get("CallbackMetadata") or {}).get("Item") or []
        if isinstance(items, list):
            for it in items:
                if not isinstance(it, dict):
                    continue
                if it.get("Name") == "MpesaReceiptNumber" and it.get("Value"):
                    mpesa_code = str(it.get("Value")).strip().upper()
                elif it.get("Name") == "Amount" and it.get("Value") is not None:
                    try:
                        cb_amount = float(it["Value"])
                    except (TypeError, ValueError):
                        pass

        is_success = str(res_code) == "0"
        ledger_patch: Dict[str, Any] = {"payment_status": "completed" if is_success else "failed"}
        if mpesa_code:
            ledger_patch["trans_id"] = mpesa_code
        await _shop_rest_request(
            f"billing_ledger?checkout_request_id=eq.{quote(checkout_id, safe='')}",
            method="PATCH",
            body=ledger_patch,
            prefer="return=minimal",
        )

        l_code, l_rows = await _shop_rest_request(
            f"billing_ledger?checkout_request_id=eq.{quote(checkout_id, safe='')}&limit=1",
            method="GET",
        )
        order_id: Optional[str] = None
        if l_code < 400 and isinstance(l_rows, list) and l_rows and isinstance(l_rows[0], dict):
            meta = l_rows[0].get("metadata") if isinstance(l_rows[0].get("metadata"), dict) else {}
            order_id = str(meta.get("order_id") or l_rows[0].get("routing_target_id") or "").strip() or None

        if order_id and is_success:
            order = await _find_order_by_ref(order_id)
            if order:
                expected_kes = float(order.get("total_kes") or 0.0)
                if cb_amount is not None and expected_kes > 0 and cb_amount < (expected_kes - 1.0):
                    logger.warning("[ShopCheckout] Callback amount mismatch for %s: got %s expected %s", order_id, cb_amount, expected_kes)
                    return JSONResponse(status_code=200, content={"ResultCode": 0, "ResultDesc": "Amount mismatch logged"}, headers=cors)

                already_decremented = bool(order.get("stock_decremented")) or str(order.get("payment_status") or "").lower() == "paid"
                order_patch: Dict[str, Any] = {
                    "payment_status": "paid",
                    "status": "processing" if str(order.get("status") or "pending").lower() in ("", "pending", "processing") else order.get("status"),
                }
                if mpesa_code:
                    order_patch["mpesa_code"] = mpesa_code
                # Atomic conditional flip if stock_decremented column exists; fallback gracefully
                patch_code, _ = await _shop_rest_request(
                    f"orders?id=eq.{quote(str(order['id']), safe='')}",
                    method="PATCH",
                    body={**order_patch, "stock_decremented": True},
                    prefer="return=minimal",
                )
                if patch_code >= 400:
                    await _shop_rest_request(
                        f"orders?id=eq.{quote(str(order['id']), safe='')}",
                        method="PATCH",
                        body=order_patch,
                        prefer="return=minimal",
                    )
                if not already_decremented:
                    await _decrement_order_stock_once(str(order["id"]))

        return JSONResponse(
            status_code=200,
            content={"ResultCode": 0, "ResultDesc": "Accepted", "order_id": order_id, "paid": is_success},
            headers=cors,
        )

    @app.get("/api/v1/shop/orders/{order_id}")
    @app.get("/api/v1/shop/orders/{order_id}/")
    async def shop_get_order(request: Request, order_id: str) -> JSONResponse:
        """Fetch an order for authenticated owner OR valid guest X-Guest-Order-Token."""
        cors = strict_cors_headers(request)
        order = await _find_order_by_ref(order_id)
        if not order:
            return JSONResponse(status_code=404, content={"detail": "Order not found"}, headers=cors)

        order_uid = str(order.get("user_id") or "").strip()
        if order_uid:
            _, auth_err = await _authorize_order_access(order, request, require_phone_for_guest=False)
            if auth_err is not None:
                return auth_err
        else:
            guest_token = _extract_guest_token(request)
            shipping_addr = order.get("shipping_address") if isinstance(order.get("shipping_address"), dict) else {}
            order_phone = order.get("mpesa_phone") or shipping_addr.get("mpesa_phone") or shipping_addr.get("phone")
            if not _verify_guest_order_token(guest_token, str(order.get("id") or ""), order_phone):
                return JSONResponse(status_code=401, content={"detail": "Valid guest order token required"}, headers=cors)

        real_id = str(order.get("id") or order_id)
        oi_code, oi_rows = await _shop_rest_request(
            f"order_items?order_id=eq.{quote(real_id, safe='')}&select=*,product:products(*),variant:product_variants(*)",
            method="GET",
        )
        tr_code, tr_rows = await _shop_rest_request(
            f"order_tracking?order_id=eq.{quote(real_id, safe='')}&limit=1",
            method="GET",
        )
        enriched = dict(order)
        enriched["items"] = oi_rows if (oi_code < 400 and isinstance(oi_rows, list)) else []
        if tr_code < 400 and isinstance(tr_rows, list) and tr_rows:
            enriched["tracking"] = tr_rows[0]
        return JSONResponse(content=enriched, headers=cors)

    @app.post("/api/v1/shop/orders/{order_id}/cancel")
    @app.post("/api/v1/shop/orders/{order_id}/cancel/")
    async def shop_cancel_order(request: Request, order_id: str) -> JSONResponse:
        cors = strict_cors_headers(request)
        token = extract_bearer_token(request)
        verified_user = await verify_bearer_token(token) if token else None
        if not verified_user or not verified_user.get("id"):
            return JSONResponse(status_code=401, content={"detail": "Authentication required"}, headers=cors)
        uid = str(verified_user["id"]).strip()

        order = await _find_order_by_ref(order_id, user_token=token)
        if not order:
            return JSONResponse(status_code=404, content={"detail": "Order not found"}, headers=cors)

        order_uid = str(order.get("user_id") or "").strip()
        if not order_uid or order_uid != uid:
            return JSONResponse(status_code=403, content={"detail": "Access denied"}, headers=cors)

        cur_status = str(order.get("status") or "").strip().lower()
        if cur_status in ("shipped", "delivered", "completed", "cancelled"):
            return JSONResponse(
                status_code=400,
                content={"detail": f"Cannot cancel order in '{cur_status}' status."},
                headers=cors,
            )

        real_id = str(order.get("id") or order_id)
        patch_code, patch_data = await _shop_rest_request(
            f"orders?id=eq.{quote(real_id, safe='')}",
            method="PATCH",
            body={"status": "cancelled"},
            user_token=token,
            prefer="return=representation",
        )
        if patch_code >= 400:
            return JSONResponse(status_code=502, content={"detail": "Failed to cancel order."}, headers=cors)

        updated = dict(order)
        if isinstance(patch_data, list) and patch_data and isinstance(patch_data[0], dict):
            updated = patch_data[0]
        else:
            updated["status"] = "cancelled"
        return JSONResponse(content=updated, headers=cors)
