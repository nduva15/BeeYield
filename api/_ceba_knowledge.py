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
import math
import os
import re
from collections import Counter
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
    "my pressure",
    "my barometric",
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
    (("precision pollination data", "which crops need bees", "economic value", "economic impact", "stocking rate", "hives per acre"), "beeyield-pollination-lookup-table"),
    (("florage", "forage plant", "melliferous", "nectar plant", "bee plants"), "beeyield-florage-45-plants"),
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


_SWAHILI_BILINGUAL_EXPANSIONS: Dict[str, str] = {
    "mzinga": "hive beehive",
    "mizinga": "hives beehives",
    "nyuki": "bee honeybee colony",
    "malkia": "queen queenless",
    "asali": "honey",
    "mavuno": "harvest yield",
    "kupe": "varroa mite parasite",
    "siafu": "safari ant predator",
    "mchwa": "termite predator",
    "nyegere": "honey badger predator",
    "nondo": "wax moth pest",
    "kuhama": "absconding swarm",
    "uchavushaji": "pollination crop",
    "kuchavusha": "pollination crop",
    "masika": "long rains bloom calendar",
    "vuli": "short rains bloom calendar",
    "kiangazi": "dry season dearth feeding",
    "unyevu": "moisture humidity refractometer",
    "sharubati": "sugar syrup feeding",
    "kulisha": "feeding syrup nutrition",
    "matibabu": "treatment ipm disease",
    "dawa": "treatment miticide ipm",
    "fremu": "frame comb brood",
    "sega": "comb brood frame",
    "maembe": "mango pollination",
    "parachichi": "avocado pollination",
    "makadamia": "macadamia pollination",
    "kahawa": "coffee pollination",
    "alizeti": "sunflower pollination",
    "mchaichai": "lemongrass bait hive",
    "joto": "heat stress temperature",
    "ukame": "drought dearth absconding",
    "wadudu": "pests predators",
    "magonjwa": "diseases pathology",
    "ubora": "quality kebs eas 36",
    "malisho": "forage melliferous flora",
}


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    return [t for t in tokens if len(t) > 1 and t not in _STOPWORDS]


def _expand_bilingual_tokens(query: str) -> List[str]:
    """Expand colloquial Kiswahili/East African apiculture terms into bilingual query tokens."""
    base_tokens = _tokenize(query)
    expanded: List[str] = list(base_tokens)
    lower = (query or "").lower()
    if "mzinga wa gogo" in lower:
        expanded.extend(["traditional", "log", "hive", "ktbh"])
    for tok in base_tokens:
        if tok in _SWAHILI_BILINGUAL_EXPANSIONS:
            expanded.extend(_tokenize(_SWAHILI_BILINGUAL_EXPANSIONS[tok]))
    return expanded


def _sanitize_public_knowledge_entry(entry: Dict[str, Any]) -> Dict[str, Any]:
    """
    PRD-14 P0-15 defense-in-depth: prevent unverified vendor accuracy percentages
    or founder private fleet metrics from leaking via public RAG entries.
    """
    if entry.get("id") != "beeyield-platform-and-makueni-operations":
        return entry
    cleaned = dict(entry)
    for field in ("summary", "body"):
        val = str(cleaned.get(field) or "")
        if not val:
            continue
        # Remove unverified accuracy claims
        val = re.sub(
            r"up to \*{0,2}95% disease recognition accuracy\*{0,2} and up to \*{0,2}85% spread prediction accuracy\*{0,2}",
            "field screening telemetry (screening only; requires confirmatory physical/laboratory inspection)",
            val,
            flags=re.IGNORECASE,
        )
        # Remove private founder hive IDs, exact hive count, and harvest totals
        val = re.sub(
            r"\*{0,2}184\+?\s*managed hives\*{0,2}\s*(?:\(KIB-001\s*(?:to|–|-)\s*KIB-184\))?,?\s*",
            "",
            val,
            flags=re.IGNORECASE,
        )
        val = re.sub(
            r"\*{0,2}843\.0\s*kg\*{0,2}\s*certified raw honey harvested across\s*\*{0,2}423\s*batches(?:\s*\(2020[–-]2026\))?\*{0,2},?\s*",
            "QR-verified pure raw honey batches, ",
            val,
            flags=re.IGNORECASE,
        )
        val = re.sub(
            r"\b23 live partner IoT devices\b",
            "partner IoT devices (Apisense VitalSensor + PLIP)",
            val,
            flags=re.IGNORECASE,
        )
        cleaned[field] = val
    return cleaned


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
                    return [
                        _sanitize_public_knowledge_entry(e)
                        for e in entries
                        if isinstance(e, dict)
                    ]
            except Exception as exc:
                logger.warning("Failed to load knowledge corpus from %s: %s", norm, exc)
                continue
    return []


@lru_cache(maxsize=1)
def _build_bm25_index() -> Tuple[Dict[str, float], List[Tuple[Counter, int]], float]:
    """Build lightweight cached Okapi BM25 index (IDF, per-doc term freqs, avgdl)."""
    entries = load_knowledge_corpus()
    if not entries:
        return {}, [], 1.0
    doc_freqs: Counter = Counter()
    doc_tfs: List[Tuple[Counter, int]] = []
    total_len = 0
    for entry in entries:
        text = " ".join(
            [
                str(entry.get("title") or ""),
                " ".join(str(t) for t in (entry.get("tags") or [])),
                str(entry.get("summary") or ""),
                str(entry.get("body") or "")[:1800],
            ]
        )
        toks = _tokenize(text)
        tf = Counter(toks)
        dl = len(toks)
        total_len += dl
        doc_tfs.append((tf, dl))
        for term in tf:
            doc_freqs[term] += 1
    n_docs = len(entries)
    avgdl = max(1.0, total_len / max(1, n_docs))
    idf = {
        term: math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
        for term, df in doc_freqs.items()
    }
    return idf, doc_tfs, avgdl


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

    # Short direct workspace commands ("how are my hives", "show harvests", "check weather", "my apiary pressure")
    if has_personal and any(
        w in lower
        for w in (
            "status", "activity", "records", "show", "check", "summary", "synced",
            "outside weather", "pressure", "barometric", "weather", "temperature",
            "humidity", "wind", "rain", "today", "now",
        )
    ):
        return True

    return False


def retrieve_knowledge(query: str, top_k: int = 4) -> List[Dict[str, Any]]:
    """
    Hybrid BM25 + bilingual Swahili/English query expansion + tag/priority Reciprocal
    Rank Fusion (RRF, k=60) retriever over the unified Lovable + BeeYield corpus.
    """
    entries = load_knowledge_corpus()
    if not entries:
        return []

    lower = (query or "").strip().lower()
    expanded_tokens = _expand_bilingual_tokens(lower)
    q_tokens = set(expanded_tokens)
    idf, doc_tfs, avgdl = _build_bm25_index()

    by_id = {e.get("id"): e for e in entries if isinstance(e, dict) and e.get("id")}
    boosted_ids: List[str] = []
    for phrases, target_id in _PRIORITY_TOPIC_MAP:
        if target_id in by_id and any(p in lower for p in phrases):
            if target_id not in boosted_ids:
                boosted_ids.append(target_id)

    k1 = 1.5
    b = 0.75
    bm25_scores: List[Tuple[float, int]] = []
    field_scores: List[Tuple[float, int]] = []

    for idx, entry in enumerate(entries):
        eid = entry.get("id", "")
        title = str(entry.get("title") or "").lower()
        summary = str(entry.get("summary") or "").lower()
        body = str(entry.get("body") or "").lower()
        tags = [str(t).lower() for t in (entry.get("tags") or [])]

        # 1. Okapi BM25 lexical score over bilingual-expanded query tokens
        bm25 = 0.0
        if idx < len(doc_tfs) and expanded_tokens:
            tf_map, dl = doc_tfs[idx]
            for term in q_tokens:
                freq = tf_map.get(term, 0)
                if freq > 0:
                    term_idf = idf.get(term, 0.0)
                    bm25 += term_idf * (freq * (k1 + 1.0)) / (freq + k1 * (1.0 - b + b * dl / avgdl))
        if bm25 > 0.0:
            bm25_scores.append((bm25, idx))

        # 2. Field/tag/priority-weighted score
        score = 0.0
        if eid in boosted_ids:
            score += 40.0

        for tag in tags:
            if len(tag) >= 3 and tag in lower:
                score += 9.0 if " " in tag else 5.0

        if q_tokens:
            title_tokens = set(_tokenize(title))
            tag_tokens = set(_tokenize(" ".join(tags)))
            summary_tokens = set(_tokenize(summary))
            body_tokens = set(_tokenize(body[:1200]))

            score += 4.5 * len(q_tokens & title_tokens)
            score += 3.5 * len(q_tokens & tag_tokens)
            score += 2.0 * len(q_tokens & summary_tokens)
            score += 0.8 * len(q_tokens & body_tokens)

        if score >= 3.5 or bm25 >= 4.0:
            field_scores.append((score, idx))

    if not field_scores and not bm25_scores:
        return []

    bm25_scores.sort(key=lambda pair: pair[0], reverse=True)
    field_scores.sort(key=lambda pair: pair[0], reverse=True)

    # Reciprocal Rank Fusion (k=60) + priority boost preservation
    rrf_k = 60.0
    fused: Dict[int, float] = {}
    for rank, (_, idx) in enumerate(bm25_scores[:25], start=1):
        fused[idx] = fused.get(idx, 0.0) + (1.0 / (rrf_k + rank))
    for rank, (f_score, idx) in enumerate(field_scores[:25], start=1):
        # Priority topic matches and strong field matches keep decisive weight
        weight = 1.6 if f_score >= 40.0 else 1.2
        fused[idx] = fused.get(idx, 0.0) + (weight / (rrf_k + rank))

    ranked_indices = sorted(fused.keys(), key=lambda i: fused[i], reverse=True)
    return [entries[i] for i in ranked_indices[:top_k]]


def build_rag_context_block(query: str, max_chars: int = 3600) -> str:
    """
    Builds a concise reference block from the unified Lovable + BeeYield scientific corpus
    tagged with stable inline citation IDs `[KB:<id>]` to ground live LLM responses.
    """
    matches = retrieve_knowledge(query, top_k=4)
    if not matches:
        return ""

    parts: List[str] = [
        "Verified BeeYield & Peer-Reviewed Apicultural Knowledge Reference "
        "(cite inline tags like [KB:<id>] alongside peer-reviewed references accurately):"
    ]
    used = len(parts[0])
    for item in matches:
        eid = str(item.get("id") or "kb").strip()
        title = item.get("title", "")
        citation = item.get("citation", "")
        summary = str(item.get("summary") or "").strip()
        body = str(item.get("body") or summary).strip()
        snippet = f"\n---\n## {title} [KB:{eid}]\nCitation: {citation}\n{body}"
        if used + len(snippet) > max_chars:
            remaining = max_chars - used - 40
            if remaining > 320:
                parts.append(snippet[:remaining].rstrip() + "...")
            elif summary and used + len(summary) + len(title) + len(eid) + 90 <= max_chars:
                compact_snip = f"\n---\n## {title} [KB:{eid}]\nCitation: {citation}\nSummary: {summary}"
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
