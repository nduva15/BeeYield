"""
Unit & Integration Tests for Milestone M3:
CEBA AI Hourly Training Pipeline, Daily Manifests, Concise Updates & Vercel Cron.
"""

from __future__ import annotations

import ast
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List
import urllib.request

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import pytest

import api._admin_beeyield as admin_mod
import api._ceba_training_pipeline as pipeline_mod
import api._satellite_hourly as sat_mod
import api._security_guards as sec_mod

REPO_ROOT = Path(__file__).resolve().parents[2]


class _MockHTTPResp:
    def __init__(self, payload: Any, status: int = 200) -> None:
        self._raw = json.dumps(payload).encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_MockHTTPResp":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        return False


@pytest.fixture(autouse=True)
def _reset_pipeline_state(monkeypatch: pytest.MonkeyPatch):
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()
    for env_key in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "CRON_SECRET",
    ):
        monkeypatch.delenv(env_key, raising=False)
    yield
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()


def _make_client() -> TestClient:
    app = FastAPI()
    sat_mod.register_satellite_hourly_routes(app)
    pipeline_mod.register_ceba_training_pipeline_routes(app)
    return TestClient(app)


def test_vercel_json_hourly_cron_and_existing_routes_preserved() -> None:
    cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    crons: List[Dict[str, str]] = cfg.get("crons") or []
    # Vercel Hobby rejects sub-daily crons; keep daily crons in vercel.json and run hourly via GitHub Actions
    assert all(c.get("schedule") != "0 * * * *" for c in crons)
    assert {"path": "/api/v1/ceba/training/daily-sync", "schedule": "0 5 * * *"} in crons
    assert {"path": "/api/v1/whatsapp/cron/daily-briefings", "schedule": "0 6 * * *"} in crons
    assert {"path": "/api/v1/messaging/cron/proactive", "schedule": "0 7 * * *"} in crons
    hourly_wf = (REPO_ROOT / ".github" / "workflows" / "ceba-hourly-training.yml").read_text(encoding="utf-8")
    assert "0 * * * *" in hourly_wf
    assert "/api/v1/ceba/training/hourly-run" in hourly_wf
    assert len(cfg.get("rewrites") or []) >= 10
    assert len(cfg.get("redirects") or []) >= 5
    assert len(cfg.get("headers") or []) >= 5


def test_pipeline_serverless_import_isolation() -> None:
    src = (REPO_ROOT / "api" / "_ceba_training_pipeline.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    forbidden_top_level = {
        "backend",
        "torch",
        "cv2",
        "scipy",
        "librosa",
        "httpx",
        "api._satellite_hourly",
        "_satellite_hourly",
    }
    top_imports = set()
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                top_imports.add(alias.name.split(".")[0])
                top_imports.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            top_imports.add(node.module.split(".")[0])
            top_imports.add(node.module)
    assert not (top_imports & forbidden_top_level), f"Disallowed top-level imports: {top_imports & forbidden_top_level}"


def test_hourly_training_run_concise_updates_and_local_datasets(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    monkeypatch.setenv("CRON_SECRET", "hourly-cron-secret")

    payload = {
        "run_hour": "2026-12-20T09:00:00Z",
        "datapoints": [
            {
                "user_id": "u-hourly-1",
                "hive_id": "KIB-101",
                "observed_hour": "2026-12-20T09:00:00Z",
                "weather": {"temp_c": 26.2, "wind_10m_kph": 9.4},
                "flight_verdict": "optimal",
            },
            {
                "user_id": "u-hourly-1",
                "hive_id": "KIB-101",
                "observed_hour": "2026-12-20T09:00:00Z",
                "weather": {"temp_c": 26.2, "wind_10m_kph": 9.4},
                "flight_verdict": "optimal",
            },
        ],
        "datasets": [
            {
                "dataset_id": "field_verified_notes",
                "name": "Field Verified Notes",
                "source": "field:kibwezi",
                "records": [
                    {"id": "n1", "label": "healthy", "verification_status": "farmer_verified"},
                    {"id": "n2", "label": "nectar_flow", "verification_status": "corroborated_multimodal"},
                ],
            }
        ],
    }
    resp = client.post(
        "/api/v1/ceba/training/hourly-run",
        json=payload,
        headers={"Authorization": "Bearer hourly-cron-secret"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["run_id"] == "ceba-hourly-2026122009"
    assert body["run_hour"] == "2026-12-20T09:00:00Z"
    assert body["sensors_connected"] is False
    assert body["records_trained"] >= 3
    assert body["users_updated"] >= 1
    assert "u-hourly-1" in sat_mod._CEBA_TRAINED_MODELS

    ds_ids = {d["dataset_id"] for d in body["datasets_processed"]}
    assert "caller_hourly_datapoints" in ds_ids
    assert "field_verified_notes" in ds_ids
    assert "ceba_knowledge_corpus" in ds_ids
    for d in body["datasets_processed"]:
        assert len(d["sha256"]) == 64

    hu = body["hourly_update"]
    assert 10 <= len(hu["headline"]) <= 90
    assert 20 <= len(hu["summary"]) <= 260
    assert 1 <= len(hu["bullets"]) <= 3
    for bullet in hu["bullets"]:
        assert 5 <= len(bullet) <= 110
    datetime.fromisoformat(hu["emitted_at"])


def test_daily_manifest_aggregation_sha256_and_concise_daily_update(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    monkeypatch.setenv("CRON_SECRET", "hourly-cron-secret")

    r1 = client.post(
        "/api/v1/ceba/training/hourly-run",
        json={
            "run_hour": "2026-12-20T08:00:00Z",
            "datapoints": [
                {
                    "user_id": "u-daily-1",
                    "hive_id": "H-1",
                    "observed_hour": "2026-12-20T08:00:00Z",
                    "weather": {"temp_c": 24.0, "wind_10m_kph": 7.5},
                    "flight_verdict": "optimal",
                }
            ],
        },
        headers={"Authorization": "Bearer hourly-cron-secret"},
    )
    assert r1.status_code == 200

    r2 = client.post(
        "/api/v1/ceba/training/hourly-run",
        json={
            "run_hour": "2026-12-20T09:00:00Z",
            "datapoints": [
                {
                    "user_id": "u-daily-1",
                    "hive_id": "H-2",
                    "observed_hour": "2026-12-20T09:00:00Z",
                    "weather": {"temp_c": 25.5, "wind_10m_kph": 8.0},
                    "flight_verdict": "optimal",
                }
            ],
        },
        headers={"Authorization": "Bearer hourly-cron-secret"},
    )
    assert r2.status_code == 200

    m1 = client.get(
        "/api/v1/ceba/training/daily-manifest?date=2026-12-20",
        headers={"Authorization": "Bearer hourly-cron-secret"},
    )
    m2 = client.post(
        "/api/v1/ceba/training/daily-manifest",
        json={"date": "2026-12-20"},
        headers={"Authorization": "Bearer hourly-cron-secret"},
    )
    assert m1.status_code == 200
    assert m2.status_code == 200
    man1 = m1.json()
    man2 = m2.json()

    assert man1["schema_version"] == "ceba-daily-manifest-v1.0"
    assert man1["manifest_date"] == "2026-12-20"
    assert man1["cron_schedule_hourly"] == "0 * * * *"
    assert man1["cron_schedule_daily"] == "0 5 * * *"
    assert man1["hourly_runs_count"] == 2
    assert man1["hourly_run_ids"] == ["ceba-hourly-2026122008", "ceba-hourly-2026122009"]
    assert len(man1["manifest_sha256"]) == 64
    assert man1["manifest_sha256"] == man2["manifest_sha256"]
    assert man1["quality_gates"] == {
        "zero_sensor_fabrication": True,
        "anti_hallucination_verified": True,
        "non_finite_clean": True,
    }
    assert man1["sensors_connected"] is False
    assert man1["totals"]["hives_covered"] >= 2

    du = man1["daily_update"]
    assert 10 <= len(du["headline"]) <= 100
    assert 20 <= len(du["summary"]) <= 280
    assert 1 <= len(du["highlights"]) <= 4
    for hl in du["highlights"]:
        assert 5 <= len(hl) <= 110
    assert len(du["next_action"]) > 10
    assert du["sensors_connected"] is False


def test_cold_start_supabase_readback_simulation(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "sb-service-role")

    async def _fake_beeyield_user(_request: Request):
        return {"id": "farmer-1", "email": "farmer1@beeyield.com"}, None

    monkeypatch.setattr(pipeline_mod, "_require_beeyield_user_proxy", _fake_beeyield_user)

    persisted_runs = [
        {
            "run_id": "ceba-hourly-2026122010",
            "run_hour": "2026-12-20T10:00:00Z",
            "status": "completed",
            "records_trained": 222,
            "datasets_json": [
                {
                    "dataset_id": "ceba_knowledge_corpus",
                    "name": "CEBA Apiculture Knowledge Corpus",
                    "source": "repo:api/_ceba_knowledge.json",
                    "records": 222,
                    "sha256": "a" * 64,
                }
            ],
            "hourly_update_json": {
                "headline": "Ceba AI Hourly (10:00 UTC): 222 records across 1 dataset.",
                "summary": "Processed 222 verified records. Zero sensor fabrication.",
                "bullets": ["Sources: CEBA Apiculture Knowledge Corpus (222 records)."],
                "emitted_at": "2026-12-20T10:05:00Z",
            },
        }
    ]
    persisted_manifests = [
        {
            "manifest_date": "2026-12-20",
            "manifest_sha256": "b" * 64,
            "hourly_runs_count": 1,
            "manifest_json": {
                "schema_version": "ceba-daily-manifest-v1.0",
                "manifest_id": "ceba-manifest-2026-12-20",
                "manifest_date": "2026-12-20",
                "manifest_sha256": "b" * 64,
                "hourly_runs_count": 1,
                "totals": {"records_trained": 222, "users_trained": 1, "hives_covered": 4, "hourly_datapoints_queued": 0},
                "quality_gates": {"zero_sensor_fabrication": True, "anti_hallucination_verified": True, "non_finite_clean": True},
                "daily_update": {
                    "headline": "Ceba AI Daily (2026-12-20): 222 records in 1 hourly runs.",
                    "summary": "Sealed daily manifest from Supabase cold-start read-back.",
                    "highlights": ["Cadence: 1 hourly run sealed."],
                    "next_action": "Continue hourly cron ingest.",
                    "sensors_connected": False,
                },
            },
            "daily_update_json": {},
        }
    ]

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 5.0) -> _MockHTTPResp:
        url = req.full_url
        if "rest/v1/ceba_training_runs" in url:
            return _MockHTTPResp(persisted_runs)
        if "rest/v1/ceba_daily_manifests" in url:
            return _MockHTTPResp(persisted_manifests)
        return _MockHTTPResp([])

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    # Cold start: in-memory caches are empty
    assert len(pipeline_mod._HOURLY_RUNS) == 0
    assert len(pipeline_mod._DAILY_MANIFESTS) == 0

    runs = pipeline_mod._fetch_persisted_hourly_runs("2026-12-20")
    assert len(runs) == 1
    assert runs[0]["run_id"] == "ceba-hourly-2026122010"

    # Reset caches again and hit /updates endpoint directly
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    r_upd = client.get("/api/v1/ceba/training/updates?date=2026-12-20")
    assert r_upd.status_code == 200
    upd = r_upd.json()
    assert upd["run_id"] == "ceba-hourly-2026122010"
    assert upd["daily_manifest"]["manifest_sha256"] == "b" * 64
    assert upd["sensors_connected"] is False


def test_anti_hallucination_zero_sensor_fabrication_and_non_finite_gates() -> None:
    result = pipeline_mod.run_hourly_ceba_training(
        run_hour="2026-12-20T11:00:00Z",
        caller_datapoints=[
            # Forbidden IoT sensor keys must be stripped; valid weather kept
            {
                "user_id": "u-clean",
                "hive_id": "KIB-10",
                "observed_hour": "2026-12-20T11:00:00Z",
                "weather": {
                    "temp_c": 27.0,
                    "hive_temp_c": 35.4,
                    "hive_weight_kg": 40.0,
                    "bee_count": 21000,
                    "acoustic_db": 61.5,
                    "sensors_connected": True,
                },
                "flight_verdict": "optimal",
            },
            # Unsure verdict must be rejected by anti-hallucination gate
            {
                "user_id": "u-clean",
                "hive_id": "KIB-11",
                "observed_hour": "2026-12-20T11:00:00Z",
                "flight_verdict": "unsure",
            },
            # Untrusted auto-promotion source without verification must be rejected
            {
                "user_id": "u-clean",
                "hive_id": "KIB-12",
                "observed_hour": "2026-12-20T11:00:00Z",
                "source": "ceba_chat",
                "verification_status": "pending",
                "flight_verdict": "optimal",
            },
            # Non-finite value must be rejected
            {
                "user_id": "u-clean",
                "hive_id": "KIB-13",
                "observed_hour": "2026-12-20T11:00:00Z",
                "weather": {"temp_c": float("nan")},
                "flight_verdict": "optimal",
            },
        ],
        caller_datasets=[
            {
                "dataset_id": "mixed_active_learning",
                "name": "Mixed Active Learning",
                "records": [
                    {"id": "ok-1", "source": "framesense", "verification_status": "farmer_verified", "label": "healthy"},
                    {"id": "ok-2", "source": "fusion_disagreement", "verification_status": "corroborated_multimodal", "label": "varroa"},
                    {"id": "bad-1", "source": "llm_auto", "verification_status": "auto", "label": "healthy"},
                    {"id": "bad-2", "source": "beevision", "verification_status": "unsure", "label": "unsure"},
                    {"id": "bad-3", "source": "field", "verification_status": "farmer_verified", "score": float("inf")},
                ],
            }
        ],
    )
    assert result["sensors_connected"] is False
    qg = result["quality_gates"]
    assert qg["zero_sensor_fabrication"] is True
    assert qg["anti_hallucination_filter"] is True
    assert qg["non_finite_rejected_count"] >= 2
    assert qg["anti_hallucination_rejected_count"] >= 4

    # Only the 1 clean datapoint should be indexed, with all forbidden sensor keys stripped
    assert "u-clean:KIB-10:2026-12-20T11:00:00Z" in sat_mod._CEBA_TRAINING_INDEX
    assert "u-clean:KIB-11:2026-12-20T11:00:00Z" not in sat_mod._CEBA_TRAINING_INDEX
    assert "u-clean:KIB-12:2026-12-20T11:00:00Z" not in sat_mod._CEBA_TRAINING_INDEX
    assert "u-clean:KIB-13:2026-12-20T11:00:00Z" not in sat_mod._CEBA_TRAINING_INDEX
    stored = sat_mod._CEBA_TRAINING_INDEX["u-clean:KIB-10:2026-12-20T11:00:00Z"]
    assert stored["weather"] == {"temp_c": 27.0}
    assert stored["sensors_connected"] is False

    mixed_ds = [d for d in result["datasets_processed"] if d["dataset_id"] == "mixed_active_learning"][0]
    assert mixed_ds["records"] == 2


def test_auth_concealment_404_cron_secret_200_and_pii_free_updates(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    monkeypatch.setenv("CRON_SECRET", "top-secret-cron")

    async def _deny_admin(_request: Request):
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(admin_mod, "_require_admin_user", _deny_admin)

    # Unauthorized callers get 404 + strict CORS
    for method, path in (
        ("GET", "/api/v1/ceba/training/hourly-run"),
        ("POST", "/api/v1/ceba/training/hourly-run"),
        ("GET", "/api/v1/ceba/training/daily-manifest"),
        ("POST", "/api/v1/ceba/training/daily-manifest"),
    ):
        r = client.request(method, path, headers={"Origin": "https://evil.example"})
        assert r.status_code == 404
        assert r.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Authorized cron secret returns 200
    r_cron = client.get(
        "/api/v1/ceba/training/hourly-run",
        headers={"Authorization": "Bearer top-secret-cron", "Origin": "https://www.beeyield.com"},
    )
    assert r_cron.status_code == 200

    # Unauthenticated /updates returns 401
    r_upd_unauth = client.get("/api/v1/ceba/training/updates")
    assert r_upd_unauth.status_code == 401

    # Seed PII-containing datapoint and verify /updates leaks zero PII
    pipeline_mod.run_hourly_ceba_training(
        caller_datapoints=[
            {
                "user_id": "secret-uuid-999",
                "user_email": "private-farmer@secretdomain.com",
                "full_name": "Jane Private Farmer",
                "phone": "+254700000999",
                "hive_id": "H-PRIV-1",
                "observed_hour": "2026-12-20T12:00:00Z",
                "latitude": -2.4167,
                "longitude": 37.9667,
                "flight_verdict": "optimal",
            }
        ]
    )

    async def _fake_verified_user(_request: Request):
        return {
            "id": "farmer-2",
            "email": "farmer2@beeyield.com",
            "email_confirmed_at": "2026-12-20T00:00:00Z",
        }, None

    async def _allow_beeyield(_user: Dict[str, Any]) -> bool:
        return True

    monkeypatch.setattr(sec_mod, "require_verified_user", _fake_verified_user)
    monkeypatch.setattr(sec_mod, "user_has_beeyield_access", _allow_beeyield)

    r_upd = client.get("/api/v1/ceba/training/updates", headers={"Authorization": "Bearer valid-user-jwt"})
    assert r_upd.status_code == 200
    raw_json = r_upd.text
    for pii_leak in (
        "private-farmer@secretdomain.com",
        "Jane Private Farmer",
        "+254700000999",
        "secret-uuid-999",
        "farmer2@beeyield.com",
        "-2.4167",
        "37.9667",
    ):
        assert pii_leak not in raw_json


def test_daily_sync_gdd_bloom_nectar_and_manifest_integration(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_client()
    monkeypatch.setenv("CRON_SECRET", "cron-secret-sync")
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "service-role-key")

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResp:
        url = req.full_url
        if "rest/v1/apiaries" in url:
            return _MockHTTPResp([
                {"id": "ap-sync", "user_id": "u-sync", "name": "Makueni Bloom", "latitude": -2.4, "longitude": 37.9}
            ])
        if "rest/v1/hives" in url:
            return _MockHTTPResp([{"id": "hive-sync-1", "apiary_id": "ap-sync", "user_id": "u-sync", "name": "H1"}])
        if "rest/v1/profiles" in url:
            return _MockHTTPResp([{"id": "u-sync", "email": "sync@beeyield.com"}])
        if "api.open-meteo.com" in url:
            return _MockHTTPResp({
                "hourly": {
                    "time": ["2026-12-20T08:00", "2026-12-20T09:00", "2026-12-20T10:00"],
                    "temperature_2m": [18.0, 26.0, 30.0],
                    "wind_speed_10m": [6.0, 7.0, 8.0],
                    "precipitation": [0.0, 0.0, 0.0],
                    "et0_fao_evapotranspiration": [1.0, 1.5, 1.5],
                    "soil_moisture_3_to_9cm": [0.24, 0.25, 0.26],
                    "is_day": [1, 1, 1],
                }
            })
        return _MockHTTPResp({}, status=201)

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    # 1. Valid Sentinel-2 pass -> GDD = max(0, (30 + 18)/2 - 10) = 14.0, valid bloom_window_sync_score & nectar_flow_readiness
    monkeypatch.setattr(sat_mod, "_fetch_cdse_sentinel2_stats", lambda lat, lon: {
        "satellite_status": "valid",
        "satellite_scene_date": "2026-12-19",
        "scene_age_days": 1,
        "cloud_cover_pct": 5.0,
        "ndvi_core_250m": 0.62,
        "ndvi_forage_1500m": 0.64,
        "ndvi_delta_14d": 0.06,
        "evi_forage_1500m": 0.48,
        "ndmi_canopy_moisture": 0.28,
        "ndwi_surface_water": -0.25,
        "yellowness_bloom_index": 0.22,
    })

    r_valid = client.post("/api/v1/ceba/training/daily-sync", headers={"Authorization": "Bearer cron-secret-sync"})
    assert r_valid.status_code == 200
    body_valid = r_valid.json()
    assert body_valid["gdd"] == 14.0
    assert isinstance(body_valid["bloom_window_sync_score"], float)
    assert 0.0 <= body_valid["bloom_window_sync_score"] <= 1.0
    assert body_valid["nectar_flow_readiness"] in {"high", "moderate", "low"}
    assert body_valid["daily_manifest_id"] is not None
    assert body_valid["daily_update"]["sensors_connected"] is False

    # 2. Cloud-masked Sentinel-2 pass -> bloom_window_sync_score is None, nectar_flow_readiness is honest 'cloud_masked'
    monkeypatch.setattr(sat_mod, "_fetch_cdse_sentinel2_stats", lambda lat, lon: {
        "satellite_status": "cloud_masked",
        "satellite_scene_date": None,
        "scene_age_days": None,
        "cloud_cover_pct": 85.0,
        "ndvi_core_250m": None,
        "ndvi_forage_1500m": None,
        "ndvi_delta_14d": None,
        "evi_forage_1500m": None,
        "ndmi_canopy_moisture": None,
        "ndwi_surface_water": None,
        "yellowness_bloom_index": None,
    })

    r_masked = client.post("/api/v1/ceba/training/daily-sync", headers={"Authorization": "Bearer cron-secret-sync"})
    assert r_masked.status_code == 200
    body_masked = r_masked.json()
    assert body_masked["gdd"] == 14.0
    assert body_masked["bloom_window_sync_score"] is None
    assert body_masked["nectar_flow_readiness"] == "cloud_masked"


def test_migration_sql_rls_and_sole_admin_policy() -> None:
    sql_path = REPO_ROOT / "supabase" / "migrations" / "20261220090000_ceba_hourly_training_manifests.sql"
    assert sql_path.exists()
    sql = sql_path.read_text(encoding="utf-8")
    assert "CREATE TABLE IF NOT EXISTS public.ceba_training_runs" in sql
    assert "CREATE TABLE IF NOT EXISTS public.ceba_daily_manifests" in sql
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "FORCE ROW LEVEL SECURITY" in sql
    assert "public.is_sole_admin()" in sql
    assert "USING (true)" in sql  # only on service_role policy
    assert "TO authenticated\n  USING ((SELECT public.is_sole_admin()))" in sql
