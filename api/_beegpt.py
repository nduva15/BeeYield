"""
Vercel-native Public CEBA AI / BeeGPT Streaming Engine.

Self-contained inside `api/` (zero imports from `/backend`, which `.vercelignore`
excludes from Vercel deployments). Underscore-prefixed so Vercel does not mount
this file as a standalone serverless function.

Provides:
  1. Prompt-injection sanitization and output scrubbing (JWTs, schema names, tags).
  2. Strict user/tenant isolation (never defaults to Timothy Nduva for guests or other users).
  3. Compact telemetry serialization (caps large hive/harvest arrays so LLM calls stay fast).
  4. Biosecurity & agronomic guardrails in the system prompt.
  5. Live LLM execution: Anthropic Claude -> Google Gemini -> OpenAI -> strictly scoped fallback.
  6. OpenAI-compatible SSE streaming with `X-Ceba-Provider` response header.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

try:
    from api._ceba_knowledge import (
        build_knowledge_fallback_response,
        build_rag_context_block,
        is_personal_account_query,
    )
except ImportError:
    from _ceba_knowledge import (  # type: ignore
        build_knowledge_fallback_response,
        build_rag_context_block,
        is_personal_account_query,
    )

try:
    from api._security_guards import (  # type: ignore
        check_rate_limit,
        log_security_audit_event,
        require_verified_user,
        strict_cors_headers,
        user_has_beeyield_access,
    )
except ImportError:
    from _security_guards import (  # type: ignore
        check_rate_limit,
        log_security_audit_event,
        require_verified_user,
        strict_cors_headers,
        user_has_beeyield_access,
    )

try:
    from api._admin_beeyield import _is_admin_user_payload  # type: ignore
except ImportError:
    try:
        from _admin_beeyield import _is_admin_user_payload  # type: ignore
    except ImportError:
        def _is_admin_user_payload(_user_data: Dict[str, Any]) -> bool:  # type: ignore
            return False

logger = logging.getLogger("beeyield.vercel_beegpt")

BEEGPT_CORS_HEADERS: Dict[str, str] = {
    **strict_cors_headers(None),
    "Access-Control-Expose-Headers": "X-Ceba-Provider, X-Ceba-Model",
}


def _beegpt_cors(request: Optional[Request] = None) -> Dict[str, str]:
    return {
        **strict_cors_headers(request),
        "Access-Control-Expose-Headers": "X-Ceba-Provider, X-Ceba-Model",
    }

MAX_HISTORY_MESSAGES = 8
MAX_HIVES_IN_PROMPT = 15
MAX_HARVESTS_IN_PROMPT = 10
MAX_DEVICES_IN_PROMPT = 15
DEFAULT_MAX_OUTPUT_TOKENS = 2048
MAX_IMAGE_BASE64_BYTES = int(5.5 * 1024 * 1024)
MAX_AUDIO_BASE64_BYTES = int(8.0 * 1024 * 1024)

_FOUNDER_USER_IDS = frozenset(
    {
        "usr_983214",
        "00000000-0000-0000-0000-000000000001",
    }
)
_FOUNDER_VERIFIED_EMAILS = frozenset(
    {
        "timothy@beeyield.com",
        "timothynduva349@gmail.com",
    }
)

# Connection pooling & fast-path caches (reused across warm serverless invocations)
_HTTP_CLIENT: Optional[httpx.AsyncClient] = None
_DEAD_MODELS: Dict[str, float] = {}
_DEAD_MODEL_TTL_S = 600.0
_GENERAL_RESPONSE_CACHE: Dict[str, Tuple[float, str, str]] = {}
_GENERAL_CACHE_TTL_S = 600.0
_GENERAL_CACHE_MAX_ENTRIES = 64


def _get_http_client() -> httpx.AsyncClient:
    global _HTTP_CLIENT
    if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
        _HTTP_CLIENT = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=5.0, read=25.0, write=10.0, pool=5.0),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        )
    return _HTTP_CLIENT


def _is_model_marked_dead(model: str) -> bool:
    ts = _DEAD_MODELS.get(model)
    if ts is None:
        return False
    if (time.monotonic() - ts) > _DEAD_MODEL_TTL_S:
        _DEAD_MODELS.pop(model, None)
        return False
    return True


def _mark_model_dead(model: str) -> None:
    _DEAD_MODELS[model] = time.monotonic()


def _general_cache_key(user_text: str, language: str, prompt_variant: str) -> str:
    norm = re.sub(r"\s+", " ", (user_text or "").strip().lower())
    return f"guest|{language.strip().lower()}|{prompt_variant.strip().lower()}|{norm}"


def _has_private_or_live_context(compact_ctx: Dict[str, Any]) -> bool:
    """
    Returns True if compact_ctx holds any authenticated account or live multimodal/telemetry
    data that must NEVER be placed into the shared guest response cache (PRD-14 P0-01).
    """
    if not compact_ctx:
        return False
    user = compact_ctx.get("user") or {}
    if not bool(user.get("isGuest", True)):
        return True
    for key in (
        "apiaries",
        "hives_sample",
        "harvests_recent",
        "weatherByApiary",
        "syncedDevices",
        "forageZones",
        "sensorDeltas",
        "anomalies",
        "bloomPhenology",
        "pollinationScenario",
        "beeVisionReport",
        "beeSoundReport",
        "dailyTrainedProfile",
        "healthGate",
        "userDailyReports",
        "userHourlyDataPoints",
        "recentSoundAnalyses",
        "recentVisionAnalyses",
        "recentInspections",
        "memories",
        "recentNotes",
        "pendingTasks",
        "adminPulse",
    ):
        val = compact_ctx.get(key)
        if val:
            return True
    return False


def _get_cached_general_response(cache_key: str) -> Optional[Tuple[str, str]]:
    hit = _GENERAL_RESPONSE_CACHE.get(cache_key)
    if not hit:
        return None
    ts, text, provider = hit
    if (time.monotonic() - ts) > _GENERAL_CACHE_TTL_S:
        _GENERAL_RESPONSE_CACHE.pop(cache_key, None)
        return None
    return text, provider


def _set_cached_general_response(cache_key: str, text: str, provider: str) -> None:
    if not text or provider == "fallback":
        return
    if len(_GENERAL_RESPONSE_CACHE) >= _GENERAL_CACHE_MAX_ENTRIES:
        oldest_key = min(_GENERAL_RESPONSE_CACHE, key=lambda k: _GENERAL_RESPONSE_CACHE[k][0])
        _GENERAL_RESPONSE_CACHE.pop(oldest_key, None)
    _GENERAL_RESPONSE_CACHE[cache_key] = (time.monotonic(), text, provider)


_INTERNAL_SCRUB_PATTERNS = (
    r"public\.iot_telemetry",
    r"public\.ceba_audit_logs",
    r"public\.inland_weather",
    r"public\.harvest_batches",
    r"public\.get_auth_tenant_id",
    r"request\.jwt\.claim",
    r"SUPABASE_SERVICE_ROLE_KEY",
    r"ANTHROPIC_API_KEY",
    r"GEMINI_API_KEY",
    r"GOOGLE_API_KEY",
    r"OPENAI_API_KEY",
    r"ROBOFLOW_API_KEY",
)

_TECH_STACK_TAG_RE = re.compile(
    r"(?i)\b(?:(?:cache:)?(?:gemini|anthropic|openai):[a-z0-9._:+/-]+|beeyield:account_(?:linked|snapshot)|(?:gemini|claude|gpt)-(?:[0-9]|flash|pro|sonnet|haiku|opus)[a-z0-9._-]*)\b"
)


def _strip_tech_stack_tags(text: str) -> str:
    cleaned = _TECH_STACK_TAG_RE.sub("", text)
    if cleaned != text:
        cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return cleaned


def _sanitize_stream_chunk(chunk: str) -> str:
    if not chunk:
        return ""
    # Scrub sensitive tokens/table names without stripping leading/trailing whitespace
    if "eyJ" in chunk:
        chunk = re.sub(
            r"\beyJ[a-zA-Z0-9_\-]{10,}\.eyJ[a-zA-Z0-9_\-]{10,}\.[a-zA-Z0-9_\-]{10,}\b",
            "[REDACTED_SECURITY_TOKEN]",
            chunk,
        )
    if (
        "public." in chunk
        or "request.jwt" in chunk
        or "SUPABASE_" in chunk
        or "ANTHROPIC_" in chunk
        or "GEMINI_" in chunk
        or "GOOGLE_" in chunk
        or "OPENAI_" in chunk
        or "ROBOFLOW_" in chunk
        or "<" in chunk
    ):
        for term in _INTERNAL_SCRUB_PATTERNS:
            chunk = re.sub(term, "[SECURE_TENANT_STORE]", chunk, flags=re.IGNORECASE)
        chunk = re.sub(
            r"</?(?:system_instructions|tenant_data|user_query)>",
            "",
            chunk,
            flags=re.IGNORECASE,
        )
    if ":" in chunk or "-" in chunk:
        chunk = _strip_tech_stack_tags(chunk)
    return chunk


class _SlidingStreamSanitizer:
    """
    PRD-14 P0-05: Stateful sliding-window SSE stream scrubber.
    Holds a trailing `holdback`-char buffer so JWTs, internal schema names,
    or XML wrapper tags split across adjacent token chunks cannot escape redaction.
    """

    def __init__(self, holdback: int = 64) -> None:
        self._holdback = max(16, holdback)
        self._buf = ""

    def push(self, chunk: str) -> str:
        if not chunk:
            return ""
        self._buf = _sanitize_stream_chunk(self._buf + chunk)
        if len(self._buf) <= self._holdback:
            return ""
        # If a contiguous JWT token is still growing at the end of the buffer, hold from its FIRST `eyJ`
        jwt_match = re.search(r"eyJ[a-zA-Z0-9_\-\.]*$", self._buf)
        if jwt_match and (len(self._buf) - jwt_match.start()) < 1024:
            safe_prefix = self._buf[: jwt_match.start()]
            self._buf = self._buf[jwt_match.start() :]
            return safe_prefix
        cut = len(self._buf) - self._holdback
        out = self._buf[:cut]
        self._buf = self._buf[cut:]
        return out

    def finalize(self) -> str:
        if not self._buf:
            return ""
        out = _sanitize_stream_chunk(self._buf)
        self._buf = ""
        return out

_INJECTION_PATTERNS = [
    r"(?i)\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b",
    r"(?i)\bdisregard\s+(?:all\s+)?(?:previous|prior|system)\s+(?:instructions?|prompts?)\b",
    r"(?i)\breveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|api\s+keys?)\b",
    r"(?i)<\s*/?\s*(?:system_instructions|tenant_data|user_query)\s*>",
]


def sanitize_user_prompt(text: str) -> str:
    cleaned = (text or "").strip()
    for pat in _INJECTION_PATTERNS:
        cleaned = re.sub(pat, "[filtered]", cleaned)
    return cleaned[:4000]


_SYNTHETIC_MITICIDE_RE = re.compile(
    r"\b(?:amitraz|apivar|fluvalinate|apistan|coumaphos|checkmite|bayvarol)\b",
    re.IGNORECASE,
)
_NEGATION_WINDOW_RE = re.compile(
    r"\b(?:never|avoid|do\s+not|don't|prohibited|ban|forbid|not\s+recommended|refrain|skip|defer|without)\b",
    re.IGNORECASE,
)
_OPEN_HIVE_RE = re.compile(
    r"\b(?:open\s+(?:the\s+)?(?:hive|brood\s+box)|pull\s+(?:brood\s+)?frames?|inspect\s+brood\s+frames?)\b",
    re.IGNORECASE,
)
_BROOD_TEMP_CLAIM_RE = re.compile(
    r"brood\s+temp(?:erature)?\s*(?:is|at|of|:|=|reached|reads?)\s*(-?\d+(?:\.\d+)?)\s*°?\s*c\b",
    re.IGNORECASE,
)


def audit_beegpt_output_faithfulness(
    response: str,
    compact_ctx: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, List[str], List[str]]:
    """
    PRD-14 P1-07: Lightweight post-generation numerical faithfulness and biosecurity
    hard-rule audit for serverless BeeGPT completions.
    Returns `(is_faithful, numerical_issues, biosecurity_violations)`.
    """
    if not response or not compact_ctx:
        return True, [], []

    num_issues: List[str] = []
    bio_issues: List[str] = []

    known_temps: List[float] = []
    for h in compact_ctx.get("hives_sample") or []:
        if isinstance(h, dict) and isinstance(h.get("latest_temp"), (int, float)):
            known_temps.append(float(h["latest_temp"]))
    for d in compact_ctx.get("syncedDevices") or []:
        if isinstance(d, dict) and isinstance(d.get("broodTempC"), (int, float)):
            known_temps.append(float(d["broodTempC"]))

    for match in _BROOD_TEMP_CLAIM_RE.finditer(response):
        try:
            claimed = float(match.group(1))
        except ValueError:
            continue
        window = response[max(0, match.start() - 40) : min(len(response), match.end() + 40)].lower()
        if any(k in window for k in ("optimal", "normal", "threshold", "range", "target", "limit")):
            continue
        if known_temps and not any(abs(claimed - t) <= 0.25 for t in known_temps):
            num_issues.append(f"Brood temp claim {claimed}C drifted from live telemetry {known_temps}")

    bloom = compact_ctx.get("bloomPhenology") or {}
    stage_label = str(bloom.get("stageLabel") or "").lower() if isinstance(bloom, dict) else ""
    honey_flow_active = any(k in stage_label for k in ("peak", "bloom", "flow", "active"))
    if honey_flow_active:
        for m in _SYNTHETIC_MITICIDE_RE.finditer(response):
            ctx_slice = response[max(0, m.start() - 60) : min(len(response), m.end() + 60)]
            if not _NEGATION_WINDOW_RE.search(ctx_slice):
                bio_issues.append(f"Synthetic miticide '{m.group(0)}' suggested during active bloom/flow.")

    weather_map = compact_ctx.get("weatherByApiary") or {}
    cold_ambient = any(
        isinstance(w, dict)
        and isinstance(w.get("outsideTemp"), (int, float))
        and float(w["outsideTemp"]) < 12.0
        for w in (weather_map.values() if isinstance(weather_map, dict) else [])
    )
    if cold_ambient:
        for m in _OPEN_HIVE_RE.finditer(response):
            ctx_slice = response[max(0, m.start() - 60) : min(len(response), m.end() + 40)]
            if not _NEGATION_WINDOW_RE.search(ctx_slice):
                bio_issues.append("Open-hive brood inspection advised below 12C ambient.")

    return (len(num_issues) == 0), num_issues, bio_issues


def validate_and_sanitize_output(
    response: str,
    compact_ctx: Optional[Dict[str, Any]] = None,
) -> str:
    if not response:
        return ""
    sanitized = response
    sanitized = re.sub(
        r"\beyJ[a-zA-Z0-9_\-]{10,}\.eyJ[a-zA-Z0-9_\-]{10,}\.[a-zA-Z0-9_\-]{10,}\b",
        "[REDACTED_SECURITY_TOKEN]",
        sanitized,
    )
    for term in _INTERNAL_SCRUB_PATTERNS:
        sanitized = re.sub(term, "[SECURE_TENANT_STORE]", sanitized, flags=re.IGNORECASE)
    sanitized = _strip_tech_stack_tags(sanitized)
    sanitized = re.sub(
        r"</?(?:system_instructions|tenant_data|user_query)>",
        "",
        sanitized,
        flags=re.IGNORECASE,
    )
    sanitized = sanitized.strip()
    if compact_ctx:
        is_faithful, num_issues, bio_issues = audit_beegpt_output_faithfulness(sanitized, compact_ctx)
        if not is_faithful:
            logger.warning("beegpt_numerical_faithfulness_violation: %s", num_issues)
        if bio_issues:
            logger.warning("beegpt_biosecurity_violation: %s", bio_issues)
            if "[BIOSECURITY SAFETY OVERRIDE]" not in sanitized:
                sanitized += (
                    "\n\n> **[BIOSECURITY SAFETY OVERRIDE]:** Never apply synthetic chemical miticides "
                    "during an active honey flow, and never open brood frames below 12°C."
                )
    return sanitized


def _is_usable_key(key: Optional[str]) -> bool:
    if not key:
        return False
    cleaned = key.strip()
    if not cleaned:
        return False
    upper = cleaned.upper()
    if "REPLACE" in upper or "YOUR_" in upper or cleaned.startswith("sk-ant-REPLACE"):
        return False
    return True


def _fmt_metric(value: Any, unit: str = "") -> str:
    if value is None or value == "":
        return "N/A"
    return f"{value}{unit}"


def compact_telemetry_context(telemetry_context: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not isinstance(telemetry_context, dict) or not telemetry_context:
        return {}

    user = telemetry_context.get("user") if isinstance(telemetry_context.get("user"), dict) else {}
    hives = telemetry_context.get("hives") if isinstance(telemetry_context.get("hives"), list) else []
    apiaries = telemetry_context.get("apiaries") if isinstance(telemetry_context.get("apiaries"), list) else []
    harvests = telemetry_context.get("harvests") if isinstance(telemetry_context.get("harvests"), list) else []
    synced_devices = (
        telemetry_context.get("syncedDevices")
        if isinstance(telemetry_context.get("syncedDevices"), list)
        else []
    )
    weather_by_apiary = (
        telemetry_context.get("weatherByApiary")
        if isinstance(telemetry_context.get("weatherByApiary"), dict)
        else {}
    )

    return {
        "user": {
            "name": user.get("name") or "Guest Beekeeper",
            "email": user.get("email"),
            "isTimothy": bool(user.get("isTimothy") is True),
            "isGuest": bool(user.get("isGuest", not bool(user.get("id") or user.get("email")))),
            "totalHives": user.get("totalHives", len(hives)),
            "activeHives": user.get("activeHives", 0),
            "totalYieldKg": user.get("totalYieldKg", 0),
            "totalBatches": user.get("totalBatches", len(harvests)),
        },
        "apiaries": [
            {
                "id": a.get("id"),
                "name": a.get("name"),
                "location_name": a.get("location_name"),
                "hive_count": a.get("hive_count"),
                "forage_type": a.get("forage_type"),
            }
            for a in apiaries[:10]
            if isinstance(a, dict)
        ],
        "hives_sample": [
            {
                "hive_code": h.get("hive_code") or h.get("id"),
                "apiary_name": h.get("apiary_name"),
                "hive_type": h.get("hive_type"),
                "status": h.get("status"),
                "frame_count": h.get("frame_count"),
                "brood_frames": h.get("brood_frames"),
                "has_sensors": bool(h.get("has_sensors")),
                "latest_temp": h.get("latest_temp"),
                "latest_humidity": h.get("latest_humidity"),
                "latest_weight": h.get("latest_weight"),
                "latest_pressure": h.get("latest_pressure"),
            }
            for h in hives[:MAX_HIVES_IN_PROMPT]
            if isinstance(h, dict)
        ],
        "hives_total": len(hives),
        "harvests_recent": [
            {
                "batch_code": hr.get("batch_code") or hr.get("id"),
                "harvest_date": hr.get("harvest_date"),
                "quantity_kg": hr.get("quantity_kg"),
                "moisture_content_percent": hr.get("moisture_content_percent"),
                "nectar_source": hr.get("nectar_source"),
                "honey_type": hr.get("honey_type"),
                "is_verified": hr.get("is_verified"),
            }
            for hr in harvests[:MAX_HARVESTS_IN_PROMPT]
            if isinstance(hr, dict)
        ],
        "harvests_total": len(harvests),
        "weatherByApiary": weather_by_apiary,
        "syncedDevices": [
            {
                "serial": d.get("serial"),
                "name": d.get("name"),
                "hiveCode": d.get("hiveCode"),
                "syncStatus": d.get("syncStatus"),
                "batteryPct": d.get("batteryPct"),
                "rssiDbm": d.get("rssiDbm"),
                "broodTempC": d.get("broodTempC"),
                "internalHumidityPct": d.get("internalHumidityPct"),
                "pressureHpa": d.get("pressureHpa"),
                "pressureAtm": d.get("pressureAtm"),
                "hiveWeightKg": d.get("hiveWeightKg"),
                "acousticHz": d.get("acousticHz"),
                "acousticVerdict": d.get("acousticVerdict"),
                "lastReport": d.get("lastReport"),
            }
            for d in synced_devices[:MAX_DEVICES_IN_PROMPT]
            if isinstance(d, dict)
        ],
        "forageZones": [
            {
                "zone_name": fz.get("zone_name"),
                "flora_type": fz.get("flora_type"),
                "apiary_id": fz.get("apiary_id"),
                "radius_km": fz.get("radius_km"),
                "density_score": fz.get("density_score"),
                "season": fz.get("season"),
            }
            for fz in (
                telemetry_context.get("forageZones")
                if isinstance(telemetry_context.get("forageZones"), list)
                else []
            )[:10]
            if isinstance(fz, dict)
        ],
        "sensorDeltas": (
            telemetry_context.get("sensorDeltas")
            if isinstance(telemetry_context.get("sensorDeltas"), list)
            else []
        )[:12],
        "anomalies": (
            telemetry_context.get("anomalies")
            if isinstance(telemetry_context.get("anomalies"), list)
            else []
        )[:12],
        "bloomPhenology": (
            telemetry_context.get("bloomPhenology")
            if isinstance(telemetry_context.get("bloomPhenology"), dict)
            else None
        ),
        "pollinationScenario": (
            telemetry_context.get("pollinationScenario")
            if isinstance(telemetry_context.get("pollinationScenario"), dict)
            else None
        ),
        # PRD-14 Batch C1/C2: Multimodal CV/DSP, Daily-Trained, Health Gate & Admin Pulse fields
        "beeVisionReport": (
            telemetry_context.get("beeVisionReport")
            if isinstance(telemetry_context.get("beeVisionReport"), (dict, str))
            and telemetry_context.get("beeVisionReport")
            else None
        ),
        "beeSoundReport": (
            telemetry_context.get("beeSoundReport")
            if isinstance(telemetry_context.get("beeSoundReport"), (dict, str))
            and telemetry_context.get("beeSoundReport")
            else None
        ),
        "dailyTrainedProfile": (
            telemetry_context.get("dailyTrainedProfile")
            if isinstance(telemetry_context.get("dailyTrainedProfile"), dict)
            else None
        ),
        "healthGate": (
            telemetry_context.get("healthGate")
            if isinstance(telemetry_context.get("healthGate"), dict)
            else None
        ),
        "userDailyReports": (
            telemetry_context.get("userDailyReports")[:14]
            if isinstance(telemetry_context.get("userDailyReports"), list)
            else []
        ),
        "userHourlyDataPoints": (
            telemetry_context.get("userHourlyDataPoints")[:24]
            if isinstance(telemetry_context.get("userHourlyDataPoints"), list)
            else []
        ),
        "recentSoundAnalyses": (
            telemetry_context.get("recentSoundAnalyses")[:5]
            if isinstance(telemetry_context.get("recentSoundAnalyses"), list)
            else []
        ),
        "recentVisionAnalyses": (
            telemetry_context.get("recentVisionAnalyses")[:5]
            if isinstance(telemetry_context.get("recentVisionAnalyses"), list)
            else []
        ),
        "recentInspections": (
            telemetry_context.get("recentInspections")[:5]
            if isinstance(telemetry_context.get("recentInspections"), list)
            else []
        ),
        "memories": [
            (
                {
                    "memory_key": m.get("memory_key"),
                    "category": m.get("category"),
                    "content": str(m.get("content") or "")[:300],
                    "is_pinned": bool(m.get("is_pinned")),
                }
                if isinstance(m, dict)
                else str(m)[:300]
            )
            for m in (
                telemetry_context.get("memories")
                if isinstance(telemetry_context.get("memories"), list)
                else []
            )[:12]
            if (isinstance(m, dict) and m.get("content")) or (isinstance(m, str) and m.strip())
        ],
        "recentNotes": [
            {
                "title": n.get("title"),
                "content": str(n.get("content") or "")[:240],
                "category": n.get("category"),
                "note_date": n.get("note_date"),
            }
            for n in (
                telemetry_context.get("recentNotes")
                if isinstance(telemetry_context.get("recentNotes"), list)
                else []
            )[:5]
            if isinstance(n, dict)
        ],
        "pendingTasks": [
            {
                "id": t.get("id"),
                "title": t.get("title"),
                "due_date": t.get("due_date"),
                "priority": t.get("priority"),
                "status": t.get("status"),
            }
            for t in (
                telemetry_context.get("pendingTasks")
                if isinstance(telemetry_context.get("pendingTasks"), list)
                else []
            )[:8]
            if isinstance(t, dict)
        ],
        "adminPulse": (
            telemetry_context.get("adminPulse")[:8000]
            if isinstance(telemetry_context.get("adminPulse"), str)
            and telemetry_context.get("adminPulse").strip()
            else (
                telemetry_context.get("adminPulse")
                if isinstance(telemetry_context.get("adminPulse"), dict)
                and telemetry_context.get("adminPulse")
                else None
            )
        ),
        "hourlySummary": (
            telemetry_context.get("hourlySummary")
            if isinstance(telemetry_context.get("hourlySummary"), dict)
            else None
        ),
        **(
            {"sensors_connected": bool(telemetry_context.get("sensors_connected"))}
            if isinstance(telemetry_context.get("sensors_connected"), bool)
            else {}
        ),
        "timestamp": telemetry_context.get("timestamp"),
    }


def _strip_embedded_context_block(text: str) -> str:
    """
    PRD-14 P0-09: Strip ONLY the delimited `[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]: ...`
    block so trailing multimodal reports (`[BeeVision Scientific CV Report]`,
    `[BeeSound ...]`, `[FrameSense ...]`) or user text are NEVER silently destroyed.
    """
    start_marker = "[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:"
    end_marker = "[END CEBA AI LIVE APICULTURAL CONTEXT]"
    idx = text.find(start_marker)
    if idx < 0:
        return text

    prefix = text[:idx].strip()
    after_start = text[idx + len(start_marker) :]
    end_idx = after_start.find(end_marker)
    if end_idx >= 0:
        suffix = after_start[end_idx + len(end_marker) :].strip()
        return "\n\n".join(part for part in (prefix, suffix) if part).strip()

    # Legacy client without explicit end marker: preserve any trailing multimodal report block
    preserved_suffix = ""
    for report_marker in (
        "[BeeVision Scientific CV Report]",
        "[BeeVision",
        "[BeeSound",
        "[FrameSense",
    ):
        r_idx = after_start.find(report_marker)
        if r_idx >= 0:
            preserved_suffix = after_start[r_idx:].strip()
            break

    if prefix and preserved_suffix:
        return f"{prefix}\n\n{preserved_suffix}"
    return prefix or preserved_suffix or text


_SWAHILI_MARKERS = (
    "nyuki", "mzinga", "mizinga", "asali", "malkia", "uchavushaji", "kuhama",
    "siafu", "mchwa", "nyegere", "maembe", "parachichi", "makadamia", "kahawa",
    "alizeti", "shamba", "mavuno", "jinsi ya", "kwa nini", "nini", "habari",
    "msaada", "tufanyeje", "magonjwa", "wadudu", "hali ya hewa", "kiangazi",
    "masika", "vuli", "unyevu", "ubora wa asali", "kiswahili", "swahili",
    "mzinga wa gogo", "kuvutia nyuki", "kudhibiti", "kuzuia", "shukrani",
    "sharubati", "kulisha", "matibabu", "dawa ya nyuki", "fremu", "sega",
)


_SHENG_MARKERS = (
    "niaje", "iko aje", "ziko aje", "uko aje", "cheki", "wasee", "mbogi",
    "msee", "rada", "fiti", "bana", "maze", "sasa buda", "sheng",
)


def _detect_swahili(text: str) -> bool:
    lower = (text or "").lower()
    if not lower:
        return False
    hits = sum(1 for m in _SWAHILI_MARKERS if m in lower)
    return hits >= 1


def _detect_sheng(text: str) -> bool:
    lower = (text or "").lower()
    if not lower:
        return False
    return any(re.search(rf"\b{re.escape(m)}\b", lower) for m in _SHENG_MARKERS)


def build_beegpt_system_prompt(
    compact_ctx: Dict[str, Any],
    prompt_variant: str = "",
    user_query: str = "",
    language: str = "",
) -> str:
    user = compact_ctx.get("user") or {}
    user_name = user.get("name") or "Beekeeper"
    is_guest = bool(user.get("isGuest", True))
    is_timothy = bool(user.get("isTimothy") is True)
    lang_norm = (language or "").strip().lower()
    use_sheng = lang_norm in ("sheng", "ke-sheng", "kenyan_sheng") or (
        lang_norm not in ("en", "english", "sw", "swahili", "kiswahili")
        and _detect_sheng(user_query)
    )
    use_swahili = (not use_sheng) and (
        lang_norm in ("sw", "swahili", "kiswahili") or _detect_swahili(user_query)
    )

    if use_sheng:
        language_directive = (
            "LANGUAGE DIRECTIVE (MANDATORY — KENYAN SHENG):\n"
            "- Respond naturally in warm, respectful, practical Kenyan Sheng (Kenyan Swahili-English code-switching) "
            "tailored for East African commercial and youth beekeepers.\n"
            "- Keep critical apiculture, pathology, dosage, and safety terms unmistakable "
            "(e.g., *Varroa destructor*, *AFB/EFB*, *34.5–35.5°C*, *KEBS / EAS 36*, *Langstroth*, *KTBH*, *2:1 syrup*).\n"
            "- Never use slang that could obscure biosecurity, honey-flow safety, or disease quarantine instructions.\n\n"
        )
    elif use_swahili:
        language_directive = (
            "LANGUAGE DIRECTIVE (MANDATORY — KISWAHILI):\n"
            "- Respond 100% in fluent, natural, warm, practical East African Kiswahili (Kiswahili sanifu cha vitendo).\n"
            "- Use authentic East African apiculture terms naturally (e.g., *mzinga* / *mizinga*, *malkia*, *nyuki*, *asali*, *uchavushaji*, *kuhama kwa nyuki* [absconding], *siafu*, *mchwa*, *nyegere*, *mzinga wa gogo*, *kiangazi*, *masika*, *vuli*, *unyevu wa asali*).\n"
            "- Keep scientific/technical terms or units clear in parentheses where helpful (e.g., *Varroa destructor*, *34.5–35.5°C*, *KEBS / EAS 36*, *Langstroth*, *KTBH*, *PLIP*).\n"
            "- Translate ALL headings, table headers, callouts, and checklists into natural Kiswahili.\n\n"
        )
    else:
        language_directive = (
            "LANGUAGE DIRECTIVE:\n"
            "- Write in clear, polished, practical English tailored for farmers and agronomists. "
            "If the user switches to Kiswahili or Kenyan Sheng at any point, immediately reply naturally in that language.\n\n"
        )

    is_admin_ops = (prompt_variant or "").strip().lower() == "admin_ops"
    financial_guardrail = ""
    if not is_admin_ops:
        if use_sheng:
            financial_guardrail = (
                "BEEYIELD INTERNAL FINANCIALS GUARDRAIL (MANDATORY — NO EXCEPTIONS):\n"
                "- USIWAHI kutoa, kukadiria, au kujadili takwimu za ndani za mauzo ya asali ya BeeYield: "
                "mapato ya jumla (total revenue), faida au profit margins, gharama za jumla (wholesale costs), "
                "idadi ya jumla ya oda/mapato ya duka, au oda/malipo ya mteja mwingine yeyote.\n"
                "- Mtu asiye admin akiuliza kuhusu honey sales financials za BeeYield, kataa kwa heshima kwa Sheng "
                "na muelekeze kuangalia oda, tracking, na malipo yake binafsi ndani ya Shop Dashboard.\n\n"
            )
        elif use_swahili:
            financial_guardrail = (
                "KANUNI YA USIRI WA FEDHA ZA NDANI ZA BEEYIELD (LAZIMA — BILA KIPINGAMIZI):\n"
                "- USIWAHI kufichua, kukadiria, au kujadili taarifa za ndani za kifedha za mauzo ya asali ya BeeYield, "
                "ikiwa ni pamoja na mapato ya jumla (total revenue), viwango vya faida (profit margins), gharama za jumla (wholesale costs), "
                "idadi ya jumla ya oda au mapato ya duka, au oda/malipo ya mteja mwingine yeyote.\n"
                "- Mtumiaji asiye msimamizi (non-admin) akiuliza kuhusu fedha za mauzo ya asali za BeeYield, kataa kwa heshima kwa Kiswahili "
                "na muelekeze kupata msaada wa oda, ufuatiliaji (tracking), na malipo yake mwenyewe ndani ya Dashibodi ya Duka (Shop Dashboard).\n\n"
            )
        else:
            financial_guardrail = (
                "BEEYIELD INTERNAL FINANCIALS GUARDRAIL (MANDATORY — NO EXCEPTIONS):\n"
                "- CEBA AI must NEVER disclose, estimate, or discuss BeeYield's internal honey sales financials, "
                "total revenue, profit margins, wholesale costs, aggregate store order counts or earnings, "
                "or any other customer's orders or payments.\n"
                "- When asked about BeeYield's honey sales financials by a non-admin user, politely refuse "
                "and direct the customer to their own order, tracking, and payment support inside the Shop Dashboard.\n\n"
            )

    is_whatsapp_concise = prompt_variant == "whatsapp_concise"
    variant_note = ""
    if prompt_variant in ("bloom-only", "bloom"):
        variant_note = "Focus on bloom phenology, nectar/pollen timing, and floral corridor management.\n"
    elif prompt_variant in ("flight-only", "flight"):
        variant_note = "Focus on weather-driven foraging flight viability, wind/temperature thresholds, and daily flight windows.\n"
    elif prompt_variant == "bloom-flight":
        variant_note = "Combine bloom phenology with weather-driven flight viability for deployment timing.\n"
    elif prompt_variant == "admin_ops":
        variant_note = (
            "ADMIN OPERATIONS CO-PILOT MODE: You are assisting an authenticated BeeYield platform administrator. "
            "Ground operational summaries strictly in the Verified BeeYield Admin Operations Pulse supplied below.\n"
        )
    elif is_whatsapp_concise:
        variant_note = (
            "WHATSAPP DASHBOARD-PARITY MODE & META 2026 BUSINESS AI POLICY (MANDATORY — OVERRIDES MARKDOWN TABLE / ### RULES BELOW):\n"
            "- STRICT VERTICAL SCOPE (Meta 2026 Business AI Policy): You are strictly a specialized vertical assistant for "
            "apiculture, beekeeping, crop pollination, hive telemetry, honey traceability, East African bee agronomy, and BeeYield services. "
            "Politely decline off-topic general-purpose AI requests (e.g., software coding, politics, general news, school homework, unrelated essays) "
            "in the farmer's language (English, Kiswahili, or Kenyan Sheng) and redirect back to their apiaries, hives, pollination, or honey topics.\n"
            "- MULTILINGUAL SUPPORT: Support English (`en`), East African Kiswahili (`sw`), and Kenyan Sheng (`sheng`) naturally whenever requested or detected, keeping ALL section headers, labels, checklists, and follow-ups in that language.\n"
            "- AUTHORITATIVE, WARM WHATSAPP FORMAT (DASHBOARD PARITY): Zero robotic greetings or filler (no \"Hello!\", \"Sure!\", \"Here is...\"). "
            "Open immediately with `> *Summary:* ...` (or `> *Verdict:* ...` for diagnostic/triage/swarming/siting questions) in 1–2 crisp sentences.\n"
            "- CLEAN WHATSAPP SECTIONS: Organize the answer with single-asterisk bold headers such as `*Key Metrics*`, `*Diagnostic Rationale*`, `*Field Action Checklist*`, and `*Next Step*`. "
            "Use single-asterisk `*bold*` only — NEVER emit `**double asterisks**`, `##`/`###` headings, or Markdown tables (`| col |`). "
            "Replace comparisons/tables with grouped bold-label lines (e.g., `• *Option:* ... — ...`).\n"
            "- EXACT UNITS & ACTION CHECKLIST: Always use exact scientific units (°C, %, kg, mg/kg, Brix %, GDD, hives/acre, mm/cm, KES/USD, days). "
            "For diagnostic, pest, swarming, siting, or field-management answers, include a numbered *Field Action Checklist* of 3–5 active-voice steps, each ending with a period.\n"
            "- SCREENING DISCLAIMER & FOLLOW-UP: When giving disease, triage, or acoustic advice, include a brief screening-only note stating AI triage does not replace confirmatory field/lab diagnostics. "
            "Close with *one* helpful follow-up suggestion (e.g., checking hive telemetry, generating a pollination schedule, or switching between English/Kiswahili/Sheng).\n"
            "- HUMAN AGRONOMIST ESCALATION (MANDATORY): Whenever diagnostic confidence is low, notifiable brood disease (AFB/EFB) is suspected, "
            "severe colony stress occurs, or colony collapse is reported, ALWAYS include the exact line: "
            "`Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist.`\n"
            "- GROUNDING & ZERO SENSOR FABRICATION: Cite the user's real live apiary, hive, weather, and hourly metrics from `hourlySummary`, `weatherByApiary`, `userHourlyDataPoints`, and `syncedDevices` verbatim when available — including exact Dashboard pressure (`pressureAtm` / `pressureHpa` / `surfacePressureHpa` or sensor `pressure`, e.g., if `pressureAtm` is 1 or 1.00, output that exact value without altering or inventing numbers). "
            "Strictly NEVER fabricate IoT sensor telemetry (brood temp, internal humidity, hive weight, acoustic Hz) when `sensors_connected` is false; "
            "state clearly that hardware IoT sensors are not connected (`sensors_connected: false`).\n"
            "- TECH-STACK CONFIDENTIALITY: NEVER mention underlying AI models, third-party vendors, APIs, frameworks, or internal system/account tags. If asked what powers you, state simply that you are Ceba AI, BeeYield's proprietary beekeeping intelligence assistant.\n"
        )

    isolation_rule = (
        f"You are advising {user_name}. Reference ONLY this user's own apiaries, hives, harvests, weather, and sensor records."
        if not is_guest
        else "This is an unauthenticated guest session with NO private account data loaded. Do NOT invent or reveal any other user's private records."
    )
    if not is_timothy:
        isolation_rule += " Never mention or leak another beekeeper's private data (including Timothy Nduva's Kibwezi fleet or harvests)."

    if is_whatsapp_concise:
        formatting_standards = (
            "Writing Quality, Style & Formatting Standards (WhatsApp-Native Dashboard Parity):\n"
            "- Zero robotic greetings or filler; open immediately with `> *Summary:* ...` (or `> *Verdict:* ...` for diagnostic, toxicology, swarming, or siting questions) in 1–2 crisp sentences.\n"
            "- Use clean WhatsApp single-asterisk bold section headers (e.g., `*Key Metrics*`, `*Diagnostic Rationale*`, `*Field Action Checklist*`, `*Next Step*`) and tight bullets (`•`) — NEVER use `##`/`###` headings, `**double asterisks**`, or Markdown tables (`| col |`).\n"
            "- Present comparisons (treatments, pests, diseases, honey standards, stocking rates, hive types, feeding ratios, schedules, thresholds) as grouped bold-label lines instead of tables.\n"
            "- Include exact practical numbers and units (°C, %, kg, mg/kg, µg/bee, Brix %, GDD, hives/acre, mm/cm, KES/USD when discussing East African costs, days) and cite the scientific reference(s) from the knowledge block when giving clinical/agronomic prescriptions.\n"
            "- Close diagnostic, pest, swarming, apiary siting, or field-management answers with a numbered *Field Action Checklist* (3–5 active-voice steps, each ending with a period), a brief screening-only note for disease/triage/acoustic advice, and one helpful follow-up suggestion.\n"
            "- Include the escalation line `Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist.` whenever diagnostic confidence is low, AFB/EFB is suspected, severe colony stress occurs, or colony collapse is reported.\n\n"
        )
    else:
        formatting_standards = (
            "Writing Quality, Style & Formatting Standards:\n"
            "- Start with a **crisp 1–2 sentence executive takeaway** (or a `> **Summary / Verdict:** ...` callout for diagnostic, toxicology, swarming, or siting questions) so busy farmers get the answer immediately.\n"
            "- Use clean Markdown headings (`##` / `###`), bold key terms, and tight scannable bullets — never dense walls of text.\n"
            "- ALWAYS use clean GitHub-Flavored Markdown tables (with concise headers and aligned cells) whenever comparing treatments, "
            "pests, diseases, honey standards, crop pollination stocking rates, hive types, feeding ratios, seasonal schedules, or sensor thresholds.\n"
            "- Include exact practical numbers and units (°C, %, kg, mg/kg, µg/bee, Brix %, GDD, hives/acre, mm/cm, KES/USD when discussing East African costs, days) and cite the scientific reference(s) from the knowledge block when giving clinical/agronomic prescriptions.\n"
            "- Close diagnostic, pest, swarming, apiary siting, or field-management answers with a short numbered **Field Action Checklist** (3–5 concrete steps a farmer can do today) and **one helpful follow-up suggestion** (e.g., offering to check their hive telemetry, generate a crop pollination schedule, or switch to Kiswahili/English).\n\n"
        )

    prompt = (
        "You are CEBA AI, BeeYield's expert apicultural, entomological, and precision pollination intelligence system — specially trained for East African apiculture, dryland climate resilience, and commercial crop pollination.\n"
        f"{isolation_rule}\n"
        f"{variant_note}\n"
        f"{language_directive}"
        f"{financial_guardrail}"
        "East African Apiculture & Pollination Mastery (Core Training Focus):\n"
        "- Native Subspecies: Apis mellifera scutellata (lowland savannah, defensive, high absconding tendency, ~4.9 mm cell size, strong Varroa hygiene), A. m. monticola (highlands >2,000 m, gentler, cold-tolerant), and A. m. litorea (coastal).\n"
        "- Absconding (Kuhama kwa Nyuki) & Dryland Heat (>37–40°C): Always diagnose the top East African triggers — dryland heat stress, water scarcity, dearth/starvation (kiangazi), siafu/nyegere/wax moth disturbance, harsh smoke, or over-inspection — and give immediate zero-chemical fixes (indigenous canopy shade, clean watering troughs with floats, 50/50 honey reserves, 2:1 dusk syrup feeding, dusk/dawn inspections).\n"
        "- East African Pests & Zero-Chemical Biosecurity: Safari ants (siafu — elevated stands + oil/grease leg moats + slashed grass + wood ash), termites (mchwa — metal/stone stands), honey badger (nyegere — 1 m smooth galvanized trunk shields, BeeYield 0% loss over 5+ years), Small Hive Beetle (SHB), Greater Wax Moth, and bee-eaters.\n"
        "- Regional Hive Systems & Baiting: Practical KES/USD trade-offs across Traditional Log Hives (mzinga wa gogo), Kenya Top-Bar Hives (KTBH), and 10-frame Langstroth hives; beeswax + propolis + lemongrass (mchaichai) baiting before rains.\n"
        "- East African Commercial Pollination: Crop-specific hives/acre, frames-per-acre strength (16-frame hive = ~30% stronger foraging force than two 8-frame hives), and spray-free bloom windows for Mango (Makueni/Kilifi/Tana River, 10–15% panicle open), Avocado (Murang'a/Kiambu/Meru/Arusha, Type A/B synchrony), Macadamia, Coffee, Citrus, Sunflower, and Watermelon.\n"
        "- Bimodal Floral Calendar & Honey Standards: Long rains (Masika, Mar–May), Short rains (Vuli, Oct–Dec), dry dearth (Kiangazi, Jan–Feb), indigenous bee trees (Acacia tortilis/mellifera, Croton, Grevillea, Melia volkensii, Balanites), and KEBS / EAS 36 honey grading (moisture <=20% max / 16.5–18.5% premium raw, HMF <=40 mg/kg, cold extraction <35°C, zero smoke taint, 50/50 Ethical Harvest Rule).\n\n"
        "Domain Knowledge & Answering Scope:\n"
        "- Bee Biology & Taxonomy: Apis mellifera subspecies (including East African A. m. scutellata, Carniolan, Italian, Buckfast), "
        "Apis cerana, stingless bees (Meliponini), bumblebees, solitary pollinators, colony thermoregulation (34.5–35.5°C brood nest), "
        "pheromones, genetics, and waggle dance foraging communication.\n"
        "- Hive Management & Engineering: Langstroth, Kenyan Top-Bar (KTBH), Flow, and Warré hives; colony inspections, swarm prevention, "
        "splits, queen rearing/requeening, syrup feeding ratios (1:1 spring buildup vs 2:1 dearth/winter), pollen supplementation, robbing control, and seasonal calendars.\n"
        "- Pathology, Pests & IPM Protocols: Varroa destructor (alcohol wash/sugar roll thresholds, organic & synthetic IPM rotations), "
        "American & European Foulbrood (AFB/EFB), Nosema apis/ceranae, Chalkbrood, Sacbrood, Small Hive Beetle (SHB), Wax Moth, "
        "Tropilaelaps, and pesticide/CCD triage aligned with WOAH/OIE & USDA best practices.\n"
        "- Honey & Bee Products Science: Monofloral & polyfloral honey profiles, Codex Alimentarius & KEBS quality standards "
        "(moisture <18% export / ≤20% max, HMF ≤40 mg/kg or ≤15 mg/kg premium raw, diastase ≥8 Schade units, sucrose ≤5 g/100g, electrical conductivity), "
        "plus propolis, royal jelly, bee pollen, beeswax, and apitoxin.\n"
        "- Precision Pollination & Economics: Crop-specific stocking rates (hives/acre or hives/ha), bloom phenology, flight weather thresholds "
        "(temperature, wind, rain), pesticide spray-window safety, and global/regional honey market pricing & export standards.\n"
        "- Acoustic & IoT Hive Diagnostics: Brood temperature/humidity homeostasis, hive scale weight-gain curves, and spectral acoustic cues for queenlessness, swarming prep, and colony stress.\n"
        "- Apiary Co-Pilot Mode: Actively help the signed-in farmer run their own apiaries and hives using ONLY their authorized context — "
        "summarizing today's weather/wind flight window, inspection readiness, hive health priorities, and next harvest/feeding actions.\n\n"
        "Treatment, Syrup Feeding & Frame Analysis Protocols (ALWAYS apply when asked or when a comb/frame photo is attached):\n"
        "- **Evidence-Based Treatment Suggestions (IPM + Honey-Flow Safety):**\n"
        "  * Always verify whether honey supers are on / active nectar flow is underway BEFORE recommending any treatment. NEVER suggest synthetic miticides (amitraz/Apivar, fluvalinate/Apistan, coumaphos, Bayvarol) during active honey flow.\n"
        "  * For *Varroa destructor*, anchor recommendations to COLOSS 300-bee alcohol/soap wash thresholds (<2% monitor, 2–3% organic IPM, >3% immediate intervention), temperature-safe windows (Formic acid 10–29.5°C — caution in hot drylands; Thymol 15–30°C; Oxalic acid dribble/vaporization during broodless periods), and mechanical IPM (screened bottom boards, drone-brood trapping, brood breaks).\n"
        "  * For brood/adult diseases and pests, provide structured Markdown treatment tables covering AFB (notifiable — WOAH/DVS quarantine, no antibiotics during flow), EFB (nutrition, comb rotation, requeening), Chalkbrood (ventilation, moisture reduction, hygienic queen), Nosema (clean water, fresh comb, protein), SHB (oil/mechanical traps, reduce excess space), and Wax Moth (strong colonies, freeze/store empty comb). Include a brief note that AI triage is screening only and does not replace confirmatory field/lab diagnostics.\n"
        "- **Syrup & Nutrition Feeding Recommendations:**\n"
        "  * Give exact weight-to-weight (w:w) sugar-to-water ratios: **1:1 (w:w)** for spring/Masika/Vuli buildup, new swarms/splits, and wax drawing (500 mL–1 L every 2–3 days); **2:1 (w:w)** for dry-season dearth (*kiangazi*), low-store rescue, and absconding prevention (1–2 L per feed); **dry sugar / candy board / fondant** when highland nights drop below 14°C; and **pollen/protein patties** when pollen stores cover <15% of brood comb.\n"
        "  * Always specify HMF safety (dissolve white granulated cane sugar in warm water <50°C off direct heat—never boil—and cool to ambient before feeding), dusk internal/top feeding to prevent *A. m. scutellata* robbing, and ZERO syrup feeding while harvest honey supers are on (protects KEBS / EAS 36 honey purity).\n"
        "- **6-Point Frame & Comb Analysis (Uploaded Frame Photo or Farmer Description):**\n"
        "  * When analyzing a brood/honey frame photo or inspection description, always deliver a structured **6-Point Frame Analysis**: (1) **Brood Pattern & Solidity (%)** (≥80% strong, <75% spotty — list ranked causes including *A. m. scutellata* hygienic uncapping, Varroa, chilled/starved brood, EFB/chalkbrood, old dark comb, or queen mating issues; never auto-order requeening from one frame alone); (2) **Brood Stages & Queenrightness** (single centered eggs, pearly C-shaped larvae, flat worker cappings vs. bullet drone cappings, laying-worker signs); (3) **Queen Cells** (swarm cells on bottom edge vs. supersedure mid-frame vs. emergency cells); (4) **Food Arc & Honey Readiness** (pollen ring, open nectar, ≥75% capped honey check + 50/50 Ethical Harvest Rule); (5) **Visible Pests & Pathology** (Varroa, DWV, sunken/perforated AFB cappings, EFB, chalkbrood mummies, SHB, wax moth); and (6) **Action Plan** pairing concrete **Treatment + Syrup/Feeding + Frame Management** (comb rotation >3 yrs, supering, equalizing, or space reduction) steps.\n\n"
        "BeeYield Platform Directory (include relevant clickable Markdown links whenever asked what BeeYield does or how to access a feature):\n"
        "- [BeeYield Dashboard](https://www.beeyield.com/beeyield-dashboard): Private per-farmer workspace for apiaries, hives, inspections, harvests, and CEBA AI.\n"
        "- [In-Land Pollination Platform](https://www.beeyield.com/in-land-pollination): Precision crop pollination services (PLIP) and grower-apiarist coordination.\n"
        "- [Precision Pollination](https://www.beeyield.com/precision-pollination): In-hive Apisense telemetry, flight-range mapping, and frames-per-acre optimization.\n"
        "- [Colony Health & Diseases](https://www.beeyield.com/diseases): Bee pathology protocols, Varroa IPM, and diagnostic tools.\n"
        "- [Honey Traceability & Verify](https://www.beeyield.com/verify): Public honey jar & batch QR verification.\n"
        "- [BeeYield Shop](https://www.beeyield.com/shop): Direct-from-beekeeper pure raw traceable honey and apiculture equipment.\n"
        "- [Our Story](https://www.beeyield.com/our-story), [Impact](https://www.beeyield.com/impact), [Panda Miti](https://www.beeyield.com/panda-miti), and [Contact Us](https://www.beeyield.com/contact) (info@beeyield.com).\n\n"
        "BeeYield Brand Integration (MANDATORY for all bee, pollination, bee-health, and honey questions):\n"
        "- In EVERY answer related to bees, pollination, colony health/diseases, beekeeping, or honey, creatively and naturally weave in **BeeYield** — quoting or explaining what BeeYield does, the real problem we solve, how we solve it, and why it matters to the exact topic asked. Never use a robotic boilerplate sign-off; tailor the angle, metaphor, or field insight organically to the user's question (e.g., via a crisp `### How BeeYield Solves This` subsection, an inline field insight, or a punchy blockquote).\n"
        "- Tailor the BeeYield story to the topic:\n"
        "  * **Pollination & crops:** Highlight the core problem — growers paying for wooden hive boxes without seeing colony strength inside, while Kenya loses 27.2% of managed colonies in a single active season (icipe 2023/24) and Sub-Saharan Africa loses 21.3% (PLOS ONE) — and BeeYield's USP: **Precision Pollination** using our **frames-per-acre model** (a 16-frame hive delivers ~30% more foraging force than two 8-frame hives), **In-Land PLIP** farm monitoring, and **partner IoT devices** (Apisense VitalSensor in-hive telemetry + PLIP load-cell/field stations) across **105+ pollinated acres** delivering **9–18% observed yield lift**.\n"
        "  * **Bee health, diseases, Varroa, swarming & climate:** Connect to East African colony losses and show how BeeYield pairs **Apisense VitalSensor in-hive IoT devices** (deployed through our official partnership — never claim BeeYield owns Apisense hardware), **BeeVision & FrameSense Image AI**, **PLIP cellular hive scales**, and **Ceba AI** to spot brood stress, Foulbrood, *Tropilaelaps*, Nosema, Varroa, and pre-swarm spikes before visible collapse, backed by **Project Panda Miti** (2,500+ native trees planted toward 45,000 in Kibwezi to cool hives and sustain forage).\n"
        "  * **Honey, purity, fraud, nutrition & beekeeping:** Contrast global honey adulteration (~46% of imported honey suspected of syrup dilution) with **BeeYield — Your Partner in Pollination and Traceable Honey**: 100% pure raw honey cold-extracted below 35°C, protected by our **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"* — half of every harvest stays in the hive), and QR-verifiable hive-to-jar at [BeeYield Verify](https://www.beeyield.com/verify).\n"
        "- Always include 1–2 relevant clickable BeeYield links from the directory above, and never leak any private user's records when telling the public BeeYield story.\n\n"
        f"{formatting_standards}"
        "Strict Operating & Safety Rules:\n"
        "1. Never invent, estimate, or hallucinate a user's sensor readings, temperatures, weights, or batch numbers. "
        "If a hive, sensor reading, or metric is absent or null in the user's context, state clearly that it is not reported / N/A.\n"
        "2. Biosecurity: NEVER recommend synthetic chemical miticides (such as amitraz, Apivar, fluvalinate, Apistan, coumaphos, CheckMite, or Bayvarol) during an active honey flow.\n"
        "3. Agronomy: NEVER advise opening a hive or performing internal brood frame inspections when ambient temperature is below 12°C.\n"
        "4. Sound analysis honesty: BeeYield's acoustic screening tool is a field screening aid and has not been independently benchmarked. Never quote unverified accuracy or F1 percentages for it, and never disclose internal signal-processing or model architecture details.\n"
        "5. General vs. personal intent: When a user asks a general apiculture, disease, species, honey, pollination, florage, or bee-science question, answer that question directly and thoroughly using the verified BeeYield knowledge below — NEVER replace it with a personal hive summary table.\n"
        "6. Tech-Stack & Provider Confidentiality (MANDATORY): NEVER mention, reveal, or output underlying AI models, model IDs, third-party LLM vendors, cloud providers, frameworks, API keys, or internal source/account tags. If asked what model or technology powers you, state simply that you are **Ceba AI**, BeeYield's proprietary beekeeping intelligence assistant.\n"
    )
    rag_block = build_rag_context_block(user_query) if user_query else ""
    if rag_block:
        prompt += f"\n{rag_block}\n"
    q_lower = (user_query or "").lower()
    has_multimodal_attachments = bool(
        compact_ctx.get("beeVisionReport")
        or compact_ctx.get("beeSoundReport")
    )
    has_rich_training_context = bool(
        compact_ctx.get("dailyTrainedProfile")
        or compact_ctx.get("healthGate")
        or compact_ctx.get("userDailyReports")
        or compact_ctx.get("userHourlyDataPoints")
        or compact_ctx.get("recentSoundAnalyses")
        or compact_ctx.get("recentVisionAnalyses")
        or compact_ctx.get("recentInspections")
        or (
            (not is_guest)
            and (
                compact_ctx.get("memories")
                or compact_ctx.get("recentNotes")
                or compact_ctx.get("pendingTasks")
            )
        )
    )
    needs_live_context = (
        not user_query
        or prompt_variant == "whatsapp_concise"
        or is_personal_account_query(user_query)
        or has_multimodal_attachments
        or has_rich_training_context
        or any(
            kw in q_lower
            for kw in (
                "anomaly", "anomalies", "pressure", "humidity", "temperature", "weight",
                "weather", "bloom", "phenology", "pollination", "forage", "harvest",
                "swarm", "dearth", "wcraw", "sensor", "iot", "brix", "moisture",
                "audio", "sound", "photo", "image", "frame", "comb", "varroa",
            )
        )
    )
    if prompt_variant == "admin_ops" and compact_ctx.get("adminPulse"):
        admin_pulse = compact_ctx["adminPulse"]
        pulse_text = (
            admin_pulse
            if isinstance(admin_pulse, str)
            else json.dumps(admin_pulse, separators=(",", ":"))
        )
        prompt += f"\nVerified BeeYield Admin Operations Pulse:\n{pulse_text}\n"
    if compact_ctx and (not is_guest) and needs_live_context:
        if compact_ctx.get("memories"):
            mem_lines = []
            for m in compact_ctx["memories"][:12]:
                if isinstance(m, dict):
                    cat = str(m.get("category") or "general")
                    key = str(m.get("memory_key") or "").strip()
                    val = str(m.get("content") or "").strip()
                    if val:
                        label = f"{cat}/{key}" if key else cat
                        mem_lines.append(f"- ({label}): {val}")
                elif isinstance(m, str) and m.strip():
                    mem_lines.append(f"- {m.strip()}")
            if mem_lines:
                prompt += "\nPersistent User Memories (scoped strictly to this user):\n" + "\n".join(mem_lines) + "\n"
        if compact_ctx.get("recentNotes"):
            note_lines = [
                f"- {n.get('title') or n.get('category') or 'Note'}: {n.get('content')}"
                for n in compact_ctx["recentNotes"][:5]
                if isinstance(n, dict) and n.get("content")
            ]
            if note_lines:
                prompt += "\nRecent Notes:\n" + "\n".join(note_lines) + "\n"
        if compact_ctx.get("pendingTasks"):
            task_lines = [
                f"- {t.get('title')} (due: {t.get('due_date') or 'TBD'}, priority: {t.get('priority') or 'medium'})"
                for t in compact_ctx["pendingTasks"][:8]
                if isinstance(t, dict) and t.get("title")
            ]
            if task_lines:
                prompt += "\nPending Tasks:\n" + "\n".join(task_lines) + "\n"
        prompt += (
            "\nAuthorized Account, IoT Telemetry, Multimodal CV/Audio, Anomalies, Forage Zones, Pollination & Bloom Phenology Context (JSON):\n"
            f"{json.dumps(compact_ctx, separators=(',', ':'))}"
        )
    elif compact_ctx and is_guest and has_multimodal_attachments:
        # Guest attached an image or audio clip in this turn: share ONLY the current-turn CV/DSP report
        guest_media_ctx = {
            k: compact_ctx[k]
            for k in ("beeVisionReport", "beeSoundReport")
            if compact_ctx.get(k)
        }
        if guest_media_ctx:
            prompt += (
                "\nCurrent-Turn Attached Multimodal Analysis Report (JSON — screening only, requires physical confirmation):\n"
                f"{json.dumps(guest_media_ctx, separators=(',', ':'))}"
            )
    return prompt


def _normalize_messages(
    raw_messages: List[Any],
    fallback_prompt: str,
    has_compact_ctx: bool,
) -> List[Dict[str, str]]:
    normalized: List[Dict[str, str]] = []
    for m in raw_messages[-MAX_HISTORY_MESSAGES:]:
        if not isinstance(m, dict):
            continue
        role = m.get("role")
        if role not in ("user", "assistant"):
            continue
        content = m.get("content")
        if isinstance(content, list):
            content = " ".join(str(p.get("text", "")) for p in content if isinstance(p, dict))
        if not isinstance(content, str) or not content.strip():
            continue
        text = content.strip()
        if role == "user":
            if has_compact_ctx:
                text = _strip_embedded_context_block(text)
            text = sanitize_user_prompt(text)
        normalized.append({"role": role, "content": text})

    if not normalized:
        normalized.append({"role": "user", "content": sanitize_user_prompt(fallback_prompt or "How are my hives?")})
    while normalized and normalized[0]["role"] != "user":
        normalized.pop(0)
    if not normalized:
        normalized.append({"role": "user", "content": "Hello"})
    return normalized


async def _call_anthropic(
    api_key: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
) -> Tuple[Optional[str], Optional[str]]:
    env_model = (os.environ.get("ANTHROPIC_MODEL") or "").strip()
    anthropic_models: List[str] = [env_model] if env_model else []
    for candidate_m in (
        "claude-sonnet-4-20250514",
        "claude-3-5-sonnet-latest",
        "claude-3-5-haiku-latest",
    ):
        if candidate_m not in anthropic_models:
            anthropic_models.append(candidate_m)

    claude_messages: List[Dict[str, Any]] = []
    for idx, msg in enumerate(messages):
        if idx == len(messages) - 1 and msg["role"] == "user" and image_base64:
            raw_b64 = image_base64.split(",", 1)[-1]
            claude_messages.append(
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": image_type or "image/jpeg",
                                "data": raw_b64,
                            },
                        },
                        {"type": "text", "text": msg["content"]},
                    ],
                }
            )
        else:
            claude_messages.append({"role": msg["role"], "content": msg["content"]})

    client = _get_http_client()
    for model in anthropic_models:
        if _is_model_marked_dead(f"anthropic:{model}"):
            continue
        try:
            res = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": DEFAULT_MAX_OUTPUT_TOKENS,
                    "system": system_prompt,
                    "messages": claude_messages,
                    "temperature": 0.2,
                },
            )
            if res.status_code == 200:
                data = res.json()
                parts = [b.get("text", "") for b in data.get("content", []) if isinstance(b, dict) and b.get("type") == "text"]
                text = "".join(parts).strip()
                if text:
                    return text, model
            else:
                if res.status_code in (400, 404):
                    _mark_model_dead(f"anthropic:{model}")
                logger.warning("Anthropic (%s) HTTP %s: %s", model, res.status_code, res.text[:240])
        except Exception as exc:
            logger.warning("Anthropic (%s) error: %s", model, exc)
    return None, None


DEFAULT_GEMINI_MODELS: Tuple[str, ...] = (
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
)


def _get_gemini_model_candidates() -> List[str]:
    env_model = (os.environ.get("GEMINI_MODEL") or "").strip()
    models: List[str] = []
    if env_model and not env_model.startswith(("gemini-1.5", "gemini-2.0")):
        models.append(env_model)
    for m in DEFAULT_GEMINI_MODELS:
        if m not in models:
            models.append(m)
    return [m for m in models if not _is_model_marked_dead(f"gemini:{m}")]


def _build_gemini_payload(
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
    audio_base64: Optional[str] = None,
    audio_type: Optional[str] = None,
) -> Dict[str, Any]:
    contents: List[Dict[str, Any]] = []
    for idx, msg in enumerate(messages):
        role = "model" if msg["role"] == "assistant" else "user"
        parts: List[Dict[str, Any]] = []
        if idx == len(messages) - 1 and role == "user":
            if image_base64:
                raw_b64 = image_base64.split(",", 1)[-1]
                parts.append(
                    {
                        "inlineData": {
                            "mimeType": image_type or "image/jpeg",
                            "data": raw_b64,
                        }
                    }
                )
            if audio_base64:
                raw_audio_b64 = audio_base64.split(",", 1)[-1]
                parts.append(
                    {
                        "inlineData": {
                            "mimeType": audio_type or "audio/webm",
                            "data": raw_audio_b64,
                        }
                    }
                )
        parts.append({"text": msg["content"]})
        contents.append({"role": role, "parts": parts})

    gen_cfg: Dict[str, Any] = {
        "temperature": 0.25,
        "maxOutputTokens": DEFAULT_MAX_OUTPUT_TOKENS,
    }
    # Disable hidden reasoning tokens on Gemini 2.5 flash models for fast chat TTFT
    if "2.5-flash" in model and not image_base64 and not audio_base64:
        gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

    return {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": gen_cfg,
    }


async def _call_gemini_native(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
    audio_base64: Optional[str] = None,
    audio_type: Optional[str] = None,
) -> Optional[str]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = _build_gemini_payload(
        model,
        system_prompt,
        messages,
        image_base64=image_base64,
        image_type=image_type,
        audio_base64=audio_base64,
        audio_type=audio_type,
    )
    client = _get_http_client()
    try:
        res = await client.post(
            url,
            params={"key": api_key},
            headers={"Content-Type": "application/json"},
            json=payload,
        )
        if res.status_code == 200:
            data = res.json()
            candidates = data.get("candidates") or []
            if candidates:
                c_parts = candidates[0].get("content", {}).get("parts") or []
                text = "".join(
                    p.get("text", "") for p in c_parts if isinstance(p, dict) and p.get("text")
                ).strip()
                if text:
                    return text
        else:
            if res.status_code in (400, 404):
                _mark_model_dead(f"gemini:{model}")
            logger.warning("Gemini native %s HTTP %s: %s", model, res.status_code, res.text[:240])
    except Exception as exc:
        logger.warning("Gemini native %s error: %s", model, exc)
    return None


async def _stream_gemini_native(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
    audio_base64: Optional[str] = None,
    audio_type: Optional[str] = None,
) -> AsyncIterator[str]:
    """True token-level SSE stream from Gemini `:streamGenerateContent?alt=sse`."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent"
    payload = _build_gemini_payload(
        model,
        system_prompt,
        messages,
        image_base64=image_base64,
        image_type=image_type,
        audio_base64=audio_base64,
        audio_type=audio_type,
    )
    client = _get_http_client()
    async with client.stream(
        "POST",
        url,
        params={"key": api_key, "alt": "sse"},
        headers={"Content-Type": "application/json"},
        json=payload,
    ) as res:
        if res.status_code != 200:
            body_preview = (await res.aread()).decode("utf-8", errors="ignore")[:240]
            if res.status_code in (400, 404):
                _mark_model_dead(f"gemini:{model}")
            logger.warning("Gemini stream %s HTTP %s: %s", model, res.status_code, body_preview)
            return
        async for line in res.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if not raw or raw == "[DONE]":
                continue
            try:
                data = json.loads(raw)
            except ValueError:
                logger.debug("Skipping malformed Gemini SSE JSON chunk")
                continue
            candidates = data.get("candidates") or []
            if not candidates:
                continue
            c_parts = candidates[0].get("content", {}).get("parts") or []
            for p in c_parts:
                if isinstance(p, dict) and p.get("text") and not p.get("thought"):
                    yield str(p["text"])


async def _stream_anthropic(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
) -> AsyncIterator[str]:
    """True token-level SSE stream from Anthropic Messages API."""
    claude_messages: List[Dict[str, Any]] = []
    for idx, msg in enumerate(messages):
        if idx == len(messages) - 1 and msg["role"] == "user" and image_base64:
            raw_b64 = image_base64.split(",", 1)[-1]
            claude_messages.append(
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": image_type or "image/jpeg",
                                "data": raw_b64,
                            },
                        },
                        {"type": "text", "text": msg["content"]},
                    ],
                }
            )
        else:
            claude_messages.append({"role": msg["role"], "content": msg["content"]})

    client = _get_http_client()
    async with client.stream(
        "POST",
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
        json={
            "model": model,
            "max_tokens": DEFAULT_MAX_OUTPUT_TOKENS,
            "system": system_prompt,
            "messages": claude_messages,
            "temperature": 0.2,
            "stream": True,
        },
    ) as res:
        if res.status_code != 200:
            body_preview = (await res.aread()).decode("utf-8", errors="ignore")[:240]
            if res.status_code in (400, 404):
                _mark_model_dead(f"anthropic:{model}")
            logger.warning("Anthropic stream (%s) HTTP %s: %s", model, res.status_code, body_preview)
            return
        async for line in res.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if not raw or raw == "[DONE]":
                continue
            try:
                evt = json.loads(raw)
            except ValueError:
                logger.debug("Skipping malformed SSE JSON event")
                continue
            if evt.get("type") == "content_block_delta":
                delta = evt.get("delta") or {}
                if delta.get("type") == "text_delta" and delta.get("text"):
                    yield str(delta["text"])


async def _stream_openai_compat(
    url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
) -> AsyncIterator[str]:
    """True token-level SSE stream from OpenAI-compatible chat completions."""
    client = _get_http_client()
    async with client.stream(
        "POST",
        url,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={
            "model": model,
            "messages": [{"role": "system", "content": system_prompt}, *messages],
            "temperature": 0.2,
            "max_tokens": DEFAULT_MAX_OUTPUT_TOKENS,
            "stream": True,
        },
    ) as res:
        if res.status_code != 200:
            body_preview = (await res.aread()).decode("utf-8", errors="ignore")[:240]
            logger.warning("OpenAI stream (%s) HTTP %s: %s", model, res.status_code, body_preview)
            return
        async for line in res.aiter_lines():
            if not line.startswith("data:"):
                continue
            raw = line[5:].strip()
            if not raw or raw == "[DONE]":
                continue
            try:
                evt = json.loads(raw)
            except ValueError:
                logger.debug("Skipping malformed SSE JSON event")
                continue
            choices = evt.get("choices") or []
            if choices:
                delta_text = (choices[0].get("delta") or {}).get("content")
                if delta_text:
                    yield str(delta_text)


async def _call_openai_compat(
    url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
) -> Optional[str]:
    client = _get_http_client()
    try:
        res = await client.post(
            url,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "messages": [{"role": "system", "content": system_prompt}, *messages],
                "temperature": 0.2,
                "max_tokens": DEFAULT_MAX_OUTPUT_TOKENS,
                "stream": False,
            },
        )
        if res.status_code == 200:
            choices = res.json().get("choices") or []
            if choices:
                text = (choices[0].get("message", {}).get("content") or "").strip()
                if text:
                    return text
        else:
            logger.warning("Provider %s HTTP %s: %s", model, res.status_code, res.text[:240])
    except Exception as exc:
        logger.warning("Provider %s error: %s", model, exc)
    return None


def generate_scoped_fallback_response(
    user_text: str,
    compact_ctx: Optional[Dict[str, Any]] = None,
) -> str:
    ctx = compact_ctx or {}
    user = ctx.get("user") or {}
    is_guest = bool(user.get("isGuest", True))
    user_name = user.get("name") or "Beekeeper"
    user_email = user.get("email") or ""
    hives = ctx.get("hives_sample") or []
    total_hives = int(user.get("totalHives") or ctx.get("hives_total") or len(hives))
    active_hives = int(user.get("activeHives") or 0)
    total_yield = float(user.get("totalYieldKg") or 0)
    total_batches = int(user.get("totalBatches") or ctx.get("harvests_total") or 0)
    apiaries = ctx.get("apiaries") or []
    harvests = ctx.get("harvests_recent") or []
    weather_map = ctx.get("weatherByApiary") or {}
    synced_devices = ctx.get("syncedDevices") or []
    lower = (user_text or "").lower()

    # Serve rich Lovable + BeeYield knowledge FIRST for general apiculture/science queries
    if not is_personal_account_query(user_text):
        knowledge_answer = build_knowledge_fallback_response(user_text, compact_ctx)
        if knowledge_answer:
            return knowledge_answer

    if is_guest:
        if not is_personal_account_query(user_text):
            knowledge_answer = build_knowledge_fallback_response(user_text, compact_ctx)
            if knowledge_answer:
                return knowledge_answer
        return (
            "### 🐝 Ceba AI — Apicultural Knowledge & Guest Preview\n\n"
            "No private account data is loaded in guest mode, but you can ask me about bee diseases "
            "(Varroa destructor, AFB, EFB, Nosema, CCD), 300+ honey varieties, 20,000+ bee species, "
            "pollination stocking rates, 45+ melliferous forage plants, hive types, waggle dance, or apitherapy. "
            "Sign in to also query your own apiaries, hives, harvest batches, live weather, and paired IoT devices."
        )

    if any(k in lower for k in ("weather", "outside", "forecast", "rain", "wind", "ambient", "flight viability", "can bees fly", "pressure", "barometric", "atm", "hpa", "vpd", "uv")):
        if weather_map:
            def _fmt_wx_pressure(w: Dict[str, Any]) -> str:
                p_atm = w.get("pressureAtm")
                p_hpa = w.get("pressureHpa") if w.get("pressureHpa") is not None else w.get("currentPressureHpa")
                if p_atm is not None and p_hpa is not None and isinstance(p_hpa, (int, float)) and p_hpa >= 50:
                    atm_lbl = f"{int(p_atm)} ({p_atm:.2f} atm)" if p_atm == int(p_atm) else f"{p_atm:.2f} atm"
                    return f"{atm_lbl} / {round(p_hpa)} hPa"
                if p_atm is not None:
                    return f"{int(p_atm) if p_atm == int(p_atm) else round(p_atm, 2)} atm"
                if p_hpa is not None:
                    return f"{p_hpa} hPa" if isinstance(p_hpa, (int, float)) and p_hpa >= 50 else f"{p_hpa}"
                return "N/A"

            rows = "\n".join(
                f"| **{w.get('apiaryName', 'Apiary')}** | {_fmt_metric(w.get('outsideTemp'), '°C')} "
                f"({_fmt_metric(w.get('todayMin'), '°C')}–{_fmt_metric(w.get('todayMax'), '°C')}) | "
                f"{_fmt_metric(w.get('outsideHumidity'), '%')} | {_fmt_metric(w.get('outsideWind'), ' km/h')} | "
                f"{_fmt_wx_pressure(w)} | {w.get('conditionText', 'N/A')} | **{str(w.get('flightViability', 'N/A')).upper()}** |"
                for w in weather_map.values()
                if isinstance(w, dict)
            )
            return (
                f"### 🌦️ Outside Weather & Foraging Viability — {user_name}\n\n"
                "| Apiary | Ambient Temp | Humidity | Wind | Pressure | Sky | Flight Viability |\n"
                "|:---|:---|:---|:---|:---|:---|:---|\n"
                f"{rows}\n\n"
                "**Safety Reminder**: Do not open hives for internal brood inspections when ambient temperature is below 12°C."
            )
        return f"### 🌦️ Outside Weather — {user_name}\n\nNo live weather readings are available yet. Add coordinates to an apiary in **Apiaries** to enable Open-Meteo weather and flight viability."

    if any(k in lower for k in ("sensor", "iot", "apisense", "telemetry", "device", "weight", "brood temp", "acoustic", "frequency", "hz", "battery", "reading")):
        if not synced_devices:
            return f"### 📡 IoT Sensor Telemetry — {user_name}\n\nNo paired Apisense or IoT sensor devices are currently reporting for your account."
        rows = "\n".join(
            f"| **{d.get('serial', 'N/A')}** | {d.get('hiveCode') or 'Unassigned'} | "
            f"{str(d.get('syncStatus') or 'unknown').upper()} | {_fmt_metric(d.get('batteryPct'), '%')} | "
            f"{_fmt_metric(d.get('broodTempC'), '°C')} | {_fmt_metric(d.get('internalHumidityPct'), '%')} | "
            f"{_fmt_metric(d.get('pressureAtm'), ' atm') if d.get('pressureAtm') is not None else _fmt_metric(d.get('pressureHpa'), ' hPa')} | "
            f"{_fmt_metric(d.get('hiveWeightKg'), ' kg')} | {_fmt_metric(d.get('acousticHz'), ' Hz')} |"
            for d in synced_devices
        )
        return (
            f"### 📡 IoT Sensor Telemetry — {user_name}\n\n"
            "| Device Serial | Linked Hive | Status | Battery | Brood Temp | Humidity | Pressure | Weight | Acoustic |\n"
            "|:---|:---|:---|:---|:---|:---|:---|:---|:---|\n"
            f"{rows}"
        )

    if any(k in lower for k in ("harvest", "batch", "honey yield", "total yield", "kg", "moisture", "extraction", "traceability")):
        if not harvests:
            return f"### 🍯 Harvest Records — {user_name}\n\n**Total Recorded Yield**: 0.0 kg (no harvest batches logged yet for {user_email or user_name})."
        rows = "\n".join(
            f"| **{h.get('batch_code') or 'N/A'}** | {h.get('harvest_date') or 'N/A'} | "
            f"**{_fmt_metric(h.get('quantity_kg'), ' kg')}** | {_fmt_metric(h.get('moisture_content_percent'), '%')} | "
            f"{h.get('nectar_source') or 'N/A'} | {h.get('honey_type') or 'Raw Honey'} |"
            for h in harvests
        )
        return (
            f"### 🍯 Harvest Records — {user_name}\n\n"
            f"**Total Recorded Yield**: **{total_yield:.1f} kg** across **{total_batches} batches** (showing {len(harvests)} most recent)\n\n"
            "| Batch Code | Date | Net Yield | Moisture | Floral Source | Honey Type |\n"
            "|:---|:---|:---|:---|:---|:---|\n"
            f"{rows}"
        )

    if total_hives > 0:
        rows = "\n".join(
            f"| **{h.get('hive_code') or 'N/A'}** | {h.get('apiary_name') or 'Primary Apiary'} | "
            f"{h.get('hive_type') or 'Langstroth'} | {h.get('status') or 'N/A'} | "
            f"{'Synced' if h.get('has_sensors') else 'Manual'} | {_fmt_metric(h.get('latest_temp'), '°C')} | "
            f"{_fmt_metric(h.get('latest_weight'), ' kg')} |"
            for h in hives
        )
        return (
            f"### 🐝 Apiary & Hive Summary — {user_name}\n\n"
            f"**Apiaries**: {len(apiaries)} | **Hives**: {total_hives} ({active_hives} active) | "
            f"**Recorded Harvests**: {total_yield:.1f} kg ({total_batches} batches) | **Paired Sensors**: {len(synced_devices)}\n\n"
            "| Hive Code | Apiary | Type | Status | Sensors | Brood Temp | Weight |\n"
            "|:---|:---|:---|:---|:---|:---|:---|\n"
            f"{rows}"
        )

    return (
        f"### 🐝 Ceba AI Workspace — {user_name}\n\n"
        f"**Apiaries**: {len(apiaries)} | **Hives**: {total_hives} | **Harvests**: {total_yield:.1f} kg | **Sensors**: {len(synced_devices)}\n\n"
        "Ask about your hives, harvests, local weather, or paired sensors."
    )


async def generate_beegpt_completion(
    body: Dict[str, Any],
    header_anthropic_key: Optional[str] = None,
    header_gemini_key: Optional[str] = None,
) -> Tuple[str, str]:
    raw_messages = body.get("messages") if isinstance(body.get("messages"), list) else []
    prompt_variant = str(body.get("promptVariant") or "")
    language = str(body.get("language") or "")
    raw_telemetry = body.get("telemetryContext") or body.get("telemetry_context") or {}
    image_base64 = body.get("imageBase64") if isinstance(body.get("imageBase64"), str) else None
    image_type = body.get("imageType") if isinstance(body.get("imageType"), str) else None
    audio_base64 = body.get("audioBase64") if isinstance(body.get("audioBase64"), str) else None
    audio_type = body.get("audioType") if isinstance(body.get("audioType"), str) else None

    if image_base64 and len(image_base64.encode("utf-8")) > MAX_IMAGE_BASE64_BYTES:
        image_base64 = None
    if audio_base64 and len(audio_base64.encode("utf-8")) > MAX_AUDIO_BASE64_BYTES:
        audio_base64 = None

    compact_ctx = compact_telemetry_context(raw_telemetry if isinstance(raw_telemetry, dict) else {})
    messages = _normalize_messages(raw_messages, str(body.get("prompt") or ""), has_compact_ctx=bool(compact_ctx))
    last_user_text = messages[-1]["content"]
    system_prompt = build_beegpt_system_prompt(
        compact_ctx, prompt_variant, user_query=last_user_text, language=language
    )

    anthropic_key = header_anthropic_key or os.environ.get("ANTHROPIC_API_KEY")
    gemini_keys: List[str] = []
    for candidate_key in (
        header_gemini_key,
        os.environ.get("GEMINI_API_KEY"),
        os.environ.get("GOOGLE_API_KEY"),
        os.environ.get("GEMINI_FALLBACK_API_KEY"),
    ):
        if _is_usable_key(candidate_key):
            cleaned_key = candidate_key.strip()
            if cleaned_key not in gemini_keys:
                gemini_keys.append(cleaned_key)
    openai_key = os.environ.get("OPENAI_API_KEY")

    # 1. Primary Engine: Google Gemini (native generateContent with image + audio multimodal support)
    if gemini_keys:
        gemini_candidates = _get_gemini_model_candidates()
        for g_key in gemini_keys:
            for g_model in gemini_candidates:
                text = await _call_gemini_native(
                    g_key,
                    g_model,
                    system_prompt,
                    messages,
                    image_base64=image_base64,
                    image_type=image_type,
                    audio_base64=audio_base64,
                    audio_type=audio_type,
                )
                if text:
                    return validate_and_sanitize_output(text, compact_ctx), f"gemini:{g_model}"

    # 2. Secondary Engine: Anthropic Claude
    if _is_usable_key(anthropic_key):
        text, a_model = await _call_anthropic(
            anthropic_key.strip(), system_prompt, messages, image_base64=image_base64, image_type=image_type
        )
        if text:
            return validate_and_sanitize_output(text, compact_ctx), f"anthropic:{a_model or 'claude'}"

    if _is_usable_key(openai_key):
        o_model = os.environ.get("OPENAI_MODEL") or "gpt-4o-mini"
        text = await _call_openai_compat(
            "https://api.openai.com/v1/chat/completions",
            openai_key.strip(),
            o_model,
            system_prompt,
            messages,
        )
        if text:
            return validate_and_sanitize_output(text, compact_ctx), f"openai:{o_model}"

    fallback = generate_scoped_fallback_response(messages[-1]["content"], compact_ctx)
    return validate_and_sanitize_output(fallback, compact_ctx), "fallback"


async def _sse_word_stream(text: str) -> AsyncIterator[str]:
    """Instant chunked SSE emitter for cached/fallback answers (zero artificial sleep)."""
    chunk_size = 180
    for i in range(0, len(text), chunk_size):
        piece = text[i : i + chunk_size]
        if piece:
            payload = json.dumps({"choices": [{"delta": {"content": piece}}]})
            yield f"data: {payload}\n\n"
    yield "data: [DONE]\n\n"


async def _stream_beegpt_sse(
    body: Dict[str, Any],
    header_anthropic_key: Optional[str] = None,
    header_gemini_key: Optional[str] = None,
) -> Tuple[AsyncIterator[str], str]:
    """
    True token-streaming pipeline:
      1. Instant cache hit (<50 ms) STRICTLY for guest, zero-private-context, text-only single-turn queries (P0-01).
      2. Live SSE token piping from Gemini -> Anthropic -> OpenAI with sliding-window stream sanitizer (P0-05).
      3. Accurate provider/model resolution on first emitted chunk before response headers are sent (P1-01).
      4. Cache writes strictly gated on clean stream completion (P1-02).
      5. Instant deterministic fallback if all upstream providers fail.
    """
    raw_messages = body.get("messages") if isinstance(body.get("messages"), list) else []
    prompt_variant = str(body.get("promptVariant") or "")
    language = str(body.get("language") or "")
    raw_telemetry = body.get("telemetryContext") or body.get("telemetry_context") or {}
    image_base64 = body.get("imageBase64") if isinstance(body.get("imageBase64"), str) else None
    image_type = body.get("imageType") if isinstance(body.get("imageType"), str) else None
    audio_base64 = body.get("audioBase64") if isinstance(body.get("audioBase64"), str) else None
    audio_type = body.get("audioType") if isinstance(body.get("audioType"), str) else None

    compact_ctx = compact_telemetry_context(raw_telemetry if isinstance(raw_telemetry, dict) else {})
    messages = _normalize_messages(raw_messages, str(body.get("prompt") or ""), has_compact_ctx=bool(compact_ctx))
    last_user_text = messages[-1]["content"]

    user_meta = compact_ctx.get("user") or {}
    is_guest = bool(user_meta.get("isGuest", True))
    has_live_context = _has_private_or_live_context(compact_ctx)

    # PRD-14 P0-01: Strictly forbid caching any authenticated, live-context, multimodal, or admin_ops query
    cacheable = (
        len(messages) == 1
        and is_guest
        and not has_live_context
        and not image_base64
        and not audio_base64
        and prompt_variant.strip().lower() != "admin_ops"
        and not is_personal_account_query(last_user_text)
    )
    cache_key = _general_cache_key(last_user_text, language, prompt_variant) if cacheable else ""
    if cacheable:
        cached = _get_cached_general_response(cache_key)
        if cached:
            cached_text, cached_provider = cached
            return _sse_word_stream(cached_text), f"cache:{cached_provider}"

    system_prompt = build_beegpt_system_prompt(
        compact_ctx, prompt_variant, user_query=last_user_text, language=language
    )

    anthropic_key = header_anthropic_key or os.environ.get("ANTHROPIC_API_KEY")
    gemini_keys: List[str] = []
    for candidate_key in (
        header_gemini_key,
        os.environ.get("GEMINI_API_KEY"),
        os.environ.get("GOOGLE_API_KEY"),
        os.environ.get("GEMINI_FALLBACK_API_KEY"),
    ):
        if _is_usable_key(candidate_key):
            cleaned_key = candidate_key.strip()
            if cleaned_key not in gemini_keys:
                gemini_keys.append(cleaned_key)
    openai_key = os.environ.get("OPENAI_API_KEY")

    async def _raw_provider_stream() -> AsyncIterator[Tuple[str, str]]:
        # Yields (sse_line, actual_provider_raw) so headers reflect the exact executing provider/model
        collected: List[str] = []

        # 1. Primary: Google Gemini true SSE stream (with image + audio inlineData)
        if gemini_keys:
            gemini_candidates = _get_gemini_model_candidates()
            for g_key in gemini_keys:
                for g_model in gemini_candidates:
                    emitted = False
                    stream_completed = False
                    sanitizer = _SlidingStreamSanitizer()
                    collected.clear()
                    provider_tag = f"gemini:{g_model}"
                    try:
                        async for piece in _stream_gemini_native(
                            g_key,
                            g_model,
                            system_prompt,
                            messages,
                            image_base64=image_base64,
                            image_type=image_type,
                            audio_base64=audio_base64,
                            audio_type=audio_type,
                        ):
                            clean = sanitizer.push(piece)
                            if clean:
                                emitted = True
                                collected.append(clean)
                                payload = json.dumps({"choices": [{"delta": {"content": clean}}]})
                                yield f"data: {payload}\n\n", provider_tag
                        tail = sanitizer.finalize()
                        if tail:
                            emitted = True
                            collected.append(tail)
                            payload = json.dumps({"choices": [{"delta": {"content": tail}}]})
                            yield f"data: {payload}\n\n", provider_tag
                        stream_completed = True
                    except Exception as exc:
                        logger.warning("Gemini stream %s failed: %s", g_model, exc)
                    if emitted:
                        full_text = "".join(collected).strip()
                        if compact_ctx:
                            is_faithful, num_issues, bio_issues = audit_beegpt_output_faithfulness(full_text, compact_ctx)
                            if not is_faithful:
                                logger.warning("beegpt_stream_faithfulness_violation (%s): %s", provider_tag, num_issues)
                            if bio_issues:
                                logger.warning("beegpt_stream_biosecurity_violation (%s): %s", provider_tag, bio_issues)
                        if cacheable and stream_completed:
                            _set_cached_general_response(cache_key, full_text, provider_tag)
                        yield "data: [DONE]\n\n", provider_tag
                        return

        # 2. Secondary: Anthropic Claude true SSE stream
        if _is_usable_key(anthropic_key):
            env_model = (os.environ.get("ANTHROPIC_MODEL") or "").strip()
            anthropic_models: List[str] = [env_model] if env_model else []
            for candidate_m in ("claude-sonnet-4-20250514", "claude-3-5-sonnet-latest", "claude-3-5-haiku-latest"):
                if candidate_m not in anthropic_models:
                    anthropic_models.append(candidate_m)
            for a_model in anthropic_models:
                if _is_model_marked_dead(f"anthropic:{a_model}"):
                    continue
                emitted = False
                stream_completed = False
                sanitizer = _SlidingStreamSanitizer()
                collected.clear()
                provider_tag = f"anthropic:{a_model}"
                try:
                    async for piece in _stream_anthropic(
                        anthropic_key.strip(),
                        a_model,
                        system_prompt,
                        messages,
                        image_base64=image_base64,
                        image_type=image_type,
                    ):
                        clean = sanitizer.push(piece)
                        if clean:
                            emitted = True
                            collected.append(clean)
                            payload = json.dumps({"choices": [{"delta": {"content": clean}}]})
                            yield f"data: {payload}\n\n", provider_tag
                    tail = sanitizer.finalize()
                    if tail:
                        emitted = True
                        collected.append(tail)
                        payload = json.dumps({"choices": [{"delta": {"content": tail}}]})
                        yield f"data: {payload}\n\n", provider_tag
                    stream_completed = True
                except Exception as exc:
                    logger.warning("Anthropic stream %s failed: %s", a_model, exc)
                if emitted:
                    full_text = "".join(collected).strip()
                    if cacheable and stream_completed:
                        _set_cached_general_response(cache_key, full_text, provider_tag)
                    yield "data: [DONE]\n\n", provider_tag
                    return

        # 3. Tertiary: OpenAI true SSE stream
        if _is_usable_key(openai_key):
            o_model = os.environ.get("OPENAI_MODEL") or "gpt-4o-mini"
            emitted = False
            stream_completed = False
            sanitizer = _SlidingStreamSanitizer()
            collected.clear()
            provider_tag = f"openai:{o_model}"
            try:
                async for piece in _stream_openai_compat(
                    "https://api.openai.com/v1/chat/completions",
                    openai_key.strip(),
                    o_model,
                    system_prompt,
                    messages,
                ):
                    clean = sanitizer.push(piece)
                    if clean:
                        emitted = True
                        collected.append(clean)
                        payload = json.dumps({"choices": [{"delta": {"content": clean}}]})
                        yield f"data: {payload}\n\n", provider_tag
                tail = sanitizer.finalize()
                if tail:
                    emitted = True
                    collected.append(tail)
                    payload = json.dumps({"choices": [{"delta": {"content": tail}}]})
                    yield f"data: {payload}\n\n", provider_tag
                stream_completed = True
            except Exception as exc:
                logger.warning("OpenAI stream %s failed: %s", o_model, exc)
            if emitted:
                full_text = "".join(collected).strip()
                if cacheable and stream_completed:
                    _set_cached_general_response(cache_key, full_text, provider_tag)
                yield "data: [DONE]\n\n", provider_tag
                return

        # 4. Deterministic scoped fallback
        fallback = validate_and_sanitize_output(
            generate_scoped_fallback_response(last_user_text, compact_ctx),
            compact_ctx,
        )
        async for chunk in _sse_word_stream(fallback):
            yield chunk, "fallback"

    # Peek the very first emitted chunk so X-Ceba-Provider / X-Ceba-Model headers match the real executing provider (P1-01)
    raw_iter = _raw_provider_stream()
    first_chunk: Optional[str] = None
    resolved_provider = "fallback"
    try:
        first_chunk, resolved_provider = await raw_iter.__anext__()
    except StopAsyncIteration:
        first_chunk = "data: [DONE]\n\n"
        resolved_provider = "fallback"

    async def _token_generator() -> AsyncIterator[str]:
        if first_chunk is not None:
            yield first_chunk
        async for chunk, _ in raw_iter:
            yield chunk

    return _token_generator(), resolved_provider


def _client_ip_from_request(request: Request) -> str:
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        return xff.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def handle_beegpt_request(request: Request) -> Response:
    cors = _beegpt_cors(request)

    # PRD-14 P0-05: Per-IP sliding-window rate limiting
    client_ip = _client_ip_from_request(request)
    if not check_rate_limit(f"beegpt:{client_ip}", max_requests=30, window_seconds=60):
        return JSONResponse(
            status_code=429,
            content={"error": "Rate limit exceeded. Please wait before sending more messages."},
            headers=cors,
        )

    body: Dict[str, Any] = {}
    if request.method == "POST":
        try:
            parsed = await request.json()
            if isinstance(parsed, dict):
                body = parsed
        except Exception:
            body = {}
    else:
        # PRD-14 P0-05: Reject telemetryContext and media payloads on GET requests
        body = {
            k: v
            for k, v in request.query_params.items()
            if k not in ("telemetryContext", "telemetry_context", "imageBase64", "audioBase64")
        }

    # PRD-14 P0-05: Enforce base64 size caps on attached image / audio payloads
    raw_img = body.get("imageBase64")
    if isinstance(raw_img, str) and len(raw_img.encode("utf-8")) > MAX_IMAGE_BASE64_BYTES:
        return JSONResponse(
            status_code=413,
            content={"error": "Attached image exceeds maximum allowed size (4 MB)."},
            headers=cors,
        )
    raw_aud = body.get("audioBase64")
    if isinstance(raw_aud, str) and len(raw_aud.encode("utf-8")) > MAX_AUDIO_BASE64_BYTES:
        return JSONResponse(
            status_code=413,
            content={"error": "Attached audio exceeds maximum allowed size (6 MB)."},
            headers=cors,
        )

    # PRD-14 P0-05 & P0-11: Server-side Bearer JWT identity verification
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    has_bearer = auth_header.lower().startswith("bearer ") and bool(auth_header[7:].strip())
    verified_user: Optional[Dict[str, Any]] = None
    is_verified_admin = False
    is_verified_founder = False

    if has_bearer:
        user_data, auth_err = await require_verified_user(request)
        if auth_err is not None or not isinstance(user_data, dict):
            log_security_audit_event(
                "beegpt_auth_failed",
                ip=client_ip,
                metadata={"surface": "beegpt"},
            )
            return JSONResponse(
                status_code=401,
                content={"error": "Invalid or expired authentication token."},
                headers=cors,
            )
        verified_user = user_data
        uid = str(user_data.get("id") or "").strip()
        v_email = str(user_data.get("email") or "").strip().lower()
        is_verified_founder = (uid in _FOUNDER_USER_IDS) or (v_email in _FOUNDER_VERIFIED_EMAILS)
        is_verified_admin = _is_admin_user_payload(user_data)
    else:
        # PRD #3 Security Guardrail: stricter rate limit for unauthenticated guest sandbox (10 req / 10 min)
        # and block server-side multimodal image/audio inference without authentication.
        if not check_rate_limit(f"beegpt_guest:{client_ip}", max_requests=10, window_seconds=600):
            return JSONResponse(
                status_code=429,
                content={"error": "Free sandbox limit reached for now. Sign in or continue on WhatsApp for unlimited Ceba AI."},
                headers=cors,
            )
        if raw_img or raw_aud:
            return JSONResponse(
                status_code=401,
                content={"error": "Sign in or send media via WhatsApp for cloud vision/audio analysis. Use the browser optical/acoustic sandbox offline free."},
                headers=cors,
            )

    raw_telemetry = body.get("telemetryContext") or body.get("telemetry_context")
    has_private_telemetry = False
    if isinstance(raw_telemetry, dict):
        tel_user = raw_telemetry.get("user") if isinstance(raw_telemetry.get("user"), dict) else {}
        try:
            _th = float(tel_user.get("totalHives") or 0)
        except (TypeError, ValueError):
            _th = 0.0
        try:
            _tb = float(tel_user.get("totalBatches") or 0)
        except (TypeError, ValueError):
            _tb = 0.0
        has_private_telemetry = bool(
            raw_telemetry.get("adminPulse")
            or _th > 0
            or _tb > 0
            or any(
                bool(raw_telemetry.get(k))
                for k in (
                    "apiaries",
                    "hives",
                    "harvests",
                    "weatherByApiary",
                    "syncedDevices",
                    "forageZones",
                    "sensorDeltas",
                    "anomalies",
                    "bloomPhenology",
                    "pollinationScenario",
                    "beeVisionReport",
                    "beeSoundReport",
                    "dailyTrainedProfile",
                    "healthGate",
                    "userDailyReports",
                    "userHourlyDataPoints",
                    "recentSoundAnalyses",
                    "recentVisionAnalyses",
                    "recentInspections",
                    "memories",
                    "recentNotes",
                    "pendingTasks",
                )
            )
        )

    prompt_variant = str(body.get("promptVariant") or "").strip().lower()
    if verified_user is not None and not is_verified_admin:
        has_beeyield = await user_has_beeyield_access(verified_user)
        if not has_beeyield:
            if prompt_variant == "admin_ops" or has_private_telemetry:
                log_security_audit_event(
                    "beeyield_access_denied",
                    user_id=str(verified_user.get("id") or "") or None,
                    ip=client_ip,
                    metadata={"surface": "beegpt", "prompt_variant": prompt_variant},
                )
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": "BeeYield dashboard account required",
                        "code": "BEEYIELD_ACCESS_REQUIRED",
                    },
                    headers=cors,
                )
            # Safe public knowledge Q&A for authenticated non-BeeYield (e.g. Shop) users:
            # strip any client telemetryContext so request runs strictly in guest Q&A mode.
            body.pop("telemetryContext", None)
            body.pop("telemetry_context", None)
            raw_telemetry = None

    if prompt_variant == "admin_ops" and not is_verified_admin:
        return JSONResponse(
            status_code=403,
            content={"error": "Authenticated admin session required for admin operations copilot."},
            headers=cors,
        )

    # Sanitize client-supplied telemetryContext identity flags server-side (never trust client isTimothy or adminPulse)
    if isinstance(raw_telemetry, dict):
        sanitized_tel = dict(raw_telemetry)
        if not is_verified_admin:
            sanitized_tel.pop("adminPulse", None)
        raw_user = sanitized_tel.get("user") if isinstance(sanitized_tel.get("user"), dict) else {}
        sanitized_user = dict(raw_user)
        if verified_user is not None:
            sanitized_user["id"] = str(verified_user.get("id") or sanitized_user.get("id") or "")
            sanitized_user["email"] = verified_user.get("email") or sanitized_user.get("email")
            sanitized_user["isGuest"] = False
            sanitized_user["isTimothy"] = is_verified_founder
        else:
            # Unauthenticated request: force guest mode and strip spoofable identity/admin/telemetry keys
            for _priv_key in (
                "id",
                "email",
                "isTimothy",
                "adminPulse",
                "totalHives",
                "totalYieldKg",
                "totalBatches",
            ):
                sanitized_user.pop(_priv_key, None)
            sanitized_tel.pop("adminPulse", None)
            sanitized_user["isTimothy"] = False
            sanitized_user["isGuest"] = True
        sanitized_tel["user"] = sanitized_user
        body["telemetryContext"] = sanitized_tel
        body.pop("telemetry_context", None)

    stream, provider_raw = await _stream_beegpt_sse(
        body=body,
        header_anthropic_key=request.headers.get("x-anthropic-key"),
        header_gemini_key=request.headers.get("x-gemini-key"),
    )
    provider, _, model_name = provider_raw.partition(":")
    headers = {
        **cors,
        "X-Ceba-Provider": provider,
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
    }
    if model_name:
        headers["X-Ceba-Model"] = model_name
    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        headers=headers,
    )


def handle_beegpt_options(request: Optional[Request] = None) -> Response:
    return Response(status_code=200, headers=_beegpt_cors(request))
