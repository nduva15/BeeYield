"""
Comprehensive Verification Suite for the 5-Pillar CEBA AI Product Blueprint:
  - SQL Migration Security & RLS Audit (20261218080000_ceba_5pillar_recipes_scheduler_watchdog_kitchen.sql)
  - Pillar (1): Unified WhatsApp/SMS/Telegram chat + Watchdog/Voice-to-Log integration
  - Pillar (2): CEBA Recipes (NL-to-JsonLogic compiler, evaluator, co-op sharing & multi-block cloning)
  - Pillar (3): Field Scheduler (compound EN/SW voice-to-log, pollination & 12h/2h spray safety, morning prep checklist, due-job dispatch, 404 cron guard)
  - Pillar (4): Colony & Farm Watchdog (overnight drop + brood swing, 7-day queen visual suppression, 14-day Varroa episodic follow-up nudge, one-tap Full Metrics / Log Inspection / Call Field Officer)
  - Pillar (5): CEBA Kitchen (RBAC scopes 401/403, LoRaWAN/MQTT/ApiSense telemetry ingestion with sensors_connected=True, 5 versioned crop packs, QR traceability 50/50 + <18.5%, ERP SSRF protection + HMAC dry-run, M-Pesa payout dry-run)
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from typing import Any, Dict, Optional

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._ceba_agent_tools as tools_mod
import api._ceba_field_scheduler as sched_mod
import api._ceba_jsonlogic as jl_mod
import api._ceba_kitchen as kitchen_mod
import api._ceba_memory as mem_mod
import api._ceba_recipes as rec_mod
import api._ceba_watchdog as wd_mod
import api._messaging_channels as mc_mod
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261218080000_ceba_5pillar_recipes_scheduler_watchdog_kitchen.sql"
)

USERS: Dict[str, Dict[str, Any]] = {
    "token-user-a": {
        "id": "user-5p-a",
        "email": "amina@beeyield.com",
        "user_metadata": {"full_name": "Amina Kibwezi"},
    },
    "token-user-b": {
        "id": "user-5p-b",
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
    mc_mod._MEM_WEBHOOK_KEYS_BY_USER.clear()
    mc_mod._MEM_WEBHOOK_KEYS_BY_HASH.clear()

    mem_mod._MEM_MEMORIES_BY_USER.clear()
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    jl_mod._MEM_SHARED_PACKS.clear()
    sched_mod._MEM_SCHEDULED_JOBS.clear()
    wd_mod._MEM_HIVE_EPISODES.clear()
    wd_mod._MEM_WATCHDOG_COOLDOWNS.clear()
    kitchen_mod._MEM_SENSOR_DEVICES.clear()
    kitchen_mod._MEM_SENSOR_READINGS.clear()
    kitchen_mod._MEM_KITCHEN_HOOKS.clear()

    tools_mod._MEM_INSPECTIONS.clear()
    tools_mod._MEM_NOTES.clear()
    tools_mod._MEM_TASKS.clear()
    tools_mod._MEM_ACTION_LOGS.clear()
    tools_mod._MEM_HIVES_BY_USER.clear()
    tools_mod._MEM_APIARIES_BY_USER.clear()
    tools_mod._MEM_ESCALATIONS.clear()
    _RATE_LIMIT_BUCKETS.clear()


@pytest.fixture(autouse=True)
def reset_5pillar_state(monkeypatch):
    _clear_all_stores()
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "CRON_SECRET",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "TWILIO_AUTH_TOKEN",
        "MPESA_CONSUMER_KEY",
        "MPESA_CONSUMER_SECRET",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    _clear_all_stores()


def _make_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    mc_mod.register_messaging_routes(app)
    jl_mod.register_jsonlogic_recipe_routes(app)
    sched_mod.register_field_scheduler_routes(app)
    wd_mod.register_watchdog_routes(app)
    kitchen_mod.register_kitchen_routes(app)
    return TestClient(app)


def _install_auth(monkeypatch) -> None:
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


# ============================================================================
# 0. SQL Migration Security & RLS Audit
# ============================================================================


def test_5pillar_migration_rls_and_security_invariants() -> None:
    assert MIGRATION_PATH.exists(), f"Missing migration file: {MIGRATION_PATH}"
    sql = MIGRATION_PATH.read_text(encoding="utf-8")

    expected_tables = [
        "ceba_shared_recipe_packs",
        "ceba_scheduled_jobs",
        "ceba_hive_episodes",
        "ceba_sensor_devices",
        "ceba_sensor_readings",
        "ceba_kitchen_hooks",
    ]
    for tbl in expected_tables:
        assert f"CREATE TABLE IF NOT EXISTS public.{tbl}" in sql
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in sql
        assert f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;" in sql
        assert f"REVOKE ALL ON public.{tbl} FROM PUBLIC, anon;" in sql
        assert f"GRANT SELECT, INSERT, UPDATE, DELETE ON public.{tbl} TO authenticated;" in sql
        assert f"GRANT ALL ON public.{tbl} TO service_role;" in sql

    assert "(SELECT auth.uid())" in sql
    assert "private.is_sole_verified_admin()" in sql
    assert "TO anon" not in sql
    assert "NOTIFY pgrst, 'reload schema';" in sql

    # Zero WITH CHECK (true) granted to authenticated/anon/public
    for m in re.finditer(r"CREATE POLICY[\s\S]+?;", sql, re.IGNORECASE):
        stmt = m.group(0)
        if "TO service_role" not in stmt:
            assert "WITH CHECK (true)" not in stmt
            assert "USING (true)" not in stmt


# ============================================================================
# Pillar (2): JsonLogic Compiler, Evaluator & Cooperative Recipe Sharing
# ============================================================================


def test_pillar2_nl_to_jsonlogic_compiler_and_coop_sharing(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)

    # Unauthenticated check
    assert client.get("/api/v1/messaging/recipes/shared").status_code == 401

    # 1. Hive protection rule: Block B weight drop > 0.8 kg or swarming acoustics
    rule_hive = (
        "Alert me on WhatsApp whenever any hive in Block B drops more than 0.8 kg "
        "in 24 hours or acoustic readings signal swarming"
    )
    r1 = client.post(
        "/api/v1/messaging/recipes/compile",
        headers=_headers("token-user-a"),
        json={
            "rule": rule_hive,
            "sample_data": {"block": "Block B", "weight_delta_24h_kg": -0.9},
        },
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["evaluation"]["matched"] is True
    ast1 = d1["jsonlogic_json"]
    assert jl_mod.evaluate_jsonlogic(ast1, {"block": "Block B", "acoustic_event": "swarming"}) is True
    assert jl_mod.evaluate_jsonlogic(ast1, {"block": "Block A", "weight_delta_24h_kg": -0.9}) is False
    assert jl_mod.evaluate_jsonlogic(ast1, {"block": "Block B", "weight_delta_24h_kg": -0.2}) is False

    # 2. Pollination rule: Orchard manager foraging drop during peak avocado or macadamia bloom
    rule_poll = "Notify the orchard manager if hive foraging drops during peak avocado or macadamia bloom"
    r2 = client.post(
        "/api/v1/messaging/recipes/compile",
        headers=_headers("token-user-a"),
        json={
            "rule": rule_poll,
            "sample_data": {
                "crop": "avocado",
                "bloom_stage": "peak",
                "foraging_activity_index": 0.35,
            },
        },
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["evaluation"]["matched"] is True
    assert d2["target_recipient"] == "orchard_manager"
    ast2 = d2["jsonlogic_json"]
    assert jl_mod.evaluate_jsonlogic(
        ast2, {"crop": "macadamia", "bloom_stage": "peak", "foraging_drop": True}
    ) is True
    assert jl_mod.evaluate_jsonlogic(
        ast2, {"crop": "coffee", "bloom_stage": "peak", "foraging_drop": True}
    ) is False

    # 3. Create recipe -> Share to co-op -> User B clones across Block A & Block B
    created = client.post(
        "/api/v1/messaging/recipes",
        headers=_headers("token-user-a"),
        json={"natural_language_rule": rule_hive, "channel_preference": "whatsapp"},
    )
    assert created.status_code in (200, 201), created.text
    recipe_obj = created.json().get("recipe") or created.json()
    recipe_id = recipe_obj["id"]

    shared = client.post(
        f"/api/v1/messaging/recipes/{recipe_id}/share",
        headers=_headers("token-user-a"),
        json={"title": "Block B Swarm & Weight Standard", "crop_type": "avocado"},
    )
    assert shared.status_code == 201, shared.text
    share_code = shared.json()["share_code"]
    assert share_code.startswith("CEBA-PACK-")

    # User B lists shared packs (starter + User A's public pack) & clones to 2 blocks
    packs_b = client.get("/api/v1/messaging/recipes/shared", headers=_headers("token-user-b"))
    assert packs_b.status_code == 200
    codes = {p["share_code"] for p in packs_b.json()["packs"]}
    assert {"CEBA-COOP-FEED", "CEBA-COOP-VARROA", "CEBA-COOP-HARVEST", share_code}.issubset(codes)

    cloned = client.post(
        f"/api/v1/messaging/recipes/shared/{share_code}/clone",
        headers=_headers("token-user-b"),
        json={"farm_blocks": ["Block A", "Block B"], "channel_preference": "whatsapp"},
    )
    assert cloned.status_code == 201, cloned.text
    assert cloned.json()["cloned_count"] == 2

    recipes_b = client.get("/api/v1/messaging/recipes", headers=_headers("token-user-b")).json()["recipes"]
    assert len(recipes_b) == 2
    assert {r.get("farm_block") for r in recipes_b} == {"Block A", "Block B"}


# ============================================================================
# Pillar (3): Field Scheduler (Voice-to-Log, Pollination/Spray, Checklist, Dispatch)
# ============================================================================


def test_pillar3_field_scheduler_voice_pollination_checklist_dispatch(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)

    # 1. Compound Voice-to-Log
    utterance = (
        "Just fed Hive 14 sugar syrup and saw two queen cells in Hive 9"
        "—remind me to re-check Hive 9 on Thursday at 6 AM"
    )
    v_res = client.post(
        "/api/v1/scheduler/voice-to-log",
        headers=_headers("token-user-a"),
        json={"utterance": utterance, "channel": "whatsapp"},
    )
    assert v_res.status_code == 201, v_res.text
    v_data = v_res.json()
    assert len(v_data["feeding_logs"]) >= 1
    assert len(v_data["observations"]) >= 1
    assert len(v_data["created_jobs"]) >= 1
    job0 = v_data["created_jobs"][0]
    assert "Hive 9" in (job0.get("hive_name") or job0["title"])
    assert job0["status"] == "pending"

    # Also verify compound voice-to-log routing inside agent tools
    turn_res = asyncio.run(
        tools_mod.detect_and_execute_agent_turn(
            "user-5p-a",
            utterance,
            "whatsapp",
            {},
            lang="en",
        )
    )
    assert turn_res is not None
    assert turn_res["handled"] is True
    assert turn_res["tool_name"] == "voice_to_log"

    # 2. Pollination & Spray Safety Coordinator (with scheduled spray -> 12h & 2h warnings)
    spray_dt = (datetime.now(timezone.utc) + timedelta(days=3)).replace(minute=0, second=0, microsecond=0)
    bloom_start = (datetime.now(timezone.utc) + timedelta(days=5)).date().isoformat()
    bloom_end = (datetime.now(timezone.utc) + timedelta(days=19)).date().isoformat()

    p_res = client.post(
        "/api/v1/scheduler/pollination-plan",
        headers=_headers("token-user-a"),
        json={
            "farm_block": "Block C",
            "crop_type": "avocado",
            "bloom_start_date": bloom_start,
            "bloom_end_date": bloom_end,
            "hive_count": 12,
            "spray_scheduled_at": spray_dt.isoformat(),
            "spray_chemical": "Copper Fungicide",
        },
    )
    assert p_res.status_code == 201, p_res.text
    p_jobs = p_res.json()["jobs"]
    job_types = [j["job_type"] for j in p_jobs]
    assert "pollination_placement" in job_types
    assert "bloom_window_check" in job_types
    assert job_types.count("spray_safety_warning") == 2

    # 3. Morning Field Prep Checklist
    c_res = client.get("/api/v1/scheduler/morning-checklist", headers=_headers("token-user-a"))
    assert c_res.status_code == 200, c_res.text
    assert c_res.json()["sensors_connected"] is False
    assert "Morning Field Prep Checklist" in c_res.json()["checklist_text"]

    # 4. Due-job dispatch + unauthorized cron 404 guard
    due_job_res = client.post(
        "/api/v1/scheduler/jobs",
        headers=_headers("token-user-a"),
        json={
            "job_type": "feeding_reminder",
            "title": "Refill water & syrup at Hive 14",
            "scheduled_for": (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat(),
            "channel": "whatsapp",
        },
    )
    assert due_job_res.status_code == 201, due_job_res.text
    due_id = due_job_res.json()["job"]["id"]

    # Unauthorized cron returns 404
    assert client.post("/api/v1/scheduler/cron/dispatch").status_code == 404

    disp_res = client.post(
        "/api/v1/scheduler/dispatch-due",
        headers=_headers("token-user-a"),
        json={"force": False},
    )
    assert disp_res.status_code == 200, disp_res.text
    assert disp_res.json()["dispatched"] >= 1

    # Verify job transitioned to dispatched and User B sees 0 jobs (isolation)
    jobs_a = client.get("/api/v1/scheduler/jobs", headers=_headers("token-user-a")).json()["jobs"]
    matched_due = next(j for j in jobs_a if j["id"] == due_id)
    assert matched_due["status"] == "dispatched"

    jobs_b = client.get("/api/v1/scheduler/jobs", headers=_headers("token-user-b")).json()["jobs"]
    assert jobs_b == []


# ============================================================================
# Pillar (4): Colony & Farm Watchdog + Per-Hive Episodic Memory
# ============================================================================


def test_pillar4_watchdog_alerts_queen_suppression_varroa_followup_and_actions(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)

    # 1. Hive 12 overnight weight drop (-0.9 kg) + brood temp swing
    w_res = client.post(
        "/api/v1/watchdog/evaluate",
        headers=_headers("token-user-a"),
        json={
            "hive_name": "Hive 12",
            "weight_delta_24h_kg": -0.9,
            "brood_temp_c": 31.8,
            "brood_temp_swing_c": 3.1,
            "force": True,
        },
    )
    assert w_res.status_code == 200, w_res.text
    w_data = w_res.json()
    assert w_data["alert_count"] >= 1
    assert "Hive 12" in w_data["message"]
    assert "0.9 kg" in w_data["message"]
    btn_titles = [b["title"] for b in w_data["buttons"]]
    assert btn_titles == ["Full Metrics", "Log Inspection", "Call Field Officer"]

    # 2. Asymmetric 7-day queen visual confirmation suppresses acoustic queenless alert
    q_ep = client.post(
        "/api/v1/watchdog/episodes",
        headers=_headers("token-user-a"),
        json={
            "hive_name": "Hive 5",
            "episode_type": "queen_confirmed_visual",
            "severity": "low",
            "summary": "Marked queen spotted laying eggs cleanly.",
        },
    )
    assert q_ep.status_code == 201, q_ep.text

    q_eval = client.post(
        "/api/v1/watchdog/evaluate",
        headers=_headers("token-user-a"),
        json={
            "hive_name": "Hive 5",
            "acoustic_peak_hz": 180.0,
            "acoustic_event": "queenless",
            "force": True,
        },
    )
    assert q_eval.status_code == 200, q_eval.text
    assert q_eval.json()["suppressed_queen_confirmed_7d"] is True
    assert not any(a["alert_type"] == "queenless_risk" for a in q_eval.json()["alerts"])

    # 3. Hive 7 Varroa 14-day follow-up memory -> backdate & sweep nudges
    v_ep = client.post(
        "/api/v1/watchdog/episodes",
        headers=_headers("token-user-a"),
        json={
            "hive_name": "Hive 7",
            "episode_type": "varroa_elevated",
            "severity": "high",
            "summary": "FrameSense detected 4.5 Varroa mites per 100 bees.",
        },
    )
    assert v_ep.status_code == 201, v_ep.text
    ep_obj = v_ep.json().get("episode") or v_ep.json()
    ep_id = ep_obj["id"]
    assert ep_obj["followup_status"] == "scheduled"
    assert ep_obj["followup_due_at"] is not None

    # Backdate due_at to 1 hour ago in memory and run followup sweep
    past_iso = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    for row in wd_mod._MEM_HIVE_EPISODES["user-5p-a"]:
        if row["id"] == ep_id:
            row["followup_due_at"] = past_iso

    sweep = client.post("/api/v1/watchdog/check-followups", headers=_headers("token-user-a"))
    assert sweep.status_code == 200, sweep.text
    assert sweep.json()["nudged"] == 1
    assert "Hive 7" in sweep.json()["results"][0]["prompt"]

    # 4. One-tap Watchdog button actions (Full Metrics, Log Inspection, Call Field Officer)
    a1 = client.post(
        "/api/v1/watchdog/action",
        headers=_headers("token-user-a"),
        json={"action_id": "wd_full_metrics:Hive 12"},
    )
    assert a1.status_code == 200 and a1.json()["ok"] is True
    assert "Hive 12" in a1.json()["reply"]

    a2 = client.post(
        "/api/v1/watchdog/action",
        headers=_headers("token-user-a"),
        json={"action_id": "wd_log_inspection:Hive 12"},
    )
    assert a2.status_code == 200 and a2.json()["ok"] is True

    a3 = client.post(
        "/api/v1/watchdog/action",
        headers=_headers("token-user-a"),
        json={"action_id": "wd_call_officer:Hive 12"},
    )
    assert a3.status_code == 200 and a3.json()["ok"] is True
    assert a3.json()["escalation_id"]
    assert len(tools_mod._MEM_ESCALATIONS.get("user-5p-a", [])) >= 1


# ============================================================================
# Pillar (5): CEBA Kitchen (RBAC, LoRaWAN/MQTT Ingest, 5 Crop Packs, Hooks)
# ============================================================================


def test_pillar5_ceba_kitchen_rbac_telemetry_crop_packs_and_hooks(monkeypatch) -> None:
    client = _make_client()
    _install_auth(monkeypatch)

    # 1. Scoped RBAC keys: viewer key gets 403 on telemetry ingest, developer key succeeds, revoked gets 401
    k_viewer = client.post(
        "/api/v1/messaging/webhook-keys",
        headers=_headers("token-user-a"),
        json={"label": "ReadOnly Monitor", "role": "viewer"},
    )
    assert k_viewer.status_code == 201, k_viewer.text
    viewer_secret = k_viewer.json()["api_key"]
    assert k_viewer.json()["key"]["role"] == "viewer"

    k_dev = client.post(
        "/api/v1/messaging/webhook-keys",
        headers=_headers("token-user-a"),
        json={"label": "LoRaWAN Gateway", "role": "developer"},
    )
    assert k_dev.status_code == 201, k_dev.text
    dev_secret = k_dev.json()["api_key"]
    dev_key_id = k_dev.json()["key"]["id"]

    # Viewer forbidden from telemetry ingestion (403)
    forb = client.post(
        "/api/v1/kitchen/ingest/telemetry",
        headers={"X-CEBA-Webhook-Key": viewer_secret},
        json={"device_uid": "LORAWAN-01", "weight_delta_24h_kg": -0.9},
    )
    assert forb.status_code == 403

    # 2. List all 5 versioned crop packs & deploy avocado pack across 2 blocks
    packs_res = client.get("/api/v1/kitchen/crop-packs", headers=_headers("token-user-a"))
    assert packs_res.status_code == 200
    pack_crops = {p["crop"] for p in packs_res.json()["crop_packs"]}
    assert pack_crops == {"avocado", "macadamia", "coffee", "sunflower", "melons"}

    dep_res = client.post(
        "/api/v1/kitchen/crop-packs/avocado_pollination_v1/deploy",
        headers=_headers("token-user-a"),
        json={"farm_blocks": ["Block A", "Block B"], "channel_preference": "whatsapp"},
    )
    assert dep_res.status_code == 200, dep_res.text
    assert dep_res.json()["installed_count"] == 6  # 3 rules x 2 blocks

    # 3. Register LoRaWAN device & ingest TTN telemetry with developer key
    dev_reg = client.post(
        "/api/v1/kitchen/devices",
        headers={"Authorization": f"Bearer {dev_secret}"},
        json={
            "device_uid": "ttn-hive-12",
            "name": "Block B ApiSense Scale",
            "protocol": "lorawan",
            "device_type": "hive_scale",
            "hive_name": "Hive 12",
            "farm_block": "Block B",
        },
    )
    assert dev_reg.status_code == 201, dev_reg.text

    ing_res = client.post(
        "/api/v1/kitchen/ingest/telemetry",
        headers={"X-CEBA-Webhook-Key": dev_secret},
        json={
            "protocol": "lorawan",
            "end_device_ids": {"device_id": "ttn-hive-12"},
            "uplink_message": {
                "decoded_payload": {
                    "hive_name": "Hive 12",
                    "farm_block": "Block B",
                    "weight_kg": 29.4,
                    "weight_delta_24h_kg": -1.3,
                    "brood_temp_c": 31.6,
                    "brood_temp_swing_c": 3.0,
                    "foraging_activity_index": 0.35,
                    "bloom_stage": "peak",
                }
            },
        },
    )
    assert ing_res.status_code == 200, ing_res.text
    ing_data = ing_res.json()
    assert ing_data["sensors_connected"] is True
    assert len(ing_data["matched_recipes"]) >= 1
    assert ing_data["watchdog"]["alert_count"] >= 1

    # Revoke developer key -> 401 on subsequent ingest
    rev = client.delete(
        f"/api/v1/messaging/webhook-keys/{dev_key_id}",
        headers=_headers("token-user-a"),
    )
    assert rev.status_code == 200
    after_rev = client.post(
        "/api/v1/kitchen/ingest/telemetry",
        headers={"X-CEBA-Webhook-Key": dev_secret},
        json={"device_uid": "ttn-hive-12", "weight_kg": 30.0},
    )
    assert after_rev.status_code == 401

    # 4. Traceability QR batch (50/50 + <18.5% moisture), ERP SSRF block + signed dry-run, M-Pesa payout dry-run
    qr_bad = client.post(
        "/api/v1/kitchen/hooks/dispatch",
        headers=_headers("token-user-a"),
        json={"hook_type": "qr_traceability_batch", "weight_kg": 18.0, "moisture_pct": 19.2},
    )
    assert qr_bad.status_code == 400

    qr_ok = client.post(
        "/api/v1/kitchen/hooks/dispatch",
        headers=_headers("token-user-a"),
        json={
            "hook_type": "qr_traceability_batch",
            "weight_kg": 24.5,
            "moisture_pct": 17.2,
            "floral_source": "Avocado Blossom",
        },
    )
    assert qr_ok.status_code == 200, qr_ok.text
    assert qr_ok.json()["batch_code"].startswith("BEE-")
    assert qr_ok.json()["left_for_bees_kg"] == 24.5
    assert len(qr_ok.json()["integrity_digest"]) == 64

    erp_ssrf = client.post(
        "/api/v1/kitchen/hooks/dispatch",
        headers=_headers("token-user-a"),
        json={
            "hook_type": "erp_inventory_sync",
            "target_url": "http://127.0.0.1:8080/internal",
            "data": {"batch": "BEE-1"},
        },
    )
    assert erp_ssrf.status_code == 400

    erp_dry = client.post(
        "/api/v1/kitchen/hooks/dispatch",
        headers=_headers("token-user-a"),
        json={
            "hook_type": "erp_inventory_sync",
            "target_url": "https://erp.example.com/webhooks/beeyield",
            "data": {"batch": qr_ok.json()["batch_code"], "weight_kg": 24.5},
            "live_dispatch": False,
        },
    )
    assert erp_dry.status_code == 200, erp_dry.text
    assert erp_dry.json()["status"] == "dry_run"
    assert erp_dry.json()["x_ceba_signature"].startswith("sha256=")

    mpesa_dry = client.post(
        "/api/v1/kitchen/hooks/dispatch",
        headers=_headers("token-user-a"),
        json={
            "hook_type": "mpesa_payout_trigger",
            "weight_kg": 24.5,
            "moisture_pct": 17.2,
            "phone_e164": "+254712345678",
            "rate_kes_per_kg": 650,
            "live_dispatch": False,
        },
    )
    assert mpesa_dry.status_code == 200, mpesa_dry.text
    assert mpesa_dry.json()["status"] == "dry_run"
    assert mpesa_dry.json()["payout_kes"] == pytest.approx(15925.0)
