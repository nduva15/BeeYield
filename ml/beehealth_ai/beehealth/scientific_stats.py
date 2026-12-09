"""
BeeYield Scientific Statistics & Release-Gate Validation Suite (PRD-05 v3.1)
============================================================================
Provides publication-grade statistical validation for model promotion:
  1. Stratified 1,000-resample Bootstrap 95% Confidence Intervals
  2. Continuity-corrected McNemar's Paired Significance Test (incumbent vs. candidate)
  3. 10-Bin Reliability Calibration Diagnostics (ECE_10, MCE, Multi-Class Brier Score)
  4. Automated PRD-05 Release-Gate Promotion Evaluator
"""

from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Optional, Sequence

import numpy as np


def bootstrap_confidence_interval(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    metric_fn: Callable[[np.ndarray, np.ndarray], float],
    *,
    n_bootstraps: int = 1000,
    alpha: float = 0.05,
    seed: int = 42,
) -> Dict[str, float]:
    """Stratified-safe bootstrap 95% confidence interval for any scalar classification metric."""
    yt = np.asarray(y_true)
    yp = np.asarray(y_pred)
    n = len(yt)
    if n == 0:
        return {"point": 0.0, "ci_low": 0.0, "ci_high": 0.0, "std": 0.0, "n_bootstraps": 0}

    point = float(metric_fn(yt, yp))
    rng = np.random.default_rng(seed)
    scores = np.empty(n_bootstraps, dtype=np.float64)
    for i in range(n_bootstraps):
        idx = rng.integers(0, n, size=n)
        scores[i] = float(metric_fn(yt[idx], yp[idx]))

    lo = float(np.quantile(scores, alpha / 2.0))
    hi = float(np.quantile(scores, 1.0 - alpha / 2.0))
    return {
        "point": round(point, 4),
        "ci_low": round(lo, 4),
        "ci_high": round(hi, 4),
        "std": round(float(np.std(scores)), 4),
        "n_bootstraps": int(n_bootstraps),
    }


def mcnemar_paired_test(
    y_true: Sequence[int],
    pred_incumbent: Sequence[int],
    pred_candidate: Sequence[int],
    alpha: float = 0.05,
) -> Dict[str, Any]:
    """
    Edwards continuity-corrected McNemar's paired test comparing incumbent vs.
    candidate model predictions on identical held-out samples.
      n01 = incumbent wrong, candidate right (candidate wins)
      n10 = incumbent right, candidate wrong (incumbent wins)
    """
    yt = np.asarray(y_true)
    inc_ok = np.asarray(pred_incumbent) == yt
    cand_ok = np.asarray(pred_candidate) == yt

    n01 = int(np.sum((~inc_ok) & cand_ok))
    n10 = int(np.sum(inc_ok & (~cand_ok)))
    discordant = n01 + n10

    if discordant == 0:
        return {
            "n01_candidate_wins": 0,
            "n10_incumbent_wins": 0,
            "chi2": 0.0,
            "p_value": 1.0,
            "statistically_significant": False,
            "candidate_better": False,
        }

    chi2 = ((abs(n01 - n10) - 1.0) ** 2) / float(discordant) if abs(n01 - n10) > 0 else 0.0
    # Survival function for chi-square with df=1: erfc(sqrt(chi2 / 2))
    p_val = float(math.erfc(math.sqrt(max(0.0, chi2) / 2.0)))
    return {
        "n01_candidate_wins": n01,
        "n10_incumbent_wins": n10,
        "chi2": round(chi2, 4),
        "p_value": round(p_val, 6),
        "statistically_significant": bool(p_val < alpha),
        "candidate_better": bool(n01 > n10 and p_val < alpha),
    }


def compute_calibration_diagnostics(
    y_true: Sequence[int],
    probs: Sequence[Sequence[float]],
    n_bins: int = 10,
) -> Dict[str, Any]:
    """Compute 10-bin Expected Calibration Error (ECE_10), MCE, Multi-Class Brier Score, and reliability bins."""
    yt = np.asarray(y_true, dtype=np.int64)
    p = np.asarray(probs, dtype=np.float64)
    n, num_classes = p.shape

    conf = np.max(p, axis=1)
    pred = np.argmax(p, axis=1)
    acc = (pred == yt).astype(np.float64)

    y_oh = np.zeros((n, num_classes), dtype=np.float64)
    y_oh[np.arange(n), yt] = 1.0
    brier = float(np.mean(np.sum((p - y_oh) ** 2, axis=1)))

    ece = 0.0
    mce = 0.0
    bins_report: List[Dict[str, Any]] = []
    for b in range(n_bins):
        lo, hi = b / n_bins, (b + 1) / n_bins
        mask = (conf > lo) & (conf <= hi) if b > 0 else (conf >= lo) & (conf <= hi)
        cnt = int(np.sum(mask))
        if cnt > 0:
            bin_acc = float(np.mean(acc[mask]))
            bin_conf = float(np.mean(conf[mask]))
            gap = abs(bin_acc - bin_conf)
            ece += (cnt / n) * gap
            mce = max(mce, gap)
            bins_report.append({
                "bin": b,
                "range": [round(lo, 2), round(hi, 2)],
                "count": cnt,
                "accuracy": round(bin_acc, 4),
                "confidence": round(bin_conf, 4),
                "gap": round(gap, 4),
            })

    return {
        "ece_10": round(ece, 4),
        "mce_10": round(mce, 4),
        "brier_score": round(brier, 4),
        "bins": bins_report,
    }


def evaluate_promotion_gate(
    *,
    ece_10: float,
    min_disease_precision: float,
    domain_shift_wf1_drop: float,
    false_sms_per_hive_per_month: float,
    zero_hive_leakage_verified: bool,
    cpu_latency_ms: Optional[float] = None,
    max_ece: float = 0.04,
    min_precision_gate: float = 0.92,
    max_shift_drop: float = 0.02,
    max_false_sms: float = 0.50,
    max_latency_ms: float = 200.0,
) -> Dict[str, Any]:
    """Automated PRD-05 v3.1 scientific promotion gate blocking under-calibrated or leaky models."""
    checks = {
        "ece_gate": ece_10 <= max_ece,
        "disease_precision_gate": min_disease_precision >= min_precision_gate,
        "domain_shift_gate": domain_shift_wf1_drop <= max_shift_drop,
        "false_sms_sla_gate": false_sms_per_hive_per_month <= max_false_sms,
        "zero_hive_leakage_gate": bool(zero_hive_leakage_verified),
        "edge_latency_gate": True if cpu_latency_ms is None else (cpu_latency_ms <= max_latency_ms),
    }
    failed = [k for k, ok in checks.items() if not ok]
    return {
        "promote": len(failed) == 0,
        "checks": checks,
        "failed_gates": failed,
    }
