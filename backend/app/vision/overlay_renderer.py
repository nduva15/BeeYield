"""3-layer FrameSense comb overlay renderer (pure Pillow, WhatsApp-safe JPEG).

Renders:
  - Layer 1: Translucent 8-class comb cell dots.
  - Layer 2: White-ringed cyan adult bee centroids.
  - Layer 3: Dark-haloed crimson/amber bounding boxes with pill tags.
  - Header: Top-left translucent olive-slate summary badge.
  - Footer: Clean white bottom legend strip.
"""

from __future__ import annotations

import io
import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

from PIL import Image, ImageDraw, ImageFont, ImageOps

RGBA = Tuple[int, int, int, int]
RGB = Tuple[int, int, int]

MAX_WHATSAPP_EDGE = 2048
MAX_WHATSAPP_BYTES = 4_500_000
WHATSAPP_CHANNEL_EDGE = 1280
WHATSAPP_CHANNEL_QUALITY = 82
WHATSAPP_CHANNEL_BYTES = 409_600

CELL_PALETTE: Dict[str, RGBA] = {
    "capped_worker_brood": (204, 121, 167, 175),  # Okabe-Ito reddish purple (#CC79A7)
    "open_larvae": (86, 180, 233, 175),           # Okabe-Ito sky blue (#56B4E9)
    "eggs": (0, 114, 178, 185),                   # Okabe-Ito blue (#0072B2)
    "drone_brood": (230, 159, 0, 175),            # Okabe-Ito orange (#E69F00)
    "capped_honey": (240, 228, 66, 175),          # Okabe-Ito yellow (#F0E442)
    "nectar": (240, 228, 66, 170),                # Okabe-Ito yellow (#F0E442)
    "bee_bread_pollen": (0, 158, 115, 175),       # Okabe-Ito bluish green (#009E73)
    "empty_cell": (148, 163, 184, 165),           # Neutral slate (#94A3B8)
}

CELL_LABELS: Dict[str, str] = {
    "capped_worker_brood": "Brood",
    "open_larvae": "Larvae",
    "eggs": "Eggs",
    "drone_brood": "Drone",
    "capped_honey": "Honey",
    "nectar": "Nectar",
    "bee_bread_pollen": "Pollen",
    "empty_cell": "Empty",
}

SEVERITY_COLORS: Dict[str, RGB] = {
    "critical": (255, 46, 46),   # #FF2E2E high-contrast red
    "high": (255, 46, 46),       # #FF2E2E high-contrast red
    "warning": (255, 184, 0),    # #FFB800 amber queen/watch
    "watch": (255, 184, 0),      # #FFB800 amber
    "info": (255, 184, 0),       # #FFB800 amber
}

ISSUE_SHORT_LABELS: Dict[str, str] = {
    "varroa_mite": "Varroa",
    "queen_cell": "Queen Cell",
    "capped_queen_cell": "Queen Cell",
    "queen_cup": "Queen Cup",
    "queen_bee": "Queen",
    "chalkbrood": "Chalkbrood",
    "afb": "AFB",
    "efb": "EFB",
    "sacbrood": "Sacbrood",
    "wax_moth": "Wax Moth",
    "shb": "SHB",
    "dwv": "DWV",
    "abnormal_larva": "Abnormal Larva",
    "deformed_wing": "DWV",
    "deformed_wing_bee": "DWV",
}

_CELL_LABEL_ALIASES: Dict[str, str] = {
    "larvae": "open_larvae",
    "larva": "open_larvae",
    "healthy_larva": "open_larvae",
    "bee_bread": "bee_bread_pollen",
    "pollen_cell": "bee_bread_pollen",
    "pollen": "bee_bread_pollen",
    "empty": "empty_cell",
    "worker_brood": "capped_worker_brood",
    "healthy_capped_brood": "capped_worker_brood",
    "egg": "eggs",
    "honey": "capped_honey",
    "sealed_honey": "capped_honey",
    "open_nectar": "nectar",
}

BEE_RING_COLOR: RGBA = (255, 255, 255, 245)
BEE_CORE_COLOR: RGBA = (0, 229, 255, 235)
_QUEEN_MARKER_COLOR: RGB = (255, 184, 0)  # #FFB800
_OCCLUDED_TINT_RGBA: RGBA = (71, 85, 105, 95)
_QUEEN_LABELS = frozenset({"queen", "queen_bee", "queen_cell", "capped_queen_cell", "queen_cup"})

_HEADER_BG: RGBA = (46, 56, 48, 210)     # translucent olive-slate
_HEADER_BORDER: RGBA = (255, 255, 255, 70)
_HALO_COLOR: RGBA = (15, 23, 42, 225)
_LEGEND_BG: RGB = (255, 255, 255)
_LEGEND_TEXT: RGB = (30, 41, 59)
_LEGEND_DIVIDER: RGB = (226, 232, 240)


@dataclass(frozen=True)
class PointDetection:
    """Normalized [0, 1] point detection for comb cells or adult bees."""

    x: float
    y: float
    label: str
    confidence: float = 1.0


@dataclass(frozen=True)
class BoxDetection:
    """Normalized [0, 1] bounding-box detection for Layer 3 issues/queen cells."""

    x1: float
    y1: float
    x2: float
    y2: float
    label: str
    severity: str = "critical"
    confidence: float = 1.0


@dataclass(frozen=True)
class OverlayPayload:
    """Structured detections and metadata for rendering a 3-layer comb overlay."""

    cells: List[PointDetection] = field(default_factory=list)
    bees: List[PointDetection] = field(default_factory=list)
    issues: List[BoxDetection] = field(default_factory=list)
    title: str = "FrameSense"
    readable_pct: Optional[float] = None
    resolution_mode: str = "hd"
    subtitle: Optional[str] = None
    occluded_mask: Optional[Any] = None
    pipeline_mode: Optional[str] = None


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    """Load a TrueType font with safe fallback to Pillow's built-in font."""
    clamped = max(10, int(size))
    candidates: Tuple[str, ...] = (
        ("DejaVuSans-Bold.ttf", "arialbd.ttf", "LiberationSans-Bold.ttf", "DejaVuSans.ttf", "arial.ttf")
        if bold
        else ("DejaVuSans.ttf", "arial.ttf", "LiberationSans-Regular.ttf", "DejaVuSans-Bold.ttf")
    )
    for name in candidates:
        try:
            return ImageFont.truetype(name, clamped)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=clamped)
    except TypeError:  # pragma: no cover - Pillow < 10.1 fallback
        return ImageFont.load_default()


def _text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> Tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    return int(bbox[2] - bbox[0]), int(bbox[3] - bbox[1])


def _clamp01(value: float) -> float:
    if not math.isfinite(value):
        return 0.0
    return max(0.0, min(1.0, float(value)))


def _encode_whatsapp_jpeg(
    img: Image.Image,
    *,
    initial_quality: int = 90,
    max_bytes: int = MAX_WHATSAPP_BYTES,
) -> bytes:
    """Encode an RGB PIL image as a JPEG within `max_bytes` via adaptive quality/size step-down."""
    rgb = img.convert("RGB")
    q_cap = max(40, min(95, int(initial_quality)))
    ladder = [q for q in (90, 85, 82, 76, 70, 64, 56, 48, 40) if q <= q_cap]
    if not ladder:
        ladder = [82, 76, 70, 64, 56, 48, 40]
    elif q_cap not in ladder:
        ladder = [q_cap] + ladder

    for quality in ladder:
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
        data = buf.getvalue()
        if len(data) <= max_bytes:
            return data

    # Progressive resize fallback if a noisy frame still exceeds max_bytes.
    w, h = rgb.size
    for scale in (0.85, 0.72, 0.60, 0.48, 0.36, 0.25):
        scaled = rgb.resize(
            (max(64, int(round(w * scale))), max(64, int(round(h * scale)))),
            Image.Resampling.LANCZOS,
        )
        for quality in (min(q_cap, 72), 58, 46, 38):
            buf = io.BytesIO()
            scaled.save(buf, format="JPEG", quality=quality, optimize=True)
            data = buf.getvalue()
            if len(data) <= max_bytes:
                return data
    return data


def _short_issue_label(box: BoxDetection) -> str:
    key = box.label.strip().lower()
    base = ISSUE_SHORT_LABELS.get(key) or box.label.replace("_", " ").strip().title() or "Issue"
    if math.isfinite(box.confidence) and 0.0 < box.confidence <= 1.0:
        return f"{base} {int(round(box.confidence * 100))}%"
    return base


def _draw_cells_layer(overlay: Image.Image, cells: List[PointDetection], w: int, h: int) -> None:
    if not cells:
        return
    draw = ImageDraw.Draw(overlay, "RGBA")
    radius = max(4, min(16, int(round(min(w, h) * 0.0085))))
    for cell in cells:
        cx = int(round(_clamp01(cell.x) * (w - 1)))
        cy = int(round(_clamp01(cell.y) * (h - 1)))
        raw_key = cell.label.strip().lower()
        canonical_key = _CELL_LABEL_ALIASES.get(raw_key, raw_key)
        fill = CELL_PALETTE.get(canonical_key, (148, 163, 184, 175))
        draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=fill)


def _draw_bees_layer(
    overlay: Image.Image,
    bees: Sequence[Any],
    w: int,
    h: int,
    *,
    bee_render_style: str = "centroid",
) -> None:
    if not bees:
        return
    draw = ImageDraw.Draw(overlay, "RGBA")
    outer_r = max(5, min(18, int(round(min(w, h) * 0.0095))))
    inner_r = max(3, outer_r - max(2, int(round(outer_r * 0.3))))
    line_w = max(2, min(6, int(round(min(w, h) * 0.003))))
    use_centroid = str(bee_render_style or "centroid").strip().lower() == "centroid"

    for bee in bees:
        if isinstance(bee, BoxDetection):
            bx1 = int(round(_clamp01(min(bee.x1, bee.x2)) * (w - 1)))
            by1 = int(round(_clamp01(min(bee.y1, bee.y2)) * (h - 1)))
            bx2 = int(round(_clamp01(max(bee.x1, bee.x2)) * (w - 1)))
            by2 = int(round(_clamp01(max(bee.y1, bee.y2)) * (h - 1)))
            label_key = bee.label.strip().lower()
            is_queen = label_key in ("queen", "queen_bee")
            if is_queen or not use_centroid:
                fg = (*_QUEEN_MARKER_COLOR, 255) if is_queen else BEE_CORE_COLOR
                if bx2 > bx1 + 2 and by2 > by1 + 2:
                    draw.rounded_rectangle((bx1, by1, bx2, by2), radius=max(3, line_w * 2), outline=_HALO_COLOR, width=line_w + 2)
                    draw.rounded_rectangle((bx1, by1, bx2, by2), radius=max(3, line_w * 2), outline=fg, width=line_w)
                continue
            cx = (bx1 + bx2) // 2
            cy = (by1 + by2) // 2
        else:
            cx = int(round(_clamp01(bee.x) * (w - 1)))
            cy = int(round(_clamp01(bee.y) * (h - 1)))
            label_key = str(getattr(bee, "label", "adult_bee")).strip().lower()
            if label_key in ("queen", "queen_bee"):
                qr = max(8, int(round(outer_r * 1.4)))
                fg = (*_QUEEN_MARKER_COLOR, 255)
                draw.rounded_rectangle((cx - qr, cy - qr, cx + qr, cy + qr), radius=4, outline=_HALO_COLOR, width=line_w + 2)
                draw.rounded_rectangle((cx - qr, cy - qr, cx + qr, cy + qr), radius=4, outline=fg, width=line_w)
                continue

        draw.ellipse((cx - outer_r, cy - outer_r, cx + outer_r, cy + outer_r), outline=BEE_RING_COLOR, width=max(2, line_w))
        draw.ellipse((cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r), fill=BEE_CORE_COLOR)
        dot_r = max(2, inner_r // 2)
        draw.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill=BEE_RING_COLOR)


def _draw_issues_layer(overlay: Image.Image, issues: List[BoxDetection], w: int, h: int) -> None:
    if not issues:
        return
    draw = ImageDraw.Draw(overlay, "RGBA")
    line_w = max(3, min(8, int(round(min(w, h) * 0.0038))))
    halo_w = line_w + 4
    font_size = max(13, min(28, int(round(min(w, h) * 0.017))))
    font = _load_font(font_size, bold=True)
    pad_x = max(6, int(round(font_size * 0.45)))
    pad_y = max(3, int(round(font_size * 0.25)))

    for box in issues:
        bx1 = int(round(_clamp01(min(box.x1, box.x2)) * (w - 1)))
        by1 = int(round(_clamp01(min(box.y1, box.y2)) * (h - 1)))
        bx2 = int(round(_clamp01(max(box.x1, box.x2)) * (w - 1)))
        by2 = int(round(_clamp01(max(box.y1, box.y2)) * (h - 1)))
        if bx2 <= bx1 + 2 or by2 <= by1 + 2:
            continue

        key = box.label.strip().lower().replace(" ", "_")
        sev = box.severity.strip().lower()
        is_queen_marker = key in _QUEEN_LABELS or "queen" in key
        if is_queen_marker:
            color_rgb = _QUEEN_MARKER_COLOR
        else:
            color_rgb = SEVERITY_COLORS.get(sev, SEVERITY_COLORS["critical"])
        fg: RGBA = (color_rgb[0], color_rgb[1], color_rgb[2], 255)
        text_fg: RGBA = (15, 23, 42, 255) if is_queen_marker else (255, 255, 255, 255)

        radius = max(4, line_w * 2)
        draw.rounded_rectangle((bx1, by1, bx2, by2), radius=radius, outline=_HALO_COLOR, width=halo_w)
        draw.rounded_rectangle((bx1, by1, bx2, by2), radius=radius, outline=fg, width=line_w)

        tag_text = _short_issue_label(box)
        tw, th = _text_size(draw, tag_text, font)
        pill_w = tw + pad_x * 2
        pill_h = th + pad_y * 2
        px = max(4, min(w - pill_w - 4, bx1))
        py = by1 - pill_h - 4 if by1 - pill_h - 4 >= 4 else min(h - pill_h - 4, by1 + 4)

        draw.rounded_rectangle(
            (px, py, px + pill_w, py + pill_h),
            radius=max(4, pill_h // 3),
            fill=fg,
            outline=_HALO_COLOR,
            width=2,
        )
        draw.text((px + pad_x, py + pad_y - 1), tag_text, fill=text_fg, font=font)


def _draw_header_badge(overlay: Image.Image, payload: OverlayPayload, w: int, h: int) -> None:
    if w < 48 or h < 48:
        return
    draw = ImageDraw.Draw(overlay, "RGBA")
    title_size = max(14, min(30, int(round(min(w, h) * 0.020))))
    meta_size = max(12, min(22, int(round(title_size * 0.78))))
    title_font = _load_font(title_size, bold=True)
    meta_font = _load_font(meta_size, bold=False)

    mode_key = str(payload.pipeline_mode or payload.resolution_mode or "").strip().lower()
    if mode_key in ("mode_a", "standard"):
        parts = [
            "Mode A (<1600px)",
            f"Cells: {len(payload.cells):,}",
            f"Bees: {len(payload.bees):,}",
            "Issues: Send HD (>=1600px)",
        ]
    elif mode_key in ("mode_b", "hd"):
        parts = [
            "Mode B HD",
            f"Cells: {len(payload.cells):,}",
            f"Bees: {len(payload.bees):,}",
            f"Issues: {len(payload.issues)}",
        ]
    else:
        parts = [
            f"Cells: {len(payload.cells)}",
            f"Bees: {len(payload.bees)}",
            f"Issues: {len(payload.issues)}",
        ]
    if payload.readable_pct is not None and math.isfinite(payload.readable_pct):
        parts.append(f"Readable: {int(round(payload.readable_pct))}%")
    line1 = payload.title.strip() or "FrameSense"
    line2 = "  |  ".join(parts)
    line3 = payload.subtitle.strip() if payload.subtitle else ""

    lines: List[Tuple[str, ImageFont.ImageFont, RGBA]] = [
        (line1, title_font, (255, 255, 255, 255)),
        (line2, meta_font, (226, 232, 240, 245)),
    ]
    if line3:
        lines.append((line3, meta_font, (254, 240, 138, 250)))

    margin = max(12, int(round(min(w, h) * 0.015)))
    pad_x = max(12, int(round(title_size * 0.7)))
    pad_y = max(8, int(round(title_size * 0.45)))
    gap = max(4, int(round(title_size * 0.25)))

    max_tw = 0
    total_th = 0
    sizes: List[Tuple[int, int]] = []
    for text, font, _color in lines:
        tw, th = _text_size(draw, text, font)
        sizes.append((tw, th))
        max_tw = max(max_tw, tw)
        total_th += th
    total_th += gap * (len(lines) - 1)

    x1 = margin
    y1 = margin
    x2 = min(w - margin, x1 + max_tw + pad_x * 2)
    y2 = min(h - margin, y1 + total_th + pad_y * 2)

    if x2 <= x1 + 4 or y2 <= y1 + 4:
        return

    badge_radius = max(
        2,
        min(
            max(8, int(round(title_size * 0.45))),
            (x2 - x1) // 2,
            (y2 - y1) // 2,
        ),
    )
    draw.rounded_rectangle(
        (x1, y1, x2, y2),
        radius=badge_radius,
        fill=_HEADER_BG,
        outline=_HEADER_BORDER,
        width=2,
    )
    cursor_y = y1 + pad_y
    for (text, font, color), (_tw, th) in zip(lines, sizes, strict=True):
        if cursor_y >= y2:
            break
        draw.text((x1 + pad_x, cursor_y), text, fill=color, font=font)
        cursor_y += th + gap


def _build_legend_strip(width: int) -> Image.Image:
    """Create a crisp white bottom legend strip listing all 8 cell classes + bees + issues."""
    font_size = max(12, min(20, int(round(width * 0.0115))))
    font = _load_font(font_size, bold=False)
    bold_font = _load_font(font_size, bold=True)
    swatch = max(10, int(round(font_size * 0.85)))
    pad_x = max(14, int(round(width * 0.015)))
    pad_y = max(10, int(round(font_size * 0.7)))
    item_gap = max(14, int(round(font_size * 1.1)))
    row_gap = max(8, int(round(font_size * 0.55)))

    entries: List[Tuple[str, str, RGB, Optional[RGB]]] = []
    for key, label in CELL_LABELS.items():
        rgba = CELL_PALETTE[key]
        entries.append(("dot", label, rgba[:3], None))
    entries.append(("ring", "Adult Bee", BEE_CORE_COLOR[:3], (100, 116, 139)))
    entries.append(("box", "Critical Issue", SEVERITY_COLORS["critical"], None))
    entries.append(("box", "Queen Cell / Watch", SEVERITY_COLORS["warning"], None))

    dummy = Image.new("RGB", (width, 10), _LEGEND_BG)
    measure = ImageDraw.Draw(dummy)

    rows: List[List[Tuple[str, str, RGB, Optional[RGB], int]]] = []
    current_row: List[Tuple[str, str, RGB, Optional[RGB], int]] = []
    cursor_x = pad_x
    max_x = width - pad_x
    for kind, label, fill, ring in entries:
        tw, _th = _text_size(measure, label, font)
        entry_w = swatch + 6 + tw
        if current_row and cursor_x + entry_w > max_x:
            rows.append(current_row)
            current_row = []
            cursor_x = pad_x
        current_row.append((kind, label, fill, ring, entry_w))
        cursor_x += entry_w + item_gap
    if current_row:
        rows.append(current_row)

    _tw_h, row_h = _text_size(measure, "Ag", bold_font)
    line_h = max(swatch, row_h)
    strip_h = pad_y * 2 + len(rows) * line_h + max(0, len(rows) - 1) * row_gap

    strip = Image.new("RGB", (width, strip_h), _LEGEND_BG)
    draw = ImageDraw.Draw(strip)
    draw.line((0, 0, width, 0), fill=_LEGEND_DIVIDER, width=2)

    y = pad_y
    for row in rows:
        x = pad_x
        for kind, label, fill, ring, entry_w in row:
            sy = y + (line_h - swatch) // 2
            if kind == "dot":
                draw.ellipse((x, sy, x + swatch, sy + swatch), fill=fill)
            elif kind == "ring":
                draw.ellipse((x, sy, x + swatch, sy + swatch), fill=(255, 255, 255), outline=ring or fill, width=2)
                inset = max(2, swatch // 4)
                draw.ellipse((x + inset, sy + inset, x + swatch - inset, sy + swatch - inset), fill=fill)
            else:
                draw.rounded_rectangle((x, sy, x + swatch, sy + swatch), radius=3, outline=fill, width=3)
            draw.text((x + swatch + 6, y + (line_h - row_h) // 2 - 1), label, fill=_LEGEND_TEXT, font=font)
            x += entry_w + item_gap
        y += line_h + row_gap

    return strip


def _apply_occlusion_tint(base_rgba: Image.Image, occluded_mask: Any) -> Image.Image:
    """Apply translucent slate-600 occlusion tint using Pillow (with optional NumPy)."""
    if occluded_mask is None:
        return base_rgba
    w, h = base_rgba.size
    if w <= 0 or h <= 0:
        return base_rgba

    mask_l: Optional[Image.Image] = None
    if isinstance(occluded_mask, Image.Image):
        mask_l = occluded_mask.convert("L")
    else:
        try:
            import numpy as np

            arr = np.asarray(occluded_mask)
            if arr.size == 0 or arr.ndim not in (2, 3):
                return base_rgba
            if arr.ndim == 3:
                if arr.shape[2] == 0:
                    return base_rgba
                arr = arr[:, :, 0]
            if arr.shape[0] <= 0 or arr.shape[1] <= 0:
                return base_rgba
            alpha_u8 = (arr.astype(bool).astype(np.uint8)) * _OCCLUDED_TINT_RGBA[3]
            mask_l = Image.fromarray(alpha_u8, mode="L")
        except ImportError:
            if isinstance(occluded_mask, (list, tuple)) and occluded_mask and isinstance(occluded_mask[0], (list, tuple)):
                mh = len(occluded_mask)
                mw = len(occluded_mask[0])
                if mh > 0 and mw > 0:
                    flat = bytes(
                        _OCCLUDED_TINT_RGBA[3] if cell else 0
                        for row in occluded_mask
                        for cell in row[:mw]
                    )
                    if len(flat) == mh * mw:
                        mask_l = Image.frombytes("L", (mw, mh), flat)

    if mask_l is None:
        return base_rgba
    if mask_l.size != (w, h):
        mask_l = mask_l.resize((w, h), Image.Resampling.NEAREST)
    tint_layer = Image.new("RGBA", (w, h), (_OCCLUDED_TINT_RGBA[0], _OCCLUDED_TINT_RGBA[1], _OCCLUDED_TINT_RGBA[2], 0))
    tint_layer.putalpha(mask_l)
    return Image.alpha_composite(base_rgba, tint_layer)


def _extract_attr_or_key(obj: Any, *keys: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        for k in keys:
            if k in obj and obj[k] is not None:
                return obj[k]
        return default
    for k in keys:
        val = getattr(obj, k, None)
        if val is not None:
            return val
    return default


def _coerce_overlay_payload(
    payload: Any,
    *,
    issues: Sequence[Any] = (),
    occluded_mask: Optional[Any] = None,
    pipeline_mode: Optional[str] = None,
) -> OverlayPayload:
    """Coerce OverlayPayload, FrameSenseResult, or dict into OverlayPayload."""
    if isinstance(payload, OverlayPayload):
        if occluded_mask is not None or pipeline_mode is not None or issues:
            extra_issues = list(payload.issues)
            for item in issues:
                box = _coerce_box_detection(item)
                if box is not None:
                    extra_issues.append(box)
            return OverlayPayload(
                cells=payload.cells,
                bees=payload.bees,
                issues=extra_issues,
                title=payload.title,
                readable_pct=payload.readable_pct,
                resolution_mode=payload.resolution_mode,
                subtitle=payload.subtitle,
                occluded_mask=occluded_mask if occluded_mask is not None else payload.occluded_mask,
                pipeline_mode=pipeline_mode if pipeline_mode is not None else payload.pipeline_mode,
            )
        return payload

    raw_cells = _extract_attr_or_key(payload, "cells", default=()) or ()
    cells: List[PointDetection] = []
    for c in raw_cells:
        if isinstance(c, PointDetection):
            cells.append(c)
            continue
        cx = _extract_attr_or_key(c, "x", "x_norm", "cx_norm", "cx")
        cy = _extract_attr_or_key(c, "y", "y_norm", "cy_norm", "cy")
        lbl = str(_extract_attr_or_key(c, "cell_class", "label", "category", default="empty_cell"))
        conf = float(_extract_attr_or_key(c, "confidence", "conf", default=1.0))
        if cx is not None and cy is not None:
            cells.append(PointDetection(x=float(cx), y=float(cy), label=lbl, confidence=conf))

    raw_bees = _extract_attr_or_key(payload, "bee_boxes", "bees", default=()) or ()
    bees: List[Any] = []
    for b in raw_bees:
        if isinstance(b, (PointDetection, BoxDetection)):
            bees.append(b)
            continue
        lbl = str(_extract_attr_or_key(b, "caste", "label", "class_name", default="adult_bee"))
        conf = float(_extract_attr_or_key(b, "confidence", "conf", default=1.0))
        x1 = _extract_attr_or_key(b, "x1_norm", "x1")
        y1 = _extract_attr_or_key(b, "y1_norm", "y1")
        x2 = _extract_attr_or_key(b, "x2_norm", "x2")
        y2 = _extract_attr_or_key(b, "y2_norm", "y2")
        if None not in (x1, y1, x2, y2):
            if lbl.strip().lower() in ("queen", "queen_bee"):
                bees.append(BoxDetection(float(x1), float(y1), float(x2), float(y2), label=lbl, severity="warning", confidence=conf))
            else:
                bees.append(PointDetection(x=0.5 * (float(x1) + float(x2)), y=0.5 * (float(y1) + float(y2)), label=lbl, confidence=conf))
        else:
            bx = _extract_attr_or_key(b, "x", "x_norm", "cx_norm", "cx")
            by = _extract_attr_or_key(b, "y", "y_norm", "cy_norm", "cy")
            if bx is not None and by is not None:
                bees.append(PointDetection(x=float(bx), y=float(by), label=lbl, confidence=conf))

    box_issues: List[BoxDetection] = []
    for q in (_extract_attr_or_key(payload, "queen_cells", default=()) or ()):
        qbox = _coerce_box_detection(q, default_label="queen_cell", default_severity="warning")
        if qbox is not None:
            box_issues.append(qbox)
    for item in (list(issues or ()) or list(_extract_attr_or_key(payload, "issues", default=()) or ())):
        ibox = _coerce_box_detection(item)
        if ibox is not None:
            box_issues.append(ibox)

    readable = _extract_attr_or_key(payload, "readable_pct", default=None)
    res_mode = str(_extract_attr_or_key(payload, "resolution_mode", default="hd"))
    title = str(_extract_attr_or_key(payload, "title", default="FrameSense"))
    return OverlayPayload(
        cells=cells,
        bees=bees,
        issues=box_issues,
        title=title,
        readable_pct=float(readable) if readable is not None else None,
        resolution_mode=res_mode,
        occluded_mask=occluded_mask,
        pipeline_mode=pipeline_mode,
    )


def _coerce_box_detection(
    item: Any,
    *,
    default_label: str = "issue",
    default_severity: str = "critical",
) -> Optional[BoxDetection]:
    if isinstance(item, BoxDetection):
        return item
    lbl = str(_extract_attr_or_key(item, "label", "kind", "type", "category", "name", default=default_label))
    conf = float(_extract_attr_or_key(item, "confidence", "conf", default=1.0))
    sev_default = "warning" if "queen" in lbl.lower() else default_severity
    sev = str(_extract_attr_or_key(item, "severity", default=sev_default))
    bbox = _extract_attr_or_key(item, "bbox", "box_xyxy")
    if isinstance(bbox, (list, tuple)) and len(bbox) == 4:
        x1, y1, x2, y2 = [float(v) for v in bbox]
        if max(abs(x1), abs(y1), abs(x2), abs(y2)) <= 1.5:
            return BoxDetection(x1, y1, x2, y2, label=lbl, severity=sev, confidence=conf)
    x1 = _extract_attr_or_key(item, "x1_norm", "x1")
    y1 = _extract_attr_or_key(item, "y1_norm", "y1")
    x2 = _extract_attr_or_key(item, "x2_norm", "x2")
    y2 = _extract_attr_or_key(item, "y2_norm", "y2")
    if None not in (x1, y1, x2, y2) and max(abs(float(x1)), abs(float(y1)), abs(float(x2)), abs(float(y2))) <= 1.5:
        return BoxDetection(float(x1), float(y1), float(x2), float(y2), label=lbl, severity=sev, confidence=conf)
    return None


def _open_image_rgb(raw_image: Union[bytes, bytearray, Image.Image, Any]) -> Image.Image:
    if isinstance(raw_image, (bytes, bytearray, memoryview)):
        with Image.open(io.BytesIO(bytes(raw_image))) as opened:
            return ImageOps.exif_transpose(opened).convert("RGB")
    if isinstance(raw_image, Image.Image):
        return ImageOps.exif_transpose(raw_image).convert("RGB")
    # numpy ndarray support without importing numpy unless needed
    return Image.fromarray(raw_image).convert("RGB")


def render_framesense_overlay(
    raw_image_bytes: Union[bytes, bytearray, Image.Image, Any],
    payload: Any,
    *,
    issues: Sequence[Any] = (),
    occluded_mask: Optional[Any] = None,
    channel: Optional[str] = None,
    max_dim: Optional[int] = None,
    quality: Optional[int] = None,
    max_bytes: Optional[int] = None,
    pipeline_mode: Optional[str] = None,
    bee_render_style: str = "centroid",
) -> bytes:
    """Render a 3-layer FrameSense comb overlay as a WhatsApp-safe RGB JPEG.

    Preserves ``MAX_WHATSAPP_EDGE`` (2048 px), ``MAX_WHATSAPP_BYTES`` (4.5 MB),
    and the appended white bottom legend strip as defaults. When
    ``channel="whatsapp"``, uses ``max_dim=1280``, ``quality=82``, and
    adaptive step-down to ``409_600`` bytes.
    """
    is_whatsapp = str(channel or "").strip().lower() == "whatsapp"
    eff_max_dim = int(max_dim) if max_dim is not None else (WHATSAPP_CHANNEL_EDGE if is_whatsapp else MAX_WHATSAPP_EDGE)
    eff_max_bytes = int(max_bytes) if max_bytes is not None else (WHATSAPP_CHANNEL_BYTES if is_whatsapp else MAX_WHATSAPP_BYTES)
    eff_quality = int(quality) if quality is not None else (WHATSAPP_CHANNEL_QUALITY if is_whatsapp else 90)

    resolved_payload = _coerce_overlay_payload(
        payload,
        issues=issues,
        occluded_mask=occluded_mask,
        pipeline_mode=pipeline_mode,
    )

    base = _open_image_rgb(raw_image_bytes)

    w, h = base.size
    if max(w, h) > eff_max_dim:
        scale = eff_max_dim / float(max(w, h))
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        base = base.resize((new_w, new_h), Image.Resampling.LANCZOS)
        w, h = base.size

    enforce_combined_cap = is_whatsapp or (max_dim is not None)
    include_legend = w >= 48 and h >= 48 and eff_max_dim >= 96
    if enforce_combined_cap and include_legend:
        for _ in range(3):
            est_legend_h = _build_legend_strip(max(1, w)).height
            if h + est_legend_h <= eff_max_dim:
                break
            avail_h = eff_max_dim - est_legend_h
            if avail_h < 48:
                include_legend = False
                break
            scale = avail_h / float(max(h, 1))
            new_w = max(1, int(round(w * scale)))
            new_h = min(avail_h, max(1, int(round(h * scale))))
            if new_w == w and new_h == h:
                break
            base = base.resize((new_w, new_h), Image.Resampling.LANCZOS)
            w, h = base.size
            if w < 48 or h < 48:
                include_legend = False
                break

    base_rgba = _apply_occlusion_tint(base.convert("RGBA"), resolved_payload.occluded_mask)
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    _draw_cells_layer(overlay, resolved_payload.cells, w, h)
    _draw_bees_layer(overlay, resolved_payload.bees, w, h, bee_render_style=bee_render_style)
    _draw_issues_layer(overlay, resolved_payload.issues, w, h)
    _draw_header_badge(overlay, resolved_payload, w, h)

    annotated = Image.alpha_composite(base_rgba, overlay).convert("RGB")
    if include_legend:
        legend = _build_legend_strip(w)
        canvas = Image.new("RGB", (w, h + legend.height), _LEGEND_BG)
        canvas.paste(annotated, (0, 0))
        canvas.paste(legend, (0, h))
    else:
        canvas = annotated

    if enforce_combined_cap and max(canvas.size) > eff_max_dim:
        canvas.thumbnail((eff_max_dim, eff_max_dim), Image.Resampling.LANCZOS)

    return _encode_whatsapp_jpeg(
        canvas,
        initial_quality=eff_quality,
        max_bytes=eff_max_bytes,
    )
