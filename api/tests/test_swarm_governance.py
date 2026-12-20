"""
Unit & Integration Tests for Milestone M5 (`swarm-r5-governance`):
  - Serverless import isolation on `api/_swarm_governance.py`
  - `validate_swarm_invariants()` across canonical 5 swarms & violation detection
  - All 5 Overall Supervisor powers (`report`, `hire`, `fire`, `advise`, `oversee`)
  - Safety guards (cannot fire Overall Supervisor, cannot drop below 1 specialist,
    cannot hire invalid specialist level, cannot remove supervisor/assistant without replacement)
  - `reset_swarm_governance_state()` isolation
  - FastAPI routes: `GET`/`OPTIONS /api/v1/swarms/governance`, `POST`/`OPTIONS /api/v1/swarms/governance/action`
    with `404` sole-admin concealment and strict CORS
  - Integrated `api/index.py` route registration for M1, M3, and M5 endpoints
  - Integration with `api/_dashboard_command.py` (`build_dashboard_system_status`)
"""

from __future__ import annotations

import ast
from copy import deepcopy
from pathlib import Path
import sys
from typing import Any, Dict

from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._admin_beeyield as admin_mod  # noqa: E402
import api._dashboard_command as dash_mod  # noqa: E402
import api._swarm_governance as gov_mod  # noqa: E402
import api.index as index_mod  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_governance_state():
    gov_mod.reset_swarm_governance_state()
    yield
    gov_mod.reset_swarm_governance_state()


def test_swarm_governance_serverless_import_isolation() -> None:
    src = (REPO_ROOT / "api" / "_swarm_governance.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    forbidden = {"backend", "torch", "cv2", "scipy", "librosa", "httpx"}
    top_imports = set()
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                top_imports.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            top_imports.add(node.module.split(".")[0])
    assert not (top_imports & forbidden), f"Forbidden top-level imports: {top_imports & forbidden}"


def test_canonical_swarms_and_validate_swarm_invariants() -> None:
    inv = gov_mod.validate_swarm_invariants()
    assert inv["valid"] is True
    assert inv["violations"] == []
    assert inv["swarms_checked"] == 5
    assert inv["overlapping_files"] == {}
    assert inv["unique_owned_files"] >= 45

    topology = gov_mod.get_governance_topology()
    assert topology["status"] == "active"
    assert topology["overall_supervisor"]["powers"] == [
        "report",
        "hire",
        "fire",
        "advise",
        "oversee",
    ]
    swarm_ids = [s["swarm_id"] for s in topology["swarms"]]
    assert swarm_ids == [
        "swarm-r1-models",
        "swarm-r2-dashboard",
        "swarm-r3-ceba-vercel",
        "swarm-r4-team",
        "swarm-r5-governance",
    ]
    for swarm in topology["swarms"]:
        assert swarm["supervisor"]["status"] == "active"
        assert swarm["assistant"]["status"] == "active"
        assert len(swarm["specialists"]) >= 1
        for sp in swarm["specialists"]:
            assert sp["level"] in {"mid", "senior"}


def test_validate_swarm_invariants_catches_overlap_level_and_role_violations() -> None:
    bad_swarms = deepcopy(gov_mod._SWARMS)
    # 1. Introduce file overlap between swarm-r1-models and swarm-r2-dashboard
    bad_swarms["swarm-r2-dashboard"].owned_files = (
        *bad_swarms["swarm-r2-dashboard"].owned_files,
        "api/_acoustic_edge.py",
    )
    # 2. Introduce invalid specialist level
    bad_swarms["swarm-r1-models"].specialists[0].level = "junior"  # type: ignore[assignment]
    # 3. Deactivate assistant in swarm-r3-ceba-vercel
    bad_swarms["swarm-r3-ceba-vercel"].assistant.status = "inactive"
    # 4. Empty active specialists in swarm-r4-team
    for sp in bad_swarms["swarm-r4-team"].specialists:
        sp.status = "inactive"

    bad_overall = gov_mod.OverallSupervisor(
        supervisor_id="overall-supervisor-01",
        name="Test",
        title="Test",
        powers=("report", "hire"),
        mandate="Missing powers",
        status="active",
    )
    inv = gov_mod.validate_swarm_invariants(bad_swarms, bad_overall)
    assert inv["valid"] is False
    assert "api/_acoustic_edge.py" in inv["overlapping_files"]
    joined = "\n".join(inv["violations"])
    assert "overall_supervisor powers" in joined
    assert "invalid level 'junior'" in joined
    assert "swarm-r3-ceba-vercel" in joined
    assert "swarm-r4-team" in joined
    assert "Disjoint ownership violation" in joined


def test_overall_supervisor_all_five_actions_and_reset() -> None:
    # 1. report
    rep_res = gov_mod.execute_supervisor_action("report")
    assert rep_res["ok"] is True
    assert rep_res["action"] == "report"
    assert rep_res["report"]["swarms_count"] == 5
    assert rep_res["invariants"]["valid"] is True

    # 2. hire (mid and senior)
    hire_mid = gov_mod.execute_supervisor_action(
        "hire",
        target_swarm_id="swarm-r1-models",
        role_id="r1-field-mid",
        role_title="Mid-Level Telemetry Engineer",
        level="mid",
        charter="Maintains field validation fixtures.",
        reason="Throughput expansion",
    )
    assert hire_mid["ok"] is True
    assert hire_mid["hired_role"]["level"] == "mid"
    assert hire_mid["invariants"]["valid"] is True

    hire_sr = gov_mod.execute_supervisor_action(
        "hire",
        target_swarm_id="swarm-r2-dashboard",
        role_id="r2-a11y-sr",
        role_title="Senior Accessibility Engineer",
        level="senior",
        charter="Ensures WCAG AA dashboard compliance.",
    )
    assert hire_sr["ok"] is True
    assert hire_sr["hired_role"]["level"] == "senior"

    # 3. fire (remove hired specialist, then replace a supervisor)
    fire_res = gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r1-models",
        role_id="r1-field-mid",
        reason="Milestone completed",
    )
    assert fire_res["ok"] is True
    assert fire_res["fired_role"]["role_id"] == "r1-field-mid"
    assert fire_res["invariants"]["valid"] is True

    replace_sup = gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-supervisor",
        replacement_title="Principal Platform Governance Supervisor",
        reason="Planned leadership rotation",
    )
    assert replace_sup["ok"] is True
    assert replace_sup["replacement_role"]["title"] == "Principal Platform Governance Supervisor"
    assert replace_sup["invariants"]["valid"] is True

    # 4. advise
    adv_res = gov_mod.execute_supervisor_action(
        "advise",
        target_swarm_id="swarm-r3-ceba-vercel",
        topic="Cold-Start Supabase Read-Back",
        guidance="Always use bounded caches with Supabase REST fallback for serverless cold starts.",
    )
    assert adv_res["ok"] is True
    assert adv_res["advisory"]["target_swarm_id"] == "swarm-r3-ceba-vercel"
    assert len(gov_mod._SWARMS["swarm-r3-ceba-vercel"].advisories) == 1

    # 5. oversee
    ovs_res = gov_mod.execute_supervisor_action("oversee")
    assert ovs_res["ok"] is True
    assert ovs_res["invariants"]["valid"] is True
    assert ovs_res["oversight_report"]["hired_events"] == 2
    assert ovs_res["oversight_report"]["fired_events"] == 2
    assert ovs_res["oversight_report"]["audit_events_count"] >= 6

    # reset_swarm_governance_state restores clean baseline
    gov_mod.reset_swarm_governance_state()
    topo = gov_mod.get_governance_topology()
    assert topo["audit_events_count"] == 0
    assert topo["swarms"][4]["supervisor"]["role_id"] == "r5-supervisor"
    assert topo["swarms"][2]["advisories"] == []


def test_supervisor_safety_guards() -> None:
    # Cannot fire Overall Supervisor by role_id or role_type
    with pytest.raises(ValueError, match="Overall Supervisor"):
        gov_mod.execute_supervisor_action("fire", role_id="overall-supervisor-01")
    with pytest.raises(ValueError, match="Overall Supervisor"):
        gov_mod.execute_supervisor_action(
            "fire",
            target_swarm_id="swarm-r1-models",
            role_type="overall_supervisor",
        )

    # Cannot hire invalid level
    with pytest.raises(ValueError, match="'mid' or 'senior'"):
        gov_mod.execute_supervisor_action(
            "hire",
            target_swarm_id="swarm-r1-models",
            role_title="Junior Intern",
            level="junior",
        )

    # Cannot drop a swarm below 1 active specialist without replacement
    # swarm-r5-governance starts with 2 specialists; firing first succeeds, firing second without replacement fails
    gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-gov-test-mid",
    )
    with pytest.raises(ValueError, match="last active specialist"):
        gov_mod.execute_supervisor_action(
            "fire",
            target_swarm_id="swarm-r5-governance",
            role_id="r5-dist-sys-sr",
        )

    # Firing last specialist WITH replacement_title succeeds and preserves invariants
    replaced = gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-dist-sys-sr",
        replacement_title="Senior Governance & API Architect",
        level="senior",
    )
    assert replaced["ok"] is True
    assert replaced["invariants"]["valid"] is True

    # Cannot remove supervisor/assistant without replacement_title
    with pytest.raises(ValueError, match="replacement_title"):
        gov_mod.execute_supervisor_action(
            "fire",
            target_swarm_id="swarm-r1-models",
            role_id="r1-supervisor",
        )
    with pytest.raises(ValueError, match="replacement_title"):
        gov_mod.execute_supervisor_action(
            "fire",
            target_swarm_id="swarm-r1-models",
            role_id="r1-assistant",
        )


def test_http_endpoints_cors_auth_concealment_and_index_registration(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = TestClient(index_mod.app)

    # Verify M1, M3, and M5 routes are registered on api/index.py app
    registered_paths = {getattr(route, "path", "") for route in index_mod.app.routes}
    for required_path in (
        "/api/v1/ceba/training/hourly-run",
        "/api/v1/ceba/training/daily-manifest",
        "/api/v1/ceba/training/updates",
        "/api/v1/acoustic/pollination-pam",
        "/api/v1/swarms/governance",
        "/api/v1/swarms/governance/action",
    ):
        assert required_path in registered_paths, f"Missing integrated route: {required_path}"

    # OPTIONS preflight returns strict CORS headers (allowlisted origin vs evil origin)
    opt_ok = client.options(
        "/api/v1/swarms/governance",
        headers={"Origin": "http://localhost:5173"},
    )
    assert opt_ok.status_code == 200
    assert opt_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    opt_evil = client.options(
        "/api/v1/swarms/governance/action",
        headers={"Origin": "https://evil.example.com"},
    )
    assert opt_evil.status_code == 200
    assert opt_evil.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # GET /api/v1/swarms/governance is public-safe & returns valid topology
    r_get = client.get(
        "/api/v1/swarms/governance",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_get.status_code == 200
    assert r_get.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    body = r_get.json()
    assert body["invariants"]["valid"] is True
    assert len(body["swarms"]) == 5
    assert "timothynduva349@gmail.com" not in r_get.text

    # Unauthorized POST /action must return 404 concealment
    async def _deny_admin(_request: Request):
        return None, JSONResponse(
            status_code=404,
            content={"error": "Not found"},
            headers=gov_mod._cors_headers(_request),
        )

    monkeypatch.setattr(admin_mod, "_require_admin_user", _deny_admin)
    r_unauth = client.post(
        "/api/v1/swarms/governance/action",
        json={"action": "report"},
        headers={"Origin": "http://localhost:5173"},
    )
    assert r_unauth.status_code == 404
    assert r_unauth.headers.get("access-control-allow-origin") == "http://localhost:5173"

    # Authorized sole-admin POST /action executes actions
    async def _allow_admin(_request: Request):
        return {"id": "admin-1", "email": "timothynduva349@gmail.com"}, None

    monkeypatch.setattr(admin_mod, "_require_admin_user", _allow_admin)

    r_adv = client.post(
        "/api/v1/swarms/governance/action",
        json={
            "action": "advise",
            "target_swarm_id": "swarm-r4-team",
            "topic": "GEO-SEO Parity",
            "guidance": "Verify llms-full.txt matches index.html JSON-LD.",
        },
        headers={"Authorization": "Bearer admin-jwt", "Origin": "http://localhost:5173"},
    )
    assert r_adv.status_code == 200
    assert r_adv.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert r_adv.json()["advisory"]["topic"] == "GEO-SEO Parity"

    # Invalid action / safety violation returns 400
    r_bad = client.post(
        "/api/v1/swarms/governance/action",
        json={"action": "fire", "role_id": "overall-supervisor-01"},
        headers={"Authorization": "Bearer admin-jwt"},
    )
    assert r_bad.status_code == 400


def test_dashboard_command_receives_live_swarm_governance_summary() -> None:
    status_payload: Dict[str, Any] = dash_mod.build_dashboard_system_status()
    sg = status_payload["swarm_governance"]
    assert sg["available"] is True
    assert sg["status"] == "active"
    assert sg["swarms_count"] == 5
    assert sg["invariants_valid"] is True
    assert sg["governance_endpoint"] == "/api/v1/swarms/governance"


def test_frontend_and_docs_governance_artifacts_present() -> None:
    ts_lib = (REPO_ROOT / "src" / "lib" / "swarm-governance.ts").read_text(encoding="utf-8")
    panel = (REPO_ROOT / "src" / "components" / "beeyield" / "SwarmGovernancePanel.tsx").read_text(
        encoding="utf-8"
    )
    settings = (
        REPO_ROOT / "src" / "components" / "beeyield" / "lovable_ai" / "SettingsPage.tsx"
    ).read_text(encoding="utf-8")
    doc = (REPO_ROOT / "docs" / "SWARM_SUPERVISOR_GOVERNANCE.md").read_text(encoding="utf-8")

    for sid in (
        "swarm-r1-models",
        "swarm-r2-dashboard",
        "swarm-r3-ceba-vercel",
        "swarm-r4-team",
        "swarm-r5-governance",
    ):
        assert sid in ts_lib
        assert sid in doc

    assert "/swarms/governance" in ts_lib
    assert "SwarmGovernancePanel" in panel
    assert "SwarmGovernancePanel" in settings
    assert "report" in doc and "hire" in doc and "fire" in doc and "advise" in doc and "oversee" in doc
