"""
BeeVision — Zero-Disk RAM-Streaming 15-Class Farm Insect Trainer
================================================================
Streams real images from Kaggle (`tarundalal/dangerous-insects-dataset`, the dataset
behind `utkarshsaxenadn/farm-insect-detection-transfer-learning`) directly into RAM
via Kaggle's public file API (ZERO raw images written to disk!), extracts a 48-D
deterministic color/center/HOG/quadrant feature vector that matches the browser
Canvas runtime (`src/lib/beevision-insect-runtime.ts`) 1-for-1, trains a calibrated
MLP + Logistic Regression ensemble with 5-fold Stratified CV, and exports:
  - `public/models/beevision_farm_insects.json`
  - `backend/brain/beevision_farm_insects.json`
"""

from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageOps
from scipy.optimize import minimize_scalar
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

DATASET_SLUG = "tarundalal/dangerous-insects-dataset"
IMG_SIZE = 64
FEATURE_DIM = 48

IPM_GUIDANCE: Dict[str, Dict[str, str]] = {
    "Africanized Honey Bees (Killer Bees)": {
        "role": "Beneficial Pollinator — DO NOT SPRAY",
        "roleSw": "Mchavushaji Muhimu — USIPULIZE DAWA",
        "ipmEn": "Protect this honeybee colony. Never spray insecticides; contact a BeeYield apiarist for safe hive relocation if near walkways.",
        "ipmSw": "Linda kundi hili la nyuki. Usipulize dawa za wadudu; wasiliana na mtaalamu wa BeeYield kuwahamisha salama ikiwa wako karibu na njia.",
    },
    "Fruit Flies": {
        "role": "Major Orchard Pest (Mango / Citrus)",
        "roleSw": "Mdudu Hatari wa Matunda (Maembe / Machungwa)",
        "ipmEn": "Deploy methyl-eugenol pheromone traps & protein bait stations; zero daytime broad-spectrum sprays during bloom to protect honeybees.",
        "ipmSw": "Weka mitego ya pheromone (methyl-eugenol) na chambo cha protini; usipulize sumu mchana wakati wa maua kulinda nyuki.",
    },
    "Fall Armyworms": {
        "role": "Major Cereal Pest (Maize / Sorghum)",
        "roleSw": "Kiwaavi Jeshi Hatari (Mahindi / Mtama)",
        "ipmEn": "Apply Bacillus thuringiensis (Bt) or neem extract strictly after 18:30 so foraging bees are safely inside hives.",
        "ipmSw": "Tumia Bacillus thuringiensis (Bt) au dawa ya mwarobaini baada ya saa 12:30 jioni nyuki wakiwa mzingani.",
    },
    "Aphids": {
        "role": "Sap-Sucking Crop Pest",
        "roleSw": "Vidukari (Wadudu Wanaonyonya Mimea)",
        "ipmEn": "Use insecticidal soap, neem oil, or ladybug biocontrol strictly after 18:30; avoid systemic neonicotinoids before bloom.",
        "ipmSw": "Tumia sabuni ya wadudu au mafuta ya mwarobaini baada ya saa 12:30 jioni pekee; epuka neonicotinoids kabla ya maua.",
    },
    "Thrips": {
        "role": "Blossom & Foliage Pest",
        "roleSw": "Thrips (Wadudu wa Maua na Majani)",
        "ipmEn": "Install blue sticky traps and apply evening biopesticides; never spray open blossoms during 07:00–17:30 bee flight hours.",
        "ipmSw": "Tumia mitego ya bluu yenye gundi na dawa za kibiolojia jioni; usipulize maua wazi mchana.",
    },
    "Spider Mites": {
        "role": "Dryland Foliage Pest",
        "roleSw": "Utitiri wa Majani (Msimu wa Ukame)",
        "ipmEn": "Reduce dust/drought stress with proper irrigation and apply horticultural oil or predatory mites outside flight hours.",
        "ipmSw": "Punguza vumbi na ukame kwa umwagiliaji mzuri na tumia mafuta ya mimea jioni baada ya nyuki kurudi mzingani.",
    },
}


def _kaggle_https_get(url: str, timeout: int) -> bytes:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "www.kaggle.com":
        raise ValueError(f"Blocked non-Kaggle HTTPS URL: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})  # noqa: S310
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return resp.read()


def list_all_dataset_files() -> Dict[str, List[str]]:
    by_class: Dict[str, List[str]] = defaultdict(list)
    page_token = ""
    pages = 0
    while pages < 40:
        url = f"https://www.kaggle.com/api/v1/datasets/list/{DATASET_SLUG}?pageSize=200"
        if page_token:
            url += f"&pageToken={urllib.parse.quote(page_token)}"
        d = json.loads(_kaggle_https_get(url, timeout=20).decode("utf-8"))
        for f in d.get("datasetFiles") or []:
            name = f.get("name") or ""
            parts = name.split("/")
            if len(parts) >= 3 and name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                cls = parts[1].strip()
                by_class[cls].append(name)
        if not d.get("hasNextPageToken") or not d.get("nextPageToken"):
            break
        page_token = d["nextPageToken"]
        pages += 1
    return dict(by_class)


def extract_48d_features(rgb_arr: np.ndarray) -> np.ndarray:
    """
    Deterministic 48-D feature extractor on a 64x64x3 float32 RGB array in [0, 1].
    Matches `extractBeeVision48D` in `src/lib/beevision-insect-runtime.ts` 1-for-1.
    """
    r = rgb_arr[:, :, 0]
    g = rgb_arr[:, :, 1]
    b = rgb_arr[:, :, 2]

    # 1. HSV histograms (12 H + 6 S + 6 V = 24)
    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    delta = cmax - cmin

    h = np.zeros_like(cmax)
    nz = delta > 1e-6
    rm = nz & (cmax == r)
    gm = nz & (cmax == g) & (~rm)
    bm = nz & (~rm) & (~gm)
    h[rm] = (((g[rm] - b[rm]) / delta[rm]) % 6.0) / 6.0
    h[gm] = (((b[gm] - r[gm]) / delta[gm]) + 2.0) / 6.0
    h[bm] = (((r[bm] - g[bm]) / delta[bm]) + 4.0) / 6.0
    h = np.clip(h, 0.0, 0.999999)

    s = np.where(cmax > 1e-6, delta / np.maximum(cmax, 1e-6), 0.0)
    s = np.clip(s, 0.0, 0.999999)
    v = np.clip(cmax, 0.0, 0.999999)

    h_hist, _ = np.histogram(h, bins=12, range=(0.0, 1.0))
    s_hist, _ = np.histogram(s, bins=6, range=(0.0, 1.0))
    v_hist, _ = np.histogram(v, bins=6, range=(0.0, 1.0))
    total_px = float(IMG_SIZE * IMG_SIZE)
    hsv_feats = np.concatenate([h_hist / total_px, s_hist / total_px, v_hist / total_px])

    # 2. Center 32x32 crop RGB mean & std (6)
    center = rgb_arr[16:48, 16:48, :]
    center_mean = np.mean(center, axis=(0, 1))
    center_std = np.std(center, axis=(0, 1))

    # 3. Global RGB mean & std (6)
    global_mean = np.mean(rgb_arr, axis=(0, 1))
    global_std = np.std(rgb_arr, axis=(0, 1))

    # 4. Mini-HOG edge density & 5 orientation bins (8)
    gray = 0.299 * r + 0.587 * g + 0.114 * b
    gx = gray[1:-1, 2:] - gray[1:-1, :-2]
    gy = gray[2:, 1:-1] - gray[:-2, 1:-1]
    mag = np.sqrt(gx * gx + gy * gy)
    ang = (np.arctan2(gy, gx) % np.pi) / np.pi  # 0..1
    mag_mean = float(np.mean(mag))
    mag_std = float(np.std(mag))
    edge_density = float(np.mean(mag > 0.15))
    ori_hist, _ = np.histogram(ang, bins=5, range=(0.0, 1.0), weights=mag)
    ori_sum = float(np.sum(ori_hist))
    ori_norm = ori_hist / max(ori_sum, 1e-6)
    hog_feats = np.concatenate([[mag_mean, mag_std, edge_density], ori_norm])

    # 5. Spatial 2x2 Excess-Green + brightness contrast (4)
    exg = 2.0 * g - r - b
    q_exg_tl = float(np.mean(exg[:32, :32]))
    q_exg_tr = float(np.mean(exg[:32, 32:]))
    q_exg_bl = float(np.mean(exg[32:, :32]))
    q_exg_br = float(np.mean(exg[32:, 32:]))
    quad_feats = np.array([q_exg_tl, q_exg_tr, q_exg_bl, q_exg_br], dtype=np.float64)

    vec = np.concatenate([hsv_feats, center_mean, center_std, global_mean, global_std, hog_feats, quad_feats])
    if len(vec) != FEATURE_DIM:
        raise ValueError(f"Expected {FEATURE_DIM} features, got {len(vec)}")
    return vec.astype(np.float64)


def stream_and_extract_one(args: Tuple[str, str]) -> Optional[Tuple[str, np.ndarray]]:
    cls, fname = args
    url = f"https://www.kaggle.com/api/v1/datasets/download/{DATASET_SLUG}?fileName={urllib.parse.quote(fname)}"
    try:
        raw = _kaggle_https_get(url, timeout=8)
        with Image.open(io.BytesIO(raw)) as raw_img:
            img = ImageOps.exif_transpose(raw_img).convert("RGB").resize((IMG_SIZE, IMG_SIZE), Image.Resampling.BILINEAR)
        arr = np.asarray(img, dtype=np.float32) / 255.0
        vec = extract_48d_features(arr)
        return cls, vec
    except Exception:
        return None


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(0.25, float(temperature))
    scaled = logits / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


def fit_temperature(oof_logits: np.ndarray, y_true: np.ndarray) -> float:
    def nll(temp: float) -> float:
        p = softmax(oof_logits, temp)
        p_true = np.clip(p[np.arange(len(y_true)), y_true], 1e-12, 1.0)
        return float(-np.mean(np.log(p_true)))

    res = minimize_scalar(nll, bounds=(0.35, 6.0), method="bounded")
    return float(res.x) if res.success else 1.0


def main() -> None:
    parser = argparse.ArgumentParser(description="Zero-disk RAM-streaming BeeVision 15-class trainer")
    parser.add_argument("--per-class", type=int, default=35, help="Max real images streamed per class")
    parser.add_argument("--workers", type=int, default=12, help="Concurrent HTTP streaming workers")
    args = parser.parse_args()

    print(f"[BeeVision] Listing files in {DATASET_SLUG} (0 bytes saved to disk)...")
    by_class = list_all_dataset_files()
    class_names = sorted(by_class.keys())
    print(f"[BeeVision] Found {len(class_names)} classes: {class_names}")

    per_class_lists: List[List[Tuple[str, str]]] = []
    for cls in class_names:
        files = sorted(by_class[cls])
        if len(files) > args.per_class:
            idxs = np.linspace(0, len(files) - 1, args.per_class, dtype=int)
            chosen = [files[i] for i in idxs]
        else:
            chosen = files
        per_class_lists.append([(cls, fn) for fn in chosen])

    # Interleave round-robin so every single one of the 15 classes is balanced early
    jobs: List[Tuple[str, str]] = []
    max_len = max((len(lst) for lst in per_class_lists), default=0)
    for idx_in_cls in range(max_len):
        for lst in per_class_lists:
            if idx_in_cls < len(lst):
                jobs.append(lst[idx_in_cls])

    print(f"[BeeVision] Streaming {len(jobs)} real images into RAM across {args.workers} workers...")
    X_list: List[np.ndarray] = []
    y_list: List[int] = []
    cls_to_idx = {c: i for i, c in enumerate(class_names)}

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for i, res in enumerate(pool.map(stream_and_extract_one, jobs), start=1):
            if res is not None:
                cls, vec = res
                X_list.append(vec)
                y_list.append(cls_to_idx[cls])
            if i % 100 == 0 or i == len(jobs):
                print(f"[BeeVision] Streamed {i}/{len(jobs)} -> {len(X_list)} valid feature vectors")

    if not X_list:
        raise RuntimeError("No valid images were streamed from Kaggle; aborting model export.")
    X = np.vstack(X_list)
    y = np.array(y_list, dtype=np.int64)
    print(f"[BeeVision] Training Stratified CV ensemble on {len(X)} images x {FEATURE_DIM}D...")

    n_classes = len(class_names)
    min_per_class = min(int(np.sum(y == c)) for c in range(n_classes) if np.any(y == c))
    n_splits = max(2, min(5, min_per_class))
    skf = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
    oof_logits = np.zeros((len(X), n_classes), dtype=np.float64)

    for tr, te in skf.split(X, y):
        scaler = StandardScaler().fit(X[tr])
        Xtr, Xte = scaler.transform(X[tr]), scaler.transform(X[te])
        mlp = MLPClassifier(
            hidden_layer_sizes=(64, 32),
            alpha=1e-2,
            max_iter=350,
            early_stopping=True,
            random_state=42,
        ).fit(Xtr, y[tr])
        lr = LogisticRegression(C=0.5, max_iter=600, class_weight="balanced", random_state=42).fit(Xtr, y[tr])
        p_mlp = np.full((len(te), n_classes), 1e-6)
        p_mlp[:, mlp.classes_] = mlp.predict_proba(Xte)
        p_lr = np.full((len(te), n_classes), 1e-6)
        p_lr[:, lr.classes_] = lr.predict_proba(Xte)
        blend = 0.65 * p_mlp + 0.35 * p_lr
        oof_logits[te] = np.log(np.clip(blend, 1e-9, 1.0))

    temp = fit_temperature(oof_logits, y)
    probs = softmax(oof_logits, temp)
    preds = np.argmax(probs, axis=1)
    top3 = np.argsort(-probs, axis=1)[:, :3]
    top3_acc = float(np.mean([y[i] in top3[i] for i in range(len(y))]))
    acc = float(accuracy_score(y, preds))
    bal_acc = float(balanced_accuracy_score(y, preds))
    macro_f1 = float(f1_score(y, preds, average="macro", zero_division=0))

    print(
        f"[BeeVision] 5-Fold CV -> Top-1 Acc={acc:.4f} | Top-3 Acc={top3_acc:.4f} | "
        f"BalAcc={bal_acc:.4f} | Macro-F1={macro_f1:.4f} | Temp={temp:.3f}"
    )

    # Fit final calibrated model on all streamed real images
    full_scaler = StandardScaler().fit(X)
    Xs = full_scaler.transform(X)
    final_mlp = MLPClassifier(hidden_layer_sizes=(64, 32), alpha=1e-2, max_iter=450, random_state=42).fit(Xs, y)
    final_lr = LogisticRegression(C=0.5, max_iter=600, class_weight="balanced", random_state=42).fit(Xs, y)

    artifact = {
        "version": "1.0.0-beevision-farm-insects-48d",
        "format": "beevision-ensemble-v1",
        "sourceKernel": "utkarshsaxenadn/farm-insect-detection-transfer-learning",
        "sourceDataset": DATASET_SLUG,
        "imgSize": IMG_SIZE,
        "featureDim": FEATURE_DIM,
        "classes": class_names,
        "scaler": {
            "mean": [round(float(v), 6) for v in full_scaler.mean_],
            "std": [round(float(v), 6) for v in np.maximum(full_scaler.scale_, 1e-6)],
        },
        "mlp": {
            "w1": [[round(float(v), 5) for v in row] for row in final_mlp.coefs_[0].T],
            "b1": [round(float(v), 5) for v in final_mlp.intercepts_[0]],
            "w2": [[round(float(v), 5) for v in row] for row in final_mlp.coefs_[1].T],
            "b2": [round(float(v), 5) for v in final_mlp.intercepts_[1]],
            "w3": [[round(float(v), 5) for v in row] for row in final_mlp.coefs_[2].T],
            "b3": [round(float(v), 5) for v in final_mlp.intercepts_[2]],
        },
        "linear": {
            "weights": [[round(float(v), 5) for v in row] for row in final_lr.coef_],
            "bias": [round(float(v), 5) for v in final_lr.intercept_],
        },
        "ensembleWeights": {"mlp": 0.65, "linear": 0.35},
        "temperature": round(temp, 4),
        "cvBenchmark": {
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "folds": n_splits,
            "sampleCount": int(len(X)),
            "classCount": len(class_names),
            "top1Accuracy": round(acc, 4),
            "top3Accuracy": round(top3_acc, 4),
            "balancedAccuracy": round(bal_acc, 4),
            "macroF1": round(macro_f1, 4),
            "temperature": round(temp, 4),
        },
        "ipmGuidance": {
            c: IPM_GUIDANCE.get(
                c,
                {
                    "role": "Agricultural Crop Pest",
                    "roleSw": "Mdudu wa Mazao ya Shamba",
                    "ipmEn": "Confirm pest threshold before acting; apply pollinator-safe IPM strictly after 18:30 so honeybees are protected.",
                    "ipmSw": "Thibitisha kiwango cha wadudu kabla ya kuchukua hatua; tumia mbinu za IPM salama kwa nyuki baada ya saa 12:30 jioni.",
                },
            )
            for c in class_names
        },
    }

    for out_rel in ("public/models/beevision_farm_insects.json", "backend/brain/beevision_farm_insects.json"):
        p = Path(out_rel)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(artifact, separators=(",", ":")), encoding="utf-8")
        print(f"[BeeVision] Exported -> {p} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
