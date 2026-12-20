"""
R1 API Tests:
  - Track B Orchard Pollination PAM (`POST /api/v1/acoustic/pollination-pam` & `analyze_pollination_pam_wav`)
  - Polygon Satellite Agronomic Summary (`summarize_polygon_grid_agronomy` & `agronomic_summary`)
"""

from __future__ import annotations

import base64
import builtins
import io
import json
import math
from typing import Any, Dict, Optional, Tuple
import urllib.request
import wave

from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
import pytest

import api._acoustic_edge as acoustic_edge
import api._satellite_polygon_grid as grid_mod
from api._security_guards import _RATE_LIMIT_BUCKETS


def _encode_pcm16_wav(samples: np.ndarray, sr: int = 16000, channels: int = 1) -> bytes:
    clipped = np.clip(samples, -1.0, 1.0)
    if channels == 2:
        clipped = np.column_stack([clipped, clipped]).reshape(-1)
    pcm = (clipped * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def _make_buzz_wave(f0_hz: float, duration_s: float = 2.0, sr: int = 16000) -> np.ndarray:
    n = int(round(duration_s * sr))
    t = np.arange(n, dtype=np.float64) / float(sr)
    return (
        0.22 * np.sin(2.0 * math.pi * f0_hz * t)
        + 0.11 * np.sin(2.0 * math.pi * 2.0 * f0_hz * t)
        + 0.003 * np.random.default_rng(19).normal(size=n)
    )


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


KENYA_FARM = [
    [-2.4187, 37.9647],
    [-2.4187, 37.9687],
    [-2.4147, 37.9687],
    [-2.4147, 37.9647],
]


@pytest.fixture(autouse=True)
def _reset_state(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    grid_mod._POLYGON_GRID_CACHE.clear()
    grid_mod._CDSE_TOKEN_CACHE["token"] = None
    grid_mod._CDSE_TOKEN_CACHE["expires_at"] = 0.0
    monkeypatch.delenv("CDSE_CLIENT_ID", raising=False)
    monkeypatch.delenv("CDSE_CLIENT_SECRET", raising=False)


# ---------------------------------------------------------------------------
# 1. Track B Pollination PAM Endpoint & Pure-Stdlib Fallback
# ---------------------------------------------------------------------------


def test_pollination_pam_endpoint_auth_cors_and_formats(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    client = TestClient(app)

    # OPTIONS CORS preflight must honor allowlisted origins and never reflect evil origin
    r_opt_ok = client.options(
        "/api/v1/acoustic/pollination-pam",
        headers={"Origin": "http://localhost:5173"},
    )
    assert r_opt_ok.status_code == 200
    assert r_opt_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    r_opt_evil = client.options(
        "/api/v1/acoustic/pollination-pam",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_opt_evil.status_code == 200
    assert r_opt_evil.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Unauthenticated POST -> 401
    flight_wav = _encode_pcm16_wav(_make_buzz_wave(220.0, duration_s=3.0))
    assert (
        client.post(
            "/api/v1/acoustic/pollination-pam",
            content=flight_wav,
            headers={"Content-Type": "audio/wav"},
        ).status_code
        == 401
    )

    async def _fake_verify(_req: Any) -> Tuple[Dict[str, Any], None]:
        return {"id": "pam-user-01"}, None

    monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)

    # 1. Raw WAV body (220 Hz flight buzz)
    r_raw = client.post(
        "/api/v1/acoustic/pollination-pam",
        content=flight_wav,
        headers={
            "Content-Type": "audio/wav",
            "Origin": "https://www.beeyield.com",
        },
    )
    assert r_raw.status_code == 200
    assert r_raw.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    d_raw = r_raw.json()
    assert d_raw["ok"] is True
    assert d_raw["valid_windows"] == 3
    assert d_raw["rejected_noise_windows"] == 0
    assert d_raw["verified_buzz_windows"] == 3
    assert d_raw["pollination_activity_index"] == pytest.approx(60.0, abs=0.2)
    assert d_raw["floral_sonication_ratio"] == 0.0
    assert d_raw["activity_tier"] == "high"
    assert d_raw["evidence_tier"] == "pollination-telemetry"
    assert d_raw["pam_weights_loaded"] is False
    assert d_raw["sensors_connected"] is False

    # 2. JSON base64 payload (340 Hz floral sonication)
    sonic_wav = _encode_pcm16_wav(_make_buzz_wave(340.0, duration_s=2.0))
    r_json = client.post(
        "/api/v1/acoustic/pollination-pam",
        json={"audio_b64": base64.b64encode(sonic_wav).decode("ascii")},
    )
    assert r_json.status_code == 200
    d_json = r_json.json()
    assert d_json["verified_buzz_windows"] == 2
    assert d_json["sonication_windows"] == 2
    assert d_json["floral_sonication_ratio"] == pytest.approx(1.0, abs=1e-4)

    # 3. Multipart upload mixing flight + sonication + wind noise (wind rejected)
    wind = np.random.default_rng(7).normal(0.0, 0.25, size=16000)
    mixed = np.concatenate([_make_buzz_wave(215.0, 1.0), _make_buzz_wave(345.0, 1.0), wind])
    mixed_wav = _encode_pcm16_wav(mixed)
    r_mp = client.post(
        "/api/v1/acoustic/pollination-pam",
        files={"file": ("orchard.wav", mixed_wav, "audio/wav")},
    )
    assert r_mp.status_code == 200
    d_mp = r_mp.json()
    assert d_mp["total_windows"] == 3
    assert d_mp["rejected_noise_windows"] == 1
    assert d_mp["valid_windows"] == 2
    assert d_mp["verified_buzz_windows"] == 2
    assert d_mp["sonication_windows"] == 1
    assert d_mp["floral_sonication_ratio"] == pytest.approx(0.5, abs=1e-4)

    # 4. Invalid / empty / oversized payloads
    assert client.post("/api/v1/acoustic/pollination-pam", content=b"").status_code == 400
    assert (
        client.post(
            "/api/v1/acoustic/pollination-pam",
            content=b"NOT_A_WAV_HEADER" * 10,
            headers={"Content-Type": "audio/wav"},
        ).status_code
        == 400
    )
    oversized_bytes = b"RIFF" + b"\x00" * (acoustic_edge.MAX_POLLINATION_PAM_WAV_BYTES + 10)
    assert (
        client.post(
            "/api/v1/acoustic/pollination-pam",
            content=oversized_bytes,
            headers={"Content-Type": "audio/wav"},
        ).status_code
        == 413
    )

    # 5. Existing model-status quarantine remains intact
    r_status = client.get("/api/v1/acoustic/model-status")
    assert r_status.status_code == 200
    assert r_status.json()["checkpoint_quarantined"] is True
    assert r_status.json()["checkpoint_loaded"] is False


def test_pollination_pam_pure_stdlib_fallback_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    flight_wav = _encode_pcm16_wav(_make_buzz_wave(220.0, duration_s=2.0), channels=2)
    res_numpy = acoustic_edge.analyze_pollination_pam_wav(flight_wav)

    real_import = builtins.__import__

    def _no_numpy_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name == "numpy":
            raise ImportError("Simulated slim Vercel runtime without numpy")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", _no_numpy_import)
    res_stdlib = acoustic_edge.analyze_pollination_pam_wav(flight_wav)

    assert res_stdlib["valid_windows"] == res_numpy["valid_windows"]
    assert res_stdlib["verified_buzz_windows"] == res_numpy["verified_buzz_windows"]
    assert res_stdlib["pollination_activity_index"] == res_numpy["pollination_activity_index"]
    assert res_stdlib["activity_tier"] == res_numpy["activity_tier"]
    assert res_stdlib["pam_weights_loaded"] is False
    assert res_stdlib["sensors_connected"] is False


# ---------------------------------------------------------------------------
# 2. Polygon Satellite Agronomic Summary & Zero-Fabrication Audit
# ---------------------------------------------------------------------------


def test_polygon_grid_agronomic_summary_zero_fabrication_stac_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stac_payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "S2B_20261216_CLEAR",
                "collection": "sentinel-2-l2a",
                "properties": {
                    "datetime": "2026-12-16T07:40:00Z",
                    "eo:cloud_cover": 10.5,
                    "platform": "sentinel-2b",
                },
            }
        ],
    }

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        assert "earth-search.aws.element84.com/v1/search" in req.full_url
        return _MockHTTPResponse(stac_payload)

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    app = FastAPI()
    grid_mod.register_satellite_polygon_routes(app)
    client = TestClient(app)

    resp = client.post(
        "/api/v1/satellite/polygon-grid",
        json={"polygon": KENYA_FARM, "cell_size_m": 150.0, "lookback_days": 45},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["spectral_status"] == "stac_scene_metadata_only"
    assert "agronomic_summary" in body

    agro = body["agronomic_summary"]
    assert agro["valid_spectral_cells"] == 0
    assert agro["mean_ndvi"] is None
    assert agro["mean_ndmi"] is None
    assert agro["bloom_active_cells"] == 0
    assert agro["drought_breakdown"] == {
        "severe_drought": 0,
        "moderate_water_stress": 0,
        "adequate_moisture": 0,
        "optimal_hydration": 0,
    }
    assert agro["drop_point_audit"]["status"] == "awaiting_spectral_data"
    assert agro["drop_point_audit"]["optimal_canopy"] == 0
    assert agro["drop_point_audit"]["low_vigor_warning"] == 0
    assert agro["drop_point_audit"]["awaiting_spectral_data"] == body["cell_count"]
    assert agro["geojson_export"] is True


def test_polygon_grid_agronomic_summary_live_cdse_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CDSE_CLIENT_ID", "test-cdse-id")
    monkeypatch.setenv("CDSE_CLIENT_SECRET", "test-cdse-secret")

    def _cdse_row(to_iso: str, ndvi: float, ndmi: float, ybi: float = 0.24) -> Dict[str, Any]:
        return {
            "interval": {"from": to_iso, "to": to_iso},
            "outputs": {
                "indices": {
                    "bands": {
                        "B0": {"stats": {"mean": ndvi, "sampleCount": 100, "noDataCount": 4}},
                        "B1": {"stats": {"mean": 0.52, "sampleCount": 100, "noDataCount": 4}},
                        "B2": {"stats": {"mean": ndmi, "sampleCount": 100, "noDataCount": 4}},
                        "B3": {"stats": {"mean": -0.45, "sampleCount": 100, "noDataCount": 4}},
                        "B4": {"stats": {"mean": ybi, "sampleCount": 100, "noDataCount": 4}},
                    }
                }
            },
        }

    cdse_poly = {
        "data": [
            _cdse_row("2026-12-01T23:59:59Z", 0.52, 0.25),
            _cdse_row("2026-12-16T23:59:59Z", 0.68, 0.34),
        ]
    }
    cdse_cell = {"data": [_cdse_row("2026-12-16T23:59:59Z", 0.66, 0.32)]}

    def _fake_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResponse:
        if "openid-connect/token" in req.full_url:
            return _MockHTTPResponse({"access_token": "cdse-jwt", "expires_in": 300})
        if "api/v1/statistics" in req.full_url:
            body = json.loads(req.data.decode("utf-8"))
            return _MockHTTPResponse(cdse_cell if body["aggregation"]["width"] == 16 else cdse_poly)
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

    app = FastAPI()
    grid_mod.register_satellite_polygon_routes(app)
    client = TestClient(app)

    resp = client.post(
        "/api/v1/satellite/polygon-grid",
        json={"polygon": KENYA_FARM, "cell_size_m": 200.0, "lookback_days": 45},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["spectral_status"] == "live_cdse_sentinel2"
    agro = body["agronomic_summary"]
    assert agro["valid_spectral_cells"] == body["cell_count"]
    assert agro["mean_ndvi"] == pytest.approx(0.66, abs=1e-4)
    assert agro["mean_ndmi"] == pytest.approx(0.32, abs=1e-4)
    assert agro["drought_breakdown"]["adequate_moisture"] == body["cell_count"]
    assert agro["bloom_active_cells"] == body["cell_count"]
    assert agro["drop_point_audit"]["status"] == "optimal_canopy"
    assert agro["drop_point_audit"]["optimal_canopy"] == body["cell_count"]
    assert agro["geojson_export"] is True

    # Low-vigor direct audit helper test
    low_vigor_payload = {
        "spectral_status": "live_cdse_sentinel2",
        "summary": {"ndvi": 0.28, "ndmi": -0.05},
        "grid_geojson": {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {
                        "ndvi": 0.28,
                        "ndmi": -0.05,
                        "bloom_probability": 0.12,
                        "drought_stress": "severe_drought",
                    },
                }
            ],
        },
    }
    low_agro = grid_mod.summarize_polygon_grid_agronomy(low_vigor_payload)
    assert low_agro["drop_point_audit"]["status"] == "low_vigor_warning"
    assert low_agro["drop_point_audit"]["low_vigor_warning"] == 1
    assert low_agro["drought_breakdown"]["severe_drought"] == 1
