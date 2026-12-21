"""Pure-NumPy + Pillow comb bee counter (`bee_counter.py`, Tier-1 + Tier-2 hook)."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageFilter

_DEFAULT_WEIGHTS = Path(__file__).resolve().parents[1] / "weights" / "bee_counter_v1.json"
_WEIGHTS_CACHE: Dict[str, Optional[Dict[str, Any]]] = {}
_SCUTELLATA_BEE_LEN_MM = 11.5
_MAX_TILE_PROPOSALS = 600
_MAX_FRAME_PROPOSALS = 1600
_MAX_POSITIVE_CANDIDATES = 1200
_SEAM_BAND_NORM = 0.003
_SEAM_DEDUP_D2_NORM = 0.0001
FEATURE_DIMS = 24


def _clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


@dataclass(frozen=True)
class BeeCandidate:
    x1_norm: float
    y1_norm: float
    x2_norm: float
    y2_norm: float
    cx_norm: float
    cy_norm: float
    confidence: float
    caste: Literal["adult_bee", "worker", "drone", "queen"] = "adult_bee"
    is_bee: bool = True
    overlap_tier: Literal["isolated", "overlapping", "clustered"] = "isolated"
    candidate_score: float = 0.0
    candidate_id: Optional[int] = None


@dataclass
class BeeCountResult:
    bee_count: int
    raw_candidate_count: int
    confidence: float
    method: str
    model_version: str
    coverage_fraction: float
    bee_density_per_dm2: Optional[float]
    candidates: List[BeeCandidate]
    is_calibrated: bool
    candidate_predictions: List[BeeCandidate] = field(default_factory=list)
    overlapping_bee_count: int = 0


def _load_weights(weights_path: Optional[Path]) -> Optional[Dict[str, Any]]:
    path = Path(weights_path) if weights_path is not None else _DEFAULT_WEIGHTS
    key = str(path.resolve()) if path.exists() else str(path)
    if key in _WEIGHTS_CACHE:
        return _WEIGHTS_CACHE[key]
    if not path.is_file():
        _WEIGHTS_CACHE[key] = None
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        _WEIGHTS_CACHE[key] = data if isinstance(data, dict) else None
    except Exception:
        _WEIGHTS_CACHE[key] = None
    return _WEIGHTS_CACHE[key]


def _is_valid_mlp_weights(weights: Optional[Dict[str, Any]]) -> bool:
    if not isinstance(weights, dict):
        return False
    if int(weights.get("feature_dims", 0) or 0) != FEATURE_DIMS:
        return False
    layers = weights.get("layers")
    mean = weights.get("scaler_mean")
    scale = weights.get("scaler_scale")
    if not isinstance(layers, list) or len(layers) == 0:
        return False
    if not isinstance(mean, list) or len(mean) != FEATURE_DIMS:
        return False
    if not isinstance(scale, list) or len(scale) != FEATURE_DIMS:
        return False
    return all(isinstance(ly, dict) and "W" in ly and "b" in ly for ly in layers)


def _validate_rgb(frame_rgb: Any) -> np.ndarray:
    arr = np.asarray(frame_rgb)
    if arr.ndim != 3 or arr.shape[2] != 3 or arr.shape[0] <= 0 or arr.shape[1] <= 0:
        raise ValueError(f"Expected non-empty HxWx3 RGB array, got shape {arr.shape}")
    if np.issubdtype(arr.dtype, np.floating):
        return np.clip(np.nan_to_num(arr, nan=0.0), 0.0, 255.0).astype(np.uint8)
    return arr if arr.dtype == np.uint8 else np.clip(arr, 0, 255).astype(np.uint8)


def _nms_peaks(
    resp: np.ndarray,
    thr: float,
    min_dist: float,
    mask: Optional[np.ndarray] = None,
    max_det: int = 600,
) -> Tuple[List[Tuple[int, int, float]], float]:
    nh, nw = resp.shape
    if nh < 3 or nw < 3:
        return [], 0.0
    sub_r = resp[1:-1, 1:-1]
    is_max_in = (
        (sub_r > thr)
        & (sub_r >= resp[:-2, 1:-1])
        & (sub_r >= resp[2:, 1:-1])
        & (sub_r >= resp[1:-1, :-2])
        & (sub_r >= resp[1:-1, 2:])
        & (sub_r >= resp[:-2, :-2])
        & (sub_r >= resp[:-2, 2:])
        & (sub_r >= resp[2:, :-2])
        & (sub_r >= resp[2:, 2:])
    )
    if mask is not None:
        is_max_in &= mask[1:-1, 1:-1]
    ys_in, xs_in = np.where(is_max_in)
    if ys_in.size == 0:
        return [], 0.0
    ys = ys_in + 1
    xs = xs_in + 1
    scores = resp[ys, xs]
    cap = min(ys.size, max_det * 2)
    top_idx = np.argpartition(scores, -cap)[-cap:] if ys.size > cap else np.arange(ys.size)
    order = top_idx[np.argsort(-scores[top_idx])]
    cell = max(1.0, float(min_dist))
    d2_thr = cell * cell
    grid: Dict[Tuple[int, int], List[Tuple[int, int]]] = {}
    kept: List[Tuple[int, int, float]] = []
    ys_l = ys.tolist()
    xs_l = xs.tolist()
    sc_l = scores.tolist()
    for idx in order.tolist():
        y = ys_l[idx]
        x = xs_l[idx]
        gy = int(y // cell)
        gx = int(x // cell)
        hit = False
        for ny in (gy - 1, gy, gy + 1):
            for nx in (gx - 1, gx, gx + 1):
                bucket = grid.get((ny, nx))
                if bucket:
                    for ky, kx in bucket:
                        dy_ = y - ky
                        dx_ = x - kx
                        if dy_ * dy_ + dx_ * dx_ < d2_thr:
                            hit = True
                            break
                if hit:
                    break
            if hit:
                break
        if hit:
            continue
        kept.append((y, x, float(sc_l[idx])))
        bucket = grid.get((gy, gx))
        if bucket is None:
            grid[(gy, gx)] = [(y, x)]
        else:
            bucket.append((y, x))
        if len(kept) >= max_det:
            break
    nn_norm = 0.0
    if len(kept) >= 2:
        pts = np.asarray([(k[1], k[0]) for k in kept[:200]], dtype=np.float32)
        sq = np.sum(pts * pts, axis=1)
        dsq = np.maximum(0.0, sq[:, None] + sq[None, :] - 2.0 * (pts @ pts.T))
        np.fill_diagonal(dsq, np.inf)
        nn_norm = float(np.median(np.sqrt(np.min(dsq, axis=1)))) / float(max(nw, nh))
    return kept, nn_norm


def _has_fft_periodic_grid(luma: np.ndarray, bg_luma: Optional[np.ndarray] = None) -> bool:
    h, w = luma.shape
    if bg_luma is None:
        l_img = Image.fromarray(np.clip(luma, 0.0, 255.0).astype(np.uint8), mode="L")
        bg_luma = np.asarray(l_img.filter(ImageFilter.GaussianBlur(radius=14.0)), dtype=np.float32)
    hp = luma.astype(np.float32) - bg_luma
    hp -= float(np.mean(hp))
    pwr = np.abs(np.fft.rfft2(hp)) ** 2
    ky = np.fft.fftfreq(h, d=1.0 / float(h))[:, None]
    kx = np.fft.rfftfreq(w, d=1.0 / float(w))[None, :]
    # Zero low-frequency illumination disk (ky^2 + kx^2 < 16) AND purely axial 1D edge strips (|ky| <= 1 or kx <= 1)
    freq_mask = ((ky * ky + kx * kx) >= 16.0) & (np.abs(ky) > 1.0) & (kx > 1.0)
    pwr = np.where(freq_mask, pwr, 0.0)
    flat = pwr.ravel()
    total_pwr = float(np.sum(flat))
    if flat.size >= 16 and total_pwr > 1e-9:
        if float(np.sum(np.partition(flat, -12)[-12:])) / total_pwr > 0.69:
            return True
    return False


def _has_regular_peak_lattice(
    kept: Sequence[Tuple[int, int, float]],
    h: int,
    w: int,
    rgb_arr: Optional[np.ndarray] = None,
) -> bool:
    interior = [k for k in kept if 16 <= k[0] <= h - 16 and 16 <= k[1] <= w - 16]
    if len(interior) < 24:
        return False
    if rgb_arr is not None:
        wa = (rgb_arr[::4, ::4, 0] - rgb_arr[::4, ::4, 2]) / 255.0
        p10, p90 = np.percentile(wa, (10.0, 90.0))
        if float(p90 - p10) >= 0.26 or float(np.std(wa)) >= 0.11:
            return False
    scores = np.asarray([k[2] for k in interior], dtype=np.float32)
    amp_cv = float(np.std(scores)) / max(float(np.mean(scores)), 1e-6)
    pts = np.asarray([(k[1], k[0]) for k in interior[:200]], dtype=np.float32)
    sq = np.sum(pts * pts, axis=1)
    dsq = np.maximum(0.0, sq[:, None] + sq[None, :] - 2.0 * (pts @ pts.T))
    np.fill_diagonal(dsq, np.inf)
    nns = np.sqrt(np.min(dsq, axis=1))
    return amp_cv < 0.08 and (float(np.std(nns)) / max(float(np.mean(nns)), 1e-6)) < 0.12


def _is_periodic_empty_grid(
    luma: np.ndarray,
    kept: Sequence[Tuple[int, int, float]] = (),
    bg_luma: Optional[np.ndarray] = None,
) -> bool:
    if _has_fft_periodic_grid(luma, bg_luma=bg_luma):
        return True
    h, w = luma.shape
    return _has_regular_peak_lattice(kept, h, w)


def _analyze_tile(
    rgb: np.ndarray,
    work_mask: Optional[np.ndarray],
    px_per_mm: Optional[float],
    work_dim: int,
    *,
    compute_legacy_22d: bool = False,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, Dict[str, float]]:
    oh, ow = rgb.shape[:2]
    empty_feats22 = np.zeros(22, dtype=np.float32)
    empty_boxes = np.zeros((0, 7), dtype=np.float32)
    empty_cand_feats = np.zeros((0, FEATURE_DIMS), dtype=np.float32)
    if min(oh, ow) < 32:
        return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}
    wm_full = work_mask.astype(bool) if work_mask is not None else None
    if wm_full is not None and wm_full.shape[:2] != (oh, ow):
        raise ValueError(f"comb_mask shape {wm_full.shape[:2]} != frame shape {(oh, ow)}")
    if wm_full is not None and float(np.mean(wm_full)) <= 0.005:
        return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    wdim = max(128, int(work_dim))
    stride = max(1, max(oh, ow) // (wdim * 2))
    sub = rgb[::stride, ::stride] if stride > 1 else rgb
    sh, sw = sub.shape[:2]
    scale = min(1.0, wdim / float(max(sh, sw)))
    nw, nh = max(32, int(round(sw * scale))), max(32, int(round(sh * scale)))
    arr = np.asarray(
        Image.fromarray(sub, mode="RGB").resize((nw, nh), Image.Resampling.BILINEAR)
        if (nw, nh) != (sw, sh)
        else sub,
        dtype=np.float32,
    )
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    l_std = float(np.std(luma))
    lp5, lp20, lp80, lp95 = (float(v) for v in np.percentile(luma[::2, ::2], (5.0, 20.0, 80.0, 95.0)))
    dyn = lp95 - lp5
    if l_std < 3.0 or dyn < 8.0:
        return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    bg_raw = np.asarray(
        Image.fromarray(np.clip(luma, 0.0, 255.0).astype(np.uint8), mode="L").filter(
            ImageFilter.GaussianBlur(radius=14.0)
        ),
        dtype=np.float32,
    )
    if _has_fft_periodic_grid(luma, bg_luma=bg_raw):
        return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    wm: Optional[np.ndarray] = None
    comb_frac = 1.0
    if wm_full is not None:
        wm = (
            np.asarray(
                Image.fromarray((wm_full[::stride, ::stride].astype(np.uint8) * 255), mode="L").resize(
                    (nw, nh), Image.Resampling.NEAREST
                ),
                dtype=np.uint8,
            )
            > 127
        )
        comb_frac = float(np.mean(wm))
        if comb_frac <= 0.005:
            return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    l_norm = np.clip((luma - float(np.mean(luma))) / max(l_std, 12.0) * 52.0 + 128.0, 0.0, 255.0)
    lum_img = Image.fromarray(l_norm.astype(np.uint8), mode="L")
    b1 = np.asarray(lum_img.filter(ImageFilter.BoxBlur(2)), dtype=np.float32)
    b_fine = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=2.2)), dtype=np.float32)
    b_med = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=4.5)), dtype=np.float32)
    b_bg = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=14.0)), dtype=np.float32)
    e_x2 = (
        np.asarray(
            Image.fromarray(np.clip((l_norm * l_norm) / 255.0, 0.0, 255.0).astype(np.uint8), mode="L").filter(
                ImageFilter.BoxBlur(2)
            ),
            dtype=np.float32,
        )
        * 255.0
    )
    loc_std = np.sqrt(np.maximum(0.0, e_x2 - b1 * b1))
    std_smooth = (
        np.asarray(
            Image.fromarray(np.clip(loc_std * 4.0, 0.0, 255.0).astype(np.uint8), mode="L").filter(
                ImageFilter.BoxBlur(5)
            ),
            dtype=np.float32,
        )
        / 4.0
    )
    tex_gate = (loc_std >= 4.0) & (std_smooth >= 7.0)

    dog_f = np.maximum(0.0, b_bg - b_fine)
    dog_m = np.maximum(0.0, b_bg - b_med)
    dog_bi = np.abs(b_bg - b_med)
    bp_f = np.abs(b1 - b_fine)
    bp_m = np.abs(b_fine - b_med)
    grad = np.abs(np.diff(b1, axis=1, prepend=b1[:, :1])) + np.abs(np.diff(b1, axis=0, prepend=b1[:1, :]))

    # Multi-cue response maps gated by local texture
    resp_body = np.where(tex_gate, 0.65 * dog_f + 0.35 * dog_m, 0.0)
    r_ch, g_ch, b_ch = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    dorsal = np.abs(b1 - b_med) + np.maximum(0.0, b_fine - b_bg)
    warm_amber_clipped = np.clip(r_ch - b_ch, 0.0, 120.0)
    amber_gate = np.clip((dorsal + 0.4 * grad) / 24.0, 0.0, 1.0)
    raw_overlap = dorsal + 0.22 * warm_amber_clipped * amber_gate + 0.35 * np.minimum(grad, 45.0)
    resp_overlap = np.where(
        tex_gate,
        np.asarray(
            Image.fromarray(np.clip(raw_overlap, 0.0, 255.0).astype(np.uint8), mode="L").filter(
                ImageFilter.GaussianBlur(radius=1.6)
            ),
            dtype=np.float32,
        ),
        0.0,
    )

    bee_px = (float(px_per_mm) * (nw / float(ow)) * _SCUTELLATA_BEE_LEN_MM) if (px_per_mm and px_per_mm > 0) else 0.0
    if bee_px >= 12.0:
        min_dist_primary = float(np.clip(bee_px * 0.55, 6.5, 16.0))
        min_dist_overlap = float(np.clip(bee_px * 0.38, 4.5, 11.0))
    else:
        min_dist_primary = 7.5
        min_dist_overlap = 5.0

    rb_sub = resp_body[::2, ::2]
    thr_body = max(21.0, float(np.percentile(rb_sub, 75)) + 0.70 * float(np.std(rb_sub)))
    p1_raw, nn_p1 = _nms_peaks(resp_body, thr=thr_body, min_dist=min_dist_primary, mask=wm, max_det=_MAX_TILE_PROPOSALS)

    ro_sub = resp_overlap[::2, ::2]
    thr_ov = max(30.0, float(np.percentile(ro_sub, 82)) + 0.65 * float(np.std(ro_sub)))
    p2_raw, _ = _nms_peaks(resp_overlap, thr=thr_ov, min_dist=min_dist_overlap, mask=wm, max_det=_MAX_TILE_PROPOSALS)

    p_f: List[Tuple[int, int, float]] = []
    p_m: List[Tuple[int, int, float]] = []
    p_bi: List[Tuple[int, int, float]] = []
    nn_f, nn_m = nn_p1, nn_p1
    if compute_legacy_22d:
        df_g = np.where(tex_gate, dog_f, 0.0)
        dm_g = np.where(tex_gate, dog_m, 0.0)
        db_g = np.where(tex_gate, dog_bi, 0.0)
        p_f, nn_f = _nms_peaks(df_g, thr=max(20.0, float(np.percentile(df_g[::2, ::2], 75)) + 0.75 * float(np.std(df_g[::2, ::2]))), min_dist=9.0, mask=wm)
        p_m, nn_m = _nms_peaks(dm_g, thr=max(16.0, float(np.percentile(dm_g[::2, ::2], 75)) + 0.65 * float(np.std(dm_g[::2, ::2]))), min_dist=14.0, mask=wm)
        p_bi, _ = _nms_peaks(db_g, thr=max(18.0, float(np.percentile(db_g[::2, ::2], 75)) + 0.65 * float(np.std(db_g[::2, ::2]))), min_dist=13.0, mask=wm)

    if _has_regular_peak_lattice(p1_raw, nh, nw, rgb_arr=arr) or (
        compute_legacy_22d
        and (_has_regular_peak_lattice(p_f, nh, nw, rgb_arr=arr) or _has_regular_peak_lattice(p_m, nh, nw, rgb_arr=arr))
    ):
        return empty_feats22, empty_boxes, empty_cand_feats, {"fg_frac": 0.0, "comb_frac": comb_frac, "uniform": 1.0}

    # Suppress flat dark cavities (e.g., open empty cavity patches) and their 14px DoG border halo
    flat_cav = (loc_std < 0.4) & (luma < 65.0) & (np.abs(r_ch - b_ch) < 5.0)
    cav_ok: Optional[np.ndarray] = None
    if np.any(flat_cav):
        cav_blur = np.asarray(
            Image.fromarray(flat_cav.astype(np.uint8) * 255, mode="L").filter(ImageFilter.BoxBlur(14)),
            dtype=np.float32,
        )
        cav_ok = cav_blur < 50.0
        p1_raw = [k for k in p1_raw if cav_ok[k[0], k[1]]]
        p2_raw = [k for k in p2_raw if cav_ok[k[0], k[1]]]
        if compute_legacy_22d:
            p_f = [k for k in p_f if cav_ok[k[0], k[1]]]
            p_m = [k for k in p_m if cav_ok[k[0], k[1]]]
            p_bi = [k for k in p_bi if cav_ok[k[0], k[1]]]

    # Hierarchical merge: Pass-1 body proposals + Pass-2 overlap proposals (with single-bee saddle suppression)
    proposals_meta: List[Tuple[int, int, float, float]] = [(y, x, sc, 0.0) for y, x, sc in p1_raw]
    d2_ov_thr = min_dist_overlap * min_dist_overlap
    saddle_rad = 18.0
    d2_saddle = saddle_rad * saddle_rad
    cell_ov = max(1.0, saddle_rad)
    p1_grid: Dict[Tuple[int, int], List[Tuple[int, int, float]]] = {}
    for py, px, sc_b in p1_raw:
        key = (int(py // cell_ov), int(px // cell_ov))
        bucket = p1_grid.get(key)
        if bucket is None:
            p1_grid[key] = [(py, px, sc_b)]
        else:
            bucket.append((py, px, sc_b))
    for py, px, sc in p2_raw:
        gy, gx = int(py // cell_ov), int(px // cell_ov)
        hit = False
        b1_p = float(b1[py, px])
        ov_p = float(resp_overlap[py, px])
        for ny in (gy - 1, gy, gy + 1):
            for nx in (gx - 1, gx, gx + 1):
                bucket = p1_grid.get((ny, nx))
                if bucket:
                    for ky, kx, sc_b in bucket:
                        dy_ = py - ky
                        dx_ = px - kx
                        d2 = dy_ * dy_ + dx_ * dx_
                        if d2 < d2_ov_thr:
                            hit = True
                            break
                        # Suppress Pass-2 peaks on the bright amber abdomen of the *same* isolated large bee
                        # when connected continuously (no separating dark outline valley) to a strong dark-rim Pass-1 peak.
                        if d2 < d2_saddle and sc_b >= 0.60 * sc and b1_p > float(b1[ky, kx]) + 40.0:
                            b1_k = float(b1[ky, kx])
                            ov_k = float(resp_overlap[ky, kx])
                            min_end = ov_k if ov_k < ov_p else ov_p
                            seg_ok = True
                            for t in (0.25, 0.50, 0.75):
                                sy = int(round(ky + t * dy_))
                                sx = int(round(kx + t * dx_))
                                if (
                                    float(b1[sy, sx]) < b1_k + 15.0
                                    or float(resp_overlap[sy, sx]) < 0.60 * min_end
                                    or float(loc_std[sy, sx]) < 6.0
                                ):
                                    seg_ok = False
                                    break
                            if seg_ok:
                                hit = True
                                break
                if hit:
                    break
            if hit:
                break
        if hit:
            continue
        proposals_meta.append((py, px, 0.65 * sc, 1.0))

    if len(proposals_meta) > _MAX_TILE_PROPOSALS:
        proposals_meta.sort(key=lambda item: item[2], reverse=True)
        proposals_meta = proposals_meta[:_MAX_TILE_PROPOSALS]

    fg_mask = ((dog_m > 16.0) | ((np.abs(b_bg - b_fine) > 20.0) & (resp_overlap > 32.0))) & tex_gate
    if cav_ok is not None:
        fg_mask &= cav_ok
    fg_frac = float(np.mean(fg_mask))
    if bee_px >= 32.0:
        box_px = min(float(min(nw, nh)) * 0.35, max(24.0, bee_px))
    elif len(p1_raw) >= 95:
        box_px = max(16.0, nn_p1 * max(nw, nh) * 0.9 if nn_p1 > 0 else 22.0)
    elif len(p1_raw) >= 8:
        box_px = max(20.0, nn_p1 * max(nw, nh) * 0.85 if nn_p1 > 0 else 26.0)
    else:
        box_px = max(24.0, float(min(nw, nh)) * 0.10)

    hw = min(0.25, max(0.012, (box_px * 0.5) / float(nw)))
    hh = min(0.25, max(0.012, (box_px * 0.5) / float(nh)))

    if proposals_meta:
        grad_u8 = Image.fromarray(np.clip(grad, 0.0, 255.0).astype(np.uint8), mode="L")
        grad_fine = np.asarray(grad_u8.filter(ImageFilter.BoxBlur(1)), dtype=np.float32)
        grad_med = np.asarray(grad_u8.filter(ImageFilter.BoxBlur(3)), dtype=np.float32)
        resp_comb = np.maximum(resp_body, 0.5 * resp_overlap)
        resp_nbr_mean = np.asarray(
            Image.fromarray(np.clip(resp_comb, 0.0, 255.0).astype(np.uint8), mode="L").filter(ImageFilter.BoxBlur(5)),
            dtype=np.float32,
        )
        tile_loc_std = max(float(np.mean(loc_std)), 8.0)

        ys_idx = np.asarray([p[0] for p in proposals_meta], dtype=np.intp)
        xs_idx = np.asarray([p[1] for p in proposals_meta], dtype=np.intp)
        raw_scores = np.asarray([p[2] for p in proposals_meta], dtype=np.float32)
        is_sec = np.asarray([p[3] for p in proposals_meta], dtype=np.float32)

        r_p = r_ch[ys_idx, xs_idx]
        g_p = g_ch[ys_idx, xs_idx]
        b_p = b_ch[ys_idx, xs_idx]

        n_prop = len(proposals_meta)
        cand_feats = np.zeros((n_prop, FEATURE_DIMS), dtype=np.float32)
        cand_feats[:, 0] = dog_f[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 1] = dog_m[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 2] = dog_bi[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 3] = resp_overlap[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 4] = bp_f[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 5] = bp_m[ys_idx, xs_idx] / tile_loc_std
        cand_feats[:, 6] = l_norm[ys_idx, xs_idx] / 255.0
        cand_feats[:, 7] = (b1[ys_idx, xs_idx] - b_med[ys_idx, xs_idx]) / 64.0
        cand_feats[:, 8] = (b_fine[ys_idx, xs_idx] - b_bg[ys_idx, xs_idx]) / 64.0
        cand_feats[:, 9] = loc_std[ys_idx, xs_idx] / 64.0
        cand_feats[:, 10] = std_smooth[ys_idx, xs_idx] / 64.0
        cand_feats[:, 11] = np.clip(
            resp_comb[ys_idx, xs_idx] / np.maximum(resp_nbr_mean[ys_idx, xs_idx], 1.0), 0.0, 5.0
        )
        cand_feats[:, 12] = (r_p - b_p) / 255.0
        cand_feats[:, 13] = (r_p + g_p - 2.0 * b_p) / 510.0
        cand_feats[:, 14] = (np.maximum(np.maximum(r_p, g_p), b_p) - np.minimum(np.minimum(r_p, g_p), b_p)) / 255.0
        cand_feats[:, 15] = grad_fine[ys_idx, xs_idx] / 64.0
        cand_feats[:, 16] = grad_med[ys_idx, xs_idx] / 64.0
        cand_feats[:, 20] = is_sec
        cand_feats[:, 21] = float(comb_frac)
        cand_feats[:, 22] = float(fg_frac)
        cand_feats[:, 23] = float(l_std / 128.0)

        cx_arr = np.clip(xs_idx.astype(np.float32) / float(nw), 0.0, 1.0)
        cy_arr = np.clip(ys_idx.astype(np.float32) / float(nh), 0.0, 1.0)
        boxes = np.empty((n_prop, 7), dtype=np.float32)
        boxes[:, 0] = np.maximum(0.0, cx_arr - hw)
        boxes[:, 1] = np.maximum(0.0, cy_arr - hh)
        boxes[:, 2] = np.minimum(1.0, cx_arr + hw)
        boxes[:, 3] = np.minimum(1.0, cy_arr + hh)
        boxes[:, 4] = cx_arr
        boxes[:, 5] = cy_arr
        boxes[:, 6] = raw_scores
    else:
        boxes = empty_boxes
        cand_feats = empty_cand_feats

    if compute_legacy_22d:
        feats22 = np.array(
            [
                float(len(p_f)),
                float(len(p_m)),
                float(len(p_bi)),
                math.log1p(len(p_f)),
                math.log1p(len(p_m)),
                math.log1p(len(p_bi)),
                float(len(p_f)) / 200.0,
                float(len(p1_raw)),
                float(np.mean((dog_f > 22.0) & tex_gate)),
                fg_frac,
                float(np.mean(((r_ch - b_ch) > 35.0) & tex_gate)),
                float(np.mean((l_norm < 70.0) & ((b_med - b1) > 8.0))),
                float(np.mean(np.where(tex_gate, bp_f, 0.0))) / 20.0,
                float(np.mean(np.where(tex_gate, bp_m, 0.0))) / 20.0,
                float(np.mean(grad > 20.0)),
                lp20 / 255.0,
                lp80 / 255.0,
                nn_f,
                nn_m,
                float(len(p_m)) / 100.0,
                l_std / 128.0,
                comb_frac,
            ],
            dtype=np.float32,
        )
    else:
        feats22 = empty_feats22
    return feats22, boxes, cand_feats, {"fg_frac": fg_frac, "comb_frac": comb_frac, "uniform": 0.0}


def _populate_frame_spatial_context_and_build(
    boxes: np.ndarray,
    cand_feats: np.ndarray,
) -> List[BeeCandidate]:
    """
    Compute frame-level spatial overlap context features (indices 17, 18, 19),
    assign `overlap_tier` (`isolated`, `overlapping`, `clustered`), and construct
    `BeeCandidate` instances. Assumes `boxes` and `cand_feats` are sorted descending by raw score.
    """
    n = boxes.shape[0]
    if n == 0:
        return []

    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    cx = boxes[:, 4]
    cy = boxes[:, 5]
    raw_sc = boxes[:, 6]
    pts = boxes[:, 4:6]
    r_i = np.maximum(0.006, 0.25 * ((x2 - x1) + (y2 - y1)))

    if n >= 2:
        sq_norm = np.sum(pts * pts, axis=1)
        dsq = np.maximum(0.0, sq_norm[:, None] + sq_norm[None, :] - 2.0 * (pts @ pts.T))
        dist = np.sqrt(dsq)

        # Nearest higher-scoring candidate (strictly lower index in score-descending order)
        lower_tri = np.tri(n, k=-1, dtype=bool)
        nn_higher = np.min(np.where(lower_tri, dist, np.inf), axis=1)
        nn_higher[0] = 1.0
        nn_higher = np.clip(nn_higher, 0.0, 1.0)

        np.fill_diagonal(dist, np.inf)
        nn_any = np.min(dist, axis=1)
        cnt_1p5r = np.count_nonzero(dist <= (1.5 * r_i)[:, None], axis=1).astype(np.float32)
        cnt_2p5r = np.count_nonzero(dist <= (2.5 * r_i)[:, None], axis=1).astype(np.float32)

        max_r = float(np.max(r_i))
        pi, pj = np.where(dist < (2.5 * max_r))
        max_iou = np.zeros(n, dtype=np.float32)
        if pi.size > 0:
            ix1 = np.maximum(x1[pi], x1[pj])
            iy1 = np.maximum(y1[pi], y1[pj])
            ix2 = np.minimum(x2[pi], x2[pj])
            iy2 = np.minimum(y2[pi], y2[pj])
            inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
            pos_m = inter > 0.0
            if np.any(pos_m):
                pi_p = pi[pos_m]
                pj_p = pj[pos_m]
                inter_p = inter[pos_m]
                areas = np.maximum(1e-8, (x2 - x1) * (y2 - y1))
                ious = inter_p / np.maximum(1e-8, areas[pi_p] + areas[pj_p] - inter_p)
                np.maximum.at(max_iou, pi_p, ious)
    else:
        nn_higher = np.ones(n, dtype=np.float32)
        nn_any = np.ones(n, dtype=np.float32)
        cnt_1p5r = np.zeros(n, dtype=np.float32)
        cnt_2p5r = np.zeros(n, dtype=np.float32)
        max_iou = np.zeros(n, dtype=np.float32)

    cand_feats[:, 17] = nn_higher
    cand_feats[:, 18] = cnt_1p5r
    cand_feats[:, 19] = cnt_2p5r

    is_sec_l = (cand_feats[:, 20] > 0.5).tolist()
    c15_l = cnt_1p5r.tolist()
    c25_l = cnt_2p5r.tolist()
    miou_l = max_iou.tolist()
    nnd_l = nn_any.tolist()
    ri_l = r_i.tolist()
    x1_l = np.round(x1, 5).tolist()
    y1_l = np.round(y1, 5).tolist()
    x2_l = np.round(x2, 5).tolist()
    y2_l = np.round(y2, 5).tolist()
    cx_l = np.round(cx, 5).tolist()
    cy_l = np.round(cy, 5).tolist()
    sc_l = raw_sc.tolist()

    out: List[BeeCandidate] = []
    for idx in range(n):
        if c15_l[idx] >= 2.0 or (c25_l[idx] >= 3.0 and miou_l[idx] > 0.08):
            tier: Literal["isolated", "overlapping", "clustered"] = "clustered"
        elif miou_l[idx] > 0.02 or nnd_l[idx] <= 1.55 * ri_l[idx] or is_sec_l[idx]:
            tier = "overlapping"
        else:
            tier = "isolated"
        cx_v = cx_l[idx]
        cy_v = cy_l[idx]
        sc_v = sc_l[idx]
        conf_prior = round(max(0.25, min(0.98, 0.35 + sc_v / 110.0)), 4)
        out.append(
            BeeCandidate(
                x1_norm=min(cx_v, x1_l[idx]),
                y1_norm=min(cy_v, y1_l[idx]),
                x2_norm=max(cx_v, x2_l[idx]),
                y2_norm=max(cy_v, y2_l[idx]),
                cx_norm=cx_v,
                cy_norm=cy_v,
                confidence=conf_prior,
                is_bee=True,
                overlap_tier=tier,
                candidate_score=round(sc_v, 4),
                candidate_id=idx,
            )
        )
    return out


def _assign_overlap_tiers_boxes(candidates: List[BeeCandidate]) -> List[BeeCandidate]:
    """Assign `overlap_tier` (preserving `is_bee`, `caste`, `confidence`, `candidate_id`) over a candidate set."""
    n = len(candidates)
    if n == 0:
        return []
    x1 = np.asarray([c.x1_norm for c in candidates], dtype=np.float32)
    y1 = np.asarray([c.y1_norm for c in candidates], dtype=np.float32)
    x2 = np.asarray([c.x2_norm for c in candidates], dtype=np.float32)
    y2 = np.asarray([c.y2_norm for c in candidates], dtype=np.float32)
    pts = np.asarray([[c.cx_norm, c.cy_norm] for c in candidates], dtype=np.float32)
    r_i = np.maximum(0.006, 0.25 * ((x2 - x1) + (y2 - y1)))

    if n >= 2:
        sq_norm = np.sum(pts * pts, axis=1)
        dsq = np.maximum(0.0, sq_norm[:, None] + sq_norm[None, :] - 2.0 * (pts @ pts.T))
        dist = np.sqrt(dsq)
        np.fill_diagonal(dist, np.inf)
        nn_any = np.min(dist, axis=1)
        cnt_1p5r = np.count_nonzero(dist <= (1.5 * r_i)[:, None], axis=1)
        cnt_2p5r = np.count_nonzero(dist <= (2.5 * r_i)[:, None], axis=1)
        max_r = float(np.max(r_i))
        pi, pj = np.where(dist < (2.5 * max_r))
        max_iou = np.zeros(n, dtype=np.float32)
        if pi.size > 0:
            ix1 = np.maximum(x1[pi], x1[pj])
            iy1 = np.maximum(y1[pi], y1[pj])
            ix2 = np.minimum(x2[pi], x2[pj])
            iy2 = np.minimum(y2[pi], y2[pj])
            inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
            pos_m = inter > 0.0
            if np.any(pos_m):
                pi_p = pi[pos_m]
                pj_p = pj[pos_m]
                inter_p = inter[pos_m]
                areas = np.maximum(1e-8, (x2 - x1) * (y2 - y1))
                ious = inter_p / np.maximum(1e-8, areas[pi_p] + areas[pj_p] - inter_p)
                np.maximum.at(max_iou, pi_p, ious)
    else:
        nn_any = np.ones(n, dtype=np.float32)
        cnt_1p5r = np.zeros(n, dtype=np.int32)
        cnt_2p5r = np.zeros(n, dtype=np.int32)
        max_iou = np.zeros(n, dtype=np.float32)

    out: List[BeeCandidate] = []
    for idx, cd in enumerate(candidates):
        if cnt_1p5r[idx] >= 2 or (cnt_2p5r[idx] >= 3 and max_iou[idx] > 0.08):
            tier: Literal["isolated", "overlapping", "clustered"] = "clustered"
        elif max_iou[idx] > 0.02 or nn_any[idx] <= 1.55 * r_i[idx]:
            tier = "overlapping"
        else:
            tier = "isolated"
        out.append(
            BeeCandidate(
                x1_norm=cd.x1_norm,
                y1_norm=cd.y1_norm,
                x2_norm=cd.x2_norm,
                y2_norm=cd.y2_norm,
                cx_norm=cd.cx_norm,
                cy_norm=cd.cy_norm,
                confidence=cd.confidence,
                caste=cd.caste,
                is_bee=cd.is_bee,
                overlap_tier=tier,
                candidate_score=cd.candidate_score if cd.candidate_score > 0.0 else cd.confidence,
                candidate_id=cd.candidate_id if cd.candidate_id is not None else idx,
            )
        )
    return out


def _extract_candidates_internal(
    rgb: np.ndarray,
    *,
    px_per_mm: Optional[float] = None,
    comb_mask: Optional[np.ndarray] = None,
    max_work_dim: int = 320,
    compute_legacy_22d: bool = False,
) -> Tuple[np.ndarray, List[BeeCandidate], np.ndarray, Dict[str, Any]]:
    oh, ow = rgb.shape[:2]
    if comb_mask is not None and comb_mask.shape[:2] != (oh, ow):
        raise ValueError(f"comb_mask shape {comb_mask.shape[:2]} != frame shape {(oh, ow)}")
    empty22 = np.zeros(22, dtype=np.float32)
    empty_feats = np.zeros((0, FEATURE_DIMS), dtype=np.float32)
    if min(oh, ow) < 32 or (comb_mask is not None and float(np.mean(comb_mask.astype(bool))) <= 0.005):
        return empty22, [], empty_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    if max(oh, ow) < 1200:
        wdim = min(max(int(max_work_dim), 384), 480)
        f22, boxes, cfeats, stats = _analyze_tile(
            rgb, comb_mask, px_per_mm, wdim, compute_legacy_22d=compute_legacy_22d
        )
        if stats["uniform"] > 0.5 or boxes.shape[0] == 0:
            return f22, [], empty_feats, stats
        order = np.argsort(-boxes[:, 6])[:_MAX_FRAME_PROPOSALS]
        sorted_boxes = np.ascontiguousarray(boxes[order], dtype=np.float32)
        sorted_feats = np.ascontiguousarray(cfeats[order], dtype=np.float32)
        cands = _populate_frame_spatial_context_and_build(sorted_boxes, sorted_feats)
        return f22, cands, sorted_feats, stats

    # >=1200px: single anti-aliased BOX downsample to 2*wdim, then 2x2 tiles with seam-only dedup
    wdim = min(max(int(max_work_dim), 320), 360)
    target_long = 2 * wdim
    scale_full = min(1.0, float(target_long) / float(max(oh, ow)))
    fw = max(64, int(round(ow * scale_full)))
    fh = max(64, int(round(oh * scale_full)))
    work_rgb = np.asarray(
        Image.fromarray(rgb, mode="RGB").resize((fw, fh), Image.Resampling.BOX),
        dtype=np.uint8,
    )
    work_mask_full = (
        np.asarray(
            Image.fromarray((comb_mask.astype(np.uint8) * 255), mode="L").resize(
                (fw, fh), Image.Resampling.NEAREST
            ),
            dtype=np.uint8,
        )
        > 127
        if comb_mask is not None
        else None
    )
    px_per_mm_work = (float(px_per_mm) * (fw / float(ow))) if (px_per_mm and px_per_mm > 0) else None
    my, mx = fh // 2, fw // 2
    tile_feats22: List[np.ndarray] = []
    fg_vals: List[float] = []
    comb_vals: List[float] = []
    box_blocks: List[np.ndarray] = []
    feat_blocks: List[np.ndarray] = []
    tid_blocks: List[np.ndarray] = []

    tile_id = 0
    for r0, r1, fy0, fy1 in ((0, my, 0.0, 0.5), (my, fh, 0.5, 1.0)):
        for c0, c1, fx0, fx1 in ((0, mx, 0.0, 0.5), (mx, fw, 0.5, 1.0)):
            tm = work_mask_full[r0:r1, c0:c1] if work_mask_full is not None else None
            tf22, tboxes, tfeats, ts = _analyze_tile(
                work_rgb[r0:r1, c0:c1], tm, px_per_mm_work, wdim, compute_legacy_22d=compute_legacy_22d
            )
            if ts["uniform"] < 0.5:
                tile_feats22.append(tf22)
            fg_vals.append(ts["fg_frac"])
            comb_vals.append(ts["comb_frac"])
            if tboxes.shape[0] > 0:
                dx_span = np.float32(fx1 - fx0)
                dy_span = np.float32(fy1 - fy0)
                tboxes[:, 0] = fx0 + tboxes[:, 0] * dx_span
                tboxes[:, 2] = fx0 + tboxes[:, 2] * dx_span
                tboxes[:, 4] = fx0 + tboxes[:, 4] * dx_span
                tboxes[:, 1] = fy0 + tboxes[:, 1] * dy_span
                tboxes[:, 3] = fy0 + tboxes[:, 3] * dy_span
                tboxes[:, 5] = fy0 + tboxes[:, 5] * dy_span
                box_blocks.append(tboxes)
                feat_blocks.append(tfeats)
                tid_blocks.append(np.full(tboxes.shape[0], tile_id, dtype=np.int32))
            tile_id += 1

    if not tile_feats22 or not box_blocks:
        return empty22, [], empty_feats, {"fg_frac": 0.0, "comb_frac": 0.0, "uniform": 1.0}

    all_boxes = np.concatenate(box_blocks, axis=0)
    all_feats = np.concatenate(feat_blocks, axis=0)
    all_tids = np.concatenate(tid_blocks, axis=0)

    # Sort descending by raw multi-cue response and perform seam-only cross-tile deduplication
    order = np.argsort(-all_boxes[:, 6])
    cx_all = all_boxes[:, 4].tolist()
    cy_all = all_boxes[:, 5].tolist()
    tid_all = all_tids.tolist()

    kept_idx: List[int] = []
    seam_kept: List[Tuple[float, float, int]] = []
    for idx in order.tolist():
        cx_v = cx_all[idx]
        cy_v = cy_all[idx]
        tid = tid_all[idx]
        if abs(cx_v - 0.5) <= _SEAM_BAND_NORM or abs(cy_v - 0.5) <= _SEAM_BAND_NORM:
            dup = False
            for kx, ky, kt in seam_kept:
                if kt != tid:
                    dx_ = cx_v - kx
                    dy_ = cy_v - ky
                    if dx_ * dx_ + dy_ * dy_ < _SEAM_DEDUP_D2_NORM:
                        dup = True
                        break
            if dup:
                continue
            seam_kept.append((cx_v, cy_v, tid))
        kept_idx.append(idx)
        if len(kept_idx) >= _MAX_FRAME_PROPOSALS:
            break

    idx_arr = np.asarray(kept_idx, dtype=np.intp)
    kept_boxes = np.ascontiguousarray(all_boxes[idx_arr], dtype=np.float32)
    cand_feats = np.ascontiguousarray(all_feats[idx_arr], dtype=np.float32)
    kept_cands = _populate_frame_spatial_context_and_build(kept_boxes, cand_feats)
    frame_f22 = (
        np.mean(np.stack(tile_feats22, axis=0), axis=0).astype(np.float32)
        if compute_legacy_22d
        else empty22
    )
    stats: Dict[str, Any] = {
        "fg_frac": float(np.mean(fg_vals)),
        "comb_frac": float(np.mean(comb_vals)),
        "uniform": 0.0,
        "_tile_feats": tile_feats22,
    }
    return frame_f22, kept_cands, cand_feats, stats


def extract_bee_candidates_and_features(
    frame_rgb: np.ndarray,
    *,
    px_per_mm: Optional[float] = None,
    comb_mask: Optional[np.ndarray] = None,
    max_work_dim: int = 320,
) -> Tuple[List[BeeCandidate], np.ndarray, Dict[str, Any]]:
    """Extract per-candidate normalized boxes and `(N, 24)` feature matrix for training & inference."""
    rgb = _validate_rgb(frame_rgb)
    f22, cands, cand_feats, stats = _extract_candidates_internal(
        rgb, px_per_mm=px_per_mm, comb_mask=comb_mask, max_work_dim=max_work_dim, compute_legacy_22d=False
    )
    stats["frame_feats_22d"] = f22
    return cands, cand_feats, stats


def extract_bee_features_and_peaks(
    frame_rgb: np.ndarray,
    *,
    px_per_mm: Optional[float] = None,
    comb_mask: Optional[np.ndarray] = None,
    max_work_dim: int = 320,
) -> Tuple[np.ndarray, List[BeeCandidate], Dict[str, Any]]:
    """Backward-compatible helper returning `(frame_feats_22d, candidates, stats)`."""
    rgb = _validate_rgb(frame_rgb)
    f22, cands, _, stats = _extract_candidates_internal(
        rgb, px_per_mm=px_per_mm, comb_mask=comb_mask, max_work_dim=max_work_dim, compute_legacy_22d=True
    )
    return f22, cands, stats


def _mlp_predict_probs(cand_feats: np.ndarray, weights: Dict[str, Any]) -> np.ndarray:
    """Vectorized pure-NumPy MLP forward pass returning `P(is_bee | x_i)` in `(0, 1)`."""
    mean = np.asarray(weights["scaler_mean"], dtype=np.float64)
    scale = np.maximum(np.asarray(weights["scaler_scale"], dtype=np.float64), 1e-6)
    h = np.clip((cand_feats.astype(np.float64) - mean) / scale, -5.0, 5.0)
    layers = weights["layers"]
    for idx, layer in enumerate(layers):
        W = np.asarray(layer["W"], dtype=np.float64)
        b = np.asarray(layer["b"], dtype=np.float64)
        h = h @ W + b
        act = str(layer.get("activation") or ("sigmoid" if idx == len(layers) - 1 else "relu")).lower()
        if act == "relu":
            h = np.maximum(0.0, h)
        elif act == "tanh":
            h = np.tanh(h)
        elif act in ("sigmoid", "logistic"):
            h = 1.0 / (1.0 + np.exp(-np.clip(h, -30.0, 30.0)))
    probs = h.reshape(-1)
    return np.clip(probs, 1e-4, 1.0 - 1e-6)


def _heuristic_predict_probs(cand_feats: np.ndarray) -> np.ndarray:
    """Deterministic heuristic per-candidate `P(is_bee)` when MLP weights are unavailable/legacy."""
    dog_f = cand_feats[:, 0]
    dog_m = cand_feats[:, 1]
    dog_bi = cand_feats[:, 2]
    resp_ov = cand_feats[:, 3]
    loc_std_s = cand_feats[:, 9]
    peak_nbr = cand_feats[:, 11]
    chroma = cand_feats[:, 14]
    grad_fine = cand_feats[:, 15]
    is_sec = cand_feats[:, 20]
    fg_frac = cand_feats[:, 22]

    primary_sig = 0.50 * dog_f + 0.45 * dog_m + 0.15 * dog_bi
    ov_sig = 0.45 * resp_ov + 1.15 * grad_fine + 0.70 * chroma
    z_primary = -2.15 + 0.92 * primary_sig + 0.45 * (peak_nbr - 1.0) + 1.05 * loc_std_s + 2.20 * fg_frac
    z_overlap = -3.10 + 0.65 * ov_sig + 0.45 * (peak_nbr - 1.0) + 1.15 * loc_std_s + 2.60 * fg_frac
    z = np.where(is_sec > 0.5, z_overlap, z_primary)
    probs = 1.0 / (1.0 + np.exp(-np.clip(z.astype(np.float64), -20.0, 20.0)))
    return np.clip(probs, 1e-4, 0.99)


def count_bees_in_frame(
    frame_rgb: np.ndarray,
    *,
    px_per_mm: Optional[float] = None,
    comb_mask: Optional[np.ndarray] = None,
    weights_path: Optional[Path] = None,
    max_work_dim: int = 320,
    tier2_detections: Optional[Sequence[Any]] = None,
) -> BeeCountResult:
    """Count adult bees in an RGB frame (Tier-2 pass-through or candidate-level Tier-1)."""
    rgb = _validate_rgb(frame_rgb)
    orig_h, orig_w = rgb.shape[:2]

    if tier2_detections:
        raw_cands: List[BeeCandidate] = []
        for d in tier2_detections:
            g = (
                (lambda k, df=None, _d=d: _d.get(k, df))
                if isinstance(d, dict)
                else (lambda k, df=None, _d=d: getattr(_d, k, df))
            )
            vals = [g("x1_norm"), g("y1_norm"), g("x2_norm"), g("y2_norm")]
            if None in vals:
                continue
            fx1, fy1, fx2, fy2 = (_clamp01(float(v)) for v in vals)
            x1, x2 = min(fx1, fx2), max(fx1, fx2)
            y1, y2 = min(fy1, fy2), max(fy1, fy2)
            cx = 0.5 * (x1 + x2)
            cy = 0.5 * (y1 + y2)
            raw_conf = g("confidence", g("calibrated_conf", 0.9))
            conf = max(1e-4, min(1.0, float(raw_conf if raw_conf is not None else 0.9)))
            raw_caste = str(g("caste", g("class_name", "adult_bee")) or "adult_bee").strip().lower()
            caste: Literal["adult_bee", "worker", "drone", "queen"] = (
                raw_caste if raw_caste in ("adult_bee", "worker", "drone", "queen") else "adult_bee"  # type: ignore[assignment]
            )
            raw_cands.append(
                BeeCandidate(
                    x1_norm=x1,
                    y1_norm=y1,
                    x2_norm=x2,
                    y2_norm=y2,
                    cx_norm=cx,
                    cy_norm=cy,
                    confidence=conf,
                    caste=caste,
                    is_bee=True,
                    candidate_score=conf,
                )
            )
        cands = _assign_overlap_tiers_boxes(raw_cands)
        ov_cnt = sum(1 for c in cands if c.overlap_tier in ("overlapping", "clustered"))
        cov = min(1.0, sum(max(0.0, c.x2_norm - c.x1_norm) * max(0.0, c.y2_norm - c.y1_norm) for c in cands))
        dens = (
            round(len(cands) / max(((orig_w / px_per_mm) * (orig_h / px_per_mm)) / 10000.0, 1e-4), 2)
            if (px_per_mm and px_per_mm > 0)
            else None
        )
        return BeeCountResult(
            bee_count=len(cands),
            raw_candidate_count=len(cands),
            confidence=0.92 if cands else 0.9,
            method="yolo_p2_pass2",
            model_version="yolo11n-p2",
            coverage_fraction=round(cov, 4),
            bee_density_per_dm2=dens,
            candidates=cands,
            is_calibrated=True,
            candidate_predictions=list(cands),
            overlapping_bee_count=ov_cnt,
        )

    weights = _load_weights(weights_path)
    use_mlp = _is_valid_mlp_weights(weights)
    _, proposals, cand_feats, stats = _extract_candidates_internal(
        rgb, px_per_mm=px_per_mm, comb_mask=comb_mask, max_work_dim=max_work_dim, compute_legacy_22d=False
    )

    if use_mlp and weights is not None:
        method = "calibrated_density_blob_v1"
        ver = str(weights.get("model_version", "bee-counter-v2.0"))
        calibrated = True
        dec_thr = max(0.40, float(weights.get("decision_threshold", 0.50)))
    else:
        method = "heuristic_blob_v1"
        ver = "heuristic-v2.0"
        calibrated = False
        dec_thr = 0.50

    if stats["uniform"] > 0.5 or len(proposals) == 0 or (stats["fg_frac"] < 0.0032 and (len(proposals) <= 12 or stats["fg_frac"] < 0.0030)):
        return BeeCountResult(
            bee_count=0,
            raw_candidate_count=0,
            confidence=0.95,
            method=method,
            model_version=ver,
            coverage_fraction=0.0,
            bee_density_per_dm2=0.0 if px_per_mm else None,
            candidates=[],
            is_calibrated=calibrated,
            candidate_predictions=[],
            overlapping_bee_count=0,
        )

    probs = _mlp_predict_probs(cand_feats, weights) if (use_mlp and weights is not None) else _heuristic_predict_probs(cand_feats)
    probs_l = [round(max(1e-4, min(1.0, float(p))), 4) for p in probs.tolist()]

    scored_all: List[BeeCandidate] = [
        BeeCandidate(
            x1_norm=cd.x1_norm,
            y1_norm=cd.y1_norm,
            x2_norm=cd.x2_norm,
            y2_norm=cd.y2_norm,
            cx_norm=cd.cx_norm,
            cy_norm=cd.cy_norm,
            confidence=p_i,
            caste=cd.caste,
            is_bee=(p_i >= dec_thr),
            overlap_tier=cd.overlap_tier,
            candidate_score=cd.candidate_score,
            candidate_id=cd.candidate_id,
        )
        for cd, p_i in zip(proposals, probs_l)
    ]

    # Sort descending by calibrated confidence and recompute overlap_tier strictly over positive bees
    # so rejected negative proposals never inflate overlap_tier / overlapping_bee_count.
    scored_all.sort(key=lambda c: c.confidence, reverse=True)
    pos_cands = [c for c in scored_all if c.is_bee][:_MAX_POSITIVE_CANDIDATES]
    neg_cands = [c for c in scored_all if not c.is_bee]
    positive_bees = _assign_overlap_tiers_boxes(pos_cands) if pos_cands else []
    if positive_bees and neg_cands:
        candidate_predictions = sorted(positive_bees + neg_cands, key=lambda c: c.confidence, reverse=True)
        positive_bees = [c for c in candidate_predictions if c.is_bee]
    else:
        candidate_predictions = list(positive_bees) if positive_bees else list(neg_cands)

    pred_cnt = len(positive_bees)
    raw_cnt = len(candidate_predictions)
    ov_cnt = sum(1 for c in positive_bees if c.overlap_tier in ("overlapping", "clustered"))

    if pred_cnt > 0:
        conf = round(sum(c.confidence for c in positive_bees) / float(pred_cnt), 4)
        cov = min(
            1.0,
            max(
                sum(max(0.0, c.x2_norm - c.x1_norm) * max(0.0, c.y2_norm - c.y1_norm) for c in positive_bees),
                float(stats["fg_frac"]),
            ),
        )
    else:
        conf = 0.88
        cov = 0.0

    dens = (
        round(
            pred_cnt / max((((orig_w / px_per_mm) * (orig_h / px_per_mm)) / 10000.0) * max(float(stats["comb_frac"]), 0.1), 1e-4),
            2,
        )
        if (px_per_mm and px_per_mm > 0)
        else None
    )
    return BeeCountResult(
        bee_count=pred_cnt,
        raw_candidate_count=raw_cnt,
        confidence=conf,
        method=method,
        model_version=ver,
        coverage_fraction=round(cov, 4),
        bee_density_per_dm2=dens,
        candidates=positive_bees,
        is_calibrated=calibrated,
        candidate_predictions=candidate_predictions,
        overlapping_bee_count=ov_cnt,
    )
