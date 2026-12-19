"""
CEBA Kitchen MQTT Ingestion Worker (`KitchenMqttIngestor`).

Subscribes to TLS/QoS-1 agricultural telemetry & spray-schedule topics:
  - `{topic_prefix}/{device_id}/telemetry/{probe_type}` (`soil`, `weather`, `lorawan`)
  - `{topic_prefix}/{device_id}/spray/schedule`

Enforces fail-closed device registry binding, 64 KB payload cap,
topic-vs-payload `device_id` consistency, and automatic CEBA Recipe evaluation +
proactive alert dispatch via `KitchenIngestionService`.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import logging
import os
import re
from typing import Any, Dict, Optional, Tuple, Union
from urllib.parse import urlparse

from app.schemas.kitchen_ingestion import KitchenIngestionResult, MqttIngestionEnvelope
from app.services.kitchen_ingestion import KitchenIngestionService

logger = logging.getLogger("beeyield.mqtt_ingestor")

MAX_MQTT_PAYLOAD_BYTES = 65536  # 64 KB
ALLOWED_MQTT_PROBE_TYPES = frozenset({"soil", "weather", "lorawan"})
_SAFE_DEVICE_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


class MqttIngestionError(ValueError):
    """Base error for invalid or unauthorized MQTT ingestion messages."""


class MqttTopicError(MqttIngestionError):
    """Raised when an MQTT topic violates the `ceba/v1` topic grammar."""


class MqttPayloadTooLargeError(MqttIngestionError):
    """Raised when an MQTT payload exceeds `max_payload_bytes` (64 KB)."""


class MqttDeviceAuthError(PermissionError):
    """Raised fail-closed for unknown devices or topic/payload `device_id` mismatches."""


class KitchenMqttIngestor:
    """Offline-testable MQTT message processor & optional live `aiomqtt` worker."""

    def __init__(
        self,
        ingestion_service: KitchenIngestionService,
        *,
        broker_url: Optional[str] = None,
        topic_prefix: str = "ceba/v1",
        max_payload_bytes: int = MAX_MQTT_PAYLOAD_BYTES,
    ) -> None:
        self.ingestion_service = ingestion_service
        self.broker_url = (broker_url or os.environ.get("MQTT_BROKER_URL") or "").strip() or None
        self.topic_prefix = topic_prefix.strip().strip("/") or "ceba/v1"
        self.max_payload_bytes = max(1, int(max_payload_bytes))

    @property
    def subscription_topics(self) -> Tuple[str, str]:
        return (
            f"{self.topic_prefix}/+/telemetry/+",
            f"{self.topic_prefix}/+/spray/schedule",
        )

    def parse_topic(self, topic: str) -> Tuple[str, str, Optional[str]]:
        """
        Parse and validate an MQTT topic against the CEBA Kitchen grammar:
          - `{prefix}/{device_id}/telemetry/{soil|weather|lorawan}`
          - `{prefix}/{device_id}/spray/schedule`

        Returns `(device_id, kind, probe_type)` where `kind` is `"telemetry"` or
        `"spray_schedule"`.
        """
        raw_topic = str(topic or "").strip()
        if not raw_topic or "+" in raw_topic or "#" in raw_topic or ".." in raw_topic:
            raise MqttTopicError("Invalid or wildcard MQTT topic rejected")

        prefix_parts = [p for p in self.topic_prefix.split("/") if p]
        parts = raw_topic.split("/")
        if any(not seg for seg in parts):
            raise MqttTopicError("Empty segment in MQTT topic")

        if len(parts) != len(prefix_parts) + 3:
            raise MqttTopicError(f"Unsupported MQTT topic structure: {raw_topic}")
        if parts[: len(prefix_parts)] != prefix_parts:
            raise MqttTopicError(f"MQTT topic prefix mismatch: {raw_topic}")

        device_id, category, subkind = parts[len(prefix_parts) :]
        if not _SAFE_DEVICE_ID_RE.match(device_id):
            raise MqttTopicError(f"Invalid device_id in MQTT topic: {device_id}")

        if category == "telemetry":
            probe_type = subkind.lower()
            if probe_type not in ALLOWED_MQTT_PROBE_TYPES:
                raise MqttTopicError(f"Unsupported MQTT telemetry probe_type: {subkind}")
            return device_id, "telemetry", probe_type

        if category == "spray" and subkind == "schedule":
            return device_id, "spray_schedule", None

        raise MqttTopicError(f"Unsupported MQTT topic endpoint: {category}/{subkind}")

    def _decode_payload(
        self,
        raw_payload: Union[bytes, bytearray, str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        if isinstance(raw_payload, dict):
            encoded = json.dumps(raw_payload, separators=(",", ":"), default=str).encode("utf-8")
            if len(encoded) > self.max_payload_bytes:
                raise MqttPayloadTooLargeError(
                    f"MQTT payload exceeds {self.max_payload_bytes} bytes"
                )
            return dict(raw_payload)

        if isinstance(raw_payload, (bytes, bytearray)):
            raw_bytes = bytes(raw_payload)
        elif isinstance(raw_payload, str):
            raw_bytes = raw_payload.encode("utf-8")
        else:
            raise MqttIngestionError("Unsupported MQTT payload type")

        if len(raw_bytes) > self.max_payload_bytes:
            raise MqttPayloadTooLargeError(
                f"MQTT payload exceeds {self.max_payload_bytes} bytes"
            )

        try:
            decoded = json.loads(
                raw_bytes.decode("utf-8"),
                parse_constant=lambda c: (_ for _ in ()).throw(
                    ValueError(f"Non-finite JSON constant '{c}' is not allowed")
                ),
            )
        except Exception as exc:
            raise MqttIngestionError("MQTT payload must be valid UTF-8 JSON") from exc

        if not isinstance(decoded, dict):
            raise MqttIngestionError("MQTT JSON payload must decode to a JSON object")
        return decoded

    def _verify_topic_payload_device_consistency(
        self,
        topic_device_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Fail closed if any payload device identifier conflicts with topic `{device_id}`."""
        candidates = []
        for key in ("device_id", "deviceId", "external_device_id", "sensor_id"):
            val = payload.get(key)
            if val is not None and str(val).strip():
                candidates.append(str(val).strip())

        end_ids = payload.get("end_device_ids")
        if isinstance(end_ids, dict):
            if end_ids.get("device_id") and str(end_ids["device_id"]).strip():
                candidates.append(str(end_ids["device_id"]).strip())
            elif end_ids.get("dev_eui") and str(end_ids["dev_eui"]).strip():
                candidates.append(str(end_ids["dev_eui"]).strip())

        dev_info = payload.get("deviceInfo")
        if isinstance(dev_info, dict) and dev_info.get("devEui") and str(dev_info["devEui"]).strip():
            candidates.append(str(dev_info["devEui"]).strip())

        if not candidates:
            for key in ("dev_eui", "devEUI"):
                val = payload.get(key)
                if val is not None and str(val).strip():
                    candidates.append(str(val).strip())

        topic_norm = topic_device_id.strip().lower()
        for cand in candidates:
            if cand.lower() != topic_norm:
                raise MqttDeviceAuthError(
                    f"Topic device_id '{topic_device_id}' mismatches payload device_id '{cand}'"
                )

    async def handle_message(
        self,
        topic: str,
        payload: Union[bytes, bytearray, str, Dict[str, Any]],
        *,
        qos: int = 1,
        now_utc: Optional[datetime] = None,
    ) -> KitchenIngestionResult:
        """Validate, authorize, normalize, and evaluate one MQTT message."""
        device_id, kind, probe_type = self.parse_topic(topic)
        payload_dict = self._decode_payload(payload)
        self._verify_topic_payload_device_consistency(device_id, payload_dict)

        envelope = MqttIngestionEnvelope(
            topic=topic,
            device_id=device_id,
            kind=kind,  # type: ignore[arg-type]
            probe_type=probe_type,  # type: ignore[arg-type]
            qos=qos,
            payload=payload_dict,
            received_at_utc=now_utc or datetime.now(timezone.utc),
        )

        binding = await self.ingestion_service.resolve_device(envelope.device_id)
        if binding is None:
            raise MqttDeviceAuthError(f"Unknown or unregistered MQTT device_id: {envelope.device_id}")

        binding_with_id = {**binding, "device_id": envelope.device_id}

        if envelope.kind == "telemetry":
            enriched_payload = {
                **envelope.payload,
                "device_id": envelope.device_id,
                "protocol": envelope.payload.get("protocol") or f"mqtt_{envelope.probe_type}",
            }
            return await self.ingestion_service.ingest_telemetry_webhook(
                enriched_payload,
                device_binding=binding_with_id,
                source="mqtt",
                now_utc=now_utc,
            )

        enriched_spray = {**envelope.payload, "device_id": envelope.device_id}
        return await self.ingestion_service.ingest_spray_schedule(
            enriched_spray,
            device_binding=binding_with_id,
            source="mqtt",
            now_utc=now_utc,
        )

    async def run_forever(self, stop_event: Optional[asyncio.Event] = None) -> None:
        """
        Connect to the configured MQTT broker using `aiomqtt` (lazy optional dependency)
        and process QoS 1 messages until `stop_event` is set.
        """
        if not self.broker_url:
            raise RuntimeError("MQTT_BROKER_URL is not configured")

        try:
            import aiomqtt  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "Optional dependency 'aiomqtt' is required to run live MQTT ingestion"
            ) from exc

        parsed = urlparse(self.broker_url)
        hostname = parsed.hostname or "localhost"
        port = parsed.port or (8883 if parsed.scheme == "mqtts" else 1883)
        username = parsed.username or os.environ.get("MQTT_USERNAME") or None
        password = parsed.password or os.environ.get("MQTT_PASSWORD") or None

        tls_params = None
        if parsed.scheme == "mqtts":
            import ssl

            tls_params = aiomqtt.TLSParameters(
                ca_certs=None,
                certfile=None,
                keyfile=None,
                cert_reqs=ssl.CERT_REQUIRED,
                tls_version=ssl.PROTOCOL_TLS_CLIENT,
            )

        async with aiomqtt.Client(
            hostname=hostname,
            port=port,
            username=username,
            password=password,
            tls_params=tls_params,
        ) as client:
            for sub_topic in self.subscription_topics:
                await client.subscribe(sub_topic, qos=1)

            async for message in client.messages:
                if stop_event is not None and stop_event.is_set():
                    break
                try:
                    await self.handle_message(str(message.topic), message.payload, qos=1)
                except Exception as exc:
                    logger.warning(
                        "Dropped invalid/unauthorized MQTT message on %s: %s",
                        message.topic,
                        exc,
                    )
