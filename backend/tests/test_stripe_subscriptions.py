import sys
from pathlib import Path

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api._stripe_subscriptions import (  # noqa: E402
    create_subscription_flow,
    update_subscription_cancellation,
)


@pytest.mark.asyncio
async def test_direct_payment_method_subscription_create(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_beeyield_mock")
    monkeypatch.setenv("STRIPE_PRICE_SUB_PRO", "price_test_pro_monthly")
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)

    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path))
        if request.method == "GET" and request.url.path.endswith("/customers"):
            return httpx.Response(200, json={"data": []})
        if request.method == "POST" and request.url.path.endswith("/customers"):
            return httpx.Response(200, json={"id": "cus_test123"})
        if request.method == "POST" and "/payment_methods/pm_card_visa/attach" in request.url.path:
            return httpx.Response(200, json={"id": "pm_card_visa"})
        if request.method == "POST" and request.url.path.endswith("/customers/cus_test123"):
            return httpx.Response(200, json={"id": "cus_test123"})
        if request.method == "POST" and request.url.path.endswith("/subscriptions"):
            body = request.content.decode()
            assert "trial_period_days=14" in body
            assert "cancel_at_period_end=false" in body
            assert "payment_settings%5Bsave_default_payment_method%5D=on_subscription" in body
            return httpx.Response(
                200,
                json={
                    "id": "sub_test999",
                    "customer": "cus_test123",
                    "status": "trialing",
                    "cancel_at_period_end": False,
                    "current_period_start": 1760000000,
                    "current_period_end": 1762592000,
                },
            )
        return httpx.Response(404, json={"error": "unexpected"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        res, err, code = await create_subscription_flow(
            user_id="user_abc",
            email="farmer@beeyield.com",
            plan_key_or_price_id="price_test_pro_monthly",
            payment_method_id="pm_card_visa",
            trial_period_days=14,
            idempotency_key="idem_1",
            client=client,
        )

    assert code == 200
    assert err is None
    assert res["subscriptionId"] == "sub_test999"
    assert res["status"] == "trialing"
    assert res["cancelAtPeriodEnd"] is False
    assert len(calls) == 5


@pytest.mark.asyncio
async def test_hosted_checkout_subscription_mode(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_beeyield_mock")
    monkeypatch.setenv("STRIPE_PRICE_SUB_PRO", "price_test_pro_monthly")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET" and request.url.path.endswith("/customers"):
            return httpx.Response(200, json={"data": [{"id": "cus_existing"}]})
        if request.method == "POST" and request.url.path.endswith("/checkout/sessions"):
            body = request.content.decode()
            assert "mode=subscription" in body
            return httpx.Response(200, json={"id": "cs_sub_123", "url": "https://checkout.stripe.com/c/pay/cs_sub_123"})
        return httpx.Response(404, json={})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        res, err, code = await create_subscription_flow(
            user_id="user_abc",
            email="farmer@beeyield.com",
            plan_key_or_price_id="price_test_pro_monthly",
            payment_method_id=None,
            client=client,
        )

    assert code == 200
    assert err is None
    assert res["mode"] == "checkout"
    assert res["checkoutUrl"].startswith("https://checkout.stripe.com/")


@pytest.mark.asyncio
async def test_cancel_subscription_enforces_ownership_and_graceful_cancel(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_beeyield_mock")
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET" and request.url.path.endswith("/subscriptions/sub_owned_1"):
            return httpx.Response(
                200,
                json={
                    "id": "sub_owned_1",
                    "customer": "cus_1",
                    "status": "active",
                    "metadata": {"user_id": "owner_user"},
                    "current_period_end": 1762592000,
                },
            )
        if request.method == "POST" and request.url.path.endswith("/subscriptions/sub_owned_1"):
            assert "cancel_at_period_end=true" in request.content.decode()
            return httpx.Response(
                200,
                json={
                    "id": "sub_owned_1",
                    "customer": "cus_1",
                    "status": "active",
                    "cancel_at_period_end": True,
                    "current_period_end": 1762592000,
                },
            )
        return httpx.Response(404, json={})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        # 1. Wrong user gets 403 Unauthorized
        res_bad, err_bad, code_bad = await update_subscription_cancellation(
            user_id="intruder_user",
            subscription_id="sub_owned_1",
            cancel_at_period_end=True,
            client=client,
        )
        assert code_bad == 403
        assert res_bad is None
        assert "Unauthorized" in (err_bad or "")

        # 2. Actual owner succeeds with cancel_at_period_end=True
        res_ok, err_ok, code_ok = await update_subscription_cancellation(
            user_id="owner_user",
            subscription_id="sub_owned_1",
            cancel_at_period_end=True,
            client=client,
        )
        assert code_ok == 200
        assert err_ok is None
        assert res_ok["cancelAtPeriodEnd"] is True
        assert res_ok["status"] == "cancel_at_period_end"

        # 3. Arbitrary unallowlisted price ID is rejected cleanly
        res_bad_plan, err_bad_plan, code_bad_plan = await create_subscription_flow(
            user_id="user_abc",
            email="farmer@beeyield.com",
            plan_key_or_price_id="price_arbitrary_client_bypass",
            payment_method_id="pm_card_visa",
            client=client,
        )
        assert res_bad_plan is None
        assert code_bad_plan == 400
        assert err_bad_plan is not None
