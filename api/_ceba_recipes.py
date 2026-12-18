"""
CEBA AI Proactive Outreach Engine & Poke-Style Automations / Recipes (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Implements:
  - 5 built-in apiculture recipe presets (RECIPE_PRESETS)
  - Natural-language rule parser (`parse_natural_language_recipe`)
  - Per-user CRUD on `public.ceba_automations` with `_MEM_AUTOMATIONS_BY_USER` fallback
  - Proactive evaluator & dispatcher (`run_proactive_outreach_for_user`, `run_proactive_outreach_batch`)
    honoring quiet hours, cooldowns, deduplication (`ceba_proactive_runs` / `_MEM_PROACTIVE_RUNS`),
    `whatsapp_user_settings` fallback, and strict `sensors_connected: False`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore

logger = logging.getLogger("beeyield.ceba_recipes")

VALID_TRIGGER_TYPES = frozenset(
    {
        "schedule",
        "weather_threshold",
        "hourly_datapoint",
        "forage_dearth",
        "task_due",
        "webhook_event",
    }
)
VALID_ACTION_TYPES = frozenset(
    {
        "send_briefing",
        "send_alert",
        "create_task",
        "add_note",
        "run_ceba_prompt",
    }
)
VALID_CHANNEL_PREFS = frozenset({"auto", "whatsapp", "sms", "telegram", "imessage"})

RECIPE_PRESETS: List[Dict[str, Any]] = [
    {
        "slug": "morning_apiary_brief",
        "name": "Morning Apiary Brief",
        "description": "Daily morning weather, flight window & colony status briefing.",
        "trigger_type": "schedule",
        "schedule_hour": 7,
        "condition_json": {},
        "action_type": "send_briefing",
        "action_payload": {"category": "daily_briefing"},
        "cooldown_minutes": 720,
    },
    {
        "slug": "high_wind_heat_alert",
        "name": "High Wind & Heat Alert",
        "description": "Event-driven alert when wind >= 25 km/h, temp >= 36°C, temp < 12°C, or rain >= 1.5 mm.",
        "trigger_type": "weather_threshold",
        "schedule_hour": None,
        "condition_json": {
            "wind_kph_gte": 25,
            "temp_c_gte": 36,
            "temp_c_lt": 12,
            "precip_mm_gte": 1.5,
        },
        "action_type": "send_alert",
        "action_payload": {"category": "weather_alert"},
        "cooldown_minutes": 360,
    },
    {
        "slug": "forage_dearth_watch",
        "name": "Forage Dearth Watch",
        "description": "Alert when forage dearth risk is high or 1.5 km NDVI drops below 0.30.",
        "trigger_type": "forage_dearth",
        "schedule_hour": None,
        "condition_json": {"ndvi_lt": 0.30, "dearth_risk": "high"},
        "action_type": "send_alert",
        "action_payload": {"category": "proactive_recipe"},
        "cooldown_minutes": 720,
    },
    {
        "slug": "due_inspection_reminder",
        "name": "Due Inspection Reminder",
        "description": "Reminder when pending hive tasks or inspections are due today or overdue.",
        "trigger_type": "task_due",
        "schedule_hour": None,
        "condition_json": {"due_within_days": 1},
        "action_type": "send_alert",
        "action_payload": {"category": "hive_alert"},
        "cooldown_minutes": 720,
    },
    {
        "slug": "hourly_telemetry_digest",
        "name": "Hourly Telemetry Digest",
        "description": "Digest of ingested hourly weather, satellite NDVI, and optimal flight hours.",
        "trigger_type": "hourly_datapoint",
        "schedule_hour": None,
        "condition_json": {"min_hourly_points": 1},
        "action_type": "send_briefing",
        "action_payload": {"category": "hourly_report"},
        "cooldown_minutes": 360,
    },
]

_PRESETS_BY_SLUG: Dict[str, Dict[str, Any]] = {p["slug"]: p for p in RECIPE_PRESETS}

_MEM_AUTOMATIONS_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_PROACTIVE_RUNS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_MAX_USERS = 1000
_MEM_MAX_PER_USER = 100

_DEFAULT_TIMEZONE = "Africa/Nairobi"
_TZ_SYNTAX_RE = re.compile(r"^[A-Za-z_]+(?:/[A-Za-z0-9_+-]+){0,2}$")


def validate_timezone_name(raw_tz: Any) -> Optional[str]:
    """Validate an IANA timezone string (<= 64 chars). Returns normalized name or None."""
    if raw_tz is None or isinstance(raw_tz, (bool, int, float, dict, list)):
        return None
    tz = str(raw_tz).strip()
    if not tz or len(tz) > 64 or not _TZ_SYNTAX_RE.match(tz):
        return None
    if tz.upper() in ("UTC", "GMT", "ETC/UTC", "ETC/GMT"):
        return "UTC" if tz.upper() == "UTC" else tz
    try:
        ZoneInfo(tz)
        return tz
    except (ZoneInfoNotFoundError, KeyError, ValueError, Exception):
        return None


def resolve_local_hour(tz_name: Optional[str], now_utc: datetime) -> int:
    """Resolve local hour (0..23) for `now_utc` using ZoneInfo with safe Africa/Nairobi (UTC+3) fallback."""
    dt = now_utc if now_utc.tzinfo is not None else now_utc.replace(tzinfo=timezone.utc)
    dt_utc = dt.astimezone(timezone.utc)
    raw_tz = str(tz_name or "").strip() or _DEFAULT_TIMEZONE
    upper_tz = raw_tz.upper()
    if upper_tz in ("UTC", "GMT", "ETC/UTC", "ETC/GMT"):
        return dt_utc.hour
    try:
        return dt_utc.astimezone(ZoneInfo(raw_tz)).hour
    except (ZoneInfoNotFoundError, KeyError, ValueError, Exception):
        if raw_tz == _DEFAULT_TIMEZONE or upper_tz in ("EAT", "AFRICA/NAIROBI"):
            return (dt_utc + timedelta(hours=3)).hour
        try:
            return dt_utc.astimezone(ZoneInfo(_DEFAULT_TIMEZONE)).hour
        except Exception:
            return (dt_utc + timedelta(hours=3)).hour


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


def _safe_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    return f


def _safe_int(val: Any) -> Optional[int]:
    if val is None or isinstance(val, bool):
        return None
    try:
        if isinstance(val, float) and not val.is_integer():
            return None
        return int(val)
    except (TypeError, ValueError):
        return None


_COND_FLOAT_KEYS = (
    "wind_kph_gte",
    "wind_kph_gt",
    "temp_c_gte",
    "temp_c_gt",
    "temp_c_lt",
    "temp_c_lte",
    "precip_mm_gte",
    "precip_mm_gt",
    "ndvi_lt",
)
_COND_INT_KEYS = ("due_within_days", "min_hourly_points")


def _validate_condition_json(raw_cond: Any) -> Dict[str, Any]:
    if raw_cond is None:
        return {}
    if not isinstance(raw_cond, dict):
        raise ValueError("condition_json must be a JSON object")
    cleaned = dict(raw_cond)
    for k in _COND_FLOAT_KEYS:
        if k in cleaned and cleaned[k] is not None:
            parsed = _safe_float(cleaned[k])
            if parsed is None:
                raise ValueError(f"condition_json.{k} must be a finite number")
            cleaned[k] = parsed
    for k in _COND_INT_KEYS:
        if k in cleaned and cleaned[k] is not None:
            parsed_i = _safe_int(cleaned[k])
            if parsed_i is None or parsed_i < 0:
                raise ValueError(f"condition_json.{k} must be a non-negative integer")
            cleaned[k] = parsed_i
    return cleaned


def _trim_mem() -> None:
    if len(_MEM_AUTOMATIONS_BY_USER) > _MEM_MAX_USERS:
        _MEM_AUTOMATIONS_BY_USER.clear()
    if len(_MEM_PROACTIVE_RUNS) > _MEM_MAX_USERS:
        _MEM_PROACTIVE_RUNS.clear()


def parse_natural_language_recipe(rule_text: str) -> Dict[str, Any]:
    """Deterministically parse natural-language automation rules into structured recipe fields."""
    raw = re.sub(r"\s+", " ", (rule_text or "").strip())
    low = raw.lower()

    channel_pref = "auto"
    for ch in ("whatsapp", "telegram", "imessage", "sms"):
        if ch in low:
            channel_pref = ch
            break

    action_payload: Dict[str, Any] = {}
    sw_markers = (
        "swahili",
        "kiswahili",
        "kila",
        "asubuhi",
        "jioni",
        "mchana",
        "niarifu",
        "nikumbushe",
        "upepo",
        "joto",
        "mvua",
        "kazi za",
        "mizinga",
        "mzinga",
        "ripoti",
        "nitumie",
        "ukosefu",
        "malisho",
    )
    if "english" in low and "kiswahili" not in low and "swahili" not in low:
        action_payload["language"] = "en"
    elif any(m in low for m in sw_markers):
        action_payload["language"] = "sw"

    # 1. Weather threshold rules (EN + SW)
    cond: Dict[str, Any] = {}
    wind_m = re.search(
        r"\bwind(?:\s+speed)?\s*(?:exceeds?|above|over|greater\s+than|>=|>)\s*(\d+(?:\.\d+)?)\s*(?:km/h|kph)?",
        low,
    )
    if not wind_m:
        wind_m = re.search(
            r"\bupepo\s*(?:unapozidi|ukizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(\d+(?:\.\d+)?)\s*(?:km/h|kph)?",
            low,
        )
    if wind_m:
        cond["wind_kph_gte"] = float(wind_m.group(1))

    temp_high_m = re.search(
        r"\btemp(?:erature)?\s*(?:exceeds?|above|over|greater\s+than|>=|>)\s*(-?\d+(?:\.\d+)?)\s*(?:°?\s*c)?",
        low,
    )
    if not temp_high_m:
        temp_high_m = re.search(
            r"\bjoto\s*(?:linapozidi|likizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(-?\d+(?:\.\d+)?)\s*(?:°?\s*c)?",
            low,
        )
    if temp_high_m:
        cond["temp_c_gte"] = float(temp_high_m.group(1))

    temp_low_m = re.search(
        r"\btemp(?:erature)?\s*(?:drops?\s+below|below|under|less\s+than|<|<=)\s*(-?\d+(?:\.\d+)?)\s*(?:°?\s*c)?",
        low,
    )
    if not temp_low_m:
        temp_low_m = re.search(
            r"\bjoto\s*(?:likishuka\s+chini\s+ya|chini\s+ya|<|<=)\s*(-?\d+(?:\.\d+)?)\s*(?:°?\s*c)?",
            low,
        )
    if temp_low_m:
        cond["temp_c_lt"] = float(temp_low_m.group(1))

    rain_m = re.search(
        r"\b(?:rain|precip(?:itation)?)\s*(?:exceeds?|above|over|>=|>)\s*(\d+(?:\.\d+)?)\s*(?:mm)?",
        low,
    )
    if not rain_m:
        rain_m = re.search(
            r"\bmvua\s*(?:inapozidi|ikizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(\d+(?:\.\d+)?)\s*(?:mm)?",
            low,
        )
    if rain_m:
        cond["precip_mm_gte"] = float(rain_m.group(1))

    if cond:
        action_payload.setdefault("category", "weather_alert")
        return {
            "name": raw[:80] if raw else "Weather Alert Rule",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "weather_threshold",
            "condition_json": cond,
            "natural_language_rule": raw,
            "action_type": "send_alert",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 360,
        }

    # 2. Forage dearth / NDVI watch
    ndvi_m = re.search(r"\bndvi\s*(?:<|<=|below|under|chini\s+ya)\s*(0\.\d+|\d+(?:\.\d+)?)", low)
    if any(k in low for k in ("forage dearth", "dearth", "ukosefu wa malisho", "ukosefu wa maua", "ukame wa malisho")) or ndvi_m:
        f_cond: Dict[str, Any] = {"dearth_risk": "high"}
        f_cond["ndvi_lt"] = float(ndvi_m.group(1)) if ndvi_m else 0.30
        action_payload.setdefault("category", "proactive_recipe")
        return {
            "name": raw[:80] if raw else "Forage Dearth Watch",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "forage_dearth",
            "condition_json": f_cond,
            "natural_language_rule": raw,
            "action_type": "send_alert",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 720,
        }

    # 3. Due tasks / inspection reminder (EN + SW)
    if any(
        k in low
        for k in (
            "due task",
            "due hive task",
            "overdue task",
            "inspection reminder",
            "pending task",
            "kazi za mizinga",
            "kazi za mzinga",
            "nikumbushe kazi",
            "kumbusho la ukaguzi",
        )
    ):
        action_payload.setdefault("category", "hive_alert")
        return {
            "name": raw[:80] if raw else "Due Hive Task Reminder",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "task_due",
            "condition_json": {"due_within_days": 1},
            "natural_language_rule": raw,
            "action_type": "send_alert",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 720,
        }

    # 4. Hourly datapoint digest (EN + SW)
    if any(k in low for k in ("hourly", "datapoint", "ripoti ya saa", "data ya saa", "nukta za saa")):
        action_payload.setdefault("category", "hourly_report")
        return {
            "name": raw[:80] if raw else "Hourly Datapoint Digest",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "hourly_datapoint",
            "condition_json": {"min_hourly_points": 1},
            "natural_language_rule": raw,
            "action_type": "send_briefing",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 360,
        }

    # 5. Webhook event trigger
    if "webhook" in low or "inbound event" in low:
        action_payload.setdefault("category", "proactive_recipe")
        return {
            "name": raw[:80] if raw else "Webhook Event Alert",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "webhook_event",
            "condition_json": {},
            "natural_language_rule": raw,
            "action_type": "send_alert",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 60,
        }

    # 6. Schedule / daily briefing default (EN + SW)
    sched_hr = 7
    time_m = re.search(r"\b(?:(?:at|saa)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b", low)
    if time_m:
        hr = int(time_m.group(1))
        ampm = (time_m.group(3) or "").lower()
        if ampm == "pm" and hr < 12:
            hr += 12
        elif ampm == "am" and hr == 12:
            hr = 0
        if 0 <= hr <= 23:
            sched_hr = hr
    elif "evening" in low or "jioni" in low:
        sched_hr = 18
    elif "noon" in low or "midday" in low or "mchana" in low:
        sched_hr = 12

    action_payload.setdefault("category", "daily_briefing")
    return {
        "name": raw[:80] if raw else "Scheduled Apiary Briefing",
        "description": raw,
        "source": "natural_language",
        "trigger_type": "schedule",
        "condition_json": {},
        "natural_language_rule": raw,
        "action_type": "send_briefing",
        "action_payload": action_payload,
        "channel_preference": channel_pref,
        "schedule_hour": sched_hr,
        "cooldown_minutes": 720,
    }


async def list_recipes(user_id: str) -> List[Dict[str, Any]]:
    """List automations/recipes strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_automations?user_id=eq.{quote(uid, safe='')}&order=created_at.desc&limit=100",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list):
                        return data
        except Exception as exc:
            logger.warning("Supabase list_recipes failed: %s", exc)
    return [dict(r) for r in _MEM_AUTOMATIONS_BY_USER.get(uid, [])]


async def create_recipe(
    user_id: str,
    payload: Dict[str, Any],
    *,
    _resolve_preset: bool = True,
) -> Dict[str, Any]:
    """Create a recipe from preset slug, natural_language_rule, or structured fields."""
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    data = dict(payload or {})
    slug = str(data.get("preset_slug") or data.get("slug") or "").strip()
    if _resolve_preset and slug and slug in _PRESETS_BY_SLUG:
        overrides = {k: v for k, v in data.items() if k not in ("preset_slug", "slug")}
        return await install_preset_recipe(uid, slug, overrides=overrides)

    rule_text = str(payload.get("natural_language_rule") or payload.get("rule") or "").strip()
    parsed = parse_natural_language_recipe(rule_text) if rule_text else {}

    name = str(payload.get("name") or parsed.get("name") or "Custom CEBA Automation").strip()[:120]
    if not name:
        raise ValueError("Recipe name is required")

    trigger_type = str(payload.get("trigger_type") or parsed.get("trigger_type") or "schedule").strip().lower()
    if trigger_type not in VALID_TRIGGER_TYPES:
        raise ValueError(f"Unsupported trigger_type: {trigger_type}")

    action_type = str(payload.get("action_type") or parsed.get("action_type") or "send_alert").strip().lower()
    if action_type not in VALID_ACTION_TYPES:
        raise ValueError(f"Unsupported action_type: {action_type}")

    source = str(payload.get("source") or parsed.get("source") or ("natural_language" if rule_text else "custom")).strip().lower()
    if source not in ("preset", "natural_language", "custom"):
        source = "custom"

    ch_pref = str(payload.get("channel_preference") or parsed.get("channel_preference") or "auto").strip().lower()
    if ch_pref not in VALID_CHANNEL_PREFS:
        ch_pref = "auto"

    sched_hr = data.get("schedule_hour") if "schedule_hour" in data else parsed.get("schedule_hour")
    if sched_hr is not None and sched_hr != "":
        parsed_hr = _safe_int(sched_hr)
        if parsed_hr is None or not (0 <= parsed_hr <= 23):
            raise ValueError("schedule_hour must be an integer 0..23")
        sched_hr = parsed_hr
    else:
        sched_hr = None

    if "cooldown_minutes" in data and data["cooldown_minutes"] is not None:
        parsed_cd = _safe_int(data["cooldown_minutes"])
        if parsed_cd is None or parsed_cd < 0:
            raise ValueError("cooldown_minutes must be a non-negative integer")
        cooldown = parsed_cd
    else:
        cooldown = max(0, int(parsed.get("cooldown_minutes", 360)))

    raw_cond = data["condition_json"] if "condition_json" in data else (parsed.get("condition_json") or {})
    validated_cond = _validate_condition_json(raw_cond)

    raw_action_payload = data["action_payload"] if "action_payload" in data else (parsed.get("action_payload") or {})
    if raw_action_payload is not None and not isinstance(raw_action_payload, dict):
        raise ValueError("action_payload must be a JSON object")

    now_iso = datetime.now(timezone.utc).isoformat()
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "slug": slug or None,
        "name": name,
        "description": data.get("description") or parsed.get("description") or rule_text or None,
        "source": source,
        "trigger_type": trigger_type,
        "condition_json": validated_cond,
        "natural_language_rule": rule_text or None,
        "action_type": action_type,
        "action_payload": raw_action_payload or {},
        "channel_preference": ch_pref,
        "schedule_hour": sched_hr,
        "cooldown_minutes": cooldown,
        "enabled": bool(payload.get("enabled", True)),
        "last_evaluated_at": None,
        "last_triggered_at": None,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_automations",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase create_recipe failed: %s", exc)

    bucket = _MEM_AUTOMATIONS_BY_USER.setdefault(uid, [])
    bucket.insert(0, dict(record))
    if len(bucket) > _MEM_MAX_PER_USER:
        del bucket[_MEM_MAX_PER_USER:]
    _trim_mem()
    return record


async def install_preset_recipe(
    user_id: str,
    slug: str,
    overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Install one of the 5 built-in Poke-style BeeYield presets for `user_id`."""
    preset = _PRESETS_BY_SLUG.get(str(slug or "").strip())
    if not preset:
        raise ValueError(f"Unknown preset slug: {slug}")
    merged = {
        **preset,
        "condition_json": dict(preset.get("condition_json") or {}),
        "action_payload": dict(preset.get("action_payload") or {}),
        "source": "preset",
        **(overrides or {}),
        "slug": preset["slug"],
    }
    merged.pop("preset_slug", None)
    return await create_recipe(user_id, merged, _resolve_preset=False)


async def update_recipe(
    user_id: str,
    recipe_id: str,
    patch: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Update a recipe owned by `user_id`."""
    uid = str(user_id or "").strip()
    rid = str(recipe_id or "").strip()
    if not uid or not rid:
        return None

    clean_patch: Dict[str, Any] = {}
    for key in (
        "name",
        "description",
        "enabled",
        "channel_preference",
        "schedule_hour",
        "cooldown_minutes",
        "condition_json",
        "action_payload",
        "natural_language_rule",
    ):
        if key in patch:
            clean_patch[key] = patch[key]

    if "channel_preference" in clean_patch:
        ch = str(clean_patch["channel_preference"] or "auto").strip().lower()
        if ch not in VALID_CHANNEL_PREFS:
            raise ValueError("Invalid channel_preference")
        clean_patch["channel_preference"] = ch

    if "schedule_hour" in clean_patch and clean_patch["schedule_hour"] is not None:
        if clean_patch["schedule_hour"] == "":
            clean_patch["schedule_hour"] = None
        else:
            hr = _safe_int(clean_patch["schedule_hour"])
            if hr is None or not (0 <= hr <= 23):
                raise ValueError("schedule_hour must be an integer 0..23")
            clean_patch["schedule_hour"] = hr

    if "cooldown_minutes" in clean_patch:
        cd = _safe_int(clean_patch["cooldown_minutes"])
        if cd is None or cd < 0:
            raise ValueError("cooldown_minutes must be a non-negative integer")
        clean_patch["cooldown_minutes"] = cd

    if "condition_json" in clean_patch:
        clean_patch["condition_json"] = _validate_condition_json(clean_patch["condition_json"])

    if "action_payload" in clean_patch and clean_patch["action_payload"] is not None:
        if not isinstance(clean_patch["action_payload"], dict):
            raise ValueError("action_payload must be a JSON object")

    now_iso = datetime.now(timezone.utc).isoformat()
    clean_patch["updated_at"] = now_iso

    updated_row: Optional[Dict[str, Any]] = None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(
                    f"{sb_url}/rest/v1/ceba_automations?id=eq.{quote(rid, safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=clean_patch,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        updated_row = data[0]
        except Exception as exc:
            logger.warning("Supabase update_recipe failed: %s", exc)

    bucket = _MEM_AUTOMATIONS_BY_USER.get(uid, [])
    for idx, row in enumerate(bucket):
        if str(row.get("id") or "") == rid or (row.get("slug") and str(row["slug"]) == rid):
            merged = {**row, **clean_patch}
            bucket[idx] = merged
            if updated_row is None:
                updated_row = dict(merged)
            break

    return updated_row


async def delete_recipe(user_id: str, recipe_id: str) -> bool:
    """Delete a recipe owned by `user_id`."""
    uid = str(user_id or "").strip()
    rid = str(recipe_id or "").strip()
    if not uid or not rid:
        return False

    deleted = False
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.delete(
                    f"{sb_url}/rest/v1/ceba_automations?id=eq.{quote(rid, safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                )
                if resp.status_code < 400 and resp.content:
                    data = resp.json()
                    if isinstance(data, list) and len(data) > 0:
                        deleted = True
        except Exception as exc:
            logger.warning("Supabase delete_recipe failed: %s", exc)

    bucket = _MEM_AUTOMATIONS_BY_USER.get(uid, [])
    before = len(bucket)
    remaining = [
        r for r in bucket if str(r.get("id") or "") != rid and str(r.get("slug") or "") != rid
    ]
    if len(remaining) < before:
        _MEM_AUTOMATIONS_BY_USER[uid] = remaining
        deleted = True
    return deleted


def _build_briefing_text(ctx: Dict[str, Any], lang: str = "en", category: str = "daily_briefing") -> str:
    try:
        from api._whatsapp_ceba import _build_user_daily_briefing_text
    except ImportError:
        from _whatsapp_ceba import _build_user_daily_briefing_text  # type: ignore
    return _build_user_daily_briefing_text(ctx, language=lang, category=category)


def evaluate_recipe_against_context(
    recipe: Dict[str, Any],
    ctx: Dict[str, Any],
    now_utc: Optional[datetime] = None,
    *,
    force_schedule: bool = False,
    local_hour: Optional[int] = None,
) -> Tuple[bool, str, str]:
    """
    Evaluate a recipe strictly against real per-user `ctx`.
    Never fabricates sensor telemetry; returns `(matched, reason, message_text)`.
    """
    now = now_utc or datetime.now(timezone.utc)
    eval_hour = local_hour if local_hour is not None else now.hour
    trigger = str(recipe.get("trigger_type") or "").strip().lower()
    cond = recipe.get("condition_json") if isinstance(recipe.get("condition_json"), dict) else {}
    action_payload = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), dict) else {}
    lang = "sw" if str(action_payload.get("language") or "en").lower().startswith("sw") else "en"

    wx_map = ctx.get("weatherByApiary") or {}
    wx = next(iter(wx_map.values()), {}) if isinstance(wx_map, dict) and wx_map else {}
    hourly = ctx.get("hourlySummary") or {}

    if trigger == "schedule":
        raw_hr = recipe.get("schedule_hour")
        sched_hr = 7 if raw_hr is None else (_safe_int(raw_hr) if _safe_int(raw_hr) is not None else 7)
        if not force_schedule and sched_hr > eval_hour:
            return False, "before_schedule_hour", ""
        cat = str(action_payload.get("category") or "daily_briefing")
        msg = _build_briefing_text(ctx, lang=lang, category=cat)
        return True, "schedule_matched", msg

    if trigger == "weather_threshold":
        temp = _safe_float(wx.get("outsideTemp") if wx.get("outsideTemp") is not None else hourly.get("latestTempC"))
        wind = _safe_float(wx.get("outsideWind") if wx.get("outsideWind") is not None else hourly.get("latestWindKph"))
        precip = _safe_float(wx.get("outsidePrecipMm") if wx.get("outsidePrecipMm") is not None else hourly.get("latestPrecipMm"))

        if temp is None and wind is None and precip is None:
            return False, "missing_ground_truth", ""

        reasons: List[str] = []
        w_gte = _safe_float(cond.get("wind_kph_gte"))
        w_gt = _safe_float(cond.get("wind_kph_gt"))
        t_gte = _safe_float(cond.get("temp_c_gte"))
        t_gt = _safe_float(cond.get("temp_c_gt"))
        t_lt = _safe_float(cond.get("temp_c_lt"))
        t_lte = _safe_float(cond.get("temp_c_lte"))
        p_gte = _safe_float(cond.get("precip_mm_gte"))
        p_gt = _safe_float(cond.get("precip_mm_gt"))

        if w_gte is not None and wind is not None and wind >= w_gte:
            reasons.append(f"wind {wind} km/h >= {w_gte} km/h")
        if w_gt is not None and wind is not None and wind > w_gt:
            reasons.append(f"wind {wind} km/h > {w_gt} km/h")
        if t_gte is not None and temp is not None and temp >= t_gte:
            reasons.append(f"temp {temp}°C >= {t_gte}°C")
        if t_gt is not None and temp is not None and temp > t_gt:
            reasons.append(f"temp {temp}°C > {t_gt}°C")
        if t_lt is not None and temp is not None and temp < t_lt:
            reasons.append(f"temp {temp}°C < {t_lt}°C")
        if t_lte is not None and temp is not None and temp <= t_lte:
            reasons.append(f"temp {temp}°C <= {t_lte}°C")
        if p_gte is not None and precip is not None and precip >= p_gte:
            reasons.append(f"rain {precip} mm >= {p_gte} mm")
        if p_gt is not None and precip is not None and precip > p_gt:
            reasons.append(f"rain {precip} mm > {p_gt} mm")

        if not reasons:
            return False, "threshold_not_met", ""

        apiary_name = wx.get("apiaryName") or (
            (ctx.get("apiaries") or [{}])[0].get("name") if ctx.get("apiaries") else "Primary Apiary"
        )
        summary = "; ".join(reasons)
        if lang == "sw":
            msg = (
                f"🌦️ *Tahadhari ya CEBA ({recipe.get('name', 'Hali ya Hewa')})*\n"
                f"• *Kiota*: {apiary_name}\n"
                f"• *Kipimo halisi*: {summary}\n"
                "• *Sensor za IoT*: Hazijaunganishwa (sensors_connected: false)."
            )
        else:
            msg = (
                f"🌦️ *CEBA Proactive Alert — {recipe.get('name', 'Weather Watch')}*\n"
                f"• *Apiary*: {apiary_name}\n"
                f"• *Observed condition*: {summary}\n"
                "• *IoT Hardware Sensors*: Not connected (sensors_connected: false — live weather grounded)."
            )
        return True, "weather_threshold_matched", msg

    if trigger == "forage_dearth":
        ndvi = _safe_float(hourly.get("latestNdviForage1500m"))
        risk = str(hourly.get("forageDearthRisk") or "").strip().lower()
        if ndvi is None and not risk:
            return False, "missing_ground_truth", ""

        reasons = []
        ndvi_lt = _safe_float(cond.get("ndvi_lt"))
        if ndvi_lt is not None and ndvi is not None and ndvi < ndvi_lt:
            reasons.append(f"NDVI 1.5km {ndvi} < {ndvi_lt}")
        expected_risk = str(cond.get("dearth_risk") or "high").strip().lower()
        if risk and expected_risk and risk == expected_risk:
            reasons.append(f"forage dearth risk = {risk}")

        if not reasons:
            return False, "threshold_not_met", ""

        msg = (
            f"🌿 *CEBA Forage Dearth Watch — {recipe.get('name', 'Forage Alert')}*\n"
            f"• *Observed signal*: {'; '.join(reasons)}\n"
            "• *Action*: Verify water troughs, avoid over-harvesting, and monitor 50/50 honey reserves.\n"
            "• *IoT Sensors*: Not connected (sensors_connected: false)."
        )
        return True, "forage_dearth_matched", msg

    if trigger == "task_due":
        raw_tasks = ctx.get("tasks") or ctx.get("pendingTasks") or []
        within_days_parsed = _safe_int(cond.get("due_within_days"))
        within_days = within_days_parsed if within_days_parsed is not None and within_days_parsed >= 0 else 1
        cutoff = (now + timedelta(days=within_days)).date()
        due_items: List[Dict[str, Any]] = []
        for t in raw_tasks:
            if not isinstance(t, dict):
                continue
            if t.get("is_completed") or str(t.get("status") or "").lower() == "completed":
                continue
            due_str = str(t.get("due_date") or "").strip()[:10]
            if not due_str:
                due_items.append(t)
                continue
            try:
                due_d = datetime.strptime(due_str, "%Y-%m-%d").date()
                if due_d <= cutoff:
                    due_items.append(t)
            except ValueError:
                due_items.append(t)

        if not due_items:
            return False, "no_due_tasks", ""

        titles = ", ".join(str(t.get("title") or "Task") for t in due_items[:3])
        msg = (
            f"📋 *CEBA Due Inspection Reminder*\n"
            f"• *Pending due tasks ({len(due_items)})*: {titles}\n"
            "• Reply *complete task <name>* when finished.\n"
            "• *IoT Sensors*: Not connected (sensors_connected: false)."
        )
        return True, "task_due_matched", msg

    if trigger == "hourly_datapoint":
        pts = _safe_int(hourly.get("hourlyPointsCount")) or 0
        min_pts_parsed = _safe_int(cond.get("min_hourly_points"))
        min_pts = min_pts_parsed if min_pts_parsed is not None and min_pts_parsed >= 0 else 1
        if pts < min_pts:
            return False, "missing_ground_truth", ""
        msg = _build_briefing_text(ctx, lang=lang, category="hourly_report")
        return True, "hourly_datapoint_matched", msg

    if trigger == "webhook_event":
        ev = ctx.get("eventPayload")
        if not isinstance(ev, dict) or not ev:
            return False, "no_webhook_event", ""
        expected_ev = str(cond.get("event_type") or "").strip().lower()
        actual_ev = str(ev.get("event_type") or "").strip().lower()
        if expected_ev and actual_ev != expected_ev:
            return False, "event_mismatch", ""
        summary = str(ev.get("message") or ev.get("summary") or ev.get("event_type") or "External event triggered").strip()
        msg = (
            f"⚡ *CEBA Event Trigger — {recipe.get('name', 'Automation')}*\n"
            f"• *Event*: {summary}\n"
            f"• *Apiaries*: {len(ctx.get('apiaries') or [])} | *Hives*: {len(ctx.get('hives') or [])}\n"
            "• *IoT Sensors*: Not connected (sensors_connected: false)."
        )
        return True, "webhook_event_matched", msg

    return False, "unsupported_trigger", ""


def _in_quiet_hours(binding: Dict[str, Any], utc_hour: int) -> bool:
    start = binding.get("quiet_hours_start")
    end = binding.get("quiet_hours_end")
    if start is None or end is None:
        return False
    try:
        s_hr = int(start)
        e_hr = int(end)
    except (TypeError, ValueError):
        return False
    if s_hr == e_hr:
        return False
    if s_hr < e_hr:
        return s_hr <= utc_hour < e_hr
    return utc_hour >= s_hr or utc_hour < e_hr


def _is_critical_weather_bypass(ctx: Dict[str, Any]) -> bool:
    wx_map = ctx.get("weatherByApiary") or {}
    wx = next(iter(wx_map.values()), {}) if isinstance(wx_map, dict) and wx_map else {}
    hourly = ctx.get("hourlySummary") or {}
    temp = _safe_float(wx.get("outsideTemp") if wx.get("outsideTemp") is not None else hourly.get("latestTempC"))
    wind = _safe_float(wx.get("outsideWind") if wx.get("outsideWind") is not None else hourly.get("latestWindKph"))
    if temp is not None and (temp < 12.0 or temp >= 37.5):
        return True
    if wind is not None and wind >= 35.0:
        return True
    return False


async def _has_proactive_dedupe(user_id: str, dedupe_key: str) -> bool:
    for row in _MEM_PROACTIVE_RUNS.get(user_id, []):
        if row.get("dedupe_key") == dedupe_key and row.get("status") in ("sent", "dry_run"):
            return True
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_proactive_runs"
                    f"?user_id=eq.{quote(user_id, safe='')}&dedupe_key=eq.{quote(dedupe_key, safe='')}&select=id,status&limit=1",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows and rows[0].get("status") in ("sent", "dry_run"):
                        return True
        except Exception as exc:
            logger.warning("Supabase check proactive dedupe failed: %s", exc)
    return False


async def _record_proactive_run(
    *,
    user_id: str,
    automation_id: Optional[str],
    run_kind: str,
    dedupe_key: str,
    channel: str,
    status: str,
    summary: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    row: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "automation_id": automation_id,
        "run_kind": run_kind,
        "dedupe_key": dedupe_key,
        "channel": channel,
        "status": status,
        "summary": summary[:400],
        "metadata": metadata or {},
        "created_at": now_iso,
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_proactive_runs?on_conflict=user_id,dedupe_key",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=representation"),
                    json=row,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        row = data[0]
        except Exception as exc:
            logger.warning("Supabase record_proactive_run failed: %s", exc)

    bucket = _MEM_PROACTIVE_RUNS.setdefault(user_id, [])
    bucket[:] = [r for r in bucket if r.get("dedupe_key") != dedupe_key]
    bucket.insert(0, dict(row))
    if len(bucket) > _MEM_MAX_PER_USER:
        del bucket[_MEM_MAX_PER_USER:]
    _trim_mem()
    return row


def _within_cooldown(recipe: Dict[str, Any], now_utc: datetime) -> bool:
    last_trig = recipe.get("last_triggered_at")
    cooldown_min = _safe_int(recipe.get("cooldown_minutes")) or 0
    if not last_trig or cooldown_min <= 0:
        return False
    try:
        prev_dt = datetime.fromisoformat(str(last_trig).replace("Z", "+00:00"))
        return (now_utc - prev_dt) < timedelta(minutes=cooldown_min)
    except ValueError:
        return False


def _map_trigger_to_run_kind(trigger_type: str) -> str:
    return {
        "schedule": "daily_briefing",
        "weather_threshold": "weather_alert",
        "forage_dearth": "forage_alert",
        "task_due": "task_reminder",
        "hourly_datapoint": "recipe",
        "webhook_event": "webhook_event",
    }.get(trigger_type, "recipe")


def _map_trigger_to_msg_category(trigger_type: str, recipe: Dict[str, Any]) -> str:
    payload = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), dict) else {}
    explicit = str(payload.get("category") or "").strip().lower()
    if explicit in (
        "ceba_chat",
        "daily_briefing",
        "weather_alert",
        "hive_alert",
        "hourly_report",
        "proactive_recipe",
        "agent_action",
        "verification",
        "system",
    ):
        return explicit
    return {
        "schedule": "daily_briefing",
        "weather_threshold": "weather_alert",
        "forage_dearth": "proactive_recipe",
        "task_due": "hive_alert",
        "hourly_datapoint": "hourly_report",
        "webhook_event": "proactive_recipe",
    }.get(trigger_type, "proactive_recipe")


async def _resolve_user_bindings_and_fallback(user_id: str) -> List[Dict[str, Any]]:
    try:
        from api._messaging_channels import list_user_channel_bindings
        from api._whatsapp_ceba import _get_user_settings
    except ImportError:
        from _messaging_channels import list_user_channel_bindings  # type: ignore
        from _whatsapp_ceba import _get_user_settings  # type: ignore

    bindings = await list_user_channel_bindings(user_id)
    active = [b for b in bindings if b.get("verified") and b.get("enabled") and b.get("address")]
    if active:
        return active

    # Fallback to verified & enabled whatsapp_user_settings when no ceba_channel_bindings row exists
    wa_settings = await _get_user_settings(user_id)
    if wa_settings.get("phone_verified") and wa_settings.get("enabled") and wa_settings.get("phone_e164"):
        return [
            {
                "user_id": user_id,
                "channel": "whatsapp",
                "address": wa_settings["phone_e164"],
                "verified": True,
                "enabled": True,
                "daily_briefing_enabled": bool(wa_settings.get("daily_briefing_enabled", True)),
                "daily_briefing_hour": int(wa_settings.get("daily_briefing_hour", 7)),
                "weather_alerts_enabled": bool(wa_settings.get("weather_alerts_enabled", True)),
                "hive_alerts_enabled": bool(wa_settings.get("hive_alerts_enabled", True)),
                "hourly_report_enabled": bool(wa_settings.get("hourly_report_enabled", False)),
                "ceba_chat_enabled": bool(wa_settings.get("ceba_chat_enabled", True)),
                "proactive_enabled": True,
                "preferred_language": wa_settings.get("preferred_language", "auto"),
                "timezone": wa_settings.get("timezone", _DEFAULT_TIMEZONE),
                "quiet_hours_start": wa_settings.get("quiet_hours_start"),
                "quiet_hours_end": wa_settings.get("quiet_hours_end"),
            }
        ]
    return []


async def run_proactive_outreach_for_user(
    user_id: str,
    *,
    force: bool = False,
    trigger_source: str = "cron",
    event_payload: Optional[Dict[str, Any]] = None,
    channel_override: Optional[str] = None,
    now_utc: Optional[datetime] = None,
    dry_run_preview: bool = False,
) -> Dict[str, Any]:
    """
    Evaluate enabled recipes and proactive briefings strictly for `user_id`,
    enforcing quiet hours, cooldowns, deduplication, and `sensors_connected: False`.
    """
    uid = str(user_id or "").strip()
    now = now_utc or datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")

    try:
        from api._messaging_channels import insert_channel_message, send_channel_message
        from api._whatsapp_ceba import _load_user_whatsapp_context
    except ImportError:
        from _messaging_channels import insert_channel_message, send_channel_message  # type: ignore
        from _whatsapp_ceba import _load_user_whatsapp_context  # type: ignore

    bindings = await _resolve_user_bindings_and_fallback(uid)
    if not bindings:
        return {
            "ok": True,
            "user_id": uid,
            "dispatched": 0,
            "suppressed": 0,
            "status": "no_verified_channel",
            "results": [],
            "sensors_connected": False,
        }

    bindings_by_ch = {str(b["channel"]): b for b in bindings}
    default_binding = (
        bindings_by_ch.get(channel_override)
        if channel_override and channel_override in bindings_by_ch
        else next(
            (bindings_by_ch[ch] for ch in ("whatsapp", "telegram", "sms", "imessage") if ch in bindings_by_ch),
            bindings[0],
        )
    )

    if not force and not default_binding.get("proactive_enabled", True):
        return {
            "ok": True,
            "user_id": uid,
            "dispatched": 0,
            "suppressed": 1,
            "status": "suppressed_disabled",
            "results": [],
            "sensors_connected": False,
        }

    ctx = await _load_user_whatsapp_context(uid)
    if event_payload:
        ctx["eventPayload"] = event_payload
    critical_bypass = _is_critical_weather_bypass(ctx)

    recipes = await list_recipes(uid)
    enabled_recipes = [r for r in recipes if r.get("enabled", True)]

    dispatched = 0
    suppressed = 0
    results: List[Dict[str, Any]] = []
    has_schedule_recipe = any(r.get("trigger_type") == "schedule" for r in enabled_recipes)

    candidates: List[Dict[str, Any]] = list(enabled_recipes)
    if not has_schedule_recipe and default_binding.get("daily_briefing_enabled", True):
        candidates.append(
            {
                "id": f"default-daily-briefing-{uid}",
                "slug": "morning_apiary_brief",
                "name": "Daily Apiary Briefing",
                "trigger_type": "schedule",
                "schedule_hour": int(default_binding.get("daily_briefing_hour", 7)),
                "condition_json": {},
                "action_type": "send_briefing",
                "action_payload": {
                    "category": "daily_briefing",
                    "language": default_binding.get("preferred_language", "auto"),
                },
                "channel_preference": default_binding["channel"],
                "cooldown_minutes": 720,
                "_synthetic_default": True,
            }
        )

    for recipe in candidates:
        rid = str(recipe.get("id") or "")
        trigger_type = str(recipe.get("trigger_type") or "schedule")
        run_kind = _map_trigger_to_run_kind(trigger_type)

        pref_ch = str(channel_override or recipe.get("channel_preference") or "auto").lower()
        target_binding = (
            bindings_by_ch.get(pref_ch)
            if pref_ch != "auto" and pref_ch in bindings_by_ch
            else default_binding
        )
        ch = str(target_binding["channel"])
        address = str(target_binding["address"])

        # Apply user's preferred language unless recipe explicitly specifies one
        recipe_eval = dict(recipe)
        act_pay = dict(recipe.get("action_payload") or {})
        if not act_pay.get("language"):
            act_pay["language"] = target_binding.get("preferred_language", "en")
        recipe_eval["action_payload"] = act_pay

        local_hour = resolve_local_hour(target_binding.get("timezone"), now)
        matched, reason, msg_text = evaluate_recipe_against_context(
            recipe_eval,
            ctx,
            now,
            force_schedule=force,
            local_hour=local_hour,
        )
        if not matched:
            results.append(
                {
                    "recipe_id": rid,
                    "name": recipe.get("name"),
                    "trigger_type": trigger_type,
                    "matched": False,
                    "reason": reason,
                }
            )
            continue

        # Build deterministic dedupe key
        if trigger_type == "webhook_event" and isinstance(event_payload, dict) and event_payload.get("event_id"):
            base_dedupe = f"webhook:{rid}:{event_payload['event_id']}"
        elif trigger_type == "schedule":
            base_dedupe = f"schedule:{rid}:{today_str}"
        else:
            window_bucket = f"{today_str}T{local_hour:02d}"
            base_dedupe = f"{run_kind}:{rid}:{window_bucket}"

        is_critical_alert = trigger_type == "weather_threshold" and critical_bypass
        if not force and not is_critical_alert and _in_quiet_hours(target_binding, local_hour):
            suppressed += 1
            await _record_proactive_run(
                user_id=uid,
                automation_id=None if recipe.get("_synthetic_default") else rid,
                run_kind=run_kind,
                dedupe_key=f"{base_dedupe}:qh:{uuid.uuid4().hex[:6]}",
                channel=ch,
                status="suppressed_quiet_hours",
                summary="Suppressed due to quiet hours",
            )
            results.append(
                {
                    "recipe_id": rid,
                    "name": recipe.get("name"),
                    "matched": True,
                    "status": "suppressed_quiet_hours",
                    "channel": ch,
                }
            )
            continue

        if not force and (_within_cooldown(recipe, now) or await _has_proactive_dedupe(uid, base_dedupe)):
            suppressed += 1
            results.append(
                {
                    "recipe_id": rid,
                    "name": recipe.get("name"),
                    "matched": True,
                    "status": "suppressed_cooldown",
                    "dedupe_key": base_dedupe,
                    "channel": ch,
                }
            )
            continue

        final_dedupe = (
            f"{base_dedupe}:force:{uuid.uuid4().hex[:8]}"
            if (force and await _has_proactive_dedupe(uid, base_dedupe))
            else base_dedupe
        )

        if dry_run_preview:
            results.append(
                {
                    "recipe_id": rid,
                    "name": recipe.get("name"),
                    "matched": True,
                    "status": "preview",
                    "channel": ch,
                    "message": msg_text,
                    "dedupe_key": final_dedupe,
                }
            )
            continue

        delivery = await send_channel_message(ch, address, msg_text)
        deliv_status = str(delivery.get("status") or ("dry_run" if delivery.get("dry_run") else "failed"))
        run_status = "sent" if deliv_status in ("sent", "delivered") else ("dry_run" if deliv_status == "dry_run" else "failed")

        await _record_proactive_run(
            user_id=uid,
            automation_id=None if recipe.get("_synthetic_default") else rid,
            run_kind=run_kind,
            dedupe_key=final_dedupe,
            channel=ch,
            status=run_status,
            summary=msg_text[:300],
            metadata={"trigger_source": trigger_source, "provider": delivery.get("provider")},
        )

        if run_status in ("sent", "dry_run"):
            dispatched += 1
            msg_cat = _map_trigger_to_msg_category(trigger_type, recipe_eval)
            await insert_channel_message(
                user_id=uid,
                channel=ch,
                address=address,
                direction="outbound",
                category=msg_cat,
                body=msg_text,
                provider=str(delivery.get("provider") or "dry_run"),
                status=deliv_status,
                provider_message_id=delivery.get("provider_message_id"),
                metadata={"proactive": True, "recipe_id": rid, "trigger_source": trigger_source},
            )
            if not recipe.get("_synthetic_default"):
                await _mark_recipe_triggered(uid, rid, now.isoformat())
        else:
            suppressed += 1

        results.append(
            {
                "recipe_id": rid,
                "name": recipe.get("name"),
                "matched": True,
                "status": run_status,
                "channel": ch,
                "delivery": delivery,
                "message": msg_text,
                "dedupe_key": final_dedupe,
            }
        )

    return {
        "ok": True,
        "user_id": uid,
        "trigger_source": trigger_source,
        "dispatched": dispatched,
        "suppressed": suppressed,
        "results": results,
        "sensors_connected": False,
    }


async def _mark_recipe_triggered(user_id: str, recipe_id: str, now_iso: str) -> None:
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.patch(
                    f"{sb_url}/rest/v1/ceba_automations?id=eq.{quote(recipe_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
                    headers=_sb_headers(sb_key),
                    json={"last_triggered_at": now_iso, "last_evaluated_at": now_iso},
                )
        except Exception as exc:
            logger.warning("Supabase mark_recipe_triggered failed: %s", exc)
    for r in _MEM_AUTOMATIONS_BY_USER.get(user_id, []):
        if str(r.get("id") or "") == recipe_id:
            r["last_triggered_at"] = now_iso
            r["last_evaluated_at"] = now_iso


async def run_proactive_outreach_batch(
    *,
    force: bool = False,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Iterate all users with verified & enabled channel bindings or whatsapp_user_settings."""
    now = now_utc or datetime.now(timezone.utc)
    try:
        from api._messaging_channels import list_all_active_binding_user_ids
    except ImportError:
        from _messaging_channels import list_all_active_binding_user_ids  # type: ignore

    user_ids = await list_all_active_binding_user_ids()
    total_dispatched = 0
    total_suppressed = 0
    user_reports: List[Dict[str, Any]] = []
    for uid in user_ids:
        try:
            rep = await run_proactive_outreach_for_user(uid, force=force, trigger_source="cron", now_utc=now)
            d_cnt = int(rep.get("dispatched") or 0)
            s_cnt = int(rep.get("suppressed") or 0)
            total_dispatched += d_cnt
            total_suppressed += s_cnt
            user_reports.append(
                {
                    "user_id": uid,
                    "dispatched": d_cnt,
                    "suppressed": s_cnt,
                }
            )
        except Exception as exc:
            logger.warning("Proactive outreach failed for user %s: %s", uid, exc)
            user_reports.append(
                {
                    "user_id": uid,
                    "dispatched": 0,
                    "suppressed": 0,
                    "status": "failed",
                    "error": str(exc),
                }
            )

    return {
        "ok": True,
        "status": "completed",
        "utc_hour": now.hour,
        "users_evaluated": len(user_ids),
        "dispatched": total_dispatched,
        "suppressed": total_suppressed,
        "users": user_reports,
        "sensors_connected": False,
    }
