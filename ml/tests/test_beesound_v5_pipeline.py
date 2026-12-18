"""
Comprehensive Unit & Integration Tests for BeeSound v5.0 (PRD-04):
  - `ml/beesound_ai/beesound/pipeline_v5.py`
  - `ml/beesound_ai/beesound/dataset_registry.py`
  - `ml/beesound_ai/beesound/pollination_pam.py`
"""

from __future__ import annotations

import math
from types import SimpleNamespace
from typing import Dict, List

import numpy as np
import pytest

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
from ml.beesound_ai.beesound.pipeline_v5 import _hz_to_mel, _mel_to_hz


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
