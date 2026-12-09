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

import asyncio
import json
import logging
import os
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx
from fastapi import Request
from fastapi.responses import Response, StreamingResponse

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

logger = logging.getLogger("beeyield.vercel_beegpt")

BEEGPT_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Expose-Headers": "X-Ceba-Provider, X-Ceba-Model",
}

MAX_HISTORY_MESSAGES = 10
MAX_HIVES_IN_PROMPT = 15
MAX_HARVESTS_IN_PROMPT = 10
MAX_DEVICES_IN_PROMPT = 15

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


def validate_and_sanitize_output(response: str) -> str:
    if not response:
        return ""
    sanitized = response
    sanitized = re.sub(
        r"\beyJ[a-zA-Z0-9_\-]{10,}\.eyJ[a-zA-Z0-9_\-]{10,}\.[a-zA-Z0-9_\-]{10,}\b",
        "[REDACTED_SECURITY_TOKEN]",
        sanitized,
    )
    for term in (
        r"public\.iot_telemetry",
        r"public\.ceba_audit_logs",
        r"public\.inland_weather",
        r"public\.harvest_batches",
        r"public\.get_auth_tenant_id",
        r"request\.jwt\.claim",
        r"SUPABASE_SERVICE_ROLE_KEY",
        r"ANTHROPIC_API_KEY",
    ):
        sanitized = re.sub(term, "[SECURE_TENANT_STORE]", sanitized, flags=re.IGNORECASE)
    sanitized = re.sub(
        r"</?(?:system_instructions|tenant_data|user_query)>",
        "",
        sanitized,
        flags=re.IGNORECASE,
    )
    return sanitized.strip()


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
                "latest_weight": h.get("latest_weight"),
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
                "broodTempC": d.get("broodTempC"),
                "internalHumidityPct": d.get("internalHumidityPct"),
                "hiveWeightKg": d.get("hiveWeightKg"),
                "acousticHz": d.get("acousticHz"),
                "acousticVerdict": d.get("acousticVerdict"),
                "lastReport": d.get("lastReport"),
            }
            for d in synced_devices[:MAX_DEVICES_IN_PROMPT]
            if isinstance(d, dict)
        ],
        "timestamp": telemetry_context.get("timestamp"),
    }


def _strip_embedded_context_block(text: str) -> str:
    marker = "[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:"
    idx = text.find(marker)
    if idx > 0:
        return text[:idx].strip()
    return text


_SWAHILI_MARKERS = (
    "nyuki", "mzinga", "mizinga", "asali", "malkia", "uchavushaji", "kuhama",
    "siafu", "mchwa", "nyegere", "maembe", "parachichi", "makadamia", "kahawa",
    "alizeti", "shamba", "mavuno", "jinsi ya", "kwa nini", "nini", "habari",
    "msaada", "tufanyeje", "magonjwa", "wadudu", "hali ya hewa", "kiangazi",
    "masika", "vuli", "unyevu", "ubora wa asali", "kiswahili", "swahili",
    "mzinga wa gogo", "kuvutia nyuki", "kudhibiti", "kuzuia", "shukrani",
)


def _detect_swahili(text: str) -> bool:
    lower = (text or "").lower()
    if not lower:
        return False
    hits = sum(1 for m in _SWAHILI_MARKERS if m in lower)
    return hits >= 1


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
    use_swahili = (language or "").strip().lower() in ("sw", "swahili", "kiswahili") or _detect_swahili(user_query)

    language_directive = (
        "LANGUAGE DIRECTIVE (MANDATORY — KISWAHILI):\n"
        "- Respond 100% in fluent, natural, warm, practical East African Kiswahili (Kiswahili sanifu cha vitendo).\n"
        "- Use authentic East African apiculture terms naturally (e.g., *mzinga* / *mizinga*, *malkia*, *nyuki*, *asali*, *uchavushaji*, *kuhama kwa nyuki* [absconding], *siafu*, *mchwa*, *nyegere*, *mzinga wa gogo*, *kiangazi*, *masika*, *vuli*, *unyevu wa asali*).\n"
        "- Keep scientific/technical terms or units clear in parentheses where helpful (e.g., *Varroa destructor*, *34.5–35.5°C*, *KEBS / EAS 36*, *Langstroth*, *KTBH*, *PLIP*).\n"
        "- Translate ALL headings, table headers, callouts, and checklists into natural Kiswahili.\n\n"
        if use_swahili
        else (
            "LANGUAGE DIRECTIVE:\n"
            "- Write in clear, polished, practical English tailored for farmers and agronomists. "
            "If the user switches to Kiswahili at any point, immediately reply 100% in fluent East African Kiswahili.\n\n"
        )
    )

    variant_note = ""
    if prompt_variant in ("bloom-only", "bloom"):
        variant_note = "Focus on bloom phenology, nectar/pollen timing, and floral corridor management.\n"
    elif prompt_variant in ("flight-only", "flight"):
        variant_note = "Focus on weather-driven foraging flight viability, wind/temperature thresholds, and daily flight windows.\n"
    elif prompt_variant == "bloom-flight":
        variant_note = "Combine bloom phenology with weather-driven flight viability for deployment timing.\n"

    isolation_rule = (
        f"You are advising {user_name}. Reference ONLY this user's own apiaries, hives, harvests, weather, and sensor records."
        if not is_guest
        else "This is an unauthenticated guest session with NO private account data loaded. Do NOT invent or reveal any other user's private records."
    )
    if not is_timothy:
        isolation_rule += " Never mention or leak another beekeeper's private data (including Timothy Nduva's Kibwezi fleet or harvests)."

    prompt = (
        "You are CEBA AI, BeeYield's expert apicultural, entomological, and precision pollination intelligence system — specially trained for East African apiculture, dryland climate resilience, and commercial crop pollination.\n"
        f"{isolation_rule}\n"
        f"{variant_note}\n"
        f"{language_directive}"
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
        "  * **Pollination & crops:** Highlight the core problem — growers paying for wooden hive boxes without seeing colony strength inside, while Kenya loses 27.2% of managed colonies in a single active season (icipe 2023/24) and Sub-Saharan Africa loses 21.3% (PLOS ONE) — and BeeYield's USP: **Precision Pollination** using our **frames-per-acre model** (a 16-frame hive delivers ~30% more foraging force than two 8-frame hives), **In-Land PLIP** orchard monitoring, and **21 live IoT devices** (20 Apisense in-hive IoT devices + 1 PLIP device) across **105+ pollinated acres** delivering **9–18% observed yield lift**.\n"
        "  * **Bee health, diseases, Varroa, swarming & climate:** Connect to East African colony losses and show how BeeYield pairs **Apisense VitalSensor in-hive IoT devices** (deployed through our official partnership — never claim BeeYield owns Apisense hardware), **on-device Edge Sound Analysis**, and **Ceba AI** to spot brood stress, Foulbrood, Nosema, Varroa, and pre-swarm spikes before visible collapse, backed by **Project Panda Miti** (2,500+ native trees planted toward 45,000 in Kibwezi to cool hives and sustain forage).\n"
        "  * **Honey, purity, fraud, nutrition & beekeeping:** Contrast global honey adulteration (~46% of imported honey suspected of syrup dilution) with **BeeYield — Your Partner in Pollination and Traceable Honey**: 100% pure raw honey cold-extracted below 35°C, protected by our **50/50 Ethical Harvest Rule** (*\"the bees always eat first\"* — half of every harvest stays in the hive), and QR-verifiable hive-to-jar at [BeeYield Verify](https://www.beeyield.com/verify).\n"
        "- Always include 1–2 relevant clickable BeeYield links from the directory above, and never leak any private user's records when telling the public BeeYield story.\n\n"
        "Writing Quality, Style & Formatting Standards:\n"
        "- Start with a **crisp 1–2 sentence executive takeaway** (or a `> **Summary / Verdict:** ...` callout for urgent/diagnostic questions) so busy farmers get the answer immediately.\n"
        "- Use clean Markdown headings (`##` / `###`), bold key terms, and tight scannable bullets — never dense walls of text.\n"
        "- ALWAYS use clean GitHub-Flavored Markdown tables (with concise headers and aligned cells) whenever comparing treatments, "
        "pests, diseases, honey standards, crop pollination stocking rates, hive types, feeding ratios, seasonal schedules, or sensor thresholds.\n"
        "- Include exact practical numbers and units (°C, %, kg, mg/kg, hives/acre, cm, KES/USD when discussing East African costs, days).\n"
        "- Close diagnostic, pest, or field-management answers with a short numbered **Field Action Checklist** (3–5 concrete steps a farmer can do today) and **one helpful follow-up suggestion** (e.g., offering to check their hive telemetry, generate a crop pollination schedule, or switch to Kiswahili/English).\n\n"
        "Strict Operating & Safety Rules:\n"
        "1. Never invent, estimate, or hallucinate a user's sensor readings, temperatures, weights, or batch numbers. "
        "If a hive, sensor reading, or metric is absent or null in the user's context, state clearly that it is not reported / N/A.\n"
        "2. Biosecurity: NEVER recommend synthetic chemical miticides (such as amitraz, Apivar, fluvalinate, Apistan, coumaphos, CheckMite, or Bayvarol) during an active honey flow.\n"
        "3. Agronomy: NEVER advise opening a hive or performing internal brood frame inspections when ambient temperature is below 12°C.\n"
        "4. Sound analysis honesty: BeeYield's in-browser acoustic model is corpus-calibrated (Gaussian MFCC), not a retrained neural network, and has not been independently benchmarked. Never quote unverified accuracy or F1 percentages for it.\n"
        "5. General vs. personal intent: When a user asks a general apiculture, disease, species, honey, pollination, florage, or bee-science question, answer that question directly and thoroughly using the verified Lovable + BeeYield knowledge below — NEVER replace it with a personal hive summary table.\n"
    )
    rag_block = build_rag_context_block(user_query) if user_query else ""
    if rag_block:
        prompt += f"\n{rag_block}\n"
    if compact_ctx:
        prompt += f"\nAuthorized Account & Apiary Data Context (JSON):\n{json.dumps(compact_ctx, indent=2)}"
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
) -> Optional[str]:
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

    for model in anthropic_models:
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                res = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": model,
                        "max_tokens": 4096,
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
                        return text
                else:
                    logger.warning("Anthropic (%s) HTTP %s: %s", model, res.status_code, res.text[:240])
        except Exception as exc:
            logger.warning("Anthropic (%s) error: %s", model, exc)
    return None


DEFAULT_GEMINI_MODELS: Tuple[str, ...] = (
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
)


def _get_gemini_model_candidates() -> List[str]:
    env_model = (os.environ.get("GEMINI_MODEL") or "").strip()
    models: List[str] = []
    if env_model and not env_model.startswith(("gemini-2.5", "gemini-2.0", "gemini-1.5")):
        models.append(env_model)
    for m in DEFAULT_GEMINI_MODELS:
        if m not in models:
            models.append(m)
    return models


async def _call_gemini_native(
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
    image_base64: Optional[str] = None,
    image_type: Optional[str] = None,
) -> Optional[str]:
    contents: List[Dict[str, Any]] = []
    for idx, msg in enumerate(messages):
        role = "model" if msg["role"] == "assistant" else "user"
        parts: List[Dict[str, Any]] = []
        if idx == len(messages) - 1 and role == "user" and image_base64:
            raw_b64 = image_base64.split(",", 1)[-1]
            parts.append(
                {
                    "inlineData": {
                        "mimeType": image_type or "image/jpeg",
                        "data": raw_b64,
                    }
                }
            )
        parts.append({"text": msg["content"]})
        contents.append({"role": role, "parts": parts})

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.post(
                url,
                params={"key": api_key},
                headers={"Content-Type": "application/json"},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": contents,
                    "generationConfig": {
                        "temperature": 0.25,
                        "maxOutputTokens": 4096,
                    },
                },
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
                logger.warning("Gemini native %s HTTP %s: %s", model, res.status_code, res.text[:240])
    except Exception as exc:
        logger.warning("Gemini native %s error: %s", model, exc)
    return None


async def _call_openai_compat(
    url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: List[Dict[str, str]],
) -> Optional[str]:
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            res = await client.post(
                url,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "messages": [{"role": "system", "content": system_prompt}, *messages],
                    "temperature": 0.2,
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

    if any(k in lower for k in ("weather", "outside", "forecast", "rain", "wind", "ambient", "flight viability", "can bees fly")):
        if weather_map:
            rows = "\n".join(
                f"| **{w.get('apiaryName', 'Apiary')}** | {_fmt_metric(w.get('outsideTemp'), '°C')} "
                f"({_fmt_metric(w.get('todayMin'), '°C')}–{_fmt_metric(w.get('todayMax'), '°C')}) | "
                f"{_fmt_metric(w.get('outsideHumidity'), '%')} | {_fmt_metric(w.get('outsideWind'), ' km/h')} | "
                f"{w.get('conditionText', 'N/A')} | **{str(w.get('flightViability', 'N/A')).upper()}** |"
                for w in weather_map.values()
                if isinstance(w, dict)
            )
            return (
                f"### 🌦️ Outside Weather & Foraging Viability — {user_name}\n\n"
                "| Apiary | Ambient Temp | Humidity | Wind | Sky | Flight Viability |\n"
                "|:---|:---|:---|:---|:---|:---|\n"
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
            f"{_fmt_metric(d.get('hiveWeightKg'), ' kg')} | {_fmt_metric(d.get('acousticHz'), ' Hz')} |"
            for d in synced_devices
        )
        return (
            f"### 📡 IoT Sensor Telemetry — {user_name}\n\n"
            "| Device Serial | Linked Hive | Status | Battery | Brood Temp | Humidity | Weight | Acoustic |\n"
            "|:---|:---|:---|:---|:---|:---|:---|:---|\n"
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

    # 1. Primary Engine: Google Gemini (native generateContent with multimodal support)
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
                )
                if text:
                    return validate_and_sanitize_output(text), f"gemini:{g_model}"

    # 2. Secondary Engine: Anthropic Claude
    if _is_usable_key(anthropic_key):
        text = await _call_anthropic(
            anthropic_key.strip(), system_prompt, messages, image_base64=image_base64, image_type=image_type
        )
        if text:
            return validate_and_sanitize_output(text), "anthropic"

    if _is_usable_key(openai_key):
        text = await _call_openai_compat(
            "https://api.openai.com/v1/chat/completions",
            openai_key.strip(),
            os.environ.get("OPENAI_MODEL") or "gpt-4o-mini",
            system_prompt,
            messages,
        )
        if text:
            return validate_and_sanitize_output(text), "openai"

    fallback = generate_scoped_fallback_response(messages[-1]["content"], compact_ctx)
    return validate_and_sanitize_output(fallback), "fallback"


async def _sse_word_stream(text: str) -> AsyncIterator[str]:
    words = re.split(r"(\s+)", text)
    for i in range(0, len(words), 6):
        piece = "".join(words[i : i + 6])
        if piece:
            payload = json.dumps({"choices": [{"delta": {"content": piece}}]})
            yield f"data: {payload}\n\n"
            await asyncio.sleep(0.008)
    yield "data: [DONE]\n\n"


async def handle_beegpt_request(request: Request) -> StreamingResponse:
    body: Dict[str, Any] = {}
    if request.method == "POST":
        try:
            parsed = await request.json()
            if isinstance(parsed, dict):
                body = parsed
        except Exception:
            body = {}
    else:
        body = dict(request.query_params)

    content, provider_raw = await generate_beegpt_completion(
        body=body,
        header_anthropic_key=request.headers.get("x-anthropic-key"),
        header_gemini_key=request.headers.get("x-gemini-key"),
    )
    provider, _, model_name = provider_raw.partition(":")
    headers = {**BEEGPT_CORS_HEADERS, "X-Ceba-Provider": provider}
    if model_name:
        headers["X-Ceba-Model"] = model_name
    return StreamingResponse(
        _sse_word_stream(content),
        media_type="text/event-stream",
        headers=headers,
    )


def handle_beegpt_options() -> Response:
    return Response(status_code=200, headers=BEEGPT_CORS_HEADERS)
