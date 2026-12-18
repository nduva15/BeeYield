"""
CEBA AI Cross-Session Persistent Memory Engine (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Provides strictly per-user persistent memory (`public.ceba_memories`) with
bounded in-memory fallback `_MEM_MEMORIES_BY_USER` when Supabase credentials are
not configured.
"""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore

logger = logging.getLogger("beeyield.ceba_memory")

VALID_MEMORY_CATEGORIES = frozenset(
    {
        "preference",
        "apiary_fact",
        "hive_fact",
        "schedule",
        "goal",
        "general",
    }
)

_MEM_MEMORIES_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_MAX_USERS = 1000
_MEM_MAX_PER_USER = 100

_SECRET_LEAK_RE = re.compile(
    r"(?:eyJ[A-Za-z0-9_\-]{10,}\.|sk_live_|sk_test_|sk-ant-|sk-proj-|AIzaSy|ghp_|password\s*[:=]|api[_\s-]?key\s*[:=]|secret\s*[:=])",
    re.IGNORECASE,
)


def contains_sensitive_secret(text: str) -> bool:
    """Return True if text appears to contain a JWT, API key, password, or secret."""
    return bool(_SECRET_LEAK_RE.search(str(text or "")))


def clamp_memory_category(category: Optional[str]) -> str:
    """Clamp memory category to the ceba_memories CHECK constraint enum."""
    cleaned = str(category or "general").strip().lower()
    return cleaned if cleaned in VALID_MEMORY_CATEGORIES else "general"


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


def _slugify_key(raw: str, prefix: str = "fact") -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (raw or "").strip().lower()).strip("_")
    if not slug:
        slug = uuid.uuid4().hex[:8]
    return f"{prefix}_{slug[:48]}" if prefix and not slug.startswith(prefix) else slug[:64]


def _trim_mem_store(user_id: str) -> None:
    if len(_MEM_MEMORIES_BY_USER) > _MEM_MAX_USERS:
        _MEM_MEMORIES_BY_USER.clear()
    rows = _MEM_MEMORIES_BY_USER.get(user_id)
    if rows and len(rows) > _MEM_MAX_PER_USER:
        del rows[_MEM_MAX_PER_USER:]


async def list_memories(user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    """List persistent memories strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(200, int(limit)))

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_memories"
                    f"?user_id=eq.{quote(uid, safe='')}&order=is_pinned.desc,updated_at.desc&limit={cap}",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list):
                        return data
        except Exception as exc:
            logger.warning("Supabase list_memories failed: %s", exc)

    rows = list(_MEM_MEMORIES_BY_USER.get(uid, []))
    rows.sort(
        key=lambda r: (
            1 if r.get("is_pinned") else 0,
            str(r.get("updated_at") or ""),
        ),
        reverse=True,
    )
    return [dict(r) for r in rows[:cap]]


async def upsert_memory(
    user_id: str,
    *,
    memory_key: str,
    content: str,
    category: str = "general",
    source_channel: str = "dashboard",
    is_pinned: bool = False,
    confidence: float = 1.0,
) -> Dict[str, Any]:
    """Upsert a memory fact strictly for `user_id`."""
    uid = str(user_id or "").strip()
    clean_content = re.sub(r"\s+", " ", str(content or "")).strip()[:600]
    clean_key = re.sub(r"[^a-zA-Z0-9._:-]+", "_", str(memory_key or "").strip()).strip("_")[:80]
    if not clean_key:
        clean_key = _slugify_key(clean_content)
    if not uid or not clean_content:
        raise ValueError("user_id and non-empty content are required")
    if contains_sensitive_secret(clean_content) or contains_sensitive_secret(str(memory_key or "")):
        raise ValueError("Memory content cannot store sensitive tokens, passwords, or API keys.")

    clamped_cat = clamp_memory_category(category)
    if isinstance(confidence, bool):
        raise ValueError("confidence must be a number between 0 and 1")
    try:
        conf_float = float(confidence)
    except (TypeError, ValueError) as exc:
        raise ValueError("confidence must be a number between 0 and 1") from exc
    if conf_float != conf_float:  # NaN check
        raise ValueError("confidence must be a number between 0 and 1")
    conf_val = round(max(0.0, min(1.0, conf_float)), 2)

    now_iso = datetime.now(timezone.utc).isoformat()
    existing_mem = next(
        (m for m in _MEM_MEMORIES_BY_USER.get(uid, []) if m.get("memory_key") == clean_key),
        None,
    )
    record: Dict[str, Any] = {
        "id": str(existing_mem["id"]) if existing_mem and existing_mem.get("id") else str(uuid.uuid4()),
        "user_id": uid,
        "memory_key": clean_key,
        "category": clamped_cat,
        "content": clean_content,
        "source_channel": str(source_channel or "dashboard").strip()[:32] or "dashboard",
        "confidence": conf_val,
        "is_pinned": bool(is_pinned),
        "last_used_at": existing_mem.get("last_used_at") if existing_mem else None,
        "created_at": existing_mem.get("created_at") if existing_mem else now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_memories?on_conflict=user_id,memory_key",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=representation"),
                    json={
                        "user_id": uid,
                        "memory_key": clean_key,
                        "category": clamped_cat,
                        "content": clean_content,
                        "source_channel": record["source_channel"],
                        "confidence": conf_val,
                        "is_pinned": bool(is_pinned),
                        "updated_at": now_iso,
                    },
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase upsert_memory failed: %s", exc)

    bucket = _MEM_MEMORIES_BY_USER.setdefault(uid, [])
    bucket[:] = [m for m in bucket if m.get("memory_key") != clean_key]
    bucket.insert(0, dict(record))
    _trim_mem_store(uid)
    return record


async def delete_memory(user_id: str, memory_id_or_key: str) -> bool:
    """Delete a memory by `id` or `memory_key` strictly for `user_id`."""
    uid = str(user_id or "").strip()
    target = str(memory_id_or_key or "").strip()
    if not uid or not target:
        return False

    deleted = False
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        is_uuid = bool(re.fullmatch(r"[0-9a-fA-F-]{32,36}", target))
        col = "id" if is_uuid else "memory_key"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.delete(
                    f"{sb_url}/rest/v1/ceba_memories?user_id=eq.{quote(uid, safe='')}&{col}=eq.{quote(target, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                )
                if resp.status_code < 400:
                    data = resp.json() if resp.content else []
                    if isinstance(data, list) and len(data) > 0:
                        deleted = True
        except Exception as exc:
            logger.warning("Supabase delete_memory failed: %s", exc)

    bucket = _MEM_MEMORIES_BY_USER.get(uid, [])
    before = len(bucket)
    target_low = target.lower()
    remaining = [
        m
        for m in bucket
        if str(m.get("id") or "") != target
        and str(m.get("memory_key") or "").lower() != target_low
    ]
    if len(remaining) < before:
        _MEM_MEMORIES_BY_USER[uid] = remaining
        deleted = True

    return deleted


async def clear_memories(user_id: str) -> int:
    """Clear all memories for `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return 0
    bucket = _MEM_MEMORIES_BY_USER.pop(uid, [])
    count = len(bucket)
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.delete(
                    f"{sb_url}/rest/v1/ceba_memories?user_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                )
                if resp.status_code < 400 and resp.content:
                    data = resp.json()
                    if isinstance(data, list):
                        count = max(count, len(data))
        except Exception as exc:
            logger.warning("Supabase clear_memories failed: %s", exc)
    return count


def extract_memory_candidates(text: str) -> List[Dict[str, Any]]:
    """
    Deterministic extractor for safe domain/preference memory facts.
    Never extracts secrets, JWTs, or API keys.
    """
    raw = (text or "").strip()
    if not raw or _SECRET_LEAK_RE.search(raw):
        return []

    candidates: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()

    def _add(key: str, category: str, content: str, is_pinned: bool = False) -> None:
        clean = re.sub(r"\s+", " ", content).strip().rstrip(".")
        if not clean or len(clean) < 4 or _SECRET_LEAK_RE.search(clean):
            return
        cat = clamp_memory_category(category)
        if key not in seen_keys:
            seen_keys.add(key)
            candidates.append(
                {
                    "memory_key": key,
                    "category": cat,
                    "content": clean[:400],
                    "is_pinned": is_pinned,
                    "confidence": 0.95,
                }
            )

    # Explicit "Remember that ..." / "Kumbuka ..."
    m_rem = re.match(
        r"^(?:please\s+)?(?:remember(?:\s+that)?|kumbuka(?:\s+kwamba)?)\s+(.+)$",
        raw,
        re.IGNORECASE,
    )
    if m_rem:
        fact = m_rem.group(1).strip()
        low = fact.lower()
        cat = "general"
        if any(w in low for w in ("prefer", "language", "kiswahili", "swahili", "english", "brief")):
            cat = "preference"
        elif any(w in low for w in ("apiary", "yard", "shamba", "kibwezi", "location", "forage")):
            cat = "apiary_fact"
        elif any(w in low for w in ("hive", "mzinga", "langstroth", "ktbh", "frame", "queen", "colony")):
            cat = "hive_fact"
        elif any(w in low for w in ("morning", "evening", "hour", "schedule", "every", "am", "pm")):
            cat = "schedule"
        elif any(w in low for w in ("goal", "target", "harvest", "kg", "yield")):
            cat = "goal"
        _add(_slugify_key(fact, "mem"), cat, fact, is_pinned=True)
        return candidates

    # Language preference: "I prefer Kiswahili" / "Always alert me in Swahili" / "Napendelea Kiswahili"
    m_lang = re.search(
        r"\b(?:i\s+prefer|always\s+(?:reply|alert|message|talk\s+to)\s+me\s+in|napendelea)\s+(kiswahili|swahili|english)\b",
        raw,
        re.IGNORECASE,
    )
    if m_lang:
        lang_word = m_lang.group(1).title()
        _add("preferred_language", "preference", f"User prefers {lang_word} for messaging replies and alerts.", is_pinned=True)

    # Generic "I prefer ..." / "Napendelea ..."
    if not m_lang:
        m_pref = re.search(r"\b(?:i\s+prefer|napendelea)\s+([^.!?\n]{4,140})", raw, re.IGNORECASE)
        if m_pref:
            pref_val = m_pref.group(1).strip()
            _add(_slugify_key(pref_val, "pref"), "preference", f"User preference: {pref_val}", is_pinned=False)

    # Primary apiary / yard / hive system facts
    m_apiary = re.search(r"\bmy\s+(?:primary|main)\s+(?:apiary|yard|shamba)\s+is\s+([^.!?\n]{3,120})", raw, re.IGNORECASE)
    if m_apiary:
        _add("primary_apiary", "apiary_fact", f"Primary apiary: {m_apiary.group(1).strip()}", is_pinned=True)

    m_hives = re.search(
        r"\bmy\s+(?:[A-Za-z0-9_-]+\s+)?(?:yard|apiary|hives?)\s+(?:uses?|has|have)\s+([^.!?\n]{4,120})",
        raw,
        re.IGNORECASE,
    )
    if m_hives and any(w in m_hives.group(1).lower() for w in ("langstroth", "ktbh", "top-bar", "log", "frame")):
        _add("hive_equipment", "hive_fact", m_hives.group(0).strip(), is_pinned=True)

    m_goal = re.search(r"\bmy\s+(?:harvest|yield|season)\s+goal\s+is\s+([^.!?\n]{3,100})", raw, re.IGNORECASE)
    if m_goal:
        _add("harvest_goal", "goal", f"Harvest goal: {m_goal.group(1).strip()}", is_pinned=True)

    return candidates


async def retrieve_relevant_memories(
    user_id: str,
    query: str = "",
    limit: int = 12,
) -> List[Dict[str, Any]]:
    """
    Score pinned + keyword-matched + recently updated memories strictly for `user_id`
    and update `last_used_at` for retrieved rows.
    """
    rows = await list_memories(user_id, limit=100)
    if not rows:
        return []

    tokens = {
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", (query or "").lower())
        if tok not in {"the", "and", "for", "with", "that", "this", "from", "are", "how", "what"}
    }

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for idx, row in enumerate(rows):
        score = 0.0
        if row.get("is_pinned"):
            score += 3.0
        hay = f"{row.get('memory_key', '')} {row.get('category', '')} {row.get('content', '')}".lower()
        if tokens:
            hits = sum(1 for t in tokens if t in hay)
            score += hits * 2.0
        # Slight recency bonus preserving list order
        score += max(0.0, 1.0 - (idx * 0.02))
        scored.append((score, row))

    scored.sort(key=lambda item: item[0], reverse=True)
    selected = [dict(r) for _, r in scored[: max(1, min(25, limit))]]

    now_iso = datetime.now(timezone.utc).isoformat()
    selected_keys = {str(r.get("memory_key") or "") for r in selected}
    for m in _MEM_MEMORIES_BY_USER.get(str(user_id), []):
        if str(m.get("memory_key") or "") in selected_keys:
            m["last_used_at"] = now_iso

    return selected


def format_memories_for_prompt(memories: List[Dict[str, Any]]) -> str:
    """Format compact persistent user memories into a concise system-prompt block."""
    if not memories:
        return ""
    lines: List[str] = []
    for m in memories[:12]:
        if isinstance(m, str):
            text = m.strip()
            if text:
                lines.append(f"- {text}")
            continue
        if not isinstance(m, dict):
            continue
        cat = str(m.get("category") or "general")
        key = str(m.get("memory_key") or "").strip()
        content = str(m.get("content") or "").strip()
        if not content:
            continue
        pin = "[pinned] " if m.get("is_pinned") else ""
        label = f"{cat}/{key}" if key else cat
        lines.append(f"- {pin}({label}): {content}")
    return "\n".join(lines)
