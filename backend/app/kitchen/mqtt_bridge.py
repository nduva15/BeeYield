"""
CEBA Kitchen Async MQTT Bridge Worker (`app/kitchen/mqtt_bridge.py`)
====================================================================
Connects to local estate LoRaWAN gateways or TLS MQTT brokers (EMQX/Mosquitto
on port 8883) via `aiomqtt`, decouples broker reads from downstream RabbitMQ
publishing through a bounded `asyncio.Queue` + `asyncio.TaskGroup` worker pool,
and automatically reconnects on `aiomqtt.MqttError`.

Supported MQTT Topic Patterns:
  - Native CEBA Kitchen: `ceba/kitchen/{tenant_id}/devices/{device_id}/telemetry`
  - ChirpStack v4 MQTT:  `application/{app_id}/device/{dev_eui}/event/up`
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import inspect
import json
import logging
import os
import ssl
from typing import Any, Optional
import uuid

from app.kitchen.webhooks import apply_field_map

logger = logging.getLogger("ceba.kitchen.mqtt_bridge")

MAX_MQTT_BRIDGE_PAYLOAD_BYTES = 65536  # 64 KB cap
RECONNECT_SECONDS = 5


def _reject_non_finite(const: str) -> Any:
    raise ValueError(f"Non-finite JSON constant '{const}' is not allowed")


def parse_mqtt_topic(topic: str, payload: dict[str, Any]) -> tuple[str | None, str | None, dict[str, Any], str]:
    """
    Returns `(tenant_hint, device_id, raw_metrics, source_protocol)`.
    Supports both native CEBA Kitchen topics and ChirpStack v4 MQTT uplinks.
    """
    if not isinstance(topic, str) or not isinstance(payload, dict):
        return None, None, {}, "unknown"

    parts = topic.strip().split("/")

    # Pattern A: ceba/kitchen/{tenant_id}/devices/{device_id}/telemetry
    if (
        len(parts) == 6
        and parts[0] == "ceba"
        and parts[1] == "kitchen"
        and parts[3] == "devices"
        and parts[5] == "telemetry"
        and parts[2]
        and parts[4]
    ):
        raw_metrics = payload.get("metrics", payload)
        if not isinstance(raw_metrics, dict):
            return None, None, {}, "unknown"
        return parts[2], parts[4].upper(), raw_metrics, "mqtt_kitchen"

    # Pattern B: application/{app_id}/device/{dev_eui}/event/up (ChirpStack v4)
    if (
        len(parts) == 6
        and parts[0] == "application"
        and parts[2] == "device"
        and parts[4] == "event"
        and parts[5] == "up"
        and parts[3]
    ):
        decoded = payload.get("object")
        if decoded is None and isinstance(payload.get("objectJSON"), str) and payload["objectJSON"].strip():
            decoded = json.loads(payload["objectJSON"], parse_constant=_reject_non_finite)
        if isinstance(decoded, dict):
            return None, parts[3].upper(), decoded, "mqtt_chirpstack_v4"

    return None, None, {}, "unknown"


async def process_mqtt_message(
    topic: str,
    raw_bytes: bytes,
    db: Any,
    rmq_exchange: Any,
) -> Optional[dict[str, Any]]:
    """
    Validate, resolve tenant device ownership from DB registry, apply `field_map_json`,
    and publish a persistent `kitchen.telemetry.<namespace>` event to `rmq_exchange`.
    Returns the published event dict, or `None` if dropped.
    """
    if len(raw_bytes) > MAX_MQTT_BRIDGE_PAYLOAD_BYTES:
        logger.warning("Dropped oversized MQTT message (%d bytes) on topic=%s", len(raw_bytes), topic)
        return None

    payload = json.loads(raw_bytes.decode("utf-8"), parse_constant=_reject_non_finite)
    if not isinstance(payload, dict):
        return None

    tenant_hint, device_id, raw_metrics, source = parse_mqtt_topic(topic, payload)
    if not device_id or not raw_metrics:
        return None

    # Resolve device ownership strictly from DB registry (never trust unverified MQTT topic alone)
    dev = await db.get_kitchen_device_by_eui(device_id, expected_farmer_id=tenant_hint)
    if not dev:
        logger.warning("Dropped unregistered MQTT device_id=%s topic=%s", device_id, topic)
        return None

    namespace = "soil" if dev["device_type"] == "soil_probe" else "weather"
    if dev["device_type"] == "hive_scale":
        namespace = "hive_external"

    clean_metrics = apply_field_map(raw_metrics, dev.get("field_map_json") or {})
    now = datetime.now(timezone.utc)

    touch_fn = getattr(db, "touch_device_last_seen", None)
    if callable(touch_fn):
        try:
            res = touch_fn(dev["device_id"], seen_at=now)
            if inspect.isawaitable(res):
                await res
        except Exception:
            pass

    event = {
        "event_id": f"kit_{uuid.uuid4().hex[:12].upper()}",
        "source": source,
        "owner_farmer_id": dev["owner_farmer_id"],
        "device_id": dev["device_id"],
        "block_id": dev["block_id"],
        "hive_id": dev.get("hive_id"),
        "namespace": namespace,
        "metrics": clean_metrics,
        "observed_at_utc": now.isoformat().replace("+00:00", "Z"),
    }

    routing_key = f"kitchen.telemetry.{namespace}"
    body_bytes = json.dumps(event, default=str).encode("utf-8")

    try:
        import aio_pika  # type: ignore[import-not-found]

        msg: Any = aio_pika.Message(
            body=body_bytes,
            content_type="application/json",
            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            message_id=event["event_id"],
        )
    except ImportError:
        msg = {
            "body": body_bytes,
            "content_type": "application/json",
            "delivery_mode": 2,
            "message_id": event["event_id"],
        }

    pub_res = rmq_exchange.publish(msg, routing_key=routing_key)
    if inspect.isawaitable(pub_res):
        await pub_res
    return event


async def _worker_loop(
    queue: asyncio.Queue[tuple[str, bytes]],
    db: Any,
    rmq_exchange: Any,
) -> None:
    while True:
        topic, raw_bytes = await queue.get()
        try:
            await process_mqtt_message(topic, raw_bytes, db, rmq_exchange)
        except Exception:
            logger.exception("Failed processing MQTT message on topic=%s", topic)
        finally:
            queue.task_done()


async def run_mqtt_bridge(db: Any, *, stop_event: Optional[asyncio.Event] = None) -> None:
    """
    Connect to the configured Kitchen MQTT broker via `aiomqtt` and bridge
    valid uplinks onto RabbitMQ `ceba.events` with bounded queue backpressure.
    """
    import aio_pika  # type: ignore[import-not-found]
    import aiomqtt  # type: ignore[import-not-found]

    mqtt_host = os.environ["KITCHEN_MQTT_HOST"]
    mqtt_port = int(os.getenv("KITCHEN_MQTT_PORT", "8883"))
    mqtt_user = os.getenv("KITCHEN_MQTT_USER")
    mqtt_pass = os.getenv("KITCHEN_MQTT_PASS")
    mqtt_use_tls = os.getenv("KITCHEN_MQTT_TLS", "true").lower() == "true"
    rabbitmq_url = os.environ["RABBITMQ_URL"]
    worker_count = max(1, int(os.getenv("KITCHEN_MQTT_WORKERS", "4")))

    rmq_conn = await aio_pika.connect_robust(rabbitmq_url)
    rmq_chan = await rmq_conn.channel()
    rmq_exchange = await rmq_chan.declare_exchange(
        "ceba.events", aio_pika.ExchangeType.TOPIC, durable=True
    )

    queue: asyncio.Queue[tuple[str, bytes]] = asyncio.Queue(maxsize=500)
    tls_ctx = ssl.create_default_context() if mqtt_use_tls else None

    try:
        while stop_event is None or not stop_event.is_set():
            try:
                async with aiomqtt.Client(
                    hostname=mqtt_host,
                    port=mqtt_port,
                    username=mqtt_user,
                    password=mqtt_pass,
                    tls_context=tls_ctx,
                    identifier=f"ceba-kitchen-bridge-{uuid.uuid4().hex[:6]}",
                ) as client:
                    await client.subscribe("ceba/kitchen/+/devices/+/telemetry", qos=1)
                    await client.subscribe("application/+/device/+/event/up", qos=1)
                    logger.info("Connected to Kitchen MQTT broker %s:%d", mqtt_host, mqtt_port)

                    async with asyncio.TaskGroup() as tg:
                        workers = [
                            tg.create_task(_worker_loop(queue, db, rmq_exchange))
                            for _ in range(worker_count)
                        ]
                        try:
                            async for msg in client.messages:
                                if stop_event is not None and stop_event.is_set():
                                    break
                                await queue.put((str(msg.topic), bytes(msg.payload)))
                        finally:
                            await queue.join()
                            for w in workers:
                                w.cancel()
            except* aiomqtt.MqttError as exc_group:
                logger.warning(
                    "MQTT connection lost (%s). Reconnecting in %ds...",
                    exc_group.exceptions,
                    RECONNECT_SECONDS,
                )
                await asyncio.sleep(RECONNECT_SECONDS)
    finally:
        await rmq_conn.close()
