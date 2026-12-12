"""
Automated Scientific PRD Verification Suite (BV-SCI-PRD-v3.1).
Covers:
  - 95% Wilson score CI for Varroa ILE (small-N vs large-N interval tightening)
  - Shannon predictive entropy (bits)
  - COLOSS BEEBOOK / HBHC Varroa IPM tiering & clinical disclosure
  - Liebefeld colony population bounds (Langstroth / KTBH / Log)
  - Paired Kenyan field validation study audit (correlation, Brood Solidity MAE <= 4.0%,
    strata coverage, and strict hive-disjoint leakage detection)
  - Vercel edge API scientific_metrics payload contract
"""

from __future__ import annotations

import pytest

from api._image_edge import _build_analysis_response
from ml.beehealth_ai.beehealth.scientific_metrics import (
    CLINICAL_DISCLOSURE,
    build_scientific_metrics_payload,
    classify_coloss_varroa_tier,
    compute_shannon_entropy_bits,
    compute_wilson_ci_95,
    estimate_liebefeld_population,
)
from ml.beehealth_ai.scripts.field_validation_protocol import (
    PairedFieldSession,
    audit_paired_field_study,
)


def test_wilson_ci_95_small_vs_large_sample_tightening() -> None:
    lo_small, hi_small = compute_wilson_ci_95(positives=2, total=20)
    lo_large, hi_large = compute_wilson_ci_95(positives=20, total=200)
    assert lo_small < 10.0 < hi_small
    assert lo_large < 10.0 < hi_large
    # 10x larger bee sample must yield a substantially tighter 95% CI
    assert (hi_large - lo_large) < (hi_small - lo_small) * 0.5
    assert compute_wilson_ci_95(0, 0) == (0.0, 0.0)


def test_shannon_entropy_coloss_tiers_and_liebefeld_bounds() -> None:
    # Uniform 4-class -> exactly 2.0 bits; certain -> 0.0 bits
    assert compute_shannon_entropy_bits([0.25, 0.25, 0.25, 0.25]) == pytest.approx(2.0, abs=1e-4)
    assert compute_shannon_entropy_bits([1.0, 0.0, 0.0, 0.0]) == 0.0

    assert "Tier 1" in classify_coloss_varroa_tier(1.2)["coloss_tier"]
    assert "Tier 2" in classify_coloss_varroa_tier(2.4)["coloss_tier"]
    assert "Tier 3" in classify_coloss_varroa_tier(4.1)["coloss_tier"]

    lg = estimate_liebefeld_population(80.0, hive_type="langstroth", sides_inspected=2)
    ktbh = estimate_liebefeld_population(80.0, hive_type="ktbh", sides_inspected=2)
    assert lg["estimated_bees_min"] > ktbh["estimated_bees_min"] > 0

    payload = build_scientific_metrics_payload(
        varroa_positive_bees=3,
        tracked_unique_bees=100,
        class_probabilities=[0.85, 0.05, 0.05, 0.05],
        sharpness_tenengrad=78.4,
        glare_pct=1.2,
        optical_quality_score=0.92,
    )
    assert payload["varroa_ile_pct"] == 3.0
    assert payload["clinical_disclosure"] == CLINICAL_DISCLOSURE


def test_paired_kenyan_field_validation_study_gates_and_leakage_detection() -> None:
    hive_types = ("langstroth", "ktbh", "log")
    lightings = ("dawn", "shade", "noon_glare", "dusk")

    sessions = []
    for i in range(60):
        split = "val" if i < 20 else ("calib" if i < 30 else "train")
        true_v = round(0.5 + (i % 10) * 0.6, 2)
        pred_v = round(true_v + (0.15 if i % 2 == 0 else -0.15), 2)
        true_b = float(65 + (i % 8) * 4)
        pred_b = true_b + (1.8 if i % 2 == 0 else -1.5)
        sessions.append(
            PairedFieldSession(
                session_id=f"S-{i:03d}",
                apiary_id=f"KBZ-AP-{i % 3}",
                hive_id=f"KBZ-{split.upper()}-{i:03d}",  # Strictly disjoint across splits
                hive_type=hive_types[i % 3],
                lighting_bucket=lightings[i % 4],
                predicted_varroa_ile_pct=pred_v,
                predicted_brood_solidity_pct=pred_b,
                wash_300_bees_mite_pct=true_v,
                manual_100_cell_brood_solidity_pct=true_b,
                split=split,
            )
        )

    rep = audit_paired_field_study(sessions, min_sessions_target=50)
    assert rep.hive_leakage_detected is False
    assert rep.brood_solidity_gate_passed is True
    assert rep.brood_solidity_mae_pct <= 4.0
    assert rep.varroa_pearson_r >= 0.95
    assert rep.missing_strata == ()
    assert rep.all_scientific_gates_passed is True

    # Injecting a leaked hive between train & val must fail the scientific gate
    leaked_sessions = list(sessions) + [
        PairedFieldSession(
            session_id="S-LEAK",
            apiary_id="KBZ-AP-0",
            hive_id="KBZ-VAL-000",  # Same hive as val!
            hive_type="ktbh",
            lighting_bucket="dawn",
            predicted_varroa_ile_pct=2.0,
            predicted_brood_solidity_pct=80.0,
            wash_300_bees_mite_pct=2.0,
            manual_100_cell_brood_solidity_pct=80.0,
            split="train",
        )
    ]
    rep_leak = audit_paired_field_study(leaked_sessions)
    assert rep_leak.hive_leakage_detected is True
    assert "KBZ-VAL-000" in rep_leak.leaked_hives
    assert rep_leak.all_scientific_gates_passed is False


def test_edge_api_emits_scientific_metrics_payload() -> None:
    resp = _build_analysis_response(
        parsed={
            "bee_count": 25,
            "predicted_health_class": "varroa_small_hive_beetles",
            "health_status": "Critical",
            "health_score": 32,
            "confidence": 0.91,
            "health_probabilities": {
                "healthy": 0.05,
                "varroa_small_hive_beetles": 0.91,
                "ant_problems": 0.01,
                "few_varroa_hive_beetles": 0.01,
                "hive_being_robbed": 0.01,
                "missing_queen": 0.01,
            },
            "detections": [
                {"label": "Varroa Mite", "health": "Varroa", "confidence": 0.92, "box_2d": [100, 100, 200, 200]},
            ],
            "recommendations": ["[Varroa & IPM Protocol] Run 300-bee alcohol/soap wash."],
        },
        processing_ms=120,
        model_version="beehealth-v3.1",
        image_size=(640, 480),
    )
    sci = resp["results"]["scientific_metrics"]
    assert sci["varroa_ile_pct"] == 4.0
    assert len(sci["varroa_ci_95_pct"]) == 2
    assert "Tier 3" in sci["coloss_tier"]
    assert sci["mean_entropy_bits"] >= 0.0
    assert "300-bee alcohol/soap wash" in sci["clinical_disclosure"]
