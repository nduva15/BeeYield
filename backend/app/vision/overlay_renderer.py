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
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont, ImageOps

RGBA = Tuple[int, int, int, int]
RGB = Tuple[int, int, int]

MAX_WHATSAPP_EDGE = 2048
MAX_WHATSAPP_BYTES = 4_500_000

CELL_PALETTE: Dict[str, RGBA] = {
    "capped_worker_brood": (236, 72, 153, 190),   # magenta / pink
    "open_larvae": (168, 85, 247, 190),           # purple
    "eggs": (59, 130, 246, 195),                  # blue
    "drone_brood": (249, 115, 22, 190),           # orange
    "capped_honey": (234, 179, 8, 190),           # amber gold
    "nectar": (253, 224, 71, 185),                # bright yellow
    "bee_bread_pollen": (34, 197, 94, 190),       # green
    "empty_cell": (6, 182, 212, 175),             # cyan / teal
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
    "critical": (220, 38, 38),   # crimson
    "high": (220, 38, 38),       # crimson
    "warning": (245, 158, 11),   # amber
    "watch": (245, 158, 11),     # amber
    "info": (245, 158, 11),      # amber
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


def _encode_whatsapp_jpeg(img: Image.Image) -> bytes:
    """Encode an RGB PIL image as a JPEG within MAX_WHATSAPP_BYTES."""
    rgb = img.convert("RGB")
    for quality in (90, 85, 80, 72, 65, 55, 45):
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
        data = buf.getvalue()
        if len(data) <= MAX_WHATSAPP_BYTES:
            return data

    # Fallback: gently downscale once if a noisy frame still exceeds the cap.
    scaled = rgb.copy()
    scaled.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    scaled.save(buf, format="JPEG", quality=72, optimize=True)
    return buf.getvalue()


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


def _draw_bees_layer(overlay: Image.Image, bees: List[PointDetection], w: int, h: int) -> None:
    if not bees:
        return
    draw = ImageDraw.Draw(overlay, "RGBA")
    outer_r = max(5, min(18, int(round(min(w, h) * 0.0095))))
    inner_r = max(3, outer_r - max(2, int(round(outer_r * 0.3))))
    for bee in bees:
        cx = int(round(_clamp01(bee.x) * (w - 1)))
        cy = int(round(_clamp01(bee.y) * (h - 1)))
        draw.ellipse((cx - outer_r, cy - outer_r, cx + outer_r, cy + outer_r), fill=BEE_RING_COLOR)
        draw.ellipse((cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r), fill=BEE_CORE_COLOR)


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

        sev = box.severity.strip().lower()
        color_rgb = SEVERITY_COLORS.get(sev)
        if color_rgb is None:
            key = box.label.strip().lower()
            color_rgb = SEVERITY_COLORS["warning"] if "queen" in key else SEVERITY_COLORS["critical"]
        fg: RGBA = (color_rgb[0], color_rgb[1], color_rgb[2], 255)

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
        draw.text((px + pad_x, py + pad_y - 1), tag_text, fill=(255, 255, 255, 255), font=font)


def _draw_header_badge(overlay: Image.Image, payload: OverlayPayload, w: int, h: int) -> None:
    draw = ImageDraw.Draw(overlay, "RGBA")
    title_size = max(14, min(30, int(round(min(w, h) * 0.020))))
    meta_size = max(12, min(22, int(round(title_size * 0.78))))
    title_font = _load_font(title_size, bold=True)
    meta_font = _load_font(meta_size, bold=False)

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
    for (text, font, color), (_tw, th) in zip(lines, sizes):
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


def render_framesense_overlay(raw_image_bytes: bytes, payload: OverlayPayload) -> bytes:
    """Render a 3-layer FrameSense comb overlay as a WhatsApp-safe RGB JPEG.

    Scales the source photo so its longest edge is at most ``MAX_WHATSAPP_EDGE`` (2048 px),
    composites Layers 1-3 plus the header badge, appends the white bottom legend strip,
    and compresses to JPEG within ``MAX_WHATSAPP_BYTES`` (4.5 MB).
    """
    with Image.open(io.BytesIO(raw_image_bytes)) as opened:
        base = ImageOps.exif_transpose(opened).convert("RGB")

    w, h = base.size
    if max(w, h) > MAX_WHATSAPP_EDGE:
        scale = MAX_WHATSAPP_EDGE / float(max(w, h))
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        base = base.resize((new_w, new_h), Image.Resampling.LANCZOS)
        w, h = base.size

    base_rgba = base.convert("RGBA")
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    _draw_cells_layer(overlay, payload.cells, w, h)
    _draw_bees_layer(overlay, payload.bees, w, h)
    _draw_issues_layer(overlay, payload.issues, w, h)
    _draw_header_badge(overlay, payload, w, h)

    annotated = Image.alpha_composite(base_rgba, overlay).convert("RGB")
    legend = _build_legend_strip(w)

    canvas = Image.new("RGB", (w, h + legend.height), _LEGEND_BG)
    canvas.paste(annotated, (0, 0))
    canvas.paste(legend, (0, h))

    return _encode_whatsapp_jpeg(canvas)
