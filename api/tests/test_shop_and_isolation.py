import json
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT / "backend"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import api._beegpt as beegpt_mod  # noqa: E402
import api._dashboard_command as dash_cmd_mod  # noqa: E402
import api._security_guards as sec  # noqa: E402
import api._stripe_subscriptions as subs_mod  # noqa: E402
import api.index as index_mod  # noqa: E402
from app.api.api_v1.endpoints import admin as admin_mod  # noqa: E402
from app.api.api_v1.endpoints import shop as shop_ep  # noqa: E402
from app.schemas.shop import OrderItem  # noqa: E402
from app.services import shop_service  # noqa: E402


SHOP_USER = {
    "id": "11111111-1111-1111-1111-111111111111",
    "email": "honey.buyer@example.com",
    "email_confirmed_at": "2026-12-01T00:00:00Z",
    "user_metadata": {"auth_backend": "shop", "shop_active": True, "role": "user"},
    "app_metadata": {"role": "user"},
}

BEEYIELD_USER = {
    "id": "22222222-2222-2222-2222-222222222222",
    "email": "farmer@beeyield.com",
    "email_confirmed_at": "2026-12-01T00:00:00Z",
    "user_metadata": {"auth_backend": "beeyield", "beeyield_active": True, "role": "professional"},
    "app_metadata": {"role": "professional"},
}

SOLE_ADMIN_USER = {
    "id": "00000000-0000-0000-0000-000000000001",
    "email": "timothynduva349@gmail.com",
    "email_confirmed_at": "2026-12-01T00:00:00Z",
    "user_metadata": {"role": "user"},
    "app_metadata": {"role": "super_admin"},
}


@pytest.fixture(autouse=True)
def clear_caches():
    sec.clear_beeyield_access_cache()
    yield
    sec.clear_beeyield_access_cache()


class _FakeReq:
    def __init__(self, auth_header: str = "Bearer test-token", origin: str = "https://www.beeyield.com"):
        self.headers = {"authorization": auth_header, "origin": origin}
        self.client = type("C", (), {"host": "127.0.0.1"})()


@pytest.mark.asyncio
async def test_require_beeyield_user_blocks_shop_only_and_allows_beekeeper_and_admin(monkeypatch):
    monkeypatch.setattr(sec, "require_verified_user", AsyncMock(return_value=(SHOP_USER, None)))
    monkeypatch.setattr(sec, "user_has_beeyield_access", AsyncMock(return_value=False))

    user, err = await sec.require_beeyield_user(_FakeReq())
    assert user is None
    assert err is not None
    assert err.status_code == 403
    payload = json.loads(err.body.decode())
    assert payload["code"] == "BEEYIELD_ACCESS_REQUIRED"

    # BeeYield user allowed
    monkeypatch.setattr(sec, "require_verified_user", AsyncMock(return_value=(BEEYIELD_USER, None)))
    monkeypatch.setattr(sec, "user_has_beeyield_access", AsyncMock(return_value=True))
    ok_user, ok_err = await sec.require_beeyield_user(_FakeReq())
    assert ok_err is None
    assert ok_user["id"] == BEEYIELD_USER["id"]

    # Verified sole admin allowed immediately without needing cached profile lookup
    monkeypatch.setattr(sec, "require_verified_user", AsyncMock(return_value=(SOLE_ADMIN_USER, None)))
    monkeypatch.setattr(sec, "user_has_beeyield_access", AsyncMock(return_value=True))
    adm_user, adm_err = await sec.require_beeyield_user(_FakeReq())
    assert adm_err is None
    assert adm_user["email"] == "timothynduva349@gmail.com"


def test_shop_user_blocked_from_beeyield_dashboard_endpoints(monkeypatch):
    client = TestClient(index_mod.app)

    mock_verify = AsyncMock(return_value=(SHOP_USER, None))
    mock_access = AsyncMock(return_value=False)
    for mod_name in ("api._security_guards", "_security_guards"):
        mod = sys.modules.get(mod_name)
        if mod is not None:
            monkeypatch.setattr(mod, "require_verified_user", mock_verify)
            monkeypatch.setattr(mod, "user_has_beeyield_access", mock_access)
    for mod_name in ("api._dashboard_command", "_dashboard_command"):
        dmod = sys.modules.get(mod_name)
        if dmod is not None:
            monkeypatch.setattr(dmod, "require_beeyield_user", sec.require_beeyield_user)
    from app.api.api_v1.endpoints import beeyield as beeyield_ep
    monkeypatch.setattr(beeyield_ep, "require_beeyield_user", sec.require_beeyield_user)
    monkeypatch.setattr(index_mod, "require_verified_user", mock_verify)

    # 1. Dashboard command preferences -> 403 BEEYIELD_ACCESS_REQUIRED
    r_prefs = client.get(
        "/api/v1/dashboard/workspace-prefs",
        headers={"Authorization": "Bearer shop-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_prefs.status_code == 403
    assert r_prefs.json()["code"] == "BEEYIELD_ACCESS_REQUIRED"

    # 2. BeeYield apiaries endpoint -> 403 BEEYIELD_ACCESS_REQUIRED
    r_apiaries = client.get(
        "/api/v1/beeyield/apiaries",
        headers={"Authorization": "Bearer shop-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_apiaries.status_code == 403
    body_ap = r_apiaries.json()
    code_ap = body_ap.get("code") or (body_ap.get("detail") or {}).get("code")
    assert code_ap == "BEEYIELD_ACCESS_REQUIRED"

    # 3. Ceba admin_ops promptVariant blocked for Shop-only user
    for mod_name in ("api._beegpt", "_beegpt"):
        bmod = sys.modules.get(mod_name)
        if bmod is not None:
            monkeypatch.setattr(bmod, "require_verified_user", mock_verify)
            monkeypatch.setattr(bmod, "user_has_beeyield_access", mock_access)
    r_ceba = client.post(
        "/api/v1/beegpt",
        json={"message": "Show admin orders", "promptVariant": "admin_ops"},
        headers={"Authorization": "Bearer shop-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_ceba.status_code == 403
    assert r_ceba.json().get("code") == "BEEYIELD_ACCESS_REQUIRED" or r_ceba.json().get("error")


def test_activate_beeyield_endpoint_upgrades_verified_shop_user(monkeypatch):
    client = TestClient(index_mod.app)
    monkeypatch.setattr(index_mod, "require_verified_user", AsyncMock(return_value=(SHOP_USER, None)))
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "srv_test_secret")

    mock_http_client = AsyncMock()
    mock_http_client.__aenter__.return_value = mock_http_client
    mock_resp = type("R", (), {"status_code": 200, "text": "{}"})()
    mock_http_client.patch = AsyncMock(return_value=mock_resp)
    mock_http_client.post = AsyncMock(return_value=mock_resp)

    with patch("httpx.AsyncClient", return_value=mock_http_client):
        resp = client.post(
            "/api/v1/auth/activate-beeyield",
            headers={"Authorization": "Bearer shop-jwt", "Origin": "https://www.beeyield.com"},
        )
    assert resp.status_code == 200
    assert resp.json()["ok"] is True
    assert resp.json()["beeyield_access"] is True
    assert mock_http_client.post.await_count >= 2


def test_shop_security_fixes_and_validations(monkeypatch):
    # 1. Phone bypass constant deleted from shop_service & frontend checkout
    assert not hasattr(shop_service, "ADMIN_BYPASS_PHONE")
    checkout_src = (ROOT / "src" / "pages" / "Checkout.tsx").read_text(encoding="utf-8")
    assert "0742004187" not in checkout_src
    assert "isBypassActive" not in checkout_src

    # 2. PCI fixes: no cardNumberFull or DirectSecureCardForm in shop frontend
    card_svc = (ROOT / "src" / "services" / "shopCardService.ts").read_text(encoding="utf-8")
    stripe_form = (ROOT / "src" / "components" / "payments" / "StripeCardForm.tsx").read_text(encoding="utf-8")
    assert "topUpShopCardBalance" not in card_svc
    assert "DirectSecureCardForm" not in stripe_form

    # 3. Negative quantity rejected by OrderItem schema
    with pytest.raises(ValidationError):
        OrderItem(product_id="p1", variant_id="v1", quantity=-5)

    # 4. Arbitrary subscription price_ IDs rejected
    assert subs_mod.resolve_plan("price_arbitrary_client_bypass") is None

    # 5. Admin role check never trusts client-editable user_metadata.role
    from fastapi import HTTPException

    spoofed_user = {
        "sub": "11111111-1111-1111-1111-111111111111",
        "email": "attacker@example.com",
        "user_metadata": {"role": "super_admin"},
        "app_metadata": {"role": "user"},
    }
    with patch("app.db.supabase_db.db_select", new_callable=AsyncMock, return_value=[{"role": "user"}]):
        import asyncio

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(admin_mod.check_admin_role(spoofed_user))
        assert exc_info.value.status_code == 403

    # 6. Stripe checkout rejects empty items with tampered amount
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_123")
    client = TestClient(index_mod.app)
    r_tamper = client.post(
        "/api/create-checkout-session",
        json={"items": [], "amount": 0.5, "currency": "kes"},
        headers={"Origin": "https://www.beeyield.com"},
    )
    assert r_tamper.status_code == 400


@pytest.mark.asyncio
async def test_wallet_topup_blocked_and_set_order_paid_sets_both_fields(monkeypatch):
    from fastapi import HTTPException

    # Client wallet topup blocked
    with pytest.raises(HTTPException) as exc_info:
        await shop_ep.top_up_wallet(amount=5000.0, current_user={"sub": "usr-1"})
    assert exc_info.value.status_code == 403

    # set_order_paid updates BOTH payment_status='paid' and status='processing'
    db_calls = []

    async def fake_db_update(table, data, filters, token=None):
        db_calls.append((table, data, filters))
        return {"success": True, "data": [{"id": filters.get("id"), **data}]}

    with (
        patch.object(shop_service, "get_order", new_callable=AsyncMock, return_value={"id": "ord-1", "status": "pending", "payment_status": "pending", "shipping_address": {"city": "Nairobi"}}),
        patch("app.db.supabase_db.db_update", side_effect=fake_db_update),
        patch.object(shop_service, "_adjust_order_variant_stock", new_callable=AsyncMock) as mock_stock,
        patch.object(shop_service, "_append_tracking_event", new_callable=AsyncMock) as mock_track,
    ):
        res = await shop_service.set_order_paid("ord-1")
    assert db_calls
    assert db_calls[0][0] == "orders"
    assert db_calls[0][1]["payment_status"] == "paid"
    assert db_calls[0][1]["status"] == "processing"
    mock_stock.assert_awaited_once_with("ord-1", delta_sign=-1)
    mock_track.assert_awaited_once()
    assert res["success"] is True


def test_migration_contains_isolation_and_shop_hardening():
    mig = (ROOT / "supabase" / "migrations" / "20261218073000_shop_hardening_and_beeyield_isolation.sql").read_text(encoding="utf-8")
    for token in (
        "beeyield_access",
        "has_beeyield_access",
        "handle_new_user",
        "prevent_profile_privilege_tamper",
        "prevent_shop_profile_loyalty_tamper",
        "CREATE TABLE IF NOT EXISTS public.coupons",
        "CREATE TABLE IF NOT EXISTS public.stripe_webhook_events",
        "orders_admin_update",
        "orders_admin_delete",
    ):
        assert token in mig, f"Missing SQL token: {token}"
