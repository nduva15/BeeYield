"""
Comprehensive Unit & Integration Tests for BeeSound v5.0 (PRD-04):
  - `ml/beesound_ai/beesound/pipeline_v5.py`
  - `ml/beesound_ai/beesound/dataset_registry.py`
  - `ml/beesound_ai/beesound/pollination_pam.py`
"""

from __future__ import annotations

import importlib.util
import math
from pathlib import Path
from types import SimpleNamespace
from typing import Dict, List

import librosa
import numpy as np
import pytest
from scipy.io import wavfile

from ml.beesound_ai.beesound import (
    COMMERCIAL_APPROVED_DATASETS,
    EXCLUDED_DATASETS,
    TIER1_SINGLE_CLIP_LOHO_GATES,
    TIER2_LONGITUDINAL_MULTIMODAL_TARGETS,
    AcousticConfig,
    CircadianAcousticBaseline,
    CircadianTempBaseline,
    EdgeSoundPipelineV5,
    PollinationPamConfig,
    PropolisHealthMonitor,
    VadState,
    analyze_orchard_pollination_pam,
    build_mel_filterbank,
    classify_bee_vad,
    classify_bioacoustic_state,
    compute_aci,
    compute_adi,
    compute_ecoacoustic_indices,
    compute_modulation_spectrum,
    compute_pcen,
    compute_stft_magnitude,
    evaluate_acoustic_quality,
    evaluate_propolis_occlusion,
    extract_bioacoustic_features,
    validate_manifest_corpora,
)
from ml.beesound_ai.beesound.dataset_registry import DATASET_BY_ID
from ml.beesound_ai.beesound.pipeline_v5 import (
    _detect_narrowband_pulses,
    _hz_to_mel,
    _mel_to_hz,
    get_subspecies_profile,
)


def _make_time(duration_s: float = 4.0, sr: int = 16000) -> np.ndarray:
    return np.arange(int(round(duration_s * sr)), dtype=np.float64) / float(sr)


def _make_harmonic_buzz(
    f0_hz: float = 210.0,
    duration_s: float = 4.0,
    sr: int = 16000,
    amp: float = 0.25,
    noise_std: float = 0.005,
    seed: int = 11,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    t = _make_time(duration_s, sr)
    sig = (
        amp * np.sin(2.0 * math.pi * f0_hz * t)
        + 0.45 * amp * np.sin(2.0 * math.pi * 2.0 * f0_hz * t)
        + 0.20 * amp * np.sin(2.0 * math.pi * 3.0 * f0_hz * t)
    )
    if noise_std > 0.0:
        sig = sig + noise_std * rng.normal(size=t.size)
    return sig


class _MockOnnxSession:
    """Minimal mock mimicking onnxruntime.InferenceSession for BC-ResNet-2 tests."""

    def __init__(self, logits: List[float], input_name: str = "pcen_mel") -> None:
        self._logits = np.asarray(logits, dtype=np.float32)[None, :]
        self._input_name = input_name
        self.last_input_shape: tuple[int, ...] | None = None

    def get_inputs(self) -> List[SimpleNamespace]:
        return [SimpleNamespace(name=self._input_name)]

    def run(self, _outputs: object, feed_dict: Dict[str, np.ndarray]) -> List[np.ndarray]:
        tensor = feed_dict[self._input_name]
        self.last_input_shape = tuple(tensor.shape)
        return [self._logits]


# ---------------------------------------------------------------------------
# 1. pipeline_v5.py: Front-End DSP, Quality Gate, Features, Drift & ONNX Blend
# ---------------------------------------------------------------------------


class TestPipelineV5FrontEndAndQuality:
    def test_slaney_mel_scale_roundtrip_and_filterbank_shape(self) -> None:
        hz = np.array([30.0, 200.0, 500.0, 1000.0, 2200.0, 4000.0])
        mels = _hz_to_mel(hz)
        recovered = _mel_to_hz(mels)
        assert np.allclose(recovered, hz, rtol=1e-6, atol=1e-6)

        fb = build_mel_filterbank(sample_rate=16000, n_fft=1024, n_mels=64, fmin=30.0, fmax=4000.0)
        assert fb.shape == (64, 513)
        assert float(np.min(fb)) >= 0.0
        # Every filter band in [30, 4000] Hz should have strictly positive support
        assert np.all(np.sum(fb, axis=1) > 0.0)

    def test_pcen_gain_compression_and_empty_frames(self) -> None:
        rng = np.random.default_rng(7)
        base_energy = np.abs(rng.normal(0.5, 0.1, size=(64, 120))) + 0.05
        pcen_1x = compute_pcen(base_energy, sample_rate=16000, hop_length=256)
        pcen_100x = compute_pcen(base_energy * 100.0, sample_rate=16000, hop_length=256)
        assert pcen_1x.dtype == np.float32
        assert pcen_1x.shape == (64, 120)
        # After AGC settling (second half), 100x stationary gain shift is strongly compressed
        ratio = float(np.mean(pcen_100x[:, 60:]) / max(float(np.mean(pcen_1x[:, 60:])), 1e-6))
        assert 0.85 <= ratio <= 1.30

        empty = np.zeros((64, 0), dtype=np.float64)
        assert compute_pcen(empty, sample_rate=16000, hop_length=256).shape == (64, 0)

    def test_quality_gate_gain_invariant_flatness_and_rejection_modes(self) -> None:
        cfg = AcousticConfig()
        sig_1x = _make_harmonic_buzz(f0_hz=210.0, duration_s=3.0, amp=0.35, noise_std=0.002)
        sig_low = sig_1x * 0.005  # -46 dB gain scaling

        mag1, freqs = compute_stft_magnitude(sig_1x, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        mag2, _ = compute_stft_magnitude(sig_low, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        q1 = evaluate_acoustic_quality(sig_1x, mag1 * mag1, freqs, cfg)
        q2 = evaluate_acoustic_quality(sig_low, mag2 * mag2, freqs, cfg)

        assert q1.passed is True
        assert q1.vad_state == VadState.COLONY_ACTIVE
        assert abs(q1.spectral_flatness - q2.spectral_flatness) < 1e-3

        # Empty / NaN audio rejected cleanly
        q_empty = evaluate_acoustic_quality(np.array([]), np.zeros((513, 1)), freqs, cfg)
        assert q_empty.passed is False
        assert "invalid_or_empty_audio" in q_empty.rejection_reasons

        bad_nan = sig_1x.copy()
        bad_nan[100] = np.nan
        q_nan = evaluate_acoustic_quality(bad_nan, mag1 * mag1, freqs, cfg)
        assert q_nan.passed is False
        assert "invalid_or_empty_audio" in q_nan.rejection_reasons

        # Clipped audio (> 2% samples >= 0.99) rejected
        clipped = np.clip(sig_1x * 10.0, -1.0, 1.0)
        mag_c, _ = compute_stft_magnitude(clipped, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        q_clip = evaluate_acoustic_quality(clipped, mag_c * mag_c, freqs, cfg)
        assert q_clip.passed is False
        assert any(r.startswith("clipping_exceeded:") for r in q_clip.rejection_reasons)

        # Deadout / near-silent classified as DEADOUT_EMPTY
        silent = np.zeros_like(sig_1x)
        mag_s, _ = compute_stft_magnitude(silent, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        q_dead = evaluate_acoustic_quality(silent, mag_s * mag_s, freqs, cfg)
        assert q_dead.vad_state == VadState.DEADOUT_EMPTY

        # White noise (wind/rain) rejected via Wiener spectral flatness
        wind = np.random.default_rng(123).normal(0.0, 0.25, size=sig_1x.size)
        mag_w, _ = compute_stft_magnitude(wind, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        q_wind = evaluate_acoustic_quality(wind, mag_w * mag_w, freqs, cfg)
        assert q_wind.passed is False
        assert q_wind.vad_state == VadState.EXTERNAL_NOISE
        assert any(r.startswith("broadband_wind_or_rain_flatness:") for r in q_wind.rejection_reasons)

        # Cicada 5.2 kHz chorus rejected
        t = _make_time(3.0, cfg.sample_rate)
        cicada = 0.4 * np.sin(2.0 * math.pi * 5200.0 * t)
        mag_ci, _ = compute_stft_magnitude(cicada, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        q_ci = evaluate_acoustic_quality(cicada, mag_ci * mag_ci, freqs, cfg)
        assert q_ci.passed is False
        assert q_ci.vad_state == VadState.EXTERNAL_NOISE
        assert any(r.startswith("cicada_high_freq_interference:") for r in q_ci.rejection_reasons)

    def test_modulation_spectrum_and_ecoacoustic_indices(self) -> None:
        cfg = AcousticConfig()
        t = _make_time(4.0, cfg.sample_rate)
        # Steady pure tone vs 8 Hz amplitude-modulated bee buzz
        steady = 0.3 * np.sin(2.0 * math.pi * 220.0 * t)
        modulated = (0.3 * (1.0 + 0.65 * np.sin(2.0 * math.pi * 8.0 * t))) * np.sin(
            2.0 * math.pi * 220.0 * t
        )

        mag_st, freqs = compute_stft_magnitude(steady, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        mag_mod, _ = compute_stft_magnitude(modulated, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)

        aci_st = compute_aci(mag_st, freqs)
        aci_mod = compute_aci(mag_mod, freqs)
        assert aci_mod > aci_st

        adi_mod = compute_adi(mag_mod * mag_mod, freqs)
        assert adi_mod >= 0.0

        band_mask = (freqs >= 100.0) & (freqs <= 1000.0)
        mod_stats = compute_modulation_spectrum(
            (mag_mod * mag_mod)[band_mask, :],
            sample_rate=cfg.sample_rate,
            hop_length=cfg.narrow_hop,
        )
        assert mod_stats["mod_2_20hz_ratio"] > 0.30

        # Direct 8 Hz exponential-envelope check recovers exact 8.0 Hz modulation peak
        frame_sr = cfg.sample_rate / float(cfg.narrow_hop)
        t_env = np.arange(256, dtype=np.float64) / frame_sr
        env_8hz = np.exp(1.5 * np.sin(2.0 * math.pi * 8.0 * t_env))[None, :]
        direct_mod = compute_modulation_spectrum(
            env_8hz,
            sample_rate=cfg.sample_rate,
            hop_length=cfg.narrow_hop,
        )
        assert direct_mod["mod_2_20hz_ratio"] > 0.80
        assert abs(direct_mod["peak_mod_freq_hz"] - 8.0) <= 0.5

        eco = compute_ecoacoustic_indices(modulated, sr=cfg.sample_rate)
        assert set(eco.keys()) >= {
            "aci",
            "adi",
            "hnr_db",
            "spectral_flatness",
            "snr_db",
            "cicada_ratio",
            "modulation_2_20hz_ratio",
            "varroa_band_122_396_ratio",
        }


class TestPipelineV5DetectorsAndBaseline:
    def test_hornet_hover_gated_by_mic_placement_and_varroa_governance(self) -> None:
        cfg = AcousticConfig()
        pipe = EdgeSoundPipelineV5(config=cfg)
        baseline = CircadianAcousticBaseline()
        t = _make_time(4.0, cfg.sample_rate)

        # Entrance hornet hovering signature (~115 Hz strong narrowband + 185 Hz bee flight hum, no piping peaks)
        hornet_sig = (
            0.35 * np.sin(2.0 * math.pi * 115.0 * t)
            + 0.15 * np.sin(2.0 * math.pi * 185.0 * t)
            + 0.004 * np.random.default_rng(9).normal(size=t.size)
        )

        res_entrance = pipe.process_window(
            "HIVE-ENT", hornet_sig, 1700000000.0, 12.0, 29.0, baseline, mic_placement="entrance"
        )
        assert res_entrance.quality.passed is True
        assert res_entrance.hornet_predator_hover_100hz_prob > 0.50
        assert res_entrance.varroa_evidence_tier == "correlative-advisory"
        assert res_entrance.varroa_requires_physical_check is True

        # Internal placements MUST disable entrance hornet head
        for placement in ("brood_internal", "under_lid"):
            res_int = pipe.process_window(
                "HIVE-INT", hornet_sig, 1700000600.0, 12.0, 29.0, baseline, mic_placement=placement
            )
            assert res_int.hornet_predator_hover_100hz_prob == 0.0

        cls_ent = classify_bioacoustic_state(hornet_sig, sr=cfg.sample_rate, mic_placement="entrance")
        cls_int = classify_bioacoustic_state(hornet_sig, sr=cfg.sample_rate, mic_placement="brood_internal")
        assert cls_ent["state"] == "hornet_predator_hover"
        assert cls_int["state"] != "hornet_predator_hover"

    def test_onnx_blend_temperature_scaling_and_fusion_kwargs(self) -> None:
        cfg = AcousticConfig()
        # High logit on prime_swarm_500_600hz, negative logits on others
        mock_sess = _MockOnnxSession([4.0, -4.0, -4.0, -4.0, -4.0, -4.0])
        pipe_t1 = EdgeSoundPipelineV5(
            config=cfg,
            onnx_session=mock_sess,
            temperature_scales={k: 1.0 for k in EdgeSoundPipelineV5.ONNX_LABELS},
        )
        pipe_t4 = EdgeSoundPipelineV5(
            config=cfg,
            onnx_session=mock_sess,
            temperature_scales={k: 4.0 for k in EdgeSoundPipelineV5.ONNX_LABELS},
        )
        sig = _make_harmonic_buzz(f0_hz=200.0, duration_s=3.0, amp=0.25)

        res_t1 = pipe_t1.process_window("H1", sig, 1700000000.0, 10.0, 26.0, CircadianAcousticBaseline())
        res_t4 = pipe_t4.process_window("H1", sig, 1700000000.0, 10.0, 26.0, CircadianAcousticBaseline())
        assert mock_sess.last_input_shape is not None
        assert mock_sess.last_input_shape[0] == 1 and mock_sess.last_input_shape[1] == 1
        assert mock_sess.last_input_shape[2] == cfg.n_mels
        # Higher temperature softens positive logit probability toward 0.5
        assert res_t1.prime_swarm_500_600hz_prob > res_t4.prime_swarm_500_600hz_prob > 0.50

        fusion_kwargs = res_t1.to_fusion_observation_kwargs(is_daytime=True)
        assert fusion_kwargs["available"] is True
        assert fusion_kwargs["is_daytime"] is True
        assert 0.0 <= fusion_kwargs["quality_score"] <= 1.0
        assert fusion_kwargs["prime_swarm_500_600hz_prob"] == res_t1.prime_swarm_500_600hz_prob

        # Failed quality gate zeros out all probabilities and marks fusion unavailable
        wind = np.random.default_rng(5).normal(0.0, 0.25, size=sig.size)
        res_wind = pipe_t1.process_window("H1", wind, 1700000600.0, 10.0, 26.0, CircadianAcousticBaseline())
        assert res_wind.prime_swarm_500_600hz_prob == 0.0
        assert res_wind.varroa_acoustic_risk_prob == 0.0
        assert res_wind.hornet_predator_hover_100hz_prob == 0.0
        assert res_wind.to_fusion_observation_kwargs()["available"] is False

    def test_circadian_baseline_serialization_and_propolis_monitor(self) -> None:
        cfg = AcousticConfig()
        baseline = CircadianAcousticBaseline(drift_z_threshold=2.5, required_windows=3)
        assert baseline.make_bucket_key(0.5, 15.0) == "h00_t0"
        assert baseline.make_bucket_key(13.2, 37.5) == "h06_t4"

        healthy_mag, freqs = compute_stft_magnitude(
            _make_harmonic_buzz(f0_hz=200.0, duration_s=2.0), cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop
        )
        t_mag, t_freqs = compute_stft_magnitude(
            _make_harmonic_buzz(f0_hz=200.0, duration_s=2.0), cfg.sample_rate, cfg.transient_n_fft, cfg.transient_hop
        )
        feat_base = extract_bioacoustic_features(healthy_mag, freqs, t_mag, t_freqs, cfg)
        for _ in range(4):
            rep = baseline.evaluate_and_update(10.0, 26.0, feat_base, cfg)
            assert rep.drift_confirmed is False
            assert rep.recommended_duty_cycle_min == cfg.nominal_duty_cycle_min

        # Round-trip serialization preserves buckets & counts
        restored = CircadianAcousticBaseline.from_dict(baseline.to_dict())
        assert restored.to_dict() == baseline.to_dict()

        # PropolisHealthMonitor requires >=7 active days & >=12 dB monotonic roll-off
        mon = PropolisHealthMonitor(max_days=14, rolloff_threshold_db=12.0)
        assert mon.update(day_index=1, high_freq_db=-20.0, colony_active=False) is False
        flagged = False
        for d in range(10):
            flagged = mon.update(day_index=d, high_freq_db=-20.0 - 2.0 * d, colony_active=True)
        assert flagged is True

        # evaluate_propolis_occlusion rejects abnormal brood temp (<32 C)
        cold_occ = evaluate_propolis_occlusion([-20.0, -25.0, -30.0, -36.0], brood_temp_c=24.0)
        assert cold_occ["propolis_occlusion_suspected"] is False
        assert cold_occ["brood_temp_normal"] is False

        # CircadianTempBaseline scalar adapter escalates after 3 drifted windows
        scalar = CircadianTempBaseline(z_threshold=2.5, min_consecutive_windows=3)
        for _ in range(4):
            assert scalar.update_and_score(-25.0, 14.0, 28.0)["duty_cycle_min"] == 10
        scalar.update_and_score(-15.0, 14.0, 28.0)
        scalar.update_and_score(-15.0, 14.0, 28.0)
        out = scalar.update_and_score(-15.0, 14.0, 28.0)
        assert out["drift_confirmed"] is True
        assert out["duty_cycle_min"] == 2

    def test_classify_bee_vad_and_state_for_noise_and_deadout(self) -> None:
        sr = 16000
        dead = np.zeros(sr * 2, dtype=np.float64)
        wind = np.random.default_rng(3).normal(0.0, 0.25, size=sr * 2)
        assert classify_bee_vad(dead, sr=sr)["vad_class"] == "deadout_empty"
        assert classify_bee_vad(wind, sr=sr)["vad_class"] == "external_noise"
        assert classify_bioacoustic_state(dead, sr=sr)["state"] == "deadout_empty"
        assert classify_bioacoustic_state(wind, sr=sr)["state"] == "external_noise"


# ---------------------------------------------------------------------------
# 2. dataset_registry.py: License Governance & Two-Tier Release Gates
# ---------------------------------------------------------------------------


class TestDatasetRegistry:
    def test_approved_and_excluded_registries_integrity(self) -> None:
        assert len(COMMERCIAL_APPROVED_DATASETS) >= 10
        ids = [ds.dataset_id for ds in COMMERCIAL_APPROVED_DATASETS]
        assert len(ids) == len(set(ids))
        assert set(ids) == set(DATASET_BY_ID.keys())
        assert set(ids).isdisjoint(EXCLUDED_DATASETS.keys())

        valid_tracks = {"track_a_inhive", "track_b_pollination_pam", "hard_negative"}
        for ds in COMMERCIAL_APPROVED_DATASETS:
            assert ds.commercial_allowed is True
            assert ds.url.startswith("https://")
            assert ds.license_spdx
            assert ds.track in valid_tracks
            assert len(ds.primary_labels) >= 1

        # Verify critical non-commercial and misidentified corpora stay excluded
        for must_exclude in (
            "zenodo_14611302",
            "chile_blueberry_bees",
            "msp_hive",
            "alayalab/audiosep-hive",
            "jusperlee/hive-all",
            "buzzbase",
        ):
            assert must_exclude in EXCLUDED_DATASETS

    def test_validate_manifest_corpora_rules(self) -> None:
        ok = validate_manifest_corpora([" TBON ", "Nu_Hive", "osbh", "sbcm", "buzzdetect_osu", ""])
        assert ok["valid"] is True
        assert ok["approved"] == ["buzzdetect_osu", "nu_hive", "osbh", "sbcm", "tbon"]
        assert ok["blocked"] == {}
        assert ok["unknown"] == []

        blocked = validate_manifest_corpora(["tbon", "zenodo_14611302", "msp_hive"])
        assert blocked["valid"] is False
        assert blocked["approved"] == ["tbon"]
        assert set(blocked["blocked"].keys()) == {"zenodo_14611302", "msp_hive"}
        assert blocked["unknown"] == []

        unknown = validate_manifest_corpora(["tbon", "unverified_private_dataset"])
        assert unknown["valid"] is False
        assert unknown["unknown"] == ["unverified_private_dataset"]

    def test_two_tier_release_gates_monotonicity(self) -> None:
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_bee_vad_pr_auc"] > TIER1_SINGLE_CLIP_LOHO_GATES["min_bee_vad_pr_auc"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["max_noise_far"] < TIER1_SINGLE_CLIP_LOHO_GATES["max_noise_far"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_queenless_auroc"] > TIER1_SINGLE_CLIP_LOHO_GATES["min_queenless_auroc"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_multiclass_macro_f1"] > TIER1_SINGLE_CLIP_LOHO_GATES["min_multiclass_loho_macro_f1"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_pam_precision_1s"] > TIER1_SINGLE_CLIP_LOHO_GATES["min_pam_precision_1s"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["max_ece_10bin"] < TIER1_SINGLE_CLIP_LOHO_GATES["max_ece_10bin"]
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["max_edge_p95_latency_ms"] < TIER1_SINGLE_CLIP_LOHO_GATES["max_edge_p95_latency_ms"]


# ---------------------------------------------------------------------------
# 3. pollination_pam.py: Track B Field / Orchard Pollination PAM
# ---------------------------------------------------------------------------


class TestPollinationPam:
    def test_rejects_silence_wind_cicada_and_rain_impulses(self) -> None:
        sr = 16000
        cfg = PollinationPamConfig(sample_rate=sr)

        # 1. Near-silent
        rep_silent = analyze_orchard_pollination_pam(np.zeros(sr * 2), sample_rate=sr, config=cfg)
        assert rep_silent.valid_windows == 0
        assert rep_silent.activity_tier == "insufficient_signal"
        assert rep_silent.pollination_activity_index == 0.0
        assert all(w.rejected_reason == "near_silent" for w in rep_silent.windows)

        # 2. Broadband wind noise
        wind = np.random.default_rng(42).normal(0.0, 0.2, size=sr * 2)
        rep_wind = analyze_orchard_pollination_pam(wind, sample_rate=sr, config=cfg)
        assert rep_wind.verified_buzz_windows == 0
        assert all(w.rejected_reason == "wind_flatness" for w in rep_wind.windows)

        # 3. High-frequency cicada chorus (5.0 kHz)
        t = _make_time(2.0, sr)
        cicada = 0.3 * np.sin(2.0 * math.pi * 5000.0 * t)
        rep_cicada = analyze_orchard_pollination_pam(cicada, sample_rate=sr, config=cfg)
        assert rep_cicada.verified_buzz_windows == 0
        assert all(w.rejected_reason == "cicada_cricket_chorus" for w in rep_cicada.windows)

        # 4. Impulsive rain drop on microphone casing (isolated huge spike in quiet background)
        rain = np.full(sr * 1, 0.0, dtype=np.float64) + 0.002 * np.sin(2.0 * math.pi * 220.0 * _make_time(1.0, sr))
        rain[4000:4060] += 0.95
        rep_rain = analyze_orchard_pollination_pam(rain, sample_rate=sr, config=cfg)
        assert rep_rain.verified_buzz_windows == 0
        assert rep_rain.windows[0].rejected_reason == "rain_impulse"

    def test_detects_flight_buzz_vs_floral_sonication_and_gain_invariance(self) -> None:
        sr = 16000
        # Flight buzz (220 Hz + 440 Hz harmonic)
        flight_3s = _make_harmonic_buzz(f0_hz=220.0, duration_s=3.0, sr=sr, amp=0.20, noise_std=0.003)
        rep_flight = analyze_orchard_pollination_pam(flight_3s, sample_rate=sr)
        assert rep_flight.total_windows == 3
        assert rep_flight.valid_windows == 3
        assert rep_flight.verified_buzz_windows == 3
        assert rep_flight.sonication_windows == 0
        assert rep_flight.floral_sonication_ratio == 0.0
        assert rep_flight.pollination_activity_index == pytest.approx(60.0, abs=0.1)
        assert rep_flight.activity_tier == "high"
        assert rep_flight.evidence_tier == "pollination-telemetry"

        # 10x attenuation still detects the same flight buzz (gain-invariant flatness & ratios)
        rep_attenuated = analyze_orchard_pollination_pam(flight_3s * 0.1, sample_rate=sr)
        assert rep_attenuated.verified_buzz_windows == 3

        # Floral sonication burst (340 Hz + 680 Hz harmonic)
        sonication_3s = _make_harmonic_buzz(f0_hz=340.0, duration_s=3.0, sr=sr, amp=0.22, noise_std=0.003)
        rep_sonic = analyze_orchard_pollination_pam(sonication_3s, sample_rate=sr)
        assert rep_sonic.verified_buzz_windows == 3
        assert rep_sonic.sonication_windows == 3
        assert rep_sonic.floral_sonication_ratio == pytest.approx(1.0, abs=1e-4)
        assert all(w.is_floral_sonication for w in rep_sonic.windows)

    def test_mixed_orchard_recording_summary_and_serialization(self) -> None:
        sr = 16000
        flight_1s = _make_harmonic_buzz(f0_hz=215.0, duration_s=1.0, sr=sr, amp=0.20, noise_std=0.003, seed=1)
        sonic_1s = _make_harmonic_buzz(f0_hz=350.0, duration_s=1.0, sr=sr, amp=0.20, noise_std=0.003, seed=2)
        wind_1s = np.random.default_rng(99).normal(0.0, 0.25, size=sr)
        # Non-harmonic single 1 kHz mechanical whine (valid window, not a bee buzz)
        t1 = _make_time(1.0, sr)
        non_bee_1s = 0.15 * np.sin(2.0 * math.pi * 1000.0 * t1)

        waveform = np.concatenate([flight_1s, sonic_1s, wind_1s, non_bee_1s])
        rep = analyze_orchard_pollination_pam(waveform, sample_rate=sr)
        assert rep.total_windows == 4
        assert rep.rejected_noise_windows == 1
        assert rep.valid_windows == 3
        assert rep.verified_buzz_windows == 2
        assert rep.sonication_windows == 1
        assert rep.floral_sonication_ratio == pytest.approx(0.5, abs=1e-4)
        assert rep.pollination_activity_index == pytest.approx(40.0, abs=0.1)

        as_dict = rep.to_dict()
        assert as_dict["duration_sec"] == 4.0
        assert as_dict["verified_buzz_windows"] == 2
        assert as_dict["sonication_windows"] == 1
        assert as_dict["evidence_tier"] == "pollination-telemetry"
        assert rep.pam_weights_loaded is False
        assert rep.domain_validation_status == "dsp-screening-no-pam-weights"
        assert as_dict["pam_weights_loaded"] is False
        assert as_dict["domain_validation_status"] == "dsp-screening-no-pam-weights"


# ---------------------------------------------------------------------------
# 4. Cross-Language DSP Golden-Vector Parity & Trainer Unit Tests
# ---------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_module_by_path(name: str, rel_path: str):
    mod_path = REPO_ROOT / rel_path
    spec = importlib.util.spec_from_file_location(name, mod_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _ts_slaney_mel_filterbank(n_bins: int, sr: int, n_fft: int, n_mels: int = 128, fmin: float = 100.0, fmax: float = 8000.0) -> np.ndarray:
    """Exact NumPy mirror of `melFilterbank()` in `src/lib/bee-sound-model.ts`."""
    f_sp = 200.0 / 3.0
    min_log_hz = 1000.0
    min_log_mel = min_log_hz / f_sp
    logstep = math.log(6.4) / 27.0

    def hz_to_mel(hz: float) -> float:
        return hz / f_sp if hz < min_log_hz else min_log_mel + math.log(hz / min_log_hz) / logstep

    def mel_to_hz(mel: float) -> float:
        return mel * f_sp if mel < min_log_mel else min_log_hz * math.exp(logstep * (mel - min_log_mel))

    lo, hi = hz_to_mel(fmin), hz_to_mel(fmax)
    points = [mel_to_hz(lo + ((hi - lo) * i) / (n_mels + 1)) for i in range(n_mels + 2)]
    bin_hz = sr / float(n_fft)
    bank = np.zeros((n_mels, n_bins), dtype=np.float64)
    freqs = np.arange(n_bins, dtype=np.float64) * bin_hz
    for m in range(1, n_mels + 1):
        left, centre, right = points[m - 1], points[m], points[m + 1]
        enorm = 2.0 / (right - left) if right > left else 1.0
        up = (freqs >= left) & (freqs <= centre) & (centre > left)
        down = (freqs > centre) & (freqs <= right) & (right > centre)
        bank[m - 1, up] = ((freqs[up] - left) / (centre - left)) * enorm
        bank[m - 1, down] = ((right - freqs[down]) / (right - centre)) * enorm
    return bank


class TestCrossLanguageDspParityAndTrainers:
    def test_acoustic_analyzer_0_005x_gain_invariance(self) -> None:
        aa = _load_module_by_path("beeyield_aa_parity", "backend/app/services/acoustic_analyzer.py")
        analyzer = aa.AcousticAnalyzer()
        sr = analyzer.SAMPLE_RATE
        seg_1x = _make_harmonic_buzz(f0_hz=215.0, duration_s=2.0, sr=sr, amp=0.35, noise_std=0.004, seed=21).astype(np.float32)
        seg_low = (seg_1x * 0.005).astype(np.float32)

        r1 = analyzer._analyze_segment(seg_1x, sr, 0.0)
        r2 = analyzer._analyze_segment(seg_low, sr, 0.0)

        assert abs(r1["flatness"] - r2["flatness"]) < 1e-4
        assert abs(r1["harmonicity"] - r2["harmonicity"]) < 1e-4
        assert abs(r1["fundamental_hz"] - r2["fundamental_hz"]) < 0.25
        for band_key in aa.BANDS:
            assert abs(r1["band_energy"][band_key] - r2["band_energy"][band_key]) < 1e-4

        v1 = np.asarray(r1["model_vector"], dtype=np.float64)
        v2 = np.asarray(r2["model_vector"], dtype=np.float64)
        # MFCC1..3 (idx 8..10), temporal delta-MFCC (idx 11), harmonicity (idx 12), and full 13-D vector
        assert float(np.max(np.abs(v1 - v2))) < 1e-4

        # 32x32 log-mel patch gain invariance
        stft1 = np.abs(librosa.stft(seg_1x, n_fft=analyzer.N_FFT, hop_length=analyzer.HOP_LENGTH, window="hann")) ** 2
        stft2 = np.abs(librosa.stft(seg_low, n_fft=analyzer.N_FFT, hop_length=analyzer.HOP_LENGTH, window="hann")) ** 2
        mel1 = librosa.feature.melspectrogram(S=stft1, sr=sr, n_mels=128, fmin=100.0, fmax=8000.0, htk=False, norm="slaney")
        mel2 = librosa.feature.melspectrogram(S=stft2, sr=sr, n_mels=128, fmin=100.0, fmax=8000.0, htk=False, norm="slaney")
        patch1 = aa._compute_log_mel_32x32(mel1)
        patch2 = aa._compute_log_mel_32x32(mel2)
        assert patch1 is not None and patch2 is not None
        assert patch1.shape == (32, 32)
        assert float(np.max(np.abs(patch1 - patch2))) < 1e-4

    def test_half_open_band_energy_sums_and_boundary_tones(self) -> None:
        aa = _load_module_by_path("beeyield_aa_bands", "backend/app/services/acoustic_analyzer.py")
        analyzer = aa.AcousticAnalyzer()
        sr = analyzer.SAMPLE_RATE
        t = _make_time(2.0, sr)
        # Boundary tones at exact band edges (200, 300, 500, 1500 Hz) + harmonic buzz
        sig = (
            0.20 * np.sin(2.0 * math.pi * 200.0 * t)
            + 0.20 * np.sin(2.0 * math.pi * 300.0 * t)
            + 0.20 * np.sin(2.0 * math.pi * 500.0 * t)
            + 0.15 * np.sin(2.0 * math.pi * 1500.0 * t)
        ).astype(np.float32)
        res = analyzer._analyze_segment(sig, sr, 0.0)
        band_sum = sum(res["band_energy"].values())
        assert band_sum <= 1.0 + 1e-9
        assert band_sum == pytest.approx(1.0, abs=1e-6)

    def test_slaney_mel_513_bin_cross_language_golden_parity(self) -> None:
        sr, n_fft, n_mels = 22050, 1024, 128
        fb_librosa = librosa.filters.mel(sr=sr, n_fft=n_fft, n_mels=n_mels, fmin=100.0, fmax=8000.0, htk=False, norm="slaney")
        fb_v5 = build_mel_filterbank(sample_rate=sr, n_fft=n_fft, n_mels=n_mels, fmin=100.0, fmax=8000.0)
        fb_ts = _ts_slaney_mel_filterbank(n_bins=n_fft // 2 + 1, sr=sr, n_fft=n_fft, n_mels=n_mels, fmin=100.0, fmax=8000.0)

        assert fb_librosa.shape == (128, 513)
        assert fb_v5.shape == (128, 513)
        assert fb_ts.shape == (128, 513)
        assert float(np.max(np.abs(fb_librosa - fb_v5))) < 1e-5
        assert float(np.max(np.abs(fb_librosa - fb_ts))) < 1e-5

    def test_yin_f0_and_hnr_consistency_across_tones(self) -> None:
        aa = _load_module_by_path("beeyield_aa_yin", "backend/app/services/acoustic_analyzer.py")
        sr = aa.AcousticAnalyzer.SAMPLE_RATE
        for target_hz in (210.0, 340.0):
            sig = _make_harmonic_buzz(f0_hz=target_hz, duration_s=2.0, sr=sr, amp=0.30, noise_std=0.002, seed=31)
            f0_track, harm_track = aa._yin_track_and_hnr(sig, sr=sr)
            valid = f0_track[f0_track > 0.0]
            assert valid.size > 10
            assert abs(float(np.median(valid)) - target_hz) < 2.5
            assert float(np.mean(harm_track)) > 0.80

            # 0.005x scaled copy yields identical pitch & harmonicity
            f0_low, harm_low = aa._yin_track_and_hnr(sig * 0.005, sr=sr)
            assert abs(float(np.median(f0_low[f0_low > 0.0])) - float(np.median(valid))) < 1e-4
            assert abs(float(np.mean(harm_low)) - float(np.mean(harm_track))) < 1e-4

    def test_train_beesound_model_binary_mlp_oof_mask_sentinel_and_runtime_blend_parity(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        trainer = _load_module_by_path("beeyield_trainer_test", "backend/scripts/train_beesound_model.py")
        aa = _load_module_by_path("beeyield_aa_blend_test", "backend/app/services/acoustic_analyzer.py")

        assert trainer.ABSENT_CLASS_LOGIT == -10.0

        # Binary 2-class _expand_out_layer check: absent classes receive exact -10.0 sentinel
        w_raw = np.ones((16, 1), dtype=np.float64) * 0.5
        b_raw = np.array([0.4], dtype=np.float64)
        w_full, b_full = trainer._expand_out_layer(w_raw, b_raw, np.array([0, 1]))
        assert len(w_full) == 4 and len(b_full) == 4
        assert b_full[0] == pytest.approx(-0.2, abs=1e-6)
        assert b_full[1] == pytest.approx(0.2, abs=1e-6)
        assert b_full[2] == pytest.approx(-10.0, abs=1e-6)
        assert b_full[3] == pytest.approx(-10.0, abs=1e-6)

        # Synthetic 3-hive dataset with binary labels (Healthy=0, Queenless=1) where Hive C
        # holds all Queenless examples -> holding out Hive C leaves only 1 training class,
        # exercising skipped-fold oof_mask accounting!
        rng = np.random.default_rng(77)
        x_h1 = rng.normal(loc=trainer.GAUSSIAN_CLASS_MODELS["Healthy"]["mean"], scale=0.05, size=(12, 13))
        x_h2 = rng.normal(loc=trainer.GAUSSIAN_CLASS_MODELS["Healthy"]["mean"], scale=0.05, size=(12, 13))
        x_q3 = rng.normal(loc=trainer.GAUSSIAN_CLASS_MODELS["Queenless"]["mean"], scale=0.05, size=(12, 13))
        x_all = np.vstack([x_h1, x_h2, x_q3])
        y_all = np.array([0] * 12 + [0] * 12 + [1] * 12, dtype=np.int64)
        groups = np.array(["H1"] * 12 + ["H2"] * 12 + ["H3"] * 12)

        artifact = trainer.train_and_evaluate_loho(x_all, y_all, groups, dataset_name="Synthetic Parity", version="3.9.0-test")
        assert artifact["lohoBenchmark"]["skippedWindows"] == 12
        assert artifact["lohoBenchmark"]["windowCount"] == 24
        assert artifact["mlp"]["b3"][2] == pytest.approx(-10.0, abs=1e-6)
        assert artifact["mlp"]["b3"][3] == pytest.approx(-10.0, abs=1e-6)
        assert artifact["linear"]["bias"][2] == pytest.approx(-10.0, abs=1e-6)
        assert artifact["linear"]["bias"][3] == pytest.approx(-10.0, abs=1e-6)

        # Runtime blend parity between trainer.blend_runtime_probs and acoustic_analyzer._classify_feature_vector
        artifact_active = dict(artifact)
        artifact_active["lohoBenchmark"] = {**artifact["lohoBenchmark"], "macroF1": 0.82}
        monkeypatch.setattr(aa, "_V3_ENSEMBLE_CACHE", artifact_active)

        probe = x_h1[0]
        scaled = (probe - np.array(artifact["scaler"]["mean"])) / np.maximum(np.array(artifact["scaler"]["std"]), 1e-6)
        m_cfg = artifact["mlp"]
        h1 = np.maximum(0.0, np.array(m_cfg["w1"]) @ scaled + np.array(m_cfg["b1"]))
        h2 = np.maximum(0.0, np.array(m_cfg["w2"]) @ h1 + np.array(m_cfg["b2"]))
        mlp_logits = (np.array(m_cfg["w3"]) @ h2 + np.array(m_cfg["b3"]))[None, :]
        lin_logits = (np.array(artifact["linear"]["weights"]) @ scaled + np.array(artifact["linear"]["bias"]))[None, :]
        gauss_p = trainer.gaussian_prior_probs(probe[None, :])
        expected_probs = trainer.blend_runtime_probs(mlp_logits, lin_logits, gauss_p, float(artifact["temperature"]))[0]

        runtime_res = aa._classify_feature_vector(probe)
        for cls_i, cls_name in enumerate(trainer.CLASSES):
            assert runtime_res["probabilities"][cls_name] == pytest.approx(float(expected_probs[cls_i]), abs=1e-3)

    def test_train_beesound_kaggle_colab_label_hive_and_relpath_guards(self, tmp_path: Path) -> None:
        colab = _load_module_by_path("beeyield_colab_test", "backend/scripts/train_beesound_kaggle_colab.py")

        # Contradictory queen_presence=0 + queen_status=0 must NEVER become Healthy
        assert colab.map_kaggle_label(queen_presence="0", queen_status="0") == "Queenless"
        assert colab.map_kaggle_label(queen_presence="false", queen_status="0") == "Queenless"
        assert colab.map_kaggle_label(queen_presence="absent", queen_status="1") == "Queenless"

        # Verified SBCM 4-state mapping preserved when queen_presence=1
        assert colab.map_kaggle_label(queen_presence="1", queen_status="0") == "Healthy"
        assert colab.map_kaggle_label(queen_presence="1", queen_status="1") == "Healthy"
        assert colab.map_kaggle_label(queen_presence="1", queen_status="2") == "Stressed"
        assert colab.map_kaggle_label(queen_presence="1", queen_status="3") == "Queenless"
        assert colab.map_kaggle_label(queen_presence="1", queen_status="") == "Healthy"

        # Missing hive ID returns None (never falls back to parent directory name)
        assert colab.infer_hive_id("", Path("/dataset/queenless/random_clip.wav")) is None
        assert colab.infer_hive_id("unknown", Path("/dataset/healthy/clip_001.wav")) is None
        assert colab.infer_hive_id("4", Path("/dataset/clip.wav")) == "sbcm_hive_4"
        assert colab.infer_hive_id("", Path("/dataset/CF003_segment.wav")) == "sbcm_cf003"

        # Relative-path metadata keying prevents subfolder basename collisions
        sub_a = tmp_path / "hive_a"
        sub_b = tmp_path / "hive_b"
        sub_a.mkdir()
        sub_b.mkdir()
        sr = 16000
        buzz = (_make_harmonic_buzz(f0_hz=210.0, duration_s=2.2, sr=sr, amp=0.3) * 32767.0).astype(np.int16)
        wavfile.write(str(sub_a / "clip_01.wav"), sr, buzz)
        wavfile.write(str(sub_b / "clip_01.wav"), sr, buzz)

        meta_csv = tmp_path / "metadata.csv"
        meta_csv.write_text(
            "file name,queen presence,queen status,hive number\n"
            "hive_a/clip_01.wav,1,0,101\n"
            "hive_b/clip_01.wav,0,0,202\n",
            encoding="utf-8",
        )
        rows = colab.extract_kaggle_dataset(tmp_path, max_windows_per_file=1)
        by_hive = {r["hive_id"]: r["label"] for r in rows}
        assert by_hive == {"sbcm_hive_101": "Healthy", "sbcm_hive_202": "Queenless"}

    def test_white_noise_never_saturates_quarantined_bee_gate(self) -> None:
        aa = _load_module_by_path("beeyield_aa_noise_gate", "backend/app/services/acoustic_analyzer.py")
        analyzer = aa.AcousticAnalyzer()
        sr = analyzer.SAMPLE_RATE
        white_noise = np.random.default_rng(101).normal(0.0, 0.25, size=sr * 2).astype(np.float32)

        res = analyzer._analyze_segment(white_noise, sr, 0.0)
        # Under quarantined v4.1.0 artifact, white noise must NEVER saturate to bee_confidence == 1.0
        assert res["bee_confidence"] < 0.45
        assert res["is_bee"] is False
        assert res["flatness"] > 0.45

    def test_train_beesound_model_multiclass_nested_loho_and_temperature_parity(self) -> None:
        trainer = _load_module_by_path("beeyield_trainer_multi", "backend/scripts/train_beesound_model.py")
        rng = np.random.default_rng(2026)

        # 4 hives with 3 classes present (Healthy=0, Queenless=1, Swarming=2; Stressed=3 absent)
        xs, ys, gs = [], [], []
        for h_idx, hive in enumerate(("H1", "H2", "H3", "H4")):
            for cls_i, cls_name in enumerate(("Healthy", "Queenless", "Swarming")):
                loc = trainer.GAUSSIAN_CLASS_MODELS[cls_name]["mean"] + (h_idx - 1.5) * 0.01
                xs.append(rng.normal(loc=loc, scale=0.04, size=(8, 13)))
                ys.extend([cls_i] * 8)
                gs.extend([hive] * 8)

        x_all = np.vstack(xs)
        y_all = np.array(ys, dtype=np.int64)
        groups = np.array(gs)

        artifact = trainer.train_and_evaluate_loho(
            x_all, y_all, groups, dataset_name="Synthetic 3-Class Nested LOHO", version="3.9.1-test"
        )
        bm = artifact["lohoBenchmark"]
        assert bm["hiveCount"] == 4
        assert bm["skippedWindows"] == 0
        assert bm["windowCount"] == len(y_all)
        assert sum(sum(r) for r in bm["confusionMatrix"]) == bm["windowCount"]
        assert bm["macroF1"] >= trainer.MIN_PROMOTION_LOHO_MACRO_F1
        assert 0.0 <= bm["ece10Bin"] <= 1.0

        # Absent class Stressed (index 3) receives exact ABSENT_CLASS_LOGIT (-10.0) in both MLP & Linear
        assert artifact["mlp"]["b3"][3] == pytest.approx(trainer.ABSENT_CLASS_LOGIT, abs=1e-6)
        assert artifact["linear"]["bias"][3] == pytest.approx(trainer.ABSENT_CLASS_LOGIT, abs=1e-6)

        # Verify temperature-scaled blend parity across multiple temperatures (T=0.5, 1.0, 3.0)
        z_mlp = np.array([[2.0, -0.5, -1.0, trainer.ABSENT_CLASS_LOGIT]])
        z_lin = np.array([[1.5, -0.2, -0.8, trainer.ABSENT_CLASS_LOGIT]])
        p_g = trainer.gaussian_prior_probs(x_all[:1])
        for temp in (0.5, 1.0, 3.0):
            p_blend = trainer.blend_runtime_probs(z_mlp, z_lin, p_g, temp)
            assert p_blend.shape == (1, 4)
            assert float(np.sum(p_blend)) == pytest.approx(1.0, abs=1e-6)
            assert int(np.argmax(p_blend[0])) == 0

    def test_train_beesound_kaggle_colab_load_wav_mono_and_skip_guards(self, tmp_path: Path) -> None:
        colab = _load_module_by_path("beeyield_colab_io", "backend/scripts/train_beesound_kaggle_colab.py")
        sr = 16000
        buzz = _make_harmonic_buzz(f0_hz=210.0, duration_s=2.0, sr=sr, amp=0.3)

        # Stereo int16 WAV -> mono float32 downmix
        stereo_i16 = np.column_stack([(buzz * 32767.0).astype(np.int16), (buzz * 16383.0).astype(np.int16)])
        stereo_path = tmp_path / "stereo_hive.wav"
        wavfile.write(str(stereo_path), sr, stereo_i16)
        loaded_stereo = colab.load_wav_mono(stereo_path)
        assert loaded_stereo is not None
        mono_arr, loaded_sr = loaded_stereo
        assert loaded_sr == sr
        assert mono_arr.ndim == 1
        assert mono_arr.dtype == np.float32
        assert np.all(np.isfinite(mono_arr))

        # Short (<1.5s) WAV -> safely skipped (returns None)
        short_path = tmp_path / "short_clip.wav"
        wavfile.write(str(short_path), sr, (buzz[: sr // 2] * 32767.0).astype(np.int16))
        assert colab.load_wav_mono(short_path) is None

        # Float32 mono WAV -> loads cleanly
        f32_path = tmp_path / "float_clip.wav"
        wavfile.write(str(f32_path), sr, buzz.astype(np.float32))
        loaded_f32 = colab.load_wav_mono(f32_path)
        assert loaded_f32 is not None and loaded_f32[0].dtype == np.float32

        # Unlabeled / missing-hive files in dataset_dir are skipped without crashing
        unlabeled_dir = tmp_path / "unlabeled_ds"
        unlabeled_dir.mkdir()
        wavfile.write(str(unlabeled_dir / "mystery_sound.wav"), sr, (buzz * 32767.0).astype(np.int16))
        assert colab.extract_kaggle_dataset(unlabeled_dir, max_windows_per_file=1) == []


class TestHotfixSquadAEdgeAudioPhysics:
    def test_sustained_2p5s_toot_in_5s_clip_not_self_cancelled(self) -> None:
        cfg = AcousticConfig(sample_rate=16000)
        pipe = EdgeSoundPipelineV5(config=cfg)
        baseline = CircadianAcousticBaseline()
        t = _make_time(5.0, cfg.sample_rate)

        sig = _make_harmonic_buzz(f0_hz=210.0, duration_s=5.0, sr=cfg.sample_rate, amp=0.15, noise_std=0.004, seed=41)
        # Sustained 2.5 s queen toot at 440 Hz (exact 50% clip duration)
        toot_mask = (t >= 1.0) & (t < 3.5)
        sig[toot_mask] += 0.30 * np.sin(2.0 * math.pi * 440.0 * t[toot_mask])

        res = pipe.process_window("HIVE-TOOT-5S", sig, 1700000000.0, 11.0, 28.0, baseline)
        assert res.quality.passed is True
        assert res.features.tooting_pulse_count >= 1
        assert res.queen_tooting_prob > 0.5

    def test_scutellata_profile_detects_540hz_virgin_queen_toot(self) -> None:
        assert get_subspecies_profile("scutellata").tooting_band == (340.0, 580.0)
        assert get_subspecies_profile("european").tooting_band == (350.0, 500.0)

        cfg = AcousticConfig(sample_rate=16000, subspecies="scutellata")
        pipe = EdgeSoundPipelineV5(config=cfg)
        baseline = CircadianAcousticBaseline()
        t = _make_time(5.0, cfg.sample_rate)

        sig = _make_harmonic_buzz(f0_hz=240.0, duration_s=5.0, sr=cfg.sample_rate, amp=0.15, noise_std=0.004, seed=42)
        toot_mask = (t >= 1.5) & (t < 3.0)
        sig[toot_mask] += 0.32 * np.sin(2.0 * math.pi * 540.0 * t[toot_mask])

        res = pipe.process_window("HIVE-SCUT-540", sig, 1700000000.0, 11.0, 30.0, baseline)
        assert res.quality.passed is True
        assert res.features.tooting_pulse_count >= 1
        assert res.queen_tooting_prob > 0.5

        cls_out = classify_bioacoustic_state(sig, sr=cfg.sample_rate, config=cfg)
        assert cls_out["state"] in ("queen_tooting", "queen_tooting_quacking")

    def test_require_harmonic_rejects_pure_tone_and_accepts_overtone(self) -> None:
        cfg = AcousticConfig(sample_rate=16000)
        t = _make_time(5.0, cfg.sample_rate)
        hop_sec = cfg.narrow_hop / cfg.sample_rate

        base = _make_harmonic_buzz(f0_hz=200.0, duration_s=5.0, sr=cfg.sample_rate, amp=0.12, noise_std=0.004, seed=43)
        pulse_mask = (t >= 1.5) & (t < 2.8)

        # Pure single-tone whistle / motorbike at 430 Hz (no 860 Hz harmonic)
        pure = base.copy()
        pure[pulse_mask] += 0.35 * np.sin(2.0 * math.pi * 430.0 * t[pulse_mask])
        mag_pure, freqs = compute_stft_magnitude(pure, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)

        # Harmonic queen toot at 430 Hz + 860 Hz (2*f0) overtone
        harmonic = pure.copy()
        harmonic[pulse_mask] += 0.18 * np.sin(2.0 * math.pi * 860.0 * t[pulse_mask])
        mag_harm, _ = compute_stft_magnitude(harmonic, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)

        pure_no_gate, _ = _detect_narrowband_pulses(
            mag_pure * mag_pure, freqs, hop_sec, 350.0, 500.0, 0.45, 2.85, prominence_db=9.0, require_harmonic=False
        )
        pure_gated, _ = _detect_narrowband_pulses(
            mag_pure * mag_pure, freqs, hop_sec, 350.0, 500.0, 0.45, 2.85, prominence_db=9.0, require_harmonic=True
        )
        harm_gated, _ = _detect_narrowband_pulses(
            mag_harm * mag_harm, freqs, hop_sec, 350.0, 500.0, 0.45, 2.85, prominence_db=9.0, require_harmonic=True
        )
        assert pure_no_gate >= 1
        assert pure_gated == 0
        assert harm_gated >= 1

    def test_fusion_observation_kwargs_emits_low_freq_200hz_prob(self) -> None:
        cfg = AcousticConfig(sample_rate=16000)
        pipe = EdgeSoundPipelineV5(config=cfg)
        sig = _make_harmonic_buzz(f0_hz=165.0, duration_s=4.0, sr=cfg.sample_rate, amp=0.30, noise_std=0.003, seed=44)
        res = pipe.process_window("HIVE-DRONE", sig, 1700000000.0, 14.0, 29.0, CircadianAcousticBaseline())
        assert res.features.drone_band_ratio > 0.0
        kwargs = res.to_fusion_observation_kwargs(is_daytime=True)
        assert "low_freq_200hz_prob" in kwargs
        assert 0.0 <= kwargs["low_freq_200hz_prob"] <= 1.0
        assert kwargs["low_freq_200hz_prob"] == res.low_freq_200hz_prob

    def test_sample_rate_4000_supported_and_1000_rejected(self) -> None:
        with pytest.raises(ValueError):
            AcousticConfig(sample_rate=1000)

        cfg_4k = AcousticConfig(sample_rate=4000)
        pipe_4k = EdgeSoundPipelineV5(config=cfg_4k)
        sig_4k = _make_harmonic_buzz(f0_hz=210.0, duration_s=5.0, sr=4000, amp=0.25, noise_std=0.004, seed=45)
        res_4k = pipe_4k.process_window("HIVE-IOT-4K", sig_4k, 1700000000.0, 12.0, 28.0, CircadianAcousticBaseline())
        assert res_4k.quality.passed is True
        assert 0.0 <= res_4k.low_freq_200hz_prob <= 1.0
        assert res_4k.features.drone_band_ratio >= 0.0


class TestSquad4V2AudioPhysicsRegressions:
    def test_pipeline_require_piping_harmonic_rejects_pure_440hz_whistle_accepts_overtone(self) -> None:
        cfg_strict = AcousticConfig(sample_rate=16000, require_piping_harmonic=True)
        pipe_strict = EdgeSoundPipelineV5(config=cfg_strict)
        t = _make_time(5.0, cfg_strict.sample_rate)

        base = _make_harmonic_buzz(
            f0_hz=200.0, duration_s=5.0, sr=cfg_strict.sample_rate, amp=0.12, noise_std=0.004, seed=51
        )
        pulse_mask = (t >= 1.5) & (t < 2.8)

        pure_whistle = base.copy()
        pure_whistle[pulse_mask] += 0.35 * np.sin(2.0 * math.pi * 440.0 * t[pulse_mask])
        res_pure = pipe_strict.process_window(
            "HIVE-WHISTLE", pure_whistle, 1700000000.0, 11.0, 28.0, CircadianAcousticBaseline()
        )
        assert res_pure.quality.passed is True
        assert res_pure.features.tooting_pulse_count == 0
        assert res_pure.queen_tooting_prob < 0.35

        harmonic_toot = pure_whistle.copy()
        harmonic_toot[pulse_mask] += 0.18 * np.sin(2.0 * math.pi * 880.0 * t[pulse_mask])
        res_harm = pipe_strict.process_window(
            "HIVE-TOOT-HARM", harmonic_toot, 1700000000.0, 11.0, 28.0, CircadianAcousticBaseline()
        )
        assert res_harm.quality.passed is True
        assert res_harm.features.tooting_pulse_count >= 1
        assert res_harm.queen_tooting_prob > 0.50

    def test_scutellata_ferrari_surge_ratio_and_low_freq_use_profile_bands(self) -> None:
        cfg_sc = AcousticConfig(sample_rate=16000, subspecies="scutellata")
        pipe_sc = EdgeSoundPipelineV5(config=cfg_sc)
        t = _make_time(4.0, cfg_sc.sample_rate)
        rng = np.random.default_rng(52)

        # 615 Hz swarm surge (inside scutellata 520-640 Hz, outside European 500-600 Hz)
        # over a 250 Hz scutellata hum baseline (inside 215-300 Hz, outside European 100-250 Hz core)
        scut_swarm = (
            0.12 * np.sin(2.0 * math.pi * 250.0 * t)
            + 0.38 * np.sin(2.0 * math.pi * 615.0 * t)
            + 0.008 * rng.normal(size=t.size)
        )
        res_swarm = pipe_sc.process_window(
            "HIVE-SC-SWARM", scut_swarm, 1700000000.0, 11.0, 30.0, CircadianAcousticBaseline()
        )
        assert res_swarm.quality.passed is True
        assert res_swarm.features.ferrari_500_600_surge_ratio > 1.0
        cls_sc = classify_bioacoustic_state(scut_swarm, sr=cfg_sc.sample_rate, config=cfg_sc)
        assert cls_sc["state"] == "prime_swarm_excitation"

        # Healthy scutellata hum (250 Hz) vs scutellata drone shift (190 Hz)
        scut_healthy = _make_harmonic_buzz(f0_hz=250.0, duration_s=4.0, sr=16000, amp=0.25, noise_std=0.004, seed=53)
        scut_drone = _make_harmonic_buzz(f0_hz=190.0, duration_s=4.0, sr=16000, amp=0.25, noise_std=0.004, seed=54)
        res_h = pipe_sc.process_window(
            "HIVE-SC-OK", scut_healthy, 1700000000.0, 11.0, 30.0, CircadianAcousticBaseline()
        )
        res_d = pipe_sc.process_window(
            "HIVE-SC-DRN", scut_drone, 1700000000.0, 11.0, 30.0, CircadianAcousticBaseline()
        )
        assert res_h.low_freq_200hz_prob < 0.25
        assert res_d.low_freq_200hz_prob > 0.75
