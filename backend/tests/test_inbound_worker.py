"""
Unit tests for `app.services.inbound_worker.InboundWorker` (Track 2).
"""

from __future__ import annotations

import io
from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image
import pytest

from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.inbound_worker import InboundWorker


async def _make_verified_repo(
    wa_id: str = "254712345678", *, farmer_id: str = "frm_test_01", lang: str = "en"
) -> WhatsAppV27Repository:
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(
        wa_id=wa_id,
        farmer_id=farmer_id,
        preferred_language=lang,
        verified=True,
    )
    return repo


def _make_jpeg_bytes(width: int, height: int) -> bytes:
    """Create a synthetic warm-wax comb JPEG image at the requested size."""
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((np.sin(xx * 0.25) * np.sin(yy * 0.25)) > 0).astype(np.float32)
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = (120 + 70 * pattern).astype(np.uint8)
    rgb[:, :, 1] = (88 + 50 * pattern).astype(np.uint8)
    rgb[:, :, 2] = (32 + 20 * pattern).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _fake_analysis_result() -> SimpleNamespace:
    return SimpleNamespace(
        total_cells_detected=120,
        total_bees=34,
        queen_cell_count=1,
        brood_area_pct=62.5,
        cells=[],
        bee_boxes=[],
        queen_cells=[],
    )


class _FakeWhatsAppClient:
    def __init__(
        self,
        *,
        media_bytes: Optional[bytes] = None,
        upload_error: Optional[Exception] = None,
        uploaded_media_id: str = "uploaded_media_001",
    ) -> None:
        self.media_bytes = media_bytes
        self.upload_error = upload_error
        self.uploaded_media_id = uploaded_media_id
        self.downloaded_ids: List[str] = []
        self.uploads: List[Tuple[bytes, str]] = []
        self.sent_images: List[Dict[str, Any]] = []
        self.sent_texts: List[Dict[str, Any]] = []

    async def download_media(
        self, media_id: str, *, max_bytes: Optional[int] = None
    ) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
        self.downloaded_ids.append(media_id)
        if self.media_bytes is None:
            return None, None, "not_found"
        if max_bytes is not None and len(self.media_bytes) > max_bytes:
            return None, None, "too_large"
        return self.media_bytes, "image/jpeg", None

    async def upload_media(
        self, image_bytes: bytes, mime_type: str = "image/jpeg"
    ) -> str:
        if self.upload_error is not None:
            raise self.upload_error
        self.uploads.append((image_bytes, mime_type))
        return self.uploaded_media_id

    async def send_image(
        self,
        to_wa_id: str,
        *,
        media_id: Optional[str] = None,
        caption: Optional[str] = None,
    ) -> Dict[str, Any]:
        entry = {"to_wa_id": to_wa_id, "media_id": media_id, "caption": caption}
        self.sent_images.append(entry)
        return {"ok": True, "sent": True, "message_id": "wamid.img.test"}

    async def send_text(self, to_wa_id: str, body: str) -> Dict[str, Any]:
        entry = {"to_wa_id": to_wa_id, "body": body}
        self.sent_texts.append(entry)
        return {"ok": True, "sent": True, "message_id": "wamid.txt.test"}


@pytest.mark.asyncio
async def test_hd_image_downloads_renders_uploads_and_sends_without_low_res_warning() -> None:
    hd_bytes = _make_jpeg_bytes(1600, 1200)
    client = _FakeWhatsAppClient(media_bytes=hd_bytes, uploaded_media_id="hd_ovl_1")
    render_calls: List[Dict[str, Any]] = []

    def fake_renderer(rgb: Any, result: Any, **kwargs: Any) -> bytes:
        render_calls.append({"shape": rgb.shape, **kwargs})
        return b"\xff\xd8\xff\xe0overlay-hd"

    repo = await _make_verified_repo()
    worker = InboundWorker(
        repo=repo,
        client=client,
        analyzer=lambda _rgb: _fake_analysis_result(),
        renderer=fake_renderer,
    )

    out = await worker.handle_event(
        "whatsapp.inbound.image",
        {
            "wa_id": "254712345678",
            "media_id": "meta_img_hd",
            "caption": "Check this frame",
            "lang": "en",
        },
    )

    assert out["status"] == "sent_image"
    assert out["resolution_mode"] == "hd"
    assert out["degraded_resolution"] is False
    assert out["varroa_egg_confidence"] == "normal"

    assert client.downloaded_ids == ["meta_img_hd"]
    assert len(render_calls) == 1
    assert render_calls[0]["pipeline_mode"] == "mode_b"
    assert client.uploads == [(b"\xff\xd8\xff\xe0overlay-hd", "image/jpeg")]
    assert len(client.sent_images) == 1
    assert client.sent_images[0]["to_wa_id"] == "254712345678"
    assert client.sent_images[0]["media_id"] == "hd_ovl_1"
    caption = client.sent_images[0]["caption"]
    assert "120 cells" in caption
    assert "34 bees" in caption
    assert "30 cm" not in caption
    assert "<1,600 px" not in caption
    assert client.sent_texts == []


@pytest.mark.asyncio
async def test_standard_image_sends_overlay_with_hd_closeup_advisory() -> None:
    std_bytes = _make_jpeg_bytes(1280, 960)
    client = _FakeWhatsAppClient(media_bytes=std_bytes, uploaded_media_id="std_ovl_1")
    render_calls: List[Dict[str, Any]] = []

    def fake_renderer(rgb: Any, result: Any, **kwargs: Any) -> bytes:
        render_calls.append({"shape": rgb.shape, **kwargs})
        return b"\xff\xd8\xff\xe0overlay-std"

    repo = await _make_verified_repo()
    worker = InboundWorker(
        repo=repo,
        client=client,
        analyzer=lambda _rgb: _fake_analysis_result(),
        renderer=fake_renderer,
    )

    out = await worker.handle_event(
        "whatsapp.inbound.image",
        {
            "wa_id": "254712345678",
            "media_id": "meta_img_std",
            "lang": "en",
        },
    )

    assert out["status"] == "sent_image"
    assert out["resolution_mode"] == "standard"
    assert out["degraded_resolution"] is True
    assert out["varroa_egg_confidence"] == "low"

    assert len(render_calls) == 1
    assert render_calls[0]["pipeline_mode"] == "mode_a"
    assert len(client.uploads) == 1
    assert len(client.sent_images) == 1
    caption = client.sent_images[0]["caption"]
    assert "~30 cm" in caption
    assert "Varroa" in caption
    assert len(caption) <= 1024
    assert client.sent_texts == []


@pytest.mark.asyncio
async def test_render_failure_falls_back_cleanly_to_send_text() -> None:
    std_bytes = _make_jpeg_bytes(1024, 768)
    client = _FakeWhatsAppClient(media_bytes=std_bytes)

    def broken_renderer(_rgb: Any, _result: Any, **_kwargs: Any) -> bytes:
        raise RuntimeError("pillow_boom")

    repo = await _make_verified_repo()
    worker = InboundWorker(
        repo=repo,
        client=client,
        analyzer=lambda _rgb: _fake_analysis_result(),
        renderer=broken_renderer,
    )

    out = await worker.handle_event(
        "whatsapp.inbound.image",
        {"wa_id": "254712345678", "media_id": "meta_img_err", "lang": "en"},
    )

    assert out["status"] == "fallback_text"
    assert out["reason"] == "render_failed"
    assert client.uploads == []
    assert client.sent_images == []
    assert len(client.sent_texts) == 1
    assert client.sent_texts[0]["to_wa_id"] == "254712345678"
    assert "120 cells" in client.sent_texts[0]["body"]


@pytest.mark.asyncio
async def test_upload_failure_falls_back_cleanly_to_send_text() -> None:
    hd_bytes = _make_jpeg_bytes(1600, 1200)
    client = _FakeWhatsAppClient(
        media_bytes=hd_bytes,
        upload_error=RuntimeError("meta_upload_500"),
    )

    repo = await _make_verified_repo(lang="sw")
    worker = InboundWorker(
        repo=repo,
        client=client,
        analyzer=lambda _rgb: _fake_analysis_result(),
        renderer=lambda _rgb, _res, **_kw: b"\xff\xd8\xff\xe0overlay",
    )

    out = await worker.handle_event(
        "whatsapp.inbound.image",
        {"wa_id": "254712345678", "media_id": "meta_img_up_err", "lang": "sw"},
    )

    assert out["status"] == "fallback_text"
    assert out["reason"] == "upload_failed"
    assert client.sent_images == []
    assert len(client.sent_texts) == 1
    assert "FrameSense" in client.sent_texts[0]["body"]
    assert "Seli 120" in client.sent_texts[0]["body"]


@pytest.mark.asyncio
async def test_unsupported_routing_key_returns_ignored_unsupported() -> None:
    client = _FakeWhatsAppClient()
    worker = InboundWorker(client=client)

    out_text = await worker.handle_event(
        "whatsapp.inbound.text", {"wa_id": "254712345678", "text": "Hello"}
    )
    out_audio = await worker.handle_event(
        "whatsapp.inbound.audio", {"wa_id": "254712345678", "media_id": "aud_1"}
    )

    assert out_text == {
        "status": "ignored_unsupported",
        "routing_key": "whatsapp.inbound.text",
    }
    assert out_audio == {
        "status": "ignored_unsupported",
        "routing_key": "whatsapp.inbound.audio",
    }
    assert client.downloaded_ids == []
    assert client.uploads == []
    assert client.sent_images == []
    assert client.sent_texts == []
