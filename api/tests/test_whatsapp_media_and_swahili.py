"""
Comprehensive Unit & Integration Tests for BeeYield WhatsApp CEBA AI:
  - Photo & Voice Note / Audio Scanning (Meta Cloud API & Twilio, EN & SW)
  - Strict SSRF Host Allowlist & 12 MB Media Download Guard
  - Complete Kenyan Kiswahili (sw) Auto-Detection & Poke.com Command Aliases
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
from typing import Any, Dict, List
from urllib.parse import urlencode

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

from api._ceba_agent_tools import _MEM_TASKS
from api._ceba_memory import _MEM_MEMORIES_BY_USER
from api._ceba_recipes import _MEM_AUTOMATIONS_BY_USER
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod
from api._whatsapp_ceba import (
    _MEM_MESSAGES,
    _MEM_SEEN_PROVIDER_MSG_IDS,
    _MEM_SETTINGS_BY_USER,
    _detect_language,
    _download_whatsapp_media,
    _is_allowed_whatsapp_media_url,
    _resolve_lang,
    register_whatsapp_ceba_routes,
)


@pytest.fixture(autouse=True)
def reset_state(monkeypatch):
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()
    _MEM_MEMORIES_BY_USER.clear()
    _MEM_TASKS.clear()
    _MEM_AUTOMATIONS_BY_USER.clear()
    for var in (
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_APP_SECRET",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()
    _MEM_MEMORIES_BY_USER.clear()
    _MEM_TASKS.clear()
    _MEM_AUTOMATIONS_BY_USER.clear()


def _make_client() -> TestClient:
    app = FastAPI()
    register_whatsapp_ceba_routes(app)
    return TestClient(app)


def _meta_sig(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _twilio_sig(auth_token: str, url: str, params: Dict[str, str]) -> str:
    payload = url + "".join(f"{k}{params[k]}" for k in sorted(params.keys()))
    mac = hmac.new(auth_token.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()
    return base64.b64encode(mac).decode("utf-8")


def _seed_linked_user(
    user_id: str = "user-sw-01",
    phone_e164: str = "+254712345678",
    preferred_language: str = "auto",
) -> None:
    _MEM_SETTINGS_BY_USER[user_id] = {
        **wa_mod._default_settings(user_id),
        "phone_e164": phone_e164,
        "phone_verified": True,
        "enabled": True,
        "preferred_language": preferred_language,
    }


def _post_meta_message(client: TestClient, app_secret: str, msg_obj: Dict[str, Any]):
    payload = {
        "object": "whatsapp_business_account",
        "entry": [
            {
                "id": "waba-1",
                "changes": [
                    {
                        "field": "messages",
                        "value": {"messages": [msg_obj]},
                    }
                ],
            }
        ],
    }
    raw = json.dumps(payload).encode("utf-8")
    return client.post(
        "/api/v1/whatsapp/webhook",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": _meta_sig(app_secret, raw),
        },
    )


def _post_twilio_form(client: TestClient, auth_token: str, params: Dict[str, str]):
    url = "http://testserver/api/v1/whatsapp/webhook/twilio"
    sig = _twilio_sig(auth_token, url, params)
    return client.post(
        "/api/v1/whatsapp/webhook/twilio",
        content=urlencode(params),
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": sig,
        },
    )


# ---------------------------------------------------------------------------
# 1. Swahili Language Auto-Detection
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "sample",
    [
        "Habari za asubuhi CEBA",
        "Mambo vipi kuhusu nyuki wangu?",
        "Mzinga wangu una asali nyingi",
        "Mizinga mitatu haina malkia",
        "Naona kupe na varroa kwenye fremu",
        "HALI",
        "MUHTASARI",
        "MSAADA",
        "KUMBUSHA kukagua mzinga kesho",
        "KUMBUKA nina shamba Kibwezi",
        "ACHA",
        "ANZA",
        "Natuma sauti na picha ya mavuno",
        "Uchavushaji na hali ya hewa leo",
        "LUGHA SW",
        "Asante sana",
    ],
)
def test_swahili_language_detection_keywords(sample: str) -> None:
    assert _detect_language(sample) == "sw"
    assert _resolve_lang("auto", sample) == "sw"


def test_english_detection_and_explicit_preference_override() -> None:
    assert _detect_language("How are my colonies doing today?") == "en"
    assert _detect_language("STATUS") == "en"
    assert _detect_language("BRIEF") == "en"
    assert _resolve_lang("sw", "STATUS") == "sw"
    assert _resolve_lang("en", "Habari nyuki") == "en"


# ---------------------------------------------------------------------------
# 2. Complete Swahili Poke.com Commands via Meta Webhook
# ---------------------------------------------------------------------------
def test_swahili_poke_commands_end_to_end(monkeypatch) -> None:
    client = _make_client()
    app_secret = "meta-sw-secret"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)
    _seed_linked_user("user-sw-cmd", "+254712345678", preferred_language="auto")

    # HALI -> Swahili hive status
    r_hali = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-hali-1", "from": "254712345678", "type": "text", "text": {"body": "HALI"}},
    )
    assert r_hali.status_code == 200
    proc_hali = r_hali.json()["processed"][0]
    assert proc_hali["category"] == "hive_alert"
    assert "Hali ya Mizinga" in proc_hali["reply"]

    # MUHTASARI -> Swahili daily briefing
    r_muh = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-muh-1", "from": "254712345678", "type": "text", "text": {"body": "MUHTASARI"}},
    )
    assert r_muh.status_code == 200
    proc_muh = r_muh.json()["processed"][0]
    assert proc_muh["category"] == "daily_briefing"
    assert "Ripoti ya Asubuhi" in proc_muh["reply"]

    # MSAADA -> Swahili help menu including Photo & Voice Note scanning
    r_msaada = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-msaada-1", "from": "254712345678", "type": "text", "text": {"body": "MSAADA"}},
    )
    assert r_msaada.status_code == 200
    proc_msaada = r_msaada.json()["processed"][0]
    assert proc_msaada["category"] == "system"
    assert "MSAADA" in proc_msaada["reply"]
    assert "Picha" in proc_msaada["reply"]
    assert "Sauti" in proc_msaada["reply"]
    assert "KUMBUSHA" in proc_msaada["reply"]
    assert "KUMBUKA" in proc_msaada["reply"]

    # ACHA -> disables notifications in Swahili
    r_acha = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-acha-1", "from": "254712345678", "type": "text", "text": {"body": "ACHA"}},
    )
    assert r_acha.status_code == 200
    assert _MEM_SETTINGS_BY_USER["user-sw-cmd"]["enabled"] is False
    assert "Umesitisha" in r_acha.json()["processed"][0]["reply"]

    # ANZA -> re-enables notifications in Swahili
    r_anza = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-anza-1", "from": "254712345678", "type": "text", "text": {"body": "ANZA"}},
    )
    assert r_anza.status_code == 200
    assert _MEM_SETTINGS_BY_USER["user-sw-cmd"]["enabled"] is True
    assert "zimewashwa" in r_anza.json()["processed"][0]["reply"]

    # LUGHA SW -> sets preferred_language = "sw"
    r_sw = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-lang-sw", "from": "254712345678", "type": "text", "text": {"body": "LUGHA SW"}},
    )
    assert r_sw.status_code == 200
    assert _MEM_SETTINGS_BY_USER["user-sw-cmd"]["preferred_language"] == "sw"
    assert "Kiswahili" in r_sw.json()["processed"][0]["reply"]

    # KUMBUKA ... -> saves persistent memory in Swahili
    r_kumbuka = _post_meta_message(
        client,
        app_secret,
        {
            "id": "wamid-kumbuka-1",
            "from": "254712345678",
            "type": "text",
            "text": {"body": "KUMBUKA nina mizinga 15 ya Langstroth huko Kibwezi"},
        },
    )
    assert r_kumbuka.status_code == 200
    proc_kumbuka = r_kumbuka.json()["processed"][0]
    assert "Nimekumbuka" in proc_kumbuka["reply"]
    assert len(_MEM_MEMORIES_BY_USER.get("user-sw-cmd", [])) >= 1

    # KUMBUSHA ... -> creates Swahili reminder task
    r_kumbusha = _post_meta_message(
        client,
        app_secret,
        {
            "id": "wamid-kumbusha-1",
            "from": "254712345678",
            "type": "text",
            "text": {"body": "KUMBUSHA kukagua mzinga KIB-001 kesho"},
        },
    )
    assert r_kumbusha.status_code == 200
    proc_kumbusha = r_kumbusha.json()["processed"][0]
    assert proc_kumbusha["ceba_provider"] == "ceba_agent_tools"
    assert len(_MEM_TASKS.get("user-sw-cmd", [])) >= 1

    # LUGHA EN -> sets preferred_language = "en"
    r_en = _post_meta_message(
        client,
        app_secret,
        {"id": "wamid-lang-en", "from": "254712345678", "type": "text", "text": {"body": "LUGHA EN"}},
    )
    assert r_en.status_code == 200
    assert _MEM_SETTINGS_BY_USER["user-sw-cmd"]["preferred_language"] == "en"
    assert "English" in r_en.json()["processed"][0]["reply"]


# ---------------------------------------------------------------------------
# 3. Meta Cloud API & Twilio Inbound Image Scanning (EN & SW)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("lang_pref,expected_substr", [("en", "Varroa load low"), ("sw", "Kupe wa Varroa wachache")])
def test_meta_inbound_image_scanning_en_and_sw(monkeypatch, lang_pref: str, expected_substr: str) -> None:
    client = _make_client()
    app_secret = "meta-img-secret"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)
    _seed_linked_user("user-img-meta", "+254712345678", preferred_language=lang_pref)

    download_calls: List[Dict[str, Any]] = []
    analyzer_calls: List[Dict[str, Any]] = []

    async def _fake_download(**kwargs):
        download_calls.append(kwargs)
        return b"\xff\xd8\xffFAKE_JPEG_BYTES", "image/jpeg", "whatsapp_photo.jpg"

    async def _fake_analyze_image(media_bytes: bytes, *, filename: str, content_type: str, locale: str, caption: str):
        analyzer_calls.append(
            {
                "size": len(media_bytes),
                "filename": filename,
                "content_type": content_type,
                "locale": locale,
                "caption": caption,
            }
        )
        return {
            "whatsapp_summary_en": "📸 *Hive Photo Scan*: Varroa load low, healthy capped brood.",
            "whatsapp_summary_sw": "📸 *Uchunguzi wa Picha*: Kupe wa Varroa wachache, kizazi kiko salama.",
        }

    monkeypatch.setattr(wa_mod, "_download_whatsapp_media", _fake_download)
    monkeypatch.setattr(wa_mod, "analyze_image_bytes", _fake_analyze_image)

    resp = _post_meta_message(
        client,
        app_secret,
        {
            "id": f"wamid-img-{lang_pref}",
            "from": "254712345678",
            "type": "image",
            "image": {
                "id": "meta-media-img-123",
                "mime_type": "image/jpeg",
                "caption": "Check brood frame",
            },
        },
    )
    assert resp.status_code == 200
    proc = resp.json()["processed"][0]
    assert proc["category"] == "hive_alert"
    assert proc["ceba_provider"] == "image_edge"
    assert expected_substr in proc["reply"]
    assert download_calls[0]["provider"] == "meta_cloud"
    assert download_calls[0]["media_id"] == "meta-media-img-123"
    assert analyzer_calls[0]["locale"] == lang_pref
    assert analyzer_calls[0]["content_type"] == "image/jpeg"
    assert analyzer_calls[0]["caption"] == "Check brood frame"
    assert any(m["direction"] == "inbound" and m["category"] == "hive_alert" for m in _MEM_MESSAGES)
    assert any(m["direction"] == "outbound" and m["category"] == "hive_alert" for m in _MEM_MESSAGES)


@pytest.mark.parametrize("lang_pref,expected_substr", [("en", "Brood pattern strong"), ("sw", "Kizazi kiko imara")])
def test_twilio_inbound_image_scanning_en_and_sw(monkeypatch, lang_pref: str, expected_substr: str) -> None:
    client = _make_client()
    tw_token = "twilio-img-secret"
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", tw_token)
    _seed_linked_user("user-img-tw", "+254712345678", preferred_language=lang_pref)

    download_calls: List[Dict[str, Any]] = []

    async def _fake_download(**kwargs):
        download_calls.append(kwargs)
        return b"\x89PNGFAKE_PNG_BYTES", "image/png", "whatsapp_photo.png"

    def _fake_analyze_image(media_bytes: bytes, *, filename: str, content_type: str, locale: str, caption: str):
        return {
            "whatsapp_summary_en": "📸 *Hive Photo Scan*: Brood pattern strong.",
            "whatsapp_summary_sw": "📸 *Uchunguzi wa Picha*: Kizazi kiko imara.",
        }

    monkeypatch.setattr(wa_mod, "_download_whatsapp_media", _fake_download)
    monkeypatch.setattr(wa_mod, "analyze_image_bytes", _fake_analyze_image)

    params = {
        "From": "whatsapp:+254712345678",
        "Body": "Picha ya mzinga" if lang_pref == "sw" else "Hive frame photo",
        "MessageSid": f"SMIMG{lang_pref}",
        "NumMedia": "1",
        "MediaUrl0": "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/MM1/Media/ME1",
        "MediaContentType0": "image/png",
    }
    resp = _post_twilio_form(client, tw_token, params)
    assert resp.status_code == 200
    assert download_calls[0]["provider"] == "twilio"
    assert download_calls[0]["media_url"] == params["MediaUrl0"]
    outbound = [m for m in _MEM_MESSAGES if m["direction"] == "outbound"]
    assert outbound and expected_substr in outbound[0]["body"]
    assert outbound[0]["category"] == "hive_alert"


# ---------------------------------------------------------------------------
# 4. Meta Cloud API & Twilio Inbound Audio / Voice Note Scanning (EN & SW)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("lang_pref,expected_substr", [("en", "Queen-right hum"), ("sw", "Malkia yupo salama")])
def test_meta_inbound_audio_voice_scanning_en_and_sw(monkeypatch, lang_pref: str, expected_substr: str) -> None:
    client = _make_client()
    app_secret = "meta-aud-secret"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)
    _seed_linked_user("user-aud-meta", "+254712345678", preferred_language=lang_pref)

    analyzer_calls: List[Dict[str, Any]] = []

    async def _fake_download(**kwargs):
        return b"OggSFAKE_OPUS_VOICE_NOTE", "audio/ogg", "whatsapp_voice.ogg"

    async def _fake_analyze_audio(media_bytes: bytes, *, filename: str, content_type: str, locale: str, caption: str):
        analyzer_calls.append({"locale": locale, "content_type": content_type, "filename": filename})
        return {
            "whatsapp_summary_en": "🎙️ *Hive Acoustic Scan*: Queen-right hum detected at 245 Hz.",
            "whatsapp_summary_sw": "🎙️ *Uchunguzi wa Sauti*: Malkia yupo salama (245 Hz).",
        }

    monkeypatch.setattr(wa_mod, "_download_whatsapp_media", _fake_download)
    monkeypatch.setattr(wa_mod, "analyze_audio_bytes", _fake_analyze_audio)

    resp = _post_meta_message(
        client,
        app_secret,
        {
            "id": f"wamid-aud-{lang_pref}",
            "from": "254712345678",
            "type": "audio",
            "audio": {
                "id": "meta-media-aud-456",
                "mime_type": "audio/ogg; codecs=opus",
                "voice": True,
            },
        },
    )
    assert resp.status_code == 200
    proc = resp.json()["processed"][0]
    assert proc["category"] == "hive_alert"
    assert proc["ceba_provider"] == "acoustic_edge"
    assert expected_substr in proc["reply"]
    assert analyzer_calls[0]["locale"] == lang_pref
    assert analyzer_calls[0]["content_type"] == "audio/ogg"


@pytest.mark.parametrize("lang_pref,expected_substr", [("en", "Swarming buzz risk"), ("sw", "Dalili za kuhama")])
def test_twilio_inbound_audio_scanning_en_and_sw(monkeypatch, lang_pref: str, expected_substr: str) -> None:
    client = _make_client()
    tw_token = "twilio-aud-secret"
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", tw_token)
    _seed_linked_user("user-aud-tw", "+254712345678", preferred_language=lang_pref)

    async def _fake_download(**kwargs):
        return b"OggSFAKE_TWILIO_AUDIO", "audio/ogg", "whatsapp_voice.ogg"

    def _fake_analyze_audio(media_bytes: bytes, *, filename: str, content_type: str, locale: str, caption: str):
        return {
            "whatsapp_summary_en": "🎙️ *Hive Acoustic Scan*: Swarming buzz risk elevated.",
            "whatsapp_summary_sw": "🎙️ *Uchunguzi wa Sauti*: Dalili za kuhama (swarming) zimeonekana.",
        }

    monkeypatch.setattr(wa_mod, "_download_whatsapp_media", _fake_download)
    monkeypatch.setattr(wa_mod, "analyze_audio_bytes", _fake_analyze_audio)

    params = {
        "From": "whatsapp:+254712345678",
        "Body": "",
        "MessageSid": f"SMAUD{lang_pref}",
        "NumMedia": "1",
        "MediaUrl0": "https://media.twiliocdn.com/AC123/ME456/voice.ogg",
        "MediaContentType0": "audio/ogg",
    }
    resp = _post_twilio_form(client, tw_token, params)
    assert resp.status_code == 200
    outbound = [m for m in _MEM_MESSAGES if m["direction"] == "outbound"]
    assert outbound and expected_substr in outbound[0]["body"]
    assert outbound[0]["category"] == "hive_alert"


# ---------------------------------------------------------------------------
# 5. SSRF Host Allowlist & 12 MB Max Size Enforcement
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "bad_url",
    [
        "http://169.254.169.254/latest/meta-data/",
        "https://169.254.169.254/latest/meta-data/",
        "https://evil.example.com/hive.jpg",
        "http://graph.facebook.com/v21.0/12345",
        "https://user:pass@graph.facebook.com/v21.0/12345",
        "https://evil-fbsbx.com/media.jpg",
        "https://127.0.0.1/secret",
        "file:///etc/passwd",
    ],
)
@pytest.mark.asyncio
async def test_ssrf_disallowed_media_urls_rejected(bad_url: str) -> None:
    assert _is_allowed_whatsapp_media_url(bad_url) is False
    with pytest.raises(ValueError):
        await _download_whatsapp_media(provider="twilio", media_url=bad_url)


@pytest.mark.parametrize(
    "good_url",
    [
        "https://graph.facebook.com/v21.0/123456",
        "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=123",
        "https://cdn.fbsbx.com/v/t59.2708-21/photo.jpg",
        "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/MM1/Media/ME1",
        "https://media.twiliocdn.com/AC123/ME1/audio.ogg",
    ],
)
def test_ssrf_allowed_media_urls_accepted(good_url: str) -> None:
    assert _is_allowed_whatsapp_media_url(good_url) is True


@pytest.mark.asyncio
async def test_download_whatsapp_media_enforces_12mb_limit() -> None:
    oversized = b"x" * (12 * 1024 * 1024 + 1)

    def _handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=oversized, headers={"content-type": "image/jpeg"})

    transport = httpx.MockTransport(_handler)
    async with httpx.AsyncClient(transport=transport) as mock_client:
        with pytest.raises(ValueError, match="12 MB"):
            await _download_whatsapp_media(
                provider="twilio",
                media_url="https://media.twiliocdn.com/AC123/huge.jpg",
                client=mock_client,
            )


# ---------------------------------------------------------------------------
# 6. Hotfix Squad C Regressions: Mode A Button, GA Gemini 2.5 Audio,
#    Watchdog Swahili Swarm/Absconding Separation & hd_resend_guide Handler
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("lang,expected_title", [("en", "How to Send HD"), ("sw", "Tuma Picha HD")])
def test_mode_a_returns_hd_resend_guide_and_insufficient_resolution(
    monkeypatch: pytest.MonkeyPatch,
    lang: str,
    expected_title: str,
) -> None:
    import api._whatsapp_media_pipeline as media_pipe

    def _fake_opt_gate(_img_bytes: bytes, mime_type: str = "image/jpeg"):
        return {
            "tier": "optimal",
            "passed": True,
            "quality_score": 0.90,
            "cause_code": "ok",
            "coaching_en": "ok",
            "coaching_sw": "sawa",
            "resolution_mode": "standard",
            "degraded_resolution": True,
            "varroa_egg_confidence": "low",
        }

    async def _fake_gemini_vision(_img_bytes: bytes, _mime: str):
        return (
            {
                "bee_count": 12,
                "predicted_health_class": "healthy",
                "health_status": "Healthy",
                "health_score": 86,
                "confidence": 0.88,
                "detections": [],
                "recommendations": ["Frame looks active."],
            },
            "gemini-2.5-flash",
            None,
        )

    monkeypatch.setattr(media_pipe, "_evaluate_edge_optical_quality", _fake_opt_gate)
    monkeypatch.setattr(media_pipe, "_analyze_with_gemini_vision", _fake_gemini_vision)
    monkeypatch.setattr(media_pipe._image_edge, "_get_image_dimensions", lambda _b: (800, 600))

    res = asyncio.run(
        media_pipe.analyze_whatsapp_hive_image(
            b"\xff\xd8\xffFAKE_SMALL_JPEG",
            mime_type="image/jpeg",
            hive_name="Test Hive",
            preferred_language=lang,
        )
    )
    assert res["status"] == "completed"
    assert res["pipeline_mode"] == "mode_a"
    assert res["target_status"]["varroa_mite"] == "INSUFFICIENT_RESOLUTION"
    assert res["target_status"]["eggs"] == "INSUFFICIENT_RESOLUTION"
    assert res["target_status"]["abnormal_larva"] == "INSUFFICIENT_RESOLUTION"
    btns = res["quick_reply_buttons"]
    assert 1 <= len(btns) <= 3
    assert all(len(b["title"]) <= 20 for b in btns)
    assert any(b["id"] == "hd_resend_guide" and b["title"] == expected_title for b in btns)


def test_screen_audio_with_gemini_uses_ga_25_models_only(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import api._whatsapp_media_pipeline as media_pipe

    called_models: List[str] = []
    monkeypatch.delenv("GEMINI_AUDIO_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setattr(media_pipe._image_edge, "_get_gemini_keys", lambda: ["fake-key"])

    async def _fake_native(**kwargs):
        called_models.append(str(kwargs.get("model") or ""))
        return '{"audio_kind":"voice_note","transcript":"test","detected_language":"en","acoustic_state_hint":"voice_note_speech","confidence":0.9,"biological_interpretation":"speech"}'

    monkeypatch.setattr(media_pipe._beegpt, "_call_gemini_native", _fake_native)

    parsed, used_model, err = asyncio.run(
        media_pipe._screen_audio_with_gemini(
            b"OggSFAKE",
            "audio/ogg",
            preferred_language="en",
        )
    )
    assert err is None
    assert isinstance(parsed, dict)
    assert used_model == "gemini-2.5-flash-lite"
    assert called_models
    for m in called_models:
        assert "gemini-3.5" not in m
        assert "gemini-3.1" not in m


def test_swahili_watchdog_swarming_separates_from_absconding_and_shadow_default(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import api._ceba_watchdog as wd_mod

    monkeypatch.delenv("SWARM_ALERT_SHADOW_MODE", raising=False)
    res = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            "user-sw-wd-test",
            {
                "hive_name": "KIB-07",
                "acoustic_peak_hz": 550.0,
                "acoustic_event": "swarming",
            },
            dispatch=True,
            force=True,
            lang="sw",
        )
    )
    assert res["alert_count"] >= 1
    assert "kugawanyika" in res["message"]
    assert "kuhama/swarming" not in res["message"]
    assert res["dispatched"] is False
    assert isinstance(res["delivery"], dict)
    assert res["delivery"]["shadow_mode"] is True


@pytest.mark.parametrize(
    "lang_pref,expected_phrase",
    [
        ("en", "How to Send an HD Comb Photo"),
        ("sw", "Jinsi ya Kutuma Picha ya HD"),
        ("sheng", "How Kutuma Picha ya HD"),
    ],
)
def test_hd_resend_guide_button_reply_en_sw_sheng(
    monkeypatch: pytest.MonkeyPatch,
    lang_pref: str,
    expected_phrase: str,
) -> None:
    client = _make_client()
    app_secret = "meta-hd-secret"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)
    _seed_linked_user(f"user-hd-{lang_pref}", "+254712345678", preferred_language=lang_pref)

    resp = _post_meta_message(
        client,
        app_secret,
        {
            "id": f"wamid-hd-{lang_pref}",
            "from": "254712345678",
            "type": "interactive",
            "interactive": {
                "type": "button_reply",
                "button_reply": {"id": "hd_resend_guide", "title": "How to Send HD"},
            },
        },
    )
    assert resp.status_code == 200
    proc = resp.json()["processed"][0]
    assert expected_phrase in proc["reply"]
    assert "~30 cm" in proc["reply"]
    assert "HD" in proc["reply"]
    assert "Document" in proc["reply"]


def test_watchdog_mixed_overheating_and_swarming_does_not_mask_emergency(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import api._ceba_watchdog as wd_mod

    monkeypatch.setenv("SWARM_ALERT_SHADOW_MODE", "true")
    res = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            "user-mixed-wd-01",
            {
                "hive_name": "KIB-09",
                "brood_temp_c": 39.8,
                "weight_drop_kg": 1.6,
                "acoustic_peak_hz": 550.0,
                "acoustic_event": "swarming",
            },
            dispatch=True,
            force=True,
            lang="sw",
        )
    )
    assert res["dispatched"] is True
    assert res["status"] == "dispatched"
    assert res["shadow_suppressed_types"] == ["swarming_risk"]
    assert isinstance(res["delivery"], dict)
    assert res["delivery"].get("shadow_mode") is not True
    assert res["delivery"]["shadow_suppressed_types"] == ["swarming_risk"]
    assert "kugawanyika" not in res["message"].lower()
    assert "swarming" not in res["message"].lower()
    assert "joto" in res["message"].lower() or "kilo" in res["message"].lower()

    # Direct call to _dispatch_watchdog_message with mixed alert_types must also not mask
    direct = asyncio.run(
        wd_mod._dispatch_watchdog_message(
            "user-mixed-wd-02",
            "KIB-09 overheating emergency!",
            [{"id": "ack", "title": "Ack"}],
            metadata={"alert_types": ["overheating", "swarming_risk"], "hive_name": "KIB-09"},
        )
    )
    assert direct["ok"] is True
    assert direct.get("shadow_mode") is not True
    assert direct["shadow_suppressed_types"] == ["swarming_risk"]


def test_utility_templates_swarm_and_abscond_separation() -> None:
    from api._whatsapp_media_pipeline import META_UTILITY_TEMPLATES

    for key in ("swarm_reproductive_alert", "abscond_stress_alert"):
        assert key in META_UTILITY_TEMPLATES
        tpl = META_UTILITY_TEMPLATES[key]
        assert tpl["category"] == "UTILITY"
        assert tpl["kenya_rate_usd"] == pytest.approx(0.0040)
        assert "en" in tpl["language_codes"] and "sw" in tpl["language_codes"]
        assert 1 <= len(tpl["quick_reply_buttons"]) <= 3
        for btn in tpl["quick_reply_buttons"]:
            assert 1 <= len(btn["title"]) <= 20

    swarm_sw = META_UTILITY_TEMPLATES["swarm_reproductive_alert"]["body_preview_sw"].lower()
    abscond_sw = META_UTILITY_TEMPLATES["abscond_stress_alert"]["body_preview_sw"].lower()
    assert "kugawanyika" in swarm_sw
    assert "kuhama" not in swarm_sw
    assert "kuhama" in abscond_sw
    assert "usigawe" in abscond_sw
    assert "kugawanyika" not in abscond_sw
