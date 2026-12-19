"""
Pytest suite for:
  1. FrameSense 3-Layer Pillow Composite Renderer (`framesense_render.py`)
  2. Optical Quality Gate HD vs Standard Resolution Detection (`optical_gate.py`)
  3. Pure-NumPy CLAHE Luminance & Dual-Pass SAHI Opt-In (`iot_edge_runner.py`)
"""

from __future__ import annotations

import io
from typing import List

import numpy as np
from PIL import Image
import pytest

from ml.beehealth_ai.beehealth.framesense import (
    BeeCensusBox,
    CombCellDot,
    FrameSenseResult,
    QueenCellDetection,
)
from ml.beehealth_ai.beehealth.framesense_render import (
    render_framesense_composite,
    render_framesense_overlay,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
    apply_clahe_luminance,
)
from ml.beehealth_ai.beehealth.optical_gate import OpticalQualityGate


def _make_synthetic_comb(h: int, w: int) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    cell_pattern = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    comb = np.zeros((h, w, 3), dtype=np.uint8)
    comb[:, :, 0] = (120 + 75 * cell_pattern).astype(np.uint8)
    comb[:, :, 1] = (88 + 55 * cell_pattern).astype(np.uint8)
    comb[:, :, 2] = (32 + 20 * cell_pattern).astype(np.uint8)
    return comb


class TestFrameSenseRenderer:
    def test_overlay_renders_all_three_layers_and_whatsapp_limits(self) -> None:
        raw = _make_synthetic_comb(1600, 2000)
        raw_snapshot = raw.copy()

        result = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.92,
            readable_pct=88.0,
            unread_pct=12.0,
            reshoot_recommended=False,
            total_cells_detected=8,
            cells=[
                CombCellDot(0.20, 0.30, 0.012, "capped_worker_brood", 0.94),
                CombCellDot(0.25, 0.30, 0.012, "open_larvae", 0.90),
                CombCellDot(0.30, 0.30, 0.012, "eggs", 0.85),
                CombCellDot(0.35, 0.30, 0.012, "drone_brood", 0.91),
                CombCellDot(0.40, 0.30, 0.012, "capped_honey", 0.95),
                CombCellDot(0.45, 0.30, 0.012, "nectar", 0.89),
                CombCellDot(0.50, 0.30, 0.012, "bee_bread_pollen", 0.93),
                CombCellDot(0.55, 0.30, 0.012, "empty_cell", 0.88),
            ],
            queen_cells=[
                QueenCellDetection(0.62, 0.45, 0.72, 0.60, "queen_cell", 0.92),
                QueenCellDetection(0.75, 0.45, 0.82, 0.56, "queen_cup", 0.81),
            ],
            queen_cell_count=1,
            queen_cup_count=1,
            bee_boxes=[
                BeeCensusBox(0.15, 0.55, 0.24, 0.68, "worker", 0.96),
                BeeCensusBox(0.28, 0.58, 0.38, 0.72, "drone", 0.87),
            ],
            total_bees=2,
            workers_count=1,
            drones_count=1,
        )

        issues = [
            {"bbox": [0.42, 0.52, 0.50, 0.64], "label": "varroa_mite"},
            {"cx": 1100, "cy": 1000, "radius": 45, "label": "chalkbrood"},
        ]
        occluded = np.zeros((1600, 2000), dtype=bool)
        occluded[100:400, 100:400] = True

        jpeg_bytes = render_framesense_overlay(
            raw,
            result,
            issues=issues,
            occluded_mask=occluded,
            max_dim=1280,
            quality=85,
        )

        assert isinstance(jpeg_bytes, bytes)
        assert 0 < len(jpeg_bytes) < 5 * 1024 * 1024

        # Caller array must never be mutated
        np.testing.assert_array_equal(raw, raw_snapshot)

        with Image.open(io.BytesIO(jpeg_bytes)) as img:
            assert img.format == "JPEG"
            assert img.mode == "RGB"
            w, h = img.size
            assert max(w, h) <= 1280
            assert w == 1280 and h == 1024

            rendered = np.asarray(img, dtype=np.uint8)
            raw_resized = np.asarray(
                Image.fromarray(raw, mode="RGB").resize((w, h), Image.Resampling.LANCZOS),
                dtype=np.uint8,
            )
            diff = np.mean(np.abs(rendered.astype(np.float32) - raw_resized.astype(np.float32)))
            assert diff > 3.0, f"Expected visible overlay modification, got mean diff={diff:.3f}"

    def test_composite_alias_matches_overlay_function(self) -> None:
        assert render_framesense_composite is render_framesense_overlay

    def test_overlay_centroid_style_and_mode_a_badge(self) -> None:
        raw = _make_synthetic_comb(900, 1200)
        result = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.90,
            readable_pct=85.0,
            unread_pct=15.0,
            reshoot_recommended=False,
            total_cells_detected=1,
            cells=[CombCellDot(0.30, 0.40, 0.012, "capped_worker_brood", 0.92)],
            bee_boxes=[
                BeeCensusBox(0.18, 0.50, 0.26, 0.62, "worker", 0.95),
                BeeCensusBox(0.32, 0.52, 0.42, 0.65, "drone", 0.88),
                BeeCensusBox(0.50, 0.48, 0.62, 0.68, "queen", 0.97),
            ],
            total_bees=3,
            workers_count=1,
            drones_count=1,
            queen_detected=True,
        )

        jpeg_bytes = render_framesense_overlay(
            raw,
            result,
            bee_render_style="centroid",
            pipeline_mode="mode_a",
            max_dim=1024,
            quality=85,
        )

        assert isinstance(jpeg_bytes, bytes)
        assert 0 < len(jpeg_bytes) < 5 * 1024 * 1024
        with Image.open(io.BytesIO(jpeg_bytes)) as img:
            assert img.format == "JPEG"
            assert img.mode == "RGB"
            w, h = img.size
            assert max(w, h) <= 1024
            rendered = np.asarray(img, dtype=np.uint8)
            raw_resized = np.asarray(
                Image.fromarray(raw, mode="RGB").resize((w, h), Image.Resampling.LANCZOS),
                dtype=np.uint8,
            )
            diff = np.mean(np.abs(rendered.astype(np.float32) - raw_resized.astype(np.float32)))
            assert diff > 2.0


class TestOpticalGateResolutionMode:
    def test_standard_resolution_800x600_flags_degraded_and_low_confidence(self) -> None:
        gate = OpticalQualityGate()
        frame = _make_synthetic_comb(600, 800)
        report = gate.evaluate(frame)

        assert report.resolution_mode == "standard"
        assert report.degraded_resolution is True
        assert report.varroa_egg_confidence == "low"
        assert report.pipeline_mode == "mode_a"
        assert report.target_status["varroa_mite"] == "INSUFFICIENT_RESOLUTION"
        assert report.target_status["eggs"] == "INSUFFICIENT_RESOLUTION"
        assert report.target_status["abnormal_larva"] == "INSUFFICIENT_RESOLUTION"
        assert report.resolution_advisory is not None
        assert "1,600 px" in report.resolution_advisory

        fe = report.to_frontend_dict()
        assert fe["resolution_mode"] == "standard"
        assert fe["degraded_resolution"] is True
        assert fe["varroa_egg_confidence"] == "low"
        assert fe["pipeline_mode"] == "mode_a"
        assert fe["target_status"]["varroa_mite"] == "INSUFFICIENT_RESOLUTION"
        assert fe["resolution_advisory"] == report.resolution_advisory
        # Existing keys stay intact
        assert "tenengradScore" in fe and "tier" in fe and "coaching" in fe

    def test_hd_resolution_2000x1500_reports_normal_confidence(self) -> None:
        gate = OpticalQualityGate()
        frame = _make_synthetic_comb(1500, 2000)
        report = gate.evaluate(frame)

        assert report.resolution_mode == "hd"
        assert report.degraded_resolution is False
        assert report.varroa_egg_confidence == "normal"
        assert report.pipeline_mode == "mode_b"
        assert report.target_status["varroa_mite"] == "evaluated"
        assert report.target_status["eggs"] == "INSUFFICIENT_RESOLUTION"
        assert report.egg_cone_eligible is False
        assert report.target_status["abnormal_larva"] == "evaluated"
        assert report.resolution_advisory is None

        report_eggs = gate.evaluate(frame, px_per_mm=8.5)
        assert report_eggs.egg_cone_eligible is True
        assert report_eggs.target_status["eggs"] == "evaluated"

        fe = report.to_frontend_dict()
        assert fe["resolution_mode"] == "hd"
        assert fe["degraded_resolution"] is False
        assert fe["varroa_egg_confidence"] == "normal"
        assert fe["pipeline_mode"] == "mode_b"
        assert fe["target_status"]["varroa_mite"] == "evaluated"
        assert fe["target_status"]["eggs"] == "INSUFFICIENT_RESOLUTION"
        assert fe["resolution_advisory"] is None


class TestClaheAndDualPassOptIn:
    def test_apply_clahe_luminance_preserves_shape_dtype_and_boosts_contrast(self) -> None:
        rng = np.random.default_rng(7)
        low_contrast = np.clip(110 + rng.normal(0.0, 8.0, size=(256, 256, 3)), 90, 130).astype(np.uint8)
        snapshot = low_contrast.copy()

        enhanced = apply_clahe_luminance(low_contrast, clip_limit=2.0, grid_size=8)

        assert enhanced.shape == low_contrast.shape
        assert enhanced.dtype == np.uint8
        np.testing.assert_array_equal(low_contrast, snapshot)
        assert float(np.std(enhanced)) > float(np.std(low_contrast)) * 1.5

        orig_lum = 0.299 * low_contrast[:, :, 0] + 0.587 * low_contrast[:, :, 1] + 0.114 * low_contrast[:, :, 2]
        enh_lum = 0.299 * enhanced[:, :, 0] + 0.587 * enhanced[:, :, 1] + 0.114 * enhanced[:, :, 2]
        assert float(np.std(enh_lum)) > float(np.std(orig_lum)) * 2.5

    def test_dual_pass_and_clahe_are_opt_in_on_comb_inspection(self) -> None:
        comb = _make_synthetic_comb(1000, 1000)
        snapshot = comb.copy()

        def mock_detector(tile: np.ndarray) -> List[DetectionBox]:
            return [DetectionBox(10.0, 10.0, 40.0, 40.0, 0.9, 0, "bee_body")]

        runner_default = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None),
            entrance_detector=mock_detector,
        )
        res_default = runner_default.run_comb_inspection("HIVE-1", comb, timestamp_s=1.0)

        runner_dual = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(
                active_learning_log_path=None,
                enable_dual_pass=True,
                enable_clahe=True,
            ),
            entrance_detector=mock_detector,
        )
        res_dual = runner_dual.run_comb_inspection("HIVE-1", comb, timestamp_s=1.0)

        assert runner_default.cfg.enable_dual_pass is False
        assert runner_default.cfg.enable_clahe is False
        assert res_dual.tile_count == res_default.tile_count + 1
        np.testing.assert_array_equal(comb, snapshot)


class TestFrameSenseV2SubsystemAGates:
    def test_okabe_ito_zero_collision_and_1920px_whatsapp_overlay_default(self) -> None:
        from ml.beehealth_ai.beehealth.framesense_render import (
            CELL_CLASS_COLORS,
            _ISSUE_RED,
            _QUEEN_PURPLE,
        )

        # Drone brood (#E69F00) must never collide with queen cells or issues
        assert CELL_CLASS_COLORS["drone_brood"].upper() == "#E69F00"
        assert CELL_CLASS_COLORS["drone_brood"].upper() != _QUEEN_PURPLE.upper()
        assert CELL_CLASS_COLORS["drone_brood"].upper() != _ISSUE_RED.upper()
        assert CELL_CLASS_COLORS["capped_worker_brood"].upper() == "#CC79A7"
        assert CELL_CLASS_COLORS["bee_bread_pollen"].upper() == "#009E73"

        large_comb = _make_synthetic_comb(2400, 3200)
        res = FrameSenseResult(comb_found=True, comb_area_fraction=0.85, total_cells_detected=10)
        jpeg_bytes = render_framesense_overlay(large_comb, res)
        assert 0 < len(jpeg_bytes) <= 5 * 1024 * 1024
        with Image.open(io.BytesIO(jpeg_bytes)) as img:
            assert img.format == "JPEG"
            assert img.mode == "RGB"
            assert max(img.size) == 1920

    def test_jig_free_comb_polygon_and_drone_brood_pct(self) -> None:
        from ml.beehealth_ai.beehealth.framesense import analyze_frame_sense

        comb = _make_synthetic_comb(480, 640)
        res = analyze_frame_sense(comb)
        assert res.comb_found is True
        assert len(res.comb_polygon) >= 3
        assert all(0.0 <= x <= 1.0 and 0.0 <= y <= 1.0 for x, y in res.comb_polygon)
        assert isinstance(res.drone_brood_pct, float)
        assert 0.0 <= res.drone_brood_pct <= 100.0

    def test_iom_superclass_nms_hybrid_clahe_and_px_per_mm_pass3_gating(self) -> None:
        from ml.beehealth_ai.beehealth.iot_edge_runner import (
            class_agnostic_iom_nms,
            compute_iom_matrix,
        )

        # 1. IoM + superclass NMS collapses nested adult_bee cross-class duplicates
        worker_outer = DetectionBox(100.0, 100.0, 200.0, 200.0, 0.92, 0, "bee_body")
        drone_nested = DetectionBox(115.0, 115.0, 185.0, 185.0, 0.78, 1, "drone_bee")
        mite_on_bee = DetectionBox(140.0, 140.0, 155.0, 155.0, 0.88, 2, "varroa_mite")
        iom = compute_iom_matrix([worker_outer], [drone_nested])
        assert float(iom[0, 0]) == pytest.approx(1.0)
        kept = class_agnostic_iom_nms([worker_outer, drone_nested, mite_on_bee], iom_threshold=0.65)
        kept_names = {b.class_name for b in kept}
        assert kept_names == {"bee_body", "varroa_mite"}

        # 2. Hybrid Raw + CLAHE SAHI + px_per_mm Pass-3 gating
        comb_hd = _make_synthetic_comb(1600, 2000)
        seen_tiles = 0

        def hybrid_detector(_tile: np.ndarray) -> List[DetectionBox]:
            nonlocal seen_tiles
            seen_tiles += 1
            return [
                DetectionBox(100.0, 100.0, 180.0, 180.0, 0.90, 0, "bee_body"),
                DetectionBox(120.0, 120.0, 140.0, 140.0, 0.86, 2, "varroa_mite"),
            ]

        runner = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None, enable_clahe=True),
            entrance_detector=hybrid_detector,
        )
        # Low px_per_mm (3.5 < 4.5) even at >= 1600 px blocks Pass-3 varroa_mite
        res_low_scale = runner.run_comb_inspection("H-LOW", comb_hd, timestamp_s=1.0, px_per_mm=3.5)
        assert res_low_scale.pass3_target_status["varroa_mite"] == "INSUFFICIENT_RESOLUTION"
        assert all(d.class_name != "varroa_mite" for d in res_low_scale.detections)
        assert seen_tiles == 2 * res_low_scale.tile_count

        # High px_per_mm (5.5 >= 4.5, < 8.0) evaluates varroa_mite while eggs stays INSUFFICIENT_RESOLUTION
        res_mid_scale = runner.run_comb_inspection("H-MID", comb_hd, timestamp_s=2.0, px_per_mm=5.5)
        assert res_mid_scale.pass3_target_status["varroa_mite"] == "evaluated"
        assert res_mid_scale.pass3_target_status["eggs"] == "INSUFFICIENT_RESOLUTION"
        assert any(d.class_name == "varroa_mite" for d in res_mid_scale.detections)

        # High px_per_mm >= 8.0 enables eggs cone eligibility on OpticalQualityGate
        gate = OpticalQualityGate()
        rep_egg = gate.evaluate(comb_hd, px_per_mm=8.5)
        assert rep_egg.egg_cone_eligible is True
        assert rep_egg.target_status["eggs"] == "evaluated"
        rep_no_egg = gate.evaluate(comb_hd, px_per_mm=5.0)
        assert rep_no_egg.egg_cone_eligible is False
        assert rep_no_egg.target_status["eggs"] == "INSUFFICIENT_RESOLUTION"
