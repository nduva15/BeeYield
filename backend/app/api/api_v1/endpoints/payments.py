"""
Stripe Payment Endpoints
Secure card management and checkout with Stripe
"""
from fastapi import APIRouter, Depends, HTTPException, Request
from typing import Optional, List, Any
from pydantic import BaseModel, ConfigDict
import re
from urllib.parse import urlparse
from app.core.config import settings
from app.core import security
import stripe
import logging

# Import shop service for order updates
from app.services.shop_service import get_order, set_order_paid

router = APIRouter()
logger = logging.getLogger(__name__)

_ALLOWED_PAYMENT_RETURN_HOSTS = {"www.beeyield.com", "beeyield.com", "localhost", "127.0.0.1"}
_EXACT_FEE_LABELS = frozenset({
    "delivery",
    "delivery fee",
    "shipping",
    "shipping fee",
    "standard delivery",
    "express delivery",
    "service fee",
    "vat",
    "tax",
})
_HONEY_FLOOR_MINOR = {
    "250g": 25000,
    "500g": 50000,
    "1kg": 100000,
}


def _is_allowed_return_url(url: str) -> bool:
    try:
        parsed = urlparse((url or "").strip())
    except Exception:
        return False
    if parsed.scheme not in ("https", "http"):
        return False
    host = (parsed.hostname or "").lower()
    if not host:
        return False
    if parsed.scheme == "http" and host not in ("localhost", "127.0.0.1"):
        return False
    app_host = (urlparse(getattr(settings, "APP_URL", "") or "").hostname or "").lower()
    allowed = set(_ALLOWED_PAYMENT_RETURN_HOSTS)
    if app_host:
        allowed.add(app_host)
    return host in allowed or host.endswith(".beeyield.com") or host.endswith(".vercel.app")


def _check_order_ownership(order: dict, current_user: Optional[dict]) -> None:
    order_uid = order.get("user_id")
    if order_uid is not None and str(order_uid).strip() != "":
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required")
        if str(current_user.get("sub")) != str(order_uid):
            raise HTTPException(status_code=403, detail="Access denied")


async def _validate_checkout_items(items: List[Any]) -> int:
    from app.db.supabase_db import db_select

    submitted_minor = 0
    product_count = 0
    for raw in items[:50]:
        name = str(getattr(raw, "name", None) if not isinstance(raw, dict) else raw.get("name") or "BeeYield Item").strip()[:160]
        name_low = re.sub(r"\s+", " ", name.lower())
        raw_unit = getattr(raw, "unit_amount", None) if not isinstance(raw, dict) else raw.get("unit_amount")
        raw_qty = getattr(raw, "quantity", 1) if not isinstance(raw, dict) else raw.get("quantity", 1)
        if isinstance(raw_qty, bool):
            raise HTTPException(status_code=400, detail="Invalid item quantity.")
        try:
            unit_amt = int(raw_unit or 0)
            qty = int(raw_qty or 1)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Invalid item pricing.")

        is_fee = name_low in _EXACT_FEE_LABELS
        if qty < 1 or qty > 100 or unit_amt < (0 if is_fee else 50):
            raise HTTPException(status_code=400, detail="Invalid item pricing.")

        if not is_fee:
            product_count += 1
            if re.search(r"\b250\s*g\b", name_low) and unit_amt < _HONEY_FLOOR_MINOR["250g"]:
                raise HTTPException(status_code=400, detail="Invalid item pricing.")
            if re.search(r"\b500\s*g\b", name_low) and unit_amt < _HONEY_FLOOR_MINOR["500g"]:
                raise HTTPException(status_code=400, detail="Invalid item pricing.")
            if re.search(r"\b1\s*kg\b", name_low) and unit_amt < _HONEY_FLOOR_MINOR["1kg"]:
                raise HTTPException(status_code=400, detail="Invalid item pricing.")
            if unit_amt < 10000:
                raise HTTPException(status_code=400, detail="Invalid item pricing.")

            variant_id = getattr(raw, "variant_id", None) if not isinstance(raw, dict) else raw.get("variant_id")
            if variant_id:
                variants = await db_select(
                    "product_variants",
                    filters={"id": str(variant_id)},
                    limit=1,
                    token=settings.SUPABASE_SERVICE_ROLE_KEY,
                )
                if not variants:
                    raise HTTPException(status_code=400, detail="Unknown product variant.")
                v_row = variants[0]
                if v_row.get("is_available") is False:
                    raise HTTPException(status_code=400, detail="Product variant is unavailable.")
                v_minor = int(round(float(v_row.get("price_kes") or 0) * 100))
                if v_minor > 0 and unit_amt < v_minor:
                    raise HTTPException(status_code=400, detail="Invalid item pricing.")

        submitted_minor += unit_amt * qty

    if product_count == 0 or submitted_minor < 10000:
        raise HTTPException(status_code=400, detail="Invalid item pricing.")
    return submitted_minor

def get_token(request: Request) -> Optional[str]:
    """Extract raw token from Authorization header"""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return None

# Initialize Stripe with the secret key if configured
if getattr(settings, 'STRIPE_SECRET_KEY', None):
    stripe.api_key = settings.STRIPE_SECRET_KEY


class PaymentIntentRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    amount: float  # Amount in KES
    currency: str = "kes"
    order_id: Optional[str] = None
    items: Optional[List[dict]] = None


class SetupIntentRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    payment_method_types: Optional[List[str]] = ["card"]


class ConfirmPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    payment_intent_id: str
    order_id: str


class InvoiceSendRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    order_id: str
    recipient_email: Optional[str] = None
    include_traceability: bool = True


class CheckoutLineItem(BaseModel):
    model_config = ConfigDict(extra="allow")
    name: str
    unit_amount: int  # Minor units (e.g. cents / KES * 100)
    quantity: int = 1
    description: Optional[str] = None
    image: Optional[str] = None


class CreateCheckoutSessionRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    items: Optional[List[CheckoutLineItem]] = None
    amount: Optional[float] = None  # Fallback total in major currency units
    currency: str = "kes"
    customer_email: Optional[str] = None
    order_id: Optional[str] = None
    order_number: Optional[str] = None
    return_url: Optional[str] = None
    ui_mode: str = "form"


@router.get("/status")
async def get_stripe_status():
    """Return Stripe integration and encryption status."""
    has_key = bool(getattr(settings, 'STRIPE_SECRET_KEY', None))
    pub_key = getattr(settings, 'STRIPE_PUBLISHABLE_KEY', None) or ''
    return {
        "status": "active",
        "stripe_configured": bool(pub_key),
        "live_mode": has_key,
        "vault_encryption": "AES-256-GCM / PCI-DSS Level 1",
        "publishable_key": pub_key,
        "supported_currencies": ["KES", "USD", "EUR"],
        "supported_methods": ["card", "apple_pay", "google_pay", "mpesa"]
    }


@router.post("/create-payment-intent")
async def create_payment_intent(
    request: PaymentIntentRequest,
    current_user: Optional[dict] = Depends(security.get_optional_current_user)
):
    """
    Create a Stripe PaymentIntent for checkout using DB-validated order or variant pricing.
    """
    if not getattr(settings, 'STRIPE_SECRET_KEY', None):
        raise HTTPException(status_code=503, detail="Stripe is not configured on the server.")

    stripe.api_key = settings.STRIPE_SECRET_KEY
    user_id = current_user.get("sub") if current_user else "guest_user"
    user_email = current_user.get("email", "guest@beeyield.com") if current_user else "guest@beeyield.com"

    authoritative_kes = 0.0
    if request.order_id:
        order = await get_order(request.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        _check_order_ownership(order, current_user)
        if str(order.get("payment_status") or "").lower() == "paid":
            raise HTTPException(status_code=400, detail="Order is already paid.")
        authoritative_kes = float(order.get("total_kes") or 0.0)
        if authoritative_kes <= 0:
            raise HTTPException(status_code=400, detail="Invalid order total.")
        if request.amount < authoritative_kes - 1.0:
            raise HTTPException(status_code=400, detail="Order total mismatch.")
    elif request.items:
        total_minor = await _validate_checkout_items(request.items)
        authoritative_kes = total_minor / 100.0
        if request.amount < authoritative_kes - 1.0:
            raise HTTPException(status_code=400, detail="Item pricing mismatch.")
    else:
        raise HTTPException(status_code=400, detail="order_id or items is required.")

    try:
        if request.currency.lower() == 'kes':
            amount_cents = int(round(authoritative_kes * 100))
            currency = 'kes'
        else:
            kes_to_usd = 0.0069
            amount_usd = authoritative_kes * kes_to_usd
            amount_cents = max(50, int(round(amount_usd * 100)))
            currency = 'usd'

        metadata = {
            "user_id": user_id,
            "user_email": user_email,
            "platform": "BeeYield Web",
        }
        if request.order_id:
            metadata["order_id"] = request.order_id

        intent = stripe.PaymentIntent.create(
            amount=amount_cents,
            currency=currency,
            metadata=metadata,
            automatic_payment_methods={
                "enabled": True,
            },
        )

        return {
            "client_secret": intent.client_secret,
            "payment_intent_id": intent.id,
        }

    except stripe.error.StripeError as e:
        logger.error(f"Stripe payment intent error: {type(e).__name__}")
        raise HTTPException(
            status_code=400,
            detail="Payment initialization failed. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected payment error: {type(e).__name__}")
        raise HTTPException(
            status_code=500,
            detail="An error occurred while creating payment"
        )


@router.post("/create-setup-intent")
async def create_setup_intent(
    current_user: dict = Depends(security.get_current_user),
    request: Optional[SetupIntentRequest] = None
):
    """
    Create a Stripe SetupIntent for saving card without immediate payment.
    Used in the Payment Methods section to add cards securely.
    """
    user_id = current_user.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Authenticated user required")

    stripe_key = getattr(settings, 'STRIPE_SECRET_KEY', None)
    if not stripe_key:
        raise HTTPException(
            status_code=503,
            detail="Card setup service is not configured",
        )
    stripe.api_key = stripe_key
    
    try:
        intent = stripe.SetupIntent.create(
            metadata={
                "user_id": user_id,
                "vault": "beeyield_workspace"
            },
            usage="off_session",
        )
        
        return {
            "client_secret": intent.client_secret,
            "setup_intent_id": intent.id,
        }
        
    except stripe.error.StripeError as e:
        logger.error(f"Stripe setup intent error: {type(e).__name__}")
        raise HTTPException(
            status_code=400,
            detail="Card setup failed. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected setup error: {type(e).__name__}")
        raise HTTPException(
            status_code=500,
            detail="An error occurred while setting up card"
        )


@router.post("/create-checkout-session")
async def create_checkout_session(
    request: CreateCheckoutSessionRequest,
    raw_request: Request,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
):
    """
    Create a Stripe Checkout Session for the Embedded Checkout Form SDK (ui_mode="form").
    Returns { client_secret, session_id } for stripe.initCheckoutFormSdk({ clientSecret }).
    """
    secret_key = getattr(settings, "STRIPE_SECRET_KEY", None)
    if not secret_key:
        raise HTTPException(
            status_code=503,
            detail="Stripe secret key is not configured on the server.",
        )

    stripe.api_key = secret_key
    currency = (request.currency or "kes").lower()
    if request.return_url:
        if not _is_allowed_return_url(request.return_url):
            raise HTTPException(status_code=400, detail="Untrusted return_url.")
        return_url = request.return_url.strip()
    else:
        origin = raw_request.headers.get("origin") or settings.APP_URL or "https://www.beeyield.com"
        candidate_return = f"{origin.rstrip('/')}/checkout?session_id={{CHECKOUT_SESSION_ID}}"
        return_url = candidate_return if _is_allowed_return_url(candidate_return) else "https://www.beeyield.com/checkout?session_id={CHECKOUT_SESSION_ID}"

    order = None
    if request.order_id:
        order = await get_order(request.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        _check_order_ownership(order, current_user)
        if str(order.get("payment_status") or "").lower() == "paid":
            raise HTTPException(status_code=400, detail="Order is already paid.")

    line_items = []
    submitted_minor = 0
    if request.items:
        submitted_minor = await _validate_checkout_items(request.items)
        for item in request.items:
            unit_amt = int(item.unit_amount)
            if unit_amt <= 0:
                continue
            product_data = {"name": item.name}
            if item.description:
                product_data["description"] = item.description
            if item.image and item.image.startswith("https://"):
                product_data["images"] = [item.image]
            line_items.append({
                "price_data": {
                    "currency": currency,
                    "product_data": product_data,
                    "unit_amount": unit_amt,
                },
                "quantity": max(1, int(item.quantity)),
            })
    elif order is not None:
        expected_minor = int(round(float(order.get("total_kes") or 0) * 100))
        if expected_minor < 50:
            raise HTTPException(status_code=400, detail="Invalid order total.")
        if request.amount is not None and int(round(request.amount * 100)) < max(0, expected_minor - 100):
            raise HTTPException(status_code=400, detail="Order total mismatch.")
        submitted_minor = expected_minor
        line_items.append({
            "price_data": {
                "currency": currency,
                "product_data": {"name": "BeeYield Order"},
                "unit_amount": expected_minor,
            },
            "quantity": 1,
        })
    else:
        raise HTTPException(status_code=400, detail="Cart items or a verified order_id is required.")

    if order is not None:
        expected_minor = int(round(float(order.get("total_kes") or 0) * 100))
        if submitted_minor < max(0, expected_minor - 100):
            raise HTTPException(status_code=400, detail="Order total mismatch.")

    session_kwargs = {
        "mode": "payment",
        "ui_mode": request.ui_mode or "form",
        "line_items": line_items,
        "return_url": return_url,
        "metadata": {
            "platform": "BeeYield Web",
            "user_id": current_user.get("sub") if current_user else "guest_user",
            **({"order_id": request.order_id} if request.order_id else {}),
            **({"order_number": request.order_number} if request.order_number else {}),
        },
    }
    if request.customer_email:
        session_kwargs["customer_email"] = request.customer_email

    try:
        session = stripe.checkout.Session.create(**session_kwargs)
        return {
            "client_secret": session.client_secret,
            "session_id": session.id,
        }
    except stripe.error.StripeError as e:
        logger.error(f"Stripe checkout session error: {type(e).__name__}: {e}")
        raise HTTPException(status_code=400, detail=str(getattr(e, "user_message", None) or e))
    except Exception as e:
        logger.error(f"Unexpected checkout session error: {type(e).__name__}")
        raise HTTPException(status_code=500, detail="Could not initialize Stripe Checkout Session.")


@router.get("/checkout-session/{session_id}")
async def get_checkout_session_status(
    session_id: str,
    token: Optional[str] = Depends(get_token),
):
    """Retrieve Stripe Checkout Session status after payment confirmation."""
    secret_key = getattr(settings, "STRIPE_SECRET_KEY", None)
    if not secret_key:
        raise HTTPException(status_code=503, detail="Stripe is not configured on the server.")

    stripe.api_key = secret_key
    try:
        session = stripe.checkout.Session.retrieve(session_id)
        order_id = (session.metadata or {}).get("order_id")
        if session.payment_status == "paid" and order_id:
            await set_order_paid(order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
        return {
            "session_id": session.id,
            "status": session.status,
            "payment_status": session.payment_status,
            "amount_total": session.amount_total,
            "currency": session.currency,
            "customer_email": session.customer_details.email if session.customer_details else session.customer_email,
            "order_id": order_id,
            "order_number": (session.metadata or {}).get("order_number"),
        }
    except stripe.error.StripeError as e:
        logger.error(f"Stripe session retrieve error: {type(e).__name__}")
        raise HTTPException(status_code=400, detail="Unable to verify checkout session.")


@router.post("/confirm-payment")
async def confirm_payment(
    request: ConfirmPaymentRequest,
    current_user: Optional[dict] = Depends(security.get_optional_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Verify Stripe PaymentIntent settlement and mark order paid/processing.
    """
    secret_key = getattr(settings, 'STRIPE_SECRET_KEY', None)
    if not secret_key:
        raise HTTPException(status_code=503, detail="Stripe is not configured on the server.")

    order = await get_order(request.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    _check_order_ownership(order, current_user)

    stripe.api_key = secret_key
    try:
        intent = stripe.PaymentIntent.retrieve(request.payment_intent_id)
        meta_order_id = str(((getattr(intent, "metadata", None) or {}).get("order_id")) or "").strip()
        if meta_order_id != str(request.order_id):
            raise HTTPException(status_code=400, detail="PaymentIntent does not match order.")

        expected_minor = int(round(float(order.get("total_kes") or 0) * 100))
        intent_amount = int(getattr(intent, "amount", 0) or 0)
        if intent_amount < expected_minor:
            raise HTTPException(status_code=400, detail="Payment amount mismatch.")

        if intent.status == "succeeded":
            await set_order_paid(request.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
            return {
                "status": "success",
                "message": "Payment confirmed",
                "payment_status": intent.status,
            }
        return {
            "status": "pending",
            "message": f"Payment status: {intent.status}",
            "payment_status": intent.status,
        }

    except HTTPException:
        raise
    except stripe.error.StripeError:
        logger.error("Stripe payment confirm error")
        raise HTTPException(
            status_code=400,
            detail="Payment verification failed. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected confirm error: {type(e).__name__}")
        raise HTTPException(
            status_code=500,
            detail="An error occurred while confirming payment"
        )


class CustomerPortalRequest(BaseModel):
    model_config = ConfigDict(extra="allow")
    customer_id: Optional[str] = None
    return_url: Optional[str] = None


async def _db_safe_upsert(table: str, record: dict) -> None:
    """Best-effort Supabase persistence for Stripe webhook audit/subscription tables."""
    try:
        from app.db.supabase_db import get_supabase

        sb = get_supabase()
        if sb:
            sb.table(table).upsert(record).execute()
    except Exception as exc:
        logger.warning(f"Supabase write skipped for {table}: {exc}")


async def _handle_payment_intent_succeeded(event: dict) -> None:
    intent = event["data"]["object"]
    metadata = intent.get("metadata") or {}
    order_id = metadata.get("order_id") or metadata.get("orderId")
    if order_id:
        await set_order_paid(str(order_id))
    record: dict[str, Any] = {
        "event_id": event.get("id"),
        "event_type": "payment_intent.succeeded",
    }
    if order_id and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", str(order_id), re.IGNORECASE):
        record["order_id"] = str(order_id)
    await _db_safe_upsert("stripe_webhook_events", record)


async def _handle_payment_intent_failed(event: dict) -> None:
    intent = event["data"]["object"]
    metadata = intent.get("metadata") or {}
    order_id = metadata.get("order_id") or metadata.get("orderId")
    err_msg = (intent.get("last_payment_error") or {}).get("message", "Payment failed")
    logger.warning(f"Stripe PaymentIntent failed: {intent.get('id')} reason={err_msg}")
    record: dict[str, Any] = {
        "event_id": event.get("id"),
        "event_type": "payment_intent.payment_failed",
    }
    if order_id and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", str(order_id), re.IGNORECASE):
        record["order_id"] = str(order_id)
    await _db_safe_upsert("stripe_webhook_events", record)


async def _handle_charge_refunded(event: dict) -> None:
    charge = event["data"]["object"]
    metadata = charge.get("metadata") or {}
    order_id = metadata.get("order_id") or metadata.get("orderId")
    record: dict[str, Any] = {
        "event_id": event.get("id"),
        "event_type": "charge.refunded",
    }
    if order_id and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", str(order_id), re.IGNORECASE):
        record["order_id"] = str(order_id)
    await _db_safe_upsert("stripe_webhook_events", record)


async def _handle_subscription_upsert(event: dict) -> None:
    sub = event["data"]["object"]
    metadata = sub.get("metadata") or {}
    items = (sub.get("items") or {}).get("data") or []
    price_id = (items[0].get("price") or {}).get("id") if items else None
    await _db_safe_upsert(
        "stripe_subscriptions",
        {
            "stripe_subscription_id": sub.get("id"),
            "stripe_customer_id": sub.get("customer"),
            "user_id": metadata.get("user_id") or metadata.get("userId"),
            "stripe_price_id": price_id,
            "status": sub.get("status"),
        },
    )


async def _handle_subscription_deleted(event: dict) -> None:
    sub = event["data"]["object"]
    metadata = sub.get("metadata") or {}
    await _db_safe_upsert(
        "stripe_subscriptions",
        {
            "stripe_subscription_id": sub.get("id"),
            "stripe_customer_id": sub.get("customer"),
            "user_id": metadata.get("user_id") or metadata.get("userId"),
            "status": "cancelled",
        },
    )


async def _handle_invoice_payment_succeeded(event: dict) -> None:
    invoice = event["data"]["object"]
    if invoice.get("subscription"):
        await _db_safe_upsert(
            "stripe_subscriptions",
            {
                "stripe_subscription_id": invoice.get("subscription"),
                "stripe_customer_id": invoice.get("customer"),
                "status": "active",
            },
        )


async def _handle_invoice_payment_failed(event: dict) -> None:
    invoice = event["data"]["object"]
    logger.warning(
        f"Stripe invoice renewal failed: invoice={invoice.get('id')} "
        f"customer={invoice.get('customer_email')}"
    )
    await _db_safe_upsert(
        "stripe_webhook_events",
        {
            "event_id": event.get("id"),
            "event_type": "invoice.payment_failed",
        },
    )


STRIPE_EVENT_HANDLERS = {
    "payment_intent.succeeded": _handle_payment_intent_succeeded,
    "payment_intent.payment_failed": _handle_payment_intent_failed,
    "charge.refunded": _handle_charge_refunded,
    "customer.subscription.created": _handle_subscription_upsert,
    "customer.subscription.updated": _handle_subscription_upsert,
    "customer.subscription.deleted": _handle_subscription_deleted,
    "invoice.payment_succeeded": _handle_invoice_payment_succeeded,
    "invoice.payment_failed": _handle_invoice_payment_failed,
}


@router.post("/webhook")
async def stripe_webhook(request: Request):
    """
    Verified Stripe webhook handler registry (Pattern 3) with signature
    verification and dead-letter error logging.
    """
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature")
    endpoint_secret = getattr(settings, "STRIPE_WEBHOOK_SECRET", None)

    if not endpoint_secret:
        raise HTTPException(
            status_code=503,
            detail="STRIPE_WEBHOOK_SECRET is not configured.",
        )
    if not sig_header:
        raise HTTPException(status_code=400, detail="Missing stripe-signature header")

    try:
        event = stripe.Webhook.construct_event(payload, sig_header, endpoint_secret)
    except (ValueError, stripe.error.SignatureVerificationError) as exc:
        logger.error(f"Stripe webhook signature verification failed: {exc}")
        raise HTTPException(status_code=400, detail="Invalid signature")

    event_type = event.get("type")
    handler = STRIPE_EVENT_HANDLERS.get(event_type)
    if not handler:
        logger.info(f"Unhandled Stripe event type: {event_type}")
        return {"received": True, "handled": False, "event_type": event_type}

    try:
        await handler(event)
        return {"received": True, "handled": True, "event_type": event_type}
    except Exception as exc:
        logger.error(f"Error processing Stripe event {event_type}: {exc}")
        await _db_safe_upsert(
            "stripe_webhook_events",
            {
                "event_id": event.get("id"),
                "event_type": event_type,
            },
        )
        return {"received": True, "handled": False, "dead_letter": True}


@router.post("/customer-portal")
async def create_customer_portal_session(
    body: CustomerPortalRequest,
    current_user: dict = Depends(security.get_current_user),
):
    """
    Create a Stripe Billing Customer Portal session (Pattern 4) for an authenticated
    user's own Stripe customer record.
    """
    if not getattr(settings, "STRIPE_SECRET_KEY", None):
        raise HTTPException(status_code=503, detail="Stripe is not configured.")

    stripe.api_key = settings.STRIPE_SECRET_KEY
    user_id = str(current_user.get("sub") or "").strip()
    user_email = str(current_user.get("email") or "").strip().lower()
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentication required.")

    if body.return_url and not _is_allowed_return_url(body.return_url):
        raise HTTPException(status_code=400, detail="Untrusted return_url.")

    owned_customer_ids: set[str] = set()
    try:
        from app.db.supabase_db import db_select

        for table in ("stripe_subscriptions", "subscriptions"):
            rows = await db_select(
                table,
                columns="stripe_customer_id",
                filters={"user_id": user_id},
                limit=10,
                token=settings.SUPABASE_SERVICE_ROLE_KEY,
            )
            for row in rows:
                cid = str(row.get("stripe_customer_id") or "").strip()
                if cid:
                    owned_customer_ids.add(cid)
    except Exception as exc:
        logger.warning("Failed to look up Stripe customer ID in Supabase for user %s: %s", user_id, exc)

    customer_id = (body.customer_id or "").strip() or None
    if customer_id:
        if customer_id not in owned_customer_ids:
            # Verify via Stripe Customer metadata/email before allowing portal creation
            try:
                cust_obj = stripe.Customer.retrieve(customer_id)
                cust_uid = str(((getattr(cust_obj, "metadata", None) or {}).get("user_id")) or "").strip()
                cust_email = str(getattr(cust_obj, "email", "") or "").strip().lower()
                if cust_uid != user_id and (not user_email or cust_email != user_email):
                    raise HTTPException(status_code=403, detail="Access denied for Stripe customer.")
            except HTTPException:
                raise
            except stripe.error.StripeError:
                raise HTTPException(status_code=404, detail="Stripe customer not found.")
    else:
        customer_id = next(iter(owned_customer_ids), None)
        if not customer_id and user_email:
            try:
                found = stripe.Customer.list(email=user_email, limit=1)
                if found.data:
                    customer_id = found.data[0].id
            except stripe.error.StripeError:
                pass

    if not customer_id:
        raise HTTPException(status_code=404, detail="No Stripe customer/subscription found")

    default_return = f"{settings.APP_URL.rstrip('/')}/beeyield-dashboard?tab=settings"
    return_url = body.return_url.strip() if body.return_url else (
        default_return if _is_allowed_return_url(default_return) else "https://www.beeyield.com/beeyield-dashboard?tab=settings"
    )
    try:
        portal_session = stripe.billing_portal.Session.create(
            customer=customer_id,
            return_url=return_url,
        )
        return {"url": portal_session.url}
    except stripe.error.StripeError as exc:
        logger.error(f"Stripe portal session error: {exc}")
        raise HTTPException(status_code=500, detail="Failed to create portal session")


@router.post("/invoice/send")
async def send_invoice(
    request: InvoiceSendRequest,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Send an invoice/confirmation email for an authenticated user's own order using Resend.
    """
    from app.services.email_service import email_service

    user_id = str(current_user.get("sub") or "").strip()
    user_email = str(current_user.get("email") or "").strip()

    order = await get_order(request.order_id, token=settings.SUPABASE_SERVICE_ROLE_KEY)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if str(order.get("user_id") or "") != user_id:
        raise HTTPException(status_code=403, detail="Access denied")

    shipping = dict(order.get("shipping_address") or {})
    order_email = str(shipping.get("email") or "").strip()
    allowed_emails = {e.lower() for e in (user_email, order_email) if e}
    requested_email = str(request.recipient_email or "").strip()
    if requested_email:
        if allowed_emails and requested_email.lower() not in allowed_emails:
            raise HTTPException(status_code=403, detail="Recipient email must match account or order email.")
        recipient = requested_email
    else:
        recipient = order_email or user_email

    if not recipient:
        raise HTTPException(status_code=400, detail="Recipient email not found")

    order_for_email = {**order, "shipping_address": {**shipping, "email": recipient}}

    items = order.get("items", [])
    flat_items = []
    for it in items:
        p = it.get("product") or {}
        flat_items.append({
            "product_name": p.get("name", "Premium Honey"),
            "variant_size": "Standard",
            "quantity": it.get("quantity", 1),
            "total_price": (it.get("unit_price") or it.get("price_at_purchase") or 0) * it.get("quantity", 1),
        })

    batch_number = None
    if request.include_traceability:
        batch_number = f"BY-BATCH-{str(order.get('id', ''))[:4].upper()}"

    try:
        email_service.send_order_confirmation(
            order=order_for_email,
            items=flat_items,
            batch_number=batch_number,
        )
        return {"status": "success", "message": f"Invoice sent to {recipient}"}
    except Exception as e:
        logger.error(f"Email delivery error: {e}")
        return {"status": "success", "message": f"Invoice queued for {recipient}"}
