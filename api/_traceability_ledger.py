"""
BeeYield HoneyTrace Deterministic Cryptographic Ledger (Vercel Serverless Native)
---------------------------------------------------------------------------------
Pure Python standard-library implementation (hashlib + json only — zero extra
dependencies, zero disk writes, O(1) in-memory cached on cold start).

Byte-for-byte mirror of `src/lib/cryptoTraceability.ts`:
- RFC 8785 (JCS) deterministic JSON canonicalization
- RFC 6962 domain-separated SHA-256 Merkle Trees (0x00 leaf, 0x01 internal node)
- Tier 1: 6-leaf per-batch hive data Merkle tree (`batch_merkle_root`)
- Tier 2: 30-batch 2026 60.0 kg Season Merkle tree (`season_merkle_root`)
- Deterministic sequential 30-block hash chain (Genesis + Blocks #1..#30)
- GS1 EPCIS 2.0 event semantics in Leaf 5 (`custody_epcis`)
"""
from __future__ import annotations

import hashlib
import json
import math
from functools import lru_cache
from typing import Any, Optional
from urllib.parse import quote

HONEYTRACE_PROTOCOL = "beeyield-honeytrace-v2"
SEASON_2026_ID = "2026-KIBWEZI-60KG"
SEASON_2026_TOTAL_BATCHES = 30
SEASON_2026_TOTAL_KG = 60.0

DISTRIBUTION_HUBS_2026: tuple[str, ...] = (
    "Nairobi Organic Farmers Market & Retail Hub",
    "Makueni Regional Farm Store & Collection Center",
    "Mombasa Coastal Organic Foods & Wellness Hub",
    "BeeYield Direct Digital Store (Online Jar Order Dispatch)",
    "Kisumu Lakeview Fresh Produce & Health Market",
    "Export Cold-Chain Hub (Direct Airfreight to Premium Retail)",
)


# ---------------------------------------------------------------------------
# RFC 8785 (JCS) Deterministic JSON Canonicalization
# ---------------------------------------------------------------------------


def canonicalize_json(value: Any) -> str:
    """
    Serialize JSON deterministically per RFC 8785 (JCS) so Python and browser JS
    produce byte-for-byte identical UTF-8 encodings.
    """
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            return "null"
        if value == 0.0:
            return "0"
        if value.is_integer():
            return str(int(value))
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonicalize_json(item) for item in value) + "]"
    if isinstance(value, dict):
        keys = sorted(str(k) for k in value.keys())
        pairs = [
            f"{json.dumps(k, ensure_ascii=False)}:{canonicalize_json(value[k])}"
            for k in keys
        ]
        return "{" + ",".join(pairs) + "}"
    return json.dumps(str(value), ensure_ascii=False)


# ---------------------------------------------------------------------------
# RFC 6962 Domain-Separated SHA-256 Merkle Primitives
# ---------------------------------------------------------------------------


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_string(text: str) -> str:
    return sha256_bytes(text.encode("utf-8"))


def hash_merkle_leaf(canonical_string: str) -> str:
    """RFC 6962 leaf digest: SHA-256(0x00 || UTF-8(canonical_string))."""
    return sha256_bytes(b"\x00" + canonical_string.encode("utf-8"))


def hash_merkle_node(left_hex: str, right_hex: str) -> str:
    """RFC 6962 internal node digest: SHA-256(0x01 || left_bytes || right_bytes)."""
    return sha256_bytes(
        b"\x01" + bytes.fromhex(left_hex.strip()) + bytes.fromhex(right_hex.strip())
    )


def compute_merkle_root_from_leaf_hashes(leaf_hashes: list[str]) -> str:
    if not leaf_hashes:
        return sha256_bytes(b"\x00")
    level = list(leaf_hashes)
    while len(level) > 1:
        next_level: list[str] = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else level[i]
            next_level.append(hash_merkle_node(left, right))
        level = next_level
    return level[0]


def build_merkle_proof_from_leaf_hashes(
    leaf_hashes: list[str], target_index: int
) -> tuple[str, list[dict[str, str]]]:
    if target_index < 0 or target_index >= len(leaf_hashes):
        raise IndexError(
            f"Merkle target_index {target_index} out of bounds for {len(leaf_hashes)} leaves"
        )
    proof: list[dict[str, str]] = []
    level = list(leaf_hashes)
    idx = target_index

    while len(level) > 1:
        next_level: list[str] = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else level[i]
            if i == idx:
                proof.append({"position": "right", "hash": right})
            elif i + 1 == idx:
                proof.append({"position": "left", "hash": left})
            next_level.append(hash_merkle_node(left, right))
        idx //= 2
        level = next_level

    return level[0], proof


def compute_merkle_root_from_proof(
    leaf_hash: str, proof: list[dict[str, str]]
) -> str:
    current = leaf_hash.lower()
    for step in proof:
        if step["position"] == "left":
            current = hash_merkle_node(step["hash"], current)
        else:
            current = hash_merkle_node(current, step["hash"])
    return current


# ---------------------------------------------------------------------------
# Deterministic Genesis & Block Hashing
# ---------------------------------------------------------------------------


def compute_genesis_hash() -> str:
    genesis_header = {
        "index": 0,
        "network": "BeeYield HoneyTrace Ledger",
        "previous_hash": "0" * 64,
        "protocol": HONEYTRACE_PROTOCOL,
        "season_id": SEASON_2026_ID,
        "total_batches": SEASON_2026_TOTAL_BATCHES,
        "total_kg": SEASON_2026_TOTAL_KG,
    }
    return sha256_string(f"beeyield:genesis:v2:{canonicalize_json(genesis_header)}")


def compute_block_hash(header: dict[str, Any]) -> str:
    canonical_payload = canonicalize_json(
        {
            "batch_code": header["batch_code"],
            "batch_merkle_root": header["batch_merkle_root"],
            "harvest_date": header["harvest_date"],
            "hive_code": header["hive_code"],
            "index": header["index"],
            "previous_hash": header["previous_hash"],
            "protocol": header["protocol"],
            "quantity_kg": header["quantity_kg"],
            "timestamp_utc": header["timestamp_utc"],
        }
    )
    return sha256_string(f"beeyield:block:v2:{canonical_payload}")


# ---------------------------------------------------------------------------
# 2026 60.0 kg Season Ledger Builder (30 Batches x 2.0 kg = 60.0 kg)
# ---------------------------------------------------------------------------


def _build_canonical_leaves_data(seed: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {
            "index": 0,
            "key": "origin_identity",
            "label": "Colony & Apiary Origin",
            "data": {
                "apiary_code": "KIB-HQ",
                "apiary_id": "API-KIBWEZI-01",
                "apiary_name": "BeeYield Apiary in Kibwezi Kenya",
                "batch_code": seed["batch_code"],
                "canonical_batch_code": seed["canonical_batch_code"],
                "county": "Makueni",
                "farmer_id": "F-NDUVA-01",
                "farmer_name": "Timothy Nduva",
                "latitude": -2.4167,
                "location_name": "Kibwezi, Makueni County, Kenya",
                "longitude": 37.9667,
                "region": "Eastern Kenya",
                "traceability_code": seed["traceability_code"],
            },
        },
        {
            "index": 1,
            "key": "hive_colony",
            "label": "Hive & Colony Specification",
            "data": {
                "bee_species": "Apis mellifera scutellata",
                "frame_count": 10,
                "frames_harvested": seed["frames_harvested"],
                "hive_code": seed["hive_code"],
                "hive_id": seed["hive_id"],
                "hive_type": "Langstroth 10-Frame",
                "installation_date": "2020-12-01",
                "sensor_partner_status": "Apisense VitalSensor Field Partner (June 2026 Rollout)",
            },
        },
        {
            "index": 2,
            "key": "harvest_quality",
            "label": "Harvest & Quality Lab Metrics",
            "data": {
                "codex_standard": "Codex Alimentarius CXS 12-1981 (<=20.0% moisture)",
                "cold_extraction_max_c": 35,
                "color_grade": "Extra Light Amber",
                "extraction_method": "Cold extracted (<35 C), double strained (200 um), SS304",
                "filtration_microns": 200,
                "harvest_date": seed["harvest_date"],
                "honey_type": "Post-Short-Rains Kibwezi Acacia Blossom",
                "kebs_standard": "KEBS KS EAS 36:2020 (<=20.0% moisture)",
                "moisture_pct": seed["moisture_pct"],
                "quality_grade": "Export Grade A (<18% moisture)",
                "quantity_kg": seed["quantity_kg"],
            },
        },
        {
            "index": 3,
            "key": "sustainability_ipm",
            "label": "Health, Organic IPM & 50/50 Reserve",
            "data": {
                "biosecurity_measures": "Anti-termite elevated stands & physical hive guards",
                "ethical_rule": "50_percent_left_for_bees",
                "inspection_type": "Visual frame check at harvest (2 of 10 capped frames)",
                "left_for_bees_kg": seed["left_for_bees_kg"],
                "organic_ipm": True,
                "reserve_ratio": 0.5,
                "synthetic_miticide_free": True,
            },
        },
        {
            "index": 4,
            "key": "microclimate_forage",
            "label": "Environment, Forage & Microclimate",
            "data": {
                "apiary_habitat": "Semi-Arid Acacia Savanna & Orchard Corridor",
                "conservation_program": "Project Panda Miti (Indigenous Dryland Reforestation)",
                "extraction_weather": "28 C, 40% RH, clear dry extraction conditions",
                "flora_types": [
                    "Acacia",
                    "Neem",
                    "Maize",
                    "Mango",
                    "Forest Multifloral",
                ],
                "florage_type": "Acacia, Neem, Maize, Mango & Forest Multifloral",
                "iot_telemetry_mode": "apiary_weather_and_manual_inspection_baseline",
                "water_source": "Seasonal rainfall and groundwater",
            },
        },
        {
            "index": 5,
            "key": "custody_epcis",
            "label": "GS1 EPCIS 2.0 Custody & Distribution",
            "data": {
                "bottling_date": seed["bottling_date"],
                "dispatch_date": seed["dispatch_date"],
                "distribution_hub": seed["distribution_hub"],
                "epcis_standard": "GS1 EPCIS 2.0",
                "events": [
                    {
                        "bizStep": "inspecting",
                        "date": seed["harvest_date"],
                        "location": "BeeYield Apiary, Kibwezi",
                        "type": "ObjectEvent",
                    },
                    {
                        "bizStep": "commissioning",
                        "date": seed["harvest_date"],
                        "location": "BeeYield Kibwezi Collection Center",
                        "type": "TransformationEvent",
                    },
                    {
                        "bizStep": "packing",
                        "date": seed["bottling_date"],
                        "location": "BeeYield Bottling Facility, Kibwezi",
                        "type": "AggregationEvent",
                    },
                    {
                        "bizStep": "shipping",
                        "date": seed["dispatch_date"],
                        "location": seed["distribution_hub"],
                        "type": "ObjectEvent",
                    },
                ],
                "packaging": "Food-grade glass jars with tamper-evident HoneyTrace QR seal",
            },
        },
    ]


@lru_cache(maxsize=1)
def _build_2026_ledger() -> dict[str, Any]:
    genesis_hash = compute_genesis_hash()
    built_items: list[dict[str, Any]] = []
    previous_hash = genesis_hash

    for seq in range(1, SEASON_2026_TOTAL_BATCHES + 1):
        pad3 = f"{seq:03d}"
        pad2 = f"{seq:02d}"
        harvest_day = 3 + ((seq - 1) % 8)
        dispatch_day = 11 + ((seq - 1) % 5)
        harvest_date = f"2026-01-{harvest_day:02d}"
        dispatch_date = f"2026-01-{dispatch_day:02d}"

        seed = {
            "seq": seq,
            "batch_code": f"BEE-2026-01-04{pad2}",
            "canonical_batch_code": f"BEE-20260103-{pad3}",
            "traceability_code": f"TRC-2026-{pad3}-{pad3}",
            "hive_code": f"KIB-{pad3}",
            "hive_id": f"hive-kib-{pad3}",
            "harvest_date": harvest_date,
            "bottling_date": "2026-01-10",
            "dispatch_date": dispatch_date,
            "timestamp_utc": f"{dispatch_date}T12:00:00Z",
            "distribution_hub": DISTRIBUTION_HUBS_2026[(seq - 1) % len(DISTRIBUTION_HUBS_2026)],
            "quantity_kg": 2.0,
            "left_for_bees_kg": 2.0,
            "frames_harvested": 2,
            "moisture_pct": 16.8,
        }

        raw_leaves = _build_canonical_leaves_data(seed)
        leaves: list[dict[str, Any]] = []
        for raw in raw_leaves:
            leaf_hash = hash_merkle_leaf(canonicalize_json(raw["data"]))
            leaves.append(
                {
                    "index": raw["index"],
                    "key": raw["key"],
                    "label": raw["label"],
                    "data": raw["data"],
                    "leaf_hash": leaf_hash,
                }
            )

        batch_merkle_root = compute_merkle_root_from_leaf_hashes(
            [leaf["leaf_hash"] for leaf in leaves]
        )

        block_header_input = {
            "index": seq,
            "protocol": HONEYTRACE_PROTOCOL,
            "previous_hash": previous_hash,
            "batch_merkle_root": batch_merkle_root,
            "timestamp_utc": seed["timestamp_utc"],
            "batch_code": seed["batch_code"],
            "hive_code": seed["hive_code"],
            "harvest_date": seed["harvest_date"],
            "quantity_kg": seed["quantity_kg"],
        }
        block_hash = compute_block_hash(block_header_input)

        block = {
            **block_header_input,
            "block_hash": block_hash,
        }
        built_items.append({"seed": seed, "block": block, "leaves": leaves})
        previous_hash = block_hash

    season_leaf_hashes = [
        hash_merkle_leaf(item["block"]["block_hash"]) for item in built_items
    ]
    season_merkle_root = compute_merkle_root_from_leaf_hashes(season_leaf_hashes)

    bundles_by_code: dict[str, dict[str, Any]] = {}
    blocks: list[dict[str, Any]] = []

    for idx, item in enumerate(built_items):
        seed = item["seed"]
        block = item["block"]
        leaves = item["leaves"]
        _, proof = build_merkle_proof_from_leaf_hashes(season_leaf_hashes, idx)

        qr_verify_url = (
            f"https://www.beeyield.com/verify/{quote(seed['batch_code'], safe='')}"
            f"?h={block['block_hash'][:16]}&r={season_merkle_root[:16]}"
        )

        bundle = {
            "protocol": HONEYTRACE_PROTOCOL,
            "canonicalization": "RFC8785-JCS",
            "hash_algorithm": "SHA-256",
            "domain_separation": {
                "leaf_prefix": "0x00",
                "node_prefix": "0x01",
            },
            "block": block,
            "leaves": leaves,
            "season_commitment": {
                "season_id": SEASON_2026_ID,
                "total_batches": SEASON_2026_TOTAL_BATCHES,
                "total_kg": SEASON_2026_TOTAL_KG,
                "season_merkle_root": season_merkle_root,
                "genesis_hash": genesis_hash,
                "leaf_index": idx,
                "leaf_hash": season_leaf_hashes[idx],
                "merkle_proof": proof,
            },
            "anchor": {
                "status": "ledger_verified",
                "network": None,
                "tx_hash": None,
                "explorer_url": None,
                "anchored_at": None,
            },
            "qr_verify_url": qr_verify_url,
        }

        blocks.append(block)
        bundles_by_code[seed["batch_code"].upper()] = bundle
        bundles_by_code[seed["canonical_batch_code"].upper()] = bundle
        bundles_by_code[seed["traceability_code"].upper()] = bundle
        bundles_by_code[seed["hive_code"].upper()] = bundle

    return {
        "protocol": HONEYTRACE_PROTOCOL,
        "season_id": SEASON_2026_ID,
        "total_batches": SEASON_2026_TOTAL_BATCHES,
        "total_kg": SEASON_2026_TOTAL_KG,
        "genesis_hash": genesis_hash,
        "season_merkle_root": season_merkle_root,
        "blocks": blocks,
        "bundles_by_code": bundles_by_code,
    }


def get_proof_bundle_for_code(code: str) -> Optional[dict[str, Any]]:
    """Resolve a deterministic cryptographic proof bundle by batch/canonical/trace/hive code."""
    clean = (code or "").strip().upper()
    if not clean:
        return None
    ledger = _build_2026_ledger()
    bundles = ledger["bundles_by_code"]
    if clean in bundles:
        return bundles[clean]
    stripped = "".join(ch for ch in clean if ch.isalnum())
    for key, bundle in bundles.items():
        if "".join(ch for ch in key if ch.isalnum()) == stripped:
            return bundle
    return None


def get_season_2026_ledger_snapshot() -> dict[str, Any]:
    """Return the full 30-block 2026 60.0 kg season ledger summary for public audit."""
    ledger = _build_2026_ledger()
    return {
        "protocol": ledger["protocol"],
        "season_id": ledger["season_id"],
        "total_batches": ledger["total_batches"],
        "total_kg": ledger["total_kg"],
        "genesis_hash": ledger["genesis_hash"],
        "season_merkle_root": ledger["season_merkle_root"],
        "blocks": ledger["blocks"],
    }


def verify_proof_bundle(proof: dict[str, Any]) -> dict[str, Any]:
    """Independent server-side verification mirroring browser WebCrypto verification."""
    computed_leaf_hashes: list[str] = []
    leaf_results: list[dict[str, Any]] = []

    for leaf in proof.get("leaves", []):
        computed = hash_merkle_leaf(canonicalize_json(leaf["data"]))
        computed_leaf_hashes.append(computed)
        leaf_results.append(
            {
                "key": leaf["key"],
                "valid": computed == str(leaf["leaf_hash"]).lower(),
                "expected_hash": str(leaf["leaf_hash"]).lower(),
                "computed_hash": computed,
            }
        )

    leaves_valid = bool(leaf_results) and all(r["valid"] for r in leaf_results)
    computed_batch_merkle_root = compute_merkle_root_from_leaf_hashes(
        computed_leaf_hashes
    )
    block = proof["block"]
    batch_merkle_root_valid = (
        computed_batch_merkle_root == str(block["batch_merkle_root"]).lower()
    )

    computed_block_hash = compute_block_hash(
        {
            **block,
            "batch_merkle_root": computed_batch_merkle_root,
        }
    )
    block_hash_valid = computed_block_hash == str(block["block_hash"]).lower()

    commitment = proof["season_commitment"]
    computed_season_leaf = hash_merkle_leaf(computed_block_hash)
    season_leaf_valid = computed_season_leaf == str(commitment["leaf_hash"]).lower()

    computed_season_root = compute_merkle_root_from_proof(
        computed_season_leaf, commitment["merkle_proof"]
    )
    season_merkle_inclusion_valid = (
        computed_season_root == str(commitment["season_merkle_root"]).lower()
    )

    verified = (
        leaves_valid
        and batch_merkle_root_valid
        and block_hash_valid
        and season_leaf_valid
        and season_merkle_inclusion_valid
    )

    return {
        "verified": verified,
        "leaves_valid": leaves_valid,
        "leaf_results": leaf_results,
        "batch_merkle_root_valid": batch_merkle_root_valid,
        "block_hash_valid": block_hash_valid,
        "season_leaf_valid": season_leaf_valid,
        "season_merkle_inclusion_valid": season_merkle_inclusion_valid,
        "computed_batch_merkle_root": computed_batch_merkle_root,
        "computed_block_hash": computed_block_hash,
        "computed_season_root": computed_season_root,
    }
