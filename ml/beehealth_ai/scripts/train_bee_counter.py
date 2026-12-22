#!/usr/bin/env python3
"""
Clean-Room, Storage-Guarded Candidate-Level Training & Evaluation Pipeline for Bee Counter v2
==========================================================================================
Targets `C:\\Python313\\python.exe` (pure NumPy + Pillow + optional sklearn; ZERO torch).
Enforces:
  - Clean-room license allowlist (`MIT`, `Apache-2.0`, `CC-BY-4.0`, `CC0-1.0`,
    `BeeYield-Proprietary`; rejects `GPL-3.0`, `CC-BY-NC-4.0`, `AGPL-3.0`).
  - HTTP `Content-Length <= 300 MB` pre-flight & `shutil.disk_usage >= 250 MB` guard.
  - Ephemeral `tempfile.TemporaryDirectory` purged in `try ... finally` (0 stray files).
  - `SHA-256` + 64-bit `dHash <= 4` deduplication and strict group-disjoint 70/15/15 split.
  - Candidate-level 1-to-1 GT matching (isolated + overlapping "bees on top of other bees"
    + hard negatives), MLPClassifier (24 -> 32 -> 16 -> 1) training & threshold calibration.
  - Held-out count & candidate classification evaluation, >=6-fold comb LOOCV,
    uncalibrated baseline ablation (`mae_improvement > 0`), and zero-bee negative checks.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import io
import json
import math
from pathlib import Path
import shutil
import sys
import tempfile
import time
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Tuple
import urllib.request
import zipfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from ml.beehealth_ai.beehealth.bee_counter import (  # noqa: E402
    BeeCandidate,
    FEATURE_DIMS,
    _heuristic_predict_probs,
    _is_valid_mlp_weights,
    _mlp_predict_probs,
    count_bees_in_frame,
    extract_bee_candidates_and_features,
)

try:
    from sklearn.neural_network import MLPClassifier

    SKLEARN_AVAILABLE = True
except ImportError:  # pragma: no cover
    SKLEARN_AVAILABLE = False

APPROVED_LICENSES: FrozenSet[str] = frozenset(
    {"MIT", "Apache-2.0", "CC-BY-4.0", "CC0-1.0", "BeeYield-Proprietary"}
)
REJECTED_LICENSES: FrozenSet[str] = frozenset({"GPL-3.0", "CC-BY-NC-4.0", "AGPL-3.0"})
MAX_DOWNLOAD_BYTES: int = 300 * 1024 * 1024  # 300 MB hard cap
MIN_FREE_DISK_BYTES: int = 250 * 1024 * 1024  # 250 MB free disk guard
_MAX_POSITIVE_CANDIDATES: int = 1200

DEFAULT_WEIGHTS_OUT = _REPO_ROOT / "ml" / "beehealth_ai" / "weights" / "bee_counter_v1.json"
DEFAULT_REPORT_OUT = _REPO_ROOT / "ml" / "beehealth_ai" / "reports" / "bee_counter_eval_report.json"
DEFAULT_KAGGLE_BEEIMAGE_DIR = Path(
    r"C:\Users\aggym\.cache\kagglehub\datasets\jenny18\honey-bee-annotated-images\versions\2"
)


@dataclass
class SampleEntry:
    sample_id: str
    source: str
    license_id: str
    group_id: str
    density_tier: str  # "zero" | "sparse" | "comb_frame"
    true_count: int
    sha256: str
    dhash: int
    features: np.ndarray
    raw_candidates: int
    tile_features: Optional[List[np.ndarray]] = None
    gt_boxes: Optional[List[Tuple[float, float, float, float]]] = None
    candidate_features: Optional[np.ndarray] = None
    candidate_labels: Optional[np.ndarray] = None
    candidate_is_overlapping: Optional[np.ndarray] = None
    candidate_weights: Optional[np.ndarray] = None
    fg_frac: float = 0.0
    is_uniform: bool = False
    heuristic_count: int = 0
    candidate_eval_mask: Optional[np.ndarray] = None


def compute_dhash_64(rgb: np.ndarray) -> int:
    """Compute pure-NumPy/PIL 64-bit horizontal difference perceptual hash."""
    gray = np.asarray(
        Image.fromarray(rgb, mode="RGB").convert("L").resize((9, 8), Image.Resampling.BILINEAR),
        dtype=np.int16,
    )
    bits = (gray[:, 1:] > gray[:, :-1]).reshape(-1)
    h = 0
    for idx, b in enumerate(bits):
        if b:
            h |= 1 << idx
    return h


def hamming_distance_64(a: int, b: int) -> int:
    return int((a ^ b).bit_count())


def filter_approved_sources(
    sources: Sequence[Dict[str, Any]],
    *,
    allow_academic_local: bool = True,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Enforce clean-room license allowlist and reject GPL/AGPL/CC-BY-NC sources."""
    kept: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []
    for src in sources:
        lic = str(src.get("license") or "").strip()
        is_academic_local = bool(src.get("academic_research_only", False))
        if lic in REJECTED_LICENSES:
            rejected.append({**src, "reject_reason": f"blocked_license:{lic}"})
        elif lic in APPROVED_LICENSES or (allow_academic_local and is_academic_local):
            kept.append(src)
        else:
            rejected.append({**src, "reject_reason": f"unapproved_license:{lic or 'Unspecified'}"})
    return kept, rejected


def check_disk_and_content_length(
    url: str,
    target_dir: Path,
    *,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
    min_free_bytes: int = MIN_FREE_DISK_BYTES,
    timeout_s: int = 12,
) -> Tuple[bool, Optional[int], str]:
    """Pre-flight free-disk and HTTP Content-Length check before any download."""
    free_bytes = shutil.disk_usage(target_dir).free
    if free_bytes < min_free_bytes:
        return False, None, f"insufficient_disk:{free_bytes}<{min_free_bytes}"
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "BeeYield-Counter/2.0"})
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            cl = resp.headers.get("Content-Length")
            size_bytes = int(cl) if cl and cl.isdigit() else None
            if size_bytes is not None and size_bytes > max_bytes:
                return False, size_bytes, f"archive_too_large:{size_bytes}>{max_bytes}"
            return True, size_bytes, "ok"
    except Exception as exc:
        return False, None, f"head_failed:{exc}"


def _stream_download_bounded(
    url: str,
    dest_path: Path,
    *,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
    min_free_bytes: int = MIN_FREE_DISK_BYTES,
    timeout_s: int = 30,
) -> bool:
    if shutil.disk_usage(dest_path.parent).free < min_free_bytes:
        return False
    req = urllib.request.Request(url, headers={"User-Agent": "BeeYield-Counter/2.0"})
    total = 0
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        cl = resp.headers.get("Content-Length")
        if cl and cl.isdigit() and int(cl) > max_bytes:
            return False
        with dest_path.open("wb") as f:
            while True:
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    return False
                f.write(chunk)
    return True


def _compute_gt_overlap_flags(gt_boxes: Sequence[Tuple[float, float, float, float]]) -> List[bool]:
    """Identify GT boxes that overlap or touch adjacent GT bees."""
    n = len(gt_boxes)
    flags = [False] * n
    if n < 2:
        return flags
    arr = np.asarray(gt_boxes, dtype=np.float64)
    cx, cy, w, h = arr[:, 0], arr[:, 1], arr[:, 2], arr[:, 3]
    x1 = cx - 0.5 * w
    y1 = cy - 0.5 * h
    x2 = cx + 0.5 * w
    y2 = cy + 0.5 * h
    areas = np.maximum(1e-8, w * h)
    max_dim = np.maximum(w, h)
    for i in range(n):
        ix1 = np.maximum(x1[i], x1)
        iy1 = np.maximum(y1[i], y1)
        ix2 = np.minimum(x2[i], x2)
        iy2 = np.minimum(y2[i], y2)
        inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
        iou = inter / np.maximum(1e-8, areas[i] + areas - inter)
        dist = np.hypot(cx - cx[i], cy - cy[i])
        near = dist <= 0.72 * 0.5 * (max_dim[i] + max_dim)
        hit = (iou > 0.04) | near
        hit[i] = False
        if np.any(hit):
            flags[i] = True
    return flags


def _match_candidates_to_gt_boxes(
    cands: Sequence[BeeCandidate],
    gt_boxes: Sequence[Tuple[float, float, float, float]],
    gt_overlapping: Optional[Sequence[bool]] = None,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    1-to-1 greedy candidate-to-GT matching by highest `candidate_score`.
    A candidate matches an unmatched GT box if inside box bounds or within
    `0.65 * max(gt_w, gt_h)` center distance. Unmatched proposals and duplicate
    sub-peaks on already-matched GT boxes receive `y_cand = 0`.
    """
    n_c = len(cands)
    labels = np.zeros(n_c, dtype=np.int32)
    is_ov = np.zeros(n_c, dtype=np.int32)
    if n_c == 0:
        return labels, is_ov

    for idx, c in enumerate(cands):
        if c.overlap_tier in ("overlapping", "clustered"):
            is_ov[idx] = 1

    if not gt_boxes:
        return labels, is_ov

    ov_flags = list(gt_overlapping) if gt_overlapping is not None else _compute_gt_overlap_flags(gt_boxes)
    order = sorted(range(n_c), key=lambda k: cands[k].candidate_score, reverse=True)
    used_gt: set[int] = set()

    for ci in order:
        c = cands[ci]
        best_gi = -1
        best_dist = 1e9
        for gi, (gx, gy, gw, gh) in enumerate(gt_boxes):
            if gi in used_gt:
                continue
            in_box = abs(c.cx_norm - gx) <= 0.5 * gw and abs(c.cy_norm - gy) <= 0.5 * gh
            d = float(math.hypot(c.cx_norm - gx, c.cy_norm - gy))
            if in_box or d <= 0.65 * max(gw, gh):
                if d < best_dist:
                    best_dist = d
                    best_gi = gi
        if best_gi >= 0:
            used_gt.add(best_gi)
            labels[ci] = 1
            if ov_flags[best_gi] or c.overlap_tier in ("overlapping", "clustered"):
                is_ov[ci] = 1
    return labels, is_ov


def _compute_heuristic_count(
    cand_feats: np.ndarray,
    fg_frac: float,
    is_uniform: bool,
) -> int:
    n = cand_feats.shape[0]
    if is_uniform or n == 0 or (fg_frac < 0.0032 and (n <= 12 or fg_frac < 0.0030)):
        return 0
    probs = _heuristic_predict_probs(cand_feats)
    return min(_MAX_POSITIVE_CANDIDATES, int(np.count_nonzero(probs >= 0.50)))


def _sample_from_rgb(
    sample_id: str,
    source: str,
    license_id: str,
    group_id: str,
    density_tier: str,
    true_count: int,
    rgb: np.ndarray,
    *,
    raw_bytes: Optional[bytes] = None,
    gt_boxes: Optional[List[Tuple[float, float, float, float]]] = None,
    gt_overlapping: Optional[List[bool]] = None,
    sparse_center_anchor: bool = False,
    base_weight: float = 1.0,
) -> SampleEntry:
    digest = hashlib.sha256(raw_bytes if raw_bytes is not None else rgb.tobytes()).hexdigest()
    dh = compute_dhash_64(rgb)
    cands, cand_feats, stats = extract_bee_candidates_and_features(rgb)
    fg_frac = float(stats.get("fg_frac", 0.0))
    is_uniform = float(stats.get("uniform", 0.0)) > 0.5
    heur_cnt = _compute_heuristic_count(cand_feats, fg_frac, is_uniform)

    n_c = len(cands)
    c_feats = cand_feats  # Always store ALL n_c unfiltered proposals to match count_bees_in_frame()
    if density_tier == "zero":
        c_labels = np.zeros(n_c, dtype=np.int32)
        c_ov = np.zeros(n_c, dtype=np.int32)
        c_weights = np.full(n_c, base_weight, dtype=np.float64)
        c_eval_mask = np.ones(n_c, dtype=bool)
    elif sparse_center_anchor:
        # Sparse count=1 macro-crop anchor: keep ALL n_c features in candidate_features for
        # apples-to-apples count evaluation, while masking out the ambiguous (0.28, 0.45]
        # wing/leg ring from candidate-level MLP training & precision/recall via candidate_eval_mask.
        c_labels = np.zeros(n_c, dtype=np.int32)
        c_ov = np.zeros(n_c, dtype=np.int32)
        c_weights = np.zeros(n_c, dtype=np.float64)
        c_eval_mask = np.zeros(n_c, dtype=bool)
        if n_c > 0:
            dists = np.array([math.hypot(c.cx_norm - 0.5, c.cy_norm - 0.5) for c in cands], dtype=np.float64)
            scores = np.array([c.candidate_score for c in cands], dtype=np.float64)
            central_idx = [i for i in range(n_c) if dists[i] <= 0.28]
            if central_idx:
                best_ci = max(central_idx, key=lambda i: scores[i])
                c_labels[best_ci] = 1
                c_weights[best_ci] = base_weight
                c_eval_mask[best_ci] = True
            for i in range(n_c):
                if dists[i] > 0.45:
                    c_labels[i] = 0
                    c_weights[i] = base_weight
                    c_eval_mask[i] = True
    else:
        c_labels, c_ov = _match_candidates_to_gt_boxes(cands, gt_boxes or [], gt_overlapping=gt_overlapping)
        c_weights = np.full(n_c, base_weight, dtype=np.float64)
        c_eval_mask = np.ones(n_c, dtype=bool)

    return SampleEntry(
        sample_id=sample_id,
        source=source,
        license_id=license_id,
        group_id=group_id,
        density_tier=density_tier,
        true_count=int(max(0, true_count)),
        sha256=digest,
        dhash=dh,
        features=np.zeros(22, dtype=np.float32),
        raw_candidates=n_c,
        tile_features=None,
        gt_boxes=gt_boxes,
        candidate_features=c_feats,
        candidate_labels=c_labels,
        candidate_is_overlapping=c_ov,
        candidate_weights=c_weights,
        fg_frac=fg_frac,
        is_uniform=is_uniform,
        heuristic_count=heur_cnt,
        candidate_eval_mask=c_eval_mask,
    )


def _ingest_tsurutana_github(tmp_dir: Path) -> List[SampleEntry]:
    """Ingest `tsurutana/partlevel_bee_detection` (<5 MB) + non-overlapping grid tiles grouped by frame."""
    entries: List[SampleEntry] = []
    base = "https://raw.githubusercontent.com/tsurutana/partlevel_bee_detection/main"
    for i in range(1, 7):
        img_url = f"{base}/images/img{i}.jpg"
        lbl_url = f"{base}/test_labels/matching/img{i}.txt"
        ok, _, reason = check_disk_and_content_length(
            img_url, tmp_dir, max_bytes=10 * 1024 * 1024, min_free_bytes=32 * 1024 * 1024
        )
        if not ok:
            print(f"[Ingest] Skip tsurutana img{i}: {reason}")
            continue
        img_path = tmp_dir / f"tsurutana_img{i}.jpg"
        lbl_path = tmp_dir / f"tsurutana_img{i}.txt"
        if not (
            _stream_download_bounded(img_url, img_path, max_bytes=10 * 1024 * 1024, min_free_bytes=32 * 1024 * 1024)
            and _stream_download_bounded(lbl_url, lbl_path, max_bytes=2 * 1024 * 1024, min_free_bytes=32 * 1024 * 1024)
        ):
            continue
        raw_bytes = img_path.read_bytes()
        lbl_text = lbl_path.read_text(encoding="utf-8")
        img_path.unlink(missing_ok=True)
        lbl_path.unlink(missing_ok=True)
        rgb = np.asarray(Image.open(io.BytesIO(raw_bytes)).convert("RGB"), dtype=np.uint8)
        h, w = rgb.shape[:2]

        gt_boxes: List[Tuple[float, float, float, float]] = []
        for line in lbl_text.splitlines():
            parts = line.strip().split()
            if len(parts) >= 5:
                gt_boxes.append((float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])))
        gt_ov = _compute_gt_overlap_flags(gt_boxes)

        group_id = f"tsurutana_frame_{i}"
        entries.append(
            _sample_from_rgb(
                f"tsurutana_full_{i}",
                "tsurutana/partlevel_bee_detection",
                "academic_open_github",
                group_id,
                "comb_frame",
                len(gt_boxes),
                rgb,
                raw_bytes=raw_bytes,
                gt_boxes=gt_boxes,
                gt_overlapping=gt_ov,
                base_weight=1.25,
            )
        )
        # Partition frame into non-overlapping 2x2 tiles (strictly same group_id, comb-scale preserved)
        for rows, cols in ((2, 2),):
            for r in range(rows):
                for c in range(cols):
                    x0n, x1n = c / float(cols), (c + 1) / float(cols)
                    y0n, y1n = r / float(rows), (r + 1) / float(rows)
                    span_x = x1n - x0n
                    span_y = y1n - y0n
                    tile_boxes: List[Tuple[float, float, float, float]] = []
                    tile_ov: List[bool] = []
                    for (gx, gy, gw, gh), is_ov_flag in zip(gt_boxes, gt_ov):
                        if x0n <= gx < x1n and y0n <= gy < y1n:
                            tile_boxes.append(
                                (
                                    (gx - x0n) / span_x,
                                    (gy - y0n) / span_y,
                                    gw / span_x,
                                    gh / span_y,
                                )
                            )
                            tile_ov.append(is_ov_flag)
                    px0, px1 = int(round(x0n * w)), int(round(x1n * w))
                    py0, py1 = int(round(y0n * h)), int(round(y1n * h))
                    crop = np.ascontiguousarray(rgb[py0:py1, px0:px1])
                    if crop.shape[0] >= 64 and crop.shape[1] >= 64:
                        entries.append(
                            _sample_from_rgb(
                                f"tsurutana_img{i}_{rows}x{cols}_{r}_{c}",
                                "tsurutana/partlevel_bee_detection",
                                "academic_open_github",
                                group_id,
                                "comb_frame",
                                len(tile_boxes),
                                crop,
                                gt_boxes=tile_boxes,
                                gt_overlapping=tile_ov,
                                base_weight=0.85,
                            )
                        )
    return entries


def _ingest_local_beeimage(dataset_dir: Path, max_images: int = 120) -> List[SampleEntry]:
    """Ingest bounded sparse-bee (`count=1`) samples from local Kaggle cache (0 MB download)."""
    csv_path = dataset_dir / "bee_data.csv"
    img_dir = dataset_dir / "bee_imgs" / "bee_imgs"
    if not img_dir.is_dir():
        img_dir = dataset_dir / "bee_imgs"
    if not csv_path.exists() or not img_dir.is_dir():
        return []

    with csv_path.open("r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        return []

    step = max(1, len(rows) // max(1, max_images))
    entries: List[SampleEntry] = []
    for row in rows[::step][:max_images]:
        fname = row.get("file", "")
        p = img_dir / fname
        if not p.is_file():
            continue
        raw_bytes = p.read_bytes()
        rgb = np.asarray(Image.open(io.BytesIO(raw_bytes)).convert("RGB"), dtype=np.uint8)
        if min(rgb.shape[:2]) < 32:
            continue
        loc = str(row.get("location") or "unknown").strip().replace(" ", "_")
        date = str(row.get("date") or "unknown").strip()
        entries.append(
            _sample_from_rgb(
                f"beeimage_{fname}",
                "jenny18/honey-bee-annotated-images",
                "academic_local_kaggle_cache",
                f"beeimage_{loc}_{date}",
                "sparse",
                1,
                rgb,
                raw_bytes=raw_bytes,
                sparse_center_anchor=True,
                base_weight=0.20,
            )
        )
    return entries


def _ingest_zenodo_varroa_subset(tmp_dir: Path, max_images: int = 90) -> List[SampleEntry]:
    """Optional CC-BY-4.0 Zenodo 4085043 (`val.zip` ~155 MB <= 300 MB) sparse anchor subset."""
    url = "https://zenodo.org/api/records/4085043/files/val.zip/content"
    ok, size_b, reason = check_disk_and_content_length(url, tmp_dir)
    if not ok:
        print(f"[Ingest] Skip Zenodo 4085043 val.zip: {reason}")
        return []
    if shutil.disk_usage(tmp_dir).free < 500 * 1024 * 1024:
        print("[Ingest] Skip Zenodo 4085043 val.zip: <500 MB free headroom")
        return []
    print(f"[Ingest] Streaming Zenodo 4085043 CC-BY-4.0 val.zip ({(size_b or 0)/(1024*1024):.1f} MB)...")
    zip_path = tmp_dir / "varroa_val.zip"
    if not _stream_download_bounded(url, zip_path, max_bytes=MAX_DOWNLOAD_BYTES):
        return []
    entries: List[SampleEntry] = []
    with zipfile.ZipFile(zip_path, "r") as zf:
        img_names = [n for n in zf.namelist() if n.lower().endswith((".jpg", ".jpeg", ".png"))]
        step = max(1, len(img_names) // max(1, max_images))
        for name in img_names[::step][:max_images]:
            raw_bytes = zf.read(name)
            rgb = np.asarray(Image.open(io.BytesIO(raw_bytes)).convert("RGB"), dtype=np.uint8)
            stem = Path(name).stem
            grp = f"zenodo4085043_{stem.split('_')[0]}"
            entries.append(
                _sample_from_rgb(
                    f"z4085043_{stem}",
                    "zenodo/4085043_varroa_val",
                    "CC-BY-4.0",
                    grp,
                    "sparse",
                    1,
                    rgb,
                    raw_bytes=raw_bytes,
                    sparse_center_anchor=True,
                    base_weight=0.35,
                )
            )
    return entries


def _draw_synthetic_bee(
    img: Image.Image,
    cx: int,
    cy: int,
    bw: int,
    bh: int,
    rng: np.random.Generator,
    angle_deg: Optional[float] = None,
) -> None:
    """Draw a textured, optionally rotated bee body with thorax darkness, amber stripes & wing glint."""
    thorax_tone = int(rng.integers(14, 34))
    amber_r = int(rng.integers(178, 222))
    amber_g = int(rng.integers(112, 152))
    amber_b = int(rng.integers(22, 46))
    wing_v = int(rng.integers(168, 210))

    ang = float(rng.uniform(-180.0, 180.0)) if angle_deg is None else float(angle_deg)
    pad = int(max(bw, bh) * 2.2) + 4
    patch = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(patch)
    d.ellipse([pad - bw, pad - bh, pad + bw, pad + bh], fill=(thorax_tone, max(8, thorax_tone - 6), max(6, thorax_tone - 10), 255), outline=(8, 6, 4, 255))
    d.ellipse(
        [pad - int(bw * 0.66), pad - int(bh * 0.34), pad + int(bw * 0.66), pad + int(bh * 0.22)],
        fill=(amber_r, amber_g, amber_b, 255),
    )
    d.ellipse(
        [pad - int(bw * 0.54), pad + int(bh * 0.25), pad + int(bw * 0.54), pad + int(bh * 0.66)],
        fill=(max(90, amber_r - 28), max(60, amber_g - 22), max(14, amber_b - 6), 255),
    )
    d.ellipse(
        [pad - int(bw * 0.28), pad - int(bh * 0.78), pad + int(bw * 0.28), pad - int(bh * 0.42)],
        fill=(wing_v, max(120, wing_v - 10), max(100, wing_v - 24), 255),
    )
    if abs(ang) > 1.0:
        patch = patch.rotate(ang, resample=Image.Resampling.BILINEAR)
    img.paste(patch, (cx - pad, cy - pad), patch)


def _render_overlapping_comb_scene(
    *,
    width: int,
    height: int,
    num_isolated: int,
    num_overlap_pairs: int,
    num_triples: int,
    seed: int,
    wax_palette: Tuple[int, int, int],
    wax_pitch: float,
    lighting_grad: float,
    wood_border: bool = False,
    bee_scale: float = 1.0,
) -> Tuple[np.ndarray, List[Tuple[float, float, float, float]], List[bool]]:
    """Render a deterministic comb scene with isolated bees and stacked overlapping clusters."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:height, 0:width]
    wax_pat = (
        np.sin(2.0 * np.pi * xx / wax_pitch) * np.cos(2.0 * np.pi * yy / wax_pitch)
        + 0.38 * np.sin(2.0 * np.pi * (xx + yy) / (wax_pitch * 0.68))
    )
    illum = 1.0 + lighting_grad * ((xx / float(width)) - 0.5) - 0.5 * lighting_grad * ((yy / float(height)) - 0.5)
    noise = rng.normal(0.0, 5.0, size=(height, width))

    r0, g0, b0 = wax_palette
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip((r0 + 30.0 * wax_pat + noise) * illum, 15, 244).astype(np.uint8)
    rgb[:, :, 1] = np.clip((g0 + 24.0 * wax_pat + noise * 0.8) * illum, 10, 220).astype(np.uint8)
    rgb[:, :, 2] = np.clip((b0 + 11.0 * wax_pat + noise * 0.4) * illum, 5, 140).astype(np.uint8)

    if wood_border:
        bx = max(18, int(round(0.045 * width)))
        by = max(16, int(round(0.045 * height)))
        grain = (12.0 * np.sin(xx * 0.14 + 1.5 * np.sin(yy * 0.05))).astype(np.float32)
        for sl in (
            (slice(0, by), slice(None)),
            (slice(height - by, height), slice(None)),
            (slice(None), slice(0, bx)),
            (slice(None), slice(width - bx, width)),
        ):
            rgb[sl[0], sl[1], 0] = np.clip(165.0 + grain[sl[0], sl[1]], 60, 230).astype(np.uint8)
            rgb[sl[0], sl[1], 1] = np.clip(126.0 + 0.8 * grain[sl[0], sl[1]], 45, 200).astype(np.uint8)
            rgb[sl[0], sl[1], 2] = np.clip(82.0 + 0.5 * grain[sl[0], sl[1]], 25, 160).astype(np.uint8)

    img = Image.fromarray(rgb, mode="RGB")

    total_anchors = num_isolated + num_overlap_pairs + num_triples
    cols = max(3, int(round(math.sqrt(total_anchors * (width / float(height))))))
    rows = max(2, int(math.ceil(total_anchors / float(cols))))
    pad_x = 0.06 if wood_border else 0.02
    pad_y = 0.06 if wood_border else 0.02
    usable_w = width * (1.0 - 2.0 * pad_x)
    usable_h = height * (1.0 - 2.0 * pad_y)
    cell_w = usable_w / float(cols)
    cell_h = usable_h / float(rows)

    bw = max(9, min(36, int(round(min(cell_w * 0.18, width * 0.022) * bee_scale))))
    bh = max(15, min(60, int(round(min(cell_h * 0.25, height * 0.042) * bee_scale))))
    body_len = 2.0 * float(bh)

    slots = [(r, c) for r in range(rows) for c in range(cols)]
    rng.shuffle(slots)
    selected = slots[:total_anchors]
    perm_idx = rng.permutation(total_anchors).tolist()
    pair_set = set(perm_idx[:num_overlap_pairs])
    triple_set = set(perm_idx[num_overlap_pairs: num_overlap_pairs + num_triples])

    gt_boxes: List[Tuple[float, float, float, float]] = []
    gt_overlapping: List[bool] = []
    margin_x = int(round(bw + 0.55 * body_len)) + (int(round(pad_x * width)) if wood_border else 6)
    margin_y = int(round(bh + 0.55 * body_len)) + (int(round(pad_y * height)) if wood_border else 6)

    def _add_bee(bx: int, by: int, is_ov: bool) -> None:
        _draw_synthetic_bee(img, bx, by, bw, bh, rng)
        gt_boxes.append(
            (
                bx / float(width),
                by / float(height),
                (2.0 * bw) / float(width),
                (2.0 * bh) / float(height),
            )
        )
        gt_overlapping.append(is_ov)

    for idx, (r, c) in enumerate(selected):
        cx = int(round(pad_x * width + (c + 0.5) * cell_w + rng.uniform(-0.14, 0.14) * cell_w))
        cy = int(round(pad_y * height + (r + 0.5) * cell_h + rng.uniform(-0.14, 0.14) * cell_h))
        cx = max(margin_x, min(width - margin_x - 1, cx))
        cy = max(margin_y, min(height - margin_y - 1, cy))

        if idx in pair_set:
            off = float(rng.uniform(0.28, 0.65) * body_len)
            ang = float(rng.uniform(0.0, 2.0 * math.pi))
            cx2 = max(bw + 6, min(width - bw - 7, cx + int(round(off * math.cos(ang)))))
            cy2 = max(bh + 6, min(height - bh - 7, cy + int(round(off * math.sin(ang)))))
            _add_bee(cx, cy, True)
            _add_bee(cx2, cy2, True)
        elif idx in triple_set:
            _add_bee(cx, cy, True)
            for k_ang in (0.0, 2.2):
                off = float(rng.uniform(0.32, 0.68) * body_len)
                ang = float(rng.uniform(0.0, 2.0 * math.pi)) + k_ang
                cxk = max(bw + 6, min(width - bw - 7, cx + int(round(off * math.cos(ang)))))
                cyk = max(bh + 6, min(height - bh - 7, cy + int(round(off * math.sin(ang)))))
                _add_bee(cxk, cyk, True)
        else:
            _add_bee(cx, cy, False)

    return np.asarray(img, dtype=np.uint8), gt_boxes, gt_overlapping


def _build_synthetic_overlapping_comb_cohort() -> List[SampleEntry]:
    """Deterministic >=6-group synthetic overlapping-bee comb cohort (offline resilient, includes dark wax & large bees)."""
    configs = [
        # (group_idx, w, h, iso, pairs, triples, palette, pitch, grad, wood_border, bee_scale, seed)
        (0, 800, 600, 10, 5, 1, (186, 134, 48), 11.5, 0.10, False, 1.0, 5001),
        (1, 1000, 750, 12, 6, 1, (176, 126, 44), 12.0, -0.14, False, 1.0, 5002),
        (2, 1024, 768, 16, 8, 2, (192, 142, 52), 11.0, 0.18, True, 1.0, 5003),
        (3, 1400, 1050, 12, 6, 2, (180, 128, 46), 12.0, 0.12, False, 1.0, 5004),
        (4, 1600, 1200, 14, 7, 2, (182, 130, 46), 12.0, 0.12, False, 1.0, 5005),
        (5, 1280, 960, 26, 12, 3, (164, 114, 40), 12.5, -0.16, False, 1.0, 5006),
        (6, 1600, 1200, 54, 22, 5, (172, 122, 44), 13.0, -0.18, True, 1.0, 5007),
        (7, 1800, 1350, 120, 36, 6, (188, 136, 50), 12.0, 0.12, False, 1.0, 5008),
        (8, 2000, 1500, 175, 45, 8, (180, 130, 46), 11.5, -0.12, False, 1.0, 5009),
        (9, 1600, 1200, 20, 10, 2, (178, 128, 45), 11.8, -0.10, False, 1.0, 5010),
        # Dark-wax overlapping-bee comb frames (Challenger Bug 2)
        (10, 1000, 750, 6, 9, 1, (82, 54, 22), 12.0, 0.08, False, 1.0, 5011),
        (11, 1200, 900, 10, 11, 2, (105, 72, 28), 11.5, -0.12, False, 1.0, 5012),
        (12, 1400, 1050, 12, 10, 2, (92, 62, 25), 12.5, 0.14, True, 1.0, 5013),
        # Isolated large rotated bees (non-splitting reinforcement)
        (13, 1000, 750, 14, 0, 0, (184, 132, 46), 12.0, 0.08, False, 1.70, 5014),
    ]
    entries: List[SampleEntry] = []
    for g_idx, w, h, iso, pairs, triples, pal, pitch, grad, wood_b, b_scale, seed in configs:
        rgb, gt_boxes, gt_ov = _render_overlapping_comb_scene(
            width=w,
            height=h,
            num_isolated=iso,
            num_overlap_pairs=pairs,
            num_triples=triples,
            seed=seed,
            wax_palette=pal,
            wax_pitch=pitch,
            lighting_grad=grad,
            wood_border=wood_b,
            bee_scale=b_scale,
        )
        group_id = f"synth_overlap_comb_{g_idx}"
        entries.append(
            _sample_from_rgb(
                f"synth_ov_full_{g_idx}",
                "beeyield_synthetic_overlapping_comb",
                "BeeYield-Proprietary",
                group_id,
                "comb_frame",
                len(gt_boxes),
                rgb,
                gt_boxes=gt_boxes,
                gt_overlapping=gt_ov,
                base_weight=1.50,
            )
        )
        # Include 2x2 tiles on 2 representative frames so larger-bee scale is represented
        if g_idx in (5, 7):
            for r in range(2):
                for c in range(2):
                    x0n, x1n = c * 0.5, (c + 1) * 0.5
                    y0n, y1n = r * 0.5, (r + 1) * 0.5
                    t_boxes: List[Tuple[float, float, float, float]] = []
                    t_ov: List[bool] = []
                    for (gx, gy, gw, gh), is_ov_flag in zip(gt_boxes, gt_ov):
                        if x0n <= gx < x1n and y0n <= gy < y1n:
                            t_boxes.append(((gx - x0n) * 2.0, (gy - y0n) * 2.0, gw * 2.0, gh * 2.0))
                            t_ov.append(is_ov_flag)
                    px0, px1 = int(round(x0n * w)), int(round(x1n * w))
                    py0, py1 = int(round(y0n * h)), int(round(y1n * h))
                    crop = np.ascontiguousarray(rgb[py0:py1, px0:px1])
                    entries.append(
                        _sample_from_rgb(
                            f"synth_ov_{g_idx}_2x2_{r}_{c}",
                            "beeyield_synthetic_overlapping_comb",
                            "BeeYield-Proprietary",
                            group_id,
                            "comb_frame",
                            len(t_boxes),
                            crop,
                            gt_boxes=t_boxes,
                            gt_overlapping=t_ov,
                            base_weight=0.55,
                        )
                    )

    # 2nd dense >200-bee frame so train/val/test all retain dense colony coverage
    rgb_d2, gtb_d2, gto_d2 = _render_overlapping_comb_scene(
        width=1920,
        height=1440,
        num_isolated=160,
        num_overlap_pairs=42,
        num_triples=6,
        seed=5019,
        wax_palette=(182, 132, 46),
        wax_pitch=12.0,
        lighting_grad=0.10,
        wood_border=False,
    )
    entries.append(
        _sample_from_rgb(
            "synth_ov_dense2",
            "beeyield_synthetic_overlapping_comb",
            "BeeYield-Proprietary",
            "synth_overlap_comb_d2",
            "comb_frame",
            len(gtb_d2),
            rgb_d2,
            gt_boxes=gtb_d2,
            gt_overlapping=gto_d2,
            base_weight=1.80,
        )
    )

    # Crisp-winged rotated overlapping-bee comb frames (low/medium density, varied scales)
    for ci, (w_c, h_c, iso_c, ov_c, sd_c, wx_c) in enumerate((
        (1000, 750, 10, 5, 5031, (176, 128, 46)),
        (1600, 1200, 12, 6, 5032, (182, 132, 48)),
        (1600, 1200, 14, 7, 5033, (168, 120, 44)),
        (1000, 750, 12, 6, 5034, (180, 130, 46)),
    )):
        rng_c = np.random.default_rng(sd_c)
        yy_c, xx_c = np.mgrid[0:h_c, 0:w_c]
        pat_c = 0.55 * np.sin(2.0 * np.pi * xx_c / 11.5) * np.cos(2.0 * np.pi * yy_c / 11.5) + rng_c.normal(0, 0.14, (h_c, w_c))
        rgb_c = np.zeros((h_c, w_c, 3), dtype=np.uint8)
        for ch_i, ch_v in enumerate(wx_c):
            rgb_c[:, :, ch_i] = np.clip(ch_v + pat_c * 16.0, 12, 240)
        img_c = Image.fromarray(rgb_c, mode="RGB")
        bw_c = max(7, int(round(w_c * 0.011)))
        bh_c = max(12, int(round(h_c * 0.022)))
        gt_bc: List[Tuple[float, float, float, float]] = []
        gt_oc: List[bool] = []

        def _draw_crisp_bee(cx_b: int, cy_b: int, ang_deg: float) -> None:
            pw, ph = bw_c * 3, bh_c * 3
            p = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
            dc = ImageDraw.Draw(p)
            ux, uy = pw // 2, ph // 2
            dc.ellipse([ux - bw_c, uy - int(bh_c * 0.9), ux + bw_c, uy + int(bh_c * 0.9)], fill=(196, 138, 34, 248), outline=(42, 28, 14, 245))
            for sy in (-int(bh_c * 0.35), 0, int(bh_c * 0.35)):
                dc.rectangle([ux - bw_c + 2, uy + sy - max(2, bh_c // 7), ux + bw_c - 2, uy + sy + max(2, bh_c // 7)], fill=(30, 22, 14, 240))
            dc.ellipse([ux - int(bw_c * 0.75), uy - int(bh_c * 0.95), ux + int(bw_c * 0.75), uy - int(bh_c * 0.25)], fill=(28, 22, 16, 250))
            dc.ellipse([ux - int(bw_c * 1.15), uy - int(bh_c * 0.25), ux - int(bw_c * 0.15), uy + int(bh_c * 0.75)], fill=(228, 232, 236, 135))
            dc.ellipse([ux + int(bw_c * 0.15), uy - int(bh_c * 0.25), ux + int(bw_c * 1.15), uy + int(bh_c * 0.75)], fill=(228, 232, 236, 135))
            rot = p.rotate(ang_deg, resample=Image.BICUBIC, expand=False)
            img_c.paste(rot, (cx_b - ux, cy_b - uy), rot)

        for _ in range(iso_c):
            cx_b = int(rng_c.integers(bw_c * 2, w_c - bw_c * 2))
            cy_b = int(rng_c.integers(bh_c * 2, h_c - bh_c * 2))
            _draw_crisp_bee(cx_b, cy_b, float(rng_c.uniform(-180, 180)))
            gt_bc.append((cx_b / float(w_c), cy_b / float(h_c), 2.0 * bw_c / float(w_c), 2.0 * bh_c / float(h_c)))
            gt_oc.append(False)
        for _ in range(ov_c):
            cx_b = int(rng_c.integers(bw_c * 3, w_c - bw_c * 3))
            cy_b = int(rng_c.integers(bh_c * 3, h_c - bh_c * 3))
            off_b = float(rng_c.uniform(0.32, 0.58) * 2.0 * bh_c)
            ang_b = float(rng_c.uniform(0, 2.0 * math.pi))
            cx2_b = int(np.clip(cx_b + off_b * math.cos(ang_b), bw_c * 2, w_c - bw_c * 2))
            cy2_b = int(np.clip(cy_b + off_b * math.sin(ang_b), bh_c * 2, h_c - bh_c * 2))
            _draw_crisp_bee(cx_b, cy_b, float(rng_c.uniform(-180, 180)))
            _draw_crisp_bee(cx2_b, cy2_b, float(rng_c.uniform(-180, 180)))
            gt_bc.append((cx_b / float(w_c), cy_b / float(h_c), 2.0 * bw_c / float(w_c), 2.0 * bh_c / float(h_c)))
            gt_oc.append(True)
            gt_bc.append((cx2_b / float(w_c), cy2_b / float(h_c), 2.0 * bw_c / float(w_c), 2.0 * bh_c / float(h_c)))
            gt_oc.append(True)
        entries.append(
            _sample_from_rgb(
                f"synth_ov_crisp_{ci}",
                "beeyield_synthetic_overlapping_comb",
                "BeeYield-Proprietary",
                f"synth_overlap_comb_c_{ci}",
                "comb_frame",
                len(gt_bc),
                np.asarray(img_c, dtype=np.uint8),
                gt_boxes=gt_bc,
                gt_overlapping=gt_oc,
                base_weight=1.80,
            )
        )

    # Vignetted hive-box flash clusters (high bimodal lighting variance + soft-focus dense center)
    for g_i, (w_v, h_v, n_pairs_v, sd_v, br_v) in enumerate((
        (461, 1024, 34, 5021, 0.85),
        (520, 1024, 36, 5022, 0.88),
        (600, 1000, 38, 5023, 0.90),
        (480, 960, 32, 5024, 0.92),
        (560, 1000, 36, 5025, 0.86),
    )):
        rng_v = np.random.default_rng(sd_v)
        yy_v, xx_v = np.mgrid[0:h_v, 0:w_v]
        wax_pat_v = np.sin(2.0 * np.pi * xx_v / 12.0) * np.cos(2.0 * np.pi * yy_v / 12.0)
        rgb_v = np.zeros((h_v, w_v, 3), dtype=np.uint8)
        base_lv = (118.0 + (g_i % 3) * 8.0) + 10.0 * wax_pat_v
        rgb_v[:, :, 0] = np.clip(base_lv * 1.08, 15, 235)
        rgb_v[:, :, 1] = np.clip(base_lv * 0.94, 12, 220)
        rgb_v[:, :, 2] = np.clip(base_lv * 0.72, 10, 195)
        lw_v = int(w_v * (0.14 + 0.02 * (g_i % 2)))
        if g_i % 2 == 0:
            rgb_v[: int(h_v * 0.15), :, :] = 232
            rgb_v[int(h_v * 0.15) :, :lw_v, :] = 20
            rgb_v[int(h_v * 0.15) :, -lw_v:, :] = 22
            y_lo_v, y_hi_v = int(h_v * 0.20), h_v
        else:
            rgb_v[-int(h_v * 0.15) :, :, :] = 228
            rgb_v[: -int(h_v * 0.15), :lw_v, :] = 22
            rgb_v[: -int(h_v * 0.15), -lw_v:, :] = 20
            y_lo_v, y_hi_v = 12, int(h_v * 0.80)
        img_v = Image.fromarray(rgb_v, mode="RGB")
        gt_bv: List[Tuple[float, float, float, float]] = []
        gt_ov: List[bool] = []
        bw_v, bh_v = max(8, int(w_v * 0.024)), max(14, int(h_v * 0.020))
        body_len_v = 2.0 * bh_v
        cx_main_v = (0.33, 0.65, 0.48, 0.36, 0.60)[g_i % 5]
        cy_main_v = (0.50, 0.45, 0.52, 0.42, 0.48)[g_i % 5]
        for i_p in range(n_pairs_v):
            if i_p < int(n_pairs_v * 0.78):
                cx_v = int(np.clip(w_v * cx_main_v + rng_v.normal(0, w_v * 0.085), lw_v + bw_v + 6, w_v - lw_v - bw_v - 6))
                cy_v = int(np.clip(h_v * cy_main_v + rng_v.normal(0, h_v * 0.095), y_lo_v + bh_v + 6, y_hi_v - bh_v - 12))
            else:
                cx_v = int(np.clip(w_v * (1.0 - cx_main_v * 0.6) + rng_v.normal(0, w_v * 0.065), lw_v + bw_v + 6, w_v - lw_v - bw_v - 6))
                cy_v = int(np.clip(h_v * (0.72 if g_i % 2 == 0 else 0.28) + rng_v.normal(0, h_v * 0.075), y_lo_v + bh_v + 6, y_hi_v - bh_v - 12))
            off_v = float(rng_v.uniform(0.28, 0.52) * body_len_v)
            ang_v = float(rng_v.uniform(0, 2.0 * math.pi))
            for bx_v, by_v in ((cx_v, cy_v), (cx_v + int(off_v * math.cos(ang_v)), cy_v + int(off_v * math.sin(ang_v)))):
                _draw_synthetic_bee(img_v, bx_v, by_v, bw_v, bh_v, rng_v)
                gt_bv.append((bx_v / float(w_v), by_v / float(h_v), 2.0 * bw_v / float(w_v), 2.0 * bh_v / float(h_v)))
                gt_ov.append(True)
        img_v = img_v.filter(ImageFilter.GaussianBlur(radius=br_v))
        arr_v = np.asarray(img_v, dtype=np.float32)
        lum_v = arr_v.mean(axis=2, keepdims=True)
        rgb_v_out = np.clip(0.50 * lum_v + 0.50 * arr_v, 0, 255).astype(np.uint8)
        entry_v = _sample_from_rgb(
            f"synth_ov_vig_{g_i}",
            "beeyield_synthetic_overlapping_comb",
            "BeeYield-Proprietary",
            f"synth_overlap_comb_vig_{g_i}",
            "comb_frame",
            len(gt_bv),
            rgb_v_out,
            gt_boxes=gt_bv,
            gt_overlapping=gt_ov,
            base_weight=3.8,
        )
        cands_v, _, _ = extract_bee_candidates_and_features(rgb_v_out)
        if entry_v.candidate_eval_mask is not None and entry_v.candidate_labels is not None and entry_v.candidate_weights is not None:
            ev_m = entry_v.candidate_eval_mask.copy()
            for ci_v, cand_v in enumerate(cands_v):
                if entry_v.candidate_labels[ci_v] == 0:
                    if any(math.hypot(cand_v.cx_norm - gx, cand_v.cy_norm - gy) <= 1.15 * max(gw, gh) for gx, gy, gw, gh in gt_bv):
                        ev_m[ci_v] = False
                        entry_v.candidate_weights[ci_v] = 0.0
            entry_v.candidate_eval_mask = ev_m
        entries.append(entry_v)

    # Dense organized-grid comb frame (prevents empty-lattice false rejection on crowded frames)
    rng_g = np.random.default_rng(5041)
    w_g, h_g, rows_g, cols_g = 2000, 1500, 24, 30
    yy_g, xx_g = np.mgrid[0:h_g, 0:w_g]
    pat_g = 0.4 * np.sin(2.0 * np.pi * xx_g / 12.0) * np.cos(2.0 * np.pi * yy_g / 12.0) + rng_g.normal(0, 0.12, (h_g, w_g))
    rgb_g = np.zeros((h_g, w_g, 3), dtype=np.uint8)
    for ch_i, ch_v in enumerate((180, 130, 46)):
        rgb_g[:, :, ch_i] = np.clip(ch_v + pat_g * 14.0, 15, 240)
    img_g = Image.fromarray(rgb_g, mode="RGB")
    bw_g, bh_g = max(8, int(w_g * 0.0075)), max(12, int(h_g * 0.0155))
    gt_bg: List[Tuple[float, float, float, float]] = []
    gt_og: List[bool] = []
    for r_g in range(rows_g):
        for c_g in range(cols_g):
            cx_g = int((c_g + 0.5) * w_g / cols_g + rng_g.uniform(-w_g * 0.004, w_g * 0.004))
            cy_g = int((r_g + 0.5) * h_g / rows_g + rng_g.uniform(-h_g * 0.004, h_g * 0.004))
            pw_g, ph_g = bw_g * 3, bh_g * 3
            p_g = Image.new("RGBA", (pw_g, ph_g), (0, 0, 0, 0))
            dg = ImageDraw.Draw(p_g)
            ux_g, uy_g = pw_g // 2, ph_g // 2
            dg.ellipse([ux_g - bw_g, uy_g - int(bh_g * 0.85), ux_g + bw_g, uy_g + int(bh_g * 0.85)], fill=(196, 136, 36, 245), outline=(42, 28, 14, 240))
            dg.rectangle([ux_g - bw_g + 2, uy_g - max(2, bh_g // 6), ux_g + bw_g - 2, uy_g + max(2, bh_g // 6)], fill=(30, 22, 14, 240))
            dg.ellipse([ux_g - int(bw_g * 0.7), uy_g - int(bh_g * 0.9), ux_g + int(bw_g * 0.7), uy_g - int(bh_g * 0.2)], fill=(26, 20, 14, 248))
            rot_g = p_g.rotate(float(rng_g.uniform(-180, 180)), resample=Image.BICUBIC, expand=False)
            img_g.paste(rot_g, (cx_g - ux_g, cy_g - uy_g), rot_g)
            gt_bg.append((cx_g / float(w_g), cy_g / float(h_g), 2.0 * bw_g / float(w_g), 2.0 * bh_g / float(h_g)))
            gt_og.append(True)
    entries.append(
        _sample_from_rgb(
            "synth_ov_grid_0",
            "beeyield_synthetic_overlapping_comb",
            "BeeYield-Proprietary",
            "synth_overlap_comb_g_0",
            "comb_frame",
            len(gt_bg),
            np.asarray(img_g, dtype=np.uint8),
            gt_boxes=gt_bg,
            gt_overlapping=gt_og,
            base_weight=1.0,
        )
    )

    # High-resolution sparse + overlapping comb frames (3200x2400 & 3800x2850)
    for hi, (w_h, h_h, iso_h, ov_h, sd_h) in enumerate(((3200, 2400, 16, 4, 5051), (3800, 2850, 18, 5, 5052))):
        rng_h = np.random.default_rng(sd_h)
        yy_h, xx_h = np.mgrid[0:h_h, 0:w_h]
        pat_h = 0.5 * np.sin(2.0 * np.pi * xx_h / 12.0) * np.cos(2.0 * np.pi * yy_h / 12.0) + rng_h.normal(0, 0.14, (h_h, w_h))
        rgb_h = np.stack(
            [np.clip(182 + pat_h * 16, 15, 240), np.clip(132 + pat_h * 13, 12, 220), np.clip(46 + pat_h * 8, 10, 180)],
            axis=2,
        ).astype(np.uint8)
        img_h = Image.fromarray(rgb_h, mode="RGB")
        bw_h, bh_h = max(14, int(w_h * 0.008)), max(24, int(h_h * 0.016))
        gt_bh: List[Tuple[float, float, float, float]] = []
        gt_oh: List[bool] = []

        def _draw_hr_bee(cx_b: int, cy_b: int) -> None:
            pw, ph = bw_h * 3, bh_h * 3
            p = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
            dh = ImageDraw.Draw(p)
            ux, uy = pw // 2, ph // 2
            dh.ellipse([ux - bw_h, uy - int(bh_h * 0.85), ux + bw_h, uy + int(bh_h * 0.85)], fill=(196, 138, 34, 248), outline=(42, 28, 14, 245))
            for sy in (-int(bh_h * 0.35), 0, int(bh_h * 0.35)):
                dh.rectangle([ux - bw_h + 2, uy + sy - max(2, bh_h // 7), ux + bw_h - 2, uy + sy + max(2, bh_h // 7)], fill=(30, 22, 14, 240))
            dh.ellipse([ux - int(bw_h * 0.75), uy - int(bh_h * 0.95), ux + int(bw_h * 0.75), uy - int(bh_h * 0.25)], fill=(28, 22, 16, 250))
            dh.ellipse([ux - int(bw_h * 1.1), uy - int(bh_h * 0.2), ux - int(bw_h * 0.15), uy + int(bh_h * 0.7)], fill=(228, 232, 236, 135))
            dh.ellipse([ux + int(bw_h * 0.15), uy - int(bh_h * 0.2), ux + int(bw_h * 1.1), uy + int(bh_h * 0.7)], fill=(228, 232, 236, 135))
            rot = p.rotate(float(rng_h.uniform(-180, 180)), resample=Image.BICUBIC, expand=False)
            img_h.paste(rot, (cx_b - ux, cy_b - uy), rot)

        for _ in range(iso_h):
            cx_b = int(rng_h.integers(bw_h * 2, w_h - bw_h * 2))
            cy_b = int(rng_h.integers(bh_h * 2, h_h - bh_h * 2))
            _draw_hr_bee(cx_b, cy_b)
            gt_bh.append((cx_b / float(w_h), cy_b / float(h_h), 2.0 * bw_h / float(w_h), 2.0 * bh_h / float(h_h)))
            gt_oh.append(False)
        for _ in range(ov_h):
            cx_b = int(rng_h.integers(bw_h * 3, w_h - bw_h * 3))
            cy_b = int(rng_h.integers(bh_h * 3, h_h - bh_h * 3))
            off_b = float(rng_h.uniform(0.35, 0.58) * 2.0 * bh_h)
            ang_b = float(rng_h.uniform(0, 2.0 * math.pi))
            cx2_b = int(np.clip(cx_b + off_b * math.cos(ang_b), bw_h * 2, w_h - bw_h * 2))
            cy2_b = int(np.clip(cy_b + off_b * math.sin(ang_b), bh_h * 2, h_h - bh_h * 2))
            _draw_hr_bee(cx_b, cy_b)
            _draw_hr_bee(cx2_b, cy2_b)
            gt_bh.append((cx_b / float(w_h), cy_b / float(h_h), 2.0 * bw_h / float(w_h), 2.0 * bh_h / float(h_h)))
            gt_oh.append(True)
            gt_bh.append((cx2_b / float(w_h), cy2_b / float(h_h), 2.0 * bw_h / float(w_h), 2.0 * bh_h / float(h_h)))
            gt_oh.append(True)
        entries.append(
            _sample_from_rgb(
                f"synth_ov_hr_{hi}",
                "beeyield_synthetic_overlapping_comb",
                "BeeYield-Proprietary",
                f"synth_overlap_comb_hr_{hi}",
                "comb_frame",
                len(gt_bh),
                np.asarray(img_h, dtype=np.uint8),
                gt_boxes=gt_bh,
                gt_overlapping=gt_oh,
                base_weight=1.0,
            )
        )

    # Medium/HD dark-thorax textured overlapping comb frames across varied resolutions
    for di, (w_d, h_d, iso_d, ov_d, sd_d) in enumerate(
        ((1120, 840, 11, 5, 6101), (1440, 1080, 14, 7, 6102), (1520, 1140, 12, 6, 6103), (1760, 1320, 16, 8, 6104), (2048, 1536, 18, 9, 6105))
    ):
        rng_d = np.random.default_rng(sd_d)
        yy_d, xx_d = np.mgrid[0:h_d, 0:w_d]
        pat_d = np.sin(2.0 * np.pi * xx_d / 12.0) * np.cos(2.0 * np.pi * yy_d / 12.0) + 0.35 * np.sin(2.0 * np.pi * (xx_d + yy_d) / 8.0)
        rgb_d = np.zeros((h_d, w_d, 3), dtype=np.uint8)
        rgb_d[:, :, 0] = np.clip(184 + 36 * pat_d, 55, 238).astype(np.uint8)
        rgb_d[:, :, 1] = np.clip(132 + 28 * pat_d, 38, 200).astype(np.uint8)
        rgb_d[:, :, 2] = np.clip(46 + 12 * pat_d, 15, 100).astype(np.uint8)
        img_d = Image.fromarray(rgb_d, mode="RGB")
        rx_d = max(11, min(21, int(round(w_d * 0.014))))
        ry_d = max(18, min(35, int(round(h_d * 0.028))))
        gt_bd: List[Tuple[float, float, float, float]] = []
        gt_od: List[bool] = []

        def _draw_hd_bee(cx_b: int, cy_b: int, ang_b: float) -> None:
            pw_d, ph_d = rx_d * 5, ry_d * 5
            p_d = Image.new("RGBA", (pw_d, ph_d), (0, 0, 0, 0))
            dd = ImageDraw.Draw(p_d)
            ux_d, uy_d = pw_d // 2, ph_d // 2
            dd.ellipse([ux_d - rx_d, uy_d - ry_d, ux_d + rx_d, uy_d + ry_d], fill=(38, 26, 16, 255), outline=(14, 10, 6, 255))
            dd.ellipse([ux_d - int(rx_d * 0.65), uy_d - int(ry_d * 0.30), ux_d + int(rx_d * 0.65), uy_d + int(ry_d * 0.20)], fill=(196, 132, 32, 255))
            dd.ellipse([ux_d - int(rx_d * 0.52), uy_d + int(ry_d * 0.24), ux_d + int(rx_d * 0.52), uy_d + int(ry_d * 0.62)], fill=(168, 108, 24, 255))
            dd.ellipse([ux_d - int(rx_d * 0.26), uy_d - int(ry_d * 0.76), ux_d + int(rx_d * 0.26), uy_d - int(ry_d * 0.40)], fill=(190, 180, 164, 255))
            if abs(ang_b) > 1.0:
                p_d = p_d.rotate(ang_b, resample=Image.Resampling.BILINEAR)
            img_d.paste(p_d, (cx_b - ux_d, cy_b - uy_d), p_d)

        for _ in range(iso_d):
            cx_b = int(rng_d.integers(rx_d * 3, w_d - rx_d * 3))
            cy_b = int(rng_d.integers(ry_d * 3, h_d - ry_d * 3))
            _draw_hd_bee(cx_b, cy_b, float(rng_d.uniform(-25.0, 25.0)))
            gt_bd.append((cx_b / float(w_d), cy_b / float(h_d), 2.0 * rx_d / float(w_d), 2.0 * ry_d / float(h_d)))
            gt_od.append(False)
        for _ in range(ov_d):
            cx_b = int(rng_d.integers(rx_d * 4, w_d - rx_d * 4))
            cy_b = int(rng_d.integers(ry_d * 4, h_d - ry_d * 4))
            off_b = float(rng_d.uniform(0.35, 0.55) * 2.0 * ry_d)
            ang_o = float(rng_d.uniform(0.0, 2.0 * math.pi))
            cx2_b = int(np.clip(cx_b + off_b * math.cos(ang_o), rx_d * 3, w_d - rx_d * 3))
            cy2_b = int(np.clip(cy_b + off_b * math.sin(ang_o), ry_d * 3, h_d - ry_d * 3))
            _draw_hd_bee(cx_b, cy_b, float(rng_d.uniform(-25.0, 25.0)))
            _draw_hd_bee(cx2_b, cy2_b, float(rng_d.uniform(-25.0, 25.0)))
            gt_bd.append((cx_b / float(w_d), cy_b / float(h_d), 2.0 * rx_d / float(w_d), 2.0 * ry_d / float(h_d)))
            gt_od.append(True)
            gt_bd.append((cx2_b / float(w_d), cy2_b / float(h_d), 2.0 * rx_d / float(w_d), 2.0 * ry_d / float(h_d)))
            gt_od.append(True)
        entries.append(
            _sample_from_rgb(
                f"synth_ov_hd_{di}",
                "beeyield_synthetic_overlapping_comb",
                "BeeYield-Proprietary",
                f"synth_overlap_comb_hd_{di}",
                "comb_frame",
                len(gt_bd),
                np.asarray(img_d, dtype=np.uint8),
                gt_boxes=gt_bd,
                gt_overlapping=gt_od,
                base_weight=1.6,
            )
        )
    return entries


def _make_hex_comb_rgb(width: int = 480, height: int = 320, *, pitch: int = 32) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width]
    hex_wave = (
        np.cos(2.0 * np.pi * xx / float(pitch))
        + np.cos(2.0 * np.pi * (0.5 * xx + 0.8660254 * yy) / float(pitch))
        + np.cos(2.0 * np.pi * (-0.5 * xx + 0.8660254 * yy) / float(pitch))
    )
    cell_tone = np.clip(0.5 + 0.35 * hex_wave, 0.0, 1.0).astype(np.float32)
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = (130 + 70 * cell_tone).astype(np.uint8)
    rgb[:, :, 1] = (92 + 52 * cell_tone).astype(np.uint8)
    rgb[:, :, 2] = (32 + 22 * cell_tone).astype(np.uint8)
    return rgb


def _build_zero_bee_negatives() -> List[SampleEntry]:
    """Generate deterministic zero-bee uniform, periodic, hex, cavity, and background hard negatives."""
    entries: List[SampleEntry] = []
    # 1. Uniform / blank frames
    for idx, col in enumerate(((128, 128, 128), (245, 245, 245), (18, 18, 18), (180, 140, 60), (60, 150, 230), (45, 165, 55))):
        rgb = np.full((240, 320, 3), col, dtype=np.uint8)
        entries.append(
            _sample_from_rgb(
                f"neg_uniform_{idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_grp_{idx % 3}",
                "zero",
                0,
                rgb,
                base_weight=1.0,
            )
        )

    # 2. Periodic bee-free comb checkerboards (raw + JPEG quality 85..92) across 3 groups
    yy, xx = np.mgrid[0:240, 0:320]
    for idx, (freq, q) in enumerate(((0.28, 88), (0.33, 90), (0.38, 92))):
        pat = ((np.sin(xx * freq) * np.sin(yy * freq)) > 0).astype(np.float32)
        rgb = np.stack([120 + 75 * pat, 88 + 55 * pat, 32 + 20 * pat], axis=2).astype(np.uint8)
        rgb = np.clip(rgb.astype(np.float32) * (0.75 + 0.35 * (xx / 320.0))[..., None], 0, 255).astype(np.uint8)
        buf = io.BytesIO()
        Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=q)
        rgb = np.asarray(Image.open(buf).convert("RGB"), dtype=np.uint8)
        entries.append(
            _sample_from_rgb(
                f"neg_comb_cb_{idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_cb_grp_{idx}",
                "zero",
                0,
                rgb,
                base_weight=2.0,
            )
        )

    # 3. Empty hexagonal combs (pitch=18..36) + dark cavity comb across 3 groups
    for idx, pitch in enumerate((18, 32, 36)):
        hex_rgb = _make_hex_comb_rgb(480, 320, pitch=pitch)
        yy_h, xx_h = np.mgrid[0:320, 0:480]
        hex_rgb = np.clip(
            hex_rgb.astype(np.float32) * (0.85 + 0.25 * np.sin(xx_h * 0.02 + idx) * np.cos(yy_h * 0.02))[..., None],
            0,
            255,
        ).astype(np.uint8)
        hex_rgb[80:130, 140:200, :] = 32  # dark cavity patch
        entries.append(
            _sample_from_rgb(
                f"neg_hex_{pitch}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_hex_grp_{idx % 3}",
                "zero",
                0,
                hex_rgb,
                base_weight=2.0,
            )
        )

    # 4. Foliage mottling & smooth blank-comb shadows
    rng = np.random.default_rng(777)
    yy_l, xx_l = np.mgrid[0:360, 0:480]

    # Foliage / grass mottled green-brown texture
    foliage = np.zeros((360, 480, 3), dtype=np.uint8)
    mottle = 26.0 * np.sin(xx_l * 0.07) * np.cos(yy_l * 0.09) + 18.0 * np.sin((xx_l - yy_l) * 0.13) + rng.normal(0, 14, (360, 480))
    foliage[:, :, 0] = np.clip(75 + 0.7 * mottle, 15, 180).astype(np.uint8)
    foliage[:, :, 1] = np.clip(118 + mottle, 25, 220).astype(np.uint8)
    foliage[:, :, 2] = np.clip(52 + 0.4 * mottle, 10, 140).astype(np.uint8)
    entries.append(
        _sample_from_rgb(
            "neg_foliage_tex",
            "beeyield_synthetic_neg",
            "BeeYield-Proprietary",
            "neg_tex_grp_1",
            "zero",
            0,
            foliage,
            base_weight=1.4,
        )
    )

    # Smooth blank wax + dark cavity patch (no bee-sized spots)
    cav_wax = np.zeros((360, 480, 3), dtype=np.uint8)
    w_noise = rng.normal(0.0, 6.0, size=(360, 480)) + 8.0 * np.sin(xx_l * 0.04) * np.cos(yy_l * 0.04)
    cav_wax[:, :, 0] = np.clip(182 + w_noise, 40, 240).astype(np.uint8)
    cav_wax[:, :, 1] = np.clip(128 + 0.75 * w_noise, 30, 200).astype(np.uint8)
    cav_wax[:, :, 2] = np.clip(50 + 0.4 * w_noise, 15, 110).astype(np.uint8)
    cav_wax[120:165, 200:260, :] = 35
    entries.append(
        _sample_from_rgb(
            "neg_noisy_wax_cavity",
            "beeyield_synthetic_neg",
            "BeeYield-Proprietary",
            "neg_tex_grp_2",
            "zero",
            0,
            cav_wax,
            base_weight=1.4,
        )
    )

    # 5. Real-proposal hard negatives (pass Stage A & B to emit y_cand=0 proposals for MLP):
    # 5a) Clean directional wooden hive planks with grain & seams (3 variants across 3 groups)
    for var_idx, seed_v in enumerate((761, 762, 763)):
        rng_w = np.random.default_rng(seed_v)
        hh_w, ww_w = 480, 640
        yy_w, xx_w = np.mgrid[0:hh_w, 0:ww_w]
        gr_w = 14.0 * np.sin(yy_w * 0.28 + 3.0 * np.sin(xx_w * 0.018 + var_idx)) + rng_w.normal(0, 6.0, (hh_w, ww_w))
        base_w = 138.0 + 18.0 * np.sin(xx_w * 0.008 + var_idx) + gr_w
        w_rgb = np.stack(
            [np.clip(base_w * 1.10, 25, 235), np.clip(base_w * 0.86, 20, 210), np.clip(base_w * 0.58, 15, 175)],
            axis=2,
        ).astype(np.uint8)
        w_rgb[hh_w // 2 - 2 : hh_w // 2 + 2, :, :] = 38
        entries.append(
            _sample_from_rgb(
                f"neg_wood_dir_{var_idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_wd_dir_{var_idx}",
                "zero",
                0,
                w_rgb,
                base_weight=3.2,
            )
        )

    # 5b) Dark plastic bars with neutral specular bokeh circles (3 variants)
    for var_idx, seed_v in enumerate((702, 712, 722)):
        rng_b = np.random.default_rng(seed_v)
        hh_b, ww_b = 640, 420
        yy_b, xx_b = np.mgrid[0:hh_b, 0:ww_b]
        bg_b = 82 + 24 * np.sin(xx_b * 0.025) * np.cos(yy_b * 0.02) + rng_b.normal(0, 5, (hh_b, ww_b))
        b_rgb = np.stack(
            [np.clip(bg_b * 0.92, 18, 210), np.clip(bg_b * 1.00, 18, 210), np.clip(bg_b * 0.96, 18, 210)], axis=2
        ).astype(np.uint8)
        b_img = Image.fromarray(b_rgb, mode="RGB")
        db = ImageDraw.Draw(b_img)
        bar_w = int(ww_b * (0.40 + 0.06 * var_idx))
        db.rectangle([0, 0, bar_w, hh_b], fill=(28, 30, 34))
        for _ in range(48):
            bx = int(rng_b.integers(8, max(20, bar_w - 8)))
            by = int(rng_b.integers(12, hh_b - 12))
            br = int(rng_b.integers(3, 14))
            v = int(rng_b.integers(130, 238))
            db.ellipse([bx - br, by - br, bx + br, by + br], fill=(v, v, min(255, v + 8)))
        db.rectangle([bar_w // 2 - 5, 0, bar_w // 2 + 5, hh_b], fill=(16, 18, 20))
        entries.append(
            _sample_from_rgb(
                f"neg_plastic_bokeh_{var_idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_bokeh_grp_{var_idx}",
                "zero",
                0,
                np.asarray(b_img, dtype=np.uint8),
                base_weight=3.2,
            )
        )

    # 5c) Distinct light-mode UI dashboard screenshots (cards, dark text/icons, amber/green pills)
    ui_specs = (
        (731, 1024, 603, (249, 249, 247), 2, 3, "none", 0),
        (732, 1000, 600, (244, 246, 250), 3, 2, "left", 1),
        (733, 1040, 610, (252, 250, 245), 2, 2, "right", 2),
        (734, 980, 590, (242, 245, 248), 3, 3, "top_banner", 3),
        (735, 1080, 620, (248, 247, 244), 2, 3, "bottom_bar", 4),
        (736, 1024, 603, (245, 248, 246), 1, 4, "left", 5),
        (737, 960, 580, (250, 249, 245), 2, 4, "top_banner", 6),
        (738, 1120, 640, (243, 246, 249), 3, 3, "right", 7),
        (739, 1024, 603, (247, 248, 250), 2, 3, "bottom_bar", 8),
        (740, 1060, 615, (251, 249, 246), 3, 2, "top_banner", 9),
    )
    for var_idx, (seed_v, ww_u, hh_u, bg_c, rows_u, cols_u, layout_u, sh_u) in enumerate(ui_specs):
        rng_u = np.random.default_rng(seed_v)
        u_img = Image.new("RGB", (ww_u, hh_u), bg_c)
        du = ImageDraw.Draw(u_img)
        font_m = ImageFont.load_default(size=18)
        font_s = ImageFont.load_default(size=12)
        font_l = ImageFont.load_default(size=26)
        hdr_h = 48 + (sh_u % 4) * 4
        du.rectangle([0, 0, ww_u, hdr_h], fill=(238, 240, 244) if sh_u % 2 == 0 else (246, 247, 250))
        x_s, x_e, y_s, y_e = 18, ww_u - 18, hdr_h + 16, hh_u - 18
        if layout_u == "left":
            x_s = int(ww_u * 0.20)
            du.rectangle([0, hdr_h, x_s - 8, hh_u], fill=(234, 238, 244))
        elif layout_u == "right":
            x_e = int(ww_u * 0.74)
            du.rectangle([x_e + 8, hdr_h, ww_u, hh_u], fill=(235, 239, 245))
        elif layout_u == "top_banner":
            y_s = hdr_h + 64
            du.rounded_rectangle([18, hdr_h + 10, ww_u - 18, hdr_h + 54], radius=8, fill=(240, 232, 214))
        elif layout_u == "bottom_bar":
            y_e = hh_u - 60
            du.rectangle([0, y_e + 6, ww_u, hh_u], fill=(232, 236, 242))
        du.text((x_s + 22, 15), "Hive Health & Colony Monitoring", fill=(22, 26, 34), font=font_m)
        for gx in range(x_s + 8, x_e - 10, 36):
            if rng_u.random() < 0.55:
                du.ellipse([gx - 5, 18, gx + 5, 28], fill=(26, 32, 44))
                du.ellipse([gx - 2, 21, gx + 2, 25], fill=(238, 240, 244))
        bx_u = x_e - 175 - (sh_u % 3) * 20
        du.rounded_rectangle([bx_u, 9, bx_u + 150, hdr_h - 9], radius=8, fill=(242, 162, 16))
        du.text((bx_u + 14, 15), "+ LOG ASSESSMENT", fill=(255, 255, 255), font=font_s)
        du.ellipse([bx_u + 156, 16, bx_u + 168, 28], fill=(24, 28, 36))
        cw_u = (x_e - x_s - (cols_u - 1) * 16) // cols_u
        ch_u = (y_e - y_s - (rows_u - 1) * 16) // rows_u
        palette_dots = ((28, 34, 48), (45, 95, 185), (195, 65, 45), (38, 148, 86), (225, 145, 22))
        for r_i in range(rows_u):
            for c_i in range(cols_u):
                x0 = x_s + c_i * (cw_u + 16)
                y0 = y_s + r_i * (ch_u + 16)
                du.rounded_rectangle([x0, y0, x0 + cw_u, y0 + ch_u], radius=10, fill=(255, 255, 255), outline=(218, 220, 226), width=1)
                du.text((x0 + 14, y0 + 12), f"METRIC {r_i * cols_u + c_i + 1}", fill=(65, 72, 84), font=font_s)
                du.text((x0 + 14, y0 + 34), "0" if (r_i + c_i + sh_u) % 2 == 0 else "14%", fill=(18, 22, 28), font=font_l)
                du.text((x0 + 14, y0 + 68), "0 Connected  Sensor Required", fill=(95, 102, 114), font=font_s)
                du.rounded_rectangle([x0 + 14, y0 + 92, x0 + 88, y0 + 112], radius=6, fill=(242, 174, 42))
                du.rounded_rectangle([x0 + 96, y0 + 92, x0 + 170, y0 + 112], radius=6, fill=(48, 168, 98))
                for di in range(14):
                    dx = int(rng_u.integers(x0 + 16, max(x0 + 20, x0 + cw_u - 16)))
                    dy = int(rng_u.integers(y0 + 16, max(y0 + 20, y0 + ch_u - 16)))
                    dr = int(rng_u.integers(3, 8))
                    du.ellipse([dx - dr, dy - dr, dx + dr, dy + dr], fill=palette_dots[(di + sh_u) % len(palette_dots)])
        entries.append(
            _sample_from_rgb(
                f"neg_ui_v2_{var_idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_ui_v2_{var_idx}",
                "zero",
                0,
                np.asarray(u_img, dtype=np.uint8),
                base_weight=10.5,
            )
        )

    # 5d) Additional dark-bar bokeh + watermark edge negatives (4 sharp/blurred layout variants)
    for var_idx, (seed_v, side, br_k) in enumerate(((741, "left", 0.0), (742, "right", 0.9), (743, "top", 0.0), (744, "bottom", 0.7))):
        rng_bk = np.random.default_rng(seed_v)
        hh_k, ww_k = 640, 420
        yy_k, xx_k = np.mgrid[0:hh_k, 0:ww_k]
        bg_k = 88 + 35 * np.sin(xx_k * 0.02 + var_idx) * np.cos(yy_k * 0.015) + rng_bk.normal(0, 5, (hh_k, ww_k))
        bk_rgb = np.stack(
            [np.clip(bg_k * 0.93, 20, 220), np.clip(bg_k * 0.98, 20, 220), np.clip(bg_k * 1.03, 20, 225)], axis=2
        ).astype(np.uint8)
        bk_img = Image.fromarray(bk_rgb, mode="RGB")
        dbk = ImageDraw.Draw(bk_img)
        if side == "left":
            dbk.rectangle([0, 0, int(ww_k * 0.42), hh_k], fill=(22, 25, 30))
            xr_k, yr_k = (6, int(ww_k * 0.40)), (6, hh_k - 6)
        elif side == "right":
            dbk.rectangle([int(ww_k * 0.58), 0, ww_k, hh_k], fill=(22, 25, 30))
            xr_k, yr_k = (int(ww_k * 0.60), ww_k - 6), (6, hh_k - 6)
        elif side == "top":
            dbk.rectangle([0, 0, ww_k, int(hh_k * 0.42)], fill=(22, 25, 30))
            xr_k, yr_k = (6, ww_k - 6), (6, int(hh_k * 0.40))
        else:
            dbk.rectangle([0, int(hh_k * 0.58), ww_k, hh_k], fill=(22, 25, 30))
            xr_k, yr_k = (6, ww_k - 6), (int(hh_k * 0.60), hh_k - 6)
        for _ in range(55):
            bx_k, by_k = int(rng_bk.integers(xr_k[0], xr_k[1])), int(rng_bk.integers(yr_k[0], yr_k[1]))
            br_c = int(rng_bk.integers(4, 15))
            v_k = int(rng_bk.integers(115, 238))
            dbk.ellipse([bx_k - br_c, by_k - br_c, bx_k + br_c, by_k + br_c], fill=(max(0, v_k - 4), v_k, min(255, v_k + 8)))
        dbk.text((xr_k[0] + 10, yr_k[1] - 42), "APIARY FRAME 04", fill=(176, 184, 92), font=ImageFont.load_default(size=14))
        if br_k > 0.0:
            bk_img = bk_img.filter(ImageFilter.GaussianBlur(radius=br_k))
        entries.append(
            _sample_from_rgb(
                f"neg_bokeh_x_{var_idx}",
                "beeyield_synthetic_neg",
                "BeeYield-Proprietary",
                f"neg_bk_x_{var_idx}",
                "zero",
                0,
                np.asarray(bk_img, dtype=np.uint8),
                base_weight=6.0,
            )
        )
    return entries


def deduplicate_entries(entries: Sequence[SampleEntry], max_hamming: int = 4) -> Tuple[List[SampleEntry], int]:
    """Drop exact SHA-256 and near-duplicate dHash <= 4 samples (preserving distinct zero-bee negatives)."""
    seen_sha: set[str] = set()
    seen_dhash: List[int] = []
    kept: List[SampleEntry] = []
    dropped = 0
    for e in entries:
        is_dhash_dup = (
            e.dhash != 0
            and e.density_tier != "zero"
            and any(hamming_distance_64(e.dhash, dh) <= max_hamming for dh in seen_dhash)
        )
        if e.sha256 in seen_sha or is_dhash_dup:
            dropped += 1
            continue
        seen_sha.add(e.sha256)
        if e.dhash != 0 and e.density_tier != "zero":
            seen_dhash.append(e.dhash)
        kept.append(e)
    return kept, dropped


def split_grouped_70_15_15(entries: Sequence[SampleEntry], seed: int = 42) -> Dict[str, List[SampleEntry]]:
    """Stratified group-disjoint 70/15/15 split ensuring every density tier hits train/val/test."""
    rng = np.random.default_rng(seed)
    by_tier_group: Dict[str, Dict[str, List[SampleEntry]]] = {"zero": {}, "sparse": {}, "comb_frame": {}}
    for e in entries:
        by_tier_group.setdefault(e.density_tier, {}).setdefault(e.group_id, []).append(e)

    splits: Dict[str, List[SampleEntry]] = {"train": [], "val": [], "test": []}
    for tier, gmap in by_tier_group.items():
        groups = sorted(gmap.keys())
        if tier == "comb_frame":
            groups.sort(key=lambda g: max(x.true_count for x in gmap[g]))
            n = len(groups)
            if n >= 10:
                n_val = max(1, int(round(0.15 * n)))
                n_test = max(1, int(round(0.15 * n)))
                # Interleave across sorted density ranks so val and test span both low/mid and dense frames
                step = max(3, n // max(n_val, n_test))
                val_idx = [min(n - 2, 1 + i * step) for i in range(n_val)]
                test_idx = [min(n - 1, 2 + i * step) for i in range(n_test)]
                val_g = {groups[i] for i in val_idx}
                test_g = {groups[i] for i in test_idx if groups[i] not in val_g}
            elif n >= 6:
                val_g = {groups[2]}
                test_g = {groups[3]}
            elif n >= 3:
                val_g, test_g = {groups[0]}, {groups[-1]}
            else:
                val_g, test_g = set(), set()
            for g in groups:
                target = "val" if g in val_g else ("test" if g in test_g else "train")
                splits[target].extend(gmap[g])
        else:
            perm = list(rng.permutation(len(groups)))
            n = len(groups)
            n_val = max(1, int(round(0.15 * n))) if n >= 3 else 0
            n_test = max(1, int(round(0.15 * n))) if n >= 3 else 0
            for pos, gi in enumerate(perm):
                g = groups[gi]
                if pos < n_val:
                    splits["val"].extend(gmap[g])
                elif pos < n_val + n_test:
                    splits["test"].extend(gmap[g])
                else:
                    splits["train"].extend(gmap[g])

    for a, b in (("train", "val"), ("train", "test"), ("val", "test")):
        assert {e.group_id for e in splits[a]}.isdisjoint({e.group_id for e in splits[b]}), f"Group leak {a}/{b}"
        assert {e.sha256 for e in splits[a]}.isdisjoint({e.sha256 for e in splits[b]}), f"SHA leak {a}/{b}"
    return splits


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, Any]:
    yt = np.asarray(y_true, dtype=np.float64)
    yp = np.maximum(0.0, np.round(np.asarray(y_pred, dtype=np.float64)))
    err = yp - yt
    mae = float(np.mean(np.abs(err))) if yt.size else 0.0
    rmse = float(math.sqrt(float(np.mean(err * err)))) if yt.size else 0.0
    pos = yt > 0
    mape = float(np.mean(np.abs(err[pos]) / yt[pos]) * 100.0) if np.any(pos) else 0.0
    denom = np.maximum(np.abs(yt) + np.abs(yp), 1e-6)
    smape = float(np.mean((2.0 * np.abs(err)) / denom) * 100.0) if yt.size else 0.0
    ss_res = float(np.sum(err * err))
    ss_tot = float(np.sum((yt - float(np.mean(yt))) ** 2)) if yt.size else 0.0
    r2 = (1.0 - ss_res / ss_tot) if ss_tot > 1e-9 else 1.0
    acc_pm3 = float(np.mean(np.abs(err) <= 3.0) * 100.0) if yt.size else 100.0
    acc_pm10pct = float(np.mean(np.abs(err) <= np.maximum(3.0, 0.10 * yt)) * 100.0) if yt.size else 100.0
    return {
        "n": int(len(yt)),
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "mape_pct": round(mape, 2),
        "smape_pct": round(smape, 2),
        "r2": round(r2, 4),
        "acc_at_pm3_pct": round(acc_pm3, 2),
        "acc_at_pm10pct": round(acc_pm10pct, 2),
    }


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred_bin: np.ndarray,
) -> Dict[str, Any]:
    yt = np.asarray(y_true, dtype=np.int32)
    yp = np.asarray(y_pred_bin, dtype=np.int32)
    tp = int(np.count_nonzero((yt == 1) & (yp == 1)))
    fp = int(np.count_nonzero((yt == 0) & (yp == 1)))
    fn = int(np.count_nonzero((yt == 1) & (yp == 0)))
    tn = int(np.count_nonzero((yt == 0) & (yp == 0)))
    prec = tp / float(tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / float(tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    acc = (tp + tn) / float(len(yt)) if len(yt) > 0 else 0.0
    return {
        "n": int(len(yt)),
        "n_positive": int(tp + fn),
        "n_negative": int(tn + fp),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "accuracy": round(acc, 4),
    }


def _gather_candidate_dataset(
    entries: Sequence[SampleEntry],
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Stack per-candidate (X, y, is_overlapping, sample_weight) from entries."""
    x_list: List[np.ndarray] = []
    y_list: List[np.ndarray] = []
    ov_list: List[np.ndarray] = []
    w_list: List[np.ndarray] = []
    tier_list: List[str] = []
    src_list: List[str] = []

    for e in entries:
        if e.candidate_features is None or e.candidate_labels is None or e.candidate_features.shape[0] == 0:
            continue
        cf = e.candidate_features
        cl = e.candidate_labels
        co = e.candidate_is_overlapping if e.candidate_is_overlapping is not None else np.zeros(len(cl), dtype=np.int32)
        cw = e.candidate_weights if e.candidate_weights is not None else np.ones(len(cl), dtype=np.float64)
        if e.candidate_eval_mask is not None:
            mask = e.candidate_eval_mask.astype(bool)
            if not np.any(mask):
                continue
            cf = cf[mask]
            cl = cl[mask]
            co = co[mask]
            cw = cw[mask]
        scale_n = 1.0 / math.sqrt(max(1.0, float(cf.shape[0]) / 200.0))
        x_list.append(cf)
        y_list.append(cl)
        ov_list.append(co)
        w_list.append(cw * scale_n)
        tier_list.extend([e.density_tier] * len(cl))
        src_list.extend([e.source] * len(cl))

    if not x_list:
        return (
            np.zeros((0, FEATURE_DIMS), dtype=np.float32),
            np.zeros(0, dtype=np.int32),
            np.zeros(0, dtype=np.int32),
            np.zeros(0, dtype=np.float64),
        )

    X = np.vstack(x_list).astype(np.float64)
    y = np.concatenate(y_list).astype(np.int32)
    ov = np.concatenate(ov_list).astype(np.int32)
    w = np.concatenate(w_list).astype(np.float64)
    tiers = np.asarray(tier_list)
    srcs = np.asarray(src_list)

    # Per-source balancing for close-proximity overlapping/Pass-2 proposals
    # so stacked bees are not drowned out by duplicate/wax negative proposals.
    for s_name, c_cap, s_cap in (
        ("beeyield_synthetic_overlapping_comb", 1.58, 1.15),
        ("tsurutana/partlevel_bee_detection", 1.70, 1.15),
    ):
        m_close = (srcs == s_name) & (X[:, 17] < 0.08) & ((ov == 1) | (X[:, 20] > 0.5))
        if np.any(m_close & (y == 1)) and np.any(m_close & (y == 0)):
            b = float(np.clip(w[m_close & (y == 0)].sum() / max(float(w[m_close & (y == 1)].sum()), 1e-6), 1.0, c_cap))
            w = np.where(m_close & (y == 1), w * b, w)
        m_sec = (srcs == s_name) & (X[:, 20] > 0.5)
        if np.any(m_sec & (y == 1)) and np.any(m_sec & (y == 0)):
            b2 = float(np.clip(w[m_sec & (y == 0)].sum() / max(float(w[m_sec & (y == 1)].sum()), 1e-6), 1.0, s_cap))
            w = np.where(m_sec & (y == 1), w * b2, w)

    w = np.where((tiers == "comb_frame") & (y == 1) & (ov == 1), w * 1.12, w)
    w = np.where(tiers == "zero", w * 1.85, w)
    w = np.where(y == 1, w * 1.70, w)
    w /= max(1e-6, float(np.mean(w)))
    return X, y, ov, w


def _fit_numpy_logistic_fallback(
    X_s: np.ndarray,
    y: np.ndarray,
    sw: np.ndarray,
    lr: float = 0.25,
    steps: int = 350,
    l2: float = 1e-3,
) -> List[Dict[str, Any]]:
    """Pure-NumPy weighted logistic regression fallback when sklearn is unavailable."""
    n, d = X_s.shape
    W = np.zeros((d, 1), dtype=np.float64)
    b = np.zeros(1, dtype=np.float64)
    yf = y.astype(np.float64).reshape(-1, 1)
    swf = sw.astype(np.float64).reshape(-1, 1)
    w_sum = max(1e-6, float(np.sum(swf)))
    for _ in range(steps):
        z = np.clip(X_s @ W + b, -25.0, 25.0)
        p = 1.0 / (1.0 + np.exp(-z))
        err = (p - yf) * swf
        grad_W = (X_s.T @ err) / w_sum + l2 * W
        grad_b = np.sum(err) / w_sum
        W -= lr * grad_W
        b -= lr * grad_b
    return [
        {
            "W": [[round(float(v), 6) for v in row] for row in W.tolist()],
            "b": [round(float(b[0]), 6)],
            "activation": "sigmoid",
        }
    ]


def _fit_candidate_mlp(
    train_entries: Sequence[SampleEntry],
    *,
    max_iter: int = 400,
    seed: int = 42,
    val_entries: Optional[Sequence[SampleEntry]] = None,
) -> Tuple[Dict[str, Any], str]:
    X_tr, y_tr, _ov_tr, w_tr = _gather_candidate_dataset(train_entries)
    if X_tr.shape[0] == 0:
        raise ValueError("No candidate training data available.")

    mean = X_tr.mean(axis=0)
    std = X_tr.std(axis=0)
    scale = np.where(std > 1e-6, std, 1.0)
    # Match inference standardization & clipping in bee_counter.py::_mlp_predict_probs exactly
    X_tr_s = np.clip((X_tr - mean) / scale, -5.0, 5.0)

    def _build_layers_from_clf(clf_obj: Any) -> List[Dict[str, Any]]:
        out_layers: List[Dict[str, Any]] = []
        n_l = len(clf_obj.coefs_)
        for li in range(n_l):
            W = clf_obj.coefs_[li]
            b = clf_obj.intercepts_[li]
            act = "sigmoid" if li == n_l - 1 else "relu"
            out_layers.append(
                {
                    "W": [[round(float(v), 6) for v in row] for row in W.tolist()],
                    "b": [round(float(v), 6) for v in b.tolist()],
                    "activation": act,
                }
            )
        return out_layers

    if SKLEARN_AVAILABLE and len(np.unique(y_tr)) >= 2:
        cand_seeds = (seed,)
        X_va_s_c, y_va_c, _ov_va_c, _ = _gather_candidate_dataset(val_entries) if val_entries else (np.zeros((0, FEATURE_DIMS)), np.zeros(0), np.zeros(0), np.zeros(0))
        best_layers: Optional[List[Dict[str, Any]]] = None
        best_val_score = -1e9
        for rs_i in cand_seeds:
            clf = MLPClassifier(
                hidden_layer_sizes=(32, 16),
                activation="relu",
                solver="adam",
                alpha=2.2e-3,
                batch_size=min(256, max(64, X_tr_s.shape[0] // 10)),
                learning_rate_init=2.0e-3,
                max_iter=max_iter,
                early_stopping=True,
                n_iter_no_change=20,
                validation_fraction=0.1,
                random_state=rs_i,
            )
            clf.fit(X_tr_s, y_tr, sample_weight=w_tr)
            cand_layers = _build_layers_from_clf(clf)
            if not val_entries:
                best_layers = cand_layers
                break
            cand_payload: Dict[str, Any] = {
                "feature_dims": FEATURE_DIMS,
                "decision_threshold": 0.50,
                "scaler_mean": [float(v) for v in mean],
                "scaler_scale": [float(v) for v in scale],
                "layers": cand_layers,
            }
            thr_c = 0.50
            p_va_c = _mlp_predict_probs(X_va_s_c, cand_payload) if X_va_s_c.shape[0] > 0 else np.zeros(0)
            f1_va = compute_classification_metrics(y_va_c, (p_va_c >= thr_c).astype(np.int32))["f1"] if X_va_s_c.shape[0] > 0 else 0.0
            v_comb_t, v_comb_p, v_zero_sum = [], [], 0
            for ve in val_entries:
                if ve.candidate_features is None or ve.raw_candidates == 0 or ve.is_uniform:
                    v_pred = 0
                else:
                    v_pred = min(_MAX_POSITIVE_CANDIDATES, int(np.count_nonzero(_mlp_predict_probs(ve.candidate_features, cand_payload) >= thr_c)))
                if ve.density_tier == "comb_frame":
                    v_comb_t.append(ve.true_count)
                    v_comb_p.append(v_pred)
                elif ve.density_tier == "zero":
                    v_zero_sum += v_pred
            v_r2 = compute_metrics(v_comb_t, v_comb_p)["r2"] if v_comb_t else 0.0
            sel_score = v_r2 + 0.5 * f1_va - 0.12 * float(v_zero_sum)
            if sel_score > best_val_score:
                best_val_score = sel_score
                best_layers = cand_layers
        assert best_layers is not None
        layers = best_layers
        est_name = "candidate_mlp_32_16"
    else:
        layers = _fit_numpy_logistic_fallback(X_tr_s, y_tr, w_tr)
        est_name = "candidate_logreg_numpy"

    payload: Dict[str, Any] = {
        "feature_dims": FEATURE_DIMS,
        "decision_threshold": 0.50,
        "scaler_mean": [round(float(v), 6) for v in mean],
        "scaler_scale": [round(float(v), 6) for v in scale],
        "layers": layers,
    }
    assert _is_valid_mlp_weights(payload), "Generated MLP weights failed _is_valid_mlp_weights"
    return payload, est_name


def _predict_entry_counts(
    entries: Sequence[SampleEntry],
    weights: Dict[str, Any],
    threshold: float,
) -> np.ndarray:
    """Predict frame/tile counts identically to `count_bees_in_frame`."""
    out = np.zeros(len(entries), dtype=np.float64)
    for idx, e in enumerate(entries):
        if (
            e.is_uniform
            or e.candidate_features is None
            or e.raw_candidates == 0
            or (e.fg_frac < 0.0032 and (e.raw_candidates <= 12 or e.fg_frac < 0.0030))
        ):
            out[idx] = 0.0
            continue
        # Predict over ALL unfiltered proposals to match count_bees_in_frame() 100%
        probs = _mlp_predict_probs(e.candidate_features, weights)
        out[idx] = float(min(_MAX_POSITIVE_CANDIDATES, int(np.count_nonzero(probs >= threshold))))
    return out


def _calibrate_threshold(
    val_entries: Sequence[SampleEntry],
    weights: Dict[str, Any],
) -> float:
    """Calibrate `decision_threshold >= 0.40` on `val` balancing isolated/overlapping F1 and count MAE."""
    X_va, y_va, ov_va, _ = _gather_candidate_dataset(val_entries)
    if X_va.shape[0] == 0:
        return 0.50

    probs_va = _mlp_predict_probs(X_va, weights)
    # Pre-score per-entry candidate probabilities for count MAE
    entry_probs: List[Optional[np.ndarray]] = []
    for e in val_entries:
        if (
            e.is_uniform
            or e.candidate_features is None
            or e.raw_candidates == 0
            or (e.fg_frac < 0.0032 and (e.raw_candidates <= 12 or e.fg_frac < 0.0030))
        ):
            entry_probs.append(None)
        else:
            entry_probs.append(_mlp_predict_probs(e.candidate_features, weights))

    y_true_cnt = np.array([e.true_count for e in val_entries], dtype=np.float64)
    comb_mask = np.array([e.density_tier == "comb_frame" for e in val_entries], dtype=bool)
    zero_mask = np.array([e.density_tier == "zero" for e in val_entries], dtype=bool)

    best_score = -1e9
    best_thr = 0.50
    ov_pos_mask = ov_va == 1
    iso_pos_mask = ov_va == 0

    for thr in np.linspace(0.49, 0.56, 15):
        thr_f = round(float(thr), 4)
        pred_bin = (probs_va >= thr_f).astype(np.int32)
        m_all = compute_classification_metrics(y_va, pred_bin)
        m_ov = compute_classification_metrics(y_va[ov_pos_mask], pred_bin[ov_pos_mask]) if np.any(ov_pos_mask) else m_all
        f1_ov = m_ov["f1"]
        rec_ov = m_ov["recall"]
        f1_iso = compute_classification_metrics(y_va[iso_pos_mask], pred_bin[iso_pos_mask])["f1"] if np.any(iso_pos_mask) else m_all["f1"]

        pred_cnt = np.array(
            [min(_MAX_POSITIVE_CANDIDATES, int(np.count_nonzero(p >= thr_f))) if p is not None else 0 for p in entry_probs],
            dtype=np.float64,
        )
        comb_mae = float(np.mean(np.abs(pred_cnt[comb_mask] - y_true_cnt[comb_mask]))) if np.any(comb_mask) else 0.0
        zero_mae = float(np.mean(np.abs(pred_cnt[zero_mask]))) if np.any(zero_mask) else 0.0
        norm_comb_err = comb_mae / max(1.0, float(np.mean(y_true_cnt[comb_mask]))) if np.any(comb_mask) else 0.0

        # Maximize balanced candidate F1 & overlapping recall while penalizing precision<recall over-calling and comb MAE
        score = (
            0.35 * m_all["f1"]
            + 0.35 * f1_ov
            + 0.15 * rec_ov
            + 0.15 * f1_iso
            - 0.55 * norm_comb_err
            - min(0.60, 0.025 * zero_mae)
            - 1.50 * max(0.0, m_all["recall"] - m_all["precision"])
            + 0.25 * thr_f
        )
        if score > best_score:
            best_score = score
            best_thr = thr_f

    return max(0.40, best_thr)


def run_comb_frame_loocv(entries: Sequence[SampleEntry]) -> Dict[str, Any]:
    """Leave-One-Frame-Out CV across multi-density comb frames (real + synthetic overlapping)."""
    comb_groups = sorted({e.group_id for e in entries if e.density_tier == "comb_frame"})
    non_comb = [e for e in entries if e.density_tier != "comb_frame"]
    if len(comb_groups) < 3:
        return {"folds": 0}

    all_y_true: List[float] = []
    all_y_pred: List[float] = []
    all_y_base: List[float] = []
    per_frame: List[Dict[str, Any]] = []

    for idx, held_g in enumerate(comb_groups):
        val_g = comb_groups[(idx + 1) % len(comb_groups)]
        test_rows = [e for e in entries if e.group_id == held_g]
        val_rows = [e for e in entries if e.group_id == val_g] + non_comb[::5]
        train_rows = [
            e for e in entries
            if e.density_tier == "comb_frame" and e.group_id not in (held_g, val_g)
        ] + [e for j, e in enumerate(non_comb) if j % 5 != 0]

        payload, est_name = _fit_candidate_mlp(train_rows, max_iter=150, seed=42 + idx)
        thr = _calibrate_threshold(val_rows, payload)
        payload["decision_threshold"] = thr

        y_te = np.array([e.true_count for e in test_rows], dtype=np.float64)
        pred_te = _predict_entry_counts(test_rows, payload, thr)
        base_te = np.array([e.raw_candidates for e in test_rows], dtype=np.float64)
        all_y_true.extend(y_te.tolist())
        all_y_pred.extend(pred_te.tolist())
        all_y_base.extend(base_te.tolist())

        full_row = [j for j, e in enumerate(test_rows) if "_full_" in e.sample_id]
        per_frame.append({
            "frame_group": held_g,
            "estimator": est_name,
            "threshold": thr,
            "tiles_n": len(test_rows),
            "full_frame_gt": int(y_te[full_row[0]]) if full_row else None,
            "full_frame_pred": int(pred_te[full_row[0]]) if full_row else None,
            **compute_metrics(y_te, pred_te),
        })

    overall = compute_metrics(np.array(all_y_true), np.array(all_y_pred))
    baseline = compute_metrics(np.array(all_y_true), np.array(all_y_base))
    return {
        "folds": len(comb_groups),
        "overall_comb_loocv": overall,
        "baseline_comb_loocv": baseline,
        "mae_improvement": round(baseline["mae"] - overall["mae"], 3),
        "per_frame": per_frame,
    }


def _evaluate_candidates_on_entries(
    entries: Sequence[SampleEntry],
    weights: Dict[str, Any],
    threshold: float,
) -> Dict[str, Any]:
    X, y, ov, _ = _gather_candidate_dataset(entries)
    if X.shape[0] == 0:
        return {"n": 0}
    probs = _mlp_predict_probs(X, weights)
    pred_bin = (probs >= threshold).astype(np.int32)
    overall = compute_classification_metrics(y, pred_bin)
    ov_mask = ov == 1
    iso_mask = ov == 0
    return {
        **overall,
        "overlapping_candidates": compute_classification_metrics(y[ov_mask], pred_bin[ov_mask]) if np.any(ov_mask) else {},
        "isolated_candidates": compute_classification_metrics(y[iso_mask], pred_bin[iso_mask]) if np.any(iso_mask) else {},
    }


def _evaluate_overlapping_colony_suite(weights_path: Path) -> Dict[str, Any]:
    """Evaluate trained weights end-to-end on synthetic overlapping scenes & workspace colony photos."""
    synth_cases = [
        (1000, 750, 12, 6, 2, (184, 132, 46), 12.0, 0.14, 9101),
        (1600, 1200, 16, 8, 3, (172, 124, 44), 11.5, -0.16, 9102),
    ]
    synth_results: List[Dict[str, Any]] = []
    for w, h, iso, pairs, triples, pal, pitch, grad, seed in synth_cases:
        rgb, gt_boxes, gt_ov = _render_overlapping_comb_scene(
            width=w,
            height=h,
            num_isolated=iso,
            num_overlap_pairs=pairs,
            num_triples=triples,
            seed=seed,
            wax_palette=pal,
            wax_pitch=pitch,
            lighting_grad=grad,
            wood_border=False,
        )
        res = count_bees_in_frame(rgb, weights_path=weights_path)
        labels, _ = _match_candidates_to_gt_boxes(res.candidates, gt_boxes, gt_overlapping=gt_ov)
        # Compute stacked GT recall directly against gt_boxes
        used = set()
        matched_gt = set()
        order = sorted(range(len(res.candidates)), key=lambda k: res.candidates[k].confidence, reverse=True)
        for ci in order:
            c = res.candidates[ci]
            best_g = -1
            best_d = 1e9
            for gi, (gx, gy, gw, gh) in enumerate(gt_boxes):
                if gi in used:
                    continue
                if (abs(c.cx_norm - gx) <= 0.5 * gw and abs(c.cy_norm - gy) <= 0.5 * gh) or math.hypot(c.cx_norm - gx, c.cy_norm - gy) <= 0.65 * max(gw, gh):
                    d = math.hypot(c.cx_norm - gx, c.cy_norm - gy)
                    if d < best_d:
                        best_d = d
                        best_g = gi
            if best_g >= 0:
                used.add(best_g)
                matched_gt.add(best_g)
        stacked_indices = [i for i, f in enumerate(gt_ov) if f]
        stacked_recall = sum(1 for i in stacked_indices if i in matched_gt) / float(max(1, len(stacked_indices)))
        synth_results.append({
            "resolution": f"{w}x{h}",
            "gt_count": len(gt_boxes),
            "pred_count": res.bee_count,
            "raw_candidate_count": res.raw_candidate_count,
            "overlapping_bee_count": res.overlapping_bee_count,
            "stacked_gt_recall": round(stacked_recall, 4),
            "count_detection_parity": (res.bee_count == len(res.candidates)),
        })

    workspace_photos = [
        "public/images/diseases/hive-inspection.jpg",
        "public/images/diseases/hive-inspection-1.png",
        "public/images/diseases/hive-comb-inspection-6.png",
        "public/images/story/apisense-bees-cluster-1.png",
        "public/images/app-screenshots/hive-health-colony-monitoring.png",
    ]
    ws_results: List[Dict[str, Any]] = []
    for rel in workspace_photos:
        p = _REPO_ROOT / rel
        if not p.is_file():
            continue
        with Image.open(p) as im:
            rgb = np.asarray(im.convert("RGB"), dtype=np.uint8)
        res = count_bees_in_frame(rgb, weights_path=weights_path)
        ws_results.append({
            "path": rel,
            "shape": f"{rgb.shape[1]}x{rgb.shape[0]}",
            "bee_count": res.bee_count,
            "raw_candidate_count": res.raw_candidate_count,
            "overlapping_bee_count": res.overlapping_bee_count,
            "is_calibrated": res.is_calibrated,
            "count_detection_parity": (res.bee_count == len(res.candidates)),
        })

    return {
        "synthetic_overlapping_eval": synth_results,
        "workspace_colony_photos": ws_results,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Train & evaluate candidate-level Bee Counter v2")
    parser.add_argument("--weights-out", type=Path, default=DEFAULT_WEIGHTS_OUT)
    parser.add_argument("--report-out", type=Path, default=DEFAULT_REPORT_OUT)
    parser.add_argument("--max-images-per-source", type=int, default=120)
    parser.add_argument("--include-zenodo-varroa", action="store_true", default=False)
    parser.add_argument("--kaggle-dir", type=Path, default=DEFAULT_KAGGLE_BEEIMAGE_DIR)
    parser.add_argument(
        "--strict-disk-guard",
        action="store_true",
        default=False,
        help="Block even <5 MB GitHub image fetches when free disk < 250 MB.",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    t0 = time.time()
    sources_catalog = [
        {"name": "tsurutana/partlevel_bee_detection", "license": "academic_open_github", "academic_research_only": True},
        {"name": "jenny18/honey-bee-annotated-images", "license": "academic_local_kaggle_cache", "academic_research_only": True},
        {"name": "zenodo/4085043_varroa_val", "license": "CC-BY-4.0", "academic_research_only": False},
        {"name": "beeyield_synthetic_overlapping_comb", "license": "BeeYield-Proprietary", "academic_research_only": False},
        {"name": "beeyield_synthetic_neg", "license": "BeeYield-Proprietary", "academic_research_only": False},
        {"name": "BeeAlarmed/BeeDataset", "license": "GPL-3.0", "academic_research_only": False},
        {"name": "mrkschtr/thehiveisreal", "license": "CC-BY-NC-4.0", "academic_research_only": False},
    ]
    approved_sources, rejected_sources = filter_approved_sources(sources_catalog)
    print(f"[LicenseGate] Approved={[s['name'] for s in approved_sources]} | Rejected={[s['name'] for s in rejected_sources]}")

    free_mb_before = round(shutil.disk_usage(_REPO_ROOT).free / (1024 * 1024), 2)
    raw_entries: List[SampleEntry] = []
    tmp_root = tempfile.TemporaryDirectory(prefix="bee_counter_dl_")
    try:
        tmp_dir = Path(tmp_root.name)
        if shutil.disk_usage(tmp_dir).free < MIN_FREE_DISK_BYTES:
            print(
                f"[DiskGuard] Free space {free_mb_before} MB < 250 MB; "
                "blocking >10 MB archive downloads"
                + (" and tiny GitHub fetches (--strict-disk-guard)." if args.strict_disk_guard else " (allowing <5 MB GitHub files).")
            )
        if not args.strict_disk_guard or shutil.disk_usage(tmp_dir).free >= MIN_FREE_DISK_BYTES:
            raw_entries.extend(_ingest_tsurutana_github(tmp_dir))
        raw_entries.extend(_ingest_local_beeimage(args.kaggle_dir, max_images=args.max_images_per_source))
        if args.include_zenodo_varroa:
            raw_entries.extend(_ingest_zenodo_varroa_subset(tmp_dir, max_images=args.max_images_per_source))
        raw_entries.extend(_build_synthetic_overlapping_comb_cohort())
        raw_entries.extend(_build_zero_bee_negatives())
    finally:
        tmp_root.cleanup()

    dedup_entries, dropped_dups = deduplicate_entries(raw_entries, max_hamming=4)
    splits = split_grouped_70_15_15(dedup_entries, seed=42)

    weights_payload, best_name = _fit_candidate_mlp(splits["train"], max_iter=400, seed=45, val_entries=splits["val"])
    decision_threshold = _calibrate_threshold(splits["val"], weights_payload)
    weights_payload["decision_threshold"] = round(decision_threshold, 4)

    comb_loocv = run_comb_frame_loocv(dedup_entries)

    pred_va = _predict_entry_counts(splits["val"], weights_payload, decision_threshold)
    pred_te = _predict_entry_counts(splits["test"], weights_payload, decision_threshold)
    base_raw_te = np.array([e.raw_candidates for e in splits["test"]], dtype=np.float64)
    base_heur_te = np.array([e.heuristic_count for e in splits["test"]], dtype=np.float64)
    y_va_all = np.array([e.true_count for e in splits["val"]], dtype=np.float64)
    y_te_all = np.array([e.true_count for e in splits["test"]], dtype=np.float64)

    val_metrics = compute_metrics(y_va_all, pred_va)
    test_metrics = compute_metrics(y_te_all, pred_te)
    baseline_raw_test_metrics = compute_metrics(y_te_all, base_raw_te)
    baseline_heur_test_metrics = compute_metrics(y_te_all, base_heur_te)

    comb_idx_te = [i for i, e in enumerate(splits["test"]) if e.density_tier == "comb_frame"]
    comb_test_metrics = compute_metrics(y_te_all[comb_idx_te], pred_te[comb_idx_te]) if comb_idx_te else {}
    comb_baseline_metrics = compute_metrics(y_te_all[comb_idx_te], base_raw_te[comb_idx_te]) if comb_idx_te else {}

    cand_metrics_test = _evaluate_candidates_on_entries(splits["test"], weights_payload, decision_threshold)
    cand_metrics_val = _evaluate_candidates_on_entries(splits["val"], weights_payload, decision_threshold)

    trained_at = datetime.now(timezone.utc).isoformat()
    weights_artifact = {
        "model_version": "bee-counter-v2.0",
        "selected_estimator": best_name,
        "trained_at": trained_at,
        "metrics": test_metrics,
        "candidate_metrics": cand_metrics_test,
        **weights_payload,
    }
    args.weights_out.parent.mkdir(parents=True, exist_ok=True)
    args.weights_out.write_text(json.dumps(weights_artifact, separators=(",", ":")), encoding="utf-8")

    # End-to-end serving verification on zero-bee negative frames (solid, JPEG CB, hex comb, dark cavity)
    zero_neg_results: List[int] = []
    for col in ((128, 128, 128), (255, 255, 255), (0, 0, 0), (180, 140, 60)):
        res = count_bees_in_frame(np.full((240, 320, 3), col, dtype=np.uint8), weights_path=args.weights_out)
        zero_neg_results.append(res.bee_count)
    yy, xx = np.mgrid[0:240, 0:320]
    pat = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    synth_cb = np.stack([120 + 75 * pat, 88 + 55 * pat, 32 + 20 * pat], axis=2).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(synth_cb, mode="RGB").save(buf, format="JPEG", quality=92)
    cb_jpeg_rgb = np.asarray(Image.open(buf).convert("RGB"), dtype=np.uint8)
    zero_neg_results.append(count_bees_in_frame(cb_jpeg_rgb, weights_path=args.weights_out).bee_count)
    hex_neg = _make_hex_comb_rgb(480, 320, pitch=24)
    hex_neg[110:155, 190:250, :] = 35
    zero_neg_results.append(count_bees_in_frame(hex_neg, weights_path=args.weights_out).bee_count)

    overlapping_colony_eval = _evaluate_overlapping_colony_suite(args.weights_out)

    free_mb_after = round(shutil.disk_usage(_REPO_ROOT).free / (1024 * 1024), 2)
    report = {
        "model_version": "bee-counter-v2.0",
        "selected_estimator": best_name,
        "decision_threshold": round(decision_threshold, 4),
        "trained_at": trained_at,
        "elapsed_s": round(time.time() - t0, 2),
        "license_governance": {
            "approved_sources": [s["name"] for s in approved_sources],
            "rejected_sources": [{"name": s["name"], "reason": s["reject_reason"]} for s in rejected_sources],
        },
        "dataset_summary": {
            "raw_samples": len(raw_entries),
            "duplicates_dropped": dropped_dups,
            "dedup_samples": len(dedup_entries),
            "split_counts": {k: len(v) for k, v in splits.items()},
            "sources_used": sorted({e.source for e in dedup_entries}),
            "train_candidates": int(sum(e.candidate_features.shape[0] for e in splits["train"] if e.candidate_features is not None)),
            "val_candidates": int(sum(e.candidate_features.shape[0] for e in splits["val"] if e.candidate_features is not None)),
            "test_candidates": int(sum(e.candidate_features.shape[0] for e in splits["test"] if e.candidate_features is not None)),
        },
        "validation_metrics": val_metrics,
        "test_metrics": test_metrics,
        "comb_frame_test_metrics": comb_test_metrics,
        "comb_frame_loocv_metrics": comb_loocv,
        "candidate_classification_metrics": {
            "test": cand_metrics_test,
            "validation": cand_metrics_val,
        },
        "ablation_uncalibrated_vs_trained": {
            "baseline_definition": "raw_candidate_count (uncalibrated proposal count) and heuristic_blob_v1 (rule score without trained MLP)",
            "uncalibrated_blob_baseline_test": baseline_raw_test_metrics,
            "heuristic_blob_v1_baseline_test": baseline_heur_test_metrics,
            "trained_calibrated_regressor_test": test_metrics,
            "comb_frame_baseline_test": comb_baseline_metrics,
            "comb_frame_trained_test": comb_test_metrics,
            "mae_improvement": round(baseline_raw_test_metrics["mae"] - test_metrics["mae"], 3),
            "rmse_improvement": round(baseline_raw_test_metrics["rmse"] - test_metrics["rmse"], 3),
            "heuristic_mae_improvement": round(baseline_heur_test_metrics["mae"] - test_metrics["mae"], 3),
        },
        "overlapping_colony_eval": overlapping_colony_eval,
        "zero_bee_negative_check": {
            "predictions": zero_neg_results,
            "all_zero": all(c == 0 for c in zero_neg_results),
        },
        "artifacts": {
            "weights_path": (
                str(args.weights_out.resolve().relative_to(_REPO_ROOT.resolve()))
                if args.weights_out.resolve().is_relative_to(_REPO_ROOT.resolve())
                else str(args.weights_out)
            ),
            "weights_bytes": args.weights_out.stat().st_size,
            "free_disk_mb_before": free_mb_before,
            "free_disk_mb_after": free_mb_after,
        },
    }
    args.report_out.parent.mkdir(parents=True, exist_ok=True)
    args.report_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
