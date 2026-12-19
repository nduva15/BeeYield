"""
BeeYield Unified Scientific & Multimodal Edge Release Gate Test Suite.

Covers:
- PRD-02: ByteTrack-lite ILE (unique-bee consensus, no double-counting),
  forager flux, pollen return ratio, SAHI comb tiling, Brood Solidity framing.
- PRD-03: 3-stage dryland thermal & solar hysteresis governor, nighttime sleep,
  hive-disjoint Kenyan calibration sampling, Temperature Scaling, 10-bin ECE,
  and mixed-precision sensitivity release gates.
- PRD-04: PCEN front-end, ACI/ADI ecoacoustic indices, wind/rain flatness,
  clipping, cicada notch, deadout VAD, Propolis roll-off, Ferrari 500-600 Hz
  swarming, Michelsen queen tooting/quacking, and circadian EWMA baselines.
- PRD-05: Meikle 25h weight detrending (WCRAW, Wa, sudden exodus), ApiSense
  thermal phenology (Ta, TI, Ferrari drop, heat stress), Bayesian log-odds
  pooling, dual-pathway A. m. scutellata absconding, single-sensor watch_list
  suppression, nighttime camera-off degradation, and active-learning routing.
- End-to-End Integration: IoTEdgeRunner + EdgeSoundPipelineV5 -> MultimodalFusionEngine.
"""

from __future__ import annotations

import math
from typing import List
import numpy as np
import pytest

from ml.beehealth_ai.beehealth.iot_edge_runner import (
    ByteTrackLiteILE,
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
    MicroCropScore,
    SEG_CAPPED_BROOD,
    SEG_EMPTY_BROOD_CELL,
    ThermalMode,
    ThermalPowerGovernor,
    compute_brood_solidity_report,
    extract_native_bee_crop,
    generate_sahi_tiles,
)
from ml.beehealth_ai.scripts.quantize_static_int8 import (
    CalibrationSample,
    EvalMetrics,
    QuantizationConfig,
    _passes_accuracy_gates,
    compute_brier_score,
    compute_ece_10bin,
    compute_multilabel_macro_f1,
    fit_temperature_scaling,
    select_stratified_kenyan_subset,
)
from ml.beesound_ai.beesound.pipeline_v5 import (
    AcousticConfig,
    CircadianAcousticBaseline,
    EdgeSoundPipelineV5,
    PropolisHealthMonitor,
    VadState,
    build_mel_filterbank,
    compute_aci,
    compute_adi,
    compute_pcen,
    compute_stft_magnitude,
)
from ml.fusion.multimodal_fusion import (
    AlertSeverity,
    BayesianLogOddsFuser,
    CLINICAL_DISCLOSURE,
    EventDecisionStatus,
    HivePersistenceState,
    ModalityEvidence,
    MultimodalFusionEngine,
    SoundObservation,
    VisionObservation,
    compute_thermal_phenology,
    compute_weight_phenology,
)


def _make_time_axis(duration_s: float = 6.0, sr: int = 16000) -> np.ndarray:
    return np.arange(int(duration_s * sr), dtype=np.float64) / sr


def _make_healthy_hive_audio(
    seed: int = 1,
    duration_s: float = 6.0,
    sr: int = 16000,
    amp: float = 0.18,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    t = _make_time_axis(duration_s, sr)
    return (
        amp * np.sin(2.0 * math.pi * 185.0 * t)
        + (0.25 * amp) * np.sin(2.0 * math.pi * 555.0 * t)
        + 0.012 * rng.normal(size=t.size)
    )


def _make_ferrari_swarm_audio(seed: int = 2, duration_s: float = 6.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    t = _make_time_axis(duration_s)
    return (
        0.10 * np.sin(2.0 * math.pi * 185.0 * t)
        + 0.14 * np.sin(2.0 * math.pi * 300.0 * t)
        + 0.38 * np.sin(2.0 * math.pi * 550.0 * t)
        + 0.012 * rng.normal(size=t.size)
    )


def _make_michelsen_piping_audio(seed: int = 3, duration_s: float = 6.0) -> np.ndarray:
    t = _make_time_axis(duration_s)
    sig = _make_healthy_hive_audio(seed=seed, duration_s=duration_s, amp=0.14)
    for start_s in (0.5, 2.1):
        mask = (t >= start_s) & (t < start_s + 1.0)
        sig[mask] += 0.30 * np.sin(2.0 * math.pi * 440.0 * t[mask])
    for start_s in (3.7, 4.0, 4.3, 4.6):
        mask = (t >= start_s) & (t < start_s + 0.15)
        sig[mask] += 0.28 * np.sin(2.0 * math.pi * 280.0 * t[mask])
    return sig


def _make_nominal_weight_and_thermal():
    hours = np.arange(24 * 16, dtype=np.float64)
    weights = 26.0 + 0.05 * (hours / 24.0) + 0.15 * np.sin(2.0 * math.pi * hours / 24.0)
    ext_temp = 27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)
    int_temp = 35.0 + 0.5 * np.sin(2.0 * math.pi * hours / 24.0)
    return (
        compute_weight_phenology(weights),
        compute_thermal_phenology(int_temp, ext_temp),
    )


class TestPRD02BeeVisionDetection:
    def test_bytetrack_ile_avoids_double_counting_and_measures_flux_pollen(self) -> None:
        tracker = ByteTrackLiteILE(frame_height=480, entrance_line_y_norm=0.55)
        for frame_idx in range(6):
            bee_dets: List[DetectionBox] = []
            pollen_dets: List[DetectionBox] = []
            for bee_i in range(5):
                x1 = 50.0 + bee_i * 110.0
                y1 = 290.0 - frame_idx * 16.0
                bee_dets.append(
                    DetectionBox(x1, y1, x1 + 48.0, y1 + 48.0, 0.90, 0, "bee_body")
                )
                if bee_i in (0, 2):
                    pollen_dets.append(
                        DetectionBox(
                            x1 + 8.0, y1 + 12.0, x1 + 24.0, y1 + 28.0, 0.85, 1, "corbicular_pollen"
                        )
                    )
            active = tracker.update(bee_dets, pollen_dets)
            for trk in active:
                trk.varroa_scores.append(0.91 if trk.track_id == 2 else 0.04)
                trk.dwv_scores.append(0.03)

        summary = tracker.summarize(burst_duration_s=5.0)
        assert summary["tracked_unique_bees"] == 5
        assert summary["positive_varroa_bees"] == 1
        assert summary["mites_per_100_bees_ile"] == pytest.approx(20.0, abs=0.1)
        assert summary["entries_per_min"] == pytest.approx(60.0, abs=0.5)
        assert summary["pollen_return_ratio"] == pytest.approx(0.40, abs=0.01)

    def test_bytetrack_rejects_single_frame_propolis_false_positive(self) -> None:
        tracker = ByteTrackLiteILE(frame_height=480)
        for frame_idx in range(5):
            det = DetectionBox(100.0, 200.0 - frame_idx * 4.0, 148.0, 248.0 - frame_idx * 4.0, 0.92, 0, "bee_body")
            tracks = tracker.update([det])
            tracks[0].varroa_scores.append(0.72 if frame_idx == 2 else 0.05)

        summary = tracker.summarize(burst_duration_s=5.0)
        assert summary["tracked_unique_bees"] == 1
        assert summary["positive_varroa_bees"] == 0

    def test_native_bee_crop_preserves_resolution_and_dimensions(self) -> None:
        frame = np.zeros((1080, 1920, 3), dtype=np.uint8)
        frame[400:460, 800:860, 0] = 240
        box = DetectionBox(800.0, 400.0, 860.0, 460.0, 0.94, 0, "bee_body")
        crop = extract_native_bee_crop(frame, box, out_size=128)
        assert crop.shape == (128, 128, 3)
        assert crop.dtype == np.uint8
        assert float(np.mean(crop[24:104, 24:104, 0])) > 180.0

    def test_sahi_tiles_cover_full_comb_with_overlap_and_merge_duplicates(self) -> None:
        tiles = generate_sahi_tiles(img_h=1200, img_w=1600, tile_size=640, overlap_ratio=0.20)
        assert len(tiles) >= 6
        assert min(t[0] for t in tiles) == 0
        assert min(t[1] for t in tiles) == 0
        assert max(t[2] for t in tiles) == 1600
        assert max(t[3] for t in tiles) == 1200

        comb = np.full((1200, 1600, 3), 90, dtype=np.uint8)
        shb_global = (560, 200, 595, 235)
        comb[shb_global[1] : shb_global[3], shb_global[0] : shb_global[2], 2] = 250

        def tile_detector(tile_img: np.ndarray) -> List[DetectionBox]:
            ys, xs = np.where(tile_img[:, :, 2] > 230)
            if xs.size == 0:
                return []
            return [
                DetectionBox(
                    float(xs.min()),
                    float(ys.min()),
                    float(xs.max() + 1),
                    float(ys.max() + 1),
                    0.89,
                    2,
                    "small_hive_beetle",
                )
            ]

        runner = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None),
            entrance_detector=tile_detector,
        )
        res = runner.run_comb_inspection(
            hive_id="KBZ-LG-001", comb_rgb=comb, timestamp_s=1700000000.0, soc_temp_c=55.0
        )
        assert res.tile_count == len(tiles)
        assert len(res.detections) == 1
        assert res.detections[0].class_name == "small_hive_beetle"
        assert res.pathology_probs["small_hive_beetle"] == pytest.approx(0.89, abs=1e-4)

    def test_brood_solidity_frames_spotty_brood_without_auto_requeen(self) -> None:
        mask = np.full((100, 100), SEG_CAPPED_BROOD, dtype=np.uint8)
        mask[:35, :] = SEG_EMPTY_BROOD_CELL
        report = compute_brood_solidity_report(mask)
        assert report.brood_solidity_pct == pytest.approx(65.0, abs=0.1)
        assert report.status == "colony_comb_stress_advisory"
        assert "Do NOT requeen" in report.advisory_message
        assert any("scutellata" in h for h in report.ranked_hypotheses)


class TestPRD03EdgeThermalAndQuantization:
    def test_three_stage_thermal_and_battery_hysteresis(self) -> None:
        cfg = EdgeRunnerConfig(active_learning_log_path=None)
        gov = ThermalPowerGovernor(cfg)

        night = gov.evaluate(local_hour=22.0, soc_temp_c=45.0, battery_pct=95.0)
        assert night.mode == ThermalMode.NIGHT_SLEEP
        assert not night.allow_vision

        nom = gov.evaluate(local_hour=10.0, soc_temp_c=65.0, battery_pct=85.0)
        assert nom.mode == ThermalMode.NOMINAL
        assert nom.allow_vision and nom.allow_sahi and nom.target_fps == 10.0

        thr = gov.evaluate(local_hour=13.0, soc_temp_c=75.5, battery_pct=80.0)
        assert thr.mode == ThermalMode.THROTTLED
        assert thr.allow_vision and not thr.allow_sahi and thr.target_fps == 2.0

        sus = gov.evaluate(local_hour=14.0, soc_temp_c=81.0, battery_pct=78.0)
        assert sus.mode == ThermalMode.SUSPENDED
        assert not sus.allow_vision

        hold = gov.evaluate(local_hour=14.3, soc_temp_c=70.0, battery_pct=78.0)
        assert hold.mode == ThermalMode.SUSPENDED
        assert not hold.allow_vision

        rec = gov.evaluate(local_hour=15.0, soc_temp_c=67.5, battery_pct=78.0)
        assert rec.mode == ThermalMode.NOMINAL
        assert rec.allow_vision

        low_b = gov.evaluate(local_hour=16.0, soc_temp_c=55.0, battery_pct=18.0)
        assert low_b.mode == ThermalMode.SUSPENDED
        still_low = gov.evaluate(local_hour=16.2, soc_temp_c=55.0, battery_pct=25.0)
        assert still_low.mode == ThermalMode.SUSPENDED
        batt_ok = gov.evaluate(local_hour=16.5, soc_temp_c=55.0, battery_pct=32.0)
        assert batt_ok.mode == ThermalMode.NOMINAL

    def test_hive_disjoint_stratified_kenyan_calibration_prevents_leakage(self) -> None:
        samples: List[CalibrationSample] = []
        hive_types = ("langstroth", "ktbh", "log")
        lightings = ("dawn", "noon_glare", "shade", "dusk")
        for idx in range(240):
            hive_id = f"KBZ-H{(idx % 20):02d}"
            samples.append(
                CalibrationSample(
                    image_path=f"/tmp/img_{idx}.jpg",
                    hive_id=hive_id,
                    hive_type=hive_types[idx % 3],
                    lighting_bucket=lightings[idx % 4],
                )
            )

        excluded_val_hives = {"KBZ-H00", "KBZ-H01", "KBZ-H02", "KBZ-H03"}
        selected, strata_counts = select_stratified_kenyan_subset(
            samples, excluded_eval_hive_ids=excluded_val_hives, target_count=120, seed=42
        )

        assert len(selected) == 120
        assert all(s.hive_id not in excluded_val_hives for s in selected)
        assert len(strata_counts) == 12
        assert min(strata_counts.values()) >= 8

    def test_temperature_scaling_improves_ece_and_brier_and_gates_enforce_limits(self) -> None:
        rng = np.random.default_rng(123)
        true_logits = rng.normal(0.0, 1.5, size=(600, 4))
        true_probs = 1.0 / (1.0 + np.exp(-true_logits))
        targets = (rng.random(size=true_probs.shape) < true_probs).astype(np.float64)
        overconfident_logits = true_logits * 2.4

        raw_probs = 1.0 / (1.0 + np.exp(-overconfident_logits))
        raw_ece = compute_ece_10bin(raw_probs, targets)
        raw_brier = compute_brier_score(raw_probs, targets)

        fitted_t = fit_temperature_scaling(overconfident_logits, targets)
        cal_probs = 1.0 / (1.0 + np.exp(-overconfident_logits / fitted_t))
        cal_ece = compute_ece_10bin(cal_probs, targets)
        cal_brier = compute_brier_score(cal_probs, targets)

        assert 1.8 <= fitted_t <= 3.1
        assert cal_ece < raw_ece
        assert cal_brier < raw_brier
        assert compute_multilabel_macro_f1(cal_probs, targets) > 0.70

        cfg = QuantizationConfig(max_macro_f1_drop=0.010, max_ece_shift=0.008)
        fp32 = EvalMetrics(0.940, 0.030, 0.045, 1.0, 1.2, 200)
        int8_ok = EvalMetrics(0.934, 0.035, 0.047, 0.996, 1.22, 200)
        int8_bad_f1 = EvalMetrics(0.922, 0.034, 0.052, 0.980, 1.25, 200)
        int8_bad_ece = EvalMetrics(0.937, 0.044, 0.055, 0.994, 1.40, 200)

        assert _passes_accuracy_gates(fp32, int8_ok, cfg)[0] is True
        assert _passes_accuracy_gates(fp32, int8_bad_f1, cfg)[0] is False
        assert _passes_accuracy_gates(fp32, int8_bad_ece, cfg)[0] is False


class TestPRD04EdgeSoundV5:
    def test_pcen_and_ecoacoustic_indices_shapes_and_bounds(self) -> None:
        cfg = AcousticConfig()
        sig = _make_healthy_hive_audio()
        mag, freqs = compute_stft_magnitude(sig, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop)
        fb = build_mel_filterbank(cfg.sample_rate, cfg.narrow_n_fft, cfg.n_mels, cfg.mel_fmin, cfg.mel_fmax)
        pcen = compute_pcen(fb @ (mag * mag), cfg.sample_rate, cfg.narrow_hop)

        assert pcen.shape == (cfg.n_mels, mag.shape[1])
        assert np.all(np.isfinite(pcen))
        assert compute_aci(mag, freqs) > 0.0
        assert compute_adi(mag * mag, freqs) >= 0.0

    def test_noise_gate_rejects_wind_clipping_cicadas_and_detects_deadout(self) -> None:
        cfg = AcousticConfig()
        pipe = EdgeSoundPipelineV5(cfg)
        base = CircadianAcousticBaseline()
        rng = np.random.default_rng(99)
        t = _make_time_axis(4.0)

        wind = 0.25 * rng.normal(size=t.size)
        res_wind = pipe.process_window("H1", wind, 1700000000.0, 11.0, 30.0, base)
        assert not res_wind.quality.passed
        assert res_wind.quality.spectral_flatness >= cfg.max_spectral_flatness
        assert res_wind.quality.vad_state == VadState.EXTERNAL_NOISE

        cicada = (
            0.25 * np.sin(2.0 * math.pi * 4800.0 * t)
            + 0.20 * np.sin(2.0 * math.pi * 5600.0 * t)
            + 0.005 * rng.normal(size=t.size)
        )
        res_cic = pipe.process_window("H1", cicada, 1700000600.0, 18.0, 26.0, base)
        assert not res_cic.quality.passed
        assert res_cic.quality.cicada_ratio > cfg.max_cicada_to_bee_ratio

        clipped = np.clip(8.0 * _make_healthy_hive_audio(duration_s=4.0), -1.0, 1.0)
        res_clip = pipe.process_window("H1", clipped, 1700001200.0, 11.0, 30.0, base)
        assert not res_clip.quality.passed
        assert res_clip.quality.clipping_ratio > cfg.max_clipping_ratio

        silent = 1e-6 * rng.normal(size=t.size)
        res_dead = pipe.process_window("H1", silent, 1700001800.0, 11.0, 30.0, base)
        assert res_dead.quality.vad_state == VadState.DEADOUT_EMPTY
        assert res_dead.to_fusion_observation_kwargs()["available"] is False

    def test_ferrari_swarming_and_michelsen_piping_detectors(self) -> None:
        pipe = EdgeSoundPipelineV5()
        base = CircadianAcousticBaseline()
        for i in range(5):
            pipe.process_window(
                "H1", _make_healthy_hive_audio(seed=i + 10), 1700000000.0 + i * 600.0, 11.0, 30.0, base
            )

        res_swarm = pipe.process_window(
            "H1", _make_ferrari_swarm_audio(), 1700003600.0, 11.0, 30.0, base
        )
        assert res_swarm.quality.passed
        assert res_swarm.features.ferrari_500_600_surge_ratio > 1.0
        assert res_swarm.prime_swarm_500_600hz_prob >= 0.85

        res_pipe = pipe.process_window(
            "H1", _make_michelsen_piping_audio(), 1700004200.0, 11.0, 30.0, base
        )
        assert res_pipe.quality.passed
        assert res_pipe.features.tooting_pulse_count == 2
        assert res_pipe.features.quacking_pulse_count == 4
        assert res_pipe.queen_tooting_prob >= 0.70
        assert res_pipe.queen_quacking_prob >= 0.70

    def test_circadian_ewma_three_window_persistence_and_propolis_rolloff(self) -> None:
        cfg = AcousticConfig()
        pipe = EdgeSoundPipelineV5(cfg)
        base = CircadianAcousticBaseline()

        for i in range(6):
            pipe.process_window(
                "H1", _make_healthy_hive_audio(seed=20 + i), 1700000000.0 + i * 600.0, 11.0, 31.0, base
            )

        t = _make_time_axis(4.0)
        robbing_audio = _make_healthy_hive_audio(duration_s=4.0) + 0.30 * np.sin(
            2.0 * math.pi * 1100.0 * t
        )
        r1 = pipe.process_window("H1", robbing_audio, 1700004000.0, 11.0, 31.0, base)
        r2 = pipe.process_window("H1", robbing_audio, 1700004120.0, 11.0, 31.0, base)
        r3 = pipe.process_window("H1", robbing_audio, 1700004240.0, 11.0, 31.0, base)

        assert r1.drift.recommended_duty_cycle_min == 2
        assert r1.drift.drift_confirmed is False
        assert r2.drift.drift_confirmed is False
        assert r3.drift.drift_confirmed is True
        assert r3.drift.robbing_z >= 2.5

        restored = CircadianAcousticBaseline.from_dict(base.to_dict())
        assert restored.consecutive_drift_windows == 3

        propolis = PropolisHealthMonitor(max_days=14, rolloff_threshold_db=12.0)
        flagged = False
        for day in range(14):
            flagged = propolis.update(day, -20.0 - 1.4 * day, colony_active=True)
        assert flagged is True
        assert propolis.update(15, -45.0, colony_active=False) is False


class TestPRD05MultimodalFusion:
    def test_meikle_weight_detrending_wcraw_wa_and_sudden_exodus(self) -> None:
        hours = np.arange(24 * 16, dtype=np.float64)
        weights = 25.0 - 0.040 * (hours / 24.0) + 0.20 * np.sin(2.0 * math.pi * hours / 24.0)
        subhourly = [(0.0, 24.4), (1200.0, 24.3), (2400.0, 23.0)]
        phen = compute_weight_phenology(weights, recent_subhourly_kg=subhourly)

        assert phen.available
        assert phen.wcraw_g_per_day == pytest.approx(-40.0, abs=2.5)
        assert phen.wa_amplitude_kg == pytest.approx(0.20, abs=0.02)
        assert phen.wa_r2 > 0.95
        assert phen.negative_wcraw_days >= 14
        assert phen.sudden_exodus_detected is True

    def test_apisense_thermal_ti_flat_ambient_guard_and_ferrari_drop(self) -> None:
        hours = np.arange(48, dtype=np.float64)
        ext = 26.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)
        int_healthy = 35.0 + 0.5 * np.sin(2.0 * math.pi * hours / 24.0)
        int_failing = 33.0 + 3.0 * np.sin(2.0 * math.pi * hours / 24.0)

        p_healthy = compute_thermal_phenology(int_healthy, ext)
        p_failing = compute_thermal_phenology(int_failing, ext)
        assert p_healthy.thermoregulation_index is not None and p_healthy.thermoregulation_index >= 0.85
        assert p_failing.thermoregulation_index is not None and p_failing.thermoregulation_index < 0.65
        assert p_healthy.brood_mass_proxy > p_failing.brood_mass_proxy

        flat_ext = np.full(48, 25.0)
        p_flat = compute_thermal_phenology(int_healthy, flat_ext)
        assert p_flat.thermoregulation_index is None

        sub_5min = [34.2, 34.8, 35.2, 34.5, 33.8, 33.1]
        p_swarm = compute_thermal_phenology(int_healthy, ext, recent_internal_5min_c=sub_5min)
        assert p_swarm.ferrari_swarm_signature is True
        assert p_swarm.ferrari_swarm_temp_drop_c == pytest.approx(2.1, abs=0.05)

    def test_dual_pathway_scutellata_absconding_dearth_vs_disturbance(self) -> None:
        engine = MultimodalFusionEngine()
        hours = np.arange(24 * 16, dtype=np.float64)

        w_dearth = compute_weight_phenology(
            24.0 - 0.045 * (hours / 24.0) + 0.12 * np.sin(2.0 * math.pi * hours / 24.0)
        )
        t_weak = compute_thermal_phenology(
            33.0 + 3.0 * np.sin(2.0 * math.pi * hours / 24.0),
            27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0),
        )
        state_a = HivePersistenceState(
            low_ti_hours=30.0, absconding_agitation_hours=50.0, last_eval_epoch_s=1700000000.0
        )
        dec_a = engine.evaluate(
            hive_id="KBZ-KTBH-10",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=True, quality_score=0.90, forager_flux_ratio=0.30),
            sound=SoundObservation(available=True, quality_score=0.88, absconding_agitation_prob=0.82),
            thermal=t_weak,
            weight=w_dearth,
            state=state_a,
        )
        assert dec_a.status == EventDecisionStatus.DEARTH_ABSCONDING_RISK

        w_nom, _ = _make_nominal_weight_and_thermal()
        t_hot = compute_thermal_phenology(
            np.full(48, 38.2),
            27.0 + 7.0 * np.sin(2.0 * math.pi * hours[:48] / 24.0),
        )
        dec_b = engine.evaluate(
            hive_id="KBZ-KTBH-11",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, robbing_agitation_600_2000hz_prob=0.85
            ),
            thermal=t_hot,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec_b.status == EventDecisionStatus.DISTURBANCE_URGENT
        assert dec_b.severity == AlertSeverity.URGENT_SMS

    def test_single_sensor_watch_list_suppression_and_nighttime_graceful_degradation(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()

        state_single = HivePersistenceState(
            queenless_roaring_hours=26.0, last_eval_epoch_s=1700000000.0
        )
        dec_watch = engine.evaluate(
            hive_id="KBZ-KTBH-12",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=True, quality_score=0.90, pollen_return_ratio=0.85),
            sound=SoundObservation(available=True, quality_score=0.90, queenless_roaring_prob=0.88),
            thermal=t_nom,
            weight=w_nom,
            state=state_single,
        )
        assert dec_watch.status == EventDecisionStatus.WATCH_LIST
        assert dec_watch.severity == AlertSeverity.WATCH_LIST
        assert dec_watch.corroborated is False

        hours = np.arange(48, dtype=np.float64)
        t_brood_break = compute_thermal_phenology(
            32.8 + 3.2 * np.sin(2.0 * math.pi * hours / 24.0),
            27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0),
        )
        state_night = HivePersistenceState(
            queenless_roaring_hours=28.0, low_ti_hours=50.0, last_eval_epoch_s=1700000000.0
        )
        dec_night = engine.evaluate(
            hive_id="KBZ-KTBH-12",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.92, queenless_roaring_prob=0.89, is_daytime=False
            ),
            thermal=t_brood_break,
            weight=w_nom,
            state=state_night,
        )
        assert dec_night.status == EventDecisionStatus.QUEENLESS_ALERT
        assert "vision" not in dec_night.active_modalities
        assert dec_night.corroborated is True

    def test_cross_modal_disagreement_routes_to_active_learning(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()

        dec = engine.evaluate(
            hive_id="KBZ-KTBH-19",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=True, quality_score=0.90, robbing_fighting_prob=0.90),
            sound=SoundObservation(
                available=True,
                quality_score=0.90,
                robbing_agitation_600_2000hz_prob=0.08,
                robbing_z_score=0.2,
                is_daytime=True,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec.status == EventDecisionStatus.ACTIVE_LEARNING_QUEUE
        assert dec.route_to_active_learning is True
        assert dec.disagreement_score >= 0.35

    def test_bayesian_fuser_ignores_low_quality_modality(self) -> None:
        fuser = BayesianLogOddsFuser(min_quality_threshold=0.35)
        res = fuser.fuse(
            prior=0.10,
            evidences=[
                ModalityEvidence("sound", 0.90, quality=0.95, weight=1.0),
                ModalityEvidence("vision", 0.02, quality=0.10, weight=1.0),
            ],
        )
        assert res.active_modalities == ("sound",)
        assert res.fused_prob > 0.85

    def test_bayesian_fuser_skips_non_finite_modality_and_prior(self) -> None:
        fuser = BayesianLogOddsFuser(min_quality_threshold=0.35)
        res = fuser.fuse(
            prior=0.10,
            evidences=[
                ModalityEvidence("sound", 0.88, quality=0.95, weight=1.0),
                ModalityEvidence("vision_nan", float("nan"), quality=0.95, weight=1.0),
                ModalityEvidence("thermal_inf", 0.80, quality=float("inf"), weight=1.0),
                ModalityEvidence("weight_nan", 0.70, quality=0.90, weight=float("nan")),
            ],
        )
        assert math.isfinite(res.fused_prob)
        assert res.active_modalities == ("sound",)
        assert res.fused_prob > 0.80

        res_bad_prior = fuser.fuse(
            prior=float("nan"),
            evidences=[ModalityEvidence("sound", 0.90, quality=0.90, weight=1.0)],
        )
        assert math.isfinite(res_bad_prior.fused_prob)
        assert res_bad_prior.fused_prob > 0.50

    def test_persistence_guards_out_of_order_timestamps_without_rewinding(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        state = HivePersistenceState(
            last_eval_epoch_s=1700005000.0,
            queenless_roaring_hours=12.0,
            consecutive_piping_windows=1,
        )
        engine.evaluate(
            hive_id="KBZ-OOO-01",
            timestamp_s=1700001000.0,  # out-of-order replay (4000s older)
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert state.last_eval_epoch_s == 1700005000.0
        assert state.queenless_roaring_hours == 12.0
        assert state.consecutive_piping_windows == 1

        # Non-finite timestamp must never poison last_eval_epoch_s
        engine.evaluate(
            hive_id="KBZ-OOO-01",
            timestamp_s=float("nan"),
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert state.last_eval_epoch_s == 1700005000.0
        assert state.queenless_roaring_hours == 12.0

    def test_cast_swarm_disagreement_routes_to_active_learning_queue(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1700003600.0

        # 1. Borderline single-window virgin-queen piping (no queen cells) -> cast_swarm AL queue
        dec_borderline = engine.evaluate(
            hive_id="KBZ-CAST-AL-00",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True,
                quality_score=0.90,
                queen_tooting_prob=0.72,
                queen_quacking_prob=0.05,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec_borderline.status == EventDecisionStatus.ACTIVE_LEARNING_QUEUE
        assert dec_borderline.route_to_active_learning is True
        assert dec_borderline.evidence["flagged_pathway"] == "cast_swarm"

        # 2. Disagreement between persisted queen cell (0.72) and quiet piping (0.01) -> cast_swarm AL queue
        state = HivePersistenceState(
            last_queen_cell_epoch_s=t0 - 3600.0,
            recent_queen_cell_count=1,
            recent_queen_cell_quality=0.90,
        )
        dec_disagree = engine.evaluate(
            hive_id="KBZ-CAST-AL-01",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True,
                quality_score=0.90,
                prime_swarm_500_600hz_prob=0.50,
                queen_tooting_prob=0.01,
                queen_quacking_prob=0.01,
            ),
            thermal=compute_thermal_phenology([], []),  # unavailable thermal isolates cast_swarm disagreement
            weight=w_nom,
            state=state,
        )
        assert dec_disagree.status == EventDecisionStatus.ACTIVE_LEARNING_QUEUE
        assert dec_disagree.route_to_active_learning is True
        assert dec_disagree.evidence["flagged_pathway"] == "cast_swarm"
        assert dec_disagree.disagreement_score >= 0.35


class TestEndToEndMultimodalIntegration:
    def test_e2e_varroa_burst_confirmation_and_clinical_disclosure(self) -> None:
        rng = np.random.default_rng(77)
        frames = [rng.integers(50, 180, size=(480, 640, 3), dtype=np.uint8) for _ in range(5)]
        for i, frm in enumerate(frames):
            y1 = 290 - i * 14
            frm[y1 : y1 + 48, 170 : 218, 0] = 250

        state_idx = {"frame": 0}

        def detector(_frm: np.ndarray) -> List[DetectionBox]:
            i = state_idx["frame"] % 5
            state_idx["frame"] += 1
            return [
                DetectionBox(60.0 + b * 110.0, 290.0 - i * 14.0, 108.0 + b * 110.0, 338.0 - i * 14.0, 0.92, 0, "bee_body")
                for b in range(5)
            ]

        def micro(crop: np.ndarray) -> MicroCropScore:
            has_mite = float(np.mean(crop[:, :, 0])) > 210.0
            return MicroCropScore(0.92 if has_mite else 0.03, 0.04, 0.02)

        runner = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None),
            entrance_detector=detector,
            micro_classifier=micro,
        )

        burst_res = None
        for b in range(3):
            burst_res = runner.run_entrance_burst(
                hive_id="KBZ-KTBH-042",
                frames_rgb=frames,
                timestamp_s=1700000000.0 + b * 600.0,
                local_hour=10.0,
                soc_temp_c=58.0,
                battery_pct=92.0,
            )
        assert burst_res is not None
        assert burst_res.varroa_confirmed_bursts == 3

        sound_pipe = EdgeSoundPipelineV5()
        sound_base = CircadianAcousticBaseline()
        sound_res = sound_pipe.process_window(
            "KBZ-KTBH-042", _make_healthy_hive_audio(), 1700001200.0, 10.0, 29.0, sound_base
        )

        w_nom, t_nom = _make_nominal_weight_and_thermal()
        fusion = MultimodalFusionEngine()
        decision = fusion.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=1700001200.0,
            vision=VisionObservation(**burst_res.to_fusion_observation_kwargs()),
            sound=SoundObservation(**sound_res.to_fusion_observation_kwargs(is_daytime=True)),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )

        assert decision.status == EventDecisionStatus.VARROA_ACTION
        assert decision.clinical_disclosure == CLINICAL_DISCLOSURE
        assert decision.evidence["confirmed_bursts"] == 3

    def test_e2e_ferrari_thermo_acoustic_prime_swarm_alert(self) -> None:
        sound_pipe = EdgeSoundPipelineV5()
        sound_base = CircadianAcousticBaseline()
        for i in range(5):
            sound_pipe.process_window(
                "KBZ-LG-008", _make_healthy_hive_audio(seed=50 + i), 1700000000.0 + i * 600.0, 12.0, 31.0, sound_base
            )

        swarm_sound = sound_pipe.process_window(
            "KBZ-LG-008", _make_ferrari_swarm_audio(), 1700003600.0, 12.0, 31.0, sound_base
        )
        w_nom, _ = _make_nominal_weight_and_thermal()
        hours = np.arange(48, dtype=np.float64)
        swarm_thermal = compute_thermal_phenology(
            35.0 + 0.5 * np.sin(2.0 * math.pi * hours / 24.0),
            27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0),
            recent_internal_5min_c=[34.3, 34.9, 35.2, 34.4, 33.6, 33.0],
        )

        fusion = MultimodalFusionEngine()
        decision = fusion.evaluate(
            hive_id="KBZ-LG-008",
            timestamp_s=1700003600.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(**swarm_sound.to_fusion_observation_kwargs(is_daytime=True)),
            thermal=swarm_thermal,
            weight=w_nom,
            state=HivePersistenceState(),
        )

        assert decision.status == EventDecisionStatus.SWARM_URGENT
        assert decision.severity == AlertSeverity.URGENT_SMS
        assert decision.corroborated is True

    def test_prd05_v31_seven_day_queen_suppression_and_queen_cell_swarm_weighting(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1700000000.0

        # 1. Confirm queen visually -> sets 7-day suppression anchor
        state = HivePersistenceState(queenless_roaring_hours=26.0, last_eval_epoch_s=t0 - 3600.0)
        dec_confirm = engine.evaluate(
            hive_id="KBZ-Q-01",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                queen_status="queen_confirmed_visual",
                queen_confirmed_prob=0.91,
            ),
            sound=SoundObservation(available=True, quality_score=0.90, queenless_roaring_prob=0.88),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert dec_confirm.status == EventDecisionStatus.HEALTHY
        assert dec_confirm.route_to_active_learning is True
        assert dec_confirm.evidence["queenless_suppressed_by_visual_queen"] is True

        # 2. Queen cells (>=2) persist across 5-day window and corroborate 500-600 Hz surge
        state_swarm = HivePersistenceState()
        dec_cells = engine.evaluate(
            hive_id="KBZ-Q-02",
            timestamp_s=t0,
            vision=VisionObservation(available=True, quality_score=0.90, queen_cell_count=3),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state_swarm,
        )
        assert dec_cells.status == EventDecisionStatus.WATCH_LIST
        assert dec_cells.evidence["active_queen_cells"] == 3

        # 2 days later with camera off, persisted queen cells lift 0.80 surge into
        # calibrated [0.55, 0.85) watch band and corroborate 0.86 surge into SWARM_URGENT
        dec_watch = engine.evaluate(
            hive_id="KBZ-Q-02",
            timestamp_s=t0 + 2.0 * 86400.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.92, prime_swarm_500_600hz_prob=0.80),
            thermal=t_nom,
            weight=w_nom,
            state=state_swarm,
        )
        assert dec_watch.status == EventDecisionStatus.WATCH_LIST
        assert 0.55 <= dec_watch.fused_probability < 0.85
        assert dec_watch.evidence["active_queen_cells"] == 3

        dec_swarm = engine.evaluate(
            hive_id="KBZ-Q-02",
            timestamp_s=t0 + 2.0 * 86400.0 + 600.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.92, prime_swarm_500_600hz_prob=0.86),
            thermal=t_nom,
            weight=w_nom,
            state=state_swarm,
        )
        assert dec_swarm.status == EventDecisionStatus.SWARM_URGENT
        assert dec_swarm.corroborated is True
        assert dec_swarm.fused_probability >= 0.85
        assert dec_swarm.evidence["active_queen_cells"] == 3
