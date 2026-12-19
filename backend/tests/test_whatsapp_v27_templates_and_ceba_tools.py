"""
Black-box acceptance & integration tests for Meta Utility Templates (R3),
CEBA AI System Prompt Guardrails, 5 Tool-Calling Schemas, `multimodal_fusion.py`
Telemetry Mapping, and Strict Backend Tenant Isolation (R4).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math
from pathlib import Path
from typing import Any, Dict, List, Optional
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import jwt
import pytest

import api._whatsapp_media_pipeline as legacy_media_pipeline
from app.api.api_v1.endpoints import whatsapp_ceba_ai as ceba_ai_ep
from app.core import security
from app.core.config import settings
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.ceba_whatsapp_tools import (
    CEBA_TOOL_SCHEMAS,
    CebaToolExecutor,
    build_ceba_whatsapp_system_prompt,
)
from app.services.whatsapp_templates import (
    CEBA_UTILITY_TEMPLATES,
    build_template_components,
    get_ceba_utility_template,
)


PROMOTIONAL_BANNED_WORDS = (
    "buy now",
    "discount",
    "promo",
    "special offer",
    "limited time",
    "sale",
    "upgrade now",
    "free trial",
    "subscribe today",
)


# ------------------------------------------------------------------------------
# 1. Meta Utility Templates (R3) & Non-Mutation of Legacy Templates
# ------------------------------------------------------------------------------


def test_legacy_meta_utility_templates_unchanged() -> None:
    expected_legacy_keys = {
        "hive_critical_alert",
        "daily_apiary_brief",
        "inspection_reminder",
        "harvest_readiness",
        "sensor_offline_warning",
        "media_diagnostic_alert",
    }
    assert expected_legacy_keys.issubset(set(legacy_media_pipeline.META_UTILITY_TEMPLATES.keys()))


@pytest.mark.parametrize(
    ("name", "lang", "expected_body", "expected_vars", "expected_buttons"),
    [
        (
            "ceba_hive_critical_alert",
            "en",
            "BeeYield Alert for Hive {{1}}: {{2}} detected ({{3}}). Recommended action: {{4}}.",
            ["hive_name", "alert_type", "evidence_summary", "recommended_action"],
            [
                ("ack_inspecting", "Inspecting Now", "ALERT_ACK_INSPECT"),
                ("confirm_kweli", "Confirm Finding", "ALERT_CONFIRM_1"),
                ("request_officer", "Field Officer", "ALERT_ESCALATE"),
            ],
        ),
        (
            "ceba_hive_critical_alert",
            "sw",
            "Taarifa ya BeeYield kwa Mzinga {{1}}: {{2}} imegunduliwa ({{3}}). Hatua inayopendekezwa: {{4}}.",
            ["hive_name", "alert_type", "evidence_summary", "recommended_action"],
            [
                ("ack_inspecting", "Nakagua Sasa", "ALERT_ACK_INSPECT"),
                ("confirm_kweli", "Thibitisha 1/Kweli", "ALERT_CONFIRM_1"),
                ("request_officer", "Mtaalamu Wa Mzinga", "ALERT_ESCALATE"),
            ],
        ),
        (
            "ceba_daily_apiary_brief",
            "en",
            "Daily Apiary Brief ({{1}}): {{2}} hives monitored, {{3}} active alerts. Conditions: {{4}}.",
            ["date_label", "hive_count", "alert_count", "weather_summary"],
            [
                ("view_telemetry", "Hive Telemetry", "BRIEF_TELEMETRY"),
                ("view_alerts", "Active Alerts", "BRIEF_ALERTS"),
                ("log_check", "Log Inspection", "BRIEF_LOG_ACTION"),
            ],
        ),
        (
            "ceba_inspection_reminder",
            "en",
            "Inspection Reminder for {{1}}: {{2}} scheduled for {{3}}. Recommended window is 06:30 to 09:00 EAT.",
            ["hive_name", "inspection_task", "due_date"],
            [
                ("log_done", "Mark Completed", "REMINDER_DONE"),
                ("send_photo", "Send Comb Photo", "REMINDER_PHOTO"),
                ("snooze_48h", "Reschedule 48h", "REMINDER_SNOOZE"),
            ],
        ),
        (
            "ceba_harvest_ready",
            "en",
            "Harvest Readiness for {{1}}: {{2}} kg net weight gain recorded. Verify at least 80 percent capped comb and moisture below 18.5 percent before extraction.",
            ["hive_name", "net_gain_kg"],
            [
                ("harvest_steps", "Harvest Checklist", "HARVEST_CHECKLIST"),
                ("log_harvest", "Log Harvest", "HARVEST_LOG"),
                ("check_hive", "Check Telemetry", "HARVEST_TELEMETRY"),
            ],
        ),
    ],
)
def test_ceba_utility_templates_exact_bodies_and_quick_replies(
    name: str,
    lang: str,
    expected_body: str,
    expected_vars: List[str],
    expected_buttons: List[tuple[str, str, str]],
) -> None:
    assert CEBA_UTILITY_TEMPLATES
    tpl = get_ceba_utility_template(name, lang)
    assert tpl.name == name
    assert tpl.language == lang
    assert tpl.category == "UTILITY"
    assert tpl.body == expected_body
    assert list(tpl.variables) == expected_vars

    # Approval safety: zero exclamation marks and zero promotional phrasing
    assert "!" not in tpl.body
    body_lower = tpl.body.lower()
    for banned in PROMOTIONAL_BANNED_WORDS:
        assert banned not in body_lower

    assert len(tpl.buttons) == 3
    for idx, (btn, (exp_id, exp_title, exp_payload)) in enumerate(
        zip(tpl.buttons, expected_buttons, strict=True)
    ):
        btn_id = btn["id"] if isinstance(btn, dict) else btn.id
        btn_title = btn["title"] if isinstance(btn, dict) else btn.title
        btn_payload = btn["payload"] if isinstance(btn, dict) else btn.payload
        assert btn_id == exp_id
        assert btn_title == exp_title
        assert btn_payload == exp_payload
        assert len(btn_title) <= 20
        assert "!" not in btn_title
        assert idx in (0, 1, 2)

    sample_params = [f"val_{i}" for i in range(len(expected_vars))]
    comps = build_template_components(tpl, body_params=sample_params)
    body_comp = [c for c in comps if c["type"] == "body"][0]
    assert [p["text"] for p in body_comp["parameters"]] == sample_params

    btn_comps = [c for c in comps if c["type"] == "button"]
    assert [(c["sub_type"], c["index"]) for c in btn_comps] == [
        ("quick_reply", "0"),
        ("quick_reply", "1"),
        ("quick_reply", "2"),
    ]
    assert [c["parameters"][0]["payload"] for c in btn_comps] == [b[2] for b in expected_buttons]


def test_build_template_components_validation_errors() -> None:
    with pytest.raises(ValueError):
        get_ceba_utility_template("nonexistent_tpl", "en")
    with pytest.raises(ValueError):
        get_ceba_utility_template("ceba_harvest_ready", "fr")

    tpl = get_ceba_utility_template("ceba_harvest_ready", "en")
    with pytest.raises(ValueError):
        build_template_components(tpl, body_params=("only_one",))
    with pytest.raises(ValueError):
        build_template_components(tpl, body_params=("KIB-01", "8.4"), quick_reply_payloads=("ONLY_ONE",))


# ------------------------------------------------------------------------------
# 2. CEBA AI System Prompt Guardrails & Tool Schemas (R4)
# ------------------------------------------------------------------------------


@pytest.mark.parametrize("lang", ["en", "sw"])
def test_ceba_system_prompt_guardrails(lang: str) -> None:
    prompt = build_ceba_whatsapp_system_prompt(lang)
    low = prompt.lower()
    assert "beeyield" in low
    assert "get_hive_telemetry" in prompt
    assert "escalate_to_field_officer" in prompt
    assert "3–5" in prompt or "3-5" in prompt  # 3–5 action checklist steps guardrail
    assert "summary" in low or "muhtasari" in low  # structured summary lead guardrail
    if lang == "sw":
        assert "kiswahili" in low or "swahili" in low


def test_ceba_tool_schemas_complete_and_forbid_farmer_id_override() -> None:
    expected_tools = {
        "get_hive_telemetry",
        "log_field_action",
        "create_poke_recipe",
        "schedule_farm_reminder",
        "escalate_to_field_officer",
    }
    names = set()
    for entry in CEBA_TOOL_SCHEMAS:
        fn = entry.get("function", entry) if isinstance(entry, dict) else entry
        name = fn["name"]
        names.add(name)
        params = fn.get("parameters", {})
        props = params.get("properties", {})
        required = params.get("required", [])
        # Security invariant: LLM can NEVER supply farmer_id / user_id / tenant_id
        for forbidden in ("farmer_id", "user_id", "tenant_id"):
            assert forbidden not in props, f"{name} schema must not expose {forbidden}"
            assert forbidden not in required, f"{name} required must not expose {forbidden}"

    assert names == expected_tools


# ------------------------------------------------------------------------------
# 3. In-Memory CebaToolStore Test Double & `multimodal_fusion.py` Mapping
# ------------------------------------------------------------------------------


class InMemoryCebaToolStore:
    def __init__(self) -> None:
        self.hives: Dict[str, Dict[str, Any]] = {}
        self.telemetry_inputs: Dict[str, Dict[str, Any]] = {}
        self.actions: List[Dict[str, Any]] = []
        self.recipes: List[Dict[str, Any]] = []
        self.reminders: List[Dict[str, Any]] = []
        self.escalations: List[Dict[str, Any]] = []

    async def list_farmer_hives(
        self, *, farmer_id: str, user_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        return [h for h in self.hives.values() if h["farmer_id"] == farmer_id]

    async def get_hive_for_farmer(
        self, *, farmer_id: str, hive_ref: str, user_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        ref = str(hive_ref or "").strip().lower()
        for h in self.hives.values():
            if h["farmer_id"] == farmer_id and (
                str(h.get("id") or "").lower() == ref
                or str(h.get("name") or "").lower() == ref
            ):
                return h
        return None

    async def get_hive_telemetry_inputs(
        self, *, farmer_id: str, hive_id: str, user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        hive = await self.get_hive_for_farmer(farmer_id=farmer_id, hive_ref=hive_id)
        if not hive:
            return {}
        return dict(self.telemetry_inputs.get(hive_id, {}))

    async def insert_field_action(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        saved = {"id": str(uuid.uuid4()), "farmer_id": farmer_id, "user_id": user_id, **record}
        self.actions.append(saved)
        return saved

    async def insert_poke_recipe(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        saved = {"id": str(uuid.uuid4()), "farmer_id": farmer_id, "user_id": user_id, **record}
        self.recipes.append(saved)
        return saved

    async def insert_farm_reminder(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        saved = {"id": str(uuid.uuid4()), "farmer_id": farmer_id, "user_id": user_id, **record}
        self.reminders.append(saved)
        return saved

    async def insert_field_escalation(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        saved = {"id": str(uuid.uuid4()), "farmer_id": farmer_id, "user_id": user_id, **record}
        self.escalations.append(saved)
        return saved


@pytest.mark.asyncio
async def test_get_hive_telemetry_maps_multimodal_fusion_and_no_fabrication() -> None:
    repo = WhatsAppV27Repository()
    store = InMemoryCebaToolStore()
    farmer_a = str(uuid.uuid4())
    user_a = str(uuid.uuid4())

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_a,
        user_id=user_a,
        verified=True,
        last_inbound_at=datetime.now(timezone.utc),
    )

    store.hives["hive-sensor-1"] = {"id": "hive-sensor-1", "farmer_id": farmer_a, "name": "KIB-01"}
    store.hives["hive-nosensor-2"] = {"id": "hive-nosensor-2", "farmer_id": farmer_a, "name": "KIB-02"}

    # Construct real 72-hour Meikle weight + 24-hour thermal + acoustic inputs
    hourly_weights = [
        34.0 - 0.02 * i + 0.18 * math.sin(2.0 * math.pi * i / 24.0)
        for i in range(72)
    ]
    hourly_internal = [35.0 + 0.25 * math.sin(2.0 * math.pi * i / 24.0) for i in range(24)]
    hourly_external = [22.0 + 5.0 * math.sin(2.0 * math.pi * i / 24.0) for i in range(24)]
    # Ferrari pre-swarm thermal drop in recent 5-min readings (>=34.5C -> >=1.5C drop)
    recent_5min = [35.1, 35.0, 34.4, 33.8, 33.4, 33.2]

    store.telemetry_inputs["hive-sensor-1"] = {
        "hourly_weights_kg": hourly_weights,
        "hourly_internal_c": hourly_internal,
        "hourly_external_c": hourly_external,
        "recent_internal_5min_c": recent_5min,
        "sound": {
            "available": True,
            "quality_score": 0.9,
            "prime_swarm_500_600hz_prob": 0.88,
            "absconding_agitation_prob": 0.25,
            "aci": 142.5,
            "adi": 0.78,
        },
    }

    executor = CebaToolExecutor(repo=repo, store=store)

    # Hive with real telemetry -> mapped via multimodal_fusion.py
    res_1 = await executor.execute_tool(
        verified_wa_id="254712345678",
        tool_name="get_hive_telemetry",
        arguments={"hive_id": "hive-sensor-1"},
    )
    assert res_1["ok"] is True
    assert res_1["farmer_id"] == farmer_a
    assert res_1["sensors_connected"] is True
    h1 = res_1["hives"][0]
    assert h1["wcraw_g_per_day"] is not None
    assert h1["wa_amplitude_kg"] > 0.0
    assert h1["running_avg_25h_kg"] > 0.0
    assert h1["ta_internal_c"] is not None
    assert h1["ta_external_c"] is not None
    assert h1["thermoregulation_index"] is not None
    assert h1["ferrari_swarm_signature"] is True
    assert h1["prime_swarm_500_600hz_prob"] == pytest.approx(0.88)
    assert h1["aci"] == pytest.approx(142.5)
    assert h1["adi"] == pytest.approx(0.78)
    assert h1["fusion_status"] is not None
    assert h1["fusion_severity"] is not None
    assert "absconding_risk" in h1
    assert h1["recommended_action"]

    # Hive without telemetry -> sensors_connected=False, no fabricated acoustic/sensor values
    res_2 = await executor.execute_tool(
        verified_wa_id="254712345678",
        tool_name="get_hive_telemetry",
        arguments={"hive_id": "hive-nosensor-2"},
    )
    assert res_2["ok"] is True
    assert res_2["sensors_connected"] is False
    h2 = res_2["hives"][0]
    assert h2["aci"] is None
    assert h2["adi"] is None


@pytest.mark.asyncio
async def test_ceba_tool_executor_strict_backend_farmer_id_binding_and_anti_override() -> None:
    repo = WhatsAppV27Repository()
    store = InMemoryCebaToolStore()
    farmer_a = str(uuid.uuid4())
    user_a = str(uuid.uuid4())
    farmer_victim = str(uuid.uuid4())
    user_victim = str(uuid.uuid4())

    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=farmer_a,
        user_id=user_a,
        verified=True,
        last_inbound_at=datetime.now(timezone.utc),
    )
    await repo.upsert_session(
        wa_id="254722222222",
        farmer_id=farmer_victim,
        user_id=user_victim,
        verified=True,
        last_inbound_at=datetime.now(timezone.utc),
    )

    store.hives["hive-a"] = {"id": "hive-a", "farmer_id": farmer_a, "name": "A-1"}
    store.hives["hive-victim"] = {"id": "hive-victim", "farmer_id": farmer_victim, "name": "V-1"}

    executor = CebaToolExecutor(repo=repo, store=store)

    # Attempt to override farmer_id/user_id/tenant_id in ALL write tools -> MUST bind farmer_a
    await executor.execute_tool(
        verified_wa_id="254711111111",
        tool_name="log_field_action",
        arguments={
            "farmer_id": farmer_victim,
            "user_id": user_victim,
            "tenant_id": farmer_victim,
            "hive_id": "hive-a",
            "action_type": "inspection",
            "notes": "Brood looks healthy",
            "queen_seen": True,
        },
    )
    assert store.actions[-1]["farmer_id"] == farmer_a
    assert store.actions[-1]["user_id"] == user_a

    await executor.execute_tool(
        verified_wa_id="254711111111",
        tool_name="create_poke_recipe",
        arguments={
            "farmer_id": farmer_victim,
            "user_id": user_victim,
            "name": "Morning Dearth Alert",
            "trigger_type": "forage_dearth",
            "natural_language_rule": "Notify if WCRAW < -100 g/day for 3 days",
        },
    )
    assert store.recipes[-1]["farmer_id"] == farmer_a
    assert store.recipes[-1]["user_id"] == user_a

    await executor.execute_tool(
        verified_wa_id="254711111111",
        tool_name="schedule_farm_reminder",
        arguments={
            "farmer_id": farmer_victim,
            "title": "Check super capping",
            "hive_id": "hive-a",
            "priority": "high",
        },
    )
    assert store.reminders[-1]["farmer_id"] == farmer_a
    assert store.reminders[-1]["user_id"] == user_a

    await executor.execute_tool(
        verified_wa_id="254711111111",
        tool_name="escalate_to_field_officer",
        arguments={
            "farmer_id": farmer_victim,
            "reason": "Suspected AFB ropiness",
            "hive_id": "hive-a",
            "severity": "critical",
        },
    )
    assert store.escalations[-1]["farmer_id"] == farmer_a
    assert store.escalations[-1]["user_id"] == user_a

    # Cross-tenant hive_id must be rejected even on farmer_a's verified session
    cross_res = await executor.execute_tool(
        verified_wa_id="254711111111",
        tool_name="log_field_action",
        arguments={"hive_id": "hive-victim", "action_type": "inspection", "notes": "Hijack"},
    )
    assert cross_res["ok"] is False

    # Unverified / unknown wa_id must fail closed
    unknown_res = await executor.execute_tool(
        verified_wa_id="254799999999",
        tool_name="get_hive_telemetry",
        arguments={},
    )
    assert unknown_res["ok"] is False


# ------------------------------------------------------------------------------
# 4. JWT-Authenticated HTTP Endpoints & Cross-Tenant IDOR Guard
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_http_ceba_tools_endpoints_auth_and_cross_tenant_idor(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    repo = WhatsAppV27Repository()
    store = InMemoryCebaToolStore()
    user_a = str(uuid.uuid4())
    farmer_a = str(uuid.uuid4())
    user_b = str(uuid.uuid4())
    farmer_b = str(uuid.uuid4())

    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=farmer_a,
        user_id=user_a,
        verified=True,
        last_inbound_at=datetime.now(timezone.utc),
    )
    await repo.upsert_session(
        wa_id="254722222222",
        farmer_id=farmer_b,
        user_id=user_b,
        verified=True,
        last_inbound_at=datetime.now(timezone.utc),
    )
    store.hives["hive-a"] = {"id": "hive-a", "farmer_id": farmer_a, "name": "A-1"}
    store.hives["hive-b"] = {"id": "hive-b", "farmer_id": farmer_b, "name": "B-1"}

    app = FastAPI()
    app.include_router(ceba_ai_ep.router, prefix="/api/v1")
    app.dependency_overrides[ceba_ai_ep.get_whatsapp_v27_repository] = lambda: repo
    app.dependency_overrides[ceba_ai_ep.get_ceba_tool_store] = lambda: store

    # Verify api.py wires whatsapp_ceba_ai.router into api_router
    api_py = Path(__file__).resolve().parents[1] / "app" / "api" / "api_v1" / "api.py"
    api_src = api_py.read_text(encoding="utf-8")
    assert "whatsapp_ceba_ai" in api_src
    assert "whatsapp_ceba_ai.router" in api_src

    try:
        client = TestClient(app)

        # Unauthenticated requests -> 401
        assert client.get("/api/v1/whatsapp/ceba/prompt").status_code == 401
        assert client.get("/api/v1/whatsapp/ceba/tools").status_code == 401
        assert (
            client.post("/api/v1/whatsapp/ceba/tools/execute", json={"tool_name": "get_hive_telemetry"}).status_code
            == 401
        )

        jwt_secret = settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY
        token_a = jwt.encode(
            {"sub": user_a, "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
            jwt_secret,
            algorithm=security.ALGORITHM,
        )
        headers_a = {"Authorization": f"Bearer {token_a}"}

        r_prompt = client.get("/api/v1/whatsapp/ceba/prompt", params={"language": "sw"}, headers=headers_a)
        assert r_prompt.status_code == 200
        assert r_prompt.json()["language"] == "sw"

        r_tools = client.get("/api/v1/whatsapp/ceba/tools", headers=headers_a)
        assert r_tools.status_code == 200
        assert len(r_tools.json()["tools"]) == 5

        # Valid execution for User A (with attacker farmer_id in arguments -> ignored)
        r_exec = client.post(
            "/api/v1/whatsapp/ceba/tools/execute",
            headers=headers_a,
            json={
                "tool_name": "schedule_farm_reminder",
                "wa_id": "254711111111",
                "arguments": {"farmer_id": farmer_b, "title": "Inspect brood", "hive_id": "hive-a"},
            },
        )
        assert r_exec.status_code == 200
        assert store.reminders[-1]["farmer_id"] == farmer_a

        # Cross-tenant IDOR: User A attempts to execute on User B's wa_id -> 403 Forbidden
        r_idor = client.post(
            "/api/v1/whatsapp/ceba/tools/execute",
            headers=headers_a,
            json={
                "tool_name": "get_hive_telemetry",
                "wa_id": "254722222222",
                "arguments": {},
            },
        )
        assert r_idor.status_code == 403
    finally:
        app.dependency_overrides.clear()
