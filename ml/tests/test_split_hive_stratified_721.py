"""Unit tests for PRD-15 §5 3-pass YOLO11n-P2 configs, 7:2:1 hive-grouped splitter,
and hybrid CLAHE / dynamic YAML trainer helpers."""

from __future__ import annotations

import json
import math
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
import pytest
import yaml

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BEEHEALTH_ROOT = _REPO_ROOT / "ml" / "beehealth_ai"
_SCRIPTS_DIR = _BEEHEALTH_ROOT / "scripts"
_CONFIGS_DIR = _BEEHEALTH_ROOT / "configs"

for _p in (str(_REPO_ROOT), str(_BEEHEALTH_ROOT), str(_SCRIPTS_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from split_hive_stratified_721 import (  # noqa: E402
    APPROVED_LICENSES,
    assert_zero_leakage,
    compute_cielab_hedges_g,
    compute_dhash_64,
    compute_mean_cielab_l_star,
    deduplicate_records,
    filter_clean_room_records,
    hamming_distance_64,
    main as splitter_main,
    split_hive_grouped_stratified_721,
)
from train_yolo_p2_focal import (  # noqa: E402
    apply_hybrid_clahe_augmentation,
    build_trainer_overrides,
    compute_rare_class_image_weights,
    evaluate_release_gates,
    load_yaml_config,
)


def _load_cfg(filename: str) -> dict:
    return yaml.safe_load((_CONFIGS_DIR / filename).read_text(encoding="utf-8"))


def test_three_pass_yaml_configs_match_prd15_canonical_spec() -> None:
    p1 = _load_cfg("pass1_comb_8cls_yolo11n_p2.yaml")
    assert p1["nc"] == 8
    assert p1["names"] == {
        0: "capped_worker_brood",
        1: "capped_honey",
        2: "larvae",
        3: "nectar",
        4: "eggs",
        5: "bee_bread",
        6: "drone_brood",
        7: "empty_cell",
    }
    assert p1["aug"]["clahe_aug_prob"] == 0.0
    assert p1["aug"]["hsv_h"] == pytest.approx(0.012)
    assert p1["aug"]["degrees"] == 180
    assert p1["aug"]["mixup"] == 0.0
    assert p1["inference"]["agnostic_nms"] is True
    assert p1["inference"]["max_det"] == 2000
    assert p1["sampling"]["class_boost_multipliers"]["eggs"] == pytest.approx(6.0)
    assert p1["sampling"]["class_boost_multipliers"]["drone_brood"] == pytest.approx(3.0)
    assert p1["release_gates"]["min_comb_macro_f1"] == pytest.approx(0.92)
    assert p1["release_gates"]["min_larvae_accuracy"] == pytest.approx(0.85)

    p2 = _load_cfg("pass2_adult_bee_yolo11n_p2.yaml")
    assert p2["nc"] == 1
    assert p2["names"] == {0: "adult_bee"}
    assert p2["aug"]["clahe_aug_prob"] == 0.0
    assert p2["inference"]["max_det"] == 1200
    assert p2["model"]["imgsz"] == 640

    p3 = _load_cfg("pass3_pest_queen_6cls_yolo11n_p2.yaml")
    assert p3["nc"] == 6
    assert p3["names"] == {
        0: "varroa_mite",
        1: "deformed_wing_bee",
        2: "abnormal_larva",
        3: "queen_cup",
        4: "capped_queen_cell",
        5: "queen_bee",
    }
    assert p3["aug"]["clahe_aug_prob"] == pytest.approx(0.50)
    assert p3["aug"]["clahe_clip_range"] == [1.5, 3.0]
    assert p3["aug"]["clahe_grid_size"] == 8
    assert p3["loss"]["class_weights"] == {
        "varroa_mite": 10.0,
        "deformed_wing_bee": 8.0,
        "abnormal_larva": 8.0,
        "queen_cup": 6.0,
        "capped_queen_cell": 8.0,
        "queen_bee": 12.5,
    }
    assert "class_boost_multipliers" in p3["sampling"]
    assert p3["release_gates"]["min_varroa_f1_hd"] == pytest.approx(0.90)

    # Confirm build_trainer_overrides works with `aug` YAML layout
    overrides = build_trainer_overrides(
        cfg=p3,
        data_yaml=Path("dummy.yaml"),
        stage="stage1",
        weights_override=None,
        project_dir=Path("runs/test"),
        device="cpu",
    )
    assert overrides["imgsz"] == 640
    assert overrides["max_det"] == 1200


def test_clean_room_license_filter_and_sha256_dhash_dedup() -> None:
    assert APPROVED_LICENSES == frozenset(
        {"MIT", "Apache-2.0", "CC-BY-4.0", "CC0-1.0", "BeeYield-Proprietary"}
    )

    records = [
        {"image_id": "1", "license": "MIT"},
        {"image_id": "2", "license": "Apache-2.0"},
        {"image_id": "3", "license": "CC-BY-4.0"},
        {"image_id": "4", "license": "CC0-1.0"},
        {"image_id": "5", "license": "BeeYield-Proprietary"},
        {"image_id": "6", "license": "GPL-3.0"},
        {"image_id": "7", "license": "CC-BY-NC-4.0"},
        {"image_id": "8", "license": "Unspecified"},
        {"image_id": "9"},
    ]
    kept, rejected = filter_clean_room_records(records)
    assert [r["image_id"] for r in kept] == ["1", "2", "3", "4", "5"]
    assert [r["image_id"] for r in rejected] == ["6", "7", "8", "9"]

    yy, xx = np.mgrid[0:64, 0:64]
    base_rgb = np.stack(
        [
            (xx * 3).astype(np.uint8),
            (yy * 3).astype(np.uint8),
            ((xx + yy) * 2).astype(np.uint8),
        ],
        axis=2,
    )
    near_rgb = np.clip(base_rgb.astype(np.int16) + 2, 0, 255).astype(np.uint8)
    distinct_rgb = np.stack(
        [
            ((63 - xx) * 3).astype(np.uint8),
            ((63 - yy) * 3).astype(np.uint8),
            ((xx * 4) % 255).astype(np.uint8),
        ],
        axis=2,
    )

    dh_base = compute_dhash_64(base_rgb)
    dh_near = compute_dhash_64(near_rgb)
    dh_dist = compute_dhash_64(distinct_rgb)
    assert hamming_distance_64(dh_base, dh_near) <= 4
    assert hamming_distance_64(dh_base, dh_dist) > 4

    dedup_in = [
        {"image_id": "a", "sha256": "aaa111", "rgb": base_rgb},
        {"image_id": "a_sha_dup", "sha256": "aaa111", "rgb": distinct_rgb},
        {"image_id": "a_near_dup", "sha256": "bbb222", "dhash": dh_near},
        {"image_id": "b", "sha256": "ccc333", "rgb": distinct_rgb},
        {"image_id": "c_near_int", "sha256": "ddd444", "dhash": dh_dist ^ 0b1111},  # Hamming 4 -> dropped
    ]
    dedup_kept, dedup_dropped = deduplicate_records(dedup_in, max_hamming=4)
    assert [r["image_id"] for r in dedup_kept] == ["a", "b"]
    reasons = {r["reject_reason"] for r in dedup_dropped}
    assert "exact_duplicate_sha256" in reasons
    assert "near_duplicate_dhash_le_4" in reasons


def test_cielab_l_star_and_hedges_g_confounding_audit() -> None:
    black = np.zeros((16, 16, 3), dtype=np.uint8)
    white = np.full((16, 16, 3), 255, dtype=np.uint8)
    mid_gray = np.full((16, 16, 3), 128, dtype=np.uint8)

    assert compute_mean_cielab_l_star(black) == pytest.approx(0.0, abs=1e-4)
    assert compute_mean_cielab_l_star(white) == pytest.approx(100.0, abs=1e-2)
    assert 48.0 < compute_mean_cielab_l_star(mid_gray) < 58.0

    # Confounded distribution (dark positives vs bright negatives)
    pos_dark = [18.0, 20.0, 22.0, 19.0, 21.0]
    neg_bright = [76.0, 80.0, 78.0, 79.0, 82.0]
    conf = compute_cielab_hedges_g(pos_dark, neg_bright)
    df = len(pos_dark) + len(neg_bright) - 2
    expected_j = 1.0 - 3.0 / (4.0 * df - 1.0)
    assert conf["correction_j"] == pytest.approx(expected_j, abs=1e-5)
    assert conf["confounded"] is True
    assert abs(conf["hedges_g"]) > 0.80

    # Balanced distribution
    balanced = compute_cielab_hedges_g(
        [50.0, 52.0, 48.0, 51.0, 49.5],
        [50.2, 51.8, 48.5, 50.8, 49.0],
    )
    assert balanced["confounded"] is False
    assert abs(balanced["hedges_g"]) <= 0.80
    assert math.isfinite(balanced["hedges_g"])


def test_split_hive_grouped_stratified_721_ratios_rare_coverage_and_zero_leakage(tmp_path: Path) -> None:
    records: list[dict] = []
    # 30 distinct (apiary_id, hive_id, capture_date) groups, 4 images each = 120 images
    for g_idx in range(30):
        apiary = f"AP-{g_idx % 3}"
        hive = f"H-{g_idx:02d}"
        date = f"2026-08-{(g_idx % 10) + 1:02d}"
        for f_idx in range(4):
            classes = ["capped_worker_brood"]
            # Rare queen_bee in exactly 3 distinct groups -> must hit train, test, AND val
            if g_idx in (2, 11, 23) and f_idx == 0:
                classes.append("queen_bee")
            # Rare varroa_mite in 4 distinct groups -> must hit train, test, AND val
            if g_idx in (4, 9, 17, 25) and f_idx == 1:
                classes.append("varroa_mite")
            # Rare eggs in 3 distinct groups -> must hit train, test, AND val
            if g_idx in (1, 13, 27) and f_idx == 2:
                classes.append("eggs")
            records.append(
                {
                    "image_id": f"img_{g_idx:02d}_{f_idx}",
                    "sha256": f"sha_{g_idx:02d}_{f_idx}",
                    "apiary_id": apiary,
                    "hive_id": hive,
                    "capture_date": date,
                    "license": "MIT",
                    "classes": classes,
                }
            )

    res_a = split_hive_grouped_stratified_721(records, seed=42, cal_fraction_of_train=0.10)
    res_b = split_hive_grouped_stratified_721(records, seed=42, cal_fraction_of_train=0.10)
    assert res_a["groups"] == res_b["groups"]

    # Zero leakage verified across all 4 partitions
    assert_zero_leakage(res_a)
    assert len(res_a["int8_cal"]) >= 1
    assert len(res_a["train"]) >= 1

    ratios = res_a["stats"]["ratios"]
    assert 0.60 <= ratios["train_pool"] <= 0.80
    assert 0.13 <= ratios["test"] <= 0.27
    assert 0.06 <= ratios["val"] <= 0.16

    # Rare classes in >= 3 distinct groups MUST appear in train, test, AND val
    for rare_cls in ("queen_bee", "varroa_mite", "eggs"):
        counts = res_a["stats"]["class_group_counts"][rare_cls]
        assert counts["train"] >= 1, f"{rare_cls} missing from train: {counts}"
        assert counts["test"] >= 1, f"{rare_cls} missing from test: {counts}"
        assert counts["val"] >= 1, f"{rare_cls} missing from val: {counts}"

    # Verify CLI writes valid manifest
    in_file = tmp_path / "records.json"
    out_file = tmp_path / "split_manifest.json"
    in_file.write_text(json.dumps(records), encoding="utf-8")
    rc = splitter_main(["--input", str(in_file), "--output", str(out_file), "--seed", "42"])
    assert rc == 0
    manifest = json.loads(out_file.read_text(encoding="utf-8"))
    assert manifest["stats"]["total_records"] == 120
    assert_zero_leakage(manifest["splits"])

    # Missing required group keys must raise ValueError
    for bad_key in ("apiary_id", "hive_id", "capture_date"):
        bad = dict(records[0])
        del bad[bad_key]
        with pytest.raises(ValueError, match=bad_key):
            split_hive_grouped_stratified_721([bad])

    # assert_zero_leakage must catch group, image_id, and sha256 overlaps
    leaky_group = {
        "train": [dict(res_a["train"][0], image_id="unique_x", sha256="unique_sha_x")],
        "int8_cal": [dict(res_a["train"][0], image_id="unique_y", sha256="unique_sha_y")],
        "test": [],
        "val": [],
    }
    with pytest.raises(AssertionError, match="GROUP LEAKAGE"):
        assert_zero_leakage(leaky_group)

    leaky_id = {
        "train": [dict(records[0], image_id="dup_id", sha256="s1")],
        "int8_cal": [],
        "test": [dict(records[4], image_id="dup_id", sha256="s2")],
        "val": [],
    }
    with pytest.raises(AssertionError, match="IMAGE_ID LEAKAGE"):
        assert_zero_leakage(leaky_id)

    leaky_sha = {
        "train": [dict(records[0], image_id="id1", sha256="dup_sha")],
        "int8_cal": [],
        "test": [],
        "val": [dict(records[4], image_id="id2", sha256="dup_sha")],
    }
    with pytest.raises(AssertionError, match="SHA256 LEAKAGE"):
        assert_zero_leakage(leaky_sha)


def test_apply_hybrid_clahe_augmentation_probabilities_and_determinism() -> None:
    # Low-contrast textured RGB image where CLAHE visibly boosts luminance spread
    yy, xx = np.mgrid[0:64, 0:64]
    base = np.zeros((64, 64, 3), dtype=np.uint8)
    wave = (np.sin(xx * 0.4) * np.sin(yy * 0.4) * 18.0 + 95.0).astype(np.uint8)
    base[:, :, 0] = wave
    base[:, :, 1] = np.clip(wave.astype(np.int16) - 8, 0, 255).astype(np.uint8)
    base[:, :, 2] = np.clip(wave.astype(np.int16) - 18, 0, 255).astype(np.uint8)
    original_snapshot = base.copy()

    # prob=0.0 -> exact identity, never mutates input
    out_zero = apply_hybrid_clahe_augmentation(
        base,
        {"aug": {"clahe_aug_prob": 0.0, "clahe_clip_range": [1.5, 3.0], "clahe_grid_size": 8}},
        rng=np.random.default_rng(0),
    )
    assert np.array_equal(out_zero, original_snapshot)
    assert out_zero is not base
    assert np.array_equal(base, original_snapshot)

    # prob=1.0 -> luminance modified deterministically
    cfg_one = {"aug": {"clahe_aug_prob": 1.0, "clahe_clip_range": [1.5, 3.0], "clahe_grid_size": 8}}
    out_one_a = apply_hybrid_clahe_augmentation(base, cfg_one, rng=np.random.default_rng(7))
    out_one_b = apply_hybrid_clahe_augmentation(base, cfg_one, rng=np.random.default_rng(7))
    assert np.array_equal(out_one_a, out_one_b)
    assert not np.array_equal(out_one_a, base)
    assert out_one_a.shape == base.shape
    assert np.array_equal(base, original_snapshot)

    # prob=0.50 -> ~50% modified over 200 seeded trials
    cfg_half = {"aug": {"clahe_aug_prob": 0.50, "clahe_clip_range": [1.5, 3.0], "clahe_grid_size": 8}}
    rng = np.random.default_rng(12345)
    changed_count = sum(
        1
        for _ in range(200)
        if not np.array_equal(apply_hybrid_clahe_augmentation(base, cfg_half, rng=rng), base)
    )
    assert 75 <= changed_count <= 125, f"Expected ~100/200 CLAHE hits, got {changed_count}"


def test_dynamic_yaml_sampler_weights_and_release_gates() -> None:
    p1 = load_yaml_config(_CONFIGS_DIR / "pass1_comb_8cls_yolo11n_p2.yaml")
    p1_labels = [
        {"cls": np.array([[0], [7]])},   # capped_worker_brood, empty_cell -> 1.0
        {"cls": np.array([[4]])},        # eggs -> 6.0
        {"cls": np.array([[6]])},        # drone_brood -> 3.0
        {"cls": np.array([[2], [5]])},   # larvae (2.5), bee_bread (2.0) -> 2.5
    ]
    w_p1 = compute_rare_class_image_weights(p1_labels, p1["sampling"], class_names=p1["names"])
    assert w_p1.tolist() == [1.0, 6.0, 3.0, 2.5]

    p3 = load_yaml_config(_CONFIGS_DIR / "pass3_pest_queen_6cls_yolo11n_p2.yaml")
    p3_labels = [
        {"cls": np.array([[0]])},  # varroa_mite -> 6.0
        {"cls": np.array([[5]])},  # queen_bee -> 8.0
        {"cls": np.array([[3]])},  # queen_cup -> 4.0
        {"cls": np.array([[4]])},  # capped_queen_cell -> 5.0
    ]
    w_p3 = compute_rare_class_image_weights(p3_labels, p3["sampling"], class_names=p3["names"])
    assert w_p3.tolist() == [6.0, 8.0, 4.0, 5.0]

    # Backward compatibility with legacy 2-arg calls
    legacy_vq = load_yaml_config(_CONFIGS_DIR / "varroa_queen_yolo_p2.yaml")
    w_vq = compute_rare_class_image_weights(
        [{"cls": np.array([[0]])}, {"cls": np.array([[1]])}, {"cls": np.array([[3]])}],
        legacy_vq["sampling"],
    )
    assert w_vq.tolist() == [1.0, 8.0, 4.0]

    legacy_c5 = load_yaml_config(_CONFIGS_DIR / "comb_cell_5cls_yolo11n_p2.yaml")
    w_c5 = compute_rare_class_image_weights(
        [{"cls": np.array([[0]])}, {"cls": np.array([[3]])}, {"cls": np.array([[1]])}],
        legacy_c5["sampling"],
    )
    assert w_c5.tolist() == [1.0, 3.5, 2.0]

    # Pass 1 release gates (pass & fail)
    p1_pass = SimpleNamespace(
        box=SimpleNamespace(
            map50=0.93,
            ap_class_index=list(range(8)),
            p=np.full(8, 0.94),
            r=np.array([0.95, 0.94, 0.89, 0.93, 0.90, 0.93, 0.92, 0.95]),
            ap50=np.full(8, 0.93),
        )
    )
    rep_p1_ok = evaluate_release_gates(p1_pass, p1["release_gates"], class_names=p1["names"])
    assert rep_p1_ok.passed_all_gates is True

    p1_fail = SimpleNamespace(
        box=SimpleNamespace(
            map50=0.80,
            ap_class_index=list(range(8)),
            p=np.full(8, 0.85),
            r=np.array([0.90, 0.88, 0.70, 0.85, 0.80, 0.85, 0.82, 0.90]),
            ap50=np.full(8, 0.80),
        )
    )
    rep_p1_bad = evaluate_release_gates(p1_fail, p1["release_gates"], class_names=p1["names"])
    assert rep_p1_bad.passed_all_gates is False
    assert any("comb_macro_f1" in c for c in rep_p1_bad.failed_checks)
    assert any("larvae_accuracy" in c for c in rep_p1_bad.failed_checks)

    # Pass 3 release gates (pass & fail on min_varroa_f1_hd)
    p3_pass = SimpleNamespace(
        box=SimpleNamespace(
            map50=0.90,
            ap_class_index=[0, 1, 2, 3, 4, 5],
            p=np.array([0.93, 0.88, 0.87, 0.89, 0.90, 0.94]),
            r=np.array([0.92, 0.86, 0.85, 0.87, 0.88, 0.85]),
            ap50=np.array([0.92, 0.88, 0.86, 0.88, 0.89, 0.91]),
        )
    )
    rep_p3_ok = evaluate_release_gates(p3_pass, p3["release_gates"], class_names=p3["names"])
    assert rep_p3_ok.passed_all_gates is True
    assert rep_p3_ok.details["varroa_f1_hd"] >= 0.90

    p3_fail = SimpleNamespace(
        box=SimpleNamespace(
            map50=0.88,
            ap_class_index=[0, 1, 2, 3, 4, 5],
            p=np.array([0.75, 0.88, 0.87, 0.89, 0.90, 0.94]),
            r=np.array([0.70, 0.86, 0.85, 0.87, 0.88, 0.85]),
            ap50=np.array([0.74, 0.88, 0.86, 0.88, 0.89, 0.91]),
        )
    )
    rep_p3_bad = evaluate_release_gates(p3_fail, p3["release_gates"], class_names=p3["names"])
    assert rep_p3_bad.passed_all_gates is False
    assert any("varroa_f1_hd" in c for c in rep_p3_bad.failed_checks)

    # Legacy 2-arg evaluate_release_gates parity
    legacy_metrics = SimpleNamespace(
        box=SimpleNamespace(
            map50=0.88,
            ap_class_index=[0, 1, 2, 3, 4, 5, 6, 7],
            p=np.array([0.92, 0.93, 0.88, 0.86, 0.85, 0.87, 0.85, 0.84]),
            r=np.array([0.91, 0.84, 0.86, 0.82, 0.83, 0.84, 0.82, 0.81]),
            ap50=np.array([0.92, 0.89, 0.86, 0.85, 0.84, 0.86, 0.84, 0.83]),
        )
    )
    legacy_rep = evaluate_release_gates(legacy_metrics, legacy_vq["release_gates"])
    assert legacy_rep.passed_all_gates is True
