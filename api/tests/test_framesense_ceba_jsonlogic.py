"""
Verification Suite for Milestone M5 (R5):
  - k3s Deployment + Service + APISIX TLS & Route + Kustomization YAML contracts
  - FrameSense v2 JsonLogic context builder (`build_framesense_rule_context`)
  - Pest screening `INSUFFICIENT_RESOLUTION` fail-closed guardrail (`rule_references_vars`)
  - NL-to-JsonLogic compiler & `parse_natural_language_recipe` FrameSense thresholds
  - `evaluate_framesense_recipes`, `dispatch_framesense_recipe_alerts`, and
    `evaluate_recipe_against_context` / `run_proactive_outreach_for_user` integration
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

import pytest
import yaml

import api._ceba_jsonlogic as jl_mod
import api._ceba_recipes as rec_mod
import api._messaging_channels as mc_mod
import api._whatsapp_ceba as wa_mod

REPO_ROOT = Path(__file__).resolve().parents[2]
K8S_DIR = REPO_ROOT / "k8s"


def _hd_diagnostics(
    *,
    varroa_count: int = 4,
    varroa_per_100: float = 4.0,
    dwv_count: int = 1,
    abnormal_larva_count: int = 0,
    queen_cup_count: int = 2,
    capped_queen_cell_count: int = 2,
    food_stores_pct: float = 12.5,
    brood_solidity_pct: float = 65.0,
    adult_bee_count: int = 100,
    triage_required: bool = True,
) -> Dict[str, Any]:
    return {
        "tier": "HD_DIAGNOSTIC",
        "resolution_mode": "hd",
        "gate_passed": True,
        "pest_screening_status": "COMPLETED",
        "cell_counts": {
            "capped_worker_brood": 65,
            "capped_honey": 8,
            "open_larvae": 10,
            "nectar": 3,
            "eggs": 5,
            "bee_bread_pollen": 2,
            "drone_brood": 4,
            "empty_cell": 35,
        },
        "food_stores_pct": food_stores_pct,
        "brood_solidity_pct": brood_solidity_pct,
        "adult_bees": {
            "count": adult_bee_count,
            "bee_coverage_pct": 22.4,
        },
        "issues": {
            "counts": {
                "varroa_mite": varroa_count,
                "deformed_wing_bee": dwv_count,
                "abnormal_larva": abnormal_larva_count,
                "queen_cup": queen_cup_count,
                "capped_queen_cell": capped_queen_cell_count,
                "queen_bee": 1,
            },
            "detections": [
                {"label": "varroa_mite", "confidence": 0.82, "severity": "critical"},
                {"label": "capped_queen_cell", "confidence": 0.78, "severity": "warning"},
            ],
            "varroa_mite": {
                "count": varroa_count,
                "per_100_bees": varroa_per_100,
            },
        },
        "swarm_visual_signals": {
            "queen_cup_count": queen_cup_count,
            "capped_queen_cell_count": capped_queen_cell_count,
            "queen_present": True,
            "drone_brood_pct": 3.03,
            "swarm_signal_active": bool(capped_queen_cell_count > 0 or queen_cup_count >= 2),
        },
        "triage_required": triage_required,
    }


def _standard_diagnostics(
    *,
    food_stores_pct: float = 11.0,
    brood_solidity_pct: float = 68.0,
) -> Dict[str, Any]:
    return {
        "tier": "STANDARD",
        "resolution_mode": "standard",
        "gate_passed": True,
        "pest_screening_status": "INSUFFICIENT_RESOLUTION",
        "cell_counts": {
            "capped_worker_brood": 68,
            "capped_honey": 7,
            "open_larvae": 12,
            "nectar": 2,
            "eggs": 0,
            "bee_bread_pollen": 2,
            "drone_brood": 3,
            "empty_cell": 32,
        },
        "food_stores_pct": food_stores_pct,
        "brood_solidity_pct": brood_solidity_pct,
        "adult_bees": {
            "count": 85,
            "bee_coverage_pct": 18.0,
        },
        "issues": {
            "counts": {
                "varroa_mite": 0,
                "deformed_wing_bee": 0,
                "abnormal_larva": 0,
                "queen_cup": 0,
                "capped_queen_cell": 0,
                "queen_bee": 0,
            },
            "detections": [],
            "varroa_mite": {
                "count": 0,
                "per_100_bees": None,
            },
        },
        "swarm_visual_signals": {
            "queen_cup_count": 0,
            "capped_queen_cell_count": 0,
            "queen_present": False,
            "drone_brood_pct": 2.38,
            "swarm_signal_active": False,
        },
        "triage_required": False,
    }


def _rejected_diagnostics() -> Dict[str, Any]:
    return {
        "tier": "REJECTED",
        "resolution_mode": "rejected",
        "gate_passed": False,
        "rejection_reasons": ["blurry"],
        "pest_screening_status": "REJECTED",
        "cell_counts": {
            "capped_worker_brood": 0,
            "capped_honey": 0,
            "open_larvae": 0,
            "nectar": 0,
            "eggs": 0,
            "bee_bread_pollen": 0,
            "drone_brood": 0,
            "empty_cell": 0,
        },
        "food_stores_pct": 0.0,
        "brood_solidity_pct": 0.0,
        "adult_bees": {"count": 0, "bee_coverage_pct": 0.0},
        "issues": {
            "counts": {
                "varroa_mite": 0,
                "deformed_wing_bee": 0,
                "abnormal_larva": 0,
                "queen_cup": 0,
                "capped_queen_cell": 0,
                "queen_bee": 0,
            },
            "detections": [],
            "varroa_mite": {"count": 0, "per_100_bees": None},
        },
        "swarm_visual_signals": {
            "queen_cup_count": 0,
            "capped_queen_cell_count": 0,
            "queen_present": False,
            "drone_brood_pct": 0.0,
            "swarm_signal_active": False,
        },
        "triage_required": False,
    }


@pytest.fixture(autouse=True)
def reset_state(monkeypatch):
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "TWILIO_AUTH_TOKEN",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    wa_mod._MEM_SETTINGS_BY_USER.clear()


# ============================================================================
# 1. k3s & APISIX Manifests Validation
# ============================================================================


def test_k3s_framesense_deployment_and_service_manifests() -> None:
    deploy_path = K8S_DIR / "framesense-deployment.yaml"
    assert deploy_path.exists()
    docs = list(yaml.safe_load_all(deploy_path.read_text(encoding="utf-8")))
    assert len(docs) == 2

    dep = next(d for d in docs if d["kind"] == "Deployment")
    svc = next(d for d in docs if d["kind"] == "Service")

    assert dep["metadata"]["name"] == "framesense-v2"
    assert dep["metadata"]["namespace"] == "beeyield"
    pod_spec = dep["spec"]["template"]["spec"]
    container = pod_spec["containers"][0]
    assert container["name"] == "framesense-v2"
    assert container["image"] == "beeyield-backend:latest"
    assert "app.vision.service:app" in " ".join(container.get("command", []) + container.get("args", []))
    assert container["ports"][0]["containerPort"] == 8000

    env_map = {item["name"]: item for item in container["env"]}
    assert env_map["PYTHONPATH"]["value"] == "/app"
    assert env_map["FRAMESENSE_CACHE_DIR"]["value"] == "/var/cache/framesense"
    assert env_map["FRAMESENSE_INTERNAL_TOKEN"]["valueFrom"]["secretKeyRef"]["optional"] is True
    assert env_map["FRAMESENSE_S3_BUCKET"]["valueFrom"]["configMapKeyRef"]["optional"] is True

    assert container["livenessProbe"]["httpGet"]["path"] == "/health"
    assert container["livenessProbe"]["httpGet"]["port"] == 8000
    assert container["readinessProbe"]["httpGet"]["path"] == "/health"
    assert container["readinessProbe"]["httpGet"]["port"] == 8000
    assert container["securityContext"]["runAsNonRoot"] is True
    assert container["securityContext"]["allowPrivilegeEscalation"] is False

    mounts = {m["mountPath"]: m["name"] for m in container["volumeMounts"]}
    assert "/var/cache/framesense" in mounts
    vol_name = mounts["/var/cache/framesense"]
    vols = {v["name"]: v for v in pod_spec["volumes"]}
    assert "emptyDir" in vols[vol_name]

    assert svc["metadata"]["name"] == "framesense-v2"
    assert svc["metadata"]["namespace"] == "beeyield"
    assert svc["spec"]["type"] == "ClusterIP"
    assert svc["spec"]["ports"][0]["port"] == 80
    assert svc["spec"]["ports"][0]["targetPort"] == 8000
    assert svc["spec"]["selector"] == dep["spec"]["selector"]["matchLabels"]


def test_apisix_tls_route_and_kustomization_manifests() -> None:
    apisix_path = K8S_DIR / "framesense-apisix-route.yaml"
    assert apisix_path.exists()
    docs = list(yaml.safe_load_all(apisix_path.read_text(encoding="utf-8")))
    assert len(docs) == 2

    tls_doc = next(d for d in docs if d["kind"] == "ApisixTls")
    route_doc = next(d for d in docs if d["kind"] == "ApisixRoute")

    assert tls_doc["apiVersion"] == "apisix.apache.org/v2"
    assert tls_doc["metadata"]["name"] == "framesense-v2-tls"
    assert tls_doc["metadata"]["namespace"] == "beeyield"
    assert "vision.beeyield.com" in tls_doc["spec"]["hosts"]
    assert tls_doc["spec"]["secret"]["name"] == "framesense-v2-tls"

    assert route_doc["apiVersion"] == "apisix.apache.org/v2"
    assert route_doc["metadata"]["name"] == "framesense-v2-route"
    assert route_doc["metadata"]["namespace"] == "beeyield"
    http_rule = route_doc["spec"]["http"][0]
    assert "vision.beeyield.com" in http_rule["match"]["hosts"]
    assert set(["/v1/analyze/comb", "/v1/inspections/*"]).issubset(set(http_rule["match"]["paths"]))
    assert http_rule["backends"][0]["serviceName"] == "framesense-v2"
    assert http_rule["backends"][0]["servicePort"] == 80

    kust = yaml.safe_load((K8S_DIR / "kustomization.yaml").read_text(encoding="utf-8"))
    assert "framesense-deployment.yaml" in kust["resources"]
    assert "framesense-apisix-route.yaml" in kust["resources"]
    assert "backend-deployment.yaml" in kust["resources"]


# ============================================================================
# 2. Context Builder, Guardrails & FrameSense Recipe Evaluator
# ============================================================================


def test_build_framesense_rule_context_and_var_reference_detection() -> None:
    hd = _hd_diagnostics()
    ctx = jl_mod.build_framesense_rule_context(
        hd,
        hive_id="hive-1",
        hive_name="KIB-01",
        block="Block B",
    )
    assert ctx["tier"] == "HD_DIAGNOSTIC"
    assert ctx["resolution_mode"] == "hd"
    assert ctx["pest_screening_status"] == "COMPLETED"
    assert ctx["varroa_per_100_bees"] == 4.0
    assert ctx["varroa_mites_per_100"] == 4.0
    assert ctx["varroa_mite_count"] == 4
    assert ctx["deformed_wing_bee_count"] == 1
    assert ctx["queen_cup_count"] == 2
    assert ctx["capped_queen_cell_count"] == 2
    assert ctx["swarm_signal_active"] is True
    assert ctx["food_stores_pct"] == 12.5
    assert ctx["brood_solidity_pct"] == 65.0
    assert ctx["adult_bee_count"] == 100
    assert ctx["triage_required"] is True
    assert "varroa_mite" in ctx["pathology"]
    assert ctx["diagnostics"]["cell_counts"]["capped_honey"] == 8
    assert ctx["hive_name"] == "KIB-01"
    assert ctx["block"] == "Block B"

    # Standard / INSUFFICIENT_RESOLUTION suppresses pest values
    std = _standard_diagnostics()
    std_ctx = jl_mod.build_framesense_rule_context(std)
    assert std_ctx["pest_screening_status"] == "INSUFFICIENT_RESOLUTION"
    assert std_ctx["varroa_per_100_bees"] is None
    assert std_ctx["varroa_mites_per_100"] is None
    assert std_ctx["pathology"] == []

    # rule_references_vars detection
    assert jl_mod.rule_references_vars(
        {">=": [{"var": "varroa_per_100_bees"}, 3]},
        jl_mod.FRAMESENSE_PEST_SCREENING_VARS,
    ) is True
    assert jl_mod.rule_references_vars(
        {">=": [{"var": "diagnostics.issues.varroa_mite.per_100_bees"}, 3]},
        jl_mod.FRAMESENSE_PEST_SCREENING_VARS,
    ) is True
    assert jl_mod.rule_references_vars(
        {"<": [{"var": "food_stores_pct"}, 15]},
        jl_mod.FRAMESENSE_PEST_SCREENING_VARS,
    ) is False


def test_evaluate_framesense_recipes_and_insufficient_resolution_guard() -> None:
    recipes = [
        {
            "id": "r-varroa",
            "name": "High Varroa",
            "jsonlogic_json": {">=": [{"var": "varroa_per_100_bees"}, 3]},
            "action_payload": {"language": "en"},
        },
        {
            "id": "r-swarm",
            "name": "Swarm Queen Cells",
            "jsonlogic_json": {
                "or": [
                    {">=": [{"var": "capped_queen_cell_count"}, 2]},
                    {"==": [{"var": "swarm_signal_active"}, True]},
                ]
            },
            "action_payload": {"language": "sw"},
        },
        {
            "id": "r-stores",
            "name": "Low Food Stores",
            "jsonlogic_json": {"<": [{"var": "food_stores_pct"}, 15]},
            "action_payload": {"language": "en"},
        },
        {
            "id": "r-triage",
            "name": "Triage Watch",
            "jsonlogic_json": {"==": [{"var": "triage_required"}, True]},
        },
        {
            "id": "r-disabled",
            "name": "Disabled Rule",
            "enabled": False,
            "jsonlogic_json": {"<": [{"var": "food_stores_pct"}, 99]},
        },
    ]

    # HD diagnostic triggers all 4 enabled recipes
    hd_evals = jl_mod.evaluate_framesense_recipes(
        recipes,
        _hd_diagnostics(),
        hive_name="Hive K-04",
    )
    by_id = {e["recipe_id"]: e for e in hd_evals}
    assert "r-disabled" not in by_id
    assert by_id["r-varroa"]["matched"] is True
    assert "Varroa 4.0/100 bees" in by_id["r-varroa"]["whatsapp_message"]
    assert by_id["r-swarm"]["matched"] is True
    assert "Tahadhari ya FrameSense" in by_id["r-swarm"]["whatsapp_message"]
    assert by_id["r-stores"]["matched"] is True
    assert by_id["r-triage"]["matched"] is True

    # STANDARD diagnostic (INSUFFICIENT_RESOLUTION): pest rule MUST fail closed,
    # while non-pest food_stores rule STILL evaluates cleanly!
    std_evals = jl_mod.evaluate_framesense_recipes(
        [
            recipes[0],
            recipes[2],
            {"id": "r-eggs", "name": "Low Eggs", "jsonlogic_json": {"<": [{"var": "eggs"}, 2]}},
        ],
        _standard_diagnostics(food_stores_pct=11.0),
    )
    std_by_id = {e["recipe_id"]: e for e in std_evals}
    assert std_by_id["r-varroa"]["matched"] is False
    assert std_by_id["r-varroa"]["reason"] == "insufficient_resolution"
    assert std_by_id["r-eggs"]["matched"] is False
    assert std_by_id["r-eggs"]["reason"] == "insufficient_resolution"
    assert std_by_id["r-stores"]["matched"] is True


@pytest.mark.asyncio
async def test_dispatch_framesense_recipe_alerts_dry_run_and_live(monkeypatch) -> None:
    recipes = [
        {
            "id": "r-1",
            "name": "Varroa Threshold",
            "jsonlogic_json": {">=": [{"var": "varroa_per_100_bees"}, 3]},
        }
    ]
    dry = await jl_mod.dispatch_framesense_recipe_alerts(
        "user-fs-1",
        _hd_diagnostics(varroa_per_100=4.5),
        recipes=recipes,
        hive_name="KIB-09",
        dry_run=True,
        phone_e164="+254712345678",
    )
    assert dry["ok"] is True
    assert dry["dry_run"] is True
    assert dry["dispatched"] == 1
    assert dry["matched_count"] == 1
    assert dry["sensors_connected"] is False
    assert "KIB-09" in dry["alerts"][0]["whatsapp_message"]

    sent_calls: List[Dict[str, Any]] = []

    async def _fake_send(channel: str, address: str, body: str, **kwargs: Any) -> Dict[str, Any]:
        sent_calls.append({"channel": channel, "address": address, "body": body})
        return {"ok": True, "sent": True, "status": "sent", "provider": "mock_wa"}

    monkeypatch.setattr(mc_mod, "send_channel_message", _fake_send)
    live = await jl_mod.dispatch_framesense_recipe_alerts(
        "user-fs-1",
        _hd_diagnostics(varroa_per_100=4.5),
        recipes=recipes,
        hive_name="KIB-09",
        dry_run=False,
        phone_e164="+254712345678",
    )
    assert live["dispatched"] == 1
    assert len(sent_calls) == 1
    assert sent_calls[0]["channel"] == "whatsapp"
    assert sent_calls[0]["address"] == "+254712345678"


# ============================================================================
# 3. NL Compiler & `_ceba_recipes.py` Integration
# ============================================================================


def test_nl_compiler_and_parse_natural_language_recipe_framesense_rules() -> None:
    c_qc = jl_mod.compile_nl_to_jsonlogic("Alert me when capped queen cells >= 2")
    assert "capped_queen_cells" in c_qc["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_qc["jsonlogic_json"], {"capped_queen_cell_count": 2}) is True
    assert jl_mod.evaluate_jsonlogic(c_qc["jsonlogic_json"], {"capped_queen_cell_count": 1}) is False

    c_cup = jl_mod.compile_nl_to_jsonlogic("Alert me when queen cups >= 2")
    assert "queen_cups" in c_cup["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_cup["jsonlogic_json"], {"queen_cup_count": 2}) is True

    c_food = jl_mod.compile_nl_to_jsonlogic("Notify when food stores < 15%")
    assert "food_stores" in c_food["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_food["jsonlogic_json"], {"food_stores_pct": 12.0}) is True
    assert jl_mod.evaluate_jsonlogic(c_food["jsonlogic_json"], {"food_stores_pct": 18.0}) is False

    c_brood = jl_mod.compile_nl_to_jsonlogic("Alert when brood solidity < 70%")
    assert "brood_solidity" in c_brood["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_brood["jsonlogic_json"], {"brood_solidity_pct": 64.0}) is True

    c_dwv = jl_mod.compile_nl_to_jsonlogic("Alert on WhatsApp if deformed wing detected")
    assert "deformed_wing" in c_dwv["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_dwv["jsonlogic_json"], {"deformed_wing_bee_count": 1}) is True
    assert jl_mod.evaluate_jsonlogic(c_dwv["jsonlogic_json"], {"deformed_wing_bee_count": 0}) is False

    # Step 5b MUST NOT swallow quantitative FrameSense/Varroa rules without jsonlogic_json
    parsed_varroa = rec_mod.parse_natural_language_recipe("Alert when varroa >= 3 per 100 bees")
    assert parsed_varroa.get("jsonlogic_json") is not None
    assert jl_mod.evaluate_jsonlogic(parsed_varroa["jsonlogic_json"], {"varroa_per_100_bees": 3.5}) is True
    assert jl_mod.evaluate_jsonlogic(parsed_varroa["jsonlogic_json"], {"varroa_per_100_bees": 1.2}) is False

    parsed_food = rec_mod.parse_natural_language_recipe("FrameSense alert when food stores < 15%")
    assert parsed_food.get("jsonlogic_json") is not None
    assert jl_mod.evaluate_jsonlogic(parsed_food["jsonlogic_json"], {"food_stores_pct": 10.0}) is True

    # Non-quantitative FrameSense qualitative alert still maps cleanly via step 5b
    parsed_qual = rec_mod.parse_natural_language_recipe("Alert me if FrameSense detects brood disease")
    assert parsed_qual["trigger_type"] == "vision_pathology"


@pytest.mark.asyncio
async def test_ceba_recipes_end_to_end_framesense_and_insufficient_resolution() -> None:
    uid = "user-fs-e2e"
    await mc_mod.upsert_channel_binding(
        uid,
        "whatsapp",
        {"address": "+254712999000", "verified": True, "enabled": True, "daily_briefing_enabled": False},
    )

    r_varroa = await rec_mod.create_recipe(
        uid,
        {"natural_language_rule": "Alert on WhatsApp when varroa >= 3 per 100 bees"},
    )
    r_stores = await rec_mod.create_recipe(
        uid,
        {"natural_language_rule": "Alert on WhatsApp when food stores < 15%"},
    )

    # 1. Evaluate directly against STANDARD (INSUFFICIENT_RESOLUTION) -> varroa MUST abstain, food stores matches
    std_ctx = {"mediaDiagnostic": _standard_diagnostics(food_stores_pct=11.0)}
    m_v_std, reason_v_std, _ = rec_mod.evaluate_recipe_against_context(r_varroa, std_ctx)
    assert m_v_std is False
    assert reason_v_std == "insufficient_resolution"

    m_s_std, reason_s_std, _ = rec_mod.evaluate_recipe_against_context(r_stores, std_ctx)
    assert m_s_std is True
    assert reason_s_std == "jsonlogic_matched"

    # 2. Also verify webhook_event trigger (like COOP_STARTER_PACKS CEBA-COOP-VARROA) fails closed
    coop_varroa = {
        "id": "coop-varroa",
        "name": "Varroa Threshold",
        "trigger_type": "webhook_event",
        "jsonlogic_json": jl_mod.COOP_STARTER_PACKS[1]["jsonlogic_json"],
    }
    m_coop_std, r_coop_std, _ = rec_mod.evaluate_recipe_against_context(
        coop_varroa, {"eventPayload": _standard_diagnostics()}
    )
    assert m_coop_std is False
    assert r_coop_std == "insufficient_resolution"

    m_coop_hd, r_coop_hd, _ = rec_mod.evaluate_recipe_against_context(
        coop_varroa, {"eventPayload": _hd_diagnostics(varroa_per_100=3.8)}
    )
    assert m_coop_hd is True
    assert r_coop_hd == "jsonlogic_matched"

    # 3. Full proactive outreach run with HD FrameSense payload dispatches both alerts in dry_run mode
    outreach = await rec_mod.run_proactive_outreach_for_user(
        uid,
        force=True,
        event_payload=_hd_diagnostics(varroa_per_100=4.2, food_stores_pct=10.5),
    )
    assert outreach["dispatched"] == 2
    assert outreach["sensors_connected"] is False


def test_rejected_optical_gate_fails_closed_everywhere() -> None:
    rej = _rejected_diagnostics()

    # 1. evaluate_framesense_recipes rejects all rules including food_stores_pct < 15 and missing
    fs_recipes = [
        {"id": "fs-food", "name": "Low Stores", "jsonlogic_json": {"<": [{"var": "food_stores_pct"}, 15]}},
        {"id": "fs-miss", "name": "Missing Varroa", "jsonlogic_json": {"missing": ["varroa_per_100_bees"]}},
        {"id": "fs-var", "name": "Varroa", "jsonlogic_json": {">=": [{"var": "varroa_per_100_bees"}, 0]}},
    ]
    fs_evals = jl_mod.evaluate_framesense_recipes(fs_recipes, rej)
    assert all(e["matched"] is False and e["reason"] == "optical_gate_rejected" for e in fs_evals)

    # 2. evaluate_recipe_against_context fails closed across vision_pathology, media_diagnostic, webhook_event, forage_dearth
    for trig in ("vision_pathology", "media_diagnostic", "webhook_event", "forage_dearth"):
        for jl_ast in (
            {"<": [{"var": "food_stores_pct"}, 15]},
            {"missing": ["varroa_per_100_bees"]},
        ):
            recipe = {
                "id": f"r-{trig}",
                "name": "Stores/Missing",
                "trigger_type": trig,
                "jsonlogic_json": jl_ast,
            }
            ctx = {"mediaDiagnostic": rej} if trig in ("vision_pathology", "media_diagnostic") else {"eventPayload": rej}
            matched, reason, _ = rec_mod.evaluate_recipe_against_context(recipe, ctx)
            assert matched is False
            assert reason == "optical_gate_rejected"

    # 3. Non-JsonLogic vision_pathology / media_diagnostic also fails closed on REJECTED
    rej_with_sev = {**rej, "severity": "critical", "label": "varroa_mite", "confidence": 0.99}
    non_jl_recipe = {
        "id": "r-non-jl",
        "name": "Qualitative Pathology",
        "trigger_type": "vision_pathology",
        "condition_json": {"severity_in": ["high", "critical"], "min_confidence": 0.65},
    }
    matched_njl, reason_njl, _ = rec_mod.evaluate_recipe_against_context(
        non_jl_recipe, {"mediaDiagnostic": rej_with_sev}
    )
    assert matched_njl is False
    assert reason_njl == "optical_gate_rejected"


def test_missing_and_dotted_paths_under_completed_vs_insufficient_vs_rejected() -> None:
    hd = _hd_diagnostics(varroa_per_100=3.5)
    std = _standard_diagnostics()
    rej = _rejected_diagnostics()

    missing_rule = {
        "id": "r-missing",
        "name": "Missing Varroa Check",
        "trigger_type": "vision_pathology",
        "jsonlogic_json": {"missing": ["varroa_per_100_bees"]},
    }
    dotted_rule = {
        "id": "r-dotted",
        "name": "Dotted Varroa Check",
        "trigger_type": "vision_pathology",
        "jsonlogic_json": {">=": [{"var": "diagnostics.issues.varroa_mite.per_100_bees"}, 3.0]},
    }

    # COMPLETED (HD): varroa_per_100_bees is present (3.5) -> missing is False; dotted >= 3.0 is True
    m_hd_miss, _, _ = rec_mod.evaluate_recipe_against_context(missing_rule, {"mediaDiagnostic": hd})
    assert m_hd_miss is False
    m_hd_dot, r_hd_dot, _ = rec_mod.evaluate_recipe_against_context(dotted_rule, {"mediaDiagnostic": hd})
    assert m_hd_dot is True
    assert r_hd_dot == "jsonlogic_matched"

    # INSUFFICIENT_RESOLUTION (STANDARD): both missing and dotted fail closed with insufficient_resolution
    m_std_miss, r_std_miss, _ = rec_mod.evaluate_recipe_against_context(missing_rule, {"mediaDiagnostic": std})
    assert m_std_miss is False
    assert r_std_miss == "insufficient_resolution"
    m_std_dot, r_std_dot, _ = rec_mod.evaluate_recipe_against_context(dotted_rule, {"mediaDiagnostic": std})
    assert m_std_dot is False
    assert r_std_dot == "insufficient_resolution"

    # REJECTED: both fail closed with optical_gate_rejected
    m_rej_miss, r_rej_miss, _ = rec_mod.evaluate_recipe_against_context(missing_rule, {"mediaDiagnostic": rej})
    assert m_rej_miss is False
    assert r_rej_miss == "optical_gate_rejected"
    m_rej_dot, r_rej_dot, _ = rec_mod.evaluate_recipe_against_context(dotted_rule, {"mediaDiagnostic": rej})
    assert m_rej_dot is False
    assert r_rej_dot == "optical_gate_rejected"


def test_swarm_signal_active_isolated_and_nl_compilation() -> None:
    # Isolated swarm_signal_active == True with capped_queen_cell_count=0 and queen_cup_count=2
    hd_cups_only = _hd_diagnostics(capped_queen_cell_count=0, queen_cup_count=2)
    ctx_cups = jl_mod.build_framesense_rule_context(hd_cups_only)
    assert ctx_cups["capped_queen_cell_count"] == 0
    assert ctx_cups["queen_cup_count"] == 2
    assert ctx_cups["swarm_signal_active"] is True

    # NL compiler: "Alert when swarm signal is active" -> swarm_signal_active == True (no acoustic_event)
    c_active = jl_mod.compile_nl_to_jsonlogic("Alert when swarm signal is active")
    assert "swarm_signal" in c_active["detected_signals"]
    assert "acoustic_swarming" not in c_active["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_active["jsonlogic_json"], ctx_cups) is True
    assert jl_mod.evaluate_jsonlogic(c_active["jsonlogic_json"], {"swarm_signal_active": False}) is False

    # NL compiler: "Alert on swarm risk when capped queen cells >= 2" -> must NOT require acoustic_event
    c_risk = jl_mod.compile_nl_to_jsonlogic("Alert on swarm risk when capped queen cells >= 2")
    assert "capped_queen_cells" in c_risk["detected_signals"]
    assert "acoustic_swarming" not in c_risk["detected_signals"]
    assert jl_mod.evaluate_jsonlogic(c_risk["jsonlogic_json"], {"capped_queen_cell_count": 2}) is True
    assert jl_mod.evaluate_jsonlogic(c_risk["jsonlogic_json"], {"capped_queen_cell_count": 1}) is False

    # parse_natural_language_recipe preserves jsonlogic_json for swarm signal rules
    parsed_sw = rec_mod.parse_natural_language_recipe("Alert when swarm signal is active")
    assert parsed_sw.get("jsonlogic_json") == {"==": [{"var": "swarm_signal_active"}, True]}


def test_negative_malformed_jsonlogic_and_empty_nl_input() -> None:
    with pytest.raises(ValueError):
        jl_mod.compile_nl_to_jsonlogic("")
    with pytest.raises(ValueError):
        jl_mod.compile_nl_to_jsonlogic("   ")

    ok_bad_op, err_bad_op = jl_mod.validate_jsonlogic({"eval": ["1+1"]})
    assert ok_bad_op is False
    assert err_bad_op is not None

    ok_multi_key, err_multi_key = jl_mod.validate_jsonlogic({"==": [1, 1], ">": [2, 1]})
    assert ok_multi_key is False
    assert err_multi_key is not None

    with pytest.raises(ValueError):
        jl_mod.evaluate_jsonlogic({"__import__": ["os"]}, {})
