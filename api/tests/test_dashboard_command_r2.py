"""
Tests for Milestone M2 (BeeYield Dashboard Command Center R2):
  - `build_dashboard_system_status()` extended fields:
      * `acoustic.checkpoint_quarantined`, `acoustic.quarantine_reason`, `acoustic.pollination_pam`
      * `satellite` (`provider`, `cdse_configured`, `stac_fallback_ready`, `polygon_grid_endpoint`)
      * `ceba_training` (graceful standby default on ImportError + live summary integration)
      * `swarm_governance` (graceful standby default on ImportError + live summary integration)
  - Routes `/api/v1/dashboard/system-status`, `/api/dashboard/system-status`,
    `/api/v1/dashboard/workspace-prefs`, `/api/dashboard/workspace-prefs`:
      * Auth enforcement (401 without bearer token)
      * Strict CORS allowlist enforcement (no wildcard '*', evil origin blocked)
      * Workspace preferences GET/PUT persistence & remote failure fallback
"""

from __future__ import annotations

import builtins
import sys
import types
from pathlib import Path
from typing import Any, Dict

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._dashboard_command as dash_mod  # noqa: E402


def _make_client() -> TestClient:
    app = FastAPI()
    dash_mod.register_dashboard_command_routes(app)
    return TestClient(app)


def test_build_dashboard_system_status_includes_r2_fields(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CDSE_CLIENT_ID", raising=False)
    monkeypatch.delenv("CDSE_CLIENT_SECRET", raising=False)

    payload = dash_mod.build_dashboard_system_status()

    assert payload["status"] == "operational"
    assert isinstance(payload["checked_at"], str) and "T" in payload["checked_at"]

    # Vision preserved
    vision = payload["vision"]
    assert vision["system"] == "BeeHealthAI"
    assert isinstance(vision["class_count"], int)

    # Acoustic quarantine + pollination PAM metadata
    acoustic = payload["acoustic"]
    assert acoustic["checkpoint_quarantined"] is True
    assert isinstance(acoustic["quarantine_reason"], str) and "0.65" in acoustic["quarantine_reason"]
    pam = acoustic["pollination_pam"]
    assert isinstance(pam, dict)
    assert pam["available"] is True
    assert pam["pam_weights_loaded"] is False
    assert pam["window_sec"] == 1.0
    assert pam["target_precision"] == 0.90

    # Satellite EO readiness
    satellite = payload["satellite"]
    assert satellite["provider"] == "Copernicus Sentinel-2 L2A (CDSE) + Element84 STAC"
    assert satellite["cdse_configured"] is False
    assert satellite["stac_fallback_ready"] is True
    assert satellite["polygon_grid_endpoint"] == "/api/v1/satellite/polygon-grid"

    # Infrastructure preserved
    infra = payload["infrastructure"]
    assert set(infra.keys()) >= {
        "supabase_configured",
        "cnpg_rw_configured",
        "cnpg_ro_configured",
        "ml_vision_api_configured",
        "ceba_gemini_configured",
    }

    # Setting both CDSE credentials flips cdse_configured to True
    monkeypatch.setenv("CDSE_CLIENT_ID", "cdse-id-test")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "cdse-secret-test")
    payload_cdse = dash_mod.build_dashboard_system_status()
    assert payload_cdse["satellite"]["cdse_configured"] is True


def test_build_dashboard_system_status_optional_ceba_and_swarm_imports(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_import = builtins.__import__

    def _blocked_import(name: str, globals: Any = None, locals: Any = None, fromlist: Any = (), level: int = 0):
        if name in {
            "api._ceba_training_pipeline",
            "_ceba_training_pipeline",
            "api._swarm_governance",
            "_swarm_governance",
        }:
            raise ImportError(f"Simulated missing optional module: {name}")
        return real_import(name, globals, locals, fromlist, level)

    monkeypatch.setattr(builtins, "__import__", _blocked_import)
    standby = dash_mod.build_dashboard_system_status()
    assert standby["ceba_training"]["available"] is False
    assert standby["ceba_training"]["status"] == "standby"
    assert standby["ceba_training"]["sensors_connected"] is False
    assert standby["swarm_governance"]["available"] is False
    assert standby["swarm_governance"]["status"] == "standby"

    # Restore real import and inject mock modules to verify live integration path
    monkeypatch.setattr(builtins, "__import__", real_import)

    fake_ceba = types.ModuleType("api._ceba_training_pipeline")
    fake_ceba.get_pipeline_status_summary = lambda: {  # type: ignore[attr-defined]
        "available": True,
        "status": "active",
        "hourly_cron": "0 * * * *",
        "daily_cron": "0 5 * * *",
        "hourly_runs_recorded": 4,
        "daily_manifests_recorded": 1,
        "latest_hourly_update": {"headline": "Ceba AI Hourly Update: 120 records trained."},
        "latest_daily_update": {"headline": "Ceba AI Daily Digest: All gates passed."},
        "sensors_connected": False,
    }

    fake_swarm = types.ModuleType("api._swarm_governance")
    fake_swarm.get_governance_summary = lambda: {  # type: ignore[attr-defined]
        "available": True,
        "status": "active",
        "swarms_count": 5,
        "invariants_valid": True,
        "overall_supervisor": "Chief AI & Engineering Supervisor",
        "governance_endpoint": "/api/v1/swarms/governance",
    }

    monkeypatch.setitem(sys.modules, "api._ceba_training_pipeline", fake_ceba)
    monkeypatch.setitem(sys.modules, "api._swarm_governance", fake_swarm)

    live = dash_mod.build_dashboard_system_status()
    assert live["ceba_training"]["available"] is True
    assert live["ceba_training"]["hourly_runs_recorded"] == 4
    assert live["swarm_governance"]["available"] is True
    assert live["swarm_governance"]["swarms_count"] == 5
    assert live["swarm_governance"]["invariants_valid"] is True


def test_build_dashboard_system_status_integrates_real_ceba_and_swarm_modules() -> None:
    import api._ceba_training_pipeline as ceba_mod
    import api._swarm_governance as swarm_mod

    ceba_summary = ceba_mod.get_pipeline_status_summary()
    swarm_summary = swarm_mod.get_governance_summary()

    status_payload = dash_mod.build_dashboard_system_status()
    ceba = status_payload["ceba_training"]
    swarm = status_payload["swarm_governance"]

    # Real _ceba_training_pipeline normalization: both canonical and legacy keys present
    assert ceba["available"] is (ceba_summary.get("status") == "active")
    assert ceba["available"] is True
    assert ceba["status"] == "active"
    assert isinstance(ceba["hourly_runs_recorded"], int)
    assert ceba["hourly_runs_recorded"] == ceba_summary["cached_hourly_runs"]
    assert ceba["cached_hourly_runs"] == ceba_summary["cached_hourly_runs"]
    assert isinstance(ceba["daily_manifests_recorded"], int)
    assert ceba["daily_manifests_recorded"] == ceba_summary["cached_daily_manifests"]
    assert ceba["cached_daily_manifests"] == ceba_summary["cached_daily_manifests"]
    assert ceba["hourly_cron"] == ceba_summary["cron_schedule_hourly"] == "0 * * * *"
    assert ceba["daily_cron"] == ceba_summary["cron_schedule_daily"] == "0 5 * * *"
    assert ceba["sensors_connected"] is False

    # Real _swarm_governance integration
    assert swarm["available"] is True
    assert swarm["status"] == swarm_summary["status"] == "active"
    assert swarm["swarms_count"] == swarm_summary["swarms_count"] == 5
    assert swarm["invariants_valid"] is True
    assert swarm["governance_endpoint"] == "/api/v1/swarms/governance"


def test_dashboard_system_status_routes_and_cors() -> None:
    client = _make_client()

    for path in ("/api/v1/dashboard/system-status", "/api/dashboard/system-status"):
        r_evil = client.get(path, headers={"Origin": "https://evil.example.com"})
        assert r_evil.status_code == 200
        assert r_evil.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
        body = r_evil.json()
        assert body["status"] == "operational"
        assert "satellite" in body
        assert "ceba_training" in body
        assert "swarm_governance" in body
        assert "pollination_pam" in body["acoustic"]

        r_local = client.get(path, headers={"Origin": "http://localhost:5173"})
        assert r_local.status_code == 200
        assert r_local.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_workspace_prefs_requires_auth_and_enforces_cors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_URL_BEEYIELD", raising=False)
    client = _make_client()

    for path in ("/api/v1/dashboard/workspace-prefs", "/api/dashboard/workspace-prefs"):
        r_get = client.get(path, headers={"Origin": "https://evil.example.com"})
        assert r_get.status_code == 401
        assert r_get.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

        r_put = client.put(
            path,
            json={"active_apiary_id": "ap-1"},
            headers={"Origin": "http://localhost:5173"},
        )
        assert r_put.status_code == 401
        assert r_put.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_workspace_prefs_get_and_put_authenticated(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()

    async def _fake_require_user(_request: Any):
        return {
            "id": "user-r2-123",
            "user_metadata": {
                "beeyield_workspace": {
                    "active_apiary_id": "apiary-kibwezi",
                    "active_hive_id": "hive-07",
                    "last_active_tab": "reports-exports",
                    "updated_at": "2026-12-20T08:00:00Z",
                }
            },
        }, None

    monkeypatch.setattr(dash_mod, "require_beeyield_user", _fake_require_user)
    monkeypatch.setattr(dash_mod, "_beeyield_supabase_creds", lambda: ("https://sb.example.co", "anon-key", ""))

    # GET returns stored preferences cleanly
    r_get = client.get(
        "/api/v1/dashboard/workspace-prefs",
        headers={"Authorization": "Bearer test-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_get.status_code == 200
    assert r_get.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    assert r_get.json()["active_apiary_id"] == "apiary-kibwezi"
    assert r_get.json()["active_hive_id"] == "hive-07"
    assert r_get.json()["last_active_tab"] == "reports-exports"

    # Mock httpx.AsyncClient.put for remote persistence success & fallback
    captured_payloads: list[Dict[str, Any]] = []

    class _FakeResp:
        def __init__(self, status_code: int) -> None:
            self.status_code = status_code

    class _FakeAsyncClient:
        response_code = 200

        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_FakeAsyncClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def put(self, url: str, headers: Dict[str, str], json: Dict[str, Any]) -> _FakeResp:
            captured_payloads.append({"url": url, "headers": headers, "json": json})
            return _FakeResp(self.response_code)

    monkeypatch.setattr(dash_mod.httpx, "AsyncClient", _FakeAsyncClient)

    r_put_ok = client.put(
        "/api/dashboard/workspace-prefs",
        headers={"Authorization": "Bearer test-jwt", "Origin": "http://localhost:5173"},
        json={
            "active_apiary_id": "  apiary-nyeri  ",
            "active_hive_id": "hive-12",
            "last_active_tab": "about-ai",
        },
    )
    assert r_put_ok.status_code == 200
    assert r_put_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    body_ok = r_put_ok.json()
    assert body_ok["saved_remotely"] is True
    assert body_ok["active_apiary_id"] == "apiary-nyeri"
    assert body_ok["active_hive_id"] == "hive-12"
    assert body_ok["last_active_tab"] == "about-ai"
    assert captured_payloads and captured_payloads[0]["url"].endswith("/auth/v1/user")

    # Remote error returns graceful saved_remotely=False without 500
    _FakeAsyncClient.response_code = 502
    r_put_fail = client.put(
        "/api/v1/dashboard/workspace-prefs",
        headers={"Authorization": "Bearer test-jwt", "Origin": "https://www.beeyield.com"},
        json={"last_active_tab": ""},
    )
    assert r_put_fail.status_code == 200
    body_fail = r_put_fail.json()
    assert body_fail["saved_remotely"] is False
    assert body_fail["last_active_tab"] == "home"
