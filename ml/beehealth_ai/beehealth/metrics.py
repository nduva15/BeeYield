"""Mandatory scientific evaluation suite for BeeHealthAI v2.0.

Computes:
  - Accuracy, Weighted F1, Macro F1, Balanced Accuracy
  - Per-class Precision, Recall, F1, Support (with explicit minority-class gate check)
  - Raw & row-normalized Confusion Matrices
  - 10-bin Expected Calibration Error (ECE)
  - PRD v2.0 success-criteria pass/fail audit & Markdown scientific report rendering
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

from .constants import BEEIMAGE_CLASSES, CLASS_DISPLAY_NAMES


@dataclass
class PrdGateThresholds:
    weighted_f1: float = 0.97
    accuracy: float = 0.98
    min_class_f1: float = 0.85
    max_ece: float = 0.05
    min_disease_precision: float = 0.92


def softmax_with_temperature(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    """Numerically stable temperature-scaled softmax over 2D logits."""
    t = max(0.25, float(temperature))
    scaled = np.asarray(logits, dtype=np.float64) / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


def fit_temperature_scaling(logits: np.ndarray, y_true: np.ndarray) -> float:
    """Fits a scalar post-hoc temperature T > 0 minimizing validation NLL (reduces ECE)."""
    from scipy.optimize import minimize_scalar

    logits_arr = np.asarray(logits, dtype=np.float64)
    y_arr = np.asarray(y_true, dtype=np.int64)
    if len(y_arr) == 0:
        return 1.0

    def nll(temp: float) -> float:
        p = softmax_with_temperature(logits_arr, temp)
        p_true = np.clip(p[np.arange(len(y_arr)), y_arr], 1e-12, 1.0)
        return float(-np.mean(np.log(p_true)))

    res = minimize_scalar(nll, bounds=(0.35, 8.0), method="bounded")
    return round(float(res.x), 4) if res.success else 1.0


def compute_brier_score(probs: np.ndarray, y_true: np.ndarray) -> float:
    """Multiclass Brier score (lower is better; 0.0 is perfect calibration)."""
    probs_arr = np.asarray(probs, dtype=np.float64)
    y_arr = np.asarray(y_true, dtype=np.int64)
    if len(y_arr) == 0:
        return 0.0
    one_hot = np.zeros_like(probs_arr)
    one_hot[np.arange(len(y_arr)), y_arr] = 1.0
    return float(np.mean(np.sum((probs_arr - one_hot) ** 2, axis=1)))


def evaluate_high_precision_gate(
    probs: np.ndarray,
    y_true: np.ndarray,
    disease_class_indices: Sequence[int],
    alert_threshold: float = 0.87,
    uncertain_threshold: float = 0.60,
) -> Dict[str, Any]:
    """
    Evaluates IoT edge high-precision disease gating:
      - Alert triggered ONLY when argmax is in `disease_class_indices` AND max prob >= `alert_threshold`.
      - Uncertain predictions (< `uncertain_threshold`) are queued for active-learning review.
    """
    probs_arr = np.asarray(probs, dtype=np.float64)
    y_arr = np.asarray(y_true, dtype=np.int64)
    if len(y_arr) == 0:
        return {
            "alert_threshold": alert_threshold,
            "uncertain_threshold": uncertain_threshold,
            "alerts_triggered": 0,
            "disease_precision_at_threshold": None,
            "uncertain_logged_count": 0,
            "uncertain_rate": 0.0,
        }

    disease_set = set(int(i) for i in disease_class_indices)
    confs = np.max(probs_arr, axis=1)
    preds = np.argmax(probs_arr, axis=1)

    is_disease_pred = np.array([int(p) in disease_set for p in preds], dtype=bool)
    alert_mask = is_disease_pred & (confs >= alert_threshold)
    alerts_triggered = int(np.sum(alert_mask))
    if alerts_triggered > 0:
        tp = int(np.sum(preds[alert_mask] == y_arr[alert_mask]))
        disease_prec = round(tp / alerts_triggered, 4)
    else:
        disease_prec = None

    uncertain_count = int(np.sum(confs < uncertain_threshold))
    return {
        "alert_threshold": alert_threshold,
        "uncertain_threshold": uncertain_threshold,
        "alerts_triggered": alerts_triggered,
        "disease_precision_at_threshold": disease_prec,
        "uncertain_logged_count": uncertain_count,
        "uncertain_rate": round(uncertain_count / len(y_arr), 4),
    }


def compute_ece(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    """10-bin Expected Calibration Error (ECE)."""
    if len(y_true) == 0:
        return 0.0
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == y_true).astype(np.float64)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = float(len(y_true))
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        mask = (confidences > lo) & (confidences <= hi) if i > 0 else (confidences >= lo) & (confidences <= hi)
        if np.any(mask):
            ece += (float(np.sum(mask)) / n) * abs(float(np.mean(accuracies[mask])) - float(np.mean(confidences[mask])))
    return float(ece)


def evaluate_predictions(
    y_true: np.ndarray,
    probs: np.ndarray,
    class_names: Optional[List[str]] = None,
    thresholds: Optional[PrdGateThresholds] = None,
    latency_ms: Optional[float] = None,
) -> Dict[str, Any]:
    """Compute the full mandatory scientific metrics report from ground-truth labels and class probabilities."""
    from sklearn.metrics import (
        accuracy_score,
        balanced_accuracy_score,
        confusion_matrix,
        f1_score,
        precision_recall_fscore_support,
    )

    names = class_names or list(BEEIMAGE_CLASSES)
    n_classes = len(names)
    labels = list(range(n_classes))

    y_true_arr = np.asarray(y_true, dtype=np.int64)
    probs_arr = np.asarray(probs, dtype=np.float64)
    y_pred = np.argmax(probs_arr, axis=1)

    acc = float(accuracy_score(y_true_arr, y_pred))
    weighted_f1 = float(f1_score(y_true_arr, y_pred, labels=labels, average="weighted", zero_division=0))
    present = sorted(set(int(v) for v in y_true_arr))
    macro_f1 = float(f1_score(y_true_arr, y_pred, labels=present, average="macro", zero_division=0))
    bal_acc = float(balanced_accuracy_score(y_true_arr, y_pred))
    ece = compute_ece(probs_arr, y_true_arr, n_bins=10)
    brier = compute_brier_score(probs_arr, y_true_arr)
    disease_indices = [i for i, n in enumerate(names) if n.lower() != "healthy"]
    iot_gate = evaluate_high_precision_gate(probs_arr, y_true_arr, disease_indices)

    prec, rec, f1s, supp = precision_recall_fscore_support(
        y_true_arr, y_pred, labels=labels, zero_division=0
    )
    per_class: Dict[str, Dict[str, Any]] = {}
    present_f1s: List[float] = []
    for idx, name in enumerate(names):
        s = int(supp[idx])
        f1_val = float(f1s[idx])
        if s > 0:
            present_f1s.append(f1_val)
        per_class[name] = {
            "display_name": CLASS_DISPLAY_NAMES.get(name, name),
            "precision": round(float(prec[idx]), 4),
            "recall": round(float(rec[idx]), 4),
            "f1": round(f1_val, 4),
            "support": s,
        }

    min_class_f1 = min(present_f1s) if present_f1s else 0.0
    cm = confusion_matrix(y_true_arr, y_pred, labels=labels)
    row_sums = np.maximum(cm.sum(axis=1, keepdims=True), 1)
    cm_norm = np.round(cm / row_sums, 4)

    gate = thresholds or PrdGateThresholds()
    disease_prec_val = iot_gate["disease_precision_at_threshold"]
    ece_met = round(ece, 4) <= gate.max_ece
    prd_checks = {
        "weighted_f1_met": weighted_f1 >= gate.weighted_f1,
        "accuracy_met": acc >= gate.accuracy,
        "min_class_f1_met": min_class_f1 >= gate.min_class_f1,
        "ece_met": ece_met,
        "disease_precision_met": (disease_prec_val is not None and disease_prec_val >= gate.min_disease_precision),
        "all_prd_gates_passed": (
            weighted_f1 >= gate.weighted_f1
            and acc >= gate.accuracy
            and min_class_f1 >= gate.min_class_f1
            and ece_met
        ),
        "thresholds": {
            "weighted_f1": gate.weighted_f1,
            "accuracy": gate.accuracy,
            "min_class_f1": gate.min_class_f1,
            "max_ece": gate.max_ece,
            "min_disease_precision": gate.min_disease_precision,
        },
    }

    report: Dict[str, Any] = {
        "n_samples": int(len(y_true_arr)),
        "accuracy": round(acc, 4),
        "weighted_f1": round(weighted_f1, 4),
        "macro_f1": round(macro_f1, 4),
        "balanced_accuracy": round(bal_acc, 4),
        "min_class_f1": round(min_class_f1, 4),
        "ece_10bin": round(ece, 4),
        "brier_score": round(brier, 4),
        "iot_precision_gate": iot_gate,
        "per_class": per_class,
        "confusion_matrix": cm.tolist(),
        "confusion_matrix_normalized": cm_norm.tolist(),
        "prd_checks": prd_checks,
    }
    if latency_ms is not None:
        report["avg_latency_ms"] = round(float(latency_ms), 2)
    return report


def evaluate_multilabel_metrics(
    y_true_binary: np.ndarray,
    probs: np.ndarray,
    label_names: Sequence[str],
    threshold: float = 0.50,
) -> Dict[str, Any]:
    """PRD v3.0 Multi-label independent sigmoid evaluation (supports co-infections)."""
    y_bin = np.asarray(y_true_binary, dtype=np.int64)
    p_arr = np.asarray(probs, dtype=np.float64)
    y_hat = (p_arr >= threshold).astype(np.int64)

    per_label: Dict[str, Dict[str, Any]] = {}
    f1_vals: List[float] = []
    for idx, name in enumerate(label_names):
        yt = y_bin[:, idx]
        yp = y_hat[:, idx]
        tp = int(np.sum((yt == 1) & (yp == 1)))
        fp = int(np.sum((yt == 0) & (yp == 1)))
        fn = int(np.sum((yt == 1) & (yp == 0)))
        prec = tp / max(tp + fp, 1)
        rec = tp / max(tp + fn, 1)
        f1 = (2 * prec * rec) / max(prec + rec, 1e-12) if (tp + fp + fn) > 0 else 1.0
        brier = float(np.mean((p_arr[:, idx] - yt) ** 2))
        if int(np.sum(yt)) > 0:
            f1_vals.append(f1)
        per_label[name] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "brier": round(brier, 4),
            "positives": int(np.sum(yt)),
        }

    return {
        "macro_f1": round(float(np.mean(f1_vals)), 4) if f1_vals else 0.0,
        "min_label_f1": round(float(min(f1_vals)), 4) if f1_vals else 0.0,
        "per_label": per_label,
    }


def render_markdown_report(summary: Dict[str, Any], title: str = "BeeHealthAI v2.0 — Evaluation Report") -> str:
    """Format a metrics dictionary as a publication-ready Markdown report."""
    lines = [
        f"# {title}",
        "",
        "## Headline Metrics",
        "",
        "| Metric | Value | PRD v2.0 Target | Status |",
        "| :--- | :---: | :---: | :---: |",
        f"| **Accuracy** | `{summary['accuracy'] * 100:.2f}%` | `>= 98.00%` | {'PASS' if summary['prd_checks']['accuracy_met'] else 'BELOW TARGET'} |",
        f"| **Weighted F1** | `{summary['weighted_f1']:.4f}` | `>= 0.9700` | {'PASS' if summary['prd_checks']['weighted_f1_met'] else 'BELOW TARGET'} |",
        f"| **Macro F1** | `{summary['macro_f1']:.4f}` | Reported | — |",
        f"| **Balanced Accuracy** | `{summary['balanced_accuracy'] * 100:.2f}%` | Reported | — |",
        f"| **Min Per-Class F1** | `{summary['min_class_f1']:.4f}` | `>= 0.8500` | {'PASS' if summary['prd_checks']['min_class_f1_met'] else 'BELOW TARGET'} |",
        f"| **10-bin ECE** | `{summary['ece_10bin']:.4f}` | Lower is better | — |",
    ]
    if "avg_latency_ms" in summary:
        lines.append(f"| **Avg Latency** | `{summary['avg_latency_ms']:.2f} ms` | `< 200 ms GPU / < 1000 ms CPU` | — |")

    lines.extend([
        "",
        "## Per-Class Breakdown",
        "",
        "| Class | Support | Precision | Recall | F1-Score |",
        "| :--- | :---: | :---: | :---: | :---: |",
    ])
    for cls_key, stats in summary["per_class"].items():
        lines.append(
            f"| `{cls_key}` ({stats['display_name']}) | {stats['support']} | "
            f"{stats['precision']:.4f} | {stats['recall']:.4f} | **{stats['f1']:.4f}** |"
        )

    lines.extend([
        "",
        "## Confusion Matrix (Rows = True, Cols = Predicted)",
        "",
        "```text",
        "\n".join(str(row) for row in summary["confusion_matrix"]),
        "```",
    ])
    return "\n".join(lines) + "\n"
