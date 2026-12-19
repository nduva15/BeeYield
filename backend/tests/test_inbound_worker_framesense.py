"""
Comprehensive pytest suite for:
  1. `framesense_render.py` hardening (NaN/Inf/degenerate/off-canvas coords,
     confidence % pill labels, tiny canvas safety, occluded mask guards, array immutability).
  2. `InboundWorker` end-to-end HD (`mode_b`) and Standard (`mode_a`) image flows
     wired through `OpticalQualityGate`, 3-layer overlay JPEG renderer, `WhatsAppClient`,
     `FrameSenseSnapshot`, `DualTrackFusionEngine`, and `ProactiveWorker` (shadow-mode
     for `SWARM_REPRODUCTIVE`, live dispatch for `ABSCOND_STRESS`).
  3. Multi-tenant security (unverified sender rejection, spoofed `farmer_id` ignored).
  4. Error handling (missing media_id, download failure, corrupt image, decompression bomb).
  5. Dry-run WhatsApp client mode, non-image event routing, and helper contracts.
"""

from __future__ import annotations

from datetime import datetime, timezone
import io
import json
from typing import Any, Dict, List

import httpx
import numpy as np
from PIL import Image
import pytest

from app.fusion.multimodal_fusion import (
    DualTrackFusionEngine,
    ForageSeason,
    RiskTrack,
)
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.inbound_worker import (
    DEFAULT_MAX_IMAGE_BYTES,
    InboundWorker,
    _build_framesense_caption,
    _decode_image_rgb,
    _extract_hive_id,
    build_framesense_snapshot,
)
from app.services.proactive_worker import ProactiveWorker
from app.services.whatsapp_client import (
    MAX_IMAGE_CAPTION_CHARS,
    MAX_INTERACTIVE_BUTTON_TITLE_CHARS,
    MAX_INTERACTIVE_BUTTONS,
    WhatsAppClient,
)
from ml.beehealth_ai.beehealth.framesense import (
    BeeCensusBox,
    CombCellDot,
    FrameSenseResult,
    QueenCellDetection,
)
from ml.beehealth_ai.beehealth.framesense_render import (
    _apply_occluded_tint,
    _draw_pill_label,
    _extract_box_px,
    _format_label_with_confidence,
    _is_finite_num,
    render_framesense_overlay,
)


def _make_synthetic_comb(h: int, w: int) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    cell_pattern = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    comb = np.zeros((h, w, 3), dtype=np.uint8)
    comb[:, :, 0] = (125 + 70 * cell_pattern).astype(np.uint8)
    comb[:, :, 1] = (92 + 52 * cell_pattern).astype(np.uint8)
    comb[:, :, 2] = (34 + 18 * cell_pattern).astype(np.uint8)
    return comb


def _encode_jpeg_bytes(rgb: np.ndarray, quality: int = 92) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def _make_mock_wa_http(
    image_bytes: bytes,
    captured: Dict[str, Any],
) -> httpx.AsyncClient:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if request.method == "GET" and url.startswith("https://graph.facebook.com/v27.0/media_"):
            captured["downloads"].append(url)
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/comb.jpg",
                    "mime_type": "image/jpeg",
                    "file_size": len(image_bytes),
                },
            )
        if request.method == "GET" and "lookaside.fbsbx.com" in url:
            return httpx.Response(
                200,
                content=image_bytes,
                headers={"Content-Type": "image/jpeg"},
            )
        if request.method == "POST" and url.endswith("/media"):
            captured["uploads"].append(
                {
                    "url": url,
                    "content_type": request.headers.get("Content-Type", ""),
                    "body": request.content,
                }
            )
            return httpx.Response(200, json={"id": "overlay_media_9001"})
        if request.method == "POST" and url.endswith("/messages"):
            body = json.loads(request.content.decode("utf-8"))
            captured["messages"].append(body)
            return httpx.Response(
                200,
                json={"messages": [{"id": f"wamid.out.{len(captured['messages'])}"}]},
            )
        return httpx.Response(404, json={"error": "not_found"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def _extract_uploaded_jpeg(multipart_body: bytes) -> bytes:
    start = multipart_body.find(b"\xff\xd8\xff")
    assert start != -1, "Expected JPEG SOI marker in multipart upload body"
    end = multipart_body.rfind(b"\xff\xd9")
    assert end != -1 and end > start, "Expected JPEG EOI marker in multipart upload body"
    return multipart_body[start : end + 2]


def _make_swarm_framesense_result() -> FrameSenseResult:
    return FrameSenseResult(
        comb_found=True,
        comb_area_fraction=0.92,
        readable_pct=90.0,
        unread_pct=10.0,
        reshoot_recommended=False,
        total_cells_detected=120,
        area_percentages={
            "capped_worker_brood": 45.0,
            "open_larvae": 15.0,
            "eggs": 6.0,
            "drone_brood": 12.0,
            "capped_honey": 8.0,
            "nectar": 4.0,
            "bee_bread_pollen": 3.0,
            "empty_cell": 2.0,
            "unread": 5.0,
        },
        brood_area_pct=78.0,
        reserves_area_pct=15.0,
        empty_area_pct=2.0,
        brood_solidity_pct=92.0,
        cells=[
            CombCellDot(0.25, 0.35, 0.01, "capped_worker_brood", 0.94),
            CombCellDot(0.35, 0.35, 0.01, "drone_brood", 0.91),
            CombCellDot(0.45, 0.35, 0.01, "capped_honey", 0.95),
        ],
        queen_cells=[
            QueenCellDetection(0.60, 0.45, 0.68, 0.58, "queen_cell", 0.93),
            QueenCellDetection(0.70, 0.46, 0.77, 0.58, "queen_cell", 0.90),
            QueenCellDetection(0.80, 0.46, 0.86, 0.56, "queen_cup", 0.84),
        ],
        queen_cell_count=2,
        queen_cup_count=1,
        bee_boxes=[
            BeeCensusBox(0.15, 0.55, 0.24, 0.68, "worker", 0.96),
            BeeCensusBox(0.28, 0.58, 0.38, 0.72, "drone", 0.89),
        ],
        total_bees=28,
        workers_count=24,
        drones_count=4,
    )


def _make_abscond_framesense_result() -> FrameSenseResult:
    return FrameSenseResult(
        comb_found=True,
        comb_area_fraction=0.88,
        readable_pct=84.0,
        unread_pct=16.0,
        reshoot_recommended=False,
        total_cells_detected=90,
        area_percentages={
            "capped_worker_brood": 15.0,
            "open_larvae": 5.0,
            "eggs": 1.0,
            "drone_brood": 1.0,
            "capped_honey": 2.0,
            "nectar": 2.0,
            "bee_bread_pollen": 1.0,
            "empty_cell": 57.0,
            "unread": 16.0,
        },
        brood_area_pct=22.0,
        reserves_area_pct=5.0,
        empty_area_pct=57.0,
        brood_solidity_pct=38.0,
        cells=[CombCellDot(0.25, 0.35, 0.01, "empty_cell", 0.88)],
        queen_cells=[],
        queen_cell_count=0,
        queen_cup_count=0,
        bee_boxes=[BeeCensusBox(0.15, 0.55, 0.24, 0.68, "worker", 0.92)],
        total_bees=6,
        workers_count=6,
        drones_count=0,
    )


def _make_image_event(
    *,
    wamid: str,
    wa_id: str,
    media_id: str = "media_12345",
    caption: str = "Brood check for KIB-H12",
    metadata: Dict[str, Any] | None = None,
    extra: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    event: Dict[str, Any] = {
        "wamid": wamid,
        "wa_id": wa_id,
        "message_type": "image",
        "routing_key": "whatsapp.inbound.image",
        "text": caption,
        "media": {
            "media_id": media_id,
            "mime_type": "image/jpeg",
            "caption": caption,
        },
        "interactive": None,
        "button": None,
        "timestamp_utc": "2026-12-19T09:00:00+00:00",
    }
    if metadata is not None:
        event["metadata"] = metadata
    if extra is not None:
        event.update(extra)
    return event


# ---------------------------------------------------------------------------
# A. framesense_render.py Hardening Tests
# ---------------------------------------------------------------------------


class TestFrameSenseRenderHardening:
    def test_is_finite_num_rejects_bad_inputs(self) -> None:
        for valid in (0, 1, -3.5, "42.1", np.float32(0.5)):
            assert _is_finite_num(valid) is True
        for invalid in (None, True, False, "", "abc", float("nan"), float("inf"), float("-inf")):
            assert _is_finite_num(invalid) is False

    def test_extract_box_px_rejects_nan_inf_degenerate_and_offcanvas(self) -> None:
        # Non-finite normalized / bbox / pixel / center coords
        bad_items = [
            {"x1_norm": float("nan"), "y1_norm": 0.1, "x2_norm": 0.5, "y2_norm": 0.5},
            {"x1_norm": 0.1, "y1_norm": float("inf"), "x2_norm": 0.5, "y2_norm": 0.5},
            {"x1_norm": True, "y1_norm": 0.1, "x2_norm": 0.5, "y2_norm": 0.5},
            {"bbox": [0.1, float("-inf"), 0.5, 0.5]},
            {"bbox": ["bad", 0.1, 0.5, 0.5]},
            {"x1": 10, "y1": float("nan"), "x2": 100, "y2": 100},
            {"cx_norm": float("nan"), "cy_norm": 0.5, "radius_norm": 0.05},
            {"cx_norm": 0.5, "cy_norm": 0.5, "radius_norm": float("inf")},
            {"cx_norm": 0.5, "cy_norm": 0.5, "radius_norm": -0.02},
            {"cx": 100, "cy": float("inf"), "radius": 20},
            {"cx": 100, "cy": 100, "radius": 0},
            # Degenerate zero-width / zero-height boxes
            {"x1_norm": 0.5, "y1_norm": 0.2, "x2_norm": 0.5, "y2_norm": 0.8},
            {"x1": 50, "y1": 50, "x2": 200, "y2": 50.4},
            # Completely off-canvas boxes
            {"x1_norm": 1.2, "y1_norm": 0.2, "x2_norm": 1.5, "y2_norm": 0.6},
            {"x1": -500, "y1": -500, "x2": -100, "y2": -100},
            {"cx": 5000, "cy": 5000, "radius": 10},
        ]
        for item in bad_items:
            assert _extract_box_px(item, 1000, 800, 500, 400) is None, f"Should reject {item!r}"

        # Partially off-canvas box is clamped inside [0, dst_w] x [0, dst_h]
        clamped = _extract_box_px(
            {"x1": -50, "y1": -20, "x2": 200, "y2": 160},
            1000,
            800,
            500,
            400,
        )
        assert clamped is not None
        (x1, y1, x2, y2), centroid = clamped
        assert centroid is None
        assert (x1, y1, x2, y2) == (0.0, 0.0, 100.0, 80.0)

    def test_format_label_with_confidence(self) -> None:
        assert _format_label_with_confidence("Varroa Mite", {"confidence": 0.914}) == "Varroa Mite 91%"
        assert _format_label_with_confidence("Queen Cell", QueenCellDetection(0.1, 0.1, 0.2, 0.2, "queen_cell", 0.92)) == "Queen Cell 92%"
        assert _format_label_with_confidence("Varroa Mite", {"confidence": 1.0}) == "Varroa Mite 100%"
        # Missing, invalid, or out-of-range (0, 1] -> clean label without %
        for bad in ({}, {"confidence": None}, {"confidence": 0.0}, {"confidence": -0.2}, {"confidence": 1.2}, {"confidence": float("nan")}, {"confidence": True}):
            assert _format_label_with_confidence("Issue", bad) == "Issue"

    def test_renderer_survives_malformed_dots_boxes_masks_and_keeps_array_immutable(self) -> None:
        raw = _make_synthetic_comb(600, 800)
        snapshot = raw.copy()

        result = FrameSenseResult(
            comb_found=True,
            comb_area_fraction=0.9,
            total_cells_detected=4,
            cells=[
                CombCellDot(0.3, 0.3, 0.015, "capped_worker_brood", 0.92),
                CombCellDot(float("nan"), 0.3, 0.015, "eggs", 0.8),
                CombCellDot(0.5, float("inf"), 0.015, "nectar", 0.8),
                CombCellDot(2.5, 0.5, 0.015, "empty_cell", 0.7),  # off-canvas
                CombCellDot(0.4, 0.4, -0.01, "open_larvae", 0.7),  # invalid radius
            ],
            queen_cells=[
                QueenCellDetection(0.6, 0.4, 0.72, 0.56, "queen_cell", 0.92),
                QueenCellDetection(0.5, 0.5, 0.5, 0.7, "queen_cup", 0.85),  # degenerate
                QueenCellDetection(float("nan"), 0.1, 0.2, 0.2, "queen_cup", 0.8),
            ],
            bee_boxes=[
                BeeCensusBox(0.15, 0.55, 0.25, 0.68, "worker", 0.95),
                BeeCensusBox(0.2, 0.2, 0.2, 0.3, "drone", 0.9),  # degenerate
                BeeCensusBox(1.5, 1.5, 1.8, 1.8, "worker", 0.8),  # off-canvas
            ],
            total_bees=1,
        )
        issues = [
            {"bbox": [0.35, 0.50, 0.48, 0.64], "label": "varroa_mite", "confidence": 0.91},
            {"bbox": [float("nan"), 0.1, 0.2, 0.2], "label": "bad_issue"},
            {"x1": 100, "y1": 100, "x2": 100, "y2": 200, "label": "thin_issue"},
        ]

        # Empty mask and malformed 1D mask should be harmless
        tiny = Image.new("RGBA", (12, 12), (0, 0, 0, 255))
        assert _apply_occluded_tint(tiny, np.zeros((0, 0), dtype=bool)) is tiny
        assert _apply_occluded_tint(tiny, np.zeros((10,), dtype=bool)) is tiny
        assert _apply_occluded_tint(tiny, np.zeros((4, 4, 0), dtype=bool)) is tiny

        # Tiny canvas pill label must not raise
        from PIL import ImageDraw, ImageFont
        d_tiny = ImageDraw.Draw(tiny, "RGBA")
        _draw_pill_label(d_tiny, 1.0, 1.0, "Varroa 91%", (255, 0, 0, 255), (255, 255, 255, 255), ImageFont.load_default(), 12, 12)
        _draw_pill_label(d_tiny, float("nan"), 1.0, "Skip", (255, 0, 0, 255), (255, 255, 255, 255), ImageFont.load_default(), 12, 12)

        jpeg_bytes = render_framesense_overlay(
            raw,
            result,
            issues=issues,
            occluded_mask=np.zeros((0, 0), dtype=bool),
            max_dim=800,
            quality=85,
        )
        np.testing.assert_array_equal(raw, snapshot)
        with Image.open(io.BytesIO(jpeg_bytes)) as img:
            assert img.format == "JPEG"
            assert img.mode == "RGB"
            assert max(img.size) <= 800


# ---------------------------------------------------------------------------
# B. End-to-End InboundWorker Image Flows (Mode B HD & Mode A Standard)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_hd_mode_b_swarm_shadow_mode_end_to_end() -> None:
    # 2000x1500 high-resolution comb frame -> Mode B HD
    raw_rgb = _make_synthetic_comb(1500, 2000)
    raw_bytes = _encode_jpeg_bytes(raw_rgb, quality=92)
    captured: Dict[str, Any] = {"downloads": [], "uploads": [], "messages": []}
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)  # 12:00 EAT (daytime)

    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id="farmer-hd-001",
        preferred_language="en",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(
        wamid="wamid.hd.swarm.1",
        wa_id="254712345678",
        message_type="image",
    )

    async_http = _make_mock_wa_http(raw_bytes, captured)
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_test_hd",
            phone_number_id="555111222",
            http_client=async_http,
        )
        fusion_engine = DualTrackFusionEngine(swarm_shadow_mode=True)
        proactive_worker = ProactiveWorker(repo=repo, client=client)

        def analyzer(_rgb: np.ndarray) -> tuple[FrameSenseResult, List[Dict[str, Any]], np.ndarray]:
            mask = np.zeros((_rgb.shape[0], _rgb.shape[1]), dtype=bool)
            mask[50:250, 50:250] = True
            return _make_swarm_framesense_result(), [], mask

        worker = InboundWorker(
            repo=repo,
            client=client,
            fusion_engine=fusion_engine,
            proactive_worker=proactive_worker,
            comb_analyzer=analyzer,
        )

        event = _make_image_event(
            wamid="wamid.hd.swarm.1",
            wa_id="254712345678",
            media_id="media_hd_swarm",
            caption="Check KIB-H12 brood frame",
            metadata={"season": "NECTAR_FLOW"},
        )
        res = await worker.process_event(event, now_utc=now)

        assert res["status"] == "processed"
        assert res["farmer_id"] == "farmer-hd-001"
        assert res["hive_id"] == "KIB-H12"
        assert res["pipeline_mode"] == "mode_b"
        assert res["resolution_mode"] == "hd"
        assert res["degraded_resolution"] is False
        assert res["overlay_media_id"] == "overlay_media_9001"
        assert 0 < res["overlay_bytes_len"] < 5 * 1024 * 1024

        # Verify uploaded overlay JPEG specs and visible modification
        assert len(captured["uploads"]) == 1
        uploaded_jpeg = _extract_uploaded_jpeg(captured["uploads"][0]["body"])
        with Image.open(io.BytesIO(uploaded_jpeg)) as img:
            assert img.format == "JPEG"
            assert img.mode == "RGB"
            w, h = img.size
            assert max(w, h) <= 1280
            rendered = np.asarray(img, dtype=np.uint8)
            raw_resized = np.asarray(
                Image.fromarray(raw_rgb, mode="RGB").resize((w, h), Image.Resampling.LANCZOS),
                dtype=np.uint8,
            )
            diff = float(np.mean(np.abs(rendered.astype(np.float32) - raw_resized.astype(np.float32))))
            assert diff > 2.0

        # Verify send_image caption cap & interactive reply buttons
        img_msgs = [m for m in captured["messages"] if m.get("type") == "image"]
        assert len(img_msgs) == 1
        assert img_msgs[0]["image"]["id"] == "overlay_media_9001"
        assert len(img_msgs[0]["image"]["caption"]) <= MAX_IMAGE_CAPTION_CHARS
        assert "Mode A" not in img_msgs[0]["image"]["caption"]

        btn_msgs = [m for m in captured["messages"] if m.get("type") == "interactive"]
        assert len(btn_msgs) == 1
        buttons = btn_msgs[0]["interactive"]["action"]["buttons"]
        assert 1 <= len(buttons) <= MAX_INTERACTIVE_BUTTONS
        for b in buttons:
            assert len(b["reply"]["title"]) <= MAX_INTERACTIVE_BUTTON_TITLE_CHARS

        # Verify FrameSenseSnapshot & DualTrackFusionEngine shadow mode for swarm
        snap = res["framesense_snapshot"]
        assert snap.capture_mode == "HD_DIAGNOSTIC"
        assert snap.capped_queen_cells == 2
        assert snap.queen_cups == 1
        assert snap.food_stores_pct == 15.0
        assert snap.brood_pattern_score == pytest.approx(0.92, abs=1e-4)

        fe = res["fusion_event"]
        assert fe is not None
        assert fe["track"] == RiskTrack.SWARM_REPRODUCTIVE.value
        assert fe["shadow_mode"] is True

        pr = res["proactive_result"]
        assert pr is not None
        assert pr["status"] == "routed_shadow_mode"
        assert pr["shadow_mode"] is True

        # No proactive farmer alert was sent for shadow-mode swarm (only overlay + summary buttons)
        assert len(captured["messages"]) == 2
        # wamid status marked processed
        assert repo._mem_dedup["wamid.hd.swarm.1"]["status"] == "processed"
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_hd_mode_b_abscond_stress_dispatches_live_alert() -> None:
    raw_rgb = _make_synthetic_comb(1500, 2000)
    raw_bytes = _encode_jpeg_bytes(raw_rgb, quality=92)
    captured: Dict[str, Any] = {"downloads": [], "uploads": [], "messages": []}
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)

    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254722000111",
        farmer_id="farmer-hd-002",
        preferred_language="en",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(
        wamid="wamid.hd.abscond.1",
        wa_id="254722000111",
        message_type="image",
    )

    async_http = _make_mock_wa_http(raw_bytes, captured)
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_test_abs",
            phone_number_id="555111222",
            http_client=async_http,
        )
        fusion_engine = DualTrackFusionEngine(swarm_shadow_mode=True)
        proactive_worker = ProactiveWorker(repo=repo, client=client)

        def analyzer(_rgb: np.ndarray) -> Dict[str, Any]:
            return {
                "result": _make_abscond_framesense_result(),
                "issues": [
                    {"bbox": [0.3, 0.3, 0.45, 0.45], "label": "varroa_mite", "confidence": 0.91},
                    {"bbox": [0.5, 0.5, 0.65, 0.65], "label": "wax_moth_gallery", "confidence": 0.87},
                ],
                "varroa_per_100_bees": 6.2,
            }

        worker = InboundWorker(
            repo=repo,
            client=client,
            fusion_engine=fusion_engine,
            proactive_worker=proactive_worker,
            comb_analyzer=analyzer,
        )
        event = _make_image_event(
            wamid="wamid.hd.abscond.1",
            wa_id="254722000111",
            media_id="media_hd_abscond",
            caption="Urgent check HIVE-42",
            metadata={"season": "DRYLAND_DEARTH"},
        )
        res = await worker.process_event(event, now_utc=now)

        assert res["status"] == "processed"
        assert res["hive_id"] == "HIVE-42"
        snap = res["framesense_snapshot"]
        assert snap.capture_mode == "HD_DIAGNOSTIC"
        assert snap.varroa_per_100_bees == pytest.approx(6.2, abs=1e-3)
        assert snap.pest_flags == ["varroa_mite", "wax_moth_gallery"]

        fe = res["fusion_event"]
        assert fe["track"] == RiskTrack.ABSCOND_STRESS.value
        assert fe["shadow_mode"] is False

        pr = res["proactive_result"]
        assert pr["status"] == "dispatched"
        assert pr["delivery_mode"] == "interactive_24h"
        # Overlay image + summary interactive + live abscond alert interactive
        assert len(captured["messages"]) == 3
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_standard_mode_a_suppresses_varroa_and_adds_hd_prompt_swahili() -> None:
    # 800x600 standard-resolution photo -> Mode A
    raw_rgb = _make_synthetic_comb(600, 800)
    raw_bytes = _encode_jpeg_bytes(raw_rgb, quality=88)
    captured: Dict[str, Any] = {"downloads": [], "uploads": [], "messages": []}
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)

    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254733000222",
        farmer_id="farmer-std-001",
        preferred_language="sw",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(
        wamid="wamid.std.1",
        wa_id="254733000222",
        message_type="image",
    )

    async_http = _make_mock_wa_http(raw_bytes, captured)
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_test_std",
            phone_number_id="555111222",
            http_client=async_http,
        )

        def analyzer(_rgb: np.ndarray) -> Dict[str, Any]:
            return {
                "result": _make_swarm_framesense_result(),
                "issues": [{"bbox": [0.4, 0.4, 0.5, 0.5], "label": "chalkbrood"}],
                "varroa_per_100_bees": 9.5,  # MUST be suppressed in Mode A!
            }

        worker = InboundWorker(repo=repo, client=client, comb_analyzer=analyzer)
        event = _make_image_event(
            wamid="wamid.std.1",
            wa_id="254733000222",
            media_id="media_std_1",
            caption="Picha ya H-7",
        )
        res = await worker.process_event(event, now_utc=now)

        assert res["status"] == "processed"
        assert res["hive_id"] == "H-7"
        assert res["pipeline_mode"] == "mode_a"
        assert res["resolution_mode"] == "standard"
        assert res["degraded_resolution"] is True

        # Low-res standard mode MUST NOT expose varroa_per_100_bees
        snap = res["framesense_snapshot"]
        assert snap.capture_mode == "STANDARD"
        assert snap.varroa_per_100_bees is None

        img_msgs = [m for m in captured["messages"] if m.get("type") == "image"]
        assert "Mode A" in img_msgs[0]["image"]["caption"]
        assert "Document/HD" in img_msgs[0]["image"]["caption"]

        btn_msgs = [m for m in captured["messages"] if m.get("type") == "interactive"]
        titles = [b["reply"]["title"] for b in btn_msgs[0]["interactive"]["action"]["buttons"]]
        assert "Tuma Picha HD" in titles
        for t in titles:
            assert len(t) <= MAX_INTERACTIVE_BUTTON_TITLE_CHARS
    finally:
        await async_http.aclose()


# ---------------------------------------------------------------------------
# C. Multi-Tenant Security, Errors, Dry-Run & Non-Image Routing
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_unverified_sender_rejected_and_spoofed_farmer_id_ignored() -> None:
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254700000001",
        farmer_id="real-farmer-123",
        verified=False,
        last_inbound_at=now,
    )
    await repo.upsert_session(
        wa_id="254700000002",
        farmer_id="real-farmer-999",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(wamid="wamid.unv.1", wa_id="254700000001", message_type="image")
    await repo.claim_wamid(wamid="wamid.spoof.1", wa_id="254700000002", message_type="image")

    raw_bytes = _encode_jpeg_bytes(_make_synthetic_comb(600, 800))
    captured: Dict[str, Any] = {"downloads": [], "uploads": [], "messages": []}
    async_http = _make_mock_wa_http(raw_bytes, captured)
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_sec",
            phone_number_id="555111222",
            http_client=async_http,
        )
        worker = InboundWorker(
            repo=repo,
            client=client,
            comb_analyzer=lambda _rgb: _make_swarm_framesense_result(),
            send_unverified_prompt=True,
        )

        # 1. Unverified sender rejected (no media download, no fusion evaluation)
        unv_event = _make_image_event(
            wamid="wamid.unv.1",
            wa_id="254700000001",
            media_id="media_blocked",
            extra={"farmer_id": "attacker-spoofed", "user_id": "attacker-uid"},
        )
        unv_res = await worker.process_event(unv_event, now_utc=now)
        assert unv_res["status"] == "unverified_sender"
        assert captured["downloads"] == []
        assert len(captured["messages"]) == 1
        assert captured["messages"][0]["type"] == "text"
        assert repo._mem_dedup["wamid.unv.1"]["status"] == "processed"

        # 2. Verified sender with spoofed farmer_id uses session's real farmer_id
        spoof_event = _make_image_event(
            wamid="wamid.spoof.1",
            wa_id="254700000002",
            media_id="media_ok",
            extra={"farmer_id": "evil-other-tenant", "user_id": "evil-uid"},
        )
        spoof_res = await worker.process_event(spoof_event, now_utc=now)
        assert spoof_res["status"] == "processed"
        assert spoof_res["farmer_id"] == "real-farmer-999"
        assert spoof_res["fusion_event"]["farmer_id"] == "real-farmer-999"
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_corrupt_image_and_download_failure_and_missing_media_id() -> None:
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254744000333",
        farmer_id="farmer-err-1",
        preferred_language="sw",
        verified=True,
        last_inbound_at=now,
    )
    for wid in ("wamid.err.miss", "wamid.err.dl", "wamid.err.corrupt"):
        await repo.claim_wamid(wamid=wid, wa_id="254744000333", message_type="image")

    def err_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "media_corrupt" in url:
            return httpx.Response(
                200,
                json={"url": "https://lookaside.fbsbx.com/bad.jpg", "mime_type": "image/jpeg"},
            )
        if "lookaside.fbsbx.com/bad.jpg" in url:
            return httpx.Response(200, content=b"not-a-real-jpeg-file", headers={"Content-Type": "image/jpeg"})
        if "media_fail" in url:
            return httpx.Response(502, json={"error": "upstream_down"})
        return httpx.Response(200, json={"messages": [{"id": "wamid.retry"}]})

    async_http = httpx.AsyncClient(transport=httpx.MockTransport(err_handler))
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_err",
            phone_number_id="555111222",
            http_client=async_http,
        )
        worker = InboundWorker(repo=repo, client=client)

        res_miss = await worker.process_event(
            _make_image_event(wamid="wamid.err.miss", wa_id="254744000333", media_id=""),
            now_utc=now,
        )
        assert res_miss["status"] == "missing_media_id"
        assert repo._mem_dedup["wamid.err.miss"]["status"] == "failed"

        res_dl = await worker.process_event(
            _make_image_event(wamid="wamid.err.dl", wa_id="254744000333", media_id="media_fail"),
            now_utc=now,
        )
        assert res_dl["status"] == "media_download_failed"
        assert repo._mem_dedup["wamid.err.dl"]["status"] == "failed"

        res_bad = await worker.process_event(
            _make_image_event(wamid="wamid.err.corrupt", wa_id="254744000333", media_id="media_corrupt"),
            now_utc=now,
        )
        assert res_bad["status"] == "invalid_image"
        assert repo._mem_dedup["wamid.err.corrupt"]["status"] == "failed"
    finally:
        await async_http.aclose()


def test_decode_image_rgb_decompression_bomb_guard() -> None:
    small_bytes = _encode_jpeg_bytes(_make_synthetic_comb(100, 100))
    arr = _decode_image_rgb(small_bytes, max_pixels=20_000)
    assert arr.shape == (100, 100, 3)
    assert arr.dtype == np.uint8

    with pytest.raises(ValueError, match="safety limit"):
        _decode_image_rgb(small_bytes, max_pixels=5_000)

    with pytest.raises(ValueError, match="empty"):
        _decode_image_rgb(b"")


@pytest.mark.asyncio
async def test_dry_run_whatsapp_client_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("WHATSAPP_ACCESS_TOKEN", raising=False)
    monkeypatch.delenv("META_WHATSAPP_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_PHONE_NUMBER_ID", raising=False)

    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254755000444",
        farmer_id="farmer-dry-1",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(wamid="wamid.dry.1", wa_id="254755000444", message_type="image")

    client = WhatsAppClient(access_token="", phone_number_id="")
    raw_bytes = _encode_jpeg_bytes(_make_synthetic_comb(600, 800))

    async def fake_download(media_id: str, *, max_bytes: int = 12 * 1024 * 1024) -> tuple[bytes, str, None]:
        return raw_bytes, "image/jpeg", None

    monkeypatch.setattr(client, "download_media", fake_download)

    worker = InboundWorker(
        repo=repo,
        client=client,
        comb_analyzer=lambda _rgb: _make_swarm_framesense_result(),
    )
    res = await worker.process_event(
        _make_image_event(wamid="wamid.dry.1", wa_id="254755000444", media_id="media_dry"),
        now_utc=now,
    )
    assert res["status"] == "processed"
    assert res["overlay_media_id"] is None
    assert res["overlay_send_result"]["dry_run"] is True
    assert res["overlay_send_result"]["sent"] is False
    assert res["overlay_send_result"]["byte_length"] == res["overlay_bytes_len"]
    assert res["summary_send_result"]["dry_run"] is True


@pytest.mark.asyncio
async def test_non_image_routing_and_unsupported_type() -> None:
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254766000555",
        farmer_id="farmer-route-1",
        verified=True,
        last_inbound_at=now,
    )
    called: List[str] = []

    async def handle_text(ev: Dict[str, Any], sess: Dict[str, Any]) -> str:
        called.append(f"text:{ev['text']}:{sess['farmer_id']}")
        return "text_ok"

    def handle_audio(ev: Dict[str, Any], _sess: Dict[str, Any]) -> str:
        called.append(f"audio:{ev['message_type']}")
        return "audio_ok"

    async def handle_interactive(ev: Dict[str, Any], _sess: Dict[str, Any]) -> str:
        called.append(f"interactive:{ev['message_type']}")
        return "inter_ok"

    worker = InboundWorker(
        repo=repo,
        client=WhatsAppClient(access_token="", phone_number_id=""),
        text_handler=handle_text,
        audio_handler=handle_audio,
        interactive_handler=handle_interactive,
    )

    events = [
        {"wamid": "wamid.r.text", "wa_id": "254766000555", "message_type": "text", "text": "hello"},
        {"wamid": "wamid.r.voice", "wa_id": "254766000555", "message_type": "voice"},
        {"wamid": "wamid.r.inter", "wa_id": "254766000555", "message_type": "interactive"},
        {"wamid": "wamid.r.btn", "wa_id": "254766000555", "message_type": "button"},
        {"wamid": "wamid.r.loc", "wa_id": "254766000555", "message_type": "location"},
    ]
    for ev in events:
        await repo.claim_wamid(wamid=ev["wamid"], wa_id=ev["wa_id"], message_type=ev["message_type"])

    results = [await worker.process_event(ev, now_utc=now) for ev in events]
    assert [r["status"] for r in results] == [
        "processed",
        "processed",
        "processed",
        "processed",
        "unsupported_message_type",
    ]
    assert results[1]["message_type"] == "audio"
    assert called == [
        "text:hello:farmer-route-1",
        "audio:voice",
        "interactive:interactive",
        "interactive:button",
    ]
    assert repo._mem_dedup["wamid.r.text"]["status"] == "processed"
    assert repo._mem_dedup["wamid.r.voice"]["status"] == "processed"
    assert repo._mem_dedup["wamid.r.inter"]["status"] == "processed"
    assert repo._mem_dedup["wamid.r.btn"]["status"] == "processed"
    assert repo._mem_dedup["wamid.r.loc"]["status"] == "failed"


def test_helpers_extract_hive_id_and_build_snapshot() -> None:
    session = {"session_state": {"active_hive_id": "SESS-H09"}}
    assert _extract_hive_id({"metadata": {"hive_id": "META-H01"}, "hive_id": "TOP-H02"}, session, "KIB-H12") == "META-H01"
    assert _extract_hive_id({"hive_id": "TOP-H02"}, session, "KIB-H12") == "TOP-H02"
    assert _extract_hive_id({}, session, "KIB-H12") == "SESS-H09"
    assert _extract_hive_id({}, {}, "Frame photo for KIB-H12 today") == "KIB-H12"
    assert _extract_hive_id({}, {}, "hive 14 check") == "HIVE-14"
    assert _extract_hive_id({"hive_id": "bad id!"}, {}, "no hive here") is None

    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    snap_hd = build_framesense_snapshot(
        {
            "total_bees": 0,
            "bee_boxes": [{"x1_norm": 0.1}],
            "area_percentages": {
                "drone_brood": 8.5,
                "capped_honey": 10.0,
                "nectar": 5.0,
                "bee_bread_pollen": 3.5,
            },
            "brood_solidity_pct": 140.0,  # clamped to 1.0
            "queen_cells": [{"kind": "queen_cup"}, {"kind": "queen_cell"}, {"kind": "queen_cell"}],
        },
        inspected_at_utc=now,
        pipeline_mode="mode_b",
        issues=[{"label": "Varroa Mite"}, {"category": "chalkbrood"}, {"label": "varroa mite"}, {"label": ""}],
        varroa_per_100_bees=4.2,
    )
    assert snap_hd.capture_mode == "HD_DIAGNOSTIC"
    assert snap_hd.adult_bee_count == 1
    assert snap_hd.drone_brood_pct == 8.5
    assert snap_hd.food_stores_pct == 18.5
    assert snap_hd.brood_pattern_score == 1.0
    assert snap_hd.queen_cups == 1
    assert snap_hd.capped_queen_cells == 2
    assert snap_hd.varroa_per_100_bees == 4.2
    assert snap_hd.pest_flags == ["chalkbrood", "varroa_mite"]

    snap_std = build_framesense_snapshot(
        {"total_bees": 12, "reserves_area_pct": 22.0, "brood_solidity_pct": 65.0},
        inspected_at_utc=now,
        pipeline_mode="mode_a",
        varroa_per_100_bees=7.5,
    )
    assert snap_std.capture_mode == "STANDARD"
    assert snap_std.varroa_per_100_bees is None
    assert snap_std.food_stores_pct == 22.0
    assert snap_std.brood_pattern_score == 0.65
    # Verify default season enum exists and evaluates cleanly
    assert ForageSeason.TRANSITION.value == "TRANSITION"


# ---------------------------------------------------------------------------
# D. Round 2 Supervisor Regression Tests
# ---------------------------------------------------------------------------


def test_build_framesense_snapshot_strips_varroa_pest_flags_in_mode_a() -> None:
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    issues = [
        {"label": "Varroa Mite"},
        {"label": "varroa_detected"},
        {"label": "chalkbrood"},
        {"label": "wax_moth_gallery"},
    ]

    snap_std = build_framesense_snapshot(
        {"total_bees": 10},
        inspected_at_utc=now,
        pipeline_mode="mode_a",
        issues=issues,
        varroa_per_100_bees=6.5,
    )
    assert snap_std.capture_mode == "STANDARD"
    assert snap_std.varroa_per_100_bees is None
    assert snap_std.pest_flags == ["chalkbrood", "wax_moth_gallery"]

    snap_hd = build_framesense_snapshot(
        {"total_bees": 10},
        inspected_at_utc=now,
        pipeline_mode="mode_b",
        issues=issues,
        varroa_per_100_bees=6.5,
    )
    assert snap_hd.capture_mode == "HD_DIAGNOSTIC"
    assert snap_hd.varroa_per_100_bees == 6.5
    assert snap_hd.pest_flags == [
        "chalkbrood",
        "varroa_detected",
        "varroa_mite",
        "wax_moth_gallery",
    ]


def test_build_framesense_caption_handles_nan_inf_and_bad_strings() -> None:
    bad_result = {
        "total_cells_detected": float("nan"),
        "total_bees": float("inf"),
        "queen_cell_count": "bad",
        "brood_area_pct": float("nan"),
    }
    cap_en = _build_framesense_caption(
        bad_result,
        issues_count=2,
        lang="en",
        degraded_resolution=False,
    )
    assert "0 cells" in cap_en
    assert "0 bees" in cap_en
    assert "2 issues" in cap_en
    assert "Brood" not in cap_en

    bad_result_sw = {
        "total_cells_detected": "oops",
        "total_bees": -5,
        "queen_cell_count": float("-inf"),
        "brood_area_pct": "not_a_num",
    }
    cap_sw = _build_framesense_caption(
        bad_result_sw,
        issues_count=1,
        lang="sw",
        degraded_resolution=True,
    )
    assert "Seli 0" in cap_sw
    assert "Nyuki 0" in cap_sw
    assert "Kizazi" not in cap_sw
    assert "<1,600 px" in cap_sw


def test_framesense_render_handles_bad_counts_params_all_nan_and_empty_shape() -> None:
    import warnings

    raw = _make_synthetic_comb(128, 160)
    bad_result = {
        "total_cells_detected": float("nan"),
        "total_bees": float("inf"),
        "cells": [],
        "bee_boxes": [],
        "queen_cells": [],
    }
    jpeg_bytes = render_framesense_overlay(
        raw,
        bad_result,
        max_dim=float("nan"),  # type: ignore[arg-type]
        quality=float("nan"),  # type: ignore[arg-type]
    )
    with Image.open(io.BytesIO(jpeg_bytes)) as img:
        assert img.format == "JPEG"
        assert img.mode == "RGB"

    all_nan = np.full((64, 64, 3), np.nan, dtype=np.float32)
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        nan_jpeg = render_framesense_overlay(all_nan, bad_result)
    runtime_warnings = [w for w in caught if issubclass(w.category, RuntimeWarning)]
    assert runtime_warnings == [], f"Unexpected RuntimeWarnings: {runtime_warnings}"
    with Image.open(io.BytesIO(nan_jpeg)) as img:
        assert img.format == "JPEG"
        assert img.mode == "RGB"

    empty_frame = np.zeros((0, 64, 3), dtype=np.uint8)
    with pytest.raises(ValueError, match="positive"):
        render_framesense_overlay(empty_frame, bad_result)


@pytest.mark.asyncio
async def test_process_image_event_render_upload_fallback_and_fail_closed_mode_a() -> None:
    now = datetime(2026, 12, 19, 9, 0, 0, tzinfo=timezone.utc)
    raw_bytes = _encode_jpeg_bytes(_make_synthetic_comb(600, 800))
    captured: Dict[str, Any] = {"downloads": [], "uploads": [], "messages": []}

    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254777000111",
        farmer_id="farmer-fb-1",
        preferred_language="en",
        verified=True,
        last_inbound_at=now,
    )
    await repo.claim_wamid(wamid="wamid.fb.render", wa_id="254777000111", message_type="image")
    await repo.claim_wamid(wamid="wamid.fb.upload", wa_id="254777000111", message_type="image")

    async_http = _make_mock_wa_http(raw_bytes, captured)
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_fb",
            phone_number_id="555111222",
            http_client=async_http,
        )

        # Gate omits pipeline_mode and degraded_resolution -> MUST fail closed to mode_a
        def bare_gate(_rgb: np.ndarray) -> Dict[str, Any]:
            return {}

        def broken_renderer(*_args: Any, **_kwargs: Any) -> bytes:
            raise RuntimeError("render_boom")

        worker_render_err = InboundWorker(
            repo=repo,
            client=client,
            optical_gate=bare_gate,
            comb_analyzer=lambda _rgb: _make_swarm_framesense_result(),
            overlay_renderer=broken_renderer,
        )
        res_render = await worker_render_err.process_event(
            _make_image_event(wamid="wamid.fb.render", wa_id="254777000111", media_id="media_fb_1"),
            now_utc=now,
        )
        assert res_render["status"] == "fallback_text"
        assert res_render["reason"] == "render_failed"
        assert res_render["pipeline_mode"] == "mode_a"
        assert res_render["degraded_resolution"] is True
        assert repo._mem_dedup["wamid.fb.render"]["status"] == "processed"

        # Upload returns empty media_id -> graceful fallback_text
        async def empty_upload(_data: bytes, **_kw: Any) -> str:
            return ""

        client_empty_up = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_fb",
            phone_number_id="555111222",
            http_client=async_http,
        )
        client_empty_up.upload_media = empty_upload  # type: ignore[method-assign]

        worker_upload_err = InboundWorker(
            repo=repo,
            client=client_empty_up,
            optical_gate=bare_gate,
            comb_analyzer=lambda _rgb: _make_swarm_framesense_result(),
        )
        res_upload = await worker_upload_err.process_event(
            _make_image_event(wamid="wamid.fb.upload", wa_id="254777000111", media_id="media_fb_2"),
            now_utc=now,
        )
        assert res_upload["status"] == "fallback_text"
        assert res_upload["reason"] == "upload_failed"
        assert res_upload["pipeline_mode"] == "mode_a"
        assert repo._mem_dedup["wamid.fb.upload"]["status"] == "processed"
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_handle_event_gates_unverified_and_rejects_oversized_raw_bytes() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id="254788000222",
        farmer_id="farmer-ok-1",
        verified=True,
    )
    await repo.upsert_session(
        wa_id="254788000333",
        farmer_id="farmer-unv-1",
        verified=False,
    )

    downloads: List[str] = []
    texts: List[str] = []
    images: List[str] = []

    class _SpyClient:
        async def download_media(self, media_id: str, *, max_bytes: int = DEFAULT_MAX_IMAGE_BYTES):
            downloads.append(media_id)
            return None, None, "should_not_be_called"

        async def send_text(self, to_wa_id: str, body: str):
            texts.append(body)
            return {"ok": True}

        async def send_image(self, **_kw: Any):
            images.append("img")
            return {"ok": True}

    worker = InboundWorker(repo=repo, client=_SpyClient())

    # 1. Unverified sender rejected with zero downloads and zero outbound messages
    out_unv = await worker.handle_event(
        "whatsapp.inbound.image",
        {"wa_id": "+254 788-000-333", "media_id": "media_secret"},
    )
    assert out_unv["status"] == "unverified_sender"
    assert downloads == []
    assert texts == []
    assert images == []

    # 2. Unknown sender rejected with zero downloads and zero outbound messages
    out_unknown = await worker.handle_event(
        "whatsapp.inbound.image",
        {"wa_id": "254799999999", "media_id": "media_unknown"},
    )
    assert out_unknown["status"] == "unverified_sender"
    assert downloads == []
    assert texts == []
    assert images == []

    # 3. Verified sender with oversized raw image_bytes rejected BEFORE decoding
    out_big = await worker.handle_event(
        "whatsapp.inbound.image",
        {
            "wa_id": "254788000222",
            "image_bytes": b"\xff\xd8" + b"0" * DEFAULT_MAX_IMAGE_BYTES,
        },
    )
    assert out_big["status"] == "fallback_text"
    assert out_big["reason"] == "image_too_large"
    assert downloads == []
    assert texts == []
    assert images == []
