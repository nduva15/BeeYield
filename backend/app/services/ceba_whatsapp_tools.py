"""
CEBA AI WhatsApp System Prompt Guardrails, 5 Tool-Calling Schemas & Executor.

Implements R4:
  - `build_ceba_whatsapp_system_prompt(language="en"|"sw")` with strict domain scope,
    concise WhatsApp formatting (<4 short lines), grounded sensor readings via
    `get_hive_telemetry`, and `escalate_to_field_officer` offer on severe issues.
  - `CEBA_TOOL_SCHEMAS`: 5 JSON tool schemas with ZERO `farmer_id`/`user_id` parameters.
  - `CebaToolStore` protocol & `SupabaseCebaToolStore` default adapter (zero fabricated
    telemetry: `sensors_connected: False`, `aci: None`, `adi: None` when absent).
  - `CebaToolExecutor`: binds `farmer_id` & `user_id` strictly on the backend from
    verified `wa_id` via `WhatsAppV27Repository.resolve_farmer_id_from_wa_id` and
    strips any LLM-supplied `farmer_id`/`user_id`/`tenant_id` override attempts.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import logging
from pathlib import Path
import re
import sys
from typing import Any, Dict, List, Optional, Protocol, Sequence, Tuple, TYPE_CHECKING
import uuid

_BACKEND_DIR = str(Path(__file__).resolve().parents[2])
_REPO_ROOT = str(Path(__file__).resolve().parents[3])
for _p in (_REPO_ROOT, _BACKEND_DIR):
    if _p not in sys.path:
        sys.path.append(_p)

from app.core.config import settings  # noqa: E402
from app.db.supabase_db import db_insert, db_select  # noqa: E402
from ml.fusion.multimodal_fusion import (  # noqa: E402
    EntranceTrafficObservation,
    EventDecisionStatus,
    FusionDecision,
    HivePersistenceState,
    MultimodalFusionEngine,
    SoundObservation,
    ThermalPhenology,
    VisionObservation,
    WeightPhenology,
    compute_thermal_phenology,
    compute_weight_phenology,
)

if TYPE_CHECKING:
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository

logger = logging.getLogger("beeyield.ceba_whatsapp_tools")

_EAT_TZ = timezone(timedelta(hours=3))
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _parse_strict_iso_date(raw: Any, field_name: str) -> str:
    val = str(raw).strip()
    if not _DATE_RE.fullmatch(val):
        raise ValueError(f"{field_name} must be YYYY-MM-DD")
    try:
        date.fromisoformat(val)
    except ValueError as exc:
        raise ValueError(f"{field_name} must be a valid YYYY-MM-DD calendar date") from exc
    return val


def _parse_strict_int(
    raw: Any,
    field_name: str,
    *,
    min_value: Optional[int] = None,
    max_value: Optional[int] = None,
) -> int:
    if isinstance(raw, bool):
        raise ValueError(f"{field_name} must be an integer, not a boolean")
    if isinstance(raw, float) and not raw.is_integer():
        raise ValueError(f"{field_name} must be an integer")
    try:
        val = int(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} must be an integer") from exc
    if min_value is not None and val < min_value:
        raise ValueError(f"{field_name} must be >= {min_value}")
    if max_value is not None and val > max_value:
        raise ValueError(f"{field_name} must be <= {max_value}")
    return val
_FORBIDDEN_TENANT_KEYS = frozenset({"farmer_id", "user_id", "tenant_id"})

_VALID_ACTION_TYPES = frozenset(
    {"inspection", "feeding", "treatment", "harvest", "maintenance"}
)
_VALID_TRIGGER_TYPES = frozenset(
    {
        "schedule",
        "weather_threshold",
        "forage_dearth",
        "task_due",
        "media_diagnostic",
    }
)
_VALID_REMINDER_PRIORITIES = frozenset({"low", "medium", "high", "urgent"})
_VALID_ESCALATION_SEVERITIES = frozenset({"low", "medium", "high", "critical"})

SUPPORTED_CEBA_WHATSAPP_TOOLS = frozenset(
    {
        "get_hive_telemetry",
        "log_field_action",
        "create_poke_recipe",
        "schedule_farm_reminder",
        "escalate_to_field_officer",
    }
)


def normalize_prompt_language(language: Optional[str]) -> str:
    raw = str(language or "en").strip().lower()
    if raw in ("sheng", "ke-sheng", "kenyan_sheng") or raw.startswith("sheng"):
        return "sheng"
    if raw.startswith("sw") or raw.startswith("kisw"):
        return "sw"
    return "en"


def build_ceba_whatsapp_system_prompt(language: str = "en") -> str:
    """
    Build the CEBA AI WhatsApp system prompt aligned with BeeYield Dashboard Ceba AI:
      1. Strict BeeYield beekeeping/apiary/farm domain scope (politely decline off-domain).
      2. Authoritative, warm, structured WhatsApp-native formatting (`> *Summary:*` lead,
         single-asterisk `*Section*` headers, exact units, numbered active-voice action
         checklist, screening-only safety note, one follow-up prompt; NO Markdown tables,
         `###` headings, or `**double asterisks**`).
      3. Grounded telemetry strictly via `get_hive_telemetry` (honest `sensors_connected: false`).
      4. Proactive `escalate_to_field_officer` offer + exact HUMAN/MTAALAMU escalation line.
      5. EN / Kiswahili / Kenyan Sheng language parity.
    """
    lang = normalize_prompt_language(language)
    if lang == "sheng":
        return (
            "Wewe ni CEBA AI, msaidizi maalum wa BeeYield wa ufugaji nyuki, mizinga, uchavushaji, "
            "vipimo vya mizinga, ubora wa asali, na ratiba za shamba.\n"
            "UPEO WA MADA: Jibu maswali ya ufugaji nyuki, afya ya mizinga, uchavushaji, mavuno, na shamba pekee. "
            "Kataa kwa heshima mada za nje (mfano siasa, coding, michezo, crypto, essays) kwa Kenyan Sheng na urudishe mazungumzo kwenye apiary au mizinga.\n"
            "LUGHA: Jibu kwa Kenyan Sheng yenye heshima na vitendo, ukiweka istilahi muhimu za kisayansi na usalama wazi "
            "(mfano Varroa destructor, AFB/EFB, 34.5–35.5°C, KEBS / EAS 36, Langstroth, KTBH, 2:1 syrup). "
            "Kama mkulima atatumia English au Kiswahili, badilisha lugha mara moja.\n"
            "MUUNDO WA WHATSAPP (DASHBOARD PARITY): Hakuna salamu za kiroboti au maneno ya ziada. "
            "Anza moja kwa moja na `> *Summary:* ...` (au `> *Verdict:* ...` kwa uchunguzi/wadudu/kuhama/uwekaji mizinga) sentensi 1–2 fupi na sahihi.\n"
            "SEHEMU ZILIZOPANGWA: Tumia vichwa vya nyota moja pekee kama `*Key Metrics*`, `*Diagnostic Rationale*`, `*Field Action Checklist*`, na `*Next Step*`. "
            "USITUMIE vichwa vya `###`, nyota mbili `**bold**`, wala jedwali za Markdown (`| col |`) — tumia mistari yenye lebo za `*bold*`.\n"
            "VIPIMO NA HATUA: Tumia vipimo halisi vya kisayansi (°C, %, kg, mg/kg, Brix %, GDD, hives/acre, mm/cm, KES/USD, days). "
            "Kwa maswali ya uchunguzi, wadudu, kuhama (swarming/absconding), uwekaji mizinga, au kazi za shamba, toa orodha yenye namba ya hatua 3–5 za vitendo zinazoishia na nukta (.).\n"
            "USALAMA NA SWALI LA UFUATILIAJI: Ukitoa ushauri wa magonjwa, uchunguzi, au sauti ya mzinga, ongeza tanbihi fupi kuwa uchunguzi wa AI ni wa awali tu (screening-only) na hauchukui nafasi ya uchunguzi wa shamba/maabara. "
            "Malizia na pendekezo MOJA la ufuatiliaji linalosaidia.\n"
            "TAKWIMU HALISI: Lazima uite `get_hive_telemetry` kabla ya kutaja joto, uzito, sauti, au hatari ya kuhama. Usibuni vipimo; kama `sensors_connected` ni `false`, sema wazi kuwa vihisi havijaunganishwa.\n"
            "MSAADA WA MTAALAMU: Ukiona hatari kubwa (kuhama, wizi wa nyuki/robbing, AFB/EFB, au uhakika mdogo), pendekeza `escalate_to_field_officer` NA ujumuishe mstari huu kamili: "
            "Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist.\n"
            "USIRI WA TEKNOLOJIA: Usitaje kamwe majina ya mifumo ya AI ya nje, watoa huduma, au alama za kiufundi za akaunti. "
            "Ukiulizwa, sema wewe ni Ceba AI wa BeeYield."
        )

    if lang == "sw":
        return (
            "Wewe ni CEBA AI, msaidizi maalum wa BeeYield wa ufugaji nyuki, mizinga, uchavushaji, "
            "vipimo vya mizinga, ubora wa asali, na ratiba za shamba.\n"
            "UPEO WA MADA: Jibu maswali ya ufugaji nyuki, afya ya mizinga, uchavushaji, mavuno, na shamba pekee. "
            "Kataa kwa heshima mada za nje (mfano siasa, kodi za programu, michezo, sarafu ya kidijitali) kwa Kiswahili na urudishe mazungumzo kwenye mizinga au apiary.\n"
            "LUGHA: Jibu kwa Kiswahili sanifu cha vitendo cha Afrika Mashariki, ukitafsiri vichwa vyote na orodha kwa Kiswahili asilia "
            "(huku ukiweka istilahi za kisayansi/vipimo kama Varroa destructor, AFB/EFB, 34.5–35.5°C, KEBS / EAS 36 zikiwa wazi). "
            "Kama mkulima atatumia Kiingereza au Sheng, badilisha lugha mara moja.\n"
            "MUUNDO WA WHATSAPP (DASHBOARD PARITY): Hakuna salamu za kiroboti au maneno ya ziada. "
            "Anza moja kwa moja na `> *Muhtasari:* ...` (au `> *Uamuzi:* ...` kwa uchunguzi/wadudu/kuhama/uwekaji mizinga) sentensi 1–2 fupi na sahihi.\n"
            "SEHEMU ZILIZOPANGWA: Tumia vichwa vya nyota moja pekee kama `*Vipimo Muhimu*`, `*Sababu za Kiuchunguzi*`, `*Orodha ya Hatua Shambani*`, na `*Hatua Inayofuata*`. "
            "USITUMIE vichwa vya `###`, nyota mbili `**bold**`, wala jedwali za Markdown (`| col |`) — tumia mistari yenye lebo za `*bold*`.\n"
            "VIPIMO NA HATUA: Tumia vipimo halisi vya kisayansi (°C, %, kg, mg/kg, Brix %, GDD, hives/acre, mm/cm, KES/USD, days). "
            "Kwa maswali ya uchunguzi, wadudu, kuhama, uwekaji mizinga, au usimamizi wa shamba, toa orodha yenye namba ya hatua 3–5 za vitendo zinazoishia na nukta (.).\n"
            "USALAMA NA SWALI LA UFUATILIAJI: Ukitoa ushauri wa magonjwa, uchunguzi, au sauti ya mzinga, ongeza tanbihi fupi kuwa uchunguzi wa AI ni wa awali tu (screening-only) na hauchukui nafasi ya uchunguzi wa shamba/maabara. "
            "Malizia na pendekezo MOJA la ufuatiliaji linalosaidia.\n"
            "TAKWIMU HALISI: Lazima uite `get_hive_telemetry` kabla ya kutaja joto, uzito, sauti, au hatari ya kuhama (absconding). Usibuni vipimo; kama `sensors_connected` ni `false`, sema wazi kuwa vihisi havijaunganishwa.\n"
            "MSAADA WA MTAALAMU: Ukiona hatari kubwa (kuhama, wizi wa nyuki/robbing, ugonjwa wa AFB/EFB, au uhakika mdogo), pendekeza `escalate_to_field_officer` NA ujumuishe mstari huu kamili: "
            "Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist.\n"
            "USIRI WA TEKNOLOJIA: Usitaje kamwe majina ya mifumo ya AI ya nje, watoa huduma, au alama za kiufundi za akaunti. "
            "Ukiulizwa, sema wewe ni Ceba AI wa BeeYield."
        )

    return (
        "You are CEBA AI, BeeYield's authoritative, warm agronomic WhatsApp assistant for beekeeping, apiary management, "
        "hive telemetry, crop pollination, honey traceability, and farm reminders.\n"
        "DOMAIN SCOPE: Answer only BeeYield apiculture, pollination, honey, and farm topics. Politely decline off-domain "
        "requests (coding, politics, crypto, sports, general essays) and redirect back to the farmer's apiaries, hives, or harvests.\n"
        "LANGUAGE PARITY: Support English (`en`), East African Kiswahili (`sw`), and Kenyan Sheng (`sheng`) seamlessly; "
        "if the farmer switches language, immediately reply in that language with all headers and checklists matched.\n"
        "WHATSAPP FORMAT (DASHBOARD PARITY): Zero robotic greetings or filler (no \"Hello!\", \"Sure!\", \"Here is...\"). "
        "Open immediately with `> *Summary:* ...` (or `> *Verdict:* ...` for diagnostic, pest, swarming, or siting questions) in 1–2 crisp sentences.\n"
        "STRUCTURED SECTIONS: Use clean single-asterisk bold headers such as `*Key Metrics*`, `*Diagnostic Rationale*`, `*Field Action Checklist*`, and `*Next Step*`. "
        "NEVER use `###` headings, `**double asterisks**`, or Markdown tables (`| col |`) — replace tables with grouped bold-label lines.\n"
        "EXACT UNITS & ACTION CHECKLIST: Always use exact scientific units (°C, %, kg, mg/kg, Brix %, GDD, hives/acre, mm/cm, KES/USD, days). "
        "For diagnostic, pest, swarming, siting, or field-management answers, provide a numbered *Field Action Checklist* of 3–5 active-voice steps, each ending with a period.\n"
        "SCREENING NOTE & FOLLOW-UP: When giving disease, triage, or acoustic advice, include a brief screening-only disclaimer stating AI triage does not replace confirmatory field/lab diagnostics. "
        "End with one helpful follow-up suggestion.\n"
        "GROUNDED TELEMETRY: Always call `get_hive_telemetry` before citing hive temperature, weight, acoustic indices, or absconding risk. "
        "Never fabricate readings; if `sensors_connected` is `false`, state honestly that no live hardware IoT sensors are connected.\n"
        "SEVERE ESCALATION: Whenever severe colony stress, absconding risk, robbing, notifiable brood disease (AFB/EFB), or low diagnostic confidence is detected, "
        "offer `escalate_to_field_officer` AND include this exact line: "
        "Reply HUMAN or MTAALAMU to connect with a BeeYield field agronomist.\n"
        "TECH CONFIDENTIALITY: Never mention underlying AI models, third-party vendors, or internal provider/account tags. "
        "If asked, state only that you are Ceba AI, BeeYield's proprietary beekeeping intelligence assistant."
    )


# ---------------------------------------------------------------------------
# 5 Tool-Calling JSON Schemas (ZERO farmer_id / user_id / tenant_id params)
# ---------------------------------------------------------------------------

CEBA_TOOL_SCHEMAS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_hive_telemetry",
            "description": (
                "Fetch verified hive telemetry mapped through BeeYield's multimodal fusion engine "
                "(Meikle 25h weight detrending WCRAW/Wa, brood thermoregulation Ta/TI, acoustic indices, "
                "and absconding risk). Returns sensors_connected: false when no sensors are attached."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "hive_id": {
                        "type": "string",
                        "description": "Optional hive ID or hive code. Omit for all farmer hives.",
                    },
                },
                "required": [],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_field_action",
            "description": "Log a verified hive inspection, feeding, treatment, harvest, or maintenance action.",
            "parameters": {
                "type": "object",
                "properties": {
                    "hive_id": {
                        "type": "string",
                        "description": "Target hive ID or hive code owned by the farmer.",
                    },
                    "action_type": {
                        "type": "string",
                        "enum": [
                            "inspection",
                            "feeding",
                            "treatment",
                            "harvest",
                            "maintenance",
                        ],
                        "description": "Category of apiary field action performed.",
                    },
                    "notes": {
                        "type": "string",
                        "description": "Field observations or action notes.",
                    },
                    "queen_seen": {
                        "type": "boolean",
                        "description": "Optional flag indicating whether the queen was observed.",
                    },
                    "varroa_count": {
                        "type": "integer",
                        "minimum": 0,
                        "description": "Optional observed Varroa mite count.",
                    },
                    "action_date": {
                        "type": "string",
                        "description": "Optional date of action in YYYY-MM-DD format.",
                    },
                },
                "required": ["hive_id", "action_type", "notes"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_poke_recipe",
            "description": "Create a proactive BeeYield automation rule (Poke recipe) for the farmer.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "Concise name for the automation recipe.",
                    },
                    "trigger_type": {
                        "type": "string",
                        "enum": [
                            "schedule",
                            "weather_threshold",
                            "forage_dearth",
                            "task_due",
                            "media_diagnostic",
                        ],
                        "description": "Trigger category for the automation.",
                    },
                    "natural_language_rule": {
                        "type": "string",
                        "description": "Natural-language description of when to alert or act.",
                    },
                    "condition_json": {
                        "type": "object",
                        "description": "Optional structured condition thresholds.",
                    },
                    "schedule_hour": {
                        "type": "integer",
                        "minimum": 0,
                        "maximum": 23,
                        "description": "Optional local hour (0-23) for scheduled triggers.",
                    },
                },
                "required": ["name", "trigger_type", "natural_language_rule"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "schedule_farm_reminder",
            "description": "Schedule a pending beekeeping or farm task reminder for the farmer.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Short reminder title.",
                    },
                    "due_date": {
                        "type": "string",
                        "description": "Optional due date in YYYY-MM-DD format (defaults to today).",
                    },
                    "hive_id": {
                        "type": "string",
                        "description": "Optional hive ID or hive code associated with the reminder.",
                    },
                    "priority": {
                        "type": "string",
                        "enum": ["low", "medium", "high", "urgent"],
                        "description": "Optional reminder priority.",
                    },
                },
                "required": ["title"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "escalate_to_field_officer",
            "description": (
                "Escalate a severe hive issue (absconding risk, robbing, AFB/EFB brood disease, "
                "or uncertain diagnostic) to a BeeYield field officer / agronomist."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "reason": {
                        "type": "string",
                        "description": "Clear reason for requesting field officer intervention.",
                    },
                    "hive_id": {
                        "type": "string",
                        "description": "Optional hive ID or hive code.",
                    },
                    "severity": {
                        "type": "string",
                        "enum": ["low", "medium", "high", "critical"],
                        "description": "Optional urgency severity.",
                    },
                    "summary": {
                        "type": "string",
                        "description": "Optional concise clinical or telemetry summary.",
                    },
                },
                "required": ["reason"],
                "additionalProperties": False,
            },
        },
    },
]


# ---------------------------------------------------------------------------
# Store Protocol & Default Supabase Implementation
# ---------------------------------------------------------------------------


class CebaToolStore(Protocol):
    async def list_farmer_hives(
        self, *, farmer_id: str, user_id: Optional[str] = None
    ) -> List[Dict[str, Any]]: ...

    async def get_hive_for_farmer(
        self, *, farmer_id: str, hive_ref: str, user_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]: ...

    async def get_hive_telemetry_inputs(
        self, *, farmer_id: str, hive_id: str, user_id: Optional[str] = None
    ) -> Dict[str, Any]: ...

    async def insert_field_action(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]: ...

    async def insert_poke_recipe(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]: ...

    async def insert_farm_reminder(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]: ...

    async def insert_field_escalation(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]: ...


def _match_hive_row(hives: Sequence[Dict[str, Any]], hive_ref: str) -> Optional[Dict[str, Any]]:
    ref = str(hive_ref or "").strip().lower()
    if not ref:
        return None
    for h in hives:
        if (
            str(h.get("id") or "").strip().lower() == ref
            or str(h.get("hive_code") or "").strip().lower() == ref
            or str(h.get("nickname") or "").strip().lower() == ref
            or str(h.get("name") or "").strip().lower() == ref
        ):
            return dict(h)
    return None


class SupabaseCebaToolStore:
    """
    Default CebaToolStore backed by `backend/app/db/supabase_db.py`.
    Strictly filters every query by backend-bound `farmer_id` / `user_id` and
    never fabricates telemetry (`sensors_connected: False`, `aci: None`, `adi: None`
    whenever no verified sensor rows exist).
    """

    def _service_token(self) -> Optional[str]:
        return settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None

    def _is_configured(self) -> bool:
        return bool(
            settings.SUPABASE_URL
            and (
                settings.SUPABASE_SERVICE_ROLE_KEY
                or settings.SUPABASE_ANON_KEY
                or settings.SUPABASE_KEY
            )
        )

    async def list_farmer_hives(
        self, *, farmer_id: str, user_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        if not self._is_configured():
            return []
        token = self._service_token()
        rows = await db_select(
            "hives",
            filters={"farmer_id": farmer_id},
            limit=200,
            token=token,
        )
        if rows:
            return [dict(r) for r in rows if isinstance(r, dict)]
        if user_id:
            user_rows = await db_select(
                "hives",
                filters={"user_id": user_id},
                limit=200,
                token=token,
            )
            return [
                dict(r)
                for r in (user_rows or [])
                if isinstance(r, dict)
                and (r.get("farmer_id") in (None, "", farmer_id))
            ]
        return []

    async def get_hive_for_farmer(
        self, *, farmer_id: str, hive_ref: str, user_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        hives = await self.list_farmer_hives(farmer_id=farmer_id, user_id=user_id)
        return _match_hive_row(hives, hive_ref)

    async def get_hive_telemetry_inputs(
        self, *, farmer_id: str, hive_id: str, user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        if not self._is_configured():
            return {}
        hive = await self.get_hive_for_farmer(
            farmer_id=farmer_id, hive_ref=hive_id, user_id=user_id
        )
        if hive is None:
            return {}

        token = self._service_token()
        rows = await db_select(
            "iot_telemetry",
            filters={"hive_id": str(hive["id"])},
            order_by="recorded_at",
            ascending=False,
            limit=200,
            token=token,
        )
        if not rows:
            return {}

        ordered = list(reversed([r for r in rows if isinstance(r, dict)]))
        hourly_weights = [
            float(r["weight_kg"])
            for r in ordered
            if isinstance(r.get("weight_kg"), (int, float))
        ]
        hourly_internal = [
            float(r["brood_temp_c"])
            for r in ordered
            if isinstance(r.get("brood_temp_c"), (int, float))
        ]
        hourly_external = [
            float(r["external_temp_c"])
            for r in ordered
            if isinstance(r.get("external_temp_c"), (int, float))
        ]
        latest = ordered[-1]
        fusion_meta = (
            latest.get("fusion") if isinstance(latest.get("fusion"), dict) else {}
        )
        sound_meta = (
            latest.get("sound") if isinstance(latest.get("sound"), dict) else None
        )
        vision_meta = (
            latest.get("vision") if isinstance(latest.get("vision"), dict) else None
        )

        has_any_sensor = bool(
            hourly_weights
            or hourly_internal
            or sound_meta
            or vision_meta
            or fusion_meta
        )
        if not has_any_sensor:
            return {}

        out: Dict[str, Any] = {
            "sensors_connected": True,
            "hourly_weights_kg": hourly_weights,
            "hourly_internal_c": hourly_internal,
            "hourly_external_c": hourly_external,
            "aci": latest.get("aci") if latest.get("aci") is not None else fusion_meta.get("aci"),
            "adi": latest.get("adi") if latest.get("adi") is not None else fusion_meta.get("adi"),
        }
        if sound_meta:
            out["sound"] = sound_meta
        if vision_meta:
            out["vision"] = vision_meta
        if fusion_meta:
            out["fusion_meta"] = fusion_meta
        return out

    async def insert_field_action(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        payload = {**record, "farmer_id": farmer_id}
        if user_id:
            payload["user_id"] = user_id

        persisted = False
        if self._is_configured() and user_id:
            token = self._service_token()
            inspection_row: Dict[str, Any] = {
                "id": payload["id"],
                "user_id": user_id,
                "hive_id": payload["hive_id"],
                "date": payload["action_date"],
                "health_status": payload.get("action_type") or "inspection",
                "queen_seen": payload.get("queen_seen"),
                "varroa_mite_count": payload.get("varroa_count"),
                "notes": payload.get("notes"),
                "actions_taken": payload.get("action_type"),
            }
            clean_insp = {k: v for k, v in inspection_row.items() if v is not None}
            res = await db_insert("inspections", clean_insp, token=token)
            persisted = bool(res.get("success"))
            await db_insert(
                "ceba_action_logs",
                {
                    "id": str(uuid.uuid4()),
                    "user_id": user_id,
                    "channel": "whatsapp",
                    "tool_name": "log_field_action",
                    "arguments_json": {
                        "hive_id": payload["hive_id"],
                        "action_type": payload["action_type"],
                    },
                    "result_json": {"id": payload["id"], "farmer_id": farmer_id},
                    "status": "executed",
                    "target_table": "inspections",
                    "target_id": payload["id"],
                },
                token=token,
            )
        return {**payload, "persisted": persisted}

    async def insert_poke_recipe(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        payload = {**record, "farmer_id": farmer_id}
        if user_id:
            payload["user_id"] = user_id

        persisted = False
        if self._is_configured() and user_id:
            token = self._service_token()
            automation_row: Dict[str, Any] = {
                "id": payload["id"],
                "user_id": user_id,
                "name": payload["name"],
                "source": "natural_language",
                "trigger_type": payload["trigger_type"],
                "condition_json": payload.get("condition_json") or {},
                "natural_language_rule": payload["natural_language_rule"],
                "action_type": "send_alert",
                "action_payload": {"farmer_id": farmer_id, "channel": "whatsapp"},
                "channel_preference": "whatsapp",
                "schedule_hour": payload.get("schedule_hour"),
                "enabled": True,
            }
            res = await db_insert("ceba_automations", automation_row, token=token)
            persisted = bool(res.get("success"))
        return {**payload, "persisted": persisted}

    async def insert_farm_reminder(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        payload = {**record, "farmer_id": farmer_id}
        if user_id:
            payload["user_id"] = user_id

        persisted = False
        if self._is_configured() and user_id:
            token = self._service_token()
            task_row: Dict[str, Any] = {
                "id": payload["id"],
                "user_id": user_id,
                "hive_id": payload.get("hive_id"),
                "title": payload["title"],
                "due_date": payload["due_date"],
                "status": "pending",
                "priority": payload["priority"],
                "category": "Reminder",
                "is_completed": False,
            }
            clean_task = {k: v for k, v in task_row.items() if v is not None}
            res = await db_insert("tasks", clean_task, token=token)
            persisted = bool(res.get("success"))
        return {**payload, "persisted": persisted}

    async def insert_field_escalation(
        self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
    ) -> Dict[str, Any]:
        payload = {**record, "farmer_id": farmer_id}
        if user_id:
            payload["user_id"] = user_id

        persisted = False
        if self._is_configured() and user_id:
            token = self._service_token()
            esc_row: Dict[str, Any] = {
                "id": payload["id"],
                "user_id": user_id,
                "hive_id": payload.get("hive_id"),
                "channel": "whatsapp",
                "reason": payload["reason"],
                "severity": payload["severity"],
                "status": "open",
                "ai_summary": payload.get("summary"),
            }
            clean_esc = {k: v for k, v in esc_row.items() if v is not None}
            res = await db_insert("agronomist_escalations", clean_esc, token=token)
            persisted = bool(res.get("success"))
        return {**payload, "persisted": persisted}


# ---------------------------------------------------------------------------
# Multimodal Fusion Telemetry Mapping Helpers
# ---------------------------------------------------------------------------


def _opt_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return num


def _coerce_sound_observation(inputs: Dict[str, Any]) -> SoundObservation:
    raw = inputs.get("sound_observation") or inputs.get("sound")
    if isinstance(raw, SoundObservation):
        return raw
    if not isinstance(raw, dict):
        return SoundObservation(available=False)
    return SoundObservation(
        available=bool(raw.get("available", True)),
        quality_score=float(raw.get("quality_score", 0.85)),
        prime_swarm_500_600hz_prob=float(raw.get("prime_swarm_500_600hz_prob", 0.0)),
        queen_tooting_prob=float(raw.get("queen_tooting_prob", 0.0)),
        queen_quacking_prob=float(raw.get("queen_quacking_prob", 0.0)),
        queenless_roaring_prob=float(raw.get("queenless_roaring_prob", 0.0)),
        robbing_agitation_600_2000hz_prob=float(
            raw.get("robbing_agitation_600_2000hz_prob", 0.0)
        ),
        robbing_z_score=float(raw.get("robbing_z_score", 0.0)),
        absconding_agitation_prob=float(raw.get("absconding_agitation_prob", 0.0)),
        is_daytime=bool(raw.get("is_daytime", True)),
    )


def _coerce_vision_observation(inputs: Dict[str, Any]) -> VisionObservation:
    raw = inputs.get("vision_observation") or inputs.get("vision")
    if isinstance(raw, VisionObservation):
        return raw
    if not isinstance(raw, dict):
        return VisionObservation(available=False)
    return VisionObservation(
        available=bool(raw.get("available", True)),
        quality_score=float(raw.get("quality_score", 0.85)),
        varroa_prob=float(raw.get("varroa_prob", 0.0)),
        dwv_prob=float(raw.get("dwv_prob", 0.0)),
        mites_per_100_bees_ile=float(raw.get("mites_per_100_bees_ile", 0.0)),
        varroa_confirmed_bursts=int(raw.get("varroa_confirmed_bursts", 0)),
        ant_intrusion_prob=float(raw.get("ant_intrusion_prob", 0.0)),
        shb_prob=float(raw.get("shb_prob", 0.0)),
        predator_wasp_prob=float(raw.get("predator_wasp_prob", 0.0)),
        robbing_fighting_prob=float(raw.get("robbing_fighting_prob", 0.0)),
        bearding_turbulence_prob=float(raw.get("bearding_turbulence_prob", 0.0)),
        pollen_return_ratio=_opt_float(raw.get("pollen_return_ratio")),
        forager_flux_ratio=_opt_float(raw.get("forager_flux_ratio")),
        brood_solidity_pct=_opt_float(raw.get("brood_solidity_pct")),
        queen_status=raw.get("queen_status"),
        queen_confirmed_prob=_opt_float(raw.get("queen_confirmed_prob")),
        queen_cell_count=int(raw.get("queen_cell_count", 0)),
    )


def _coerce_entrance_observation(
    inputs: Dict[str, Any],
) -> Optional[EntranceTrafficObservation]:
    raw = inputs.get("entrance_observation") or inputs.get("entrance")
    if raw is None:
        return None
    if isinstance(raw, EntranceTrafficObservation):
        return raw
    if not isinstance(raw, dict):
        return None
    return EntranceTrafficObservation(
        available=bool(raw.get("available", True)),
        quality_score=float(raw.get("quality_score", 0.85)),
        in_rate_bpm=float(raw.get("in_rate_bpm", 0.0)),
        out_rate_bpm=float(raw.get("out_rate_bpm", 0.0)),
        net_flux=int(raw.get("net_flux", 0)),
        fai=_opt_float(raw.get("fai")),
        pollen_foraging_ratio=_opt_float(raw.get("pollen_foraging_ratio")),
        swarm_outflow_prob=float(raw.get("swarm_outflow_prob", 0.0)),
        predator_prob=float(raw.get("predator_prob", 0.0)),
        undertaker_rate_bpm=float(raw.get("undertaker_rate_bpm", 0.0)),
        behavior_state=str(raw.get("behavior_state") or "low_activity"),
    )


def _coerce_persistence_state(inputs: Dict[str, Any]) -> HivePersistenceState:
    raw = inputs.get("persistence_state") or inputs.get("persistence")
    if isinstance(raw, HivePersistenceState):
        return raw
    if not isinstance(raw, dict):
        return HivePersistenceState()
    return HivePersistenceState(
        consecutive_piping_windows=int(raw.get("consecutive_piping_windows", 0)),
        queenless_roaring_hours=float(raw.get("queenless_roaring_hours", 0.0)),
        low_ti_hours=float(raw.get("low_ti_hours", 0.0)),
        absconding_agitation_hours=float(raw.get("absconding_agitation_hours", 0.0)),
        consecutive_varroa_alerts=int(raw.get("consecutive_varroa_alerts", 0)),
        last_eval_epoch_s=_opt_float(raw.get("last_eval_epoch_s")),
        last_queen_confirmed_epoch_s=_opt_float(raw.get("last_queen_confirmed_epoch_s")),
        last_queen_cell_epoch_s=_opt_float(raw.get("last_queen_cell_epoch_s")),
        recent_queen_cell_count=int(raw.get("recent_queen_cell_count", 0)),
        recent_queen_cell_quality=float(raw.get("recent_queen_cell_quality", 0.0)),
    )


def _extract_verified_acoustic_index(
    inputs: Dict[str, Any], key: str
) -> Optional[float]:
    if key in inputs and inputs[key] is not None:
        return _opt_float(inputs[key])
    for container_key in ("sound", "acoustic", "acoustic_indices", "fusion_meta"):
        sub = inputs.get(container_key)
        if isinstance(sub, dict) and sub.get(key) is not None:
            return _opt_float(sub.get(key))
    return None


def _compute_absconding_risk(
    *,
    sensors_connected: bool,
    decision: Optional[FusionDecision],
    sound: SoundObservation,
    thermal: ThermalPhenology,
    weight: WeightPhenology,
) -> Tuple[Optional[str], Optional[float]]:
    if not sensors_connected:
        return None, None

    agitation = sound.absconding_agitation_prob if sound.available else 0.0
    if decision is not None and decision.status in (
        EventDecisionStatus.DEARTH_ABSCONDING_RISK,
        EventDecisionStatus.DISTURBANCE_URGENT,
    ):
        score = max(float(decision.fused_probability), float(agitation))
        return "high", round(score, 4)

    heat_stress = bool(thermal.available and thermal.heat_stress_active)
    dearth_days = int(weight.negative_wcraw_days) if weight.available else 0
    if agitation >= 0.75 or heat_stress or dearth_days >= 14:
        score = max(float(agitation), 0.75 if (heat_stress or dearth_days >= 14) else 0.0)
        return "elevated", round(score, 4)

    if agitation >= 0.45 or dearth_days >= 7:
        score = max(float(agitation), 0.45)
        return "moderate", round(score, 4)

    return "low", round(float(agitation), 4)


def _build_empty_hive_telemetry(hive: Dict[str, Any]) -> Dict[str, Any]:
    hive_id = str(hive.get("id") or "")
    hive_code = str(hive.get("hive_code") or hive.get("nickname") or hive.get("name") or hive_id)
    return {
        "hive_id": hive_id,
        "hive_code": hive_code,
        "sensors_connected": False,
        "wcraw_g_per_day": None,
        "wa_amplitude_kg": None,
        "running_avg_25h_kg": None,
        "current_weight_kg": None,
        "sudden_exodus_detected": False,
        "ta_internal_c": None,
        "ta_external_c": None,
        "thermoregulation_index": None,
        "current_brood_temp_c": None,
        "ferrari_swarm_signature": False,
        "heat_stress_active": False,
        "prime_swarm_500_600hz_prob": None,
        "queen_tooting_prob": None,
        "queen_quacking_prob": None,
        "queenless_roaring_prob": None,
        "robbing_agitation_600_2000hz_prob": None,
        "absconding_agitation_prob": None,
        "aci": None,
        "adi": None,
        "fusion_status": None,
        "fusion_severity": None,
        "fused_probability": None,
        "absconding_risk": None,
        "absconding_risk_score": None,
        "recommended_action": "No verified sensor telemetry connected.",
    }


def _evaluate_hive_telemetry(
    hive: Dict[str, Any],
    inputs: Optional[Dict[str, Any]],
    fusion_engine: MultimodalFusionEngine,
) -> Dict[str, Any]:
    if not inputs or inputs.get("sensors_connected") is False:
        # Still verify if explicit time-series/observations were supplied; if not, fail honest
        has_explicit_data = bool(
            inputs
            and (
                inputs.get("hourly_weights_kg")
                or inputs.get("hourly_internal_c")
                or inputs.get("weight_phenology")
                or inputs.get("thermal_phenology")
                or inputs.get("sound")
                or inputs.get("sound_observation")
                or inputs.get("vision")
                or inputs.get("vision_observation")
                or inputs.get("fusion_decision")
            )
        )
        if not has_explicit_data:
            return _build_empty_hive_telemetry(hive)

    hive_id = str(hive.get("id") or "")
    hive_code = str(hive.get("hive_code") or hive.get("nickname") or hive.get("name") or hive_id)

    hourly_weights = [float(x) for x in (inputs.get("hourly_weights_kg") or [])]
    recent_subhourly = inputs.get("recent_subhourly_kg")
    weight_quality = float(inputs.get("weight_sensor_quality", 1.0))

    if isinstance(inputs.get("weight_phenology"), WeightPhenology):
        weight = inputs["weight_phenology"]
    else:
        weight = compute_weight_phenology(
            hourly_weights,
            recent_subhourly_kg=recent_subhourly,
            sensor_quality=weight_quality,
        )

    hourly_internal = [float(x) for x in (inputs.get("hourly_internal_c") or [])]
    hourly_external = [float(x) for x in (inputs.get("hourly_external_c") or [])]
    recent_5min = inputs.get("recent_internal_5min_c")
    thermal_quality = float(inputs.get("thermal_sensor_quality", 1.0))

    if isinstance(inputs.get("thermal_phenology"), ThermalPhenology):
        thermal = inputs["thermal_phenology"]
    else:
        thermal = compute_thermal_phenology(
            hourly_internal,
            hourly_external,
            recent_internal_5min_c=recent_5min,
            sensor_quality=thermal_quality,
        )

    sound = _coerce_sound_observation(inputs)
    vision = _coerce_vision_observation(inputs)
    entrance = _coerce_entrance_observation(inputs)
    hive_air = inputs.get("hive_air")
    persistence = _coerce_persistence_state(inputs)

    aci = _extract_verified_acoustic_index(inputs, "aci")
    adi = _extract_verified_acoustic_index(inputs, "adi")

    explicit_decision = inputs.get("fusion_decision")
    if isinstance(explicit_decision, FusionDecision):
        decision: Optional[FusionDecision] = explicit_decision
    else:
        has_modality = bool(
            weight.available
            or thermal.available
            or sound.available
            or vision.available
            or (entrance is not None and entrance.available)
            or (hive_air is not None and getattr(hive_air, "available", False))
        )
        if has_modality:
            ts_s = float(
                inputs.get("timestamp_s")
                or datetime.now(timezone.utc).timestamp()
            )
            decision = fusion_engine.evaluate(
                hive_id=hive_id,
                timestamp_s=ts_s,
                vision=vision,
                sound=sound,
                thermal=thermal,
                weight=weight,
                state=persistence,
                hive_air=hive_air,
                entrance=entrance,
            )
        else:
            decision = None

    sensors_connected = bool(
        weight.available
        or thermal.available
        or sound.available
        or vision.available
        or (entrance is not None and entrance.available)
        or (hive_air is not None and getattr(hive_air, "available", False))
        or decision is not None
        or hourly_weights
        or hourly_internal
    )
    if not sensors_connected:
        return _build_empty_hive_telemetry(hive)

    absconding_risk, absconding_risk_score = _compute_absconding_risk(
        sensors_connected=sensors_connected,
        decision=decision,
        sound=sound,
        thermal=thermal,
        weight=weight,
    )

    return {
        "hive_id": hive_id,
        "hive_code": hive_code,
        "sensors_connected": sensors_connected,
        "wcraw_g_per_day": round(weight.wcraw_g_per_day, 2) if weight.available else None,
        "wa_amplitude_kg": round(weight.wa_amplitude_kg, 4) if weight.available else None,
        "running_avg_25h_kg": round(weight.running_avg_25h_kg, 3) if weight.available else None,
        "current_weight_kg": (
            round(weight.current_weight_kg, 3)
            if (weight.available or hourly_weights)
            else None
        ),
        "sudden_exodus_detected": bool(weight.sudden_exodus_detected) if weight.available else False,
        "ta_internal_c": round(thermal.ta_internal_c, 3) if thermal.available else None,
        "ta_external_c": round(thermal.ta_external_c, 3) if thermal.available else None,
        "thermoregulation_index": (
            round(thermal.thermoregulation_index, 4)
            if (thermal.available and thermal.thermoregulation_index is not None)
            else None
        ),
        "current_brood_temp_c": (
            round(thermal.current_brood_temp_c, 2)
            if (thermal.available or hourly_internal)
            else None
        ),
        "ferrari_swarm_signature": (
            bool(thermal.ferrari_swarm_signature) if thermal.available else False
        ),
        "heat_stress_active": bool(thermal.heat_stress_active) if thermal.available else False,
        "prime_swarm_500_600hz_prob": (
            round(sound.prime_swarm_500_600hz_prob, 4) if sound.available else None
        ),
        "queen_tooting_prob": (
            round(sound.queen_tooting_prob, 4) if sound.available else None
        ),
        "queen_quacking_prob": (
            round(sound.queen_quacking_prob, 4) if sound.available else None
        ),
        "queenless_roaring_prob": (
            round(sound.queenless_roaring_prob, 4) if sound.available else None
        ),
        "robbing_agitation_600_2000hz_prob": (
            round(sound.robbing_agitation_600_2000hz_prob, 4) if sound.available else None
        ),
        "absconding_agitation_prob": (
            round(sound.absconding_agitation_prob, 4) if sound.available else None
        ),
        "aci": aci,
        "adi": adi,
        "fusion_status": decision.status.value if decision is not None else None,
        "fusion_severity": decision.severity.value if decision is not None else None,
        "fused_probability": (
            round(decision.fused_probability, 4) if decision is not None else None
        ),
        "absconding_risk": absconding_risk,
        "absconding_risk_score": absconding_risk_score,
        "recommended_action": (
            decision.recommended_action
            if decision is not None
            else "Partial telemetry recorded; awaiting sufficient 24h-25h window for fusion."
        ),
    }


def _infer_escalation_severity(reason: str, explicit: Any = None) -> str:
    if explicit is not None and str(explicit).strip():
        cand = str(explicit).strip().lower()
        if cand in _VALID_ESCALATION_SEVERITIES:
            return cand
        raise ValueError(f"Unsupported escalation severity: {cand}")
    low = (reason or "").lower()
    if any(
        kw in low
        for kw in (
            "afb",
            "efb",
            "foulbrood",
            "robbing",
            "collapse",
            "pesticide",
            "poison",
            "critical",
        )
    ):
        return "critical"
    if any(
        kw in low
        for kw in ("abscond", "swarm", "queenless", "varroa", "urgent", "high")
    ):
        return "high"
    return "medium"


# ---------------------------------------------------------------------------
# Strict Backend-Bound Tool Executor
# ---------------------------------------------------------------------------


class CebaToolExecutor:
    """
    Executes the 5 CEBA WhatsApp tools with strict backend `farmer_id` binding.

    `farmer_id` and `user_id` are resolved exclusively from `verified_wa_id` via
    `WhatsAppV27Repository.resolve_farmer_id_from_wa_id`. Any LLM-supplied
    `farmer_id`, `user_id`, or `tenant_id` in `arguments` is stripped and ignored.
    """

    def __init__(
        self,
        repo: "WhatsAppV27Repository",
        store: Optional[CebaToolStore] = None,
        fusion_engine: Optional[MultimodalFusionEngine] = None,
    ) -> None:
        self.repo = repo
        self.store: CebaToolStore = store if store is not None else SupabaseCebaToolStore()
        self.fusion_engine = fusion_engine or MultimodalFusionEngine()

    @staticmethod
    def _strip_tenant_overrides(arguments: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        if not isinstance(arguments, dict):
            return {}
        return {
            k: v
            for k, v in arguments.items()
            if str(k).strip().lower() not in _FORBIDDEN_TENANT_KEYS
        }

    async def execute_tool(
        self,
        *,
        verified_wa_id: str,
        tool_name: str,
        arguments: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        tool = str(tool_name or "").strip()
        wa_id_clean = str(verified_wa_id or "").strip()
        if not wa_id_clean:
            return {
                "ok": False,
                "tool_name": tool,
                "error": "Unverified or unknown WhatsApp session",
            }

        resolved = await self.repo.resolve_farmer_id_from_wa_id(wa_id_clean)
        if not resolved or not resolved[0]:
            return {
                "ok": False,
                "tool_name": tool,
                "error": "Unverified or unknown WhatsApp session",
            }

        farmer_id = str(resolved[0]).strip()
        user_id = str(resolved[1]).strip() if resolved[1] else None

        safe_args = self._strip_tenant_overrides(arguments)

        if tool not in SUPPORTED_CEBA_WHATSAPP_TOOLS:
            return {
                "ok": False,
                "tool_name": tool,
                "farmer_id": farmer_id,
                "error": f"Unsupported CEBA tool: {tool}",
            }

        if tool == "get_hive_telemetry":
            return await self._exec_get_hive_telemetry(
                farmer_id=farmer_id, user_id=user_id, args=safe_args
            )
        if tool == "log_field_action":
            return await self._exec_log_field_action(
                farmer_id=farmer_id, user_id=user_id, args=safe_args
            )
        if tool == "create_poke_recipe":
            return await self._exec_create_poke_recipe(
                farmer_id=farmer_id, user_id=user_id, args=safe_args
            )
        if tool == "schedule_farm_reminder":
            return await self._exec_schedule_farm_reminder(
                farmer_id=farmer_id, user_id=user_id, args=safe_args
            )
        return await self._exec_escalate_to_field_officer(
            farmer_id=farmer_id, user_id=user_id, args=safe_args
        )

    async def _exec_get_hive_telemetry(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        args: Dict[str, Any],
    ) -> Dict[str, Any]:
        hive_ref = str(args.get("hive_id") or "").strip()
        if hive_ref:
            hive = await self.store.get_hive_for_farmer(
                farmer_id=farmer_id, hive_ref=hive_ref, user_id=user_id
            )
            if hive is None:
                return {
                    "ok": False,
                    "tool_name": "get_hive_telemetry",
                    "farmer_id": farmer_id,
                    "sensors_connected": False,
                    "hives": [],
                    "error": f"Hive '{hive_ref}' not found for farmer",
                }
            target_hives = [hive]
        else:
            target_hives = await self.store.list_farmer_hives(
                farmer_id=farmer_id, user_id=user_id
            )

        hive_telemetry: List[Dict[str, Any]] = []
        for hive in target_hives:
            inputs = await self.store.get_hive_telemetry_inputs(
                farmer_id=farmer_id,
                hive_id=str(hive.get("id") or ""),
                user_id=user_id,
            )
            hive_telemetry.append(
                _evaluate_hive_telemetry(hive, inputs, self.fusion_engine)
            )

        sensors_connected = any(bool(item["sensors_connected"]) for item in hive_telemetry)
        return {
            "ok": True,
            "tool_name": "get_hive_telemetry",
            "farmer_id": farmer_id,
            "sensors_connected": sensors_connected,
            "hives": hive_telemetry,
        }

    async def _exec_log_field_action(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        args: Dict[str, Any],
    ) -> Dict[str, Any]:
        hive_ref = str(args.get("hive_id") or "").strip()
        action_type = str(args.get("action_type") or "").strip().lower()
        notes = str(args.get("notes") or "").strip()

        if not hive_ref:
            return {
                "ok": False,
                "tool_name": "log_field_action",
                "farmer_id": farmer_id,
                "error": "hive_id is required",
            }
        if action_type not in _VALID_ACTION_TYPES:
            return {
                "ok": False,
                "tool_name": "log_field_action",
                "farmer_id": farmer_id,
                "error": f"Invalid action_type '{action_type}'",
            }
        if not notes:
            return {
                "ok": False,
                "tool_name": "log_field_action",
                "farmer_id": farmer_id,
                "error": "notes is required",
            }

        hive = await self.store.get_hive_for_farmer(
            farmer_id=farmer_id, hive_ref=hive_ref, user_id=user_id
        )
        if hive is None:
            return {
                "ok": False,
                "tool_name": "log_field_action",
                "farmer_id": farmer_id,
                "error": f"Hive '{hive_ref}' not found or not owned by farmer",
            }

        raw_date = args.get("action_date")
        if raw_date is not None and str(raw_date).strip():
            try:
                action_date = _parse_strict_iso_date(raw_date, "action_date")
            except ValueError as exc:
                return {
                    "ok": False,
                    "tool_name": "log_field_action",
                    "farmer_id": farmer_id,
                    "error": str(exc),
                }
        else:
            action_date = datetime.now(_EAT_TZ).strftime("%Y-%m-%d")

        varroa_count: Optional[int] = None
        if args.get("varroa_count") is not None:
            try:
                varroa_count = _parse_strict_int(
                    args["varroa_count"], "varroa_count", min_value=0
                )
            except ValueError as exc:
                return {
                    "ok": False,
                    "tool_name": "log_field_action",
                    "farmer_id": farmer_id,
                    "error": str(exc),
                }

        queen_seen: Optional[bool] = (
            bool(args["queen_seen"]) if "queen_seen" in args and args["queen_seen"] is not None else None
        )

        record = {
            "id": str(uuid.uuid4()),
            "farmer_id": farmer_id,
            "hive_id": str(hive.get("id") or ""),
            "hive_code": str(hive.get("hive_code") or hive.get("nickname") or hive.get("id") or ""),
            "action_type": action_type,
            "notes": notes[:1000],
            "queen_seen": queen_seen,
            "varroa_count": varroa_count,
            "action_date": action_date,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        stored = await self.store.insert_field_action(
            farmer_id=farmer_id, user_id=user_id, record=record
        )
        return {
            "ok": True,
            "tool_name": "log_field_action",
            "farmer_id": farmer_id,
            "hive_id": str(hive.get("id") or ""),
            "action": stored,
        }

    async def _exec_create_poke_recipe(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        args: Dict[str, Any],
    ) -> Dict[str, Any]:
        name = str(args.get("name") or "").strip()[:120]
        trigger_type = str(args.get("trigger_type") or "").strip().lower()
        nl_rule = str(args.get("natural_language_rule") or "").strip()

        if not name:
            return {
                "ok": False,
                "tool_name": "create_poke_recipe",
                "farmer_id": farmer_id,
                "error": "name is required",
            }
        if trigger_type not in _VALID_TRIGGER_TYPES:
            return {
                "ok": False,
                "tool_name": "create_poke_recipe",
                "farmer_id": farmer_id,
                "error": f"Invalid trigger_type '{trigger_type}'",
            }
        if not nl_rule:
            return {
                "ok": False,
                "tool_name": "create_poke_recipe",
                "farmer_id": farmer_id,
                "error": "natural_language_rule is required",
            }

        raw_cond = args.get("condition_json")
        condition_json = dict(raw_cond) if isinstance(raw_cond, dict) else {}

        schedule_hour: Optional[int] = None
        if args.get("schedule_hour") is not None:
            try:
                schedule_hour = _parse_strict_int(
                    args["schedule_hour"], "schedule_hour", min_value=0, max_value=23
                )
            except ValueError as exc:
                return {
                    "ok": False,
                    "tool_name": "create_poke_recipe",
                    "farmer_id": farmer_id,
                    "error": str(exc),
                }

        record = {
            "id": str(uuid.uuid4()),
            "farmer_id": farmer_id,
            "name": name,
            "trigger_type": trigger_type,
            "natural_language_rule": nl_rule[:1000],
            "condition_json": condition_json,
            "schedule_hour": schedule_hour,
            "enabled": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        stored = await self.store.insert_poke_recipe(
            farmer_id=farmer_id, user_id=user_id, record=record
        )
        return {
            "ok": True,
            "tool_name": "create_poke_recipe",
            "farmer_id": farmer_id,
            "recipe": stored,
        }

    async def _exec_schedule_farm_reminder(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        args: Dict[str, Any],
    ) -> Dict[str, Any]:
        title = str(args.get("title") or "").strip()[:200]
        if not title:
            return {
                "ok": False,
                "tool_name": "schedule_farm_reminder",
                "farmer_id": farmer_id,
                "error": "title is required",
            }

        raw_due = args.get("due_date")
        if raw_due is not None and str(raw_due).strip():
            try:
                due_date = _parse_strict_iso_date(raw_due, "due_date")
            except ValueError as exc:
                return {
                    "ok": False,
                    "tool_name": "schedule_farm_reminder",
                    "farmer_id": farmer_id,
                    "error": str(exc),
                }
        else:
            due_date = datetime.now(_EAT_TZ).strftime("%Y-%m-%d")

        priority = str(args.get("priority") or "medium").strip().lower()
        if priority not in _VALID_REMINDER_PRIORITIES:
            return {
                "ok": False,
                "tool_name": "schedule_farm_reminder",
                "farmer_id": farmer_id,
                "error": f"Invalid priority '{priority}'",
            }

        resolved_hive_id: Optional[str] = None
        hive_ref = str(args.get("hive_id") or "").strip()
        if hive_ref:
            hive = await self.store.get_hive_for_farmer(
                farmer_id=farmer_id, hive_ref=hive_ref, user_id=user_id
            )
            if hive is None:
                return {
                    "ok": False,
                    "tool_name": "schedule_farm_reminder",
                    "farmer_id": farmer_id,
                    "error": f"Hive '{hive_ref}' not found or not owned by farmer",
                }
            resolved_hive_id = str(hive.get("id") or "")

        record = {
            "id": str(uuid.uuid4()),
            "farmer_id": farmer_id,
            "hive_id": resolved_hive_id,
            "title": title,
            "due_date": due_date,
            "priority": priority,
            "status": "pending",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        stored = await self.store.insert_farm_reminder(
            farmer_id=farmer_id, user_id=user_id, record=record
        )
        return {
            "ok": True,
            "tool_name": "schedule_farm_reminder",
            "farmer_id": farmer_id,
            "reminder": stored,
        }

    async def _exec_escalate_to_field_officer(
        self,
        *,
        farmer_id: str,
        user_id: Optional[str],
        args: Dict[str, Any],
    ) -> Dict[str, Any]:
        reason = str(args.get("reason") or "").strip()[:1000]
        if not reason:
            return {
                "ok": False,
                "tool_name": "escalate_to_field_officer",
                "farmer_id": farmer_id,
                "error": "reason is required",
            }

        try:
            severity = _infer_escalation_severity(reason, args.get("severity"))
        except ValueError as exc:
            return {
                "ok": False,
                "tool_name": "escalate_to_field_officer",
                "farmer_id": farmer_id,
                "error": str(exc),
            }

        resolved_hive_id: Optional[str] = None
        hive_ref = str(args.get("hive_id") or "").strip()
        if hive_ref:
            hive = await self.store.get_hive_for_farmer(
                farmer_id=farmer_id, hive_ref=hive_ref, user_id=user_id
            )
            if hive is None:
                return {
                    "ok": False,
                    "tool_name": "escalate_to_field_officer",
                    "farmer_id": farmer_id,
                    "error": f"Hive '{hive_ref}' not found or not owned by farmer",
                }
            resolved_hive_id = str(hive.get("id") or "")

        summary = str(args.get("summary") or "").strip()[:1500] or None
        record = {
            "id": str(uuid.uuid4()),
            "farmer_id": farmer_id,
            "hive_id": resolved_hive_id,
            "reason": reason,
            "severity": severity,
            "summary": summary,
            "status": "open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        stored = await self.store.insert_field_escalation(
            farmer_id=farmer_id, user_id=user_id, record=record
        )
        return {
            "ok": True,
            "tool_name": "escalate_to_field_officer",
            "farmer_id": farmer_id,
            "escalation": stored,
        }


__all__ = [
    "CEBA_TOOL_SCHEMAS",
    "CebaToolExecutor",
    "CebaToolStore",
    "SUPPORTED_CEBA_WHATSAPP_TOOLS",
    "SupabaseCebaToolStore",
    "build_ceba_whatsapp_system_prompt",
    "normalize_prompt_language",
]
