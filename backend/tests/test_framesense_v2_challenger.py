"""Adversarial Gate 2 challenger & regression tests for FrameSense v2 (R1-R5)."""

from __future__ import annotations

import asyncio
import io
import sys
import threading
import time
from pathlib import Path
from typing import Any, Dict, List

import httpx
import numpy as np
import pytest
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._ceba_jsonlogic as jl_mod  # noqa: E402
import api._ceba_recipes as rec_mod  # noqa: E402
from app.vision import service as fs_service  # noqa: E402
from app.vision.inference_engine import (  # noqa: E402
    FrameSenseEngine,
    _apply_clahe_rgb_numpy,
    apply_clahe_rgb,
    generate_sahi_tiles,
)
from app.vision.optical_gate import OpticalTier, evaluate_optical_gate  # noqa: E402
from app.vision.overlay_renderer import OverlayPayload, render_framesense_overlay  # noqa: E402
from ml.split_and_augment import (  # noqa: E402
    _parse_box_to_xyxy_px,
    apply_clahe_rgb as ml_apply_clahe_rgb,
    export_pass3_hybrid_tiles,
    hive_grouped_stratified_split,
)


def _sharp_comb(width: int, height: int, *, low: int = 85, high: int = 185, block: int = 6) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((xx // block + yy // block) % 2).astype(np.uint8)
    luma = np.where(pattern == 1, high, low).astype(np.uint8)
    return np.stack([luma, luma, luma], axis=-1)


def _encode_jpeg(rgb: np.ndarray, *, quality: int = 88) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# R1: Optical Gate boundary, alpha, EXIF & aspect-ratio probes
# ---------------------------------------------------------------------------


class TestR1OpticalGateBoundaries:
    def test_exact_long_edge_tier_transitions(self) -> None:
        assert evaluate_optical_gate(_sharp_comb(719, 500)).tier == OpticalTier.REJECTED
        assert evaluate_optical_gate(_sharp_comb(720, 500)).tier == OpticalTier.STANDARD
        assert evaluate_optical_gate(_sharp_comb(1599, 500)).tier == OpticalTier.STANDARD
        assert evaluate_optical_gate(_sharp_comb(1600, 500)).tier == OpticalTier.HD_DIAGNOSTIC

    def test_exact_luma_and_blown_highlight_boundaries(self) -> None:
        # Mean luma exactly 38.0 with sharp high-frequency pattern -> passes as STANDARD
        dark_edge = _sharp_comb(1280, 960, low=0, high=76, block=4)
        res_dark = evaluate_optical_gate(dark_edge)
        assert res_dark.mean_luma == pytest.approx(38.0, abs=1e-4)
        assert res_dark.tier == OpticalTier.STANDARD

        # Mean luma ~232.0 with 0% blown highlights -> passes as STANDARD
        bright_edge = _sharp_comb(1280, 960, low=220, high=244, block=4)
        res_bright = evaluate_optical_gate(bright_edge)
        assert res_bright.mean_luma == pytest.approx(232.0, abs=1e-3)
        assert res_bright.blown_highlight_ratio == 0.0
        assert res_bright.tier == OpticalTier.STANDARD

        # Blown highlight ratio exactly 0.28 at luma=248 -> passes
        glare_exact = _sharp_comb(1000, 720, low=70, high=140, block=4)
        glare_exact[:, :280, :] = 248
        res_glare_ok = evaluate_optical_gate(glare_exact)
        assert res_glare_ok.blown_highlight_ratio == pytest.approx(0.28, abs=1e-9)
        assert res_glare_ok.tier == OpticalTier.STANDARD

        # Blown highlight ratio 0.281 -> rejected with glare
        glare_over = _sharp_comb(1000, 720, low=70, high=140, block=4)
        glare_over[:, :281, :] = 248
        res_glare_bad = evaluate_optical_gate(glare_over)
        assert res_glare_bad.tier == OpticalTier.REJECTED
        assert "glare" in res_glare_bad.rejection_reasons

    def test_rgba_la_and_min_dimension_boundaries(self) -> None:
        rgba = np.dstack([_sharp_comb(800, 720), np.full((720, 800, 1), 128, dtype=np.uint8)])
        assert evaluate_optical_gate(rgba).tier == OpticalTier.STANDARD
        assert evaluate_optical_gate(Image.fromarray(rgba, mode="RGBA")).tier == OpticalTier.STANDARD
        assert evaluate_optical_gate(Image.fromarray(_sharp_comb(800, 720)).convert("LA")).tier == OpticalTier.STANDARD

        assert evaluate_optical_gate(_sharp_comb(2400, 16, block=2)).tier == OpticalTier.HD_DIAGNOSTIC
        res_15 = evaluate_optical_gate(_sharp_comb(2400, 15, block=2))
        assert res_15.tier == OpticalTier.REJECTED
        assert res_15.rejection_reasons == ["invalid_image"]


# ---------------------------------------------------------------------------
# R2: Three-Pass Engine boundary & uniform-image CLAHE probes
# ---------------------------------------------------------------------------


class TestR2InferenceEngineEdges:
    def test_nonsquare_hd_zero_bees_seam_nms_and_triage_boundaries(self) -> None:
        hd_ns = _sharp_comb(2400, 1200)
        tiles = generate_sahi_tiles(2400, 1200, tile_size=640, overlap_ratio=0.20)
        assert len(tiles) == 15
        covered = np.zeros((1200, 2400), dtype=bool)
        for x1, y1, x2, y2 in tiles:
            covered[y1:y2, x1:x2] = True
        assert bool(np.all(covered))

        def p1(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
            return [
                {"label": "capped_worker_brood", "x1": 100, "y1": 100, "x2": 200, "y2": 200, "conf": 0.65},
                {"label": "empty_cell", "cx": 0.5, "cy": 0.5, "conf": 0.6501},
                {"label": "capped_honey", "cx": 0.2, "cy": 0.8, "conf": 0.35},
            ]

        tile_idx = {"i": 0}

        def p3(crop: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
            idx = tile_idx["i"]
            tile_idx["i"] += 1
            if idx == 0:
                return [{"label": "varroa_mite", "x1": 540, "y1": 100, "x2": 600, "y2": 160, "conf": 0.65}]
            if idx == 1:
                return [{"label": "varroa_mite", "x1": 28, "y1": 100, "x2": 88, "y2": 160, "conf": 0.90}]
            return []

        engine = FrameSenseEngine(pass1_model=p1, pass2_model=lambda img, **kw: [], pass3_model=p3)
        res = engine.run_sync(hd_ns)

        assert res.diagnostics["adult_bees"]["count"] == 0
        assert res.diagnostics["issues"]["counts"]["varroa_mite"] == 1
        assert res.diagnostics["issues"]["varroa_mite"]["per_100_bees"] == 100.0
        # Suppressed 0.65 varroa detection must NOT trigger triage; only Pass 1 0.65 & 0.35 remain
        triage_confs = sorted(d["confidence"] for d in res.diagnostics["triage_detections"])
        assert triage_confs == [0.35, 0.65]

    def test_apply_clahe_rgb_uniform_flat_and_tiny_no_div_zero(self) -> None:
        for val in (0, 128, 255):
            for shape in ((64, 64, 3), (4, 4, 3), (1, 1, 3)):
                flat = np.full(shape, val, dtype=np.uint8)
                for fn in (apply_clahe_rgb, _apply_clahe_rgb_numpy, ml_apply_clahe_rgb):
                    out = fn(flat)
                    assert out.shape == shape
                    assert out.dtype == np.uint8
                    assert bool(np.all(np.isfinite(out)))


# ---------------------------------------------------------------------------
# R3: Service concurrency, security, S3 fallback & overlay edge probes
# ---------------------------------------------------------------------------


class TestR3ServiceAndOverlay:
    @pytest.fixture(autouse=True)
    def _clean_env(self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Any:
        monkeypatch.setenv("FRAMESENSE_CACHE_DIR", str(tmp_path / "cache"))
        monkeypatch.delenv("FRAMESENSE_INTERNAL_TOKEN", raising=False)
        monkeypatch.delenv("FRAMESENSE_S3_BUCKET", raising=False)
        monkeypatch.delenv("AWS_ACCESS_KEY_ID", raising=False)
        monkeypatch.delenv("AWS_SECRET_ACCESS_KEY", raising=False)
        fs_service.set_engine(None)
        yield
        fs_service.set_engine(None)

    @pytest.mark.asyncio
    async def test_nonblocking_thread_offload_security_and_s3_fallback(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("FRAMESENSE_S3_BUCKET", "bucket-without-creds")
        worker_threads: List[int] = []
        main_tid = threading.get_ident()

        def slow_p1(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
            worker_threads.append(threading.get_ident())
            time.sleep(0.20)
            return []

        fs_service.set_engine(
            FrameSenseEngine(pass1_model=slow_p1, pass2_model=lambda i, **k: [], pass3_model=lambda i, **k: [])
        )
        std_bytes = _encode_jpeg(_sharp_comb(720, 720, block=8), quality=75)

        transport = httpx.ASGITransport(app=fs_service.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            async def _health_during_load() -> tuple[int, float]:
                await asyncio.sleep(0.02)
                t0 = time.perf_counter()
                r = await client.get("/health")
                return r.status_code, time.perf_counter() - t0

            posts = [
                client.post(
                    "/v1/analyze/comb",
                    data={"inspection_id": f"ok_{i}"},
                    files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
                )
                for i in range(4)
            ]
            results = await asyncio.gather(*posts, _health_during_load())
            for r in results[:-1]:
                assert r.status_code == 200
                assert r.json()["storage_backend"] == "local_file"
                assert r.json()["overlay_uri"].startswith("file://")
            h_status, h_latency = results[-1]
            assert h_status == 200
            assert h_latency < 0.15
            assert all(tid != main_tid for tid in worker_threads)

            # Path traversal & corrupt payload checks
            for bad_id in ("../evil", "a/b", "..\\evil", "evil\n", ".hidden"):
                rp = await client.post(
                    "/v1/analyze/comb",
                    data={"inspection_id": bad_id},
                    files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
                )
                assert rp.status_code == 400

            r_corrupt = await client.post(
                "/v1/analyze/comb",
                files={"image": ("corrupt.jpg", b"\xff\xd8\xff\xe0bad", "image/jpeg")},
            )
            assert r_corrupt.status_code == 422

    @pytest.mark.asyncio
    async def test_concurrent_same_inspection_id_atomic_write(self, tmp_path: Path) -> None:
        """Regression: concurrent writes/POSTs sharing inspection_id must not fail with WinError 5."""
        from concurrent.futures import ThreadPoolExecutor

        target = tmp_path / "cache" / "shared_race_id.jpg"
        write_errors: List[Exception] = []
        err_lock = threading.Lock()

        def _write_once(_: int) -> None:
            try:
                fs_service._write_atomic_bytes(target, b"jpeg-stub-payload" * 100)
            except Exception as exc:  # pragma: no cover - captured for assertion
                with err_lock:
                    write_errors.append(exc)

        with ThreadPoolExecutor(max_workers=16) as pool:
            list(pool.map(_write_once, range(64)))
        assert write_errors == [], f"Concurrent _write_atomic_bytes raised: {write_errors[:3]}"

        fs_service.set_engine(
            FrameSenseEngine(pass1_model=lambda i, **k: [], pass2_model=lambda i, **k: [], pass3_model=lambda i, **k: [])
        )
        std_bytes = _encode_jpeg(_sharp_comb(720, 720, block=8), quality=75)

        transport = httpx.ASGITransport(app=fs_service.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            responses = await asyncio.gather(
                *[
                    client.post(
                        "/v1/analyze/comb",
                        data={"inspection_id": "shared_race_id"},
                        files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
                    )
                    for _ in range(12)
                ]
            )
        assert all(r.status_code == 200 for r in responses)

    def test_overlay_renderer_extreme_aspect_ratio_1600x16(self) -> None:
        """Regression: valid 1600x16 HD image passing optical gate must not crash overlay renderer."""
        arr = _sharp_comb(1600, 16, block=2)
        assert evaluate_optical_gate(arr).tier == OpticalTier.HD_DIAGNOSTIC
        raw = _encode_jpeg(arr, quality=90)
        out = render_framesense_overlay(raw, OverlayPayload(title="Thin HD", readable_pct=100.0))
        with Image.open(io.BytesIO(out)) as im:
            assert im.format == "JPEG"


# ---------------------------------------------------------------------------
# R4: Dataset split & tiling edge probes
# ---------------------------------------------------------------------------


class TestR4DatasetAndTilingEdges:
    def test_single_and_imbalanced_groups_plus_overlap_boundaries(self, tmp_path: Path) -> None:
        single = [{"hive_id": "H1", "inspection_date": "2026-10-01", "labels": ["varroa_mite"]} for _ in range(5)]
        sp_single = hive_grouped_stratified_split(single)
        assert sum(len(v) for v in sp_single.values()) == 5
        assert sum(1 for v in sp_single.values() if v) == 1

        imbal = [{"hive_id": "BIG", "inspection_date": "2026-10-01", "labels": ["varroa_mite"]} for _ in range(40)]
        for i in range(9):
            imbal.append({"hive_id": f"T-{i}", "inspection_date": "2026-10-02", "labels": ["deformed_wing_bee"] if i < 3 else []})
        sp_imbal = hive_grouped_stratified_split(imbal)
        groups = {k: {(r["hive_id"], r["inspection_date"]) for r in v} for k, v in sp_imbal.items()}
        assert groups["train"].isdisjoint(groups["val"])
        assert groups["train"].isdisjoint(groups["test"])
        assert groups["val"].isdisjoint(groups["test"])

        img_1200 = _sharp_comb(1200, 1200)
        boxes = [
            # Non-dyadic exact 0.40 overlap on tile [0, 640): x in [600, 700]
            (0, 650.0 / 1200.0, 200.0 / 1200.0, 100.0 / 1200.0, 40.0 / 1200.0),
            # 0.3999 overlap on tile [0, 640): must be dropped
            (1, 650.01 / 1200.0, 300.0 / 1200.0, 100.0 / 1200.0, 40.0 / 1200.0),
        ]
        out_dir = tmp_path / "tiles"
        export_pass3_hybrid_tiles(
            {"val": [{"image_id": "v1", "image": img_1200, "boxes": boxes}]},
            out_dir,
            empty_tile_keep_prob=0.0,
            min_box_overlap_ratio=0.40,
        )
        assert not list((out_dir / "images" / "val").glob("*_raw*"))
        lbl0 = next((out_dir / "labels" / "val").glob("*_x0_y0_clahe.txt"))
        lines = [ln for ln in lbl0.read_text(encoding="utf-8").splitlines() if ln.strip()]
        assert [int(ln.split()[0]) for ln in lines] == [0]

    def test_parse_box_respects_explicit_normalized_false(self) -> None:
        """Regression: explicit normalized=False on [0, 0, 1, 1] pixel box must not scale by image dims."""
        parsed = _parse_box_to_xyxy_px(
            {"class_id": 0, "x1": 0, "y1": 0, "x2": 1, "y2": 1, "normalized": False},
            width=1200,
            height=1200,
        )
        assert parsed == (0, 0.0, 0.0, 1.0, 1.0)


# ---------------------------------------------------------------------------
# R5: CEBA JsonLogic & rejected-tier safety probes
# ---------------------------------------------------------------------------


class TestR5CebaJsonLogicProbes:
    def test_dotted_path_and_missing_under_insufficient_resolution(self) -> None:
        std_diag = {
            "tier": "STANDARD",
            "resolution_mode": "standard",
            "gate_passed": True,
            "pest_screening_status": "INSUFFICIENT_RESOLUTION",
            "cell_counts": {"capped_worker_brood": 50, "capped_honey": 10, "open_larvae": 5, "nectar": 5, "eggs": 0, "bee_bread_pollen": 5, "drone_brood": 2, "empty_cell": 10},
            "food_stores_pct": 22.99,
            "brood_solidity_pct": 83.33,
            "adult_bees": {"count": 40, "bee_coverage_pct": 12.0},
            "issues": {"counts": {"varroa_mite": 0, "deformed_wing_bee": 0, "abnormal_larva": 0, "queen_cup": 0, "capped_queen_cell": 0, "queen_bee": 0}, "detections": [], "varroa_mite": {"count": 0, "per_100_bees": None}},
            "swarm_visual_signals": {"queen_cup_count": 0, "capped_queen_cell_count": 0, "queen_present": False, "drone_brood_pct": 2.3, "swarm_signal_active": False},
            "triage_required": False,
        }
        res_dotted = jl_mod.evaluate_framesense_recipes(
            [{"id": "d1", "name": "Dotted", "jsonlogic_json": {">=": [{"var": "diagnostics.issues.varroa_mite.per_100_bees"}, 0]}}],
            std_diag,
        )
        assert res_dotted[0]["matched"] is False
        assert res_dotted[0]["reason"] == "insufficient_resolution"

        res_missing = jl_mod.evaluate_framesense_recipes(
            [{"id": "m1", "name": "Missing", "jsonlogic_json": {"missing": ["varroa_per_100_bees"]}}],
            std_diag,
        )
        assert res_missing[0]["matched"] is False
        assert res_missing[0]["reason"] == "insufficient_resolution"

    def test_evaluate_recipe_against_context_rejects_optical_gate_rejected(self) -> None:
        """Regression: REJECTED frames (with sentinel 0.0 food_stores_pct) must never fire alerts."""
        rej_diag = {
            "tier": "REJECTED",
            "resolution_mode": "rejected",
            "gate_passed": False,
            "rejection_reasons": ["blurry"],
            "pest_screening_status": "REJECTED",
            "cell_counts": {"capped_worker_brood": 0, "capped_honey": 0, "open_larvae": 0, "nectar": 0, "eggs": 0, "bee_bread_pollen": 0, "drone_brood": 0, "empty_cell": 0},
            "food_stores_pct": 0.0,
            "brood_solidity_pct": 0.0,
            "adult_bees": {"count": 0, "bee_coverage_pct": 0.0},
            "issues": {"counts": {"varroa_mite": 0, "deformed_wing_bee": 0, "abnormal_larva": 0, "queen_cup": 0, "capped_queen_cell": 0, "queen_bee": 0}, "detections": [], "varroa_mite": {"count": 0, "per_100_bees": None}},
            "swarm_visual_signals": {"queen_cup_count": 0, "capped_queen_cell_count": 0, "queen_present": False, "drone_brood_pct": 0.0, "swarm_signal_active": False},
            "triage_required": False,
        }
        for trig in ("vision_pathology", "webhook_event"):
            recipe = {
                "id": f"r-{trig}",
                "name": "Low Stores",
                "trigger_type": trig,
                "jsonlogic_json": {"<": [{"var": "food_stores_pct"}, 15]},
            }
            ctx = {"mediaDiagnostic": rej_diag} if trig == "vision_pathology" else {"eventPayload": rej_diag}
            matched, reason, _ = rec_mod.evaluate_recipe_against_context(recipe, ctx)
            assert matched is False, f"{trig} fired false alert on REJECTED frame (reason={reason})"
