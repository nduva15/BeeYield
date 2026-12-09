"""
FrameSense Layer-2 Comb Cell Dataset QA & Leakage-Free Split Governance
=======================================================================
Consumes `ml/beehealth_ai/configs/comb_cell_cls_v3.yaml` and enforces:
  1. Mandatory discard-tag filtering (`occluded_by_bee_or_frame`,
     `unreadable_parallax_or_shadow`).
  2. Physical resolution & parallax-cone gates (`egg >= 8.0 px/mm` & inside
     central 60% cone, `healthy_larva >= 5.5 px/mm`, `suspected_disease_cell >= 4.5 px/mm`).
  3. Dual-annotator inter-rater reliability (Cohen's kappa >= 0.85 overall,
     >= 0.80 on egg + suspected_disease_cell).
  4. Zero-leakage Apiary/Hive-Disjoint splits:
       - Held-out calibration hives (`calibration_hive_fraction`, default 15%)
       - 5-fold StratifiedGroupKFold on remaining hives grouped by `(apiary_id, hive_id)`
       - Explicit zero-overlap assertion against optional INT8 calibration manifest.

Runs purely on Python standard library + NumPy + PyYAML + scikit-learn (no GPU required).
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass, field
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

import numpy as np
import yaml

from ml.beehealth_ai.beehealth.cell_analyzer import CELL_CLASS_NAMES


@dataclass
class DatasetQAReport:
    total_raw_records: int = 0
    kept_records: int = 0
    dropped_by_reason: Dict[str, int] = field(default_factory=dict)
    class_counts: Dict[str, int] = field(default_factory=dict)
    cohen_kappa_overall: Optional[float] = None
    cohen_kappa_egg_and_disease: Optional[float] = None
    kappa_gate_passed: bool = True
    unique_hives: int = 0
    calibration_hives: int = 0
    cv_hives: int = 0
    cv_folds_assigned: int = 0
    zero_hive_leakage_verified: bool = True
    zero_int8_overlap_verified: bool = True
    errors: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "total_raw_records": self.total_raw_records,
            "kept_records": self.kept_records,
            "dropped_by_reason": dict(self.dropped_by_reason),
            "class_counts": dict(self.class_counts),
            "cohen_kappa_overall": self.cohen_kappa_overall,
            "cohen_kappa_egg_and_disease": self.cohen_kappa_egg_and_disease,
            "kappa_gate_passed": self.kappa_gate_passed,
            "unique_hives": self.unique_hives,
            "calibration_hives": self.calibration_hives,
            "cv_hives": self.cv_hives,
            "cv_folds_assigned": self.cv_folds_assigned,
            "zero_hive_leakage_verified": self.zero_hive_leakage_verified,
            "zero_int8_overlap_verified": self.zero_int8_overlap_verified,
            "errors": list(self.errors),
        }


def compute_cohen_kappa(y_a: Sequence[str], y_b: Sequence[str]) -> float:
    """Computes unweighted Cohen's kappa between two categorical annotators."""
    if len(y_a) != len(y_b) or len(y_a) == 0:
        return 0.0
    n = float(len(y_a))
    labels = sorted(set(y_a) | set(y_b))
    agree = sum(1 for a, b in zip(y_a, y_b) if a == b)
    p_o = agree / n
    counts_a = Counter(y_a)
    counts_b = Counter(y_b)
    p_e = sum((counts_a[lbl] / n) * (counts_b[lbl] / n) for lbl in labels)
    if abs(1.0 - p_e) < 1e-12:
        return 1.0 if p_o >= 1.0 - 1e-12 else 0.0
    return float((p_o - p_e) / (1.0 - p_e))


def is_inside_parallax_cone(
    x_norm: float, y_norm: float, cone_radius_norm: float = 0.30
) -> bool:
    """Checks whether normalized cell coordinates lie inside the central perpendicular cone."""
    dist = math.hypot(float(x_norm) - 0.5, float(y_norm) - 0.5)
    return dist <= float(cone_radius_norm) + 1e-9


def filter_cell_records(
    records: Sequence[Dict[str, Any]],
    cfg: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], DatasetQAReport]:
    """
    Applies FS-CELL-v3.0 discard tags, physical px/mm resolution gates,
    egg parallax-cone gate, and dual-annotator Cohen's kappa verification.
    """
    report = DatasetQAReport(total_raw_records=len(records))
    ds_cfg = cfg.get("dataset", {})
    inf_cfg = cfg.get("inference", {})

    discard_tags: Set[str] = set(ds_cfg.get("discard_tags", []))
    qa_filters = ds_cfg.get("label_quality_filters", {})
    cone_radius = float(inf_cfg.get("egg_parallax_zone_radius_norm", 0.30))

    egg_min_px = float(qa_filters.get("egg_min_px_per_mm", 8.0))
    larva_min_px = float(qa_filters.get("larva_min_px_per_mm", 5.5))
    disease_min_px = float(qa_filters.get("disease_min_px_per_mm", 4.5))
    require_egg_cone = bool(qa_filters.get("egg_require_inside_parallax_cone", True))

    valid_classes = set(CELL_CLASS_NAMES)
    dropped: Counter[str] = Counter()
    kept: List[Dict[str, Any]] = []

    ann_a_all: List[str] = []
    ann_b_all: List[str] = []
    ann_a_crit: List[str] = []
    ann_b_crit: List[str] = []

    for rec in records:
        label = str(rec.get("primary_label", "")).strip()
        if label not in valid_classes:
            dropped["invalid_class_label"] += 1
            continue

        tags = set(rec.get("qc_tags") or [])
        if tags & discard_tags:
            dropped["discard_tag"] += 1
            continue

        # Track dual-annotator labels if present before resolution pruning
        if rec.get("annotator_a_label") and rec.get("annotator_b_label"):
            la = str(rec["annotator_a_label"]).strip()
            lb = str(rec["annotator_b_label"]).strip()
            ann_a_all.append(la)
            ann_b_all.append(lb)
            if la in {"egg", "suspected_disease_cell"} or lb in {"egg", "suspected_disease_cell"}:
                ann_a_crit.append(la)
                ann_b_crit.append(lb)

        px_per_mm = rec.get("px_per_mm")
        px_val = float(px_per_mm) if px_per_mm is not None else None

        if label == "egg":
            if px_val is None or px_val < egg_min_px:
                dropped["egg_below_min_px_per_mm"] += 1
                continue
            if require_egg_cone:
                x_norm = rec.get("x_norm")
                y_norm = rec.get("y_norm")
                if x_norm is None or y_norm is None or not is_inside_parallax_cone(
                    float(x_norm), float(y_norm), cone_radius
                ):
                    dropped["egg_outside_parallax_cone"] += 1
                    continue
        elif label == "healthy_larva":
            if px_val is not None and px_val < larva_min_px:
                dropped["larva_below_min_px_per_mm"] += 1
                continue
        elif label == "suspected_disease_cell":
            if px_val is not None and px_val < disease_min_px:
                dropped["disease_below_min_px_per_mm"] += 1
                continue

        if not rec.get("apiary_id") or not rec.get("hive_id"):
            dropped["missing_group_id"] += 1
            continue

        kept.append(dict(rec))

    report.kept_records = len(kept)
    report.dropped_by_reason = dict(dropped)
    report.class_counts = dict(Counter(r["primary_label"] for r in kept))

    # Inter-rater reliability gate
    min_kappa_all = float(qa_filters.get("min_cohen_kappa_overall", 0.85))
    min_kappa_crit = float(qa_filters.get("min_cohen_kappa_egg_and_disease", 0.80))

    if ann_a_all:
        report.cohen_kappa_overall = round(compute_cohen_kappa(ann_a_all, ann_b_all), 4)
        if report.cohen_kappa_overall < min_kappa_all:
            report.kappa_gate_passed = False
            report.errors.append(
                f"Overall Cohen's kappa {report.cohen_kappa_overall:.4f} < {min_kappa_all:.2f}"
            )
    if ann_a_crit:
        report.cohen_kappa_egg_and_disease = round(
            compute_cohen_kappa(ann_a_crit, ann_b_crit), 4
        )
        if report.cohen_kappa_egg_and_disease < min_kappa_crit:
            report.kappa_gate_passed = False
            report.errors.append(
                f"Egg+Disease Cohen's kappa {report.cohen_kappa_egg_and_disease:.4f} < {min_kappa_crit:.2f}"
            )

    return kept, report


def assign_hive_disjoint_splits(
    records: List[Dict[str, Any]],
    cfg: Dict[str, Any],
    report: DatasetQAReport,
    int8_calib_sample_ids: Optional[Set[str]] = None,
) -> List[Dict[str, Any]]:
    """
    Assigns every record to either:
      - `split = "calibration"` (disjoint held-out hives for Temperature Scaling), OR
      - `split = "cv"` with `cv_fold in [0, cv_folds - 1]` via StratifiedGroupKFold
        strictly grouped by `(apiary_id, hive_id)`.
    """
    if not records:
        return []

    split_cfg = cfg.get("split_governance", {})
    cv_folds = int(split_cfg.get("cv_folds", 5))
    calib_frac = float(split_cfg.get("calibration_hive_fraction", 0.15))
    seed = int(cfg.get("experiment", {}).get("seed", 42))

    # Group by (apiary_id, hive_id)
    hive_to_indices: Dict[str, List[int]] = defaultdict(list)
    for idx, rec in enumerate(records):
        group_id = f"{rec['apiary_id']}::{rec['hive_id']}"
        hive_to_indices[group_id].append(idx)

    all_hives = sorted(hive_to_indices.keys())
    report.unique_hives = len(all_hives)

    rng = np.random.default_rng(seed)
    shuffled_hives = list(all_hives)
    rng.shuffle(shuffled_hives)

    n_calib = max(1, int(round(len(all_hives) * calib_frac))) if len(all_hives) > cv_folds else 0
    if len(all_hives) - n_calib < cv_folds and len(all_hives) >= cv_folds:
        n_calib = max(0, len(all_hives) - cv_folds)

    calib_hives: Set[str] = set(shuffled_hives[:n_calib])
    cv_hives_list = [h for h in shuffled_hives[n_calib:]]
    report.calibration_hives = len(calib_hives)
    report.cv_hives = len(cv_hives_list)

    out: List[Dict[str, Any]] = [dict(r) for r in records]
    cv_indices: List[int] = []
    cv_labels: List[str] = []
    cv_groups: List[str] = []

    for idx, rec in enumerate(out):
        group_id = f"{rec['apiary_id']}::{rec['hive_id']}"
        rec["group_id"] = group_id
        if group_id in calib_hives:
            rec["split"] = "calibration"
            rec["cv_fold"] = -1
        else:
            rec["split"] = "cv"
            cv_indices.append(idx)
            cv_labels.append(str(rec["primary_label"]))
            cv_groups.append(group_id)

    effective_folds = min(cv_folds, len(set(cv_groups)))
    report.cv_folds_assigned = effective_folds

    if effective_folds >= 2 and cv_indices:
        from sklearn.model_selection import StratifiedGroupKFold

        sgkf = StratifiedGroupKFold(n_splits=effective_folds)
        X_dummy = np.zeros((len(cv_indices), 1), dtype=np.int8)
        y_arr = np.asarray(cv_labels)
        g_arr = np.asarray(cv_groups)
        for fold_idx, (_train_pos, val_pos) in enumerate(sgkf.split(X_dummy, y_arr, g_arr)):
            for p in val_pos:
                out[cv_indices[int(p)]]["cv_fold"] = fold_idx
    else:
        for i in cv_indices:
            out[i]["cv_fold"] = 0

    # Hard verification: zero hive leakage across folds & calibration
    fold_hives: Dict[int, Set[str]] = defaultdict(set)
    for rec in out:
        if rec["split"] == "cv":
            fold_hives[int(rec["cv_fold"])].add(rec["group_id"])

    seen_hives: Set[str] = set(calib_hives)
    for f_idx, h_set in fold_hives.items():
        overlap = seen_hives & h_set
        if overlap:
            report.zero_hive_leakage_verified = False
            report.errors.append(
                f"Hive leakage detected in fold {f_idx}: {sorted(overlap)[:5]}"
            )
        seen_hives |= h_set

    # Hard verification: zero overlap with INT8 calibration sample IDs
    if int8_calib_sample_ids:
        cv_sample_ids = {
            str(rec.get("sample_id"))
            for rec in out
            if rec["split"] == "cv" and rec.get("sample_id") is not None
        }
        overlap_ids = cv_sample_ids & int8_calib_sample_ids
        if overlap_ids:
            report.zero_int8_overlap_verified = False
            report.errors.append(
                f"INT8 calibration overlap detected on {len(overlap_ids)} CV samples."
            )

    return out


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            records.append(json.loads(line))
    return records


def write_jsonl(path: Path, records: Sequence[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="FrameSense FS-CELL-v3.0 dataset QA and hive-disjoint split generator."
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("ml/beehealth_ai/configs/comb_cell_cls_v3.yaml"),
    )
    parser.add_argument("--input-manifest", type=Path, required=True)
    parser.add_argument("--output-manifest", type=Path, required=True)
    parser.add_argument("--report-json", type=Path, required=True)
    parser.add_argument("--int8-calib-manifest", type=Path, default=None)
    args = parser.parse_args()

    cfg = yaml.safe_load(args.config.read_text(encoding="utf-8"))
    raw_records = load_jsonl(args.input_manifest)

    int8_ids: Optional[Set[str]] = None
    if args.int8_calib_manifest and args.int8_calib_manifest.exists():
        int8_ids = {
            str(r["sample_id"])
            for r in load_jsonl(args.int8_calib_manifest)
            if r.get("sample_id") is not None
        }

    kept, report = filter_cell_records(raw_records, cfg)
    split_records = assign_hive_disjoint_splits(kept, cfg, report, int8_calib_sample_ids=int8_ids)

    write_jsonl(args.output_manifest, split_records)
    args.report_json.parent.mkdir(parents=True, exist_ok=True)
    args.report_json.write_text(json.dumps(report.to_dict(), indent=2), encoding="utf-8")

    print(json.dumps(report.to_dict(), indent=2))
    if not (report.kappa_gate_passed and report.zero_hive_leakage_verified and report.zero_int8_overlap_verified):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
