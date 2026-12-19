"""
RabbitMQ Topic Publisher (`ceba.events`)
=======================================
Publishes persistent (`delivery_mode=2`) JSON events to the `ceba.events`
topic exchange using routing keys such as `whatsapp.inbound.<type>`.

Design invariants:
- `aio_pika` is imported lazily only when a live `RABBITMQ_URL` is used at
  runtime, so importing or running tests in environments without `aio-pika`
  never fails.
- Supports injectable `channel` or `transport` test doubles.
- Falls back cleanly to a bounded in-memory stub ring buffer when
  `RABBITMQ_URL` is unconfigured, logging a warning without crashing the
  webhook HTTP 200 background task path.
"""

from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
import inspect
import json
import logging
import os
from typing import Any, Deque, Dict, Optional, Sequence

from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RabbitMQEnvelope:
    """Lightweight message envelope used when publishing to stubs or test doubles."""

    exchange: str
    exchange_type: str
    routing_key: str
    body: bytes
    payload: Dict[str, Any]
    content_type: str = "application/json"
    delivery_mode: int = 2
    message_id: Optional[str] = None
    timestamp: Optional[datetime] = None
    headers: Optional[Dict[str, Any]] = None


def _import_aio_pika() -> Any:
    import aio_pika  # type: ignore[import-not-found]

    return aio_pika


def _extract_event_headers(
    payload: Dict[str, Any], extra_headers: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    headers: Dict[str, Any] = {}
    if isinstance(payload, dict):
        if payload.get("wamid") is not None:
            headers["wamid"] = str(payload["wamid"])
        if payload.get("wa_id") is not None:
            headers["wa_id"] = str(payload["wa_id"])
    if extra_headers:
        for k, v in extra_headers.items():
            if v is not None:
                headers[str(k)] = v
    return headers


class RabbitMQPublisher:
    """Async RabbitMQ publisher targeting topic exchange `ceba.events`."""

    EXCHANGE_NAME = "ceba.events"
    DLX_EXCHANGE_NAME = "ceba.events.dlx"
    EXCHANGE_TYPE = "topic"

    def __init__(
        self,
        rabbitmq_url: Optional[str] = None,
        *,
        channel: Any = None,
        transport: Any = None,
        exchange_name: str = EXCHANGE_NAME,
        dlx_exchange_name: str = DLX_EXCHANGE_NAME,
        exchange_type: str = EXCHANGE_TYPE,
        max_stub_events: int = 1000,
    ) -> None:
        env_url = settings.RABBITMQ_URL or os.getenv("RABBITMQ_URL")
        self.rabbitmq_url: Optional[str] = (
            rabbitmq_url if rabbitmq_url is not None else env_url
        )
        self._injected_channel = channel
        self._injected_transport = transport
        self.exchange_name = exchange_name
        self.dlx_exchange_name = dlx_exchange_name
        self.exchange_type = exchange_type

        self._connection: Any = None
        self._channel: Any = None
        self._exchange: Any = None
        self._connect_lock = asyncio.Lock()
        self._warned_stub = False

        self.published_events: Deque[Dict[str, Any]] = deque(
            maxlen=max(1, int(max_stub_events))
        )

    async def _get_or_declare_exchange(self) -> Any:
        if self._exchange is not None:
            return self._exchange

        async with self._connect_lock:
            if self._exchange is not None:
                return self._exchange

            if self._injected_channel is not None:
                if hasattr(self._injected_channel, "declare_exchange"):
                    exch_type = self.exchange_type
                    try:
                        aio_pika = _import_aio_pika()
                        exch_type = getattr(
                            aio_pika.ExchangeType,
                            self.exchange_type.upper(),
                            self.exchange_type,
                        )
                    except ImportError:
                        pass
                    res = self._injected_channel.declare_exchange(
                        self.exchange_name, type=exch_type, durable=True
                    )
                    self._exchange = (
                        await res if inspect.isawaitable(res) else res
                    )
                    return self._exchange
                return None

            if not self.rabbitmq_url:
                return None

            aio_pika = _import_aio_pika()
            self._connection = await aio_pika.connect_robust(self.rabbitmq_url)
            self._channel = await self._connection.channel()
            exch_type = getattr(
                aio_pika.ExchangeType,
                self.exchange_type.upper(),
                aio_pika.ExchangeType.TOPIC,
            )
            self._exchange = await self._channel.declare_exchange(
                self.exchange_name,
                type=exch_type,
                durable=True,
            )
            await self._channel.declare_exchange(
                self.dlx_exchange_name,
                type=exch_type,
                durable=True,
            )
            return self._exchange

    async def publish(
        self,
        routing_key: str,
        payload: Dict[str, Any],
        *,
        persistent: bool = True,
        message_id: Optional[str] = None,
        headers: Optional[Dict[str, Any]] = None,
    ) -> bool:
        now = datetime.now(timezone.utc)
        delivery_mode = 2 if persistent else 1
        eff_message_id = message_id or (
            str(payload["wamid"])
            if isinstance(payload, dict) and payload.get("wamid")
            else None
        )
        eff_headers = _extract_event_headers(payload, headers)
        body_str = json.dumps(payload, default=str, ensure_ascii=False)
        body_bytes = body_str.encode("utf-8")

        envelope = RabbitMQEnvelope(
            exchange=self.exchange_name,
            exchange_type=self.exchange_type,
            routing_key=routing_key,
            body=body_bytes,
            payload=dict(payload),
            content_type="application/json",
            delivery_mode=delivery_mode,
            message_id=eff_message_id,
            timestamp=now,
            headers=eff_headers,
        )

        # 1. Injectable transport test double
        if self._injected_transport is not None:
            try:
                if hasattr(self._injected_transport, "publish"):
                    res = self._injected_transport.publish(
                        exchange=self.exchange_name,
                        exchange_type=self.exchange_type,
                        routing_key=routing_key,
                        body=body_bytes,
                        payload=dict(payload),
                        delivery_mode=delivery_mode,
                        content_type="application/json",
                        message_id=eff_message_id,
                        timestamp=now,
                        headers=eff_headers,
                    )
                    if inspect.isawaitable(res):
                        await res
                elif callable(self._injected_transport):
                    res = self._injected_transport(envelope)
                    if inspect.isawaitable(res):
                        await res
                else:
                    raise TypeError("Unsupported transport test double")
                return True
            except Exception as exc:
                logger.error(
                    "RabbitMQ injected transport publish failed for %s: %s",
                    routing_key,
                    type(exc).__name__,
                )
                return False

        # 2. Injectable channel test double
        if self._injected_channel is not None:
            try:
                exchange = await self._get_or_declare_exchange()
                if exchange is not None and hasattr(exchange, "publish"):
                    msg_obj: Any = envelope
                    try:
                        aio_pika = _import_aio_pika()
                        dm = (
                            aio_pika.DeliveryMode.PERSISTENT
                            if persistent
                            else aio_pika.DeliveryMode.NOT_PERSISTENT
                        )
                        msg_obj = aio_pika.Message(
                            body=body_bytes,
                            content_type="application/json",
                            delivery_mode=dm,
                            message_id=eff_message_id,
                            timestamp=now,
                            headers=eff_headers,
                        )
                    except ImportError:
                        pass
                    res = exchange.publish(msg_obj, routing_key=routing_key)
                    if inspect.isawaitable(res):
                        await res
                    return True

                if hasattr(self._injected_channel, "basic_publish"):
                    res = self._injected_channel.basic_publish(
                        exchange=self.exchange_name,
                        routing_key=routing_key,
                        body=body_bytes,
                        properties={
                            "content_type": "application/json",
                            "delivery_mode": delivery_mode,
                            "message_id": eff_message_id,
                            "timestamp": now,
                            "headers": eff_headers,
                        },
                    )
                    if inspect.isawaitable(res):
                        await res
                    return True

                if hasattr(self._injected_channel, "publish"):
                    res = self._injected_channel.publish(
                        routing_key=routing_key,
                        body=body_bytes,
                        exchange=self.exchange_name,
                        delivery_mode=delivery_mode,
                        content_type="application/json",
                        message_id=eff_message_id,
                        headers=eff_headers,
                    )
                    if inspect.isawaitable(res):
                        await res
                    return True

                raise TypeError("Unsupported channel test double")
            except Exception as exc:
                logger.error(
                    "RabbitMQ injected channel publish failed for %s: %s",
                    routing_key,
                    type(exc).__name__,
                )
                return False

        # 3. Unconfigured RABBITMQ_URL -> bounded in-memory stub ring buffer
        if not self.rabbitmq_url:
            if not self._warned_stub:
                logger.warning(
                    "RABBITMQ_URL not configured; recording events to bounded in-memory stub"
                )
                self._warned_stub = True
            self.published_events.append(
                {
                    "exchange": self.exchange_name,
                    "exchange_type": self.exchange_type,
                    "routing_key": routing_key,
                    "payload": dict(payload),
                    "content_type": "application/json",
                    "delivery_mode": delivery_mode,
                    "message_id": eff_message_id,
                    "timestamp": now.isoformat(),
                    "headers": eff_headers,
                }
            )
            return True

        # 4. Live aio_pika publish
        try:
            aio_pika = _import_aio_pika()
            exchange = await self._get_or_declare_exchange()
            dm = (
                aio_pika.DeliveryMode.PERSISTENT
                if persistent
                else aio_pika.DeliveryMode.NOT_PERSISTENT
            )
            msg = aio_pika.Message(
                body=body_bytes,
                content_type="application/json",
                delivery_mode=dm,
                message_id=eff_message_id,
                timestamp=now,
                headers=eff_headers,
            )
            await exchange.publish(msg, routing_key=routing_key)
            return True
        except Exception as exc:
            logger.error(
                "RabbitMQ publish failed for routing_key=%s: %s",
                routing_key,
                type(exc).__name__,
            )
            return False

    async def publish_inbound_event(self, event: Dict[str, Any]) -> bool:
        msg_type = str(event.get("message_type") or "unknown").strip().lower()
        routing_key = str(
            event.get("routing_key") or f"whatsapp.inbound.{msg_type}"
        )
        wamid = event.get("wamid")
        return await self.publish(
            routing_key,
            event,
            persistent=True,
            message_id=str(wamid) if wamid is not None else None,
        )

    async def publish_proactive_alert(
        self,
        event: Dict[str, Any],
        *,
        routing_key: str = "proactive.alert.fusion",
    ) -> bool:
        event_id = event.get("event_id")
        return await self.publish(
            routing_key,
            event,
            persistent=True,
            message_id=str(event_id) if event_id is not None else None,
        )

    async def publish_batch(self, events: Sequence[Dict[str, Any]]) -> int:
        published_count = 0
        for event in events:
            if await self.publish_inbound_event(event):
                published_count += 1
        return published_count

    async def close(self) -> None:
        self._exchange = None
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
