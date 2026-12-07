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


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(0.25, float(temperature))
    scaled = logits / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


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


def fit_temperature(oof_logits: np.ndarray, y_true: np.ndarray) -> float:
    def nll(temp: float) -> float:
        p = softmax(oof_logits, temp)
        p_true = np.clip(p[np.arange(len(y_true)), y_true], 1e-12, 1.0)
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
    h = x_scaled
    for i, (w, b) in enumerate(zip(mlp.coefs_, mlp.intercepts_)):
        h = h @ w + b
        if i < len(mlp.coefs_) - 1:
            h = np.maximum(0.0, h)
    return h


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

    logo = LeaveOneGroupOut()
    oof_logits = np.zeros((len(y), len(CLASSES)), dtype=np.float64)
    oof_mask = np.zeros(len(y), dtype=bool)

    for train_idx, test_idx in logo.split(x, y, groups):
        y_train = y[train_idx]
        if len(np.unique(y_train)) < 2:
            continue

        scaler = StandardScaler()
        x_tr = scaler.fit_transform(x[train_idx])
        x_te = scaler.transform(x[test_idx])

        mlp = MLPClassifier(
            hidden_layer_sizes=(32, 16),
            activation="relu",
            alpha=1e-2,
            max_iter=600,
            early_stopping=len(train_idx) >= 40,
            random_state=42,
        )
        lin = LogisticRegression(C=1.0, max_iter=500, class_weight="balanced", random_state=42)

        mlp.fit(x_tr, y_train)
        lin.fit(x_tr, y_train)

        # Map fitted classes into full 4-class logit tensor
        fold_mlp_raw = _mlp_logits(mlp, x_te)
        fold_lin_raw = lin.decision_function(x_te)
        if fold_lin_raw.ndim == 1:
            fold_lin_raw = np.column_stack([-fold_lin_raw, fold_lin_raw])

        fold_logits = np.full((len(test_idx), len(CLASSES)), -10.0, dtype=np.float64)
        for col_i, cls_idx in enumerate(mlp.classes_):
            mlp_part = fold_mlp_raw[:, col_i] if fold_mlp_raw.ndim == 2 and col_i < fold_mlp_raw.shape[1] else 0.0
            lin_col = list(lin.classes_).index(cls_idx) if cls_idx in lin.classes_ else None
            lin_part = fold_lin_raw[:, lin_col] if lin_col is not None else 0.0
            fold_logits[:, int(cls_idx)] = 0.65 * mlp_part + 0.35 * lin_part

        oof_logits[test_idx] = fold_logits
        oof_mask[test_idx] = True

    eval_y = y[oof_mask]
    eval_logits = oof_logits[oof_mask]
    temperature = fit_temperature(eval_logits, eval_y)
    eval_probs = softmax(eval_logits, temperature)
    eval_preds = np.argmax(eval_probs, axis=1)

    present_classes = sorted(set(int(v) for v in eval_y))
    macro_f1 = float(f1_score(eval_y, eval_preds, labels=present_classes, average="macro", zero_division=0))
    bal_acc = float(balanced_accuracy_score(eval_y, eval_preds))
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

    # Refit final production ensemble on all labeled hives
    full_scaler = StandardScaler()
    x_all = full_scaler.fit_transform(x)

    final_mlp = MLPClassifier(
        hidden_layer_sizes=(32, 16),
        activation="relu",
        alpha=1e-2,
        max_iter=800,
        random_state=42,
    )
    final_lin = LogisticRegression(C=1.0, max_iter=500, class_weight="balanced", random_state=42)
    final_mlp.fit(x_all, y)
    final_lin.fit(x_all, y)

    # Align final weights to full 4-class output ordering [Healthy, Queenless, Swarming, Stressed]
    def _expand_out_layer(w_raw: np.ndarray, b_raw: np.ndarray, cls_list: np.ndarray) -> Tuple[List[List[float]], List[float]]:
        # w_raw shape: [in_dim, n_present] -> export [4, in_dim]
        in_dim = w_raw.shape[0]
        w_full = np.zeros((len(CLASSES), in_dim), dtype=np.float64)
        b_full = np.full((len(CLASSES),), -6.0, dtype=np.float64)
        for col_i, cls_idx in enumerate(cls_list):
            w_full[int(cls_idx)] = w_raw[:, col_i]
            b_full[int(cls_idx)] = b_raw[col_i]
        return (
            [[round(float(v), 6) for v in row] for row in w_full],
            [round(float(v), 6) for v in b_full],
        )

    w1 = [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[0].T]
    b1 = [round(float(v), 6) for v in final_mlp.intercepts_[0]]
    w2 = [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[1].T]
    b2 = [round(float(v), 6) for v in final_mlp.intercepts_[1]]
    w3, b3 = _expand_out_layer(final_mlp.coefs_[2], final_mlp.intercepts_[2], final_mlp.classes_)

    lin_w_raw = final_lin.coef_.T if final_lin.coef_.shape[0] > 1 else np.column_stack([-final_lin.coef_[0], final_lin.coef_[0]])
    lin_b_raw = final_lin.intercept_ if len(final_lin.intercept_) > 1 else np.array([-final_lin.intercept_[0], final_lin.intercept_[0]])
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
        "ensembleWeights": {"mlp": 0.60, "linear": 0.30, "gaussian": 0.10},
        "temperature": round(float(temperature), 4),
        "lohoBenchmark": {
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "datasetName": dataset_name,
            "hiveCount": int(len(unique_hives)),
            "windowCount": int(len(eval_y)),
            "macroF1": round(macro_f1, 4),
            "balancedAccuracy": round(bal_acc, 4),
            "macroPrAuc": round(macro_pr_auc, 4),
            "ece10Bin": round(ece, 4),
            "temperature": round(float(temperature), 4),
            "perClassF1": per_class_f1,
            "confusionMatrix": cm,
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
        ("mlp", MLPClassifier(hidden_layer_sizes=(32, 16), activation="relu", alpha=1e-2, max_iter=800, random_state=42)),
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
    print(f"Hives / Windows:   {bm['hiveCount']} hives / {bm['windowCount']} windows")
    print(f"LOHO Macro-F1:     {bm['macroF1']:.4f}")
    print(f"Balanced Accuracy: {bm['balancedAccuracy']:.4f}")
    print(f"Macro PR-AUC:      {bm['macroPrAuc']:.4f}")
    print(f"10-bin ECE:        {bm['ece10Bin']:.4f} (Temperature T={bm['temperature']})")
    print(f"Per-class F1:      {bm['perClassF1']}")
    print(f"Exported JSON:     {args.out_public} & {args.out_backend}")
    if artifact.get("onnxModelUrl"):
        print("Exported ONNX:     public/models/beesound_v3.onnx & backend/brain/beesound_v3.onnx")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
