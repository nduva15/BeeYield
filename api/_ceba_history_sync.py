"""
CEBA AI Unified History Sync for WhatsApp (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Automatically mirrors every WhatsApp user prompt, command, media diagnostic,
and CEBA AI reply (from Meta/Twilio webhooks, Floating WhatsApp Widget, and
BeeYield Dashboard WhatsApp Hub) into `public.conversations` (`source='whatsapp'`)
and `public.chat_messages`, while providing a JWT-authenticated API and
historical synthesis fallback from `ceba_messages` / `whatsapp_messages`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._ceba_memory import contains_sensitive_secret
    from api._satellite_hourly import _verify_bearer_user
    from api._security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _ceba_memory import contains_sensitive_secret  # type: ignore
    from _satellite_hourly import _verify_bearer_user  # type: ignore
    from _security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_history_sync")

_ORIG_VERIFY_BEARER_USER = _verify_bearer_user

SESSION_WINDOW_MINUTES = 30
_MAX_TITLE_LEN = 55
_MAX_SNIPPET_LEN = 140
_MAX_SEARCH_TEXT_LEN = 2000
_MEM_MAX_USERS = 1000
_MEM_MAX_CONVS_PER_USER = 100

_GENERIC_TITLES = frozenset(
    {
        "hi",
        "hello",
        "hey",
        "habari",
        "jambo",
        "mambo",
        "sasa",
        "niaje",
        "help",
        "msaada",
        "menu",
        "commands",
        "status",
        "hali",
        "brief",
        "muhtasari",
        "ripoti",
        "whatsapp chat",
        "whatsapp ceba chat",
        "whatsapp daily briefing",
        "new chat",
        "new conversation",
    }
)

# Bounded in-memory fallback stores used when Supabase credentials are unconfigured
_MEM_CEBA_HISTORY_CONVS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_CEBA_HISTORY_MSGS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_DELETED_CONV_IDS: Dict[str, set[str]] = {}
_MEM_DELETED_EXT_IDS: Dict[str, set[str]] = {}
_MEM_DELETED_MSG_SIGS: Dict[str, List[Tuple[str, str, Optional[datetime]]]] = {}
_MEM_CLEARED_BEFORE: Dict[str, str] = {}


def clear_in_memory_history_stores() -> None:
    """Clear in-memory CEBA history fallback stores (for isolated test teardown)."""
    _MEM_CEBA_HISTORY_CONVS.clear()
    _MEM_CEBA_HISTORY_MSGS.clear()
    _MEM_DELETED_CONV_IDS.clear()
    _MEM_DELETED_EXT_IDS.clear()
    _MEM_DELETED_MSG_SIGS.clear()
    _MEM_CLEARED_BEFORE.clear()


def _record_deleted_messages(user_id: str, msgs: List[Dict[str, Any]]) -> None:
    if not msgs:
        return
    ext_set = _MEM_DELETED_EXT_IDS.setdefault(user_id, set())
    sig_list = _MEM_DELETED_MSG_SIGS.setdefault(user_id, [])
    for m in msgs:
        if m.get("external_message_id"):
            ext_set.add(str(m["external_message_id"]))
        sig_list.append(
            (
                "user" if m.get("role") == "user" else "assistant",
                _normalize_whitespace(str(m.get("content") or "")),
                _parse_iso(str(m.get("created_at") or "")),
            )
        )


async def _require_beeyield_history_user(
    request: Request,
) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """Authenticate caller via BeeYield JWT while preserving test monkeypatch seams."""
    if _verify_bearer_user is not _ORIG_VERIFY_BEARER_USER:
        user = await _verify_bearer_user(request)
        if not user:
            return None, JSONResponse(
                status_code=401,
                content={"error": "Authentication required"},
                headers=strict_cors_headers(request),
            )
        return user, None

    try:
        try:
            import api._whatsapp_ceba as wa_mod
        except ImportError:
            import _whatsapp_ceba as wa_mod  # type: ignore
        if wa_mod._verify_bearer_user is not wa_mod._ORIG_VERIFY_BEARER_USER:
            user = await wa_mod._verify_bearer_user(request)
            if not user:
                return None, JSONResponse(
                    status_code=401,
                    content={"error": "Authentication required"},
                    headers=strict_cors_headers(request),
                )
            return user, None
    except Exception:
        pass

    try:
        try:
            import api._messaging_channels as mc_mod
        except ImportError:
            import _messaging_channels as mc_mod  # type: ignore
        if mc_mod._verify_bearer_user is not mc_mod._default_verify_bearer_user:
            user = await mc_mod._verify_bearer_user(request)
            if not user:
                return None, JSONResponse(
                    status_code=401,
                    content={"error": "Authentication required"},
                    headers=strict_cors_headers(request),
                )
            return user, None
    except Exception:
        pass

    return await require_beeyield_user(request)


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


def _extract_missing_col(err_data: Any) -> Optional[str]:
    text = json_safe_str(err_data)
    match = re.search(
        r"Could not find the '([A-Za-z0-9_]+)' column|column \"([A-Za-z0-9_]+)\" does not exist",
        text,
    )
    if match:
        return match.group(1) or match.group(2)
    return None


def json_safe_str(val: Any) -> str:
    if isinstance(val, str):
        return val
    try:
        import json

        return json.dumps(val)
    except Exception:
        return str(val)


async def _sb_get_rows(path: str) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return []
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
            if resp.status_code < 400:
                data = resp.json()
                return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    return []


async def _sb_write_with_column_retry(
    path: str,
    method: str,
    payload: Dict[str, Any],
    *,
    prefer: str = "return=representation",
) -> Tuple[int, Any]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return 0, None
    clean_payload = {k: v for k, v in payload.items() if not str(k).startswith("_")}
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            for _ in range(10):
                if not clean_payload:
                    return 0, None
                resp = await client.request(
                    method,
                    f"{sb_url}/rest/v1/{path}",
                    headers=_sb_headers(sb_key, prefer=prefer),
                    json=clean_payload,
                )
                try:
                    data = resp.json() if resp.content else []
                except Exception:
                    data = resp.text
                if resp.status_code < 400:
                    return resp.status_code, data
                missing = _extract_missing_col(data)
                if missing and missing in clean_payload:
                    clean_payload.pop(missing, None)
                    continue
                return resp.status_code, data
    except Exception as exc:
        logger.warning("Supabase %s %s failed: %s", method, path.split("?")[0], exc)
    return 0, None


async def _sb_delete(path: str) -> int:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return 0
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.delete(
                f"{sb_url}/rest/v1/{path}",
                headers=_sb_headers(sb_key, prefer="return=minimal"),
            )
            return resp.status_code
    except Exception as exc:
        logger.warning("Supabase DELETE %s failed: %s", path.split("?")[0], exc)
    return 0


def _parse_iso(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())


def _make_title(text: str, fallback: str = "WhatsApp CEBA Chat") -> str:
    cleaned = _normalize_whitespace(text)
    if not cleaned:
        return fallback
    if len(cleaned) <= _MAX_TITLE_LEN:
        return cleaned
    return cleaned[: _MAX_TITLE_LEN - 1].rstrip() + "…"


def _snippet(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    cleaned = _normalize_whitespace(text)
    if not cleaned:
        return None
    if len(cleaned) <= _MAX_SNIPPET_LEN:
        return cleaned
    return cleaned[: _MAX_SNIPPET_LEN - 1].rstrip() + "…"


def _is_generic_title(title: Optional[str]) -> bool:
    if not title:
        return True
    norm = _normalize_whitespace(title).lower().rstrip("…!.?")
    return norm in _GENERIC_TITLES or norm.startswith("whatsapp ")


def _is_substantive_prompt(prompt: Optional[str]) -> bool:
    if not prompt:
        return False
    norm = _normalize_whitespace(prompt).lower().rstrip("!.?")
    return len(norm) > 6 and norm not in _GENERIC_TITLES


def _is_suppressed(user_id: str, conv_id: str, updated_at: Optional[str]) -> bool:
    deleted = _MEM_DELETED_CONV_IDS.get(user_id)
    if deleted and conv_id in deleted:
        return True
    cleared_raw = _MEM_CLEARED_BEFORE.get(user_id)
    if cleared_raw and updated_at:
        c_dt = _parse_iso(cleared_raw)
        u_dt = _parse_iso(updated_at)
        if c_dt and u_dt and u_dt <= c_dt:
            return True
    return False


def _build_search_text(msgs: List[Dict[str, Any]], title: str = "", latest_prompt: Optional[str] = None) -> str:
    parts: List[str] = []
    if title:
        parts.append(title)
    if latest_prompt:
        parts.append(latest_prompt)
    for m in msgs:
        content = _normalize_whitespace(str(m.get("content") or ""))
        if content:
            parts.append(content)
    joined = " ".join(parts).lower()
    return joined[:_MAX_SEARCH_TEXT_LEN]


def _upsert_mem_conv(user_id: str, conv: Dict[str, Any]) -> None:
    if len(_MEM_CEBA_HISTORY_CONVS) >= _MEM_MAX_USERS and user_id not in _MEM_CEBA_HISTORY_CONVS:
        oldest_uid = next(iter(_MEM_CEBA_HISTORY_CONVS))
        _MEM_CEBA_HISTORY_CONVS.pop(oldest_uid, None)
    convs = _MEM_CEBA_HISTORY_CONVS.setdefault(user_id, [])
    cid = str(conv["id"])
    filtered = [c for c in convs if str(c.get("id")) != cid]
    filtered.insert(0, dict(conv))
    filtered.sort(key=lambda c: str(c.get("updated_at") or ""), reverse=True)
    _MEM_CEBA_HISTORY_CONVS[user_id] = filtered[:_MEM_MAX_CONVS_PER_USER]


def _append_mem_msg(conv_id: str, msg: Dict[str, Any]) -> None:
    msgs = _MEM_CEBA_HISTORY_MSGS.setdefault(conv_id, [])
    ext_id = msg.get("external_message_id")
    mid = str(msg.get("id") or "")
    for existing in msgs:
        if ext_id and existing.get("external_message_id") == ext_id:
            return
        if mid and str(existing.get("id") or "") == mid:
            return
    msgs.append(dict(msg))
    msgs.sort(key=lambda m: str(m.get("created_at") or ""))


async def _find_active_whatsapp_conversation(
    user_id: str,
    now_dt: datetime,
    session_window_minutes: int,
) -> Optional[Dict[str, Any]]:
    """Return user's latest non-deleted WhatsApp conversation within the session window."""
    candidates: List[Dict[str, Any]] = []
    q_uid = quote(user_id, safe="")

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"conversations?user_id=eq.{q_uid}&source=eq.whatsapp&order=updated_at.desc&limit=3"
        )
        if not rows:
            # Fallback if source/user_id columns were not migrated yet
            dev_rows = await _sb_get_rows(
                f"conversations?device_id=eq.{q_uid}&order=updated_at.desc&limit=5"
            )
            for r in dev_rows:
                meta = r.get("metadata") if isinstance(r.get("metadata"), dict) else {}
                if r.get("source") == "whatsapp" or r.get("channel") == "whatsapp" or meta.get("source") == "whatsapp":
                    rows.append(r)
        candidates.extend(rows)

    for mc in _MEM_CEBA_HISTORY_CONVS.get(user_id, []):
        if mc.get("source") == "whatsapp" or mc.get("channel") == "whatsapp":
            candidates.append(mc)

    best: Optional[Dict[str, Any]] = None
    best_dt: Optional[datetime] = None
    window_secs = max(1, int(session_window_minutes)) * 60

    for c in candidates:
        cid = str(c.get("id") or "")
        upd_raw = str(c.get("updated_at") or "")
        if not cid or _is_suppressed(user_id, cid, upd_raw):
            continue
        upd_dt = _parse_iso(upd_raw)
        if not upd_dt:
            continue
        delta = (now_dt - upd_dt).total_seconds()
        if -60 <= delta <= window_secs:
            if best_dt is None or upd_dt > best_dt:
                best = dict(c)
                best_dt = upd_dt
    return best


async def _external_message_exists(external_message_id: str, conv_id: Optional[str] = None) -> bool:
    if not external_message_id:
        return False
    if conv_id:
        for m in _MEM_CEBA_HISTORY_MSGS.get(conv_id, []):
            if m.get("external_message_id") == external_message_id:
                return True
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"chat_messages?external_message_id=eq.{quote(external_message_id, safe='')}&select=id&limit=1"
        )
        if rows:
            return True
    return False


async def sync_whatsapp_turn_to_ceba_history(
    *,
    user_id: str,
    user_prompt: Optional[str] = None,
    assistant_reply: Optional[str] = None,
    channel: str = "whatsapp",
    category: str = "ceba_chat",
    media_type: str = "text",
    metadata: Optional[Dict[str, Any]] = None,
    inbound_external_id: Optional[str] = None,
    outbound_external_id: Optional[str] = None,
    created_at: Optional[str] = None,
    session_window_minutes: int = SESSION_WINDOW_MINUTES,
) -> Optional[Dict[str, Any]]:
    """
    Persist a WhatsApp user prompt and/or CEBA reply into `conversations` + `chat_messages`
    (and in-memory fallback) so it appears immediately in CEBA AI Tool page History.
    """
    uid = str(user_id or "").strip()
    ch = str(channel or "whatsapp").strip().lower()
    cat = str(category or "ceba_chat").strip().lower()
    if not uid or ch != "whatsapp" or cat == "verification":
        return None

    meta = dict(metadata) if isinstance(metadata, dict) else {}
    if meta.get("secret_rejected"):
        return None

    clean_prompt = str(user_prompt or "").strip()
    clean_reply = str(assistant_reply or "").strip()
    if clean_prompt and contains_sensitive_secret(clean_prompt):
        return None
    if not clean_prompt and not clean_reply:
        return None

    now_dt = _parse_iso(created_at) or datetime.now(timezone.utc)
    t_in_iso = now_dt.isoformat()
    t_out_dt = now_dt + timedelta(milliseconds=1) if clean_prompt and clean_reply else now_dt
    t_out_iso = t_out_dt.isoformat()

    active_conv = await _find_active_whatsapp_conversation(uid, now_dt, session_window_minutes)
    sb_url, sb_key = _sb_creds()

    if active_conv:
        conv_id = str(active_conv["id"])
        existing_title = str(active_conv.get("title") or "WhatsApp CEBA Chat")
        existing_meta = dict(active_conv.get("metadata") or {}) if isinstance(active_conv.get("metadata"), dict) else {}
        new_title = existing_title
        if _is_generic_title(existing_title) and _is_substantive_prompt(clean_prompt):
            new_title = _make_title(clean_prompt, existing_title)

        added_count = (1 if clean_prompt else 0) + (1 if clean_reply else 0)
        prev_count = int(existing_meta.get("message_count") or len(_MEM_CEBA_HISTORY_MSGS.get(conv_id, [])))
        updated_meta = {
            **existing_meta,
            "source": "whatsapp",
            "channel": "whatsapp",
            "category": cat,
            "media_type": media_type or "text",
            "message_count": prev_count + added_count,
            **({"latest_prompt": _snippet(clean_prompt)} if clean_prompt else {}),
        }
        conv_record = {
            **active_conv,
            "id": conv_id,
            "user_id": uid,
            "device_id": str(active_conv.get("device_id") or uid),
            "title": new_title,
            "source": "whatsapp",
            "channel": "whatsapp",
            "metadata": updated_meta,
            "updated_at": t_out_iso,
        }
        if sb_url and sb_key:
            await _sb_write_with_column_retry(
                f"conversations?id=eq.{quote(conv_id, safe='')}",
                "PATCH",
                {
                    "title": new_title,
                    "source": "whatsapp",
                    "channel": "whatsapp",
                    "metadata": updated_meta,
                    "updated_at": t_out_iso,
                },
                prefer="return=minimal",
            )
    else:
        conv_id = str(uuid.uuid4())
        fallback_title = f"WhatsApp {cat.replace('_', ' ').title()}" if cat != "ceba_chat" else "WhatsApp CEBA Chat"
        new_title = _make_title(clean_prompt, fallback_title) if clean_prompt else fallback_title
        added_count = (1 if clean_prompt else 0) + (1 if clean_reply else 0)
        conv_meta = {
            "source": "whatsapp",
            "channel": "whatsapp",
            "category": cat,
            "media_type": media_type or "text",
            "latest_prompt": _snippet(clean_prompt),
            "message_count": added_count,
        }
        conv_record = {
            "id": conv_id,
            "user_id": uid,
            "device_id": uid,
            "title": new_title,
            "source": "whatsapp",
            "channel": "whatsapp",
            "metadata": conv_meta,
            "created_at": t_in_iso,
            "updated_at": t_out_iso,
        }
        if sb_url and sb_key:
            sc, data = await _sb_write_with_column_retry(
                "conversations",
                "POST",
                conv_record,
                prefer="return=representation",
            )
            if sc and sc < 400 and isinstance(data, list) and data:
                conv_record = {**conv_record, **data[0]}

    _upsert_mem_conv(uid, conv_record)

    async def _persist_single_message(
        role: str,
        content: str,
        msg_ts: str,
        ext_id: Optional[str],
    ) -> None:
        if ext_id and await _external_message_exists(ext_id, conv_id):
            return
        msg_meta = {
            "source": "whatsapp",
            "category": cat,
            "media_type": media_type or "text",
            **{k: v for k, v in meta.items() if not str(k).startswith("_")},
        }
        msg_row: Dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "conversation_id": conv_id,
            "role": role,
            "content": content,
            "source_channel": "whatsapp",
            "external_message_id": ext_id,
            "metadata": msg_meta,
            "created_at": msg_ts,
        }
        if sb_url and sb_key:
            sc, data = await _sb_write_with_column_retry(
                "chat_messages",
                "POST",
                msg_row,
                prefer="return=representation",
            )
            if sc and sc < 400 and isinstance(data, list) and data:
                msg_row = {**msg_row, **data[0]}
        _append_mem_msg(conv_id, msg_row)

    if clean_prompt:
        await _persist_single_message("user", clean_prompt, t_in_iso, inbound_external_id)
    if clean_reply:
        await _persist_single_message("assistant", clean_reply, t_out_iso, outbound_external_id)

    return {
        "conversation_id": conv_id,
        "title": conv_record["title"],
        "updated_at": t_out_iso,
        "source": "whatsapp",
    }


async def _load_raw_whatsapp_ledger(user_id: str, limit: int = 200) -> List[Dict[str, Any]]:
    """Load non-verification WhatsApp ledger rows from ceba_messages & whatsapp_messages."""
    rows_by_key: Dict[str, Dict[str, Any]] = {}
    q_uid = quote(user_id, safe="")

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        ceba_rows = await _sb_get_rows(
            f"ceba_messages?user_id=eq.{q_uid}&channel=eq.whatsapp&order=created_at.asc&limit={limit}"
        )
        wa_rows = await _sb_get_rows(
            f"whatsapp_messages?user_id=eq.{q_uid}&order=created_at.asc&limit={limit}"
        )
    else:
        ceba_rows = []
        wa_rows = []

    try:
        try:
            import api._messaging_channels as mc_mod
        except ImportError:
            import _messaging_channels as mc_mod  # type: ignore
        for m in mc_mod._MEM_CHANNEL_MESSAGES:
            if str(m.get("user_id") or "") == user_id and (m.get("channel") or "whatsapp") == "whatsapp":
                ceba_rows.append(dict(m))
    except Exception:
        pass

    try:
        try:
            import api._whatsapp_ceba as wa_mod
        except ImportError:
            import _whatsapp_ceba as wa_mod  # type: ignore
        for m in wa_mod._MEM_MESSAGES:
            if str(m.get("user_id") or "") == user_id:
                wa_rows.append(dict(m))
    except Exception:
        pass

    def _ingest_row(raw: Dict[str, Any], origin: str) -> None:
        cat = str(raw.get("category") or "ceba_chat").strip().lower()
        if cat == "verification":
            return
        body = str(raw.get("body") or "").strip()
        if not body or contains_sensitive_secret(body):
            return
        direction = str(raw.get("direction") or "outbound").strip().lower()
        role = "user" if direction == "inbound" else "assistant"
        created_at = str(raw.get("created_at") or datetime.now(timezone.utc).isoformat())
        rid = str(raw.get("id") or "")
        pid = str(raw.get("provider_message_id") or "").strip()
        norm_key = f"{role}:{_normalize_whitespace(body)}:{created_at[:19]}"
        if pid and f"pid:{pid}" in rows_by_key:
            return
        if norm_key in rows_by_key:
            return
        entry = {
            "id": rid or str(uuid.uuid5(uuid.NAMESPACE_URL, f"{origin}:{user_id}:{norm_key}")),
            "origin": origin,
            "role": role,
            "content": body,
            "category": cat,
            "media_type": str(raw.get("media_type") or "text"),
            "created_at": created_at,
            "provider_message_id": pid or None,
        }
        rows_by_key[norm_key] = entry
        if pid:
            rows_by_key[f"pid:{pid}"] = entry

    # Deduplicate by keeping unique entries from ceba_messages first, then whatsapp_messages
    for r in ceba_rows:
        _ingest_row(r, "ceba_msg")
    for r in wa_rows:
        _ingest_row(r, "wa")

    unique_entries: Dict[str, Dict[str, Any]] = {}
    for item in rows_by_key.values():
        unique_entries[item["id"]] = item

    ordered = sorted(unique_entries.values(), key=lambda m: str(m.get("created_at") or ""))
    return ordered


def _msg_matches_existing(
    ledger_msg: Dict[str, Any],
    existing_ext_ids: set[str],
    existing_sigs: List[Tuple[str, str, Optional[datetime]]],
) -> bool:
    lid = str(ledger_msg.get("id") or "")
    for prefix in ("ceba_msg:", "wa:", "wa_backfill:"):
        if f"{prefix}{lid}" in existing_ext_ids:
            return True
    role = ledger_msg["role"]
    norm_body = _normalize_whitespace(ledger_msg["content"])
    l_dt = _parse_iso(ledger_msg.get("created_at"))
    for ex_role, ex_body, ex_dt in existing_sigs:
        if ex_role != role or ex_body != norm_body:
            continue
        if l_dt is None or ex_dt is None:
            return True
        if abs((l_dt - ex_dt).total_seconds()) <= 10.0:
            return True
    return False


async def list_synced_whatsapp_history(
    user_id: str,
    *,
    limit: int = 50,
    conversation_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Return all WhatsApp conversations and messages for `user_id`, combining
    synced `conversations`/`chat_messages`, in-memory stores, and synthesized
    30-minute sessions from legacy `ceba_messages`/`whatsapp_messages` rows.
    """
    uid = str(user_id or "").strip()
    cap = max(1, min(100, int(limit)))
    if not uid:
        return {"conversations": [], "messagesByConv": {}, "count": 0, "sensors_connected": False}

    conv_map: Dict[str, Dict[str, Any]] = {}
    msgs_by_conv: Dict[str, List[Dict[str, Any]]] = {}

    q_uid = quote(uid, safe="")
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"conversations?user_id=eq.{q_uid}&source=eq.whatsapp&order=updated_at.desc&limit={cap}"
        )
        if not rows:
            dev_rows = await _sb_get_rows(
                f"conversations?device_id=eq.{q_uid}&order=updated_at.desc&limit={cap}"
            )
            for r in dev_rows:
                meta = r.get("metadata") if isinstance(r.get("metadata"), dict) else {}
                if r.get("source") == "whatsapp" or r.get("channel") == "whatsapp" or meta.get("source") == "whatsapp":
                    rows.append(r)

        for r in rows:
            cid = str(r.get("id") or "")
            upd = str(r.get("updated_at") or "")
            if not cid or _is_suppressed(uid, cid, upd):
                continue
            conv_map[cid] = dict(r)

        if conv_map:
            target_ids = [conversation_id] if (conversation_id and conversation_id in conv_map) else list(conv_map.keys())[:25]
            if target_ids:
                in_clause = ",".join(quote(cid, safe="") for cid in target_ids)
                msg_rows = await _sb_get_rows(
                    f"chat_messages?conversation_id=in.({in_clause})&order=created_at.asc&limit=500"
                )
                for mr in msg_rows:
                    mcid = str(mr.get("conversation_id") or "")
                    if mcid:
                        msgs_by_conv.setdefault(mcid, []).append(dict(mr))

    # Merge in-memory synced conversations & messages
    for mc in _MEM_CEBA_HISTORY_CONVS.get(uid, []):
        cid = str(mc.get("id") or "")
        upd = str(mc.get("updated_at") or "")
        if not cid or _is_suppressed(uid, cid, upd):
            continue
        existing = conv_map.get(cid)
        if not existing or str(upd) >= str(existing.get("updated_at") or ""):
            conv_map[cid] = dict(mc)
        mem_msgs = _MEM_CEBA_HISTORY_MSGS.get(cid, [])
        if mem_msgs:
            cur_list = msgs_by_conv.setdefault(cid, [])
            seen_ids = {str(m.get("id") or "") for m in cur_list}
            seen_ext = {str(m.get("external_message_id") or "") for m in cur_list if m.get("external_message_id")}
            for mm in mem_msgs:
                mid = str(mm.get("id") or "")
                mext = str(mm.get("external_message_id") or "")
                if (mid and mid in seen_ids) or (mext and mext in seen_ext):
                    continue
                cur_list.append(dict(mm))
                if mid:
                    seen_ids.add(mid)
                if mext:
                    seen_ext.add(mext)

    # Synthesize any legacy/unsynced WhatsApp ledger messages into 30-min sessions
    existing_ext_ids: set[str] = set(_MEM_DELETED_EXT_IDS.get(uid, set()))
    existing_sigs: List[Tuple[str, str, Optional[datetime]]] = list(_MEM_DELETED_MSG_SIGS.get(uid, []))
    for clist in msgs_by_conv.values():
        for m in clist:
            if m.get("external_message_id"):
                existing_ext_ids.add(str(m["external_message_id"]))
            existing_sigs.append(
                (
                    "user" if m.get("role") == "user" else "assistant",
                    _normalize_whitespace(str(m.get("content") or "")),
                    _parse_iso(str(m.get("created_at") or "")),
                )
            )

    cleared_dt = _parse_iso(_MEM_CLEARED_BEFORE.get(uid))
    ledger = await _load_raw_whatsapp_ledger(uid, limit=250)
    unsynced = []
    for m in ledger:
        if _msg_matches_existing(m, existing_ext_ids, existing_sigs):
            continue
        if cleared_dt is not None:
            m_dt = _parse_iso(m.get("created_at"))
            if m_dt is not None and m_dt <= cleared_dt:
                continue
        unsynced.append(m)

    if unsynced:
        session_buckets: List[List[Dict[str, Any]]] = []
        cur_bucket: List[Dict[str, Any]] = []
        cur_last_dt: Optional[datetime] = None
        for lm in unsynced:
            ldt = _parse_iso(lm.get("created_at")) or datetime.now(timezone.utc)
            if cur_bucket and cur_last_dt and (ldt - cur_last_dt).total_seconds() > SESSION_WINDOW_MINUTES * 60:
                session_buckets.append(cur_bucket)
                cur_bucket = [lm]
            else:
                cur_bucket.append(lm)
            cur_last_dt = ldt
        if cur_bucket:
            session_buckets.append(cur_bucket)

        for bucket in session_buckets:
            first_ts = str(bucket[0].get("created_at") or "")
            last_ts = str(bucket[-1].get("created_at") or first_ts)
            syn_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"beeyield:wa:{uid}:{first_ts}"))
            if _is_suppressed(uid, syn_id, last_ts):
                continue

            first_user = next(
                (m["content"] for m in bucket if m["role"] == "user" and _is_substantive_prompt(m["content"])),
                None,
            ) or next((m["content"] for m in bucket if m["role"] == "user"), None)
            title = _make_title(first_user, "WhatsApp CEBA Chat") if first_user else "WhatsApp CEBA Chat"
            latest_user = next((m["content"] for m in reversed(bucket) if m["role"] == "user"), None)

            syn_msgs = [
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"beeyield:wa_msg:{uid}:{m['id']}")),
                    "conversation_id": syn_id,
                    "role": m["role"],
                    "content": m["content"],
                    "source_channel": "whatsapp",
                    "created_at": m["created_at"],
                }
                for m in bucket
            ]
            conv_map[syn_id] = {
                "id": syn_id,
                "user_id": uid,
                "title": title,
                "source": "whatsapp",
                "channel": "whatsapp",
                "metadata": {
                    "source": "whatsapp",
                    "channel": "whatsapp",
                    "synthesized": True,
                    "latest_prompt": _snippet(latest_user),
                    "message_count": len(syn_msgs),
                },
                "created_at": first_ts,
                "updated_at": last_ts,
            }
            msgs_by_conv[syn_id] = syn_msgs

    # Format final response objects
    final_convs: List[Dict[str, Any]] = []
    final_msgs_by_conv: Dict[str, List[Dict[str, Any]]] = {}

    sorted_convs = sorted(
        conv_map.values(),
        key=lambda c: str(c.get("updated_at") or ""),
        reverse=True,
    )[:cap]

    for c in sorted_convs:
        cid = str(c["id"])
        if conversation_id and cid != conversation_id:
            continue
        raw_msgs = sorted(msgs_by_conv.get(cid, []), key=lambda m: str(m.get("created_at") or ""))
        formatted_msgs = [
            {
                "id": str(m.get("id") or uuid.uuid4()),
                "role": "assistant" if m.get("role") == "assistant" else "user",
                "content": str(m.get("content") or ""),
                "source_channel": str(m.get("source_channel") or "whatsapp"),
                "created_at": m.get("created_at"),
            }
            for m in raw_msgs
            if str(m.get("content") or "").strip()
        ]
        meta = c.get("metadata") if isinstance(c.get("metadata"), dict) else {}
        latest_user_msg = next((m["content"] for m in reversed(formatted_msgs) if m["role"] == "user"), None)
        latest_prompt = _snippet(latest_user_msg) or meta.get("latest_prompt")
        title = str(c.get("title") or "WhatsApp CEBA Chat")
        msg_count = len(formatted_msgs) if formatted_msgs else int(meta.get("message_count") or 0)

        final_convs.append(
            {
                "id": cid,
                "title": title,
                "updated_at": str(c.get("updated_at") or datetime.now(timezone.utc).isoformat()),
                "source": "whatsapp",
                "channel": "whatsapp",
                "latest_prompt": latest_prompt,
                "message_count": msg_count,
                "search_text": _build_search_text(formatted_msgs, title=title, latest_prompt=latest_prompt),
            }
        )
        final_msgs_by_conv[cid] = formatted_msgs

    return {
        "conversations": final_convs,
        "messagesByConv": final_msgs_by_conv,
        "count": len(final_convs),
        "sensors_connected": False,
    }


async def delete_synced_history_conversation(user_id: str, conversation_id: str) -> Dict[str, Any]:
    """Delete a synced CEBA conversation strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    cid = str(conversation_id or "").strip()
    if not uid or not cid:
        return {"ok": False, "deleted": False, "error": "Invalid conversation_id"}

    # Enforce strict ownership check before touching anything
    mem_owned = any(str(c.get("id")) == cid for c in _MEM_CEBA_HISTORY_CONVS.get(uid, []))
    other_mem_owned = any(
        other_uid != uid and any(str(c.get("id")) == cid for c in convs)
        for other_uid, convs in _MEM_CEBA_HISTORY_CONVS.items()
    )
    if other_mem_owned and not mem_owned:
        return {"ok": False, "deleted": False, "error": "Not found"}

    sb_url, sb_key = _sb_creds()
    sb_owned = False
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"conversations?id=eq.{quote(cid, safe='')}&select=id,user_id,device_id&limit=1"
        )
        if rows:
            row = rows[0]
            owner_match = str(row.get("user_id") or "") == uid or (
                not row.get("user_id") and str(row.get("device_id") or "") == uid
            )
            if not owner_match:
                return {"ok": False, "deleted": False, "error": "Not found"}
            sb_owned = True

    msgs_to_tombstone: List[Dict[str, Any]] = list(_MEM_CEBA_HISTORY_MSGS.get(cid, []))
    if sb_url and sb_key and sb_owned:
        sb_msgs = await _sb_get_rows(
            f"chat_messages?conversation_id=eq.{quote(cid, safe='')}&select=role,content,created_at,external_message_id&limit=500"
        )
        if sb_msgs:
            msgs_to_tombstone.extend(sb_msgs)
    _record_deleted_messages(uid, msgs_to_tombstone)

    _MEM_DELETED_CONV_IDS.setdefault(uid, set()).add(cid)
    if uid in _MEM_CEBA_HISTORY_CONVS:
        _MEM_CEBA_HISTORY_CONVS[uid] = [
            c for c in _MEM_CEBA_HISTORY_CONVS[uid] if str(c.get("id")) != cid
        ]
    if mem_owned:
        _MEM_CEBA_HISTORY_MSGS.pop(cid, None)

    if sb_url and sb_key and sb_owned:
        q_cid = quote(cid, safe="")
        q_uid = quote(uid, safe="")
        await _sb_delete(f"chat_messages?conversation_id=eq.{q_cid}")
        await _sb_delete(f"conversations?id=eq.{q_cid}&user_id=eq.{q_uid}")

    return {"ok": True, "deleted": True, "conversation_id": cid}


async def clear_synced_history(user_id: str, before_iso: Optional[str] = None) -> Dict[str, Any]:
    """Clear all WhatsApp CEBA history for `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return {"ok": False, "cleared": False}
    cutoff_iso = before_iso or datetime.now(timezone.utc).isoformat()
    cutoff_dt = _parse_iso(cutoff_iso) or datetime.now(timezone.utc)
    _MEM_CLEARED_BEFORE[uid] = cutoff_dt.isoformat()

    kept: List[Dict[str, Any]] = []
    for c in _MEM_CEBA_HISTORY_CONVS.get(uid, []):
        cid = str(c.get("id") or "")
        udt = _parse_iso(str(c.get("updated_at") or ""))
        if udt is None or udt <= cutoff_dt:
            _MEM_DELETED_CONV_IDS.setdefault(uid, set()).add(cid)
            _record_deleted_messages(uid, _MEM_CEBA_HISTORY_MSGS.get(cid, []))
            _MEM_CEBA_HISTORY_MSGS.pop(cid, None)
        else:
            kept.append(c)
    _MEM_CEBA_HISTORY_CONVS[uid] = kept

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_uid = quote(uid, safe="")
        rows = await _sb_get_rows(
            f"conversations?user_id=eq.{q_uid}&source=eq.whatsapp&select=id,updated_at&limit=200"
        )
        for r in rows:
            cid = str(r.get("id") or "")
            udt = _parse_iso(str(r.get("updated_at") or ""))
            if cid and (udt is None or udt <= cutoff_dt):
                await _sb_delete(f"chat_messages?conversation_id=eq.{quote(cid, safe='')}")
                await _sb_delete(f"conversations?id=eq.{quote(cid, safe='')}&user_id=eq.{q_uid}")

    return {"ok": True, "cleared": True, "cleared_before": cutoff_dt.isoformat()}


def register_ceba_history_routes(app: FastAPI) -> None:
    """Register JWT-authenticated CEBA WhatsApp history routes on FastAPI."""

    @app.get("/api/v1/ceba/history/whatsapp")
    @app.get("/api/v1/ceba/history/whatsapp/")
    async def get_ceba_whatsapp_history(
        request: Request,
        limit: int = 50,
        conversation_id: Optional[str] = None,
    ):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_history_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"ceba_history_get:{uid}", max_requests=120, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        result = await list_synced_whatsapp_history(uid, limit=limit, conversation_id=conversation_id)
        return JSONResponse(content=result, headers=cors)

    @app.delete("/api/v1/ceba/history/{conversation_id}")
    @app.delete("/api/v1/ceba/history/{conversation_id}/")
    async def delete_ceba_history_item(request: Request, conversation_id: str):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_history_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"ceba_history_del:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        res = await delete_synced_history_conversation(uid, conversation_id)
        status_code = 200 if res.get("ok") else 404
        return JSONResponse(status_code=status_code, content=res, headers=cors)

    @app.delete("/api/v1/ceba/history")
    @app.delete("/api/v1/ceba/history/")
    async def clear_ceba_history_endpoint(request: Request, before: Optional[str] = None):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_history_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"ceba_history_clear:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        res = await clear_synced_history(uid, before_iso=before)
        return JSONResponse(content=res, headers=cors)
