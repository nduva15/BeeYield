"""Pure-NumPy + Pillow comb bee counter (`bee_counter.py`, Tier-1 + Tier-2 hook)."""

from __future__ import annotations

from dataclasses import dataclass
import json, math
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageFilter

_DEFAULT_WEIGHTS = Path(__file__).resolve().parents[1] / "weights" / "bee_counter_v1.json"
_WEIGHTS_CACHE: Dict[str, Optional[Dict[str, Any]]] = {}
_SCUTELLATA_BEE_LEN_MM = 11.5

@dataclass(frozen=True)
class BeeCandidate:
    x1_norm: float; y1_norm: float; x2_norm: float; y2_norm: float
    cx_norm: float; cy_norm: float; confidence: float
    caste: Literal["adult_bee", "worker", "drone", "queen"] = "adult_bee"

@dataclass
class BeeCountResult:
    bee_count: int; raw_candidate_count: int; confidence: float
    method: str; model_version: str; coverage_fraction: float
    bee_density_per_dm2: Optional[float]; candidates: List[BeeCandidate]; is_calibrated: bool

def _load_weights(weights_path: Optional[Path]) -> Optional[Dict[str, Any]]:
    path = Path(weights_path) if weights_path is not None else _DEFAULT_WEIGHTS
    key = str(path.resolve()) if path.exists() else str(path)
    if key in _WEIGHTS_CACHE: return _WEIGHTS_CACHE[key]
    if not path.is_file():
        _WEIGHTS_CACHE[key] = None; return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        _WEIGHTS_CACHE[key] = data if isinstance(data, dict) else None
    except Exception:
        _WEIGHTS_CACHE[key] = None
    return _WEIGHTS_CACHE[key]


def _validate_rgb(frame_rgb: Any) -> np.ndarray:
    arr = np.asarray(frame_rgb)
    if arr.ndim != 3 or arr.shape[2] != 3 or arr.shape[0] <= 0 or arr.shape[1] <= 0:
        raise ValueError(f"Expected non-empty HxWx3 RGB array, got shape {arr.shape}")
    if np.issubdtype(arr.dtype, np.floating):
        return np.clip(np.nan_to_num(arr, nan=0.0), 0.0, 255.0).astype(np.uint8)
    return arr if arr.dtype == np.uint8 else np.clip(arr, 0, 255).astype(np.uint8)


def _nms_peaks(
    resp: np.ndarray, thr: float, min_dist: float, mask: Optional[np.ndarray] = None, max_det: int = 1200
) -> Tuple[List[Tuple[int, int, float]], float]:
    nh, nw = resp.shape
    pad = np.pad(resp, 1, mode="constant", constant_values=-1.0)
    is_max = (resp > thr) & mask if mask is not None else (resp > thr)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx: is_max &= resp >= pad[1 + dy : 1 + dy + nh, 1 + dx : 1 + dx + nw]
    ys, xs = np.where(is_max)
    if ys.size == 0: return [], 0.0
    scores = resp[ys, xs]
    cap = min(ys.size, max_det * 4)
    top_idx = np.argpartition(scores, -cap)[-cap:] if ys.size > cap else np.arange(ys.size)
    order = top_idx[np.argsort(-scores[top_idx])]
    cell, d2_thr = max(1.0, float(min_dist)), max(1.0, float(min_dist)) ** 2
    grid: Dict[Tuple[int, int], List[Tuple[int, int]]] = {}; kept: List[Tuple[int, int, float]] = []
    for idx in order:
        y, x = int(ys[idx]), int(xs[idx]); gy, gx = int(y // cell), int(x // cell)
        if any((y - ky) ** 2 + (x - kx) ** 2 < d2_thr for ny in (gy - 1, gy, gy + 1) for nx in (gx - 1, gx, gx + 1) for ky, kx in grid.get((ny, nx), ())):
            continue
        kept.append((y, x, float(scores[idx]))); grid.setdefault((gy, gx), []).append((y, x))
        if len(kept) >= max_det: break
    nn_norm = 0.0
    if len(kept) >= 2:
        pts = np.asarray([(k[1], k[0]) for k in kept[:200]], dtype=np.float32)
        dsq = np.sum((pts[:, None, :] - pts[None, :, :]) ** 2, axis=2); np.fill_diagonal(dsq, np.inf)
        nn_norm = float(np.median(np.sqrt(np.min(dsq, axis=1)))) / float(max(nw, nh))
    return kept, nn_norm

def _is_periodic_empty_grid(luma: np.ndarray, kept: Sequence[Tuple[int, int, float]] = ()) -> bool:
    pwr = np.abs(np.fft.rfft2(luma - float(np.mean(luma)))) ** 2
    pwr[:3, :3] = 0.0; pwr[-2:, :3] = 0.0
    flat = pwr.ravel()
    if flat.size >= 16 and float(np.sum(np.partition(flat, -12)[-12:])) / max(float(np.sum(flat)), 1e-9) > 0.62:
        return True
    h, w = luma.shape
    interior = [k for k in kept if 16 <= k[0] <= h - 16 and 16 <= k[1] <= w - 16]
    if len(interior) < 12: return False
    scores = np.asarray([k[2] for k in interior], dtype=np.float32)
    amp_cv = float(np.std(scores)) / max(float(np.mean(scores)), 1e-6)
    pts = np.asarray([(k[1], k[0]) for k in interior[:200]], dtype=np.float32)
    dsq = np.sum((pts[:, None, :] - pts[None, :, :]) ** 2, axis=2); np.fill_diagonal(dsq, np.inf)
    nns = np.sqrt(np.min(dsq, axis=1))
    return amp_cv < 0.10 and (float(np.std(nns)) / max(float(np.mean(nns)), 1e-6)) < 0.15


def _analyze_tile(
    rgb: np.ndarray, work_mask: Optional[np.ndarray], px_per_mm: Optional[float], work_dim: int
) -> Tuple[np.ndarray, List[BeeCandidate], Dict[str, float]]:
    oh, ow = rgb.shape[:2]
    if min(oh, ow) < 32:
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}
    wm_full = work_mask.astype(bool) if work_mask is not None else None
    if wm_full is not None and wm_full.shape[:2] != (oh, ow):
        raise ValueError(f"comb_mask shape {wm_full.shape[:2]} != frame shape {(oh, ow)}")
    if wm_full is not None and float(np.mean(wm_full)) <= 0.005:
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    wdim = max(128, int(work_dim))
    stride = max(1, max(oh, ow) // wdim)
    sub = rgb[::stride, ::stride] if stride > 1 else rgb
    sh, sw = sub.shape[:2]
    scale = min(1.0, wdim / float(max(sh, sw)))
    nw, nh = max(32, int(round(sw * scale))), max(32, int(round(sh * scale)))
    arr = np.asarray(Image.fromarray(sub, mode="RGB").resize((nw, nh), Image.Resampling.BILINEAR) if (nw, nh) != (sw, sh) else sub, dtype=np.float32)
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    l_std, dyn = float(np.std(luma)), float(np.percentile(luma, 95) - np.percentile(luma, 5))
    if l_std < 3.0 or dyn < 8.0 or _is_periodic_empty_grid(luma):
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    wm, comb_frac = None, 1.0
    if wm_full is not None:
        wm = np.asarray(Image.fromarray((wm_full[::stride, ::stride].astype(np.uint8) * 255), mode="L").resize((nw, nh), Image.Resampling.NEAREST), dtype=np.uint8) > 127
        comb_frac = float(np.mean(wm))
        if comb_frac <= 0.005:
            return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    l_norm = np.clip((luma - float(np.mean(luma))) / max(l_std, 12.0) * 52.0 + 128.0, 0.0, 255.0)
    lum_img = Image.fromarray(l_norm.astype(np.uint8), mode="L")
    b1 = np.asarray(lum_img.filter(ImageFilter.BoxBlur(2)), dtype=np.float32)
    b_fine = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=2.2)), dtype=np.float32)
    b_med = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=4.5)), dtype=np.float32)
    b_bg = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=14.0)), dtype=np.float32)
    e_x2 = np.asarray(Image.fromarray(np.clip((l_norm * l_norm) / 255.0, 0, 255).astype(np.uint8), mode="L").filter(ImageFilter.BoxBlur(2)), dtype=np.float32) * 255.0
    loc_std = np.sqrt(np.maximum(0.0, e_x2 - b1 * b1))
    std_smooth = np.asarray(Image.fromarray(np.clip(loc_std * 4.0, 0, 255).astype(np.uint8), mode="L").filter(ImageFilter.BoxBlur(5)), dtype=np.float32) / 4.0
    tex_gate = (loc_std >= 4.0) & (std_smooth >= 7.0)

    raw_m = np.maximum(0.0, b_bg - b_med)
    dog_f, dog_m, dog_bi = np.where(tex_gate, np.maximum(0.0, b_bg - b_fine), 0.0), np.where(tex_gate, raw_m, 0.0), np.where(tex_gate, np.abs(b_bg - b_med), 0.0)
    bp_f, bp_m = np.where(tex_gate, np.abs(b1 - b_fine), 0.0), np.where(tex_gate, np.abs(b_fine - b_med), 0.0)
    grad = np.abs(np.diff(b1, axis=1, prepend=b1[:, :1])) + np.abs(np.diff(b1, axis=0, prepend=b1[:1, :]))

    p_f, nn_f = _nms_peaks(dog_f, thr=max(20.0, float(np.percentile(dog_f, 75)) + 0.75 * float(np.std(dog_f))), min_dist=9.0, mask=wm)
    p_m, nn_m = _nms_peaks(dog_m, thr=max(16.0, float(np.percentile(dog_m, 75)) + 0.65 * float(np.std(dog_m))), min_dist=14.0, mask=wm)
    p_bi, _ = _nms_peaks(dog_bi, thr=max(18.0, float(np.percentile(dog_bi, 75)) + 0.65 * float(np.std(dog_bi))), min_dist=13.0, mask=wm)
    rm_p = _nms_peaks(raw_m, thr=max(16.0, float(np.percentile(raw_m, 75)) + 0.65 * float(np.std(raw_m))), min_dist=14.0, mask=wm)[0] if (len(p_f) >= 20 or len(p_m) >= 12) else []
    if _is_periodic_empty_grid(luma, rm_p) or _is_periodic_empty_grid(luma, p_f) or _is_periodic_empty_grid(luma, p_m):
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": comb_frac, "uniform": 1.0}
    flat_cav = (loc_std < 0.4) & (luma < 65.0) & (np.abs(arr[:, :, 0] - arr[:, :, 2]) < 5.0)
    if np.any(flat_cav):
        cav_blur = np.asarray(Image.fromarray(flat_cav.astype(np.uint8) * 255, mode="L").filter(ImageFilter.BoxBlur(9)), dtype=np.float32)
        p_f, p_m, p_bi = [[k for k in pl if cav_blur[k[0], k[1]] < 50.0] for pl in (p_f, p_m, p_bi)]

    bee_px = (float(px_per_mm) * (nw / float(ow)) * _SCUTELLATA_BEE_LEN_MM) if (px_per_mm and px_per_mm > 0) else 0.0
    if bee_px >= 32.0:
        primary, box_px = p_bi, min(float(min(nw, nh)) * 0.35, max(24.0, bee_px))
    elif len(p_f) >= 95:
        primary, box_px = p_f, max(16.0, nn_f * max(nw, nh) * 0.9 if nn_f > 0 else 22.0)
    elif len(p_m) >= 8:
        primary, box_px = p_m, max(24.0, nn_m * max(nw, nh) * 0.85 if nn_m > 0 else 32.0)
    else:
        primary, box_px = (p_bi if (p_m or p_f) else []), max(36.0, float(min(nw, nh)) * 0.14)

    hw, hh = min(0.25, max(0.012, (box_px * 0.5) / float(nw))), min(0.25, max(0.012, (box_px * 0.5) / float(nh)))
    cands = [BeeCandidate(round(max(0.0, px / float(nw) - hw), 5), round(max(0.0, py / float(nh) - hh), 5), round(min(1.0, px / float(nw) + hw), 5), round(min(1.0, py / float(nh) + hh), 5), round(px / float(nw), 5), round(py / float(nh), 5), round(float(max(0.30, min(0.98, 0.35 + sc / 110.0))), 4)) for py, px, sc in primary]
    fg_frac = float(np.mean(dog_m > 16.0))
    feats = np.array([float(len(p_f)), float(len(p_m)), float(len(p_bi)), math.log1p(len(p_f)), math.log1p(len(p_m)), math.log1p(len(p_bi)), float(len(p_f)) / 200.0, float(len(primary)), float(np.mean(dog_f > 22.0)), fg_frac, float(np.mean(((arr[:, :, 0] - arr[:, :, 2]) > 35.0) & tex_gate)), float(np.mean((l_norm < 70.0) & ((b_med - b1) > 8.0))), float(np.mean(bp_f)) / 20.0, float(np.mean(bp_m)) / 20.0, float(np.mean(grad > 20.0)), float(np.percentile(luma, 20)) / 255.0, float(np.percentile(luma, 80)) / 255.0, nn_f, nn_m, float(len(p_m)) / 100.0, l_std / 128.0, comb_frac], dtype=np.float32)
    return feats, cands, {"fg_frac": fg_frac, "comb_frac": comb_frac, "uniform": 0.0}


def extract_bee_features_and_peaks(
    frame_rgb: np.ndarray, *, px_per_mm: Optional[float] = None, comb_mask: Optional[np.ndarray] = None, max_work_dim: int = 320
) -> Tuple[np.ndarray, List[BeeCandidate], Dict[str, float]]:
    """Extract 22-dim features + spatial candidates (with 2x2 tiling on >=1200px frames)."""
    rgb = _validate_rgb(frame_rgb)
    oh, ow = rgb.shape[:2]
    if comb_mask is not None and comb_mask.shape[:2] != (oh, ow):
        raise ValueError(f"comb_mask shape {comb_mask.shape[:2]} != frame shape {(oh, ow)}")
    if min(oh, ow) < 32 or (comb_mask is not None and float(np.mean(comb_mask.astype(bool))) <= 0.005):
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}
    if max(oh, ow) < 1200:
        return _analyze_tile(rgb, comb_mask, px_per_mm, min(max(int(max_work_dim), 384), 480))
    my, mx = oh // 2, ow // 2
    tile_feats, all_cands, fg_vals, comb_vals = [], [], [], []
    for r0, r1, fy0, fy1 in ((0, my, 0.0, 0.5), (my, oh, 0.5, 1.0)):
        for c0, c1, fx0, fx1 in ((0, mx, 0.0, 0.5), (mx, ow, 0.5, 1.0)):
            tm = comb_mask[r0:r1, c0:c1] if comb_mask is not None else None
            tf, tc, ts = _analyze_tile(rgb[r0:r1, c0:c1], tm, px_per_mm, min(int(max_work_dim), 320))
            if ts["uniform"] < 0.5:
                tile_feats.append(tf)
            fg_vals.append(ts["fg_frac"]); comb_vals.append(ts["comb_frac"])
            all_cands.extend(BeeCandidate(round(fx0 + cd.x1_norm * (fx1 - fx0), 5), round(fy0 + cd.y1_norm * (fy1 - fy0), 5), round(fx0 + cd.x2_norm * (fx1 - fx0), 5), round(fy0 + cd.y2_norm * (fy1 - fy0), 5), round(fx0 + cd.cx_norm * (fx1 - fx0), 5), round(fy0 + cd.cy_norm * (fy1 - fy0), 5), cd.confidence) for cd in tc)
    if not tile_feats:
        return np.zeros(22, dtype=np.float32), [], {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}
    kept: List[BeeCandidate] = []
    tgrid: Dict[Tuple[int, int], List[Tuple[float, float]]] = {}
    for cd in sorted(all_cands, key=lambda c: c.confidence, reverse=True):
        gy, gx = int(cd.cy_norm * 100.0), int(cd.cx_norm * 100.0)
        if any((cd.cx_norm - kx) ** 2 + (cd.cy_norm - ky) ** 2 < 0.0001 for ny in (gy - 1, gy, gy + 1) for nx in (gx - 1, gx, gx + 1) for kx, ky in tgrid.get((ny, nx), ())):
            continue
        kept.append(cd); tgrid.setdefault((gy, gx), []).append((cd.cx_norm, cd.cy_norm))
        if len(kept) >= 1200: break
    return np.mean(np.stack(tile_feats, axis=0), axis=0).astype(np.float32), kept, {"fg_frac": float(np.mean(fg_vals)), "comb_frac": float(np.mean(comb_vals)), "uniform": 0.0, "_tile_feats": tile_feats}

def _predict_from_weights(feats: np.ndarray, weights: Dict[str, Any], raw_peaks: int) -> Tuple[float, float]:
    mean, scale = np.asarray(weights["scaler_mean"], dtype=np.float64), np.maximum(np.asarray(weights["scaler_scale"], dtype=np.float64), 1e-6)
    x = np.clip((feats.astype(np.float64) - mean) / scale, -4.0, 4.0)
    raw_pred = float(np.dot(x, np.asarray(weights["coef"], dtype=np.float64)) + float(weights.get("intercept", 0.0)))
    if weights.get("target_transform") == "log1p":
        raw_pred = math.expm1(max(0.0, min(7.0, raw_pred)))
    raw_pred = max(0.0, raw_pred)
    if raw_peaks > 0:
        raw_pred = float(np.clip(raw_pred, max(1.0, 0.25 * raw_peaks), max(12.0, 3.5 * raw_peaks)))
    return raw_pred, round(max(0.40, min(0.96, 0.55 + 0.40 * max(0.0, float((weights.get("metrics") or {}).get("r2", 0.85))))), 4)

def count_bees_in_frame(
    frame_rgb: np.ndarray, *, px_per_mm: Optional[float] = None, comb_mask: Optional[np.ndarray] = None,
    weights_path: Optional[Path] = None, max_work_dim: int = 320, tier2_detections: Optional[Sequence[Any]] = None,
) -> BeeCountResult:
    """Count adult bees in an RGB frame (Tier-2 pass-through or calibrated Tier-1)."""
    rgb = _validate_rgb(frame_rgb); orig_h, orig_w = rgb.shape[:2]
    if tier2_detections:
        cands = [BeeCandidate(float(g("x1_norm")), float(g("y1_norm")), float(g("x2_norm")), float(g("y2_norm")), 0.5 * (float(g("x1_norm")) + float(g("x2_norm"))), 0.5 * (float(g("y1_norm")) + float(g("y2_norm"))), float(g("confidence", g("calibrated_conf", 0.9)) or 0.9)) for d in tier2_detections for g in [(lambda k, df=None, _d=d: _d.get(k, df)) if isinstance(d, dict) else (lambda k, df=None, _d=d: getattr(_d, k, df))] if None not in (g("x1_norm"), g("y1_norm"), g("x2_norm"), g("y2_norm"))]
        cov = min(1.0, sum(max(0.0, c.x2_norm - c.x1_norm) * max(0.0, c.y2_norm - c.y1_norm) for c in cands))
        dens = round(len(cands) / max(((orig_w / px_per_mm) * (orig_h / px_per_mm)) / 10000.0, 1e-4), 2) if (px_per_mm and px_per_mm > 0) else None
        return BeeCountResult(len(cands), len(cands), 0.92 if cands else 0.9, "yolo_p2_pass2", "yolo11n-p2", round(cov, 4), dens, cands, True)

    weights = _load_weights(weights_path)
    feats, candidates, stats = extract_bee_features_and_peaks(rgb, px_per_mm=px_per_mm, comb_mask=comb_mask, max_work_dim=max_work_dim)
    if stats["uniform"] > 0.5 or len(candidates) == 0 or (stats["fg_frac"] < 0.0032 and (len(candidates) <= 12 or stats["fg_frac"] == 0.0)):
        return BeeCountResult(0, 0, 0.95, "calibrated_density_blob_v1" if weights else "heuristic_blob_v1", str((weights or {}).get("model_version", "bee-counter-v1.0")), 0.0, 0.0 if px_per_mm else None, [], weights is not None)
    raw_cnt = len(candidates)
    if weights is not None and int(weights.get("feature_dims", len(feats))) == len(feats):
        t_feats = stats.get("_tile_feats")
        if isinstance(t_feats, list) and t_feats:
            pc = [_predict_from_weights(tf, weights, max(1, int(round(tf[7])))) for tf in t_feats]
            pred_cnt, conf = int(round(sum(x[0] for x in pc))), round(float(np.mean([x[1] for x in pc])), 4)
        else:
            rp, conf = _predict_from_weights(feats, weights, raw_cnt); pred_cnt = int(round(rp))
        method, ver, calibrated = "calibrated_density_blob_v1", str(weights.get("model_version", "bee-counter-v1.0")), True
    else:
        pred_cnt, conf = raw_cnt, (round(sum(c.confidence for c in candidates) / raw_cnt, 4) if raw_cnt > 0 else 0.85)
        method, ver, calibrated = "heuristic_blob_v1", "heuristic-v1.0", False
    cov = min(1.0, max(sum(max(0.0, c.x2_norm - c.x1_norm) * max(0.0, c.y2_norm - c.y1_norm) for c in candidates), stats["fg_frac"])) if pred_cnt > 0 else 0.0
    dens = round(pred_cnt / max((((orig_w / px_per_mm) * (orig_h / px_per_mm)) / 10000.0) * max(stats["comb_frac"], 0.1), 1e-4), 2) if (px_per_mm and px_per_mm > 0) else None
    return BeeCountResult(pred_cnt, raw_cnt, conf, method, ver, round(cov, 4), dens, candidates if pred_cnt > 0 else [], calibrated)
