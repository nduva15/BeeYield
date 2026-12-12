"""
Pytest Suite for FS-CELL-v3.0 cell_dataset_qa.py (validate, kappa, export)
and train_comb_cell_cls.py utilities.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from PIL import Image
import pytest

from ml.beehealth_ai.scripts.cell_dataset_qa import (
    assign_hive_disjoint_folds,
    audit_cohen_kappa,
    check_split_leakage,
    compute_cohen_kappa,
    export_cell_crop_dataset,
    validate_annotations,
)
from ml.beehealth_ai.scripts.train_comb_cell_cls import (
    apply_central_protected_erasing,
    compute_ece_and_brier,
    compute_effective_number_weights,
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
