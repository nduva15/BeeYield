"""
CEBA Kitchen Public Webhook & Telemetry Ingestion Service.

Handles:
  - Fail-closed authentication (`CebaWebhookKeyResolver` via `ceba_webhook_keys`
    SHA-256 `key_hash` + `X-CEBA-Signature` HMAC-SHA256 verification).
  - Bound device registry resolution (never trusting payload `farmer_id`/`user_id`).
  - LoRaWAN (TTN v3, ChirpStack v4, canonical JSON) & crop spray-schedule
    normalization into canonical `telemetry_context` (`sensors_connected=True`).
  - Multi-hive `farm_block` fan-out / `block:<farm_block>` fallback.
  - Automatic JsonLogic recipe evaluation (`evaluate_farmer_recipes`) and
    proactive WhatsApp alert dispatch (`ProactiveWorker.dispatch_hive_alert`).
"""

from __future__ import annotations

from collections import deque
from dataclasses import asdict, is_dataclass
from datetime import datetime, timezone
import hashlib
import hmac
import inspect
import json
import logging
import os
import threading
import time
from typing import Any, Callable, Deque, Dict, List, Literal, Optional, Sequence, Tuple, Union
from urllib.parse import quote
import uuid

import httpx
from sqlalchemy import text

from app.core.config import settings
from app.schemas.kitchen_ingestion import (
    CropSpraySchedulePayload,
    KitchenIngestionResult,
    LoRaWANProbeWebhookPayload,
    _coerce_finite_float,
)

try:
    from app.services.ceba_recipes_engine import evaluate_farmer_recipes
except ImportError:
    evaluate_farmer_recipes = None  # type: ignore[assignment]

try:
    from app.repositories.ceba_recipes_repository import CebaRecipesRepository
except ImportError:
    CebaRecipesRepository = None  # type: ignore[assignment,misc]

logger = logging.getLogger("beeyield.kitchen_ingestion")

MAX_WEBHOOK_BODY_BYTES = 262144  # 256 KB
_MAX_RATE_LIMIT_BUCKETS = 5000

KITCHEN_ROLES: Dict[str, List[str]] = {
    "viewer": ["recipes:read", "devices:read", "readings:read"],
    "field_officer": ["recipes:read", "devices:read", "readings:read", "ingest:telemetry"],
    "agronomist": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "readings:read",
        "ingest:telemetry",
        "hooks:dispatch",
    ],
    "coop_admin": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "devices:manage",
        "readings:read",
        "ingest:telemetry",
        "hooks:manage",
        "hooks:dispatch",
    ],
    "developer": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "devices:manage",
        "readings:read",
        "ingest:telemetry",
        "hooks:manage",
        "hooks:dispatch",
    ],
}


def _ensure_utc(dt: Optional[datetime] = None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _hash_webhook_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.strip().encode("utf-8")).hexdigest()


def _get_signing_secret() -> str:
    env_val = os.environ.get("CEBA_KITCHEN_SIGNING_SECRET")
    if env_val is not None:
        return env_val.strip()
    return str(getattr(settings, "CEBA_KITCHEN_SIGNING_SECRET", None) or "").strip()


def verify_kitchen_signature(
    raw_body: bytes,
    signature_header: Optional[str],
    secret: Optional[str] = None,
) -> bool:
    """Fail-closed HMAC-SHA256 verification (`X-CEBA-Signature: sha256=<hex>`)."""
    effective_secret = (secret if secret is not None else _get_signing_secret()).strip()
    sig = (signature_header or "").strip()
    if not effective_secret or not sig.startswith("sha256="):
        return False
    digest = hmac.new(effective_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    expected = f"sha256={digest}"
    return hmac.compare_digest(expected, sig)


def extract_device_id_from_payload(payload: Dict[str, Any]) -> Optional[str]:
    """Extract device identifier from flat, TTN v3, or ChirpStack v4 payloads."""
    if not isinstance(payload, dict):
        return None
    for key in ("device_id", "deviceId", "dev_eui", "devEUI", "external_device_id", "sensor_id"):
        val = payload.get(key)
        if val is not None and str(val).strip():
            return str(val).strip()

    end_ids = payload.get("end_device_ids")
    if isinstance(end_ids, dict):
        for key in ("device_id", "dev_eui"):
            val = end_ids.get(key)
            if val is not None and str(val).strip():
                return str(val).strip()

    dev_info = payload.get("deviceInfo")
    if isinstance(dev_info, dict):
        for key in ("devEui", "deviceName"):
            val = dev_info.get(key)
            if val is not None and str(val).strip():
                return str(val).strip()

    return None


def _safe_bool(val: Any) -> Optional[bool]:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)) and val in (0, 1):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes", "open", "on"):
            return True
        if low in ("false", "0", "no", "closed", "off"):
            return False
    return None


def _pick(mapping: Dict[str, Any], *keys: str) -> Any:
    for key in keys:
        if key in mapping and mapping[key] is not None:
            return mapping[key]
    return None


def _resolve_evaluate_fn() -> Callable[..., Any]:
    global evaluate_farmer_recipes
    if evaluate_farmer_recipes is not None:
        return evaluate_farmer_recipes
    from app.services.ceba_recipes_engine import evaluate_farmer_recipes as fn

    evaluate_farmer_recipes = fn
    return fn


def _resolve_default_recipe_repo() -> Any:
    global CebaRecipesRepository
    if CebaRecipesRepository is None:
        from app.repositories.ceba_recipes_repository import CebaRecipesRepository as repo_cls

        CebaRecipesRepository = repo_cls
    return CebaRecipesRepository()


class CebaWebhookKeyResolver:
    """
    Fail-closed resolver for `X-CEBA-Webhook-Key` (`ceba_wh_...`) tokens against
    `public.ceba_webhook_keys` via SHA-256 `key_hash`.
    Supports in-memory keys (for offline tests), SQLAlchemy async sessions, and
    Supabase PostgREST lookups.
    """

    def __init__(
        self,
        *,
        session_factory: Optional[Callable[[], Any]] = None,
        in_memory_keys: Optional[Sequence[Dict[str, Any]]] = None,
        supabase_url: Optional[str] = None,
        supabase_service_role_key: Optional[str] = None,
        http_client: Optional[httpx.AsyncClient] = None,
    ) -> None:
        self._session_factory = session_factory
        self._http_client = http_client
        self._supabase_url = (
            supabase_url if supabase_url is not None else settings.SUPABASE_URL
        ).rstrip("/")
        self._supabase_key = (
            supabase_service_role_key
            if supabase_service_role_key is not None
            else (settings.SUPABASE_SERVICE_ROLE_KEY or "")
        )
        self._keys_by_hash: Dict[str, Dict[str, Any]] = {}
        if in_memory_keys:
            for item in in_memory_keys:
                self._store_memory_record(item)

    def _store_memory_record(self, item: Dict[str, Any]) -> Dict[str, Any]:
        raw_key = str(item.get("raw_key") or "").strip()
        key_hash = str(item.get("key_hash") or "").strip()
        if not key_hash and raw_key:
            key_hash = _hash_webhook_key(raw_key)
        if not key_hash:
            raise ValueError("Webhook key record requires raw_key or key_hash")
        rec = {
            "id": str(item.get("id") or uuid.uuid4()),
            "user_id": str(item.get("user_id") or "").strip(),
            "farmer_id": str(item.get("farmer_id") or item.get("user_id") or "").strip(),
            "key_hash": key_hash,
            "role": str(item.get("role") or "developer").strip().lower(),
            "scopes": item.get("scopes"),
            "revoked": bool(item.get("revoked", False)),
            "last_used_at": item.get("last_used_at"),
        }
        self._keys_by_hash[key_hash] = rec
        return dict(rec)

    def register_key(
        self,
        raw_key: str,
        *,
        user_id: str,
        farmer_id: Optional[str] = None,
        role: str = "developer",
        scopes: Optional[Sequence[str]] = None,
        revoked: bool = False,
        key_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Register an in-memory webhook key for local/offline test resolution."""
        return self._store_memory_record(
            {
                "id": key_id or str(uuid.uuid4()),
                "raw_key": raw_key,
                "user_id": user_id,
                "farmer_id": farmer_id or user_id,
                "role": role,
                "scopes": list(scopes) if scopes is not None else None,
                "revoked": revoked,
            }
        )

    def _normalize_row(self, row: Dict[str, Any], expected_hash: str) -> Optional[Dict[str, Any]]:
        stored_hash = str(row.get("key_hash") or "").strip()
        if not stored_hash or not hmac.compare_digest(stored_hash, expected_hash):
            return None
        if bool(row.get("revoked", False)):
            return None

        uid = str(row.get("user_id") or "").strip()
        farmer_id = str(row.get("farmer_id") or uid).strip()
        if not uid and not farmer_id:
            return None
        if not uid:
            uid = farmer_id

        role = str(row.get("role") or "developer").strip().lower()
        raw_scopes = row.get("scopes")
        if raw_scopes is None:
            scopes = list(KITCHEN_ROLES.get(role, []))
        elif isinstance(raw_scopes, (list, tuple, set)):
            scopes = [str(s).strip() for s in raw_scopes if str(s).strip()]
        elif isinstance(raw_scopes, str):
            scopes = [s.strip() for s in raw_scopes.split(",") if s.strip()]
        else:
            scopes = []

        return {
            "id": str(row.get("id") or ""),
            "user_id": uid,
            "farmer_id": farmer_id,
            "role": role,
            "scopes": scopes,
            "revoked": False,
            "auth_type": "webhook_key",
        }

    async def _lookup_sql(self, key_hash: str) -> Optional[Dict[str, Any]]:
        if self._session_factory is None:
            return None
        try:
            async with self._session_factory() as session:
                stmt = text(
                    "SELECT * FROM ceba_webhook_keys WHERE key_hash = :key_hash LIMIT 1"
                )
                result = await session.execute(stmt, {"key_hash": key_hash})
                row = result.mappings().first()
                return dict(row) if row is not None else None
        except Exception as exc:
            logger.warning("SQL lookup on ceba_webhook_keys failed: %s", type(exc).__name__)
            return None

    async def _lookup_supabase(self, key_hash: str) -> Optional[Dict[str, Any]]:
        if not self._supabase_url or not self._supabase_key:
            return None
        headers = {
            "apikey": self._supabase_key,
            "Authorization": f"Bearer {self._supabase_key}",
            "Accept": "application/json",
        }
        url = f"{self._supabase_url}/rest/v1/ceba_webhook_keys?key_hash=eq.{quote(key_hash, safe='')}&limit=1"
        try:
            if self._http_client is not None:
                resp = await self._http_client.get(url, headers=headers)
            else:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    resp = await client.get(url, headers=headers)
            if resp.status_code < 400:
                rows = resp.json()
                if isinstance(rows, list) and rows and isinstance(rows[0], dict):
                    return rows[0]
        except Exception as exc:
            logger.warning("Supabase lookup on ceba_webhook_keys failed: %s", type(exc).__name__)
        return None

    async def resolve(self, raw_key: str) -> Optional[Dict[str, Any]]:
        """Resolve a raw `ceba_wh_...` key fail-closed via SHA-256 `key_hash`."""
        token = (raw_key or "").strip()
        if not token:
            return None
        key_hash = _hash_webhook_key(token)

        row = self._keys_by_hash.get(key_hash)
        if row is not None:
            return self._normalize_row(row, key_hash)

        if self._session_factory is not None:
            sql_row = await self._lookup_sql(key_hash)
            if sql_row is not None:
                return self._normalize_row(sql_row, key_hash)

        if self._supabase_url and self._supabase_key:
            sb_row = await self._lookup_supabase(key_hash)
            if sb_row is not None:
                return self._normalize_row(sb_row, key_hash)

        return None

    async def resolve_key(self, raw_key: str) -> Optional[Dict[str, Any]]:
        return await self.resolve(raw_key)


class KitchenIngestionService:
    """
    Normalizes external LoRaWAN / soil / weather probe payloads and crop spray
    schedules into canonical `telemetry_context` and drives CEBA Recipe
    evaluation + proactive WhatsApp dispatch.
    """

    def __init__(
        self,
        recipe_repo: Optional[Any] = None,
        proactive_worker: Optional[Any] = None,
        device_registry: Optional[Any] = None,
        webhook_key_resolver: Optional[CebaWebhookKeyResolver] = None,
        *,
        rate_limit_max: int = 120,
        rate_limit_window_seconds: int = 60,
    ) -> None:
        self.recipe_repo = recipe_repo
        self.proactive_worker = proactive_worker
        self.device_registry = device_registry
        self.webhook_key_resolver = webhook_key_resolver or CebaWebhookKeyResolver()
        self._devices: Dict[str, Dict[str, Any]] = {}
        self._rate_limit_max = max(1, int(rate_limit_max))
        self._rate_limit_window = max(1, int(rate_limit_window_seconds))
        self._rate_buckets: Dict[str, Deque[float]] = {}
        self._rate_lock = threading.Lock()

        if isinstance(device_registry, dict):
            for dev_id, binding in device_registry.items():
                if isinstance(binding, dict):
                    self.register_device(str(dev_id), binding)

    def register_device(self, device_id: str, binding: Dict[str, Any]) -> Dict[str, Any]:
        clean_id = str(device_id or "").strip()
        if not clean_id:
            raise ValueError("device_id is required")
        if not isinstance(binding, dict):
            raise ValueError("device binding must be a dict")
        record = {**binding, "device_id": clean_id}
        self._devices[clean_id] = record
        self._devices[clean_id.lower()] = record
        return dict(record)

    async def resolve_device(self, device_id: str) -> Optional[Dict[str, Any]]:
        clean_id = str(device_id or "").strip()
        if not clean_id:
            return None

        local = self._devices.get(clean_id) or self._devices.get(clean_id.lower())
        if local is not None:
            return dict(local)

        reg = self.device_registry
        if reg is None:
            return None

        if isinstance(reg, dict):
            found = reg.get(clean_id) or reg.get(clean_id.lower())
            return dict(found) if isinstance(found, dict) else None

        for method_name in ("resolve_device", "get_device"):
            fn = getattr(reg, method_name, None)
            if callable(fn):
                res = fn(clean_id)
                if inspect.isawaitable(res):
                    res = await res
                return dict(res) if isinstance(res, dict) else None

        if callable(reg):
            res = reg(clean_id)
            if inspect.isawaitable(res):
                res = await res
            return dict(res) if isinstance(res, dict) else None

        return None

    def check_rate_limit(
        self,
        bucket_key: str,
        *,
        max_requests: Optional[int] = None,
        window_seconds: Optional[int] = None,
    ) -> bool:
        limit = max(1, int(max_requests if max_requests is not None else self._rate_limit_max))
        window = max(1, int(window_seconds if window_seconds is not None else self._rate_limit_window))
        now = time.monotonic()
        cutoff = now - window

        with self._rate_lock:
            if len(self._rate_buckets) >= _MAX_RATE_LIMIT_BUCKETS and bucket_key not in self._rate_buckets:
                stale_keys = [
                    k for k, dq in self._rate_buckets.items() if not dq or dq[-1] < cutoff
                ]
                for k in stale_keys:
                    del self._rate_buckets[k]
                if len(self._rate_buckets) >= _MAX_RATE_LIMIT_BUCKETS:
                    self._rate_buckets.clear()

            bucket = self._rate_buckets.setdefault(bucket_key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True

    def _detect_probe_protocol(self, payload: Dict[str, Any]) -> str:
        explicit = str(payload.get("protocol") or "").strip().lower().replace("-", "_")
        if explicit:
            return explicit
        if "uplink_message" in payload or "end_device_ids" in payload:
            return "lorawan_ttn"
        if "deviceInfo" in payload or "object" in payload or "objectJSON" in payload:
            return "lorawan_chirpstack"
        return "lorawan_probe"

    def normalize_lorawan_probe(
        self,
        payload: Union[LoRaWANProbeWebhookPayload, Dict[str, Any]],
        *,
        device_binding: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Normalize TTN v3, ChirpStack v4, or canonical soil/weather probe payloads
        into canonical `telemetry_context` aligned with `ALLOWED_VARIABLES`.
        """
        model = (
            payload
            if isinstance(payload, LoRaWANProbeWebhookPayload)
            else LoRaWANProbeWebhookPayload.model_validate(payload)
        )
        raw = model.model_dump(exclude_none=True)
        if model.model_extra:
            for k, v in model.model_extra.items():
                if v is not None:
                    raw[k] = v

        proto = self._detect_probe_protocol(raw)
        inner: Dict[str, Any] = dict(raw)

        if isinstance(raw.get("uplink_message"), dict):
            uplink = raw["uplink_message"]
            decoded = uplink.get("decoded_payload")
            if not isinstance(decoded, dict):
                decoded = uplink.get("decoded") if isinstance(uplink.get("decoded"), dict) else {}
            inner = {**raw, **{k: v for k, v in decoded.items() if v is not None}}
        elif isinstance(raw.get("object"), dict) or isinstance(raw.get("objectJSON"), str):
            obj = raw.get("object") if isinstance(raw.get("object"), dict) else {}
            if not obj and isinstance(raw.get("objectJSON"), str) and raw["objectJSON"].strip():
                obj = json.loads(raw["objectJSON"])
            inner = {**raw, **{k: v for k, v in obj.items() if v is not None}}

        ctx: Dict[str, Any] = {"sensors_connected": True}

        def _set_num(canonical: str, *aliases: str, round_digits: int = 4) -> None:
            raw_val = _pick(inner, canonical, *aliases)
            if raw_val is None:
                return
            num = _coerce_finite_float(raw_val, field_name=canonical)
            if num is not None:
                ctx[canonical] = round(num, round_digits)

        _set_num("soil_moisture_pct", "soilMoisturePct", "soil_moisture")
        _set_num("soil_temp_c", "soilTempC", "soil_temperature_c")
        _set_num("soil_ec_ds_m", "soilEcDsM", "soil_ec", "ec_ds_m")
        _set_num("ambient_temp_c", "ambientTempC", "temp_c", "temperature_c", "temp")
        _set_num("humidity_pct", "humidityPct", "humidity", "rh_pct")
        _set_num("wind_kph", "windKph", "wind_speed_kph", "wind")
        _set_num("precip_mm", "precipMm", "rain_mm", "rainfall_mm", "precipitation_mm")
        _set_num("ndvi", "ndvi_1500m")
        _set_num("solar_irradiance_wm2", "solarIrradianceWm2", "solar_wm2")
        _set_num("brood_temp_c", "broodTempC", "brood_temp")
        _set_num("brood_temp_swing_c", "broodTempSwingC", "brood_swing_c")
        _set_num("weight_kg", "weightKg", "weight", "hive_weight_kg")
        _set_num("weight_delta_24h_kg", "weightDelta24hKg")
        _set_num("foraging_activity_index", "foragingActivityIndex", "foraging_index")

        valve_raw = _pick(inner, "valve_open", "valveOpen", "irrigation_valve_open")
        valve_bool = _safe_bool(valve_raw)
        if valve_bool is not None:
            ctx["valve_open"] = valve_bool

        spray_active = _safe_bool(_pick(inner, "spray_window_active", "sprayWindowActive"))
        if spray_active is not None:
            ctx["spray_window_active"] = spray_active

        acoustic_ev = _pick(inner, "acoustic_event", "acousticEvent")
        if acoustic_ev is not None and str(acoustic_ev).strip():
            ctx["acoustic_event"] = str(acoustic_ev).strip().lower()

        binding = device_binding or {}

        bloom_stage = _pick(inner, "bloom_stage", "bloomStage") or binding.get("bloom_stage")
        if bloom_stage is not None and str(bloom_stage).strip():
            ctx["bloom_stage"] = str(bloom_stage).strip().lower()

        crop = _pick(inner, "crop") or binding.get("crop")
        if crop is not None and str(crop).strip():
            ctx["crop"] = str(crop).strip().lower()

        block_val = _pick(inner, "farm_block", "farmBlock", "block") or binding.get("farm_block") or binding.get("block")
        if block_val is not None and str(block_val).strip():
            clean_block = str(block_val).strip()
            ctx["block"] = clean_block
            ctx["farm_block"] = clean_block

        hive_id = _pick(inner, "hive_id", "hiveId") or binding.get("hive_id")
        if hive_id is not None and str(hive_id).strip():
            ctx["hive_id"] = str(hive_id).strip()

        ctx["_protocol"] = proto
        return ctx

    def normalize_spray_schedule(
        self,
        payload: Union[CropSpraySchedulePayload, Dict[str, Any]],
        *,
        device_binding: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Normalize a crop spray schedule payload into canonical `telemetry_context`."""
        model = (
            payload
            if isinstance(payload, CropSpraySchedulePayload)
            else CropSpraySchedulePayload.model_validate(payload)
        )
        binding = device_binding or {}

        ctx: Dict[str, Any] = {
            "sensors_connected": True,
            "spray_window_active": bool(model.spray_window_active),
            "spray_chemical": model.chemical_name,
            "spray_hazard_tier": model.hazard_tier,
            "crop": model.crop.lower(),
        }
        if model.reentry_hours is not None:
            ctx["spray_reentry_hours"] = round(float(model.reentry_hours), 2)

        block_val = (
            model.farm_block
            or model.block
            or binding.get("farm_block")
            or binding.get("block")
        )
        if block_val is not None and str(block_val).strip():
            clean_block = str(block_val).strip()
            ctx["block"] = clean_block
            ctx["farm_block"] = clean_block

        bloom_val = model.bloom_stage or binding.get("bloom_stage")
        if bloom_val is not None and str(bloom_val).strip():
            ctx["bloom_stage"] = str(bloom_val).strip().lower()

        hive_val = model.hive_id or binding.get("hive_id")
        if hive_val is not None and str(hive_val).strip():
            ctx["hive_id"] = str(hive_val).strip()

        return ctx

    def _resolve_target_hives(
        self,
        *,
        explicit_hive_id: Optional[str],
        farm_block: Optional[str],
        device_id: Optional[str],
        device_binding: Optional[Dict[str, Any]],
    ) -> List[str]:
        binding = device_binding or {}
        if explicit_hive_id and str(explicit_hive_id).strip():
            return [str(explicit_hive_id).strip()]
        if binding.get("hive_id") and str(binding["hive_id"]).strip():
            return [str(binding["hive_id"]).strip()]
        raw_hive_ids = binding.get("hive_ids")
        if isinstance(raw_hive_ids, (list, tuple)):
            hives = [str(h).strip() for h in raw_hive_ids if str(h).strip()]
            if hives:
                return hives
        if farm_block and str(farm_block).strip():
            return [f"block:{str(farm_block).strip()}"]
        if device_id and str(device_id).strip():
            return [f"device:{str(device_id).strip()}"]
        return ["block:default"]

    def _resolve_farmer_id(
        self,
        *,
        auth_context: Optional[Dict[str, Any]],
        device_binding: Optional[Dict[str, Any]],
    ) -> str:
        auth_farmer = ""
        if isinstance(auth_context, dict):
            auth_farmer = str(auth_context.get("farmer_id") or auth_context.get("user_id") or "").strip()

        device_farmer = ""
        if isinstance(device_binding, dict):
            device_farmer = str(
                device_binding.get("farmer_id") or device_binding.get("user_id") or ""
            ).strip()

        if auth_farmer and device_farmer and auth_farmer != device_farmer:
            raise PermissionError("Tenant mismatch between verified key and device binding")

        resolved = device_farmer or auth_farmer
        if not resolved:
            raise PermissionError("Fail-closed: unable to resolve verified farmer_id")
        return resolved

    def _serialize_alert(self, alert: Any) -> Dict[str, Any]:
        if isinstance(alert, dict):
            return dict(alert)
        if is_dataclass(alert):
            data = asdict(alert)
        else:
            data = {
                "recipe_id": getattr(alert, "recipe_id", None),
                "recipe_name": getattr(alert, "recipe_name", None),
                "pack_code": getattr(alert, "pack_code", None),
                "farmer_id": getattr(alert, "farmer_id", None),
                "hive_id": getattr(alert, "hive_id", None),
                "alert_type": getattr(alert, "alert_type", None),
                "severity": getattr(alert, "severity", None),
                "evidence_summary": getattr(alert, "evidence_summary", None),
                "recommended_action_en": getattr(alert, "recommended_action_en", None),
                "recommended_action_sw": getattr(alert, "recommended_action_sw", None),
                "trigger_id": getattr(alert, "trigger_id", None),
                "cooldown_minutes": getattr(alert, "cooldown_minutes", None),
            }
        triggered_at = data.get("triggered_at")
        if isinstance(triggered_at, datetime):
            data["triggered_at"] = triggered_at.isoformat()
        return data

    async def _evaluate_and_dispatch(
        self,
        *,
        farmer_id: str,
        hive_ids: List[str],
        telemetry_context: Dict[str, Any],
        now_utc: datetime,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        evaluate_fn = _resolve_evaluate_fn()
        repo = self.recipe_repo if self.recipe_repo is not None else _resolve_default_recipe_repo()

        alerts_out: List[Dict[str, Any]] = []
        dispatches_out: List[Dict[str, Any]] = []

        for hive_id in hive_ids:
            eval_ctx = {**telemetry_context, "hive_id": hive_id}
            alerts = await evaluate_fn(
                farmer_id=farmer_id,
                hive_id=hive_id,
                telemetry_context=eval_ctx,
                repo=repo,
                now_utc=now_utc,
            )
            for alert in alerts or []:
                alerts_out.append(self._serialize_alert(alert))
                if self.proactive_worker is not None:
                    dispatch_fn = getattr(self.proactive_worker, "dispatch_hive_alert", None)
                    if callable(dispatch_fn):
                        res = dispatch_fn(alert, farmer_id=farmer_id, now_utc=now_utc)
                        if inspect.isawaitable(res):
                            res = await res
                        if isinstance(res, dict):
                            dispatches_out.append(res)

        return alerts_out, dispatches_out

    async def ingest_telemetry_webhook(
        self,
        payload: Union[LoRaWANProbeWebhookPayload, Dict[str, Any]],
        *,
        auth_context: Optional[Dict[str, Any]] = None,
        device_binding: Optional[Dict[str, Any]] = None,
        source: Literal["webhook", "mqtt"] = "webhook",
        now_utc: Optional[datetime] = None,
    ) -> KitchenIngestionResult:
        now = _ensure_utc(now_utc)
        raw_dict = (
            payload.model_dump(exclude_none=False)
            if isinstance(payload, LoRaWANProbeWebhookPayload)
            else dict(payload)
        )
        device_id = (
            str(device_binding.get("device_id")).strip()
            if isinstance(device_binding, dict) and device_binding.get("device_id")
            else extract_device_id_from_payload(raw_dict)
        )
        binding = device_binding
        if binding is None and device_id:
            binding = await self.resolve_device(device_id)

        farmer_id = self._resolve_farmer_id(auth_context=auth_context, device_binding=binding)
        norm_ctx = self.normalize_lorawan_probe(payload, device_binding=binding)
        protocol = str(norm_ctx.pop("_protocol", "lorawan_probe"))

        explicit_hive = str(raw_dict.get("hive_id") or "").strip() or None
        hive_ids = self._resolve_target_hives(
            explicit_hive_id=explicit_hive,
            farm_block=norm_ctx.get("farm_block"),
            device_id=device_id,
            device_binding=binding,
        )

        alerts_out, dispatches_out = await self._evaluate_and_dispatch(
            farmer_id=farmer_id,
            hive_ids=hive_ids,
            telemetry_context=norm_ctx,
            now_utc=now,
        )

        return KitchenIngestionResult(
            status="ingested",
            source=source,
            protocol=protocol,
            device_id=device_id,
            farmer_id=farmer_id,
            hive_ids=hive_ids,
            telemetry_context={**norm_ctx, "hive_id": hive_ids[0] if len(hive_ids) == 1 else norm_ctx.get("hive_id")},
            alerts_triggered=alerts_out,
            alerts_count=len(alerts_out),
            dispatch_results=dispatches_out,
            recorded_at_utc=now,
        )

    async def ingest_spray_schedule(
        self,
        payload: Union[CropSpraySchedulePayload, Dict[str, Any]],
        *,
        auth_context: Optional[Dict[str, Any]] = None,
        device_binding: Optional[Dict[str, Any]] = None,
        source: Literal["webhook", "mqtt"] = "webhook",
        now_utc: Optional[datetime] = None,
    ) -> KitchenIngestionResult:
        now = _ensure_utc(now_utc)
        model = (
            payload
            if isinstance(payload, CropSpraySchedulePayload)
            else CropSpraySchedulePayload.model_validate(payload)
        )
        device_id = (
            str(device_binding.get("device_id")).strip()
            if isinstance(device_binding, dict) and device_binding.get("device_id")
            else (model.device_id.strip() if model.device_id else None)
        )
        binding = device_binding
        if binding is None and device_id:
            binding = await self.resolve_device(device_id)

        farmer_id = self._resolve_farmer_id(auth_context=auth_context, device_binding=binding)
        norm_ctx = self.normalize_spray_schedule(model, device_binding=binding)

        hive_ids = self._resolve_target_hives(
            explicit_hive_id=model.hive_id,
            farm_block=norm_ctx.get("farm_block"),
            device_id=device_id,
            device_binding=binding,
        )

        alerts_out, dispatches_out = await self._evaluate_and_dispatch(
            farmer_id=farmer_id,
            hive_ids=hive_ids,
            telemetry_context=norm_ctx,
            now_utc=now,
        )

        return KitchenIngestionResult(
            status="ingested",
            source=source,
            protocol="spray_schedule",
            device_id=device_id,
            farmer_id=farmer_id,
            hive_ids=hive_ids,
            telemetry_context={**norm_ctx, "hive_id": hive_ids[0] if len(hive_ids) == 1 else norm_ctx.get("hive_id")},
            alerts_triggered=alerts_out,
            alerts_count=len(alerts_out),
            dispatch_results=dispatches_out,
            recorded_at_utc=now,
        )
