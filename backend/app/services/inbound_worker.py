"""
Inbound RabbitMQ Worker (`ceba.events` -> `whatsapp.inbound.*`)
===============================================================
Consumes inbound WhatsApp events from the `ceba.events` topic exchange
(routing keys `whatsapp.inbound.*`) and runs the Track 2 image analysis
pipeline:
  1. Download inbound image media (unless `image_bytes` is already attached).
  2. Decode RGB image via Pillow (lazy import) and run `OpticalQualityGate`
     to detect `resolution_mode` (`"hd"` vs `"standard"` for <1,600 px long
     edge), `degraded_resolution`, `varroa_egg_confidence`, and
     `resolution_advisory`.
  3. Run FrameSense analysis (injectable `analyzer`, defaulting to
     `ml.beehealth_ai.beehealth.framesense.analyze_frame_sense`).
  4. Render 3-layer annotated JPEG overlay (injectable `renderer`, defaulting
     to `ml.beehealth_ai.beehealth.framesense_render.render_framesense_overlay`).
  5. Build a concise EN/SW caption (<= 1,024 chars) summarizing cells, bees,
     and issues; append the HD close-up (~30 cm) advisory when
     `degraded_resolution` is True.
  6. Upload rendered JPEG via `client.upload_media(..., mime_type="image/jpeg")`
     and send via `client.send_image(to_wa_id=..., media_id=..., caption=...)`.
  7. Fall back cleanly to `client.send_text(to_wa_id=..., body=...)` on any
     render or upload failure so the farmer always receives a reply.

Design invariants:
- `aio_pika` is imported lazily only when connecting to a live broker, matching
  `backend/app/services/rabbitmq_publisher.py`.
- `PIL` and `numpy` are imported lazily inside image handling paths.
- `handle_event(routing_key, payload)` is directly callable for unit tests.
"""

from __future__ import annotations

import asyncio
import inspect
import io
import json
import logging
import os
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from app.core.config import settings
from app.services.whatsapp_client import MAX_IMAGE_CAPTION_CHARS, WhatsAppClient

logger = logging.getLogger("beeyield.inbound_worker")

DEFAULT_EXCHANGE_NAME = "ceba.events"
DEFAULT_EXCHANGE_TYPE = "topic"
DEFAULT_QUEUE_NAME = "ceba.whatsapp.inbound"
DEFAULT_BINDING_KEY = "whatsapp.inbound.*"


def _import_aio_pika() -> Any:
    import aio_pika  # type: ignore[import-not-found]

    return aio_pika


def _extract_lang(payload: Dict[str, Any]) -> str:
    raw = (
        payload.get("lang")
        or payload.get("language")
        or payload.get("language_code")
        or "en"
    )
    code = str(raw).strip().lower()
    if code.startswith("sw"):
        return "sw"
    return "en"


def _extract_field(obj: Any, *names: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        for name in names:
            if name in obj and obj[name] is not None:
                return obj[name]
        return default
    for name in names:
        val = getattr(obj, name, None)
        if val is not None:
            return val
    return default


def _extract_issues(payload: Dict[str, Any], result: Any) -> List[Dict[str, Any]]:
    raw_issues = payload.get("issues")
    if raw_issues is None:
        raw_issues = _extract_field(result, "issues", default=())
    if not raw_issues:
        return []
    out: List[Dict[str, Any]] = []
    for item in raw_issues:
        if isinstance(item, dict):
            out.append(item)
    return out


def _default_optical_gate_evaluate(rgb: Any) -> Any:
    from ml.beehealth_ai.beehealth.optical_gate import OpticalQualityGate

    return OpticalQualityGate().evaluate(rgb)


def _default_analyze_frame_sense(rgb: Any) -> Any:
    from ml.beehealth_ai.beehealth.framesense import analyze_frame_sense

    return analyze_frame_sense(rgb)


def _default_render_overlay(
    rgb: Any,
    result: Any,
    *,
    issues: Sequence[Dict[str, Any]] = (),
    pipeline_mode: Optional[str] = None,
) -> bytes:
    from ml.beehealth_ai.beehealth.framesense_render import render_framesense_overlay

    return render_framesense_overlay(
        rgb,
        result,
        issues=issues,
        pipeline_mode=pipeline_mode,
    )


def _build_framesense_caption(
    result: Any,
    *,
    issues_count: int,
    lang: str,
    degraded_resolution: bool,
    resolution_advisory: Optional[str] = None,
) -> str:
    cells = int(_extract_field(result, "total_cells_detected", default=0) or 0)
    bees = int(_extract_field(result, "total_bees", default=0) or 0)
    queen_cells = int(_extract_field(result, "queen_cell_count", default=0) or 0)
    total_issues = max(0, int(issues_count) + queen_cells)

    if lang == "sw":
        base = (
            f"FrameSense: Seli {cells:,} | Nyuki {bees:,} | "
            f"Changamoto {total_issues}."
        )
        brood_pct = _extract_field(result, "brood_area_pct", default=None)
        if brood_pct is not None:
            base = f"{base} Kizazi {float(brood_pct):.0f}%."
        if degraded_resolution:
            advisory = (
                " Picha ni ya ubora wa kawaida (<1,600 px). "
                "Tuma picha ya HD ya karibu (~30 cm) kwa ukaguzi wa Varroa au mayai."
            )
            base = f"{base}{advisory}"
    else:
        base = (
            f"FrameSense: {cells:,} cells | {bees:,} bees | "
            f"{total_issues} issues."
        )
        brood_pct = _extract_field(result, "brood_area_pct", default=None)
        if brood_pct is not None:
            base = f"{base} Brood {float(brood_pct):.0f}%."
        if degraded_resolution:
            advisory = (
                resolution_advisory
                or "Standard-resolution photo (<1,600 px long edge). "
                "Send an HD close-up (~30 cm) for reliable Varroa mite or egg checks."
            )
            base = f"{base} {advisory}"

    return base.strip()[:MAX_IMAGE_CAPTION_CHARS]


def _build_text_fallback(
    result: Any,
    *,
    issues_count: int,
    lang: str,
    degraded_resolution: bool,
    resolution_advisory: Optional[str] = None,
    reason: str = "overlay_unavailable",
) -> str:
    summary = _build_framesense_caption(
        result,
        issues_count=issues_count,
        lang=lang,
        degraded_resolution=degraded_resolution,
        resolution_advisory=resolution_advisory,
    )
    if lang == "sw":
        note = " (Picha ya alama haikuweza kupakiwa; huu ni muhtasari wa maandishi.)"
    else:
        note = (
            f" (Annotated overlay unavailable: {reason}; sending text summary.)"
        )
    return f"{summary}{note}".strip()[:MAX_IMAGE_CAPTION_CHARS]


async def _maybe_await(value: Any) -> Any:
    if inspect.isawaitable(value):
        return await value
    return value


class InboundWorker:
    """Async RabbitMQ consumer for `whatsapp.inbound.*` events on `ceba.events`."""

    EXCHANGE_NAME = DEFAULT_EXCHANGE_NAME
    EXCHANGE_TYPE = DEFAULT_EXCHANGE_TYPE
    QUEUE_NAME = DEFAULT_QUEUE_NAME
    BINDING_KEY = DEFAULT_BINDING_KEY

    def __init__(
        self,
        *,
        client: Optional[WhatsAppClient] = None,
        rabbitmq_url: Optional[str] = None,
        exchange_name: str = DEFAULT_EXCHANGE_NAME,
        queue_name: str = DEFAULT_QUEUE_NAME,
        binding_key: str = DEFAULT_BINDING_KEY,
        optical_gate: Optional[Callable[[Any], Any]] = None,
        analyzer: Optional[Callable[[Any], Any]] = None,
        renderer: Optional[Callable[..., bytes]] = None,
    ) -> None:
        self.client: Any = client if client is not None else WhatsAppClient()
        env_url = settings.RABBITMQ_URL or os.getenv("RABBITMQ_URL")
        self.rabbitmq_url: Optional[str] = (
            rabbitmq_url if rabbitmq_url is not None else env_url
        )
        self.exchange_name = exchange_name
        self.queue_name = queue_name
        self.binding_key = binding_key
        self._optical_gate = optical_gate
        self._analyzer = analyzer
        self._renderer = renderer

        self._connection: Any = None
        self._channel: Any = None
        self._queue: Any = None
        self._running = False

    async def _fetch_image_bytes(
        self, payload: Dict[str, Any]
    ) -> Tuple[Optional[bytes], Optional[str]]:
        raw_bytes = payload.get("image_bytes")
        if isinstance(raw_bytes, (bytes, bytearray)) and len(raw_bytes) > 0:
            return bytes(raw_bytes), None

        media_id = str(payload.get("media_id") or "").strip()
        if not media_id:
            return None, "missing_media_id"

        dl_res = await self.client.download_media(media_id)
        if isinstance(dl_res, tuple):
            media_bytes = dl_res[0] if len(dl_res) >= 1 else None
            dl_err = dl_res[2] if len(dl_res) >= 3 else None
            if not media_bytes:
                return None, str(dl_err or "download_failed")
            return bytes(media_bytes), None
        if isinstance(dl_res, (bytes, bytearray)) and len(dl_res) > 0:
            return bytes(dl_res), None
        return None, "download_failed"

    @staticmethod
    def _decode_rgb(image_bytes: bytes) -> Any:
        import numpy as np
        from PIL import Image, ImageOps

        with Image.open(io.BytesIO(image_bytes)) as img:
            normalized = ImageOps.exif_transpose(img)
            return np.asarray(normalized.convert("RGB"), dtype=np.uint8)

    async def _handle_image_event(
        self, routing_key: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        wa_id = str(payload.get("wa_id") or payload.get("from") or "").strip()
        lang = _extract_lang(payload)
        if not wa_id:
            return {"status": "ignored_missing_wa_id", "routing_key": routing_key}

        image_bytes, dl_err = await self._fetch_image_bytes(payload)
        if not image_bytes:
            fallback_msg = (
                "Hatukuweza kupakua picha yako. Tafadhali itume tena."
                if lang == "sw"
                else "We could not download your photo. Please send it again."
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
            return {
                "status": "fallback_text",
                "reason": dl_err or "download_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
            }

        try:
            rgb = self._decode_rgb(image_bytes)
        except Exception as exc:
            logger.warning("Failed to decode inbound image for %s: %s", wa_id, exc)
            fallback_msg = (
                "Picha haikuweza kusomeka. Tafadhali tuma picha ya JPEG au PNG iliyo wazi."
                if lang == "sw"
                else "Could not read your image. Please send a clear JPEG or PNG photo."
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
            return {
                "status": "fallback_text",
                "reason": "decode_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
            }

        # Step 3: Optical quality gate & HD vs standard resolution detection
        gate_fn = self._optical_gate or _default_optical_gate_evaluate
        gate_report = await _maybe_await(gate_fn(rgb))
        resolution_mode = str(
            _extract_field(gate_report, "resolution_mode", default="hd")
        )
        degraded_resolution = bool(
            _extract_field(gate_report, "degraded_resolution", default=False)
        )
        varroa_egg_confidence = str(
            _extract_field(gate_report, "varroa_egg_confidence", default="normal")
        )
        resolution_advisory = _extract_field(
            gate_report, "resolution_advisory", default=None
        )
        pipeline_mode = _extract_field(
            gate_report,
            "pipeline_mode",
            default="mode_a" if degraded_resolution else "mode_b",
        )

        # Step 4: FrameSense analysis (injectable for tests)
        analyze_fn = self._analyzer or _default_analyze_frame_sense
        try:
            analysis_result = await _maybe_await(analyze_fn(rgb))
        except Exception as exc:
            logger.warning("FrameSense analyzer failed for %s: %s", wa_id, exc)
            fallback_msg = (
                "Uchambuzi wa picha umeshindwa kwa sasa. Tafadhali jaribu tena baadaye."
                if lang == "sw"
                else "Frame analysis failed right now. Please try again in a moment."
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
            return {
                "status": "fallback_text",
                "reason": "analysis_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
            }

        issues = _extract_issues(payload, analysis_result)
        caption = _build_framesense_caption(
            analysis_result,
            issues_count=len(issues),
            lang=lang,
            degraded_resolution=degraded_resolution,
            resolution_advisory=resolution_advisory,
        )

        # Step 5: Render 3-layer overlay
        render_fn = self._renderer or _default_render_overlay
        try:
            overlay_bytes = await _maybe_await(
                render_fn(
                    rgb,
                    analysis_result,
                    issues=issues,
                    pipeline_mode=pipeline_mode,
                )
            )
            if not isinstance(overlay_bytes, (bytes, bytearray)) or not overlay_bytes:
                raise RuntimeError("Renderer returned empty bytes")
            overlay_bytes = bytes(overlay_bytes)
        except Exception as exc:
            logger.warning("Overlay render failed for %s: %s", wa_id, exc)
            fallback_body = _build_text_fallback(
                analysis_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                resolution_advisory=resolution_advisory,
                reason="render_failed",
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            return {
                "status": "fallback_text",
                "reason": "render_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "varroa_egg_confidence": varroa_egg_confidence,
                "caption": caption,
            }

        # Step 6: Upload rendered JPEG and send image
        try:
            uploaded_media_id = await self.client.upload_media(
                overlay_bytes, mime_type="image/jpeg"
            )
            if not uploaded_media_id:
                raise RuntimeError("upload_media returned empty media_id")
            send_res = await self.client.send_image(
                to_wa_id=wa_id,
                media_id=uploaded_media_id,
                caption=caption,
            )
        except Exception as exc:
            logger.warning("Overlay upload/send failed for %s: %s", wa_id, exc)
            fallback_body = _build_text_fallback(
                analysis_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                resolution_advisory=resolution_advisory,
                reason="upload_failed",
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            return {
                "status": "fallback_text",
                "reason": "upload_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "varroa_egg_confidence": varroa_egg_confidence,
                "caption": caption,
            }

        return {
            "status": "sent_image",
            "wa_id": wa_id,
            "routing_key": routing_key,
            "media_id": uploaded_media_id,
            "resolution_mode": resolution_mode,
            "degraded_resolution": degraded_resolution,
            "varroa_egg_confidence": varroa_egg_confidence,
            "resolution_advisory": resolution_advisory,
            "caption": caption,
            "send_result": send_res,
        }

    async def handle_event(
        self, routing_key: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Dispatch a single inbound RabbitMQ event by routing key."""
        key = str(routing_key or "").strip().lower()
        if key == "whatsapp.inbound.image":
            return await self._handle_image_event(key, payload or {})
        return {"status": "ignored_unsupported", "routing_key": routing_key}

    async def _on_message(self, message: Any) -> None:
        async with message.process(requeue=False):
            routing_key = str(getattr(message, "routing_key", "") or "")
            try:
                body = json.loads(message.body.decode("utf-8"))
                if not isinstance(body, dict):
                    logger.warning(
                        "Ignoring non-dict payload for routing_key=%s", routing_key
                    )
                    return
                await self.handle_event(routing_key, body)
            except Exception as exc:
                logger.exception(
                    "Unhandled error processing inbound event %s: %s",
                    routing_key,
                    exc,
                )

    async def start(self) -> None:
        """Connect to RabbitMQ and consume `whatsapp.inbound.*` from `ceba.events`."""
        if not self.rabbitmq_url:
            raise RuntimeError(
                "RABBITMQ_URL is required to start InboundWorker consumer"
            )
        aio_pika = _import_aio_pika()
        self._connection = await aio_pika.connect_robust(self.rabbitmq_url)
        self._channel = await self._connection.channel()
        await self._channel.set_qos(prefetch_count=4)
        exchange = await self._channel.declare_exchange(
            self.exchange_name,
            type=aio_pika.ExchangeType.TOPIC,
            durable=True,
        )
        self._queue = await self._channel.declare_queue(
            self.queue_name, durable=True
        )
        await self._queue.bind(exchange, routing_key=self.binding_key)
        self._running = True
        await self._queue.consume(self._on_message)
        logger.info(
            "InboundWorker listening on exchange=%s queue=%s binding=%s",
            self.exchange_name,
            self.queue_name,
            self.binding_key,
        )

    async def run_forever(self) -> None:
        await self.start()
        try:
            while self._running:
                await asyncio.sleep(1.0)
        finally:
            await self.close()

    async def close(self) -> None:
        self._running = False
        if self._channel is not None and hasattr(self._channel, "close"):
            try:
                res = self._channel.close()
                if inspect.isawaitable(res):
                    await res
            except Exception:
                pass
            self._channel = None
        if self._connection is not None and hasattr(self._connection, "close"):
            try:
                res = self._connection.close()
                if inspect.isawaitable(res):
                    await res
            except Exception:
                pass
            self._connection = None


__all__ = ["InboundWorker"]
