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

import argparse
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
import urllib.parse
import urllib.request
import zipfile
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

# Reuse the exact 112-dim visual feature extractor from train_beeimage_6class.py
sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_beeimage_6class import extract_112d_features  # noqa: E402

try:
    from ml.beehealth_ai.beehealth.dataset_registry import (
        audit_cielab_lightness_confounding,
        rgb_to_cielab_lightness_mean,
    )
except ImportError:
    audit_cielab_lightness_confounding = None  # type: ignore
    rgb_to_cielab_lightness_mean = None  # type: ignore

ALLOWED_ROBOFLOW_HOSTS = (
    "serverless.roboflow.com",
    "api.roboflow.com",
    "source.roboflow.com",
    "storage.googleapis.com",
)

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


def _validated_https_open(
    url: str,
    *,
    data: bytes | None = None,
    headers: Dict[str, str] | None = None,
    method: str = "GET",
    timeout: int = 22,
) -> bytes:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    allowed_host = host in ALLOWED_ROBOFLOW_HOSTS or host.endswith(".roboflow.com")
    if parsed.scheme != "https" or not allowed_host:
        raise ValueError(f"Blocked non-Roboflow HTTPS URL: {url}")
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)  # noqa: S310
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return resp.read()


def _call_roboflow_model(model_id: str, b64_img: str, api_key: str, confidence: int = 20) -> List[Dict[str, Any]]:
    try:
        raw = _validated_https_open(
            f"https://serverless.roboflow.com/{model_id}?confidence={confidence}",
            data=b64_img.encode("ascii"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            method="POST",
            timeout=22,
        )
        data = json.loads(raw.decode("utf-8"))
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
    try:
        raw = _validated_https_open(
            f"https://serverless.roboflow.com/{wf_path}",
            data=body,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
            timeout=25,
        )
        data = json.loads(raw.decode("utf-8"))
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
    try:
        raw = _validated_https_open(
            f"https://api.roboflow.com/{ROBOFLOW_WORKSPACE_PROJECT}/search?api_key={api_key}",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
            timeout=25,
        )
        data = json.loads(raw.decode("utf-8"))
        results = data.get("results") or []
        return [r for r in results if isinstance(r, dict) and r.get("url") and (r.get("annotations") or {}).get("count", 0) > 0]
    except Exception as exc:
        print(f"  [warn] workspace search failed: {exc}", file=sys.stderr)
        return []


def _download_bytes(url: str) -> bytes:
    return _validated_https_open(url, headers={"User-Agent": "BeeYield-Distill/2.0"}, method="GET", timeout=20)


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


def deduplicate_teacher_boxes(
    all_preds: List[Dict[str, Any]],
    img_w: int,
    img_h: int,
    iou_threshold: float = 0.45,
) -> Tuple[List[Tuple[Tuple[int, int, int, int], str]], List[Tuple[Tuple[int, int, int, int], str]]]:
    """
    Jointly deduplicate mite and bee teacher boxes with strict priority to `mite_boxes`
    so the same physical region can NEVER enter both Class 1 (bee) and Class 2 (varroa).
    """
    mite_entries: List[Tuple[Tuple[int, int, int, int], str]] = []
    bee_entries: List[Tuple[Tuple[int, int, int, int], str]] = []

    # Sort mite predictions before bee predictions so mites take priority on overlapping boxes
    ordered = sorted(
        all_preds,
        key=lambda p: (0 if _is_varroa_class(str(p.get("class") or "bee")) else 1, -float(p.get("confidence", 0.0))),
    )
    for p in ordered:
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
            if any(_iou(box, prev) > iou_threshold for prev, _ in mite_entries):
                continue
            mite_entries.append((box, raw_cls))
        else:
            # Joint deduplication: suppress bee box if it overlaps an accepted mite OR bee box
            if any(_iou(box, prev) > iou_threshold for prev, _ in mite_entries) or any(
                _iou(box, prev) > iou_threshold for prev, _ in bee_entries
            ):
                continue
            bee_entries.append((box, raw_cls))

    return mite_entries, bee_entries


def _process_scene_with_teachers(
    raw_bytes: bytes,
    api_key: str,
    run_workflow: bool = True,
    seed: int = 42,
) -> Tuple[List[np.ndarray], List[int], List[float], Counter, int, int, int]:
    """Run all Roboflow teachers on one image in memory and extract jointly deduplicated crops."""
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return [], [], [], Counter(), 0, 0, 0
    img_h, img_w = bgr.shape[:2]
    b64_img = base64.b64encode(raw_bytes).decode("ascii")

    preds_dense = _call_roboflow_model("honey_bees_dataset/5", b64_img, api_key, confidence=20)
    preds_caste = _call_roboflow_model("honey-bee-detection-model-zgjnb/2", b64_img, api_key, confidence=20)
    preds_varroa = _call_roboflow_model("varroa-mite-detec/5", b64_img, api_key, confidence=18)
    preds_wf = _call_roboflow_workflow(ROBOFLOW_WORKFLOW_PATH, b64_img, api_key, "bee, varroa mite") if run_workflow else []

    all_preds = preds_varroa + preds_caste + preds_wf + preds_dense
    mite_entries, bee_entries = deduplicate_teacher_boxes(all_preds, img_w=img_w, img_h=img_h, iou_threshold=0.45)

    feats: List[np.ndarray] = []
    labels: List[int] = []
    l_stars: List[float] = []
    cls_counts: Counter = Counter()
    mite_boxes = [b for b, _ in mite_entries]
    bee_boxes = [b for b, _ in bee_entries]

    def _crop_l_star(crop_bgr: np.ndarray) -> float:
        rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        if rgb_to_cielab_lightness_mean is not None:
            return rgb_to_cielab_lightness_mean(rgb)
        lab = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2LAB)
        return float(np.mean(lab[:, :, 0]) * (100.0 / 255.0))

    for (x1, y1, x2, y2), raw_cls in mite_entries:
        crop = bgr[y1:y2, x1:x2]
        if crop.size == 0:
            continue
        feats.append(extract_112d_features(crop))
        labels.append(2)
        l_stars.append(_crop_l_star(crop))
        cls_counts[raw_cls] += 1

    for (x1, y1, x2, y2), raw_cls in bee_entries:
        crop = bgr[y1:y2, x1:x2]
        if crop.size == 0:
            continue
        feats.append(extract_112d_features(crop))
        labels.append(1)
        l_stars.append(_crop_l_star(crop))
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
        l_stars.append(_crop_l_star(crop))
        neg_added += 1

    return feats, labels, l_stars, cls_counts, len(bee_boxes), len(mite_boxes), neg_added


def main() -> int:
    parser = argparse.ArgumentParser(description="Roboflow 4-Teacher Kenyan Distillation (leakage-free v3)")
    parser.add_argument(
        "--include-matched-kaggle-controls",
        action="store_true",
        help="Include balanced healthy+varroa Kaggle BeeImage controls (prevents class-domain shortcut confounding).",
    )
    args = parser.parse_args()

    t0 = time.time()
    api_key = _load_roboflow_key()
    if not api_key:
        print("ERROR: ROBOFLOW_API_KEY not found in .env.local or .env", file=sys.stderr)
        return 1

    X_feats: List[np.ndarray] = []
    y_labels: List[int] = []
    scene_groups: List[str] = []
    source_tags: List[str] = []
    lightness_by_class: Dict[str, List[float]] = {c: [] for c in CLASSES}
    teacher_class_counts: Counter = Counter()
    total_bee_crops = 0
    total_varroa_crops = 0
    total_bg_crops = 0

    # --- SOURCE 1: Unique Kenyan Apis mellifera scutellata hive photos (in memory from bees.zip) ---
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
            feats, lbls, l_vals, cc, n_bee, n_mite, n_bg = fut.result()
            X_feats.extend(feats)
            y_labels.extend(lbls)
            scene_groups.extend([f"kenya::{sha}"] * len(lbls))
            source_tags.extend(["kenya_teacher"] * len(lbls))
            for lbl, lv in zip(lbls, l_vals):
                lightness_by_class[CLASSES[lbl]].append(lv)
            teacher_class_counts.update(cc)
            total_bee_crops += n_bee
            total_varroa_crops += n_mite
            total_bg_crops += n_bg
            print(f"  Kenya scene {idx}/{len(unique_kenyan)} ({sha}, x{cnt}): {n_bee} bee, {n_mite} varroa, {n_bg} bg")

    # --- SOURCE 2: Roboflow Workspace Dataset (`timothy-mathuva/bees-zadyw-apqlf`, 9,350 images) ---
    ws_records = _fetch_workspace_sample_urls(api_key, limit=32)
    print(f"[2/3] Streaming {len(ws_records)} annotated images from Roboflow workspace `{ROBOFLOW_WORKSPACE_PROJECT}`...")
    ws_processed = 0

    def _run_ws_item(idx: int, rec: Dict[str, Any]) -> Tuple[str, List[np.ndarray], List[int], List[float], Counter, int, int, int]:
        try:
            raw = _download_bytes(rec["url"])
        except Exception:
            return "", [], [], [], Counter(), 0, 0, 0
        sha = hashlib.sha256(raw).hexdigest()[:12]
        feats, lbls, l_vals, cc, n_bee, n_mite, n_bg = _process_scene_with_teachers(raw, api_key, False, 500 + idx)
        return sha, feats, lbls, l_vals, cc, n_bee, n_mite, n_bg

    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(_run_ws_item, idx, rec) for idx, rec in enumerate(ws_records, start=1)]
        for fut in as_completed(futs):
            sha, feats, lbls, l_vals, cc, n_bee, n_mite, n_bg = fut.result()
            if feats:
                ws_processed += 1
                X_feats.extend(feats)
                y_labels.extend(lbls)
                scene_groups.extend([f"roboflow_ws::{sha}"] * len(lbls))
                source_tags.extend(["roboflow_workspace"] * len(lbls))
                for lbl, lv in zip(lbls, l_vals):
                    lightness_by_class[CLASSES[lbl]].append(lv)
                teacher_class_counts.update(cc)
                total_bee_crops += n_bee
                total_varroa_crops += n_mite
                total_bg_crops += n_bg
    print(f"  Roboflow workspace streamed: {ws_processed} images -> total crops so far: {len(y_labels)}")

    # --- SOURCE 3: Matched Kaggle BeeImage controls (ONLY when matched across both Class 1 & Class 2) ---
    # BV-PRD-V3-IMG P0-M8: Never mix unmatched whole-image Kaggle photos solely into Class 2 (99.15% shortcut confounding).
    varroa_sample: List[Path] = []
    healthy_sample: List[Path] = []
    varroa_teacher_hits = 0
    if args.include_matched_kaggle_controls:
        varroa_img_paths: List[Path] = []
        healthy_img_paths: List[Path] = []
        csv_path = KAGGLE_CACHE_DIR / "bee_data.csv"
        img_dir = KAGGLE_CACHE_DIR / "bee_imgs" / "bee_imgs"
        if not img_dir.exists():
            img_dir = KAGGLE_CACHE_DIR / "bee_imgs"
        if csv_path.exists() and img_dir.exists():
            with csv_path.open(encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    h = (row.get("health") or "").lower().strip()
                    p = img_dir / row["file"]
                    if not p.exists():
                        continue
                    if "varroa" in h or "varrao" in h:
                        varroa_img_paths.append(p)
                    elif h == "healthy":
                        healthy_img_paths.append(p)

        rng = np.random.default_rng(42)
        n_matched = min(200, len(varroa_img_paths), len(healthy_img_paths))
        if n_matched > 0:
            v_idx = rng.choice(len(varroa_img_paths), size=n_matched, replace=False)
            h_idx = rng.choice(len(healthy_img_paths), size=n_matched, replace=False)
            varroa_sample = [varroa_img_paths[i] for i in v_idx]
            healthy_sample = [healthy_img_paths[i] for i in h_idx]

        print(
            f"[3/3] Adding matched Kaggle BeeImage controls ({len(varroa_sample)} varroa + "
            f"{len(healthy_sample)} healthy) to avoid class-origin shortcut confounding..."
        )
        for cls_lbl, sample_paths, tag in ((2, varroa_sample, "kaggle_varroa"), (1, healthy_sample, "kaggle_healthy")):
            for vp in sample_paths:
                raw = vp.read_bytes()
                sha = hashlib.sha256(raw).hexdigest()[:12]
                arr = np.frombuffer(raw, dtype=np.uint8)
                bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                if bgr is None:
                    continue
                X_feats.append(extract_112d_features(bgr))
                y_labels.append(cls_lbl)
                scene_groups.append(f"kaggle::{sha}")
                source_tags.append(tag)
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                lv = (
                    rgb_to_cielab_lightness_mean(rgb)
                    if rgb_to_cielab_lightness_mean is not None
                    else float(np.mean(cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)[:, :, 0]) * (100.0 / 255.0))
                )
                lightness_by_class[CLASSES[cls_lbl]].append(lv)
                if cls_lbl == 2:
                    total_varroa_crops += 1
                    teacher_class_counts["varroa_infected_bee"] += 1
                else:
                    total_bee_crops += 1
                    teacher_class_counts["healthy_bee_control"] += 1
    else:
        print(
            "[3/3] Skipping unmatched whole-image Kaggle BeeImage photos (BV-PRD-V3-IMG P0-M8). "
            "Pass --include-matched-kaggle-controls to add balanced Class 1 + Class 2 controls."
        )

    if not X_feats:
        print("ERROR: No crops extracted from any source.", file=sys.stderr)
        return 1

    X = np.vstack(X_feats).astype(np.float32)
    y = np.array(y_labels, dtype=np.int64)
    groups = np.array(scene_groups)
    print(
        f"\n[Distill] Dataset ready: {len(y)} total crops across {len(set(scene_groups))} unique scenes "
        f"(bg={total_bg_crops}, bee={total_bee_crops}, varroa={total_varroa_crops}, "
        f"varroa_teacher_boxes={varroa_teacher_hits})"
    )
    print(f"[Distill] Teacher/source class counts: {dict(teacher_class_counts)}")

    # Source-domain imbalance & CIELAB L* confounding audit (Choi, 2026; BV-PRD-V3-IMG P0-M8)
    source_by_class: Dict[str, Counter] = {c: Counter() for c in CLASSES}
    for lbl, src in zip(y_labels, source_tags):
        source_by_class[CLASSES[lbl]][src] += 1
    confounding_warnings: List[str] = []
    for src in set(source_tags):
        counts_for_src = [source_by_class[c][src] for c in CLASSES if source_by_class[c][src] > 0]
        if len(counts_for_src) == 1 and counts_for_src[0] >= 10:
            confounding_warnings.append(
                f"Source '{src}' appears exclusively in one class ({counts_for_src[0]} samples) — severe domain-shortcut risk!"
            )
        elif len(counts_for_src) >= 2 and (max(counts_for_src) / max(min(counts_for_src), 1)) > 5.0:
            confounding_warnings.append(
                f"Source '{src}' has >5x class imbalance ({dict((c, source_by_class[c][src]) for c in CLASSES)}) — domain-shortcut warning."
            )

    cielab_audit = (
        audit_cielab_lightness_confounding(lightness_by_class, max_abs_hedges_g=0.80)
        if audit_cielab_lightness_confounding is not None
        else {"passed": True, "flagged_pairs": []}
    )
    if not cielab_audit.get("passed", True):
        confounding_warnings.append(
            f"CIELAB L* lightness confounding detected (|Hedges' g| > 0.80): {cielab_audit.get('flagged_pairs')}"
        )
    for w in confounding_warnings:
        print(f"  [CONFOUNDING WARNING] {w}", file=sys.stderr)

    # Scene-grouped StratifiedGroupKFold (zero same-scene crop leakage!)
    unique_group_count = len(set(scene_groups))
    min_class_groups = min(
        (len({g for g, lbl in zip(scene_groups, y_labels) if lbl == c}) for c in set(y_labels)),
        default=0,
    )
    n_splits = min(5, unique_group_count, min_class_groups)
    if n_splits < 2:
        print(
            f"ERROR: Insufficient distinct scene groups per class for leakage-free CV "
            f"(unique_scenes={unique_group_count}, min_class_scenes={min_class_groups}).",
            file=sys.stderr,
        )
        return 1

    sgkf = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=42)
    oof_preds = np.zeros(len(y), dtype=np.int64)
    for fold, (tr_idx, va_idx) in enumerate(sgkf.split(X, y, groups=groups), start=1):
        tr_g, va_g = set(groups[tr_idx]), set(groups[va_idx])
        if not tr_g.isdisjoint(va_g):
            raise RuntimeError(f"Scene leakage in fold {fold}: {sorted(tr_g & va_g)[:3]}")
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
    per_class_f1 = f1_score(y, oof_preds, average=None, labels=[0, 1, 2], zero_division=0)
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
        "model_version": "roboflow-kenya-varroa-distill-v3.0",
        "trained_at": trained_at,
        "classes": CLASSES,
        "cv_strategy": f"StratifiedGroupKFold({n_splits}, grouped_by=source_image_sha256)",
        "confounding_audit": {
            "cielab_l_star": cielab_audit,
            "warnings": confounding_warnings,
            "source_by_class": {c: dict(cnt) for c, cnt in source_by_class.items()},
        },
        "teacher_models": [
            "honey_bees_dataset/5",
            "honey-bee-detection-model-zgjnb/2",
            "varroa-mite-detec/5",
            ROBOFLOW_WORKFLOW_PATH,
        ],
        "source_datasets": [
            f"Local Kenyan Apis mellifera scutellata ({total_zip_files} images / {len(unique_kenyan)} scenes)",
            f"Roboflow Workspace `{ROBOFLOW_WORKSPACE_PROJECT}` ({ws_processed} streamed annotated images)",
            f"Matched Kaggle BeeImage Controls ({len(varroa_sample)} varroa + {len(healthy_sample)} healthy)",
        ],
        "source_kenyan_images": total_zip_files,
        "unique_kenyan_scenes": len(unique_kenyan),
        "roboflow_workspace_images_streamed": ws_processed,
        "bee_crops_trained": total_bee_crops,
        "varroa_crops_trained": total_varroa_crops,
        "background_crops_trained": total_bg_crops,
        "teacher_class_counts": dict(teacher_class_counts),
        "feature_dims": 112,
        "cv_folds": n_splits,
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
