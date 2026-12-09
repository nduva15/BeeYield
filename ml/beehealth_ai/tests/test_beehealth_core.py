"""Unit tests for BeeHealthAI v2.0 core pure-Python/NumPy/scikit-learn modules.

These tests run cleanly without requiring PyTorch, GPU, or external network downloads.
"""

from __future__ import annotations

import csv
from pathlib import Path

import numpy as np
from PIL import Image

from beehealth.constants import (
    BEEIMAGE_CLASSES,
    CLASS_DISPLAY_NAMES,
    CLASS_FIELD_ACTIONS,
    LIMITATIONS_DISCLOSURE,
    normalize_beeimage_label,
)
from beehealth.data import (
    SampleRecord,
    build_stratified_folds,
    build_tta_numpy_batch,
    compute_class_weights,
    load_beeimage_records,
    preprocess_pil_to_numpy,
)
from beehealth.metrics import (
    PrdGateThresholds,
    compute_ece,
    evaluate_predictions,
    render_markdown_report,
)
from beehealth.seed import seed_everything


def _write_dummy_rgb(path: Path, color: tuple[int, int, int] = (200, 160, 40)) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (64, 64), color=color).save(path, format="PNG")


def test_canonical_taxonomy_and_label_normalization() -> None:
    assert len(BEEIMAGE_CLASSES) == 6
    assert set(CLASS_DISPLAY_NAMES.keys()) == set(BEEIMAGE_CLASSES)
    assert set(CLASS_FIELD_ACTIONS.keys()) == set(BEEIMAGE_CLASSES)
    assert "BeeImage" in LIMITATIONS_DISCLOSURE

    # Raw BeeImage CSV strings
    assert normalize_beeimage_label("healthy") == "healthy"
    assert normalize_beeimage_label("varroa, small hive beetles") == "varroa_small_hive_beetles"
    assert normalize_beeimage_label("ant problems") == "ant_problems"
    assert normalize_beeimage_label("few varroa, hive beetles") == "few_varroa_hive_beetles"
    assert normalize_beeimage_label("hive being robbed") == "hive_being_robbed"
    assert normalize_beeimage_label("missing queen") == "missing_queen"

    # Case / whitespace / alias normalization
    assert normalize_beeimage_label("  MISSING-QUEEN ") == "missing_queen"
    assert normalize_beeimage_label("Robbed Hive") == "hive_being_robbed"
    assert normalize_beeimage_label("Queenless") == "missing_queen"
    assert normalize_beeimage_label("completely_unknown_label") is None


def test_load_beeimage_csv_and_imagefolder(tmp_path: Path) -> None:
    # 1. BeeImage CSV layout
    csv_root = tmp_path / "beeimage_csv"
    csv_root.mkdir(parents=True, exist_ok=True)
    img_dir = csv_root / "bee_imgs"
    raw_labels = [
        ("img_0.png", "healthy"),
        ("img_1.png", "varroa, small hive beetles"),
        ("img_2.png", "ant problems"),
        ("img_3.png", "few varroa, hive beetles"),
        ("img_4.png", "hive being robbed"),
        ("img_5.png", "missing queen"),
        ("img_skip.png", "unmapped_label"),
    ]
    with (csv_root / "bee_data.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["file", "health"])
        for fname, lbl in raw_labels:
            _write_dummy_rgb(img_dir / fname)
            writer.writerow([fname, lbl])

    csv_records = load_beeimage_records(csv_root, fmt="beeimage_csv")
    assert len(csv_records) == 6
    assert {r.label_name for r in csv_records} == set(BEEIMAGE_CLASSES)

    # 2. ImageFolder layout
    folder_root = tmp_path / "imagefolder"
    for idx, cls_name in enumerate(BEEIMAGE_CLASSES):
        _write_dummy_rgb(folder_root / cls_name / f"sample_{idx}.png")
    folder_records = load_beeimage_records(folder_root, fmt="imagefolder")
    assert len(folder_records) == 6
    assert {r.label_name for r in folder_records} == set(BEEIMAGE_CLASSES)


def test_stratified_5fold_deterministic_and_manifest(tmp_path: Path) -> None:
    records: list[SampleRecord] = []
    # Imbalanced distribution mimicking BeeImage (all classes >= 5 samples for 5-fold CV)
    counts = [30, 15, 10, 10, 5, 5]
    idx = 0
    for cls_idx, (cls_name, count) in enumerate(zip(BEEIMAGE_CLASSES, counts)):
        for _ in range(count):
            records.append(SampleRecord(image_path=f"/fake/img_{idx}.png", label_name=cls_name, label_idx=cls_idx))
            idx += 1

    manifest_path = tmp_path / "folds.csv"
    splits_a = build_stratified_folds(records, n_folds=5, seed=42, save_csv_path=manifest_path)
    splits_b = build_stratified_folds(records, n_folds=5, seed=42)

    assert len(splits_a) == 5
    assert manifest_path.exists()

    # Exact determinism across repeated runs
    for (tr_a, va_a), (tr_b, va_b) in zip(splits_a, splits_b):
        assert np.array_equal(tr_a, tr_b)
        assert np.array_equal(va_a, va_b)
        # Disjoint train/val
        assert len(set(tr_a.tolist()) & set(va_a.tolist())) == 0
        # Every minority class appears in every validation fold
        val_classes = {records[i].label_idx for i in va_a}
        assert val_classes == set(range(6))

    # Every sample appears in validation exactly once
    all_val = np.concatenate([va for _, va in splits_a])
    assert len(all_val) == len(records)
    assert len(set(all_val.tolist())) == len(records)

    # Manifest CSV has header + all rows
    rows = list(csv.DictReader(manifest_path.open("r", encoding="utf-8")))
    assert len(rows) == len(records)
    assert {int(r["fold"]) for r in rows} == {0, 1, 2, 3, 4}


def test_fold_isolated_class_weights() -> None:
    # Heavily imbalanced training fold: class 0 has 100 samples, class 5 has 5 samples
    train_labels = [0] * 100 + [1] * 25 + [2] * 20 + [3] * 15 + [4] * 10 + [5] * 5
    weights = compute_class_weights(train_labels, num_classes=6)

    assert weights.shape == (6,)
    assert weights.dtype == np.float32
    assert np.isclose(float(np.mean(weights)), 1.0, atol=1e-5)
    # Rarest class must receive strictly higher weight than majority class
    assert weights[5] > weights[4] > weights[3] > weights[2] > weights[1] > weights[0]
    assert np.isclose(float(weights[5] / weights[0]), 20.0, atol=1e-4)


def test_preprocessing_and_4view_tta_shapes() -> None:
    img = Image.new("RGB", (180, 120), color=(128, 128, 128))
    arr = preprocess_pil_to_numpy(img, image_size=224)
    assert arr.shape == (3, 224, 224)
    assert arr.dtype == np.float32
    assert np.isfinite(arr).all()

    tta = build_tta_numpy_batch(img, image_size=224, views=4)
    assert tta.shape == (4, 3, 224, 224)
    assert tta.dtype == np.float32
    assert np.allclose(tta[0], arr)


def test_scientific_metrics_and_prd_gates() -> None:
    seed_everything(42)
    n_per_class = 20
    y_true = np.repeat(np.arange(6), n_per_class)

    # 1. Near-perfect predictions -> should pass all PRD v2.0 gates
    probs_good = np.full((len(y_true), 6), 0.01, dtype=np.float64)
    probs_good[np.arange(len(y_true)), y_true] = 0.95
    report_good = evaluate_predictions(y_true, probs_good, latency_ms=14.2)

    assert report_good["accuracy"] == 1.0
    assert report_good["weighted_f1"] == 1.0
    assert report_good["macro_f1"] == 1.0
    assert report_good["min_class_f1"] == 1.0
    assert report_good["ece_10bin"] <= 0.06
    assert report_good["prd_checks"]["all_prd_gates_passed"] is True
    assert report_good["avg_latency_ms"] == 14.2

    md = render_markdown_report(report_good)
    assert "PASS" in md
    assert "varroa_small_hive_beetles" in md
    assert "Confusion Matrix" in md

    # 2. Minority class collapse (class 5 predicted as class 0) -> min_class_f1 gate MUST fail
    probs_bad = probs_good.copy()
    mask_cls5 = y_true == 5
    probs_bad[mask_cls5] = np.array([0.90, 0.02, 0.02, 0.02, 0.02, 0.02])
    report_bad = evaluate_predictions(y_true, probs_bad, thresholds=PrdGateThresholds())

    assert report_bad["per_class"]["missing_queen"]["f1"] == 0.0
    assert report_bad["min_class_f1"] == 0.0
    assert report_bad["prd_checks"]["min_class_f1_met"] is False
    assert report_bad["prd_checks"]["all_prd_gates_passed"] is False

    # ECE sanity check on overconfident wrong predictions
    ece_bad = compute_ece(probs_bad, y_true, n_bins=10)
    assert ece_bad > report_good["ece_10bin"]


def test_temperature_scaling_brier_and_iot_edge_gating() -> None:
    from beehealth.iot_edge_runner import (
        EdgeGatingConfig,
        YoloDetection,
        apply_iot_domain_shift,
        evaluate_edge_decision,
    )
    from beehealth.metrics import (
        compute_brier_score,
        fit_temperature_scaling,
        softmax_with_temperature,
    )

    rng = np.random.default_rng(7)
    y_true = np.repeat(np.arange(6), 15)
    # Overconfident logits with some errors -> temperature scaling should soften T > 1 and reduce ECE
    logits = rng.normal(0.0, 1.0, size=(len(y_true), 6)) * 4.0
    for i, lbl in enumerate(y_true):
        if i % 4 != 0:
            logits[i, lbl] += 6.0

    raw_probs = softmax_with_temperature(logits, 1.0)
    temp = fit_temperature_scaling(logits, y_true)
    cal_probs = softmax_with_temperature(logits, temp)
    assert temp > 1.0
    assert compute_ece(cal_probs, y_true) <= compute_ece(raw_probs, y_true) + 1e-4
    assert compute_brier_score(cal_probs, y_true) <= compute_brier_score(raw_probs, y_true) + 1e-4

    cfg = EdgeGatingConfig(disease_alert_threshold=0.87, yolo_varroa_conf_threshold=0.50, uncertain_threshold=0.60)
    # 1. High-confidence disease + YOLO Varroa -> critical_alert
    d_crit = evaluate_edge_decision("varroa_small_hive_beetles", 0.92, [YoloDetection(cls="varroa", conf=0.78)], cfg)
    assert d_crit["alert_triggered"] is True
    assert d_crit["status"] == "critical_alert"
    assert d_crit["varroa_detections_count"] == 1

    # 2. Borderline disease (0.74 < 0.87) -> suppress false alarm, queue active learning
    d_border = evaluate_edge_decision("varroa_small_hive_beetles", 0.74, [], cfg)
    assert d_border["alert_triggered"] is False
    assert d_border["status"] == "borderline_review"
    assert d_border["log_for_active_learning"] is True

    # 3. Uncertain (< 0.60) -> uncertain_logged
    d_unc = evaluate_edge_decision("healthy", 0.52, [], cfg)
    assert d_unc["alert_triggered"] is False
    assert d_unc["status"] == "uncertain_logged"
    assert d_unc["log_for_active_learning"] is True

    # 4. Domain-shift perturbation preserves RGB shape
    img = Image.new("RGB", (64, 64), color=(140, 120, 80))
    shifted = apply_iot_domain_shift(img, blur_radius=1.5, brightness_factor=0.75, noise_std=0.04)
    assert shifted.size == (64, 64)
    assert shifted.mode == "RGB"

