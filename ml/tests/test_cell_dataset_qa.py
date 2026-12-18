"""
Pytest Suite for FS-CELL-v3.0 cell_dataset_qa.py (validate, kappa, export)
and train_comb_cell_cls.py utilities.
"""

from __future__ import annotations

import inspect
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List

import numpy as np
from PIL import Image
import pytest
import yaml

from ml.beehealth_ai.scripts.cell_dataset_qa import (
    assign_hive_disjoint_folds,
    audit_cohen_kappa,
    check_split_leakage,
    compute_cohen_kappa,
    export_cell_crop_dataset,
    validate_annotations,
)
from ml.beehealth_ai.scripts.evaluate_entrance_tracker import (
    check_prd09_field_promotion,
    compute_flux_bland_altman,
    compute_mot_metrics,
)
from ml.beehealth_ai.scripts.train_comb_cell_cls import (
    _run_torch_training,
    apply_central_protected_erasing,
    build_onnx_export_spec,
    compute_ece_and_brier,
    compute_effective_number_weights,
    evaluate_fs_cell_release_gates,
)
from ml.beehealth_ai.scripts.train_entrance_detector import (
    audit_hive_date_leakage,
    evaluate_prd09_gates,
    extract_per_class_ap50,
)


def _make_frame_record(
    idx: int,
    *,
    hive_id: str,
    apiary_id: str = "muombe_01",
    px_per_mm: float = 10.0,
) -> Dict[str, Any]:
    return {
        "image_id": f"kbz_frame_{idx:03d}",
        "apiary_id": apiary_id,
        "hive_id": hive_id,
        "hive_type": "ktbh",
        "lighting_bucket": "shade",
        "capture_mode": "macro",
        "image_width": 1000,
        "image_height": 1000,
        "calibrated_px_per_mm": px_per_mm,
        "physical_ground_truth": {
            "eggs_seen_by_apiarist": True,
            "matchstick_ropiness_positive": False,
        },
        "cells": [
            {
                "cx": 500.0,
                "cy": 500.0,
                "radius_px": 24.5,
                "label": "egg",
                "sub_label": "single_centered_egg",
                "inside_parallax_cone": True,
            },
            {
                "cx": 550.0,
                "cy": 500.0,
                "radius_px": 24.5,
                "label": "suspected_disease_cell",
                "sub_label": "perforated_or_sunken_capping",
                "inside_parallax_cone": True,
            },
            {
                "cx": 450.0,
                "cy": 500.0,
                "radius_px": 24.5,
                "label": "healthy_capped_brood",
                "sub_label": None,
                "inside_parallax_cone": True,
            },
            {
                "cx": 80.0,
                "cy": 80.0,
                "radius_px": 24.5,
                "label": "occluded_by_bee_or_frame",
                "sub_label": None,
                "inside_parallax_cone": False,
            },
        ],
    }


def test_validate_annotations_and_split_leakage() -> None:
    good = _make_frame_record(1, hive_id="KBZ-001")
    rep = validate_annotations([good])
    assert rep.passed is True
    assert rep.training_eligible_cells == 3
    assert rep.discarded_qc_cells == 1

    # Violate parallax cone + missing disease sub_label + hive leakage
    bad = json.loads(json.dumps(good))
    bad["image_id"] = "kbz_bad_001"
    bad["cells"][0]["cx"] = 40.0
    bad["cells"][0]["inside_parallax_cone"] = False
    bad["cells"][1]["sub_label"] = None
    bad_rep = validate_annotations([bad])
    assert bad_rep.passed is False
    codes = {i.code for i in bad_rep.issues}
    assert "egg_outside_parallax_cone" in codes
    assert "missing_or_invalid_disease_sub_label" in codes

    leaks = check_split_leakage({"train": [good], "val": [bad]})
    assert any("HIVE_LEAKAGE" in v for v in leaks)


def test_kappa_audit_passes_and_fails_correctly() -> None:
    annot_a = [
        {
            "image_id": "qa_img_1",
            "cells": [
                {"cx": 100 + i * 40, "cy": 500, "radius_px": 20, "label": lbl}
                for i, lbl in enumerate(
                    ["egg"] * 6
                    + ["suspected_disease_cell"] * 6
                    + ["healthy_capped_brood"] * 12
                    + ["empty"] * 6
                )
            ],
        }
    ]
    annot_b = json.loads(json.dumps(annot_a))
    annot_b[0]["cells"][0]["label"] = "nectar_honey_cell"
    rep = audit_cohen_kappa(annot_a, annot_b)
    assert rep.passed is True
    assert rep.overall_kappa >= 0.90
    assert rep.egg_kappa is not None and rep.egg_kappa >= 0.80
    assert compute_cohen_kappa(["egg", "empty"], ["empty", "egg"]) < 0.0


def test_export_64x64_crops_and_hive_disjoint_folds(tmp_path: Path) -> None:
    images_root = tmp_path / "raw_images"
    images_root.mkdir()
    out_dir = tmp_path / "exported"

    records: List[Dict[str, Any]] = []
    for i in range(8):
        rec = _make_frame_record(i, hive_id=f"KBZ-H{i:02d}")
        img_path = images_root / f"{rec['image_id']}.jpg"
        Image.fromarray(np.full((1000, 1000, 3), 130, dtype=np.uint8)).save(img_path, format="JPEG")
        records.append(rec)

    hive_to_fold, calib_hives = assign_hive_disjoint_folds(records, num_folds=5, calibration_hive_fraction=0.15)
    assert len(calib_hives) >= 1
    assert len(hive_to_fold) == 8

    exp = export_cell_crop_dataset(
        records=records,
        images_root=images_root,
        output_dir=out_dir,
        crop_format="png",
        num_folds=5,
        calibration_hive_fraction=0.15,
    )
    assert exp.leakage_check_passed is True
    assert exp.total_exported_crops == 8 * 3  # 3 eligible cells per frame
    assert exp.skipped_discard_cells == 8
    assert Path(exp.manifest_path).is_file()


def test_effective_number_weights_ece_brier_and_egg_safe_erasing() -> None:
    weights = compute_effective_number_weights(
        [50, 200, 5000, 400, 600, 40, 800],
        beta=0.999,
        priority_multipliers={0: 2.2, 5: 2.5},
    )
    assert weights.shape == (7,)
    assert float(np.mean(weights)) == pytest.approx(1.0, abs=1e-4)
    assert weights[0] > weights[2]
    assert weights[5] > weights[2]

    probs = np.array([[0.9, 0.1], [0.1, 0.9], [0.8, 0.2], [0.2, 0.8]])
    targets = np.array([0, 1, 0, 1])
    ece, brier = compute_ece_and_brier(probs, targets, n_bins=10)
    assert 0.0 <= ece < 0.20
    assert 0.0 <= brier < 0.10

    img = np.ones((3, 64, 64), dtype=np.float32)
    rng = np.random.default_rng(7)
    assert np.array_equal(apply_central_protected_erasing(img, class_idx=0, prob=1.0, rng=rng), img)
    brood_out = apply_central_protected_erasing(
        img, class_idx=2, prob=1.0, protect_central_roi_fraction=0.40, rng=rng
    )
    assert np.all(brood_out[:, 20:44, 20:44] == 1.0)


def test_train_comb_cell_cls_onnx_export_spec_checkpoint_and_release_gates() -> None:
    # 1. ONNX opset-17 export spec for both aux_enabled=True and aux_enabled=False
    spec_dual = build_onnx_export_spec(aux_enabled=True, opset=17)
    assert spec_dual["opset_version"] == 17
    assert spec_dual["output_names"] == ["primary_logits", "sub_label_logits"]
    assert spec_dual["wrap_primary_only"] is False
    assert set(spec_dual["dynamic_axes"].keys()) == {
        "input_crops",
        "primary_logits",
        "sub_label_logits",
    }

    spec_single = build_onnx_export_spec(aux_enabled=False, opset=17)
    assert spec_single["opset_version"] == 17
    assert spec_single["output_names"] == ["primary_logits"]
    assert spec_single["wrap_primary_only"] is True
    assert set(spec_single["dynamic_axes"].keys()) == {
        "input_crops",
        "primary_logits",
    }

    # 2. Verify best-F1 checkpoint restoration happens unconditionally BEFORE `if calib_recs:`
    #    and release gates are recorded in exported meta.json
    src = inspect.getsource(_run_torch_training)
    restore_pos = src.index("if best_path.exists():")
    calib_pos = src.index("if calib_recs:")
    export_pos = src.index("torch.onnx.export(")
    gate_pos = src.index("evaluate_fs_cell_release_gates(")
    assert restore_pos < calib_pos < export_pos < gate_pos

    # 3. Verify FS-CELL-v3.0 release gates against live YAML config
    cfg = yaml.safe_load(Path("ml/beehealth_ai/configs/comb_cell_cls_v3.yaml").read_text(encoding="utf-8"))
    passed, failures = evaluate_fs_cell_release_gates(
        {
            "stage2b_macro_f1": 0.92,
            "egg_precision_at_080": 0.94,
            "egg_recall_at_080": 0.85,
            "suspected_disease_recall": 0.90,
            "suspected_disease_precision": 0.88,
            "ece_10bin": 0.03,
            "int8_macro_f1_drop": 0.005,
            "brier_improved": True,
        },
        cfg,
    )
    assert passed is True
    assert failures == []

    failed, reasons = evaluate_fs_cell_release_gates(
        {"stage2b_macro_f1": 0.81, "ece_10bin": 0.07, "brier_improved": False},
        cfg,
    )
    assert failed is False
    assert len(reasons) == 3

    # Empty metrics or NaN metrics must NEVER silently pass production release gates
    empty_ok, empty_reasons = evaluate_fs_cell_release_gates({}, cfg)
    assert empty_ok is False
    assert any("no release-gate metrics" in r for r in empty_reasons)

    nan_ok, nan_reasons = evaluate_fs_cell_release_gates({"stage2b_macro_f1": float("nan")}, cfg)
    assert nan_ok is False
    assert any("non-finite" in r for r in nan_reasons)


def test_evaluate_entrance_tracker_hungarian_mot_and_prd09_gates() -> None:
    gt_frames = [
        [
            {"id": 1, "bbox": {"x": 10, "y": 10, "width": 30, "height": 30}},
            {"id": 2, "bbox": {"x": 100, "y": 10, "width": 30, "height": 30}},
        ],
        [
            {"id": 1, "bbox": {"x": 15, "y": 12, "width": 30, "height": 30}},
            {"id": 2, "bbox": {"x": 105, "y": 12, "width": 30, "height": 30}},
        ],
        [
            {"id": 1, "bbox": {"x": 20, "y": 14, "width": 30, "height": 30}},
            {"id": 2, "bbox": {"x": 110, "y": 14, "width": 30, "height": 30}},
        ],
    ]
    # Perfect tracking (consistent IDs 10 and 20)
    pred_perfect = [
        [
            {"id": 10, "bbox": {"x": 11, "y": 10, "width": 30, "height": 30}},
            {"id": 20, "bbox": {"x": 101, "y": 10, "width": 30, "height": 30}},
        ],
        [
            {"id": 10, "bbox": {"x": 15, "y": 12, "width": 30, "height": 30}},
            {"id": 20, "bbox": {"x": 105, "y": 12, "width": 30, "height": 30}},
        ],
        [
            {"id": 10, "bbox": {"x": 20, "y": 14, "width": 30, "height": 30}},
            {"id": 20, "bbox": {"x": 110, "y": 14, "width": 30, "height": 30}},
        ],
    ]
    mot = compute_mot_metrics(gt_frames, pred_perfect)
    assert mot.mota == 1.0
    assert mot.idf1 == 1.0
    assert mot.hota == 1.0
    assert mot.id_switches == 0

    flux = compute_flux_bland_altman(
        gt_counts=[40, 55, 60, 45],
        pred_counts=[41, 54, 62, 44],
        gt_pfr=[0.30, 0.35, 0.25, 0.40],
        pred_pfr=[0.31, 0.34, 0.27, 0.39],
    )
    assert flux.relative_bias_pct is not None and abs(flux.relative_bias_pct) <= 5.0
    promoted, failures = check_prd09_field_promotion(
        mot,
        flux,
        alert_precision=0.95,
        ece=0.03,
        domain_shift_delta_hota=0.04,
    )
    assert promoted is True
    assert failures == []

    # High bias + poor ECE must block promotion
    bad_flux = compute_flux_bland_altman([50, 50, 50], [65, 66, 64])
    promoted_bad, bad_failures = check_prd09_field_promotion(
        mot, bad_flux, alert_precision=0.80, ece=0.09
    )
    assert promoted_bad is False
    assert any("MAPE" in f for f in bad_failures)
    assert any("relative bias" in f for f in bad_failures)
    assert any("Alert Precision" in f for f in bad_failures)
    assert any("ECE" in f for f in bad_failures)

    # Optimal Hungarian assignment counterexample where greedy IoU matching drops a TP:
    # GT0 overlaps P0 (IoU=0.82) & P1 (IoU=0.60); GT1 overlaps ONLY P0 (IoU=0.56) & P1 (IoU=0.0).
    # Greedy picks (GT0, P0) -> leaves GT1 unmatched (1 TP); Hungarian picks (GT0, P1)+(GT1, P0) -> 2 TPs!
    gt_bipartite = [[
        {"id": 1, "bbox": {"x": 100, "y": 100, "width": 100, "height": 100}},
        {"id": 2, "bbox": {"x": 65, "y": 100, "width": 100, "height": 100}},
    ]]
    pred_bipartite = [[
        {"id": 10, "bbox": {"x": 92, "y": 100, "width": 100, "height": 100}},
        {"id": 20, "bbox": {"x": 125, "y": 100, "width": 100, "height": 100}},
    ]]
    mot_bip = compute_mot_metrics(gt_bipartite, pred_bipartite, iou_thresh=0.50)
    assert mot_bip.tp == 2
    assert mot_bip.fp == 0
    assert mot_bip.fn == 0
    assert mot_bip.mota == 1.0

    # Zero-GT with false-positive predictions must NOT report 0.0% relative bias
    zero_gt_fp = compute_flux_bland_altman([0, 0, 0], [5, 5, 5])
    assert zero_gt_fp.relative_bias_pct is None
    zero_ok, zero_failures = check_prd09_field_promotion(mot, zero_gt_fp)
    assert zero_ok is False
    assert any("zero ground-truth" in f for f in zero_failures)

    # Zero-GT with exact zero predictions cleanly reports 0.0% bias
    zero_exact = compute_flux_bland_altman([0, 0, 0], [0, 0, 0])
    assert zero_exact.relative_bias_pct == 0.0


def test_train_entrance_detector_leakage_audit_and_ap50_mapping(tmp_path: Path) -> None:
    clean_csv = tmp_path / "clean_splits.csv"
    clean_csv.write_text(
        "split,hive_id,recording_date\n"
        "train,H1,2026-12-01\n"
        "train,H2,2026-12-02\n"
        "val,H3,2026-12-03\n"
        "test,H4,2026-12-04\n",
        encoding="utf-8",
    )
    clean = audit_hive_date_leakage(clean_csv)
    assert clean.passed is True

    leaky_csv = tmp_path / "leaky_splits.csv"
    leaky_csv.write_text(
        "split,hive_id,recording_date\n"
        "train,H1,2026-12-01\n"
        "val,H1,2026-12-01\n",
        encoding="utf-8",
    )
    leaky = audit_hive_date_leakage(leaky_csv)
    assert leaky.passed is False
    assert leaky.overlapping_train_val == ["H1::2026-12-01"]

    # Sparse Ultralytics ap_class_index (e.g., classes 0, 1, 4 present; 2, 3 absent)
    fake_metrics = SimpleNamespace(
        box=SimpleNamespace(ap50=[0.91, 0.85, 0.90], ap_class_index=[0, 1, 4])
    )
    mapped = extract_per_class_ap50(fake_metrics)
    assert mapped == {0: 0.91, 1: 0.85, 4: 0.90}

    ok, errs = evaluate_prd09_gates(
        {"map50_all": 0.88, "map50_pollen": 0.85, "map50_wasp_hornet": 0.90},
        {"min_map50_all": 0.85, "min_map50_pollen": 0.82, "min_map50_wasp_hornet": 0.88},
    )
    assert ok is True
    assert errs == []
