"""
BeeYield 30-Day Makueni Shadow Pilot SLA Evaluator (Step #5)
=============================================================
Evaluates continuous multi-hive field logs (e.g., 20 Apisense + PLIP hives across
30 days) against BeeYield's production release gates (PRD-05 & PRD-06):
  1. End-to-End Field False SMS Alarm Rate <= 0.5 false alerts / hive / month
  2. Calibrated Probability ECE (10-bin) <= 0.05
  3. Agreement vs. Physical Ground Truth (300-bee wash / qPCR / 1-reply SMS):
     Precision, Recall, F1, and Cohen's Kappa.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Sequence

import numpy as np


@dataclass(frozen=True)
class ShadowPilotEvent:
    hive_id: str
    event_status: str
    fused_probability: float
    sms_dispatched: bool
    ground_truth_confirmed: bool  # True = verified real event, False = verified false alarm


def compute_ece_binary(probs: Sequence[float], labels: Sequence[int], n_bins: int = 10) -> float:
    """Computes 10-bin Expected Calibration Error (ECE) on binary alert probabilities."""
    if not probs:
        return 0.0
    p = np.clip(np.asarray(probs, dtype=np.float64), 0.0, 1.0)
    y = np.asarray(labels, dtype=np.float64)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = float(len(p))
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        mask = (p >= lo) & (p <= hi if i == n_bins - 1 else p < hi)
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(y[mask])) - float(np.mean(p[mask])))
    return round(float(ece), 4)


def evaluate_shadow_pilot(
    events: Sequence[ShadowPilotEvent],
    *,
    num_hives: int = 20,
    duration_days: float = 30.0,
    max_false_sms_per_hive_month: float = 0.5,
    max_ece: float = 0.05,
) -> Dict[str, Any]:
    """Computes full PRD-05/PRD-06 30-day shadow pilot metrics and release-gate verdict."""
    months = max(duration_days / 30.0, 1e-6)
    hives = max(num_hives, 1)

    dispatched = [e for e in events if e.sms_dispatched]
    tp = sum(1 for e in dispatched if e.ground_truth_confirmed)
    fp = sum(1 for e in dispatched if not e.ground_truth_confirmed)
    fn = sum(1 for e in events if (not e.sms_dispatched) and e.ground_truth_confirmed)
    tn = sum(1 for e in events if (not e.sms_dispatched) and (not e.ground_truth_confirmed))

    false_sms_rate = round(fp / (hives * months), 4)
    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 1.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 1.0
    f1 = round((2 * precision * recall) / (precision + recall), 4) if (precision + recall) > 0 else 0.0

    # Cohen's Kappa agreement
    total = tp + fp + fn + tn
    if total > 0:
        p_o = (tp + tn) / total
        p_yes = ((tp + fp) / total) * ((tp + fn) / total)
        p_no = ((tn + fn) / total) * ((tn + fp) / total)
        p_e = p_yes + p_no
        kappa = round((p_o - p_e) / (1.0 - p_e), 4) if abs(1.0 - p_e) > 1e-9 else 1.0
    else:
        kappa = 1.0

    ece = compute_ece_binary(
        [e.fused_probability for e in events],
        [1 if e.ground_truth_confirmed else 0 for e in events],
    )

    gate_false_alarm = false_sms_rate <= max_false_sms_per_hive_month
    gate_ece = ece <= max_ece
    release_ready = bool(len(events) > 0 and gate_false_alarm and gate_ece)

    return {
        "num_hives": hives,
        "duration_days": duration_days,
        "total_events_evaluated": len(events),
        "sms_dispatched_count": len(dispatched),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "false_sms_per_hive_per_month": false_sms_rate,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "cohens_kappa": kappa,
        "ece_10bin": ece,
        "gates": {
            "false_sms_sla_passed": gate_false_alarm,
            "ece_calibration_passed": gate_ece,
        },
        "release_ready": release_ready,
    }
