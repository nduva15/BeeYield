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
import os
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore

import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore

logger = logging.getLogger("beeyield.ceba_recipes")

MAX_DAILY_PROACTIVE_PER_USER = 6
WHATSAPP_24H_WINDOW_SECONDS = 24 * 3600

DEFAULT_QUICK_REPLY_BUTTONS: List[str] = [
    "Show Hive Data",
    "Log Inspection",
    "Snooze 24h",
]

WHATSAPP_UTILITY_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "ceba_hive_critical_alert": {
        "template_name": "ceba_hive_critical_alert",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
    "ceba_daily_apiary_brief": {
        "template_name": "ceba_daily_apiary_brief",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
    "ceba_inspection_reminder": {
        "template_name": "ceba_inspection_reminder",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
    "ceba_harvest_ready": {
        "template_name": "ceba_harvest_ready",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
    "ceba_sensor_offline_warning": {
        "template_name": "ceba_sensor_offline_warning",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
    "ceba_media_diagnostic_alert": {
        "template_name": "ceba_media_diagnostic_alert",
        "category": "UTILITY",
        "kenya_rate_usd": 0.0040,
        "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
    },
}

LEGACY_TO_CANONICAL_UTILITY_TEMPLATES: Dict[str, str] = {
    "hive_critical_alert": "ceba_hive_critical_alert",
    "daily_apiary_brief": "ceba_daily_apiary_brief",
    "inspection_reminder": "ceba_inspection_reminder",
    "harvest_readiness": "ceba_harvest_ready",
    "sensor_offline_warning": "ceba_sensor_offline_warning",
    "media_diagnostic_alert": "ceba_media_diagnostic_alert",
}


def resolve_utility_template_name(template_name: str) -> str:
    """Resolve legacy or canonical Meta Utility template names to canonical `ceba_*` names."""
    key = (template_name or "").strip().lower()
    if not key:
        return ""
    if key in WHATSAPP_UTILITY_TEMPLATES:
        return key
    return LEGACY_TO_CANONICAL_UTILITY_TEMPLATES.get(key, key)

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
    "east africa time": 180,
    "cat": 120,
    "wat": 60,
    "europe/london": 0,
    "america/new_york": -300,
    "america/chicago": -360,
    "america/los_angeles": -480,
}

VALID_TRIGGER_TYPES = frozenset(
    {
        "schedule",
        "weather_threshold",
        "hourly_datapoint",
        "forage_dearth",
        "task_due",
        "webhook_event",
        "media_diagnostic",
        "vision_pathology",
        "acoustic_anomaly",
    }
)
VALID_ACTION_TYPES = frozenset(
    {
        "send_briefing",
        "send_alert",
        "create_task",
        "add_note",
        "run_ceba_prompt",
        "escalate_agronomist",
        "send_template",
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

# Extended multimodal & harvest presets (6th & 7th presets; indexed in _PRESETS_BY_SLUG
# and ALL_RECIPE_PRESETS while preserving the 5 core slugs in RECIPE_PRESETS for
# strict backwards compatibility with existing API consumers and tests).
MULTIMODAL_RECIPE_PRESETS: List[Dict[str, Any]] = [
    {
        "slug": "multimodal_hive_anomaly_alert",
        "name": "Multimodal Hive Anomaly Alert",
        "description": (
            "Fires on high-severity FrameSense Varroa/brood pathology or EdgeSound "
            "swarming/queenless acoustic diagnostics and sends the hive_critical_alert "
            "Meta Utility Template with Quick Reply buttons."
        ),
        "trigger_type": "media_diagnostic",
        "schedule_hour": None,
        "condition_json": {
            "severity_in": ["high", "critical"],
            "pathologies": [
                "varroa",
                "varroa_mite",
                "afb",
                "efb",
                "chalkbrood",
                "brood_disease",
                "small_hive_beetle",
            ],
            "acoustic_anomalies": [
                "swarming",
                "swarm_prep",
                "queenless",
                "piping",
                "roaring",
                "distress",
            ],
            "min_confidence": 0.65,
        },
        "action_type": "send_template",
        "action_payload": {
            "category": "hive_alert",
            "template_name": "ceba_hive_critical_alert",
            "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
        },
        "cooldown_minutes": 180,
    },
    {
        "slug": "harvest_readiness_watch",
        "name": "Harvest Readiness Watch",
        "description": (
            "Fires when peak floral NDVI/bloom aligns with strong colony readiness "
            "and dispatches the ceba_harvest_ready Meta Utility Template."
        ),
        "trigger_type": "forage_dearth",
        "schedule_hour": None,
        "condition_json": {
            "ndvi_gte": 0.55,
            "bloom_stage": "peak",
            "require_strong_colony": True,
        },
        "action_type": "send_template",
        "action_payload": {
            "category": "proactive_recipe",
            "template_name": "ceba_harvest_ready",
            "quick_reply_buttons": list(DEFAULT_QUICK_REPLY_BUTTONS),
        },
        "cooldown_minutes": 1440,
    },
]

ALL_RECIPE_PRESETS: List[Dict[str, Any]] = [*RECIPE_PRESETS, *MULTIMODAL_RECIPE_PRESETS]

_PRESETS_BY_SLUG: Dict[str, Dict[str, Any]] = {p["slug"]: p for p in ALL_RECIPE_PRESETS}


def list_preset_recipes(*, include_multimodal: bool = True) -> List[Dict[str, Any]]:
    """Return built-in recipe presets (5 core or all 7 including multimodal & harvest)."""
    source = ALL_RECIPE_PRESETS if include_multimodal else RECIPE_PRESETS
    return [dict(p) for p in source]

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


def _validate_jsonlogic_in_recipe(
    cond: Dict[str, Any],
    explicit_jl: Any = None,
) -> Optional[Dict[str, Any]]:
    """Validate any JsonLogic AST in `condition_json['jsonlogic']` or `jsonlogic_json`."""
    has_cond_jl = "jsonlogic" in cond and cond["jsonlogic"] is not None
    has_explicit_jl = explicit_jl is not None
    if not has_cond_jl and not has_explicit_jl:
        return None
    try:
        from api._ceba_jsonlogic import validate_jsonlogic
    except ImportError:
        from _ceba_jsonlogic import validate_jsonlogic  # type: ignore

    if has_cond_jl:
        ok, err = validate_jsonlogic(cond["jsonlogic"])
        if not ok:
            raise ValueError(err or "Invalid JsonLogic in condition_json")
    if has_explicit_jl:
        ok_exp, err_exp = validate_jsonlogic(explicit_jl)
        if not ok_exp:
            raise ValueError(err_exp or "Invalid jsonlogic_json")

    resolved = explicit_jl if has_explicit_jl else cond.get("jsonlogic")
    return dict(resolved) if isinstance(resolved, dict) else resolved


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
    _validate_jsonlogic_in_recipe(cleaned)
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

    # 5b. Multimodal vision / acoustic / media diagnostics
    # Do not intercept quantitative threshold or FrameSense metric NL rules so step 5d compiles their JsonLogic AST.
    has_quant_or_framesense_expr = bool(
        re.search(
            r"(?:>=|<=|>|<|%|\bper\s+100\b|\bexceeds?\b|\babove\b|\bover\b|\breaches?\b|\bbelow\b|\bunder\b|\bless\s+than\b|\bdrops?\b|\bat\s+least\b)",
            low,
        )
        or any(
            term in low
            for term in (
                "queen cup",
                "queen cell",
                "food store",
                "honey store",
                "brood solidity",
                "deformed wing",
                "deformed_wing",
                "dwv",
                "swarm signal",
                "swarm_signal_active",
                "visual swarm",
                "drone brood",
                "block ",
                "kitalu ",
            )
        )
    )
    inferred_action = "escalate_agronomist" if ("agronomist" in low or "escalate" in low) else "send_template"
    if not has_quant_or_framesense_expr and any(
        k in low for k in ("varroa", "brood disease", "framesense", "chalkbrood", "afb", "efb", "vision pathology")
    ):
        action_payload.setdefault("category", "hive_alert")
        action_payload.setdefault("template_name", "ceba_hive_critical_alert")
        action_payload.setdefault("quick_reply_buttons", list(DEFAULT_QUICK_REPLY_BUTTONS))
        return {
            "name": raw[:80] if raw else "Vision Pathology Alert",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "vision_pathology",
            "condition_json": {"severity_in": ["high", "critical"], "min_confidence": 0.65},
            "natural_language_rule": raw,
            "action_type": inferred_action,
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 180,
        }

    if not has_quant_or_framesense_expr and any(
        k in low for k in ("swarming", "queenless", "edgesound", "acoustic anomaly", "piping", "buzz anomaly")
    ):
        action_payload.setdefault("category", "hive_alert")
        action_payload.setdefault("template_name", "ceba_hive_critical_alert")
        action_payload.setdefault("quick_reply_buttons", list(DEFAULT_QUICK_REPLY_BUTTONS))
        return {
            "name": raw[:80] if raw else "Acoustic Anomaly Alert",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "acoustic_anomaly",
            "condition_json": {"severity_in": ["high", "critical"], "min_confidence": 0.65},
            "natural_language_rule": raw,
            "action_type": inferred_action,
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 180,
        }

    if not has_quant_or_framesense_expr and any(k in low for k in ("media diagnostic", "hive anomaly", "multimodal")):
        action_payload.setdefault("category", "hive_alert")
        action_payload.setdefault("template_name", "ceba_media_diagnostic_alert")
        action_payload.setdefault("quick_reply_buttons", list(DEFAULT_QUICK_REPLY_BUTTONS))
        return {
            "name": raw[:80] if raw else "Multimodal Diagnostic Alert",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "media_diagnostic",
            "condition_json": {"severity_in": ["high", "critical"], "min_confidence": 0.65},
            "natural_language_rule": raw,
            "action_type": inferred_action,
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 180,
        }

    # 5c. Harvest readiness / peak floral bloom watch
    ndvi_high_m = re.search(r"\bndvi\s*(?:>=|>|above|over|exceeds?)\s*(0\.\d+|\d+(?:\.\d+)?)", low)
    if "harvest" in low or "peak bloom" in low or "floral bloom" in low or ndvi_high_m:
        h_cond: Dict[str, Any] = {
            "ndvi_gte": float(ndvi_high_m.group(1)) if ndvi_high_m else 0.55,
            "bloom_stage": "peak",
            "require_strong_colony": True,
        }
        action_payload.setdefault("category", "proactive_recipe")
        action_payload.setdefault("template_name", "ceba_harvest_ready")
        action_payload.setdefault("quick_reply_buttons", list(DEFAULT_QUICK_REPLY_BUTTONS))
        return {
            "name": raw[:80] if raw else "Harvest Readiness Watch",
            "description": raw,
            "source": "natural_language",
            "trigger_type": "forage_dearth",
            "condition_json": h_cond,
            "natural_language_rule": raw,
            "action_type": "send_template",
            "action_payload": action_payload,
            "channel_preference": channel_pref,
            "schedule_hour": None,
            "cooldown_minutes": 1440,
        }

    # 5d. Hive / Pollination / Soil JsonLogic rules (weight drop, Block B, avocado/macadamia foraging drop, soil moisture)
    try:
        try:
            from api._ceba_jsonlogic import compile_nl_to_jsonlogic
        except ImportError:
            from _ceba_jsonlogic import compile_nl_to_jsonlogic  # type: ignore
        jl_compiled = compile_nl_to_jsonlogic(raw)
        jl_signals = set(jl_compiled.get("detected_signals") or [])
        if jl_signals & {
            "weight_drop",
            "foraging_drop",
            "soil_moisture",
            "brood_temp_swing",
            "brood_temp_low",
            "brood_temp_high",
            "farm_block",
            "crop_filter",
            "capped_queen_cells",
            "queen_cups",
            "food_stores",
            "brood_solidity",
            "deformed_wing",
            "varroa",
            "swarm_signal",
        }:
            jl_ast = jl_compiled.get("jsonlogic_json") or jl_compiled.get("jsonlogic")
            jl_cond = dict(jl_compiled.get("condition_json") or {})
            if jl_ast is not None:
                jl_cond["jsonlogic"] = jl_ast
            if jl_compiled.get("farm_block"):
                action_payload.setdefault("farm_block", jl_compiled["farm_block"])
            if jl_compiled.get("target_recipient"):
                action_payload.setdefault("target_recipient", jl_compiled["target_recipient"])
            action_payload.setdefault("category", "proactive_recipe")
            return {
                "name": str(jl_compiled.get("name") or raw[:80] or "CEBA JsonLogic Recipe"),
                "description": raw,
                "source": "natural_language",
                "trigger_type": str(jl_compiled.get("trigger_type") or "webhook_event"),
                "condition_json": jl_cond,
                "jsonlogic_json": jl_ast,
                "farm_block": jl_compiled.get("farm_block"),
                "natural_language_rule": raw,
                "action_type": str(jl_compiled.get("action_type") or "send_alert"),
                "action_payload": action_payload,
                "channel_preference": jl_compiled.get("channel_preference") or channel_pref,
                "schedule_hour": None,
                "cooldown_minutes": 360,
            }
    except Exception:
        pass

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
    raw_explicit_jl = data.get("jsonlogic_json") if "jsonlogic_json" in data else parsed.get("jsonlogic_json")
    jsonlogic_payload = _validate_jsonlogic_in_recipe(validated_cond, raw_explicit_jl)
    if jsonlogic_payload is not None and "jsonlogic" not in validated_cond:
        validated_cond["jsonlogic"] = jsonlogic_payload

    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "slug": slug or None,
        "name": name,
        "description": data.get("description") or parsed.get("description") or rule_text or None,
        "source": source,
        "trigger_type": trigger_type,
        "condition_json": validated_cond,
        "jsonlogic_json": jsonlogic_payload,
        "farm_block": data.get("farm_block") or parsed.get("farm_block") or validated_cond.get("block"),
        "crop_pack_slug": data.get("crop_pack_slug"),
        "crop_pack_version": data.get("crop_pack_version"),
        "shared_from_code": data.get("shared_from_code"),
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
                sb_body = {k: v for k, v in record.items() if v is not None}
                for _ in range(6):
                    resp = await client.post(
                        f"{sb_url}/rest/v1/ceba_automations",
                        headers=_sb_headers(sb_key, prefer="return=representation"),
                        json=sb_body,
                    )
                    if resp.status_code < 400:
                        res_data = resp.json()
                        if isinstance(res_data, list) and res_data:
                            record = {**record, **res_data[0]}
                        break
                    err_text = resp.text or ""
                    missing_m = re.search(r"Could not find the '([^']+)' column", err_text)
                    if missing_m and missing_m.group(1) in sb_body:
                        sb_body.pop(missing_m.group(1), None)
                        continue
                    break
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
        "jsonlogic_json",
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

    raw_jl_override = clean_patch.get("jsonlogic_json") if "jsonlogic_json" in clean_patch else patch.get("jsonlogic")
    has_jl_override = ("jsonlogic_json" in clean_patch) or ("jsonlogic" in patch)

    async def _load_existing_condition_json() -> Dict[str, Any]:
        for row in _MEM_AUTOMATIONS_BY_USER.get(uid, []):
            if str(row.get("id") or "") == rid or (row.get("slug") and str(row["slug"]) == rid):
                existing_cond = row.get("condition_json")
                if isinstance(existing_cond, dict):
                    return dict(existing_cond)
        sb_u, sb_k = _sb_creds()
        if sb_u and sb_k:
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    r_existing = await client.get(
                        f"{sb_u}/rest/v1/ceba_automations?id=eq.{quote(rid, safe='')}&user_id=eq.{quote(uid, safe='')}&select=condition_json&limit=1",
                        headers=_sb_headers(sb_k),
                    )
                    if r_existing.status_code < 400:
                        rows_ex = r_existing.json() if r_existing.content else []
                        if isinstance(rows_ex, list) and rows_ex and isinstance(rows_ex[0].get("condition_json"), dict):
                            return dict(rows_ex[0]["condition_json"])
            except Exception as exc:
                logger.warning("Failed to load existing condition_json during update_recipe: %s", exc)
        return {}

    if has_jl_override:
        base_cond = (
            dict(clean_patch["condition_json"])
            if isinstance(clean_patch.get("condition_json"), dict)
            else await _load_existing_condition_json()
        )
        if raw_jl_override is not None:
            validated_jl = _validate_jsonlogic_in_recipe({}, raw_jl_override)
            clean_patch["jsonlogic_json"] = validated_jl
            base_cond["jsonlogic"] = validated_jl
        else:
            clean_patch["jsonlogic_json"] = None
            base_cond.pop("jsonlogic", None)
        clean_patch["condition_json"] = base_cond
    elif isinstance(clean_patch.get("condition_json"), dict):
        if isinstance(clean_patch["condition_json"].get("jsonlogic"), dict):
            validated_jl = _validate_jsonlogic_in_recipe(clean_patch["condition_json"], None)
            clean_patch["condition_json"]["jsonlogic"] = validated_jl
            clean_patch["jsonlogic_json"] = validated_jl
        elif "jsonlogic" in clean_patch["condition_json"] and clean_patch["condition_json"].get("jsonlogic") is None:
            clean_patch["jsonlogic_json"] = None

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


_FRAMESENSE_DIAG_KEYS = frozenset(
    {
        "tier",
        "pest_screening_status",
        "cell_counts",
        "swarm_visual_signals",
        "adult_bees",
        "issues",
        "food_stores_pct",
        "brood_solidity_pct",
        "varroa_per_100_bees",
    }
)


def _is_framesense_diagnostic(val: Dict[str, Any]) -> bool:
    return any(k in val for k in ("pest_screening_status", "cell_counts", "swarm_visual_signals", "adult_bees", "issues"))


def _normalize_framesense_diagnostic(val: Dict[str, Any]) -> Dict[str, Any]:
    if not _is_framesense_diagnostic(val):
        return val
    try:
        try:
            from api._ceba_jsonlogic import build_framesense_rule_context
        except ImportError:
            from _ceba_jsonlogic import build_framesense_rule_context  # type: ignore
        fs_ctx = build_framesense_rule_context(val)
    except Exception:
        return val
    normalized = dict(val)
    for k, v in fs_ctx.items():
        if k == "diagnostics":
            continue
        if k not in normalized or normalized.get(k) is None:
            normalized[k] = v
    if not normalized.get("label") and isinstance(fs_ctx.get("pathology"), list) and fs_ctx["pathology"]:
        normalized["label"] = fs_ctx["pathology"][0]
    return normalized


def _resolve_media_diagnostic(ctx: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Extract grounded multimodal diagnostic payload from per-user context without fabricating."""
    for key in ("mediaDiagnostic", "diagnosticPayload", "latestDiagnostic"):
        val = ctx.get(key)
        if isinstance(val, dict) and val:
            return _normalize_framesense_diagnostic(val)
    diag_dict = ctx.get("diagnostics")
    if isinstance(diag_dict, dict) and diag_dict:
        return _normalize_framesense_diagnostic(diag_dict)
    for list_key in ("recentDiagnostics", "diagnostics"):
        items = ctx.get(list_key)
        if isinstance(items, list) and items and isinstance(items[0], dict):
            return _normalize_framesense_diagnostic(items[0])
    ev = ctx.get("eventPayload")
    if isinstance(ev, dict) and ev:
        diag_keys = {
            "label",
            "pathology",
            "anomaly",
            "predicted_class",
            "finding",
            "severity",
            "risk_level",
            "modality",
            "engine",
            "diagnostic_type",
            *_FRAMESENSE_DIAG_KEYS,
        }
        if any(k in ev for k in diag_keys):
            return _normalize_framesense_diagnostic(ev)
    return None


def _has_strong_colony_signal(ctx: Dict[str, Any]) -> Tuple[bool, str]:
    """Check whether real hives or inspections in `ctx` indicate a strong/healthy colony."""
    hives = [h for h in (ctx.get("hives") or []) if isinstance(h, dict)]
    inspections = [i for i in (ctx.get("inspections") or ctx.get("recentInspections") or []) if isinstance(i, dict)]
    if not hives and not inspections:
        return False, "missing_ground_truth"

    strong_labels = {"strong", "healthy", "excellent", "good", "active", "thriving"}
    for insp in inspections:
        h_status = str(insp.get("health_status") or "").strip().lower()
        rating = insp.get("health_rating")
        if h_status in strong_labels:
            return True, f"inspection health={h_status}"
        if rating is not None:
            try:
                if float(rating) >= 4.0:
                    return True, f"inspection rating={rating}/5"
            except (TypeError, ValueError):
                pass

    for hive in hives:
        strength = str(hive.get("colony_strength") or hive.get("health_status") or hive.get("status") or "").strip().lower()
        if strength in strong_labels:
            code = str(hive.get("hive_code") or hive.get("nickname") or "Hive")
            return True, f"colony {code} ({strength})"

    return False, "colony_not_ready"


def resolve_user_local_time(
    now_utc: datetime,
    tz_name: Optional[str] = None,
    tz_offset_minutes: Optional[int] = None,
) -> datetime:
    """
    Convert `now_utc` to user's local timezone.
    Defaults cleanly to UTC when unset so existing UTC schedule & quiet-hour callers behave identically.
    Supports IANA names (including `Africa/Nairobi` UTC+3 even on Windows without tzdata) and UTC±H offsets.
    """
    utc_dt = now_utc if now_utc.tzinfo is not None else now_utc.replace(tzinfo=timezone.utc)
    utc_dt = utc_dt.astimezone(timezone.utc)

    if tz_offset_minutes is not None:
        try:
            return utc_dt.astimezone(timezone(timedelta(minutes=int(tz_offset_minutes))))
        except (TypeError, ValueError):
            pass

    raw_tz = str(tz_name or "").strip()
    if not raw_tz or raw_tz.lower() in ("utc", "etc/utc", "gmt", "z"):
        return utc_dt

    if ZoneInfo is not None:
        try:
            return utc_dt.astimezone(ZoneInfo(raw_tz))
        except Exception:
            pass

    low = raw_tz.lower()
    if low in _FALLBACK_TZ_OFFSETS_MIN:
        return utc_dt.astimezone(timezone(timedelta(minutes=_FALLBACK_TZ_OFFSETS_MIN[low])))

    off_m = re.match(r"^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$", low)
    if off_m:
        sign = 1 if off_m.group(1) == "+" else -1
        hrs = int(off_m.group(2))
        mins = int(off_m.group(3) or 0)
        if hrs <= 14 and mins < 60:
            return utc_dt.astimezone(timezone(timedelta(minutes=sign * (hrs * 60 + mins))))

    return utc_dt


def is_within_whatsapp_24h_window(
    last_inbound_at: Optional[Any],
    now_utc: Optional[datetime] = None,
) -> bool:
    """
    Return True iff `last_inbound_at` is within Meta's 24-hour customer service window.
    Lazily delegates to `api._whatsapp_media_pipeline.is_within_whatsapp_24h_window` when available.
    """
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    try:
        from api._whatsapp_media_pipeline import (  # type: ignore
            is_within_whatsapp_24h_window as _ext_24h_check,
        )

        try:
            ext_res = _ext_24h_check(last_inbound_at, now_utc=now)
        except TypeError:
            ext_res = _ext_24h_check(last_inbound_at)
        if isinstance(ext_res, dict):
            return bool(ext_res.get("open"))
        return bool(ext_res)
    except ImportError:
        pass
    except Exception as exc:
        logger.debug("External 24h window helper fallback: %s", exc)

    if not last_inbound_at:
        return False

    try:
        if isinstance(last_inbound_at, datetime):
            prev_dt = last_inbound_at
        else:
            prev_dt = datetime.fromisoformat(str(last_inbound_at).strip().replace("Z", "+00:00"))
        if prev_dt.tzinfo is None:
            prev_dt = prev_dt.replace(tzinfo=timezone.utc)
        delta_s = (now.astimezone(timezone.utc) - prev_dt.astimezone(timezone.utc)).total_seconds()
        return -300.0 <= delta_s < float(WHATSAPP_24H_WINDOW_SECONDS)
    except (TypeError, ValueError):
        return False


def _sanitize_template_param(text: str, max_len: int = 180) -> str:
    cleaned = re.sub(r"[\r\n\t]+", " ", str(text or ""))
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned[:max_len] if cleaned else "N/A"


def resolve_whatsapp_utility_template(
    *,
    run_kind: str,
    trigger_type: str,
    recipe: Dict[str, Any],
    ctx: Dict[str, Any],
    msg_text: str,
    lang: str = "en",
) -> Dict[str, Any]:
    """
    Map a proactive run/recipe to the appropriate Meta Utility Template and Quick Reply buttons
    so tapping any button reopens the 24-hour customer service window.
    """
    act_pay = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), dict) else {}
    slug = str(recipe.get("slug") or "").strip().lower()
    explicit_tpl = str(act_pay.get("template_name") or "").strip().lower()
    ev = ctx.get("eventPayload") if isinstance(ctx.get("eventPayload"), dict) else {}
    ev_type = str(ev.get("event_type") or "").strip().lower()
    diag = _resolve_media_diagnostic(ctx) or {}
    diag_sev = str(diag.get("severity") or diag.get("risk_level") or "").strip().lower()

    resolved_explicit = resolve_utility_template_name(explicit_tpl)
    if resolved_explicit in WHATSAPP_UTILITY_TEMPLATES:
        template_name = resolved_explicit
    elif slug == "harvest_readiness_watch" or run_kind == "harvest_readiness":
        template_name = "ceba_harvest_ready"
    elif slug == "multimodal_hive_anomaly_alert":
        template_name = "ceba_hive_critical_alert"
    elif run_kind == "sensor_offline" or "sensor_offline" in ev_type:
        template_name = "ceba_sensor_offline_warning"
    elif trigger_type in ("media_diagnostic", "vision_pathology", "acoustic_anomaly"):
        template_name = "ceba_hive_critical_alert" if diag_sev in ("high", "critical") else "ceba_media_diagnostic_alert"
    elif run_kind == "daily_briefing" or trigger_type == "schedule":
        template_name = "ceba_daily_apiary_brief"
    elif run_kind == "task_reminder" or trigger_type == "task_due":
        template_name = "ceba_inspection_reminder"
    elif run_kind in ("weather_alert", "forage_alert"):
        template_name = "ceba_hive_critical_alert"
    else:
        template_name = "ceba_daily_apiary_brief"

    apiary_name = "Primary Apiary"
    apiaries = ctx.get("apiaries") or []
    if isinstance(apiaries, list) and apiaries and isinstance(apiaries[0], dict) and apiaries[0].get("name"):
        apiary_name = str(apiaries[0]["name"])
    elif diag.get("hive_code") or diag.get("hive_name"):
        apiary_name = str(diag.get("hive_code") or diag.get("hive_name"))

    raw_params = act_pay.get("template_params")
    if isinstance(raw_params, list) and raw_params:
        template_params = [_sanitize_template_param(str(p)) for p in raw_params[:4]]
    else:
        snippet = _sanitize_template_param(msg_text.replace("*", ""), max_len=160)
        action_hint = (
            "Tap a quick reply below to view hive data, log an inspection, or snooze 24h."
            if not str(lang or "en").lower().startswith("sw")
            else "Bonyeza kitufe hapa chini kuona data ya mzinga, kuandika ukaguzi, au kusitisha saa 24."
        )
        template_params = [
            _sanitize_template_param(apiary_name, max_len=80),
            snippet,
            _sanitize_template_param(action_hint, max_len=120),
        ]

    raw_buttons = act_pay.get("quick_reply_buttons")
    if isinstance(raw_buttons, list) and raw_buttons:
        quick_reply_buttons = [str(b).strip()[:25] for b in raw_buttons[:3] if str(b).strip()]
    else:
        quick_reply_buttons = list(DEFAULT_QUICK_REPLY_BUTTONS)

    lang_code = "sw" if str(lang or "en").lower().startswith("sw") else "en"
    return {
        "template_name": template_name,
        "category": "UTILITY",
        "language_code": lang_code,
        "template_params": template_params,
        "quick_reply_buttons": quick_reply_buttons,
    }


def _build_jsonlogic_eval_data(
    ctx: Dict[str, Any],
    *,
    due_items: Optional[List[Dict[str, Any]]] = None,
    raw_tasks: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Assemble grounded evaluation context for JsonLogic across all 9 trigger types."""
    wx_map = ctx.get("weatherByApiary") or {}
    wx = next(iter(wx_map.values()), {}) if isinstance(wx_map, dict) and wx_map else {}
    hourly = ctx.get("hourlySummary") or {}
    ev = ctx.get("eventPayload") if isinstance(ctx.get("eventPayload"), dict) else {}
    diag = _resolve_media_diagnostic(ctx) or {}

    flat: Dict[str, Any] = {}
    if wx:
        flat.update(
            {
                "temp_c": wx.get("outsideTemp"),
                "wind_kph": wx.get("outsideWind"),
                "precip_mm": wx.get("outsidePrecipMm"),
                "humidity_pct": wx.get("outsideHumidity"),
                "pressure_msl_hpa": wx.get("pressureHpa"),
                "pressure_atm": wx.get("pressureAtm"),
                "vpd_kpa": wx.get("vpdKpa"),
                "apiary_name": wx.get("apiaryName"),
            }
        )
    if hourly:
        flat.setdefault("temp_c", hourly.get("latestTempC"))
        flat.setdefault("wind_kph", hourly.get("latestWindKph"))
        flat.setdefault("precip_mm", hourly.get("latestPrecipMm"))
        flat.setdefault("pressure_msl_hpa", hourly.get("latestPressureMslHpa"))
        flat.setdefault("pressure_atm", hourly.get("latestPressureAtm"))
        flat.update(
            {
                "ndvi": hourly.get("latestNdviForage1500m") if hourly.get("latestNdviForage1500m") is not None else hourly.get("latestNdvi"),
                "forage_dearth_risk": hourly.get("forageDearthRisk"),
                "bloom_stage": hourly.get("bloomStage") or hourly.get("floralBloomStage"),
                "hourly_points_count": hourly.get("hourlyPointsCount"),
            }
        )
    if diag:
        if _is_framesense_diagnostic(diag):
            try:
                try:
                    from api._ceba_jsonlogic import build_framesense_rule_context
                except ImportError:
                    from _ceba_jsonlogic import build_framesense_rule_context  # type: ignore
                flat.update(build_framesense_rule_context(diag))
            except Exception:
                pass
        diag_label = (
            diag.get("label")
            or diag.get("pathology")
            or diag.get("anomaly")
            or diag.get("predicted_class")
            or diag.get("finding")
        )
        flat.update(
            {
                "pathology": diag.get("pathology") or flat.get("pathology") or diag_label,
                "anomaly": diag.get("anomaly") or diag_label,
                "label": diag_label,
                "severity": diag.get("severity") or diag.get("risk_level"),
                "confidence": diag.get("confidence"),
                "modality": diag.get("modality") or diag.get("source") or diag.get("engine"),
                "varroa_mites_per_100": (
                    diag.get("varroa_mites_per_100")
                    if diag.get("varroa_mites_per_100") is not None
                    else (
                        flat.get("varroa_mites_per_100")
                        if "varroa_mites_per_100" in flat
                        else diag.get("varroa_ile_pct")
                    )
                ),
                "queen_cell_count": (
                    diag.get("queen_cell_count")
                    if diag.get("queen_cell_count") is not None
                    else flat.get("capped_queen_cell_count")
                ),
                "hive_name": diag.get("hive_code") or diag.get("hive_name") or diag.get("hive_id") or flat.get("hive_name"),
            }
        )
    if raw_tasks is not None:
        flat["pending_tasks_count"] = len(raw_tasks)
    if due_items is not None:
        flat["due_tasks_count"] = len(due_items)
        flat["tasks"] = due_items
    flat["apiaries_count"] = len(ctx.get("apiaries") or [])
    flat["hives_count"] = len(ctx.get("hives") or [])
    flat["sensors_connected"] = bool(ctx.get("sensors_connected", False))

    for k, v in ev.items():
        if v is not None or k not in flat:
            flat[k] = v
    return flat


def _is_optical_gate_rejected(eval_data: Optional[Dict[str, Any]]) -> bool:
    """Return True if FrameSense optical gate status indicates REJECTED (fail-closed)."""
    if not isinstance(eval_data, dict):
        return False
    candidates = [eval_data]
    nested_diag = eval_data.get("diagnostics")
    if isinstance(nested_diag, dict):
        candidates.append(nested_diag)
    for obj in candidates:
        if str(obj.get("tier") or "").strip().upper() == "REJECTED":
            return True
        if str(obj.get("pest_screening_status") or "").strip().upper() == "REJECTED":
            return True
        if str(obj.get("resolution_mode") or "").strip().lower() == "rejected":
            return True
        if obj.get("gate_passed") is False:
            return True
    return False


def _is_insufficient_resolution_pest_blocked(
    jl_rule: Optional[Dict[str, Any]],
    flat_data: Dict[str, Any],
) -> bool:
    """Fail closed when `INSUFFICIENT_RESOLUTION` meets a JsonLogic rule referencing pest vars."""
    if jl_rule is None:
        return False
    pest_status = str(flat_data.get("pest_screening_status") or "").strip().upper()
    if pest_status != "INSUFFICIENT_RESOLUTION":
        return False
    try:
        try:
            from api._ceba_jsonlogic import FRAMESENSE_PEST_SCREENING_VARS, rule_references_vars
        except ImportError:
            from _ceba_jsonlogic import FRAMESENSE_PEST_SCREENING_VARS, rule_references_vars  # type: ignore
        return bool(rule_references_vars(jl_rule, FRAMESENSE_PEST_SCREENING_VARS))
    except Exception:
        return False


def _evaluate_recipe_jsonlogic(
    jl_rule: Dict[str, Any],
    flat_data: Dict[str, Any],
) -> Tuple[bool, str]:
    """Evaluate a JsonLogic AST safely against grounded `flat_data`."""
    try:
        try:
            from api._ceba_jsonlogic import evaluate_jsonlogic
        except ImportError:
            from _ceba_jsonlogic import evaluate_jsonlogic  # type: ignore
        return bool(evaluate_jsonlogic(jl_rule, flat_data)), "ok"
    except Exception as exc:
        logger.warning("Recipe JsonLogic evaluation rejected/failed: %s", exc)
        return False, "jsonlogic_error"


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
    raw_jl_top = recipe.get("jsonlogic_json")
    raw_jl_rule = raw_jl_top if isinstance(raw_jl_top, dict) and raw_jl_top else cond.get("jsonlogic")
    jl_rule = raw_jl_rule if isinstance(raw_jl_rule, dict) and raw_jl_rule else None
    action_payload = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), dict) else {}
    lang = "sw" if str(action_payload.get("language") or "en").lower().startswith("sw") else "en"

    wx_map = ctx.get("weatherByApiary") or {}
    wx = next(iter(wx_map.values()), {}) if isinstance(wx_map, dict) and wx_map else {}
    hourly = ctx.get("hourlySummary") or {}
    ev = ctx.get("eventPayload") if isinstance(ctx.get("eventPayload"), dict) else {}

    if trigger == "schedule":
        raw_hr = recipe.get("schedule_hour")
        sched_hr = 7 if raw_hr is None else (_safe_int(raw_hr) if _safe_int(raw_hr) is not None else 7)
        if not force_schedule and sched_hr > eval_hour:
            return False, "before_schedule_hour", ""
        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx)
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
        cat = str(action_payload.get("category") or "daily_briefing")
        msg = _build_briefing_text(ctx, lang=lang, category=cat)
        return True, "schedule_matched", msg

    if trigger == "weather_threshold":
        temp = _safe_float(wx.get("outsideTemp") if wx.get("outsideTemp") is not None else (hourly.get("latestTempC") if hourly.get("latestTempC") is not None else ev.get("temp_c")))
        wind = _safe_float(wx.get("outsideWind") if wx.get("outsideWind") is not None else (hourly.get("latestWindKph") if hourly.get("latestWindKph") is not None else ev.get("wind_kph")))
        precip = _safe_float(wx.get("outsidePrecipMm") if wx.get("outsidePrecipMm") is not None else (hourly.get("latestPrecipMm") if hourly.get("latestPrecipMm") is not None else ev.get("precip_mm")))
        pressure_hpa = _safe_float(wx.get("pressureHpa") if wx.get("pressureHpa") is not None else (hourly.get("latestPressureMslHpa") if hourly.get("latestPressureMslHpa") is not None else ev.get("pressure_msl_hpa")))
        pressure_atm = _safe_float(wx.get("pressureAtm") if wx.get("pressureAtm") is not None else (hourly.get("latestPressureAtm") if hourly.get("latestPressureAtm") is not None else ev.get("pressure_atm")))

        apiary_name = wx.get("apiaryName") or (
            (ctx.get("apiaries") or [{}])[0].get("name") if ctx.get("apiaries") else "Primary Apiary"
        )
        if jl_rule is not None:
            if (
                temp is None
                and wind is None
                and precip is None
                and pressure_hpa is None
                and pressure_atm is None
                and not wx
                and not hourly
                and not ev
            ):
                return False, "missing_ground_truth", ""
            flat_data = _build_jsonlogic_eval_data(ctx)
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
            obs_parts: List[str] = []
            if temp is not None:
                obs_parts.append(f"temp {temp}°C")
            if wind is not None:
                obs_parts.append(f"wind {wind} km/h")
            if precip is not None:
                obs_parts.append(f"rain {precip} mm")
            summary = "; ".join(obs_parts) or "JsonLogic weather condition matched"
            if lang == "sw":
                msg = (
                    f"🌦️ *Tahadhari ya CEBA ({recipe.get('name', 'Hali ya Hewa')})*\n"
                    f"• *Kiota*: {apiary_name}\n"
                    f"• *Kipimo halisi*: {summary}\n"
                    "• *Sensor za IoT*: Hazijaunganishwa bado."
                )
            else:
                msg = (
                    f"🌦️ *CEBA Proactive Alert — {recipe.get('name', 'Weather Watch')}*\n"
                    f"• *Apiary*: {apiary_name}\n"
                    f"• *Observed condition*: {summary}\n"
                    "• *IoT Hardware Sensors*: Not linked yet (live weather grounded)."
                )
            return True, "jsonlogic_matched", msg

        if temp is None and wind is None and precip is None and pressure_hpa is None and pressure_atm is None:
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
        pr_hpa_lt = _safe_float(cond.get("pressure_hpa_lt"))
        pr_hpa_lte = _safe_float(cond.get("pressure_hpa_lte"))
        pr_atm_lt = _safe_float(cond.get("pressure_atm_lt"))
        pr_atm_lte = _safe_float(cond.get("pressure_atm_lte"))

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
        if pr_hpa_lt is not None and pressure_hpa is not None and pressure_hpa < pr_hpa_lt:
            reasons.append(f"pressure {pressure_hpa} hPa < {pr_hpa_lt} hPa")
        if pr_hpa_lte is not None and pressure_hpa is not None and pressure_hpa <= pr_hpa_lte:
            reasons.append(f"pressure {pressure_hpa} hPa <= {pr_hpa_lte} hPa")
        if pr_atm_lt is not None and pressure_atm is not None and pressure_atm < pr_atm_lt:
            reasons.append(f"pressure {pressure_atm} atm < {pr_atm_lt} atm")
        if pr_atm_lte is not None and pressure_atm is not None and pressure_atm <= pr_atm_lte:
            reasons.append(f"pressure {pressure_atm} atm <= {pr_atm_lte} atm")

        if not reasons:
            return False, "threshold_not_met", ""

        summary = "; ".join(reasons)
        if lang == "sw":
            msg = (
                f"🌦️ *Tahadhari ya CEBA ({recipe.get('name', 'Hali ya Hewa')})*\n"
                f"• *Kiota*: {apiary_name}\n"
                f"• *Kipimo halisi*: {summary}\n"
                "• *Sensor za IoT*: Hazijaunganishwa bado."
            )
        else:
            msg = (
                f"🌦️ *CEBA Proactive Alert — {recipe.get('name', 'Weather Watch')}*\n"
                f"• *Apiary*: {apiary_name}\n"
                f"• *Observed condition*: {summary}\n"
                "• *IoT Hardware Sensors*: Not linked yet (live weather grounded)."
            )
        return True, "weather_threshold_matched", msg

    if trigger == "forage_dearth":
        resolved_diag = _resolve_media_diagnostic(ctx)
        if _is_optical_gate_rejected(resolved_diag) or _is_optical_gate_rejected(ev):
            return False, "optical_gate_rejected", ""
        # Evaluate JsonLogic rules across forage_dearth whenever `cond["jsonlogic"]` / `jsonlogic_json` is defined
        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx)
            if _is_optical_gate_rejected(flat_data):
                return False, "optical_gate_rejected", ""
            if _is_insufficient_resolution_pest_blocked(jl_rule, flat_data):
                return False, "insufficient_resolution", ""
            has_forage_data = bool(ev) or any(
                flat_data.get(k) is not None
                for k in ("ndvi", "forage_dearth_risk", "bloom_stage", "weight_delta_24h_kg", "weight_drop_24h_kg", "foraging_activity_index")
            )
            if not has_forage_data:
                return False, "missing_ground_truth", ""
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
            if "foraging_activity_index_lt" in cond or "crops" in cond:
                msg = (
                    f"🌸 *CEBA Pollination Alert — {recipe.get('name', 'Pollination Watch')}*\n"
                    f"• *Block / Crop*: {flat_data.get('block') or recipe.get('farm_block') or 'All Blocks'} ({flat_data.get('crop') or 'Bloom'})\n"
                    f"• *Foraging Index*: {flat_data.get('foraging_activity_index', 'drop detected')}\n"
                    "• *Action*: Check hive shade, water access, and spray schedule."
                )
            else:
                msg = (
                    f"🌿 *CEBA Forage & Colony Watch — {recipe.get('name', 'Forage Alert')}*\n"
                    f"• *Block / NDVI*: {flat_data.get('block') or recipe.get('farm_block') or 'Apiary'} | NDVI={flat_data.get('ndvi', 'N/A')}\n"
                    "• *Action*: Verify water troughs, forage bloom, and honey reserves.\n"
                    "• *IoT Sensors*: Not linked yet."
                )
            return True, "jsonlogic_matched", msg

        # Harvest readiness mode (peak floral NDVI/bloom + strong colony)
        is_harvest_watch = (
            "ndvi_gte" in cond
            or "bloom_stage" in cond
            or str(recipe.get("slug") or "").strip().lower() == "harvest_readiness_watch"
        )
        if is_harvest_watch:
            ndvi = _safe_float(hourly.get("latestNdviForage1500m"))
            if ndvi is None:
                ndvi = _safe_float(hourly.get("latestNdvi")) if hourly.get("latestNdvi") is not None else _safe_float(ev.get("ndvi"))
            bloom_stage = str(
                hourly.get("bloomStage")
                or hourly.get("floralBloomStage")
                or ev.get("bloom_stage")
                or ""
            ).strip().lower()
            if ndvi is None and not bloom_stage:
                return False, "missing_ground_truth", ""

            reasons = []
            if "ndvi_gte" in cond and ndvi is not None and float(ndvi) >= float(cond["ndvi_gte"]):
                reasons.append(f"NDVI 1.5km {ndvi} >= {cond['ndvi_gte']}")
            expected_bloom = str(cond.get("bloom_stage") or "").strip().lower()
            if bloom_stage and expected_bloom and bloom_stage == expected_bloom:
                reasons.append(f"floral bloom stage = {bloom_stage}")
            if not reasons:
                return False, "threshold_not_met", ""

            colony_note = ""
            if cond.get("require_strong_colony"):
                strong_ok, strong_reason = _has_strong_colony_signal(ctx)
                if not strong_ok:
                    return False, strong_reason, ""
                colony_note = f"; {strong_reason}"

            if lang == "sw":
                msg = (
                    f"🍯 *Ufuatiliaji wa Mavuno — {recipe.get('name', 'Mavuno Tayari')}*\n"
                    f"• *Ishara halisi*: {'; '.join(reasons)}{colony_note}\n"
                    "• *Hatua*: Kagua masega yaliyofungwa (>= 75% capped) na uache hifadhi ya kutosha ya koloni.\n"
                    "• *Sensor za IoT*: Hazijaunganishwa bado."
                )
            else:
                msg = (
                    f"🍯 *CEBA Harvest Readiness Watch — {recipe.get('name', 'Harvest Readiness')}*\n"
                    f"• *Observed signal*: {'; '.join(reasons)}{colony_note}\n"
                    "• *Action*: Inspect supers for >=75% capped honey frames while leaving healthy colony reserves.\n"
                    "• *IoT Sensors*: Not linked yet."
                )
            return True, "harvest_readiness_matched", msg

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
            "• *IoT Sensors*: Not linked yet."
        )
        return True, "forage_dearth_matched", msg

    if trigger == "task_due":
        raw_tasks = [t for t in (ctx.get("tasks") or ctx.get("pendingTasks") or []) if isinstance(t, dict)]
        within_days_parsed = _safe_int(cond.get("due_within_days"))
        within_days = within_days_parsed if within_days_parsed is not None and within_days_parsed >= 0 else 1
        cutoff = (now + timedelta(days=within_days)).date()
        due_items: List[Dict[str, Any]] = []
        for t in raw_tasks:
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

        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx, due_items=due_items, raw_tasks=raw_tasks)
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
            titles = ", ".join(str(t.get("title") or "Task") for t in due_items[:3]) or "Scheduled task condition"
            msg = (
                f"📋 *CEBA Due Inspection Reminder*\n"
                f"• *Pending due tasks ({len(due_items)})*: {titles}\n"
                "• Reply *complete task <name>* when finished.\n"
                "• *IoT Sensors*: Not linked yet."
            )
            return True, "jsonlogic_matched", msg

        if not due_items:
            return False, "no_due_tasks", ""

        titles = ", ".join(str(t.get("title") or "Task") for t in due_items[:3])
        msg = (
            f"📋 *CEBA Due Inspection Reminder*\n"
            f"• *Pending due tasks ({len(due_items)})*: {titles}\n"
            "• Reply *complete task <name>* when finished.\n"
            "• *IoT Sensors*: Not linked yet."
        )
        return True, "task_due_matched", msg

    if trigger == "hourly_datapoint":
        pts = _safe_int(hourly.get("hourlyPointsCount")) or 0
        min_pts_parsed = _safe_int(cond.get("min_hourly_points"))
        min_pts = min_pts_parsed if min_pts_parsed is not None and min_pts_parsed >= 0 else 1
        if pts < min_pts:
            return False, "missing_ground_truth", ""
        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx)
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
        msg = _build_briefing_text(ctx, lang=lang, category="hourly_report")
        return True, "hourly_datapoint_matched", msg

    if trigger == "webhook_event":
        resolved_diag = _resolve_media_diagnostic(ctx)
        if not ev and not resolved_diag:
            return False, "no_webhook_event", ""
        if _is_optical_gate_rejected(resolved_diag) or _is_optical_gate_rejected(ev):
            return False, "optical_gate_rejected", ""
        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx)
            if _is_optical_gate_rejected(flat_data):
                return False, "optical_gate_rejected", ""
            if _is_insufficient_resolution_pest_blocked(jl_rule, flat_data):
                return False, "insufficient_resolution", ""
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
            summary = str(
                ev.get("message")
                or ev.get("summary")
                or ev.get("event_type")
                or (resolved_diag or {}).get("pest_screening_status")
                or "JsonLogic rule matched"
            ).strip()
            msg = (
                f"⚡ *CEBA Recipe Triggered — {recipe.get('name', 'Automation')}*\n"
                f"• *Event*: {summary}\n"
                f"• *Block / Hive*: {flat_data.get('block') or flat_data.get('farm_block') or recipe.get('farm_block') or 'Apiary'} / {flat_data.get('hive_name') or 'All Hives'}\n"
                f"• *IoT Sensors*: {'Connected' if flat_data.get('sensors_connected') else 'Not linked yet'}"
            )
            return True, "jsonlogic_matched", msg
        expected_ev = str(cond.get("event_type") or "").strip().lower()
        actual_ev = str(ev.get("event_type") or "").strip().lower()
        if expected_ev and actual_ev != expected_ev:
            return False, "event_mismatch", ""
        summary = str(ev.get("message") or ev.get("summary") or ev.get("event_type") or "External event triggered").strip()
        msg = (
            f"⚡ *CEBA Event Trigger — {recipe.get('name', 'Automation')}*\n"
            f"• *Event*: {summary}\n"
            f"• *Apiaries*: {len(ctx.get('apiaries') or [])} | *Hives*: {len(ctx.get('hives') or [])}\n"
            "• *IoT Sensors*: Not linked yet."
        )
        return True, "webhook_event_matched", msg

    if trigger in ("media_diagnostic", "vision_pathology", "acoustic_anomaly"):
        diag = _resolve_media_diagnostic(ctx)
        if not diag:
            return False, "missing_ground_truth", ""
        if _is_optical_gate_rejected(diag):
            return False, "optical_gate_rejected", ""

        modality = str(diag.get("modality") or diag.get("source") or diag.get("engine") or "").strip().lower()
        if trigger == "vision_pathology" and any(k in modality for k in ("audio", "acoustic", "edgesound")):
            return False, "modality_mismatch", ""
        if trigger == "acoustic_anomaly" and any(k in modality for k in ("vision", "image", "photo", "framesense")):
            return False, "modality_mismatch", ""

        label = str(
            diag.get("label")
            or diag.get("pathology")
            or diag.get("anomaly")
            or diag.get("predicted_class")
            or diag.get("finding")
            or ""
        ).strip().lower()
        severity = str(diag.get("severity") or diag.get("risk_level") or "").strip().lower()
        confidence = diag.get("confidence")

        if jl_rule is not None:
            flat_data = _build_jsonlogic_eval_data(ctx)
            if _is_optical_gate_rejected(flat_data):
                return False, "optical_gate_rejected", ""
            if _is_insufficient_resolution_pest_blocked(jl_rule, flat_data):
                return False, "insufficient_resolution", ""
            matched_jl, jl_err = _evaluate_recipe_jsonlogic(jl_rule, flat_data)
            if not matched_jl:
                return False, "jsonlogic_not_matched" if jl_err == "ok" else jl_err, ""
        else:
            if (
                str(diag.get("pest_screening_status") or "").strip().upper() == "INSUFFICIENT_RESOLUTION"
                and cond.get("pathologies")
            ):
                return False, "insufficient_resolution", ""
            if "min_confidence" in cond and confidence is not None:
                try:
                    if float(confidence) < float(cond["min_confidence"]):
                        return False, "confidence_below_threshold", ""
                except (TypeError, ValueError):
                    pass

            sev_allow = [str(s).strip().lower() for s in (cond.get("severity_in") or []) if str(s).strip()]
            if sev_allow and (not severity or severity not in sev_allow):
                return False, "threshold_not_met", ""

            allowed_terms = [
                str(x).strip().lower()
                for x in [*(cond.get("pathologies") or []), *(cond.get("acoustic_anomalies") or [])]
                if str(x).strip()
            ]
            if allowed_terms and label:
                if not any(term in label or label in term for term in allowed_terms):
                    return False, "threshold_not_met", ""
            elif not label and not severity:
                return False, "missing_ground_truth", ""

        hive_label = str(diag.get("hive_code") or diag.get("hive_name") or diag.get("hive_id") or "Primary Hive")
        engine_label = str(
            diag.get("engine")
            or ("FrameSense Vision" if trigger == "vision_pathology" else ("EdgeSound Acoustic" if trigger == "acoustic_anomaly" else "CEBA Multimodal"))
        )
        conf_str = f" ({round(float(confidence) * 100)}% confidence)" if confidence is not None else ""
        finding_display = label.replace("_", " ").title() if label else "Anomaly Detected"
        sev_display = severity.upper() if severity else "HIGH"

        if lang == "sw":
            msg = (
                f"🚨 *Tahadhari ya Uchunguzi wa CEBA — {recipe.get('name', 'Uchunguzi wa Mzinga')}*\n"
                f"• *Mzinga*: {hive_label}\n"
                f"• *Matokeo ({engine_label})*: {finding_display}{conf_str} | Ukali: {sev_display}\n"
                "• *Hatua*: Fanya ukaguzi wa haraka na uandike matokeo kupitia vitufe hapa chini.\n"
                "• *Sensor za IoT*: Hazijaunganishwa bado."
            )
        else:
            msg = (
                f"🚨 *CEBA Diagnostic Alert — {recipe.get('name', 'Hive Anomaly')}*\n"
                f"• *Hive*: {hive_label}\n"
                f"• *Finding ({engine_label})*: {finding_display}{conf_str} | Severity: {sev_display}\n"
                "• *Action*: Inspect brood/colony promptly and tap a quick reply to log inspection or review hive data.\n"
                "• *IoT Sensors*: Not linked yet."
            )
        return True, "jsonlogic_matched" if jl_rule is not None else f"{trigger}_matched", msg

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


def _is_critical_diagnostic_bypass(ctx: Dict[str, Any], trigger_type: str, recipe: Dict[str, Any]) -> bool:
    if trigger_type not in ("media_diagnostic", "vision_pathology", "acoustic_anomaly"):
        return False
    diag = _resolve_media_diagnostic(ctx) or {}
    sev = str(diag.get("severity") or diag.get("risk_level") or "").strip().lower()
    if sev in ("high", "critical"):
        return True
    return str(recipe.get("slug") or "").strip().lower() == "multimodal_hive_anomaly_alert"


_PROACTIVE_DISPATCHED_STATUSES = ("sent", "sent_via_template", "dry_run")


async def _has_proactive_dedupe(user_id: str, dedupe_key: str) -> bool:
    for row in _MEM_PROACTIVE_RUNS.get(user_id, []):
        if row.get("dedupe_key") == dedupe_key and row.get("status") in _PROACTIVE_DISPATCHED_STATUSES:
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
                    if isinstance(rows, list) and rows and rows[0].get("status") in _PROACTIVE_DISPATCHED_STATUSES:
                        return True
        except Exception as exc:
            logger.warning("Supabase check proactive dedupe failed: %s", exc)
    return False


async def _count_daily_proactive_dispatches(
    user_id: str,
    day_start_utc: datetime,
    day_end_utc: datetime,
) -> int:
    """Count sent/sent_via_template/dry_run proactive dispatches for `user_id` within `[day_start_utc, day_end_utc)`."""
    seen_keys: set[str] = set()

    def _collect(rows: List[Dict[str, Any]]) -> None:
        for row in rows:
            if not isinstance(row, dict):
                continue
            if row.get("status") not in _PROACTIVE_DISPATCHED_STATUSES:
                continue
            raw_ts = row.get("created_at")
            if not raw_ts:
                continue
            try:
                dt = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                dt_utc = dt.astimezone(timezone.utc)
            except ValueError:
                continue
            if day_start_utc <= dt_utc < day_end_utc:
                ident = str(row.get("dedupe_key") or row.get("id") or f"ts:{raw_ts}")
                seen_keys.add(ident)

    _collect(_MEM_PROACTIVE_RUNS.get(user_id, []))

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            start_q = quote(day_start_utc.isoformat(), safe="")
            end_q = quote(day_end_utc.isoformat(), safe="")
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_proactive_runs"
                    f"?user_id=eq.{quote(user_id, safe='')}"
                    f"&created_at=gte.{start_q}&created_at=lt.{end_q}"
                    f"&select=id,dedupe_key,status,created_at&limit=50",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list):
                        _collect(data)
        except Exception as exc:
            logger.warning("Supabase daily proactive count failed: %s", exc)

    return len(seen_keys)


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
    created_at_iso: Optional[str] = None,
) -> Dict[str, Any]:
    now_iso = created_at_iso or datetime.now(timezone.utc).isoformat()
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
        if prev_dt.tzinfo is None:
            prev_dt = prev_dt.replace(tzinfo=timezone.utc)
        now_aware = now_utc if now_utc.tzinfo is not None else now_utc.replace(tzinfo=timezone.utc)
        return (now_aware.astimezone(timezone.utc) - prev_dt.astimezone(timezone.utc)) < timedelta(minutes=cooldown_min)
    except ValueError:
        return False


def _map_trigger_to_run_kind(trigger_type: str, recipe: Optional[Dict[str, Any]] = None) -> str:
    slug = str((recipe or {}).get("slug") or "").strip().lower()
    if slug == "harvest_readiness_watch":
        return "harvest_readiness"
    return {
        "schedule": "daily_briefing",
        "weather_threshold": "weather_alert",
        "forage_dearth": "forage_alert",
        "task_due": "task_reminder",
        "hourly_datapoint": "recipe",
        "webhook_event": "webhook_event",
        "media_diagnostic": "media_diagnostic",
        "vision_pathology": "media_diagnostic",
        "acoustic_anomaly": "media_diagnostic",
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
        "media_diagnostic": "hive_alert",
        "vision_pathology": "hive_alert",
        "acoustic_anomaly": "hive_alert",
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
                "last_inbound_at": wa_settings.get("last_inbound_at"),
                "timezone_offset_minutes": wa_settings.get("timezone_offset_minutes"),
            }
        ]
    return []


async def _execute_recipe_action(
    *,
    user_id: str,
    recipe: Dict[str, Any],
    ctx: Dict[str, Any],
    channel: str,
    base_msg: str,
    is_critical_alert: bool,
    lang: str,
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Execute side-effecting recipe `action_type` values (`create_task`, `add_note`,
    `run_ceba_prompt`, `escalate_agronomist`) and return `(final_msg_text, action_result)`.
    """
    action_type = str(recipe.get("action_type") or "send_alert").strip().lower()
    act_pay = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), dict) else {}

    if action_type in ("send_briefing", "send_alert", "send_template"):
        return base_msg, None

    if action_type == "run_ceba_prompt":
        prompt_text = str(
            act_pay.get("prompt")
            or recipe.get("natural_language_rule")
            or recipe.get("description")
            or recipe.get("name")
            or "Provide a concise grounded apiary update."
        ).strip()
        ceba_provider = "grounded_fallback"
        final_reply = ""
        try:
            try:
                import api._whatsapp_ceba as wa_mod
            except ImportError:
                import _whatsapp_ceba as wa_mod  # type: ignore

            ai_reply, ai_provider = await wa_mod.generate_beegpt_completion(
                {
                    "messages": [{"role": "user", "content": prompt_text}],
                    "promptVariant": "whatsapp_concise",
                    "language": lang if lang in ("en", "sw") else "",
                    "telemetryContext": ctx,
                }
            )
            if str(ai_reply or "").strip():
                final_reply = str(ai_reply).strip()
                ceba_provider = str(ai_provider or "ceba_ai")
        except Exception as exc:
            logger.warning("Proactive run_ceba_prompt fell back to grounded summary: %s", exc)

        if not final_reply:
            final_reply = base_msg or _build_briefing_text(ctx, lang=lang, category="daily_briefing")
        if "iot sensor" not in final_reply.lower() and "live sensor" not in final_reply.lower() and "vihisi" not in final_reply.lower():
            final_reply = f"{final_reply}\n• _IoT Sensors: Not linked yet._"

        return final_reply, {
            "ok": True,
            "action_type": "run_ceba_prompt",
            "status": "executed",
            "prompt": prompt_text[:240],
            "ceba_provider": ceba_provider,
            "sensors_connected": False,
        }

    try:
        from api._ceba_agent_tools import execute_agent_tool
    except ImportError:
        from _ceba_agent_tools import execute_agent_tool  # type: ignore

    if action_type == "create_task":
        task_args: Dict[str, Any] = {
            "title": str(
                act_pay.get("title")
                or act_pay.get("task_title")
                or f"Follow-up: {recipe.get('name', 'Apiary Task')}"
            ).strip()[:200],
            "description": str(act_pay.get("description") or base_msg)[:800],
            "due_date": act_pay.get("due_date"),
            "priority": str(act_pay.get("priority") or ("high" if is_critical_alert else "medium")),
            "category": str(act_pay.get("task_category") or act_pay.get("category") or "apiary"),
            "hive_id": act_pay.get("hive_id"),
            "hive_code": act_pay.get("hive_code"),
            "apiary_id": act_pay.get("apiary_id"),
            "apiary": act_pay.get("apiary"),
        }
        tool_res = await execute_agent_tool(
            user_id,
            "create_task",
            task_args,
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        confirm = str(tool_res.get("reply") or "").strip()
        final_msg = f"{base_msg}\n\n{confirm}" if (base_msg and confirm) else (confirm or base_msg)
        return final_msg, tool_res

    if action_type == "add_note":
        note_args: Dict[str, Any] = {
            "title": str(act_pay.get("title") or recipe.get("name") or "CEBA Proactive Note").strip()[:160],
            "content": str(act_pay.get("content") or act_pay.get("note") or base_msg)[:1800],
            "category": str(act_pay.get("note_category") or act_pay.get("category") or "proactive"),
            "priority": str(act_pay.get("priority") or ("high" if is_critical_alert else "medium")),
            "hive_id": act_pay.get("hive_id"),
            "hive_code": act_pay.get("hive_code"),
            "apiary_id": act_pay.get("apiary_id"),
            "apiary": act_pay.get("apiary"),
        }
        tool_res = await execute_agent_tool(
            user_id,
            "add_note",
            note_args,
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        confirm = str(tool_res.get("reply") or "").strip()
        final_msg = f"{base_msg}\n\n{confirm}" if (base_msg and confirm) else (confirm or base_msg)
        return final_msg, tool_res

    if action_type == "escalate_agronomist":
        diag = _resolve_media_diagnostic(ctx) or {}
        esc_args: Dict[str, Any] = {
            "reason": str(act_pay.get("reason") or base_msg)[:600],
            "severity": str(
                act_pay.get("severity")
                or diag.get("severity")
                or ("critical" if is_critical_alert else "high")
            ),
            "hive_id": act_pay.get("hive_id") or diag.get("hive_id"),
            "hive_code": act_pay.get("hive_code") or diag.get("hive_code"),
            "apiary_id": act_pay.get("apiary_id") or diag.get("apiary_id"),
            "apiary": act_pay.get("apiary"),
            "diagnostic": diag,
        }
        tool_res = await execute_agent_tool(
            user_id,
            "escalate_to_agronomist",
            esc_args,
            channel=channel,
            ctx=ctx,
            lang=lang,
        )
        if tool_res.get("ok"):
            confirm = str(tool_res.get("reply") or "").strip()
        else:
            confirm = (
                "🆘 Agronomist escalation queued for review."
                if not lang.startswith("sw")
                else "🆘 Rufaa kwa mtaalamu wa nyuki imesajiliwa."
            )
        final_msg = f"{base_msg}\n\n{confirm}" if (base_msg and confirm) else (confirm or base_msg)
        return final_msg, tool_res

    return base_msg, None


async def _send_whatsapp_utility_template(
    *,
    phone_e164: str,
    template_spec: Dict[str, Any],
    fallback_body: str,
    send_channel_message_fn: Any,
) -> Dict[str, Any]:
    """
    Dispatch a Meta Cloud WhatsApp Utility Template with Quick Reply buttons when Meta Cloud
    provider is active; otherwise preserve dry_run / fallback sender compatibility while
    recording `delivery_mode="utility_template"` and full template metadata cleanly.
    """
    template_name = str(template_spec["template_name"])
    template_params = list(template_spec.get("template_params") or [])
    quick_reply_buttons = list(template_spec.get("quick_reply_buttons") or DEFAULT_QUICK_REPLY_BUTTONS)
    language_code = str(template_spec.get("language_code") or "en")

    # 1. Check if WhatsApp provider is live Meta Cloud API
    try:
        import api._whatsapp_ceba as wa_mod
    except ImportError:
        import _whatsapp_ceba as wa_mod  # type: ignore

    p_info = wa_mod.detect_whatsapp_provider()
    provider = str(p_info.get("provider") or "dry_run")

    # 2. If live Meta Cloud is active, delegate to shared template sender if available or post Meta Graph API template
    if provider == "meta_cloud":
        ext_sender = None
        for mod_name in ("api._whatsapp_media_pipeline", "_whatsapp_media_pipeline"):
            try:
                mod = __import__(mod_name, fromlist=["send_whatsapp_template"])
                if hasattr(mod, "send_whatsapp_template"):
                    ext_sender = mod.send_whatsapp_template
                    break
            except ImportError:
                continue
        if ext_sender is None and hasattr(wa_mod, "send_whatsapp_template"):
            ext_sender = wa_mod.send_whatsapp_template

        if ext_sender is not None:
            try:
                formatted_buttons: List[Dict[str, str]] = [
                    b
                    if isinstance(b, dict)
                    else {
                        "id": f"btn_{idx}",
                        "title": str(b)[:20],
                    }
                    for idx, b in enumerate(quick_reply_buttons[:3])
                ]
                res = await ext_sender(
                    phone_e164,
                    template_name=template_name,
                    language_code=language_code,
                    body_params=template_params,
                    quick_reply_buttons=formatted_buttons,
                )
                return {
                    **dict(res or {}),
                    "channel": "whatsapp",
                    "address": phone_e164,
                    "delivery_mode": "utility_template",
                    "template_name": template_name,
                    "template_params": template_params,
                    "quick_reply_buttons": quick_reply_buttons,
                }
            except Exception as exc:
                logger.warning("Delegated send_whatsapp_template failed, falling back to direct Graph API: %s", exc)

        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = str(p_info.get("phone_number_id") or "")
        api_ver = str(p_info.get("api_version") or "v27.0")
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        components: List[Dict[str, Any]] = []
        if template_params:
            components.append(
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": p} for p in template_params],
                }
            )
        for idx, btn_label in enumerate(quick_reply_buttons[:3]):
            payload_slug = re.sub(r"[^a-z0-9]+", "_", btn_label.lower()).strip("_") or f"action_{idx}"
            components.append(
                {
                    "type": "button",
                    "sub_type": "quick_reply",
                    "index": str(idx),
                    "parameters": [{"type": "payload", "payload": payload_slug}],
                }
            )
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": phone_e164.lstrip("+"),
            "type": "template",
            "template": {
                "name": template_name,
                "language": {"code": language_code},
                "components": components,
            },
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                    json=payload,
                )
            if resp.status_code >= 400:
                logger.warning("Meta Utility Template HTTP %s: %s", resp.status_code, resp.text[:240])
                return {
                    "ok": False,
                    "sent": False,
                    "channel": "whatsapp",
                    "address": phone_e164,
                    "provider": "meta_cloud",
                    "status": "failed",
                    "delivery_mode": "utility_template",
                    "template_name": template_name,
                    "template_params": template_params,
                    "quick_reply_buttons": quick_reply_buttons,
                    "error": f"Meta Template HTTP {resp.status_code}",
                }
            data = resp.json() if resp.content else {}
            msgs = data.get("messages") if isinstance(data, dict) else None
            msg_id = str(msgs[0]["id"]) if (isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id")) else None
            return {
                "ok": True,
                "sent": True,
                "dry_run": False,
                "channel": "whatsapp",
                "address": phone_e164,
                "provider": "meta_cloud",
                "status": "sent",
                "delivery_mode": "utility_template",
                "template_name": template_name,
                "template_params": template_params,
                "quick_reply_buttons": quick_reply_buttons,
                "provider_message_id": msg_id,
            }
        except Exception as exc:
            logger.warning("Meta Utility Template send failed: %s", exc)
            return {
                "ok": False,
                "sent": False,
                "channel": "whatsapp",
                "address": phone_e164,
                "provider": "meta_cloud",
                "status": "failed",
                "delivery_mode": "utility_template",
                "template_name": template_name,
                "template_params": template_params,
                "quick_reply_buttons": quick_reply_buttons,
                "error": "Upstream WhatsApp template delivery failed",
            }

    # 3. Non-Meta / dry_run mode: delegate cleanly to send_channel_message and attach template metadata
    delivery = await send_channel_message_fn("whatsapp", phone_e164, fallback_body)
    return {
        **dict(delivery or {}),
        "delivery_mode": "utility_template",
        "template_name": template_name,
        "template_params": template_params,
        "quick_reply_buttons": quick_reply_buttons,
    }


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
    enforcing user timezone, quiet hours, cooldowns, deduplication, daily proactive cap,
    WhatsApp 24-hour window gate (with automatic Meta Utility Template + Quick Reply fallback),
    real agentic action execution, and strict `sensors_connected: False`.
    """
    uid = str(user_id or "").strip()
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    else:
        now = now.astimezone(timezone.utc)

    try:
        from api._messaging_channels import insert_channel_message, send_channel_message
        from api._whatsapp_ceba import _get_user_settings, _load_user_whatsapp_context
    except ImportError:
        from _messaging_channels import insert_channel_message, send_channel_message  # type: ignore
        from _whatsapp_ceba import _get_user_settings, _load_user_whatsapp_context  # type: ignore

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
    critical_weather_bypass = _is_critical_weather_bypass(ctx)

    wa_settings_cache: Optional[Dict[str, Any]] = None

    async def _get_wa_settings_cached() -> Dict[str, Any]:
        nonlocal wa_settings_cache
        if wa_settings_cache is None:
            wa_settings_cache = await _get_user_settings(uid)
        return wa_settings_cache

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
        action_type = str(recipe.get("action_type") or "send_alert").strip().lower()
        run_kind = _map_trigger_to_run_kind(trigger_type, recipe)

        pref_ch = str(channel_override or recipe.get("channel_preference") or "auto").lower()
        target_binding = (
            bindings_by_ch.get(pref_ch)
            if pref_ch != "auto" and pref_ch in bindings_by_ch
            else default_binding
        )
        ch = str(target_binding["channel"])
        address = str(target_binding["address"])

        # Resolve user local time (defaults to UTC if timezone is unset)
        local_now = resolve_user_local_time(
            now,
            tz_name=target_binding.get("timezone"),
            tz_offset_minutes=target_binding.get("timezone_offset_minutes"),
        )
        local_today_str = local_now.strftime("%Y-%m-%d")

        # Apply user's preferred language unless recipe explicitly specifies one
        recipe_eval = dict(recipe)
        act_pay = dict(recipe.get("action_payload") or {})
        if not act_pay.get("language"):
            act_pay["language"] = target_binding.get("preferred_language", "en")
        recipe_eval["action_payload"] = act_pay
        resolved_lang = "sw" if str(act_pay.get("language") or "en").lower().startswith("sw") else "en"

        local_hour = resolve_local_hour(target_binding.get("timezone"), now)
        matched, reason, msg_text = evaluate_recipe_against_context(
            recipe_eval,
            ctx,
            local_now,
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
            base_dedupe = f"schedule:{rid}:{local_today_str}"
        else:
            window_bucket = f"{local_today_str}T{local_now.hour:02d}"
            base_dedupe = f"{run_kind}:{rid}:{window_bucket}"

        is_critical_alert = (
            (trigger_type == "weather_threshold" and critical_weather_bypass)
            or _is_critical_diagnostic_bypass(ctx, trigger_type, recipe_eval)
        )

        # Quiet hours check in user's local timezone
        if not force and not is_critical_alert and _in_quiet_hours(target_binding, local_now.hour):
            suppressed += 1
            await _record_proactive_run(
                user_id=uid,
                automation_id=None if recipe.get("_synthetic_default") else rid,
                run_kind=run_kind,
                dedupe_key=f"{base_dedupe}:qh:{uuid.uuid4().hex[:6]}",
                channel=ch,
                status="suppressed_quiet_hours",
                summary="Suppressed due to quiet hours",
                metadata={"local_hour": local_now.hour, "timezone": target_binding.get("timezone") or "UTC"},
                created_at_iso=now.isoformat(),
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

        # Cooldown & dedupe check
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

        # Per-user daily proactive cap (critical alerts bypass cap to protect colonies; keeps Meta WABA Green)
        local_day_start_utc = local_now.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
        local_day_end_utc = local_day_start_utc + timedelta(days=1)
        daily_count = await _count_daily_proactive_dispatches(uid, local_day_start_utc, local_day_end_utc)
        if not is_critical_alert and daily_count >= MAX_DAILY_PROACTIVE_PER_USER:
            suppressed += 1
            await _record_proactive_run(
                user_id=uid,
                automation_id=None if recipe.get("_synthetic_default") else rid,
                run_kind=run_kind,
                dedupe_key=f"{base_dedupe}:cap:{uuid.uuid4().hex[:6]}",
                channel=ch,
                status="suppressed_daily_cap",
                summary=f"Suppressed due to daily proactive cap ({MAX_DAILY_PROACTIVE_PER_USER}/day)",
                metadata={
                    "daily_cap": MAX_DAILY_PROACTIVE_PER_USER,
                    "daily_count": daily_count,
                    "timezone": target_binding.get("timezone") or "UTC",
                },
                created_at_iso=now.isoformat(),
            )
            results.append(
                {
                    "recipe_id": rid,
                    "name": recipe.get("name"),
                    "matched": True,
                    "status": "suppressed_daily_cap",
                    "channel": ch,
                    "daily_cap": MAX_DAILY_PROACTIVE_PER_USER,
                    "daily_count": daily_count,
                }
            )
            continue

        final_dedupe = (
            f"{base_dedupe}:force:{uuid.uuid4().hex[:8]}"
            if (force and await _has_proactive_dedupe(uid, base_dedupe))
            else base_dedupe
        )

        # Resolve WhatsApp 24-hour window gate & Utility Template specification
        delivery_mode = "free_form"
        within_24h: Optional[bool] = None
        template_spec: Optional[Dict[str, Any]] = None
        if ch == "whatsapp":
            last_inbound_at = target_binding.get("last_inbound_at")
            if not last_inbound_at:
                wa_cfg = await _get_wa_settings_cached()
                last_inbound_at = wa_cfg.get("last_inbound_at")
            within_24h = is_within_whatsapp_24h_window(last_inbound_at, now_utc=now)
            if not within_24h or action_type == "send_template":
                delivery_mode = "utility_template"
                template_spec = resolve_whatsapp_utility_template(
                    run_kind=run_kind,
                    trigger_type=trigger_type,
                    recipe=recipe_eval,
                    ctx=ctx,
                    msg_text=msg_text,
                    lang=resolved_lang,
                )

        if dry_run_preview:
            preview_item: Dict[str, Any] = {
                "recipe_id": rid,
                "name": recipe.get("name"),
                "matched": True,
                "status": "preview",
                "channel": ch,
                "delivery_mode": delivery_mode,
                "message": msg_text,
                "dedupe_key": final_dedupe,
            }
            if template_spec is not None:
                preview_item["within_24h_window"] = within_24h
                preview_item["template_name"] = template_spec["template_name"]
                preview_item["template_params"] = template_spec["template_params"]
                preview_item["quick_reply_buttons"] = template_spec["quick_reply_buttons"]
            results.append(preview_item)
            continue

        # Execute recipe action (create_task, add_note, run_ceba_prompt, escalate_agronomist)
        msg_text, action_result = await _execute_recipe_action(
            user_id=uid,
            recipe=recipe_eval,
            ctx=ctx,
            channel=ch,
            base_msg=msg_text,
            is_critical_alert=is_critical_alert,
            lang=resolved_lang,
        )

        # Refresh template params with final post-action text when using utility template
        if ch == "whatsapp" and delivery_mode == "utility_template":
            template_spec = resolve_whatsapp_utility_template(
                run_kind=run_kind,
                trigger_type=trigger_type,
                recipe=recipe_eval,
                ctx=ctx,
                msg_text=msg_text,
                lang=resolved_lang,
            )
            delivery = await _send_whatsapp_utility_template(
                phone_e164=address,
                template_spec=template_spec,
                fallback_body=msg_text,
                send_channel_message_fn=send_channel_message,
            )
        else:
            delivery = await send_channel_message(ch, address, msg_text)

        deliv_status = str(delivery.get("status") or ("dry_run" if delivery.get("dry_run") else "failed"))
        if deliv_status in ("sent", "delivered"):
            run_status = "sent_via_template" if delivery_mode == "utility_template" else "sent"
        elif deliv_status == "dry_run":
            run_status = "dry_run"
        else:
            run_status = "failed"

        run_meta: Dict[str, Any] = {
            "trigger_source": trigger_source,
            "provider": delivery.get("provider"),
            "delivery_mode": delivery_mode,
            "action_type": action_type,
            "timezone": target_binding.get("timezone") or "UTC",
        }
        if within_24h is not None:
            run_meta["within_24h_window"] = within_24h
        if template_spec is not None:
            run_meta["template_name"] = template_spec["template_name"]
            run_meta["template_params"] = template_spec["template_params"]
            run_meta["quick_reply_buttons"] = template_spec["quick_reply_buttons"]
        if action_result is not None:
            run_meta["action_result"] = {
                "ok": action_result.get("ok"),
                "status": action_result.get("status"),
                "tool_name": action_result.get("tool_name") or action_result.get("action_type"),
            }

        await _record_proactive_run(
            user_id=uid,
            automation_id=None if recipe.get("_synthetic_default") else rid,
            run_kind=run_kind,
            dedupe_key=final_dedupe,
            channel=ch,
            status=run_status,
            summary=msg_text[:300],
            metadata=run_meta,
            created_at_iso=now.isoformat(),
        )

        if run_status in _PROACTIVE_DISPATCHED_STATUSES:
            dispatched += 1
            msg_cat = _map_trigger_to_msg_category(trigger_type, recipe_eval)
            msg_meta: Dict[str, Any] = {
                "proactive": True,
                "recipe_id": rid,
                "trigger_source": trigger_source,
                "delivery_mode": delivery_mode,
                "action_type": action_type,
            }
            if within_24h is not None:
                msg_meta["within_24h_window"] = within_24h
            if template_spec is not None:
                msg_meta["template_name"] = template_spec["template_name"]
                msg_meta["template_params"] = template_spec["template_params"]
                msg_meta["quick_reply_buttons"] = template_spec["quick_reply_buttons"]
            if action_result is not None:
                msg_meta["action_status"] = action_result.get("status")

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
                metadata=msg_meta,
            )
            if not recipe.get("_synthetic_default"):
                await _mark_recipe_triggered(uid, rid, now.isoformat())
        else:
            suppressed += 1

        res_item: Dict[str, Any] = {
            "recipe_id": rid,
            "name": recipe.get("name"),
            "matched": True,
            "status": run_status,
            "channel": ch,
            "delivery_mode": delivery_mode,
            "delivery": delivery,
            "message": msg_text,
            "dedupe_key": final_dedupe,
        }
        if within_24h is not None:
            res_item["within_24h_window"] = within_24h
        if template_spec is not None:
            res_item["template_name"] = template_spec["template_name"]
            res_item["template_params"] = template_spec["template_params"]
            res_item["quick_reply_buttons"] = template_spec["quick_reply_buttons"]
        if action_result is not None:
            res_item["action_result"] = action_result
        results.append(res_item)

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

    # Also sweep due Field Scheduler jobs and Watchdog episodic follow-ups
    scheduler_summary: Dict[str, Any] = {}
    followup_summary: Dict[str, Any] = {}
    try:
        try:
            from api._ceba_field_scheduler import dispatch_due_scheduled_jobs
        except ImportError:
            from _ceba_field_scheduler import dispatch_due_scheduled_jobs  # type: ignore
        scheduler_summary = await dispatch_due_scheduled_jobs(now_utc=now, force=False)
    except Exception as exc:
        logger.warning("Proactive batch scheduler sweep failed: %s", exc)
    try:
        try:
            from api._ceba_watchdog import check_due_episode_followups
        except ImportError:
            from _ceba_watchdog import check_due_episode_followups  # type: ignore
        followup_summary = await check_due_episode_followups(now_utc=now)
    except Exception as exc:
        logger.warning("Proactive batch episode followup sweep failed: %s", exc)

    return {
        "ok": True,
        "status": "completed",
        "utc_hour": now.hour,
        "users_evaluated": len(user_ids),
        "dispatched": total_dispatched,
        "suppressed": total_suppressed,
        "users": user_reports,
        "scheduled_jobs": scheduler_summary,
        "episode_followups": followup_summary,
        "sensors_connected": False,
    }
