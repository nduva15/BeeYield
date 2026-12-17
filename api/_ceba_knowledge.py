"""
Unified Lovable + BeeYield Apicultural Knowledge Retriever & Intent Router for Ceba AI.

Self-contained inside `api/` (zero imports from `/backend` so Vercel bundles it cleanly).
Provides:
  1. Intent classification: separates personal account queries ("my hives", "my harvests",
     "my weather", "my sensors") from general apiculture / Lovable knowledge queries
     ("Explain Varroa destructor...", "Compare hive types", "300+ honey varieties", etc.).
  2. Lightweight BM25-like / tag-weighted retrieval over `api/_ceba_knowledge.json`
     (185+ curated Lovable + BeeYield entries covering 110 diseases/pests, 48 bee species,
     14+ pollination crops, 45 melliferous forage plants, honey science, CCD, waggle dance,
     apitherapy, hive systems, world records, and BeeYield Makueni operations).
  3. Compact RAG injection block for live LLM system prompts (Gemini / Claude / OpenAI).
  4. Rich, cited Markdown synthesis for deterministic fallback when live LLM keys are
     unavailable or rate-limited — never hijacking science questions with a hive table.
"""

from __future__ import annotations

import json
import logging
import os
import re
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for",
    "from", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "our",
    "please", "show", "tell", "that", "the", "their", "them", "these", "this",
    "to", "us", "what", "when", "where", "which", "who", "why", "with", "you",
    "your", "about", "explain", "plain", "give", "all", "every", "compare",
}

_PERSONAL_ACCOUNT_PHRASES = (
    "my hive",
    "my hives",
    "my apiary",
    "my apiaries",
    "my harvest",
    "my harvests",
    "my batch",
    "my batches",
    "my honey yield",
    "my yield",
    "my sensor",
    "my sensors",
    "my iot",
    "my telemetry",
    "my device",
    "my devices",
    "my synced",
    "my bees",
    "my colony",
    "my colonies",
    "my weather",
    "my workspace",
    "my account",
    "my farm",
    "my stands",
    "outside weather for each hive",
    "weather for each hive",
    "status of my",
    "activity of my",
    "foraging flight viability",
    "synced apisense",
    "paired sensor",
    "paired device",
    "mizinga yangu",
    "mzinga wangu",
    "nyuki wangu",
    "mavuno yangu",
    "asali yangu",
    "shamba langu",
    "vifaa vyangu",
    "sensa zangu",
    "hali ya hewa ya mizinga",
)

_KNOWLEDGE_DOMAIN_TRIGGERS = (
    "varroa",
    "foulbrood",
    "afb",
    "efb",
    "nosema",
    "chalkbrood",
    "stonebrood",
    "sacbrood",
    "deformed wing",
    "dwv",
    "tropilaelaps",
    "small hive beetle",
    "wax moth",
    "tracheal mite",
    "colony collapse",
    "ccd",
    "waggle dance",
    "von frisch",
    "manuka",
    "sidr",
    "tupelo",
    "buckwheat",
    "heather honey",
    "honey varieties",
    "types of honey",
    "how do bees make honey",
    "make honey",
    "bee venom",
    "apitherapy",
    "propolis",
    "royal jelly",
    "bee pollen",
    "beeswax",
    "apilarnil",
    "langstroth",
    "warré",
    "warre",
    "flow hive",
    "top-bar",
    "top bar",
    "british national",
    "hive types",
    "types of beehives",
    "types of honey bees",
    "bee species",
    "bumblebee",
    "stingless bee",
    "mason bee",
    "carpenter bee",
    "africanized",
    "scutellata",
    "endangered",
    "world records",
    "megachile",
    "perdita",
    "genome",
    "crispr",
    "microbiome",
    "florage",
    "forage plant",
    "melliferous",
    "pollination data",
    "which crops need bees",
    "economic value",
    "economic impact",
    "almond pollination",
    "bee disease",
    "bee diseases",
    "all diseases",
    "treatment options",
    "oxalic acid",
    "formic acid",
    "thymol",
    "apivar",
    "amitraz",
    "pesticide",
    "neonicotinoid",
    "winter cluster",
    "foraging radius",
    "panda miti",
    "beeyield",
    "ceba ai",
    "absconding",
    "kuhama",
    "siafu",
    "safari ant",
    "mchwa",
    "termite",
    "nyegere",
    "honey badger",
    "maembe",
    "parachichi",
    "makadamia",
    "bloom calendar",
    "east africa bloom",
    "kenya bloom",
    "miombo",
    "brachystegia",
    "julbernardia",
    "croton",
    "grevillea",
    "schefflera",
    "vernonia",
    "guizotia",
    "vitellaria",
    "shea",
    "parkia",
    "fynbos",
    "meliponula",
    "hypotrigona",
    "refractometer",
    "brix",
    "ippm",
    "spray safety",
    "barometric",
    "storm rush",
    "kalenda ya maua",
    "ks eas 36",
    "eas 36",
    "eas 991",
    "kebs",
    "hmf",
    "diastase",
    "electrical conductivity",
    "baringo",
    "kitui",
    "makueni",
    "muranga",
    "prosopis",
    "mathenge",
    "uganda",
    "rwanda",
    "burundi",
    "calliandra",
    "kasina",
    "gikungu",
    "kiatoko",
    "icipe",
    "kalro",
    "kg/ha",
    "honey potential",
    "kahawa",
    "alizeti",
    "uchavushaji",
    "mzinga wa gogo",
    "ktbh",
    "kuvutia nyuki",
    "kebs",
    "eas 36",
    "ubora wa asali",
    "kalenda ya maua",
    "malisho ya nyuki",
    "east africa",
    "afrika mashariki",
    "monticola",
    "litorea",
    "syrup",
    "sugar syrup",
    "feeding ratio",
    "pollen patty",
    "dearth feeding",
    "sharubati",
    "kulisha",
    "treatment",
    "miticide",
    "acaricide",
    "matibabu",
    "dawa ya nyuki",
    "frame analysis",
    "comb analysis",
    "brood frame",
    "brood pattern",
    "spotty brood",
    "brood solidity",
    "queen cell",
    "swarm cell",
    "supersedure cell",
    "uchambuzi wa fremu",
    "swarming",
    "bait hive",
    "swarm trap",
    "seeley",
    "demaree",
    "lemongrass",
    "nasonov",
    "tooting",
    "quacking",
    "apiary siting",
    "apiary location",
    "beehive location",
    "locations of beehives",
    "where to put hives",
    "windbreak",
    "flight corridor",
    "precision hive placement",
    "distance decay",
    "foraging radius",
    "frames per acre",
    "grade-a frame",
    "gafe",
    "brix",
    "dichogamy",
    "pollinizer",
    "bee space",
    "cell size",
    "comb spacing",
    "queen rearing",
    "laying worker",
    "drone-laying queen",
    "drone laying queen",
    "de groot",
    "essential amino acid",
    "tropilaelaps",
    "cbpv",
    "chronic bee paralysis",
    "sacbrood",
    "sbv",
    "stonebrood",
    "aspergillus",
    "tracheal mite",
    "acarapis woodi",
    "vespa velutina",
    "yellow-legged hornet",
    "k-wing",
    "ld50",
    "neonicotinoid",
    "imidacloprid",
    "clothianidin",
    "thiamethoxam",
    "pyrethroid",
    "chlorothalonil",
    "propiconazole",
    "cytochrome p450",
    "p450",
    "sublethal",
    "meikle",
    "detrending",
    "ndir",
    "precision apiculture",
    "flight envelope",
    "nectar viscosity",
    "growing degree days",
    "gdd",
    "vapor pressure deficit",
    "vpd",
    "garibaldi",
    "wild pollinator",
    "meliponula",
    "pollinator synergy",
    "pollination contract",
    "colony grade",
    "yield audit",
    "pesticide indemnity",
)

_PRIORITY_TOPIC_MAP: List[Tuple[Tuple[str, ...], str]] = [
    (("absconding", "kuhama", "kuhama kwa nyuki", "heat stress", "joto kali", "ukame"), "east-africa-absconding-and-heat-stress"),
    (("siafu", "safari ant", "mchwa", "termite", "nyegere", "honey badger", "nondo", "wadudu wa mzinga"), "east-africa-pests-and-predators"),
    (("uchavushaji", "maembe", "parachichi", "makadamia", "mango pollination", "avocado pollination", "macadamia pollination", "coffee pollination", "east africa pollination"), "east-africa-commercial-pollination-crops"),
    (("mzinga wa gogo", "ktbh", "kenya top bar", "kuvutia nyuki", "baiting", "monticola", "litorea", "scutellata"), "east-africa-subspecies-and-hive-systems"),
    (("kalenda ya maua", "floral calendar", "malisho ya nyuki", "masika", "vuli", "kiangazi", "melia volkensii"), "east-africa-floral-calendar-and-forage"),
    (("kebs", "eas 36", "ubora wa asali", "unyevu wa asali", "refractometer", "smoke taint"), "east-africa-honey-standards-kebs-eas36"),
    (("varroa", "varroa destructor", "mite lifecycle", "phoretic"), "varroa-destructor-complete"),
    (("300", "honey varieties", "types of honey", "manuka", "mgo", "umf", "sidr honey", "crystallization", "adulteration"), "honey-varieties-and-science"),
    (("colony collapse", "ccd"), "colony-collapse-disorder-ccd"),
    (("waggle", "von frisch", "round dance"), "waggle-dance-and-communication"),
    (("hive types", "types of beehives", "warré", "warre", "flow hive", "top-bar", "top bar", "british national", "dadant"), "hive-types-comparison"),
    (("bee venom", "apitherapy", "apitoxin", "melittin", "propolis", "royal jelly", "bee pollen", "apilarnil", "products that bees"), "bee-products-and-apitherapy"),
    (("world records", "oldest honey", "largest bee", "smallest bee", "fastest bee", "genome", "genomics", "crispr", "microbiome", "industry records"), "world-records-and-global-industry"),
    (("how do bees make honey", "make honey step", "honey made"), "how-bees-make-honey-step-by-step"),
    (("endangered", "rare bee", "rusty patched", "hawaiian yellow-faced", "franklin"), "endangered-bee-species-and-conservation"),
    (("precision pollination data", "which crops need bees", "economic value", "economic impact", "stocking rate", "hives per acre"), "lovable-pollination-lookup-table"),
    (("florage", "forage plant", "melliferous", "nectar plant", "bee plants"), "lovable-florage-45-plants"),
    (("what is beeyield", "about beeyield", "beeyield ai", "ai training", "panda miti", "apisense partnership", "intelligent hives"), "beeyield-platform-and-makueni-operations"),
    (("syrup", "sugar syrup", "feeding ratio", "1:1", "2:1", "pollen patty", "dearth feeding", "sharubati", "kulisha nyuki", "hmf feeding"), "syrup-feeding-and-colony-nutrition"),
    (("frame analysis", "comb analysis", "brood frame", "brood pattern", "spotty brood", "brood solidity", "queen cell", "swarm cell", "supersedure", "uchambuzi wa fremu"), "frame-and-comb-analysis-protocol"),
    (("treatment", "treatment plan", "treatment options", "miticide", "acaricide", "oxalic acid", "formic acid", "thymol", "ipm rotation", "matibabu", "dawa ya nyuki"), "treatment-protocols-and-ipm-rotation"),
    (("seeley", "bait hive", "swarm trap", "demaree", "demaree split", "swarming", "swarm control", "swarm biology", "tooting", "quacking"), "swarming-biology-seeley-bait-hives-and-demaree-splits"),
    (("apiary siting", "apiary location", "beehive location", "locations of beehives", "where to put hives", "windbreak", "flight corridor", "dappled shade"), "apiary-siting-and-beehive-location-science"),
    (("distance decay", "distance-decay", "precision hive placement", "frames per acre", "grade-a frame", "gafe", "foraging radius", "interior cluster"), "precision-hive-placement-distance-decay"),
    (("brix", "sugar brix", "dichogamy", "protogynous", "pollinizer", "blueberry pollination", "almond pollination", "watermelon pollination", "passion fruit pollination"), "global-tropical-crop-pollination-master-guide"),
    (("bee space", "cell size", "4.7 mm", "4.9 mm", "5.4 mm", "comb spacing", "beehive engineering"), "beehive-engineering-bee-space-and-cell-size"),
    (("16 day", "16-day", "laying worker", "drone-laying queen", "drone laying queen", "de groot", "essential amino acid", "queen rearing"), "queen-rearing-laying-workers-and-degroot-nutrition"),
    (("tropilaelaps", "cbpv", "chronic bee paralysis", "sacbrood", "sbv", "stonebrood", "aspergillus", "tracheal mite", "acarapis woodi", "vespa velutina", "yellow-legged hornet", "k-wing"), "emerging-bee-diseases-tropilaelaps-cbpv-sbv-stonebrood-vespa"),
    (("ld50", "cytochrome p450", "p450", "chlorothalonil", "propiconazole", "neonicotinoid", "imidacloprid", "clothianidin", "thiamethoxam", "pyrethroid", "pesticide synergy", "sublethal"), "pesticide-toxicology-ld50-sublethal-and-mitigation"),
    (("meikle", "25h", "25-hour", "detrending", "ndir", "co2 telemetry", "brood center temp", "precision apiculture"), "precision-apiculture-iot-meikle-detrending-telemetry"),
    (("flight envelope", "nectar viscosity", "growing degree days", "gdd", "vapor pressure deficit", "vpd", "foraging biophysics"), "scutellata-flight-envelope-nectar-viscosity-gdd"),
    (("garibaldi", "wild pollinator", "meliponula", "stingless bee synergy", "carpenter bee", "xylocopa", "pollinator synergy"), "wild-and-managed-pollinator-synergy"),
    (("pollination contract", "colony grade", "yield audit", "pesticide indemnity", "rental standard"), "commercial-pollination-contracts-and-yield-audit"),
]


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    return [t for t in tokens if len(t) > 1 and t not in _STOPWORDS]


def _knowledge_file_candidates() -> List[str]:
    here = os.path.dirname(os.path.abspath(__file__))
    return [
        os.path.join(here, "_ceba_knowledge.json"),
        os.path.join(here, "..", "api", "_ceba_knowledge.json"),
        os.path.join(here, "..", "data", "ceba_unified_knowledge.json"),
        os.path.join(here, "..", "..", "api", "_ceba_knowledge.json"),
        os.path.join(here, "..", "..", "backend", "app", "data", "ceba_unified_knowledge.json"),
    ]


@lru_cache(maxsize=1)
def load_knowledge_corpus() -> List[Dict[str, Any]]:
    for candidate in _knowledge_file_candidates():
        norm = os.path.normpath(candidate)
        if os.path.isfile(norm):
            try:
                with open(norm, "r", encoding="utf-8-sig") as f:
                    data = json.load(f)
                entries = data.get("entries") if isinstance(data, dict) else data
                if isinstance(entries, list):
                    return entries
            except Exception as exc:
                logger.warning("Failed to load knowledge corpus from %s: %s", norm, exc)
                continue
    return []


def is_personal_account_query(user_text: str) -> bool:
    """
    Returns True ONLY when the user is explicitly asking about their own hives,
    apiaries, harvests, weather, or paired IoT devices — NOT general bee science.
    """
    lower = (user_text or "").strip().lower()
    if not lower:
        return True

    # Explicit hive / batch IDs (e.g., HIVE-001, KIB-012, BEE-2026-01-0420)
    if re.search(r"\b(?:hive|kib|bee)-\d+", lower):
        return True

    has_personal = any(p in lower for p in _PERSONAL_ACCOUNT_PHRASES)
    has_knowledge = any(k in lower for k in _KNOWLEDGE_DOMAIN_TRIGGERS)

    if has_personal and not has_knowledge:
        return True

    # Short direct workspace commands ("how are my hives", "show harvests", "check weather")
    if has_personal and any(
        w in lower for w in ("status", "activity", "records", "show", "check", "summary", "synced", "outside weather")
    ):
        return True

    return False


def retrieve_knowledge(query: str, top_k: int = 4) -> List[Dict[str, Any]]:
    """
    Ranks entries in the unified Lovable + BeeYield knowledge corpus against `query`.
    """
    entries = load_knowledge_corpus()
    if not entries:
        return []

    lower = (query or "").strip().lower()
    q_tokens = set(_tokenize(lower))

    by_id = {e.get("id"): e for e in entries if isinstance(e, dict) and e.get("id")}
    boosted_ids: List[str] = []
    for phrases, target_id in _PRIORITY_TOPIC_MAP:
        if target_id in by_id and any(p in lower for p in phrases):
            if target_id not in boosted_ids:
                boosted_ids.append(target_id)

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for entry in entries:
        eid = entry.get("id", "")
        title = str(entry.get("title") or "").lower()
        summary = str(entry.get("summary") or "").lower()
        body = str(entry.get("body") or "").lower()
        tags = [str(t).lower() for t in (entry.get("tags") or [])]

        score = 0.0
        if eid in boosted_ids:
            score += 40.0

        # Exact tag substring match
        for tag in tags:
            if len(tag) >= 3 and tag in lower:
                score += 9.0 if " " in tag else 5.0

        # Token overlap
        if q_tokens:
            title_tokens = set(_tokenize(title))
            tag_tokens = set(_tokenize(" ".join(tags)))
            summary_tokens = set(_tokenize(summary))
            body_tokens = set(_tokenize(body[:1200]))

            score += 4.5 * len(q_tokens & title_tokens)
            score += 3.5 * len(q_tokens & tag_tokens)
            score += 2.0 * len(q_tokens & summary_tokens)
            score += 0.8 * len(q_tokens & body_tokens)

        if score >= 3.5:
            scored.append((score, entry))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:top_k]]


def build_rag_context_block(query: str, max_chars: int = 3600) -> str:
    """
    Builds a concise reference block from the unified Lovable + BeeYield scientific corpus
    to ground live LLM responses (Gemini / Claude / OpenAI) with cited peer-reviewed facts.
    """
    matches = retrieve_knowledge(query, top_k=4)
    if not matches:
        return ""

    parts: List[str] = [
        "Verified BeeYield & Peer-Reviewed Apicultural Knowledge Reference (cite these facts, units, and references accurately):"
    ]
    used = len(parts[0])
    for item in matches:
        title = item.get("title", "")
        citation = item.get("citation", "")
        summary = str(item.get("summary") or "").strip()
        body = str(item.get("body") or summary).strip()
        snippet = f"\n---\n## {title}\nCitation: {citation}\n{body}"
        if used + len(snippet) > max_chars:
            remaining = max_chars - used - 40
            if remaining > 320:
                parts.append(snippet[:remaining].rstrip() + "...")
            elif summary and used + len(summary) + len(title) + 80 <= max_chars:
                compact_snip = f"\n---\n## {title}\nCitation: {citation}\nSummary: {summary}"
                parts.append(compact_snip)
                used += len(compact_snip)
            break
        parts.append(snippet)
        used += len(snippet)

    return "\n".join(parts)


def _format_all_diseases_catalog(entries: List[Dict[str, Any]]) -> str:
    diseases = [
        e for e in entries
        if e.get("category") == "disease" and str(e.get("id", "")).startswith("disease:")
    ]
    critical = [d for d in diseases if "CRITICAL" in str(d.get("summary", ""))][:12]
    high = [d for d in diseases if "HIGH" in str(d.get("summary", ""))][:12]
    moderate = [d for d in diseases if "MEDIUM" in str(d.get("summary", ""))][:8]

    def _rows(items: List[Dict[str, Any]]) -> str:
        lines = []
        for it in items:
            body = str(it.get("body") or "")
            signs = re.search(r"\*\*Visual Signs:\*\*\s*([^\n]+)", body)
            treat = re.search(r"\*\*Treatment:\*\*\s*([^\n]+)", body)
            lines.append(
                f"| **{it.get('title', '')}** | "
                f"{signs.group(1) if signs else it.get('summary', '')} | "
                f"{treat.group(1) if treat else 'See IPM protocol'} |"
            )
        return "\n".join(lines)

    return (
        f"### 🛡️ Comprehensive Honey Bee Disease & Pest Reference ({len(diseases)} Documented Conditions)\n\n"
        "#### 1. Critical-Risk Diseases & Parasites\n"
        "| Condition & Pathogen | Key Visual Signs | Recommended Control / Treatment |\n"
        "|:---|:---|:---|\n"
        f"{_rows(critical)}\n\n"
        "#### 2. High-Risk Pathogens & Pests\n"
        "| Condition & Pathogen | Key Visual Signs | Recommended Control / Treatment |\n"
        "|:---|:---|:---|\n"
        f"{_rows(high)}\n\n"
        "#### 3. Moderate-Risk Conditions\n"
        "| Condition & Pathogen | Key Visual Signs | Recommended Control / Treatment |\n"
        "|:---|:---|:---|\n"
        f"{_rows(moderate)}\n\n"
        "**Biosecurity Rule:** Never apply synthetic chemical miticides (amitraz, Apivar, fluvalinate, Apistan, coumaphos, CheckMite, or Bayvarol) during an active honey flow, and never open brood chambers below 12°C.\n\n"
        "*Ask about any specific disease (e.g., \"Explain Varroa destructor\", \"American Foulbrood\", \"Nosema ceranae\", or \"Chalkbrood\") for full lifecycle, detection, and step-by-step protocols.*"
    )


def _format_all_species_catalog(entries: List[Dict[str, Any]]) -> str:
    species = [
        e for e in entries
        if e.get("category") == "species" and str(e.get("id", "")).startswith("species:")
    ]
    featured = species[:18]
    rows = []
    for sp in featured:
        body = str(sp.get("body") or "")
        origin = re.search(r"\*\*Origin & Climate:\*\*\s*([^\n]+)", body)
        temper = re.search(r"\*\*Temperament:\*\*\s*([^\n]+)", body)
        yld = re.search(r"\*\*Honey Yield:\*\*\s*([^\n]+)", body)
        rows.append(
            f"| **{sp.get('title', '')}** | "
            f"{origin.group(1)[:70] if origin else 'Global'} | "
            f"{temper.group(1)[:65] if temper else 'Varies'} | "
            f"{yld.group(1)[:55] if yld else 'Varies'} |"
        )

    table_rows = "\n".join(rows)
    return (
        f"### 🐝 Major Bee Species & Honey Bee Subspecies ({len(species)} Documented Profiles, 20,000+ Worldwide)\n\n"
        "Out of **20,000+ bee species worldwide**, only ~8–9 belong to the true honey bee genus (*Apis*), while over 85% are solitary pollinators (mason, leafcutter, mining, carpenter) alongside social bumblebees (*Bombus*) and tropical stingless bees (*Meliponini*).\n\n"
        "| Species / Subspecies | Origin & Climate | Temperament | Honey Yield |\n"
        "|:---|:---|:---|:---|\n"
        f"{table_rows}\n\n"
        "*Ask about any species (e.g., \"Apis mellifera scutellata\", \"Italian Honey Bee\", \"Carniolan\", \"Stingless bees\", or \"Endangered bee species\") for full traits, pros/cons, and management notes.*"
    )


def _format_treatments_ipm_guide(entries: List[Dict[str, Any]]) -> str:
    varroa = next((e for e in entries if e.get("id") == "varroa-destructor-complete"), None)
    base = varroa["body"] if varroa else ""
    return (
        "### 💊 Bee Disease Treatments & Integrated Pest Management (IPM)\n\n"
        "Effective colony healthcare follows the **IPM Pyramid**: start with genetics & cultural practices -> mechanical/biotechnical controls -> organic acids/essential oils -> synthetic treatments only as a last resort outside honey flow.\n\n"
        "1. **Varroa Mites:** Formic acid (penetrates capped brood, 10°C–29.5°C), Oxalic acid vaporization/dribble (broodless windows, 90–95% phoretic knockdown), Thymol gels (15°C–30°C, no supers), HopGuard III, drone brood trapping, screened bottom boards, VSH/hygienic genetics.\n"
        "2. **American Foulbrood (AFB — *Paenibacillus larvae*):** Spores remain viable 40+ years; report to apiary authorities and incinerate infected comb/frames (scorch woodenware).\n"
        "3. **European Foulbrood (EFB — *Melissococcus plutonius*):** Shook-swarm transfer onto clean foundation, re-queening with hygienic stock, and strong pollen/syrup nutrition.\n"
        "4. **Chalkbrood (*Ascosphaera apis*):** Improve ventilation, move hives to dry sunny locations, tilt hive forward for drainage, remove mummified frames, re-queen if chronic.\n"
        "5. **Nosema (*N. apis* & *N. ceranae*):** Clean water, fresh comb rotation, diverse pollen nutrition, and stress/pesticide reduction.\n"
        "6. **Small Hive Beetle & Wax Moth:** Maintain strong queenright colonies, reduce extra empty supers, use oil traps and elevated anti-pest stands.\n\n"
        "**Strict Biosecurity Guardrail:** **NEVER** apply synthetic miticides (amitraz/Apivar, fluvalinate/Apistan, coumaphos/CheckMite, Bayvarol) during an active honey flow, and **NEVER** open brood frames below **12°C**.\n\n"
        + (f"---\n{base}" if base else "")
    )


def build_knowledge_fallback_response(
    query: str,
    compact_ctx: Optional[Dict[str, Any]] = None,
) -> Optional[str]:
    """
    Synthesizes a comprehensive, cited Markdown response from the unified Lovable +
    BeeYield knowledge base when live LLM providers are unavailable.
    Returns None if the query doesn't match any apicultural knowledge topic.
    """
    entries = load_knowledge_corpus()
    if not entries:
        return None

    lower = (query or "").strip().lower()

    # Special broad-catalog handlers (match Lovable BeeChat / KnowledgeDashboard cards)
    if any(
        p in lower
        for p in (
            "list every bee disease",
            "list all bee diseases",
            "all bee diseases",
            "overview of all bee diseases",
            "every bee disease",
        )
    ):
        return _format_all_diseases_catalog(entries)

    if any(
        p in lower
        for p in (
            "all the types of honey bees",
            "all major bee species",
            "all bee species",
            "types of bees",
            "types of honey bees",
        )
    ):
        return _format_all_species_catalog(entries)

    if any(
        p in lower
        for p in (
            "all the treatments available for bee diseases",
            "all treatments for bee diseases",
            "treatments available for bee diseases",
        )
    ):
        return _format_treatments_ipm_guide(entries)

    matches = retrieve_knowledge(query, top_k=3)
    if not matches:
        return None

    primary = matches[0]
    secondary = [m for m in matches[1:] if m.get("id") != primary.get("id")]

    primary_body = str(primary.get("body") or primary.get("summary") or "").strip()
    primary_summary = str(primary.get("summary") or "").strip()

    sections: List[str] = [
        f"### 🐝 {primary.get('title', 'Ceba AI Apicultural Knowledge')}\n",
    ]
    if primary_summary and not primary_body.lstrip().startswith("> **Summary"):
        sections.append(f"> **Summary / Verdict:** {primary_summary}")
    sections.append(primary_body)

    if secondary:
        related_lines = []
        for item in secondary[:2]:
            related_lines.append(
                f"* **{item.get('title')}:** {item.get('summary')}"
            )
        sections.append("\n---\n#### Related Knowledge in Ceba AI\n" + "\n".join(related_lines))

    if primary.get("category") in ("disease", "diseases", "management", "pollination", "behavior", "iot_telemetry"):
        sections.append(
            "\n#### Field Action Checklist\n"
            "1. **Verify Colony Condition:** Check brood pattern, queen status, and food stores before changing hive configuration.\n"
            "2. **Record Quantitative Baselines:** Log mite drop, frame counts, weather window, or PLIP/Apisense readings prior to intervention.\n"
            "3. **Follow Biosecurity & Timing Windows:** Respect organic-acid temperature limits and pesticide-free bloom intervals.\n"
            "\n*Follow-up:* Would you like a crop-specific placement plan, localized Kiswahili guide, or a check against your live hive telemetry?"
        )

    citation = primary.get("citation")
    if citation:
        sections.append(f"\n*References: {citation}*")

    # Optional brief non-intrusive tie-in to the user's own workspace ONLY if authenticated
    ctx = compact_ctx or {}
    user = ctx.get("user") or {}
    if not bool(user.get("isGuest", True)):
        total_hives = int(user.get("totalHives") or ctx.get("hives_total") or 0)
        if total_hives > 0 and primary.get("category") in ("disease", "crop", "florage", "management"):
            user_name = user.get("name") or "Beekeeper"
            sections.append(
                f"\n---\n*Workspace Note ({user_name}): You currently have **{total_hives}** registered hive(s). "
                "Ask \"What is the status of my hives?\" anytime to inspect your personal hive records.*"
            )

    return "\n\n".join(sections)
