"""
Comprehensive Security Hardening Tests across BeeYield API Endpoints.
Covers:
  1. Support tickets require JWT authentication on all write/delete/read operations.
  2. Email verification link origin resolution rejects phishing/untrusted domains.
  3. Sensor telemetry endpoint strictly enforces zero fabricated sensor readings.
  4. Subscriptions creation requires JWT authentication (no userId spoofing).
  5. Embedded checkout rejects tampered item prices & sub-minimum product prices.
  6. Signup notify rejects invalid emails and enforces per-IP rate limiting (429).
"""

from __future__ import annotations

from types import SimpleNamespace
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api._email_verification import _resolve_public_origin
from api._security_guards import _RATE_LIMIT_BUCKETS
from api._stripe_subscriptions import register_stripe_subscription_routes
import api.index as index_mod


def test_support_tickets_require_authentication() -> None:
    client = TestClient(index_mod.app)
    assert client.get("/api/v1/support/tickets").status_code == 401
    assert client.post("/api/v1/support/tickets", json={"subject": "Test"}).status_code == 401
    assert client.patch("/api/v1/support/tickets/tick-1", json={"status": "closed"}).status_code == 401
    assert client.delete("/api/v1/support/tickets/tick-1").status_code == 401
    assert client.delete("/api/v1/beeyield/requests/req-1").status_code == 401


def test_email_verification_origin_rejects_phishing_domains() -> None:
    evil_req = SimpleNamespace(headers={"origin": "https://evil-phishing.com"})
    resolved = _resolve_public_origin(evil_req, {"origin": "https://attacker.example.com"})  # type: ignore[arg-type]
    assert resolved == "https://www.beeyield.com"

    valid_req = SimpleNamespace(headers={"origin": "https://www.beeyield.com"})
    assert _resolve_public_origin(valid_req, {}) == "https://www.beeyield.com"  # type: ignore[arg-type]


def test_sensor_telemetry_returns_zero_fabricated_readings() -> None:
    client = TestClient(index_mod.app)
    resp = client.get("/api/v1/sensors/H26110038001/telemetry")
    assert resp.status_code == 200
    body = resp.json()
    assert body["serial_number"] == "H26110038001"
    assert body["sensors_connected"] is False
    assert body["telemetry_available"] is False
    assert body["temperature_c"] is None
    assert body["humidity_pct"] is None
    assert body["weight_kg"] is None
    assert body["last_report"] is None


def test_subscriptions_create_requires_jwt() -> None:
    app = FastAPI()
    register_stripe_subscription_routes(app)
    client = TestClient(app)
    resp = client.post(
        "/api/v1/subscriptions/create",
        json={"userId": "spoofed-victim-id", "email": "victim@beeyield.com", "tier": "pro"},
    )
    assert resp.status_code == 401


def test_checkout_rejects_tampered_honey_prices(monkeypatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_mock_key_12345")
    client = TestClient(index_mod.app)
    resp = client.post(
        "/api/create-checkout-session",
        json={
            "currency": "kes",
            "items": [{"name": "BeeYield Pure Acacia Honey - 1kg", "unit_amount": 50, "quantity": 1}],
        },
    )
    assert resp.status_code == 400
    assert "Invalid item pricing" in resp.json()["detail"]


def test_signup_notify_validates_email_and_rate_limits(monkeypatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    monkeypatch.setattr(index_mod, "send_signup_emails", lambda payload: {"ok": True, "provider": "test"})
    client = TestClient(index_mod.app)

    bad = client.post("/api/auth/signup-notify", json={"email": "not-an-email"})
    assert bad.status_code == 400

    # bad request counted as request #1 against IP; next 4 valid requests (#2..#5) pass, #6 returns 429
    for idx in range(4):
        r = client.post("/api/auth/signup-notify", json={"email": f"user{idx}@beeyield.com"})
        assert r.status_code == 200
    throttled = client.post("/api/auth/signup-notify", json={"email": "user99@beeyield.com"})
    assert throttled.status_code == 429
