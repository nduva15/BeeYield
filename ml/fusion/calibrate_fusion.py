"""
PRD-05 Shadow-Mode Calibration & False-Alarm Auditor (Pure NumPy)
=================================================================
Reads `services/ml-api/data/verified_field/fusion_calibration_log.jsonl`
(exported from PRD-08 Active Learning) and computes:
  - Brier Score & 10-bin Expected Calibration Error (ECE)
  - Field False-Alarm Rate per Hive per Month (PRD target <= 0.50)
  - Empirical calibrated EVENT_PRIORS per pathway

Usage:
    python ml/fusion/calibrate_fusion.py \
        --log services/ml-api/data/verified_field/fusion_calibration_log.jsonl \
        --days 30
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Dict, List

import numpy as np


def compute_ece(probs: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> float:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(probs.size, 1)
    for i in range(n_bins):
        mask = (probs >= edges[i]) & (probs < edges[i + 1] if i < n_bins - 1 else probs <= edges[i + 1])
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(labels[mask])) - float(np.mean(probs[mask])))
    return float(ece)


ALLOWED_VERIFICATION_STATUSES = frozenset({"farmer_verified", "corroborated_multimodal"})
UNTRUSTED_AUTO_SOURCES = frozenset(
    {
        "raw_llm",
        "llm_unverified",
        "ceba_chat",
        "beevision",
        "framesense",
        "fusion_disagreement",
        "uncorroborated_single_sensor",
    }
)


def _is_verified_calibration_record(record: dict) -> bool:
    """
    Keep legacy logs without `verification_status` (when explicit boolean
    `is_true_positive` or verified `verdict` is present) and verified records in
    `{"farmer_verified", "corroborated_multimodal"}`, while excluding
    unverified/pending/unsure entries and raw LLM/single-sensor self-promotions.
    """
    verdict = str(record.get("verdict", "")).strip().lower()
    farmer_ver = str(record.get("farmer_verification", "")).strip().lower()
    if verdict == "unsure" or farmer_ver == "unsure":
        return False

    status = ""
    if "verification_status" in record:
        raw_status = record["verification_status"]
        if raw_status is None:
            return False
        status = str(raw_status).strip().lower()
        if status not in ALLOWED_VERIFICATION_STATUSES:
            return False

    source = str(record.get("source", "")).strip().lower()
    if source in UNTRUSTED_AUTO_SOURCES and status != "farmer_verified":
        return False

    if "is_true_positive" in record:
        if not isinstance(record["is_true_positive"], bool):
            return False
    elif verdict not in {"confirmed", "false_alarm"}:
        return False

    raw_prob = record.get("fused_probability", 0.0)
    try:
        prob_val = float(raw_prob)
    except (TypeError, ValueError):
        return False
    if not np.isfinite(prob_val):
        return False

    return True


def _record_is_true_positive(record: dict) -> bool:
    if isinstance(record.get("is_true_positive"), bool):
        return record["is_true_positive"]
    return str(record.get("verdict", "")).strip().lower() == "confirmed"


def calibrate_from_log(log_path: Path, observation_days: float = 30.0) -> Dict[str, object]:
    records: List[dict] = []
    if log_path.exists():
        for line in log_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            item = json.loads(line)
            if _is_verified_calibration_record(item):
                records.append(item)

    if not records:
        return {
            "total_records": 0,
            "brier_score": None,
            "ece_10bin": None,
            "false_alarms_per_hive_per_month": 0.0,
            "meets_prd_target": False,
            "recommended_priors": {},
        }

    probs = np.clip(
        np.array([float(r.get("fused_probability", 0.0)) for r in records], dtype=np.float64),
        0.0,
        1.0,
    )
    y_true = np.array([1.0 if _record_is_true_positive(r) else 0.0 for r in records], dtype=np.float64)
    brier = float(np.mean((probs - y_true) ** 2))
    ece = compute_ece(probs, y_true)

    hives = {str(r.get("hive_id", "unknown")) for r in records}
    sms_sent = np.array(
        [
            bool(r["sms_dispatched"])
            if ("sms_dispatched" in r and r["sms_dispatched"] is not None)
            else (float(r.get("fused_probability", 0.0)) >= 0.80)
            for r in records
        ],
        dtype=bool,
    )
    false_alarms = int(np.sum(sms_sent & (y_true < 0.5)))
    months = max(observation_days / 30.0, 1.0 / 30.0)
    fa_rate = false_alarms / max(len(hives) * months, 1e-6)

    by_label: Dict[str, List[float]] = defaultdict(list)
    for r in records:
        lbl = str(r.get("predicted_label", "unknown"))
        by_label[lbl].append(1.0 if _record_is_true_positive(r) else 0.0)

    # Empirical Bayes smoothed priors (Beta(1, 9) weak prior to avoid 0/1 collapse)
    priors = {
        lbl: round((sum(vals) + 1.0) / (len(vals) + 10.0), 4)
        for lbl, vals in by_label.items()
    }

    return {
        "total_records": len(records),
        "unique_hives": len(hives),
        "brier_score": round(brier, 4),
        "ece_10bin": round(ece, 4),
        "false_alarms_per_hive_per_month": round(fa_rate, 3),
        "meets_prd_target": bool(fa_rate <= 0.50 and ece <= 0.04),
        "recommended_priors": priors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Calibrate PRD-05 Fusion from Verified Field Logs")
    parser.add_argument("--log", type=Path, default=Path("services/ml-api/data/verified_field/fusion_calibration_log.jsonl"))
    parser.add_argument("--days", type=float, default=30.0)
    args = parser.parse_args()
    report = calibrate_from_log(args.log, observation_days=args.days)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
