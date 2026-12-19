"""
Self-contained WhatsApp Cloud API v27.0 Gateway for Vercel (`api/`).

IMPORTANT: This module MUST remain 100% self-contained inside `api/` with ZERO imports
from `/backend` because `.vercelignore` excludes `/backend` from Vercel deployments.
"""

from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import inspect
import json
import logging
import os
import re
from typing import Any, Deque, Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote
import uuid

from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse, Response
import httpx

try:
    from api._security_guards import strict_cors_headers
except ImportError:
    from _security_guards import strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.whatsapp_v27_gateway")

_SUPPORTED_MESSAGE_TYPES = frozenset({"text", "audio", "voice", "image", "document", "interactive", "button"})
_VALID_DEDUP_STATUSES = frozenset({"accepted", "published", "processed", "failed"})
_SESSION_WINDOW_DELTA = timedelta(hours=24)

_OVERRIDE_PUBLISHER: Any = None
_OVERRIDE_STORE: Any = None
_DEFAULT_PUBLISHER: Any = None
_DEFAULT_STORE: Any = None


def set_whatsapp_v27_gateway_deps(*, publisher: Any = None, store: Any = None) -> None:
    """Inject or clear test doubles for gateway publisher and dedup/session store."""
    global _OVERRIDE_PUBLISHER, _OVERRIDE_STORE
    _OVERRIDE_PUBLISHER = publisher
    _OVERRIDE_STORE = store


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
    """Normalize a Meta WhatsApp Cloud API message dict into canonical InboundWhatsAppEvent."""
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


def extract_webhook_messages(payload: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], int, int]:
    """Extract normalized events, status-only ignored count, and skipped malformed count."""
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


class InMemoryWhatsAppV27Store:
    """`asyncio.Lock`-guarded in-memory fallback store for `wa_message_dedup` and `wa_farmer_sessions`."""

    def __init__(self, *, max_dedup_entries: int = 50000) -> None:
        self._lock = asyncio.Lock()
        self._dedup: Dict[str, Dict[str, Any]] = {}
        self._dedup_order: Deque[str] = deque()
        self._max_dedup_entries = max_dedup_entries
        self.sessions: Dict[str, Dict[str, Any]] = {}

    async def touch_inbound_window(
        self, wa_id: str, *, now_utc: Optional[datetime] = None
    ) -> Optional[Dict[str, Any]]:
        clean_wa = _normalize_wa_digits(wa_id)
        now = now_utc if now_utc is not None else datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
        async with self._lock:
            session = self.sessions.get(clean_wa)
            if session is None:
                return None
            session["last_inbound_at"] = now.isoformat()
            session["window_expires_at"] = (now + _SESSION_WINDOW_DELTA).isoformat()
            session["updated_at"] = now.isoformat()
            return dict(session)

    async def claim_wamid(
        self,
        *,
        wamid: str,
        wa_id: str,
        message_type: str,
        payload_hash: Optional[str] = None,
    ) -> bool:
        clean_wamid = (wamid or "").strip()
        if not clean_wamid:
            return False
        now = datetime.now(timezone.utc)
        async with self._lock:
            existing = self._dedup.get(clean_wamid)
            if existing is not None:
                if existing.get("status") == "failed":
                    existing["status"] = "accepted"
                    existing["payload_hash"] = payload_hash
                    existing["received_at"] = now.isoformat()
                    return True
                return False
            if len(self._dedup) >= self._max_dedup_entries and self._dedup_order:
                oldest = self._dedup_order.popleft()
                self._dedup.pop(oldest, None)
            self._dedup[clean_wamid] = {
                "wamid": clean_wamid,
                "wa_id": _normalize_wa_digits(wa_id),
                "message_type": message_type,
                "payload_hash": payload_hash,
                "status": "accepted",
                "received_at": now.isoformat(),
            }
            self._dedup_order.append(clean_wamid)
            return True

    async def mark_wamid_status(self, wamid: str, status: str) -> bool:
        clean_wamid = (wamid or "").strip()
        norm_status = (status or "").strip().lower()
        if not clean_wamid or norm_status not in _VALID_DEDUP_STATUSES:
            return False
        now_iso = datetime.now(timezone.utc).isoformat()
        async with self._lock:
            rec = self._dedup.get(clean_wamid)
            if rec is None:
                return False
            rec["status"] = norm_status
            if norm_status == "processed":
                rec["processed_at"] = now_iso
            return True


class SupabaseWhatsAppV27Store:
    """Supabase REST persistence with `asyncio.Lock`-guarded in-memory fallback when env vars are unset."""

    def __init__(self) -> None:
        self._fallback = InMemoryWhatsAppV27Store()

    @staticmethod
    def _credentials() -> Tuple[str, str]:
        url = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").strip().rstrip("/")
        key = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        return url, key

    async def touch_inbound_window(
        self, wa_id: str, *, now_utc: Optional[datetime] = None
    ) -> Optional[Dict[str, Any]]:
        clean_wa = _normalize_wa_digits(wa_id)
        if not clean_wa:
            return None
        now = now_utc if now_utc is not None else datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)

        sb_url, sb_key = self._credentials()
        if not sb_url or not sb_key:
            return await self._fallback.touch_inbound_window(clean_wa, now_utc=now)

        body = {
            "last_inbound_at": now.isoformat(),
            "window_expires_at": (now + _SESSION_WINDOW_DELTA).isoformat(),
            "updated_at": now.isoformat(),
        }
        headers = {
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        url = f"{sb_url}/rest/v1/wa_farmer_sessions?wa_id=eq.{quote(clean_wa, safe='')}"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(url, headers=headers, json=body)
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list) and rows:
                    return rows[0]
                return None
        except Exception as exc:
            logger.warning("Supabase touch_inbound_window error: %s", type(exc).__name__)
        return None

    async def claim_wamid(
        self,
        *,
        wamid: str,
        wa_id: str,
        message_type: str,
        payload_hash: Optional[str] = None,
    ) -> bool:
        clean_wamid = (wamid or "").strip()
        if not clean_wamid:
            return False

        sb_url, sb_key = self._credentials()
        if not sb_url or not sb_key:
            return await self._fallback.claim_wamid(
                wamid=clean_wamid,
                wa_id=wa_id,
                message_type=message_type,
                payload_hash=payload_hash,
            )

        now = datetime.now(timezone.utc)
        row = {
            "wamid": clean_wamid,
            "wa_id": _normalize_wa_digits(wa_id),
            "message_type": message_type,
            "status": "accepted",
            "payload_hash": payload_hash,
            "received_at": now.isoformat(),
            "expires_at": (now + timedelta(days=7)).isoformat(),
        }
        headers = {
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=ignore-duplicates,return=representation",
        }
        url = f"{sb_url}/rest/v1/wa_message_dedup?on_conflict=wamid"
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, headers=headers, json=row)
            resp.raise_for_status()
            data = resp.json()
            if isinstance(data, list) and len(data) > 0:
                return True
            # Reclaim if a previous publish failed so Meta webhook retries are never silently lost
            reclaim_headers = {
                "apikey": sb_key,
                "Authorization": f"Bearer {sb_key}",
                "Content-Type": "application/json",
                "Prefer": "return=representation",
            }
            reclaim_url = (
                f"{sb_url}/rest/v1/wa_message_dedup"
                f"?wamid=eq.{quote(clean_wamid, safe='')}&status=eq.failed"
            )
            reclaim_resp = await client.patch(
                reclaim_url,
                headers=reclaim_headers,
                json={
                    "status": "accepted",
                    "payload_hash": payload_hash,
                    "received_at": now.isoformat(),
                    "expires_at": (now + timedelta(days=7)).isoformat(),
                },
            )
            if reclaim_resp.status_code < 400:
                reclaim_data = reclaim_resp.json() if reclaim_resp.content else []
                return isinstance(reclaim_data, list) and len(reclaim_data) > 0
        return False

    async def mark_wamid_status(self, wamid: str, status: str) -> bool:
        clean_wamid = (wamid or "").strip()
        norm_status = (status or "").strip().lower()
        if not clean_wamid or norm_status not in _VALID_DEDUP_STATUSES:
            return False

        sb_url, sb_key = self._credentials()
        if not sb_url or not sb_key:
            return await self._fallback.mark_wamid_status(clean_wamid, norm_status)

        body: Dict[str, Any] = {"status": norm_status}
        if norm_status == "processed":
            body["processed_at"] = datetime.now(timezone.utc).isoformat()
        headers = {
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        }
        url = f"{sb_url}/rest/v1/wa_message_dedup?wamid=eq.{quote(clean_wamid, safe='')}"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(url, headers=headers, json=body)
            return resp.status_code < 400
        except Exception as exc:
            logger.warning("Supabase mark_wamid_status(%s) error: %s", clean_wamid, type(exc).__name__)
            return False


@dataclass(frozen=True)
class _GatewayAMQPMessage:
    body: bytes
    content_type: str = "application/json"
    delivery_mode: int = 2
    message_id: Optional[str] = None
    timestamp: Optional[datetime] = None
    headers: Optional[Dict[str, Any]] = None


class LazyRabbitMQPublisher:
    """
    Self-contained `ceba.events` topic publisher using lazy `aio_pika` import when `RABBITMQ_URL`
    is configured, with injectable transport or bounded in-memory buffer fallback.
    """

    EXCHANGE_NAME = "ceba.events"
    EXCHANGE_TYPE = "topic"

    def __init__(self, *, rabbitmq_url: Optional[str] = None, channel: Any = None, max_memory_events: int = 1000) -> None:
        self._rabbitmq_url = rabbitmq_url
        self._channel = channel
        self._exchange: Any = None
        self._connection: Any = None
        self._live_channel: Any = None
        self._connect_lock = asyncio.Lock()
        self.published_events: Deque[Dict[str, Any]] = deque(maxlen=max_memory_events)
        self.failed_events: Deque[Dict[str, Any]] = deque(maxlen=max_memory_events)

    def _resolve_url(self) -> str:
        if self._rabbitmq_url is not None:
            return self._rabbitmq_url.strip()
        return (os.environ.get("RABBITMQ_URL") or "").strip()

    async def _get_or_create_live_exchange(self, url: str) -> Tuple[Any, Any]:
        if self._exchange is not None and self._connection is not None and not getattr(self._connection, "is_closed", False):
            return self._exchange, None

        async with self._connect_lock:
            if self._exchange is not None and self._connection is not None and not getattr(self._connection, "is_closed", False):
                return self._exchange, None

            import aio_pika  # type: ignore

            self._connection = await aio_pika.connect_robust(url)
            self._live_channel = await self._connection.channel()
            self._exchange = await self._live_channel.declare_exchange(
                self.EXCHANGE_NAME,
                aio_pika.ExchangeType.TOPIC,
                durable=True,
            )
            return self._exchange, aio_pika

    async def close(self) -> None:
        if self._connection is not None:
            try:
                await self._connection.close()
            except Exception as exc:
                logger.warning("Failed closing RabbitMQ connection: %s", type(exc).__name__)
            finally:
                self._connection = None
                self._live_channel = None
                self._exchange = None

    async def publish(
        self,
        routing_key: str,
        payload: Dict[str, Any],
        *,
        persistent: bool = True,
        message_id: Optional[str] = None,
    ) -> bool:
        msg_id = message_id or str(payload.get("wamid") or payload.get("event_id") or "")
        wa_id = str(payload.get("wa_id") or "")
        encoded = json.dumps(payload, default=str).encode("utf-8")
        now = datetime.now(timezone.utc)
        delivery_mode = 2 if persistent else 1
        headers = {"wamid": msg_id, "wa_id": wa_id}

        if self._channel is not None:
            try:
                if hasattr(self._channel, "declare_exchange"):
                    if self._exchange is None:
                        ex_type: Any = self.EXCHANGE_TYPE
                        try:
                            import aio_pika  # type: ignore

                            ex_type = aio_pika.ExchangeType.TOPIC
                        except ImportError:
                            pass
                        res = self._channel.declare_exchange(
                            self.EXCHANGE_NAME, type=ex_type, durable=True
                        )
                        self._exchange = await res if inspect.isawaitable(res) else res

                    msg_obj: Any = _GatewayAMQPMessage(
                        body=encoded,
                        content_type="application/json",
                        delivery_mode=delivery_mode,
                        message_id=msg_id or None,
                        timestamp=now,
                        headers=headers,
                    )
                    try:
                        import aio_pika  # type: ignore

                        msg_obj = aio_pika.Message(
                            body=encoded,
                            content_type="application/json",
                            delivery_mode=(
                                aio_pika.DeliveryMode.PERSISTENT
                                if persistent
                                else aio_pika.DeliveryMode.NOT_PERSISTENT
                            ),
                            message_id=msg_id or None,
                            timestamp=now,
                            headers=headers,
                        )
                    except ImportError:
                        pass

                    pub_res = self._exchange.publish(msg_obj, routing_key=routing_key)
                    if inspect.isawaitable(pub_res):
                        await pub_res
                    return True

                res = self._channel.publish(
                    routing_key=routing_key,
                    body=encoded,
                    persistent=persistent,
                    message_id=msg_id,
                    headers=headers,
                )
                if inspect.isawaitable(res):
                    await res
                return True
            except Exception as exc:
                logger.error("Gateway injected channel publish failed for %s: %s", routing_key, type(exc).__name__)
                return False

        url = self._resolve_url()
        if not url:
            logger.warning("RABBITMQ_URL unset; buffering gateway event routing_key=%s in memory", routing_key)
            self.published_events.append(
                {
                    "exchange": self.EXCHANGE_NAME,
                    "routing_key": routing_key,
                    "persistent": persistent,
                    "delivery_mode": 2 if persistent else 1,
                    "message_id": msg_id,
                    "payload": payload,
                }
            )
            return True

        try:
            import aio_pika  # type: ignore

            exchange, _ = await self._get_or_create_live_exchange(url)
            message = aio_pika.Message(
                body=encoded,
                content_type="application/json",
                delivery_mode=(
                    aio_pika.DeliveryMode.PERSISTENT if persistent else aio_pika.DeliveryMode.NOT_PERSISTENT
                ),
                message_id=msg_id or None,
                timestamp=now,
                headers=headers,
            )
            await exchange.publish(message, routing_key=routing_key)
            return True
        except Exception as exc:
            logger.error("Gateway RabbitMQ publish failed for %s: %s", routing_key, type(exc).__name__)
            self._exchange = None
            self._live_channel = None
            self._connection = None
            return False

    async def publish_inbound_event(self, event: Dict[str, Any]) -> bool:
        routing_key = event.get("routing_key") or f"whatsapp.inbound.{event.get('message_type', 'text')}"
        return await self.publish(
            routing_key,
            event,
            persistent=True,
            message_id=event.get("wamid"),
        )

    async def publish_batch(self, events: Sequence[Dict[str, Any]]) -> int:
        count = 0
        for event in events:
            if await self.publish_inbound_event(event):
                count += 1
        return count


def _resolve_store(request: Request) -> Any:
    global _DEFAULT_STORE
    app_state = getattr(getattr(request, "app", None), "state", None)
    state_store = getattr(app_state, "whatsapp_v27_store", None) if app_state else None
    if state_store is not None:
        return state_store
    if _OVERRIDE_STORE is not None:
        return _OVERRIDE_STORE
    if _DEFAULT_STORE is None:
        _DEFAULT_STORE = SupabaseWhatsAppV27Store()
    return _DEFAULT_STORE


def _resolve_publisher(request: Request) -> Any:
    global _DEFAULT_PUBLISHER
    app_state = getattr(getattr(request, "app", None), "state", None)
    state_pub = getattr(app_state, "whatsapp_v27_publisher", None) if app_state else None
    if state_pub is not None:
        return state_pub
    if _OVERRIDE_PUBLISHER is not None:
        return _OVERRIDE_PUBLISHER
    if _DEFAULT_PUBLISHER is None:
        _DEFAULT_PUBLISHER = LazyRabbitMQPublisher()
    return _DEFAULT_PUBLISHER


async def _publish_and_reconcile_events(
    publisher: Any,
    store: Any,
    events: Sequence[Dict[str, Any]],
) -> int:
    """Publish claimed events to RabbitMQ and update `wa_message_dedup.status` on success/failure."""
    if not events:
        return 0

    mark_fn = getattr(store, "mark_wamid_status", None)

    async def _mark(wamid: str, status: str) -> None:
        if callable(mark_fn) and wamid:
            try:
                res = mark_fn(wamid, status)
                if inspect.isawaitable(res):
                    await res
            except Exception as exc:
                logger.warning("Gateway mark_wamid_status(%s, %s) failed: %s", wamid, status, type(exc).__name__)

    if isinstance(publisher, LazyRabbitMQPublisher):
        published_count = 0
        for ev in events:
            wamid = str(ev.get("wamid") or "")
            ok = False
            try:
                ok = bool(await publisher.publish_inbound_event(ev))
            except Exception as exc:
                logger.error("Gateway publish_inbound_event failed for wamid=%s: %s", wamid, type(exc).__name__)
                ok = False
            if ok:
                published_count += 1
                await _mark(wamid, "published")
            else:
                publisher.failed_events.append(dict(ev))
                await _mark(wamid, "failed")
        return published_count

    try:
        published_count = int(await publisher.publish_batch(list(events)))
    except Exception as exc:
        logger.error("Gateway publish_batch failed: %s", type(exc).__name__)
        published_count = 0

    if published_count >= len(events):
        for ev in events:
            await _mark(str(ev.get("wamid") or ""), "published")
    else:
        for idx, ev in enumerate(events):
            await _mark(str(ev.get("wamid") or ""), "published" if idx < published_count else "failed")
    return published_count


def register_whatsapp_v27_routes(app: FastAPI) -> None:
    """Register `/whatsapp/webhook` GET/POST/OPTIONS routes on a FastAPI app."""

    @app.options("/whatsapp/webhook")
    @app.options("/whatsapp/webhook/")
    async def whatsapp_v27_webhook_options(request: Request):
        return Response(status_code=200, headers=strict_cors_headers(request))

    @app.get("/whatsapp/webhook")
    @app.get("/whatsapp/webhook/")
    async def whatsapp_v27_webhook_verify(request: Request):
        cors = strict_cors_headers(request)
        mode = (request.query_params.get("hub.mode") or "").strip()
        token = request.query_params.get("hub.verify_token") or ""
        challenge = request.query_params.get("hub.challenge") or ""
        expected_token = (os.environ.get("WHATSAPP_VERIFY_TOKEN") or "").strip()

        if (
            mode == "subscribe"
            and expected_token
            and token
            and hmac.compare_digest(token, expected_token)
        ):
            return PlainTextResponse(content=challenge, status_code=200, headers=cors)

        return JSONResponse(
            status_code=403,
            content={"detail": "Webhook verification failed"},
            headers=cors,
        )

    @app.post("/whatsapp/webhook")
    @app.post("/whatsapp/webhook/")
    async def whatsapp_v27_webhook_ingest(request: Request, background_tasks: BackgroundTasks):
        cors = strict_cors_headers(request)
        raw_body = await request.body()
        sig_header = request.headers.get("x-hub-signature-256")
        app_secret = (os.environ.get("WHATSAPP_APP_SECRET") or "").strip()

        if not verify_meta_webhook_signature(raw_body, sig_header, app_secret):
            return JSONResponse(
                status_code=401,
                content={"detail": "Invalid webhook signature"},
                headers=cors,
            )

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid JSON payload"},
                headers=cors,
            )

        if not isinstance(payload, dict):
            return JSONResponse(
                status_code=400,
                content={"detail": "Webhook payload must be a JSON object"},
                headers=cors,
            )

        candidates, statuses_ignored, skipped = extract_webhook_messages(payload)
        store = _resolve_store(request)
        publisher = _resolve_publisher(request)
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
                await store.touch_inbound_window(wa_id, now_utc=now_utc)
            except Exception as exc:
                logger.warning("Gateway touch_inbound_window failed for wa_id=%s: %s", wa_id, type(exc).__name__)

            try:
                claimed = await store.claim_wamid(
                    wamid=wamid,
                    wa_id=wa_id,
                    message_type=msg_type,
                    payload_hash=payload_hash,
                )
            except Exception as exc:
                logger.error("Gateway claim_wamid failed for wamid=%s: %s", wamid, type(exc).__name__)
                return JSONResponse(
                    status_code=503,
                    content={"detail": "Webhook storage unavailable"},
                    headers=cors,
                )

            if not claimed:
                deduplicated += 1
                continue

            queued_events.append(event)

        if queued_events:
            background_tasks.add_task(_publish_and_reconcile_events, publisher, store, queued_events)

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
            headers=cors,
        )
