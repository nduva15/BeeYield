from typing import List, Optional, Dict, Any
from app.core.config import settings
import base64
from datetime import datetime, timezone
import hmac
import html as html_lib
import io
import json
import logging
import os
import requests
from fastapi import HTTPException, Request

logger = logging.getLogger(__name__)

# Defensive import: Rust engine is optional — backend works without it
try:
    from honey_rust import ShopEngine, MpesaEngine, InvoicingEngine, calc_yield as _rust_calc  # type: ignore[attr-defined]
    engine = ShopEngine(500000)
    mpesa = MpesaEngine()
    invoicer = InvoicingEngine()
    _RUST_SHOP_AVAILABLE = True
    logger.info("Oxidized Shop Engine: Online")
except ImportError:
    def _rust_calc(items):
        return 0
    engine = None
    mpesa = None
    invoicer = None
    _RUST_SHOP_AVAILABLE = False
    logger.warning("Oxidized Shop Engine: OFFLINE — run 'maturin develop' inside backend/beeyield_core")

async def create_order(order_in: Any, user_id: Optional[str] = None, token: Optional[str] = None) -> dict:
    """
    Core order creation logic with Oxidized Idempotency.
    Enforces 'Never Trust the Client' principle using DB variant pricing & stock checks.
    """
    from app.db.supabase_db import db_delete, db_insert, db_select
    import uuid

    id_key = getattr(order_in, 'idempotency_key', None)

    # 1. Idempotent Recovery — check for existing order
    if id_key:
        existing = await db_select("orders", filters={"idempotency_key": id_key}, token=settings.SUPABASE_SERVICE_ROLE_KEY or token)
        if existing:
            return {
                "status": "success",
                "order_id": existing[0]["id"],
                "order_number": existing[0]["order_number"],
                "message": "Found existing order for this key (Idempotent recovery)."
            }

    if not getattr(order_in, "items", None):
        return {"status": "error", "message": "Order must contain at least one item."}

    raw_phone = str((order_in.shipping_address or {}).get("phone", ""))
    clean_phone = "".join(filter(str.isdigit, raw_phone))

    # 2. Rust Engine Ledger Idempotency
    if id_key and engine:
        payload = order_in.model_dump()
        payload["amount"] = str(order_in.total_kes)
        payload["currency"] = "KES"
        payload["description"] = "Order initialization via Shop API"
        try:
            ledger_entry = engine.process_idempotent(id_key, user_id or "guest", payload)
            if logger.isEnabledFor(logging.DEBUG):
                logger.debug(f"Oxidized Idempotency: Ledger Entry {ledger_entry.get('id')}")
        except Exception as e:
            logger.error(f"Oxidized Financial Core Failure: {e}")
            return {"status": "error", "message": f"Financial Core rejected transaction: {str(e)}"}

    # 3. Strict Price, Availability, Stock & Logistics Validation
    price_map: Dict[str, float] = {}
    subtotal = 0.0
    for item in order_in.items:
        qty = int(getattr(item, "quantity", 0) or 0)
        if qty < 1 or qty > 999:
            return {"status": "error", "message": f"Invalid quantity ({qty}) for item {item.product_id}."}

        product = await get_product_by_id(item.product_id, token=settings.SUPABASE_SERVICE_ROLE_KEY or token)
        if not product or product.get("is_active") is False:
            return {"status": "error", "message": f"Product {item.product_id} not found or inactive."}

        variants = product.get("variants") or []
        matched_variant = next((v for v in variants if str(v.get("id")) == str(item.variant_id)), None)
        if not matched_variant:
            return {"status": "error", "message": f"Variant {item.variant_id} not found for product {item.product_id}."}

        if matched_variant.get("is_available") is False:
            return {"status": "error", "message": f"Selected variant {matched_variant.get('size', item.variant_id)} is currently unavailable."}

        stock_qty = int(matched_variant.get("stock_quantity") or 0)
        if stock_qty < qty:
            return {
                "status": "error",
                "message": f"Insufficient stock for {product.get('name', 'item')} ({matched_variant.get('size', '')}). Available: {stock_qty}.",
            }

        price = float(matched_variant.get("price_kes") or 0.0)
        if price <= 0:
            return {"status": "error", "message": f"Invalid price configured for variant {item.variant_id}."}

        price_map[str(item.variant_id)] = price
        subtotal += price * qty

    # 3b. Coupon Logic (loaded from public.coupons)
    discount = 0.0
    if getattr(order_in, "coupon_code", None):
        coupon_result = await apply_coupon_code(order_in.coupon_code, subtotal)
        if not coupon_result.get("valid"):
            return {
                "status": "error",
                "message": coupon_result.get("message", "Coupon validation failed."),
            }
        discount = float(coupon_result.get("discount_amount", 0.0))

    # 3c. Shipping & Final Total Calculation (VAT-inclusive; Free pickup & Free delivery >= KES 2,500)
    delivery_method = getattr(order_in, "delivery_method", "delivery")
    ship_addr = order_in.shipping_address if isinstance(order_in.shipping_address, dict) else {}
    ship_city = str(ship_addr.get("city") or ship_addr.get("county") or "").lower()
    if delivery_method == "delivery" and subtotal < 2500:
        shipping = 250.0 if "nairobi" in ship_city else 350.0
    else:
        shipping = 0.0
    final_total = round(max(0.0, subtotal + shipping - discount), 2)

    if final_total > float(order_in.total_kes) + 1.0:
        return {"status": "error", "message": f"Price mismatch. Minimum required {final_total}, got {order_in.total_kes}."}

    order_in.total_kes = final_total

    # 4. Create Order Document (user_id is None for guests, never "guest")
    hex_id: str = uuid.uuid4().hex
    order_number = f"BY-{datetime.now(timezone.utc).strftime('%y%m%d')}-{hex_id[:4].upper()}"
    clean_user_id = str(user_id).strip() if user_id and str(user_id).strip() not in ("", "guest", "guest_user") else None

    order_data = {
        "user_id": clean_user_id,
        "order_number": order_number,
        "total_kes": final_total,
        "status": "pending",
        "payment_status": "pending",
        "shipping_address": order_in.shipping_address,
        "payment_method": order_in.payment_method,
        "delivery_method": delivery_method,
        "notes": getattr(order_in, "notes", None),
        "idempotency_key": id_key,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    res = await db_insert("orders", order_data, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not res.get("success") or not res.get("data"):
        error_msg = res.get('error', 'Unknown DB error')
        logger.error(f"Order creation failed: {error_msg}")
        return {"status": "error", "message": f"DB Error: {error_msg}"}

    order_id = res["data"][0]["id"]

    # 5. Atomic item insertion (verify every insert succeeds)
    for item in order_in.items:
        price_val = price_map[str(item.variant_id)]
        item_data = {
            "order_id": order_id,
            "product_id": item.product_id,
            "variant_id": item.variant_id,
            "quantity": int(item.quantity),
            "unit_price": price_val,
            "total_price": round(price_val * int(item.quantity), 2),
            "price_at_purchase": price_val,
        }
        item_res = await db_insert("order_items", item_data, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if not item_res.get("success"):
            logger.error("Order item insert failed for order %s: %s", order_id, item_res.get("error"))
            await db_delete("orders", {"id": order_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
            return {"status": "error", "message": "Failed to persist order items."}

    tracking_event = {
        "status": "pending",
        "location": (order_in.shipping_address or {}).get("city"),
        "description": "Order received and queued for fulfillment.",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db_insert(
        "order_tracking",
        {
            "order_id": order_id,
            "status": "pending",
            "estimated_delivery": None,
            "events": [tracking_event],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
        token=settings.SUPABASE_SERVICE_ROLE_KEY,
    )

    # 6. Financial Core — Payment Trigger
    payment_info = {}
    if order_in.payment_method == "mpesa":
        phone_input = (
            getattr(order_in, "mpesa_phone", None)
            or (order_in.shipping_address or {}).get("mpesa_phone")
            or (order_in.shipping_address or {}).get("phone")
            or clean_phone
        )
        payment_info = await initiate_mpesa_stk_push(
            phone=str(phone_input),
            amount=float(order_in.total_kes),
            order_number=order_number,
            order_id=order_id,
            id_key=id_key,
            token=token,
        )
    elif order_in.payment_method == "card":
        from app.services import payment
        payment_info = payment.init_stripe_payment(order_in.total_kes)

    return {
        "status": "success",
        "order_id": order_id,
        "order_number": order_number,
        "message": "Order placed successfully.",
        "payment_info": payment_info,
    }


async def apply_coupon_code(code: str, total_amount: float) -> dict:
    """Validate coupon codes strictly against Supabase `public.coupons`."""
    from app.db.supabase_db import db_select

    normalized = (code or "").strip().upper()
    if not normalized:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "Invalid or expired coupon code.",
        }

    rows = await db_select(
        "coupons",
        filters={"code": normalized},
        limit=1,
        token=settings.SUPABASE_SERVICE_ROLE_KEY,
    )
    if not rows:
        return {
            "valid": False,
            "code": normalized,
            "discount_percent": 0.0,
            "discount_amount": 0.0,
            "message": "Invalid or expired coupon code.",
        }

    rule = rows[0]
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
        "message": str(rule.get("message") or rule.get("description") or "Coupon applied."),
    }

async def get_products(category: Optional[str] = None, token: Optional[str] = None) -> list[dict[str, Any]]:
    from app.db.supabase_db import db_select
    filters: dict[str, Any] = {"is_active": True}
    if category:
        filters["category"] = category
    res = await db_select("products", columns="*,variants:product_variants(*)", filters=filters, token=token)
    return res

async def get_product_by_id(product_id: str, token: Optional[str] = None) -> Optional[dict]:
    # Note: db_get_by_id doesn't support complex columns in its simple form, using select instead
    from app.db.supabase_db import db_select
    res = await db_select("products", columns="*,variants:product_variants(*)", filters={"id": product_id}, token=token)
    return res[0] if res else None


async def _hydrate_order_items(order: dict[str, Any], token: Optional[str] = None) -> dict[str, Any]:
    if "items" in order and isinstance(order.get("items"), list):
        return order

    from app.db.supabase_db import db_select

    order_id = order.get("id")
    if not order_id:
        order["items"] = []
        return order

    items = await db_select("order_items", filters={"order_id": order_id}, token=token)
    enriched_items: list[dict[str, Any]] = []
    for item in items:
        enriched_item = dict(item)
        product_id = enriched_item.get("product_id")
        if product_id and "product" not in enriched_item:
            product = await get_product_by_id(product_id, token=token)
            if product:
                enriched_item["product"] = product
        enriched_items.append(enriched_item)

    order["items"] = enriched_items
    return order

async def get_user_orders(user_id: str, token: Optional[str] = None) -> list[dict[str, Any]]:
    if not user_id or not str(user_id).strip():
        return []
    from app.db.supabase_db import db_select
    columns = "*,items:order_items(*,product:products(*,variants:product_variants(*)))"
    orders = await db_select("orders", columns=columns, filters={"user_id": str(user_id).strip()}, token=token)
    hydrated_orders = [await _hydrate_order_items(dict(order), token=token) for order in orders]
    return sorted(hydrated_orders, key=lambda row: row.get("created_at", ""), reverse=True)

async def get_order(order_id: str, token: Optional[str] = None) -> Optional[dict]:
    from app.db.supabase_db import db_select
    columns = "*,items:order_items(*,product:products(*,variants:product_variants(*)))"
    res = await db_select("orders", columns=columns, filters={"id": order_id}, token=token)
    if not res:
        return None
    return await _hydrate_order_items(dict(res[0]), token=token)


async def _append_tracking_event(
    order_id: str,
    *,
    status: str,
    description: str,
    location: Optional[str] = None,
    token: Optional[str] = None,
) -> None:
    from app.db.supabase_db import db_insert, db_select, db_update
    from datetime import datetime

    records = await db_select("order_tracking", filters={"order_id": order_id}, token=token)
    new_event = {
        "status": status,
        "location": location,
        "description": description,
        "created_at": datetime.now().isoformat(),
    }

    if records:
        record = records[0]
        raw_events = record.get("events")
        events: list[Any] = list(raw_events) if isinstance(raw_events, list) else []
        events.append(new_event)
        await db_update(
            "order_tracking",
            {
                "status": status,
                "events": events,
                "updated_at": datetime.now().isoformat(),
            },
            {"order_id": order_id},
            token=token,
        )
        return

    await db_insert(
        "order_tracking",
        {
            "order_id": order_id,
            "status": status,
            "estimated_delivery": "Within 24 hours",
            "events": [new_event],
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        },
        token=token,
    )

def _is_production_env() -> bool:
    env_name = (os.getenv("ENVIRONMENT") or os.getenv("ENV") or os.getenv("VERCEL_ENV") or "development").strip().lower()
    return env_name in {"production", "prod"}


async def _adjust_order_variant_stock(order_id: str, *, delta_sign: int) -> None:
    """Decrement (delta_sign=-1) or restore (delta_sign=+1) `product_variants.stock_quantity`."""
    from app.db.supabase_db import db_select, db_update

    items = await db_select(
        "order_items",
        filters={"order_id": order_id},
        token=settings.SUPABASE_SERVICE_ROLE_KEY,
    )
    for item in items:
        vid = str(item.get("variant_id") or "").strip()
        qty = int(item.get("quantity") or 0)
        if not vid or qty <= 0:
            continue
        variants = await db_select(
            "product_variants",
            filters={"id": vid},
            limit=1,
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )
        if not variants:
            continue
        cur_stock = int(variants[0].get("stock_quantity") or 0)
        new_stock = max(0, cur_stock + (delta_sign * qty))
        await db_update(
            "product_variants",
            {"stock_quantity": new_stock, "is_available": new_stock > 0},
            {"id": vid},
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )


def _format_variant_size(item: Dict[str, Any]) -> str:
    product = item.get("product") if isinstance(item.get("product"), dict) else {}
    variants = product.get("variants") if isinstance(product.get("variants"), list) else []
    vid = str(item.get("variant_id") or "")
    for v in variants:
        if str(v.get("id") or "") == vid and v.get("size"):
            return str(v["size"])
    return str(item.get("variant_size") or "Standard")


async def generate_invoice_pdf(order_id: str, token: Optional[str] = None) -> io.BytesIO:
    """Render an honest printable HTML invoice with real line items, totals, and UTC timestamp."""
    order = await get_order(order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY or token)
    if not order:
        raise ValueError("Order not found")

    items = order.get("items") if isinstance(order.get("items"), list) else []
    rows_html = []
    for item in items:
        product = item.get("product") if isinstance(item.get("product"), dict) else {}
        p_name = html_lib.escape(str(product.get("name") or item.get("product_name") or "BeeYield Honey"))
        v_size = html_lib.escape(_format_variant_size(item))
        qty = int(item.get("quantity") or 1)
        unit_price = float(item.get("unit_price") or item.get("price_at_purchase") or 0.0)
        line_total = float(item.get("total_price") or (unit_price * qty))
        rows_html.append(
            f"<tr><td>{p_name} ({v_size})</td><td>{qty}</td>"
            f"<td>KES {unit_price:,.2f}</td><td>KES {line_total:,.2f}</td></tr>"
        )

    if not rows_html:
        rows_html.append('<tr><td colspan="4">No line items recorded.</td></tr>')

    order_num = html_lib.escape(str(order.get("order_number") or order_id))
    issued_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    pay_status = html_lib.escape(str(order.get("payment_status") or "pending").upper())
    pay_method = html_lib.escape(str(order.get("payment_method") or "N/A").upper())
    total_kes = float(order.get("total_kes") or 0.0)
    shipping = order.get("shipping_address") if isinstance(order.get("shipping_address"), dict) else {}
    buyer = html_lib.escape(str(shipping.get("fullName") or shipping.get("name") or "Customer"))
    city = html_lib.escape(str(shipping.get("city") or ""))
    county = html_lib.escape(str(shipping.get("county") or ""))

    html_doc = (
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'>"
        f"<title>Invoice {order_num}</title>"
        "<style>body{font-family:Arial,sans-serif;max-width:760px;margin:32px auto;color:#1f2937}"
        "table{width:100%;border-collapse:collapse;margin-top:20px}"
        "th,td{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left}"
        "th{background:#f9fafb}</style></head><body>"
        f"<h1>BeeYield Invoice #{order_num}</h1>"
        f"<p><strong>Order ID:</strong> {html_lib.escape(str(order_id))}<br>"
        f"<strong>Generated:</strong> {issued_utc}<br>"
        f"<strong>Customer:</strong> {buyer} ({city}, {county})<br>"
        f"<strong>Payment Status:</strong> {pay_status} ({pay_method})</p>"
        "<table><thead><tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Total</th></tr></thead>"
        f"<tbody>{''.join(rows_html)}</tbody></table>"
        f"<h2>Total: KES {total_kes:,.2f}</h2>"
        "</body></html>"
    )
    return io.BytesIO(html_doc.encode("utf-8"))


async def generate_invoice(order_id: str, amount: float, items_html: str, trace_hash: str) -> str:
    if invoicer:
        return invoicer.generate_invoice_html(order_id, amount, items_html, trace_hash)
    return f"<html><body><h1>Invoice {html_lib.escape(str(order_id))}</h1><p>Amount: KES {amount}</p>{items_html}</body></html>"


def _verify_mpesa_callback_origin(request: Optional[Request]) -> None:
    if request is None:
        if _is_production_env():
            raise HTTPException(status_code=403, detail="mpesa_callback_verification_required")
        return

    expected_secret = (os.getenv("MPESA_WEBHOOK_SECRET") or os.getenv("MPESA_CALLBACK_TOKEN") or "").strip()
    allowlist = {ip.strip() for ip in settings.MPESA_SAFARICOM_IP_ALLOWLIST if ip.strip()}

    if not expected_secret and not allowlist:
        if _is_production_env():
            raise HTTPException(status_code=403, detail="mpesa_callback_security_not_configured")
        return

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
            raise HTTPException(status_code=403, detail="invalid_mpesa_webhook_secret")

    if allowlist:
        from app.services.mpesa_c2b import _resolve_source_ip
        source_ip = _resolve_source_ip(request)
        if source_ip not in allowlist:
            raise HTTPException(status_code=403, detail="source_ip_not_allowed")


def _parse_stk_callback_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    if mpesa:
        try:
            return mpesa.parse_callback_result(json.dumps(payload))
        except Exception as exc:
            logger.warning("Rust MpesaEngine callback parse failed, falling back to Python parser: %s", exc)
    stk = (payload.get("Body") or {}).get("stkCallback") or {}
    return {
        "result_code": stk.get("ResultCode"),
        "checkout_request_id": stk.get("CheckoutRequestID"),
        "merchant_request_id": stk.get("MerchantRequestID"),
        "result_desc": stk.get("ResultDesc"),
    }


async def process_mpesa_callback(payload: Dict[str, Any], request: Optional[Request] = None) -> dict:
    """
    Process incoming M-Pesa STK callback from Safaricom.
    Verifies webhook secret / IP allowlist, validates amount, and uses service role key.
    """
    from app.db.supabase_db import db_update, db_select

    _verify_mpesa_callback_origin(request)

    try:
        parsed = _parse_stk_callback_payload(payload)
        res_code = parsed.get("result_code")
        checkout_id = parsed.get("checkout_request_id")

        if not checkout_id:
            logger.error(f"Callback missing checkout_request_id: {payload}")
            return {"success": False, "error": "Missing checkout_request_id"}

        mpesa_code = None
        cb_amount: Optional[float] = None
        try:
            items = (
                payload.get("Body", {})
                .get("stkCallback", {})
                .get("CallbackMetadata", {})
                .get("Item", [])
            )
            for it in items:
                if not isinstance(it, dict):
                    continue
                if it.get("Name") == "MpesaReceiptNumber":
                    mpesa_code = str(it.get("Value") or "").strip().upper()
                elif it.get("Name") == "Amount" and it.get("Value") is not None:
                    cb_amount = float(it["Value"])
        except Exception as exc:
            logger.warning("Failed to parse CallbackMetadata: %s", exc)

        status_val = "completed" if str(res_code) == "0" else "failed"
        ledger_update: Dict[str, Any] = {"payment_status": status_val}
        if mpesa_code:
            ledger_update["trans_id"] = mpesa_code
        await db_update(
            "billing_ledger",
            ledger_update,
            {"checkout_request_id": checkout_id},
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )

        ledger_records = await db_select(
            "billing_ledger",
            filters={"checkout_request_id": checkout_id},
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )
        if ledger_records:
            metadata = ledger_records[0].get("metadata") or {}
            order_id = metadata.get("order_id")
            if order_id:
                order = await get_order(str(order_id), token=settings.SUPABASE_SERVICE_ROLE_KEY)
                if order and str(res_code) == "0":
                    expected_kes = float(order.get("total_kes") or 0.0)
                    if cb_amount is not None and expected_kes > 0 and cb_amount < (expected_kes - 1.0):
                        logger.warning(
                            "M-Pesa callback amount mismatch for order %s: got %s expected %s",
                            order_id,
                            cb_amount,
                            expected_kes,
                        )
                        return {"success": False, "error": "Amount mismatch"}

                    was_paid = str(order.get("payment_status") or "").lower() == "paid"
                    order_update: Dict[str, Any] = {
                        "payment_status": "paid",
                        "status": "processing" if str(order.get("status") or "pending").lower() in ("", "pending", "processing") else order.get("status"),
                    }
                    if mpesa_code:
                        order_update["mpesa_code"] = mpesa_code
                        order_update["notes"] = f"M-Pesa payment confirmed (Ref: {mpesa_code})"
                    await db_update("orders", order_update, {"id": order_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
                    if not was_paid:
                        await _adjust_order_variant_stock(str(order_id), delta_sign=-1)
                        await _append_tracking_event(
                            str(order_id),
                            status="processing",
                            description=f"M-Pesa payment confirmed (Ref: {mpesa_code or checkout_id}). Preparing order for fulfillment.",
                            location=(order.get("shipping_address") or {}).get("city"),
                            token=settings.SUPABASE_SERVICE_ROLE_KEY,
                        )
                elif order and str(res_code) != "0":
                    await db_update(
                        "orders",
                        {"payment_status": "failed"},
                        {"id": order_id},
                        token=settings.SUPABASE_SERVICE_ROLE_KEY,
                    )

        return {"success": str(res_code) == "0"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Callback Processing Error: {e}")
        return {"success": False, "error": str(e)}


async def initiate_mpesa_stk_push(
    phone: str,
    amount: float,
    order_number: str,
    order_id: Optional[str] = None,
    id_key: Optional[str] = None,
    token: Optional[str] = None,
) -> dict:
    """
    Dispatches M-Pesa STK push prompt to customer phone via Safaricom Daraja API.
    Fails closed with HTTP 502/503 when Daraja is unconfigured or unreachable,
    unless ENVIRONMENT != 'production' AND SIMULATE_MPESA=True.
    """
    from app.db.supabase_db import db_update, db_insert
    import uuid

    clean_digits = "".join(filter(str.isdigit, phone))
    if clean_digits.startswith("0"):
        formatted_phone = "254" + clean_digits[1:]
    elif not clean_digits.startswith("254"):
        formatted_phone = "254" + clean_digits
    else:
        formatted_phone = clean_digits

    stk_res = None
    has_mpesa_creds = bool(
        getattr(settings, "MPESA_CONSUMER_KEY", None)
        and getattr(settings, "MPESA_CONSUMER_SECRET", None)
        and getattr(settings, "MPESA_BUSINESS_SHORTCODE", None)
        and getattr(settings, "MPESA_PASSKEY", None)
    )
    can_simulate = (not _is_production_env()) and bool(getattr(settings, "SIMULATE_MPESA", False))

    if has_mpesa_creds and not getattr(settings, "SIMULATE_MPESA", False):
        if mpesa:
            try:
                stk_res = mpesa.initiate_stk_push(formatted_phone, int(round(amount)), order_number)
            except Exception as e:
                logger.warning(f"Rust MpesaEngine failed, falling back to Python service: {e}")
        if not stk_res or not stk_res.get("success"):
            try:
                from app.services.mpesa import mpesa_service
                py_res = mpesa_service.stk_push(
                    phone=formatted_phone,
                    amount=int(round(amount)),
                    reference=order_number,
                    description=f"BeeYield Order {order_number}",
                )
                if py_res and py_res.get("ResponseCode") == "0":
                    stk_res = {
                        "success": True,
                        "CheckoutRequestID": py_res.get("CheckoutRequestID"),
                        "MerchantRequestID": py_res.get("MerchantRequestID"),
                        "ResponseCode": "0",
                        "CustomerMessage": py_res.get("CustomerMessage", "STK push sent"),
                        "phone": formatted_phone,
                        "amount": amount,
                        "mode": "live",
                    }
                else:
                    logger.warning(f"Python MpesaService response: {py_res}")
            except Exception as e:
                logger.warning(f"Python MpesaService error: {e}")

    if not stk_res or not stk_res.get("success"):
        if not can_simulate:
            if not has_mpesa_creds:
                raise HTTPException(
                    status_code=503,
                    detail={"error": "mpesa_not_configured", "message": "M-Pesa Daraja gateway is not configured."},
                )
            raise HTTPException(
                status_code=502,
                detail={"error": "mpesa_stk_failed", "message": "Unable to dispatch M-Pesa STK push via Daraja."},
            )
        checkout_id = f"ws_CO_BY_{uuid.uuid4().hex[:12].upper()}"
        merchant_id = f"MR_{uuid.uuid4().hex[:8].upper()}"
        stk_res = {
            "success": True,
            "CheckoutRequestID": checkout_id,
            "MerchantRequestID": merchant_id,
            "ResponseCode": "0",
            "CustomerMessage": f"Success. STK prompt dispatched to {formatted_phone}. Check your phone to enter M-Pesa PIN.",
            "phone": formatted_phone,
            "amount": amount,
            "status": "prompted",
            "mode": "simulation",
        }

    checkout_id = stk_res.get("CheckoutRequestID")

    # Update order with checkout_request_id and payment status
    if order_id:
        try:
            await db_update(
                "orders",
                {
                    "payment_status": "pending",
                    "payment_method": "mpesa",
                    "notes": f"M-Pesa STK Prompt sent to {formatted_phone} (Req: {checkout_id})"
                },
                {"id": order_id},
                token=settings.SUPABASE_SERVICE_ROLE_KEY
            )
            await _append_tracking_event(
                order_id,
                status="pending",
                description=f"M-Pesa STK Push prompt sent to {formatted_phone}. Awaiting customer PIN authorization.",
                token=settings.SUPABASE_SERVICE_ROLE_KEY
            )
        except Exception as e:
            logger.warning(f"Could not update order with STK push ID: {e}")

    # Update or insert into billing_ledger
    if id_key or checkout_id:
        try:
            ledger_data = {
                "idempotency_key": id_key or checkout_id,
                "checkout_request_id": checkout_id,
                "payment_status": "processing",
                "amount": str(amount),
                "currency": "KES",
                "metadata": {
                    "checkout_request_id": checkout_id,
                    "order_id": order_id,
                    "order_number": order_number,
                    "phone": formatted_phone
                }
            }
            updated = False
            if id_key:
                res = await db_update("billing_ledger", ledger_data, {"idempotency_key": id_key}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
                if res.get("success") and res.get("data"):
                    updated = True
            if not updated:
                await db_insert("billing_ledger", ledger_data, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        except Exception as e:
            logger.warning(f"Could not sync billing_ledger: {e}")

    return stk_res


def _query_daraja_stk_status(checkout_request_id: str) -> Optional[Dict[str, Any]]:
    """Query Safaricom Daraja STK Push Query API when credentials are configured."""
    consumer_key = getattr(settings, "MPESA_CONSUMER_KEY", None)
    consumer_secret = getattr(settings, "MPESA_CONSUMER_SECRET", None)
    shortcode = getattr(settings, "MPESA_BUSINESS_SHORTCODE", None)
    passkey = getattr(settings, "MPESA_PASSKEY", None)
    if not (consumer_key and consumer_secret and shortcode and passkey and checkout_request_id):
        return None
    try:
        from app.services.mpesa import mpesa_service
        access_token = mpesa_service.get_access_token()
        if not access_token:
            return None
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        password = base64.b64encode(f"{shortcode}{passkey}{timestamp}".encode()).decode()
        resp = requests.post(
            f"{mpesa_service.base_url}/mpesa/stkpushquery/v1/query",
            json={
                "BusinessShortCode": shortcode,
                "Password": password,
                "Timestamp": timestamp,
                "CheckoutRequestID": checkout_request_id,
            },
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=20,
        )
        if resp.status_code == 200:
            return resp.json()
    except Exception as exc:
        logger.warning("Daraja STK query failed for %s: %s", checkout_request_id, exc)
    return None


async def confirm_mpesa_payment(
    order_id: str,
    mpesa_code: Optional[str] = None,
    checkout_request_id: Optional[str] = None,
    token: Optional[str] = None,
) -> dict:
    """
    Verifies M-Pesa settlement evidence in `billing_ledger`, `mpesa_c2b_audit_logs`,
    or Daraja STK Query before marking an order as paid and processing.
    """
    from app.db.supabase_db import db_select, db_update

    # 1. Resolve order
    order = await get_order(order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not order:
        res = await db_select("orders", filters={"order_number": order_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if not res and checkout_request_id:
            res = await db_select("orders", filters={"idempotency_key": checkout_request_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if res:
            order = res[0]
            order_id = order["id"]

    if not order:
        return {"status": "error", "message": f"Order {order_id} not found."}

    if str(order.get("payment_status") or "").strip().lower() == "paid":
        return {
            "status": "success",
            "paid": True,
            "order_id": order_id,
            "order_number": order.get("order_number"),
            "mpesa_code": order.get("mpesa_code"),
            "payment_status": "paid",
            "message": "Payment already confirmed.",
        }

    expected_kes = float(order.get("total_kes") or 0.0)
    order_number = str(order.get("order_number") or "")
    code = (mpesa_code or "").strip().upper()
    req_id = (checkout_request_id or order.get("idempotency_key") or "").strip()

    verified_evidence = False
    verified_code = code

    # 2a. Check billing_ledger for settled STK or C2B transaction
    ledger_tx: Optional[Dict[str, Any]] = None
    if req_id:
        rows = await db_select("billing_ledger", filters={"checkout_request_id": req_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if not rows:
            rows = await db_select("billing_ledger", filters={"idempotency_key": req_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if rows:
            ledger_tx = rows[0]
    if not ledger_tx and code:
        rows = await db_select("billing_ledger", filters={"trans_id": code}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if rows:
            ledger_tx = rows[0]

    if ledger_tx and str(ledger_tx.get("payment_status") or "").lower() in {"completed", "paid"}:
        meta = ledger_tx.get("metadata") if isinstance(ledger_tx.get("metadata"), dict) else {}
        ledger_order_id = str(meta.get("order_id") or ledger_tx.get("routing_target_id") or "").strip()
        ledger_bill_ref = str(ledger_tx.get("bill_ref_number") or "").strip()
        ledger_amt = float(ledger_tx.get("amount") or 0.0)
        order_matches = (
            (ledger_order_id and ledger_order_id == str(order_id))
            or (order_number and ledger_bill_ref in (order_number, f"ORD:{order_number}"))
        )
        if order_matches and (expected_kes <= 0 or ledger_amt >= expected_kes - 1.0):
            verified_evidence = True
            verified_code = str(ledger_tx.get("trans_id") or verified_code or req_id).strip().upper()

    # 2b. Check mpesa_c2b_audit_logs for processed C2B transaction
    if not verified_evidence and code:
        audit_rows = await db_select(
            "mpesa_c2b_audit_logs",
            filters={"trans_id": code, "disposition": "processed"},
            limit=1,
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )
        if audit_rows:
            arow = audit_rows[0]
            matched_id = str(arow.get("matched_entity_id") or "").strip()
            bill_ref = str(arow.get("bill_ref_number") or "").strip()
            a_amt = float(arow.get("amount") or 0.0)
            if (
                (matched_id == str(order_id) or (order_number and bill_ref in (order_number, f"ORD:{order_number}")))
                and (expected_kes <= 0 or a_amt >= expected_kes - 1.0)
            ):
                verified_evidence = True
                verified_code = code

    # 2c. Query Daraja STK Query API if checkout_request_id is available
    if not verified_evidence and req_id:
        daraja_q = _query_daraja_stk_status(req_id)
        if isinstance(daraja_q, dict) and str(daraja_q.get("ResponseCode")) == "0" and str(daraja_q.get("ResultCode")) == "0":
            verified_evidence = True
            verified_code = verified_code or req_id

    if not verified_evidence:
        return {
            "status": "error",
            "paid": False,
            "message": "M-Pesa settlement not yet verified. Complete the STK PIN prompt or wait for Safaricom confirmation.",
        }

    # 3. Update order to paid & processing and decrement stock
    update_data = {
        "payment_status": "paid",
        "status": "processing",
        "mpesa_code": verified_code,
        "notes": f"M-Pesa Confirmed. Receipt #{verified_code} on {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
    }
    await db_update("orders", update_data, {"id": order_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    await _adjust_order_variant_stock(str(order_id), delta_sign=-1)

    await _append_tracking_event(
        order_id,
        status="processing",
        description=f"M-Pesa payment confirmed (Receipt #{verified_code}). Preparing order for fulfillment.",
        location=(order.get("shipping_address") or {}).get("city"),
        token=settings.SUPABASE_SERVICE_ROLE_KEY,
    )

    if req_id:
        try:
            await db_update(
                "billing_ledger",
                {"payment_status": "completed", "trans_id": verified_code},
                {"checkout_request_id": req_id},
                token=settings.SUPABASE_SERVICE_ROLE_KEY,
            )
        except Exception as e:
            logger.warning(f"Ledger update error during M-Pesa confirm: {e}")

    return {
        "status": "success",
        "paid": True,
        "order_id": order_id,
        "order_number": order_number,
        "mpesa_code": verified_code,
        "payment_status": "paid",
        "message": f"Payment of KES {expected_kes} confirmed via M-Pesa ({verified_code}).",
    }


async def get_payment_status(key_or_id: str, token: Optional[str] = None) -> dict:
    """
    Checks payment status across orders and billing_ledger.
    """
    from app.db.supabase_db import db_select

    # 1. Try orders table by id, order_number, or idempotency_key
    orders = await db_select("orders", filters={"id": key_or_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not orders:
        orders = await db_select("orders", filters={"order_number": key_or_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not orders:
        orders = await db_select("orders", filters={"idempotency_key": key_or_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)

    if orders:
        ord_obj = orders[0]
        pay_st = str(ord_obj.get("payment_status", "")).lower()
        is_paid = pay_st in ["paid", "completed", "succeeded"]
        return {
            "status": pay_st or "pending",
            "paid": is_paid,
            "order_id": ord_obj.get("id"),
            "order_number": ord_obj.get("order_number"),
            "amount": ord_obj.get("total_kes"),
            "mpesa_code": ord_obj.get("mpesa_code"),
            "payment_method": ord_obj.get("payment_method")
        }

    # 2. Try billing_ledger
    ledger = await db_select("billing_ledger", filters={"idempotency_key": key_or_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not ledger:
        ledger = await db_select("billing_ledger", filters={"checkout_request_id": key_or_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)

    if ledger:
        tx = ledger[0]
        st = str(tx.get("payment_status", "")).lower()
        return {
            "status": st,
            "paid": st in ["completed", "paid", "succeeded"],
            "transaction_id": tx.get("id"),
            "checkout_request_id": tx.get("checkout_request_id"),
            "mpesa_code": tx.get("trans_id"),
        }

    return {"status": "pending", "paid": False}

_ALLOWED_ORDER_TRANSITIONS: Dict[str, set[str]] = {
    "pending": {"pending", "processing", "cancelled"},
    "processing": {"processing", "shipped", "delivered", "completed", "cancelled", "refunded"},
    "shipped": {"shipped", "delivered", "completed", "refunded"},
    "delivered": {"delivered", "completed", "refunded"},
    "completed": {"completed", "refunded"},
    "cancelled": {"cancelled"},
    "refunded": {"refunded"},
}


async def update_status(order_id: str, current_status: str, next_status: str, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_update

    curr = (current_status or "pending").strip().lower()
    nxt = (next_status or "").strip().lower()
    if nxt not in _ALLOWED_ORDER_TRANSITIONS.get(curr, set()):
        return {"success": False, "error": f"Invalid state transition from {curr} to {nxt}"}
    if engine and hasattr(engine, "validate_transition"):
        try:
            engine.validate_transition(curr, nxt)
        except Exception as exc:
            logger.debug("Rust transition validator skipped: %s", exc)
    return await db_update(
        "orders",
        {"status": nxt},
        {"id": order_id},
        token=token or settings.SUPABASE_SERVICE_ROLE_KEY,
    )


async def update_order_status(order_id: str, current_status: str, next_status: str, token: Optional[str] = None) -> dict:
    """Explicit wrapper for updating order status."""
    return await update_status(order_id, current_status, next_status, token=token)


async def calc_yield(items: List[Dict[str, Any]]) -> int:
    return _rust_calc(items)


async def set_order_paid(order_id: str, token: Optional[str] = None) -> dict:
    """Mark an order as paid and processing via service role key, decrementing variant stock once."""
    from app.db.supabase_db import db_update

    svc_token = settings.SUPABASE_SERVICE_ROLE_KEY or token
    order = await get_order(order_id, token=svc_token)
    was_paid = bool(order and str(order.get("payment_status") or "").strip().lower() == "paid")
    curr_status = str((order or {}).get("status") or "pending").strip().lower()

    patch_data: Dict[str, Any] = {"payment_status": "paid"}
    if curr_status in {"", "pending", "processing"}:
        patch_data["status"] = "processing"

    res = await db_update("orders", patch_data, {"id": order_id}, token=svc_token)
    if res.get("success") and not was_paid:
        await _adjust_order_variant_stock(str(order_id), delta_sign=-1)
        await _append_tracking_event(
            str(order_id),
            status=patch_data.get("status", curr_status or "processing"),
            description="Payment confirmed and order queued for fulfillment.",
            location=((order or {}).get("shipping_address") or {}).get("city"),
            token=svc_token,
        )
    return res

# ==========================================
#  WISHLIST SERVICES
# ==========================================

async def get_user_wishlist(user_id: str, token: Optional[str] = None) -> List[dict]:
    from app.db.supabase_db import db_select
    return await db_select("wishlists", columns="*,product:products(*)", filters={"user_id": user_id}, token=token)

async def toggle_wishlist_item(user_id: str, product_id: str, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_select, db_insert, db_delete
    existing = await db_select("wishlists", filters={"user_id": user_id, "product_id": product_id}, token=token)
    if existing:
        await db_delete("wishlists", filters={"user_id": user_id, "product_id": product_id}, token=token)
        return {"status": "success", "action": "removed"}
    else:
        await db_insert("wishlists", {"user_id": user_id, "product_id": product_id}, token=token)
        return {"status": "success", "action": "added"}

# ==========================================
#  WALLET SERVICES
# ==========================================

async def get_user_wallet(user_id: str, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_select, db_insert
    results = await db_select("wallets", filters={"user_id": user_id}, token=token)
    if results:
        return results[0]
    # Auto-create wallet if missing
    new_wallet = {"user_id": user_id, "balance": 0.0, "currency": "KES"}
    res = await db_insert("wallets", new_wallet, token=token)
    if res.get("success") and res.get("data"):
        return res["data"][0]
    return {"user_id": user_id, "balance": 0.0, "currency": "KES"}

async def get_wallet_transactions(user_id: str, token: Optional[str] = None) -> List[dict]:
    from app.db.supabase_db import db_select
    return await db_select("wallet_transactions", filters={"user_id": user_id}, token=token)

async def top_up_wallet(user_id: str, amount: float, reference: str, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_insert, db_update
    wallet = await get_user_wallet(user_id, token=token)
    new_balance = wallet.get("balance", 0) + amount
    await db_update("wallets", {"balance": new_balance}, {"user_id": user_id}, token=token)
    await db_insert("wallet_transactions", {
        "user_id": user_id,
        "amount": amount,
        "type": "credit",
        "reference": reference,
        "balance_after": new_balance
    }, token=token)
    return {"status": "success", "new_balance": new_balance}

# ==========================================
#  ADDRESS SERVICES
# ==========================================

_ADDRESS_CORE_FIELDS = {"name", "email", "phone", "street", "city", "county", "is_default"}
_ADDRESS_OPTIONAL_FIELDS = {"apartment", "building", "floor", "postal_code"}


def _normalize_address_payload(address_data: dict) -> dict:
    """Keep address payload clean so CRUD works across mixed schemas."""
    payload: dict[str, Any] = {}
    for key in _ADDRESS_CORE_FIELDS.union(_ADDRESS_OPTIONAL_FIELDS):
        if key not in address_data:
            continue
        value = address_data.get(key)
        if isinstance(value, str):
            value = value.strip()
            if value == "":
                value = None
        payload[key] = value

    return payload


def _extract_address_error(res: Optional[dict]) -> str:
    if not isinstance(res, dict):
        return ""
    return str(res.get("error", "") or "")


def _address_fallback_payload(payload: dict) -> dict:
    """Drop non-core fields for older DB schemas and keep defaults."""
    fallback = {key: payload.get(key) for key in _ADDRESS_CORE_FIELDS if key in payload}
    if "name" not in fallback:
        fallback["name"] = "Address"
    if "is_default" not in fallback:
        fallback["is_default"] = False
    return fallback


async def get_user_addresses(user_id: str, token: Optional[str] = None) -> List[dict]:
    from app.db.supabase_db import db_select
    return await db_select("addresses", filters={"user_id": user_id}, token=token)

async def add_user_address(user_id: str, address_data: dict, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_insert, db_update
    payload = _normalize_address_payload(address_data)
    if payload.get("is_default"):
        await db_update("addresses", {"is_default": False}, {"user_id": user_id}, token=token)
    payload["user_id"] = user_id
    res = await db_insert("addresses", payload, token=token)

    if not res.get("success"):
        error_msg = _extract_address_error(res)
        if "column" in error_msg and "does not exist" in error_msg:
            fallback_payload = _address_fallback_payload(payload)
            fallback_payload["user_id"] = user_id
            res = await db_insert("addresses", fallback_payload, token=token)

    if res.get("success") and res.get("data"):
        return res["data"][0]
    raise ValueError(_extract_address_error(res) or "Failed to add address")

async def delete_user_address(user_id: str, address_id: str, token: Optional[str] = None):
    from app.db.supabase_db import db_delete
    await db_delete("addresses", filters={"id": address_id, "user_id": user_id}, token=token)

async def update_user_address(user_id: str, address_id: str, address_data: dict, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_update
    payload = _normalize_address_payload(address_data)
    if payload.get("is_default"):
        await db_update("addresses", {"is_default": False}, {"user_id": user_id}, token=token)
    res = await db_update("addresses", payload, {"id": address_id, "user_id": user_id}, token=token)

    if not res.get("success"):
        error_msg = _extract_address_error(res)
        if "column" in error_msg and "does not exist" in error_msg:
            fallback_payload = _address_fallback_payload(payload)
            res = await db_update("addresses", fallback_payload, {"id": address_id, "user_id": user_id}, token=token)

    if res.get("success") and res.get("data"):
        return res["data"][0]
    raise ValueError(_extract_address_error(res) or "Failed to update address")

# ==========================================
#  PAYMENT METHOD SERVICES
# ==========================================

async def get_user_payment_methods(user_id: str, token: Optional[str] = None) -> list[dict[str, Any]]:
    from app.db.supabase_db import db_select
    return await db_select("payment_methods", filters={"user_id": user_id}, token=token)

async def add_user_payment_method(user_id: str, method_data: dict, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_insert, db_update
    if method_data.get("is_default"):
        await db_update("payment_methods", {"is_default": False}, {"user_id": user_id}, token=token)
    method_data["user_id"] = user_id
    res = await db_insert("payment_methods", method_data, token=token)
    if res.get("success") and res.get("data"):
        return res["data"][0]
    return method_data

async def delete_user_payment_method(user_id: str, method_id: str, token: Optional[str] = None):
    from app.db.supabase_db import db_delete
    await db_delete("payment_methods", filters={"id": method_id, "user_id": user_id}, token=token)


async def update_user_payment_method(user_id: str, method_id: str, method_data: dict, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_update
    if method_data.get("is_default"):
        await db_update("payment_methods", {"is_default": False}, {"user_id": user_id}, token=token)
    res = await db_update("payment_methods", method_data, {"id": method_id, "user_id": user_id}, token=token)
    if res.get("success") and res.get("data"):
        return res["data"][0]
    return {**method_data, "id": method_id}

# ==========================================
#  ORDER TRACKING SERVICE
# ==========================================

async def get_order_tracking(order_id: str, token: Optional[str] = None) -> Optional[dict]:
    from app.db.supabase_db import db_select

    svc_token = token or settings.SUPABASE_SERVICE_ROLE_KEY
    results = await db_select("order_tracking", filters={"order_id": order_id}, token=svc_token)
    if results:
        record = results[0]
        raw_events = record.get("events") or record.get("history") or []
        if not isinstance(raw_events, list):
            raw_events = []

        events = []
        for event in raw_events:
            if not isinstance(event, dict):
                continue
            events.append({
                "status": event.get("status") or record.get("status") or "processing",
                "location": event.get("location"),
                "description": event.get("description") or event.get("label") or "Fulfillment step recorded.",
                "created_at": event.get("created_at") or record.get("updated_at") or record.get("created_at"),
            })

        if not events:
            events = [{
                "status": record.get("status", "processing"),
                "location": record.get("current_location"),
                "description": record.get("description", "Order is moving through fulfillment."),
                "created_at": record.get("updated_at") or record.get("created_at"),
            }]

        return {
            "order_id": order_id,
            "current_status": record.get("status", "processing"),
            "estimated_delivery": record.get("estimated_delivery"),
            "events": events,
        }

    # Honest milestone derivation from actual order.status when no carrier tracking rows exist
    order = await get_order(order_id, token=svc_token)
    if order:
        current_status = str(order.get("status") or "pending").strip().lower()
        event_map = {
            "pending": [
                {"status": "pending", "description": "Order placed and awaiting confirmation."},
            ],
            "processing": [
                {"status": "pending", "description": "Order placed successfully."},
                {"status": "processing", "description": "Payment confirmed and fulfillment started."},
            ],
            "shipped": [
                {"status": "pending", "description": "Order placed successfully."},
                {"status": "processing", "description": "Order packed and prepared for dispatch."},
                {"status": "shipped", "description": "Shipment is in transit to the customer."},
            ],
            "delivered": [
                {"status": "pending", "description": "Order placed successfully."},
                {"status": "processing", "description": "Order packed and prepared for dispatch."},
                {"status": "shipped", "description": "Shipment dispatched to destination."},
                {"status": "delivered", "description": "Order delivered to customer."},
            ],
            "completed": [
                {"status": "pending", "description": "Order placed successfully."},
                {"status": "processing", "description": "Order packed and prepared for dispatch."},
                {"status": "shipped", "description": "Shipment dispatched to destination."},
                {"status": "completed", "description": "Order completed."},
            ],
            "cancelled": [
                {"status": "pending", "description": "Order placed."},
                {"status": "cancelled", "description": "Order cancelled."},
            ],
            "refunded": [
                {"status": "pending", "description": "Order placed."},
                {"status": "refunded", "description": "Order refunded."},
            ],
        }
        est = "Delivered" if current_status in {"completed", "delivered"} else None
        return {
            "order_id": order_id,
            "current_status": current_status,
            "estimated_delivery": est,
            "events": [
                {
                    **event,
                    "location": None,
                    "created_at": order.get("created_at"),
                }
                for event in event_map.get(current_status, event_map["pending"])
            ],
        }
    return None


async def cancel_order(user_id: str, order_id: str, token: Optional[str] = None) -> dict:
    from app.db.supabase_db import db_update

    order = await get_order(order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY or token)
    if not order or str(order.get("user_id")) != user_id:
        raise ValueError("Order not found")

    current_status = str(order.get("status", "pending")).lower()
    if current_status not in {"pending", "processing"}:
        raise ValueError("Only pending or processing orders can be cancelled")

    was_paid = str(order.get("payment_status") or "").strip().lower() == "paid"

    await db_update(
        "orders",
        {"status": "cancelled", "payment_status": order.get("payment_status", "pending")},
        {"id": order_id, "user_id": user_id},
        token=settings.SUPABASE_SERVICE_ROLE_KEY or token,
    )
    if was_paid:
        await _adjust_order_variant_stock(str(order_id), delta_sign=1)

    await _append_tracking_event(
        order_id,
        status="cancelled",
        description="Order cancelled by customer from the shop dashboard.",
        location=(order.get("shipping_address") or {}).get("city"),
        token=settings.SUPABASE_SERVICE_ROLE_KEY or token,
    )

    refreshed = await get_order(order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY or token)
    if refreshed:
        return refreshed

    order["status"] = "cancelled"
    return order


async def get_dashboard_summary(user_id: str, token: Optional[str] = None) -> dict:
    orders = await get_user_orders(user_id, token=token)
    addresses = await get_user_addresses(user_id, token=token)
    payment_methods = await get_user_payment_methods(user_id, token=token)
    wishlist = await get_user_wishlist(user_id, token=token)
    recommendations = (await get_products(token=token))[:4]

    def is_order_paid(order: dict) -> bool:
        pay_st = str(order.get("payment_status") or "").strip().lower()
        ord_st = str(order.get("status") or "").strip().lower()
        pay_method = str(order.get("payment_method") or "").strip().lower()
        mpesa_ref = str(order.get("mpesa_code") or "").strip()

        # Immediate rejection: pending, unpaid, failed, cancelled
        if (
            not pay_st
            or pay_st in {"pending", "unpaid", "failed", "cancelled"}
            or ord_st in {"cancelled", "failed"}
        ):
            return False

        # For M-Pesa payments (or empty default): strictly require confirmed receipt (>= 8 chars) AND confirmed paid status
        if pay_method in {"mpesa", ""} or not pay_method:
            return bool(mpesa_ref and len(mpesa_ref) >= 8 and pay_st in {"paid", "completed", "succeeded", "success"})

        # For other payment methods: require confirmed paid status
        return pay_st in {"paid", "completed", "succeeded", "success"}

    paid_orders = [o for o in orders if is_order_paid(o)]
    active_statuses = {"processing", "shipped", "in_transit", "dispatched", "confirmed"}
    completed_statuses = {"completed", "delivered"}

    stats = {
        "total_orders": len(paid_orders),
        "active_orders": len([o for o in paid_orders if str(o.get("status", "")).lower() in active_statuses]),
        "completed_orders": len([o for o in paid_orders if str(o.get("status", "")).lower() in completed_statuses]),
        "total_spent_kes": sum(float(o.get("total_kes", 0) or 0) for o in paid_orders),
        "wishlist_items": len(wishlist),
        "saved_addresses": len(addresses),
        "saved_payment_methods": len(payment_methods),
    }

    return {
        "stats": stats,
        "recent_orders": orders[:20],
        "addresses": addresses,
        "payment_methods": payment_methods,
        "wishlist": wishlist,
        "recommendations": recommendations,
    }
