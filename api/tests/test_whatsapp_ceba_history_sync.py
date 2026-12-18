"""
Comprehensive Tests for Unified WhatsApp -> CEBA AI Tool Page History Sync
(`api/_ceba_history_sync.py`, `api/_whatsapp_ceba.py`, `api/_messaging_channels.py`).
"""

from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import io
import json
import struct
import wave
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._ceba_history_sync as hist_mod
import api._ceba_memory as mem_mod
import api._messaging_channels as mc_mod
import api._whatsapp_ceba as wa_mod
import api._whatsapp_media_pipeline as media_mod
from api._security_guards import _RATE_LIMIT_BUCKETS


@pytest.fixture(autouse=True)
def reset_all_stores(monkeypatch: pytest.MonkeyPatch):
    hist_mod.clear_in_memory_history_stores()
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()
    wa_mod._MEM_CONNECT_TOKENS.clear()
    wa_mod._MEM_GUEST_FARMERS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    mc_mod._MEM_CHANNEL_SEEN_IDS.clear()
    mc_mod._MEM_WA_MIRRORED_USERS.clear()
    mem_mod._MEM_MEMORIES_BY_USER.clear()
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

    hist_mod.clear_in_memory_history_stores()
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    mc_mod._MEM_CHANNEL_SEEN_IDS.clear()
    mc_mod._MEM_WA_MIRRORED_USERS.clear()
    mem_mod._MEM_MEMORIES_BY_USER.clear()
    _RATE_LIMIT_BUCKETS.clear()


def _make_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    mc_mod.register_messaging_routes(app)
    hist_mod.register_ceba_history_routes(app)
    return TestClient(app)


def _install_multi_user_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    tokens = {
        "token-user-a": {"id": "user-hist-a", "email": "alice@beeyield.test", "user_metadata": {"full_name": "Alice"}},
        "token-user-b": {"id": "user-hist-b", "email": "bob@beeyield.test", "user_metadata": {"full_name": "Bob"}},
    }

    async def _fake_verify(request: Request) -> Optional[Dict[str, Any]]:
        auth = request.headers.get("Authorization") or ""
        if auth.startswith("Bearer "):
            tok = auth.split(" ", 1)[1].strip()
            return tokens.get(tok)
        return None

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_verify)
    monkeypatch.setattr(mc_mod, "_verify_bearer_user", _fake_verify)
    monkeypatch.setattr(hist_mod, "_verify_bearer_user", _fake_verify)


def _install_fake_beegpt(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _fake_beegpt(body: Dict[str, Any], **kwargs) -> tuple[str, str]:
        msgs = body.get("messages") or []
        last = str((msgs[-1] if msgs else {}).get("content") or "")
        return f"CEBA reply to: {last}", "gemini:test"

    monkeypatch.setattr(wa_mod, "generate_beegpt_completion", _fake_beegpt)
    monkeypatch.setattr(mc_mod, "generate_beegpt_completion", _fake_beegpt)


def _headers(token: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {token}", "Origin": "https://www.beeyield.com"}


def _meta_sig(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _twilio_sig(auth_token: str, url: str, params: Dict[str, str]) -> str:
    payload = url + "".join(f"{k}{params[k]}" for k in sorted(params.keys()))
    digest = hmac.new(auth_token.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()
    return base64.b64encode(digest).decode("ascii")


def _link_whatsapp_user(user_id: str, phone: str) -> None:
    wa_mod._MEM_SETTINGS_BY_USER[user_id] = {
        "user_id": user_id,
        "phone_e164": phone,
        "phone_verified": True,
        "enabled": True,
        "ceba_chat_enabled": True,
        "preferred_language": "auto",
    }
    mc_mod._MEM_CHANNEL_BINDINGS[(user_id, "whatsapp")] = {
        "user_id": user_id,
        "channel": "whatsapp",
        "address": phone,
        "verified": True,
        "enabled": True,
        "ceba_chat_enabled": True,
        "preferred_language": "auto",
    }


def _make_png_bytes() -> bytes:
    # 1x1 valid PNG
    return base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
    )


def _make_wav_bytes(freq_hz: float = 440.0, duration_s: float = 0.5, sample_rate: int = 16000) -> bytes:
    import math

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        n_frames = int(sample_rate * duration_s)
        frames = bytearray()
        for i in range(n_frames):
            val = int(12000 * math.sin(2 * math.pi * freq_hz * (i / sample_rate)))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def test_meta_and_twilio_webhooks_sync_to_ceba_history(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _install_fake_beegpt(monkeypatch)
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "meta-hist-secret")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "twilio-hist-token")

    _link_whatsapp_user("user-hist-a", "+254712345678")

    # 1. Meta Cloud webhook prompt
    meta_payload = json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {
                                        "id": "wamid.hist.1",
                                        "from": "254712345678",
                                        "type": "text",
                                        "text": {"body": "Check my Kibwezi hive flight weather today"},
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")
    r_meta = client.post(
        "/api/v1/whatsapp/webhook",
        content=meta_payload,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": _meta_sig("meta-hist-secret", meta_payload),
        },
    )
    assert r_meta.status_code == 200
    proc_meta = r_meta.json()["processed"][0]
    assert proc_meta["conversation_id"]

    # 2. Twilio webhook follow-up prompt (reuses same 30-min session)
    tw_params = {
        "From": "whatsapp:+254712345678",
        "Body": "Any Varroa alerts on KIB-001?",
        "MessageSid": "SMhist002",
    }
    tw_url = "http://testserver/api/v1/whatsapp/webhook/twilio"
    r_tw = client.post(
        "/api/v1/whatsapp/webhook/twilio",
        data=tw_params,
        headers={"X-Twilio-Signature": _twilio_sig("twilio-hist-token", tw_url, tw_params)},
    )
    assert r_tw.status_code == 200
    assert "<Response>" in r_tw.text

    # 3. Verify GET /api/v1/ceba/history/whatsapp returns both turns in order in the same session
    r_hist = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a"))
    assert r_hist.status_code == 200
    data = r_hist.json()
    assert data["count"] == 1
    conv = data["conversations"][0]
    assert conv["id"] == proc_meta["conversation_id"]
    assert conv["source"] == "whatsapp"
    assert conv["channel"] == "whatsapp"
    assert "Kibwezi" in conv["title"]
    assert "varroa alerts" in conv["search_text"]
    msgs = data["messagesByConv"][conv["id"]]
    assert len(msgs) == 4
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant"]
    assert msgs[0]["content"] == "Check my Kibwezi hive flight weather today"
    assert msgs[2]["content"] == "Any Varroa alerts on KIB-001?"
    assert all(m["source_channel"] == "whatsapp" for m in msgs)


def test_messaging_ceba_test_and_whatsapp_ceba_test_sync_both_deliver_modes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _install_fake_beegpt(monkeypatch)
    _link_whatsapp_user("user-hist-a", "+254712000111")

    # 1. /api/v1/messaging/ceba-test with deliver=False (Widget / Hub preview mode)
    r_preview = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "whatsapp", "prompt": "Compare acacia vs sunflower honey yield", "deliver": False},
        headers=_headers("token-user-a"),
    )
    assert r_preview.status_code == 200
    cid_1 = r_preview.json()["conversation_id"]
    assert cid_1

    # 2. /api/v1/messaging/ceba-test with deliver=True (no duplicate outbound message)
    r_deliver = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "whatsapp", "prompt": "When should I inspect brood frames?", "deliver": True},
        headers=_headers("token-user-a"),
    )
    assert r_deliver.status_code == 200
    assert r_deliver.json()["conversation_id"] == cid_1

    # 3. /api/v1/whatsapp/ceba-test with send_to_whatsapp=False AND send_to_whatsapp=True
    r_wa_1 = client.post(
        "/api/v1/whatsapp/ceba-test",
        json={"prompt": "What is my moisture threshold?", "send_to_whatsapp": False},
        headers=_headers("token-user-a"),
    )
    assert r_wa_1.status_code == 200
    assert r_wa_1.json()["conversation_id"] == cid_1

    r_wa_2 = client.post(
        "/api/v1/whatsapp/ceba-test",
        json={"prompt": "Summarize today pollination index", "send_to_whatsapp": True},
        headers=_headers("token-user-a"),
    )
    assert r_wa_2.status_code == 200
    assert r_wa_2.json()["conversation_id"] == cid_1

    r_hist = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a"))
    assert r_hist.status_code == 200
    msgs = r_hist.json()["messagesByConv"][cid_1]
    assert len(msgs) == 8
    user_prompts = [m["content"] for m in msgs if m["role"] == "user"]
    assert user_prompts == [
        "Compare acacia vs sunflower honey yield",
        "When should I inspect brood frames?",
        "What is my moisture threshold?",
        "Summarize today pollination index",
    ]


def test_ceba_media_test_image_audio_document_sync_to_ceba_history(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _install_fake_beegpt(monkeypatch)
    _link_whatsapp_user("user-hist-a", "+254712000222")

    async def _mock_image_gemini(image_bytes: bytes, mime_type: str = "image/jpeg"):
        return (
            {
                "bee_count": 20,
                "predicted_health_class": "healthy",
                "health_status": "Healthy",
                "health_score": 92,
                "confidence": 0.93,
                "detections": [],
                "recommendations": ["Strong brood pattern"],
            },
            "gemini:test",
            None,
        )

    async def _mock_audio_analyze(*args, **kwargs):
        return {
            "status": "completed",
            "audio_kind": "voice_note",
            "transcript": "Mzinga wangu una sauti kubwa leo",
            "dsp_mode": "voice_transcription_only",
            "whatsapp_summary": "Audio analyzed",
            "sound_observation": {"available": False},
        }

    async def _mock_doc_analyze(*args, **kwargs):
        return {
            "status": "completed",
            "whatsapp_summary": "📄 Harvest CSV parsed: 42 kg total.",
        }

    monkeypatch.setattr(media_mod, "_call_gemini_vision", _mock_image_gemini)
    monkeypatch.setattr(media_mod, "analyze_whatsapp_audio", _mock_audio_analyze)
    monkeypatch.setattr(media_mod, "analyze_whatsapp_document", _mock_doc_analyze)

    # Image upload
    r_img = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=_headers("token-user-a"),
        json={
            "channel": "whatsapp",
            "mediaType": "image",
            "mediaBase64": base64.b64encode(_make_png_bytes()).decode("ascii"),
            "mimeType": "image/png",
            "filename": "brood_frame.png",
            "hiveName": "KIB-101",
            "caption": "Check brood cells",
        },
    )
    assert r_img.status_code == 200
    cid = r_img.json()["conversation_id"]
    assert cid

    # Voice note / audio upload
    r_aud = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=_headers("token-user-a"),
        json={
            "channel": "whatsapp",
            "mediaType": "audio",
            "mediaBase64": base64.b64encode(_make_wav_bytes()).decode("ascii"),
            "mimeType": "audio/wav",
            "filename": "hive_voice.wav",
            "hiveName": "KIB-101",
        },
    )
    assert r_aud.status_code == 200
    assert r_aud.json()["conversation_id"] == cid

    # Document upload
    r_doc = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=_headers("token-user-a"),
        json={
            "channel": "whatsapp",
            "mediaType": "document",
            "mediaBase64": base64.b64encode(b"hive,kg\nKIB-101,42\n").decode("ascii"),
            "mimeType": "text/csv",
            "filename": "harvest.csv",
        },
    )
    assert r_doc.status_code == 200
    assert r_doc.json()["conversation_id"] == cid

    r_hist = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a"))
    assert r_hist.status_code == 200
    msgs = r_hist.json()["messagesByConv"][cid]
    assert len(msgs) == 6
    assert "brood_frame.png" in msgs[0]["content"]
    assert "Mzinga wangu una sauti kubwa leo" in msgs[2]["content"]
    assert "harvest.csv" in msgs[4]["content"]


@pytest.mark.asyncio
async def test_session_grouping_title_upgrade_and_30min_split() -> None:
    t0 = datetime(2026, 12, 18, 8, 0, 0, tzinfo=timezone.utc)
    r1 = await hist_mod.sync_whatsapp_turn_to_ceba_history(
        user_id="user-sess-1",
        user_prompt="HI",
        assistant_reply="Habari! How can I help?",
        created_at=t0.isoformat(),
    )
    assert r1 is not None
    assert r1["title"] == "HI"

    # Follow-up 5 min later upgrades generic "HI" title
    r2 = await hist_mod.sync_whatsapp_turn_to_ceba_history(
        user_id="user-sess-1",
        user_prompt="Show nectar flow forecast for Machakos apiary",
        assistant_reply="Machakos nectar flow is rising.",
        created_at=(t0 + timedelta(minutes=5)).isoformat(),
    )
    assert r2 is not None
    assert r2["conversation_id"] == r1["conversation_id"]
    assert "Machakos" in r2["title"]

    # Turn 45 min later starts a new session conversation
    r3 = await hist_mod.sync_whatsapp_turn_to_ceba_history(
        user_id="user-sess-1",
        user_prompt="Log 15 kg acacia harvest on KIB-003",
        assistant_reply="Harvest logged.",
        created_at=(t0 + timedelta(minutes=45)).isoformat(),
    )
    assert r3 is not None
    assert r3["conversation_id"] != r1["conversation_id"]

    res = await hist_mod.list_synced_whatsapp_history("user-sess-1")
    assert res["count"] == 2


def test_security_isolation_verification_and_secret_exclusions(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _install_fake_beegpt(monkeypatch)
    _link_whatsapp_user("user-hist-a", "+254712000333")
    _link_whatsapp_user("user-hist-b", "+254712000444")

    # Unauthenticated request fails closed (401)
    assert client.get("/api/v1/ceba/history/whatsapp").status_code == 401
    assert client.delete("/api/v1/ceba/history/some-id").status_code == 401
    assert client.delete("/api/v1/ceba/history").status_code == 401

    # User A sends a valid prompt + a secret-containing prompt
    r_ok = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "whatsapp", "prompt": "Check Queen status on Hive 4"},
        headers=_headers("token-user-a"),
    )
    assert r_ok.status_code == 200
    cid_a = r_ok.json()["conversation_id"]
    assert cid_a

    r_sec = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "whatsapp", "prompt": "Remember my api_key: sk-ant-1234567890abcdef"},
        headers=_headers("token-user-a"),
    )
    assert r_sec.status_code == 200
    assert r_sec.json()["conversation_id"] is None

    # OTP verification message on WhatsApp webhook MUST NOT enter CEBA history
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "sec-test")
    otp_payload = json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {
                                        "id": "wamid.otp.1",
                                        "from": "254712000333",
                                        "type": "text",
                                        "text": {"body": "123456"},
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")
    r_otp = client.post(
        "/api/v1/whatsapp/webhook",
        content=otp_payload,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": _meta_sig("sec-test", otp_payload),
        },
    )
    assert r_otp.status_code == 200
    assert r_otp.json()["processed"][0]["conversation_id"] is None

    # User B cannot see or delete User A's history
    r_hist_b = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-b"))
    assert r_hist_b.status_code == 200
    assert r_hist_b.json()["count"] == 0

    r_del_b = client.delete(f"/api/v1/ceba/history/{cid_a}", headers=_headers("token-user-b"))
    assert r_del_b.status_code == 404

    # User A's history contains ONLY the safe prompt (not OTP, not secret)
    r_hist_a = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a"))
    assert r_hist_a.status_code == 200
    assert r_hist_a.json()["count"] == 1
    assert "sk-ant-" not in r_hist_a.json()["conversations"][0]["search_text"]
    assert "123456" not in r_hist_a.json()["conversations"][0]["search_text"]

    # Delete conversation as User A, then send a new WhatsApp prompt -> gets a new conversation_id
    r_del_a = client.delete(f"/api/v1/ceba/history/{cid_a}", headers=_headers("token-user-a"))
    assert r_del_a.status_code == 200
    assert client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a")).json()["count"] == 0

    r_next = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "whatsapp", "prompt": "Fresh WhatsApp question after delete"},
        headers=_headers("token-user-a"),
    )
    assert r_next.status_code == 200
    cid_next = r_next.json()["conversation_id"]
    assert cid_next and cid_next != cid_a


def test_legacy_ceba_messages_synthesis_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    # Seed pre-existing WhatsApp rows directly in _MEM_CHANNEL_MESSAGES (no synced conversation row)
    mc_mod._MEM_CHANNEL_MESSAGES.extend(
        [
            {
                "id": "legacy-in-1",
                "user_id": "user-hist-a",
                "channel": "whatsapp",
                "address": "+254712000555",
                "direction": "inbound",
                "category": "ceba_chat",
                "body": "Legacy WhatsApp pollination query",
                "created_at": "2026-12-17T08:00:00+00:00",
            },
            {
                "id": "legacy-out-1",
                "user_id": "user-hist-a",
                "channel": "whatsapp",
                "address": "+254712000555",
                "direction": "outbound",
                "category": "ceba_chat",
                "body": "Optimal pollination window 08:00-11:00.",
                "created_at": "2026-12-17T08:00:02+00:00",
            },
        ]
    )

    r_hist = client.get("/api/v1/ceba/history/whatsapp", headers=_headers("token-user-a"))
    assert r_hist.status_code == 200
    data = r_hist.json()
    assert data["count"] == 1
    conv = data["conversations"][0]
    assert conv["title"] == "Legacy WhatsApp pollination query"
    msgs = data["messagesByConv"][conv["id"]]
    assert len(msgs) == 2
    assert msgs[0]["content"] == "Legacy WhatsApp pollination query"
    assert msgs[1]["content"] == "Optimal pollination window 08:00-11:00."
