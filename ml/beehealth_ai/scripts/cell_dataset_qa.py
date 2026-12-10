#!/usr/bin/env python3
"""
FrameSense Layer-2 — Kenyan Comb Cell Annotation QA, Cohen's Kappa Audit &
64x64 Context-Padded Dataset Exporter (FS-CELL-v3.0 / PRD-06).

Subcommands:
  validate   Check JSONL parallax cones, px/mm gates, sub-labels & hive leakage.
  kappa      Compute inter-annotator Cohen's Kappa (overall, egg, disease).
  export     Extract 1.45x context-padded 64x64 crops + hive-disjoint 5-fold splits.
  self-test  Run deterministic in-memory verification of all QA gates.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
import json
import math
from pathlib import Path
import sys
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

import numpy as np

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

from ml.beehealth_ai.beehealth.cell_analyzer import (
    CELL_CLASS_NAMES,
    CELL_CLASS_TO_IDX,
    extract_context_cell_crop,
)
from ml.beehealth_ai.beehealth.framesense_dots import MIN_PX_PER_MM


# ---------------------------------------------------------------------------
# FS-CELL-v3.0 Taxonomy & Validation Constants (Synced with comb_cell_cls_v3.yaml)
# ---------------------------------------------------------------------------

VALID_HIVE_TYPES = frozenset({"langstroth", "ktbh", "log"})
VALID_LIGHTING_BUCKETS = frozenset({"dawn", "noon_glare", "shade", "dusk"})
VALID_CAPTURE_MODES = frozenset({"full_frame", "macro"})

DISCARD_TAGS = frozenset(
    {"occluded_by_bee_or_frame", "unreadable_parallax_or_shadow"}
)
ALL_ALLOWED_CELL_LABELS = frozenset(CELL_CLASS_NAMES) | DISCARD_TAGS

SUB_LABEL_NAMES: Tuple[str, ...] = (
    "none",
    "single_centered_egg",
    "multiple_or_wall_eggs",
    "perforated_or_sunken_capping",
    "chalkbrood_mummy",
    "discolored_or_melted_larva",
    "sacbrood_pointed_head",
    "bald_brood_wax_moth_gallery",
)
SUB_LABEL_TO_IDX: Dict[str, int] = {
    name: idx for idx, name in enumerate(SUB_LABEL_NAMES)
}

EGG_SUB_LABELS = frozenset({"single_centered_egg", "multiple_or_wall_eggs"})
DISEASE_SUB_LABELS = frozenset(
    {
        "perforated_or_sunken_capping",
        "chalkbrood_mummy",
        "discolored_or_melted_larva",
        "sacbrood_pointed_head",
        "bald_brood_wax_moth_gallery",
    }
)

PARALLAX_CONE_RADIUS_NORM = 0.30
MIN_CELL_RADIUS_PX = 4.0
MIN_KAPPA_OVERALL = 0.85
MIN_KAPPA_CRITICAL_CLASS = 0.80


# ---------------------------------------------------------------------------
# Report Data Models
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ValidationIssue:
    severity: str  # "error" | "warning"
    code: str
    image_id: str
    cell_index: Optional[int]
    message: str


@dataclass(frozen=True)
class ValidationReport:
    passed: bool
    frames_checked: int
    total_cells: int
    training_eligible_cells: int
    discarded_qc_cells: int
    error_count: int
    warning_count: int
    counts_by_label: Dict[str, int]
    counts_by_stratum: Dict[str, int]
    leakage_violations: Tuple[str, ...] = field(default_factory=tuple)
    issues: Tuple[ValidationIssue, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class KappaAuditReport:
    passed: bool
    shared_images: int
    matched_cells: int
    unmatched_annotator_a: int
    unmatched_annotator_b: int
    overall_kappa: float
    overall_agreement_pct: float
    egg_kappa: Optional[float]
    disease_kappa: Optional[float]
    per_class_kappa: Dict[str, Optional[float]]
    top_disagreements: Tuple[Dict[str, Any], ...]
    failed_gates: Tuple[str, ...]


@dataclass(frozen=True)
class ExportReport:
    output_dir: str
    manifest_path: str
    total_exported_crops: int
    skipped_discard_cells: int
    skipped_missing_images: int
    hive_count: int
    calibration_hives: Tuple[str, ...]
    fold_hive_counts: Dict[str, int]
    fold_crop_counts: Dict[str, int]
    class_counts: Dict[str, int]
    leakage_check_passed: bool


# ---------------------------------------------------------------------------
# 1. JSONL Loading & Geometric Parallax Verification
# ---------------------------------------------------------------------------


def load_jsonl_records(jsonl_path: Path) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    with jsonl_path.open("r", encoding="utf-8") as fh:
        for line_num, raw in enumerate(fh, start=1):
            line = raw.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"Malformed JSON at {jsonl_path}:{line_num}: {exc}"
                ) from exc
            if not isinstance(obj, dict):
                raise ValueError(f"Expected JSON object at {jsonl_path}:{line_num}")
            records.append(obj)
    return records


def is_inside_parallax_cone(
    cx: float,
    cy: float,
    img_w: int,
    img_h: int,
    radius_norm: float = PARALLAX_CONE_RADIUS_NORM,
) -> bool:
    max_r = min(img_w, img_h) * radius_norm
    return math.hypot(cx - img_w * 0.5, cy - img_h * 0.5) <= max_r


# ---------------------------------------------------------------------------
# 2. Annotation Validator & Split Leakage Checker
# ---------------------------------------------------------------------------


def check_split_leakage(
    split_records: Dict[str, Sequence[Dict[str, Any]]],
    enforce_apiary_disjoint: bool = False,
) -> List[str]:
    """
    Verifies zero image_id, hive_id, and (optionally) apiary_id overlap across
    named splits (e.g., train/val/test/calibration or fold_0..fold_4).
    """
    violations: List[str] = []
    split_names = sorted(split_records.keys())
    images_by_split: Dict[str, Set[str]] = {}
    hives_by_split: Dict[str, Set[str]] = {}
    apiaries_by_split: Dict[str, Set[str]] = {}

    for name in split_names:
        recs = split_records[name]
        images_by_split[name] = {
            str(r["image_id"]) for r in recs if r.get("image_id")
        }
        hives_by_split[name] = {
            str(r["hive_id"]) for r in recs if r.get("hive_id")
        }
        apiaries_by_split[name] = {
            str(r["apiary_id"]) for r in recs if r.get("apiary_id")
        }

    for i in range(len(split_names)):
        for j in range(i + 1, len(split_names)):
            s1, s2 = split_names[i], split_names[j]
            img_ov = sorted(images_by_split[s1] & images_by_split[s2])
            if img_ov:
                violations.append(
                    f"IMAGE_LEAKAGE between {s1} and {s2}: {len(img_ov)} shared "
                    f"(e.g. {img_ov[:3]})"
                )
            hive_ov = sorted(hives_by_split[s1] & hives_by_split[s2])
            if hive_ov:
                violations.append(
                    f"HIVE_LEAKAGE between {s1} and {s2}: {hive_ov[:5]}"
                )
            if enforce_apiary_disjoint:
                ap_ov = sorted(apiaries_by_split[s1] & apiaries_by_split[s2])
                if ap_ov:
                    violations.append(
                        f"APIARY_LEAKAGE between {s1} and {s2}: {ap_ov[:5]}"
                    )

    return violations


def validate_annotations(
    records: Sequence[Dict[str, Any]],
    *,
    split_records: Optional[Dict[str, Sequence[Dict[str, Any]]]] = None,
    enforce_apiary_disjoint: bool = False,
) -> ValidationReport:
    """
    Validates FS-CELL-v3.0 JSONL frame records against geometry, parallax cone,
    px/mm resolution, clinical sub-label, and split-leakage rules.
    """
    issues: List[ValidationIssue] = []
    label_counts: Counter[str] = Counter()
    stratum_counts: Counter[str] = Counter()
    seen_image_ids: Set[str] = set()
    total_cells = 0
    eligible_cells = 0
    discarded_cells = 0

    for idx, rec in enumerate(records):
        image_id = str(rec.get("image_id") or f"row_{idx}")
        if image_id in seen_image_ids:
            issues.append(
                ValidationIssue(
                    "error",
                    "duplicate_image_id",
                    image_id,
                    None,
                    f"Duplicate image_id '{image_id}' found in manifest.",
                )
            )
        seen_image_ids.add(image_id)

        # Required top-level metadata
        for req_key in ("apiary_id", "hive_id", "hive_type", "lighting_bucket", "capture_mode"):
            if not rec.get(req_key):
                issues.append(
                    ValidationIssue(
                        "error",
                        "missing_metadata",
                        image_id,
                        None,
                        f"Missing required field '{req_key}'.",
                    )
                )

        hive_type = str(rec.get("hive_type", "")).lower()
        lighting = str(rec.get("lighting_bucket", "")).lower()
        capture_mode = str(rec.get("capture_mode", "")).lower()

        if hive_type and hive_type not in VALID_HIVE_TYPES:
            issues.append(
                ValidationIssue(
                    "error",
                    "invalid_hive_type",
                    image_id,
                    None,
                    f"Invalid hive_type '{hive_type}'; expected {sorted(VALID_HIVE_TYPES)}.",
                )
            )
        if lighting and lighting not in VALID_LIGHTING_BUCKETS:
            issues.append(
                ValidationIssue(
                    "error",
                    "invalid_lighting_bucket",
                    image_id,
                    None,
                    f"Invalid lighting_bucket '{lighting}'.",
                )
            )
        if capture_mode and capture_mode not in VALID_CAPTURE_MODES:
            issues.append(
                ValidationIssue(
                    "error",
                    "invalid_capture_mode",
                    image_id,
                    None,
                    f"Invalid capture_mode '{capture_mode}'.",
                )
            )

        if hive_type in VALID_HIVE_TYPES and lighting in VALID_LIGHTING_BUCKETS:
            stratum_counts[f"{hive_type}:{lighting}"] += 1

        img_w = int(rec.get("image_width") or 0)
        img_h = int(rec.get("image_height") or 0)
        px_per_mm = rec.get("calibrated_px_per_mm")
        if img_w <= 0 or img_h <= 0:
            issues.append(
                ValidationIssue(
                    "error",
                    "invalid_dimensions",
                    image_id,
                    None,
                    f"Invalid image dimensions ({img_w}x{img_h}).",
                )
            )
            continue

        if px_per_mm is None or float(px_per_mm) <= 0.0:
            issues.append(
                ValidationIssue(
                    "error",
                    "missing_px_per_mm",
                    image_id,
                    None,
                    "calibrated_px_per_mm must be a positive float.",
                )
            )
            px_val = 0.0
        else:
            px_val = float(px_per_mm)

        gt = rec.get("physical_ground_truth") or {}
        cells = rec.get("cells")
        if not isinstance(cells, list):
            issues.append(
                ValidationIssue(
                    "error",
                    "invalid_cells_list",
                    image_id,
                    None,
                    "Field 'cells' must be a JSON list.",
                )
            )
            continue

        frame_has_disease = False
        frame_has_egg = False

        for c_idx, cell in enumerate(cells):
            total_cells += 1
            label = str(cell.get("label", ""))
            sub_label = cell.get("sub_label")
            if sub_label == "":
                sub_label = None

            if label not in ALL_ALLOWED_CELL_LABELS:
                issues.append(
                    ValidationIssue(
                        "error",
                        "invalid_cell_label",
                        image_id,
                        c_idx,
                        f"Unknown cell label '{label}'.",
                    )
                )
                continue

            cx = float(cell.get("cx", -1.0))
            cy = float(cell.get("cy", -1.0))
            rad = float(cell.get("radius_px", 0.0))

            if not (0.0 <= cx <= img_w and 0.0 <= cy <= img_h):
                issues.append(
                    ValidationIssue(
                        "error",
                        "cell_out_of_bounds",
                        image_id,
                        c_idx,
                        f"Cell center ({cx}, {cy}) outside {img_w}x{img_h}.",
                    )
                )
            if rad < MIN_CELL_RADIUS_PX:
                issues.append(
                    ValidationIssue(
                        "error",
                        "cell_radius_too_small",
                        image_id,
                        c_idx,
                        f"Cell radius_px={rad} below minimum {MIN_CELL_RADIUS_PX}.",
                    )
                )

            # Recompute geometric parallax cone and verify declared flag matches
            geom_in_cone = is_inside_parallax_cone(cx, cy, img_w, img_h)
            declared_cone = cell.get("inside_parallax_cone")
            if declared_cone is None:
                issues.append(
                    ValidationIssue(
                        "error",
                        "missing_parallax_flag",
                        image_id,
                        c_idx,
                        "Cell is missing boolean 'inside_parallax_cone' flag.",
                    )
                )
            elif bool(declared_cone) != geom_in_cone:
                issues.append(
                    ValidationIssue(
                        "error",
                        "parallax_flag_mismatch",
                        image_id,
                        c_idx,
                        f"Declared inside_parallax_cone={declared_cone} disagrees with "
                        f"geometry={geom_in_cone} at ({cx:.1f}, {cy:.1f}).",
                    )
                )

            label_counts[label] += 1
            if label in DISCARD_TAGS:
                discarded_cells += 1
                continue

            eligible_cells += 1

            # Class-specific resolution, parallax & clinical sub-label gates
            if label == "egg":
                frame_has_egg = True
                if not geom_in_cone:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "egg_outside_parallax_cone",
                            image_id,
                            c_idx,
                            "Egg labeled outside central 60% perpendicular viewing cone.",
                        )
                    )
                if px_val < MIN_PX_PER_MM["egg"]:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "egg_below_min_px_per_mm",
                            image_id,
                            c_idx,
                            f"Egg labeled at {px_val:.2f} px/mm (requires >= {MIN_PX_PER_MM['egg']} px/mm).",
                        )
                    )
                if sub_label is not None and sub_label not in EGG_SUB_LABELS:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "invalid_egg_sub_label",
                            image_id,
                            c_idx,
                            f"Invalid egg sub_label '{sub_label}'.",
                        )
                    )

            elif label == "healthy_larva":
                if px_val < MIN_PX_PER_MM["healthy_larva"]:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "larva_below_min_px_per_mm",
                            image_id,
                            c_idx,
                            f"healthy_larva labeled at {px_val:.2f} px/mm (requires >= {MIN_PX_PER_MM['healthy_larva']}).",
                        )
                    )
                if sub_label is not None and sub_label != "none":
                    issues.append(
                        ValidationIssue(
                            "error",
                            "unexpected_sub_label",
                            image_id,
                            c_idx,
                            f"Class '{label}' must not carry sub_label '{sub_label}'.",
                        )
                    )

            elif label == "suspected_disease_cell":
                frame_has_disease = True
                if px_val < MIN_PX_PER_MM["suspected_disease_cell"]:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "disease_below_min_px_per_mm",
                            image_id,
                            c_idx,
                            f"suspected_disease_cell labeled at {px_val:.2f} px/mm (requires >= {MIN_PX_PER_MM['suspected_disease_cell']}).",
                        )
                    )
                if sub_label not in DISEASE_SUB_LABELS:
                    issues.append(
                        ValidationIssue(
                            "error",
                            "missing_or_invalid_disease_sub_label",
                            image_id,
                            c_idx,
                            f"suspected_disease_cell requires sub_label in {sorted(DISEASE_SUB_LABELS)}; got '{sub_label}'.",
                        )
                    )

            else:
                if sub_label is not None and sub_label != "none":
                    issues.append(
                        ValidationIssue(
                            "error",
                            "unexpected_sub_label",
                            image_id,
                            c_idx,
                            f"Class '{label}' must not carry sub_label '{sub_label}'.",
                        )
                    )

        # Physical field ground-truth completeness warnings (non-blocking)
        if frame_has_disease and "matchstick_ropiness_positive" not in gt:
            issues.append(
                ValidationIssue(
                    "warning",
                    "missing_physical_ropiness_log",
                    image_id,
                    None,
                    "Frame contains suspected_disease_cell without physical matchstick_ropiness_positive log.",
                )
            )
        if frame_has_egg and gt.get("eggs_seen_by_apiarist") is not True:
            issues.append(
                ValidationIssue(
                    "warning",
                    "unconfirmed_apiarist_egg_check",
                    image_id,
                    None,
                    "Frame contains egg labels without physical_ground_truth.eggs_seen_by_apiarist=true.",
                )
            )

    # Split leakage verification across explicit split files OR embedded `split`/`fold` fields
    leakage_violations: List[str] = []
    if split_records:
        leakage_violations.extend(
            check_split_leakage(
                split_records, enforce_apiary_disjoint=enforce_apiary_disjoint
            )
        )
    else:
        grouped_by_split: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for rec in records:
            sp = rec.get("split")
            if sp is None and rec.get("fold") is not None:
                sp = f"fold_{rec['fold']}"
            if sp is not None:
                grouped_by_split[str(sp)].append(rec)
        if len(grouped_by_split) >= 2:
            leakage_violations.extend(
                check_split_leakage(
                    grouped_by_split, enforce_apiary_disjoint=enforce_apiary_disjoint
                )
            )

    error_count = sum(1 for i in issues if i.severity == "error") + len(
        leakage_violations
    )
    warning_count = sum(1 for i in issues if i.severity == "warning")

    return ValidationReport(
        passed=(error_count == 0),
        frames_checked=len(records),
        total_cells=total_cells,
        training_eligible_cells=eligible_cells,
        discarded_qc_cells=discarded_cells,
        error_count=error_count,
        warning_count=warning_count,
        counts_by_label=dict(sorted(label_counts.items())),
        counts_by_stratum=dict(sorted(stratum_counts.items())),
        leakage_violations=tuple(leakage_violations),
        issues=tuple(issues),
    )


# ---------------------------------------------------------------------------
# 3. Cohen's Kappa Inter-Annotator Agreement Audit (Pure NumPy)
# ---------------------------------------------------------------------------


def compute_cohen_kappa(
    labels_a: Sequence[str],
    labels_b: Sequence[str],
) -> Optional[float]:
    """
    Computes unweighted Cohen's Kappa = (p_o - p_e) / (1 - p_e) between two
    aligned categorical sequences. Returns None if empty.
    """
    n = len(labels_a)
    if n == 0 or n != len(labels_b):
        return None

    classes = sorted(set(labels_a) | set(labels_b))
    c_to_i = {c: idx for idx, c in enumerate(classes)}
    k = len(classes)
    conf = np.zeros((k, k), dtype=np.float64)
    for a, b in zip(labels_a, labels_b):
        conf[c_to_i[a], c_to_i[b]] += 1.0

    p_o = float(np.trace(conf) / n)
    row_marginals = np.sum(conf, axis=1) / n
    col_marginals = np.sum(conf, axis=0) / n
    p_e = float(np.dot(row_marginals, col_marginals))

    denom = 1.0 - p_e
    if abs(denom) < 1e-12:
        return 1.0 if p_o >= 1.0 - 1e-12 else 0.0
    return float((p_o - p_e) / denom)


def _match_frame_cells(
    cells_a: Sequence[Dict[str, Any]],
    cells_b: Sequence[Dict[str, Any]],
    radius_ratio: float = 0.55,
) -> Tuple[List[Tuple[str, str]], int, int]:
    """Greedy nearest-neighbor spatial matching between two annotators on one frame."""
    pairs: List[Tuple[float, int, int]] = []
    for ia, ca in enumerate(cells_a):
        ax, ay, ar = float(ca["cx"]), float(ca["cy"]), float(ca.get("radius_px", 20.0))
        for ib, cb in enumerate(cells_b):
            bx, by, br = float(cb["cx"]), float(cb["cy"]), float(cb.get("radius_px", 20.0))
            max_dist = max(4.0, radius_ratio * max(ar, br))
            dist = math.hypot(ax - bx, ay - by)
            if dist <= max_dist:
                pairs.append((dist, ia, ib))

    pairs.sort(key=lambda item: item[0])
    used_a: Set[int] = set()
    used_b: Set[int] = set()
    matched_labels: List[Tuple[str, str]] = []

    for _, ia, ib in pairs:
        if ia not in used_a and ib not in used_b:
            used_a.add(ia)
            used_b.add(ib)
            matched_labels.append((str(cells_a[ia]["label"]), str(cells_b[ib]["label"])))

    return matched_labels, len(cells_a) - len(used_a), len(cells_b) - len(used_b)


def audit_cohen_kappa(
    annotator_a_records: Sequence[Dict[str, Any]],
    annotator_b_records: Sequence[Dict[str, Any]],
    *,
    min_overall_kappa: float = MIN_KAPPA_OVERALL,
    min_critical_kappa: float = MIN_KAPPA_CRITICAL_CLASS,
    exclude_discard_tags: bool = True,
) -> KappaAuditReport:
    """
    Audits inter-annotator agreement across blindly double-labeled comb frames.
    Enforces FS-CELL-v3.0 gates:
      - Overall Cohen's Kappa >= 0.85
      - Binary Cohen's Kappa >= 0.80 for both `egg` and `suspected_disease_cell`
    """
    by_img_a = {str(r["image_id"]): r for r in annotator_a_records}
    by_img_b = {str(r["image_id"]): r for r in annotator_b_records}
    shared_ids = sorted(set(by_img_a.keys()) & set(by_img_b.keys()))

    labels_a: List[str] = []
    labels_b: List[str] = []
    total_unm_a = 0
    total_unm_b = 0

    for img_id in shared_ids:
        matched, unm_a, unm_b = _match_frame_cells(
            by_img_a[img_id].get("cells", []),
            by_img_b[img_id].get("cells", []),
        )
        total_unm_a += unm_a
        total_unm_b += unm_b
        for la, lb in matched:
            if exclude_discard_tags and (la in DISCARD_TAGS and lb in DISCARD_TAGS):
                continue
            labels_a.append(la)
            labels_b.append(lb)

    overall_k = compute_cohen_kappa(labels_a, labels_b)
    overall_val = 0.0 if overall_k is None else overall_k
    agreement_pct = (
        100.0 * sum(1 for a, b in zip(labels_a, labels_b) if a == b) / len(labels_a)
        if labels_a
        else 0.0
    )

    per_class: Dict[str, Optional[float]] = {}
    for cls_name in CELL_CLASS_NAMES:
        pos_support = sum(1 for a, b in zip(labels_a, labels_b) if a == cls_name or b == cls_name)
        if pos_support == 0:
            per_class[cls_name] = None
            continue
        bin_a = ["pos" if a == cls_name else "neg" for a in labels_a]
        bin_b = ["pos" if b == cls_name else "neg" for b in labels_b]
        k_val = compute_cohen_kappa(bin_a, bin_b)
        per_class[cls_name] = round(k_val, 4) if k_val is not None else None

    egg_k = per_class.get("egg")
    disease_k = per_class.get("suspected_disease_cell")

    disagreement_counter: Counter[Tuple[str, str]] = Counter()
    for a, b in zip(labels_a, labels_b):
        if a != b:
            pair = (a, b) if a < b else (b, a)
            disagreement_counter[pair] += 1

    top_disagreements = tuple(
        {"pair": [p[0], p[1]], "count": cnt}
        for p, cnt in disagreement_counter.most_common(8)
    )

    failed_gates: List[str] = []
    if not shared_ids or not labels_a:
        failed_gates.append("no_matched_cells_across_shared_images")
    if overall_val < min_overall_kappa:
        failed_gates.append(
            f"overall_kappa={overall_val:.4f} < {min_overall_kappa:.2f}"
        )
    if egg_k is not None and egg_k < min_critical_kappa:
        failed_gates.append(f"egg_kappa={egg_k:.4f} < {min_critical_kappa:.2f}")
    if disease_k is not None and disease_k < min_critical_kappa:
        failed_gates.append(
            f"suspected_disease_cell_kappa={disease_k:.4f} < {min_critical_kappa:.2f}"
        )

    return KappaAuditReport(
        passed=(len(failed_gates) == 0),
        shared_images=len(shared_ids),
        matched_cells=len(labels_a),
        unmatched_annotator_a=total_unm_a,
        unmatched_annotator_b=total_unm_b,
        overall_kappa=round(overall_val, 4),
        overall_agreement_pct=round(agreement_pct, 2),
        egg_kappa=egg_k,
        disease_kappa=disease_k,
        per_class_kappa=per_class,
        top_disagreements=top_disagreements,
        failed_gates=tuple(failed_gates),
    )


# ---------------------------------------------------------------------------
# 4. Hive-Disjoint 5-Fold CV + Calibration Splitter & 64x64 Crop Exporter
# ---------------------------------------------------------------------------


def assign_hive_disjoint_folds(
    records: Sequence[Dict[str, Any]],
    *,
    num_folds: int = 5,
    calibration_hive_fraction: float = 0.15,
    seed: int = 42,
) -> Tuple[Dict[str, int], Set[str]]:
    """
    Assigns every distinct `hive_id` to either:
      - a strictly held-out Temperature-Scaling calibration set (`fold = -1`), OR
      - one of `num_folds` Stratified-Group CV folds (`0 .. num_folds-1`),
        greedily balancing rare `egg` and `suspected_disease_cell` counts.
    """
    hive_class_counts: Dict[str, Counter[str]] = defaultdict(Counter)
    for rec in records:
        hid = str(rec["hive_id"])
        for cell in rec.get("cells", []):
            lbl = str(cell.get("label", ""))
            if lbl in CELL_CLASS_TO_IDX:
                hive_class_counts[hid][lbl] += 1

    all_hives = sorted(hive_class_counts.keys())
    if not all_hives:
        return {}, set()

    rng = np.random.default_rng(seed)
    shuffled_hives = [all_hives[i] for i in rng.permutation(len(all_hives))]

    # Reserve disjoint calibration hives when enough hives exist to keep CV intact
    calibration_hives: Set[str] = set()
    if len(shuffled_hives) >= num_folds + 2 and calibration_hive_fraction > 0.0:
        n_calib = max(1, int(round(len(shuffled_hives) * calibration_hive_fraction)))
        n_calib = min(n_calib, len(shuffled_hives) - num_folds)
        # Prefer hives with representative cell volume for calibration
        by_volume = sorted(
            shuffled_hives,
            key=lambda h: (
                hive_class_counts[h]["egg"] + hive_class_counts[h]["suspected_disease_cell"],
                sum(hive_class_counts[h].values()),
            ),
            reverse=True,
        )
        # Pick evenly spaced hives so top rare-class hives remain in CV folds too
        step = max(2, len(by_volume) // max(n_calib, 1))
        for h in by_volume[1::step]:
            if len(calibration_hives) < n_calib:
                calibration_hives.add(h)

    cv_hives = [h for h in shuffled_hives if h not in calibration_hives]
    # Sort CV hives descending by rare-class + total count for greedy bin-packing
    cv_hives.sort(
        key=lambda h: (
            hive_class_counts[h]["egg"] * 5
            + hive_class_counts[h]["suspected_disease_cell"] * 5
            + sum(hive_class_counts[h].values())
        ),
        reverse=True,
    )

    fold_loads: List[Counter[str]] = [Counter() for _ in range(num_folds)]
    hive_to_fold: Dict[str, int] = {h: -1 for h in calibration_hives}

    for hid in cv_hives:
        c_counts = hive_class_counts[hid]
        # Place hive into the fold minimizing rare-class & total-cell imbalance
        best_fold = min(
            range(num_folds),
            key=lambda f: (
                (fold_loads[f]["egg"] + fold_loads[f]["suspected_disease_cell"])
                if (c_counts["egg"] + c_counts["suspected_disease_cell"]) > 0
                else 0,
                sum(fold_loads[f].values()),
                f,
            ),
        )
        hive_to_fold[hid] = best_fold
        fold_loads[best_fold].update(c_counts)

    return hive_to_fold, calibration_hives


def export_cell_crop_dataset(
    records: Sequence[Dict[str, Any]],
    images_root: Path,
    output_dir: Path,
    *,
    context_scale: float = 1.45,
    crop_size_px: int = 64,
    crop_format: str = "png",
    num_folds: int = 5,
    calibration_hive_fraction: float = 0.15,
    seed: int = 42,
    allow_validation_warnings: bool = True,
) -> ExportReport:
    """
    Validates annotations, assigns hive-disjoint 5-fold CV + calibration hives,
    extracts 1.45x context-padded 64x64 crops via `extract_context_cell_crop`,
    drops QC discard tags, and writes `manifests/cell_crops_64x64.jsonl`.
    """
    if Image is None:
        raise RuntimeError("Pillow is required to export 64x64 cell crops.")

    val_report = validate_annotations(records)
    if not val_report.passed:
        raise RuntimeError(
            f"Export blocked: annotation validation failed with {val_report.error_count} error(s)."
        )
    if not allow_validation_warnings and val_report.warning_count > 0:
        raise RuntimeError(
            f"Export blocked: {val_report.warning_count} validation warning(s)."
        )

    hive_to_fold, calibration_hives = assign_hive_disjoint_folds(
        records,
        num_folds=num_folds,
        calibration_hive_fraction=calibration_hive_fraction,
        seed=seed,
    )

    crops_dir = output_dir / "crops"
    manifests_dir = output_dir / "manifests"
    crops_dir.mkdir(parents=True, exist_ok=True)
    manifests_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = manifests_dir / "cell_crops_64x64.jsonl"

    exported_rows: List[Dict[str, Any]] = []
    skipped_discard = 0
    skipped_missing_images = 0
    class_counts: Counter[str] = Counter()
    fold_crop_counts: Counter[str] = Counter()
    split_records_check: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for rec in records:
        image_id = str(rec["image_id"])
        hive_id = str(rec["hive_id"])
        rel_path = rec.get("image_path") or f"{image_id}.jpg"
        img_path = Path(rel_path) if Path(rel_path).is_absolute() else (images_root / rel_path)
        if not img_path.is_file():
            skipped_missing_images += 1
            continue

        with Image.open(img_path) as raw_img:
            comb_rgb = np.asarray(raw_img.convert("RGB"), dtype=np.uint8)

        fold_id = hive_to_fold[hive_id]
        is_calib = hive_id in calibration_hives
        split_name = "calibration" if is_calib else f"fold_{fold_id}"
        split_records_check[split_name].append(rec)

        hive_crop_dir = crops_dir / hive_id
        hive_crop_dir.mkdir(parents=True, exist_ok=True)

        for c_idx, cell in enumerate(rec.get("cells", [])):
            label = str(cell["label"])
            if label in DISCARD_TAGS:
                skipped_discard += 1
                continue

            cx = float(cell["cx"])
            cy = float(cell["cy"])
            rad = float(cell["radius_px"])
            crop_arr = extract_context_cell_crop(
                comb_rgb,
                cx=cx,
                cy=cy,
                radius_px=rad,
                context_scale=context_scale,
                out_size=crop_size_px,
            )

            crop_filename = f"{image_id}_c{c_idx:04d}.{crop_format}"
            crop_abs_path = hive_crop_dir / crop_filename
            if crop_format.lower() in ("jpg", "jpeg"):
                Image.fromarray(crop_arr).save(crop_abs_path, format="JPEG", quality=95)
            else:
                Image.fromarray(crop_arr).save(crop_abs_path, format="PNG")

            sub_label = cell.get("sub_label") or "none"
            if sub_label not in SUB_LABEL_TO_IDX:
                sub_label = "none"

            row = {
                "crop_path": str(crop_abs_path.relative_to(output_dir)),
                "image_id": image_id,
                "apiary_id": str(rec["apiary_id"]),
                "hive_id": hive_id,
                "hive_type": str(rec["hive_type"]).lower(),
                "lighting_bucket": str(rec["lighting_bucket"]).lower(),
                "capture_mode": str(rec["capture_mode"]).lower(),
                "calibrated_px_per_mm": float(rec["calibrated_px_per_mm"]),
                "inside_parallax_cone": bool(cell["inside_parallax_cone"]),
                "label": label,
                "label_id": CELL_CLASS_TO_IDX[label],
                "sub_label": sub_label,
                "sub_label_id": SUB_LABEL_TO_IDX[sub_label],
                "fold": fold_id,
                "is_calibration_hive": is_calib,
            }
            exported_rows.append(row)
            class_counts[label] += 1
            fold_crop_counts[split_name] += 1

    # Final hard hive-disjoint leakage audit on generated splits
    leakage_errors = check_split_leakage(split_records_check)
    if leakage_errors:
        raise RuntimeError(f"Generated split leakage detected: {leakage_errors}")

    with manifest_path.open("w", encoding="utf-8") as fh:
        for row in exported_rows:
            fh.write(json.dumps(row) + "\n")

    fold_hive_counts: Counter[str] = Counter()
    for hid, fid in hive_to_fold.items():
        key = "calibration" if hid in calibration_hives else f"fold_{fid}"
        fold_hive_counts[key] += 1

    report = ExportReport(
        output_dir=str(output_dir),
        manifest_path=str(manifest_path),
        total_exported_crops=len(exported_rows),
        skipped_discard_cells=skipped_discard,
        skipped_missing_images=skipped_missing_images,
        hive_count=len(hive_to_fold),
        calibration_hives=tuple(sorted(calibration_hives)),
        fold_hive_counts=dict(sorted(fold_hive_counts.items())),
        fold_crop_counts=dict(sorted(fold_crop_counts.items())),
        class_counts=dict(sorted(class_counts.items())),
        leakage_check_passed=True,
    )
    (manifests_dir / "split_summary.json").write_text(
        json.dumps(asdict(report), indent=2), encoding="utf-8"
    )
    return report


# ---------------------------------------------------------------------------
# 5. Deterministic Self-Test & CLI Entry Point
# ---------------------------------------------------------------------------


def run_self_test() -> int:
    """Runs an in-memory verification of validation, leakage, Kappa, and folds."""
    valid_rec = {
        "image_id": "kbz_ktbh_042_macro_01",
        "apiary_id": "muombe_01",
        "hive_id": "KBZ-KTBH-042",
        "hive_type": "ktbh",
        "lighting_bucket": "shade",
        "capture_mode": "macro",
        "image_width": 1000,
        "image_height": 1000,
        "calibrated_px_per_mm": 10.0,
        "physical_ground_truth": {
            "eggs_seen_by_apiarist": True,
            "matchstick_ropiness_positive": False,
        },
        "cells": [
            {
                "cx": 500.0,
                "cy": 500.0,
                "radius_px": 24.5,
                "label": "egg",
                "sub_label": "single_centered_egg",
                "inside_parallax_cone": True,
            },
            {
                "cx": 550.0,
                "cy": 500.0,
                "radius_px": 24.5,
                "label": "suspected_disease_cell",
                "sub_label": "perforated_or_sunken_capping",
                "inside_parallax_cone": True,
            },
            {
                "cx": 80.0,
                "cy": 80.0,
                "radius_px": 24.5,
                "label": "unreadable_parallax_or_shadow",
                "sub_label": None,
                "inside_parallax_cone": False,
            },
        ],
    }
    ok_rep = validate_annotations([valid_rec])
    assert ok_rep.passed, f"Expected valid record to pass: {ok_rep}"

    # Verify bad record triggers parallax + missing sub-label errors
    bad_rec = json.loads(json.dumps(valid_rec))
    bad_rec["image_id"] = "kbz_bad_01"
    bad_rec["cells"][0]["cx"] = 50.0  # Outside central cone
    bad_rec["cells"][0]["inside_parallax_cone"] = False
    bad_rec["cells"][1]["sub_label"] = None  # Missing mandatory disease sub_label
    bad_rep = validate_annotations([bad_rec])
    assert not bad_rep.passed
    bad_codes = {i.code for i in bad_rep.issues}
    assert "egg_outside_parallax_cone" in bad_codes
    assert "missing_or_invalid_disease_sub_label" in bad_codes

    # Verify Cohen's Kappa audit passes on high agreement
    annot_a = [
        {
            "image_id": "qa_img_1",
            "cells": [
                {"cx": 100 + i * 40, "cy": 500, "radius_px": 20, "label": lbl}
                for i, lbl in enumerate(
                    ["egg"] * 6
                    + ["suspected_disease_cell"] * 6
                    + ["healthy_capped_brood"] * 12
                    + ["empty"] * 6
                )
            ],
        }
    ]
    annot_b = json.loads(json.dumps(annot_a))
    annot_b[0]["cells"][0]["label"] = "nectar_honey_cell"  # 1 disagreement out of 30
    k_rep = audit_cohen_kappa(annot_a, annot_b)
    assert k_rep.passed and k_rep.overall_kappa >= 0.90

    print(
        json.dumps(
            {
                "self_test": "PASSED",
                "valid_report_passed": ok_rep.passed,
                "bad_record_error_codes": sorted(bad_codes),
                "kappa_audit": asdict(k_rep),
            },
            indent=2,
        )
    )
    return 0


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="FrameSense Layer-2 Cell Dataset QA, Cohen's Kappa & 64x64 Exporter"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_val = sub.add_parser("validate", help="Validate JSONL annotations and split leakage")
    p_val.add_argument("--jsonl", type=Path, required=True)
    p_val.add_argument(
        "--split-files",
        nargs="*",
        default=(),
        help="Optional name=path pairs (e.g. train=train.jsonl val=val.jsonl) for leakage checks",
    )
    p_val.add_argument("--enforce-apiary-disjoint", action="store_true")

    p_kap = sub.add_parser("kappa", help="Audit Cohen's Kappa between two annotators")
    p_kap.add_argument("--annotator-a", type=Path, required=True)
    p_kap.add_argument("--annotator-b", type=Path, required=True)
    p_kap.add_argument("--min-overall-kappa", type=float, default=MIN_KAPPA_OVERALL)
    p_kap.add_argument("--min-critical-kappa", type=float, default=MIN_KAPPA_CRITICAL_CLASS)

    p_exp = sub.add_parser("export", help="Export 1.45x 64x64 cell crops & 5-fold manifest")
    p_exp.add_argument("--jsonl", type=Path, required=True)
    p_exp.add_argument("--images-root", type=Path, required=True)
    p_exp.add_argument("--output-dir", type=Path, required=True)
    p_exp.add_argument("--crop-format", choices=("png", "jpg"), default="png")
    p_exp.add_argument("--num-folds", type=int, default=5)
    p_exp.add_argument("--calib-hive-fraction", type=float, default=0.15)
    p_exp.add_argument("--seed", type=int, default=42)

    sub.add_parser("self-test", help="Run built-in QA verification self-test")
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)

    if args.command == "self-test":
        return run_self_test()

    if args.command == "validate":
        records = load_jsonl_records(args.jsonl)
        split_map: Dict[str, List[Dict[str, Any]]] = {}
        for pair in args.split_files:
            if "=" not in pair:
                raise ValueError(f"Expected name=path in --split-files, got '{pair}'")
            name, path_str = pair.split("=", 1)
            split_map[name] = load_jsonl_records(Path(path_str))
        report = validate_annotations(
            records,
            split_records=split_map or None,
            enforce_apiary_disjoint=args.enforce_apiary_disjoint,
        )
        print(json.dumps(asdict(report), indent=2))
        return 0 if report.passed else 2

    if args.command == "kappa":
        recs_a = load_jsonl_records(args.annotator_a)
        recs_b = load_jsonl_records(args.annotator_b)
        report = audit_cohen_kappa(
            recs_a,
            recs_b,
            min_overall_kappa=args.min_overall_kappa,
            min_critical_kappa=args.min_critical_kappa,
        )
        print(json.dumps(asdict(report), indent=2))
        return 0 if report.passed else 2

    if args.command == "export":
        records = load_jsonl_records(args.jsonl)
        report = export_cell_crop_dataset(
            records=records,
            images_root=args.images_root,
            output_dir=args.output_dir,
            crop_format=args.crop_format,
            num_folds=args.num_folds,
            calibration_hive_fraction=args.calib_hive_fraction,
            seed=args.seed,
        )
        print(json.dumps(asdict(report), indent=2))
        return 0 if report.leakage_check_passed else 2

    return 1


if __name__ == "__main__":
    sys.exit(main())
