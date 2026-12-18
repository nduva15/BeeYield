"""
Track 4 Backend Tests for CEBA AI Poke v2 Upgrades:
  - `log_harvest` (EN/SW + 50/50 Ethical Harvest Rule + validation)
  - `query_hourly_report` (EN/SW + real hourly datapoints + sensors_connected=False)
  - Kiswahili natural-language tool & recipe triggers across all 9 tools
  - `resolve_local_hour` timezone-aware scheduling & quiet hours (Africa/Nairobi vs UTC)
  - Poke Kitchen per-user webhook keys lifecycle (create -> list masked -> inbound auth -> revoke -> 401)
  - WhatsApp interactive quick-reply buttons, HELP/MENU, audio, and BeeVision photo triage
  - Dashboard `/api/v1/messaging/ceba-test` multimodal `image_base64`
  - Telegram `inline_keyboard` & `callback_query` routing
  - SQL migration parity & strict RLS/no-`WITH CHECK (true)` checks
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import hashlib
import hmac
import json
from pathlib import Path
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
WORKTREE_MIGRATION = (
    REPO_ROOT / "supabase" / "migrations" / "20261218050000_ceba_poke_v2_kitchen_keys_and_timezones.sql"
)
HONEY_MIGRATION = Path(
    r"c:\Users\aggym\Downloads\Honey\supabase\migrations\20261218050000_ceba_poke_v2_kitchen_keys_and_timezones.sql"
)

# Valid 1x1 PNG base64 for image tests
TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)

USERS: Dict[str, Dict[str, Any]] = {
    "token-user-a": {
        "id": "user-v2-a",
        "email": "amina@beeyield.com",
        "user_metadata": {"full_name": "Amina Kibwezi"},
    },
    "token-user-b": {
        "id": "user-v2-b",
        "email": "brian@beeyield.com",
        "user_metadata": {"full_name": "Brian Meru"},
    },
}


def _clear_stores() -> None:
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()

    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_WA_MIRRORED_USERS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    mc_mod._MEM_CHANNEL_SEEN_IDS.clear()
    mc_mod._MEM_WEBHOOK_KEYS_BY_USER.clear()
    mc_mod._MEM_WEBHOOK_KEYS_BY_HASH.clear()

    mem_mod._MEM_MEMORIES_BY_USER.clear()
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()

    tools_mod._MEM_INSPECTIONS.clear()
    tools_mod._MEM_HARVESTS.clear()
    tools_mod._MEM_NOTES.clear()
    tools_mod._MEM_TASKS.clear()
    tools_mod._MEM_ACTION_LOGS.clear()
    tools_mod._MEM_HIVES_BY_USER.clear()
    tools_mod._MEM_APIARIES_BY_USER.clear()

    _RATE_LIMIT_BUCKETS.clear()
    beegpt_mod._GENERAL_RESPONSE_CACHE.clear()


@pytest.fixture(autouse=True)
def reset_v2_state(monkeypatch):
    _clear_stores()
    for var in (
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_APP_SECRET",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "TELEGRAM_BOT_TOKEN",
        "TELEGRAM_WEBHOOK_SECRET",
        "ROBOFLOW_API_KEY",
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
    _clear_stores()


def _make_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    mc_mod.register_messaging_routes(app)
    return TestClient(app)


def _install_auth(monkeypatch) -> None:
    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        auth = request.headers.get("Authorization") or request.headers.get("authorization") or ""
        if not auth.lower().startswith("bearer "):
            return None
        return USERS.get(auth[7:].strip())

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(mc_mod, "_verify_bearer_user", _fake_bearer)


def _seed_hives(user_id: str) -> None:
    tools_mod._MEM_APIARIES_BY_USER[user_id] = [
        {"id": f"ap-{user_id}", "user_id": user_id, "name": "Kibwezi Sanctuary"}
    ]
    tools_mod._MEM_HIVES_BY_USER[user_id] = [
        {
            "id": f"hive-{user_id}-1",
            "user_id": user_id,
            "apiary_id": f"ap-{user_id}",
            "hive_code": "KIB-001",
            "nickname": "Acacia Queen",
            "status": "active",
        }
    ]


def _meta_sig(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


# ---------------------------------------------------------------------------
# 1. SQL Migration Parity & Strict RLS Checks
# ---------------------------------------------------------------------------


def test_v2_migration_parity_and_rls_invariants() -> None:
    assert WORKTREE_MIGRATION.exists()
    assert HONEY_MIGRATION.exists()
    wt_sql = WORKTREE_MIGRATION.read_text(encoding="utf-8")
    honey_sql = HONEY_MIGRATION.read_text(encoding="utf-8")
    assert wt_sql == honey_sql

    assert "BEGIN;" in wt_sql and "COMMIT;" in wt_sql
    assert "NOTIFY pgrst, 'reload schema';" in wt_sql
    assert "public.ceba_channel_bindings" in wt_sql
    assert "public.whatsapp_user_settings" in wt_sql
    assert "timezone text NOT NULL DEFAULT 'Africa/Nairobi'" in wt_sql
    assert "CREATE TABLE IF NOT EXISTS public.ceba_webhook_keys" in wt_sql
    assert "ENABLE ROW LEVEL SECURITY" in wt_sql
    assert "FORCE ROW LEVEL SECURITY" in wt_sql
    assert "FOR ALL" in wt_sql and "TO authenticated" in wt_sql
    assert "ceba_webhook_keys_user_or_admin" in wt_sql
    assert "(SELECT auth.uid())" in wt_sql
    assert "(SELECT private.is_sole_verified_admin())" in wt_sql
    assert "WITH CHECK (true)" not in wt_sql.lower()
    assert "TO anon" not in wt_sql.lower()


# ---------------------------------------------------------------------------
# 2. `log_harvest` (EN/SW + 50/50 Rule + Validation)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_log_harvest_en_sw_5050_rule_and_rejections() -> None:
    uid = "user-v2-a"
    _seed_hives(uid)

    # English NL harvest
    res_en = await tools_mod.detect_and_execute_agent_turn(
        uid,
        "Log harvest: 12.5 kg Acacia from KIB-001, moisture 17.4%",
        "whatsapp",
        lang="en",
    )
    assert res_en and res_en["handled"] and res_en["ok"]
    assert res_en["tool_name"] == "log_harvest"
    assert res_en["sensors_connected"] is False
    assert res_en["result"]["quantity_kg"] == 12.5
    assert res_en["result"]["left_for_bees_kg"] == 12.5
    assert res_en["result"]["moisture_content_percent"] == 17.4
    assert "50/50" in res_en["reply"]
    assert len(tools_mod._MEM_HARVESTS[uid]) == 1

    # Kiswahili NL harvest
    res_sw = await tools_mod.detect_and_execute_agent_turn(
        uid,
        "Andika mavuno: 8 kg kutoka KIB-001, unyevu 18%",
        "whatsapp",
        lang="sw",
    )
    assert res_sw and res_sw["handled"] and res_sw["ok"]
    assert res_sw["result"]["quantity_kg"] == 8.0
    assert res_sw["result"]["left_for_bees_kg"] == 8.0
    assert "50/50" in res_sw["reply"]
    assert "Mavuno yamehifadhiwa" in res_sw["reply"]

    # Reject negative / zero / NaN / inf / bad moisture / unknown hive
    for bad_qty in (0, -4.5, float("nan"), float("inf")):
        bad = await tools_mod.execute_agent_tool(uid, "log_harvest", {"quantity_kg": bad_qty})
        assert bad["ok"] is False
        assert bad["status"] == "rejected"
        assert bad["sensors_connected"] is False

    bad_moist = await tools_mod.execute_agent_tool(
        uid, "log_harvest", {"quantity_kg": 5, "moisture_content_percent": 35}
    )
    assert bad_moist["ok"] is False and bad_moist["status"] == "rejected"

    bad_hive = await tools_mod.execute_agent_tool(
        uid, "log_harvest", {"quantity_kg": 5, "hive_code": "OTHER-USER-HIVE"}
    )
    assert bad_hive["ok"] is False and bad_hive["status"] == "rejected"

    # Audit trail exists
    logs = await tools_mod.list_action_logs(uid)
    assert any(l["tool_name"] == "log_harvest" and l["status"] == "executed" for l in logs)


# ---------------------------------------------------------------------------
# 3. `query_hourly_report` (EN/SW + Real Datapoints + sensors_connected=False)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_query_hourly_report_en_sw_and_empty_state() -> None:
    uid = "user-v2-a"
    ctx_with_rows = {
        "hourlyRows": [
            {
                "observed_hour": "2026-12-18T13:00:00Z",
                "report_date": "2026-12-18",
                "temp_c": 28.4,
                "humidity_pct": 54.0,
                "wind_10m_kph": 11.2,
                "precip_mm": 0.0,
                "vpd_kpa": 1.62,
                "soil_moisture_0_to_1": 0.27,
                "us_aqi": 18,
                "ndvi_forage_1500m": 0.52,
                "flight_verdict": "optimal",
            },
            {
                "observed_hour": "2026-12-18T12:00:00Z",
                "report_date": "2026-12-18",
                "temp_c": 27.1,
                "humidity_pct": 58.0,
                "wind_10m_kph": 9.8,
                "precip_mm": 0.0,
                "flight_verdict": "optimal",
            },
        ]
    }

    res_en = await tools_mod.detect_and_execute_agent_turn(
        uid, "data points for 1pm", "whatsapp", ctx=ctx_with_rows, lang="en"
    )
    assert res_en and res_en["handled"] and res_en["ok"]
    assert res_en["tool_name"] == "query_hourly_report"
    assert res_en["sensors_connected"] is False
    assert res_en["result"]["rows_matched"] == 1
    assert res_en["result"]["total_datapoints"] == 9
    assert "28.4" in res_en["reply"]
    assert "0.52" in res_en["reply"]
    assert "OPTIMAL" in res_en["reply"]
    assert "sensors_connected: false" in res_en["reply"]

    res_sw = await tools_mod.detect_and_execute_agent_turn(
        uid, "Ripoti ya saa 13:00", "whatsapp", ctx=ctx_with_rows, lang="sw"
    )
    assert res_sw and res_sw["handled"] and res_sw["ok"]
    assert "Ripoti ya Saa ya CEBA" in res_sw["reply"]
    assert "sensors_connected: false" in res_sw["reply"]

    # Empty state: no hourly rows -> honest message, zero fabricated numbers
    res_empty = await tools_mod.execute_agent_tool(uid, "query_hourly_report", {}, ctx={})
    assert res_empty["ok"] is True
    assert res_empty["sensors_connected"] is False
    assert res_empty["result"]["total_datapoints"] == 0
    assert "No hourly data points recorded yet" in res_empty["reply"]


# ---------------------------------------------------------------------------
# 4. Kiswahili NL Triggers Across All Remaining Tools & Recipes
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_kiswahili_nl_tools_and_recipes() -> None:
    uid = "user-v2-a"
    _seed_hives(uid)
    expected_tools = frozenset(
        {
            "log_inspection",
            "log_harvest",
            "query_hourly_report",
            "add_note",
            "create_task",
            "complete_task",
            "update_preferences",
            "manage_recipe",
            "manage_memory",
            "get_hive_status",
            "escalate_to_agronomist",
            "analyze_hive_image",
            "analyze_hive_sound",
        }
    )
    assert len(tools_mod.SUPPORTED_AGENT_TOOLS) == 13
    assert tools_mod.SUPPORTED_AGENT_TOOLS == expected_tools

    # Inspection
    r_insp = await tools_mod.detect_and_execute_agent_turn(
        uid, "Andika ukaguzi wa KIB-001: nzuri, malkia ameonekana, 0 varroa", "whatsapp", lang="sw"
    )
    assert r_insp and r_insp["ok"] and r_insp["tool_name"] == "log_inspection"
    assert tools_mod._MEM_INSPECTIONS[uid][0]["queen_seen"] is True

    # Create task (nikumbushe & ongeza kazi) + complete_task (kamilisha kazi)
    r_task1 = await tools_mod.detect_and_execute_agent_turn(
        uid, "Nikumbushe kesho kulisha KIB-001", "whatsapp", lang="sw"
    )
    assert r_task1 and r_task1["ok"] and r_task1["tool_name"] == "create_task"

    r_task2 = await tools_mod.detect_and_execute_agent_turn(
        uid, "Ongeza kazi: kagua kizuia siafu", "whatsapp", lang="sw"
    )
    assert r_task2 and r_task2["ok"] and r_task2["tool_name"] == "create_task"

    r_done = await tools_mod.detect_and_execute_agent_turn(
        uid, "Kamilisha kazi: kulisha KIB-001", "whatsapp", lang="sw"
    )
    assert r_done and r_done["ok"] and r_done["tool_name"] == "complete_task"

    # Notes (ongeza maelezo & andika kumbukumbu)
    r_note = await tools_mod.detect_and_execute_agent_turn(
        uid, "Ongeza maelezo ya Kibwezi: nyavu za kivuli zimewekwa", "whatsapp", lang="sw"
    )
    assert r_note and r_note["ok"] and r_note["tool_name"] == "add_note"

    r_note2 = await tools_mod.detect_and_execute_agent_turn(
        uid, "Andika kumbukumbu: mzinga una asali nyingi", "whatsapp", lang="sw"
    )
    assert r_note2 and r_note2["ok"] and r_note2["tool_name"] == "add_note"

    # Memory (kumbuka / hifadhi kumbukumbu / unakumbuka nini)
    r_mem = await tools_mod.detect_and_execute_agent_turn(
        uid, "Hifadhi kumbukumbu malkia wa KIB-001 ni mpya", "whatsapp", lang="sw"
    )
    assert r_mem and r_mem["ok"] and r_mem["tool_name"] == "manage_memory"

    # Recipes (niarifu / tengeneza kanuni)
    r_rec = await tools_mod.detect_and_execute_agent_turn(
        uid, "Niarifu upepo ukizidi 25 km/h", "whatsapp", lang="sw"
    )
    assert r_rec and r_rec["ok"] and r_rec["tool_name"] == "manage_recipe"
    assert r_rec["result"]["trigger_type"] == "weather_threshold"
    assert r_rec["result"]["condition_json"]["wind_kph_gte"] == 25.0

    # Preferences (badilisha lugha)
    r_pref = await tools_mod.detect_and_execute_agent_turn(
        uid, "Badilisha lugha kuwa kiswahili", "whatsapp", lang="sw"
    )
    assert r_pref and r_pref["ok"] and r_pref["tool_name"] == "update_preferences"
    assert r_pref["result"]["updated"]["preferred_language"] == "sw"

    # Kiswahili recipe parser checks
    p1 = rec_mod.parse_natural_language_recipe("Kila asubuhi saa 6 nitumie ripoti")
    assert p1["trigger_type"] == "schedule" and p1["schedule_hour"] == 6 and p1["action_payload"]["language"] == "sw"

    p2 = rec_mod.parse_natural_language_recipe("Niarifu upepo ukizidi 25 km/h")
    assert p2["trigger_type"] == "weather_threshold" and p2["condition_json"]["wind_kph_gte"] == 25.0

    p3 = rec_mod.parse_natural_language_recipe("Niarifu joto likizidi 36C")
    assert p3["trigger_type"] == "weather_threshold" and p3["condition_json"]["temp_c_gte"] == 36.0

    p4 = rec_mod.parse_natural_language_recipe("Nikumbushe kazi za mizinga")
    assert p4["trigger_type"] == "task_due" and p4["action_payload"]["language"] == "sw"


# ---------------------------------------------------------------------------
# 5. Timezone-Aware Scheduling & Quiet Hours (`resolve_local_hour`)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_resolve_local_hour_timezone_outreach_and_validation(monkeypatch) -> None:
    dt_04_utc = datetime(2026, 12, 18, 4, 0, tzinfo=timezone.utc)
    assert rec_mod.resolve_local_hour("Africa/Nairobi", dt_04_utc) == 7
    assert rec_mod.resolve_local_hour("UTC", dt_04_utc) == 4
    assert rec_mod.resolve_local_hour(None, dt_04_utc) == 7
    assert rec_mod.resolve_local_hour("Invalid/Nonexistent", dt_04_utc) == 7

    # Outreach at 04:00 UTC: Nairobi (07:00) triggers schedule_hour=7; UTC (04:00) does not
    uid_eat = "user-eat"
    uid_utc = "user-utc"
    _seed_hives(uid_eat)
    _seed_hives(uid_utc)

    await mc_mod.upsert_channel_binding(
        uid_eat,
        "telegram",
        {"address": "111222333", "verified": True, "enabled": True, "timezone": "Africa/Nairobi", "daily_briefing_hour": 7},
    )
    await mc_mod.upsert_channel_binding(
        uid_utc,
        "telegram",
        {"address": "444555666", "verified": True, "enabled": True, "timezone": "UTC", "daily_briefing_hour": 7},
    )

    rep_eat = await rec_mod.run_proactive_outreach_for_user(uid_eat, now_utc=dt_04_utc)
    rep_utc = await rec_mod.run_proactive_outreach_for_user(uid_utc, now_utc=dt_04_utc)
    assert rep_eat["dispatched"] == 1
    assert rep_utc["dispatched"] == 0

    # Quiet hours check: 20:00 UTC = 23:00 Nairobi (inside 22..6 quiet hours -> suppressed)
    dt_20_utc = datetime(2026, 12, 18, 20, 0, tzinfo=timezone.utc)
    await mc_mod.upsert_channel_binding(
        uid_eat,
        "telegram",
        {"quiet_hours_start": 22, "quiet_hours_end": 6},
    )
    await rec_mod.create_recipe(
        uid_eat,
        {"name": "Evening Brief", "trigger_type": "schedule", "schedule_hour": 20, "action_type": "send_briefing"},
    )
    rep_qh = await rec_mod.run_proactive_outreach_for_user(uid_eat, now_utc=dt_20_utc)
    assert rep_qh["suppressed"] >= 1
    assert any(r.get("status") == "suppressed_quiet_hours" for r in rep_qh["results"])

    # API timezone validation (400 on bogus/oversized)
    client = _make_client()
    _install_auth(monkeypatch)
    headers = {"Authorization": "Bearer token-user-a"}
    assert client.put("/api/v1/whatsapp/settings", json={"timezone": "Africa/Nairobi"}, headers=headers).status_code == 200
    assert client.put("/api/v1/whatsapp/settings", json={"timezone": "Mars/Olympus"}, headers=headers).status_code == 400
    assert client.put("/api/v1/whatsapp/settings", json={"timezone": "A" * 65}, headers=headers).status_code == 400
    assert client.put("/api/v1/messaging/channels/telegram", json={"timezone": "America/New_York"}, headers=headers).status_code == 200
    assert client.put("/api/v1/messaging/channels/telegram", json={"timezone": ""}, headers=headers).status_code == 400


# ---------------------------------------------------------------------------
# 6. Poke Kitchen Webhook Keys Lifecycle
# ---------------------------------------------------------------------------


def test_poke_kitchen_webhook_key_lifecycle_and_isolation(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)
    h_a = {"Authorization": "Bearer token-user-a"}
    h_b = {"Authorization": "Bearer token-user-b"}

    # Auth required
    assert client.get("/api/v1/messaging/webhook-keys").status_code == 401
    assert client.post("/api/v1/messaging/webhook-keys", json={"label": "k1"}).status_code == 401

    # Create key for user A
    r_create = client.post("/api/v1/messaging/webhook-keys", json={"label": "N8N Apiary Hook"}, headers=h_a)
    assert r_create.status_code == 201
    created = r_create.json()
    raw_key = created["api_key"]
    key_id = created["key"]["id"]
    assert raw_key.startswith("ceba_wh_")
    assert created["webhook_url"] == "https://www.beeyield.com/api/v1/messaging/inbound/api-message"
    assert created["sensors_connected"] is False
    assert "key_hash" not in created["key"]

    # List masks hash and full secret
    r_list = client.get("/api/v1/messaging/webhook-keys", headers=h_a)
    assert r_list.status_code == 200
    keys = r_list.json()["keys"]
    assert len(keys) == 1
    assert "key_hash" not in keys[0]
    assert raw_key not in json.dumps(keys[0])

    # Bind verified telegram for user A and install webhook_event recipe
    client.put(
        "/api/v1/messaging/channels/telegram",
        json={"address": "99887766", "enabled": True, "daily_briefing_enabled": False},
        headers=h_a,
    )
    req_v = client.post("/api/v1/messaging/channels/telegram/verify/request", json={}, headers=h_a)
    code = req_v.json()["dry_run_code"]
    client.post("/api/v1/messaging/channels/telegram/verify/confirm", json={"code": code}, headers=h_a)
    client.post(
        "/api/v1/messaging/recipes",
        json={"name": "External Hook", "trigger_type": "webhook_event", "action_type": "send_alert"},
        headers=h_a,
    )

    # Inbound API message using Bearer ceba_wh_... succeeds & forces target_uid to key owner
    r_in1 = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={"user_id": "user-v2-b", "event_type": "swarm_watch", "message": "Inspection alert"},
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert r_in1.status_code == 200
    assert r_in1.json()["user_id"] == "user-v2-a"
    assert r_in1.json()["dispatched"] == 1

    # Inbound API message using X-CEBA-Webhook-Key also works
    r_in2 = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={"event_type": "weather_ping", "message": "Wind gust"},
        headers={"X-CEBA-Webhook-Key": raw_key},
    )
    assert r_in2.status_code == 200
    assert r_in2.json()["user_id"] == "user-v2-a"

    # Cross-user revoke fails with 404
    assert client.delete(f"/api/v1/messaging/webhook-keys/{key_id}", headers=h_b).status_code == 404

    # Owner revokes -> 401 on reuse
    r_del = client.delete(f"/api/v1/messaging/webhook-keys/{key_id}", headers=h_a)
    assert r_del.status_code == 200 and r_del.json()["revoked"] is True

    r_reused = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={"event_type": "retry", "message": "Should fail"},
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert r_reused.status_code == 401

    r_unknown = client.post(
        "/api/v1/messaging/inbound/api-message",
        json={"event_type": "bad", "message": "Should fail"},
        headers={"Authorization": "Bearer ceba_wh_invalid_nonexistent_token"},
    )
    assert r_unknown.status_code == 401


# ---------------------------------------------------------------------------
# 7. WhatsApp Interactive Buttons, HELP, Audio & BeeVision Photo Triage
# ---------------------------------------------------------------------------


def test_whatsapp_interactive_buttons_help_audio_and_photo_triage(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)
    app_secret = "wa-secret-v2"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)

    # Link & verify user A WhatsApp
    h_a = {"Authorization": "Bearer token-user-a"}
    req_v = client.post("/api/v1/whatsapp/verify/request", json={"phone_e164": "+254712345001"}, headers=h_a)
    code = req_v.json()["dry_run_code"]
    client.post("/api/v1/whatsapp/verify/confirm", json={"code": code}, headers=h_a)
    _seed_hives("user-v2-a")

    async def _fake_beegpt(payload: Dict[str, Any]):
        if payload.get("imageBase64"):
            return (
                "1) Strong colony density.\n2) Good brood pattern.\n3) No obvious Varroa mites; do 300-bee wash to confirm.",
                "mock-beevision",
            )
        return ("Mock reply", "mock-llm")

    monkeypatch.setattr(wa_mod, "generate_beegpt_completion", _fake_beegpt)

    def _send_meta_webhook(msg_obj: Dict[str, Any]):
        body_bytes = json.dumps(
            {
                "entry": [
                    {
                        "changes": [
                            {
                                "value": {
                                    "messages": [
                                        {"from": "254712345001", **msg_obj}
                                    ]
                                }
                            }
                        ]
                    }
                ]
            }
        ).encode("utf-8")
        return client.post(
            "/api/v1/whatsapp/webhook",
            content=body_bytes,
            headers={"X-Hub-Signature-256": _meta_sig(app_secret, body_bytes), "Content-Type": "application/json"},
        )

    # 1. HELP command returns interactive buttons
    r_help = _send_meta_webhook({"id": "wamid-help-1", "type": "text", "text": {"body": "HELP"}})
    assert r_help.status_code == 200
    proc_help = r_help.json()["processed"][0]
    assert len(proc_help["buttons"]) == 3
    assert [b["id"] for b in proc_help["buttons"]] == ["cmd_brief", "cmd_status", "cmd_help"]
    assert all(len(b["title"]) <= 20 for b in proc_help["buttons"])

    # 2. Interactive button_reply routing (cmd_brief -> BRIEF)
    r_btn = _send_meta_webhook(
        {
            "id": "wamid-btn-1",
            "type": "interactive",
            "interactive": {"type": "button_reply", "button_reply": {"id": "cmd_brief", "title": "Daily Brief"}},
        }
    )
    assert r_btn.status_code == 200
    proc_btn = r_btn.json()["processed"][0]
    assert proc_btn["category"] == "daily_briefing"
    assert proc_btn["sensors_connected"] is False

    # 3. Inbound image BeeVision photo triage
    r_img = _send_meta_webhook(
        {
            "id": "wamid-img-1",
            "type": "image",
            "image": {"base64": TINY_PNG_B64, "mime_type": "image/png", "caption": "Check brood frame"},
        }
    )
    assert r_img.status_code == 200
    proc_img = r_img.json()["processed"][0]
    assert proc_img["ceba_provider"] == "mock-beevision"
    assert proc_img["sensors_connected"] is False
    assert "300-bee" in proc_img["reply"]

    # 4. Inbound audio note acknowledgement
    r_aud = _send_meta_webhook({"id": "wamid-aud-1", "type": "audio", "audio": {"id": "aud-123"}})
    assert r_aud.status_code == 200
    proc_aud = r_aud.json()["processed"][0]
    assert "Voice note received" in proc_aud["reply"]
    assert proc_aud["sensors_connected"] is False


# ---------------------------------------------------------------------------
# 8. Dashboard `/api/v1/messaging/ceba-test` Multimodal & Telegram `callback_query`
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_dashboard_ceba_test_image_and_telegram_callback_query(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)
    h_a = {"Authorization": "Bearer token-user-a"}

    async def _fake_beegpt(payload: Dict[str, Any]):
        if payload.get("imageBase64"):
            return ("BeeVision Triage: Healthy capped honey and calm workers.", "mock-beevision-mc")
        return ("General response", "mock-llm")

    monkeypatch.setattr(mc_mod, "generate_beegpt_completion", _fake_beegpt)

    # Multimodal ceba-test
    r_img = client.post(
        "/api/v1/messaging/ceba-test",
        json={"prompt": "Inspect this frame", "image_base64": TINY_PNG_B64, "image_type": "image/png"},
        headers=h_a,
    )
    assert r_img.status_code == 200
    data = r_img.json()
    assert data["ceba_provider"] == "mock-beevision-mc"
    assert data["sensors_connected"] is False
    assert "BeeVision Triage" in data["reply"]

    # Invalid base64 rejected with 400
    r_bad_b64 = client.post(
        "/api/v1/messaging/ceba-test",
        json={"prompt": "Inspect", "image_base64": "not!!valid!!base64"},
        headers=h_a,
    )
    assert r_bad_b64.status_code == 400

    # Oversized (>6MB) rejected with 400
    oversized_b64 = base64.b64encode(b"a" * (6 * 1024 * 1024 + 10)).decode("ascii")
    r_big = client.post(
        "/api/v1/messaging/ceba-test",
        json={"prompt": "Inspect", "image_base64": oversized_b64},
        headers=h_a,
    )
    assert r_big.status_code == 400

    # Telegram inline_keyboard payload check (mocked HTTP)
    sent_payloads: List[Dict[str, Any]] = []

    class _FakeResp:
        status_code = 200
        content = b'{"ok": true, "result": {"message_id": 777}}'

        def json(self):
            return {"ok": True, "result": {"message_id": 777}}

    class _FakeClient:
        async def post(self, url, **kwargs):
            sent_payloads.append({"url": url, "json": kwargs.get("json")})
            return _FakeResp()

        async def aclose(self):
            return None

    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456:fake-tg-token")
    res_tg = await mc_mod.send_channel_message(
        "telegram",
        "99887766",
        "Welcome to BeeYield",
        client=_FakeClient(),  # type: ignore[arg-type]
        buttons=[{"id": "cmd_brief", "title": "Daily Brief"}],
    )
    assert res_tg["ok"] and res_tg["sent"]
    assert sent_payloads[0]["json"]["reply_markup"]["inline_keyboard"] == [
        [{"text": "Daily Brief", "callback_data": "cmd_brief"}]
    ]

    # Telegram callback_query routing
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "tg-sec-v2")
    client.put("/api/v1/messaging/channels/telegram", json={"address": "99887766", "enabled": True}, headers=h_a)
    code = client.post("/api/v1/messaging/channels/telegram/verify/request", json={}, headers=h_a).json()["dry_run_code"]
    client.post("/api/v1/messaging/channels/telegram/verify/confirm", json={"code": code}, headers=h_a)

    r_cb = client.post(
        "/api/v1/messaging/webhook/telegram",
        json={
            "callback_query": {
                "id": "cbq-1",
                "from": {"id": 99887766},
                "message": {"chat": {"id": 99887766}},
                "data": "cmd_brief",
            }
        },
        headers={"X-Telegram-Bot-Api-Secret-Token": "tg-sec-v2"},
    )
    assert r_cb.status_code == 200
    proc_cb = r_cb.json()["processed"]
    assert proc_cb["category"] == "daily_briefing"
    assert proc_cb["sensors_connected"] is False
