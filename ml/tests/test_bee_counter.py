"""Black-box acceptance tests for Milestone M3:
Bee Counter Model, Clean-Room Training/Eval Contracts & Pipeline Integration.

Covers:
1. `count_bees_in_frame` invariants (`ml/beehealth_ai/beehealth/bee_counter.py`):
   - Deterministic output on identical RGB frames.
   - Zero fabrication on uniform/blank/solid/periodic-checkerboard frames.
   - Bee-containing comb frames (including >= 1200 px 2x2 tiled frames) return
     `bee_count > 0`, normalized `BeeCandidate` boxes in `[0, 1]`,
     `coverage_fraction in [0, 1]`, `bee_density_per_dm2` when `px_per_mm` is set,
     and `is_calibrated is True` with `bee_counter_v1.json`.
   - Tier-2 `tier2_detections` pass-through preserves detector boxes and sets
     `method == "yolo_p2_pass2"`.
2. Training/eval script & artifact contracts (`train_bee_counter.py`,
   `bee_counter_v1.json`, `bee_counter_eval_report.json`,
   `docs/BEE_COUNTER_RESEARCH_SYNTHESIS.md`):
   - Size ceilings (`bee_counter_v1.json <= 500 KB`, `bee_counter_eval_report.json <= 100 KB`).
   - Research doc cites web, GitHub, academic DOIs, datasets, PRDs, and supervision.
   - `filter_approved_sources` rejects `GPL-3.0`, `CC-BY-NC-4.0`, `AGPL-3.0`.
   - `deduplicate_entries` + `split_grouped_70_15_15` enforce zero SHA-256 and group leakage.
   - `bee_counter_eval_report.json` contains `test_metrics`, `comb_frame_loocv_metrics`,
     baseline ablation (`mae_improvement > 0`), and `zero_bee_negative_check.all_zero is True`.
3. Core & ML-API integration:
   - `analyze_frame_sense` populates `total_bees` / `bee_boxes` and renders `#00E5FF`
     Layer-2 centroid markers via `framesense_render.py`.
   - `FrameSenseV3Pipeline()` defaults `use_bee_counter=False` (`adult_bee_count == 0`
     with no detector), while `FrameSenseV3Config(use_bee_counter=True)` counts bees.
   - `ImageAnalysisService.analyze_image` blocks `count_bees_in_frame` when
     `optical_quality["tier"] == "rejected"` and populates bee counts when passing.
   - `services/ml-api` `analyze_comb_three_pass` populates `beeCount` / `beeCountMethod`
     while keeping `abstained=True` when pathology/cell weights are absent.
"""

from __future__ import annotations

import hashlib
import importlib
import io
import json
from pathlib import Path
import sys
import time
from typing import Any, Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.beehealth_ai.beehealth.bee_counter import (  # noqa: E402
    BeeCountResult,
    count_bees_in_frame,
)
from ml.beehealth_ai.beehealth.framesense import analyze_frame_sense  # noqa: E402
from ml.beehealth_ai.beehealth.framesense_render import render_framesense_overlay  # noqa: E402
from ml.beehealth_ai.beehealth.framesense_v3 import (  # noqa: E402
    FrameSenseV3Config,
    FrameSenseV3Pipeline,
)
from ml.beehealth_ai.scripts.train_bee_counter import (  # noqa: E402
    SampleEntry,
    deduplicate_entries,
    filter_approved_sources,
    split_grouped_70_15_15,
)

WEIGHTS_PATH = REPO_ROOT / "ml" / "beehealth_ai" / "weights" / "bee_counter_v1.json"
REPORT_PATH = REPO_ROOT / "ml" / "beehealth_ai" / "reports" / "bee_counter_eval_report.json"
RESEARCH_DOC_PATH = REPO_ROOT / "docs" / "BEE_COUNTER_RESEARCH_SYNTHESIS.md"


def _make_comb_with_bees_rgb(
    width: int = 800,
    height: int = 600,
    *,
    num_bees: int = 18,
    seed: int = 7,
) -> np.ndarray:
    """Create a sharp warm-wax honeycomb frame populated with textured bee-like bodies."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:height, 0:width]
    wax_pat = (
        np.sin(2.0 * np.pi * xx / 12.0) * np.cos(2.0 * np.pi * yy / 12.0)
        + 0.35 * np.sin(2.0 * np.pi * (xx + yy) / 8.0)
    )
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(182 + 42 * wax_pat, 60, 238).astype(np.uint8)
    rgb[:, :, 1] = np.clip(130 + 34 * wax_pat, 40, 200).astype(np.uint8)
    rgb[:, :, 2] = np.clip(45 + 14 * wax_pat, 15, 100).astype(np.uint8)

    img = Image.fromarray(rgb, mode="RGB")
    draw = ImageDraw.Draw(img)
    cols = max(3, int(round(np.sqrt(num_bees * (width / float(height))))))
    rows = max(2, int(np.ceil(num_bees / float(cols))))
    bw = max(14, int(round(width * 0.032)))
    bh = max(24, int(round(height * 0.068)))
    placed = 0
    for r in range(rows):
        for c in range(cols):
            if placed >= num_bees:
                break
            cx = int(round((c + 0.5) * width / cols + rng.integers(-6, 7)))
            cy = int(round((r + 0.5) * height / rows + rng.integers(-6, 7)))
            # Dark thorax/head + amber-striped abdomen + wing glint for realistic local contrast
            draw.ellipse([cx - bw, cy - bh, cx + bw, cy + bh], fill=(24, 18, 12), outline=(10, 8, 6))
            draw.ellipse(
                [cx - int(bw * 0.65), cy - int(bh * 0.35), cx + int(bw * 0.65), cy + int(bh * 0.2)],
                fill=(195, 130, 32),
            )
            draw.ellipse(
                [cx - int(bw * 0.55), cy + int(bh * 0.25), cx + int(bw * 0.55), cy + int(bh * 0.65)],
                fill=(170, 110, 26),
            )
            draw.ellipse(
                [cx - int(bw * 0.25), cy - int(bh * 0.75), cx + int(bw * 0.25), cy - int(bh * 0.4)],
                fill=(185, 175, 160),
            )
            placed += 1
    return np.asarray(img, dtype=np.uint8)


def _encode_jpeg_bytes(rgb: np.ndarray, quality: int = 90) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 1. `count_bees_in_frame` Invariants
# ---------------------------------------------------------------------------


def test_count_bees_in_frame_determinism_zero_fabrication_and_tiling() -> None:
    # A) Zero fabrication on blank, solid, and periodic bee-free checkerboards
    for color in ((0, 0, 0), (255, 255, 255), (128, 128, 128), (180, 135, 55)):
        solid = np.full((240, 320, 3), color, dtype=np.uint8)
        res = count_bees_in_frame(solid)
        assert res.bee_count == 0
        assert res.candidates == []
        assert res.coverage_fraction == 0.0

    yy, xx = np.mgrid[0:240, 0:320]
    pat = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    checker = np.stack([120 + 75 * pat, 88 + 55 * pat, 32 + 20 * pat], axis=2).astype(np.uint8)
    res_cb = count_bees_in_frame(checker)
    assert res_cb.bee_count == 0
    assert res_cb.candidates == []

    # B) Determinism + calibrated count + spatial candidates + density on standard & >=1200px tiled frames
    for w, h, n_bees in ((800, 600, 16), (1600, 1200, 24)):
        frame = _make_comb_with_bees_rgb(w, h, num_bees=n_bees, seed=11)
        r1 = count_bees_in_frame(frame, px_per_mm=6.0)
        r2 = count_bees_in_frame(frame, px_per_mm=6.0)
        assert isinstance(r1, BeeCountResult)
        assert r1.bee_count == r2.bee_count
        assert r1.candidates == r2.candidates
        assert r1.is_calibrated is True
        assert r1.method == "calibrated_density_blob_v1"
        assert r1.bee_count > 0
        assert len(r1.candidates) > 0
        assert 0.0 <= r1.coverage_fraction <= 1.0
        assert r1.bee_density_per_dm2 is not None and r1.bee_density_per_dm2 > 0.0
        for cand in r1.candidates:
            assert 0.0 <= cand.x1_norm <= cand.cx_norm <= cand.x2_norm <= 1.0
            assert 0.0 <= cand.y1_norm <= cand.cy_norm <= cand.y2_norm <= 1.0
            assert 0.0 < cand.confidence <= 1.0


def test_count_bees_in_frame_tier2_passthrough() -> None:
    frame = _make_comb_with_bees_rgb(800, 600, num_bees=4)
    tier2 = [
        {"x1_norm": 0.1, "y1_norm": 0.2, "x2_norm": 0.2, "y2_norm": 0.3, "confidence": 0.94},
        {"x1_norm": 0.4, "y1_norm": 0.5, "x2_norm": 0.5, "y2_norm": 0.6, "confidence": 0.88},
    ]
    res = count_bees_in_frame(frame, px_per_mm=5.0, tier2_detections=tier2)
    assert res.method == "yolo_p2_pass2"
    assert res.bee_count == 2
    assert res.raw_candidate_count == 2
    assert len(res.candidates) == 2
    assert res.candidates[0].x1_norm == pytest.approx(0.1)
    assert res.bee_density_per_dm2 is not None and res.bee_density_per_dm2 > 0.0


# ---------------------------------------------------------------------------
# 2. Training/Eval Script & Committed Artifact Contracts
# ---------------------------------------------------------------------------


def test_artifacts_size_ceilings_eval_report_and_research_synthesis() -> None:
    assert WEIGHTS_PATH.is_file()
    assert WEIGHTS_PATH.stat().st_size <= 500 * 1024
    assert REPORT_PATH.is_file()
    assert REPORT_PATH.stat().st_size <= 100 * 1024
    assert RESEARCH_DOC_PATH.is_file()

    doc_text = RESEARCH_DOC_PATH.read_text(encoding="utf-8")
    for required_token in ("https://github.com/", "doi.org/", "PRD", "GPL-3.0", "CC-BY-NC-4.0", "Supervision"):
        assert required_token.lower() in doc_text.lower(), f"Missing {required_token!r} in research doc"

    report = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    for key in ("test_metrics", "comb_frame_loocv_metrics", "ablation_uncalibrated_vs_trained", "zero_bee_negative_check"):
        assert key in report
    for metric_k in ("mae", "rmse", "mape_pct", "r2", "acc_at_pm3_pct", "acc_at_pm10pct"):
        assert metric_k in report["test_metrics"]
    assert report["ablation_uncalibrated_vs_trained"]["mae_improvement"] > 0.0
    assert report["comb_frame_loocv_metrics"]["mae_improvement"] > 0.0
    assert report["zero_bee_negative_check"]["all_zero"] is True


def test_license_gate_dedup_and_group_disjoint_split() -> None:
    sources = [
        {"name": "ok_mit", "license": "MIT"},
        {"name": "ok_ccby", "license": "CC-BY-4.0"},
        {"name": "bad_gpl", "license": "GPL-3.0"},
        {"name": "bad_nc", "license": "CC-BY-NC-4.0"},
        {"name": "bad_agpl", "license": "AGPL-3.0"},
    ]
    kept, rejected = filter_approved_sources(sources)
    assert [s["name"] for s in kept] == ["ok_mit", "ok_ccby"]
    assert {s["name"] for s in rejected} == {"bad_gpl", "bad_nc", "bad_agpl"}

    def _entry(idx: int, grp: str, tier: str, sha_seed: str, dh: int) -> SampleEntry:
        return SampleEntry(
            sample_id=f"s_{idx}",
            source="test_src",
            license_id="MIT",
            group_id=grp,
            density_tier=tier,
            true_count=idx + 1,
            sha256=hashlib.sha256(sha_seed.encode("utf-8")).hexdigest(),
            dhash=dh,
            features=np.zeros(22, dtype=np.float32),
            raw_candidates=idx,
        )

    entries = [
        _entry(0, "g1", "comb_frame", "dup_img", 0b1010101),
        _entry(1, "g1", "comb_frame", "dup_img", 0b1010101),  # exact SHA duplicate
        _entry(2, "g2", "comb_frame", "near_img", 0b1010100),  # dHash distance 1 <= 4
        _entry(3, "g3", "comb_frame", "u3", 0xFF00000000000001),
        _entry(4, "g4", "comb_frame", "u4", 0x00FF000000000002),
        _entry(5, "g5", "comb_frame", "u5", 0x0000FF0000000004),
        _entry(6, "g6", "comb_frame", "u6", 0x000000FF00000008),
        _entry(7, "g7", "comb_frame", "u7", 0x00000000FF000010),
        _entry(8, "g8", "comb_frame", "u8", 0x0000000000FF0020),
        _entry(9, "sg1", "sparse", "s1", 0x1111000000000000),
        _entry(10, "sg2", "sparse", "s2", 0x2222000000000000),
        _entry(11, "sg3", "sparse", "s3", 0x4444000000000000),
        _entry(12, "zg1", "zero", "z1", 0x8888000000000000),
        _entry(13, "zg2", "zero", "z2", 0x0F0F000000000000),
        _entry(14, "zg3", "zero", "z3", 0xF0F0000000000000),
    ]
    deduped, dropped = deduplicate_entries(entries, max_hamming=4)
    assert dropped == 2
    splits = split_grouped_70_15_15(deduped, seed=42)
    for a, b in (("train", "val"), ("train", "test"), ("val", "test")):
        assert {e.group_id for e in splits[a]}.isdisjoint({e.group_id for e in splits[b]})
        assert {e.sha256 for e in splits[a]}.isdisjoint({e.sha256 for e in splits[b]})


# ---------------------------------------------------------------------------
# 3. Core FrameSense, FrameSenseV3, Backend Service & ML-API Integration
# ---------------------------------------------------------------------------


def test_framesense_and_framesense_v3_integration() -> None:
    comb_rgb = _make_comb_with_bees_rgb(1600, 1200, num_bees=20, seed=21)

    # A) analyze_frame_sense auto-counts bees when bee_boxes=None and renders cyan centroids
    fs_res = analyze_frame_sense(comb_rgb)
    assert fs_res.comb_found is True
    assert fs_res.total_bees > 0
    assert len(fs_res.bee_boxes) > 0

    ov_jpeg = render_framesense_overlay(comb_rgb, fs_res, channel="whatsapp", pipeline_mode="mode_b")
    with Image.open(io.BytesIO(ov_jpeg)) as ov_img:
        assert ov_img.format == "JPEG" and ov_img.mode == "RGB"
        ov_arr = np.asarray(ov_img, dtype=np.uint8)
        cyan_pixels = (ov_arr[:, :, 0] < 90) & (ov_arr[:, :, 1] > 165) & (ov_arr[:, :, 2] > 175)
        assert int(np.count_nonzero(cyan_pixels)) >= 10, "Expected Layer-2 #00E5FF cyan centroid pixels"

    # B) FrameSenseV3Pipeline default keeps use_bee_counter=False (zero fabrication without detector)
    pipe_default = FrameSenseV3Pipeline()
    assert pipe_default.use_bee_counter is False
    res_default = pipe_default.run(comb_rgb, return_overlay=False)
    assert res_default.adult_bee_count == 0

    # C) FrameSenseV3Pipeline(FrameSenseV3Config(use_bee_counter=True)) populates Pass-2 bees
    pipe_enabled = FrameSenseV3Pipeline(FrameSenseV3Config(use_bee_counter=True))
    res_enabled = pipe_enabled.run(comb_rgb, return_overlay=False)
    assert res_enabled.adult_bee_count > 0
    assert len(res_enabled.bee_boxes) > 0
    assert res_enabled.bee_count_method == "calibrated_density_blob_v1"
    assert res_enabled.bee_count_confidence is not None and res_enabled.bee_count_confidence > 0.0


@pytest.mark.asyncio
async def test_backend_image_analysis_service_respects_tier3_reject_and_counts_on_pass(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backend_root = REPO_ROOT / "backend"
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(backend_root))

        ias_mod = importlib.import_module("app.services.image_analysis_service")
        monkeypatch.setattr(ias_mod.settings, "ML_API_URL", None, raising=False)
        monkeypatch.setattr(ias_mod.ImageAnalysisService, "_get_detector", classmethod(lambda cls: None))
        monkeypatch.setattr(ias_mod.ImageAnalysisService, "_get_beehealth_onnx_session", classmethod(lambda cls: None))

        # 1) Tier-3 Optical Gate Rejected (uniform dark/blurry frame) -> zero fabrication, 0 bees
        blurry_bytes = _encode_jpeg_bytes(np.full((480, 640, 3), 12, dtype=np.uint8))
        rej_out = await ias_mod.ImageAnalysisService.analyze_image(blurry_bytes, user_id="u-test-1")
        assert rej_out["optical_quality"]["tier"] == "rejected"
        assert rej_out["bee_count"] == 0
        assert rej_out["detections"] == []
        assert rej_out["uncertainty_flagged"] is True

        # 2) Optical Gate Passed -> calibrated bee counter populates bee_count & detections
        sharp_bytes = _encode_jpeg_bytes(_make_comb_with_bees_rgb(800, 600, num_bees=18, seed=31))
        ok_out = await ias_mod.ImageAnalysisService.analyze_image(sharp_bytes, user_id="u-test-1")
        assert ok_out["optical_quality"]["gate_passed"] is True
        assert ok_out["bee_count"] > 0
        assert ok_out["bee_count_method"] == "calibrated_density_blob_v1"
        assert len(ok_out["detections"]) > 0
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path


def test_ml_api_analyze_comb_three_pass_uses_bee_counter_and_preserves_abstained() -> None:
    ml_api_root = REPO_ROOT / "services" / "ml-api"
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(ml_api_root))

        inf_mod = importlib.import_module("app.inference")
        pipeline = inf_mod.BeeVisionPipeline()
        comb_bytes = _encode_jpeg_bytes(_make_comb_with_bees_rgb(1600, 1200, num_bees=20, seed=41))
        out = pipeline.analyze_comb_three_pass(
            image_bytes=comb_bytes,
            hive_id="H-M3",
            include_overlay=False,
            channel="whatsapp",
        )
        assert out["rejected"] is False
        payload = out["payload"]
        assert payload["abstained"] is True  # pathology/cell YOLO weights still unmounted
        assert payload["beeCount"]["totalVisibleBees"] > 0
        assert payload["beeCount"]["beeCountMethod"] == "calibrated_density_blob_v1"
        assert payload["beeCountMethod"] == "calibrated_density_blob_v1"
        assert payload["beeCountConfidence"] is not None and payload["beeCountConfidence"] > 0.0
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path


def _make_hex_comb_rgb(width: int = 480, height: int = 320, *, pitch: int = 32) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width]
    hex_wave = (
        np.cos(2.0 * np.pi * xx / float(pitch))
        + np.cos(2.0 * np.pi * (0.5 * xx + 0.8660254 * yy) / float(pitch))
        + np.cos(2.0 * np.pi * (-0.5 * xx + 0.8660254 * yy) / float(pitch))
    )
    cell_tone = np.clip(0.5 + 0.35 * hex_wave, 0.0, 1.0).astype(np.float32)
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = (130 + 70 * cell_tone).astype(np.uint8)
    rgb[:, :, 1] = (92 + 52 * cell_tone).astype(np.uint8)
    rgb[:, :, 2] = (32 + 22 * cell_tone).astype(np.uint8)
    return rgb


def test_bee_counter_negative_and_boundary_regressions() -> None:
    # 1. Periodic bee-free hexagonal comb grids across (320,240), (800,600), (1600,1200) & pitch (20,32,48) -> 0 bees
    for width, height in ((320, 240), (800, 600), (1600, 1200)):
        for pitch in (20, 32, 48):
            hex_comb = _make_hex_comb_rgb(width, height, pitch=pitch)
            res_hex = count_bees_in_frame(hex_comb)
            assert res_hex.bee_count == 0, f"Expected 0 bees on ({width}x{height}) pitch={pitch}, got {res_hex.bee_count}"
            assert res_hex.candidates == []

    # 2. Warm-amber comb & 640x480 pitch=18 periodic hex comb with flat dark 40x60 cavity patch -> 0 bees
    rng = np.random.default_rng(7)
    cavity_comb = np.zeros((320, 480, 3), dtype=np.uint8)
    cavity_comb[:, :, 0] = rng.integers(175, 225, size=(320, 480), dtype=np.uint8)
    cavity_comb[:, :, 1] = rng.integers(115, 155, size=(320, 480), dtype=np.uint8)
    cavity_comb[:, :, 2] = rng.integers(40, 75, size=(320, 480), dtype=np.uint8)
    cavity_comb[::4, ::4, :] = (cavity_comb[::4, ::4, :].astype(np.int16) - 40).clip(0, 255).astype(np.uint8)
    cavity_comb[120:160, 200:260, :] = 35
    res_cav = count_bees_in_frame(cavity_comb)
    assert res_cav.bee_count == 0
    assert res_cav.candidates == []

    hex_cav = _make_hex_comb_rgb(640, 480, pitch=18)
    hex_cav[120:160, 200:260, :] = 35
    res_hex_cav = count_bees_in_frame(hex_cav)
    assert res_hex_cav.bee_count == 0
    assert res_hex_cav.candidates == []

    # 3. Tiny 2x2 and 15x15 frames -> 0 bees
    for dim in (2, 15):
        tiny = rng.integers(0, 255, size=(dim, dim, 3), dtype=np.uint8)
        res_tiny = count_bees_in_frame(tiny)
        assert res_tiny.bee_count == 0
        assert res_tiny.candidates == []

    # 4. All-False comb_mask -> 0 bees; mismatched-shape comb_mask -> ValueError
    bees_rgb = _make_comb_with_bees_rgb(800, 600, num_bees=16, seed=19)
    res_false_mask = count_bees_in_frame(bees_rgb, comb_mask=np.zeros((600, 800), dtype=bool))
    assert res_false_mask.bee_count == 0
    assert res_false_mask.candidates == []
    with pytest.raises(ValueError):
        count_bees_in_frame(bees_rgb, comb_mask=np.ones((100, 100), dtype=bool))

    # 5. FrameSenseV3Pipeline(use_bee_counter=True) returns 0 bees on optical-rejected and comb_found=False frames
    pipe = FrameSenseV3Pipeline(FrameSenseV3Config(use_bee_counter=True))
    res_rej = pipe.run(np.full((480, 640, 3), 12, dtype=np.uint8), return_overlay=False)
    assert res_rej.optical_gate.passed is False
    assert res_rej.adult_bee_count == 0

    blue_sky = np.zeros((480, 640, 3), dtype=np.uint8)
    blue_sky[:, :, 2] = 210
    blue_sky[::8, ::8, 2] = 150
    res_no_comb = pipe.run(blue_sky, return_overlay=False)
    assert res_no_comb.comb_found is False
    assert res_no_comb.adult_bee_count == 0

    # 6. 4000x3000 frame runs in <= 500 ms on CPU without count explosion
    huge_rgb = _make_comb_with_bees_rgb(4000, 3000, num_bees=24, seed=55)
    t0 = time.perf_counter()
    res_huge = count_bees_in_frame(huge_rgb)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms <= 500.0, f"4000x3000 inference took {elapsed_ms:.1f} ms (>500 ms)"
    assert 1 <= res_huge.bee_count <= 200


# ---------------------------------------------------------------------------
# 4. Overlapping-Bee Verification, Workspace Colony Photos & Parity Tests
# ---------------------------------------------------------------------------


def _draw_textured_bee(draw: ImageDraw.ImageDraw, cx: int, cy: int, bw: int, bh: int) -> None:
    """Draw a textured honeybee body (dark thorax/head, amber abdomen bands, wing glint)."""
    draw.ellipse([cx - bw, cy - bh, cx + bw, cy + bh], fill=(24, 18, 12), outline=(8, 6, 4))
    draw.ellipse(
        [cx - int(bw * 0.65), cy - int(bh * 0.35), cx + int(bw * 0.65), cy + int(bh * 0.2)],
        fill=(202, 136, 34),
    )
    draw.ellipse(
        [cx - int(bw * 0.55), cy + int(bh * 0.25), cx + int(bw * 0.55), cy + int(bh * 0.65)],
        fill=(174, 112, 26),
    )
    draw.ellipse(
        [cx - int(bw * 0.26), cy - int(bh * 0.78), cx + int(bw * 0.26), cy - int(bh * 0.42)],
        fill=(192, 182, 166),
    )


def _make_overlapping_colony_rgb(
    width: int = 1000,
    height: int = 750,
    *,
    num_isolated: int = 10,
    num_overlap_pairs: int = 5,
    seed: int = 101,
) -> Tuple[np.ndarray, List[Tuple[float, float, bool]], float]:
    """Build a warm-wax comb frame with isolated bees and stacked bee-on-bee pairs.

    Returns (rgb, gt_centers_norm, bee_box_diag_norm) where each GT entry is
    `(cx_norm, cy_norm, is_stacked_pair)`.
    """
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:height, 0:width]
    wax_pat = (
        np.sin(2.0 * np.pi * xx / 12.0) * np.cos(2.0 * np.pi * yy / 12.0)
        + 0.35 * np.sin(2.0 * np.pi * (xx + yy) / 8.0)
    )
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(184 + 40 * wax_pat, 60, 238).astype(np.uint8)
    rgb[:, :, 1] = np.clip(132 + 32 * wax_pat, 40, 200).astype(np.uint8)
    rgb[:, :, 2] = np.clip(46 + 14 * wax_pat, 15, 100).astype(np.uint8)

    img = Image.fromarray(rgb, mode="RGB")
    draw = ImageDraw.Draw(img)

    total_anchors = num_isolated + num_overlap_pairs
    cols = max(3, int(round(np.sqrt(total_anchors * (width / float(height))))))
    rows = max(2, int(np.ceil(total_anchors / float(cols))))
    cell_w = width / float(cols)
    cell_h = height / float(rows)

    bw = max(11, min(20, int(round(min(cell_w * 0.16, width * 0.022)))))
    bh = max(18, min(34, int(round(min(cell_h * 0.24, height * 0.044)))))
    body_len = 2.0 * float(bh)
    bee_box_diag_norm = float(np.hypot((2.0 * bw) / float(width), (2.0 * bh) / float(height)))

    slots = [(r, c) for r in range(rows) for c in range(cols)]
    rng.shuffle(slots)
    selected_slots = slots[:total_anchors]
    overlap_slot_indices = set(rng.choice(total_anchors, size=num_overlap_pairs, replace=False).tolist())

    gt_centers: List[Tuple[float, float, bool]] = []
    margin_x = bw + int(round(0.45 * body_len)) + 4
    margin_y = bh + int(round(0.45 * body_len)) + 4

    for idx, (r, c) in enumerate(selected_slots):
        cx = int(round((c + 0.5) * cell_w + rng.uniform(-0.12, 0.12) * cell_w))
        cy = int(round((r + 0.5) * cell_h + rng.uniform(-0.12, 0.12) * cell_h))
        cx = max(margin_x, min(width - margin_x - 1, cx))
        cy = max(margin_y, min(height - margin_y - 1, cy))

        if idx in overlap_slot_indices:
            offset_px = float(rng.uniform(0.35, 0.55) * body_len)
            angle = float(rng.uniform(0.0, 2.0 * np.pi))
            dx = int(round(offset_px * np.cos(angle)))
            dy = int(round(offset_px * np.sin(angle)))
            cx2 = max(bw + 4, min(width - bw - 5, cx + dx))
            cy2 = max(bh + 4, min(height - bh - 5, cy + dy))
            _draw_textured_bee(draw, cx, cy, bw, bh)
            _draw_textured_bee(draw, cx2, cy2, bw, bh)
            gt_centers.append((cx / float(width), cy / float(height), True))
            gt_centers.append((cx2 / float(width), cy2 / float(height), True))
        else:
            _draw_textured_bee(draw, cx, cy, bw, bh)
            gt_centers.append((cx / float(width), cy / float(height), False))

    return np.asarray(img, dtype=np.uint8), gt_centers, bee_box_diag_norm


def _match_gt_centers_one_to_one(
    gt_centers: List[Tuple[float, float, bool]],
    candidates: List[Any],
    max_dist_norm: float,
) -> set[int]:
    """Greedily match GT centers 1-to-1 to distinct `is_bee=True` candidates."""
    bee_cands = [c for c in candidates if getattr(c, "is_bee", True)]
    pairs: List[Tuple[float, int, int]] = []
    for gi, (gx, gy, _stacked) in enumerate(gt_centers):
        for ci, cand in enumerate(bee_cands):
            dist = float(np.hypot(cand.cx_norm - gx, cand.cy_norm - gy))
            if dist <= max_dist_norm:
                pairs.append((dist, gi, ci))
    pairs.sort(key=lambda item: item[0])
    matched_gt: set[int] = set()
    matched_cand: set[int] = set()
    for _dist, gi, ci in pairs:
        if gi in matched_gt or ci in matched_cand:
            continue
        matched_gt.add(gi)
        matched_cand.add(ci)
    return matched_gt


@pytest.mark.parametrize(
    ("width", "height", "num_isolated", "num_overlap_pairs", "seed"),
    [
        (1000, 750, 10, 5, 101),
        (1600, 1200, 12, 6, 202),
    ],
)
def test_overlapping_bee_synthetic_ground_truth_verification(
    width: int,
    height: int,
    num_isolated: int,
    num_overlap_pairs: int,
    seed: int,
) -> None:
    frame, gt_centers, bee_box_diag_norm = _make_overlapping_colony_rgb(
        width=width,
        height=height,
        num_isolated=num_isolated,
        num_overlap_pairs=num_overlap_pairs,
        seed=seed,
    )
    n_gt = len(gt_centers)
    res = count_bees_in_frame(frame)

    assert res.is_calibrated is True
    assert res.bee_count == len(res.candidates) == sum(1 for c in res.candidate_predictions if c.is_bee)
    assert res.candidates == [c for c in res.candidate_predictions if c.is_bee]
    assert res.raw_candidate_count == len(res.candidate_predictions)
    assert all(c.is_bee is True for c in res.candidates)
    assert res.overlapping_bee_count > 0
    assert res.overlapping_bee_count == sum(
        1 for c in res.candidates if c.overlap_tier in ("overlapping", "clustered")
    )

    matched_gt = _match_gt_centers_one_to_one(gt_centers, res.candidates, 0.65 * bee_box_diag_norm)
    stacked_indices = [i for i, (_gx, _gy, is_stacked) in enumerate(gt_centers) if is_stacked]
    assert stacked_indices
    stacked_recall = sum(1 for i in stacked_indices if i in matched_gt) / float(len(stacked_indices))
    assert stacked_recall >= 0.70, (
        f"Expected overlapping-pair recall >= 0.70, got {stacked_recall:.3f} "
        f"(matched {sum(1 for i in stacked_indices if i in matched_gt)}/{len(stacked_indices)})"
    )
    assert abs(res.bee_count - n_gt) <= max(3, int(round(0.15 * n_gt))), (
        f"Predicted bee_count={res.bee_count} too far from GT N_gt={n_gt}"
    )


@pytest.mark.parametrize(
    ("rel_path", "min_count"),
    [
        ("public/images/diseases/hive-inspection.jpg", 120),
        ("public/images/diseases/hive-inspection-1.png", 10),
        ("public/images/diseases/hive-comb-inspection-6.png", 10),
        ("public/images/story/apisense-bees-cluster-1.png", 10),
    ],
)
def test_workspace_real_colony_photos_verification(rel_path: str, min_count: int) -> None:
    photo_path = REPO_ROOT / rel_path
    assert photo_path.is_file(), f"Missing workspace colony photo: {photo_path}"
    with Image.open(photo_path) as img:
        rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)

    res = count_bees_in_frame(rgb)
    assert res.is_calibrated is True
    assert res.bee_count >= min_count, f"{rel_path}: expected >= {min_count} bees, got {res.bee_count}"
    assert res.bee_count == len(res.candidates)
    assert res.overlapping_bee_count > 0, f"{rel_path}: expected overlapping_bee_count > 0"
    assert res.overlapping_bee_count == sum(
        1 for c in res.candidates if c.overlap_tier in ("overlapping", "clustered")
    )
    assert len(res.candidate_predictions) >= len(res.candidates)
    assert res.raw_candidate_count == len(res.candidate_predictions)
    assert all(c.is_bee is True for c in res.candidates)
    assert res.candidates == [c for c in res.candidate_predictions if c.is_bee]


def test_framesense_v3_overlapping_colony_parity() -> None:
    pipe = FrameSenseV3Pipeline(FrameSenseV3Config(use_bee_counter=True))

    synth_rgb, _gt, _diag = _make_overlapping_colony_rgb(1600, 1200, num_isolated=12, num_overlap_pairs=6, seed=303)
    with Image.open(REPO_ROOT / "public" / "images" / "diseases" / "hive-inspection.jpg") as img:
        real_rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)

    for rgb in (synth_rgb, real_rgb):
        res = pipe.run(rgb, return_overlay=False)
        assert res.comb_found is True
        assert res.adult_bee_count > 0
        assert res.adult_bee_count == len(res.bee_boxes)


@pytest.mark.asyncio
async def test_backend_image_analysis_service_overlapping_dense_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backend_root = REPO_ROOT / "backend"
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(backend_root))

        ias_mod = importlib.import_module("app.services.image_analysis_service")
        monkeypatch.setattr(ias_mod.settings, "ML_API_URL", None, raising=False)
        monkeypatch.setattr(ias_mod.ImageAnalysisService, "_get_detector", classmethod(lambda cls: None))
        monkeypatch.setattr(ias_mod.ImageAnalysisService, "_get_beehealth_onnx_session", classmethod(lambda cls: None))

        dense_rgb, _gt, _diag = _make_overlapping_colony_rgb(
            width=2000,
            height=1500,
            num_isolated=180,
            num_overlap_pairs=45,
            seed=404,
        )
        dense_bytes = _encode_jpeg_bytes(dense_rgb, quality=92)

        out = await ias_mod.ImageAnalysisService.analyze_image(dense_bytes, user_id="u-test-dense")
        assert out["optical_quality"]["gate_passed"] is True
        bee_dets = [d for d in out["detections"] if "bee" in str(d.get("label", "")).lower()]
        assert out["bee_count"] > 200
        assert out["bee_count"] == len(bee_dets)
        assert out["scientific_metrics"]["sample_size_n"] == out["bee_count"]

        out_strict = await ias_mod.ImageAnalysisService.analyze_image(
            dense_bytes,
            user_id="u-test-dense-strict",
            confidence_threshold=0.80,
        )
        assert out_strict["optical_quality"]["gate_passed"] is True
        strict_bee_dets = [d for d in out_strict["detections"] if "bee" in str(d.get("label", "")).lower()]
        assert out_strict["bee_count"] == len(strict_bee_dets)
        assert out_strict["scientific_metrics"]["sample_size_n"] == out_strict["bee_count"]
        assert out_strict["bee_count"] <= out["bee_count"]
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path


def test_ml_api_analyze_comb_overlapping_colony_parity() -> None:
    ml_api_root = REPO_ROOT / "services" / "ml-api"
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(ml_api_root))

        inf_mod = importlib.import_module("app.inference")
        pipeline = inf_mod.BeeVisionPipeline()
        overlap_rgb, _gt, _diag = _make_overlapping_colony_rgb(
            width=1600,
            height=1200,
            num_isolated=12,
            num_overlap_pairs=6,
            seed=505,
        )
        comb_bytes = _encode_jpeg_bytes(overlap_rgb, quality=92)
        out = pipeline.analyze_comb_three_pass(
            image_bytes=comb_bytes,
            hive_id="H-OVERLAP",
            include_overlay=False,
            channel="whatsapp",
        )
        assert out["rejected"] is False
        payload = out["payload"]
        bee_body_dets = [d for d in payload["detections"] if d.get("className") == "bee_body"]
        assert payload["beeCount"]["totalVisibleBees"] > 0
        assert payload["beeCount"]["totalVisibleBees"] == len(bee_body_dets)
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path
