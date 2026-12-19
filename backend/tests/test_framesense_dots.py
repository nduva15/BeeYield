"""
Pytest Unit & FastAPI Integration Suite for FrameSense Scientific Dot Overlays.

Verifies:
1. Auto px/mm scale calibration:
   - Hexagonal cell pitch (4.9 mm A. m. scutellata ruler) priority over bee length
   - Median worker bee length fallback (11.5 mm) when >= 3 workers detected
   - Uncalibrated fallback safely disables egg dots
   - Resolution gating suppresses mites (<4.5 px/mm) and eggs (<8.0 px/mm) with
     bilingual EN/SW macro guidance
2. Egg parallax cone masking:
   - Macro frames (>=8.0 px/mm) keep central eggs (r <= 0.30 * min(W, H)) and
     mask out angled edge/corner eggs
   - Full-frame shots (<8.0 px/mm) suppress even central eggs and report
     `eggsConfirmed == "move_closer_macro_required"`
3. SAHI tile-overlap dot deduplication:
   - Same-category dots closer than 0.35 * cell_pitch_px collapse to the
     highest-confidence coordinate
   - Different categories sharing the same pixel coordinate (e.g., worker_bee
     carrying a varroa_mite) are both preserved
4. End-to-end FastAPI POST /api/v1/ai/triage/comb-photo returning camelCase
   `framesenseDots` matching FrameSenseDotOverlay.tsx
"""

from __future__ import annotations

import io
from typing import List

from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from backend.app.routers.beeyield_ai import router as beeyield_ai_router
from backend.app.services.beeyield_ai_state import (
    BeeYieldAIService,
    get_beeyield_ai_service,
)
from ml.beehealth_ai.beehealth.framesense_dots import (
    CellPrediction,
    SCUTELLATA_CELL_PITCH_MM,
    SCUTELLATA_WORKER_LENGTH_MM,
    build_framesense_dots,
    estimate_px_per_mm,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
    MicroCropScore,
    SEG_CAPPED_BROOD,
    SEG_EMPTY_BROOD_CELL,
)


def _make_worker(cx: float, cy: float, size: float, score: float = 0.90) -> DetectionBox:
    half = size * 0.5
    return DetectionBox(cx - half, cy - half, cx + half, cy + half, score, 0, "bee_body")


def _encode_png(width: int = 1000, height: int = 1000) -> bytes:
    rng = np.random.default_rng(21)
    arr = rng.integers(45, 195, size=(height, width, 3), dtype=np.uint8)
    # Distinct bright red patch on bee #1 so mock micro-classifier flags Varroa
    arr[440:540, 250:350, 0] = 250
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


# ===========================================================================
# 1. px/mm Auto-Calibration & Resolution Gating
# ===========================================================================


class TestFrameSenseScaleAutoCalibration:
    def test_cell_pitch_calibration_takes_priority_over_bee_length(self) -> None:
        # 8 cells with radius 24.5 px -> diameter 49.0 px -> 49.0 / 4.9 = 10.0 px/mm
        cells = [
            CellPrediction(
                cx=300.0 + i * 50.0,
                cy=500.0,
                radius_px=24.5,
                label="healthy_capped_brood",
                prob=0.88,
            )
            for i in range(8)
        ]
        # Workers would imply 5.0 px/mm, but cell pitch must win
        workers = [_make_worker(100.0 + i * 80.0, 200.0, 57.5) for i in range(4)]

        scale = estimate_px_per_mm(workers, cells)
        assert scale.method == "cell_pitch"
        assert scale.px_per_mm == pytest.approx(49.0 / SCUTELLATA_CELL_PITCH_MM, abs=0.05)
        assert scale.can_detect_bees is True
        assert scale.can_detect_mites_and_lesions is True
        assert scale.can_detect_eggs is True
        assert scale.guidance_en is None
        assert scale.guidance_sw is None

    def test_scutellata_worker_bee_length_fallback_calibration(self) -> None:
        # 4 workers with median length 57.5 px -> 57.5 / 11.5 = 5.0 px/mm
        workers = [
            _make_worker(150.0, 200.0, 54.0),
            _make_worker(300.0, 200.0, 57.5),
            _make_worker(450.0, 200.0, 57.5),
            _make_worker(600.0, 200.0, 62.0),
        ]
        scale = estimate_px_per_mm(workers, cells=[])
        assert scale.method == "scutellata_bee_length"
        assert scale.px_per_mm == pytest.approx(57.5 / SCUTELLATA_WORKER_LENGTH_MM, abs=0.05)
        assert scale.can_detect_bees is True
        assert scale.can_detect_mites_and_lesions is True
        assert scale.can_detect_eggs is False
        assert scale.guidance_en is not None and "8-14 cm" in scale.guidance_en
        assert scale.guidance_sw is not None and "sm 8-14" in scale.guidance_sw

    def test_uncalibrated_frame_safely_suppresses_egg_dots(self) -> None:
        # Only 1 worker (<3 required) and 0 cells -> uncalibrated
        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[_make_worker(500.0, 500.0, 40.0)],
            cell_predictions=[
                CellPrediction(cx=500.0, cy=500.0, radius_px=20.0, label="egg", prob=0.95)
            ],
        )
        assert payload.scale.method == "uncalibrated"
        assert payload.scale.px_per_mm is None
        assert "egg" in payload.suppressed_categories
        assert payload.counts_by_category.get("egg", 0) == 0
        assert payload.colony_health_indicators["eggsConfirmed"] == "move_closer_macro_required"

    def test_low_resolution_full_frame_suppresses_mites_and_eggs_keeps_bees(self) -> None:
        # 3 workers at 34.5 px -> 3.0 px/mm (>=1.8 bees, <4.5 mites, <8.0 eggs)
        workers = [
            _make_worker(200.0, 500.0, 34.5),
            _make_worker(400.0, 500.0, 34.5),
            _make_worker(600.0, 500.0, 34.5),
        ]
        mite_box = DetectionBox(190.0, 490.0, 210.0, 510.0, 0.91, 90, "varroa_mite")
        egg_cell = CellPrediction(cx=500.0, cy=500.0, radius_px=7.5, label="egg", prob=0.93)

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=workers,
            verified_mite_boxes=[mite_box],
            cell_predictions=[egg_cell],
        )
        assert payload.scale.px_per_mm == pytest.approx(3.0, abs=0.05)
        assert payload.counts_by_category["worker_bee"] == 3
        assert payload.counts_by_category.get("varroa_mite", 0) == 0
        assert payload.counts_by_category.get("egg", 0) == 0
        assert "varroa_mite" in payload.suppressed_categories
        assert "egg" in payload.suppressed_categories

    def test_full_frame_2_px_per_mm_emits_macroscopic_cells_with_source_boxes(self) -> None:
        # Full-frame comb at 2.0 px/mm (>=1.8 macroscopic cell gate, <4.5 mites, <8.0 eggs)
        cells = [
            CellPrediction(cx=200.0, cy=200.0, radius_px=5.0, label="healthy_capped_brood", prob=0.52),
            CellPrediction(cx=240.0, cy=200.0, radius_px=5.0, label="pollen_cell", prob=0.45),
            CellPrediction(cx=280.0, cy=200.0, radius_px=5.0, label="nectar_honey_cell", prob=0.38),
            CellPrediction(cx=320.0, cy=200.0, radius_px=5.0, label="empty_cell", prob=0.50),
            CellPrediction(cx=500.0, cy=500.0, radius_px=5.0, label="egg", prob=0.94),
        ]
        mite_box = DetectionBox(195.0, 195.0, 205.0, 205.0, 0.90, 90, "varroa_mite")

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            verified_mite_boxes=[mite_box],
            cell_predictions=cells,
            explicit_px_per_mm=2.0,
        )
        for cat in ("healthy_capped_brood", "pollen_cell", "nectar_honey_cell", "empty_cell"):
            assert payload.counts_by_category.get(cat, 0) == 1
            assert cat not in payload.suppressed_categories
        assert payload.counts_by_category.get("varroa_mite", 0) == 0
        assert payload.counts_by_category.get("egg", 0) == 0
        assert "varroa_mite" in payload.suppressed_categories
        assert "egg" in payload.suppressed_categories

        # Every emitted cell marker carries a physical source_box for Cell Boxes mode
        for dot in payload.dots:
            assert dot.source_box is not None
            assert dot.source_box["x2"] > dot.source_box["x1"]
            assert dot.source_box["y2"] > dot.source_box["y1"]


# ===========================================================================
# 2. Egg Parallax Cone Masking
# ===========================================================================


class TestFrameSenseEggParallaxCone:
    def test_macro_frame_keeps_central_eggs_and_masks_edge_parallax_eggs(self) -> None:
        # 1000x1000 macro image at 10.0 px/mm -> central cone radius = 0.30 * 1000 = 300 px
        # Center = (500, 500)
        inside_center = CellPrediction(cx=500.0, cy=500.0, radius_px=24.5, label="egg", prob=0.92)
        inside_boundary = CellPrediction(cx=790.0, cy=500.0, radius_px=24.5, label="egg", prob=0.88)  # r=290 <= 300
        outside_edge = CellPrediction(cx=850.0, cy=500.0, radius_px=24.5, label="egg", prob=0.96)     # r=350 > 300
        outside_corner = CellPrediction(cx=80.0, cy=90.0, radius_px=24.5, label="egg", prob=0.97)
        # Non-egg cells near edges (e.g. capped brood) are NOT parallax-masked
        edge_capped_brood = CellPrediction(
            cx=90.0, cy=90.0, radius_px=24.5, label="healthy_capped_brood", prob=0.91
        )

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            cell_predictions=[
                inside_center,
                inside_boundary,
                outside_edge,
                outside_corner,
                edge_capped_brood,
            ],
            explicit_px_per_mm=10.0,
        )

        egg_dots = [d for d in payload.dots if d.category == "egg"]
        assert len(egg_dots) == 2
        egg_xs = sorted(d.x_px for d in egg_dots)
        assert egg_xs == [500.0, 790.0]
        assert payload.colony_health_indicators["eggsConfirmed"] is True
        assert payload.counts_by_category["healthy_capped_brood"] == 1

    def test_central_egg_still_blocked_when_px_per_mm_below_8(self) -> None:
        # Even dead-center egg at 7.5 px/mm (<8.0) must be suppressed
        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[],
            cell_predictions=[
                CellPrediction(cx=500.0, cy=500.0, radius_px=18.0, label="egg", prob=0.96)
            ],
            explicit_px_per_mm=7.5,
        )
        assert payload.counts_by_category.get("egg", 0) == 0
        assert "egg" in payload.suppressed_categories
        assert payload.colony_health_indicators["eggsConfirmed"] == "move_closer_macro_required"


# ===========================================================================
# 3. SAHI Overlap Dot Deduplication
# ===========================================================================


class TestFrameSenseSahiDeduplication:
    def test_same_category_sahi_overlap_dots_collapse_to_highest_confidence(self) -> None:
        # At 10.0 px/mm, min_dedup_px = 0.35 * 4.9 * 10.0 = 17.15 px
        dup_low = _make_worker(400.0, 400.0, size=115.0, score=0.72)
        dup_high = _make_worker(410.0, 404.0, size=115.0, score=0.95)  # dist ~10.8 px < 17.15 px
        distinct = _make_worker(520.0, 400.0, size=115.0, score=0.84)  # dist 110 px > 17.15 px

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[dup_low, dup_high, distinct],
            explicit_px_per_mm=10.0,
        )
        worker_dots = [d for d in payload.dots if d.category == "worker_bee"]
        assert len(worker_dots) == 2
        probs = sorted(d.calibrated_prob for d in worker_dots)
        assert probs == pytest.approx([0.84, 0.95], abs=1e-4)
        kept_top = max(worker_dots, key=lambda d: d.calibrated_prob)
        assert kept_top.x_px == pytest.approx(410.0)
        assert kept_top.y_px == pytest.approx(404.0)

    def test_different_categories_at_same_centroid_are_both_preserved(self) -> None:
        # A Varroa mite sitting directly on top of a worker bee must keep BOTH dots
        bee = _make_worker(400.0, 400.0, size=115.0, score=0.92)
        mite_on_same_bee = DetectionBox(342.5, 342.5, 457.5, 457.5, 0.89, 90, "varroa_mite")

        payload = build_framesense_dots(
            image_hw=(1000, 1000),
            detections=[bee],
            verified_mite_boxes=[mite_on_same_bee],
            explicit_px_per_mm=10.0,
        )
        categories = {d.category for d in payload.dots}
        assert categories == {"worker_bee", "varroa_mite"}
        assert payload.counts_by_category["worker_bee"] == 1
        assert payload.counts_by_category["varroa_mite"] == 1


# ===========================================================================
# 4. FastAPI Integration: POST /api/v1/ai/triage/comb-photo -> framesenseDots
# ===========================================================================


class TestCombPhotoEndpointFrameSenseIntegration:
    def test_comb_photo_returns_grounded_framesense_dots_contract(self) -> None:
        """
        Exercises POST /api/v1/ai/triage/comb-photo with:
          1. Mode B (>=1600 px, 1600x1600) macro comb:
             - 3 workers of size 100px -> auto-calibrates 100 / 11.5 = 8.70 px/mm (>=8.0)
             - Bee #1 triggers Stage-2 Varroa dot (prob=0.91)
             - Queen bee spotted (prob=0.93)
             - Cell predictor returns 1 central egg (kept), 1 corner egg (masked),
               1 healthy capped brood cell, and 1 suspected disease lesion (disclosure ON)
          2. Mode A (<1600 px, 1000x1000) image suppresses varroa_mite dots into suppressedCategories.
        """
        # Avoid SAHI tile duplication by returning detections only on the top-left tile
        seen_tiles = {"count": 0}

        def mock_detector(_tile: np.ndarray) -> List[DetectionBox]:
            seen_tiles["count"] += 1
            if seen_tiles["count"] > 1:
                return []
            return [
                # Bee #1 sits on the bright red patch [250:350, 440:540]
                DetectionBox(250.0, 440.0, 350.0, 540.0, 0.94, 0, "bee_body"),
                DetectionBox(100.0, 100.0, 200.0, 200.0, 0.91, 0, "bee_body"),
                DetectionBox(420.0, 120.0, 520.0, 220.0, 0.89, 0, "bee_body"),
                DetectionBox(360.0, 320.0, 510.0, 410.0, 0.93, 1, "queen_bee"),
            ]

        def mock_micro(crop_rgb: np.ndarray) -> MicroCropScore:
            has_mite = float(np.mean(crop_rgb[:, :, 0])) > 210.0
            return MicroCropScore(
                phoretic_varroa=0.91 if has_mite else 0.04,
                deformed_wing=0.05,
                chalkbrood_debris=0.02,
            )

        def mock_brood_seg(_img: np.ndarray) -> np.ndarray:
            mask = np.full((100, 100), SEG_CAPPED_BROOD, dtype=np.uint8)
            mask[:10, :] = SEG_EMPTY_BROOD_CELL  # 90% healthy solid
            return mask

        def mock_cell_predictor(img: np.ndarray) -> List[CellPrediction]:
            h, w = img.shape[:2]
            cx, cy = w * 0.5, h * 0.5
            return [
                CellPrediction(cx=cx, cy=cy, radius_px=22.0, label="egg", prob=0.92),
                CellPrediction(cx=50.0, cy=50.0, radius_px=22.0, label="egg", prob=0.95),
                CellPrediction(
                    cx=cx + 60.0, cy=cy, radius_px=22.0, label="healthy_capped_brood", prob=0.90
                ),
                CellPrediction(
                    cx=cx + 110.0,
                    cy=cy,
                    radius_px=22.0,
                    label="suspected_disease_cell",
                    prob=0.84,
                    sub_label="perforated_capping",
                ),
            ]

        runner = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None),
            entrance_detector=mock_detector,
            micro_classifier=mock_micro,
            brood_segmenter=mock_brood_seg,
        )
        # Attach optional Layer-2 hexagonal cell predictor hook
        runner.cell_predictor = mock_cell_predictor

        app = FastAPI()
        app.include_router(beeyield_ai_router)
        svc = BeeYieldAIService(edge_runner=runner)
        app.dependency_overrides[get_beeyield_ai_service] = lambda: svc
        client = TestClient(app)

        resp = client.post(
            "/api/v1/ai/triage/comb-photo",
            files={"image": ("macro_comb.png", _encode_png(1600, 1600), "image/png")},
            data={
                "hive_id": "KBZ-KTBH-042",
                "hive_type": "ktbh",
                "lighting_bucket": "shade",
                "optical_tier": "optimal",
                "tenengrad_score": "78.0",
                "ood_prob": "0.95",
            },
        )
        assert resp.status_code == 200
        body = resp.json()

        assert body["requiresClinicalDisclosure"] is True
        fs = body["framesenseDots"]
        assert fs["imageWidth"] == 1600
        assert fs["imageHeight"] == 1600

        # Auto-calibrated from 3 x 100px workers -> 100 / 11.5 = 8.70 px/mm
        assert fs["scale"]["method"] == "scutellata_bee_length"
        assert fs["scale"]["pxPerMm"] == pytest.approx(8.70, abs=0.05)
        assert fs["scale"]["canDetectEggs"] is True
        assert fs["scale"]["canDetectMitesAndLesions"] is True

        # Central egg kept, corner egg masked out by parallax cone
        counts = fs["countsByCategory"]
        assert counts["worker_bee"] == 3
        assert counts["queen_bee"] == 1
        assert counts["varroa_mite"] == 1
        assert counts["egg"] == 1
        assert counts["healthy_capped_brood"] == 1
        assert counts["suspected_disease_cell"] == 1

        # Verify honest clinical framing on lesion & mite dots
        health = fs["colonyHealthIndicators"]
        assert health["visibleBees"] == 4
        assert health["queenSpotted"] is True
        assert health["eggsConfirmed"] is True
        assert health["verifiedMiteDots"] == 1
        assert health["suspectedDiseaseCells"] == 1

        lesion_dots = [d for d in fs["dots"] if d["category"] == "suspected_disease_cell"]
        assert len(lesion_dots) == 1
        assert lesion_dots[0]["requiresPhysicalConfirmation"] is True
        assert lesion_dots[0]["subLabel"] == "perforated_capping"

        # Mode A (<1600 px) must suppress varroa_mite dots into suppressedCategories
        seen_tiles["count"] = 0
        resp_mode_a = client.post(
            "/api/v1/ai/triage/comb-photo",
            files={"image": ("std_comb.png", _encode_png(1000, 1000), "image/png")},
            data={
                "hive_id": "KBZ-KTBH-042",
                "hive_type": "ktbh",
                "lighting_bucket": "shade",
                "optical_tier": "optimal",
                "tenengrad_score": "78.0",
                "ood_prob": "0.95",
            },
        )
        assert resp_mode_a.status_code == 200
        fs_a = resp_mode_a.json()["framesenseDots"]
        assert fs_a["countsByCategory"].get("varroa_mite", 0) == 0
        assert "varroa_mite" in fs_a["suppressedCategories"]
