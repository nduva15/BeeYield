"""Unit tests for BeeHealthAI v2.0 core pure-Python/NumPy/scikit-learn modules.

These tests run cleanly without requiring PyTorch, GPU, or external network downloads.
"""

from __future__ import annotations

import csv
from pathlib import Path
import sys

_BEEHEALTH_PKG_ROOT = Path(__file__).resolve().parents[1]
if str(_BEEHEALTH_PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(_BEEHEALTH_PKG_ROOT))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from beehealth.constants import (  # noqa: E402
    BEEIMAGE_CLASSES,
    CLASS_DISPLAY_NAMES,
    CLASS_FIELD_ACTIONS,
    LIMITATIONS_DISCLOSURE,
    normalize_beeimage_label,
)
from beehealth.data import (  # noqa: E402
    SampleRecord,
    build_stratified_folds,
    build_tta_numpy_batch,
    compute_class_weights,
    load_beeimage_records,
    preprocess_pil_to_numpy,
)
from beehealth.metrics import (  # noqa: E402
    PrdGateThresholds,
    compute_ece,
    evaluate_predictions,
    render_markdown_report,
)
from beehealth.seed import seed_everything  # noqa: E402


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


def test_kaggle_typo_aliases_and_normalize_class_names() -> None:
    import json

    from beehealth.constants import MULTILABEL_PATHOLOGY_CLASSES, normalize_class_names

    assert normalize_beeimage_label("few varrao, hive beetles") == "few_varroa_hive_beetles"
    assert normalize_beeimage_label("few_varrao_hive_beetles") == "few_varroa_hive_beetles"
    assert normalize_beeimage_label("few varrao and hive beetles") == "few_varroa_hive_beetles"

    raw_meta_order = [
        "ant problems",
        "few varrao, hive beetles",
        "healthy",
        "hive being robbed",
        "missing queen",
        "varroa, small hive beetles",
    ]
    normalized = normalize_class_names(raw_meta_order)
    assert normalized == [
        "ant_problems",
        "few_varroa_hive_beetles",
        "healthy",
        "hive_being_robbed",
        "missing_queen",
        "varroa_small_hive_beetles",
    ]
    assert set(normalized) == set(BEEIMAGE_CLASSES)

    # Verify real deployed meta.json normalizes cleanly if present in workspace
    meta_path = Path("services/ml-api/weights/bee_health_classifier.meta.json")
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        assert set(normalize_class_names(meta["class_names"])) == set(BEEIMAGE_CLASSES)

    # PRD-02 8-class multi-label pathology taxonomy excludes standalone missing_queen
    assert len(MULTILABEL_PATHOLOGY_CLASSES) == 8
    assert "missing_queen" not in MULTILABEL_PATHOLOGY_CLASSES


def test_4view_tta_hvflip_alignment_and_exif_transpose() -> None:
    # Asymmetric gradient image so HV-flip != 90-deg rotation
    arr = np.zeros((48, 64, 3), dtype=np.uint8)
    arr[:, :, 0] = np.linspace(0, 255, 64, dtype=np.uint8)[None, :]
    arr[:, :, 1] = np.linspace(0, 255, 48, dtype=np.uint8)[:, None]
    arr[:12, :16, 2] = 250
    img = Image.fromarray(arr, mode="RGB")

    tta = build_tta_numpy_batch(img, image_size=64, views=4)
    assert tta.shape == (4, 3, 64, 64)
    # View 1: H-flip, View 2: V-flip, View 3: 180-deg HV-flip (NOT 90-deg rotation)
    assert np.allclose(tta[1], np.flip(tta[0], axis=2), atol=1e-5)
    assert np.allclose(tta[2], np.flip(tta[0], axis=1), atol=1e-5)
    assert np.allclose(tta[3], np.flip(tta[0], axis=(1, 2)), atol=1e-5)
    assert not np.allclose(tta[3], np.rot90(tta[0], k=1, axes=(1, 2)), atol=1e-2)

    # EXIF Orientation=6 (90-deg CW) is transposed before resize
    import io

    buf = io.BytesIO()
    exif = img.getexif()
    exif[274] = 6
    img.save(buf, format="JPEG", quality=95, exif=exif)
    buf.seek(0)
    with Image.open(buf) as loaded:
        out_transposed = preprocess_pil_to_numpy(loaded, image_size=64)
    expected_rotated = preprocess_pil_to_numpy(img.rotate(-90, expand=True), image_size=64)
    assert np.mean(np.abs(out_transposed - expected_rotated)) < 0.15


def test_energy_ood_and_mocked_onnx_predictor_and_edge_node(tmp_path: Path, monkeypatch) -> None:
    import json
    import sys
    from types import ModuleType, SimpleNamespace

    from beehealth.infer import BeeHealthPredictor, compute_energy_ood_score
    from beehealth.iot_edge_runner import IoTEdgeBeeNode

    # Energy OOD: confident in-distribution logits must yield strictly lower energy than flat OOD logits
    id_logits = np.array([[6.0, -1.0, -1.0, -1.0, -1.0, -1.0]], dtype=np.float64)
    ood_logits = np.array([[0.1, 0.1, 0.1, 0.1, 0.1, 0.1]], dtype=np.float64)
    e_id = compute_energy_ood_score(id_logits, temperature=1.0)
    e_ood = compute_energy_ood_score(ood_logits, temperature=1.0)
    assert e_id < e_ood

    # Prepare dummy ONNX + meta.json mirroring services/ml-api/weights/bee_health_classifier.meta.json
    onnx_path = tmp_path / "bee_health_classifier.onnx"
    onnx_path.write_bytes(b"fake-onnx")
    meta = {
        "arch": "tf_efficientnetv2_s.in21k_ft_in1k",
        "img_size": 224,
        "temperature": 1.0664,
        "ood_energy_threshold": -2.5,
        "class_names": [
            "ant problems",
            "few varrao, hive beetles",
            "healthy",
            "hive being robbed",
            "missing queen",
            "varroa, small hive beetles",
        ],
    }
    onnx_path.with_suffix(".meta.json").write_text(json.dumps(meta), encoding="utf-8")

    class _MockOrtSession:
        def __init__(self, _path, providers=None):
            self.providers = providers

        def get_inputs(self):
            return [SimpleNamespace(name="image")]

        def run(self, _outputs, feed):
            b = feed["image"].shape[0]
            logits = np.tile(np.array([[-1.0, 5.2, 0.2, -1.2, -1.5, 0.1]], dtype=np.float32), (b, 1))
            return [logits]

    fake_ort = ModuleType("onnxruntime")
    fake_ort.InferenceSession = _MockOrtSession  # type: ignore[attr-defined]
    fake_ort.get_available_providers = lambda: ["CPUExecutionProvider"]  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "onnxruntime", fake_ort)

    predictor = BeeHealthPredictor(onnx_path)
    assert predictor.image_size == 224
    assert predictor.backbone == "tf_efficientnetv2_s.in21k_ft_in1k"
    assert abs(predictor.temperature - 1.0664) < 1e-6
    assert predictor.classes[1] == "few_varroa_hive_beetles"

    img = Image.new("RGB", (96, 96), color=(180, 140, 60))
    pred = predictor.predict_pil(img, use_tta=True, tta_views=4)
    assert pred["predicted_class"] == "few_varroa_hive_beetles"
    assert pred["ood_flagged"] is False
    assert pred["energy_ood_score"] < -2.5

    node = IoTEdgeBeeNode(classifier_onnx_path=onnx_path)
    assert node.classes == predictor.classes
    assert abs(node.temperature - 1.0664) < 1e-6
    edge_out = node.inspect_image(img, hive_id="HIVE-KE-07")
    assert edge_out["predicted_class"] == "few_varroa_hive_beetles"
    assert abs(edge_out["calibrated_prob"] - pred["confidence"]) < 1e-3


def test_hive_disjoint_cv_and_kenya_dataset_prep(tmp_path: Path) -> None:
    import yaml

    from beehealth.kenya_dataset_prep import curate_kenyan_dataset

    # 1. Verify iot_edge.yaml has evaluation section (FIX-09)
    cfg_path = Path("ml/beehealth_ai/configs/iot_edge.yaml")
    cfg = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
    assert "evaluation" in cfg
    assert cfg["evaluation"]["tta_views"] == 4

    # 2. Create sharp textured images across 4 hives + 1 exact duplicate
    src = tmp_path / "src_kenya"
    yy, xx = np.mgrid[0:128, 0:128]
    for h_idx in range(4):
        cls_dir = src / ("healthy" if h_idx % 2 == 0 else "varroa")
        cls_dir.mkdir(parents=True, exist_ok=True)
        phase = 0.4 + 0.05 * h_idx
        pat = ((np.sin(xx * phase) * np.sin(yy * phase)) > 0).astype(np.float32)
        arr = np.zeros((128, 128, 3), dtype=np.uint8)
        arr[:, :, 0] = (120 + 80 * pat).astype(np.uint8)
        arr[:, :, 1] = (85 + 60 * pat).astype(np.uint8)
        arr[:, :, 2] = (30 + 25 * pat).astype(np.uint8)
        p = cls_dir / f"hive{h_idx}_frame01.png"
        Image.fromarray(arr, mode="RGB").save(p, format="PNG")
        if h_idx == 0:
            # Exact byte duplicate in same folder -> must be skipped by SHA-256 deduplication
            (cls_dir / "hive0_duplicate.png").write_bytes(p.read_bytes())

    out_dir = tmp_path / "curated"
    audit = curate_kenyan_dataset(src, out_dir, n_folds=3, allow_fair_tier=True, copy_images=False)
    assert audit["accepted_count"] == 4
    assert audit["duplicates_skipped"] == 1
    assert (out_dir / "bee_data.csv").exists()
    assert (out_dir / "yolo_classes.txt").exists()

    # Load back via load_beeimage_records (must resolve absolute paths & preserve hive_id + fold)
    loaded = load_beeimage_records(out_dir, fmt="beeimage_csv")
    assert len(loaded) == 4
    assert all(r.hive_id is not None and r.fold is not None for r in loaded)
    assert all(Path(r.image_path).is_absolute() for r in loaded)

    # 3. Hive-disjoint StratifiedGroupKFold when hive_id is provided without pre-assigned fold
    grouped_records: list[SampleRecord] = []
    for hive_i in range(6):
        cls_idx = hive_i % 2
        for frame_j in range(3):
            grouped_records.append(
                SampleRecord(
                    image_path=f"/fake/h{hive_i}_f{frame_j}.png",
                    label_name=BEEIMAGE_CLASSES[cls_idx],
                    label_idx=cls_idx,
                    hive_id=f"hive_{hive_i}",
                )
            )
    splits = build_stratified_folds(grouped_records, n_folds=3, seed=42)
    assert len(splits) == 3
    for tr_idx, va_idx in splits:
        tr_hives = {grouped_records[i].hive_id for i in tr_idx}
        va_hives = {grouped_records[i].hive_id for i in va_idx}
        assert tr_hives.isdisjoint(va_hives)

    # 4. Pre-assigned folds with hive leakage MUST raise ValueError
    import pytest

    leaky = [
        SampleRecord(image_path="/a.png", label_name="healthy", label_idx=0, hive_id="hive_A", fold=0),
        SampleRecord(image_path="/b.png", label_name="healthy", label_idx=0, hive_id="hive_A", fold=1),
        SampleRecord(image_path="/c.png", label_name="ant_problems", label_idx=2, hive_id="hive_B", fold=0),
        SampleRecord(image_path="/d.png", label_name="ant_problems", label_idx=2, hive_id="hive_C", fold=1),
    ]
    with pytest.raises(ValueError, match="Hive leakage"):
        build_stratified_folds(leaky, n_folds=2)


def test_yolo_letterbox_preprocessing_and_qdq_mode_guard(tmp_path: Path) -> None:
    import pytest

    from beehealth.iot_edge_runner import (
        preprocess_yolo_letterbox_to_numpy,
        quantize_onnx_static_int8_qdq,
    )

    # Wide 200x100 bright red image -> letterboxed to 640x640 with top/bottom 114/255 gray bars
    img = Image.new("RGB", (200, 100), color=(255, 0, 0))
    arr = preprocess_yolo_letterbox_to_numpy(img, image_size=640)
    assert arr.shape == (3, 640, 640)
    assert arr.dtype == np.float32
    assert float(arr.min()) >= 0.0 and float(arr.max()) <= 1.0
    # Top padding row (y=0) should be 114/255 across all 3 channels
    expected_pad = 114.0 / 255.0
    assert np.allclose(arr[:, 0, 320], expected_pad, atol=1e-3)
    # Center pixel (y=320, x=320) should be red (1.0, 0.0, 0.0)
    assert np.allclose(arr[:, 320, 320], np.array([1.0, 0.0, 0.0]), atol=1e-3)

    with pytest.raises(ValueError, match="Unsupported preprocess_mode"):
        quantize_onnx_static_int8_qdq(
            tmp_path / "in.onnx",
            tmp_path / "out.onnx",
            calibration_images=[],
            preprocess_mode="invalid_mode",  # type: ignore[arg-type]
        )


def test_dataset_registry_licenses_dedup_confounding_and_foundation_backbones(tmp_path: Path) -> None:
    from beehealth.dataset_registry import (
        PUBLIC_DATASET_CATALOG,
        audit_cielab_lightness_confounding,
        compute_dhash,
        deduplicate_image_paths,
        hamming_distance_64,
        rgb_to_cielab_lightness_mean,
        verify_manifest_licenses,
    )
    from beehealth.models import SUPPORTED_BACKBONES
    from beehealth.optical_gate import OpticalQualityGate
    from beehealth.validation_al import ActiveLearningQueue, build_leakage_free_splits

    # 1. Catalog commercial license classification
    assert PUBLIC_DATASET_CATALOG["varroa_dataset_2020"].commercial_safe is True
    assert PUBLIC_DATASET_CATALOG["deepbee_beehope_2020"].commercial_safe is True
    assert PUBLIC_DATASET_CATALOG["scibee_entrance"].commercial_safe is True
    assert PUBLIC_DATASET_CATALOG["beeyield_kenya_scutellata"].commercial_safe is True
    assert PUBLIC_DATASET_CATALOG["bee_alarmed_dataset"].commercial_safe is False
    assert PUBLIC_DATASET_CATALOG["thehiveisreal"].commercial_safe is False
    assert PUBLIC_DATASET_CATALOG["beeimage_kaggle_2018"].commercial_safe is False

    # 2. Clean-room license gate
    ok = verify_manifest_licenses(["MIT", "Apache-2.0", "CC-BY-4.0", "BeeYield-Proprietary"], production=True)
    assert ok.passed is True
    assert ok.rejected == ()

    bad_gpl = verify_manifest_licenses(["MIT", "GPL-3.0"], production=True)
    assert bad_gpl.passed is False
    assert "GPL-3.0" in bad_gpl.rejected

    bad_empty = verify_manifest_licenses([], production=True)
    assert bad_empty.passed is False

    # 3. Exact SHA-256 + near-duplicate dHash deduplicator
    yy, xx = np.mgrid[0:64, 0:64]
    grad_a = np.stack(
        [
            (xx * 3).astype(np.uint8),
            (yy * 3).astype(np.uint8),
            ((xx + yy) * 2).astype(np.uint8),
        ],
        axis=2,
    )
    img_a = Image.fromarray(grad_a, mode="RGB")
    # Near-duplicate: +1 brightness shift -> identical dHash (Hamming distance == 0)
    img_a_near = Image.fromarray(np.clip(grad_a.astype(np.int16) + 2, 0, 255).astype(np.uint8), mode="RGB")
    # Distinct opposite gradient
    grad_b = np.stack(
        [
            ((63 - xx) * 3).astype(np.uint8),
            ((63 - yy) * 3).astype(np.uint8),
            ((xx * 4) % 255).astype(np.uint8),
        ],
        axis=2,
    )
    img_b = Image.fromarray(grad_b, mode="RGB")

    p1 = tmp_path / "a.png"
    p1_exact = tmp_path / "a_exact.png"
    p1_near = tmp_path / "a_near.png"
    p2 = tmp_path / "b.png"
    img_a.save(p1, format="PNG")
    p1_exact.write_bytes(p1.read_bytes())
    img_a_near.save(p1_near, format="PNG")
    img_b.save(p2, format="PNG")

    assert hamming_distance_64(compute_dhash(img_a), compute_dhash(img_a_near)) <= 4
    kept, dropped = deduplicate_image_paths([p1, p1_exact, p1_near, p2], max_hamming_dist=4)
    assert [p.name for p in kept] == ["a.png", "b.png"]
    reasons = {d["reason"] for d in dropped}
    assert "exact_duplicate_sha256" in reasons
    assert "near_duplicate_dhash_le_4" in reasons

    # 4. CIELAB L* lightness Hedges' g confounding audit
    dark_l = rgb_to_cielab_lightness_mean(np.full((32, 32, 3), 25, dtype=np.uint8))
    bright_l = rgb_to_cielab_lightness_mean(np.full((32, 32, 3), 220, dtype=np.uint8))
    assert dark_l < 20.0 and bright_l > 80.0

    confounded = audit_cielab_lightness_confounding(
        {"class_dark": [18.0, 20.0, 22.0, 19.0], "class_bright": [78.0, 82.0, 80.0, 79.0]},
        max_abs_hedges_g=0.80,
    )
    assert confounded["passed"] is False
    assert len(confounded["flagged_pairs"]) == 1

    matched = audit_cielab_lightness_confounding(
        {"class_a": [50.0, 52.0, 48.0, 51.0], "class_b": [50.5, 51.5, 49.0, 50.0]},
        max_abs_hedges_g=0.80,
    )
    assert matched["passed"] is True

    # 5. Foundation backbones (DINOv2 + BioCLIP), leakage-free splits, AL queue, optical gate EXIF
    assert "vit_small_patch14_dinov2.lvd142m" in SUPPORTED_BACKBONES
    assert "hf-hub:imageomics/bioclip" in SUPPORTED_BACKBONES

    loho_recs = [{"hive_id": f"H{i // 2}", "idx": i} for i in range(12)]
    loho_folds = build_leakage_free_splits(loho_recs, group_key="hive_id", n_splits=3, calibration_groups=1)
    assert len(loho_folds) == 3
    for f in loho_folds:
        assert set(f["train_groups"]).isdisjoint(f["val_groups"])
        assert set(f["train_groups"]).isdisjoint(f["calibration_groups"])
        assert set(f["val_groups"]).isdisjoint(f["calibration_groups"])

    q = ActiveLearningQueue(tmp_path / "uncertain_queue.jsonl")
    assert q.enqueue("s1", "H1", 0.95, "healthy", modality_disagreement=False) is None
    assert q.enqueue("s2", "H1", 0.72, "varroa_visible", modality_disagreement=False) is not None
    assert q.record_verification("s2", "Confirmed") is True
    assert q.list_items()[0]["farmer_verification"] == "Confirmed"

    gate_report = OpticalQualityGate().evaluate_file(p1)
    fe_dict = gate_report.to_frontend_dict()
    assert "tenengradScore" in fe_dict and "coaching" in fe_dict


def test_partial_hive_id_coverage_enforces_hive_disjoint_splits() -> None:
    """FIX-09 edge case: rows with hive_id must NEVER leak across train/val even if other rows lack hive_id."""
    records: list[SampleRecord] = []
    # 4 labeled hives (3 frames each) + 4 unlabeled rows
    for hive_i in range(4):
        cls_idx = hive_i % 2
        for frame_j in range(3):
            records.append(
                SampleRecord(
                    image_path=f"/fake/labeled_h{hive_i}_f{frame_j}.png",
                    label_name=BEEIMAGE_CLASSES[cls_idx],
                    label_idx=cls_idx,
                    hive_id=f"hive_{hive_i}",
                )
            )
    for row_j in range(4):
        cls_idx = row_j % 2
        records.append(
            SampleRecord(
                image_path=f"/fake/unlabeled_{row_j}.png",
                label_name=BEEIMAGE_CLASSES[cls_idx],
                label_idx=cls_idx,
                hive_id=None,
            )
        )

    splits = build_stratified_folds(records, n_folds=3, seed=42)
    assert len(splits) == 3
    for tr_idx, va_idx in splits:
        tr_hives = {records[i].hive_id for i in tr_idx if records[i].hive_id}
        va_hives = {records[i].hive_id for i in va_idx if records[i].hive_id}
        assert tr_hives.isdisjoint(va_hives)


def test_multilabel_taxonomy_index_parity_with_trainer() -> None:
    """FIX-08: Verify MULTILABEL_HEADS in train_multilabel_vision.py matches canonical MULTILABEL_PATHOLOGY_CLASSES."""
    import ast

    from beehealth.constants import MULTILABEL_PATHOLOGY_CLASSES

    trainer_path = Path(__file__).resolve().parents[3] / "services" / "ml-api" / "training" / "train_multilabel_vision.py"
    assert trainer_path.exists()
    source = trainer_path.read_text(encoding="utf-8")
    tree = ast.parse(source)
    fallback_classes = None
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "MULTILABEL_PATHOLOGY_CLASSES":
                    fallback_classes = ast.literal_eval(node.value)
    assert fallback_classes == MULTILABEL_PATHOLOGY_CLASSES
    assert "chalkbrood_or_brood_anomaly" in source
    assert "bearding_heat_stress" in source


def test_int8_onnx_sidecar_meta_resolution_prevents_class_permutation(tmp_path: Path, monkeypatch) -> None:
    """P0-M2 regression: loading `*.int8.onnx` MUST resolve sibling `*.meta.json` (no `.int8.meta.json` required)."""
    import json
    from types import ModuleType, SimpleNamespace

    from beehealth.infer import BeeHealthPredictor
    from beehealth.iot_edge_runner import IoTEdgeBeeNode

    int8_path = tmp_path / "bee_health_classifier.int8.onnx"
    int8_path.write_bytes(b"fake-int8-onnx")
    meta = {
        "arch": "tf_efficientnetv2_s.in21k_ft_in1k",
        "img_size": 224,
        "temperature": 1.0664,
        "class_names": [
            "ant problems",
            "few varrao, hive beetles",
            "healthy",
            "hive being robbed",
            "missing queen",
            "varroa, small hive beetles",
        ],
    }
    # Shared metadata sidecar matching real services/ml-api/weights/bee_health_classifier.meta.json
    (tmp_path / "bee_health_classifier.meta.json").write_text(json.dumps(meta), encoding="utf-8")

    class _MockOrt:
        def __init__(self, _path, providers=None):
            self.providers = providers

        def get_inputs(self):
            return [SimpleNamespace(name="image")]

        def run(self, _outputs, feed):
            b = feed["image"].shape[0]
            # Index 2 is 'healthy' in alphabetical meta order (would be 'ant_problems' if meta were missed!)
            logits = np.tile(np.array([[-1.0, -1.0, 5.0, -1.0, -1.0, -1.0]], dtype=np.float32), (b, 1))
            return [logits]

    fake_ort = ModuleType("onnxruntime")
    fake_ort.InferenceSession = _MockOrt  # type: ignore[attr-defined]
    fake_ort.get_available_providers = lambda: ["CPUExecutionProvider"]  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "onnxruntime", fake_ort)

    predictor = BeeHealthPredictor(int8_path)
    assert predictor.classes[2] == "healthy"
    assert predictor.classes[1] == "few_varroa_hive_beetles"
    assert abs(predictor.temperature - 1.0664) < 1e-6

    img = Image.new("RGB", (64, 64), color=(180, 140, 60))
    pred = predictor.predict_pil(img, use_tta=False)
    assert pred["predicted_class"] == "healthy"

    node = IoTEdgeBeeNode(classifier_onnx_path=int8_path)
    assert node.classes[2] == "healthy"
    assert abs(node.temperature - 1.0664) < 1e-6
    edge_out = node.inspect_image(img, hive_id="HIVE-KE-INT8")
    assert edge_out["predicted_class"] == "healthy"


def test_prd01_optical_gate_partial_shade_and_invalid_frame() -> None:
    from beehealth.optical_gate import OpticalCauseCode, OpticalGateTier, OpticalQualityGate

    gate = OpticalQualityGate()

    # Sub-16px frame -> invalid_frame
    tiny = np.full((8, 8, 3), 128, dtype=np.uint8)
    rep_tiny = gate.evaluate(tiny)
    assert rep_tiny.tier == OpticalGateTier.REJECTED
    assert rep_tiny.cause_code == OpticalCauseCode.INVALID_FRAME
    assert rep_tiny.passed is False
    assert rep_tiny.alert_eligible is False

    # Harsh partial shade: sharp warm texture on bright left half + deep dark shadow on right half
    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w]
    pat = ((np.sin(xx * 0.5) * np.sin(yy * 0.5)) > 0).astype(np.float32)
    frame = np.zeros((h, w, 3), dtype=np.uint8)
    # Left half: bright warm comb (~205 lum, <=245 so no glare), Right half: dark shaded comb (~25 lum, >=15 so no shadow clip)
    left = xx < (w // 2)
    frame[:, :, 0] = np.where(left, (205 + 40 * pat), (24 + 16 * pat)).astype(np.uint8)
    frame[:, :, 1] = np.where(left, (185 + 40 * pat), (18 + 14 * pat)).astype(np.uint8)
    frame[:, :, 2] = np.where(left, (120 + 30 * pat), (12 + 8 * pat)).astype(np.uint8)

    gate_with_ood = OpticalQualityGate(custom_ood_fn=lambda _img: 0.90)
    rep_shade = gate_with_ood.evaluate(frame)
    assert rep_shade.harsh_partial_shade is True
    assert rep_shade.partial_shade_spread >= 0.56
    assert rep_shade.cause_code == OpticalCauseCode.PARTIAL_SHADE
    assert rep_shade.alert_eligible is False




