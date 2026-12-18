"""
Comprehensive Unit & Integration Tests for BeeYield WhatsApp Messaging,
Notifications, Webhook Security & CEBA AI Bot (`api/_whatsapp_ceba.py`).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from typing import Any, Dict, Optional

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._beegpt as beegpt_mod
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod
from api._whatsapp_ceba import (
    _MEM_MESSAGES,
    _MEM_SEEN_PROVIDER_MSG_IDS,
    _MEM_SETTINGS_BY_USER,
    detect_whatsapp_provider,
    format_for_whatsapp,
    normalize_whatsapp_phone,
    register_whatsapp_ceba_routes,
    verify_meta_signature,
    verify_twilio_signature,
)


@pytest.fixture(autouse=True)
def reset_whatsapp_state(monkeypatch):
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()
    for var in (
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_APP_SECRET",
        "WHATSAPP_DISPLAY_PHONE",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "CRON_SECRET",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()


def _make_client() -> TestClient:
    app = FastAPI()
    register_whatsapp_ceba_routes(app)
    return TestClient(app)


def _meta_sig(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def test_normalize_whatsapp_phone() -> None:
    assert normalize_whatsapp_phone("whatsapp:+254 712 345 678") == "+254712345678"
    assert normalize_whatsapp_phone("0712345678") == "+254712345678"
    assert normalize_whatsapp_phone("0110 123 456") == "+254110123456"
    assert normalize_whatsapp_phone("254712345678") == "+254712345678"
    assert normalize_whatsapp_phone("+1-415-555-2671") == "+14155552671"
    assert normalize_whatsapp_phone("invalid") is None
    assert normalize_whatsapp_phone("12345") is None
    assert normalize_whatsapp_phone("+0123456789") is None


def test_format_for_whatsapp_and_chunking() -> None:
    md = (
        "### Colony Summary\n\n"
        "**Status**: Strong colony.\n\n\n\n"
        "| Hive | Temp | Status |\n"
        "| :--- | :--- | :--- |\n"
        "| **KIB-001** | 27°C | Active |\n"
        "| **KIB-002** | 26°C | Active |\n"
    )
    chunks = format_for_whatsapp(md)
    assert len(chunks) == 1
    out = chunks[0]
    assert "*Colony Summary*" in out
    assert "###" not in out
    assert "**" not in out
    assert "*Status*: Strong colony." in out
    assert "|" not in out or "• *Hive*: *KIB-001* | *Temp*: 27°C | *Status*: Active" in out
    assert "\n\n\n" not in out

    long_md = "\n\n".join([f"Paragraph {i}: " + ("beekeeping " * 40) for i in range(25)])
    long_chunks = format_for_whatsapp(long_md)
    assert len(long_chunks) >= 2
    assert all(len(c) <= 3800 for c in long_chunks)


def test_auth_enforced_401_on_protected_routes() -> None:
    client = _make_client()
    assert client.get("/api/v1/whatsapp/settings").status_code == 401
    assert client.put("/api/v1/whatsapp/settings", json={"enabled": True}).status_code == 401
    assert client.post("/api/v1/whatsapp/verify/request", json={"phone_e164": "+254712345678"}).status_code == 401
    assert client.post("/api/v1/whatsapp/verify/confirm", json={"code": "123456"}).status_code == 401
    assert client.post("/api/v1/whatsapp/send", json={"category": "daily_briefing"}).status_code == 401
    assert client.post("/api/v1/whatsapp/ceba-test", json={"prompt": "How are my hives?"}).status_code == 401
    assert client.get("/api/v1/whatsapp/messages").status_code == 401
    assert client.post("/api/v1/whatsapp/cron/daily-briefings").status_code == 404


def test_meta_webhook_get_verification(monkeypatch) -> None:
    client = _make_client()
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "my-verify-secret-123")

    bad = client.get(
        "/api/v1/whatsapp/webhook",
        params={"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "9988"},
    )
    assert bad.status_code == 403

    good = client.get(
        "/api/v1/whatsapp/webhook",
        params={"hub.mode": "subscribe", "hub.verify_token": "my-verify-secret-123", "hub.challenge": "9988"},
    )
    assert good.status_code == 200
    assert good.text == "9988"


def test_meta_webhook_post_hmac_and_commands_and_ceba_ai(monkeypatch) -> None:
    client = _make_client()
    app_secret = "meta-app-secret-xyz"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)

    # Mock authenticated user for settings & verification flow
    fake_user = {"id": "user-wa-01", "email": "beekeeper@beeyield.com", "user_metadata": {"full_name": "Amina"}}

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return fake_user
        return None

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_bearer)
    auth_headers = {"Authorization": "Bearer valid-jwt"}

    # Link & verify phone in dry_run mode
    assert detect_whatsapp_provider()["provider"] == "dry_run"
    req_resp = client.post(
        "/api/v1/whatsapp/verify/request",
        json={"phone_e164": "0712345678"},
        headers=auth_headers,
    )
    assert req_resp.status_code == 200
    req_data = req_resp.json()
    assert req_data["phone_e164"] == "+254712345678"
    assert "dry_run_code" in req_data
    otp_code = req_data["dry_run_code"]

    conf_resp = client.post(
        "/api/v1/whatsapp/verify/confirm",
        json={"code": otp_code},
        headers=auth_headers,
    )
    assert conf_resp.status_code == 200
    assert conf_resp.json()["verified"] is True
    assert conf_resp.json()["settings"]["phone_verified"] is True
    assert conf_resp.json()["settings"]["enabled"] is True

    # Bad signature on Meta webhook POST MUST return 401
    bad_payload = json.dumps({"entry": []}).encode("utf-8")
    r_bad = client.post(
        "/api/v1/whatsapp/webhook",
        content=bad_payload,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=deadbeef"},
    )
    assert r_bad.status_code == 401

    def _post_meta(msg_id: str, text_body: str):
        payload = {
            "object": "whatsapp_business_account",
            "entry": [
                {
                    "id": "waba-1",
                    "changes": [
                        {
                            "field": "messages",
                            "value": {
                                "messages": [
                                    {
                                        "id": msg_id,
                                        "from": "254712345678",
                                        "type": "text",
                                        "text": {"body": text_body},
                                    }
                                ]
                            },
                        }
                    ],
                }
            ],
        }
        raw = json.dumps(payload).encode("utf-8")
        return client.post(
            "/api/v1/whatsapp/webhook",
            content=raw,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": _meta_sig(app_secret, raw)},
        )

    # 1. STOP command disables notifications
    r_stop = _post_meta("wamid-stop-1", "STOP")
    assert r_stop.status_code == 200
    assert r_stop.json()["processed"][0]["category"] == "system"
    assert _MEM_SETTINGS_BY_USER["user-wa-01"]["enabled"] is False

    # Duplicate provider_message_id deduplicates cleanly
    r_dup = _post_meta("wamid-stop-1", "STOP")
    assert r_dup.status_code == 200
    assert r_dup.json()["processed"][0]["deduplicated"] is True

    # 2. START command re-enables notifications
    r_start = _post_meta("wamid-start-1", "START")
    assert r_start.status_code == 200
    assert _MEM_SETTINGS_BY_USER["user-wa-01"]["enabled"] is True

    # 3. BRIEF command generates grounded daily briefing with sensors_connected: false
    r_brief = _post_meta("wamid-brief-1", "BRIEF")
    assert r_brief.status_code == 200
    brief_proc = r_brief.json()["processed"][0]
    assert brief_proc["category"] == "daily_briefing"
    assert brief_proc["sensors_connected"] is False
    assert "sensors_connected: false" in brief_proc["reply"]

    # 4. Ground-truth reply "1" / "Kweli"
    r_verdict = _post_meta("wamid-verdict-1", "1")
    assert r_verdict.status_code == 200
    assert r_verdict.json()["processed"][0]["category"] == "hive_alert"
    assert "confirmed" in r_verdict.json()["processed"][0]["reply"].lower()

    # 5. Natural-language CEBA AI question passes whatsapp_concise & sensors_connected=False
    captured_calls = []

    async def _fake_beegpt(body: Dict[str, Any], **kwargs):
        captured_calls.append(body)
        return "### Takeaway\n**Hives** look steady; **IoT sensors** are not connected.", "gemini:test"

    monkeypatch.setattr(wa_mod, "generate_beegpt_completion", _fake_beegpt)
    monkeypatch.setattr(beegpt_mod, "generate_beegpt_completion", _fake_beegpt)

    r_chat = _post_meta("wamid-chat-1", "How should I protect my hives from siafu?")
    assert r_chat.status_code == 200
    chat_proc = r_chat.json()["processed"][0]
    assert chat_proc["category"] == "ceba_chat"
    assert chat_proc["ceba_provider"] == "gemini:test"
    assert chat_proc["sensors_connected"] is False
    assert "*Takeaway*" in chat_proc["reply"]
    assert "**" not in chat_proc["reply"]
    assert captured_calls[-1]["promptVariant"] == "whatsapp_concise"
    assert captured_calls[-1]["telemetryContext"]["sensors_connected"] is False

    # Messages endpoint lists user's logged inbound & outbound history
    r_msgs = client.get("/api/v1/whatsapp/messages?limit=20", headers=auth_headers)
    assert r_msgs.status_code == 200
    assert r_msgs.json()["count"] >= 10
    assert r_msgs.json()["sensors_connected"] is False


def test_live_mode_never_exposes_dry_run_code_and_twilio_sig_and_cron(monkeypatch) -> None:
    client = _make_client()
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "live-meta-token")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1234567890")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "twilio-secret-token")
    monkeypatch.setenv("CRON_SECRET", "cron-secret-xyz")

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "user-live-1", "email": "live@beeyield.com"}
        return None

    async def _fake_send(phone_e164: str, body: str, client=None):
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone_e164,
            "provider_message_id": "wamid.live.001",
        }

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", _fake_send)

    # In live mode, dry_run_code MUST NEVER be returned
    r_live = client.post(
        "/api/v1/whatsapp/verify/request",
        json={"phone_e164": "+254712345678"},
        headers={"Authorization": "Bearer live-jwt"},
    )
    assert r_live.status_code == 200
    assert "dry_run_code" not in r_live.json()
    assert r_live.json()["provider"] == "meta_cloud"

    # Twilio signature verification check
    tw_url = "https://www.beeyield.com/api/v1/whatsapp/webhook/twilio"
    tw_params = {"Body": "BRIEF", "From": "whatsapp:+254712345678", "MessageSid": "SM123"}
    payload = tw_url + "".join(f"{k}{tw_params[k]}" for k in sorted(tw_params.keys()))
    tw_sig = base64.b64encode(
        hmac.new(b"twilio-secret-token", payload.encode("utf-8"), hashlib.sha1).digest()
    ).decode("utf-8")
    assert verify_twilio_signature(tw_url, tw_params, tw_sig) is True
    assert verify_twilio_signature(tw_url, tw_params, "bad-sig") is False

    r_tw_bad = client.post(
        "/api/v1/whatsapp/webhook/twilio",
        data=tw_params,
        headers={"X-Twilio-Signature": "bad-sig"},
    )
    assert r_tw_bad.status_code == 401

    # Cron endpoint authorized with CRON_SECRET
    _MEM_SETTINGS_BY_USER["user-live-1"] = {
        **wa_mod._default_settings("user-live-1"),
        "phone_e164": "+254712345678",
        "phone_verified": True,
        "enabled": True,
        "daily_briefing_enabled": True,
    }
    r_cron = client.post(
        "/api/v1/whatsapp/cron/daily-briefings?force=true",
        headers={"Authorization": "Bearer cron-secret-xyz"},
    )
    assert r_cron.status_code == 200
    assert r_cron.json()["sent"] == 1
    assert r_cron.json()["sensors_connected"] is False
