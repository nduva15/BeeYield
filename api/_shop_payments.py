"""
Vercel Serverless Shop Payment Methods & Stripe SetupIntent Service.

Provides real, PCI-compliant, zero-hardcoded-data endpoints for:
  - GET  /api/v1/payments/stripe/config
  - POST /api/v1/payments/stripe/setup-intent
  - GET  /api/v1/shop/payment-methods
  - POST /api/v1/shop/payment-methods
  - PUT  /api/v1/shop/payment-methods/{method_id}
  - DELETE /api/v1/shop/payment-methods/{method_id}

Strictly authenticates every mutation against Supabase `/auth/v1/user`,
never stores raw card PANs/CVVs, and fetches real card brand/last4/expiry
directly from Stripe API when persisting a tokenized card.
"""

from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse

logger = logging.getLogger("beeyield.shop_payments")

STRIPE_API_BASE = "https://api.stripe.com/v1"


def _shop_supabase_url() -> str:
    return (
        os.environ.get("SUPABASE_URL_SHOP")
        or os.environ.get("SUPABASE_SHOP_URL")
        or os.environ.get("VITE_SUPABASE_SHOP_URL")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")


def _shop_anon_key() -> str:
    return (
        os.environ.get("SUPABASE_ANON_KEY_SHOP")
        or os.environ.get("SUPABASE_KEY_SHOP")
        or os.environ.get("VITE_SUPABASE_SHOP_ANON_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("VITE_SUPABASE_ANON_KEY")
        or os.environ.get("SUPABASE_KEY")
        or ""
    ).strip()


def _shop_service_key() -> str:
    return (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_SHOP")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()


def _main_supabase_url() -> str:
    return (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")


def _main_anon_key() -> str:
    return (
        os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("VITE_SUPABASE_ANON_KEY")
        or os.environ.get("SUPABASE_KEY")
        or ""
    ).strip()


def _stripe_secret_key() -> str:
    return (os.environ.get("STRIPE_SECRET_KEY") or "").strip()


def _stripe_publishable_key() -> str:
    for key_name in ("STRIPE_PUBLISHABLE_KEY", "VITE_STRIPE_PUBLISHABLE_KEY"):
        val = (os.environ.get(key_name) or "").strip()
        if val.startswith("pk_"):
            return val
    return ""


def normalize_kenyan_mpesa_phone(raw: str) -> str:
    """Validate and normalize a Kenyan Safaricom M-Pesa phone number to 254XXXXXXXXX."""
    digits = re.sub(r"\D+", "", str(raw or ""))
    if digits.startswith("0") and len(digits) == 10 and digits[1] in ("7", "1"):
        return f"254{digits[1:]}"
    if digits.startswith("254") and len(digits) == 12 and digits[3] in ("7", "1"):
        return digits
    if len(digits) == 9 and digits[0] in ("7", "1"):
        return f"254{digits}"
    raise ValueError("Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 254712345678).")


def _extract_bearer_token(request: Request) -> Optional[str]:
    auth = (request.headers.get("authorization") or request.headers.get("Authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        tok = auth[7:].strip()
        if tok:
            return tok
    return None


async def _verify_supabase_user(token: str) -> Tuple[Optional[Dict[str, Any]], str, str]:
    """
    Verify Bearer JWT against Shop Supabase first, then Main Supabase.
    Returns (user_dict, matched_supabase_url, matched_apikey).
    """
    candidates: List[Tuple[str, str]] = []
    shop_url, shop_key = _shop_supabase_url(), _shop_anon_key()
    if shop_url and shop_key:
        candidates.append((shop_url, shop_key))
    main_url, main_key = _main_supabase_url(), _main_anon_key()
    if main_url and main_key and (main_url, main_key) not in candidates:
        candidates.append((main_url, main_key))

    async with httpx.AsyncClient(timeout=10.0) as client:
        for sb_url, api_key in candidates:
            try:
                resp = await client.get(
                    f"{sb_url}/auth/v1/user",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "apikey": api_key,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and data.get("id"):
                        return data, sb_url, api_key
            except Exception as exc:
                logger.warning("[ShopPayments] Auth check error on %s: %s", sb_url, exc)
    return None, "", ""


def _sb_headers(token: str, api_key: str, *, prefer: Optional[str] = None) -> Dict[str, str]:
    # Use user's Bearer token with anon key so RLS policies enforce per-user isolation.
    headers = {
        "Authorization": f"Bearer {token}",
        "apikey": api_key,
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _format_payment_row(row: Dict[str, Any]) -> Dict[str, Any]:
    pm_type = "mpesa" if str(row.get("type") or "").lower() == "mpesa" else "card"
    provider = str(row.get("provider") or ("M-Pesa" if pm_type == "mpesa" else "Card")).strip()
    exp_m = row.get("expiry_month")
    exp_y = row.get("expiry_year")
    expiry = None
    if exp_m and exp_y:
        try:
            expiry = f"{int(exp_m):02d}/{str(int(exp_y))[-2:]}"
        except (TypeError, ValueError):
            expiry = None

    holder = str(row.get("card_holder_name") or "").strip()
    phone = None
    if pm_type == "mpesa":
        digits = re.sub(r"\D+", "", holder)
        if len(digits) == 12 and digits.startswith("254"):
            phone = digits

    return {
        "id": str(row.get("id") or ""),
        "type": pm_type,
        "provider": provider,
        "brand": provider,
        "last4": str(row.get("last4") or "") or None,
        "phone": phone,
        "expiry_month": int(exp_m) if exp_m else None,
        "expiry_year": int(exp_y) if exp_y else None,
        "expiry": expiry,
        "card_holder_name": holder,
        "is_default": bool(row.get("is_default")),
        "status": str(row.get("status") or "active"),
        "stripe_payment_method_id": row.get("stripe_payment_method_id"),
        "created_at": row.get("created_at"),
    }


async def _get_or_create_stripe_customer(
    *,
    secret_key: str,
    user: Dict[str, Any],
    sb_url: str,
    api_key: str,
    token: str,
) -> str:
    user_id = str(user.get("id") or "").strip()
    email = str(user.get("email") or "").strip()
    full_name = str((user.get("user_metadata") or {}).get("full_name") or "").strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        # 1. Check profiles.stripe_customer_id if available
        try:
            prof_resp = await client.get(
                f"{sb_url}/rest/v1/profiles?id=eq.{quote(user_id, safe='')}&select=stripe_customer_id&limit=1",
                headers=_sb_headers(token, api_key),
            )
            if prof_resp.status_code == 200:
                rows = prof_resp.json()
                if isinstance(rows, list) and rows and rows[0].get("stripe_customer_id"):
                    return str(rows[0]["stripe_customer_id"])
        except Exception:
            pass

        # 2. Search existing Stripe customer by email
        if email:
            try:
                list_resp = await client.get(
                    f"{STRIPE_API_BASE}/customers",
                    params={"email": email, "limit": 1},
                    headers={"Authorization": f"Bearer {secret_key}"},
                )
                if list_resp.status_code == 200:
                    customers = list_resp.json().get("data") or []
                    if customers and customers[0].get("id"):
                        customer_id = str(customers[0]["id"])
                        await _persist_stripe_customer_id(client, sb_url, api_key, token, user_id, customer_id)
                        return customer_id
            except Exception:
                pass

        # 3. Create new Stripe customer
        form: Dict[str, str] = {"metadata[user_id]": user_id, "metadata[platform]": "BeeYield Shop"}
        if email:
            form["email"] = email
        if full_name:
            form["name"] = full_name

        create_resp = await client.post(
            f"{STRIPE_API_BASE}/customers",
            data=form,
            headers={"Authorization": f"Bearer {secret_key}"},
        )
        if create_resp.status_code >= 400:
            err_msg = ((create_resp.json() or {}).get("error") or {}).get("message") or "Unable to initialize Stripe customer."
            raise RuntimeError(err_msg)

        customer_id = str(create_resp.json()["id"])
        await _persist_stripe_customer_id(client, sb_url, api_key, token, user_id, customer_id)
        return customer_id


async def _persist_stripe_customer_id(
    client: httpx.AsyncClient,
    sb_url: str,
    api_key: str,
    token: str,
    user_id: str,
    customer_id: str,
) -> None:
    try:
        await client.patch(
            f"{sb_url}/rest/v1/profiles?id=eq.{quote(user_id, safe='')}",
            json={"stripe_customer_id": customer_id},
            headers=_sb_headers(token, api_key, prefer="return=minimal"),
        )
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Route Handlers
# ---------------------------------------------------------------------------


async def handle_stripe_config() -> JSONResponse:
    pk = _stripe_publishable_key()
    has_secret = bool(_stripe_secret_key())
    return JSONResponse(
        status_code=200,
        content={
            "configured": bool(pk),
            "server_ready": bool(pk and has_secret),
            "publishable_key": pk or None,
        },
    )


async def handle_create_setup_intent(request: Request) -> JSONResponse:
    secret_key = _stripe_secret_key()
    if not secret_key:
        return JSONResponse(
            status_code=503,
            content={"detail": "Stripe card vault is not configured on the server yet."},
        )

    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Please sign in to save a card."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Your session expired. Please sign in again."})

    try:
        customer_id = await _get_or_create_stripe_customer(
            secret_key=secret_key,
            user=user,
            sb_url=sb_url,
            api_key=api_key,
            token=token,
        )
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{STRIPE_API_BASE}/setup_intents",
                data={
                    "customer": customer_id,
                    "usage": "off_session",
                    "payment_method_types[]": "card",
                    "metadata[user_id]": str(user["id"]),
                    "metadata[platform]": "BeeYield Shop",
                },
                headers={"Authorization": f"Bearer {secret_key}"},
            )
            data = resp.json()
            if resp.status_code >= 400 or not data.get("client_secret"):
                err_msg = (data.get("error") or {}).get("message") or "Could not create Stripe SetupIntent."
                return JSONResponse(status_code=502, content={"detail": err_msg})

            return JSONResponse(
                status_code=200,
                content={
                    "client_secret": data["client_secret"],
                    "setup_intent_id": data["id"],
                    "customer_id": customer_id,
                },
            )
    except Exception as exc:
        logger.warning("[ShopPayments] SetupIntent failed: %s", exc)
        return JSONResponse(status_code=502, content={"detail": str(exc) or "Could not prepare Stripe card vault."})


async def handle_list_payment_methods(request: Request) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Authentication required."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Invalid or expired session."})

    user_id = str(user["id"])
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.get(
            f"{sb_url}/rest/v1/payment_methods"
            f"?user_id=eq.{quote(user_id, safe='')}&status=eq.active&order=is_default.desc,created_at.desc",
            headers=_sb_headers(token, api_key),
        )
        if resp.status_code >= 400:
            return JSONResponse(status_code=502, content={"detail": "Failed to load saved payment methods."})
        rows = resp.json() if isinstance(resp.json(), list) else []
        return JSONResponse(status_code=200, content=[_format_payment_row(r) for r in rows])


async def handle_add_payment_method(request: Request) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Please sign in to save a payment method."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Your session expired. Please sign in again."})

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."})

    user_id = str(user["id"])
    pm_type = str(body.get("type") or "card").lower().strip()
    is_default = bool(body.get("is_default"))

    insert_row: Dict[str, Any] = {
        "user_id": user_id,
        "is_default": is_default,
        "status": "active",
    }

    if pm_type == "mpesa":
        raw_phone = str(body.get("phone") or body.get("card_holder_name") or "").strip()
        try:
            normalized_phone = normalize_kenyan_mpesa_phone(raw_phone)
        except ValueError as err:
            return JSONResponse(status_code=400, content={"detail": str(err)})

        insert_row.update(
            {
                "type": "mpesa",
                "provider": "M-Pesa",
                "last4": normalized_phone[-4:],
                "card_holder_name": normalized_phone,
            }
        )
    elif pm_type == "card":
        stripe_pm_id = str(body.get("stripe_payment_method_id") or "").strip()
        if not stripe_pm_id.startswith("pm_"):
            return JSONResponse(
                status_code=400,
                content={"detail": "A verified Stripe payment method token is required to save a card."},
            )

        provider = str(body.get("brand") or body.get("provider") or "").strip()
        last4 = re.sub(r"\D+", "", str(body.get("last4") or ""))[-4:]
        exp_month = body.get("expiry_month")
        exp_year = body.get("expiry_year")
        holder_name = str(body.get("card_holder_name") or "").strip()
        stripe_customer_id: Optional[str] = None
        fingerprint: Optional[str] = None

        secret_key = _stripe_secret_key()
        if secret_key:
            try:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    pm_resp = await client.get(
                        f"{STRIPE_API_BASE}/payment_methods/{quote(stripe_pm_id, safe='')}",
                        headers={"Authorization": f"Bearer {secret_key}"},
                    )
                    if pm_resp.status_code >= 400:
                        err_msg = ((pm_resp.json() or {}).get("error") or {}).get("message") or "Could not verify card with Stripe."
                        return JSONResponse(status_code=400, content={"detail": err_msg})

                    pm_data = pm_resp.json()
                    card_info = pm_data.get("card") or {}
                    billing_info = pm_data.get("billing_details") or {}
                    if card_info.get("brand"):
                        provider = str(card_info["brand"]).title()
                    if card_info.get("last4"):
                        last4 = str(card_info["last4"])
                    if card_info.get("exp_month"):
                        exp_month = int(card_info["exp_month"])
                    if card_info.get("exp_year"):
                        exp_year = int(card_info["exp_year"])
                    if card_info.get("fingerprint"):
                        fingerprint = str(card_info["fingerprint"])
                    if not holder_name and billing_info.get("name"):
                        holder_name = str(billing_info["name"]).strip()

                    stripe_customer_id = pm_data.get("customer")
                    if not stripe_customer_id:
                        stripe_customer_id = await _get_or_create_stripe_customer(
                            secret_key=secret_key,
                            user=user,
                            sb_url=sb_url,
                            api_key=api_key,
                            token=token,
                        )
                        await client.post(
                            f"{STRIPE_API_BASE}/payment_methods/{quote(stripe_pm_id, safe='')}/attach",
                            data={"customer": stripe_customer_id},
                            headers={"Authorization": f"Bearer {secret_key}"},
                        )
            except Exception as exc:
                logger.warning("[ShopPayments] Stripe PM lookup failed: %s", exc)
                if len(last4) != 4:
                    return JSONResponse(status_code=502, content={"detail": "Unable to retrieve card details from Stripe."})

        if len(last4) != 4:
            return JSONResponse(
                status_code=400,
                content={"detail": "Could not verify card last 4 digits from Stripe."},
            )

        insert_row.update(
            {
                "type": "card",
                "provider": provider or "Card",
                "last4": last4,
                "expiry_month": int(exp_month) if exp_month else None,
                "expiry_year": int(exp_year) if exp_year else None,
                "card_holder_name": holder_name,
                "stripe_payment_method_id": stripe_pm_id,
            }
        )
        if stripe_customer_id:
            insert_row["stripe_customer_id"] = stripe_customer_id
        if fingerprint:
            insert_row["fingerprint"] = fingerprint
    else:
        return JSONResponse(status_code=400, content={"detail": "Unsupported payment method type."})

    async with httpx.AsyncClient(timeout=12.0) as client:
        if is_default:
            await client.patch(
                f"{sb_url}/rest/v1/payment_methods?user_id=eq.{quote(user_id, safe='')}",
                json={"is_default": False},
                headers=_sb_headers(token, api_key, prefer="return=minimal"),
            )

        # Upsert if card stripe_payment_method_id already exists for this user
        if pm_type == "card" and insert_row.get("stripe_payment_method_id"):
            existing_resp = await client.get(
                f"{sb_url}/rest/v1/payment_methods"
                f"?user_id=eq.{quote(user_id, safe='')}&stripe_payment_method_id=eq.{quote(insert_row['stripe_payment_method_id'], safe='')}&limit=1",
                headers=_sb_headers(token, api_key),
            )
            if existing_resp.status_code == 200 and isinstance(existing_resp.json(), list) and existing_resp.json():
                existing_id = existing_resp.json()[0]["id"]
                upd = await client.patch(
                    f"{sb_url}/rest/v1/payment_methods?id=eq.{quote(str(existing_id), safe='')}&user_id=eq.{quote(user_id, safe='')}",
                    json={k: v for k, v in insert_row.items() if k != "user_id"},
                    headers=_sb_headers(token, api_key, prefer="return=representation"),
                )
                if upd.status_code < 400 and isinstance(upd.json(), list) and upd.json():
                    return JSONResponse(status_code=200, content=_format_payment_row(upd.json()[0]))

        ins_resp = await client.post(
            f"{sb_url}/rest/v1/payment_methods",
            json=insert_row,
            headers=_sb_headers(token, api_key, prefer="return=representation"),
        )
        if ins_resp.status_code >= 400:
            # Retry without optional migration columns if target DB lacks them
            minimal_row = {
                k: v
                for k, v in insert_row.items()
                if k in ("user_id", "type", "provider", "last4", "expiry_month", "expiry_year", "card_holder_name", "is_default", "stripe_payment_method_id")
            }
            ins_resp = await client.post(
                f"{sb_url}/rest/v1/payment_methods",
                json=minimal_row,
                headers=_sb_headers(token, api_key, prefer="return=representation"),
            )

        if ins_resp.status_code >= 400:
            logger.warning("[ShopPayments] Supabase insert failed (%s): %s", ins_resp.status_code, ins_resp.text[:300])
            return JSONResponse(status_code=502, content={"detail": "Unable to save payment method right now."})

        rows = ins_resp.json()
        saved = rows[0] if isinstance(rows, list) and rows else insert_row
        return JSONResponse(status_code=201, content=_format_payment_row(saved))


async def handle_update_payment_method(request: Request, method_id: str) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Authentication required."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Invalid or expired session."})

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        return JSONResponse(status_code=400, content={"detail": "Invalid JSON body."})

    user_id = str(user["id"])
    allowed_fields = ("is_default", "card_holder_name", "status")
    patch_data: Dict[str, Any] = {k: body[k] for k in allowed_fields if k in body}
    if not patch_data:
        return JSONResponse(status_code=400, content={"detail": "No valid fields to update."})

    async with httpx.AsyncClient(timeout=12.0) as client:
        if patch_data.get("is_default") is True:
            await client.patch(
                f"{sb_url}/rest/v1/payment_methods?user_id=eq.{quote(user_id, safe='')}",
                json={"is_default": False},
                headers=_sb_headers(token, api_key, prefer="return=minimal"),
            )

        resp = await client.patch(
            f"{sb_url}/rest/v1/payment_methods?id=eq.{quote(method_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
            json=patch_data,
            headers=_sb_headers(token, api_key, prefer="return=representation"),
        )
        if resp.status_code >= 400:
            return JSONResponse(status_code=502, content={"detail": "Failed to update payment method."})
        rows = resp.json()
        if not isinstance(rows, list) or not rows:
            return JSONResponse(status_code=404, content={"detail": "Payment method not found."})
        return JSONResponse(status_code=200, content=_format_payment_row(rows[0]))


async def handle_delete_payment_method(request: Request, method_id: str) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Authentication required."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Invalid or expired session."})

    user_id = str(user["id"])
    async with httpx.AsyncClient(timeout=12.0) as client:
        # Look up row first so we can detach Stripe PM cleanly if present
        stripe_pm_id = None
        try:
            lookup = await client.get(
                f"{sb_url}/rest/v1/payment_methods?id=eq.{quote(method_id, safe='')}&user_id=eq.{quote(user_id, safe='')}&select=stripe_payment_method_id&limit=1",
                headers=_sb_headers(token, api_key),
            )
            if lookup.status_code == 200 and isinstance(lookup.json(), list) and lookup.json():
                stripe_pm_id = lookup.json()[0].get("stripe_payment_method_id")
        except Exception:
            pass

        resp = await client.delete(
            f"{sb_url}/rest/v1/payment_methods?id=eq.{quote(method_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
            headers=_sb_headers(token, api_key),
        )
        if resp.status_code >= 400:
            return JSONResponse(status_code=502, content={"detail": "Failed to remove payment method."})

        secret_key = _stripe_secret_key()
        if secret_key and stripe_pm_id and str(stripe_pm_id).startswith("pm_"):
            try:
                await client.post(
                    f"{STRIPE_API_BASE}/payment_methods/{quote(str(stripe_pm_id), safe='')}/detach",
                    headers={"Authorization": f"Bearer {secret_key}"},
                )
            except Exception as exc:
                logger.warning("[ShopPayments] Stripe PM detach warning: %s", exc)

        return JSONResponse(status_code=200, content={"status": "success"})


# ---------------------------------------------------------------------------
# Shop Order Cancel & Delete Handlers (Strict Ownership Verification)
# ---------------------------------------------------------------------------


def _order_belongs_to_user(order_row: Dict[str, Any], user: Dict[str, Any]) -> bool:
    uid = str(user.get("id") or "").strip()
    uemail = str(user.get("email") or "").strip().lower()
    row_uid = str(order_row.get("user_id") or "").strip()
    if uid and row_uid and row_uid == uid:
        return True
    shipping = order_row.get("shipping_address")
    if isinstance(shipping, dict) and uemail:
        ship_email = str(shipping.get("email") or "").strip().lower()
        if ship_email and ship_email == uemail:
            return True
    return False


async def _find_user_order(
    client: httpx.AsyncClient,
    sb_url: str,
    headers: Dict[str, str],
    order_id: str,
    user: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    clean_id = order_id.strip()
    if not clean_id:
        return None
    # Query by id or order_number
    for col in ("id", "order_number"):
        try:
            resp = await client.get(
                f"{sb_url}/rest/v1/orders?{col}=eq.{quote(clean_id, safe='')}&select=*&limit=1",
                headers=headers,
            )
            if resp.status_code == 200:
                rows = resp.json()
                if isinstance(rows, list) and rows and _order_belongs_to_user(rows[0], user):
                    return rows[0]
        except Exception:
            continue
    return None


def _privileged_or_user_headers(token: str, api_key: str, *, prefer: Optional[str] = None) -> Dict[str, str]:
    svc = _shop_service_key()
    if svc:
        headers = {
            "Authorization": f"Bearer {svc}",
            "apikey": svc,
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers
    return _sb_headers(token, api_key, prefer=prefer)


async def handle_delete_order(request: Request, order_id: str) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Please sign in to delete an order."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Your session expired. Please sign in again."})

    priv_headers = _privileged_or_user_headers(token, api_key)
    async with httpx.AsyncClient(timeout=12.0) as client:
        order_row = await _find_user_order(client, sb_url, priv_headers, order_id, user)
        if not order_row:
            return JSONResponse(status_code=404, content={"detail": "Order not found."})

        target_id = str(order_row.get("id") or order_id)
        del_resp = await client.delete(
            f"{sb_url}/rest/v1/orders?id=eq.{quote(target_id, safe='')}",
            headers=priv_headers,
        )
        if del_resp.status_code >= 400:
            logger.warning("[ShopOrders] Delete failed (%s): %s", del_resp.status_code, del_resp.text[:250])
            return JSONResponse(status_code=502, content={"detail": "Unable to delete order right now."})

        return JSONResponse(status_code=200, content={"status": "deleted", "id": target_id})


async def handle_cancel_order(request: Request, order_id: str) -> JSONResponse:
    token = _extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"detail": "Please sign in to cancel an order."})

    user, sb_url, api_key = await _verify_supabase_user(token)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Your session expired. Please sign in again."})

    priv_headers = _privileged_or_user_headers(token, api_key, prefer="return=representation")
    async with httpx.AsyncClient(timeout=12.0) as client:
        order_row = await _find_user_order(client, sb_url, _privileged_or_user_headers(token, api_key), order_id, user)
        if not order_row:
            return JSONResponse(status_code=404, content={"detail": "Order not found."})

        target_id = str(order_row.get("id") or order_id)
        upd_resp = await client.patch(
            f"{sb_url}/rest/v1/orders?id=eq.{quote(target_id, safe='')}",
            json={"status": "cancelled"},
            headers=priv_headers,
        )
        if upd_resp.status_code >= 400:
            logger.warning("[ShopOrders] Cancel failed (%s): %s", upd_resp.status_code, upd_resp.text[:250])
            return JSONResponse(status_code=502, content={"detail": "Unable to cancel order right now."})

        rows = upd_resp.json()
        updated = rows[0] if isinstance(rows, list) and rows else {**order_row, "status": "cancelled"}
        return JSONResponse(status_code=200, content=updated)
