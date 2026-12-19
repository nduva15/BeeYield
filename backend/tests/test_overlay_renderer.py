"""Tests for the 3-layer FrameSense overlay renderer and FrameSense v2 client."""

from __future__ import annotations

import io
import math

import httpx
import pytest
from PIL import Image

from app.multimodal import FrameSenseClient, FrameSenseV2Result
from app.vision import (
    CELL_PALETTE,
    MAX_WHATSAPP_BYTES,
    MAX_WHATSAPP_EDGE,
    BoxDetection,
    OverlayPayload,
    PointDetection,
    render_framesense_overlay,
)


def _make_sample_comb_jpeg(width: int, height: int) -> bytes:
    img = Image.new("RGB", (width, height), (186, 136, 48))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def test_render_three_layer_overlay_meets_meta_whatsapp_limits() -> None:
    """A 3024x1984 photo renders to a 2048px-wide RGB JPEG <= 4.5 MB with legend strip."""
    raw_bytes = _make_sample_comb_jpeg(3024, 1984)
    scaled_height = int(round(1984 * (MAX_WHATSAPP_EDGE / 3024.0)))

    cells = [
        PointDetection(x=0.15 + i * 0.08, y=0.35, label=label, confidence=0.92)
        for i, label in enumerate(CELL_PALETTE.keys())
    ]
    bees = [
        PointDetection(x=0.25, y=0.60, label="worker", confidence=0.95),
        PointDetection(x=0.55, y=0.62, label="drone", confidence=0.88),
    ]
    issues = [
        BoxDetection(x1=0.40, y1=0.45, x2=0.52, y2=0.58, label="varroa_mite", severity="critical", confidence=0.91),
        BoxDetection(x1=0.68, y1=0.42, x2=0.79, y2=0.60, label="queen_cell", severity="warning", confidence=0.84),
    ]
    payload = OverlayPayload(
        cells=cells,
        bees=bees,
        issues=issues,
        title="FrameSense v2",
        readable_pct=87.5,
        resolution_mode="hd",
    )

    jpeg_bytes = render_framesense_overlay(raw_bytes, payload)

    assert isinstance(jpeg_bytes, bytes)
    assert 0 < len(jpeg_bytes) <= MAX_WHATSAPP_BYTES

    with Image.open(io.BytesIO(jpeg_bytes)) as rendered:
        assert rendered.format == "JPEG"
        assert rendered.mode == "RGB"
        out_w, out_h = rendered.size
        assert out_w == MAX_WHATSAPP_EDGE
        assert out_h > scaled_height
        assert math.isfinite(out_h)


@pytest.mark.asyncio
async def test_framesense_client_lazy_env_and_rejected_gate(monkeypatch: pytest.MonkeyPatch) -> None:
    """FrameSenseClient imports/inits without FRAMESENSE_SERVICE_URL and handles rejected gates."""
    monkeypatch.delenv("FRAMESENSE_SERVICE_URL", raising=False)

    unconfigured = FrameSenseClient()
    with pytest.raises(RuntimeError, match="FRAMESENSE_SERVICE_URL"):
        await unconfigured.analyze_comb_photo(b"fake-image")

    def _handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v2/framesense/analyze"
        return httpx.Response(
            200,
            json={
                "ok": False,
                "gate_passed": False,
                "resolution_mode": "standard",
                "readable_pct": 22.0,
                "advisory": "Retake closer (~30 cm) in steady light.",
            },
        )

    transport = httpx.MockTransport(_handler)
    async with httpx.AsyncClient(transport=transport) as http_client:
        client = FrameSenseClient(base_url="https://framesense.test", client=http_client)
        result = await client.analyze_comb_photo(b"blurry-image")

    assert isinstance(result, FrameSenseV2Result)
    assert result.ok is False
    assert result.gate_passed is False
    assert result.resolution_mode == "standard"
    assert result.readable_pct == 22.0
    assert result.advisory == "Retake closer (~30 cm) in steady light."
