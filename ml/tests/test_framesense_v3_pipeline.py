"""
Comprehensive unit & contract test suite for FrameSense 3-Pass Core Engine (PRD-15).
Covers:
  - Canonical taxonomy & alias normalization (`framesense_schema.py`)
  - Input validation & zero-fabrication defaults
  - Mode A (<1600px) skipping Pass 3, suppressing eggs, tagging INSUFFICIENT_RESOLUTION
  - Mode B (>=1600px) Hybrid Raw + Tile-Local CLAHE SAHI, tile pruning, 2560px cap & WBF
  - Inscribed-ellipse occlusion mask, Voronoi cell area, 100.0%-summed percentages & brood solidity
  - Mode B egg parallax cone suppression
  - 6.5s deadline guard & 4.0s CLAHE cutoff with deterministic injected clock
  - `iot_edge_runner.py` zero global CLAHE contamination on Pass 1 / Pass 2
  - 3-layer JPEG overlay <= 400 KB
  - `to_api_dict()` & `to_vision_observation_kwargs()` -> `VisionObservation` hand-off
"""

from __future__ import annotations

import math
from typing import List

import numpy as np
import pytest

from ml.beehealth_ai.beehealth.framesense_schema import (
    LEGACY_COMB_CLASS_ALIASES,
    PASS1_COMB_CLASSES,
    PASS2_BEE_CLASSES,
    PASS2_CASTE_CLASSES,
    PASS3_ISSUE_CLASSES,
    normalize_comb_class,
    normalize_issue_class,
)
from ml.beehealth_ai.beehealth.framesense_v3 import (
    FrameSenseV3Config,
    FrameSenseV3Pipeline,
    compute_bee_occlusion_mask,
    weighted_boxes_fusion,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
)
from ml.beehealth_ai.beehealth.scientific_metrics import compute_wilson_ci_95
from ml.fusion.multimodal_fusion import VisionObservation


def _make_synthetic_comb(h: int, w: int, seed: int = 11) -> np.ndarray:
    """Create textured golden-amber beeswax frame passing `segment_comb_area` & optical checks."""
    rng = np.random.default_rng(seed)
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:, :, 0] = rng.integers(150, 215, size=(h, w), dtype=np.uint8)
    img[:, :, 1] = rng.integers(105, 160, size=(h, w), dtype=np.uint8)
    img[:, :, 2] = rng.integers(32, 68, size=(h, w), dtype=np.uint8)
    # Dark cell centers for hexagonal texture / Tenengrad sharpness
    img[::12, ::12] = (38, 28, 16)
    return img


# ---------------------------------------------------------------------------
# 1. Canonical Schema & Alias Normalization
# ---------------------------------------------------------------------------


def test_canonical_schema_exports_and_alias_normalization() -> None:
    assert PASS1_COMB_CLASSES == (
        "capped_worker_brood",
        "capped_honey",
        "larvae",
        "nectar",
        "eggs",
        "bee_bread",
        "drone_brood",
        "empty_cell",
    )
    assert PASS2_BEE_CLASSES == ("adult_bee",)
    assert PASS2_CASTE_CLASSES == ("worker_bee", "drone_bee", "queen_bee")
    assert PASS3_ISSUE_CLASSES == (
        "varroa_mite",
        "deformed_wing_bee",
        "abnormal_larva",
        "queen_cup",
        "capped_queen_cell",
        "queen_bee",
    )

    expected_aliases = {
        "open_larvae": "larvae",
        "bee_bread_pollen": "bee_bread",
        "worker_brood": "capped_worker_brood",
        "larva": "larvae",
        "empty": "empty_cell",
        "healthy_capped_brood": "capped_worker_brood",
        "healthy_larva": "larvae",
        "pollen_cell": "bee_bread",
        "nectar_honey_cell": "nectar",
        "egg": "eggs",
    }
    for alias, canonical in expected_aliases.items():
        assert LEGACY_COMB_CLASS_ALIASES[alias] == canonical
        assert normalize_comb_class(f"  {alias.upper()} ") == canonical

    assert normalize_comb_class("unknown_mystery_cell", default="empty_cell") == "empty_cell"
    assert normalize_comb_class("unknown_mystery_cell", default=None) is None
    with pytest.raises(ValueError, match="Unknown Pass 1 comb class"):
        normalize_comb_class("plastic_foundation")

    assert normalize_issue_class("suspected_disease_cell") == "abnormal_larva"
    assert normalize_issue_class("queen_cell") == "capped_queen_cell"
    assert normalize_issue_class("queen") == "queen_bee"
    with pytest.raises(ValueError, match="Unknown Pass 3 issue class"):
        normalize_issue_class("honey_jar")


# ---------------------------------------------------------------------------
# 2. Input Validation & Zero-Fabrication Defaults
# ---------------------------------------------------------------------------


def test_input_validation_and_zero_fabrication() -> None:
    pipe = FrameSenseV3Pipeline()

    with pytest.raises(ValueError, match="uint8"):
        pipe.run(np.zeros((100, 100, 3), dtype=np.float32))
    with pytest.raises(ValueError, match="non-finite"):
        bad = np.zeros((100, 100, 3), dtype=np.float32)
        bad[0, 0, 0] = np.nan
        pipe.run(bad)
    with pytest.raises(ValueError, match="shape"):
        pipe.run(np.zeros((100, 100), dtype=np.uint8))
    with pytest.raises(ValueError, match="positive"):
        pipe.run(np.zeros((0, 100, 3), dtype=np.uint8))
    with pytest.raises(ValueError, match="force_mode"):
        pipe.run(_make_synthetic_comb(400, 600), force_mode="mode_z")  # type: ignore[arg-type]

    # Zero-fabrication when all callbacks are None
    res = pipe.run(_make_synthetic_comb(400, 600))
    assert res.adult_bee_count == 0
    assert res.detected_cells == 0
    assert res.issue_detections == []
    assert all(v == 0.0 for v in res.visible_area_percentages.values())
    assert round(sum(res.frame_area_percentages.values()), 1) == 100.0


# ---------------------------------------------------------------------------
# 3. Mode A (<1600px): Skip Pass 3, Suppress Eggs, Raw RGB Isolation
# ---------------------------------------------------------------------------


def test_mode_a_skips_pass3_suppresses_eggs_and_preserves_raw_rgb() -> None:
    frame = _make_synthetic_comb(800, 1200, seed=3)
    seen_bee_rgb: List[np.ndarray] = []
    seen_cell_rgb: List[np.ndarray] = []
    issue_calls = 0

    def bee_cb(rgb: np.ndarray) -> List[dict]:
        seen_bee_rgb.append(rgb.copy())
        return [{"x1": 100, "y1": 100, "x2": 180, "y2": 220, "confidence": 0.91}]

    def cell_cb(rgb: np.ndarray) -> List[dict]:
        seen_cell_rgb.append(rgb.copy())
        return [
            {"cx": 600, "cy": 400, "cell_class": "egg", "confidence": 0.85},
            {"cx": 640, "cy": 400, "cell_class": "worker_brood", "confidence": 0.92},
            {"cx": 680, "cy": 400, "cell_class": "open_larvae", "confidence": 0.88},
        ]

    def issue_cb(_tile: np.ndarray) -> List[dict]:
        nonlocal issue_calls
        issue_calls += 1
        return [{"x1": 10, "y1": 10, "x2": 40, "y2": 40, "class_name": "varroa_mite", "confidence": 0.9}]

    pipe = FrameSenseV3Pipeline(
        bee_detector=bee_cb,
        cell_detector=cell_cb,
        issue_detector=issue_cb,
    )
    res = pipe.run(frame, return_overlay=True)

    assert res.resolution_mode == "standard"
    assert res.pipeline_mode == "mode_a"
    assert issue_calls == 0
    assert res.pass3_skipped_reason == "INSUFFICIENT_RESOLUTION"
    assert res.target_status == {
        "varroa_mite": "INSUFFICIENT_RESOLUTION",
        "eggs": "INSUFFICIENT_RESOLUTION",
        "abnormal_larva": "INSUFFICIENT_RESOLUTION",
    }
    assert res.eggs_suppressed_mode_a == 1
    assert res.cell_counts["eggs"] == 0
    assert res.cell_counts["capped_worker_brood"] == 1
    assert res.cell_counts["larvae"] == 1
    assert round(sum(res.visible_area_percentages.values()), 1) == 100.0
    assert round(sum(res.frame_area_percentages.values()), 1) == 100.0

    # Strict zero-CLAHE raw RGB guarantee for Pass 1 & Pass 2
    assert len(seen_bee_rgb) == 1 and np.array_equal(seen_bee_rgb[0], frame)
    assert len(seen_cell_rgb) == 1 and np.array_equal(seen_cell_rgb[0], frame)

    # Overlay JPEG <= 400 KB
    assert res.overlay_jpeg_bytes is not None
    assert res.overlay_jpeg_bytes.startswith(b"\xff\xd8")
    assert len(res.overlay_jpeg_bytes) <= 400 * 1024


# ---------------------------------------------------------------------------
# 4. Mode B (>=1600px): Hybrid Raw+CLAHE SAHI, Tile Pruning, 2560 Cap & WBF
# ---------------------------------------------------------------------------


def test_mode_b_hybrid_sahi_tile_pruning_and_wbf_merge() -> None:
    # Build 2000x3200 image -> tests 2560px working cap!
    # Left half bright blue sky (not comb), right half textured golden comb -> tests tile pruning!
    frame = np.full((2000, 3200, 3), (60, 140, 240), dtype=np.uint8)
    frame[:, 1800:, :] = _make_synthetic_comb(2000, 1400, seed=17)

    seen_tiles: List[np.ndarray] = []

    def bee_cb(_rgb: np.ndarray) -> List[dict]:
        # 50 bees inside comb region
        return [
            {
                "x1": 2000 + (i % 10) * 90,
                "y1": 200 + (i // 10) * 180,
                "x2": 2040 + (i % 10) * 90,
                "y2": 260 + (i // 10) * 180,
                "confidence": 0.9,
            }
            for i in range(50)
        ]

    def issue_cb(tile: np.ndarray) -> List[dict]:
        seen_tiles.append(tile)
        # Emit slightly shifted varroa box only on the single tile covering center-right comb
        # so raw and CLAHE views produce two overlapping detections that WBF must fuse!
        call_idx = len(seen_tiles)
        if call_idx == 1:
            return [{"x1": 100, "y1": 100, "x2": 140, "y2": 140, "class_name": "varroa_mite", "confidence": 0.70}]
        if call_idx == 2:
            # Slightly shifted CLAHE detection (high IoU with raw box)
            return [{"x1": 104, "y1": 102, "x2": 144, "y2": 142, "class_name": "varroa_mite", "confidence": 0.90}]
        return []

    tick = [0.0]

    def fake_clock() -> float:
        tick[0] += 0.001
        return tick[0]

    pipe = FrameSenseV3Pipeline(
        bee_detector=bee_cb,
        issue_detector=issue_cb,
        clock_fn=fake_clock,
    )
    res = pipe.run(frame, return_overlay=True)

    assert res.resolution_mode == "hd"
    assert res.pipeline_mode == "mode_b"
    assert res.working_width == 2560
    assert res.working_height == 1600
    assert res.target_status == {
        "varroa_mite": "evaluated",
        "eggs": "evaluated",
        "abnormal_larva": "evaluated",
    }
    assert res.tiles_pruned > 0
    assert res.tiles_processed > 0
    # Verify both raw and CLAHE tiles were passed for the first surviving tile
    assert len(seen_tiles) == res.tiles_processed * 2
    assert not np.array_equal(seen_tiles[0], seen_tiles[1])

    # WBF fused raw+CLAHE varroa detection into a SINGLE box with source_branch="wbf_raw_clahe"
    assert res.issue_counts["varroa_mite"] == 1
    fused = res.issue_detections[0]
    assert fused["class_name"] == "varroa_mite"
    assert fused["source_branch"] == "wbf_raw_clahe"
    assert all(0.0 <= coord <= 1.0 for coord in fused["bbox_norm"])
    assert 0.70 < fused["calibrated_conf"] < 0.90

    # Wilson 95% CI matches scientific_metrics directly
    expected_ci = compute_wilson_ci_95(1, 50)
    assert res.varroa_per_100_bees == pytest.approx(2.0, abs=0.01)
    assert res.varroa_wilson_95_ci == expected_ci
    assert res.ipm_tier == "caution"

    assert res.overlay_jpeg_bytes is not None
    assert res.overlay_jpeg_bytes.startswith(b"\xff\xd8")
    assert len(res.overlay_jpeg_bytes) <= 400 * 1024


def test_wbf_clips_and_fuses_weighted_coords() -> None:
    fused = weighted_boxes_fusion(
        [
            {"class_name": "varroa_mite", "bbox_norm": [0.10, 0.20, 0.20, 0.30], "calibrated_conf": 0.60, "source_branch": "raw"},
            {"class_name": "varroa_mite", "bbox_norm": [0.11, 0.20, 0.21, 0.30], "calibrated_conf": 0.90, "source_branch": "clahe"},
            # Box below skip_box_thr should be dropped
            {"class_name": "varroa_mite", "bbox_norm": [0.50, 0.50, 0.60, 0.60], "calibrated_conf": 0.10, "source_branch": "raw"},
        ],
        iou_thr=0.45,
        skip_box_thr=0.25,
    )
    assert len(fused) == 1
    assert fused[0]["source_branch"] == "wbf_raw_clahe"
    # varroa_mite weights: raw=0.35, clahe=0.65 -> CLAHE pulls box closer to 0.11
    assert fused[0]["bbox_norm"][0] > 0.105
    expected_conf = (0.35 * 0.60 + 0.65 * 0.90) / (0.35 + 0.65)
    assert fused[0]["calibrated_conf"] == pytest.approx(expected_conf, abs=1e-4)


# ---------------------------------------------------------------------------
# 5. Occlusion Mask, Voronoi Cell Math, Brood Solidity & Egg Parallax Cone
# ---------------------------------------------------------------------------


def test_inscribed_ellipse_occlusion_mask_geometry() -> None:
    mask = compute_bee_occlusion_mask((200, 200), [(50.0, 50.0, 150.0, 150.0)])
    # Center inside ellipse; corners strictly outside ellipse!
    assert bool(mask[100, 100]) is True
    assert bool(mask[51, 51]) is False
    assert bool(mask[149, 149]) is False
    # Exact area approximation: pi * rx * ry = pi * 45 * 45 ~= 6362
    assert abs(int(np.sum(mask)) - math.pi * 45.0 * 45.0) < 120.0


def test_occlusion_corrected_math_and_brood_solidity_invariant() -> None:
    frame = _make_synthetic_comb(1200, 1800, seed=5)

    # Regular grid of brood + empty + honey + drone cells around center (pitch = 44px -> 8.98 px/mm)
    pitch = 44.0
    cells: List[dict] = []
    for r in range(6):
        for c in range(6):
            cx = 720.0 + c * pitch
            cy = 440.0 + r * pitch
            if r < 4 and c < 5:
                cls = "capped_worker_brood"
            elif r == 3 and c == 5:
                cls = "empty_cell"
            elif r == 4 and c < 3:
                cls = "drone_brood"
            elif r == 4:
                cls = "bee_bread_pollen"
            else:
                cls = "capped_honey"
            cells.append({"cx": cx, "cy": cy, "cell_class": cls, "confidence": 0.9})

    # Place one egg inside central 30% cone and one egg far in corner (should be suppressed!)
    cells.append({"cx": 900.0, "cy": 600.0, "cell_class": "eggs", "confidence": 0.85})
    cells.append({"cx": 100.0, "cy": 100.0, "cell_class": "eggs", "confidence": 0.85})

    # Extra empty cell sitting right under a bee box -> must be dropped & NOT lower brood solidity!
    occluded_empty = {"cx": 940.0, "cy": 500.0, "cell_class": "empty_cell", "confidence": 0.9}
    cells_with_occluded = list(cells) + [occluded_empty]

    def bee_cb(_rgb: np.ndarray) -> List[dict]:
        return [{"x1": 920.0, "y1": 480.0, "x2": 960.0, "y2": 520.0, "confidence": 0.92}]

    pipe_no_bee = FrameSenseV3Pipeline(cell_detector=lambda _rgb: cells)
    pipe_with_bee = FrameSenseV3Pipeline(bee_detector=bee_cb, cell_detector=lambda _rgb: cells_with_occluded)

    r_clean = pipe_no_bee.run(frame)
    r_occ = pipe_with_bee.run(frame)

    # Check exact Voronoi area formula
    expected_a_cell = (math.sqrt(3.0) / 2.0) * (r_clean.pitch_px ** 2)
    assert r_clean.cell_area_px2 == pytest.approx(expected_a_cell, rel=1e-4)
    assert r_clean.visible_cells == max(0, r_clean.total_frame_cells - r_clean.bee_occluded_cells)
    assert r_occ.visible_cells == max(0, r_occ.total_frame_cells - r_occ.bee_occluded_cells)

    # Both percentage dictionaries sum strictly to 100.0
    assert round(sum(r_clean.visible_area_percentages.values()), 1) == 100.0
    assert round(sum(r_clean.frame_area_percentages.values()), 1) == 100.0
    assert round(sum(r_occ.visible_area_percentages.values()), 1) == 100.0
    assert round(sum(r_occ.frame_area_percentages.values()), 1) == 100.0
    assert len(r_occ.visible_area_percentages) == 8
    assert len(r_occ.frame_area_percentages) == 10

    # Bee occluded the extra empty cell cleanly, so brood solidity matches clean unoccluded frame!
    assert r_occ.occluded_dropped_cells >= 1
    assert r_occ.brood_solidity_pct is not None
    assert r_clean.brood_solidity_pct is not None
    assert r_occ.brood_solidity_pct == r_clean.brood_solidity_pct

    # Corner egg outside central parallax cone suppressed in Mode B
    assert r_clean.eggs_outside_parallax_suppressed == 1
    assert r_clean.cell_counts["eggs"] == 1
    assert r_clean.drone_brood_pct == r_clean.visible_area_percentages["drone_brood"]
    assert r_clean.brood_to_food_ratio is not None and r_clean.brood_to_food_ratio > 0.0


# ---------------------------------------------------------------------------
# 6. Deadline Guard (4.0s CLAHE cutoff & 6.5s Hard Stop)
# ---------------------------------------------------------------------------


def test_pass3_deadline_fallback_skips_clahe_and_stops_cleanly() -> None:
    frame = _make_synthetic_comb(1600, 1800, seed=21)
    now = [0.0]

    def fake_clock() -> float:
        return now[0]

    call_count = 0

    def slow_issue_detector(_tile: np.ndarray) -> List[dict]:
        nonlocal call_count
        call_count += 1
        # Tile 1 raw jumps past 4.0s -> skips CLAHE view!
        if call_count == 1:
            now[0] = 4.5
        # Tile 2 raw jumps past 6.5s -> stops remaining tiles immediately!
        elif call_count == 2:
            now[0] = 6.8
        return []

    pipe = FrameSenseV3Pipeline(
        config=FrameSenseV3Config(server_deadline_s=6.5, pass3_clahe_cutoff_s=4.0),
        issue_detector=slow_issue_detector,
        clock_fn=fake_clock,
    )
    res = pipe.run(frame)

    assert res.deadline_triggered is True
    assert res.pass3_status == "partial_timeout"
    assert res.clahe_tiles_skipped_budget >= 1
    assert res.tiles_processed < res.tiles_total


# ---------------------------------------------------------------------------
# 7. iot_edge_runner.py Zero Global CLAHE Contamination
# ---------------------------------------------------------------------------


def test_iot_edge_runner_does_not_contaminate_raw_comb_with_global_clahe() -> None:
    comb = _make_synthetic_comb(640, 640, seed=9)
    orig_copy = comb.copy()

    seen_detector_tiles: List[np.ndarray] = []
    seen_path_rgb: List[np.ndarray] = []
    seen_seg_rgb: List[np.ndarray] = []

    def fake_detector(tile: np.ndarray) -> List[DetectionBox]:
        seen_detector_tiles.append(tile.copy())
        if len(seen_detector_tiles) == 1:
            # Raw tile pass emits bee_body
            return [DetectionBox(10.0, 10.0, 60.0, 60.0, 0.90, 0, "bee_body")]
        # CLAHE tile pass emits BOTH a bee_body (must be ignored!) and a pest (accepted!)
        return [
            DetectionBox(200.0, 200.0, 260.0, 260.0, 0.95, 0, "bee_body"),
            DetectionBox(300.0, 300.0, 330.0, 330.0, 0.88, 2, "small_hive_beetle"),
        ]

    def fake_path(rgb: np.ndarray) -> dict[str, float]:
        seen_path_rgb.append(rgb.copy())
        return {"varroa_visible": 0.0}

    def fake_seg(rgb: np.ndarray) -> np.ndarray:
        seen_seg_rgb.append(rgb.copy())
        return np.zeros(rgb.shape[:2], dtype=np.uint8)

    runner = IoTEdgeRunner(
        cfg=EdgeRunnerConfig(enable_clahe=True, active_learning_log_path=None),
        entrance_detector=fake_detector,
        pathology_classifier=fake_path,
        brood_segmenter=fake_seg,
    )
    res = runner.run_comb_inspection("HIVE-CLAHE-01", comb, timestamp_s=1700000000.0, soc_temp_c=55.0)

    # Caller input never mutated
    assert np.array_equal(comb, orig_copy)
    # Pass 1 / pathology / brood segmentation received strictly raw RGB
    assert len(seen_path_rgb) == 1 and np.array_equal(seen_path_rgb[0], orig_copy)
    assert len(seen_seg_rgb) == 1 and np.array_equal(seen_seg_rgb[0], orig_copy)
    # First tile pass received strictly raw RGB; second tile pass received tile-local CLAHE
    assert len(seen_detector_tiles) == 2
    assert np.array_equal(seen_detector_tiles[0], orig_copy)
    assert not np.array_equal(seen_detector_tiles[1], orig_copy)
    # bee_body from CLAHE tile was filtered out; small_hive_beetle from CLAHE tile was kept!
    det_names = [d.class_name for d in res.detections]
    assert det_names.count("bee_body") == 1
    assert det_names.count("small_hive_beetle") == 1


# ---------------------------------------------------------------------------
# 8. to_api_dict() & VisionObservation Contract Verification
# ---------------------------------------------------------------------------


def test_api_dict_and_vision_observation_contracts() -> None:
    frame = _make_synthetic_comb(1600, 2000, seed=13)
    pipe = FrameSenseV3Pipeline(
        bee_detector=lambda _rgb: [{"x1": 400, "y1": 400, "x2": 460, "y2": 490, "confidence": 0.9}],
        cell_detector=lambda _rgb: [
            {"cx": 900, "cy": 700, "cell_class": "capped_worker_brood", "confidence": 0.95},
            {"cx": 945, "cy": 700, "cell_class": "drone_brood", "confidence": 0.88},
            {"cx": 990, "cy": 700, "cell_class": "larvae", "confidence": 0.87},
            {"cx": 1035, "cy": 700, "cell_class": "bee_bread", "confidence": 0.91},
        ],
        issue_detector=lambda _tile: [
            {"x1": 50, "y1": 50, "x2": 90, "y2": 90, "class_name": "queen_bee", "confidence": 0.89}
        ],
    )
    res = pipe.run(frame, return_overlay=True)
    api = res.to_api_dict()

    for required_key in (
        "pipeline_mode",
        "resolution_mode",
        "optical_gate",
        "pass1_comb",
        "pass2_bees",
        "pass3_issues",
        "target_status",
        "scientific_metrics",
        "pass_timings_ms",
        "schema_version",
        "cell_accounting",
        "bee_census",
        "pass3_detections",
        "clinical_disclosure",
    ):
        assert required_key in api, f"Missing API key: {required_key}"

    assert api["pipeline_mode"] == "mode_b"
    assert api["resolution_mode"] == "hd"
    assert api["overlay"]["bytes_len"] <= 400 * 1024

    obs_kwargs = res.to_vision_observation_kwargs()
    assert "drone_brood_pct" in obs_kwargs
    assert "readable_comb_pct" in obs_kwargs
    obs = VisionObservation(**obs_kwargs)
    assert obs.drone_brood_pct == pytest.approx(res.drone_brood_pct, abs=0.1)
    assert obs.readable_comb_pct == pytest.approx(res.readable_comb_pct, abs=0.1)
    assert obs.queen_status == "queen_confirmed_visual"
    assert obs.queen_confirmed_prob is not None and obs.queen_confirmed_prob >= 0.8
