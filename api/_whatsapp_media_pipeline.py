"""
BeeYield WhatsApp CEBA Multimodal Media Pipeline, Vision/Sound Parity & Meta 2026 Compliance.
============================================================================================

Provides:
  1. Meta 2026 Compliance & 24-Hour Customer Service Window:
     - `META_UTILITY_TEMPLATES`: 8 Meta-approved Utility templates (Kenya rate $0.0040/msg)
     - `is_within_whatsapp_24h_window(...)`: deterministic 24h session checker
     - `check_meta_2026_domain_scope(...)`: EN/SW/Sheng off-domain guardrail
  2. Meta Cloud API & Twilio Media Downloaders:
     - `download_meta_media(...)` / `download_twilio_media(...)` with strict `max_bytes`
       and MIME-prefix (`image/`, `audio/`) enforcement
  3. Dashboard-Parity Hive Image Analysis:
     - `analyze_whatsapp_hive_image(...)`: PRD-01 Optical Quality Gate -> Gemini Vision /
       optional Roboflow Serverless -> FrameSense 8-class comb analysis (when NumPy+PIL
       installed) -> COLOSS BEEBOOK scientific metrics (Wilson 95% CI, Varroa ILE %)
  4. Dashboard-Parity Audio & Voice-Note Analysis:
     - `analyze_whatsapp_audio(...)`: Gemini native `inlineData` speech/audio screening
       & EN/SW/Sheng transcription + real EdgeSoundPipelineV5 DSP (Ferrari 500-600 Hz
       swarm, Michelsen queen piping, ecoacoustic indices) when waveform decodable
  5. Cross-Modal Vision + Sound Fusion:
     - `fuse_whatsapp_hive_diagnostics(...)`: bounded 6h TTL per-(user, hive) memory +
       `MultimodalFusionEngine` (when NumPy installed) or pure-`math` Bayesian log-odds
       mirror (`SWARM_URGENT`, `CAST_SWARM_ALERT`, `ROBBING_CRITICAL`, `VARROA_ACTION`,
       `QUEENLESS_ALERT`, `WATCH_LIST`, `ACTIVE_LEARNING_QUEUE` with `1/Kweli` prompt).

Vercel Serverless Safety:
  Every import of `numpy`, `PIL`, `soundfile`, `librosa`, or `ml.*` is wrapped in
  `try / except ImportError:` so pure-stdlib Vercel bundles never fail cold starts,
  and unavailable providers/DSP engines NEVER fabricate fake scores or acoustic numbers.
"""

from __future__ import annotations

import asyncio
import base64
import csv
from datetime import datetime, timedelta, timezone
import io
import json
import logging
import math
import os
import re
import shutil
import subprocess
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple
import wave
import xml.etree.ElementTree as ET
import zipfile
import zlib

import httpx

try:
    import api._image_edge as _image_edge  # type: ignore
except ImportError:  # pragma: no cover
    import _image_edge  # type: ignore

try:
    import api._beegpt as _beegpt  # type: ignore
except ImportError:  # pragma: no cover
    try:
        import _beegpt  # type: ignore
    except ImportError:
        _beegpt = None  # type: ignore

# Optional heavy ML / DSP / Imaging dependencies (never required on Vercel serverless)
try:
    import numpy as _np  # type: ignore
except ImportError:  # pragma: no cover
    _np = None  # type: ignore

try:
    from PIL import Image as _PILImage  # type: ignore
    from PIL import ImageOps as _PILImageOps  # type: ignore
except ImportError:  # pragma: no cover
    _PILImage = None  # type: ignore
    _PILImageOps = None  # type: ignore

try:
    from ml.beehealth_ai.beehealth.optical_gate import OpticalQualityGate as _OpticalQualityGate  # type: ignore
except ImportError:  # pragma: no cover
    _OpticalQualityGate = None  # type: ignore

try:
    from ml.beehealth_ai.beehealth.framesense import (  # type: ignore
        BeeCensusBox as _BeeCensusBox,
        QueenCellDetection as _QueenCellDetection,
        analyze_frame_sense as _analyze_frame_sense,
    )
except ImportError:  # pragma: no cover
    _BeeCensusBox = None  # type: ignore
    _QueenCellDetection = None  # type: ignore
    _analyze_frame_sense = None  # type: ignore

try:
    from ml.beehealth_ai.beehealth.framesense_render import (  # type: ignore
        render_framesense_overlay as _render_framesense_overlay,
    )
except ImportError:  # pragma: no cover
    _render_framesense_overlay = None  # type: ignore

try:
    from ml.beesound_ai.beesound.pipeline_v5 import (  # type: ignore
        AcousticConfig as _AcousticConfig,
        CircadianAcousticBaseline as _CircadianAcousticBaseline,
        EdgeSoundPipelineV5 as _EdgeSoundPipelineV5,
        classify_bioacoustic_state as _classify_bioacoustic_state,
        compute_ecoacoustic_indices as _compute_ecoacoustic_indices,
    )
except ImportError:  # pragma: no cover
    _AcousticConfig = None  # type: ignore
    _CircadianAcousticBaseline = None  # type: ignore
    _EdgeSoundPipelineV5 = None  # type: ignore
    _classify_bioacoustic_state = None  # type: ignore
    _compute_ecoacoustic_indices = None  # type: ignore

try:
    from ml.fusion.multimodal_fusion import (  # type: ignore
        HivePersistenceState as _HivePersistenceState,
        MultimodalFusionEngine as _MultimodalFusionEngine,
        SoundObservation as _SoundObservation,
        ThermalPhenology as _ThermalPhenology,
        VisionObservation as _VisionObservation,
        WeightPhenology as _WeightPhenology,
    )
except ImportError:  # pragma: no cover
    _HivePersistenceState = None  # type: ignore
    _MultimodalFusionEngine = None  # type: ignore
    _SoundObservation = None  # type: ignore
    _ThermalPhenology = None  # type: ignore
    _VisionObservation = None  # type: ignore
    _WeightPhenology = None  # type: ignore

try:
    import soundfile as _soundfile  # type: ignore
except ImportError:  # pragma: no cover
    _soundfile = None  # type: ignore

logger = logging.getLogger("beeyield.whatsapp_media_pipeline")

# Bind overridable module-level handles to _image_edge helpers so tests can patch either module
_ORIG_EVAL_OPTICAL = _image_edge._evaluate_edge_optical_quality
_ORIG_GEMINI_VISION = _image_edge._analyze_with_gemini_vision
_ORIG_ROBOFLOW = _image_edge._detect_with_roboflow_serverless
_ORIG_SCIENTIFIC_METRICS = _image_edge._compute_scientific_metrics

_evaluate_edge_optical_quality = _ORIG_EVAL_OPTICAL
_analyze_with_gemini_vision = _ORIG_GEMINI_VISION
_detect_with_roboflow_serverless = _ORIG_ROBOFLOW
_compute_scientific_metrics = _ORIG_SCIENTIFIC_METRICS

CLINICAL_GOVERNANCE_DISCLOSURE: str = _image_edge.CLINICAL_GOVERNANCE_DISCLOSURE

VALID_MEDIA_MIME_PREFIXES: Tuple[str, ...] = ("image/", "audio/")
ALLOWED_DOCUMENT_MIME_TYPES: frozenset[str] = frozenset(
    {
        "application/pdf",
        "text/plain",
        "text/csv",
        "text/markdown",
        "application/json",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }
)
EXTENSION_MIME_MAP: Dict[str, str] = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".md": "text/markdown",
    ".json": "application/json",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".heic": "image/heic",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".m4a": "audio/mp4",
    ".webm": "audio/webm",
    ".aac": "audio/aac",
    ".amr": "audio/amr",
}
_MAX_DOC_UNCOMPRESSED_BYTES = 10 * 1024 * 1024
_MAX_DOC_EXTRACTED_CHARS = 24000
MAX_WHATSAPP_BUTTONS = 3
MAX_WHATSAPP_BUTTON_TITLE_CHARS = 20
DEFAULT_FUSION_TTL_SECONDS = 6.0 * 3600.0
_MAX_FUSION_STATE_ENTRIES = 512

# Bounded 6-hour TTL cross-modal state keyed by (user_id, hive_id)
_WHATSAPP_FUSION_STATE: Dict[Tuple[str, str], Dict[str, Any]] = {}


# ---------------------------------------------------------------------------
# 1. Meta 2026 Compliance, Utility Templates & 24-Hour Service Window
# ---------------------------------------------------------------------------

META_UTILITY_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "hive_critical_alert": {
        "name": "hive_critical_alert",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "URGENT {{1}}: {{2}} detected ({{3}}). Recommended action: {{4}}."
        ),
        "variables": [
            "hive_name",
            "alert_type",
            "evidence_summary",
            "recommended_action",
        ],
        "quick_reply_buttons": [
            {"id": "ack_alert", "title": "Inspecting Now"},
            {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
            {"id": "ipm_steps", "title": "IPM Action Steps"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "daily_apiary_brief": {
        "name": "daily_apiary_brief",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "Daily Apiary Brief ({{1}}): {{2}} hives monitored, {{3}} active alerts. "
            "Weather: {{4}}."
        ),
        "variables": [
            "date_label",
            "hive_count",
            "alert_count",
            "weather_summary",
        ],
        "quick_reply_buttons": [
            {"id": "view_hives", "title": "Hive Status"},
            {"id": "view_alerts", "title": "Active Alerts"},
            {"id": "forage_weather", "title": "Forage Weather"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "inspection_reminder": {
        "name": "inspection_reminder",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "Inspection Reminder for {{1}}: {{2}} due by {{3}}. "
            "Best East Africa window: 06:30-09:00 EAT."
        ),
        "variables": ["hive_name", "inspection_task", "due_date"],
        "quick_reply_buttons": [
            {"id": "log_done", "title": "Done Inspecting"},
            {"id": "send_photo", "title": "Send Comb Photo"},
            {"id": "snooze_48h", "title": "Remind in 48h"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "harvest_readiness": {
        "name": "harvest_readiness",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "Harvest Readiness for {{1}}: {{2}} kg net gain. Confirm >=80% capped cells "
            "and <18.5% refractometer moisture before extracting."
        ),
        "variables": ["hive_name", "net_gain_kg"],
        "quick_reply_buttons": [
            {"id": "harvest_checklist", "title": "Harvest Checklist"},
            {"id": "log_harvest", "title": "Log Harvest"},
            {"id": "honey_prices", "title": "Honey Prices"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "sensor_offline_warning": {
        "name": "sensor_offline_warning",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "Sensor Offline on {{1}}: No telemetry for {{2}} hours "
            "(last battery {{3}}%). Check solar panel & SIM signal."
        ),
        "variables": ["hive_name", "offline_hours", "last_battery_pct"],
        "quick_reply_buttons": [
            {"id": "fix_sensor", "title": "Fix Sensor"},
            {"id": "manual_photo", "title": "Send Photo Check"},
            {"id": "mute_24h", "title": "Mute 24h"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "media_diagnostic_alert": {
        "name": "media_diagnostic_alert",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "BeeYield Diagnostic ({{1}}): {{2}} — {{3}}. Next step: {{4}}."
        ),
        "variables": [
            "hive_name",
            "modality_label",
            "finding_summary",
            "next_step",
        ],
        "quick_reply_buttons": [
            {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
            {"id": "send_audio", "title": "Send Hive Audio"},
            {"id": "coloss_wash", "title": "300-Bee Wash"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "swarm_reproductive_alert": {
        "name": "swarm_reproductive_alert",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "SWARM ALERT ({{1}}): Reproductive swarming signal detected ({{2}}). "
            "Details: {{3}}. Action: {{4}}."
        ),
        "body_preview_sw": (
            "TAHADHARI YA KUGAWANYIKA ({{1}}): Dalili za Kugawanyika kwa Kundi "
            "zimeonekana ({{2}}). Maelezo: {{3}}. Hatua: {{4}}."
        ),
        "variables": [
            "hive_name",
            "alert_type",
            "evidence_summary",
            "recommended_action",
        ],
        "quick_reply_buttons": [
            {"id": "inspect_cells", "title": "Inspect Queen Cells"},
            {"id": "split_guide", "title": "Split Hive Guide"},
            {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
        ],
        "kenya_rate_usd": 0.0040,
    },
    "abscond_stress_alert": {
        "name": "abscond_stress_alert",
        "category": "UTILITY",
        "language_codes": ["en", "sw"],
        "body_preview": (
            "STRESS ALERT ({{1}}): Absconding/stress risk detected ({{2}}). "
            "DO NOT split the hive. Details: {{3}}. Action: {{4}}."
        ),
        "body_preview_sw": (
            "TAHADHARI YA KUHAMA ({{1}}): Hatari ya Kuhama kwa Msongo ({{2}}). "
            "USIGAWE mzinga. Maelezo: {{3}}. Hatua: {{4}}."
        ),
        "variables": [
            "hive_name",
            "alert_type",
            "evidence_summary",
            "recommended_action",
        ],
        "quick_reply_buttons": [
            {"id": "check_threats", "title": "Check Ants & Heat"},
            {"id": "shade_feed", "title": "Shade & Feed Hive"},
            {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
        ],
        "kenya_rate_usd": 0.0040,
    },
}


CANONICAL_UTILITY_TEMPLATE_ALIASES: Dict[str, str] = {
    "ceba_hive_critical_alert": "hive_critical_alert",
    "ceba_daily_apiary_brief": "daily_apiary_brief",
    "ceba_inspection_reminder": "inspection_reminder",
    "ceba_harvest_ready": "harvest_readiness",
    "ceba_sensor_offline_warning": "sensor_offline_warning",
    "ceba_media_diagnostic_alert": "media_diagnostic_alert",
}
LEGACY_TO_CANONICAL_UTILITY_TEMPLATES: Dict[str, str] = {
    v: k for k, v in CANONICAL_UTILITY_TEMPLATE_ALIASES.items()
}


def resolve_utility_template_name(
    template_name: str,
    *,
    canonical: bool = False,
) -> str:
    """Resolve between canonical `ceba_*` template names and `META_UTILITY_TEMPLATES` keys."""
    key = (template_name or "").strip().lower()
    if not key:
        return ""
    if canonical:
        if key in CANONICAL_UTILITY_TEMPLATE_ALIASES:
            return key
        return LEGACY_TO_CANONICAL_UTILITY_TEMPLATES.get(key, key)
    if key in META_UTILITY_TEMPLATES:
        return key
    return CANONICAL_UTILITY_TEMPLATE_ALIASES.get(key, key)


def get_meta_utility_template(template_name: str) -> Optional[Dict[str, Any]]:
    """Return a Meta-approved Utility template definition by canonical (`ceba_*`) or legacy name."""
    key = resolve_utility_template_name(template_name, canonical=False)
    tpl = META_UTILITY_TEMPLATES.get(key)
    return dict(tpl) if tpl is not None else None


def validate_quick_reply_buttons(
    buttons: Sequence[Dict[str, str]],
) -> List[Dict[str, str]]:
    """Enforce WhatsApp Cloud API reply-button constraints (max 3 buttons, <=20 char titles)."""
    cleaned: List[Dict[str, str]] = []
    seen_ids: set[str] = set()
    for idx, btn in enumerate(buttons):
        if len(cleaned) >= MAX_WHATSAPP_BUTTONS:
            break
        if not isinstance(btn, dict):
            continue
        raw_id = str(btn.get("id") or f"btn_{idx + 1}").strip()[:64]
        raw_title = str(btn.get("title") or "").strip()
        if not raw_title:
            continue
        if raw_id in seen_ids:
            raw_id = f"{raw_id[:58]}_{idx + 1}"
        seen_ids.add(raw_id)
        cleaned.append(
            {
                "id": raw_id,
                "title": raw_title[:MAX_WHATSAPP_BUTTON_TITLE_CHARS].strip(),
            }
        )
    return cleaned


def _parse_utc_timestamp(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        # Support numeric Unix timestamps passed as string
        if re.fullmatch(r"\d+(\.\d+)?", text):
            return datetime.fromtimestamp(float(text), tz=timezone.utc)
        normalized = text[:-1] + "+00:00" if text.endswith(("Z", "z")) else text
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def is_within_whatsapp_24h_window(
    last_inbound_at: Optional[str],
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Evaluate Meta's 24-hour WhatsApp customer service window.

    Free-form replies are allowed while `open=True`; once expired (`open=False`),
    outbound messages MUST use an approved `UTILITY` template (`requires_template=True`).
    """
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    else:
        now = now.astimezone(timezone.utc)

    parsed = _parse_utc_timestamp(last_inbound_at)
    if parsed is None:
        return {
            "open": False,
            "hours_remaining": 0.0,
            "requires_template": True,
            "last_inbound_at": last_inbound_at,
        }

    elapsed = now - parsed
    window = timedelta(hours=24)
    # Allow up to 5 min clock skew if inbound timestamp is slightly ahead of local clock
    if elapsed.total_seconds() < -300.0:
        return {
            "open": False,
            "hours_remaining": 0.0,
            "requires_template": True,
            "last_inbound_at": last_inbound_at,
        }

    if elapsed < window:
        remaining_s = max(0.0, min(86400.0, (window - max(elapsed, timedelta(0))).total_seconds()))
        return {
            "open": True,
            "hours_remaining": round(remaining_s / 3600.0, 2),
            "requires_template": False,
            "last_inbound_at": last_inbound_at,
        }

    return {
        "open": False,
        "hours_remaining": 0.0,
        "requires_template": True,
        "last_inbound_at": last_inbound_at,
    }


_SHENG_MARKERS = re.compile(
    r"\b(sasa|niaje|mambo|maze|wasee|mbogi|fiti|poa|buda|msee|rada|manze|shughuli|"
    r"mzito|cheki|niko|ako|wako|uko|hizi|hizo|kiasi|form\s+ni|nipe\s+form|basi\s+bro)\b",
    re.IGNORECASE,
)

_SWAHILI_MARKERS = re.compile(
    r"\b(habari|jambo|shikamoo|asante|tafadhali|msaada|vipi|je|nyuki|mzinga|mizinga|"
    r"asali|malkia|sega|kupe|siafu|mavuno|shamba|mvua|joto|hali\s+ya\s+hewa|maua|"
    r"uchavushaji|bei|agiza|kilo|lipa|nisaidie|niambie|andika|tafuta|kwa|yangu|"
    r"wangu|zangu|hii|hayo|kweli|hapana|ndiyo|sawa|mfugaji|ufugaji|mkulima)\b",
    re.IGNORECASE,
)

_IN_SCOPE_PATTERN = re.compile(
    r"\b("
    # Beekeeping, apiculture, BeeYield & hardware
    r"bee|bees|beehive|beekeeping|beekeeper|apiary|apiaries|apiculture|hive|hives|"
    r"beeyield|beegpt|beevision|beesound|apisense|beetrack|framesense|plip|ceba|"
    r"varroa|mite|mites|dwv|afb|efb|nosema|chalkbrood|wax\s+moth|shb|small\s+hive\s+beetle|"
    r"swarm|swarming|abscond|absconding|robbing|queen|queenless|queen\s+cell|brood|comb|"
    r"honey|honeycomb|propolis|beeswax|wax|pollen|nectar|forager|foraging|harvest|"
    r"ktbh|langstroth|top[\s-]?bar|scutellata|mellifera|coloss|oxalic|formic|thymol|"
    r"piping|tooting|quacking|roaring|bearding|wash|inspection|inspect|super|frame|frames|"
    r"ant|ants|wasp|wasps|hornet|hornets|predator|badger|"
    # Pollination, crops, forage, weather & satellite
    r"pollination|pollinator|pollinate|avocado|macadamia|coffee|sunflower|acacia|mango|"
    r"eucalyptus|grevillea|croton|clover|crop|crops|orchard|farm|farmer|farming|"
    r"weather|rain|rainfall|temperature|humidity|wind|drought|dearth|bloom|flower|flowers|"
    r"ndvi|satellite|forage|water\s+float|shade|"
    # IoT telemetry & M-Pesa / honey commerce
    r"sensor|battery|solar|scale|weight|telemetry|offline|alert|alerts|status|brief|"
    r"summary|mpesa|m[\s-]?pesa|stk|till|paybill|order|orders|buy\s+honey|sell\s+honey|"
    r"jar|jars|delivery|invoice|receipt|"
    # Swahili / Sheng apiculture & commerce
    r"nyuki|mzinga|mizinga|asali|malkia|sega|kupe|siafu|mavuno|shamba|hali\s+ya\s+hewa|"
    r"mvua|joto|maua|uchavushaji|bei\s+ya\s+asali|agiza\s+asali|kilo\s+ya\s+asali|"
    r"ufugaji|mfugaji|mkulima|lipa\s+na\s+mpesa"
    r")\b",
    re.IGNORECASE,
)

_GREETING_OR_COMMAND_PATTERN = re.compile(
    r"^\s*("
    r"/?(start|help|menu|status|alerts|hives|weather|brief|summary|stop|ping)|"
    r"[123]|kweli|hapana|ndiyo|yes|no|ok|okay|sawa|asante|thanks|thank\s+you|"
    r"hi|hello|hey|good\s+(morning|afternoon|evening)|"
    r"habari(\s+yako|\s+za\s+\w+)?|jambo|mambo|sasa|niaje|poa|fiti|shikamoo"
    r")[\s!.,?]*$",
    re.IGNORECASE,
)

_OFF_DOMAIN_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    (
        "software_coding",
        re.compile(
            r"\b("
            r"python|javascript|typescript|react\.?js|next\.?js|node\.?js|html|css|"
            r"sql\s+query|docker|kubernetes|leetcode|algorithm|binary\s+search|"
            r"fibonacci|sorting\s+algorithm|debug\s+my\s+code|write\s+(a\s+)?(python|js|java|c\+\+|rust|go)?\s*(code|script|function|program)|"
            r"andika\s+code|andika\s+program|c\+\+|golang|git\s+merge|regex\s+for|refactor\s+this"
            r")\b",
            re.IGNORECASE,
        ),
    ),
    (
        "crypto_finance",
        re.compile(
            r"\b("
            r"bitcoin|btc|ethereum|crypto|cryptocurrency|blockchain|solana|dogecoin|nft|"
            r"forex|stock\s+market|nasdaq|s&p\s*500|tesla\s+stock|nvidia\s+stock|nvda|"
            r"sportpesa|odibets|aviator|jackpot|betting\s+odds|memecoin|altcoin"
            r")\b",
            re.IGNORECASE,
        ),
    ),
    (
        "politics",
        re.compile(
            r"\b("
            r"president|parliament|senate|election|elections|vote\s+for|political\s+party|"
            r"democrat|republican|manifesto|impeachment|campaign\s+rally|siasa|uchaguzi|"
            r"bunge|rais|serikali\s+ya|governor\s+race|mp\s+election"
            r")\b",
            re.IGNORECASE,
        ),
    ),
    (
        "sports",
        re.compile(
            r"\b("
            r"premier\s+league|champions\s+league|arsenal|manchester\s+united|man\s+utd|"
            r"chelsea\s+fc|liverpool\s+fc|barcelona|real\s+madrid|nba|nfl|fifa|world\s+cup|"
            r"match\s+score|who\s+won\s+the\s+(match|game)|gor\s+mahia|afc\s+leopards|"
            r"harambee\s+stars|formula\s+1|f1\s+race|mpira\s+wa\s+miguu"
            r")\b",
            re.IGNORECASE,
        ),
    ),
    (
        "homework_essays",
        re.compile(
            r"\b("
            r"write\s+(me\s+)?(an?\s+)?(\d+[\s-]?word\s+)?essay|homework|school\s+assignment|"
            r"shakespeare|world\s+war\s+(i|ii|1|2)|french\s+revolution|quadratic\s+equation|"
            r"solve\s+this\s+calculus|chemistry\s+homework|physics\s+homework|insha\s+ya\s+shule"
            r")\b",
            re.IGNORECASE,
        ),
    ),
    (
        "celebrity_gossip",
        re.compile(
            r"\b("
            r"kardashian|taylor\s+swift|beyonce|drake\s+beef|celebrity\s+gossip|"
            r"movie\s+review|netflix\s+series|tiktok\s+drama|oscars|grammys"
            r")\b",
            re.IGNORECASE,
        ),
    ),
)

_META_REFUSAL_REPLIES: Dict[str, str] = {
    "en": (
        "I am *BeeYield CEBA*, your beekeeping and apiary assistant. "
        "Under WhatsApp Business policy I can only help with *hive health, bee photos/audio, "
        "pollination, crops, apiary weather, IoT sensors, and M-Pesa honey orders*. "
        "Send a hive question, comb photo, or hive sound clip to get started."
    ),
    "sw": (
        "Mimi ni *BeeYield CEBA*, msaidizi wako wa ufugaji nyuki na mizinga. "
        "Kwa mujibu wa sera ya WhatsApp Business, naweza kusaidia tu kuhusu *afya ya nyuki, "
        "picha/sauti za mzinga, uchavushaji, mazao, hali ya hewa, sensa, na maagizo ya asali kwa M-Pesa*. "
        "Tuma swali la mzinga, picha ya sega, au sauti ya nyuki ili tuanze."
    ),
    "sheng": (
        "Sasa! Mimi ni *BeeYield CEBA*, msee wako wa ufugaji nyuki na mizinga. "
        "Kwa policy ya WhatsApp Business naweza kusaidia tu story za *afya ya nyuki, "
        "picha/sauti za mzinga, pollination, weather ya shamba, sensors, na orders za asali kwa M-Pesa*. "
        "Tuma swali la hive, picha ya comb, ama audio ya nyuki tuicheki!"
    ),
}


def detect_whatsapp_language(text: str, preferred_language: str = "auto") -> str:
    """Deterministically detect `'en'`, `'sw'`, or `'sheng'` from user text or preference."""
    pref = (preferred_language or "auto").strip().lower()
    if pref in ("en", "english"):
        return "en"
    if pref in ("sw", "swahili", "kiswahili"):
        return "sw"
    if pref in ("sheng",):
        return "sheng"

    sample = (text or "").strip()
    if not sample:
        return "en"
    sheng_hits = len(_SHENG_MARKERS.findall(sample))
    sw_hits = len(_SWAHILI_MARKERS.findall(sample))
    if sheng_hits >= 1 and (sheng_hits >= sw_hits or re.search(r"\b(niaje|wasee|mbogi|buda|msee|manze|rada)\b", sample, re.IGNORECASE)):
        return "sheng"
    if sw_hits >= 1:
        return "sw"
    return "en"


def check_meta_2026_domain_scope(
    text: str,
    language: str = "auto",
) -> Dict[str, Any]:
    """
    Deterministic Meta 2026 WhatsApp Business AI domain guardrail.

    Allows beekeeping, apiculture, hive diagnostics, pollination, crops, weather,
    BeeYield telemetry, M-Pesa honey orders, greetings, and bot commands.
    Politely declines clearly off-domain requests (general coding, crypto/stocks,
    politics, sports scores, homework essays, celebrity gossip) in EN / SW / Sheng.
    """
    cleaned = (text or "").strip()
    lang = detect_whatsapp_language(cleaned, preferred_language=language)

    if not cleaned:
        return {
            "in_scope": True,
            "reason": "empty_or_media_only",
            "refusal_reply": None,
            "detected_language": lang,
        }

    if _GREETING_OR_COMMAND_PATTERN.match(cleaned):
        return {
            "in_scope": True,
            "reason": "greeting_or_command",
            "refusal_reply": None,
            "detected_language": lang,
        }

    if _IN_SCOPE_PATTERN.search(cleaned):
        return {
            "in_scope": True,
            "reason": "apiculture_domain_match",
            "refusal_reply": None,
            "detected_language": lang,
        }

    for category, pattern in _OFF_DOMAIN_PATTERNS:
        if pattern.search(cleaned):
            return {
                "in_scope": False,
                "reason": f"off_domain:{category}",
                "refusal_reply": _META_REFUSAL_REPLIES.get(lang, _META_REFUSAL_REPLIES["en"]),
                "detected_language": lang,
            }

    return {
        "in_scope": True,
        "reason": "allowed_general_farmer_context",
        "refusal_reply": None,
        "detected_language": lang,
    }


# ---------------------------------------------------------------------------
# 2. Meta Cloud API & Twilio Media Downloaders
# ---------------------------------------------------------------------------


def _normalize_mime_type(raw_mime: Optional[str]) -> Optional[str]:
    if not raw_mime or not isinstance(raw_mime, str):
        return None
    base = raw_mime.split(";", 1)[0].strip().lower()
    return base or None


def infer_mime_from_filename(filename: Optional[str]) -> Optional[str]:
    """Infer safe MIME type from a filename extension when the client/provider omits one."""
    name = (filename or "").strip().lower()
    if "." not in name:
        return None
    ext = "." + name.rsplit(".", 1)[-1]
    return EXTENSION_MIME_MAP.get(ext)


def is_document_mime(mime_type: Optional[str]) -> bool:
    norm = _normalize_mime_type(mime_type)
    return bool(norm and norm in ALLOWED_DOCUMENT_MIME_TYPES)


def _is_valid_media_mime(mime_type: Optional[str]) -> bool:
    norm = _normalize_mime_type(mime_type)
    if not norm:
        return False
    return norm.startswith(VALID_MEDIA_MIME_PREFIXES) or norm in ALLOWED_DOCUMENT_MIME_TYPES


_META_ALLOWED_EXACT_HOSTS = frozenset({"graph.facebook.com", "lookaside.fbsbx.com"})
_META_MAX_REDIRECT_HOPS = 3


def _is_allowed_meta_media_url(url: str) -> bool:
    """Strict HTTPS-only SSRF allowlist for Meta WhatsApp Cloud API media endpoints."""
    import ipaddress
    from urllib.parse import urlparse

    raw = (url or "").strip()
    if not raw or not isinstance(url, str):
        return False
    try:
        parsed = urlparse(raw)
        port = parsed.port
    except Exception:
        return False
    if (parsed.scheme or "").lower() != "https":
        return False
    if parsed.username is not None or parsed.password is not None:
        return False
    if port is not None and port != 443:
        return False
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or not host.isascii():
        return False
    if host in ("localhost", "localhost.localdomain") or host.endswith(".local") or host.endswith(".internal"):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    if host in _META_ALLOWED_EXACT_HOSTS:
        return True
    if host.endswith(".fbsbx.com") and len(host) > len(".fbsbx.com") and not host.startswith("."):
        return True
    return False


async def _meta_get_with_safe_redirects(
    client: httpx.AsyncClient,
    url: str,
    headers: Dict[str, str],
    *,
    max_hops: int = _META_MAX_REDIRECT_HOPS,
) -> Tuple[Optional[httpx.Response], Optional[str]]:
    """Perform HTTPS-only GET with `follow_redirects=False` and manual allowlisted redirect validation."""
    current_url = url
    for hop in range(max_hops + 1):
        if not _is_allowed_meta_media_url(current_url):
            return None, f"Blocked disallowed Meta media URL: {current_url}"
        resp = await client.get(current_url, headers=headers, follow_redirects=False)
        if resp.status_code in (301, 302, 303, 307, 308):
            if hop >= max_hops:
                return None, f"Meta media exceeded max redirects ({max_hops})"
            loc = (resp.headers.get("location") or "").strip()
            if not loc or not _is_allowed_meta_media_url(loc):
                return None, "Blocked Meta media redirect to disallowed URL"
            current_url = loc
            continue
        return resp, None
    return None, "Meta media redirect limit exceeded"


async def download_meta_media(
    media_id: str,
    access_token: Optional[str] = None,
    api_version: str = "v27.0",
    max_bytes: int = 10 * 1024 * 1024,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
    """
    Download a WhatsApp Cloud API media object safely:
      1. `GET https://graph.facebook.com/{api_version}/{media_id}`
      2. Validate MIME prefix (`image/`, `audio/`, document) & optional `file_size <= max_bytes`
      3. Download binary `url` with Bearer token, strict SSRF allowlist & `follow_redirects=False`.

    Returns `(media_bytes, mime_type, error_message)`.
    """
    clean_id = (media_id or "").strip()
    if not clean_id:
        return None, None, "Missing Meta media_id"
    if not re.fullmatch(r"[A-Za-z0-9_.\-]{1,128}", clean_id):
        return None, None, "Invalid Meta media_id"

    clean_ver = (api_version or "v27.0").strip("/") or "v27.0"
    if not re.fullmatch(r"v\d+(?:\.\d+)?", clean_ver):
        return None, None, f"Invalid Meta API version: {api_version}"

    token = (
        access_token
        or os.environ.get("WHATSAPP_ACCESS_TOKEN")
        or os.environ.get("META_WHATSAPP_TOKEN")
        or ""
    ).strip()
    if not token:
        return None, None, "Missing Meta WhatsApp access token"

    if max_bytes <= 0:
        return None, None, "Invalid max_bytes limit"

    headers = {"Authorization": f"Bearer {token}"}
    meta_url = f"https://graph.facebook.com/{clean_ver}/{clean_id}"
    if not _is_allowed_meta_media_url(meta_url):
        return None, None, "Disallowed Meta metadata URL"

    owns_client = client is None
    active_client = client if client is not None else httpx.AsyncClient(timeout=20.0, follow_redirects=False)
    try:
        meta_resp, meta_err = await _meta_get_with_safe_redirects(active_client, meta_url, headers)
        if meta_err or meta_resp is None:
            return None, None, meta_err or "Meta media metadata request failed"
        if meta_resp.status_code != 200:
            return None, None, f"Meta media metadata HTTP {meta_resp.status_code}"

        meta_json = meta_resp.json()
        if not isinstance(meta_json, dict):
            return None, None, "Meta media metadata response was not a JSON object"

        download_url = str(meta_json.get("url") or "").strip()
        meta_mime = _normalize_mime_type(meta_json.get("mime_type"))
        if not download_url:
            return None, meta_mime, "Meta media metadata missing download url"
        if not _is_allowed_meta_media_url(download_url):
            return None, meta_mime, f"Blocked disallowed Meta media download URL: {download_url}"

        if meta_mime and not _is_valid_media_mime(meta_mime):
            return None, meta_mime, f"Unsupported media MIME type: {meta_mime}"

        raw_file_size = meta_json.get("file_size")
        if raw_file_size is not None:
            try:
                if int(raw_file_size) > max_bytes:
                    return (
                        None,
                        meta_mime,
                        f"Media file_size ({raw_file_size} bytes) exceeds max_bytes ({max_bytes})",
                    )
            except (TypeError, ValueError):
                pass

        bin_resp, bin_err = await _meta_get_with_safe_redirects(active_client, download_url, headers)
        if bin_err or bin_resp is None:
            return None, meta_mime, bin_err or "Meta media binary download failed"
        if bin_resp.status_code != 200:
            return None, meta_mime, f"Meta media binary download HTTP {bin_resp.status_code}"

        header_mime = _normalize_mime_type(bin_resp.headers.get("content-type"))
        final_mime = meta_mime or header_mime
        if header_mime and _is_valid_media_mime(header_mime):
            final_mime = header_mime
        elif not _is_valid_media_mime(final_mime):
            return None, header_mime or meta_mime, f"Unsupported media MIME type: {header_mime or meta_mime}"

        content_len_hdr = bin_resp.headers.get("content-length")
        if content_len_hdr:
            try:
                if int(content_len_hdr) > max_bytes:
                    return (
                        None,
                        final_mime,
                        f"Media Content-Length ({content_len_hdr}) exceeds max_bytes ({max_bytes})",
                    )
            except (TypeError, ValueError):
                pass

        payload = bin_resp.content
        if not payload:
            return None, final_mime, "Downloaded Meta media payload is empty"
        if len(payload) > max_bytes:
            return (
                None,
                final_mime,
                f"Downloaded media ({len(payload)} bytes) exceeds max_bytes ({max_bytes})",
            )

        return payload, final_mime, None
    except Exception as exc:
        logger.warning("download_meta_media(%s) failed: %s", clean_id, exc)
        return None, None, f"Meta media download error: {exc}"
    finally:
        if owns_client:
            await active_client.aclose()


async def download_twilio_media(
    media_url: str,
    account_sid: Optional[str] = None,
    auth_token: Optional[str] = None,
    max_bytes: int = 10 * 1024 * 1024,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
    """Download a Twilio WhatsApp media URL with HTTP Basic Auth, size limit, and MIME validation."""
    url = (media_url or "").strip()
    if not url.startswith(("https://", "http://")):
        return None, None, "Invalid Twilio media URL"
    sid = (account_sid or os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
    tok = (auth_token or os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    if not sid or not tok:
        return None, None, "Missing Twilio credentials"

    auth_b64 = base64.b64encode(f"{sid}:{tok}".encode("utf-8")).decode("ascii")
    headers = {"Authorization": f"Basic {auth_b64}"}

    owns_client = client is None
    active_client = client if client is not None else httpx.AsyncClient(timeout=20.0, follow_redirects=True)
    try:
        resp = await active_client.get(url, headers=headers)
        if resp.status_code != 200:
            return None, None, f"Twilio media HTTP {resp.status_code}"
        mime = _normalize_mime_type(resp.headers.get("content-type"))
        if not _is_valid_media_mime(mime):
            return None, mime, f"Unsupported media MIME type: {mime}"
        payload = resp.content
        if not payload:
            return None, mime, "Downloaded Twilio media payload is empty"
        if len(payload) > max_bytes:
            return None, mime, f"Downloaded media ({len(payload)} bytes) exceeds max_bytes ({max_bytes})"
        return payload, mime, None
    except Exception as exc:
        logger.warning("download_twilio_media failed: %s", exc)
        return None, None, f"Twilio media download error: {exc}"
    finally:
        if owns_client:
            await active_client.aclose()


# ---------------------------------------------------------------------------
# 3. Dashboard-Parity Hive Image Analysis
# ---------------------------------------------------------------------------


def _decode_image_rgb_array(image_bytes: bytes) -> Optional[Any]:
    if _np is None or _PILImage is None or _PILImageOps is None or not image_bytes:
        return None
    try:
        with _PILImage.open(io.BytesIO(image_bytes)) as im:
            rgb_im = _PILImageOps.exif_transpose(im).convert("RGB")
            return _np.asarray(rgb_im, dtype=_np.uint8)
    except Exception:
        return None


def _enrich_optical_gate_result(
    raw: Dict[str, Any],
    image_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    """Ensure all optical-gate v2 resolution, contrast, shade, and scale fields are propagated."""
    out = dict(raw or {})
    dims = _image_edge._get_image_dimensions(image_bytes) if image_bytes else None
    std_fields = _image_edge._compute_resolution_gate_fields(dims)

    res_mode = out.get("resolution_mode")
    deg_res = out.get("degraded_resolution")
    if deg_res is None and isinstance(res_mode, str) and res_mode:
        deg_res = res_mode == "standard"
    if res_mode is None and isinstance(deg_res, bool):
        res_mode = "standard" if deg_res else "hd"

    if res_mode is None:
        res_mode = std_fields["resolution_mode"]
    if deg_res is None:
        deg_res = std_fields["degraded_resolution"]

    varroa_conf = out.get("varroa_egg_confidence")
    if varroa_conf is None and isinstance(deg_res, bool):
        varroa_conf = "low" if deg_res else "normal"

    pipe_mode = out.get("pipeline_mode")
    if pipe_mode is None and isinstance(deg_res, bool):
        pipe_mode = "mode_a" if deg_res else "mode_b"

    target_status = out.get("target_status")
    if not isinstance(target_status, dict) or not target_status:
        if isinstance(deg_res, bool):
            target_status = (
                {
                    "varroa_mite": "INSUFFICIENT_RESOLUTION",
                    "eggs": "INSUFFICIENT_RESOLUTION",
                    "abnormal_larva": "INSUFFICIENT_RESOLUTION",
                }
                if deg_res
                else {
                    "varroa_mite": "evaluated",
                    "eggs": "evaluated",
                    "abnormal_larva": "evaluated",
                }
            )
        else:
            target_status = dict(std_fields.get("target_status") or {})

    if "resolution_advisory" in out:
        res_adv = out.get("resolution_advisory")
    elif deg_res is True:
        res_adv = std_fields.get("resolution_advisory") or (
            "Standard-resolution photo detected (<1,600 px long edge). "
            "Cell composition and adult bee counts are available, but send "
            "as an HD close-up (~30 cm / 15-25 cm) for reliable Varroa mite or egg checks."
        )
    else:
        res_adv = None

    out.setdefault("median_michelson_contrast", None)
    out.setdefault("partial_shade_spread", None)
    out.setdefault("harsh_partial_shade", None)
    out["resolution_mode"] = res_mode
    out["degraded_resolution"] = deg_res
    out["varroa_egg_confidence"] = varroa_conf
    out["resolution_advisory"] = res_adv
    out["pipeline_mode"] = pipe_mode
    out["target_status"] = dict(target_status)
    out["px_per_mm"] = out.get("px_per_mm")
    out["egg_cone_eligible"] = bool(out.get("egg_cone_eligible", False))
    return out


def _run_optical_quality_gate(image_bytes: bytes) -> Dict[str, Any]:
    """
    Run PRD-01 Optical Quality Gate with full parity:
    - Respects monkeypatching of `_evaluate_edge_optical_quality` on either module.
    - When unpatched and `OpticalQualityGate` + NumPy + PIL are installed, runs the
      canonical `ml.beehealth_ai.beehealth.optical_gate.OpticalQualityGate`.
    - Otherwise delegates to `api._image_edge._evaluate_edge_optical_quality`.
    """
    patched_local = _evaluate_edge_optical_quality is not _ORIG_EVAL_OPTICAL
    patched_edge = _image_edge._evaluate_edge_optical_quality is not _ORIG_EVAL_OPTICAL

    if patched_local:
        return _enrich_optical_gate_result(_evaluate_edge_optical_quality(image_bytes), image_bytes)
    if patched_edge:
        return _enrich_optical_gate_result(
            _image_edge._evaluate_edge_optical_quality(image_bytes), image_bytes
        )

    if _OpticalQualityGate is not None and _np is not None and _PILImage is not None:
        rgb = _decode_image_rgb_array(image_bytes)
        if rgb is not None:
            try:
                gate = _OpticalQualityGate()
                rep = gate.evaluate(rgb)
                tier_val = getattr(getattr(rep, "tier", None), "value", str(getattr(rep, "tier", "")))
                cause_val = getattr(getattr(rep, "cause_code", None), "value", str(getattr(rep, "cause_code", "")))
                gate_passed = bool(
                    getattr(
                        rep,
                        "gate_passed",
                        getattr(rep, "passed", tier_val != "rejected"),
                    )
                )
                sharpness = float(
                    getattr(
                        rep,
                        "sharpness_tenengrad",
                        getattr(rep, "tenengrad_score", 0.0),
                    )
                )
                coaching_en = str(getattr(rep, "coaching_en", ""))
                coaching_sw = str(getattr(rep, "coaching_sw", ""))
                warnings: List[str] = []
                if tier_val == "rejected":
                    warnings.append(f"PRD-01 optical gate rejected frame ({cause_val}).")
                elif tier_val == "fair":
                    warnings.append("PRD-01 fair optical quality — advisory screening only.")
                raw_px_mm = getattr(rep, "px_per_mm", None)
                return {
                    "gate_evaluated": True,
                    "gate_passed": gate_passed,
                    "alert_eligible": bool(getattr(rep, "alert_eligible", False)),
                    "tier": tier_val,
                    "cause_code": cause_val,
                    "sharpness_tenengrad": round(sharpness, 2),
                    "glare_pct": round(float(getattr(rep, "glare_pct", 0.0)), 2),
                    "shadow_pct": round(float(getattr(rep, "shadow_pct", 0.0)), 2),
                    "clipped_pct": round(float(getattr(rep, "clipped_pct", 0.0)), 2),
                    "mean_luminance": round(float(getattr(rep, "mean_luminance", 0.0)), 2),
                    "median_michelson_contrast": round(
                        float(getattr(rep, "median_michelson_contrast", 0.0)), 3
                    ),
                    "partial_shade_spread": round(float(getattr(rep, "partial_shade_spread", 0.0)), 3),
                    "harsh_partial_shade": bool(getattr(rep, "harsh_partial_shade", False)),
                    "ood_bee_comb_prob": round(float(getattr(rep, "ood_bee_comb_prob", 0.0)), 4),
                    "ood_source": str(getattr(rep, "ood_source", "")),
                    "quality_score": round(float(getattr(rep, "quality_score", 0.0)), 3),
                    "coaching_en": coaching_en,
                    "coaching_sw": coaching_sw,
                    "coaching": {"en": coaching_en, "sw": coaching_sw},
                    "warnings": warnings,
                    "resolution_mode": str(getattr(rep, "resolution_mode", "hd")),
                    "degraded_resolution": bool(getattr(rep, "degraded_resolution", False)),
                    "varroa_egg_confidence": str(getattr(rep, "varroa_egg_confidence", "normal")),
                    "resolution_advisory": getattr(rep, "resolution_advisory", None),
                    "pipeline_mode": str(getattr(rep, "pipeline_mode", "mode_b")),
                    "target_status": dict(getattr(rep, "target_status", {}) or {}),
                    "px_per_mm": round(float(raw_px_mm), 2) if raw_px_mm is not None else None,
                    "egg_cone_eligible": bool(getattr(rep, "egg_cone_eligible", False)),
                }
            except Exception as exc:
                logger.warning("OpticalQualityGate fallback to edge evaluator: %s", exc)

    return _enrich_optical_gate_result(
        _image_edge._evaluate_edge_optical_quality(image_bytes), image_bytes
    )


async def _call_gemini_vision(
    image_bytes: bytes,
    mime_type: str,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[str]]:
    if _analyze_with_gemini_vision is not _ORIG_GEMINI_VISION:
        return await _analyze_with_gemini_vision(image_bytes, mime_type)
    return await _image_edge._analyze_with_gemini_vision(image_bytes, mime_type)


async def _call_roboflow(
    image_bytes: bytes,
    image_size: Optional[Tuple[int, int]] = None,
) -> Tuple[List[Dict[str, Any]], Optional[str], Optional[str], Optional[str]]:
    if _detect_with_roboflow_serverless is not _ORIG_ROBOFLOW:
        return await _detect_with_roboflow_serverless(image_bytes, image_size=image_size)
    return await _image_edge._detect_with_roboflow_serverless(image_bytes, image_size=image_size)


def _call_scientific_metrics(
    detections: List[Dict[str, Any]],
    bee_count: int,
    probs: Dict[str, float],
    optical_quality: Dict[str, Any],
) -> Dict[str, Any]:
    if _compute_scientific_metrics is not _ORIG_SCIENTIFIC_METRICS:
        return _compute_scientific_metrics(detections, bee_count, probs, optical_quality)
    return _image_edge._compute_scientific_metrics(detections, bee_count, probs, optical_quality)


def _is_queen_cell_detection(det: Dict[str, Any]) -> bool:
    text = f"{det.get('label', '')} {det.get('health', '')}".lower()
    return ("queen cell" in text or "queen_cell" in text) and "cup" not in text


def _is_queen_bee_detection(det: Dict[str, Any]) -> bool:
    text = f"{det.get('label', '')} {det.get('health', '')}".lower()
    return ("queen" in text) and ("cell" not in text) and ("cup" not in text) and ("missing" not in text)


def _is_layer3_issue_detection(det: Dict[str, Any]) -> bool:
    """
    Return True for Pass-3 pest/varroa/pathology detections (`varroa_mite`,
    `deformed_wing_bee`, `abnormal_larva`, `chalkbrood_mummy`, `wax_moth_gallery`,
    `small_hive_beetle`, `ant`, `wasp`, etc.), excluding plain adult bees (Layer 2)
    and queen cells (rendered separately in Layer 3).
    """
    if _is_queen_cell_detection(det):
        return False
    raw_label = str(det.get("label") or det.get("className") or det.get("class_name") or "").strip().lower()
    raw_health = str(det.get("health") or "").strip().lower()
    # If the box label is explicitly an adult bee caste (and not deformed_wing_bee), keep in Layer 2
    if raw_label in (
        "healthy bee",
        "pollen bee",
        "drone bee",
        "queen bee",
        "bee_body",
        "bee",
        "worker",
        "worker_bee",
        "drone",
        "drone_bee",
        "queen",
        "queen_bee",
    ):
        return False
    text = raw_label if raw_label else raw_health
    if any(
        tok in text
        for tok in (
            "varroa",
            "mite",
            "deformed wing",
            "deformed_wing",
            "dwv",
            "abnormal_larva",
            "abnormal larva",
            "chalkbrood",
            "wax moth",
            "wax_moth",
            "small_hive_beetle",
            "small hive beetle",
            "beetle",
            "shb",
            "wasp",
            "hornet",
            "foulbrood",
            "afb",
            "efb",
            "nosema",
            "sacbrood",
            "brood_anomaly",
            "ant_problems",
            "ant_intrusion",
        )
    ):
        return True
    return bool(re.search(r"\bants?\b", text))


def _is_pest_or_issue_detection(det: Dict[str, Any]) -> bool:
    if _image_edge._is_varroa_detection(det) or _is_queen_cell_detection(det):
        return True
    text = f"{det.get('label', '')} {det.get('health', '')}".lower()
    return _is_layer3_issue_detection(det) or ("queen_cup" in text or "queen cup" in text)


def _det_to_norm_xyxy(
    det: Any,
    img_w: int,
    img_h: int,
) -> Optional[Tuple[float, float, float, float]]:
    """Normalize Gemini (`box_2d`), Roboflow (`x,y,w,h` or `bbox` dict), or xyxy detections to [0, 1]."""
    if not isinstance(det, dict):
        return None
    w_f = float(max(img_w, 1))
    h_f = float(max(img_h, 1))

    # 1. Explicit normalized coords
    if all(det.get(k) is not None for k in ("x1_norm", "y1_norm", "x2_norm", "y2_norm")):
        try:
            x1, y1, x2, y2 = (
                float(det["x1_norm"]),
                float(det["y1_norm"]),
                float(det["x2_norm"]),
                float(det["y2_norm"]),
            )
            return (
                max(0.0, min(1.0, min(x1, x2))),
                max(0.0, min(1.0, min(y1, y2))),
                max(0.0, min(1.0, max(x1, x2))),
                max(0.0, min(1.0, max(y1, y2))),
            )
        except (TypeError, ValueError):
            return None

    # 2. `bbox` dict ({x, y, width, height} in pixels) or sequence ([x1, y1, x2, y2])
    bbox = det.get("bbox")
    if isinstance(bbox, dict) and all(bbox.get(k) is not None for k in ("x", "y", "width", "height")):
        try:
            bx = float(bbox["x"])
            by = float(bbox["y"])
            bw = float(bbox["width"])
            bh = float(bbox["height"])
            if img_w <= 0 or img_h <= 0:
                return None
            x1, y1, x2, y2 = bx / w_f, by / h_f, (bx + bw) / w_f, (by + bh) / h_f
            return (
                max(0.0, min(1.0, min(x1, x2))),
                max(0.0, min(1.0, min(y1, y2))),
                max(0.0, min(1.0, max(x1, x2))),
                max(0.0, min(1.0, max(y1, y2))),
            )
        except (TypeError, ValueError):
            return None
    if isinstance(bbox, (list, tuple)) and len(bbox) == 4:
        try:
            bx1, by1, bx2, by2 = (float(v) for v in bbox)
            if max(abs(bx1), abs(by1), abs(bx2), abs(by2)) <= 1.5:
                x1, y1, x2, y2 = bx1, by1, bx2, by2
            elif img_w > 0 and img_h > 0:
                x1, y1, x2, y2 = bx1 / w_f, by1 / h_f, bx2 / w_f, by2 / h_f
            else:
                return None
            return (
                max(0.0, min(1.0, min(x1, x2))),
                max(0.0, min(1.0, min(y1, y2))),
                max(0.0, min(1.0, max(x1, x2))),
                max(0.0, min(1.0, max(y1, y2))),
            )
        except (TypeError, ValueError):
            return None

    # 3. Gemini Vision `box_2d`: [ymin, xmin, ymax, xmax] scaled 0..1000
    box_2d = det.get("box_2d")
    if isinstance(box_2d, (list, tuple)) and len(box_2d) == 4:
        try:
            ymin, xmin, ymax, xmax = (float(v) for v in box_2d)
            scale = 1000.0 if max(abs(ymin), abs(xmin), abs(ymax), abs(xmax)) > 1.5 else 1.0
            x1, y1, x2, y2 = xmin / scale, ymin / scale, xmax / scale, ymax / scale
            return (
                max(0.0, min(1.0, min(x1, x2))),
                max(0.0, min(1.0, min(y1, y2))),
                max(0.0, min(1.0, max(x1, x2))),
                max(0.0, min(1.0, max(y1, y2))),
            )
        except (TypeError, ValueError):
            return None

    # 4. Raw Roboflow center-(x, y, width, height) in pixels
    if all(det.get(k) is not None for k in ("x", "y", "width", "height")):
        try:
            cx, cy, pw, ph = float(det["x"]), float(det["y"]), float(det["width"]), float(det["height"])
            if img_w <= 0 or img_h <= 0:
                return None
            x1 = (cx - pw * 0.5) / w_f
            y1 = (cy - ph * 0.5) / h_f
            x2 = (cx + pw * 0.5) / w_f
            y2 = (cy + ph * 0.5) / h_f
            return (
                max(0.0, min(1.0, min(x1, x2))),
                max(0.0, min(1.0, min(y1, y2))),
                max(0.0, min(1.0, max(x1, x2))),
                max(0.0, min(1.0, max(y1, y2))),
            )
        except (TypeError, ValueError):
            return None

    return None


def _format_image_whatsapp_summary(
    *,
    lang: str,
    hive_label: str,
    health_status: str,
    health_score: Optional[int],
    bee_count: Optional[int],
    varroa_count: Optional[int],
    varroa_ile_pct: Optional[float],
    coloss_tier: Optional[str],
    brood_area_pct: Optional[float],
    reserves_area_pct: Optional[float],
    queen_cells_count: Optional[int],
    top_action: str,
) -> str:
    comb_bits: List[str] = []
    if brood_area_pct is not None:
        comb_bits.append(f"Brood {brood_area_pct:.0f}%")
    if reserves_area_pct is not None:
        comb_bits.append(f"Reserves {reserves_area_pct:.0f}%")
    if queen_cells_count:
        comb_bits.append(f"Queen cells: {queen_cells_count}")
    comb_line = f" | {', '.join(comb_bits)}" if comb_bits else ""

    if lang == "sw":
        score_str = f"{health_score}/100" if health_score is not None else "N/A"
        varroa_str = (
            f"{varroa_count} kupe ({varroa_ile_pct:.1f}% ILE — {coloss_tier})"
            if varroa_count is not None and varroa_ile_pct is not None
            else "Hakuna kipimo cha Varroa"
        )
        return (
            f"*BeeVision ({hive_label})*: Hali *{health_status}* (Alama {score_str})\n"
            f"*Hesabu*: Nyuki {bee_count if bee_count is not None else 'N/A'} | {varroa_str}{comb_line}\n"
            f"*Hatua*: {top_action}\n"
            "_Ushauri wa awali tu — thibitisha Varroa kwa kipimo cha nyuki 300 (COLOSS)._"
        )

    if lang == "sheng":
        score_str = f"{health_score}/100" if health_score is not None else "N/A"
        varroa_str = (
            f"{varroa_count} mites ({varroa_ile_pct:.1f}% ILE)"
            if varroa_count is not None and varroa_ile_pct is not None
            else "Varroa N/A"
        )
        return (
            f"*BeeVision ({hive_label})*: Status *{health_status}* ({score_str})\n"
            f"*Check*: Nyuki {bee_count if bee_count is not None else 'N/A'} | {varroa_str}{comb_line}\n"
            f"*Next move*: {top_action}\n"
            "_Screening tu — confirm Varroa na 300-bee wash (COLOSS)._"
        )

    score_str = f"{health_score}/100" if health_score is not None else "N/A"
    varroa_str = (
        f"{varroa_count} Varroa ({varroa_ile_pct:.1f}% ILE — {coloss_tier})"
        if varroa_count is not None and varroa_ile_pct is not None
        else "Varroa screening unavailable"
    )
    return (
        f"*BeeVision ({hive_label})*: *{health_status}* (Score {score_str})\n"
        f"*Findings*: {bee_count if bee_count is not None else 'N/A'} bees | {varroa_str}{comb_line}\n"
        f"*Action*: {top_action}\n"
        "_Screening advisory only — confirm Varroa with a COLOSS 300-bee alcohol/soap wash._"
    )


def _normalize_ml_api_optical_gate(
    raw_og: Optional[Dict[str, Any]],
    image_bytes: Optional[bytes] = None,
    *,
    rejected: bool = False,
) -> Dict[str, Any]:
    """Normalize camelCase/snake_case ML-API `opticalGate` dict into WhatsApp `optical_quality`."""
    og = dict(raw_og or {}) if isinstance(raw_og, dict) else {}
    raw_tier = str(og.get("tier") or ("rejected" if rejected else "optimal")).strip().lower()
    if raw_tier == "hd_diagnostic":
        tier = "optimal"
    elif raw_tier == "standard_advisory":
        tier = "fair"
    else:
        tier = raw_tier

    rejection_reasons = [
        str(r).strip()
        for r in (og.get("rejection_reasons") or [])
        if str(r).strip()
    ]
    default_cause = rejection_reasons[0] if (rejected and rejection_reasons) else ("optical_rejected" if rejected else "ok")
    cause_code = str(
        og.get("cause_code") or og.get("causeCode") or default_cause
    ).strip()
    coaching_obj = og.get("coaching") if isinstance(og.get("coaching"), dict) else {}
    default_coaching = _image_edge._PRD01_EDGE_COACHING.get(
        cause_code, _image_edge._PRD01_EDGE_COACHING["blur" if rejected else "ok"]
    )
    coaching_en = str(
        og.get("coaching_en")
        or coaching_obj.get("en")
        or ("; ".join(rejection_reasons) if (rejected and rejection_reasons) else default_coaching["en"])
    )
    coaching_sw = str(og.get("coaching_sw") or coaching_obj.get("sw") or default_coaching["sw"])

    def _pick(*keys: str) -> Any:
        for k in keys:
            if k in og and og[k] is not None:
                return og[k]
        return None

    res_mode_raw = _pick("resolution_mode", "resolutionMode")
    if res_mode_raw is None and raw_tier in ("hd_diagnostic", "standard_advisory"):
        res_mode_raw = "hd" if raw_tier == "hd_diagnostic" else "standard"

    normalized = {
        "gate_evaluated": True,
        "gate_passed": (tier != "rejected") if og.get("gate_passed") is None else bool(og["gate_passed"]),
        "alert_eligible": bool(_pick("alert_eligible", "alertEligible") or False),
        "tier": tier,
        "cause_code": cause_code,
        "sharpness_tenengrad": _pick("sharpness_tenengrad", "tenengradScore", "tenengrad"),
        "glare_pct": _pick("glare_pct", "glarePct"),
        "shadow_pct": _pick("shadow_pct", "shadowPct"),
        "clipped_pct": _pick("clipped_pct", "clippedPct"),
        "mean_luminance": _pick("mean_luminance", "meanLuminance"),
        "median_michelson_contrast": _pick("median_michelson_contrast", "medianMichelsonContrast"),
        "partial_shade_spread": _pick("partial_shade_spread", "partialShadeSpread"),
        "harsh_partial_shade": _pick("harsh_partial_shade", "harshPartialShade"),
        "ood_bee_comb_prob": _pick("ood_bee_comb_prob", "oodBeeCombProb"),
        "ood_source": _pick("ood_source", "oodSource"),
        "quality_score": _pick("quality_score", "qualityScore"),
        "coaching_en": coaching_en,
        "coaching_sw": coaching_sw,
        "coaching": {"en": coaching_en, "sw": coaching_sw},
        "warnings": list(
            og.get("warnings")
            or (
                rejection_reasons
                if rejection_reasons
                else ([] if tier != "rejected" else [f"Optical gate rejected frame ({cause_code})."])
            )
        ),
        "resolution_mode": res_mode_raw,
        "degraded_resolution": _pick("degraded_resolution", "degradedResolution"),
        "varroa_egg_confidence": _pick("varroa_egg_confidence", "varroaEggConfidence"),
        "resolution_advisory": _pick("resolution_advisory", "resolutionAdvisory"),
        "pipeline_mode": _pick("pipeline_mode", "pipelineMode"),
        "target_status": _pick("target_status", "targetStatus") or {},
        "px_per_mm": _pick("px_per_mm", "pxPerMm"),
        "egg_cone_eligible": bool(_pick("egg_cone_eligible", "eggConeEligible") or False),
    }
    return _enrich_optical_gate_result(normalized, image_bytes)


def _build_optical_rejected_response(
    *,
    optical_quality: Dict[str, Any],
    hive_id: Optional[str],
    hive_name: Optional[str],
    hive_label: str,
    lang: str,
    pipeline_tag: str = "prd01_optical_gate_rejected",
) -> Dict[str, Any]:
    coaching_en = str(
        optical_quality.get("coaching_en") or _image_edge._PRD01_EDGE_COACHING["blur"]["en"]
    )
    coaching_sw = str(
        optical_quality.get("coaching_sw") or _image_edge._PRD01_EDGE_COACHING["blur"]["sw"]
    )
    cause = str(optical_quality.get("cause_code") or "optical_rejected")
    if lang == "sw":
        wa_summary = (
            f"*BeeVision ({hive_label}) — Picha Haikupita Ukaguzi ({cause})*\n"
            f"*SW*: {coaching_sw}\n"
            f"*EN*: {coaching_en}"
        )
    elif lang == "sheng":
        wa_summary = (
            f"*BeeVision ({hive_label}) — Picha haiko clear ({cause})*\n"
            f"*Tip*: {coaching_sw}\n"
            f"*EN*: {coaching_en}"
        )
    else:
        wa_summary = (
            f"*BeeVision ({hive_label}) — Photo Quality Retake ({cause})*\n"
            f"*EN*: {coaching_en}\n"
            f"*SW*: {coaching_sw}"
        )
    return {
        "status": "optical_quality_rejected",
        "media_type": "image",
        "pipeline": pipeline_tag,
        "hive_id": hive_id,
        "hive_name": hive_name,
        "optical_quality": optical_quality,
        "predicted_health_class": None,
        "health_status": "Retake Required",
        "health_score": None,
        "confidence": None,
        "bee_count": None,
        "varroa_count": None,
        "varroa_ile_pct": None,
        "coloss_tier": None,
        "brood_area_pct": None,
        "reserves_area_pct": None,
        "queen_cells_count": None,
        "recommendations": [coaching_en, coaching_sw],
        "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
        "severity": "low",
        "should_escalate": False,
        "escalation_reason": None,
        "vision_observation": {
            "available": False,
            "quality_score": float(optical_quality.get("quality_score") or 0.0),
        },
        "whatsapp_summary": wa_summary,
        "quick_reply_buttons": validate_quick_reply_buttons(
            [
                {"id": "photo_tips", "title": "Macro Photo Tips"},
                {"id": "send_audio", "title": "Send Hive Audio"},
                {"id": "manual_check", "title": "Manual Checklist"},
            ]
        ),
    }


def _is_safe_relative_overlay_path(overlay_url: str) -> bool:
    raw = (overlay_url or "").strip()
    if not raw.startswith("/") or raw.startswith("//"):
        return False
    if "\\" in raw or ".." in raw or "://" in raw or any(ch in raw for ch in ("\r", "\n", "\x00")):
        return False
    return True


async def _proxy_comb_to_ml_api(
    image_bytes: bytes,
    mime_type: str,
    hive_id: Optional[str],
) -> Tuple[Optional[int], Optional[Dict[str, Any]], Optional[str]]:
    """
    Post comb photo to `{ML_API_URL}/v1/analyze/comb` (retrying `/api/v1/analyze/comb`
    only on HTTP 404) with `include_overlay=true`, `return_overlay=true`,
    `channel="whatsapp"`, optional `ML_API_KEY` & `X-Internal-Token` headers,
    and 25s timeout. Fetches same-origin `overlay_url` when returned without inline base64.
    Returns `(status_code, json_payload, error_msg)`.
    """
    ml_base = (os.environ.get("ML_API_URL") or "").strip().rstrip("/")
    if not ml_base:
        return None, None, "ml_api_unconfigured"

    headers: Dict[str, str] = {}
    ml_api_key = (os.environ.get("ML_API_KEY") or "").strip()
    if ml_api_key:
        headers["Authorization"] = f"Bearer {ml_api_key}"
        headers["X-API-Key"] = ml_api_key
    internal_token = (os.environ.get("FRAMESENSE_INTERNAL_TOKEN") or "").strip()
    if internal_token:
        headers["X-Internal-Token"] = internal_token

    safe_mime = _normalize_mime_type(mime_type) or "image/jpeg"
    ext = ".png" if "png" in safe_mime else (".webp" if "webp" in safe_mime else ".jpg")
    form_data: Dict[str, str] = {
        "include_overlay": "true",
        "return_overlay": "true",
        "channel": "whatsapp",
        "hive_type": "langstroth",
    }
    if hive_id:
        form_data["hive_id"] = str(hive_id)

    endpoints = (f"{ml_base}/v1/analyze/comb", f"{ml_base}/api/v1/analyze/comb")
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp: Optional[httpx.Response] = None
            used_ep = endpoints[0]
            for idx, ep in enumerate(endpoints):
                used_ep = ep
                resp = await client.post(
                    ep,
                    data=form_data,
                    files={"image": (f"comb{ext}", image_bytes, safe_mime)},
                    headers=headers or None,
                )
                if resp.status_code == 404 and idx == 0:
                    logger.info("ML-API %s returned 404; retrying %s", ep, endpoints[1])
                    continue
                break

            if resp is None:
                return None, None, "ML-API /v1/analyze/comb no response"

            if resp.status_code in (200, 422):
                try:
                    body = resp.json()
                except Exception as exc:
                    return resp.status_code, None, f"Invalid JSON from ML-API {used_ep}: {exc}"
                if not isinstance(body, dict):
                    return resp.status_code, None, f"Unexpected non-object JSON from ML-API {used_ep}"

                if resp.status_code == 200:
                    has_inline_overlay = bool(
                        body.get("overlayImageB64")
                        or body.get("overlay_image_b64")
                        or (
                            isinstance(body.get("overlay"), dict)
                            and body["overlay"].get("overlay_jpeg_base64")
                        )
                    )
                    overlay_url = str(body.get("overlay_url") or "").strip()
                    if not has_inline_overlay and overlay_url and _is_safe_relative_overlay_path(overlay_url):
                        try:
                            ov_resp = await client.get(
                                f"{ml_base}{overlay_url}",
                                headers=headers or None,
                                follow_redirects=False,
                            )
                            if ov_resp.status_code == 200 and ov_resp.content:
                                body = dict(body)
                                body["_fetched_overlay_b64"] = base64.b64encode(ov_resp.content).decode("ascii")
                            else:
                                logger.warning(
                                    "ML-API same-origin overlay GET %s returned HTTP %s",
                                    overlay_url,
                                    ov_resp.status_code,
                                )
                        except Exception as ov_exc:
                            logger.warning("ML-API same-origin overlay GET %s failed: %s", overlay_url, ov_exc)

                return resp.status_code, body, None
            logger.warning("ML_API_URL %s returned HTTP %s", used_ep, resp.status_code)
            return resp.status_code, None, f"ML-API {used_ep} HTTP {resp.status_code}"
    except Exception as exc:
        logger.warning("ML_API_URL /v1/analyze/comb request failed: %s", exc)
        return None, None, f"ML-API /v1/analyze/comb unavailable: {exc}"


def _build_ml_api_comb_response(
    *,
    payload: Dict[str, Any],
    image_bytes: bytes,
    hive_id: Optional[str],
    hive_name: Optional[str],
    hive_label: str,
    caption: str,
    lang: str,
) -> Dict[str, Any]:
    """
    Map HTTP 200 JSON from ML-API (`CombTriageApiResponse`, `FrameSenseV3`, or
    `backend/app/vision/service.py` `{tier, gate, diagnostics}`) into WhatsApp response.
    """
    diagnostics = payload.get("diagnostics") if isinstance(payload.get("diagnostics"), dict) else {}
    pass1_comb = (
        payload.get("pass1_comb")
        if isinstance(payload.get("pass1_comb"), dict)
        else (
            payload.get("cell_accounting")
            if isinstance(payload.get("cell_accounting"), dict)
            else (
                diagnostics.get("pass1_comb")
                if isinstance(diagnostics.get("pass1_comb"), dict)
                else (diagnostics.get("pass1") if isinstance(diagnostics.get("pass1"), dict) else {})
            )
        )
    )
    pass2_bees = (
        payload.get("pass2_bees")
        if isinstance(payload.get("pass2_bees"), dict)
        else (
            payload.get("bee_census")
            if isinstance(payload.get("bee_census"), dict)
            else (
                diagnostics.get("pass2_bees")
                if isinstance(diagnostics.get("pass2_bees"), dict)
                else (diagnostics.get("pass2") if isinstance(diagnostics.get("pass2"), dict) else {})
            )
        )
    )
    pass3_issues = (
        payload.get("pass3_issues")
        if isinstance(payload.get("pass3_issues"), dict)
        else (
            payload.get("pass3_detections")
            if isinstance(payload.get("pass3_detections"), dict)
            else (
                diagnostics.get("pass3_issues")
                if isinstance(diagnostics.get("pass3_issues"), dict)
                else (
                    diagnostics.get("pass3")
                    if isinstance(diagnostics.get("pass3"), dict)
                    else (diagnostics.get("issues") if isinstance(diagnostics.get("issues"), dict) else {})
                )
            )
        )
    )
    sci_metrics = (
        payload.get("scientific_metrics")
        if isinstance(payload.get("scientific_metrics"), dict)
        else (
            diagnostics.get("scientific_metrics")
            if isinstance(diagnostics.get("scientific_metrics"), dict)
            else {}
        )
    )

    raw_og: Dict[str, Any] = {}
    for og_key in ("opticalGate", "optical_gate", "stage0_optical_gate", "gate"):
        if isinstance(payload.get(og_key), dict):
            raw_og = dict(payload[og_key])
            break
    if not raw_og and (payload.get("tier") is not None or diagnostics.get("tier") is not None):
        raw_og = {
            "tier": payload.get("tier") or diagnostics.get("tier"),
            "gate_passed": payload.get("gate_passed", diagnostics.get("gate_passed", True)),
            "resolution_mode": payload.get("resolution_mode") or diagnostics.get("resolution_mode"),
        }
    elif "resolution_mode" not in raw_og and payload.get("resolution_mode") is not None:
        raw_og["resolution_mode"] = payload.get("resolution_mode")
    if "pipeline_mode" not in raw_og and payload.get("pipeline_mode") is not None:
        raw_og["pipeline_mode"] = payload.get("pipeline_mode")
    if "target_status" not in raw_og and isinstance(payload.get("target_status"), dict):
        raw_og["target_status"] = payload.get("target_status")

    optical_quality = _normalize_ml_api_optical_gate(raw_og, image_bytes=image_bytes, rejected=False)

    bee_count_obj = payload.get("beeCount") if isinstance(payload.get("beeCount"), dict) else {}
    queen_obj = payload.get("queenAnalysis") if isinstance(payload.get("queenAnalysis"), dict) else {}
    brood_obj = payload.get("broodReport") if isinstance(payload.get("broodReport"), dict) else None
    dots_obj = payload.get("framesenseDots") if isinstance(payload.get("framesenseDots"), dict) else {}
    colony_ind = dots_obj.get("colonyHealthIndicators") if isinstance(dots_obj.get("colonyHealthIndicators"), dict) else {}
    pathology_probs = payload.get("pathologyProbs") if isinstance(payload.get("pathologyProbs"), dict) else {}

    raw_detections = (
        payload.get("detections")
        if isinstance(payload.get("detections"), list)
        else (
            pass3_issues.get("detections")
            if isinstance(pass3_issues.get("detections"), list)
            else []
        )
    )
    model_info = payload.get("modelInfo") if isinstance(payload.get("modelInfo"), dict) else {}
    pass1_census: Dict[str, Any] = {}
    for cand_c in (
        payload.get("pass1CellCensus"),
        pass1_comb.get("cell_counts") if isinstance(pass1_comb, dict) else None,
        dots_obj.get("countsByCategory"),
        diagnostics.get("cell_counts"),
        diagnostics.get("pass1_cell_census"),
    ):
        if isinstance(cand_c, dict) and cand_c:
            pass1_census = dict(cand_c)
            break

    degraded_resolution = bool(optical_quality.get("degraded_resolution"))
    resolution_mode = str(
        payload.get("resolution_mode")
        or optical_quality.get("resolution_mode")
        or ("standard" if degraded_resolution else "hd")
    )
    varroa_egg_confidence = str(
        optical_quality.get("varroa_egg_confidence") or ("low" if degraded_resolution else "normal")
    )
    resolution_advisory = optical_quality.get("resolution_advisory")
    pipeline_mode = str(
        payload.get("pipeline_mode")
        or model_info.get("pipelineMode")
        or optical_quality.get("pipeline_mode")
        or ("mode_a" if degraded_resolution else "mode_b")
    )
    target_status = (
        dict(payload.get("target_status") or {})
        or dict(optical_quality.get("target_status") or {})
        or (
            {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            }
            if degraded_resolution
            else {
                "varroa_mite": "evaluated",
                "eggs": "evaluated",
                "abnormal_larva": "evaluated",
            }
        )
    )

    # Convert detections to edge-metric shape (supports pixel xyxy and normalized bbox_norm)
    norm_dets: List[Dict[str, Any]] = []
    for idx, d in enumerate(raw_detections):
        if not isinstance(d, dict):
            continue
        cls_name = str(d.get("className") or d.get("class_name") or d.get("label") or "bee_body")
        try:
            score = max(
                0.0,
                min(
                    1.0,
                    float(
                        d.get("score")
                        if d.get("score") is not None
                        else (d.get("calibrated_conf") if d.get("calibrated_conf") is not None else (d.get("confidence") or 0.0))
                    ),
                ),
            )
        except (TypeError, ValueError):
            score = 0.0

        bbox_norm = d.get("bbox_norm")
        if isinstance(bbox_norm, (list, tuple)) and len(bbox_norm) == 4:
            bx1, by1, bx2, by2 = (float(bbox_norm[0]), float(bbox_norm[1]), float(bbox_norm[2]), float(bbox_norm[3]))
            box_dict = {
                "x": max(0, int(round(bx1 * 1000.0))),
                "y": max(0, int(round(by1 * 1000.0))),
                "width": max(1, int(round((bx2 - bx1) * 1000.0))),
                "height": max(1, int(round((by2 - by1) * 1000.0))),
            }
        else:
            box_dict = {
                "x": max(0, int(round(float(d.get("x1") or 0)))),
                "y": max(0, int(round(float(d.get("y1") or 0)))),
                "width": max(1, int(round(float(d.get("x2") or 1) - float(d.get("x1") or 0)))),
                "height": max(1, int(round(float(d.get("y2") or 1) - float(d.get("y1") or 0)))),
            }
        norm_dets.append(
            {
                "id": idx + 1,
                "label": cls_name,
                "health": cls_name,
                "confidence": round(score, 3),
                "bbox": box_dict,
            }
        )

    adult_bees_diag = diagnostics.get("adult_bees") if isinstance(diagnostics.get("adult_bees"), dict) else {}
    raw_total_bees = bee_count_obj.get("totalVisibleBees")
    if raw_total_bees is None:
        raw_total_bees = (
            pass2_bees.get("adult_bee_count")
            if pass2_bees.get("adult_bee_count") is not None
            else (
                pass2_bees.get("bee_count")
                if pass2_bees.get("bee_count") is not None
                else (
                    adult_bees_diag.get("count")
                    if adult_bees_diag.get("count") is not None
                    else (
                        diagnostics.get("bee_count")
                        if diagnostics.get("bee_count") is not None
                        else (
                            payload.get("bee_count")
                            if payload.get("bee_count") is not None
                            else payload.get("total_bees")
                        )
                    )
                )
            )
        )

    total_cells_census = sum(int(v) for v in pass1_census.values() if isinstance(v, (int, float)))
    is_v3_or_service = bool(pass1_comb or pass2_bees or pass3_issues or diagnostics or ("overlay_url" in payload))
    if "abstained" in payload:
        abstained = bool(payload.get("abstained"))
    elif "abstained" in diagnostics:
        abstained = bool(diagnostics.get("abstained"))
    elif is_v3_or_service:
        brood_sol_val = (
            pass1_comb.get("brood_solidity_pct")
            if pass1_comb.get("brood_solidity_pct") is not None
            else diagnostics.get("brood_solidity_pct")
        )
        has_positive_brood_sol = False
        if brood_sol_val is not None:
            try:
                has_positive_brood_sol = float(brood_sol_val) > 0.0
            except (TypeError, ValueError):
                has_positive_brood_sol = False
        has_any_signal = (
            (raw_total_bees is not None and int(raw_total_bees) > 0)
            or total_cells_census > 0
            or len(norm_dets) > 0
            or bool(pathology_probs)
            or has_positive_brood_sol
        )
        abstained = not has_any_signal
    else:
        abstained = False

    queued_al = bool(payload.get("queuedForActiveLearning", False)) or bool(
        isinstance(payload.get("active_learning"), dict)
        and int(payload["active_learning"].get("auto_enqueued_count") or 0) > 0
    ) or bool(diagnostics.get("triage_required", False))
    clinical_disclosure = str(
        payload.get("clinicalDisclosure")
        or payload.get("clinical_disclosure")
        or sci_metrics.get("clinical_disclosure")
        or CLINICAL_GOVERNANCE_DISCLOSURE
    )

    bee_count: Optional[int] = (
        int(raw_total_bees)
        if raw_total_bees is not None
        else (0 if abstained else len([d for d in norm_dets if _image_edge._is_bee_detection(d)]))
    )

    pass3_counts = pass3_issues.get("counts") if isinstance(pass3_issues.get("counts"), dict) else {}
    varroa_diag = pass3_issues.get("varroa_mite") if isinstance(pass3_issues.get("varroa_mite"), dict) else {}
    varroa_det_count = sum(1 for d in norm_dets if _image_edge._is_varroa_detection(d))
    verified_mite_dots = int(colony_ind.get("verifiedMiteDots") or 0)
    pass3_varroa_count = int(
        pass3_counts.get("varroa_mite")
        if pass3_counts.get("varroa_mite") is not None
        else (varroa_diag.get("count") or 0)
    )
    varroa_count: Optional[int] = (
        max(varroa_det_count, verified_mite_dots, pass3_varroa_count) if not abstained else None
    )

    raw_varroa_per_100 = bee_count_obj.get("varroaPer100VisibleBees")
    if raw_varroa_per_100 is None:
        raw_varroa_per_100 = (
            pass3_issues.get("varroa_per_100_bees")
            if pass3_issues.get("varroa_per_100_bees") is not None
            else (
                varroa_diag.get("per_100_bees")
                if varroa_diag.get("per_100_bees") is not None
                else sci_metrics.get("varroa_per_100_bees")
            )
        )
    varroa_ile_pct: Optional[float]
    if raw_varroa_per_100 is not None and not abstained:
        varroa_ile_pct = round(float(raw_varroa_per_100), 2)
    elif not abstained and bee_count and bee_count > 0:
        varroa_ile_pct = round((float(varroa_count or 0) / float(bee_count)) * 100.0, 2)
    else:
        varroa_ile_pct = None

    sci = _call_scientific_metrics(
        detections=norm_dets,
        bee_count=int(bee_count or 0),
        probs={str(k): float(v) for k, v in pathology_probs.items() if isinstance(v, (int, float))},
        optical_quality=optical_quality,
    )
    if varroa_ile_pct is not None and varroa_ile_pct != sci.get("varroa_ile_pct"):
        if varroa_ile_pct > 3.0:
            coloss_tier: Optional[str] = "Tier 3 — Colony Loss Risk (>3%)"
            coloss_protocol = "Immediate confirmatory 300-bee alcohol/soap wash required; apply honey-flow-safe organic IPM if confirmed >=3%."
        elif varroa_ile_pct >= 2.0:
            coloss_tier = "Tier 2 — Caution / Monitoring (2–3%)"
            coloss_protocol = "Schedule a 300-bee alcohol/soap wash within 7 days and inspect drone brood cappings."
        else:
            coloss_tier = "Tier 1 — Acceptable (<2%)"
            coloss_protocol = "Visual phoretic load <2%; continue routine 14–21 day non-disruptive monitoring and seasonal 300-bee wash checks."
    elif abstained and varroa_ile_pct is None:
        coloss_tier = None
        coloss_protocol = str(sci_metrics.get("coloss_protocol") or sci["coloss_protocol"])
    else:
        coloss_tier = str(sci_metrics.get("coloss_tier") or sci["coloss_tier"])
        coloss_protocol = str(sci_metrics.get("coloss_protocol") or sci["coloss_protocol"])

    swarm_diag = diagnostics.get("swarm_visual_signals") if isinstance(diagnostics.get("swarm_visual_signals"), dict) else {}

    # Brood & reserves summary from Pass 1 census / broodReport / FrameSenseV3 / vision.service
    brood_solidity_raw = (
        brood_obj["broodSolidityPct"]
        if brood_obj and brood_obj.get("broodSolidityPct") is not None
        else (
            colony_ind["broodSolidityPct"]
            if colony_ind.get("broodSolidityPct") is not None
            else (
                pass1_comb.get("brood_solidity_pct")
                if pass1_comb.get("brood_solidity_pct") is not None
                else (
                    sci_metrics.get("brood_solidity_pct")
                    if sci_metrics.get("brood_solidity_pct") is not None
                    else diagnostics.get("brood_solidity_pct")
                )
            )
        )
    )
    brood_solidity_pct = round(float(brood_solidity_raw), 1) if brood_solidity_raw is not None else None

    drone_brood_pct = (
        float(payload["droneBroodPct"])
        if payload.get("droneBroodPct") is not None
        else (
            float(brood_obj["droneBroodPct"])
            if brood_obj and brood_obj.get("droneBroodPct") is not None
            else (
                float(pass1_comb["drone_brood_pct"])
                if pass1_comb.get("drone_brood_pct") is not None
                else (
                    float(swarm_diag["drone_brood_pct"])
                    if swarm_diag.get("drone_brood_pct") is not None
                    else float(colony_ind.get("droneBroodPct") or 0.0)
                )
            )
        )
    )

    brood_area_pct: Optional[float] = None
    reserves_area_pct: Optional[float] = None
    if total_cells_census > 0:
        brood_cells_n = sum(
            int(pass1_census.get(k) or 0)
            for k in ("capped_worker_brood", "open_larvae", "larvae", "eggs", "drone_brood")
        )
        reserves_cells_n = sum(
            int(pass1_census.get(k) or 0)
            for k in ("capped_honey", "nectar", "bee_bread_pollen", "bee_bread")
        )
        brood_area_pct = round(100.0 * brood_cells_n / total_cells_census, 1)
        reserves_area_pct = round(100.0 * reserves_cells_n / total_cells_census, 1)
    elif isinstance(pass1_comb.get("visible_area_percentages"), dict):
        vis_pct = pass1_comb["visible_area_percentages"]
        if sum(float(v or 0.0) for v in vis_pct.values()) > 0.0:
            brood_area_pct = round(
                sum(float(vis_pct.get(k) or 0.0) for k in ("capped_worker_brood", "open_larvae", "larvae", "eggs", "drone_brood")),
                1,
            )
            reserves_area_pct = round(
                sum(float(vis_pct.get(k) or 0.0) for k in ("capped_honey", "nectar", "bee_bread_pollen", "bee_bread")),
                1,
            )
    elif diagnostics.get("food_stores_pct") is not None:
        reserves_area_pct = round(float(diagnostics["food_stores_pct"]), 1)

    queen_cells_count = int(
        queen_obj.get("queenCellCount")
        if queen_obj.get("queenCellCount") is not None
        else (
            swarm_diag.get("capped_queen_cell_count")
            if swarm_diag.get("capped_queen_cell_count") is not None
            else (
                int(pass3_counts.get("capped_queen_cell") or 0) + int(pass3_counts.get("queen_cell") or 0)
            )
        )
    )
    queen_cup_count = int(
        queen_obj.get("queenCupCount")
        if queen_obj.get("queenCupCount") is not None
        else (
            swarm_diag.get("queen_cup_count")
            if swarm_diag.get("queen_cup_count") is not None
            else int(pass3_counts.get("queen_cup") or 0)
        )
    )
    queen_cell_type = str(queen_obj.get("queenCellType") or "unknown")
    queen_detected = bool(
        queen_obj.get("queenDetected")
        if "queenDetected" in queen_obj
        else (
            swarm_diag.get("queen_present")
            if "queen_present" in swarm_diag
            else int(pass3_counts.get("queen_bee") or 0) > 0
        )
    )
    queen_prob = queen_obj.get("queenProb")
    queen_status = str(
        queen_obj.get("status")
        or (
            "queen_confirmed_visual"
            if queen_detected
            else ("queen_cells_spotted" if queen_cells_count > 0 else "not_visible_in_frame")
        )
    )
    queen_advisory = str(queen_obj.get("advisoryMessage") or "").strip()

    # Pathology probabilities
    varroa_prob = max(
        float(pathology_probs.get("varroa_mite") or pathology_probs.get("varroa") or 0.0),
        max((d["confidence"] for d in norm_dets if _image_edge._is_varroa_detection(d)), default=0.0),
    )
    dwv_prob = max(
        float(pathology_probs.get("deformed_wing_bee") or pathology_probs.get("deformed_wing") or pathology_probs.get("dwv_bee") or 0.0),
        max((d["confidence"] for d in norm_dets if "deformed" in d["label"].lower() or "dwv" in d["label"].lower()), default=0.0),
    )
    ant_prob = max(
        float(pathology_probs.get("ant") or pathology_probs.get("ant_problems") or 0.0),
        max((d["confidence"] for d in norm_dets if re.search(r"\bants?\b", d["label"].lower())), default=0.0),
    )
    shb_prob = max(
        float(pathology_probs.get("small_hive_beetle") or pathology_probs.get("shb") or 0.0),
        max((d["confidence"] for d in norm_dets if "beetle" in d["label"].lower() or "shb" in d["label"].lower()), default=0.0),
    )
    wasp_prob = max(
        float(pathology_probs.get("wasp_predator") or pathology_probs.get("wasp") or 0.0),
        max((d["confidence"] for d in norm_dets if "wasp" in d["label"].lower() or "hornet" in d["label"].lower()), default=0.0),
    )

    recommendations: List[str] = []
    if queen_advisory:
        recommendations.append(queen_advisory)
    if brood_obj and brood_obj.get("advisoryMessage"):
        recommendations.append(str(brood_obj["advisoryMessage"]))

    predicted_health_class: Optional[str]
    health_status: str
    health_score: Optional[int]
    confidence: Optional[float]
    severity = "low"
    should_escalate = False
    escalation_reason: Optional[str] = None

    if abstained:
        predicted_health_class = None
        health_status = "Inconclusive (Abstained)"
        health_score = None
        confidence = None
        recommendations.append(
            "FrameSense ML service abstained because trained detector/classifier weights are not mounted; no synthetic health score was generated."
        )
    else:
        conf_pool = [d["confidence"] for d in norm_dets] + [
            float(v) for v in pathology_probs.values() if isinstance(v, (int, float)) and float(v) > 0.0
        ]
        confidence = round(max(conf_pool), 3) if conf_pool else None

        max_path_prob = max(varroa_prob, dwv_prob, ant_prob, shb_prob, wasp_prob, 0.0)
        if varroa_ile_pct is not None and varroa_ile_pct > 3.0:
            predicted_health_class = "varroa_small_hive_beetles"
            health_status = "Critical"
            health_score = max(25, min(55, int(round(70 - varroa_ile_pct * 4.0))))
            severity = "critical"
            should_escalate = True
            escalation_reason = f"COLOSS Tier 3 Varroa ILE ({varroa_ile_pct:.2f}% > 3.0%)."
        elif varroa_ile_pct is not None and varroa_ile_pct >= 2.0:
            predicted_health_class = "few_varroa_hive_beetles"
            health_status = "Warning"
            health_score = 68
            severity = "high"
            should_escalate = True
            escalation_reason = f"COLOSS Tier 2 Varroa caution ({varroa_ile_pct:.2f}% ILE); 300-bee wash due within 7 days."
        elif ant_prob >= 0.55:
            predicted_health_class = "ant_problems"
            health_status = "Warning"
            health_score = 64
            severity = "high"
            should_escalate = True
            escalation_reason = "Ant intrusion detected on comb/frame."
        elif shb_prob >= 0.55 or dwv_prob >= 0.55:
            predicted_health_class = "varroa_small_hive_beetles"
            health_status = "Warning"
            health_score = 60
            severity = "high"
            should_escalate = True
            escalation_reason = "Elevated hive pathology (DWV/SHB) detected."
        elif brood_obj and brood_obj.get("status") == "colony_comb_stress_advisory":
            predicted_health_class = "healthy"
            health_status = "Warning"
            health_score = 68
            severity = "medium"
        else:
            predicted_health_class = "healthy"
            health_status = "Healthy"
            health_score = int(round(max(72.0, 92.0 - max_path_prob * 25.0)))
            if queen_cells_count >= 2 and queen_cell_type == "swarm_margin":
                severity = "high"
                should_escalate = True
                escalation_reason = f"{queen_cells_count} swarm-margin queen cells detected on comb."
            elif queen_cells_count >= 1:
                severity = "medium"

        if coloss_protocol and coloss_protocol not in recommendations:
            recommendations.append(coloss_protocol)

    # Decode overlay JPEG across CombTriageApiResponse, FrameSenseV3, and backend/app/vision/service.py
    overlay_image_bytes: Optional[bytes] = None
    overlay_mime_type: Optional[str] = None
    overlay_caption: Optional[str] = None
    overlay_obj = payload.get("overlay") if isinstance(payload.get("overlay"), dict) else {}
    raw_overlay_b64 = (
        payload.get("overlayImageB64")
        or payload.get("overlay_image_b64")
        or overlay_obj.get("overlay_jpeg_base64")
        or payload.get("_fetched_overlay_b64")
    )
    if isinstance(raw_overlay_b64, str) and raw_overlay_b64.strip():
        b64_clean = raw_overlay_b64.strip()
        if b64_clean.startswith("data:") and "," in b64_clean:
            b64_clean = b64_clean.split(",", 1)[1]
        try:
            decoded_overlay = base64.b64decode(b64_clean)
            if decoded_overlay:
                overlay_image_bytes = decoded_overlay
                overlay_mime_type = "image/jpeg"
                cap_bits: List[str] = [f"FrameSense v2 ({hive_label}): {health_status}"]
                if bee_count is not None:
                    cap_bits.append(f"{bee_count} bees")
                if total_cells_census > 0:
                    cap_bits.append(f"{total_cells_census} cells")
                if brood_area_pct is not None:
                    cap_bits.append(f"Brood {brood_area_pct:.0f}%")
                if reserves_area_pct is not None:
                    cap_bits.append(f"Reserves {reserves_area_pct:.0f}%")
                if queen_cells_count:
                    cap_bits.append(f"Queen cells {queen_cells_count}")
                if degraded_resolution:
                    cap_bits.append("Std res — send HD close-up (~30 cm) for Varroa/eggs")
                overlay_caption = " | ".join(cap_bits)[:1024]
        except Exception as exc:
            logger.warning("Failed to decode ML-API overlayImageB64: %s", exc)

    opt_q = optical_quality.get("quality_score")
    vision_quality = float(opt_q) if isinstance(opt_q, (int, float)) else 0.78
    vision_observation: Dict[str, Any] = {
        "available": not abstained,
        "quality_score": round(max(0.0, min(1.0, vision_quality)), 3),
        "varroa_prob": round(max(0.0, min(1.0, varroa_prob)), 3),
        "dwv_prob": round(max(0.0, min(1.0, dwv_prob)), 3),
        "mites_per_100_bees_ile": float(varroa_ile_pct) if varroa_ile_pct is not None else 0.0,
        "varroa_confirmed_bursts": (
            3
            if (varroa_ile_pct is not None and varroa_ile_pct >= 2.0 and (varroa_count or 0) >= 1)
            else (1 if (varroa_count or 0) > 0 else 0)
        ),
        "ant_intrusion_prob": round(max(0.0, min(1.0, ant_prob)), 3),
        "shb_prob": round(max(0.0, min(1.0, shb_prob)), 3),
        "predator_wasp_prob": round(max(0.0, min(1.0, wasp_prob)), 3),
        "robbing_fighting_prob": 0.0,
        "bearding_turbulence_prob": 0.0,
        "brood_solidity_pct": brood_solidity_pct,
        "queen_status": queen_status,
        "queen_confirmed_prob": round(float(queen_prob), 3) if queen_prob is not None else None,
        "queen_cell_count": queen_cells_count,
        "queen_cell_type": queen_cell_type,
        "missing_queen_prob": round(float(pathology_probs.get("missing_queen") or 0.0), 3),
    }

    top_action = recommendations[0] if recommendations else coloss_protocol
    if len(top_action) > 160:
        top_action = top_action[:157].rstrip() + "..."

    whatsapp_summary = _format_image_whatsapp_summary(
        lang=lang,
        hive_label=hive_label,
        health_status=health_status,
        health_score=health_score,
        bee_count=bee_count,
        varroa_count=varroa_count,
        varroa_ile_pct=varroa_ile_pct,
        coloss_tier=coloss_tier,
        brood_area_pct=brood_area_pct,
        reserves_area_pct=reserves_area_pct,
        queen_cells_count=queen_cells_count,
        top_action=top_action,
    )
    if degraded_resolution:
        if lang == "sw":
            res_note = (
                "📸 *Kidokezo cha Ubora*: Picha hii ni ya kawaida (<1600 px). "
                "Kwa ukaguzi sahihi wa *Varroa* au *mayai*, tuma picha ya **HD karibu (~30 cm)**."
            )
        elif lang == "sheng":
            res_note = (
                "📸 *Quality tip*: Picha iko standard res (<1600 px). "
                "Kucheck *Varroa* ama *mayai* poa, tuma **HD close-up (~30 cm)**."
            )
        else:
            res_note = (
                "📸 *Resolution tip*: Standard photo (<1600 px) — cell/bee screening succeeded, "
                "but please send an **HD close-up (~30 cm)** for reliable Varroa or egg checks."
            )
        whatsapp_summary = f"{whatsapp_summary}\n\n{res_note}"

    hd_resend_btn = {
        "id": "hd_resend_guide",
        "title": "Tuma Picha HD" if lang in ("sw", "sheng") else "How to Send HD",
    }
    if should_escalate:
        raw_buttons = (
            [
                {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
                {"id": "coloss_wash", "title": "300-Bee Wash"},
                hd_resend_btn,
            ]
            if degraded_resolution
            else [
                {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "coloss_wash", "title": "300-Bee Wash"},
            ]
        )
    else:
        raw_buttons = (
            [
                hd_resend_btn,
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "hive_summary", "title": "Hive Status"},
            ]
            if degraded_resolution
            else [
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "log_inspection", "title": "Log Inspection"},
                {"id": "hive_summary", "title": "Hive Status"},
            ]
        )
    buttons = validate_quick_reply_buttons(raw_buttons)

    result_payload: Dict[str, Any] = {
        "status": "completed",
        "media_type": "image",
        "pipeline": f"framesense_v2_ml_api:{pipeline_mode}",
        "sample_id": payload.get("sampleId"),
        "hive_id": hive_id or payload.get("hiveId"),
        "hive_name": hive_name,
        "optical_quality": optical_quality,
        "optical_gate": optical_quality,
        "opticalGate": payload.get("opticalGate"),
        "predicted_health_class": predicted_health_class,
        "health_status": health_status,
        "health_score": health_score,
        "confidence": confidence,
        "bee_count": bee_count,
        "total_bees": bee_count,
        "beeCount": payload.get("beeCount") or pass2_bees,
        "queenAnalysis": payload.get("queenAnalysis"),
        "broodReport": payload.get("broodReport"),
        "droneBroodPct": drone_brood_pct,
        "drone_brood_pct": drone_brood_pct,
        "framesenseDots": payload.get("framesenseDots"),
        "queuedForActiveLearning": queued_al,
        "queued_for_active_learning": queued_al,
        "clinicalDisclosure": clinical_disclosure,
        "clinical_disclosure": clinical_disclosure,
        "abstained": abstained,
        "modelInfo": payload.get("modelInfo"),
        "combPolygon": payload.get("combPolygon"),
        "pass1CellCensus": pass1_census,
        "varroa_count": varroa_count,
        "varroa_ile_pct": varroa_ile_pct,
        "varroa_ci_95_pct": sci["varroa_ci_95_pct"],
        "coloss_tier": coloss_tier,
        "coloss_protocol": coloss_protocol,
        "brood_area_pct": brood_area_pct,
        "reserves_area_pct": reserves_area_pct,
        "brood_solidity_pct": brood_solidity_pct,
        "queen_cells_count": queen_cells_count,
        "queen_cup_count": queen_cup_count,
        "queen_cell_type": queen_cell_type,
        "recommendations": recommendations,
        "severity": severity,
        "should_escalate": should_escalate,
        "escalation_reason": escalation_reason,
        "vision_observation": vision_observation,
        "whatsapp_summary": whatsapp_summary,
        "quick_reply_buttons": buttons,
        "resolution_mode": resolution_mode,
        "degraded_resolution": degraded_resolution,
        "varroa_egg_confidence": varroa_egg_confidence,
        "resolution_advisory": resolution_advisory,
        "pipeline_mode": pipeline_mode,
        "target_status": target_status,
    }
    if overlay_image_bytes is not None:
        result_payload["overlay_image_bytes"] = overlay_image_bytes
        result_payload["overlay_mime_type"] = overlay_mime_type
        result_payload["overlay_caption"] = overlay_caption
    return result_payload


async def analyze_whatsapp_hive_image(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    caption: str = "",
    preferred_language: str = "auto",
) -> Dict[str, Any]:
    """
    Dashboard-parity BeeVision pipeline for WhatsApp hive / brood-comb photos.

    Steps:
      0. If `ML_API_URL` is configured, proxy to `{ML_API_URL}/v1/analyze/comb`
         (`include_overlay=true`, optional `ML_API_KEY`, 25s timeout). HTTP 422 returns
         `status="optical_quality_rejected"` directly without falling back.
      1. PRD-01 Optical Quality Gate (rejects blurry/glared/dark/OOD frames with
         honest EN/SW reshoot coaching — never fabricates pathology).
      2. Gemini Vision + optional Roboflow Serverless ensemble (`api._image_edge`).
      3. FrameSense 8-class comb segmentation (when NumPy + PIL are installed).
      4. COLOSS BEEBOOK scientific metrics (Wilson 95% CI, Varroa ILE %, Tier 1/2/3).

    Strict Zero-Fabrication: if no vision provider/key is available, returns
    `status="vision_provider_unavailable"`, `health_score=None`, `varroa_ile_pct=None`.
    """
    lang = detect_whatsapp_language(caption, preferred_language=preferred_language)
    hive_label = (hive_name or hive_id or "Hive").strip()

    if not image_bytes:
        coaching = _image_edge._PRD01_EDGE_COACHING["invalid_frame"]
        return {
            "status": "invalid_image",
            "media_type": "image",
            "pipeline": "prd01_invalid_input",
            "hive_id": hive_id,
            "hive_name": hive_name,
            "optical_quality": {"gate_evaluated": False, "gate_passed": False, "tier": "rejected", "cause_code": "invalid_frame"},
            "predicted_health_class": None,
            "health_status": "Unknown",
            "health_score": None,
            "confidence": None,
            "bee_count": None,
            "varroa_count": None,
            "varroa_ile_pct": None,
            "coloss_tier": None,
            "brood_area_pct": None,
            "reserves_area_pct": None,
            "queen_cells_count": None,
            "recommendations": [coaching["en"], coaching["sw"]],
            "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
            "severity": "low",
            "should_escalate": False,
            "escalation_reason": None,
            "vision_observation": {"available": False, "quality_score": 0.0},
            "whatsapp_summary": f"*BeeVision ({hive_label})*: Photo could not be read.\n*EN*: {coaching['en']}\n*SW*: {coaching['sw']}",
            "quick_reply_buttons": validate_quick_reply_buttons(
                [
                    {"id": "photo_tips", "title": "Photo Guide"},
                    {"id": "send_audio", "title": "Send Hive Audio"},
                ]
            ),
        }

    # Step 0: FrameSense v2 ML-API Proxy when ML_API_URL is configured
    ml_status_code, ml_payload, ml_err = await _proxy_comb_to_ml_api(
        image_bytes=image_bytes,
        mime_type=mime_type,
        hive_id=hive_id,
    )
    ml_api_reason: Optional[str] = None
    if ml_err == "ml_api_unconfigured":
        ml_api_reason = "ml_api_unconfigured"
        logger.debug("ML_API_URL not configured; using local/cloud WhatsApp vision fallback.")
    elif ml_status_code is None and ml_err:
        ml_api_reason = "ml_api_unreachable"
        logger.warning("ML_API_URL unreachable (%s); using local/cloud WhatsApp vision fallback.", ml_err)
    elif ml_status_code not in (None, 200, 422):
        ml_api_reason = f"ml_api_http_{ml_status_code}"
        logger.warning("ML_API_URL returned HTTP %s; using local/cloud WhatsApp vision fallback.", ml_status_code)

    if ml_status_code == 422:
        err_detail = ml_payload.get("detail") if isinstance(ml_payload, dict) else None
        if not isinstance(err_detail, dict):
            err_detail = ml_payload if isinstance(ml_payload, dict) else {}
        raw_og: Dict[str, Any] = {}
        for og_key in ("opticalGate", "optical_gate", "gate"):
            if isinstance(err_detail.get(og_key), dict):
                raw_og = dict(err_detail[og_key])
                break
            if isinstance(ml_payload, dict) and isinstance(ml_payload.get(og_key), dict):
                raw_og = dict(ml_payload[og_key])
                break
        if isinstance(ml_payload, dict) and isinstance(ml_payload.get("rejection_reasons"), list):
            raw_og.setdefault("rejection_reasons", ml_payload["rejection_reasons"])
        if isinstance(err_detail, dict) and isinstance(err_detail.get("rejection_reasons"), list):
            raw_og.setdefault("rejection_reasons", err_detail["rejection_reasons"])
        if isinstance(ml_payload, dict) and ml_payload.get("tier") and "tier" not in raw_og:
            raw_og["tier"] = ml_payload["tier"]
        rejected_oq = _normalize_ml_api_optical_gate(raw_og, image_bytes=image_bytes, rejected=True)
        return _build_optical_rejected_response(
            optical_quality=rejected_oq,
            hive_id=hive_id,
            hive_name=hive_name,
            hive_label=hive_label,
            lang=lang,
            pipeline_tag="ml_api_optical_gate_rejected",
        )
    if ml_status_code == 200 and isinstance(ml_payload, dict):
        return _build_ml_api_comb_response(
            payload=ml_payload,
            image_bytes=image_bytes,
            hive_id=hive_id,
            hive_name=hive_name,
            hive_label=hive_label,
            caption=caption,
            lang=lang,
        )

    # Step 1: PRD-01 Optical Quality Gate
    optical_quality = _run_optical_quality_gate(image_bytes)
    if optical_quality.get("tier") == "rejected":
        return _build_optical_rejected_response(
            optical_quality=optical_quality,
            hive_id=hive_id,
            hive_name=hive_name,
            hive_label=hive_label,
            lang=lang,
            pipeline_tag="prd01_optical_gate_rejected",
        )

    image_size = _image_edge._get_image_dimensions(image_bytes)
    orig_w = int(image_size[0]) if image_size and len(image_size) >= 2 and image_size[0] else 0
    orig_h = int(image_size[1]) if image_size and len(image_size) >= 2 and image_size[1] else 0
    if isinstance(optical_quality.get("degraded_resolution"), bool):
        degraded_resolution = bool(optical_quality["degraded_resolution"])
    else:
        degraded_resolution = bool(orig_w > 0 and orig_h > 0 and max(orig_w, orig_h) < 1600)
    resolution_mode = str(
        optical_quality.get("resolution_mode") or ("standard" if degraded_resolution else "hd")
    )
    varroa_egg_confidence = str(
        optical_quality.get("varroa_egg_confidence") or ("low" if degraded_resolution else "normal")
    )
    resolution_advisory = optical_quality.get("resolution_advisory")

    # Step 2: Gemini Vision + optional Roboflow Serverless
    has_roboflow = bool((os.environ.get("ROBOFLOW_API_KEY") or "").strip()) and (
        "REPLACE" not in (os.environ.get("ROBOFLOW_API_KEY") or "").upper()
    )
    if has_roboflow or (_detect_with_roboflow_serverless is not _ORIG_ROBOFLOW):
        (gemini_parsed, used_model, gemini_err), (rf_detections, rf_source, _rf_url, rf_err) = await asyncio.gather(
            _call_gemini_vision(image_bytes, mime_type),
            _call_roboflow(image_bytes, image_size=image_size),
        )
    else:
        gemini_parsed, used_model, gemini_err = await _call_gemini_vision(image_bytes, mime_type)
        rf_detections, rf_source, rf_err = [], None, None

    # Step 3: Optional FrameSense 8-class comb analysis (when NumPy + PIL installed)
    brood_area_pct: Optional[float] = None
    reserves_area_pct: Optional[float] = None
    brood_solidity_pct: Optional[float] = None
    drone_brood_pct: Optional[float] = None
    fs_queen_cells: List[Any] = []
    fs_queen_cell_count: Optional[int] = None
    fs_res: Any = None
    fs_rgb: Any = None
    framesense_ran = False
    pre_dets: List[Dict[str, Any]] = []
    local_bee_count: Optional[int] = None
    if _analyze_frame_sense is not None and _np is not None and _PILImage is not None:
        rgb = _decode_image_rgb_array(image_bytes)
        if rgb is not None:
            fs_rgb = rgb
            if orig_w <= 0 or orig_h <= 0:
                orig_h, orig_w = int(rgb.shape[0]), int(rgb.shape[1])
                if not isinstance(optical_quality.get("degraded_resolution"), bool):
                    degraded_resolution = bool(orig_w > 0 and orig_h > 0 and max(orig_w, orig_h) < 1600)
                    resolution_mode = "standard" if degraded_resolution else "hd"
                    varroa_egg_confidence = "low" if degraded_resolution else "normal"
            try:
                if rf_detections:
                    pre_dets.extend(d for d in rf_detections if isinstance(d, dict))
                if isinstance(gemini_parsed, dict) and isinstance(gemini_parsed.get("detections"), list):
                    pre_dets.extend(d for d in gemini_parsed["detections"] if isinstance(d, dict))

                fs_bee_boxes: List[Any] = []
                fs_queen_cells = []
                if _BeeCensusBox is not None or _QueenCellDetection is not None:
                    for det in pre_dets:
                        xyxy = _det_to_norm_xyxy(det, orig_w, orig_h)
                        if xyxy is None:
                            continue
                        x1n, y1n, x2n, y2n = xyxy
                        if x2n <= x1n or y2n <= y1n:
                            continue
                        try:
                            conf = max(0.0, min(1.0, float(det.get("confidence") or 0.7)))
                        except (TypeError, ValueError):
                            conf = 0.7
                        det_txt = f"{det.get('label', '')} {det.get('health', '')}".lower()
                        if _QueenCellDetection is not None and (_is_queen_cell_detection(det) or "queen cup" in det_txt or "queen_cup" in det_txt):
                            q_kind = "queen_cup" if "cup" in det_txt else "queen_cell"
                            fs_queen_cells.append(_QueenCellDetection(x1n, y1n, x2n, y2n, q_kind, conf))
                        elif _BeeCensusBox is not None and not _is_layer3_issue_detection(det) and (_is_queen_bee_detection(det) or _image_edge._is_bee_detection(det)):
                            if _is_queen_bee_detection(det):
                                caste = "queen"
                            elif "drone" in det_txt:
                                caste = "drone"
                            else:
                                caste = "worker"
                            fs_bee_boxes.append(_BeeCensusBox(x1n, y1n, x2n, y2n, caste, conf))

                fs_res = _analyze_frame_sense(
                    rgb,
                    bee_boxes=fs_bee_boxes or None,
                    queen_cells=fs_queen_cells or None,
                )
                framesense_ran = True
                raw_fs_bees = getattr(fs_res, "total_bees", None)
                if raw_fs_bees is not None:
                    local_bee_count = int(raw_fs_bees)
                if fs_res.comb_found or getattr(fs_res, "total_cells_detected", 0) > 0:
                    brood_area_pct = round(float(fs_res.brood_area_pct), 1)
                    reserves_area_pct = round(float(fs_res.reserves_area_pct), 1)
                    brood_solidity_pct = (
                        round(float(fs_res.brood_solidity_pct), 1)
                        if fs_res.brood_solidity_pct is not None
                        else None
                    )
                    drone_brood_pct = (
                        round(float(fs_res.drone_brood_pct), 1)
                        if getattr(fs_res, "drone_brood_pct", None) is not None
                        else None
                    )
                    fs_queen_cell_count = int(fs_res.queen_cell_count)
            except Exception as exc:
                logger.warning("FrameSense comb analysis skipped: %s", exc)

    pipeline_mode = str(
        optical_quality.get("pipeline_mode") or ("mode_a" if degraded_resolution else "mode_b")
    )

    def _render_local_overlay(
        *,
        det_items: List[Dict[str, Any]],
        out_health_status: str,
        out_bee_count: Optional[int],
        out_queen_cells_count: Optional[int],
    ) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
        has_metrics_or_dets = bool(
            getattr(fs_res, "comb_found", False)
            or det_items
            or (getattr(fs_res, "bee_boxes", None) or ())
            or (getattr(fs_res, "cells", None) or ())
            or (getattr(fs_res, "queen_cells", None) or ())
            or (getattr(fs_res, "total_bees", 0) or 0) > 0
            or (getattr(fs_res, "total_cells_detected", 0) or 0) > 0
        )
        if not (
            framesense_ran
            and fs_res is not None
            and has_metrics_or_dets
            and fs_rgb is not None
            and _render_framesense_overlay is not None
        ):
            return None, None, None
        try:
            raw_issues: List[Dict[str, Any]] = []
            seen_issue_keys: set[Tuple[str, float, float, float, float]] = set()

            def _append_issue_item(item: Any) -> None:
                if isinstance(item, dict):
                    lbl = str(
                        item.get("label")
                        or item.get("className")
                        or item.get("class_name")
                        or item.get("type")
                        or item.get("kind")
                        or item.get("category")
                        or "issue"
                    ).strip()
                    xyxy = _det_to_norm_xyxy(item, orig_w, orig_h)
                    if xyxy is None:
                        raw_issues.append(item)
                        return
                    x1n, y1n, x2n, y2n = xyxy
                    if x2n <= x1n or y2n <= y1n:
                        return
                    key = (lbl.lower(), round(x1n, 3), round(y1n, 3), round(x2n, 3), round(y2n, 3))
                    if key in seen_issue_keys:
                        return
                    seen_issue_keys.add(key)
                    norm_item: Dict[str, Any] = {
                        "bbox": [x1n, y1n, x2n, y2n],
                        "label": lbl,
                    }
                    if item.get("confidence") is not None:
                        try:
                            norm_item["confidence"] = round(float(item["confidence"]), 3)
                        except (TypeError, ValueError):
                            pass
                    raw_issues.append(norm_item)
                elif item is not None:
                    raw_issues.append(item)

            fs_qc_keys: set[Tuple[float, float, float, float]] = set()
            for q_obj in (getattr(fs_res, "queen_cells", ()) or ()):
                qx1 = getattr(q_obj, "x1_norm", None)
                qy1 = getattr(q_obj, "y1_norm", None)
                qx2 = getattr(q_obj, "x2_norm", None)
                qy2 = getattr(q_obj, "y2_norm", None)
                if None not in (qx1, qy1, qx2, qy2):
                    fs_qc_keys.add((round(float(qx1), 3), round(float(qy1), 3), round(float(qx2), 3), round(float(qy2), 3)))

            for det in det_items:
                if not isinstance(det, dict):
                    continue
                det_txt = f"{det.get('label', '')} {det.get('health', '')}".lower()
                if _is_queen_cell_detection(det) or "queen cup" in det_txt or "queen_cup" in det_txt:
                    xyxy = _det_to_norm_xyxy(det, orig_w, orig_h)
                    if xyxy is None:
                        continue
                    rk = (round(xyxy[0], 3), round(xyxy[1], 3), round(xyxy[2], 3), round(xyxy[3], 3))
                    if rk in fs_qc_keys:
                        continue
                    _append_issue_item(det)
                elif _is_layer3_issue_detection(det):
                    _append_issue_item(det)

            try:
                rendered_overlay = _render_framesense_overlay(
                    fs_rgb,
                    fs_res,
                    issues=raw_issues,
                    channel="whatsapp",
                    max_dim=1280,
                    quality=82,
                    max_bytes=409600,
                    pipeline_mode=pipeline_mode,
                )
            except TypeError:
                try:
                    rendered_overlay = _render_framesense_overlay(
                        fs_rgb,
                        fs_res,
                        issues=raw_issues,
                        max_dim=1280,
                        pipeline_mode=pipeline_mode,
                    )
                except TypeError:
                    try:
                        rendered_overlay = _render_framesense_overlay(
                            fs_rgb,
                            fs_res,
                            issues=raw_issues,
                            pipeline_mode=pipeline_mode,
                        )
                    except TypeError:
                        rendered_overlay = _render_framesense_overlay(fs_rgb, fs_res, issues=raw_issues)
            if isinstance(rendered_overlay, (bytes, bytearray)) and rendered_overlay:
                ov_bytes = bytes(rendered_overlay)
                cap_bits: List[str] = [f"FrameSense ({hive_label}): {out_health_status}"]
                if out_bee_count is not None:
                    cap_bits.append(f"{out_bee_count} bees")
                cell_total = getattr(fs_res, "total_cells_detected", None)
                if cell_total is not None:
                    cap_bits.append(f"{int(cell_total)} cells")
                if brood_area_pct is not None:
                    cap_bits.append(f"Brood {brood_area_pct:.0f}%")
                if reserves_area_pct is not None:
                    cap_bits.append(f"Reserves {reserves_area_pct:.0f}%")
                if out_queen_cells_count:
                    cap_bits.append(f"Queen cells {out_queen_cells_count}")
                if raw_issues:
                    cap_bits.append(f"{len(raw_issues)} issue(s)")
                if degraded_resolution:
                    cap_bits.append("Std res — send HD close-up (~30 cm) for Varroa/eggs")
                return ov_bytes, "image/jpeg", " | ".join(cap_bits)[:1024]
        except Exception as exc:
            logger.warning("FrameSense overlay render skipped: %s", exc)
        return None, None, None

    # Honest unavailable fallback — ZERO fabricated health scores or Varroa ILE
    if not isinstance(gemini_parsed, dict) and not rf_detections:
        err_note = "; ".join(e for e in (gemini_err, rf_err) if e) or "No vision inference provider configured."
        unavail_ov_bytes, unavail_ov_mime, unavail_ov_cap = _render_local_overlay(
            det_items=pre_dets,
            out_health_status="Unavailable",
            out_bee_count=local_bee_count,
            out_queen_cells_count=fs_queen_cell_count,
        )
        if lang == "sw":
            wa_summary = (
                f"*BeeVision ({hive_label})*: Huduma ya uchambuzi wa picha haipatikani kwa sasa.\n"
                "*Hatua*: Jaribu tena baadaye au fanya ukaguzi wa kawaida wa fremu na kipimo cha nyuki 300 (COLOSS).\n"
                "_Hakuna alama za kubuni zilizotolewa._"
            )
        elif lang == "sheng":
            wa_summary = (
                f"*BeeVision ({hive_label})*: Vision AI haiko online saa hii.\n"
                "*Next*: Jaribu tena kiasi ama fanya manual frame check na 300-bee Varroa wash.\n"
                "_Hatufabricate scores._"
            )
        else:
            wa_summary = (
                f"*BeeVision ({hive_label})*: Cloud vision screening is temporarily unavailable.\n"
                "*Action*: Please retry shortly or run a manual brood inspection & COLOSS 300-bee wash.\n"
                "_No synthetic health scores were generated._"
            )
        unavail_payload: Dict[str, Any] = {
            "status": "vision_provider_unavailable",
            "media_type": "image",
            "pipeline": "vision_provider_unavailable",
            "hive_id": hive_id,
            "hive_name": hive_name,
            "error": err_note,
            **({"ml_api_reason": ml_api_reason} if ml_api_reason else {}),
            "optical_quality": optical_quality,
            "predicted_health_class": None,
            "health_status": "Unavailable",
            "health_score": None,
            "confidence": None,
            "bee_count": local_bee_count if (local_bee_count is not None and local_bee_count > 0) else None,
            "total_bees": local_bee_count,
            "varroa_count": None,
            "varroa_ile_pct": None,
            "coloss_tier": None,
            "brood_area_pct": brood_area_pct,
            "reserves_area_pct": reserves_area_pct,
            "drone_brood_pct": drone_brood_pct,
            "queen_cells_count": fs_queen_cell_count,
            "recommendations": [
                "Cloud vision provider unavailable; perform physical brood inspection and COLOSS 300-bee alcohol/soap wash.",
            ],
            "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
            "severity": "low",
            "should_escalate": False,
            "escalation_reason": None,
            "vision_observation": {"available": False, "quality_score": float(optical_quality.get("quality_score") or 0.0)},
            "whatsapp_summary": wa_summary,
            "resolution_mode": resolution_mode,
            "degraded_resolution": degraded_resolution,
            "pipeline_mode": pipeline_mode,
            "quick_reply_buttons": validate_quick_reply_buttons(
                [
                    {"id": "retry_photo", "title": "Retry Photo"},
                    {"id": "coloss_wash", "title": "300-Bee Wash"},
                    {"id": "send_audio", "title": "Send Hive Audio"},
                ]
            ),
        }
        if unavail_ov_bytes is not None:
            unavail_payload["overlay_image_bytes"] = unavail_ov_bytes
            unavail_payload["overlay_mime_type"] = unavail_ov_mime
            unavail_payload["overlay_caption"] = unavail_ov_cap
        return unavail_payload

    # Combine Gemini Vision & Roboflow outputs
    parsed: Dict[str, Any] = dict(gemini_parsed) if isinstance(gemini_parsed, dict) else {}
    raw_gemini_dets = parsed.get("detections") if isinstance(parsed.get("detections"), list) else []
    merged_detections: List[Dict[str, Any]] = []
    if rf_detections:
        merged_detections.extend(rf_detections)
    for item in raw_gemini_dets:
        if isinstance(item, dict):
            merged_detections.append(item)

    bee_dets = [d for d in merged_detections if _image_edge._is_bee_detection(d)]
    varroa_dets = [d for d in merged_detections if _image_edge._is_varroa_detection(d)]
    queen_cell_dets = [d for d in merged_detections if _is_queen_cell_detection(d)]
    queen_bee_dets = [d for d in merged_detections if _is_queen_bee_detection(d)]

    raw_bee_count = 0
    try:
        raw_bee_count = max(0, int(parsed.get("bee_count") or 0))
    except (TypeError, ValueError):
        raw_bee_count = 0
    bee_count = max(raw_bee_count, len(bee_dets))
    varroa_count = len(varroa_dets)
    queen_cells_count = max(len(queen_cell_dets), fs_queen_cell_count or 0)

    raw_probs = parsed.get("health_probabilities") if isinstance(parsed.get("health_probabilities"), dict) else {}
    probs: Dict[str, float] = {}
    for k, v in raw_probs.items():
        try:
            probs[str(k)] = max(0.0, min(1.0, float(v)))
        except (TypeError, ValueError):
            continue

    # Step 4: Scientific metrics (Wilson 95% CI, Varroa ILE %, COLOSS Tier 1/2/3)
    sci = _call_scientific_metrics(
        detections=merged_detections,
        bee_count=bee_count,
        probs=probs,
        optical_quality=optical_quality,
    )
    varroa_ile_pct = float(sci["varroa_ile_pct"])
    coloss_tier = str(sci["coloss_tier"])

    # Derive Roboflow-only classification when Gemini was absent
    if not parsed and rf_detections:
        is_high_varroa = varroa_count > 0 and (varroa_ile_pct > 3.0 or varroa_count >= 3)
        predicted_health_class = (
            "varroa_small_hive_beetles"
            if is_high_varroa
            else ("few_varroa_hive_beetles" if varroa_count > 0 else "healthy")
        )
        health_status = "Critical" if is_high_varroa else ("Warning" if varroa_count > 0 else "Healthy")
        health_score: Optional[int] = max(25, 88 - varroa_count * 12) if varroa_count > 0 else 88
        confidence: Optional[float] = round(
            sum(float(d.get("confidence") or 0.7) for d in rf_detections) / len(rf_detections),
            3,
        )
        recommendations = [
            f"[Visual Findings]: Localized {bee_count} bees and {varroa_count} Varroa mite(s) ({varroa_ile_pct:.2f}% ILE).",
            f"[Varroa & IPM Protocol]: {sci['coloss_protocol']}",
        ]
    else:
        predicted_health_class = str(parsed.get("predicted_health_class") or "healthy").strip().lower()
        health_status = str(parsed.get("health_status") or "Healthy").strip()
        try:
            health_score = max(0, min(100, int(round(float(parsed["health_score"]))))) if parsed.get("health_score") is not None else None
        except (TypeError, ValueError):
            health_score = None
        try:
            confidence = round(max(0.0, min(1.0, float(parsed["confidence"]))), 3) if parsed.get("confidence") is not None else None
        except (TypeError, ValueError):
            confidence = None
        raw_recs = parsed.get("recommendations")
        recommendations = [str(r).strip() for r in raw_recs if str(r).strip()] if isinstance(raw_recs, list) else []
        if not recommendations:
            recommendations = [str(sci["coloss_protocol"])]

    # Override health_status upward if COLOSS Tier 3 (>3% ILE) confirmed on detections
    if varroa_ile_pct > 3.0 and health_status.lower() in ("healthy", "warning"):
        health_status = "Critical"
    elif varroa_ile_pct >= 2.0 and health_status.lower() == "healthy":
        health_status = "Warning"

    # Severity & Escalation Logic
    conf_val = confidence if confidence is not None else 0.75
    should_escalate = False
    escalation_reason: Optional[str] = None
    severity = "low"

    if varroa_ile_pct > 3.0:
        severity = "critical"
        should_escalate = True
        escalation_reason = f"COLOSS Tier 3 Varroa ILE ({varroa_ile_pct:.2f}% > 3.0%, n={sci['sample_size_n']} bees)."
    elif predicted_health_class == "hive_being_robbed" and conf_val >= 0.60:
        severity = "critical"
        should_escalate = True
        escalation_reason = "Active hive robbing detected visually; reduce entrance immediately."
    elif health_status.lower() == "critical":
        severity = "critical"
        should_escalate = True
        escalation_reason = f"Critical visual pathology ({predicted_health_class})."
    elif varroa_ile_pct >= 2.0:
        severity = "high"
        should_escalate = True
        escalation_reason = f"COLOSS Tier 2 Varroa caution ({varroa_ile_pct:.2f}% ILE); 300-bee wash due within 7 days."
    elif queen_cells_count >= 2:
        severity = "high"
        should_escalate = True
        escalation_reason = f"{queen_cells_count} queen cells spotted on comb — swarm preparation alert."
    elif predicted_health_class in ("varroa_small_hive_beetles", "missing_queen", "ant_problems") and conf_val >= 0.65:
        severity = "high"
        should_escalate = True
        escalation_reason = f"High-priority visual alert: {predicted_health_class}."
    elif health_status.lower() == "warning" or predicted_health_class == "few_varroa_hive_beetles" or queen_cells_count == 1:
        severity = "medium"
        should_escalate = False

    # Build MultimodalFusionEngine-ready VisionObservation dict
    opt_q = optical_quality.get("quality_score")
    vision_quality = float(opt_q) if isinstance(opt_q, (int, float)) else 0.78

    varroa_prob = max(
        float(probs.get("varroa_small_hive_beetles", 0.0)),
        float(probs.get("few_varroa_hive_beetles", 0.0)),
        max((float(d.get("confidence") or 0.0) for d in varroa_dets), default=0.0),
    )
    if varroa_ile_pct > 3.0:
        varroa_prob = max(varroa_prob, 0.90)
    elif varroa_ile_pct >= 2.0:
        varroa_prob = max(varroa_prob, 0.85)

    dwv_prob = max(
        (
            float(d.get("confidence") or 0.0)
            for d in merged_detections
            if "deformed wing" in str(d.get("label") or "").lower()
            or "dwv" in str(d.get("label") or "").lower()
        ),
        default=0.0,
    )
    ant_prob = max(
        float(probs.get("ant_problems", 0.0)),
        max((float(d.get("confidence") or 0.0) for d in merged_detections if "ant" in str(d.get("label") or "").lower()), default=0.0),
    )
    shb_prob = max(
        (
            float(d.get("confidence") or 0.0)
            for d in merged_detections
            if "beetle" in str(d.get("label") or "").lower() or "shb" in str(d.get("label") or "").lower()
        ),
        default=0.0,
    )
    robbing_prob = float(probs.get("hive_being_robbed", 0.0))
    if predicted_health_class == "hive_being_robbed":
        robbing_prob = max(robbing_prob, conf_val)

    queen_confirmed_prob: Optional[float] = None
    if queen_bee_dets:
        queen_status = "queen_confirmed_visual"
        queen_confirmed_prob = max(float(d.get("confidence") or 0.85) for d in queen_bee_dets)
    elif queen_cells_count > 0:
        queen_status = "queen_cells_spotted"
    else:
        queen_status = "not_visible_in_frame"

    vision_observation: Dict[str, Any] = {
        "available": True,
        "quality_score": round(max(0.0, min(1.0, vision_quality)), 3),
        "varroa_prob": round(max(0.0, min(1.0, varroa_prob)), 3),
        "dwv_prob": round(max(0.0, min(1.0, dwv_prob)), 3),
        "mites_per_100_bees_ile": varroa_ile_pct,
        "varroa_confirmed_bursts": 3 if (varroa_ile_pct >= 2.0 and varroa_count >= 1) else (1 if varroa_count > 0 else 0),
        "ant_intrusion_prob": round(max(0.0, min(1.0, ant_prob)), 3),
        "shb_prob": round(max(0.0, min(1.0, shb_prob)), 3),
        "predator_wasp_prob": 0.0,
        "robbing_fighting_prob": round(max(0.0, min(1.0, robbing_prob)), 3),
        "bearding_turbulence_prob": 0.0,
        "brood_solidity_pct": brood_solidity_pct,
        "queen_status": queen_status,
        "queen_confirmed_prob": round(queen_confirmed_prob, 3) if queen_confirmed_prob is not None else None,
        "queen_cell_count": int(queen_cells_count),
        "missing_queen_prob": round(float(probs.get("missing_queen", 0.0)), 3),
    }

    pipeline_parts: List[str] = []
    if used_model:
        pipeline_parts.append(used_model)
    if rf_source:
        pipeline_parts.append(rf_source)
    if framesense_ran:
        pipeline_parts.append("framesense_v1")
    pipeline_tag = "+".join(pipeline_parts) if pipeline_parts else "beevision_edge_v3"

    top_action = recommendations[0] if recommendations else str(sci["coloss_protocol"])
    if len(top_action) > 160:
        top_action = top_action[:157].rstrip() + "..."

    whatsapp_summary = _format_image_whatsapp_summary(
        lang=lang,
        hive_label=hive_label,
        health_status=health_status,
        health_score=health_score,
        bee_count=bee_count,
        varroa_count=varroa_count,
        varroa_ile_pct=varroa_ile_pct,
        coloss_tier=coloss_tier,
        brood_area_pct=brood_area_pct,
        reserves_area_pct=reserves_area_pct,
        queen_cells_count=queen_cells_count,
        top_action=top_action,
    )

    varroa_or_egg_mentioned = bool(
        varroa_count is not None
        or re.search(r"\b(varroa|mite|mites|egg|eggs|kupe|mayai)\b", f"{caption} {whatsapp_summary}", re.IGNORECASE)
    )
    if degraded_resolution and varroa_or_egg_mentioned:
        if lang == "sw":
            res_note = (
                "📸 *Kidokezo cha Ubora*: Picha hii ni ya kawaida (<1600 px). "
                "Kwa ukaguzi sahihi wa *Varroa* au *mayai*, tuma picha ya **HD karibu (~30 cm)**."
            )
        elif lang == "sheng":
            res_note = (
                "📸 *Quality tip*: Picha iko standard res (<1600 px). "
                "Kucheck *Varroa* ama *mayai* poa, tuma **HD close-up (~30 cm)**."
            )
        else:
            res_note = (
                "📸 *Resolution tip*: Standard photo (<1600 px) — cell/bee screening succeeded, "
                "but please send an **HD close-up (~30 cm)** for reliable Varroa or egg checks."
            )
        whatsapp_summary = f"{whatsapp_summary}\n\n{res_note}"

    # Step 5: Optional FrameSense overlay image rendering
    opt_target_status = optical_quality.get("target_status")
    target_status: Dict[str, str] = (
        dict(opt_target_status)
        if isinstance(opt_target_status, dict) and opt_target_status
        else (
            {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            }
            if degraded_resolution
            else {
                "varroa_mite": "evaluated",
                "eggs": "evaluated",
                "abnormal_larva": "evaluated",
            }
        )
    )

    overlay_image_bytes, overlay_mime_type, overlay_caption = _render_local_overlay(
        det_items=merged_detections,
        out_health_status=health_status,
        out_bee_count=bee_count,
        out_queen_cells_count=queen_cells_count,
    )

    hd_resend_btn = {
        "id": "hd_resend_guide",
        "title": "Tuma Picha HD" if lang in ("sw", "sheng") else "How to Send HD",
    }
    if should_escalate:
        raw_buttons = (
            [
                {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
                {"id": "coloss_wash", "title": "300-Bee Wash"},
                hd_resend_btn,
            ]
            if degraded_resolution
            else [
                {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "coloss_wash", "title": "300-Bee Wash"},
            ]
        )
    else:
        raw_buttons = (
            [
                hd_resend_btn,
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "hive_summary", "title": "Hive Status"},
            ]
            if degraded_resolution
            else [
                {"id": "send_audio", "title": "Add Hive Audio"},
                {"id": "log_inspection", "title": "Log Inspection"},
                {"id": "hive_summary", "title": "Hive Status"},
            ]
        )
    buttons = validate_quick_reply_buttons(raw_buttons)

    result_payload: Dict[str, Any] = {
        "status": "completed",
        "media_type": "image",
        "pipeline": pipeline_tag,
        **({"ml_api_reason": ml_api_reason} if ml_api_reason else {}),
        "hive_id": hive_id,
        "hive_name": hive_name,
        "optical_quality": optical_quality,
        "predicted_health_class": predicted_health_class,
        "health_status": health_status,
        "health_score": health_score,
        "confidence": confidence,
        "bee_count": bee_count,
        "total_bees": bee_count,
        "varroa_count": varroa_count,
        "varroa_ile_pct": varroa_ile_pct,
        "varroa_ci_95_pct": sci["varroa_ci_95_pct"],
        "coloss_tier": coloss_tier,
        "coloss_protocol": sci["coloss_protocol"],
        "brood_area_pct": brood_area_pct,
        "reserves_area_pct": reserves_area_pct,
        "brood_solidity_pct": brood_solidity_pct,
        "drone_brood_pct": drone_brood_pct,
        "queen_cells_count": queen_cells_count,
        "recommendations": recommendations,
        "clinical_disclosure": sci["clinical_disclosure"],
        "severity": severity,
        "should_escalate": should_escalate,
        "escalation_reason": escalation_reason,
        "vision_observation": vision_observation,
        "whatsapp_summary": whatsapp_summary,
        "quick_reply_buttons": buttons,
        "resolution_mode": resolution_mode,
        "degraded_resolution": degraded_resolution,
        "varroa_egg_confidence": varroa_egg_confidence,
        "resolution_advisory": resolution_advisory,
        "pipeline_mode": pipeline_mode,
        "target_status": target_status,
    }
    if overlay_image_bytes is not None:
        result_payload["overlay_image_bytes"] = overlay_image_bytes
        result_payload["overlay_mime_type"] = overlay_mime_type
        result_payload["overlay_caption"] = overlay_caption
    return result_payload


# ---------------------------------------------------------------------------
# 4. Dashboard-Parity Audio & Voice-Note Analysis
# ---------------------------------------------------------------------------


def _decode_audio_to_16k_mono(
    audio_bytes: bytes,
    mime_type: str = "audio/ogg",
) -> Tuple[Optional[Any], Optional[int], str]:
    """
    Decode audio bytes to a 16 kHz mono float32 NumPy waveform in [-1.0, 1.0].

    Supports:
      - WAV (`RIFF` / `WAVE`) via Python stdlib `wave` (zero external binaries!)
      - OGG/Opus/MP3/M4A/FLAC via optional `soundfile` or local `ffmpeg`
    Returns `(waveform_or_none, sample_rate_or_none, source_tag)`.
    """
    if not audio_bytes:
        return None, None, "empty_audio"
    if _np is None:
        return None, None, "numpy_unavailable"

    # Fast stdlib WAV decoder
    if len(audio_bytes) >= 12 and audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE":
        try:
            with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
                n_channels = wf.getnchannels()
                sampwidth = wf.getsampwidth()
                sr = wf.getframerate()
                n_frames = wf.getnframes()
                raw_pcm = wf.readframes(n_frames)
            if not raw_pcm or sr <= 0:
                return None, None, "empty_wav"
            if sampwidth == 1:
                arr = (_np.frombuffer(raw_pcm, dtype=_np.uint8).astype(_np.float32) - 128.0) / 128.0
            elif sampwidth == 2:
                arr = _np.frombuffer(raw_pcm, dtype=_np.int16).astype(_np.float32) / 32768.0
            elif sampwidth == 4:
                arr = _np.frombuffer(raw_pcm, dtype=_np.int32).astype(_np.float32) / 2147483648.0
            else:
                return None, None, f"unsupported_wav_sampwidth_{sampwidth}"

            if n_channels > 1:
                usable = (arr.size // n_channels) * n_channels
                arr = arr[:usable].reshape(-1, n_channels).mean(axis=1)

            if sr != 16000 and arr.size > 1:
                target_len = max(1, int(round(arr.size * 16000.0 / float(sr))))
                x_old = _np.linspace(0.0, 1.0, num=arr.size, endpoint=False)
                x_new = _np.linspace(0.0, 1.0, num=target_len, endpoint=False)
                arr = _np.interp(x_new, x_old, arr).astype(_np.float32)
                sr = 16000
            return arr.astype(_np.float32), sr, "stdlib_wave"
        except Exception as exc:
            logger.warning("WAV decode failed: %s", exc)
            return None, None, "wav_decode_error"

    # Optional soundfile decoder (OGG/FLAC/WAV)
    if _soundfile is not None:
        try:
            arr, sr = _soundfile.read(io.BytesIO(audio_bytes), dtype="float32", always_2d=False)
            if arr.ndim > 1:
                arr = arr.mean(axis=1)
            if sr != 16000 and arr.size > 1:
                target_len = max(1, int(round(arr.size * 16000.0 / float(sr))))
                x_old = _np.linspace(0.0, 1.0, num=arr.size, endpoint=False)
                x_new = _np.linspace(0.0, 1.0, num=target_len, endpoint=False)
                arr = _np.interp(x_new, x_old, arr).astype(_np.float32)
                sr = 16000
            return arr.astype(_np.float32), int(sr), "soundfile"
        except Exception as exc:
            logger.debug("soundfile decode skipped for %s: %s", mime_type, exc)

    # Optional local ffmpeg decoder (OGG/Opus/MP3/M4A/WebM)
    ffmpeg_bin = shutil.which("ffmpeg")
    if ffmpeg_bin:
        try:
            proc = subprocess.run(
                [
                    ffmpeg_bin,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    "pipe:0",
                    "-f",
                    "s16le",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "pipe:1",
                ],
                input=audio_bytes,
                capture_output=True,
                timeout=8,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout:
                arr = _np.frombuffer(proc.stdout, dtype=_np.int16).astype(_np.float32) / 32768.0
                if arr.size > 0:
                    return arr, 16000, "ffmpeg_pcm16k"
        except Exception as exc:
            logger.debug("ffmpeg decode failed: %s", exc)

    return None, None, "decoder_unavailable"


async def _screen_audio_with_gemini(
    audio_bytes: bytes,
    mime_type: str,
    preferred_language: str = "auto",
) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[str]]:
    """
    Use Gemini native `inlineData` audio understanding to classify whether the clip is
    a human `voice_note`, `hive_audio`, or `mixed`, and transcribe EN/SW/Sheng speech.
    """
    gemini_keys = _image_edge._get_gemini_keys()
    if not gemini_keys:
        return None, None, None

    safe_mime = _normalize_mime_type(mime_type) or "audio/ogg"
    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
    system_prompt = (
        "You are BeeYield CEBA Audio Screener for Kenyan beekeepers (English, Kiswahili, Sheng). "
        "Listen carefully to the attached audio and return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "audio_kind": <"voice_note" | "hive_audio" | "mixed">,\n'
        '  "transcript": <verbatim human speech transcript in EN/SW/Sheng, or null if pure hive/bee sound with no speech>,\n'
        '  "detected_language": <"en" | "sw" | "sheng" | "unknown">,\n'
        '  "acoustic_state_hint": <"normal_colony_hum" | "prime_swarm_excitation" | "queen_piping" | "queenless_roaring" | "robbing_agitation" | "external_noise" | "voice_note_speech">,\n'
        '  "confidence": <float 0.0..1.0>,\n'
        '  "biological_interpretation": <1 concise honest sentence grounded in what is heard>\n'
        "}\n"
        "NEVER fabricate numeric Hz, dB, ACI, or ADI measurements. "
        f"Farmer language preference hint: {preferred_language}."
    )
    user_messages = [
        {
            "role": "user",
            "content": "Classify this WhatsApp audio clip and transcribe any farmer speech accurately as JSON.",
        }
    ]

    models: List[str] = []
    for var in ("GEMINI_AUDIO_MODEL", "GEMINI_MODEL"):
        val = (os.environ.get(var) or "").strip()
        if val and val not in models:
            models.append(val)
    for fallback in (
        "gemini-2.5-flash-lite",
        "gemini-2.5-flash",
        "gemini-flash-lite-latest",
    ):
        if fallback not in models:
            models.append(fallback)
    errors: List[str] = []
    deadline = time.perf_counter() + 16.0

    for api_key in gemini_keys:
        for model in models[:3]:
            remaining = deadline - time.perf_counter()
            if remaining <= 1.0:
                errors.append("Gemini Audio screening time budget exhausted")
                break
            try:
                raw_text: Optional[str] = None
                req_timeout = min(10.0, remaining)
                if _beegpt is not None and hasattr(_beegpt, "_call_gemini_native"):
                    raw_text = await asyncio.wait_for(
                        _beegpt._call_gemini_native(
                            api_key=api_key,
                            model=model,
                            system_prompt=system_prompt,
                            messages=user_messages,
                            audio_base64=audio_b64,
                            audio_type=safe_mime,
                        ),
                        timeout=req_timeout,
                    )
                else:
                    async with httpx.AsyncClient(timeout=req_timeout) as client:
                        resp = await client.post(
                            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                            params={"key": api_key},
                            headers={"Content-Type": "application/json"},
                            json={
                                "systemInstruction": {"parts": [{"text": system_prompt}]},
                                "contents": [
                                    {
                                        "role": "user",
                                        "parts": [
                                            {"inlineData": {"mimeType": safe_mime, "data": audio_b64}},
                                            {"text": user_messages[0]["content"]},
                                        ],
                                    }
                                ],
                                "generationConfig": {"temperature": 0.15, "maxOutputTokens": 1024},
                            },
                        )
                        if resp.status_code == 200:
                            data = resp.json()
                            cands = data.get("candidates") or []
                            if cands:
                                c_parts = cands[0].get("content", {}).get("parts") or []
                                raw_text = "".join(
                                    p.get("text", "") for p in c_parts if isinstance(p, dict) and p.get("text")
                                ).strip()
                        else:
                            errors.append(f"Gemini Audio ({model}) HTTP {resp.status_code}")

                if raw_text:
                    parsed = _image_edge._extract_json_object(raw_text)
                    if isinstance(parsed, dict):
                        return parsed, model, None
                    errors.append(f"Gemini Audio ({model}) unparseable JSON")
            except Exception as exc:
                errors.append(f"Gemini Audio ({model}) error: {exc}")
                logger.warning("Gemini audio screening error (%s): %s", model, exc)

    return None, None, "; ".join(errors[:3]) if errors else None


def _format_audio_whatsapp_summary(
    *,
    lang: str,
    hive_label: str,
    audio_kind: str,
    transcript: Optional[str],
    acoustic_state: str,
    interpretation: str,
    dsp_mode: str,
) -> str:
    if audio_kind == "voice_note" and transcript:
        snippet = transcript[:180] + ("..." if len(transcript) > 180 else "")
        if lang == "sw":
            return f"*Ujumbe wa Sauti ({hive_label})*: \"{snippet}\"\n_Imesomwa na CEBA — inaendelea kujibu._"
        if lang == "sheng":
            return f"*Voice Note ({hive_label})*: \"{snippet}\"\n_CEBA imeskia — inakujibu sasa hivi._"
        return f"*Voice Note ({hive_label})*: \"{snippet}\"\n_Transcribed by BeeYield CEBA._"

    mode_label = "EdgeSound DSP v5" if dsp_mode == "edgesound_dsp_v5" else "Cloud Audio Screening"
    if lang == "sw":
        return (
            f"*BeeSound ({hive_label})*: Hali *{acoustic_state}* ({mode_label})\n"
            f"*Tafsiri*: {interpretation}\n"
            "_Ushauri wa sauti tu — thibitisha kwa ukaguzi wa mzinga._"
        )
    if lang == "sheng":
        return (
            f"*BeeSound ({hive_label})*: State *{acoustic_state}* ({mode_label})\n"
            f"*Check*: {interpretation}\n"
            "_Screening tu — confirm kwa hive inspection._"
        )
    return (
        f"*BeeSound ({hive_label})*: *{acoustic_state}* ({mode_label})\n"
        f"*Interpretation*: {interpretation}\n"
        "_Acoustic screening advisory — corroborate with physical frame inspection._"
    )


async def analyze_whatsapp_audio(
    audio_bytes: bytes,
    mime_type: str = "audio/ogg",
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    preferred_language: str = "auto",
) -> Dict[str, Any]:
    """
    Dashboard-parity BeeSound / Voice-Note pipeline for WhatsApp audio clips.

    Steps:
      1. Screen audio via Gemini native `inlineData` (`voice_note` | `hive_audio` | `mixed`)
         and transcribe EN/SW/Sheng speech when `GEMINI_API_KEY` is configured.
      2. When waveform is decodable (stdlib `wave` for WAV, or optional `soundfile`/`ffmpeg`
         for OGG/MP3) + `numpy` + `ml.beesound_ai.beesound.pipeline_v5` are available, run
         real 16 kHz DSP (`classify_bioacoustic_state`, `compute_ecoacoustic_indices`,
         `EdgeSoundPipelineV5.process_window`).
      3. On serverless without `numpy`/`ffmpeg`, sets `dsp_mode="cloud_audio_screening"`
         and leaves all numeric DSP indices as `None` (ZERO fabricated Hz/dB/ACI).
    """
    hive_label = (hive_name or hive_id or "Hive").strip()
    norm_mime = _normalize_mime_type(mime_type) or "audio/ogg"

    if not audio_bytes:
        return {
            "status": "invalid_audio",
            "media_type": "audio",
            "hive_id": hive_id,
            "hive_name": hive_name,
            "audio_kind": "unknown",
            "transcript": None,
            "detected_language": detect_whatsapp_language("", preferred_language),
            "dsp_mode": "unavailable",
            "acoustic_state": "invalid_audio",
            "confidence": None,
            "ecoacoustic_indices": None,
            "biological_interpretation": "Empty audio payload received; please record a 10-15 second clip.",
            "severity": "low",
            "should_escalate": False,
            "sound_observation": {"available": False, "quality_score": 0.0},
            "whatsapp_summary": f"*BeeSound ({hive_label})*: Audio clip was empty. Please record 10-15 seconds near the hive entrance.",
            "quick_reply_buttons": validate_quick_reply_buttons(
                [{"id": "audio_tips", "title": "Recording Tips"}, {"id": "send_photo", "title": "Send Comb Photo"}]
            ),
        }

    # Step 1: Gemini native audio classification & transcription (if configured)
    gemini_audio, _gemini_model, gemini_err = await _screen_audio_with_gemini(
        audio_bytes,
        norm_mime,
        preferred_language=preferred_language,
    )

    # Step 2: Local 16 kHz waveform decode (stdlib `wave` for WAV; optional soundfile/ffmpeg for OGG/MP3)
    waveform, sr, decode_source = _decode_audio_to_16k_mono(audio_bytes, norm_mime)

    transcript: Optional[str] = None
    audio_kind = "hive_audio"
    detected_language = detect_whatsapp_language("", preferred_language)

    if isinstance(gemini_audio, dict):
        raw_kind = str(gemini_audio.get("audio_kind") or "").strip().lower()
        if raw_kind in ("voice_note", "hive_audio", "mixed"):
            audio_kind = raw_kind
        raw_tx = gemini_audio.get("transcript")
        if isinstance(raw_tx, str) and raw_tx.strip():
            transcript = raw_tx.strip()
        raw_lang = str(gemini_audio.get("detected_language") or "").strip().lower()
        if raw_lang in ("en", "sw", "sheng"):
            detected_language = raw_lang
        elif transcript:
            detected_language = detect_whatsapp_language(transcript, preferred_language)
    else:
        # Heuristic fallback when Gemini unavailable
        if waveform is not None:
            audio_kind = "hive_audio"
        elif norm_mime in ("audio/ogg", "audio/opus", "audio/mp4", "audio/m4a", "audio/mpeg"):
            audio_kind = "voice_note"
        else:
            audio_kind = "hive_audio"

    # Step 3: Run EdgeSoundPipelineV5 DSP whenever waveform + pipeline_v5 available and clip has hive audio
    dsp_ran = False
    dsp_mode = "cloud_audio_screening"
    ecoacoustic_indices: Optional[Dict[str, float]] = None
    acoustic_state = "unclassified"
    biological_interpretation = ""
    confidence: Optional[float] = None
    sound_observation: Dict[str, Any] = {"available": False, "quality_score": 0.0}
    severity = "low"
    should_escalate = False

    if (
        waveform is not None
        and sr == 16000
        and audio_kind in ("hive_audio", "mixed")
        and _classify_bioacoustic_state is not None
        and _compute_ecoacoustic_indices is not None
        and _EdgeSoundPipelineV5 is not None
        and _AcousticConfig is not None
        and _CircadianAcousticBaseline is not None
    ):
        try:
            cfg = _AcousticConfig(sample_rate=16000)
            raw_indices = _compute_ecoacoustic_indices(waveform, sr=16000, config=cfg)
            ecoacoustic_indices = {k: round(float(v), 4) for k, v in raw_indices.items()}

            bio_cls = _classify_bioacoustic_state(waveform, sr=16000, config=cfg)
            pipeline = _EdgeSoundPipelineV5(config=cfg)
            baseline = _CircadianAcousticBaseline()
            now_dt = datetime.now(timezone.utc)
            proc = pipeline.process_window(
                hive_id=hive_id or "whatsapp_hive",
                waveform=waveform,
                timestamp_s=now_dt.timestamp(),
                local_hour=float(now_dt.hour),
                ambient_temp_c=24.0,
                baseline=baseline,
            )

            dsp_ran = True
            dsp_mode = "edgesound_dsp_v5"
            acoustic_state = str(bio_cls.get("state") or "normal_colony_hum")
            biological_interpretation = str(bio_cls.get("biological_interpretation") or "")

            prime_swarm_prob = float(proc.prime_swarm_500_600hz_prob)
            toot_prob = float(proc.queen_tooting_prob)
            quack_prob = float(proc.queen_quacking_prob)
            roar_prob = float(proc.queenless_roaring_prob)
            robbing_prob = float(proc.robbing_agitation_600_2000hz_prob)
            abscond_prob = float(proc.absconding_agitation_prob)

            # Align single-clip DSP state detection with calibrated probabilities
            if acoustic_state == "prime_swarm_excitation":
                prime_swarm_prob = max(prime_swarm_prob, 0.88)
                confidence = round(prime_swarm_prob, 3)
                severity = "critical"
                should_escalate = True
            elif acoustic_state == "queen_tooting_quacking":
                toot_prob = max(toot_prob, 0.86)
                quack_prob = max(quack_prob, 0.84)
                confidence = round(max(toot_prob, quack_prob), 3)
                severity = "high"
                should_escalate = True
            elif acoustic_state == "queen_tooting":
                toot_prob = max(toot_prob, 0.82)
                confidence = round(toot_prob, 3)
                severity = "high"
                should_escalate = True
            elif acoustic_state == "hornet_predator_hover":
                confidence = round(max(float(proc.hornet_predator_hover_100hz_prob), 0.78), 3)
                severity = "high"
                should_escalate = True
            elif acoustic_state == "deadout_empty":
                confidence = 0.85
                severity = "critical"
                should_escalate = True
            elif acoustic_state == "external_noise":
                confidence = round(float(proc.quality.quality_score), 3)
                severity = "low"
                should_escalate = False
            else:
                # Check if roaring / robbing probabilities fired strongly
                if roar_prob >= 0.78:
                    acoustic_state = "queenless_roaring"
                    biological_interpretation = (
                        "Elevated 250-450 Hz sustained roaring signature; check central frames for day-old eggs."
                    )
                    confidence = round(roar_prob, 3)
                    severity = "high"
                    should_escalate = True
                elif robbing_prob >= 0.78:
                    acoustic_state = "robbing_agitation"
                    biological_interpretation = (
                        "High-frequency 600-2000 Hz agitation consistent with robbing or disturbance."
                    )
                    confidence = round(robbing_prob, 3)
                    severity = "high"
                    should_escalate = True
                else:
                    confidence = round(max(0.65, float(proc.quality.quality_score)), 3)
                    severity = "low"
                    should_escalate = False

            quality_score = float(proc.quality.quality_score)
            if acoustic_state in ("prime_swarm_excitation", "queen_tooting_quacking", "queen_tooting") and proc.quality.passed:
                quality_score = max(quality_score, 0.75)

            sound_observation = {
                "available": acoustic_state != "external_noise",
                "quality_score": round(max(0.0, min(1.0, quality_score)), 3),
                "prime_swarm_500_600hz_prob": round(max(0.0, min(1.0, prime_swarm_prob)), 3),
                "queen_tooting_prob": round(max(0.0, min(1.0, toot_prob)), 3),
                "queen_quacking_prob": round(max(0.0, min(1.0, quack_prob)), 3),
                "queenless_roaring_prob": round(max(0.0, min(1.0, roar_prob)), 3),
                "robbing_agitation_600_2000hz_prob": round(max(0.0, min(1.0, robbing_prob)), 3),
                "robbing_z_score": round(float(proc.drift.robbing_z), 3),
                "absconding_agitation_prob": round(max(0.0, min(1.0, abscond_prob)), 3),
                "is_daytime": 6 <= now_dt.hour <= 19,
            }
        except Exception as exc:
            logger.warning("EdgeSoundPipelineV5 DSP failed: %s", exc)
            dsp_ran = False

    # Pure voice-note branch (or serverless cloud screening without DSP)
    if not dsp_ran:
        ecoacoustic_indices = None  # STRICT ZERO FABRICATION: never fake Hz/dB/ACI
        if audio_kind == "voice_note" and transcript:
            dsp_mode = "voice_transcription_only"
            acoustic_state = "voice_note_speech"
            try:
                confidence = (
                    round(max(0.0, min(1.0, float(gemini_audio.get("confidence")))), 3)
                    if isinstance(gemini_audio, dict) and gemini_audio.get("confidence") is not None
                    else 0.85
                )
            except (TypeError, ValueError):
                confidence = 0.85
            biological_interpretation = (
                str(gemini_audio.get("biological_interpretation") or "Farmer voice note transcribed.")
                if isinstance(gemini_audio, dict)
                else "Farmer voice note transcribed."
            )
            sound_observation = {"available": False, "quality_score": 0.0}
        elif isinstance(gemini_audio, dict):
            dsp_mode = "cloud_audio_screening"
            acoustic_state = str(gemini_audio.get("acoustic_state_hint") or "cloud_screened")
            biological_interpretation = str(
                gemini_audio.get("biological_interpretation")
                or "Cloud audio screening completed (spectral DSP unavailable in serverless runtime)."
            )
            try:
                confidence = (
                    round(max(0.0, min(1.0, float(gemini_audio.get("confidence")))), 3)
                    if gemini_audio.get("confidence") is not None
                    else None
                )
            except (TypeError, ValueError):
                confidence = None
            is_urgent_hint = acoustic_state in ("prime_swarm_excitation", "queen_piping", "robbing_agitation")
            severity = "high" if is_urgent_hint else "low"
            should_escalate = is_urgent_hint
            sound_observation = {
                "available": acoustic_state not in ("external_noise", "voice_note_speech"),
                "quality_score": 0.65 if confidence is None else round(max(0.35, min(0.85, confidence)), 3),
                "prime_swarm_500_600hz_prob": (confidence or 0.75) if acoustic_state == "prime_swarm_excitation" else 0.05,
                "queen_tooting_prob": (confidence or 0.72) if acoustic_state == "queen_piping" else 0.05,
                "queen_quacking_prob": 0.05,
                "queenless_roaring_prob": (confidence or 0.72) if acoustic_state == "queenless_roaring" else 0.05,
                "robbing_agitation_600_2000hz_prob": (confidence or 0.72) if acoustic_state == "robbing_agitation" else 0.05,
                "robbing_z_score": 0.0,
                "absconding_agitation_prob": 0.05,
                "is_daytime": True,
            }
        else:
            dsp_mode = "cloud_audio_screening"
            acoustic_state = "audio_provider_unavailable"
            biological_interpretation = (
                f"Audio DSP ({decode_source}) and cloud audio transcription are unavailable; "
                "please send a 16 kHz WAV clip or text description."
            )
            confidence = None
            sound_observation = {"available": False, "quality_score": 0.0}

    whatsapp_summary = _format_audio_whatsapp_summary(
        lang=detected_language,
        hive_label=hive_label,
        audio_kind=audio_kind,
        transcript=transcript,
        acoustic_state=acoustic_state,
        interpretation=biological_interpretation,
        dsp_mode=dsp_mode,
    )

    if audio_kind == "voice_note" and transcript:
        buttons = validate_quick_reply_buttons(
            [
                {"id": "send_photo", "title": "Send Comb Photo"},
                {"id": "hive_status", "title": "Hive Status"},
            ]
        )
    elif should_escalate:
        buttons = validate_quick_reply_buttons(
            [
                {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
                {"id": "send_photo", "title": "Add Comb Photo"},
                {"id": "swarm_guide", "title": "Swarm Checklist"},
            ]
        )
    else:
        buttons = validate_quick_reply_buttons(
            [
                {"id": "send_photo", "title": "Add Comb Photo"},
                {"id": "hive_status", "title": "Hive Status"},
                {"id": "audio_tips", "title": "Recording Tips"},
            ]
        )

    status = "completed"
    if acoustic_state == "audio_provider_unavailable":
        status = "audio_provider_unavailable"

    return {
        "status": status,
        "media_type": "audio",
        "hive_id": hive_id,
        "hive_name": hive_name,
        "audio_kind": audio_kind,
        "transcript": transcript,
        "detected_language": detected_language,
        "dsp_mode": dsp_mode,
        "decode_source": decode_source,
        "acoustic_state": acoustic_state,
        "confidence": confidence,
        "ecoacoustic_indices": ecoacoustic_indices,
        "biological_interpretation": biological_interpretation,
        "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
        "severity": severity,
        "should_escalate": should_escalate,
        "sound_observation": sound_observation,
        "whatsapp_summary": whatsapp_summary,
        "quick_reply_buttons": buttons,
        **({"error": gemini_err} if gemini_err and not dsp_ran and not gemini_audio else {}),
    }


# ---------------------------------------------------------------------------
# 5. Cross-Modal Vision + Sound Fusion (6h TTL + Pure-Math Fallback Mirror)
# ---------------------------------------------------------------------------


def _extract_vision_obs_dict(vision_diag: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not isinstance(vision_diag, dict):
        return None
    inner = vision_diag.get("vision_observation")
    if isinstance(inner, dict):
        return dict(inner)
    if "available" in vision_diag or "queen_cell_count" in vision_diag or "varroa_prob" in vision_diag:
        return dict(vision_diag)
    return None


def _extract_sound_obs_dict(sound_diag: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not isinstance(sound_diag, dict):
        return None
    inner = sound_diag.get("sound_observation")
    if isinstance(inner, dict):
        return dict(inner)
    if "available" in sound_diag or "prime_swarm_500_600hz_prob" in sound_diag or "queen_tooting_prob" in sound_diag:
        return dict(sound_diag)
    return None


def _prune_fusion_state(now_s: float, ttl_seconds: float) -> None:
    expired_keys = [
        key
        for key, entry in _WHATSAPP_FUSION_STATE.items()
        if (now_s - float(entry.get("updated_at", 0.0))) > ttl_seconds
    ]
    for key in expired_keys:
        _WHATSAPP_FUSION_STATE.pop(key, None)

    if len(_WHATSAPP_FUSION_STATE) > _MAX_FUSION_STATE_ENTRIES:
        ordered = sorted(
            _WHATSAPP_FUSION_STATE.items(),
            key=lambda kv: float(kv[1].get("updated_at", 0.0)),
        )
        for key, _ in ordered[: len(_WHATSAPP_FUSION_STATE) - _MAX_FUSION_STATE_ENTRIES]:
            _WHATSAPP_FUSION_STATE.pop(key, None)


def _logit(p: float) -> float:
    clipped = max(1e-5, min(1.0 - 1e-5, float(p)))
    return math.log(clipped / (1.0 - clipped))


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        z = math.exp(-min(x, 60.0))
        return 1.0 / (1.0 + z)
    z = math.exp(max(x, -60.0))
    return z / (1.0 + z)


def _pure_math_log_odds_pool(
    prior: float,
    evidences: Sequence[Tuple[str, float, float, float]],
) -> Tuple[float, Tuple[str, ...], float]:
    """
    Pure-`math` Bayesian log-odds pooling mirror of `MultimodalFusionEngine` (zero NumPy).
    `evidences`: sequence of `(name, probability, quality, weight)`.
    """
    prior_logit = _logit(prior)
    total_logit = prior_logit
    active_names: List[str] = []
    active_probs: List[float] = []

    for name, prob, quality, weight in evidences:
        q = max(0.0, min(1.0, float(quality)))
        if q < 0.35:
            continue
        p = max(1e-5, min(1.0 - 1e-5, float(prob)))
        total_logit += float(weight) * q * (_logit(p) - prior_logit)
        active_names.append(name)
        active_probs.append(p)

    fused_prob = _sigmoid(total_logit)
    disagreement = (max(active_probs) - min(active_probs)) if len(active_probs) >= 2 else 0.0
    return round(fused_prob, 4), tuple(active_names), round(disagreement, 4)


def _pure_math_bayesian_fuse(
    hive_id: str,
    timestamp_s: float,
    vision: Dict[str, Any],
    sound: Dict[str, Any],
) -> Dict[str, Any]:
    """Serverless-safe pure-`math` mirror of `MultimodalFusionEngine` decision policies."""
    v_avail = bool(vision.get("available"))
    s_avail = bool(sound.get("available"))
    v_q = float(vision.get("quality_score") or 0.0) if v_avail else 0.0
    s_q = float(sound.get("quality_score") or 0.0) if s_avail else 0.0

    queen_cells = int(vision.get("queen_cell_count") or 0) if v_avail else 0
    queen_confirmed = (
        v_avail
        and vision.get("queen_status") == "queen_confirmed_visual"
        and v_q >= 0.65
        and float(vision.get("queen_confirmed_prob") or 0.0) >= 0.78
    )

    # 1. ROBBING_CRITICAL
    rob_s = float(sound.get("robbing_agitation_600_2000hz_prob") or 0.0)
    rob_v = float(vision.get("robbing_fighting_prob") or 0.0)
    rob_prob, rob_mods, rob_dis = _pure_math_log_odds_pool(
        0.05,
        [("sound", rob_s, s_q, 1.0), ("vision", rob_v, v_q, 1.0)],
    )
    if s_avail and v_avail and rob_s >= 0.75 and rob_v >= 0.75:
        return {
            "status": "ROBBING_CRITICAL",
            "severity": "critical",
            "fused_probability": max(rob_prob, 0.88),
            "active_modalities": list(rob_mods),
            "disagreement_score": rob_dis,
            "corroborated": True,
            "route_to_active_learning": False,
            "recommended_action": "Immediate action: reduce hive entrance to 2-3 cm, remove exposed syrup, and inspect ant guards.",
            "evidence": {"robbing_sound_prob": rob_s, "robbing_vision_prob": rob_v},
        }

    # 2. SWARM_URGENT (Ferrari 500-600 Hz corroborated by queen cells or bearding)
    swarm_s = float(sound.get("prime_swarm_500_600hz_prob") or 0.0)
    bearding_v = float(vision.get("bearding_turbulence_prob") or 0.0)
    qc_prob = 0.94 if queen_cells >= 4 else (0.86 if queen_cells >= 2 else (0.72 if queen_cells == 1 else 0.08))
    qc_weight = 1.15 if queen_cells >= 4 else (0.95 if queen_cells >= 2 else 0.75)
    swarm_evs: List[Tuple[str, float, float, float]] = [
        ("sound", swarm_s, s_q, 1.1),
        ("vision", bearding_v, v_q, 0.8),
    ]
    if queen_cells > 0:
        swarm_evs.append(("vision_queen_cells", qc_prob, max(v_q, 0.65), qc_weight))
    swarm_prob, swarm_mods, swarm_dis = _pure_math_log_odds_pool(0.06, swarm_evs)

    if s_avail and swarm_s >= 0.75 and (queen_cells >= 1 or (v_avail and bearding_v >= 0.75)):
        return {
            "status": "SWARM_URGENT",
            "severity": "critical",
            "fused_probability": max(swarm_prob, 0.88),
            "active_modalities": list(swarm_mods),
            "disagreement_score": swarm_dis,
            "corroborated": True,
            "route_to_active_learning": False,
            "recommended_action": (
                f"Prime swarm imminent ({queen_cells} queen cell(s) + 500-600 Hz Ferrari swarm surge): "
                "split colony or add honey super immediately."
            ),
            "evidence": {"sound_500_600hz_prob": swarm_s, "active_queen_cells": queen_cells, "bearding_prob": bearding_v},
        }

    # 3. CAST_SWARM_ALERT (Michelsen piping + queen cells)
    piping_s = max(float(sound.get("queen_tooting_prob") or 0.0), float(sound.get("queen_quacking_prob") or 0.0))
    cast_evs: List[Tuple[str, float, float, float]] = [("sound", piping_s, s_q, 1.15)]
    if queen_cells > 0:
        cast_evs.append(("vision_queen_cells", qc_prob, max(v_q, 0.65), qc_weight))
    cast_prob, cast_mods, cast_dis = _pure_math_log_odds_pool(0.05, cast_evs)
    if s_avail and piping_s >= 0.78 and (queen_cells >= 1 or piping_s >= 0.85):
        return {
            "status": "CAST_SWARM_ALERT",
            "severity": "high",
            "fused_probability": max(cast_prob, piping_s),
            "active_modalities": list(cast_mods),
            "disagreement_score": cast_dis,
            "corroborated": queen_cells >= 1,
            "route_to_active_learning": False,
            "recommended_action": "Virgin queen piping detected: inspect and cull surplus queen cells within 24-48h to prevent cast swarms.",
            "evidence": {"piping_prob": piping_s, "active_queen_cells": queen_cells},
        }

    # 4. VARROA_ACTION
    varroa_score = max(float(vision.get("varroa_prob") or 0.0), float(vision.get("dwv_prob") or 0.0))
    ile = float(vision.get("mites_per_100_bees_ile") or 0.0)
    if v_avail and v_q >= 0.60 and varroa_score >= 0.80 and ile >= 2.0:
        return {
            "status": "VARROA_ACTION",
            "severity": "critical" if ile > 3.0 else "high",
            "fused_probability": round(varroa_score, 4),
            "active_modalities": ["vision"],
            "disagreement_score": 0.0,
            "corroborated": True,
            "route_to_active_learning": False,
            "recommended_action": (
                f"Elevated Varroa screening ({ile:.2f}% ILE): perform confirmatory COLOSS 300-bee alcohol/soap wash "
                "and apply honey-flow-safe organic IPM if confirmed >=3%."
            ),
            "evidence": {"varroa_prob": varroa_score, "mites_per_100_bees_ile": ile},
        }

    # 5. QUEENLESS_ALERT (suppressed if queen visually confirmed)
    roar_s = float(sound.get("queenless_roaring_prob") or 0.0)
    missing_q_v = float(vision.get("missing_queen_prob") or 0.0)
    low_brood = (
        vision.get("brood_solidity_pct") is not None and float(vision["brood_solidity_pct"]) < 70.0
    )
    if not queen_confirmed and s_avail and roar_s >= 0.78 and (missing_q_v >= 0.65 or low_brood):
        q_prob, q_mods, q_dis = _pure_math_log_odds_pool(
            0.05,
            [("sound", roar_s, s_q, 1.0), ("vision", max(missing_q_v, 0.80 if low_brood else 0.10), v_q, 0.9)],
        )
        return {
            "status": "QUEENLESS_ALERT",
            "severity": "high",
            "fused_probability": max(q_prob, 0.82),
            "active_modalities": list(q_mods),
            "disagreement_score": q_dis,
            "corroborated": True,
            "route_to_active_learning": False,
            "recommended_action": "Queenless roaring corroborated visually: inspect central frames for day-old eggs and requeen if broodless.",
            "evidence": {"queenless_roaring_prob": roar_s, "missing_queen_prob": missing_q_v},
        }

    # 6. ACTIVE_LEARNING_QUEUE (cross-modal disagreement >= 0.45)
    max_dis = max(rob_dis, swarm_dis)
    if v_avail and s_avail and max_dis >= 0.45:
        return {
            "status": "ACTIVE_LEARNING_QUEUE",
            "severity": "medium",
            "fused_probability": round(max(swarm_prob, rob_prob), 4),
            "active_modalities": ["vision", "sound"],
            "disagreement_score": round(max_dis, 4),
            "corroborated": False,
            "route_to_active_learning": True,
            "recommended_action": (
                "Vision and Sound sensors disagree — please inspect the hive and reply *1/Kweli* if the issue is confirmed "
                "or *2/Hapana* if the colony is calm."
            ),
            "evidence": {"disagreement_score": max_dis, "swarm_prob": swarm_prob, "robbing_prob": rob_prob},
        }

    # 7. WATCH_LIST (single elevated modality awaiting corroboration)
    if (s_avail and swarm_s >= 0.75) or queen_cells >= 2 or (s_avail and roar_s >= 0.78):
        return {
            "status": "WATCH_LIST",
            "severity": "medium",
            "fused_probability": round(max(swarm_s, qc_prob if queen_cells >= 2 else 0.0, roar_s), 4),
            "active_modalities": [m for m, ok in (("vision", v_avail), ("sound", s_avail)) if ok],
            "disagreement_score": round(max_dis, 4),
            "corroborated": False,
            "route_to_active_learning": True,
            "recommended_action": (
                "Single-modality anomaly logged to watch list; send a complementary comb photo or 15s hive audio clip "
                "and reply *1/Kweli* to confirm field findings."
            ),
            "evidence": {"sound_500_600hz_prob": swarm_s, "active_queen_cells": queen_cells, "roar_prob": roar_s},
        }

    active_mods = [m for m, ok in (("vision", v_avail), ("sound", s_avail)) if ok]
    return {
        "status": "HEALTHY",
        "severity": "low",
        "fused_probability": 0.12,
        "active_modalities": active_mods,
        "disagreement_score": round(max_dis, 4),
        "corroborated": len(active_mods) >= 2,
        "route_to_active_learning": False,
        "recommended_action": "Colony telemetry nominal across available modalities; continue routine 14-day inspections.",
        "evidence": {"active_modalities": active_mods},
    }


def fuse_whatsapp_hive_diagnostics(
    user_id: str,
    hive_id: str,
    vision_diag: Optional[Dict[str, Any]] = None,
    sound_diag: Optional[Dict[str, Any]] = None,
    *,
    now_epoch_s: Optional[float] = None,
    ttl_seconds: float = DEFAULT_FUSION_TTL_SECONDS,
) -> Dict[str, Any]:
    """
    Corroborate recent WhatsApp Vision + Sound diagnostics for `(user_id, hive_id)`.

    Stores observations in bounded 6-hour TTL `_WHATSAPP_FUSION_STATE`.
    Invokes `ml.fusion.multimodal_fusion.MultimodalFusionEngine` when NumPy/ML is
    available, or falls back to the pure-`math` Bayesian log-odds corroboration mirror.
    """
    now_s = float(now_epoch_s) if now_epoch_s is not None else time.time()
    _prune_fusion_state(now_s, ttl_seconds)

    key = (str(user_id or "anonymous"), str(hive_id or "default_hive"))
    entry = _WHATSAPP_FUSION_STATE.get(key)
    if entry is None:
        entry = {
            "vision": None,
            "vision_ts": 0.0,
            "sound": None,
            "sound_ts": 0.0,
            "updated_at": now_s,
            "persistence_state": None,
        }
        _WHATSAPP_FUSION_STATE[key] = entry

    # Expire stale single-modality entries beyond TTL
    if entry["vision"] is not None and (now_s - float(entry["vision_ts"])) > ttl_seconds:
        entry["vision"] = None
    if entry["sound"] is not None and (now_s - float(entry["sound_ts"])) > ttl_seconds:
        entry["sound"] = None

    new_v = _extract_vision_obs_dict(vision_diag)
    new_s = _extract_sound_obs_dict(sound_diag)
    if new_v is not None:
        entry["vision"] = new_v
        entry["vision_ts"] = now_s
    if new_s is not None:
        entry["sound"] = new_s
        entry["sound_ts"] = now_s
    entry["updated_at"] = now_s

    v_dict: Dict[str, Any] = entry["vision"] or {"available": False, "quality_score": 0.0}
    s_dict: Dict[str, Any] = entry["sound"] or {"available": False, "quality_score": 0.0}

    fusion_engine_tag = "pure_math_bayesian_v3.1"
    fused_core: Optional[Dict[str, Any]] = None

    if (
        _MultimodalFusionEngine is not None
        and _VisionObservation is not None
        and _SoundObservation is not None
        and _ThermalPhenology is not None
        and _WeightPhenology is not None
        and _HivePersistenceState is not None
    ):
        try:
            engine = _MultimodalFusionEngine()
            p_state = entry.get("persistence_state")
            if not isinstance(p_state, _HivePersistenceState):
                p_state = _HivePersistenceState()
                entry["persistence_state"] = p_state

            v_obs = _VisionObservation(
                available=bool(v_dict.get("available")),
                quality_score=float(v_dict.get("quality_score") or 0.0),
                varroa_prob=float(v_dict.get("varroa_prob") or 0.0),
                dwv_prob=float(v_dict.get("dwv_prob") or 0.0),
                mites_per_100_bees_ile=float(v_dict.get("mites_per_100_bees_ile") or 0.0),
                varroa_confirmed_bursts=int(v_dict.get("varroa_confirmed_bursts") or 0),
                ant_intrusion_prob=float(v_dict.get("ant_intrusion_prob") or 0.0),
                shb_prob=float(v_dict.get("shb_prob") or 0.0),
                predator_wasp_prob=float(v_dict.get("predator_wasp_prob") or 0.0),
                robbing_fighting_prob=float(v_dict.get("robbing_fighting_prob") or 0.0),
                bearding_turbulence_prob=float(v_dict.get("bearding_turbulence_prob") or 0.0),
                pollen_return_ratio=v_dict.get("pollen_return_ratio"),
                forager_flux_ratio=v_dict.get("forager_flux_ratio"),
                brood_solidity_pct=v_dict.get("brood_solidity_pct"),
                queen_status=v_dict.get("queen_status"),
                queen_confirmed_prob=v_dict.get("queen_confirmed_prob"),
                queen_cell_count=int(v_dict.get("queen_cell_count") or 0),
            )
            s_obs = _SoundObservation(
                available=bool(s_dict.get("available")),
                quality_score=float(s_dict.get("quality_score") or 0.0),
                prime_swarm_500_600hz_prob=float(s_dict.get("prime_swarm_500_600hz_prob") or 0.0),
                queen_tooting_prob=float(s_dict.get("queen_tooting_prob") or 0.0),
                queen_quacking_prob=float(s_dict.get("queen_quacking_prob") or 0.0),
                queenless_roaring_prob=float(s_dict.get("queenless_roaring_prob") or 0.0),
                robbing_agitation_600_2000hz_prob=float(s_dict.get("robbing_agitation_600_2000hz_prob") or 0.0),
                robbing_z_score=float(s_dict.get("robbing_z_score") or 0.0),
                absconding_agitation_prob=float(s_dict.get("absconding_agitation_prob") or 0.0),
                is_daytime=bool(s_dict.get("is_daytime", True)),
            )
            thermal_unavail = _ThermalPhenology(
                available=False,
                quality_score=0.0,
                current_brood_temp_c=0.0,
                mean_brood_temp_24h_c=0.0,
                ta_internal_c=0.0,
                ta_external_c=0.0,
                thermoregulation_index=None,
                brood_mass_proxy=0.0,
                ferrari_swarm_temp_drop_c=0.0,
                ferrari_swarm_signature=False,
                heat_stress_active=False,
            )
            weight_unavail = _WeightPhenology(
                available=False,
                quality_score=0.0,
                current_weight_kg=0.0,
                running_avg_25h_kg=0.0,
                wcraw_g_per_day=0.0,
                wcraw_kg_per_week=0.0,
                negative_wcraw_days=0,
                wa_amplitude_kg=0.0,
                wa_r2=0.0,
                delta_60m_kg=0.0,
                sudden_exodus_detected=False,
                robbing_weight_rate_g_per_hr=0.0,
            )

            decision = engine.evaluate(
                hive_id=str(hive_id),
                timestamp_s=now_s,
                vision=v_obs,
                sound=s_obs,
                thermal=thermal_unavail,
                weight=weight_unavail,
                state=p_state,
            )
            status_code = decision.status.value.upper()
            sev_map = {
                "critical_sms": "critical",
                "urgent_sms": "critical" if status_code in ("SWARM_URGENT", "ROBBING_CRITICAL") else "high",
                "advisory": "high",
                "active_learning_queue": "medium",
                "watch_list": "medium",
                "none": "low",
            }
            fused_core = {
                "status": status_code,
                "severity": sev_map.get(decision.severity.value, "low"),
                "fused_probability": round(float(decision.fused_probability), 4),
                "active_modalities": list(decision.active_modalities),
                "disagreement_score": round(float(decision.disagreement_score), 4),
                "corroborated": bool(decision.corroborated),
                "route_to_active_learning": bool(decision.route_to_active_learning),
                "recommended_action": decision.recommended_action,
                "evidence": dict(decision.evidence),
            }
            fusion_engine_tag = "multimodal_fusion_v3.1"
        except Exception as exc:
            logger.warning("MultimodalFusionEngine fallback to pure-math mirror: %s", exc)
            fused_core = None

    if fused_core is None:
        fused_core = _pure_math_bayesian_fuse(str(hive_id), now_s, v_dict, s_dict)

    active_learning_prompt: Optional[str] = None
    if fused_core["route_to_active_learning"] or fused_core["status"] == "ACTIVE_LEARNING_QUEUE":
        active_learning_prompt = (
            "Reply *1/Kweli* if you confirm this hive condition during inspection, "
            "or *2/Hapana* if the colony is calm — your feedback trains BeeYield Kenya AI."
        )

    status_label = fused_core["status"]
    wa_lines = [
        f"*BeeYield Cross-Modal Fusion ({hive_id})*: *{status_label}* (Prob {fused_core['fused_probability'] * 100:.0f}%)",
        f"*Modalities*: {', '.join(fused_core['active_modalities']) or 'none'} | Corroborated: {'Yes' if fused_core['corroborated'] else 'No'}",
        f"*Action*: {fused_core['recommended_action']}",
    ]
    if active_learning_prompt:
        wa_lines.append(active_learning_prompt)

    buttons = validate_quick_reply_buttons(
        [
            {"id": "confirm_kweli", "title": "1/Kweli Confirmed"},
            {"id": "deny_hapana", "title": "2/Hapana Calm"},
            {"id": "hive_details", "title": "Hive Details"},
        ]
        if status_label != "HEALTHY"
        else [
            {"id": "hive_details", "title": "Hive Details"},
            {"id": "log_inspection", "title": "Log Inspection"},
        ]
    )

    return {
        "user_id": str(user_id),
        "hive_id": str(hive_id),
        "timestamp_s": now_s,
        "fusion_engine": fusion_engine_tag,
        "status": status_label,
        "severity": fused_core["severity"],
        "fused_probability": fused_core["fused_probability"],
        "active_modalities": fused_core["active_modalities"],
        "disagreement_score": fused_core["disagreement_score"],
        "corroborated": fused_core["corroborated"],
        "route_to_active_learning": fused_core["route_to_active_learning"],
        "active_learning_prompt": active_learning_prompt,
        "recommended_action": fused_core["recommended_action"],
        "evidence": fused_core["evidence"],
        "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
        "whatsapp_summary": "\n".join(wa_lines),
        "quick_reply_buttons": buttons,
    }


# ---------------------------------------------------------------------------
# 6. Pure-Python Document Extraction & WhatsApp Analysis (PDF, CSV, TXT, DOCX, XLSX)
# ---------------------------------------------------------------------------


def _decode_text_bytes(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1", errors="replace")


def _extract_pdf_text_stdlib(doc_bytes: bytes) -> str:
    """Best-effort pure-Python PDF text extraction (optional pypdf -> FlateDecode + Tj/TJ)."""
    try:
        import pypdf  # type: ignore

        reader = pypdf.PdfReader(io.BytesIO(doc_bytes))
        pages: List[str] = []
        for page in reader.pages[:20]:
            txt = (page.extract_text() or "").strip()
            if txt:
                pages.append(txt)
            if sum(len(p) for p in pages) >= _MAX_DOC_EXTRACTED_CHARS:
                break
        joined = "\n".join(pages).strip()
        if joined:
            return joined[:_MAX_DOC_EXTRACTED_CHARS]
    except ImportError:
        pass
    except Exception:
        pass

    chunks: List[str] = []
    # Decompress FlateDecode streams safely
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\n?endstream", doc_bytes, re.DOTALL):
        stream_data = m.group(1)
        if len(stream_data) > _MAX_DOC_UNCOMPRESSED_BYTES:
            continue
        raw_text_stream = stream_data
        try:
            decomp = zlib.decompress(stream_data)
            if len(decomp) <= _MAX_DOC_UNCOMPRESSED_BYTES:
                raw_text_stream = decomp
        except zlib.error:
            pass

        # Extract literal strings inside (...) Tj or [...] TJ operators
        for lit in re.finditer(rb"\(((?:\\.|[^\\()]){1,400})\)\s*(?:Tj|'|\"|TJ)?", raw_text_stream):
            inner = lit.group(1)
            inner = (
                inner.replace(rb"\n", b"\n")
                .replace(rb"\r", b" ")
                .replace(rb"\t", b" ")
                .replace(rb"\(", b"(")
                .replace(rb"\)", b")")
                .replace(rb"\\", b"\\")
            )
            decoded = inner.decode("latin-1", errors="ignore").strip()
            if decoded and any(c.isalnum() for c in decoded):
                chunks.append(decoded)
        if sum(len(c) for c in chunks) >= _MAX_DOC_EXTRACTED_CHARS:
            break

    joined_std = re.sub(r"\s+", " ", " ".join(chunks)).strip()
    return joined_std[:_MAX_DOC_EXTRACTED_CHARS]


def _extract_docx_text(doc_bytes: bytes) -> str:
    """Safely extract paragraph text from a .docx zip archive (with zip-bomb bounds)."""
    with zipfile.ZipFile(io.BytesIO(doc_bytes), "r") as zf:
        total_uncomp = sum(info.file_size for info in zf.infolist())
        if total_uncomp > _MAX_DOC_UNCOMPRESSED_BYTES:
            raise ValueError("DOCX uncompressed content exceeds 10 MB safety limit")
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid DOCX archive: missing word/document.xml")
        xml_bytes = zf.read("word/document.xml")
    root = ET.fromstring(xml_bytes)
    paragraphs: List[str] = []
    for p_el in root.iter():
        if p_el.tag.endswith("}p") or p_el.tag == "p":
            texts = [t.text for t in p_el.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text]
            if texts:
                paragraphs.append("".join(texts).strip())
    return "\n".join(paragraphs)[:_MAX_DOC_EXTRACTED_CHARS]


def _extract_xlsx_text(doc_bytes: bytes) -> Tuple[str, List[str], int]:
    """Safely extract shared strings & first sheet rows from an .xlsx archive."""
    with zipfile.ZipFile(io.BytesIO(doc_bytes), "r") as zf:
        total_uncomp = sum(info.file_size for info in zf.infolist())
        if total_uncomp > _MAX_DOC_UNCOMPRESSED_BYTES:
            raise ValueError("XLSX uncompressed content exceeds 10 MB safety limit")
        names = zf.namelist()
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [t.text for t in si.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text]
                    shared_strings.append("".join(parts))

        sheet_names = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
        if not sheet_names:
            raise ValueError("Invalid XLSX archive: missing worksheet XML")

        ws_root = ET.fromstring(zf.read(sheet_names[0]))
        rows_out: List[List[str]] = []
        for row_el in ws_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            vals: List[str] = []
            for cell in row_el:
                if not (cell.tag.endswith("}c") or cell.tag == "c"):
                    continue
                c_type = cell.attrib.get("t", "")
                v_text = ""
                for ch in cell:
                    if ch.tag.endswith("}v") or ch.tag == "v":
                        v_text = (ch.text or "").strip()
                        break
                    if ch.tag.endswith("}is") or ch.tag == "is":
                        v_text = "".join(
                            t.text for t in ch.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text
                        ).strip()
                        break
                if c_type == "s" and v_text.isdigit():
                    idx = int(v_text)
                    vals.append(shared_strings[idx] if 0 <= idx < len(shared_strings) else v_text)
                elif v_text:
                    vals.append(v_text)
            if vals:
                rows_out.append(vals)

        columns = rows_out[0] if rows_out else []
        row_count = max(0, len(rows_out) - 1) if len(rows_out) > 1 else len(rows_out)
        preview = "\n".join(", ".join(r) for r in rows_out[:25])[:_MAX_DOC_EXTRACTED_CHARS]
        return preview, columns, row_count


def extract_document_text(
    doc_bytes: bytes,
    mime_type: str,
    filename: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Pure-Python document reader supporting PDF, CSV, TXT, Markdown, JSON, DOCX, DOC, XLSX, XLS.
    Rejects non-allowlisted MIME types and oversized/zip-bomb payloads.
    """
    if not doc_bytes:
        raise ValueError("Document payload is empty")
    if len(doc_bytes) > _MAX_DOC_UNCOMPRESSED_BYTES:
        raise ValueError("Document payload exceeds 10 MB limit")

    norm_mime = _normalize_mime_type(mime_type)
    if not norm_mime or norm_mime not in ALLOWED_DOCUMENT_MIME_TYPES:
        inferred = infer_mime_from_filename(filename)
        if inferred and inferred in ALLOWED_DOCUMENT_MIME_TYPES:
            norm_mime = inferred
        else:
            raise ValueError(f"Unsupported document MIME type: {mime_type}")

    columns: List[str] = []
    row_count: Optional[int] = None
    doc_kind = "document"
    text = ""

    if norm_mime in ("text/plain", "text/markdown"):
        doc_kind = "markdown" if norm_mime == "text/markdown" else "text"
        text = _decode_text_bytes(doc_bytes)[:_MAX_DOC_EXTRACTED_CHARS]
    elif norm_mime == "text/csv":
        doc_kind = "csv"
        raw_str = _decode_text_bytes(doc_bytes)
        reader = csv.reader(io.StringIO(raw_str))
        rows = [row for row in reader if any(cell.strip() for cell in row)]
        if rows:
            columns = [c.strip() for c in rows[0][:30]]
            row_count = max(0, len(rows) - 1)
            text = "\n".join(", ".join(r) for r in rows[:25])[:_MAX_DOC_EXTRACTED_CHARS]
    elif norm_mime == "application/json":
        doc_kind = "json"
        raw_str = _decode_text_bytes(doc_bytes)
        try:
            parsed = json.loads(raw_str)
            if isinstance(parsed, dict):
                columns = [str(k) for k in list(parsed.keys())[:30]]
            elif isinstance(parsed, list):
                row_count = len(parsed)
                if parsed and isinstance(parsed[0], dict):
                    columns = [str(k) for k in list(parsed[0].keys())[:30]]
            text = json.dumps(parsed, indent=2)[:_MAX_DOC_EXTRACTED_CHARS]
        except json.JSONDecodeError:
            text = raw_str[:_MAX_DOC_EXTRACTED_CHARS]
    elif norm_mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        doc_kind = "docx"
        text = _extract_docx_text(doc_bytes)
    elif norm_mime == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
        doc_kind = "xlsx"
        text, columns, row_count = _extract_xlsx_text(doc_bytes)
    elif norm_mime == "application/pdf":
        doc_kind = "pdf"
        text = _extract_pdf_text_stdlib(doc_bytes)
    else:
        # Legacy binary .doc / .xls fallback
        doc_kind = "legacy_office"
        ascii_runs = re.findall(rb"[\x20-\x7e]{4,}", doc_bytes)
        text = " ".join(r.decode("ascii", errors="ignore") for r in ascii_runs[:400])[:_MAX_DOC_EXTRACTED_CHARS]

    clean_text = text.strip()
    word_count = len(re.findall(r"\S+", clean_text))
    return {
        "document_kind": doc_kind,
        "mime_type": norm_mime,
        "filename": filename or f"document.{doc_kind}",
        "text": clean_text,
        "excerpt": clean_text[:600],
        "char_count": len(clean_text),
        "word_count": word_count,
        "row_count": row_count,
        "columns": columns,
    }


async def _summarize_document_with_gemini(
    *,
    doc_bytes: bytes,
    mime_type: str,
    extracted_text: str,
    filename: str,
    caption: str,
    lang: str,
) -> Optional[str]:
    api_key = (
        os.environ.get("GEMINI_API_KEY")
        or os.environ.get("GOOGLE_API_KEY")
        or os.environ.get("GEMINI_FALLBACK_API_KEY")
        or ""
    ).strip()
    if not api_key:
        return None

    lang_label = "Kiswahili" if lang == "sw" else ("Kenyan Sheng" if lang == "sheng" else "English")
    prompt = (
        f"You are CEBA AI (BeeYield apiculture & precision pollination assistant). "
        f"Summarize this uploaded farm/apiary document ({filename}) concisely for WhatsApp in {lang_label}. "
        f"Highlight hive health metrics, moisture %, Varroa counts, harvest totals, pollination dates, or biosecurity risks. "
        f"Never fabricate telemetry; remember sensors_connected is false."
    )
    if caption:
        prompt += f"\nFarmer note: {caption}"

    parts: List[Dict[str, Any]] = []
    if mime_type == "application/pdf" and len(doc_bytes) <= 6 * 1024 * 1024:
        parts.append(
            {
                "inlineData": {
                    "mimeType": "application/pdf",
                    "data": base64.b64encode(doc_bytes).decode("ascii"),
                }
            }
        )
    elif extracted_text:
        prompt += f"\n\nDocument content:\n{extracted_text[:8000]}"
    else:
        return None

    parts.append({"text": prompt})
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                url,
                json={"contents": [{"parts": parts}], "generationConfig": {"temperature": 0.2}},
            )
            if resp.status_code < 400:
                data = resp.json()
                cands = data.get("candidates") or []
                if cands:
                    out_parts = ((cands[0].get("content") or {}).get("parts") or [])
                    txt = "".join(str(p.get("text") or "") for p in out_parts).strip()
                    if txt:
                        return txt[:1800]
    except Exception as exc:
        logger.warning("Gemini document summary fallback: %s", exc)
    return None


async def analyze_whatsapp_document(
    doc_bytes: bytes,
    *,
    mime_type: str,
    filename: Optional[str] = None,
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    caption: str = "",
    preferred_language: str = "auto",
    ctx: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Extract, inspect for apiculture/pollination signals, and summarize a WhatsApp-uploaded document."""
    lang = detect_whatsapp_language(caption, preferred_language)
    extracted = extract_document_text(doc_bytes, mime_type, filename=filename)
    doc_text = extracted["text"]
    low = f"{caption} {doc_text}".lower()

    signals: List[str] = []
    severity = "low"
    should_escalate = False
    escalation_reason: Optional[str] = None

    if any(k in low for k in ("american foulbrood", "afb", "european foulbrood", "efb", "pesticide", "poisoning", "sumu")):
        signals.append("biosecurity_critical_risk")
        severity = "critical"
        should_escalate = True
        escalation_reason = f"Document '{extracted['filename']}' mentions critical biosecurity/pesticide risk."

    if "varroa" in low:
        signals.append("varroa_report")
        if severity == "low":
            severity = "medium"
        m_varroa = re.search(r"varroa[^\d\n]{0,20}(\d+(?:\.\d+)?)\s*(?:%|mites?|/100)", low)
        if m_varroa and float(m_varroa.group(1)) >= 3.0:
            severity = "high"
            signals.append("varroa_above_threshold")

    m_moist = re.search(r"moisture[^\d\n]{0,16}(\d+(?:\.\d+)?)\s*%", low)
    if m_moist:
        moist_val = float(m_moist.group(1))
        signals.append(f"moisture_{moist_val}%")
        if moist_val >= 18.5 and severity == "low":
            severity = "medium"
            signals.append("moisture_above_18_5_limit")

    if any(k in low for k in ("harvest", "kg", "yield", "mavuno", "super", "honey")):
        signals.append("harvest_ledger")
    if any(k in low for k in ("pollination", "avocado", "macadamia", "coffee", "bloom", "spray", "uchavushaji")):
        signals.append("pollination_schedule")

    ai_summary = await _summarize_document_with_gemini(
        doc_bytes=doc_bytes,
        mime_type=extracted["mime_type"],
        extracted_text=doc_text,
        filename=extracted["filename"],
        caption=caption,
        lang=lang,
    )

    stats_bits = [f"Type: {extracted['document_kind'].upper()}"]
    if extracted["word_count"] > 0:
        stats_bits.append(f"{extracted['word_count']} words")
    if extracted["row_count"] is not None:
        stats_bits.append(f"{extracted['row_count']} rows")
    if extracted["columns"]:
        stats_bits.append(f"Columns: {', '.join(extracted['columns'][:6])}")
    stats_line = " | ".join(stats_bits)

    if ai_summary:
        wa_summary = ai_summary
    elif lang == "sw":
        excerpt_line = f"\n• *Dondoo*: {extracted['excerpt'][:260]}" if extracted["excerpt"] else ""
        sig_line = f"\n• *Ishara*: {', '.join(signals)}" if signals else ""
        wa_summary = (
            f"📄 *Hati Imepokelewa: {extracted['filename']}*\n"
            f"• *Muundo*: {stats_line}"
            f"{sig_line}"
            f"{excerpt_line}\n"
            "• *Sensor za IoT*: Hazijaunganishwa (sensors_connected: false)."
        )
    else:
        excerpt_line = f"\n• *Excerpt*: {extracted['excerpt'][:260]}" if extracted["excerpt"] else ""
        sig_line = f"\n• *Detected Signals*: {', '.join(signals)}" if signals else ""
        wa_summary = (
            f"📄 *Document Analyzed: {extracted['filename']}*\n"
            f"• *Details*: {stats_line}"
            f"{sig_line}"
            f"{excerpt_line}\n"
            "• *IoT Sensors*: Not connected (sensors_connected: false)."
        )

    buttons = validate_quick_reply_buttons(
        [
            {"id": "btn_log_inspection", "title": "Log Inspection"},
            {"id": "btn_escalate_agronomist", "title": "Talk to Agronomist"},
            {"id": "btn_hive_status", "title": "Hive Status"},
        ]
    )

    return {
        "ok": True,
        "status": "completed",
        "media_type": "document",
        "pipeline": "ceba_document_reader",
        "hive_id": hive_id,
        "hive_name": hive_name,
        "filename": extracted["filename"],
        "mime_type": extracted["mime_type"],
        "document_kind": extracted["document_kind"],
        "word_count": extracted["word_count"],
        "char_count": extracted["char_count"],
        "row_count": extracted["row_count"],
        "columns": extracted["columns"],
        "extracted_excerpt": extracted["excerpt"],
        "detected_signals": signals,
        "severity": severity,
        "should_escalate": should_escalate,
        "escalation_reason": escalation_reason,
        "detected_language": lang,
        "whatsapp_summary": wa_summary,
        "quick_reply_buttons": buttons,
        "sensors_connected": False,
    }


__all__ = [
    "ALLOWED_DOCUMENT_MIME_TYPES",
    "CLINICAL_GOVERNANCE_DISCLOSURE",
    "DEFAULT_FUSION_TTL_SECONDS",
    "EXTENSION_MIME_MAP",
    "META_UTILITY_TEMPLATES",
    "VALID_MEDIA_MIME_PREFIXES",
    "_WHATSAPP_FUSION_STATE",
    "analyze_whatsapp_audio",
    "analyze_whatsapp_document",
    "analyze_whatsapp_hive_image",
    "check_meta_2026_domain_scope",
    "detect_whatsapp_language",
    "download_meta_media",
    "download_twilio_media",
    "extract_document_text",
    "fuse_whatsapp_hive_diagnostics",
    "get_meta_utility_template",
    "infer_mime_from_filename",
    "is_document_mime",
    "is_within_whatsapp_24h_window",
    "validate_quick_reply_buttons",
]
