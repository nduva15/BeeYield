"""
CEBA Kitchen Repository (CloudNativePG + Offline In-Memory Dual Mode)
=====================================================================
Provides async persistence for:
  1. `kitchen_api_keys`
  2. `kitchen_devices`
  3. `kitchen_external_state`
  4. `kitchen_crop_spray_schedules`

Plus block -> hive lookup and merged `telemetry_context` construction combining
in-hive base telemetry (fusion/PLIP/FrameSense) with block-level and hive-level
external namespaces (`soil`, `weather`, `spray`, `hive_external`).
"""

from __future__ import annotations

import asyncio
import copy
from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import math
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple
import uuid

from sqlalchemy import text

logger = logging.getLogger("beeyield.ceba_kitchen_repository")

_ALLOWED_DEVICE_TYPES = frozenset({"soil_probe", "weather_station", "hive_scale"})
_ALLOWED_PROTOCOLS = frozenset({"chirpstack_v4", "ttn_v3", "mqtt", "http"})
_ALLOWED_NAMESPACES = frozenset({"soil", "weather", "spray", "hive_external"})
_ALLOWED_TOXICITIES = frozenset({"LOW", "MODERATE", "HIGH_CONTACT"})
_ALLOWED_SPRAY_STATUSES = frozenset({"SCHEDULED", "ACTIVE", "COMPLETED", "CANCELLED"})


def _ensure_utc(dt: Optional[datetime] = None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_dt(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return _ensure_utc(value)
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        return _ensure_utc(datetime.fromisoformat(raw))
    return None


def _sanitize_json(value: Any) -> Any:
    if value is None or isinstance(value, (bool, str, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, datetime):
        return _ensure_utc(value).isoformat().replace("+00:00", "Z")
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _sanitize_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_json(v) for v in value]
    return str(value)


def _safe_json_dumps(value: Any) -> str:
    return json.dumps(_sanitize_json(value), allow_nan=False)


def _maybe_load_json(value: Any) -> Dict[str, Any]:
    if isinstance(value, dict):
        return copy.deepcopy(value)
    if isinstance(value, str):
        try:
            loaded = json.loads(value)
            if isinstance(loaded, dict):
                return loaded
        except ValueError:
            pass
    return {}


class CebaKitchenRepository:
    """Async repository backing CEBA Kitchen webhooks, MQTT bridge, and context merger."""

    def __init__(
        self,
        session_factory: Optional[Callable[[], Any]] = None,
        *,
        in_memory: Optional[bool] = None,
    ) -> None:
        self._session_factory = session_factory
        self._lock = asyncio.Lock()

        # In-memory tables (used in offline tests & zero-config dev)
        self._mem_api_keys_by_hash: Dict[str, Dict[str, Any]] = {}
        self._mem_devices: Dict[str, Dict[str, Any]] = {}
        self._mem_external_state: Dict[Tuple[str, str, str, str], Dict[str, Any]] = {}
        self._mem_spray_schedules: Dict[str, Dict[str, Any]] = {}
        self._mem_block_hives: Dict[Tuple[str, str], List[str]] = {}
        self._mem_hive_base_context: Dict[Tuple[str, str], Dict[str, Any]] = {}

        if session_factory is not None and in_memory is not True:
            self._mode = "sql"
        else:
            self._mode = "memory"

    @property
    def mode(self) -> str:
        return self._mode

    async def _run_sql(self, fn: Callable[[Any], Any]) -> Any:
        assert self._session_factory is not None
        if hasattr(self._session_factory, "execute"):
            return await fn(self._session_factory)
        async with self._session_factory() as session:
            async with session.begin():
                return await fn(session)

    # ------------------------------------------------------------------
    # 1. kitchen_api_keys
    # ------------------------------------------------------------------

    async def create_kitchen_api_key(
        self,
        *,
        owner_farmer_id: str,
        label: str,
        raw_api_key: Optional[str] = None,
        key_hash_sha256: Optional[str] = None,
        hmac_secret: str,
        allowed_scopes: Sequence[str] = ("ingest:telemetry",),
        enabled: bool = True,
        key_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        farmer = str(owner_farmer_id or "").strip()
        clean_label = str(label or "").strip()
        secret = str(hmac_secret or "").strip()
        if not farmer or not clean_label or not secret:
            raise ValueError("owner_farmer_id, label, and hmac_secret are required")

        eff_hash = (key_hash_sha256 or "").strip().lower()
        if not eff_hash:
            if not raw_api_key or not str(raw_api_key).strip():
                raise ValueError("Either raw_api_key or key_hash_sha256 is required")
            eff_hash = hashlib.sha256(str(raw_api_key).encode("utf-8")).hexdigest()
        if len(eff_hash) != 64:
            raise ValueError("key_hash_sha256 must be a 64-char hex SHA-256 digest")

        scopes = [str(s).strip() for s in allowed_scopes if str(s).strip()]
        if not scopes:
            scopes = ["ingest:telemetry"]
        kid = str(key_id or f"kkey_{uuid.uuid4().hex[:12].upper()}")
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                rec = {
                    "key_id": kid,
                    "owner_farmer_id": farmer,
                    "label": clean_label,
                    "key_hash_sha256": eff_hash,
                    "hmac_secret": secret,
                    "allowed_scopes": list(scopes),
                    "enabled": bool(enabled),
                    "created_at": now,
                }
                self._mem_api_keys_by_hash[eff_hash] = rec
                return copy.deepcopy(rec)

        stmt = text(
            """
            INSERT INTO kitchen_api_keys (
                key_id, owner_farmer_id, label, key_hash_sha256,
                hmac_secret, allowed_scopes, enabled, created_at
            ) VALUES (
                :key_id, :owner_farmer_id, :label, :key_hash_sha256,
                :hmac_secret, :allowed_scopes, :enabled, :created_at
            )
            ON CONFLICT (key_id) DO UPDATE SET
                label = EXCLUDED.label,
                hmac_secret = EXCLUDED.hmac_secret,
                allowed_scopes = EXCLUDED.allowed_scopes,
                enabled = EXCLUDED.enabled
            RETURNING key_id, owner_farmer_id, label, key_hash_sha256,
                      hmac_secret, allowed_scopes, enabled, created_at
            """
        )

        async def _op(session: Any) -> Dict[str, Any]:
            res = await session.execute(
                stmt,
                {
                    "key_id": kid,
                    "owner_farmer_id": farmer,
                    "label": clean_label,
                    "key_hash_sha256": eff_hash,
                    "hmac_secret": secret,
                    "allowed_scopes": list(scopes),
                    "enabled": bool(enabled),
                    "created_at": now,
                },
            )
            row = dict(res.mappings().one())
            row["allowed_scopes"] = list(row.get("allowed_scopes") or [])
            return row

        return await self._run_sql(_op)

    async def get_kitchen_api_key_by_hash(self, key_hash: str) -> Optional[Dict[str, Any]]:
        clean_hash = str(key_hash or "").strip().lower()
        if len(clean_hash) != 64:
            return None

        if self._mode == "memory":
            async with self._lock:
                rec = self._mem_api_keys_by_hash.get(clean_hash)
                if rec is None:
                    return None
                if not hmac.compare_digest(str(rec["key_hash_sha256"]), clean_hash):
                    return None
                return copy.deepcopy(rec)

        stmt = text(
            """
            SELECT key_id, owner_farmer_id, label, key_hash_sha256,
                   hmac_secret, allowed_scopes, enabled, created_at
            FROM kitchen_api_keys
            WHERE key_hash_sha256 = :key_hash
            LIMIT 1
            """
        )

        async def _op(session: Any) -> Optional[Dict[str, Any]]:
            res = await session.execute(stmt, {"key_hash": clean_hash})
            mapping = res.mappings().first()
            if mapping is None:
                return None
            row = dict(mapping)
            if not hmac.compare_digest(str(row.get("key_hash_sha256") or ""), clean_hash):
                return None
            row["allowed_scopes"] = list(row.get("allowed_scopes") or [])
            return row

        return await self._run_sql(_op)

    # ------------------------------------------------------------------
    # 2. kitchen_devices
    # ------------------------------------------------------------------

    async def register_kitchen_device(
        self,
        *,
        device_id: str,
        owner_farmer_id: str,
        device_type: str,
        protocol: str,
        block_id: str,
        hive_id: Optional[str] = None,
        field_map_json: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        dev_id = str(device_id or "").strip().upper()
        farmer = str(owner_farmer_id or "").strip()
        blk = str(block_id or "").strip().upper()
        dtype = str(device_type or "").strip().lower()
        proto = str(protocol or "").strip().lower()
        hid = str(hive_id).strip() if hive_id is not None and str(hive_id).strip() else None

        if not dev_id or not farmer or not blk:
            raise ValueError("device_id, owner_farmer_id, and block_id are required")
        if dtype not in _ALLOWED_DEVICE_TYPES:
            raise ValueError(f"Unsupported device_type: {device_type!r}")
        if proto not in _ALLOWED_PROTOCOLS:
            raise ValueError(f"Unsupported protocol: {protocol!r}")

        fmap = {str(k): str(v) for k, v in (field_map_json or {}).items()}
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                rec = {
                    "device_id": dev_id,
                    "owner_farmer_id": farmer,
                    "device_type": dtype,
                    "protocol": proto,
                    "block_id": blk,
                    "hive_id": hid,
                    "field_map_json": fmap,
                    "last_seen_at": None,
                    "created_at": now,
                }
                self._mem_devices[dev_id] = rec
                if hid:
                    block_list = self._mem_block_hives.setdefault((farmer, blk), [])
                    if hid not in block_list:
                        block_list.append(hid)
                return copy.deepcopy(rec)

        stmt = text(
            """
            INSERT INTO kitchen_devices (
                device_id, owner_farmer_id, device_type, protocol,
                block_id, hive_id, field_map_json, created_at
            ) VALUES (
                :device_id, :owner_farmer_id, :device_type, :protocol,
                :block_id, :hive_id, CAST(:field_map_json AS jsonb), :created_at
            )
            ON CONFLICT (device_id) DO UPDATE SET
                owner_farmer_id = EXCLUDED.owner_farmer_id,
                device_type = EXCLUDED.device_type,
                protocol = EXCLUDED.protocol,
                block_id = EXCLUDED.block_id,
                hive_id = EXCLUDED.hive_id,
                field_map_json = EXCLUDED.field_map_json
            RETURNING device_id, owner_farmer_id, device_type, protocol,
                      block_id, hive_id, field_map_json, last_seen_at, created_at
            """
        )

        async def _op(session: Any) -> Dict[str, Any]:
            res = await session.execute(
                stmt,
                {
                    "device_id": dev_id,
                    "owner_farmer_id": farmer,
                    "device_type": dtype,
                    "protocol": proto,
                    "block_id": blk,
                    "hive_id": hid,
                    "field_map_json": _safe_json_dumps(fmap),
                    "created_at": now,
                },
            )
            row = dict(res.mappings().one())
            row["field_map_json"] = _maybe_load_json(row.get("field_map_json"))
            return row

        return await self._run_sql(_op)

    async def get_kitchen_device(
        self, owner_farmer_id: str, device_id: str
    ) -> Optional[Dict[str, Any]]:
        farmer = str(owner_farmer_id or "").strip()
        dev_id = str(device_id or "").strip().upper()
        if not farmer or not dev_id:
            return None

        if self._mode == "memory":
            async with self._lock:
                rec = self._mem_devices.get(dev_id)
                if rec is None or rec["owner_farmer_id"] != farmer:
                    return None
                return copy.deepcopy(rec)

        stmt = text(
            """
            SELECT device_id, owner_farmer_id, device_type, protocol,
                   block_id, hive_id, field_map_json, last_seen_at, created_at
            FROM kitchen_devices
            WHERE owner_farmer_id = :owner_farmer_id
              AND UPPER(device_id) = :device_id
            LIMIT 1
            """
        )

        async def _op(session: Any) -> Optional[Dict[str, Any]]:
            res = await session.execute(
                stmt, {"owner_farmer_id": farmer, "device_id": dev_id}
            )
            mapping = res.mappings().first()
            if mapping is None:
                return None
            row = dict(mapping)
            row["field_map_json"] = _maybe_load_json(row.get("field_map_json"))
            return row

        return await self._run_sql(_op)

    async def get_kitchen_device_by_eui(
        self, device_id: str, *, expected_farmer_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        dev_id = str(device_id or "").strip().upper()
        if not dev_id:
            return None
        exp_farmer = str(expected_farmer_id).strip() if expected_farmer_id else None

        if self._mode == "memory":
            async with self._lock:
                rec = self._mem_devices.get(dev_id)
                if rec is None:
                    return None
                if exp_farmer is not None and rec["owner_farmer_id"] != exp_farmer:
                    return None
                return copy.deepcopy(rec)

        stmt = text(
            """
            SELECT device_id, owner_farmer_id, device_type, protocol,
                   block_id, hive_id, field_map_json, last_seen_at, created_at
            FROM kitchen_devices
            WHERE UPPER(device_id) = :device_id
              AND (CAST(:expected_farmer_id AS text) IS NULL OR owner_farmer_id = CAST(:expected_farmer_id AS text))
            LIMIT 1
            """
        )

        async def _op(session: Any) -> Optional[Dict[str, Any]]:
            res = await session.execute(
                stmt,
                {"device_id": dev_id, "expected_farmer_id": exp_farmer},
            )
            mapping = res.mappings().first()
            if mapping is None:
                return None
            row = dict(mapping)
            row["field_map_json"] = _maybe_load_json(row.get("field_map_json"))
            return row

        return await self._run_sql(_op)

    async def touch_device_last_seen(
        self, device_id: str, *, seen_at: Optional[datetime] = None
    ) -> None:
        dev_id = str(device_id or "").strip().upper()
        ts = _ensure_utc(seen_at)
        if not dev_id:
            return
        if self._mode == "memory":
            async with self._lock:
                if dev_id in self._mem_devices:
                    self._mem_devices[dev_id]["last_seen_at"] = ts
            return

        stmt = text(
            "UPDATE kitchen_devices SET last_seen_at = :ts WHERE UPPER(device_id) = :device_id"
        )

        async def _op(session: Any) -> None:
            await session.execute(stmt, {"ts": ts, "device_id": dev_id})

        await self._run_sql(_op)

    # ------------------------------------------------------------------
    # 3. kitchen_external_state
    # ------------------------------------------------------------------

    async def upsert_external_state(
        self,
        *,
        owner_farmer_id: str,
        block_id: str,
        hive_id: str = "__BLOCK__",
        namespace: str,
        metrics: Dict[str, Any],
        updated_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        farmer = str(owner_farmer_id or "").strip()
        blk = str(block_id or "").strip().upper()
        hid = str(hive_id or "__BLOCK__").strip() or "__BLOCK__"
        ns = str(namespace or "").strip().lower()
        if not farmer or not blk:
            raise ValueError("owner_farmer_id and block_id are required")
        if ns not in _ALLOWED_NAMESPACES:
            raise ValueError(f"Unsupported external state namespace: {namespace!r}")

        ts = _ensure_utc(updated_at)
        clean_metrics = _sanitize_json(dict(metrics or {}))

        if self._mode == "memory":
            async with self._lock:
                key = (farmer, blk, hid, ns)
                existing = self._mem_external_state.get(key)
                merged_metrics = (
                    {**existing["metrics_json"], **clean_metrics}
                    if existing is not None
                    else clean_metrics
                )
                rec = {
                    "owner_farmer_id": farmer,
                    "block_id": blk,
                    "hive_id": hid,
                    "namespace": ns,
                    "metrics_json": merged_metrics,
                    "updated_at": ts,
                }
                self._mem_external_state[key] = rec
                return copy.deepcopy(rec)

        stmt = text(
            """
            INSERT INTO kitchen_external_state (
                owner_farmer_id, block_id, hive_id, namespace, metrics_json, updated_at
            ) VALUES (
                :owner_farmer_id, :block_id, :hive_id, :namespace,
                CAST(:metrics_json AS jsonb), :updated_at
            )
            ON CONFLICT (owner_farmer_id, block_id, hive_id, namespace) DO UPDATE SET
                metrics_json = kitchen_external_state.metrics_json || EXCLUDED.metrics_json,
                updated_at = EXCLUDED.updated_at
            RETURNING owner_farmer_id, block_id, hive_id, namespace, metrics_json, updated_at
            """
        )

        async def _op(session: Any) -> Dict[str, Any]:
            res = await session.execute(
                stmt,
                {
                    "owner_farmer_id": farmer,
                    "block_id": blk,
                    "hive_id": hid,
                    "namespace": ns,
                    "metrics_json": _safe_json_dumps(clean_metrics),
                    "updated_at": ts,
                },
            )
            row = dict(res.mappings().one())
            row["metrics_json"] = _maybe_load_json(row.get("metrics_json"))
            return row

        return await self._run_sql(_op)

    async def get_external_state_rows(
        self,
        owner_farmer_id: str,
        block_id: str,
        *,
        hive_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        farmer = str(owner_farmer_id or "").strip()
        blk = str(block_id or "").strip().upper()
        hid = str(hive_id).strip() if hive_id else None

        if self._mode == "memory":
            async with self._lock:
                rows = [
                    copy.deepcopy(v)
                    for (f, b, h, _ns), v in self._mem_external_state.items()
                    if f == farmer and b == blk and (h == "__BLOCK__" or (hid is not None and h == hid))
                ]
                # Block-level first, then hive-specific overrides
                rows.sort(key=lambda r: (0 if r["hive_id"] == "__BLOCK__" else 1, r["namespace"]))
                return rows

        stmt = text(
            """
            SELECT owner_farmer_id, block_id, hive_id, namespace, metrics_json, updated_at
            FROM kitchen_external_state
            WHERE owner_farmer_id = :owner_farmer_id
              AND UPPER(block_id) = :block_id
              AND (hive_id = '__BLOCK__' OR (CAST(:hive_id AS text) IS NOT NULL AND hive_id = CAST(:hive_id AS text)))
            ORDER BY CASE WHEN hive_id = '__BLOCK__' THEN 0 ELSE 1 END, namespace ASC
            """
        )

        async def _op(session: Any) -> List[Dict[str, Any]]:
            res = await session.execute(
                stmt, {"owner_farmer_id": farmer, "block_id": blk, "hive_id": hid}
            )
            out = []
            for m in res.mappings().all():
                row = dict(m)
                row["metrics_json"] = _maybe_load_json(row.get("metrics_json"))
                out.append(row)
            return out

        return await self._run_sql(_op)

    # ------------------------------------------------------------------
    # 4. kitchen_crop_spray_schedules
    # ------------------------------------------------------------------

    async def upsert_crop_spray_schedule(
        self, owner_farmer_id: str, event: Dict[str, Any]
    ) -> Dict[str, Any]:
        farmer = str(owner_farmer_id or "").strip()
        metrics = event.get("metrics") if isinstance(event.get("metrics"), dict) else {}
        spray_id = str(event.get("spray_id") or metrics.get("spray_id") or f"spr_{uuid.uuid4().hex[:10].upper()}").strip()
        block_id = str(event.get("block_id") or "").strip().upper()
        chemical = str(metrics.get("chemical_name") or event.get("chemical_name") or "").strip()
        toxicity = str(metrics.get("toxicity_class") or event.get("bee_toxicity") or "").strip().upper()
        starts_at = _parse_dt(metrics.get("starts_at_utc") or event.get("starts_at_utc"))
        ends_at = _parse_dt(metrics.get("ends_at_utc") or event.get("ends_at_utc"))
        reentry = int(
            metrics["reentry_hours"]
            if metrics.get("reentry_hours") is not None
            else (event.get("reentry_hours") if event.get("reentry_hours") is not None else 24)
        )
        status = str(metrics.get("status") or event.get("status") or "SCHEDULED").strip().upper()
        now = _ensure_utc()

        if not farmer or not block_id or not chemical:
            raise ValueError("owner_farmer_id, block_id, and chemical_name are required")
        if toxicity not in _ALLOWED_TOXICITIES:
            raise ValueError(f"Unsupported bee_toxicity: {toxicity!r}")
        if status not in _ALLOWED_SPRAY_STATUSES:
            raise ValueError(f"Unsupported spray status: {status!r}")
        if starts_at is None or ends_at is None or ends_at < starts_at:
            raise ValueError("Valid starts_at_utc and ends_at_utc (>= starts_at_utc) are required")
        if reentry < 0 or reentry > 168:
            raise ValueError("reentry_hours must be between 0 and 168")

        if self._mode == "memory":
            async with self._lock:
                rec = {
                    "spray_id": spray_id,
                    "owner_farmer_id": farmer,
                    "block_id": block_id,
                    "chemical_name": chemical,
                    "bee_toxicity": toxicity,
                    "starts_at_utc": starts_at,
                    "ends_at_utc": ends_at,
                    "reentry_hours": reentry,
                    "status": status,
                    "created_at": now,
                }
                self._mem_spray_schedules[spray_id] = rec
                return copy.deepcopy(rec)

        stmt = text(
            """
            INSERT INTO kitchen_crop_spray_schedules (
                spray_id, owner_farmer_id, block_id, chemical_name,
                bee_toxicity, starts_at_utc, ends_at_utc, reentry_hours,
                status, created_at
            ) VALUES (
                :spray_id, :owner_farmer_id, :block_id, :chemical_name,
                :bee_toxicity, :starts_at_utc, :ends_at_utc, :reentry_hours,
                :status, :created_at
            )
            ON CONFLICT (spray_id) DO UPDATE SET
                chemical_name = EXCLUDED.chemical_name,
                bee_toxicity = EXCLUDED.bee_toxicity,
                starts_at_utc = EXCLUDED.starts_at_utc,
                ends_at_utc = EXCLUDED.ends_at_utc,
                reentry_hours = EXCLUDED.reentry_hours,
                status = EXCLUDED.status
            RETURNING spray_id, owner_farmer_id, block_id, chemical_name,
                      bee_toxicity, starts_at_utc, ends_at_utc, reentry_hours,
                      status, created_at
            """
        )

        async def _op(session: Any) -> Dict[str, Any]:
            res = await session.execute(
                stmt,
                {
                    "spray_id": spray_id,
                    "owner_farmer_id": farmer,
                    "block_id": block_id,
                    "chemical_name": chemical,
                    "bee_toxicity": toxicity,
                    "starts_at_utc": starts_at,
                    "ends_at_utc": ends_at,
                    "reentry_hours": reentry,
                    "status": status,
                    "created_at": now,
                },
            )
            return dict(res.mappings().one())

        return await self._run_sql(_op)

    # ------------------------------------------------------------------
    # 5. Block -> Hive Directory & Merged Telemetry Context Builder
    # ------------------------------------------------------------------

    async def register_block_hives(
        self, owner_farmer_id: str, block_id: str, hive_ids: Iterable[str]
    ) -> List[str]:
        """Register hives under `(owner_farmer_id, block_id)` for fan-out in memory mode."""
        farmer = str(owner_farmer_id or "").strip()
        blk = str(block_id or "").strip().upper()
        cleaned = [str(h).strip() for h in hive_ids if str(h).strip()]
        async with self._lock:
            existing = self._mem_block_hives.setdefault((farmer, blk), [])
            for hid in cleaned:
                if hid not in existing:
                    existing.append(hid)
            return list(existing)

    async def set_hive_base_context(
        self, owner_farmer_id: str, hive_id: str, base_context: Dict[str, Any]
    ) -> None:
        """Seed latest in-hive fusion/PLIP/FrameSense metrics for context merging."""
        farmer = str(owner_farmer_id or "").strip()
        hid = str(hive_id or "").strip()
        async with self._lock:
            self._mem_hive_base_context[(farmer, hid)] = copy.deepcopy(dict(base_context or {}))

    async def list_hives_in_block(self, owner_farmer_id: str, block_id: str) -> List[str]:
        farmer = str(owner_farmer_id or "").strip()
        blk = str(block_id or "").strip().upper()
        if not farmer or not blk:
            return []

        if self._mode == "memory":
            async with self._lock:
                hives = list(self._mem_block_hives.get((farmer, blk), []))
                for dev in self._mem_devices.values():
                    if (
                        dev["owner_farmer_id"] == farmer
                        and dev["block_id"] == blk
                        and dev.get("hive_id")
                        and dev["hive_id"] not in hives
                    ):
                        hives.append(dev["hive_id"])
                return hives

        stmt = text(
            """
            SELECT DISTINCT hive_id
            FROM kitchen_devices
            WHERE owner_farmer_id = :owner_farmer_id
              AND UPPER(block_id) = :block_id
              AND hive_id IS NOT NULL
            ORDER BY hive_id ASC
            """
        )

        async def _op(session: Any) -> List[str]:
            res = await session.execute(
                stmt, {"owner_farmer_id": farmer, "block_id": blk}
            )
            return [str(r[0]) for r in res.all() if r[0]]

        return await self._run_sql(_op)

    async def build_merged_telemetry_context(
        self,
        owner_farmer_id: str,
        hive_id: str,
        block_id: str,
        *,
        base_context: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Merge in-hive telemetry (`base_context` / seeded fusion+PLIP+FrameSense context)
        with block-level and hive-level `kitchen_external_state` snapshots.

        Populates:
          - Nested namespaces (`context["soil"]["moisture_pct"]`, `context["spray"]["active"]`)
          - Dotted keys (`context["soil.moisture_pct"]`, `context["spray.active"]`)
          - Flat canonical aliases (`soil_moisture_pct`, `spray_window_active`,
            `weight_7d_wcraw_delta_kg` <-> `wcraw_delta_7d_kg`) so both dotted Kitchen
            recipes and flat BeeYield recipes evaluate identically.
        """
        farmer = str(owner_farmer_id or "").strip()
        hid = str(hive_id or "").strip()
        blk = str(block_id or "").strip().upper()

        async with self._lock:
            seeded = copy.deepcopy(self._mem_hive_base_context.get((farmer, hid), {}))

        ctx: Dict[str, Any] = {
            **seeded,
            **(copy.deepcopy(base_context) if isinstance(base_context, dict) else {}),
            "hive_id": hid,
            "block": blk,
            "farm_block": blk,
            "sensors_connected": True,
        }

        # Sync Meikle 7d weight delta alias in both directions
        if "wcraw_delta_7d_kg" in ctx and "weight_7d_wcraw_delta_kg" not in ctx:
            ctx["weight_7d_wcraw_delta_kg"] = ctx["wcraw_delta_7d_kg"]
        elif "weight_7d_wcraw_delta_kg" in ctx and "wcraw_delta_7d_kg" not in ctx:
            ctx["wcraw_delta_7d_kg"] = ctx["weight_7d_wcraw_delta_kg"]

        rows = await self.get_external_state_rows(farmer, blk, hive_id=hid)
        for row in rows:
            ns = str(row["namespace"])
            metrics = row.get("metrics_json") or {}
            ns_dict = ctx.setdefault(ns, {})
            if isinstance(ns_dict, dict):
                ns_dict.update(copy.deepcopy(metrics))
            for k, v in metrics.items():
                if v is not None:
                    ctx[f"{ns}.{k}"] = v

        # Mirror key flat canonical aliases for backward compatibility with existing packs
        if "soil.moisture_pct" in ctx:
            ctx.setdefault("soil_moisture_pct", ctx["soil.moisture_pct"])
        if "soil.temp_c" in ctx:
            ctx.setdefault("soil_temp_c", ctx["soil.temp_c"])
        if "soil.ec_ds_m" in ctx:
            ctx.setdefault("soil_ec_ds_m", ctx["soil.ec_ds_m"])
        if "weather.wind_kph" in ctx:
            ctx.setdefault("wind_kph", ctx["weather.wind_kph"])
        if "weather.rain_mm_24h" in ctx:
            ctx.setdefault("precip_mm", ctx["weather.rain_mm_24h"])
            ctx.setdefault("rain_mm", ctx["weather.rain_mm_24h"])
        if "weather.solar_wm2" in ctx:
            ctx.setdefault("solar_irradiance_wm2", ctx["weather.solar_wm2"])
        if "spray.active" in ctx:
            ctx.setdefault("spray_window_active", bool(ctx["spray.active"]))
        if "spray.reentry_hours" in ctx:
            ctx.setdefault("spray_reentry_hours", ctx["spray.reentry_hours"])
        if "spray.chemical_name" in ctx:
            ctx.setdefault("spray_chemical", ctx["spray.chemical_name"])
        if "spray.toxicity_class" in ctx:
            ctx.setdefault("spray_hazard_tier", str(ctx["spray.toxicity_class"]).lower())
        if "hive_external.weight_kg" in ctx:
            ctx.setdefault("weight_kg", ctx["hive_external.weight_kg"])
        if "hive_external.weight_7d_wcraw_delta_kg" in ctx:
            ctx["weight_7d_wcraw_delta_kg"] = ctx["hive_external.weight_7d_wcraw_delta_kg"]
            ctx["wcraw_delta_7d_kg"] = ctx["hive_external.weight_7d_wcraw_delta_kg"]

        return ctx
