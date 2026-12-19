"""Unit and integration tests for FrameSense v2 overlay extensions, exports, and FastAPI service."""

from __future__ import annotations

import builtins
import io
import sys
import threading
import types
import uuid
from pathlib import Path
from typing import Any, Dict, List

import httpx
import numpy as np
import pytest
from PIL import Image

import app.vision as vision_pkg
from app.vision import (
    CELL_PALETTE,
    ISSUE_SHORT_LABELS,
    MAX_WHATSAPP_BYTES,
    BoxDetection,
    FrameSenseEngine,
    OverlayPayload,
    PointDetection,
    app,
    get_engine,
    render_framesense_overlay,
    router,
    set_engine,
)
from app.vision.service import MAX_IMAGE_BYTES, _verify_internal_token


def _make_sharp_comb_jpeg(width: int, height: int, *, block: int = 6) -> bytes:
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((xx // block + yy // block) % 2).astype(np.uint8)
    luma_vals = np.where(pattern == 1, 185, 85).astype(np.uint8)
    rgb = np.empty((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(luma_vals.astype(np.int16) + 12, 0, 255).astype(np.uint8)
    rgb[:, :, 1] = luma_vals
    rgb[:, :, 2] = np.clip(luma_vals.astype(np.int16) - 24, 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _make_stub_engine(*, thread_ids: List[int] | None = None) -> FrameSenseEngine:
    def _p1(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        if thread_ids is not None:
            thread_ids.append(threading.get_ident())
        return [
            {"label": "larvae", "cx": 0.25, "cy": 0.30, "conf": 0.90},
            {"label": "bee_bread", "cx": 0.40, "cy": 0.30, "conf": 0.85},
            {"label": "capped_worker_brood", "cx": 0.55, "cy": 0.30, "conf": 0.92},
        ]

    def _p2(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        return [
            {"label": "adult_bee", "x1": 0.70, "y1": 0.70, "x2": 0.80, "y2": 0.80, "conf": 0.91},
        ]

    def _p3(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        return [
            {"label": "varroa_mite", "x1": 60, "y1": 60, "x2": 110, "y2": 110, "conf": 0.88},
            {"label": "deformed_wing_bee", "x1": 140, "y1": 60, "x2": 220, "y2": 140, "conf": 0.82},
            {"label": "capped_queen_cell", "x1": 240, "y1": 60, "x2": 320, "y2": 160, "conf": 0.79},
            {"label": "queen_bee", "x1": 340, "y1": 60, "x2": 440, "y2": 180, "conf": 0.93},
        ]

    return FrameSenseEngine(pass1_model=_p1, pass2_model=_p2, pass3_model=_p3)


@pytest.fixture(autouse=True)
def _reset_engine_and_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Any:
    monkeypatch.setenv("FRAMESENSE_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.delenv("FRAMESENSE_INTERNAL_TOKEN", raising=False)
    monkeypatch.delenv("FRAMESENSE_S3_BUCKET", raising=False)
    monkeypatch.delenv("AWS_ACCESS_KEY_ID", raising=False)
    monkeypatch.delenv("AWS_SECRET_ACCESS_KEY", raising=False)
    monkeypatch.delenv("FRAMESENSE_S3_FORCE_LOCAL", raising=False)
    set_engine(None)
    yield
    set_engine(None)


class TestOverlayExtensionsAndExports:
    def test_palette_stays_canonical_and_aliases_plus_issue_labels_render(self) -> None:
        assert len(CELL_PALETTE) == 8
        assert set(CELL_PALETTE.keys()) == {
            "capped_worker_brood",
            "open_larvae",
            "eggs",
            "drone_brood",
            "capped_honey",
            "nectar",
            "bee_bread_pollen",
            "empty_cell",
        }
        assert ISSUE_SHORT_LABELS["deformed_wing_bee"] == "DWV"
        assert ISSUE_SHORT_LABELS["capped_queen_cell"] == "Queen Cell"
        assert ISSUE_SHORT_LABELS["queen_bee"] == "Queen"

        raw = _make_sharp_comb_jpeg(800, 600)
        payload = OverlayPayload(
            cells=[
                PointDetection(x=0.2, y=0.3, label="larvae", confidence=0.9),
                PointDetection(x=0.3, y=0.3, label="bee_bread", confidence=0.9),
                PointDetection(x=0.4, y=0.3, label="empty", confidence=0.9),
                PointDetection(x=0.5, y=0.3, label="worker_brood", confidence=0.9),
                PointDetection(x=0.6, y=0.3, label="egg", confidence=0.9),
            ],
            bees=[PointDetection(x=0.75, y=0.6, label="adult_bee", confidence=0.95)],
            issues=[
                BoxDetection(0.1, 0.5, 0.25, 0.65, label="deformed_wing_bee", severity="critical", confidence=0.88),
                BoxDetection(0.3, 0.5, 0.45, 0.68, label="capped_queen_cell", severity="warning", confidence=0.84),
                BoxDetection(0.5, 0.5, 0.65, 0.70, label="queen_bee", severity="warning", confidence=0.92),
            ],
            title="FrameSense v2",
            readable_pct=91.0,
        )
        out = render_framesense_overlay(raw, payload)
        assert 0 < len(out) <= MAX_WHATSAPP_BYTES
        with Image.open(io.BytesIO(out)) as im:
            assert im.format == "JPEG"
            assert im.mode == "RGB"

    def test_vision_package_reexports(self) -> None:
        assert vision_pkg.app is app
        assert vision_pkg.router is router
        assert vision_pkg.get_engine is get_engine
        assert vision_pkg.set_engine is set_engine
        assert hasattr(vision_pkg, "evaluate_optical_gate")
        assert hasattr(vision_pkg, "FrameSenseEngine")
        assert hasattr(vision_pkg, "apply_clahe_rgb")


class TestFrameSenseServiceEndpoints:
    @pytest.mark.asyncio
    async def test_health_and_token_enforcement(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        set_engine(_make_stub_engine())
        hd_bytes = _make_sharp_comb_jpeg(1600, 1200)

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            health_resp = await client.get("/health")
            assert health_resp.status_code == 200
            assert health_resp.json()["ok"] is True

            # Dynamic per-request token check
            monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "secret-token-123")

            r_missing = await client.post(
                "/v1/analyze/comb",
                files={"image": ("comb.jpg", hd_bytes, "image/jpeg")},
            )
            assert r_missing.status_code == 401

            r_wrong = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "wrong-token"},
                files={"image": ("comb.jpg", hd_bytes, "image/jpeg")},
            )
            assert r_wrong.status_code == 401

            r_get_missing = await client.get("/v1/inspections/insp_1/overlay.jpg")
            assert r_get_missing.status_code == 401

            r_get_wrong = await client.get(
                "/v1/inspections/insp_1/overlay.jpg",
                headers={"X-Internal-Token": "wrong"},
            )
            assert r_get_wrong.status_code == 401

            # Valid token succeeds
            r_ok = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "secret-token-123"},
                data={"inspection_id": "insp_auth_ok", "hive_id": "hive_7"},
                files={"image": ("comb.jpg", hd_bytes, "image/jpeg")},
            )
            assert r_ok.status_code == 200
            body = r_ok.json()
            assert body["ok"] is True
            assert body["inspection_id"] == "insp_auth_ok"
            assert body["hive_id"] == "hive_7"

            r_get_ok = await client.get(
                "/v1/inspections/insp_auth_ok/overlay.jpg",
                headers={"X-Internal-Token": "secret-token-123"},
            )
            assert r_get_ok.status_code == 200
            assert r_get_ok.headers["content-type"].startswith("image/jpeg")

    @pytest.mark.asyncio
    async def test_hd_analyze_offloads_to_thread_caches_locally_and_serves_jpeg(
        self, tmp_path: Path
    ) -> None:
        worker_threads: List[int] = []
        set_engine(_make_stub_engine(thread_ids=worker_threads))
        main_thread_id = threading.get_ident()
        hd_bytes = _make_sharp_comb_jpeg(1600, 1200)

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Omitted inspection_id generates a UUID4 hex
            resp = await client.post(
                "/v1/analyze/comb",
                data={"hive_id": "H-04"},
                files={"image": ("comb.jpg", hd_bytes, "image/jpeg")},
            )
            assert resp.status_code == 200
            data = resp.json()

            assert data["ok"] is True
            assert data["gate_passed"] is True
            assert data["tier"] == "HD_DIAGNOSTIC"
            assert data["resolution_mode"] == "hd"
            assert data["pest_screening_status"] == "COMPLETED"
            assert data["storage_backend"] == "local_file"
            assert data["overlay_uri"].startswith("file://")
            assert data["overlay_bytes_len"] > 0

            insp_id = data["inspection_id"]
            parsed_uuid = uuid.UUID(hex=insp_id)
            assert parsed_uuid.version == 4
            assert data["overlay_url"] == f"/v1/inspections/{insp_id}/overlay.jpg"

            cached_file = (tmp_path / "cache" / f"{insp_id}.jpg").resolve()
            assert cached_file.is_file()
            assert data["overlay_uri"] == cached_file.as_uri()

            # Inference ran on an asyncio.to_thread worker thread
            assert worker_threads and worker_threads[0] != main_thread_id

            # GET overlay returns valid JPEG
            ov_resp = await client.get(data["overlay_url"])
            assert ov_resp.status_code == 200
            assert ov_resp.headers["content-type"].startswith("image/jpeg")
            assert len(ov_resp.content) == data["overlay_bytes_len"]
            with Image.open(io.BytesIO(ov_resp.content)) as im:
                assert im.format == "JPEG"
                assert im.mode == "RGB"

            # Missing inspection overlay -> 404
            missing_resp = await client.get("/v1/inspections/nonexistent_id/overlay.jpg")
            assert missing_resp.status_code == 404

    @pytest.mark.asyncio
    async def test_validation_and_optical_gate_422_rejection(self) -> None:
        set_engine(_make_stub_engine())
        low_res_bytes = _make_sharp_comb_jpeg(640, 480)
        valid_bytes = _make_sharp_comb_jpeg(1280, 960)

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Empty payload -> 400
            r_empty = await client.post(
                "/v1/analyze/comb",
                files={"image": ("empty.jpg", b"", "image/jpeg")},
            )
            assert r_empty.status_code == 400

            # Over 15 MB payload -> 413
            oversized = b"x" * (MAX_IMAGE_BYTES + 1)
            r_large = await client.post(
                "/v1/analyze/comb",
                files={"image": ("huge.jpg", oversized, "image/jpeg")},
            )
            assert r_large.status_code == 413

            # Invalid inspection_id on POST -> 400
            for bad_id in ("   ", "../escape", "bad id", "a" * 129, "bad/slash", "bad.dot"):
                r_bad_post = await client.post(
                    "/v1/analyze/comb",
                    data={"inspection_id": bad_id},
                    files={"image": ("comb.jpg", valid_bytes, "image/jpeg")},
                )
                assert r_bad_post.status_code == 400

            # Invalid inspection_id on GET -> 400
            for bad_get_id in ("bad%20id", "a" * 129, "bad.dot"):
                r_bad_get = await client.get(f"/v1/inspections/{bad_get_id}/overlay.jpg")
                assert r_bad_get.status_code == 400

            # Rejected optical gate -> 422
            r_rej = await client.post(
                "/v1/analyze/comb",
                files={"image": ("lowres.jpg", low_res_bytes, "image/jpeg")},
            )
            assert r_rej.status_code == 422
            rej_body = r_rej.json()
            assert rej_body["ok"] is False
            assert rej_body["gate_passed"] is False
            assert rej_body["tier"] == "REJECTED"
            assert "low_resolution" in rej_body["rejection_reasons"]
            assert rej_body["diagnostics"]["pest_screening_status"] == "REJECTED"

    @pytest.mark.asyncio
    async def test_s3_archiving_and_clean_local_fallbacks(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        set_engine(_make_stub_engine())
        std_bytes = _make_sharp_comb_jpeg(1280, 960)
        uploaded_calls: List[Dict[str, Any]] = []

        class _FakeS3Client:
            def put_object(self, **kwargs: Any) -> None:
                uploaded_calls.append(kwargs)

        fake_boto3 = types.ModuleType("boto3")
        fake_boto3.client = lambda service_name, **kw: _FakeS3Client()  # type: ignore[attr-defined]
        monkeypatch.setitem(sys.modules, "boto3", fake_boto3)

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1) Partial credentials (bucket set, AWS keys missing) -> must NOT invoke S3
            monkeypatch.setenv("FRAMESENSE_S3_BUCKET", "beeyield-overlays")
            r_partial = await client.post(
                "/v1/analyze/comb",
                data={"inspection_id": "insp_partial"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_partial.status_code == 200
            assert r_partial.json()["storage_backend"] == "local_file"
            assert r_partial.json()["overlay_uri"].startswith("file://")
            assert uploaded_calls == []

            # 2) Full credentials + FORCE_LOCAL=1 -> must NOT invoke S3
            monkeypatch.setenv("AWS_ACCESS_KEY_ID", "AKIATESTKEY")
            monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test-secret-key")
            monkeypatch.setenv("FRAMESENSE_S3_FORCE_LOCAL", "1")
            r_forced = await client.post(
                "/v1/analyze/comb",
                data={"inspection_id": "insp_force_local"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_forced.status_code == 200
            assert r_forced.json()["storage_backend"] == "local_file"
            assert uploaded_calls == []

            # 3) Full credentials + FORCE_LOCAL disabled -> uploads to S3
            monkeypatch.delenv("FRAMESENSE_S3_FORCE_LOCAL", raising=False)
            r_s3 = await client.post(
                "/v1/analyze/comb",
                data={"inspection_id": "insp_s3_ok"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_s3.status_code == 200
            s3_body = r_s3.json()
            assert s3_body["storage_backend"] == "s3"
            assert s3_body["overlay_uri"] == "s3://beeyield-overlays/inspections/insp_s3_ok/overlay.jpg"
            assert len(uploaded_calls) == 1
            assert uploaded_calls[0]["Bucket"] == "beeyield-overlays"
            assert uploaded_calls[0]["Key"] == "inspections/insp_s3_ok/overlay.jpg"
            assert uploaded_calls[0]["ContentType"] == "image/jpeg"

            # 4) S3 upload raises error -> falls back cleanly to local_file
            def _failing_put(**kwargs: Any) -> None:
                raise RuntimeError("S3 unavailable")

            fake_boto3.client = lambda service_name, **kw: types.SimpleNamespace(put_object=_failing_put)  # type: ignore[attr-defined]
            r_err = await client.post(
                "/v1/analyze/comb",
                data={"inspection_id": "insp_s3_err"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_err.status_code == 200
            err_body = r_err.json()
            assert err_body["storage_backend"] == "local_file"
            assert err_body["overlay_uri"] == (tmp_path / "cache" / "insp_s3_err.jpg").resolve().as_uri()

            # 5) boto3 missing -> falls back cleanly to local_file
            real_import = builtins.__import__

            def _block_boto3(name: str, *args: Any, **kwargs: Any) -> Any:
                if name.split(".")[0] == "boto3":
                    raise ImportError("No module named 'boto3'")
                return real_import(name, *args, **kwargs)

            monkeypatch.delitem(sys.modules, "boto3", raising=False)
            monkeypatch.setattr(builtins, "__import__", _block_boto3)
            r_no_boto = await client.post(
                "/v1/analyze/comb",
                data={"inspection_id": "insp_no_boto"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_no_boto.status_code == 200
            assert r_no_boto.json()["storage_backend"] == "local_file"

    @pytest.mark.asyncio
    async def test_non_ascii_token_and_extreme_aspect_overlay(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import HTTPException

        set_engine(_make_stub_engine())
        monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "expected-\u00e9-token")
        std_bytes = _make_sharp_comb_jpeg(720, 720)

        # Direct non-ASCII token check must raise 401 HTTPException (never TypeError)
        with pytest.raises(HTTPException) as exc_info:
            _verify_internal_token("tok-\u00e9-\u2603")
        assert exc_info.value.status_code == 401

        _verify_internal_token("expected-\u00e9-token")

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # ASCII header compared against non-ASCII env token must return 401 cleanly
            r_non_ascii_env = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "ascii-wrong-token"},
                files={"image": ("comb.jpg", std_bytes, "image/jpeg")},
            )
            assert r_non_ascii_env.status_code == 401

        for w, h in ((1600, 16), (16, 1600)):
            thin_bytes = _make_sharp_comb_jpeg(w, h, block=2)
            payload = OverlayPayload(
                cells=[PointDetection(0.5, 0.5, "capped_worker_brood", 0.9)],
                bees=[PointDetection(0.25, 0.5, "adult_bee", 0.9)],
                issues=[BoxDetection(0.1, 0.1, 0.9, 0.9, "varroa_mite", "critical", 0.88)],
                title="Thin Frame",
                readable_pct=95.0,
            )
            out = render_framesense_overlay(thin_bytes, payload)
            with Image.open(io.BytesIO(out)) as im:
                assert im.format == "JPEG"
                assert im.mode == "RGB"
