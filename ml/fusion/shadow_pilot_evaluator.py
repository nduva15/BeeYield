"""
BeeYield Shadow Pilot & Competing-Risk Swarm SLA Evaluator (PRD-05 / CEBA v2)
=============================================================================
Evaluates continuous multi-hive field logs and `swarm_ground_truth_events`
outcomes against CEBA v2 production release gates:
  1. End-to-End False Alarms per Hive-Month <= 0.25
  2. Calibrated Probability ECE (10-bin) <= 0.04
  3. Swarm-vs-Absconding Cross-Confusion Rate (SWARM_REPRODUCTIVE <-> ABSCOND_STRESS) <= 10% (0.10)
  4. Separate Event-Level PR-AUC (`SWARM_REPRODUCTIVE`, `ABSCOND_STRESS`)
  5. Hive-Clustered Bootstrap 95% Confidence Intervals
  6. Agreement vs. Physical / Extension-Officer Ground Truth:
     Precision, Recall, F1, and Cohen's Kappa.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence

import numpy as np

SWARM_REPRODUCTIVE = "SWARM_REPRODUCTIVE"
ABSCOND_STRESS = "ABSCOND_STRESS"
NOMINAL_EVENT = "NOMINAL"

_SWARM_STATUSES = frozenset({"swarm_urgent", "swarm_departed", "cast_swarm_alert", "swarm_reproductive"})
_ABSCOND_STATUSES = frozenset({"dearth_absconding_risk", "disturbance_urgent", "abscond_stress"})
_RESOLVED_GT_STATUSES = frozenset({"approved_forwarded", "marked_false_positive", "farmer_confirmed"})


@dataclass(frozen=True)
class ShadowPilotEvent:
    hive_id: str
    event_status: str
    fused_probability: float
    sms_dispatched: bool
    ground_truth_confirmed: bool  # True = verified real event, False = verified false alarm
    predicted_event_type: Optional[str] = None  # "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | "NOMINAL" | None
    ground_truth_event_type: Optional[str] = None  # "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | "NOMINAL" | None
    p_swarm_reproductive: Optional[float] = None
    p_abscond_stress: Optional[float] = None
    p_nominal: Optional[float] = None
    ground_truth_status: Optional[str] = None  # swarm_ground_truth_events.status
    shadow_mode: bool = False


def _normalize_event_type(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    val = str(raw).strip().upper()
    if not val:
        return None
    if val in {SWARM_REPRODUCTIVE, "SWARM", "SWARM_URGENT", "SWARM_DEPARTED", "CAST_SWARM_ALERT"}:
        return SWARM_REPRODUCTIVE
    if val in {ABSCOND_STRESS, "ABSCOND", "DEARTH_ABSCONDING_RISK", "DISTURBANCE_URGENT"}:
        return ABSCOND_STRESS
    if val in {NOMINAL_EVENT, "HEALTHY", "NONE", "NORMAL"}:
        return NOMINAL_EVENT
    return None


def _infer_predicted_event_type(event: ShadowPilotEvent) -> Optional[str]:
    explicit = _normalize_event_type(event.predicted_event_type)
    if explicit is not None:
        return explicit
    status_low = str(event.event_status).strip().lower()
    if status_low in _SWARM_STATUSES:
        return SWARM_REPRODUCTIVE
    if status_low in _ABSCOND_STATUSES:
        return ABSCOND_STRESS
    if event.p_swarm_reproductive is not None and event.p_abscond_stress is not None:
        p_s = float(event.p_swarm_reproductive)
        p_a = float(event.p_abscond_stress)
        p_n = float(event.p_nominal) if event.p_nominal is not None else max(0.0, 1.0 - p_s - p_a)
        if p_s >= 0.50 and p_s > p_a and p_s > p_n:
            return SWARM_REPRODUCTIVE
        if p_a >= 0.50 and p_a > p_s and p_a > p_n:
            return ABSCOND_STRESS
    return None


def _infer_ground_truth_event_type(event: ShadowPilotEvent) -> Optional[str]:
    explicit = _normalize_event_type(event.ground_truth_event_type)
    if explicit is not None:
        return explicit
    if not event.ground_truth_confirmed:
        return NOMINAL_EVENT
    pred = _infer_predicted_event_type(event)
    if pred in {SWARM_REPRODUCTIVE, ABSCOND_STRESS}:
        return pred
    return None


def event_from_ground_truth_row(row: Mapping[str, Any]) -> Optional[ShadowPilotEvent]:
    """
    Converts a `public.swarm_ground_truth_events` row into a `ShadowPilotEvent`.
    Returns `None` for unresolved rows (`pending_officer_review`, `expired`) so
    unverified alerts never pollute ground-truth calibration/PR-AUC metrics.
    """
    status = str(row.get("status", "")).strip().lower()
    if status not in _RESOLVED_GT_STATUSES:
        return None

    pred_type = _normalize_event_type(str(row.get("event_type", "")))
    confirmed = status in {"approved_forwarded", "farmer_confirmed"}
    gt_type_raw = row.get("ground_truth_event_type") or row.get("actual_event_type")
    gt_type = _normalize_event_type(str(gt_type_raw)) if gt_type_raw is not None else (
        pred_type if confirmed else NOMINAL_EVENT
    )

    p_swarm = row.get("p_swarm_reproductive")
    p_abscond = row.get("p_abscond_stress")
    p_nom = row.get("p_nominal")
    fused = row.get("fused_prob", row.get("fused_probability", 0.0))
    shadow_mode = bool(row.get("shadow_mode", True))
    sms_dispatched = bool(
        row.get("sms_dispatched")
        if "sms_dispatched" in row and row["sms_dispatched"] is not None
        else (status == "approved_forwarded" or (not shadow_mode and confirmed))
    )

    return ShadowPilotEvent(
        hive_id=str(row.get("hive_id") or row.get("hive_uuid") or "unknown"),
        event_status=str(row.get("event_type") or "unknown").lower(),
        fused_probability=float(fused if fused is not None else 0.0),
        sms_dispatched=sms_dispatched,
        ground_truth_confirmed=confirmed,
        predicted_event_type=pred_type,
        ground_truth_event_type=gt_type,
        p_swarm_reproductive=float(p_swarm) if p_swarm is not None else None,
        p_abscond_stress=float(p_abscond) if p_abscond is not None else None,
        p_nominal=float(p_nom) if p_nom is not None else None,
        ground_truth_status=status,
        shadow_mode=shadow_mode,
    )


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


def compute_pr_auc(y_true: Sequence[int], scores: Sequence[float]) -> Optional[float]:
    """
    Computes exact step-wise Average Precision / PR-AUC in pure NumPy.
    Returns `None` when `y_true` does not contain at least one positive sample.
    """
    yt = np.asarray(y_true, dtype=np.int64).ravel()
    sc = np.asarray(scores, dtype=np.float64).ravel()
    if yt.size == 0 or yt.size != sc.size:
        return None
    valid = np.isfinite(sc)
    yt = yt[valid]
    sc = sc[valid]
    n_pos = int(np.sum(yt == 1))
    if n_pos == 0 or yt.size == 0:
        return None

    order = np.argsort(-sc, kind="mergesort")
    yt_sorted = yt[order]
    tp_cum = np.cumsum(yt_sorted == 1)
    ranks = np.arange(1, yt_sorted.size + 1, dtype=np.float64)
    precisions = tp_cum / ranks
    ap = float(np.sum(precisions[yt_sorted == 1]) / float(n_pos))
    return round(float(np.clip(ap, 0.0, 1.0)), 4)


def _hive_cluster_bootstrap(
    items: Sequence[ShadowPilotEvent],
    metric_fn: Callable[[Sequence[ShadowPilotEvent]], Optional[float]],
    *,
    n_bootstraps: int = 500,
    alpha: float = 0.05,
    seed: int = 42,
) -> Optional[Dict[str, Any]]:
    point = metric_fn(items)
    if point is None or not np.isfinite(point):
        return None
    hive_ids = sorted({e.hive_id for e in items})
    if len(hive_ids) < 2:
        return {
            "point": round(float(point), 4),
            "ci_low": round(float(point), 4),
            "ci_high": round(float(point), 4),
            "num_clusters": len(hive_ids),
            "n_bootstraps": 0,
        }

    by_hive: List[List[ShadowPilotEvent]] = [
        [e for e in items if e.hive_id == h] for h in hive_ids
    ]
    rng = np.random.default_rng(seed)
    n_c = len(by_hive)
    vals: List[float] = []
    for _ in range(n_bootstraps):
        chosen = rng.integers(0, n_c, size=n_c)
        sample: List[ShadowPilotEvent] = []
        for idx in chosen:
            sample.extend(by_hive[int(idx)])
        val = metric_fn(sample)
        if val is not None and np.isfinite(val):
            vals.append(float(val))

    if not vals:
        return {
            "point": round(float(point), 4),
            "ci_low": round(float(point), 4),
            "ci_high": round(float(point), 4),
            "num_clusters": n_c,
            "n_bootstraps": 0,
        }

    arr = np.asarray(vals, dtype=np.float64)
    return {
        "point": round(float(point), 4),
        "ci_low": round(float(np.quantile(arr, alpha / 2.0)), 4),
        "ci_high": round(float(np.quantile(arr, 1.0 - alpha / 2.0)), 4),
        "std": round(float(np.std(arr)), 4),
        "num_clusters": n_c,
        "n_bootstraps": len(vals),
    }


def _track_score(event: ShadowPilotEvent, track: str) -> float:
    if track == SWARM_REPRODUCTIVE:
        if event.p_swarm_reproductive is not None:
            return float(event.p_swarm_reproductive)
        pred = _infer_predicted_event_type(event)
        return float(event.fused_probability) if pred == SWARM_REPRODUCTIVE else 0.0
    if track == ABSCOND_STRESS:
        if event.p_abscond_stress is not None:
            return float(event.p_abscond_stress)
        pred = _infer_predicted_event_type(event)
        return float(event.fused_probability) if pred == ABSCOND_STRESS else 0.0
    return float(event.fused_probability)


def _is_model_false_alarm(event: ShadowPilotEvent) -> bool:
    if event.ground_truth_confirmed:
        return False
    if event.sms_dispatched:
        return True
    pred = _infer_predicted_event_type(event)
    return bool(event.shadow_mode and pred in {SWARM_REPRODUCTIVE, ABSCOND_STRESS})


def _compute_cross_confusion(items: Sequence[ShadowPilotEvent]) -> tuple[int, int, float]:
    cross = 0
    denom = 0
    for e in items:
        gt = _infer_ground_truth_event_type(e)
        if gt not in {SWARM_REPRODUCTIVE, ABSCOND_STRESS}:
            continue
        denom += 1
        pred = _infer_predicted_event_type(e)
        if (gt == SWARM_REPRODUCTIVE and pred == ABSCOND_STRESS) or (
            gt == ABSCOND_STRESS and pred == SWARM_REPRODUCTIVE
        ):
            cross += 1
    rate = round(cross / denom, 4) if denom > 0 else 0.0
    return cross, denom, rate


def evaluate_shadow_pilot(
    events: Sequence[ShadowPilotEvent | Mapping[str, Any]],
    *,
    num_hives: int = 20,
    duration_days: float = 30.0,
    max_false_sms_per_hive_month: float = 0.25,
    max_ece: float = 0.04,
    max_cross_confusion_rate: float = 0.10,
    n_bootstraps: int = 500,
    bootstrap_seed: int = 42,
) -> Dict[str, Any]:
    """
    Computes full PRD-05 / CEBA v2 shadow pilot metrics, separate event-level
    PR-AUCs, hive-cluster bootstrap CIs, cross-confusion rate, ECE, and release-gate verdict.
    """
    resolved_events: List[ShadowPilotEvent] = []
    pending_ground_truth_count = 0
    for item in events:
        if isinstance(item, ShadowPilotEvent):
            if item.ground_truth_status in {"pending_officer_review", "expired"}:
                pending_ground_truth_count += 1
                continue
            resolved_events.append(item)
        else:
            converted = event_from_ground_truth_row(item)
            if converted is None:
                pending_ground_truth_count += 1
            else:
                resolved_events.append(converted)

    months = max(duration_days / 30.0, 1e-6)
    hives = max(num_hives, 1)

    dispatched = [e for e in resolved_events if e.sms_dispatched]
    tp = sum(1 for e in dispatched if e.ground_truth_confirmed)
    fp = sum(1 for e in dispatched if not e.ground_truth_confirmed)
    fn = sum(1 for e in resolved_events if (not e.sms_dispatched) and e.ground_truth_confirmed)
    tn = sum(1 for e in resolved_events if (not e.sms_dispatched) and (not e.ground_truth_confirmed))

    model_false_alarms = sum(1 for e in resolved_events if _is_model_false_alarm(e))
    false_sms_rate = round(fp / (hives * months), 4)
    false_alarms_rate = round(model_false_alarms / (hives * months), 4)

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
        [e.fused_probability for e in resolved_events],
        [1 if e.ground_truth_confirmed else 0 for e in resolved_events],
    )

    # Event-level PR-AUC (overall + separate competing-risk tracks)
    overall_pr_auc = compute_pr_auc(
        [1 if e.ground_truth_confirmed else 0 for e in resolved_events],
        [e.fused_probability for e in resolved_events],
    )
    swarm_pr_auc = compute_pr_auc(
        [1 if _infer_ground_truth_event_type(e) == SWARM_REPRODUCTIVE else 0 for e in resolved_events],
        [_track_score(e, SWARM_REPRODUCTIVE) for e in resolved_events],
    )
    abscond_pr_auc = compute_pr_auc(
        [1 if _infer_ground_truth_event_type(e) == ABSCOND_STRESS else 0 for e in resolved_events],
        [_track_score(e, ABSCOND_STRESS) for e in resolved_events],
    )

    # Swarm vs Absconding cross-confusion
    cross_count, cross_denom, cross_confusion_rate = _compute_cross_confusion(resolved_events)

    # Hive-cluster bootstrap 95% confidence intervals
    def _fn_pr_auc(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        return compute_pr_auc(
            [1 if e.ground_truth_confirmed else 0 for e in sub],
            [e.fused_probability for e in sub],
        )

    def _fn_swarm_pr_auc(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        return compute_pr_auc(
            [1 if _infer_ground_truth_event_type(e) == SWARM_REPRODUCTIVE else 0 for e in sub],
            [_track_score(e, SWARM_REPRODUCTIVE) for e in sub],
        )

    def _fn_abscond_pr_auc(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        return compute_pr_auc(
            [1 if _infer_ground_truth_event_type(e) == ABSCOND_STRESS else 0 for e in sub],
            [_track_score(e, ABSCOND_STRESS) for e in sub],
        )

    def _fn_ece(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        if not sub:
            return None
        return compute_ece_binary(
            [e.fused_probability for e in sub],
            [1 if e.ground_truth_confirmed else 0 for e in sub],
        )

    def _fn_fa_rate(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        if not sub:
            return None
        sub_hives = max(len({e.hive_id for e in sub}), 1)
        fa = sum(1 for e in sub if _is_model_false_alarm(e))
        return round(fa / (sub_hives * months), 4)

    def _fn_cross_conf(sub: Sequence[ShadowPilotEvent]) -> Optional[float]:
        _, denom, rate = _compute_cross_confusion(sub)
        return rate if denom > 0 else None

    cluster_cis: Dict[str, Any] = {}
    if resolved_events:
        for key, fn_metric in (
            ("pr_auc", _fn_pr_auc),
            ("swarm_reproductive_pr_auc", _fn_swarm_pr_auc),
            ("abscond_stress_pr_auc", _fn_abscond_pr_auc),
            ("ece_10bin", _fn_ece),
            ("false_alarms_per_hive_per_month", _fn_fa_rate),
            ("cross_confusion_rate", _fn_cross_conf),
        ):
            ci = _hive_cluster_bootstrap(
                resolved_events,
                fn_metric,
                n_bootstraps=n_bootstraps,
                seed=bootstrap_seed,
            )
            if ci is not None:
                cluster_cis[key] = ci

    gate_false_sms = false_sms_rate <= max_false_sms_per_hive_month
    gate_false_alarms = false_alarms_rate <= max_false_sms_per_hive_month
    gate_ece = ece <= max_ece
    gate_cross_confusion = cross_confusion_rate <= max_cross_confusion_rate
    release_ready = bool(
        len(resolved_events) > 0
        and gate_false_sms
        and gate_false_alarms
        and gate_ece
        and gate_cross_confusion
    )

    return {
        "num_hives": hives,
        "duration_days": duration_days,
        "total_events_evaluated": len(resolved_events),
        "pending_ground_truth_excluded": pending_ground_truth_count,
        "sms_dispatched_count": len(dispatched),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "model_false_alarms": model_false_alarms,
        "false_sms_per_hive_per_month": false_sms_rate,
        "false_alarms_per_hive_per_month": false_alarms_rate,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "cohens_kappa": kappa,
        "ece_10bin": ece,
        "pr_auc": overall_pr_auc,
        "swarm_reproductive_pr_auc": swarm_pr_auc,
        "abscond_stress_pr_auc": abscond_pr_auc,
        "cross_confusion_count": cross_count,
        "cross_confusion_denominator": cross_denom,
        "cross_confusion_rate": cross_confusion_rate,
        "hive_cluster_cis": cluster_cis,
        "gates": {
            "false_sms_sla_passed": gate_false_sms,
            "false_alarms_sla_passed": gate_false_alarms,
            "ece_calibration_passed": gate_ece,
            "cross_confusion_passed": gate_cross_confusion,
        },
        "release_ready": release_ready,
    }


def evaluate_swarm_ground_truth_events(
    rows: Sequence[Mapping[str, Any]],
    *,
    num_hives: Optional[int] = None,
    duration_days: float = 30.0,
    max_false_alarms_per_hive_month: float = 0.25,
    max_ece: float = 0.04,
    max_cross_confusion_rate: float = 0.10,
    n_bootstraps: int = 500,
    bootstrap_seed: int = 42,
) -> Dict[str, Any]:
    """Evaluates raw `public.swarm_ground_truth_events` rows against CEBA v2 gates."""
    distinct_hives = {
        str(r.get("hive_id") or r.get("hive_uuid"))
        for r in rows
        if r.get("hive_id") or r.get("hive_uuid")
    }
    inferred_hives = num_hives if num_hives is not None else max(len(distinct_hives), 1)
    return evaluate_shadow_pilot(
        rows,
        num_hives=inferred_hives,
        duration_days=duration_days,
        max_false_sms_per_hive_month=max_false_alarms_per_hive_month,
        max_ece=max_ece,
        max_cross_confusion_rate=max_cross_confusion_rate,
        n_bootstraps=n_bootstraps,
        bootstrap_seed=bootstrap_seed,
    )
