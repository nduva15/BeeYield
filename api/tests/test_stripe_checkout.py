"""
Unit & Security Tests for BeeYield Secure Stripe Checkout Sessions (`api/_stripe_checkout.py`)
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import sys
import time
from pathlib import Path
from typing import Any, Dict

import httpx

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from api._stripe_checkout import (  # noqa: E402
    HONEY_STRIPE_CATALOG,
    create_stripe_checkout_session,
    validate_checkout_payload,
    verify_stripe_webhook_signature,
)


def test_validate_checkout_payload_resolves_server_catalog_and_rejects_tampering() -> None:
    items, err = validate_checkout_payload(
        {
            "items": [
                {"size": "250g", "quantity": 2},
                {"size": "500g", "quantity": 1},
                {"productId": "prod_VmN9VdaXzluy6X", "quantity": 3},
            ],
            "email": "buyer@beeyield.com",
        }
    )
    assert err is None
    assert items is not None and len(items) == 3
    assert items[0]["stripe_price_id"] == HONEY_STRIPE_CATALOG["250g"]["stripe_price_id"]
    assert items[0]["subtotal_kes"] == 500
    assert items[1]["subtotal_kes"] == 500
    assert items[2]["size"] == "1kg"
    assert items[2]["subtotal_kes"] == 3000

    # Reject unknown product
    _, err_bad_size = validate_checkout_payload({"size": "5kg", "quantity": 1})
    assert err_bad_size is not None

    # Reject invalid quantities (0, negative, >100, bool)
    for bad_qty in (0, -2, 101, True):
        _, err_qty = validate_checkout_payload({"size": "250g", "quantity": bad_qty})
        assert err_qty is not None

    # Reject malformed email
    _, err_email = validate_checkout_payload({"size": "500g", "quantity": 1, "email": "not-an-email"})
    assert err_email is not None


def test_create_checkout_session_security_and_mocked_stripe_api() -> None:
    items, err = validate_checkout_payload(
        {"items": [{"size": "250g", "quantity": 1}, {"size": "1kg", "quantity": 2}]}
    )
    assert err is None and items is not None

    # 1. Missing or invalid STRIPE_SECRET_KEY fails safely with 503
    res_no_key, err_no_key, code_no_key = asyncio.run(
        create_stripe_checkout_session(items, secret_key="")
    )
    assert res_no_key is None
    assert code_no_key == 503
    assert err_no_key is not None

    # 2. Open-redirect protection blocks untrusted domains
    res_evil, err_evil, code_evil = asyncio.run(
        create_stripe_checkout_session(
            items,
            secret_key="sk_test_mock_key_12345",  # noqa: S106
            success_url="https://evil-phishing.example.com/steal",
        )
    )
    assert res_evil is None
    assert code_evil == 400
    assert err_evil is not None

    # 3. Valid mocked Stripe API call sends authoritative Price IDs, mode=payment & Idempotency-Key
    captured: Dict[str, Any] = {}

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        captured["idem"] = request.headers.get("Idempotency-Key")
        captured["body"] = request.content.decode("utf-8")
        return httpx.Response(
            200,
            json={"id": "cs_test_beeyield_001", "url": "https://checkout.stripe.com/c/pay/cs_test_beeyield_001"},
        )

    async def _run_valid() -> Any:
        transport = httpx.MockTransport(_mock_handler)
        async with httpx.AsyncClient(transport=transport) as client:
            return await create_stripe_checkout_session(
                items,
                customer_email="buyer@beeyield.com",
                user_id="usr_42",
                success_url="https://www.beeyield.com/shop?checkout=success",
                cancel_url="https://www.beeyield.com/shop?checkout=cancelled",
                idempotency_key="idem-beeyield-123",
                secret_key="sk_test_mock_key_12345",  # noqa: S106
                client=client,
            )

    result, stripe_err, status_code = asyncio.run(_run_valid())
    assert stripe_err is None
    assert status_code == 200
    assert result is not None
    assert result["sessionId"] == "cs_test_beeyield_001"
    assert result["total_kes"] == 2250
    assert captured["auth"] == "Bearer sk_test_mock_key_12345"
    assert captured["idem"] == "idem-beeyield-123"
    assert "mode=payment" in captured["body"]
    assert HONEY_STRIPE_CATALOG["250g"]["stripe_price_id"] in captured["body"]
    assert HONEY_STRIPE_CATALOG["1kg"]["stripe_price_id"] in captured["body"]


def test_stripe_webhook_hmac_signature_verification() -> None:
    secret = "whsec_test_beeyield_secret"  # noqa: S105
    now = int(time.time())
    payload = json.dumps({"id": "evt_123", "type": "checkout.session.completed"}).encode("utf-8")
    sig_hex = hmac.new(secret.encode("utf-8"), f"{now}.".encode("utf-8") + payload, hashlib.sha256).hexdigest()
    header = f"t={now},v1={sig_hex}"

    ok, reason = verify_stripe_webhook_signature(payload, header, secret, now_ts=now)
    assert ok is True and reason == "ok"

    # Tampered payload rejected
    ok_bad, _ = verify_stripe_webhook_signature(payload + b" ", header, secret, now_ts=now)
    assert ok_bad is False

    # Replay outside 300s tolerance rejected
    ok_old, _ = verify_stripe_webhook_signature(payload, header, secret, now_ts=now + 600)
    assert ok_old is False
