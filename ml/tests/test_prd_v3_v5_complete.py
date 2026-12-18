"""
Comprehensive Verification Suite for PRD-02 (BV-DET-v3.0), PRD-03 (BV-EDGE-v3.0),
PRD-04 (BS-ACOUSTIC-v5.0), and PRD-06 (BV-VAL-AL-v3.0).
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml" / "beehealth_ai"))
sys.path.insert(0, str(REPO_ROOT / "ml" / "beesound_ai"))
sys.path.insert(0, str(REPO_ROOT / "ml"))

from beehealth.bv_det_v3 import (  # noqa: E402
    TemporalILETracker,
    TrackDetection,
    binary_focal_loss_numpy,
    compute_brood_solidity,
    compute_fold_isolated_pos_weights,
    crop_top_k_sharp_bees,
    evaluate_brood_stress_advisory,
    score_multilabel_sigmoids,
)
from beehealth.constants import MULTILABEL_PATHOLOGY_CLASSES  # noqa: E402
from beehealth.iot_edge_runner import apply_iot_domain_shift  # noqa: E402
from beehealth.ota_manager import (  # noqa: E402
    build_atomic_manifest,
    evaluate_canary_health,
    evaluate_quantization_sensitivity_guard,
    evaluate_thermal_battery_governor,
    is_daylight_vision_window,
    verify_atomic_manifest,
)
from beehealth.validation_al import (  # noqa: E402
    ActiveLearningQueue,
    build_leakage_free_splits,
    evaluate_production_release_gates,
    mix_audio_snr,
    verify_calibration_release_gate,
)
from beesound.pipeline_v5 import (  # noqa: E402
    CircadianTempBaseline,
    classify_bee_vad,
    classify_bioacoustic_state,
    compute_ecoacoustic_indices,
    evaluate_propolis_occlusion,
)


def test_prd02_multilabel_sigmoids_coinfection_and_no_standalone_missing_queen() -> None:
    assert "missing_queen" not in MULTILABEL_PATHOLOGY_CLASSES
    assert len(MULTILABEL_PATHOLOGY_CLASSES) == 8

    # Simultaneous co-infection: Varroa + SHB + Ants
    logits = [2.4, -2.0, 2.1, 1.9, -2.5, -2.2, -1.8, -2.0]
    res = score_multilabel_sigmoids(logits)
    assert res["coinfection_detected"] is True
    active_names = {c["condition"] for c in res["active_conditions"]}
    assert {"varroa_visible", "small_hive_beetle", "ant_intrusion"}.issubset(active_names)
    assert "300-bee alcohol/soap wash" in res["clinical_governance_disclosure"]

    y_train = np.array([[1, 0], [0, 0], [0, 0], [0, 1], [0, 0]], dtype=np.float32)
    pw = compute_fold_isolated_pos_weights(y_train)
    assert pw.shape == (2,) and np.all(pw == 4.0)
    loss = binary_focal_loss_numpy(np.zeros((5, 2)), y_train, pos_weights=pw)
    assert loss > 0.0


def test_prd02_mode_a_cropper_and_temporal_ile_no_double_counting() -> None:
    # Sharp synthetic frame with 2 unoccluded bees and 1 occluded pair
    arr = np.zeros((300, 300, 3), dtype=np.uint8)
    arr[::4, ::4] = 220
    img = Image.fromarray(arr, mode="RGB")
    crops = crop_top_k_sharp_bees(
        img,
        bee_boxes_xyxy=[[10, 10, 80, 80], [150, 150, 220, 220], [155, 155, 225, 225]],
        top_k=4,
        crop_size=128,
    )
    assert len(crops) == 1  # the overlapping pair at [150..225] is filtered as occluded
    assert crops[0]["crop"].size == (128, 128)

    # Temporal ILE: 1 unique Varroa-positive bee tracked across 5 frames should count ONCE, not 5x
    tracker = TemporalILETracker()
    for f in range(5):
        y = 200.0 - f * 5.0  # returning into hive
        tracker.update([
            TrackDetection(box_xyxy=[50, y, 100, y + 50], varroa_prob=0.90 if f >= 1 else 0.10, has_pollen=True),
            TrackDetection(box_xyxy=[200, 100 + f * 5.0, 250, 150 + f * 5.0], varroa_prob=0.05, has_pollen=False),
        ])
    summary = tracker.summarize(burst_duration_sec=5.0)
    assert summary["unique_tracked_bees"] == 2
    assert summary["varroa_positive_bees"] == 1
    assert summary["mites_per_100_tracked_bees"] == 50.0
    assert summary["pollen_return_ratio_pct"] == 100.0


def test_prd02_mode_b_brood_solidity_and_no_auto_requeen() -> None:
    mask = np.zeros((100, 100), dtype=np.int32)
    mask[:60, :100] = 1  # 6000 capped worker brood px
    mask[60:90, :100] = 2  # 3000 empty cells within brood arc -> 66.67% solidity
    mask[90:, :50] = 3  # capped honey
    mask[90:, 50:] = 4  # pollen
    sol = compute_brood_solidity(mask)
    assert abs(sol["brood_solidity_pct"] - 66.67) < 0.05

    adv = evaluate_brood_stress_advisory(sol["brood_solidity_pct"], varroa_visible_prob=0.65)
    assert adv["advisory_type"] == "Colony & Comb Stress Advisory"
    assert adv["auto_requeen_recommended"] is False
    assert len(adv["ranked_hypotheses"]) == 5


def test_prd03_quantization_guard_thermal_governor_and_atomic_ota(tmp_path: Path) -> None:
    # 1. Mixed-precision sensitivity guard
    g_ok = evaluate_quantization_sensitivity_guard(0.95, 0.943, 0.020, 0.025, 0.92, 0.91)
    assert g_ok["passed"] is True and g_ok["recommended_action"] == "promote_static_int8_qdq"

    g_bad_f1 = evaluate_quantization_sensitivity_guard(0.95, 0.930, 0.020, 0.025)
    assert g_bad_f1["passed"] is False and g_bad_f1["recommended_action"] == "apply_mixed_precision_stem_head_fp16"

    g_bad_yolo = evaluate_quantization_sensitivity_guard(0.95, 0.948, 0.020, 0.022, 0.92, 0.89)
    assert g_bad_yolo["passed"] is False and g_bad_yolo["recommended_action"] == "fallback_to_qat_yolo11n_p2"

    # 2. Solar daylight schedule & 3-stage thermal/battery governor
    assert is_daylight_vision_window(10, 0)["vision_window_active"] is True
    assert is_daylight_vision_window(22, 0)["camera_isp_powered"] is False
    assert is_daylight_vision_window(22, 0)["audio_thermal_active"] is True

    assert evaluate_thermal_battery_governor(65.0, battery_pct=80.0)["target_fps"] == 10
    assert evaluate_thermal_battery_governor(75.0, battery_pct=80.0)["target_fps"] == 2
    assert evaluate_thermal_battery_governor(75.0, battery_pct=80.0)["sahi_allowed"] is False
    assert evaluate_thermal_battery_governor(81.0, battery_pct=80.0)["vision_enabled"] is False
    assert evaluate_thermal_battery_governor(60.0, battery_pct=15.0)["vision_enabled"] is False
    assert evaluate_thermal_battery_governor(70.0, battery_pct=40.0, was_suspended=True)["vision_enabled"] is False
    assert evaluate_thermal_battery_governor(67.0, battery_pct=35.0, was_suspended=True)["vision_enabled"] is True

    # 3. Atomic SHA-256 OTA manifest + tamper detection + canary rollback
    weights = tmp_path / "bee_v3_int8.onnx"
    weights.write_bytes(b"FAKE_ONNX_WEIGHTS_V3")
    manifest_path = tmp_path / "model_manifest.json"
    build_atomic_manifest(
        model_version="3.0.0",
        weights_path=weights,
        temperature_t=1.25,
        optical_thresholds={"min_tenengrad": 60.0},
        runtime_config={"tile_size": 640},
        manifest_out_path=manifest_path,
    )
    assert verify_atomic_manifest(manifest_path)["valid"] is True
    weights.write_bytes(b"TAMPERED_WEIGHTS")
    assert verify_atomic_manifest(manifest_path)["valid"] is False

    assert evaluate_canary_health(280.0, 60.0, 0.2, 0.2)["decision"] == "rollback"
    assert evaluate_canary_health(120.0, 80.0, 0.2, 0.2)["decision"] == "rollback"
    assert evaluate_canary_health(120.0, 50.0, 0.9, 0.2)["decision"] == "rollback"
    assert evaluate_canary_health(120.0, 50.0, 0.2, 0.2, shadow_days_elapsed=3.0)["send_farmer_sms"] is False
    assert evaluate_canary_health(120.0, 50.0, 0.2, 0.2, shadow_days_elapsed=7.0)["decision"] == "promote_fleet"


def test_prd04_ecoacoustics_propolis_vad_and_cast_vs_prime_swarm() -> None:
    sr = 16000
    t = np.linspace(0.0, 2.0, sr * 2, endpoint=False)

    # 1. Ecoacoustic indices + VAD on healthy harmonic buzz
    healthy_buzz = 0.4 * np.sin(2 * np.pi * 210.0 * t) + 0.2 * np.sin(2 * np.pi * 420.0 * t)
    eco = compute_ecoacoustic_indices(healthy_buzz, sr=sr)
    assert eco["hnr_db"] > 5.0 and eco["spectral_flatness"] < 0.45
    assert classify_bee_vad(healthy_buzz, sr=sr)["vad_class"] == "colony_active"
    assert classify_bee_vad(np.zeros(sr * 2), sr=sr)["vad_class"] == "deadout_empty"

    # 2. Prime-swarm excitation (550 Hz surge) vs Cast-swarm queen tooting (420 Hz) + quacking (260 Hz)
    prime_sig = 0.5 * np.sin(2 * np.pi * 550.0 * t) + 0.1 * np.sin(2 * np.pi * 220.0 * t)
    assert classify_bioacoustic_state(prime_sig, sr=sr)["state"] == "prime_swarm_excitation"

    piping_sig = 0.4 * np.sin(2 * np.pi * 420.0 * t) + 0.35 * np.sin(2 * np.pi * 260.0 * t)
    piping_res = classify_bioacoustic_state(piping_sig, sr=sr)
    assert piping_res["state"] == "queen_tooting_quacking"
    assert "CAST SWARM" in piping_res["biological_interpretation"]

    # 3. Propolis occlusion 14-day monotonic >=12 dB drop while brood temp normal
    occ = evaluate_propolis_occlusion([-30.0, -33.0, -37.0, -40.0, -44.0], brood_temp_c=35.0)
    assert occ["propolis_occlusion_suspected"] is True
    assert occ["status"] == "Possible Propolis Occlusion"

    # 4. Dynamic duty cycle escalates 10 min -> 2 min on sustained drift
    base = CircadianTempBaseline(z_threshold=2.5, min_consecutive_windows=3)
    for _ in range(5):
        assert base.update_and_score(-20.0, 10, 26.0)["duty_cycle_min"] == 10
    base.update_and_score(-10.0, 10, 26.0)
    base.update_and_score(-10.0, 10, 26.0)
    assert base.update_and_score(-10.0, 10, 26.0)["duty_cycle_min"] == 2


def test_prd06_leakage_free_cv_calibration_stress_active_learning_and_release_gates(tmp_path: Path) -> None:
    # 1. Leakage-free LOHO splits (zero overlap across train, val, calibration)
    records = [{"hive_id": f"HIVE-{i % 7}", "sample": i} for i in range(35)]
    folds = build_leakage_free_splits(records, group_key="hive_id", n_splits=5, calibration_groups=1)
    assert len(folds) == 5
    for f in folds:
        assert set(f["train_groups"]).isdisjoint(f["val_groups"])
        assert set(f["train_groups"]).isdisjoint(f["calibration_groups"])
        assert set(f["val_groups"]).isdisjoint(f["calibration_groups"])

    # 2. Calibration gate: ECE <= 0.04 and strictly lower Brier post-calibration
    y_oh = np.array([[1, 0], [1, 0], [0, 1], [0, 1]], dtype=np.float64)
    raw_p = np.array([[0.65, 0.35], [0.65, 0.35], [0.35, 0.65], [0.35, 0.65]])
    cal_p = np.array([[0.98, 0.02], [0.98, 0.02], [0.02, 0.98], [0.02, 0.98]])
    cal_gate = verify_calibration_release_gate(y_oh, raw_p, cal_p)
    assert cal_gate["passed"] is True and cal_gate["brier_strictly_improved"] is True

    # 3. Vision & Audio domain-shift stress suites
    shifted = apply_iot_domain_shift(
        Image.new("RGB", (128, 128), color=(120, 100, 80)),
        blur_radius=1.5,
        brightness_factor=0.65,
        noise_std=0.04,
        jpeg_quality=55,
        glare_patch=True,
    )
    assert shifted.size == (128, 128)
    mixed = mix_audio_snr(np.sin(np.linspace(0, 20, 1600)), np.random.default_rng(0).normal(0, 1, 1600), snr_db=3.0)
    assert len(mixed) == 1600 and float(np.max(np.abs(mixed))) <= 1.0

    # 4. Active Learning queue + 1-tap farmer verification
    q = ActiveLearningQueue(tmp_path / "uncertain_queue.jsonl")
    assert q.enqueue("s1", "KIB-01", 0.95, "varroa_visible", modality_disagreement=False) is None
    assert q.enqueue("s2", "KIB-01", 0.72, "varroa_visible", modality_disagreement=False) is not None
    assert q.enqueue("s3", "KIB-01", 0.92, "robbing_behavior", modality_disagreement=True) is not None
    assert q.record_verification("s2", "Confirmed", verified_label="varroa_visible") is True
    assert len(q.list_items()) == 2

    # 5. Unified production release gates
    gate_pass = evaluate_production_release_gates({
        "varroa_bee_f1": 0.93,
        "varroa_alert_precision": 0.94,
        "brood_solidity_mae_pct": 2.8,
        "pollinator_safety_recall": 0.985,
        "int8_macro_f1_drop": 0.005,
        "int8_ece_shift": 0.004,
        "pi4_p95_latency_ms": 118.0,
        "daily_solar_draw_w": 2.1,
        "audio_loao_macro_f1": 0.92,
        "audio_noise_far_pct": 1.1,
        "audio_pi4_latency_ms": 19.0,
        "ece_10bin": 0.025,
        "brier_strictly_improved": True,
        "field_false_alarms_per_hive_month": 0.2,
    })
    assert gate_pass["release_approved"] is True
    assert gate_pass["failed_gates"] == []


def test_prd08_active_learning_dedup_verification_stamping_and_anti_hallucination_export(
    tmp_path: Path,
) -> None:
    q = ActiveLearningQueue(tmp_path / "al_prd08.jsonl")

    # 1. Enqueue + deduplication on identical sample_id
    r1 = q.enqueue(
        "al-100",
        "KIB-01",
        0.74,
        "varroa_visible",
        apiary_id="APIARY-MAKUENI-01",
        source="edge_pipeline",
    )
    r1_dup = q.enqueue(
        "al-100",
        "KIB-01",
        0.79,
        "varroa_visible",
        apiary_id="APIARY-MAKUENI-01",
    )
    assert r1 is not None and r1_dup is not None
    assert r1_dup["calibrated_prob"] == r1["calibrated_prob"]
    assert r1["verification_status"] == "pending"

    # 2. Raw LLM / uncorroborated source cannot self-promote to corroborated_multimodal
    r_llm = q.enqueue(
        "al-raw-llm",
        "KIB-02",
        0.70,
        "robbing_behavior",
        source="raw_llm",
        verification_status="corroborated_multimodal",
    )
    assert r_llm is not None and r_llm["verification_status"] == "pending"

    # 3. Legitimate corroborated multimodal sample
    r_corr = q.enqueue(
        "al-corr-1",
        "KIB-03",
        0.82,
        "swarm_urgent",
        modality_disagreement=False,
        source="fusion_engine",
        verification_status="corroborated_multimodal",
    )
    assert r_corr is not None and r_corr["verification_status"] == "corroborated_multimodal"

    # 4. Unsure & False Alarm samples
    q.enqueue("al-unsure", "KIB-04", 0.68, "dwv_visible")
    q.enqueue("al-false-alarm", "KIB-05", 0.77, "ant_intrusion")

    assert q.record_verification(
        "al-100",
        "Confirmed",
        verified_label="varroa_visible",
        verified_by="farmer-timothy",
        alcohol_wash_mites_per_100=3.2,
    ) is True
    assert q.record_verification("al-false-alarm", "False Alarm", verified_by="farmer-grace") is True
    assert q.record_verification("al-unsure", "Unsure", verified_by="farmer-grace") is True

    items_by_id = {it["sample_id"]: it for it in q.list_items()}
    assert len(items_by_id) == 5
    assert items_by_id["al-100"]["verification_status"] == "farmer_verified"
    assert items_by_id["al-100"]["is_true_positive"] is True
    assert items_by_id["al-100"]["alcohol_wash_mites_per_100"] == 3.2
    assert items_by_id["al-false-alarm"]["verification_status"] == "farmer_verified"
    assert items_by_id["al-false-alarm"]["is_true_positive"] is False
    assert items_by_id["al-unsure"]["verification_status"] == "unsure"
    assert items_by_id["al-unsure"]["is_true_positive"] is None

    # 5. Export strictly blocks pending, unsure, and raw_llm records
    export_path = tmp_path / "verified_export.jsonl"
    exported = q.export_verified_records(export_path)
    exported_ids = {r["sample_id"] for r in exported}
    assert exported_ids == {"al-100", "al-false-alarm", "al-corr-1"}
    assert export_path.exists()
    assert len(export_path.read_text(encoding="utf-8").splitlines()) == 3
    assert ActiveLearningQueue.is_eligible_for_training(
        {"verification_status": "farmer_verified", "farmer_verification": None}
    ) is False

    # 6. Canonical PRD-08 LLM / single-sensor sources cannot self-promote without farmer verification
    for untrusted_src in ("ceba_chat", "beevision", "framesense", "fusion_disagreement"):
        rec = q.enqueue(
            f"al-src-{untrusted_src}",
            "KIB-06",
            0.72,
            "varroa_visible",
            source=untrusted_src,
            verification_status="corroborated_multimodal",
        )
        assert rec is not None
        assert rec["verification_status"] == "pending"
        assert ActiveLearningQueue.is_eligible_for_training(
            {
                "source": untrusted_src,
                "verification_status": "corroborated_multimodal",
                "modality_disagreement": False,
            }
        ) is False

    # Contradictory corroborated_multimodal + modality_disagreement=True must be rejected
    assert ActiveLearningQueue.is_eligible_for_training(
        {
            "source": "fusion_engine",
            "verification_status": "corroborated_multimodal",
            "modality_disagreement": True,
        }
    ) is False

    # Non-finite probability with modality_disagreement still produces finite valid JSON
    rec_nan = q.enqueue(
        "al-nan-prob",
        "KIB-07",
        float("nan"),
        "robbing_behavior",
        modality_disagreement=True,
    )
    assert rec_nan is not None
    assert 0.0 <= rec_nan["calibrated_prob"] <= 1.0
