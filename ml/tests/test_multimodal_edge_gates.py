"""
Automated Scientific & Multimodal Regression Test Suite (BeeVision v3.0 + Edge Sound v5.0)
==========================================================================================
Verifies all 6 architectural upgrades closing the v2.1 gaps:
  1. SAHI 640x640 tiling (20% overlap) preserving native pixel resolution for 1.5 mm Varroa.
  2. Multi-label independent sigmoid evaluation (co-infections) + K-of-N temporal voting.
  3. Resolution-normalized Tenengrad Optical Gate (glare/shadow clipping + OOD rejection).
  4. Dryland SoC thermal duty-cycling guardrails (75C throttle / 82C pause).
  5. Edge Sound v5.0 PCEN 64-mel, Dual-STFT, Wind/Rain/Cicada rejection, and Circadian EWMA drift.
  6. Cross-Modal Fusion Engine (all 6 alert states + disagreement alarm suppression).
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml" / "beehealth_ai"))
sys.path.insert(0, str(REPO_ROOT / "ml" / "beesound_ai"))
sys.path.insert(0, str(REPO_ROOT / "ml"))

from beehealth.framesense import (  # noqa: E402
    BeeCensusBox,
    QueenCellDetection,
    aggregate_framesense_inspection,
    analyze_frame_sense,
    normalize_area_percentages,
)
from beehealth.iot_edge_runner import (  # noqa: E402
    SEG_CAPPED_BROOD,
    SEG_EMPTY_BROOD_CELL,
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
    MicroCropScore,
    ThermalMode,
    ThermalPowerGovernor,
    analyze_queen_presence,
    compute_bee_count_report,
    evaluate_k_of_n_consensus,
    evaluate_thermal_duty_policy,
    generate_sahi_tiles,
)
from beehealth.metrics import evaluate_multilabel_metrics  # noqa: E402
from beehealth.optical_gate import evaluate_optical_gate  # noqa: E402
from beehealth.kenya_dataset_prep import curate_kenyan_dataset  # noqa: E402
from fusion.shadow_pilot_evaluator import (  # noqa: E402
    ShadowPilotEvent,
    evaluate_shadow_pilot,
)
from beesound.pipeline_v5 import (  # noqa: E402
    AcousticConfig,
    CircadianAcousticBaseline,
    EdgeSoundPipelineV5,
    PropolisHealthMonitor,
    VadState,
)
from fusion.apiculture_science import (  # noqa: E402
    compute_brood_thermoregulation_energetics,
    evaluate_foraging_energetics,
    evaluate_honey_fermentation_risk,
    project_varroa_dwv_epidemiology,
    simulate_khoury_colony_dynamics,
)
from fusion.hive_air_phenology import (  # noqa: E402
    AirTrajectoryState,
    compute_hive_air_phenology,
)
from beehealth.scientific_stats import (  # noqa: E402
    SplitConformalClassifier,
    bootstrap_confidence_interval,
    brier_murphy_decomposition,
    cluster_bootstrap_ci,
    compute_calibration_diagnostics,
    delong_roc_auc_test,
    detect_covariate_drift,
    evaluate_promotion_gate,
    mcnemar_paired_test,
)
from fusion.multimodal_fusion import (  # noqa: E402
    AlertSeverity,
    BayesianLogOddsFuser,
    CLINICAL_DISCLOSURE,
    EventDecisionStatus,
    HivePersistenceState,
    ModalityEvidence,
    MultimodalFusionEngine,
    QUEEN_CELL_SWARM_WINDOW_S,
    QUEEN_CONFIRMED_SUPPRESSION_S,
    SECONDS_PER_DAY,
    SoundObservation,
    ThermalPhenology,
    VisionObservation,
    WeightPhenology,
    compute_thermal_phenology,
    compute_weight_phenology,
)
from fusion.thermal_phenology import (  # noqa: E402
    analyze_thermal_phenology,
    estimate_log_brood_mass,
)
from fusion.weight_phenology import (  # noqa: E402
    analyze_weight_phenology,
    detect_sudden_biomass_loss,
)


def test_optical_gate_tenengrad_glare_and_ood() -> None:
    # 1. Glare-saturated comb (>248) -> Rejected
    glare_img = Image.new("RGB", (600, 400), color=(252, 252, 252))
    res_glare = evaluate_optical_gate(glare_img)
    assert res_glare.tier == "Rejected"
    assert res_glare.allow_automated_alert is False
    assert res_glare.glare_pct > 90.0

    # 2. High-contrast sharp 8x8 cell checkerboard (simulating crisp comb cells) -> Optimal
    yy, xx = np.indices((512, 512))
    cell_mask = (((yy // 8) + (xx // 8)) % 2) == 0
    arr = np.where(cell_mask[:, :, None], np.uint8(205), np.uint8(45))
    arr = np.repeat(arr, 3, axis=2)
    sharp_img = Image.fromarray(arr, mode="RGB")
    res_sharp = evaluate_optical_gate(sharp_img, ood_bee_comb_score=0.90)
    assert res_sharp.tier == "Optimal"
    assert res_sharp.allow_automated_alert is True

    # 3. Sharp image but OOD (grass/gloves, ood < 0.65) -> Rejected
    res_ood = evaluate_optical_gate(sharp_img, ood_bee_comb_score=0.30)
    assert res_ood.tier == "Rejected"
    assert res_ood.allow_automated_alert is False

    # 4. PRD-01: Partial shade across 64x64 tiles + multi-spectral channel metadata
    half_shade = np.repeat(np.where(xx[:, :, None] < 256, np.uint8(220), np.uint8(40)), 3, axis=2)
    half_shade[::8, ::8] = 130  # add edge texture
    res_shade = evaluate_optical_gate(
        Image.fromarray(half_shade, mode="RGB"),
        ood_bee_comb_score=0.85,
        capture_channel="nir_780_850nm",
        shutter_us=800,
    )
    assert res_shade.partial_shade_detected is True
    assert res_shade.capture_channel == "nir_780_850nm"
    assert res_shade.tier in ("Fair", "Rejected")


def test_sahi_tiling_k_of_n_and_thermal_policy() -> None:
    img = Image.new("RGB", (1400, 1000), color=(140, 110, 70))
    tiles = generate_sahi_tiles(img, tile_size=640, overlap_ratio=0.20)
    assert len(tiles) >= 6
    assert all(t["tile"].size[0] <= 640 and t["tile"].size[1] <= 640 for t in tiles)

    # K-of-N temporal consensus (3 of 5)
    c_pass = evaluate_k_of_n_consensus([0.40, 0.88, 0.91, 0.72, 0.89], threshold=0.85, k=3, n=5)
    assert c_pass["confirmed"] is True
    assert c_pass["hits"] == 3

    c_fail = evaluate_k_of_n_consensus([0.40, 0.88, 0.42, 0.72, 0.89], threshold=0.85, k=3, n=5)
    assert c_fail["confirmed"] is False

    # Dryland thermal guardrails
    assert evaluate_thermal_duty_policy(65.0)["target_fps"] == 10
    assert evaluate_thermal_duty_policy(77.0)["target_fps"] == 2
    assert evaluate_thermal_duty_policy(83.0)["vision_enabled"] is False
    assert evaluate_thermal_duty_policy(73.0, was_paused=True)["vision_enabled"] is False
    assert evaluate_thermal_duty_policy(69.0, was_paused=True)["vision_enabled"] is True


def test_multilabel_coinfection_metrics() -> None:
    labels = ["varroa_visible", "dwv_visible", "small_hive_beetle"]
    y_true = np.array([[1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0]], dtype=np.int64)
    probs = np.array([[0.92, 0.88, 0.05], [0.08, 0.04, 0.91], [0.89, 0.12, 0.87], [0.05, 0.05, 0.05]])
    res = evaluate_multilabel_metrics(y_true, probs, labels)
    assert res["macro_f1"] == 1.0
    assert res["min_label_f1"] == 1.0


def test_edge_sound_v5_pcen_noise_rejection_and_circadian_baseline() -> None:
    cfg = AcousticConfig()
    sr = cfg.sample_rate
    t = np.linspace(0.0, 2.0, sr * 2, endpoint=False)
    pipe = EdgeSoundPipelineV5(config=cfg)
    baseline = CircadianAcousticBaseline()
    propolis = PropolisHealthMonitor()

    # 1. Clean harmonic bee buzz (220 Hz + 440 Hz overtone) -> PASSES quality gate & COLONY_ACTIVE
    bee_sig = (0.35 * np.sin(2 * np.pi * 220.0 * t) + 0.15 * np.sin(2 * np.pi * 440.0 * t)).astype(np.float32)
    res_bee = pipe.process_window(
        hive_id="KBZ-001",
        waveform=bee_sig,
        timestamp_s=1700000000.0,
        local_hour=10.0,
        ambient_temp_c=26.0,
        baseline=baseline,
        propolis_monitor=propolis,
    )
    assert res_bee.quality.passed is True
    assert res_bee.quality.vad_state == VadState.COLONY_ACTIVE
    assert res_bee.features.band_100_250_db > res_bee.features.band_600_2000_db

    # 2. Broadband white noise (wind / iron-roof rain) -> REJECTED by quality gate
    rng = np.random.default_rng(42)
    wind_sig = rng.normal(0.0, 0.25, size=len(t)).astype(np.float32)
    res_wind = pipe.process_window("KBZ-001", wind_sig, 1700000600.0, 10.0, 26.0, baseline)
    assert res_wind.quality.passed is False

    # 3. High-frequency cicada-only tone (5200 Hz, no bee harmonics) -> REJECTED
    cicada_sig = (0.4 * np.sin(2 * np.pi * 5200.0 * t)).astype(np.float32)
    res_cicada = pipe.process_window("KBZ-001", cicada_sig, 1700001200.0, 10.0, 26.0, baseline)
    assert res_cicada.quality.passed is False


def test_weight_phenology_wcraw_amplitude_and_biomass_loss() -> None:
    # 16 days (384 hours) of dearth (-60 g/day) + 0.25 kg diurnal foraging sine wave
    hours = np.arange(384, dtype=np.float64)
    weights = 28.0 - (0.060 / 24.0) * hours + 0.25 * np.sin(2.0 * np.pi * hours / 24.0)
    summary = analyze_weight_phenology(weights)
    assert summary.wcraw_g_per_day < -40.0
    assert summary.negative_wcraw_days >= 14
    assert summary.sustained_dearth_14d is True
    assert 0.20 <= summary.detrended_amplitude_kg <= 0.30
    assert summary.sine_fit_r2 > 0.90
    assert summary.sudden_biomass_loss is False

    # Sudden swarm/absconding biomass loss (-1.4 kg in 1h) vs normal midday egress (-0.25 kg)
    swarm_loss = detect_sudden_biomass_loss([26.5, 26.4, 25.0])
    assert swarm_loss["sudden_biomass_loss"] is True
    assert swarm_loss["biomass_event_type"] == "swarm_or_absconding_departure"

    normal_egress = detect_sudden_biomass_loss([26.5, 26.25])
    assert normal_egress["sudden_biomass_loss"] is False
    assert normal_egress["biomass_event_type"] == "normal_midday_forager_egress"


def test_thermal_phenology_ti_brood_mass_and_swarm_drop() -> None:
    hours = np.arange(72, dtype=np.float64)
    ext_temp = 26.0 + 8.0 * np.sin(2.0 * np.pi * hours / 24.0)  # 16 C peak-to-peak

    # 1. Active capped brood: tightly regulated (T_a ~ 1.0 C -> TI ~ 0.94 >= 0.85)
    int_healthy = 35.0 + 0.5 * np.sin(2.0 * np.pi * hours / 24.0)
    healthy = analyze_thermal_phenology(int_healthy, ext_temp)
    assert healthy.thermoregulation_index >= 0.85
    assert healthy.active_capped_brood is True
    assert healthy.brood_break_48h is False
    assert abs(healthy.estimated_log_brood_mass - estimate_log_brood_mass(healthy.t_a_internal_c)) < 1e-4

    # 2. Brood break over 72h: T_a ~ 8.0 C -> TI = 0.50 < 0.65 for >= 48h
    int_break = 31.0 + 4.0 * np.sin(2.0 * np.pi * hours / 24.0)
    brood_break = analyze_thermal_phenology(int_break, ext_temp)
    assert brood_break.thermoregulation_index < 0.65
    assert brood_break.brood_break_48h is True

    # 3. Ferrari et al. (2008) pre-swarm rise (>= 35 C) then ventilation drop (>= 1.5 C)
    swarm_series = [33.5, 34.2, 35.4, 34.6, 33.6]
    swarm_th = analyze_thermal_phenology(swarm_series)
    assert swarm_th.swarm_thermal_signature is True
    assert swarm_th.swarm_temp_drop_from_peak_c >= 1.5

    # 4. Lethal heat-stress ceiling (>= 37.5 C)
    heat_th = analyze_thermal_phenology([35.5, 36.8, 38.2])
    assert heat_th.heat_stress_ceiling_exceeded is True


def test_prd05_bayesian_fusion_and_end_to_end_iot_runner_wiring() -> None:
    # 1. Calibrated BayesianLogOddsFuser: multi-sensor boosts confidence; missing/offline ignored
    fuser = BayesianLogOddsFuser()
    res_multi = fuser.fuse(
        prior=0.05,
        evidences=[
            ModalityEvidence("audio", 0.90, quality=1.0, weight=1.0),
            ModalityEvidence("thermal", 0.90, quality=0.95, weight=1.0),
            ModalityEvidence("vision", 0.0, quality=0.0, weight=1.0),
        ],
    )
    assert res_multi.fused_prob > 0.95
    assert res_multi.active_modalities == ("audio", "thermal")

    # 2. End-to-end MultimodalFusionEngine: Prime Swarm Imminent & Departed
    engine = MultimodalFusionEngine(fuser)
    state = HivePersistenceState()
    nominal_thermal = ThermalPhenology(
        available=True,
        quality_score=1.0,
        current_brood_temp_c=33.4,
        mean_brood_temp_24h_c=34.8,
        ta_internal_c=1.2,
        ta_external_c=14.0,
        thermoregulation_index=0.91,
        brood_mass_proxy=60.0,
        ferrari_swarm_temp_drop_c=1.8,
        ferrari_swarm_signature=True,
        heat_stress_active=False,
    )
    nominal_weight = WeightPhenology(
        available=True,
        quality_score=1.0,
        current_weight_kg=28.0,
        running_avg_25h_kg=28.0,
        wcraw_g_per_day=20.0,
        wcraw_kg_per_week=0.14,
        negative_wcraw_days=0,
        wa_amplitude_kg=0.25,
        wa_r2=0.92,
        delta_60m_kg=-0.05,
        sudden_exodus_detected=False,
        robbing_weight_rate_g_per_hr=0.0,
    )
    exodus_weight = WeightPhenology(
        available=True,
        quality_score=1.0,
        current_weight_kg=26.7,
        running_avg_25h_kg=28.0,
        wcraw_g_per_day=0.0,
        wcraw_kg_per_week=0.0,
        negative_wcraw_days=0,
        wa_amplitude_kg=0.25,
        wa_r2=0.92,
        delta_60m_kg=-1.3,
        sudden_exodus_detected=True,
        robbing_weight_rate_g_per_hr=-1300.0,
    )
    offline_thermal = ThermalPhenology(
        available=False,
        quality_score=0.0,
        current_brood_temp_c=0.0,
        mean_brood_temp_24h_c=0.0,
        ta_internal_c=0.0,
        ta_external_c=0.0,
        thermoregulation_index=None,
        brood_mass_proxy=0.0,
        ferrari_swarm_temp_drop_c=0.0,
        ferrari_swarm_signature=False,
        heat_stress_active=False,
    )
    offline_weight = WeightPhenology(
        available=False,
        quality_score=0.0,
        current_weight_kg=0.0,
        running_avg_25h_kg=0.0,
        wcraw_g_per_day=0.0,
        wcraw_kg_per_week=0.0,
        negative_wcraw_days=0,
        wa_amplitude_kg=0.0,
        wa_r2=0.0,
        delta_60m_kg=0.0,
        sudden_exodus_detected=False,
        robbing_weight_rate_g_per_hr=0.0,
    )

    decision_swarm = engine.evaluate(
        hive_id="KBZ-042",
        timestamp_s=1700000000.0,
        vision=VisionObservation(available=False),
        sound=SoundObservation(available=True, prime_swarm_500_600hz_prob=0.92),
        thermal=nominal_thermal,
        weight=nominal_weight,
        state=state,
    )
    assert decision_swarm.status == EventDecisionStatus.SWARM_URGENT
    assert decision_swarm.corroborated is True

    decision_departed = engine.evaluate(
        hive_id="KBZ-042",
        timestamp_s=1700000600.0,
        vision=VisionObservation(available=False),
        sound=SoundObservation(available=True, prime_swarm_500_600hz_prob=0.92),
        thermal=nominal_thermal,
        weight=exodus_weight,
        state=state,
    )
    assert decision_departed.status == EventDecisionStatus.SWARM_DEPARTED

    # 3. Graceful Degradation: single-sensor queenless audio with offline vision & thermal -> no SMS
    ql_state = HivePersistenceState(queenless_roaring_hours=26.0, last_eval_epoch_s=1699996400.0)
    decision_watch = engine.evaluate(
        hive_id="KBZ-042",
        timestamp_s=1700000000.0,
        vision=VisionObservation(available=False),
        sound=SoundObservation(available=True, queenless_roaring_prob=0.90),
        thermal=offline_thermal,
        weight=offline_weight,
        state=ql_state,
    )
    assert decision_watch.corroborated is False
    assert decision_watch.status == EventDecisionStatus.WATCH_LIST


def test_prd02_prd03_iot_edge_runner_governor_entrance_ile_and_comb_sahi() -> None:
    cfg = EdgeRunnerConfig(active_learning_log_path=None)

    # 1. 3-Stage Dryland Thermal & Solar Battery Governor with Hysteresis + Night Sleep
    gov = ThermalPowerGovernor(cfg)
    assert gov.evaluate(local_hour=22.0, soc_temp_c=55.0, battery_pct=90.0).mode == ThermalMode.NIGHT_SLEEP
    assert gov.evaluate(local_hour=10.0, soc_temp_c=64.0, battery_pct=85.0).mode == ThermalMode.NOMINAL
    thr = gov.evaluate(local_hour=13.0, soc_temp_c=76.0, battery_pct=80.0)
    assert thr.mode == ThermalMode.THROTTLED and thr.target_fps == 2.0 and thr.allow_sahi is False
    assert gov.evaluate(local_hour=14.0, soc_temp_c=82.0, battery_pct=75.0).mode == ThermalMode.SUSPENDED
    # Hysteresis: stays suspended at 71C (>68C), recovers at 66C (<=68C)
    assert gov.evaluate(local_hour=14.2, soc_temp_c=71.0, battery_pct=75.0).mode == ThermalMode.SUSPENDED
    assert gov.evaluate(local_hour=15.0, soc_temp_c=66.0, battery_pct=75.0).mode == ThermalMode.NOMINAL

    # 2. Mode A Entrance Burst (ByteTrack-lite ILE + pollen return + fusion kwargs)
    rng = np.random.default_rng(11)
    burst_frames = [rng.integers(40, 210, size=(480, 640, 3), dtype=np.uint8) for _ in range(6)]
    for idx, frm in enumerate(burst_frames):
        y1 = int(290 - idx * 16)
        frm[y1 : y1 + 48, 165 : 165 + 48, 0] = 250  # distinct red marker on bee 1

    frame_counter = {"i": 0}

    def mock_detector(_frame: np.ndarray) -> list[DetectionBox]:
        i = frame_counter["i"]
        frame_counter["i"] += 1
        dets: list[DetectionBox] = []
        for b_idx in range(5):
            x1 = 60.0 + b_idx * 105.0
            y1 = 290.0 - i * 16.0
            dets.append(DetectionBox(x1, y1, x1 + 48.0, y1 + 48.0, 0.91, 0, "bee_body"))
            if b_idx == 0:
                dets.append(DetectionBox(x1 + 10, y1 + 15, x1 + 26, y1 + 31, 0.85, 1, "corbicular_pollen"))
        return dets

    def mock_micro(crop_rgb: np.ndarray) -> MicroCropScore:
        is_varroa = float(np.mean(crop_rgb[:, :, 0])) > 185.0
        return MicroCropScore(phoretic_varroa=0.92 if is_varroa else 0.04, deformed_wing=0.05, chalkbrood_debris=0.02)

    def mock_segmenter(_img: np.ndarray) -> np.ndarray:
        mask = np.full((100, 100), SEG_CAPPED_BROOD, dtype=np.uint8)
        mask[:32, :] = SEG_EMPTY_BROOD_CELL  # 68% solidity -> colony_comb_stress_advisory
        return mask

    runner = IoTEdgeRunner(
        cfg=cfg,
        entrance_detector=mock_detector,
        micro_classifier=mock_micro,
        brood_segmenter=mock_segmenter,
    )
    burst = runner.run_entrance_burst(
        hive_id="KBZ-KTBH-042",
        frames_rgb=burst_frames,
        timestamp_s=1700001000.0,
        local_hour=10.0,
        soc_temp_c=60.0,
        battery_pct=90.0,
        baseline_flux_per_min=50.0,
    )
    assert burst.tracked_unique_bees == 5
    assert burst.positive_varroa_bees == 1
    assert abs(burst.mites_per_100_bees_ile - 20.0) < 1e-3
    assert burst.entries_per_min > 0.0
    assert burst.pollen_return_ratio is not None and abs(burst.pollen_return_ratio - 0.2) < 1e-3
    fusion_kwargs = burst.to_fusion_observation_kwargs(brood_solidity_pct=68.0)
    assert fusion_kwargs["available"] is True
    assert fusion_kwargs["mites_per_100_bees_ile"] == burst.mites_per_100_bees_ile
    # Verify direct VisionObservation hand-off into PRD-05 MultimodalFusionEngine
    vis_obs = VisionObservation(**fusion_kwargs)
    assert vis_obs.available is True
    assert vis_obs.mites_per_100_bees_ile == burst.mites_per_100_bees_ile

    # 3. Mode B SAHI Comb Inspection + Brood Solidity Report
    comb_img = rng.integers(30, 220, size=(1200, 1600, 3), dtype=np.uint8)
    comb = runner.run_comb_inspection(
        hive_id="KBZ-KTBH-042",
        comb_rgb=comb_img,
        timestamp_s=1700001600.0,
        soc_temp_c=62.0,
        battery_pct=88.0,
    )
    assert comb.tile_count >= 6
    assert comb.brood_report is not None
    assert abs(comb.brood_report.brood_solidity_pct - 68.0) < 1e-3
    assert comb.brood_report.status == "colony_comb_stress_advisory"


def test_framesense_four_layer_comb_cells_queen_bees_and_aggregation() -> None:
    # 1. Flat blue sky / non-comb photo -> rejected by Layer 1 Comb Gate
    sky_img = np.full((300, 400, 3), [80, 150, 230], dtype=np.uint8)
    res_sky = analyze_frame_sense(sky_img)
    assert res_sky.comb_found is False
    assert res_sky.unread_pct == 100.0
    assert res_sky.reshoot_recommended is True

    # 2. Synthetic textured golden-amber beeswax comb -> comb found, cells classified, sums to 100%
    rng = np.random.default_rng(7)
    comb_img = np.zeros((320, 480, 3), dtype=np.uint8)
    comb_img[:, :, 0] = rng.integers(175, 225, size=(320, 480), dtype=np.uint8)
    comb_img[:, :, 1] = rng.integers(120, 165, size=(320, 480), dtype=np.uint8)
    comb_img[:, :, 2] = rng.integers(35, 70, size=(320, 480), dtype=np.uint8)
    # Add hexagonal cell-like dark centers
    comb_img[::10, ::10] = [40, 30, 15]

    bees = [
        BeeCensusBox(0.15, 0.15, 0.25, 0.25, "worker", 0.91),
        BeeCensusBox(0.30, 0.20, 0.40, 0.30, "drone", 0.85),
    ]
    q_cells = [QueenCellDetection(0.50, 0.70, 0.58, 0.84, "queen_cell", 0.89)]

    res_comb = analyze_frame_sense(comb_img, bee_boxes=bees, queen_cells=q_cells)
    assert res_comb.comb_found is True
    assert res_comb.total_cells_detected > 50
    assert abs(sum(res_comb.area_percentages.values()) - 100.0) <= 0.2
    assert res_comb.queen_cell_count == 1
    assert res_comb.indicators["queen_cells_present"] is True
    assert res_comb.workers_count == 1 and res_comb.drones_count == 1

    # 3. Exact 100% area normalization check
    pcts = normalize_area_percentages({"capped_worker_brood": 60, "capped_honey": 40}, unread_fraction=0.25)
    assert abs(sum(pcts.values()) - 100.0) < 1e-6
    assert pcts["unread"] == 25.0

    # 4. Multi-frame surface-area-weighted inspection aggregation (Quick / Complete)
    agg = aggregate_framesense_inspection([res_comb, res_comb], inspection_mode="quick")
    assert agg["valid_photos"] == 2
    assert agg["total_bees_counted"] == 4
    assert abs(sum(agg["area_percentages"].values()) - 100.0) <= 0.2


def test_queen_spotter_asymmetric_evidence_and_liebefeld_bee_census() -> None:
    # 1. Queen spotted with nearby worker retinue + elongated body + queen cell
    dets_with_queen = [
        DetectionBox(200, 200, 290, 240, 0.91, 1, "queen_bee"),  # aspect 2.25
        DetectionBox(170, 180, 210, 215, 0.88, 0, "bee_body"),   # retinue 1
        DetectionBox(260, 185, 300, 220, 0.86, 0, "bee_body"),   # retinue 2
        DetectionBox(220, 245, 260, 280, 0.89, 0, "bee_body"),   # retinue 3
        DetectionBox(500, 500, 540, 540, 0.85, 2, "drone_bee"),
        DetectionBox(100, 400, 145, 470, 0.77, 3, "queen_cell"),
    ]
    q_rep = analyze_queen_presence(dets_with_queen)
    assert q_rep.queen_detected is True
    assert q_rep.status == "queen_confirmed_visual"
    assert q_rep.best_candidate is not None
    assert q_rep.best_candidate.retinue_worker_count == 3
    assert q_rep.queen_cell_count == 1

    # 2. Absent queen on a single frame NEVER flags queenlessness
    q_absent = analyze_queen_presence([DetectionBox(10, 10, 50, 50, 0.90, 0, "bee_body")])
    assert q_absent.queen_detected is False
    assert q_absent.status == "not_visible_in_frame"
    assert "normal" in q_absent.advisory_message.lower()

    # 3. COLOSS Liebefeld Bee Census: sparse vs crowded_occluded + Varroa/100 bees
    sparse_bc = compute_bee_count_report(dets_with_queen, (800, 1000), hive_type="ktbh")
    assert sparse_bc.total_visible_bees == 5
    assert sparse_bc.worker_count == 3
    assert sparse_bc.drone_count == 1
    assert sparse_bc.queen_count == 1
    assert sparse_bc.crowding_level == "sparse"
    assert sparse_bc.varroa_per_100_visible_bees is None  # <20 bees

    # Build a dense 60%-covered Langstroth frame (>=20 bees)
    crowded_dets = [
        DetectionBox(x * 80.0, y * 80.0, x * 80.0 + 78.0, y * 80.0 + 78.0, 0.88, 0, "bee_body")
        for x in range(10)
        for y in range(6)
    ]
    crowded_bc = compute_bee_count_report(
        crowded_dets, (800, 1000), hive_type="langstroth", confirmed_varroa_mites=2
    )
    assert crowded_bc.total_visible_bees == 60
    assert crowded_bc.crowding_level == "crowded_occluded"
    assert crowded_bc.comb_coverage_pct >= 45.0
    assert crowded_bc.liebefeld_estimated_max > crowded_bc.total_visible_bees
    assert crowded_bc.varroa_per_100_visible_bees == round(200.0 / 60.0, 2)


def test_kenya_dataset_prep_sms_loop_and_shadow_pilot_sla(tmp_path: Path) -> None:
    import asyncio

    sys.path.insert(0, str(REPO_ROOT))
    from api._sms_alerts import (
        dispatch_africastalking_sms,
        format_bilingual_alert_sms,
        normalize_kenya_phone,
        parse_farmer_sms_reply,
    )

    # 1. Kenyan dataset curation CLI (#1): accepts sharp comb, quarantines blown-out glare
    src = tmp_path / "raw_kenya"
    (src / "healthy").mkdir(parents=True)
    (src / "varroa").mkdir(parents=True)

    yy, xx = np.indices((256, 256))
    cell_mask = (((yy // 8) + (xx // 8)) % 2) == 0
    sharp_arr = np.repeat(np.where(cell_mask[:, :, None], np.uint8(200), np.uint8(50)), 3, axis=2)
    Image.fromarray(sharp_arr, mode="RGB").save(src / "healthy" / "kib001_01.jpg")
    Image.new("RGB", (256, 256), color=(254, 254, 254)).save(src / "varroa" / "kib002_glare.jpg")

    audit = curate_kenyan_dataset(src, tmp_path / "curated", n_folds=5)
    assert audit["accepted_count"] == 1
    assert audit["quarantined_count"] == 1
    assert (tmp_path / "curated" / "bee_data.csv").exists()
    assert (tmp_path / "curated" / "yolo_classes.txt").exists()

    # 2. Africa's Talking EN/SW SMS Alert & 1-Reply Ground-Truth Loop (#3)
    assert normalize_kenya_phone("0712 345 678") == "+254712345678"
    assert parse_farmer_sms_reply("1") == "confirmed"
    assert parse_farmer_sms_reply("Kweli") == "confirmed"
    assert parse_farmer_sms_reply("2") == "false_alarm"
    assert parse_farmer_sms_reply("Sio kweli") == "false_alarm"
    assert "Jibu 1=Kweli" in format_bilingual_alert_sms("KIB-014", "robbing_critical", locale="sw")

    res_sup, code_sup = asyncio.run(
        dispatch_africastalking_sms(
            hive_id="KIB-014",
            phone_raw="0712345678",
            event_status="queenless_alert",
            corroborated=False,
        )
    )
    assert code_sup == 200 and res_sup["suppressed"] is True

    res_dry, code_dry = asyncio.run(
        dispatch_africastalking_sms(
            hive_id="KIB-099",
            phone_raw="0712345678",
            event_status="robbing_critical",
            corroborated=True,
            locale="sw",
        )
    )
    assert code_dry == 200 and res_dry["dry_run"] is True and res_dry["phone"] == "+254712345678"

    # 3. 30-Day Makueni Shadow Pilot SLA Evaluator (#5): <= 0.5 false SMS/hive/month & ECE <= 0.05
    pilot_events = [
        ShadowPilotEvent("KIB-01", "robbing_critical", 0.95, True, True),
        ShadowPilotEvent("KIB-02", "swarm_urgent", 0.96, True, True),
        ShadowPilotEvent("KIB-03", "varroa_action", 0.94, True, True),
        ShadowPilotEvent("KIB-04", "queenless_alert", 0.95, True, True),
        ShadowPilotEvent("KIB-05", "healthy", 0.03, False, False),
        ShadowPilotEvent("KIB-06", "healthy", 0.02, False, False),
        ShadowPilotEvent("KIB-07", "healthy", 0.04, False, False),
        ShadowPilotEvent("KIB-08", "healthy", 0.02, False, False),
        ShadowPilotEvent("KIB-09", "healthy", 0.03, False, False),
        ShadowPilotEvent("KIB-10", "healthy", 0.01, False, False),
    ]
    sla = evaluate_shadow_pilot(pilot_events, num_hives=20, duration_days=30.0)
    assert sla["false_sms_per_hive_per_month"] <= 0.5
    assert sla["ece_10bin"] <= 0.05
    assert sla["precision"] == 1.0
    assert sla["release_ready"] is True


def _make_nominal_weight_and_thermal():
    """Returns healthy baseline WeightPhenology and ThermalPhenology."""
    hours = np.arange(48, dtype=np.float64)
    weights = 26.0 + 0.005 * hours + 0.12 * np.sin(2.0 * math.pi * hours / 24.0)
    ext = 26.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)
    internal = 34.8 + 0.25 * np.sin(2.0 * math.pi * hours / 24.0)
    return compute_weight_phenology(weights), compute_thermal_phenology(internal, ext)


# ===========================================================================
# PRD-05 v3.1: Asymmetric Visual Queen Suppression & Queen-Cell Swarm Weighting
# ===========================================================================


class TestPRD05QueenSuppressionAndQueenCellSwarm:
    @staticmethod
    def _make_brood_break_thermal():
        """Returns ApiSense thermal phenology with TI < 0.65 (brood break)."""
        hours = np.arange(48, dtype=np.float64)
        ext = 27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)
        internal = 32.8 + 3.2 * np.sin(2.0 * math.pi * hours / 24.0)
        return compute_thermal_phenology(internal, ext)

    def test_visual_queen_confirmation_suppresses_acoustic_roaring_for_7_days(
        self,
    ) -> None:
        """
        Day 0 visual queen sighting suppresses acoustic queenless roaring for
        7 days:
          - Acoustic-only roaring (healthy TI) stays HEALTHY and queues clip
            silently for retraining.
          - Acoustic roaring + ApiSense TI collapse (<0.65) stays suppressed
            as silent WATCH_LIST rather than emitting QUEENLESS_ALERT.
        """
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t_brood_break = self._make_brood_break_thermal()
        state = HivePersistenceState()
        t0 = 1765270000.0

        # Day 0: BeeVision spots the queen on comb
        day0 = engine.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.91,
                queen_status="queen_confirmed_visual",
                queen_confirmed_prob=0.92,
            ),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert day0.status == EventDecisionStatus.HEALTHY
        assert state.last_queen_confirmed_epoch_s == t0

        # Day 3: Sustained acoustic roaring (26h) with healthy TI -> suppressed HEALTHY + silent AL capture
        state.queenless_roaring_hours = 26.0
        day3 = engine.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=t0 + 3.0 * SECONDS_PER_DAY,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, queenless_roaring_prob=0.89
            ),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert day3.status == EventDecisionStatus.HEALTHY
        assert day3.severity == AlertSeverity.NONE
        assert day3.route_to_active_learning is True
        assert day3.evidence["queenless_suppressed_by_visual_queen"] is True
        assert day3.evidence["suppression_days_remaining"] == pytest.approx(4.0, abs=0.05)

        # Day 6.5: Roaring (28h) + TI collapse (50h) inside window -> silent WATCH_LIST (no QUEENLESS_ALERT)
        state.queenless_roaring_hours = 28.0
        state.low_ti_hours = 50.0
        day6_5 = engine.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=t0 + 6.5 * SECONDS_PER_DAY,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.91, queenless_roaring_prob=0.90
            ),
            thermal=t_brood_break,
            weight=w_nom,
            state=state,
        )
        assert day6_5.status == EventDecisionStatus.WATCH_LIST
        assert day6_5.severity == AlertSeverity.WATCH_LIST
        assert day6_5.route_to_active_learning is True
        assert day6_5.evidence["queenless_suppressed_by_visual_queen"] is True
        assert day6_5.evidence["suppression_days_remaining"] == pytest.approx(0.5, abs=0.05)

    def test_visual_queen_suppression_expires_after_day_7(self) -> None:
        """After 7 full days, corroborated roaring + low TI resumes QUEENLESS_ALERT."""
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t_brood_break = self._make_brood_break_thermal()
        t0 = 1765270000.0
        state = HivePersistenceState()

        # Confirm queen visually on Day 0
        engine.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                queen_status="queen_confirmed_visual",
                queen_confirmed_prob=0.88,
            ),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )

        # Day 7 + 60s: suppression expired -> corroborated QUEENLESS_ALERT fires
        state.queenless_roaring_hours = 26.0
        state.low_ti_hours = 50.0
        expired = engine.evaluate(
            hive_id="KBZ-KTBH-042",
            timestamp_s=t0 + QUEEN_CONFIRMED_SUPPRESSION_S + 60.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.91, queenless_roaring_prob=0.89
            ),
            thermal=t_brood_break,
            weight=w_nom,
            state=state,
        )
        assert expired.status == EventDecisionStatus.QUEENLESS_ALERT
        assert expired.corroborated is True
        assert expired.clinical_disclosure == CLINICAL_DISCLOSURE

    def test_not_visible_in_frame_is_strictly_neutral(self) -> None:
        """
        Single-photo 'not_visible_in_frame' must:
          1. Never trigger WATCH_LIST or QUEENLESS_ALERT on a healthy colony.
          2. Never suppress QUEENLESS_ALERT when acoustic + thermal corroborate.
          3. Never erase an active 7-day visual queen confirmation anchor.
        """
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t_brood_break = self._make_brood_break_thermal()
        t0 = 1765270000.0

        # 1. Healthy colony with queen not visible on inspected comb -> HEALTHY
        healthy = engine.evaluate(
            hive_id="KBZ-LG-005",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                queen_status="not_visible_in_frame",
            ),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert healthy.status == EventDecisionStatus.HEALTHY

        # 2. Unsuppressed colony with roaring + low TI + not_visible_in_frame -> QUEENLESS_ALERT
        state_unconfirmed = HivePersistenceState(
            queenless_roaring_hours=26.0, low_ti_hours=50.0, last_eval_epoch_s=t0 - 600.0
        )
        alert = engine.evaluate(
            hive_id="KBZ-LG-006",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                queen_status="not_visible_in_frame",
            ),
            sound=SoundObservation(
                available=True, quality_score=0.90, queenless_roaring_prob=0.88
            ),
            thermal=t_brood_break,
            weight=w_nom,
            state=state_unconfirmed,
        )
        assert alert.status == EventDecisionStatus.QUEENLESS_ALERT

        # 3. Prior confirmation on Day 0 is preserved when Day 2 photo does not see queen
        state_confirmed = HivePersistenceState(last_queen_confirmed_epoch_s=t0)
        engine.evaluate(
            hive_id="KBZ-LG-007",
            timestamp_s=t0 + 2.0 * SECONDS_PER_DAY,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                queen_status="not_visible_in_frame",
            ),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state_confirmed,
        )
        assert state_confirmed.last_queen_confirmed_epoch_s == t0

    def test_queen_cells_lift_prime_swarm_probability_and_persist_5_days(self) -> None:
        """
        Queen cells (>=2) alone log silent WATCH_LIST, persist across the 5-day
        window to lift prime-swarm Bayesian posterior and corroborate 500-600 Hz
        surges at >=0.75 into SWARM_URGENT, and expire cleanly after day 5.
        """
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1765270000.0

        # Baseline (no queen cells): 0.78 audio surge alone is NOT SWARM_URGENT
        baseline_dec = engine.evaluate(
            hive_id="KBZ-KTBH-050",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, prime_swarm_500_600hz_prob=0.78
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert baseline_dec.status != EventDecisionStatus.SWARM_URGENT

        # Day 0: Comb inspection detects 3 queen cells -> silent WATCH_LIST (no SMS)
        state = HivePersistenceState()
        cells_only = engine.evaluate(
            hive_id="KBZ-KTBH-051",
            timestamp_s=t0,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                queen_status="queen_cells_spotted",
                queen_cell_count=3,
            ),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert cells_only.status == EventDecisionStatus.WATCH_LIST
        assert cells_only.severity == AlertSeverity.WATCH_LIST
        assert cells_only.evidence["active_queen_cells"] == 3

        # Day 2 (camera off): Persisted queen cells lift 0.78 audio surge strictly
        # above baseline into the calibrated [0.55, 0.85) watch/AL band (without
        # phantom prior=0.05 inflation), and corroborate >=0.85 surge into SWARM_URGENT.
        lifted_watch = engine.evaluate(
            hive_id="KBZ-KTBH-051",
            timestamp_s=t0 + 2.0 * SECONDS_PER_DAY,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, prime_swarm_500_600hz_prob=0.78
            ),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert lifted_watch.status == EventDecisionStatus.WATCH_LIST
        assert lifted_watch.fused_probability > baseline_dec.fused_probability
        assert 0.55 <= lifted_watch.fused_probability < 0.85
        assert "vision_queen_cells" in lifted_watch.active_modalities
        assert lifted_watch.evidence["active_queen_cells"] == 3

        swarm_dec = engine.evaluate(
            hive_id="KBZ-KTBH-051",
            timestamp_s=t0 + 2.0 * SECONDS_PER_DAY + 600.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, prime_swarm_500_600hz_prob=0.86
            ),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert swarm_dec.status == EventDecisionStatus.SWARM_URGENT
        assert swarm_dec.severity == AlertSeverity.URGENT_SMS
        assert swarm_dec.corroborated is True
        assert "vision_queen_cells" in swarm_dec.active_modalities
        assert swarm_dec.fused_probability > lifted_watch.fused_probability
        assert swarm_dec.fused_probability >= 0.85
        assert swarm_dec.evidence["active_queen_cells"] == 3

        # Day 5 + 60s: Queen-cell persistence expires -> nominal hive returns HEALTHY
        expired = engine.evaluate(
            hive_id="KBZ-KTBH-051",
            timestamp_s=t0 + QUEEN_CELL_SWARM_WINDOW_S + 60.0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=state,
        )
        assert expired.status == EventDecisionStatus.HEALTHY
        assert expired.evidence["active_queen_cells"] == 0

    def test_queen_cells_lift_cast_swarm_piping_probability(self) -> None:
        """
        Queen cells corroborate virgin-queen tooting/quacking on the first
        window (at >=0.78) and strictly lift the cast-swarm Bayesian posterior.
        """
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1765270000.0

        # 1. Single piping window (0.80) WITHOUT queen cells -> does NOT alert yet
        no_cells_single = engine.evaluate(
            hive_id="KBZ-KTBH-060",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, queen_tooting_prob=0.80
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert no_cells_single.status != EventDecisionStatus.CAST_SWARM_ALERT

        # 2. Single piping window (0.80) WITH persisted queen cells -> CAST_SWARM_ALERT
        state_with_cells = HivePersistenceState(
            last_queen_cell_epoch_s=t0 - 3600.0,
            recent_queen_cell_count=2,
            recent_queen_cell_quality=0.90,
        )
        with_cells_single = engine.evaluate(
            hive_id="KBZ-KTBH-061",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, queen_tooting_prob=0.80
            ),
            thermal=t_nom,
            weight=w_nom,
            state=state_with_cells,
        )
        assert with_cells_single.status == EventDecisionStatus.CAST_SWARM_ALERT
        assert with_cells_single.severity == AlertSeverity.URGENT_SMS
        assert with_cells_single.corroborated is True
        assert "vision_queen_cells" in with_cells_single.active_modalities
        assert with_cells_single.evidence["active_queen_cells"] == 2

        # 3. Direct posterior comparison at 0.86 piping (2 windows w/o cells vs 1 w/ cells)
        state_no_cells_2win = HivePersistenceState(consecutive_piping_windows=1)
        cast_without_cells = engine.evaluate(
            hive_id="KBZ-KTBH-062",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(
                available=True, quality_score=0.90, queen_tooting_prob=0.86
            ),
            thermal=t_nom,
            weight=w_nom,
            state=state_no_cells_2win,
        )
        assert cast_without_cells.status == EventDecisionStatus.CAST_SWARM_ALERT
        assert with_cells_single.fused_probability > cast_without_cells.fused_probability


# ===========================================================================
# PRD-05 v3.1: Apisense Hive-Air (Chalkbrood/Nosema/Recovery) & Scientific Stats
# ===========================================================================


class TestPRD05HiveAirChalkbroodNosemaAndRecovery:
    def test_chalkbrood_escalating_alert_and_72h_confirmed_recovery(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1765350000.0

        # Single day of chilled brood -> WATCH_LIST (suppresses 1-day transient spike)
        air_day1 = compute_hive_air_phenology(
            hourly_temps_c=[29.9, 30.1, 30.8, 32.0, 33.2, 33.8],
            hourly_humidity_pct=[78, 81, 83, 84, 82, 80],
            hourly_gas_resistance_ohm=[58000, 60000, 59000],
            hourly_voc_index=[145, 150, 148],
            colony_weight_kg=24.0,
            prior_chalkbrood_daily_risks=[0.12],
        )
        dec1 = engine.evaluate(
            hive_id="KBZ-AIR-01",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
            hive_air=air_day1,
        )
        assert dec1.status == EventDecisionStatus.WATCH_LIST

        # Day 2 consecutive high Chalkbrood risk -> CHALKBROOD_ALERT with clinical disclosure
        air_day2 = compute_hive_air_phenology(
            hourly_temps_c=[29.7, 30.0, 30.6, 31.8, 33.0, 33.6],
            hourly_humidity_pct=[80, 82, 84, 85, 83, 81],
            hourly_gas_resistance_ohm=[56000, 57000, 55000],
            hourly_voc_index=[152, 156, 154],
            colony_weight_kg=24.0,
            prior_chalkbrood_daily_risks=[0.12, air_day1.chalkbrood_risk],
        )
        dec2 = engine.evaluate(
            hive_id="KBZ-AIR-01",
            timestamp_s=t0 + SECONDS_PER_DAY,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
            hive_air=air_day2,
        )
        assert dec2.status == EventDecisionStatus.CHALKBROOD_ALERT
        assert dec2.clinical_disclosure == CLINICAL_DISCLOSURE
        assert dec2.evidence["temp_p10_c"] < 31.0

        # After intervention, 3 consecutive days (72h) below 0.75 * threshold -> CONFIRMED_RECOVERY
        air_recovered = compute_hive_air_phenology(
            hourly_temps_c=[34.4, 34.6, 34.8, 35.0, 35.1, 35.0],
            hourly_humidity_pct=[54, 55, 56, 55, 54, 55],
            hourly_gas_resistance_ohm=[86000, 85000, 87000],
            hourly_voc_index=[98, 100, 99],
            colony_weight_kg=24.0,
            prior_chalkbrood_daily_risks=[0.82, 0.85, 0.30, 0.18],
        )
        assert air_recovered.chalkbrood_trajectory == AirTrajectoryState.CONFIRMED_RECOVERY
        dec_rec = engine.evaluate(
            hive_id="KBZ-AIR-01",
            timestamp_s=t0 + 5.0 * SECONDS_PER_DAY,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
            hive_air=air_recovered,
        )
        assert dec_rec.status == EventDecisionStatus.CONFIRMED_RECOVERY
        assert dec_rec.severity == AlertSeverity.NONE

    def test_nosema_colony_strength_confounder_control_and_alert(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _make_nominal_weight_and_thermal()
        t0 = 1765350000.0

        strong = compute_hive_air_phenology(
            hourly_temps_c=[33.8, 34.1, 34.5, 34.8],
            hourly_humidity_pct=[58, 60, 61, 59],
            hourly_gas_resistance_ohm=[40000, 41000, 39000],
            hourly_voc_index=[185, 190, 182],
            colony_weight_kg=24.0,
            prior_nosema_daily_risks=[0.74],
        )
        weak = compute_hive_air_phenology(
            hourly_temps_c=[33.8, 34.1, 34.5, 34.8],
            hourly_humidity_pct=[58, 60, 61, 59],
            hourly_gas_resistance_ohm=[40000, 41000, 39000],
            hourly_voc_index=[185, 190, 182],
            colony_weight_kg=7.0,
            prior_nosema_daily_risks=[0.74],
        )
        assert strong.nosema_risk > weak.nosema_risk
        assert weak.confounder_discounted is True

        dec = engine.evaluate(
            hive_id="KBZ-AIR-02",
            timestamp_s=t0,
            vision=VisionObservation(available=False),
            sound=SoundObservation(available=True, quality_score=0.90),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
            hive_air=strong,
        )
        assert dec.status == EventDecisionStatus.NOSEMA_ALERT
        assert dec.clinical_disclosure == CLINICAL_DISCLOSURE


class TestPRD05ScientificStatsAndPromotionGate:
    def test_bootstrap_ci_mcnemar_calibration_and_release_gate(self) -> None:
        y_true = [0] * 50 + [1] * 50
        pred_inc = [0] * 40 + [1] * 10 + [1] * 40 + [0] * 10  # 80% acc
        pred_cand = [0] * 48 + [1] * 2 + [1] * 47 + [0] * 3   # 95% acc

        ci = bootstrap_confidence_interval(
            y_true, pred_cand, lambda yt, yp: float(np.mean(yt == yp)), n_bootstraps=500, seed=42
        )
        assert ci["point"] == 0.95
        assert ci["ci_low"] < ci["point"] < ci["ci_high"]

        mc = mcnemar_paired_test(y_true, pred_inc, pred_cand)
        assert mc["statistically_significant"] is True
        assert mc["candidate_better"] is True
        assert mc["p_value"] < 0.05

        probs = [[0.92, 0.08] if y == 0 else [0.07, 0.93] for y in y_true]
        cal = compute_calibration_diagnostics(y_true, probs)
        assert cal["ece_10"] < 0.10
        assert cal["brier_score"] < 0.05

        gate_pass = evaluate_promotion_gate(
            ece_10=0.0167,
            min_disease_precision=0.9221,
            domain_shift_wf1_drop=0.0,
            false_sms_per_hive_per_month=0.2,
            zero_hive_leakage_verified=True,
            cpu_latency_ms=115.0,
        )
        assert gate_pass["promote"] is True
        assert gate_pass["failed_gates"] == []

        gate_fail = evaluate_promotion_gate(
            ece_10=0.08,
            min_disease_precision=0.80,
            domain_shift_wf1_drop=0.05,
            false_sms_per_hive_per_month=1.2,
            zero_hive_leakage_verified=False,
        )
        assert gate_fail["promote"] is False
        assert len(gate_fail["failed_gates"]) == 5

    def test_journal_grade_biostatistics_conformal_delong_murphy_drift_and_vpd(self) -> None:
        rng = np.random.default_rng(7)

        # 1. Magnus-Tetens biophysical thermodynamics: chilled humid hive has low VPD & small condensation margin
        chilled_humid = compute_hive_air_phenology(
            hourly_temps_c=[29.8, 30.0, 30.5, 31.2, 32.0],
            hourly_humidity_pct=[82, 85, 87, 86, 84],
        )
        warm_dry = compute_hive_air_phenology(
            hourly_temps_c=[34.5, 34.8, 35.0, 35.1, 34.9],
            hourly_humidity_pct=[50, 52, 54, 53, 51],
        )
        assert chilled_humid.vpd_kpa < warm_dry.vpd_kpa
        assert chilled_humid.condensation_margin_c < warm_dry.condensation_margin_c
        assert chilled_humid.condensation_margin_c < 4.0

        # 2. Split Conformal Prediction achieves >= (1 - alpha) finite-sample coverage
        n_cal, n_test = 200, 200
        y_cal = rng.integers(0, 3, size=n_cal)
        y_test = rng.integers(0, 3, size=n_test)

        def _synth_probs(y_arr: np.ndarray) -> np.ndarray:
            logits = rng.normal(0.0, 0.8, size=(len(y_arr), 3))
            logits[np.arange(len(y_arr)), y_arr] += 2.2
            e = np.exp(logits - np.max(logits, axis=1, keepdims=True))
            return e / np.sum(e, axis=1, keepdims=True)

        conformal = SplitConformalClassifier(alpha=0.10)
        conformal.calibrate(_synth_probs(y_cal), y_cal)
        cov = conformal.evaluate_coverage(_synth_probs(y_test), y_test)
        assert cov["empirical_coverage"] >= 0.86  # 90% target with finite-sample tolerance
        assert cov["avg_set_size"] >= 1.0

        # 3. Exact DeLong ROC-AUC test detects significant candidate improvement
        yb = np.array([0] * 60 + [1] * 60)
        s_inc = np.concatenate([rng.normal(0.35, 0.20, 60), rng.normal(0.55, 0.20, 60)])
        s_cand = np.concatenate([rng.normal(0.20, 0.15, 60), rng.normal(0.80, 0.15, 60)])
        dl = delong_roc_auc_test(yb, s_inc, s_cand)
        assert dl["auc_candidate"] > dl["auc_incumbent"]
        assert dl["statistically_significant"] is True
        assert dl["candidate_better"] is True
        assert dl["p_value"] < 0.01

        # 4. Murphy Brier decomposition: Brier = Reliability - Resolution + Uncertainty
        p_good = np.clip(s_cand, 0.01, 0.99)
        murphy = brier_murphy_decomposition(yb, p_good)
        assert abs(murphy["brier_decomposed"] - (murphy["reliability"] - murphy["resolution"] + murphy["uncertainty"])) < 1e-4
        assert murphy["brier_skill_score"] > 0.4

        # 5. Hive-Clustered Bootstrap CI across 12 distinct hives
        hives = np.repeat(np.arange(12), 10)
        c_ci = cluster_bootstrap_ci(
            yb, (s_cand >= 0.5).astype(int), hives, lambda yt, yp: float(np.mean(yt == yp)), n_bootstraps=300
        )
        assert c_ci["num_clusters"] == 12
        assert c_ci["ci_low"] <= c_ci["point"] <= c_ci["ci_high"]

        # 6. Online Covariate Drift (PSI + KS): stable vs shifted Kenyan field distribution
        ref_feat = rng.normal(34.8, 0.5, 400)
        live_same = rng.normal(34.8, 0.5, 400)
        live_shifted = rng.normal(38.5, 1.2, 400)
        d_ok = detect_covariate_drift(ref_feat, live_same)
        d_bad = detect_covariate_drift(ref_feat, live_shifted)
        assert d_ok["retrain_recommended"] is False
        assert d_bad["retrain_recommended"] is True
        assert d_bad["psi"] > 0.20


class TestApicultureBiologyAndBiophysics:
    def test_khoury_ode_varroa_subspecies_foraging_thermo_and_honey_aw(self) -> None:
        # 1. Khoury-Myerscough-Barron ODE: healthy mortality survives vs severe mortality collapses
        healthy_sim = simulate_khoury_colony_dynamics(forager_mortality_m=0.14, days=60)
        crash_sim = simulate_khoury_colony_dynamics(forager_mortality_m=0.55, nectar_income_per_forager_g=0.02, days=90)
        assert healthy_sim.collapse_predicted is False
        assert healthy_sim.final_total_bees > 10000
        assert crash_sim.final_total_bees < healthy_sim.final_total_bees
        assert crash_sim.critical_mortality_exceeded is True

        # 2. Martin (1998/2001): A. m. scutellata (11.1d capped) has slower Varroa growth than European (12.0d)
        v_ke = project_varroa_dwv_epidemiology(current_mites_per_100_bees=1.5, subspecies="apis_mellifera_scutellata")
        v_eu = project_varroa_dwv_epidemiology(current_mites_per_100_bees=1.5, subspecies="apis_mellifera_ligustica")
        assert v_ke["post_capping_worker_days"] == 11.1
        assert v_ke["daily_intrinsic_growth_r"] < v_eu["daily_intrinsic_growth_r"]
        assert v_ke["doubling_time_days"] > v_eu["doubling_time_days"]
        assert v_ke["days_to_action_threshold"] > v_eu["days_to_action_threshold"]

        # 3. Seeley (1995) foraging energetics: 0.8 km rich acacia profitable vs 8 km dilute nectar unprofitable
        near = evaluate_foraging_energetics(distance_km=0.8, nectar_sugar_pct=42.0, ambient_temp_c=28.0)
        far = evaluate_foraging_energetics(distance_km=8.0, nectar_sugar_pct=15.0, ambient_temp_c=39.0)
        assert near["economically_profitable"] is True
        assert near["net_energy_j"] > 100.0
        assert far["economically_profitable"] is False

        # 4. Stabentheiner brood thermoregulation: cool highland heating vs Kibwezi 39C evaporative cooling
        cool = compute_brood_thermoregulation_energetics(ambient_temp_c=14.0)
        hot = compute_brood_thermoregulation_energetics(ambient_temp_c=39.0)
        assert cool["thermal_mode"] == "endothermic_heating"
        assert cool["honey_fuel_g_per_day"] > 50.0
        assert hot["thermal_mode"] == "evaporative_cooling_fanning"
        assert hot["water_cooling_ml_per_day"] > 50.0
        assert hot["heat_stress_absconding_risk"] is True

        # 5. Codex Alimentarius honey moisture & water activity (a_w) fermentation tiers
        safe_h = evaluate_honey_fermentation_risk(moisture_pct=16.8)
        risk_h = evaluate_honey_fermentation_risk(moisture_pct=21.2, storage_temp_c=28.0)
        assert safe_h["codex_compliant"] is True
        assert safe_h["estimated_water_activity_aw"] < 0.58
        assert risk_h["codex_compliant"] is False
        assert risk_h["fermentation_risk_tier"] == "high_fermentation_risk"
        assert risk_h["estimated_water_activity_aw"] > 0.63


def test_shadow_pilot_and_calibrate_fusion_fail_closed_and_filter_unverified(tmp_path: Path) -> None:
    import json
    from fusion.calibrate_fusion import calibrate_from_log

    # 1. Shadow pilot fails closed on empty events
    empty_sla = evaluate_shadow_pilot([], num_hives=20, duration_days=30.0)
    assert empty_sla["total_events_evaluated"] == 0
    assert empty_sla["release_ready"] is False

    # 2. calibrate_from_log fails closed on empty/missing log
    empty_log = tmp_path / "empty_fusion_log.jsonl"
    empty_report = calibrate_from_log(empty_log, observation_days=30.0)
    assert empty_report["total_records"] == 0
    assert empty_report["meets_prd_target"] is False

    # 3. calibrate_from_log excludes unverified/unsure records and respects sms_dispatched=False
    mixed_log = tmp_path / "mixed_fusion_log.jsonl"
    rows = [
        {
            "hive_id": "KIB-01",
            "predicted_label": "robbing_critical",
            "fused_probability": 0.96,
            "is_true_positive": True,
            "sms_dispatched": True,
            "verification_status": "farmer_verified",
        },
        {
            "hive_id": "KIB-02",
            "predicted_label": "swarm_urgent",
            "fused_probability": 0.94,
            "is_true_positive": True,
            "sms_dispatched": True,
            "verification_status": "corroborated_multimodal",
        },
        # High probability but sms_dispatched=False (e.g. suppressed to watch_list) -> NOT a false SMS alarm
        {
            "hive_id": "KIB-03",
            "predicted_label": "queenless_alert",
            "fused_probability": 0.85,
            "is_true_positive": False,
            "sms_dispatched": False,
            "verification_status": "farmer_verified",
        },
        # Must be filtered out: pending/unverified and unsure verdict
        {
            "hive_id": "KIB-04",
            "predicted_label": "varroa_action",
            "fused_probability": 0.92,
            "is_true_positive": False,
            "sms_dispatched": True,
            "verification_status": "pending",
        },
        {
            "hive_id": "KIB-05",
            "predicted_label": "varroa_action",
            "fused_probability": 0.91,
            "is_true_positive": False,
            "verdict": "unsure",
            "verification_status": "farmer_verified",
        },
        # Must be filtered out: raw unverified telemetry lacking ground truth, explicit null status, or LLM self-promotion
        {
            "hive_id": "KIB-06",
            "predicted_label": "swarm_urgent",
            "fused_probability": 0.90,
        },
        {
            "hive_id": "KIB-07",
            "predicted_label": "swarm_urgent",
            "fused_probability": 0.90,
            "is_true_positive": False,
            "verification_status": None,
        },
        {
            "hive_id": "KIB-08",
            "predicted_label": "robbing_critical",
            "fused_probability": 0.92,
            "is_true_positive": False,
            "source": "ceba_chat",
            "verification_status": "corroborated_multimodal",
        },
        # Verified verdict="confirmed" without explicit is_true_positive maps to True positive
        {
            "hive_id": "KIB-09",
            "predicted_label": "varroa_action",
            "fused_probability": 0.95,
            "verdict": "confirmed",
            "sms_dispatched": True,
            "verification_status": "farmer_verified",
        },
    ]
    mixed_log.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    report = calibrate_from_log(mixed_log, observation_days=30.0)
    assert report["total_records"] == 4
    assert report["false_alarms_per_hive_per_month"] == 0.0
    assert set(report["recommended_priors"].keys()) == {
        "robbing_critical",
        "swarm_urgent",
        "queenless_alert",
        "varroa_action",
    }


def test_bayesian_fuser_balanced_prior_and_block_tempering() -> None:
    from fusion.multimodal_fusion import _logit, _sigmoid

    fuser = BayesianLogOddsFuser()

    # 1. Balanced-prior classifier uncertainty (p=0.5, training_prior=0.5) must NOT inflate prior=0.05
    res_neutral = fuser.fuse(
        prior=0.05,
        evidences=[
            ModalityEvidence(
                "balanced_cls",
                probability=0.5,
                quality=1.0,
                weight=1.0,
                training_prior=0.5,
            )
        ],
    )
    assert res_neutral.fused_prob == pytest.approx(0.05, abs=1e-6)

    # 2. Block tempering caps correlated acoustic evidences at tau * sum clamped to [-max_abs_llr, +max_abs_llr]
    res_tempered = fuser.fuse(
        prior=0.05,
        evidences=[
            ModalityEvidence("ac_1", probability=0.98, quality=1.0, weight=1.0, block="acoustic"),
            ModalityEvidence("ac_2", probability=0.98, quality=1.0, weight=1.0, block="acoustic"),
            ModalityEvidence("ac_3", probability=0.98, quality=1.0, weight=1.0, block="acoustic"),
        ],
        block_tempering={"acoustic": (0.65, 2.8)},
    )
    cap_prob = _sigmoid(_logit(0.05) + 2.8)
    assert res_tempered.fused_prob <= cap_prob + 1e-6

    # 3. Invalid block_tempering values (NaN, inf, negative tau_g or max_abs_llr_g) MUST raise ValueError
    ev_ac = [ModalityEvidence("ac_1", probability=0.90, quality=1.0, weight=1.0, block="acoustic")]
    for bad_cfg in [
        {"acoustic": (float("nan"), 2.8)},
        {"acoustic": (0.65, -2.0)},
        {"acoustic": (-0.1, 2.8)},
        {"acoustic": (float("inf"), 2.8)},
        {"acoustic": (0.65, float("nan"))},
        {"acoustic": (0.65, float("inf"))},
    ]:
        with pytest.raises(ValueError, match="Invalid block_tempering"):
            fuser.fuse(prior=0.05, evidences=ev_ac, block_tempering=bad_cfg)

    # 4. Out-of-range or NaN training_prior falls back cleanly to safe_prior
    for bad_tp in (float("nan"), -0.2, 1.5):
        res_bad_tp = fuser.fuse(
            prior=0.05,
            evidences=[
                ModalityEvidence(
                    "bad_tp",
                    probability=0.05,
                    quality=1.0,
                    weight=1.0,
                    training_prior=bad_tp,
                )
            ],
        )
        assert res_bad_tp.fused_prob == pytest.approx(0.05, abs=1e-6)


def test_multimodal_fusion_engine_wires_blocks_and_default_tempering() -> None:
    from fusion.multimodal_fusion import EntranceTrafficObservation

    captured_calls: list[tuple[list[ModalityEvidence], object]] = []

    class _RecordingFuser(BayesianLogOddsFuser):
        def fuse(self, prior, evidences, block_tempering=None):  # type: ignore[override]
            captured_calls.append((list(evidences), block_tempering))
            return super().fuse(prior, evidences, block_tempering=block_tempering)

    w_nom, t_nom = _make_nominal_weight_and_thermal()
    engine = MultimodalFusionEngine(
        fuser=_RecordingFuser(),
        block_tempering=MultimodalFusionEngine.DEFAULT_BLOCK_TEMPERING,
    )
    engine.evaluate(
        hive_id="KBZ-BLK-01",
        timestamp_s=1765270000.0,
        vision=VisionObservation(
            available=True,
            quality_score=0.90,
            queen_status="queen_cells_spotted",
            queen_cell_count=2,
            bearding_turbulence_prob=0.80,
        ),
        sound=SoundObservation(
            available=True,
            quality_score=0.90,
            prime_swarm_500_600hz_prob=0.90,
        ),
        thermal=t_nom,
        weight=w_nom,
        state=HivePersistenceState(),
        entrance=EntranceTrafficObservation(
            available=True,
            quality_score=0.90,
            swarm_outflow_prob=0.85,
            predator_prob=0.10,
        ),
    )

    assert len(captured_calls) == 6
    seen_blocks = {
        ev.block for evs, _ in captured_calls for ev in evs
    }
    assert seen_blocks == {"acoustic", "vision", "plip_weight", "apisense_env", "entrance"}
    assert all(
        bt == MultimodalFusionEngine.DEFAULT_BLOCK_TEMPERING
        for _, bt in captured_calls
    )
    assert MultimodalFusionEngine.DEFAULT_BLOCK_TEMPERING == {
        "acoustic": (0.65, 2.8),
        "vision": (0.60, 3.0),
        "plip_weight": (0.85, 2.6),
        "apisense_env": (0.80, 2.4),
        "entrance": (0.75, 2.2),
    }


def test_fusion_state_store_round_trips_queen_persistence(tmp_path: Path) -> None:
    import importlib.util

    store_path = REPO_ROOT / "services" / "ml-api" / "app" / "fusion_store.py"
    spec = importlib.util.spec_from_file_location("_ml_api_fusion_store", store_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    FusionStateStore = mod.FusionStateStore

    store = FusionStateStore(tmp_path / "fusion_state_test.db")
    original = HivePersistenceState(
        consecutive_piping_windows=2,
        queenless_roaring_hours=1.5,
        low_ti_hours=3.0,
        absconding_agitation_hours=0.5,
        consecutive_varroa_alerts=1,
        last_eval_epoch_s=1765270000.0,
        last_queen_confirmed_epoch_s=1765260000.0,
        last_queen_cell_epoch_s=1765265000.0,
        recent_queen_cell_count=3,
        recent_queen_cell_quality=0.88,
    )
    store.save("KBZ-QTEST-01", original, timestamp_s=1765270000.0)
    loaded = store.load("KBZ-QTEST-01")
    assert loaded.last_queen_confirmed_epoch_s == 1765260000.0
    assert loaded.last_queen_cell_epoch_s == 1765265000.0
    assert loaded.recent_queen_cell_count == 3
    assert loaded.recent_queen_cell_quality == pytest.approx(0.88, abs=1e-6)





