"""
Tests for BeeYield HoneyTrace Deterministic SHA-256 & Merkle Ledger (`api/_traceability_ledger.py`)
and Vercel FastAPI traceability endpoints (`api/index.py`).
"""
from __future__ import annotations

import copy
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from api._traceability_ledger import (  # noqa: E402
    HONEYTRACE_PROTOCOL,
    SEASON_2026_ID,
    SEASON_2026_TOTAL_BATCHES,
    SEASON_2026_TOTAL_KG,
    canonicalize_json,
    compute_genesis_hash,
    get_proof_bundle_for_code,
    get_season_2026_ledger_snapshot,
    hash_merkle_leaf,
    hash_merkle_node,
    verify_proof_bundle,
)
from api.index import app  # noqa: E402


def test_rfc8785_jcs_canonicalization_parity():
    payload = {
        "z": 2.0,
        "a": "Kibwezi",
        "nested": {"b": -2.4167, "a": 60.0, "c": 0.0},
        "arr": [1.0, 16.8, True, False, None],
    }
    expected = (
        '{"a":"Kibwezi","arr":[1,16.8,true,false,null],'
        '"nested":{"a":60,"b":-2.4167,"c":0},"z":2}'
    )
    assert canonicalize_json(payload) == expected


def test_rfc6962_domain_separation():
    leaf = hash_merkle_leaf("hello")
    assert len(leaf) == 64
    node = hash_merkle_node(leaf, leaf)
    assert len(node) == 64
    assert node != hash_merkle_leaf(leaf + leaf)


def test_2026_season_ledger_strictly_30_batches_60kg_and_linked():
    snapshot = get_season_2026_ledger_snapshot()
    assert snapshot["protocol"] == HONEYTRACE_PROTOCOL
    assert snapshot["season_id"] == SEASON_2026_ID
    assert snapshot["total_batches"] == SEASON_2026_TOTAL_BATCHES == 30
    assert snapshot["total_kg"] == SEASON_2026_TOTAL_KG == 60.0
    assert len(snapshot["blocks"]) == 30

    total_kg = sum(b["quantity_kg"] for b in snapshot["blocks"])
    assert total_kg == 60.0

    genesis = compute_genesis_hash()
    assert snapshot["genesis_hash"] == genesis

    prev = genesis
    for idx, block in enumerate(snapshot["blocks"], start=1):
        assert block["index"] == idx
        assert block["batch_code"] == f"BEE-2026-01-04{idx:02d}"
        assert block["hive_code"] == f"KIB-{idx:03d}"
        assert block["quantity_kg"] == 2.0
        assert block["previous_hash"] == prev
        assert len(block["block_hash"]) == 64
        assert len(block["batch_merkle_root"]) == 64
        prev = block["block_hash"]


def test_all_30_batches_verify_and_have_6_leaves_and_5_step_merkle_proof():
    expected_leaf_keys = [
        "origin_identity",
        "hive_colony",
        "harvest_quality",
        "sustainability_ipm",
        "microclimate_forage",
        "custody_epcis",
    ]
    roots = set()

    for seq in range(1, 31):
        code = f"BEE-2026-01-04{seq:02d}"
        bundle = get_proof_bundle_for_code(code)
        assert bundle is not None
        assert len(bundle["leaves"]) == 6
        assert [leaf["key"] for leaf in bundle["leaves"]] == expected_leaf_keys
        assert len(bundle["season_commitment"]["merkle_proof"]) == 5
        assert bundle["anchor"]["status"] == "ledger_verified"
        assert bundle["anchor"]["tx_hash"] is None
        assert bundle["anchor"]["explorer_url"] is None
        assert f"https://www.beeyield.com/verify/{code}?h=" in bundle["qr_verify_url"]

        roots.add(bundle["season_commitment"]["season_merkle_root"])
        result = verify_proof_bundle(bundle)
        assert result["verified"] is True
        assert result["leaves_valid"] is True
        assert result["batch_merkle_root_valid"] is True
        assert result["block_hash_valid"] is True
        assert result["season_leaf_valid"] is True
        assert result["season_merkle_inclusion_valid"] is True

    # All 30 batches commit to the exact same 2026 60 kg season Merkle root
    assert len(roots) == 1


def test_code_alias_resolution():
    b_retail = get_proof_bundle_for_code("BEE-2026-01-0420")
    b_date = get_proof_bundle_for_code("BEE-20260103-020")
    b_trace = get_proof_bundle_for_code("TRC-2026-020-020")
    b_hive = get_proof_bundle_for_code("KIB-020")
    assert b_retail is not None
    assert b_retail["block"]["block_hash"] == b_date["block"]["block_hash"]
    assert b_retail["block"]["block_hash"] == b_trace["block"]["block_hash"]
    assert b_retail["block"]["block_hash"] == b_hive["block"]["block_hash"]


@pytest.mark.parametrize(
    "tamper_kind",
    ["leaf_data", "batch_merkle_root", "block_hash", "season_proof_sibling"],
)
def test_one_byte_tampering_breaks_verification(tamper_kind: str):
    bundle = copy.deepcopy(get_proof_bundle_for_code("BEE-2026-01-0420"))
    assert bundle is not None

    if tamper_kind == "leaf_data":
        bundle["leaves"][2]["data"]["moisture_pct"] = 16.9
    elif tamper_kind == "batch_merkle_root":
        orig = bundle["block"]["batch_merkle_root"]
        flipped = ("0" if orig[0] != "0" else "1") + orig[1:]
        bundle["block"]["batch_merkle_root"] = flipped
    elif tamper_kind == "block_hash":
        orig = bundle["block"]["block_hash"]
        flipped = ("0" if orig[0] != "0" else "1") + orig[1:]
        bundle["block"]["block_hash"] = flipped
    elif tamper_kind == "season_proof_sibling":
        orig = bundle["season_commitment"]["merkle_proof"][0]["hash"]
        flipped = ("0" if orig[0] != "0" else "1") + orig[1:]
        bundle["season_commitment"]["merkle_proof"][0]["hash"] = flipped

    result = verify_proof_bundle(bundle)
    assert result["verified"] is False


def test_api_endpoints_return_real_crypto_proof_and_ledger():
    client = TestClient(app)

    r_code = client.get("/api/v1/traceability/code/BEE-2026-01-0420")
    assert r_code.status_code == 200
    body = r_code.json()
    assert body["batch_code"] == "BEE-2026-01-0420"
    assert body["blockchain_verified"] is True
    assert body["crypto_proof"] is not None
    assert body["blockchain_status"]["block_hash"] == body["crypto_proof"]["block"]["block_hash"]
    assert body["blockchain_status"]["polygon"]["tx_hash"] is None
    assert verify_proof_bundle(body["crypto_proof"])["verified"] is True

    r_proof = client.get("/api/v1/traceability/proof/BEE-2026-01-0420?download=true")
    assert r_proof.status_code == 200
    assert "HoneyTrace-Proof-BEE-2026-01-0420.json" in r_proof.headers.get("content-disposition", "")
    proof_body = r_proof.json()
    assert proof_body["server_verification"]["verified"] is True
    assert proof_body["crypto_proof"]["block"]["block_hash"] == body["crypto_proof"]["block"]["block_hash"]

    r_ledger = client.get("/api/v1/traceability/ledger/2026")
    assert r_ledger.status_code == 200
    ledger_body = r_ledger.json()
    assert ledger_body["total_batches"] == 30
    assert ledger_body["total_kg"] == 60.0
    assert len(ledger_body["blocks"]) == 30

    r_404 = client.get("/api/v1/traceability/proof/BEE-2026-01-9999")
    assert r_404.status_code == 404
