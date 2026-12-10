#!/usr/bin/env python3
"""
BeeVision Paired Kenyan Field Validation Study Protocol & Audit Harness (BV-SCI-PRD-v3.1)
=========================================================================================
Validates paired East African field inspection sessions (Kibwezi / Makueni) against
blind COLOSS BEEBOOK physical ground truth:
  1. Visual Varroa ILE (%) vs. 300-bee alcohol/soap wash ground truth (Pearson r, R^2, MAE).
  2. Predicted Capped-Brood Solidity (%) vs. manual 100-cell rhombus count (MAE <= 4.0%).
  3. Environmental & hive-architecture strata coverage (Langstroth, KTBH, Log x dawn/shade/noon_glare/dusk).
  4. Strict hive-disjoint split audit (zero train/val hive leakage).
"""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import asdict, dataclass
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

import numpy as np

REQUIRED_HIVE_TYPES = ("langstroth", "ktbh", "log")
REQUIRED_LIGHTING_BUCKETS = ("dawn", "shade", "noon_glare", "dusk")


@dataclass(frozen=True)
class PairedFieldSession:
    session_id: str
    apiary_id: str
    hive_id: str
    hive_type: str  # langstroth | ktbh | log
    lighting_bucket: str  # dawn | shade | noon_glare | dusk
    # Model predictions
    predicted_varroa_ile_pct: float
    predicted_brood_solidity_pct: float
    predicted_queen_present: Optional[bool] = None
    # Blind COLOSS BEEBOOK physical ground truth
    wash_300_bees_mite_pct: float = 0.0
    manual_100_cell_brood_solidity_pct: float = 0.0
    queen_or_fresh_eggs_confirmed: Optional[bool] = None
    split: str = "val"  # train | calib | val


@dataclass(frozen=True)
class FieldValidationReport:
    total_sessions: int
    unique_hives: int
    unique_apiaries: int
    meets_500_session_target: bool
    hive_leakage_detected: bool
    leaked_hives: Tuple[str, ...]
    varroa_pearson_r: float
    varroa_r2: float
    varroa_mae_pct: float
    brood_solidity_mae_pct: float
    brood_solidity_r2: float
    brood_solidity_gate_passed: bool  # MAE <= 4.0% (PRD-02 / Lee et al. 2019)
    hive_type_counts: Dict[str, int]
    lighting_bucket_counts: Dict[str, int]
    missing_strata: Tuple[str, ...]
    all_scientific_gates_passed: bool


def _pearson_and_r2(y_true: np.ndarray, y_pred: np.ndarray) -> Tuple[float, float]:
    if y_true.size < 2 or float(np.std(y_true)) < 1e-9 or float(np.std(y_pred)) < 1e-9:
        return 0.0, 0.0
    r = float(np.corrcoef(y_true, y_pred)[0, 1])
    ss_res = float(np.sum((y_true - y_pred) ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - (ss_res / max(ss_tot, 1e-9))
    return round(r, 4), round(r2, 4)


def audit_paired_field_study(
    sessions: Sequence[PairedFieldSession],
    brood_mae_gate_pct: float = 4.0,
    min_sessions_target: int = 500,
) -> FieldValidationReport:
    """Evaluate paired Kenyan field sessions against BV-SCI-PRD-v3.1 acceptance criteria."""
    if not sessions:
        raise ValueError("At least one PairedFieldSession is required for field validation audit.")

    # 1. Check strict hive-disjoint split integrity
    train_hives: Set[str] = {s.hive_id for s in sessions if s.split == "train"}
    calib_hives: Set[str] = {s.hive_id for s in sessions if s.split == "calib"}
    val_hives: Set[str] = {s.hive_id for s in sessions if s.split == "val"}
    leaked = sorted(
        train_hives.intersection(val_hives)
        | train_hives.intersection(calib_hives)
        | calib_hives.intersection(val_hives)
    )

    eval_sessions = [s for s in sessions if s.split == "val"] or list(sessions)

    # 2. Varroa ILE vs 300-bee alcohol/soap wash
    v_true = np.array([s.wash_300_bees_mite_pct for s in eval_sessions], dtype=np.float64)
    v_pred = np.array([s.predicted_varroa_ile_pct for s in eval_sessions], dtype=np.float64)
    v_r, v_r2 = _pearson_and_r2(v_true, v_pred)
    v_mae = round(float(np.mean(np.abs(v_true - v_pred))), 3)

    # 3. Brood Solidity vs manual 100-cell rhombus count
    b_true = np.array([s.manual_100_cell_brood_solidity_pct for s in eval_sessions], dtype=np.float64)
    b_pred = np.array([s.predicted_brood_solidity_pct for s in eval_sessions], dtype=np.float64)
    _, b_r2 = _pearson_and_r2(b_true, b_pred)
    b_mae = round(float(np.mean(np.abs(b_true - b_pred))), 3)
    brood_ok = b_mae <= brood_mae_gate_pct

    # 4. Strata coverage across hive types & East African lighting buckets
    ht_counts = Counter(s.hive_type.lower() for s in sessions)
    lb_counts = Counter(s.lighting_bucket.lower() for s in sessions)
    missing: List[str] = []
    for ht in REQUIRED_HIVE_TYPES:
        if ht_counts.get(ht, 0) == 0:
            missing.append(f"hive_type:{ht}")
    for lb in REQUIRED_LIGHTING_BUCKETS:
        if lb_counts.get(lb, 0) == 0:
            missing.append(f"lighting:{lb}")

    meets_target = len(sessions) >= min_sessions_target
    all_passed = bool(
        (not leaked)
        and brood_ok
        and len(missing) == 0
        and v_r >= 0.80
    )

    return FieldValidationReport(
        total_sessions=len(sessions),
        unique_hives=len({s.hive_id for s in sessions}),
        unique_apiaries=len({s.apiary_id for s in sessions}),
        meets_500_session_target=meets_target,
        hive_leakage_detected=bool(leaked),
        leaked_hives=tuple(leaked),
        varroa_pearson_r=v_r,
        varroa_r2=v_r2,
        varroa_mae_pct=v_mae,
        brood_solidity_mae_pct=b_mae,
        brood_solidity_r2=b_r2,
        brood_solidity_gate_passed=brood_ok,
        hive_type_counts=dict(ht_counts),
        lighting_bucket_counts=dict(lb_counts),
        missing_strata=tuple(missing),
        all_scientific_gates_passed=all_passed,
    )


def load_sessions_jsonl(path: Path) -> List[PairedFieldSession]:
    sessions: List[PairedFieldSession] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        raw = json.loads(line)
        sessions.append(PairedFieldSession(**raw))
    return sessions


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit paired Kenyan field validation study (BV-SCI-PRD-v3.1).")
    parser.add_argument("--sessions-jsonl", type=Path, required=True, help="JSONL file of PairedFieldSession records.")
    parser.add_argument("--out", type=Path, default=Path("artifacts/field_validation_report.json"))
    args = parser.parse_args()

    sessions = load_sessions_jsonl(args.sessions_jsonl)
    report = audit_paired_field_study(sessions)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(asdict(report), indent=2), encoding="utf-8")
    print(json.dumps(asdict(report), indent=2))
    return 0 if report.all_scientific_gates_passed else 2


if __name__ == "__main__":
    raise SystemExit(main())
