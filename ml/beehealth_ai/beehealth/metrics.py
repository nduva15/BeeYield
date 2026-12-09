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
from typing import Any, Dict, List, Optional

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)

from .constants import BEEIMAGE_CLASSES, CLASS_DISPLAY_NAMES


@dataclass
class PrdGateThresholds:
    weighted_f1: float = 0.97
    accuracy: float = 0.98
    min_class_f1: float = 0.85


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
    prd_checks = {
        "weighted_f1_met": weighted_f1 >= gate.weighted_f1,
        "accuracy_met": acc >= gate.accuracy,
        "min_class_f1_met": min_class_f1 >= gate.min_class_f1,
        "all_prd_gates_passed": (
            weighted_f1 >= gate.weighted_f1
            and acc >= gate.accuracy
            and min_class_f1 >= gate.min_class_f1
        ),
        "thresholds": {
            "weighted_f1": gate.weighted_f1,
            "accuracy": gate.accuracy,
            "min_class_f1": gate.min_class_f1,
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
        "per_class": per_class,
        "confusion_matrix": cm.tolist(),
        "confusion_matrix_normalized": cm_norm.tolist(),
        "prd_checks": prd_checks,
    }
    if latency_ms is not None:
        report["avg_latency_ms"] = round(float(latency_ms), 2)
    return report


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
