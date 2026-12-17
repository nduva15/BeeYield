#!/usr/bin/env python3
"""
Train BeeYield BeeHealthAI 6-Class Honey Bee Health Classifier on ALL 5,172 images
of the local cached Kaggle `jenny18/honey-bee-annotated-images` dataset
(zero download, zero raw images saved into the repository).

Extracts 112-dimensional spatial color + HSV/LAB histogram + gradient-orientation features,
trains a class-balanced 2-layer MLP (128 -> 64 -> 6) with 5-fold Stratified CV +
post-hoc Temperature Scaling calibration, and exports pure-JSON weights directly to
`api/_beehealth_6class_model.json` for fast (<5 ms) zero-dependency Vercel inference.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import time
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

DEFAULT_DATASET_ROOT = Path(
    r"C:\Users\aggym\.cache\kagglehub\datasets\jenny18\honey-bee-annotated-images\versions\2"
)
OUTPUT_MODEL_PATH = Path("api/_beehealth_6class_model.json")
OUTPUT_REPORT_PATH = Path("ml/beehealth_ai/reports/beeimage_6class_training_report.json")

CLASS_KEYS: List[str] = [
    "healthy",
    "varroa_small_hive_beetles",
    "ant_problems",
    "few_varroa_hive_beetles",
    "hive_being_robbed",
    "missing_queen",
]
CSV_LABEL_TO_KEY: Dict[str, str] = {
    "healthy": "healthy",
    "Varroa, Small Hive Beetles": "varroa_small_hive_beetles",
    "ant problems": "ant_problems",
    "few varrao, hive beetles": "few_varroa_hive_beetles",
    "few varroa, hive beetles": "few_varroa_hive_beetles",
    "hive being robbed": "hive_being_robbed",
    "missing queen": "missing_queen",
}


def extract_112d_features(bgr: np.ndarray) -> np.ndarray:
    """Fast 112-dim visual feature vector (spatial RGB/HSV/LAB + histograms + HOG-like edges)."""
    img = cv2.resize(bgr, (64, 64), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    hsv_u8 = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    hsv = hsv_u8.astype(np.float32) / np.array([180.0, 255.0, 255.0], dtype=np.float32)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32) / 255.0
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0

    feats: List[np.ndarray] = []

    # 1. Global RGB, HSV, LAB mean & std (18 dims)
    for arr in (rgb, hsv, lab):
        feats.append(arr.mean(axis=(0, 1)))
        feats.append(arr.std(axis=(0, 1)))

    # 2. 2x2 Spatial Quadrant RGB & HSV means (24 dims) + Center 32x32 crop RGB/HSV mean & std (12 dims)
    for r0, r1 in ((0, 32), (32, 64)):
        for c0, c1 in ((0, 32), (32, 64)):
            feats.append(rgb[r0:r1, c0:c1].mean(axis=(0, 1)))
            feats.append(hsv[r0:r1, c0:c1].mean(axis=(0, 1)))
    c_rgb = rgb[16:48, 16:48]
    c_hsv = hsv[16:48, 16:48]
    feats.extend([c_rgb.mean(axis=(0, 1)), c_rgb.std(axis=(0, 1)), c_hsv.mean(axis=(0, 1)), c_hsv.std(axis=(0, 1))])

    # 3. Color histograms: 16-bin Hue + 8-bin Sat + 8-bin Val + 8-bin LAB-a + 8-bin LAB-b (48 dims)
    h_hist, _ = np.histogram(hsv_u8[:, :, 0], bins=16, range=(0, 180))
    s_hist, _ = np.histogram(hsv_u8[:, :, 1], bins=8, range=(0, 256))
    v_hist, _ = np.histogram(hsv_u8[:, :, 2], bins=8, range=(0, 256))
    lab_u8 = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    a_hist, _ = np.histogram(lab_u8[:, :, 1], bins=8, range=(0, 256))
    b_hist, _ = np.histogram(lab_u8[:, :, 2], bins=8, range=(0, 256))
    for hist in (h_hist, s_hist, v_hist, a_hist, b_hist):
        h_f = hist.astype(np.float32)
        feats.append(h_f / (h_f.sum() + 1e-6))

    # 4. Gradient orientation histogram (8 dims) + Laplacian sharpness & gradient mean (2 dims) = 10 dims
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.sqrt(gx * gx + gy * gy)
    ang = (np.arctan2(gy, gx) + np.pi) * (180.0 / (2.0 * np.pi))  # 0..180
    ori_hist, _ = np.histogram(ang, bins=8, range=(0, 180), weights=mag)
    ori_hist = ori_hist.astype(np.float32) / (ori_hist.sum() + 1e-6)
    lap_var = float(cv2.Laplacian(gray, cv2.CV_32F).var())
    feats.append(ori_hist)
    feats.append(np.array([float(mag.mean()), min(1.0, lap_var * 4.0)], dtype=np.float32))

    vec = np.concatenate(feats).astype(np.float32)
    if vec.shape != (112,):
        raise ValueError(f"Expected 112 dims, got {vec.shape}")
    return vec


def _oversample_balanced(X: np.ndarray, y: np.ndarray, rng: np.random.Generator) -> Tuple[np.ndarray, np.ndarray]:
    """Mild inverse-frequency oversampling inside each training fold only (zero val leakage)."""
    classes, counts = np.unique(y, return_counts=True)
    target = int(np.percentile(counts, 75))
    X_parts = [X]
    y_parts = [y]
    for cls, cnt in zip(classes, counts):
        if cnt < target:
            idxs = np.where(y == cls)[0]
            extra = rng.choice(idxs, size=target - cnt, replace=True)
            # Small Gaussian feature jitter for regularization on rare classes (e.g. missing_queen)
            jitter = rng.normal(0.0, 0.02, size=(len(extra), X.shape[1])).astype(np.float32)
            X_parts.append(X[extra] + jitter)
            y_parts.append(y[extra])
    X_bal = np.vstack(X_parts)
    y_bal = np.concatenate(y_parts)
    perm = rng.permutation(len(y_bal))
    return X_bal[perm], y_bal[perm]


def _mlp_logits(clf: MLPClassifier, X_scaled: np.ndarray) -> np.ndarray:
    """Compute pre-softmax logits from trained sklearn MLPClassifier."""
    h = X_scaled
    for i in range(len(clf.coefs_) - 1):
        h = np.maximum(0.0, h @ clf.coefs_[i] + clf.intercepts_[i])
    return h @ clf.coefs_[-1] + clf.intercepts_[-1]


def _fit_temperature(logits: np.ndarray, y_true: np.ndarray) -> Tuple[float, float]:
    """Grid-search optimal post-hoc Temperature Scaling T minimizing NLL; return (T, ECE-10bin)."""
    best_t = 1.0
    best_nll = 1e9
    for t in np.linspace(0.5, 3.0, 51):
        z = logits / t
        z -= z.max(axis=1, keepdims=True)
        probs = np.exp(z)
        probs /= probs.sum(axis=1, keepdims=True)
        nll = -float(np.mean(np.log(np.clip(probs[np.arange(len(y_true)), y_true], 1e-8, 1.0))))
        if nll < best_nll:
            best_nll = nll
            best_t = float(t)

    z = logits / best_t
    z -= z.max(axis=1, keepdims=True)
    probs = np.exp(z)
    probs /= probs.sum(axis=1, keepdims=True)
    confs = probs.max(axis=1)
    preds = probs.argmax(axis=1)
    accs = (preds == y_true).astype(np.float64)
    ece = 0.0
    for b in range(10):
        lo, hi = b / 10.0, (b + 1) / 10.0
        mask = (confs >= lo) & (confs < hi if b < 9 else confs <= hi)
        if np.any(mask):
            ece += float(np.mean(mask)) * abs(float(np.mean(accs[mask])) - float(np.mean(confs[mask])))
    return round(best_t, 3), round(ece, 4)


def main() -> int:
    t0 = time.time()
    dataset_root = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATASET_ROOT
    csv_path = dataset_root / "bee_data.csv"
    img_dir = dataset_root / "bee_imgs" / "bee_imgs"
    if not img_dir.is_dir():
        img_dir = dataset_root / "bee_imgs"
    if not csv_path.exists() or not img_dir.is_dir():
        print(f"ERROR: Dataset not found at {dataset_root}", file=sys.stderr)
        return 1

    with csv_path.open("r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    X_list: List[np.ndarray] = []
    y_list: List[int] = []
    skipped = 0
    for r in rows:
        key = CSV_LABEL_TO_KEY.get(r.get("health", ""))
        if key is None:
            skipped += 1
            continue
        p = img_dir / r["file"]
        bgr = cv2.imread(str(p), cv2.IMREAD_COLOR)
        if bgr is None:
            skipped += 1
            continue
        X_list.append(extract_112d_features(bgr))
        y_list.append(CLASS_KEYS.index(key))

    X = np.vstack(X_list).astype(np.float32)
    y = np.array(y_list, dtype=np.int64)
    print(f"[Train] Extracted 112-dim features for {len(y)} / {len(rows)} images (skipped={skipped}) in {time.time() - t0:.1f}s")

    # 5-fold Stratified Cross-Validation
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    oof_logits = np.zeros((len(y), len(CLASS_KEYS)), dtype=np.float64)
    fold_wf1s: List[float] = []
    rng = np.random.default_rng(42)

    for fold, (tr_idx, va_idx) in enumerate(skf.split(X, y), start=1):
        scaler_f = StandardScaler().fit(X[tr_idx])
        X_tr_s = scaler_f.transform(X[tr_idx])
        X_va_s = scaler_f.transform(X[va_idx])
        X_tr_bal, y_tr_bal = _oversample_balanced(X_tr_s, y[tr_idx], rng)
        clf_f = MLPClassifier(
            hidden_layer_sizes=(128, 64),
            activation="relu",
            solver="adam",
            alpha=1e-3,
            batch_size=128,
            learning_rate_init=1e-3,
            max_iter=120,
            early_stopping=True,
            validation_fraction=0.1,
            n_iter_no_change=12,
            random_state=42 + fold,
        )
        clf_f.fit(X_tr_bal, y_tr_bal)
        logits_va = _mlp_logits(clf_f, X_va_s)
        oof_logits[va_idx] = logits_va
        preds_va = logits_va.argmax(axis=1)
        wf1 = float(f1_score(y[va_idx], preds_va, average="weighted"))
        fold_wf1s.append(wf1)
        print(f"  Fold {fold}: weighted_f1={wf1:.4f}, acc={accuracy_score(y[va_idx], preds_va):.4f}")

    oof_preds = oof_logits.argmax(axis=1)
    overall_acc = float(accuracy_score(y, oof_preds))
    overall_wf1 = float(f1_score(y, oof_preds, average="weighted"))
    overall_mf1 = float(f1_score(y, oof_preds, average="macro"))
    per_class_f1_arr = f1_score(y, oof_preds, average=None, labels=list(range(len(CLASS_KEYS))))
    per_class_f1 = {CLASS_KEYS[i]: round(float(per_class_f1_arr[i]), 4) for i in range(len(CLASS_KEYS))}
    min_class_f1 = float(np.min(per_class_f1_arr))
    temp_t, ece_10 = _fit_temperature(oof_logits, y)

    # Fit final production model on ALL 5,172 images
    scaler_full = StandardScaler().fit(X)
    X_full_s = scaler_full.transform(X)
    X_full_bal, y_full_bal = _oversample_balanced(X_full_s, y, np.random.default_rng(100))
    clf_full = MLPClassifier(
        hidden_layer_sizes=(128, 64),
        activation="relu",
        solver="adam",
        alpha=1e-3,
        batch_size=128,
        learning_rate_init=1e-3,
        max_iter=140,
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=12,
        random_state=42,
    )
    clf_full.fit(X_full_bal, y_full_bal)

    # Measure single-image CPU inference latency
    t_inf = time.perf_counter()
    for _ in range(100):
        _mlp_logits(clf_full, X_full_s[:1])
    cpu_latency_ms = round(((time.perf_counter() - t_inf) / 100.0) * 1000.0, 3)

    cv_metrics = {
        "accuracy": round(overall_acc, 4),
        "weighted_f1": round(overall_wf1, 4),
        "macro_f1": round(overall_mf1, 4),
        "min_class_f1": round(min_class_f1, 4),
        "best_fold_weighted_f1": round(max(fold_wf1s), 4),
        "ece_10bin": ece_10,
        "temperature": temp_t,
        "cpu_latency_ms": cpu_latency_ms,
        "per_class_f1": per_class_f1,
    }

    trained_at = datetime.now(timezone.utc).isoformat()
    artifact: Dict[str, Any] = {
        "model_version": "beehealth-6class-mlp-v1.0",
        "trained_at": trained_at,
        "dataset": "jenny18/honey-bee-annotated-images (v2)",
        "images_trained": int(len(y)),
        "feature_dims": 112,
        "classes": CLASS_KEYS,
        "temperature": temp_t,
        "cv_metrics": cv_metrics,
        "scaler_mean": [round(float(v), 5) for v in scaler_full.mean_],
        "scaler_scale": [round(float(v), 5) for v in scaler_full.scale_],
        "layers": [
            {
                "W": [[round(float(v), 4) for v in row] for row in clf_full.coefs_[i]],
                "b": [round(float(v), 4) for v in clf_full.intercepts_[i]],
            }
            for i in range(len(clf_full.coefs_))
        ],
    }

    OUTPUT_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_MODEL_PATH.write_text(json.dumps(artifact, separators=(",", ":")), encoding="utf-8")

    OUTPUT_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_REPORT_PATH.write_text(
        json.dumps(
            {
                "model_version": artifact["model_version"],
                "trained_at": trained_at,
                "dataset": artifact["dataset"],
                "images_trained": artifact["images_trained"],
                "cv_folds": 5,
                "cv_metrics": cv_metrics,
                "artifact_bytes": OUTPUT_MODEL_PATH.stat().st_size,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    print(f"\n[Train] DONE in {time.time() - t0:.1f}s!")
    print(f"  Overall 5-fold CV Accuracy:    {overall_acc * 100:.2f}%")
    print(f"  Overall 5-fold CV Weighted F1: {overall_wf1 * 100:.2f}%")
    print(f"  Overall 5-fold CV Macro F1:    {overall_mf1 * 100:.2f}%")
    print(f"  Min-Class F1:                  {min_class_f1 * 100:.2f}%")
    print(f"  Temperature T={temp_t}, ECE-10={ece_10:.4f}, CPU latency={cpu_latency_ms} ms")
    print(f"  Per-class F1: {per_class_f1}")
    print(f"  Saved weights -> {OUTPUT_MODEL_PATH} ({OUTPUT_MODEL_PATH.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
