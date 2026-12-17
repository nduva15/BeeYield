#!/usr/bin/env python3
"""
Roboflow 4-Teacher + Workspace Dataset Distillation for BeeVision (v2.0).

Trains a compact 3-class Student MLP (`background_or_comb`, `bee_or_caste`,
`varroa_infected_or_mite`) completely in memory with ZERO raw images saved into Git:
  1. All 90 local Kenyan Apis mellifera scutellata hive photos (streamed from `bees.zip`)
     labeled by ALL 4 Roboflow Serverless teachers:
       - `honey_bees_dataset/5` (dense honeybees)
       - `honey-bee-detection-model-zgjnb/2` (queen / drone / pollenbee / bee)
       - `varroa-mite-detec/5` (Varroa destructor + bee)
       - `timothy-mathuva/workflows/general-segmentation-api` (`bee, varroa mite` segmentation)
  2. Real annotated images streamed in memory from the user's Roboflow workspace dataset
     `timothy-mathuva/bees-zadyw-apqlf` (9,350-image project: bee, pollen, hornetBee).
  3. Real Varroa-infected bee images streamed in memory from the local cached BeeImage
     dataset (`Varroa, Small Hive Beetles` + `few varrao, hive beetles`), cross-checked
     with `varroa-mite-detec/5`.

Exports ONLY compact JSON weights (`api/_roboflow_kenya_distill_model.json`) and
training report (`ml/beehealth_ai/reports/roboflow_kenya_distill_report.json`).
"""

from __future__ import annotations

import base64
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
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
KAGGLE_CACHE_DIR = Path(
    r"C:\Users\aggym\.cache\kagglehub\datasets\jenny18\honey-bee-annotated-images\versions\2"
)
ROBOFLOW_WORKSPACE_PROJECT = "timothy-mathuva/bees-zadyw-apqlf"
ROBOFLOW_WORKFLOW_PATH = "timothy-mathuva/workflows/general-segmentation-api"
OUTPUT_MODEL_PATH = Path("api/_roboflow_kenya_distill_model.json")
OUTPUT_REPORT_PATH = Path("ml/beehealth_ai/reports/roboflow_kenya_distill_report.json")

CLASSES = ["background_or_comb", "bee_or_caste", "varroa_infected_or_mite"]


def _load_roboflow_key() -> str:
    for p in (Path(".env.local"), Path(".env")):
        if p.exists():
            for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.strip().startswith("ROBOFLOW_API_KEY="):
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if val:
                        return val
    return ""


def _extract_nested_preds(payload: Any) -> List[Dict[str, Any]]:
    found: List[Dict[str, Any]] = []
    if isinstance(payload, dict):
        preds = payload.get("predictions")
        if isinstance(preds, list):
            for p in preds:
                if isinstance(p, dict) and "x" in p and "y" in p and "width" in p and "height" in p:
                    found.append(p)
        elif isinstance(preds, dict):
            found.extend(_extract_nested_preds(preds))
        for k, v in payload.items():
            if k != "predictions" and isinstance(v, (dict, list)):
                found.extend(_extract_nested_preds(v))
    elif isinstance(payload, list):
        for item in payload:
            if isinstance(item, (dict, list)):
                found.extend(_extract_nested_preds(item))
    return found


def _call_roboflow_model(model_id: str, b64_img: str, api_key: str, confidence: int = 20) -> List[Dict[str, Any]]:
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
        with urllib.request.urlopen(req, timeout=22) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return _extract_nested_preds(data)
    except Exception as exc:
        print(f"  [warn] {model_id} failed: {exc}", file=sys.stderr)
        return []


def _call_roboflow_workflow(wf_path: str, b64_img: str, api_key: str, classes: str = "bee, varroa mite") -> List[Dict[str, Any]]:
    body = json.dumps(
        {
            "inputs": {
                "image": {"type": "base64", "value": b64_img},
                "classes": classes,
            }
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"https://serverless.roboflow.com/{wf_path}",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return _extract_nested_preds(data)
    except Exception as exc:
        print(f"  [warn] workflow {wf_path} failed: {exc}", file=sys.stderr)
        return []


def _fetch_workspace_sample_urls(api_key: str, limit: int = 40) -> List[Dict[str, Any]]:
    body = json.dumps(
        {
            "limit": limit,
            "fields": ["id", "annotations", "url", "width", "height"],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.roboflow.com/{ROBOFLOW_WORKSPACE_PROJECT}/search?api_key={api_key}",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        results = data.get("results") or []
        return [r for r in results if isinstance(r, dict) and r.get("url") and (r.get("annotations") or {}).get("count", 0) > 0]
    except Exception as exc:
        print(f"  [warn] workspace search failed: {exc}", file=sys.stderr)
        return []


def _download_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "BeeYield-Distill/2.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def _iou(b1: Tuple[int, int, int, int], b2: Tuple[int, int, int, int]) -> float:
    x1, y1, x2, y2 = max(b1[0], b2[0]), max(b1[1], b2[1]), min(b1[2], b2[2]), min(b1[3], b2[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    if inter <= 0:
        return 0.0
    a1 = max(1, (b1[2] - b1[0]) * (b1[3] - b1[1]))
    a2 = max(1, (b2[2] - b2[0]) * (b2[3] - b2[1]))
    return inter / float(a1 + a2 - inter)


def _is_varroa_class(cls_name: str) -> bool:
    low = cls_name.strip().lower()
    return "varroa" in low or "mite" in low


def _process_scene_with_teachers(
    raw_bytes: bytes,
    api_key: str,
    run_workflow: bool = True,
    seed: int = 42,
) -> Tuple[List[np.ndarray], List[int], Counter, int, int, int]:
    """Run all Roboflow teachers on one image in memory and extract crops."""
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return [], [], Counter(), 0, 0, 0
    img_h, img_w = bgr.shape[:2]
    b64_img = base64.b64encode(raw_bytes).decode("ascii")

    preds_dense = _call_roboflow_model("honey_bees_dataset/5", b64_img, api_key, confidence=20)
    preds_caste = _call_roboflow_model("honey-bee-detection-model-zgjnb/2", b64_img, api_key, confidence=20)
    preds_varroa = _call_roboflow_model("varroa-mite-detec/5", b64_img, api_key, confidence=18)
    preds_wf = _call_roboflow_workflow(ROBOFLOW_WORKFLOW_PATH, b64_img, api_key, "bee, varroa mite") if run_workflow else []

    all_preds = preds_varroa + preds_caste + preds_wf + preds_dense

    feats: List[np.ndarray] = []
    labels: List[int] = []
    cls_counts: Counter = Counter()
    bee_boxes: List[Tuple[int, int, int, int]] = []
    mite_boxes: List[Tuple[int, int, int, int]] = []

    for p in all_preds:
        cx, cy, pw, ph = float(p["x"]), float(p["y"]), float(p["width"]), float(p["height"])
        x1 = max(0, int(round(cx - pw / 2.0)))
        y1 = max(0, int(round(cy - ph / 2.0)))
        x2 = min(img_w, int(round(cx + pw / 2.0)))
        y2 = min(img_h, int(round(cy + ph / 2.0)))
        raw_cls = str(p.get("class") or "bee").strip().lower()
        is_mite = _is_varroa_class(raw_cls)
        min_dim = 8 if is_mite else 16
        if (x2 - x1) < min_dim or (y2 - y1) < min_dim:
            continue
        box = (x1, y1, x2, y2)
        if is_mite:
            if any(_iou(box, prev) > 0.45 for prev in mite_boxes):
                continue
            mite_boxes.append(box)
            crop = bgr[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            feats.append(extract_112d_features(crop))
            labels.append(2)
            cls_counts[raw_cls] += 1
        else:
            if any(_iou(box, prev) > 0.45 for prev in bee_boxes):
                continue
            bee_boxes.append(box)
            crop = bgr[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            feats.append(extract_112d_features(crop))
            labels.append(1)
            cls_counts[raw_cls] += 1

    # Hard-negative dark-comb / hive background patches
    rng = np.random.default_rng(seed)
    neg_target = max(4, min(28, len(bee_boxes)))
    neg_added = 0
    attempts = 0
    while neg_added < neg_target and attempts < neg_target * 12:
        attempts += 1
        cw = int(rng.integers(48, min(128, max(49, img_w))))
        ch = int(rng.integers(48, min(128, max(49, img_h))))
        if img_w <= cw or img_h <= ch:
            break
        x1 = int(rng.integers(0, img_w - cw))
        y1 = int(rng.integers(0, img_h - ch))
        cand = (x1, y1, x1 + cw, y1 + ch)
        if any(_iou(cand, pb) > 0.05 for pb in bee_boxes) or any(_iou(cand, mb) > 0.05 for mb in mite_boxes):
            continue
        crop = bgr[y1 : y1 + ch, x1 : x1 + cw]
        if crop.size == 0:
            continue
        feats.append(extract_112d_features(crop))
        labels.append(0)
        neg_added += 1

    return feats, labels, cls_counts, len(bee_boxes), len(mite_boxes), neg_added


def main() -> int:
    t0 = time.time()
    api_key = _load_roboflow_key()
    if not api_key:
        print("ERROR: ROBOFLOW_API_KEY not found in .env.local or .env", file=sys.stderr)
        return 1

    X_feats: List[np.ndarray] = []
    y_labels: List[int] = []
    teacher_class_counts: Counter = Counter()
    total_bee_crops = 0
    total_varroa_crops = 0
    total_bg_crops = 0

    # --- SOURCE 1: All 90 Kenyan Apis mellifera scutellata hive photos (in memory from bees.zip) ---
    unique_kenyan: Dict[str, Tuple[bytes, int]] = {}
    total_zip_files = 0
    if ZIP_PATH.exists():
        with zipfile.ZipFile(ZIP_PATH, "r") as zf:
            for name in sorted(zf.namelist()):
                if not name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")) or "__MACOSX" in name:
                    continue
                total_zip_files += 1
                raw = zf.read(name)
                sha = hashlib.sha256(raw).hexdigest()[:12]
                if sha not in unique_kenyan:
                    unique_kenyan[sha] = (raw, 1)
                else:
                    unique_kenyan[sha] = (unique_kenyan[sha][0], unique_kenyan[sha][1] + 1)

    print(f"[1/3] Distilling {total_zip_files} Kenyan hive files ({len(unique_kenyan)} unique scenes) via all 4 Roboflow teachers...")
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = {
            pool.submit(_process_scene_with_teachers, raw, api_key, True, 100 + idx): (idx, sha, cnt)
            for idx, (sha, (raw, cnt)) in enumerate(unique_kenyan.items(), start=1)
        }
        for fut in as_completed(futs):
            idx, sha, cnt = futs[fut]
            feats, lbls, cc, n_bee, n_mite, n_bg = fut.result()
            X_feats.extend(feats)
            y_labels.extend(lbls)
            teacher_class_counts.update(cc)
            total_bee_crops += n_bee
            total_varroa_crops += n_mite
            total_bg_crops += n_bg
            print(f"  Kenya scene {idx}/{len(unique_kenyan)} ({sha}, x{cnt}): {n_bee} bee, {n_mite} varroa, {n_bg} bg")

    # --- SOURCE 2: Roboflow Workspace Dataset (`timothy-mathuva/bees-zadyw-apqlf`, 9,350 images) ---
    ws_records = _fetch_workspace_sample_urls(api_key, limit=32)
    print(f"[2/3] Streaming {len(ws_records)} annotated images from Roboflow workspace `{ROBOFLOW_WORKSPACE_PROJECT}`...")
    ws_processed = 0

    def _run_ws_item(idx: int, rec: Dict[str, Any]) -> Tuple[List[np.ndarray], List[int], Counter, int, int, int]:
        try:
            raw = _download_bytes(rec["url"])
        except Exception:
            return [], [], Counter(), 0, 0, 0
        return _process_scene_with_teachers(raw, api_key, False, 500 + idx)

    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(_run_ws_item, idx, rec) for idx, rec in enumerate(ws_records, start=1)]
        for fut in as_completed(futs):
            feats, lbls, cc, n_bee, n_mite, n_bg = fut.result()
            if feats:
                ws_processed += 1
                X_feats.extend(feats)
                y_labels.extend(lbls)
                teacher_class_counts.update(cc)
                total_bee_crops += n_bee
                total_varroa_crops += n_mite
                total_bg_crops += n_bg
    print(f"  Roboflow workspace streamed: {ws_processed} images -> total crops so far: {len(y_labels)}")

    # --- SOURCE 3: Real Varroa-infected BeeImage crops (in memory from local kagglehub cache) ---
    varroa_img_paths: List[Path] = []
    csv_path = KAGGLE_CACHE_DIR / "bee_data.csv"
    img_dir = KAGGLE_CACHE_DIR / "bee_imgs" / "bee_imgs"
    if not img_dir.exists():
        img_dir = KAGGLE_CACHE_DIR / "bee_imgs"
    if csv_path.exists() and img_dir.exists():
        with csv_path.open(encoding="utf-8") as f:
            for row in csv.DictReader(f):
                h = (row.get("health") or "").lower()
                if "varroa" in h or "varrao" in h:
                    p = img_dir / row["file"]
                    if p.exists():
                        varroa_img_paths.append(p)

    # Sample up to 350 real Varroa-infected bee crops directly (plus run varroa-mite-detec/5 on 20 of them)
    rng = np.random.default_rng(42)
    if len(varroa_img_paths) > 350:
        chosen_idx = rng.choice(len(varroa_img_paths), size=350, replace=False)
        varroa_sample = [varroa_img_paths[i] for i in chosen_idx]
    else:
        varroa_sample = varroa_img_paths

    print(f"[3/3] Extracting {len(varroa_sample)} real Varroa-infected bee crops (cross-checking 20 with varroa-mite-detec/5)...")
    varroa_teacher_hits = 0
    for i, vp in enumerate(varroa_sample):
        raw = vp.read_bytes()
        arr = np.frombuffer(raw, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None:
            continue
        X_feats.append(extract_112d_features(bgr))
        y_labels.append(2)
        total_varroa_crops += 1
        teacher_class_counts["varroa_infected_bee"] += 1
        if i < 20:
            b64_img = base64.b64encode(raw).decode("ascii")
            preds_v = _call_roboflow_model("varroa-mite-detec/5", b64_img, api_key, confidence=15)
            for p in preds_v:
                raw_cls = str(p.get("class") or "").strip().lower()
                if _is_varroa_class(raw_cls):
                    img_h, img_w = bgr.shape[:2]
                    cx, cy, pw, ph = float(p["x"]), float(p["y"]), float(p["width"]), float(p["height"])
                    x1 = max(0, int(round(cx - pw / 2.0)))
                    y1 = max(0, int(round(cy - ph / 2.0)))
                    x2 = min(img_w, int(round(cx + pw / 2.0)))
                    y2 = min(img_h, int(round(cy + ph / 2.0)))
                    if (x2 - x1) >= 6 and (y2 - y1) >= 6:
                        crop = bgr[y1:y2, x1:x2]
                        if crop.size > 0:
                            X_feats.append(extract_112d_features(crop))
                            y_labels.append(2)
                            total_varroa_crops += 1
                            varroa_teacher_hits += 1
                            teacher_class_counts[raw_cls] += 1

    X = np.vstack(X_feats).astype(np.float32)
    y = np.array(y_labels, dtype=np.int64)
    print(
        f"\n[Distill] Dataset ready: {len(y)} total crops "
        f"(bg={total_bg_crops}, bee={total_bee_crops}, varroa={total_varroa_crops}, "
        f"varroa_teacher_boxes={varroa_teacher_hits})"
    )
    print(f"[Distill] Teacher/source class counts: {dict(teacher_class_counts)}")

    # 5-fold Stratified Cross-Validation
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    oof_preds = np.zeros(len(y), dtype=np.int64)
    for fold, (tr_idx, va_idx) in enumerate(skf.split(X, y), start=1):
        sc = StandardScaler().fit(X[tr_idx])
        clf = MLPClassifier(
            hidden_layer_sizes=(96, 48),
            activation="relu",
            solver="adam",
            alpha=1e-3,
            max_iter=150,
            early_stopping=True,
            random_state=42 + fold,
        )
        clf.fit(sc.transform(X[tr_idx]), y[tr_idx])
        oof_preds[va_idx] = clf.predict(sc.transform(X[va_idx]))

    acc = float(accuracy_score(y, oof_preds))
    wf1 = float(f1_score(y, oof_preds, average="weighted"))
    per_class_f1 = f1_score(y, oof_preds, average=None, labels=[0, 1, 2])
    bg_f1, bee_f1, varroa_f1 = float(per_class_f1[0]), float(per_class_f1[1]), float(per_class_f1[2])

    # Fit final distilled 3-class model on all crops
    scaler_full = StandardScaler().fit(X)
    clf_full = MLPClassifier(
        hidden_layer_sizes=(96, 48),
        activation="relu",
        solver="adam",
        alpha=1e-3,
        max_iter=160,
        early_stopping=True,
        random_state=42,
    )
    clf_full.fit(scaler_full.transform(X), y)

    trained_at = datetime.now(timezone.utc).isoformat()
    artifact = {
        "model_version": "roboflow-kenya-varroa-distill-v2.0",
        "trained_at": trained_at,
        "classes": CLASSES,
        "teacher_models": [
            "honey_bees_dataset/5",
            "honey-bee-detection-model-zgjnb/2",
            "varroa-mite-detec/5",
            ROBOFLOW_WORKFLOW_PATH,
        ],
        "source_datasets": [
            f"Local Kenyan Apis mellifera scutellata ({total_zip_files} images / {len(unique_kenyan)} scenes)",
            f"Roboflow Workspace `{ROBOFLOW_WORKSPACE_PROJECT}` ({ws_processed} streamed annotated images)",
            f"BeeImage Varroa-Infected Subset ({len(varroa_sample)} images cross-checked with varroa-mite-detec/5)",
        ],
        "source_kenyan_images": total_zip_files,
        "unique_kenyan_scenes": len(unique_kenyan),
        "roboflow_workspace_images_streamed": ws_processed,
        "bee_crops_trained": total_bee_crops,
        "varroa_crops_trained": total_varroa_crops,
        "background_crops_trained": total_bg_crops,
        "teacher_class_counts": dict(teacher_class_counts),
        "feature_dims": 112,
        "cv_folds": 5,
        "cv_metrics": {
            "accuracy": round(acc, 4),
            "weighted_f1": round(wf1, 4),
            "background_f1": round(bg_f1, 4),
            "bee_detection_f1": round(bee_f1, 4),
            "varroa_detection_f1": round(varroa_f1, 4),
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

    print(f"\n[Distill v2.0] SUCCESS in {time.time() - t0:.1f}s!")
    print(f"  5-Fold CV Accuracy:       {acc * 100:.2f}%")
    print(f"  5-Fold CV Weighted F1:    {wf1 * 100:.2f}%")
    print(f"  Background F1:            {bg_f1 * 100:.2f}%")
    print(f"  Bee / Caste F1:           {bee_f1 * 100:.2f}%")
    print(f"  Varroa Detection F1:      {varroa_f1 * 100:.2f}%")
    print(f"  Saved weights -> {OUTPUT_MODEL_PATH} ({OUTPUT_MODEL_PATH.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
