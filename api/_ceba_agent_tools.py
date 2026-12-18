"""
CEBA AI Conversational Agentic Tool Router (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Executes strictly per-user account actions across:
  - `log_inspection` -> `public.inspections` / `_MEM_INSPECTIONS`
  - `add_note`       -> `public.notes` / `_MEM_NOTES`
  - `create_task`    -> `public.tasks` / `_MEM_TASKS`
  - `complete_task`  -> `public.tasks` / `_MEM_TASKS`
  - `update_preferences` -> `public.ceba_channel_bindings` + `public.whatsapp_user_settings`
  - `manage_recipe`  -> `public.ceba_automations` / `_MEM_AUTOMATIONS_BY_USER`
  - `manage_memory`  -> `public.ceba_memories` / `_MEM_MEMORIES_BY_USER`

All invocations are audited to `public.ceba_action_logs` / `_MEM_ACTION_LOGS`
and strictly preserve `sensors_connected: False`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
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
    }
)

_MEM_INSPECTIONS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_NOTES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_TASKS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ACTION_LOGS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_HIVES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_APIARIES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}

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
        "arguments_json": arguments_json,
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
    is_sw = str(lang or "en").lower().startswith("sw")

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
            return {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": "Note content is required.",
                "reply": "Please provide note text to save.",
                "sensors_connected": False,
            }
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
            return {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": "Task title is required.",
                "reply": "Please provide a task title.",
                "sensors_connected": False,
            }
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
        )
        pref_patch: Dict[str, Any] = {}
        for f in allowed_fields:
            if f in args and args[f] is not None:
                pref_patch[f] = args[f]
        if "preferred_language" in pref_patch:
            pl = str(pref_patch["preferred_language"]).strip().lower()
            pref_patch["preferred_language"] = "sw" if pl.startswith("sw") else ("en" if pl.startswith("en") else "auto")
        if "daily_briefing_hour" in pref_patch:
            raw_hr = pref_patch["daily_briefing_hour"]
            if isinstance(raw_hr, bool):
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "daily_briefing_hour must be an integer between 0 and 23.",
                    "reply": "daily_briefing_hour must be an integer between 0 and 23.",
                    "sensors_connected": False,
                }
            try:
                hr_val = int(raw_hr)
            except (TypeError, ValueError):
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "daily_briefing_hour must be an integer between 0 and 23.",
                    "reply": "daily_briefing_hour must be an integer between 0 and 23.",
                    "sensors_connected": False,
                }
            if not (0 <= hr_val <= 23):
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "daily_briefing_hour must be between 0 and 23.",
                    "reply": "daily_briefing_hour must be between 0 and 23.",
                    "sensors_connected": False,
                }
            pref_patch["daily_briefing_hour"] = hr_val
        for qf in ("quiet_hours_start", "quiet_hours_end"):
            if qf in pref_patch and pref_patch[qf] is not None:
                raw_q = pref_patch[qf]
                if raw_q == "":
                    pref_patch[qf] = None
                    continue
                if isinstance(raw_q, bool):
                    return {
                        "ok": False,
                        "tool_name": tool,
                        "status": "rejected",
                        "error": f"{qf} must be an integer between 0 and 23.",
                        "reply": f"{qf} must be an integer between 0 and 23.",
                        "sensors_connected": False,
                    }
                try:
                    q_val = int(raw_q)
                except (TypeError, ValueError):
                    return {
                        "ok": False,
                        "tool_name": tool,
                        "status": "rejected",
                        "error": f"{qf} must be an integer between 0 and 23.",
                        "reply": f"{qf} must be an integer between 0 and 23.",
                        "sensors_connected": False,
                    }
                if not (0 <= q_val <= 23):
                    return {
                        "ok": False,
                        "tool_name": tool,
                        "status": "rejected",
                        "error": f"{qf} must be between 0 and 23.",
                        "reply": f"{qf} must be between 0 and 23.",
                        "sensors_connected": False,
                    }
                pref_patch[qf] = q_val

        if not pref_patch:
            return {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": "No valid preference fields provided.",
                "reply": "Specify at least one preference to update.",
                "sensors_connected": False,
            }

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
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "Provide preset_slug or natural_language_rule.",
                    "reply": "Specify a recipe preset or natural-language rule to create.",
                    "sensors_connected": False,
                }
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
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": f"Recipe '{target_ref}' not found.",
                    "reply": f"Could not find recipe '{target_ref}'.",
                    "sensors_connected": False,
                }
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
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "Provide a memory key, id, or phrase to forget.",
                    "reply": "Tell me which memory you want me to forget.",
                    "sensors_connected": False,
                }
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
                return {
                    "ok": False,
                    "tool_name": tool,
                    "status": "rejected",
                    "error": "Matching memory not found.",
                    "reply": f"No saved memory matched '{target}'.",
                    "sensors_connected": False,
                }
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
            return {
                "ok": False,
                "tool_name": tool,
                "status": "rejected",
                "error": "Memory content is required.",
                "reply": "Tell me what you want me to remember.",
                "sensors_connected": False,
            }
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

    return {
        "ok": False,
        "tool_name": tool,
        "status": "rejected",
        "error": f"Unhandled tool: {tool}",
        "reply": f"Unhandled tool '{tool}'.",
        "sensors_connected": False,
    }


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

    # 1. Memory commands ("remember that ...", "kumbuka ...", "forget ...", "what do you remember")
    if re.match(r"^(?:what\s+do\s+you\s+remember|list\s+(?:my\s+)?memor(?:y|ies)|show\s+(?:my\s+)?memor(?:y|ies))\b", low):
        out = await execute_agent_tool(user_id, "manage_memory", {"action": "list"}, channel=channel, ctx=ctx, lang=lang)
        return {"handled": True, **out}

    m_rem = re.match(r"^(?:please\s+)?(?:remember(?:\s+that)?|kumbuka(?:\s+kwamba)?)\s+(.+)$", raw, re.IGNORECASE)
    if m_rem:
        fact = m_rem.group(1).strip()
        fact_low = fact.lower()
        cat = "general"
        if any(w in fact_low for w in ("prefer", "language", "kiswahili", "swahili", "english")):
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

    # 3. Inspection logging ("log inspection for KIB-001: healthy, queen seen, 0 varroa")
    m_insp = re.match(
        r"^(?:log|record|add)\s+(?:an?\s+)?inspection(?:\s+(?:for|on)\s+([A-Za-z0-9_-]+))?\s*[:,-]?\s*(.*)$",
        raw,
        re.IGNORECASE,
    )
    if not m_insp:
        m_insp = re.match(r"^inspect\s+hive\s+([A-Za-z0-9_-]+)\s*[:,-]\s*(.+)$", raw, re.IGNORECASE)
    if m_insp:
        hive_ref = m_insp.group(1)
        details = (m_insp.group(2) or "").strip()
        d_low = details.lower()
        health_status = "healthy"
        for cand in ("critical", "weak", "queenless", "fair", "good", "strong", "healthy"):
            if cand in d_low:
                health_status = cand
                break
        insp_args: Dict[str, Any] = {
            "hive_code": hive_ref,
            "health_status": health_status,
            "notes": details or f"Inspection logged via {channel}",
        }
        if "no queen" in d_low or "queen not seen" in d_low:
            insp_args["queen_seen"] = False
        elif "queen seen" in d_low or "queen ok" in d_low:
            insp_args["queen_seen"] = True
        if "eggs seen" in d_low:
            insp_args["eggs_seen"] = True
        if "queen cell" in d_low:
            insp_args["queen_cells_seen"] = True
        v_m = re.search(r"(\d+)\s*varroa", d_low)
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

    # 6. Create task / reminder ("create task: ..." / "remind me tomorrow to feed HIVE-01")
    m_task = re.match(
        r"^(?:(?:create|add|schedule)\s+(?:a\s+)?task|todo)\s*[:,-]?\s*(.+)$",
        raw,
        re.IGNORECASE,
    )
    if not m_task:
        m_task = re.match(
            r"^remind\s+me\s+(?:(today|tomorrow)\s+)?(?:to\s+)?(.+)$",
            raw,
            re.IGNORECASE,
        )
        if m_task:
            due_hint = m_task.group(1) or ""
            task_title = m_task.group(2).strip()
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

    # 7. Update preferences ("pause morning briefing", "set briefing hour to 6", "switch language to swahili", "quiet hours 22 to 6")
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

    m_lang = re.match(r"^(?:switch|set|change)\s+(?:my\s+)?language\s+(?:to\s+)?(swahili|kiswahili|english|auto)\b", low)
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
