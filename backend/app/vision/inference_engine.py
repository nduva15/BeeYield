"""Three-Pass FrameSense v2 Inference Engine (`app.vision.inference_engine`).

Portability invariant:
  - Imports cleanly without `cv2`, `torch`, `ultralytics`, or `boto3`.
  - Uses pure NumPy/Pillow fallbacks for CIE L*a*b* CLAHE, SAHI tiling, and
    class-aware NMS (with optional `cv2` acceleration for CLAHE when present).
  - Lazily imports `ultralytics.YOLO` only when loading filesystem weights.
"""

from __future__ import annotations

import io
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, Union

import numpy as np
from PIL import Image, ImageOps

from app.vision.optical_gate import OpticalGateResult, OpticalTier, evaluate_optical_gate
from app.vision.overlay_renderer import BoxDetection, OverlayPayload, PointDetection

# ---------------------------------------------------------------------------
# Canonical FrameSense v2 Taxonomy & Parameters (SPEC.md §2 & §3 R2)
# ---------------------------------------------------------------------------

PASS1_CELL_CLASSES: Tuple[str, ...] = (
    "capped_worker_brood",
    "capped_honey",
    "open_larvae",
    "nectar",
    "eggs",
    "bee_bread_pollen",
    "drone_brood",
    "empty_cell",
)

PASS2_BEE_CLASSES: Tuple[str, ...] = ("adult_bee",)

PASS3_ISSUE_CLASSES: Tuple[str, ...] = (
    "varroa_mite",
    "deformed_wing_bee",
    "abnormal_larva",
    "queen_cup",
    "capped_queen_cell",
    "queen_bee",
)

PASS1_IMGSZ: int = 1280
PASS1_CONF: float = 0.30
PASS1_IOU: float = 0.50

PASS2_IMGSZ: int = 1280
PASS2_CONF: float = 0.35
PASS2_IOU: float = 0.45

PASS3_TILE_SIZE: int = 640
PASS3_TILE_OVERLAP: float = 0.20
PASS3_CONF: float = 0.35
PASS3_IOU: float = 0.45
PASS3_CLASS_NMS_IOU: float = 0.45

TRIAGE_CONF_MIN: float = 0.35
TRIAGE_CONF_MAX: float = 0.65

FOOD_STORE_CLASSES: frozenset[str] = frozenset(
    {"capped_honey", "nectar", "bee_bread_pollen"}
)

_PASS1_ALIAS_MAP: Dict[str, str] = {
    "capped_worker_brood": "capped_worker_brood",
    "worker_brood": "capped_worker_brood",
    "healthy_capped_brood": "capped_worker_brood",
    "capped_honey": "capped_honey",
    "honey": "capped_honey",
    "sealed_honey": "capped_honey",
    "open_larvae": "open_larvae",
    "larvae": "open_larvae",
    "larva": "open_larvae",
    "healthy_larva": "open_larvae",
    "nectar": "nectar",
    "open_nectar": "nectar",
    "eggs": "eggs",
    "egg": "eggs",
    "bee_bread_pollen": "bee_bread_pollen",
    "bee_bread": "bee_bread_pollen",
    "pollen_cell": "bee_bread_pollen",
    "pollen": "bee_bread_pollen",
    "drone_brood": "drone_brood",
    "empty_cell": "empty_cell",
    "empty": "empty_cell",
}

_PASS2_ALIAS_MAP: Dict[str, str] = {
    "adult_bee": "adult_bee",
    "worker": "adult_bee",
    "drone": "adult_bee",
    "bee_body": "adult_bee",
    "drone_bee": "adult_bee",
}

_PASS3_ALIAS_MAP: Dict[str, str] = {
    "varroa_mite": "varroa_mite",
    "varroa": "varroa_mite",
    "deformed_wing_bee": "deformed_wing_bee",
    "deformed_wing": "deformed_wing_bee",
    "dwv": "deformed_wing_bee",
    "abnormal_larva": "abnormal_larva",
    "suspected_disease_cell": "abnormal_larva",
    "chalkbrood": "abnormal_larva",
    "afb": "abnormal_larva",
    "efb": "abnormal_larva",
    "sacbrood": "abnormal_larva",
    "queen_cup": "queen_cup",
    "capped_queen_cell": "capped_queen_cell",
    "queen_cell": "capped_queen_cell",
    "queen_bee": "queen_bee",
    "queen": "queen_bee",
}

_ISSUE_SEVERITY: Dict[str, str] = {
    "varroa_mite": "critical",
    "deformed_wing_bee": "critical",
    "abnormal_larva": "critical",
    "queen_cup": "warning",
    "capped_queen_cell": "warning",
    "queen_bee": "warning",
}


# ---------------------------------------------------------------------------
# Image Decoding & CIE L*a*b* CLAHE
# ---------------------------------------------------------------------------


def _ensure_rgb_uint8(image: Union[np.ndarray, Image.Image, bytes]) -> np.ndarray:
    """Decode bytes, PIL Image, or ndarray to a fresh HxWx3 uint8 RGB numpy array."""
    if isinstance(image, (bytes, bytearray, memoryview)):
        raw = bytes(image)
        if not raw:
            raise ValueError("Empty image bytes")
        with Image.open(io.BytesIO(raw)) as opened:
            pil_rgb = ImageOps.exif_transpose(opened).convert("RGB")
        return np.array(pil_rgb, dtype=np.uint8, copy=True)

    if isinstance(image, Image.Image):
        pil_rgb = ImageOps.exif_transpose(image).convert("RGB")
        return np.array(pil_rgb, dtype=np.uint8, copy=True)

    if isinstance(image, np.ndarray):
        if image.size == 0 or image.ndim not in (2, 3):
            raise ValueError("Unsupported ndarray shape")
        if image.ndim == 2:
            arr = np.repeat(image[:, :, np.newaxis], 3, axis=2)
        elif image.shape[2] == 1:
            arr = np.repeat(image, 3, axis=2)
        elif image.shape[2] in (3, 4):
            arr = image[:, :, :3]
        else:
            raise ValueError(f"Unsupported channel count: {image.shape[2]}")

        if np.issubdtype(arr.dtype, np.floating):
            if not np.all(np.isfinite(arr)):
                raise ValueError("Non-finite values in floating-point image")
            max_val = float(np.max(arr))
            min_val = float(np.min(arr))
            if max_val <= 1.0 and min_val >= 0.0:
                scaled = np.clip(arr.astype(np.float32) * 255.0, 0.0, 255.0)
            else:
                scaled = np.clip(arr.astype(np.float32), 0.0, 255.0)
            return np.rint(scaled).astype(np.uint8)
        if arr.dtype == np.uint8:
            return np.array(arr, dtype=np.uint8, copy=True)
        if np.issubdtype(arr.dtype, np.integer) or arr.dtype == np.bool_:
            return np.clip(arr, 0, 255).astype(np.uint8)
        raise ValueError(f"Unsupported ndarray dtype: {arr.dtype}")

    raise TypeError(f"Unsupported image type: {type(image).__name__}")


def _rgb_to_lab_numpy(rgb_uint8: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Convert HxWx3 uint8 sRGB into CIE L* [0, 100], a*, b* (D65)."""
    srgb = rgb_uint8.astype(np.float32) / 255.0
    linear = np.where(
        srgb <= 0.04045,
        srgb / 12.92,
        np.power(np.maximum((srgb + 0.055) / 1.055, 0.0), 2.4),
    )
    r = linear[:, :, 0]
    g = linear[:, :, 1]
    b = linear[:, :, 2]

    # IEC 61966-2-1 sRGB -> D65 XYZ
    x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
    y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
    z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883

    eps = 216.0 / 24389.0  # (6/29)^3
    kappa_factor = 841.0 / 108.0  # (29/6)^2 / 3
    offset = 4.0 / 29.0

    def _f(t: np.ndarray) -> np.ndarray:
        return np.where(t > eps, np.cbrt(np.maximum(t, 0.0)), kappa_factor * t + offset)

    fx = _f(x)
    fy = _f(y)
    fz = _f(z)

    l_star = 116.0 * fy - 16.0
    a_star = 500.0 * (fx - fy)
    b_star = 200.0 * (fy - fz)
    return l_star.astype(np.float32), a_star.astype(np.float32), b_star.astype(np.float32)


def _lab_to_rgb_numpy(l_star: np.ndarray, a_star: np.ndarray, b_star: np.ndarray) -> np.ndarray:
    """Convert CIE L* [0, 100], a*, b* (D65) back to HxWx3 uint8 sRGB."""
    fy = (l_star + 16.0) / 116.0
    fx = fy + (a_star / 500.0)
    fz = fy - (b_star / 200.0)

    delta = 6.0 / 29.0
    inv_kappa = 108.0 / 841.0
    offset = 4.0 / 29.0

    def _f_inv(ft: np.ndarray) -> np.ndarray:
        return np.where(ft > delta, ft * ft * ft, inv_kappa * (ft - offset))

    x = 0.95047 * _f_inv(fx)
    y = _f_inv(fy)
    z = 1.08883 * _f_inv(fz)

    r_lin = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z
    g_lin = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z
    b_lin = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z

    linear = np.stack((r_lin, g_lin, b_lin), axis=2)
    linear = np.clip(linear, 0.0, 1.0)
    srgb = np.where(
        linear <= 0.0031308,
        12.92 * linear,
        1.055 * np.power(linear, 1.0 / 2.4) - 0.055,
    )
    return np.rint(np.clip(srgb * 255.0, 0.0, 255.0)).astype(np.uint8)


def _clahe_channel_numpy(
    channel_u8: np.ndarray,
    clip_limit: float,
    tile_grid_size: Tuple[int, int],
) -> np.ndarray:
    """Pure-NumPy tiled CLAHE with bilinear LUT interpolation on a 2D uint8 channel."""
    h, w = channel_u8.shape
    if h == 0 or w == 0:
        return channel_u8.copy()

    gx = max(1, min(int(tile_grid_size[0]), w))
    gy = max(1, min(int(tile_grid_size[1]), h))
    if gx == 1 and gy == 1:
        hist = np.bincount(channel_u8.ravel(), minlength=256).astype(np.float64)
        clip_thresh = max(1.0, float(clip_limit) * (channel_u8.size / 256.0))
        excess = np.maximum(hist - clip_thresh, 0.0).sum()
        hist = np.minimum(hist, clip_thresh) + excess / 256.0
        cdf = np.cumsum(hist)
        lut = np.rint(np.clip(cdf * 255.0 / max(cdf[-1], 1.0), 0.0, 255.0)).astype(np.uint8)
        return lut[channel_u8]

    y_edges = np.linspace(0, h, gy + 1, dtype=np.int32)
    x_edges = np.linspace(0, w, gx + 1, dtype=np.int32)

    luts = np.zeros((gy, gx, 256), dtype=np.float32)
    cy = np.empty(gy, dtype=np.float32)
    cx = np.empty(gx, dtype=np.float32)

    for iy in range(gy):
        y0, y1 = int(y_edges[iy]), int(y_edges[iy + 1])
        cy[iy] = 0.5 * (y0 + y1 - 1)
        for ix in range(gx):
            x0, x1 = int(x_edges[ix]), int(x_edges[ix + 1])
            cx[ix] = 0.5 * (x0 + x1 - 1)
            tile = channel_u8[y0:y1, x0:x1]
            n_px = max(1, tile.size)
            hist = np.bincount(tile.ravel(), minlength=256).astype(np.float64)
            clip_thresh = max(1.0, float(clip_limit) * (n_px / 256.0))
            excess = np.maximum(hist - clip_thresh, 0.0).sum()
            hist = np.minimum(hist, clip_thresh) + (excess / 256.0)
            cdf = np.cumsum(hist)
            luts[iy, ix, :] = np.clip(cdf * (255.0 / max(cdf[-1], 1.0)), 0.0, 255.0).astype(
                np.float32
            )

    ys = np.arange(h, dtype=np.float32)
    xs = np.arange(w, dtype=np.float32)

    # For each y, locate bounding tile center indices (ty0, ty1) and weight wy
    ty1 = np.searchsorted(cy, ys, side="right")
    ty0 = ty1 - 1
    ty0_clamped = np.clip(ty0, 0, gy - 1)
    ty1_clamped = np.clip(ty1, 0, gy - 1)
    dy = np.where(
        ty1_clamped > ty0_clamped,
        cy[ty1_clamped] - cy[ty0_clamped],
        1.0,
    )
    wy = np.where(
        ty1_clamped > ty0_clamped,
        (ys - cy[ty0_clamped]) / dy,
        0.0,
    ).astype(np.float32)[:, np.newaxis]

    tx1 = np.searchsorted(cx, xs, side="right")
    tx0 = tx1 - 1
    tx0_clamped = np.clip(tx0, 0, gx - 1)
    tx1_clamped = np.clip(tx1, 0, gx - 1)
    dx = np.where(
        tx1_clamped > tx0_clamped,
        cx[tx1_clamped] - cx[tx0_clamped],
        1.0,
    )
    wx = np.where(
        tx1_clamped > tx0_clamped,
        (xs - cx[tx0_clamped]) / dx,
        0.0,
    ).astype(np.float32)[np.newaxis, :]

    ty0_grid = ty0_clamped[:, np.newaxis]
    ty1_grid = ty1_clamped[:, np.newaxis]
    tx0_grid = tx0_clamped[np.newaxis, :]
    tx1_grid = tx1_clamped[np.newaxis, :]

    v00 = luts[ty0_grid, tx0_grid, channel_u8]
    v01 = luts[ty0_grid, tx1_grid, channel_u8]
    v10 = luts[ty1_grid, tx0_grid, channel_u8]
    v11 = luts[ty1_grid, tx1_grid, channel_u8]

    top = v00 * (1.0 - wx) + v01 * wx
    bot = v10 * (1.0 - wx) + v11 * wx
    out = top * (1.0 - wy) + bot * wy
    return np.rint(np.clip(out, 0.0, 255.0)).astype(np.uint8)


def _apply_clahe_rgb_numpy(
    rgb_uint8: np.ndarray,
    *,
    clip_limit: float = 2.0,
    tile_grid_size: Tuple[int, int] = (8, 8),
) -> np.ndarray:
    l_star, a_star, b_star = _rgb_to_lab_numpy(rgb_uint8)
    l_u8 = np.rint(np.clip(l_star * 2.55, 0.0, 255.0)).astype(np.uint8)
    l_eq_u8 = _clahe_channel_numpy(l_u8, clip_limit=clip_limit, tile_grid_size=tile_grid_size)
    l_eq = l_eq_u8.astype(np.float32) / 2.55
    return _lab_to_rgb_numpy(l_eq, a_star, b_star)


def apply_clahe_rgb(
    rgb: np.ndarray,
    *,
    clip_limit: float = 2.0,
    tile_grid_size: Tuple[int, int] = (8, 8),
) -> np.ndarray:
    """Apply CLAHE in CIE L*a*b* luminance space on an RGB image.

    Uses OpenCV when installed and falls back to pure NumPy CIE L*a*b* CLAHE
    otherwise. Never mutates the caller's array and always returns an HxWx3 uint8 array.
    """
    rgb_uint8 = _ensure_rgb_uint8(rgb)
    if clip_limit <= 0.0:
        return rgb_uint8

    try:
        import cv2  # type: ignore[import-not-found]
    except ImportError:
        return _apply_clahe_rgb_numpy(
            rgb_uint8,
            clip_limit=clip_limit,
            tile_grid_size=tile_grid_size,
        )

    lab = cv2.cvtColor(rgb_uint8, cv2.COLOR_RGB2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    clahe = cv2.createCLAHE(
        clipLimit=float(clip_limit),
        tileGridSize=(int(tile_grid_size[0]), int(tile_grid_size[1])),
    )
    l_eq = clahe.apply(l_chan)
    merged = cv2.merge((l_eq, a_chan, b_chan))
    return np.ascontiguousarray(cv2.cvtColor(merged, cv2.COLOR_LAB2RGB), dtype=np.uint8)


# ---------------------------------------------------------------------------
# SAHI Tiling & Class-Aware NMS
# ---------------------------------------------------------------------------


def _axis_starts(length: int, tile_size: int, stride: int) -> List[Tuple[int, int]]:
    if length <= 0:
        return []
    if length <= tile_size:
        return [(0, length)]
    starts: List[int] = []
    pos = 0
    while pos + tile_size < length:
        starts.append(pos)
        pos += stride
    last = length - tile_size
    if not starts or starts[-1] != last:
        starts.append(last)
    return [(s, s + tile_size) for s in starts]


def generate_sahi_tiles(
    width: int,
    height: int,
    *,
    tile_size: int = PASS3_TILE_SIZE,
    overlap_ratio: float = PASS3_TILE_OVERLAP,
) -> List[Tuple[int, int, int, int]]:
    """Generate deterministic (x1, y1, x2, y2) SAHI pixel crops covering the frame."""
    if width <= 0 or height <= 0 or tile_size <= 0:
        return []
    clamped_overlap = max(0.0, min(0.95, float(overlap_ratio)))
    stride = max(1, int(round(tile_size * (1.0 - clamped_overlap))))

    x_ranges = _axis_starts(int(width), int(tile_size), stride)
    y_ranges = _axis_starts(int(height), int(tile_size), stride)

    tiles: List[Tuple[int, int, int, int]] = []
    for y1, y2 in y_ranges:
        for x1, x2 in x_ranges:
            tiles.append((x1, y1, x2, y2))
    return tiles


def _box_iou(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> float:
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
    if union <= 0.0:
        return 0.0
    return inter / union


def _extract_xyxy_and_conf(det: Mapping[str, Any]) -> Tuple[Tuple[float, float, float, float], float]:
    if "xyxy" in det and isinstance(det["xyxy"], (list, tuple, np.ndarray)):
        vals = [float(v) for v in det["xyxy"][:4]]
        x1, y1, x2, y2 = vals
    else:
        x1 = float(det.get("x1", 0.0))
        y1 = float(det.get("y1", 0.0))
        x2 = float(det.get("x2", 0.0))
        y2 = float(det.get("y2", 0.0))
    if x2 < x1:
        x1, x2 = x2, x1
    if y2 < y1:
        y1, y2 = y2, y1
    conf = float(det.get("confidence", det.get("conf", 0.0)))
    return (x1, y1, x2, y2), conf


def class_aware_nms(
    detections: Sequence[Dict[str, Any]],
    *,
    iou_thresh: float = PASS3_CLASS_NMS_IOU,
) -> List[Dict[str, Any]]:
    """Perform pure-NumPy/Python class-wise greedy NMS without mutating inputs."""
    if not detections:
        return []

    by_class: Dict[str, List[Tuple[int, Dict[str, Any], Tuple[float, float, float, float], float]]] = {}
    for idx, det in enumerate(detections):
        label_key = str(det.get("label") if det.get("label") is not None else det.get("class_id", ""))
        box, conf = _extract_xyxy_and_conf(det)
        by_class.setdefault(label_key, []).append((idx, det, box, conf))

    kept_indexed: List[Tuple[int, float, Dict[str, Any]]] = []
    for group in by_class.values():
        ordered = sorted(group, key=lambda item: (-item[3], item[0]))
        suppressed = [False] * len(ordered)
        for i in range(len(ordered)):
            if suppressed[i]:
                continue
            orig_idx, det_i, box_i, conf_i = ordered[i]
            kept_indexed.append((orig_idx, conf_i, dict(det_i)))
            for j in range(i + 1, len(ordered)):
                if suppressed[j]:
                    continue
                if _box_iou(box_i, ordered[j][2]) > iou_thresh:
                    suppressed[j] = True

    kept_indexed.sort(key=lambda item: (-item[1], item[0]))
    return [item[2] for item in kept_indexed]


# ---------------------------------------------------------------------------
# Prediction Extraction & Label Normalization
# ---------------------------------------------------------------------------


def _to_numpy(val: Any) -> np.ndarray:
    if hasattr(val, "detach"):
        val = val.detach()
    if hasattr(val, "cpu"):
        val = val.cpu()
    if hasattr(val, "numpy"):
        return np.asarray(val.numpy())
    return np.asarray(val)


def _canonicalize_label(
    raw_label: Optional[Any],
    class_id: Optional[int],
    canonical_classes: Tuple[str, ...],
    alias_map: Dict[str, str],
) -> Optional[str]:
    if raw_label is not None:
        key = str(raw_label).strip().lower().replace(" ", "_").replace("-", "_")
        if key in alias_map:
            return alias_map[key]
    if class_id is not None and 0 <= int(class_id) < len(canonical_classes):
        return canonical_classes[int(class_id)]
    return None


def _clamp01(v: float) -> float:
    if not math.isfinite(v):
        return 0.0
    return max(0.0, min(1.0, float(v)))


def _normalize_single_detection(
    raw: Mapping[str, Any],
    *,
    img_w: int,
    img_h: int,
    canonical_classes: Tuple[str, ...],
    alias_map: Dict[str, str],
    model_names: Optional[Mapping[int, str]] = None,
) -> Optional[Dict[str, Any]]:
    raw_cls = raw.get("class_id", raw.get("cls"))
    class_id: Optional[int] = int(raw_cls) if raw_cls is not None else None
    raw_label = raw.get("label", raw.get("name"))
    if raw_label is None and class_id is not None and model_names and class_id in model_names:
        raw_label = model_names[class_id]

    label = _canonicalize_label(raw_label, class_id, canonical_classes, alias_map)
    if label is None:
        return None
    canonical_id = canonical_classes.index(label)

    conf_raw = raw.get("confidence", raw.get("conf", 1.0))
    conf = float(conf_raw)
    if not math.isfinite(conf):
        return None

    has_box = False
    if "xyxy" in raw and isinstance(raw["xyxy"], (list, tuple, np.ndarray)):
        x1, y1, x2, y2 = [float(v) for v in raw["xyxy"][:4]]
        has_box = True
    elif all(k in raw for k in ("x1", "y1", "x2", "y2")):
        x1 = float(raw["x1"])
        y1 = float(raw["y1"])
        x2 = float(raw["x2"])
        y2 = float(raw["y2"])
        has_box = True
    elif ("cx" in raw and "cy" in raw) or ("x" in raw and "y" in raw):
        cx_val = float(raw.get("cx", raw.get("x", 0.0)))
        cy_val = float(raw.get("cy", raw.get("y", 0.0)))
        bw = float(raw.get("w", 0.0))
        bh = float(raw.get("h", 0.0))
        x1 = cx_val - bw * 0.5
        y1 = cy_val - bh * 0.5
        x2 = cx_val + bw * 0.5
        y2 = cy_val + bh * 0.5
    else:
        return None

    if x2 < x1:
        x1, x2 = x2, x1
    if y2 < y1:
        y1, y2 = y2, y1

    is_normalized = raw.get("normalized")
    if is_normalized is None:
        max_coord = max(abs(x1), abs(y1), abs(x2), abs(y2))
        is_normalized = max_coord <= 1.0 + 1e-6

    if not is_normalized:
        w_f = float(max(img_w, 1))
        h_f = float(max(img_h, 1))
        x1, x2 = x1 / w_f, x2 / w_f
        y1, y2 = y1 / h_f, y2 / h_f

    x1 = _clamp01(x1)
    y1 = _clamp01(y1)
    x2 = _clamp01(x2)
    y2 = _clamp01(y2)
    cx = 0.5 * (x1 + x2)
    cy = 0.5 * (y1 + y2)

    return {
        "class_id": canonical_id,
        "label": label,
        "confidence": round(max(0.0, min(1.0, conf)), 6),
        "x1": x1,
        "y1": y1,
        "x2": x2,
        "y2": y2,
        "cx": cx,
        "cy": cy,
        "has_box": has_box or (x2 > x1 and y2 > y1),
    }


def _extract_predictions(
    raw_output: Any,
    *,
    img_w: int,
    img_h: int,
    canonical_classes: Tuple[str, ...],
    alias_map: Dict[str, str],
) -> List[Dict[str, Any]]:
    """Normalize either stub detection dicts or Ultralytics Results into canonical dicts."""
    if raw_output is None:
        return []

    raw_items: List[Tuple[Mapping[str, Any], Optional[Mapping[int, str]]]] = []

    if isinstance(raw_output, Mapping):
        raw_items.append((raw_output, None))
    elif isinstance(raw_output, (list, tuple)):
        for elem in raw_output:
            if isinstance(elem, Mapping):
                raw_items.append((elem, None))
            elif hasattr(elem, "boxes"):
                raw_items.extend(_unpack_ultralytics_result(elem))
    elif hasattr(raw_output, "boxes"):
        raw_items.extend(_unpack_ultralytics_result(raw_output))
    elif isinstance(raw_output, Iterable):
        for elem in raw_output:
            if isinstance(elem, Mapping):
                raw_items.append((elem, None))

    normalized: List[Dict[str, Any]] = []
    for item, names in raw_items:
        det = _normalize_single_detection(
            item,
            img_w=img_w,
            img_h=img_h,
            canonical_classes=canonical_classes,
            alias_map=alias_map,
            model_names=names,
        )
        if det is not None:
            normalized.append(det)
    return normalized


def _unpack_ultralytics_result(
    res: Any,
) -> List[Tuple[Mapping[str, Any], Optional[Mapping[int, str]]]]:
    boxes = getattr(res, "boxes", None)
    if boxes is None:
        return []
    names = getattr(res, "names", None)
    names_map: Optional[Dict[int, str]] = None
    if isinstance(names, Mapping):
        names_map = {int(k): str(v) for k, v in names.items()}
    elif isinstance(names, (list, tuple)):
        names_map = {i: str(v) for i, v in enumerate(names)}

    xyxy_arr = _to_numpy(getattr(boxes, "xyxy", []))
    conf_arr = _to_numpy(getattr(boxes, "conf", []))
    cls_arr = _to_numpy(getattr(boxes, "cls", []))

    items: List[Tuple[Mapping[str, Any], Optional[Mapping[int, str]]]] = []
    for i in range(len(xyxy_arr)):
        coords = xyxy_arr[i]
        items.append(
            (
                {
                    "xyxy": [float(coords[0]), float(coords[1]), float(coords[2]), float(coords[3])],
                    "conf": float(conf_arr[i]) if i < len(conf_arr) else 1.0,
                    "class_id": int(cls_arr[i]) if i < len(cls_arr) else 0,
                },
                names_map,
            )
        )
    return items


# ---------------------------------------------------------------------------
# Engine Result & Three-Pass FrameSenseEngine
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class FrameSenseInferenceResult:
    """Immutable output of the three-pass FrameSense v2 inference pipeline."""

    gate_result: OpticalGateResult
    pest_screening_status: str
    overlay_payload: OverlayPayload
    diagnostics: Dict[str, Any]
    occluded_mask: Optional[np.ndarray] = None

    def to_dict(self) -> Dict[str, Any]:
        """Serialize inference result to a JSON-compatible dictionary."""
        return {
            "gate": self.gate_result.to_dict(),
            "pest_screening_status": self.pest_screening_status,
            "diagnostics": dict(self.diagnostics),
            "overlay": {
                "title": self.overlay_payload.title,
                "resolution_mode": self.overlay_payload.resolution_mode,
                "readable_pct": self.overlay_payload.readable_pct,
                "cells_count": len(self.overlay_payload.cells),
                "bees_count": len(self.overlay_payload.bees),
                "issues_count": len(self.overlay_payload.issues),
            },
        }


def _load_yolo_weights(weights_path: str) -> Any:
    path = Path(weights_path)
    if not path.exists():
        raise FileNotFoundError(f"YOLO weights file not found: {weights_path}")
    from ultralytics import YOLO  # type: ignore[import-not-found]

    return YOLO(str(path))


def _invoke_predictor(
    model: Any,
    rgb_img: np.ndarray,
    *,
    imgsz: int,
    conf: float,
    iou: float,
) -> Any:
    if model is None:
        return []
    if callable(model):
        return model(rgb_img, imgsz=imgsz, conf=conf, iou=iou)
    if hasattr(model, "predict"):
        return model.predict(rgb_img, imgsz=imgsz, conf=conf, iou=iou)
    raise TypeError(f"Model object of type {type(model).__name__} is neither callable nor has .predict()")


def _is_triage_confidence(conf: float) -> bool:
    return TRIAGE_CONF_MIN <= float(conf) <= TRIAGE_CONF_MAX


class FrameSenseEngine:
    """Three-pass FrameSense v2 inference engine (Comb Cells -> Bees -> HD SAHI+CLAHE Pests)."""

    def __init__(
        self,
        *,
        pass1_model: Any = None,
        pass2_model: Any = None,
        pass3_model: Any = None,
        pass1_weights: Optional[str] = None,
        pass2_weights: Optional[str] = None,
        pass3_weights: Optional[str] = None,
    ) -> None:
        self._pass1_model = pass1_model
        self._pass2_model = pass2_model
        self._pass3_model = pass3_model
        self._pass1_weights = pass1_weights
        self._pass2_weights = pass2_weights
        self._pass3_weights = pass3_weights

    def _get_pass_model(self, pass_num: int) -> Any:
        if pass_num == 1:
            if self._pass1_model is None and self._pass1_weights:
                self._pass1_model = _load_yolo_weights(self._pass1_weights)
            return self._pass1_model
        if pass_num == 2:
            if self._pass2_model is None and self._pass2_weights:
                self._pass2_model = _load_yolo_weights(self._pass2_weights)
            return self._pass2_model
        if pass_num == 3:
            if self._pass3_model is None and self._pass3_weights:
                self._pass3_model = _load_yolo_weights(self._pass3_weights)
            return self._pass3_model
        raise ValueError(f"Invalid pass number: {pass_num}")

    def run_sync(
        self,
        image: Union[np.ndarray, Image.Image, bytes],
        *,
        title: str = "FrameSense v2",
    ) -> FrameSenseInferenceResult:
        """Execute the optical quality gate and conditional 3-pass inference synchronously."""
        gate_result = evaluate_optical_gate(image)

        if gate_result.tier == OpticalTier.REJECTED:
            empty_cells = {c: 0 for c in PASS1_CELL_CLASSES}
            empty_issues = {c: 0 for c in PASS3_ISSUE_CLASSES}
            diagnostics: Dict[str, Any] = {
                "tier": OpticalTier.REJECTED.value,
                "resolution_mode": "rejected",
                "gate_passed": False,
                "rejection_reasons": list(gate_result.rejection_reasons),
                "pest_screening_status": "REJECTED",
                "cell_counts": empty_cells,
                "food_stores_pct": 0.0,
                "brood_solidity_pct": 0.0,
                "adult_bees": {"count": 0, "bee_coverage_pct": 0.0},
                "issues": {
                    "counts": empty_issues,
                    "detections": [],
                    "varroa_mite": {"count": 0, "per_100_bees": None},
                },
                "swarm_visual_signals": {
                    "queen_cup_count": 0,
                    "capped_queen_cell_count": 0,
                    "queen_present": False,
                    "drone_brood_pct": 0.0,
                    "swarm_signal_active": False,
                },
                "triage_detections": [],
                "triage_required": False,
            }
            overlay = OverlayPayload(
                cells=[],
                bees=[],
                issues=[],
                title=title,
                readable_pct=0.0,
                resolution_mode="rejected",
                subtitle=gate_result.coaching_en,
            )
            return FrameSenseInferenceResult(
                gate_result=gate_result,
                pest_screening_status="REJECTED",
                overlay_payload=overlay,
                diagnostics=diagnostics,
                occluded_mask=None,
            )

        rgb_uint8 = _ensure_rgb_uint8(image)
        height, width = int(rgb_uint8.shape[0]), int(rgb_uint8.shape[1])

        # --- Pass 1: 8-class comb cells on original RGB ---
        raw_p1 = _invoke_predictor(
            self._get_pass_model(1),
            rgb_uint8,
            imgsz=PASS1_IMGSZ,
            conf=PASS1_CONF,
            iou=PASS1_IOU,
        )
        p1_cells = _extract_predictions(
            raw_p1,
            img_w=width,
            img_h=height,
            canonical_classes=PASS1_CELL_CLASSES,
            alias_map=_PASS1_ALIAS_MAP,
        )

        # --- Pass 2: Adult bee census & occlusion mask on original RGB ---
        raw_p2 = _invoke_predictor(
            self._get_pass_model(2),
            rgb_uint8,
            imgsz=PASS2_IMGSZ,
            conf=PASS2_CONF,
            iou=PASS2_IOU,
        )
        p2_bees = _extract_predictions(
            raw_p2,
            img_w=width,
            img_h=height,
            canonical_classes=PASS2_BEE_CLASSES,
            alias_map=_PASS2_ALIAS_MAP,
        )

        occluded_mask = np.zeros((height, width), dtype=bool)
        default_half_w = max(4, int(round(width * 0.015)))
        default_half_h = max(4, int(round(height * 0.015)))

        for bee in p2_bees:
            if bee["has_box"] and bee["x2"] > bee["x1"] and bee["y2"] > bee["y1"]:
                px1 = max(0, min(width - 1, int(math.floor(bee["x1"] * width))))
                py1 = max(0, min(height - 1, int(math.floor(bee["y1"] * height))))
                px2 = max(px1 + 1, min(width, int(math.ceil(bee["x2"] * width))))
                py2 = max(py1 + 1, min(height, int(math.ceil(bee["y2"] * height))))
            else:
                cx_px = int(round(bee["cx"] * (width - 1)))
                cy_px = int(round(bee["cy"] * (height - 1)))
                px1 = max(0, cx_px - default_half_w)
                py1 = max(0, cy_px - default_half_h)
                px2 = min(width, cx_px + default_half_w + 1)
                py2 = min(height, cy_px + default_half_h + 1)
            occluded_mask[py1:py2, px1:px2] = True

        bee_coverage_pct = (
            round(100.0 * float(np.mean(occluded_mask, dtype=np.float64)), 2)
            if p2_bees
            else 0.0
        )

        # Filter Pass 1 cells occluded by adult bees
        visible_cells: List[Dict[str, Any]] = []
        for cell in p1_cells:
            cx_px = max(0, min(width - 1, int(round(cell["cx"] * (width - 1)))))
            cy_px = max(0, min(height - 1, int(round(cell["cy"] * (height - 1)))))
            if not occluded_mask[cy_px, cx_px]:
                visible_cells.append(cell)

        cell_counts: Dict[str, int] = {c: 0 for c in PASS1_CELL_CLASSES}
        for cell in visible_cells:
            cell_counts[cell["label"]] += 1

        total_visible_cells = sum(cell_counts.values())
        food_count = sum(cell_counts[k] for k in FOOD_STORE_CLASSES)
        food_stores_pct = (
            round(100.0 * food_count / total_visible_cells, 2)
            if total_visible_cells > 0
            else 0.0
        )
        brood_denom = cell_counts["capped_worker_brood"] + cell_counts["empty_cell"]
        brood_solidity_pct = (
            round(100.0 * cell_counts["capped_worker_brood"] / brood_denom, 2)
            if brood_denom > 0
            else 0.0
        )

        # --- Pass 3: HD_DIAGNOSTIC only (SAHI 640x640 20% overlap + LAB CLAHE + class-aware NMS) ---
        is_hd = gate_result.tier == OpticalTier.HD_DIAGNOSTIC
        p3_issues: List[Dict[str, Any]] = []

        if is_hd:
            p3_model = self._get_pass_model(3)
            tiles = generate_sahi_tiles(
                width,
                height,
                tile_size=PASS3_TILE_SIZE,
                overlap_ratio=PASS3_TILE_OVERLAP,
            )
            raw_p3_all: List[Dict[str, Any]] = []
            for tx1, ty1, tx2, ty2 in tiles:
                crop_rgb = rgb_uint8[ty1:ty2, tx1:tx2]
                crop_w = tx2 - tx1
                crop_h = ty2 - ty1
                clahe_crop = apply_clahe_rgb(crop_rgb)
                tile_out = _invoke_predictor(
                    p3_model,
                    clahe_crop,
                    imgsz=PASS3_TILE_SIZE,
                    conf=PASS3_CONF,
                    iou=PASS3_IOU,
                )
                tile_dets = _extract_predictions(
                    tile_out,
                    img_w=crop_w,
                    img_h=crop_h,
                    canonical_classes=PASS3_ISSUE_CLASSES,
                    alias_map=_PASS3_ALIAS_MAP,
                )
                for det in tile_dets:
                    gx1 = _clamp01((tx1 + det["x1"] * crop_w) / float(width))
                    gy1 = _clamp01((ty1 + det["y1"] * crop_h) / float(height))
                    gx2 = _clamp01((tx1 + det["x2"] * crop_w) / float(width))
                    gy2 = _clamp01((ty1 + det["y2"] * crop_h) / float(height))
                    raw_p3_all.append(
                        {
                            "class_id": det["class_id"],
                            "label": det["label"],
                            "confidence": det["confidence"],
                            "x1": gx1,
                            "y1": gy1,
                            "x2": gx2,
                            "y2": gy2,
                            "cx": 0.5 * (gx1 + gx2),
                            "cy": 0.5 * (gy1 + gy2),
                            "severity": _ISSUE_SEVERITY.get(det["label"], "critical"),
                        }
                    )

            p3_issues = class_aware_nms(raw_p3_all, iou_thresh=PASS3_CLASS_NMS_IOU)
            pest_screening_status = "COMPLETED"
        else:
            pest_screening_status = "INSUFFICIENT_RESOLUTION"

        issue_counts: Dict[str, int] = {c: 0 for c in PASS3_ISSUE_CLASSES}
        issue_detections_out: List[Dict[str, Any]] = []
        for iss in p3_issues:
            lbl = iss["label"]
            issue_counts[lbl] += 1
            issue_detections_out.append(
                {
                    "label": lbl,
                    "confidence": iss["confidence"],
                    "x1": iss["x1"],
                    "y1": iss["y1"],
                    "x2": iss["x2"],
                    "y2": iss["y2"],
                    "severity": iss.get("severity", _ISSUE_SEVERITY.get(lbl, "critical")),
                }
            )

        adult_bee_count = len(p2_bees)
        varroa_count = issue_counts["varroa_mite"]
        per_100_bees: Optional[float] = (
            round(100.0 * varroa_count / max(adult_bee_count, 1), 2) if is_hd else None
        )

        queen_cup_count = issue_counts["queen_cup"]
        capped_queen_cell_count = issue_counts["capped_queen_cell"]
        queen_present = issue_counts["queen_bee"] > 0
        drone_brood_pct = (
            round(100.0 * cell_counts["drone_brood"] / max(total_visible_cells, 1), 2)
            if total_visible_cells > 0
            else 0.0
        )
        swarm_signal_active = bool(capped_queen_cell_count > 0 or queen_cup_count >= 2)

        # --- Triage band [0.35, 0.65] across all kept detections ---
        triage_detections: List[Dict[str, Any]] = []
        for cell in visible_cells:
            if _is_triage_confidence(cell["confidence"]):
                triage_detections.append(
                    {
                        "pass": 1,
                        "label": cell["label"],
                        "confidence": cell["confidence"],
                        "cx": cell["cx"],
                        "cy": cell["cy"],
                    }
                )
        for bee in p2_bees:
            if _is_triage_confidence(bee["confidence"]):
                triage_detections.append(
                    {
                        "pass": 2,
                        "label": bee["label"],
                        "confidence": bee["confidence"],
                        "cx": bee["cx"],
                        "cy": bee["cy"],
                        "x1": bee["x1"],
                        "y1": bee["y1"],
                        "x2": bee["x2"],
                        "y2": bee["y2"],
                    }
                )
        for iss in issue_detections_out:
            if _is_triage_confidence(iss["confidence"]):
                triage_detections.append(
                    {
                        "pass": 3,
                        "label": iss["label"],
                        "confidence": iss["confidence"],
                        "x1": iss["x1"],
                        "y1": iss["y1"],
                        "x2": iss["x2"],
                        "y2": iss["y2"],
                    }
                )

        diagnostics: Dict[str, Any] = {
            "tier": gate_result.tier.value,
            "resolution_mode": gate_result.resolution_mode,
            "gate_passed": True,
            "rejection_reasons": [],
            "pest_screening_status": pest_screening_status,
            "cell_counts": cell_counts,
            "food_stores_pct": food_stores_pct,
            "brood_solidity_pct": brood_solidity_pct,
            "adult_bees": {
                "count": adult_bee_count,
                "bee_coverage_pct": bee_coverage_pct,
            },
            "issues": {
                "counts": issue_counts,
                "detections": issue_detections_out,
                "varroa_mite": {
                    "count": varroa_count,
                    "per_100_bees": per_100_bees,
                },
            },
            "swarm_visual_signals": {
                "queen_cup_count": queen_cup_count,
                "capped_queen_cell_count": capped_queen_cell_count,
                "queen_present": queen_present,
                "drone_brood_pct": drone_brood_pct,
                "swarm_signal_active": swarm_signal_active,
            },
            "triage_detections": triage_detections,
            "triage_required": len(triage_detections) > 0,
        }

        overlay_payload = OverlayPayload(
            cells=[
                PointDetection(
                    x=c["cx"],
                    y=c["cy"],
                    label=c["label"],
                    confidence=c["confidence"],
                )
                for c in visible_cells
            ],
            bees=[
                PointDetection(
                    x=b["cx"],
                    y=b["cy"],
                    label="adult_bee",
                    confidence=b["confidence"],
                )
                for b in p2_bees
            ],
            issues=[
                BoxDetection(
                    x1=iss["x1"],
                    y1=iss["y1"],
                    x2=iss["x2"],
                    y2=iss["y2"],
                    label=iss["label"],
                    severity=iss["severity"],
                    confidence=iss["confidence"],
                )
                for iss in issue_detections_out
            ],
            title=title,
            readable_pct=round(100.0 - bee_coverage_pct, 1),
            resolution_mode=gate_result.resolution_mode,
        )

        return FrameSenseInferenceResult(
            gate_result=gate_result,
            pest_screening_status=pest_screening_status,
            overlay_payload=overlay_payload,
            diagnostics=diagnostics,
            occluded_mask=occluded_mask,
        )
