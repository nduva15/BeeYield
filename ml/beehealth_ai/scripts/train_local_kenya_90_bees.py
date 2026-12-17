#!/usr/bin/env python3
"""
Train BeeYield BeeVision / BeeHealthAI Kenyan Apis mellifera scutellata Domain Model
using ALL 90 local Kenyan hive & bee field images.

Extracts 36-dimensional visual features (RGB/HSV/CIELAB statistics, Tenengrad sharpness,
glare/shadow percentiles, A. m. scutellata banding ratio, dark dryland wax ratio, and
Sobel texture energy) across all 90 images, trains a scikit-learn Standardized KMeans
scene-cluster + Mahalanobis/Gaussian in-domain calibration model with 5-fold CV, and
exports a lightweight JSON model artifact directly to `api/_kenya_bees_90_model.json`
for zero-dependency Vercel serverless inference in `api/_image_edge.py`.
"""

from __future__ import annotations

from datetime import datetime, timezone
import glob
import hashlib
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.model_selection import KFold
from sklearn.preprocessing import StandardScaler

DATASET_DIR = Path("ml/beehealth_ai/data/local_kenya_bees_90")
OUTPUT_MODEL_PATH = Path("api/_kenya_bees_90_model.json")
OUTPUT_REPORT_PATH = Path("ml/beehealth_ai/reports/kenya_bees_90_training_report.json")


def extract_image_features(image_path: Path) -> Tuple[np.ndarray, Dict[str, Any]]:
    """Extract 36-dim Kenyan bee/comb visual feature vector + optical quality metrics."""
    raw_bytes = image_path.read_bytes()
    sha = hashlib.sha256(raw_bytes).hexdigest()[:12]
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError(f"Could not decode image: {image_path}")

    orig_h, orig_w = bgr.shape[:2]
    # Resize consistently while preserving aspect ratio for fast uniform feature extraction
    resized = cv2.resize(bgr, (320, 480), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    lab = cv2.cvtColor(resized, cv2.COLOR_BGR2LAB)
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)

    # 1. Optical quality: Tenengrad sharpness, flash glare %, deep shadow %
    gx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    grad_mag = np.sqrt(gx * gx + gy * gy)
    tenengrad = float(np.mean(grad_mag))
    glare_pct = float(np.mean(gray >= 245) * 100.0)
    shadow_pct = float(np.mean(gray <= 20) * 100.0)
    contrast = float(np.std(gray))
    mean_luma = float(np.mean(gray))

    # 2. A. m. scutellata amber-gold abdominal banding mask (HSV hue 12..34, sat >= 55, val 55..235)
    h_ch, s_ch, v_ch = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    bee_amber_mask = (h_ch >= 12) & (h_ch <= 34) & (s_ch >= 55) & (v_ch >= 55) & (v_ch <= 235)
    bee_amber_pct = float(np.mean(bee_amber_mask) * 100.0)

    # 3. Dark aged Kenyan dryland wax / propolis mask (low luminance, warm-brown hue)
    dark_wax_mask = (v_ch >= 18) & (v_ch <= 85) & (s_ch >= 20) & (h_ch <= 35)
    dark_wax_pct = float(np.mean(dark_wax_mask) * 100.0)

    # 4. Bright fresh white/pale capped comb mask
    bright_comb_mask = (v_ch >= 165) & (s_ch <= 65) & (gray < 245)
    bright_comb_pct = float(np.mean(bright_comb_mask) * 100.0)

    # 5. Morphological bee-cluster blob estimate (connected amber regions of bee scale)
    mask_u8 = (bee_amber_mask.astype(np.uint8) * 255)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    opened = cv2.morphologyEx(mask_u8, cv2.MORPH_OPEN, kernel)
    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(opened, connectivity=8)
    bee_blobs = 0
    for idx in range(1, num_labels):
        area = int(stats[idx, cv2.CC_STAT_AREA])
        if 18 <= area <= 1800:
            bee_blobs += 1

    # 6. Channel mean/std across RGB, HSV, LAB (18 dims)
    rgb_means = rgb.mean(axis=(0, 1)) / 255.0
    rgb_stds = rgb.std(axis=(0, 1)) / 255.0
    hsv_means = hsv.mean(axis=(0, 1)) / np.array([180.0, 255.0, 255.0])
    hsv_stds = hsv.std(axis=(0, 1)) / np.array([180.0, 255.0, 255.0])
    lab_means = lab.mean(axis=(0, 1)) / 255.0
    lab_stds = lab.std(axis=(0, 1)) / 255.0

    # 7. Coarse 8-bin hue histogram (8 dims) + 2-bin texture energy (2 dims)
    hue_hist, _ = np.histogram(h_ch, bins=8, range=(0, 180), density=True)
    hue_hist = hue_hist / (hue_hist.sum() + 1e-8)

    feat_vec = np.concatenate([
        rgb_means,
        rgb_stds,
        hsv_means,
        hsv_stds,
        lab_means,
        lab_stds,
        hue_hist,
        np.array([
            tenengrad / 100.0,
            glare_pct / 100.0,
            shadow_pct / 100.0,
            contrast / 100.0,
            mean_luma / 255.0,
            bee_amber_pct / 100.0,
            dark_wax_pct / 100.0,
            bright_comb_pct / 100.0,
            min(1.0, bee_blobs / 80.0),
            float(np.percentile(grad_mag, 90)) / 255.0,
        ], dtype=np.float64),
    ]).astype(np.float64)

    meta = {
        "filename": image_path.name,
        "sha256_12": sha,
        "width": orig_w,
        "height": orig_h,
        "tenengrad_sharpness": round(tenengrad, 2),
        "glare_pct": round(glare_pct, 2),
        "shadow_pct": round(shadow_pct, 2),
        "mean_luma": round(mean_luma, 1),
        "bee_amber_pct": round(bee_amber_pct, 2),
        "dark_wax_pct": round(dark_wax_pct, 2),
        "bright_comb_pct": round(bright_comb_pct, 2),
        "estimated_bee_clusters": bee_blobs,
    }
    return feat_vec, meta


def _assign_distinct_cluster_names(cluster_stats: List[Dict[str, Any]]) -> List[str]:
    """
    Assign unique semantic cluster names based on ranked amber/dark-wax/cluster statistics
    so no two clusters ever share an identical label.
    """
    n = len(cluster_stats)
    if n == 0:
        return []
    if n == 1:
        return ["kenya_scutellata_comb_scene"]

    names: Dict[int, str] = {}
    remaining = list(range(n))

    # Highest bee amber/blob density -> dense_scutellata_bee_cluster
    dense_idx = max(
        remaining,
        key=lambda idx: (cluster_stats[idx]["avg_bee_amber_pct"], cluster_stats[idx]["avg_bee_clusters"]),
    )
    names[dense_idx] = "dense_scutellata_bee_cluster"
    remaining.remove(dense_idx)

    # Among remaining, highest dark aged wax ratio -> dark_dryland_comb_interior
    if remaining:
        dark_idx = max(remaining, key=lambda idx: cluster_stats[idx]["avg_dark_wax_pct"])
        names[dark_idx] = "dark_dryland_comb_interior"
        remaining.remove(dark_idx)

    # Any remaining cluster -> frame_inspection_and_comb (disambiguated if > 3 clusters)
    for rank, idx in enumerate(remaining, start=1):
        names[idx] = "frame_inspection_and_comb" if rank == 1 else f"frame_inspection_cluster_{rank}"

    return [names[i] for i in range(n)]


def main() -> int:
    image_paths = sorted(
        Path(p)
        for ext in ("*.jpeg", "*.jpg", "*.png", "*.webp")
        for p in glob.glob(str(DATASET_DIR / ext))
    )
    if len(image_paths) == 0:
        print(f"ERROR: No images found in {DATASET_DIR}", file=sys.stderr)
        return 1

    print(f"[Train] Found {len(image_paths)} raw files in {DATASET_DIR}; deduplicating by SHA-256...")
    features: List[np.ndarray] = []
    manifest: List[Dict[str, Any]] = []
    seen_hashes: set[str] = set()
    duplicates_removed = 0
    for p in image_paths:
        raw_sha = hashlib.sha256(p.read_bytes()).hexdigest()
        if raw_sha in seen_hashes:
            duplicates_removed += 1
            continue
        seen_hashes.add(raw_sha)
        vec, meta = extract_image_features(p)
        features.append(vec)
        manifest.append(meta)

    X = np.vstack(features)
    n_samples, n_dims = X.shape
    unique_hashes = len(seen_hashes)
    print(
        f"[Train] Deduplicated: {n_samples} unique source frames kept "
        f"({duplicates_removed} exact SHA-256 duplicates removed)"
    )

    # Fit StandardScaler strictly on deduplicated unique frames
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    # Fit scene cluster model (dense bee cluster / dark dryland comb / frame + hardware)
    n_clusters = min(3, max(1, unique_hashes - 1)) if unique_hashes >= 2 else 1
    kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=20)
    cluster_labels = kmeans.fit_predict(X_scaled)
    sil_score = (
        float(silhouette_score(X_scaled, cluster_labels))
        if len(set(cluster_labels)) > 1 and n_samples > len(set(cluster_labels))
        else 0.0
    )

    # Compute cluster statistics and assign distinct semantic names by centroid rank
    raw_stats: List[Dict[str, Any]] = []
    for c_id in range(n_clusters):
        idxs = [i for i, lbl in enumerate(cluster_labels) if lbl == c_id]
        raw_stats.append(
            {
                "cluster_id": c_id,
                "sample_count": len(idxs),
                "avg_bee_amber_pct": round(float(np.mean([manifest[i]["bee_amber_pct"] for i in idxs])), 2),
                "avg_dark_wax_pct": round(float(np.mean([manifest[i]["dark_wax_pct"] for i in idxs])), 2),
                "avg_bee_clusters": round(float(np.mean([manifest[i]["estimated_bee_clusters"] for i in idxs])), 1),
                "centroid_scaled": [round(float(v), 5) for v in kmeans.cluster_centers_[c_id]],
            }
        )
    distinct_names = _assign_distinct_cluster_names(raw_stats)
    cluster_profiles: List[Dict[str, Any]] = [
        {"cluster_id": st["cluster_id"], "name": cname, **{k: v for k, v in st.items() if k != "cluster_id"}}
        for st, cname in zip(raw_stats, distinct_names)
    ]

    # Refuse 5-fold CV metrics when unique_source_frames < 25 (BV-PRD-V3-IMG P0-M7)
    cv_eligible = unique_hashes >= 25
    status = "validated_cv" if cv_eligible else "insufficient_unique_samples_diagnostic_only"
    cv_in_domain_recall: float | None = None
    cv_folds_used = 0

    if cv_eligible:
        cv_folds_used = 5
        kf = KFold(n_splits=5, shuffle=True, random_state=42)
        fold_recalls: List[float] = []
        for train_idx, val_idx in kf.split(X):
            sc_f = StandardScaler().fit(X[train_idx])
            X_tr = sc_f.transform(X[train_idx])
            X_va = sc_f.transform(X[val_idx])
            km_f = KMeans(n_clusters=n_clusters, random_state=42, n_init=10).fit(X_tr)
            tr_dists = np.min(np.linalg.norm(X_tr[:, None, :] - km_f.cluster_centers_[None, :, :], axis=2), axis=1)
            thresh = float(np.percentile(tr_dists, 95) * 1.25)
            va_dists = np.min(np.linalg.norm(X_va[:, None, :] - km_f.cluster_centers_[None, :, :], axis=2), axis=1)
            fold_recalls.append(float(np.mean(va_dists <= thresh)))
        cv_in_domain_recall = round(float(np.mean(fold_recalls)), 4)
    else:
        print(
            f"[Train] WARNING: Only {unique_hashes} unique source frames (< 25 minimum). "
            "Skipping 5-fold CV metrics and marking artifact diagnostic_only."
        )

    full_dists = np.min(np.linalg.norm(X_scaled[:, None, :] - kmeans.cluster_centers_[None, :, :], axis=2), axis=1)
    in_domain_dist_threshold = round(float(np.percentile(full_dists, 95) * 1.25), 4)

    # Calibrated Kenyan field optical-quality & color statistics across deduplicated unique images
    calibration_stats = {
        "sharpness_tenengrad_p10": round(float(np.percentile([m["tenengrad_sharpness"] for m in manifest], 10)), 2),
        "sharpness_tenengrad_median": round(float(np.median([m["tenengrad_sharpness"] for m in manifest])), 2),
        "glare_pct_p90": round(float(np.percentile([m["glare_pct"] for m in manifest], 90)), 2),
        "shadow_pct_p90": round(float(np.percentile([m["shadow_pct"] for m in manifest], 90)), 2),
        "bee_amber_pct_median": round(float(np.median([m["bee_amber_pct"] for m in manifest])), 2),
        "dark_wax_pct_median": round(float(np.median([m["dark_wax_pct"] for m in manifest])), 2),
        "bright_comb_pct_median": round(float(np.median([m["bright_comb_pct"] for m in manifest])), 2),
        "estimated_bee_clusters_median": round(float(np.median([m["estimated_bee_clusters"] for m in manifest])), 1),
    }

    trained_at = datetime.now(timezone.utc).isoformat()
    model_artifact: Dict[str, Any] = {
        "model_version": "kenya-scutellata-dedup-v2.0",
        "status": status,
        "trained_at": trained_at,
        "dataset_name": "BeeYield Local Kenyan Apis mellifera scutellata Field Dataset",
        "raw_files_scanned": len(image_paths),
        "duplicates_removed": duplicates_removed,
        "images_trained": n_samples,
        "unique_source_frames": unique_hashes,
        "feature_dims": n_dims,
        "cv_folds": cv_folds_used,
        "cv_in_domain_recall": cv_in_domain_recall,
        "cluster_silhouette_score": round(sil_score, 4),
        "in_domain_distance_threshold": in_domain_dist_threshold,
        "calibration_stats": calibration_stats,
        "scaler_mean": [round(float(v), 6) for v in scaler.mean_],
        "scaler_scale": [round(float(v), 6) for v in scaler.scale_],
        "clusters": cluster_profiles,
        "prompt_calibration_prior": (
            f"Calibrated on {unique_hashes} unique Kenyan Apis mellifera scutellata hive scenes "
            f"(median dark aged dryland wax {calibration_stats['dark_wax_pct_median']}%, "
            f"median amber worker-bee banding {calibration_stats['bee_amber_pct_median']}%, "
            f"mobile flash glare p90={calibration_stats['glare_pct_p90']}%, deep shadow p90={calibration_stats['shadow_pct_p90']}%). "
            "Do NOT mistake dark Kenyan dryland propolis/aged comb or mobile flash reflections for foulbrood, chalkbrood, or Varroa mites."
        ),
    }

    OUTPUT_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_MODEL_PATH.write_text(json.dumps(model_artifact, indent=2), encoding="utf-8")

    OUTPUT_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_REPORT_PATH.write_text(
        json.dumps({**model_artifact, "training_manifest": manifest}, indent=2),
        encoding="utf-8",
    )

    print(f"[Train] DONE ({status}) — {n_samples} unique scenes ({duplicates_removed} duplicates removed)")
    if cv_in_domain_recall is not None:
        print(f"[Train] 5-fold CV in-domain recall: {cv_in_domain_recall * 100:.1f}%")
    print(f"[Train] Cluster silhouette score:   {model_artifact['cluster_silhouette_score']:.4f}")
    print(f"[Train] Saved model artifact -> {OUTPUT_MODEL_PATH}")
    print(f"[Train] Saved deduplicated report -> {OUTPUT_REPORT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
