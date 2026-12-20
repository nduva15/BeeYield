"""
Gate 2 Challenger Regression & Boundary Probes (Shard 1: R1 Models & R2 Dashboard).

Covers:
  1. R1 Acoustic Edge (`api._acoustic_edge`): empty/truncated/non-WAV/oversized payloads,
     8-bit/24-bit/32-bit/stereo PCM decoding, zero-amplitude silence, 60 Hz hum,
     wind/cicada/rain hard-negatives, pure-stdlib fallback parity, partial trailing
     frame handling, and JSON `audio_b64` payload size enforcement.
  2. R1 Satellite Polygon Grid (`api._satellite_polygon_grid`): `summarize_polygon_grid_agronomy`
     on empty arrays, all-None STAC cells, mixed drought tiers + non-finite cell props,
     and malformed coordinate / GeoJSON rejection on `POST /api/v1/satellite/polygon-grid`.
  3. R1 Calibration & Coupled Benchmark (`calibration_v5`, `benchmark_sensor_acoustic_satellite`):
     deterministic reproducibility and all-finite output invariants.
  4. R2 Dashboard Command (`api._dashboard_command`): `build_dashboard_system_status()`
     resilience with absent env vars, ImportError, and RuntimeError/malformed optional modules.
"""

from __future__ import annotations

import base64
import builtins
import io
import json
import math
import sys
import types
import wave
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
for extra_path in (
    REPO_ROOT,
    REPO_ROOT / "ml",
    REPO_ROOT / "ml" / "beesound_ai",
    REPO_ROOT / "ml" / "beehealth_ai",
):
    sp = str(extra_path)
    if sp not in sys.path:
        sys.path.insert(0, sp)

import api._acoustic_edge as acoustic_edge  # noqa: E402
import api._dashboard_command as dash_mod  # noqa: E402
import api._satellite_polygon_grid as grid_mod  # noqa: E402
from api._security_guards import _RATE_LIMIT_BUCKETS  # noqa: E402
from ml.beesound_ai.beesound.calibration_v5 import run_calibration_benchmark  # noqa: E402
from ml.fusion.benchmark_sensor_acoustic_satellite import (  # noqa: E402
    run_sensor_acoustic_satellite_benchmark,
)


def _encode_pcm_wav(
    samples: np.ndarray,
    *,
    sr: int = 16000,
    channels: int = 1,
    sampwidth: int = 2,
) -> bytes:
    clipped = np.clip(samples, -1.0, 1.0)
    if channels > 1:
        clipped = np.column_stack([clipped] * channels).reshape(-1)
    if sampwidth == 1:
        pcm = np.clip(np.round(clipped * 127.0 + 128.0), 0, 255).astype(np.uint8).tobytes()
    elif sampwidth == 2:
        pcm = np.clip(np.round(clipped * 32767.0), -32768, 32767).astype("<i2").tobytes()
    elif sampwidth == 3:
        ints = np.clip(np.round(clipped * 8388607.0), -8388608, 8388607).astype(np.int32)
        u32 = ints & 0xFFFFFF
        b0 = (u32 & 0xFF).astype(np.uint8)
        b1 = ((u32 >> 8) & 0xFF).astype(np.uint8)
        b2 = ((u32 >> 16) & 0xFF).astype(np.uint8)
        pcm = np.column_stack([b0, b1, b2]).reshape(-1).tobytes()
    elif sampwidth == 4:
        pcm = np.clip(np.round(clipped * 2147483647.0), -2147483648, 2147483647).astype("<i4").tobytes()
    else:
        raise ValueError(f"Unsupported sampwidth: {sampwidth}")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sampwidth)
        wf.setframerate(sr)
        wf.writeframes(pcm)
    return buf.getvalue()


def _make_harmonic_buzz(f0_hz: float, duration_s: float = 2.0, sr: int = 16000) -> np.ndarray:
    n = int(round(duration_s * sr))
    t = np.arange(n, dtype=np.float64) / float(sr)
    return (
        0.22 * np.sin(2.0 * math.pi * f0_hz * t)
        + 0.11 * np.sin(2.0 * math.pi * 2.0 * f0_hz * t)
        + 0.003 * np.random.default_rng(19).normal(size=n)
    )


def _find_non_finite(obj: Any, prefix: str = "") -> List[str]:
    bad: List[str] = []
    if isinstance(obj, float):
        if not math.isfinite(obj):
            bad.append(f"{prefix}={obj}")
    elif isinstance(obj, dict):
        for key, val in obj.items():
            bad.extend(_find_non_finite(val, f"{prefix}.{key}" if prefix else str(key)))
    elif isinstance(obj, (list, tuple)):
        for idx, val in enumerate(obj):
            bad.extend(_find_non_finite(val, f"{prefix}[{idx}]"))
    return bad


@pytest.fixture(autouse=True)
def _reset_probe_state(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    grid_mod._POLYGON_GRID_CACHE.clear()
    monkeypatch.delenv("CDSE_CLIENT_ID", raising=False)
    monkeypatch.delenv("CDSE_CLIENT_SECRET", raising=False)


# ---------------------------------------------------------------------------
# 1. R1 Acoustic Edge Probes
# ---------------------------------------------------------------------------


def test_pollination_pam_invalid_and_oversized_payloads(monkeypatch: pytest.MonkeyPatch) -> None:
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    client = TestClient(app)

    async def _fake_verify(_req: Any):
        return {"id": "challenger-pam-user"}, None

    monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)

    zero_frame_wav = _encode_pcm_wav(np.zeros(0, dtype=np.float64))
    hdr_only_44b = _encode_pcm_wav(np.zeros(16000, dtype=np.float64))[:44]

    bad_payloads = [
        b"",
        b"RIFF\x24\x00\x00\x00WAVE",
        b"OggS\x00\x02" + b"\x00" * 100,
        zero_frame_wav,
        hdr_only_44b,
        _encode_pcm_wav(np.zeros(4000, dtype=np.float64), sr=2000),
    ]
    for payload in bad_payloads:
        _RATE_LIMIT_BUCKETS.clear()
        with pytest.raises(ValueError):
            acoustic_edge.analyze_pollination_pam_wav(payload)
        resp = client.post(
            "/api/v1/acoustic/pollination-pam",
            content=payload,
            headers={"Content-Type": "audio/wav"},
        )
        assert resp.status_code == 400

    oversized = b"RIFF" + b"\x00" * (acoustic_edge.MAX_POLLINATION_PAM_WAV_BYTES + 1)
    with pytest.raises(ValueError, match="10 MB"):
        acoustic_edge.analyze_pollination_pam_wav(oversized)
    assert (
        client.post(
            "/api/v1/acoustic/pollination-pam",
            content=oversized,
            headers={"Content-Type": "audio/wav"},
        ).status_code
        == 413
    )


def test_pollination_pam_formats_silence_60hz_hum_and_stdlib_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    buzz = _make_harmonic_buzz(220.0, duration_s=2.0, sr=16000)
    sonic = _make_harmonic_buzz(340.0, duration_s=2.0, sr=16000)
    silence = np.zeros(32000, dtype=np.float64)
    hum_60 = 0.45 * np.sin(2.0 * math.pi * 60.0 * (np.arange(32000, dtype=np.float64) / 16000.0))

    cases = {
        "8bit_mono": _encode_pcm_wav(buzz, channels=1, sampwidth=1),
        "24bit_stereo": _encode_pcm_wav(buzz, channels=2, sampwidth=3),
        "32bit_mono": _encode_pcm_wav(buzz, channels=1, sampwidth=4),
        "24bit_sonic": _encode_pcm_wav(sonic, channels=2, sampwidth=3),
        "silence_16bit": _encode_pcm_wav(silence, channels=1, sampwidth=2),
        "silence_8bit": _encode_pcm_wav(silence, channels=1, sampwidth=1),
        "hum_60hz": _encode_pcm_wav(hum_60, channels=1, sampwidth=2),
    }

    real_import = builtins.__import__

    def _no_numpy_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name == "numpy":
            raise ImportError("Simulated runtime without numpy")
        return real_import(name, *args, **kwargs)

    for label, wav_bytes in cases.items():
        res_np = acoustic_edge.analyze_pollination_pam_wav(wav_bytes)
        monkeypatch.setattr(builtins, "__import__", _no_numpy_import)
        res_py = acoustic_edge.analyze_pollination_pam_wav(wav_bytes)
        monkeypatch.setattr(builtins, "__import__", real_import)

        assert res_np == res_py, f"NumPy vs pure-stdlib mismatch for {label}"
        assert not _find_non_finite(res_np, label)

    assert acoustic_edge.analyze_pollination_pam_wav(cases["silence_16bit"])["activity_tier"] == "insufficient_signal"
    assert acoustic_edge.analyze_pollination_pam_wav(cases["silence_8bit"])["activity_tier"] == "insufficient_signal"
    assert acoustic_edge.analyze_pollination_pam_wav(cases["hum_60hz"])["verified_buzz_windows"] == 0
    assert acoustic_edge.analyze_pollination_pam_wav(cases["8bit_mono"])["verified_buzz_windows"] == 2
    assert acoustic_edge.analyze_pollination_pam_wav(cases["24bit_stereo"])["verified_buzz_windows"] == 2
    assert acoustic_edge.analyze_pollination_pam_wav(cases["24bit_sonic"])["sonication_windows"] == 2


def test_pollination_pam_partial_trailing_frame_numpy_stdlib_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Regression: 16-bit/32-bit PCM WAV with a trailing incomplete frame byte must
    truncate cleanly to whole frames in NumPy just as 24-bit and pure-stdlib paths do.
    """
    valid_wav = _encode_pcm_wav(_make_harmonic_buzz(220.0, duration_s=2.0), sampwidth=2)
    truncated_1byte = valid_wav[:-1]

    real_import = builtins.__import__

    def _no_numpy_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name == "numpy":
            raise ImportError("Simulated runtime without numpy")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", _no_numpy_import)
    res_py = acoustic_edge.analyze_pollination_pam_wav(truncated_1byte)
    monkeypatch.setattr(builtins, "__import__", real_import)

    res_np = acoustic_edge.analyze_pollination_pam_wav(truncated_1byte)
    assert res_np == res_py
    assert res_np["verified_buzz_windows"] == 2


def test_pollination_pam_json_b64_under_10mb_wav_not_rejected_413(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Regression: an ~8.24 MB WAV (strictly below the 10 MB WAV cap) encoded in JSON
    `audio_b64` expands to ~11.5 MB base64; Content-Length precheck must not reject
    valid <10 MB decoded WAVs with 413.
    """
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    client = TestClient(app)

    async def _fake_verify(_req: Any):
        return {"id": "challenger-b64-user"}, None

    monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)

    wav_under_10mb = _encode_pcm_wav(_make_harmonic_buzz(220.0, duration_s=270.0, sr=16000))
    assert len(wav_under_10mb) < acoustic_edge.MAX_POLLINATION_PAM_WAV_BYTES

    resp = client.post(
        "/api/v1/acoustic/pollination-pam",
        json={"audio_b64": base64.b64encode(wav_under_10mb).decode("ascii")},
    )
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


# ---------------------------------------------------------------------------
# 2. R1 Satellite Polygon Grid Probes
# ---------------------------------------------------------------------------


def test_polygon_grid_agronomy_and_malformed_coordinates() -> None:
    # Empty cells & all-None cells (no spectral fabrication)
    empty_stac = grid_mod.summarize_polygon_grid_agronomy(
        {
            "spectral_status": "stac_scene_metadata_only",
            "summary": {"ndvi": 0.65, "ndmi": 0.35},
            "grid_geojson": {"type": "FeatureCollection", "features": []},
        }
    )
    assert empty_stac["mean_ndvi"] is None
    assert empty_stac["mean_ndmi"] is None
    assert empty_stac["drop_point_audit"]["status"] == "awaiting_spectral_data"
    assert empty_stac["geojson_export"] is False

    mixed = grid_mod.summarize_polygon_grid_agronomy(
        {
            "spectral_status": "live_cdse_sentinel2",
            "grid_geojson": {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {"ndvi": 0.45, "ndmi": -0.1, "bloom_probability": 0.50, "drought_stress": "severe_drought"}},
                    {"type": "Feature", "properties": {"ndvi": 0.449, "ndmi": 0.1, "bloom_probability": 0.49, "drought_stress": "moderate_water_stress"}},
                    {"type": "Feature", "properties": {"ndvi": float("nan"), "ndmi": float("inf"), "bloom_probability": float("nan"), "drought_stress": "unknown"}},
                    {"type": "Feature", "properties": {"ndvi": True, "ndmi": "0.2", "bloom_probability": None, "drought_stress": None}},
                ],
            },
        }
    )
    assert mixed["valid_spectral_cells"] == 2
    assert mixed["bloom_active_cells"] == 1
    assert mixed["drop_point_audit"]["optimal_canopy"] == 1
    assert mixed["drop_point_audit"]["low_vigor_warning"] == 1
    assert mixed["drop_point_audit"]["awaiting_spectral_data"] == 2
    assert not _find_non_finite(mixed)

    app = FastAPI()
    grid_mod.register_satellite_polygon_routes(app)
    client = TestClient(app)

    malformed_bodies = [
        '{"polygon": [[-2.4, NaN], [-2.4, 37.9], [-2.3, 37.9]]}',
        '{"polygon": [[-2.4, Infinity], [-2.4, 37.9], [-2.3, 37.9]]}',
        json.dumps({"polygon": [[91.0, 37.9], [0.0, 37.9], [0.0, 38.0]]}),
        json.dumps({"polygon": [[True, False], [0.0, 37.9], [1.0, 38.0]]}),
        json.dumps({"polygon": [[-2.4, 37.9], [-2.4, 38.0], [-2.4, 38.1]]}),
        json.dumps({"polygon": []}),
        json.dumps({"polygon": {"type": "FeatureCollection", "features": []}}),
        json.dumps({"polygon": [[-2.4, 37.9], [-2.4, 38.0], [-2.3, 38.0]], "cell_size_m": 0}),
    ]
    for raw_body in malformed_bodies:
        resp = client.post(
            "/api/v1/satellite/polygon-grid",
            content=raw_body.encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        assert resp.status_code == 400


# ---------------------------------------------------------------------------
# 3. R1 Calibration & Coupled Benchmark Determinism & Finiteness Probes
# ---------------------------------------------------------------------------


def test_r1_benchmarks_deterministic_and_finite() -> None:
    c1 = run_calibration_benchmark(sample_rate=16000, duration_s=3.0, seed=2026, n_jitter_replicates=2)
    c2 = run_calibration_benchmark(sample_rate=16000, duration_s=3.0, seed=2026, n_jitter_replicates=2)
    assert c1 == c2
    assert not _find_non_finite(c1)
    assert c1["all_gates_passed"] is True

    b1 = run_sensor_acoustic_satellite_benchmark(artifact_path=None)
    b2 = run_sensor_acoustic_satellite_benchmark(artifact_path=None)
    assert {k: v for k, v in b1.items() if k != "generated_at"} == {
        k: v for k, v in b2.items() if k != "generated_at"
    }
    assert not _find_non_finite(b1)
    assert b1["summary"]["all_passed"] is True


# ---------------------------------------------------------------------------
# 4. R2 Dashboard Command Resilience Probes
# ---------------------------------------------------------------------------


def test_dashboard_system_status_resilient_when_env_absent_or_modules_fail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for var in (
        "CDSE_CLIENT_ID",
        "CDSE_CLIENT_SECRET",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "POSTGRES_RW_DSN",
        "POSTGRES_RO_DSN",
        "ML_API_URL",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
    ):
        monkeypatch.delenv(var, raising=False)

    fake_ceba = types.ModuleType("api._ceba_training_pipeline")
    fake_ceba.get_pipeline_status_summary = lambda: (_ for _ in ()).throw(RuntimeError("boom"))  # type: ignore[attr-defined]
    fake_swarm = types.ModuleType("api._swarm_governance")
    fake_swarm.get_governance_summary = lambda: "invalid-non-dict"  # type: ignore[attr-defined]

    monkeypatch.setitem(sys.modules, "api._ceba_training_pipeline", fake_ceba)
    monkeypatch.setitem(sys.modules, "api._swarm_governance", fake_swarm)

    status = dash_mod.build_dashboard_system_status()
    assert status["status"] == "operational"
    assert status["ceba_training"]["status"] == "standby"
    assert status["swarm_governance"]["status"] == "standby"
    assert status["satellite"]["cdse_configured"] is False
    assert status["infrastructure"]["ceba_gemini_configured"] is False
