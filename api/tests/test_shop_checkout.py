"""Unit tests for Vercel-native Shop Checkout & Order Settlement endpoints."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import api._security_guards as sec  # noqa: E402
import api._shop_checkout as sc  # noqa: E402
import api.index as index_mod  # noqa: E402

OWNER_ID = "11111111-1111-1111-1111-111111111111"
OTHER_USER_ID = "22222222-2222-2222-2222-222222222222"
VARIANT_UUID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
PRODUCT_UUID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
ORDER_UUID = "cccccccc-cccc-cccc-cccc-cccccccccccc"
ORIGIN = "https://www.beeyield.com"


@pytest.fixture(autouse=True)
def _clean_env_and_rate_limits(monkeypatch):
    # Ensure Daraja env vars are cleared so tests stay offline and deterministic
    for k in (
        "MPESA_CONSUMER_KEY",
        "MPESA_CONSUMER_SECRET",
        "MPESA_BUSINESS_SHORTCODE",
        "MPESA_PASSKEY",
    ):
        monkeypatch.delenv(k, raising=False)
    # Reset in-memory rate limits if present
    if hasattr(sec, "_RATE_LIMIT_BUCKETS"):
        sec._RATE_LIMIT_BUCKETS.clear()
    yield


def _make_auth_mock(users_by_token: Dict[str, Optional[Dict[str, Any]]]):
    async def _verify(token: str, **_kwargs: Any) -> Optional[Dict[str, Any]]:
        return users_by_token.get(token)

    return _verify


def test_checkout_init_and_trailing_slash_succeed_with_server_pricing(monkeypatch):
    calls: List[Tuple[str, str, Any]] = []

    async def fake_rest(
        path: str,
        *,
        method: str = "GET",
        body: Any = None,
        user_token: Optional[str] = None,
        prefer: Optional[str] = None,
        timeout: float = 12.0,
    ) -> Tuple[int, Any]:
        calls.append((method, path, body))
        if method == "GET" and path.startswith("product_variants?"):
            return 200, [
                {
                    "id": VARIANT_UUID,
                    "product_id": PRODUCT_UUID,
                    "size": "500g",
                    "price_kes": 500.0,
                    "stock_quantity": 20,
                    "is_available": True,
                }
            ]
        if method == "GET" and path.startswith("products?"):
            return 200, [{"id": PRODUCT_UUID, "is_active": True}]
        if method == "GET" and path.startswith("orders?idempotency_key="):
            return 200, []
        if method == "POST" and path == "orders":
            return 201, [{**body, "id": ORDER_UUID}]
        if method == "POST" and path in ("order_items", "order_tracking"):
            return 201, None
        return 404, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    monkeypatch.setattr(
        sc,
        "verify_bearer_token",
        _make_auth_mock({"owner-jwt": {"id": OWNER_ID, "email": "buyer@example.com"}}),
    )

    client = TestClient(index_mod.app)

    payload = {
        "shipping_address": {
            "first_name": "Jane",
            "last_name": "Doe",
            "email": "buyer@example.com",
            "phone": "0712345678",
            "address": "123 Hive Rd",
            "city": "Nairobi",
            "county": "Nairobi",
        },
        "payment_method": "mpesa",
        "mpesa_phone": "0712345678",
        "delivery_method": "delivery",
        "items": [
            {
                "product_id": PRODUCT_UUID,
                "variant_id": VARIANT_UUID,
                "quantity": 2,
                "unit_price": 1.0,  # Client attempts fake low price; server ignores it!
            }
        ],
        # Server subtotal = 2*500 = 1000, shipping = 350 -> min_total = 1350
        "total_kes": 1560.0,
        "idempotency_key": "chk_test_001",
    }

    for url in ("/api/v1/shop/checkout/init", "/api/v1/shop/checkout/init/"):
        resp = client.post(
            url,
            json=payload,
            headers={"Authorization": "Bearer owner-jwt", "Origin": ORIGIN},
        )
        assert resp.status_code == 200, f"{url} returned {resp.status_code}: {resp.text}"
        data = resp.json()
        assert data["status"] == "success"
        assert data["order_id"] == ORDER_UUID
        assert data["order_number"].startswith("BY-")
        assert data["payment_info"]["status"] == "manual_paybill"

    # Confirm persisted order_items used server price (500.0), not client's 1.0
    items_calls = [body for m, p, body in calls if m == "POST" and p == "order_items"]
    assert items_calls
    assert items_calls[0][0]["price_at_purchase"] == 500.0
    assert items_calls[0][0]["quantity"] == 2
    order_calls = [body for m, p, body in calls if m == "POST" and p == "orders"]
    assert order_calls[0]["user_id"] == OWNER_ID
    assert order_calls[0]["total_kes"] == 1560.0


def test_checkout_options_returns_strict_cors():
    client = TestClient(index_mod.app)
    resp = client.options("/api/v1/shop/checkout/init", headers={"Origin": ORIGIN})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == ORIGIN


def test_checkout_init_anti_tampering_rejections(monkeypatch):
    async def fake_rest(path: str, *, method: str = "GET", **_kwargs: Any) -> Tuple[int, Any]:
        if method == "GET" and path.startswith("product_variants?"):
            return 200, [
                {
                    "id": VARIANT_UUID,
                    "product_id": PRODUCT_UUID,
                    "size": "500g",
                    "price_kes": 500.0,
                    "stock_quantity": 10,
                    "is_available": True,
                }
            ]
        if method == "GET" and path.startswith("products?"):
            return 200, [{"id": PRODUCT_UUID, "is_active": True}]
        return 200, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    client = TestClient(index_mod.app)
    base_shipping = {"phone": "0712345678", "city": "Nairobi"}

    # Negative quantity
    r_neg = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "shipping_address": base_shipping,
            "items": [{"product_id": PRODUCT_UUID, "variant_id": VARIANT_UUID, "quantity": -2}],
            "total_kes": 1000,
        },
        headers={"Origin": ORIGIN},
    )
    assert r_neg.status_code == 400

    # Zero quantity
    r_zero = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "shipping_address": base_shipping,
            "items": [{"product_id": PRODUCT_UUID, "variant_id": VARIANT_UUID, "quantity": 0}],
            "total_kes": 1000,
        },
        headers={"Origin": ORIGIN},
    )
    assert r_zero.status_code == 400

    # Unknown variant
    r_unk = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "shipping_address": base_shipping,
            "items": [{"product_id": "unknown-p", "variant_id": "unknown-v", "quantity": 1}],
            "total_kes": 500,
        },
        headers={"Origin": ORIGIN},
    )
    assert r_unk.status_code == 400

    # Underpaid total_kes (500 + 350 shipping = 850 required, client sends 100)
    r_low = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "shipping_address": base_shipping,
            "delivery_method": "delivery",
            "items": [{"product_id": PRODUCT_UUID, "variant_id": VARIANT_UUID, "quantity": 1}],
            "total_kes": 100,
        },
        headers={"Origin": ORIGIN},
    )
    assert r_low.status_code == 400
    assert "mismatch" in r_low.json()["detail"].lower()


def test_checkout_init_idempotency_returns_existing_order(monkeypatch):
    inserted = False

    async def fake_rest(path: str, *, method: str = "GET", **_kwargs: Any) -> Tuple[int, Any]:
        nonlocal inserted
        if method == "GET" and "idempotency_key=eq.dup_key_1" in path:
            return 200, [{"id": ORDER_UUID, "order_number": "BY-261221-ABCD", "total_kes": 850.0}]
        if method == "POST":
            inserted = True
        return 200, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    client = TestClient(index_mod.app)

    resp = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "shipping_address": {"phone": "0712345678"},
            "items": [{"product_id": PRODUCT_UUID, "variant_id": "vh2-2", "quantity": 1}],
            "total_kes": 850,
            "idempotency_key": "dup_key_1",
        },
        headers={"Origin": ORIGIN},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["order_id"] == ORDER_UUID
    assert data["order_number"] == "BY-261221-ABCD"
    assert not inserted


def test_coupon_validate_valid_and_invalid(monkeypatch):
    async def fake_rest(path: str, *, method: str = "GET", **_kwargs: Any) -> Tuple[int, Any]:
        if "code=eq.HONEY10" in path:
            return 200, [
                {
                    "code": "HONEY10",
                    "is_active": True,
                    "discount_percent": 10.0,
                    "minimum_amount": 500.0,
                }
            ]
        return 200, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    client = TestClient(index_mod.app)

    r_ok = client.post(
        "/api/v1/shop/checkout/coupon/validate",
        json={"code": "honey10", "amount": 1000},
        headers={"Origin": ORIGIN},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["valid"] is True
    assert r_ok.json()["discount_amount"] == 100.0

    r_bad = client.post(
        "/api/v1/shop/checkout/coupon/validate",
        json={"code": "NOPE", "amount": 1000},
        headers={"Origin": ORIGIN},
    )
    assert r_bad.status_code == 200
    assert r_bad.json()["valid"] is False


def test_confirm_mpesa_verifies_ledger_evidence(monkeypatch):
    patched: List[Any] = []
    ledger_settled = False

    async def fake_rest(
        path: str,
        *,
        method: str = "GET",
        body: Any = None,
        **_kwargs: Any,
    ) -> Tuple[int, Any]:
        if method == "GET" and path.startswith("orders?"):
            return 200, [
                {
                    "id": ORDER_UUID,
                    "order_number": "BY-261221-MP01",
                    "user_id": OWNER_ID,
                    "total_kes": 1000.0,
                    "payment_status": "pending",
                    "status": "pending",
                    "idempotency_key": "ws_CO_123",
                }
            ]
        if method == "GET" and path.startswith("billing_ledger?"):
            if ledger_settled and "trans_id=eq.UBC1234567" in path:
                return 200, [
                    {
                        "payment_status": "completed",
                        "trans_id": "UBC1234567",
                        "amount": 1000.0,
                        "metadata": {"order_id": ORDER_UUID},
                    }
                ]
            return 200, []
        if method == "GET" and path.startswith("mpesa_c2b_audit_logs?"):
            return 200, []
        if method == "PATCH" and path.startswith("orders?"):
            patched.append(body)
            return 204, None
        return 200, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    monkeypatch.setattr(
        sc,
        "verify_bearer_token",
        _make_auth_mock({"owner-jwt": {"id": OWNER_ID}}),
    )

    client = TestClient(index_mod.app)

    # Unverified code must fail closed with 400
    r_fail = client.post(
        "/api/v1/shop/checkout/confirm-mpesa",
        json={"order_id": ORDER_UUID, "mpesa_code": "FAKE999999"},
        headers={"Authorization": "Bearer owner-jwt", "Origin": ORIGIN},
    )
    assert r_fail.status_code == 400
    assert not patched

    # Settled ledger entry must succeed and mark order paid
    ledger_settled = True
    r_ok = client.post(
        "/api/v1/shop/checkout/confirm-mpesa",
        json={"order_id": ORDER_UUID, "mpesa_code": "UBC1234567"},
        headers={"Authorization": "Bearer owner-jwt", "Origin": ORIGIN},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["paid"] is True
    assert patched and patched[0]["payment_status"] == "paid"
    assert patched[0]["status"] == "processing"


def test_cancel_order_auth_ownership_and_success(monkeypatch):
    async def fake_rest(
        path: str,
        *,
        method: str = "GET",
        body: Any = None,
        **_kwargs: Any,
    ) -> Tuple[int, Any]:
        if method == "GET" and path.startswith("orders?"):
            return 200, [
                {
                    "id": ORDER_UUID,
                    "order_number": "BY-261221-CN01",
                    "user_id": OWNER_ID,
                    "status": "pending",
                    "payment_status": "pending",
                }
            ]
        if method == "PATCH" and path.startswith("orders?"):
            return 200, [
                {
                    "id": ORDER_UUID,
                    "order_number": "BY-261221-CN01",
                    "user_id": OWNER_ID,
                    "status": body["status"],
                    "payment_status": "pending",
                }
            ]
        return 200, []

    monkeypatch.setattr(sc, "_shop_rest_request", fake_rest)
    monkeypatch.setattr(
        sc,
        "verify_bearer_token",
        _make_auth_mock(
            {
                "owner-jwt": {"id": OWNER_ID},
                "other-jwt": {"id": OTHER_USER_ID},
            }
        ),
    )

    client = TestClient(index_mod.app)

    # Unauthenticated -> 401
    r_unauth = client.post(
        f"/api/v1/shop/orders/{ORDER_UUID}/cancel",
        json={},
        headers={"Origin": ORIGIN},
    )
    assert r_unauth.status_code == 401

    # Foreign user -> 403
    r_forbid = client.post(
        f"/api/v1/shop/orders/{ORDER_UUID}/cancel",
        json={},
        headers={"Authorization": "Bearer other-jwt", "Origin": ORIGIN},
    )
    assert r_forbid.status_code == 403

    # Owner -> 200 cancelled
    r_ok = client.post(
        f"/api/v1/shop/orders/{ORDER_UUID}/cancel",
        json={},
        headers={"Authorization": "Bearer owner-jwt", "Origin": ORIGIN},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "cancelled"
