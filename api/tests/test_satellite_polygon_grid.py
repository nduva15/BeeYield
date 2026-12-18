"""
Unit & Integration Tests for PRD-10 Pillar A:
Clipped Farm-Polygon Satellite Grid Engine & Multi-Source Sentinel-2 L2A Discovery.

All external HTTP calls (Element84 STAC, Copernicus CDSE, Supabase REST) are
fully mocked — zero live network dependency.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import math
from typing import Any, Dict, List, Optional
import urllib.error
import urllib.request

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._satellite_polygon_grid as grid_mod
from api._satellite_polygon_grid import (
    CLOUD_OCCLUSION_THRESHOLD_PCT,
    METERS_PER_DEG_LAT,
    POLYGON_GRID_CACHE_TTL_S,
    _CDSE_TOKEN_CACHE,
    _POLYGON_GRID_CACHE,
    analyze_polygon_satellite_grid,
    build_clipped_polygon_grid,
    compute_polygon_hash,
    compute_spectral_indices,
    evaluate_bloom_delta,
    evaluate_drought_stress,
    normalize_polygon_coords,
    point_in_polygon,
    register_satellite_polygon_routes,
)


# -----------------------------------------------------------------------------
# Helpers & Mock Fixtures
# -----------------------------------------------------------------------------

# ~450m x 450m farm polygon in Kibwezi, Kenya
KENYA_FARM_LAT_LNG = [
    [-2.4187, 37.9647],
    [-2.4187, 37.9687],
    [-2.4147, 37.9687],
    [-2.4147, 37.9647],
]

KENYA_FARM_GEOJSON = {
    "type": "Polygon",
    "coordinates": [[
        [37.9647, -2.4187],
        [37.9687, -2.4187],
        [37.9687, -2.4147],
        [37.9647, -2.4147],
        [37.9647, -2.4187],
    ]],
}

# Concave L-shaped farm polygon (upper-right quadrant removed)
CONCAVE_L_FARM = [
    [-2.4200, 37.9600],
    [-2.4200, 37.9660],
    [-2.4170, 37.9660],
    [-2.4170, 37.9630],
    [-2.4140, 37.9630],
    [-2.4140, 37.9600],
]

# High-latitude farm at 60 deg N to verify metric cos(lat) longitude scaling
HIGH_LAT_FARM = [
    [59.9980, 10.0000],
    [59.9980, 10.0080],
    [60.0020, 10.0080],
    [60.0020, 10.0000],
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


def _make_stac_payload(scenes: List[Dict[str, Any]]) -> Dict[str, Any]:
    features = []
    for sc in scenes:
        features.append({
            "type": "Feature",
            "id": sc["id"],
            "collection": "sentinel-2-l2a",
            "properties": {
                "datetime": sc["datetime"],
                "eo:cloud_cover": sc["cloud_cover"],
                "platform": sc.get("platform", "sentinel-2b"),
                "grid:code": sc.get("grid_code", "MGRS-37MDU"),
            },
        })
    return {"type": "FeatureCollection", "features": features}


def _make_client() -> TestClient:
    _POLYGON_GRID_CACHE.clear()
    _CDSE_TOKEN_CACHE["token"] = None
    _CDSE_TOKEN_CACHE["expires_at"] = 0.0
    app = FastAPI()
    register_satellite_polygon_routes(app)
    return TestClient(app)


@pytest.fixture(autouse=True)
def _clean_env_and_caches(monkeypatch: pytest.MonkeyPatch) -> None:
    _POLYGON_GRID_CACHE.clear()
    _CDSE_TOKEN_CACHE["token"] = None
    _CDSE_TOKEN_CACHE["expires_at"] = 0.0
    monkeypatch.delenv("CDSE_CLIENT_ID", raising=False)
    monkeypatch.delenv("CDSE_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("VITE_SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)


# -----------------------------------------------------------------------------
# 1. Clipped Polygon Grid, Metric cos(lat) Bounds & Deterministic polygon_hash
# -----------------------------------------------------------------------------

# Rotated diamond farm polygon (diagonal non-axis-aligned edges)
DIAMOND_FARM = [
    [-2.4200, 37.9650],
    [-2.4165, 37.9690],
    [-2.4130, 37.9650],
    [-2.4165, 37.9610],
]


def test_clipped_grid_strictly_inside_convex_and_concave_polygons() -> None:
    for poly in (KENYA_FARM_LAT_LNG, CONCAVE_L_FARM, DIAMOND_FARM):
        ring = normalize_polygon_coords(poly)
        grid = build_clipped_polygon_grid(poly, cell_size_m=100.0, max_cells=64)

        assert grid["cell_count"] >= 4
        assert grid["cell_count"] <= 64
        assert grid["grid_geojson"]["type"] == "FeatureCollection"
        assert len(grid["grid_geojson"]["features"]) == grid["cell_count"]

        for feat in grid["grid_geojson"]["features"]:
            assert feat["type"] == "Feature"
            assert feat["geometry"]["type"] == "Polygon"
            props = feat["properties"]
            # Cell center strictly inside farm polygon
            assert point_in_polygon(
                props["center_lat"], props["center_lng"], ring, include_boundary=False
            ), f"Cell center {props['cell_id']} fell outside polygon"

            # Every GeoJSON vertex strictly inside farm polygon & ring closed
            outer_ring = feat["geometry"]["coordinates"][0]
            assert len(outer_ring) >= 4
            assert outer_ring[0] == outer_ring[-1]
            for lon, lat in outer_ring[:-1]:
                assert point_in_polygon(
                    lat, lon, ring, include_boundary=False
                ), f"Cell vertex ({lat}, {lon}) of {props['cell_id']} fell outside polygon"


def test_metric_cos_lat_spacing_and_max_cells_cap() -> None:
    grid_high = build_clipped_polygon_grid(HIGH_LAT_FARM, cell_size_m=100.0, max_cells=64)
    spacing = grid_high["spacing_deg"]

    # At latitude 60 deg N, cos(60 deg) == 0.5 -> dlon should be ~2x dlat
    expected_cos = math.cos(math.radians(60.0))
    assert spacing["cos_lat"] == pytest.approx(expected_cos, abs=1e-4)
    assert spacing["dlon"] / spacing["dlat"] == pytest.approx(1.0 / expected_cos, rel=1e-3)
    assert spacing["meters_per_deg_lon"] == pytest.approx(
        METERS_PER_DEG_LAT * expected_cos, rel=1e-3
    )

    # Large polygon exceeding max_cells scales spacing uniformly without exceeding cap
    large_farm = [
        [-2.4300, 37.9500],
        [-2.4300, 37.9700],
        [-2.4100, 37.9700],
        [-2.4100, 37.9500],
    ]
    capped = build_clipped_polygon_grid(large_farm, cell_size_m=100.0, max_cells=16)
    assert 1 <= capped["cell_count"] <= 16
    assert capped["effective_cell_size_m"] > 100.0

    # Tiny polygon smaller than cell_size_m still produces >= 1 strictly interior cell
    tiny_farm = [
        [-2.41670, 37.96670],
        [-2.41670, 37.96710],
        [-2.41630, 37.96710],
        [-2.41630, 37.96670],
    ]
    tiny_grid = build_clipped_polygon_grid(tiny_farm, cell_size_m=100.0, max_cells=64)
    assert tiny_grid["cell_count"] >= 1
    tiny_ring = normalize_polygon_coords(tiny_farm)
    for feat in tiny_grid["grid_geojson"]["features"]:
        for lon, lat in feat["geometry"]["coordinates"][0][:-1]:
            assert point_in_polygon(lat, lon, tiny_ring, include_boundary=False)


def test_deterministic_polygon_hash_across_formats() -> None:
    h_open = compute_polygon_hash(KENYA_FARM_LAT_LNG)
    h_closed = compute_polygon_hash(KENYA_FARM_LAT_LNG + [KENYA_FARM_LAT_LNG[0]])
    h_geojson = compute_polygon_hash(KENYA_FARM_GEOJSON)
    h_feature = compute_polygon_hash({
        "type": "Feature",
        "properties": {},
        "geometry": KENYA_FARM_GEOJSON,
    })
    # Sub-millimeter jitter below 6-decimal precision must hash identically
    jittered = [[lat + 1e-9, lon - 1e-9] for lat, lon in KENYA_FARM_LAT_LNG]
    h_jittered = compute_polygon_hash(jittered)

    assert len(h_open) == 64
    assert h_open == h_closed == h_geojson == h_feature == h_jittered
    assert h_open != compute_polygon_hash(CONCAVE_L_FARM)


def test_invalid_polygons_raise_value_error() -> None:
    with pytest.raises(ValueError):
        build_clipped_polygon_grid([])
    with pytest.raises(ValueError):
        build_clipped_polygon_grid([[0.0, 0.0], [0.0, 1.0]])  # < 3 vertices
    with pytest.raises(ValueError):
        build_clipped_polygon_grid([[95.0, 0.0], [95.0, 1.0], [96.0, 1.0]])  # out of bounds
    with pytest.raises(ValueError):
        build_clipped_polygon_grid(KENYA_FARM_LAT_LNG, cell_size_m=-50.0)


# -----------------------------------------------------------------------------
# 2. Peer-Reviewed Spectral Indices & Drought / Bloom Delta Evaluators
# -----------------------------------------------------------------------------

def test_spectral_indices_exact_formulas() -> None:
    b02, b03, b04, b08, b11 = 0.05, 0.12, 0.08, 0.52, 0.22
    res = compute_spectral_indices(b03, b04, b08, b11, b02_blue=b02)

    expected_ndvi = (b08 - b04) / (b08 + b04)
    expected_evi = 2.5 * (b08 - b04) / (b08 + 6.0 * b04 - 7.5 * b02 + 1.0)
    expected_ndmi = (b08 - b11) / (b08 + b11)
    expected_ndwi = (b03 - b08) / (b03 + b08)
    expected_ybi = (b03 + b04 - 2.0 * b02) / (b03 + b04 + b02)

    assert res["ndvi"] == pytest.approx(expected_ndvi, abs=1e-6)
    assert res["evi"] == pytest.approx(expected_evi, abs=1e-6)
    assert res["ndmi"] == pytest.approx(expected_ndmi, abs=1e-6)
    assert res["ndwi"] == pytest.approx(expected_ndwi, abs=1e-6)
    assert res["ybi"] == pytest.approx(expected_ybi, abs=1e-6)
    assert res["yellowness_bloom_index"] == res["ybi"]

    # Without blue band -> 2-band EVI2 and honest ybi=None
    res_no_blue = compute_spectral_indices(b03, b04, b08, b11, b02_blue=None)
    expected_evi2 = 2.5 * (b08 - b04) / (b08 + 2.4 * b04 + 1.0)
    assert res_no_blue["evi"] == pytest.approx(expected_evi2, abs=1e-6)
    assert res_no_blue["ybi"] is None

    # Zero denominator / None safety
    res_zero = compute_spectral_indices(0.0, 0.0, 0.0, 0.0, b02_blue=0.0)
    assert res_zero["ndvi"] is None
    assert res_zero["ndmi"] is None
    assert res_zero["ndwi"] is None
    assert res_zero["ybi"] is None


def test_drought_stress_and_bloom_delta_evaluators() -> None:
    assert evaluate_drought_stress(None)["status"] == "unknown"
    assert evaluate_drought_stress(None)["drought_stressed"] is None

    severe = evaluate_drought_stress(-0.12)
    assert severe["status"] == "severe_drought"
    assert severe["drought_stressed"] is True
    assert severe["is_severe"] is True

    mod = evaluate_drought_stress(0.11)
    assert mod["status"] == "moderate_water_stress"
    assert mod["drought_stressed"] is True
    assert mod["is_severe"] is False

    adeq = evaluate_drought_stress(0.31)
    assert adeq["status"] == "adequate_moisture"
    assert adeq["drought_stressed"] is False

    opt = evaluate_drought_stress(0.52)
    assert opt["status"] == "optimal_hydration"
    assert opt["drought_stressed"] is False

    # Bloom delta
    missing = evaluate_bloom_delta(0.65, None)
    assert missing["delta_ndvi_14d"] is None
    assert missing["bloom_probability"] is None
    assert missing["phase"] == "unknown"

    greenup = evaluate_bloom_delta(0.72, 0.56, ybi_now=0.28)
    assert greenup["delta_ndvi_14d"] == pytest.approx(0.16, abs=1e-6)
    assert greenup["phase"] == "rapid_greenup_pre_bloom"
    assert greenup["trend"] == "rising"
    assert 0.7 <= greenup["bloom_probability"] <= 1.0

    decline = evaluate_bloom_delta(0.32, 0.45)
    assert decline["delta_ndvi_14d"] == pytest.approx(-0.13, abs=1e-6)
    assert decline["phase"] == "senescence_or_harvest"
    assert decline["bloom_probability"] < greenup["bloom_probability"]


# -----------------------------------------------------------------------------
# 3. Cloud Occlusion (>30%) & Sentinel-1 SAR Continuity
# -----------------------------------------------------------------------------

def test_cloud_occlusion_triggers_sar_fallback_and_selects_clear_composite(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stac_payload = _make_stac_payload([
        {"id": "S2B_20261216_CLOUDY", "datetime": "2026-12-16T07:40:00Z", "cloud_cover": 74.5},
        {"id": "S2A_20261202_CLEAR", "datetime": "2026-12-02T07:40:00Z", "cloud_cover": 14.2},
        {"id": "S2B_20261117_CLEAR", "datetime": "2026-11-17T07:40:00Z", "cloud_cover": 8.1},
    ])

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        assert "earth-search.aws.element84.com/v1/search" in req.full_url
        return _MockHTTPResponse(stac_payload)

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    result = analyze_polygon_satellite_grid(
        KENYA_FARM_LAT_LNG,
        cell_size_m=100.0,
        lookback_days=45,
        now_utc=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
    )

    assert result["cloud_occlusion_threshold_pct"] == CLOUD_OCCLUSION_THRESHOLD_PCT
    assert result["optical_cloud_occluded"] is True
    assert result["sar_fallback_recommended"] is True
    assert result["cloud_cover_pct"] == 74.5
    assert result["cloud_free_composite_date"] == "2026-12-02"
    assert result["spectral_status"] == "cloud_occluded_sar_recommended"
    assert "Sentinel-1" in (result["sar_continuity_note"] or "")

    # STRICT ZERO FABRICATION: all numeric spectral values MUST be None
    for key in ("ndvi", "evi", "ndmi", "ndwi", "ybi", "delta_ndvi_14d", "bloom_probability"):
        assert result["summary"][key] is None
    for feat in result["grid_geojson"]["features"]:
        for key in ("ndvi", "evi", "ndmi", "ndwi", "ybi", "delta_ndvi_14d", "bloom_probability"):
            assert feat["properties"][key] is None


# -----------------------------------------------------------------------------
# 4. Zero Fabricated NDVI Without CDSE Credentials (STAC Metadata-Only Mode)
# -----------------------------------------------------------------------------

def test_zero_fabricated_ndvi_when_cdse_absent(monkeypatch: pytest.MonkeyPatch) -> None:
    stac_payload = _make_stac_payload([
        {"id": "S2B_20261216_CLEAR", "datetime": "2026-12-16T07:40:00Z", "cloud_cover": 11.4},
        {"id": "S2A_20261201_CLEAR", "datetime": "2026-12-01T07:40:00Z", "cloud_cover": 18.0},
        {"id": "S2B_20261116_CLEAR", "datetime": "2026-11-16T07:40:00Z", "cloud_cover": 6.5},
    ])

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        assert "earth-search.aws.element84.com/v1/search" in req.full_url
        return _MockHTTPResponse(stac_payload)

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    result = analyze_polygon_satellite_grid(
        KENYA_FARM_LAT_LNG,
        cell_size_m=100.0,
        lookback_days=45,
        now_utc=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
    )

    assert result["spectral_status"] == "stac_scene_metadata_only"
    assert result["optical_cloud_occluded"] is False
    assert result["sar_fallback_recommended"] is False
    assert result["latest_scene_id"] == "S2B_20261216_CLEAR"
    assert result["latest_scene_date"] == "2026-12-16"
    assert result["cloud_free_composite_date"] == "2026-12-16"
    assert len(result["scenes"]) == 3

    # Honest null spectral indices everywhere
    for key in ("ndvi", "evi", "ndmi", "ndwi", "ybi", "delta_ndvi_14d", "bloom_probability"):
        assert result["summary"][key] is None
    for feat in result["grid_geojson"]["features"]:
        props = feat["properties"]
        assert props["ndvi"] is None
        assert props["evi"] is None
        assert props["ndmi"] is None
        assert props["ndwi"] is None
        assert props["bloom_probability"] is None
        assert props["spectral_status"] == "stac_scene_metadata_only"

    # 3 temporal windows properly matched
    win_map = {w["window"]: w for w in result["temporal_windows"]}
    assert list(win_map.keys()) == ["-30d", "-15d", "latest"]
    assert win_map["-30d"]["scene_id"] == "S2B_20261116_CLEAR"
    assert win_map["-15d"]["scene_id"] == "S2A_20261201_CLEAR"
    assert win_map["latest"]["scene_id"] == "S2B_20261216_CLEAR"
    assert all(w["ndvi"] is None for w in result["temporal_windows"])


def test_offline_unavailable_when_stac_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    def _fail_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> Any:
        raise urllib.error.URLError("simulated offline network")

    monkeypatch.setattr(urllib.request, "urlopen", _fail_urlopen)

    result = analyze_polygon_satellite_grid(KENYA_FARM_LAT_LNG, cell_size_m=150.0)
    assert result["spectral_status"] == "offline_unavailable"
    assert result["scenes"] == []
    assert result["summary"]["ndvi"] is None
    assert result["grid_geojson"]["type"] == "FeatureCollection"
    assert len(result["grid_geojson"]["features"]) >= 1
    assert [w["window"] for w in result["temporal_windows"]] == ["-30d", "-15d", "latest"]
    assert all(w["status"] == "no_scene_in_window" for w in result["temporal_windows"])


# -----------------------------------------------------------------------------
# 5. Live CDSE Statistical API Mode (Mocked)
# -----------------------------------------------------------------------------

def test_live_cdse_populates_exact_spectral_indices(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CDSE_CLIENT_ID", "test-cdse-id")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "test-cdse-secret")

    def _cdse_row(to_iso: str, ndvi: float, evi: float, ndmi: float, ndwi: float, ybi: float, no_data: int = 5) -> Dict[str, Any]:
        return {
            "interval": {"from": to_iso, "to": to_iso},
            "outputs": {
                "indices": {
                    "bands": {
                        "B0": {"stats": {"mean": ndvi, "sampleCount": 100, "noDataCount": no_data}},
                        "B1": {"stats": {"mean": evi, "sampleCount": 100, "noDataCount": no_data}},
                        "B2": {"stats": {"mean": ndmi, "sampleCount": 100, "noDataCount": no_data}},
                        "B3": {"stats": {"mean": ndwi, "sampleCount": 100, "noDataCount": no_data}},
                        "B4": {"stats": {"mean": ybi, "sampleCount": 100, "noDataCount": no_data}},
                    }
                }
            },
        }

    cdse_polygon_resp = {
        "data": [
            _cdse_row("2026-11-16T23:59:59Z", 0.48, 0.39, 0.21, -0.35, 0.14, no_data=8),
            _cdse_row("2026-12-01T23:59:59Z", 0.58, 0.46, 0.27, -0.41, 0.19, no_data=10),
            _cdse_row("2026-12-16T23:59:59Z", 0.71, 0.56, 0.34, -0.49, 0.26, no_data=6),
        ]
    }
    cdse_cell_resp = {
        "data": [
            _cdse_row("2026-12-16T23:59:59Z", 0.69, 0.54, 0.31, -0.46, 0.24, no_data=4),
        ]
    }

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "openid-connect/token" in req.full_url:
            return _MockHTTPResponse({"access_token": "cdse-jwt-token", "expires_in": 300})
        if "api/v1/statistics" in req.full_url:
            body = json.loads(req.data.decode("utf-8"))
            if body["aggregation"]["width"] == 16:
                return _MockHTTPResponse(cdse_cell_resp)
            return _MockHTTPResponse(cdse_polygon_resp)
        raise AssertionError(f"Unexpected URL called: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    result = analyze_polygon_satellite_grid(
        KENYA_FARM_LAT_LNG,
        cell_size_m=200.0,
        lookback_days=45,
        now_utc=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
    )

    assert result["spectral_status"] == "live_cdse_sentinel2"
    assert result["optical_cloud_occluded"] is False
    assert result["sar_fallback_recommended"] is False
    assert result["summary"]["ndvi"] == pytest.approx(0.71, abs=1e-6)
    assert result["summary"]["evi"] == pytest.approx(0.56, abs=1e-6)
    assert result["summary"]["ndmi"] == pytest.approx(0.34, abs=1e-6)
    assert result["summary"]["ndwi"] == pytest.approx(-0.49, abs=1e-6)
    assert result["summary"]["ybi"] == pytest.approx(0.26, abs=1e-6)
    assert result["summary"]["delta_ndvi_14d"] == pytest.approx(0.13, abs=1e-6)
    assert result["summary"]["bloom_probability"] is not None
    assert result["summary"]["bloom_probability"] > 0.7

    # Per-cell properties populated from CDSE cell query
    assert len(result["grid_geojson"]["features"]) >= 1
    first_props = result["grid_geojson"]["features"][0]["properties"]
    assert first_props["ndvi"] == pytest.approx(0.69, abs=1e-6)
    assert first_props["spectral_status"] == "live_cdse_sentinel2"


# -----------------------------------------------------------------------------
# 6. FastAPI POST /api/v1/satellite/polygon-grid, 5-Day Cache & Supabase Sync
# -----------------------------------------------------------------------------

def test_fastapi_polygon_grid_endpoint_cache_and_supabase_sync(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_client()
    stac_calls = {"count": 0}
    supabase_writes: List[Dict[str, Any]] = []

    stac_payload = _make_stac_payload([
        {"id": "S2B_20261215_CLEAR", "datetime": "2026-12-15T07:40:00Z", "cloud_cover": 12.0},
        {"id": "S2A_20261130_CLEAR", "datetime": "2026-11-30T07:40:00Z", "cloud_cover": 19.5},
        {"id": "S2B_20261115_CLEAR", "datetime": "2026-11-15T07:40:00Z", "cloud_cover": 9.0},
    ])

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "").startswith("Bearer "):
            return {"id": "11111111-1111-1111-1111-111111111111", "email": "farmer@beeyield.com"}
        return None

    monkeypatch.setattr(grid_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key")

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "earth-search.aws.element84.com/v1/search" in req.full_url:
            stac_calls["count"] += 1
            return _MockHTTPResponse(stac_payload)
        if "rest/v1/satellite_grid_cache" in req.full_url:
            if req.get_method() == "POST":
                rows = json.loads(req.data.decode("utf-8"))
                supabase_writes.extend(rows)
                return _MockHTTPResponse({}, status=201)
            return _MockHTTPResponse([])
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    # First call: live STAC fetch + Supabase upsert + memory cache write
    r1 = client.post(
        "/api/v1/satellite/polygon-grid",
        json={
            "polygon": KENYA_FARM_GEOJSON,
            "cell_size_m": 100.0,
            "lookback_days": 45,
        },
        headers={
            "Origin": "https://www.beeyield.com",
            "Authorization": "Bearer valid-jwt",
        },
    )
    assert r1.status_code == 200
    assert r1.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    body1 = r1.json()
    assert body1["grid_geojson"]["type"] == "FeatureCollection"
    assert len(body1["grid_geojson"]["features"]) >= 4
    assert [w["window"] for w in body1["temporal_windows"]] == ["-30d", "-15d", "latest"]
    assert body1["spectral_status"] == "stac_scene_metadata_only"
    assert body1["summary"]["ndvi"] is None
    assert body1["cache"]["hit"] is False
    assert body1["cache"]["ttl_seconds"] == POLYGON_GRID_CACHE_TTL_S
    assert stac_calls["count"] == 1
    assert len(supabase_writes) == 1
    assert supabase_writes[0]["polygon_hash"] == body1["polygon_hash"]
    assert supabase_writes[0]["spectral_status"] == "stac_scene_metadata_only"

    # Second call with [[lat, lng], ...] equivalent polygon hits 5-day memory cache
    r2 = client.post(
        "/api/v1/satellite/polygon-grid",
        json={
            "polygon": KENYA_FARM_LAT_LNG,
            "cell_size_m": 100.0,
            "lookback_days": 45,
        },
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["polygon_hash"] == body1["polygon_hash"]
    assert body2["cache"]["hit"] is True
    assert body2["cache"]["layer"] == "memory"
    assert stac_calls["count"] == 1  # No redundant upstream network call

    # Simulate cold serverless restart: clear memory cache, verify Supabase cache hit
    _POLYGON_GRID_CACHE.clear()
    stored_row = {
        **supabase_writes[0],
        "updated_at": "2026-12-18T00:00:00Z",
    }

    def _fake_urlopen_sb_hit(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "rest/v1/satellite_grid_cache" in req.full_url:
            return _MockHTTPResponse([stored_row])
        raise AssertionError(f"Upstream should not be called on Supabase cache hit: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen_sb_hit)
    r3 = client.post(
        "/api/v1/satellite/polygon-grid",
        json={
            "polygon": KENYA_FARM_LAT_LNG,
            "cell_size_m": 100.0,
            "lookback_days": 45,
        },
        headers={"Authorization": "Bearer valid-jwt"},
    )
    assert r3.status_code == 200
    body3 = r3.json()
    assert body3["cache"]["hit"] is True
    assert body3["cache"]["layer"] == "supabase"
    assert body3["polygon_hash"] == body1["polygon_hash"]

    # Validation errors return HTTP 400
    r_bad = client.post("/api/v1/satellite/polygon-grid", json={"polygon": [[0.0, 0.0]]})
    assert r_bad.status_code == 400
    assert "error" in r_bad.json()


def test_offline_unavailable_never_cached_and_invalid_bearer_returns_401(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_client()
    supabase_writes: List[Dict[str, Any]] = []

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        auth = request.headers.get("Authorization") or ""
        if auth == "Bearer valid-jwt":
            return {"id": "11111111-1111-1111-1111-111111111111", "email": "farmer@beeyield.com"}
        return None

    monkeypatch.setattr(grid_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key")

    # Forged/invalid Authorization Bearer header MUST return 401 with strict CORS
    r_forged = client.post(
        "/api/v1/satellite/polygon-grid",
        json={"polygon": KENYA_FARM_LAT_LNG},
        headers={"Authorization": "Bearer forged-invalid-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_forged.status_code == 401
    assert r_forged.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Offline STAC failure MUST NOT populate _POLYGON_GRID_CACHE or Supabase cache
    def _fail_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> Any:
        if "rest/v1/satellite_grid_cache" in req.full_url and req.get_method() == "POST":
            supabase_writes.extend(json.loads(req.data.decode("utf-8")))
            return _MockHTTPResponse({}, status=201)
        if "rest/v1/satellite_grid_cache" in req.full_url:
            return _MockHTTPResponse([])
        raise urllib.error.URLError("simulated offline network")

    monkeypatch.setattr(urllib.request, "urlopen", _fail_urlopen)
    r_offline = client.post(
        "/api/v1/satellite/polygon-grid",
        json={"polygon": KENYA_FARM_LAT_LNG, "cell_size_m": 100.0, "lookback_days": 45, "max_cells": 32},
        headers={"Authorization": "Bearer valid-jwt"},
    )
    assert r_offline.status_code == 200
    assert r_offline.json()["spectral_status"] == "offline_unavailable"
    assert r_offline.json()["max_cells"] == 32
    assert len(_POLYGON_GRID_CACHE) == 0
    assert len(supabase_writes) == 0


def test_max_cells_cache_isolation_uuid_apiary_id_and_temporal_bloom_windows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_client()
    supabase_writes: List[Dict[str, Any]] = []

    monkeypatch.setenv("CDSE_CLIENT_ID", "test-cdse-id")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "test-cdse-secret")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key")

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if request.headers.get("Authorization") == "Bearer valid-jwt":
            return {"id": "11111111-1111-1111-1111-111111111111"}
        return None

    monkeypatch.setattr(grid_mod, "_verify_bearer_user", _fake_bearer)

    def _cdse_row(to_iso: str, ndvi: float, ybi: float, no_data: int = 5) -> Dict[str, Any]:
        return {
            "interval": {"from": to_iso, "to": to_iso},
            "outputs": {
                "indices": {
                    "bands": {
                        "B0": {"stats": {"mean": ndvi, "sampleCount": 100, "noDataCount": no_data}},
                        "B1": {"stats": {"mean": 0.45, "sampleCount": 100, "noDataCount": no_data}},
                        "B2": {"stats": {"mean": 0.28, "sampleCount": 100, "noDataCount": no_data}},
                        "B3": {"stats": {"mean": -0.35, "sampleCount": 100, "noDataCount": no_data}},
                        "B4": {"stats": {"mean": ybi, "sampleCount": 100, "noDataCount": no_data}},
                    }
                }
            },
        }

    cdse_poly = {
        "data": [
            _cdse_row("2026-11-16T23:59:59Z", 0.46, 0.14),
            _cdse_row("2026-12-01T23:59:59Z", 0.58, 0.21),
            _cdse_row("2026-12-16T23:59:59Z", 0.72, 0.28),
        ]
    }
    cdse_cell = {"data": [_cdse_row("2026-12-16T23:59:59Z", 0.70, 0.25)]}

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "openid-connect/token" in req.full_url:
            return _MockHTTPResponse({"access_token": "cdse-jwt", "expires_in": 300})
        if "api/v1/statistics" in req.full_url:
            body = json.loads(req.data.decode("utf-8"))
            return _MockHTTPResponse(cdse_cell if body["aggregation"]["width"] == 16 else cdse_poly)
        if "rest/v1/satellite_grid_cache" in req.full_url:
            if req.get_method() == "POST":
                supabase_writes.extend(json.loads(req.data.decode("utf-8")))
                return _MockHTTPResponse({}, status=201)
            return _MockHTTPResponse(
                [{**supabase_writes[-1], "updated_at": "2026-12-18T00:00:00Z"}] if supabase_writes else []
            )
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    # Non-UUID apiary_id should be normalized to None on Supabase write
    r1 = client.post(
        "/api/v1/satellite/polygon-grid",
        json={
            "polygon": KENYA_FARM_LAT_LNG,
            "cell_size_m": 200.0,
            "lookback_days": 45,
            "max_cells": 16,
            "apiary_id": "not-a-uuid-slug",
        },
        headers={"Authorization": "Bearer valid-jwt"},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["max_cells"] == 16
    assert supabase_writes[-1]["apiary_id"] is None

    # Live clear temporal windows compute honest delta_ndvi_14d & bloom_probability
    win_map = {w["window"]: w for w in body1["temporal_windows"]}
    assert win_map["latest"]["delta_ndvi_14d"] == pytest.approx(0.14, abs=1e-6)
    assert win_map["latest"]["bloom_probability"] is not None
    assert win_map["-15d"]["delta_ndvi_14d"] == pytest.approx(0.12, abs=1e-6)
    assert win_map["-15d"]["bloom_probability"] is not None
    assert win_map["-30d"]["delta_ndvi_14d"] is None
    assert win_map["-30d"]["bloom_probability"] is None

    # Clear memory cache, request with different max_cells=64 -> MUST miss Supabase cache of max_cells=16
    _POLYGON_GRID_CACHE.clear()
    r2 = client.post(
        "/api/v1/satellite/polygon-grid",
        json={
            "polygon": KENYA_FARM_LAT_LNG,
            "cell_size_m": 200.0,
            "lookback_days": 45,
            "max_cells": 64,
            "apiary_id": "22222222-2222-2222-2222-222222222222",
        },
        headers={"Authorization": "Bearer valid-jwt"},
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["cache"]["hit"] is False
    assert body2["max_cells"] == 64
    assert supabase_writes[-1]["apiary_id"] == "22222222-2222-2222-2222-222222222222"


def test_temporal_windows_prevent_self_diff_and_occluded_prior_and_validate_grid_params(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CDSE_CLIENT_ID", "test-cdse-id")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "test-cdse-secret")

    def _cdse_row(to_iso: str, ndvi: float, no_data: int = 5) -> Dict[str, Any]:
        return {
            "interval": {"from": to_iso, "to": to_iso},
            "outputs": {
                "indices": {
                    "bands": {
                        "B0": {"stats": {"mean": ndvi, "sampleCount": 100, "noDataCount": no_data}},
                        "B1": {"stats": {"mean": 0.44, "sampleCount": 100, "noDataCount": no_data}},
                        "B2": {"stats": {"mean": 0.26, "sampleCount": 100, "noDataCount": no_data}},
                        "B3": {"stats": {"mean": -0.34, "sampleCount": 100, "noDataCount": no_data}},
                        "B4": {"stats": {"mean": 0.21, "sampleCount": 100, "noDataCount": no_data}},
                    }
                }
            },
        }

    # Case 1: Only a single clear scene exists, 15 days old (matched by both 'latest' and '-15d')
    # MUST NOT self-diff into delta_ndvi_14d=0.0 / fabricated bloom_probability.
    single_old_scene = {"data": [_cdse_row("2026-12-03T23:59:59Z", 0.62, no_data=8)]}

    def _fake_urlopen_single(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "openid-connect/token" in req.full_url:
            return _MockHTTPResponse({"access_token": "cdse-jwt", "expires_in": 300})
        if "api/v1/statistics" in req.full_url:
            return _MockHTTPResponse(single_old_scene)
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen_single)
    res_single = analyze_polygon_satellite_grid(
        KENYA_FARM_LAT_LNG,
        cell_size_m=200.0,
        lookback_days=45,
        now_utc=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
        fetch_cell_stats=False,
    )
    win_single = {w["window"]: w for w in res_single["temporal_windows"]}
    assert win_single["latest"]["delta_ndvi_14d"] is None
    assert win_single["latest"]["bloom_probability"] is None
    assert res_single["summary"]["delta_ndvi_14d"] is None
    assert res_single["summary"]["bloom_probability"] is None

    # Case 2: 'latest' is clear, '-15d' is cloud-occluded (65% > 30%) -> latest delta/bloom MUST stay None
    occluded_prior = {
        "data": [
            _cdse_row("2026-12-03T23:59:59Z", 0.50, no_data=65),
            _cdse_row("2026-12-16T23:59:59Z", 0.71, no_data=6),
        ]
    }

    def _fake_urlopen_occ(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "openid-connect/token" in req.full_url:
            return _MockHTTPResponse({"access_token": "cdse-jwt", "expires_in": 300})
        if "api/v1/statistics" in req.full_url:
            return _MockHTTPResponse(occluded_prior)
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen_occ)
    res_occ = analyze_polygon_satellite_grid(
        KENYA_FARM_LAT_LNG,
        cell_size_m=200.0,
        lookback_days=45,
        now_utc=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
        fetch_cell_stats=False,
    )
    win_occ = {w["window"]: w for w in res_occ["temporal_windows"]}
    assert win_occ["-15d"]["optical_cloud_occluded"] is True
    assert win_occ["-15d"]["ndvi"] is None
    assert win_occ["latest"]["delta_ndvi_14d"] is None
    assert win_occ["latest"]["bloom_probability"] is None

    # Case 3: Non-finite / non-positive grid parameters return 400 + strict CORS, and OPTIONS returns 200
    client = _make_client()
    r_opt = client.options(
        "/api/v1/satellite/polygon-grid",
        headers={"Origin": "https://www.beeyield.com"},
    )
    assert r_opt.status_code == 200
    assert r_opt.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    for bad_body in (
        {"polygon": KENYA_FARM_LAT_LNG, "cell_size_m": 0},
        {"polygon": KENYA_FARM_LAT_LNG, "cell_size_m": "inf"},
        {"polygon": KENYA_FARM_LAT_LNG, "max_cells": True},
    ):
        r_err = client.post(
            "/api/v1/satellite/polygon-grid",
            json=bad_body,
            headers={"Origin": "https://www.beeyield.com"},
        )
        assert r_err.status_code == 400
        assert r_err.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

