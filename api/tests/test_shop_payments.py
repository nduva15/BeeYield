import sys
from pathlib import Path

import pytest

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

import _shop_payments as sp  # noqa: E402


def test_normalize_kenyan_mpesa_phone_variants():
    assert sp.normalize_kenyan_mpesa_phone("0712 345 678") == "254712345678"
    assert sp.normalize_kenyan_mpesa_phone("+254 712-345-678") == "254712345678"
    assert sp.normalize_kenyan_mpesa_phone("254110123456") == "254110123456"
    assert sp.normalize_kenyan_mpesa_phone("712345678") == "254712345678"


@pytest.mark.parametrize("bad", ["", "12345", "0612345678", "254800123456", "not-a-phone"])
def test_normalize_kenyan_mpesa_phone_rejects_invalid(bad):
    with pytest.raises(ValueError):
        sp.normalize_kenyan_mpesa_phone(bad)


def test_format_payment_row_preserves_mpesa_phone_and_card_expiry():
    mpesa_row = {
        "id": "pm-mpesa-1",
        "type": "mpesa",
        "provider": "M-Pesa",
        "last4": "5678",
        "card_holder_name": "254712345678",
        "is_default": True,
        "status": "active",
    }
    formatted_m = sp._format_payment_row(mpesa_row)
    assert formatted_m["type"] == "mpesa"
    assert formatted_m["phone"] == "254712345678"
    assert formatted_m["last4"] == "5678"
    assert formatted_m["is_default"] is True

    card_row = {
        "id": "pm-card-1",
        "type": "card",
        "provider": "Visa",
        "last4": "9876",
        "expiry_month": 4,
        "expiry_year": 2029,
        "card_holder_name": "Jane Doe",
        "stripe_payment_method_id": "pm_1234567890",
        "is_default": False,
        "status": "active",
    }
    formatted_c = sp._format_payment_row(card_row)
    assert formatted_c["type"] == "card"
    assert formatted_c["brand"] == "Visa"
    assert formatted_c["last4"] == "9876"
    assert formatted_c["expiry"] == "04/29"
    assert formatted_c["stripe_payment_method_id"] == "pm_1234567890"


@pytest.mark.asyncio
async def test_stripe_config_reports_unconfigured_without_hardcoded_keys(monkeypatch):
    monkeypatch.delenv("STRIPE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.delenv("VITE_STRIPE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    resp = await sp.handle_stripe_config()
    assert resp.status_code == 200
    import json
    body = json.loads(resp.body)
    assert body["configured"] is False
    assert body["publishable_key"] is None


@pytest.mark.asyncio
async def test_add_card_rejects_missing_stripe_token(monkeypatch):
    from fastapi import Request

    async def fake_verify(token):
        return ({"id": "user-1", "email": "buyer@example.com"}, "https://sb.example.com", "anon-key")

    monkeypatch.setattr(sp, "_verify_supabase_user", fake_verify)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/shop/payment-methods",
        "headers": [(b"authorization", b"Bearer test-jwt"), (b"content-type", b"application/json")],
    }
    payload = b'{"type":"card","brand":"Visa","last4":"1234"}'

    async def receive():
        return {"type": "http.request", "body": payload, "more_body": False}

    req = Request(scope, receive)
    resp = await sp.handle_add_payment_method(req)
    assert resp.status_code == 400


def test_order_belongs_to_user_strict_isolation():
    user = {"id": "user-1", "email": "buyer@example.com"}
    assert sp._order_belongs_to_user({"user_id": "user-1"}, user) is True
    assert sp._order_belongs_to_user({"user_id": None, "shipping_address": {"email": "BUYER@example.com"}}, user) is True
    assert sp._order_belongs_to_user({"user_id": "user-2", "shipping_address": {"email": "other@example.com"}}, user) is False


@pytest.mark.asyncio
async def test_delete_order_requires_auth():
    from fastapi import Request

    scope = {
        "type": "http",
        "method": "DELETE",
        "path": "/api/v1/shop/orders/ord-123",
        "headers": [],
    }

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    req = Request(scope, receive)
    resp = await sp.handle_delete_order(req, "ord-123")
    assert resp.status_code == 401
