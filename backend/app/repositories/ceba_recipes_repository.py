"""
CEBA Recipes Repository
=======================
Provides async persistence for:
  1. `ceba_recipes` — farmer/cooperative JsonLogic recipe definitions
  2. `ceba_recipe_triggers` — per-(recipe_id, hive_id) trigger & cooldown ledger

Mirrors `WhatsAppV27Repository` dual-backend architecture:
  - SQLAlchemy 2.0 `AsyncSession` / `async_sessionmaker` (CloudNativePG / Postgres)
  - `asyncio.Lock`-guarded in-memory store (offline unit tests & zero-config dev)
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import copy
from datetime import datetime, timedelta, timezone
import json
import logging
import math
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Tuple
import uuid

from sqlalchemy import text

logger = logging.getLogger(__name__)

_ALLOWED_TRIGGER_TYPES = frozenset(
    {
        "fusion_telemetry",
        "webhook_event",
        "weather_threshold",
        "forage_dearth",
        "schedule",
        "spray_schedule",
        "iot_telemetry",
    }
)
_ALLOWED_SEVERITIES = frozenset({"CRITICAL", "HIGH", "ADVISORY", "MEDIUM", "LOW"})
_ALLOWED_DISPATCH_STATUSES = frozenset(
    {
        "pending",
        "dispatched",
        "suppressed_cooldown",
        "deferred_quiet_hours",
        "routed_shadow_mode",
        "no_verified_session",
        "tenant_mismatch",
        "send_failed",
    }
)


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


def _coerce_pg_uuid(raw: str) -> str:
    try:
        return str(uuid.UUID(str(raw)))
    except ValueError:
        return str(uuid.uuid5(uuid.NAMESPACE_URL, str(raw)))


def _normalize_severity(severity: Optional[str]) -> str:
    candidate = str(severity or "ADVISORY").strip().upper()
    return candidate if candidate in _ALLOWED_SEVERITIES else "ADVISORY"


def _normalize_trigger_type(trigger_type: Optional[str]) -> str:
    candidate = str(trigger_type or "fusion_telemetry").strip().lower()
    if candidate not in _ALLOWED_TRIGGER_TYPES:
        raise ValueError(
            f"trigger_type must be one of {sorted(_ALLOWED_TRIGGER_TYPES)}, got {trigger_type!r}"
        )
    return candidate


def _sanitize_json_value(value: Any) -> Any:
    if value is None or isinstance(value, (bool, str, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, datetime):
        return _ensure_utc(value).isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _sanitize_json_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_json_value(v) for v in value]
    return str(value)


def _safe_json_dumps(value: Any) -> str:
    return json.dumps(_sanitize_json_value(value), allow_nan=False)


def _row_mapping_to_dict(mapping: Any) -> Dict[str, Any]:
    out = dict(mapping)
    for uuid_key in ("id", "farmer_id", "user_id", "recipe_id"):
        if uuid_key in out and out[uuid_key] is not None:
            out[uuid_key] = str(out[uuid_key])
    for json_key in ("rule_ast", "telemetry_snapshot", "alert_payload"):
        if json_key in out and isinstance(out[json_key], str):
            try:
                out[json_key] = json.loads(out[json_key])
            except ValueError:
                pass
    return out


class CebaRecipesRepository:
    """Async repository for `ceba_recipes` and `ceba_recipe_triggers`."""

    def __init__(
        self,
        session_factory: Optional[Callable[[], Any]] = None,
        *,
        in_memory: Optional[bool] = None,
        max_mem_triggers: int = 10000,
    ) -> None:
        self._session_factory = session_factory
        self._max_mem_triggers = max(1, int(max_mem_triggers))
        self._lock = asyncio.Lock()
        self._locks_guard = asyncio.Lock()
        self._recipe_hive_locks: Dict[Tuple[str, str], List[Any]] = {}
        self._mem_recipes: Dict[str, Dict[str, Any]] = {}
        self._mem_triggers: Dict[str, Dict[str, Any]] = {}

        if session_factory is not None and in_memory is not True:
            self._mode = "sql"
        else:
            self._mode = "memory"

    @property
    def mode(self) -> str:
        return self._mode

    @asynccontextmanager
    async def hive_recipe_lock(
        self, recipe_id: str, hive_id: str
    ) -> AsyncIterator[None]:
        """Per-(recipe_id, hive_id) async mutex guarding cooldown check and trigger insert."""
        key = (_coerce_pg_uuid(str(recipe_id)), str(hive_id))
        async with self._locks_guard:
            entry = self._recipe_hive_locks.get(key)
            if entry is None:
                entry = [asyncio.Lock(), 0]
                self._recipe_hive_locks[key] = entry
            entry[1] += 1
            lock: asyncio.Lock = entry[0]
        try:
            async with lock:
                yield
        finally:
            async with self._locks_guard:
                cur = self._recipe_hive_locks.get(key)
                if cur is not None:
                    cur[1] -= 1
                    if cur[1] <= 0:
                        self._recipe_hive_locks.pop(key, None)

    async def _run_sql(self, fn: Callable[[Any], Any]) -> Any:
        assert self._session_factory is not None
        if hasattr(self._session_factory, "execute"):
            return await fn(self._session_factory)
        async with self._session_factory() as session:
            async with session.begin():
                return await fn(session)

    @staticmethod
    def _normalize_recipe_record(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for id_key in ("id", "farmer_id", "user_id"):
            if out.get(id_key) is not None:
                out[id_key] = str(out[id_key])
        for dt_key in ("created_at", "updated_at"):
            if out.get(dt_key) is not None:
                out[dt_key] = _parse_dt(out[dt_key])
        if isinstance(out.get("rule_ast"), str):
            try:
                out["rule_ast"] = json.loads(out["rule_ast"])
            except ValueError:
                pass
        out["enabled"] = bool(out.get("enabled", True))
        out["cooldown_minutes"] = int(
            out["cooldown_minutes"] if out.get("cooldown_minutes") is not None else 360
        )
        return out

    @staticmethod
    def _normalize_trigger_record(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for id_key in ("id", "recipe_id", "farmer_id"):
            if out.get(id_key) is not None:
                out[id_key] = str(out[id_key])
        for dt_key in ("triggered_at", "cooldown_until"):
            if out.get(dt_key) is not None:
                out[dt_key] = _parse_dt(out[dt_key])
        out["dispatched"] = bool(out.get("dispatched", False))
        return out

    def _trim_mem_triggers(self) -> None:
        while len(self._mem_triggers) > self._max_mem_triggers:
            self._mem_triggers.pop(next(iter(self._mem_triggers)))

    # ------------------------------------------------------------------
    # 1. ceba_recipes
    # ------------------------------------------------------------------

    async def create_recipe(self, recipe: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(recipe, dict):
            raise ValueError("recipe must be a dict")
        farmer_id = str(recipe.get("farmer_id") or "").strip()
        if not farmer_id:
            raise ValueError("farmer_id is required")
        name = str(recipe.get("name") or "").strip()
        if not name:
            raise ValueError("name is required and must be non-empty")
        rule_ast = recipe.get("rule_ast")
        if not isinstance(rule_ast, dict) or not rule_ast:
            raise ValueError("rule_ast must be a non-empty JsonLogic dict")

        cooldown_minutes = int(
            recipe["cooldown_minutes"]
            if recipe.get("cooldown_minutes") is not None
            else 360
        )
        if cooldown_minutes < 0:
            raise ValueError("cooldown_minutes must be >= 0")

        now = _ensure_utc()
        recipe_id = str(recipe.get("id") or uuid.uuid4())
        user_id = str(recipe["user_id"]) if recipe.get("user_id") else None
        hive_id = str(recipe["hive_id"]) if recipe.get("hive_id") else None
        slug = str(recipe["slug"]) if recipe.get("slug") else None
        description = str(recipe["description"]) if recipe.get("description") else None
        pack_code = str(recipe["pack_code"]) if recipe.get("pack_code") else None
        trigger_type = _normalize_trigger_type(recipe.get("trigger_type"))
        severity = _normalize_severity(recipe.get("severity"))
        action_type = str(recipe.get("action_type") or "send_alert").strip() or "send_alert"
        action_template_en = str(recipe.get("action_template_en") or "")
        action_template_sw = (
            str(recipe["action_template_sw"])
            if recipe.get("action_template_sw") is not None
            else None
        )
        natural_language_rule = (
            str(recipe["natural_language_rule"])
            if recipe.get("natural_language_rule") is not None
            else None
        )
        enabled = bool(recipe.get("enabled", True))
        ast_copy = copy.deepcopy(rule_ast)

        if self._mode == "memory":
            async with self._lock:
                record: Dict[str, Any] = {
                    "id": recipe_id,
                    "farmer_id": farmer_id,
                    "user_id": user_id,
                    "hive_id": hive_id,
                    "slug": slug,
                    "name": name,
                    "description": description,
                    "pack_code": pack_code,
                    "trigger_type": trigger_type,
                    "rule_ast": ast_copy,
                    "natural_language_rule": natural_language_rule,
                    "severity": severity,
                    "action_type": action_type,
                    "action_template_en": action_template_en,
                    "action_template_sw": action_template_sw,
                    "cooldown_minutes": cooldown_minutes,
                    "enabled": enabled,
                    "created_at": now,
                    "updated_at": now,
                }
                self._mem_recipes[recipe_id] = record
                return copy.deepcopy(record)

        stmt = text(
            """
            INSERT INTO ceba_recipes (
                id, farmer_id, user_id, hive_id, slug, name, description,
                pack_code, trigger_type, rule_ast, natural_language_rule,
                severity, action_type, action_template_en, action_template_sw,
                cooldown_minutes, enabled, created_at, updated_at
            ) VALUES (
                CAST(:id AS uuid), CAST(:farmer_id AS uuid), CAST(:user_id AS uuid),
                :hive_id, :slug, :name, :description,
                :pack_code, :trigger_type, CAST(:rule_ast AS jsonb), :natural_language_rule,
                :severity, :action_type, :action_template_en, :action_template_sw,
                :cooldown_minutes, :enabled, :now_utc, :now_utc
            )
            RETURNING id, farmer_id, user_id, hive_id, slug, name, description,
                      pack_code, trigger_type, rule_ast, natural_language_rule,
                      severity, action_type, action_template_en, action_template_sw,
                      cooldown_minutes, enabled, created_at, updated_at
            """
        )

        async def _op(session: Any) -> Dict[str, Any]:
            res = await session.execute(
                stmt,
                {
                    "id": _coerce_pg_uuid(recipe_id),
                    "farmer_id": _coerce_pg_uuid(farmer_id),
                    "user_id": _coerce_pg_uuid(user_id) if user_id else None,
                    "hive_id": hive_id,
                    "slug": slug,
                    "name": name,
                    "description": description,
                    "pack_code": pack_code,
                    "trigger_type": trigger_type,
                    "rule_ast": _safe_json_dumps(ast_copy),
                    "natural_language_rule": natural_language_rule,
                    "severity": severity,
                    "action_type": action_type,
                    "action_template_en": action_template_en,
                    "action_template_sw": action_template_sw,
                    "cooldown_minutes": cooldown_minutes,
                    "enabled": enabled,
                    "now_utc": now,
                },
            )
            return self._normalize_recipe_record(_row_mapping_to_dict(res.mappings().one()))

        return await self._run_sql(_op)

    async def list_enabled_recipes(
        self,
        farmer_id: str,
        *,
        hive_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        fid_str = str(farmer_id or "").strip()
        if not fid_str:
            return []

        if self._mode == "memory":
            async with self._lock:
                results: List[Dict[str, Any]] = []
                for row in self._mem_recipes.values():
                    if str(row.get("farmer_id") or "") != fid_str:
                        continue
                    if row.get("enabled") is not True:
                        continue
                    row_hive = row.get("hive_id")
                    if hive_id is not None and row_hive is not None and str(row_hive) != str(hive_id):
                        continue
                    results.append(copy.deepcopy(row))
                results.sort(
                    key=lambda r: _parse_dt(r.get("created_at"))
                    or datetime.min.replace(tzinfo=timezone.utc)
                )
                return results

        if hive_id is not None:
            stmt = text(
                """
                SELECT id, farmer_id, user_id, hive_id, slug, name, description,
                       pack_code, trigger_type, rule_ast, natural_language_rule,
                       severity, action_type, action_template_en, action_template_sw,
                       cooldown_minutes, enabled, created_at, updated_at
                FROM ceba_recipes
                WHERE farmer_id = CAST(:farmer_id AS uuid)
                  AND enabled IS TRUE
                  AND (hive_id IS NULL OR hive_id = :hive_id)
                ORDER BY created_at ASC
                """
            )
            params: Dict[str, Any] = {
                "farmer_id": _coerce_pg_uuid(fid_str),
                "hive_id": str(hive_id),
            }
        else:
            stmt = text(
                """
                SELECT id, farmer_id, user_id, hive_id, slug, name, description,
                       pack_code, trigger_type, rule_ast, natural_language_rule,
                       severity, action_type, action_template_en, action_template_sw,
                       cooldown_minutes, enabled, created_at, updated_at
                FROM ceba_recipes
                WHERE farmer_id = CAST(:farmer_id AS uuid)
                  AND enabled IS TRUE
                ORDER BY created_at ASC
                """
            )
            params = {"farmer_id": _coerce_pg_uuid(fid_str)}

        async def _op(session: Any) -> List[Dict[str, Any]]:
            res = await session.execute(stmt, params)
            return [
                self._normalize_recipe_record(_row_mapping_to_dict(m))
                for m in res.mappings().all()
            ]

        return await self._run_sql(_op)

    # ------------------------------------------------------------------
    # 2. ceba_recipe_triggers
    # ------------------------------------------------------------------

    async def is_recipe_in_cooldown(
        self,
        *,
        recipe_id: str,
        hive_id: str,
        now_utc: Optional[datetime] = None,
    ) -> bool:
        ts = _ensure_utc(now_utc)
        rid_str = str(recipe_id or "").strip()
        hid_str = str(hive_id or "").strip()
        if not rid_str or not hid_str:
            return False

        if self._mode == "memory":
            async with self._lock:
                matching = [
                    row
                    for row in self._mem_triggers.values()
                    if str(row.get("recipe_id") or "") == rid_str
                    and str(row.get("hive_id") or "") == hid_str
                ]
                if not matching:
                    return False
                matching.sort(
                    key=lambda r: _parse_dt(r.get("triggered_at"))
                    or datetime.min.replace(tzinfo=timezone.utc),
                    reverse=True,
                )
                cd_until = _parse_dt(matching[0].get("cooldown_until"))
                return bool(cd_until is not None and ts < cd_until)

        pg_rid = _coerce_pg_uuid(rid_str)
        stmt = text(
            """
            SELECT cooldown_until
            FROM ceba_recipe_triggers
            WHERE recipe_id = CAST(:recipe_id AS uuid)
              AND hive_id = :hive_id
            ORDER BY triggered_at DESC
            LIMIT 1
            """
        )

        async def _op_check(session: Any) -> Tuple[bool, Optional[datetime]]:
            res = await session.execute(
                stmt, {"recipe_id": pg_rid, "hive_id": hid_str}
            )
            row = res.first()
            if row is None:
                return False, None
            return True, (_ensure_utc(row[0]) if row[0] is not None else None)

        sql_found_row, sql_cd = await self._run_sql(_op_check)
        if sql_found_row:
            return bool(sql_cd is not None and ts < sql_cd)

        # Fallback check for unpersisted inline/pack triggers
        async with self._lock:
            matching = [
                row
                for row in self._mem_triggers.values()
                if str(row.get("recipe_id") or "") in {rid_str, pg_rid}
                and str(row.get("hive_id") or "") == hid_str
            ]
            if not matching:
                return False
            matching.sort(
                key=lambda r: _parse_dt(r.get("triggered_at"))
                or datetime.min.replace(tzinfo=timezone.utc),
                reverse=True,
            )
            cd_until = _parse_dt(matching[0].get("cooldown_until"))
            return bool(cd_until is not None and ts < cd_until)

    async def record_recipe_trigger(
        self,
        *,
        recipe_id: str,
        farmer_id: str,
        hive_id: str,
        severity: str,
        telemetry_snapshot: Dict[str, Any],
        alert_payload: Dict[str, Any],
        cooldown_minutes: int,
        dispatched: bool = False,
        dispatch_status: str = "pending",
        arm_cooldown: bool = True,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        ts = _ensure_utc(now_utc)
        rid_str = str(recipe_id or "").strip()
        fid_str = str(farmer_id or "").strip()
        hid_str = str(hive_id or "").strip()
        if not rid_str or not fid_str or not hid_str:
            raise ValueError("recipe_id, farmer_id, and hive_id are required")

        clean_status = str(dispatch_status or "pending").strip().lower()
        if clean_status not in _ALLOWED_DISPATCH_STATUSES:
            raise ValueError(
                f"dispatch_status must be one of {sorted(_ALLOWED_DISPATCH_STATUSES)}, got {dispatch_status!r}"
            )
        norm_sev = _normalize_severity(severity)
        cd_mins = max(0, int(cooldown_minutes))
        cd_until = (
            ts + timedelta(minutes=cd_mins)
            if (arm_cooldown and cd_mins > 0)
            else None
        )
        trigger_id = str(uuid.uuid4())
        snap_copy = _sanitize_json_value(copy.deepcopy(dict(telemetry_snapshot or {})))
        payload_copy = _sanitize_json_value(copy.deepcopy(dict(alert_payload or {})))

        if self._mode == "memory":
            async with self._lock:
                record: Dict[str, Any] = {
                    "id": trigger_id,
                    "recipe_id": rid_str,
                    "farmer_id": fid_str,
                    "hive_id": hid_str,
                    "severity": norm_sev,
                    "telemetry_snapshot": snap_copy,
                    "alert_payload": payload_copy,
                    "dispatched": bool(dispatched),
                    "dispatch_status": clean_status,
                    "triggered_at": ts,
                    "cooldown_until": cd_until,
                    "persisted": True,
                }
                self._mem_triggers[trigger_id] = record
                self._trim_mem_triggers()
                return copy.deepcopy(record)

        pg_rid = _coerce_pg_uuid(rid_str)
        pg_fid = _coerce_pg_uuid(fid_str)

        async def _op(session: Any) -> Optional[Dict[str, Any]]:
            exists_res = await session.execute(
                text("SELECT 1 FROM ceba_recipes WHERE id = CAST(:recipe_id AS uuid) LIMIT 1"),
                {"recipe_id": pg_rid},
            )
            if exists_res.first() is None:
                return None

            ins = text(
                """
                INSERT INTO ceba_recipe_triggers (
                    id, recipe_id, farmer_id, hive_id, severity,
                    telemetry_snapshot, alert_payload, dispatched,
                    dispatch_status, triggered_at, cooldown_until
                ) VALUES (
                    CAST(:id AS uuid), CAST(:recipe_id AS uuid), CAST(:farmer_id AS uuid),
                    :hive_id, :severity,
                    CAST(:telemetry_snapshot AS jsonb), CAST(:alert_payload AS jsonb),
                    :dispatched, :dispatch_status, :triggered_at, :cooldown_until
                )
                RETURNING id, recipe_id, farmer_id, hive_id, severity,
                          telemetry_snapshot, alert_payload, dispatched,
                          dispatch_status, triggered_at, cooldown_until
                """
            )
            res = await session.execute(
                ins,
                {
                    "id": trigger_id,
                    "recipe_id": pg_rid,
                    "farmer_id": pg_fid,
                    "hive_id": hid_str,
                    "severity": norm_sev,
                    "telemetry_snapshot": _safe_json_dumps(snap_copy),
                    "alert_payload": _safe_json_dumps(payload_copy),
                    "dispatched": bool(dispatched),
                    "dispatch_status": clean_status,
                    "triggered_at": ts,
                    "cooldown_until": cd_until,
                },
            )
            out = self._normalize_trigger_record(_row_mapping_to_dict(res.mappings().one()))
            out["persisted"] = True
            return out

        persisted_row = await self._run_sql(_op)
        if persisted_row is not None:
            return persisted_row

        # Inline / unpersisted recipe pack: skip FK-dependent SQL INSERT cleanly
        async with self._lock:
            unpersisted: Dict[str, Any] = {
                "id": trigger_id,
                "recipe_id": rid_str,
                "farmer_id": fid_str,
                "hive_id": hid_str,
                "severity": norm_sev,
                "telemetry_snapshot": snap_copy,
                "alert_payload": payload_copy,
                "dispatched": bool(dispatched),
                "dispatch_status": clean_status,
                "triggered_at": ts,
                "cooldown_until": cd_until,
                "persisted": False,
            }
            self._mem_triggers[trigger_id] = unpersisted
            self._trim_mem_triggers()
            return copy.deepcopy(unpersisted)

    async def update_trigger_dispatch(
        self,
        trigger_id: str,
        *,
        dispatched: bool,
        dispatch_status: str,
        cooldown_until: Optional[datetime] = None,
        clear_cooldown: bool = False,
    ) -> bool:
        clean_tid = str(trigger_id or "").strip()
        if not clean_tid:
            return False
        clean_status = str(dispatch_status or "").strip().lower()
        if clean_status not in _ALLOWED_DISPATCH_STATUSES:
            raise ValueError(
                f"dispatch_status must be one of {sorted(_ALLOWED_DISPATCH_STATUSES)}, got {dispatch_status!r}"
            )
        new_cd = _ensure_utc(cooldown_until) if cooldown_until is not None else None

        if self._mode == "memory":
            async with self._lock:
                row = self._mem_triggers.get(clean_tid)
                if row is None:
                    return False
                row["dispatched"] = bool(dispatched)
                row["dispatch_status"] = clean_status
                if clear_cooldown:
                    row["cooldown_until"] = None
                elif new_cd is not None:
                    row["cooldown_until"] = new_cd
                return True

        pg_tid = _coerce_pg_uuid(clean_tid)
        if clear_cooldown:
            stmt = text(
                """
                UPDATE ceba_recipe_triggers
                SET dispatched = :dispatched,
                    dispatch_status = :dispatch_status,
                    cooldown_until = NULL
                WHERE id = CAST(:trigger_id AS uuid)
                RETURNING id
                """
            )
            params: Dict[str, Any] = {
                "trigger_id": pg_tid,
                "dispatched": bool(dispatched),
                "dispatch_status": clean_status,
            }
        elif new_cd is not None:
            stmt = text(
                """
                UPDATE ceba_recipe_triggers
                SET dispatched = :dispatched,
                    dispatch_status = :dispatch_status,
                    cooldown_until = :cooldown_until
                WHERE id = CAST(:trigger_id AS uuid)
                RETURNING id
                """
            )
            params = {
                "trigger_id": pg_tid,
                "dispatched": bool(dispatched),
                "dispatch_status": clean_status,
                "cooldown_until": new_cd,
            }
        else:
            stmt = text(
                """
                UPDATE ceba_recipe_triggers
                SET dispatched = :dispatched,
                    dispatch_status = :dispatch_status
                WHERE id = CAST(:trigger_id AS uuid)
                RETURNING id
                """
            )
            params = {
                "trigger_id": pg_tid,
                "dispatched": bool(dispatched),
                "dispatch_status": clean_status,
            }

        async def _op(session: Any) -> bool:
            res = await session.execute(stmt, params)
            return res.first() is not None

        if await self._run_sql(_op):
            return True

        async with self._lock:
            row = self._mem_triggers.get(clean_tid)
            if row is None:
                return False
            row["dispatched"] = bool(dispatched)
            row["dispatch_status"] = clean_status
            if clear_cooldown:
                row["cooldown_until"] = None
            elif new_cd is not None:
                row["cooldown_until"] = new_cd
            return True

    async def list_triggers(
        self,
        *,
        farmer_id: Optional[str] = None,
        hive_id: Optional[str] = None,
        recipe_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        if self._mode == "memory":
            async with self._lock:
                results: List[Dict[str, Any]] = []
                for row in self._mem_triggers.values():
                    if farmer_id is not None and str(row.get("farmer_id") or "") != str(farmer_id):
                        continue
                    if hive_id is not None and str(row.get("hive_id") or "") != str(hive_id):
                        continue
                    if recipe_id is not None and str(row.get("recipe_id") or "") != str(recipe_id):
                        continue
                    results.append(copy.deepcopy(row))
                results.sort(
                    key=lambda r: _parse_dt(r.get("triggered_at"))
                    or datetime.min.replace(tzinfo=timezone.utc),
                    reverse=True,
                )
                return results

        params: Dict[str, Any] = {
            "farmer_id": _coerce_pg_uuid(str(farmer_id)) if farmer_id is not None else None,
            "hive_id": str(hive_id) if hive_id is not None else None,
            "recipe_id": _coerce_pg_uuid(str(recipe_id)) if recipe_id is not None else None,
        }
        stmt = text(
            """
            SELECT id, recipe_id, farmer_id, hive_id, severity,
                   telemetry_snapshot, alert_payload, dispatched,
                   dispatch_status, triggered_at, cooldown_until
            FROM ceba_recipe_triggers
            WHERE (CAST(:farmer_id AS uuid) IS NULL OR farmer_id = CAST(:farmer_id AS uuid))
              AND (CAST(:hive_id AS text) IS NULL OR hive_id = CAST(:hive_id AS text))
              AND (CAST(:recipe_id AS uuid) IS NULL OR recipe_id = CAST(:recipe_id AS uuid))
            ORDER BY triggered_at DESC
            """
        )

        async def _op(session: Any) -> List[Dict[str, Any]]:
            res = await session.execute(stmt, params)
            rows = [
                self._normalize_trigger_record(_row_mapping_to_dict(m))
                for m in res.mappings().all()
            ]
            for r in rows:
                r["persisted"] = True
            return rows

        sql_rows = await self._run_sql(_op)

        async with self._lock:
            mem_rows: List[Dict[str, Any]] = []
            for row in self._mem_triggers.values():
                if farmer_id is not None and str(row.get("farmer_id") or "") not in {
                    str(farmer_id),
                    _coerce_pg_uuid(str(farmer_id)),
                }:
                    continue
                if hive_id is not None and str(row.get("hive_id") or "") != str(hive_id):
                    continue
                if recipe_id is not None and str(row.get("recipe_id") or "") not in {
                    str(recipe_id),
                    _coerce_pg_uuid(str(recipe_id)),
                }:
                    continue
                mem_rows.append(copy.deepcopy(row))

        combined = sql_rows + mem_rows
        combined.sort(
            key=lambda r: _parse_dt(r.get("triggered_at"))
            or datetime.min.replace(tzinfo=timezone.utc),
            reverse=True,
        )
        return combined
