"""
CEBA AI Conversational Agentic Tool Router (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Executes strictly per-user account actions across:
  - `log_inspection`         -> `public.inspections` / `_MEM_INSPECTIONS`
  - `add_note`               -> `public.notes` / `_MEM_NOTES`
  - `create_task`            -> `public.tasks` / `_MEM_TASKS`
  - `complete_task`          -> `public.tasks` / `_MEM_TASKS`
  - `update_preferences`     -> `public.ceba_channel_bindings` + `public.whatsapp_user_settings`
  - `manage_recipe`          -> `public.ceba_automations` / `_MEM_AUTOMATIONS_BY_USER`
  - `manage_memory`          -> `public.ceba_memories` / `_MEM_MEMORIES_BY_USER`
  - `get_hive_status`        -> read-only grounded hive, inspection, diagnostic, weather & NDVI summary
  - `escalate_to_agronomist` -> `public.agronomist_escalations` / `_MEM_ESCALATIONS`
  - `analyze_hive_image`     -> lazy `api._whatsapp_media_pipeline.analyze_whatsapp_hive_image` + auto-escalation
  - `analyze_hive_sound`     -> lazy `api._whatsapp_media_pipeline.analyze_whatsapp_audio` + auto-escalation

All invocations (executed, rejected, or failed) are audited to
`public.ceba_action_logs` / `_MEM_ACTION_LOGS` and strictly preserve
`sensors_connected: False` whenever no IoT device is linked.
"""

from __future__ import annotations

import base64
import binascii
from datetime import datetime, timedelta, timezone
import inspect
import logging
import math
import re
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._ceba_memory import (
        clamp_memory_category,
        contains_sensitive_secret,
        delete_memory,
        list_memories,
        upsert_memory,
    )
    from api._ceba_recipes import (
        create_recipe,
        delete_recipe,
        install_preset_recipe,
        list_recipes,
        update_recipe,
        validate_timezone_name,
    )
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _ceba_memory import (  # type: ignore
        clamp_memory_category,
        contains_sensitive_secret,
        delete_memory,
        list_memories,
        upsert_memory,
    )
    from _ceba_recipes import (  # type: ignore
        create_recipe,
        delete_recipe,
        install_preset_recipe,
        list_recipes,
        update_recipe,
        validate_timezone_name,
    )

logger = logging.getLogger("beeyield.ceba_agent_tools")

SUPPORTED_AGENT_TOOLS = frozenset(
    {
        "log_inspection",
        "log_harvest",
        "query_hourly_report",
        "add_note",
        "create_task",
        "complete_task",
        "update_preferences",
        "manage_recipe",
        "manage_memory",
        "get_hive_status",
        "escalate_to_agronomist",
        "analyze_hive_image",
        "analyze_hive_sound",
        "delegate_field_task",
        "check_field_task",
        "cancel_field_task",
    }
)

_ESCALATION_SEVERITIES = ("low", "medium", "high", "critical")
_ESCALATION_STATUSES = ("open", "in_review", "resolved", "dismissed")
_ESCALATION_STATUS_ALIASES = {
    "open": "open",
    "in_review": "in_review",
    "in_progress": "in_review",
    "assigned": "in_review",
    "reviewing": "in_review",
    "resolved": "resolved",
    "dismissed": "dismissed",
    "closed": "dismissed",
}


def _normalize_escalation_status(raw: Any) -> Optional[str]:
    key = str(raw or "").strip().lower()
    if not key:
        return None
    return _ESCALATION_STATUS_ALIASES.get(key)
_CRITICAL_ACOUSTIC_EVENTS = frozenset(
    {
        "queenless",
        "queenless_distress",
        "queenless_roaring",
        "swarming",
        "swarm_prep",
        "prime_swarm_excitation",
        "queen_tooting",
        "queen_tooting_quacking",
        "queen_piping",
        "robbing_agitation",
        "hornet_predator_hover",
        "deadout_empty",
        "absconding",
        "predator_attack",
        "colony_collapse",
        "critical_stress",
        "brood_chilling",
    }
)

_MEM_INSPECTIONS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_HARVESTS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_NOTES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_TASKS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ACTION_LOGS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_HIVES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_APIARIES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ESCALATIONS: Dict[str, List[Dict[str, Any]]] = {}

_HOURLY_TELEMETRY_KEYS = (
    "temp_c",
    "feels_like_c",
    "dewpoint_c",
    "humidity_pct",
    "vpd_kpa",
    "wind_10m_kph",
    "wind_80m_kph",
    "wind_gust_kph",
    "pressure_msl_hpa",
    "surface_pressure_hpa",
    "cloud_pct",
    "precip_mm",
    "rain_prob_pct",
    "et0_mm",
    "uv_index",
    "soil_temp_0cm_c",
    "soil_moisture_0_to_1",
    "us_aqi",
    "pm2_5",
    "ndvi_core_250m",
    "ndvi_forage_1500m",
    "ndmi_canopy_moisture",
    "flight_verdict",
)

_MEM_MAX_USERS = 1000
_MEM_MAX_PER_USER = 100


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


def _extract_missing_column(error_payload: Any) -> Optional[str]:
    text = str(error_payload or "")
    m = re.search(r"Could not find the '([^']+)' column", text)
    if m:
        return m.group(1)
    m = re.search(r'column "([^"]+)" of relation', text)
    if m:
        return m.group(1)
    return None


async def _sb_write_with_schema_retry(
    path: str,
    method: str,
    payload: Dict[str, Any],
) -> Tuple[int, Any]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return 0, None
    clean_payload = {k: v for k, v in payload.items() if v is not None}
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            for _ in range(10):
                resp = await client.request(
                    method,
                    f"{sb_url}/rest/v1/{path}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=clean_payload,
                )
                try:
                    data = resp.json() if resp.content else []
                except Exception:
                    data = resp.text
                if resp.status_code < 400:
                    return resp.status_code, data
                missing_col = _extract_missing_column(data)
                if missing_col and missing_col in clean_payload:
                    clean_payload.pop(missing_col, None)
                    continue
                return resp.status_code, data
    except Exception as exc:
        logger.warning("Supabase write %s %s failed: %s", method, path, exc)
        return 500, {"detail": str(exc)}
    return 400, {"detail": "Unable to match table schema"}


async def _sb_get_rows(path: str) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return []
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
            if resp.status_code < 400:
                data = resp.json()
                return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    return []


def _trim_user_list(store: Dict[str, List[Dict[str, Any]]], user_id: str) -> None:
    if len(store) > _MEM_MAX_USERS:
        store.clear()
    rows = store.get(user_id)
    if rows and len(rows) > _MEM_MAX_PER_USER:
        del rows[_MEM_MAX_PER_USER:]


async def _load_user_hives_and_apiaries(
    user_id: str,
    ctx: Optional[Dict[str, Any]] = None,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    hives: List[Dict[str, Any]] = []
    apiaries: List[Dict[str, Any]] = []

    if isinstance(ctx, dict):
        if isinstance(ctx.get("hives"), list):
            hives.extend([dict(h) for h in ctx["hives"] if isinstance(h, dict)])
        if isinstance(ctx.get("apiaries"), list):
            apiaries.extend([dict(a) for a in ctx["apiaries"] if isinstance(a, dict)])

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_uid = quote(user_id, safe="")
        if not hives:
            hives = await _sb_get_rows(f"hives?user_id=eq.{q_uid}&limit=200")
        if not apiaries:
            apiaries = await _sb_get_rows(f"apiaries?user_id=eq.{q_uid}&limit=50")

    if not hives and _MEM_HIVES_BY_USER.get(user_id):
        hives = [dict(h) for h in _MEM_HIVES_BY_USER[user_id]]
    if not apiaries and _MEM_APIARIES_BY_USER.get(user_id):
        apiaries = [dict(a) for a in _MEM_APIARIES_BY_USER[user_id]]

    return hives, apiaries


def _resolve_hive(
    hives: List[Dict[str, Any]],
    hive_ref: Optional[str],
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    if not hives:
        return None, "No hives found in your account. Add a hive in your BeeYield Dashboard before logging an inspection."
    ref = str(hive_ref or "").strip()
    if not ref:
        if len(hives) == 1:
            return hives[0], None
        codes = ", ".join(str(h.get("hive_code") or h.get("nickname") or h.get("id")) for h in hives[:5])
        return None, f"Please specify which hive to inspect (e.g., {codes})."

    ref_low = ref.lower()
    for h in hives:
        if (
            str(h.get("id") or "").lower() == ref_low
            or str(h.get("hive_code") or "").lower() == ref_low
            or str(h.get("nickname") or "").lower() == ref_low
            or str(h.get("name") or "").lower() == ref_low
        ):
            return h, None

    for h in hives:
        code = str(h.get("hive_code") or "").lower()
        nick = str(h.get("nickname") or "").lower()
        if (code and ref_low in code) or (nick and ref_low in nick):
            return h, None

    return None, f"Hive '{ref}' was not found in your account."


def _resolve_apiary(
    apiaries: List[Dict[str, Any]],
    apiary_ref: Optional[str],
) -> Optional[Dict[str, Any]]:
    if not apiaries:
        return None
    ref = str(apiary_ref or "").strip().lower()
    if not ref:
        return None
    for a in apiaries:
        if (
            str(a.get("id") or "").lower() == ref
            or str(a.get("name") or "").lower() == ref
            or str(a.get("apiary_code") or "").lower() == ref
        ):
            return a
    for a in apiaries:
        name = str(a.get("name") or "").lower()
        if name and (ref in name or name in ref):
            return a
    return None


def _sanitize_args_for_log(arguments: Dict[str, Any]) -> Dict[str, Any]:
    """Strip raw binary or large base64 payloads before writing audit logs."""
    clean: Dict[str, Any] = {}
    for k, v in (arguments or {}).items():
        if k in ("image_bytes", "audio_bytes") or isinstance(v, (bytes, bytearray)):
            clean[k] = f"<omitted:{len(v)} bytes>" if isinstance(v, (bytes, bytearray)) else "<omitted:bytes>"
        elif k in ("image_base64", "audio_base64") and isinstance(v, str):
            clean[k] = f"<omitted:{len(v)} chars>"
        else:
            clean[k] = v
    return clean


def _coerce_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    s = str(val or "").strip().lower()
    if s in ("true", "1", "yes", "on", "ndio", "enable", "enabled"):
        return True
    if s in ("false", "0", "no", "off", "hapana", "disable", "disabled"):
        return False
    return bool(val)


def _is_sheng_lang(lang: str) -> bool:
    norm = str(lang or "en").strip().lower()
    return norm in ("sheng", "ke-sheng", "kenyan_sheng") or norm.startswith("sheng")


def _is_sw_lang(lang: str) -> bool:
    norm = str(lang or "en").strip().lower()
    return norm.startswith("sw") or norm.startswith("kisw")


def _infer_escalation_severity(reason: str, explicit: Any = None) -> str:
    if explicit is not None and str(explicit).strip():
        cand = str(explicit).strip().lower()
        if cand in _ESCALATION_SEVERITIES:
            return cand
    low = (reason or "").lower()
    if any(
        w in low
        for w in (
            "afb",
            "american foulbrood",
            "efb",
            "european foulbrood",
            "foulbrood",
            "collapse",
            "mass death",
            "dying",
            "pesticide",
            "poison",
            "sumu",
            "kufa",
            "critical",
            "emergency",
        )
    ):
        return "critical"
    if any(
        w in low
        for w in (
            "abscond",
            "kuhama",
            "swarm",
            "queenless",
            "hakuna malkia",
            "varroa",
            "siafu",
            "nyegere",
            "wax moth",
            "urgent",
            "haraka",
            "high",
        )
    ):
        return "high"
    return "medium"


def _decode_media_payload(
    raw_bytes: Any,
    raw_b64: Any,
) -> Tuple[Optional[bytes], Optional[str]]:
    if isinstance(raw_bytes, (bytes, bytearray)):
        data = bytes(raw_bytes)
        return (data, None) if data else (None, "Media byte payload is empty.")
    if isinstance(raw_b64, str) and raw_b64.strip():
        s = raw_b64.strip()
        if s.startswith("data:") and "," in s:
            s = s.split(",", 1)[1].strip()
        try:
            data = base64.b64decode(s, validate=True)
        except (binascii.Error, ValueError):
            try:
                data = base64.b64decode(s)
            except Exception:
                return None, "Invalid base64 media payload."
        return (data, None) if data else (None, "Decoded media payload is empty.")
    return None, "Provide base64 or raw byte media payload."


async def _invoke_media_pipeline(fn: Callable[..., Any], **candidate_kwargs: Any) -> Any:
    """Invoke a sync or async media pipeline callable passing only accepted arguments."""
    sig = inspect.signature(fn)
    accepts_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
    if accepts_var_kw:
        call_kwargs = {k: v for k, v in candidate_kwargs.items() if v is not None}
    else:
        call_kwargs = {
            k: v
            for k, v in candidate_kwargs.items()
            if k in sig.parameters and (v is not None or sig.parameters[k].default is inspect.Parameter.empty)
        }
    out = fn(**call_kwargs)
    if inspect.isawaitable(out):
        return await out
    return out


async def _record_action_log(
    *,
    user_id: str,
    channel: str,
    tool_name: str,
    arguments_json: Dict[str, Any],
    result_json: Dict[str, Any],
    status: str,
    target_table: Optional[str] = None,
    target_id: Optional[str] = None,
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    safe_channel = channel if channel in ("whatsapp", "sms", "telegram", "imessage", "dashboard", "api") else "dashboard"
    entry: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "channel": safe_channel,
        "tool_name": tool_name,
        "arguments_json": _sanitize_args_for_log(arguments_json),
        "result_json": result_json,
        "status": status if status in ("executed", "rejected", "failed") else "executed",
        "target_table": target_table,
        "target_id": target_id,
        "created_at": now_iso,
    }
    await _sb_write_with_schema_retry("ceba_action_logs", "POST", entry)
    bucket = _MEM_ACTION_LOGS.setdefault(user_id, [])
    bucket.insert(0, dict(entry))
    _trim_user_list(_MEM_ACTION_LOGS, user_id)
    return entry


async def _reject_and_log(
    *,
    user_id: str,
    channel: str,
    tool_name: str,
    arguments_json: Dict[str, Any],
    error: str,
    reply: Optional[str] = None,
    status: str = "rejected",
    target_table: Optional[str] = None,
    target_id: Optional[str] = None,
) -> Dict[str, Any]:
    safe_status = status if status in ("rejected", "failed") else "rejected"
    res: Dict[str, Any] = {
        "ok": False,
        "tool_name": tool_name,
        "status": safe_status,
        "error": error,
        "reply": reply or error,
        "sensors_connected": False,
    }
    await _record_action_log(
        user_id=user_id,
        channel=channel,
        tool_name=tool_name or "unknown",
        arguments_json=arguments_json,
        result_json=res,
        status=safe_status,
        target_table=target_table,
        target_id=target_id,
    )
    return res


async def list_action_logs(user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    """List agentic action audit logs strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(100, int(limit)))
    rows = await _sb_get_rows(
        f"ceba_action_logs?user_id=eq.{quote(uid, safe='')}&order=created_at.desc&limit={cap}"
    )
    if rows:
        return rows
    return [dict(r) for r in _MEM_ACTION_LOGS.get(uid, [])[:cap]]


async def list_agronomist_escalations(
    user_id: str,
    status: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """List agronomist escalations strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(100, int(limit)))
    raw_status_filter = str(status or "").strip().lower()
    status_filter = _normalize_escalation_status(raw_status_filter) if raw_status_filter else ""
    if raw_status_filter and not status_filter:
        return []

    q = f"agronomist_escalations?user_id=eq.{quote(uid, safe='')}"
    if status_filter:
        q += f"&status=eq.{quote(status_filter, safe='')}"
    q += f"&order=created_at.desc&limit={cap}"
    rows = await _sb_get_rows(q)
    if rows:
        return rows

    mem_rows = _MEM_ESCALATIONS.get(uid, [])
    if status_filter:
        mem_rows = [r for r in mem_rows if str(r.get("status") or "").lower() == status_filter]
    return [dict(r) for r in mem_rows[:cap]]


async def update_agronomist_escalation(
    user_id: str,
    escalation_id: str,
    patch: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Update an agronomist escalation strictly scoped to `user_id` and `escalation_id`."""
    uid = str(user_id or "").strip()
    eid = str(escalation_id or "").strip()
    if not uid or not eid or not isinstance(patch, dict):
        return None

    allowed_patch_fields = (
        "status",
        "severity",
        "reason",
        "ai_summary",
        "agronomist_notes",
        "assigned_to",
        "resolution_summary",
        "resolved_at",
        "media_type",
        "media_url",
        "media_analysis_json",
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_patch: Dict[str, Any] = {}
    for key in allowed_patch_fields:
        if key not in patch or patch[key] is None:
            continue
        val = patch[key]
        if key == "status":
            st = _normalize_escalation_status(val)
            if not st:
                continue
            clean_patch["status"] = st
        elif key == "severity":
            sev = str(val).strip().lower()
            if sev not in _ESCALATION_SEVERITIES:
                continue
            clean_patch["severity"] = sev
        else:
            clean_patch[key] = val

    if not clean_patch:
        return None

    clean_patch["updated_at"] = now_iso
    if clean_patch.get("status") in ("resolved", "dismissed") and "resolved_at" not in clean_patch:
        clean_patch["resolved_at"] = now_iso

    updated: Optional[Dict[str, Any]] = None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_uid = quote(uid, safe="")
        q_eid = quote(eid, safe="")
        sc, db_data = await _sb_write_with_schema_retry(
            f"agronomist_escalations?id=eq.{q_eid}&user_id=eq.{q_uid}",
            "PATCH",
            clean_patch,
        )
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            updated = dict(db_data[0])

    bucket = _MEM_ESCALATIONS.get(uid, [])
    for idx, row in enumerate(bucket):
        if str(row.get("id") or "") == eid:
            merged = {**row, **clean_patch}
            bucket[idx] = merged
            if updated is None:
                updated = dict(merged)
            break

    return updated


def _parse_finite_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _parse_hour_token(raw_hour: Any) -> Optional[int]:
    if raw_hour is None or isinstance(raw_hour, bool):
        return None
    s = str(raw_hour).strip().lower()
    if not s:
        return None
    m = re.match(r"^(?:saa\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$", s)
    if not m:
        return None
    hr = int(m.group(1))
    ampm = m.group(3)
    if ampm:
        if hr < 1 or hr > 12:
            return None
        if ampm == "pm" and hr < 12:
            hr += 12
        elif ampm == "am" and hr == 12:
            hr = 0
    if not (0 <= hr <= 23):
        return None
    return hr


def _extract_row_hour(observed_hour: Any) -> Optional[int]:
    if not observed_hour:
        return None
    s = str(observed_hour).strip()
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt.hour
    except ValueError:
        m = re.search(r"[T\s](\d{2}):", s)
        if m:
            hr = int(m.group(1))
            return hr if 0 <= hr <= 23 else None
    return None


def _parse_due_date(raw_due: Any, hint_text: str = "") -> str:
    now = datetime.now(timezone.utc)
    if raw_due is not None and str(raw_due).strip():
        s = str(raw_due).strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
            return s
        if "yesterday" in s.lower() or "jana" in s.lower():
            return (now - timedelta(days=1)).strftime("%Y-%m-%d")
        if "tomorrow" in s.lower() or "kesho" in s.lower():
            return (now + timedelta(days=1)).strftime("%Y-%m-%d")
        if "today" in s.lower() or "leo" in s.lower():
            return now.strftime("%Y-%m-%d")
    hint_low = (hint_text or "").lower()
    if "tomorrow" in hint_low or "kesho" in hint_low:
        return (now + timedelta(days=1)).strftime("%Y-%m-%d")
    return now.strftime("%Y-%m-%d")


async def execute_agent_tool(
    user_id: str,
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    *,
    channel: str = "dashboard",
    ctx: Optional[Dict[str, Any]] = None,
    lang: str = "en",
) -> Dict[str, Any]:
    """Execute a validated agentic tool strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    args = dict(arguments or {})
    tool = str(tool_name or "").strip().lower()
    is_sheng = _is_sheng_lang(lang)
    is_sw = (not is_sheng) and _is_sw_lang(lang)

    if not uid:
        return {
            "ok": False,
            "tool_name": tool,
            "status": "rejected",
            "error": "Authenticated user_id is required.",
            "reply": "Authentication is required to execute account actions.",
            "sensors_connected": False,
        }

    if tool not in SUPPORTED_AGENT_TOOLS:
        res = {
            "ok": False,
            "tool_name": tool,
            "status": "rejected",
            "error": f"Unsupported tool: {tool}",
            "reply": f"Unsupported action '{tool}'.",
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool or "unknown",
            arguments_json=args,
            result_json=res,
            status="rejected",
        )
        return res

    # 1. log_inspection
    if tool == "log_inspection":
        hives, apiaries = await _load_user_hives_and_apiaries(uid, ctx)
        hive_ref = args.get("hive_id") or args.get("hive_code") or args.get("hive") or args.get("nickname")
        hive, err = _resolve_hive(hives, str(hive_ref) if hive_ref else None)
        if not hive:
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": err,
                "reply": err,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json=res,
                status="rejected",
                target_table="inspections",
            )
            return res

        resolved_apiary_id = hive.get("apiary_id")
        if args.get("apiary_id") is not None and str(args.get("apiary_id")).strip():
            apiary_obj = _resolve_apiary(apiaries, str(args.get("apiary_id")).strip())
            if not apiary_obj:
                err_msg = "Apiary not found in your account."
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": err_msg,
                    "reply": err_msg,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="inspections",
                )
                return res
            if hive.get("apiary_id") and str(apiary_obj.get("id")) != str(hive.get("apiary_id")):
                err_msg = "Apiary does not match the selected hive."
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": err_msg,
                    "reply": err_msg,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="inspections",
                )
                return res
            resolved_apiary_id = apiary_obj.get("id")

        now_iso = datetime.now(timezone.utc).isoformat()
        insp_date = _parse_due_date(args.get("inspection_date"))
        health_status = str(args.get("health_status") or "healthy").strip()[:64]
        raw_rating = args.get("health_rating")
        try:
            health_rating = max(1, min(5, int(raw_rating))) if raw_rating is not None else (
                5 if health_status.lower() in ("excellent", "strong", "healthy", "good") else 3
            )
        except (TypeError, ValueError):
            health_rating = 4

        varroa_raw = args.get("varroa_mite_count")
        try:
            varroa_cnt = max(0, int(varroa_raw)) if varroa_raw is not None else None
        except (TypeError, ValueError):
            varroa_cnt = None

        record: Dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "hive_id": str(hive["id"]),
            "apiary_id": resolved_apiary_id,
            "inspector_name": args.get("inspector_name") or (ctx.get("user", {}).get("name") if isinstance(ctx, dict) else None),
            "inspection_date": insp_date,
            "health_rating": health_rating,
            "health_status": health_status,
            "queen_seen": bool(args.get("queen_seen")) if "queen_seen" in args else None,
            "eggs_seen": bool(args.get("eggs_seen")) if "eggs_seen" in args else None,
            "queen_cells_seen": bool(args.get("queen_cells_seen")) if "queen_cells_seen" in args else None,
            "temperament": args.get("temperament"),
            "varroa_mite_count": varroa_cnt,
            "notes": str(args.get("notes") or "").strip()[:1000] or None,
            "findings": str(args.get("findings") or args.get("notes") or "").strip()[:1000] or None,
            "actions_taken": args.get("actions_taken"),
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        status_code, db_data = await _sb_write_with_schema_retry("inspections", "POST", record)
        if status_code and status_code < 400 and isinstance(db_data, list) and db_data:
            record = db_data[0]

        hive_label = str(hive.get("hive_code") or hive.get("nickname") or hive.get("id"))
        stored = {**record, "hive_code": hive_label, "sensors_connected": False}
        _MEM_INSPECTIONS.setdefault(uid, []).insert(0, dict(stored))
        _trim_user_list(_MEM_INSPECTIONS, uid)

        reply = (
            f"✅ Ukaguzi umehifadhiwa kwa mzinga *{hive_label}* ({insp_date}): hali={health_status}"
            if is_sw
            else (
                f"✅ Logged inspection for *{hive_label}* ({insp_date}): health={health_status}, "
                f"rating={health_rating}/5"
                + (f", queen_seen={record['queen_seen']}" if record.get("queen_seen") is not None else "")
                + (f", varroa={varroa_cnt}" if varroa_cnt is not None else "")
                + "."
            )
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": stored,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": stored.get("id"), "hive_id": stored.get("hive_id"), "hive_code": hive_label},
            status="executed",
            target_table="inspections",
            target_id=str(stored.get("id") or ""),
        )
        return res

    # 1b. log_harvest
    if tool == "log_harvest":
        raw_qty = (
            args.get("quantity_kg")
            if args.get("quantity_kg") is not None
            else (args.get("weight_kg") if args.get("weight_kg") is not None else args.get("quantity"))
        )
        qty_val = _parse_finite_float(raw_qty)
        if qty_val is None or qty_val <= 0:
            err_msg = (
                "Kiasi cha mavuno (quantity_kg) lazima kiwe nambari chanya (> 0 kg)."
                if is_sw
                else "Harvest quantity_kg must be a positive finite number (> 0)."
            )
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": err_msg,
                "reply": err_msg,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json=res,
                status="rejected",
                target_table="harvests",
            )
            return res

        raw_moist = (
            args.get("moisture_content_percent")
            if args.get("moisture_content_percent") is not None
            else (args.get("moisture_content") if args.get("moisture_content") is not None else args.get("moisture"))
        )
        moisture_val: Optional[float] = None
        if raw_moist is not None and str(raw_moist).strip() != "":
            moisture_val = _parse_finite_float(raw_moist)
            if moisture_val is None or not (10.0 <= moisture_val <= 30.0):
                err_msg = (
                    "Kiwango cha unyevu wa asali lazima kiwe kati ya 10% na 30%."
                    if is_sw
                    else "moisture_content_percent must be between 10 and 30%."
                )
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": err_msg,
                    "reply": err_msg,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="harvests",
                )
                return res
            moisture_val = round(moisture_val, 2)

        hives, apiaries = await _load_user_hives_and_apiaries(uid, ctx)
        hive_ref = str(args.get("hive_id") or args.get("hive_code") or args.get("hive") or "").strip()
        hive_obj: Optional[Dict[str, Any]] = None
        if hive_ref:
            hive_obj, hive_err = _resolve_hive(hives, hive_ref)
            if not hive_obj:
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": hive_err,
                    "reply": hive_err,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="harvests",
                )
                return res

        apiary_ref = str(args.get("apiary_id") or args.get("apiary") or args.get("apiary_name") or "").strip()
        apiary_obj: Optional[Dict[str, Any]] = None
        if apiary_ref:
            apiary_obj = _resolve_apiary(apiaries, apiary_ref)
            if not apiary_obj:
                err_msg = (
                    f"Kiota '{apiary_ref}' hakikupatikana kwenye akaunti yako."
                    if is_sw
                    else f"Apiary '{apiary_ref}' was not found in your account."
                )
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": err_msg,
                    "reply": err_msg,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="harvests",
                )
                return res

        if hive_obj and apiary_obj and hive_obj.get("apiary_id") and str(hive_obj.get("apiary_id")) != str(apiary_obj.get("id")):
            err_msg = (
                "Kiota hakilingani na mzinga uliochaguliwa."
                if is_sw
                else "Apiary does not match the selected hive."
            )
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": err_msg,
                "reply": err_msg,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json=res,
                status="rejected",
                target_table="harvests",
            )
            return res

        if not hive_obj and len(hives) == 1:
            if not apiary_obj or not hives[0].get("apiary_id") or str(hives[0].get("apiary_id")) == str(apiary_obj.get("id")):
                hive_obj = hives[0]

        resolved_apiary_id = (
            apiary_obj.get("id")
            if apiary_obj
            else (hive_obj.get("apiary_id") if hive_obj else None)
        )
        qty_clean = round(qty_val, 2)
        left_for_bees_kg = qty_clean
        harvest_date = _parse_due_date(args.get("harvest_date") or args.get("date"))
        nectar_source = str(args.get("nectar_source") or args.get("floral_source") or "").strip()[:120] or None
        honey_type = str(args.get("honey_type") or nectar_source or "Raw Multifloral").strip()[:120]
        notes_val = str(args.get("notes") or "").strip()[:1000] or None
        now_iso = datetime.now(timezone.utc).isoformat()

        db_record: Dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "hive_id": str(hive_obj["id"]) if hive_obj else None,
            "apiary_id": resolved_apiary_id,
            "harvest_date": harvest_date,
            "date": harvest_date,
            "quantity_kg": qty_clean,
            "weight_kg": qty_clean,
            "quantity_left_for_bees_kg": left_for_bees_kg,
            "moisture_content": moisture_val,
            "honey_type": honey_type,
            "floral_source": nectar_source or honey_type,
            "notes": notes_val,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        status_code, db_data = await _sb_write_with_schema_retry("harvests", "POST", db_record)
        if status_code and status_code < 400 and isinstance(db_data, list) and db_data:
            db_record = db_data[0]

        hive_label = (
            str(hive_obj.get("hive_code") or hive_obj.get("nickname") or hive_obj.get("id"))
            if hive_obj
            else None
        )
        stored = {
            **db_record,
            "quantity_kg": qty_clean,
            "left_for_bees_kg": left_for_bees_kg,
            "quantity_left_for_bees_kg": left_for_bees_kg,
            "moisture_content_percent": moisture_val,
            "nectar_source": nectar_source or honey_type,
            "hive_code": hive_label,
            "sensors_connected": False,
        }
        _MEM_HARVESTS.setdefault(uid, []).insert(0, dict(stored))
        _trim_user_list(_MEM_HARVESTS, uid)

        hive_part_sw = f" kutoka *{hive_label}*" if hive_label else ""
        hive_part_en = f" from *{hive_label}*" if hive_label else ""
        moist_part_sw = f", unyevu {moisture_val}%" if moisture_val is not None else ""
        moist_part_en = f", moisture {moisture_val}%" if moisture_val is not None else ""
        reply = (
            f"🍯 Mavuno yamehifadhiwa{hive_part_sw} ({harvest_date}): *{qty_clean:.2f} kg* ({honey_type}{moist_part_sw}). "
            f"Kanuni ya 50/50: *{left_for_bees_kg:.2f} kg* imeachiwa nyuki."
            if is_sw
            else f"🍯 Logged harvest{hive_part_en} ({harvest_date}): *{qty_clean:.2f} kg* ({honey_type}{moist_part_en}). "
            f"50/50 Ethical Rule: *{left_for_bees_kg:.2f} kg* left for bees."
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": stored,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={
                "id": stored.get("id"),
                "quantity_kg": qty_clean,
                "left_for_bees_kg": left_for_bees_kg,
                "hive_id": stored.get("hive_id"),
            },
            status="executed",
            target_table="harvests",
            target_id=str(stored.get("id") or ""),
        )
        return res

    # 1c. query_hourly_report
    if tool == "query_hourly_report":
        raw_hour = args.get("hour")
        target_hour: Optional[int] = None
        if raw_hour is not None and str(raw_hour).strip() != "":
            target_hour = _parse_hour_token(raw_hour)
            if target_hour is None:
                err_msg = (
                    f"Saa '{raw_hour}' haijatambulika. Tumia mfano '13:00' au '1pm'."
                    if is_sw
                    else f"Invalid hour '{raw_hour}'. Use formats like '13:00', '1pm', or '13'."
                )
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": err_msg,
                    "reply": err_msg,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="user_hourly_hive_datapoints",
                )
                return res

        raw_date = args.get("report_date")
        target_date = _parse_due_date(raw_date) if (raw_date is not None and str(raw_date).strip()) else None

        sb_url, sb_key = _sb_creds()
        hourly_rows: List[Dict[str, Any]] = []
        if sb_url and sb_key:
            q_uid = quote(uid, safe="")
            hourly_rows = await _sb_get_rows(
                f"user_hourly_hive_datapoints?user_id=eq.{q_uid}&order=observed_hour.desc&limit=48"
            )
        if not hourly_rows and isinstance(ctx, dict):
            ctx_rows = ctx.get("hourlyRows") or ctx.get("userHourlyDataPoints")
            if isinstance(ctx_rows, list):
                hourly_rows = [dict(r) for r in ctx_rows if isinstance(r, dict)]

        matching_rows = list(hourly_rows)
        if target_date:
            matching_rows = [
                r
                for r in matching_rows
                if str(r.get("report_date") or r.get("observed_hour") or "")[:10] == target_date
            ]
        if target_hour is not None:
            matching_rows = [
                r for r in matching_rows if _extract_row_hour(r.get("observed_hour")) == target_hour
            ]

        hourly_summary = ctx.get("hourlySummary") if isinstance(ctx, dict) and isinstance(ctx.get("hourlySummary"), dict) else {}
        summary_count = int(hourly_summary.get("hourlyPointsCount") or 0) if hourly_summary else 0
        summary_hr = _extract_row_hour(hourly_summary.get("latestObservedHour")) if hourly_summary else None

        if matching_rows:
            latest = matching_rows[0]
            measurements_per_row = max(1, sum(1 for k in _HOURLY_TELEMETRY_KEYS if latest.get(k) is not None))
            total_datapoints = len(matching_rows) * measurements_per_row
            obs_hr = str(latest.get("observed_hour") or (f"{target_hour:02d}:00" if target_hour is not None else "Latest"))
            temp_c = latest.get("temp_c")
            rh_pct = latest.get("humidity_pct")
            wind_kph = latest.get("wind_10m_kph")
            rain_mm = latest.get("precip_mm")
            pressure_msl_hpa = latest.get("pressure_msl_hpa")
            surface_pressure_hpa = latest.get("surface_pressure_hpa")
            if pressure_msl_hpa is None and hourly_summary:
                pressure_msl_hpa = hourly_summary.get("latestPressureMslHpa")
            if surface_pressure_hpa is None and hourly_summary:
                surface_pressure_hpa = hourly_summary.get("latestSurfacePressureHpa")
            pressure_atm = (
                hourly_summary.get("latestPressureAtm")
                if hourly_summary.get("latestPressureAtm") is not None
                else (
                    pressure_msl_hpa
                    if (isinstance(pressure_msl_hpa, (int, float)) and float(pressure_msl_hpa) < 50)
                    else (
                        round(float(pressure_msl_hpa) / 1013.25, 2)
                        if isinstance(pressure_msl_hpa, (int, float))
                        else None
                    )
                )
            )
            vpd_kpa = latest.get("vpd_kpa")
            soil_m = latest.get("soil_moisture_0_to_1")
            aqi = latest.get("us_aqi")
            ndvi = latest.get("ndvi_forage_1500m")
            verdict = latest.get("flight_verdict") or "N/A"
        elif summary_count > 0 and (
            target_hour is None or summary_hr is None or summary_hr == target_hour
        ):
            measurements_per_row = max(
                1,
                sum(
                    1
                    for k in (
                        "latestTempC",
                        "latestHumidityPct",
                        "latestWindKph",
                        "latestPrecipMm",
                        "latestPressureMslHpa",
                        "latestSurfacePressureHpa",
                        "latestVpdKpa",
                        "latestSoilMoisture",
                        "latestUsAqi",
                        "latestNdviForage1500m",
                        "latestFlightVerdict",
                    )
                    if hourly_summary.get(k) is not None
                ),
            )
            total_datapoints = summary_count * measurements_per_row
            obs_hr = str(hourly_summary.get("latestObservedHour") or "Latest")
            temp_c = hourly_summary.get("latestTempC")
            rh_pct = hourly_summary.get("latestHumidityPct")
            wind_kph = hourly_summary.get("latestWindKph")
            rain_mm = hourly_summary.get("latestPrecipMm")
            pressure_msl_hpa = hourly_summary.get("latestPressureMslHpa")
            surface_pressure_hpa = hourly_summary.get("latestSurfacePressureHpa")
            pressure_atm = (
                hourly_summary.get("latestPressureAtm")
                if hourly_summary.get("latestPressureAtm") is not None
                else (
                    pressure_msl_hpa
                    if (isinstance(pressure_msl_hpa, (int, float)) and float(pressure_msl_hpa) < 50)
                    else (
                        round(float(pressure_msl_hpa) / 1013.25, 2)
                        if isinstance(pressure_msl_hpa, (int, float))
                        else None
                    )
                )
            )
            vpd_kpa = hourly_summary.get("latestVpdKpa")
            soil_m = hourly_summary.get("latestSoilMoisture")
            aqi = hourly_summary.get("latestUsAqi")
            ndvi = hourly_summary.get("latestNdviForage1500m")
            verdict = hourly_summary.get("latestFlightVerdict") or "N/A"
        else:
            hour_lbl = f" ({target_hour:02d}:00 UTC)" if target_hour is not None else ""
            date_lbl = f" [{target_date}]" if target_date else ""
            reply = (
                f"⏱️ Hakuna data ya saa iliyorekodiwa bado{date_lbl}{hour_lbl}. Fungua dashibodi au pakia nukta za hali ya hewa/setilaiti za saa."
                if is_sw
                else f"⏱️ No hourly data points recorded yet{date_lbl}{hour_lbl}. Sync weather/satellite hourly ingestion in your dashboard first."
            )
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": {
                    "rows_matched": 0,
                    "total_datapoints": 0,
                    "requested_hour": target_hour,
                    "report_date": target_date,
                },
                "reply": reply,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json=res["result"],
                status="executed",
                target_table="user_hourly_hive_datapoints",
            )
            return res

        def _fmt(val: Any, suffix: str = "") -> str:
            return f"{val}{suffix}" if val is not None else "N/A"

        def _fmt_p() -> str:
            if pressure_atm is not None:
                atm_s = (
                    f"{int(pressure_atm)} ({pressure_atm:.2f} atm)"
                    if float(pressure_atm) == int(float(pressure_atm)) and isinstance(pressure_msl_hpa, (int, float)) and float(pressure_msl_hpa) >= 50
                    else (
                        f"{int(pressure_atm)} atm"
                        if float(pressure_atm) == int(float(pressure_atm))
                        else f"{float(pressure_atm):.2f} atm"
                    )
                )
                if isinstance(pressure_msl_hpa, (int, float)) and float(pressure_msl_hpa) >= 50:
                    return f"{atm_s} / {round(float(pressure_msl_hpa))} hPa MSL"
                return atm_s
            if pressure_msl_hpa is not None:
                return f"{pressure_msl_hpa} hPa" if float(pressure_msl_hpa) >= 50 else f"{pressure_msl_hpa}"
            return "N/A"

        pressure_disp = _fmt_p()
        if is_sw:
            reply = (
                f"⏱️ *Ripoti ya Saa ya CEBA* ({obs_hr})\n"
                f"• *Nukta za data*: {total_datapoints} (rekodi {len(matching_rows) or summary_count})\n"
                f"• *Joto / Unyevu (RH)*: {_fmt(temp_c, '°C')} | {_fmt(rh_pct, '%')}\n"
                f"• *Upepo / Mvua / VPD*: {_fmt(wind_kph, ' km/h')} | {_fmt(rain_mm, ' mm')} | {_fmt(vpd_kpa, ' kPa')}\n"
                f"• *Shinikizo la Hewa (Pressure)*: {pressure_disp}\n"
                f"• *Unyevu wa Udongo / AQI*: {_fmt(soil_m)} | {_fmt(aqi)}\n"
                f"• *Sentinel-2 NDVI (1.5km) / Kuruka*: {_fmt(ndvi)} | *{str(verdict).upper()}*\n"
                "• *Sensor za IoT*: Hazijaunganishwa bado."
            )
        else:
            reply = (
                f"⏱️ *CEBA Hourly Report* ({obs_hr})\n"
                f"• *Total data points*: {total_datapoints} ({len(matching_rows) or summary_count} hourly rows)\n"
                f"• *Temp / RH*: {_fmt(temp_c, '°C')} | {_fmt(rh_pct, '%')}\n"
                f"• *Wind / Rain / VPD*: {_fmt(wind_kph, ' km/h')} | {_fmt(rain_mm, ' mm')} | {_fmt(vpd_kpa, ' kPa')}\n"
                f"• *Pressure*: {pressure_disp}\n"
                f"• *Soil Moisture / AQI*: {_fmt(soil_m)} | {_fmt(aqi)}\n"
                f"• *Sentinel-2 NDVI (1.5km) / Flight*: {_fmt(ndvi)} | *{str(verdict).upper()}*\n"
                "• *IoT Hardware Sensors*: Not linked yet."
            )

        res_payload = {
            "rows_matched": len(matching_rows) or summary_count,
            "measurements_per_row": measurements_per_row,
            "total_datapoints": total_datapoints,
            "observed_hour": obs_hr,
            "temp_c": temp_c,
            "humidity_pct": rh_pct,
            "wind_10m_kph": wind_kph,
            "precip_mm": rain_mm,
            "pressure_msl_hpa": pressure_msl_hpa,
            "surface_pressure_hpa": surface_pressure_hpa,
            "pressure_atm": pressure_atm,
            "vpd_kpa": vpd_kpa,
            "soil_moisture_0_to_1": soil_m,
            "us_aqi": aqi,
            "ndvi_forage_1500m": ndvi,
            "flight_verdict": verdict,
        }
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": res_payload,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"rows_matched": res_payload["rows_matched"], "total_datapoints": total_datapoints},
            status="executed",
            target_table="user_hourly_hive_datapoints",
        )
        return res

    # 2. add_note
    if tool == "add_note":
        content = str(args.get("content") or args.get("note") or args.get("text") or "").strip()
        if not content:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="Note content is required.",
                reply="Please provide note text to save.",
                target_table="notes",
            )
        hives, apiaries = await _load_user_hives_and_apiaries(uid, ctx)
        apiary_ref = str(args.get("apiary_id") or args.get("apiary") or args.get("apiary_name") or "").strip()
        apiary_obj = None
        if apiary_ref:
            apiary_obj = _resolve_apiary(apiaries, apiary_ref)
            if not apiary_obj:
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": f"Apiary '{apiary_ref}' not found in your account.",
                    "reply": f"Apiary '{apiary_ref}' was not found in your account.",
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="notes",
                )
                return res

        hive_ref = str(args.get("hive_id") or args.get("hive_code") or args.get("hive") or "").strip()
        hive_obj = None
        if hive_ref:
            hive_obj, hive_err = _resolve_hive(hives, hive_ref)
            if not hive_obj:
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": hive_err,
                    "reply": hive_err,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="notes",
                )
                return res

        now_iso = datetime.now(timezone.utc).isoformat()
        title = str(args.get("title") or (apiary_obj.get("name") if apiary_obj else "Field Note")).strip()[:160]
        record = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "apiary_id": apiary_obj.get("id") if apiary_obj else (hive_obj.get("apiary_id") if hive_obj else None),
            "hive_id": hive_obj.get("id") if hive_obj else None,
            "title": title,
            "content": content[:2000],
            "category": str(args.get("category") or "general").strip()[:64],
            "priority": str(args.get("priority") or "medium").strip().lower()[:32],
            "note_date": now_iso,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        status_code, db_data = await _sb_write_with_schema_retry("notes", "POST", record)
        if status_code and status_code < 400 and isinstance(db_data, list) and db_data:
            record = db_data[0]
        _MEM_NOTES.setdefault(uid, []).insert(0, dict(record))
        _trim_user_list(_MEM_NOTES, uid)

        reply = (
            f"📝 Kidokezo kimehifadhiwa (*{title}*): {content[:120]}"
            if is_sw
            else f"📝 Saved note (*{title}*): {content[:160]}"
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": record,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": record.get("id"), "title": title},
            status="executed",
            target_table="notes",
            target_id=str(record.get("id") or ""),
        )
        return res

    # 3. create_task
    if tool == "create_task":
        title = str(args.get("title") or args.get("task") or "").strip()
        if not title:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="Task title is required.",
                reply="Please provide a task title.",
                target_table="tasks",
            )
        hives, apiaries = await _load_user_hives_and_apiaries(uid, ctx)
        apiary_ref = str(args.get("apiary_id") or args.get("apiary") or args.get("apiary_name") or "").strip()
        apiary_obj = None
        if apiary_ref:
            apiary_obj = _resolve_apiary(apiaries, apiary_ref)
            if not apiary_obj:
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": f"Apiary '{apiary_ref}' not found in your account.",
                    "reply": f"Apiary '{apiary_ref}' was not found in your account.",
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="tasks",
                )
                return res

        hive_ref = str(args.get("hive_id") or args.get("hive_code") or args.get("hive") or "").strip()
        hive_obj = None
        if hive_ref:
            hive_obj, hive_err = _resolve_hive(hives, hive_ref)
            if not hive_obj:
                res = {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": hive_err,
                    "reply": hive_err,
                    "sensors_connected": False,
                }
                await _record_action_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    result_json=res,
                    status="rejected",
                    target_table="tasks",
                )
                return res

        due_date = _parse_due_date(args.get("due_date"), hint_text=f"{title} {args.get('description', '')}")
        now_iso = datetime.now(timezone.utc).isoformat()
        priority = str(args.get("priority") or "medium").strip().lower()
        if priority not in ("low", "medium", "high", "urgent"):
            priority = "medium"

        record = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "hive_id": hive_obj.get("id") if hive_obj else None,
            "apiary_id": apiary_obj.get("id") if apiary_obj else (hive_obj.get("apiary_id") if hive_obj else None),
            "title": title[:240],
            "description": str(args.get("description") or "").strip()[:1000] or None,
            "due_date": due_date,
            "status": "pending",
            "priority": priority,
            "category": str(args.get("category") or "apiary").strip()[:64],
            "is_completed": False,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        status_code, db_data = await _sb_write_with_schema_retry("tasks", "POST", record)
        if status_code and status_code < 400 and isinstance(db_data, list) and db_data:
            record = db_data[0]
        _MEM_TASKS.setdefault(uid, []).insert(0, dict(record))
        _trim_user_list(_MEM_TASKS, uid)

        reply = (
            f"✅ Kazi imeongezwa: *{record['title']}* (tarehe: {due_date})."
            if is_sw
            else f"✅ Created task: *{record['title']}* (due {due_date}, priority: {priority})."
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": record,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": record.get("id"), "title": record["title"], "due_date": due_date},
            status="executed",
            target_table="tasks",
            target_id=str(record.get("id") or ""),
        )
        return res

    # 4. complete_task
    if tool == "complete_task":
        task_id = str(args.get("task_id") or "").strip()
        title_query = str(args.get("title") or args.get("query") or "").strip().lower()
        now_iso = datetime.now(timezone.utc).isoformat()
        patch = {
            "status": "completed",
            "is_completed": True,
            "completed_at": now_iso,
            "updated_at": now_iso,
        }

        matched_task: Optional[Dict[str, Any]] = None
        sb_url, sb_key = _sb_creds()
        if sb_url and sb_key:
            q_uid = quote(uid, safe="")
            if task_id:
                rows = await _sb_get_rows(f"tasks?id=eq.{quote(task_id, safe='')}&user_id=eq.{q_uid}&limit=1")
                if rows:
                    matched_task = rows[0]
            elif title_query:
                rows = await _sb_get_rows(f"tasks?user_id=eq.{q_uid}&is_completed=eq.false&order=created_at.desc&limit=50")
                matched_task = next(
                    (r for r in rows if title_query in str(r.get("title") or "").lower()),
                    None,
                )
            if matched_task:
                sc, db_data = await _sb_write_with_schema_retry(
                    f"tasks?id=eq.{quote(str(matched_task['id']), safe='')}&user_id=eq.{q_uid}",
                    "PATCH",
                    patch,
                )
                if sc and sc < 400 and isinstance(db_data, list) and db_data:
                    matched_task = db_data[0]
                else:
                    matched_task = {**matched_task, **patch}

        for idx, t in enumerate(_MEM_TASKS.get(uid, [])):
            if (task_id and str(t.get("id") or "") == task_id) or (
                title_query and title_query in str(t.get("title") or "").lower() and not t.get("is_completed")
            ):
                updated_t = {**t, **patch}
                _MEM_TASKS[uid][idx] = updated_t
                if matched_task is None:
                    matched_task = dict(updated_t)
                break

        if not matched_task:
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": "No matching pending task found.",
                "reply": "Could not find a matching pending task to complete.",
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json=res,
                status="rejected",
                target_table="tasks",
            )
            return res

        reply = (
            f"✅ Kazi imekamilishwa: *{matched_task.get('title')}*."
            if is_sw
            else f"✅ Completed task: *{matched_task.get('title')}*."
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": matched_task,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": matched_task.get("id"), "title": matched_task.get("title")},
            status="executed",
            target_table="tasks",
            target_id=str(matched_task.get("id") or ""),
        )
        return res

    # 5. update_preferences
    if tool == "update_preferences":
        allowed_fields = (
            "preferred_language",
            "timezone",
            "daily_briefing_hour",
            "daily_briefing_enabled",
            "weather_alerts_enabled",
            "hive_alerts_enabled",
            "hourly_report_enabled",
            "quiet_hours_start",
            "quiet_hours_end",
            "proactive_enabled",
            "enabled",
            "ceba_chat_enabled",
            "voice_reply_enabled",
        )
        pref_patch: Dict[str, Any] = {}
        for f in allowed_fields:
            if f in args and args[f] is not None:
                pref_patch[f] = args[f]
        if "preferred_language" in pref_patch:
            pl = str(pref_patch["preferred_language"]).strip().lower()
            if pl in ("sheng", "ke-sheng", "kenyan_sheng") or pl.startswith("sheng"):
                pref_patch["preferred_language"] = "sheng"
            elif pl.startswith("sw") or pl.startswith("kisw"):
                pref_patch["preferred_language"] = "sw"
            elif pl.startswith("en"):
                pref_patch["preferred_language"] = "en"
            else:
                pref_patch["preferred_language"] = "auto"
        if "voice_reply_enabled" in pref_patch:
            pref_patch["voice_reply_enabled"] = _coerce_bool(pref_patch["voice_reply_enabled"])
        if "timezone" in pref_patch:
            valid_tz = validate_timezone_name(pref_patch["timezone"])
            if not valid_tz:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="Invalid IANA timezone.",
                    reply="Invalid IANA timezone.",
                    target_table="ceba_channel_bindings",
                )
            pref_patch["timezone"] = valid_tz
        if "daily_briefing_hour" in pref_patch:
            raw_hr = pref_patch["daily_briefing_hour"]
            if isinstance(raw_hr, bool):
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="daily_briefing_hour must be an integer between 0 and 23.",
                    reply="daily_briefing_hour must be an integer between 0 and 23.",
                    target_table="ceba_channel_bindings",
                )
            try:
                hr_val = int(raw_hr)
            except (TypeError, ValueError):
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="daily_briefing_hour must be an integer between 0 and 23.",
                    reply="daily_briefing_hour must be an integer between 0 and 23.",
                    target_table="ceba_channel_bindings",
                )
            if not (0 <= hr_val <= 23):
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="daily_briefing_hour must be between 0 and 23.",
                    reply="daily_briefing_hour must be between 0 and 23.",
                    target_table="ceba_channel_bindings",
                )
            pref_patch["daily_briefing_hour"] = hr_val
        for qf in ("quiet_hours_start", "quiet_hours_end"):
            if qf in pref_patch and pref_patch[qf] is not None:
                raw_q = pref_patch[qf]
                if raw_q == "":
                    pref_patch[qf] = None
                    continue
                if isinstance(raw_q, bool):
                    return await _reject_and_log(
                        user_id=uid,
                        channel=channel,
                        tool_name=tool,
                        arguments_json=args,
                        error=f"{qf} must be an integer between 0 and 23.",
                        reply=f"{qf} must be an integer between 0 and 23.",
                        target_table="ceba_channel_bindings",
                    )
                try:
                    q_val = int(raw_q)
                except (TypeError, ValueError):
                    return await _reject_and_log(
                        user_id=uid,
                        channel=channel,
                        tool_name=tool,
                        arguments_json=args,
                        error=f"{qf} must be an integer between 0 and 23.",
                        reply=f"{qf} must be an integer between 0 and 23.",
                        target_table="ceba_channel_bindings",
                    )
                if not (0 <= q_val <= 23):
                    return await _reject_and_log(
                        user_id=uid,
                        channel=channel,
                        tool_name=tool,
                        arguments_json=args,
                        error=f"{qf} must be between 0 and 23.",
                        reply=f"{qf} must be between 0 and 23.",
                        target_table="ceba_channel_bindings",
                    )
                pref_patch[qf] = q_val

        if not pref_patch:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="No valid preference fields provided.",
                reply="Specify at least one preference to update.",
                target_table="ceba_channel_bindings",
            )

        target_ch = str(args.get("channel") or channel or "whatsapp").strip().lower()
        if target_ch not in ("whatsapp", "sms", "telegram", "imessage"):
            target_ch = "whatsapp"

        try:
            from api._messaging_channels import update_user_channel_preferences
            from api._whatsapp_ceba import _upsert_user_settings
        except ImportError:
            from _messaging_channels import update_user_channel_preferences  # type: ignore
            from _whatsapp_ceba import _upsert_user_settings  # type: ignore

        updated_bindings = await update_user_channel_preferences(uid, pref_patch, channel=args.get("channel"))
        if target_ch == "whatsapp" or args.get("channel") is None:
            wa_patch = {k: v for k, v in pref_patch.items() if k != "proactive_enabled"}
            if wa_patch:
                await _upsert_user_settings(uid, wa_patch)

        summary = ", ".join(f"{k}={v}" for k, v in pref_patch.items())
        reply = (
            f"⚙️ Mipangilio imesasishwa ({summary})."
            if is_sw
            else f"⚙️ Updated messaging preferences ({summary})."
        )
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": {"updated": pref_patch, "bindings": updated_bindings},
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json=pref_patch,
            status="executed",
            target_table="ceba_channel_bindings",
        )
        return res

    # 6. manage_recipe
    if tool == "manage_recipe":
        action = str(args.get("action") or "list").strip().lower()
        if action == "list":
            recipes = await list_recipes(uid)
            if not recipes:
                reply = "You have no active CEBA automations yet. Try: *create recipe: alert me if wind > 25 km/h*."
            else:
                lines = [
                    f"• *{r.get('name')}* ({'ON' if r.get('enabled', True) else 'PAUSED'}) — {r.get('trigger_type')}"
                    for r in recipes[:10]
                ]
                reply = "⚡ *Your CEBA Recipes:*\n" + "\n".join(lines)
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": {"recipes": recipes},
                "reply": reply,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"count": len(recipes)},
                status="executed",
                target_table="ceba_automations",
            )
            return res

        if action == "create":
            slug = str(args.get("preset_slug") or args.get("slug") or "").strip()
            rule = str(args.get("natural_language_rule") or args.get("rule") or args.get("name") or "").strip()
            if slug:
                try:
                    created = await install_preset_recipe(uid, slug, overrides=args.get("overrides") or {})
                except ValueError as exc:
                    return {
                        "ok": False,
                        "tool_name": tool,
                        "status": "rejected",
                        "error": str(exc),
                        "reply": str(exc),
                        "sensors_connected": False,
                    }
            elif rule:
                try:
                    created = await create_recipe(
                        uid,
                        {
                            "natural_language_rule": rule,
                            "channel_preference": args.get("channel_preference") or "auto",
                        },
                    )
                except ValueError as exc:
                    return {
                        "ok": False,
                        "tool_name": tool,
                        "status": "rejected",
                        "error": str(exc),
                        "reply": str(exc),
                        "sensors_connected": False,
                    }
            else:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="Provide preset_slug or natural_language_rule.",
                    reply="Specify a recipe preset or natural-language rule to create.",
                    target_table="ceba_automations",
                )
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": created,
                "reply": f"⚡ Created CEBA recipe *{created['name']}* (trigger: {created['trigger_type']}, enabled: {created['enabled']}).",
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"id": created.get("id"), "name": created.get("name")},
                status="executed",
                target_table="ceba_automations",
                target_id=str(created.get("id") or ""),
            )
            return res

        if action in ("pause", "resume", "delete"):
            target_ref = str(args.get("recipe_id") or args.get("name") or args.get("query") or "").strip()
            recipes = await list_recipes(uid)
            matched = next(
                (
                    r
                    for r in recipes
                    if str(r.get("id") or "") == target_ref
                    or str(r.get("slug") or "").lower() == target_ref.lower()
                    or (target_ref and target_ref.lower() in str(r.get("name") or "").lower())
                ),
                None,
            )
            if not matched:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error=f"Recipe '{target_ref}' not found.",
                    reply=f"Could not find recipe '{target_ref}'.",
                    target_table="ceba_automations",
                )
            rid = str(matched["id"])
            if action == "delete":
                await delete_recipe(uid, rid)
                reply = f"🗑️ Deleted recipe *{matched.get('name')}*."
                out_obj: Any = {"deleted": True, "id": rid}
            else:
                enabled_val = action == "resume"
                out_obj = await update_recipe(uid, rid, {"enabled": enabled_val})
                reply = f"⚡ Recipe *{matched.get('name')}* is now *{'enabled' if enabled_val else 'paused'}*."
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": out_obj,
                "reply": reply,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"id": rid, "action": action},
                status="executed",
                target_table="ceba_automations",
                target_id=rid,
            )
            return res

        return await _reject_and_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            error=f"Unsupported recipe action: {action}",
            reply=f"Unsupported recipe action '{action}'. Use list, create, pause, resume, or delete.",
            target_table="ceba_automations",
        )

    # 7. manage_memory
    if tool == "manage_memory":
        action = str(args.get("action") or "save").strip().lower()
        if action == "list":
            mems = await list_memories(uid, limit=30)
            if not mems:
                reply = "🧠 I don't have any saved memories for your account yet. Tell me *Remember that ...* anytime!"
            else:
                lines = [f"• *({m.get('category')})* {m.get('content')}" for m in mems[:10]]
                reply = "🧠 *Saved CEBA Memories:*\n" + "\n".join(lines)
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": {"memories": mems},
                "reply": reply,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"count": len(mems)},
                status="executed",
                target_table="ceba_memories",
            )
            return res

        if action == "forget":
            target = str(args.get("memory_id") or args.get("memory_key") or args.get("query") or "").strip()
            if not target:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="Provide a memory key, id, or phrase to forget.",
                    reply="Tell me which memory you want me to forget.",
                    target_table="ceba_memories",
                )
            deleted = await delete_memory(uid, target)
            if not deleted:
                mems = await list_memories(uid, limit=50)
                t_low = target.lower()
                match_m = next(
                    (
                        m
                        for m in mems
                        if t_low in str(m.get("content") or "").lower()
                        or t_low in str(m.get("memory_key") or "").lower()
                    ),
                    None,
                )
                if match_m:
                    deleted = await delete_memory(uid, str(match_m.get("id") or match_m.get("memory_key")))
            if not deleted:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="Matching memory not found.",
                    reply=f"No saved memory matched '{target}'.",
                    target_table="ceba_memories",
                )
            res = {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": {"deleted": True, "target": target},
                "reply": f"🧠 Forgot memory matching '{target}'.",
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"deleted": True, "target": target},
                status="executed",
                target_table="ceba_memories",
            )
            return res

        # save
        content = str(args.get("content") or args.get("fact") or "").strip()
        if not content:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="Memory content is required.",
                reply="Tell me what you want me to remember.",
                target_table="ceba_memories",
            )
        mem_key = str(args.get("memory_key") or "").strip()
        if contains_sensitive_secret(content) or contains_sensitive_secret(mem_key):
            err_msg = "Cannot store sensitive tokens, passwords, or API keys in CEBA memory."
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": err_msg,
                "reply": err_msg,
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json={"action": "save", "redacted": True},
                result_json=res,
                status="rejected",
                target_table="ceba_memories",
            )
            return res
        if not mem_key:
            slug = re.sub(r"[^a-z0-9]+", "_", content.lower()).strip("_")[:48]
            mem_key = f"mem_{slug}" if slug else f"mem_{uuid.uuid4().hex[:8]}"
        cat = clamp_memory_category(args.get("category"))
        try:
            saved = await upsert_memory(
                uid,
                memory_key=mem_key,
                content=content,
                category=cat,
                source_channel=channel,
                is_pinned=bool(args.get("is_pinned", True)),
            )
        except ValueError as exc:
            res = {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": str(exc),
                "reply": str(exc),
                "sensors_connected": False,
            }
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json={"action": "save", "redacted": True},
                result_json=res,
                status="rejected",
                target_table="ceba_memories",
            )
            return res
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": saved,
            "reply": (
                f"🧠 Nimekumbuka ({saved['category']}): {saved['content']}"
                if is_sw
                else f"🧠 Remembered ({saved['category']}): {saved['content']}"
            ),
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": saved.get("id"), "memory_key": saved.get("memory_key"), "category": saved.get("category")},
            status="executed",
            target_table="ceba_memories",
            target_id=str(saved.get("id") or ""),
        )
        return res

    # 8. get_hive_status
    if tool == "get_hive_status":
        hives, apiaries = await _load_user_hives_and_apiaries(uid, ctx)
        hive_ref = (
            args.get("hive_name")
            or args.get("hive_code")
            or args.get("hive_id")
            or args.get("hive")
            or args.get("nickname")
        )
        matched_hives: List[Dict[str, Any]]
        if hive_ref is not None and str(hive_ref).strip():
            resolved_h, err = _resolve_hive(hives, str(hive_ref))
            if not resolved_h:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error=err or f"Hive '{hive_ref}' not found.",
                    reply=err or f"Hive '{hive_ref}' was not found in your account.",
                    target_table="hives",
                )
            matched_hives = [resolved_h]
        else:
            matched_hives = list(hives)

        # Load inspections from ctx, Supabase (if configured), and bounded in-memory store
        inspections: List[Dict[str, Any]] = []
        seen_insp_ids: set[str] = set()
        if isinstance(ctx, dict) and isinstance(ctx.get("recentInspections"), list):
            for row in ctx["recentInspections"]:
                if isinstance(row, dict):
                    rid = str(row.get("id") or "")
                    if not rid or rid not in seen_insp_ids:
                        if rid:
                            seen_insp_ids.add(rid)
                        inspections.append(dict(row))
        sb_url, sb_key = _sb_creds()
        if sb_url and sb_key and not inspections:
            sb_insps = await _sb_get_rows(
                f"inspections?user_id=eq.{quote(uid, safe='')}&order=inspection_date.desc&limit=20"
            )
            for row in sb_insps:
                rid = str(row.get("id") or "")
                if not rid or rid not in seen_insp_ids:
                    if rid:
                        seen_insp_ids.add(rid)
                    inspections.append(dict(row))
        for row in _MEM_INSPECTIONS.get(uid, []):
            rid = str(row.get("id") or "")
            if not rid or rid not in seen_insp_ids:
                if rid:
                    seen_insp_ids.add(rid)
                inspections.append(dict(row))

        matched_ids = {str(h.get("id") or "") for h in matched_hives if h.get("id")}
        relevant_inspections = (
            [i for i in inspections if str(i.get("hive_id") or "") in matched_ids]
            if (hive_ref and matched_ids)
            else inspections
        )[:10]

        latest_by_hive: Dict[str, Dict[str, Any]] = {}
        for insp in relevant_inspections:
            hid = str(insp.get("hive_id") or "")
            if hid and hid not in latest_by_hive:
                latest_by_hive[hid] = insp

        # Recent FrameSense & EdgeSound diagnostics if present in context (never fabricate)
        framesense_diags: List[Dict[str, Any]] = []
        edgesound_diags: List[Dict[str, Any]] = []
        if isinstance(ctx, dict):
            for key in ("recentVisionAnalyses", "framesense_diagnostics", "frameSenseDiagnostics"):
                val = ctx.get(key)
                if isinstance(val, list):
                    framesense_diags.extend([dict(x) for x in val if isinstance(x, dict)])
            if isinstance(ctx.get("beeVisionReport"), dict):
                framesense_diags.insert(0, dict(ctx["beeVisionReport"]))

            for key in ("recentSoundAnalyses", "edgesound_diagnostics", "edgeSoundDiagnostics"):
                val = ctx.get(key)
                if isinstance(val, list):
                    edgesound_diags.extend([dict(x) for x in val if isinstance(x, dict)])
            if isinstance(ctx.get("beeSoundReport"), dict):
                edgesound_diags.insert(0, dict(ctx["beeSoundReport"]))

        # Live weather & NDVI summary from context or Supabase hourly datapoints
        wx_map = ctx.get("weatherByApiary") if isinstance(ctx, dict) and isinstance(ctx.get("weatherByApiary"), dict) else {}
        wx_entry: Dict[str, Any] = next(iter(wx_map.values()), {}) if wx_map else {}
        hourly = ctx.get("hourlySummary") if isinstance(ctx, dict) and isinstance(ctx.get("hourlySummary"), dict) else {}
        if not hourly and sb_url and sb_key:
            hr_rows = await _sb_get_rows(
                f"user_hourly_hive_datapoints?user_id=eq.{quote(uid, safe='')}&order=observed_hour.desc&limit=1"
            )
            if hr_rows:
                lh = hr_rows[0]
                p_msl = lh.get("pressure_msl_hpa")
                p_atm = (
                    p_msl
                    if (isinstance(p_msl, (int, float)) and float(p_msl) < 50)
                    else (round(float(p_msl) / 1013.25, 2) if isinstance(p_msl, (int, float)) else None)
                )
                hourly = {
                    "latestObservedHour": lh.get("observed_hour"),
                    "latestTempC": lh.get("temp_c"),
                    "latestHumidityPct": lh.get("humidity_pct"),
                    "latestWindKph": lh.get("wind_10m_kph"),
                    "latestPrecipMm": lh.get("precip_mm"),
                    "latestPressureMslHpa": p_msl,
                    "latestSurfacePressureHpa": lh.get("surface_pressure_hpa"),
                    "latestPressureAtm": p_atm,
                    "latestFlightVerdict": lh.get("flight_verdict"),
                    "latestNdviForage1500m": lh.get("ndvi_forage_1500m"),
                }

        primary_apiary_name = apiaries[0].get("name") if apiaries else None
        p_hpa_val = wx_entry.get("pressureHpa") if wx_entry.get("pressureHpa") is not None else hourly.get("latestPressureMslHpa")
        surf_hpa_val = wx_entry.get("surfacePressureHpa") if wx_entry.get("surfacePressureHpa") is not None else hourly.get("latestSurfacePressureHpa")
        p_atm_val = (
            wx_entry.get("pressureAtm")
            if wx_entry.get("pressureAtm") is not None
            else (
                hourly.get("latestPressureAtm")
                if hourly.get("latestPressureAtm") is not None
                else (
                    p_hpa_val
                    if (isinstance(p_hpa_val, (int, float)) and float(p_hpa_val) < 50)
                    else (
                        round(float(p_hpa_val) / 1013.25, 2)
                        if isinstance(p_hpa_val, (int, float))
                        else None
                    )
                )
            )
        )
        weather_summary: Dict[str, Any] = {
            "apiary_name": wx_entry.get("apiaryName") or primary_apiary_name,
            "temp_c": wx_entry.get("outsideTemp") if wx_entry.get("outsideTemp") is not None else hourly.get("latestTempC"),
            "humidity_pct": wx_entry.get("outsideHumidity") if wx_entry.get("outsideHumidity") is not None else hourly.get("latestHumidityPct"),
            "wind_kph": wx_entry.get("outsideWind") if wx_entry.get("outsideWind") is not None else hourly.get("latestWindKph"),
            "precip_mm": wx_entry.get("outsidePrecipMm") if wx_entry.get("outsidePrecipMm") is not None else hourly.get("latestPrecipMm"),
            "pressure_msl_hpa": p_hpa_val,
            "surface_pressure_hpa": surf_hpa_val,
            "pressure_atm": p_atm_val,
            "pressure_trend": wx_entry.get("pressureTrend"),
            "flight_viability": wx_entry.get("flightViability") or hourly.get("latestFlightVerdict"),
            "condition": wx_entry.get("conditionText"),
        }
        ndvi_summary: Dict[str, Any] = {
            "ndvi_forage_1500m": hourly.get("latestNdviForage1500m"),
            "forage_dearth_risk": hourly.get("forageDearthRisk"),
            "optimal_flight_hours": hourly.get("optimalFlightHours"),
            "observed_hour": hourly.get("latestObservedHour"),
        }

        synced_devices = (
            ctx.get("syncedDevices")
            if isinstance(ctx, dict) and isinstance(ctx.get("syncedDevices"), list)
            else []
        )
        sensors_connected = bool(ctx.get("sensors_connected")) and bool(synced_devices)

        hive_summaries: List[Dict[str, Any]] = []
        for h in matched_hives:
            hid = str(h.get("id") or "")
            label = str(h.get("hive_code") or h.get("nickname") or h.get("name") or hid)
            has_iot = sensors_connected and bool(h.get("has_sensors"))
            hive_summaries.append(
                {
                    "id": hid,
                    "hive_code": h.get("hive_code"),
                    "nickname": h.get("nickname") or h.get("name"),
                    "label": label,
                    "hive_type": h.get("hive_type"),
                    "status": h.get("status") or "active",
                    "apiary_id": h.get("apiary_id"),
                    "has_sensors": has_iot,
                    "latest_temp": h.get("latest_temp") if has_iot else None,
                    "latest_humidity": h.get("latest_humidity") if has_iot else None,
                    "latest_weight": h.get("latest_weight") if has_iot else None,
                    "latest_pressure": h.get("latest_pressure") if has_iot else None,
                    "latest_inspection": latest_by_hive.get(hid),
                }
            )

        wx_bits: List[str] = []
        if weather_summary["temp_c"] is not None:
            wx_bits.append(f"{weather_summary['temp_c']}°C")
        if weather_summary["wind_kph"] is not None:
            wx_bits.append(f"wind {weather_summary['wind_kph']} km/h")
        if weather_summary["pressure_atm"] is not None:
            pa = float(weather_summary["pressure_atm"])
            pa_txt = f"{int(pa)} ({pa:.2f} atm)" if (pa == int(pa) and isinstance(p_hpa_val, (int, float)) and float(p_hpa_val) >= 50) else (f"{int(pa)} atm" if pa == int(pa) else f"{pa:.2f} atm")
            if isinstance(p_hpa_val, (int, float)) and float(p_hpa_val) >= 50:
                wx_bits.append(f"pressure {pa_txt} / {round(float(p_hpa_val))} hPa")
            else:
                wx_bits.append(f"pressure {pa_txt}")
        elif weather_summary["pressure_msl_hpa"] is not None:
            wx_bits.append(f"pressure {weather_summary['pressure_msl_hpa']} hPa")
        if weather_summary["flight_viability"]:
            wx_bits.append(f"flight: {weather_summary['flight_viability']}")
        wx_str = ", ".join(wx_bits) if wx_bits else "N/A"
        ndvi_val = ndvi_summary["ndvi_forage_1500m"]
        ndvi_str = f"NDVI {ndvi_val:.2f}" if isinstance(ndvi_val, (int, float)) else "NDVI N/A"

        if not hive_summaries:
            if is_sw:
                reply = (
                    "🐝 Hakuna mizinga iliyosajiliwa kwenye akaunti yako bado.\n"
                    f"• Hali ya hewa: {wx_str} | {ndvi_str}\n"
                    "• Vihisi vya IoT havijaunganishwa bado."
                )
            elif is_sheng:
                reply = (
                    "🐝 Bado huja-register mzinga kwa account yako.\n"
                    f"• Weather: {wx_str} | {ndvi_str}\n"
                    "• Hakuna IoT sensors zimeunganishwa bado."
                )
            else:
                reply = (
                    "🐝 No hives are registered in your BeeYield account yet.\n"
                    f"• Weather: {wx_str} | {ndvi_str}\n"
                    "• IoT hardware sensors are not linked yet."
                )
        else:
            lines: List[str] = []
            if is_sw:
                lines.append(f"🐝 *Hali ya Mizinga ({len(hive_summaries)})*")
            elif is_sheng:
                lines.append(f"🐝 *Status ya Mizinga ({len(hive_summaries)})*")
            else:
                lines.append(f"🐝 *Hive Status ({len(hive_summaries)})*")

            for hs in hive_summaries[:4]:
                li = hs.get("latest_inspection")
                insp_txt = (
                    f"last inspection {li.get('inspection_date')}: {li.get('health_status')}"
                    if isinstance(li, dict)
                    else ("hakuna ukaguzi bado" if is_sw else "no inspections logged yet")
                )
                lines.append(f"• *{hs['label']}* ({hs['status']}) — {insp_txt}")
            lines.append(f"• Weather & Forage: {wx_str} | {ndvi_str}")
            if framesense_diags or edgesound_diags:
                lines.append(
                    f"• AI Diagnostics: FrameSense={len(framesense_diags)}, EdgeSound={len(edgesound_diags)}"
                )
            if not sensors_connected:
                lines.append("• IoT sensors are not linked yet.")
            reply = "\n".join(lines)

        payload_out: Dict[str, Any] = {
            "hives": hive_summaries,
            "count": len(hive_summaries),
            "latest_inspections": relevant_inspections[:5],
            "framesense_diagnostics": framesense_diags[:5],
            "edgesound_diagnostics": edgesound_diags[:5],
            "weather": weather_summary,
            "ndvi": ndvi_summary,
            "sensors_connected": sensors_connected,
        }
        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": payload_out,
            "reply": reply,
            "sensors_connected": sensors_connected,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={
                "count": len(hive_summaries),
                "hive_codes": [h.get("label") for h in hive_summaries[:10]],
                "sensors_connected": sensors_connected,
            },
            status="executed",
            target_table="hives",
            target_id=str(hive_summaries[0]["id"]) if len(hive_summaries) == 1 else None,
        )
        return res

    # 9. escalate_to_agronomist
    if tool == "escalate_to_agronomist":
        hives, _ = await _load_user_hives_and_apiaries(uid, ctx)
        hive_ref = (
            args.get("hive_id")
            or args.get("hive_name")
            or args.get("hive_code")
            or args.get("hive")
        )
        resolved_h: Optional[Dict[str, Any]] = None
        if hive_ref is not None and str(hive_ref).strip() and hives:
            resolved_h, _ = _resolve_hive(hives, str(hive_ref))

        hive_id_val = (
            str(resolved_h["id"])
            if resolved_h and resolved_h.get("id")
            else (str(args.get("hive_id")).strip() if args.get("hive_id") else None)
        )
        hive_name_val = (
            str(resolved_h.get("hive_code") or resolved_h.get("nickname") or resolved_h.get("name") or "")
            if resolved_h
            else (str(args.get("hive_name") or args.get("hive_code") or "").strip() or None)
        )
        safe_channel = (
            str(args.get("channel") or channel or "whatsapp").strip().lower()
        )
        if safe_channel not in ("whatsapp", "sms", "telegram", "imessage", "dashboard", "api"):
            safe_channel = "whatsapp"

        reason = str(
            args.get("reason")
            or args.get("message")
            or args.get("details")
            or f"Farmer requested BeeYield field agronomist via {safe_channel}"
        ).strip()[:1000]
        severity = _infer_escalation_severity(reason, args.get("severity"))
        ai_summary = str(args.get("ai_summary") or args.get("summary") or reason).strip()[:2000]
        media_type = str(args.get("media_type") or "").strip().lower() or None
        media_url = str(args.get("media_url") or "").strip() or None
        media_analysis_raw = args.get("media_analysis_json")
        media_analysis_json: Optional[Dict[str, Any]] = (
            dict(media_analysis_raw) if isinstance(media_analysis_raw, dict) else None
        )
        now_iso = datetime.now(timezone.utc).isoformat()

        record: Dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "hive_id": hive_id_val,
            "hive_name": hive_name_val,
            "channel": safe_channel,
            "reason": reason,
            "severity": severity,
            "status": "open",
            "ai_summary": ai_summary,
            "media_type": media_type,
            "media_url": media_url,
            "media_analysis_json": media_analysis_json,
            "created_at": now_iso,
        }
        status_code, db_data = await _sb_write_with_schema_retry("agronomist_escalations", "POST", record)
        if status_code and status_code < 400 and isinstance(db_data, list) and db_data:
            record = {**record, **db_data[0]}

        _MEM_ESCALATIONS.setdefault(uid, []).insert(0, dict(record))
        _trim_user_list(_MEM_ESCALATIONS, uid)

        short_id = str(record["id"])[:8]
        hive_display = hive_name_val or ("Apiary-wide" if not is_sw else "Shamba zima")
        if is_sw:
            reply = (
                f"🚨 *Ombi la Mtaalamu Limefunguliwa* (#{short_id})\n"
                f"• Mzinga: *{hive_display}* | Kiwango: *{severity.upper()}*\n"
                f"• Sababu: {reason[:160]}\n"
                "• Mtaalamu wa nyuki wa BeeYield amearifiwa na atawasiliana nawe hivi karibuni."
            )
        elif is_sheng:
            reply = (
                f"🚨 *Escalation kwa Mtaalamu Imefunguliwa* (#{short_id})\n"
                f"• Mzinga: *{hive_display}* | Severity: *{severity.upper()}*\n"
                f"• Issue: {reason[:160]}\n"
                "• BeeYield field agronomist amepata alert na atakufikia soon."
            )
        else:
            reply = (
                f"🚨 *Agronomist Escalation Opened* (#{short_id})\n"
                f"• Hive: *{hive_display}* | Severity: *{severity.upper()}*\n"
                f"• Reason: {reason[:160]}\n"
                "• A BeeYield field agronomist has been notified and will follow up shortly."
            )

        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": record,
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"id": record["id"], "severity": severity, "status": record["status"], "hive_name": hive_name_val},
            status="executed",
            target_table="agronomist_escalations",
            target_id=str(record["id"]),
        )
        return res

    # 10. analyze_hive_image
    if tool == "analyze_hive_image":
        raw_bytes, decode_err = _decode_media_payload(args.get("image_bytes"), args.get("image_base64"))
        if not raw_bytes:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error=decode_err or "image_base64 or image_bytes is required.",
                reply="Please attach a hive or brood frame image to analyze.",
                target_table="ceba_action_logs",
            )
        mime_type = str(args.get("mime_type") or "image/jpeg").strip() or "image/jpeg"
        caption = str(args.get("caption") or "").strip()
        media_url = str(args.get("media_url") or "").strip() or None
        hive_ref = args.get("hive_id") or args.get("hive_name") or args.get("hive_code") or args.get("hive")
        hives, _ = await _load_user_hives_and_apiaries(uid, ctx)
        resolved_h: Optional[Dict[str, Any]] = None
        if hive_ref is not None and str(hive_ref).strip() and hives:
            resolved_h, _ = _resolve_hive(hives, str(hive_ref))
        hive_id_val = (
            str(resolved_h["id"])
            if resolved_h and resolved_h.get("id")
            else (str(args.get("hive_id")).strip() if args.get("hive_id") else None)
        )
        hive_name_val = (
            str(resolved_h.get("hive_code") or resolved_h.get("nickname") or resolved_h.get("name") or "")
            if resolved_h
            else (str(args.get("hive_name") or args.get("hive_code") or "").strip() or None)
        )

        analyze_img_fn: Optional[Callable[..., Any]] = None
        try:
            from api._whatsapp_media_pipeline import analyze_whatsapp_hive_image as _wa_img_fn

            analyze_img_fn = _wa_img_fn
        except ImportError:
            try:
                from _whatsapp_media_pipeline import analyze_whatsapp_hive_image as _wa_img_fn  # type: ignore

                analyze_img_fn = _wa_img_fn
            except ImportError:
                analyze_img_fn = None

        fallback_used = False
        if analyze_img_fn is None:
            fallback_used = True
            analysis: Dict[str, Any] = {
                "available": False,
                "pipeline": "whatsapp_media_pipeline_unavailable",
                "mime_type": mime_type,
                "byte_length": len(raw_bytes),
                "hive_id": hive_id_val,
                "hive_name": hive_name_val,
                "summary": "FrameSense WhatsApp image diagnostic pipeline is currently unavailable. No automated diagnosis was run.",
                "should_escalate": False,
                "sensors_connected": False,
            }
        else:
            try:
                pipeline_out = await _invoke_media_pipeline(
                    analyze_img_fn,
                    image_bytes=raw_bytes,
                    image_base64=args.get("image_base64"),
                    mime_type=mime_type,
                    caption=caption,
                    hive_id=hive_id_val,
                    hive_name=hive_name_val,
                    user_id=uid,
                    preferred_language=lang,
                    lang=lang,
                    ctx=ctx,
                )
                analysis = dict(pipeline_out) if isinstance(pipeline_out, dict) else {"summary": str(pipeline_out)}
                analysis.setdefault("available", True)
                analysis.setdefault("hive_id", hive_id_val)
                analysis.setdefault("hive_name", hive_name_val)
                analysis["sensors_connected"] = False
            except Exception as exc:
                logger.warning("analyze_whatsapp_hive_image failed: %s", exc)
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error=f"Hive image analysis failed: {exc}",
                    reply=(
                        "Unable to analyze the hive photo right now. "
                        "Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist."
                    ),
                    status="failed",
                    target_table="ceba_action_logs",
                )

        escalation_record: Optional[Dict[str, Any]] = None
        if bool(analysis.get("should_escalate")):
            esc_reason = str(
                analysis.get("escalation_reason")
                or analysis.get("summary")
                or analysis.get("whatsapp_summary")
                or caption
                or "FrameSense image screening flagged a high-risk colony issue"
            ).strip()
            esc_out = await execute_agent_tool(
                uid,
                "escalate_to_agronomist",
                {
                    "hive_id": hive_id_val,
                    "hive_name": hive_name_val,
                    "reason": esc_reason,
                    "severity": analysis.get("severity") or _infer_escalation_severity(esc_reason, "high"),
                    "ai_summary": str(
                        analysis.get("whatsapp_summary")
                        or analysis.get("summary")
                        or analysis.get("whatsapp_reply")
                        or esc_reason
                    ),
                    "media_type": "image",
                    "media_url": media_url,
                    "media_analysis_json": analysis,
                },
                channel=channel,
                ctx=ctx,
                lang=lang,
            )
            if esc_out.get("ok"):
                escalation_record = esc_out.get("result")

        if fallback_used:
            if is_sw:
                reply = (
                    "📷 Huduma ya uchambuzi wa picha za mzinga haipatikani kwa sasa.\n"
                    "• Hakuna utambuzi wa kiotomatiki uliofanywa (hakuna vihisi vilivyounganishwa bado).\n"
                    "• Jibu *HUMAN* au *MTAALAMU* kuunganishwa na mtaalamu wa BeeYield."
                )
            else:
                reply = (
                    "📷 Automated hive photo screening is currently unavailable.\n"
                    "• No synthetic classification was generated (no live sensors linked yet).\n"
                    "• Reply *HUMAN* or *MTAALAMU* to connect with a BeeYield field agronomist."
                )
        else:
            base_reply = str(
                analysis.get("whatsapp_summary")
                or analysis.get("whatsapp_reply")
                or analysis.get("reply")
                or analysis.get("summary")
                or "📷 Hive image analysis completed."
            ).strip()
            if escalation_record:
                esc_id = str(escalation_record.get("id") or "")[:8]
                base_reply += f"\n• 🚨 Auto-escalated to a BeeYield field agronomist (#{esc_id})."
            reply = base_reply

        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "fallback": fallback_used,
            "result": {
                "analysis": analysis,
                "escalation": escalation_record,
                "sensors_connected": False,
            },
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={
                "available": analysis.get("available"),
                "should_escalate": bool(analysis.get("should_escalate")),
                "escalation_id": escalation_record.get("id") if escalation_record else None,
                "hive_name": hive_name_val,
            },
            status="executed",
            target_table="ceba_action_logs",
            target_id=str(escalation_record.get("id")) if escalation_record else hive_id_val,
        )
        return res

    # 11. analyze_hive_sound
    if tool == "analyze_hive_sound":
        raw_bytes, decode_err = _decode_media_payload(args.get("audio_bytes"), args.get("audio_base64"))
        if not raw_bytes:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error=decode_err or "audio_base64 or audio_bytes is required.",
                reply="Please attach a hive audio recording to analyze.",
                target_table="ceba_action_logs",
            )
        mime_type = str(args.get("mime_type") or "audio/ogg").strip() or "audio/ogg"
        media_url = str(args.get("media_url") or "").strip() or None
        hive_ref = args.get("hive_id") or args.get("hive_name") or args.get("hive_code") or args.get("hive")
        hives, _ = await _load_user_hives_and_apiaries(uid, ctx)
        resolved_h = None
        if hive_ref is not None and str(hive_ref).strip() and hives:
            resolved_h, _ = _resolve_hive(hives, str(hive_ref))
        hive_id_val = (
            str(resolved_h["id"])
            if resolved_h and resolved_h.get("id")
            else (str(args.get("hive_id")).strip() if args.get("hive_id") else None)
        )
        hive_name_val = (
            str(resolved_h.get("hive_code") or resolved_h.get("nickname") or resolved_h.get("name") or "")
            if resolved_h
            else (str(args.get("hive_name") or args.get("hive_code") or "").strip() or None)
        )

        analyze_audio_fn: Optional[Callable[..., Any]] = None
        try:
            from api._whatsapp_media_pipeline import analyze_whatsapp_audio as _wa_audio_fn

            analyze_audio_fn = _wa_audio_fn
        except ImportError:
            try:
                from _whatsapp_media_pipeline import analyze_whatsapp_audio as _wa_audio_fn  # type: ignore

                analyze_audio_fn = _wa_audio_fn
            except ImportError:
                analyze_audio_fn = None

        fallback_used = False
        if analyze_audio_fn is None:
            fallback_used = True
            analysis = {
                "available": False,
                "pipeline": "whatsapp_media_pipeline_unavailable",
                "mime_type": mime_type,
                "byte_length": len(raw_bytes),
                "hive_id": hive_id_val,
                "hive_name": hive_name_val,
                "summary": "EdgeSound WhatsApp acoustic diagnostic pipeline is currently unavailable. No automated audio classification was run.",
                "should_escalate": False,
                "sensors_connected": False,
            }
        else:
            try:
                pipeline_out = await _invoke_media_pipeline(
                    analyze_audio_fn,
                    audio_bytes=raw_bytes,
                    audio_base64=args.get("audio_base64"),
                    mime_type=mime_type,
                    hive_id=hive_id_val,
                    hive_name=hive_name_val,
                    user_id=uid,
                    preferred_language=lang,
                    lang=lang,
                    ctx=ctx,
                )
                analysis = dict(pipeline_out) if isinstance(pipeline_out, dict) else {"summary": str(pipeline_out)}
                analysis.setdefault("available", True)
                analysis.setdefault("hive_id", hive_id_val)
                analysis.setdefault("hive_name", hive_name_val)
                analysis["sensors_connected"] = False
            except Exception as exc:
                logger.warning("analyze_whatsapp_audio failed: %s", exc)
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error=f"Hive audio analysis failed: {exc}",
                    reply=(
                        "Unable to analyze the hive audio clip right now. "
                        "Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist."
                    ),
                    status="failed",
                    target_table="ceba_action_logs",
                )

        acoustic_label = str(
            analysis.get("event")
            or analysis.get("classification")
            or analysis.get("label")
            or analysis.get("acoustic_state")
            or ""
        ).strip().lower()
        acoustic_sev = str(analysis.get("severity") or "").strip().lower()
        is_critical_audio = (
            bool(analysis.get("available", True))
            and (
                bool(analysis.get("should_escalate"))
                or acoustic_sev in ("critical", "high")
                or acoustic_label in _CRITICAL_ACOUSTIC_EVENTS
            )
        )

        escalation_record = None
        if is_critical_audio:
            esc_reason = str(
                analysis.get("escalation_reason")
                or analysis.get("biological_interpretation")
                or analysis.get("summary")
                or f"Critical acoustic event detected ({acoustic_label or acoustic_sev or 'colony_stress'})"
            ).strip()
            esc_out = await execute_agent_tool(
                uid,
                "escalate_to_agronomist",
                {
                    "hive_id": hive_id_val,
                    "hive_name": hive_name_val,
                    "reason": esc_reason,
                    "severity": acoustic_sev if acoustic_sev in _ESCALATION_SEVERITIES else _infer_escalation_severity(esc_reason, "high"),
                    "ai_summary": str(
                        analysis.get("whatsapp_summary")
                        or analysis.get("summary")
                        or analysis.get("biological_interpretation")
                        or analysis.get("whatsapp_reply")
                        or esc_reason
                    ),
                    "media_type": "audio",
                    "media_url": media_url,
                    "media_analysis_json": analysis,
                },
                channel=channel,
                ctx=ctx,
                lang=lang,
            )
            if esc_out.get("ok"):
                escalation_record = esc_out.get("result")

        if fallback_used:
            if is_sw:
                reply = (
                    "🎙️ Huduma ya uchambuzi wa sauti ya mzinga haipatikani kwa sasa.\n"
                    "• Hakuna tathmini ya sauti iliyofanywa (hakuna vihisi vilivyounganishwa bado).\n"
                    "• Jibu *HUMAN* au *MTAALAMU* kuunganishwa na mtaalamu wa BeeYield."
                )
            else:
                reply = (
                    "🎙️ Automated hive audio screening is currently unavailable.\n"
                    "• No synthetic acoustic metrics were generated (no live sensors linked yet).\n"
                    "• Reply *HUMAN* or *MTAALAMU* to connect with a BeeYield field agronomist."
                )
        else:
            base_reply = str(
                analysis.get("whatsapp_summary")
                or analysis.get("whatsapp_reply")
                or analysis.get("reply")
                or analysis.get("summary")
                or analysis.get("biological_interpretation")
                or "🎙️ Hive audio analysis completed."
            ).strip()
            if escalation_record:
                esc_id = str(escalation_record.get("id") or "")[:8]
                base_reply += f"\n• 🚨 Auto-escalated critical acoustic event to a BeeYield field agronomist (#{esc_id})."
            reply = base_reply

        res = {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "fallback": fallback_used,
            "result": {
                "analysis": analysis,
                "escalation": escalation_record,
                "sensors_connected": False,
            },
            "reply": reply,
            "sensors_connected": False,
        }
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={
                "available": analysis.get("available"),
                "acoustic_label": acoustic_label or None,
                "should_escalate": is_critical_audio,
                "escalation_id": escalation_record.get("id") if escalation_record else None,
                "hive_name": hive_name_val,
            },
            status="executed",
            target_table="ceba_action_logs",
            target_id=str(escalation_record.get("id")) if escalation_record else hive_id_val,
        )
        return res

    # 14. delegate_field_task (Dream-style human workforce brief with hard KES spend cap & PII isolation)
    if tool == "delegate_field_task":
        try:
            try:
                from api._ceba_workforce import VALID_TASK_TYPES, create_workforce_task, project_safe_task
                from api._ceba_workforce_bridge import notify_ops_new_brief
            except ImportError:
                from _ceba_workforce import VALID_TASK_TYPES, create_workforce_task, project_safe_task  # type: ignore
                from _ceba_workforce_bridge import notify_ops_new_brief  # type: ignore
            task_type = str(args.get("task_type") or "field_visit").strip().lower()
            if task_type not in VALID_TASK_TYPES:
                task_type = "field_visit"
            objective = str(args.get("objective") or "").strip()
            if len(objective) < 5:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="objective must be at least 5 characters",
                    reply="Please describe what you want our BeeYield coordinator to handle.",
                )
            spend_limit_kes = max(0, int(args.get("spend_limit_kes") or 0))
            row = await create_workforce_task(
                owner_farmer_id=uid,
                task_type=task_type,
                brief_json={
                    "objective": objective,
                    "target_contact_name": str(args.get("target_contact_name") or "BeeYield Field Contact").strip(),
                    "target_phone_or_location": str(args.get("target_phone_or_location") or "Assigned Apiary").strip(),
                    "hive_id": args.get("hive_id"),
                    "facts_known": args.get("facts_known") or [],
                    "must_not_agree_to": args.get("must_not_agree_to") or [],
                },
                spend_limit_kes=spend_limit_kes,
                ttl_hours=int(args.get("ttl_hours") or 24),
            )
            await notify_ops_new_brief(row)
            safe = project_safe_task(row)
            short_id = safe["task_id"][-6:]
            reply = (
                f"✅ Ombi *{short_id}* limetumwa kwa afisa wa BeeYield (kiwango cha juu: KES {spend_limit_kes:,}). "
                "Afisa anaona maelezo ya kazi hii pekee—si ujumbe wako binafsi. Tutakujulisha hapa WhatsApp."
                if is_sw
                else (
                    f"✅ Sent scoped brief *{short_id}* to a BeeYield coordinator (spend cap: KES {spend_limit_kes:,}). "
                    "They only see this brief—never your private chat history. We'll update you right here on WhatsApp."
                )
            )
            await _record_action_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                result_json={"task_id": safe["task_id"], "status": safe["status"], "spend_limit_kes": spend_limit_kes},
                status="executed",
                target_table="workforce_tasks",
                target_id=safe["task_id"],
            )
            return {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": safe,
                "reply": reply,
                "sensors_connected": False,
            }
        except Exception as exc:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error=str(exc),
                reply="Could not dispatch field coordinator brief right now.",
            )

    # 15. check_field_task
    if tool == "check_field_task":
        try:
            from api._ceba_workforce import get_workforce_task_for_owner, list_ops_workforce_tasks_raw, project_safe_task
        except ImportError:
            from _ceba_workforce import get_workforce_task_for_owner, list_ops_workforce_tasks_raw, project_safe_task  # type: ignore
        tid = str(args.get("task_id") or "").strip()
        if tid:
            row = await get_workforce_task_for_owner(tid, uid)
            if not row:
                return await _reject_and_log(
                    user_id=uid,
                    channel=channel,
                    tool_name=tool,
                    arguments_json=args,
                    error="Task not found",
                    reply="Could not find that field brief on your account.",
                )
            safe = project_safe_task(row)
            reply = (
                f"Kazi *{safe['task_id'][-6:]}* ipo katika hali ya *{safe['status']}*."
                if is_sw
                else f"Field brief *{safe['task_id'][-6:]}* is currently *{safe['status']}*."
            )
            return {
                "ok": True,
                "tool_name": tool,
                "status": "executed",
                "result": safe,
                "reply": reply,
                "sensors_connected": False,
            }
        rows = await list_ops_workforce_tasks_raw(owner_farmer_id=uid, limit=10)
        safe_list = [project_safe_task(r) for r in rows]
        reply = (
            f"Una kazi {len(safe_list)} za afisa wa BeeYield kwenye kumbukumbu yako."
            if is_sw
            else f"You have {len(safe_list)} BeeYield field coordinator brief(s) on record."
        )
        return {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": {"tasks": safe_list},
            "reply": reply,
            "sensors_connected": False,
        }

    # 16. cancel_field_task
    if tool == "cancel_field_task":
        try:
            from api._ceba_workforce import cancel_workforce_task, project_safe_task
        except ImportError:
            from _ceba_workforce import cancel_workforce_task, project_safe_task  # type: ignore
        tid = str(args.get("task_id") or "").strip()
        reason = str(args.get("reason") or "Cancelled by farmer").strip()
        row = await cancel_workforce_task(task_id=tid, owner_farmer_id=uid, reason=reason)
        if not row:
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="Task not found or already terminal",
                reply="That field brief could not be cancelled (already completed or not found).",
            )
        safe = project_safe_task(row)
        reply = (
            f"✅ Ombi *{safe['task_id'][-6:]}* limefutwa."
            if is_sw
            else f"✅ Field brief *{safe['task_id'][-6:]}* has been cancelled."
        )
        await _record_action_log(
            user_id=uid,
            channel=channel,
            tool_name=tool,
            arguments_json=args,
            result_json={"task_id": safe["task_id"], "status": "cancelled"},
            status="executed",
            target_table="workforce_tasks",
            target_id=safe["task_id"],
        )
        return {
            "ok": True,
            "tool_name": tool,
            "status": "executed",
            "result": safe,
            "reply": reply,
            "sensors_connected": False,
        }

    return await _reject_and_log(
        user_id=uid,
        channel=channel,
        tool_name=tool,
        arguments_json=args,
        error=f"Unhandled tool: {tool}",
        reply=f"Unhandled tool '{tool}'.",
    )


async def detect_and_execute_agent_turn(
    user_id: str,
    message_text: str,
    channel: str,
    ctx: Optional[Dict[str, Any]] = None,
    lang: str = "en",
) -> Optional[Dict[str, Any]]:
    """
    Detect explicit conversational agentic commands and execute them strictly for `user_id`.
    Returns `None` for normal Q&A questions so CEBA AI chat handles them naturally.
    """
    raw = (message_text or "").strip()
    if not raw:
        return None
    low = raw.lower()

    # -1. Compound Voice-to-Log (e.g. "Just fed Hive 14 sugar syrup and saw two queen cells in Hive 9—remind me to re-check Hive 9 on Thursday at 6 AM")
    has_remind_clause = bool(re.search(r"\b(?:remind\s+me|nikumbushe)\b", low))
    has_compound_sep = bool(re.search(r"[—;\n]|\band\b|\bna\b", low))
    has_past_field_log = bool(
        re.search(
            r"\b(?:just\s+fed|fed\b|nimelisha|queen\s+cells?|seli\s+za\s+malkia|saw\b|nikaona|checked\b|spotted\b)\b",
            low,
        )
    )
    if has_remind_clause and has_compound_sep and has_past_field_log:
        try:
            try:
                from api._ceba_field_scheduler import execute_voice_to_log
            except ImportError:
                from _ceba_field_scheduler import execute_voice_to_log  # type: ignore
            v_res = await execute_voice_to_log(user_id, raw, channel=channel, ctx=ctx)
            return {
                "handled": True,
                "ok": True,
                "tool_name": "voice_to_log",
                "status": "executed",
                "reply": v_res.get("reply_text") or "Logged field update and scheduled reminder.",
                "result": v_res,
                "sensors_connected": False,
            }
        except Exception as exc:
            logger.warning("Compound voice-to-log routing failed: %s", exc)

    # 0. Human agronomist escalation triggers (HUMAN, AGRONOMIST, FIELD OFFICER, MTAALAMU, TALK TO HUMAN, ESCALATE)
    m_esc = re.match(
        r"^(?:(?:please|tafadhali|naomba|nataka|connect\s+(?:me\s+)?(?:to|with)\s+(?:a|an)?)\s+)?"
        r"(?:talk\s+to\s+(?:a\s+)?human|human|agronomist|field\s+officer|mtaalamu|escalate)"
        r"(?:\s*[:,-]\s*|\s+|$)(.*)$",
        raw,
        re.IGNORECASE,
    )
    if m_esc:
        details = (m_esc.group(1) or "").strip()
        esc_args: Dict[str, Any] = {
            "reason": details or f"Farmer requested BeeYield field agronomist via {channel}",
            "severity": _infer_escalation_severity(details or raw),
            "ai_summary": f"User triggered human escalation via {channel}: {raw}",
        }
        out = await execute_agent_tool(user_id, "escalate_to_agronomist", esc_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 0b. Hive status triggers (HIVE STATUS, HALI YA MZINGA, CHECK HIVE <X>, CHEKI MZINGA)
    m_status = re.match(
        r"^(?:check\s+hive\s+status|hive\s+status|hali\s+ya\s+mzinga|check\s+hive|cheki\s+mzinga)"
        r"(?:(?:\s+(?:for|of|wa|ya)\s+|\s*[:,-]\s*|\s+)(.+?))?\s*[?.!]*$",
        raw,
        re.IGNORECASE,
    )
    if m_status:
        hive_name = (m_status.group(1) or "").strip() or None
        status_args: Dict[str, Any] = {"hive_name": hive_name} if hive_name else {}
        out = await execute_agent_tool(user_id, "get_hive_status", status_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 1. Memory commands ("remember that ...", "kumbuka ...", "hifadhi kumbukumbu ...", "forget ...", "what do you remember")
    if re.match(
        r"^(?:what\s+do\s+you\s+remember|list\s+(?:my\s+)?memor(?:y|ies)|show\s+(?:my\s+)?memor(?:y|ies)"
        r"|unakumbuka\s+nini|onyesha\s+kumbukumbu|orodhesha\s+kumbukumbu)\b",
        low,
    ):
        out = await execute_agent_tool(user_id, "manage_memory", {"action": "list"}, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rem = re.match(
        r"^(?:please\s+|tafadhali\s+)?(?:remember(?:\s+that)?|kumbuka(?:\s+kwamba)?|hifadhi\s+kumbukumbu(?:\s+kwamba)?)\s*[:,-]?\s*(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_rem:
        fact = m_rem.group(1).strip()
        fact_low = fact.lower()
        cat = "general"
        if any(w in fact_low for w in ("prefer", "napendelea", "language", "lugha", "kiswahili", "swahili", "english", "sheng")):
            cat = "preference"
        elif any(w in fact_low for w in ("apiary", "kiota", "yard", "shamba", "kibwezi", "location")):
            cat = "apiary_fact"
        elif any(w in fact_low for w in ("hive", "mzinga", "langstroth", "ktbh", "frame", "queen", "malkia")):
            cat = "hive_fact"
        elif any(w in fact_low for w in ("morning", "asubuhi", "evening", "jioni", "hour", "saa", "schedule", "every", "kila")):
            cat = "schedule"
        elif any(w in fact_low for w in ("goal", "lengo", "target", "harvest", "mavuno", "yield")):
            cat = "goal"
        out = await execute_agent_tool(
            user_id,
            "manage_memory",
            {"action": "save", "content": fact, "category": cat, "is_pinned": True},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_forget = re.match(r"^(?:please\s+|tafadhali\s+)?(?:forget(?:\s+that)?|sahau)\s+(.+)$", raw, re.IGNORECASE)
    if m_forget:
        out = await execute_agent_tool(
            user_id,
            "manage_memory",
            {"action": "forget", "query": m_forget.group(1).strip()},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 2. Recipe / automation commands (EN + SW)
    if re.match(
        r"^(?:(?:list|show)\s+(?:my\s+)?(?:recipes|automations|rules)|(?:onyesha|orodhesha)\s+(?:kanuni|otomatiki))\b",
        low,
    ):
        out = await execute_agent_tool(user_id, "manage_recipe", {"action": "list"}, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rec_create = re.match(
        r"^(?:(?:create|add|install|set\s+up)\s+(?:a\s+)?(?:recipe|automation|rule)|(?:tengeneza|unda|ongeza)\s+kanuni)\s*:?\s+(.+)$",
        raw,
        re.IGNORECASE,
    )
    if not m_rec_create:
        m_niarifu = re.match(r"^niarifu\s*:?\s+(.+)$", raw, re.IGNORECASE)
        if m_niarifu:
            m_rec_create = m_niarifu
            rule_override = raw
        else:
            rule_override = ""
    else:
        rule_override = ""
    if m_rec_create:
        rule_body = rule_override or m_rec_create.group(1).strip()
        slug_match = rule_body.lower().replace(" ", "_")
        if slug_match in (
            "morning_apiary_brief",
            "high_wind_heat_alert",
            "forage_dearth_watch",
            "due_inspection_reminder",
            "hourly_telemetry_digest",
        ):
            args_rec: Dict[str, Any] = {"action": "create", "preset_slug": slug_match}
        else:
            args_rec = {"action": "create", "natural_language_rule": rule_body}
        out = await execute_agent_tool(user_id, "manage_recipe", args_rec, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rec_mod = re.match(
        r"^(pause|resume|enable|disable|delete|remove|simamisha|endeleza|futa)\s+(?:the\s+)?(?:recipe|automation|rule|kanuni)\s*:?\s+(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_rec_mod:
        verb = m_rec_mod.group(1).lower()
        act = (
            "delete"
            if verb in ("delete", "remove", "futa")
            else ("pause" if verb in ("pause", "disable", "simamisha") else "resume")
        )
        out = await execute_agent_tool(
            user_id,
            "manage_recipe",
            {"action": act, "name": m_rec_mod.group(2).strip()},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 2b. Hourly report query (EN + SW)
    m_hourly = re.match(
        r"^(?:(?:show|get|query)?\s*(?:the\s+)?(?:hourly\s+(?:report|data\s*points?|telemetry)|data\s*points?\s+(?:for|at))|"
        r"(?:onyesha\s+)?(?:ripoti\s+ya\s+saa|nukta\s+za\s+saa|data\s+ya\s+saa))\b(.*)$",
        raw,
        re.IGNORECASE,
    )
    if m_hourly:
        tail = (m_hourly.group(1) or "").strip()
        hr_args: Dict[str, Any] = {}
        hr_m = re.search(r"\b(?:for|at|saa)?\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b", tail, re.IGNORECASE)
        if hr_m:
            hr_args["hour"] = hr_m.group(1).strip()
        dt_m = re.search(r"\b(\d{4}-\d{2}-\d{2}|today|yesterday|leo|jana)\b", tail, re.IGNORECASE)
        if dt_m:
            hr_args["report_date"] = dt_m.group(1).strip()
        out = await execute_agent_tool(user_id, "query_hourly_report", hr_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 2c. Harvest logging (EN + SW)
    m_harv = re.match(
        r"^(?:(?:log|record|add)\s+(?:a\s+)?harvest|(?:andika|rekodi|ongeza)\s+mavuno|nimevuna)\b\s*[:,-]?\s*(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_harv:
        details = m_harv.group(1).strip()
        harv_args: Dict[str, Any] = {"notes": details}
        q_m = re.search(r"(-?\d+(?:\.\d+)?)\s*(?:kg|kilo)\b", details, re.IGNORECASE)
        if not q_m:
            q_m = re.search(r"^\s*(-?\d+(?:\.\d+)?)\b", details)
        if q_m:
            harv_args["quantity_kg"] = float(q_m.group(1))
        h_m = re.search(r"\b(?:from|for|hive|mzinga|kutoka|wa)\s+([A-Za-z0-9_-]+)", details, re.IGNORECASE)
        if h_m:
            harv_args["hive_code"] = h_m.group(1).strip()
        m_m = re.search(r"(?:moisture|unyevu)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?|(\d+(?:\.\d+)?)\s*%", details, re.IGNORECASE)
        if m_m:
            harv_args["moisture_content_percent"] = float(m_m.group(1) or m_m.group(2))
        src_m = re.search(r"\b(?:acacia|multifloral|sunflower|eucalyptus|mangrove|clover|coffee|wildflower)\b", details, re.IGNORECASE)
        if src_m:
            harv_args["nectar_source"] = src_m.group(0).title()
            harv_args["honey_type"] = src_m.group(0).title()
        out = await execute_agent_tool(user_id, "log_harvest", harv_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 3. Inspection logging ("log inspection for KIB-001: healthy, queen seen, 0 varroa" / "KAGUA MZINGA KIB-001: mzuri, malkia yupo")
    m_insp = re.match(
        r"^(?:(?:log|record|add)\s+(?:an?\s+)?inspection|(?:andika|rekodi)\s+ukaguzi)"
        r"(?:\s+(?:for|on|wa|kwa)(?:\s+mzinga|\s+hive)?\s+([A-Za-z0-9_-]+))?\s*[:,-]?\s*(.*)$",
        raw,
        re.IGNORECASE,
    )
    if not m_insp:
        m_insp = re.match(r"^inspect\s+hive\s+([A-Za-z0-9_-]+)\s*[:,-]\s*(.+)$", raw, re.IGNORECASE)
    if not m_insp:
        m_insp = re.match(
            r"^(?:kagua\s+mzinga|rekodi\s+ukaguzi(?:\s+(?:wa\s+)?mzinga)?)"
            r"(?:\s+(?:wa\s+)?([A-Za-z0-9_-]+))?\s*[:,-]?\s*(.*)$",
            raw,
            re.IGNORECASE,
        )
    if m_insp:
        hive_ref = m_insp.group(1)
        details = (m_insp.group(2) or "").strip()
        d_low = details.lower()
        health_status = "healthy"
        status_map = (
            ("critical", ("critical", "hatari", "mbaya sana")),
            ("queenless", ("queenless", "hakuna malkia", "bila malkia")),
            ("weak", ("weak", "dhaifu", "mbaya")),
            ("fair", ("fair", "wastani")),
            ("strong", ("strong", "nguvu", "imara")),
            ("good", ("good", "nzuri", "mzuri", "fiti", "poa", "sawa")),
            ("healthy", ("healthy", "afya")),
        )
        for canonical, kws in status_map:
            if any(kw in d_low for kw in kws):
                health_status = canonical
                break
        if "dhaifu" in d_low:
            health_status = "weak"
        elif any(w in d_low for w in ("nzuri", "imara", "afya njema", "salama")):
            health_status = "healthy"
        insp_args: Dict[str, Any] = {
            "hive_code": hive_ref,
            "health_status": health_status,
            "notes": details or f"Inspection logged via {channel}",
        }
        if any(p in d_low for p in ("no queen", "queen not seen", "hakuna malkia", "malkia hajaonekana", "bila malkia")):
            insp_args["queen_seen"] = False
        elif any(p in d_low for p in ("queen seen", "queen ok", "malkia ameonekana", "malkia yupo", "malkia ako", "malkia sawa")):
            insp_args["queen_seen"] = True
        if any(p in d_low for p in ("eggs seen", "mayai yapo", "mayai yameonekana", "mayai yako")):
            insp_args["eggs_seen"] = True
        if any(p in d_low for p in ("queen cell", "chumba cha malkia", "vyumba vya malkia", "seli za malkia")):
            insp_args["queen_cells_seen"] = True
        v_m = re.search(r"(\d+)\s*(?:varroa|kupe)", d_low)
        if v_m:
            insp_args["varroa_mite_count"] = int(v_m.group(1))
        out = await execute_agent_tool(user_id, "log_inspection", insp_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 4. Notes (EN + SW)
    m_note = re.match(
        r"^(?:(?:add|create|save)\s+(?:a\s+)?(?:hive\s+|apiary\s+)?note(?:\s+for\s+([^:]+))?\s*[:,-]\s*|"
        r"(?:ongeza\s+maelezo|andika\s+kumbukumbu)(?:\s+(?:ya|kwa)\s+([^:]+))?\s*[:,-]\s*|"
        r"(?:note|maelezo)\s*:\s*)(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_note:
        target_name = (m_note.group(1) or m_note.group(2) or "").strip() or None
        content = m_note.group(3).strip()
        out = await execute_agent_tool(
            user_id,
            "add_note",
            {"apiary": target_name, "title": target_name or "Field Note", "content": content},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 5. Complete task (EN + SW)
    m_done = re.match(
        r"^(?:(?:complete|finish|done)\s+(?:the\s+)?task|(?:kamilisha|maliza)\s+kazi)\s*:?\s*(.+)$",
        raw,
        re.IGNORECASE,
    )
    if not m_done:
        m_done = re.match(r"^mark\s+(?:the\s+)?task\s+(.+?)\s+(?:as\s+)?(?:done|completed?)$", raw, re.IGNORECASE)
    if m_done:
        out = await execute_agent_tool(
            user_id,
            "complete_task",
            {"title": m_done.group(1).strip()},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 6. Create task / reminder ("create task: ..." / "remind me tomorrow to feed HIVE-01" / "NIKUMBUSHE kesho kulisha mzinga")
    m_task = re.match(
        r"^(?:(?:create|add|schedule)\s+(?:a\s+)?task|todo|(?:ongeza|tengeneza)\s+kazi)\s*[:,-]?\s*(.+)$",
        raw,
        re.IGNORECASE,
    )
    if not m_task:
        m_rem_en = re.match(
            r"^remind\s+me\s+(?:(today|tomorrow)\s+)?(?:to\s+)?(.+)$",
            raw,
            re.IGNORECASE,
        )
        if m_rem_en:
            due_hint = m_rem_en.group(1) or ""
            task_title = m_rem_en.group(2).strip()
            out = await execute_agent_tool(
                user_id,
                "create_task",
                {"title": task_title, "due_date": _parse_due_date(due_hint, task_title)},
                channel=channel,
                ctx=ctx,
                lang=lang,
            )
            return {"handled": True, **out}

        m_rem_sw = re.match(
            r"^(?:tafadhali\s+)?(?:ni)?kumbushe(?:\s+(leo|kesho|today|tomorrow))?\s*[:,-]?\s*(.+)$",
            raw,
            re.IGNORECASE,
        )
        if m_rem_sw:
            due_hint = m_rem_sw.group(1) or ""
            task_title = m_rem_sw.group(2).strip()
            out = await execute_agent_tool(
                user_id,
                "create_task",
                {"title": task_title, "due_date": _parse_due_date(due_hint, task_title)},
                channel=channel,
                ctx=ctx,
                lang=lang,
            )
            return {"handled": True, **out}
    else:
        task_title = m_task.group(1).strip()
        out = await execute_agent_tool(
            user_id,
            "create_task",
            {"title": task_title, "due_date": _parse_due_date(None, task_title)},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 7. Update preferences (EN + SW + Sheng)
    if re.match(
        r"^(?:(?:pause|disable|stop)\s+(?:the\s+)?(?:morning|daily)\s+briefings?|"
        r"(?:zima|simamisha)\s+ripoti\s+ya\s+(?:asubuhi|kila\s+siku))\b",
        low,
    ):
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"daily_briefing_enabled": False},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    if re.match(
        r"^(?:(?:resume|enable|start)\s+(?:the\s+)?(?:morning|daily)\s+briefings?|"
        r"(?:washa|endeleza)\s+ripoti\s+ya\s+(?:asubuhi|kila\s+siku))\b",
        low,
    ):
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"daily_briefing_enabled": True},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_voice = re.match(
        r"^(enable|disable|turn\s+on|turn\s+off)\s+(?:whatsapp\s+)?voice\s+(?:repl(?:y|ies)|notes?)\b",
        low,
    )
    if m_voice:
        enable_voice = m_voice.group(1) in ("enable", "turn on")
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"voice_reply_enabled": enable_voice},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_hr = re.match(
        r"^(?:(?:set|change)\s+(?:daily\s+)?briefing\s+hour\s+(?:to\s+)?|weka\s+saa\s+ya\s+ripoti\s+(?:kuwa\s+)?)(\d{1,2})\b",
        low,
    )
    if m_hr:
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"daily_briefing_hour": int(m_hr.group(1))},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_lang = re.match(
        r"^(?:(?:switch|set|change)\s+(?:my\s+)?language\s+(?:to\s+)?|"
        r"(?:badilisha|weka)\s+lugha\s+(?:kuwa\s+|ya\s+)?)(swahili|kiswahili|english|kiingereza|sheng|sw|en|auto)\b",
        low,
    )
    if m_lang:
        raw_lang = m_lang.group(1)
        norm_lang = (
            "sheng"
            if raw_lang == "sheng"
            else (
                "sw"
                if raw_lang in ("swahili", "kiswahili", "sw")
                else ("en" if raw_lang in ("english", "kiingereza", "en") else "auto")
            )
        )
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"preferred_language": norm_lang},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_qh = re.match(
        r"^(?:(?:set\s+)?quiet\s+hours\s+(?:from\s+)?|saa\s+za\s+ukimya\s+(?:kuanzia\s+)?)(\d{1,2})\s+(?:to|hadi|-)\s+(\d{1,2})\b",
        low,
    )
    if m_qh:
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"quiet_hours_start": int(m_qh.group(1)), "quiet_hours_end": int(m_qh.group(2))},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    return None
