"""
Unit & Integration Tests for PRD-08 & PRD-09 Per-Hive Satellite Forage,
3x3 Spatial Heatmap, CEBA AI Hourly Training Ingest/Export, and Admin Summary.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import urllib.request
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

import api._admin_beeyield as admin_mod
import api._satellite_hourly as sat_mod
from api._satellite_hourly import (
    _CDSE_TOKEN_CACHE,
    _CEBA_TRAINED_MODELS,
    _CEBA_TRAINING_INDEX,
    _FORAGE_CACHE,
    _USER_SUMMARY_INDEX,
    _build_spatial_grid_coords,
    _circle_polygon_wgs84,
    _derive_forage_dearth_risk,
    _fetch_cdse_sentinel2_stats,
    register_satellite_hourly_routes,
)


def _make_client() -> TestClient:
    _CEBA_TRAINING_INDEX.clear()
    _CEBA_TRAINED_MODELS.clear()
    _USER_SUMMARY_INDEX.clear()
    _FORAGE_CACHE.clear()
    _CDSE_TOKEN_CACHE["token"] = None
    _CDSE_TOKEN_CACHE["expires_at"] = 0.0
    app = FastAPI()
    register_satellite_hourly_routes(app)
    return TestClient(app)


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


def test_spatial_grid_and_circle_polygon_geometry() -> None:
    grid = _build_spatial_grid_coords(-2.4167, 37.9667)
    assert len(grid) == 9
    center = [c for c in grid if c["cell"] == "Hive"][0]
    assert center["latitude"] == -2.4167
    assert center["longitude"] == 37.9667

    ring = _circle_polygon_wgs84(-2.4167, 37.9667, radius_m=250.0, vertices=16)
    assert len(ring) == 17
    assert ring[0] == ring[-1]


def test_ceba_training_ingest_dedup_export_and_admin_summary(monkeypatch) -> None:
    client = _make_client()
    current_user: Dict[str, Any] = {
        "id": "user-001",
        "email": "farmer@beeyield.com",
        "email_confirmed_at": "2026-12-17T00:00:00Z",
    }

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return current_user
        return None

    async def _fake_admin(request: Request):
        if request.headers.get("X-Test-Admin") == "1":
            return {"id": "admin-001", "email": "timothynduva349@gmail.com"}, None
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(sat_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(sat_mod, "_require_admin_user", _fake_admin)
    monkeypatch.setattr(admin_mod, "_require_admin_user", _fake_admin)

    payload = {
        "user_id": "user-001",
        "user_email": "farmer@beeyield.com",
        "apiary_name": "Kibwezi Main",
        "datapoints": [
            {
                "hive_id": "hive-A",
                "hive_name": "KIB-001",
                "observed_hour": "2026-12-17T08:00:00Z",
                "latitude": -2.4167,
                "longitude": 37.9667,
                "weather": {"temp_c": 24.5, "humidity_pct": 62, "wind_10m_kph": 8.2},
                "soil": {"temp_6cm_c": 23.1, "moisture_3_to_9": 0.18},
                "aqi": {"us_aqi": 45, "pm2_5": 9.5},
                "satellite": {"status": "awaiting_cdse_credentials", "ndvi_forage_1500m": None},
                "flight_verdict": "optimal",
            },
            # Duplicate same hive + hour should deduplicate cleanly
            {
                "hive_id": "hive-A",
                "hive_name": "KIB-001",
                "observed_hour": "2026-12-17T08:00:00Z",
                "latitude": -2.4167,
                "longitude": 37.9667,
                "weather": {"temp_c": 24.5},
                "flight_verdict": "optimal",
            },
        ],
    }

    # Unauthenticated protected calls MUST be rejected
    assert client.post("/api/v1/ceba/training/ingest", json=payload).status_code == 401
    assert client.post("/api/v1/ceba/training/train-now", json={"user_id": "user-001"}).status_code == 401
    assert client.get("/api/v1/ceba/trained-profile?user_id=user-001").status_code == 401
    assert client.get("/api/v1/ceba/user-day-datapoints?user_id=user-001").status_code == 401
    assert client.get("/api/v1/ceba/training/export?format=jsonl&limit=10").status_code == 404
    assert client.post("/api/v1/ceba/training/daily-sync").status_code == 404

    auth_headers = {"Authorization": "Bearer valid-user-token"}
    r_ingest = client.post("/api/v1/ceba/training/ingest", json=payload, headers=auth_headers)
    assert r_ingest.status_code == 200
    body = r_ingest.json()
    assert body["user_total_queued"] == 1
    assert body["sensors_connected"] is False

    # JSONL export format (authorized sole admin)
    r_export = client.get("/api/v1/ceba/training/export?format=jsonl&limit=10", headers={"X-Test-Admin": "1"})
    assert r_export.status_code == 200
    lines = [ln for ln in r_export.text.strip().splitlines() if ln]
    assert len(lines) == 1
    rec = json.loads(lines[0])
    assert rec["input"]["sensors_connected"] is False
    assert rec["output"]["flight_verdict"] == "optimal"

    # Admin summary without JWT MUST return 404 Not Found (concealing admin API routes)
    r_admin_unauth = client.get("/api/v1/admin/daily-datapoints-summary")
    assert r_admin_unauth.status_code == 404

    # Public combined daily data points endpoint (PII-free, linked to frontend)
    r_pub = client.get("/api/v1/public/daily-datapoints")
    assert r_pub.status_code == 200
    pub = r_pub.json()
    assert pub["combined_daily_datapoints"] >= 40
    assert pub["total_users_reporting"] >= 1
    assert pub["sensors_connected"] is False
    assert "users" not in pub

    # Direct per-user CEBA AI training (authenticated owner)
    r_train = client.post("/api/v1/ceba/training/train-now", json={"user_id": "user-001"}, headers=auth_headers)
    assert r_train.status_code == 200
    tr = r_train.json()
    assert tr["status"] == "ceba_ai_trained"
    assert tr["users_trained"] == 1
    assert tr["training_mode"] == "automatic_per_user_zero_upload"

    r_prof = client.get("/api/v1/ceba/trained-profile?user_id=user-001", headers=auth_headers)
    assert r_prof.status_code == 200
    prof = r_prof.json()
    assert prof["training_status"] == "trained"
    assert prof["trained_samples"] == 1
    assert prof["sensors_connected"] is False

    # Cross-user IDOR attempt MUST return 403
    assert client.get("/api/v1/ceba/trained-profile?user_id=other-victim", headers=auth_headers).status_code == 403
    assert client.get("/api/v1/ceba/user-day-datapoints?user_id=other-victim", headers=auth_headers).status_code == 403


def test_invalid_coordinates_rejected() -> None:
    client = _make_client()
    r = client.get("/api/v1/satellite/hive-forage?lat=999&lon=37.9")
    assert r.status_code == 400


def test_per_hive_multiplication_for_184_hives(monkeypatch) -> None:
    client = _make_client()

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "timothy-184", "email": "timothy@beeyield.com"}
        return None

    monkeypatch.setattr(sat_mod, "_verify_bearer_user", _fake_bearer)
    auth_headers = {"Authorization": "Bearer timothy-token"}

    # 184 hives × 24 hours = 4,416 hive-hours × 48 live variables = 211,968 daily data points
    payload = {
        "user_id": "timothy-184",
        "user_email": "timothy@beeyield.com",
        "apiary_id": "kibwezi-main",
        "apiary_name": "Kibwezi Main",
        "report_date": "2026-12-17",
        "hives_tracked": 184,
        "hourly_points_count": 184 * 24,
        "daily_datapoints_total": 184 * 24 * 48,
        "avg_variables_per_hour": 48,
        "datapoints": [
            {
                "hive_id": "KIB-001",
                "hive_name": "KIB-001",
                "observed_hour": "2026-12-17T08:00:00Z",
                "latitude": -2.4167,
                "longitude": 37.9667,
                "measured_variables_count": 48,
                "weather": {"temp_c": 26.5, "humidity_pct": 66},
                "flight_verdict": "optimal",
            }
        ],
    }
    r = client.post("/api/v1/ceba/training/ingest", json=payload, headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["hives_tracked"] == 184
    assert body["user_total_queued"] == 4416
    assert body["user_daily_datapoints_total"] == 211968

    r_pub = client.get("/api/v1/public/daily-datapoints")
    assert r_pub.status_code == 200
    pub = r_pub.json()
    assert pub["total_hives_tracked"] >= 184
    assert pub["combined_hive_hours"] >= 4416
    assert pub["combined_daily_datapoints"] >= 211968

    # Training reports without verified sole-admin JWT MUST return 404 Not Found
    r_rep_unauth = client.get("/api/v1/ceba/training/reports")
    assert r_rep_unauth.status_code == 404

    # Sole-admin payload verifier: rejects forged role metadata & unverified emails, accepts verified sole admin only
    from api._admin_beeyield import _is_admin_user_payload
    assert _is_admin_user_payload({
        "email": "attacker@example.com",
        "email_confirmed_at": "2026-12-17T00:00:00Z",
        "user_metadata": {"role": "admin"},
        "app_metadata": {"role": "super_admin"},
    }) is False
    assert _is_admin_user_payload({
        "email": "info@beeyield.com",
        "email_confirmed_at": "2026-12-17T00:00:00Z",
    }) is False
    assert _is_admin_user_payload({
        "email": "timothynduva349@gmail.com",
        "email_confirmed_at": None,
    }) is False
    assert _is_admin_user_payload({
        "email": "timothynduva349@gmail.com",
        "email_confirmed_at": "2026-12-17T00:00:00Z",
    }) is True

    # Per-user specific-day lookup strictly isolates to requested user_id (authenticated owner)
    r_day = client.get(
        "/api/v1/ceba/user-day-datapoints?user_id=timothy-184&date=2026-12-17",
        headers=auth_headers,
    )
    assert r_day.status_code == 200
    day_data = r_day.json()
    assert day_data["user_id"] == "timothy-184"
    assert day_data["found"] is True
    assert day_data["sensors_connected"] is False

    # Accessing another user's daily datapoints MUST return 403
    r_other = client.get(
        "/api/v1/ceba/user-day-datapoints?user_id=other-user-999&date=2026-12-17",
        headers=auth_headers,
    )
    assert r_other.status_code == 403


def test_security_guards_cors_rate_limit_and_audit_sanitization() -> None:
    from types import SimpleNamespace
    from api._security_guards import check_rate_limit, sanitize_audit_metadata, strict_cors_headers

    # CORS locks to exact allowlist and rejects untrusted origins
    good_req = SimpleNamespace(headers={"origin": "https://www.beeyield.com"})
    bad_req = SimpleNamespace(headers={"origin": "https://evil-attacker.example"})
    assert strict_cors_headers(good_req)["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert strict_cors_headers(bad_req)["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert strict_cors_headers(bad_req)["Access-Control-Allow-Origin"] != "*"

    # Rate limiter blocks after max_requests
    key = "test-login-ip:1.2.3.4"
    assert check_rate_limit(key, max_requests=2, window_seconds=60) is True
    assert check_rate_limit(key, max_requests=2, window_seconds=60) is True
    assert check_rate_limit(key, max_requests=2, window_seconds=60) is False

    # Audit log strips all secret fields
    cleaned = sanitize_audit_metadata({
        "action": "login_failed",
        "password": "super-secret-password",
        "access_token": "jwt-123",
        "cookie": "sid=abc",
        "shop_id": "shop-1",
    })
    assert cleaned == {"action": "login_failed", "shop_id": "shop-1"}


def test_cdse_cloud_mask_gate_over_40_pct_and_awaiting_pass(monkeypatch) -> None:
    _CDSE_TOKEN_CACHE["token"] = "cdse-test-token"
    _CDSE_TOKEN_CACHE["expires_at"] = 9999999999.0
    monkeypatch.setenv("CDSE_CLIENT_ID", "cid")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "csec")

    # 1) Latest pass has 65% clouds (>40% gate), prior pass had 12% clouds (clear)
    cloudy_resp = {
        "data": [
            {
                "interval": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-08T00:00:00Z"},
                "outputs": {
                    "indices": {
                        "bands": {
                            "B0": {"stats": {"mean": 0.62, "sampleCount": 100, "noDataCount": 12}},
                            "B1": {"stats": {"mean": 0.48, "sampleCount": 100, "noDataCount": 12}},
                            "B2": {"stats": {"mean": 0.25, "sampleCount": 100, "noDataCount": 12}},
                            "B3": {"stats": {"mean": -0.31, "sampleCount": 100, "noDataCount": 12}},
                            "B4": {"stats": {"mean": 0.17, "sampleCount": 100, "noDataCount": 12}},
                        }
                    }
                },
            },
            {
                "interval": {"from": "2026-12-08T00:00:00Z", "to": "2026-12-15T00:00:00Z"},
                "outputs": {
                    "indices": {
                        "bands": {
                            "B0": {"stats": {"mean": 0.11, "sampleCount": 100, "noDataCount": 65}},
                            "B1": {"stats": {"mean": 0.09, "sampleCount": 100, "noDataCount": 65}},
                            "B2": {"stats": {"mean": -0.05, "sampleCount": 100, "noDataCount": 65}},
                            "B3": {"stats": {"mean": 0.02, "sampleCount": 100, "noDataCount": 65}},
                            "B4": {"stats": {"mean": 0.01, "sampleCount": 100, "noDataCount": 65}},
                        }
                    }
                },
            },
        ]
    }
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=14: _MockHTTPResp(cloudy_resp))
    res_masked = _fetch_cdse_sentinel2_stats(-2.4167, 37.9667)
    assert res_masked["satellite_status"] == "cloud_masked"
    assert res_masked["cloud_cover_pct"] == 65.0
    assert res_masked["satellite_scene_date"] == "2026-12-08"
    assert res_masked["scene_age_days"] is not None
    for idx_key in (
        "ndvi_core_250m",
        "ndvi_forage_1500m",
        "ndvi_delta_14d",
        "evi_forage_1500m",
        "ndmi_canopy_moisture",
        "ndwi_surface_water",
        "yellowness_bloom_index",
    ):
        assert res_masked[idx_key] is None

    # 2) Zero intervals returned -> awaiting_pass
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=14: _MockHTTPResp({"data": []}))
    res_awaiting = _fetch_cdse_sentinel2_stats(-2.4167, 37.9667)
    assert res_awaiting["satellite_status"] == "awaiting_pass"
    assert res_awaiting["cloud_cover_pct"] is None
    assert res_awaiting["ndvi_forage_1500m"] is None


def test_zero_sensor_sanitization_strict_cors_and_counter_clamping(monkeypatch) -> None:
    client = _make_client()

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "farmer-real-id", "email": "farmer@beeyield.com"}
        return None

    async def _fake_admin(request: Request):
        if request.headers.get("X-Test-Admin") == "1":
            return {"id": "admin-001", "email": "timothynduva349@gmail.com"}, None
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(sat_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(sat_mod, "_require_admin_user", _fake_admin)

    # Strict CORS on /api/v1/satellite/hive-forage (no wildcard '*') and OPTIONS preflight
    monkeypatch.setattr(sat_mod, "_fetch_osm_forage_ring", lambda lat, lon, r=1500: {
        "osm_status": "sparse_osm_coverage",
        "features": [],
        "counts": {"crop": 0, "forage_meadow": 0, "woodland": 0, "water": 0},
        "cropland_share_pct": None,
        "woodland_forage_pct": None,
    })
    monkeypatch.setattr(sat_mod, "_fetch_cdse_sentinel2_stats", lambda lat, lon: {
        "satellite_status": "awaiting_cdse_credentials",
        "satellite_scene_date": None,
        "scene_age_days": None,
        "cloud_cover_pct": None,
        "ndvi_core_250m": None,
        "ndvi_forage_1500m": None,
        "ndvi_delta_14d": None,
        "evi_forage_1500m": None,
        "ndmi_canopy_moisture": None,
        "ndwi_surface_water": None,
        "yellowness_bloom_index": None,
    })
    monkeypatch.setattr(sat_mod, "_fetch_open_meteo_spatial_heatmap", lambda lat, lon: [])

    r_forage = client.get(
        "/api/v1/satellite/hive-forage?lat=-2.41&lon=37.96",
        headers={"Origin": "https://evil.example"},
    )
    assert r_forage.status_code == 200
    assert r_forage.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    assert r_forage.headers.get("access-control-allow-origin") != "*"

    r_opt = client.options(
        "/api/v1/ceba/training/ingest",
        headers={"Origin": "https://www.beeyield.com"},
    )
    assert r_opt.status_code == 200
    assert r_opt.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # 400 error on empty datapoints includes strict CORS headers
    r_bad = client.post(
        "/api/v1/ceba/training/ingest",
        json={"user_id": "farmer-real-id", "datapoints": []},
        headers={"Authorization": "Bearer tok", "Origin": "https://www.beeyield.com"},
    )
    assert r_bad.status_code == 400
    assert r_bad.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Cross-tenant user_id spoofing ignored, forbidden sensor keys stripped, absurd counters clamped
    r_ing = client.post(
        "/api/v1/ceba/training/ingest",
        json={
            "user_id": "victim-tenant-id",
            "hives_tracked": 999999999,
            "hourly_points_count": 99999999999,
            "daily_datapoints_total": 999999999999,
            "avg_variables_per_hour": 9999,
            "datapoints": [
                {
                    "hive_id": "h1",
                    "observed_hour": "2026-12-18T08:00:00Z",
                    "measured_variables_count": 5000,
                    "weather": {
                        "temp_c": 25.0,
                        "hive_temp_c": 35.1,
                        "internal_temp_c": 34.9,
                        "hive_weight_kg": 42.3,
                        "bee_count": 18000,
                        "acoustic_db": 64.2,
                        "sprayer_telemetry": {"active": True},
                        "sensors_connected": True,
                    },
                    "soil": {"temp_6cm_c": 22.0, "hive_weight_kg": 19.0},
                    "flight_verdict": "optimal",
                }
            ],
        },
        headers={"Authorization": "Bearer tok"},
    )
    assert r_ing.status_code == 200
    body = r_ing.json()
    assert body["hives_tracked"] == 10_000
    assert body["user_total_queued"] == 10_000 * 24
    assert body["user_daily_datapoints_total"] == 10_000 * 24 * 128
    assert "farmer-real-id:h1:2026-12-18T08:00:00Z" in _CEBA_TRAINING_INDEX
    assert "victim-tenant-id:h1:2026-12-18T08:00:00Z" not in _CEBA_TRAINING_INDEX

    stored = _CEBA_TRAINING_INDEX["farmer-real-id:h1:2026-12-18T08:00:00Z"]
    assert stored["weather"] == {"temp_c": 25.0}
    assert stored["soil"] == {"temp_6cm_c": 22.0}
    assert stored["measured_variables_count"] == 128

    r_exp = client.get("/api/v1/ceba/training/export?format=jsonl&limit=5", headers={"X-Test-Admin": "1"})
    assert r_exp.status_code == 200
    rec = json.loads(r_exp.text.strip().splitlines()[0])
    assert "hive_temp_c" not in rec["input"]["weather"]
    assert "sprayer_telemetry" not in rec["input"]["weather"]
    assert rec["input"]["sensors_connected"] is False


def test_training_reports_trained_at_and_today_dedup_and_date_validation(monkeypatch) -> None:
    client = _make_client()

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "u1", "email": "u1@beeyield.com"}
        return None

    async def _fake_admin(request: Request):
        if request.headers.get("X-Test-Admin") == "1":
            return {"id": "admin-001", "email": "timothynduva349@gmail.com"}, None
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(sat_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(sat_mod, "_require_admin_user", _fake_admin)

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "service-role-key")

    # Older row appears before today's row (e.g. out-of-order response) -> today's row MUST win
    sb_rows = [
        {
            "user_id": "u1",
            "apiary_id": "ap1",
            "apiary_name": "Kibwezi",
            "report_date": "2026-12-10",
            "hives_tracked": 5,
            "hourly_points_count": 120,
            "latitude": -2.41,
            "longitude": 37.96,
            "updated_at": "2026-12-10T10:00:00Z",
        },
        {
            "user_id": "u1",
            "apiary_id": "ap1",
            "apiary_name": "Kibwezi",
            "report_date": today_str,
            "hives_tracked": 12,
            "hourly_points_count": 288,
            "latitude": -2.41,
            "longitude": 37.96,
            "updated_at": f"{today_str}T06:00:00Z",
        },
    ]
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=5: _MockHTTPResp(sb_rows))

    # Ingest 1 point so _CEBA_TRAINED_MODELS['u1'] has last_trained_at populated
    client.post(
        "/api/v1/ceba/training/ingest",
        json={
            "user_id": "u1",
            "datapoints": [{"hive_id": "h1", "observed_hour": f"{today_str}T08:00:00Z", "weather": {"temp_c": 24.0}, "flight_verdict": "optimal"}],
        },
        headers={"Authorization": "Bearer tok"},
    )

    r_rep = client.get("/api/v1/ceba/training/reports", headers={"X-Test-Admin": "1"})
    assert r_rep.status_code == 200
    rep = r_rep.json()
    u1_row = [r for r in rep["user_reports"] if r["user_id"] == "u1"][0]
    assert u1_row["hives_tracked"] == 12
    assert u1_row["trained_at"] is not None
    assert u1_row["trained_at"] == _CEBA_TRAINED_MODELS["u1"]["last_trained_at"]

    # Reject malformed/injected date parameters on user-day-datapoints (400 + strict CORS)
    r_inj = client.get(
        "/api/v1/ceba/user-day-datapoints?user_id=u1&date=2026-12-17%26user_id=neq.other",
        headers={"Authorization": "Bearer tok", "Origin": "https://www.beeyield.com"},
    )
    assert r_inj.status_code == 400
    assert r_inj.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    r_bad_date = client.get(
        "/api/v1/ceba/user-day-datapoints?user_id=u1&date=2026-02-31",
        headers={"Authorization": "Bearer tok", "Origin": "https://www.beeyield.com"},
    )
    assert r_bad_date.status_code == 400
    assert r_bad_date.headers.get("access-control-allow-origin") == "https://www.beeyield.com"


def test_daily_cron_per_hive_gps_dearth_risk_and_model_training(monkeypatch) -> None:
    client = _make_client()
    monkeypatch.setenv("CRON_SECRET", "cron-secret-xyz")
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "service-role-key")

    upserts: Dict[str, List[Dict[str, Any]]] = {"user_hourly_hive_datapoints": [], "user_daily_reports": []}

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResp:
        url = req.full_url
        if "rest/v1/apiaries" in url:
            return _MockHTTPResp([
                {"id": "ap-1", "user_id": "u-cron", "name": "Dry Valley", "latitude": -2.4167, "longitude": 37.9667}
            ])
        if "rest/v1/hives" in url:
            return _MockHTTPResp([
                {"id": "hive-own-gps", "apiary_id": "ap-1", "user_id": "u-cron", "name": "H1", "latitude": -2.41111, "longitude": 37.96111},
                {"id": "hive-fallback", "apiary_id": "ap-1", "user_id": "u-cron", "name": "H2"},
            ])
        if "rest/v1/profiles" in url:
            return _MockHTTPResp([{"id": "u-cron", "email": "cronuser@beeyield.com"}])
        if "api.open-meteo.com" in url:
            return _MockHTTPResp({
                "hourly": {
                    "time": ["2026-12-18T08:00", "2026-12-18T09:00"],
                    "temperature_2m": [25.0, 27.0],
                    "wind_speed_10m": [8.0, 10.0],
                    "precipitation": [0.0, 0.0],
                    "et0_fao_evapotranspiration": [4.0, 4.0],
                    "soil_moisture_3_to_9cm": [0.10, 0.11],
                    "is_day": [1, 1],
                }
            })
        if "rest/v1/user_hourly_hive_datapoints" in url and req.get_method() == "POST":
            upserts["user_hourly_hive_datapoints"].extend(json.loads(req.data.decode("utf-8")))
            return _MockHTTPResp({}, status=201)
        if "rest/v1/user_daily_reports" in url and req.get_method() == "POST":
            upserts["user_daily_reports"].extend(json.loads(req.data.decode("utf-8")))
            return _MockHTTPResp({}, status=201)
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)
    monkeypatch.setattr(sat_mod, "_fetch_cdse_sentinel2_stats", lambda lat, lon: {
        "satellite_status": "valid",
        "satellite_scene_date": "2026-12-17",
        "scene_age_days": 1,
        "cloud_cover_pct": 8.0,
        "ndvi_core_250m": 0.31,
        "ndvi_forage_1500m": 0.34,
        "ndvi_delta_14d": -0.11,
        "evi_forage_1500m": 0.25,
        "ndmi_canopy_moisture": -0.04,
        "ndwi_surface_water": -0.4,
        "yellowness_bloom_index": 0.08,
    })

    r = client.post("/api/v1/ceba/training/daily-sync", headers={"Authorization": "Bearer cron-secret-xyz"})
    assert r.status_code == 200
    body = r.json()
    assert body["users_synced"] == 1
    assert body["users_trained"] == 1

    # Verify per-hive GPS vs apiary GPS provenance
    own_rows = [row for row in upserts["user_hourly_hive_datapoints"] if row["hive_id"] == "hive-own-gps"]
    fb_rows = [row for row in upserts["user_hourly_hive_datapoints"] if row["hive_id"] == "hive-fallback"]
    assert own_rows and own_rows[0]["coordinate_source"] == "hive_gps"
    assert own_rows[0]["latitude"] == -2.41111
    assert fb_rows and fb_rows[0]["coordinate_source"] == "apiary_gps"
    assert fb_rows[0]["latitude"] == -2.4167

    # Verify derived forage_dearth_risk = 'high' (NOT hardcoded 'low')
    assert upserts["user_daily_reports"][0]["forage_dearth_risk"] == "high"
    assert _derive_forage_dearth_risk(-0.04, -0.11, -8.0, 10.5) == "high"
    assert _derive_forage_dearth_risk(0.35, 0.04, 1.5, 28.0) == "low"

    # Verify daily cron actually trained the user's CEBA model from synced rows
    assert "u-cron" in _CEBA_TRAINED_MODELS
    assert _CEBA_TRAINED_MODELS["u-cron"]["training_status"] == "trained"
    assert _CEBA_TRAINED_MODELS["u-cron"]["trained_samples"] == 4


def test_cdse_cloud_mask_exact_40pct_boundary_and_100pct_nodata(monkeypatch) -> None:
    _CDSE_TOKEN_CACHE["token"] = "cdse-test-token"
    _CDSE_TOKEN_CACHE["expires_at"] = 9999999999.0
    monkeypatch.setenv("CDSE_CLIENT_ID", "cid")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "csec")

    def _single_interval(no_data: int, sample_count: int = 1000, mean_ndvi: Optional[float] = 0.54) -> Dict[str, Any]:
        return {
            "data": [
                {
                    "interval": {"from": "2026-12-10T00:00:00Z", "to": "2026-12-17T00:00:00Z"},
                    "outputs": {
                        "indices": {
                            "bands": {
                                "B0": {"stats": {"mean": mean_ndvi, "sampleCount": sample_count, "noDataCount": no_data}},
                                "B1": {"stats": {"mean": 0.41 if mean_ndvi is not None else None, "sampleCount": sample_count, "noDataCount": no_data}},
                                "B2": {"stats": {"mean": 0.22 if mean_ndvi is not None else None, "sampleCount": sample_count, "noDataCount": no_data}},
                                "B3": {"stats": {"mean": -0.30 if mean_ndvi is not None else None, "sampleCount": sample_count, "noDataCount": no_data}},
                                "B4": {"stats": {"mean": 0.16 if mean_ndvi is not None else None, "sampleCount": sample_count, "noDataCount": no_data}},
                            }
                        }
                    },
                }
            ]
        }

    # Exactly 40.0% cloud cover passes the <=40% gate
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=14: _MockHTTPResp(_single_interval(400)))
    res_40 = _fetch_cdse_sentinel2_stats(-2.4167, 37.9667)
    assert res_40["satellite_status"] == "valid"
    assert res_40["cloud_cover_pct"] == 40.0
    assert res_40["ndvi_forage_1500m"] == 0.54

    # 40.1% cloud cover triggers cloud_masked and nulls all 7 spectral indices
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=14: _MockHTTPResp(_single_interval(401)))
    res_401 = _fetch_cdse_sentinel2_stats(-2.4167, 37.9667)
    assert res_401["satellite_status"] == "cloud_masked"
    assert res_401["cloud_cover_pct"] == 40.1
    assert res_401["ndvi_forage_1500m"] is None
    assert res_401["ndmi_canopy_moisture"] is None

    # 100% cloud cover (noDataCount == sampleCount, mean=None) -> cloud_masked, not awaiting_pass
    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        lambda req, timeout=14: _MockHTTPResp(_single_interval(1000, mean_ndvi=None)),
    )
    res_100 = _fetch_cdse_sentinel2_stats(-2.4167, 37.9667)
    assert res_100["satellite_status"] == "cloud_masked"
    assert res_100["cloud_cover_pct"] == 100.0
    assert res_100["satellite_scene_date"] is None
    assert res_100["ndvi_forage_1500m"] is None


def test_ingest_rejects_cloud_masked_indices_nonfinite_counters_and_no_anon_fallback(monkeypatch) -> None:
    client = _make_client()

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "farmer-edge", "email": "edge@beeyield.com"}
        return None

    async def _fake_admin(request: Request):
        if request.headers.get("X-Test-Admin") == "1":
            return {"id": "admin-001", "email": "timothynduva349@gmail.com"}, None
        return None, JSONResponse(status_code=404, content={"error": "Not found"})

    monkeypatch.setattr(sat_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(sat_mod, "_require_admin_user", _fake_admin)

    # Service-role credentials helper MUST NOT fall back to anon keys
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public-anon-key")
    monkeypatch.setenv("VITE_SUPABASE_ANON_KEY", "public-vite-anon-key")
    _, sb_key = sat_mod._beeyield_supabase_service_credentials()
    assert sb_key == ""

    # Cloud-masked satellite spectral values + non-finite/negative counters are safely sanitized
    r = client.post(
        "/api/v1/ceba/training/ingest",
        json={
            "user_id": "farmer-edge",
            "hives_tracked": "Infinity",
            "hourly_points_count": -20,
            "daily_datapoints_total": "NaN",
            "avg_variables_per_hour": True,
            "datapoints": [
                {
                    "hive_id": "h1",
                    "observed_hour": "2026-12-18T10:00:00Z",
                    "weather": {"temp_c": 26.0, "wind_10m_kph": 7.0},
                    "satellite": {
                        "status": "cloud_masked",
                        "ndvi_core_250m": 0.77,
                        "ndvi_forage_1500m": 0.81,
                        "ndmi_canopy_moisture": 0.35,
                        "yellowness_bloom_index": 0.25,
                        "cloud_cover_pct": 72.0,
                    },
                    "flight_verdict": "optimal",
                }
            ],
        },
        headers={"Authorization": "Bearer tok"},
    )
    assert r.status_code == 200
    stored = _CEBA_TRAINING_INDEX["farmer-edge:h1:2026-12-18T10:00:00Z"]
    assert stored["satellite"]["ndvi_core_250m"] is None
    assert stored["satellite"]["ndvi_forage_1500m"] is None
    assert stored["satellite"]["ndmi_canopy_moisture"] is None
    assert stored["satellite"]["cloud_cover_pct"] == 72.0

    # Trained model MUST NOT have learned NDVI/NDMI from cloud-masked data
    model = _CEBA_TRAINED_MODELS["farmer-edge"]
    assert model["learned_ndvi_250m"] is None
    assert model["learned_ndvi_1500m"] is None
    assert model["learned_ndmi"] is None

    # JSON export also enforces sensors_connected=False & sanitized satellite payload
    r_json = client.get("/api/v1/ceba/training/export?format=json&limit=5", headers={"X-Test-Admin": "1"})
    assert r_json.status_code == 200
    exp_body = r_json.json()
    assert exp_body["sensors_connected"] is False
    assert exp_body["records"][0]["satellite"]["ndvi_forage_1500m"] is None

