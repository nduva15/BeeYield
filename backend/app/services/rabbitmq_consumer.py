"""
RabbitMQ Topic Consumer & Topology Manager (`ceba.events` / `ceba.events.dlx`)
=============================================================================
Declares the CEBA AI v2 RabbitMQ topology:
  - Topic exchange: `ceba.events` (durable)
  - Dead-letter topic exchange: `ceba.events.dlx` (durable)
  - Durable queues with DLX (`x-dead-letter-exchange: ceba.events.dlx`):
      * `wa.inbound.text`        <- `whatsapp.inbound.text`
      * `wa.inbound.audio`       <- `whatsapp.inbound.audio`, `whatsapp.inbound.voice`
      * `wa.inbound.image`       <- `whatsapp.inbound.image`, `whatsapp.inbound.document`
      * `wa.inbound.interactive` <- `whatsapp.inbound.interactive`, `whatsapp.inbound.button`
      * `wa.proactive.alerts`    <- `proactive.alert.#`, `fusion.event.#`
      * `ceba.whatsapp.inbound`  <- `whatsapp.inbound.*` (legacy compatibility)
  - Durable DLQ: `wa.events.dlq` <- `#` on `ceba.events.dlx`

Delegates cleanly to `InboundWorker` and `ProactiveWorker` without duplicating
AI, vision, or WhatsApp dispatch logic. Imports `aio_pika` lazily so unit tests
and lightweight environments without a live broker remain import-safe.
"""

from __future__ import annotations

import argparse
import asyncio
import inspect
import json
import logging
import os
from typing import Any, Dict, Optional, Sequence, Tuple

from app.core.config import settings
from app.kitchen.consumer import handle_kitchen_event
from app.repositories.ceba_kitchen_repository import CebaKitchenRepository
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.inbound_worker import InboundWorker
from app.services.proactive_worker import ProactiveWorker
from app.services.whatsapp_client import WhatsAppClient

logger = logging.getLogger("beeyield.rabbitmq_consumer")

EXCHANGE_NAME = "ceba.events"
DLX_EXCHANGE_NAME = "ceba.events.dlx"
DLQ_NAME = "wa.events.dlq"
LEGACY_INBOUND_QUEUE = "ceba.whatsapp.inbound"

QUEUE_BINDINGS: Dict[str, Tuple[str, ...]] = {
    "wa.inbound.text": ("whatsapp.inbound.text",),
    "wa.inbound.audio": ("whatsapp.inbound.audio", "whatsapp.inbound.voice"),
    "wa.inbound.image": ("whatsapp.inbound.image", "whatsapp.inbound.document"),
    "wa.inbound.interactive": ("whatsapp.inbound.interactive", "whatsapp.inbound.button"),
    "wa.proactive.alerts": ("proactive.alert.#", "fusion.event.#"),
    "kitchen.events": ("kitchen.telemetry.#", "kitchen.events.#"),
}

ROLE_QUEUES: Dict[str, Tuple[str, ...]] = {
    "media": ("wa.inbound.image", "wa.inbound.audio"),
    "proactive": ("wa.proactive.alerts",),
    "kitchen": ("kitchen.events",),
    "inbound": (
        "wa.inbound.text",
        "wa.inbound.audio",
        "wa.inbound.image",
        "wa.inbound.interactive",
    ),
    "legacy": (LEGACY_INBOUND_QUEUE,),
    "all": (
        "wa.inbound.text",
        "wa.inbound.audio",
        "wa.inbound.image",
        "wa.inbound.interactive",
        "wa.proactive.alerts",
        "kitchen.events",
    ),
}


def _import_aio_pika() -> Any:
    import aio_pika  # type: ignore[import-not-found]

    return aio_pika


async def _maybe_await(val: Any) -> Any:
    if inspect.isawaitable(val):
        return await val
    return val


async def declare_ceba_topology(
    channel: Any,
    *,
    exchange_name: str = EXCHANGE_NAME,
    dlx_exchange_name: str = DLX_EXCHANGE_NAME,
    dlq_name: str = DLQ_NAME,
    declare_legacy_queue: bool = True,
    aio_pika_mod: Any = None,
) -> Dict[str, Any]:
    """Declare exchanges, durable queues, DLX/DLQ, and bindings on `channel`."""
    ex_type: Any = "topic"
    if aio_pika_mod is not None:
        ex_type = aio_pika_mod.ExchangeType.TOPIC
    else:
        try:
            ap = _import_aio_pika()
            ex_type = ap.ExchangeType.TOPIC
        except ImportError:
            pass

    events_ex = await _maybe_await(
        channel.declare_exchange(exchange_name, type=ex_type, durable=True)
    )
    dlx_ex = await _maybe_await(
        channel.declare_exchange(dlx_exchange_name, type=ex_type, durable=True)
    )

    dlq = await _maybe_await(channel.declare_queue(dlq_name, durable=True))
    await _maybe_await(dlq.bind(dlx_ex, routing_key="#"))

    queues: Dict[str, Any] = {dlq_name: dlq}
    dlx_args = {"x-dead-letter-exchange": dlx_exchange_name}

    for q_name, bindings in QUEUE_BINDINGS.items():
        queue = await _maybe_await(
            channel.declare_queue(q_name, durable=True, arguments=dlx_args)
        )
        for key in bindings:
            await _maybe_await(queue.bind(events_ex, routing_key=key))
        queues[q_name] = queue

    if declare_legacy_queue:
        legacy_q = await _maybe_await(
            channel.declare_queue(LEGACY_INBOUND_QUEUE, durable=True, arguments=dlx_args)
        )
        await _maybe_await(legacy_q.bind(events_ex, routing_key="whatsapp.inbound.*"))
        queues[LEGACY_INBOUND_QUEUE] = legacy_q

    return {
        "exchange": events_ex,
        "dlx_exchange": dlx_ex,
        "dlq": dlq,
        "queues": queues,
    }


class RabbitMQConsumer:
    """Role-aware RabbitMQ consumer delegating to `InboundWorker` and `ProactiveWorker`."""

    def __init__(
        self,
        *,
        rabbitmq_url: Optional[str] = None,
        repo: Optional[Any] = None,
        client: Optional[Any] = None,
        inbound_worker: Optional[InboundWorker] = None,
        proactive_worker: Optional[ProactiveWorker] = None,
        kitchen_db: Optional[Any] = None,
        recipe_repo: Optional[Any] = None,
        role: str = "all",
        prefetch_count: int = 4,
        declare_legacy_queue: bool = True,
        channel: Any = None,
    ) -> None:
        env_url = settings.RABBITMQ_URL or os.getenv("RABBITMQ_URL")
        self.rabbitmq_url: Optional[str] = (
            rabbitmq_url if rabbitmq_url is not None else env_url
        )
        self.repo = repo if repo is not None else WhatsAppV27Repository()
        self.client = client if client is not None else WhatsAppClient()
        self.kitchen_db = kitchen_db if kitchen_db is not None else CebaKitchenRepository()
        self.recipe_repo = recipe_repo
        self.proactive_worker = (
            proactive_worker
            if proactive_worker is not None
            else ProactiveWorker(
                repo=self.repo,
                client=self.client,
                recipe_repo=self.recipe_repo,
            )
        )
        self.inbound_worker = (
            inbound_worker
            if inbound_worker is not None
            else InboundWorker(
                repo=self.repo,
                client=self.client,
                proactive_worker=self.proactive_worker,
            )
        )

        norm_role = str(role or "all").strip().lower()
        if norm_role not in ROLE_QUEUES:
            raise ValueError(
                f"Invalid RabbitMQConsumer role {role!r}; expected one of {sorted(ROLE_QUEUES)}"
            )
        self.role = norm_role
        self.queue_names: Tuple[str, ...] = ROLE_QUEUES[norm_role]
        self.prefetch_count = max(1, int(prefetch_count))
        self.declare_legacy_queue = bool(declare_legacy_queue)

        self._injected_channel = channel
        self._connection: Any = None
        self._channel: Any = None
        self._topology: Dict[str, Any] = {}
        self._running = False

    async def dispatch_payload(
        self, routing_key: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Route a decoded JSON event to CEBA Kitchen, `ProactiveWorker`, or `InboundWorker`."""
        key = str(routing_key or "").strip().lower()
        if key.startswith("kitchen.") or (
            "owner_farmer_id" in payload and "namespace" in payload and "block_id" in payload
        ):
            return await handle_kitchen_event(
                payload,
                db=self.kitchen_db,
                wa=self.client,
                recipe_repo=self.recipe_repo,
                proactive_worker=self.proactive_worker,
                wa_repo=self.repo,
            )

        if key.startswith(("proactive.", "fusion.")) or (
            "track" in payload and "tier" in payload and "wamid" not in payload
        ):
            if str(payload.get("action") or "").strip().lower() == "daily_digest":
                briefs = payload.get("briefs") or ()
                return await self.proactive_worker.run_daily_digest(briefs=briefs)
            return await self.proactive_worker.process_fusion_event(payload)

        if "wamid" in payload and "wa_id" in payload and "message_type" in payload:
            return await self.inbound_worker.process_event(payload)
        return await self.inbound_worker.handle_event(key, payload)

    async def _on_message(self, message: Any) -> None:
        routing_key = str(getattr(message, "routing_key", "") or "")
        try:
            raw_body = message.body.decode("utf-8")
            payload = json.loads(raw_body)
        except Exception:
            logger.warning("Dropping malformed JSON message on routing_key=%s", routing_key)
            if hasattr(message, "nack"):
                await _maybe_await(message.nack(requeue=False))
            return

        if not isinstance(payload, dict):
            logger.warning("Dropping non-dict payload on routing_key=%s", routing_key)
            if hasattr(message, "nack"):
                await _maybe_await(message.nack(requeue=False))
            return

        try:
            await self.dispatch_payload(routing_key, payload)
            if hasattr(message, "ack"):
                await _maybe_await(message.ack())
        except Exception as exc:
            logger.exception(
                "Unhandled error processing RabbitMQ message routing_key=%s: %s",
                routing_key,
                type(exc).__name__,
            )
            if hasattr(message, "nack"):
                await _maybe_await(message.nack(requeue=False))

    async def start(self) -> None:
        """Declare topology and start consuming configured role queues."""
        ap_mod: Any = None
        if self._injected_channel is not None:
            self._channel = self._injected_channel
        else:
            if not self.rabbitmq_url:
                raise RuntimeError("RABBITMQ_URL is required to start RabbitMQConsumer")
            ap_mod = _import_aio_pika()
            self._connection = await ap_mod.connect_robust(self.rabbitmq_url)
            self._channel = await self._connection.channel()
            if hasattr(self._channel, "set_qos"):
                await _maybe_await(self._channel.set_qos(prefetch_count=self.prefetch_count))

        self._topology = await declare_ceba_topology(
            self._channel,
            declare_legacy_queue=self.declare_legacy_queue,
            aio_pika_mod=ap_mod,
        )
        self._running = True
        queues_map: Dict[str, Any] = self._topology.get("queues", {})
        for q_name in self.queue_names:
            queue = queues_map.get(q_name)
            if queue is not None and hasattr(queue, "consume"):
                await _maybe_await(queue.consume(self._on_message))
        logger.info(
            "RabbitMQConsumer started role=%s queues=%s",
            self.role,
            self.queue_names,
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
                await _maybe_await(self._channel.close())
            except Exception:
                pass
            self._channel = None
        if self._connection is not None and hasattr(self._connection, "close"):
            try:
                await _maybe_await(self._connection.close())
            except Exception:
                pass
            self._connection = None


def main(argv: Optional[Sequence[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="BeeYield CEBA RabbitMQ Worker")
    parser.add_argument(
        "--role",
        choices=sorted(ROLE_QUEUES.keys()),
        default=os.getenv("CEBA_WORKER_ROLE", "all"),
        help="Worker queue role to consume.",
    )
    parser.add_argument(
        "--prefetch",
        type=int,
        default=int(os.getenv("RABBITMQ_PREFETCH", "4")),
        help="AMQP channel prefetch count.",
    )
    args = parser.parse_args(argv)
    consumer = RabbitMQConsumer(role=args.role, prefetch_count=args.prefetch)
    asyncio.run(consumer.run_forever())


__all__ = [
    "DLQ_NAME",
    "DLX_EXCHANGE_NAME",
    "EXCHANGE_NAME",
    "LEGACY_INBOUND_QUEUE",
    "QUEUE_BINDINGS",
    "ROLE_QUEUES",
    "RabbitMQConsumer",
    "declare_ceba_topology",
    "main",
]


if __name__ == "__main__":
    main()
