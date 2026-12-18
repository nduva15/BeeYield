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
import re
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._ceba_memory import (
        clamp_memory_category,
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
    )
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _ceba_memory import (  # type: ignore
        clamp_memory_category,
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
    )

logger = logging.getLogger("beeyield.ceba_agent_tools")

SUPPORTED_AGENT_TOOLS = frozenset(
    {
        "log_inspection",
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
_MEM_NOTES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_TASKS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ACTION_LOGS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_HIVES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_APIARIES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ESCALATIONS: Dict[str, List[Dict[str, Any]]] = {}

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


def _parse_due_date(raw_due: Any, hint_text: str = "") -> str:
    now = datetime.now(timezone.utc)
    if raw_due is not None and str(raw_due).strip():
        s = str(raw_due).strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
            return s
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
        hives, _ = await _load_user_hives_and_apiaries(uid, ctx)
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
            "apiary_id": args.get("apiary_id") or hive.get("apiary_id"),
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
                + " (sensors_connected: false)."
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
        apiary_obj = _resolve_apiary(apiaries, str(args.get("apiary_id") or args.get("apiary") or ""))
        hive_obj = None
        if args.get("hive_id") or args.get("hive_code") or args.get("hive"):
            hive_obj, _ = _resolve_hive(hives, str(args.get("hive_id") or args.get("hive_code") or args.get("hive")))
        now_iso = datetime.now(timezone.utc).isoformat()
        title = str(args.get("title") or (apiary_obj.get("name") if apiary_obj else "Field Note")).strip()[:160]
        record = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "apiary_id": args.get("apiary_id") or (apiary_obj.get("id") if apiary_obj else (hive_obj.get("apiary_id") if hive_obj else None)),
            "hive_id": args.get("hive_id") or (hive_obj.get("id") if hive_obj else None),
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
        apiary_obj = _resolve_apiary(apiaries, str(args.get("apiary_id") or args.get("apiary") or ""))
        hive_obj = None
        if args.get("hive_id") or args.get("hive_code") or args.get("hive"):
            hive_obj, _ = _resolve_hive(hives, str(args.get("hive_id") or args.get("hive_code") or args.get("hive")))

        due_date = _parse_due_date(args.get("due_date"), hint_text=f"{title} {args.get('description', '')}")
        now_iso = datetime.now(timezone.utc).isoformat()
        priority = str(args.get("priority") or "medium").strip().lower()
        if priority not in ("low", "medium", "high", "urgent"):
            priority = "medium"

        record = {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "hive_id": args.get("hive_id") or (hive_obj.get("id") if hive_obj else None),
            "apiary_id": args.get("apiary_id") or (apiary_obj.get("id") if apiary_obj else (hive_obj.get("apiary_id") if hive_obj else None)),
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
        try:
            if "daily_briefing_hour" in pref_patch:
                pref_patch["daily_briefing_hour"] = max(0, min(23, int(pref_patch["daily_briefing_hour"])))
            for qf in ("quiet_hours_start", "quiet_hours_end"):
                if qf in pref_patch and pref_patch[qf] is not None:
                    pref_patch[qf] = max(0, min(23, int(pref_patch[qf])))
        except (TypeError, ValueError):
            return await _reject_and_log(
                user_id=uid,
                channel=channel,
                tool_name=tool,
                arguments_json=args,
                error="Invalid numeric hour value in preferences.",
                reply="Briefing and quiet hours must be valid integers between 0 and 23.",
                target_table="ceba_channel_bindings",
            )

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
                created = await install_preset_recipe(uid, slug, overrides=args.get("overrides") or {})
            elif rule:
                created = await create_recipe(
                    uid,
                    {
                        "natural_language_rule": rule,
                        "channel_preference": args.get("channel_preference") or "auto",
                    },
                )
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
        if not mem_key:
            slug = re.sub(r"[^a-z0-9]+", "_", content.lower()).strip("_")[:48]
            mem_key = f"mem_{slug}" if slug else f"mem_{uuid.uuid4().hex[:8]}"
        cat = clamp_memory_category(args.get("category"))
        saved = await upsert_memory(
            uid,
            memory_key=mem_key,
            content=content,
            category=cat,
            source_channel=channel,
            is_pinned=bool(args.get("is_pinned", True)),
        )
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
                hourly = {
                    "latestObservedHour": lh.get("observed_hour"),
                    "latestTempC": lh.get("temp_c"),
                    "latestHumidityPct": lh.get("humidity_pct"),
                    "latestWindKph": lh.get("wind_10m_kph"),
                    "latestPrecipMm": lh.get("precip_mm"),
                    "latestFlightVerdict": lh.get("flight_verdict"),
                    "latestNdviForage1500m": lh.get("ndvi_forage_1500m"),
                }

        primary_apiary_name = apiaries[0].get("name") if apiaries else None
        weather_summary: Dict[str, Any] = {
            "apiary_name": wx_entry.get("apiaryName") or primary_apiary_name,
            "temp_c": wx_entry.get("outsideTemp") if wx_entry.get("outsideTemp") is not None else hourly.get("latestTempC"),
            "humidity_pct": wx_entry.get("outsideHumidity") if wx_entry.get("outsideHumidity") is not None else hourly.get("latestHumidityPct"),
            "wind_kph": wx_entry.get("outsideWind") if wx_entry.get("outsideWind") is not None else hourly.get("latestWindKph"),
            "precip_mm": wx_entry.get("outsidePrecipMm") if wx_entry.get("outsidePrecipMm") is not None else hourly.get("latestPrecipMm"),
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
        sensors_connected = bool(synced_devices) and any(bool(h.get("has_sensors")) for h in matched_hives)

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
                    "latest_inspection": latest_by_hive.get(hid),
                }
            )

        wx_bits: List[str] = []
        if weather_summary["temp_c"] is not None:
            wx_bits.append(f"{weather_summary['temp_c']}°C")
        if weather_summary["wind_kph"] is not None:
            wx_bits.append(f"wind {weather_summary['wind_kph']} km/h")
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
                    "• Vihisi vya IoT havijaunganishwa (sensors_connected: false)."
                )
            elif is_sheng:
                reply = (
                    "🐝 Bado huja-register mzinga kwa account yako.\n"
                    f"• Weather: {wx_str} | {ndvi_str}\n"
                    "• Hakuna IoT sensors zimeunganishwa (sensors_connected: false)."
                )
            else:
                reply = (
                    "🐝 No hives are registered in your BeeYield account yet.\n"
                    f"• Weather: {wx_str} | {ndvi_str}\n"
                    "• IoT hardware sensors are not connected (sensors_connected: false)."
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
                lines.append("• IoT sensors not linked (sensors_connected: false).")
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
                "• Mtaalamu wa nyuki wa BeeYield amearifiwa na atawasiliana nawe hivi karibuni (sensors_connected: false)."
            )
        elif is_sheng:
            reply = (
                f"🚨 *Escalation kwa Mtaalamu Imefunguliwa* (#{short_id})\n"
                f"• Mzinga: *{hive_display}* | Severity: *{severity.upper()}*\n"
                f"• Issue: {reason[:160]}\n"
                "• BeeYield field agronomist amepata alert na atakufikia soon (sensors_connected: false)."
            )
        else:
            reply = (
                f"🚨 *Agronomist Escalation Opened* (#{short_id})\n"
                f"• Hive: *{hive_display}* | Severity: *{severity.upper()}*\n"
                f"• Reason: {reason[:160]}\n"
                "• A BeeYield field agronomist has been notified and will follow up shortly (sensors_connected: false)."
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
                    "• Hakuna utambuzi wa kiotomatiki uliofanywa (sensors_connected: false).\n"
                    "• Jibu *HUMAN* au *MTAALAMU* kuunganishwa na mtaalamu wa BeeYield."
                )
            else:
                reply = (
                    "📷 Automated hive photo screening is currently unavailable.\n"
                    "• No synthetic classification was generated (sensors_connected: false).\n"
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
                    "• Hakuna tathmini ya sauti iliyofanywa (sensors_connected: false).\n"
                    "• Jibu *HUMAN* au *MTAALAMU* kuunganishwa na mtaalamu wa BeeYield."
                )
            else:
                reply = (
                    "🎙️ Automated hive audio screening is currently unavailable.\n"
                    "• No synthetic acoustic metrics were generated (sensors_connected: false).\n"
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

    # 1. Memory commands ("remember that ...", "kumbuka ...", "forget ...", "what do you remember")
    if re.match(r"^(?:what\s+do\s+you\s+remember|list\s+(?:my\s+)?memor(?:y|ies)|show\s+(?:my\s+)?memor(?:y|ies))\b", low):
        out = await execute_agent_tool(user_id, "manage_memory", {"action": "list"}, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rem = re.match(r"^(?:please\s+)?(?:remember(?:\s+that)?|kumbuka(?:\s+kwamba)?)\s+(.+)$", raw, re.IGNORECASE)
    if m_rem:
        fact = m_rem.group(1).strip()
        fact_low = fact.lower()
        cat = "general"
        if any(w in fact_low for w in ("prefer", "language", "kiswahili", "swahili", "english", "sheng")):
            cat = "preference"
        elif any(w in fact_low for w in ("apiary", "yard", "shamba", "kibwezi", "location")):
            cat = "apiary_fact"
        elif any(w in fact_low for w in ("hive", "mzinga", "langstroth", "ktbh", "frame", "queen")):
            cat = "hive_fact"
        elif any(w in fact_low for w in ("morning", "evening", "hour", "schedule", "every")):
            cat = "schedule"
        elif any(w in fact_low for w in ("goal", "target", "harvest", "yield")):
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

    m_forget = re.match(r"^(?:please\s+)?(?:forget(?:\s+that)?|sahau)\s+(.+)$", raw, re.IGNORECASE)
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

    # 2. Recipe / automation commands
    if re.match(r"^(?:list|show)\s+(?:my\s+)?(?:recipes|automations|rules)\b", low):
        out = await execute_agent_tool(user_id, "manage_recipe", {"action": "list"}, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rec_create = re.match(
        r"^(?:create|add|install|set\s+up)\s+(?:a\s+)?(?:recipe|automation|rule)\s*:?\s+(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_rec_create:
        rule_body = m_rec_create.group(1).strip()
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
        r"^(pause|resume|enable|disable|delete|remove)\s+(?:the\s+)?(?:recipe|automation|rule)\s*:?\s+(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_rec_mod:
        verb = m_rec_mod.group(1).lower()
        act = "delete" if verb in ("delete", "remove") else ("pause" if verb in ("pause", "disable") else "resume")
        out = await execute_agent_tool(
            user_id,
            "manage_recipe",
            {"action": act, "name": m_rec_mod.group(2).strip()},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 3. Inspection logging ("log inspection for KIB-001: healthy, queen seen, 0 varroa" / "KAGUA MZINGA KIB-001: mzuri, malkia yupo")
    m_insp = re.match(
        r"^(?:log|record|add)\s+(?:an?\s+)?inspection(?:\s+(?:for|on)\s+([A-Za-z0-9_-]+))?\s*[:,-]?\s*(.*)$",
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
        if any(p in d_low for p in ("queen cell", "vyumba vya malkia", "seli za malkia")):
            insp_args["queen_cells_seen"] = True
        v_m = re.search(r"(\d+)\s*(?:varroa|kupe)", d_low)
        if v_m:
            insp_args["varroa_mite_count"] = int(v_m.group(1))
        out = await execute_agent_tool(user_id, "log_inspection", insp_args, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    # 4. Notes ("add note for Kibwezi: shade nets installed" / "note: ...")
    m_note = re.match(
        r"^(?:(?:add|create|save)\s+(?:a\s+)?(?:hive\s+|apiary\s+)?note(?:\s+for\s+([^:]+))?\s*[:,-]\s*|note\s*:\s*)(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_note:
        target_name = (m_note.group(1) or "").strip() or None
        content = m_note.group(2).strip()
        out = await execute_agent_tool(
            user_id,
            "add_note",
            {"apiary": target_name, "title": target_name or "Field Note", "content": content},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    # 5. Complete task ("complete task ...", "mark task ... done")
    m_done = re.match(
        r"^(?:complete|finish|done)\s+(?:the\s+)?task\s*:?\s*(.+)$",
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
        r"^(?:(?:create|add|schedule)\s+(?:a\s+)?task|todo)\s*[:,-]?\s*(.+)$",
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

    # 7. Update preferences ("pause morning briefing", "set briefing hour to 6", "switch language to swahili/sheng", "quiet hours 22 to 6", "enable voice replies")
    if re.match(r"^(?:pause|disable|stop)\s+(?:the\s+)?(?:morning|daily)\s+briefings?\b", low):
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"daily_briefing_enabled": False},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    if re.match(r"^(?:resume|enable|start)\s+(?:the\s+)?(?:morning|daily)\s+briefings?\b", low):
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

    m_hr = re.match(r"^(?:set|change)\s+(?:daily\s+)?briefing\s+hour\s+(?:to\s+)?(\d{1,2})\b", low)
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

    m_lang = re.match(r"^(?:switch|set|change)\s+(?:my\s+)?language\s+(?:to\s+)?(swahili|kiswahili|english|sheng|auto)\b", low)
    if m_lang:
        out = await execute_agent_tool(
            user_id,
            "update_preferences",
            {"preferred_language": m_lang.group(1)},
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        return {"handled": True, **out}

    m_qh = re.match(r"^(?:set\s+)?quiet\s+hours\s+(?:from\s+)?(\d{1,2})\s+(?:to|-)\s+(\d{1,2})\b", low)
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
