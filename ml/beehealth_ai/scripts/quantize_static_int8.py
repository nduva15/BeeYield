"""
PRD-03 Static INT8 QDQ Calibration Sampling, Temperature Scaling & Release Gates.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Set, Tuple

import numpy as np


@dataclass(frozen=True)
class CalibrationSample:
    image_path: str
    hive_id: str
    hive_type: str
    lighting_bucket: str


@dataclass(frozen=True)
class EvalMetrics:
    macro_f1: float
    ece_10bin: float
    brier_score: float
    cosine_sim: float
    temperature_t: float
    sample_count: int


@dataclass
class QuantizationConfig:
    max_macro_f1_drop: float = 0.010
    max_ece_shift: float = 0.008
    min_cosine_sim: float = 0.985


def select_stratified_kenyan_subset(
    samples: Sequence[CalibrationSample],
    excluded_eval_hive_ids: Set[str],
    target_count: int = 300,
    seed: int = 42,
) -> Tuple[List[CalibrationSample], Dict[Tuple[str, str], int]]:
    """
    Select a hive-disjoint, stratified calibration subset evenly spanning
    (hive_type x lighting_bucket) strata with zero overlap against evaluation hives.
    """
    rng = np.random.default_rng(seed)
    eligible = [s for s in samples if s.hive_id not in excluded_eval_hive_ids]
    strata: Dict[Tuple[str, str], List[CalibrationSample]] = defaultdict(list)
    for s in eligible:
        strata[(s.hive_type, s.lighting_bucket)].append(s)

    for key in strata:
        idx = rng.permutation(len(strata[key]))
        strata[key] = [strata[key][i] for i in idx]

    selected: List[CalibrationSample] = []
    counts: Dict[Tuple[str, str], int] = {k: 0 for k in sorted(strata.keys())}
    keys = sorted(strata.keys())
    cursors = {k: 0 for k in keys}

    while len(selected) < target_count:
        added_any = False
        for k in keys:
            if len(selected) >= target_count:
                break
            cur = cursors[k]
            if cur < len(strata[k]):
                selected.append(strata[k][cur])
                cursors[k] = cur + 1
                counts[k] += 1
                added_any = True
        if not added_any:
            break

    return selected, counts


def compute_ece_10bin(probs: np.ndarray, targets: np.ndarray, n_bins: int = 10) -> float:
    """10-bin Expected Calibration Error over multi-label or binary probabilities."""
    p = np.asarray(probs, dtype=np.float64).ravel()
    y = np.asarray(targets, dtype=np.float64).ravel()
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    n = max(p.size, 1)
    ece = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (p >= lo) & (p <= hi) if lo == 0.0 else (p > lo) & (p <= hi)
        if np.any(mask):
            ece += (float(np.sum(mask)) / n) * abs(float(np.mean(y[mask])) - float(np.mean(p[mask])))
    return float(ece)


def compute_brier_score(probs: np.ndarray, targets: np.ndarray) -> float:
    p = np.asarray(probs, dtype=np.float64)
    y = np.asarray(targets, dtype=np.float64)
    return float(np.mean((p - y) ** 2))


def compute_multilabel_macro_f1(probs: np.ndarray, targets: np.ndarray, threshold: float = 0.5) -> float:
    p = (np.asarray(probs, dtype=np.float64) >= threshold).astype(np.int64)
    y = (np.asarray(targets, dtype=np.float64) >= 0.5).astype(np.int64)
    if p.ndim == 1:
        p = p[:, None]
        y = y[:, None]
    f1s: List[float] = []
    for c in range(p.shape[1]):
        tp = float(np.sum((p[:, c] == 1) & (y[:, c] == 1)))
        fp = float(np.sum((p[:, c] == 1) & (y[:, c] == 0)))
        fn = float(np.sum((p[:, c] == 0) & (y[:, c] == 1)))
        denom = 2.0 * tp + fp + fn
        f1s.append((2.0 * tp / denom) if denom > 0.0 else 0.0)
    return float(np.mean(f1s)) if f1s else 0.0


def fit_temperature_scaling(
    logits: np.ndarray,
    targets: np.ndarray,
    t_min: float = 0.25,
    t_max: float = 6.0,
) -> float:
    """Fit scalar Temperature T minimizing binary cross-entropy (NLL) via golden-section search."""
    x = np.asarray(logits, dtype=np.float64)
    y = np.asarray(targets, dtype=np.float64)

    def nll(temp: float) -> float:
        scaled = np.clip(x / temp, -40.0, 40.0)
        return float(np.mean(np.maximum(scaled, 0.0) - scaled * y + np.log1p(np.exp(-np.abs(scaled)))))

    # Coarse grid + golden-section refinement
    grid = np.linspace(t_min, t_max, 60)
    best_i = int(np.argmin([nll(float(g)) for g in grid]))
    lo = float(grid[max(0, best_i - 1)])
    hi = float(grid[min(len(grid) - 1, best_i + 1)])

    phi = (5.0 ** 0.5 - 1.0) / 2.0
    for _ in range(32):
        c = hi - phi * (hi - lo)
        d = lo + phi * (hi - lo)
        if nll(c) < nll(d):
            hi = d
        else:
            lo = c
    return float(0.5 * (lo + hi))


def _passes_accuracy_gates(
    fp32: EvalMetrics,
    int8: EvalMetrics,
    cfg: QuantizationConfig,
) -> Tuple[bool, List[str]]:
    reasons: List[str] = []
    f1_drop = fp32.macro_f1 - int8.macro_f1
    ece_shift = int8.ece_10bin - fp32.ece_10bin
    if f1_drop > cfg.max_macro_f1_drop:
        reasons.append(f"macro_f1_drop={f1_drop:.4f} > {cfg.max_macro_f1_drop:.4f}")
    if ece_shift > cfg.max_ece_shift:
        reasons.append(f"ece_shift={ece_shift:.4f} > {cfg.max_ece_shift:.4f}")
    if int8.cosine_sim < cfg.min_cosine_sim:
        reasons.append(f"cosine_sim={int8.cosine_sim:.4f} < {cfg.min_cosine_sim:.4f}")
    return (len(reasons) == 0), reasons
