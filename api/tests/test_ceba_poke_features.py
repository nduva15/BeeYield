"""
Comprehensive Black-Box Acceptance, Isolation, Security, Grounding & SQL RLS Tests
for CEBA AI Poke-Pattern Proactive Messaging, Automations, Agentic Tools,
Persistent Memory & Multi-Channel Support.
"""

from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._beegpt as beegpt_mod
import api._ceba_agent_tools as tools_mod
import api._ceba_memory as mem_mod
import api._ceba_recipes as rec_mod
import api._messaging_channels as mc_mod
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = REPO_ROOT / "supabase" / "migrations" / "20261218040000_ceba_poke_messaging_automations_memory.sql"
ARCH_DOC_PATH = REPO_ROOT / "docs" / "POKE_CEBA_ARCHITECTURE.md"

USERS: Dict[str, Dict[str, Any]] = {
    "token-user-a": {
        "id": "user-poke-a",
        "email": "amina@beeyield.com",
        "user_metadata": {"full_name": "Amina Kibwezi"},
    },
    "token-user-b": {
        "id": "user-poke-b",
        "email": "brian@beeyield.com",
        "user_metadata": {"full_name": "Brian Meru"},
    },
}


def _clear_all_stores() -> None:
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()

    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    mc_mod._MEM_CHANNEL_SEEN_IDS.clear()

    mem_mod._MEM_MEMORIES_BY_USER.clear()

    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()

    tools_mod._MEM_INSPECTIONS.clear()
    tools_mod._MEM_NOTES.clear()
    tools_mod._MEM_TASKS.clear()
    tools_mod._MEM_ACTION_LOGS.clear()
    tools_mod._MEM_HIVES_BY_USER.clear()
    tools_mod._MEM_APIARIES_BY_USER.clear()

    _RATE_LIMIT_BUCKETS.clear()
    beegpt_mod._GENERAL_RESPONSE_CACHE.clear()


@pytest.fixture(autouse=True)
def reset_all_messaging_state(monkeypatch):
    _clear_all_stores()
    for var in (
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_APP_SECRET",
        "WHATSAPP_DISPLAY_PHONE",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "TWILIO_SMS_FROM",
        "AFRICASTALKING_API_KEY",
        "AFRICASTALKING_USERNAME",
        "AFRICASTALKING_SENDER_ID",
        "AFRICASTALKING_WEBHOOK_SECRET",
        "TELEGRAM_BOT_TOKEN",
        "TELEGRAM_BOT_USERNAME",
        "TELEGRAM_WEBHOOK_SECRET",
        "IMESSAGE_RELAY_URL",
        "IMESSAGE_RELAY_SECRET",
        "IMESSAGE_WEBHOOK_SECRET",
        "APPLE_MFB_TOKEN",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "CRON_SECRET",
        "ANTHROPIC_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "OPENAI_API_KEY",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    _clear_all_stores()


def _make_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    mc_mod.register_messaging_routes(app)
    return TestClient(app)


def _install_multi_user_auth(monkeypatch) -> None:
    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        auth = request.headers.get("Authorization") or request.headers.get("authorization") or ""
        if not auth.lower().startswith("bearer "):
            return None
        token = auth[7:].strip()
        return USERS.get(token)

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(mc_mod, "_verify_bearer_user", _fake_bearer)


def _headers(token: str = "token-user-a") -> Dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _twilio_sig(secret: str, url: str, params: Dict[str, str]) -> str:
    payload = url + "".join(f"{k}{params[k]}" for k in sorted(params.keys()))
    mac = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()
    return base64.b64encode(mac).decode("utf-8")


def _meta_sig(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _seed_user_ground_truth(
    user_id: str,
    *,
    apiary_id: str,
    apiary_name: str,
    hive_id: str,
    hive_code: str,
    lat: float = -2.416,
    lon: float = 37.967,
) -> None:
    tools_mod._MEM_APIARIES_BY_USER[user_id] = [
        {
            "id": apiary_id,
            "user_id": user_id,
            "name": apiary_name,
            "location_name": apiary_name,
            "latitude": lat,
            "longitude": lon,
            "status": "active",
        }
    ]
    tools_mod._MEM_HIVES_BY_USER[user_id] = [
        {
            "id": hive_id,
            "user_id": user_id,
            "apiary_id": apiary_id,
            "hive_code": hive_code,
            "nickname": f"{apiary_name} Primary",
            "hive_type": "Langstroth",
            "frame_count": 10,
            "status": "active",
            "has_sensors": False,
        }
    ]


def _link_and_verify_channel(
    client: TestClient,
    token: str,
    channel: str,
    address: str,
) -> str:
    req = client.post(
        f"/api/v1/messaging/channels/{channel}/verify/request",
        json={"address": address},
        headers=_headers(token),
    )
    assert req.status_code == 200, req.text
    data = req.json()
    assert "dry_run_code" in data
    code = data["dry_run_code"]
    assert re.fullmatch(r"\d{6}", code)
    conf = client.post(
        f"/api/v1/messaging/channels/{channel}/verify/confirm",
        json={"code": code},
        headers=_headers(token),
    )
    assert conf.status_code == 200, conf.text
    assert conf.json()["verified"] is True
    return code


# ---------------------------------------------------------------------------
# 1. Proactive Outreach & Recipes (R2)
# ---------------------------------------------------------------------------


def test_recipe_presets_crud_and_nl_parsing(monkeypatch) -> None:
    client = _make_client()
    assert client.get("/api/v1/messaging/recipes/presets").status_code == 401

    _install_multi_user_auth(monkeypatch)
    r_presets = client.get("/api/v1/messaging/recipes/presets", headers=_headers("token-user-a"))
    assert r_presets.status_code == 200
    presets = r_presets.json()["presets"]
    slugs = {p["slug"] for p in presets}
    assert slugs == {
        "morning_apiary_brief",
        "high_wind_heat_alert",
        "forage_dearth_watch",
        "due_inspection_reminder",
        "hourly_telemetry_digest",
    }
    assert r_presets.json()["sensors_connected"] is False

    # Install preset recipe
    r_inst = client.post(
        "/api/v1/messaging/recipes",
        json={"preset_slug": "high_wind_heat_alert", "channel_preference": "telegram"},
        headers=_headers("token-user-a"),
    )
    assert r_inst.status_code == 201
    preset_recipe = r_inst.json()["recipe"]
    assert preset_recipe["source"] == "preset"
    assert preset_recipe["trigger_type"] == "weather_threshold"
    assert preset_recipe["channel_preference"] == "telegram"

    # Create natural-language recipe
    r_nl = client.post(
        "/api/v1/messaging/recipes",
        json={"natural_language_rule": "Alert me if wind > 25 km/h"},
        headers=_headers("token-user-a"),
    )
    assert r_nl.status_code == 201
    nl_recipe = r_nl.json()["recipe"]
    assert nl_recipe["source"] == "natural_language"
    assert nl_recipe["trigger_type"] == "weather_threshold"
    assert nl_recipe["condition_json"]["wind_kph_gte"] == 25.0
    assert nl_recipe["enabled"] is True

    # Pause -> Resume -> Delete
    r_pause = client.patch(
        f"/api/v1/messaging/recipes/{nl_recipe['id']}",
        json={"enabled": False},
        headers=_headers("token-user-a"),
    )
    assert r_pause.status_code == 200
    assert r_pause.json()["recipe"]["enabled"] is False

    r_resume = client.patch(
        f"/api/v1/messaging/recipes/{nl_recipe['id']}",
        json={"enabled": True},
        headers=_headers("token-user-a"),
    )
    assert r_resume.status_code == 200
    assert r_resume.json()["recipe"]["enabled"] is True

    r_del = client.delete(
        f"/api/v1/messaging/recipes/{nl_recipe['id']}",
        headers=_headers("token-user-a"),
    )
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    remaining = client.get("/api/v1/messaging/recipes", headers=_headers("token-user-a")).json()["recipes"]
    assert len(remaining) == 1
    assert remaining[0]["id"] == preset_recipe["id"]


@pytest.mark.asyncio
async def test_proactive_outreach_triggers_quiet_hours_cooldown_dedupe_and_wa_fallback(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    monkeypatch.setenv("CRON_SECRET", "poke-cron-secret-99")

    # Unauthenticated / unauthorized cron MUST return 404
    assert client.post("/api/v1/messaging/cron/proactive").status_code == 404
    assert client.post(
        "/api/v1/messaging/cron/proactive",
        headers={"Authorization": "Bearer wrong-secret"},
    ).status_code == 404

    # Link & verify Telegram for User A (no inbound user message precedes outreach!)
    _link_and_verify_channel(client, "token-user-a", "telegram", "987654321")
    _seed_user_ground_truth(
        "user-poke-a",
        apiary_id="ap-a-1",
        apiary_name="Kibwezi Acacia Yard",
        hive_id="hv-a-1",
        hive_code="KIB-101",
    )

    async def _mock_high_wind_weather(lat: float, lon: float) -> Dict[str, Any]:
        return {
            "outsideTemp": 31.2,
            "outsideHumidity": 42,
            "outsideWind": 28.5,
            "outsidePrecipMm": 0.0,
            "todayMin": 20.0,
            "todayMax": 33.0,
            "flightViability": "restricted",
            "conditionText": "Gusty",
        }

    monkeypatch.setattr(wa_mod, "_fetch_open_meteo_current", _mock_high_wind_weather)

    # Create NL wind alert recipe & morning brief recipe
    r_rec = client.post(
        "/api/v1/messaging/recipes",
        json={"natural_language_rule": "Alert me on Telegram if wind > 25 km/h"},
        headers=_headers("token-user-a"),
    )
    assert r_rec.status_code == 201
    wind_recipe_id = r_rec.json()["recipe"]["id"]

    # 1) Proactive run WITHOUT any prior inbound user message dispatches both briefing & wind alert
    r_pro = client.post(
        "/api/v1/messaging/proactive/run",
        json={"force": True, "channel": "telegram"},
        headers=_headers("token-user-a"),
    )
    assert r_pro.status_code == 200
    pro_data = r_pro.json()
    assert pro_data["sensors_connected"] is False
    assert pro_data["dispatched"] >= 1
    assert any(
        res.get("recipe_id") == wind_recipe_id and res.get("status") == "dry_run"
        for res in pro_data["results"]
    )
    assert any(
        "28.5" in (res.get("message") or "") and "sensors_connected: false" in (res.get("message") or "")
        for res in pro_data["results"]
    )

    # Verify outbound messages were logged in ceba_messages with no inbound message preceding them
    msgs_a = client.get("/api/v1/messaging/messages?channel=telegram", headers=_headers("token-user-a")).json()["messages"]
    outbound_proactive = [m for m in msgs_a if m["direction"] == "outbound" and m.get("metadata", {}).get("proactive")]
    assert len(outbound_proactive) >= 1

    # 2) Cooldown & dedupe_key prevent duplicate send on immediate non-forced repeat
    rep_repeat = await rec_mod.run_proactive_outreach_for_user("user-poke-a", force=False)
    assert rep_repeat["dispatched"] == 0
    assert rep_repeat["suppressed"] >= 1
    assert any(r.get("status") == "suppressed_cooldown" for r in rep_repeat["results"])

    # 3) Quiet hours suppression for non-critical scheduled/task recipes
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    for r in rec_mod._MEM_AUTOMATIONS_BY_USER.get("user-poke-a", []):
        r["last_triggered_at"] = None
    client.put(
        "/api/v1/messaging/channels/telegram",
        json={"quiet_hours_start": 22, "quiet_hours_end": 6},
        headers=_headers("token-user-a"),
    )
    # 23:00 UTC falls inside [22, 6)
    rep_qh = await rec_mod.run_proactive_outreach_for_user(
        "user-poke-a",
        force=False,
        now_utc=datetime(2026, 12, 18, 23, 0, tzinfo=timezone.utc),
    )
    assert rep_qh["sensors_connected"] is False
    assert any(r.get("status") == "suppressed_quiet_hours" for r in rep_qh["results"])

    # Clear quiet hours for subsequent cron & inbound/api-message checks
    client.put(
        "/api/v1/messaging/channels/telegram",
        json={"quiet_hours_start": None, "quiet_hours_end": None},
        headers=_headers("token-user-a"),
    )
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    for r in rec_mod._MEM_AUTOMATIONS_BY_USER.get("user-poke-a", []):
        r["last_triggered_at"] = None

    # 4) Cron endpoint with CRON_SECRET triggers daily batch (including schedule_hour <= now_utc.hour)
    # Verify schedule_hour <= now_utc.hour evaluation via batch helper at 10:00 UTC for 07:00 recipe
    sched_res = rec_mod.evaluate_recipe_against_context(
        {"trigger_type": "schedule", "schedule_hour": 7, "action_payload": {"category": "daily_briefing"}},
        await wa_mod._load_user_whatsapp_context("user-poke-a"),
        now_utc=datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc),
    )
    assert sched_res[0] is True
    assert sched_res[1] == "schedule_matched"

    r_cron = client.post(
        "/api/v1/messaging/cron/proactive?force=true",
        headers={"Authorization": "Bearer poke-cron-secret-99"},
    )
    assert r_cron.status_code == 200
    assert r_cron.json()["users_evaluated"] >= 1
    assert r_cron.json()["dispatched"] >= 1
    assert r_cron.json()["sensors_connected"] is False

    # 5) inbound/api-message in BOTH JWT mode and CRON_SECRET mode
    r_wh_rec = client.post(
        "/api/v1/messaging/recipes",
        json={
            "name": "External Swarm Watch",
            "trigger_type": "webhook_event",
            "condition_json": {"event_type": "swarm_prep"},
            "action_type": "send_alert",
            "channel_preference": "telegram",
            "cooldown_minutes": 0,
        },
        headers=_headers("token-user-a"),
    )
    assert r_wh_rec.status_code == 201

    # Unauthenticated inbound/api-message -> 401
    assert client.post("/api/v1/messaging/inbound/api-message", json={"message": "ping"}).status_code == 401
    # CRON_SECRET without user_id -> 400
    assert (
        client.post(
            "/api/v1/messaging/inbound/api-message",
            json={"message": "ping"},
            headers={"Authorization": "Bearer poke-cron-secret-99"},
        ).status_code
        == 400
    )

    # JWT mode
    r_api_jwt = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={"event_type": "swarm_prep", "message": "Queen cells observed on frame 4", "event_id": "evt-jwt-1"},
        headers=_headers("token-user-a"),
    )
    assert r_api_jwt.status_code == 200
    assert r_api_jwt.json()["trigger_source"] == "api_message"
    assert r_api_jwt.json()["dispatched"] >= 1
    assert r_api_jwt.json()["sensors_connected"] is False

    # CRON_SECRET + user_id mode
    r_api_cron = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={
            "user_id": "user-poke-a",
            "event_type": "swarm_prep",
            "message": "Afternoon heat spike near Kibwezi",
            "event_id": "evt-cron-2",
        },
        headers={"Authorization": "Bearer poke-cron-secret-99"},
    )
    assert r_api_cron.status_code == 200
    assert r_api_cron.json()["user_id"] == "user-poke-a"
    assert r_api_cron.json()["dispatched"] >= 1

    # 6) Legacy whatsapp_user_settings fallback when no ceba_channel_bindings row exists
    legacy_uid = "user-legacy-wa"
    wa_mod._MEM_SETTINGS_BY_USER[legacy_uid] = {
        **wa_mod._default_settings(legacy_uid),
        "phone_e164": "+254799112233",
        "phone_verified": True,
        "enabled": True,
        "daily_briefing_enabled": True,
        "daily_briefing_hour": 7,
    }
    assert (legacy_uid, "whatsapp") not in mc_mod._MEM_CHANNEL_BINDINGS
    legacy_rep = await rec_mod.run_proactive_outreach_for_user(
        legacy_uid,
        force=False,
        now_utc=datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc),
    )
    assert legacy_rep["dispatched"] == 1
    assert legacy_rep["results"][0]["channel"] == "whatsapp"
    assert legacy_rep["sensors_connected"] is False


# ---------------------------------------------------------------------------
# 2. Chat-First Agentic Actions & Persistent Memory (R3)
# ---------------------------------------------------------------------------


def test_agentic_tools_via_webhooks_ceba_test_and_tools_execute(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "tg-secret-42")
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "wa-secret-42")

    _link_and_verify_channel(client, "token-user-a", "telegram", "555000111")
    _seed_user_ground_truth(
        "user-poke-a",
        apiary_id="ap-kib",
        apiary_name="Kibwezi Yard",
        hive_id="hv-kib-1",
        hive_code="KIB-001",
    )

    def _post_tg(msg_id: str, text: str):
        return client.post(
            "/api/v1/messaging/webhook/telegram",
            json={"message": {"message_id": msg_id, "chat": {"id": 555000111}, "text": text}},
            headers={"X-Telegram-Bot-Api-Secret-Token": "tg-secret-42"},
        )

    # 1. log_inspection (valid hive via Telegram webhook)
    r_insp = _post_tg("tg-1", "log inspection for KIB-001: healthy, queen seen, 0 varroa")
    assert r_insp.status_code == 200
    proc_insp = r_insp.json()["processed"]
    assert proc_insp["category"] == "agent_action"
    assert proc_insp["sensors_connected"] is False
    assert "KIB-001" in proc_insp["reply"]
    assert len(tools_mod._MEM_INSPECTIONS["user-poke-a"]) == 1
    assert tools_mod._MEM_INSPECTIONS["user-poke-a"][0]["varroa_mite_count"] == 0

    # 2. log_inspection (unknown hive -> clean rejected, NOT crash/500)
    r_bad_insp = client.post(
        "/api/v1/messaging/tools/execute",
        json={"tool_name": "log_inspection", "arguments": {"hive_code": "MISSING-999", "health_status": "healthy"}},
        headers=_headers("token-user-a"),
    )
    assert r_bad_insp.status_code == 400
    assert r_bad_insp.json()["status"] == "rejected"
    assert r_bad_insp.json()["sensors_connected"] is False

    # 3. add_note via ceba-test
    r_note = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "add note for Kibwezi Yard: shade nets installed"},
        headers=_headers("token-user-a"),
    )
    assert r_note.status_code == 200
    assert r_note.json()["action"]["tool_name"] == "add_note"
    assert r_note.json()["action"]["status"] == "executed"
    assert len(tools_mod._MEM_NOTES["user-poke-a"]) == 1

    # 4. create_task (with omitted due_date -> defaults to today UTC) + complete_task
    r_task_default = client.post(
        "/api/v1/messaging/tools/execute",
        json={"tool_name": "create_task", "arguments": {"title": "Check water trough"}},
        headers=_headers("token-user-a"),
    )
    assert r_task_default.status_code == 200
    today_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    assert r_task_default.json()["result"]["due_date"] == today_utc

    r_task_chat = _post_tg("tg-2", "remind me tomorrow to feed KIB-001")
    assert r_task_chat.status_code == 200
    assert r_task_chat.json()["processed"]["category"] == "agent_action"
    tomorrow_utc = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    assert any(t["due_date"] == tomorrow_utc for t in tools_mod._MEM_TASKS["user-poke-a"])

    r_complete = _post_tg("tg-3", "complete task Check water trough")
    assert r_complete.status_code == 200
    completed = [t for t in tools_mod._MEM_TASKS["user-poke-a"] if t["title"] == "Check water trough"]
    assert completed[0]["is_completed"] is True
    assert completed[0]["status"] == "completed"

    # 5. update_preferences via inbound turn
    r_pref = _post_tg("tg-4", "switch language to swahili")
    assert r_pref.status_code == 200
    assert mc_mod._MEM_CHANNEL_BINDINGS[("user-poke-a", "telegram")]["preferred_language"] == "sw"

    # Reset language to auto for clear English assertions
    client.put("/api/v1/messaging/channels/telegram", json={"preferred_language": "en"}, headers=_headers("token-user-a"))

    # 6. manage_recipe via inbound turn
    r_rec_create = _post_tg("tg-5", "create recipe: alert me if wind > 28 km/h")
    assert r_rec_create.status_code == 200
    assert len(rec_mod._MEM_AUTOMATIONS_BY_USER["user-poke-a"]) == 1
    r_rec_pause = _post_tg("tg-6", "pause recipe: alert me if wind > 28 km/h")
    assert r_rec_pause.status_code == 200
    assert rec_mod._MEM_AUTOMATIONS_BY_USER["user-poke-a"][0]["enabled"] is False

    # 7. manage_memory including category clamping
    r_mem_clamp = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "manage_memory",
            "arguments": {"action": "save", "content": "Always smoke gently", "category": "nonexistent_cat"},
        },
        headers=_headers("token-user-a"),
    )
    assert r_mem_clamp.status_code == 200
    assert r_mem_clamp.json()["result"]["category"] == "general"

    # Audit trail recorded all actions
    r_logs = client.get("/api/v1/messaging/actions", headers=_headers("token-user-a"))
    assert r_logs.status_code == 200
    assert r_logs.json()["count"] >= 7
    assert r_logs.json()["sensors_connected"] is False


def test_cross_turn_persistent_memory_prompt_injection_and_cache_bypass(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _link_and_verify_channel(client, "token-user-a", "telegram", "11223344")
    _link_and_verify_channel(client, "token-user-b", "telegram", "99887766")

    captured_calls: List[Dict[str, Any]] = []

    async def _fake_beegpt(body: Dict[str, Any], **kwargs):
        captured_calls.append(body)
        mems = (body.get("telemetryContext") or {}).get("memories") or []
        return f"Grounded reply (memories={len(mems)}).", "gemini:test"

    monkeypatch.setattr(wa_mod, "generate_beegpt_completion", _fake_beegpt)
    monkeypatch.setattr(mc_mod, "generate_beegpt_completion", _fake_beegpt)

    # Turn 1 (User A): Save memory via conversational turn
    r_t1 = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "Remember that my Kibwezi-Lot-77B yard uses 10-frame Langstroth hives"},
        headers=_headers("token-user-a"),
    )
    assert r_t1.status_code == 200
    assert r_t1.json()["action"]["tool_name"] == "manage_memory"
    assert len(mem_mod._MEM_MEMORIES_BY_USER["user-poke-a"]) == 1

    # Turn 2 (User A): Regular Q&A turn receives User A's memory in telemetryContext["memories"]
    r_t2_a = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "How many frames should I check in my Kibwezi-Lot-77B yard?"},
        headers=_headers("token-user-a"),
    )
    assert r_t2_a.status_code == 200
    assert r_t2_a.json()["memories_used"] == 1
    ctx_a = captured_calls[-1]["telemetryContext"]
    assert any("Kibwezi-Lot-77B" in m["content"] for m in ctx_a["memories"])

    # Verify build_beegpt_system_prompt renders Persistent User Memories and _has_private_or_live_context bypasses cache
    compact_a = beegpt_mod.compact_telemetry_context(ctx_a)
    assert beegpt_mod._has_private_or_live_context(compact_a) is True
    sys_prompt_a = beegpt_mod.build_beegpt_system_prompt(
        compact_a,
        prompt_variant="whatsapp_concise",
        user_query="How many frames should I check?",
    )
    assert "Persistent User Memories" in sys_prompt_a
    assert "Kibwezi-Lot-77B" in sys_prompt_a

    # Guest session with same memory payload MUST NOT expose memories in prompt, and _has_private_or_live_context catches memories
    guest_ctx = beegpt_mod.compact_telemetry_context({"user": {"isGuest": True}, "memories": ctx_a["memories"]})
    assert beegpt_mod._has_private_or_live_context(guest_ctx) is True
    guest_prompt = beegpt_mod.build_beegpt_system_prompt(guest_ctx, user_query="Hello")
    assert "Persistent User Memories" not in guest_prompt
    assert "Kibwezi-Lot-77B" not in guest_prompt

    # User B Turn 2: strictly isolated from User A's memories
    r_t2_b = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "How many frames should I check in my Kibwezi yard?"},
        headers=_headers("token-user-b"),
    )
    assert r_t2_b.status_code == 200
    assert r_t2_b.json()["memories_used"] == 0
    assert captured_calls[-1]["telemetryContext"]["memories"] == []


def test_ceba_chat_disabled_blocks_agentic_and_qa_turns_but_allows_commands(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "wa-secret-disabled")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "tg-secret-disabled")

    _link_and_verify_channel(client, "token-user-a", "whatsapp", "+254711223344")
    _link_and_verify_channel(client, "token-user-a", "telegram", "44556677")

    # Disable ceba_chat_enabled on both channels
    client.put("/api/v1/messaging/channels/whatsapp", json={"ceba_chat_enabled": False}, headers=_headers("token-user-a"))
    client.put("/api/v1/messaging/channels/telegram", json={"ceba_chat_enabled": False}, headers=_headers("token-user-a"))

    def _post_wa(msg_id: str, text: str):
        payload = {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {"id": msg_id, "from": "254711223344", "type": "text", "text": {"body": text}}
                                ]
                            }
                        }
                    ]
                }
            ]
        }
        raw = json.dumps(payload).encode("utf-8")
        return client.post(
            "/api/v1/whatsapp/webhook",
            content=raw,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": _meta_sig("wa-secret-disabled", raw)},
        )

    # Agentic command MUST be blocked on WhatsApp AND Telegram when ceba_chat_enabled=False
    r_wa_act = _post_wa("wamid-dis-1", "create task: Feed bees")
    assert r_wa_act.status_code == 200
    assert r_wa_act.json()["processed"][0]["category"] == "system"
    assert "disabled" in r_wa_act.json()["processed"][0]["reply"].lower()
    assert tools_mod._MEM_TASKS.get("user-poke-a", []) == []

    r_tg_act = client.post(
        "/api/v1/messaging/webhook/telegram",
        json={"message": {"message_id": "tg-dis-1", "chat": {"id": 44556677}, "text": "remember that I use KTBH"}},
        headers={"X-Telegram-Bot-Api-Secret-Token": "tg-secret-disabled"},
    )
    assert r_tg_act.status_code == 200
    assert r_tg_act.json()["processed"]["category"] == "system"
    assert "disabled" in r_tg_act.json()["processed"]["reply"].lower()
    assert mem_mod._MEM_MEMORIES_BY_USER.get("user-poke-a", []) == []

    # Q&A MUST also be blocked
    r_tg_qa = client.post(
        "/api/v1/messaging/webhook/telegram",
        json={"message": {"message_id": "tg-dis-2", "chat": {"id": 44556677}, "text": "How do I prevent swarming?"}},
        headers={"X-Telegram-Bot-Api-Secret-Token": "tg-secret-disabled"},
    )
    assert r_tg_qa.status_code == 200
    assert r_tg_qa.json()["processed"]["category"] == "system"

    # System/briefing/verdict commands MUST continue working
    assert _post_wa("wamid-dis-brief", "BRIEF").json()["processed"][0]["category"] == "daily_briefing"
    assert _post_wa("wamid-dis-verdict", "1").json()["processed"][0]["category"] == "hive_alert"
    assert _post_wa("wamid-dis-stop", "STOP").json()["processed"][0]["category"] == "system"
    assert _post_wa("wamid-dis-start", "START").json()["processed"][0]["category"] == "system"


# ---------------------------------------------------------------------------
# 3. Strict Grounding & Zero Sensor Fabrication (R3)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_strict_grounding_and_zero_sensor_fabrication(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _link_and_verify_channel(client, "token-user-a", "telegram", "10101010")
    _link_and_verify_channel(client, "token-user-b", "telegram", "20202020")

    _seed_user_ground_truth(
        "user-poke-a",
        apiary_id="ap-a",
        apiary_name="Kibwezi Dryland",
        hive_id="hv-a",
        hive_code="KIB-A01",
    )
    _seed_user_ground_truth(
        "user-poke-b",
        apiary_id="ap-b",
        apiary_name="Meru Highland",
        hive_id="hv-b",
        hive_code="MER-B99",
    )

    async def _fake_wx(lat: float, lon: float) -> Dict[str, Any]:
        return {
            "outsideTemp": 24.0,
            "outsideHumidity": 55,
            "outsideWind": 10.0,
            "outsidePrecipMm": 0.0,
            "todayMin": 18.0,
            "todayMax": 27.0,
            "flightViability": "optimal",
            "conditionText": "Clear",
        }

    monkeypatch.setattr(wa_mod, "_fetch_open_meteo_current", _fake_wx)

    ctx_a = await wa_mod._load_user_whatsapp_context("user-poke-a")
    ctx_b = await wa_mod._load_user_whatsapp_context("user-poke-b")

    assert ctx_a["sensors_connected"] is False
    assert ctx_b["sensors_connected"] is False
    assert ctx_a["syncedDevices"] == []
    assert ctx_a["apiaries"][0]["name"] == "Kibwezi Dryland"
    assert ctx_b["apiaries"][0]["name"] == "Meru Highland"
    for h in ctx_a["hives"]:
        assert h["has_sensors"] is False
        assert h["latest_temp"] is None
        assert h["latest_humidity"] is None
        assert h["latest_weight"] is None

    # CEBA reply for User A must never leak User B's apiary or hives, and keeps sensors_connected=False
    r_a = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "Summarize my hives"},
        headers=_headers("token-user-a"),
    )
    assert r_a.status_code == 200
    body_a = r_a.json()
    assert body_a["sensors_connected"] is False
    assert "KIB-A01" in body_a["reply"]
    assert "MER-B99" not in body_a["reply"]
    assert "Meru Highland" not in body_a["reply"]

    # Sensor query honestly reports zero paired IoT devices and fabricates no telemetry
    r_a_sens = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "telegram", "prompt": "Summarize my sensor readings"},
        headers=_headers("token-user-a"),
    )
    assert r_a_sens.status_code == 200
    assert r_a_sens.json()["sensors_connected"] is False
    assert "no paired apisense or iot sensor devices" in r_a_sens.json()["reply"].lower()

    # Missing weather/datapoint ground truth must NOT fabricate metrics during recipe evaluation
    matched, reason, _ = rec_mod.evaluate_recipe_against_context(
        {"trigger_type": "weather_threshold", "condition_json": {"wind_kph_gte": 20}},
        {"weatherByApiary": {}, "hourlySummary": {}},
    )
    assert matched is False
    assert reason == "missing_ground_truth"


# ---------------------------------------------------------------------------
# 4. Multi-Channel Webhooks, Delivery, Conflicts, Formatting & Rate Limits (R4)
# ---------------------------------------------------------------------------


def test_multichannel_linking_conflicts_live_otp_hiding_and_formatting(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    # Link & verify all 4 channels for User A in dry_run mode
    _link_and_verify_channel(client, "token-user-a", "whatsapp", "+254712000111")
    _link_and_verify_channel(client, "token-user-a", "sms", "0712000222")
    _link_and_verify_channel(client, "token-user-a", "telegram", "@amina_beekeeper")
    _link_and_verify_channel(client, "token-user-a", "imessage", "amina@beeyield.com")

    # 409 Conflict when User B attempts to link OR verify an address owned by User A
    for ch, addr in (
        ("whatsapp", "+254712000111"),
        ("sms", "+254712000222"),
        ("telegram", "@amina_beekeeper"),
        ("imessage", "amina@beeyield.com"),
    ):
        r_put = client.put(
            f"/api/v1/messaging/channels/{ch}",
            json={"address": addr},
            headers=_headers("token-user-b"),
        )
        assert r_put.status_code == 409
        r_ver = client.post(
            f"/api/v1/messaging/channels/{ch}/verify/request",
            json={"address": addr},
            headers=_headers("token-user-b"),
        )
        assert r_ver.status_code == 409

    # Channel formatting limits
    long_md = "### Summary\n**Bold** text.\n\n" + ("word " * 1200)
    sms_chunks = mc_mod.format_for_channel("sms", long_md)
    assert len(sms_chunks) >= 2
    assert all(len(c) <= 1500 for c in sms_chunks)
    assert "**" not in sms_chunks[0] and "###" not in sms_chunks[0]

    tg_chunks = mc_mod.format_for_channel("telegram", long_md)
    assert all(len(c) <= 4000 for c in tg_chunks)

    im_chunks = mc_mod.format_for_channel("imessage", long_md)
    assert all(len(c) <= 3500 for c in im_chunks)

    # Live provider mode MUST NEVER expose dry_run_code
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "tg-live-bot-token")

    async def _fake_send(channel: str, address: str, body: str, client=None):
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "channel": channel,
            "address": address,
            "provider": "telegram_bot",
            "status": "sent",
            "provider_message_id": "tg-msg-1",
        }

    monkeypatch.setattr(mc_mod, "send_channel_message", _fake_send)
    r_live = client.post(
        "/api/v1/messaging/channels/telegram/verify/request",
        json={"address": "777888999"},
        headers=_headers("token-user-b"),
    )
    assert r_live.status_code == 200
    assert "dry_run_code" not in r_live.json()
    assert r_live.json()["provider"] == "telegram_bot"


def test_fail_closed_webhooks_sms_telegram_imessage_and_unified_messages(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    _link_and_verify_channel(client, "token-user-a", "sms", "+254712333444")
    _link_and_verify_channel(client, "token-user-a", "telegram", "333444555")
    _link_and_verify_channel(client, "token-user-a", "imessage", "+14155550199")

    # 1. Fail-closed BEFORE secrets are configured -> all must return 401
    assert client.post("/api/v1/messaging/webhook/sms", data={"From": "+254712333444", "Body": "BRIEF"}).status_code == 401
    assert client.post("/api/v1/messaging/webhook/telegram", json={"message": {"chat": {"id": 333444555}, "text": "BRIEF"}}).status_code == 401
    assert client.post("/api/v1/messaging/webhook/imessage", json={"from": "+14155550199", "text": "BRIEF"}).status_code == 401

    # 2. Configure secrets and verify bad vs valid headers
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "tw-sms-secret")
    monkeypatch.setenv("AFRICASTALKING_WEBHOOK_SECRET", "at-sms-secret")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "tg-hook-secret")
    monkeypatch.setenv("IMESSAGE_WEBHOOK_SECRET", "im-hook-secret")

    # SMS bad signatures -> 401
    assert (
        client.post(
            "/api/v1/messaging/webhook/sms",
            data={"From": "+254712333444", "Body": "BRIEF"},
            headers={"X-Twilio-Signature": "bad"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/messaging/webhook/sms",
            json={"from": "+254712333444", "text": "BRIEF"},
            headers={"X-AT-Webhook-Secret": "wrong"},
        ).status_code
        == 401
    )

    # SMS valid Twilio signature -> 200 XML
    tw_params = {"From": "+254712333444", "Body": "BRIEF", "MessageSid": "SM-SMS-1"}
    tw_url = "http://testserver/api/v1/messaging/webhook/sms"
    r_sms_tw = client.post(
        "/api/v1/messaging/webhook/sms",
        data=tw_params,
        headers={"X-Twilio-Signature": _twilio_sig("tw-sms-secret", tw_url, tw_params)},
    )
    assert r_sms_tw.status_code == 200
    assert "<Response></Response>" in r_sms_tw.text

    # SMS valid Africa's Talking secret -> 200 JSON
    r_sms_at = client.post(
        "/api/v1/messaging/webhook/sms",
        json={"from": "+254712333444", "text": "STATUS", "id": "AT-SMS-1"},
        headers={"X-AT-Webhook-Secret": "at-sms-secret"},
    )
    assert r_sms_at.status_code == 200
    assert r_sms_at.json()["processed"]["channel"] == "sms"

    # Telegram bad vs valid secret
    assert (
        client.post(
            "/api/v1/messaging/webhook/telegram",
            json={"message": {"chat": {"id": 333444555}, "text": "BRIEF", "message_id": "tg-bad"}},
            headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
        ).status_code
        == 401
    )
    r_tg_ok = client.post(
        "/api/v1/messaging/webhook/telegram",
        json={"message": {"chat": {"id": 333444555}, "text": "BRIEF", "message_id": "tg-ok-1"}},
        headers={"X-Telegram-Bot-Api-Secret-Token": "tg-hook-secret"},
    )
    assert r_tg_ok.status_code == 200
    assert r_tg_ok.json()["processed"]["channel"] == "telegram"
    assert r_tg_ok.json()["processed"]["sensors_connected"] is False

    # iMessage bad vs valid HMAC-SHA256 and X-Relay-Secret
    im_raw = json.dumps({"from": "+14155550199", "text": "BRIEF", "id": "im-1"}).encode("utf-8")
    assert (
        client.post(
            "/api/v1/messaging/webhook/imessage",
            content=im_raw,
            headers={"Content-Type": "application/json", "X-iMessage-Signature": "sha256=deadbeef"},
        ).status_code
        == 401
    )
    im_sig = "sha256=" + hmac.new(b"im-hook-secret", im_raw, hashlib.sha256).hexdigest()
    r_im_hmac = client.post(
        "/api/v1/messaging/webhook/imessage",
        content=im_raw,
        headers={"Content-Type": "application/json", "X-iMessage-Signature": im_sig},
    )
    assert r_im_hmac.status_code == 200
    assert r_im_hmac.json()["processed"]["channel"] == "imessage"

    r_im_relay = client.post(
        "/api/v1/messaging/webhook/imessage",
        json={"from": "+14155550199", "text": "STATUS", "id": "im-2"},
        headers={"X-Relay-Secret": "im-hook-secret"},
    )
    assert r_im_relay.status_code == 200
    assert r_im_relay.json()["processed"]["channel"] == "imessage"

    # Unified /api/v1/messaging/messages lists across all channels and supports ?channel= filter
    r_all = client.get("/api/v1/messaging/messages?limit=50", headers=_headers("token-user-a"))
    assert r_all.status_code == 200
    all_channels = {m["channel"] for m in r_all.json()["messages"]}
    assert {"sms", "telegram", "imessage"}.issubset(all_channels)

    r_only_im = client.get("/api/v1/messaging/messages?channel=imessage", headers=_headers("token-user-a"))
    assert r_only_im.status_code == 200
    assert all(m["channel"] == "imessage" for m in r_only_im.json()["messages"])


def test_rate_limiting_429_on_sensitive_messaging_endpoints(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _link_and_verify_channel(client, "token-user-a", "sms", "+254712444555")

    # /proactive/run limit is 15 per 900s
    for _ in range(15):
        r = client.post("/api/v1/messaging/proactive/run", json={"dry_run_preview": True}, headers=_headers("token-user-a"))
        assert r.status_code == 200
    r_429 = client.post("/api/v1/messaging/proactive/run", json={"dry_run_preview": True}, headers=_headers("token-user-a"))
    assert r_429.status_code == 429

    # /channels/{ch}/verify/request limit is 5 per 900s (on telegram for user-a)
    for idx in range(5):
        r = client.post(
            "/api/v1/messaging/channels/telegram/verify/request",
            json={"address": f"90000{idx}"},
            headers=_headers("token-user-a"),
        )
        assert r.status_code == 200
    assert (
        client.post(
            "/api/v1/messaging/channels/telegram/verify/request",
            json={"address": "900009"},
            headers=_headers("token-user-a"),
        ).status_code
        == 429
    )


# ---------------------------------------------------------------------------
# 5. Per-User Isolation, Auth Enforcement & SQL RLS Verification (R4)
# ---------------------------------------------------------------------------


def test_http_auth_401_and_cross_user_isolation(monkeypatch) -> None:
    client = _make_client()

    # All protected endpoints must return 401 without JWT
    unauth_checks = [
        ("GET", "/api/v1/messaging/channels", None),
        ("PUT", "/api/v1/messaging/channels/sms", {"address": "+254712345678"}),
        ("POST", "/api/v1/messaging/channels/sms/verify/request", {"address": "+254712345678"}),
        ("POST", "/api/v1/messaging/channels/sms/verify/confirm", {"code": "123456"}),
        ("POST", "/api/v1/messaging/send", {"channel": "sms"}),
        ("POST", "/api/v1/messaging/ceba-test", {"prompt": "Hello"}),
        ("GET", "/api/v1/messaging/messages", None),
        ("GET", "/api/v1/messaging/recipes/presets", None),
        ("GET", "/api/v1/messaging/recipes", None),
        ("POST", "/api/v1/messaging/recipes", {"preset_slug": "morning_apiary_brief"}),
        ("PATCH", "/api/v1/messaging/recipes/rec-1", {"enabled": False}),
        ("DELETE", "/api/v1/messaging/recipes/rec-1", None),
        ("GET", "/api/v1/messaging/memories", None),
        ("POST", "/api/v1/messaging/memories", {"content": "test"}),
        ("DELETE", "/api/v1/messaging/memories/mem-1", None),
        ("GET", "/api/v1/messaging/actions", None),
        ("POST", "/api/v1/messaging/tools/execute", {"tool_name": "add_note", "arguments": {"content": "x"}}),
        ("POST", "/api/v1/messaging/proactive/run", {}),
        ("POST", "/api/v1/messaging/inbound/api-message", {"message": "x"}),
    ]
    for method, path, payload in unauth_checks:
        resp = client.request(method, path, json=payload) if payload is not None else client.request(method, path)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code} instead of 401"

    _install_multi_user_auth(monkeypatch)
    _link_and_verify_channel(client, "token-user-a", "telegram", "123123123")
    client.post("/api/v1/messaging/send", json={"channel": "telegram", "message": "User A secret"}, headers=_headers("token-user-a"))

    rec_a = client.post(
        "/api/v1/messaging/recipes",
        json={"preset_slug": "morning_apiary_brief"},
        headers=_headers("token-user-a"),
    ).json()["recipe"]
    mem_a = client.post(
        "/api/v1/messaging/memories",
        json={"content": "User A private Kibwezi fact", "category": "apiary_fact"},
        headers=_headers("token-user-a"),
    ).json()["memory"]
    client.post(
        "/api/v1/messaging/tools/execute",
        json={"tool_name": "add_note", "arguments": {"content": "User A private note"}},
        headers=_headers("token-user-a"),
    )

    # User B sees empty lists and gets 404 on User A's resource IDs
    assert client.get("/api/v1/messaging/recipes", headers=_headers("token-user-b")).json()["recipes"] == []
    assert client.patch(f"/api/v1/messaging/recipes/{rec_a['id']}", json={"enabled": False}, headers=_headers("token-user-b")).status_code == 404
    assert client.delete(f"/api/v1/messaging/recipes/{rec_a['id']}", headers=_headers("token-user-b")).status_code == 404

    assert client.get("/api/v1/messaging/memories", headers=_headers("token-user-b")).json()["memories"] == []
    assert client.delete(f"/api/v1/messaging/memories/{mem_a['id']}", headers=_headers("token-user-b")).status_code == 404

    assert client.get("/api/v1/messaging/messages", headers=_headers("token-user-b")).json()["messages"] == []
    assert client.get("/api/v1/messaging/actions", headers=_headers("token-user-b")).json()["actions"] == []

    channels_b = client.get("/api/v1/messaging/channels", headers=_headers("token-user-b")).json()["channels"]
    assert all(c["address"] is None for c in channels_b)


def test_sql_migration_enforces_strict_rls_and_zero_public_using_true() -> None:
    assert MIGRATION_PATH.exists(), f"Missing migration: {MIGRATION_PATH}"
    sql = MIGRATION_PATH.read_text(encoding="utf-8")

    expected_tables = (
        "ceba_channel_bindings",
        "ceba_messages",
        "ceba_automations",
        "ceba_memories",
        "ceba_proactive_runs",
        "ceba_action_logs",
    )

    for tbl in expected_tables:
        assert re.search(rf"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.{tbl}\b", sql, re.IGNORECASE), tbl
        assert re.search(rf"ALTER\s+TABLE\s+public\.{tbl}\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\s*;", sql, re.IGNORECASE), tbl
        assert re.search(rf"ALTER\s+TABLE\s+public\.{tbl}\s+FORCE\s+ROW\s+LEVEL\s+SECURITY\s*;", sql, re.IGNORECASE), tbl
        assert re.search(rf"REVOKE\s+ALL\s+ON\s+public\.{tbl}\s+FROM\s+PUBLIC\s*,\s*anon\s*;", sql, re.IGNORECASE), tbl

        owner_pat = re.compile(
            rf'CREATE\s+POLICY\s+"{tbl}_owner_only"\s+ON\s+public\.{tbl}\s+FOR\s+ALL\s+TO\s+authenticated\s+'
            rf"USING\s*\(\s*\(\s*SELECT\s+auth\.uid\(\)\s*\)\s*=\s*user_id\s*\)\s+"
            rf"WITH\s+CHECK\s*\(\s*\(\s*SELECT\s+auth\.uid\(\)\s*\)\s*=\s*user_id\s*\)\s*;",
            re.IGNORECASE,
        )
        assert owner_pat.search(sql), f"Missing strict InitPlan owner_only RLS policy on {tbl}"

        svc_pat = re.compile(
            rf'CREATE\s+POLICY\s+"{tbl}_service_role"\s+ON\s+public\.{tbl}\s+FOR\s+ALL\s+TO\s+service_role\s+',
            re.IGNORECASE,
        )
        assert svc_pat.search(sql), f"Missing service_role policy on {tbl}"

    # Verify zero USING (true) or WITH CHECK (true) policies target anon, authenticated, or public
    for policy_match in re.finditer(r"CREATE\s+POLICY\s+[^;]+;", sql, re.IGNORECASE | re.DOTALL):
        stmt = policy_match.group(0)
        if re.search(r"\bUSING\s*\(\s*true\s*\)", stmt, re.IGNORECASE) or re.search(
            r"\bWITH\s+CHECK\s*\(\s*true\s*\)", stmt, re.IGNORECASE
        ):
            assert re.search(r"\bTO\s+service_role\b", stmt, re.IGNORECASE), (
                f"Overly permissive policy not restricted to service_role:\n{stmt}"
            )
            assert not re.search(r"\bTO\s+(?:anon|authenticated|public)\b", stmt, re.IGNORECASE), (
                f"Forbidden USING (true) on anon/authenticated/public:\n{stmt}"
            )


# ---------------------------------------------------------------------------
# 6. Research & Architecture Doc Verification (R1)
# ---------------------------------------------------------------------------


def test_poke_ceba_architecture_doc_grounded_and_complete() -> None:
    assert ARCH_DOC_PATH.exists(), f"Missing architecture research doc: {ARCH_DOC_PATH}"
    doc = ARCH_DOC_PATH.read_text(encoding="utf-8")

    for required_url in (
        "https://poke.com",
        "https://poke.com/kitchen",
        "https://poke.com/api/v1/inbound/api-message",
        "https://pokerecipebook.com",
    ):
        assert required_url in doc, f"Missing verified Poke.com citation: {required_url}"

    for pattern_kw in (
        "Multi-Channel",
        "Proactive Outreach",
        "Automations & Recipes",
        "Agentic Tool",
        "Persistent Cross-Session Memory",
        "sensors_connected: false",
    ):
        assert pattern_kw.lower() in doc.lower(), f"Architecture doc missing pattern/invariant: {pattern_kw}"


# ---------------------------------------------------------------------------
# 7. Gate 2 Regression Guards (Hardening & Ownership Edge Cases)
# ---------------------------------------------------------------------------


def test_skip_channel_sync_never_leaks_and_legacy_whatsapp_409_conflict(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    # 1. Linking via /api/v1/messaging/channels/whatsapp must never persist or expose _skip_channel_sync
    _link_and_verify_channel(client, "token-user-a", "whatsapp", "+254712555666")
    assert "_skip_channel_sync" not in wa_mod._MEM_SETTINGS_BY_USER["user-poke-a"]

    r_wa_get = client.get("/api/v1/whatsapp/settings", headers=_headers("token-user-a"))
    assert r_wa_get.status_code == 200
    assert "_skip_channel_sync" not in r_wa_get.json()["settings"]

    # 2. Legacy WhatsApp endpoints MUST return 409 Conflict when User B attempts to claim User A's phone
    r_leg_put = client.put(
        "/api/v1/whatsapp/settings",
        json={"phone_e164": "+254712555666"},
        headers=_headers("token-user-b"),
    )
    assert r_leg_put.status_code == 409

    r_leg_ver = client.post(
        "/api/v1/whatsapp/verify/request",
        json={"phone_e164": "+254712555666"},
        headers=_headers("token-user-b"),
    )
    assert r_leg_ver.status_code == 409


def test_cross_user_hive_and_apiary_id_ownership_bypass_rejected(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    _seed_user_ground_truth(
        "user-poke-a",
        apiary_id="ap-owner-a",
        apiary_name="User A Secret Apiary",
        hive_id="hv-owner-a",
        hive_code="OWNER-A1",
    )
    _seed_user_ground_truth(
        "user-poke-b",
        apiary_id="ap-owner-b",
        apiary_name="User B Apiary",
        hive_id="hv-owner-b",
        hive_code="OWNER-B1",
    )

    # User B passing User A's hive_id / apiary_id MUST be rejected (400 / status="rejected")
    r_insp = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "log_inspection",
            "arguments": {"hive_id": "hv-owner-a", "health_status": "healthy"},
        },
        headers=_headers("token-user-b"),
    )
    assert r_insp.status_code == 400
    assert r_insp.json()["status"] == "rejected"
    assert tools_mod._MEM_INSPECTIONS.get("user-poke-b", []) == []

    r_note = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "add_note",
            "arguments": {"apiary_id": "ap-owner-a", "content": "Cross-tenant note attempt"},
        },
        headers=_headers("token-user-b"),
    )
    assert r_note.status_code == 400
    assert r_note.json()["status"] == "rejected"
    assert tools_mod._MEM_NOTES.get("user-poke-b", []) == []

    r_task_apiary = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "create_task",
            "arguments": {"apiary_id": "ap-owner-a", "title": "Cross-tenant task apiary"},
        },
        headers=_headers("token-user-b"),
    )
    assert r_task_apiary.status_code == 400
    assert r_task_apiary.json()["status"] == "rejected"

    r_task_hive = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "create_task",
            "arguments": {"hive_id": "hv-owner-a", "title": "Cross-tenant task hive"},
        },
        headers=_headers("token-user-b"),
    )
    assert r_task_hive.status_code == 400
    assert r_task_hive.json()["status"] == "rejected"
    assert tools_mod._MEM_TASKS.get("user-poke-b", []) == []


@pytest.mark.asyncio
async def test_recipe_malformed_inputs_400_and_batch_isolates_per_user_errors(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)

    # Malformed condition_json / cooldown_minutes on POST -> 400 (never 500)
    r_bad_cond = client.post(
        "/api/v1/messaging/recipes",
        json={"name": "Bad Cond", "trigger_type": "schedule", "condition_json": "not-a-dict"},
        headers=_headers("token-user-a"),
    )
    assert r_bad_cond.status_code == 400

    r_bad_cd = client.post(
        "/api/v1/messaging/recipes",
        json={"name": "Bad Cooldown", "trigger_type": "schedule", "cooldown_minutes": "abc"},
        headers=_headers("token-user-a"),
    )
    assert r_bad_cd.status_code == 400

    # Valid recipe -> malformed PATCH -> 400 (never 500)
    r_ok = client.post(
        "/api/v1/messaging/recipes",
        json={"preset_slug": "morning_apiary_brief"},
        headers=_headers("token-user-a"),
    )
    assert r_ok.status_code == 201
    rid = r_ok.json()["recipe"]["id"]

    assert (
        client.patch(
            f"/api/v1/messaging/recipes/{rid}",
            json={"condition_json": ["bad"]},
            headers=_headers("token-user-a"),
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/messaging/recipes/{rid}",
            json={"cooldown_minutes": "not-an-int"},
            headers=_headers("token-user-a"),
        ).status_code
        == 400
    )

    # run_proactive_outreach_batch isolates per-user failures without crashing the batch
    _link_and_verify_channel(client, "token-user-a", "telegram", "111000111")
    _link_and_verify_channel(client, "token-user-b", "telegram", "222000222")

    orig_run = rec_mod.run_proactive_outreach_for_user

    async def _flaky_for_user(uid: str, **kwargs):
        if uid == "user-poke-a":
            raise RuntimeError("Simulated per-user DB failure")
        return await orig_run(uid, **kwargs)

    monkeypatch.setattr(rec_mod, "run_proactive_outreach_for_user", _flaky_for_user)
    batch_rep = await rec_mod.run_proactive_outreach_batch(force=True)
    assert batch_rep["ok"] is True
    assert batch_rep["users_evaluated"] == 2
    assert batch_rep["dispatched"] >= 1
    by_uid = {u["user_id"]: u for u in batch_rep["users"]}
    assert by_uid["user-poke-a"]["status"] == "failed"
    assert by_uid["user-poke-b"]["dispatched"] >= 1


def test_secret_memory_persistence_blocked_and_webhook_and_validation_edge_cases(monkeypatch) -> None:
    client = _make_client()
    _install_multi_user_auth(monkeypatch)
    _link_and_verify_channel(client, "token-user-a", "imessage", "+14155550999")

    secret_phrase = "Remember that my api_key: sk-ant-1234567890abcdef"

    # 1a. Secret via messaging ceba-test MUST be rejected and NOT stored
    r_chat_sec = client.post(
        "/api/v1/messaging/ceba-test",
        json={"channel": "imessage", "prompt": secret_phrase},
        headers=_headers("token-user-a"),
    )
    assert r_chat_sec.status_code == 200
    assert r_chat_sec.json()["action"]["status"] == "rejected"
    assert mem_mod._MEM_MEMORIES_BY_USER.get("user-poke-a", []) == []

    # 1b. Secret via tools/execute manage_memory MUST be rejected (400) and NOT stored
    r_tool_sec = client.post(
        "/api/v1/messaging/tools/execute",
        json={
            "tool_name": "manage_memory",
            "arguments": {"action": "save", "content": "api_key: sk-ant-1234567890abcdef"},
        },
        headers=_headers("token-user-a"),
    )
    assert r_tool_sec.status_code == 400
    assert r_tool_sec.json()["status"] == "rejected"
    assert mem_mod._MEM_MEMORIES_BY_USER.get("user-poke-a", []) == []

    # 1c. Secret via POST /api/v1/messaging/memories MUST be rejected (400) and NOT stored
    r_mem_sec = client.post(
        "/api/v1/messaging/memories",
        json={"content": "My token is sk-ant-1234567890abcdef", "category": "general"},
        headers=_headers("token-user-a"),
    )
    assert r_mem_sec.status_code == 400
    assert mem_mod._MEM_MEMORIES_BY_USER.get("user-poke-a", []) == []

    # 2. Malformed confidence and daily_briefing_hour return 400 (never 500)
    r_bad_conf = client.post(
        "/api/v1/messaging/memories",
        json={"content": "Kibwezi soil is sandy loam", "confidence": "high"},
        headers=_headers("token-user-a"),
    )
    assert r_bad_conf.status_code == 400

    r_bad_hr = client.post(
        "/api/v1/messaging/tools/execute",
        json={"tool_name": "update_preferences", "arguments": {"daily_briefing_hour": "seven"}},
        headers=_headers("token-user-a"),
    )
    assert r_bad_hr.status_code == 400
    assert r_bad_hr.json()["status"] == "rejected"

    # 3. Unauthenticated invalid-JSON POST /api/v1/messaging/webhook/sms MUST fail closed with 401 (never 400)
    r_sms_unauth_bad_json = client.post(
        "/api/v1/messaging/webhook/sms",
        content=b"{not-valid-json",
        headers={"Content-Type": "application/json"},
    )
    assert r_sms_unauth_bad_json.status_code == 401

    # 4. Uppercase hex X-iMessage-Signature verifies (200)
    monkeypatch.setenv("IMESSAGE_WEBHOOK_SECRET", "im-upper-secret")
    im_raw = json.dumps({"from": "+14155550999", "text": "BRIEF", "id": "im-upper-1"}).encode("utf-8")
    upper_sig = "sha256=" + hmac.new(b"im-upper-secret", im_raw, hashlib.sha256).hexdigest().upper()
    r_im_upper = client.post(
        "/api/v1/messaging/webhook/imessage",
        content=im_raw,
        headers={"Content-Type": "application/json", "X-iMessage-Signature": upper_sig},
    )
    assert r_im_upper.status_code == 200
    assert r_im_upper.json()["processed"]["channel"] == "imessage"
