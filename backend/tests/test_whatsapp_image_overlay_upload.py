"""
Unit tests for WhatsApp Cloud API image media upload, send_image, and
FrameSense overlay delivery in `api/_whatsapp_ceba.py`.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List

import httpx
import pytest

from api import _whatsapp_ceba
from app.services.whatsapp_client import (
    MAX_IMAGE_CAPTION_CHARS,
    MAX_IMAGE_UPLOAD_BYTES,
    WhatsAppClient,
)


@pytest.mark.asyncio
async def test_whatsapp_client_upload_media_validation_and_mock_http() -> None:
    captured: List[Dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(
            {
                "method": request.method,
                "url": str(request.url),
                "auth": request.headers.get("Authorization"),
                "content_type": request.headers.get("Content-Type", ""),
            }
        )
        return httpx.Response(200, json={"id": "media_id_12345"})

    async_http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_img_test",
            phone_number_id="555000111",
            http_client=async_http,
        )

        # Valid JPEG upload
        media_id = await client.upload_media(
            b"\xff\xd8\xff\xe0test-jpeg",
            mime_type="image/jpeg",
            filename="overlay.jpg",
        )
        assert media_id == "media_id_12345"
        assert len(captured) == 1
        assert captured[0]["method"] == "POST"
        assert captured[0]["url"] == "https://graph.facebook.com/v27.0/555000111/media"
        assert captured[0]["auth"] == "Bearer tok_img_test"
        assert "multipart/form-data" in captured[0]["content_type"]

        # Valid PNG upload
        png_id = await client.upload_media(b"\x89PNGtest", mime_type="image/png")
        assert png_id == "media_id_12345"

        # Invalid MIME rejected
        for bad_mime in ("image/gif", "image/webp", "application/pdf", "text/plain", ""):
            with pytest.raises(ValueError):
                await client.upload_media(b"abc", mime_type=bad_mime)

        # Oversized (> 5 MB) rejected
        with pytest.raises(ValueError):
            await client.upload_media(b"x" * (MAX_IMAGE_UPLOAD_BYTES + 1), mime_type="image/jpeg")

        # Empty bytes rejected
        with pytest.raises(ValueError):
            await client.upload_media(b"", mime_type="image/jpeg")
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_whatsapp_client_upload_media_error_and_missing_id() -> None:
    async_err = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _req: httpx.Response(500, json={"error": "boom"}))
    )
    async_empty = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _req: httpx.Response(200, json={}))
    )
    try:
        err_client = WhatsAppClient(
            access_token="tok", phone_number_id="123456", http_client=async_err
        )
        with pytest.raises(RuntimeError, match="HTTP 500"):
            await err_client.upload_media(b"jpeg-bytes", mime_type="image/jpeg")

        empty_client = WhatsAppClient(
            access_token="tok", phone_number_id="123456", http_client=async_empty
        )
        with pytest.raises(RuntimeError, match="did not return an id"):
            await empty_client.upload_media(b"jpeg-bytes", mime_type="image/jpeg")
    finally:
        await async_err.aclose()
        await async_empty.aclose()


@pytest.mark.asyncio
async def test_whatsapp_client_send_image_validation_and_caption_cap() -> None:
    captured: List[Dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(
            {
                "url": str(request.url),
                "json": json.loads(request.content.decode("utf-8")),
            }
        )
        return httpx.Response(
            200, json={"messaging_product": "whatsapp", "messages": [{"id": "wamid.img.1"}]}
        )

    async_http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="tok_img_test",
            phone_number_id="555000111",
            http_client=async_http,
        )

        # Exactly one of media_id or link required
        with pytest.raises(ValueError):
            await client.send_image("+254712345678")
        with pytest.raises(ValueError):
            await client.send_image(
                "+254712345678", media_id="m1", link="https://example.com/a.jpg"
            )

        long_caption = "C" * (MAX_IMAGE_CAPTION_CHARS + 250)
        res_id = await client.send_image(
            "+254 712-345-678", media_id="media_999", caption=long_caption
        )
        assert res_id["ok"] is True
        assert res_id["sent"] is True
        assert res_id["message_id"] == "wamid.img.1"
        assert captured[-1]["url"] == "https://graph.facebook.com/v27.0/555000111/messages"
        assert captured[-1]["json"] == {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": "254712345678",
            "type": "image",
            "image": {
                "id": "media_999",
                "caption": "C" * MAX_IMAGE_CAPTION_CHARS,
            },
        }

        # Link variant without caption
        res_link = await client.send_image(
            "+254712345678", link="https://cdn.example.com/overlay.jpg"
        )
        assert res_link["ok"] is True
        assert captured[-1]["json"] == {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": "254712345678",
            "type": "image",
            "image": {"link": "https://cdn.example.com/overlay.jpg"},
        }
    finally:
        await async_http.aclose()


@pytest.mark.asyncio
async def test_ceba_send_whatsapp_image_dry_run_and_validations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("WHATSAPP_ACCESS_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_PHONE_NUMBER_ID", raising=False)
    monkeypatch.delenv("TWILIO_ACCOUNT_SID", raising=False)
    monkeypatch.delenv("TWILIO_AUTH_TOKEN", raising=False)
    monkeypatch.delenv("TWILIO_WHATSAPP_FROM", raising=False)

    # Dry-run with caption truncation
    res = await _whatsapp_ceba.send_whatsapp_image(
        "+254712345678",
        image_bytes=b"\xff\xd8\xff\xe0overlay",
        mime_type="image/jpeg",
        caption="X" * 1200,
    )
    assert res["ok"] is True
    assert res["sent"] is False
    assert res["dry_run"] is True
    assert res["provider"] == "dry_run"
    assert res["type"] == "image"
    assert res["byte_length"] == len(b"\xff\xd8\xff\xe0overlay")
    assert len(res["caption"]) == 1024

    # Missing both bytes and URL
    res_missing = await _whatsapp_ceba.send_whatsapp_image("+254712345678")
    assert res_missing["ok"] is False

    # Oversized (> 5 MB)
    res_big = await _whatsapp_ceba.send_whatsapp_image(
        "+254712345678",
        image_bytes=b"a" * (5 * 1024 * 1024 + 1),
        mime_type="image/jpeg",
    )
    assert res_big["ok"] is False
    assert "5 MB" in res_big["error"]

    # Unsupported MIME
    res_mime = await _whatsapp_ceba.send_whatsapp_image(
        "+254712345678",
        image_bytes=b"abc",
        mime_type="image/gif",
    )
    assert res_mime["ok"] is False
    assert "Unsupported image MIME" in res_mime["error"]


@pytest.mark.asyncio
async def test_ceba_send_whatsapp_image_meta_upload_and_twilio_guard(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Meta upload + send flow
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "meta_tok_test")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "11223344")
    monkeypatch.setenv("META_GRAPH_API_VERSION", "v27.0")
    monkeypatch.delenv("TWILIO_ACCOUNT_SID", raising=False)
    monkeypatch.delenv("TWILIO_AUTH_TOKEN", raising=False)
    monkeypatch.delenv("TWILIO_WHATSAPP_FROM", raising=False)

    calls: List[Dict[str, Any]] = []

    def meta_handler(request: httpx.Request) -> httpx.Response:
        calls.append({"url": str(request.url), "method": request.method, "content": request.content})
        if request.url.path.endswith("/media"):
            return httpx.Response(200, json={"id": "meta_media_777"})
        return httpx.Response(200, json={"messages": [{"id": "wamid.ceba.img.1"}]})

    async_http = httpx.AsyncClient(transport=httpx.MockTransport(meta_handler))
    try:
        res = await _whatsapp_ceba.send_whatsapp_image(
            "+254712345678",
            image_bytes=b"\xff\xd8\xff\xe0frame",
            mime_type="image/jpeg",
            caption="FrameSense: 42 bees | Brood 65%",
            client=async_http,
        )
        assert res["ok"] is True
        assert res["sent"] is True
        assert res["provider"] == "meta_cloud"
        assert res["media_id"] == "meta_media_777"
        assert res["provider_message_id"] == "wamid.ceba.img.1"
        assert len(calls) == 2
        assert calls[0]["url"].endswith("/11223344/media")
        assert calls[1]["url"].endswith("/11223344/messages")
        sent_body = json.loads(calls[1]["content"].decode("utf-8"))
        assert sent_body["type"] == "image"
        assert sent_body["image"] == {
            "id": "meta_media_777",
            "caption": "FrameSense: 42 bees | Brood 65%",
        }
    finally:
        await async_http.aclose()

    # Twilio guard when only image_bytes provided (no public URL)
    monkeypatch.delenv("WHATSAPP_ACCESS_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_PHONE_NUMBER_ID", raising=False)
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC123")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "twtok")
    monkeypatch.setenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")

    res_tw = await _whatsapp_ceba.send_whatsapp_image(
        "+254712345678",
        image_bytes=b"\xff\xd8\xff\xe0frame",
        mime_type="image/jpeg",
    )
    assert res_tw["ok"] is False
    assert res_tw["provider"] == "twilio"
    assert "image_url" in res_tw["error"]
