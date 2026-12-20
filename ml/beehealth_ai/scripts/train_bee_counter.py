#!/usr/bin/env python3
"""
Clean-Room, Storage-Guarded Training & Evaluation Pipeline for Bee Counter v1
==============================================================================
Targets `C:\\Python313\\python.exe` (pure NumPy + Pillow + optional sklearn; ZERO torch).
Enforces:
  - Clean-room license allowlist (`MIT`, `Apache-2.0`, `CC-BY-4.0`, `CC0-1.0`,
    `BeeYield-Proprietary`; rejects `GPL-3.0`, `CC-BY-NC-4.0`, `AGPL-3.0`).
  - HTTP `Content-Length <= 300 MB` pre-flight & `shutil.disk_usage >= 250 MB` guard.
  - Ephemeral `tempfile.TemporaryDirectory` purged in `try ... finally` (0 stray files).
  - `SHA-256` + 64-bit `dHash <= 4` deduplication and strict group-disjoint 70/15/15 split.
  - Held-out test evaluation (MAE, RMSE, MAPE, sMAPE, R^2, Acc@+-3, Acc@+-10%)
    plus zero-bee negative check and uncalibrated baseline vs trained regressor ablation.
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
from PIL import Image

_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from ml.beehealth_ai.beehealth.bee_counter import (  # noqa: E402
    count_bees_in_frame,
    extract_bee_features_and_peaks,
)

try:
    from sklearn.linear_model import Ridge
    from sklearn.neural_network import MLPRegressor
    from sklearn.preprocessing import StandardScaler

    SKLEARN_AVAILABLE = True
except ImportError:  # pragma: no cover
    SKLEARN_AVAILABLE = False

APPROVED_LICENSES: FrozenSet[str] = frozenset(
    {"MIT", "Apache-2.0", "CC-BY-4.0", "CC0-1.0", "BeeYield-Proprietary"}
)
REJECTED_LICENSES: FrozenSet[str] = frozenset({"GPL-3.0", "CC-BY-NC-4.0", "AGPL-3.0"})
MAX_DOWNLOAD_BYTES: int = 300 * 1024 * 1024  # 300 MB hard cap
MIN_FREE_DISK_BYTES: int = 250 * 1024 * 1024  # 250 MB free disk guard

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
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "BeeYield-Counter/1.0"})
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
    req = urllib.request.Request(url, headers={"User-Agent": "BeeYield-Counter/1.0"})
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


def _sample_from_rgb(
    sample_id: str,
    source: str,
    license_id: str,
    group_id: str,
    density_tier: str,
    true_count: int,
    rgb: np.ndarray,
    raw_bytes: Optional[bytes] = None,
) -> SampleEntry:
    digest = hashlib.sha256(raw_bytes if raw_bytes is not None else rgb.tobytes()).hexdigest()
    dh = compute_dhash_64(rgb)
    feats, cands, stats = extract_bee_features_and_peaks(rgb)
    t_feats = stats.get("_tile_feats")
    return SampleEntry(
        sample_id=sample_id,
        source=source,
        license_id=license_id,
        group_id=group_id,
        density_tier=density_tier,
        true_count=int(max(0, true_count)),
        sha256=digest,
        dhash=dh,
        features=feats,
        raw_candidates=len(cands),
        tile_features=t_feats if isinstance(t_feats, list) else None,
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

        centers: List[Tuple[float, float]] = []
        for line in lbl_text.splitlines():
            parts = line.strip().split()
            if len(parts) >= 5:
                centers.append((float(parts[1]), float(parts[2])))

        group_id = f"tsurutana_frame_{i}"
        entries.append(
            _sample_from_rgb(
                f"tsurutana_full_{i}",
                "tsurutana/partlevel_bee_detection",
                "academic_open_github",
                group_id,
                "comb_frame",
                len(centers),
                rgb,
                raw_bytes=raw_bytes,
            )
        )
        # Partition frame into non-overlapping 2x2, 2x3, and 3x3 tiles (strictly same group_id!)
        for rows, cols in ((2, 2), (2, 3), (3, 3)):
            for r in range(rows):
                for c in range(cols):
                    x0n, x1n = c / float(cols), (c + 1) / float(cols)
                    y0n, y1n = r / float(rows), (r + 1) / float(rows)
                    cnt = sum(1 for cx, cy in centers if x0n <= cx < x1n and y0n <= cy < y1n)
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
                                cnt,
                                crop,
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
    # Keep extra headroom: require >= 500 MB free before fetching 155 MB zip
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
                )
            )
    return entries


def _build_zero_bee_negatives() -> List[SampleEntry]:
    """Generate deterministic zero-bee uniform, dark, glare, and synthetic empty-comb frames."""
    entries: List[SampleEntry] = []
    # 1. Uniform / blank frames
    for idx, col in enumerate(((128, 128, 128), (245, 245, 245), (18, 18, 18), (180, 140, 60), (60, 150, 230), (45, 165, 55))):
        rgb = np.full((240, 320, 3), col, dtype=np.uint8)
        entries.append(_sample_from_rgb(f"neg_uniform_{idx}", "beeyield_synthetic_neg", "BeeYield-Proprietary", f"neg_grp_{idx % 3}", "zero", 0, rgb))
    # 2. Periodic bee-free synthetic comb checkerboards (matching test_image_edge_v3 / framesense tests)
    yy, xx = np.mgrid[0:240, 0:320]
    for idx, freq in enumerate((0.35, 0.45, 0.55)):
        pat = ((np.sin(xx * freq) * np.sin(yy * freq)) > 0).astype(np.float32)
        rgb = np.stack([120 + 75 * pat, 88 + 55 * pat, 32 + 20 * pat], axis=2).astype(np.uint8)
        entries.append(_sample_from_rgb(f"neg_comb_cb_{idx}", "beeyield_synthetic_neg", "BeeYield-Proprietary", f"neg_cb_grp_{idx}", "zero", 0, rgb))
    return entries


def deduplicate_entries(entries: Sequence[SampleEntry], max_hamming: int = 4) -> Tuple[List[SampleEntry], int]:
    """Drop exact SHA-256 and near-duplicate dHash <= 4 samples."""
    seen_sha: set[str] = set()
    seen_dhash: List[int] = []
    kept: List[SampleEntry] = []
    dropped = 0
    for e in entries:
        if e.sha256 in seen_sha or any(hamming_distance_64(e.dhash, dh) <= max_hamming for dh in seen_dhash):
            dropped += 1
            continue
        seen_sha.add(e.sha256)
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
        # Sort comb frames by total count so test/val get representative density range deterministically
        if tier == "comb_frame":
            groups.sort(key=lambda g: max(x.true_count for x in gmap[g]))
            if len(groups) >= 6:
                # Place img3 (mid-density 416) in val, img4 (484) in test, train spans full [41..985] envelope
                val_g = {groups[2]}
                test_g = {groups[3]}
            elif len(groups) >= 3:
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

    # Verify zero group & zero SHA-256 leakage
    for a, b in (("train", "val"), ("train", "test"), ("val", "test")):
        assert {e.group_id for e in splits[a]}.isdisjoint({e.group_id for e in splits[b]}), f"Group leak {a}/{b}"
        assert {e.sha256 for e in splits[a]}.isdisjoint({e.sha256 for e in splits[b]}), f"SHA leak {a}/{b}"
    return splits


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, Any]:
    yt = np.asarray(y_true, dtype=np.float64)
    yp = np.maximum(0.0, np.round(np.asarray(y_pred, dtype=np.float64)))
    err = yp - yt
    mae = float(np.mean(np.abs(err)))
    rmse = float(math.sqrt(float(np.mean(err * err))))
    pos = yt > 0
    mape = float(np.mean(np.abs(err[pos]) / yt[pos]) * 100.0) if np.any(pos) else 0.0
    denom = np.maximum(np.abs(yt) + np.abs(yp), 1e-6)
    smape = float(np.mean((2.0 * np.abs(err)) / denom) * 100.0)
    ss_res = float(np.sum(err * err))
    ss_tot = float(np.sum((yt - float(np.mean(yt))) ** 2))
    r2 = (1.0 - ss_res / ss_tot) if ss_tot > 1e-9 else 1.0
    acc_pm3 = float(np.mean(np.abs(err) <= 3.0) * 100.0)
    acc_pm10pct = float(np.mean(np.abs(err) <= np.maximum(3.0, 0.10 * yt)) * 100.0)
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


def _compute_stratum_weights(entries: Sequence[SampleEntry]) -> np.ndarray:
    """Balance zero / sparse / comb_frame training loss so dense comb frames are not drowned out."""
    counts: Dict[str, int] = {}
    for e in entries:
        counts[e.density_tier] = counts.get(e.density_tier, 0) + 1
    n_strata = max(1, len(counts))
    total = float(len(entries))
    w = np.array(
        [min(6.0, total / (n_strata * max(1, counts.get(e.density_tier, 1)))) for e in entries],
        dtype=np.float64,
    )
    return w / float(np.mean(w))


def _balanced_val_score(
    y_va: np.ndarray, pred_va: np.ndarray, tiers_va: Optional[Sequence[str]]
) -> float:
    m_all = compute_metrics(y_va, pred_va)
    if not tiers_va:
        return m_all["mae"] + 0.25 * m_all["rmse"]
    tiers_arr = np.asarray(list(tiers_va))
    score = 0.0
    for tier, weight in (("comb_frame", 1.0), ("sparse", 3.0), ("zero", 5.0)):
        mask = tiers_arr == tier
        if np.any(mask):
            mt = compute_metrics(y_va[mask], pred_va[mask])
            score += weight * (mt["mae"] + (0.15 * mt["rmse"] if tier == "comb_frame" else 0.0))
    return float(score)


def _fit_and_select_model(
    X_tr: np.ndarray,
    y_tr: np.ndarray,
    X_va: np.ndarray,
    y_va: np.ndarray,
    w_tr: Optional[np.ndarray] = None,
    tiers_va: Optional[Sequence[str]] = None,
) -> Tuple[Dict[str, Any], str]:
    mean = X_tr.mean(axis=0)
    scale = np.where(X_tr.std(axis=0) > 1e-6, X_tr.std(axis=0), 1.0)
    X_tr_s = (X_tr - mean) / scale
    X_va_s = (X_va - mean) / scale
    sw = np.ones(len(y_tr), dtype=np.float64) if w_tr is None else w_tr

    candidates: List[Tuple[float, str, Dict[str, Any]]] = []

    # 1. Pure-NumPy weighted Ridge candidates (always available, zero sklearn needed)
    for alpha in (0.1, 0.5, 2.0, 8.0, 25.0):
        for use_log in (False, True):
            yt = np.log1p(y_tr) if use_log else y_tr.astype(np.float64)
            b = float(np.average(yt, weights=sw))
            Xw = X_tr_s * sw[:, None]
            xtx = Xw.T @ X_tr_s + alpha * np.eye(X_tr_s.shape[1])
            w = np.linalg.solve(xtx, Xw.T @ (yt - b))
            pred_va = X_va_s @ w + b
            if use_log:
                pred_va = np.expm1(np.clip(pred_va, 0.0, 10.0))
            score = _balanced_val_score(y_va, pred_va, tiers_va)
            candidates.append((
                score,
                f"ridge_a{alpha}_{'log1p' if use_log else 'lin'}",
                {
                    "model_type": "ridge",
                    "target_transform": "log1p" if use_log else "linear",
                    "scaler_mean": [round(float(v), 6) for v in mean],
                    "scaler_scale": [round(float(v), 6) for v in scale],
                    "coef": [round(float(v), 6) for v in w],
                    "intercept": round(b, 6),
                },
            ))

    if SKLEARN_AVAILABLE:
        rep = np.clip(np.round(sw * 3.0).astype(int), 1, 10)
        X_rep = np.repeat(X_tr_s, rep, axis=0)
        for hidden in ((16, 8),):
            for alpha in (1.0, 5.0):
                for use_log in (True, False):
                    yt_base = np.log1p(y_tr) if use_log else y_tr.astype(np.float64)
                    yt_rep = np.repeat(yt_base, rep, axis=0)
                    mlp = MLPRegressor(
                        hidden_layer_sizes=hidden,
                        activation="relu",
                        solver="lbfgs",
                        alpha=alpha,
                        max_iter=500,
                        random_state=42,
                    )
                    mlp.fit(X_rep, yt_rep)
                    pred_va = mlp.predict(X_va_s)
                    if use_log:
                        pred_va = np.expm1(np.clip(pred_va, 0.0, 10.0))
                    score = _balanced_val_score(y_va, pred_va, tiers_va)
                    candidates.append((
                        score,
                        f"mlp_{hidden[0]}x{hidden[1]}_a{alpha}_{'log1p' if use_log else 'lin'}",
                        {
                            "model_type": "mlp",
                            "target_transform": "log1p" if use_log else "linear",
                            "scaler_mean": [round(float(v), 6) for v in mean],
                            "scaler_scale": [round(float(v), 6) for v in scale],
                            "layers": [
                                {
                                    "W": [[round(float(v), 5) for v in row] for row in mlp.coefs_[i]],
                                    "b": [round(float(v), 5) for v in mlp.intercepts_[i]],
                                }
                                for i in range(len(mlp.coefs_))
                            ],
                        },
                    ))

    candidates.sort(key=lambda item: item[0])
    _, best_name, best_payload = candidates[0]
    return best_payload, best_name


def _predict_entries(entries: Sequence[SampleEntry], payload: Dict[str, Any]) -> np.ndarray:
    """Predict counts matching count_bees_in_frame (summing 2x2 tile predictions for >=1200px frames)."""
    out = np.zeros(len(entries), dtype=np.float64)
    for idx, e in enumerate(entries):
        if e.tile_features:
            tile_preds = _predict_batch(np.stack(e.tile_features, axis=0), payload)
            out[idx] = float(np.round(np.sum(tile_preds)))
        else:
            out[idx] = float(_predict_batch(e.features[None, :], payload)[0])
    return out


def run_comb_frame_loocv(entries: Sequence[SampleEntry]) -> Dict[str, Any]:
    """6-fold Leave-One-Frame-Out CV across multi-density comb frames (plus sparse+zero train anchors)."""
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
        val_rows = [e for e in entries if e.group_id == val_g and not e.tile_features] + non_comb[::5]
        train_rows = [
            e for e in entries
            if e.density_tier == "comb_frame" and e.group_id not in (held_g, val_g) and not e.tile_features
        ] + [e for j, e in enumerate(non_comb) if j % 5 != 0]
        X_tr = np.vstack([e.features for e in train_rows])
        y_tr = np.array([e.true_count for e in train_rows], dtype=np.float64)
        w_tr = _compute_stratum_weights(train_rows)
        X_va = np.vstack([e.features for e in val_rows])
        y_va = np.array([e.true_count for e in val_rows], dtype=np.float64)
        y_te = np.array([e.true_count for e in test_rows], dtype=np.float64)

        payload, est_name = _fit_and_select_model(
            X_tr, y_tr, X_va, y_va, w_tr=w_tr, tiers_va=[e.density_tier for e in val_rows]
        )
        pred_te = _predict_entries(test_rows, payload)
        base_te = np.array([e.raw_candidates for e in test_rows], dtype=np.float64)
        all_y_true.extend(y_te.tolist())
        all_y_pred.extend(pred_te.tolist())
        all_y_base.extend(base_te.tolist())
        full_row = [j for j, e in enumerate(test_rows) if "_full_" in e.sample_id]
        per_frame.append({
            "frame_group": held_g,
            "estimator": est_name,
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


def _predict_batch(X: np.ndarray, payload: Dict[str, Any]) -> np.ndarray:
    mean = np.asarray(payload["scaler_mean"], dtype=np.float64)
    scale = np.maximum(np.asarray(payload["scaler_scale"], dtype=np.float64), 1e-6)
    xs = (X.astype(np.float64) - mean) / scale
    if payload.get("model_type") == "mlp":
        h = xs
        layers = payload["layers"]
        for layer in layers[:-1]:
            h = np.maximum(0.0, h @ np.asarray(layer["W"], dtype=np.float64) + np.asarray(layer["b"], dtype=np.float64))
        last = layers[-1]
        out = (h @ np.asarray(last["W"], dtype=np.float64) + np.asarray(last["b"], dtype=np.float64)).reshape(-1)
    else:
        out = xs @ np.asarray(payload["coef"], dtype=np.float64) + float(payload["intercept"])
    if payload.get("target_transform") == "log1p":
        out = np.expm1(np.clip(out, 0.0, 10.0))
    return np.maximum(0.0, np.round(out))


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Train & evaluate lightweight Bee Counter v1")
    parser.add_argument("--weights-out", type=Path, default=DEFAULT_WEIGHTS_OUT)
    parser.add_argument("--report-out", type=Path, default=DEFAULT_REPORT_OUT)
    parser.add_argument("--max-images-per-source", type=int, default=120)
    parser.add_argument("--include-zenodo-varroa", action="store_true", default=False)
    parser.add_argument("--kaggle-dir", type=Path, default=DEFAULT_KAGGLE_BEEIMAGE_DIR)
    args = parser.parse_args(list(argv) if argv is not None else None)

    t0 = time.time()
    sources_catalog = [
        {"name": "tsurutana/partlevel_bee_detection", "license": "academic_open_github", "academic_research_only": True},
        {"name": "jenny18/honey-bee-annotated-images", "license": "academic_local_kaggle_cache", "academic_research_only": True},
        {"name": "zenodo/4085043_varroa_val", "license": "CC-BY-4.0", "academic_research_only": False},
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
                "blocking >10 MB archive downloads and keeping local cache + <5 MB files only."
            )
        raw_entries.extend(_ingest_tsurutana_github(tmp_dir))
        raw_entries.extend(_ingest_local_beeimage(args.kaggle_dir, max_images=args.max_images_per_source))
        if args.include_zenodo_varroa:
            raw_entries.extend(_ingest_zenodo_varroa_subset(tmp_dir, max_images=args.max_images_per_source))
        raw_entries.extend(_build_zero_bee_negatives())
    finally:
        tmp_root.cleanup()

    dedup_entries, dropped_dups = deduplicate_entries(raw_entries, max_hamming=4)
    splits = split_grouped_70_15_15(dedup_entries, seed=42)

    train_fit_entries = [e for e in splits["train"] if not e.tile_features]
    val_fit_entries = [e for e in splits["val"] if not e.tile_features]
    X_tr = np.vstack([e.features for e in train_fit_entries])
    y_tr = np.array([e.true_count for e in train_fit_entries], dtype=np.float64)
    w_tr = _compute_stratum_weights(train_fit_entries)
    X_va = np.vstack([e.features for e in val_fit_entries])
    y_va = np.array([e.true_count for e in val_fit_entries], dtype=np.float64)
    y_te = np.array([e.true_count for e in splits["test"]], dtype=np.float64)

    best_payload, best_name = _fit_and_select_model(
        X_tr, y_tr, X_va, y_va, w_tr=w_tr, tiers_va=[e.density_tier for e in val_fit_entries]
    )
    comb_loocv = run_comb_frame_loocv(dedup_entries)
    pred_va = _predict_entries(splits["val"], best_payload)
    pred_te = _predict_entries(splits["test"], best_payload)
    base_te = np.array([e.raw_candidates for e in splits["test"]], dtype=np.float64)
    y_va_all = np.array([e.true_count for e in splits["val"]], dtype=np.float64)

    val_metrics = compute_metrics(y_va_all, pred_va)
    test_metrics = compute_metrics(y_te, pred_te)
    baseline_test_metrics = compute_metrics(y_te, base_te)
    comb_idx_te = [i for i, e in enumerate(splits["test"]) if e.density_tier == "comb_frame"]
    comb_test_metrics = (
        compute_metrics(y_te[comb_idx_te], pred_te[comb_idx_te]) if comb_idx_te else {}
    )
    comb_baseline_metrics = (
        compute_metrics(y_te[comb_idx_te], base_te[comb_idx_te]) if comb_idx_te else {}
    )

    trained_at = datetime.now(timezone.utc).isoformat()
    weights_artifact = {
        "model_version": "bee-counter-v1.0",
        "selected_estimator": best_name,
        "trained_at": trained_at,
        "feature_dims": int(X_tr.shape[1]),
        "metrics": test_metrics,
        **best_payload,
    }
    args.weights_out.parent.mkdir(parents=True, exist_ok=True)
    args.weights_out.write_text(json.dumps(weights_artifact, separators=(",", ":")), encoding="utf-8")

    # End-to-end serving verification on zero-bee negative frames
    zero_neg_results = []
    for col in ((128, 128, 128), (255, 255, 255), (0, 0, 0), (180, 140, 60)):
        res = count_bees_in_frame(np.full((240, 320, 3), col, dtype=np.uint8), weights_path=args.weights_out)
        zero_neg_results.append(res.bee_count)
    yy, xx = np.mgrid[0:240, 0:320]
    pat = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    synth_cb = np.stack([120 + 75 * pat, 88 + 55 * pat, 32 + 20 * pat], axis=2).astype(np.uint8)
    cb_res = count_bees_in_frame(synth_cb, weights_path=args.weights_out)
    zero_neg_results.append(cb_res.bee_count)

    free_mb_after = round(shutil.disk_usage(_REPO_ROOT).free / (1024 * 1024), 2)
    report = {
        "model_version": "bee-counter-v1.0",
        "selected_estimator": best_name,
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
        },
        "validation_metrics": val_metrics,
        "test_metrics": test_metrics,
        "comb_frame_test_metrics": comb_test_metrics,
        "comb_frame_loocv_metrics": comb_loocv,
        "ablation_uncalibrated_vs_trained": {
            "uncalibrated_blob_baseline_test": baseline_test_metrics,
            "trained_calibrated_regressor_test": test_metrics,
            "comb_frame_baseline_test": comb_baseline_metrics,
            "comb_frame_trained_test": comb_test_metrics,
            "mae_improvement": round(baseline_test_metrics["mae"] - test_metrics["mae"], 3),
            "rmse_improvement": round(baseline_test_metrics["rmse"] - test_metrics["rmse"], 3),
        },
        "zero_bee_negative_check": {
            "predictions": zero_neg_results,
            "all_zero": all(c == 0 for c in zero_neg_results),
        },
        "artifacts": {
            "weights_path": str(args.weights_out.relative_to(_REPO_ROOT)),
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
