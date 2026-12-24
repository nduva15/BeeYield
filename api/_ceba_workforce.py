"""
Dream-Style CEBA Field Ops Workforce Engine & API (Vercel + Supabase Native).

Self-contained inside `api/` (zero imports from `/backend`).
Implements the MCP 2026-07-28 Tasks lifecycle (`working` <-> `input_required` ->
`completed` | `failed` | `cancelled`) backed by `public.workforce_tasks` with a
thread-safe in-memory fallback when Supabase credentials are unavailable.

Production invariants enforced:
1. Atomic Claim Lock: only one coordinator can claim an active brief (`409` on race).
2. Hard KES Spend-Cap Enforcement: rejects `total_kes > effective_cap` unless the
   farmer explicitly approved a spend override via WhatsApp (`input_responses_json`).
3. Strict PII Isolation: `_project_safe_task()` strips `owner_farmer_id`, `wa_id`,
   and farmer phone/email keys so coordinators only ever see the privacy-scoped brief.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import os
import re
import secrets
import threading
from typing import Any, Dict, List, Literal, Optional, Tuple
from urllib.parse import quote

from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.responses import JSONResponse
import httpx
from pydantic import BaseModel, Field

try:
    from api._admin_beeyield import (
        _admin_cors,
        _auth_project_candidates,
        _beeyield_service_key,
        _beeyield_url,
        _is_admin_user_payload,
        _is_email_verified,
        _require_admin_user,
    )
    from api._security_guards import strict_cors_headers
except ImportError:
    from _admin_beeyield import (  # type: ignore
        _admin_cors,
        _auth_project_candidates,
        _beeyield_service_key,
        _beeyield_url,
        _is_admin_user_payload,
        _is_email_verified,
        _require_admin_user,
    )
    from _security_guards import strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_workforce")

VALID_TASK_TYPES = frozenset({"phone_call", "field_visit", "supplier_quote", "spray_verify"})
VALID_TASK_STATUSES = frozenset({"working", "input_required", "completed", "failed", "cancelled"})
TERMINAL_TASK_STATUSES = frozenset({"completed", "failed", "cancelled"})

_PII_BRIEF_BLOCKLIST_KEYS = frozenset(
    {
        "owner_farmer_id",
        "farmer_id",
        "wa_id",
        "farmer_phone",
        "farmer_email",
        "farmer_whatsapp",
        "raw_chat_history",
        "revenue_kes",
    }
)

_LOCK = threading.RLock()
_MEM_TASKS: Dict[str, Dict[str, Any]] = {}
_MEM_OFFICERS: Dict[str, Dict[str, Any]] = {}
_MEM_ACTIVE_QUESTIONS: Dict[str, Dict[str, Any]] = {}
_MAX_MEM_TASKS = 500


# ---------------------------------------------------------------------------
# Pydantic Request Schemas
# ---------------------------------------------------------------------------


class CreateWorkforceTaskRequest(BaseModel):
    task_type: Literal["phone_call", "field_visit", "supplier_quote", "spray_verify"]
    objective: str = Field(..., min_length=5, max_length=400)
    target_contact_name: str = Field(..., min_length=2, max_length=160)
    target_phone_or_location: str = Field(..., min_length=2, max_length=200)
    hive_id: Optional[str] = Field(default=None, max_length=80)
    facts_known: List[str] = Field(default_factory=list, max_length=12)
    must_not_agree_to: List[str] = Field(default_factory=list, max_length=12)
    spend_limit_kes: int = Field(default=0, ge=0, le=500000)
    ttl_hours: int = Field(default=24, ge=1, le=168)


class AskFarmerRequest(BaseModel):
    question_en: str = Field(..., min_length=5, max_length=300)
    question_sw: Optional[str] = Field(default=None, max_length=300)
    quick_options: List[str] = Field(default_factory=list, max_length=3)
    requested_spend_override_kes: Optional[int] = Field(default=None, ge=0, le=500000)


class CompleteTaskRequest(BaseModel):
    outcome_summary: str = Field(..., min_length=5, max_length=600)
    supplier_or_contact: Optional[str] = Field(default=None, max_length=160)
    items_confirmed: List[Dict[str, Any]] = Field(default_factory=list)
    total_kes: int = Field(default=0, ge=0, le=500000)
    scheduled_eta_iso: Optional[str] = Field(default=None, max_length=64)
    recommended_followup_days: Optional[int] = Field(default=None, ge=1, le=90)
    evidence_urls: List[str] = Field(default_factory=list, max_length=6)


class FailTaskRequest(BaseModel):
    reason_code: Literal["no_answer", "out_of_stock", "over_budget", "weather_blocked", "other"]
    notes: str = Field(..., min_length=3, max_length=400)


class RegisterOfficerRequest(BaseModel):
    officer_id: Optional[str] = Field(default=None, max_length=80)
    user_id: Optional[str] = Field(default=None, max_length=120)
    wa_id: Optional[str] = Field(default=None, max_length=32)
    display_name: str = Field(..., min_length=2, max_length=120)
    region: str = Field(default="Kibwezi / Makueni", max_length=120)
    active: bool = Field(default=True)


# ---------------------------------------------------------------------------
# Helpers & Security Projection
# ---------------------------------------------------------------------------


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_now_iso() -> str:
    return _utc_now().isoformat().replace("+00:00", "Z")


def _parse_iso(ts: Any) -> Optional[datetime]:
    raw = str(ts or "").strip()
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _normalize_digits(raw: Optional[str]) -> str:
    return re.sub(r"\D+", "", str(raw or ""))


def _sb_creds() -> Tuple[str, str]:
    return _beeyield_url(), _beeyield_service_key()


def _sb_headers(service_key: str, prefer: str = "") -> Dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def reset_workforce_state() -> None:
    """Clear in-memory fallback stores (used in unit tests)."""
    with _LOCK:
        _MEM_TASKS.clear()
        _MEM_OFFICERS.clear()
        _MEM_ACTIVE_QUESTIONS.clear()


def sanitize_brief_json(brief: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure brief_json contains ONLY privacy-scoped operational context (zero farmer PII)."""
    raw = dict(brief or {})
    cleaned: Dict[str, Any] = {}
    for k, v in raw.items():
        if str(k).strip().lower() in _PII_BRIEF_BLOCKLIST_KEYS:
            continue
        cleaned[k] = v

    objective = str(cleaned.get("objective") or "").strip()[:400]
    contact_name = str(cleaned.get("target_contact_name") or "Field Contact").strip()[:160]
    contact_loc = str(cleaned.get("target_phone_or_location") or "Assigned Region").strip()[:200]
    facts = [str(x).strip()[:220] for x in (cleaned.get("facts_known") or []) if str(x).strip()][:12]
    must_not = [str(x).strip()[:220] for x in (cleaned.get("must_not_agree_to") or []) if str(x).strip()][:12]

    out: Dict[str, Any] = {
        "objective": objective,
        "target_contact_name": contact_name,
        "target_phone_or_location": contact_loc,
        "hive_id": str(cleaned["hive_id"]).strip()[:80] if cleaned.get("hive_id") else None,
        "facts_known": facts,
        "must_not_agree_to": must_not or ["Do not exceed the farmer-approved KES spend cap."],
    }
    return out


def project_safe_task(row: Dict[str, Any]) -> Dict[str, Any]:
    """Strict PII isolation: strip owner_farmer_id / wa_id so coordinators only see the scoped brief."""
    return {
        "task_id": row["task_id"],
        "task_type": row["task_type"],
        "status": row["status"],
        "brief": sanitize_brief_json(row.get("brief_json") or {}),
        "spend_limit_kes": int(row.get("spend_limit_kes") or 0),
        "assigned_officer_id": row.get("assigned_officer_id"),
        "input_requests": list(row.get("input_requests_json") or []),
        "input_responses": dict(row.get("input_responses_json") or {}),
        "result": row.get("result_json"),
        "cancel_reason": row.get("cancel_reason"),
        "expires_at_utc": row["expires_at_utc"],
        "created_at": row.get("created_at"),
        "updated_at": row["updated_at"],
    }


def _is_expired(row: Dict[str, Any]) -> bool:
    exp = _parse_iso(row.get("expires_at_utc"))
    return bool(exp and exp <= _utc_now())


def _effective_spend_cap(row: Dict[str, Any]) -> int:
    base_cap = int(row.get("spend_limit_kes") or 0)
    responses = row.get("input_responses_json") or {}
    override = responses.get("approved_spend_override_kes")
    if override is not None:
        try:
            return max(base_cap, int(override))
        except (TypeError, ValueError):
            pass
    return base_cap


# ---------------------------------------------------------------------------
# Field Officer Registry & Auth
# ---------------------------------------------------------------------------


def _env_officer_wa_ids() -> Dict[str, Dict[str, Any]]:
    raw = (os.environ.get("BEEYIELD_OPS_OFFICER_PHONES") or "").strip()
    out: Dict[str, Dict[str, Any]] = {}
    if not raw:
        return out
    for idx, entry in enumerate(raw.split(","), start=1):
        digits = _normalize_digits(entry)
        if digits:
            out[digits] = {
                "officer_id": f"ops_env_{idx}",
                "wa_id": digits,
                "display_name": f"BeeYield Officer {idx}",
                "region": "Kibwezi / Makueni",
                "active": True,
            }
    return out


async def register_field_officer(
    *,
    display_name: str,
    officer_id: Optional[str] = None,
    user_id: Optional[str] = None,
    wa_id: Optional[str] = None,
    region: str = "Kibwezi / Makueni",
    active: bool = True,
) -> Dict[str, Any]:
    oid = (officer_id or f"off_{secrets.token_hex(6)}").strip()
    digits = _normalize_digits(wa_id) if wa_id else None
    now_iso = _utc_now_iso()
    record = {
        "officer_id": oid,
        "user_id": (user_id or "").strip() or None,
        "wa_id": digits,
        "display_name": display_name.strip()[:120],
        "region": region.strip()[:120],
        "active": bool(active),
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_field_officers?on_conflict=officer_id",
                    headers=_sb_headers(sb_key, "resolution=merge-duplicates,return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase register_field_officer failed: %s", exc)

    with _LOCK:
        _MEM_OFFICERS[oid] = dict(record)
    return dict(record)


async def list_active_field_officers() -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    officers: Dict[str, Dict[str, Any]] = {}
    for item in _env_officer_wa_ids().values():
        officers[item["officer_id"]] = item

    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_field_officers?active=eq.true&select=*",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list):
                        for r in rows:
                            officers[str(r["officer_id"])] = r
        except Exception as exc:
            logger.warning("Supabase list_active_field_officers failed: %s", exc)

    with _LOCK:
        for oid, r in _MEM_OFFICERS.items():
            if r.get("active", True):
                officers[oid] = dict(r)
            else:
                officers.pop(oid, None)

    return list(officers.values())


async def resolve_field_officer_by_phone(phone_e164: str) -> Optional[Dict[str, Any]]:
    digits = _normalize_digits(phone_e164)
    if not digits:
        return None
    for officer in await list_active_field_officers():
        if _normalize_digits(officer.get("wa_id")) == digits and officer.get("active", True):
            return officer
    return None


async def resolve_field_officer_by_user_id(user_id: str) -> Optional[Dict[str, Any]]:
    uid = str(user_id or "").strip()
    if not uid:
        return None
    for officer in await list_active_field_officers():
        if str(officer.get("user_id") or "").strip() == uid and officer.get("active", True):
            return officer
    return None


async def require_field_officer(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """Authorize sole-admin JWT, JWT with `beeyield_field_officer` role, or allowlisted `ceba_field_officers` user."""
    cors = _admin_cors(request)

    # Support middleware/test-injected auth_user state cleanly
    state_user = getattr(request.state, "auth_user", None)
    if isinstance(state_user, dict):
        roles = [str(r).strip().lower() for r in (state_user.get("roles") or [])]
        if "beeyield_field_officer" in roles or "admin" in roles or "super_admin" in roles:
            return {
                "officer_id": str(state_user.get("sub") or state_user.get("id") or "officer"),
                "officer_name": str(state_user.get("name") or "BeeYield Field Officer"),
            }, None
        return None, JSONResponse(status_code=403, content={"detail": "Field officer role required"}, headers=cors)

    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None, JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

    async with httpx.AsyncClient(timeout=10.0) as client:
        for base_url, api_key in _auth_project_candidates():
            try:
                resp = await client.get(
                    f"{base_url}/auth/v1/user",
                    headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
                )
                if resp.status_code != 200:
                    continue
                data = resp.json()
                if not isinstance(data, dict) or not data.get("id"):
                    continue
                uid = str(data["id"])
                app_meta = data.get("app_metadata") if isinstance(data.get("app_metadata"), dict) else {}
                user_meta = data.get("user_metadata") if isinstance(data.get("user_metadata"), dict) else {}
                roles = [str(r).lower() for r in (app_meta.get("roles") or [])]
                role_str = str(app_meta.get("role") or "").lower()

                if _is_admin_user_payload(data) or "beeyield_field_officer" in roles or role_str == "beeyield_field_officer":
                    return {
                        "officer_id": uid,
                        "officer_name": str(user_meta.get("full_name") or data.get("email") or "Field Officer"),
                    }, None

                if _is_email_verified(data):
                    officer = await resolve_field_officer_by_user_id(uid)
                    if officer:
                        return {
                            "officer_id": str(officer["officer_id"]),
                            "officer_name": str(officer.get("display_name") or "Field Officer"),
                        }, None

                return None, JSONResponse(
                    status_code=403,
                    content={"detail": "Field officer role required"},
                    headers=cors,
                )
            except Exception as exc:
                logger.warning("Field officer auth check failed against %s: %s", base_url, exc)
                continue

    return None, JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)


# ---------------------------------------------------------------------------
# Core Workforce Task Store (Supabase + Thread-Safe In-Memory Fallback)
# ---------------------------------------------------------------------------


async def create_workforce_task(
    *,
    owner_farmer_id: str,
    task_type: str,
    brief_json: Dict[str, Any],
    spend_limit_kes: int = 0,
    ttl_hours: int = 24,
) -> Dict[str, Any]:
    uid = str(owner_farmer_id or "").strip()
    ttype = str(task_type or "").strip().lower()
    if not uid:
        raise ValueError("owner_farmer_id is required")
    if ttype not in VALID_TASK_TYPES:
        raise ValueError(f"Unsupported task_type: {ttype}")

    cap = max(0, int(spend_limit_kes or 0))
    hours = max(1, min(168, int(ttl_hours or 24)))
    now = _utc_now()
    now_iso = now.isoformat().replace("+00:00", "Z")
    expires_iso = (now + timedelta(hours=hours)).isoformat().replace("+00:00", "Z")
    task_id = f"tsk_{secrets.token_hex(12)}"

    row: Dict[str, Any] = {
        "task_id": task_id,
        "owner_farmer_id": uid,
        "task_type": ttype,
        "status": "working",
        "brief_json": sanitize_brief_json(brief_json),
        "spend_limit_kes": cap,
        "assigned_officer_id": None,
        "input_requests_json": [],
        "input_responses_json": {},
        "result_json": None,
        "cancel_reason": None,
        "expires_at_utc": expires_iso,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/workforce_tasks",
                    headers=_sb_headers(sb_key, "return=representation"),
                    json=row,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        row = data[0]
        except Exception as exc:
            logger.warning("Supabase create_workforce_task failed: %s", exc)

    with _LOCK:
        if len(_MEM_TASKS) >= _MAX_MEM_TASKS:
            oldest_key = next(iter(_MEM_TASKS))
            _MEM_TASKS.pop(oldest_key, None)
        _MEM_TASKS[task_id] = dict(row)
    return dict(row)


async def _fetch_task_raw(task_id: str) -> Optional[Dict[str, Any]]:
    tid = str(task_id or "").strip()
    if not tid:
        return None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/workforce_tasks?task_id=eq.{quote(tid, safe='')}&limit=1",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        with _LOCK:
                            _MEM_TASKS[tid] = dict(rows[0])
                        return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase _fetch_task_raw failed: %s", exc)

    with _LOCK:
        found = _MEM_TASKS.get(tid)
        return dict(found) if found else None


async def resolve_task_by_short_id(short_or_full_id: str) -> Optional[Dict[str, Any]]:
    """Resolve a full `tsk_...` ID or 6-to-8 char suffix (for low-bandwidth Ops WhatsApp)."""
    needle = str(short_or_full_id or "").strip()
    if not needle:
        return None
    if needle.startswith("tsk_"):
        return await _fetch_task_raw(needle)

    rows = await list_ops_workforce_tasks_raw(limit=200)
    matches = [r for r in rows if str(r.get("task_id", "")).endswith(needle)]
    if len(matches) == 1:
        return matches[0]
    return None


async def list_ops_workforce_tasks_raw(
    *,
    status: Optional[str] = None,
    officer_id: Optional[str] = None,
    owner_farmer_id: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    cap = max(1, min(200, int(limit)))
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            filters = [f"order=updated_at.desc", f"limit={cap}"]
            if status and status in VALID_TASK_STATUSES:
                filters.append(f"status=eq.{quote(status, safe='')}")
            if officer_id:
                filters.append(f"assigned_officer_id=eq.{quote(officer_id, safe='')}")
            if owner_farmer_id:
                filters.append(f"owner_farmer_id=eq.{quote(owner_farmer_id, safe='')}")
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/workforce_tasks?{'&'.join(filters)}",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list):
                        return rows
        except Exception as exc:
            logger.warning("Supabase list_ops_workforce_tasks failed: %s", exc)

    with _LOCK:
        rows = [dict(r) for r in _MEM_TASKS.values()]
    if status and status in VALID_TASK_STATUSES:
        rows = [r for r in rows if r.get("status") == status]
    if officer_id:
        rows = [r for r in rows if r.get("assigned_officer_id") == officer_id]
    if owner_farmer_id:
        rows = [r for r in rows if r.get("owner_farmer_id") == owner_farmer_id]
    rows.sort(key=lambda r: str(r.get("updated_at") or ""), reverse=True)
    return rows[:cap]


async def get_workforce_task_for_owner(task_id: str, owner_farmer_id: str) -> Optional[Dict[str, Any]]:
    row = await _fetch_task_raw(task_id)
    if not row or str(row.get("owner_farmer_id")) != str(owner_farmer_id):
        return None
    return row


async def claim_workforce_task(task_id: str, officer_id: str) -> Optional[Dict[str, Any]]:
    """Atomic single-winner claim lock (`working` + unassigned + non-expired)."""
    tid = str(task_id or "").strip()
    oid = str(officer_id or "").strip()
    if not tid or not oid:
        return None

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/rpc/claim_workforce_task_atomic",
                    headers=_sb_headers(sb_key),
                    json={"p_task_id": tid, "p_officer_id": oid},
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        with _LOCK:
                            _MEM_TASKS[tid] = dict(rows[0])
                        return dict(rows[0])
                    return None
        except Exception as exc:
            logger.warning("Supabase atomic claim RPC failed (falling back): %s", exc)

    with _LOCK:
        row = _MEM_TASKS.get(tid)
        if not row:
            return None
        if row.get("status") != "working" or row.get("assigned_officer_id") is not None or _is_expired(row):
            return None
        row["assigned_officer_id"] = oid
        row["updated_at"] = _utc_now_iso()
        return dict(row)


async def set_active_farmer_question(
    *,
    farmer_id: str,
    task_id: str,
    request_id: str,
    requested_spend_override_kes: Optional[int] = None,
) -> Dict[str, Any]:
    now_iso = _utc_now_iso()
    rec = {
        "owner_farmer_id": str(farmer_id),
        "task_id": str(task_id),
        "request_id": str(request_id),
        "requested_spend_override_kes": requested_spend_override_kes,
        "updated_at": now_iso,
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{sb_url}/rest/v1/ceba_active_workforce_questions?on_conflict=owner_farmer_id",
                    headers=_sb_headers(sb_key, "resolution=merge-duplicates"),
                    json=rec,
                )
        except Exception as exc:
            logger.warning("Supabase set_active_farmer_question failed: %s", exc)

    with _LOCK:
        _MEM_ACTIVE_QUESTIONS[str(farmer_id)] = dict(rec)
    return rec


async def get_active_farmer_question(farmer_id: str) -> Optional[Dict[str, Any]]:
    uid = str(farmer_id or "").strip()
    if not uid:
        return None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_active_workforce_questions?owner_farmer_id=eq.{quote(uid, safe='')}&limit=1",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_active_farmer_question failed: %s", exc)

    with _LOCK:
        rec = _MEM_ACTIVE_QUESTIONS.get(uid)
        return dict(rec) if rec else None


async def clear_active_farmer_question(farmer_id: str) -> None:
    uid = str(farmer_id or "").strip()
    if not uid:
        return
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.delete(
                    f"{sb_url}/rest/v1/ceba_active_workforce_questions?owner_farmer_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key),
                )
        except Exception as exc:
            logger.warning("Supabase clear_active_farmer_question failed: %s", exc)

    with _LOCK:
        _MEM_ACTIVE_QUESTIONS.pop(uid, None)


async def _patch_task_row(task_id: str, patch: Dict[str, Any], *, extra_filter: str = "") -> Optional[Dict[str, Any]]:
    tid = str(task_id or "").strip()
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            q = f"task_id=eq.{quote(tid, safe='')}"
            if extra_filter:
                q = f"{q}&{extra_filter}"
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(
                    f"{sb_url}/rest/v1/workforce_tasks?{q}",
                    headers=_sb_headers(sb_key, "return=representation"),
                    json=patch,
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        with _LOCK:
                            _MEM_TASKS[tid] = dict(rows[0])
                        return dict(rows[0])
                    return None
        except Exception as exc:
            logger.warning("Supabase _patch_task_row failed: %s", exc)

    with _LOCK:
        row = _MEM_TASKS.get(tid)
        if not row:
            return None
        row.update(patch)
        return dict(row)


async def set_task_input_required(
    *,
    task_id: str,
    officer_id: str,
    input_request: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Transition an assigned `working` task -> `input_required`."""
    row = await _fetch_task_raw(task_id)
    if not row or row.get("status") != "working" or row.get("assigned_officer_id") != officer_id:
        return None

    requests = list(row.get("input_requests_json") or [])
    requests.append(dict(input_request))
    updated = await _patch_task_row(
        task_id,
        {
            "status": "input_required",
            "input_requests_json": requests,
            "updated_at": _utc_now_iso(),
        },
        extra_filter=f"assigned_officer_id=eq.{quote(officer_id, safe='')}&status=eq.working",
    )
    if updated:
        await set_active_farmer_question(
            farmer_id=str(updated["owner_farmer_id"]),
            task_id=task_id,
            request_id=str(input_request["request_id"]),
            requested_spend_override_kes=input_request.get("requested_spend_override_kes"),
        )
    return updated


async def submit_task_input_responses(
    *,
    task_id: str,
    owner_farmer_id: str,
    responses: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Record farmer clarification/override responses and resume task -> `working`."""
    row = await get_workforce_task_for_owner(task_id, owner_farmer_id)
    if not row or row.get("status") != "input_required":
        return None

    merged = dict(row.get("input_responses_json") or {})
    merged.update(responses or {})
    updated = await _patch_task_row(
        task_id,
        {
            "status": "working",
            "input_responses_json": merged,
            "updated_at": _utc_now_iso(),
        },
        extra_filter=f"owner_farmer_id=eq.{quote(owner_farmer_id, safe='')}&status=eq.input_required",
    )
    if updated:
        await clear_active_farmer_question(owner_farmer_id)
    return updated


async def complete_workforce_task(
    *,
    task_id: str,
    officer_id: str,
    result_payload: Dict[str, Any],
) -> Tuple[Optional[Dict[str, Any]], Optional[Tuple[int, str]]]:
    """Enforce hard KES spend cap and record structured outcome JSON."""
    row = await _fetch_task_raw(task_id)
    if not row or row.get("assigned_officer_id") != officer_id or row.get("status") != "working":
        return None, (409, "Task must be assigned to you and in 'working' state")

    total_kes = max(0, int(result_payload.get("total_kes") or 0))
    effective_cap = _effective_spend_cap(row)
    if total_kes > effective_cap:
        return None, (
            400,
            f"total_kes ({total_kes}) exceeds farmer spend cap ({effective_cap}). "
            "Use /ask-farmer to request a budget override first.",
        )

    result_json = {
        **result_payload,
        "total_kes": total_kes,
        "completed_by": officer_id,
        "completed_at_utc": _utc_now_iso(),
    }
    updated = await _patch_task_row(
        task_id,
        {
            "status": "completed",
            "result_json": result_json,
            "updated_at": _utc_now_iso(),
        },
        extra_filter=f"assigned_officer_id=eq.{quote(officer_id, safe='')}&status=eq.working",
    )
    if not updated:
        return None, (409, "Task state changed concurrently")
    await clear_active_farmer_question(str(updated["owner_farmer_id"]))
    return updated, None


async def fail_workforce_task(
    *,
    task_id: str,
    officer_id: str,
    failure_payload: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    row = await _fetch_task_raw(task_id)
    if (
        not row
        or row.get("assigned_officer_id") != officer_id
        or row.get("status") in TERMINAL_TASK_STATUSES
    ):
        return None

    updated = await _patch_task_row(
        task_id,
        {
            "status": "failed",
            "result_json": {
                **failure_payload,
                "failed_by": officer_id,
                "failed_at_utc": _utc_now_iso(),
            },
            "updated_at": _utc_now_iso(),
        },
        extra_filter=f"assigned_officer_id=eq.{quote(officer_id, safe='')}",
    )
    if updated:
        await clear_active_farmer_question(str(updated["owner_farmer_id"]))
    return updated


async def cancel_workforce_task(
    *,
    task_id: str,
    owner_farmer_id: str,
    reason: str = "Cancelled by farmer",
) -> Optional[Dict[str, Any]]:
    row = await get_workforce_task_for_owner(task_id, owner_farmer_id)
    if not row or row.get("status") in TERMINAL_TASK_STATUSES:
        return None

    updated = await _patch_task_row(
        task_id,
        {
            "status": "cancelled",
            "cancel_reason": str(reason or "Cancelled by farmer")[:300],
            "updated_at": _utc_now_iso(),
        },
        extra_filter=f"owner_farmer_id=eq.{quote(owner_farmer_id, safe='')}",
    )
    if updated:
        await clear_active_farmer_question(owner_farmer_id)
    return updated


# ---------------------------------------------------------------------------
# FastAPI Routes
# ---------------------------------------------------------------------------


def register_ceba_workforce_routes(app: FastAPI) -> None:
    """Mount Field Ops Coordinator REST API (`/api/v1/ops/*`)."""

    @app.get("/api/v1/ops/tasks")
    async def list_ops_tasks_endpoint(
        request: Request,
        status: Optional[str] = None,
        mine_only: bool = False,
    ):
        cors = strict_cors_headers(request)
        officer, err = await require_field_officer(request)
        if err:
            return err
        rows = await list_ops_workforce_tasks_raw(
            status=status,
            officer_id=officer["officer_id"] if (mine_only and officer) else None,
        )
        return JSONResponse(
            content={"tasks": [project_safe_task(r) for r in rows]},
            headers=cors,
        )

    @app.post("/api/v1/ops/tasks/{task_id}/claim")
    async def claim_ops_task_endpoint(task_id: str, request: Request):
        cors = strict_cors_headers(request)
        officer, err = await require_field_officer(request)
        if err or not officer:
            return err
        row = await claim_workforce_task(task_id=task_id, officer_id=officer["officer_id"])
        if not row:
            return JSONResponse(
                status_code=409,
                content={"detail": "Task already claimed, expired, or not active"},
                headers=cors,
            )
        return JSONResponse(content=project_safe_task(row), headers=cors)

    @app.post("/api/v1/ops/tasks/{task_id}/ask-farmer")
    async def ask_farmer_endpoint(
        task_id: str,
        payload: AskFarmerRequest,
        request: Request,
        background_tasks: BackgroundTasks,
    ):
        cors = strict_cors_headers(request)
        officer, err = await require_field_officer(request)
        if err or not officer:
            return err

        req_id = f"q_{int(_utc_now().timestamp())}_{secrets.token_hex(2)}"
        input_request = {
            "request_id": req_id,
            "question_en": payload.question_en.strip(),
            "question_sw": (payload.question_sw or payload.question_en).strip(),
            "quick_options": [opt.strip()[:20] for opt in payload.quick_options[:3] if opt.strip()],
            "requested_spend_override_kes": payload.requested_spend_override_kes,
            "asked_by": officer["officer_id"],
            "asked_at_utc": _utc_now_iso(),
        }
        row = await set_task_input_required(
            task_id=task_id,
            officer_id=officer["officer_id"],
            input_request=input_request,
        )
        if not row:
            return JSONResponse(
                status_code=409,
                content={"detail": "Only the assigned officer on a working task can request input"},
                headers=cors,
            )

        try:
            from api._ceba_workforce_bridge import dispatch_workforce_event
        except ImportError:
            from _ceba_workforce_bridge import dispatch_workforce_event  # type: ignore

        background_tasks.add_task(
            dispatch_workforce_event,
            "workforce.task.input_required",
            {
                "task_id": task_id,
                "farmer_id": row["owner_farmer_id"],
                "task_type": row["task_type"],
                "objective": (row.get("brief_json") or {}).get("objective", ""),
                "input_request": input_request,
            },
        )
        return JSONResponse(content=project_safe_task(row), headers=cors)

    @app.post("/api/v1/ops/tasks/{task_id}/complete")
    async def complete_ops_task_endpoint(
        task_id: str,
        payload: CompleteTaskRequest,
        request: Request,
        background_tasks: BackgroundTasks,
    ):
        cors = strict_cors_headers(request)
        officer, err = await require_field_officer(request)
        if err or not officer:
            return err

        row, failure = await complete_workforce_task(
            task_id=task_id,
            officer_id=officer["officer_id"],
            result_payload=payload.model_dump(),
        )
        if failure or not row:
            status_code, detail = failure or (409, "Could not complete task")
            return JSONResponse(status_code=status_code, content={"detail": detail}, headers=cors)

        try:
            from api._ceba_workforce_bridge import dispatch_workforce_event
        except ImportError:
            from _ceba_workforce_bridge import dispatch_workforce_event  # type: ignore

        background_tasks.add_task(
            dispatch_workforce_event,
            "workforce.task.completed",
            {
                "task_id": task_id,
                "farmer_id": row["owner_farmer_id"],
                "hive_id": (row.get("brief_json") or {}).get("hive_id"),
                "task_type": row["task_type"],
                "result": row["result_json"],
            },
        )
        return JSONResponse(content=project_safe_task(row), headers=cors)

    @app.post("/api/v1/ops/tasks/{task_id}/fail")
    async def fail_ops_task_endpoint(
        task_id: str,
        payload: FailTaskRequest,
        request: Request,
        background_tasks: BackgroundTasks,
    ):
        cors = strict_cors_headers(request)
        officer, err = await require_field_officer(request)
        if err or not officer:
            return err

        row = await fail_workforce_task(
            task_id=task_id,
            officer_id=officer["officer_id"],
            failure_payload=payload.model_dump(),
        )
        if not row:
            return JSONResponse(
                status_code=409,
                content={"detail": "Cannot fail task in current state"},
                headers=cors,
            )

        try:
            from api._ceba_workforce_bridge import dispatch_workforce_event
        except ImportError:
            from _ceba_workforce_bridge import dispatch_workforce_event  # type: ignore

        background_tasks.add_task(
            dispatch_workforce_event,
            "workforce.task.failed",
            {
                "task_id": task_id,
                "farmer_id": row["owner_farmer_id"],
                "reason_code": payload.reason_code,
                "notes": payload.notes,
            },
        )
        return JSONResponse(content=project_safe_task(row), headers=cors)

    @app.get("/api/v1/ops/officers")
    async def list_ops_officers_endpoint(request: Request):
        cors = strict_cors_headers(request)
        _, err = await _require_admin_user(request)
        if err:
            return err
        officers = await list_active_field_officers()
        return JSONResponse(content={"officers": officers}, headers=cors)

    @app.post("/api/v1/ops/officers")
    async def register_ops_officer_endpoint(payload: RegisterOfficerRequest, request: Request):
        cors = strict_cors_headers(request)
        _, err = await _require_admin_user(request)
        if err:
            return err
        officer = await register_field_officer(
            display_name=payload.display_name,
            officer_id=payload.officer_id,
            user_id=payload.user_id,
            wa_id=payload.wa_id,
            region=payload.region,
            active=payload.active,
        )
        return JSONResponse(content={"officer": officer}, headers=cors)
