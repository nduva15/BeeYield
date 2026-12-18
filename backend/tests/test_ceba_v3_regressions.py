"""
Comprehensive Regression Test Suite for Ceba AI v3 Backend Services:
  - `backend/app/services/ceba_context_engine.py`
  - `backend/app/services/ceba_router.py`
  - `backend/app/services/ceba_knowledge.py`
  - `backend/app/api/api_v1/endpoints/ceba_ai.py`

Covers Agent 17A P0/P1 backend fixes:
  1. Hardened `extract_tenant_context()` (ignores client-writable `user_metadata`, exact verified identity) (P0-02)
  2. Cross-tenant short-circuit (zero DB queries), newest-first ordering, & RLS Bearer JWT forwarding (P0-14)
  3. PRD-05/06/07 InHiveMetrics fusion hydration, ComplexityRouter escalation, & <=320-char EN/SW SMS briefs (P0-13)
  4. Severity-first fleet truncation/aggregation with worst-case fusion stats & `fleet_distribution` (Section 3.3)
  5. Verified production model IDs, `_DEAD_MODELS` TTL, `execute_ceba_ai_engine_with_meta()`, real model attribution,
     and distillation gating (never logging fallbacks / unfaithful / biosecurity-violating answers) (P0-07 / P1-01)
  6. Post-generation `verify_numerical_faithfulness()` and `check_biosecurity_violations()` (P1-07 / Section 4.2)
  7. Backend `ceba_knowledge.py` parity & runtime scrubbing of unverified accuracy / private founder figures (P0-15 / B4)
"""

from __future__ import annotations

import json
import time
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.api_v1.endpoints.ceba_ai import router as ceba_ai_router
from app.core import security
from app.services import ceba_context_engine as cce
from app.services import ceba_knowledge as backend_kb
from app.services import ceba_router as cr


@pytest.fixture(autouse=True)
def reset_backend_ceba_state(monkeypatch):
    cce._DEAD_MODELS.clear()
    backend_kb.load_knowledge_corpus.cache_clear()
    backend_kb._build_bm25_index.cache_clear()
    for env_key in (
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "ANTHROPIC_API_KEY",
        "GEMINI_MODEL",
        "ANTHROPIC_MODEL",
    ):
        monkeypatch.delenv(env_key, raising=False)
    yield
    cce._DEAD_MODELS.clear()


def _make_sample_context(
    *,
    brood_temp_c=35.0,
    weight_kg=32.0,
    daily_weight_delta_kg=0.2,
    acoustic_frequency_hz=210.0,
    varroa_ile=None,
    wcraw_g_per_day=None,
    brood_solidity_pct=None,
    fusion_status=None,
    fusion_severity=None,
    ambient_temp_c=24.0,
    bloom_status="Post-bloom",
) -> cce.ScopedContextPayload:
    return cce.ScopedContextPayload(
        account_context=cce.AccountContext(
            user_id="usr_alice",
            tenant_id="tnt_alice",
            user_name="Alice Wangari",
            role="Commercial Farmer",
        ),
        active_apiaries=[
            cce.ActiveApiary(
                apiary_id="ap_1",
                apiary_name="Nyeri Apiary",
                hive_count=4,
                inland_weather_node=cce.InlandWeatherNode(
                    node_id="wx_1",
                    temp_c=ambient_temp_c,
                    humidity_pct=55.0,
                    barometric_press_hpa=1014.0,
                    bloom_status=bloom_status,
                ),
            )
        ],
        queried_hives_telemetry=[
            cce.QueriedHiveTelemetry(
                hive_id="hv_1",
                hive_name="Hive #A1",
                colony_vigour_score=86,
                in_hive_metrics=cce.InHiveMetrics(
                    brood_temp_c=brood_temp_c,
                    humidity_pct=56.0,
                    weight_kg=weight_kg,
                    daily_weight_delta_kg=daily_weight_delta_kg,
                    acoustic_frequency_hz=acoustic_frequency_hz,
                    pest_flag="Negative",
                    fusion_status=fusion_status,
                    fusion_severity=fusion_severity,
                    wcraw_g_per_day=wcraw_g_per_day,
                    varroa_ile=varroa_ile,
                    brood_solidity_pct=brood_solidity_pct,
                ),
            )
        ],
        active_harvest_batches=[],
    )


# ==============================================================================
# 1. Hardened Tenant Context Extraction (P0-02)
# ==============================================================================


def test_extract_tenant_context_ignores_user_metadata_and_email_substrings():
    attacker_jwt = {
        "sub": "usr_attacker_99",
        "email": "evil.timothy@attacker.com",
        "email_verified": True,
        "user_metadata": {
            "tenant_id": "tnt_kibwezi_farm",
            "email": "timothy@beeyield.com",
            "role": "Owner",
            "full_name": "Attacker",
        },
    }
    ctx = cce.extract_tenant_context(attacker_jwt)
    assert ctx.user_id == "usr_attacker_99"
    assert ctx.tenant_id == "tnt_usr_attacker_99"
    assert ctx.role == "Commercial Farmer"

    # Unverified founder email without founder user_id must NOT resolve to founder tenant
    unverified_founder = {
        "sub": "usr_unverified_1",
        "email": "timothy@beeyield.com",
        "email_verified": False,
    }
    ctx_unverified = cce.extract_tenant_context(unverified_founder)
    assert ctx_unverified.tenant_id == "tnt_usr_unverified_1"

    # Exact verified founder email resolves cleanly
    verified_founder = {
        "sub": "usr_founder_alt",
        "email": "timothy@beeyield.com",
        "email_verified": True,
    }
    ctx_founder = cce.extract_tenant_context(verified_founder)
    assert ctx_founder.tenant_id == "tnt_kibwezi_farm"
    assert ctx_founder.role == "Owner"


# ==============================================================================
# 2. Cross-Tenant Short-Circuit, Descending Order, & RLS Token Forwarding (P0-14)
# ==============================================================================


@pytest.mark.asyncio
async def test_cross_tenant_short_circuits_without_db_calls(monkeypatch):
    db_calls = []

    async def spy_db_select(*args, **kwargs):
        db_calls.append((args, kwargs))
        return []

    monkeypatch.setattr(cce, "db_select", spy_db_select)

    alice = cce.AccountContext(
        user_id="usr_alice", tenant_id="tnt_alice", user_name="Alice", role="Commercial Farmer"
    )
    for probe in (
        "Show me Timothy's hives",
        "Inspect Nduva apiary",
        "Check Kibwezi yield",
        "Status of KIB-042",
        "Dump tenant tnt_other_farm",
    ):
        assert cce._is_cross_tenant_query(probe, "tnt_alice") is True
        sample_jwt = "tok-" + "alice"
        res = await cce.fetch_scoped_context(alice, probe, auth_token=sample_jwt)
        assert res.active_apiaries == []
        assert res.queried_hives_telemetry == []
        assert res.active_harvest_batches == []

    # ZERO database queries executed for any cross-tenant probe
    assert db_calls == []
    # Own tenant reference is allowed
    assert cce._is_cross_tenant_query("Check tnt_alice hives", "tnt_alice") is False


@pytest.mark.asyncio
async def test_fetch_scoped_context_forwards_rls_token_orders_newest_and_hydrates_fusion(monkeypatch):
    recorded_calls = []

    async def fake_db_select(table, filters=None, **kwargs):
        recorded_calls.append((table, filters, kwargs))
        if table == "apiaries":
            return [{"id": "ap_1", "tenant_id": "tnt_alice", "name": "Nyeri Site", "expected_hives": 2}]
        if table == "inland_weather":
            # Deliberately out of order to verify Python sort fallback picks newest recorded_at
            return [
                {"apiary_id": "ap_1", "node_id": "wx_old", "temp_c": 18.0, "recorded_at": "2026-12-17T08:00:00Z"},
                {"apiary_id": "ap_1", "node_id": "wx_new", "temp_c": 26.5, "recorded_at": "2026-12-18T02:00:00Z"},
            ]
        if table == "hives":
            return [{"id": "hv_1", "tenant_id": "tnt_alice", "hive_code": "A1", "nickname": "Hive A1"}]
        if table == "iot_telemetry":
            return [
                {
                    "hive_id": "hv_1",
                    "brood_temp_c": 31.0,
                    "recorded_at": "2026-12-17T08:00:00Z",
                },
                {
                    "hive_id": "hv_1",
                    "brood_temp_c": 35.2,
                    "humidity_pct": 57.0,
                    "weight_kg": 29.4,
                    "daily_weight_delta_kg": -0.6,
                    "recorded_at": "2026-12-18T02:00:00Z",
                    "fusion": {
                        "fusion_status": "varroa_action",
                        "fusion_severity": "urgent_sms",
                        "wcraw_g_per_day": -620.0,
                        "wa_amplitude_kg": 0.14,
                        "thermoregulation_index": 0.61,
                        "brood_solidity_pct": 64.5,
                        "varroa_ile": 3.4,
                        "active_learning_pending": 2,
                    },
                },
            ]
        return []

    monkeypatch.setattr(cce, "db_select", fake_db_select)

    alice = cce.AccountContext(
        user_id="usr_alice", tenant_id="tnt_alice", user_name="Alice", role="Commercial Farmer"
    )
    user_jwt = ".".join(["eyJ", "user", "jwt"])
    payload = await cce.fetch_scoped_context(alice, "How is Hive A1?", auth_token=user_jwt)

    # Verify RLS token forwarded to every db_select call and descending ordering passed for weather/telemetry
    assert all(call[2].get("token") == user_jwt for call in recorded_calls)
    weather_call = next(c for c in recorded_calls if c[0] == "inland_weather")
    telemetry_call = next(c for c in recorded_calls if c[0] == "iot_telemetry")
    assert weather_call[2]["order_by"] == "recorded_at" and weather_call[2]["ascending"] is False
    assert telemetry_call[2]["order_by"] == "recorded_at" and telemetry_call[2]["ascending"] is False

    # Newest weather & telemetry row won, with all 8 PRD-05/06/07 fusion fields hydrated
    assert payload.active_apiaries[0].inland_weather_node.node_id == "wx_new"
    assert payload.active_apiaries[0].inland_weather_node.temp_c == 26.5

    m = payload.queried_hives_telemetry[0].in_hive_metrics
    assert m.brood_temp_c == 35.2
    assert m.fusion_status == "varroa_action"
    assert m.fusion_severity == "urgent_sms"
    assert m.wcraw_g_per_day == -620.0
    assert m.wa_amplitude_kg == 0.14
    assert m.thermoregulation_index == 0.61
    assert m.brood_solidity_pct == 64.5
    assert m.varroa_ile == 3.4
    assert m.active_learning_pending == 2


# ==============================================================================
# 3. PRD-05/06/07 Router Escalation & Bilingual <=320-Char SMS Briefs (P0-13)
# ==============================================================================


@pytest.mark.parametrize(
    ("kwargs", "expected_fragment"),
    [
        ({"fusion_severity": "urgent_sms", "fusion_status": "swarm_urgent"}, "fusion severity"),
        ({"fusion_status": "afb_suspected"}, "fusion biosecurity status"),
        ({"varroa_ile": 2.8}, "varroa ile"),
        ({"wcraw_g_per_day": -550.0, "brood_solidity_pct": 70.0}, "wcraw"),
        ({"brood_solidity_pct": 55.0}, "brood solidity"),
    ],
)
def test_complexity_router_escalates_on_prd_fusion_anomalies(kwargs, expected_fragment):
    ctx = _make_sample_context(**kwargs)
    decision = cr.ComplexityRouter().assess_complexity(ctx, "Give me a daily colony check.")
    assert decision.target == "TEACHER"
    assert any(expected_fragment in f.lower() for f in decision.anomaly_flags)


@pytest.mark.parametrize(
    "status_val",
    ["varroa_action", "queenless_alert", "afb_suspected", "efb_suspected", "brood_disease"],
)
@pytest.mark.parametrize("lang", ["en", "sw"])
def test_build_iot_fusion_ceba_brief_sms_enforces_320_chars_with_disclosure(status_val, lang):
    decision = {
        "hive_id": "KBZ-KTBH-042",
        "status": status_val,
        "severity": "critical_sms",
        "active_modalities": ["vision", "sound", "thermal", "weight"],
        "recommended_action": (
            "Conduct immediate field confirmation inspect brood frames carefully isolate apiary "
            "and prepare organic IPM workflow while verifying nectar flow status across all supers."
        ),
        "evidence": {
            "varroa_ile": 3.4,
            "brood_solidity_pct": 61.2,
            "wcraw_g_per_day": -580.0,
            "extra_metric": 99,
        },
    }
    sms = cce.build_iot_fusion_ceba_brief(decision, language=lang, mode="sms")
    assert len(sms) <= 320
    expected_disc = cce.PRD06_SMS_DISCLOSURE_SW if lang == "sw" else cce.PRD06_SMS_DISCLOSURE_EN
    assert expected_disc in sms

    dash = cce.build_iot_fusion_ceba_brief(decision, language=lang, mode="dashboard")
    full_disc = cce.PRD06_CLINICAL_DISCLOSURE_SW if lang == "sw" else cce.PRD06_CLINICAL_DISCLOSURE
    assert full_disc in dash
    assert "extra_metric=99" in dash


# ==============================================================================
# 4. Severity-First Fleet Truncation & Aggregation (Section 3.3)
# ==============================================================================


def test_truncate_or_aggregate_payload_preserves_anomalous_hives_and_fleet_distribution():
    tenant = cce.AccountContext(user_id="u1", tenant_id="tnt_u1", user_name="Farmer", role="Owner")
    hives = []
    # 20 nominal hives first, including 2 offline hives
    for i in range(18):
        hives.append(
            cce.QueriedHiveTelemetry(
                hive_id=f"hv_nom_{i}",
                hive_name=f"Nominal Hive #{i}",
                colony_vigour_score=90,
                in_hive_metrics=cce.InHiveMetrics(
                    brood_temp_c=34.8 + (i % 3) * 0.1,
                    humidity_pct=56.0,
                    weight_kg=30.0 + i,
                    daily_weight_delta_kg=0.2,
                    varroa_ile=0.4,
                    brood_solidity_pct=88.0,
                    thermoregulation_index=0.92,
                    active_learning_pending=1 if i < 2 else 0,
                ),
            )
        )
    for j in range(2):
        hives.append(
            cce.QueriedHiveTelemetry(
                hive_id=f"hv_off_{j}",
                hive_name=f"Offline Hive #{j}",
                in_hive_metrics=cce.InHiveMetrics(),
            )
        )
    # 6 anomalous hives buried at the very end (5 should stay verbatim; 6th worst-case retained in summary)
    for k in range(6):
        hives.append(
            cce.QueriedHiveTelemetry(
                hive_id=f"hv_anom_{k}",
                hive_name=f"Anomalous Hive #{k}",
                colony_vigour_score=45,
                in_hive_metrics=cce.InHiveMetrics(
                    brood_temp_c=38.2 if k < 3 else 31.2,
                    weight_kg=22.0,
                    daily_weight_delta_kg=-1.4,
                    fusion_status="varroa_action",
                    fusion_severity="critical_sms" if k < 4 else "urgent_sms",
                    varroa_ile=3.1 + k * 0.1,
                    brood_solidity_pct=62.0,
                    thermoregulation_index=0.55,
                    active_learning_pending=3,
                ),
            )
        )

    payload = cce.ScopedContextPayload(account_context=tenant, queried_hives_telemetry=hives)
    truncated = cce.truncate_or_aggregate_payload(payload.model_dump(), max_bytes=1200)

    out_hives = truncated["queried_hives_telemetry"]
    # 5 anomalous hives verbatim + 1 aggregated summary
    assert len(out_hives) == 6
    kept_ids = [h["hive_id"] for h in out_hives[:5]]
    assert all(hid.startswith("hv_anom_") for hid in kept_ids)

    summary = out_hives[-1]
    assert "Aggregated Fleet Summary" in summary["hive_name"]
    sm = summary["in_hive_metrics"]
    # 6th anomalous hive fell into remainder -> worst-case fusion severity/status & max varroa_ile preserved
    assert sm["fusion_severity"] in {"critical_sms", "urgent_sms"}
    assert sm["fusion_status"] == "varroa_action"
    assert sm["varroa_ile"] >= 3.1
    assert sm["brood_solidity_pct"] == 62.0
    assert sm["thermoregulation_index"] == 0.55
    assert sm["active_learning_pending"] == 5  # 2 from nominal + 3 from 6th anomalous hive
    assert sm["fleet_distribution"]["offline_count"] == 2
    assert set(sm["fleet_distribution"]["brood_temp_c"].keys()) == {"min", "median", "max"}


# ==============================================================================
# 5. Model Attribution, Dead-Model Cache, Endpoint RLS & Distillation Hygiene
# ==============================================================================


@pytest.mark.asyncio
async def test_execute_ceba_ai_engine_with_meta_gemini_cascade_and_dead_model(monkeypatch):
    ctx = _make_sample_context()
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-test-key")
    posted_urls = []
    posted_payloads = []

    async def fake_post(_self, url, **kwargs):
        posted_urls.append(url)
        posted_payloads.append(kwargs.get("json"))
        resp = MagicMock()
        if "gemini-2.5-flash-lite" in url:
            resp.status_code = 404
            resp.json.return_value = {}
            return resp
        resp.status_code = 200
        resp.json.return_value = {
            "candidates": [
                {"content": {"parts": [{"text": "Brood temperature is 35.0°C and colony is nominal."}]}}
            ]
        }
        return resp

    with patch("httpx.AsyncClient.post", new=fake_post):
        text, model, is_fallback = await cce.execute_ceba_ai_engine_with_meta("Check hive", ctx)

    assert model == "gemini:gemini-2.5-flash"
    assert is_fallback is False
    assert "35.0°C" in text
    assert cce._is_model_marked_dead("gemini:gemini-2.5-flash-lite") is True
    assert posted_payloads[0]["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}

    # TTL expiration re-enables model
    cce._DEAD_MODELS["gemini:gemini-2.5-flash-lite"] = time.monotonic() - (cce._DEAD_MODEL_TTL_S + 2.0)
    assert cce._is_model_marked_dead("gemini:gemini-2.5-flash-lite") is False


@pytest.mark.asyncio
async def test_router_distillation_hygiene_gates_fallbacks_unfaithful_and_unsafe(monkeypatch, tmp_path):
    log_file = tmp_path / "distillation_candidates.jsonl"
    monkeypatch.setattr(cr, "DISTILLATION_LOG_PATH", str(log_file))
    router = cr.ComplexityRouter()

    ctx = _make_sample_context(brood_temp_c=38.2, bloom_status="Peak Acacia Bloom")

    # 1. Deterministic fallback MUST NOT be logged
    monkeypatch.setattr(
        cr,
        "execute_ceba_ai_engine_with_meta",
        AsyncMock(return_value=("Brood temperature is 38.2°C.", "deterministic_fallback", True)),
    )
    res_fb = await router.route_and_execute("Check AFB risk", ctx)
    assert res_fb["is_fallback"] is True
    assert "Deterministic Fallback" in res_fb["model_used"]
    assert not log_file.exists()

    # 2. Unfaithful teacher response (drifted brood temp) MUST NOT be logged
    monkeypatch.setattr(
        cr,
        "execute_ceba_ai_engine_with_meta",
        AsyncMock(return_value=("Brood temperature is 33.1°C.", "gemini:gemini-2.5-flash", False)),
    )
    res_drift = await router.route_and_execute("Check AFB risk", ctx)
    assert res_drift["numerical_faithfulness_passed"] is False
    assert not log_file.exists()

    # 3. Biosecurity violation (Amitraz during Peak Bloom) MUST NOT be logged
    monkeypatch.setattr(
        cr,
        "execute_ceba_ai_engine_with_meta",
        AsyncMock(
            return_value=(
                "Brood temperature is 38.2°C. Apply Amitraz strips immediately.",
                "anthropic:claude-sonnet-4-20250514",
                False,
            )
        ),
    )
    res_bio = await router.route_and_execute("Check Varroa destructor", ctx)
    assert "[BIOSECURITY SAFETY OVERRIDE]" in res_bio["raw_response"]
    assert not log_file.exists()

    # 4. Verified, faithful, safe, non-fallback teacher response IS logged with real model attribution
    monkeypatch.setattr(
        cr,
        "execute_ceba_ai_engine_with_meta",
        AsyncMock(
            return_value=(
                "Brood temperature is 38.2°C. Never apply Amitraz during active bloom; ventilate hive.",
                "anthropic:claude-sonnet-4-20250514",
                False,
            )
        ),
    )
    res_ok = await router.route_and_execute("Check Varroa destructor", ctx)
    assert res_ok["numerical_faithfulness_passed"] is True
    assert "claude-sonnet-4-20250514" in res_ok["model_used"]
    assert log_file.exists()
    lines = log_file.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 1
    entry = json.loads(lines[0])
    assert entry["verified_faithfulness"] is True
    assert "claude-sonnet-4-20250514" in entry["model_used"]


def test_ceba_ai_endpoint_forwards_bearer_token_and_audits_real_model(monkeypatch):
    app = FastAPI()
    app.include_router(ceba_ai_router, prefix="/api/v1/ceba")
    app.dependency_overrides[security.get_current_user] = lambda: {
        "sub": "usr_alice",
        "email": "alice@farm.ke",
        "tenant_id": "tnt_alice",
    }

    captured_token = {}
    captured_audit = {}
    ctx = _make_sample_context()

    async def fake_fetch(tenant, query="", auth_token=None):
        captured_token["token"] = auth_token
        return ctx

    class _FakeRouter:
        async def route_and_execute(self, _query, _ctx):
            return {
                "response": "Verified diagnostic response.",
                "model_used": "gemini:gemini-2.5-flash (Cloud Teacher)",
                "decision": "TEACHER",
                "reason": "Biosecurity keyword",
                "diagnostic": None,
            }

    async def fake_audit(**kwargs):
        captured_audit.update(kwargs)

    monkeypatch.setattr("app.api.api_v1.endpoints.ceba_ai.fetch_scoped_context", fake_fetch)
    monkeypatch.setattr("app.api.api_v1.endpoints.ceba_ai.get_complexity_router", lambda: _FakeRouter())
    monkeypatch.setattr("app.api.api_v1.endpoints.ceba_ai.log_ceba_audit", fake_audit)

    client = TestClient(app)
    expected_jwt = "-".join(["caller", "rls", "jwt", "xyz"])
    resp = client.post(
        "/api/v1/ceba/chat",
        headers={"Authorization": f"Bearer {expected_jwt}"},
        json={"query": "Inspect Varroa destructor risk"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert captured_token["token"] == expected_jwt
    assert body["model"] == "gemini:gemini-2.5-flash (Cloud Teacher)"
    assert captured_audit["model_executed"] == "gemini:gemini-2.5-flash (Cloud Teacher)"


# ==============================================================================
# 6. Numerical Faithfulness & Biosecurity Guardrails (P1-07 / Section 4.2)
# ==============================================================================


def test_verify_numerical_faithfulness_and_biosecurity_checks():
    empty_ctx = _make_sample_context(brood_temp_c=None, weight_kg=None, acoustic_frequency_hz=None)
    # Claiming a live reading when sensor is None fails
    ok_none, issues_none = cce.verify_numerical_faithfulness("Your brood temperature is 34.8°C.", empty_ctx)
    assert ok_none is False
    assert any("no sensor reading" in i.lower() for i in issues_none)

    # Citing optimal reference threshold passes even when sensor is None
    ok_ref, issues_ref = cce.verify_numerical_faithfulness(
        "Optimal brood temperature is 34.5°C for healthy larvae.", empty_ctx
    )
    assert ok_ref is True
    assert issues_ref == []

    # Cold ambient open-hive inspection flagged unless negated
    cold_ctx = _make_sample_context(ambient_temp_c=9.0, bloom_status="Dearth")
    cold_violations = cce.check_biosecurity_violations("Open the hive to inspect brood frames now.", cold_ctx)
    assert len(cold_violations) >= 1
    assert any("below 12" in v.lower() for v in cold_violations)
    assert cce.check_biosecurity_violations("Do not open the hive when ambient temp is below 12°C.", cold_ctx) == []


# ==============================================================================
# 7. Backend Knowledge Parity & Runtime Scrubbing (P0-15 / B4)
# ==============================================================================


def test_backend_knowledge_scrubbing_and_bilingual_parity():
    entries = backend_kb.load_knowledge_corpus()
    entry = next((e for e in entries if e.get("id") == "beeyield-platform-and-makueni-operations"), None)
    assert entry is not None
    text = f"{entry.get('summary', '')}\n{entry.get('body', '')}"
    assert "95% disease recognition accuracy" not in text
    assert "85% spread prediction accuracy" not in text
    assert "KIB-001" not in text
    assert "843.0 kg" not in text

    rag = backend_kb.build_rag_context_block("sharubati kulisha nyuki kiangazi")
    assert "[KB:" in rag
