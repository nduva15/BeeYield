"""Unit tests for FrameSense v2 Milestone R4: splitter, configs, tiling, and dual-pass trainer."""

from __future__ import annotations

import builtins
import importlib
from pathlib import Path
import sys
from typing import Any, Dict, List

import numpy as np
from PIL import Image
import pytest
import yaml

_REPO_ROOT = Path(__file__).resolve().parents[2]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from ml.split_and_augment import (  # noqa: E402
    STRATIFY_PRIORITY_LABELS,
    _parse_box_to_xyxy_px,
    apply_clahe_rgb,
    export_pass3_hybrid_tiles,
    hive_grouped_stratified_split,
)
from ml.train_dual_pass import (  # noqa: E402
    PASS1_CELL_NAMES,
    PASS3_ISSUE_NAMES,
    load_training_config,
    train_pass1_cells,
    train_pass3_issues,
    validate_dataset_config,
)


def test_clean_imports_without_heavy_dependencies(monkeypatch: pytest.MonkeyPatch) -> None:
    blocked = {"cv2", "ultralytics", "torch", "boto3"}
    real_import = builtins.__import__

    def _guarded_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name.split(".")[0] in blocked:
            raise ImportError(f"Blocked optional package: {name}")
        return real_import(name, *args, **kwargs)

    for mod_name in list(sys.modules):
        if mod_name.split(".")[0] in blocked:
            monkeypatch.delitem(sys.modules, mod_name, raising=False)
    monkeypatch.setattr(builtins, "__import__", _guarded_import)

    import ml.split_and_augment as split_mod
    import ml.train_dual_pass as train_mod

    importlib.reload(split_mod)
    importlib.reload(train_mod)
    assert hasattr(split_mod, "hive_grouped_stratified_split")
    assert hasattr(split_mod, "export_pass3_hybrid_tiles")
    assert hasattr(train_mod, "train_pass1_cells")
    assert hasattr(train_mod, "train_pass3_issues")


def test_yaml_configs_parse_and_match_canonical_contracts() -> None:
    cfg_dir = _REPO_ROOT / "ml" / "configs"
    p2_arch = load_training_config(cfg_dir / "yolo11n-p2.yaml")
    cells = load_training_config(cfg_dir / "framesense_cells.yaml")
    issues = load_training_config(cfg_dir / "framesense_issues.yaml")

    assert p2_arch["nc"] == 8
    assert isinstance(p2_arch["backbone"], list) and len(p2_arch["backbone"]) == 11
    assert isinstance(p2_arch["head"], list) and p2_arch["head"][-1] == [[19, 22, 25, 28], 1, "Detect", ["nc"]]

    validate_dataset_config(cells, expected_nc=8, expected_names=PASS1_CELL_NAMES)
    assert cells["path"] == "data/framesense_cells"
    assert cells["train"] == "images/train"
    assert cells["val"] == "images/val"
    assert cells["test"] == "images/test"
    assert cells["model"] == "ml/configs/yolo11n-p2.yaml"
    assert cells["imgsz"] == 1280
    assert cells["conf"] == pytest.approx(0.30)
    assert cells["iou"] == pytest.approx(0.50)
    assert cells["clahe"] is False

    validate_dataset_config(issues, expected_nc=6, expected_names=PASS3_ISSUE_NAMES)
    assert issues["path"] == "data/framesense_issues"
    assert issues["train"] == "images/train"
    assert issues["val"] == "images/val"
    assert issues["test"] == "images/test"
    assert issues["model"] == "ml/configs/yolo11n-p2.yaml"
    assert issues["imgsz"] == 640
    assert issues["conf"] == pytest.approx(0.35)
    assert issues["iou"] == pytest.approx(0.45)
    assert issues["clahe"] is True
    assert issues["tile_size"] == 640
    assert issues["overlap_ratio"] == pytest.approx(0.20)


def test_hive_grouped_stratified_split_zero_leakage_and_721_ratios() -> None:
    assert STRATIFY_PRIORITY_LABELS == (
        "varroa_mite",
        "deformed_wing_bee",
        "capped_queen_cell",
    )

    records: List[Dict[str, Any]] = []
    for g_idx in range(30):
        hive_id = f"HIVE-{g_idx:02d}"
        date = f"2026-10-{(g_idx % 10) + 1:02d}"
        for frame_idx in range(4):
            labels: List[Any] = ["capped_worker_brood"]
            if g_idx in (1, 11, 21) and frame_idx == 0:
                labels.append("varroa_mite")
            if g_idx in (2, 12, 22) and frame_idx == 1:
                labels.append("deformed_wing_bee")
            if g_idx in (3, 13, 23) and frame_idx == 2:
                labels.append(4)  # Pass 3 integer ID for capped_queen_cell
            records.append(
                {
                    "image_id": f"frame_{g_idx:02d}_{frame_idx}",
                    "hive_id": hive_id,
                    "inspection_date": date,
                    "labels": labels,
                }
            )

    splits_a = hive_grouped_stratified_split(records, seed=42)
    splits_b = hive_grouped_stratified_split(records, seed=42)
    assert splits_a == splits_b

    group_sets = {
        name: {(r["hive_id"], r["inspection_date"]) for r in recs}
        for name, recs in splits_a.items()
    }
    assert group_sets["train"].isdisjoint(group_sets["val"])
    assert group_sets["train"].isdisjoint(group_sets["test"])
    assert group_sets["val"].isdisjoint(group_sets["test"])
    assert sum(len(recs) for recs in splits_a.values()) == len(records)

    total = len(records)
    assert len(splits_a["train"]) / total == pytest.approx(0.70, abs=0.07)
    assert len(splits_a["val"]) / total == pytest.approx(0.20, abs=0.07)
    assert len(splits_a["test"]) / total == pytest.approx(0.10, abs=0.07)

    # All 3 priority labels present in 3 groups each must reach train, val, and test
    for target_lbl, target_int in (
        ("varroa_mite", None),
        ("deformed_wing_bee", None),
        ("capped_queen_cell", 4),
    ):
        for split_name in ("train", "val", "test"):
            hit = any(
                (target_lbl in r["labels"]) or (target_int is not None and target_int in r["labels"])
                for r in splits_a[split_name]
            )
            assert hit, f"{target_lbl} missing from {split_name}"


def test_hive_grouped_stratified_split_validation_and_empty() -> None:
    assert hive_grouped_stratified_split([]) == {"train": [], "val": [], "test": []}

    with pytest.raises(ValueError, match="ratios"):
        hive_grouped_stratified_split([], ratios=(0.5, 0.5, 0.5))

    with pytest.raises(ValueError, match="hive_id"):
        hive_grouped_stratified_split([{"inspection_date": "2026-10-01", "labels": []}])

    with pytest.raises(ValueError, match="inspection_date"):
        hive_grouped_stratified_split([{"hive_id": "H1", "inspection_date": " ", "labels": []}])


def test_apply_clahe_rgb_pure_numpy_preserves_shape_and_enhances_contrast() -> None:
    yy, xx = np.mgrid[0:64, 0:64]
    low_contrast = np.stack(
        [
            (40 + 8 * np.sin(xx * 0.3) * np.cos(yy * 0.3)).astype(np.uint8),
            (38 + 8 * np.sin(xx * 0.3) * np.cos(yy * 0.3)).astype(np.uint8),
            (35 + 8 * np.sin(xx * 0.3) * np.cos(yy * 0.3)).astype(np.uint8),
        ],
        axis=-1,
    )
    snapshot = low_contrast.copy()

    enhanced = apply_clahe_rgb(low_contrast)
    assert enhanced.shape == low_contrast.shape
    assert enhanced.dtype == np.uint8
    assert np.array_equal(low_contrast, snapshot)
    assert float(np.std(enhanced)) > float(np.std(low_contrast))

    tiny = np.full((4, 4, 3), 120, dtype=np.uint8)
    tiny_out = apply_clahe_rgb(tiny)
    assert tiny_out.shape == (4, 4, 3) and tiny_out.dtype == np.uint8


def test_export_pass3_hybrid_tiles_raw_clahe_overlap_and_empty_downsampling(tmp_path: Path) -> None:
    rng = np.random.default_rng(7)
    img_full = rng.integers(30, 180, size=(1280, 1280, 3), dtype=np.uint8)
    img_path = tmp_path / "source_val.png"
    Image.fromarray(img_full).save(img_path)

    # Box 0: fully inside top-left tile [0, 640)x[0, 640)
    # Box 1: straddles x=640 boundary: x in [550, 750] (width 200).
    #   Overlap in tile x=[0, 640) is (640-550)/200 = 0.45 (>= 0.40 -> KEPT).
    #   Overlap in tile x=[512, 1152) is 200/200 = 1.0 (>= 0.40 -> KEPT).
    # Box 2: straddles x=640 boundary: x in [580, 780] (width 200).
    #   Overlap in tile x=[0, 640) is (640-580)/200 = 0.30 (< 0.40 -> DROPPED in tile 0).
    # Box 3: degenerate zero-area box -> MUST be skipped cleanly.
    boxes = [
        (0, 100 / 1280.0, 100 / 1280.0, 40 / 1280.0, 40 / 1280.0),
        (1, 650 / 1280.0, 200 / 1280.0, 200 / 1280.0, 40 / 1280.0),
        (4, 680 / 1280.0, 300 / 1280.0, 200 / 1280.0, 40 / 1280.0),
        (2, 0.5, 0.5, 0.0, 0.05),
    ]

    samples = {
        "train": [{"image_id": "comb_tr", "image": img_full, "boxes": boxes}],
        "val": [{"image_id": "comb_va", "image_path": img_path, "boxes": boxes}],
        "test": [{"image_id": "comb_te", "image": img_full, "boxes": boxes}],
    }
    out_dir = tmp_path / "pass3_tiles"
    summary = export_pass3_hybrid_tiles(
        samples,
        out_dir,
        tile_size=640,
        overlap_ratio=0.20,
        empty_tile_keep_prob=0.15,
        min_box_overlap_ratio=0.40,
        seed=42,
    )

    train_imgs = sorted((out_dir / "images" / "train").glob("*.jpg"))
    val_imgs = sorted((out_dir / "images" / "val").glob("*.jpg"))
    test_imgs = sorted((out_dir / "images" / "test").glob("*.jpg"))

    assert summary["train_tiles"] == len(train_imgs) > 0
    assert summary["val_tiles"] == len(val_imgs) > 0
    assert summary["test_tiles"] == len(test_imgs) > 0

    train_raw = {p.name[:-8] for p in train_imgs if p.name.endswith("_raw.jpg")}
    train_clahe = {p.name[:-10] for p in train_imgs if p.name.endswith("_clahe.jpg")}
    assert train_raw == train_clahe and len(train_raw) >= 1

    # val and test must ONLY have un-duplicated _clahe tiles
    assert all(p.name.endswith("_clahe.jpg") for p in val_imgs)
    assert all(p.name.endswith("_clahe.jpg") for p in test_imgs)
    assert not list((out_dir / "images" / "val").glob("*_raw.jpg"))
    assert not list((out_dir / "images" / "test").glob("*_raw.jpg"))

    # Check tile 0 (x0_y0) label filtering: boxes 0 and 1 kept, box 2 (0.30 overlap) and box 3 (zero-area) dropped
    tile0_lbl = next((out_dir / "labels" / "val").glob("*_x0_y0_clahe.txt"))
    tile0_lines = [ln for ln in tile0_lbl.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert [int(ln.split()[0]) for ln in tile0_lines] == [0, 1]

    # Verify all emitted tiles are 640x640 and all labels are valid normalized YOLO coords
    for split in ("train", "val", "test"):
        for img_file in (out_dir / "images" / split).glob("*.jpg"):
            with Image.open(img_file) as im:
                assert im.size == (640, 640)
            lbl_file = out_dir / "labels" / split / f"{img_file.stem}.txt"
            assert lbl_file.is_file()
            for line in lbl_file.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                parts = line.split()
                assert len(parts) == 5
                cls_id = int(parts[0])
                cx, cy, w, h = (float(x) for x in parts[1:])
                assert cls_id in (0, 1, 4)
                assert 0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0
                assert 0.0 < w <= 1.0 and 0.0 < h <= 1.0

    # Statistical check on empty tile downsampling (~0.15 over 200 empty tiles)
    big_empty = np.zeros((640 * 10, 640 * 10, 3), dtype=np.uint8)
    empty_summary = export_pass3_hybrid_tiles(
        {"val": [{"image_id": "empty_grid", "image": big_empty, "boxes": []}]},
        tmp_path / "empty_only",
        tile_size=640,
        overlap_ratio=0.0,
        empty_tile_keep_prob=0.15,
        seed=123,
    )
    total_empty = empty_summary["empty_tiles_kept"] + empty_summary["empty_tiles_dropped"]
    assert total_empty == 100
    assert 6 <= empty_summary["empty_tiles_kept"] <= 26


def test_train_dual_pass_with_stubbed_yolo_and_config_validation(tmp_path: Path) -> None:
    calls: List[Dict[str, Any]] = []

    class _StubYOLO:
        def __init__(self, model_cfg: str) -> None:
            self.model_cfg = model_cfg
            calls.append({"event": "init", "model_cfg": model_cfg})

        def train(self, **kwargs: Any) -> Dict[str, Any]:
            calls.append({"event": "train", **kwargs})
            return {"metrics/mAP50(B)": 0.91}

        def export(self, **kwargs: Any) -> Path:
            calls.append({"event": "export", **kwargs})
            return tmp_path / f"{kwargs['imgsz']}.onnx"

    cfg_dir = _REPO_ROOT / "ml" / "configs"
    res1 = train_pass1_cells(
        data_yaml=cfg_dir / "framesense_cells.yaml",
        model_cfg=cfg_dir / "yolo11n-p2.yaml",
        project=tmp_path / "runs",
        epochs=5,
        batch=4,
        yolo_factory=_StubYOLO,
    )
    assert res1["pass"] == "pass1_cells"
    assert res1["imgsz"] == 1280
    assert res1["nc"] == 8
    assert res1["onnx_path"] == str(tmp_path / "1280.onnx")
    assert res1["metrics"]["metrics/mAP50(B)"] == pytest.approx(0.91)

    # Pass 3 uses framesense_issues.yaml (nc=6) with yolo11n-p2.yaml (nc=8) and MUST succeed
    res3 = train_pass3_issues(
        data_yaml=cfg_dir / "framesense_issues.yaml",
        model_cfg=cfg_dir / "yolo11n-p2.yaml",
        project=tmp_path / "runs",
        epochs=5,
        batch=8,
        yolo_factory=_StubYOLO,
    )
    assert res3["pass"] == "pass3_issues"
    assert res3["imgsz"] == 640
    assert res3["nc"] == 6
    assert res3["onnx_path"] == str(tmp_path / "640.onnx")

    export_calls = [c for c in calls if c["event"] == "export"]
    assert len(export_calls) == 2
    assert all(c["format"] == "onnx" and c["opset"] == 17 and c["simplify"] is True for c in export_calls)

    # Broken dataset YAML (len(names) != nc) must fail validation
    bad_yaml = tmp_path / "bad_issues.yaml"
    bad_yaml.write_text(
        yaml.safe_dump({"path": "data/x", "nc": 6, "names": {0: "varroa_mite"}, "imgsz": 640}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="len\\(names\\)"):
        train_pass3_issues(
            data_yaml=bad_yaml,
            model_cfg=cfg_dir / "yolo11n-p2.yaml",
            yolo_factory=_StubYOLO,
        )


def test_parse_box_explicit_normalized_flag() -> None:
    assert _parse_box_to_xyxy_px(
        {"class_id": 0, "x1": 0, "y1": 0, "x2": 1, "y2": 1, "normalized": False},
        width=1200,
        height=1200,
    ) == (0, 0.0, 0.0, 1.0, 1.0)
    assert _parse_box_to_xyxy_px(
        {"class_id": 0, "x1": 0, "y1": 0, "x2": 1, "y2": 1, "normalized": True},
        width=1200,
        height=1200,
    ) == (0, 0.0, 0.0, 1200.0, 1200.0)
    assert _parse_box_to_xyxy_px(
        {"class_id": 1, "cx": 0.5, "cy": 0.5, "w": 1.0, "h": 1.0, "normalized": False},
        width=1200,
        height=1200,
    ) == (1, 0.0, 0.0, 1.0, 1.0)
    assert _parse_box_to_xyxy_px(
        {"class_id": 1, "cx": 100, "cy": 200, "w": 20, "h": 40},
        width=1200,
        height=1200,
    ) == (1, 90.0, 180.0, 110.0, 220.0)

