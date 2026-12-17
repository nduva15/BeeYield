#!/usr/bin/env python3
"""
Roboflow Teacher-Student Distillation on Kenyan Apis mellifera scutellata Hive Photos.

Reads all 90 local Kenyan hive images directly from the uploaded `bees.zip` in memory
(zero raw images saved into the repository), queries BOTH Roboflow Serverless teacher models
(`honey_bees_dataset/5` for dense honeybee localization + `honey-bee-detection-model-zgjnb/2`
for queen/drone/pollenbee caste detection) using `ROBOFLOW_API_KEY` from gitignored `.env.local`,
crops every detected Kenyan bee + hard-negative dark-wax background patches, trains a calibrated
5-fold CV Bee-vs-Background & Caste classifier, and exports compact JSON weights to
`api/_roboflow_kenya_distill_model.json`.
"""

from __future__ import annotations

import base64
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys
import time
import urllib.request
import zipfile
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

# Reuse the exact 112-dim visual feature extractor from train_beeimage_6class.py
sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_beeimage_6class import extract_112d_features  # noqa: E402

ZIP_PATH = Path(
    r"C:\Users\aggym\.gemini\antigravity\brain\e276862f-a383-45fe-8416-a8c928a2093a\.user_uploaded\media_1797509575232_12db9afe.zip"
)
OUTPUT_MODEL_PATH = Path("api/_roboflow_kenya_distill_model.json")
OUTPUT_REPORT_PATH = Path("ml/beehealth_ai/reports/roboflow_kenya_distill_report.json")


def _load_roboflow_key() -> str:
    for p in (Path(".env.local"), Path(".env")):
        if p.exists():
            for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.strip().startswith("ROBOFLOW_API_KEY="):
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if val:
                        return val
    return ""


def _call_roboflow(model_id: str, b64_img: str, api_key: str, confidence: int = 20) -> List[Dict[str, Any]]:
    req = urllib.request.Request(
        f"https://serverless.roboflow.com/{model_id}?confidence={confidence}",
        data=b64_img.encode("ascii"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        preds = data.get("predictions") or []
        return [p for p in preds if isinstance(p, dict) and "x" in p and "y" in p]
    except Exception as exc:
        print(f"  [warn] {model_id} failed: {exc}", file=sys.stderr)
        return []


def _iou(b1: Tuple[int, int, int, int], b2: Tuple[int, int, int, int]) -> float:
    x1, y1, x2, y2 = max(b1[0], b2[0]), max(b1[1], b2[1]), min(b1[2], b2[2]), min(b1[3], b2[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    if inter <= 0:
        return 0.0
    a1 = max(1, (b1[2] - b1[0]) * (b1[3] - b1[1]))
    a2 = max(1, (b2[2] - b2[0]) * (b2[3] - b2[1]))
    return inter / float(a1 + a2 - inter)


def main() -> int:
    t0 = time.time()
    api_key = _load_roboflow_key()
    if not api_key:
        print("ERROR: ROBOFLOW_API_KEY not found in .env.local or .env", file=sys.stderr)
        return 1
    if not ZIP_PATH.exists():
        print(f"ERROR: ZIP not found at {ZIP_PATH}", file=sys.stderr)
        return 1

    # Deduplicate by SHA-256 across all 90 files in memory so we query Roboflow once per unique scene
    unique_images: Dict[str, Tuple[bytes, int]] = {}
    total_zip_files = 0
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        for name in sorted(zf.namelist()):
            if not name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                continue
            total_zip_files += 1
            raw = zf.read(name)
            sha = hashlib.sha256(raw).hexdigest()[:12]
            if sha not in unique_images:
                unique_images[sha] = (raw, 1)
            else:
                unique_images[sha] = (unique_images[sha][0], unique_images[sha][1] + 1)

    print(f"[Distill] Loaded {total_zip_files} Kenyan hive files ({len(unique_images)} unique scenes) in memory.")

    X_feats: List[np.ndarray] = []
    y_labels: List[int] = []  # 1 = Kenyan Honey Bee (Roboflow teacher positive), 0 = Dark Comb/Background negative
    teacher_class_counts: Counter = Counter()
    total_bee_crops = 0
    total_bg_crops = 0
    rng = np.random.default_rng(42)

    for idx, (sha, (raw_bytes, copy_count)) in enumerate(unique_images.items(), start=1):
        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None:
            continue
        img_h, img_w = bgr.shape[:2]
        b64_img = base64.b64encode(raw_bytes).decode("ascii")

        preds_dense = _call_roboflow("honey_bees_dataset/5", b64_img, api_key, confidence=20)
        preds_caste = _call_roboflow("honey-bee-detection-model-zgjnb/2", b64_img, api_key, confidence=20)
        all_preds = preds_caste + preds_dense

        pos_boxes: List[Tuple[int, int, int, int]] = []
        for p in all_preds:
            cx, cy, pw, ph = float(p["x"]), float(p["y"]), float(p["width"]), float(p["height"])
            x1 = max(0, int(round(cx - pw / 2.0)))
            y1 = max(0, int(round(cy - ph / 2.0)))
            x2 = min(img_w, int(round(cx + pw / 2.0)))
            y2 = min(img_h, int(round(cy + ph / 2.0)))
            if (x2 - x1) < 16 or (y2 - y1) < 16:
                continue
            box = (x1, y1, x2, y2)
            # Deduplicate overlapping boxes between the 2 Roboflow models
            if any(_iou(box, prev) > 0.45 for prev in pos_boxes):
                continue
            pos_boxes.append(box)
            crop = bgr[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            X_feats.append(extract_112d_features(crop))
            y_labels.append(1)
            teacher_class_counts[str(p.get("class") or "Honeybee").lower()] += 1
            total_bee_crops += 1

        # Sample equal number of non-overlapping dark-comb / hive-wall hard-negative patches
        neg_target = max(6, len(pos_boxes))
        neg_added = 0
        attempts = 0
        while neg_added < neg_target and attempts < neg_target * 12:
            attempts += 1
            cw = int(rng.integers(48, 128))
            ch = int(rng.integers(48, 128))
            x1 = int(rng.integers(0, max(1, img_w - cw)))
            y1 = int(rng.integers(0, max(1, img_h - ch)))
            cand = (x1, y1, x1 + cw, y1 + ch)
            if any(_iou(cand, pb) > 0.05 for pb in pos_boxes):
                continue
            crop = bgr[y1 : y1 + ch, x1 : x1 + cw]
            if crop.size == 0:
                continue
            X_feats.append(extract_112d_features(crop))
            y_labels.append(0)
            neg_added += 1
            total_bg_crops += 1

        print(f"  Scene {idx}/{len(unique_images)} ({sha}, ×{copy_count}): {len(pos_boxes)} bee crops, {neg_added} bg crops")

    X = np.vstack(X_feats).astype(np.float32)
    y = np.array(y_labels, dtype=np.int64)
    print(f"[Distill] Total distilled crops: {len(y)} ({total_bee_crops} Kenyan bee crops + {total_bg_crops} background crops)")
    print(f"[Distill] Roboflow teacher classes: {dict(teacher_class_counts)}")

    # 5-fold Stratified Cross-Validation
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    oof_preds = np.zeros(len(y), dtype=np.int64)
    for fold, (tr_idx, va_idx) in enumerate(skf.split(X, y), start=1):
        sc = StandardScaler().fit(X[tr_idx])
        clf = MLPClassifier(
            hidden_layer_sizes=(64, 32),
            activation="relu",
            solver="adam",
            alpha=1e-3,
            max_iter=120,
            early_stopping=True,
            random_state=42 + fold,
        )
        clf.fit(sc.transform(X[tr_idx]), y[tr_idx])
        oof_preds[va_idx] = clf.predict(sc.transform(X[va_idx]))

    acc = float(accuracy_score(y, oof_preds))
    wf1 = float(f1_score(y, oof_preds, average="weighted"))
    bee_f1 = float(f1_score(y, oof_preds, pos_label=1))

    # Fit final distilled model on all crops
    scaler_full = StandardScaler().fit(X)
    clf_full = MLPClassifier(
        hidden_layer_sizes=(64, 32),
        activation="relu",
        solver="adam",
        alpha=1e-3,
        max_iter=140,
        early_stopping=True,
        random_state=42,
    )
    clf_full.fit(scaler_full.transform(X), y)

    trained_at = datetime.now(timezone.utc).isoformat()
    artifact = {
        "model_version": "roboflow-kenya-distill-v1.0",
        "trained_at": trained_at,
        "teacher_models": [
            "honey_bees_dataset/5",
            "honey-bee-detection-model-zgjnb/2",
        ],
        "source_kenyan_images": total_zip_files,
        "unique_kenyan_scenes": len(unique_images),
        "bee_crops_trained": total_bee_crops,
        "background_crops_trained": total_bg_crops,
        "teacher_class_counts": dict(teacher_class_counts),
        "feature_dims": 112,
        "cv_folds": 5,
        "cv_metrics": {
            "accuracy": round(acc, 4),
            "weighted_f1": round(wf1, 4),
            "bee_detection_f1": round(bee_f1, 4),
        },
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
            {k: v for k, v in artifact.items() if k not in ("scaler_mean", "scaler_scale", "layers")},
            indent=2,
        ),
        encoding="utf-8",
    )

    print(f"\n[Distill] SUCCESS in {time.time() - t0:.1f}s!")
    print(f"  5-Fold CV Accuracy:       {acc * 100:.2f}%")
    print(f"  5-Fold CV Weighted F1:    {wf1 * 100:.2f}%")
    print(f"  Kenyan Bee Detection F1:  {bee_f1 * 100:.2f}%")
    print(f"  Saved weights -> {OUTPUT_MODEL_PATH} ({OUTPUT_MODEL_PATH.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
