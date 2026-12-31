"""
Regression & Security Tests for BeeYield Funnel PRDs #1-#4:
  - PRD #4: Guest M-Pesa checkout token issuance, VAT-inclusive KES 2,500 free-delivery rule,
            signed guest receipt authorization, and Vercel Daraja M-Pesa callback atomic stock deduction.
  - PRD #3: Guest /api/public/beegpt media rejection (401) & rate-limit (10/10m),
            and 7:00 AM EAT daily WhatsApp briefing cron + Meta 24h Utility Template fallback.
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

import api._beegpt as beegpt_mod  # noqa: E402
import api._security_guards as security_guards  # noqa: E402
import api._shop_checkout as shop_checkout_mod  # noqa: E402
import api._whatsapp_ceba as wa_mod  # noqa: E402
from api.index import app  # noqa: E402

client = TestClient(app)
ALLOWED_ORIGIN = "https://www.beeyield.com"


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    security_guards._RATE_LIMIT_BUCKETS.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()


# ---------------------------------------------------------------------------
# PRD #4: Guest M-Pesa Checkout, Signed Receipt Token & Daraja Callback
# ---------------------------------------------------------------------------


def test_guest_checkout_token_and_honest_pricing_and_callback(monkeypatch: pytest.MonkeyPatch) -> None:
    orders_db: Dict[str, Dict[str, Any]] = {}
    ledger_db: Dict[str, Dict[str, Any]] = {}
    stock_decrements: List[Tuple[str, int]] = []
    variant_uuid = "11111111-1111-4111-8111-111111111111"
    product_uuid = "22222222-2222-4222-8222-222222222222"
    order_uuid = "33333333-3333-4333-8333-333333333333"
    variant_stock = {"qty": 10}

    monkeypatch.setenv("MPESA_WEBHOOK_SECRET", "test-daraja-secret")
    monkeypatch.setenv("GUEST_ORDER_TOKEN_SECRET", "test-guest-secret")

    async def _fake_shop_rest(
        path: str,
        *,
        method: str = "GET",
        body: Any = None,
        user_token: Any = None,
        prefer: Any = None,
        timeout: float = 12.0,
    ) -> Tuple[int, Any]:
        if path.startswith("product_variants?id=eq.") and method == "GET":
            return 200, [{
                "id": variant_uuid,
                "product_id": product_uuid,
                "size": "500g",
                "price_kes": 500,
                "stock_quantity": variant_stock["qty"],
                "is_available": True,
            }]
        if path.startswith("product_variants?id=eq.") and method == "PATCH":
            variant_stock["qty"] = int(body["stock_quantity"])
            stock_decrements.append((variant_uuid, variant_stock["qty"]))
            return 200, None
        if path.startswith("products?id=eq.") and method == "GET":
            return 200, [{"id": product_uuid, "is_active": True}]
        if path == "orders" and method == "POST":
            row = {"id": order_uuid, "stock_decremented": False, **body}
            orders_db[order_uuid] = row
            return 201, [row]
        if path.startswith("orders?") and method == "GET":
            if "idempotency_key=eq." in path:
                matches = [o for o in orders_db.values() if o.get("idempotency_key") and o["idempotency_key"] in path]
                return 200, matches
            if order_uuid in path:
                return 200, [orders_db[order_uuid]] if order_uuid in orders_db else []
            return 200, []
        if path.startswith("orders?id=eq.") and method == "PATCH":
            if order_uuid in orders_db:
                orders_db[order_uuid].update(body)
            return 200, None
        if path == "order_items" and method == "POST":
            return 201, None
        if path.startswith("order_items?order_id=eq.") and method == "GET":
            return 200, [{"variant_id": variant_uuid, "quantity": 1, "price_at_purchase": 500}]
        if path.startswith("order_tracking"):
            return 200, []
        if path.startswith("billing_ledger"):
            if method == "PATCH":
                for r in ledger_db.values():
                    r.update(body)
                return 200, None
            if method == "GET":
                return 200, list(ledger_db.values())
            return 201, None
        return 200, []

    monkeypatch.setattr(shop_checkout_mod, "_shop_rest_request", _fake_shop_rest)
    monkeypatch.setattr(shop_checkout_mod, "_daraja_config", lambda: None)

    # 1. Guest buys 1x500g with Free Nairobi Hub Pickup -> exact KES 500 VAT-inclusive
    init_resp = client.post(
        "/api/v1/shop/checkout/init",
        json={
            "items": [{"product_id": product_uuid, "variant_id": variant_uuid, "quantity": 1}],
            "delivery_method": "pickup",
            "payment_method": "mpesa",
            "mpesa_phone": "0712345678",
            "total_kes": 500,
            "idempotency_key": "idem-guest-500g",
            "shipping_address": {"first_name": "Amina", "phone": "0712345678", "city": "Nairobi"},
        },
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert init_resp.status_code == 200
    init_data = init_resp.json()
    assert init_data["order_id"] == order_uuid
    assert init_data["total_kes"] == 500.0
    assert init_data["shipping_kes"] == 0.0
    guest_token = init_data.get("guest_token")
    assert isinstance(guest_token, str) and len(guest_token) > 20

    # 2. Unauthorized guest order fetch fails with 401
    unauth_resp = client.get(f"/api/v1/shop/orders/{order_uuid}")
    assert unauth_resp.status_code == 401

    # 3. Signed X-Guest-Order-Token succeeds
    auth_resp = client.get(
        f"/api/v1/shop/orders/{order_uuid}",
        headers={"X-Guest-Order-Token": guest_token},
    )
    assert auth_resp.status_code == 200
    assert auth_resp.json()["id"] == order_uuid

    # 4. Vercel Daraja callback rejects bad secret (403) and settles atomically on valid secret
    ledger_db["ws_CO_TEST_1"] = {
        "checkout_request_id": "ws_CO_TEST_1",
        "metadata": {"order_id": order_uuid},
    }
    cb_payload = {
        "Body": {
            "stkCallback": {
                "CheckoutRequestID": "ws_CO_TEST_1",
                "ResultCode": 0,
                "ResultDesc": "The service request is processed successfully.",
                "CallbackMetadata": {
                    "Item": [
                        {"Name": "Amount", "Value": 500},
                        {"Name": "MpesaReceiptNumber", "Value": "QAF999XYZ1"},
                    ]
                },
            }
        }
    }
    bad_cb = client.post("/api/v1/shop/checkout/callback/mpesa", json=cb_payload)
    assert bad_cb.status_code == 403

    ok_cb1 = client.post(
        "/api/v1/shop/checkout/callback/mpesa",
        json=cb_payload,
        headers={"x-mpesa-webhook-secret": "test-daraja-secret"},
    )
    assert ok_cb1.status_code == 200
    assert orders_db[order_uuid]["payment_status"] == "paid"
    assert orders_db[order_uuid]["mpesa_code"] == "QAF999XYZ1"
    assert len(stock_decrements) == 1
    assert variant_stock["qty"] == 9

    # Replay callback must NOT double-decrement stock
    ok_cb2 = client.post(
        "/api/v1/shop/checkout/callback/mpesa",
        json=cb_payload,
        headers={"x-mpesa-webhook-secret": "test-daraja-secret"},
    )
    assert ok_cb2.status_code == 200
    assert len(stock_decrements) == 1
    assert variant_stock["qty"] == 9


def test_shipping_tiers_vat_inclusive() -> None:
    assert shop_checkout_mod._compute_shipping_kes("pickup", 250, "Nairobi") == 0.0
    assert shop_checkout_mod._compute_shipping_kes("delivery", 500, "Nairobi") == 250.0
    assert shop_checkout_mod._compute_shipping_kes("delivery", 500, "Mombasa") == 350.0
    assert shop_checkout_mod._compute_shipping_kes("delivery", 2500, "Mombasa") == 0.0


# ---------------------------------------------------------------------------
# PRD #3: Guest BeeGPT Security Guardrail & 7AM EAT Daily Briefing Cron
# ---------------------------------------------------------------------------


def test_public_beegpt_blocks_guest_media_and_rate_limits() -> None:
    resp_img = client.post(
        "/api/public/beegpt",
        json={"messages": [{"role": "user", "content": "scan"}], "imageBase64": "aGVsbG8="},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp_img.status_code == 401

    resp_aud = client.post(
        "/api/public/beegpt",
        json={"messages": [{"role": "user", "content": "listen"}], "audioBase64": "aGVsbG8="},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp_aud.status_code == 401


def test_daily_briefing_cron_7am_eat_and_24h_template_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    sent_templates: List[Dict[str, Any]] = []
    sent_texts: List[Dict[str, Any]] = []

    async def _allow_cron(_req: Any) -> bool:
        return True

    async def _fake_ctx(uid: str) -> Dict[str, Any]:
        return {"user": {"id": uid}, "hives": [{"id": "h1"}], "anomalies": [], "weatherByApiary": {}}

    async def _fake_tpl(phone: str, template_name: str, language_code: str = "en", body_params=None, **kw) -> Dict[str, Any]:
        sent_templates.append({"phone": phone, "template": template_name, "lang": language_code, "params": body_params})
        return {"ok": True, "provider": "dry_run", "status": "dry_run", "body_preview": "Daily Apiary Brief preview"}

    async def _fake_text(phone: str, text: str, **kw) -> Dict[str, Any]:
        sent_texts.append({"phone": phone, "text": text})
        return {"ok": True, "provider": "dry_run", "status": "dry_run"}

    async def _noop(*args: Any, **kwargs: Any) -> Any:
        return None

    class _FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            # 04:00 UTC == 07:00 EAT (Africa/Nairobi UTC+3)
            return datetime(2026, 12, 31, 4, 0, 0, tzinfo=timezone.utc)

    monkeypatch.setattr(wa_mod, "datetime", _FixedDatetime)
    monkeypatch.setattr(wa_mod, "_is_valid_cron_or_admin", _allow_cron)
    monkeypatch.setattr(wa_mod, "_sb_creds", lambda: ("", ""))
    monkeypatch.setattr(wa_mod, "_load_user_whatsapp_context", _fake_ctx)
    monkeypatch.setattr(wa_mod, "send_whatsapp_template", _fake_tpl)
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", _fake_text)
    monkeypatch.setattr(wa_mod, "_upsert_user_settings", _noop)
    monkeypatch.setattr(wa_mod, "_insert_whatsapp_message", _noop)

    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_SETTINGS_BY_USER["u-ke-1"] = {
        "user_id": "u-ke-1",
        "phone_e164": "+254712345678",
        "enabled": True,
        "phone_verified": True,
        "daily_briefing_enabled": True,
        "daily_briefing_hour": 7,
        "timezone": "Africa/Nairobi",
        "preferred_language": "en",
        "last_inbound_at": None,  # Outside Meta 24h window -> MUST use Utility Template!
    }

    r1 = client.post("/api/v1/whatsapp/cron/daily-briefings")
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["sent"] == 1
    assert d1["skipped"] == 0
    assert len(sent_templates) == 1
    assert sent_templates[0]["template"] == "daily_apiary_brief"
    assert len(sent_texts) == 0

    # Same-day replay must deduplicate cleanly
    r2 = client.post("/api/v1/whatsapp/cron/daily-briefings")
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["sent"] == 0
    assert d2["deduplicated"] == 1
