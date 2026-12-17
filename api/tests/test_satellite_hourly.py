"""
Unit & Integration Tests for PRD-08 & PRD-09 Per-Hive Satellite Forage,
3x3 Spatial Heatmap, CEBA AI Hourly Training Ingest/Export, and Admin Summary.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

import api._admin_beeyield as admin_mod
import api._satellite_hourly as sat_mod
from api._satellite_hourly import (
    _CEBA_TRAINING_INDEX,
    _FORAGE_CACHE,
    _USER_SUMMARY_INDEX,
    _build_spatial_grid_coords,
    _circle_polygon_wgs84,
    register_satellite_hourly_routes,
)


def _make_client() -> TestClient:
    _CEBA_TRAINING_INDEX.clear()
    _USER_SUMMARY_INDEX.clear()
    _FORAGE_CACHE.clear()
    app = FastAPI()
    register_satellite_hourly_routes(app)
    return TestClient(app)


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
