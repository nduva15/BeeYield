"""Black-box acceptance tests for Milestone M2:
FastAPI / RabbitMQ InboundWorker FrameSense overlay pipeline & dual-renderer parity.

Covers:
1. FrameSenseClient fallback in InboundWorker when `ml.beehealth_ai` is unavailable
   and `FRAMESENSE_SERVICE_URL` is configured (`/v1/analyze/comb` CombTriageApiResponse
   `overlayImageB64`, `backend/app/vision/service.py` `{tier, gate, diagnostics, overlay_url}`
   + `X-Internal-Token` + `GET overlay_url`, `/v2/framesense/analyze` backward compatibility,
   and pure-backend Pillow fallback when `ml.beehealth_ai` is missing).
2. Optical Gate `rejected` short-circuit in both `process_event` (`_process_image_event`)
   and `handle_event` (`_handle_image_event`): `status="optical_rejected"`, zero counts,
   localized coaching, no overlay render/upload/send.
3. Track-2 `_handle_image_event` edge cases: empty/invalid `wa_id` -> `ignored_missing_wa_id`
   without `normalize_wa_id` `ValueError`; tuple `(fs_result, issues, occluded_mask)`
   unpacking & `occluded_mask` forwarding to renderer.
4. Outbound WhatsApp delivery & failure handling: `send_image` returning `ok=False` and
   `upload_media` raising `ValueError` (>5 MB) trigger clean text fallback and set
   `overlay_sent=False` / `overlay_error`.
5. Rendered WhatsApp JPEG quality & pixel-level visual verification (valid RGB JPEG,
   `<= 409_600` bytes, `max_dim <= 1280`, cyan `#00E5FF` bee centroids, `#FF2E2E` issue
   boxes, `#FFB800` queen boxes, occlusion tint, Mode A/B header & legend) across both
   `ml/beehealth_ai/beehealth/framesense_render.py` and `backend/app/vision/overlay_renderer.py`.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import io
import json
import sys
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np
from PIL import Image
import pytest

from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.inbound_worker import InboundWorker
from app.services.whatsapp_client import MAX_IMAGE_UPLOAD_BYTES, WhatsAppClient
from app.vision.overlay_renderer import (
    BoxDetection,
    OverlayPayload,
    PointDetection,
    render_framesense_overlay as pillow_render_framesense_overlay,
)
from ml.beehealth_ai.beehealth.framesense import (
    BeeCensusBox,
    CombCellDot,
    FrameSenseResult,
    QueenCellDetection,
)
from ml.beehealth_ai.beehealth.framesense_render import (
    render_framesense_overlay as ml_render_framesense_overlay,
)


def _make_comb_rgb(h: int = 1500, w: int = 2000, *, uniform: bool = False) -> np.ndarray:
    if uniform:
        rgb = np.zeros((h, w, 3), dtype=np.uint8)
        rgb[:, :, 0] = 160
        rgb[:, :, 1] = 115
        rgb[:, :, 2] = 45
        return rgb
    yy, xx = np.mgrid[0:h, 0:w]
    pat = ((np.sin(xx * 0.35) * np.sin(yy * 0.35)) > 0).astype(np.float32)
    rgb = np.zeros((h, w, 3), dtype=np.uint8)
    rgb[:, :, 0] = (128 + 65 * pat).astype(np.uint8)
    rgb[:, :, 1] = (92 + 48 * pat).astype(np.uint8)
    rgb[:, :, 2] = (34 + 18 * pat).astype(np.uint8)
    return rgb


def _encode_jpeg(rgb: np.ndarray, quality: int = 90) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def _make_valid_overlay_jpeg(w: int = 640, h: int = 480) -> bytes:
    rgb = _make_comb_rgb(h, w, uniform=True)
    rgb[20:60, 20:60] = (0, 229, 255)
    return _encode_jpeg(rgb, quality=82)


async def _verified_repo(
    wa_id: str = "254712345678",
    *,
    farmer_id: str = "farmer-e2e-1",
    lang: str = "en",
) -> WhatsAppV27Repository:
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id=wa_id,
        farmer_id=farmer_id,
        preferred_language=lang,
        verified=True,
        last_inbound_at=datetime(2026, 12, 20, 9, 0, 0, tzinfo=timezone.utc),
    )
    return repo


def _make_wa_http(
    inbound_jpeg: bytes,
    captured: Dict[str, Any],
    *,
    send_image_status: int = 200,
    upload_status: int = 200,
) -> httpx.AsyncClient:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if request.method == "GET" and url.startswith("https://graph.facebook.com/v27.0/media_"):
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/comb.jpg",
                    "mime_type": "image/jpeg",
                    "file_size": len(inbound_jpeg),
                },
            )
        if request.method == "GET" and "lookaside.fbsbx.com" in url:
            return httpx.Response(200, content=inbound_jpeg, headers={"Content-Type": "image/jpeg"})
        if request.method == "POST" and url.endswith("/media"):
            captured["uploads"].append(request.content)
            if upload_status >= 400:
                return httpx.Response(upload_status, json={"error": "upload_failed"})
            return httpx.Response(200, json={"id": "wa_overlay_media_1"})
        if request.method == "POST" and url.endswith("/messages"):
            payload = json.loads(request.content.decode("utf-8"))
            captured["messages"].append(payload)
            if payload.get("type") == "image" and send_image_status >= 400:
                return httpx.Response(send_image_status, json={"error": {"message": "image_rejected"}})
            return httpx.Response(200, json={"messages": [{"id": f"wamid.out.{len(captured['messages'])}"}]})
        return httpx.Response(404, json={"error": "not_found"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def _block_ml_beehealth_imports(monkeypatch: pytest.MonkeyPatch) -> None:
    for mod_name in (
        "ml.beehealth_ai",
        "ml.beehealth_ai.beehealth",
        "ml.beehealth_ai.beehealth.optical_gate",
        "ml.beehealth_ai.beehealth.framesense",
        "ml.beehealth_ai.beehealth.framesense_render",
        "ml.beehealth_ai.beehealth.bee_counter",
    ):
        monkeypatch.setitem(sys.modules, mod_name, None)


# ---------------------------------------------------------------------------
# 1. FrameSenseClient Fallback When ml.beehealth_ai Unavailable / URL Configured
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "schema_variant",
    ["ml_api_overlay_b64", "vision_service_overlay_url", "v2_backward_compat"],
)
async def test_worker_framesense_client_fallback_when_ml_unavailable(
    monkeypatch: pytest.MonkeyPatch,
    schema_variant: str,
) -> None:
    _block_ml_beehealth_imports(monkeypatch)
    monkeypatch.setenv("FRAMESENSE_SERVICE_URL", "https://framesense.internal")
    monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "tok-secret-m2")

    inbound_jpeg = _encode_jpeg(_make_comb_rgb(1500, 2000))
    remote_overlay_jpeg = _make_valid_overlay_jpeg(800, 600)
    overlay_b64 = base64.b64encode(remote_overlay_jpeg).decode("ascii")

    fs_calls: List[Dict[str, Any]] = []

    def fs_handler(request: httpx.Request) -> httpx.Response:
        fs_calls.append(
            {
                "method": request.method,
                "path": request.url.path,
                "token": request.headers.get("X-Internal-Token"),
                "body_text": request.content.decode("utf-8", errors="ignore"),
            }
        )
        if request.method == "POST" and request.url.path == "/v1/analyze/comb":
            if schema_variant == "ml_api_overlay_b64":
                return httpx.Response(
                    200,
                    json={
                        "ok": True,
                        "overlayImageB64": overlay_b64,
                        "opticalGate": {
                            "tier": "optimal",
                            "resolution_mode": "hd",
                            "pipeline_mode": "mode_b",
                            "degraded_resolution": False,
                        },
                        "beeCount": {"totalVisibleBees": 42, "combCoveragePct": 18.0},
                        "framesenseDots": {
                            "dots": [
                                {"layer": "comb", "category": "capped_worker_brood", "x": 0.25, "y": 0.35},
                                {"layer": "organisms", "category": "adult_bee", "x": 0.50, "y": 0.60},
                                {"layer": "threats", "category": "varroa_mite", "bbox": [0.4, 0.4, 0.5, 0.5]},
                            ]
                        },
                        "detections": [{"className": "varroa_mite", "bbox": [0.4, 0.4, 0.5, 0.5]}],
                    },
                )
            if schema_variant == "vision_service_overlay_url":
                return httpx.Response(
                    200,
                    json={
                        "tier": "OPTIMAL",
                        "gate": {
                            "tier": "OPTIMAL",
                            "resolution_mode": "hd",
                            "pipeline_mode": "mode_b",
                            "degraded_resolution": False,
                        },
                        "diagnostics": {
                            "tier": "OPTIMAL",
                            "gate_passed": True,
                            "resolution_mode": "hd",
                            "adult_bees": {"count": 31, "bee_coverage_pct": 14.0},
                            "cell_counts": {"capped_worker_brood": 80},
                            "issues": {"detections": [{"label": "varroa_mite", "bbox": [0.4, 0.4, 0.5, 0.5]}]},
                        },
                        "overlay_url": "/v1/inspections/insp-77/overlay.jpg",
                    },
                )
            return httpx.Response(404, json={"detail": "Not found"})

        if request.method == "POST" and request.url.path == "/v2/framesense/analyze":
            return httpx.Response(
                200,
                json={
                    "ok": True,
                    "gate_passed": True,
                    "resolution_mode": "hd",
                    "readable_pct": 88.0,
                    "bee_count": 19,
                    "cells": [{"x": 0.3, "y": 0.3, "label": "capped_worker_brood"}],
                    "bees": [{"x": 0.5, "y": 0.5, "label": "adult_bee"}],
                    "issues": [{"bbox": [0.4, 0.4, 0.5, 0.5], "label": "varroa_mite"}],
                    "overlay_endpoint": "/v2/framesense/overlays/ovl-2.jpg",
                },
            )

        if request.method == "GET" and request.url.path in (
            "/v1/inspections/insp-77/overlay.jpg",
            "/v2/framesense/overlays/ovl-2.jpg",
        ):
            return httpx.Response(200, content=remote_overlay_jpeg, headers={"Content-Type": "image/jpeg"})

        return httpx.Response(404, json={"detail": "unexpected"})

    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)
    fs_http = httpx.AsyncClient(transport=httpx.MockTransport(fs_handler))
    try:
        from app.multimodal.framesense_client import FrameSenseClient

        repo = await _verified_repo()
        await repo.claim_wamid(wamid=f"wamid.{schema_variant}", wa_id="254712345678", message_type="image")
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        fs_client = FrameSenseClient(
            base_url="https://framesense.internal",
            client=fs_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            framesense_client=fs_client,
        )
        res = await worker.process_event(
            {
                "wamid": f"wamid.{schema_variant}",
                "wa_id": "254712345678",
                "message_type": "image",
                "text": "Check KIB-H04",
                "media": {"media_id": "media_fs_1", "mime_type": "image/jpeg", "caption": "Check KIB-H04"},
            }
        )

        assert res["status"] == "processed"
        assert res["overlay_sent"] is True
        assert res["overlay_media_id"] == "wa_overlay_media_1"
        expected_bees = {"ml_api_overlay_b64": 42, "vision_service_overlay_url": 31, "v2_backward_compat": 19}[
            schema_variant
        ]
        assert res["bee_count"] == expected_bees

        assert all(call["token"] == "tok-secret-m2" for call in fs_calls)
        assert fs_calls[0]["path"] == "/v1/analyze/comb"
        assert "whatsapp" in fs_calls[0]["body_text"]
        if schema_variant == "vision_service_overlay_url":
            assert any(c["method"] == "GET" and c["path"] == "/v1/inspections/insp-77/overlay.jpg" for c in fs_calls)
        elif schema_variant == "v2_backward_compat":
            assert any(c["path"] == "/v2/framesense/analyze" for c in fs_calls)
            assert any(c["method"] == "GET" and c["path"] == "/v2/framesense/overlays/ovl-2.jpg" for c in fs_calls)

        img_msgs = [m for m in captured["messages"] if m.get("type") == "image"]
        assert len(img_msgs) == 1
        assert img_msgs[0]["image"]["id"] == "wa_overlay_media_1"
    finally:
        await wa_http.aclose()
        await fs_http.aclose()


@pytest.mark.asyncio
async def test_worker_pure_pillow_fallback_without_ml_and_without_service_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _block_ml_beehealth_imports(monkeypatch)
    monkeypatch.delenv("FRAMESENSE_SERVICE_URL", raising=False)

    inbound_jpeg = _encode_jpeg(_make_comb_rgb(1500, 2000))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)
    try:
        repo = await _verified_repo()
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(repo=repo, client=wa_client)
        out = await worker.handle_event(
            "whatsapp.inbound.image",
            {"wa_id": "254712345678", "media_id": "media_pillow_1", "lang": "en"},
        )
        assert out["status"] == "sent_image"
        assert out["overlay_sent"] is True
        assert len(captured["uploads"]) == 1
        assert len([m for m in captured["messages"] if m.get("type") == "image"]) == 1
    finally:
        await wa_http.aclose()


# ---------------------------------------------------------------------------
# 2. Optical Gate `rejected` Short-Circuit (process_event & handle_event)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("entrypoint", ["process_event", "handle_event"])
@pytest.mark.parametrize("lang", ["en", "sw"])
async def test_optical_gate_rejected_short_circuits_without_overlay(
    entrypoint: str,
    lang: str,
) -> None:
    inbound_jpeg = _encode_jpeg(_make_comb_rgb(600, 800))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)
    analyzer_called = False
    renderer_called = False

    def fail_if_analyzer_called(_rgb: Any) -> Any:
        nonlocal analyzer_called
        analyzer_called = True
        raise AssertionError("Analyzer must NOT run when optical gate rejects")

    def fail_if_renderer_called(*_args: Any, **_kwargs: Any) -> bytes:
        nonlocal renderer_called
        renderer_called = True
        raise AssertionError("Renderer must NOT run when optical gate rejects")

    def rejected_gate(_rgb: Any) -> Dict[str, Any]:
        return {
            "tier": "rejected",
            "passed": False,
            "rejection_reasons": ["motion_blur", "glare_blowout"],
            "coaching": {
                "en": "Photo is blurry with glare. Hold camera steady 25 cm away.",
                "sw": "Picha ina ukungu na mwanga mkali. Shikilia kamera kwa utulivu sm 25.",
            },
        }

    try:
        repo = await _verified_repo(lang=lang)
        await repo.claim_wamid(wamid=f"wamid.rej.{entrypoint}.{lang}", wa_id="254712345678", message_type="image")
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            optical_gate=rejected_gate,
            comb_analyzer=fail_if_analyzer_called,
            overlay_renderer=fail_if_renderer_called,
        )

        if entrypoint == "process_event":
            res = await worker.process_event(
                {
                    "wamid": f"wamid.rej.{entrypoint}.{lang}",
                    "wa_id": "254712345678",
                    "message_type": "image",
                    "media": {"media_id": "media_blurry_1", "mime_type": "image/jpeg"},
                }
            )
        else:
            res = await worker.handle_event(
                "whatsapp.inbound.image",
                {"wa_id": "254712345678", "media_id": "media_blurry_1", "lang": lang},
            )

        assert res["status"] == "optical_rejected"
        assert res["bee_count"] == 0
        assert res["cells_count"] == 0
        assert res["issues_count"] == 0
        assert res["overlay_sent"] is False
        assert analyzer_called is False
        assert renderer_called is False
        assert captured["uploads"] == []

        img_msgs = [m for m in captured["messages"] if m.get("type") == "image"]
        txt_msgs = [m for m in captured["messages"] if m.get("type") == "text"]
        assert img_msgs == []
        assert len(txt_msgs) == 1
        body = txt_msgs[0]["text"]["body"]
        assert "Document" in body
        if lang == "sw":
            assert "ukungu" in body.lower()
        else:
            assert "blurry" in body.lower()
    finally:
        await wa_http.aclose()


@pytest.mark.asyncio
async def test_optical_gate_remote_422_rejection_stops_overlay(monkeypatch: pytest.MonkeyPatch) -> None:
    _block_ml_beehealth_imports(monkeypatch)
    inbound_jpeg = _encode_jpeg(_make_comb_rgb(600, 800))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)

    def fs_422_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={
                "gate": {
                    "tier": "REJECTED",
                    "rejection_reasons": ["blur"],
                    "coaching_en": "Blurry frame detected; please reshoot in daylight.",
                },
                "rejection_reasons": ["blur"],
            },
        )

    fs_http = httpx.AsyncClient(transport=httpx.MockTransport(fs_422_handler))
    try:
        from app.multimodal.framesense_client import FrameSenseClient

        repo = await _verified_repo()
        await repo.claim_wamid(wamid="wamid.fs422", wa_id="254712345678", message_type="image")
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            framesense_client=FrameSenseClient(base_url="https://framesense.internal", client=fs_http),
        )
        res = await worker.process_event(
            {
                "wamid": "wamid.fs422",
                "wa_id": "254712345678",
                "message_type": "image",
                "media": {"media_id": "media_422", "mime_type": "image/jpeg"},
            }
        )
        assert res["status"] == "optical_rejected"
        assert res["bee_count"] == 0
        assert res["overlay_sent"] is False
        assert captured["uploads"] == []
        assert len([m for m in captured["messages"] if m.get("type") == "text"]) == 1
        assert [m for m in captured["messages"] if m.get("type") == "image"] == []
    finally:
        await wa_http.aclose()
        await fs_http.aclose()


# ---------------------------------------------------------------------------
# 3. Track-2 `_handle_image_event` Edge Cases
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("bad_wa_id", ["", "   ", None])
async def test_track2_empty_or_missing_wa_id_returns_ignored_missing_wa_id(bad_wa_id: Optional[str]) -> None:
    worker = InboundWorker(client=WhatsAppClient(access_token="", phone_number_id=""))
    res = await worker.handle_event(
        "whatsapp.inbound.image",
        {"wa_id": bad_wa_id, "media_id": "media_ignored"},
    )
    assert res == {"status": "ignored_missing_wa_id", "routing_key": "whatsapp.inbound.image"}


@pytest.mark.asyncio
async def test_track2_unpacks_tuple_and_forwards_occluded_mask_to_renderer() -> None:
    inbound_jpeg = _encode_jpeg(_make_comb_rgb(1500, 2000, uniform=False))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)
    seen_render_kwargs: Dict[str, Any] = {}

    occluded_mask = np.zeros((1500, 2000), dtype=bool)
    occluded_mask[100:500, 100:500] = True

    def tuple_analyzer(_rgb: np.ndarray) -> Tuple[FrameSenseResult, List[Dict[str, Any]], np.ndarray]:
        fs_res = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.90,
            total_cells_detected=10,
            total_bees=5,
            cells=[CombCellDot(0.6, 0.6, 0.015, "capped_worker_brood", 0.92)],
            bee_boxes=[BeeCensusBox(0.7, 0.7, 0.76, 0.78, "worker", 0.95)],
        )
        issues = [{"bbox": [0.55, 0.25, 0.65, 0.35], "label": "varroa_mite", "confidence": 0.91}]
        return fs_res, issues, occluded_mask

    def spy_renderer(rgb: Any, result: Any, **kwargs: Any) -> bytes:
        seen_render_kwargs.update(kwargs)
        return ml_render_framesense_overlay(rgb, result, **kwargs)

    try:
        repo = await _verified_repo()
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            comb_analyzer=tuple_analyzer,
            overlay_renderer=spy_renderer,
        )
        out = await worker.handle_event(
            "whatsapp.inbound.image",
            {"wa_id": "254712345678", "media_id": "media_mask_1", "lang": "en"},
        )
        assert out["status"] == "sent_image"
        assert out["overlay_sent"] is True
        assert seen_render_kwargs.get("occluded_mask") is occluded_mask
        assert len(seen_render_kwargs.get("issues", [])) == 1
        assert len(captured["uploads"]) == 1
    finally:
        await wa_http.aclose()


# ---------------------------------------------------------------------------
# 4. Outbound WhatsApp Delivery & Failure Handling
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("entrypoint", ["process_event", "handle_event"])
async def test_send_image_ok_false_triggers_text_fallback_and_sets_overlay_sent_false(
    entrypoint: str,
) -> None:
    inbound_jpeg = _encode_jpeg(_make_comb_rgb(1500, 2000))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured, send_image_status=500)
    try:
        repo = await _verified_repo()
        await repo.claim_wamid(wamid=f"wamid.sendfail.{entrypoint}", wa_id="254712345678", message_type="image")
        wa_client = WhatsAppClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            comb_analyzer=lambda _rgb: FrameSenseResult(
                comb_found=True, comb_area_fraction=0.90, total_cells_detected=40, total_bees=12
            ),
        )
        if entrypoint == "process_event":
            res = await worker.process_event(
                {
                    "wamid": f"wamid.sendfail.{entrypoint}",
                    "wa_id": "254712345678",
                    "message_type": "image",
                    "media": {"media_id": "media_sf_1", "mime_type": "image/jpeg"},
                }
            )
        else:
            res = await worker.handle_event(
                "whatsapp.inbound.image",
                {"wa_id": "254712345678", "media_id": "media_sf_1", "lang": "en"},
            )

        assert res["status"] == "fallback_text"
        assert res["reason"] == "send_failed"
        assert res["overlay_sent"] is False
        assert res["overlay_error"]
        txt_msgs = [m for m in captured["messages"] if m.get("type") == "text"]
        assert len(txt_msgs) == 1
        assert "40 cells" in txt_msgs[0]["text"]["body"]
    finally:
        await wa_http.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("entrypoint", ["process_event", "handle_event"])
async def test_upload_media_value_error_oversized_triggers_clean_text_fallback(
    entrypoint: str,
) -> None:
    inbound_jpeg = _encode_jpeg(_make_comb_rgb(1500, 2000))
    captured: Dict[str, Any] = {"uploads": [], "messages": []}
    wa_http = _make_wa_http(inbound_jpeg, captured)

    class _OversizedUploadClient(WhatsAppClient):
        async def upload_media(
            self,
            image_bytes: bytes,
            mime_type: str = "image/jpeg",
            filename: str = "framesense_overlay.jpg",
        ) -> str:
            raise ValueError(f"Media size ({MAX_IMAGE_UPLOAD_BYTES + 1} bytes) exceeds WhatsApp 5 MB image upload limit")

    try:
        repo = await _verified_repo()
        await repo.claim_wamid(wamid=f"wamid.upval.{entrypoint}", wa_id="254712345678", message_type="image")
        wa_client = _OversizedUploadClient(
            access_token="tok_live",
            phone_number_id="555000111",
            http_client=wa_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=wa_client,
            comb_analyzer=lambda _rgb: FrameSenseResult(
                comb_found=True, comb_area_fraction=0.90, total_cells_detected=25, total_bees=9
            ),
        )
        if entrypoint == "process_event":
            res = await worker.process_event(
                {
                    "wamid": f"wamid.upval.{entrypoint}",
                    "wa_id": "254712345678",
                    "message_type": "image",
                    "media": {"media_id": "media_uv_1", "mime_type": "image/jpeg"},
                }
            )
        else:
            res = await worker.handle_event(
                "whatsapp.inbound.image",
                {"wa_id": "254712345678", "media_id": "media_uv_1", "lang": "en"},
            )

        assert res["status"] == "fallback_text"
        assert res["reason"] == "upload_failed"
        assert res["overlay_sent"] is False
        assert "5 MB" in str(res["overlay_error"])
        txt_msgs = [m for m in captured["messages"] if m.get("type") == "text"]
        assert len(txt_msgs) == 1
        assert "25 cells" in txt_msgs[0]["text"]["body"]
        assert [m for m in captured["messages"] if m.get("type") == "image"] == []
    finally:
        await wa_http.aclose()


# ---------------------------------------------------------------------------
# 5. Rendered WhatsApp JPEG Quality & Visual Pixel Verification (Both Renderers)
# ---------------------------------------------------------------------------


def _assert_rendered_whatsapp_visual_markers(
    jpeg_bytes: bytes,
    raw_rgb: np.ndarray,
    *,
    expect_footer_taller: bool,
) -> None:
    assert isinstance(jpeg_bytes, bytes)
    assert 0 < len(jpeg_bytes) <= 409_600

    with Image.open(io.BytesIO(jpeg_bytes)) as img:
        assert img.format == "JPEG"
        assert img.mode == "RGB"
        out_w, out_h = img.size
        assert out_w <= 1280
        if not expect_footer_taller:
            assert max(out_w, out_h) <= 1280

        arr = np.asarray(img, dtype=np.uint8)
        base_h = int(round(raw_rgb.shape[0] * (out_w / float(raw_rgb.shape[1]))))
        if expect_footer_taller:
            assert out_h > base_h
            # Bottom white legend strip differs from warm-wax comb
            footer_slice = arr[base_h + 4 :, :, :]
            assert float(np.mean(footer_slice)) > 200.0
            scene = arr[:base_h, :, :]
        else:
            scene = arr

        raw_scaled = np.asarray(
            Image.fromarray(raw_rgb, mode="RGB").resize((out_w, base_h), Image.Resampling.LANCZOS),
            dtype=np.uint8,
        )
        assert float(np.mean(np.abs(scene.astype(np.float32) - raw_scaled.astype(np.float32)))) > 2.5

        # 1) Cyan (#00E5FF) adult bee centroid marker around (0.25, 0.50)
        bx, by = int(out_w * 0.25), int(base_h * 0.50)
        bee_patch = scene[max(0, by - 25) : by + 25, max(0, bx - 25) : bx + 25]
        cyan_mask = (bee_patch[:, :, 0] < 90) & (bee_patch[:, :, 1] > 165) & (bee_patch[:, :, 2] > 175)
        assert int(np.count_nonzero(cyan_mask)) >= 8, "Expected #00E5FF cyan bee centroid pixels"

        # 2) High-contrast red (#FF2E2E) issue box around [0.42, 0.42, 0.56, 0.58]
        ix1, iy1 = int(out_w * 0.40), int(base_h * 0.40)
        ix2, iy2 = int(out_w * 0.58), int(base_h * 0.60)
        issue_patch = scene[iy1:iy2, ix1:ix2]
        red_mask = (issue_patch[:, :, 0] > 180) & (issue_patch[:, :, 1] < 95) & (issue_patch[:, :, 2] < 95)
        assert int(np.count_nonzero(red_mask)) >= 20, "Expected #FF2E2E issue box pixels"

        # 3) Amber (#FFB800) queen box around [0.68, 0.42, 0.80, 0.58]
        qx1, qy1 = int(out_w * 0.66), int(base_h * 0.40)
        qx2, qy2 = int(out_w * 0.82), int(base_h * 0.60)
        queen_patch = scene[qy1:qy2, qx1:qx2]
        amber_mask = (queen_patch[:, :, 0] > 180) & (queen_patch[:, :, 1] > 115) & (queen_patch[:, :, 2] < 75)
        assert int(np.count_nonzero(amber_mask)) >= 20, "Expected #FFB800 queen box pixels"

        # 4) Occlusion slate-600 tint in top-right [0.05..0.25, 0.72..0.92] vs clean wax patch [0.72..0.88, 0.08..0.22]
        occ_patch = scene[int(base_h * 0.08) : int(base_h * 0.22), int(out_w * 0.75) : int(out_w * 0.90)]
        clean_patch = scene[int(base_h * 0.72) : int(base_h * 0.86), int(out_w * 0.08) : int(out_w * 0.20)]
        assert float(np.mean(occ_patch[:, :, 2])) > float(np.mean(clean_patch[:, :, 2])) + 8.0
        assert float(np.mean(occ_patch[:, :, 0])) < float(np.mean(clean_patch[:, :, 0])) - 10.0

        # 5) Header badge differs from raw wax near top-left / top-center
        header_strip = scene[4 : int(base_h * 0.12), 8 : int(out_w * 0.70)]
        header_raw = raw_scaled[4 : int(base_h * 0.12), 8 : int(out_w * 0.70)]
        assert float(np.mean(np.abs(header_strip.astype(np.float32) - header_raw.astype(np.float32)))) > 8.0


@pytest.mark.parametrize("pipeline_mode", ["mode_a", "mode_b"])
def test_dual_renderers_whatsapp_channel_jpeg_quality_and_visual_markers(
    pipeline_mode: str,
) -> None:
    raw_rgb = _make_comb_rgb(1500, 2000, uniform=True)
    occluded = np.zeros((1500, 2000), dtype=bool)
    occluded[80:400, 1450:1900] = True

    # A) ML FrameSense renderer (`channel="whatsapp"`)
    fs_result = FrameSenseResult(
        comb_found=True,
        comb_area_fraction=0.90,
        readable_pct=86.0,
        total_cells_detected=12,
        total_bees=2,
        cells=[CombCellDot(0.20, 0.30, 0.015, "capped_worker_brood", 0.94)],
        bee_boxes=[
            BeeCensusBox(0.22, 0.46, 0.28, 0.54, "worker", 0.95),
            BeeCensusBox(0.70, 0.44, 0.78, 0.56, "queen", 0.93),
        ],
        queen_cells=[QueenCellDetection(0.68, 0.42, 0.80, 0.58, "queen_cell", 0.91)],
    )
    ml_issues = [{"bbox": [0.42, 0.42, 0.56, 0.58], "label": "varroa_mite", "confidence": 0.92}]

    ml_jpeg = ml_render_framesense_overlay(
        raw_rgb,
        fs_result,
        issues=ml_issues,
        occluded_mask=occluded,
        channel="whatsapp",
        pipeline_mode=pipeline_mode,
    )
    _assert_rendered_whatsapp_visual_markers(ml_jpeg, raw_rgb, expect_footer_taller=False)

    # B) Pure-Pillow backend renderer (`channel="whatsapp"`)
    pillow_payload = OverlayPayload(
        cells=[PointDetection(0.20, 0.30, "capped_worker_brood", 0.94)],
        bees=[
            PointDetection(0.25, 0.50, "adult_bee", 0.95),
            PointDetection(0.74, 0.50, "queen_bee", 0.93),
        ],
        issues=[
            BoxDetection(0.42, 0.42, 0.56, 0.58, "varroa_mite", severity="critical", confidence=0.92),
            BoxDetection(0.68, 0.42, 0.80, 0.58, "queen_cell", severity="warning", confidence=0.91),
        ],
        readable_pct=86.0,
        resolution_mode="standard" if pipeline_mode == "mode_a" else "hd",
        occluded_mask=occluded,
        pipeline_mode=pipeline_mode,
    )
    pillow_jpeg = pillow_render_framesense_overlay(
        _encode_jpeg(raw_rgb, quality=92),
        pillow_payload,
        channel="whatsapp",
        pipeline_mode=pipeline_mode,
    )
    _assert_rendered_whatsapp_visual_markers(pillow_jpeg, raw_rgb, expect_footer_taller=True)


@pytest.mark.parametrize("dims", [(1536, 2048), (2048, 2048)])
def test_pillow_renderer_portrait_and_square_whatsapp_bounds_and_tiny_ml_frame(
    dims: Tuple[int, int],
) -> None:
    w, h = dims
    raw_bytes = _encode_jpeg(_make_comb_rgb(h, w, uniform=False), quality=88)
    payload = OverlayPayload(
        cells=[PointDetection(0.25, 0.35, "capped_worker_brood", 0.92)],
        bees=[PointDetection(0.50, 0.50, "adult_bee", 0.94)],
        issues=[BoxDetection(0.40, 0.40, 0.55, 0.55, "varroa_mite", severity="critical", confidence=0.90)],
        readable_pct=88.0,
        resolution_mode="hd",
        pipeline_mode="mode_b",
    )
    ov_bytes = pillow_render_framesense_overlay(raw_bytes, payload, channel="whatsapp", pipeline_mode="mode_b")
    assert 0 < len(ov_bytes) <= 409_600
    with Image.open(io.BytesIO(ov_bytes)) as img:
        assert img.format == "JPEG"
        assert img.mode == "RGB"
        assert max(img.size) <= 1280

    # 1x1 frame on ML renderer must produce a valid RGB JPEG without crashing
    tiny_rgb = np.array([[[160, 115, 45]]], dtype=np.uint8)
    tiny_res = FrameSenseResult(comb_found=False, comb_area_fraction=0.0, total_cells_detected=0, total_bees=0)
    tiny_jpeg = ml_render_framesense_overlay(tiny_rgb, tiny_res, channel="whatsapp")
    assert len(tiny_jpeg) > 0
    with Image.open(io.BytesIO(tiny_jpeg)) as tiny_img:
        assert tiny_img.format == "JPEG"
        assert tiny_img.mode == "RGB"
