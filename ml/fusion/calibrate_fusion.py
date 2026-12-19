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
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

COMPETING_RISK_CLASSES: Tuple[str, ...] = ("nominal", "swarm_reproductive", "abscond_stress")


def compute_ece(probs: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> float:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(probs.size, 1)
    for i in range(n_bins):
        mask = (probs >= edges[i]) & (probs < edges[i + 1] if i < n_bins - 1 else probs <= edges[i + 1])
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(labels[mask])) - float(np.mean(probs[mask])))
    return float(ece)


def softmax_logits(logits: np.ndarray) -> np.ndarray:
    """Numerically stable row-wise softmax on (N, C) or (C,) logits."""
    z = np.asarray(logits, dtype=np.float64)
    squeeze = False
    if z.ndim == 1:
        z = z[None, :]
        squeeze = True
    shifted = z - np.max(z, axis=1, keepdims=True)
    exp_z = np.exp(shifted)
    probs = exp_z / np.maximum(np.sum(exp_z, axis=1, keepdims=True), 1e-15)
    return probs[0] if squeeze else probs


def _to_onehot_and_indices(y_true: np.ndarray, n_classes: int) -> Tuple[np.ndarray, np.ndarray]:
    y = np.asarray(y_true)
    if y.ndim == 2:
        y_oh = y.astype(np.float64)
        y_idx = np.argmax(y_oh, axis=1).astype(np.int64)
        return y_oh, y_idx
    y_idx = y.astype(np.int64).ravel()
    y_oh = np.zeros((y_idx.size, n_classes), dtype=np.float64)
    y_oh[np.arange(y_idx.size), np.clip(y_idx, 0, n_classes - 1)] = 1.0
    return y_oh, y_idx


def compute_multiclass_ece(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    """10-bin confidence ECE for multiclass probabilities."""
    p = np.asarray(probs, dtype=np.float64)
    if p.size == 0:
        return 0.0
    _, y_idx = _to_onehot_and_indices(y_true, p.shape[1])
    conf = np.max(p, axis=1)
    pred = np.argmax(p, axis=1)
    acc = (pred == y_idx).astype(np.float64)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(conf.size, 1)
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        mask = (conf >= lo) & (conf <= hi if i == n_bins - 1 else conf < hi)
        if np.any(mask):
            ece += (float(np.sum(mask)) / n) * abs(float(np.mean(acc[mask])) - float(np.mean(conf[mask])))
    return float(ece)


def compute_multiclass_brier(probs: np.ndarray, y_true: np.ndarray) -> float:
    p = np.asarray(probs, dtype=np.float64)
    if p.size == 0:
        return 0.0
    y_oh, _ = _to_onehot_and_indices(y_true, p.shape[1])
    return float(np.mean(np.sum((p - y_oh) ** 2, axis=1)))


def compute_nll(probs: np.ndarray, y_true: np.ndarray) -> float:
    p = np.clip(np.asarray(probs, dtype=np.float64), 1e-12, 1.0)
    if p.size == 0:
        return 0.0
    _, y_idx = _to_onehot_and_indices(y_true, p.shape[1])
    return float(-np.mean(np.log(p[np.arange(y_idx.size), y_idx])))


def fit_competing_risk_temperature(
    logits: Sequence[Sequence[float]],
    y_true: Sequence[int] | np.ndarray,
    *,
    t_min: float = 0.25,
    t_max: float = 5.0,
) -> Dict[str, Any]:
    """
    Fits scalar Temperature Scaling (T > 0) for 3-class competing-risk logits
    `[z_nominal, z_swarm_reproductive, z_abscond_stress]` minimizing NLL.
    """
    z = np.asarray(logits, dtype=np.float64)
    if z.ndim != 2 or z.shape[0] == 0 or not np.all(np.isfinite(z)):
        raise ValueError("logits must be a non-empty finite 2D array (N, C).")
    y_oh, y_idx = _to_onehot_and_indices(np.asarray(y_true), z.shape[1])
    if y_idx.size != z.shape[0]:
        raise ValueError("logits and y_true length mismatch.")

    raw_probs = softmax_logits(z)
    raw_nll = compute_nll(raw_probs, y_idx)
    raw_ece = compute_multiclass_ece(raw_probs, y_idx)
    raw_brier = compute_multiclass_brier(raw_probs, y_oh)

    def _nll_at(t: float) -> float:
        return compute_nll(softmax_logits(z / max(t, 1e-4)), y_idx)

    # Coarse grid + golden-section refinement for global 1D optimum
    grid = np.linspace(t_min, t_max, 96)
    losses = [_nll_at(float(t)) for t in grid]
    best_i = int(np.argmin(losses))
    lo = float(grid[max(0, best_i - 1)])
    hi = float(grid[min(len(grid) - 1, best_i + 1)])
    phi = (np.sqrt(5.0) - 1.0) / 2.0
    for _ in range(40):
        c = hi - phi * (hi - lo)
        d = lo + phi * (hi - lo)
        if _nll_at(c) < _nll_at(d):
            hi = d
        else:
            lo = c
    best_t = round(float((lo + hi) / 2.0), 5)

    cal_probs = softmax_logits(z / best_t)
    cal_nll = compute_nll(cal_probs, y_idx)
    cal_ece = compute_multiclass_ece(cal_probs, y_idx)
    cal_brier = compute_multiclass_brier(cal_probs, y_oh)

    return {
        "temperature": best_t,
        "raw_nll": round(raw_nll, 6),
        "calibrated_nll": round(cal_nll, 6),
        "raw_ece_10bin": round(raw_ece, 5),
        "calibrated_ece_10bin": round(cal_ece, 5),
        "raw_brier": round(raw_brier, 6),
        "calibrated_brier": round(cal_brier, 6),
        "calibrated_probs": cal_probs,
    }


def fit_competing_risk_dirichlet(
    inputs: Sequence[Sequence[float]],
    y_true: Sequence[int] | np.ndarray,
    *,
    inputs_are_logits: bool = False,
    l2_reg: float = 1e-2,
    off_diag_reg: float = 1e-1,
    max_iter: int = 300,
    lr: float = 0.08,
) -> Dict[str, Any]:
    """
    Fits ODIR-regularized Dirichlet calibration (Kull et al., 2019) for 3-class
    competing-risk probabilities/logits: `softmax(W @ log(p) + b)`.
    """
    arr = np.asarray(inputs, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[0] == 0 or not np.all(np.isfinite(arr)):
        raise ValueError("inputs must be a non-empty finite 2D array (N, C).")
    n, c = arr.shape
    y_oh, y_idx = _to_onehot_and_indices(np.asarray(y_true), c)
    if y_idx.size != n:
        raise ValueError("inputs and y_true length mismatch.")

    raw_probs = softmax_logits(arr) if inputs_are_logits else np.clip(arr, 1e-7, 1.0)
    raw_probs = raw_probs / np.sum(raw_probs, axis=1, keepdims=True)
    log_p = np.log(np.clip(raw_probs, 1e-7, 1.0))

    raw_nll = compute_nll(raw_probs, y_idx)
    raw_ece = compute_multiclass_ece(raw_probs, y_idx)
    raw_brier = compute_multiclass_brier(raw_probs, y_oh)

    w = np.eye(c, dtype=np.float64)
    b = np.zeros(c, dtype=np.float64)
    off_mask = 1.0 - np.eye(c, dtype=np.float64)

    # Adam optimizer in pure NumPy
    m_w = np.zeros_like(w)
    v_w = np.zeros_like(w)
    m_b = np.zeros_like(b)
    v_b = np.zeros_like(b)
    beta1, beta2, eps = 0.9, 0.999, 1e-8

    best_loss = float("inf")
    best_w = w.copy()
    best_b = b.copy()

    for step in range(1, max_iter + 1):
        logits_cal = log_p @ w.T + b[None, :]
        p_cal = softmax_logits(logits_cal)
        nll = compute_nll(p_cal, y_idx)
        reg = off_diag_reg * float(np.sum((w * off_mask) ** 2)) + l2_reg * float(np.sum(b ** 2))
        loss = nll + reg
        if loss < best_loss:
            best_loss = loss
            best_w = w.copy()
            best_b = b.copy()

        diff = (p_cal - y_oh) / float(n)  # (N, C)
        grad_w = diff.T @ log_p + 2.0 * off_diag_reg * (w * off_mask)
        grad_b = np.sum(diff, axis=0) + 2.0 * l2_reg * b

        m_w = beta1 * m_w + (1.0 - beta1) * grad_w
        v_w = beta2 * v_w + (1.0 - beta2) * (grad_w ** 2)
        m_b = beta1 * m_b + (1.0 - beta1) * grad_b
        v_b = beta2 * v_b + (1.0 - beta2) * (grad_b ** 2)

        m_w_hat = m_w / (1.0 - beta1 ** step)
        v_w_hat = v_w / (1.0 - beta2 ** step)
        m_b_hat = m_b / (1.0 - beta1 ** step)
        v_b_hat = v_b / (1.0 - beta2 ** step)

        w -= lr * m_w_hat / (np.sqrt(v_w_hat) + eps)
        b -= lr * m_b_hat / (np.sqrt(v_b_hat) + eps)

    cal_probs = softmax_logits(log_p @ best_w.T + best_b[None, :])
    cal_nll = compute_nll(cal_probs, y_idx)
    cal_ece = compute_multiclass_ece(cal_probs, y_idx)
    cal_brier = compute_multiclass_brier(cal_probs, y_oh)

    return {
        "W": [[round(float(val), 6) for val in row] for row in best_w],
        "b": [round(float(val), 6) for val in best_b],
        "raw_nll": round(raw_nll, 6),
        "calibrated_nll": round(cal_nll, 6),
        "raw_ece_10bin": round(raw_ece, 5),
        "calibrated_ece_10bin": round(cal_ece, 5),
        "raw_brier": round(raw_brier, 6),
        "calibrated_brier": round(cal_brier, 6),
        "calibrated_probs": cal_probs,
    }


def apply_competing_risk_calibration(
    logits: Sequence[Sequence[float]] | Sequence[float],
    *,
    temperature: float = 1.0,
    dirichlet_w: Optional[Sequence[Sequence[float]]] = None,
    dirichlet_b: Optional[Sequence[float]] = None,
) -> np.ndarray:
    """Applies Temperature Scaling and optional Dirichlet calibration to 3-class logits."""
    z = np.asarray(logits, dtype=np.float64)
    probs = softmax_logits(z / max(float(temperature), 1e-4))
    if dirichlet_w is not None and dirichlet_b is not None:
        w = np.asarray(dirichlet_w, dtype=np.float64)
        b = np.asarray(dirichlet_b, dtype=np.float64)
        log_p = np.log(np.clip(probs, 1e-7, 1.0))
        if log_p.ndim == 1:
            probs = softmax_logits(w @ log_p + b)
        else:
            probs = softmax_logits(log_p @ w.T + b[None, :])
    return probs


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

    report: Dict[str, object] = {
        "total_records": len(records),
        "unique_hives": len(hives),
        "brier_score": round(brier, 4),
        "ece_10bin": round(ece, 4),
        "false_alarms_per_hive_per_month": round(fa_rate, 3),
        "meets_prd_target": bool(fa_rate <= 0.50 and ece <= 0.04),
        "recommended_priors": priors,
    }

    # Optional 3-class competing-risk calibration summary when records carry simplex probs or logits
    cr_logits: List[List[float]] = []
    cr_probs: List[List[float]] = []
    cr_labels: List[int] = []
    label_map = {
        "nominal": 0,
        "healthy": 0,
        "swarm_reproductive": 1,
        "swarm": 1,
        "abscond_stress": 2,
        "abscond": 2,
    }
    for r in records:
        gt_raw = r.get("ground_truth_class")
        if gt_raw is None:
            gt_raw = r.get("ground_truth_event_type")
        if gt_raw is None:
            continue
        if isinstance(gt_raw, int) and 0 <= gt_raw <= 2:
            gt_idx = gt_raw
        else:
            gt_str = str(gt_raw).strip().lower()
            if gt_str not in label_map:
                continue
            gt_idx = label_map[gt_str]

        if isinstance(r.get("competing_risk_logits"), (list, tuple)) and len(r["competing_risk_logits"]) == 3:
            cr_logits.append([float(x) for x in r["competing_risk_logits"]])
            cr_labels.append(gt_idx)
        elif all(k in r for k in ("p_nominal", "p_swarm_reproductive", "p_abscond_stress")):
            cr_probs.append([
                float(r["p_nominal"]),
                float(r["p_swarm_reproductive"]),
                float(r["p_abscond_stress"]),
            ])
            cr_labels.append(gt_idx)

    if len(cr_labels) >= 6:
        y_cr = np.asarray(cr_labels, dtype=np.int64)
        if len(cr_logits) == len(cr_labels):
            temp_fit = fit_competing_risk_temperature(cr_logits, y_cr)
            dir_fit = fit_competing_risk_dirichlet(cr_logits, y_cr, inputs_are_logits=True)
            report["competing_risk_calibration"] = {
                "temperature": temp_fit["temperature"],
                "temp_ece_10bin": temp_fit["calibrated_ece_10bin"],
                "temp_brier": temp_fit["calibrated_brier"],
                "dirichlet_ece_10bin": dir_fit["calibrated_ece_10bin"],
                "dirichlet_brier": dir_fit["calibrated_brier"],
            }
        elif len(cr_probs) == len(cr_labels):
            dir_fit = fit_competing_risk_dirichlet(cr_probs, y_cr, inputs_are_logits=False)
            report["competing_risk_calibration"] = {
                "dirichlet_W": dir_fit["W"],
                "dirichlet_b": dir_fit["b"],
                "dirichlet_ece_10bin": dir_fit["calibrated_ece_10bin"],
                "dirichlet_brier": dir_fit["calibrated_brier"],
            }

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Calibrate PRD-05 Fusion from Verified Field Logs")
    parser.add_argument("--log", type=Path, default=Path("services/ml-api/data/verified_field/fusion_calibration_log.jsonl"))
    parser.add_argument("--days", type=float, default=30.0)
    args = parser.parse_args()
    report = calibrate_from_log(args.log, observation_days=args.days)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
