"""Unit tests for FrameSense v2 Three-Pass Inference Engine (`app.vision.inference_engine`)."""

from __future__ import annotations

import builtins
import json
import sys
from dataclasses import FrozenInstanceError
from types import SimpleNamespace
from typing import Any, Dict, List

import numpy as np
import pytest

from app.vision.inference_engine import (
    FOOD_STORE_CLASSES,
    PASS1_CELL_CLASSES,
    PASS1_CONF,
    PASS1_IMGSZ,
    PASS1_IOU,
    PASS2_BEE_CLASSES,
    PASS2_CONF,
    PASS2_IMGSZ,
    PASS2_IOU,
    PASS3_CLASS_NMS_IOU,
    PASS3_CONF,
    PASS3_IOU,
    PASS3_ISSUE_CLASSES,
    PASS3_TILE_OVERLAP,
    PASS3_TILE_SIZE,
    TRIAGE_CONF_MAX,
    TRIAGE_CONF_MIN,
    FrameSenseEngine,
    FrameSenseInferenceResult,
    apply_clahe_rgb,
    class_aware_nms,
    generate_sahi_tiles,
)
from app.vision.optical_gate import OpticalTier
from app.vision.overlay_renderer import OverlayPayload


def _make_sharp_comb(
    width: int,
    height: int,
    *,
    low: int = 85,
    high: int = 185,
    block: int = 6,
) -> np.ndarray:
    """Create a synthetic high-contrast checkerboard comb pattern with midtone luma."""
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((xx // block + yy // block) % 2).astype(np.uint8)
    luma_vals = np.where(pattern == 1, high, low).astype(np.uint8)
    rgb = np.empty((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(luma_vals.astype(np.int16) + 12, 0, 255).astype(np.uint8)
    rgb[:, :, 1] = luma_vals
    rgb[:, :, 2] = np.clip(luma_vals.astype(np.int16) - 24, 0, 255).astype(np.uint8)
    return rgb


class _RecordingPredictor:
    """Stub YOLO predictor recording call inputs and parameters."""

    def __init__(self, handler: Any) -> None:
        self.handler = handler
        self.calls: List[Dict[str, Any]] = []

    def __call__(
        self,
        image: np.ndarray,
        *,
        imgsz: int,
        conf: float,
        iou: float,
    ) -> Any:
        self.calls.append(
            {
                "shape": image.shape,
                "dtype": image.dtype,
                "imgsz": imgsz,
                "conf": conf,
                "iou": iou,
                "image_copy": image.copy(),
            }
        )
        return self.handler(image, len(self.calls) - 1)


class TestConstantsAndPortability:
    def test_exact_spec_constants(self) -> None:
        assert PASS1_CELL_CLASSES == (
            "capped_worker_brood",
            "capped_honey",
            "open_larvae",
            "nectar",
            "eggs",
            "bee_bread_pollen",
            "drone_brood",
            "empty_cell",
        )
        assert PASS2_BEE_CLASSES == ("adult_bee",)
        assert PASS3_ISSUE_CLASSES == (
            "varroa_mite",
            "deformed_wing_bee",
            "abnormal_larva",
            "queen_cup",
            "capped_queen_cell",
            "queen_bee",
        )
        assert PASS1_IMGSZ == 1280
        assert PASS1_CONF == 0.30
        assert PASS1_IOU == 0.50
        assert PASS2_IMGSZ == 1280
        assert PASS2_CONF == 0.35
        assert PASS2_IOU == 0.45
        assert PASS3_TILE_SIZE == 640
        assert PASS3_TILE_OVERLAP == 0.20
        assert PASS3_CONF == 0.35
        assert PASS3_IOU == 0.45
        assert PASS3_CLASS_NMS_IOU == 0.45
        assert TRIAGE_CONF_MIN == 0.35
        assert TRIAGE_CONF_MAX == 0.65
        assert FOOD_STORE_CLASSES == frozenset(
            {"capped_honey", "nectar", "bee_bread_pollen"}
        )

    def test_imports_and_runs_cleanly_without_cv2_torch_ultralytics_boto3(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        blocked = {"cv2", "torch", "ultralytics", "boto3"}
        real_import = builtins.__import__

        def guarded_import(name: str, *args: Any, **kwargs: Any) -> Any:
            if name.split(".")[0] in blocked:
                raise ImportError(f"Blocked optional dependency: {name}")
            return real_import(name, *args, **kwargs)

        for mod in list(sys.modules):
            if mod.split(".")[0] in blocked:
                monkeypatch.delitem(sys.modules, mod, raising=False)
        monkeypatch.setattr(builtins, "__import__", guarded_import)
        monkeypatch.delitem(sys.modules, "app.vision.inference_engine", raising=False)

        import app.vision.inference_engine as ie

        # Pure-NumPy CLAHE fallback boosts low-contrast multi-tone dark-region contrast
        yy, xx = np.mgrid[0:128, 0:128]
        dark_grad = np.clip(20 + (xx * 24) // 128 + ((yy // 4) % 4) * 3, 0, 255).astype(np.uint8)
        dark_patch = np.stack([dark_grad, dark_grad, dark_grad], axis=2)
        clahe_out = ie.apply_clahe_rgb(dark_patch)
        assert clahe_out.shape == dark_patch.shape
        assert clahe_out.dtype == np.uint8
        assert float(np.std(clahe_out)) > float(np.std(dark_patch))

        # Full HD 3-pass run with pure-NumPy fallbacks
        frame = _make_sharp_comb(1920, 1440)
        engine = ie.FrameSenseEngine(
            pass1_model=lambda img, **kw: [
                {"label": "capped_worker_brood", "cx": 0.2, "cy": 0.2, "conf": 0.9}
            ],
            pass2_model=lambda img, **kw: [
                {"label": "adult_bee", "x1": 0.7, "y1": 0.7, "x2": 0.8, "y2": 0.8, "conf": 0.9}
            ],
            pass3_model=lambda img, **kw: [],
        )
        res = engine.run_sync(frame)
        assert res.pest_screening_status == "COMPLETED"
        assert res.diagnostics["cell_counts"]["capped_worker_brood"] == 1


class TestClaheSahiAndNms:
    def test_apply_clahe_rgb_immutability_and_contrast_boost(self) -> None:
        yy, xx = np.mgrid[0:256, 0:256]
        dark_grad = np.clip(18 + (xx * 28) // 256 + ((yy // 4) % 5) * 3, 0, 255).astype(np.uint8)
        dark = np.stack([dark_grad, dark_grad, dark_grad], axis=2)
        dark.setflags(write=False)

        enhanced = apply_clahe_rgb(dark)
        assert enhanced.shape == (256, 256, 3)
        assert enhanced.dtype == np.uint8
        assert float(np.std(enhanced)) > float(np.std(dark))

        mutable = _make_sharp_comb(128, 128, low=30, high=60, block=8)
        snap = mutable.copy()
        _ = apply_clahe_rgb(mutable)
        np.testing.assert_array_equal(mutable, snap)

    def test_generate_sahi_tiles_coverage_and_edge_clamping(self) -> None:
        tiles = generate_sahi_tiles(1920, 1440, tile_size=640, overlap_ratio=0.20)
        # Stride = 512: x starts [0, 512, 1024, 1280], y starts [0, 512, 800] -> 12 tiles
        assert len(tiles) == 12
        assert tiles[0] == (0, 0, 640, 640)
        assert tiles[1] == (512, 0, 1152, 640)
        assert tiles[-1] == (1280, 800, 1920, 1440)

        covered = np.zeros((1440, 1920), dtype=bool)
        for x1, y1, x2, y2 in tiles:
            assert (x2 - x1, y2 - y1) == (640, 640)
            covered[y1:y2, x1:x2] = True
        assert bool(np.all(covered))

        small_tiles = generate_sahi_tiles(400, 300, tile_size=640, overlap_ratio=0.20)
        assert small_tiles == [(0, 0, 400, 300)]

    def test_class_aware_nms_suppresses_same_class_and_keeps_other_class(self) -> None:
        dets = [
            {"label": "varroa_mite", "x1": 0.10, "y1": 0.10, "x2": 0.20, "y2": 0.20, "confidence": 0.92},
            # High IoU (~0.68) with above varroa_mite -> should be suppressed
            {"label": "varroa_mite", "x1": 0.11, "y1": 0.11, "x2": 0.21, "y2": 0.21, "confidence": 0.78},
            # High IoU with varroa_mite, but DIFFERENT class -> must be kept
            {"label": "queen_cup", "x1": 0.10, "y1": 0.10, "x2": 0.20, "y2": 0.20, "confidence": 0.85},
            # Separate varroa_mite -> must be kept
            {"label": "varroa_mite", "x1": 0.60, "y1": 0.60, "x2": 0.70, "y2": 0.70, "confidence": 0.81},
        ]
        snap = [dict(d) for d in dets]
        kept = class_aware_nms(dets, iou_thresh=0.45)

        assert dets == snap
        assert len(kept) == 3
        assert [(d["label"], d["confidence"]) for d in kept] == [
            ("varroa_mite", 0.92),
            ("queen_cup", 0.85),
            ("varroa_mite", 0.81),
        ]


class TestThreePassEngine:
    def test_rejected_frame_skips_all_passes(self) -> None:
        p1 = _RecordingPredictor(lambda img, idx: [])
        p2 = _RecordingPredictor(lambda img, idx: [])
        p3 = _RecordingPredictor(lambda img, idx: [])
        engine = FrameSenseEngine(pass1_model=p1, pass2_model=p2, pass3_model=p3)

        low_res = _make_sharp_comb(640, 480)
        res = engine.run_sync(low_res)

        assert isinstance(res, FrameSenseInferenceResult)
        assert res.gate_result.tier == OpticalTier.REJECTED
        assert res.pest_screening_status == "REJECTED"
        assert len(p1.calls) == 0
        assert len(p2.calls) == 0
        assert len(p3.calls) == 0

        diag = res.diagnostics
        assert diag["tier"] == "REJECTED"
        assert diag["resolution_mode"] == "rejected"
        assert diag["gate_passed"] is False
        assert "low_resolution" in diag["rejection_reasons"]
        assert diag["brood_solidity_pct"] == 0.0
        assert diag["food_stores_pct"] == 0.0
        assert diag["issues"]["varroa_mite"]["per_100_bees"] is None
        assert diag["triage_required"] is False
        assert res.occluded_mask is None

        with pytest.raises(FrozenInstanceError):
            res.pest_screening_status = "COMPLETED"  # type: ignore[misc]

    def test_standard_frame_runs_pass1_and_pass2_only(self) -> None:
        frame = _make_sharp_comb(1280, 960)
        p1 = _RecordingPredictor(
            lambda img, idx: [
                {"label": "capped_worker_brood", "cx": 0.20, "cy": 0.20, "conf": 0.88},
                {"label": "capped_honey", "cx": 0.30, "cy": 0.20, "conf": 0.91},
                {"label": "empty_cell", "cx": 0.40, "cy": 0.20, "conf": 0.80},
            ]
        )
        p2 = _RecordingPredictor(
            lambda img, idx: [
                {"label": "adult_bee", "x1": 0.60, "y1": 0.60, "x2": 0.80, "y2": 0.80, "conf": 0.90},
            ]
        )
        p3 = _RecordingPredictor(
            lambda img, idx: [
                {"label": "varroa_mite", "x1": 0.1, "y1": 0.1, "x2": 0.2, "y2": 0.2, "conf": 0.99}
            ]
        )

        engine = FrameSenseEngine(pass1_model=p1, pass2_model=p2, pass3_model=p3)
        res = engine.run_sync(frame)

        assert res.gate_result.tier == OpticalTier.STANDARD
        assert res.pest_screening_status == "INSUFFICIENT_RESOLUTION"
        assert len(p1.calls) == 1
        assert len(p2.calls) == 1
        assert len(p3.calls) == 0

        assert p1.calls[0]["imgsz"] == 1280
        assert p1.calls[0]["conf"] == 0.30
        assert p1.calls[0]["iou"] == 0.50
        np.testing.assert_array_equal(p1.calls[0]["image_copy"], frame)

        assert p2.calls[0]["imgsz"] == 1280
        assert p2.calls[0]["conf"] == 0.35
        assert p2.calls[0]["iou"] == 0.45
        np.testing.assert_array_equal(p2.calls[0]["image_copy"], frame)

        diag = res.diagnostics
        assert diag["tier"] == "STANDARD"
        assert diag["resolution_mode"] == "standard"
        assert diag["pest_screening_status"] == "INSUFFICIENT_RESOLUTION"
        assert diag["cell_counts"]["capped_worker_brood"] == 1
        assert diag["cell_counts"]["capped_honey"] == 1
        assert diag["cell_counts"]["empty_cell"] == 1
        assert diag["food_stores_pct"] == 33.33
        assert diag["brood_solidity_pct"] == 50.0
        assert diag["adult_bees"]["count"] == 1
        assert diag["adult_bees"]["bee_coverage_pct"] == 4.0
        assert diag["issues"]["varroa_mite"] == {"count": 0, "per_100_bees": None}
        assert res.overlay_payload.resolution_mode == "standard"
        assert res.overlay_payload.readable_pct == 96.0
        assert res.overlay_payload.issues == []

    def test_hd_diagnostic_three_pass_occlusion_sahi_clahe_nms_and_metrics(self) -> None:
        frame = _make_sharp_comb(1920, 1440, low=40, high=110, block=6)

        # Pass 1 cells:
        # - 2 capped_worker_brood visible
        # - 1 capped_worker_brood OCCLUDED inside bee box [0.50..0.70, 0.50..0.70] -> must be filtered!
        # - 1 empty_cell visible
        # - 1 honey (alias -> capped_honey) visible
        # - 1 nectar visible
        # - 1 pollen (alias -> bee_bread_pollen) visible
        # - 1 drone_brood visible
        p1 = _RecordingPredictor(
            lambda img, idx: [
                {"label": "capped_worker_brood", "cx": 0.10, "cy": 0.10, "conf": 0.92},
                {"label": "capped_worker_brood", "cx": 0.20, "cy": 0.10, "conf": 0.85},
                {"label": "capped_worker_brood", "cx": 0.60, "cy": 0.60, "conf": 0.95},  # occluded!
                {"label": "empty_cell", "cx": 0.30, "cy": 0.10, "conf": 0.82},
                {"label": "honey", "cx": 0.10, "cy": 0.20, "conf": 0.88},
                {"label": "nectar", "cx": 0.20, "cy": 0.20, "conf": 0.79},
                {"label": "pollen", "cx": 0.30, "cy": 0.20, "conf": 0.75},
                {"label": "drone_brood", "cx": 0.40, "cy": 0.20, "conf": 0.81},
            ]
        )

        # Pass 2 bees: 2 adult bees (each 0.20 x 0.20 = 4% area, disjoint -> 8% coverage)
        p2 = _RecordingPredictor(
            lambda img, idx: [
                {"label": "adult_bee", "x1": 0.50, "y1": 0.50, "x2": 0.70, "y2": 0.70, "conf": 0.94},
                {"label": "worker", "x1": 0.75, "y1": 0.75, "x2": 0.95, "y2": 0.95, "conf": 0.89},
            ]
        )

        # Pass 3 SAHI crops (12 tiles for 1920x1440):
        # Tile 0 = (0, 0, 640, 640), Tile 1 = (512, 0, 1152, 640)
        # Overlap x in [512..640]. Place a varroa mite at global x in [540..580], y in [100..140]
        # returned in BOTH Tile 0 and Tile 1 -> class_aware_nms must merge them into 1!
        # Also place queen_cup x2, capped_queen_cell x1, queen_bee x1, dwv x1.
        def _p3_handler(crop: np.ndarray, tile_idx: int) -> List[Dict[str, Any]]:
            if tile_idx == 0:
                return [
                    # Overlap region: local [540..580, 100..140] -> global [540..580, 100..140]
                    {"label": "varroa", "x1": 540, "y1": 100, "x2": 580, "y2": 140, "conf": 0.91},
                    {"label": "queen_cup", "x1": 50, "y1": 50, "x2": 120, "y2": 120, "conf": 0.80},
                    {"label": "queen_cup", "x1": 150, "y1": 50, "x2": 220, "y2": 120, "conf": 0.77},
                ]
            if tile_idx == 1:
                return [
                    # Same mite in Tile 1 (x offset = 512 -> local [28..68, 100..140])
                    {"label": "varroa_mite", "x1": 28, "y1": 100, "x2": 68, "y2": 140, "conf": 0.76},
                    {"label": "capped_queen_cell", "x1": 200, "y1": 200, "x2": 280, "y2": 300, "conf": 0.88},
                ]
            if tile_idx == 5:
                return [
                    {"label": "dwv", "x1": 100, "y1": 100, "x2": 180, "y2": 180, "conf": 0.84},
                    {"label": "queen", "x1": 300, "y1": 300, "x2": 420, "y2": 420, "conf": 0.93},
                ]
            return []

        p3 = _RecordingPredictor(_p3_handler)
        engine = FrameSenseEngine(pass1_model=p1, pass2_model=p2, pass3_model=p3)
        res = engine.run_sync(frame, title="Hive 7 Frame 2")

        assert res.gate_result.tier == OpticalTier.HD_DIAGNOSTIC
        assert res.pest_screening_status == "COMPLETED"
        assert len(p1.calls) == 1
        assert len(p2.calls) == 1
        assert len(p3.calls) == 12

        # Verify Pass 3 received 640x640 CLAHE-transformed crops (distinct from raw crop)
        first_crop = p3.calls[0]["image_copy"]
        assert first_crop.shape == (640, 640, 3)
        assert p3.calls[0]["imgsz"] == 640
        assert p3.calls[0]["conf"] == 0.35
        assert p3.calls[0]["iou"] == 0.45
        assert not np.array_equal(first_crop, frame[0:640, 0:640])

        diag = res.diagnostics
        assert diag["tier"] == "HD_DIAGNOSTIC"
        assert diag["resolution_mode"] == "hd"
        assert diag["pest_screening_status"] == "COMPLETED"

        # Visible cells: 2 brood, 1 empty, 1 honey, 1 nectar, 1 pollen, 1 drone = 7 total
        assert diag["cell_counts"] == {
            "capped_worker_brood": 2,
            "capped_honey": 1,
            "open_larvae": 0,
            "nectar": 1,
            "eggs": 0,
            "bee_bread_pollen": 1,
            "drone_brood": 1,
            "empty_cell": 1,
        }
        assert diag["food_stores_pct"] == round(100.0 * 3 / 7, 2)  # 42.86
        assert diag["brood_solidity_pct"] == round(100.0 * 2 / 3, 2)  # 66.67

        assert diag["adult_bees"]["count"] == 2
        assert diag["adult_bees"]["bee_coverage_pct"] == 8.0

        # Issues: duplicate varroa merged -> 1 varroa_mite, 2 queen_cup, 1 capped_queen_cell, 1 dwv, 1 queen
        assert diag["issues"]["counts"] == {
            "varroa_mite": 1,
            "deformed_wing_bee": 1,
            "abnormal_larva": 0,
            "queen_cup": 2,
            "capped_queen_cell": 1,
            "queen_bee": 1,
        }
        assert diag["issues"]["varroa_mite"] == {"count": 1, "per_100_bees": 50.0}

        assert diag["swarm_visual_signals"] == {
            "queen_cup_count": 2,
            "capped_queen_cell_count": 1,
            "queen_present": True,
            "drone_brood_pct": round(100.0 * 1 / 7, 2),
            "swarm_signal_active": True,
        }
        assert diag["triage_required"] is False
        assert diag["triage_detections"] == []

        assert isinstance(res.overlay_payload, OverlayPayload)
        assert len(res.overlay_payload.cells) == 7
        assert len(res.overlay_payload.bees) == 2
        assert len(res.overlay_payload.issues) == 6
        assert res.overlay_payload.resolution_mode == "hd"
        assert res.overlay_payload.readable_pct == 92.0

        # Must be cleanly JSON-serializable
        json.dumps(res.to_dict())

    @pytest.mark.parametrize(
        "conf,expected_triage",
        [
            (0.34, False),
            (0.35, True),
            (0.50, True),
            (0.65, True),
            (0.66, False),
        ],
    )
    def test_triage_band_boundaries(self, conf: float, expected_triage: bool) -> None:
        frame = _make_sharp_comb(1920, 1440)
        p1 = _RecordingPredictor(
            lambda img, idx: [{"label": "capped_worker_brood", "cx": 0.2, "cy": 0.2, "conf": 0.90}]
        )
        p2 = _RecordingPredictor(
            lambda img, idx: [{"label": "adult_bee", "x1": 0.7, "y1": 0.7, "x2": 0.8, "y2": 0.8, "conf": 0.90}]
        )
        p3 = _RecordingPredictor(
            lambda img, idx: (
                [{"label": "varroa_mite", "x1": 100, "y1": 100, "x2": 140, "y2": 140, "conf": conf}]
                if idx == 0
                else []
            )
        )
        engine = FrameSenseEngine(pass1_model=p1, pass2_model=p2, pass3_model=p3)
        res = engine.run_sync(frame)

        assert res.diagnostics["triage_required"] is expected_triage
        if expected_triage:
            assert len(res.diagnostics["triage_detections"]) == 1
            assert res.diagnostics["triage_detections"][0]["pass"] == 3
            assert res.diagnostics["triage_detections"][0]["label"] == "varroa_mite"
        else:
            assert res.diagnostics["triage_detections"] == []

    def test_ultralytics_like_results_objects_and_zero_brood_zero_bee_guards(self) -> None:
        frame = _make_sharp_comb(1920, 1440)

        class _FakeTensor:
            def __init__(self, arr: np.ndarray) -> None:
                self._arr = arr

            def detach(self) -> "_FakeTensor":
                return self

            def cpu(self) -> "_FakeTensor":
                return self

            def numpy(self) -> np.ndarray:
                return self._arr

        fake_p1_result = SimpleNamespace(
            names={0: "capped_worker_brood", 3: "nectar"},
            boxes=SimpleNamespace(
                xyxy=_FakeTensor(np.array([[100.0, 100.0, 200.0, 200.0]], dtype=np.float32)),
                conf=_FakeTensor(np.array([0.55], dtype=np.float32)),  # in triage band [0.35, 0.65]
                cls=_FakeTensor(np.array([3], dtype=np.float32)),  # nectar -> no brood or empty cells
            ),
        )
        fake_p3_result = SimpleNamespace(
            names={0: "varroa_mite"},
            boxes=SimpleNamespace(
                xyxy=_FakeTensor(np.array([[40.0, 40.0, 70.0, 70.0]], dtype=np.float32)),
                conf=_FakeTensor(np.array([0.88], dtype=np.float32)),
                cls=_FakeTensor(np.array([0], dtype=np.float32)),
            ),
        )

        p3_calls = 0

        def _p3_once(img: np.ndarray, **kw: Any) -> Any:
            nonlocal p3_calls
            p3_calls += 1
            return [fake_p3_result] if p3_calls == 1 and img.shape[:2] == (640, 640) else []

        engine = FrameSenseEngine(
            pass1_model=lambda img, **kw: [fake_p1_result],
            pass2_model=lambda img, **kw: [],  # 0 adult bees -> per_100_bees uses max(0, 1)
            pass3_model=_p3_once,
        )
        res = engine.run_sync(frame)

        assert res.diagnostics["cell_counts"]["nectar"] == 1
        assert res.diagnostics["food_stores_pct"] == 100.0
        assert res.diagnostics["brood_solidity_pct"] == 0.0
        assert res.diagnostics["adult_bees"] == {"count": 0, "bee_coverage_pct": 0.0}
        assert res.diagnostics["issues"]["varroa_mite"]["count"] == 1
        assert res.diagnostics["issues"]["varroa_mite"]["per_100_bees"] == 100.0
        assert res.diagnostics["triage_required"] is True
        assert res.diagnostics["triage_detections"][0]["label"] == "nectar"

    def test_missing_weights_raises_file_not_found_lazily(self) -> None:
        engine = FrameSenseEngine(pass1_weights="/nonexistent/pass1.pt")
        # Rejected frame never touches weights
        rejected_res = engine.run_sync(_make_sharp_comb(320, 240))
        assert rejected_res.pest_screening_status == "REJECTED"

        # Accepted frame tries to load weights lazily
        with pytest.raises(FileNotFoundError):
            engine.run_sync(_make_sharp_comb(1280, 960))
