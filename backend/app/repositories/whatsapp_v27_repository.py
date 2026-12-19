"""
WhatsApp Cloud API v27.0 Repository
===================================
Provides async persistence for:
  1. `wa_farmer_sessions` (verified `wa_id` <-> `farmer_id`/`user_id` & 24h window)
  2. `wa_message_dedup` (atomic `wamid` idempotency claims)
  3. `wa_alert_cooldowns` (4h/12h cooldowns & quiet-hours digest deferral)

Supports three execution backends cleanly:
  - SQLAlchemy 2.0 `AsyncSession` / `async_sessionmaker` (CloudNativePG / Postgres)
  - Supabase PostgREST (`service_role` key)
  - `asyncio.Lock`-guarded in-memory store (unit tests & zero-config local dev)
"""

from __future__ import annotations

import asyncio
from collections import deque
import copy
from datetime import datetime, timedelta, timezone
import json
import logging
import os
import re
from typing import Any, Callable, Dict, List, Optional, Tuple
import uuid

import httpx
from sqlalchemy import text

from app.core.config import settings

logger = logging.getLogger(__name__)

_ALLOWED_LANGUAGES = frozenset({"en", "sw", "sheng", "auto"})
_ALLOWED_MESSAGE_TYPES = frozenset(
    {"text", "audio", "image", "document", "interactive", "button", "location", "unknown"}
)
_ALLOWED_SWARM_EVENT_TYPES = frozenset({"SWARM_REPRODUCTIVE", "ABSCOND_STRESS"})
_ALLOWED_SWARM_GT_STATUSES = frozenset(
    {
        "pending_officer_review",
        "approved_forwarded",
        "marked_false_positive",
        "farmer_confirmed",
        "expired",
    }
)
_ALLOWED_SEVERITIES = frozenset({"CRITICAL", "HIGH", "MEDIUM", "LOW", "ADVISORY"})
_ALLOWED_WAMID_STATUSES = frozenset({"accepted", "published", "processed", "failed"})
MAX_OFFLINE_BUFFER = 1000
_SEVERITY_RANK: Dict[str, int] = {
    "LOW": 1,
    "MEDIUM": 2,
    "ADVISORY": 3,
    "HIGH": 4,
    "CRITICAL": 5,
}
_WA_ID_CLEAN_RE = re.compile(r"[\s\-()]+")


def normalize_wa_id(wa_id: str) -> str:
    """Normalize a WhatsApp ID / E.164 phone number to canonical digits."""
    cleaned = _WA_ID_CLEAN_RE.sub("", str(wa_id or "").strip())
    return cleaned.removeprefix("+")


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


def _normalize_language(lang: Optional[str]) -> str:
    candidate = (lang or "en").strip().lower()
    return candidate if candidate in _ALLOWED_LANGUAGES else "en"


def _normalize_message_type(message_type: Optional[str]) -> str:
    candidate = (message_type or "unknown").strip().lower()
    if candidate == "voice":
        return "audio"
    return candidate if candidate in _ALLOWED_MESSAGE_TYPES else "unknown"


def _normalize_severity(severity: Optional[str]) -> str:
    candidate = (severity or "ADVISORY").strip().upper()
    return candidate if candidate in _ALLOWED_SEVERITIES else "ADVISORY"


def _pick_higher_severity(*candidates: Optional[str]) -> str:
    best = "LOW"
    best_rank = 0
    for cand in candidates:
        if not cand:
            continue
        norm = _normalize_severity(cand)
        rank = _SEVERITY_RANK.get(norm, 0)
        if rank > best_rank:
            best = norm
            best_rank = rank
    return best


def _merge_deferred_payload(
    *,
    existing_payload: Optional[Dict[str, Any]],
    existing_severity: Optional[str],
    new_payload: Dict[str, Any],
    new_severity: str,
    already_deferred: bool,
) -> Tuple[Dict[str, Any], str]:
    payload_copy = copy.deepcopy(dict(new_payload or {}))
    if not already_deferred:
        highest = _pick_higher_severity(new_severity)
        occ = int(payload_copy.get("occurrence_count") or 1)
        merged = {
            **payload_copy,
            "occurrence_count": occ,
            "highest_severity": highest,
            "latest_event": copy.deepcopy(payload_copy),
        }
        return merged, highest

    prev = copy.deepcopy(dict(existing_payload or {}))
    occ = int(prev.get("occurrence_count") or 1) + 1
    highest = _pick_higher_severity(
        existing_severity,
        prev.get("highest_severity"),
        new_severity,
    )
    merged = {
        **prev,
        **payload_copy,
        "occurrence_count": occ,
        "highest_severity": highest,
        "latest_event": copy.deepcopy(payload_copy),
    }
    return merged, highest


def _row_mapping_to_dict(mapping: Any) -> Dict[str, Any]:
    out = dict(mapping)
    for uuid_key in ("id", "farmer_id", "user_id"):
        if uuid_key in out and out[uuid_key] is not None:
            out[uuid_key] = str(out[uuid_key])
    return out


class WhatsAppV27Repository:
    """Async repository for WhatsApp v27.0 sessions, wamid dedup, and alert cooldowns."""

    def __init__(
        self,
        session_factory: Optional[Callable[[], Any]] = None,
        *,
        in_memory: Optional[bool] = None,
        supabase_url: Optional[str] = None,
        supabase_service_role_key: Optional[str] = None,
        http_client: Optional[httpx.AsyncClient] = None,
        max_dedup_entries: int = 50000,
        max_offline_buffer: int = MAX_OFFLINE_BUFFER,
    ) -> None:
        self._session_factory = session_factory
        self._http_client = http_client
        self._max_dedup_entries = max(1, int(max_dedup_entries))
        self._max_offline_buffer = max(1, int(max_offline_buffer))

        self._supabase_url = (
            supabase_url if supabase_url is not None else settings.SUPABASE_URL
        ).rstrip("/")
        self._supabase_key = (
            supabase_service_role_key
            if supabase_service_role_key is not None
            else settings.SUPABASE_SERVICE_ROLE_KEY
        )

        self._lock = asyncio.Lock()
        self._mem_sessions: Dict[str, Dict[str, Any]] = {}
        self._mem_dedup: Dict[str, Dict[str, Any]] = {}
        self._mem_cooldowns: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
        self._mem_fusion_events: deque[Dict[str, Any]] = deque(
            maxlen=self._max_offline_buffer
        )
        self._mem_officer_shadow_alerts: deque[Dict[str, Any]] = deque(
            maxlen=self._max_offline_buffer
        )
        self._mem_officer_assignments: Dict[str, Dict[str, Any]] = {}
        self._mem_swarm_ground_truth_events: Dict[str, Dict[str, Any]] = {}

        if session_factory is not None:
            self._mode = "sql"
        elif in_memory is True:
            self._mode = "memory"
        elif in_memory is False:
            if self._supabase_url and self._supabase_key:
                self._mode = "supabase"
            else:
                self._mode = "memory"
        else:
            is_testing = os.getenv("BEEYIELD_TESTING") == "1"
            if not is_testing and self._supabase_url and self._supabase_key:
                self._mode = "supabase"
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

    async def _supabase_request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, str]] = None,
        json_body: Optional[Any] = None,
        prefer: Optional[str] = None,
    ) -> httpx.Response:
        url = f"{self._supabase_url}/rest/v1/{path}"
        headers = {
            "apikey": self._supabase_key or "",
            "Authorization": f"Bearer {self._supabase_key or ''}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer

        if self._http_client is not None:
            return await self._http_client.request(
                method, url, params=params, json=json_body, headers=headers
            )

        async with httpx.AsyncClient(timeout=15.0) as client:
            return await client.request(
                method, url, params=params, json=json_body, headers=headers
            )

    @staticmethod
    def _normalize_session_record(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for dt_key in (
            "last_inbound_at",
            "window_expires_at",
            "last_outbound_at",
            "created_at",
            "updated_at",
        ):
            if dt_key in out and out[dt_key] is not None:
                out[dt_key] = _parse_dt(out[dt_key])
        if out.get("farmer_id") is not None:
            out["farmer_id"] = str(out["farmer_id"])
        if out.get("user_id") is not None:
            out["user_id"] = str(out["user_id"])
        if out.get("id") is not None:
            out["id"] = str(out["id"])
        return out

    @staticmethod
    def _normalize_cooldown_record(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for dt_key in (
            "last_sent_at",
            "cooldown_until",
            "deferred_until",
            "created_at",
            "updated_at",
        ):
            if dt_key in out and out[dt_key] is not None:
                out[dt_key] = _parse_dt(out[dt_key])
        for id_key in ("id", "farmer_id", "user_id"):
            if out.get(id_key) is not None:
                out[id_key] = str(out[id_key])
        return out

    # ------------------------------------------------------------------
    # 1. wa_farmer_sessions
    # ------------------------------------------------------------------

    async def get_session_by_wa_id(self, wa_id: str) -> Optional[Dict[str, Any]]:
        norm_wa = normalize_wa_id(wa_id)
        if not norm_wa:
            return None

        if self._mode == "memory":
            async with self._lock:
                row = self._mem_sessions.get(norm_wa)
                return copy.deepcopy(row) if row is not None else None

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, wa_id, farmer_id, user_id, phone_e164, preferred_language,
                       verified, last_inbound_at, window_expires_at, last_outbound_at,
                       session_state, created_at, updated_at
                FROM public.wa_farmer_sessions
                WHERE wa_id = :wa_id
                LIMIT 1
                """
            )

            async def _op(session: Any) -> Optional[Dict[str, Any]]:
                res = await session.execute(stmt, {"wa_id": norm_wa})
                mapping = res.mappings().first()
                return (
                    self._normalize_session_record(_row_mapping_to_dict(mapping))
                    if mapping
                    else None
                )

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "GET",
            "wa_farmer_sessions",
            params={"select": "*", "wa_id": f"eq.{norm_wa}", "limit": "1"},
        )
        if resp.status_code >= 400:
            logger.warning("Supabase get_session_by_wa_id error: %s", resp.status_code)
            return None
        rows = resp.json()
        return self._normalize_session_record(rows[0]) if rows else None

    async def get_verified_session_by_user_id(
        self, user_id: str
    ) -> Optional[Dict[str, Any]]:
        if not user_id:
            return None
        uid_str = str(user_id)

        if self._mode == "memory":
            async with self._lock:
                matches = [
                    r
                    for r in self._mem_sessions.values()
                    if r.get("verified") is True and str(r.get("user_id") or "") == uid_str
                ]
                if not matches:
                    return None
                matches.sort(
                    key=lambda r: (
                        r.get("updated_at") or datetime.min.replace(tzinfo=timezone.utc)
                    ),
                    reverse=True,
                )
                return copy.deepcopy(matches[0])

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, wa_id, farmer_id, user_id, phone_e164, preferred_language,
                       verified, last_inbound_at, window_expires_at, last_outbound_at,
                       session_state, created_at, updated_at
                FROM public.wa_farmer_sessions
                WHERE user_id = CAST(:user_id AS uuid)
                  AND verified IS TRUE
                ORDER BY updated_at DESC
                LIMIT 1
                """
            )

            async def _op(session: Any) -> Optional[Dict[str, Any]]:
                res = await session.execute(stmt, {"user_id": _coerce_pg_uuid(uid_str)})
                mapping = res.mappings().first()
                return (
                    self._normalize_session_record(_row_mapping_to_dict(mapping))
                    if mapping
                    else None
                )

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "GET",
            "wa_farmer_sessions",
            params={
                "select": "*",
                "user_id": f"eq.{uid_str}",
                "verified": "is.true",
                "order": "updated_at.desc",
                "limit": "1",
            },
        )
        if resp.status_code >= 400:
            logger.warning(
                "Supabase get_verified_session_by_user_id error: %s", resp.status_code
            )
            return None
        rows = resp.json()
        return self._normalize_session_record(rows[0]) if rows else None

    async def get_verified_session_by_farmer_id(
        self, farmer_id: str
    ) -> Optional[Dict[str, Any]]:
        if not farmer_id:
            return None
        fid_str = str(farmer_id)

        if self._mode == "memory":
            async with self._lock:
                matches = [
                    r
                    for r in self._mem_sessions.values()
                    if r.get("verified") is True
                    and str(r.get("farmer_id") or "") == fid_str
                ]
                if not matches:
                    return None
                matches.sort(
                    key=lambda r: (
                        r.get("updated_at") or datetime.min.replace(tzinfo=timezone.utc)
                    ),
                    reverse=True,
                )
                return copy.deepcopy(matches[0])

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, wa_id, farmer_id, user_id, phone_e164, preferred_language,
                       verified, last_inbound_at, window_expires_at, last_outbound_at,
                       session_state, created_at, updated_at
                FROM public.wa_farmer_sessions
                WHERE farmer_id = CAST(:farmer_id AS uuid)
                  AND verified IS TRUE
                ORDER BY updated_at DESC
                LIMIT 1
                """
            )

            async def _op(session: Any) -> Optional[Dict[str, Any]]:
                res = await session.execute(
                    stmt, {"farmer_id": _coerce_pg_uuid(fid_str)}
                )
                mapping = res.mappings().first()
                return (
                    self._normalize_session_record(_row_mapping_to_dict(mapping))
                    if mapping
                    else None
                )

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "GET",
            "wa_farmer_sessions",
            params={
                "select": "*",
                "farmer_id": f"eq.{fid_str}",
                "verified": "is.true",
                "order": "updated_at.desc",
                "limit": "1",
            },
        )
        if resp.status_code >= 400:
            logger.warning(
                "Supabase get_verified_session_by_farmer_id error: %s",
                resp.status_code,
            )
            return None
        rows = resp.json()
        return self._normalize_session_record(rows[0]) if rows else None

    async def upsert_session(
        self,
        *,
        wa_id: str,
        farmer_id: str,
        user_id: Optional[str] = None,
        phone_e164: Optional[str] = None,
        preferred_language: str = "en",
        verified: bool = True,
        last_inbound_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        norm_wa = normalize_wa_id(wa_id)
        if not norm_wa:
            raise ValueError("wa_id must be non-empty")
        if not farmer_id:
            raise ValueError("farmer_id must be non-empty")

        norm_lang = _normalize_language(preferred_language)
        e164 = phone_e164 or f"+{norm_wa}"
        inbound_dt = _ensure_utc(last_inbound_at) if last_inbound_at is not None else None
        window_exp = (
            inbound_dt + timedelta(hours=24) if inbound_dt is not None else None
        )
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                existing = self._mem_sessions.get(norm_wa)
                row_id = existing["id"] if existing else str(uuid.uuid4())
                created_at = existing["created_at"] if existing else now
                eff_inbound = (
                    inbound_dt
                    if inbound_dt is not None
                    else (existing.get("last_inbound_at") if existing else None)
                )
                eff_window = (
                    window_exp
                    if window_exp is not None
                    else (existing.get("window_expires_at") if existing else None)
                )
                record: Dict[str, Any] = {
                    "id": row_id,
                    "wa_id": norm_wa,
                    "farmer_id": str(farmer_id),
                    "user_id": str(user_id) if user_id is not None else None,
                    "phone_e164": e164,
                    "preferred_language": norm_lang,
                    "verified": bool(verified),
                    "last_inbound_at": eff_inbound,
                    "window_expires_at": eff_window,
                    "last_outbound_at": (
                        existing.get("last_outbound_at") if existing else None
                    ),
                    "session_state": (
                        copy.deepcopy(existing.get("session_state", {}))
                        if existing
                        else {}
                    ),
                    "created_at": created_at,
                    "updated_at": now,
                }
                self._mem_sessions[norm_wa] = record
                return copy.deepcopy(record)

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.wa_farmer_sessions (
                    wa_id, farmer_id, user_id, phone_e164, preferred_language,
                    verified, last_inbound_at, window_expires_at
                ) VALUES (
                    :wa_id, CAST(:farmer_id AS uuid), CAST(:user_id AS uuid),
                    :phone_e164, :preferred_language, :verified,
                    :last_inbound_at, :window_expires_at
                )
                ON CONFLICT (wa_id) DO UPDATE SET
                    farmer_id = EXCLUDED.farmer_id,
                    user_id = EXCLUDED.user_id,
                    phone_e164 = EXCLUDED.phone_e164,
                    preferred_language = EXCLUDED.preferred_language,
                    verified = EXCLUDED.verified,
                    last_inbound_at = COALESCE(
                        EXCLUDED.last_inbound_at,
                        public.wa_farmer_sessions.last_inbound_at
                    ),
                    window_expires_at = COALESCE(
                        EXCLUDED.window_expires_at,
                        public.wa_farmer_sessions.window_expires_at
                    ),
                    updated_at = now()
                RETURNING id, wa_id, farmer_id, user_id, phone_e164, preferred_language,
                          verified, last_inbound_at, window_expires_at, last_outbound_at,
                          session_state, created_at, updated_at
                """
            )

            async def _op(session: Any) -> Dict[str, Any]:
                res = await session.execute(
                    stmt,
                    {
                        "wa_id": norm_wa,
                        "farmer_id": _coerce_pg_uuid(str(farmer_id)),
                        "user_id": _coerce_pg_uuid(str(user_id)) if user_id else None,
                        "phone_e164": e164,
                        "preferred_language": norm_lang,
                        "verified": bool(verified),
                        "last_inbound_at": inbound_dt,
                        "window_expires_at": window_exp,
                    },
                )
                mapping = res.mappings().one()
                return self._normalize_session_record(_row_mapping_to_dict(mapping))

            return await self._run_sql(_op)

        payload: Dict[str, Any] = {
            "wa_id": norm_wa,
            "farmer_id": str(farmer_id),
            "user_id": str(user_id) if user_id is not None else None,
            "phone_e164": e164,
            "preferred_language": norm_lang,
            "verified": bool(verified),
        }
        if inbound_dt is not None:
            payload["last_inbound_at"] = inbound_dt.isoformat()
            payload["window_expires_at"] = window_exp.isoformat()  # type: ignore[union-attr]

        resp = await self._supabase_request(
            "POST",
            "wa_farmer_sessions",
            params={"on_conflict": "wa_id"},
            json_body=payload,
            prefer="return=representation,resolution=merge-duplicates",
        )
        resp.raise_for_status()
        rows = resp.json()
        return self._normalize_session_record(rows[0])

    async def touch_inbound_window(
        self, wa_id: str, *, now_utc: Optional[datetime] = None
    ) -> Optional[Dict[str, Any]]:
        """Update `last_inbound_at` and `window_expires_at` ONLY if a session row exists."""
        norm_wa = normalize_wa_id(wa_id)
        if not norm_wa:
            return None

        ts = _ensure_utc(now_utc)
        expires = ts + timedelta(hours=24)

        if self._mode == "memory":
            async with self._lock:
                existing = self._mem_sessions.get(norm_wa)
                if existing is None:
                    return None
                existing["last_inbound_at"] = ts
                existing["window_expires_at"] = expires
                existing["updated_at"] = ts
                return copy.deepcopy(existing)

        if self._mode == "sql":
            stmt = text(
                """
                UPDATE public.wa_farmer_sessions
                SET last_inbound_at = :now_utc,
                    window_expires_at = :window_expires_at,
                    updated_at = :now_utc
                WHERE wa_id = :wa_id
                RETURNING id, wa_id, farmer_id, user_id, phone_e164, preferred_language,
                          verified, last_inbound_at, window_expires_at, last_outbound_at,
                          session_state, created_at, updated_at
                """
            )

            async def _op(session: Any) -> Optional[Dict[str, Any]]:
                res = await session.execute(
                    stmt,
                    {
                        "wa_id": norm_wa,
                        "now_utc": ts,
                        "window_expires_at": expires,
                    },
                )
                mapping = res.mappings().first()
                return (
                    self._normalize_session_record(_row_mapping_to_dict(mapping))
                    if mapping
                    else None
                )

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "PATCH",
            "wa_farmer_sessions",
            params={"wa_id": f"eq.{norm_wa}"},
            json_body={
                "last_inbound_at": ts.isoformat(),
                "window_expires_at": expires.isoformat(),
                "updated_at": ts.isoformat(),
            },
            prefer="return=representation",
        )
        if resp.status_code >= 400:
            logger.warning("Supabase touch_inbound_window error: %s", resp.status_code)
            return None
        rows = resp.json()
        return self._normalize_session_record(rows[0]) if rows else None

    async def resolve_farmer_id_from_wa_id(
        self, wa_id: str
    ) -> Optional[Tuple[str, Optional[str]]]:
        """Return `(farmer_id, user_id)` strictly if a verified session exists."""
        session = await self.get_session_by_wa_id(wa_id)
        if not session or session.get("verified") is not True:
            return None
        farmer_id = session.get("farmer_id")
        if not farmer_id:
            return None
        user_id = session.get("user_id")
        return (str(farmer_id), str(user_id) if user_id is not None else None)

    # ------------------------------------------------------------------
    # 2. wa_message_dedup
    # ------------------------------------------------------------------

    async def claim_wamid(
        self,
        *,
        wamid: str,
        wa_id: str,
        message_type: str,
        payload_hash: Optional[str] = None,
    ) -> bool:
        """Atomically claim `wamid`. Returns True iff newly claimed, False if duplicate."""
        clean_wamid = str(wamid or "").strip()
        if not clean_wamid:
            raise ValueError("wamid must be non-empty")

        norm_wa = normalize_wa_id(wa_id) or str(wa_id or "").strip()
        norm_type = _normalize_message_type(message_type)
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                existing = self._mem_dedup.get(clean_wamid)
                if existing is not None:
                    if existing.get("status") == "failed":
                        existing["wa_id"] = norm_wa
                        existing["message_type"] = norm_type
                        existing["status"] = "accepted"
                        existing["payload_hash"] = payload_hash
                        existing["received_at"] = now
                        existing["processed_at"] = None
                        existing["expires_at"] = now + timedelta(days=7)
                        return True
                    return False
                if len(self._mem_dedup) >= self._max_dedup_entries:
                    expired_keys = [
                        k
                        for k, v in self._mem_dedup.items()
                        if v.get("expires_at") is not None and v["expires_at"] <= now
                    ]
                    for k in expired_keys:
                        self._mem_dedup.pop(k, None)
                    while len(self._mem_dedup) >= self._max_dedup_entries:
                        self._mem_dedup.pop(next(iter(self._mem_dedup)))
                self._mem_dedup[clean_wamid] = {
                    "wamid": clean_wamid,
                    "wa_id": norm_wa,
                    "message_type": norm_type,
                    "status": "accepted",
                    "payload_hash": payload_hash,
                    "received_at": now,
                    "processed_at": None,
                    "expires_at": now + timedelta(days=7),
                }
                return True

        if self._mode == "sql":
            expires_at = now + timedelta(days=7)
            stmt = text(
                """
                INSERT INTO public.wa_message_dedup (
                    wamid, wa_id, message_type, status, payload_hash, received_at, expires_at
                ) VALUES (
                    :wamid, :wa_id, :message_type, 'accepted', :payload_hash, :received_at, :expires_at
                )
                ON CONFLICT (wamid) DO UPDATE SET
                    wa_id = EXCLUDED.wa_id,
                    message_type = EXCLUDED.message_type,
                    status = 'accepted',
                    payload_hash = EXCLUDED.payload_hash,
                    received_at = EXCLUDED.received_at,
                    processed_at = NULL,
                    expires_at = EXCLUDED.expires_at
                WHERE public.wa_message_dedup.status = 'failed'
                RETURNING wamid
                """
            )

            async def _op(session: Any) -> bool:
                res = await session.execute(
                    stmt,
                    {
                        "wamid": clean_wamid,
                        "wa_id": norm_wa,
                        "message_type": norm_type,
                        "payload_hash": payload_hash,
                        "received_at": now,
                        "expires_at": expires_at,
                    },
                )
                return res.first() is not None

            return await self._run_sql(_op)

        expires_iso = (now + timedelta(days=7)).isoformat()
        resp = await self._supabase_request(
            "POST",
            "wa_message_dedup",
            params={"on_conflict": "wamid"},
            json_body={
                "wamid": clean_wamid,
                "wa_id": norm_wa,
                "message_type": norm_type,
                "status": "accepted",
                "payload_hash": payload_hash,
                "received_at": now.isoformat(),
                "expires_at": expires_iso,
            },
            prefer="return=representation,resolution=ignore-duplicates",
        )
        resp.raise_for_status()
        rows = resp.json()
        if isinstance(rows, list) and len(rows) > 0:
            return True

        reclaim_resp = await self._supabase_request(
            "PATCH",
            "wa_message_dedup",
            params={"wamid": f"eq.{clean_wamid}", "status": "eq.failed"},
            json_body={
                "wa_id": norm_wa,
                "message_type": norm_type,
                "status": "accepted",
                "payload_hash": payload_hash,
                "received_at": now.isoformat(),
                "processed_at": None,
                "expires_at": expires_iso,
            },
            prefer="return=representation",
        )
        if reclaim_resp.status_code < 400 and reclaim_resp.content:
            reclaimed = reclaim_resp.json()
            return isinstance(reclaimed, list) and len(reclaimed) > 0
        return False

    async def update_wamid_status(
        self,
        wamid: str,
        status: str,
        *,
        now_utc: Optional[datetime] = None,
    ) -> bool:
        """Update status (and `processed_at` for terminal states) for a claimed `wamid`."""
        clean_wamid = str(wamid or "").strip()
        if not clean_wamid:
            raise ValueError("wamid must be non-empty")

        clean_status = str(status or "").strip().lower()
        if clean_status not in _ALLOWED_WAMID_STATUSES:
            raise ValueError(
                f"status must be one of {sorted(_ALLOWED_WAMID_STATUSES)}, got {status!r}"
            )

        processed_at = (
            _ensure_utc(now_utc) if clean_status in {"processed", "failed"} else None
        )

        if self._mode == "memory":
            async with self._lock:
                row = self._mem_dedup.get(clean_wamid)
                if row is None:
                    return False
                row["status"] = clean_status
                if processed_at is not None:
                    row["processed_at"] = processed_at
                return True

        if self._mode == "sql":
            stmt = text(
                """
                UPDATE public.wa_message_dedup
                SET status = :status, processed_at = :processed_at
                WHERE wamid = :wamid
                RETURNING wamid
                """
            )

            async def _op(session: Any) -> bool:
                res = await session.execute(
                    stmt,
                    {
                        "wamid": clean_wamid,
                        "status": clean_status,
                        "processed_at": processed_at,
                    },
                )
                return res.first() is not None

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "PATCH",
            "wa_message_dedup",
            params={"wamid": f"eq.{clean_wamid}"},
            json_body={
                "status": clean_status,
                "processed_at": (
                    processed_at.isoformat() if processed_at is not None else None
                ),
            },
            prefer="return=representation",
        )
        if resp.status_code >= 400:
            logger.warning("Supabase update_wamid_status error: %s", resp.status_code)
            return False
        rows = resp.json()
        return bool(rows)

    # ------------------------------------------------------------------
    # 3. wa_alert_cooldowns
    # ------------------------------------------------------------------

    async def is_in_cooldown(
        self,
        *,
        farmer_id: str,
        hive_id: str,
        alert_type: str,
        now_utc: Optional[datetime] = None,
    ) -> bool:
        ts = _ensure_utc(now_utc)
        fid_str = str(farmer_id)
        hid_str = str(hive_id)
        atype_str = str(alert_type)

        if self._mode == "memory":
            async with self._lock:
                row = self._mem_cooldowns.get((fid_str, hid_str, atype_str))
                if not row:
                    return False
                cd_until = row.get("cooldown_until")
                return bool(cd_until is not None and ts < _parse_dt(cd_until))

        if self._mode == "sql":
            stmt = text(
                """
                SELECT cooldown_until
                FROM public.wa_alert_cooldowns
                WHERE farmer_id = CAST(:farmer_id AS uuid)
                  AND hive_id = :hive_id
                  AND alert_type = :alert_type
                LIMIT 1
                """
            )

            async def _op(session: Any) -> bool:
                res = await session.execute(
                    stmt,
                    {
                        "farmer_id": _coerce_pg_uuid(fid_str),
                        "hive_id": hid_str,
                        "alert_type": atype_str,
                    },
                )
                row = res.first()
                if not row or row[0] is None:
                    return False
                return ts < _ensure_utc(row[0])

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "GET",
            "wa_alert_cooldowns",
            params={
                "select": "cooldown_until",
                "farmer_id": f"eq.{fid_str}",
                "hive_id": f"eq.{hid_str}",
                "alert_type": f"eq.{atype_str}",
                "limit": "1",
            },
        )
        if resp.status_code >= 400:
            return False
        rows = resp.json()
        if not rows:
            return False
        cd_until = _parse_dt(rows[0].get("cooldown_until"))
        return bool(cd_until is not None and ts < cd_until)

    async def record_alert_sent(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        wa_id: str,
        hive_id: str,
        alert_type: str,
        severity: str,
        cooldown_seconds: int,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        ts = _ensure_utc(now_utc)
        cd_until = ts + timedelta(seconds=max(0, int(cooldown_seconds)))
        norm_wa = normalize_wa_id(wa_id) or str(wa_id or "").strip()
        norm_sev = _normalize_severity(severity)
        fid_str = str(farmer_id)
        hid_str = str(hive_id)
        atype_str = str(alert_type)

        if self._mode == "memory":
            async with self._lock:
                key = (fid_str, hid_str, atype_str)
                existing = self._mem_cooldowns.get(key)
                row: Dict[str, Any] = {
                    "id": existing["id"] if existing else str(uuid.uuid4()),
                    "user_id": (
                        str(user_id)
                        if user_id is not None
                        else (existing.get("user_id") if existing else None)
                    ),
                    "farmer_id": fid_str,
                    "wa_id": norm_wa,
                    "hive_id": hid_str,
                    "alert_type": atype_str,
                    "severity": norm_sev,
                    "last_sent_at": ts,
                    "cooldown_until": cd_until,
                    "deferred_until": None,
                    "deferred_payload": None,
                    "created_at": existing["created_at"] if existing else ts,
                    "updated_at": ts,
                }
                self._mem_cooldowns[key] = row
                return copy.deepcopy(row)

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.wa_alert_cooldowns (
                    user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                    last_sent_at, cooldown_until, deferred_until, deferred_payload,
                    created_at, updated_at
                ) VALUES (
                    CAST(:user_id AS uuid), CAST(:farmer_id AS uuid), :wa_id,
                    :hive_id, :alert_type, :severity, :last_sent_at, :cooldown_until,
                    NULL, NULL, :now_utc, :now_utc
                )
                ON CONFLICT (farmer_id, hive_id, alert_type) DO UPDATE SET
                    user_id = COALESCE(EXCLUDED.user_id, public.wa_alert_cooldowns.user_id),
                    wa_id = EXCLUDED.wa_id,
                    severity = EXCLUDED.severity,
                    last_sent_at = EXCLUDED.last_sent_at,
                    cooldown_until = EXCLUDED.cooldown_until,
                    deferred_until = NULL,
                    deferred_payload = NULL,
                    updated_at = EXCLUDED.updated_at
                RETURNING id, user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                          last_sent_at, cooldown_until, deferred_until, deferred_payload,
                          created_at, updated_at
                """
            )

            async def _op(session: Any) -> Dict[str, Any]:
                res = await session.execute(
                    stmt,
                    {
                        "user_id": _coerce_pg_uuid(str(user_id)) if user_id else None,
                        "farmer_id": _coerce_pg_uuid(fid_str),
                        "wa_id": norm_wa,
                        "hive_id": hid_str,
                        "alert_type": atype_str,
                        "severity": norm_sev,
                        "last_sent_at": ts,
                        "cooldown_until": cd_until,
                        "now_utc": ts,
                    },
                )
                mapping = res.mappings().one()
                return self._normalize_cooldown_record(_row_mapping_to_dict(mapping))

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "POST",
            "wa_alert_cooldowns",
            params={"on_conflict": "farmer_id,hive_id,alert_type"},
            json_body={
                "user_id": str(user_id) if user_id is not None else None,
                "farmer_id": fid_str,
                "wa_id": norm_wa,
                "hive_id": hid_str,
                "alert_type": atype_str,
                "severity": norm_sev,
                "last_sent_at": ts.isoformat(),
                "cooldown_until": cd_until.isoformat(),
                "deferred_until": None,
                "deferred_payload": None,
                "updated_at": ts.isoformat(),
            },
            prefer="return=representation,resolution=merge-duplicates",
        )
        resp.raise_for_status()
        return self._normalize_cooldown_record(resp.json()[0])

    async def enqueue_deferred_alert(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        wa_id: str,
        hive_id: str,
        alert_type: str,
        severity: str,
        deferred_until: datetime,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Defer an alert for digest dispatch. Preserves earlier `deferred_until` if
        already deferred and merges `deferred_payload` (incrementing `occurrence_count`,
        retaining highest severity, and updating `latest_event`).
        """
        new_def_until = _ensure_utc(deferred_until)
        norm_wa = normalize_wa_id(wa_id) or str(wa_id or "").strip()
        norm_sev = _normalize_severity(severity)
        fid_str = str(farmer_id)
        hid_str = str(hive_id)
        atype_str = str(alert_type)
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                key = (fid_str, hid_str, atype_str)
                existing = self._mem_cooldowns.get(key)
                existing_def_until = (
                    _parse_dt(existing.get("deferred_until")) if existing else None
                )
                already_deferred = existing_def_until is not None
                target_def_until = (
                    min(existing_def_until, new_def_until)
                    if existing_def_until is not None
                    else new_def_until
                )
                merged_payload, highest_sev = _merge_deferred_payload(
                    existing_payload=(
                        existing.get("deferred_payload") if existing else None
                    ),
                    existing_severity=(existing.get("severity") if existing else None),
                    new_payload=payload,
                    new_severity=norm_sev,
                    already_deferred=already_deferred,
                )
                row: Dict[str, Any] = {
                    "id": existing["id"] if existing else str(uuid.uuid4()),
                    "user_id": (
                        str(user_id)
                        if user_id is not None
                        else (existing.get("user_id") if existing else None)
                    ),
                    "farmer_id": fid_str,
                    "wa_id": norm_wa,
                    "hive_id": hid_str,
                    "alert_type": atype_str,
                    "severity": highest_sev,
                    "last_sent_at": existing.get("last_sent_at") if existing else None,
                    "cooldown_until": (
                        existing.get("cooldown_until") if existing else None
                    ),
                    "deferred_until": target_def_until,
                    "deferred_payload": merged_payload,
                    "created_at": existing["created_at"] if existing else now,
                    "updated_at": now,
                }
                self._mem_cooldowns[key] = row
                return copy.deepcopy(row)

        if self._mode == "sql":
            pg_fid = _coerce_pg_uuid(fid_str)
            pg_uid = _coerce_pg_uuid(str(user_id)) if user_id else None

            async def _op(session: Any) -> Dict[str, Any]:
                sel = text(
                    """
                    SELECT id, user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                           last_sent_at, cooldown_until, deferred_until, deferred_payload,
                           created_at, updated_at
                    FROM public.wa_alert_cooldowns
                    WHERE farmer_id = CAST(:farmer_id AS uuid)
                      AND hive_id = :hive_id
                      AND alert_type = :alert_type
                    FOR UPDATE
                    """
                )
                res = await session.execute(
                    sel,
                    {
                        "farmer_id": pg_fid,
                        "hive_id": hid_str,
                        "alert_type": atype_str,
                    },
                )
                existing_row = res.mappings().first()
                existing_def_until = (
                    _ensure_utc(existing_row["deferred_until"])
                    if existing_row and existing_row["deferred_until"] is not None
                    else None
                )
                already_deferred = existing_def_until is not None
                target_def_until = (
                    min(existing_def_until, new_def_until)
                    if existing_def_until is not None
                    else new_def_until
                )
                merged_payload, highest_sev = _merge_deferred_payload(
                    existing_payload=(
                        existing_row["deferred_payload"] if existing_row else None
                    ),
                    existing_severity=(
                        existing_row["severity"] if existing_row else None
                    ),
                    new_payload=payload,
                    new_severity=norm_sev,
                    already_deferred=already_deferred,
                )

                upsert = text(
                    """
                    INSERT INTO public.wa_alert_cooldowns (
                        user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                        deferred_until, deferred_payload, created_at, updated_at
                    ) VALUES (
                        CAST(:user_id AS uuid), CAST(:farmer_id AS uuid), :wa_id,
                        :hive_id, :alert_type, :severity,
                        :deferred_until, CAST(:deferred_payload AS jsonb), :now_utc, :now_utc
                    )
                    ON CONFLICT (farmer_id, hive_id, alert_type) DO UPDATE SET
                        user_id = COALESCE(EXCLUDED.user_id, public.wa_alert_cooldowns.user_id),
                        wa_id = EXCLUDED.wa_id,
                        severity = EXCLUDED.severity,
                        deferred_until = EXCLUDED.deferred_until,
                        deferred_payload = EXCLUDED.deferred_payload,
                        updated_at = EXCLUDED.updated_at
                    RETURNING id, user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                              last_sent_at, cooldown_until, deferred_until, deferred_payload,
                              created_at, updated_at
                    """
                )
                ures = await session.execute(
                    upsert,
                    {
                        "user_id": pg_uid,
                        "farmer_id": pg_fid,
                        "wa_id": norm_wa,
                        "hive_id": hid_str,
                        "alert_type": atype_str,
                        "severity": highest_sev,
                        "deferred_until": target_def_until,
                        "deferred_payload": json.dumps(merged_payload),
                        "now_utc": now,
                    },
                )
                mapping = ures.mappings().one()
                return self._normalize_cooldown_record(_row_mapping_to_dict(mapping))

            return await self._run_sql(_op)

        # Supabase PostgREST mode
        get_resp = await self._supabase_request(
            "GET",
            "wa_alert_cooldowns",
            params={
                "select": "*",
                "farmer_id": f"eq.{fid_str}",
                "hive_id": f"eq.{hid_str}",
                "alert_type": f"eq.{atype_str}",
                "limit": "1",
            },
        )
        existing_sb: Optional[Dict[str, Any]] = None
        if get_resp.status_code < 400 and get_resp.json():
            existing_sb = get_resp.json()[0]

        existing_def_until = (
            _parse_dt(existing_sb.get("deferred_until")) if existing_sb else None
        )
        already_deferred = existing_def_until is not None
        target_def_until = (
            min(existing_def_until, new_def_until)
            if existing_def_until is not None
            else new_def_until
        )
        merged_payload, highest_sev = _merge_deferred_payload(
            existing_payload=(
                existing_sb.get("deferred_payload") if existing_sb else None
            ),
            existing_severity=(existing_sb.get("severity") if existing_sb else None),
            new_payload=payload,
            new_severity=norm_sev,
            already_deferred=already_deferred,
        )
        post_resp = await self._supabase_request(
            "POST",
            "wa_alert_cooldowns",
            params={"on_conflict": "farmer_id,hive_id,alert_type"},
            json_body={
                "user_id": str(user_id)
                if user_id is not None
                else (existing_sb.get("user_id") if existing_sb else None),
                "farmer_id": fid_str,
                "wa_id": norm_wa,
                "hive_id": hid_str,
                "alert_type": atype_str,
                "severity": highest_sev,
                "deferred_until": target_def_until.isoformat(),
                "deferred_payload": merged_payload,
                "updated_at": now.isoformat(),
            },
            prefer="return=representation,resolution=merge-duplicates",
        )
        post_resp.raise_for_status()
        return self._normalize_cooldown_record(post_resp.json()[0])

    async def pop_due_digest_alerts(
        self, *, now_utc: Optional[datetime] = None
    ) -> List[Dict[str, Any]]:
        """
        Atomically select and clear (`deferred_until = NULL, deferred_payload = NULL`)
        all deferred alerts whose `deferred_until <= now_utc`.
        """
        ts = _ensure_utc(now_utc)

        if self._mode == "memory":
            async with self._lock:
                due: List[Dict[str, Any]] = []
                for row in self._mem_cooldowns.values():
                    def_until = _parse_dt(row.get("deferred_until"))
                    if def_until is not None and def_until <= ts:
                        due.append(copy.deepcopy(row))
                        row["deferred_until"] = None
                        row["deferred_payload"] = None
                        row["updated_at"] = ts
                due.sort(
                    key=lambda r: (
                        _parse_dt(r.get("deferred_until"))
                        or datetime.min.replace(tzinfo=timezone.utc),
                        r.get("farmer_id", ""),
                        r.get("hive_id", ""),
                        r.get("alert_type", ""),
                    )
                )
                return due

        if self._mode == "sql":
            stmt = text(
                """
                WITH due AS (
                    SELECT id, user_id, farmer_id, wa_id, hive_id, alert_type, severity,
                           last_sent_at, cooldown_until, deferred_until, deferred_payload,
                           created_at, updated_at
                    FROM public.wa_alert_cooldowns
                    WHERE deferred_until IS NOT NULL
                      AND deferred_until <= :now_utc
                    FOR UPDATE SKIP LOCKED
                )
                UPDATE public.wa_alert_cooldowns AS t
                SET deferred_until = NULL,
                    deferred_payload = NULL,
                    updated_at = :now_utc
                FROM due
                WHERE t.id = due.id
                RETURNING due.id, due.user_id, due.farmer_id, due.wa_id, due.hive_id,
                          due.alert_type, due.severity, due.last_sent_at,
                          due.cooldown_until, due.deferred_until, due.deferred_payload,
                          due.created_at, due.updated_at
                """
            )

            async def _op(session: Any) -> List[Dict[str, Any]]:
                res = await session.execute(stmt, {"now_utc": ts})
                return [
                    self._normalize_cooldown_record(_row_mapping_to_dict(m))
                    for m in res.mappings().all()
                ]

            return await self._run_sql(_op)

        # Supabase PostgREST mode: fetch candidates then CAS-clear each row
        resp = await self._supabase_request(
            "GET",
            "wa_alert_cooldowns",
            params={
                "select": "*",
                "deferred_until": f"lte.{ts.isoformat()}",
                "order": "deferred_until.asc",
            },
        )
        if resp.status_code >= 400:
            logger.warning("Supabase pop_due_digest_alerts error: %s", resp.status_code)
            return []

        popped: List[Dict[str, Any]] = []
        for candidate in resp.json():
            def_val = candidate.get("deferred_until")
            row_id = candidate.get("id")
            if not def_val or not row_id:
                continue
            patch_resp = await self._supabase_request(
                "PATCH",
                "wa_alert_cooldowns",
                params={"id": f"eq.{row_id}", "deferred_until": f"eq.{def_val}"},
                json_body={
                    "deferred_until": None,
                    "deferred_payload": None,
                    "updated_at": ts.isoformat(),
                },
                prefer="return=representation",
            )
            if patch_resp.status_code < 400 and patch_resp.json():
                popped.append(self._normalize_cooldown_record(candidate))
        return popped

    # ------------------------------------------------------------------
    # 4. fusion_events & officer_shadow_alerts
    # ------------------------------------------------------------------

    async def save_fusion_event(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Persist a dual-track fusion event contract payload (best-effort in SQL/Supabase)."""
        record = copy.deepcopy(dict(payload or {}))
        if not record.get("persisted_at"):
            record["persisted_at"] = _ensure_utc().isoformat()

        if self._mode == "memory":
            async with self._lock:
                stored = copy.deepcopy(record)
                stored["persisted"] = True
                self._mem_fusion_events.append(stored)
                return copy.deepcopy(stored)

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.fusion_events (
                    event_id, farmer_id, hive_id, track, tier, shadow_mode,
                    payload, persisted_at
                ) VALUES (
                    :event_id, :farmer_id, :hive_id, :track, :tier, :shadow_mode,
                    CAST(:payload AS jsonb), :persisted_at
                )
                """
            )
            try:
                async def _op(session: Any) -> None:
                    await session.execute(
                        stmt,
                        {
                            "event_id": record.get("event_id"),
                            "farmer_id": record.get("farmer_id"),
                            "hive_id": record.get("hive_id"),
                            "track": record.get("track"),
                            "tier": record.get("tier"),
                            "shadow_mode": bool(record.get("shadow_mode", False)),
                            "payload": json.dumps(record, allow_nan=False),
                            "persisted_at": _parse_dt(record.get("persisted_at"))
                            or _ensure_utc(),
                        },
                    )

                await self._run_sql(_op)
                out = copy.deepcopy(record)
                out["persisted"] = True
                return out
            except Exception as exc:
                logger.warning("SQL save_fusion_event failed (best-effort): %s", exc)
                out = copy.deepcopy(record)
                out["persisted"] = False
                return out

        try:
            resp = await self._supabase_request(
                "POST",
                "fusion_events",
                json_body=record,
                prefer="return=representation",
            )
            out = copy.deepcopy(record)
            if resp.status_code >= 400:
                logger.warning("Supabase save_fusion_event error: %s", resp.status_code)
                out["persisted"] = False
            else:
                out["persisted"] = True
            return out
        except Exception as exc:
            logger.warning("Supabase save_fusion_event failed (best-effort): %s", exc)
            async with self._lock:
                stored = copy.deepcopy(record)
                stored["persisted"] = False
                self._mem_fusion_events.append(stored)
            return copy.deepcopy(stored)

    async def enqueue_officer_shadow_alert(
        self, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Enqueue a shadow-mode alert for field officer review (never crashes on missing table)."""
        record = copy.deepcopy(dict(payload or {}))
        if not record.get("queued_at"):
            record["queued_at"] = _ensure_utc().isoformat()
        if not record.get("queue_status"):
            record["queue_status"] = "pending_review"

        if self._mode == "memory":
            async with self._lock:
                stored = copy.deepcopy(record)
                stored["persisted"] = True
                self._mem_officer_shadow_alerts.append(stored)
                return copy.deepcopy(stored)

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.officer_shadow_alerts (
                    event_id, farmer_id, hive_id, track, tier, queue_status,
                    payload, queued_at
                ) VALUES (
                    :event_id, :farmer_id, :hive_id, :track, :tier, :queue_status,
                    CAST(:payload AS jsonb), :queued_at
                )
                """
            )
            try:
                async def _op(session: Any) -> None:
                    await session.execute(
                        stmt,
                        {
                            "event_id": record.get("event_id"),
                            "farmer_id": record.get("farmer_id"),
                            "hive_id": record.get("hive_id"),
                            "track": record.get("track"),
                            "tier": record.get("tier"),
                            "queue_status": record.get("queue_status"),
                            "payload": json.dumps(record, allow_nan=False),
                            "queued_at": _parse_dt(record.get("queued_at"))
                            or _ensure_utc(),
                        },
                    )

                await self._run_sql(_op)
                out = copy.deepcopy(record)
                out["persisted"] = True
                return out
            except Exception as exc:
                logger.warning(
                    "SQL enqueue_officer_shadow_alert failed (best-effort): %s", exc
                )
                out = copy.deepcopy(record)
                out["persisted"] = False
                return out

        try:
            resp = await self._supabase_request(
                "POST",
                "officer_shadow_alerts",
                json_body=record,
                prefer="return=representation",
            )
            out = copy.deepcopy(record)
            if resp.status_code >= 400:
                logger.warning(
                    "Supabase enqueue_officer_shadow_alert error: %s", resp.status_code
                )
                out["persisted"] = False
            else:
                out["persisted"] = True
            return out
        except Exception as exc:
            logger.warning(
                "Supabase enqueue_officer_shadow_alert failed (best-effort): %s", exc
            )
            async with self._lock:
                stored = copy.deepcopy(record)
                stored["persisted"] = False
                self._mem_officer_shadow_alerts.append(stored)
            return copy.deepcopy(stored)

    async def list_fusion_events(
        self,
        *,
        hive_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """List persisted fusion events with optional `hive_id` / `farmer_id` filters."""
        if self._mode == "memory":
            async with self._lock:
                results: List[Dict[str, Any]] = []
                for row in self._mem_fusion_events:
                    if hive_id is not None and str(row.get("hive_id") or "") != str(hive_id):
                        continue
                    if farmer_id is not None and str(row.get("farmer_id") or "") != str(farmer_id):
                        continue
                    results.append(copy.deepcopy(row))
                return results

        if self._mode == "sql":
            if hive_id is not None and farmer_id is not None:
                stmt = text(
                    "SELECT * FROM public.fusion_events "
                    "WHERE hive_id = :hive_id AND farmer_id = :farmer_id"
                )
                params: Dict[str, Any] = {
                    "hive_id": str(hive_id),
                    "farmer_id": str(farmer_id),
                }
            elif hive_id is not None:
                stmt = text(
                    "SELECT * FROM public.fusion_events WHERE hive_id = :hive_id"
                )
                params = {"hive_id": str(hive_id)}
            elif farmer_id is not None:
                stmt = text(
                    "SELECT * FROM public.fusion_events WHERE farmer_id = :farmer_id"
                )
                params = {"farmer_id": str(farmer_id)}
            else:
                stmt = text("SELECT * FROM public.fusion_events")
                params = {}
            try:
                async def _op(session: Any) -> List[Dict[str, Any]]:
                    res = await session.execute(stmt, params)
                    return [
                        copy.deepcopy(_row_mapping_to_dict(m))
                        for m in res.mappings().all()
                    ]

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL list_fusion_events failed (best-effort): %s", exc)
                return []

        params_sb: Dict[str, str] = {"select": "*"}
        if hive_id is not None:
            params_sb["hive_id"] = f"eq.{hive_id}"
        if farmer_id is not None:
            params_sb["farmer_id"] = f"eq.{farmer_id}"
        try:
            resp = await self._supabase_request("GET", "fusion_events", params=params_sb)
            if resp.status_code >= 400:
                logger.warning("Supabase list_fusion_events error: %s", resp.status_code)
                return []
            rows = resp.json()
            return copy.deepcopy(rows) if isinstance(rows, list) else []
        except Exception as exc:
            logger.warning("Supabase list_fusion_events failed (best-effort): %s", exc)
            return []

    async def list_officer_shadow_alerts(
        self,
        *,
        hive_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """List queued officer shadow alerts with optional `hive_id` / `farmer_id` filters."""
        if self._mode == "memory":
            async with self._lock:
                results: List[Dict[str, Any]] = []
                for row in self._mem_officer_shadow_alerts:
                    if hive_id is not None and str(row.get("hive_id") or "") != str(hive_id):
                        continue
                    if farmer_id is not None and str(row.get("farmer_id") or "") != str(farmer_id):
                        continue
                    results.append(copy.deepcopy(row))
                return results

        if self._mode == "sql":
            if hive_id is not None and farmer_id is not None:
                stmt = text(
                    "SELECT * FROM public.officer_shadow_alerts "
                    "WHERE hive_id = :hive_id AND farmer_id = :farmer_id"
                )
                params: Dict[str, Any] = {
                    "hive_id": str(hive_id),
                    "farmer_id": str(farmer_id),
                }
            elif hive_id is not None:
                stmt = text(
                    "SELECT * FROM public.officer_shadow_alerts WHERE hive_id = :hive_id"
                )
                params = {"hive_id": str(hive_id)}
            elif farmer_id is not None:
                stmt = text(
                    "SELECT * FROM public.officer_shadow_alerts WHERE farmer_id = :farmer_id"
                )
                params = {"farmer_id": str(farmer_id)}
            else:
                stmt = text("SELECT * FROM public.officer_shadow_alerts")
                params = {}
            try:
                async def _op(session: Any) -> List[Dict[str, Any]]:
                    res = await session.execute(stmt, params)
                    return [
                        copy.deepcopy(_row_mapping_to_dict(m))
                        for m in res.mappings().all()
                    ]

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning(
                    "SQL list_officer_shadow_alerts failed (best-effort): %s", exc
                )
                return []

        params_sb: Dict[str, str] = {"select": "*"}
        if hive_id is not None:
            params_sb["hive_id"] = f"eq.{hive_id}"
        if farmer_id is not None:
            params_sb["farmer_id"] = f"eq.{farmer_id}"
        try:
            resp = await self._supabase_request(
                "GET", "officer_shadow_alerts", params=params_sb
            )
            if resp.status_code >= 400:
                logger.warning(
                    "Supabase list_officer_shadow_alerts error: %s", resp.status_code
                )
                return []
            rows = resp.json()
            return copy.deepcopy(rows) if isinstance(rows, list) else []
        except Exception as exc:
            logger.warning(
                "Supabase list_officer_shadow_alerts failed (best-effort): %s", exc
            )
            return []

    # ------------------------------------------------------------------
    # 5. extension_officer_assignments & swarm_ground_truth_events
    # ------------------------------------------------------------------

    @staticmethod
    def _normalize_officer_row(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for id_key in ("id", "officer_user_id"):
            if out.get(id_key) is not None:
                out[id_key] = str(out[id_key])
        if out.get("created_at") is not None:
            out["created_at"] = _parse_dt(out["created_at"])
        out["active"] = bool(out.get("active", True))
        return out

    @staticmethod
    def _normalize_gt_event_row(row: Dict[str, Any]) -> Dict[str, Any]:
        out = copy.deepcopy(row)
        for id_key in ("id", "farmer_id", "hive_uuid", "officer_assignment_id"):
            if out.get(id_key) is not None:
                out[id_key] = str(out[id_key])
        for dt_key in ("forwarded_to_farmer_at", "resolved_at", "created_at"):
            if out.get(dt_key) is not None:
                out[dt_key] = _parse_dt(out[dt_key])
        if isinstance(out.get("evidence_json"), str):
            try:
                out["evidence_json"] = json.loads(out["evidence_json"])
            except ValueError:
                out["evidence_json"] = {}
        return out

    async def upsert_extension_officer_assignment(
        self,
        *,
        full_name: str,
        county: str,
        whatsapp_e164: str,
        officer_user_id: Optional[str] = None,
        active: bool = True,
        assignment_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Register or update a county extension officer assignment."""
        clean_name = str(full_name or "").strip()
        clean_county = str(county or "").strip()
        norm_wa = normalize_wa_id(whatsapp_e164)
        if not clean_name or not clean_county or not norm_wa:
            raise ValueError("full_name, county, and valid whatsapp_e164 are required")
        e164 = f"+{norm_wa}"
        row_id = str(assignment_id or uuid.uuid4())
        now = _ensure_utc()

        if self._mode == "memory":
            async with self._lock:
                existing = self._mem_officer_assignments.get(row_id)
                record = {
                    "id": row_id,
                    "officer_user_id": str(officer_user_id) if officer_user_id else None,
                    "full_name": clean_name,
                    "county": clean_county,
                    "whatsapp_e164": e164,
                    "active": bool(active),
                    "created_at": existing["created_at"] if existing else now,
                }
                self._mem_officer_assignments[row_id] = record
                return copy.deepcopy(record)

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.extension_officer_assignments (
                    id, officer_user_id, full_name, county, whatsapp_e164, active, created_at
                ) VALUES (
                    CAST(:id AS uuid), CAST(:officer_user_id AS uuid), :full_name,
                    :county, :whatsapp_e164, :active, :created_at
                )
                ON CONFLICT (id) DO UPDATE SET
                    officer_user_id = EXCLUDED.officer_user_id,
                    full_name = EXCLUDED.full_name,
                    county = EXCLUDED.county,
                    whatsapp_e164 = EXCLUDED.whatsapp_e164,
                    active = EXCLUDED.active
                RETURNING id, officer_user_id, full_name, county, whatsapp_e164, active, created_at
                """
            )

            async def _op(session: Any) -> Dict[str, Any]:
                res = await session.execute(
                    stmt,
                    {
                        "id": _coerce_pg_uuid(row_id),
                        "officer_user_id": _coerce_pg_uuid(officer_user_id) if officer_user_id else None,
                        "full_name": clean_name,
                        "county": clean_county,
                        "whatsapp_e164": e164,
                        "active": bool(active),
                        "created_at": now,
                    },
                )
                return self._normalize_officer_row(_row_mapping_to_dict(res.mappings().one()))

            return await self._run_sql(_op)

        resp = await self._supabase_request(
            "POST",
            "extension_officer_assignments",
            params={"on_conflict": "id"},
            json_body={
                "id": row_id,
                "officer_user_id": str(officer_user_id) if officer_user_id else None,
                "full_name": clean_name,
                "county": clean_county,
                "whatsapp_e164": e164,
                "active": bool(active),
            },
            prefer="return=representation,resolution=merge-duplicates",
        )
        resp.raise_for_status()
        return self._normalize_officer_row(resp.json()[0])

    async def get_active_extension_officer_for_county(
        self, county: Optional[str]
    ) -> Optional[Dict[str, Any]]:
        """Look up the active extension officer assigned to `county` (case-insensitive)."""
        clean_county = str(county or "").strip()
        if not clean_county:
            return None

        if self._mode == "memory":
            async with self._lock:
                matches = [
                    r
                    for r in self._mem_officer_assignments.values()
                    if r.get("active") is True
                    and str(r.get("county") or "").strip().lower() == clean_county.lower()
                ]
                if not matches:
                    return None
                matches.sort(
                    key=lambda r: _parse_dt(r.get("created_at"))
                    or datetime.min.replace(tzinfo=timezone.utc),
                    reverse=True,
                )
                return copy.deepcopy(matches[0])

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, officer_user_id, full_name, county, whatsapp_e164, active, created_at
                FROM public.extension_officer_assignments
                WHERE lower(county) = lower(:county)
                  AND active IS TRUE
                ORDER BY created_at DESC
                LIMIT 1
                """
            )
            try:
                async def _op(session: Any) -> Optional[Dict[str, Any]]:
                    res = await session.execute(stmt, {"county": clean_county})
                    mapping = res.mappings().first()
                    return (
                        self._normalize_officer_row(_row_mapping_to_dict(mapping))
                        if mapping
                        else None
                    )

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL get_active_extension_officer_for_county failed: %s", exc)
                return None

        try:
            resp = await self._supabase_request(
                "GET",
                "extension_officer_assignments",
                params={
                    "select": "*",
                    "county": f"ilike.{clean_county}",
                    "active": "is.true",
                    "order": "created_at.desc",
                    "limit": "1",
                },
            )
            if resp.status_code >= 400:
                return None
            rows = resp.json()
            return self._normalize_officer_row(rows[0]) if rows else None
        except Exception as exc:
            logger.warning("Supabase get_active_extension_officer_for_county failed: %s", exc)
            return None

    async def get_active_extension_officer_by_wa_id(
        self, wa_id: str
    ) -> Optional[Dict[str, Any]]:
        """Fail-closed officer verification by normalized WhatsApp number."""
        norm_wa = normalize_wa_id(wa_id)
        if not norm_wa:
            return None
        e164 = f"+{norm_wa}"

        if self._mode == "memory":
            async with self._lock:
                for row in self._mem_officer_assignments.values():
                    if row.get("active") is not True:
                        continue
                    row_wa = normalize_wa_id(str(row.get("whatsapp_e164") or ""))
                    if row_wa == norm_wa:
                        return copy.deepcopy(row)
                return None

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, officer_user_id, full_name, county, whatsapp_e164, active, created_at
                FROM public.extension_officer_assignments
                WHERE active IS TRUE
                  AND (whatsapp_e164 = :e164 OR whatsapp_e164 = :wa_id)
                ORDER BY created_at DESC
                LIMIT 1
                """
            )
            try:
                async def _op(session: Any) -> Optional[Dict[str, Any]]:
                    res = await session.execute(stmt, {"e164": e164, "wa_id": norm_wa})
                    mapping = res.mappings().first()
                    return (
                        self._normalize_officer_row(_row_mapping_to_dict(mapping))
                        if mapping
                        else None
                    )

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL get_active_extension_officer_by_wa_id failed: %s", exc)
                return None

        try:
            resp = await self._supabase_request(
                "GET",
                "extension_officer_assignments",
                params={
                    "select": "*",
                    "whatsapp_e164": f"eq.{e164}",
                    "active": "is.true",
                    "order": "created_at.desc",
                    "limit": "1",
                },
            )
            if resp.status_code >= 400:
                return None
            rows = resp.json()
            return self._normalize_officer_row(rows[0]) if rows else None
        except Exception as exc:
            logger.warning("Supabase get_active_extension_officer_by_wa_id failed: %s", exc)
            return None

    async def resolve_farmer_county(
        self,
        *,
        farmer_id: str,
        hive_id: Optional[str] = None,
    ) -> Optional[str]:
        """Best-effort county lookup from verified session state, apiaries, or profiles."""
        if self._mode == "memory":
            async with self._lock:
                for sess in self._mem_sessions.values():
                    if str(sess.get("farmer_id") or "") == str(farmer_id):
                        state = sess.get("session_state") or {}
                        if isinstance(state, dict) and state.get("county"):
                            return str(state["county"]).strip()
            return None

        if self._mode == "sql":
            return None

        try:
            if hive_id:
                h_resp = await self._supabase_request(
                    "GET",
                    "hives",
                    params={"select": "county,apiary_id", "id": f"eq.{hive_id}", "limit": "1"},
                )
                if h_resp.status_code < 400 and h_resp.json():
                    h_row = h_resp.json()[0]
                    if h_row.get("county"):
                        return str(h_row["county"]).strip()
            p_resp = await self._supabase_request(
                "GET",
                "profiles",
                params={"select": "county", "id": f"eq.{farmer_id}", "limit": "1"},
            )
            if p_resp.status_code < 400 and p_resp.json():
                p_row = p_resp.json()[0]
                if p_row.get("county"):
                    return str(p_row["county"]).strip()
        except Exception as exc:
            logger.warning("resolve_farmer_county failed (best-effort): %s", exc)
        return None

    async def create_swarm_ground_truth_event(
        self,
        *,
        farmer_id: str,
        hive_id: str,
        event_type: str,
        p_swarm_reproductive: float,
        p_abscond_stress: float,
        p_nominal: float,
        fused_prob: float,
        shadow_mode: bool = True,
        hive_uuid: Optional[str] = None,
        apiary_id: Optional[str] = None,
        officer_assignment_id: Optional[str] = None,
        evidence_json: Optional[Dict[str, Any]] = None,
        ground_truth_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Insert a `swarm_ground_truth_events` row (`pending_officer_review`)."""
        norm_type = str(event_type or "").strip().upper()
        if norm_type not in _ALLOWED_SWARM_EVENT_TYPES:
            raise ValueError(
                f"event_type must be one of {sorted(_ALLOWED_SWARM_EVENT_TYPES)}, got {event_type!r}"
            )
        row_id = str(ground_truth_id or uuid.uuid4())
        now = _ensure_utc()
        evidence_copy = copy.deepcopy(dict(evidence_json or {}))
        record: Dict[str, Any] = {
            "id": row_id,
            "farmer_id": str(farmer_id),
            "hive_uuid": str(hive_uuid) if hive_uuid else None,
            "hive_id": str(hive_id),
            "apiary_id": str(apiary_id) if apiary_id else None,
            "event_type": norm_type,
            "p_swarm_reproductive": float(p_swarm_reproductive),
            "p_abscond_stress": float(p_abscond_stress),
            "p_nominal": float(p_nominal),
            "fused_prob": float(fused_prob),
            "shadow_mode": bool(shadow_mode),
            "status": "pending_officer_review",
            "officer_assignment_id": (
                str(officer_assignment_id) if officer_assignment_id else None
            ),
            "officer_notes": None,
            "evidence_json": evidence_copy,
            "forwarded_to_farmer_at": None,
            "resolved_at": None,
            "created_at": now,
        }

        if self._mode == "memory":
            async with self._lock:
                self._mem_swarm_ground_truth_events[row_id] = copy.deepcopy(record)
                out = copy.deepcopy(record)
                out["persisted"] = True
                return out

        if self._mode == "sql":
            stmt = text(
                """
                INSERT INTO public.swarm_ground_truth_events (
                    id, farmer_id, hive_uuid, hive_id, apiary_id, event_type,
                    p_swarm_reproductive, p_abscond_stress, p_nominal, fused_prob,
                    shadow_mode, status, officer_assignment_id, evidence_json, created_at
                ) VALUES (
                    CAST(:id AS uuid), CAST(:farmer_id AS uuid), CAST(:hive_uuid AS uuid),
                    :hive_id, :apiary_id, :event_type,
                    :p_swarm_reproductive, :p_abscond_stress, :p_nominal, :fused_prob,
                    :shadow_mode, 'pending_officer_review',
                    CAST(:officer_assignment_id AS uuid), CAST(:evidence_json AS jsonb), :created_at
                )
                RETURNING id, farmer_id, hive_uuid, hive_id, apiary_id, event_type,
                          p_swarm_reproductive, p_abscond_stress, p_nominal, fused_prob,
                          shadow_mode, status, officer_assignment_id, officer_notes,
                          evidence_json, forwarded_to_farmer_at, resolved_at, created_at
                """
            )
            try:
                async def _op(session: Any) -> Dict[str, Any]:
                    res = await session.execute(
                        stmt,
                        {
                            "id": _coerce_pg_uuid(row_id),
                            "farmer_id": _coerce_pg_uuid(str(farmer_id)),
                            "hive_uuid": _coerce_pg_uuid(hive_uuid) if hive_uuid else None,
                            "hive_id": str(hive_id),
                            "apiary_id": str(apiary_id) if apiary_id else None,
                            "event_type": norm_type,
                            "p_swarm_reproductive": float(p_swarm_reproductive),
                            "p_abscond_stress": float(p_abscond_stress),
                            "p_nominal": float(p_nominal),
                            "fused_prob": float(fused_prob),
                            "shadow_mode": bool(shadow_mode),
                            "officer_assignment_id": (
                                _coerce_pg_uuid(officer_assignment_id)
                                if officer_assignment_id
                                else None
                            ),
                            "evidence_json": json.dumps(evidence_copy),
                            "created_at": now,
                        },
                    )
                    out = self._normalize_gt_event_row(_row_mapping_to_dict(res.mappings().one()))
                    out["persisted"] = True
                    return out

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL create_swarm_ground_truth_event failed (best-effort): %s", exc)
                async with self._lock:
                    self._mem_swarm_ground_truth_events[row_id] = copy.deepcopy(record)
                out = copy.deepcopy(record)
                out["persisted"] = False
                return out

        sb_payload = {
            "id": row_id,
            "farmer_id": str(farmer_id),
            "hive_uuid": str(hive_uuid) if hive_uuid else None,
            "hive_id": str(hive_id),
            "apiary_id": str(apiary_id) if apiary_id else None,
            "event_type": norm_type,
            "p_swarm_reproductive": float(p_swarm_reproductive),
            "p_abscond_stress": float(p_abscond_stress),
            "p_nominal": float(p_nominal),
            "fused_prob": float(fused_prob),
            "shadow_mode": bool(shadow_mode),
            "status": "pending_officer_review",
            "officer_assignment_id": (
                str(officer_assignment_id) if officer_assignment_id else None
            ),
            "evidence_json": evidence_copy,
        }
        try:
            resp = await self._supabase_request(
                "POST",
                "swarm_ground_truth_events",
                json_body=sb_payload,
                prefer="return=representation",
            )
            if resp.status_code >= 400:
                logger.warning("Supabase create_swarm_ground_truth_event error: %s", resp.status_code)
                async with self._lock:
                    self._mem_swarm_ground_truth_events[row_id] = copy.deepcopy(record)
                out = copy.deepcopy(record)
                out["persisted"] = False
                return out
            out = self._normalize_gt_event_row(resp.json()[0])
            out["persisted"] = True
            return out
        except Exception as exc:
            logger.warning("Supabase create_swarm_ground_truth_event failed: %s", exc)
            async with self._lock:
                self._mem_swarm_ground_truth_events[row_id] = copy.deepcopy(record)
            out = copy.deepcopy(record)
            out["persisted"] = False
            return out

    async def get_swarm_ground_truth_event(self, event_ref: str) -> Optional[Dict[str, Any]]:
        """Retrieve a `swarm_ground_truth_events` row by `id` or `evidence_json.fusion_event_id`."""
        clean_ref = str(event_ref or "").strip()
        if not clean_ref:
            return None

        if self._mode == "memory":
            async with self._lock:
                direct = self._mem_swarm_ground_truth_events.get(clean_ref)
                if direct is not None:
                    return copy.deepcopy(direct)
                for row in self._mem_swarm_ground_truth_events.values():
                    ev = row.get("evidence_json") or {}
                    if isinstance(ev, dict) and str(ev.get("fusion_event_id") or "") == clean_ref:
                        return copy.deepcopy(row)
                return None

        if self._mode == "sql":
            stmt = text(
                """
                SELECT id, farmer_id, hive_uuid, hive_id, apiary_id, event_type,
                       p_swarm_reproductive, p_abscond_stress, p_nominal, fused_prob,
                       shadow_mode, status, officer_assignment_id, officer_notes,
                       evidence_json, forwarded_to_farmer_at, resolved_at, created_at
                FROM public.swarm_ground_truth_events
                WHERE id::text = :ref
                   OR evidence_json->>'fusion_event_id' = :ref
                LIMIT 1
                """
            )
            try:
                async def _op(session: Any) -> Optional[Dict[str, Any]]:
                    res = await session.execute(stmt, {"ref": clean_ref})
                    mapping = res.mappings().first()
                    return (
                        self._normalize_gt_event_row(_row_mapping_to_dict(mapping))
                        if mapping
                        else None
                    )

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL get_swarm_ground_truth_event failed: %s", exc)
                async with self._lock:
                    direct = self._mem_swarm_ground_truth_events.get(clean_ref)
                    return copy.deepcopy(direct) if direct is not None else None

        try:
            resp = await self._supabase_request(
                "GET",
                "swarm_ground_truth_events",
                params={"select": "*", "id": f"eq.{clean_ref}", "limit": "1"},
            )
            if resp.status_code < 400 and resp.json():
                return self._normalize_gt_event_row(resp.json()[0])
            resp_alt = await self._supabase_request(
                "GET",
                "swarm_ground_truth_events",
                params={
                    "select": "*",
                    "evidence_json->>fusion_event_id": f"eq.{clean_ref}",
                    "limit": "1",
                },
            )
            if resp_alt.status_code < 400 and resp_alt.json():
                return self._normalize_gt_event_row(resp_alt.json()[0])
        except Exception as exc:
            logger.warning("Supabase get_swarm_ground_truth_event failed: %s", exc)
        async with self._lock:
            direct = self._mem_swarm_ground_truth_events.get(clean_ref)
            return copy.deepcopy(direct) if direct is not None else None

    async def resolve_swarm_ground_truth_event(
        self,
        *,
        event_ref: str,
        status: str,
        officer_assignment_id: Optional[str] = None,
        officer_notes: Optional[str] = None,
        forwarded_to_farmer_at: Optional[datetime] = None,
        resolved_at: Optional[datetime] = None,
    ) -> Optional[Dict[str, Any]]:
        """Update status and resolution timestamps on a `swarm_ground_truth_events` row."""
        clean_ref = str(event_ref or "").strip()
        clean_status = str(status or "").strip().lower()
        if clean_status not in _ALLOWED_SWARM_GT_STATUSES:
            raise ValueError(
                f"status must be one of {sorted(_ALLOWED_SWARM_GT_STATUSES)}, got {status!r}"
            )
        ts_resolved = _ensure_utc(resolved_at)
        ts_forwarded = (
            _ensure_utc(forwarded_to_farmer_at)
            if forwarded_to_farmer_at is not None
            else (ts_resolved if clean_status == "approved_forwarded" else None)
        )

        if self._mode == "memory":
            async with self._lock:
                target = self._mem_swarm_ground_truth_events.get(clean_ref)
                if target is None:
                    for row in self._mem_swarm_ground_truth_events.values():
                        ev = row.get("evidence_json") or {}
                        if isinstance(ev, dict) and str(ev.get("fusion_event_id") or "") == clean_ref:
                            target = row
                            break
                if target is None:
                    return None
                target["status"] = clean_status
                if officer_assignment_id is not None:
                    target["officer_assignment_id"] = str(officer_assignment_id)
                if officer_notes is not None:
                    target["officer_notes"] = officer_notes
                if ts_forwarded is not None:
                    target["forwarded_to_farmer_at"] = ts_forwarded
                target["resolved_at"] = ts_resolved

                fusion_eid = (target.get("evidence_json") or {}).get("fusion_event_id")
                for alert in self._mem_officer_shadow_alerts:
                    if str(alert.get("event_id") or "") in {clean_ref, str(fusion_eid or "")}:
                        alert["queue_status"] = clean_status
                return copy.deepcopy(target)

        if self._mode == "sql":
            stmt = text(
                """
                UPDATE public.swarm_ground_truth_events
                SET status = :status,
                    officer_assignment_id = COALESCE(
                        CAST(:officer_assignment_id AS uuid),
                        officer_assignment_id
                    ),
                    officer_notes = COALESCE(:officer_notes, officer_notes),
                    forwarded_to_farmer_at = COALESCE(:forwarded_to_farmer_at, forwarded_to_farmer_at),
                    resolved_at = :resolved_at
                WHERE id::text = :ref
                   OR evidence_json->>'fusion_event_id' = :ref
                RETURNING id, farmer_id, hive_uuid, hive_id, apiary_id, event_type,
                          p_swarm_reproductive, p_abscond_stress, p_nominal, fused_prob,
                          shadow_mode, status, officer_assignment_id, officer_notes,
                          evidence_json, forwarded_to_farmer_at, resolved_at, created_at
                """
            )
            try:
                async def _op(session: Any) -> Optional[Dict[str, Any]]:
                    res = await session.execute(
                        stmt,
                        {
                            "ref": clean_ref,
                            "status": clean_status,
                            "officer_assignment_id": (
                                _coerce_pg_uuid(officer_assignment_id)
                                if officer_assignment_id
                                else None
                            ),
                            "officer_notes": officer_notes,
                            "forwarded_to_farmer_at": ts_forwarded,
                            "resolved_at": ts_resolved,
                        },
                    )
                    mapping = res.mappings().first()
                    return (
                        self._normalize_gt_event_row(_row_mapping_to_dict(mapping))
                        if mapping
                        else None
                    )

                return await self._run_sql(_op)
            except Exception as exc:
                logger.warning("SQL resolve_swarm_ground_truth_event failed: %s", exc)
                return None

        existing = await self.get_swarm_ground_truth_event(clean_ref)
        if existing is None:
            return None
        patch_body: Dict[str, Any] = {
            "status": clean_status,
            "resolved_at": ts_resolved.isoformat(),
        }
        if officer_assignment_id is not None:
            patch_body["officer_assignment_id"] = str(officer_assignment_id)
        if officer_notes is not None:
            patch_body["officer_notes"] = officer_notes
        if ts_forwarded is not None:
            patch_body["forwarded_to_farmer_at"] = ts_forwarded.isoformat()
        try:
            resp = await self._supabase_request(
                "PATCH",
                "swarm_ground_truth_events",
                params={"id": f"eq.{existing['id']}"},
                json_body=patch_body,
                prefer="return=representation",
            )
            if resp.status_code >= 400 or not resp.json():
                return None
            return self._normalize_gt_event_row(resp.json()[0])
        except Exception as exc:
            logger.warning("Supabase resolve_swarm_ground_truth_event failed: %s", exc)
            return None
