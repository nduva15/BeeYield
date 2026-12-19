#!/usr/bin/env python3
"""
BeeVision v4.0 — Clean-Room Deduplicating 7:2:1 Hive-Grouped Stratified Splitter
(PRD-15 §5 / PRD-06).

Implements:
1. Clean-room license allowlist filter (`APPROVED_LICENSES`).
2. Exact SHA-256 + pure-NumPy 64-bit perceptual dHash deduplication (Hamming <= 4).
3. Pure-NumPy sRGB -> CIELAB L* conversion and small-sample bias-corrected
   Hedges' g confounding audit (|g| > 0.80 flagged as confounded).
4. Strictly grouped 70/20/10 (`train` / `test` / `val`) multi-label rare-target
   greedy bin-packer grouped on `(apiary_id, hive_id, capture_date)` with a
   strictly disjoint `int8_cal` subset carved from `train` for Static INT8 QDQ
   `yolo_letterbox` calibration.
5. Zero-leakage assertion across all 4 partitions (`train`, `int8_cal`, `test`, `val`)
   covering group keys, `image_id`, and `sha256`.
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import random
import sys
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Set, Tuple

import numpy as np


APPROVED_LICENSES: FrozenSet[str] = frozenset(
    {
        "MIT",
        "Apache-2.0",
        "CC-BY-4.0",
        "CC0-1.0",
        "BeeYield-Proprietary",
    }
)

REQUIRED_GROUP_KEYS: Tuple[str, str, str] = ("apiary_id", "hive_id", "capture_date")

DEFAULT_RARE_PRIORITY: Tuple[str, ...] = (
    "queen_bee",
    "varroa_mite",
    "capped_queen_cell",
    "abnormal_larva",
    "deformed_wing_bee",
    "queen_cup",
    "eggs",
    "drone_brood",
)

SPLIT_RATIOS: Dict[str, float] = {
    "train": 0.70,
    "test": 0.20,
    "val": 0.10,
}

GroupKey = Tuple[str, str, str]


# ---------------------------------------------------------------------------
# 1. Clean-Room License Gate
# ---------------------------------------------------------------------------


def filter_clean_room_records(
    records: Sequence[Dict[str, Any]],
    approved_licenses: FrozenSet[str] = APPROVED_LICENSES,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Splits records into `(accepted, rejected)` using the clean-room license allowlist.
    Never mutates caller-owned record dicts.
    """
    accepted: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []

    for rec in records:
        raw_lic = rec.get("license")
        lic = str(raw_lic).strip() if raw_lic is not None else ""
        if lic in approved_licenses:
            accepted.append(rec)
        else:
            rejected_entry = dict(rec)
            rejected_entry["reject_reason"] = (
                f"unapproved_license:{lic or 'Unspecified'}"
            )
            rejected.append(rejected_entry)

    return accepted, rejected


# ---------------------------------------------------------------------------
# 2. Pure-NumPy 64-bit Perceptual dHash & Exact SHA-256 Deduplication
# ---------------------------------------------------------------------------


def _resize_gray_bilinear(gray: np.ndarray, out_h: int, out_w: int) -> np.ndarray:
    """Pure-NumPy bilinear resize for 2D float64 grayscale arrays."""
    in_h, in_w = gray.shape
    if in_h == out_h and in_w == out_w:
        return gray.copy()

    y_coords = (
        np.linspace(0.0, max(in_h - 1, 0), out_h, dtype=np.float64)
        if out_h > 1
        else np.zeros(1, dtype=np.float64)
    )
    x_coords = (
        np.linspace(0.0, max(in_w - 1, 0), out_w, dtype=np.float64)
        if out_w > 1
        else np.zeros(1, dtype=np.float64)
    )

    y0 = np.floor(y_coords).astype(np.int32)
    x0 = np.floor(x_coords).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)

    wy = (y_coords - y0)[:, None]
    wx = (x_coords - x0)[None, :]

    top = gray[y0[:, None], x0[None, :]] * (1.0 - wx) + gray[y0[:, None], x1[None, :]] * wx
    bot = gray[y1[:, None], x0[None, :]] * (1.0 - wx) + gray[y1[:, None], x1[None, :]] * wx
    return top * (1.0 - wy) + bot * wy


def compute_dhash_64(rgb: np.ndarray, hash_size: int = 8) -> int:
    """
    Computes a 64-bit difference perceptual hash (dHash) using pure NumPy.
    Accepts an HxWx3 RGB array (uint8 or float).
    """
    arr = np.asarray(rgb, dtype=np.float64)
    if arr.ndim == 2:
        gray = arr
    elif arr.ndim == 3 and arr.shape[2] >= 3:
        gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    else:
        raise ValueError(f"Expected HxWx3 RGB or HxW grayscale array, got shape {arr.shape}")

    if gray.size == 0:
        raise ValueError("Cannot compute dHash on an empty image array.")

    small = _resize_gray_bilinear(gray, hash_size, hash_size + 1)
    diff = small[:, 1:] > small[:, :-1]
    bits = 0
    for bit in diff.ravel():
        bits = (bits << 1) | int(bool(bit))
    return int(bits)


def hamming_distance_64(a: int, b: int) -> int:
    """Returns Hamming distance between two 64-bit integer hashes."""
    return int((int(a) ^ int(b)).bit_count())


def _coerce_dhash_int(raw: Any) -> Optional[int]:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        val = int(raw)
        return val if 0 <= val < (1 << 64) else None
    if isinstance(raw, str):
        text = raw.strip().lower()
        if not text:
            return None
        try:
            is_hex = (
                text.startswith("0x")
                or (len(text) == 16 and all(c in "0123456789abcdef" for c in text))
                or any(c in text for c in "abcdef")
            )
            val = int(text, 16) if is_hex else int(text, 10)
        except ValueError:
            return None
        return val if 0 <= val < (1 << 64) else None
    return None


def deduplicate_records(
    records: Sequence[Dict[str, Any]],
    max_hamming: int = 4,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Deduplicates record dicts by exact `sha256` AND 64-bit perceptual `dhash`
    (Hamming distance <= `max_hamming`). If a record lacks `dhash` but carries
    an `rgb` NumPy array, its dHash is computed automatically.
    """
    kept: List[Dict[str, Any]] = []
    dropped: List[Dict[str, Any]] = []
    seen_sha: Dict[str, str] = {}
    seen_dhashes: List[Tuple[int, str]] = []

    for idx, rec in enumerate(records):
        rec_ref = str(rec.get("image_id") or rec.get("path") or idx)
        raw_sha = rec.get("sha256")
        sha = str(raw_sha).strip().lower() if raw_sha is not None else ""

        if sha and sha in seen_sha:
            dropped_entry = dict(rec)
            dropped_entry["reject_reason"] = "exact_duplicate_sha256"
            dropped_entry["duplicate_of"] = seen_sha[sha]
            dropped.append(dropped_entry)
            continue

        dh = _coerce_dhash_int(rec.get("dhash"))
        if dh is None and rec.get("rgb") is not None:
            dh = compute_dhash_64(np.asarray(rec["rgb"]))

        if dh is not None:
            match_ref: Optional[str] = None
            for prev_dh, prev_ref in seen_dhashes:
                if hamming_distance_64(dh, prev_dh) <= max_hamming:
                    match_ref = prev_ref
                    break
            if match_ref is not None:
                dropped_entry = dict(rec)
                dropped_entry["reject_reason"] = f"near_duplicate_dhash_le_{max_hamming}"
                dropped_entry["duplicate_of"] = match_ref
                dropped.append(dropped_entry)
                continue

        if sha:
            seen_sha[sha] = rec_ref
        if dh is not None:
            seen_dhashes.append((dh, rec_ref))
        kept.append(rec)

    return kept, dropped


# ---------------------------------------------------------------------------
# 3. Pure-NumPy sRGB -> CIELAB L* & Bias-Corrected Hedges' g Confounding Audit
# ---------------------------------------------------------------------------


def srgb_to_cielab_l_star(rgb: np.ndarray) -> np.ndarray:
    """
    Pure-NumPy conversion from sRGB (`HxWx3` uint8 [0..255] or float [0..1])
    to CIE 1976 L* lightness [0..100] under D65 illuminant.
    """
    arr = np.asarray(rgb, dtype=np.float64)
    if arr.ndim < 1 or arr.shape[-1] < 3:
        raise ValueError(f"Expected array with >= 3 RGB channels on last axis, got {arr.shape}")

    if np.issubdtype(np.asarray(rgb).dtype, np.integer) or float(np.max(arr, initial=0.0)) > 1.0:
        arr = arr / 255.0
    arr = np.clip(arr[..., :3], 0.0, 1.0)

    lin = np.where(arr <= 0.04045, arr / 12.92, ((arr + 0.055) / 1.055) ** 2.4)
    y = 0.2126729 * lin[..., 0] + 0.7151522 * lin[..., 1] + 0.0721750 * lin[..., 2]

    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f_y = np.where(y > eps, np.cbrt(np.maximum(y, 0.0)), (kappa * y + 16.0) / 116.0)
    return 116.0 * f_y - 16.0


def compute_mean_cielab_l_star(rgb: np.ndarray) -> float:
    """Returns mean CIE L* lightness (0..100) for an RGB image array."""
    return float(np.mean(srgb_to_cielab_l_star(rgb)))


def compute_cielab_hedges_g(
    pos_l_stars: Sequence[float],
    neg_l_stars: Sequence[float],
    *,
    max_abs_g: float = 0.80,
) -> Dict[str, Any]:
    """
    Computes small-sample bias-corrected Hedges' g between positive and negative
    CIELAB L* lightness distributions:
        J = 1 - 3 / (4 * (n1 + n2 - 2) - 1)
        g = J * (mean(pos) - mean(neg)) / s_pooled

    Flags `confounded = abs(g) > max_abs_g` (default 0.80).
    """
    pos = np.asarray(pos_l_stars, dtype=np.float64).ravel()
    neg = np.asarray(neg_l_stars, dtype=np.float64).ravel()
    n1 = int(pos.size)
    n2 = int(neg.size)

    if n1 < 2 or n2 < 2:
        return {
            "hedges_g": 0.0,
            "abs_hedges_g": 0.0,
            "correction_j": 1.0,
            "pos_mean_l_star": round(float(np.mean(pos)), 4) if n1 > 0 else 0.0,
            "neg_mean_l_star": round(float(np.mean(neg)), 4) if n2 > 0 else 0.0,
            "pos_n": n1,
            "neg_n": n2,
            "threshold": float(max_abs_g),
            "confounded": False,
            "insufficient_samples": True,
        }

    mean_pos = float(np.mean(pos))
    mean_neg = float(np.mean(neg))
    var_pos = float(np.var(pos, ddof=1))
    var_neg = float(np.var(neg, ddof=1))
    df = n1 + n2 - 2
    pooled_var = ((n1 - 1) * var_pos + (n2 - 1) * var_neg) / max(df, 1)
    correction_j = 1.0 - (3.0 / max(4.0 * df - 1.0, 1.0))

    if pooled_var <= 1e-12:
        if abs(mean_pos - mean_neg) <= 1e-12:
            g_val = 0.0
        else:
            g_val = math.copysign((abs(mean_pos - mean_neg) / 1e-6) * correction_j, mean_pos - mean_neg)
    else:
        cohens_d = (mean_pos - mean_neg) / math.sqrt(pooled_var)
        g_val = cohens_d * correction_j

    return {
        "hedges_g": round(float(g_val), 6),
        "abs_hedges_g": round(abs(float(g_val)), 6),
        "correction_j": round(float(correction_j), 6),
        "pos_mean_l_star": round(mean_pos, 4),
        "neg_mean_l_star": round(mean_neg, 4),
        "pos_n": n1,
        "neg_n": n2,
        "threshold": float(max_abs_g),
        "confounded": bool(abs(g_val) > max_abs_g),
        "insufficient_samples": False,
    }


# ---------------------------------------------------------------------------
# 4. Hive-Grouped Stratified 7:2:1 Splitter + Disjoint INT8 Calibration Set
# ---------------------------------------------------------------------------


def _extract_group_key(rec: Dict[str, Any], index: int) -> GroupKey:
    parts: List[str] = []
    missing: List[str] = []
    for key in REQUIRED_GROUP_KEYS:
        val = rec.get(key)
        text = str(val).strip() if val is not None else ""
        if not text:
            missing.append(key)
        parts.append(text)
    if missing:
        raise ValueError(
            f"Record at index {index} missing required group key(s): {missing}. "
            f"Required: {REQUIRED_GROUP_KEYS}."
        )
    return (parts[0], parts[1], parts[2])


def _extract_record_classes(rec: Dict[str, Any]) -> Set[str]:
    classes: Set[str] = set()
    for list_key in ("classes", "labels", "class_names"):
        val = rec.get(list_key)
        if isinstance(val, (list, tuple, set)):
            for item in val:
                s = str(item).strip()
                if s:
                    classes.add(s)
    for single_key in ("class", "label", "class_name"):
        val = rec.get(single_key)
        if val is not None:
            s = str(val).strip()
            if s:
                classes.add(s)
    return classes


def assert_zero_leakage(split_result: Dict[str, Any]) -> None:
    """
    Asserts strict disjointness across all 4 partitions (`train`, `int8_cal`, `test`, `val`):
      1. Zero overlap of `(apiary_id, hive_id, capture_date)` group keys.
      2. Zero overlap of non-empty `image_id` values.
      3. Zero overlap of non-empty `sha256` hashes.
    """
    partitions = ("train", "int8_cal", "test", "val")
    seen_groups: Dict[GroupKey, str] = {}
    seen_ids: Dict[str, str] = {}
    seen_sha: Dict[str, str] = {}

    for part in partitions:
        recs = split_result.get(part, [])
        for idx, rec in enumerate(recs):
            gkey = _extract_group_key(rec, idx)
            prev_part = seen_groups.get(gkey)
            if prev_part is not None and prev_part != part:
                raise AssertionError(
                    f"GROUP LEAKAGE DETECTED: group {gkey} appears in both "
                    f"'{prev_part}' and '{part}'."
                )
            seen_groups[gkey] = part

            raw_id = rec.get("image_id")
            if raw_id is not None:
                img_id = str(raw_id).strip()
                if img_id:
                    prev_id_part = seen_ids.get(img_id)
                    if prev_id_part is not None and prev_id_part != part:
                        raise AssertionError(
                            f"IMAGE_ID LEAKAGE DETECTED: image_id='{img_id}' appears in both "
                            f"'{prev_id_part}' and '{part}'."
                        )
                    seen_ids[img_id] = part

            raw_sha = rec.get("sha256")
            if raw_sha is not None:
                sha = str(raw_sha).strip().lower()
                if sha:
                    prev_sha_part = seen_sha.get(sha)
                    if prev_sha_part is not None and prev_sha_part != part:
                        raise AssertionError(
                            f"SHA256 LEAKAGE DETECTED: sha256='{sha}' appears in both "
                            f"'{prev_sha_part}' and '{part}'."
                        )
                    seen_sha[sha] = part


def split_hive_grouped_stratified_721(
    records: Sequence[Dict[str, Any]],
    *,
    seed: int = 42,
    cal_fraction_of_train: float = 0.10,
    rare_priority: Sequence[str] = DEFAULT_RARE_PRIORITY,
) -> Dict[str, Any]:
    """
    Deterministically partitions records into strictly hive-date-grouped
    70% train / 20% test / 10% val splits, then carves a strictly disjoint
    `int8_cal` subset (~`cal_fraction_of_train` of train groups) from `train`.

    Guarantees:
      - Grouping strictly on `(apiary_id, hive_id, capture_date)`.
      - Raises `ValueError` if any record is missing a required group key.
      - Every rare class present in >= 3 distinct groups appears in `train`,
        `test`, AND `val`.
      - Zero group, `image_id`, or `sha256` leakage across all 4 partitions.
    """
    if not (0.0 <= cal_fraction_of_train < 1.0):
        raise ValueError(
            f"cal_fraction_of_train must be in [0.0, 1.0), got {cal_fraction_of_train}."
        )

    rng = random.Random(seed)
    group_records: Dict[GroupKey, List[Dict[str, Any]]] = defaultdict(list)
    group_class_counts: Dict[GroupKey, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
    class_to_groups: Dict[str, Set[GroupKey]] = defaultdict(set)

    for idx, rec in enumerate(records):
        gkey = _extract_group_key(rec, idx)
        group_records[gkey].append(rec)
        for cls_name in _extract_record_classes(rec):
            group_class_counts[gkey][cls_name] += 1
            class_to_groups[cls_name].add(gkey)

    all_groups = sorted(group_records.keys())
    total_n = len(records)

    if not all_groups:
        empty_result: Dict[str, Any] = {
            "train": [],
            "int8_cal": [],
            "test": [],
            "val": [],
            "groups": {"train": [], "int8_cal": [], "test": [], "val": []},
            "stats": {
                "seed": seed,
                "cal_fraction_of_train": cal_fraction_of_train,
                "total_records": 0,
                "total_groups": 0,
                "record_counts": {"train": 0, "int8_cal": 0, "test": 0, "val": 0},
                "group_counts": {"train": 0, "int8_cal": 0, "test": 0, "val": 0},
                "ratios": {
                    "train_pool": 0.0,
                    "train_fit": 0.0,
                    "int8_cal": 0.0,
                    "test": 0.0,
                    "val": 0.0,
                },
                "class_group_counts": {},
            },
        }
        assert_zero_leakage(empty_result)
        return empty_result

    # Deterministic tie-break rank per group
    shuffled_groups = list(all_groups)
    rng.shuffle(shuffled_groups)
    tie_rank: Dict[GroupKey, int] = {g: i for i, g in enumerate(shuffled_groups)}

    group_size: Dict[GroupKey, int] = {g: len(group_records[g]) for g in all_groups}
    targets: Dict[str, float] = {
        split: total_n * ratio for split, ratio in SPLIT_RATIOS.items()
    }

    priority_index: Dict[str, int] = {name: i for i, name in enumerate(rare_priority)}
    all_classes = sorted(
        class_to_groups.keys(),
        key=lambda c: (
            priority_index.get(c, len(priority_index)),
            len(class_to_groups[c]),
            c,
        ),
    )

    assigned: Dict[GroupKey, str] = {}
    split_counts: Dict[str, int] = {"train": 0, "test": 0, "val": 0}
    split_cls_groups: Dict[str, Dict[str, int]] = {
        "train": defaultdict(int),
        "test": defaultdict(int),
        "val": defaultdict(int),
    }

    def _assign(gkey: GroupKey, split: str) -> None:
        assigned[gkey] = split
        split_counts[split] += group_size[gkey]
        for c in group_class_counts[gkey]:
            split_cls_groups[split][c] += 1

    # Phase 1: Anchor rare-class coverage (smallest target splits seeded first).
    # Every class in >= 3 distinct groups is guaranteed at least 1 group in val, test, AND train.
    for cls_name in all_classes:
        carriers = class_to_groups[cls_name]
        n_carriers = len(carriers)
        if n_carriers >= 3:
            required_splits: Tuple[str, ...] = ("val", "test", "train")
        elif n_carriers == 2:
            required_splits = ("test", "train")
        else:
            required_splits = ("train",)

        for split in required_splits:
            if split_cls_groups[split][cls_name] >= 1:
                continue
            candidates = [g for g in carriers if g not in assigned]
            if not candidates:
                continue

            # Prefer groups that don't blow past the split's record budget and
            # that help cover other rare classes still missing in this split.
            def _seed_score(g: GroupKey) -> Tuple[float, int, int, int]:
                projected_ratio = (split_counts[split] + group_size[g]) / max(targets[split], 1.0)
                overflow = max(0.0, projected_ratio - 1.0)
                bonus_other_missing = sum(
                    1
                    for other_c in group_class_counts[g]
                    if other_c != cls_name
                    and len(class_to_groups[other_c]) >= 3
                    and split_cls_groups[split][other_c] == 0
                )
                return (
                    overflow,
                    -bonus_other_missing,
                    group_size[g] if split != "train" else -group_size[g],
                    tie_rank[g],
                )

            best_group = min(candidates, key=_seed_score)
            _assign(best_group, split)

    # Phase 2: Greedy bin-packing of remaining groups to match 70/20/10 record ratios.
    remaining = [g for g in all_groups if g not in assigned]

    def _group_order_key(g: GroupKey) -> Tuple[int, int, int]:
        g_classes = group_class_counts[g]
        best_prio = (
            min(priority_index.get(c, len(priority_index)) for c in g_classes)
            if g_classes
            else len(priority_index) + 1
        )
        return (-group_size[g], best_prio, tie_rank[g])

    remaining.sort(key=_group_order_key)
    for g in remaining:
        # Choose split whose projected count stays closest to its target fraction
        # (strongest relative deficit wins first).
        def _pack_cost(split: str) -> Tuple[float, float, int]:
            projected_ratio = (split_counts[split] + group_size[g]) / max(targets[split], 1.0)
            current_ratio = split_counts[split] / max(targets[split], 1.0)
            # Balance filling under-target splits with avoiding large overshoot
            score = projected_ratio + 0.25 * current_ratio
            return (score, abs(projected_ratio - 1.0), ("train", "test", "val").index(split))

        best_split = min(("train", "test", "val"), key=_pack_cost)
        _assign(g, best_split)

    # Ensure no split is completely empty when at least 3 distinct groups exist
    if len(all_groups) >= 3:
        for target_split in ("val", "test", "train"):
            if split_counts[target_split] > 0:
                continue
            donor_candidates = [
                g
                for g, s in assigned.items()
                if s != target_split
                and sum(1 for _, sp in assigned.items() if sp == s) >= 2
                and all(
                    not (len(class_to_groups[c]) >= 3 and split_cls_groups[s][c] <= 1)
                    for c in group_class_counts[g]
                )
            ]
            if not donor_candidates:
                donor_candidates = [
                    g
                    for g, s in assigned.items()
                    if s != target_split and sum(1 for _, sp in assigned.items() if sp == s) >= 2
                ]
            if donor_candidates:
                chosen = min(donor_candidates, key=lambda g: (group_size[g], tie_rank[g]))
                old_split = assigned[chosen]
                assigned[chosen] = target_split
                split_counts[old_split] -= group_size[chosen]
                split_counts[target_split] += group_size[chosen]
                for c in group_class_counts[chosen]:
                    split_cls_groups[old_split][c] -= 1
                    split_cls_groups[target_split][c] += 1

    # Phase 3: Carve strictly disjoint int8_cal subset from train groups.
    train_pool_groups = sorted([g for g, s in assigned.items() if s == "train"])
    int8_cal_groups: List[GroupKey] = []
    train_fit_groups: List[GroupKey] = list(train_pool_groups)

    if len(train_pool_groups) >= 2 and cal_fraction_of_train > 0.0:
        n_cal = max(
            1,
            min(
                len(train_pool_groups) - 1,
                int(round(len(train_pool_groups) * cal_fraction_of_train)),
            ),
        )
        # Track class coverage in train_fit so rare classes stay represented in train_fit
        fit_cls_groups: Dict[str, int] = dict(split_cls_groups["train"])
        cal_set: Set[GroupKey] = set()
        candidates = sorted(train_pool_groups, key=lambda g: (tie_rank[g], group_size[g]))

        for _ in range(n_cal):
            remaining_fit = [g for g in candidates if g not in cal_set]
            if len(remaining_fit) <= 1:
                break

            def _cal_score(g: GroupKey) -> Tuple[int, float, int]:
                # Penalize removing the last train_fit carrier of any rare class (>=3 groups globally)
                breaks_rare = sum(
                    1
                    for c in group_class_counts[g]
                    if len(class_to_groups[c]) >= 3 and fit_cls_groups.get(c, 0) <= 1
                )
                target_cal_n = max(1.0, sum(group_size[x] for x in train_pool_groups) * cal_fraction_of_train)
                current_cal_n = sum(group_size[x] for x in cal_set)
                size_fit = abs((current_cal_n + group_size[g]) - target_cal_n)
                return (breaks_rare, size_fit, tie_rank[g])

            chosen_cal = min(remaining_fit, key=_cal_score)
            cal_set.add(chosen_cal)
            for c in group_class_counts[chosen_cal]:
                fit_cls_groups[c] = fit_cls_groups.get(c, 0) - 1

        int8_cal_groups = sorted(cal_set)
        train_fit_groups = sorted(g for g in train_pool_groups if g not in cal_set)

    test_groups = sorted([g for g, s in assigned.items() if s == "test"])
    val_groups = sorted([g for g, s in assigned.items() if s == "val"])

    def _gather(glist: Sequence[GroupKey]) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for g in glist:
            out.extend(group_records[g])
        return out

    train_recs = _gather(train_fit_groups)
    cal_recs = _gather(int8_cal_groups)
    test_recs = _gather(test_groups)
    val_recs = _gather(val_groups)

    class_group_stats: Dict[str, Dict[str, int]] = {}
    for cls_name in all_classes:
        class_group_stats[cls_name] = {
            "total_groups": len(class_to_groups[cls_name]),
            "train": sum(1 for g in train_fit_groups if cls_name in group_class_counts[g]),
            "int8_cal": sum(1 for g in int8_cal_groups if cls_name in group_class_counts[g]),
            "test": sum(1 for g in test_groups if cls_name in group_class_counts[g]),
            "val": sum(1 for g in val_groups if cls_name in group_class_counts[g]),
        }

    train_pool_n = len(train_recs) + len(cal_recs)
    result: Dict[str, Any] = {
        "train": train_recs,
        "int8_cal": cal_recs,
        "test": test_recs,
        "val": val_recs,
        "groups": {
            "train": [list(g) for g in train_fit_groups],
            "int8_cal": [list(g) for g in int8_cal_groups],
            "test": [list(g) for g in test_groups],
            "val": [list(g) for g in val_groups],
        },
        "stats": {
            "seed": seed,
            "cal_fraction_of_train": cal_fraction_of_train,
            "total_records": total_n,
            "total_groups": len(all_groups),
            "record_counts": {
                "train": len(train_recs),
                "int8_cal": len(cal_recs),
                "test": len(test_recs),
                "val": len(val_recs),
            },
            "group_counts": {
                "train": len(train_fit_groups),
                "int8_cal": len(int8_cal_groups),
                "test": len(test_groups),
                "val": len(val_groups),
            },
            "ratios": {
                "train_pool": round(train_pool_n / max(total_n, 1), 4),
                "train_fit": round(len(train_recs) / max(total_n, 1), 4),
                "int8_cal": round(len(cal_recs) / max(total_n, 1), 4),
                "test": round(len(test_recs) / max(total_n, 1), 4),
                "val": round(len(val_recs) / max(total_n, 1), 4),
            },
            "class_group_counts": class_group_stats,
        },
    }

    assert_zero_leakage(result)
    return result


# ---------------------------------------------------------------------------
# 5. CLI Entry Point
# ---------------------------------------------------------------------------


def _load_records_file(path: Path) -> List[Dict[str, Any]]:
    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        return []
    if path.suffix.lower() == ".jsonl":
        return [json.loads(line) for line in raw.splitlines() if line.strip()]
    parsed = json.loads(raw)
    if isinstance(parsed, dict) and isinstance(parsed.get("records"), list):
        return list(parsed["records"])
    if isinstance(parsed, list):
        return list(parsed)
    raise ValueError(f"Expected JSON list, {{'records': [...]}}, or JSONL in {path}")


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build clean-room deduplicated 7:2:1 hive-grouped stratified splits."
    )
    parser.add_argument("--input", type=Path, required=True, help="Input JSON or JSONL manifest.")
    parser.add_argument("--output", type=Path, required=True, help="Output JSON split manifest.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--cal-fraction", type=float, default=0.10)
    parser.add_argument("--max-hamming", type=int, default=4)
    parser.add_argument("--skip-license-filter", action="store_true")
    parser.add_argument("--skip-dedup", action="store_true")
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    records = _load_records_file(args.input)

    rejected_license: List[Dict[str, Any]] = []
    if not args.skip_license_filter:
        records, rejected_license = filter_clean_room_records(records)

    dropped_dups: List[Dict[str, Any]] = []
    if not args.skip_dedup:
        records, dropped_dups = deduplicate_records(records, max_hamming=args.max_hamming)

    split_result = split_hive_grouped_stratified_721(
        records,
        seed=args.seed,
        cal_fraction_of_train=args.cal_fraction,
    )
    assert_zero_leakage(split_result)

    manifest = {
        "schema_version": "hive_grouped_stratified_721_v1",
        "approved_licenses": sorted(APPROVED_LICENSES),
        "license_rejected_count": len(rejected_license),
        "dedup_dropped_count": len(dropped_dups),
        "stats": split_result["stats"],
        "groups": split_result["groups"],
        "splits": {
            "train": split_result["train"],
            "int8_cal": split_result["int8_cal"],
            "test": split_result["test"],
            "val": split_result["val"],
        },
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(split_result["stats"], indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
