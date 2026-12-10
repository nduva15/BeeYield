"""
BeeVision Scientific Biometrics, Uncertainty & COLOSS BEEBOOK Protocol Module (BV-SCI-PRD-v3.1)
================================================================================================
Implements peer-reviewed apicultural and statistical calculations:
  1. 95% Wilson Score Confidence Interval for visual Varroa ILE (handles small-N bee counts).
  2. Shannon Predictive Entropy (bits) for calibrated uncertainty quantification.
  3. COLOSS BEEBOOK / HBHC Varroa IPM Tier classification (<2%, 2-3%, >3%).
  4. Liebefeld Colony Population Estimation (Imdorf et al., 1987) adapted for
     Langstroth, Kenyan Top-Bar Hive (KTBH), and traditional Log combs.
"""

from __future__ import annotations

import math
from typing import Any, Dict, Literal, Sequence, Tuple

CLINICAL_DISCLOSURE = (
    "Screening alert only: BeeVision and Edge Sound do not replace confirmatory "
    "physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa "
    "treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or "
    "refractometer <18.5% honey moisture testing)."
)

# Effective single-side adult bee capacity at 100% comb coverage (Imdorf et al. 1987; A. m. scutellata adjusted)
LIEBEFELDT_BEES_PER_FULL_SIDE: Dict[str, Tuple[int, int]] = {
    "langstroth": (1100, 1450),
    "ktbh": (850, 1150),
    "log": (650, 950),
}


def compute_wilson_ci_95(
    positives: int,
    total: int,
    z: float = 1.959963984540054,
) -> Tuple[float, float]:
    """
    Compute the 95% Wilson score confidence interval (returned as percentages [0..100])
    for visual phoretic Varroa infestation rate `positives / total`.
    """
    n = int(total)
    k = max(0, min(int(positives), n))
    if n <= 0:
        return (0.0, 0.0)

    p = k / float(n)
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    margin = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    lo = max(0.0, center - margin) * 100.0
    hi = min(1.0, center + margin) * 100.0
    return (round(lo, 2), round(hi, 2))


def compute_shannon_entropy_bits(probs: Sequence[float]) -> float:
    """Compute Shannon predictive entropy H(p) in bits (log2)."""
    vals = [max(0.0, float(p)) for p in probs]
    total = sum(vals)
    if total <= 1e-12:
        return 0.0
    entropy = 0.0
    for v in vals:
        p = v / total
        if p > 1e-12:
            entropy -= p * math.log2(p)
    return round(float(entropy), 4)


def classify_coloss_varroa_tier(ile_pct: float) -> Dict[str, str]:
    """
    Map visual phoretic Varroa rate (%) to COLOSS BEEBOOK / HBHC IPM action tiers.
    Always reminds farmers that visual phoretic counts require 300-bee alcohol/soap wash confirmation.
    """
    rate = max(0.0, float(ile_pct))
    if rate > 3.0:
        return {
            "coloss_tier": "Tier 3 — Colony Loss Risk (>3%)",
            "coloss_protocol": (
                "Immediate confirmatory 300-bee alcohol/soap wash required; apply honey-flow-safe "
                "organic IPM treatment (oxalic/formic/thymol) if wash confirms >=3%."
            ),
        }
    if rate >= 2.0:
        return {
            "coloss_tier": "Tier 2 — Caution / Monitoring (2–3%)",
            "coloss_protocol": (
                "Schedule a 300-bee alcohol/soap wash within 7 days and inspect drone brood cappings "
                "before mite load escalates."
            ),
        }
    return {
        "coloss_tier": "Tier 1 — Acceptable (<2%)",
        "coloss_protocol": (
            "Visual phoretic load is below 2%; continue routine 14–21 day non-disruptive monitoring "
            "and seasonal 300-bee alcohol/soap wash checks."
        ),
    }


def estimate_liebefeld_population(
    comb_coverage_pct: float,
    hive_type: Literal["langstroth", "ktbh", "log"] = "langstroth",
    sides_inspected: int = 1,
) -> Dict[str, Any]:
    """
    Estimate bounded adult bee population from comb coverage (%) using the
    Liebefeld method (Imdorf et al., 1987), adapted for East African hive geometries.
    """
    cov = max(0.0, min(100.0, float(comb_coverage_pct))) / 100.0
    sides = max(1, int(sides_inspected))
    lo_per_side, hi_per_side = LIEBEFELDT_BEES_PER_FULL_SIDE.get(
        hive_type.lower(), LIEBEFELDT_BEES_PER_FULL_SIDE["langstroth"]
    )
    est_min = int(round(cov * lo_per_side * sides))
    est_max = int(round(cov * hi_per_side * sides))
    return {
        "hive_type": hive_type.lower(),
        "sides_inspected": sides,
        "comb_coverage_pct": round(cov * 100.0, 1),
        "estimated_bees_min": est_min,
        "estimated_bees_max": est_max,
        "method": "Liebefeld (Imdorf et al., 1987; A. m. scutellata adjusted)",
    }


def build_scientific_metrics_payload(
    *,
    varroa_positive_bees: int,
    tracked_unique_bees: int,
    class_probabilities: Sequence[float],
    sharpness_tenengrad: float = 0.0,
    glare_pct: float = 0.0,
    optical_quality_score: float = 0.0,
    optical_gate_passed: bool = True,
) -> Dict[str, Any]:
    """Build the exact `ScientificMetrics` payload consumed by BeeVisionDotCanvas.tsx."""
    ile_pct = (
        round((varroa_positive_bees / float(tracked_unique_bees)) * 100.0, 2)
        if tracked_unique_bees > 0
        else 0.0
    )
    ci_lo, ci_hi = compute_wilson_ci_95(varroa_positive_bees, tracked_unique_bees)
    entropy_bits = compute_shannon_entropy_bits(class_probabilities)
    coloss = classify_coloss_varroa_tier(ile_pct)

    return {
        "optical_quality": {
            "gate_passed": bool(optical_gate_passed),
            "sharpness_tenengrad": round(float(sharpness_tenengrad), 1),
            "glare_pct": round(float(glare_pct), 2),
            "quality_score": round(float(optical_quality_score), 3),
        },
        "varroa_ile_pct": ile_pct,
        "varroa_ci_95_pct": [ci_lo, ci_hi],
        "mean_entropy_bits": entropy_bits,
        "coloss_tier": coloss["coloss_tier"],
        "coloss_protocol": coloss["coloss_protocol"],
        "clinical_disclosure": CLINICAL_DISCLOSURE,
    }
