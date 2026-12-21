"""
Black-Box End-to-End Acceptance Suite (Gate 1) for BeeYield Platform (R1–R5).

Exercises all 5 Acceptance Criteria in ORIGINAL_REQUEST.md against:
  - Integrated FastAPI `api.index.app`
  - ML calibration & coupled validation artifacts (`calibration_v5.py`, `sensor_acoustic_satellite_validation.json`)
  - `vercel.json`, frontend leadership/GEO-SEO artifacts, and `backend/app/api/api_v1/endpoints/company.py`
  - Swarm governance API actions (`report`, `hire`, `fire`, `advise`, `oversee`) and `docs/SWARM_SUPERVISOR_GOVERNANCE.md`
"""

from __future__ import annotations

import io
import json
import math
from pathlib import Path
import sys
from typing import Any, Dict, Tuple
import urllib.request
import wave

from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import numpy as np
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
for _extra_path in (
    REPO_ROOT,
    REPO_ROOT / "backend",
    REPO_ROOT / "ml" / "beehealth_ai",
    REPO_ROOT / "ml" / "beesound_ai",
):
    _sp = str(_extra_path)
    if _sp not in sys.path:
        sys.path.insert(0, _sp)

import api._acoustic_edge as acoustic_edge  # noqa: E402
import api._admin_beeyield as admin_mod  # noqa: E402
import api._ceba_training_pipeline as pipeline_mod  # noqa: E402
import api._satellite_hourly as sat_mod  # noqa: E402
import api._satellite_polygon_grid as grid_mod  # noqa: E402
import api._security_guards as sec_mod  # noqa: E402
import api._swarm_governance as gov_mod  # noqa: E402
import api.index as index_mod  # noqa: E402
from ml.beesound_ai.beesound.calibration_v5 import run_calibration_benchmark  # noqa: E402

CHIEF_AI_OFFICER_MANDATE = (
    "lead the company's AI work, building Biological Intelligence: "
    "models that turn sensor, acoustic and satellite data into actionable "
    "insights for beekeepers, growers, and researchers worldwide."
)

KENYA_FARM_POLYGON = [
    [-2.4187, 37.9647],
    [-2.4187, 37.9687],
    [-2.4147, 37.9687],
    [-2.4147, 37.9647],
]


class _MockHTTPResponse:
    def __init__(self, payload: Any, status: int = 200) -> None:
        self._raw = json.dumps(payload).encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_MockHTTPResponse":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        return False


def _encode_buzz_wav(f0_hz: float = 220.0, duration_s: float = 2.0, sr: int = 16000) -> bytes:
    n = int(round(duration_s * sr))
    t = np.arange(n, dtype=np.float64) / float(sr)
    wave_arr = (
        0.22 * np.sin(2.0 * math.pi * f0_hz * t)
        + 0.11 * np.sin(2.0 * math.pi * 2.0 * f0_hz * t)
        + 0.003 * np.random.default_rng(19).normal(size=n)
    )
    pcm = (np.clip(wave_arr, -1.0, 1.0) * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


@pytest.fixture(autouse=True)
def _isolate_e2e_state(monkeypatch: pytest.MonkeyPatch):
    sec_mod._RATE_LIMIT_BUCKETS.clear()
    grid_mod._POLYGON_GRID_CACHE.clear()
    grid_mod._CDSE_TOKEN_CACHE["token"] = None
    grid_mod._CDSE_TOKEN_CACHE["expires_at"] = 0.0
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()
    gov_mod.reset_swarm_governance_state()

    for key in (
        "CDSE_CLIENT_ID",
        "CDSE_CLIENT_SECRET",
        "CRON_SECRET",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
    ):
        monkeypatch.delenv(key, raising=False)

    yield

    gov_mod.reset_swarm_governance_state()
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()
    grid_mod._POLYGON_GRID_CACHE.clear()
    sec_mod._RATE_LIMIT_BUCKETS.clear()


# ---------------------------------------------------------------------------
# AC1 (R1): Sensor, Acoustic & Satellite Models + Zero Fabrication Contracts
# ---------------------------------------------------------------------------


def test_ac1_r1_artifacts_calibration_and_api_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    # 1. Coupled Sensor + Acoustic + Satellite validation artifact
    artifact_path = REPO_ROOT / "ml" / "fusion" / "artifacts" / "sensor_acoustic_satellite_validation.json"
    assert artifact_path.exists(), f"Missing R1 validation artifact: {artifact_path}"
    artifact = json.loads(artifact_path.read_text(encoding="utf-8"))
    assert artifact["sensors_connected"] is False
    assert artifact["summary"]["total_scenarios"] == 6
    assert artifact["summary"]["passed_scenarios"] == 6
    assert artifact["summary"]["all_passed"] is True
    assert len(artifact["scenarios"]) == 6
    assert all(s["passed"] is True for s in artifact["scenarios"])

    # 2. BeeSound v5.0 calibration_v5 gates
    cal_report = run_calibration_benchmark(
        sample_rate=16000,
        duration_s=3.0,
        seed=2026,
        n_jitter_replicates=2,
    )
    assert cal_report["track_a"]["ece_10bin"] <= 0.04
    assert cal_report["track_a"]["noise_far"] <= 0.03
    assert cal_report["track_b_pam"]["precision_1s"] >= 0.90
    assert cal_report["all_gates_passed"] is True

    # 3. Integrated API endpoints on api.index.app without fabricating sensor/spectral data
    client = TestClient(index_mod.app)

    async def _fake_acoustic_user(_req: Request) -> Tuple[Dict[str, Any], None]:
        return {"id": "e2e-pam-user"}, None

    monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_acoustic_user)

    wav_bytes = _encode_buzz_wav(f0_hz=220.0, duration_s=2.0)
    r_pam = client.post(
        "/api/v1/acoustic/pollination-pam",
        content=wav_bytes,
        headers={"Content-Type": "audio/wav"},
    )
    assert r_pam.status_code == 200
    pam_body = r_pam.json()
    assert pam_body["ok"] is True
    assert pam_body["sensors_connected"] is False
    assert pam_body["pam_weights_loaded"] is False
    assert pam_body["evidence_tier"] == "pollination-telemetry"
    assert pam_body["valid_windows"] == 2
    assert pam_body["pollination_activity_index"] > 0.0

    # Satellite polygon-grid with mocked Element84 STAC (no CDSE credentials -> zero spectral fabrication)
    stac_payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "S2A_E2E_TEST",
                "collection": "sentinel-2-l2a",
                "properties": {
                    "datetime": "2026-12-18T07:45:00Z",
                    "eo:cloud_cover": 8.0,
                    "platform": "sentinel-2a",
                },
            }
        ],
    }

    def _fake_stac_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        assert "earth-search.aws.element84.com/v1/search" in req.full_url
        return _MockHTTPResponse(stac_payload)

    monkeypatch.setattr(urllib.request, "urlopen", _fake_stac_urlopen)

    r_grid = client.post(
        "/api/v1/satellite/polygon-grid",
        json={"polygon": KENYA_FARM_POLYGON, "cell_size_m": 150.0, "lookback_days": 30},
    )
    assert r_grid.status_code == 200
    grid_body = r_grid.json()
    assert grid_body["spectral_status"] == "stac_scene_metadata_only"
    assert grid_body["cell_count"] >= 1
    agro = grid_body["agronomic_summary"]
    assert agro["valid_spectral_cells"] == 0
    assert agro["mean_ndvi"] is None
    assert agro["mean_ndmi"] is None
    assert agro["drop_point_audit"]["status"] == "awaiting_spectral_data"


# ---------------------------------------------------------------------------
# AC2 (R2): BeeYield Dashboard Tools & System Status Integration
# ---------------------------------------------------------------------------


def test_ac2_r2_dashboard_system_status_and_no_regressions() -> None:
    client = TestClient(index_mod.app)
    r = client.get("/api/v1/dashboard/system-status")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "operational"

    # Vision
    assert body["vision"]["system"] == "BeeHealthAI"
    assert isinstance(body["vision"]["class_count"], int)

    # Acoustic (quarantine + Pollination PAM)
    assert body["acoustic"]["checkpoint_quarantined"] is True
    assert body["acoustic"]["checkpoint_loaded"] is False
    assert isinstance(body["acoustic"]["pollination_pam"], dict)
    assert body["acoustic"]["pollination_pam"]["available"] is True

    # Satellite EO
    assert body["satellite"]["stac_fallback_ready"] is True
    assert body["satellite"]["polygon_grid_endpoint"] == "/api/v1/satellite/polygon-grid"

    # Ceba AI Training & Swarm Governance live integrations
    assert body["ceba_training"]["available"] is True
    assert body["ceba_training"]["sensors_connected"] is False
    assert body["swarm_governance"]["available"] is True
    assert body["swarm_governance"]["swarms_count"] == 5
    assert body["swarm_governance"]["invariants_valid"] is True


# ---------------------------------------------------------------------------
# AC3 (R3): Ceba AI Hourly Training, Daily Manifest & Concise Updates (Vercel)
# ---------------------------------------------------------------------------


def test_ac3_r3_vercel_cron_and_ceba_training_e2e(monkeypatch: pytest.MonkeyPatch) -> None:
    vercel_cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    crons = vercel_cfg.get("crons") or []
    assert all(c.get("schedule") != "0 * * * *" for c in crons)
    assert {"path": "/api/v1/ceba/training/daily-sync", "schedule": "0 5 * * *"} in crons
    hourly_wf = (REPO_ROOT / ".github" / "workflows" / "ceba-hourly-training.yml").read_text(encoding="utf-8")
    assert "0 * * * *" in hourly_wf
    assert "/api/v1/ceba/training/hourly-run" in hourly_wf

    client = TestClient(index_mod.app)
    monkeypatch.setenv("CRON_SECRET", "e2e-cron-secret")

    async def _deny_admin(_req: Request) -> Tuple[None, JSONResponse]:
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(admin_mod, "_require_admin_user", _deny_admin)

    # Unauthorized callers receive 404 concealment on hourly-run & daily-manifest
    assert client.get("/api/v1/ceba/training/hourly-run").status_code == 404
    assert client.post("/api/v1/ceba/training/hourly-run", json={}).status_code == 404
    assert client.get("/api/v1/ceba/training/daily-manifest").status_code == 404
    assert client.post("/api/v1/ceba/training/daily-manifest", json={}).status_code == 404
    assert client.get("/api/v1/ceba/training/updates").status_code == 401

    cron_headers = {"Authorization": "Bearer e2e-cron-secret"}

    # Step 1: Trigger GET & POST hourly-run
    r_hr_get = client.get("/api/v1/ceba/training/hourly-run?date=2026-12-20", headers=cron_headers)
    assert r_hr_get.status_code == 200
    assert r_hr_get.json()["sensors_connected"] is False

    r_hr_post = client.post(
        "/api/v1/ceba/training/hourly-run",
        headers=cron_headers,
        json={
            "run_hour": "2026-12-20T09:00:00Z",
            "datapoints": [
                {
                    "user_id": "e2e-user-1",
                    "hive_id": "KIB-E2E-1",
                    "observed_hour": "2026-12-20T09:00:00Z",
                    "weather": {"temp_c": 26.0, "wind_10m_kph": 8.2},
                    "flight_verdict": "optimal",
                }
            ],
        },
    )
    assert r_hr_post.status_code == 200
    hr_body = r_hr_post.json()
    assert hr_body["run_id"] == "ceba-hourly-2026122009"
    assert hr_body["sensors_connected"] is False
    hu = hr_body["hourly_update"]
    assert 10 <= len(hu["headline"]) <= 90
    assert 20 <= len(hu["summary"]) <= 260
    assert 1 <= len(hu["bullets"]) <= 3

    # Step 2: Generate GET & POST daily-manifest and verify deterministic SHA-256
    r_man_get = client.get("/api/v1/ceba/training/daily-manifest?date=2026-12-20", headers=cron_headers)
    r_man_post = client.post(
        "/api/v1/ceba/training/daily-manifest",
        headers=cron_headers,
        json={"date": "2026-12-20"},
    )
    assert r_man_get.status_code == 200
    assert r_man_post.status_code == 200
    man_get = r_man_get.json()
    man_post = r_man_post.json()
    assert len(man_get["manifest_sha256"]) == 64
    assert man_get["manifest_sha256"] == man_post["manifest_sha256"]
    assert man_get["sensors_connected"] is False
    assert man_get["quality_gates"]["zero_sensor_fabrication"] is True
    du = man_get["daily_update"]
    assert 10 <= len(du["headline"]) <= 100
    assert 20 <= len(du["summary"]) <= 280
    assert 1 <= len(du["highlights"]) <= 4

    # Step 3: Fetch concise updates as authenticated BeeYield user
    async def _fake_verified_user(_req: Request) -> Tuple[Dict[str, Any], None]:
        return {"id": "e2e-farmer", "email": "farmer@beeyield.com", "email_confirmed_at": "2026-12-20T00:00:00Z"}, None

    async def _allow_beeyield(_user: Dict[str, Any]) -> bool:
        return True

    monkeypatch.setattr(sec_mod, "require_verified_user", _fake_verified_user)
    monkeypatch.setattr(sec_mod, "user_has_beeyield_access", _allow_beeyield)

    r_upd = client.get(
        "/api/v1/ceba/training/updates?date=2026-12-20",
        headers={"Authorization": "Bearer e2e-user-jwt"},
    )
    assert r_upd.status_code == 200
    upd_body = r_upd.json()
    assert upd_body["sensors_connected"] is False
    assert upd_body["hourly_update"]["headline"] == hu["headline"]
    assert upd_body["daily_update"]["headline"] == du["headline"]
    assert upd_body["daily_manifest"]["manifest_sha256"] == man_get["manifest_sha256"]


# ---------------------------------------------------------------------------
# AC4 (R4): Timothy Chief AI Officer & CEO Update Across Artifacts & Backend
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "rel_path",
    [
        "src/pages/Team.tsx",
        "src/components/beeyield/LeadershipSection.tsx",
        "index.html",
        "public/llms.txt",
        "public/index.md",
        "public/llms-full.txt",
        "backend/app/api/api_v1/endpoints/company.py",
    ],
)
def test_ac4_r4_timothy_chief_ai_officer_and_ceo_artifacts(rel_path: str) -> None:
    content = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
    assert "Timothy Nduva" in content
    assert "Chief AI Officer" in content
    assert "CEO" in content
    assert CHIEF_AI_OFFICER_MANDATE in content


def test_ac4_r4_backend_team_api_returns_timothy(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api.api_v1.endpoints import company as company_ep

    async def _empty_db_select(*args: Any, **kwargs: Any) -> list[Dict[str, Any]]:
        return []

    monkeypatch.setattr(company_ep, "db_select", _empty_db_select)
    client = TestClient(index_mod.app)
    r = client.get("/api/v1/company/team")
    assert r.status_code == 200
    members = r.json()
    timothy = next((m for m in members if m.get("name") == "Timothy Nduva"), None)
    assert timothy is not None
    assert "Chief AI Officer" in str(timothy.get("role", ""))
    assert "CEO" in str(timothy.get("role", ""))
    assert CHIEF_AI_OFFICER_MANDATE in str(timothy.get("bio", ""))


# ---------------------------------------------------------------------------
# AC5 (R5): Swarm & Supervisor Structure Governance API & Docs
# ---------------------------------------------------------------------------


def test_ac5_r5_swarm_governance_api_actions_and_docs(monkeypatch: pytest.MonkeyPatch) -> None:
    doc_path = REPO_ROOT / "docs" / "SWARM_SUPERVISOR_GOVERNANCE.md"
    assert doc_path.exists()
    doc_text = doc_path.read_text(encoding="utf-8")
    for required_term in (
        "Overall Supervisor",
        "Swarm Supervisor",
        "Swarm Assistant",
        "report",
        "hire",
        "fire",
        "advise",
        "oversee",
    ):
        assert required_term in doc_text

    client = TestClient(index_mod.app)

    # Read topology via GET /api/v1/swarms/governance
    r_gov = client.get("/api/v1/swarms/governance")
    assert r_gov.status_code == 200
    gov_body = r_gov.json()
    assert gov_body["invariants"]["valid"] is True
    assert len(gov_body["swarms"]) == 5
    assert gov_body["overall_supervisor"]["powers"] == ["report", "hire", "fire", "advise", "oversee"]
    for swarm in gov_body["swarms"]:
        assert swarm["supervisor"]["status"] == "active"
        assert swarm["assistant"]["status"] == "active"
        assert len(swarm["specialists"]) >= 1
        assert all(sp["level"] in {"mid", "senior"} for sp in swarm["specialists"])

    # Unauthorized action must return 404 concealment
    async def _deny_admin(_req: Request) -> Tuple[None, JSONResponse]:
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(admin_mod, "_require_admin_user", _deny_admin)
    assert client.post("/api/v1/swarms/governance/action", json={"action": "report"}).status_code == 404

    # Authorized sole-admin exercises all 5 Overall Supervisor powers via API
    async def _allow_admin(_req: Request) -> Tuple[Dict[str, Any], None]:
        return {"id": "admin-e2e", "email": "timothynduva349@gmail.com"}, None

    monkeypatch.setattr(admin_mod, "_require_admin_user", _allow_admin)
    admin_headers = {"Authorization": "Bearer e2e-admin-jwt"}

    r_rep = client.post("/api/v1/swarms/governance/action", headers=admin_headers, json={"action": "report"})
    assert r_rep.status_code == 200
    assert r_rep.json()["report"]["swarms_count"] == 5

    r_hire = client.post(
        "/api/v1/swarms/governance/action",
        headers=admin_headers,
        json={
            "action": "hire",
            "target_swarm_id": "swarm-r1-models",
            "role_id": "e2e-mid-role",
            "role_title": "Mid-Level Acceptance Verifier",
            "level": "mid",
            "charter": "Verifies cross-modal fixtures.",
        },
    )
    assert r_hire.status_code == 200
    assert r_hire.json()["hired_role"]["role_id"] == "e2e-mid-role"
    assert r_hire.json()["invariants"]["valid"] is True

    r_fire = client.post(
        "/api/v1/swarms/governance/action",
        headers=admin_headers,
        json={
            "action": "fire",
            "target_swarm_id": "swarm-r1-models",
            "role_id": "e2e-mid-role",
            "reason": "E2E verification complete",
        },
    )
    assert r_fire.status_code == 200
    assert r_fire.json()["fired_role"]["role_id"] == "e2e-mid-role"
    assert r_fire.json()["invariants"]["valid"] is True

    r_adv = client.post(
        "/api/v1/swarms/governance/action",
        headers=admin_headers,
        json={
            "action": "advise",
            "target_swarm_id": "swarm-r2-dashboard",
            "topic": "Gate 1 Check",
            "guidance": "Preserve zero-fabrication diagnostic badges.",
        },
    )
    assert r_adv.status_code == 200
    assert r_adv.json()["advisory"]["topic"] == "Gate 1 Check"

    r_ovs = client.post("/api/v1/swarms/governance/action", headers=admin_headers, json={"action": "oversee"})
    assert r_ovs.status_code == 200
    assert r_ovs.json()["invariants"]["valid"] is True
    assert r_ovs.json()["oversight_report"]["hired_events"] == 1
    assert r_ovs.json()["oversight_report"]["fired_events"] == 1
