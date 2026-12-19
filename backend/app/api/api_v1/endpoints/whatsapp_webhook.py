"""
WhatsApp Cloud API v27.0 Webhook Endpoint (`/whatsapp/webhook`).

Implements R1:
  - GET `/whatsapp/webhook`: Meta verification handshake (`hub.mode`, `hub.verify_token`,
    `hub.challenge`) using constant-time `hmac.compare_digest` against `WHATSAPP_VERIFY_TOKEN`.
  - POST `/whatsapp/webhook`: Fail-closed `X-Hub-Signature-256` HMAC-SHA256 verification
    against `WHATSAPP_APP_SECRET`, `wamid` deduplication via `wa_message_dedup`, inbound
    24-hour window touch via `wa_farmer_sessions`, normalization of `text`, `audio` (`voice`),
    `image`, `interactive` (`button_reply`, `list_reply`), and template `button` events,
    safe skipping of status-only callbacks & malformed entries, and immediate HTTP 200
    response with background publishing to RabbitMQ `ceba.events` (`whatsapp.inbound.<type>`).
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple
import uuid

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse, PlainTextResponse

from app.core.config import settings

logger = logging.getLogger("beeyield.whatsapp_webhook")

router = APIRouter(tags=["whatsapp-webhook"])

_WA_DIGITS_RE = re.compile(r"^[1-9]\d{6,14}$")
_SUPPORTED_MESSAGE_TYPES = frozenset(
    {"text", "audio", "voice", "image", "document", "interactive", "button"}
)

_OVERRIDE_PUBLISHER: Any = None
_OVERRIDE_REPO: Any = None
_DEFAULT_PUBLISHER: Any = None
_DEFAULT_REPO: Any = None


def set_whatsapp_webhook_deps(*, publisher: Any = None, repo: Any = None) -> None:
    """Inject or clear test doubles for RabbitMQPublisher and WhatsAppV27Repository."""
    global _OVERRIDE_PUBLISHER, _OVERRIDE_REPO
    _OVERRIDE_PUBLISHER = publisher
    _OVERRIDE_REPO = repo


def _get_publisher(request: Request) -> Any:
    global _DEFAULT_PUBLISHER
    app_state = getattr(getattr(request, "app", None), "state", None)
    state_pub = getattr(app_state, "whatsapp_v27_publisher", None) if app_state else None
    if state_pub is not None:
        return state_pub
    if _OVERRIDE_PUBLISHER is not None:
        return _OVERRIDE_PUBLISHER
    if _DEFAULT_PUBLISHER is None:
        from app.services.rabbitmq_publisher import RabbitMQPublisher

        _DEFAULT_PUBLISHER = RabbitMQPublisher()
    return _DEFAULT_PUBLISHER


def _get_repo(request: Request) -> Any:
    global _DEFAULT_REPO
    app_state = getattr(getattr(request, "app", None), "state", None)
    state_repo = getattr(app_state, "whatsapp_v27_repo", None) if app_state else None
    if state_repo is not None:
        return state_repo
    if _OVERRIDE_REPO is not None:
        return _OVERRIDE_REPO
    if _DEFAULT_REPO is None:
        from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository

        _DEFAULT_REPO = WhatsAppV27Repository()
    return _DEFAULT_REPO


def _get_verify_token() -> str:
    env_val = os.environ.get("WHATSAPP_VERIFY_TOKEN")
    if env_val is not None:
        return env_val.strip()
    return str(getattr(settings, "WHATSAPP_VERIFY_TOKEN", None) or "").strip()


def _get_app_secret() -> str:
    env_val = os.environ.get("WHATSAPP_APP_SECRET")
    if env_val is not None:
        return env_val.strip()
    return str(getattr(settings, "WHATSAPP_APP_SECRET", None) or "").strip()


def verify_meta_webhook_signature(raw_body: bytes, signature_header: Optional[str], app_secret: str) -> bool:
    """Fail-closed Meta `X-Hub-Signature-256` verification."""
    secret = (app_secret or "").strip()
    sig = (signature_header or "").strip()
    if not secret or not sig.startswith("sha256="):
        return False
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    expected = f"sha256={digest}"
    return hmac.compare_digest(expected, sig)


def _normalize_wa_digits(raw_wa_id: Any) -> str:
    text = str(raw_wa_id or "").strip()
    if text.startswith("+"):
        text = text[1:]
    return re.sub(r"[\s-]+", "", text)


def _format_e164(wa_id: str) -> str:
    if wa_id and wa_id[0].isdigit():
        return f"+{wa_id}"
    return wa_id


def _parse_meta_timestamp(raw_ts: Any) -> str:
    if raw_ts is not None:
        try:
            epoch = float(raw_ts)
            if epoch > 0:
                return datetime.fromtimestamp(epoch, tz=timezone.utc).isoformat()
        except (TypeError, ValueError, OSError):
            pass
    return datetime.now(timezone.utc).isoformat()


def _extract_profile_map(contacts: Any) -> Dict[str, Optional[str]]:
    profiles: Dict[str, Optional[str]] = {}
    if not isinstance(contacts, list):
        return profiles
    for item in contacts:
        if not isinstance(item, dict):
            continue
        wa_id = _normalize_wa_digits(item.get("wa_id"))
        if not wa_id:
            continue
        profile = item.get("profile")
        name = profile.get("name") if isinstance(profile, dict) else None
        profiles[wa_id] = str(name).strip() if name else None
    return profiles


def normalize_inbound_message(
    msg: Dict[str, Any],
    *,
    profile_name: Optional[str] = None,
    phone_number_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Normalize a Meta WhatsApp Cloud API message dict into canonical InboundWhatsAppEvent.
    Returns None for malformed or unsupported messages.
    """
    if not isinstance(msg, dict):
        return None

    wamid = str(msg.get("id") or "").strip()
    wa_id = _normalize_wa_digits(msg.get("from"))
    if not wamid or not wa_id:
        return None

    raw_type = str(msg.get("type") or "").strip().lower()
    if raw_type not in _SUPPORTED_MESSAGE_TYPES:
        return None

    norm_type = "audio" if raw_type == "voice" else raw_type
    text_val: Optional[str] = None
    media_val: Optional[Dict[str, Any]] = None
    interactive_val: Optional[Dict[str, Any]] = None
    button_val: Optional[Dict[str, Any]] = None

    if norm_type == "text":
        text_obj = msg.get("text")
        if not isinstance(text_obj, dict):
            return None
        body = text_obj.get("body")
        text_val = str(body) if body is not None else None
    elif norm_type == "audio":
        audio_obj = msg.get("audio") if isinstance(msg.get("audio"), dict) else msg.get("voice")
        if not isinstance(audio_obj, dict):
            return None
        media_id = str(audio_obj.get("id") or "").strip() or None
        if not media_id:
            return None
        media_val = {
            "media_id": media_id,
            "mime_type": audio_obj.get("mime_type"),
            "sha256": audio_obj.get("sha256"),
            "caption": None,
            "voice": bool(audio_obj.get("voice")) or raw_type == "voice",
        }
    elif norm_type == "image":
        img_obj = msg.get("image")
        if not isinstance(img_obj, dict):
            return None
        media_id = str(img_obj.get("id") or "").strip() or None
        if not media_id:
            return None
        caption = img_obj.get("caption")
        text_val = str(caption) if caption is not None else None
        media_val = {
            "media_id": media_id,
            "mime_type": img_obj.get("mime_type"),
            "sha256": img_obj.get("sha256"),
            "caption": text_val,
        }
    elif norm_type == "document":
        doc_obj = msg.get("document")
        if not isinstance(doc_obj, dict):
            return None
        media_id = str(doc_obj.get("id") or "").strip() or None
        if not media_id:
            return None
        caption = doc_obj.get("caption")
        text_val = str(caption) if caption is not None else None
        media_val = {
            "media_id": media_id,
            "mime_type": doc_obj.get("mime_type"),
            "sha256": doc_obj.get("sha256"),
            "filename": doc_obj.get("filename"),
            "caption": text_val,
        }
    elif norm_type == "interactive":
        inter_obj = msg.get("interactive")
        if not isinstance(inter_obj, dict):
            return None
        subtype = str(inter_obj.get("type") or "").strip().lower()
        if subtype == "button_reply":
            reply = inter_obj.get("button_reply")
            if not isinstance(reply, dict):
                return None
            title = reply.get("title")
            text_val = str(title) if title is not None else None
            interactive_val = {
                "subtype": "button_reply",
                "id": reply.get("id"),
                "title": text_val,
                "description": None,
            }
        elif subtype == "list_reply":
            reply = inter_obj.get("list_reply")
            if not isinstance(reply, dict):
                return None
            title = reply.get("title")
            desc = reply.get("description")
            text_val = str(title) if title is not None else None
            interactive_val = {
                "subtype": "list_reply",
                "id": reply.get("id"),
                "title": text_val,
                "description": str(desc) if desc is not None else None,
            }
        else:
            return None
    elif norm_type == "button":
        btn_obj = msg.get("button")
        if not isinstance(btn_obj, dict):
            return None
        btn_text = btn_obj.get("text")
        btn_payload = btn_obj.get("payload")
        text_val = str(btn_text) if btn_text is not None else None
        button_val = {
            "payload": str(btn_payload) if btn_payload is not None else None,
            "text": text_val,
        }

    return {
        "event_id": str(uuid.uuid4()),
        "wamid": wamid,
        "wa_id": wa_id,
        "phone_e164": _format_e164(wa_id),
        "profile_name": profile_name,
        "phone_number_id": phone_number_id,
        "message_type": norm_type,
        "routing_key": f"whatsapp.inbound.{norm_type}",
        "timestamp_utc": _parse_meta_timestamp(msg.get("timestamp")),
        "text": text_val,
        "media": media_val,
        "interactive": interactive_val,
        "button": button_val,
        "raw_message": msg,
    }


def extract_webhook_messages(
    payload: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], int, int]:
    """
    Extract normalized candidate messages, ignored status count, and skipped malformed count
    from a verified Meta webhook payload.
    """
    candidates: List[Dict[str, Any]] = []
    statuses_ignored = 0
    skipped = 0

    entries = payload.get("entry")
    if entries is None:
        return candidates, statuses_ignored, skipped
    if not isinstance(entries, list):
        return candidates, statuses_ignored, 1

    for entry in entries:
        if not isinstance(entry, dict):
            skipped += 1
            continue
        changes = entry.get("changes")
        if changes is None:
            continue
        if not isinstance(changes, list):
            skipped += 1
            continue
        for change in changes:
            if not isinstance(change, dict):
                skipped += 1
                continue
            value = change.get("value")
            if not isinstance(value, dict):
                skipped += 1
                continue

            statuses = value.get("statuses")
            messages = value.get("messages")
            if isinstance(statuses, list) and statuses:
                statuses_ignored += len(statuses)
                if not messages:
                    continue

            if messages is None:
                continue
            if not isinstance(messages, list):
                skipped += 1
                continue

            profiles = _extract_profile_map(value.get("contacts"))
            metadata = value.get("metadata") if isinstance(value.get("metadata"), dict) else {}
            phone_number_id = str(metadata.get("phone_number_id") or "").strip() or None

            for msg in messages:
                if not isinstance(msg, dict):
                    skipped += 1
                    continue
                wa_id = _normalize_wa_digits(msg.get("from"))
                normalized = normalize_inbound_message(
                    msg,
                    profile_name=profiles.get(wa_id),
                    phone_number_id=phone_number_id,
                )
                if normalized is None:
                    skipped += 1
                    continue
                candidates.append(normalized)

    return candidates, statuses_ignored, skipped


@router.get("/whatsapp/webhook")
@router.get("/whatsapp/webhook/")
async def verify_whatsapp_webhook(request: Request):
    """Meta WhatsApp Cloud API verification challenge endpoint."""
    mode = (request.query_params.get("hub.mode") or "").strip()
    token = request.query_params.get("hub.verify_token") or ""
    challenge = request.query_params.get("hub.challenge") or ""
    expected_token = _get_verify_token()

    if (
        mode == "subscribe"
        and expected_token
        and token
        and hmac.compare_digest(token, expected_token)
    ):
        return PlainTextResponse(content=challenge, status_code=200)

    return JSONResponse(status_code=403, content={"detail": "Webhook verification failed"})


async def _publish_batch_with_tracking(
    publisher: Any,
    repo: Any,
    queued_events: List[Dict[str, Any]],
) -> None:
    """Publish queued webhook events and mark `wamid` failed on broker failure."""
    try:
        published_count = await publisher.publish_batch(queued_events)
    except Exception as exc:
        logger.error("Background RabbitMQ publish_batch failed: %s", type(exc).__name__)
        published_count = 0

    if isinstance(published_count, int) and published_count == 0 and queued_events:
        for ev in queued_events:
            wamid = ev.get("wamid")
            if wamid and hasattr(repo, "update_wamid_status"):
                try:
                    await repo.update_wamid_status(str(wamid), "failed")
                except Exception as exc:
                    logger.warning(
                        "Failed marking wamid=%s status=failed: %s",
                        wamid,
                        type(exc).__name__,
                    )


@router.post("/whatsapp/webhook")
@router.post("/whatsapp/webhook/")
async def ingest_whatsapp_webhook(request: Request, background_tasks: BackgroundTasks):
    """Meta WhatsApp Cloud API v27.0 inbound webhook with fail-closed HMAC and RabbitMQ dispatch."""
    raw_body = await request.body()
    sig_header = request.headers.get("x-hub-signature-256")
    app_secret = _get_app_secret()

    if not verify_meta_webhook_signature(raw_body, sig_header, app_secret):
        return JSONResponse(status_code=401, content={"detail": "Invalid webhook signature"})

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        return JSONResponse(status_code=400, content={"detail": "Invalid JSON payload"})

    if not isinstance(payload, dict):
        return JSONResponse(status_code=400, content={"detail": "Webhook payload must be a JSON object"})

    candidates, statuses_ignored, skipped = extract_webhook_messages(payload)
    repo = _get_repo(request)
    publisher = _get_publisher(request)
    now_utc = datetime.now(timezone.utc)

    queued_events: List[Dict[str, Any]] = []
    deduplicated = 0

    for event in candidates:
        wamid = event["wamid"]
        wa_id = event["wa_id"]
        msg_type = event["message_type"]
        payload_hash = hashlib.sha256(
            json.dumps(event["raw_message"], sort_keys=True, default=str).encode("utf-8")
        ).hexdigest()

        try:
            await repo.touch_inbound_window(wa_id, now_utc=now_utc)
        except Exception as exc:
            logger.warning("Failed touching inbound session window for wa_id=%s: %s", wa_id, type(exc).__name__)

        try:
            claimed = await repo.claim_wamid(
                wamid=wamid,
                wa_id=wa_id,
                message_type=msg_type,
                payload_hash=payload_hash,
            )
        except Exception as exc:
            logger.error("Failed claiming wamid=%s: %s", wamid, type(exc).__name__)
            return JSONResponse(status_code=503, content={"detail": "Webhook storage unavailable"})

        if not claimed:
            deduplicated += 1
            continue

        queued_events.append(event)

    if queued_events:
        background_tasks.add_task(
            _publish_batch_with_tracking, publisher, repo, queued_events
        )

    return JSONResponse(
        status_code=200,
        content={
            "status": "accepted",
            "queued": len(queued_events),
            "deduplicated": deduplicated,
            "statuses_ignored": statuses_ignored,
            "skipped": skipped,
            "routing_keys": [e["routing_key"] for e in queued_events],
        },
    )
