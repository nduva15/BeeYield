"""
FrameSense 3-Layer Annotated Composite Renderer (Pure NumPy + Pillow)
=====================================================================
Renders mobile-readable, WhatsApp-safe 8-bit RGB JPEG overlays combining:
  - Layer 1 (Cells): Semi-transparent colored dots for the 8 comb cell classes
    plus an optional subtle slate-gray occlusion mask tint.
  - Layer 2 (Adult Bees): Crisp cyan/white bounding boxes or rounded rings for
    detected adult bees (`result.bee_boxes`).
  - Layer 3 (Issues): High-contrast `#FF2E2E` red bounding boxes + pill labels
    for Varroa/disease/pest `issues`, and `#FFB800` amber boxes + pill labels
    for `result.queen_cells` (`queen_cell` / `queen_cup`).

Also draws a top summary badge bar (`Cells: X | Bees: Y | Issues: Z`) and a
compact bottom legend strip. Zero dependency on OpenCV (`cv2`).
"""

from __future__ import annotations

import io
import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

try:
    from ml.beehealth_ai.beehealth.framesense import CELL_CLASS_COLORS as _FS_COLORS
except ImportError:  # pragma: no cover
    _FS_COLORS = {}

FALLBACK_CELL_CLASS_COLORS: Dict[str, str] = {
    "capped_worker_brood": "#CC79A7",  # Okabe-Ito Reddish Purple (Capped Brood)
    "open_larvae": "#56B4E9",          # Okabe-Ito Sky Blue (Open Larvae)
    "eggs": "#0072B2",                 # Okabe-Ito Blue (Eggs)
    "drone_brood": "#E69F00",          # Okabe-Ito Orange (Drone Brood)
    "capped_honey": "#F0E442",         # Okabe-Ito Yellow (Food Stores)
    "nectar": "#F0E442",               # Okabe-Ito Yellow (Food Stores)
    "bee_bread_pollen": "#009E73",     # Okabe-Ito Bluish Green (Pollen Stores)
    "empty_cell": "#94A3B8",           # Neutral Slate (Empty Comb)
    "unread": "#64748B",               # Slate gray
}

CELL_CLASS_COLORS: Dict[str, str] = {**FALLBACK_CELL_CLASS_COLORS, **_FS_COLORS}

_LEGEND_CELL_ITEMS: Tuple[Tuple[str, str, str], ...] = (
    ("capped_worker_brood", "Brood", "circle"),
    ("open_larvae", "Larvae", "ring"),
    ("eggs", "Eggs", "diamond"),
    ("drone_brood", "Drone", "square"),
    ("capped_honey", "Stores", "triangle"),
    ("bee_bread_pollen", "Pollen", "diamond"),
    ("empty_cell", "Empty", "outline"),
)

_ISSUE_RED = "#FF2E2E"
_ISSUE_VERMILION = "#D55E00"
_HALO_DARK = "#0F172A"
_QUEEN_PURPLE = "#9333EA"
_QUEEN_PURPLE_DARK = "#7E22CE"
_QUEEN_AMBER = "#FFB800"
_QUEEN_AMBER_DARK = "#B45309"
_BEE_CYAN = "#00E5FF"
_BEE_WHITE = "#FFFFFF"
_OCCLUDED_SLATE = (71, 85, 105)  # slate-600 tint

_MAX_WHATSAPP_DIM = 1920
_TARGET_WHATSAPP_BYTES = 750 * 1024
_MAX_WHATSAPP_BYTES = 5 * 1024 * 1024  # 5 MB Meta WhatsApp Cloud API cap
_WHATSAPP_CHANNEL_DIM = 1280
_WHATSAPP_CHANNEL_QUALITY = 82
_WHATSAPP_CHANNEL_MAX_BYTES = 409_600  # 400 KB WhatsApp mobile payload budget


def _hex_to_rgba(hex_color: str, alpha: int = 255) -> Tuple[int, int, int, int]:
    h = str(hex_color or "#ffffff").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (255, 255, 255, alpha)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(max(0, min(255, alpha))))


def _load_font(size: int) -> ImageFont.ImageFont:
    size = max(10, int(size))
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "arialbd.ttf", "arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Older Pillow fallback
        return ImageFont.load_default()


def _text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> Tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    return int(bbox[2] - bbox[0]), int(bbox[3] - bbox[1])


def _get_field(item: Any, *names: str, default: Any = None) -> Any:
    if isinstance(item, dict):
        for n in names:
            if n in item and item[n] is not None:
                return item[n]
        return default
    for n in names:
        val = getattr(item, n, None)
        if val is not None:
            return val
    return default


def _ensure_rgb_uint8(frame_rgb: np.ndarray) -> np.ndarray:
    arr = np.asarray(frame_rgb)
    if arr.ndim == 2:
        arr = np.repeat(arr[:, :, None], 3, axis=2)
    elif arr.ndim == 3 and arr.shape[2] == 4:
        arr = arr[:, :, :3]
    elif arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError(f"Expected HxW or HxWx3/4 image array, got shape {arr.shape}")

    if arr.shape[0] <= 0 or arr.shape[1] <= 0:
        raise ValueError("Image dimensions must be positive")

    if np.issubdtype(arr.dtype, np.floating):
        finite_mask = np.isfinite(arr)
        max_val = float(arr[finite_mask].max()) if finite_mask.any() else 0.0
        if 0.0 < max_val <= 1.0:
            arr = arr * 255.0
        arr = np.clip(np.nan_to_num(arr, nan=0.0, posinf=255.0, neginf=0.0), 0.0, 255.0).astype(np.uint8)
    else:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    return arr.copy()


def _to_finite_float(value: Any) -> Optional[float]:
    """Safely convert `value` to a finite float, rejecting bool/None/NaN/Inf."""
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return num


def _to_nonneg_int(value: Any, default: int = 0) -> int:
    """Safely convert `value` to a non-negative int, falling back to `default`."""
    num = _to_finite_float(value)
    if num is None or num < 0.0:
        return default
    return int(round(num))


def _is_finite_num(value: Any) -> bool:
    """Return True iff `value` converts to a finite float (rejects bool/None/NaN/Inf)."""
    return _to_finite_float(value) is not None


def _format_label_with_confidence(label: str, item: Any) -> str:
    """Append rounded confidence percentage when `confidence` is finite in (0.0, 1.0]."""
    conf = _to_finite_float(_get_field(item, "confidence"))
    if conf is not None and 0.0 < conf <= 1.0:
        return f"{label} {int(round(conf * 100.0))}%"
    return label


def _clamp_box_to_canvas(
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    dst_w: int,
    dst_h: int,
) -> Optional[Tuple[float, float, float, float]]:
    """Order, clamp box coordinates to [0, dst_w] x [0, dst_h], and reject degenerate boxes."""
    if not all(math.isfinite(v) for v in (x1, y1, x2, y2)):
        return None
    lo_x, hi_x = min(x1, x2), max(x1, x2)
    lo_y, hi_y = min(y1, y2), max(y1, y2)
    fw = float(max(dst_w, 0))
    fh = float(max(dst_h, 0))
    cx1 = max(0.0, min(fw, lo_x))
    cy1 = max(0.0, min(fh, lo_y))
    cx2 = max(0.0, min(fw, hi_x))
    cy2 = max(0.0, min(fh, hi_y))
    if (cx2 - cx1) < 1.0 or (cy2 - cy1) < 1.0:
        return None
    return (cx1, cy1, cx2, cy2)


def _extract_box_px(
    item: Any,
    orig_w: int,
    orig_h: int,
    dst_w: int,
    dst_h: int,
) -> Optional[Tuple[Tuple[float, float, float, float], Optional[Tuple[float, float]]]]:
    """
    Returns ((x1, y1, x2, y2), centroid_or_none) in destination canvas coordinates.
    Handles normalized `*_norm` coords, pixel `x1,y1,x2,y2`, `bbox` tuples/lists,
    and center-only `cx,cy` points. Validates finiteness and clamps to canvas bounds.
    """
    if dst_w <= 0 or dst_h <= 0:
        return None
    sx = dst_w / float(max(orig_w, 1))
    sy = dst_h / float(max(orig_h, 1))

    # 1. Normalized box coords (e.g. BeeCensusBox / QueenCellDetection)
    x1n = _get_field(item, "x1_norm")
    y1n = _get_field(item, "y1_norm")
    x2n = _get_field(item, "x2_norm")
    y2n = _get_field(item, "y2_norm")
    if None not in (x1n, y1n, x2n, y2n):
        vals = [_to_finite_float(v) for v in (x1n, y1n, x2n, y2n)]
        if any(v is None for v in vals):
            return None
        fx1, fy1, fx2, fy2 = vals  # type: ignore[misc]
        clamped = _clamp_box_to_canvas(fx1 * dst_w, fy1 * dst_h, fx2 * dst_w, fy2 * dst_h, dst_w, dst_h)
        return (clamped, None) if clamped is not None else None

    # 2. `bbox` sequence (x1, y1, x2, y2) — detect normalized if all <= 1.5
    bbox = _get_field(item, "bbox", "box_xyxy")
    if isinstance(bbox, (list, tuple)) and len(bbox) == 4:
        vals = [_to_finite_float(v) for v in bbox]
        if any(v is None for v in vals):
            return None
        bx1, by1, bx2, by2 = vals  # type: ignore[misc]
        if max(abs(bx1), abs(by1), abs(bx2), abs(by2)) <= 1.5 and orig_w > 4 and orig_h > 4:
            x1, y1, x2, y2 = bx1 * dst_w, by1 * dst_h, bx2 * dst_w, by2 * dst_h
        else:
            x1, y1, x2, y2 = bx1 * sx, by1 * sy, bx2 * sx, by2 * sy
        clamped = _clamp_box_to_canvas(x1, y1, x2, y2, dst_w, dst_h)
        return (clamped, None) if clamped is not None else None

    # 3. Pixel `x1, y1, x2, y2`
    x1p = _get_field(item, "x1")
    y1p = _get_field(item, "y1")
    x2p = _get_field(item, "x2")
    y2p = _get_field(item, "y2")
    if None not in (x1p, y1p, x2p, y2p):
        vals = [_to_finite_float(v) for v in (x1p, y1p, x2p, y2p)]
        if any(v is None for v in vals):
            return None
        fx1, fy1, fx2, fy2 = vals  # type: ignore[misc]
        clamped = _clamp_box_to_canvas(fx1 * sx, fy1 * sy, fx2 * sx, fy2 * sy, dst_w, dst_h)
        return (clamped, None) if clamped is not None else None

    # 4. Normalized center point (`x_norm`, `y_norm`)
    cxn = _get_field(item, "x_norm", "cx_norm")
    cyn = _get_field(item, "y_norm", "cy_norm")
    if cxn is not None and cyn is not None:
        fcx = _to_finite_float(cxn)
        fcy = _to_finite_float(cyn)
        if fcx is None or fcy is None:
            return None
        cx, cy = fcx * dst_w, fcy * dst_h
        rn_raw = _get_field(item, "radius_norm")
        if rn_raw is not None:
            rn = _to_finite_float(rn_raw)
            if rn is None or rn <= 0.0:
                return None
            r = max(1.0, rn * max(dst_w, dst_h))
        else:
            r = max(8.0, min(dst_w, dst_h) * 0.015)
        clamped = _clamp_box_to_canvas(cx - r, cy - r, cx + r, cy + r, dst_w, dst_h)
        if clamped is None:
            return None
        ccx = max(0.0, min(float(dst_w), cx))
        ccy = max(0.0, min(float(dst_h), cy))
        return clamped, (ccx, ccy)

    # 5. Pixel center point (`cx`, `cy` or `x`, `y`)
    cxp = _get_field(item, "cx", "x", "x_px")
    cyp = _get_field(item, "cy", "y", "y_px")
    if cxp is not None and cyp is not None:
        fcx = _to_finite_float(cxp)
        fcy = _to_finite_float(cyp)
        if fcx is None or fcy is None:
            return None
        cx, cy = fcx * sx, fcy * sy
        rp_raw = _get_field(item, "radius", "radius_px")
        if rp_raw is not None:
            rp = _to_finite_float(rp_raw)
            if rp is None or rp <= 0.0:
                return None
            r = max(1.0, rp * (sx + sy) * 0.5)
        else:
            r = max(8.0, min(dst_w, dst_h) * 0.015)
        clamped = _clamp_box_to_canvas(cx - r, cy - r, cx + r, cy + r, dst_w, dst_h)
        if clamped is None:
            return None
        ccx = max(0.0, min(float(dst_w), cx))
        ccy = max(0.0, min(float(dst_h), cy))
        return clamped, (ccx, ccy)

    return None


def _draw_pill_label(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    text: str,
    bg_rgba: Tuple[int, int, int, int],
    fg_rgba: Tuple[int, int, int, int],
    font: ImageFont.ImageFont,
    canvas_w: int,
    canvas_h: int,
) -> None:
    if not text or canvas_w < 32 or canvas_h < 32:
        return
    if not (_is_finite_num(x) and _is_finite_num(y)):
        return
    tw, th = _text_size(draw, text, font)
    if tw <= 0 or th <= 0:
        return
    pad_x = max(4, int(round(tw * 0.12)))
    pad_y = max(2, int(round(th * 0.20)))
    pill_w = min(max(4, canvas_w - 4), tw + pad_x * 2)
    pill_h = min(max(4, canvas_h - 4), th + pad_y * 2)

    px1 = max(2, min(max(2, canvas_w - pill_w - 2), int(round(x))))
    py1 = int(round(y - pill_h - 2))
    if py1 < 2:
        py1 = max(2, min(max(2, canvas_h - pill_h - 2), int(round(y + 4))))
    px2 = min(canvas_w - 1, px1 + pill_w)
    py2 = min(canvas_h - 1, py1 + pill_h)
    if px2 <= px1 or py2 <= py1:
        return

    radius = max(0, min(8, (py2 - py1) // 3))
    draw.rounded_rectangle([px1, py1, px2, py2], radius=radius, fill=bg_rgba)
    draw.text((px1 + min(pad_x, max(0, (px2 - px1) // 4)), py1 + max(0, pad_y - 1)), text, fill=fg_rgba, font=font)


def _apply_occluded_tint(base_rgba: Image.Image, occluded_mask: np.ndarray) -> Image.Image:
    if base_rgba.size[0] <= 0 or base_rgba.size[1] <= 0:
        return base_rgba
    mask_arr = np.asarray(occluded_mask)
    if mask_arr.size == 0 or mask_arr.ndim not in (2, 3):
        return base_rgba
    if mask_arr.ndim == 3:
        if mask_arr.shape[2] == 0:
            return base_rgba
        mask_arr = mask_arr[:, :, 0]
    if mask_arr.shape[0] <= 0 or mask_arr.shape[1] <= 0:
        return base_rgba
    mask_bool = mask_arr.astype(bool)
    mask_img = Image.fromarray((mask_bool.astype(np.uint8) * 255), mode="L")
    if mask_img.size != base_rgba.size:
        mask_img = mask_img.resize(base_rgba.size, Image.Resampling.NEAREST)
    alpha_arr = (np.asarray(mask_img, dtype=np.uint8) > 127).astype(np.uint8) * 95  # translucent slate tint
    tint = np.zeros((base_rgba.size[1], base_rgba.size[0], 4), dtype=np.uint8)
    tint[:, :, 0] = _OCCLUDED_SLATE[0]
    tint[:, :, 1] = _OCCLUDED_SLATE[1]
    tint[:, :, 2] = _OCCLUDED_SLATE[2]
    tint[:, :, 3] = alpha_arr
    return Image.alpha_composite(base_rgba, Image.fromarray(tint, mode="RGBA"))


def _encode_jpeg_under_limit(
    img_rgb: Image.Image,
    quality: int = 88,
    max_bytes: int = _MAX_WHATSAPP_BYTES,
    target_bytes: int = _TARGET_WHATSAPP_BYTES,
) -> bytes:
    """
    Encodes 8-bit sRGB JPEG targeting `target_bytes` via adaptive quality ladder
    (88 -> 82 -> 76 -> 70 -> 64 -> 58 -> 50 -> 42), falling back to <= `max_bytes`
    and progressive downscaling if exceeding `max_bytes`.
    """
    q_num = _to_finite_float(quality)
    q = max(42, min(95, int(round(q_num)) if q_num is not None else 88))
    effective_target = min(int(target_bytes), int(max_bytes))
    candidates: List[int] = []
    for cq in (88, 82, 76, 70, 64, 58, 50, 42):
        if cq <= q and cq not in candidates:
            candidates.append(cq)
    if not candidates:
        candidates = [82, 76, 70, 64, 58, 50, 42]
    elif q not in candidates and q > 88:
        candidates = [q] + candidates

    best_under_max: Optional[bytes] = None
    data = b""
    for candidate_q in candidates:
        buf = io.BytesIO()
        img_rgb.save(buf, format="JPEG", quality=candidate_q, optimize=True)
        data = buf.getvalue()
        if len(data) <= effective_target:
            return data
        if len(data) <= max_bytes and best_under_max is None:
            best_under_max = data

    if best_under_max is not None:
        return best_under_max

    # Progressive resize fallback if > max_bytes
    w, h = img_rgb.size
    for scale in (0.85, 0.72, 0.60, 0.48, 0.36, 0.25):
        small = img_rgb.resize(
            (max(64, int(round(w * scale))), max(64, int(round(h * scale)))),
            Image.Resampling.LANCZOS,
        )
        for cq in (min(q, 76), 62, 48, 40):
            buf = io.BytesIO()
            small.save(buf, format="JPEG", quality=cq, optimize=True)
            data = buf.getvalue()
            if len(data) <= max_bytes:
                return data
    return data


def _draw_dashed_rect(
    draw: ImageDraw.ImageDraw,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    outline: Tuple[int, int, int, int],
    width: int = 2,
    dash_len: float = 8.0,
    gap_len: float = 5.0,
) -> None:
    """Draws a crisp dashed rectangle outline without OpenCV."""
    step = max(2.0, dash_len + gap_len)
    for sx, sy, ex, ey in (
        (x1, y1, x2, y1),
        (x2, y1, x2, y2),
        (x2, y2, x1, y2),
        (x1, y2, x1, y1),
    ):
        dx = ex - sx
        dy = ey - sy
        length = math.hypot(dx, dy)
        if length < 1.0:
            continue
        ux, uy = dx / length, dy / length
        pos = 0.0
        while pos < length:
            seg_end = min(length, pos + dash_len)
            draw.line(
                [(sx + ux * pos, sy + uy * pos), (sx + ux * seg_end, sy + uy * seg_end)],
                fill=outline,
                width=width,
            )
            pos += step


def _draw_cell_shape(
    draw: ImageDraw.ImageDraw,
    cls_name: str,
    cx: float,
    cy: float,
    r: float,
    fill_rgba: Tuple[int, int, int, int],
    outline_rgba: Tuple[int, int, int, int],
) -> None:
    """Shape encoding across cell classes for colorblind/sunlight legibility."""
    key = cls_name.strip().lower()
    if key in ("open_larvae", "healthy_larva"):
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=outline_rgba, width=2)
    elif key in ("eggs", "egg"):
        dr = max(2.5, r * 0.75)
        draw.polygon([(cx, cy - dr), (cx + dr, cy), (cx, cy + dr), (cx - dr, cy)], fill=fill_rgba, outline=outline_rgba)
        draw.line([(cx - dr, cy), (cx + dr, cy)], fill=outline_rgba, width=1)
        draw.line([(cx, cy - dr), (cx, cy + dr)], fill=outline_rgba, width=1)
    elif key == "drone_brood":
        sr = max(3.5, r * 1.15)
        draw.rectangle([cx - sr, cy - sr, cx + sr, cy + sr], fill=fill_rgba, outline=outline_rgba, width=2)
    elif key in ("capped_honey", "nectar", "nectar_honey_cell"):
        tr = max(3.5, r * 1.05)
        draw.polygon([(cx, cy - tr), (cx + tr, cy + tr * 0.8), (cx - tr, cy + tr * 0.8)], fill=fill_rgba, outline=outline_rgba)
    elif key in ("bee_bread_pollen", "pollen_cell"):
        dr = max(3.5, r * 1.05)
        draw.polygon([(cx, cy - dr), (cx + dr, cy), (cx, cy + dr), (cx - dr, cy)], fill=fill_rgba, outline=outline_rgba)
    elif key in ("empty_cell", "empty"):
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=outline_rgba, width=1)
    else:
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill_rgba, outline=outline_rgba, width=1)


def render_framesense_overlay(
    frame_rgb: np.ndarray,
    result: Any,
    *,
    issues: Sequence[dict] = (),
    occluded_mask: Optional[np.ndarray] = None,
    max_dim: Optional[int] = None,
    quality: Optional[int] = None,
    max_bytes: Optional[int] = None,
    channel: Optional[str] = None,
    show_badge: bool = True,
    show_legend: bool = True,
    bee_render_style: str = "centroid",
    pipeline_mode: Optional[str] = None,
) -> bytes:
    """
    Renders a 3-layer FrameSense composite onto an 8-bit sRGB copy of `frame_rgb`
    using the Okabe-Ito sunlight/colorblind-safe palette, dual high-contrast
    halos, and shape encoding. Defaults to <= 1,920 px and <= 5 MB; when
    `channel="whatsapp"`, defaults to max_dim=1280, quality=82, max_bytes=409_600.
    """
    rgb = _ensure_rgb_uint8(frame_rgb)
    orig_h, orig_w = rgb.shape[:2]
    is_whatsapp = str(channel or "").strip().lower() == "whatsapp"

    default_dim = _WHATSAPP_CHANNEL_DIM if is_whatsapp else _MAX_WHATSAPP_DIM
    dim_num = _to_finite_float(max_dim) if max_dim is not None else None
    cap_dim = max(128, min(int(round(dim_num)) if dim_num is not None else default_dim, _MAX_WHATSAPP_DIM))

    default_quality = _WHATSAPP_CHANNEL_QUALITY if is_whatsapp else 88
    q_num = _to_finite_float(quality) if quality is not None else None
    eff_quality = int(round(q_num)) if q_num is not None else default_quality

    default_max_bytes = _WHATSAPP_CHANNEL_MAX_BYTES if is_whatsapp else _MAX_WHATSAPP_BYTES
    mb_num = _to_finite_float(max_bytes) if max_bytes is not None else None
    eff_max_bytes = max(32_768, min(int(round(mb_num)) if mb_num is not None else default_max_bytes, _MAX_WHATSAPP_BYTES))
    eff_target_bytes = min(eff_max_bytes, _TARGET_WHATSAPP_BYTES)

    base_img = Image.fromarray(rgb, mode="RGB")
    if max(orig_w, orig_h) > cap_dim:
        scale = cap_dim / float(max(orig_w, orig_h))
        dst_w = max(1, int(round(orig_w * scale)))
        dst_h = max(1, int(round(orig_h * scale)))
        base_img = base_img.resize((dst_w, dst_h), Image.Resampling.LANCZOS)
    else:
        dst_w, dst_h = orig_w, orig_h

    canvas = base_img.convert("RGBA")

    # ------------------------------------------------------------------
    # Layer 1: Optional Occluded Mask Tint + Semi-Transparent Cell Dots
    # ------------------------------------------------------------------
    if occluded_mask is not None:
        canvas = _apply_occluded_tint(canvas, occluded_mask)

    cells = list(_get_field(result, "cells", default=()) or ())
    if cells:
        layer_cells = Image.new("RGBA", (dst_w, dst_h), (0, 0, 0, 0))
        d_cells = ImageDraw.Draw(layer_cells, "RGBA")
        sx = dst_w / float(max(orig_w, 1))
        sy = dst_h / float(max(orig_h, 1))
        for c in cells:
            cls_name = str(_get_field(c, "cell_class", "label", "category", default="empty_cell"))
            hex_col = CELL_CLASS_COLORS.get(cls_name, "#94a3b8")
            fill_rgba = _hex_to_rgba(hex_col, alpha=145)
            outline_rgba = _hex_to_rgba(hex_col, alpha=215)

            cxn = _get_field(c, "x_norm", "cx_norm")
            cyn = _get_field(c, "y_norm", "cy_norm")
            if cxn is not None and cyn is not None:
                fcx = _to_finite_float(cxn)
                fcy = _to_finite_float(cyn)
                if fcx is None or fcy is None:
                    continue
                cx = fcx * dst_w
                cy = fcy * dst_h
                rn_raw = _get_field(c, "radius_norm")
                if rn_raw is not None:
                    rn = _to_finite_float(rn_raw)
                    if rn is None or rn <= 0.0:
                        continue
                    r = max(3.0, rn * max(dst_w, dst_h))
                else:
                    r = max(3.0, min(dst_w, dst_h) * 0.006)
            else:
                cxp = _get_field(c, "cx", "x", "x_px")
                cyp = _get_field(c, "cy", "y", "y_px")
                if cxp is None or cyp is None:
                    continue
                fcx = _to_finite_float(cxp)
                fcy = _to_finite_float(cyp)
                if fcx is None or fcy is None:
                    continue
                cx = fcx * sx
                cy = fcy * sy
                rp_raw = _get_field(c, "radius", "radius_px")
                if rp_raw is not None:
                    rp = _to_finite_float(rp_raw)
                    if rp is None or rp <= 0.0:
                        continue
                    r = max(3.0, rp * (sx + sy) * 0.5)
                else:
                    r = max(3.0, min(dst_w, dst_h) * 0.006)

            if not (math.isfinite(cx) and math.isfinite(cy) and math.isfinite(r) and r >= 1.0):
                continue
            if cx + r < 0.0 or cx - r > dst_w or cy + r < 0.0 or cy - r > dst_h:
                continue

            _draw_cell_shape(d_cells, cls_name, cx, cy, r, fill_rgba, outline_rgba)
        canvas = Image.alpha_composite(canvas, layer_cells)

    # ------------------------------------------------------------------
    # Layer 2: Adult Bees (Crisp Cyan / White Boxes or Rounded Rings)
    # ------------------------------------------------------------------
    bee_boxes = list(_get_field(result, "bee_boxes", default=()) or ())
    stroke_bee = max(2, int(round(min(dst_w, dst_h) / 360.0)))
    if bee_boxes:
        layer_bees = Image.new("RGBA", (dst_w, dst_h), (0, 0, 0, 0))
        d_bees = ImageDraw.Draw(layer_bees, "RGBA")
        cyan_rgba = _hex_to_rgba(_BEE_CYAN, alpha=235)
        white_rgba = _hex_to_rgba(_BEE_WHITE, alpha=220)
        use_centroid_style = str(bee_render_style or "centroid").strip().lower() == "centroid"
        for b in bee_boxes:
            extracted = _extract_box_px(b, orig_w, orig_h, dst_w, dst_h)
            if extracted is None:
                continue
            (x1, y1, x2, y2), centroid = extracted
            if not all(math.isfinite(v) for v in (x1, y1, x2, y2)):
                continue
            if (x2 - x1) < 1.0 or (y2 - y1) < 1.0:
                continue
            caste = str(_get_field(b, "caste", "label", "class_name", default="worker")).strip().lower()
            is_queen = caste in ("queen", "queen_bee")
            if centroid is not None or (use_centroid_style and not is_queen):
                if centroid is not None:
                    cx, cy = centroid
                    r = max(7.0, (x2 - x1) * 0.5)
                else:
                    cx = (x1 + x2) * 0.5
                    cy = (y1 + y2) * 0.5
                    r = max(7.0, min(x2 - x1, y2 - y1) * 0.28)
                if not (math.isfinite(cx) and math.isfinite(cy) and math.isfinite(r) and r >= 1.0):
                    continue
                d_bees.ellipse([cx - r, cy - r, cx + r, cy + r], outline=white_rgba, width=stroke_bee + 1)
                d_bees.ellipse([cx - r, cy - r, cx + r, cy + r], outline=cyan_rgba, width=stroke_bee)
                d_bees.ellipse([cx - 2.5, cy - 2.5, cx + 2.5, cy + 2.5], fill=white_rgba)
            else:
                rad = max(3, int(round(min(x2 - x1, y2 - y1) * 0.14)))
                box_rgba = _hex_to_rgba(_QUEEN_AMBER, alpha=250) if is_queen else cyan_rgba
                halo_rgba = _hex_to_rgba(_HALO_DARK, alpha=235) if is_queen else white_rgba
                ox1, oy1 = max(0.0, x1 - 1.5), max(0.0, y1 - 1.5)
                ox2, oy2 = min(float(dst_w), x2 + 1.5), min(float(dst_h), y2 + 1.5)
                if ox2 - ox1 >= 1.0 and oy2 - oy1 >= 1.0:
                    d_bees.rounded_rectangle([ox1, oy1, ox2, oy2], radius=rad, outline=halo_rgba, width=stroke_bee + 1)
                d_bees.rounded_rectangle([x1, y1, x2, y2], radius=rad, outline=box_rgba, width=stroke_bee)
        canvas = Image.alpha_composite(canvas, layer_bees)

    # ------------------------------------------------------------------
    # Layer 3: Threats/Issues (Dual Halo + Crosshair/Triangle) & Queen Cells (#9333EA/#7E22CE Dashed + Crown)
    # ------------------------------------------------------------------
    queen_cells = list(_get_field(result, "queen_cells", default=()) or ())
    issue_list = list(issues or ())
    stroke_issue = max(2, int(round(min(dst_w, dst_h) / 280.0)))
    pill_font = _load_font(max(12, int(round(min(dst_w, dst_h) / 44.0))))

    if queen_cells or issue_list:
        layer_issues = Image.new("RGBA", (dst_w, dst_h), (0, 0, 0, 0))
        d_issues = ImageDraw.Draw(layer_issues, "RGBA")

        halo_dark_rgba = _hex_to_rgba(_HALO_DARK, alpha=235)
        queen_amber_rgba = _hex_to_rgba(_QUEEN_AMBER, alpha=255)
        queen_amber_dark_rgba = _hex_to_rgba(_QUEEN_AMBER_DARK, alpha=245)
        queen_fill = _hex_to_rgba(_QUEEN_AMBER, alpha=40)
        red_rgba = _hex_to_rgba(_ISSUE_RED, alpha=255)
        vermilion_rgba = _hex_to_rgba(_ISSUE_VERMILION, alpha=255)
        red_fill = _hex_to_rgba(_ISSUE_RED, alpha=45)

        for q in queen_cells:
            extracted = _extract_box_px(q, orig_w, orig_h, dst_w, dst_h)
            if extracted is None:
                continue
            (x1, y1, x2, y2), _ = extracted
            raw_kind = str(_get_field(q, "kind", "label", "type", default="queen_cell"))
            crown_kind = f"[Queen] {raw_kind.replace('_', ' ').title()}"
            label_text = _format_label_with_confidence(crown_kind, q)
            d_issues.rectangle([x1, y1, x2, y2], fill=queen_fill)
            ox1, oy1 = max(0.0, x1 - 2.0), max(0.0, y1 - 2.0)
            ox2, oy2 = min(float(dst_w), x2 + 2.0), min(float(dst_h), y2 + 2.0)
            _draw_dashed_rect(d_issues, ox1, oy1, ox2, oy2, halo_dark_rgba, width=stroke_issue + 2)
            _draw_dashed_rect(d_issues, x1, y1, x2, y2, queen_amber_rgba, width=stroke_issue)
            cx_tag = min(float(dst_w - 6), max(6.0, x2 - 6.0))
            cy_tag = min(float(dst_h - 6), max(6.0, y1 + 6.0))
            d_issues.polygon(
                [(cx_tag, cy_tag - 5), (cx_tag + 5, cy_tag), (cx_tag, cy_tag + 5), (cx_tag - 5, cy_tag)],
                fill=queen_amber_rgba,
                outline=(255, 255, 255, 240),
            )
            _draw_pill_label(
                d_issues,
                x1,
                y1,
                label_text,
                bg_rgba=queen_amber_dark_rgba,
                fg_rgba=(255, 255, 255, 255),
                font=pill_font,
                canvas_w=dst_w,
                canvas_h=dst_h,
            )

        for iss in issue_list:
            extracted = _extract_box_px(iss, orig_w, orig_h, dst_w, dst_h)
            if extracted is None:
                continue
            (x1, y1, x2, y2), _ = extracted
            raw_label = str(_get_field(iss, "label", "type", "kind", "name", "category", default="Issue"))
            norm_lbl = raw_label.strip().lower().replace(" ", "_")
            is_queen_issue = norm_lbl in ("queen", "queen_bee", "queen_cell", "capped_queen_cell", "queen_cup")
            label = _format_label_with_confidence(raw_label.replace("_", " ").title(), iss)
            ox1, oy1 = max(0.0, x1 - 2.0), max(0.0, y1 - 2.0)
            ox2, oy2 = min(float(dst_w), x2 + 2.0), min(float(dst_h), y2 + 2.0)
            box_fill = queen_fill if is_queen_issue else red_fill
            box_edge = queen_amber_rgba if is_queen_issue else red_rgba
            pill_bg = queen_amber_dark_rgba if is_queen_issue else _hex_to_rgba(_ISSUE_RED, alpha=245)
            d_issues.rectangle([x1, y1, x2, y2], fill=box_fill)
            d_issues.rectangle([ox1, oy1, ox2, oy2], outline=halo_dark_rgba, width=stroke_issue + 3)
            d_issues.rectangle([x1, y1, x2, y2], outline=box_edge, width=stroke_issue + 1)
            if not is_queen_issue:
                icx = (x1 + x2) * 0.5
                icy = (y1 + y2) * 0.5
                arm = max(5.0, min(14.0, min(x2 - x1, y2 - y1) * 0.25))
                d_issues.line([(icx - arm, icy), (icx + arm, icy)], fill=vermilion_rgba, width=2)
                d_issues.line([(icx, icy - arm), (icx, icy + arm)], fill=vermilion_rgba, width=2)
                d_issues.polygon(
                    [(icx, icy - arm * 0.7), (icx + arm * 0.6, icy + arm * 0.5), (icx - arm * 0.6, icy + arm * 0.5)],
                    outline=(255, 255, 255, 235),
                )
            _draw_pill_label(
                d_issues,
                x1,
                y1,
                label,
                bg_rgba=pill_bg,
                fg_rgba=(255, 255, 255, 255),
                font=pill_font,
                canvas_w=dst_w,
                canvas_h=dst_h,
            )

        canvas = Image.alpha_composite(canvas, layer_issues)

    # ------------------------------------------------------------------
    # Chrome: Top Summary Badge Bar & Bottom Compact Legend Strip
    # ------------------------------------------------------------------
    cell_count = _to_nonneg_int(_get_field(result, "total_cells_detected"), default=len(cells))
    bee_count = _to_nonneg_int(_get_field(result, "total_bees"), default=len(bee_boxes))
    issue_count = len(issue_list) + len(queen_cells)

    if (show_badge or show_legend) and dst_w >= 48 and dst_h >= 48:
        layer_ui = Image.new("RGBA", (dst_w, dst_h), (0, 0, 0, 0))
        d_ui = ImageDraw.Draw(layer_ui, "RGBA")

        if show_badge:
            mode_key = str(pipeline_mode or "").strip().lower()
            core_badge = f"Cells: {cell_count:,} | Bees: {bee_count:,} | Issues: {issue_count}"
            if mode_key in ("mode_a", "standard"):
                badge_text = f"Mode A (<1600px) | Cells: {cell_count:,} | Bees: {bee_count:,} | Issues: Send HD (>=1600px)"
            elif mode_key in ("mode_b", "hd"):
                badge_text = f"Mode B HD | {core_badge}"
            else:
                badge_text = core_badge

            target_font_sz = max(14, int(round(dst_w / 36.0)))
            pad_x = max(12, int(round(dst_w * 0.018)))
            badge_font = _load_font(target_font_sz)
            tw, th = _text_size(d_ui, badge_text, badge_font)
            while target_font_sz > 11 and tw + pad_x * 2 > dst_w - 16:
                target_font_sz -= 2
                badge_font = _load_font(target_font_sz)
                tw, th = _text_size(d_ui, badge_text, badge_font)
            pad_y = max(7, int(round(th * 0.42)))
            bx1 = max(8, (dst_w - (tw + pad_x * 2)) // 2)
            by1 = 8
            bx2 = min(dst_w - 8, bx1 + tw + pad_x * 2)
            by2 = min(dst_h - 8, by1 + th + pad_y * 2)
            if bx2 > bx1 + 4 and by2 > by1 + 4:
                d_ui.rounded_rectangle(
                    [bx1, by1, bx2, by2],
                    radius=max(2, min(8, (by2 - by1) // 3, (bx2 - bx1) // 3)),
                    fill=(15, 23, 42, 215),
                    outline=(255, 255, 255, 70),
                    width=1,
                )
                tx = bx1 + max(4, (bx2 - bx1 - tw) // 2)
                ty = by1 + max(2, (by2 - by1 - th) // 2 - 1)
                d_ui.text((tx, ty), badge_text, fill=(255, 255, 255, 255), font=badge_font)

        if show_legend:
            legend_items: List[Tuple[str, str, str]] = [
                (CELL_CLASS_COLORS[k], lbl, shp) for k, lbl, shp in _LEGEND_CELL_ITEMS
            ] + [
                (_BEE_CYAN, "Bees", "ring"),
                (_ISSUE_RED, "Issue", "triangle"),
                (_QUEEN_AMBER, "Queen", "diamond"),
            ]
            leg_font = _load_font(max(11, int(round(dst_w / 62.0))))
            swatch_sz = max(9, int(round(leg_font.size * 0.85 if hasattr(leg_font, "size") else 10)))
            item_gap = max(8, int(round(dst_w * 0.014)))
            row_h = max(swatch_sz + 8, 18)

            # Lay out items across 1 or 2 rows inside the bottom strip
            rows: List[List[Tuple[str, str, str, int]]] = [[]]
            cur_w = 0
            avail_w = max(100, dst_w - 24)
            for col_hex, label, shp in legend_items:
                lw, _ = _text_size(d_ui, label, leg_font)
                entry_w = swatch_sz + 5 + lw
                if rows[-1] and cur_w + item_gap + entry_w > avail_w:
                    rows.append([])
                    cur_w = 0
                rows[-1].append((col_hex, label, shp, entry_w))
                cur_w = entry_w if cur_w == 0 else cur_w + item_gap + entry_w

            strip_h = len(rows) * row_h + 10
            sy1 = max(0, dst_h - strip_h)
            d_ui.rectangle([0, sy1, dst_w, dst_h], fill=(15, 23, 42, 205))
            for r_idx, row in enumerate(rows):
                total_rw = sum(e[3] for e in row) + item_gap * max(0, len(row) - 1)
                cx = max(10, (dst_w - total_rw) // 2)
                cy = sy1 + 5 + r_idx * row_h
                for col_hex, label, shp, entry_w in row:
                    sy_box = cy + (row_h - swatch_sz) // 2
                    mid_x = cx + swatch_sz * 0.5
                    mid_y = sy_box + swatch_sz * 0.5
                    fill_c = _hex_to_rgba(col_hex, alpha=245)
                    out_c = (255, 255, 255, 190)
                    if shp == "circle":
                        d_ui.ellipse([cx, sy_box, cx + swatch_sz, sy_box + swatch_sz], fill=fill_c, outline=out_c, width=1)
                    elif shp == "ring":
                        d_ui.ellipse([cx, sy_box, cx + swatch_sz, sy_box + swatch_sz], outline=fill_c, width=2)
                    elif shp == "outline":
                        d_ui.ellipse([cx, sy_box, cx + swatch_sz, sy_box + swatch_sz], outline=fill_c, width=1)
                    elif shp == "diamond":
                        hr = swatch_sz * 0.5
                        d_ui.polygon([(mid_x, mid_y - hr), (mid_x + hr, mid_y), (mid_x, mid_y + hr), (mid_x - hr, mid_y)], fill=fill_c, outline=out_c)
                    elif shp == "triangle":
                        d_ui.polygon([(mid_x, sy_box), (cx + swatch_sz, sy_box + swatch_sz), (cx, sy_box + swatch_sz)], fill=fill_c, outline=out_c)
                    else:
                        d_ui.rectangle([cx, sy_box, cx + swatch_sz, sy_box + swatch_sz], fill=fill_c, outline=out_c, width=1)
                    _, lh = _text_size(d_ui, label, leg_font)
                    d_ui.text(
                        (cx + swatch_sz + 4, cy + (row_h - lh) // 2 - 1),
                        label,
                        fill=(241, 245, 249, 255),
                        font=leg_font,
                    )
                    cx += entry_w + item_gap

        canvas = Image.alpha_composite(canvas, layer_ui)

    out_rgb = canvas.convert("RGB")
    return _encode_jpeg_under_limit(
        out_rgb,
        quality=eff_quality,
        max_bytes=eff_max_bytes,
        target_bytes=eff_target_bytes,
    )


# Alias for callers referencing the composite renderer name
render_framesense_composite = render_framesense_overlay
