"""
Regression & contract tests for PRD-16 / BS-SWARM-v5.1:
  - `ml/beesound_ai/beesound/multi_horizon.py`
  - `ml/beesound_ai/training/train_piping_detector.py`
  - `POST /api/v1/acoustic/iot-telemetry` in `api/_acoustic_edge.py`
"""

from __future__ import annotations

import ast
import base64
import hashlib
import hmac
import json
import math
import struct
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Tuple

import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api._acoustic_edge as acoustic_edge
from api._security_guards import _RATE_LIMIT_BUCKETS
from beesound.multi_horizon import (
    EDGE_PACKET_FMT,
    EDGE_PACKET_MAGIC_VER,
    EDGE_PACKET_SIZE,
    EdgeAcousticPacket,
    FLAG_ESCALATED,
    MultiHorizonAcousticBaseline,
    hive_id_hash_from_str,
    theil_sen_slope,
)
from training.train_piping_detector import (
    FoldInternalPipingAugmenter,
    HarmonicityPhysicsQAFilter,
    TORCH_AVAILABLE,
    apply_wiener_15th_floor_gate,
    compute_narrowband_stft,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_sample_packet(**overrides: Any) -> EdgeAcousticPacket:
    kwargs: Dict[str, Any] = {
        "hive_id_hash": hive_id_hash_from_str("660e8400-e29b-41d4-a716-446655440001"),
        "device_rtc_utc_ms": 1_760_000_000_123,
        "seq_num": 42,
        "flags": FLAG_ESCALATED,
        "ambient_temp_c_x100": 2450,
        "brood_temp_c_x100": 3480,
        "battery_mv": 3290,
        "snr_db_x100": 1450,
        "flatness_x10000": 1250,
        "hnr_db_x100": 520,
        "clipping_bps": 45,
        "cicada_ratio_x100": 12,
        "aci_x100": 1580,
        "adi_x100": 210,
        "band_db_x100": (-3200, -2450, -1800, -2600, -2900, -3100, -3600, -4000),
        "piping_summary": (2, 1120, 640, 1, 890, 510),
        "ferrari_desc": (2850, 310, 1420, 480),
        "mel40_mean_q16": tuple(i * 10 - 200 for i in range(40)),
        "mfcc8_delta_q8": tuple((i - 8) * 3 for i in range(16)),
        "edge_probs_u8": (128, 179, 204, 26),
        "rssi_snr_gw": (-88, 7),
    }
    kwargs.update(overrides)
    return EdgeAcousticPacket(**kwargs)


def _synth_narrowband_patch(
    *,
    f0_hz: float,
    harmonic_db: float = 12.0,
    pulse_dur_s: float = 0.9,
    total_dur_s: float = 2.0,
    sample_rate: int = 4000,
    n_fft: int = 512,
    hop_length: int = 128,
    base_floor_db: float = -40.0,
    f0_boost_db: float = 25.0,
) -> Tuple[np.ndarray, np.ndarray, float]:
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / float(sample_rate))
    hop_sec = float(hop_length) / float(sample_rate)
    n_frames = max(10, int(round(total_dur_s / hop_sec)))
    patch = np.full((freqs.size, n_frames), base_floor_db, dtype=np.float64)

    pulse_frames = max(1, int(round(pulse_dur_s / hop_sec)))
    start = max(1, (n_frames - pulse_frames) // 2)
    end = min(n_frames, start + pulse_frames)

    f0_idx = int(np.argmin(np.abs(freqs - f0_hz)))
    patch[f0_idx, start:end] = base_floor_db + f0_boost_db

    if harmonic_db > 0.0 and 2.0 * f0_hz <= freqs[-1]:
        f2_idx = int(np.argmin(np.abs(freqs - 2.0 * f0_hz)))
        patch[f2_idx, start:end] = base_floor_db + harmonic_db

    return patch, freqs, hop_sec


def _make_iot_client() -> TestClient:
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    return TestClient(app)


def _hmac_sig(secret: str, raw_body: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


# ---------------------------------------------------------------------------
# 1. EdgeAcousticPacket & theil_sen_slope
# ---------------------------------------------------------------------------


class TestEdgeAcousticPacketAndTheilSen:
    def test_exact_184_byte_round_trip(self) -> None:
        assert struct.calcsize(EDGE_PACKET_FMT) == 184
        assert EDGE_PACKET_SIZE == 184

        pkt = _make_sample_packet()
        raw = pkt.pack_bytes()
        assert len(raw) == 184

        unpacked = EdgeAcousticPacket.unpack_bytes(raw)
        assert unpacked.magic_ver == EDGE_PACKET_MAGIC_VER
        assert unpacked.hive_id_hash == pkt.hive_id_hash
        assert unpacked.device_rtc_utc_ms == pkt.device_rtc_utc_ms
        assert unpacked.seq_num == pkt.seq_num
        assert unpacked.flags == pkt.flags
        assert unpacked.band_db_x100 == pkt.band_db_x100
        assert unpacked.piping_summary == pkt.piping_summary
        assert unpacked.ferrari_desc == pkt.ferrari_desc
        assert unpacked.mel40_mean_q16 == pkt.mel40_mean_q16
        assert unpacked.mfcc8_delta_q8 == pkt.mfcc8_delta_q8
        assert unpacked.edge_probs_u8 == pkt.edge_probs_u8
        assert unpacked.rssi_snr_gw == pkt.rssi_snr_gw
        assert unpacked.crc16 is not None

    def test_rejects_wrong_length_crc_bitflip_bad_magic_and_nan(self) -> None:
        raw = _make_sample_packet().pack_bytes()

        with pytest.raises(ValueError, match="length"):
            EdgeAcousticPacket.unpack_bytes(raw[:-1])
        with pytest.raises(ValueError, match="length"):
            EdgeAcousticPacket.unpack_bytes(raw + b"\x00")

        corrupted = bytearray(raw)
        corrupted[40] ^= 0x04
        with pytest.raises(ValueError, match="CRC-16"):
            EdgeAcousticPacket.unpack_bytes(bytes(corrupted))

        # Bad magic with recomputed CRC must still be rejected
        bad_magic = _make_sample_packet(magic_ver=0xDEAD)
        with pytest.raises(ValueError, match="magic_ver"):
            bad_magic.pack_bytes()

        # NaN / inf rejection
        with pytest.raises(ValueError, match="finite"):
            _make_sample_packet(snr_db_x100=float("nan")).pack_bytes()  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="finite"):
            _make_sample_packet(ambient_temp_c_x100=float("inf")).pack_bytes()  # type: ignore[arg-type]

    def test_theil_sen_slope_edge_cases(self) -> None:
        assert theil_sen_slope([], []) == 0.0
        assert theil_sen_slope([1.0], [5.0]) == 0.0
        assert theil_sen_slope([2.0, 2.0, 2.0], [1.0, 5.0, 9.0]) == 0.0
        # Exact slope 2.0 despite a massive outlier
        assert math.isclose(theil_sen_slope([0, 1, 2, 3, 4], [0, 2, 4, 100, 8]), 2.0, abs_tol=1e-9)
        with pytest.raises(ValueError, match="finite"):
            theil_sen_slope([0.0, float("nan")], [1.0, 2.0])


# ---------------------------------------------------------------------------
# 2. MultiHorizonAcousticBaseline
# ---------------------------------------------------------------------------


class TestMultiHorizonAcousticBaseline:
    def test_rising_28d_drift_vs_stable_baseline(self) -> None:
        stable = MultiHorizonAcousticBaseline()
        last_stable = None
        for d in range(28):
            noise = 0.25 if d % 2 == 0 else -0.25
            last_stable = stable.update(
                drone_170_215_db=-30.0 + noise,
                brood_215_300_db=-24.0 + noise,
                swarm_520_640_db=-33.0,
                abscond_300_650_db=-31.0,
                hour_local=10.0,
                ambient_temp_c=23.0,
                day_index=float(d),
            )
        assert last_stable is not None
        assert last_stable.stft_14_28d_prob < 0.25
        assert last_stable.recommended_duty_cycle_min == 15

        drifting = MultiHorizonAcousticBaseline()
        last_drift = None
        for d in range(28):
            rise = 0.35 * d
            last_drift = drifting.update(
                drone_170_215_db=-30.0 + rise,
                brood_215_300_db=-24.0 + 0.25 * d,
                swarm_520_640_db=-33.0 + 0.20 * d,
                abscond_300_650_db=-31.0,
                hour_local=10.0,
                ambient_temp_c=23.0,
                day_index=float(d),
            )
        assert last_drift is not None
        assert last_drift.stft_14_28d_prob > 0.65
        assert last_drift.theil_sen_slope_28d > 0.25
        assert last_drift.cusum_low_freq > 0.0
        assert last_drift.drift_confirmed is True

        # Escalation triggers when drift_z >= 2.5 or swarm_prob >= 0.65
        surge = drifting.update(
            drone_170_215_db=-30.0 + 0.35 * 28 + 6.0,
            brood_215_300_db=-24.0 + 0.25 * 28 + 4.0,
            swarm_520_640_db=-33.0 + 0.20 * 28 + 4.0,
            abscond_300_650_db=-31.0,
            hour_local=10.0,
            ambient_temp_c=23.0,
            day_index=28.0,
        )
        assert surge.drift_z >= 2.5
        assert surge.recommended_duty_cycle_min == 2

        swarm_esc = drifting.update(
            drone_170_215_db=-30.0 + 0.35 * 29,
            hour_local=10.0,
            ambient_temp_c=23.0,
            day_index=29.0,
            swarm_prob=0.70,
        )
        assert swarm_esc.recommended_duty_cycle_min == 2

    def test_outlier_freeze_protects_ewma_and_round_trips_dict(self) -> None:
        base = MultiHorizonAcousticBaseline()
        for d in range(10):
            base.update(
                drone_170_215_db=-30.0,
                brood_215_300_db=-24.0,
                hour_local=8.0,
                ambient_temp_c=22.0,
                day_index=float(d),
            )
        mean_before = base.get_bucket_fast_mean(hour_local=8.0, ambient_temp_c=22.0)
        assert mean_before is not None

        spike = base.update(
            drone_170_215_db=-10.0,  # +20 dB single spike (|z| >> 3.5)
            brood_215_300_db=-24.0,
            hour_local=8.0,
            ambient_temp_c=22.0,
            day_index=10.0,
        )
        assert spike.outlier_frozen is True
        mean_after = base.get_bucket_fast_mean(hour_local=8.0, ambient_temp_c=22.0)
        assert mean_after == mean_before

        # Duty cycle escalation triggers
        esc = base.update(
            drone_170_215_db=-30.0,
            hour_local=8.0,
            ambient_temp_c=22.0,
            day_index=11.0,
            piping_prob=0.62,
        )
        assert esc.recommended_duty_cycle_min == 2

        # Exact JSON/dict round-trip
        blob = json.loads(json.dumps(base.to_dict()))
        restored = MultiHorizonAcousticBaseline.from_dict(blob)
        assert restored.to_dict() == base.to_dict()


# ---------------------------------------------------------------------------
# 3. HarmonicityPhysicsQAFilter & FoldInternalPipingAugmenter
# ---------------------------------------------------------------------------


class TestPipingPhysicsQAAndFoldAugmenter:
    def test_narrowband_stft_resolution_and_wiener_15th_floor(self) -> None:
        t = np.arange(4000 * 2, dtype=np.float64) / 4000.0
        wav = 0.2 * np.sin(2.0 * math.pi * 440.0 * t) + 0.1 * np.sin(2.0 * math.pi * 880.0 * t)
        log_db, freqs, hop_sec = compute_narrowband_stft(wav, sample_rate=4000, n_fft=512, hop_length=128)
        assert math.isclose(freqs[1] - freqs[0], 7.8125, abs_tol=1e-6)
        assert math.isclose(hop_sec, 128.0 / 4000.0, abs_tol=1e-6)

        gated, floor_db = apply_wiener_15th_floor_gate(log_db)
        assert gated.shape == log_db.shape
        assert floor_db.shape == (log_db.shape[0], 1)

    def test_qa_filter_accepts_harmonic_toot_rejects_whistle_and_oob_noise(self) -> None:
        qa = HarmonicityPhysicsQAFilter(subspecies="scutellata")

        # 1. Valid 440 + 880 Hz harmonic toot (0.9 s)
        toot_patch, freqs, hop_sec = _synth_narrowband_patch(
            f0_hz=440.0, harmonic_db=14.0, pulse_dur_s=0.9
        )
        verdict_ok = qa.evaluate(toot_patch, freqs_hz=freqs, hop_sec=hop_sec)
        assert verdict_ok.passed is True
        assert verdict_ok.kind == "toot"
        assert 430.0 <= verdict_ok.peak_f0_hz <= 450.0
        assert verdict_ok.harmonic_prominence_db is not None and verdict_ok.harmonic_prominence_db >= 4.0

        # 2. Pure 440 Hz whistle (missing 880 Hz harmonic overtone)
        whistle_patch, freqs, hop_sec = _synth_narrowband_patch(
            f0_hz=440.0, harmonic_db=0.0, pulse_dur_s=0.9
        )
        verdict_whistle = qa.evaluate(whistle_patch, freqs_hz=freqs, hop_sec=hop_sec)
        assert verdict_whistle.passed is False
        assert any("harmonic_2f0" in r for r in verdict_whistle.reasons)

        # 3. Out-of-band noise (1200 Hz tone only)
        oob_patch, freqs, hop_sec = _synth_narrowband_patch(
            f0_hz=1200.0, harmonic_db=0.0, pulse_dur_s=0.9
        )
        verdict_oob = qa.evaluate(oob_patch, freqs_hz=freqs, hop_sec=hop_sec)
        assert verdict_oob.passed is False

        # 4. Nyquist skip when 2*f0 > freqs[-1]
        short_freqs = freqs[freqs <= 700.0]
        short_patch = toot_patch[: short_freqs.size, :]
        verdict_nyq = qa.evaluate(short_patch, freqs_hz=short_freqs, hop_sec=hop_sec)
        assert verdict_nyq.passed is True
        assert verdict_nyq.harmonic_prominence_db is None

    def test_fold_augmenter_enforces_disjointness_and_real_only_eval(self) -> None:
        aug = FoldInternalPipingAugmenter(snr_range_db=(3.0, 15.0))
        toot_patch, freqs, hop_sec = _synth_narrowband_patch(f0_hz=440.0, harmonic_db=14.0, pulse_dur_s=0.9)
        whistle_patch, _, _ = _synth_narrowband_patch(f0_hz=440.0, harmonic_db=0.0, pulse_dur_s=0.9)
        noise_bg = np.full_like(toot_patch, -45.0)

        train_fold = [{"apiary_id": "ap-1", "hive_id": "h-1", "patch_db": noise_bg, "is_synthetic": False}]
        leaky_val = [{"apiary_id": "ap-1", "hive_id": "h-2", "is_synthetic": False}]
        clean_val = [{"apiary_id": "ap-2", "hive_id": "h-9", "is_synthetic": False}]

        with pytest.raises(ValueError, match="Apiary leakage"):
            aug.augment_fold(train_fold, leaky_val, [toot_patch], freqs_hz=freqs, hop_sec=hop_sec)

        accepted, stats = aug.augment_fold(
            train_fold, clean_val, [toot_patch, whistle_patch], freqs_hz=freqs, hop_sec=hop_sec, seed=7
        )
        assert stats["candidates"] == 2
        assert stats["accepted"] == 1
        assert stats["rejected"] == 1
        assert accepted[0]["is_synthetic"] is True
        assert 3.0 <= accepted[0]["snr_db"] <= 15.0

        with pytest.raises(ValueError, match="synthetic"):
            aug.evaluate_real_only(clean_val + accepted, lambda rows: len(rows))

        assert aug.evaluate_real_only(clean_val, lambda rows: len(rows)) == 1
        assert isinstance(TORCH_AVAILABLE, bool)


# ---------------------------------------------------------------------------
# 4. POST /api/v1/acoustic/iot-telemetry & Vercel AST Safety
# ---------------------------------------------------------------------------


class TestAcousticIoTTelemetryEndpoint:
    def setup_method(self) -> None:
        _RATE_LIMIT_BUCKETS.clear()

    def test_auth_hmac_and_jwt(self, monkeypatch: pytest.MonkeyPatch) -> None:
        client = _make_iot_client()
        now_utc = datetime.now(timezone.utc).isoformat()
        payload = {"hive_id": "hive-1", "device_id": "esp32-01", "device_rtc_utc": now_utc}
        raw = json.dumps(payload).encode("utf-8")

        # Unauthenticated -> 401
        r_unauth = client.post("/api/v1/acoustic/iot-telemetry", content=raw, headers={"Content-Type": "application/json"})
        assert r_unauth.status_code == 401

        monkeypatch.setenv("APISENSE_HMAC_SECRET", "super-secret-apisense")

        # Invalid HMAC -> 401
        r_bad_sig = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": "deadbeef"},
        )
        assert r_bad_sig.status_code == 401

        # Valid HMAC -> 200
        good_sig = _hmac_sig("super-secret-apisense", raw)
        r_ok = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": f"sha256={good_sig}"},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["ok"] is True
        assert r_ok.json()["auth_mode"] == "hmac"
        # Missing sync beacon -> fail-closed clock_drift_flag=True
        assert r_ok.json()["clock_drift_flag"] is True
        assert r_ok.json()["clock_offset_ms"] is None

        # Valid JWT -> 200
        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "user-jwt-99"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)
        r_jwt = client.post("/api/v1/acoustic/iot-telemetry", content=raw, headers={"Content-Type": "application/json"})
        assert r_jwt.status_code == 200
        assert r_jwt.json()["auth_mode"] == "jwt"

    def test_clock_offset_separation_30d_buffer_and_escalation(self, monkeypatch: pytest.MonkeyPatch) -> None:
        client = _make_iot_client()
        monkeypatch.setenv("APISENSE_HMAC_SECRET", "unit-test-hmac")
        now = datetime.now(timezone.utc)
        rtc_30d_ago = now - timedelta(days=30)
        sync_dev = now - timedelta(minutes=10)
        sync_rx = sync_dev + timedelta(milliseconds=120)

        # 1. 30-day buffered packet with synced beacon (offset=120 ms) -> clock_drift_flag=False
        body = {
            "hive_id": "660e8400-e29b-41d4-a716-446655440001",
            "device_id": "esp32-node-7",
            "device_rtc_utc": rtc_30d_ago.isoformat(),
            "sync_beacon_rx_utc": sync_rx.isoformat(),
            "sync_device_rtc_utc": sync_dev.isoformat(),
            "piping_prob": 0.75,
        }
        raw = json.dumps(body).encode("utf-8")
        r = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": _hmac_sig("unit-test-hmac", raw)},
        )
        assert r.status_code == 200
        data = r.json()
        assert data["clock_offset_ms"] == 120
        assert data["upload_latency_ms"] >= int(29 * 86400 * 1000)
        assert data["clock_drift_flag"] is False
        assert data["next_duty_cycle_min"] == 2
        assert data["request_audio_clip"] is True

        # 2. Drifted beacon (offset=900 ms) -> clock_drift_flag=True
        body_drift = {
            **body,
            "sync_beacon_rx_utc": (sync_dev + timedelta(milliseconds=900)).isoformat(),
            "piping_prob": 0.1,
        }
        raw_drift = json.dumps(body_drift).encode("utf-8")
        r_drift = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw_drift,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": _hmac_sig("unit-test-hmac", raw_drift)},
        )
        assert r_drift.status_code == 200
        d2 = r_drift.json()
        assert d2["clock_offset_ms"] == 900
        assert d2["clock_drift_flag"] is True
        assert d2["next_duty_cycle_min"] == 15
        assert d2["request_audio_clip"] is False

        # 3. Single-sided beacon -> 400
        body_half = {
            "hive_id": "hive-1",
            "device_id": "esp32-node-7",
            "device_rtc_utc": now.isoformat(),
            "sync_beacon_rx_utc": sync_rx.isoformat(),
        }
        raw_half = json.dumps(body_half).encode("utf-8")
        r_half = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw_half,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": _hmac_sig("unit-test-hmac", raw_half)},
        )
        assert r_half.status_code == 400

    def test_packet_b64_decode_and_bad_crc_rejection(self, monkeypatch: pytest.MonkeyPatch) -> None:
        client = _make_iot_client()
        monkeypatch.setenv("APISENSE_HMAC_SECRET", "pkt-secret")
        pkt = _make_sample_packet(edge_probs_u8=(64, 180, 200, 10))
        raw_pkt = pkt.pack_bytes()
        pkt_b64 = base64.b64encode(raw_pkt).decode("ascii")

        body = {
            "hive_id": "hive-bin",
            "device_id": "node-bin",
            "device_rtc_utc": datetime.now(timezone.utc).isoformat(),
            "packet_b64": pkt_b64,
        }
        raw = json.dumps(body).encode("utf-8")
        r_ok = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": _hmac_sig("pkt-secret", raw)},
        )
        assert r_ok.status_code == 200
        j = r_ok.json()
        assert j["packet"]["seq_num"] == 42
        assert j["packet"]["magic_ver"] == EDGE_PACKET_MAGIC_VER
        # p_pipe = 200/255 = 0.7843 >= 0.60 -> escalated duty cycle
        assert j["next_duty_cycle_min"] == 2
        assert j["request_audio_clip"] is True

        # Bit-flip CRC failure -> 400
        bad = bytearray(raw_pkt)
        bad[50] ^= 0xFF
        body_bad = {**body, "packet_b64": base64.b64encode(bytes(bad)).decode("ascii")}
        raw_bad = json.dumps(body_bad).encode("utf-8")
        r_bad = client.post(
            "/api/v1/acoustic/iot-telemetry",
            content=raw_bad,
            headers={"Content-Type": "application/json", "X-ApiSense-Signature": _hmac_sig("pkt-secret", raw_bad)},
        )
        assert r_bad.status_code == 400
        assert "CRC-16" in r_bad.json()["detail"]

    def test_vercel_ast_no_heavy_top_level_imports(self) -> None:
        source = (REPO_ROOT / "api" / "_acoustic_edge.py").read_text(encoding="utf-8")
        tree = ast.parse(source)
        forbidden = {"numpy", "PIL", "cv2", "torch", "onnxruntime", "scipy", "librosa", "ml"}
        for node in tree.body:
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_mod = alias.name.split(".")[0]
                    assert root_mod not in forbidden, f"Forbidden top-level import: {alias.name}"
            elif isinstance(node, ast.ImportFrom) and node.module:
                root_mod = node.module.split(".")[0]
                assert root_mod not in forbidden, f"Forbidden top-level from-import: {node.module}"
