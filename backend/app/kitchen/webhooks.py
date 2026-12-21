"""
CEBA Kitchen FastAPI Public Webhook & Crop-Spray Ingestion Router
=================================================================
Exposes four tenant-scoped production entry points under `/v1/kitchen`:
  1. `POST /v1/kitchen/ingest/chirpstack`  — ChirpStack v4 HTTP integration (`?event=up`)
  2. `POST /v1/kitchen/ingest/ttn`         — The Things Stack (TTN) v3 webhook
  3. `POST /v1/kitchen/ingest/generic`     — Generic JSON soil/weather/hive sensor uplink
  4. `POST /v1/kitchen/events/crop-spray`  — HMAC-signed crop-spray schedule & bee-safety trigger
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import inspect
import json
import logging
import math
import os
from typing import Any, Literal, Optional
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator, model_validator

from app.repositories.ceba_kitchen_repository import CebaKitchenRepository
from app.services.rabbitmq_publisher import RabbitMQPublisher

logger = logging.getLogger("ceba.kitchen.webhooks")

router = APIRouter(prefix="/v1/kitchen", tags=["ceba-kitchen"])

MAX_KITCHEN_BODY_BYTES = 131072  # 128 KB (mirrors APISIX client-control)

_DEFAULT_KITCHEN_DB: Optional[CebaKitchenRepository] = None
_DEFAULT_PUBLISHER: Optional[RabbitMQPublisher] = None


class _NonFiniteJsonError(ValueError):
    """Raised when incoming JSON contains NaN, Infinity, or -Infinity."""


def _reject_non_finite(const: str) -> Any:
    raise _NonFiniteJsonError(f"Non-finite JSON constant '{const}' is not allowed")


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _get_kitchen_db(request: Request) -> Any:
    global _DEFAULT_KITCHEN_DB
    state = getattr(getattr(request, "app", None), "state", None)
    if state is not None:
        kitchen_db = getattr(state, "kitchen_db", None)
        if kitchen_db is not None:
            return kitchen_db
        legacy_db = getattr(state, "db", None)
        if legacy_db is not None and hasattr(legacy_db, "get_kitchen_api_key_by_hash"):
            return legacy_db

    if _DEFAULT_KITCHEN_DB is None:
        session_factory = None
        try:
            from sqlalchemy.ext.asyncio import async_sessionmaker
            from app.db.cnpg_engines import get_rw_engine

            engine = get_rw_engine()
            if engine is not None:
                session_factory = async_sessionmaker(engine, expire_on_commit=False)
        except Exception:
            session_factory = None
        _DEFAULT_KITCHEN_DB = CebaKitchenRepository(session_factory=session_factory)
    return _DEFAULT_KITCHEN_DB


def _get_kitchen_publisher(request: Request) -> Any:
    state = getattr(getattr(request, "app", None), "state", None)
    if state is not None:
        pub = getattr(state, "kitchen_publisher", None)
        if pub is not None:
            return pub
    return None


async def _read_bounded_body(request: Request) -> bytes:
    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            if int(raw_len) > MAX_KITCHEN_BODY_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Payload exceeds maximum allowed size of {MAX_KITCHEN_BODY_BYTES} bytes",
                )
        except ValueError:
            pass

    raw_body = await request.body()
    if len(raw_body) > MAX_KITCHEN_BODY_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Payload exceeds maximum allowed size of {MAX_KITCHEN_BODY_BYTES} bytes",
        )
    return raw_body


def _parse_json_object(raw_body: bytes) -> dict[str, Any]:
    try:
        parsed = json.loads(raw_body.decode("utf-8"), parse_constant=_reject_non_finite)
    except _NonFiniteJsonError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON payload") from exc

    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="Webhook payload must be a JSON object")
    return parsed


# ---------------------------------------------------------------------------
# Auth & Tenant Resolution
# ---------------------------------------------------------------------------

async def authenticate_kitchen_client(
    request: Request,
    x_kitchen_api_key: str = Header(..., alias="X-Kitchen-API-Key"),
    x_ceba_signature: str | None = Header(default=None, alias="X-CEBA-Signature-256"),
) -> dict[str, Any]:
    """
    Validates X-Kitchen-API-Key against SHA-256 hash in CloudNativePG.
    If X-CEBA-Signature-256 is provided (required for crop-spray endpoints),
    verifies HMAC-SHA256 over the raw request body.
    """
    raw_body = await _read_bounded_body(request)
    db = _get_kitchen_db(request)
    key_hash = hashlib.sha256(x_kitchen_api_key.encode("utf-8")).hexdigest()
    key_record = await db.get_kitchen_api_key_by_hash(key_hash)
    if not key_record or not key_record.get("enabled"):
        raise HTTPException(status_code=401, detail="Invalid or disabled Kitchen API key")

    if x_ceba_signature is not None:
        expected = hmac.new(
            str(key_record["hmac_secret"]).encode("utf-8"), raw_body, hashlib.sha256
        ).hexdigest()
        received = x_ceba_signature.strip().removeprefix("sha256=").strip()
        if not received or not hmac.compare_digest(expected, received):
            raise HTTPException(status_code=401, detail="Invalid HMAC signature")

    return key_record


# ---------------------------------------------------------------------------
# Canonical Internal Event & Payload Schemas
# ---------------------------------------------------------------------------

class GenericTelemetryIn(BaseModel):
    device_id: str = Field(..., min_length=4, max_length=64)
    timestamp_utc: datetime | None = None
    metrics: dict[str, float | int | bool | str]

    @field_validator("metrics")
    @classmethod
    def _validate_finite_metrics(
        cls, value: dict[str, float | int | bool | str]
    ) -> dict[str, float | int | bool | str]:
        for k, v in value.items():
            if isinstance(v, float) and not math.isfinite(v):
                raise ValueError(f"Metric '{k}' must be a finite number")
        return value


class CropSprayEventIn(BaseModel):
    block_id: str = Field(..., min_length=1, max_length=120, examples=["BLOCK-AVOCADO-A"])
    chemical_name: str = Field(..., min_length=1, max_length=160, examples=["Lambda-cyhalothrin"])
    bee_toxicity: Literal["LOW", "MODERATE", "HIGH_CONTACT"]
    starts_at_utc: datetime
    ends_at_utc: datetime
    reentry_hours: int = Field(default=24, ge=0, le=168)
    status: Literal["SCHEDULED", "ACTIVE", "COMPLETED", "CANCELLED"] = "SCHEDULED"

    @field_validator("block_id", "chemical_name")
    @classmethod
    def _strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned

    @model_validator(mode="after")
    def _validate_time_window(self) -> "CropSprayEventIn":
        self.starts_at_utc = _ensure_utc(self.starts_at_utc)
        self.ends_at_utc = _ensure_utc(self.ends_at_utc)
        if self.ends_at_utc < self.starts_at_utc:
            raise ValueError("ends_at_utc must be greater than or equal to starts_at_utc")
        return self


def apply_field_map(raw_metrics: dict[str, Any], field_map: dict[str, str]) -> dict[str, Any]:
    """
    Maps vendor codec keys (e.g. Dragino LSE01 'water_SOIL', 'temp_SOIL')
    to canonical CEBA Kitchen keys (e.g. 'moisture_pct', 'temp_c').
    """
    normalized: dict[str, Any] = {}
    for raw_k, val in raw_metrics.items():
        if val is None:
            continue
        if isinstance(val, float) and not math.isfinite(val):
            continue
        target_k = field_map.get(raw_k, raw_k)
        normalized[target_k] = val
    return normalized


async def publish_kitchen_event(
    routing_key: str,
    event: dict[str, Any],
    *,
    publisher: Any = None,
) -> bool:
    """Publish a persistent CEBA Kitchen event onto the `ceba.events` topic exchange."""
    global _DEFAULT_PUBLISHER

    if publisher is not None:
        if hasattr(publisher, "publish"):
            res = publisher.publish(
                routing_key,
                event,
                persistent=True,
                message_id=event.get("event_id"),
            )
            return bool(await res if inspect.isawaitable(res) else res)
        if callable(publisher):
            res = publisher(routing_key, event)
            if inspect.isawaitable(res):
                await res
            return True

    rabbitmq_url = os.getenv("RABBITMQ_URL")
    if rabbitmq_url:
        try:
            import aio_pika  # type: ignore[import-not-found]

            connection = await aio_pika.connect_robust(rabbitmq_url)
            async with connection:
                channel = await connection.channel()
                exchange = await channel.declare_exchange(
                    "ceba.events", aio_pika.ExchangeType.TOPIC, durable=True
                )
                await exchange.publish(
                    aio_pika.Message(
                        body=json.dumps(event, default=str).encode("utf-8"),
                        content_type="application/json",
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                        message_id=event["event_id"],
                    ),
                    routing_key=routing_key,
                )
            return True
        except Exception as exc:
            logger.error("Failed publishing Kitchen event %s: %s", routing_key, type(exc).__name__)
            return False

    if _DEFAULT_PUBLISHER is None:
        _DEFAULT_PUBLISHER = RabbitMQPublisher()
    return await _DEFAULT_PUBLISHER.publish(
        routing_key,
        event,
        persistent=True,
        message_id=event.get("event_id"),
    )


def _namespace_for_device_type(device_type: str) -> str:
    if device_type == "soil_probe":
        return "soil"
    if device_type == "hive_scale":
        return "hive_external"
    return "weather"


async def _normalize_and_queue_device_uplink(
    db: Any,
    background_tasks: BackgroundTasks,
    owner_farmer_id: str,
    device_id: str,
    raw_metrics: dict[str, Any],
    observed_at: datetime,
    source_protocol: str,
    *,
    publisher: Any = None,
) -> dict[str, Any]:
    dev = await db.get_kitchen_device(owner_farmer_id, device_id.upper())
    if not dev:
        raise HTTPException(
            status_code=404,
            detail=f"Device '{device_id}' is not registered under this Kitchen tenant",
        )

    namespace = _namespace_for_device_type(str(dev["device_type"]))
    clean_metrics = apply_field_map(raw_metrics, dev.get("field_map_json") or {})
    obs_utc = _ensure_utc(observed_at)

    touch_fn = getattr(db, "touch_device_last_seen", None)
    if callable(touch_fn):
        try:
            res = touch_fn(dev["device_id"], seen_at=obs_utc)
            if inspect.isawaitable(res):
                await res
        except Exception:
            pass

    event = {
        "event_id": f"kit_{uuid.uuid4().hex[:12].upper()}",
        "source": source_protocol,
        "owner_farmer_id": owner_farmer_id,
        "device_id": dev["device_id"],
        "block_id": dev["block_id"],
        "hive_id": dev.get("hive_id"),
        "namespace": namespace,
        "metrics": clean_metrics,
        "observed_at_utc": obs_utc.isoformat().replace("+00:00", "Z"),
    }

    background_tasks.add_task(
        publish_kitchen_event,
        f"kitchen.telemetry.{namespace}",
        event,
        publisher=publisher,
    )
    return {
        "status": "accepted",
        "event_id": event["event_id"],
        "mapped_keys": list(clean_metrics.keys()),
    }


def _require_scope(client: dict[str, Any], scope: str) -> None:
    scopes = client.get("allowed_scopes") or []
    if scope not in scopes:
        raise HTTPException(status_code=403, detail=f"API key lacks '{scope}' scope")


# ---------------------------------------------------------------------------
# 1. ChirpStack v4 HTTP Integration Webhook
# ---------------------------------------------------------------------------

@router.post("/ingest/chirpstack")
async def ingest_chirpstack_v4(
    request: Request,
    background_tasks: BackgroundTasks,
    event: str = Query(default="up"),
    client: dict[str, Any] = Depends(authenticate_kitchen_client),
):
    _require_scope(client, "ingest:telemetry")
    if event != "up":
        return {
            "status": "ignored",
            "reason": f"ChirpStack event '{event}' not used for telemetry",
        }

    raw_body = await _read_bounded_body(request)
    body = _parse_json_object(raw_body)
    dev_eui = (body.get("deviceInfo") or {}).get("devEui") if isinstance(body.get("deviceInfo"), dict) else None
    decoded = body.get("object")
    if decoded is None and isinstance(body.get("objectJSON"), str) and body["objectJSON"].strip():
        decoded = _parse_json_object(body["objectJSON"].encode("utf-8"))

    if not dev_eui or not isinstance(decoded, dict):
        raise HTTPException(
            status_code=422, detail="Missing deviceInfo.devEui or decoded 'object'"
        )

    ts_raw = body.get("time")
    try:
        observed_at = (
            datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00"))
            if ts_raw
            else datetime.now(timezone.utc)
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid ISO-8601 'time' field") from exc

    return await _normalize_and_queue_device_uplink(
        db=_get_kitchen_db(request),
        background_tasks=background_tasks,
        owner_farmer_id=client["owner_farmer_id"],
        device_id=str(dev_eui),
        raw_metrics=decoded,
        observed_at=observed_at,
        source_protocol="chirpstack_v4",
        publisher=_get_kitchen_publisher(request),
    )


# ---------------------------------------------------------------------------
# 2. The Things Stack (TTN) v3 Webhook
# ---------------------------------------------------------------------------

@router.post("/ingest/ttn")
async def ingest_ttn_v3(
    request: Request,
    background_tasks: BackgroundTasks,
    client: dict[str, Any] = Depends(authenticate_kitchen_client),
):
    _require_scope(client, "ingest:telemetry")
    raw_body = await _read_bounded_body(request)
    body = _parse_json_object(raw_body)
    end_ids = body.get("end_device_ids") if isinstance(body.get("end_device_ids"), dict) else {}
    dev_eui = end_ids.get("dev_eui") or end_ids.get("device_id")
    uplink = body.get("uplink_message") if isinstance(body.get("uplink_message"), dict) else {}
    decoded = uplink.get("decoded_payload")

    if not dev_eui or not isinstance(decoded, dict):
        raise HTTPException(
            status_code=422, detail="Missing end_device_ids.dev_eui or decoded_payload"
        )

    ts_raw = uplink.get("received_at") or body.get("received_at")
    try:
        observed_at = (
            datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00"))
            if ts_raw
            else datetime.now(timezone.utc)
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid ISO-8601 'received_at' field") from exc

    return await _normalize_and_queue_device_uplink(
        db=_get_kitchen_db(request),
        background_tasks=background_tasks,
        owner_farmer_id=client["owner_farmer_id"],
        device_id=str(dev_eui),
        raw_metrics=decoded,
        observed_at=observed_at,
        source_protocol="ttn_v3",
        publisher=_get_kitchen_publisher(request),
    )


# ---------------------------------------------------------------------------
# 3. Generic External Sensor Webhook
# ---------------------------------------------------------------------------

@router.post("/ingest/generic")
async def ingest_generic_sensor(
    payload: GenericTelemetryIn,
    request: Request,
    background_tasks: BackgroundTasks,
    client: dict[str, Any] = Depends(authenticate_kitchen_client),
):
    _require_scope(client, "ingest:telemetry")
    return await _normalize_and_queue_device_uplink(
        db=_get_kitchen_db(request),
        background_tasks=background_tasks,
        owner_farmer_id=client["owner_farmer_id"],
        device_id=payload.device_id,
        raw_metrics=payload.metrics,
        observed_at=payload.timestamp_utc or datetime.now(timezone.utc),
        source_protocol="http_generic",
        publisher=_get_kitchen_publisher(request),
    )


# ---------------------------------------------------------------------------
# 4. Crop-Spray Schedule & Active Bee-Safety Webhook
# ---------------------------------------------------------------------------

@router.post("/events/crop-spray")
async def ingest_crop_spray_schedule(
    payload: CropSprayEventIn,
    request: Request,
    background_tasks: BackgroundTasks,
    x_ceba_signature: str | None = Header(default=None, alias="X-CEBA-Signature-256"),
    client: dict[str, Any] = Depends(authenticate_kitchen_client),
):
    _require_scope(client, "events:spray")
    if not x_ceba_signature:
        raise HTTPException(
            status_code=401, detail="X-CEBA-Signature-256 required for spray schedules"
        )

    now = datetime.now(timezone.utc)
    hours_until = round((payload.starts_at_utc - now).total_seconds() / 3600.0, 2)
    spray_id = f"spr_{uuid.uuid4().hex[:10].upper()}"

    event = {
        "event_id": f"kit_{uuid.uuid4().hex[:12].upper()}",
        "spray_id": spray_id,
        "source": "farm_spray_webhook",
        "owner_farmer_id": client["owner_farmer_id"],
        "block_id": payload.block_id.upper(),
        "namespace": "spray",
        "metrics": {
            "spray_id": spray_id,
            "chemical_name": payload.chemical_name,
            "toxicity_class": payload.bee_toxicity,
            "status": payload.status,
            "active": payload.status == "ACTIVE"
            or (payload.starts_at_utc <= now <= payload.ends_at_utc),
            "hours_until_start": max(0.0, hours_until),
            "reentry_hours": payload.reentry_hours,
            "starts_at_utc": payload.starts_at_utc.isoformat().replace("+00:00", "Z"),
            "ends_at_utc": payload.ends_at_utc.isoformat().replace("+00:00", "Z"),
        },
        "observed_at_utc": now.isoformat().replace("+00:00", "Z"),
    }

    db = _get_kitchen_db(request)
    await db.upsert_crop_spray_schedule(client["owner_farmer_id"], event)
    background_tasks.add_task(
        publish_kitchen_event,
        "kitchen.events.crop_spray",
        event,
        publisher=_get_kitchen_publisher(request),
    )
    return {
        "status": "accepted",
        "spray_id": spray_id,
        "hours_until_start": event["metrics"]["hours_until_start"],
    }
