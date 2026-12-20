"""
FrameSense 3-Pass Class-Aware Core Engine (FS-3PASS-v4.0 / PRD-15)
==================================================================
Orchestrates the strictly isolated 3-pass honeycomb analysis pipeline:
  - Stage 0: Unified `OpticalQualityGate` -> Mode A (`<1600px`) vs Mode B (`>=1600px`)
  - Layer 1: Comb surface segmentation (`segment_comb_area`) + glare/shadow mask
  - Pass 2 : Adult bee census on **Original RGB ONLY** + inscribed-ellipse
             `bee_occlusion_mask` (`rx = 0.45*w, ry = 0.45*h`)
  - Pass 1 : 8-class comb & brood census on **Original RGB ONLY**, occlusion-dropped
             cell centers, exact hexagonal Voronoi cell area `A_cell`, 100%-summed
             `visible_area_percentages` & `frame_area_percentages`, and
             occlusion-corrected `brood_solidity_pct`
  - Pass 3 : **Mode B ONLY** — Hybrid Raw + Tile-Local CLAHE (`clip=2.0, grid=8`)
             SAHI (`640x640, overlap=0.20`) with comb/bee tile pruning,
             Weighted Boxes Fusion (WBF), `6.5s` deadline guard, and COLOSS
             95% Wilson Score CI + IPM tiering.

Zero fabrication: when pluggable detector callbacks are omitted (`None`), no
synthetic detections are emitted.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass, field
import math
import time
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Literal, Optional, Sequence, Tuple

import numpy as np

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

from .framesense import segment_comb_area
from .framesense_render import render_framesense_overlay
from .framesense_schema import (
    EGG_MIN_PX_PER_MM,
    EGG_PARALLAX_ZONE_RADIUS_NORM,
    PASS1_BROOD_CLASSES,
    PASS1_COMB_CLASSES,
    PASS1_RESERVE_CLASSES,
    PASS3_ISSUE_CLASSES,
    PEST_MIN_PX_PER_MM,
    PipelineMode,
    QUEEN_MIN_PX_PER_MM,
    ResolutionMode,
    SCHEMA_VERSION,
    SCUTELLATA_CELL_PITCH_MM,
    TargetStatus,
    normalize_comb_class,
    normalize_issue_class,
)
from .iot_edge_runner import apply_clahe_luminance, generate_sahi_tiles
from .optical_gate import OpticalGateReport, OpticalQualityGate, _resize_bilinear_rgb
from .scientific_metrics import (
    CLINICAL_DISCLOSURE,
    classify_coloss_varroa_tier,
    compute_wilson_ci_95,
)

# Per-class (raw_weight, clahe_weight) branch fusion priors (PRD-15 §2.6)
DEFAULT_WBF_BRANCH_WEIGHTS: Dict[str, Tuple[float, float]] = {
    "varroa_mite": (0.35, 0.65),
    "deformed_wing_bee": (0.50, 0.50),
    "abnormal_larva": (0.70, 0.30),
    "queen_cup": (0.60, 0.40),
    "capped_queen_cell": (0.60, 0.40),
    "queen_bee": (0.65, 0.35),
}

# Mapping from canonical Pass 1 names to legacy framesense_render.py color keys
# (avoids editing unowned framesense_render.py while ensuring accurate dot colors).
_RENDER_COLOR_KEY_COMPAT: Dict[str, str] = {
    "larvae": "open_larvae",
    "bee_bread": "bee_bread_pollen",
}

DetectorCallback = Callable[[np.ndarray], Sequence[Any]]


# ---------------------------------------------------------------------------
# Internal Validation & Field Extraction Helpers
# ---------------------------------------------------------------------------


def _validate_frame_rgb(frame_rgb: Any) -> np.ndarray:
    """Strictly validate input frame as non-empty HxWx3 uint8 RGB array."""
    if not isinstance(frame_rgb, np.ndarray):
        raise ValueError(
            f"frame_rgb must be a numpy.ndarray of shape (H, W, 3) and dtype uint8; "
            f"got {type(frame_rgb).__name__}"
        )
    if frame_rgb.ndim != 3 or frame_rgb.shape[2] != 3:
        raise ValueError(
            f"frame_rgb must have shape (H, W, 3); got shape {frame_rgb.shape}"
        )
    if frame_rgb.shape[0] <= 0 or frame_rgb.shape[1] <= 0:
        raise ValueError(
            f"frame_rgb dimensions must be positive; got shape {frame_rgb.shape}"
        )
    if np.issubdtype(frame_rgb.dtype, np.floating) and not np.all(np.isfinite(frame_rgb)):
        raise ValueError("frame_rgb contains non-finite values (NaN/Inf)")
    if frame_rgb.dtype != np.uint8:
        raise ValueError(f"frame_rgb must have dtype uint8; got {frame_rgb.dtype}")
    return frame_rgb


def _get_attr_or_key(item: Any, *names: str, default: Any = None) -> Any:
    if isinstance(item, dict):
        for name in names:
            if name in item and item[name] is not None:
                return item[name]
        return default
    for name in names:
        val = getattr(item, name, None)
        if val is not None:
            return val
    return default


def _to_finite_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _extract_xyxy_px(item: Any, w: int, h: int) -> Optional[Tuple[float, float, float, float]]:
    """Extract box coordinates as pixel (x1, y1, x2, y2), clamped to [0, w] x [0, h]."""
    x1n = _get_attr_or_key(item, "x1_norm")
    y1n = _get_attr_or_key(item, "y1_norm")
    x2n = _get_attr_or_key(item, "x2_norm")
    y2n = _get_attr_or_key(item, "y2_norm")
    if None not in (x1n, y1n, x2n, y2n):
        vals = [_to_finite_float(v) for v in (x1n, y1n, x2n, y2n)]
        if any(v is None for v in vals):
            return None
        fx1, fy1, fx2, fy2 = vals  # type: ignore[misc]
        x1, y1, x2, y2 = fx1 * w, fy1 * h, fx2 * w, fy2 * h
    else:
        bbox_norm = _get_attr_or_key(item, "bbox_norm")
        if isinstance(bbox_norm, (list, tuple)) and len(bbox_norm) == 4:
            vals = [_to_finite_float(v) for v in bbox_norm]
            if any(v is None for v in vals):
                return None
            fx1, fy1, fx2, fy2 = vals  # type: ignore[misc]
            x1, y1, x2, y2 = fx1 * w, fy1 * h, fx2 * w, fy2 * h
        else:
            bbox = _get_attr_or_key(item, "bbox", "box_xyxy")
            if isinstance(bbox, (list, tuple)) and len(bbox) == 4:
                vals = [_to_finite_float(v) for v in bbox]
                if any(v is None for v in vals):
                    return None
                bx1, by1, bx2, by2 = vals  # type: ignore[misc]
                if max(abs(bx1), abs(by1), abs(bx2), abs(by2)) <= 1.0 and w > 4 and h > 4:
                    x1, y1, x2, y2 = bx1 * w, by1 * h, bx2 * w, by2 * h
                else:
                    x1, y1, x2, y2 = bx1, by1, bx2, by2
            else:
                x1p = _get_attr_or_key(item, "x1")
                y1p = _get_attr_or_key(item, "y1")
                x2p = _get_attr_or_key(item, "x2")
                y2p = _get_attr_or_key(item, "y2")
                if None in (x1p, y1p, x2p, y2p):
                    return None
                vals = [_to_finite_float(v) for v in (x1p, y1p, x2p, y2p)]
                if any(v is None for v in vals):
                    return None
                x1, y1, x2, y2 = vals  # type: ignore[misc]

    lx1, lx2 = max(0.0, min(float(w), min(x1, x2))), max(0.0, min(float(w), max(x1, x2)))
    ly1, ly2 = max(0.0, min(float(h), min(y1, y2))), max(0.0, min(float(h), max(y1, y2)))
    if (lx2 - lx1) <= 0.0 or (ly2 - ly1) <= 0.0:
        return None
    return (lx1, ly1, lx2, ly2)


def _extract_cell_center_px(
    item: Any,
    w: int,
    h: int,
    default_radius_px: float,
) -> Optional[Tuple[float, float, float]]:
    """Extract cell center (cx, cy, radius_px) in pixel coordinates."""
    cxn = _get_attr_or_key(item, "cx_norm", "x_norm")
    cyn = _get_attr_or_key(item, "cy_norm", "y_norm")
    if cxn is not None and cyn is not None:
        fcx, fcy = _to_finite_float(cxn), _to_finite_float(cyn)
        if fcx is None or fcy is None:
            return None
        cx, cy = fcx * w, fcy * h
        rn = _to_finite_float(_get_attr_or_key(item, "radius_norm"))
        rad = (rn * max(w, h)) if (rn is not None and rn > 0.0) else default_radius_px
        return (cx, cy, max(1.0, rad))

    cxp = _get_attr_or_key(item, "cx", "x", "x_px")
    cyp = _get_attr_or_key(item, "cy", "y", "y_px")
    if cxp is not None and cyp is not None:
        fcx, fcy = _to_finite_float(cxp), _to_finite_float(cyp)
        if fcx is None or fcy is None:
            return None
        rp = _to_finite_float(_get_attr_or_key(item, "radius_px", "radius"))
        rad = rp if (rp is not None and rp > 0.0) else default_radius_px
        return (fcx, fcy, max(1.0, rad))

    box = _extract_xyxy_px(item, w, h)
    if box is None:
        return None
    x1, y1, x2, y2 = box
    rad = max(1.0, 0.25 * ((x2 - x1) + (y2 - y1)))
    return (0.5 * (x1 + x2), 0.5 * (y1 + y2), rad)


def _resize_rgb_preserve_aspect(rgb: np.ndarray, max_long_edge: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    long_edge = max(h, w)
    if long_edge <= max_long_edge:
        return rgb
    scale = max_long_edge / float(long_edge)
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    if Image is not None:
        pil_img = Image.fromarray(rgb, mode="RGB")
        return np.asarray(pil_img.resize((new_w, new_h), Image.Resampling.BILINEAR), dtype=np.uint8)
    return _resize_bilinear_rgb(rgb, new_h, new_w)


def _resize_mask_nearest(mask: np.ndarray, target_h: int, target_w: int) -> np.ndarray:
    src_h, src_w = mask.shape[:2]
    if src_h == target_h and src_w == target_w:
        return mask
    ys = np.clip(np.round(np.linspace(0, src_h - 1, target_h)).astype(np.int32), 0, src_h - 1)
    xs = np.clip(np.round(np.linspace(0, src_w - 1, target_w)).astype(np.int32), 0, src_w - 1)
    return mask[ys[:, None], xs[None, :]]


def _box_iou_norm(a: Sequence[float], b: Sequence[float]) -> float:
    ix1 = max(a[0], b[0])
    iy1 = max(a[1], b[1])
    ix2 = min(a[2], b[2])
    iy2 = min(a[3], b[3])
    iw = max(0.0, ix2 - ix1)
    ih = max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return float(inter / union) if union > 0.0 else 0.0


# ---------------------------------------------------------------------------
# Pure Reusable Geometry, Rounding & WBF Helpers
# ---------------------------------------------------------------------------


def compute_bee_occlusion_mask(
    shape_hw: Tuple[int, int],
    bee_boxes_px: Sequence[Tuple[float, float, float, float]],
    *,
    semi_axis_ratio: float = 0.45,
) -> np.ndarray:
    """
    Rasterize full-resolution binary `bee_occlusion_mask` via inscribed ellipse
    `((x - cx) / rx)^2 + ((y - cy) / ry)^2 <= 1` with `rx = 0.45 * w`, `ry = 0.45 * h`.
    """
    h, w = int(shape_hw[0]), int(shape_hw[1])
    mask = np.zeros((h, w), dtype=bool)
    if h <= 0 or w <= 0 or not bee_boxes_px:
        return mask

    ratio = float(max(0.05, min(0.5, semi_axis_ratio)))
    for x1, y1, x2, y2 in bee_boxes_px:
        bw = x2 - x1
        bh = y2 - y1
        if bw <= 0.0 or bh <= 0.0:
            continue
        cx = 0.5 * (x1 + x2)
        cy = 0.5 * (y1 + y2)
        rx = ratio * bw
        ry = ratio * bh
        if rx <= 0.0 or ry <= 0.0:
            continue

        ix1 = max(0, int(math.floor(cx - rx)))
        ix2 = min(w, int(math.ceil(cx + rx)))
        iy1 = max(0, int(math.floor(cy - ry)))
        iy2 = min(h, int(math.ceil(cy + ry)))
        if ix2 <= ix1 or iy2 <= iy1:
            continue

        xs = np.arange(ix1, ix2, dtype=np.float32) + 0.5
        ys = np.arange(iy1, iy2, dtype=np.float32) + 0.5
        dx = (xs[None, :] - float(cx)) / float(rx)
        dy = (ys[:, None] - float(cy)) / float(ry)
        mask[iy1:iy2, ix1:ix2] |= (dx * dx + dy * dy) <= 1.0

    return mask


def allocate_rounded_percentages(
    raw_values: Sequence[float],
    *,
    total: float = 100.0,
    decimals: int = 1,
) -> List[float]:
    """
    Largest-remainder apportionment ensuring rounded percentages strictly sum to `total`
    (e.g. `100.0` at `decimals=1`).
    """
    n = len(raw_values)
    if n == 0:
        return []
    scale = 10 ** int(decimals)
    target_units = int(round(total * scale))
    clean = [max(0.0, float(v)) if math.isfinite(float(v)) else 0.0 for v in raw_values]
    raw_sum = sum(clean)
    if raw_sum <= 0.0:
        return [0.0] * n

    scaled = [(v / raw_sum) * target_units for v in clean]
    floors = [int(math.floor(s)) for s in scaled]
    remainder = target_units - sum(floors)
    order = sorted(range(n), key=lambda idx: (scaled[idx] - floors[idx], clean[idx]), reverse=True)
    for k in range(max(0, remainder)):
        floors[order[k % n]] += 1
    return [round(u / float(scale), decimals) for u in floors]


def estimate_cell_pitch_px(
    centers_px: Sequence[Tuple[float, float]],
    radii_px: Sequence[float],
    default_pitch_px: float,
) -> Tuple[float, str]:
    """
    Estimate median hexagonal cell pitch (px) via nearest-neighbor center distance.
    Falls back cleanly to median diameter or `default_pitch_px`.
    """
    fallback = max(2.0, float(default_pitch_px))
    if len(centers_px) >= 2:
        pts = np.asarray(centers_px, dtype=np.float32)
        if len(pts) <= 600:
            diff = pts[:, None, :] - pts[None, :, :]
            dist_sq = np.sum(diff * diff, axis=2)
            np.fill_diagonal(dist_sq, np.inf)
            nn_dists = np.sqrt(np.min(dist_sq, axis=1))
            valid = nn_dists[np.isfinite(nn_dists) & (nn_dists >= 2.0)]
            if valid.size > 0:
                pitch = float(np.median(valid))
                method = "cell_pitch" if len(centers_px) >= 4 else "uncalibrated"
                return max(2.0, pitch), method
        else:
            # Sub-sample deterministically for O(1) runtime on dense frames
            step = max(1, len(pts) // 400)
            sample = pts[::step]
            diff = sample[:, None, :] - pts[None, :, :]
            dist_sq = np.sum(diff * diff, axis=2)
            for i in range(len(sample)):
                dist_sq[i, i * step] = np.inf
            nn_dists = np.sqrt(np.min(dist_sq, axis=1))
            valid = nn_dists[np.isfinite(nn_dists) & (nn_dists >= 2.0)]
            if valid.size > 0:
                return max(2.0, float(np.median(valid))), "cell_pitch"

    if radii_px:
        pos_r = [float(r) for r in radii_px if math.isfinite(float(r)) and float(r) > 0.5]
        if pos_r:
            return max(2.0, float(np.median(pos_r)) * 2.0), "uncalibrated"

    return fallback, "uncalibrated"


def weighted_boxes_fusion(
    detections: Sequence[Dict[str, Any]],
    *,
    iou_thr: float = 0.45,
    skip_box_thr: float = 0.25,
    class_branch_weights: Optional[Dict[str, Tuple[float, float]]] = None,
) -> List[Dict[str, Any]]:
    """
    Class-wise Weighted Boxes Fusion (WBF) merging overlapping raw and tile-local
    CLAHE detections across SAHI tiles. Returns boxes with normalized coordinates
    strictly clipped to `[0.0, 1.0]`.
    """
    weights_map = class_branch_weights or DEFAULT_WBF_BRANCH_WEIGHTS
    by_class: Dict[str, List[Dict[str, Any]]] = {}

    for det in detections:
        cls_name = str(det.get("class_name", "")).strip()
        if not cls_name:
            continue
        conf_raw = det.get("calibrated_conf", det.get("confidence", det.get("score")))
        conf = _to_finite_float(conf_raw)
        if conf is None or conf < skip_box_thr:
            continue
        conf = max(0.0, min(1.0, conf))

        bbox = det.get("bbox_norm")
        if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
            continue
        coords = [_to_finite_float(v) for v in bbox]
        if any(v is None for v in coords):
            continue
        bx1, by1, bx2, by2 = coords  # type: ignore[misc]
        x1 = max(0.0, min(1.0, min(bx1, bx2)))
        y1 = max(0.0, min(1.0, min(by1, by2)))
        x2 = max(0.0, min(1.0, max(bx1, bx2)))
        y2 = max(0.0, min(1.0, max(by1, by2)))
        if (x2 - x1) <= 1e-6 or (y2 - y1) <= 1e-6:
            continue

        branch = str(det.get("source_branch", "raw")).strip().lower()
        w_raw, w_clahe = weights_map.get(cls_name, (0.50, 0.50))
        explicit_w = _to_finite_float(det.get("weight"))
        branch_w = (
            explicit_w
            if (explicit_w is not None and explicit_w > 0.0)
            else (w_clahe if "clahe" in branch else w_raw)
        )
        by_class.setdefault(cls_name, []).append(
            {
                "class_name": cls_name,
                "bbox_norm": [x1, y1, x2, y2],
                "conf": conf,
                "branch": branch,
                "branch_w": max(1e-6, float(branch_w)),
                "sub_label": det.get("sub_label"),
            }
        )

    fused_results: List[Dict[str, Any]] = []
    for cls_name, items in by_class.items():
        items.sort(key=lambda d: d["conf"] * d["branch_w"], reverse=True)
        clusters: List[Dict[str, Any]] = []

        for item in items:
            best_idx = -1
            best_iou = iou_thr
            for idx, cluster in enumerate(clusters):
                iou = _box_iou_norm(item["bbox_norm"], cluster["avg_box"])
                if iou >= best_iou:
                    best_iou = iou
                    best_idx = idx

            if best_idx < 0:
                clusters.append(
                    {
                        "members": [item],
                        "avg_box": list(item["bbox_norm"]),
                    }
                )
            else:
                cluster = clusters[best_idx]
                cluster["members"].append(item)
                total_coord_w = sum(m["conf"] * m["branch_w"] for m in cluster["members"])
                if total_coord_w > 0.0:
                    avg = [
                        sum(m["bbox_norm"][k] * m["conf"] * m["branch_w"] for m in cluster["members"])
                        / total_coord_w
                        for k in range(4)
                    ]
                    cluster["avg_box"] = [max(0.0, min(1.0, v)) for v in avg]

        for cluster in clusters:
            members = cluster["members"]
            sum_bw = sum(m["branch_w"] for m in members)
            fused_conf = sum(m["conf"] * m["branch_w"] for m in members) / max(sum_bw, 1e-6)
            fused_conf = max(0.0, min(1.0, fused_conf))
            branches = {m["branch"] for m in members}
            has_raw = any("raw" in b for b in branches)
            has_clahe = any("clahe" in b for b in branches)
            if has_raw and has_clahe:
                source_branch = "wbf_raw_clahe"
            elif has_clahe:
                source_branch = "clahe"
            else:
                source_branch = "raw"

            sub_label = next((m["sub_label"] for m in members if m.get("sub_label")), None)
            x1, y1, x2, y2 = cluster["avg_box"]
            clipped = [
                round(max(0.0, min(1.0, min(x1, x2))), 5),
                round(max(0.0, min(1.0, min(y1, y2))), 5),
                round(max(0.0, min(1.0, max(x1, x2))), 5),
                round(max(0.0, min(1.0, max(y1, y2))), 5),
            ]
            fused_results.append(
                {
                    "class_name": cls_name,
                    "calibrated_conf": round(fused_conf, 4),
                    "confidence": round(fused_conf, 4),
                    "bbox_norm": clipped,
                    "source_branch": source_branch,
                    "member_count": len(members),
                    "sub_label": sub_label,
                }
            )

    fused_results.sort(key=lambda d: d["calibrated_conf"], reverse=True)
    return fused_results


# ---------------------------------------------------------------------------
# Configuration & Result Dataclasses
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class FrameSenseV3Config:
    hd_min_long_edge: int = 1600
    mode_b_max_long_edge: int = 2560
    default_cell_pitch_px: float = 40.0
    bee_ellipse_semi_axis_ratio: float = 0.45

    pass3_tile_size: int = 640
    pass3_tile_overlap: float = 0.20
    min_tile_foreground_fraction: float = 0.0
    clahe_clip_limit: float = 2.0
    clahe_grid_size: int = 8

    wbf_iou_thr: float = 0.45
    wbf_skip_box_thr: float = 0.25

    server_deadline_s: float = 6.5
    pass3_clahe_cutoff_s: float = 4.0

    egg_min_px_per_mm: float = EGG_MIN_PX_PER_MM
    egg_parallax_zone_radius_norm: float = EGG_PARALLAX_ZONE_RADIUS_NORM
    pest_min_px_per_mm: float = PEST_MIN_PX_PER_MM
    queen_min_px_per_mm: float = QUEEN_MIN_PX_PER_MM

    glare_luminance_threshold: float = 248.0
    shadow_luminance_threshold: float = 10.0

    overlay_max_dim: int = 1280
    overlay_quality: int = 82
    active_learning_band: Tuple[float, float] = (0.35, 0.65)
    use_bee_counter: bool = False


@dataclass
class FrameSenseV3Result:
    schema_version: str
    resolution_mode: ResolutionMode
    pipeline_mode: PipelineMode
    optical_gate: OpticalGateReport
    orig_width: int
    orig_height: int
    working_width: int
    working_height: int

    comb_found: bool
    comb_area_px: int
    comb_area_fraction: float
    comb_polygon: List[Tuple[float, float]]
    comb_mask: np.ndarray
    bee_occlusion_mask: np.ndarray

    # Scale calibration
    pitch_px: float
    px_per_mm: Optional[float]
    scale_method: str
    cell_area_px2: float

    # Target parity status
    target_status: Dict[str, TargetStatus]
    insufficient_resolution_classes: List[str]

    # Pass 1 — Comb & Brood
    total_frame_cells: int
    bee_occluded_cells: int
    unreadable_glare_shadow_cells: int
    visible_cells: int
    detected_cells: int
    occluded_dropped_cells: int
    eggs_suppressed_mode_a: int
    eggs_outside_parallax_suppressed: int
    cell_counts: Dict[str, int]
    visible_area_percentages: Dict[str, float]
    frame_area_percentages: Dict[str, float]
    brood_solidity_pct: Optional[float]
    drone_brood_pct: float
    brood_to_food_ratio: Optional[float]
    readable_comb_pct: float
    kept_cells: List[Dict[str, Any]] = field(default_factory=list)

    # Pass 2 — Adult Bees
    adult_bee_count: int = 0
    bee_coverage_pct: float = 0.0
    bee_boxes: List[Dict[str, Any]] = field(default_factory=list)
    bee_count_method: Optional[str] = None
    bee_count_confidence: Optional[float] = None
    bee_density_per_dm2: Optional[float] = None

    # Pass 3 — Issues & Queen Markers
    pass3_status: str = "skipped_mode_a"
    pass3_skipped_reason: Optional[str] = None
    deadline_triggered: bool = False
    tiles_total: int = 0
    tiles_pruned: int = 0
    tiles_processed: int = 0
    clahe_tiles_skipped_budget: int = 0
    issue_counts: Dict[str, int] = field(default_factory=dict)
    issue_detections: List[Dict[str, Any]] = field(default_factory=list)

    # Scientific Metrics (COLOSS 95% Wilson CI)
    varroa_per_100_bees: float = 0.0
    varroa_wilson_95_ci: Tuple[float, float] = (0.0, 0.0)
    ipm_tier: str = "normal"
    coloss_tier_label: str = ""
    coloss_protocol: str = ""

    # Timings & Overlay
    pass_timings_ms: Dict[str, float] = field(default_factory=dict)
    overlay_jpeg_bytes: Optional[bytes] = None
    active_learning_enqueued_count: int = 0

    def to_api_dict(self) -> Dict[str, Any]:
        """Serialize matching PRD-15 §3.4 API contract & Squad P1-A keys."""
        bee_occ_pct = self.frame_area_percentages.get("bee_occluded_pct", 0.0)
        unread_pct = self.frame_area_percentages.get("unreadable_glare_shadow_pct", 0.0)
        optical_dict = {
            **self.optical_gate.to_frontend_dict(),
            "passed": bool(self.optical_gate.passed),
            "alert_eligible": bool(self.optical_gate.alert_eligible),
            "quality_score": round(float(self.optical_gate.quality_score), 4),
            "resolution_mode": self.resolution_mode,
            "pipeline_mode": self.pipeline_mode,
            "orig_width": self.orig_width,
            "orig_height": self.orig_height,
            "working_width": self.working_width,
            "working_height": self.working_height,
        }

        cell_accounting = {
            "total_frame_cells": self.total_frame_cells,
            "bee_occluded_cells": self.bee_occluded_cells,
            "unreadable_glare_shadow_cells": self.unreadable_glare_shadow_cells,
            "visible_cells": self.visible_cells,
            "detected_cells": self.detected_cells,
            "occluded_dropped_cells": self.occluded_dropped_cells,
            "eggs_suppressed_mode_a": self.eggs_suppressed_mode_a,
            "eggs_outside_parallax_suppressed": self.eggs_outside_parallax_suppressed,
            "brood_solidity_pct": self.brood_solidity_pct,
            "drone_brood_pct": self.drone_brood_pct,
            "brood_to_food_ratio": self.brood_to_food_ratio,
            "readable_comb_pct": self.readable_comb_pct,
            "cell_counts": dict(self.cell_counts),
            "visible_area_percentages": dict(self.visible_area_percentages),
            "frame_area_percentages": dict(self.frame_area_percentages),
        }

        bee_census = {
            "adult_bee_count": self.adult_bee_count,
            "bee_coverage_pct": round(self.bee_coverage_pct, 2),
            "occlusion_mask_area_pct": round(bee_occ_pct, 2),
            "bee_boxes": list(self.bee_boxes),
            "bee_count_method": self.bee_count_method,
            "bee_count_confidence": self.bee_count_confidence,
            "bee_density_per_dm2": self.bee_density_per_dm2,
        }

        pass3_payload = {
            "status": self.pass3_status,
            "skipped_reason": self.pass3_skipped_reason,
            "deadline_triggered": self.deadline_triggered,
            "tiles_total": self.tiles_total,
            "tiles_pruned": self.tiles_pruned,
            "tiles_processed": self.tiles_processed,
            "clahe_tiles_skipped_budget": self.clahe_tiles_skipped_budget,
            "counts": dict(self.issue_counts),
            "detections": list(self.issue_detections),
            "varroa_per_100_bees": self.varroa_per_100_bees,
            "varroa_wilson_95_ci": [self.varroa_wilson_95_ci[0], self.varroa_wilson_95_ci[1]],
            "ipm_tier": self.ipm_tier,
        }

        scientific_payload = {
            "varroa_per_100_bees": self.varroa_per_100_bees,
            "varroa_wilson_95_ci": [self.varroa_wilson_95_ci[0], self.varroa_wilson_95_ci[1]],
            "ipm_tier": self.ipm_tier,
            "coloss_tier": self.coloss_tier_label,
            "coloss_protocol": self.coloss_protocol,
            "bee_occluded_pct": bee_occ_pct,
            "unreadable_glare_shadow_pct": unread_pct,
            "brood_solidity_pct": self.brood_solidity_pct,
            "brood_to_food_ratio": self.brood_to_food_ratio,
            "px_per_mm": round(self.px_per_mm, 3) if self.px_per_mm is not None else None,
            "cell_area_px2": round(self.cell_area_px2, 2),
            "clinical_disclosure": CLINICAL_DISCLOSURE,
        }

        overlay_payload: Optional[Dict[str, Any]] = None
        if self.overlay_jpeg_bytes is not None:
            overlay_payload = {
                "mime_type": "image/jpeg",
                "bytes_len": len(self.overlay_jpeg_bytes),
                "quality": 82,
                "overlay_jpeg_base64": base64.b64encode(self.overlay_jpeg_bytes).decode("ascii"),
            }

        return {
            "schema_version": self.schema_version,
            "pipeline_mode": self.pipeline_mode,
            "resolution_mode": self.resolution_mode,
            "optical_gate": optical_dict,
            "stage0_optical_gate": optical_dict,
            "scale_calibration": {
                "px_per_mm": round(self.px_per_mm, 3) if self.px_per_mm is not None else None,
                "method": self.scale_method,
                "median_pitch_px": round(self.pitch_px, 2),
                "cell_area_px2": round(self.cell_area_px2, 2),
                "egg_parallax_zone_radius_norm": EGG_PARALLAX_ZONE_RADIUS_NORM,
                "can_detect_eggs": self.target_status.get("eggs") == "evaluated",
                "can_detect_mites_and_lesions": (
                    self.pipeline_mode == "mode_b"
                    and (self.px_per_mm is None or self.px_per_mm >= PEST_MIN_PX_PER_MM)
                ),
                "can_detect_queen_markers": (
                    self.px_per_mm is None or self.px_per_mm >= QUEEN_MIN_PX_PER_MM
                ),
            },
            "target_status": dict(self.target_status),
            "insufficient_resolution_classes": list(self.insufficient_resolution_classes),
            "pass1_comb": cell_accounting,
            "pass2_bees": bee_census,
            "pass3_issues": pass3_payload,
            "cell_accounting": cell_accounting,
            "bee_census": bee_census,
            "pass3_detections": pass3_payload,
            "scientific_metrics": scientific_payload,
            "pass_timings_ms": {k: round(float(v), 2) for k, v in self.pass_timings_ms.items()},
            "active_learning": {
                "auto_enqueued_count": self.active_learning_enqueued_count,
                "triage_band": [0.35, 0.65],
            },
            "overlay": overlay_payload,
            "clinical_disclosure": CLINICAL_DISCLOSURE,
        }

    def to_vision_observation_kwargs(self) -> Dict[str, Any]:
        """
        Return keyword arguments compatible with
        `ml.fusion.multimodal_fusion.VisionObservation(**kwargs)`.
        """
        vis_pct = self.visible_area_percentages
        capped_brood = float(vis_pct.get("capped_worker_brood", 0.0))
        open_brood = float(vis_pct.get("larvae", 0.0)) + float(vis_pct.get("eggs", 0.0))
        nectar_pct = float(vis_pct.get("nectar", 0.0))
        pollen_pct = float(vis_pct.get("bee_bread", 0.0))

        varroa_confs = [
            float(d["calibrated_conf"])
            for d in self.issue_detections
            if d.get("class_name") == "varroa_mite"
        ]
        dwv_confs = [
            float(d["calibrated_conf"])
            for d in self.issue_detections
            if d.get("class_name") == "deformed_wing_bee"
        ]
        queen_confs = [
            float(d["calibrated_conf"])
            for d in self.issue_detections
            if d.get("class_name") == "queen_bee"
        ]
        queen_cell_count = int(self.issue_counts.get("capped_queen_cell", 0))

        if queen_confs:
            queen_status: Optional[str] = "queen_confirmed_visual"
            queen_confirmed_prob: Optional[float] = round(max(queen_confs), 4)
        elif queen_cell_count > 0:
            queen_status = "queen_cells_spotted"
            queen_confirmed_prob = None
        else:
            queen_status = "not_visible_in_frame"
            queen_confirmed_prob = None

        return {
            "available": bool(self.optical_gate.passed),
            "quality_score": round(float(self.optical_gate.quality_score), 4),
            "varroa_prob": round(max(varroa_confs), 4) if varroa_confs else 0.0,
            "dwv_prob": round(max(dwv_confs), 4) if dwv_confs else 0.0,
            "mites_per_100_bees_ile": round(float(self.varroa_per_100_bees), 2),
            "brood_solidity_pct": self.brood_solidity_pct,
            "queen_status": queen_status,
            "queen_confirmed_prob": queen_confirmed_prob,
            "queen_cell_count": queen_cell_count,
            "capped_brood_pct": round(capped_brood, 1),
            "open_brood_pct": round(open_brood, 1),
            "nectar_cell_pct": round(nectar_pct, 1),
            "pollen_cell_pct": round(pollen_pct, 1),
            "bee_coverage_pct": round(float(self.bee_coverage_pct), 2),
            "drone_brood_pct": round(float(self.drone_brood_pct), 1),
            "readable_comb_pct": round(float(self.readable_comb_pct), 1),
        }


# ---------------------------------------------------------------------------
# Main 3-Pass Pipeline Orchestrator
# ---------------------------------------------------------------------------


class FrameSenseV3Pipeline:
    """
    Production 3-Pass FrameSense engine (`FS-3PASS-v4.0`).

    All model inference is supplied via pluggable callbacks:
      - `bee_detector(rgb_uint8)`   -> Pass 2 adult bee boxes (raw RGB ONLY)
      - `cell_detector(rgb_uint8)`  -> Pass 1 comb cell detections (raw RGB ONLY)
      - `issue_detector(tile_uint8)`-> Pass 3 pest/disease/queen boxes (raw + tile CLAHE)
    """

    def __init__(
        self,
        config: Optional[FrameSenseV3Config] = None,
        *,
        optical_gate: Optional[OpticalQualityGate] = None,
        bee_detector: Optional[DetectorCallback] = None,
        cell_detector: Optional[DetectorCallback] = None,
        issue_detector: Optional[DetectorCallback] = None,
        clock_fn: Optional[Callable[[], float]] = None,
        use_bee_counter: Optional[bool] = None,
    ) -> None:
        self.config = config or FrameSenseV3Config()
        self.optical_gate = optical_gate or OpticalQualityGate()
        self.bee_detector = bee_detector
        self.cell_detector = cell_detector
        self.issue_detector = issue_detector
        self.clock_fn: Callable[[], float] = clock_fn or time.monotonic
        self.use_bee_counter: bool = (
            bool(self.config.use_bee_counter)
            if use_bee_counter is None
            else bool(use_bee_counter)
        )
        self._last_pass2_meta: Dict[str, Any] = {}

    def _run_pass2_bees(
        self,
        raw_rgb: np.ndarray,
        comb_mask: np.ndarray,
    ) -> Tuple[List[Dict[str, Any]], np.ndarray, float]:
        h, w = raw_rgb.shape[:2]
        self._last_pass2_meta = {}
        if self.bee_detector is None:
            if not self.use_bee_counter:
                empty_mask = np.zeros((h, w), dtype=bool)
                return [], empty_mask, 0.0
            try:
                from .bee_counter import count_bees_in_frame

                bc = count_bees_in_frame(raw_rgb, comb_mask=comb_mask)
            except Exception:
                empty_mask = np.zeros((h, w), dtype=bool)
                return [], empty_mask, 0.0
            bee_boxes_px = [
                (c.x1_norm * w, c.y1_norm * h, c.x2_norm * w, c.y2_norm * h)
                for c in bc.candidates
            ]
            bee_records = [
                {
                    "class_name": "adult_bee",
                    "caste": c.caste,
                    "x1_norm": c.x1_norm,
                    "y1_norm": c.y1_norm,
                    "x2_norm": c.x2_norm,
                    "y2_norm": c.y2_norm,
                    "bbox_norm": [c.x1_norm, c.y1_norm, c.x2_norm, c.y2_norm],
                    "confidence": c.confidence,
                }
                for c in bc.candidates
            ]
            bee_occlusion_mask = compute_bee_occlusion_mask(
                (h, w),
                bee_boxes_px,
                semi_axis_ratio=self.config.bee_ellipse_semi_axis_ratio,
            )
            comb_area_px = int(np.sum(comb_mask))
            occluded_comb_px = int(np.sum(comb_mask & bee_occlusion_mask))
            bee_coverage_pct = (
                100.0 * occluded_comb_px / float(max(comb_area_px, 1))
                if comb_area_px > 0
                else round(bc.coverage_fraction * 100.0, 2)
            )
            self._last_pass2_meta = {
                "adult_bee_count": max(len(bee_records), int(bc.bee_count)),
                "method": bc.method,
                "confidence": bc.confidence,
                "density_per_dm2": bc.bee_density_per_dm2,
            }
            return bee_records, bee_occlusion_mask, bee_coverage_pct

        raw_dets = list(self.bee_detector(raw_rgb.copy()) or ())
        bee_boxes_px: List[Tuple[float, float, float, float]] = []
        bee_records: List[Dict[str, Any]] = []

        for det in raw_dets:
            xyxy = _extract_xyxy_px(det, w, h)
            if xyxy is None:
                continue
            x1, y1, x2, y2 = xyxy
            conf = _to_finite_float(_get_attr_or_key(det, "calibrated_conf", "confidence", "score", default=1.0))
            caste = str(_get_attr_or_key(det, "caste", "class_name", "label", default="adult_bee"))
            bee_boxes_px.append(xyxy)
            bee_records.append(
                {
                    "class_name": "adult_bee",
                    "caste": caste,
                    "x1_norm": round(x1 / w, 5),
                    "y1_norm": round(y1 / h, 5),
                    "x2_norm": round(x2 / w, 5),
                    "y2_norm": round(y2 / h, 5),
                    "bbox_norm": [
                        round(x1 / w, 5),
                        round(y1 / h, 5),
                        round(x2 / w, 5),
                        round(y2 / h, 5),
                    ],
                    "confidence": round(max(0.0, min(1.0, conf if conf is not None else 1.0)), 4),
                }
            )

        bee_occlusion_mask = compute_bee_occlusion_mask(
            (h, w),
            bee_boxes_px,
            semi_axis_ratio=self.config.bee_ellipse_semi_axis_ratio,
        )
        comb_area_px = int(np.sum(comb_mask))
        occluded_comb_px = int(np.sum(comb_mask & bee_occlusion_mask))
        bee_coverage_pct = (
            100.0 * occluded_comb_px / float(max(comb_area_px, 1))
            if comb_area_px > 0
            else 0.0
        )
        return bee_records, bee_occlusion_mask, bee_coverage_pct

    def _run_pass1_cells(
        self,
        raw_rgb: np.ndarray,
        comb_mask: np.ndarray,
        bee_occlusion_mask: np.ndarray,
        unreadable_mask: np.ndarray,
        pipeline_mode: PipelineMode,
        target_status: Dict[str, TargetStatus],
    ) -> Dict[str, Any]:
        h, w = raw_rgb.shape[:2]
        comb_area_px = int(np.sum(comb_mask))
        occluded_area_px = int(np.sum(comb_mask & bee_occlusion_mask))
        unreadable_area_px = int(np.sum(unreadable_mask & (~bee_occlusion_mask)))

        raw_dets = (
            list(self.cell_detector(raw_rgb.copy()) or ())
            if self.cell_detector is not None
            else []
        )

        prelim_cells: List[Dict[str, Any]] = []
        occluded_dropped = 0
        eggs_suppressed_mode_a = 0
        default_radius_px = max(3.0, self.config.default_cell_pitch_px * 0.42)

        for det in raw_dets:
            raw_cls = _get_attr_or_key(det, "cell_class", "class_name", "label", "category")
            if raw_cls is None:
                continue
            cls_name = normalize_comb_class(str(raw_cls))
            center = _extract_cell_center_px(det, w, h, default_radius_px=default_radius_px)
            if center is None:
                continue
            cx, cy, rad_px = center
            if cx < 0.0 or cx >= w or cy < 0.0 or cy >= h:
                continue
            ix = min(w - 1, max(0, int(cx)))
            iy = min(h - 1, max(0, int(cy)))

            # Drop cell centers occluded by adult bees
            if bee_occlusion_mask[iy, ix]:
                occluded_dropped += 1
                continue

            # Mode A strictly suppresses egg emissions
            if pipeline_mode == "mode_a" and cls_name == "eggs":
                eggs_suppressed_mode_a += 1
                continue

            conf = _to_finite_float(_get_attr_or_key(det, "calibrated_conf", "confidence", "score", default=1.0))
            prelim_cells.append(
                {
                    "cell_class": cls_name,
                    "cx_px": cx,
                    "cy_px": cy,
                    "radius_px": rad_px,
                    "x_norm": round(cx / w, 5),
                    "y_norm": round(cy / h, 5),
                    "radius_norm": round(rad_px / max(w, h), 5),
                    "confidence": round(max(0.0, min(1.0, conf if conf is not None else 1.0)), 4),
                }
            )

        pitch_px, scale_method = estimate_cell_pitch_px(
            [(c["cx_px"], c["cy_px"]) for c in prelim_cells],
            [c["radius_px"] for c in prelim_cells],
            self.config.default_cell_pitch_px,
        )
        px_per_mm: Optional[float] = (
            pitch_px / SCUTELLATA_CELL_PITCH_MM if scale_method == "cell_pitch" else None
        )

        # Mode B egg resolution & parallax cone gating
        kept_cells: List[Dict[str, Any]] = []
        eggs_outside_parallax = 0
        cone_radius_px = self.config.egg_parallax_zone_radius_norm * float(min(w, h))
        egg_low_res = (
            pipeline_mode == "mode_b"
            and px_per_mm is not None
            and px_per_mm < self.config.egg_min_px_per_mm
        )
        if egg_low_res:
            target_status["eggs"] = "INSUFFICIENT_RESOLUTION"

        for cell in prelim_cells:
            if cell["cell_class"] == "eggs" and pipeline_mode == "mode_b":
                if egg_low_res:
                    continue
                dist_px = math.hypot(cell["cx_px"] - (w * 0.5), cell["cy_px"] - (h * 0.5))
                if dist_px > cone_radius_px:
                    eggs_outside_parallax += 1
                    continue
            kept_cells.append(cell)

        # Hexagonal Voronoi single-cell area & occlusion-corrected cell counts
        cell_area_px2 = (math.sqrt(3.0) / 2.0) * (pitch_px ** 2)
        total_frame_cells = int(round(comb_area_px / cell_area_px2)) if comb_area_px > 0 else 0
        bee_occluded_cells = (
            min(total_frame_cells, int(round(occluded_area_px / cell_area_px2)))
            if total_frame_cells > 0
            else 0
        )
        visible_cells = max(0, total_frame_cells - bee_occluded_cells)
        unreadable_cells = (
            min(visible_cells, int(round(unreadable_area_px / cell_area_px2)))
            if visible_cells > 0
            else 0
        )
        readable_cells = max(0, visible_cells - unreadable_cells)

        cell_counts: Dict[str, int] = {cls: 0 for cls in PASS1_COMB_CLASSES}
        for c in kept_cells:
            cell_counts[c["cell_class"]] += 1
        total_detected = sum(cell_counts.values())

        # visible_area_percentages: 8 canonical classes summing to 100.0% (or 0.0 each when empty)
        if total_detected > 0:
            vis_vals = allocate_rounded_percentages(
                [cell_counts[cls] for cls in PASS1_COMB_CLASSES],
                total=100.0,
                decimals=1,
            )
            visible_area_percentages = {
                cls: vis_vals[idx] for idx, cls in enumerate(PASS1_COMB_CLASSES)
            }
        else:
            visible_area_percentages = {cls: 0.0 for cls in PASS1_COMB_CLASSES}

        # frame_area_percentages: 8 classes + bee_occluded_pct + unreadable_glare_shadow_pct = 100.0%
        if total_frame_cells > 0:
            bee_occ_raw = (bee_occluded_cells / float(total_frame_cells)) * 100.0
            if total_detected > 0:
                unread_raw = (unreadable_cells / float(total_frame_cells)) * 100.0
                readable_raw = max(0.0, 100.0 - bee_occ_raw - unread_raw)
                raw_10 = [
                    readable_raw * (cell_counts[cls] / float(total_detected))
                    for cls in PASS1_COMB_CLASSES
                ] + [bee_occ_raw, unread_raw]
            else:
                unread_raw = max(0.0, 100.0 - bee_occ_raw)
                raw_10 = [0.0] * len(PASS1_COMB_CLASSES) + [bee_occ_raw, unread_raw]
        else:
            raw_10 = [0.0] * len(PASS1_COMB_CLASSES) + [0.0, 100.0]

        frame_vals = allocate_rounded_percentages(raw_10, total=100.0, decimals=1)
        frame_area_percentages: Dict[str, float] = {
            cls: frame_vals[idx] for idx, cls in enumerate(PASS1_COMB_CLASSES)
        }
        frame_area_percentages["bee_occluded_pct"] = frame_vals[-2]
        frame_area_percentages["unreadable_glare_shadow_pct"] = frame_vals[-1]

        # Occlusion-corrected brood solidity (%) — occluded cells strictly excluded
        brood_patch = [c for c in kept_cells if c["cell_class"] in PASS1_BROOD_CLASSES]
        capped_count = cell_counts["capped_worker_brood"]
        brood_solidity_pct: Optional[float] = None
        if brood_patch and capped_count > 0:
            bx1 = min(c["cx_px"] for c in brood_patch)
            bx2 = max(c["cx_px"] for c in brood_patch)
            by1 = min(c["cy_px"] for c in brood_patch)
            by2 = max(c["cy_px"] for c in brood_patch)
            empty_in_brood = sum(
                1
                for c in kept_cells
                if c["cell_class"] == "empty_cell"
                and bx1 <= c["cx_px"] <= bx2
                and by1 <= c["cy_px"] <= by2
            )
            denom = capped_count + empty_in_brood
            if denom > 0:
                brood_solidity_pct = round((capped_count / float(denom)) * 100.0, 1)

        drone_brood_pct = float(visible_area_percentages["drone_brood"])
        brood_total = sum(cell_counts[cls] for cls in PASS1_BROOD_CLASSES)
        food_total = sum(cell_counts[cls] for cls in PASS1_RESERVE_CLASSES)
        brood_to_food_ratio = round(brood_total / float(food_total), 3) if food_total > 0 else None
        readable_comb_pct = (
            round(100.0 * readable_cells / float(total_frame_cells), 1)
            if total_frame_cells > 0
            else 0.0
        )

        return {
            "pitch_px": pitch_px,
            "px_per_mm": px_per_mm,
            "scale_method": scale_method,
            "cell_area_px2": cell_area_px2,
            "total_frame_cells": total_frame_cells,
            "bee_occluded_cells": bee_occluded_cells,
            "unreadable_glare_shadow_cells": unreadable_cells,
            "visible_cells": visible_cells,
            "detected_cells": total_detected,
            "occluded_dropped_cells": occluded_dropped,
            "eggs_suppressed_mode_a": eggs_suppressed_mode_a,
            "eggs_outside_parallax_suppressed": eggs_outside_parallax,
            "cell_counts": cell_counts,
            "visible_area_percentages": visible_area_percentages,
            "frame_area_percentages": frame_area_percentages,
            "brood_solidity_pct": brood_solidity_pct,
            "drone_brood_pct": drone_brood_pct,
            "brood_to_food_ratio": brood_to_food_ratio,
            "readable_comb_pct": readable_comb_pct,
            "kept_cells": kept_cells,
        }

    def _run_pass3_issues(
        self,
        raw_rgb: np.ndarray,
        comb_mask: np.ndarray,
        bee_occlusion_mask: np.ndarray,
        pipeline_mode: PipelineMode,
        pipeline_start_t: float,
        server_deadline_s: float,
    ) -> Dict[str, Any]:
        counts_zero: Dict[str, int] = {cls: 0 for cls in PASS3_ISSUE_CLASSES}
        if pipeline_mode == "mode_a":
            return {
                "status": "skipped_mode_a",
                "skipped_reason": "INSUFFICIENT_RESOLUTION",
                "deadline_triggered": False,
                "tiles_total": 0,
                "tiles_pruned": 0,
                "tiles_processed": 0,
                "clahe_tiles_skipped_budget": 0,
                "counts": counts_zero,
                "detections": [],
                "working_width": raw_rgb.shape[1],
                "working_height": raw_rgb.shape[0],
            }

        work_rgb = _resize_rgb_preserve_aspect(raw_rgb, self.config.mode_b_max_long_edge)
        wh, ww = work_rgb.shape[:2]
        if self.issue_detector is None:
            return {
                "status": "completed",
                "skipped_reason": None,
                "deadline_triggered": False,
                "tiles_total": 0,
                "tiles_pruned": 0,
                "tiles_processed": 0,
                "clahe_tiles_skipped_budget": 0,
                "counts": counts_zero,
                "detections": [],
                "working_width": ww,
                "working_height": wh,
            }

        fg_mask = _resize_mask_nearest(comb_mask | bee_occlusion_mask, wh, ww)
        tiles = generate_sahi_tiles(
            wh,
            ww,
            tile_size=self.config.pass3_tile_size,
            overlap_ratio=self.config.pass3_tile_overlap,
        )
        tiles_total = len(tiles)
        min_frac = max(0.0, float(self.config.min_tile_foreground_fraction))
        surviving_tiles: List[Tuple[int, int, int, int]] = []
        for x1, y1, x2, y2 in tiles:
            patch = fg_mask[y1:y2, x1:x2]
            if patch.size == 0:
                continue
            if min_frac <= 0.0:
                if bool(np.any(patch)):
                    surviving_tiles.append((x1, y1, x2, y2))
            else:
                if float(np.mean(patch)) >= min_frac:
                    surviving_tiles.append((x1, y1, x2, y2))

        tiles_pruned = tiles_total - len(surviving_tiles)
        tiles_processed = 0
        clahe_skipped = 0
        deadline_triggered = False
        raw_and_clahe_dets: List[Dict[str, Any]] = []
        clahe_cutoff_s = self.config.pass3_clahe_cutoff_s

        def _collect_tile_dets(
            tile_dets: Sequence[Any],
            tx1: int,
            ty1: int,
            tw: int,
            th: int,
            branch: str,
        ) -> None:
            for det in tile_dets:
                raw_cls = _get_attr_or_key(det, "class_name", "label", "category", "kind", "type")
                if raw_cls is None:
                    continue
                cls_name = normalize_issue_class(str(raw_cls))
                xyxy_tile = _extract_xyxy_px(det, tw, th)
                if xyxy_tile is None:
                    continue
                lx1, ly1, lx2, ly2 = xyxy_tile
                gx1 = max(0.0, min(1.0, (tx1 + lx1) / float(ww)))
                gy1 = max(0.0, min(1.0, (ty1 + ly1) / float(wh)))
                gx2 = max(0.0, min(1.0, (tx1 + lx2) / float(ww)))
                gy2 = max(0.0, min(1.0, (ty1 + ly2) / float(wh)))
                if (gx2 - gx1) <= 1e-6 or (gy2 - gy1) <= 1e-6:
                    continue
                conf = _to_finite_float(
                    _get_attr_or_key(det, "calibrated_conf", "confidence", "score", default=0.0)
                )
                if conf is None:
                    continue
                raw_and_clahe_dets.append(
                    {
                        "class_name": cls_name,
                        "calibrated_conf": max(0.0, min(1.0, conf)),
                        "bbox_norm": [gx1, gy1, gx2, gy2],
                        "source_branch": branch,
                        "sub_label": _get_attr_or_key(det, "sub_label"),
                    }
                )

        for x1, y1, x2, y2 in surviving_tiles:
            elapsed = self.clock_fn() - pipeline_start_t
            if elapsed >= server_deadline_s:
                deadline_triggered = True
                break

            raw_tile = work_rgb[y1:y2, x1:x2]
            th, tw = raw_tile.shape[:2]
            raw_tile_dets = list(self.issue_detector(raw_tile.copy()) or ())
            _collect_tile_dets(raw_tile_dets, x1, y1, tw, th, "raw")
            tiles_processed += 1

            elapsed_after_raw = self.clock_fn() - pipeline_start_t
            if elapsed_after_raw >= server_deadline_s:
                deadline_triggered = True
                break
            if elapsed_after_raw > clahe_cutoff_s:
                clahe_skipped += 1
                deadline_triggered = True
                continue

            clahe_tile = apply_clahe_luminance(
                raw_tile,
                clip_limit=self.config.clahe_clip_limit,
                grid_size=self.config.clahe_grid_size,
            )
            clahe_tile_dets = list(self.issue_detector(clahe_tile) or ())
            _collect_tile_dets(clahe_tile_dets, x1, y1, tw, th, "clahe")

        fused_dets = weighted_boxes_fusion(
            raw_and_clahe_dets,
            iou_thr=self.config.wbf_iou_thr,
            skip_box_thr=self.config.wbf_skip_box_thr,
        )
        counts: Dict[str, int] = {cls: 0 for cls in PASS3_ISSUE_CLASSES}
        for det in fused_dets:
            cls = det["class_name"]
            if cls in counts:
                counts[cls] += 1

        status = "partial_timeout" if deadline_triggered else "completed"
        return {
            "status": status,
            "skipped_reason": None,
            "deadline_triggered": deadline_triggered,
            "tiles_total": tiles_total,
            "tiles_pruned": tiles_pruned,
            "tiles_processed": tiles_processed,
            "clahe_tiles_skipped_budget": clahe_skipped,
            "counts": counts,
            "detections": fused_dets,
            "working_width": ww,
            "working_height": wh,
        }

    def run(
        self,
        frame_rgb: np.ndarray,
        *,
        force_mode: Optional[Literal["mode_a", "mode_b"]] = None,
        return_overlay: bool = False,
        server_deadline_s: Optional[float] = None,
    ) -> FrameSenseV3Result:
        """Execute Stage 0 -> Pass 2 -> Pass 1 -> Pass 3 -> Overlay."""
        if force_mode is not None and force_mode not in ("mode_a", "mode_b"):
            raise ValueError(
                f"force_mode must be None, 'mode_a', or 'mode_b'; got {force_mode!r}"
            )

        raw_rgb = _validate_frame_rgb(frame_rgb)
        orig_h, orig_w = raw_rgb.shape[:2]
        deadline_s = float(
            self.config.server_deadline_s if server_deadline_s is None else server_deadline_s
        )
        if not math.isfinite(deadline_s) or deadline_s <= 0.0:
            raise ValueError(f"server_deadline_s must be a positive finite float; got {deadline_s!r}")

        t_start = self.clock_fn()
        timings_ms: Dict[str, float] = {}

        # Stage 0 — Unified Optical Quality Gate
        t0 = self.clock_fn()
        gate_report = self.optical_gate.evaluate(raw_rgb)
        if force_mode == "mode_a":
            pipeline_mode: PipelineMode = "mode_a"
            resolution_mode: ResolutionMode = "standard"
        elif force_mode == "mode_b":
            pipeline_mode = "mode_b"
            resolution_mode = "hd"
        else:
            pipeline_mode = (
                "mode_a" if max(orig_w, orig_h) < self.config.hd_min_long_edge else "mode_b"
            )
            resolution_mode = "standard" if pipeline_mode == "mode_a" else "hd"

        if pipeline_mode == "mode_a":
            target_status: Dict[str, TargetStatus] = {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            }
        else:
            target_status = {
                "varroa_mite": "evaluated",
                "eggs": "evaluated",
                "abnormal_larva": "evaluated",
            }
        timings_ms["stage0_optical_gate"] = max(0.0, (self.clock_fn() - t0) * 1000.0)

        # Layer 1 — Comb surface segmentation + glare/shadow mask
        # Use zero-copy strided subsampling (<= 640px long edge) to preserve crisp
        # high-frequency comb texture (unlike bilinear smoothing) while cutting
        # full-frame segmentation latency by ~8x on 2-12 MP mobile photos.
        t_seg = self.clock_fn()
        seg_stride = max(1, int(math.ceil(max(orig_h, orig_w) / 640.0)))
        seg_input = raw_rgb[::seg_stride, ::seg_stride] if seg_stride > 1 else raw_rgb
        comb_found, comb_area_fraction, comb_polygon, seg_mask_small = segment_comb_area(seg_input)
        comb_mask = (
            _resize_mask_nearest(seg_mask_small, orig_h, orig_w)
            if seg_mask_small.shape != (orig_h, orig_w)
            else seg_mask_small
        )
        comb_area_px = int(np.sum(comb_mask))
        # Fast exact Rec.601 luminance check only inside comb_mask bounding region
        unreadable_mask = np.zeros((orig_h, orig_w), dtype=bool)
        if comb_area_px > 0:
            ys, xs = np.where(comb_mask)
            sy1, sy2 = int(ys.min()), int(ys.max()) + 1
            sx1, sx2 = int(xs.min()), int(xs.max()) + 1
            sub_rgb = raw_rgb[sy1:sy2, sx1:sx2]
            sub_lum = (
                0.299 * sub_rgb[:, :, 0].astype(np.float32)
                + 0.587 * sub_rgb[:, :, 1].astype(np.float32)
                + 0.114 * sub_rgb[:, :, 2].astype(np.float32)
            )
            unreadable_mask[sy1:sy2, sx1:sx2] = comb_mask[sy1:sy2, sx1:sx2] & (
                (sub_lum > self.config.glare_luminance_threshold)
                | (sub_lum < self.config.shadow_luminance_threshold)
            )
        timings_ms["layer1_comb_segmentation"] = max(0.0, (self.clock_fn() - t_seg) * 1000.0)

        # Pass 2 — Adult Bees & Inscribed-Ellipse Occlusion Mask (Original RGB ONLY)
        t_p2 = self.clock_fn()
        if self.bee_detector is None and self.use_bee_counter and (not gate_report.passed or not comb_found):
            self._last_pass2_meta = {}
            bee_records, bee_occlusion_mask, bee_coverage_pct = (
                [],
                np.zeros((orig_h, orig_w), dtype=bool),
                0.0,
            )
        else:
            bee_records, bee_occlusion_mask, bee_coverage_pct = self._run_pass2_bees(
                raw_rgb, comb_mask
            )
        timings_ms["pass2_bees"] = max(0.0, (self.clock_fn() - t_p2) * 1000.0)

        # Pass 1 — Comb & Brood Census (Original RGB ONLY)
        t_p1 = self.clock_fn()
        p1 = self._run_pass1_cells(
            raw_rgb=raw_rgb,
            comb_mask=comb_mask,
            bee_occlusion_mask=bee_occlusion_mask,
            unreadable_mask=unreadable_mask,
            pipeline_mode=pipeline_mode,
            target_status=target_status,
        )
        timings_ms["pass1_comb"] = max(0.0, (self.clock_fn() - t_p1) * 1000.0)

        # Pass 3 — Hybrid Raw + Tile-Local CLAHE SAHI + WBF (Mode B ONLY)
        t_p3 = self.clock_fn()
        p3 = self._run_pass3_issues(
            raw_rgb=raw_rgb,
            comb_mask=comb_mask,
            bee_occlusion_mask=bee_occlusion_mask,
            pipeline_mode=pipeline_mode,
            pipeline_start_t=t_start,
            server_deadline_s=deadline_s,
        )
        timings_ms["pass3_issues"] = max(0.0, (self.clock_fn() - t_p3) * 1000.0)

        # Scientific Metrics: COLOSS 95% Wilson Score CI & IPM Tiering
        adult_bee_count = int(self._last_pass2_meta.get("adult_bee_count", len(bee_records)))
        varroa_count = int(p3["counts"].get("varroa_mite", 0))
        dwv_count = int(p3["counts"].get("deformed_wing_bee", 0))
        varroa_per_100 = (
            round(100.0 * varroa_count / float(adult_bee_count), 2)
            if adult_bee_count > 0
            else 0.0
        )
        ci_lo, ci_hi = compute_wilson_ci_95(varroa_count, adult_bee_count)
        coloss_info = classify_coloss_varroa_tier(varroa_per_100)
        if (varroa_per_100 > 3.0 and adult_bee_count >= 100) or dwv_count >= 2:
            ipm_tier = "action_required"
        elif varroa_per_100 >= 2.0 or (
            0 < adult_bee_count < 150 and varroa_count > 0 and ci_hi >= 3.0
        ):
            ipm_tier = "caution"
        else:
            ipm_tier = "normal"

        # Active learning triage band count (0.35 <= conf <= 0.65)
        al_lo, al_hi = self.config.active_learning_band
        al_count = sum(
            1
            for d in p3["detections"]
            if al_lo <= float(d.get("calibrated_conf", 0.0)) <= al_hi
        )

        # Optional 3-layer JPEG overlay (<= 400 KB, quality=82, centroid bee style)
        overlay_bytes: Optional[bytes] = None
        if return_overlay:
            t_ov = self.clock_fn()
            render_cells = [
                {
                    "x_norm": c["x_norm"],
                    "y_norm": c["y_norm"],
                    "radius_norm": c["radius_norm"],
                    "cell_class": _RENDER_COLOR_KEY_COMPAT.get(c["cell_class"], c["cell_class"]),
                }
                for c in p1["kept_cells"]
            ]
            queen_markers = [
                {
                    "bbox_norm": d["bbox_norm"],
                    "kind": d["class_name"],
                    "confidence": d["calibrated_conf"],
                }
                for d in p3["detections"]
                if d["class_name"] in ("queen_cup", "capped_queen_cell", "queen_bee")
            ]
            issue_boxes = [
                {
                    "bbox_norm": d["bbox_norm"],
                    "label": d["class_name"],
                    "confidence": d["calibrated_conf"],
                }
                for d in p3["detections"]
                if d["class_name"] not in ("queen_cup", "capped_queen_cell", "queen_bee")
            ]
            proxy_result = SimpleNamespace(
                cells=render_cells,
                bee_boxes=bee_records,
                queen_cells=queen_markers,
                total_cells_detected=p1["visible_cells"] if p1["visible_cells"] > 0 else p1["detected_cells"],
                total_bees=adult_bee_count,
            )
            overlay_bytes = render_framesense_overlay(
                raw_rgb,
                proxy_result,
                issues=issue_boxes,
                occluded_mask=comb_mask & bee_occlusion_mask,
                max_dim=self.config.overlay_max_dim,
                quality=self.config.overlay_quality,
                bee_render_style="centroid",
                pipeline_mode=pipeline_mode,
            )
            timings_ms["overlay_render"] = max(0.0, (self.clock_fn() - t_ov) * 1000.0)

        timings_ms["total"] = max(0.0, (self.clock_fn() - t_start) * 1000.0)
        insufficient_classes = [
            k for k, v in target_status.items() if v == "INSUFFICIENT_RESOLUTION"
        ]

        return FrameSenseV3Result(
            schema_version=SCHEMA_VERSION,
            resolution_mode=resolution_mode,
            pipeline_mode=pipeline_mode,
            optical_gate=gate_report,
            orig_width=orig_w,
            orig_height=orig_h,
            working_width=int(p3["working_width"]),
            working_height=int(p3["working_height"]),
            comb_found=comb_found,
            comb_area_px=comb_area_px,
            comb_area_fraction=comb_area_fraction,
            comb_polygon=comb_polygon,
            comb_mask=comb_mask,
            bee_occlusion_mask=bee_occlusion_mask,
            pitch_px=float(p1["pitch_px"]),
            px_per_mm=p1["px_per_mm"],
            scale_method=str(p1["scale_method"]),
            cell_area_px2=float(p1["cell_area_px2"]),
            target_status=target_status,
            insufficient_resolution_classes=insufficient_classes,
            total_frame_cells=int(p1["total_frame_cells"]),
            bee_occluded_cells=int(p1["bee_occluded_cells"]),
            unreadable_glare_shadow_cells=int(p1["unreadable_glare_shadow_cells"]),
            visible_cells=int(p1["visible_cells"]),
            detected_cells=int(p1["detected_cells"]),
            occluded_dropped_cells=int(p1["occluded_dropped_cells"]),
            eggs_suppressed_mode_a=int(p1["eggs_suppressed_mode_a"]),
            eggs_outside_parallax_suppressed=int(p1["eggs_outside_parallax_suppressed"]),
            cell_counts=p1["cell_counts"],
            visible_area_percentages=p1["visible_area_percentages"],
            frame_area_percentages=p1["frame_area_percentages"],
            brood_solidity_pct=p1["brood_solidity_pct"],
            drone_brood_pct=float(p1["drone_brood_pct"]),
            brood_to_food_ratio=p1["brood_to_food_ratio"],
            readable_comb_pct=float(p1["readable_comb_pct"]),
            kept_cells=p1["kept_cells"],
            adult_bee_count=adult_bee_count,
            bee_coverage_pct=float(bee_coverage_pct),
            bee_boxes=bee_records,
            bee_count_method=self._last_pass2_meta.get("method"),
            bee_count_confidence=self._last_pass2_meta.get("confidence"),
            bee_density_per_dm2=self._last_pass2_meta.get("density_per_dm2"),
            pass3_status=str(p3["status"]),
            pass3_skipped_reason=p3["skipped_reason"],
            deadline_triggered=bool(p3["deadline_triggered"]),
            tiles_total=int(p3["tiles_total"]),
            tiles_pruned=int(p3["tiles_pruned"]),
            tiles_processed=int(p3["tiles_processed"]),
            clahe_tiles_skipped_budget=int(p3["clahe_tiles_skipped_budget"]),
            issue_counts=p3["counts"],
            issue_detections=p3["detections"],
            varroa_per_100_bees=varroa_per_100,
            varroa_wilson_95_ci=(ci_lo, ci_hi),
            ipm_tier=ipm_tier,
            coloss_tier_label=coloss_info["coloss_tier"],
            coloss_protocol=coloss_info["coloss_protocol"],
            pass_timings_ms=timings_ms,
            overlay_jpeg_bytes=overlay_bytes,
            active_learning_enqueued_count=al_count,
        )
