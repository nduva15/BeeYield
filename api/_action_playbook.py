"""
BeeYield AI Canonical Beekeeper Action Playbook Engine (English + Kiswahili).

Pure-stdlib, Vercel-serverless-safe module that translates every backend early-warning
signal (bioacoustics, pollination PAM, IoT edge sound, satellite forage, farm polygon
grids, colony watchdog alerts, training pipeline updates, and system readiness) into
plain-language, actionable, culturally grounded East African beekeeping playbooks.

Core guarantees:
  - Canonical snake_case schema shared across all backend endpoints.
  - Full English + Kiswahili parity on every farmer-facing field.
  - Zero banned internal/ML jargon in any farmer-facing text (`validate_no_banned_jargon`).
  - Strict apicultural safety guardrails (opposite guidance for reproductive swarming vs.
    stress absconding, and protection of face-of-comb supersedure/emergency queen cells).
  - Strict zero-fabrication honesty (`sensors_connected` is never fabricated; missing
    satellite or audio observations emit honest awaiting-data field guidance).
"""

from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

PLAYBOOK_CATEGORIES: Tuple[str, ...] = (
    "swarm",
    "absconding",
    "queen_health",
    "brood_thermal",
    "varroa_pests",
    "disease_air",
    "forage_drought",
    "pollination",
    "weather_spray",
    "healthy",
)

URGENCY_TIERS: Tuple[str, ...] = (
    "act_now_24h",
    "inspect_48h",
    "watch_week",
    "routine_clear",
)

_URGENCY_RANK: Dict[str, int] = {
    "act_now_24h": 4,
    "inspect_48h": 3,
    "watch_week": 2,
    "routine_clear": 1,
}

_URGENCY_LABELS: Dict[str, Tuple[str, str]] = {
    "act_now_24h": (
        "Act today (within 24 hours)",
        "Chukua hatua leo (ndani ya saa 24)",
    ),
    "inspect_48h": (
        "Inspect within 48 hours",
        "Kagua ndani ya saa 48",
    ),
    "watch_week": (
        "Watch this week",
        "Fuatilia wiki hii",
    ),
    "routine_clear": (
        "All clear — routine check",
        "Hali ni shwari — ukaguzi wa kawaida",
    ),
}

BANNED_FARMER_TOKENS: Tuple[str, ...] = (
    "kernel",
    "telemetry",
    "registry",
    "protocol",
    "synthesis",
    "dossier",
    "vector",
    "orbital",
    "neural",
    "nominal",
    "SWARM_REPRODUCTIVE",
    "ABSCOND_STRESS",
    "PRD-16",
    "LOHO",
    "STFT",
    "MFCC",
    "WCRAW",
    "NDMI",
    "VPD",
    "T_P10",
    "H_P90",
    "sensors_connected",
    "0 * * * *",
    "ONNX",
    "CDSE_CLIENT_ID",
)

# Ordered longest/most-specific first so compound tokens are replaced cleanly.
_JARGON_REPLACEMENTS: Tuple[Tuple[str, str, bool], ...] = (
    ("0 * * * *", "hourly schedule", False),
    ("SWARM_REPRODUCTIVE", "swarming preparation", True),
    ("ABSCOND_STRESS", "colony leaving stress", True),
    ("sensors_connected", "hive sensors", True),
    ("CDSE_CLIENT_ID", "satellite account", True),
    ("PRD-16", "field guide", False),
    ("T_P10", "night hive warmth", True),
    ("H_P90", "peak hive dampness", True),
    ("WCRAW", "daily hive weight trend", True),
    ("telemetry", "readings", True),
    ("synthesis", "summary", True),
    ("protocol", "steps", True),
    ("registry", "records", True),
    ("dossier", "report", True),
    ("orbital", "satellite", True),
    ("nominal", "normal", True),
    ("kernel", "engine", True),
    ("vector", "pattern", True),
    ("neural", "smart", True),
    ("LOHO", "cross-hive check", True),
    ("STFT", "sound scan", True),
    ("MFCC", "sound pattern", True),
    ("NDMI", "plant moisture", True),
    ("ONNX", "photo scanner", True),
    ("VPD", "air dryness", True),
)

_COMPILED_BANNED_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = tuple(
    (
        tok,
        re.compile(
            re.escape(tok)
            if any(ch in tok for ch in (" ", "*", "-"))
            else rf"(?<![A-Za-z0-9_]){re.escape(tok)}(?![A-Za-z0-9_])",
            re.IGNORECASE,
        ),
    )
    for tok in BANNED_FARMER_TOKENS
)

_COMPILED_REPLACE_PATTERNS: Tuple[Tuple[re.Pattern[str], str], ...] = tuple(
    (
        re.compile(
            rf"(?<![A-Za-z0-9_]){re.escape(tok)}(?![A-Za-z0-9_])"
            if word_bound
            else re.escape(tok),
            re.IGNORECASE,
        ),
        repl,
    )
    for tok, repl, word_bound in _JARGON_REPLACEMENTS
)

FARMER_FACING_SCALAR_FIELDS: Tuple[str, ...] = (
    "urgency_label_en",
    "urgency_label_sw",
    "headline_en",
    "headline_sw",
    "what_bees_are_signaling_en",
    "what_bees_are_signaling_sw",
    "why_it_matters_en",
    "why_it_matters_sw",
    "confidence_plain_en",
    "confidence_plain_sw",
)

FARMER_FACING_LIST_FIELDS: Tuple[str, ...] = (
    "steps_en",
    "steps_sw",
    "inspection_checklist_en",
    "inspection_checklist_sw",
    "do_not_do_en",
    "do_not_do_sw",
)

CANONICAL_PLAYBOOK_KEYS: Tuple[str, ...] = (
    "playbook_id",
    "signal_code",
    "category",
    "urgency_tier",
    "urgency_label_en",
    "urgency_label_sw",
    "headline_en",
    "headline_sw",
    "what_bees_are_signaling_en",
    "what_bees_are_signaling_sw",
    "why_it_matters_en",
    "why_it_matters_sw",
    "steps_en",
    "steps_sw",
    "inspection_checklist_en",
    "inspection_checklist_sw",
    "do_not_do_en",
    "do_not_do_sw",
    "confidence_plain_en",
    "confidence_plain_sw",
    "sensors_connected",
    "technical_details",
)


def _finite_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def sanitize_farmer_copy(text: Any) -> str:
    """Replace banned internal/ML jargon with plain farmer-friendly phrasing."""
    cleaned = str(text or "")
    for pat, repl in _COMPILED_REPLACE_PATTERNS:
        cleaned = pat.sub(repl, cleaned)
    cleaned = re.sub(r"[ \t]+", " ", cleaned).strip()
    return cleaned


def validate_no_banned_jargon(playbook_or_text: Any) -> List[str]:
    """
    Scan farmer-facing EN/SW copy for any banned internal/ML jargon tokens.

    Explicitly ignores `technical_details` when scanning a playbook dict so raw
    diagnostics remain safely isolated from beekeeper copy.
    Returns a list of violation descriptions (empty list == clean).
    """
    violations: List[str] = []

    def _scan_str(path: str, val: str) -> None:
        for tok, pat in _COMPILED_BANNED_PATTERNS:
            if pat.search(val):
                violations.append(f"{path}: contains banned token '{tok}'")

    if isinstance(playbook_or_text, str):
        _scan_str("text", playbook_or_text)
        return violations

    if isinstance(playbook_or_text, (list, tuple)):
        for idx, item in enumerate(playbook_or_text):
            if isinstance(item, str):
                _scan_str(f"[{idx}]", item)
        return violations

    if not isinstance(playbook_or_text, dict):
        return violations

    checked_keys = set()
    for field in FARMER_FACING_SCALAR_FIELDS:
        if field in playbook_or_text:
            checked_keys.add(field)
            if isinstance(playbook_or_text[field], str):
                _scan_str(field, playbook_or_text[field])

    for field in FARMER_FACING_LIST_FIELDS:
        if field in playbook_or_text:
            checked_keys.add(field)
            items = playbook_or_text[field]
            if isinstance(items, (list, tuple)):
                for idx, item in enumerate(items):
                    if isinstance(item, str):
                        _scan_str(f"{field}[{idx}]", item)

    # Also check any additional localized farmer_summary_* / *_en / *_sw keys (excluding technical_details)
    for k, v in playbook_or_text.items():
        if k == "technical_details" or k in checked_keys:
            continue
        ks = str(k)
        if ks.endswith("_en") or ks.endswith("_sw") or ks.startswith("farmer_summary"):
            if isinstance(v, str):
                _scan_str(ks, v)
            elif isinstance(v, (list, tuple)):
                for idx, item in enumerate(v):
                    if isinstance(item, str):
                        _scan_str(f"{ks}[{idx}]", item)

    return violations


def _confidence_plain(confidence: Optional[float], *, advisory_only: bool = True) -> Tuple[str, str]:
    conf = _finite_float(confidence)
    if conf is None or conf <= 0.0:
        return (
            "Screening guidance only — confirm directly inside the hive before taking major steps.",
            "Huu ni ushauri wa awali pekee — thibitisha moja kwa moja ndani ya mzinga kabla ya kuchukua hatua kubwa.",
        )
    pct = int(round(max(0.0, min(1.0, conf)) * 100))
    if pct >= 80:
        en = f"Strong match ({pct}% confidence). Still verify by looking inside the hive before acting."
        sw = f"Dalili ni za wazi ({pct}% uhakika). Bado thibitisha kwa kukagua ndani ya mzinga kabla ya kuchukua hatua."
    elif pct >= 60:
        en = f"Moderate match ({pct}% confidence). Check the hive in person to confirm what you see."
        sw = f"Dalili za wastani ({pct}% uhakika). Kagua mzinga ana kwa ana kuthibitisha hali."
    else:
        en = f"Early hint ({pct}% confidence). Treat as a reminder to inspect the hive carefully."
        sw = f"Ishara ya awali ({pct}% uhakika). Tumia kama ukumbusho wa kukagua mzinga kwa makini."
    if not advisory_only:
        return en, sw
    return en, sw


def _clean_hive_label(hive_name: Optional[str]) -> str:
    cleaned = sanitize_farmer_copy(hive_name or "")
    return cleaned[:60] if cleaned else "your hive"


def _make_playbook(
    *,
    playbook_id: str,
    signal_code: str,
    category: str,
    urgency_tier: str,
    headline_en: str,
    headline_sw: str,
    what_bees_are_signaling_en: str,
    what_bees_are_signaling_sw: str,
    why_it_matters_en: str,
    why_it_matters_sw: str,
    steps_en: Sequence[str],
    steps_sw: Sequence[str],
    inspection_checklist_en: Sequence[str],
    inspection_checklist_sw: Sequence[str],
    do_not_do_en: Sequence[str],
    do_not_do_sw: Sequence[str],
    confidence_plain_en: str,
    confidence_plain_sw: str,
    sensors_connected: bool,
    technical_details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if category not in PLAYBOOK_CATEGORIES:
        raise ValueError(f"Invalid playbook category: {category}")
    if urgency_tier not in URGENCY_TIERS:
        raise ValueError(f"Invalid playbook urgency_tier: {urgency_tier}")

    urg_en, urg_sw = _URGENCY_LABELS[urgency_tier]
    pb: Dict[str, Any] = {
        "playbook_id": str(playbook_id),
        "signal_code": str(signal_code),
        "category": category,
        "urgency_tier": urgency_tier,
        "urgency_label_en": sanitize_farmer_copy(urg_en),
        "urgency_label_sw": sanitize_farmer_copy(urg_sw),
        "headline_en": sanitize_farmer_copy(headline_en),
        "headline_sw": sanitize_farmer_copy(headline_sw),
        "what_bees_are_signaling_en": sanitize_farmer_copy(what_bees_are_signaling_en),
        "what_bees_are_signaling_sw": sanitize_farmer_copy(what_bees_are_signaling_sw),
        "why_it_matters_en": sanitize_farmer_copy(why_it_matters_en),
        "why_it_matters_sw": sanitize_farmer_copy(why_it_matters_sw),
        "steps_en": [sanitize_farmer_copy(s) for s in steps_en if sanitize_farmer_copy(s)],
        "steps_sw": [sanitize_farmer_copy(s) for s in steps_sw if sanitize_farmer_copy(s)],
        "inspection_checklist_en": [
            sanitize_farmer_copy(s) for s in inspection_checklist_en if sanitize_farmer_copy(s)
        ],
        "inspection_checklist_sw": [
            sanitize_farmer_copy(s) for s in inspection_checklist_sw if sanitize_farmer_copy(s)
        ],
        "do_not_do_en": [sanitize_farmer_copy(s) for s in do_not_do_en if sanitize_farmer_copy(s)],
        "do_not_do_sw": [sanitize_farmer_copy(s) for s in do_not_do_sw if sanitize_farmer_copy(s)],
        "confidence_plain_en": sanitize_farmer_copy(confidence_plain_en),
        "confidence_plain_sw": sanitize_farmer_copy(confidence_plain_sw),
        "sensors_connected": bool(sensors_connected),
        "technical_details": dict(technical_details or {}),
    }
    return pb


# ---------------------------------------------------------------------------
# 1. Acoustic Playbooks (WhatsApp / WAV Sound Screening)
# ---------------------------------------------------------------------------


def build_acoustic_playbook(
    colony_state: Optional[str],
    *,
    confidence: float = 0.0,
    dominant_freq_hz: Optional[float] = None,
    duration_s: Optional[float] = None,
    success: bool = True,
    error: Optional[str] = None,
    dsp_metrics: Optional[Dict[str, Any]] = None,
    sensors_connected: bool = False,
    hive_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for `analyze_audio_bytes` hive audio checks."""
    tech = {
        "colony_state": colony_state,
        "confidence": confidence,
        "dominant_freq_hz": dominant_freq_hz,
        "duration_s": duration_s,
        "success": bool(success),
        "error": error,
        "dsp_metrics": dsp_metrics,
    }
    hive_en = _clean_hive_label(hive_name)
    hive_sw = sanitize_farmer_copy(hive_name) if hive_name else "mzinga wako"

    if not success or not colony_state or str(colony_state).strip().lower() == "non_bee":
        is_non_bee = success and str(colony_state or "").strip().lower() == "non_bee"
        return _make_playbook(
            playbook_id="pb_acoustic_re_record",
            signal_code="non_bee_audio" if is_non_bee else "audio_unavailable",
            category="healthy",
            urgency_tier="watch_week",
            headline_en=(
                "No clear bee colony sound heard — please re-record"
                if is_non_bee
                else "Hive recording could not be read — no guess made"
            ),
            headline_sw=(
                "Sauti ya nyuki haikusikika wazi — tafadhali rekodi tena"
                if is_non_bee
                else "Rekodi ya mzinga haikuweza kusomwa — hakuna kubahatisha"
            ),
            what_bees_are_signaling_en=(
                "Wind, speech, or background noise masked the bees, so BeeYield did not guess colony health."
                if is_non_bee
                else "The sound clip could not be analyzed right now, so no colony reading was invented."
            ),
            what_bees_are_signaling_sw=(
                "Upepo, mazungumzo, au kelele za mazingira vilifunika sauti ya nyuki, hivyo BeeYield haikubahatisha hali ya koloni."
                if is_non_bee
                else "Rekodi ya sauti haikuweza kuchambuliwa kwa sasa, hivyo hakuna matokeo ya kubuni yaliyotolewa."
            ),
            why_it_matters_en=(
                "Clear entrance audio helps catch swarming or queen loss early without opening the hive unnecessarily."
            ),
            why_it_matters_sw=(
                "Sauti safi ya mlango wa mzinga husaidia kugundua mapema dalili za kugawanyika au kukosa malkia bila kufungua mzinga bila sababu."
            ),
            steps_en=[
                "Hold your phone microphone 10–15 cm from the hive entrance, shielded from wind with your hand.",
                "Record an 8–15 second clip during calm early morning hours (06:30–09:00).",
                "Send an uncompressed WAV clip if mobile voice notes fail to process.",
            ],
            steps_sw=[
                "Shika maikrofoni ya simu sm 10–15 kutoka mlango wa mzinga ukiikinga dhidi ya upepo.",
                "Rekodi sauti ya sekunde 8–15 mapema asubuhi (06:30–09:00) hali ikiwa tulivu.",
                "Tuma rekodi ya WAV iwapo sauti za kawaida za simu hazichambuliwi.",
            ],
            inspection_checklist_en=[
                "Check entrance traffic visually for bees bringing in pollen.",
                "Confirm the hive stand is shaded and free of ants.",
            ],
            inspection_checklist_sw=[
                "Angalia mlangoni kwa macho kuona kama nyuki wanaingiza chavua.",
                "Hakikisha stendi ya mzinga ina kivuli na haina siafu.",
            ],
            do_not_do_en=[
                "Do NOT tap the hive box or talk while recording — tapping creates false alarm noise.",
                "Do NOT treat or split a hive based on an unclear recording.",
            ],
            do_not_do_sw=[
                "USIGONGE mzinga wala kuongea wakati wa kurekodi — kugonga kunaleta kelele za uwongo.",
                "USITIBU wala kugawa mzinga kutokana na rekodi isiyosikika wazi.",
            ],
            confidence_plain_en=(
                "No bee sound verified yet. No live hive hardware sensors are connected."
                if not sensors_connected
                else "No bee sound verified yet — retry in calm air."
            ),
            confidence_plain_sw=(
                "Hakuna sauti ya nyuki iliyothibitishwa bado. Hakuna sensa za moja kwa moja zilizounganishwa kwenye mzinga."
                if not sensors_connected
                else "Hakuna sauti ya nyuki iliyothibitishwa bado — jaribu tena hewa ikiwa tulivu."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    state = str(colony_state).strip().lower()
    conf_en, conf_sw = _confidence_plain(confidence)

    if state == "swarming":
        return _make_playbook(
            playbook_id="pb_acoustic_swarming",
            signal_code="acoustic_swarming",
            category="swarm",
            urgency_tier="act_now_24h",
            headline_en=f"Colony in {hive_en} sounds ready to swarm — add space or split today",
            headline_sw=f"Koloni katika {hive_sw} ina sauti ya kugawanyika (swarming) — ongeza nafasi au gawa leo",
            what_bees_are_signaling_en=(
                "The hive hum has jumped into a high-pitched excited buzz or queen piping, which happens when a strong, crowded colony is getting ready to swarm."
            ),
            what_bees_are_signaling_sw=(
                "Mvumo wa mzinga umepanda kuwa sauti ya juu ya msisimko au mlio wa malkia, hali inayotokea koloni yenye nguvu ikisongamana na kujiandaa kugawanyika."
            ),
            why_it_matters_en=(
                "Once capped swarm cells form, half your workforce and the laying queen can fly off within 24–72 hours, sharply cutting your honey harvest."
            ),
            why_it_matters_sw=(
                "Seli za kugawanyika zikifungwa, nusu ya nyuki na malkia wanaweza kuruka ndani ya saa 24–72 na kupunguza sana mavuno ya asali."
            ),
            steps_en=[
                "Inspect the bottom and outer edges (margins) of brood frames early tomorrow morning (06:30–09:00) for peanut-shaped swarm queen cells.",
                "If brood frames are packed with bees and honey, add an empty super box immediately to relieve crowding.",
                "If charged swarm cells hang along the frame margins, make a controlled artificial split into a new hive box.",
                "Ensure midday shade and open ventilation so the brood nest does not overheat.",
            ],
            steps_sw=[
                "Kagua kingo za chini na pembeni mwa fremu za kizazi mapema asubuhi (06:30–09:00) kutafuta seli za malkia zenye umbo la karanga (swarm cells).",
                "Iwapo fremu za kizazi zimejaa nyuki na asali, ongeza sanduku la juu (super) mara moja kupunguza msongamano.",
                "Ukiona seli za kugawanyika pembezoni mwa fremu, gawa koloni kwa mpangilio na uhamishe nusu kwenda mzinga mpya.",
                "Hakikisha kuna kivuli cha mchana na hewa ya kutosha ili kizazi kisipate joto kali.",
            ],
            inspection_checklist_en=[
                "Check bottom bars and side margins of brood frames for downward-hanging swarm cells.",
                "Check whether the queen still has empty comb cells to lay eggs.",
                "Count how many frames are covered with bees and capped brood.",
            ],
            inspection_checklist_sw=[
                "Kagua kingo za chini na kando za fremu za kizazi kuona seli za kugawanyika zinazoning'inia chini.",
                "Angalia kama malkia bado ana seli tupu za kutaga mayai.",
                "Hesabu ni fremu ngapi zimefunikwa na nyuki na kizazi kilichofungwa.",
            ],
            do_not_do_en=[
                "Do NOT destroy smooth supersedure or emergency queen cells located on the flat middle face of the comb — the colony may be replacing a failing queen.",
                "Do NOT ignore crowded brood frames once capped swarm cells appear.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli laini za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega — koloni huenda inajizalishia malkia mpya.",
                "USIPUUZE msongamano wa fremu za kizazi mara seli za kugawanyika zikifungwa.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if state == "queenless":
        return _make_playbook(
            playbook_id="pb_acoustic_queenless",
            signal_code="acoustic_queenless",
            category="queen_health",
            urgency_tier="inspect_48h",
            headline_en=f"Possible missing queen in {hive_en} — check brood frames for fresh eggs",
            headline_sw=f"Huenda malkia hayupo katika {hive_sw} — kagua fremu za kizazi kuona mayai mapya",
            what_bees_are_signaling_en=(
                "The colony is making a low, restless roaring sound that bees commonly produce when they have lost their queen or her scent has faded."
            ),
            what_bees_are_signaling_sw=(
                "Koloni inatoa mvumo mzito usiotulia ambao nyuki hutoa wanapokosa malkia au harufu ya malkia inapofifia."
            ),
            why_it_matters_en=(
                "Without a laying queen, brood stops growing and laying workers can take over within 2–3 weeks, making the hive much harder to save."
            ),
            why_it_matters_sw=(
                "Bila malkia anayetaga, kizazi husimama na nyuki wafanyakazi wanaweza kuanza kutaga mayai yasiyo na mbolea ndani ya wiki 2–3, na kuifanya koloni kuwa ngumu kuokoa."
            ),
            steps_en=[
                "Inspect the central brood frames early morning (06:30–09:00) with good light to look for tiny single upright eggs.",
                "Look across the middle face of the brood comb for smooth emergency or supersedure queen cells.",
                "If there are no eggs and no viable queen cells, give the hive one frame of fresh eggs and young larvae from a strong healthy colony.",
                "Re-check in 7 days to confirm the bees are raising a new queen or laying normally.",
            ],
            steps_sw=[
                "Kagua fremu za katikati mapema asubuhi (06:30–09:00) kwenye mwanga mzuri kutafuta mayai madogo yaliyosimama moja moja.",
                "Tazama katikati ya uso wa sega la kizazi kuona kama kuna seli za dharura za kulea malkia mpya.",
                "Iwapo hakuna mayai wala seli nzuri za malkia, weka fremu moja yenye mayai mapya na mabuu machanga kutoka mzinga wenye nguvu.",
                "Kagua tena baada ya siku 7 kuthibitisha kama nyuki wanalea malkia mpya au utagaji umerudi.",
            ],
            inspection_checklist_en=[
                "Look for single upright white eggs standing at the bottom of clean brood cells.",
                "Check for emergency queen cells on the flat middle face of the comb.",
                "Check whether cells have multiple scattered eggs (a sign of laying workers).",
            ],
            inspection_checklist_sw=[
                "Tafuta mayai meupe yaliyosimama moja moja chini ya seli safi za kizazi.",
                "Angalia kama kuna seli za dharura za malkia katikati ya uso wa sega.",
                "Angalia kama kuna mayai mengi kwenye seli moja (dalili ya wafanyakazi kutaga).",
            ],
            do_not_do_en=[
                "Do NOT destroy emergency or supersedure queen cells on the flat middle face of the comb — those cells are saving the colony.",
                "Do NOT split a suspected queenless hive.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega — seli hizo ndizo zinazookoa koloni.",
                "USIGAWE mzinga unaoshukiwa kukosa malkia.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if state == "robbing":
        return _make_playbook(
            playbook_id="pb_acoustic_robbing",
            signal_code="acoustic_robbing",
            category="absconding",
            urgency_tier="act_now_24h",
            headline_en=f"Robbing or heavy defensive agitation at {hive_en} — narrow the entrance now",
            headline_sw=f"Uporaji wa asali au hasira kali kwenye {hive_sw} — punguza mlango sasa hivi",
            what_bees_are_signaling_en=(
                "Sharp, high-pitched hissing and buzzing indicates the colony is fighting off robber bees or an intruder at the entrance."
            ),
            what_bees_are_signaling_sw=(
                "Sauti kali za juu na kuzomea zinaonyesha koloni inapambana na nyuki waporaji au mvamizi mlangoni."
            ),
            why_it_matters_en=(
                "Robbing can empty a hive's honey stores, kill the queen, and force a weak colony to abscond within hours."
            ),
            why_it_matters_sw=(
                "Uporaji unaweza kumaliza akiba ya asali, kuua malkia, na kulazimisha koloni dhaifu kuhama ndani ya saa chache."
            ),
            steps_en=[
                "Reduce the hive entrance immediately to a 1–2 bee width gap (6–8 mm) so guard bees can defend it.",
                "Remove any exposed honey comb, wax scraps, or spilled syrup from around the apiary.",
                "Seal side cracks or warped lids where robber bees can sneak in.",
                "Wait until evening calm before briefly checking remaining food stores.",
            ],
            steps_sw=[
                "Punguza mlango wa mzinga mara moja hadi upana wa nyuki 1–2 (mm 6–8) ili walinzi waweze kuutetea.",
                "Ondoa masega yoyote ya asali, nta, au maji ya sukari yaliyo wazi karibu na apiari.",
                "Ziba nyufa za pembeni au mifuniko iliyopinda ambapo waporaji wanaweza kuingilia.",
                "Subiri utulivu wa jioni kabla ya kukagua kwa ufupi akiba ya chakula iliyobaki.",
            ],
            inspection_checklist_en=[
                "Watch the entrance board for bees grappling, dead bees, or jagged wax crumbs.",
                "Check hive seams and roof edges for secondary entry cracks.",
                "Verify stand legs are free of safari or sugar ants.",
            ],
            inspection_checklist_sw=[
                "Angalia ubao wa mlangoni kuona nyuki wakipigana, nyuki waliokufa, au makombo ya nta.",
                "Kagua viungio vya mzinga na paa kuona nyufa zinazoingiza waporaji.",
                "Hakikisha miguu ya stendi haina siafu wala sisimizi.",
            ],
            do_not_do_en=[
                "Do NOT open the hive wide or leave honey frames exposed during a robbing frenzy.",
                "Do NOT split the colony or feed open sugar syrup outside the hive.",
            ],
            do_not_do_sw=[
                "USIFUNGUE mzinga wazi wala kuacha fremu za asali nje wakati uporaji unaendelea.",
                "USIGAWE koloni wala kuweka maji ya sukari wazi nje ya mzinga.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if state == "fanning":
        return _make_playbook(
            playbook_id="pb_acoustic_fanning",
            signal_code="acoustic_fanning",
            category="brood_thermal",
            urgency_tier="watch_week",
            headline_en=f"Bees in {hive_en} are fanning hard — check shade, airflow, and water",
            headline_sw=f"Nyuki katika {hive_sw} wanapepea sana — kagua kivuli, hewa, na maji",
            what_bees_are_signaling_en=(
                "A steady airflow hum shows worker bees fanning their wings to cool the brood nest during hot weather or to dry fresh watery nectar into honey."
            ),
            what_bees_are_signaling_sw=(
                "Mvumo tulivu wa upepo unaonyesha nyuki wakipepea mabawa ili kupooza kizazi wakati wa joto au kukausha nekta mbichi kuwa asali."
            ),
            why_it_matters_en=(
                "Bees can only keep brood safe when they have nearby water and afternoon shade; extreme heat pushes East African colonies to abscond."
            ),
            why_it_matters_sw=(
                "Nyuki huweza kulinda kizazi vizuri tu wakiwa na maji karibu na kivuli cha mchana; joto kali huwafanya nyuki wa Afrika Mashariki wahame."
            ),
            steps_en=[
                "Confirm the hive has afternoon shade (natural tree cover or a raised grass/iron shade roof).",
                "Keep a clean shallow water station with floating sticks or pebbles within 30 meters.",
                "Verify top ventilation is clear without leaving cracks that admit ants or robber bees.",
                "If nectar is flowing heavily, check honey frames and wait until comb is mostly capped before harvesting.",
            ],
            steps_sw=[
                "Hakikisha mzinga una kivuli cha mchana (miti au paa la nyasi/bati lililoinuliwa).",
                "Weka maji safi kwenye chombo kifupi chenye vijiti au mawe ya kuelea ndani ya mita 30.",
                "Hakikisha hewa ya juu inapita vizuri bila kuacha nyufa zinazoingiza siafu au waporaji.",
                "Iwapo kuna msimu wa maua, subiri masega yafungwe vizuri kabla ya kuvuna asali.",
            ],
            inspection_checklist_en=[
                "Check if bees are bearding heavily outside the entrance in the afternoon.",
                "Verify water troughs are filled and shaded.",
                "Check whether honey supers are filling up and need extra space.",
            ],
            inspection_checklist_sw=[
                "Angalia kama nyuki wamekusanyika kwa wingi nje ya mlango wakati wa mchana.",
                "Hakikisha vyombo vya maji vimejaa na viko kivulini.",
                "Angalia kama masanduku ya asali yamejaa na yanahitaji nafasi zaidi.",
            ],
            do_not_do_en=[
                "Do NOT harvest uncapped watery nectar (it will ferment in storage).",
                "Do NOT leave metal hive lids baking in direct midday sun without insulation or shade.",
            ],
            do_not_do_sw=[
                "USIVUNE asali mbichi ambayo haijafungwa (itachacha ikihifadhiwa).",
                "USIACHE paa la bati la mzinga likichomwa na jua la mchana bila kivuli.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if state == "stressed":
        return _make_playbook(
            playbook_id="pb_acoustic_stressed",
            signal_code="acoustic_stressed",
            category="absconding",
            urgency_tier="inspect_48h",
            headline_en=f"Colony stress heard in {hive_en} — check ants, heat, water, and food stores",
            headline_sw=f"Msongo wa koloni umesikika katika {hive_sw} — kagua siafu, joto, maji, na chakula",
            what_bees_are_signaling_en=(
                "The bees sound agitated rather than calm, a common early warning of pest disturbance, overheating, thirst, or empty food stores."
            ),
            what_bees_are_signaling_sw=(
                "Nyuki wanasikika wakiwa na fujo badala ya utulivu, dalili ya mapema ya uvamizi wa wadudu, joto kali, ukosefu wa maji, au uhaba wa chakula."
            ),
            why_it_matters_en=(
                "Unresolved stress is the number-one reason East African colonies abscond and leave an empty box behind."
            ),
            why_it_matters_sw=(
                "Msongo usiotatuliwa ndiyo sababu kuu inayofanya koloni za Afrika Mashariki zihame na kuacha mzinga mtupu."
            ),
            steps_en=[
                "Inspect hive stand legs immediately for safari ants, sugar ants, or termites and refresh oil/grease traps.",
                "Add afternoon shade and place clean shaded water with landing floats within 30 meters.",
                "Check honey and pollen stores gently early morning; if empty during dry weather, feed 1:1 sugar syrup inside the hive at dusk.",
                "Re-record a calm 10-second entrance clip after fixing stressors to confirm the bees settle down.",
            ],
            steps_sw=[
                "Kagua miguu ya stendi ya mzinga mara moja kuona siafu au mchwa na weka upya mafuta/grisi ya kuzuia.",
                "Ongeza kivuli cha mchana na weka maji safi yenye vijiti vya kutua ndani ya mita 30.",
                "Kagua akiba ya asali na chavua kwa upole mapema asubuhi; kama haina chakula wakati wa ukame, lisha maji ya sukari (1:1) ndani ya mzinga jioni.",
                "Rekodi tena sauti tulivu ya sekunde 10 mlangoni baada ya kutatua tatizo kuthibitisha utulivu.",
            ],
            inspection_checklist_en=[
                "Check under the lid and bottom board for small hive beetles or wax moth webbing.",
                "Check hive legs and nearby grass/branches touching the box for ant bridges.",
                "Check food frames for stored honey and pollen.",
            ],
            inspection_checklist_sw=[
                "Kagua chini ya mfuniko na sakafu ya mzinga kuona mende wadogo au utando wa nondo wa nta.",
                "Kagua miguu ya stendi na nyasi au matawi yanayogusa mzinga ambayo siafu hupitia.",
                "Kagua fremu za chakula kuona akiba ya asali na chavua.",
            ],
            do_not_do_en=[
                "Do NOT split the colony — splitting a stressed hive weakens the bees and pushes them to abscond completely.",
                "Do NOT harvest honey from a stressed or food-short colony.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni — kugawa mzinga ulio na msongo hudhoofisha nyuki na kuwafanya wahame kabisa.",
                "USIVUNE asali kutoka koloni yenye msongo au upungufu wa chakula.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Default: healthy
    return _make_playbook(
        playbook_id="pb_acoustic_healthy",
        signal_code="acoustic_healthy",
        category="healthy",
        urgency_tier="routine_clear",
        headline_en=f"Calm, healthy brood hum in {hive_en}",
        headline_sw=f"Mvumo tulivu wenye afya njema katika {hive_sw}",
        what_bees_are_signaling_en=(
            "The colony has a steady, balanced hum that matches calm brood rearing and normal foraging."
        ),
        what_bees_are_signaling_sw=(
            "Koloni ina mvumo tulivu na thabiti unaoonyesha uleaji mzuri wa kizazi na utafutaji wa kawaida wa chakula."
        ),
        why_it_matters_en=(
            "A steady hum means you do not need to disturb the brood nest today, letting bees focus on rearing brood and storing honey."
        ),
        why_it_matters_sw=(
            "Mvumo tulivu unamaanisha huhitaji kusumbua kizazi leo, hivyo nyuki wanaweza kuendelea kulea kizazi na kuhifadhi asali."
        ),
        steps_en=[
            "Continue routine hive inspections every 7–14 days.",
            "Keep clean shaded water floats within 30 meters and check ant traps weekly.",
        ],
        steps_sw=[
            "Endelea na ukaguzi wa kawaida wa mzinga kila siku 7–14.",
            "Hakikisha maji safi yenye kivuli yapo ndani ya mita 30 na kagua vizuizi vya siafu kila wiki.",
        ],
        inspection_checklist_en=[
            "Observe steady pollen-carrying bees entering at the entrance.",
            "Confirm stand legs and ant barriers are intact.",
        ],
        inspection_checklist_sw=[
            "Angalia nyuki wakiingiza chavua kwa utulivu mlangoni.",
            "Hakikisha miguu ya stendi na vizuizi vya siafu viko salama.",
        ],
        do_not_do_en=[
            "Do NOT open the brood nest unnecessarily on windy, rainy, or cold days.",
        ],
        do_not_do_sw=[
            "USIFUNGUE kizazi bila ulazima siku za upepo mkali, mvua, au baridi.",
        ],
        confidence_plain_en=conf_en,
        confidence_plain_sw=conf_sw,
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 2. Pollination Field Sound Playbook (Track B PAM)
# ---------------------------------------------------------------------------


def build_pollination_pam_playbook(pam_result: Dict[str, Any]) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for `/api/v1/acoustic/pollination-pam`."""
    res = dict(pam_result or {})
    tier = str(res.get("activity_tier") or "insufficient_signal").strip().lower()
    pai = _finite_float(res.get("pollination_activity_index")) or 0.0
    sonication = _finite_float(res.get("floral_sonication_ratio")) or 0.0
    valid_win = int(res.get("valid_windows") or 0)
    rejected_win = int(res.get("rejected_noise_windows") or 0)
    sensors_connected = bool(res.get("sensors_connected", False))

    tech = {
        "activity_tier": tier,
        "pollination_activity_index": pai,
        "floral_sonication_ratio": sonication,
        "valid_windows": valid_win,
        "rejected_noise_windows": rejected_win,
        "duration_sec": res.get("duration_sec"),
        "domain_validation_status": res.get("domain_validation_status"),
    }

    if tier == "insufficient_signal":
        return _make_playbook(
            playbook_id="pb_pollination_insufficient_signal",
            signal_code="pollination_insufficient_signal",
            category="pollination",
            urgency_tier="watch_week",
            headline_en="Field recording too noisy to score crop pollination — re-record in calm air",
            headline_sw="Rekodi ya shamba ilikuwa na kelele nyingi kupima uchavushaji — rekodi tena hewa ikiwa tulivu",
            what_bees_are_signaling_en=(
                "Wind, rain drops, or loud insects covered up bee flight sounds across the recording, so no pollination score was fabricated."
            ),
            what_bees_are_signaling_sw=(
                "Upepo, matone ya mvua, au wadudu wenye kelele walifunika sauti za nyuki katika rekodi, hivyo hakuna alama ya kubuni iliyotolewa."
            ),
            why_it_matters_en=(
                "Clean bloom-side sound checks help confirm whether enough bees are visiting your flowering crop before fruit set."
            ),
            why_it_matters_sw=(
                "Rekodi safi karibu na maua husaidia kuthibitisha iwapo nyuki wa kutosha wanatembelea mazao yanayochanua kabla ya matunda kufunga."
            ),
            steps_en=[
                "Stand beside open flowering plants during warm, calm morning hours (08:30–11:30).",
                "Shield the microphone from wind and record 30–60 seconds as bees work the blossoms.",
                "Count visible bees visiting 10 open flower clusters over 2 minutes as a quick manual check.",
            ],
            steps_sw=[
                "Simama karibu na maua yaliyochanua asubuhi yenye joto na utulivu (08:30–11:30).",
                "Kinga maikrofoni dhidi ya upepo na rekodi sekunde 30–60 nyuki wakitembelea maua.",
                "Hesabu nyuki wanaoonekana kwenye maua 10 kwa dakika 2 kama ukaguzi wa haraka wa macho.",
            ],
            inspection_checklist_en=[
                "Check wind speed and cloud cover before re-recording.",
                "Verify flowers are open and producing pollen or nectar.",
            ],
            inspection_checklist_sw=[
                "Angalia kasi ya upepo na mawingu kabla ya kurekodi tena.",
                "Hakikisha maua yamechanua na yana chavua au nekta.",
            ],
            do_not_do_en=[
                "Do NOT assume bees are absent based on a wind-blown or rainy recording.",
                "Do NOT spray flowering crops during active daytime bee flight.",
            ],
            do_not_do_sw=[
                "USIDHANI nyuki hawapo kutokana na rekodi iliyoharibiwa na upepo au mvua.",
                "USIPULIZIE dawa kwenye mazao yanayochanua wakati nyuki wanaruka mchana.",
            ],
            confidence_plain_en=(
                "Insufficient clean sound windows to score pollination yet. Confirm by watching flowers directly."
            ),
            confidence_plain_sw=(
                "Hakukuwa na sehemu safi za kutosha za sauti kupima uchavushaji bado. Thibitisha kwa kutazama maua moja kwa moja."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if tier == "high":
        return _make_playbook(
            playbook_id="pb_pollination_high",
            signal_code="pollination_high",
            category="pollination",
            urgency_tier="routine_clear",
            headline_en="Strong bee pollination activity across your flowering crop",
            headline_sw="Shughuli kubwa ya uchavushaji wa nyuki kwenye mazao yako yanayochanua",
            what_bees_are_signaling_en=(
                "Frequent pollinator wingbeats and flower-visiting buzzes show bees are actively working the blooms right now."
            ),
            what_bees_are_signaling_sw=(
                "Sauti za mara kwa mara za mabawa ya nyuki na kutembelea maua zinaonyesha nyuki wanachavusha mazao kwa nguvu sasa hivi."
            ),
            why_it_matters_en=(
                "High visitation during peak bloom boosts fruit set, seed weight, and harvest uniformity."
            ),
            why_it_matters_sw=(
                "Kiwango kikubwa cha nyuki kutembelea maua huongeza ufungaji wa matunda, uzito wa mbegu, na ubora wa mavuno."
            ),
            steps_en=[
                "Keep clean water stations nearby so foragers stay focused on your crop block.",
                "Coordinate with farm workers to keep all daytime pesticide sprays off flowering blocks.",
                "Check strong hives in 7 days to add honey supers if nectar flow is heavy.",
            ],
            steps_sw=[
                "Weka vituo vya maji safi karibu ili nyuki wabaki wakifanya kazi kwenye shamba lako.",
                "Wasiliana na wafanyakazi wa shamba kuhakikisha hakuna dawa zinazopuliziwa mchana kwenye maua.",
                "Kagua mizinga yenye nguvu baada ya siku 7 ili kuongeza masanduku ya asali iwapo nekta ni nyingi.",
            ],
            inspection_checklist_en=[
                "Confirm bees are visiting both inner rows and field edges evenly.",
                "Verify water stations remain filled and shaded.",
            ],
            inspection_checklist_sw=[
                "Thibitisha nyuki wanatembelea safu za ndani na kingo za shamba kwa usawa.",
                "Hakikisha vyombo vya maji vimejaa na viko kivulini.",
            ],
            do_not_do_en=[
                "Do NOT apply insecticides or fungicides onto open flowers while bees are flying.",
                "Do NOT move hives away before bloom finishes.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa za wadudu au kuvu kwenye maua yaliyo wazi nyuki wanaporuka.",
                "USIHAMISHE mizinga kabla ya msimu wa maua kukamilika.",
            ],
            confidence_plain_en=(
                "Early sound screening shows active bee traffic; pair with a quick visual flower walk."
            ),
            confidence_plain_sw=(
                "Uchunguzi wa awali wa sauti unaonyesha nyuki wengi shambani; unganisha na ukaguzi mfupi wa macho kwenye maua."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if tier == "moderate":
        return _make_playbook(
            playbook_id="pb_pollination_moderate",
            signal_code="pollination_moderate",
            category="pollination",
            urgency_tier="watch_week",
            headline_en="Steady pollination activity — keep blooms safe and flight paths clear",
            headline_sw="Uchavushaji wa wastani — linda maua na weka njia za kuruka wazi",
            what_bees_are_signaling_en=(
                "Bees are visiting the crop at a moderate pace, with room to lift visitation during peak morning bloom."
            ),
            what_bees_are_signaling_sw=(
                "Nyuki wanatembelea mazao kwa kasi ya wastani, na bado kuna nafasi ya kuongeza uchavushaji wakati wa kilele cha maua asubuhi."
            ),
            why_it_matters_en=(
                "Small improvements in hive placement, morning sunlight, and water access can noticeably improve fruit set."
            ),
            why_it_matters_sw=(
                "Maboresho madogo ya uwekaji wa mizinga, mwanga wa jua la asubuhi, na maji yanaweza kuongeza sana matunda."
            ),
            steps_en=[
                "Face hive entrances toward the morning sun so bees start foraging earlier.",
                "Clear tall weeds or branches blocking hive entrances and provide water near the block.",
                "Repeat a 60-second bloom sound check on a warm calm morning in 2–3 days.",
            ],
            steps_sw=[
                "Elekeza milango ya mizinga upande wa jua la asubuhi ili nyuki waanze kazi mapema.",
                "Safisha magugu marefu au matawi yanayoziba milango ya mizinga na weka maji karibu na shamba.",
                "Rudia rekodi ya sekunde 60 karibu na maua asubuhi yenye joto na utulivu baada ya siku 2–3.",
            ],
            inspection_checklist_en=[
                "Check if competing wild weeds nearby are drawing bees away from the target crop.",
                "Check hive strength to verify colonies have active brood needing pollen.",
            ],
            inspection_checklist_sw=[
                "Angalia kama magugu ya porini yanayochanua karibu yanawavuta nyuki mbali na mazao yako.",
                "Kagua nguvu ya mizinga kuthibitisha koloni zina kizazi kinachohitaji chavua.",
            ],
            do_not_do_en=[
                "Do NOT spray open blooms during daytime hours.",
                "Do NOT place hives in windy corridors with no windbreak.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa kwenye maua yaliyo wazi wakati wa mchana.",
                "USIWEKE mizinga mahali penye upepo mkali bila kizuizi cha upepo.",
            ],
            confidence_plain_en=(
                "Early sound screening shows moderate bee visits; confirm by checking 10 flowering plants by eye."
            ),
            confidence_plain_sw=(
                "Uchunguzi wa awali wa sauti unaonyesha nyuki wa wastani; thibitisha kwa kukagua mimea 10 yenye maua kwa macho."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # tier == "low"
    return _make_playbook(
        playbook_id="pb_pollination_low",
        signal_code="pollination_low",
        category="pollination",
        urgency_tier="inspect_48h",
        headline_en="Low bee visits detected on blooms — inspect hives and field placement",
        headline_sw="Nyuki wachache wameonekana kwenye maua — kagua mizinga na uwekaji shambani",
        what_bees_are_signaling_en=(
            "Very few pollinator buzzes were picked up near the flowers during this recording."
        ),
        what_bees_are_signaling_sw=(
            "Sauti chache sana za nyuki zimesikika karibu na maua katika rekodi hii."
        ),
        why_it_matters_en=(
            "Too few flower visits during a short bloom window can leave crops under-pollinated and reduce yield."
        ),
        why_it_matters_sw=(
            "Uchache wa nyuki wakati wa kuchanua unaweza kusababisha mazao yasichavushwe vizuri na kupunguza mavuno."
        ),
        steps_en=[
            "Check weather first: strong wind, rain, or cool temperatures temporarily keep bees inside the hive.",
            "Inspect nearby hives within 48 hours to confirm colonies are strong, queenright, and not stressed by pests.",
            "Consider placing strong hives closer to the flowering block (with afternoon shade and clean water) if bloom is active.",
            "Ask neighboring growers whether any sprays were recently applied near the crop.",
        ],
        steps_sw=[
            "Angalia hali ya hewa kwanza: upepo mkali, mvua, au baridi huwafanya nyuki wabaki ndani ya mzinga kwa muda.",
            "Kagua mizinga iliyo karibu ndani ya saa 48 kuthibitisha koloni zina nguvu, zina malkia, na hazina msongo wa wadudu.",
            "Fikiria kusogeza mizinga yenye nguvu karibu na shamba linalochanua (ikiwa na kivuli cha mchana na maji safi).",
            "Uliza wakulima jirani iwapo dawa za wadudu zilipuliziwa hivi karibuni karibu na shamba.",
        ],
        inspection_checklist_en=[
            "Check hive entrances at 09:00–11:00 to confirm bees are flying out steadily.",
            "Look for dead or twitching bees near entrances (possible spray exposure).",
            "Check whether crop flowers are fully open and attractive to bees.",
        ],
        inspection_checklist_sw=[
            "Angalia milango ya mizinga saa 3:00–5:00 asubuhi kuona kama nyuki wanatoka kwa wingi.",
            "Tazama kama kuna nyuki waliokufa au wanaotetemeka mlangoni (dalili ya sumu ya dawa).",
            "Angalia kama maua ya mazao yamechanua kikamilifu na yanawavutia nyuki.",
        ],
        do_not_do_en=[
            "Do NOT spray insecticides onto blooming crops or upwind of hives.",
            "Do NOT relocate hives during hot midday hours — move them only at dusk or dawn.",
        ],
        do_not_do_sw=[
            "USIPULIZIE dawa za wadudu kwenye mazao yanayochanua au upande upepo unapoelekea mizinga.",
            "USIHAMISHE mizinga wakati wa joto la mchana — hamisha tu jioni au alfajiri.",
        ],
        confidence_plain_en=(
            "Early sound screening detected few bee visits; verify visually on a warm calm morning."
        ),
        confidence_plain_sw=(
            "Uchunguzi wa awali wa sauti umeona nyuki wachache; thibitisha kwa macho asubuhi yenye joto na utulivu."
        ),
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 3. IoT Hive Acoustic Device Playbook
# ---------------------------------------------------------------------------


def build_iot_acoustic_playbook(
    *,
    piping_prob: float = 0.0,
    swarm_prob: float = 0.0,
    drift_z: float = 0.0,
    abscond_prob: float = 0.0,
    low200_prob: float = 0.0,
    escalate: bool = False,
    clock_drift_flag: bool = False,
    brood_temp_c: Optional[float] = None,
    battery_mv: Optional[int] = None,
    hive_id: Optional[str] = None,
    sensors_connected: bool = True,
) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for `/api/v1/acoustic/iot-telemetry`."""
    hive_en = _clean_hive_label(hive_id)
    hive_sw = sanitize_farmer_copy(hive_id) if hive_id else "mzinga wako"
    p_pipe = _finite_float(piping_prob) or 0.0
    p_swarm = _finite_float(swarm_prob) or 0.0
    p_abscond = _finite_float(abscond_prob) or 0.0
    p_low = _finite_float(low200_prob) or 0.0
    dz = _finite_float(drift_z) or 0.0
    b_temp = _finite_float(brood_temp_c)

    tech: Dict[str, Any] = {
        "piping_prob": p_pipe,
        "swarm_prob": p_swarm,
        "abscond_prob": p_abscond,
        "low200_prob": p_low,
        "drift_z": dz,
        "escalate": bool(escalate),
        "clock_drift_flag": bool(clock_drift_flag),
        "brood_temp_c": b_temp,
        "battery_mv": battery_mv,
        "hive_id": hive_id,
    }

    extra_check_en: List[str] = []
    extra_check_sw: List[str] = []
    if isinstance(battery_mv, int) and battery_mv < 3400:
        extra_check_en.append("Hive monitor battery is running low — recharge or swap the solar pack soon.")
        extra_check_sw.append("Betri ya kifaa cha mzinga inapungua — chaji au badilisha betri ya sola mapema.")
    if clock_drift_flag:
        extra_check_en.append("Device clock needs time sync on the next gateway check-in.")
        extra_check_sw.append("Saa ya kifaa cha mzinga inahitaji kusawazishwa kwenye muunganisho unaofuata.")

    # Priority 1: Acute stress / absconding (MUST NOT split!)
    if p_abscond >= 0.65 and p_abscond >= max(p_swarm, p_pipe):
        conf_en, conf_sw = _confidence_plain(p_abscond)
        return _make_playbook(
            playbook_id="pb_iot_absconding",
            signal_code="iot_absconding_stress",
            category="absconding",
            urgency_tier="act_now_24h",
            headline_en=f"Hive monitor warns {hive_en} may abscond — check ants, shade, and food today",
            headline_sw=f"Kifaa cha mzinga kinaonya {hive_sw} inaweza kuhama — kagua siafu, kivuli, na chakula leo",
            what_bees_are_signaling_en=(
                "The hive sound monitor picked up sustained distress agitation that matches colonies preparing to abandon the hive under stress."
            ),
            what_bees_are_signaling_sw=(
                "Kifaa cha sauti ya mzinga kimerekodi fujo za msongo unaofanana na koloni zinazojiandaa kuhama mzinga."
            ),
            why_it_matters_en=(
                "Unlike reproductive swarming, absconding empties the entire box and leaves zero bees behind if the stressor is not fixed quickly."
            ),
            why_it_matters_sw=(
                "Tofauti na kugawanyika kwa kawaida, kuhama kwa msongo huacha mzinga mtupu kabisa iwapo chanzo cha tatizo hakitatatuliwa haraka."
            ),
            steps_en=[
                "Inspect hive stand legs immediately for safari/sugar ants, hive beetles, or predators and refresh grease/oil barriers.",
                "Add afternoon shade and place clean shaded water within 30 meters.",
                "Check honey and pollen stores gently; feed 1:1 sugar syrup inside the hive at dusk if stores are empty.",
            ],
            steps_sw=[
                "Kagua miguu ya stendi ya mzinga mara moja kuona siafu, mende wadogo, au wanyama wavamizi na weka upya vizuizi vya mafuta/grisi.",
                "Ongeza kivuli cha mchana na weka maji safi yenye kivuli ndani ya mita 30.",
                "Kagua akiba ya asali na chavua kwa upole; lisha maji ya sukari (1:1) ndani ya mzinga jioni iwapo chakula kimeisha.",
            ],
            inspection_checklist_en=[
                "Check stand legs and ground for ant trails.",
                "Check comb stores for honey and pollen reserves.",
                "Check shade roof and ventilation.",
                *extra_check_en,
            ],
            inspection_checklist_sw=[
                "Kagua miguu ya stendi na ardhi kuona mistari ya siafu.",
                "Kagua masega kuona akiba ya asali na chavua.",
                "Kagua paa la kivuli na mzunguko wa hewa.",
                *extra_check_sw,
            ],
            do_not_do_en=[
                "Do NOT split the colony — splitting a stressed colony triggers complete absconding.",
                "Do NOT harvest honey or leave sugar syrup spilled outside the hive.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni — kugawa koloni yenye msongo huwafanya nyuki wahame kabisa.",
                "USIVUNE asali wala kumwaga maji ya sukari nje ya mzinga.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Priority 2: Reproductive swarming / queen piping
    if p_pipe >= 0.60 or p_swarm >= 0.65:
        conf_en, conf_sw = _confidence_plain(max(p_pipe, p_swarm))
        return _make_playbook(
            playbook_id="pb_iot_swarming",
            signal_code="iot_swarm_piping",
            category="swarm",
            urgency_tier="act_now_24h",
            headline_en=f"Hive monitor heard swarming buzz or queen piping in {hive_en} — inspect today",
            headline_sw=f"Kifaa cha mzinga kimesikia sauti ya kugawanyika au mlio wa malkia katika {hive_sw} — kagua leo",
            what_bees_are_signaling_en=(
                "The hive monitor detected strong swarming buzz or queen piping and has increased listening checks so you can act before departure."
            ),
            what_bees_are_signaling_sw=(
                "Kifaa cha mzinga kimegundua sauti kali za kugawanyika au mlio wa malkia na kimeongeza kasi ya ufuatiliaji ili uchukue hatua kabla kundi halijaondoka."
            ),
            why_it_matters_en=(
                "Adding room or splitting early keeps your bees productive in a second hive instead of losing the swarm to the bush."
            ),
            why_it_matters_sw=(
                "Kuongeza nafasi au kugawa koloni mapema kunahifadhi nyuki wako kwenye mzinga wa pili badala ya kundi kupotea porini."
            ),
            steps_en=[
                "Inspect the bottom and outer margins of brood frames early morning for peanut-shaped swarm queen cells.",
                "Add an empty super immediately if brood frames are crowded with bees and honey.",
                "Perform a controlled split into a prepared hive box if charged swarm cells are hanging on frame edges.",
            ],
            steps_sw=[
                "Kagua kingo za chini na pembeni mwa fremu za kizazi mapema asubuhi kutafuta seli za malkia za kugawanyika.",
                "Ongeza sanduku la juu (super) mara moja iwapo fremu za kizazi zimesongamana.",
                "Gawa koloni kwa mpangilio kwenda mzinga mpya iwapo seli za kugawanyika zinaning'inia pembezoni mwa fremu.",
            ],
            inspection_checklist_en=[
                "Check bottom frame margins for capped or larval swarm cells.",
                "Verify whether the queen still has open brood cells to lay.",
                *extra_check_en,
            ],
            inspection_checklist_sw=[
                "Kagua kingo za chini za fremu kuona seli za kugawanyika zilizofungwa au zenye mabuu.",
                "Thibitisha iwapo malkia bado ana nafasi ya kutaga mayai.",
                *extra_check_sw,
            ],
            do_not_do_en=[
                "Do NOT destroy smooth supersedure or emergency queen cells located on the flat middle face of the comb.",
                "Do NOT delay adding space once brood frames are packed wall-to-wall.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli laini za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega.",
                "USICHELEWE kuongeza nafasi mara fremu za kizazi zikijaa kabisa.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Priority 3: Brood thermal out-of-range
    if b_temp is not None and (b_temp < 32.0 or b_temp >= 37.5):
        is_cold = b_temp < 32.0
        return _make_playbook(
            playbook_id="pb_iot_brood_thermal",
            signal_code="iot_brood_chilling" if is_cold else "iot_brood_overheating",
            category="brood_thermal",
            urgency_tier="act_now_24h",
            headline_en=(
                f"Brood nest is too cold ({b_temp:.1f}°C) in {hive_en} — reduce drafts today"
                if is_cold
                else f"Brood nest is overheating ({b_temp:.1f}°C) in {hive_en} — add shade and water today"
            ),
            headline_sw=(
                f"Kizazi kina baridi sana ({b_temp:.1f}°C) katika {hive_sw} — punguza upepo leo"
                if is_cold
                else f"Kizazi kina joto kupita kiasi ({b_temp:.1f}°C) katika {hive_sw} — weka kivuli na maji leo"
            ),
            what_bees_are_signaling_en=(
                f"Measured brood warmth dropped to {b_temp:.1f}°C, below the 32–36°C zone young larvae need to survive."
                if is_cold
                else f"Measured brood warmth reached {b_temp:.1f}°C, above the safe limit for developing brood."
            ),
            what_bees_are_signaling_sw=(
                f"Joto la kizazi limeshuka hadi {b_temp:.1f}°C, chini ya kiwango cha 32–36°C kinachohitajika kwa mabuu kuishi."
                if is_cold
                else f"Joto la kizazi limefika {b_temp:.1f}°C, juu ya kiwango salama cha kizazi kinachokua."
            ),
            why_it_matters_en=(
                "Chilled brood dies quickly and invites chalkbrood disease."
                if is_cold
                else "Extreme brood heat kills larvae, melts soft comb, and drives colonies to abscond."
            ),
            why_it_matters_sw=(
                "Kizazi kikishikwa na baridi hufa haraka na hukaribisha ugonjwa wa kizazi cha chaki (chalkbrood)."
                if is_cold
                else "Joto kali huua mabuu, huyeyusha masega laini, na kulazimisha koloni kuhama."
            ),
            steps_en=(
                [
                    "Narrow the hive entrance immediately to block cold wind drafts.",
                    "Remove extra empty boxes so the bees only heat the frames they can cover.",
                    "Check adult bee numbers on the next warm morning to confirm no sudden bee loss.",
                ]
                if is_cold
                else [
                    "Add shade over the hive roof immediately (grass thatch, shade cloth, or raised cover).",
                    "Place clean shallow water with landing floats within 30 meters so bees can cool the nest.",
                    "Ensure top ventilation is open while keeping ant barriers intact.",
                ]
            ),
            steps_sw=(
                [
                    "Punguza mlango wa mzinga mara moja kuzuia upepo wa baridi.",
                    "Ondoa masanduku matupu ya ziada ili nyuki wapate joto kwenye fremu wanazozifunika tu.",
                    "Kagua idadi ya nyuki wakubwa asubuhi yenye joto ili kuhakikisha hakuna upotevu wa ghafla.",
                ]
                if is_cold
                else [
                    "Weka kivuli juu ya paa la mzinga mara moja (nyasi, wavu wa kivuli, au paa lililoinuliwa).",
                    "Weka maji safi kwenye chombo kifupi chenye vijiti vya kutua ndani ya mita 30 ili nyuki wapoze mzinga.",
                    "Hakikisha hewa ya juu inapita vizuri huku vizuizi vya siafu vikiwa salama.",
                ]
            ),
            inspection_checklist_en=[
                "Check hive lid fit and weather shielding.",
                "Verify brood comb coverage without exposing frames in harsh weather.",
                *extra_check_en,
            ],
            inspection_checklist_sw=[
                "Kagua mfuniko wa mzinga na ulinzi dhidi ya hali ya hewa.",
                "Thibitisha nyuki wanafunika kizazi bila kufungua mzinga kwenye hali mbaya ya hewa.",
                *extra_check_sw,
            ],
            do_not_do_en=(
                [
                    "Do NOT open the brood nest in cold, rainy, or windy weather.",
                    "Do NOT split a chilled or weakened colony.",
                ]
                if is_cold
                else [
                    "Do NOT split an overheated hive.",
                    "Do NOT leave metal lids unshaded under midday sun.",
                ]
            ),
            do_not_do_sw=(
                [
                    "USIFUNGUE kizazi wakati wa baridi, mvua, au upepo mkali.",
                    "USIGAWE koloni iliyoshikwa na baridi au dhaifu.",
                ]
                if is_cold
                else [
                    "USIGAWE mzinga wenye joto kali.",
                    "USIACHE paa la bati bila kivuli chini ya jua la mchana.",
                ]
            ),
            confidence_plain_en="Direct reading from your connected hive monitor; verify on site today.",
            confidence_plain_sw="Kipimo cha moja kwa moja kutoka kifaa chako cha mzinga; thibitisha shambani leo.",
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Priority 4: Low-frequency queenless roar
    if p_low >= 0.65:
        conf_en, conf_sw = _confidence_plain(p_low)
        return _make_playbook(
            playbook_id="pb_iot_queenless",
            signal_code="iot_queenless_roar",
            category="queen_health",
            urgency_tier="inspect_48h",
            headline_en=f"Hive monitor picked up a low queenless roar in {hive_en} — check for fresh eggs",
            headline_sw=f"Kifaa cha mzinga kimerekodi sauti ya ukosefu wa malkia katika {hive_sw} — kagua mayai mapya",
            what_bees_are_signaling_en=(
                "The low-pitched steady roar suggests the colony may be missing its queen."
            ),
            what_bees_are_signaling_sw=(
                "Mvumo huu wa chini unaonyesha koloni huenda imepoteza malkia wake."
            ),
            why_it_matters_en=(
                "Catching queen loss within 48 hours lets you supply a frame of young eggs before brood drops."
            ),
            why_it_matters_sw=(
                "Kugundua ukosefu wa malkia ndani ya saa 48 hukupa nafasi ya kuweka fremu ya mayai mapya kabla kizazi hakijapungua."
            ),
            steps_en=[
                "Inspect central brood frames early morning (06:30–09:00) for single upright day-old eggs.",
                "If no eggs and no queen cells are found, introduce one frame of fresh eggs/young larvae from a strong hive.",
            ],
            steps_sw=[
                "Kagua fremu za katikati mapema asubuhi (06:30–09:00) kuona mayai mapya yaliyosimama moja moja.",
                "Iwapo hakuna mayai wala seli za malkia, weka fremu moja ya mayai mapya na mabuu machanga kutoka mzinga wenye nguvu.",
            ],
            inspection_checklist_en=[
                "Look for single upright eggs in clean brood cells.",
                "Look for emergency queen cells on the flat middle face of the comb.",
                *extra_check_en,
            ],
            inspection_checklist_sw=[
                "Tafuta mayai yaliyosimama moja moja kwenye seli safi za kizazi.",
                "Tazama seli za dharura za malkia katikati ya uso wa sega.",
                *extra_check_sw,
            ],
            do_not_do_en=[
                "Do NOT destroy emergency or supersedure queen cells on the middle face of the comb.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli za dharura au za kubadilisha malkia katikati ya uso wa sega.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Priority 5: Baseline sound drift escalation
    if dz >= 2.5 or escalate:
        return _make_playbook(
            playbook_id="pb_iot_sound_shift",
            signal_code="iot_sound_drift",
            category="absconding",
            urgency_tier="inspect_48h",
            headline_en=f"Unusual change in colony sound at {hive_en} — inspect within 48 hours",
            headline_sw=f"Mabadiliko yasiyo ya kawaida ya sauti katika {hive_sw} — kagua ndani ya saa 48",
            what_bees_are_signaling_en=(
                "Your hive sounds noticeably different from its usual daily pattern, so the monitor switched to closer listening."
            ),
            what_bees_are_signaling_sw=(
                "Sauti ya mzinga wako imebadilika ukilinganisha na kawaida yake, hivyo kifaa kimeongeza ufuatiliaji wa karibu."
            ),
            why_it_matters_en=(
                "Sudden sound shifts often appear before visible swarming, ant attacks, or queen trouble."
            ),
            why_it_matters_sw=(
                "Mabadiliko ya ghafla ya sauti mara nyingi hujitokeza kabla ya kugawanyika, uvamizi wa siafu, au matatizo ya malkia."
            ),
            steps_en=[
                "Walk the apiary within 48 hours and watch entrance traffic for 2–3 minutes.",
                "Check stand legs for ants, verify shade and water, and check brood frames early morning if agitation continues.",
            ],
            steps_sw=[
                "Tembelea apiari ndani ya saa 48 na angalia shughuli za mlangoni kwa dakika 2–3.",
                "Kagua miguu ya stendi kuona siafu, hakikisha kivuli na maji, na kagua fremu za kizazi asubuhi iwapo fujo zinaendelea.",
            ],
            inspection_checklist_en=[
                "Check entrance for fighting, bearding, or low flight.",
                "Check ant traps, shade, and food frames.",
                *extra_check_en,
            ],
            inspection_checklist_sw=[
                "Angalia mlangoni kuona mapigano, mkusanyiko wa nyuki nje, au kupungua kwa safari.",
                "Kagua vizuizi vya siafu, kivuli, na fremu za chakula.",
                *extra_check_sw,
            ],
            do_not_do_en=[
                "Do NOT split the colony until you physically confirm whether bees are swarming or stressed.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni kabla ya kuthibitisha kwa macho kama nyuki wanajiandaa kugawanyika au wana msongo.",
            ],
            confidence_plain_en=(
                "Early change alert from your hive monitor — confirm with a quick on-site look."
            ),
            confidence_plain_sw=(
                "Tahadhari ya mapema ya mabadiliko kutoka kifaa chako cha mzinga — thibitisha kwa ukaguzi mfupi shambani."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Healthy IoT baseline
    return _make_playbook(
        playbook_id="pb_iot_healthy",
        signal_code="iot_healthy",
        category="healthy",
        urgency_tier="routine_clear",
        headline_en=f"Hive monitor shows calm colony sound in {hive_en}",
        headline_sw=f"Kifaa cha mzinga kinaonyesha sauti tulivu katika {hive_sw}",
        what_bees_are_signaling_en=(
            "Colony sound matches its steady everyday baseline with no swarming, queenless, or stress alarms."
        ),
        what_bees_are_signaling_sw=(
            "Sauti ya koloni iko katika hali yake tulivu ya kila siku bila dalili za kugawanyika, kukosa malkia, au msongo."
        ),
        why_it_matters_en=(
            "Keeping the hive closed when readings are calm saves brood heat and lets bees gather more honey."
        ),
        why_it_matters_sw=(
            "Kuacha mzinga umefungwa hali ikiwa tulivu huhifadhi joto la kizazi na kuruhusu nyuki kukusanya asali zaidi."
        ),
        steps_en=[
            "Keep up your routine 7–14 day hive checks.",
            "Maintain shaded water floats and oiled ant barriers on the hive stand.",
        ],
        steps_sw=[
            "Endelea na ukaguzi wako wa kawaida kila siku 7–14.",
            "Tunza maji safi yenye kivuli na vizuizi vya siafu vyenye mafuta kwenye stendi ya mzinga.",
        ],
        inspection_checklist_en=[
            "Confirm steady entrance flight and pollen return.",
            *extra_check_en,
        ],
        inspection_checklist_sw=[
            "Thibitisha nyuki wanaruka vizuri na kuleta chavua mlangoni.",
            *extra_check_sw,
        ],
        do_not_do_en=[
            "Do NOT open the brood nest unnecessarily when the colony is calm.",
        ],
        do_not_do_sw=[
            "USIFUNGUE kizazi bila ulazima koloni ikiwa tulivu.",
        ],
        confidence_plain_en="Steady live reading from your hive monitor.",
        confidence_plain_sw="Kipimo tulivu cha moja kwa moja kutoka kifaa chako cha mzinga.",
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 4. Satellite Hive-Forage Playbook (`/api/v1/satellite/hive-forage`)
# ---------------------------------------------------------------------------


def build_satellite_forage_playbook(satellite_payload: Dict[str, Any]) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for `/api/v1/satellite/hive-forage`."""
    sat = dict(satellite_payload or {})
    status = str(sat.get("satellite_status") or "awaiting_cdse_credentials").strip().lower()
    ndvi_core = _finite_float(sat.get("ndvi_core_250m"))
    ndvi_forage = _finite_float(sat.get("ndvi_forage_1500m"))
    ndvi_delta = _finite_float(sat.get("ndvi_delta_14d"))
    ndmi = _finite_float(sat.get("ndmi_canopy_moisture"))
    ybi = _finite_float(sat.get("yellowness_bloom_index"))
    cloud_pct = _finite_float(sat.get("cloud_cover_pct"))
    sensors_connected = bool(sat.get("sensors_connected", False))

    # Extract real Open-Meteo hive-cell weather context if present (without leaking jargon)
    heatmap = sat.get("spatial_heatmap") if isinstance(sat.get("spatial_heatmap"), list) else []
    hive_cell = next(
        (c for c in heatmap if isinstance(c, dict) and str(c.get("cell") or "").lower() == "hive"),
        heatmap[0] if heatmap and isinstance(heatmap[0], dict) else {},
    )
    temp_c = _finite_float(hive_cell.get("temp_c"))
    vpd_kpa = _finite_float(hive_cell.get("vpd_kpa"))
    soil_moist = _finite_float(hive_cell.get("soil_moisture_pct"))
    hot_dry_air = (vpd_kpa is not None and vpd_kpa >= 2.2) or (temp_c is not None and temp_c >= 33.0)

    counts = sat.get("feature_counts") if isinstance(sat.get("feature_counts"), dict) else {}
    water_features = int(counts.get("water") or 0)

    tech = {
        "satellite_status": status,
        "satellite_scene_date": sat.get("satellite_scene_date"),
        "cloud_cover_pct": cloud_pct,
        "ndvi_core_250m": ndvi_core,
        "ndvi_forage_1500m": ndvi_forage,
        "ndvi_delta_14d": ndvi_delta,
        "ndmi_canopy_moisture": ndmi,
        "yellowness_bloom_index": ybi,
        "hive_temp_outside_c": temp_c,
        "hive_vpd_kpa": vpd_kpa,
        "soil_moisture_pct": soil_moist,
        "osm_status": sat.get("osm_status"),
        "feature_counts": counts,
    }

    if status != "valid":
        is_cloudy = status == "cloud_masked"
        weather_hint_en = (
            " Local weather today is hot and dry, so keep shaded water close to the hives."
            if hot_dry_air
            else ""
        )
        weather_hint_sw = (
            " Hali ya hewa ya leo ni ya joto na ukavu, hivyo weka maji yenye kivuli karibu na mizinga."
            if hot_dry_air
            else ""
        )
        return _make_playbook(
            playbook_id="pb_satellite_awaiting_data",
            signal_code="satellite_cloud_masked" if is_cloudy else "satellite_awaiting_data",
            category="forage_drought",
            urgency_tier="watch_week",
            headline_en=(
                "Clouds hid the latest satellite forage map — scout local blooms by hand this week"
                if is_cloudy
                else "Satellite plant map is not yet available — check blooms and water on foot"
            ),
            headline_sw=(
                "Mawingu yalificha ramani ya mwisho ya malisho ya satelaiti — kagua maua kwa macho wiki hii"
                if is_cloudy
                else "Ramani ya mimea ya satelaiti bado haipatikani — kagua maua na maji shambani"
            ),
            what_bees_are_signaling_en=(
                (
                    "Thick cloud cover blocked the satellite view over your apiary, so no vegetation or drought score was guessed."
                    if is_cloudy
                    else "Fresh satellite plant measurements are not connected for this apiary yet, so BeeYield shows no guessed forage score."
                )
                + weather_hint_en
            ),
            what_bees_are_signaling_sw=(
                (
                    "Mawingu mazito yaliziba picha ya satelaiti juu ya apiari yako, hivyo hakuna alama ya ukame au maua iliyobuniwa."
                    if is_cloudy
                    else "Vipimo vipya vya mimea vya satelaiti bado havijapatikana kwa apiari hii, hivyo BeeYield haikubahatisha hali ya malisho."
                )
                + weather_hint_sw
            ),
            why_it_matters_en=(
                "Walking your surrounding trees and crops tells you immediately whether bees are finding fresh nectar or entering a dry gap."
            ),
            why_it_matters_sw=(
                "Kukagua miti na mazao yanayozunguka apiari hukupa picha halisi mara moja kama nyuki wanapata nekta au wanaingia kipindi cha ukame."
            ),
            steps_en=[
                "Walk 200–500 meters around the apiary to note which trees, weeds, or crops are flowering right now.",
                "Watch hive entrances mid-morning: steady pollen baskets mean local forage is active.",
                "Keep shaded water floats within 30 meters, especially when afternoon air feels hot and dry.",
                "Check back after the next clear satellite pass (every 5 days) for updated forage maps.",
            ],
            steps_sw=[
                "Tembea mita 200–500 kuzunguka apiari kuona ni miti, magugu, au mazao yapi yanayochanua sasa.",
                "Angalia milango ya mizinga katikati ya asubuhi: nyuki wakiingiza chavua mara kwa mara inaonyesha malisho yapo.",
                "Weka maji safi yenye kivuli ndani ya mita 30, hasa hewa ya mchana ikiwa ya joto na kavu.",
                "Angalia tena baada ya mzunguko unaofuata wa satelaiti (kila siku 5) kupata ramani mpya ya malisho.",
            ],
            inspection_checklist_en=[
                "Check honey and pollen stores inside 1–2 hives during routine inspection.",
                "Verify water stations are clean and shaded.",
                "Note nearby flowering acacia, eucalyptus, sunflower, or orchard trees.",
            ],
            inspection_checklist_sw=[
                "Kagua akiba ya asali na chavua ndani ya mizinga 1–2 wakati wa ukaguzi wa kawaida.",
                "Hakikisha vituo vya maji ni safi na viko kivulini.",
                "Orodhesha miti ya migunga, mikaratusi, alizeti, au matunda inayochanua karibu.",
            ],
            do_not_do_en=[
                "Do NOT guess drought or nectar flow strength without checking the hives and nearby blooms in person.",
                "Do NOT harvest all honey frames if you are unsure whether new flowers are opening.",
            ],
            do_not_do_sw=[
                "USIBAHATISHE ukame au wingi wa nekta bila kukagua mizinga na maua jirani ana kwa ana.",
                "USIVUNE fremu zote za asali iwapo huna uhakika kama maua mapya yanachanua.",
            ],
            confidence_plain_en=(
                "Awaiting clear satellite plant readings; no hive hardware sensors are connected."
            ),
            confidence_plain_sw=(
                "Tunasubiri vipimo safi vya mimea vya satelaiti; hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Live valid satellite scene!
    severe_dearth = (
        (ndmi is not None and ndmi < 0.0)
        or (ndvi_forage is not None and ndvi_forage < 0.30)
        or (ndmi is not None and ndmi < 0.05 and ndvi_delta is not None and ndvi_delta < -0.08)
    )
    moderate_stress = (
        (ndmi is not None and ndmi < 0.20)
        or (ndvi_delta is not None and ndvi_delta < -0.05)
        or (soil_moist is not None and soil_moist < 15.0)
    )
    bloom_surge = (
        ndvi_forage is not None
        and ndvi_forage >= 0.45
        and ((ndvi_delta is not None and ndvi_delta >= 0.03) or (ybi is not None and ybi >= 0.15))
    )

    if severe_dearth:
        return _make_playbook(
            playbook_id="pb_satellite_severe_dearth",
            signal_code="forage_severe_drought",
            category="forage_drought",
            urgency_tier="act_now_24h",
            headline_en="Dry plants and low nectar around your apiary — provide water and check food stores today",
            headline_sw="Ukame wa mimea na upungufu wa nekta karibu na apiari — weka maji na kagua chakula leo",
            what_bees_are_signaling_en=(
                "Satellite maps show dry, stressed plants around your hives, meaning wild flowers are producing very little nectar right now."
            ),
            what_bees_are_signaling_sw=(
                "Ramani za satelaiti zinaonyesha mimea mikavu na yenye msongo kuzunguka mizinga yako, ikimaanisha maua ya porini yanatoa nekta kidogo sana sasa."
            ),
            why_it_matters_en=(
                "Severe forage dearth drains honey reserves fast, triggers robbing between hives, and causes colonies to abscond."
            ),
            why_it_matters_sw=(
                "Uhaba mkubwa wa malisho humaliza akiba ya asali haraka, husababisha wizi kati ya mizinga, na kulazimisha koloni kuhama."
            ),
            steps_en=[
                "Set up clean shaded water stations with floating sticks within 30 meters today.",
                "Heft or gently inspect hives to check remaining honey stores; feed 1:1 sugar syrup inside empty hives at dusk.",
                "Narrow entrances on weaker hives to 1–2 bee widths to prevent robbing.",
                "Plan temporary migration toward greener flowering pasture if dryness continues.",
            ],
            steps_sw=[
                "Weka vituo vya maji safi yenye kivuli na vijiti vya kutua ndani ya mita 30 leo.",
                "Inua au kagua mizinga kwa upole kuona akiba ya asali; lisha maji ya sukari (1:1) ndani ya mizinga isiyo na chakula jioni.",
                "Punguza milango ya mizinga dhaifu hadi upana wa nyuki 1–2 kuzuia uporaji.",
                "Panga kuhamisha mizinga kwa muda kwenda maeneo yenye maua na kijani iwapo ukame utaendelea.",
            ],
            inspection_checklist_en=[
                "Check at least 2 outer frames for capped honey and pollen.",
                "Watch entrances for robber bees fighting guard bees.",
                "Check hive stand legs for ant trails drawn by dry weather.",
            ],
            inspection_checklist_sw=[
                "Kagua angalau fremu 2 za pembeni kuona asali iliyofungwa na chavua.",
                "Angalia milangoni kuona kama nyuki waporaji wanapigana na walinzi.",
                "Kagua miguu ya stendi kuona siafu wanaovutwa na ukame.",
            ],
            do_not_do_en=[
                "Do NOT split colonies or harvest brood-nest honey during a severe dry spell.",
                "Do NOT leave open syrup feeders outside the hives — open feeding triggers robbing frenzies.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni wala kuvuna asali ya kizazi wakati wa ukame mkali.",
                "USIWEKE vyombo vya maji ya sukari wazi nje ya mizinga — hilo huchochea uporaji mkali.",
            ],
            confidence_plain_en=(
                "Based on clear satellite plant maps and local weather; verify food stores inside your hives. No hive sensors are connected."
            ),
            confidence_plain_sw=(
                "Kulingana na ramani safi za satelaiti na hali ya hewa ya eneo; thibitisha akiba ya chakula ndani ya mizinga. Hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if moderate_stress:
        water_step_en = (
            "Refresh shaded water stations within 30 meters — no nearby natural stream was mapped."
            if water_features == 0
            else "Maintain shaded water floats near the stands so bees spend less energy flying for water."
        )
        water_step_sw = (
            "Weka maji safi yenye kivuli ndani ya mita 30 — hakuna mto wa karibu ulioonekana kwenye ramani."
            if water_features == 0
            else "Tunza maji yenye kivuli karibu na stendi ili nyuki wasipoteze nguvu kusafiri mbali kutafuta maji."
        )
        return _make_playbook(
            playbook_id="pb_satellite_moderate_stress",
            signal_code="forage_moderate_dryness",
            category="forage_drought",
            urgency_tier="inspect_48h",
            headline_en="Plant moisture is dipping around your apiary — monitor nectar stores and water",
            headline_sw="Unyevu wa mimea unapungua karibu na apiari — fuatilia akiba ya asali na maji",
            what_bees_are_signaling_en=(
                "Surrounding plants are starting to dry out, so nectar flow may slow down over the coming week."
            ),
            what_bees_are_signaling_sw=(
                "Mimea inayozunguka apiari imeanza kukauka, hivyo upatikanaji wa nekta unaweza kupungua wiki ijayo."
            ),
            why_it_matters_en=(
                "Providing water early and leaving adequate honey stores prevents colonies from weakening or absconding."
            ),
            why_it_matters_sw=(
                "Kuweka maji mapema na kuacha akiba ya kutosha ya asali huzuia koloni kudhoofika au kuhama."
            ),
            steps_en=[
                water_step_en,
                "Check food stores in weaker colonies within 48 hours and avoid heavy harvesting.",
                "Ensure hive roofs have good afternoon shade and ant barriers are fresh.",
            ],
            steps_sw=[
                water_step_sw,
                "Kagua akiba ya chakula kwenye koloni dhaifu ndani ya saa 48 na epuka uvunaji mkubwa.",
                "Hakikisha paa za mizinga zina kivuli cha mchana na vizuizi vya siafu viko sawa.",
            ],
            inspection_checklist_en=[
                "Check brood and honey balance on 2–3 hives.",
                "Check nearby trees and crops for wilting flowers.",
            ],
            inspection_checklist_sw=[
                "Kagua uwiano wa kizazi na asali kwenye mizinga 2–3.",
                "Angalia miti na mazao ya karibu kama maua yananyauka.",
            ],
            do_not_do_en=[
                "Do NOT strip every honey frame when surrounding plants are drying.",
                "Do NOT split weak colonies during declining forage.",
            ],
            do_not_do_sw=[
                "USIVUNE fremu zote za asali mimea ya jirani inapoanza kukauka.",
                "USIGAWE koloni dhaifu wakati malisho yanapungua.",
            ],
            confidence_plain_en=(
                "Based on clear satellite plant maps; confirm stores directly in your hives. No hive sensors are connected."
            ),
            confidence_plain_sw=(
                "Kulingana na ramani safi za satelaiti; thibitisha akiba moja kwa moja ndani ya mizinga. Hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if bloom_surge:
        return _make_playbook(
            playbook_id="pb_satellite_bloom_surge",
            signal_code="forage_bloom_surge",
            category="forage_drought",
            urgency_tier="watch_week",
            headline_en="Greening canopy and incoming bloom — add honey supers early to prevent swarming",
            headline_sw="Mimea inastawi na maua yanachanua — ongeza masanduku ya asali mapema kuzuia kugawanyika",
            what_bees_are_signaling_en=(
                "Surrounding vegetation is lush and actively building toward bloom, pointing to a strong nectar and pollen flow."
            ),
            what_bees_are_signaling_sw=(
                "Mimea inayozunguka apiari ni ya kijani kibichi na inaelekea kuchanua, ikionyesha msimu mzuri wa nekta na chavua."
            ),
            why_it_matters_en=(
                "During a sudden nectar surge, strong colonies fill the brood nest quickly and swarm if they do not have extra honey supers."
            ),
            why_it_matters_sw=(
                "Wakati wa msimu mzuri wa maua, koloni zenye nguvu hujaza kizazi kwa haraka na hugawanyika iwapo hazina masanduku ya ziada ya asali."
            ),
            steps_en=[
                "Add clean honey supers on strong hives before the brood nest becomes packed with nectar.",
                "Inspect brood frame margins weekly for swarm queen cells as colonies grow rapidly.",
                "Keep entrances clear of grass so heavy foragers can land smoothly.",
            ],
            steps_sw=[
                "Ongeza masanduku safi ya asali (supers) kwenye mizinga yenye nguvu kabla kizazi hakijajaa nekta.",
                "Kagua kingo za fremu za kizazi kila wiki kuona seli za kugawanyika koloni zinapokua haraka.",
                "Safisha nyasi mlangoni ili nyuki wenye mzigo wa nekta watue kwa urahisi.",
            ],
            inspection_checklist_en=[
                "Check if 70–80% of frames in the top box are filled with bees and nectar.",
                "Check bottom frame margins for swarm cups.",
            ],
            inspection_checklist_sw=[
                "Angalia kama asilimia 70–80 ya fremu kwenye sanduku la juu zimejaa nyuki na nekta.",
                "Kagua kingo za chini za fremu kuona vikombe vya seli za kugawanyika.",
            ],
            do_not_do_en=[
                "Do NOT wait until every cell is capped before giving strong hives more room.",
                "Do NOT harvest uncapped watery honey before moisture drops below 18.5%.",
            ],
            do_not_do_sw=[
                "USISUBIRI kila seli ifungwe kabla ya kuongeza nafasi kwenye mizinga yenye nguvu.",
                "USIVUNE asali mbichi isiyofungwa kabla unyevu haujashuka chini ya 18.5%.",
            ],
            confidence_plain_en=(
                "Based on clear satellite greenery maps; verify flowering in nearby fields. No hive sensors are connected."
            ),
            confidence_plain_sw=(
                "Kulingana na ramani safi za satelaiti; thibitisha maua kwenye mashamba ya karibu. Hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    return _make_playbook(
        playbook_id="pb_satellite_forage_healthy",
        signal_code="forage_healthy_steady",
        category="healthy",
        urgency_tier="routine_clear",
        headline_en="Healthy green forage around your apiary — continue routine hive care",
        headline_sw="Malisho mazuri ya kijani karibu na apiari yako — endelea na utunzaji wa kawaida",
        what_bees_are_signaling_en=(
            "Satellite maps show healthy plant cover and steady moisture within bee flight range."
        ),
        what_bees_are_signaling_sw=(
            "Ramani za satelaiti zinaonyesha mimea yenye afya na unyevu wa kutosha ndani ya umbali wa kuruka kwa nyuki."
        ),
        why_it_matters_en=(
            "Steady local forage supports strong brood rearing and consistent honey storage."
        ),
        why_it_matters_sw=(
            "Malisho mazuri ya karibu yanasaidia uleaji imara wa kizazi na uhifadhi thabiti wa asali."
        ),
        steps_en=[
            "Continue routine 7–14 day hive inspections.",
            "Keep water floats clean and check honey supers as nectar comes in.",
        ],
        steps_sw=[
            "Endelea na ukaguzi wa kawaida wa mizinga kila siku 7–14.",
            "Tunza maji safi na kagua masanduku ya asali nekta inapoingia.",
        ],
        inspection_checklist_en=[
            "Confirm steady pollen entry at the hive entrance.",
            "Check honey supers for space.",
        ],
        inspection_checklist_sw=[
            "Thibitisha chavua inaingia kwa utulivu mlangoni.",
            "Angalia kama masanduku ya asali yana nafasi ya kutosha.",
        ],
        do_not_do_en=[
            "Do NOT apply daytime insecticides on flowering crops near the apiary.",
        ],
        do_not_do_sw=[
            "USIPULIZIE dawa za wadudu mchana kwenye mazao yanayochanua karibu na apiari.",
        ],
        confidence_plain_en=(
            "Based on clear satellite plant maps; no hive hardware sensors are connected."
        ),
        confidence_plain_sw=(
            "Kulingana na ramani safi za satelaiti; hakuna sensa za mzinga zilizounganishwa."
        ),
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 5. Farm Polygon Grid Playbook (`/api/v1/satellite/polygon-grid`)
# ---------------------------------------------------------------------------


def build_polygon_grid_playbook(
    grid_payload: Dict[str, Any],
    agronomic_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for `agronomic_summary.action_playbook`."""
    gp = dict(grid_payload or {})
    agro = dict(agronomic_summary or gp.get("agronomic_summary") or {})
    spectral_status = str(gp.get("spectral_status") or "").strip().lower()
    summary = gp.get("summary") if isinstance(gp.get("summary"), dict) else {}
    drought = summary.get("drought_stress") if isinstance(summary.get("drought_stress"), dict) else {}
    bloom = summary.get("bloom_evaluation") if isinstance(summary.get("bloom_evaluation"), dict) else {}
    audit = agro.get("drop_point_audit") if isinstance(agro.get("drop_point_audit"), dict) else {}
    audit_status = str(audit.get("status") or "awaiting_spectral_data").strip().lower()
    drought_breakdown = agro.get("drought_breakdown") if isinstance(agro.get("drought_breakdown"), dict) else {}
    bloom_active_cells = int(agro.get("bloom_active_cells") or 0)
    mean_ndvi = _finite_float(agro.get("mean_ndvi"))
    mean_ndmi = _finite_float(agro.get("mean_ndmi"))
    sensors_connected = bool(gp.get("sensors_connected", False))

    tech = {
        "spectral_status": spectral_status,
        "audit_status": audit_status,
        "mean_ndvi": mean_ndvi,
        "mean_ndmi": mean_ndmi,
        "bloom_active_cells": bloom_active_cells,
        "drought_status": drought.get("status"),
        "drought_breakdown": drought_breakdown,
        "bloom_phase": bloom.get("phase"),
        "cloud_cover_pct": gp.get("cloud_cover_pct"),
        "optical_cloud_occluded": gp.get("optical_cloud_occluded"),
        "polygon_area_ha": gp.get("polygon_area_ha"),
    }

    if (
        spectral_status != "live_cdse_sentinel2"
        or audit_status == "awaiting_spectral_data"
        or mean_ndvi is None
    ):
        is_cloudy = spectral_status == "cloud_occluded_sar_recommended" or bool(gp.get("optical_cloud_occluded"))
        return _make_playbook(
            playbook_id="pb_polygon_awaiting_data",
            signal_code="polygon_cloud_occluded" if is_cloudy else "polygon_awaiting_spectral_data",
            category="forage_drought",
            urgency_tier="watch_week",
            headline_en=(
                "Clouds covered this farm block on the last pass — scout hive placement sites on foot"
                if is_cloudy
                else "Waiting for live plant readings on this farm block — inspect hive drop points in person"
            ),
            headline_sw=(
                "Mawingu yalifunika shamba hili wakati wa mzunguko wa mwisho — kagua maeneo ya kuweka mizinga kwa macho"
                if is_cloudy
                else "Tunasubiri vipimo hai vya mimea kwa shamba hili — kagua maeneo ya mizinga ana kwa ana"
            ),
            what_bees_are_signaling_en=(
                "Heavy clouds blocked clear satellite plant measurements for your farm boundary, so no block-by-block drought or bloom numbers were guessed."
                if is_cloudy
                else "Your farm boundary grid is mapped, but live plant-health readings are not available yet — zero field values were fabricated."
            ),
            what_bees_are_signaling_sw=(
                "Mawingu mazito yaliziba vipimo safi vya mimea kwa mipaka ya shamba lako, hivyo hakuna takwimu za ukame au maua zilizobuniwa."
                if is_cloudy
                else "Ramani ya mipaka ya shamba lako ipo tayari, lakini vipimo hai vya afya ya mimea bado havijapatikana — hakuna takwimu za kubuni."
            ),
            why_it_matters_en=(
                "Choosing shaded, wind-sheltered hive stands near active flowers and clean water protects colonies even while waiting for a clear sky."
            ),
            why_it_matters_sw=(
                "Kuchagua maeneo yenye kivuli, yasiyo na upepo mkali, karibu na maua na maji safi kunalinda koloni hata tukisubiri anga safi."
            ),
            steps_en=[
                "Walk the farm perimeter to pick level, shaded hive drop points facing morning sun and shielded from strong wind.",
                "Place hive stands within 150–250 meters of the main flowering crop blocks and within 30 meters of clean water.",
                "Refresh this farm map after the next clear satellite pass (about 5 days) to review block-by-block plant vigor.",
            ],
            steps_sw=[
                "Tembea kuzunguka shamba kuchagua maeneo tambarare yenye kivuli yanayoelekea jua la asubuhi na yaliyokingwa dhidi ya upepo mkali.",
                "Weka stendi za mizinga ndani ya mita 150–250 kutoka mashamba yanayochanua na ndani ya mita 30 kutoka maji safi.",
                "Sasisha ramani hii baada ya mzunguko unaofuata wa satelaiti (takriban siku 5) kuona afya ya mimea kwa kila kipande.",
            ],
            inspection_checklist_en=[
                "Check that selected drop points stay dry during rain and away from livestock paths.",
                "Verify ant barriers and afternoon shade before moving hives onto the block.",
            ],
            inspection_checklist_sw=[
                "Hakikisha maeneo yaliyochaguliwa hayatuami maji wakati wa mvua na yako mbali na njia za mifugo.",
                "Thibitisha vizuizi vya siafu na kivuli cha mchana kabla ya kuhamisha mizinga shambani.",
            ],
            do_not_do_en=[
                "Do NOT stock heavy hive densities on unverified dry blocks without walking the crop rows first.",
                "Do NOT place hives directly downwind of frequent crop spraying.",
            ],
            do_not_do_sw=[
                "USIWEKE mizinga mingi sana kwenye mashamba makavu bila kukagua safu za mazao kwanza.",
                "USIWEKE mizinga upande upepo unakopeleka dawa za kunyunyizia mazao.",
            ],
            confidence_plain_en=(
                "Awaiting clear plant-health readings for this farm polygon; no hive sensors are connected."
            ),
            confidence_plain_sw=(
                "Tunasubiri vipimo safi vya afya ya mimea kwa shamba hili; hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    severe_drought = (
        str(drought.get("status") or "").lower() == "severe_drought"
        or int(drought_breakdown.get("severe_drought") or 0) > 0
        or (mean_ndmi is not None and mean_ndmi < 0.0)
    )
    low_vigor = (
        audit_status == "low_vigor_warning"
        or str(drought.get("status") or "").lower() == "moderate_water_stress"
        or int(drought_breakdown.get("moderate_water_stress") or 0) > 0
    )
    bloom_phase = str(bloom.get("phase") or "").lower()
    active_bloom = bloom_active_cells > 0 or bloom_phase in (
        "rapid_greenup_pre_bloom",
        "active_bloom_onset",
        "peak_canopy_bloom",
    )

    if severe_drought:
        return _make_playbook(
            playbook_id="pb_polygon_severe_drought",
            signal_code="polygon_severe_drought",
            category="forage_drought",
            urgency_tier="act_now_24h",
            headline_en="Severe crop dryness across this farm block — protect hives with water and feed",
            headline_sw="Ukame mkali wa mazao kwenye shamba hili — linda mizinga kwa maji na chakula",
            what_bees_are_signaling_en=(
                "Farm block maps show severe plant dryness where flowers produce little nectar and bees must work much harder for water."
            ),
            what_bees_are_signaling_sw=(
                "Ramani ya shamba inaonyesha ukame mkali wa mimea ambapo maua hutoa nekta kidogo na nyuki wanahangaika kutafuta maji."
            ),
            why_it_matters_en=(
                "Placing too many hives on parched blocks leads to rapid honey depletion, robbing, and colony absconding."
            ),
            why_it_matters_sw=(
                "Kuweka mizinga mingi kwenye mashamba makavu husababisha akiba ya asali kuisha haraka, uporaji, na koloni kuhama."
            ),
            steps_en=[
                "Provide shaded water floats within 30 meters of every hive stand immediately.",
                "Check honey stores on colonies placed here and feed 1:1 sugar syrup inside the hive at dusk if stores are empty.",
                "Shift excess hives to greener irrigated or flowering blocks until rain or irrigation restores the canopy.",
            ],
            steps_sw=[
                "Weka maji safi yenye kivuli na vijiti vya kutua ndani ya mita 30 kutoka kila stendi ya mzinga mara moja.",
                "Kagua akiba ya asali kwenye koloni zilizoko hapa na lisha maji ya sukari (1:1) ndani ya mzinga jioni iwapo chakula kimeisha.",
                "Hamisha mizinga ya ziada kwenda mashamba yenye kijani au umwagiliaji hadi mvua au umwagiliaji urejeshe mimea.",
            ],
            inspection_checklist_en=[
                "Check brood and honey frames for starvation signs.",
                "Confirm ant traps and entrance reducers are in place on weaker hives.",
            ],
            inspection_checklist_sw=[
                "Kagua fremu za kizazi na asali kuona dalili za njaa.",
                "Hakikisha vizuizi vya siafu na vipunguza mlango vimewekwa kwenye mizinga dhaifu.",
            ],
            do_not_do_en=[
                "Do NOT over-stock hives or split colonies on severely dry blocks.",
                "Do NOT harvest brood-nest honey while crop canopy is parched.",
            ],
            do_not_do_sw=[
                "USIWEKE mizinga mingi kupita kiasi wala kugawa koloni kwenye mashamba yenye ukame mkali.",
                "USIVUNE asali ya kizazi wakati mimea ya shamba imekauka.",
            ],
            confidence_plain_en=(
                "Based on clear farm-block satellite readings; verify crop moisture on the ground. No hive sensors are connected."
            ),
            confidence_plain_sw=(
                "Kulingana na vipimo safi vya satelaiti vya shamba; thibitisha unyevu wa mazao shambani. Hakuna sensa za mzinga zilizounganishwa."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if low_vigor:
        return _make_playbook(
            playbook_id="pb_polygon_low_vigor",
            signal_code="polygon_low_vigor",
            category="forage_drought",
            urgency_tier="inspect_48h",
            headline_en="Uneven or sparse plant growth in this farm block — place hives near greener edges",
            headline_sw="Ukuaji hafifu au usio sawa wa mimea shambani — weka mizinga karibu na kingo zenye kijani",
            what_bees_are_signaling_en=(
                "Parts of the farm show low greenery or mild water stress, so nectar supply will be patchy."
            ),
            what_bees_are_signaling_sw=(
                "Baadhi ya sehemu za shamba zina kijani hafifu au upungufu mdogo wa maji, hivyo nekta itakuwa ya kubahatisha."
            ),
            why_it_matters_en=(
                "Positioning hives closest to the healthiest flowering sections keeps colonies stronger and boosts pollination where crops need it."
            ),
            why_it_matters_sw=(
                "Kuweka mizinga karibu na sehemu zenye maua mazuri kunaziweka koloni imara na kuongeza uchavushaji."
            ),
            steps_en=[
                "Place hive drop points near the greenest, irrigated, or border-flowering sections of the farm.",
                "Keep shaded water stations filled and inspect colony food reserves within 48 hours.",
                "Keep stocking moderate rather than crowding all hives into one sparse corner.",
            ],
            steps_sw=[
                "Weka mizinga karibu na sehemu za kijani zaidi, zenye umwagiliaji, au zenye maua pembezoni mwa shamba.",
                "Hakikisha vituo vya maji vyenye kivuli vimejaa na kagua akiba ya chakula ndani ya saa 48.",
                "Weka idadi ya wastani ya mizinga badala ya kuirundika yote kwenye kona yenye mimea hafifu.",
            ],
            inspection_checklist_en=[
                "Walk the greenest blocks to check which flowers are open.",
                "Verify food stores in newly placed hives.",
            ],
            inspection_checklist_sw=[
                "Tembea sehemu zenye kijani zaidi kuona maua yaliyochanua.",
                "Thibitisha akiba ya chakula kwenye mizinga iliyowekwa hivi karibuni.",
            ],
            do_not_do_en=[
                "Do NOT split weak colonies on low-vigor blocks.",
                "Do NOT leave hives without nearby water.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni dhaifu kwenye mashamba yenye mimea hafifu.",
                "USIACHE mizinga bila maji karibu.",
            ],
            confidence_plain_en=(
                "Based on clear farm-block satellite readings; confirm flower cover by walking the field."
            ),
            confidence_plain_sw=(
                "Kulingana na vipimo safi vya satelaiti vya shamba; thibitisha wingi wa maua kwa kutembea shambani."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if active_bloom:
        return _make_playbook(
            playbook_id="pb_polygon_bloom_ready",
            signal_code="polygon_active_bloom",
            category="pollination",
            urgency_tier="watch_week",
            headline_en="Strong canopy and active bloom across your farm — position hives and protect flowers",
            headline_sw="Mimea imestawi na maua yanachanua shambani — panga mizinga na linda maua",
            what_bees_are_signaling_en=(
                "Multiple farm blocks show lush green cover and rising bloom activity, ideal for both pollination and honey production."
            ),
            what_bees_are_signaling_sw=(
                "Vipande vingi vya shamba vina kijani kibichi na dalili za kuchanua kwa wingi, mazingira bora kwa uchavushaji na uzalishaji wa asali."
            ),
            why_it_matters_en=(
                "Even hive spacing and zero daytime sprays during bloom maximize both crop fruit set and honey yield."
            ),
            why_it_matters_sw=(
                "Mpangilio mzuri wa mizinga na kutopulizia dawa mchana wakati wa maua huongeza sana mavuno ya matunda na asali."
            ),
            steps_en=[
                "Space strong hives evenly along shaded edges facing morning sun so bees cover the whole farm.",
                "Add empty honey supers early so strong colonies store incoming nectar instead of swarming.",
                "Confirm a spray-free bloom window with everyone working the farm.",
            ],
            steps_sw=[
                "Tawanya mizinga yenye nguvu kando ya shamba mahali penye kivuli ikielekea jua la asubuhi ili nyuki wafikie shamba lote.",
                "Ongeza masanduku matupu ya asali mapema ili koloni zenye nguvu zihifadhi nekta badala ya kugawanyika.",
                "Thibitisha kipindi cha kutopulizia dawa wakati wa maua na wafanyakazi wote wa shamba.",
            ],
            inspection_checklist_en=[
                "Verify every hive stand has ant barriers, afternoon shade, and water within 30 meters.",
                "Check brood frame margins weekly for swarm cells as nectar builds.",
            ],
            inspection_checklist_sw=[
                "Thibitisha kila stendi ya mzinga ina vizuizi vya siafu, kivuli cha mchana, na maji ndani ya mita 30.",
                "Kagua kingo za fremu za kizazi kila wiki kuona seli za kugawanyika nekta inapoongezeka.",
            ],
            do_not_do_en=[
                "Do NOT spray insecticides on open blooms while bees are foraging.",
                "Do NOT destroy smooth supersedure queen cells on the flat face of the comb during routine checks.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa za wadudu kwenye maua yaliyo wazi nyuki wanapokusanya chakula.",
                "USIVUNJE seli laini za kubadilisha malkia zilizoko katikati ya uso wa sega wakati wa ukaguzi.",
            ],
            confidence_plain_en=(
                "Based on clear farm-block satellite readings; verify bloom timing on site."
            ),
            confidence_plain_sw=(
                "Kulingana na vipimo safi vya satelaiti vya shamba; thibitisha muda wa kuchanua shambani."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    return _make_playbook(
        playbook_id="pb_polygon_optimal_healthy",
        signal_code="polygon_optimal_canopy",
        category="healthy",
        urgency_tier="routine_clear",
        headline_en="Healthy crop canopy across your farm — good site for routine hive care",
        headline_sw="Mimea ya shamba lako ina afya njema — eneo zuri kwa utunzaji wa kawaida wa mizinga",
        what_bees_are_signaling_en=(
            "The farm shows healthy green cover and balanced plant moisture across your mapped blocks."
        ),
        what_bees_are_signaling_sw=(
            "Shamba linaonyesha kijani chenye afya na unyevu mzuri wa mimea kwenye vipande vilivyochorwa."
        ),
        why_it_matters_en=(
            "Healthy surroundings support strong colonies and steady nectar readiness ahead of bloom."
        ),
        why_it_matters_sw=(
            "Mazingira yenye afya husaidia koloni imara na maandalizi mazuri ya nekta kabla ya maua kuchanua."
        ),
        steps_en=[
            "Maintain shaded hive drop points, ant traps, and clean water stations.",
            "Re-check the farm map weekly to spot upcoming bloom surges early.",
        ],
        steps_sw=[
            "Tunza maeneo yenye kivuli ya mizinga, vizuizi vya siafu, na vituo vya maji safi.",
            "Kagua ramani ya shamba kila wiki ili kugundua mapema msimu wa maua unaokaribia.",
        ],
        inspection_checklist_en=[
            "Confirm steady bee foraging at hive entrances.",
            "Check honey super space before peak flowering.",
        ],
        inspection_checklist_sw=[
            "Thibitisha nyuki wanatafuta chakula vizuri mlangoni.",
            "Angalia nafasi ya masanduku ya asali kabla ya kilele cha maua.",
        ],
        do_not_do_en=[
            "Do NOT apply daytime sprays once flowers begin opening.",
        ],
        do_not_do_sw=[
            "USIPULIZIE dawa mchana mara maua yanapoanza kuchanua.",
        ],
        confidence_plain_en=(
            "Based on clear farm-block satellite readings; no hive sensors are connected."
        ),
        confidence_plain_sw=(
            "Kulingana na vipimo safi vya satelaiti vya shamba; hakuna sensa za mzinga zilizounganishwa."
        ),
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 6. Colony Watchdog Alert Playbook (`/api/v1/watchdog/evaluate`)
# ---------------------------------------------------------------------------


def build_watchdog_alert_playbook(
    alert_type: str,
    *,
    hive_name: str = "Primary Hive",
    severity: str = "medium",
    metrics: Optional[Dict[str, Any]] = None,
    sensors_connected: bool = False,
    queen_cell_type: Optional[str] = None,
    suppressed_queen_confirmed_7d: bool = False,
    active_queen_cells_5d: int = 0,
) -> Dict[str, Any]:
    """Build a canonical bilingual playbook for a single watchdog alert or healthy colony state."""
    atype = str(alert_type or "healthy").strip().lower()
    m = dict(metrics or {})
    hive_en = _clean_hive_label(hive_name)
    hive_sw = sanitize_farmer_copy(hive_name) if hive_name else "mzinga wako"
    qc_type = str(queen_cell_type or m.get("queen_cell_type") or "").strip().lower()

    tech: Dict[str, Any] = {
        "alert_type": atype,
        "severity": severity,
        "hive_name": hive_name,
        "metrics": m,
        "queen_cell_type": qc_type or None,
        "suppressed_queen_confirmed_7d": bool(suppressed_queen_confirmed_7d),
        "active_queen_cells_5d": int(active_queen_cells_5d or 0),
    }

    sensor_note_en = (
        "Based on live hive readings and colony history — confirm inside the hive when inspecting."
        if sensors_connected
        else "Based on your recorded field observations and weather — no live hive hardware sensors are connected."
    )
    sensor_note_sw = (
        "Kulingana na vipimo hai vya mzinga na historia ya koloni — thibitisha ndani ya mzinga unapokagua."
        if sensors_connected
        else "Kulingana na kumbukumbu zako za shambani na hali ya hewa — hakuna sensa za mzinga zilizounganishwa."
    )

    if atype in ("swarming_risk", "swarm_reproductive", "swarm_urgent", "cast_swarm_alert"):
        qc_mention_en = (
            f" ({active_queen_cells_5d} queen cell(s) were also logged in the past 5 days)"
            if active_queen_cells_5d > 0
            else ""
        )
        qc_mention_sw = (
            f" (seli {active_queen_cells_5d} za malkia pia zilirekodiwa ndani ya siku 5 zilizopita)"
            if active_queen_cells_5d > 0
            else ""
        )
        return _make_playbook(
            playbook_id="pb_watchdog_swarming",
            signal_code="swarming_risk",
            category="swarm",
            urgency_tier="act_now_24h",
            headline_en=f"{hive_en} is preparing to swarm — inspect queen cells and give space today",
            headline_sw=f"{hive_sw} inajiandaa kugawanyika (swarming) — kagua seli za malkia na ongeza nafasi leo",
            what_bees_are_signaling_en=(
                f"Excited swarming buzz or queen piping{qc_mention_en} signals a crowded, strong colony getting ready to divide."
            ),
            what_bees_are_signaling_sw=(
                f"Sauti kali za kugawanyika au mlio wa malkia{qc_mention_sw} zinaonyesha koloni yenye nguvu iliyosongamana ikijiandaa kugawanyika."
            ),
            why_it_matters_en=(
                "Acting within 24 hours lets you capture a healthy split instead of losing half your bees and honey crop."
            ),
            why_it_matters_sw=(
                "Kuchukua hatua ndani ya saa 24 kunakuwezesha kupata koloni mpya badala ya kupoteza nusu ya nyuki na mavuno ya asali."
            ),
            steps_en=[
                "Inspect the bottom and outer margins of brood frames early morning (06:30–09:00) for peanut-shaped swarm queen cells.",
                "Add an empty super box immediately if the brood nest is crowded with bees and nectar.",
                "If charged swarm cells line the frame margins, make a controlled split into a prepared hive box.",
                "Check afternoon shade and ventilation so the crowded box stays cool.",
            ],
            steps_sw=[
                "Kagua kingo za chini na pembeni mwa fremu za kizazi mapema asubuhi (06:30–09:00) kutafuta seli za malkia za kugawanyika.",
                "Ongeza sanduku la juu (super) mara moja iwapo kizazi kimesongamana na nyuki na nekta.",
                "Ukiona seli za kugawanyika pembezoni mwa fremu, gawa koloni kwa mpangilio kwenda mzinga mpya ulioandaliwa.",
                "Kagua kivuli cha mchana na mzunguko wa hewa ili mzinga uliyosongamana usipate joto kali.",
            ],
            inspection_checklist_en=[
                "Check bottom bars and outer frame margins for hanging swarm queen cells.",
                "Confirm whether the queen is still laying fresh eggs.",
                "Count frames of capped brood and food to plan a balanced split.",
            ],
            inspection_checklist_sw=[
                "Kagua kingo za chini na pembeni mwa fremu kuona seli za kugawanyika zinazoning'inia.",
                "Thibitisha kama malkia bado anataga mayai mapya.",
                "Hesabu fremu za kizazi kilichofungwa na chakula kupanga mgawanyo sawa.",
            ],
            do_not_do_en=[
                "Do NOT destroy smooth supersedure or emergency queen cells on the flat middle face of the comb — those cells replace a failing queen.",
                "Do NOT leave a crowded brood nest unsplit once capped swarm cells are present.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli laini za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega — seli hizo humzalisha malkia mpya badala ya aliyechoka.",
                "USIIACHE koloni yenye msongamano bila kuigawa mara seli za kugawanyika zikifungwa.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype in ("absconding_risk", "abscond_stress", "dearth_absconding_risk", "disturbance_urgent", "weight_drop"):
        drop_kg = _finite_float(m.get("drop_kg"))
        drop_en = f" (about {drop_kg:.1f} kg drop)" if drop_kg is not None and drop_kg > 0 else ""
        drop_sw = f" (kupungua takriban kilo {drop_kg:.1f})" if drop_kg is not None and drop_kg > 0 else ""
        return _make_playbook(
            playbook_id="pb_watchdog_absconding",
            signal_code=atype,
            category="absconding",
            urgency_tier="act_now_24h",
            headline_en=f"High risk of {hive_en} absconding — fix ants, heat, water, or hunger today (DO NOT split)",
            headline_sw=f"Hatari kubwa ya {hive_sw} kuhama — tatua siafu, joto, maji, au njaa leo (USIGAWE)",
            what_bees_are_signaling_en=(
                f"Sudden hive weight loss{drop_en} or unstable brood warmth signals acute stress — such as ant raids, robbing, overheating, or empty food stores — that can push the whole colony to leave."
            ),
            what_bees_are_signaling_sw=(
                f"Kupungua ghafla kwa uzito wa mzinga{drop_sw} au kuyumba kwa joto la kizazi kunaonyesha msongo mkali — kama siafu, uporaji, joto kali, au njaa — unaoweza kufanya koloni nzima ihame."
            ),
            why_it_matters_en=(
                "East African honeybees quickly abandon stressed hives; fixing the stressor today can save the entire colony."
            ),
            why_it_matters_sw=(
                "Nyuki wa Afrika Mashariki huacha haraka mzinga wenye msongo; kutatua chanzo leo kunaweza kuokoa koloni nzima."
            ),
            steps_en=[
                "Inspect hive stand legs and entrance immediately for safari/sugar ants, beetles, or honey badger disturbance and refresh oil/grease traps.",
                "Add afternoon shade and place clean shaded water with landing sticks within 30 meters.",
                "Check honey and pollen frames gently; if stores are empty, feed 1:1 sugar syrup inside the hive at dusk.",
                "Narrow the entrance to 1–2 bee widths if you see robber bees fighting at the doorway.",
            ],
            steps_sw=[
                "Kagua miguu ya stendi na mlango mara moja kuona siafu, mende wadogo, au wanyama wavamizi na weka upya mafuta/grisi ya kuzuia.",
                "Ongeza kivuli cha mchana na weka maji safi yenye kivuli na vijiti vya kutua ndani ya mita 30.",
                "Kagua fremu za asali na chavua kwa upole; kama chakula kimeisha, lisha maji ya sukari (1:1) ndani ya mzinga jioni.",
                "Punguza mlango hadi upana wa nyuki 1–2 iwapo unaona nyuki waporaji wakipigana mlangoni.",
            ],
            inspection_checklist_en=[
                "Check stand feet, ground, and nearby grass for ant bridges touching the hive.",
                "Check comb stores for capped honey and stored pollen.",
                "Check inside bottom board for wax moth, beetles, or fighting robber bees.",
            ],
            inspection_checklist_sw=[
                "Kagua miguu ya stendi, ardhi, na nyasi zinazogusa mzinga kuona njia za siafu.",
                "Kagua masega kuona akiba ya asali iliyofungwa na chavua.",
                "Kagua sakafu ya mzinga kuona nondo wa nta, mende, au nyuki waporaji.",
            ],
            do_not_do_en=[
                "Do NOT split the colony — splitting a stressed hive weakens the bees and causes complete absconding.",
                "Do NOT harvest honey or leave sugar syrup spilled outside the hive.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni — kugawa mzinga wenye msongo hudhoofisha nyuki na kuwafanya wahame kabisa.",
                "USIVUNE asali wala kumwaga maji ya sukari nje ya mzinga.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype == "brood_chilling":
        b_temp = _finite_float(m.get("brood_temp_c"))
        temp_en = f" ({b_temp:.1f}°C)" if b_temp is not None else ""
        return _make_playbook(
            playbook_id="pb_watchdog_brood_chilling",
            signal_code="brood_chilling",
            category="brood_thermal",
            urgency_tier="act_now_24h",
            headline_en=f"Brood nest is getting too cold{temp_en} in {hive_en} — block drafts today",
            headline_sw=f"Kizazi kinapata baridi sana{temp_en} katika {hive_sw} — zuia upepo wa baridi leo",
            what_bees_are_signaling_en=(
                "Brood warmth fell below the safe range bees need to keep eggs and larvae alive."
            ),
            what_bees_are_signaling_sw=(
                "Joto la kizazi limeshuka chini ya kiwango salama ambacho nyuki wanahitaji ili mayai na mabuu yaishi."
            ),
            why_it_matters_en=(
                "Chilled brood dies quickly, slows colony recovery, and opens the door to fungal brood disease."
            ),
            why_it_matters_sw=(
                "Kizazi kikishikwa na baridi hufa haraka, huchelewesha koloni kuimarika, na hualika magonjwa ya fangasi ya kizazi."
            ),
            steps_en=[
                "Narrow the hive entrance immediately to stop cold drafts from hitting the brood nest.",
                "Remove empty upper boxes so bees only heat the frames they actively cover.",
                "Check the roof and walls for rainwater leaks and keep the hive dry.",
                "Check bee population on the next warm morning to confirm no sudden adult bee loss.",
            ],
            steps_sw=[
                "Punguza mlango wa mzinga mara moja kuzuia upepo wa baridi kuingia kwenye kizazi.",
                "Ondoa masanduku matupu ya juu ili nyuki wapate joto kwenye fremu wanazozifunika tu.",
                "Kagua paa na kuta za mzinga kuona kama maji ya mvua yanavuja na uweke mzinga mkavu.",
                "Kagua idadi ya nyuki wakubwa asubuhi yenye joto kuthibitisha hakuna vifo vya ghafla.",
            ],
            inspection_checklist_en=[
                "Check hive lid for leaks or gaps letting in rain and wind.",
                "Check entrance for dead bees that could signal spray poisoning or starvation.",
            ],
            inspection_checklist_sw=[
                "Kagua mfuniko wa mzinga kuona uvujaji wa mvua au mianya ya upepo.",
                "Angalia mlangoni kuona kama kuna nyuki waliokufa kutokana na sumu au njaa.",
            ],
            do_not_do_en=[
                "Do NOT open the brood nest in cold, wet, or windy weather.",
                "Do NOT add extra empty supers or split a chilled colony.",
            ],
            do_not_do_sw=[
                "USIFUNGUE kizazi wakati wa baridi, mvua, au upepo mkali.",
                "USIONGEZE masanduku matupu wala kugawa koloni iliyoshikwa na baridi.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype in ("queenless_risk", "queen_cells"):
        is_face_cell = qc_type == "supersedure_or_emergency_face"
        if atype == "queen_cells" and not is_face_cell:
            return _make_playbook(
                playbook_id="pb_watchdog_queen_cells",
                signal_code="queen_cells",
                category="swarm" if qc_type == "swarm_margin" else "queen_health",
                urgency_tier="act_now_24h",
                headline_en=f"Queen cells spotted in {hive_en} — check cell location before acting",
                headline_sw=f"Seli za malkia zimeonekana katika {hive_sw} — angalia mahali zilipo kabla ya hatua",
                what_bees_are_signaling_en=(
                    "Queen cells tell you whether the colony is preparing to swarm (cells along bottom/outer frame margins) or replacing a failing queen (smooth cells on the middle face of the comb)."
                ),
                what_bees_are_signaling_sw=(
                    "Seli za malkia zinaonyesha kama koloni inajiandaa kugawanyika (seli pembezoni/chini ya fremu) au inabadilisha malkia aliyechoka (seli katikati ya uso wa sega)."
                ),
                why_it_matters_en=(
                    "Treating supersedure cells like swarm cells by scraping them off can leave the colony hopelessly queenless."
                ),
                why_it_matters_sw=(
                    "Kuharibu seli za kubadilisha malkia ukidhani ni seli za kugawanyika kunaweza kuacha koloni bila malkia kabisa."
                ),
                steps_en=[
                    "Check where the cells sit: multiple peanut-shaped cells on bottom/side edges mean swarming — add space or split the hive.",
                    "If 1–3 smooth cells sit on the flat middle face of the comb, leave them completely untouched so the colony can raise its replacement queen.",
                    "Re-inspect in 3–5 days to check progress and avoid shaking frames that hold queen cells.",
                ],
                steps_sw=[
                    "Angalia mahali seli zilipo: seli nyingi za umbo la karanga chini au pembeni mwa fremu zinamaanisha kugawanyika — ongeza nafasi au gawa mzinga.",
                    "Iwapo seli 1–3 laini ziko katikati ya uso wa sega, ziache kabisa bila kuzigusa ili koloni izalishe malkia mpya.",
                    "Kagua tena baada ya siku 3–5 na epuka kutikisa fremu zenye seli za malkia.",
                ],
                inspection_checklist_en=[
                    "Note whether cells are on bottom margins (swarm) or middle comb face (supersedure/emergency).",
                    "Check if fresh single eggs and the current queen are still present.",
                ],
                inspection_checklist_sw=[
                    "Angalia kama seli ziko chini pembezoni (kugawanyika) au katikati ya sega (kubadilisha malkia/dharura).",
                    "Kagua kama bado kuna mayai mapya na malkia wa sasa.",
                ],
                do_not_do_en=[
                    "Do NOT destroy smooth supersedure or emergency queen cells located on the flat middle face of the comb.",
                    "Do NOT shake frames carrying queen cells — shaking can injure the developing virgin queen.",
                ],
                do_not_do_sw=[
                    "USIVUNJE seli laini za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega.",
                    "USITIKISE fremu zenye seli za malkia — kutikisa kunaweza kumjeruhi malkia anayekua ndani.",
                ],
                confidence_plain_en=sensor_note_en,
                confidence_plain_sw=sensor_note_sw,
                sensors_connected=sensors_connected,
                technical_details=tech,
            )

        return _make_playbook(
            playbook_id="pb_watchdog_queenless",
            signal_code=atype,
            category="queen_health",
            urgency_tier="inspect_48h",
            headline_en=f"Check queen health in {hive_en} within 48 hours",
            headline_sw=f"Kagua afya ya malkia katika {hive_sw} ndani ya saa 48",
            what_bees_are_signaling_en=(
                "The colony is roaring in a queenless pattern with no recent sighting of a laying queen."
                if atype == "queenless_risk"
                else "Emergency or supersedure queen cells on the flat face of the comb show the bees are urgently raising a replacement queen."
            ),
            what_bees_are_signaling_sw=(
                "Koloni inatoa sauti ya ukosefu wa malkia bila uthibitisho wa hivi karibuni wa malkia anayetaga."
                if atype == "queenless_risk"
                else "Seli za dharura au za kubadilisha malkia katikati ya uso wa sega zinaonyesha nyuki wanalea malkia mpya kwa haraka."
            ),
            why_it_matters_en=(
                "Confirming fresh eggs or protecting developing emergency queen cells keeps the colony from collapsing."
            ),
            why_it_matters_sw=(
                "Kuthibitisha mayai mapya au kulinda seli za dharura za malkia huzuia koloni kudhoofika na kufa."
            ),
            steps_en=[
                "Inspect central brood frames early morning (06:30–09:00) for tiny single upright eggs.",
                "If smooth emergency or supersedure queen cells exist on the middle face of the comb, close the hive gently and let them hatch.",
                "If neither eggs nor queen cells exist, add one frame of fresh eggs and young larvae from a strong healthy colony.",
            ],
            steps_sw=[
                "Kagua fremu za katikati mapema asubuhi (06:30–09:00) kutafuta mayai madogo yaliyosimama moja moja.",
                "Iwapo kuna seli za dharura au za kubadilisha malkia katikati ya uso wa sega, funga mzinga kwa upole na uziache ziangue.",
                "Iwapo hakuna mayai wala seli za malkia, weka fremu moja ya mayai mapya na mabuu machanga kutoka mzinga wenye nguvu.",
            ],
            inspection_checklist_en=[
                "Look for single upright white eggs at the base of central brood cells.",
                "Look for smooth queen cells on the flat middle face of the comb.",
                "Log whether you saw the queen so false alarms stay quiet for 7 days.",
            ],
            inspection_checklist_sw=[
                "Tafuta mayai meupe yaliyosimama moja moja chini ya seli za kizazi za katikati.",
                "Tazama seli laini za malkia katikati ya uso wa sega.",
                "Rekodi iwapo umemwona malkia ili taarifa zisijirudie kwa siku 7.",
            ],
            do_not_do_en=[
                "Do NOT destroy emergency or supersedure queen cells on the flat middle face of the comb.",
                "Do NOT split a colony that may be missing its queen.",
            ],
            do_not_do_sw=[
                "USIVUNJE seli za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega.",
                "USIGAWE koloni inayoshukiwa kukosa malkia.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype in ("varroa_elevated", "varroa_action"):
        rate = _finite_float(m.get("varroa_mites_per_100"))
        rate_en = f" ({rate:.1f} mites per 100 bees)" if rate is not None else ""
        rate_sw = f" (kupe {rate:.1f} kwa kila nyuki 100)" if rate is not None else ""
        return _make_playbook(
            playbook_id="pb_watchdog_varroa",
            signal_code="varroa_elevated",
            category="varroa_pests",
            urgency_tier="inspect_48h",
            headline_en=f"Elevated Varroa mite warning on {hive_en}{rate_en} — run a 300-bee wash to confirm",
            headline_sw=f"Tahadhari ya kupe wa Varroa kwenye {hive_sw}{rate_sw} — pima nyuki 300 kuthibitisha",
            what_bees_are_signaling_en=(
                "Comb screening or recent hive history indicates Varroa mites may be rising above the safe treatment threshold."
            ),
            what_bees_are_signaling_sw=(
                "Uchunguzi wa picha ya sega au historia ya mzinga unaonyesha kupe wa Varroa huenda wameongezeka juu ya kiwango salama."
            ),
            why_it_matters_en=(
                "High Varroa loads spread wing-deforming viruses, weaken young bees, and can collapse a colony if left untreated."
            ),
            why_it_matters_sw=(
                "Kiwango kikubwa cha kupe wa Varroa hueneza virusi vinavyoharibu mabawa, hudhoofisha nyuki wachanga, na huweza kuua koloni."
            ),
            steps_en=[
                "Confirm mite load physically using a 300-bee soapy-water or alcohol wash (or powdered-sugar roll) from a brood frame.",
                "If the confirmed count is 3 or more mites per 100 bees, apply an approved treatment according to label directions across the apiary.",
                "Follow up with a fresh comb photo and mite check 14 days after treatment to verify recovery.",
            ],
            steps_sw=[
                "Thibitisha kiwango cha kupe kwa kipimo cha nyuki 300 kwa maji ya sabuni au pombe (au sukari ya unga) kutoka fremu ya kizazi.",
                "Iwapo kipimo kitathibitisha kupe 3 au zaidi kwa nyuki 100, tumia tiba iliyoidhinishwa kulingana na maelekezo kwenye mizinga yote ya apiari.",
                "Piga picha mpya ya sega na pima tena siku 14 baada ya matibabu ili kuthibitisha koloni imepona.",
            ],
            inspection_checklist_en=[
                "Check nurse bees and open drone brood for small reddish-brown mites.",
                "Look for bees with crumpled wings or spotty brood pattern.",
                "Check whether honey supers are currently on the hive before choosing a treatment.",
            ],
            inspection_checklist_sw=[
                "Kagua nyuki walezi na kizazi cha madume kuona kupe wadogo wa rangi ya kahawia.",
                "Tazama kama kuna nyuki wenye mabawa yaliyojikunja au kizazi chenye mapengo.",
                "Angalia kama masanduku ya asali yako juu ya mzinga kabla ya kuchagua dawa.",
            ],
            do_not_do_en=[
                "Do NOT apply chemical miticides while honey supers for human harvest are on the hive.",
                "Do NOT dose chemical treatments from a single screening photo alone without doing a 300-bee wash first.",
            ],
            do_not_do_sw=[
                "USITUMIE dawa za kemikali za kupe wakati masanduku ya asali ya kuvuna yako juu ya mzinga.",
                "USIPIME kipimo cha dawa za kemikali kwa picha moja pekee bila kufanya kipimo cha nyuki 300 kwanza.",
            ],
            confidence_plain_en=(
                "Screening alert only — always confirm Varroa treatment decisions with a 300-bee wash."
            ),
            confidence_plain_sw=(
                "Hii ni tahadhari ya uchunguzi wa awali pekee — thibitisha maamuzi ya tiba ya Varroa kwa kipimo cha nyuki 300."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype == "ant_intrusion":
        return _make_playbook(
            playbook_id="pb_watchdog_ants",
            signal_code="ant_intrusion",
            category="varroa_pests",
            urgency_tier="act_now_24h",
            headline_en=f"Ant attack risk at {hive_en} — clear stand legs and refresh barriers today",
            headline_sw=f"Hatari ya uvamizi wa siafu katika {hive_sw} — safisha miguu ya stendi na weka vizuizi leo",
            what_bees_are_signaling_en=(
                "Ants are climbing onto the stand or disturbing the entrance, stressing guard bees."
            ),
            what_bees_are_signaling_sw=(
                "Siafu au sisimizi wanapanda stendi au kusumbua mlango wa mzinga na kuwapa msongo nyuki walinzi."
            ),
            why_it_matters_en=(
                "Safari ants can wipe out brood and drive a colony to abscond in a single night."
            ),
            why_it_matters_sw=(
                "Siafu wanaweza kuharibu kizazi na kuwafanya nyuki wahame ndani ya usiku mmoja tu."
            ),
            steps_en=[
                "Brush ants off the hive stand legs and clear all grass, weeds, and tree branches touching the box.",
                "Place stand feet in clean oil/water tins or apply fresh grease bands around each leg.",
                "Sprinkle wood ash around the base of the stand as an extra dry barrier.",
            ],
            steps_sw=[
                "Futa siafu kutoka miguu ya stendi na kata nyasi, magugu, na matawi yote yanayogusa mzinga.",
                "Weka miguu ya stendi kwenye makopo yenye mafuta au paka grisi mpya kuzunguka kila mguu.",
                "Nyunyiza majivu ya kuni kuzunguka msingi wa stendi kama kizuizi cha ziada.",
            ],
            inspection_checklist_en=[
                "Inspect under the hive lid and bottom board for hidden ant trails.",
                "Check that no wire, rope, or branch bridges over the grease trap.",
            ],
            inspection_checklist_sw=[
                "Kagua chini ya mfuniko na sakafu ya mzinga kuona njia za siafu zilizojificha.",
                "Hakikisha hakuna waya, kamba, au tawi linalowavusha siafu juu ya kizuizi cha grisi.",
            ],
            do_not_do_en=[
                "Do NOT spray household insecticides near the hive — sprays kill honeybees too.",
                "Do NOT split a hive recovering from an ant attack.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa za wadudu za nyumbani karibu na mzinga — sumu hiyo huua nyuki pia.",
                "USIGAWE koloni inayopona kutokana na uvamizi wa siafu.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype in ("disease_air", "chalkbrood", "chalkbrood_alert", "nosema", "nosema_alert", "hive_air_damp"):
        return _make_playbook(
            playbook_id="pb_watchdog_disease_air",
            signal_code=atype,
            category="disease_air",
            urgency_tier="inspect_48h",
            headline_en=f"Damp hive air or brood disease warning in {hive_en} — improve drainage and inspect comb",
            headline_sw=f"Unyevu mwingi ndani ya mzinga au tahadhari ya ugonjwa wa kizazi katika {hive_sw} — kagua sega",
            what_bees_are_signaling_en=(
                "High internal dampness or unusual brood-nest air signals conditions where chalkbrood fungus or gut disease can spread."
            ),
            what_bees_are_signaling_sw=(
                "Unyevu mwingi ndani ya mzinga au harufu isiyo ya kawaida ya hewa ya kizazi inaonyesha mazingira yanayoweza kueneza fangasi wa kizazi au ugonjwa wa tumbo la nyuki."
            ),
            why_it_matters_en=(
                "Damp, chilly brood frames weaken emerging bees and cut colony population ahead of honey flow."
            ),
            why_it_matters_sw=(
                "Fremu za kizazi zenye unyevu na baridi hudhoofisha nyuki wapya na kupunguza nguvu ya koloni kabla ya msimu wa asali."
            ),
            steps_en=[
                "Tilt the hive slightly forward (about 1–2 cm) so condensation and rainwater drain out the entrance.",
                "Check the roof for leaks, clear bottom-board debris, and ensure dry upper airflow without cold drafts.",
                "Inspect brood cells for white/grey chalky mummies or dark dysentery streaks at the entrance.",
                "Call your local extension officer if you see sunken perforated cappings or foul-smelling ropy larvae.",
            ],
            steps_sw=[
                "Inamisha mzinga kidogo kuelekea mbele (sm 1–2) ili maji ya mvua na umande yatiririke nje kupitia mlango.",
                "Kagua paa kuona uvujaji, safisha uchafu kwenye sakafu ya mzinga, na boresha hewa kavu ya juu bila upepo wa baridi.",
                "Kagua seli za kizazi kuona mabuu makavu meupe/kijivu (chalkbrood) au madoa ya kuhara mlangoni.",
                "Wasiliana na afisa ugani iwapo utaona vifuniko vya seli vilivyobonyea au mabuu yanayonuka vibaya.",
            ],
            inspection_checklist_en=[
                "Check bottom board for white/grey mummified larvae.",
                "Check entrance board for brown-yellow spotting (dysentery sign).",
                "Check roof cover and hive stand drainage.",
            ],
            inspection_checklist_sw=[
                "Kagua sakafu ya mzinga kuona mabuu makavu meupe au kijivu.",
                "Kagua ubao wa mlangoni kuona madoa ya kahawia/njano (dalili ya kuhara).",
                "Kagua paa na mifereji ya maji chini ya stendi ya mzinga.",
            ],
            do_not_do_en=[
                "Do NOT move brood frames from a sick hive into a healthy hive.",
                "Do NOT harvest watery, unripe honey during damp weather.",
            ],
            do_not_do_sw=[
                "USIHAMISHE fremu za kizazi kutoka mzinga mgonjwa kwenda mzinga wenye afya.",
                "USIVUNE asali mbichi yenye maji mengi wakati wa hali ya unyevu.",
            ],
            confidence_plain_en=(
                "Screening alert only — confirm serious brood diseases with a physical check or field officer."
            ),
            confidence_plain_sw=(
                "Tahadhari ya uchunguzi wa awali pekee — thibitisha magonjwa makubwa ya kizazi kwa ukaguzi wa macho au afisa ugani."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if atype in ("weather_forage_conflict", "weather_spray", "spray_risk"):
        rain_mm = _finite_float(m.get("rain_mm"))
        heavy_rain = rain_mm is not None and rain_mm >= 15.0
        planned_harvest = str(m.get("planned_harvest_date") or "").strip()
        is_weather_spray = heavy_rain or atype in ("weather_spray", "spray_risk")

        if is_weather_spray:
            return _make_playbook(
                playbook_id="pb_watchdog_weather_spray",
                signal_code=atype,
                category="weather_spray",
                urgency_tier="inspect_48h",
                headline_en=(
                    f"Heavy rain ahead for {hive_en} — check hive drainage and delay wet honey harvest"
                    if heavy_rain
                    else f"Weather or spray conflict near {hive_en} — protect entrances and harvest timing"
                ),
                headline_sw=(
                    f"Mvua kubwa inakuja kwa {hive_sw} — kagua paa na ahirisha uvunaji wa asali yenye unyevu"
                    if heavy_rain
                    else f"Tahadhari ya hali ya hewa au dawa karibu na {hive_sw} — linda mlango na ratiba ya mavuno"
                ),
                what_bees_are_signaling_en=(
                    f"Heavy rainfall ({rain_mm:.0f} mm) can trap bees indoors, soak hive lids, and raise honey moisture"
                    + (f" right before your planned harvest ({planned_harvest})." if planned_harvest else ".")
                    if heavy_rain and rain_mm is not None
                    else "Local weather or nearby crop spraying creates unsafe foraging or harvest conditions."
                ),
                what_bees_are_signaling_sw=(
                    f"Mvua kubwa ({rain_mm:.0f} mm) inaweza kuzuia nyuki kutoka nje, kulowesha mifuniko, na kuongeza unyevu wa asali"
                    + (f" kabla tu ya tarehe ya mavuno ({planned_harvest})." if planned_harvest else ".")
                    if heavy_rain and rain_mm is not None
                    else "Hali ya hewa au upuliziaji wa dawa jirani unaleta hatari kwa nyuki au ubora wa mavuno."
                ),
                why_it_matters_en=(
                    "Harvesting honey during heavy rain causes high moisture (>18.5%) that ferments in jars, and leaking roofs chill brood."
                ),
                why_it_matters_sw=(
                    "Kuvuna asali wakati wa mvua kubwa huongeza maji (>18.5%) na kufanya asali ichache, na paa zinazovuja huleta baridi kwa kizazi."
                ),
                steps_en=[
                    "Check hive lids, stones/straps on roofs, and slight forward tilt so rainwater drains away.",
                    "Delay honey extraction until dry sunny weather returns and honey moisture is below 18.5%.",
                    "If nearby farms are spraying, ask growers to spray only after dusk when bees are inside the hive.",
                ],
                steps_sw=[
                    "Kagua mifuniko ya mizinga, mawe au kamba za paa, na mwinamo mdogo wa mbele ili maji ya mvua yatiririke nje.",
                    "Ahirisha uvunaji wa asali hadi hali kavu ya jua irudi na unyevu wa asali uwe chini ya 18.5%.",
                    "Iwapo mashamba jirani yanapulizia dawa, waombe wakulima wapulizie jioni baada ya nyuki kuingia ndani.",
                ],
                inspection_checklist_en=[
                    "Check roof iron sheets and seals for rainwater leaks.",
                    "Check ground around stands for standing puddles or ant migration.",
                ],
                inspection_checklist_sw=[
                    "Kagua mabati ya paa na viungio kuona kama mvua inavuja.",
                    "Angalia ardhi chini ya stendi kuona madimbwi au siafu wanaohamia juu.",
                ],
                do_not_do_en=[
                    "Do NOT open brood nests or extract honey during heavy rain.",
                    "Do NOT leave hives unshaded or unstrapped in storm winds.",
                ],
                do_not_do_sw=[
                    "USIFUNGUE kizazi wala kuvuna asali wakati wa mvua kubwa.",
                    "USIACHE mizinga bila kufunga paa wakati wa upepo wa dhoruba.",
                ],
                confidence_plain_en=sensor_note_en,
                confidence_plain_sw=sensor_note_sw,
                sensors_connected=sensors_connected,
                technical_details=tech,
            )

        # Dry spell / forage dearth conflict
        return _make_playbook(
            playbook_id="pb_watchdog_forage_dearth",
            signal_code="weather_forage_dearth",
            category="forage_drought",
            urgency_tier="inspect_48h",
            headline_en=f"Dry spell and low blooms around {hive_en} — provide water and check honey reserves",
            headline_sw=f"Ukame na uhaba wa maua karibu na {hive_sw} — weka maji na kagua akiba ya asali",
            what_bees_are_signaling_en=(
                "Extended dry weather and low plant vigor mean bees are bringing in less nectar than they eat."
            ),
            what_bees_are_signaling_sw=(
                "Ukame wa muda mrefu na mimea hafifu vinamaanisha nyuki wanaleta nekta kidogo kuliko wanayotumia."
            ),
            why_it_matters_en=(
                "Supporting hives with shaded water and timely feeding prevents starvation, robbing, and absconding."
            ),
            why_it_matters_sw=(
                "Kusaidia mizinga kwa maji yenye kivuli na kulisha kwa wakati huzuia njaa, uporaji, na koloni kuhama."
            ),
            steps_en=[
                "Keep shaded water stations with floating sticks within 30 meters of the hives.",
                "Inspect food stores within 48 hours; feed 1:1 sugar syrup inside the hive at dusk if honey frames are empty.",
                "Reduce entrances on smaller colonies to block robber bees.",
            ],
            steps_sw=[
                "Weka vituo vya maji yenye kivuli na vijiti vya kutua ndani ya mita 30 kutoka mizinga.",
                "Kagua akiba ya chakula ndani ya saa 48; lisha maji ya sukari (1:1) ndani ya mzinga jioni iwapo fremu za asali ni tupu.",
                "Punguza milango ya koloni ndogo kuzuia nyuki waporaji.",
            ],
            inspection_checklist_en=[
                "Check outer frames for capped honey and pollen.",
                "Verify ant barriers and afternoon shade.",
            ],
            inspection_checklist_sw=[
                "Kagua fremu za pembeni kuona asali iliyofungwa na chavua.",
                "Hakikisha vizuizi vya siafu na kivuli cha mchana vipo sawa.",
            ],
            do_not_do_en=[
                "Do NOT split colonies or over-harvest honey during a dry dearth.",
                "Do NOT spill sugar syrup outside the hive.",
            ],
            do_not_do_sw=[
                "USIGAWE koloni wala kuvuna asali yote wakati wa ukame wa malisho.",
                "USIMWAGE maji ya sukari nje ya mzinga.",
            ],
            confidence_plain_en=sensor_note_en,
            confidence_plain_sw=sensor_note_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # Default: healthy / all clear
    return _make_playbook(
        playbook_id="pb_watchdog_healthy",
        signal_code="healthy",
        category="healthy",
        urgency_tier="routine_clear",
        headline_en=f"No urgent alerts for {hive_en} — continue routine checks",
        headline_sw=f"Hakuna tahadhari ya dharura kwa {hive_sw} — endelea na ukaguzi wa kawaida",
        what_bees_are_signaling_en=(
            f"All checked signs for {hive_en} look calm and steady right now."
            + (
                " Because you confirmed seeing the queen recently, false queenless alarms are paused."
                if suppressed_queen_confirmed_7d
                else ""
            )
        ),
        what_bees_are_signaling_sw=(
            f"Dalili zote zilizokaguliwa kwa {hive_sw} zinaonekana tulivu na imara kwa sasa."
            + (
                " Kwa kuwa ulithibitisha kumwona malkia hivi karibuni, tahadhari za uwongo za kukosa malkia zimezimwa."
                if suppressed_queen_confirmed_7d
                else ""
            )
        ),
        why_it_matters_en=(
            "Leaving calm colonies undisturbed helps bees conserve brood heat and store more honey."
        ),
        why_it_matters_sw=(
            "Kuacha koloni tulivu bila usumbufu huwasaidia nyuki kuhifadhi joto la kizazi na kutengeneza asali zaidi."
        ),
        steps_en=[
            "Keep up your routine 7–14 day early-morning inspections.",
            "Keep shaded water floats within 30 meters and check ant traps weekly.",
        ],
        steps_sw=[
            "Endelea na ukaguzi wako wa kawaida wa asubuhi kila siku 7–14.",
            "Weka maji safi yenye kivuli ndani ya mita 30 na kagua vizuizi vya siafu kila wiki.",
        ],
        inspection_checklist_en=[
            "Watch entrance traffic for steady pollen collection.",
            "Check hive stand ant barriers and roof shade.",
        ],
        inspection_checklist_sw=[
            "Angalia mlangoni kuona nyuki wakiingiza chavua kwa utulivu.",
            "Kagua vizuizi vya siafu kwenye stendi na kivuli cha paa.",
        ],
        do_not_do_en=[
            "Do NOT open the brood nest unnecessarily during cold, rainy, or windy weather.",
        ],
        do_not_do_sw=[
            "USIFUNGUE kizazi bila ulazima wakati wa baridi, mvua, au upepo mkali.",
        ],
        confidence_plain_en=sensor_note_en,
        confidence_plain_sw=sensor_note_sw,
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


def select_top_watchdog_playbook(
    alerts: Sequence[Dict[str, Any]],
    *,
    hive_name: str = "Primary Hive",
    sensors_connected: bool = False,
    suppressed_queen_confirmed_7d: bool = False,
    active_queen_cells_5d: int = 0,
) -> Dict[str, Any]:
    """Return the highest-urgency playbook across `alerts`, or the healthy playbook when empty."""
    sev_rank = {"critical": 4, "high": 3, "medium": 2, "low": 1}
    best_pb: Optional[Dict[str, Any]] = None
    best_score: Tuple[int, int] = (-1, -1)

    for al in alerts:
        if not isinstance(al, dict):
            continue
        pb = al.get("action_playbook")
        if not isinstance(pb, dict):
            pb = build_watchdog_alert_playbook(
                str(al.get("alert_type") or "healthy"),
                hive_name=hive_name,
                severity=str(al.get("severity") or "medium"),
                metrics=al.get("metrics") if isinstance(al.get("metrics"), dict) else None,
                sensors_connected=sensors_connected,
                suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
                active_queen_cells_5d=active_queen_cells_5d,
            )
        score = (
            _URGENCY_RANK.get(str(pb.get("urgency_tier") or "routine_clear"), 1),
            sev_rank.get(str(al.get("severity") or "low").lower(), 1),
        )
        if score > best_score:
            best_score = score
            best_pb = pb

    if best_pb is not None:
        return best_pb

    return build_watchdog_alert_playbook(
        "healthy",
        hive_name=hive_name,
        severity="low",
        sensors_connected=sensors_connected,
        suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
        active_queen_cells_5d=active_queen_cells_5d,
    )


# ---------------------------------------------------------------------------
# 7. BeeVision / FrameSense Image Playbook (`POST /api/v1/image/analyze`)
# ---------------------------------------------------------------------------

_VISION_CLASS_ALIASES: Dict[str, str] = {
    "healthy": "healthy",
    "varroa_small_hive_beetles": "varroa_small_hive_beetles",
    "varroa, small hive beetles": "varroa_small_hive_beetles",
    "varroa_visible": "varroa_small_hive_beetles",
    "ant_problems": "ant_problems",
    "ant problems": "ant_problems",
    "ant_intrusion": "ant_problems",
    "few_varroa_hive_beetles": "few_varroa_hive_beetles",
    "few varroa, hive beetles": "few_varroa_hive_beetles",
    "few varrao, hive beetles": "few_varroa_hive_beetles",
    "few_varrao_hive_beetles": "few_varroa_hive_beetles",
    "small_hive_beetle": "few_varroa_hive_beetles",
    "hive_being_robbed": "hive_being_robbed",
    "hive being robbed": "hive_being_robbed",
    "robbing_behavior": "hive_being_robbed",
    "missing_queen": "missing_queen",
    "missing queen": "missing_queen",
    "dwv_visible": "dwv_visible",
    "deformed_wing": "dwv_visible",
    "deformed_wing_virus": "dwv_visible",
    "wax_moth": "wax_moth",
    "brood_anomaly": "brood_anomaly",
    "heat_bearding": "heat_bearding",
}


def build_vision_playbook(
    predicted_class: Optional[str],
    confidence: float = 0.0,
    disease_indicators: Optional[Sequence[Dict[str, Any]]] = None,
    sensors_connected: bool = False,
    technical_details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Build a canonical bilingual (EN + Kiswahili) Beekeeper Action Playbook for
    BeeVision / FrameSense image screening results across all 10 vision classes
    plus honest unavailable/unknown fallback.
    """
    raw_cls = str(predicted_class or "").strip().lower()
    norm_cls = _VISION_CLASS_ALIASES.get(raw_cls, "")
    indicators = [dict(x) for x in (disease_indicators or []) if isinstance(x, dict)]
    conf_en, conf_sw = _confidence_plain(confidence)

    # If predicted_class is missing/unknown, check high-confidence disease_indicators cleanly
    if not norm_cls and indicators:
        for ind in indicators:
            d_name = str(ind.get("disease") or "").strip().lower()
            prob = _finite_float(ind.get("probability")) or 0.0
            sev = str(ind.get("severity") or "").strip().lower()
            if prob < 0.50 and sev not in ("high", "critical"):
                continue
            if "deformed" in d_name or "dwv" in d_name:
                norm_cls = "dwv_visible"
                break
            if "wax" in d_name and "moth" in d_name:
                norm_cls = "wax_moth"
                break
            if "varroa" in d_name:
                norm_cls = "varroa_small_hive_beetles" if sev in ("high", "critical") else "few_varroa_hive_beetles"
                break
            if "ant" in d_name:
                norm_cls = "ant_problems"
                break
            if "rob" in d_name:
                norm_cls = "hive_being_robbed"
                break
            if "queen" in d_name:
                norm_cls = "missing_queen"
                break
            if "brood" in d_name or "chalk" in d_name or "foul" in d_name:
                norm_cls = "brood_anomaly"
                break
            if "heat" in d_name or "beard" in d_name:
                norm_cls = "heat_bearding"
                break

    tech: Dict[str, Any] = {
        "predicted_class": predicted_class,
        "normalized_class": norm_cls or "unavailable",
        "confidence": _finite_float(confidence) or 0.0,
        "disease_indicators_count": len(indicators),
        **dict(technical_details or {}),
    }

    if not norm_cls:
        return _make_playbook(
            playbook_id="pb_vision_unavailable",
            signal_code="vision_unavailable",
            category="healthy",
            urgency_tier="watch_week",
            headline_en="Photo check could not confirm hive health — retake a clear comb photo",
            headline_sw="Ukaguzi wa picha haukuweza kuthibitisha hali ya mzinga — piga tena picha safi ya sega",
            what_bees_are_signaling_en=(
                "The image could not be screened reliably right now, so BeeYield made no guess about pests, brood, or queen health."
            ),
            what_bees_are_signaling_sw=(
                "Picha haikuweza kuchambuliwa kwa uhakika kwa sasa, hivyo BeeYield haikubahatisha kuhusu wadudu, kizazi, au afya ya malkia."
            ),
            why_it_matters_en=(
                "Sharp, glare-free daylight photos let you catch mites, beetles, or brood issues early without guessing."
            ),
            why_it_matters_sw=(
                "Picha safi za mchana zisizo na mwanga mkali unaong'aa zinakusaidia kugundua kupe, mende, au shida za kizazi mapema bila kubahatisha."
            ),
            steps_en=[
                "Hold your camera 15–20 cm from the brood comb in bright, indirect morning daylight (avoid direct noon glare).",
                "Hold steady for a sharp focus on individual bees and brood cells, then upload again.",
                "If you suspect Varroa mites, perform a 300-bee soapy-water or alcohol wash in the field.",
            ],
            steps_sw=[
                "Shika kamera sm 15–20 kutoka sega la kizazi kwenye mwanga mzuri wa asubuhi bila jua kali la moja kwa moja.",
                "Shika simu imara ili nyuki na seli za kizazi zionekane wazi, kisha tuma tena.",
                "Iwapo unashuku kupe wa Varroa, fanya kipimo cha kuosha nyuki 300 kwa maji ya sabuni au pombe shambani.",
            ],
            inspection_checklist_en=[
                "Check entrance traffic visually for calm pollen collection.",
                "Verify stand ant barriers and afternoon shade are intact.",
            ],
            inspection_checklist_sw=[
                "Angalia mlangoni kwa macho kuona kama nyuki wanaleta chavua kwa utulivu.",
                "Hakikisha vizuizi vya siafu na kivuli cha mchana vipo salama.",
            ],
            do_not_do_en=[
                "Do NOT treat, split, or requeen a colony based on a blurry or unread photo.",
                "Do NOT open the brood nest in midday heat or rain just to take photos.",
            ],
            do_not_do_sw=[
                "USITIBU, usigawe, wala kubadilisha malkia kutokana na picha yenye ukungu au ambayo haikusomwa.",
                "USIFUNGUE kizazi kwenye joto kali la mchana au mvua ili tu kupiga picha.",
            ],
            confidence_plain_en=(
                "No photo diagnosis verified yet; confirm directly inside the hive during your next early-morning check."
            ),
            confidence_plain_sw=(
                "Hakuna uchunguzi wa picha uliothibitishwa bado; thibitisha moja kwa moja ndani ya mzinga wakati wa ukaguzi wa asubuhi."
            ),
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "healthy":
        return _make_playbook(
            playbook_id="pb_vision_healthy",
            signal_code="vision_healthy",
            category="healthy",
            urgency_tier="routine_clear",
            headline_en="Bees in this photo look healthy — continue routine hive checks",
            headline_sw="Nyuki katika picha hii wanaonekana wenye afya njema — endelea na ukaguzi wa kawaida",
            what_bees_are_signaling_en=(
                "Visible bees appear clean with intact wings and no obvious mites, ants, or robbing distress in this frame."
            ),
            what_bees_are_signaling_sw=(
                "Nyuki wanaoonekana wako safi na mabawa mazima bila dalili dhahiri za kupe, siafu, au uporaji katika picha hii."
            ),
            why_it_matters_en=(
                "Routine preventive checks keep healthy colonies productive while avoiding unnecessary disturbance to the brood nest."
            ),
            why_it_matters_sw=(
                "Ukaguzi wa kawaida wa kinga unaweka koloni imara bila kusumbua kizazi bila sababu."
            ),
            steps_en=[
                "Continue routine early-morning (06:30–09:00) hive inspections every 7–14 days.",
                "Keep shaded water floats within 30 meters and check ant traps on stand legs weekly.",
                "Run a routine 300-bee mite wash every 4–6 weeks so hidden mites never catch you off guard.",
            ],
            steps_sw=[
                "Endelea na ukaguzi wa kawaida wa mapema asubuhi (06:30–09:00) kila siku 7–14.",
                "Tunza maji safi yenye kivuli ndani ya mita 30 na kagua vizuizi vya siafu kila wiki.",
                "Fanya kipimo cha kawaida cha kuosha nyuki 300 kila wiki 4–6 ili kupe wasiongezeke bila kujua.",
            ],
            inspection_checklist_en=[
                "Confirm steady pollen entry and solid brood pattern on central frames.",
                "Verify honey super space before peak flowering.",
            ],
            inspection_checklist_sw=[
                "Thibitisha chavua inaingia vizuri na kizazi kimepangika imara kwenye fremu za katikati.",
                "Angalia nafasi ya masanduku ya asali kabla ya kilele cha maua.",
            ],
            do_not_do_en=[
                "Do NOT skip periodic physical mite washes just because one photo looks clean.",
                "Do NOT open the hive during midday heat or heavy rain.",
            ],
            do_not_do_sw=[
                "USIACHA kufanya vipimo vya kawaida vya kupe shambani eti kwa sababu picha moja inaonekana safi.",
                "USIFUNGUE mzinga wakati wa joto kali la mchana au mvua kubwa.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "varroa_small_hive_beetles":
        return _make_playbook(
            playbook_id="pb_vision_varroa_shb",
            signal_code="varroa_small_hive_beetles",
            category="varroa_pests",
            urgency_tier="act_now_24h",
            headline_en="Varroa mites or small hive beetles spotted — run a 300-bee wash today",
            headline_sw="Kupe wa Varroa au mende wadogo wa mzinga wameonekana — pima nyuki 300 leo",
            what_bees_are_signaling_en=(
                "The photo flags visible Varroa mites or small hive beetle pressure that can quickly weaken brood and adult bees."
            ),
            what_bees_are_signaling_sw=(
                "Picha inaonyesha dalili za kupe wa Varroa au mende wadogo wa mzinga wanaoweza kudhoofisha kizazi na nyuki wakubwa haraka."
            ),
            why_it_matters_en=(
                "High mite loads transmit wing-deforming viruses, and small hive beetle larvae can slime and ruin honey combs."
            ),
            why_it_matters_sw=(
                "Kupe wengi hueneza virusi vinavyoharibu mabawa, na mabuu ya mende wadogo yanaweza kuharibu masega ya asali."
            ),
            steps_en=[
                "Run a 300-bee soapy-water or alcohol wash from a brood frame today to confirm exact mite count per 100 bees.",
                "Inspect under the hive lid and across the bottom board for dark small hive beetles and clean out wax debris.",
                "If confirmed at 3 or more mites per 100 bees, treat all hives in the apiary with an approved option and re-check after 14 days.",
                "Narrow entrances on weaker hives so guard bees can keep beetles and robbers out.",
            ],
            steps_sw=[
                "Fanya kipimo cha kuosha nyuki 300 kwa maji ya sabuni au pombe kutoka fremu ya kizazi leo ili kuthibitisha idadi halisi ya kupe kwa nyuki 100.",
                "Kagua chini ya mfuniko na kwenye sakafu ya mzinga kuona mende wadogo weusi na safisha makombo ya nta.",
                "Iwapo kipimo kitathibitisha kupe 3 au zaidi kwa nyuki 100, tibu mizinga yote ya apiari kwa tiba iliyoidhinishwa na pima tena baada ya siku 14.",
                "Punguza milango ya mizinga dhaifu ili walinzi wazuie mende na waporaji.",
            ],
            inspection_checklist_en=[
                "Check nurse bees and capped drone brood for reddish-brown Varroa mites.",
                "Check lid corners and bottom board crevices for scurrying small hive beetles.",
                "Look for bees with crumpled wings or chewed-down brood cells.",
            ],
            inspection_checklist_sw=[
                "Kagua nyuki walezi na kizazi cha madume kuona kupe wa rangi ya kahawia.",
                "Kagua kona za mfuniko na mianya ya sakafu kuona mende wadogo wanaokimbia.",
                "Tazama kama kuna nyuki wenye mabawa yaliyojikunja au seli za kizazi zilizotafunwa.",
            ],
            do_not_do_en=[
                "Do NOT apply chemical miticides while honey supers for human harvest are on the hive.",
                "Do NOT spray household pesticides near the hive or dose chemical treatments from a single photo without doing a 300-bee wash first.",
            ],
            do_not_do_sw=[
                "USITUMIE dawa za kemikali za kupe wakati masanduku ya asali ya kuvuna yako juu ya mzinga.",
                "USIPULIZIE dawa za wadudu karibu na mzinga wala kupima dozi ya kemikali kwa picha moja bila kufanya kipimo cha nyuki 300 kwanza.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "few_varroa_hive_beetles":
        return _make_playbook(
            playbook_id="pb_vision_few_varroa_shb",
            signal_code="few_varroa_hive_beetles",
            category="varroa_pests",
            urgency_tier="inspect_48h",
            headline_en="Early signs of Varroa mites or hive beetles — check mite level within 48 hours",
            headline_sw="Dalili za awali za kupe wa Varroa au mende wadogo — pima kiwango cha kupe ndani ya saa 48",
            what_bees_are_signaling_en=(
                "A small number of mites or hive beetles may be building up before causing visible colony collapse."
            ),
            what_bees_are_signaling_sw=(
                "Idadi ndogo ya kupe au mende wadogo huenda inaanza kuongezeka kabla ya kuleta madhara makubwa."
            ),
            why_it_matters_en=(
                "Catching mites and beetles early keeps treatment simple and prevents honey loss later in the season."
            ),
            why_it_matters_sw=(
                "Kugundua kupe na mende mapema hufanya udhibiti kuwa rahisi na huzuia upotevu wa asali baadaye."
            ),
            steps_en=[
                "Perform a 300-bee soapy-water or alcohol wash within 48 hours to measure exact mite load (<2% low, 2–3% watch closely, >=3% treat).",
                "Check bottom board and inner cover corners for small hive beetles and scrape away loose wax debris.",
                "Keep the colony strong with good shade, clean water, and no unguarded empty comb.",
            ],
            steps_sw=[
                "Fanya kipimo cha kuosha nyuki 300 kwa maji ya sabuni au pombe ndani ya saa 48 (<2% chini, 2–3% fuatilia kwa karibu, >=3% tibu).",
                "Kagua sakafu ya mzinga na kona za mfuniko kuona mende wadogo na ondoa makombo ya nta.",
                "Weka koloni imara kwa kivuli kizuri, maji safi, na ondoa masega matupu yasiyolindwa.",
            ],
            inspection_checklist_en=[
                "Inspect brood frame nurse bees for visible mites.",
                "Check bottom board debris for small hive beetles.",
            ],
            inspection_checklist_sw=[
                "Kagua nyuki walezi kwenye fremu za kizazi kuona kupe.",
                "Kagua uchafu wa sakafu ya mzinga kuona mende wadogo.",
            ],
            do_not_do_en=[
                "Do NOT dose chemical miticides from one photo without confirming mite count via a 300-bee wash.",
                "Do NOT spray pesticides near hives or treat with honey supers on.",
            ],
            do_not_do_sw=[
                "USIPIME dozi ya dawa za kemikali kwa picha moja bila kuthibitisha idadi ya kupe kwa kipimo cha nyuki 300.",
                "USIPULIZIE dawa za wadudu karibu na mizinga wala kutibu masanduku ya asali yakiwa juu.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "ant_problems":
        return _make_playbook(
            playbook_id="pb_vision_ants",
            signal_code="ant_problems",
            category="varroa_pests",
            urgency_tier="act_now_24h",
            headline_en="Ant intrusion detected — clear stand legs and refresh barriers today",
            headline_sw="Uvamizi wa siafu umeonekana — safisha miguu ya stendi na weka vizuizi leo",
            what_bees_are_signaling_en=(
                "Ants are invading the hive box or stand, agitating guard bees and threatening brood and honey."
            ),
            what_bees_are_signaling_sw=(
                "Siafu au sisimizi wanavamia mzinga au stendi, wakiwasumbua walinzi na kutishia kizazi na asali."
            ),
            why_it_matters_en=(
                "Ant raids are a leading trigger of sudden absconding in East African honeybee colonies."
            ),
            why_it_matters_sw=(
                "Uvamizi wa siafu ni sababu kuu ya koloni za nyuki wa Afrika Mashariki kuhama ghafla."
            ),
            steps_en=[
                "Brush ants off the hive stand legs and cut back all grass, weeds, and branches touching the box.",
                "Refresh oil/water tins or apply thick grease bands around every stand leg and sprinkle wood ash around the base.",
                "Check under the lid and bottom board for hidden ant nests or honey leaks attracting ants.",
            ],
            steps_sw=[
                "Futa siafu kwenye miguu ya stendi na kata nyasi, magugu, na matawi yote yanayogusa mzinga.",
                "Weka upya makopo yenye mafuta au paka grisi nzito kuzunguka kila mguu wa stendi na nyunyiza majivu chini.",
                "Kagua chini ya mfuniko na sakafu kuona viota vya siafu au uvujaji wa asali unaowavuta.",
            ],
            inspection_checklist_en=[
                "Verify zero twigs, grass blades, or ropes bridge over stand leg traps.",
                "Check bottom board and brood nest for ant damage once cleared.",
            ],
            inspection_checklist_sw=[
                "Hakikisha hakuna vijiti, majani, au kamba zinazowavusha siafu juu ya vizuizi.",
                "Kagua sakafu na kizazi kuona madhara ya siafu baada ya kuwafukuza.",
            ],
            do_not_do_en=[
                "Do NOT spray pesticides or household insecticides near the hive — sprays kill honeybees too.",
                "Do NOT split a colony stressed by an ant attack.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa za wadudu za nyumbani au kemikali karibu na mzinga — sumu hiyo huua nyuki pia.",
                "USIGAWE koloni yenye msongo kutokana na uvamizi wa siafu.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "hive_being_robbed":
        return _make_playbook(
            playbook_id="pb_vision_robbing",
            signal_code="hive_being_robbed",
            category="absconding",
            urgency_tier="act_now_24h",
            headline_en="Hive robbing spotted — narrow the entrance to 1–2 bee widths right now",
            headline_sw="Uporaji wa mzinga umeonekana — punguza mlango hadi upana wa nyuki 1–2 sasa hivi",
            what_bees_are_signaling_en=(
                "Fighting bees or chaotic entrance crowding shows robber bees trying to steal honey stores."
            ),
            what_bees_are_signaling_sw=(
                "Nyuki wanaopigana au msongamano wa fujo mlangoni unaonyesha nyuki waporaji wanajaribu kuiba asali."
            ),
            why_it_matters_en=(
                "Unchecked robbing strips a weak hive of all food, kills the queen, and drives survivors to abscond."
            ),
            why_it_matters_sw=(
                "Uporaji usipodhibitiwa humaliza chakula chote cha mzinga dhaifu, huua malkia, na kufanya nyuki wanaobaki wahame."
            ),
            steps_en=[
                "Reduce the hive entrance immediately to 6–8 mm (1–2 bee widths) so guard bees can defend it.",
                "Remove any exposed honey comb, wax cappings, or spilled syrup from around the apiary.",
                "Seal side cracks or warped roof gaps where robber bees are sneaking inside.",
                "Check remaining food stores briefly at dusk once robbing stops.",
            ],
            steps_sw=[
                "Punguza mlango wa mzinga mara moja hadi mm 6–8 (upana wa nyuki 1–2) ili walinzi waweze kuutetea.",
                "Ondoa masega ya asali, makombo ya nta, au maji ya sukari yaliyo wazi karibu na apiari.",
                "Ziba nyufa za pembeni au mianya ya paa ambapo waporaji wanapitia.",
                "Kagua kwa ufupi akiba ya chakula jioni mara uporaji unaposimama.",
            ],
            inspection_checklist_en=[
                "Check entrance board for grappling bees, dead bees, and jagged wax crumbs.",
                "Check hive seams and lid fit for secondary cracks.",
            ],
            inspection_checklist_sw=[
                "Angalia ubao wa mlangoni kuona nyuki wakipigana, nyuki waliokufa, na makombo ya nta.",
                "Kagua viungio vya mzinga na mfuniko kuona nyufa za ziada.",
            ],
            do_not_do_en=[
                "Do NOT open the hive wide or spill sugar syrup outside during a robbing frenzy.",
                "Do NOT split a stressed or robbed colony.",
            ],
            do_not_do_sw=[
                "USIFUNGUE mzinga wazi wala kumwaga maji ya sukari nje wakati uporaji unaendelea.",
                "USIGAWE koloni yenye msongo au inayoporwa.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "missing_queen":
        return _make_playbook(
            playbook_id="pb_vision_missing_queen",
            signal_code="missing_queen",
            category="queen_health",
            urgency_tier="inspect_48h",
            headline_en="Possible missing queen — inspect central brood frames for fresh eggs first",
            headline_sw="Huenda malkia hayupo — kagua fremu za kizazi za katikati kuona mayai mapya kwanza",
            what_bees_are_signaling_en=(
                "The photo suggests possible queenlessness, which must always be confirmed by checking central brood frames for day-old eggs."
            ),
            what_bees_are_signaling_sw=(
                "Picha inaonyesha uwezekano wa kukosa malkia, jambo linalopaswa kuthibitishwa kwa kukagua mayai mapya kwenye fremu za kizazi."
            ),
            why_it_matters_en=(
                "A laying queen is often out of view in one photo, while true queen loss needs a frame of fresh eggs before laying workers start."
            ),
            why_it_matters_sw=(
                "Malkia anaweza kuwa amejificha kwenye fremu nyingine wakati wa picha moja, lakini ukosefu halisi wa malkia unahitaji fremu ya mayai mapya haraka."
            ),
            steps_en=[
                "Inspect central brood frames early morning (06:30–09:00) in good light to check for tiny single upright white eggs.",
                "Look across the flat middle face of the comb for smooth emergency or supersedure queen cells.",
                "Only if you confirm zero eggs and zero viable queen cells across the brood nest, introduce one frame of fresh eggs/young larvae from a strong hive.",
            ],
            steps_sw=[
                "Kagua fremu za katikati mapema asubuhi (06:30–09:00) kwenye mwanga mzuri kutafuta mayai madogo meupe yaliyosimama moja moja.",
                "Tazama katikati ya uso wa sega kuona kama kuna seli laini za dharura au za kubadilisha malkia.",
                "Tu iwapo utathibitisha hakuna mayai wala seli za malkia kwenye kizazi chote, weka fremu moja ya mayai mapya na mabuu machanga kutoka mzinga wenye nguvu.",
            ],
            inspection_checklist_en=[
                "Look closely at the bottom of clean central cells for single upright day-old eggs.",
                "Check for smooth emergency queen cells on the flat middle face of the comb.",
                "Check whether cells hold multiple scattered eggs (laying worker sign).",
            ],
            inspection_checklist_sw=[
                "Tazama chini ya seli safi za katikati kuona mayai mapya yaliyosimama moja moja.",
                "Angalia kama kuna seli za dharura za malkia katikati ya uso wa sega.",
                "Angalia kama seli zina mayai mengi yaliyotawanyika (dalili ya wafanyakazi kutaga).",
            ],
            do_not_do_en=[
                "Do NOT requeen or split the hive from a single photo alone — always verify eggs in person first.",
                "Do NOT destroy smooth emergency or supersedure queen cells on the flat middle face of the comb.",
            ],
            do_not_do_sw=[
                "USIBADILISHE malkia wala kugawa mzinga kutokana na picha moja pekee — thibitisha mayai ana kwa ana kwanza.",
                "USIVUNJE seli laini za dharura au za kubadilisha malkia zilizoko katikati ya uso wa sega.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "dwv_visible":
        return _make_playbook(
            playbook_id="pb_vision_dwv",
            signal_code="dwv_visible",
            category="varroa_pests",
            urgency_tier="act_now_24h",
            headline_en="Deformed wings spotted — check Varroa mites immediately with a 300-bee wash",
            headline_sw="Mabawa yaliyojikunja yameonekana — pima kupe wa Varroa mara moja kwa nyuki 300",
            what_bees_are_signaling_en=(
                "Crumpled or shortened wings on young bees are a classic sign of Deformed Wing Virus spread by high Varroa mite levels."
            ),
            what_bees_are_signaling_sw=(
                "Mabawa yaliyojikunja au mafupi kwa nyuki wachanga ni dalili kuu ya virusi vinavyoenezwa na kiwango kikubwa cha kupe wa Varroa."
            ),
            why_it_matters_en=(
                "Bees with deformed wings cannot fly or forage, so an untreated mite spike can rapidly collapse the colony."
            ),
            why_it_matters_sw=(
                "Nyuki wenye mabawa yaliyojikunja hawawezi kuruka wala kutafuta chakula, hivyo kupe wasipotibiwa koloni inaweza kufa haraka."
            ),
            steps_en=[
                "Run a 300-bee soapy-water or alcohol wash today to quantify Varroa infestation.",
                "If mites meet treatment threshold (>=3 per 100 bees), treat all hives in the apiary with an approved Varroa treatment.",
                "Support colony recovery with clean water, good afternoon shade, and supplemental dusk feeding if stores are low.",
                "Re-check mite counts 14 days after treatment.",
            ],
            steps_sw=[
                "Fanya kipimo cha kuosha nyuki 300 kwa maji ya sabuni au pombe leo kupima kiwango cha Varroa.",
                "Iwapo kupe watafikia kiwango cha tiba (>=3 kwa nyuki 100), tibu mizinga yote ya apiari kwa dawa iliyoidhinishwa.",
                "Saidia koloni kuimarika kwa maji safi, kivuli cha mchana, na kulisha jioni iwapo akiba ya chakula ni ndogo.",
                "Pima tena kiwango cha kupe siku 14 baada ya matibabu.",
            ],
            inspection_checklist_en=[
                "Look at the ground in front of the entrance for crawling wingless bees.",
                "Inspect brood comb for spotty cappings and visible mites on nurse bees.",
            ],
            inspection_checklist_sw=[
                "Angalia ardhini mbele ya mlango kuona nyuki wanaotambaa bila kuweza kuruka.",
                "Kagua kizazi kuona mapengo na kupe kwenye nyuki walezi.",
            ],
            do_not_do_en=[
                "Do NOT apply chemical miticides while honey supers for human harvest are on the hive.",
                "Do NOT move brood frames from a heavily affected hive into healthy hives.",
            ],
            do_not_do_sw=[
                "USITUMIE dawa za kemikali za kupe wakati masanduku ya asali ya kuvuna yako juu ya mzinga.",
                "USIHAMISHE fremu za kizazi kutoka mzinga ulioathirika sana kwenda mizinga yenye afya.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "wax_moth":
        return _make_playbook(
            playbook_id="pb_vision_wax_moth",
            signal_code="wax_moth",
            category="varroa_pests",
            urgency_tier="inspect_48h",
            headline_en="Wax moth webbing or tunnels spotted — remove damaged comb and crowd bees",
            headline_sw="Utando au mashimo ya nondo wa nta yameonekana — ondoa masega yaliyoharibiwa",
            what_bees_are_signaling_en=(
                "Wax moth larvae are tunneling through unguarded comb, which usually happens when a hive has more empty space than bees can patrol."
            ),
            what_bees_are_signaling_sw=(
                "Mabuu ya nondo wa nta yanatoboa masega yasiyolindwa, hali inayotokea mzinga ukiwa na nafasi tupu nyingi kuliko idadi ya nyuki."
            ),
            why_it_matters_en=(
                "Heavy wax moth webbing ruins brood comb, traps emerging bees, and drives weakened colonies to abscond."
            ),
            why_it_matters_sw=(
                "Utando mwingi wa nondo wa nta huharibu masega ya kizazi, huwanasa nyuki wapya, na kufanya koloni dhaifu ihame."
            ),
            steps_en=[
                "Remove heavily webbed or dark damaged empty frames and scrape wax debris off the bottom board.",
                "Remove extra empty supers so bees tightly cover and guard every remaining frame.",
                "Check why the colony shrank (queen health, Varroa, ants, or food dearth) and address the root cause.",
            ],
            steps_sw=[
                "Ondoa fremu tupu zilizojaa utando au zilizoharibiwa sana na safisha uchafu wa nta kwenye sakafu ya mzinga.",
                "Ondoa masanduku matupu ya ziada ili nyuki wafunike na kulinda fremu zote zilizobaki.",
                "Kagua sababu iliyofanya koloni ipungue (afya ya malkia, Varroa, siafu, au ukosefu wa chakula) na itatue.",
            ],
            inspection_checklist_en=[
                "Check bottom board corners and old dark comb for silk tunnels and white grubs.",
                "Verify bees cover at least 75% of the frames left inside the box.",
            ],
            inspection_checklist_sw=[
                "Kagua kona za sakafu na masega ya zamani kuona mashimo ya utando na mabuu meupe.",
                "Thibitisha nyuki wanafunika angalau asilimia 75 ya fremu zilizobaki ndani ya mzinga.",
            ],
            do_not_do_en=[
                "Do NOT spray insecticides onto comb or wooden hive boxes.",
                "Do NOT split a weak colony that is struggling with wax moths.",
            ],
            do_not_do_sw=[
                "USIPULIZIE dawa za wadudu kwenye masega au masanduku ya mzinga.",
                "USIGAWE koloni dhaifu inayopambana na nondo wa nta.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    if norm_cls == "brood_anomaly":
        return _make_playbook(
            playbook_id="pb_vision_brood_anomaly",
            signal_code="brood_anomaly",
            category="disease_air",
            urgency_tier="inspect_48h",
            headline_en="Unusual brood pattern or cappings spotted — inspect comb closely within 48 hours",
            headline_sw="Kizazi kisicho cha kawaida kimeonekana — kagua sega kwa makini ndani ya saa 48",
            what_bees_are_signaling_en=(
                "Spotty, sunken, discolored, or chalky brood cells point to chilled brood, fungal chalkbrood, or a brood infection."
            ),
            what_bees_are_signaling_sw=(
                "Kizazi chenye mapengo, vifuniko vilivyobonyea, rangi isiyo ya kawaida, au mabuu makavu kinaonyesha baridi ya kizazi, fangasi, au maambukizi."
            ),
            why_it_matters_en=(
                "Early inspection separates minor brood chill or chalkbrood from contagious foulbrood that requires an extension officer."
            ),
            why_it_matters_sw=(
                "Ukaguzi wa mapema unatofautisha baridi ya kawaida ya kizazi au fangasi na magonjwa ya kuambukiza yanayohitaji afisa ugani."
            ),
            steps_en=[
                "Inspect central brood frames early morning (06:30–09:00): healthy larvae should look pearly white and curled in a C-shape.",
                "Check hive roof for leaks and tilt the hive slightly forward (1–2 cm) so damp air and rainwater drain out.",
                "If you notice sunken perforated cappings, dark brown slimy larvae, or a sour/foul smell, contact your local extension officer immediately.",
            ],
            steps_sw=[
                "Kagua fremu za kizazi za katikati mapema asubuhi (06:30–09:00): mabuu yenye afya yanapaswa kuwa meupe yanayong'aa yenye umbo la herufi C.",
                "Kagua paa kuona uvujaji na inamisha mzinga kidogo mbele (sm 1–2) ili unyevu na mvua vitoke nje.",
                "Ukiona vifuniko vilivyobonyea na kutoboka, mabuu ya kahawia yenye ute, au harufu mbaya, wasiliana na afisa ugani mara moja.",
            ],
            inspection_checklist_en=[
                "Check bottom board for white/grey chalky mummified larvae.",
                "Check larvae color (pearly white = healthy; yellow/brown/melted = suspect).",
                "Verify food stores and adult bee coverage over the brood nest.",
            ],
            inspection_checklist_sw=[
                "Kagua sakafu ya mzinga kuona mabuu makavu meupe au kijivu.",
                "Angalia rangi ya mabuu (meupe yanayong'aa = afya njema; njano/kahawia/yaliyoyeyuka = tatizo).",
                "Thibitisha akiba ya chakula na nyuki wakubwa wanaofunika kizazi.",
            ],
            do_not_do_en=[
                "Do NOT move brood frames or honey from a suspect hive into a healthy hive.",
                "Do NOT requeen or destroy comb based on a single photo without checking full brood frames.",
            ],
            do_not_do_sw=[
                "USIHAMISHE fremu za kizazi au asali kutoka mzinga unaoshukiwa ugonjwa kwenda mzinga wenye afya.",
                "USIBADILISHE malkia wala kuharibu masega kutokana na picha moja bila kukagua fremu zote za kizazi.",
            ],
            confidence_plain_en=conf_en,
            confidence_plain_sw=conf_sw,
            sensors_connected=sensors_connected,
            technical_details=tech,
        )

    # norm_cls == "heat_bearding"
    return _make_playbook(
        playbook_id="pb_vision_heat_bearding",
        signal_code="heat_bearding",
        category="brood_thermal",
        urgency_tier="act_now_24h",
        headline_en="Heavy heat bearding at the entrance — add afternoon shade and water today",
        headline_sw="Nyuki wamerundikana nje kutokana na joto — weka kivuli cha mchana na maji leo",
        what_bees_are_signaling_en=(
            "Large clusters of bees hanging outside the entrance show the brood nest is too hot or crowded inside."
        ),
        what_bees_are_signaling_sw=(
            "Makundi makubwa ya nyuki wanaoning'inia nje ya mlango yanaonyesha ndani ya mzinga kuna joto kali sana au msongamano."
        ),
        why_it_matters_en=(
            "Overheated hives risk melting comb, killing brood, and triggering sudden colony absconding."
        ),
        why_it_matters_sw=(
            "Mizinga yenye joto kupita kiasi iko hatarini kuyeyusha masega, kuua kizazi, na kufanya koloni ihame ghafla."
        ),
        steps_en=[
            "Add afternoon shade over the hive roof immediately (raised grass thatch, shade cloth, or tree cover).",
            "Place clean shallow water with floating sticks or pebbles within 30 meters so bees can cool the nest.",
            "Improve top ventilation safely without leaving open gaps that admit ants or robber bees.",
            "Inspect early the next morning (06:30–09:00) to see if the colony is also crowded and needs a honey super.",
        ],
        steps_sw=[
            "Ongeza kivuli cha mchana juu ya paa la mzinga mara moja (nyasi zilizoinuliwa, wavu wa kivuli, au kivuli cha miti).",
            "Weka maji safi kwenye chombo kifupi chenye vijiti au mawe ya kuelea ndani ya mita 30 ili nyuki wapoze mzinga.",
            "Boresha mzunguko wa hewa ya juu bila kuacha mianya inayoingiza siafu au waporaji.",
            "Kagua mapema asubuhi inayofuata (06:30–09:00) kuona kama koloni pia imesongamana na inahitaji sanduku la juu (super).",
        ],
        inspection_checklist_en=[
            "Feel the roof cover in the afternoon — metal lids in full sun overheat hives quickly.",
            "Verify water floats are full and shaded.",
            "Check next morning whether brood frames are packed and need extra space.",
        ],
        inspection_checklist_sw=[
            "Gusa paa la mzinga mchana — mabati yaliyo kwenye jua kali hupasha mzinga joto haraka.",
            "Hakikisha vyombo vya maji vimejaa na viko kivulini.",
            "Kagua asubuhi inayofuata kama fremu za kizazi zimejaa na zinahitaji nafasi zaidi.",
        ],
        do_not_do_en=[
            "Do NOT open the brood nest or split a heat-stressed colony during hot midday hours.",
            "Do NOT leave metal hive lids unshaded in direct sun.",
        ],
        do_not_do_sw=[
            "USIFUNGUE kizazi wala kugawa koloni yenye msongo wa joto wakati wa jua kali la mchana.",
            "USIACHE paa la bati la mzinga wazi kwenye jua la moja kwa moja bila kivuli.",
        ],
        confidence_plain_en=conf_en,
        confidence_plain_sw=conf_sw,
        sensors_connected=sensors_connected,
        technical_details=tech,
    )


# ---------------------------------------------------------------------------
# 8. Farmer-Friendly Training Pipeline Summary (`/api/v1/ceba/training/updates`)
# ---------------------------------------------------------------------------


def build_farmer_training_summary(
    *,
    scope: str = "hourly",
    records_trained: int = 0,
    users_updated: int = 0,
    hives_covered: int = 0,
    hourly_runs_count: int = 0,
    sensors_connected: bool = False,
    manifest_date: Optional[str] = None,
) -> Dict[str, str]:
    """
    Build plain-language, jargon-free EN + SW summaries explaining what Ceba AI
    learned from weather, satellite forage, and verified beekeeper notes.
    """
    recs = max(0, int(records_trained or 0))
    hives = max(0, int(hives_covered or 0))
    runs = max(0, int(hourly_runs_count or 0))
    sensor_en = (
        "Live hive monitors and local weather were included."
        if sensors_connected
        else "This update uses local weather, satellite plant maps, and verified field notes (no live hive sensors attached)."
    )
    sensor_sw = (
        "Vipimo hai vya mzinga na hali ya hewa ya eneo vimejumuishwa."
        if sensors_connected
        else "Sasisho hili linatumia hali ya hewa ya eneo, ramani za mimea za satelaiti, na kumbukumbu za shambani zilizothibitishwa (hakuna sensa za mzinga zilizounganishwa)."
    )

    if str(scope).strip().lower() == "daily":
        date_txt = f" ({manifest_date})" if manifest_date else ""
        hive_en = f" across {hives} tracked hive(s)" if hives > 0 else ""
        hive_sw = f" kwa mizinga {hives} inayofuatiliwa" if hives > 0 else ""
        en = sanitize_farmer_copy(
            f"Today's Ceba AI learning check{date_txt} reviewed {recs:,} verified beekeeping and weather observations"
            f"{hive_en} across {max(1, runs)} regular updates to sharpen your local foraging and hive-care guidance. "
            f"{sensor_en} Next step: log any hive inspections or comb photos so tomorrow's advice fits your apiary even better."
        )
        sw = sanitize_farmer_copy(
            f"Muhtasari wa leo wa kujifunza kwa Ceba AI{date_txt} umepitia rekodi {recs:,} zilizothibitishwa za ufugaji nyuki na hali ya hewa"
            f"{hive_sw} kupitia masasisho {max(1, runs)} ya kawaida ili kuboresha ushauri wa malisho na utunzaji wa mizinga. "
            f"{sensor_sw} Hatua inayofuata: rekodi ukaguzi wako wa mizinga au picha za masega ili ushauri wa kesho ulingane zaidi na apiari yako."
        )
        return {"farmer_summary_en": en, "farmer_summary_sw": sw}

    # Hourly scope
    en = sanitize_farmer_copy(
        f"Ceba AI refreshed its beekeeping guidance using {recs:,} verified weather, forage, and field observations. "
        f"{sensor_en} Keep logging inspections or hive sounds whenever you visit your apiary."
    )
    sw = sanitize_farmer_copy(
        f"Ceba AI imesasisha ushauri wake wa ufugaji nyuki kwa kutumia rekodi {recs:,} zilizothibitishwa za hali ya hewa, malisho, na shambani. "
        f"{sensor_sw} Endelea kurekodi ukaguzi au sauti za mizinga kila unapotembelea apiari yako."
    )
    return {"farmer_summary_en": en, "farmer_summary_sw": sw}


# ---------------------------------------------------------------------------
# 8. Farmer-Friendly System Status Summary (`/api/v1/dashboard/system-status`)
# ---------------------------------------------------------------------------


def build_farmer_system_status_summary(status_payload: Dict[str, Any]) -> Dict[str, str]:
    """
    Build plain-language EN + SW readiness summaries for `build_dashboard_system_status()`
    without exposing internal ML/infra acronyms or banned jargon.
    """
    st = dict(status_payload or {})
    vision = st.get("vision") if isinstance(st.get("vision"), dict) else {}
    acoustic = st.get("acoustic") if isinstance(st.get("acoustic"), dict) else {}
    satellite = st.get("satellite") if isinstance(st.get("satellite"), dict) else {}
    infra = st.get("infrastructure") if isinstance(st.get("infrastructure"), dict) else {}
    ceba_tr = st.get("ceba_training") if isinstance(st.get("ceba_training"), dict) else {}

    vision_ready = bool(vision.get("onnx_deployed")) or bool(infra.get("ml_vision_api_configured"))
    sat_live = bool(satellite.get("cdse_configured"))
    ceba_chat_ready = bool(infra.get("ceba_gemini_configured"))
    sensors_connected = bool(ceba_tr.get("sensors_connected", False))

    ready_en: List[str] = ["hive sound screening"]
    ready_sw: List[str] = ["ukaguzi wa sauti ya mzinga"]

    if vision_ready:
        ready_en.insert(0, "comb photo checking")
        ready_sw.insert(0, "ukaguzi wa picha za masega")
    if sat_live:
        ready_en.append("live satellite plant and drought maps")
        ready_sw.append("ramani hai za mimea na ukame za satelaiti")
    else:
        ready_en.append("local weather and farm boundary maps (live satellite plant maps awaiting activation)")
        ready_sw.append("hali ya hewa ya eneo na ramani za mipaka ya shamba (ramani hai za mimea za satelaiti zinasubiri kuwashwa)")
    if ceba_chat_ready:
        ready_en.append("Ceba AI field assistant")
        ready_sw.append("msaidizi wa shambani wa Ceba AI")

    if bool(acoustic.get("checkpoint_quarantined")):
        sound_note_en = " Hive sound checks use our safe acoustic screening method; confirm urgent alerts by looking inside the hive."
        sound_note_sw = " Ukaguzi wa sauti unatumia njia yetu salama ya uchunguzi wa awali; thibitisha tahadhari za dharura kwa kukagua ndani ya mzinga."
    else:
        sound_note_en = ""
        sound_note_sw = ""

    sensor_note_en = "" if sensors_connected else " No live hive hardware sensors are required to use these tools."
    sensor_note_sw = "" if sensors_connected else " Huhitaji sensa za mzinga ili kutumia huduma hizi."

    en = sanitize_farmer_copy(
        f"Ready for your apiary right now: {', '.join(ready_en)}.{sound_note_en}{sensor_note_en}"
    )
    sw = sanitize_farmer_copy(
        f"Huduma zilizo tayari kwa apiari yako sasa hivi: {', '.join(ready_sw)}.{sound_note_sw}{sensor_note_sw}"
    )
    return {"farmer_summary_en": en, "farmer_summary_sw": sw}


__all__ = [
    "BANNED_FARMER_TOKENS",
    "CANONICAL_PLAYBOOK_KEYS",
    "FARMER_FACING_LIST_FIELDS",
    "FARMER_FACING_SCALAR_FIELDS",
    "PLAYBOOK_CATEGORIES",
    "URGENCY_TIERS",
    "build_acoustic_playbook",
    "build_farmer_system_status_summary",
    "build_farmer_training_summary",
    "build_iot_acoustic_playbook",
    "build_pollination_pam_playbook",
    "build_satellite_forage_playbook",
    "build_polygon_grid_playbook",
    "build_vision_playbook",
    "build_watchdog_alert_playbook",
    "sanitize_farmer_copy",
    "select_top_watchdog_playbook",
    "validate_no_banned_jargon",
]
