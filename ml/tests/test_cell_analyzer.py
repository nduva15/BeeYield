"""
Pytest Unit & Integration Suite for FrameSense Layer-2 Hexagonal Cell Analyzer
(FS-CELL-v3.0).

Covers:
1. Stage-1 bee occlusion masking:
   - 10% inward shrinking of bee_body, drone_bee, queen_bee, and queen_cell
   - Ignoring non-occluding Stage-1 classes (ant, small_hive_beetle, pollen)
   - Removing occluded cell centers while keeping adjacent clear comb cells
2. O(N) spatial-hash center-distance NMS:
   - Collapsing duplicate SAHI overlap candidates within 0.55 * median_diameter
     to the highest-confidence center
   - Preserving neighboring hexagonal cells and scaling cleanly to 2,000+ cells
3. Hexagonal lattice neighbor consistency filter:
   - Retaining natural KTBH/Log transition cells within [0.75, 1.35] * pitch
   - Rejecting isolated wooden top-bar / hive-wall false positives (0 or 1 neighbor)
4. 1.45x context-padded 64x64 cropping, mini-batching & ONNX wrapper:
   - Interior and border-padded (114-gray) 64x64 native extraction
   - Batched inference chunk sizes, Pi 4 central-cell prioritization cap,
     clinical sub-label scoping, and per-class Temperature Scaling
5. Resolution-aware & egg parallax-cone masking + framesense_dots.py hand-off:
   - Macro (>=8.0 px/mm) keeps central eggs and masks edge-parallax eggs
   - Mid-res (6.0 px/mm) blocks eggs, allows larvae & disease lesions
   - Full-frame (4.0 px/mm) blocks eggs, larvae & lesions, keeps capped brood
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from types import SimpleNamespace
from typing import Any, List, Optional, Tuple
import numpy as np
import pytest

from ml.beehealth_ai.beehealth.cell_analyzer import (
    CELL_CLASS_NAMES,
    CELL_CLASS_TO_IDX,
    CellAnalyzerConfig,
    CombCellAnalyzer,
    RawCellCandidate,
    center_distance_nms,
    extract_context_cell_crop,
    filter_bee_occluded_cells,
    filter_hexagonal_lattice_consistency,
    shrink_occluding_bee_boxes,
    wrap_onnx_cell_batch_classifier,
)
from ml.beehealth_ai.beehealth.framesense import (
    FrameSenseResult,
    aggregate_framesense_inspection,
    analyze_frame_sense,
)
from ml.beehealth_ai.beehealth.framesense_dots import (
    CellPrediction,
    SCUTELLATA_CELL_PITCH_MM,
    build_framesense_dots,
    compute_brood_solidity_from_dots,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    generate_sahi_tiles,
)


def _make_hex_grid(
    origin_x: float,
    origin_y: float,
    rows: int,
    cols: int,
    pitch: float,
    radius_px: Optional[float] = None,
    score: float = 0.92,
) -> List[RawCellCandidate]:
    r = radius_px if radius_px is not None else pitch * 0.5
    row_step = pitch * math.sqrt(3.0) / 2.0
    cells: List[RawCellCandidate] = []
    for row in range(rows):
        cy = origin_y + row * row_step
        x_off = (pitch * 0.5) if (row % 2 == 1) else 0.0
        for col in range(cols):
            cx = origin_x + x_off + col * pitch
            cells.append(RawCellCandidate(cx=cx, cy=cy, radius_px=r, score=score))
    return cells


# ===========================================================================
# 1. Stage-1 Bee Occlusion Masking
# ===========================================================================


class TestStage1BeeOcclusionMasking:
    def test_shrinks_only_occluding_classes_inward_by_ten_percent(self) -> None:
        boxes = [
            DetectionBox(100.0, 200.0, 200.0, 300.0, 0.94, 0, "bee_body"),
            DetectionBox(300.0, 100.0, 420.0, 200.0, 0.91, 1, "queen_bee"),
            DetectionBox(500.0, 100.0, 560.0, 160.0, 0.88, 2, "drone_bee"),
            DetectionBox(600.0, 100.0, 640.0, 160.0, 0.85, 3, "queen_cell"),
            # Non-occluding small targets must NOT mask comb cells
            DetectionBox(10.0, 10.0, 30.0, 30.0, 0.90, 4, "corbicular_pollen"),
            DetectionBox(40.0, 40.0, 60.0, 60.0, 0.89, 6, "ant"),
        ]
        shrunk = shrink_occluding_bee_boxes(boxes, shrink_ratio=0.10)
        assert len(shrunk) == 4
        # 100x100 bee_body shrunk 5% per side -> (105, 205, 195, 295)
        assert shrunk[0] == pytest.approx((105.0, 205.0, 195.0, 295.0))
        # 120x100 queen_bee shrunk 6 px horizontally, 5 px vertically
        assert shrunk[1] == pytest.approx((306.0, 105.0, 414.0, 195.0))

    def test_filters_occluded_cells_and_keeps_adjacent_clear_cells(self) -> None:
        bee = DetectionBox(100.0, 200.0, 200.0, 300.0, 0.93, 0, "bee_body")
        shrunk = shrink_occluding_bee_boxes([bee], shrink_ratio=0.10)

        # With radius=20, 0.20*radius = 4 px overlap margin -> box spans [101..199, 201..299]
        inside_center = RawCellCandidate(cx=150.0, cy=250.0, radius_px=20.0, score=0.90)
        edge_penetrating = RawCellCandidate(cx=102.0, cy=250.0, radius_px=20.0, score=0.91)
        adjacent_clear = RawCellCandidate(cx=88.0, cy=250.0, radius_px=20.0, score=0.89)
        far_clear = RawCellCandidate(cx=350.0, cy=250.0, radius_px=20.0, score=0.87)

        kept = filter_bee_occluded_cells(
            [inside_center, edge_penetrating, adjacent_clear, far_clear], shrunk
        )
        kept_xs = [c.cx for c in kept]
        assert kept_xs == [88.0, 350.0]


# ===========================================================================
# 2. O(N) Spatial-Hash Center-Distance NMS
# ===========================================================================


class TestSpatialHashCenterDistanceNMS:
    def test_merges_sahi_overlap_duplicates_keeping_highest_score(self) -> None:
        # radius=25 -> diameter=50 -> min_dist = 0.55 * 50 = 27.5 px
        low_dup = RawCellCandidate(cx=200.0, cy=200.0, radius_px=25.0, score=0.71)
        high_dup = RawCellCandidate(cx=212.0, cy=206.0, radius_px=25.0, score=0.96)  # dist=13.4 < 27.5
        mid_dup = RawCellCandidate(cx=205.0, cy=196.0, radius_px=25.0, score=0.82)   # dist=12.2 < 27.5
        neighbor = RawCellCandidate(cx=260.0, cy=200.0, radius_px=25.0, score=0.85)  # dist=48.4 > 27.5

        kept, median_diam = center_distance_nms(
            [low_dup, high_dup, mid_dup, neighbor], diameter_ratio=0.55
        )
        assert len(kept) == 2
        assert median_diam == pytest.approx(50.0, abs=0.1)
        assert kept[0].score == pytest.approx(0.96)
        assert kept[0].cx == pytest.approx(212.0)
        assert kept[1].cx == pytest.approx(260.0)

    def test_handles_large_2400_cell_frame_cleanly(self) -> None:
        # 40 x 30 = 1,200 true cells duplicated once with 5 px SAHI jitter -> 2,400 inputs
        grid = _make_hex_grid(100.0, 100.0, rows=30, cols=40, pitch=30.0, score=0.92)
        jittered = [
            RawCellCandidate(cx=c.cx + 4.0, cy=c.cy - 3.0, radius_px=c.radius_px, score=0.78)
            for c in grid
        ]
        kept, median_diam = center_distance_nms(grid + jittered, diameter_ratio=0.55)
        assert len(kept) == 1200
        assert median_diam == pytest.approx(30.0, abs=0.1)


# ===========================================================================
# 3. Hexagonal Lattice Neighbor Consistency Filter
# ===========================================================================


class TestHexagonalLatticeFilter:
    def test_rejects_isolated_top_bar_false_positives_and_keeps_ktbh_transition(self) -> None:
        pitch = 49.0
        # 5x5 valid comb patch (every cell has >= 2 neighbors at ~49 px)
        valid_comb = _make_hex_grid(200.0, 200.0, rows=5, cols=5, pitch=pitch)
        # Slightly wider drone/transition cell on natural KTBH comb (dist ~60 px <= 1.35 * 49 = 66.15)
        transition_cell = RawCellCandidate(
            cx=valid_comb[-1].cx + 58.0,
            cy=valid_comb[-1].cy - 10.0,
            radius_px=28.0,
            score=0.87,
        )
        # Isolated wooden top-bar false positive (0 neighbors)
        isolated_fp = RawCellCandidate(cx=35.0, cy=35.0, radius_px=24.5, score=0.91)
        # Isolated pair on hive wall (each has only 1 neighbor < min_neighbors=2)
        wall_fp_a = RawCellCandidate(cx=900.0, cy=50.0, radius_px=24.5, score=0.89)
        wall_fp_b = RawCellCandidate(cx=948.0, cy=50.0, radius_px=24.5, score=0.88)

        filtered = filter_hexagonal_lattice_consistency(
            valid_comb + [transition_cell, isolated_fp, wall_fp_a, wall_fp_b],
            median_pitch_px=pitch,
            min_neighbors=2,
            pitch_min_ratio=0.75,
            pitch_max_ratio=1.35,
        )
        filtered_coords = {(round(c.cx, 1), round(c.cy, 1)) for c in filtered}
        assert len(filtered) == len(valid_comb) + 1
        assert (35.0, 35.0) not in filtered_coords
        assert (900.0, 50.0) not in filtered_coords
        assert (948.0, 50.0) not in filtered_coords
        assert (round(transition_cell.cx, 1), round(transition_cell.cy, 1)) in filtered_coords


# ===========================================================================
# 4. 1.45x Context-Padded 64x64 Cropping, Batching & ONNX Wrapper
# ===========================================================================


class TestContextCroppingBatchingAndOnnxWrapper:
    def test_extract_context_crop_handles_interior_and_border_padding(self) -> None:
        img = np.full((200, 200, 3), 210, dtype=np.uint8)
        img[80:120, 80:120, 0] = 250

        interior = extract_context_cell_crop(
            img, cx=100.0, cy=100.0, radius_px=20.0, context_scale=1.45, out_size=64
        )
        assert interior.shape == (64, 64, 3)
        assert interior.dtype == np.uint8
        assert float(np.mean(interior[20:44, 20:44, 0])) > 235.0

        # Border cell at (2, 2): out-of-bounds top-left padded with 114-gray
        border = extract_context_cell_crop(
            img, cx=2.0, cy=2.0, radius_px=20.0, context_scale=1.45, out_size=64
        )
        assert border.shape == (64, 64, 3)
        assert int(border[0, 0, 0]) == 114
        assert int(border[60, 60, 0]) == 210

    def test_batched_classification_respects_batch_size_and_central_cap(self) -> None:
        comb = np.full((600, 600, 3), 120, dtype=np.uint8)
        # 6 x 7 = 42 cells on a single <=640 tile
        grid = _make_hex_grid(120.0, 120.0, rows=6, cols=7, pitch=49.0)
        seen_batch_shapes: List[Tuple[int, ...]] = []

        def mock_detector(_tile: np.ndarray) -> List[RawCellCandidate]:
            return list(grid)

        def mock_classifier(
            batch: np.ndarray,
        ) -> Tuple[np.ndarray, Optional[List[Optional[str]]]]:
            seen_batch_shapes.append(batch.shape)
            n = batch.shape[0]
            probs = np.full((n, len(CELL_CLASS_NAMES)), 0.01, dtype=np.float64)
            probs[:, CELL_CLASS_TO_IDX["healthy_capped_brood"]] = 0.94
            # Provide an auxiliary sub-label; analyzer must strip it for non-egg/non-disease classes
            return probs, ["should_be_stripped"] * n

        # 1. Full pass with batch_size=16 -> chunks [16, 16, 10]
        analyzer_full = CombCellAnalyzer(
            cfg=CellAnalyzerConfig(batch_size=16, max_cells_to_classify=None),
            cell_tile_detector=mock_detector,
            cell_batch_classifier=mock_classifier,
        )
        rep_full = analyzer_full.analyze(comb)
        assert rep_full.classified_count == 42
        assert seen_batch_shapes == [(16, 64, 64, 3), (16, 64, 64, 3), (10, 64, 64, 3)]
        assert all(c.sub_label is None for c in rep_full.cells)

        # 2. Pi 4 budget cap (max_cells_to_classify=15) prioritizes central cells
        seen_batch_shapes.clear()
        analyzer_cap = CombCellAnalyzer(
            cfg=CellAnalyzerConfig(batch_size=8, max_cells_to_classify=15),
            cell_tile_detector=mock_detector,
            cell_batch_classifier=mock_classifier,
        )
        rep_cap = analyzer_cap.analyze(comb)
        assert rep_cap.classified_count == 15
        assert seen_batch_shapes == [(8, 64, 64, 3), (7, 64, 64, 3)]

        # Furthest selected cell must be <= nearest unselected cell from image center (300, 300)
        selected_set = {(round(c.cx, 1), round(c.cy, 1)) for c in rep_cap.cells}
        sel_dists = [
            math.hypot(c.cx - 300.0, c.cy - 300.0)
            for c in grid
            if (round(c.cx, 1), round(c.cy, 1)) in selected_set
        ]
        unsel_dists = [
            math.hypot(c.cx - 300.0, c.cy - 300.0)
            for c in grid
            if (round(c.cx, 1), round(c.cy, 1)) not in selected_set
        ]
        assert max(sel_dists) <= min(unsel_dists) + 1e-6

    def test_onnx_batch_classifier_wrapper_applies_temperature_scaling(self) -> None:
        class _FakeOrtSession:
            def get_inputs(self) -> List[Any]:
                return [SimpleNamespace(name="input_crops")]

            def run(self, _out: Any, feed: dict[str, np.ndarray]) -> List[np.ndarray]:
                batch_tensor = feed["input_crops"]
                assert batch_tensor.shape[1:] == (3, 64, 64)
                n = batch_tensor.shape[0]
                logits = np.zeros((n, len(CELL_CLASS_NAMES)), dtype=np.float32)
                logits[:, CELL_CLASS_TO_IDX["egg"]] = 4.0
                sub_logits = np.array([[0.1, 2.5]] * n, dtype=np.float32)
                return [logits, sub_logits]

        sess = _FakeOrtSession()
        batch_rgb = np.full((4, 64, 64, 3), 128, dtype=np.uint8)

        fn_t1 = wrap_onnx_cell_batch_classifier(
            sess, temperature_scale=1.0, sub_label_names=("multiple_eggs", "single_centered_egg")
        )
        fn_t2 = wrap_onnx_cell_batch_classifier(
            sess, temperature_scale=2.5, sub_label_names=("multiple_eggs", "single_centered_egg")
        )

        probs_t1, subs = fn_t1(batch_rgb)
        probs_t2, _ = fn_t2(batch_rgb)

        assert probs_t1.shape == (4, len(CELL_CLASS_NAMES))
        assert subs == ["single_centered_egg"] * 4
        # Higher temperature T=2.5 softens overconfident peak probabilities
        assert float(probs_t2[0, CELL_CLASS_TO_IDX["egg"]]) < float(
            probs_t1[0, CELL_CLASS_TO_IDX["egg"]]
        )


# ===========================================================================
# 5. Resolution-Aware & Egg Parallax-Cone Masking + FrameSense Integration
# ===========================================================================


class TestResolutionAndEggParallaxMasking:
    @staticmethod
    def _build_single_cell_probs(primary: str, secondary: str = "empty") -> np.ndarray:
        row = np.full(len(CELL_CLASS_NAMES), 0.01, dtype=np.float64)
        row[CELL_CLASS_TO_IDX[primary]] = 0.86
        row[CELL_CLASS_TO_IDX[secondary]] = 0.08
        return row / np.sum(row)

    def test_macro_frame_keeps_central_egg_and_masks_edge_parallax_egg(self) -> None:
        analyzer = CombCellAnalyzer()
        egg_probs = self._build_single_cell_probs("egg", secondary="empty")

        # 1000x1000 macro image at 10.0 px/mm -> parallax cone radius = 300 px around (500, 500)
        lbl_center, p_center = analyzer._apply_resolution_and_parallax_mask(
            egg_probs, cx=500.0, cy=500.0, img_w=1000, img_h=1000, px_per_mm=10.0
        )
        lbl_edge, p_edge = analyzer._apply_resolution_and_parallax_mask(
            egg_probs, cx=120.0, cy=120.0, img_w=1000, img_h=1000, px_per_mm=10.0
        )

        assert lbl_center == "egg"
        assert p_center > 0.80
        # Edge cell outside central 60% cone must redistribute probability away from egg
        assert lbl_edge == "empty"
        assert p_edge > 0.50

    def test_resolution_thresholds_gate_eggs_larvae_and_disease_lesions(self) -> None:
        analyzer = CombCellAnalyzer()
        egg_p = self._build_single_cell_probs("egg", secondary="empty")
        larva_p = self._build_single_cell_probs("healthy_larva", secondary="empty")
        lesion_p = self._build_single_cell_probs("suspected_disease_cell", secondary="healthy_capped_brood")
        brood_p = self._build_single_cell_probs("healthy_capped_brood", secondary="empty")

        # 6.0 px/mm: eggs blocked (<8.0), larvae (>=5.5) and lesions (>=4.5) permitted
        assert analyzer._apply_resolution_and_parallax_mask(egg_p, 500, 500, 1000, 1000, 6.0)[0] == "empty"
        assert analyzer._apply_resolution_and_parallax_mask(larva_p, 500, 500, 1000, 1000, 6.0)[0] == "healthy_larva"
        assert analyzer._apply_resolution_and_parallax_mask(lesion_p, 500, 500, 1000, 1000, 6.0)[0] == "suspected_disease_cell"

        # 4.0 px/mm: eggs, larvae, and disease lesions all blocked; capped brood (>=2.5) survives
        assert analyzer._apply_resolution_and_parallax_mask(egg_p, 500, 500, 1000, 1000, 4.0)[0] == "empty"
        assert analyzer._apply_resolution_and_parallax_mask(larva_p, 500, 500, 1000, 1000, 4.0)[0] == "empty"
        assert analyzer._apply_resolution_and_parallax_mask(lesion_p, 500, 500, 1000, 1000, 4.0)[0] == "healthy_capped_brood"
        assert analyzer._apply_resolution_and_parallax_mask(brood_p, 500, 500, 1000, 1000, 4.0)[0] == "healthy_capped_brood"

    def test_end_to_end_cell_analyzer_to_framesense_dots_pipeline(self) -> None:
        """
        Full SAHI 1000x1000 macro comb pass:
          - 6x6 hex grid at 49 px pitch -> auto-calibrates 10.0 px/mm (cell_pitch)
          - 2 isolated top-bar false positives dropped by lattice filter
          - 1 Stage-1 bee occludes top-left cells
          - 1 central cell flagged as egg (kept with sub_label), 1 outside-cone
            cell with egg signal masked to empty, 1 lesion cell flagged with
            clinical verification sub-label
        """
        comb = np.full((1000, 1000, 3), 120, dtype=np.uint8)
        pitch = 49.0
        # Grid covers ~[160..840] so some cells sit inside central 300px cone and some outside
        grid = _make_hex_grid(160.0, 160.0, rows=12, cols=12, pitch=pitch)

        # Pick one dead-center cell (egg), one unoccluded far-corner cell (parallax-masked egg), and one lesion
        center_egg = min(grid, key=lambda c: math.hypot(c.cx - 500.0, c.cy - 500.0))
        corner_egg = max(
            (c for c in grid if c.cx > 260.0),
            key=lambda c: math.hypot(c.cx - 500.0, c.cy - 500.0),
        )
        lesion_cell = min(grid, key=lambda c: math.hypot(c.cx - 550.0, c.cy - 500.0))

        # Encode visual markers in comb pixels so mock batch classifier reads them from 64x64 crops
        for cell, channel in ((center_egg, 2), (corner_egg, 2), (lesion_cell, 0)):
            y, x = int(cell.cy), int(cell.cx)
            comb[y - 10 : y + 10, x - 10 : x + 10, channel] = 250

        bee_boxes = [DetectionBox(140.0, 140.0, 250.0, 240.0, 0.94, 0, "bee_body")]
        tiles = generate_sahi_tiles(1000, 1000, tile_size=640, overlap_ratio=0.20)
        cursor = {"idx": 0}

        def sahi_detector(_tile: np.ndarray) -> List[RawCellCandidate]:
            x1, y1, x2, y2 = tiles[cursor["idx"]]
            cursor["idx"] += 1
            out = [
                RawCellCandidate(c.cx - x1, c.cy - y1, c.radius_px, c.score)
                for c in grid
                if x1 <= c.cx < x2 and y1 <= c.cy < y2
            ]
            if x1 == 0 and y1 == 0:
                # Top-bar isolated false positives
                out.append(RawCellCandidate(25.0, 25.0, 24.5, 0.90))
                out.append(RawCellCandidate(580.0, 20.0, 24.5, 0.89))
            return out

        def batch_classifier(
            crops: np.ndarray,
        ) -> Tuple[np.ndarray, Optional[List[Optional[str]]]]:
            n = crops.shape[0]
            probs = np.full((n, len(CELL_CLASS_NAMES)), 0.01, dtype=np.float64)
            subs: List[Optional[str]] = [None] * n
            for i in range(n):
                center_patch = crops[i, 24:40, 24:40]
                if float(np.mean(center_patch[:, :, 2])) > 210.0:
                    probs[i, CELL_CLASS_TO_IDX["egg"]] = 0.88
                    probs[i, CELL_CLASS_TO_IDX["empty"]] = 0.07
                    subs[i] = "single_centered_egg"
                elif float(np.mean(center_patch[:, :, 0])) > 210.0:
                    probs[i, CELL_CLASS_TO_IDX["suspected_disease_cell"]] = 0.88
                    subs[i] = "perforated_or_sunken_capping"
                else:
                    probs[i, CELL_CLASS_TO_IDX["healthy_capped_brood"]] = 0.88
            probs /= np.sum(probs, axis=1, keepdims=True)
            return probs, subs

        analyzer = CombCellAnalyzer(
            cell_tile_detector=sahi_detector,
            cell_batch_classifier=batch_classifier,
        )
        report = analyzer.analyze(comb, bee_boxes=bee_boxes)

        assert report.calibrated_px_per_mm == pytest.approx(
            pitch / SCUTELLATA_CELL_PITCH_MM, abs=0.05
        )
        # Bee masked out top-left cells; lattice dropped both top-bar FPs
        assert report.after_bee_masking < report.after_center_nms
        assert report.after_lattice_filter == report.after_bee_masking - 2
        # Only the central egg survives; corner egg became empty
        assert report.counts_by_label.get("egg", 0) == 1
        assert report.counts_by_label.get("empty", 0) == 1
        assert report.counts_by_label.get("suspected_disease_cell", 0) == 1

        # Hand off directly to build_framesense_dots()
        fs_payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=bee_boxes,
            cell_predictions=report.cells,
        )
        assert fs_payload.scale.method == "cell_pitch"
        assert fs_payload.scale.can_detect_eggs is True
        assert fs_payload.counts_by_category["egg"] == 1
        assert fs_payload.counts_by_category["empty_cell"] == 1
        assert fs_payload.counts_by_category["suspected_disease_cell"] == 1
        assert fs_payload.counts_by_category["worker_bee"] == 1
        assert fs_payload.colony_health_indicators["eggsConfirmed"] is True
        assert fs_payload.colony_health_indicators["broodSolidityPct"] is not None
        assert report.brood_solidity_pct is not None
        assert report.brood_solidity_pct == pytest.approx(
            fs_payload.colony_health_indicators["broodSolidityPct"], abs=0.2
        )

        lesion_dots = [d for d in fs_payload.dots if d.category == "suspected_disease_cell"]
        assert len(lesion_dots) == 1
        assert lesion_dots[0].requires_physical_confirmation is True
        assert lesion_dots[0].sub_label == "perforated_or_sunken_capping"

    def test_empty_label_from_cell_analyzer_maps_to_empty_cell_and_brood_solidity(self) -> None:
        # 8 capped brood cells spanning x in [300..510], y in [300..440]
        brood_cells = [
            CellPrediction(cx=300.0 + i * 30.0, cy=300.0 if i < 4 else 440.0, radius_px=12.0, label="healthy_capped_brood", prob=0.90)
            for i in range(8)
        ]
        # 2 empty cells emitted with FS-CELL-v3.0 Class 6 label="empty" INSIDE the brood patch
        empty_inside = [
            CellPrediction(cx=350.0, cy=370.0, radius_px=12.0, label="empty", prob=0.82),
            CellPrediction(cx=420.0, cy=370.0, radius_px=12.0, label="empty", prob=0.79),
        ]
        # 3 empty cells OUTSIDE the brood patch (outer honey/margin area) — must NOT penalize brood solidity
        empty_outside = [
            CellPrediction(cx=80.0, cy=80.0, radius_px=12.0, label="empty", prob=0.88),
            CellPrediction(cx=850.0, cy=120.0, radius_px=12.0, label="empty", prob=0.85),
            CellPrediction(cx=900.0, cy=900.0, radius_px=12.0, label="empty", prob=0.86),
        ]

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            cell_predictions=brood_cells + empty_inside + empty_outside,
            explicit_px_per_mm=5.0,
        )
        assert payload.counts_by_category["healthy_capped_brood"] == 8
        assert payload.counts_by_category["empty_cell"] == 5

        empty_dots = [d for d in payload.dots if d.category == "empty_cell"]
        assert len(empty_dots) == 5
        assert all(d.source_box is not None and d.source_box["x2"] > d.source_box["x1"] for d in empty_dots)

        # Brood solidity = 8 / (8 + 2) * 100 = 80.0% (excludes the 3 outer empty cells)
        assert payload.colony_health_indicators["broodSolidityPct"] == pytest.approx(80.0, abs=0.1)
        assert compute_brood_solidity_from_dots(payload.dots) == pytest.approx(80.0, abs=0.1)

        # Pure honey/pollen frame with zero brood cells must return None (not fabricated 0%)
        stores_only = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            cell_predictions=[
                CellPrediction(cx=300.0, cy=300.0, radius_px=12.0, label="pollen_cell", prob=0.88),
                CellPrediction(cx=360.0, cy=300.0, radius_px=12.0, label="nectar_honey_cell", prob=0.90),
            ],
            explicit_px_per_mm=5.0,
        )
        assert stores_only.colony_health_indicators["broodSolidityPct"] is None

    def test_from_weights_dir_returns_none_gracefully_when_weights_absent(self, tmp_path: Path) -> None:
        assert CombCellAnalyzer.from_weights_dir(tmp_path) is None
        # Even if only detector file exists without classifier, must still return None
        (tmp_path / "comb_cell_det_v3.onnx").write_bytes(b"")
        assert CombCellAnalyzer.from_weights_dir(tmp_path) is None

    def test_onnx_batch_classifier_maps_none_sublabel_to_python_none(self) -> None:
        class _FakeNoneSubSession:
            def get_inputs(self) -> List[Any]:
                return [SimpleNamespace(name="input_crops")]

            def run(self, _out: Any, feed: dict[str, np.ndarray]) -> List[np.ndarray]:
                n = feed["input_crops"].shape[0]
                logits = np.zeros((n, len(CELL_CLASS_NAMES)), dtype=np.float32)
                logits[:, CELL_CLASS_TO_IDX["egg"]] = 3.0
                sub_logits = np.array([[5.0, 0.1]] * n, dtype=np.float32)  # argmax = 0 ("none")
                return [logits, sub_logits]

        fn = wrap_onnx_cell_batch_classifier(
            _FakeNoneSubSession(),
            temperature_scale=1.0,
            sub_label_names=("none", "single_centered_egg"),
        )
        probs, subs = fn(np.full((2, 64, 64, 3), 128, dtype=np.uint8))
        assert probs.shape == (2, len(CELL_CLASS_NAMES))
        assert subs == [None, None]

    def test_framesense_analyze_and_aggregate_compute_brood_solidity(self) -> None:
        # Synthesize a textured warm-amber comb frame so Layer-1 comb gate passes and detects brood
        rng = np.random.default_rng(7)
        comb = np.zeros((320, 480, 3), dtype=np.uint8)
        comb[:, :, 0] = rng.integers(175, 225, size=(320, 480), dtype=np.uint8)
        comb[:, :, 1] = rng.integers(115, 155, size=(320, 480), dtype=np.uint8)
        comb[:, :, 2] = rng.integers(40, 75, size=(320, 480), dtype=np.uint8)
        # Add checkerboard texture so edge_energy > 6.0 and some dark empty cells inside brood patch
        comb[::4, ::4, :] = (comb[::4, ::4, :].astype(np.int16) - 40).clip(0, 255).astype(np.uint8)
        comb[120:160, 200:260, :] = 35  # dark empty cells inside central brood patch

        res = analyze_frame_sense(comb)
        assert res.comb_found is True
        assert res.brood_solidity_pct is not None
        assert 0.0 < res.brood_solidity_pct < 100.0

        agg = aggregate_framesense_inspection([res], inspection_mode="quick")
        assert agg["brood_solidity_pct"] == pytest.approx(res.brood_solidity_pct, abs=0.1)

    def test_from_weights_dir_loads_valid_meta_and_rejects_nan_temperature(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        import ml.beehealth_ai.beehealth.cell_analyzer as ca_mod

        (tmp_path / "comb_cell_det_v3.onnx").write_bytes(b"stub-det")
        (tmp_path / "comb_cell_cls_v3.onnx").write_bytes(b"stub-cls")

        class _StubClsSession:
            def get_inputs(self) -> List[Any]:
                return [SimpleNamespace(name="input_crops")]

            def run(self, _out: Any, feed: dict[str, np.ndarray]) -> List[np.ndarray]:
                n = feed["input_crops"].shape[0]
                logits = np.zeros((n, len(CELL_CLASS_NAMES)), dtype=np.float32)
                logits[:, CELL_CLASS_TO_IDX["egg"]] = 4.0
                return [logits]

        monkeypatch.setattr(
            ca_mod,
            "build_edge_ort_session",
            lambda _path, intra_op_threads=4: _StubClsSession(),
        )

        # 1. Valid per-class calibrated temperature vector softens egg logit (T=2.5)
        meta_path = tmp_path / "comb_cell_cls_v3.meta.json"
        meta_path.write_text(
            json.dumps({"calibration": {"temperature_vector": [2.5] * len(CELL_CLASS_NAMES)}}),
            encoding="utf-8",
        )
        analyzer_cal = CombCellAnalyzer.from_weights_dir(tmp_path)
        assert analyzer_cal is not None and analyzer_cal.cell_batch_classifier is not None
        probs_cal, _ = analyzer_cal.cell_batch_classifier(np.full((1, 64, 64, 3), 120, dtype=np.uint8))
        assert np.all(np.isfinite(probs_cal))

        # 2. Corrupt/non-positive temperature vector falls back cleanly to T=1.0 (sharper peak)
        meta_path.write_text(
            json.dumps({"calibration": {"temperature_vector": [0.0, -1.0, 1.0, 1.0, 1.0, 1.0, 1.0]}}),
            encoding="utf-8",
        )
        analyzer_fallback = CombCellAnalyzer.from_weights_dir(tmp_path)
        assert analyzer_fallback is not None and analyzer_fallback.cell_batch_classifier is not None
        probs_fb, _ = analyzer_fallback.cell_batch_classifier(np.full((1, 64, 64, 3), 120, dtype=np.uint8))
        assert np.all(np.isfinite(probs_fb))
        assert float(probs_cal[0, CELL_CLASS_TO_IDX["egg"]]) < float(probs_fb[0, CELL_CLASS_TO_IDX["egg"]])

    def test_onnx_batch_classifier_sanitizes_non_finite_temperature_scale(self) -> None:
        class _StubSession:
            def get_inputs(self) -> List[Any]:
                return [SimpleNamespace(name="input_crops")]

            def run(self, _out: Any, feed: dict[str, np.ndarray]) -> List[np.ndarray]:
                n = feed["input_crops"].shape[0]
                logits = np.zeros((n, len(CELL_CLASS_NAMES)), dtype=np.float32)
                logits[:, 0] = 2.0
                return [logits]

        fn = wrap_onnx_cell_batch_classifier(
            _StubSession(),
            temperature_scale=[float("nan"), float("inf"), -3.0, 0.0, 1.0, 1.0, 1.0],
        )
        probs, subs = fn(np.full((2, 64, 64, 3), 100, dtype=np.uint8))
        assert subs is None
        assert np.all(np.isfinite(probs))
        assert np.allclose(np.sum(probs, axis=1), 1.0, atol=1e-5)

    def test_brood_solidity_edge_cases_and_honey_frame_aggregation(self) -> None:
        # Open larvae + empty cells with zero capped brood must return None
        larvae_only = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            cell_predictions=[
                CellPrediction(cx=400.0, cy=400.0, radius_px=15.0, label="healthy_larva", prob=0.88),
                CellPrediction(cx=450.0, cy=400.0, radius_px=15.0, label="empty", prob=0.85),
            ],
            explicit_px_per_mm=6.0,
        )
        assert larvae_only.colony_health_indicators["broodSolidityPct"] is None

        # Aggregating a brood frame (80.0%) + an outer honey-only frame (None) keeps 80.0%
        brood_frame = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.60,
            brood_solidity_pct=80.0,
            area_percentages={"capped_worker_brood": 50.0, "empty_cell": 10.0, "unread": 40.0},
        )
        honey_frame = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.40,
            brood_solidity_pct=None,
            area_percentages={"capped_honey": 80.0, "empty_cell": 0.0, "unread": 20.0},
        )
        agg = aggregate_framesense_inspection([brood_frame, honey_frame], inspection_mode="complete")
        assert agg["brood_solidity_pct"] == pytest.approx(80.0, abs=0.1)
