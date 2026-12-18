import logging
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from typing import Optional
import random
from app.core import security
from app.schemas import shop as schemas
from app.services import mpesa_c2b, shop_service

logger = logging.getLogger(__name__)
router = APIRouter()

def get_token(request: Request) -> Optional[str]:
    """Extract raw token from Authorization header"""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return None

def get_user_id(current_user: dict) -> str:
    user_id = current_user.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(status_code=401, detail="User ID not found in token")
    return user_id

@router.get("/products", response_model=list[schemas.Product])
async def get_products(category: Optional[str] = None, token: Optional[str] = Depends(get_token)):
    """
    Get all active products, optionally filtered by category.
    """
    products = await shop_service.get_products(category, token=token)
    return products

@router.get("/products/{product_id}", response_model=schemas.Product)
async def get_product_detail(product_id: str, token: Optional[str] = Depends(get_token)):
    """
    Get single product details.
    """
    product = await shop_service.get_product_by_id(product_id, token=token)
    if not product:
         raise HTTPException(status_code=404, detail="Product not found")
    return product

@router.post("/cart/add", response_model=dict)
async def add_to_cart(item: schemas.CartItemAdd):
    """
    Add item to session cart.
    """
    return {"status": "success", "message": "Item added to cart"}

@router.post("/checkout/init", response_model=dict)
async def initialize_checkout(
    order_in: schemas.OrderCreate,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Initialize payment for order.
    """
    # 1. Identity Extraction (API concerns)
    user_id = current_user.get("sub") if current_user else None
    
    # 2. Preliminary Validation
    if not user_id:
        # Check for bypass in service layer via order_result, 
        # but for now we require auth unless we're in a bypass state
        pass # Will be handled by service layer's logic if we want to allow guest checkouts

    order_result = await shop_service.create_order(order_in, user_id=user_id, token=token)
    if order_result["status"] == "error":
        # Check if it was an auth error
        if "Authentication required" in str(order_result.get("message", "")):
             raise HTTPException(status_code=401, detail=order_result["message"])
        raise HTTPException(status_code=500, detail=order_result["message"])

    return {
        **order_result,
        "payment_info": order_result.get("payment_info", {})
    }

@router.post("/checkout/callback/mpesa")
async def mpesa_callback(request: Request, payload: dict):
    """
    Public webhook for Safaricom Daraja API.
    Verifies webhook secret or Safaricom IP allowlist before processing.
    """
    return await shop_service.process_mpesa_callback(payload, request=request)


@router.post("/checkout/c2b/validation")
async def mpesa_c2b_validation(request: Request, payload: dict):
    """Validate incoming M-Pesa C2B webhooks before confirmation."""
    return await mpesa_c2b.validate_c2b(request, payload)


@router.post("/checkout/c2b/confirmation")
async def mpesa_c2b_confirmation(request: Request, payload: dict):
    """Persist and route M-Pesa C2B confirmations."""
    return await mpesa_c2b.confirm_c2b(request, payload)

@router.get("/checkout/status/{idempotency_key}")
async def get_checkout_status(
    idempotency_key: str,
    phone: Optional[str] = None,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token),
):
    """
    Poll point for frontend to check if M-Pesa callback or payment landed.
    Requires authenticated order owner or matching guest order phone verification.
    """
    from app.core.config import settings
    from app.db.supabase_db import db_select

    svc_token = settings.SUPABASE_SERVICE_ROLE_KEY or token
    order = None
    for col in ("id", "order_number", "idempotency_key"):
        rows = await db_select("orders", filters={col: idempotency_key}, limit=1, token=svc_token)
        if rows:
            order = rows[0]
            break

    if order:
        _authorize_mpesa_order(order, current_user, phone=phone, require_phone_for_guest=True)
        return await shop_service.get_payment_status(idempotency_key, token=svc_token)

    ledger = await db_select("billing_ledger", filters={"idempotency_key": idempotency_key}, limit=1, token=svc_token)
    if not ledger:
        ledger = await db_select("billing_ledger", filters={"checkout_request_id": idempotency_key}, limit=1, token=svc_token)

    if ledger:
        tx = ledger[0]
        meta = tx.get("metadata") if isinstance(tx.get("metadata"), dict) else {}
        tx_uid = tx.get("user_id") or meta.get("user_id")
        if tx_uid:
            if not current_user:
                raise HTTPException(status_code=401, detail="Authentication required")
            if str(current_user.get("sub")) != str(tx_uid):
                raise HTTPException(status_code=403, detail="Access denied")
        else:
            tx_phone = _phone_tail(meta.get("phone") or tx.get("msisdn_normalized"))
            req_phone = _phone_tail(phone)
            if not current_user and (not tx_phone or not req_phone or tx_phone != req_phone):
                raise HTTPException(status_code=403, detail="Access denied")
        return await shop_service.get_payment_status(idempotency_key, token=svc_token)

    if not current_user and not _phone_tail(phone):
        raise HTTPException(status_code=401, detail="Authentication required")
    return {"status": "pending", "paid": False}


def _phone_tail(phone_value: Optional[str]) -> str:
    digits = "".join(filter(str.isdigit, str(phone_value or "")))
    return digits[-9:] if len(digits) >= 9 else digits


def _authorize_mpesa_order(
    order: dict,
    current_user: Optional[dict],
    phone: Optional[str] = None,
    require_phone_for_guest: bool = False,
) -> None:
    order_user_id = order.get("user_id")
    if order_user_id is not None and str(order_user_id).strip() != "":
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required")
        if str(current_user.get("sub")) != str(order_user_id):
            raise HTTPException(status_code=403, detail="Access denied")
        return

    if require_phone_for_guest:
        shipping_addr = order.get("shipping_address") or {}
        order_phone = (
            order.get("mpesa_phone")
            or (shipping_addr.get("mpesa_phone") if isinstance(shipping_addr, dict) else None)
            or (shipping_addr.get("phone") if isinstance(shipping_addr, dict) else None)
        )
        req_tail = _phone_tail(phone)
        order_tail = _phone_tail(order_phone)
        if not order_tail or not req_tail or req_tail != order_tail:
            raise HTTPException(status_code=403, detail="Access denied")


@router.post("/checkout/mpesa-push")
async def send_mpesa_push(
    push_in: schemas.MpesaPushRequest,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
):
    """
    Trigger or re-trigger M-Pesa STK Push prompt to customer's phone.
    """
    from app.core.config import settings
    order = await shop_service.get_order(push_in.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    _authorize_mpesa_order(order, current_user, phone=push_in.phone, require_phone_for_guest=True)

    order_total = float(order.get("total_kes") or 0)
    amount = order_total if order_total > 0 else float(push_in.amount or 0)
    res = await shop_service.initiate_mpesa_stk_push(
        phone=push_in.phone,
        amount=amount,
        order_number=order.get("order_number", push_in.order_id),
        order_id=str(order.get("id", push_in.order_id)),
        id_key=order.get("idempotency_key"),
    )
    return res


@router.post("/checkout/confirm-mpesa")
async def confirm_mpesa_checkout(
    confirm_in: schemas.MpesaConfirmRequest,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
):
    """
    Confirm M-Pesa payment with customer receipt code / verification.
    """
    from app.core.config import settings
    from app.db.supabase_db import db_select

    order = await shop_service.get_order(confirm_in.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not order:
        res = await db_select("orders", filters={"order_number": confirm_in.order_id}, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if res:
            order = res[0]
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    _authorize_mpesa_order(order, current_user, phone=confirm_in.phone, require_phone_for_guest=True)

    verified_order_id = str(order.get("id") or confirm_in.order_id)
    result = await shop_service.confirm_mpesa_payment(
        order_id=verified_order_id,
        mpesa_code=confirm_in.mpesa_code,
        checkout_request_id=confirm_in.checkout_request_id,
    )
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result.get("message", "Payment confirmation failed"))
    return result

@router.get("/orders", response_model=list[schemas.Order])
async def get_user_orders(
    email: Optional[str] = None,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Get orders for the current user.
    """
    user_id = get_user_id(current_user)
    orders = await shop_service.get_user_orders(user_id=user_id, token=token)
    return orders


@router.get("/dashboard", response_model=schemas.ShopDashboardSummary)
async def get_dashboard_summary(
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    return await shop_service.get_dashboard_summary(user_id, token=token)

@router.get("/orders/{order_id}", response_model=schemas.Order)
async def get_order_detail(
    order_id: str,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Get full order details including items.
    """
    # Security check: If logged in, must own the order or be guest bypass
    order = await shop_service.get_order(order_id, token=token)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    user_id = current_user.get("sub") if current_user else None
    
    # If it's a guest user (no auth), allow if order belongs to no user (guest order)
    if not current_user:
        if order.get("user_id") is not None:
             raise HTTPException(status_code=403, detail="Access denied")
    else:
        # If logged in, must own the order
        if str(order.get("user_id")) != str(user_id):
             raise HTTPException(status_code=403, detail="Access denied")
             
    return order

#  NEW ENDPOINTS
# ==========================================

@router.post("/checkout/coupon/validate", response_model=schemas.CouponValidationResult)
async def validate_coupon(
    coupon_in: schemas.CouponValidationRequest,
    token: Optional[str] = Depends(get_token)
):
    """Validate a coupon code via the Rust engine"""
    return await shop_service.apply_coupon_code(coupon_in.code, coupon_in.amount)

# --- Wallet ---
@router.get("/wallet", response_model=schemas.Wallet)
async def get_wallet(current_user: dict = Depends(security.get_current_user), token: Optional[str] = Depends(get_token)):
    user_id = get_user_id(current_user)
    return await shop_service.get_user_wallet(user_id, token=token)

@router.get("/wallet/transactions", response_model=list[schemas.WalletTransaction])
async def get_transactions(current_user: dict = Depends(security.get_current_user), token: Optional[str] = Depends(get_token)):
    user_id = get_user_id(current_user)
    return await shop_service.get_wallet_transactions(user_id, token=token)

@router.post("/wallet/topup")
async def top_up_wallet(
    amount: float,
    reference: str = "Self-Topup",
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    raise HTTPException(
        status_code=403,
        detail="Direct wallet self-topup is disabled. Complete a verified M-Pesa C2B or Stripe payment settlement.",
    )

# --- Wishlist ---
@router.get("/wishlist", response_model=list[schemas.WishlistItem])
@router.get("/wishlist/", response_model=list[schemas.WishlistItem])
async def get_wishlist(
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = current_user.get("sub") if current_user else None
    if not user_id:
        return []
    return await shop_service.get_user_wishlist(user_id, token=token)

@router.post("/wishlist")
@router.post("/wishlist/")
async def handle_post_wishlist(
    request: Request,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = current_user.get("sub") if current_user else None
    product_id = None
    try:
        body = await request.json()
        if isinstance(body, dict):
            product_id = body.get("product_id") or body.get("id")
    except Exception as exc:
        logger.warning("Failed to parse wishlist request JSON: %s", exc)

    if not product_id:
        product_id = request.query_params.get("product_id")

    if user_id and product_id:
        return await shop_service.toggle_wishlist_item(user_id, str(product_id), token=token)
    elif user_id:
        return await shop_service.get_user_wishlist(user_id, token=token)
    return []

@router.post("/wishlist/{product_id}")
@router.post("/wishlist/{product_id}/")
@router.delete("/wishlist/{product_id}")
@router.delete("/wishlist/{product_id}/")
async def toggle_wishlist(
    product_id: str,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = current_user.get("sub") if current_user else None
    if not user_id:
        return {"status": "success", "action": "added"}
    return await shop_service.toggle_wishlist_item(user_id, product_id, token=token)

# --- Addresses ---
@router.get("/addresses", response_model=list[schemas.Address])
async def get_addresses(current_user: dict = Depends(security.get_current_user), token: Optional[str] = Depends(get_token)):
    user_id = get_user_id(current_user)
    return await shop_service.get_user_addresses(user_id, token=token)

@router.post("/addresses", response_model=schemas.Address)
async def add_address(
    address_in: schemas.AddressCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    try:
        return await shop_service.add_user_address(user_id, address_in.model_dump(), token=token)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

@router.delete("/addresses/{address_id}")
async def delete_address(
    address_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    await shop_service.delete_user_address(user_id, address_id, token=token)
    return {"status": "success"}

@router.put("/addresses/{address_id}", response_model=schemas.Address)
async def update_address(
    address_id: str,
    address_in: schemas.AddressCreate, # Using same schema for update for simplicity
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    try:
        return await shop_service.update_user_address(user_id, address_id, address_in.model_dump(), token=token)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

# --- Tracking ---
@router.get("/orders/{order_id}/tracking", response_model=schemas.TrackingInfo)
async def track_order(
    order_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    orders = await shop_service.get_user_orders(user_id, token=token)
    if not any(str(o["id"]) == order_id for o in orders):
         raise HTTPException(status_code=403, detail="Order not found or access denied")

    info = await shop_service.get_order_tracking(order_id, token=token)
    if not info:
        raise HTTPException(status_code=404, detail="Tracking info not found")
    return info

# --- Suggestions ---
@router.get("/suggestions", response_model=list[schemas.Product])
async def get_suggestions(current_user: dict = Depends(security.get_current_user), token: Optional[str] = Depends(get_token)):
    """
    For MVP, we shuffle products or pick 'Featured'.
    """
    all_products = await shop_service.get_products(token=token)
    # Simple Shuffle for variety
    if all_products:
        random.shuffle(all_products)
        return all_products[:4]
    return []

# --- Payment Methods ---
@router.get("/payment-methods", response_model=list[schemas.PaymentMethod])
async def get_payment_methods(current_user: dict = Depends(security.get_current_user), token: Optional[str] = Depends(get_token)):
    user_id = get_user_id(current_user)
    return await shop_service.get_user_payment_methods(user_id, token=token)

@router.post("/payment-methods", response_model=schemas.PaymentMethod)
async def add_payment_method(
    method_in: schemas.PaymentMethodCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    return await shop_service.add_user_payment_method(user_id, method_in.model_dump(), token=token)

@router.delete("/payment-methods/{method_id}")
async def delete_payment_method(
    method_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    await shop_service.delete_user_payment_method(user_id, method_id, token=token)
    return {"status": "success"}


@router.put("/payment-methods/{method_id}", response_model=schemas.PaymentMethod)
async def update_payment_method(
    method_id: str,
    method_in: schemas.PaymentMethodUpdate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    return await shop_service.update_user_payment_method(user_id, method_id, method_in.model_dump(), token=token)


@router.post("/orders/{order_id}/cancel", response_model=schemas.Order)
async def cancel_order(
    order_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    user_id = get_user_id(current_user)
    try:
        return await shop_service.cancel_order(user_id, order_id, token=token)
    except ValueError as exc:
        message = str(exc)
        status_code = 404 if message == "Order not found" else 400
        raise HTTPException(status_code=status_code, detail=message)

# --- Invoice ---
@router.get("/orders/{order_id}/invoice")
async def download_invoice(
    order_id: str,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Download PDF Invoice"""
    
    # Security check
    user_id = current_user.get("sub") if current_user else None
    
    order = await shop_service.get_order(order_id, token=token)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # If it's a guest user, allow if order has no user_id
    if not current_user:
        if order.get("user_id") is not None:
             raise HTTPException(status_code=403, detail="Access denied")
    else:
        # If logged in, must own the order
        if str(order.get("user_id")) != str(user_id):
             raise HTTPException(status_code=403, detail="Access denied")
          
    try:
        invoice_buffer = await shop_service.generate_invoice_pdf(order_id, token=token)
        order_ref = order.get("order_number") or order_id
        return StreamingResponse(
            invoice_buffer,
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'inline; filename="Invoice-{order_ref}.html"'},
        )
    except Exception as e:
        logger.error(f"Invoice Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate invoice")
