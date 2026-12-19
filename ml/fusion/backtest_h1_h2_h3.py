"""
PRD-15 / PRD-16 Scientific Backtest & Proof Harness (H1 / H2 / H3)
==================================================================
Reuses BeeYield's journal-grade biostatistics directly from
``ml.beehealth_ai.beehealth.scientific_stats`` and binary ECE from
``ml.fusion.shadow_pilot_evaluator`` to evaluate:
  - H1: Dual-Pass / 3-Pass FrameSense Vision vs. Single-Pass Raw & Equalized
  - H2: Multi-Horizon Swarm Lead-Time (7d & 14d ROC-AUC, DeLong, Cluster CI)
  - H3: Dual-Track Swarm vs. Absconding Separation, Murphy Brier, ECE & McNemar
  - End-to-End anti-leakage + temporal monotonicity audit + Shadow Gate verdict
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Dict, Mapping, Optional, Sequence, Tuple, Union

import numpy as np

from ml.beehealth_ai.beehealth.scientific_stats import (
    brier_murphy_decomposition,
    cluster_bootstrap_ci,
    delong_roc_auc_test,
    mcnemar_paired_test,
)
from ml.fusion.shadow_gate import (
    ShadowGateInputs,
    ShadowReleaseGateEvaluator,
)
from ml.fusion.shadow_pilot_evaluator import compute_ece_binary

H3_CLASS_NAMES: Tuple[str, str, str] = ("nominal", "swarm_reproductive", "abscond_stress")
_H3_LABEL_TO_INT: Dict[Union[str, int], int] = {
    "nominal": 0,
    "swarm_reproductive": 1,
    "abscond_stress": 2,
    0: 0,
    1: 1,
    2: 2,
}


def _ensure_same_length(**arrays: Sequence[Any]) -> int:
    lengths = {name: len(seq) for name, seq in arrays.items()}
    if not lengths:
        return 0
    unique = set(lengths.values())
    if len(unique) != 1:
        raise ValueError(f"Mismatched sequence lengths: {lengths}")
    n = next(iter(unique))
    if n == 0:
        raise ValueError(f"Input sequences must be non-empty: {lengths}")
    return n


def _ensure_finite_probs(values: Sequence[float], name: str) -> np.ndarray:
    arr = np.asarray(values, dtype=np.float64)
    if arr.size == 0 or not np.all(np.isfinite(arr)):
        raise ValueError(f"{name} must be non-empty and contain only finite values.")
    if np.any((arr < 0.0) | (arr > 1.0)):
        raise ValueError(f"{name} probabilities must lie in [0.0, 1.0].")
    return arr


def _macro_f1(y_true: np.ndarray, y_pred: np.ndarray, labels: Optional[Sequence[int]] = None) -> float:
    if len(y_true) == 0:
        return 0.0
    classes = list(labels) if labels is not None else sorted(set(y_true.tolist()) | set(y_pred.tolist()))
    if not classes:
        return 0.0
    f1_scores: list[float] = []
    for c in classes:
        tp = float(np.sum((y_true == c) & (y_pred == c)))
        fp = float(np.sum((y_true != c) & (y_pred == c)))
        fn = float(np.sum((y_true == c) & (y_pred != c)))
        denom = 2.0 * tp + fp + fn
        f1_scores.append((2.0 * tp / denom) if denom > 0.0 else 0.0)
    return float(np.mean(f1_scores))


def _binary_f1(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    tp = float(np.sum((y_true == 1) & (y_pred == 1)))
    fp = float(np.sum((y_true == 0) & (y_pred == 1)))
    fn = float(np.sum((y_true == 1) & (y_pred == 0)))
    denom = 2.0 * tp + fp + fn
    return (2.0 * tp / denom) if denom > 0.0 else 0.0


def _binary_recall(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    pos = float(np.sum(y_true == 1))
    if pos == 0.0:
        return 0.0
    tp = float(np.sum((y_true == 1) & (y_pred == 1)))
    return tp / pos


def _accuracy(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    if len(y_true) == 0:
        return 0.0
    return float(np.mean(y_true == y_pred))


def _roc_auc_safe(y_true_bin: np.ndarray, scores: np.ndarray) -> float:
    pos = scores[y_true_bin == 1]
    neg = scores[y_true_bin == 0]
    if len(pos) == 0 or len(neg) == 0:
        return 0.5
    diff = pos[:, None] - neg[None, :]
    psi = (diff > 0).astype(np.float64) + 0.5 * (diff == 0).astype(np.float64)
    return float(np.mean(psi))


def _normalize_h3_labels(labels: Sequence[Union[str, int]], name: str) -> np.ndarray:
    if len(labels) == 0:
        raise ValueError(f"{name} must be non-empty.")
    out: list[int] = []
    for item in labels:
        if isinstance(item, bool) or item not in _H3_LABEL_TO_INT:
            raise ValueError(f"Invalid H3 label {item!r} in {name}; expected one of {H3_CLASS_NAMES} or 0/1/2.")
        out.append(_H3_LABEL_TO_INT[item])
    return np.asarray(out, dtype=np.int64)


def _parse_utc_epoch_s(raw_ts: Any) -> float:
    if isinstance(raw_ts, bool):
        raise ValueError(f"Invalid timestamp: {raw_ts!r}")
    if isinstance(raw_ts, (int, float)):
        val = float(raw_ts)
        if not math.isfinite(val):
            raise ValueError(f"Non-finite timestamp: {raw_ts!r}")
        return val
    if isinstance(raw_ts, datetime):
        dt = raw_ts if raw_ts.tzinfo is not None else raw_ts.replace(tzinfo=timezone.utc)
        return float(dt.astimezone(timezone.utc).timestamp())
    if isinstance(raw_ts, str):
        text = raw_ts.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return float(dt.astimezone(timezone.utc).timestamp())
    raise ValueError(f"Unsupported captured_at_utc value: {raw_ts!r}")


def validate_split_and_timestamps(
    train_records: Sequence[Mapping[str, Any]],
    test_records: Sequence[Mapping[str, Any]],
) -> Dict[str, Any]:
    """
    Assert zero train/test ``(apiary_id, hive_id)`` leakage and strictly
    non-decreasing ``captured_at_utc`` timestamps per hive.
    """
    train_keys: set[Tuple[str, str]] = set()
    for rec in train_records:
        if "apiary_id" not in rec or "hive_id" not in rec:
            raise ValueError("Each train record must include 'apiary_id' and 'hive_id'.")
        train_keys.add((str(rec["apiary_id"]), str(rec["hive_id"])))

    test_keys: set[Tuple[str, str]] = set()
    for rec in test_records:
        if "apiary_id" not in rec or "hive_id" not in rec:
            raise ValueError("Each test record must include 'apiary_id' and 'hive_id'.")
        test_keys.add((str(rec["apiary_id"]), str(rec["hive_id"])))

    overlap = sorted(train_keys & test_keys)
    if overlap:
        raise ValueError(f"Train/test (apiary_id, hive_id) leakage detected: {overlap}")

    for split_name, records in (("train", train_records), ("test", test_records)):
        last_ts_by_hive: Dict[Tuple[str, str], float] = {}
        for idx, rec in enumerate(records):
            if "captured_at_utc" not in rec or rec["captured_at_utc"] is None:
                continue
            key = (str(rec["apiary_id"]), str(rec["hive_id"]))
            ts = _parse_utc_epoch_s(rec["captured_at_utc"])
            prev = last_ts_by_hive.get(key)
            if prev is not None and ts < prev:
                raise ValueError(
                    f"Non-monotonic captured_at_utc in {split_name} for {key} at index {idx}: "
                    f"{ts} < {prev} (negative time step)"
                )
            last_ts_by_hive[key] = ts

    return {
        "zero_leakage_verified": True,
        "monotonic_timestamps_verified": True,
        "train_hive_count": len(train_keys),
        "test_hive_count": len(test_keys),
        "overlap_count": 0,
    }


def evaluate_h1_dual_pass_vision(
    *,
    y_comb_true: Sequence[int],
    comb_pred_raw: Sequence[int],
    comb_pred_eq: Sequence[int],
    comb_pred_3pass: Sequence[int],
    y_varroa_true_hd: Sequence[int],
    varroa_pred_3pass_hd: Sequence[int],
    y_larvae_true: Sequence[int],
    larvae_pred_3pass: Sequence[int],
    varroa_pred_eq_hd: Optional[Sequence[int]] = None,
    larvae_pred_eq: Optional[Sequence[int]] = None,
    alpha: float = 0.05,
) -> Dict[str, Any]:
    """
    Evaluate H1: Single-Pass Raw vs. Single-Pass Equalized vs. 3-Pass FrameSense.

    Thresholds:
      - ``comb_macro_f1 >= 0.92``
      - ``varroa_f1_hd >= 0.90``
      - ``larvae_accuracy > 0.85``
      - Paired McNemar test comparing 3-Pass vs. Single-Pass Equalized.
    """
    _ensure_same_length(
        y_comb_true=y_comb_true,
        comb_pred_raw=comb_pred_raw,
        comb_pred_eq=comb_pred_eq,
        comb_pred_3pass=comb_pred_3pass,
    )
    _ensure_same_length(
        y_varroa_true_hd=y_varroa_true_hd,
        varroa_pred_3pass_hd=varroa_pred_3pass_hd,
    )
    _ensure_same_length(
        y_larvae_true=y_larvae_true,
        larvae_pred_3pass=larvae_pred_3pass,
    )

    yt_comb = np.asarray(y_comb_true, dtype=np.int64)
    p_raw = np.asarray(comb_pred_raw, dtype=np.int64)
    p_eq = np.asarray(comb_pred_eq, dtype=np.int64)
    p_3pass = np.asarray(comb_pred_3pass, dtype=np.int64)

    yt_var = np.asarray(y_varroa_true_hd, dtype=np.int64)
    p_var = np.asarray(varroa_pred_3pass_hd, dtype=np.int64)

    yt_lar = np.asarray(y_larvae_true, dtype=np.int64)
    p_lar = np.asarray(larvae_pred_3pass, dtype=np.int64)

    comb_f1_raw = round(_macro_f1(yt_comb, p_raw), 4)
    comb_f1_eq = round(_macro_f1(yt_comb, p_eq), 4)
    comb_f1_3pass = round(_macro_f1(yt_comb, p_3pass), 4)
    varroa_f1_hd = round(_binary_f1(yt_var, p_var), 4)
    larvae_acc = round(_accuracy(yt_lar, p_lar), 4)

    mcnemar_comb = mcnemar_paired_test(yt_comb, p_eq, p_3pass, alpha=alpha)
    extra_mcnemar: Dict[str, Any] = {}
    if varroa_pred_eq_hd is not None:
        _ensure_same_length(y_varroa_true_hd=y_varroa_true_hd, varroa_pred_eq_hd=varroa_pred_eq_hd)
        extra_mcnemar["varroa_hd"] = mcnemar_paired_test(
            yt_var, np.asarray(varroa_pred_eq_hd, dtype=np.int64), p_var, alpha=alpha
        )
    if larvae_pred_eq is not None:
        _ensure_same_length(y_larvae_true=y_larvae_true, larvae_pred_eq=larvae_pred_eq)
        extra_mcnemar["larvae"] = mcnemar_paired_test(
            yt_lar, np.asarray(larvae_pred_eq, dtype=np.int64), p_lar, alpha=alpha
        )

    checks = {
        "comb_macro_f1_gate": comb_f1_3pass >= 0.92,
        "varroa_f1_hd_gate": varroa_f1_hd >= 0.90,
        "larvae_accuracy_gate": larvae_acc > 0.85,
        "mcnemar_vs_eq_better": bool(mcnemar_comb["candidate_better"]),
    }

    return {
        "comb_macro_f1_raw": comb_f1_raw,
        "comb_macro_f1_equalized": comb_f1_eq,
        "comb_macro_f1": comb_f1_3pass,
        "varroa_f1_hd": varroa_f1_hd,
        "larvae_accuracy": larvae_acc,
        "mcnemar_vs_single_pass_eq": mcnemar_comb,
        "p_value": float(mcnemar_comb["p_value"]),
        "additional_mcnemar": extra_mcnemar,
        "thresholds": {
            "comb_macro_f1_min": 0.92,
            "varroa_f1_hd_min": 0.90,
            "larvae_accuracy_gt": 0.85,
        },
        "checks": checks,
        "passed": bool(all(checks.values())),
    }


def evaluate_h2_swarm_lead_time(
    *,
    y_true_7d: Sequence[int],
    scores_baseline_7d: Sequence[float],
    scores_candidate_7d: Sequence[float],
    y_true_14d: Sequence[int],
    scores_baseline_14d: Sequence[float],
    scores_candidate_14d: Sequence[float],
    hive_ids_7d: Sequence[str],
    hive_ids_14d: Optional[Sequence[str]] = None,
    threshold_5_7d: float = 0.5,
    y_pred_5_7d: Optional[Sequence[int]] = None,
    n_bootstraps: int = 500,
    alpha: float = 0.05,
    seed: int = 42,
) -> Dict[str, Any]:
    """
    Evaluate H2: Held-out 7d & 14d swarm lead-time ROC-AUC, paired DeLong test
    vs. baseline, 5-7d recall, and hive-clustered bootstrap 95% CIs.
    """
    n7 = _ensure_same_length(
        y_true_7d=y_true_7d,
        scores_baseline_7d=scores_baseline_7d,
        scores_candidate_7d=scores_candidate_7d,
        hive_ids_7d=hive_ids_7d,
    )
    hives_14 = hive_ids_7d if hive_ids_14d is None else hive_ids_14d
    _ensure_same_length(
        y_true_14d=y_true_14d,
        scores_baseline_14d=scores_baseline_14d,
        scores_candidate_14d=scores_candidate_14d,
        hive_ids_14d=hives_14,
    )

    yt7 = np.asarray(y_true_7d, dtype=np.int64)
    sb7 = _ensure_finite_probs(scores_baseline_7d, "scores_baseline_7d")
    sc7 = _ensure_finite_probs(scores_candidate_7d, "scores_candidate_7d")

    yt14 = np.asarray(y_true_14d, dtype=np.int64)
    sb14 = _ensure_finite_probs(scores_baseline_14d, "scores_baseline_14d")
    sc14 = _ensure_finite_probs(scores_candidate_14d, "scores_candidate_14d")

    if y_pred_5_7d is not None:
        if len(y_pred_5_7d) != n7:
            raise ValueError("y_pred_5_7d must match length of y_true_7d.")
        pred_7d = np.asarray(y_pred_5_7d, dtype=np.int64)
    else:
        pred_7d = (sc7 >= float(threshold_5_7d)).astype(np.int64)

    delong_7d = delong_roc_auc_test(yt7, sb7, sc7, alpha=alpha)
    delong_14d = delong_roc_auc_test(yt14, sb14, sc14, alpha=alpha)

    roc_auc_7d = float(delong_7d["auc_candidate"])
    roc_auc_14d = float(delong_14d["auc_candidate"])
    recall_5_7d = round(_binary_recall(yt7, pred_7d), 4)

    ci_auc_7d = cluster_bootstrap_ci(
        yt7,
        sc7,
        hive_ids_7d,
        _roc_auc_safe,
        n_bootstraps=n_bootstraps,
        alpha=alpha,
        seed=seed,
    )
    ci_auc_14d = cluster_bootstrap_ci(
        yt14,
        sc14,
        hives_14,
        _roc_auc_safe,
        n_bootstraps=n_bootstraps,
        alpha=alpha,
        seed=seed + 1,
    )
    ci_recall_5_7d = cluster_bootstrap_ci(
        yt7,
        pred_7d,
        hive_ids_7d,
        _binary_recall,
        n_bootstraps=n_bootstraps,
        alpha=alpha,
        seed=seed + 2,
    )

    checks = {
        "roc_auc_7d_gate": roc_auc_7d >= 0.88,
        "roc_auc_14d_gate": roc_auc_14d >= 0.78,
        "swarm_recall_5_7d_gate": recall_5_7d >= 0.70,
        "delong_7d_candidate_better": bool(delong_7d["candidate_better"]),
    }

    return {
        "roc_auc_7d": roc_auc_7d,
        "roc_auc_14d": roc_auc_14d,
        "swarm_recall_5_7d": recall_5_7d,
        "p_value": float(delong_7d["p_value"]),
        "delong_7d": delong_7d,
        "delong_14d": delong_14d,
        "cluster_ci_7d": ci_auc_7d,
        "cluster_ci_14d": ci_auc_14d,
        "cluster_ci_recall_5_7d": ci_recall_5_7d,
        "thresholds": {
            "roc_auc_7d_min": 0.88,
            "roc_auc_14d_min": 0.78,
            "swarm_recall_5_7d_min": 0.70,
        },
        "checks": checks,
        "passed": bool(all(checks.values())),
    }


def evaluate_h3_swarm_vs_absconding(
    *,
    y_true: Sequence[Union[str, int]],
    pred_fusion: Sequence[Union[str, int]],
    pred_audio_baseline: Sequence[Union[str, int]],
    probs_cal_event: Sequence[float],
    probs_raw_event: Sequence[float],
    hive_months: float,
    critical_false_sms_count: Optional[int] = None,
    n_bins: int = 10,
    alpha: float = 0.05,
) -> Dict[str, Any]:
    """
    Evaluate H3: 3-class ``{nominal, swarm_reproductive, abscond_stress}``
    confusion matrix, macro-F1, track-confusion rate, false alerts/hive/month,
    Murphy Brier decomposition, 10-bin ECE, and paired McNemar vs. audio-only.
    """
    if isinstance(hive_months, bool) or not math.isfinite(float(hive_months)) or float(hive_months) <= 0.0:
        raise ValueError(f"hive_months must be finite and > 0, got {hive_months!r}")

    _ensure_same_length(
        y_true=y_true,
        pred_fusion=pred_fusion,
        pred_audio_baseline=pred_audio_baseline,
        probs_cal_event=probs_cal_event,
        probs_raw_event=probs_raw_event,
    )

    yt = _normalize_h3_labels(y_true, "y_true")
    pf = _normalize_h3_labels(pred_fusion, "pred_fusion")
    pa = _normalize_h3_labels(pred_audio_baseline, "pred_audio_baseline")
    p_cal = _ensure_finite_probs(probs_cal_event, "probs_cal_event")
    p_raw = _ensure_finite_probs(probs_raw_event, "probs_raw_event")

    confusion: Dict[str, Dict[str, int]] = {
        true_name: {pred_name: 0 for pred_name in H3_CLASS_NAMES} for true_name in H3_CLASS_NAMES
    }
    for t_idx, p_idx in zip(yt.tolist(), pf.tolist()):
        confusion[H3_CLASS_NAMES[t_idx]][H3_CLASS_NAMES[p_idx]] += 1

    macro_f1 = round(_macro_f1(yt, pf, labels=(0, 1, 2)), 4)

    true_events = int(np.sum((yt == 1) | (yt == 2)))
    cross_conf = (
        confusion["swarm_reproductive"]["abscond_stress"]
        + confusion["abscond_stress"]["swarm_reproductive"]
    )
    track_confusion_rate = round(cross_conf / float(true_events), 4) if true_events > 0 else 1.0

    false_alerts = (
        confusion["nominal"]["swarm_reproductive"] + confusion["nominal"]["abscond_stress"]
    )
    hm = float(hive_months)
    false_alerts_per_hive_month = round(false_alerts / hm, 4)

    if critical_false_sms_count is None:
        crit_fa_count = false_alerts
    else:
        if isinstance(critical_false_sms_count, bool) or critical_false_sms_count < 0:
            raise ValueError(f"critical_false_sms_count must be >= 0, got {critical_false_sms_count!r}")
        crit_fa_count = int(critical_false_sms_count)
    critical_false_sms_per_hive_month = round(crit_fa_count / hm, 4)

    y_event = (yt != 0).astype(np.int64)
    murphy_cal = brier_murphy_decomposition(y_event, p_cal, n_bins=n_bins)
    murphy_raw = brier_murphy_decomposition(y_event, p_raw, n_bins=n_bins)
    brier_cal = float(murphy_cal["brier_exact"])
    brier_raw = float(murphy_raw["brier_exact"])
    ece_10bin = float(compute_ece_binary(p_cal.tolist(), y_event.tolist(), n_bins=n_bins))

    mcnemar_vs_audio = mcnemar_paired_test(yt, pa, pf, alpha=alpha)

    checks = {
        "macro_f1_gate": macro_f1 >= 0.85,
        "track_confusion_gate": track_confusion_rate < 0.10,
        "false_alerts_sla_gate": false_alerts_per_hive_month <= 1.0,
        "ece_10bin_gate": ece_10bin <= 0.04,
        "brier_improved_gate": brier_cal < brier_raw,
    }

    return {
        "confusion_matrix": confusion,
        "macro_f1": macro_f1,
        "track_confusion_rate": track_confusion_rate,
        "false_alerts_count": false_alerts,
        "false_alerts_per_hive_month": false_alerts_per_hive_month,
        "critical_false_sms_per_hive_month": critical_false_sms_per_hive_month,
        "ece_10bin": ece_10bin,
        "brier_cal": brier_cal,
        "brier_raw": brier_raw,
        "reliability": float(murphy_cal["reliability"]),
        "resolution": float(murphy_cal["resolution"]),
        "uncertainty": float(murphy_cal["uncertainty"]),
        "brier_skill_score": float(murphy_cal["brier_skill_score"]),
        "murphy_calibrated": murphy_cal,
        "murphy_raw": murphy_raw,
        "mcnemar_vs_audio_baseline": mcnemar_vs_audio,
        "thresholds": {
            "macro_f1_min": 0.85,
            "track_confusion_rate_lt": 0.10,
            "false_alerts_per_hive_month_max": 1.0,
            "ece_10bin_max": 0.04,
        },
        "checks": checks,
        "passed": bool(all(checks.values())),
    }


def run_full_scientific_proof_suite(
    *,
    train_records: Sequence[Mapping[str, Any]],
    test_records: Sequence[Mapping[str, Any]],
    h1_kwargs: Mapping[str, Any],
    h2_kwargs: Mapping[str, Any],
    h3_kwargs: Mapping[str, Any],
    verified_episodes: int,
    disjoint_apiaries: int,
    hive_types: int,
    clock_sync_valid_pct: Optional[float] = None,
    require_clock_sync: bool = True,
    gate_evaluator: Optional[ShadowReleaseGateEvaluator] = None,
) -> Dict[str, Any]:
    """
    Execute leakage audit, timestamp monotonicity check, H1/H2/H3 proofs,
    and fail-closed Shadow Mode Release Gate evaluation.
    """
    leakage_audit = validate_split_and_timestamps(train_records, test_records)

    h1 = evaluate_h1_dual_pass_vision(**h1_kwargs)
    h2 = evaluate_h2_swarm_lead_time(**h2_kwargs)
    h3 = evaluate_h3_swarm_vs_absconding(**h3_kwargs)

    evaluator = gate_evaluator if gate_evaluator is not None else ShadowReleaseGateEvaluator()
    gate_inputs = ShadowGateInputs(
        verified_episodes=verified_episodes,
        disjoint_apiaries=disjoint_apiaries,
        hive_types=hive_types,
        swarm_recall_5_7d=float(h2["swarm_recall_5_7d"]),
        false_alerts_per_hive_month=float(h3["false_alerts_per_hive_month"]),
        critical_false_sms_per_hive_month=float(h3["critical_false_sms_per_hive_month"]),
        swarm_abscond_f1=float(h3["macro_f1"]),
        track_confusion_rate=float(h3["track_confusion_rate"]),
        ece_10bin=float(h3["ece_10bin"]),
        brier_cal=float(h3["brier_cal"]),
        brier_raw=float(h3["brier_raw"]),
        clock_sync_valid_pct=clock_sync_valid_pct,
    )
    verdict = evaluator.evaluate(gate_inputs, require_clock_sync=require_clock_sync)
    all_passed = bool(h1["passed"] and h2["passed"] and h3["passed"] and verdict.gate_passed)

    return {
        "leakage_audit": leakage_audit,
        "h1": h1,
        "h2": h2,
        "h3": h3,
        "shadow_gate_verdict": verdict.to_dict(),
        "all_hypotheses_passed": all_passed,
    }


def format_proof_markdown(report: Mapping[str, Any]) -> str:
    """Render a concise Markdown summary of a ``run_full_scientific_proof_suite`` report."""
    h1 = report["h1"]
    h2 = report["h2"]
    h3 = report["h3"]
    verdict = report["shadow_gate_verdict"]
    overall = "PASS" if report.get("all_hypotheses_passed") else "FAIL"

    lines = [
        "# BeeYield Scientific Proof Report (H1 / H2 / H3 & Shadow Gate)",
        "",
        f"- **Overall Verdict:** `{overall}`",
        f"- **Recommended Rollout Mode:** `{verdict['recommended_rollout_mode']}`",
        f"- **Evaluated At (UTC):** `{verdict['evaluated_at_utc']}`",
        "",
        "## H1 — Dual/3-Pass FrameSense Vision",
        f"- Status: `{'PASS' if h1['passed'] else 'FAIL'}`",
        f"- Comb Macro-F1 (Raw / Equalized / 3-Pass): "
        f"`{h1['comb_macro_f1_raw']:.4f}` / `{h1['comb_macro_f1_equalized']:.4f}` / `{h1['comb_macro_f1']:.4f}` (gate `>= 0.92`)",
        f"- Varroa HD F1: `{h1['varroa_f1_hd']:.4f}` (gate `>= 0.90`)",
        f"- Larvae Accuracy: `{h1['larvae_accuracy']:.4f}` (gate `> 0.85`)",
        f"- McNemar p-value (3-Pass vs Equalized): `{h1['mcnemar_vs_single_pass_eq']['p_value']:.6f}`",
        "",
        "## H2 — Multi-Horizon Swarm Lead-Time",
        f"- Status: `{'PASS' if h2['passed'] else 'FAIL'}`",
        f"- 7d ROC-AUC: `{h2['roc_auc_7d']:.4f}` (gate `>= 0.88`, DeLong p=`{h2['delong_7d']['p_value']:.6f}`, "
        f"cluster 95% CI `{h2['cluster_ci_7d']['ci_low']:.4f}`–`{h2['cluster_ci_7d']['ci_high']:.4f}`)",
        f"- 14d ROC-AUC: `{h2['roc_auc_14d']:.4f}` (gate `>= 0.78`, DeLong p=`{h2['delong_14d']['p_value']:.6f}`)",
        f"- 5-7d Recall: `{h2['swarm_recall_5_7d']:.4f}` (gate `>= 0.70`)",
        "",
        "## H3 — Swarm vs. Absconding Track Separation & Calibration",
        f"- Status: `{'PASS' if h3['passed'] else 'FAIL'}`",
        f"- 3-Class Macro-F1: `{h3['macro_f1']:.4f}` (gate `>= 0.85`)",
        f"- Track Confusion Rate: `{h3['track_confusion_rate']:.4f}` (gate `< 0.10`)",
        f"- False Alerts / Hive / Month: `{h3['false_alerts_per_hive_month']:.4f}` (gate `<= 1.0`)",
        f"- ECE (10-bin): `{h3['ece_10bin']:.4f}` (gate `<= 0.04`)",
        f"- Brier (Cal / Raw): `{h3['brier_cal']:.5f}` / `{h3['brier_raw']:.5f}` "
        f"(REL=`{h3['reliability']:.5f}`, RES=`{h3['resolution']:.5f}`, UNC=`{h3['uncertainty']:.5f}`)",
        f"- McNemar p-value vs Audio-Only Baseline: `{h3['mcnemar_vs_audio_baseline']['p_value']:.6f}`",
        "",
        "## Shadow Release Gate Verdict",
        f"- Gate Passed: `{verdict['gate_passed']}`",
    ]
    failed = verdict.get("failed_reasons") or []
    if failed:
        lines.append("- Failed Reasons:")
        for reason in failed:
            lines.append(f"  - {reason}")
    else:
        lines.append("- Failed Reasons: None")

    return "\n".join(lines) + "\n"
