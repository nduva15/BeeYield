"""Tests for Stripe Webhook Handler Registry (Pattern 3) and Customer Portal (Pattern 4)."""
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.api.api_v1.endpoints import payments  # noqa: E402

app = FastAPI()
app.include_router(payments.router, prefix="/api/v1/payments")
client = TestClient(app)


def test_webhook_rejects_missing_signature():
    with patch.object(payments.settings, "STRIPE_WEBHOOK_SECRET", "whsec_test_123"):
        resp = client.post("/api/v1/payments/webhook", content=b"{}")
        assert resp.status_code == 400


def test_webhook_dispatches_payment_intent_and_subscription():
    fake_event = {
        "id": "evt_test_1",
        "type": "payment_intent.succeeded",
        "data": {
            "object": {
                "id": "pi_test_1",
                "amount": 2500,
                "currency": "kes",
                "metadata": {"order_id": "ord-123", "user_id": "usr-1"},
            }
        },
    }
    with (
        patch.object(payments.settings, "STRIPE_WEBHOOK_SECRET", "whsec_test_123"),
        patch.object(payments.stripe.Webhook, "construct_event", return_value=fake_event),
        patch.object(payments, "set_order_paid", new_callable=AsyncMock) as mock_paid,
        patch.object(payments, "_db_safe_upsert", new_callable=AsyncMock),
    ):
        resp = client.post(
            "/api/v1/payments/webhook",
            content=b'{"id":"evt_test_1"}',
            headers={"stripe-signature": "t=1,v1=valid"},
        )
        assert resp.status_code == 200
        assert resp.json() == {"received": True, "handled": True, "event_type": "payment_intent.succeeded"}
        mock_paid.assert_awaited_once_with("ord-123")


def test_customer_portal_creates_session():
    with (
        patch.object(payments.settings, "STRIPE_SECRET_KEY", "sk_test_123"),
        patch.object(
            payments.stripe.billing_portal.Session,
            "create",
            return_value=SimpleNamespace(url="https://billing.stripe.com/p/session/test_123"),
        ),
    ):
        resp = client.post(
            "/api/v1/payments/customer-portal",
            json={"customer_id": "cus_test_123", "return_url": "https://beeyield.com/account/billing"},
        )
        assert resp.status_code == 200
        assert resp.json()["url"] == "https://billing.stripe.com/p/session/test_123"
