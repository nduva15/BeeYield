"""
BeeYield Edge Bioacoustics — Leave-One-Hive-Out (LOHO) Training, Calibration & Export Pipeline (v3.0)
=====================================================================================================
Trains a calibrated 2-model ensemble (2-Layer ReLU MLP + Multinomial Logistic Regression)
over the gain-invariant 13-D STFT/Welch/YIN acoustic feature vector, evaluated STRICTLY
under Leave-One-Hive-Out (hive-disjoint) cross-validation so hive-box and microphone
resonances NEVER leak between train and test folds.

Usage:
  # 1. From extracted CSV (with columns: hive_id, label, f0..f12 or named feature columns)
  python backend/scripts/train_beesound_model.py --csv features.csv --dataset-name "Kibwezi+OSBH"

  # 2. Directly from Supabase verified physical-inspection ground-truth labels
  python backend/scripts/train_beesound_model.py --from-supabase --dataset-name "BeeYield Field Verified"

  # 3. Export artifacts written:
  #    - public/models/beesound_v3_ensemble.json  (Browser zero-WASM Edge Runtime)
  #    - backend/brain/beesound_v3_ensemble.json  (Python Backend parity)
  #    - public/models/beesound_v3.onnx           (Optional, exported if skl2onnx is installed)
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple
from urllib.parse import urlparse

import httpx
import numpy as np
from scipy.optimize import minimize_scalar
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, balanced_accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

CLASSES = ["Healthy", "Queenless", "Swarming", "Stressed"]
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}
FEATURE_NAMES = [
    "centroid_khz",
    "zcr",
    "rolloff_khz",
    "spectral_flatness",
    "band_100_300",
    "band_300_500",
    "band_500_1500",
    "band_1500_8000",
    "mfcc1_norm",
    "mfcc2_norm",
    "mfcc3_norm",
    "temporal_delta_mfcc",
    "harmonicity",
]
FEATURE_DIM = len(FEATURE_NAMES)

ENSEMBLE_W_MLP = 0.60
ENSEMBLE_W_LIN = 0.30
ENSEMBLE_W_GAUSS = 0.10
GAUSS_PRIOR_TEMP = 4.5
MIN_PROMOTION_LOHO_MACRO_F1 = 0.65
MAX_PROMOTION_ECE_10BIN = 0.04
ABSENT_CLASS_LOGIT = -10.0

# Gain-invariant 13-D Gaussian priors bit-aligned with src/lib/bee-sound-model.ts & acoustic_analyzer.py
GAUSSIAN_CLASS_MODELS: Dict[str, Dict[str, Any]] = {
    "Healthy": {
        "mean": np.array([1.15, 0.085, 2.25, 0.16, 0.42, 0.14, 0.28, 0.16, 0.35, -0.14, 0.08, 0.22, 0.68], dtype=np.float64),
        "std": np.array([0.55, 0.035, 0.85, 0.09, 0.14, 0.07, 0.11, 0.10, 0.35, 0.30, 0.24, 0.14, 0.16], dtype=np.float64),
        "prior": 0.42,
    },
    "Queenless": {
        "mean": np.array([0.78, 0.062, 1.55, 0.14, 0.56, 0.12, 0.22, 0.10, 0.52, -0.32, -0.05, 0.16, 0.58], dtype=np.float64),
        "std": np.array([0.42, 0.028, 0.70, 0.08, 0.14, 0.06, 0.10, 0.08, 0.35, 0.30, 0.24, 0.12, 0.16], dtype=np.float64),
        "prior": 0.22,
    },
    "Swarming": {
        "mean": np.array([1.45, 0.135, 3.05, 0.24, 0.28, 0.28, 0.26, 0.18, 0.25, 0.05, 0.15, 0.46, 0.74], dtype=np.float64),
        "std": np.array([0.60, 0.040, 0.95, 0.10, 0.12, 0.10, 0.11, 0.10, 0.35, 0.30, 0.24, 0.18, 0.15], dtype=np.float64),
        "prior": 0.16,
    },
    "Stressed": {
        "mean": np.array([1.55, 0.125, 2.95, 0.36, 0.30, 0.12, 0.26, 0.32, 0.40, -0.08, 0.20, 0.42, 0.40], dtype=np.float64),
        "std": np.array([0.60, 0.042, 0.95, 0.12, 0.13, 0.07, 0.11, 0.13, 0.36, 0.30, 0.24, 0.18, 0.18], dtype=np.float64),
        "prior": 0.20,
    },
}


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(0.25, float(temperature))
    scaled = logits / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


def gaussian_prior_probs(x: np.ndarray, temperature: float = GAUSS_PRIOR_TEMP) -> np.ndarray:
    """Computes the exact 4-class Gaussian prior probabilities used in runtime blending."""
    n = x.shape[0]
    logp = np.zeros((n, len(CLASSES)), dtype=np.float64)
    for c_idx, cls in enumerate(CLASSES):
        m = GAUSSIAN_CLASS_MODELS[cls]
        std = np.maximum(m["std"], 0.01)
        z = (x - m["mean"][None, :]) / std[None, :]
        ll = math.log(max(m["prior"], 1e-6)) + np.sum(-0.5 * z * z - np.log(std)[None, :], axis=1)
        logp[:, c_idx] = ll
    return softmax(logp, temperature)


def blend_runtime_probs(
    mlp_logits: np.ndarray,
    lin_logits: np.ndarray,
    gauss_probs: np.ndarray,
    temperature: float,
    w_mlp: float = ENSEMBLE_W_MLP,
    w_lin: float = ENSEMBLE_W_LIN,
    w_gauss: float = ENSEMBLE_W_GAUSS,
) -> np.ndarray:
    """
    Matches exact runtime probability-space blending in `bee-sound-runtime.ts`
    and `acoustic_analyzer.py`:
        w_mlp * softmax(z_mlp, T) + w_lin * softmax(z_lin, T) + w_gauss * p_gauss
    """
    p_mlp = softmax(mlp_logits, temperature)
    p_lin = softmax(lin_logits, temperature)
    w_tot = max(w_mlp + w_lin + w_gauss, 1e-6)
    blended = (w_mlp * p_mlp + w_lin * p_lin + w_gauss * gauss_probs) / w_tot
    return np.clip(blended, 1e-12, 1.0)


def expected_calibration_error(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == y_true).astype(np.float64)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for b in range(n_bins):
        lo, hi = bins[b], bins[b + 1]
        mask = (confidences > lo) & (confidences <= hi) if b > 0 else (confidences >= lo) & (confidences <= hi)
        if np.any(mask):
            ece += (np.sum(mask) / max(n, 1)) * abs(float(np.mean(accuracies[mask])) - float(np.mean(confidences[mask])))
    return float(ece)


def fit_temperature(
    mlp_logits: np.ndarray,
    lin_logits: np.ndarray,
    gauss_probs: np.ndarray,
    y_true: np.ndarray,
) -> float:
    """Fits scalar temperature T minimizing NLL of the exact runtime blended ensemble."""
    idx = np.arange(len(y_true))

    def nll(temp: float) -> float:
        p = blend_runtime_probs(mlp_logits, lin_logits, gauss_probs, temp)
        p_true = np.clip(p[idx, y_true], 1e-12, 1.0)
        return float(-np.mean(np.log(p_true)))

    res = minimize_scalar(nll, bounds=(0.35, 8.0), method="bounded")
    return float(res.x) if res.success else 1.0


def load_from_csv(csv_path: Path) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    rows_x: List[List[float]] = []
    rows_y: List[int] = []
    rows_g: List[str] = []

    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            label = (row.get("label") or row.get("verified_label") or "").strip()
            if label not in CLASS_TO_IDX:
                continue
            hive_id = (row.get("hive_id") or row.get("hive") or row.get("hive_code") or "").strip()
            if not hive_id:
                continue
            vec: List[float] = []
            for idx, fname in enumerate(FEATURE_NAMES):
                raw = row.get(fname)
                if raw is None or raw == "":
                    raw = row.get(f"f{idx}")
                if raw is None or raw == "":
                    raise ValueError(f"Missing feature column '{fname}' / 'f{idx}' in {csv_path}")
                vec.append(float(raw))
            rows_x.append(vec)
            rows_y.append(CLASS_TO_IDX[label])
            rows_g.append(hive_id)

    if not rows_x:
        raise ValueError(f"No valid labeled rows found in {csv_path}")
    return np.array(rows_x, dtype=np.float64), np.array(rows_y, dtype=np.int64), np.array(rows_g)


def load_from_supabase() -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or ""
    ).rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    if not url or not key:
        raise RuntimeError("SUPABASE_URL_BEEYIELD and SUPABASE_SERVICE_ROLE_KEY_BEEYIELD are required for --from-supabase")

    parsed = urlparse(url)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise ValueError(f"Unsupported Supabase URL scheme: {parsed.scheme!r}")

    resp = httpx.get(
        f"{url}/rest/v1/acoustic_ground_truth_labels",
        params={
            "select": "hive_code,verified_label,feature_vector",
            "consent_for_training": "eq.true",
            "limit": "10000",
        },
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
        timeout=20.0,
    )
    resp.raise_for_status()
    data = resp.json()

    rows_x, rows_y, rows_g = [], [], []
    for item in data:
        label = str(item.get("verified_label") or "").strip()
        hive_code = str(item.get("hive_code") or "").strip()
        vec = item.get("feature_vector")
        if label in CLASS_TO_IDX and hive_code and isinstance(vec, list) and len(vec) == FEATURE_DIM:
            rows_x.append([float(v) for v in vec])
            rows_y.append(CLASS_TO_IDX[label])
            rows_g.append(hive_code)

    if not rows_x:
        raise RuntimeError("No consented verified acoustic_ground_truth_labels found in Supabase yet.")
    return np.array(rows_x, dtype=np.float64), np.array(rows_y, dtype=np.int64), np.array(rows_g)


def _mlp_logits(mlp: MLPClassifier, x_scaled: np.ndarray) -> np.ndarray:
    """
    Computes pre-activation output logits matching exported weights.
    For binary MLP (sklearn outputs a single sigmoid logit z for classes_[1]),
    expands z -> [-0.5*z, +0.5*z] so softmax(logits, T=1) equals predict_proba
    and avoids sign inversion / shape mismatch.
    """
    h = x_scaled
    for i, (w, b) in enumerate(zip(mlp.coefs_, mlp.intercepts_, strict=True)):
        h = h @ w + b
        if i < len(mlp.coefs_) - 1:
            h = np.maximum(0.0, h)
    if h.ndim == 2 and h.shape[1] == 1 and len(mlp.classes_) == 2:
        z = h[:, 0]
        return np.column_stack([-0.5 * z, 0.5 * z])
    return h


def _expand_out_layer(
    w_raw: np.ndarray,
    b_raw: np.ndarray,
    cls_list: np.ndarray,
) -> Tuple[List[List[float]], List[float]]:
    """
    Aligns output layer weights [in_dim, n_present] and bias [n_present] into
    full 4-class ordering [Healthy, Queenless, Swarming, Stressed].
    Handles binary single-column outputs (shape [in_dim, 1] with 2 classes)
    without IndexError or sign inversion.
    """
    w_mat = np.asarray(w_raw, dtype=np.float64)
    b_vec = np.asarray(b_raw, dtype=np.float64).reshape(-1)
    if w_mat.ndim == 1:
        w_mat = w_mat[:, None]
    if w_mat.shape[1] == 1 and len(cls_list) == 2:
        w_mat = np.column_stack([-0.5 * w_mat[:, 0], 0.5 * w_mat[:, 0]])
        b_vec = np.array([-0.5 * b_vec[0], 0.5 * b_vec[0]], dtype=np.float64)

    in_dim = w_mat.shape[0]
    w_full = np.zeros((len(CLASSES), in_dim), dtype=np.float64)
    b_full = np.full((len(CLASSES),), ABSENT_CLASS_LOGIT, dtype=np.float64)
    for col_i, cls_idx in enumerate(cls_list):
        w_full[int(cls_idx)] = w_mat[:, col_i]
        b_full[int(cls_idx)] = b_vec[col_i]
    return (
        [[round(float(v), 6) for v in row] for row in w_full],
        [round(float(v), 6) for v in b_full],
    )


def _make_mlp() -> MLPClassifier:
    """Identical MLP hyperparameters for both LOHO folds and final refit (no non-grouped early_stopping)."""
    return MLPClassifier(
        hidden_layer_sizes=(32, 16),
        activation="relu",
        alpha=1e-2,
        max_iter=600,
        early_stopping=False,
        random_state=42,
    )


def _make_lin() -> LogisticRegression:
    return LogisticRegression(C=1.0, max_iter=500, class_weight="balanced", random_state=42)


def train_and_evaluate_loho(
    x: np.ndarray,
    y: np.ndarray,
    groups: np.ndarray,
    dataset_name: str,
    version: str = "3.0.0",
) -> Dict[str, Any]:
    unique_hives = np.unique(groups)
    if len(unique_hives) < 2:
        raise ValueError(f"Leave-One-Hive-Out CV requires at least 2 distinct hives (found {len(unique_hives)}).")

    all_gauss_probs = gaussian_prior_probs(x)

    logo = LeaveOneGroupOut()
    oof_mlp_logits = np.full((len(y), len(CLASSES)), ABSENT_CLASS_LOGIT, dtype=np.float64)
    oof_lin_logits = np.full((len(y), len(CLASSES)), ABSENT_CLASS_LOGIT, dtype=np.float64)
    oof_mask = np.zeros(len(y), dtype=bool)

    for train_idx, test_idx in logo.split(x, y, groups):
        y_train = y[train_idx]
        if len(np.unique(y_train)) < 2:
            continue

        scaler = StandardScaler()
        x_tr = scaler.fit_transform(x[train_idx])
        x_te = scaler.transform(x[test_idx])

        mlp = _make_mlp()
        lin = _make_lin()

        mlp.fit(x_tr, y_train)
        lin.fit(x_tr, y_train)

        # Map fitted classes into full 4-class logit tensors
        fold_mlp_raw = _mlp_logits(mlp, x_te)
        fold_lin_raw = lin.decision_function(x_te)
        if fold_lin_raw.ndim == 1:
            fold_lin_raw = np.column_stack([-0.5 * fold_lin_raw, 0.5 * fold_lin_raw])

        fold_mlp_full = np.full((len(test_idx), len(CLASSES)), ABSENT_CLASS_LOGIT, dtype=np.float64)
        for col_i, cls_idx in enumerate(mlp.classes_):
            fold_mlp_full[:, int(cls_idx)] = fold_mlp_raw[:, col_i]

        fold_lin_full = np.full((len(test_idx), len(CLASSES)), ABSENT_CLASS_LOGIT, dtype=np.float64)
        for col_i, cls_idx in enumerate(lin.classes_):
            fold_lin_full[:, int(cls_idx)] = fold_lin_raw[:, col_i]

        oof_mlp_logits[test_idx] = fold_mlp_full
        oof_lin_logits[test_idx] = fold_lin_full
        oof_mask[test_idx] = True

    if not np.any(oof_mask):
        raise ValueError("No LOHO fold contained at least 2 training classes; cannot evaluate ensemble.")

    eval_y = y[oof_mask]
    eval_groups = groups[oof_mask]
    eval_mlp_logits = oof_mlp_logits[oof_mask]
    eval_lin_logits = oof_lin_logits[oof_mask]
    eval_gauss = all_gauss_probs[oof_mask]

    # Fit final exported temperature on all OOF predictions using the exact runtime blend
    temperature = fit_temperature(eval_mlp_logits, eval_lin_logits, eval_gauss, eval_y)

    # Nested hive-disjoint calibration for honest out-of-sample ECE when >= 3 evaluated hives exist
    eval_hives = np.unique(eval_groups)
    if len(eval_hives) >= 3:
        eval_probs = np.zeros((len(eval_y), len(CLASSES)), dtype=np.float64)
        for h in eval_hives:
            h_mask = eval_groups == h
            cal_mask = ~h_mask
            if len(np.unique(eval_y[cal_mask])) >= 2:
                t_fold = fit_temperature(
                    eval_mlp_logits[cal_mask],
                    eval_lin_logits[cal_mask],
                    eval_gauss[cal_mask],
                    eval_y[cal_mask],
                )
            else:
                t_fold = temperature
            eval_probs[h_mask] = blend_runtime_probs(
                eval_mlp_logits[h_mask],
                eval_lin_logits[h_mask],
                eval_gauss[h_mask],
                t_fold,
            )
    else:
        eval_probs = blend_runtime_probs(eval_mlp_logits, eval_lin_logits, eval_gauss, temperature)

    eval_preds = np.argmax(eval_probs, axis=1)

    present_classes = sorted(set(int(v) for v in eval_y))
    macro_f1 = float(f1_score(eval_y, eval_preds, labels=present_classes, average="macro", zero_division=0))
    bal_acc = (
        float(balanced_accuracy_score(eval_y, eval_preds))
        if len(present_classes) >= 2
        else float(np.mean(eval_preds == eval_y))
    )
    ece = expected_calibration_error(eval_probs, eval_y, n_bins=10)

    per_class_f1_arr = f1_score(eval_y, eval_preds, labels=list(range(len(CLASSES))), average=None, zero_division=0)
    per_class_f1 = {cls: round(float(per_class_f1_arr[i]), 4) for i, cls in enumerate(CLASSES)}

    pr_aucs: List[float] = []
    for cls_i in present_classes:
        y_bin = (eval_y == cls_i).astype(np.int32)
        if 0 < int(np.sum(y_bin)) < len(y_bin):
            pr_aucs.append(float(average_precision_score(y_bin, eval_probs[:, cls_i])))
    macro_pr_auc = float(np.mean(pr_aucs)) if pr_aucs else 0.0
    cm = confusion_matrix(eval_y, eval_preds, labels=list(range(len(CLASSES)))).tolist()

    # Refit final production ensemble on all labeled hives using identical hyperparameters
    full_scaler = StandardScaler()
    x_all = full_scaler.fit_transform(x)

    final_mlp = _make_mlp()
    final_lin = _make_lin()
    final_mlp.fit(x_all, y)
    final_lin.fit(x_all, y)

    w1 = [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[0].T]
    b1 = [round(float(v), 6) for v in final_mlp.intercepts_[0]]
    w2 = [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[1].T]
    b2 = [round(float(v), 6) for v in final_mlp.intercepts_[1]]
    w3, b3 = _expand_out_layer(final_mlp.coefs_[2], final_mlp.intercepts_[2], final_mlp.classes_)

    if final_lin.coef_.shape[0] > 1:
        lin_w_raw = final_lin.coef_.T
        lin_b_raw = final_lin.intercept_
    else:
        lin_w_raw = np.column_stack([-0.5 * final_lin.coef_[0], 0.5 * final_lin.coef_[0]])
        lin_b_raw = np.array([-0.5 * final_lin.intercept_[0], 0.5 * final_lin.intercept_[0]], dtype=np.float64)
    lin_w, lin_b = _expand_out_layer(lin_w_raw, lin_b_raw, final_lin.classes_)

    artifact: Dict[str, Any] = {
        "version": version,
        "format": "beeyield-ensemble-v3",
        "featureDim": FEATURE_DIM,
        "classes": CLASSES,
        "scaler": {
            "mean": [round(float(v), 6) for v in full_scaler.mean_],
            "std": [round(float(max(v, 1e-6)), 6) for v in full_scaler.scale_],
        },
        "mlp": {"w1": w1, "b1": b1, "w2": w2, "b2": b2, "w3": w3, "b3": b3},
        "linear": {"weights": lin_w, "bias": lin_b},
        "ensembleWeights": {"mlp": ENSEMBLE_W_MLP, "linear": ENSEMBLE_W_LIN, "gaussian": ENSEMBLE_W_GAUSS},
        "temperature": round(float(temperature), 4),
        "lohoBenchmark": {
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "datasetName": dataset_name,
            "hiveCount": int(len(eval_hives)),
            "windowCount": int(len(eval_y)),
            "skippedWindows": int(len(y) - len(eval_y)),
            "macroF1": round(macro_f1, 4),
            "balancedAccuracy": round(bal_acc, 4),
            "macroPrAuc": round(macro_pr_auc, 4),
            "ece10Bin": round(ece, 4),
            "temperature": round(float(temperature), 4),
            "perClassF1": per_class_f1,
            "confusionMatrix": cm,
            "promotionGatePassed": bool(
                macro_f1 >= MIN_PROMOTION_LOHO_MACRO_F1 and ece <= MAX_PROMOTION_ECE_10BIN
            ),
        },
        "onnxModelUrl": None,
    }
    return artifact


def maybe_export_onnx(x: np.ndarray, y: np.ndarray, out_onnx_paths: List[Path]) -> bool:
    try:
        from skl2onnx import convert_sklearn  # type: ignore
        from skl2onnx.common.data_types import FloatTensorType  # type: ignore
        from sklearn.pipeline import Pipeline
    except ImportError:
        return False

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("mlp", _make_mlp()),
    ])
    pipe.fit(x, y)
    onnx_model = convert_sklearn(pipe, initial_types=[("features", FloatTensorType([None, FEATURE_DIM]))])
    raw = onnx_model.SerializeToString()
    for p in out_onnx_paths:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(raw)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Train & LOHO-benchmark BeeYield Edge Acoustic Ensemble v3")
    parser.add_argument("--csv", type=str, help="Path to extracted 13-D features CSV (hive_id,label,centroid_khz,...)")
    parser.add_argument("--from-supabase", action="store_true", help="Pull verified ground-truth rows from Supabase")
    parser.add_argument("--dataset-name", type=str, default="BeeYield Labeled Hives", help="Dataset label for provenance")
    parser.add_argument("--version", type=str, default="3.0.0", help="Artifact version tag")
    parser.add_argument("--out-public", type=str, default="public/models/beesound_v3_ensemble.json")
    parser.add_argument("--out-backend", type=str, default="backend/brain/beesound_v3_ensemble.json")
    args = parser.parse_args()

    if args.from_supabase:
        x, y, groups = load_from_supabase()
    elif args.csv:
        x, y, groups = load_from_csv(Path(args.csv))
    else:
        parser.error("Specify either --csv <path> or --from-supabase")
        return 2

    artifact = train_and_evaluate_loho(x, y, groups, dataset_name=args.dataset_name, version=args.version)

    # Optional ONNX export if skl2onnx is installed
    onnx_paths = [Path("public/models/beesound_v3.onnx"), Path("backend/brain/beesound_v3.onnx")]
    if maybe_export_onnx(x, y, onnx_paths):
        artifact["onnxModelUrl"] = "/models/beesound_v3.onnx"

    for out_path in (Path(args.out_public), Path(args.out_backend)):
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    bm = artifact["lohoBenchmark"]
    print("=== BeeYield LOHO Cross-Validation Report ===")
    print(f"Dataset:           {bm['datasetName']}")
    print(f"Hives / Windows:   {bm['hiveCount']} hives / {bm['windowCount']} windows (skipped {bm['skippedWindows']})")
    print(f"LOHO Macro-F1:     {bm['macroF1']:.4f}")
    print(f"Balanced Accuracy: {bm['balancedAccuracy']:.4f}")
    print(f"Macro PR-AUC:      {bm['macroPrAuc']:.4f}")
    print(f"10-bin ECE:        {bm['ece10Bin']:.4f} (Temperature T={bm['temperature']})")
    print(f"Per-class F1:      {bm['perClassF1']}")
    print(f"Promotion Gate:    {'PASS' if bm['promotionGatePassed'] else 'QUARANTINED (sub-gate)'}")
    print(f"Exported JSON:     {args.out_public} & {args.out_backend}")
    if artifact.get("onnxModelUrl"):
        print("Exported ONNX:     public/models/beesound_v3.onnx & backend/brain/beesound_v3.onnx")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
