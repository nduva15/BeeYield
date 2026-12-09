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


# ---------------------------------------------------------------------------
# Journal-Grade Biostatistics: Cluster Bootstrap, DeLong AUC, Murphy Brier,
# Distribution-Free Conformal Prediction & Online Covariate Drift (PSI + KS)
# ---------------------------------------------------------------------------


def cluster_bootstrap_ci(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    cluster_ids: Sequence[Any],
    metric_fn: Callable[[np.ndarray, np.ndarray], float],
    *,
    n_bootstraps: int = 1000,
    alpha: float = 0.05,
    seed: int = 42,
) -> Dict[str, Any]:
    """
    Hive/Apiary-clustered bootstrap 95% CI (resamples whole hives with replacement)
    so intraclass correlation among repeated frames/clips from the same hive does
    not artificially narrow confidence intervals.
    """
    yt = np.asarray(y_true)
    yp = np.asarray(y_pred)
    clusters = np.asarray(cluster_ids)
    unique_clusters = np.unique(clusters)
    if len(unique_clusters) < 2:
        res = bootstrap_confidence_interval(yt, yp, metric_fn, n_bootstraps=n_bootstraps, alpha=alpha, seed=seed)
        res["num_clusters"] = int(len(unique_clusters))
        return res

    cluster_indices = [np.where(clusters == c)[0] for c in unique_clusters]
    point = float(metric_fn(yt, yp))
    rng = np.random.default_rng(seed)
    n_c = len(cluster_indices)
    scores = np.empty(n_bootstraps, dtype=np.float64)
    for i in range(n_bootstraps):
        sampled = rng.integers(0, n_c, size=n_c)
        idx = np.concatenate([cluster_indices[c] for c in sampled])
        scores[i] = float(metric_fn(yt[idx], yp[idx]))

    return {
        "point": round(point, 4),
        "ci_low": round(float(np.quantile(scores, alpha / 2.0)), 4),
        "ci_high": round(float(np.quantile(scores, 1.0 - alpha / 2.0)), 4),
        "std": round(float(np.std(scores)), 4),
        "num_clusters": int(n_c),
        "n_bootstraps": int(n_bootstraps),
    }


def _delong_structural_components(y_bin: np.ndarray, scores: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Exact DeLong et al. (Biometrics 1988) placement values V10 (positives) and V01 (negatives)."""
    pos = scores[y_bin == 1]
    neg = scores[y_bin == 0]
    m, n = len(pos), len(neg)
    if m == 0 or n == 0:
        raise ValueError("DeLong test requires both positive and negative samples.")
    # Pairwise indicator matrix psi(pos_i, neg_j) in {0, 0.5, 1}
    diff = pos[:, None] - neg[None, :]
    psi = (diff > 0).astype(np.float64) + 0.5 * (diff == 0).astype(np.float64)
    v10 = np.mean(psi, axis=1)  # length m
    v01 = np.mean(psi, axis=0)  # length n
    auc = float(np.mean(v10))
    return auc, v10, v01


def delong_roc_auc_test(
    y_true_binary: Sequence[int],
    scores_incumbent: Sequence[float],
    scores_candidate: Sequence[float],
    alpha: float = 0.05,
) -> Dict[str, Any]:
    """
    Exact non-parametric DeLong et al. (1988) test comparing two correlated ROC-AUCs
    evaluated on the same held-out subjects/hives, with analytical 95% CIs.
    """
    yb = np.asarray(y_true_binary, dtype=np.int64)
    s1 = np.asarray(scores_incumbent, dtype=np.float64)
    s2 = np.asarray(scores_candidate, dtype=np.float64)

    auc1, v10_1, v01_1 = _delong_structural_components(yb, s1)
    auc2, v10_2, v01_2 = _delong_structural_components(yb, s2)
    m, n = len(v10_1), len(v01_1)

    s10 = np.cov(np.vstack([v10_1, v10_2]), ddof=1) if m > 1 else np.zeros((2, 2))
    s01 = np.cov(np.vstack([v01_1, v01_2]), ddof=1) if n > 1 else np.zeros((2, 2))
    cov = s10 / max(1, m) + s01 / max(1, n)

    var1 = max(0.0, float(cov[0, 0]))
    var2 = max(0.0, float(cov[1, 1]))
    var_diff = max(0.0, float(cov[0, 0] + cov[1, 1] - 2.0 * cov[0, 1]))

    z_crit = 1.959963984540054
    delta = auc2 - auc1
    if var_diff <= 1e-12:
        z_stat = 0.0
        p_val = 1.0
    else:
        z_stat = delta / math.sqrt(var_diff)
        p_val = float(math.erfc(abs(z_stat) / math.sqrt(2.0)))

    return {
        "auc_incumbent": round(auc1, 4),
        "auc_incumbent_ci95": [round(max(0.0, auc1 - z_crit * math.sqrt(var1)), 4), round(min(1.0, auc1 + z_crit * math.sqrt(var1)), 4)],
        "auc_candidate": round(auc2, 4),
        "auc_candidate_ci95": [round(max(0.0, auc2 - z_crit * math.sqrt(var2)), 4), round(min(1.0, auc2 + z_crit * math.sqrt(var2)), 4)],
        "auc_delta": round(delta, 4),
        "z_stat": round(z_stat, 4),
        "p_value": round(p_val, 6),
        "statistically_significant": bool(p_val < alpha),
        "candidate_better": bool(delta > 0 and p_val < alpha),
    }


def brier_murphy_decomposition(
    y_true_binary: Sequence[int],
    probs_pos: Sequence[float],
    n_bins: int = 10,
) -> Dict[str, float]:
    """
    Murphy (1973) decomposition of binary Brier Score:
      Brier = Reliability - Resolution + Uncertainty
      Brier Skill Score (BSS) = (Resolution - Reliability) / Uncertainty = 1 - Brier / Uncertainty
    Separates calibration error (Reliability) from discriminative power (Resolution).
    """
    y = np.asarray(y_true_binary, dtype=np.float64)
    p = np.clip(np.asarray(probs_pos, dtype=np.float64), 0.0, 1.0)
    n = len(y)
    o_bar = float(np.mean(y))
    uncertainty = o_bar * (1.0 - o_bar)

    rel = 0.0
    res = 0.0
    for b in range(n_bins):
        lo, hi = b / n_bins, (b + 1) / n_bins
        mask = (p > lo) & (p <= hi) if b > 0 else (p >= lo) & (p <= hi)
        nk = int(np.sum(mask))
        if nk > 0:
            fk = float(np.mean(p[mask]))
            ok = float(np.mean(y[mask]))
            rel += (nk / n) * ((fk - ok) ** 2)
            res += (nk / n) * ((ok - o_bar) ** 2)

    brier_binned = rel - res + uncertainty
    brier_exact = float(np.mean((p - y) ** 2))
    bss = (1.0 - brier_exact / uncertainty) if uncertainty > 1e-12 else 0.0
    return {
        "brier_exact": round(brier_exact, 5),
        "brier_decomposed": round(brier_binned, 5),
        "reliability": round(rel, 5),
        "resolution": round(res, 5),
        "uncertainty": round(uncertainty, 5),
        "brier_skill_score": round(bss, 4),
    }


class SplitConformalClassifier:
    """
    Distribution-Free Split Conformal Prediction (Angelopoulos & Bates, 2023).
    Guarantees finite-sample marginal coverage P(Y_test in C(X_test)) >= 1 - alpha
    under exchangeability. When |C(x)| > 1, edge node flags UNCERTAIN_NO_ALERT.
    """

    def __init__(self, alpha: float = 0.05) -> None:
        if not (0.0 < alpha < 1.0):
            raise ValueError("alpha must be in (0, 1).")
        self.alpha = float(alpha)
        self.q_hat: Optional[float] = None

    def calibrate(self, cal_probs: Sequence[Sequence[float]], cal_labels: Sequence[int]) -> float:
        p = np.asarray(cal_probs, dtype=np.float64)
        y = np.asarray(cal_labels, dtype=np.int64)
        n = len(y)
        # Non-conformity score s_i = 1 - p_i(y_i)
        scores = 1.0 - p[np.arange(n), y]
        q_level = min(1.0, math.ceil((n + 1) * (1.0 - self.alpha)) / float(n))
        self.q_hat = float(np.quantile(scores, q_level, method="higher"))
        return self.q_hat

    def predict_sets(
        self,
        test_probs: Sequence[Sequence[float]],
        class_names: Optional[Sequence[str]] = None,
    ) -> List[Dict[str, Any]]:
        if self.q_hat is None:
            raise RuntimeError("Call calibrate() before predict_sets().")
        p = np.asarray(test_probs, dtype=np.float64)
        threshold = 1.0 - self.q_hat
        results: List[Dict[str, Any]] = []
        for row in p:
            included = [int(c) for c in range(len(row)) if row[c] >= threshold]
            if not included:
                included = [int(np.argmax(row))]
            labels = [class_names[c] for c in included] if class_names is not None else included
            results.append({
                "prediction_set": labels,
                "set_size": len(included),
                "uncertain_no_alert": len(included) != 1,
                "top_class": class_names[int(np.argmax(row))] if class_names is not None else int(np.argmax(row)),
                "top_prob": round(float(np.max(row)), 4),
            })
        return results

    def evaluate_coverage(self, test_probs: Sequence[Sequence[float]], test_labels: Sequence[int]) -> Dict[str, float]:
        sets = self.predict_sets(test_probs)
        y = np.asarray(test_labels, dtype=np.int64)
        covered = [int(y[i]) in sets[i]["prediction_set"] for i in range(len(y))]
        sizes = [sets[i]["set_size"] for i in range(len(y))]
        return {
            "target_coverage": round(1.0 - self.alpha, 4),
            "empirical_coverage": round(float(np.mean(covered)), 4),
            "avg_set_size": round(float(np.mean(sizes)), 3),
            "uncertain_rate": round(float(np.mean([s > 1 for s in sizes])), 4),
            "q_hat": round(float(self.q_hat or 0.0), 4),
        }


def detect_covariate_drift(
    reference_values: Sequence[float],
    live_values: Sequence[float],
    n_bins: int = 10,
) -> Dict[str, Any]:
    """
    Online field drift monitor combining Population Stability Index (PSI)
    and Two-Sample Kolmogorov-Smirnov (KS) statistic.
      PSI < 0.10: stable | 0.10 <= PSI < 0.20: moderate shift | PSI >= 0.20: retraining trigger
    """
    ref = np.asarray(reference_values, dtype=np.float64)
    live = np.asarray(live_values, dtype=np.float64)
    ref = ref[np.isfinite(ref)]
    live = live[np.isfinite(live)]
    if ref.size < 5 or live.size < 5:
        return {"psi": 0.0, "ks_stat": 0.0, "drift_status": "insufficient_data", "retrain_recommended": False}

    edges = np.quantile(ref, np.linspace(0.0, 1.0, n_bins + 1))
    edges[0] = -np.inf
    edges[-1] = np.inf
    edges = np.unique(edges)
    ref_hist, _ = np.histogram(ref, bins=edges)
    live_hist, _ = np.histogram(live, bins=edges)

    eps = 1e-6
    ref_p = np.maximum(ref_hist / float(ref.size), eps)
    live_p = np.maximum(live_hist / float(live.size), eps)
    psi = float(np.sum((live_p - ref_p) * np.log(live_p / ref_p)))

    # Two-sample KS statistic: sup_x |F_ref(x) - F_live(x)|
    all_x = np.sort(np.concatenate([ref, live]))
    cdf_ref = np.searchsorted(np.sort(ref), all_x, side="right") / float(ref.size)
    cdf_live = np.searchsorted(np.sort(live), all_x, side="right") / float(live.size)
    ks_stat = float(np.max(np.abs(cdf_ref - cdf_live)))

    status = "severe_drift" if psi >= 0.20 else ("moderate_drift" if psi >= 0.10 else "stable")
    return {
        "psi": round(psi, 4),
        "ks_stat": round(ks_stat, 4),
        "drift_status": status,
        "retrain_recommended": bool(psi >= 0.20 or ks_stat >= 0.25),
    }
