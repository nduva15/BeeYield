"""
CEBA AI Field Scheduler, Compound Voice-to-Log, Pollination & Spray Safety Coordinator (Pillar 3).

Self-contained Vercel-native module inside `api/` (pure Python stdlib + fastapi/httpx/pydantic).
Zero imports from `/backend`, `numpy`, or `scipy`.

Implements:
  1. Per-user scheduled job CRUD on `public.ceba_scheduled_jobs` with bounded `_MEM_SCHEDULED_JOBS` fallback.
  2. Compound Voice-to-Log engine (`parse_compound_field_log`, `execute_voice_to_log`) supporting EN & Kiswahili.
  3. Pollination & Spray Safety Coordinator (`create_pollination_schedule_plan`) with 12h & 2h spray warnings.
  4. Morning Field Prep Checklist (`build_morning_prep_checklist`) aggregating jobs, tasks, and hive episodes.
  5. Due-job dispatcher (`dispatch_due_scheduled_jobs`) with honest `dry_run` fallback.
  6. FastAPI route registration (`register_field_scheduler_routes`).
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone, tzinfo
import inspect
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._ceba_recipes import validate_timezone_name
    from api._security_guards import check_rate_limit, strict_cors_headers
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _ceba_recipes import validate_timezone_name  # type: ignore
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_field_scheduler")

_MEM_SCHEDULED_JOBS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_MAX_USERS = 1000
_MEM_MAX_PER_USER = 100

_DEFAULT_TIMEZONE = "Africa/Nairobi"

JOB_TYPES = frozenset(
    {
        "inspection_followup",
        "feeding_reminder",
        "pollination_placement",
        "bloom_window_check",
        "spray_safety_warning",
        "morning_prep_checklist",
        "varroa_recheck",
        "custom_reminder",
    }
)

VALID_JOB_STATUSES = frozenset({"pending", "dispatched", "completed", "cancelled", "failed"})
VALID_CHANNELS = frozenset({"auto", "whatsapp", "sms", "telegram", "imessage"})

_FALLBACK_TZ_OFFSETS_MIN: Dict[str, int] = {
    "utc": 0,
    "etc/utc": 0,
    "gmt": 0,
    "africa/nairobi": 180,
    "africa/kampala": 180,
    "africa/dar_es_salaam": 180,
    "africa/addis_ababa": 180,
    "africa/mogadishu": 180,
    "africa/juba": 120,
    "africa/kigali": 120,
    "africa/bujumbura": 120,
    "africa/johannesburg": 120,
    "africa/cairo": 120,
    "africa/lagos": 60,
    "africa/accra": 0,
    "eat": 180,
    "cat": 120,
    "wat": 60,
    "europe/london": 0,
    "america/new_york": -300,
    "america/chicago": -360,
    "america/los_angeles": -480,
}

_NUMBER_WORDS: Dict[str, int] = {
    "a": 1,
    "an": 1,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "moja": 1,
    "mbili": 2,
    "tatu": 3,
    "nne": 4,
    "tano": 5,
    "sita": 6,
    "saba": 7,
    "nane": 8,
    "tisa": 9,
    "kumi": 10,
}

_WEEKDAY_MAP: Dict[str, Tuple[int, str, str]] = {
    "monday": (0, "Monday", "Jumatatu"),
    "mon": (0, "Monday", "Jumatatu"),
    "jumatatu": (0, "Monday", "Jumatatu"),
    "tuesday": (1, "Tuesday", "Jumanne"),
    "tue": (1, "Tuesday", "Jumanne"),
    "tues": (1, "Tuesday", "Jumanne"),
    "jumanne": (1, "Tuesday", "Jumanne"),
    "wednesday": (2, "Wednesday", "Jumatano"),
    "wed": (2, "Wednesday", "Jumatano"),
    "jumatano": (2, "Wednesday", "Jumatano"),
    "thursday": (3, "Thursday", "Alhamisi"),
    "thu": (3, "Thursday", "Alhamisi"),
    "thur": (3, "Thursday", "Alhamisi"),
    "thurs": (3, "Thursday", "Alhamisi"),
    "alhamisi": (3, "Thursday", "Alhamisi"),
    "friday": (4, "Friday", "Ijumaa"),
    "fri": (4, "Friday", "Ijumaa"),
    "ijumaa": (4, "Friday", "Ijumaa"),
    "saturday": (5, "Saturday", "Jumamosi"),
    "sat": (5, "Saturday", "Jumamosi"),
    "jumamosi": (5, "Saturday", "Jumamosi"),
    "sunday": (6, "Sunday", "Jumapili"),
    "sun": (6, "Sunday", "Jumapili"),
    "jumapili": (6, "Sunday", "Jumapili"),
}

_SWAHILI_MARKERS_RE = re.compile(
    r"\b(?:nimelisha|mzinga|mizinga|maji\s+ya\s+sukari|nikaona|nimeona|seli\s+za\s+malkia|malkia|"
    r"nikumbushe|kumbusha|alhamisi|jumatatu|jumanne|jumatano|ijumaa|jumamosi|jumapili|"
    r"kesho|leo|asubuhi|mchana|jioni|usiku|alfajiri|alasiri|saa\s+\d|kwenye|utitiri|siafu|"
    r"nimegawa|tuligawa|limegawanyika|wamegawanyika|wamehama|limehama|nyegere|ukame|kundi)\b",
    re.IGNORECASE,
)

_HIVE_REF_RE = re.compile(
    r"\b(?:(?:hive|mzinga)\s*#?\s*([A-Za-z0-9_-]+)|([A-Z]{2,5}-\d{1,5}))\b",
    re.IGNORECASE,
)

_FEED_PATTERNS: List[Tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:sugar\s+syrup|maji\s+ya\s+sukari|syrup|shira)\b", re.IGNORECASE), "sugar syrup"),
    (re.compile(r"\b(?:pollen\s+patt(?:y|ies)|unga\s+wa\s+chavua|pollen)\b", re.IGNORECASE), "pollen patty"),
    (re.compile(r"\b(?:fondant|bee\s+candy|candy\s+board)\b", re.IGNORECASE), "fondant"),
    (re.compile(r"\b(?:clean\s+water|water|maji\s+safi|maji)\b", re.IGNORECASE), "water"),
    (re.compile(r"\b(?:sugar|sukari)\b", re.IGNORECASE), "sugar feed"),
]

_QUEEN_CELL_COUNT_RE = re.compile(
    r"\b(?:(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:un)?capped\s+|open\s+|sealed\s+)?queen\s+cells?|"
    r"seli\s+(\d+|moja|mbili|tatu|nne|tano|sita|saba|nane|tisa|kumi)?\s*(?:za\s+)?malkia|"
    r"queen\s+cells?)\b",
    re.IGNORECASE,
)

VALID_ABSCONDING_TRIGGERS = frozenset(
    {
        "dearth",
        "water_deficit",
        "ants",
        "shb",
        "honey_badger",
        "wasp_hornet",
        "heat_stress",
        "pesticide",
        "disturbance_inspection",
        "unknown",
    }
)

# Strictly aligned with public.colony_event_logs.absconding_trigger CHECK enum in
# supabase/migrations/20261219180000_prd15_prd16_framesense_swarm_shadow_triage.sql.
# Specific triggers (honey_badger, wasp_hornet) precede generic predator fallback.
_ABSCONDING_TRIGGER_PATTERNS: List[Tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:ants?|siafu|mchwa)\b", re.IGNORECASE), "ants"),
    (re.compile(r"\b(?:honey\s+badger|badger|nyegere|ratel)\b", re.IGNORECASE), "honey_badger"),
    (re.compile(r"\b(?:wasps?|hornets?|nyigu)\b", re.IGNORECASE), "wasp_hornet"),
    (re.compile(r"\b(?:water(?:\s+deficit|\s+shortage)?|no\s+water|thirst|maji|ukosefu\s+wa\s+maji)\b", re.IGNORECASE), "water_deficit"),
    (re.compile(r"\b(?:heat(?:\s+stress)?|hot|joto|overheat(?:ed|ing)?)\b", re.IGNORECASE), "heat_stress"),
    (re.compile(r"\b(?:dearth|drought|ukame|kiangazi|no\s+forage|starv(?:ed|ation))\b", re.IGNORECASE), "dearth"),
    (re.compile(r"\b(?:shb|small\s+hive\s+beetle|hive\s+beetle|beetles?|mbawakawa)\b", re.IGNORECASE), "shb"),
    (re.compile(r"\b(?:pesticides?|spray(?:ed|ing)?|chemical(?:s)?|dawa|sumu)\b", re.IGNORECASE), "pesticide"),
    (re.compile(r"\b(?:disturbance|disturbed|inspection|inspected|kagua|usumbufu)\b", re.IGNORECASE), "disturbance_inspection"),
    (re.compile(r"\b(?:wax\s+moth|moths?|nondo|varroa|mites?|utitiri|predators?|skunk|birds?)\b", re.IGNORECASE), "unknown"),
]

_SPLIT_EVENT_RE = re.compile(
    r"\b(?:split\s+(?:the\s+|my\s+)?hive|made\s+a\s+split|did\s+a\s+split|performed\s+a\s+split|"
    r"split\s+colony|nimegawa\s+mzinga|tuligawa\s+mzinga|nimegawa|tuligawa|tumegawa)\b",
    re.IGNORECASE,
)

_SWARM_DEPARTED_RE = re.compile(
    r"\b(?:swarm\s+(?:left|departed|issued|took\s+off|gone|escaped)|"
    r"kundi\s+limegawanyika|nyuki\s+wamegawanyika|wamegawanyika\s+na\s+kuondoka|"
    r"waligawanyika|kundi\s+limeondoka|swarm\s+imetoka)\b",
    re.IGNORECASE,
)

_ABSCOND_EVENT_RE = re.compile(
    r"\b(?:abscond(?:ed|ing|ment)?|hive\s+(?:is\s+)?empty|colony\s+left|"
    r"bees?\s+(?:left|fled|abandoned|deserted|gone)|deserted\s+hive|"
    r"nyuki\s+wamehama|wamehama\s+mzinga|mzinga\s+(?:uko\s+|ni\s+)?tupu|wamekimbia|"
    r"walihama|nyuki\s+walihama|wametoka\s+wote)\b",
    re.IGNORECASE,
)

_WEEKLY_INSPECTION_RE = re.compile(
    r"\b(?:weekly\s+inspection|inspected|inspection|checked\s+brood|brood\s+check|"
    r"ukaguzi\s+wa\s+wiki|nimekagua|tulikagua|kagua\s+mzinga)\b",
    re.IGNORECASE,
)


def _extract_absconding_trigger_detail(text: str) -> Tuple[str, Optional[str]]:
    for pat, label in _ABSCONDING_TRIGGER_PATTERNS:
        m = pat.search(text or "")
        if m:
            return label, m.group(0).strip().lower()
    return "unknown", None


def _extract_absconding_trigger(text: str) -> str:
    label, _ = _extract_absconding_trigger_detail(text)
    return label


def _extract_queen_cell_details(clause: str) -> Tuple[Optional[int], Optional[str]]:
    m = _QUEEN_CELL_COUNT_RE.search(clause or "")
    count: Optional[int] = None
    if m:
        raw_num = (m.group(1) or m.group(2) or "").strip().lower()
        if raw_num.isdigit():
            count = int(raw_num)
        elif raw_num in _NUMBER_WORDS:
            count = _NUMBER_WORDS[raw_num]
    if count is None:
        m_after = re.search(
            r"\bseli\s+za\s+malkia\s+(\d+|moja|mbili|tatu|nne|tano|sita|saba|nane|tisa|kumi)\b",
            clause or "",
            re.IGNORECASE,
        )
        if m_after:
            tok = m_after.group(1).strip().lower()
            count = int(tok) if tok.isdigit() else _NUMBER_WORDS.get(tok)

    low = (clause or "").lower()
    capped_state: Optional[str] = None
    if re.search(r"\b(?:uncapped|open|unsealed|hazijafungwa|wazi)\b", low):
        capped_state = "uncapped"
    elif re.search(r"\b(?:capped|sealed|zimefungwa|zilizofungwa)\b", low):
        capped_state = "capped"
    return count, capped_state


def _extract_colony_events_from_clause(clause: str, hive_name: str) -> List[Dict[str, Any]]:
    events: List[Dict[str, Any]] = []
    if not clause:
        return events
    low = clause.lower()

    if _SPLIT_EVENT_RE.search(clause):
        events.append(
            {
                "hive_name": hive_name,
                "event_type": "split_performed",
                "summary": clause,
            }
        )

    if _SWARM_DEPARTED_RE.search(clause):
        events.append(
            {
                "hive_name": hive_name,
                "event_type": "swarm_departed",
                "summary": clause,
            }
        )

    if _ABSCOND_EVENT_RE.search(clause):
        trigger, raw_keyword = _extract_absconding_trigger_detail(clause)
        abs_event: Dict[str, Any] = {
            "hive_name": hive_name,
            "event_type": "absconding_event",
            "absconding_trigger": trigger,
            "summary": clause,
        }
        if raw_keyword:
            abs_event["raw_trigger_keyword"] = raw_keyword
        events.append(abs_event)

    if _QUEEN_CELL_COUNT_RE.search(clause) or re.search(r"\b(?:seli\s+za\s+malkia|queen\s+cells?)\b", low):
        qc_count, capped_state = _extract_queen_cell_details(clause)
        events.append(
            {
                "hive_name": hive_name,
                "event_type": "queen_cells",
                "queen_cell_count": qc_count,
                "capped_state": capped_state,
                "capped": (capped_state == "capped") if capped_state is not None else None,
                "summary": clause,
            }
        )

    if _WEEKLY_INSPECTION_RE.search(clause) or (
        re.search(r"\bbrood\b", low) and re.search(r"\b(?:stores?|honey|asali|queen|malkia)\b", low)
    ):
        events.append(
            {
                "hive_name": hive_name,
                "event_type": "weekly_inspection",
                "summary": clause,
            }
        )

    return events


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


def _trim_mem(user_id: Optional[str] = None) -> None:
    if len(_MEM_SCHEDULED_JOBS) > _MEM_MAX_USERS:
        excess = len(_MEM_SCHEDULED_JOBS) - _MEM_MAX_USERS
        for k in list(_MEM_SCHEDULED_JOBS.keys())[:excess]:
            _MEM_SCHEDULED_JOBS.pop(k, None)
    if user_id:
        rows = _MEM_SCHEDULED_JOBS.get(user_id)
        if rows and len(rows) > _MEM_MAX_PER_USER:
            del rows[_MEM_MAX_PER_USER:]


def _get_tzinfo(tz_name: Optional[str]) -> tzinfo:
    raw = str(tz_name or "").strip() or _DEFAULT_TIMEZONE
    upper = raw.upper()
    if upper in ("UTC", "GMT", "ETC/UTC", "ETC/GMT"):
        return timezone.utc
    try:
        return ZoneInfo(raw)
    except (ZoneInfoNotFoundError, KeyError, ValueError, Exception):
        offset_min = _FALLBACK_TZ_OFFSETS_MIN.get(raw.lower())
        if offset_min is not None:
            return timezone(timedelta(minutes=offset_min))
        if raw == _DEFAULT_TIMEZONE or upper in ("EAT", "AFRICA/NAIROBI"):
            return timezone(timedelta(hours=3))
        return timezone.utc


def _resolve_tz_name(raw_tz: Any) -> str:
    if raw_tz is None or str(raw_tz).strip() == "":
        return _DEFAULT_TIMEZONE
    validated = validate_timezone_name(raw_tz)
    if not validated:
        raise ValueError("timezone must be a valid IANA timezone string")
    return validated


def _parse_iso_to_utc(raw_dt: Any, *, tz_name: str = _DEFAULT_TIMEZONE) -> datetime:
    if isinstance(raw_dt, datetime):
        dt = raw_dt
    else:
        text = str(raw_dt or "").strip()
        if not text:
            raise ValueError("scheduled_for ISO timestamp is required")
        if text.endswith("Z") or text.endswith("z"):
            text = text[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(text)
        except ValueError as exc:
            raise ValueError(f"Invalid ISO timestamp: {raw_dt}") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=_get_tzinfo(tz_name))
    return dt.astimezone(timezone.utc)


def _normalize_channel(raw_ch: Any, default: str = "whatsapp") -> str:
    ch = str(raw_ch or default).strip().lower()
    if ch not in VALID_CHANNELS:
        raise ValueError(f"Unsupported channel: {ch}")
    return ch


def _normalize_job_type(raw_jt: Any, default: str = "custom_reminder") -> str:
    jt = str(raw_jt if raw_jt is not None and str(raw_jt).strip() != "" else default).strip().lower()
    if jt not in JOB_TYPES:
        raise ValueError(f"Unsupported job_type: {jt}")
    return jt


def _normalize_job_status(raw_st: Any) -> str:
    st = str(raw_st or "pending").strip().lower()
    if st not in VALID_JOB_STATUSES:
        raise ValueError(f"Unsupported job status: {st}")
    return st


# ---------------------------------------------------------------------------
# 1. CRUD for ceba_scheduled_jobs
# ---------------------------------------------------------------------------


async def list_scheduled_jobs(
    user_id: str,
    status: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """List scheduled field jobs strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(200, int(limit or 50)))
    st_filter = str(status or "").strip().lower() or None
    if st_filter and st_filter not in VALID_JOB_STATUSES:
        raise ValueError(f"Unsupported job status: {st_filter}")

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        query = f"ceba_scheduled_jobs?user_id=eq.{quote(uid, safe='')}&order=scheduled_for.asc&limit={cap}"
        if st_filter:
            query += f"&status=eq.{quote(st_filter, safe='')}"
        rows = await _sb_get_rows(query)
        if rows:
            return rows

    bucket = [dict(r) for r in _MEM_SCHEDULED_JOBS.get(uid, [])]
    if st_filter:
        bucket = [r for r in bucket if str(r.get("status") or "").lower() == st_filter]
    bucket.sort(key=lambda r: str(r.get("scheduled_for") or ""))
    return bucket[:cap]


async def create_scheduled_job(
    user_id: str,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Create and persist a scheduled field job in `ceba_scheduled_jobs` / `_MEM_SCHEDULED_JOBS`."""
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")

    title = str(payload.get("title") or "").strip()[:200]
    if not title:
        raise ValueError("title is required")

    tz_name = _resolve_tz_name(payload.get("timezone"))
    job_type = _normalize_job_type(payload.get("job_type"), default="custom_reminder")
    channel = _normalize_channel(payload.get("channel"), default="whatsapp")
    scheduled_dt = _parse_iso_to_utc(payload.get("scheduled_for"), tz_name=tz_name)
    status = _normalize_job_status(payload.get("status") or "pending")

    meta_raw = payload.get("metadata")
    metadata = dict(meta_raw) if isinstance(meta_raw, dict) else {}
    now_iso = datetime.now(timezone.utc).isoformat()

    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "title": title,
        "description": str(payload.get("description") or payload.get("body") or "").strip()[:1000] or None,
        "job_type": job_type,
        "status": status,
        "scheduled_for": scheduled_dt.isoformat(),
        "timezone": tz_name,
        "channel": channel,
        "hive_id": str(payload["hive_id"]).strip() if payload.get("hive_id") else None,
        "hive_name": str(payload.get("hive_name") or payload.get("hive_code") or "").strip()[:120] or None,
        "apiary_id": str(payload["apiary_id"]).strip() if payload.get("apiary_id") else None,
        "whatsapp_template_name": str(payload.get("whatsapp_template_name") or "").strip()[:120] or None,
        "source": str(payload.get("source") or "manual").strip()[:64],
        "priority": str(payload.get("priority") or "medium").strip().lower()[:32],
        "metadata": metadata,
        "dispatched_at": payload.get("dispatched_at"),
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sc, db_data = await _sb_write_with_schema_retry("ceba_scheduled_jobs", "POST", record)
    if sc and sc < 400 and isinstance(db_data, list) and db_data:
        record = {**record, **db_data[0]}

    bucket = _MEM_SCHEDULED_JOBS.setdefault(uid, [])
    bucket.insert(0, dict(record))
    _trim_mem(uid)
    return record


async def update_scheduled_job(
    user_id: str,
    job_id: str,
    patch: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Update a scheduled job owned by `user_id`."""
    uid = str(user_id or "").strip()
    jid = str(job_id or "").strip()
    if not uid or not jid or not isinstance(patch, dict):
        return None

    clean_patch: Dict[str, Any] = {}
    if "title" in patch:
        t = str(patch.get("title") or "").strip()[:200]
        if not t:
            raise ValueError("title cannot be empty")
        clean_patch["title"] = t
    if "description" in patch or "body" in patch:
        raw_desc = patch.get("description") if "description" in patch else patch.get("body")
        clean_patch["description"] = str(raw_desc or "").strip()[:1000] or None
    if "timezone" in patch:
        clean_patch["timezone"] = _resolve_tz_name(patch.get("timezone"))
    if "job_type" in patch:
        clean_patch["job_type"] = _normalize_job_type(patch.get("job_type"))
    if "channel" in patch:
        clean_patch["channel"] = _normalize_channel(patch.get("channel"))
    if "status" in patch:
        clean_patch["status"] = _normalize_job_status(patch.get("status"))
    if "scheduled_for" in patch:
        tz_for_parse = clean_patch.get("timezone") or _DEFAULT_TIMEZONE
        clean_patch["scheduled_for"] = _parse_iso_to_utc(patch.get("scheduled_for"), tz_name=tz_for_parse).isoformat()
    for opt_field in ("hive_id", "hive_name", "apiary_id", "whatsapp_template_name", "dispatched_at", "priority"):
        if opt_field in patch:
            clean_patch[opt_field] = patch[opt_field]
    if "metadata" in patch:
        if patch["metadata"] is not None and not isinstance(patch["metadata"], dict):
            raise ValueError("metadata must be a JSON object")
        clean_patch["metadata"] = patch["metadata"] or {}

    if not clean_patch:
        return None

    clean_patch["updated_at"] = datetime.now(timezone.utc).isoformat()
    updated_row: Optional[Dict[str, Any]] = None

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, db_data = await _sb_write_with_schema_retry(
            f"ceba_scheduled_jobs?id=eq.{quote(jid, safe='')}&user_id=eq.{quote(uid, safe='')}",
            "PATCH",
            clean_patch,
        )
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            updated_row = db_data[0]

    bucket = _MEM_SCHEDULED_JOBS.get(uid, [])
    for idx, row in enumerate(bucket):
        if str(row.get("id") or "") == jid:
            merged = {**row, **clean_patch}
            bucket[idx] = merged
            if updated_row is None:
                updated_row = dict(merged)
            break

    return updated_row


async def delete_scheduled_job(user_id: str, job_id: str) -> bool:
    """Delete a scheduled job owned by `user_id`."""
    uid = str(user_id or "").strip()
    jid = str(job_id or "").strip()
    if not uid or not jid:
        return False

    deleted = False
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.delete(
                    f"{sb_url}/rest/v1/ceba_scheduled_jobs?id=eq.{quote(jid, safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                )
                if resp.status_code < 400 and resp.content:
                    data = resp.json()
                    if isinstance(data, list) and len(data) > 0:
                        deleted = True
        except Exception as exc:
            logger.warning("Supabase delete_scheduled_job failed: %s", exc)

    bucket = _MEM_SCHEDULED_JOBS.get(uid, [])
    before = len(bucket)
    remaining = [r for r in bucket if str(r.get("id") or "") != jid]
    if len(remaining) < before:
        _MEM_SCHEDULED_JOBS[uid] = remaining
        deleted = True
    return deleted


# ---------------------------------------------------------------------------
# 2. Compound Voice-to-Log Engine (EN & Kiswahili)
# ---------------------------------------------------------------------------


def _detect_language(text: str) -> str:
    return "sw" if _SWAHILI_MARKERS_RE.search(text or "") else "en"


def _extract_hive_name(clause: str, lang: str = "en") -> Optional[str]:
    m = _HIVE_REF_RE.search(clause or "")
    if not m:
        return None
    if m.group(2):
        return m.group(2).upper()
    token = m.group(1).strip()
    if not token:
        return None
    prefix = "Mzinga" if (lang == "sw" and "mzinga" in m.group(0).lower()) else "Hive"
    return f"{prefix} {token}" if not token.upper().startswith(("HIVE", "MZINGA")) else token


def _split_clauses(utterance: str) -> List[str]:
    text = re.sub(r"[—–]+", " |SPLIT| ", utterance or "")
    text = re.sub(r"[;\n]+", " |SPLIT| ", text)
    text = re.sub(r"\.\s+", " |SPLIT| ", text)
    text = re.sub(
        r"\b(?:and\s+(?=(?:saw|fed|gave|observed|noticed|found|remind|re-?check|check|schedule))|"
        r"na\s+(?=(?:nikaona|nimeona|nikalisha|nimelisha|nikumbushe|kumbusha|panga))|"
        r"then\s+|kisha\s+|pia\s+)\b",
        " |SPLIT| ",
        text,
        flags=re.IGNORECASE,
    )
    parts = [p.strip(" ,.") for p in text.split("|SPLIT|")]
    return [p for p in parts if p]


def _parse_swahili_time(clause: str) -> Optional[Tuple[int, int]]:
    m = re.search(
        r"\bsaa\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*(asubuhi|alfajiri|mchana|alasiri|jioni|usiku))?\b",
        clause,
        re.IGNORECASE,
    )
    if not m:
        return None
    num = int(m.group(1))
    minute = int(m.group(2) or 0)
    if minute > 59:
        minute = 0
    period = (m.group(3) or "").lower()

    if num >= 13 and num <= 23:
        return num, minute
    if not (1 <= num <= 12):
        return None

    h12 = (num + 6) % 12  # Swahili clock offset: saa 12 = 6, saa 1 = 7, saa 6 = 0(12)
    if period in ("asubuhi", "alfajiri"):
        if num == 6 and period == "asubuhi":
            return 12, minute
        return h12, minute
    if period in ("mchana", "alasiri", "jioni"):
        if h12 == 0:
            return 12, minute
        return h12 + 12, minute
    if period == "usiku":
        if num == 6:
            return 0, minute
        if 1 <= num <= 5:
            return h12 + 12, minute
        return h12, minute

    # Unqualified Swahili hour: assume daytime 06:00..18:59
    if num == 12:
        return 6, minute
    return (h12 + 12 if 1 <= h12 <= 5 else h12), minute


def _parse_english_time(clause: str) -> Optional[Tuple[int, int]]:
    m_ampm = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", clause, re.IGNORECASE)
    if m_ampm:
        hr = int(m_ampm.group(1))
        mn = int(m_ampm.group(2) or 0)
        ampm = m_ampm.group(3).lower()
        if 1 <= hr <= 12 and 0 <= mn <= 59:
            if ampm == "pm" and hr < 12:
                hr += 12
            elif ampm == "am" and hr == 12:
                hr = 0
            return hr, mn

    m_24 = re.search(r"\b([01]?\d|2[0-3]):([0-5]\d)\b", clause)
    if m_24:
        return int(m_24.group(1)), int(m_24.group(2))

    low = clause.lower()
    if "morning" in low:
        return 7, 0
    if "noon" in low or "midday" in low:
        return 12, 0
    if "afternoon" in low:
        return 14, 0
    if "evening" in low:
        return 18, 0
    return None


def _resolve_reminder_datetime(
    clause: str,
    *,
    tz_name: str,
    now_utc: datetime,
    lang: str,
) -> Optional[Tuple[datetime, str, str]]:
    """Return `(utc_dt, local_display, weekday_label)` or None if no schedule cue found."""
    low = clause.lower()
    tz = _get_tzinfo(tz_name)
    now_local = now_utc.astimezone(tz)

    time_pair = _parse_swahili_time(clause) or _parse_english_time(clause)
    hour, minute = time_pair if time_pair else (7, 0)

    target_date: Optional[date] = None
    weekday_label: Optional[str] = None

    if re.search(r"\b(?:tomorrow|kesho)\b", low):
        target_date = now_local.date() + timedelta(days=1)
        weekday_label = "Kesho" if lang == "sw" else "Tomorrow"
    elif re.search(r"\b(?:today|leo)\b", low):
        target_date = now_local.date()
        weekday_label = "Leo" if lang == "sw" else "Today"
    else:
        in_days_m = re.search(r"\b(?:in\s+(\d+)\s+days?|baada\s+ya\s+siku\s+(\d+))\b", low)
        if in_days_m:
            days = int(in_days_m.group(1) or in_days_m.group(2))
            target_date = now_local.date() + timedelta(days=max(1, min(365, days)))
            weekday_label = target_date.strftime("%A")
        else:
            for token, (wd_idx, en_lbl, sw_lbl) in _WEEKDAY_MAP.items():
                if re.search(rf"\b{re.escape(token)}\b", low):
                    days_ahead = (wd_idx - now_local.weekday()) % 7
                    target_date = now_local.date() + timedelta(days=days_ahead)
                    cand = datetime(target_date.year, target_date.month, target_date.day, hour, minute, 0, tzinfo=tz)
                    if cand <= now_local:
                        target_date = target_date + timedelta(days=7)
                    weekday_label = sw_lbl if lang == "sw" else en_lbl
                    break

    has_reminder_verb = bool(
        re.search(
            r"\b(?:remind|nikumbushe|kumbusha|schedule|panga|re-?check|follow\s*up|kagua\s+tena)\b",
            low,
        )
    )
    if target_date is None:
        if not (has_reminder_verb and time_pair is not None):
            return None
        target_date = now_local.date()
        cand = datetime(target_date.year, target_date.month, target_date.day, hour, minute, 0, tzinfo=tz)
        if cand <= now_local:
            target_date = target_date + timedelta(days=1)
            weekday_label = "Kesho" if lang == "sw" else "Tomorrow"
        else:
            weekday_label = "Leo" if lang == "sw" else "Today"

    local_dt = datetime(target_date.year, target_date.month, target_date.day, hour, minute, 0, tzinfo=tz)
    utc_dt = local_dt.astimezone(timezone.utc)
    local_display = f"{local_dt.strftime('%a %Y-%m-%d %H:%M')} ({tz_name})"
    return utc_dt, local_display, (weekday_label or local_dt.strftime("%A"))


def parse_compound_field_log(
    utterance: str,
    *,
    tz_name: str = _DEFAULT_TIMEZONE,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Parse compound EN or Kiswahili beekeeping voice utterances into structured
    `feeding_logs`, `observations`, and `reminders` with UTC-converted timestamps.
    """
    raw = str(utterance or "").strip()
    if not raw:
        raise ValueError("utterance is required")

    resolved_tz = _resolve_tz_name(tz_name)
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)

    lang = _detect_language(raw)
    clauses = _split_clauses(raw)

    feeding_logs: List[Dict[str, Any]] = []
    observations: List[Dict[str, Any]] = []
    reminders: List[Dict[str, Any]] = []
    colony_events: List[Dict[str, Any]] = []

    last_hive_name: Optional[str] = None
    last_obs_type: Optional[str] = None

    for clause in clauses:
        low = clause.lower()
        hive_name = _extract_hive_name(clause, lang=lang)
        if hive_name:
            last_hive_name = hive_name

        resolved_hive_for_event = hive_name or last_hive_name or "Apiary"
        clause_events = _extract_colony_events_from_clause(clause, resolved_hive_for_event)
        if clause_events:
            colony_events.extend(clause_events)

        # 1. Reminder clause detection
        rem_dt = _resolve_reminder_datetime(clause, tz_name=resolved_tz, now_utc=now, lang=lang)
        is_rem_intent = bool(
            re.search(r"\b(?:remind|nikumbushe|kumbusha|schedule|panga)\b", low)
        )
        if rem_dt is not None and (is_rem_intent or not re.search(r"\b(?:fed|nimelisha|saw|nikaona|nimeona)\b", low)):
            utc_dt, local_display, weekday_label = rem_dt
            target_hive = hive_name or last_hive_name or "Apiary"
            job_type = "custom_reminder"
            if re.search(r"\b(?:varroa|utitiri)\b", low) or last_obs_type == "varroa":
                job_type = "varroa_recheck"
            elif re.search(r"\b(?:feed|syrup|sukari|lisha)\b", low):
                job_type = "feeding_reminder"
            elif re.search(r"\b(?:spray|pesticide|dawa)\b", low):
                job_type = "spray_safety_warning"
            elif re.search(r"\b(?:pollination|uchavushaji)\b", low):
                job_type = "pollination_placement"
            elif re.search(r"\b(?:bloom|maua)\b", low):
                job_type = "bloom_window_check"
            elif re.search(r"\b(?:re-?check|check|inspect|kagua|queen\s+cell|seli\s+za\s+malkia)\b", low) or last_obs_type:
                job_type = "inspection_followup"

            if lang == "sw":
                obs_hint = " (seli za malkia)" if last_obs_type == "queen_cells" else ""
                title = f"Kagua tena {target_hive}{obs_hint}"
            else:
                obs_hint = " (queen cells)" if last_obs_type == "queen_cells" else ""
                title = f"Re-check {target_hive}{obs_hint}"

            reminders.append(
                {
                    "hive_name": target_hive,
                    "title": title,
                    "job_type": job_type,
                    "scheduled_for_iso": utc_dt.isoformat(),
                    "local_display": local_display,
                    "weekday_label": weekday_label,
                }
            )
            continue

        # 2. Feeding log detection
        is_feeding = bool(re.search(r"\b(?:fed|feed|feeding|nimelisha|nikalisha|kulisha|gave)\b", low))
        feed_type: Optional[str] = None
        for pat, f_lbl in _FEED_PATTERNS:
            if pat.search(clause):
                feed_type = f_lbl
                break
        if is_feeding or (feed_type and not re.search(r"\b(?:saw|nikaona|nimeona|noticed|found)\b", low)):
            target_hive = hive_name or last_hive_name or "Apiary"
            resolved_feed = feed_type or "supplemental feed"
            feeding_logs.append(
                {
                    "hive_name": target_hive,
                    "feed_type": resolved_feed,
                    "summary": clause,
                }
            )
            continue

        # 3. Observation detection
        qc_match = _QUEEN_CELL_COUNT_RE.search(clause)
        qc_count: Optional[int] = None
        obs_type: Optional[str] = None
        if qc_match:
            obs_type = "queen_cells"
            raw_num = (qc_match.group(1) or qc_match.group(2) or "").strip().lower()
            if raw_num.isdigit():
                qc_count = int(raw_num)
            elif raw_num in _NUMBER_WORDS:
                qc_count = _NUMBER_WORDS[raw_num]
        elif re.search(r"\b(?:varroa|mites?|utitiri)\b", low):
            obs_type = "varroa"
        elif re.search(r"\b(?:ants?|siafu|mchwa)\b", low):
            obs_type = "ants"
        elif re.search(r"\b(?:chill(?:ed|ing)?|baridi)\b", low):
            obs_type = "chilling"
        elif re.search(r"\b(?:swarm(?:ing|ed)?|kundi)\b", low):
            obs_type = "swarm_prep"
        elif re.search(r"\b(?:saw|nikaona|nimeona|noticed|found|observed|queen|malkia|brood|eggs|mayai)\b", low):
            obs_type = "general_observation"

        if obs_type:
            last_obs_type = obs_type
            target_hive = hive_name or last_hive_name or "Apiary"
            observations.append(
                {
                    "hive_name": target_hive,
                    "observation_type": obs_type,
                    "queen_cell_count": qc_count,
                    "summary": clause,
                }
            )

    return {
        "utterance": raw,
        "language": lang,
        "timezone": resolved_tz,
        "feeding_logs": feeding_logs,
        "observations": observations,
        "reminders": reminders,
        "colony_events": colony_events,
        "sensors_connected": False,
    }


async def _record_episode_if_available(
    *,
    user_id: str,
    hive_name: str,
    obs: Dict[str, Any],
    channel: str,
) -> bool:
    """Lazy-import `record_hive_episode` from `api._ceba_watchdog` without hard dependency."""
    record_fn = None
    for mod_name in ("api._ceba_watchdog", "_ceba_watchdog"):
        try:
            mod = __import__(mod_name, fromlist=["record_hive_episode"])
            record_fn = getattr(mod, "record_hive_episode", None)
            if record_fn is not None:
                break
        except ImportError:
            continue
    if record_fn is None:
        return False

    obs_type = str(obs.get("observation_type") or "")
    severity = "high" if obs_type in ("queen_cells", "varroa", "chilling") else "medium"
    kwargs: Dict[str, Any] = {
        "user_id": user_id,
        "hive_name": hive_name,
        "episode_type": obs_type,
        "summary": str(obs.get("summary") or obs_type),
        "severity": severity,
        "source_channel": channel,
        "metadata": {
            "queen_cell_count": obs.get("queen_cell_count"),
            "observation_type": obs_type,
        },
    }
    try:
        sig = inspect.signature(record_fn)
        accepted = {k: v for k, v in kwargs.items() if k in sig.parameters}
        if not accepted and any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()):
            accepted = kwargs
        res = record_fn(**accepted) if accepted else record_fn(user_id, hive_name, obs_type, kwargs["summary"])
        if inspect.isawaitable(res):
            await res
        return True
    except Exception as exc:
        logger.warning("record_hive_episode failed (non-fatal): %s", exc)
        return False


async def execute_voice_to_log(
    user_id: str,
    utterance: str,
    *,
    channel: str = "whatsapp",
    tz_name: str = _DEFAULT_TIMEZONE,
    ctx: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Parse a compound field voice utterance and atomically execute:
      - `add_note` for feeding logs
      - `log_inspection` (or `add_note` fallback if no linked hive rows exist) for observations
      - `record_hive_episode` for critical colony observations (queen cells, varroa, ants, chilling)
      - `create_scheduled_job` (`whatsapp_template_name="inspection_reminder"`) for reminders
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    ch = _normalize_channel(channel, default="whatsapp")
    parsed = parse_compound_field_log(utterance, tz_name=tz_name)
    lang = parsed["language"]

    try:
        from api._ceba_agent_tools import execute_agent_tool
    except ImportError:
        from _ceba_agent_tools import execute_agent_tool  # type: ignore

    tool_results: List[Dict[str, Any]] = []
    episodes_recorded = 0

    for feed in parsed["feeding_logs"]:
        hive_lbl = str(feed.get("hive_name") or "Apiary")
        note_args: Dict[str, Any] = {
            "title": f"Feeding: {hive_lbl} ({feed.get('feed_type') or 'feed'})",
            "content": f"[{hive_lbl}] {feed.get('summary') or feed.get('feed_type')}",
            "category": "feeding",
            "priority": "medium",
            "hive_code": hive_lbl,
        }
        res = await execute_agent_tool(uid, "add_note", note_args, channel=ch, ctx=ctx, lang=lang)
        if not res.get("ok"):
            fallback_args = {k: v for k, v in note_args.items() if k != "hive_code"}
            res = await execute_agent_tool(uid, "add_note", fallback_args, channel=ch, ctx=ctx, lang=lang)
        tool_results.append(res)

    for obs in parsed["observations"]:
        hive_lbl = str(obs.get("hive_name") or "Apiary")
        obs_type = str(obs.get("observation_type") or "general_observation")
        qc_count = obs.get("queen_cell_count")
        insp_args: Dict[str, Any] = {
            "hive_code": hive_lbl,
            "health_status": "needs_attention" if obs_type in ("queen_cells", "varroa", "ants", "chilling") else "healthy",
            "queen_cells_seen": obs_type == "queen_cells",
            "notes": f"[{hive_lbl}] {obs.get('summary') or obs_type}",
            "findings": str(obs.get("summary") or obs_type),
        }
        if obs_type == "varroa":
            insp_args["varroa_mite_count"] = 1
        res = await execute_agent_tool(uid, "log_inspection", insp_args, channel=ch, ctx=ctx, lang=lang)
        if not res.get("ok"):
            qc_note = f" (queen_cells={qc_count})" if qc_count is not None else ""
            fallback_note = {
                "title": f"Observation: {hive_lbl} — {obs_type}{qc_note}",
                "content": f"[{hive_lbl}] {obs.get('summary') or obs_type}",
                "category": "inspection",
                "priority": "high" if obs_type in ("queen_cells", "varroa", "ants", "chilling") else "medium",
            }
            res = await execute_agent_tool(uid, "add_note", fallback_note, channel=ch, ctx=ctx, lang=lang)
        tool_results.append(res)

        if obs_type in ("queen_cells", "varroa", "ants", "chilling"):
            if await _record_episode_if_available(user_id=uid, hive_name=hive_lbl, obs=obs, channel=ch):
                episodes_recorded += 1

    created_jobs: List[Dict[str, Any]] = []
    for rem in parsed["reminders"]:
        job = await create_scheduled_job(
            uid,
            {
                "title": rem["title"],
                "description": f"{rem['title']} ({rem['local_display']})",
                "job_type": rem["job_type"],
                "scheduled_for": rem["scheduled_for_iso"],
                "timezone": parsed["timezone"],
                "channel": ch,
                "hive_name": rem.get("hive_name"),
                "whatsapp_template_name": "inspection_reminder",
                "source": "voice_to_log",
                "priority": "high" if rem["job_type"] in ("varroa_recheck", "inspection_followup") else "medium",
                "metadata": {
                    "utterance": parsed["utterance"],
                    "local_display": rem["local_display"],
                    "weekday_label": rem["weekday_label"],
                },
            },
        )
        created_jobs.append(job)

    if lang == "sw":
        parts: List[str] = ["✅ *Kumbukumbu ya Shamba Imehifadhiwa*"]
        if parsed["feeding_logs"]:
            feed_str = ", ".join(f"{f['hive_name']} ({f['feed_type']})" for f in parsed["feeding_logs"])
            parts.append(f"• *Ulishaji*: {feed_str}")
        if parsed["observations"]:
            obs_str = ", ".join(
                f"{o['hive_name']} ({o['observation_type']}"
                + (f" x{o['queen_cell_count']}" if o.get("queen_cell_count") is not None else "")
                + ")"
                for o in parsed["observations"]
            )
            parts.append(f"• *Uchunguzi*: {obs_str}")
        if created_jobs:
            rem_str = ", ".join(
                f"{j['title']} [{j.get('metadata', {}).get('local_display', j['scheduled_for'])}]"
                for j in created_jobs
            )
            parts.append(f"• *Ukumbusho*: {rem_str}")
        parts.append("• *Sensor za IoT*: Hazijaunganishwa bado.")
        reply_text = "\n".join(parts)
    else:
        parts = ["✅ *Field Voice Log Saved*"]
        if parsed["feeding_logs"]:
            feed_str = ", ".join(f"{f['hive_name']} ({f['feed_type']})" for f in parsed["feeding_logs"])
            parts.append(f"• *Feeding logged*: {feed_str}")
        if parsed["observations"]:
            obs_str = ", ".join(
                f"{o['hive_name']} ({o['observation_type']}"
                + (f" x{o['queen_cell_count']}" if o.get("queen_cell_count") is not None else "")
                + ")"
                for o in parsed["observations"]
            )
            parts.append(f"• *Observations*: {obs_str}")
        if created_jobs:
            rem_str = ", ".join(
                f"{j['title']} [{j.get('metadata', {}).get('local_display', j['scheduled_for'])}]"
                for j in created_jobs
            )
            parts.append(f"• *Reminders scheduled*: {rem_str}")
        parts.append("• *IoT Sensors*: Not linked yet.")
        reply_text = "\n".join(parts)

    return {
        "ok": True,
        "language": lang,
        "timezone": parsed["timezone"],
        "reply_text": reply_text,
        "feeding_logs": parsed["feeding_logs"],
        "observations": parsed["observations"],
        "created_jobs": created_jobs,
        "tool_results": tool_results,
        "episodes_recorded": episodes_recorded,
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 3. Pollination & Spray Safety Coordinator
# ---------------------------------------------------------------------------


def _parse_date_yyyy_mm_dd(raw_date: Any, field_name: str) -> date:
    text = str(raw_date or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", text):
        raise ValueError(f"{field_name} must be formatted as YYYY-MM-DD")
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(f"Invalid {field_name}: {text}") from exc


async def create_pollination_schedule_plan(
    user_id: str,
    payload: Dict[str, Any],
    *,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Create pollination placement, bloom window check, and 12h + 2h spray safety warning jobs.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")

    farm_block = str(payload.get("farm_block") or "").strip()[:120]
    crop_type = str(payload.get("crop_type") or "").strip()[:80]
    if not farm_block:
        raise ValueError("farm_block is required")
    if not crop_type:
        raise ValueError("crop_type is required")

    bloom_start = _parse_date_yyyy_mm_dd(payload.get("bloom_start_date"), "bloom_start_date")
    bloom_end_raw = payload.get("bloom_end_date")
    bloom_end = _parse_date_yyyy_mm_dd(bloom_end_raw, "bloom_end_date") if bloom_end_raw else None
    if bloom_end and bloom_end < bloom_start:
        raise ValueError("bloom_end_date cannot be earlier than bloom_start_date")

    raw_hive_count = payload.get("hive_count", 1)
    if isinstance(raw_hive_count, bool):
        raise ValueError("hive_count must be a positive integer")
    try:
        hive_count = int(raw_hive_count)
    except (TypeError, ValueError) as exc:
        raise ValueError("hive_count must be a positive integer") from exc
    if hive_count < 1 or hive_count > 10000:
        raise ValueError("hive_count must be between 1 and 10000")

    tz_name = _resolve_tz_name(payload.get("timezone"))
    tz = _get_tzinfo(tz_name)
    channel = _normalize_channel(payload.get("channel"), default="whatsapp")

    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)

    base_meta = {
        "farm_block": farm_block,
        "crop_type": crop_type,
        "bloom_start_date": bloom_start.isoformat(),
        "bloom_end_date": bloom_end.isoformat() if bloom_end else None,
        "hive_count": hive_count,
    }

    created_jobs: List[Dict[str, Any]] = []

    # 1. Pollination placement: 2 days before bloom_start_date at 06:30 local (or now+1h if already past)
    placement_date = bloom_start - timedelta(days=2)
    placement_local = datetime(placement_date.year, placement_date.month, placement_date.day, 6, 30, 0, tzinfo=tz)
    placement_utc = placement_local.astimezone(timezone.utc)
    if placement_utc <= now:
        placement_utc = now + timedelta(hours=1)

    placement_job = await create_scheduled_job(
        uid,
        {
            "title": f"Place {hive_count} hives at {farm_block} ({crop_type} pollination)",
            "description": (
                f"Move and stage {hive_count} pollination colonies at {farm_block} ahead of "
                f"{crop_type} bloom starting {bloom_start.isoformat()}."
            ),
            "job_type": "pollination_placement",
            "scheduled_for": placement_utc.isoformat(),
            "timezone": tz_name,
            "channel": channel,
            "priority": "high",
            "source": "pollination_plan",
            "whatsapp_template_name": "inspection_reminder",
            "metadata": {**base_meta, "stage": "placement"},
        },
    )
    created_jobs.append(placement_job)

    # 2. Bloom window check: bloom_start_date + 3 days at 08:00 local
    bloom_check_date = bloom_start + timedelta(days=3)
    bloom_check_local = datetime(bloom_check_date.year, bloom_check_date.month, bloom_check_date.day, 8, 0, 0, tzinfo=tz)
    bloom_check_utc = bloom_check_local.astimezone(timezone.utc)
    if bloom_check_utc <= now:
        bloom_check_utc = now + timedelta(hours=2)

    bloom_job = await create_scheduled_job(
        uid,
        {
            "title": f"Bloom window check: {crop_type} at {farm_block}",
            "description": (
                f"Verify active foraging, pollen stores, and water availability for {hive_count} hives "
                f"during peak {crop_type} bloom at {farm_block}."
            ),
            "job_type": "bloom_window_check",
            "scheduled_for": bloom_check_utc.isoformat(),
            "timezone": tz_name,
            "channel": channel,
            "priority": "medium",
            "source": "pollination_plan",
            "whatsapp_template_name": "inspection_reminder",
            "metadata": {**base_meta, "stage": "bloom_check"},
        },
    )
    created_jobs.append(bloom_job)

    # 3. Optional Spray Safety Warnings: 12h before & 2h before spray_scheduled_at
    spray_raw = payload.get("spray_scheduled_at")
    spray_chemical = str(payload.get("spray_chemical") or "pesticide/orchard spray").strip()[:120]
    if spray_raw:
        spray_utc = _parse_iso_to_utc(spray_raw, tz_name=tz_name)
        warn_12h = spray_utc - timedelta(hours=12)
        if warn_12h <= now:
            warn_12h = now + timedelta(minutes=15)
        warn_2h = spray_utc - timedelta(hours=2)
        if warn_2h <= now:
            warn_2h = now + timedelta(minutes=30)

        job_12h = await create_scheduled_job(
            uid,
            {
                "title": f"12h Spray Safety Warning: {farm_block} ({spray_chemical})",
                "description": (
                    f"Advance 12-hour spray warning for {farm_block} ({crop_type}). "
                    f"Coordinate with orchard manager regarding {spray_chemical} and prepare "
                    f"entrance screens/water for {hive_count} hives."
                ),
                "job_type": "spray_safety_warning",
                "scheduled_for": warn_12h.isoformat(),
                "timezone": tz_name,
                "channel": channel,
                "priority": "high",
                "source": "pollination_plan",
                "whatsapp_template_name": "hive_critical_alert",
                "metadata": {
                    **base_meta,
                    "spray_scheduled_at": spray_utc.isoformat(),
                    "spray_chemical": spray_chemical,
                    "lead_hours": 12,
                },
            },
        )
        created_jobs.append(job_12h)

        job_2h = await create_scheduled_job(
            uid,
            {
                "title": f"URGENT 2h Spray Safety Warning: Close/Move {hive_count} hives at {farm_block}",
                "description": (
                    f"URGENT: {spray_chemical} spraying at {farm_block} begins in 2 hours. "
                    f"Close hive entrances with wet burlap/screens or relocate {hive_count} hives immediately!"
                ),
                "job_type": "spray_safety_warning",
                "scheduled_for": warn_2h.isoformat(),
                "timezone": tz_name,
                "channel": channel,
                "priority": "urgent",
                "source": "pollination_plan",
                "whatsapp_template_name": "hive_critical_alert",
                "metadata": {
                    **base_meta,
                    "spray_scheduled_at": spray_utc.isoformat(),
                    "spray_chemical": spray_chemical,
                    "lead_hours": 2,
                },
            },
        )
        created_jobs.append(job_2h)

    return {
        "ok": True,
        "plan": {
            **base_meta,
            "timezone": tz_name,
            "channel": channel,
            "spray_chemical": spray_chemical if spray_raw else None,
        },
        "jobs": created_jobs,
        "count": len(created_jobs),
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 4. Morning Field Prep Checklist
# ---------------------------------------------------------------------------


async def _load_pending_tasks_for_checklist(user_id: str, cutoff_utc: datetime) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"tasks?user_id=eq.{quote(user_id, safe='')}&is_completed=eq.false&order=due_date.asc&limit=50"
        )
    if not rows:
        try:
            from api._ceba_agent_tools import _MEM_TASKS
        except ImportError:
            from _ceba_agent_tools import _MEM_TASKS  # type: ignore
        rows = [
            dict(t)
            for t in _MEM_TASKS.get(user_id, [])
            if not t.get("is_completed") and str(t.get("status") or "").lower() != "completed"
        ]

    cutoff_date = cutoff_utc.date()
    selected: List[Dict[str, Any]] = []
    for t in rows:
        due_raw = t.get("due_date")
        if due_raw:
            try:
                due_d = date.fromisoformat(str(due_raw)[:10])
                if due_d > cutoff_date:
                    continue
            except ValueError:
                pass
        selected.append(t)
    return selected


async def _load_followup_episodes_for_checklist(user_id: str, cutoff_utc: datetime) -> List[Dict[str, Any]]:
    episodes: List[Dict[str, Any]] = []
    for mod_name in ("api._ceba_watchdog", "_ceba_watchdog"):
        try:
            mod = __import__(mod_name, fromlist=["list_hive_episodes", "_MEM_HIVE_EPISODES"])
            list_fn = getattr(mod, "list_hive_episodes", None)
            if callable(list_fn):
                res = list_fn(user_id)
                if inspect.isawaitable(res):
                    res = await res
                if isinstance(res, list):
                    episodes = res
                    break
            mem = getattr(mod, "_MEM_HIVE_EPISODES", None)
            if isinstance(mem, dict):
                episodes = list(mem.get(user_id, []))
                break
        except ImportError:
            continue
        except Exception as exc:
            logger.warning("Failed reading watchdog episodes for checklist: %s", exc)
            break

    sb_url, sb_key = _sb_creds()
    if not episodes and sb_url and sb_key:
        episodes = await _sb_get_rows(
            f"ceba_hive_episodes?user_id=eq.{quote(user_id, safe='')}&order=created_at.desc&limit=30"
        )

    out: List[Dict[str, Any]] = []
    for ep in episodes:
        status = str(ep.get("status") or "open").lower()
        if status in ("resolved", "closed", "dismissed"):
            continue
        followup_raw = ep.get("followup_at") or ep.get("next_check_at") or ep.get("scheduled_for")
        if followup_raw:
            try:
                f_dt = _parse_iso_to_utc(followup_raw)
                if f_dt > cutoff_utc:
                    continue
            except ValueError:
                pass
        out.append(ep)
    return out


async def build_morning_prep_checklist(
    user_id: str,
    *,
    tz_name: str = _DEFAULT_TIMEZONE,
    lang: str = "en",
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Build a mobile-ready morning field prep checklist aggregating scheduled jobs (next 36h),
    pending apiary tasks, and scheduled hive episode follow-ups.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    resolved_tz = _resolve_tz_name(tz_name)
    resolved_lang = "sw" if str(lang or "en").strip().lower().startswith("sw") else "en"
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)
    cutoff = now + timedelta(hours=36)

    pending_jobs = await list_scheduled_jobs(uid, status="pending", limit=100)
    due_jobs: List[Dict[str, Any]] = []
    for job in pending_jobs:
        try:
            sched_dt = _parse_iso_to_utc(job.get("scheduled_for"), tz_name=resolved_tz)
            if sched_dt <= cutoff:
                due_jobs.append(job)
        except ValueError:
            continue

    tasks = await _load_pending_tasks_for_checklist(uid, cutoff)
    episodes = await _load_followup_episodes_for_checklist(uid, cutoff)

    frames_to_check: List[Dict[str, Any]] = []
    feeding_and_water: List[Dict[str, Any]] = []
    pollination_and_spray: List[Dict[str, Any]] = []
    supers_and_followups: List[Dict[str, Any]] = []

    tz_obj = _get_tzinfo(resolved_tz)

    for job in due_jobs:
        jt = str(job.get("job_type") or "custom_reminder")
        sched_local = _parse_iso_to_utc(job["scheduled_for"]).astimezone(tz_obj).strftime("%a %H:%M")
        item = {
            "source": "scheduled_job",
            "id": job.get("id"),
            "job_type": jt,
            "title": job.get("title"),
            "hive_name": job.get("hive_name"),
            "when_local": sched_local,
            "priority": job.get("priority", "medium"),
        }
        if jt in ("inspection_followup", "varroa_recheck"):
            frames_to_check.append(item)
        elif jt == "feeding_reminder":
            feeding_and_water.append(item)
        elif jt in ("pollination_placement", "bloom_window_check", "spray_safety_warning"):
            pollination_and_spray.append(item)
        else:
            supers_and_followups.append(item)

    for t in tasks:
        title = str(t.get("title") or "Apiary Task")
        cat = str(t.get("category") or "").lower()
        low_t = f"{title} {t.get('description') or ''} {cat}".lower()
        item = {
            "source": "task",
            "id": t.get("id"),
            "title": title,
            "due_date": t.get("due_date"),
            "priority": t.get("priority", "medium"),
        }
        if any(k in low_t for k in ("feed", "syrup", "water", "sugar", "maji", "sukari")):
            feeding_and_water.append(item)
        elif any(k in low_t for k in ("pollinat", "bloom", "spray", "pesticide", "dawa")):
            pollination_and_spray.append(item)
        elif any(k in low_t for k in ("inspect", "queen", "varroa", "frame", "brood", "kagua")):
            frames_to_check.append(item)
        else:
            supers_and_followups.append(item)

    for ep in episodes:
        ep_type = str(ep.get("episode_type") or ep.get("event_type") or "follow_up")
        hive_lbl = str(ep.get("hive_name") or ep.get("hive_code") or "Hive")
        frames_to_check.append(
            {
                "source": "hive_episode",
                "id": ep.get("id"),
                "title": f"{hive_lbl}: {ep.get('summary') or ep_type}",
                "hive_name": hive_lbl,
                "severity": ep.get("severity", "medium"),
            }
        )

    total_items = (
        len(frames_to_check)
        + len(feeding_and_water)
        + len(pollination_and_spray)
        + len(supers_and_followups)
    )

    def _fmt_bucket(header: str, items: List[Dict[str, Any]]) -> List[str]:
        if not items:
            return []
        lines = [f"*{header}*"]
        for it in items[:8]:
            when = f" ({it['when_local']})" if it.get("when_local") else (f" (due {it['due_date']})" if it.get("due_date") else "")
            lines.append(f"• {it['title']}{when}")
        return lines

    if resolved_lang == "sw":
        text_lines = ["🐝 *Orodha ya Maandalizi ya Asubuhi (Saa 36 Zijazo)*"]
        if total_items == 0:
            text_lines.append("• Hakuna kazi au ukaguzi uliopangwa kwa saa 36 zijazo.")
        else:
            text_lines.extend(_fmt_bucket("Fremu & Ukaguzi", frames_to_check))
            text_lines.extend(_fmt_bucket("Ulishaji & Maji", feeding_and_water))
            text_lines.extend(_fmt_bucket("Uchavushaji & Usalama wa Dawa", pollination_and_spray))
            text_lines.extend(_fmt_bucket("Vyombo & Kazi Nyingine", supers_and_followups))
        text_lines.append("_Sensor za IoT: Hazijaunganishwa bado._")
    else:
        text_lines = ["🐝 *Morning Field Prep Checklist (Next 36h)*"]
        if total_items == 0:
            text_lines.append("• No scheduled jobs, tasks, or follow-ups due in the next 36 hours.")
        else:
            text_lines.extend(_fmt_bucket("Frames & Inspections", frames_to_check))
            text_lines.extend(_fmt_bucket("Feeding & Water", feeding_and_water))
            text_lines.extend(_fmt_bucket("Pollination & Spray Safety", pollination_and_spray))
            text_lines.extend(_fmt_bucket("Supers & Follow-ups", supers_and_followups))
        text_lines.append("_IoT Sensors: Not linked yet._")

    return {
        "ok": True,
        "user_id": uid,
        "timezone": resolved_tz,
        "language": resolved_lang,
        "total_items": total_items,
        "frames_to_check": frames_to_check,
        "feeding_and_water": feeding_and_water,
        "pollination_and_spray": pollination_and_spray,
        "supers_and_followups": supers_and_followups,
        "checklist_text": "\n".join(text_lines),
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 5. Due-Job Dispatcher
# ---------------------------------------------------------------------------


async def _gather_pending_jobs(user_id: Optional[str]) -> List[Dict[str, Any]]:
    if user_id:
        return await list_scheduled_jobs(user_id, status="pending", limit=200)

    seen: Dict[str, Dict[str, Any]] = {}
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows("ceba_scheduled_jobs?status=eq.pending&order=scheduled_for.asc&limit=200")
        for r in rows:
            rid = str(r.get("id") or "")
            if rid:
                seen[rid] = r

    for bucket in _MEM_SCHEDULED_JOBS.values():
        for r in bucket:
            if str(r.get("status") or "").lower() == "pending":
                rid = str(r.get("id") or "")
                if rid and rid not in seen:
                    seen[rid] = dict(r)

    jobs = list(seen.values())
    jobs.sort(key=lambda r: str(r.get("scheduled_for") or ""))
    return jobs


async def dispatch_due_scheduled_jobs(
    user_id: Optional[str] = None,
    *,
    now_utc: Optional[datetime] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    Dispatch all pending scheduled jobs where `scheduled_for <= now_utc` (or all pending if `force=True`).
    Resolves user bindings via `_resolve_user_bindings_and_fallback` and sends via `send_channel_message`,
    falling back honestly to `dry_run` when no verified binding or live credentials exist.
    """
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)
    now_iso = now.isoformat()

    try:
        from api._ceba_recipes import _resolve_user_bindings_and_fallback
    except ImportError:
        from _ceba_recipes import _resolve_user_bindings_and_fallback  # type: ignore

    try:
        from api._messaging_channels import insert_channel_message, send_channel_message
    except ImportError:
        from _messaging_channels import insert_channel_message, send_channel_message  # type: ignore

    pending_jobs = await _gather_pending_jobs(user_id)
    due_jobs: List[Dict[str, Any]] = []
    for job in pending_jobs:
        if force:
            due_jobs.append(job)
            continue
        try:
            sched_dt = _parse_iso_to_utc(job.get("scheduled_for"), tz_name=str(job.get("timezone") or _DEFAULT_TIMEZONE))
            if sched_dt <= now:
                due_jobs.append(job)
        except ValueError:
            continue

    evaluated = 0
    dispatched = 0
    failed = 0
    results: List[Dict[str, Any]] = []
    bindings_cache: Dict[str, List[Dict[str, Any]]] = {}

    for job in due_jobs:
        evaluated += 1
        jid = str(job.get("id") or "")
        job_uid = str(job.get("user_id") or "")
        if not jid or not job_uid:
            failed += 1
            continue

        if job_uid not in bindings_cache:
            bindings_cache[job_uid] = await _resolve_user_bindings_and_fallback(job_uid)
        bindings = bindings_cache[job_uid]
        by_ch = {str(b.get("channel") or ""): b for b in bindings}

        pref_ch = str(job.get("channel") or "auto").lower()
        target_binding: Optional[Dict[str, Any]] = None
        if pref_ch != "auto" and pref_ch in by_ch:
            target_binding = by_ch[pref_ch]
        elif bindings:
            target_binding = next(
                (by_ch[c] for c in ("whatsapp", "telegram", "sms", "imessage") if c in by_ch),
                bindings[0],
            )

        msg_body = f"🐝 *CEBA Reminder*: {job.get('title')}"
        if job.get("description") and str(job.get("description")) != str(job.get("title")):
            msg_body += f"\n{job['description']}"

        if target_binding and target_binding.get("address"):
            ch = str(target_binding["channel"])
            addr = str(target_binding["address"])
            delivery = await send_channel_message(ch, addr, msg_body)
            is_ok = bool(delivery.get("ok")) or bool(delivery.get("dry_run"))
            if is_ok:
                await insert_channel_message(
                    user_id=job_uid,
                    channel=ch,
                    address=addr,
                    direction="outbound",
                    category="hive_alert",
                    body=msg_body,
                    provider=str(delivery.get("provider") or "dry_run"),
                    status=str(delivery.get("status") or "dry_run"),
                    provider_message_id=delivery.get("provider_message_id"),
                    template_name=job.get("whatsapp_template_name"),
                    metadata={"scheduled_job_id": jid, "job_type": job.get("job_type")},
                )
        else:
            ch = pref_ch if pref_ch != "auto" else "whatsapp"
            delivery = {
                "ok": True,
                "sent": False,
                "dry_run": True,
                "channel": ch,
                "provider": "dry_run",
                "status": "dry_run",
                "reason": "no_verified_channel",
                "formatted_body": msg_body,
            }
            is_ok = True

        if is_ok:
            await update_scheduled_job(
                job_uid,
                jid,
                {"status": "dispatched", "dispatched_at": now_iso},
            )
            dispatched += 1
            results.append(
                {
                    "job_id": jid,
                    "user_id": job_uid,
                    "title": job.get("title"),
                    "job_type": job.get("job_type"),
                    "status": "dispatched",
                    "channel": ch,
                    "delivery": delivery,
                }
            )
        else:
            await update_scheduled_job(job_uid, jid, {"status": "failed"})
            failed += 1
            results.append(
                {
                    "job_id": jid,
                    "user_id": job_uid,
                    "title": job.get("title"),
                    "job_type": job.get("job_type"),
                    "status": "failed",
                    "channel": ch,
                    "delivery": delivery,
                }
            )

    return {
        "ok": True,
        "evaluated": evaluated,
        "dispatched": dispatched,
        "failed": failed,
        "results": results,
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 6. FastAPI Routes
# ---------------------------------------------------------------------------


def register_field_scheduler_routes(app: FastAPI) -> None:
    """Register Field Scheduler, Voice-to-Log, Pollination Plan, Checklist, and Cron routes."""

    @app.get("/api/v1/scheduler/jobs")
    @app.get("/api/v1/scheduler/jobs/")
    async def list_scheduled_jobs_endpoint(request: Request, status: str = "", limit: int = 50):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        try:
            jobs = await list_scheduled_jobs(uid, status=status or None, limit=limit)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(
            content={"jobs": jobs, "count": len(jobs), "sensors_connected": False},
            headers=cors,
        )

    @app.post("/api/v1/scheduler/jobs")
    @app.post("/api/v1/scheduler/jobs/")
    async def create_scheduled_job_endpoint(request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_create:{uid}", max_requests=40, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            created = await create_scheduled_job(uid, body)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        return JSONResponse(
            status_code=201,
            content={"job": created, "sensors_connected": False},
            headers=cors,
        )

    @app.patch("/api/v1/scheduler/jobs/{job_id}")
    @app.patch("/api/v1/scheduler/jobs/{job_id}/")
    async def update_scheduled_job_endpoint(job_id: str, request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_update:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            updated = await update_scheduled_job(uid, job_id, body)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        if not updated:
            return JSONResponse(status_code=404, content={"error": "Scheduled job not found"}, headers=cors)
        return JSONResponse(content={"job": updated, "sensors_connected": False}, headers=cors)

    @app.delete("/api/v1/scheduler/jobs/{job_id}")
    @app.delete("/api/v1/scheduler/jobs/{job_id}/")
    async def delete_scheduled_job_endpoint(job_id: str, request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_delete:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        deleted = await delete_scheduled_job(uid, job_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Scheduled job not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": job_id, "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/scheduler/voice-to-log")
    @app.post("/api/v1/scheduler/voice-to-log/")
    async def voice_to_log_endpoint(request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_v2l:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        utterance = str(body.get("utterance") or body.get("text") or body.get("transcript") or "").strip()
        channel = str(body.get("channel") or "whatsapp")
        tz_name = str(body.get("timezone") or _DEFAULT_TIMEZONE)

        try:
            res = await execute_voice_to_log(uid, utterance, channel=channel, tz_name=tz_name)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content=res, headers=cors)

    @app.post("/api/v1/scheduler/pollination-plan")
    @app.post("/api/v1/scheduler/pollination-plan/")
    async def pollination_plan_endpoint(request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_pollination:{uid}", max_requests=25, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            res = await create_pollination_schedule_plan(uid, body)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content=res, headers=cors)

    @app.get("/api/v1/scheduler/morning-checklist")
    @app.get("/api/v1/scheduler/morning-checklist/")
    async def morning_checklist_endpoint(
        request: Request,
        timezone: str = _DEFAULT_TIMEZONE,
        lang: str = "en",
        language: str = "",
    ):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        try:
            res = await build_morning_prep_checklist(
                uid,
                tz_name=timezone or _DEFAULT_TIMEZONE,
                lang=(language or lang or "en"),
            )
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(content=res, headers=cors)

    @app.post("/api/v1/scheduler/dispatch-due")
    @app.post("/api/v1/scheduler/dispatch-due/")
    async def dispatch_due_user_endpoint(request: Request):
        cors = strict_cors_headers(request)
        try:
            from api._messaging_channels import _require_beeyield_messaging_user
        except ImportError:
            from _messaging_channels import _require_beeyield_messaging_user  # type: ignore

        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"sched_dispatch:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        force = bool(body.get("force", False)) if isinstance(body, dict) else False

        res = await dispatch_due_scheduled_jobs(user_id=uid, force=force)
        return JSONResponse(content=res, headers=cors)

    async def _cron_dispatch_handler(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        try:
            import api._messaging_channels as mc_mod
            import api._whatsapp_ceba as wa_mod
        except ImportError:
            import _messaging_channels as mc_mod  # type: ignore
            import _whatsapp_ceba as wa_mod  # type: ignore

        if mc_mod._is_valid_cron_or_admin is not mc_mod._default_is_valid_cron_or_admin:
            authorized = await mc_mod._is_valid_cron_or_admin(request)
        else:
            authorized = await wa_mod._is_valid_cron_or_admin(request)
        if not authorized:
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        force = (request.query_params.get("force") or "").strip().lower() in ("1", "true", "yes")
        res = await dispatch_due_scheduled_jobs(user_id=None, force=force)
        return JSONResponse(content=res, headers=cors)

    @app.post("/api/v1/scheduler/cron/dispatch")
    @app.post("/api/v1/scheduler/cron/dispatch/")
    async def cron_dispatch_post(request: Request):
        return await _cron_dispatch_handler(request)

    @app.get("/api/v1/scheduler/cron/dispatch")
    @app.get("/api/v1/scheduler/cron/dispatch/")
    async def cron_dispatch_get(request: Request):
        return await _cron_dispatch_handler(request)
