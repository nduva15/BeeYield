import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
API_DIR = ROOT / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

import _beegpt as beegpt  # noqa: E402
import _ceba_knowledge as ceba_knowledge  # noqa: E402

NEW_ENTRY_IDS = [
    "swarming-biology-seeley-bait-hives-and-demaree-splits",
    "apiary-siting-and-beehive-location-science",
    "precision-hive-placement-distance-decay",
    "global-tropical-crop-pollination-master-guide",
    "beehive-engineering-bee-space-and-cell-size",
    "queen-rearing-laying-workers-and-degroot-nutrition",
    "emerging-bee-diseases-tropilaelaps-cbpv-sbv-stonebrood-vespa",
    "pesticide-toxicology-ld50-sublethal-and-mitigation",
    "precision-apiculture-iot-meikle-detrending-telemetry",
    "scutellata-flight-envelope-nectar-viscosity-gdd",
    "wild-and-managed-pollinator-synergy",
    "commercial-pollination-contracts-and-yield-audit",
]


@pytest.fixture(autouse=True)
def clear_corpus_cache():
    ceba_knowledge.load_knowledge_corpus.cache_clear()
    yield
    ceba_knowledge.load_knowledge_corpus.cache_clear()


def test_knowledge_json_sync_and_integrity():
    src = ROOT / "api" / "_ceba_knowledge.json"
    dst = ROOT / "backend" / "app" / "data" / "ceba_unified_knowledge.json"
    assert src.exists()
    assert dst.exists()
    assert src.read_text(encoding="utf-8") == dst.read_text(encoding="utf-8")

    data = json.loads(src.read_text(encoding="utf-8"))
    entries = data["entries"]
    assert data["version"] >= 50
    assert data["entry_count"] == len(entries)
    assert len(entries) >= 222

    ids = [e["id"] for e in entries]
    assert len(ids) == len(set(ids))

    by_id = {e["id"]: e for e in entries}
    for eid in NEW_ENTRY_IDS:
        assert eid in by_id
        assert "orchard" not in json.dumps(by_id[eid]).lower()


@pytest.mark.parametrize(
    ("query", "expected_id", "expected_snippet"),
    [
        ("How do I set up a Seeley bait hive and Demaree split for swarming?", "swarming-biology-seeley-bait-hives-and-demaree-splits", "40 L"),
        ("What is the best apiary siting and windbreak for beehive location?", "apiary-siting-and-beehive-location-science", "50% permeability"),
        ("Explain precision hive placement distance decay and frames per acre", "precision-hive-placement-distance-decay", "150–250 m"),
        ("Avocado Brix dichogamy pollinizer hives per acre", "global-tropical-crop-pollination-master-guide", "protogynous dichogamy"),
        ("What is exact bee space and scutellata brood cell size?", "beehive-engineering-bee-space-and-cell-size", "4.7–4.9 mm"),
        ("How do I tell laying workers from a drone-laying queen and De Groot amino acids?", "queen-rearing-laying-workers-and-degroot-nutrition", "Threonine"),
        ("How to identify Tropilaelaps mercedesae CBPV stonebrood and Vespa velutina?", "emerging-bee-diseases-tropilaelaps-cbpv-sbv-stonebrood-vespa", "N95"),
        ("Explain chlorothalonil Cytochrome P450 synergy and neonicotinoid LD50", "pesticide-toxicology-ld50-sublethal-and-mitigation", "CYP9Q"),
        ("How does Meikle 25-hour weight detrending and NDIR CO2 telemetry work?", "precision-apiculture-iot-meikle-detrending-telemetry", "34.5–35.5°C"),
        ("What is scutellata flight envelope nectar viscosity Brix and GDD?", "scutellata-flight-envelope-nectar-viscosity-gdd", "30–45% Brix"),
        ("How do Garibaldi wild pollinator synergy and stingless bees boost fruit set?", "wild-and-managed-pollinator-synergy", "41 global"),
        ("What goes into a commercial pollination contract and Grade-A yield audit?", "commercial-pollination-contracts-and-yield-audit", "Grade A"),
    ],
)
def test_new_scientific_topics_retrieval_and_fallback(query, expected_id, expected_snippet):
    matches = ceba_knowledge.retrieve_knowledge(query, top_k=4)
    assert matches, f"No matches for {query}"
    assert matches[0]["id"] == expected_id

    fallback = ceba_knowledge.build_knowledge_fallback_response(query, {"user": {"isGuest": True}})
    assert fallback is not None
    assert "> **Summary / Verdict:**" in fallback
    assert "Field Action Checklist" in fallback
    assert "*References:" in fallback
    assert expected_snippet in fallback


def test_existing_priority_routes_preserved():
    assert ceba_knowledge.retrieve_knowledge("varroa destructor treatment", top_k=2)[0]["id"] == "varroa-destructor-complete"
    assert ceba_knowledge.retrieve_knowledge("KEBS EAS 36 honey moisture standard", top_k=2)[0]["id"] == "east-africa-honey-standards-kebs-eas36"


def test_beegpt_prompt_formatting_tokens_and_tenant_isolation():
    assert beegpt.DEFAULT_MAX_OUTPUT_TOKENS == 2048

    guest_ctx = {
        "user": {"isGuest": True, "name": "Guest Visitor", "totalHives": 0},
        "platformSummary": {"hives": 0},
    }
    prompt = beegpt.build_beegpt_system_prompt(
        guest_ctx,
        user_query="Explain Tropilaelaps mercedesae and Seeley 40 L bait hive swarming control",
    )
    assert "BeeVision & FrameSense Image AI" in prompt
    assert "Edge Sound Analysis" not in prompt
    assert "In-Land PLIP orchard" not in prompt
    assert "Seeley" in prompt
    assert "Tropilaelaps" in prompt
    assert "unauthenticated guest session with NO private account data loaded" in prompt
    assert "Do NOT invent or reveal any other user's private records" in prompt
    assert "184 Total" not in prompt

    assert ceba_knowledge.is_personal_account_query("What is the status of my hives?") is True
    assert ceba_knowledge.is_personal_account_query("Explain Tropilaelaps mercedesae") is False
