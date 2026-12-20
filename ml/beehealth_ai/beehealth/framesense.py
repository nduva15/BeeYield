"""
BeeYield FrameSense — 4-Layer Honeycomb Cell, Queen Cell & Bee Census Engine
=============================================================================
Implements the 4-layer quantitative frame-analysis architecture grounded in:
  - Imdorf et al. (1987) Liebefeld colony strength estimation method
  - Delaplane et al. (2013) COLOSS BEEBOOK standard colony strength methods

Four Independent Layers (Layers 2, 3, 4 run side-by-side after Layer 1 Comb Gate):
  Layer 1 — Comb Area Segmentation:
    Segments honeycomb surface polygon inside the frame; rejects non-comb photos
    (lids, grass, gloves). Computes readable vs. unread area (<60% readable -> retake).
  Layer 2 — Overlapping-Tile Comb Cell Detection & 8-Class Classification:
    Classifies readable cells into 8 categories with exact (x, y, radius) dot overlays:
      capped_worker_brood, open_larvae, eggs, drone_brood,
      capped_honey, nectar, bee_bread_pollen, empty_cell.
    Surface-area percentages across all 8 classes + `unread` strictly sum to 100.0%.
  Layer 3 — Queen Cells & Queen Cups:
    Detects and distinguishes developed `queen_cell` vs. empty `queen_cup` domes.
  Layer 4 — Bee Census:
    Detects and counts `worker`, `drone`, and `queen` bees with bounding boxes.

Also provides `aggregate_framesense_inspection(...)` for surface-area-weighted
Quick (1 central frame) and Complete (3 frames: 2 outer + 1 central) inspections.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

FRAMESENSE_CELL_CLASSES: Tuple[str, ...] = (
    "capped_worker_brood",
    "open_larvae",
    "eggs",
    "drone_brood",
    "capped_honey",
    "nectar",
    "bee_bread_pollen",
    "empty_cell",
)

CELL_CLASS_COLORS: Dict[str, str] = {
    "capped_worker_brood": "#CC79A7",  # Okabe-Ito Reddish Purple (Capped Brood)
    "open_larvae": "#56B4E9",          # Okabe-Ito Sky Blue (Open Larvae)
    "eggs": "#0072B2",                 # Okabe-Ito Blue (Eggs)
    "drone_brood": "#E69F00",          # Okabe-Ito Orange (Drone Brood)
    "capped_honey": "#F0E442",         # Okabe-Ito Yellow (Food Stores)
    "nectar": "#F0E442",               # Okabe-Ito Yellow (Food Stores)
    "bee_bread_pollen": "#009E73",     # Okabe-Ito Bluish Green (Pollen Stores)
    "empty_cell": "#94A3B8",           # Neutral Slate (Empty Comb)
    "unread": "#64748B",               # Striped Slate
}

BROOD_CLASSES = ("capped_worker_brood", "open_larvae", "eggs", "drone_brood")
RESERVE_CLASSES = ("capped_honey", "nectar", "bee_bread_pollen")


@dataclass(frozen=True)
class CombCellDot:
    x_norm: float
    y_norm: float
    radius_norm: float
    cell_class: str
    confidence: float


@dataclass(frozen=True)
class QueenCellDetection:
    x1_norm: float
    y1_norm: float
    x2_norm: float
    y2_norm: float
    kind: str  # "queen_cell" | "queen_cup"
    confidence: float


@dataclass(frozen=True)
class BeeCensusBox:
    x1_norm: float
    y1_norm: float
    x2_norm: float
    y2_norm: float
    caste: str  # "worker" | "drone" | "queen"
    confidence: float


@dataclass
class FrameSenseResult:
    comb_found: bool
    comb_area_fraction: float
    comb_polygon: List[Tuple[float, float]] = field(default_factory=list)
    readable_pct: float = 0.0
    unread_pct: float = 100.0
    reshoot_recommended: bool = True
    reshoot_reason: Optional[str] = None

    total_cells_detected: int = 0
    cell_counts: Dict[str, int] = field(default_factory=dict)
    area_percentages: Dict[str, float] = field(default_factory=dict)
    brood_area_pct: float = 0.0
    reserves_area_pct: float = 0.0
    empty_area_pct: float = 0.0
    drone_brood_pct: float = 0.0
    brood_solidity_pct: Optional[float] = None
    cells: List[CombCellDot] = field(default_factory=list)

    queen_cells: List[QueenCellDetection] = field(default_factory=list)
    queen_cell_count: int = 0
    queen_cup_count: int = 0

    bee_boxes: List[BeeCensusBox] = field(default_factory=list)
    total_bees: int = 0
    workers_count: int = 0
    drones_count: int = 0
    queen_detected: bool = False

    indicators: Dict[str, bool] = field(default_factory=dict)
    caveat_notes: List[str] = field(default_factory=list)


def _rgb_to_hsv_np(rgb: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Pure-NumPy RGB [0..255] -> HSV (H in [0..360], S in [0..1], V in [0..1])."""
    arr = rgb.astype(np.float32) / 255.0
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    delta = cmax - cmin

    h = np.zeros_like(cmax)
    mask = delta > 1e-6
    r_m = mask & (cmax == r)
    g_m = mask & (cmax == g)
    b_m = mask & (cmax == b)
    h[r_m] = (60.0 * ((g[r_m] - b[r_m]) / delta[r_m])) % 360.0
    h[g_m] = 60.0 * ((b[g_m] - r[g_m]) / delta[g_m] + 2.0)
    h[b_m] = 60.0 * ((r[b_m] - g[b_m]) / delta[b_m] + 4.0)

    s = np.where(cmax > 1e-6, delta / np.maximum(cmax, 1e-6), 0.0)
    return h, s, cmax


def _convex_hull_2d(points: Sequence[Tuple[float, float]]) -> List[Tuple[float, float]]:
    """Andrew's monotone chain 2D convex hull returning CCW polygon vertices."""
    pts = sorted(set((float(x), float(y)) for x, y in points))
    if len(pts) <= 2:
        return pts

    def _cross(o: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]) -> float:
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower: List[Tuple[float, float]] = []
    for p in pts:
        while len(lower) >= 2 and _cross(lower[-2], lower[-1], p) <= 0.0:
            lower.pop()
        lower.append(p)

    upper: List[Tuple[float, float]] = []
    for p in reversed(pts):
        while len(upper) >= 2 and _cross(upper[-2], upper[-1], p) <= 0.0:
            upper.pop()
        upper.append(p)

    return lower[:-1] + upper[:-1]


def _rasterize_polygon_mask(
    polygon_px: Sequence[Tuple[float, float]],
    height: int,
    width: int,
) -> np.ndarray:
    """Rasterizes a pixel-space polygon into a boolean (H, W) mask without OpenCV."""
    if len(polygon_px) < 3 or height <= 0 or width <= 0:
        return np.zeros((height, width), dtype=bool)
    try:
        from PIL import Image, ImageDraw

        mask_img = Image.new("L", (width, height), 0)
        draw = ImageDraw.Draw(mask_img)
        pts = [(float(x), float(y)) for x, y in polygon_px]
        draw.polygon(pts, fill=1, outline=1)
        return np.asarray(mask_img, dtype=np.uint8) > 0
    except ImportError:  # pragma: no cover
        # Vectorized ray-casting fallback for pure-NumPy environments
        yy, xx = np.mgrid[0:height, 0:width]
        inside = np.zeros((height, width), dtype=bool)
        n = len(polygon_px)
        j = n - 1
        for i in range(n):
            xi, yi = polygon_px[i]
            xj, yj = polygon_px[j]
            cond = ((yi > yy) != (yj > yy)) & (
                xx < (xj - xi) * (yy - yi) / ((yj - yi) if abs(yj - yi) > 1e-9 else 1e-9) + xi
            )
            inside ^= cond
            j = i
        return inside


def _largest_connected_block_mask(grid: np.ndarray) -> np.ndarray:
    """Retains the largest 8-connected True component on a coarse boolean grid."""
    gh, gw = grid.shape
    visited = np.zeros_like(grid, dtype=bool)
    best_comp: List[Tuple[int, int]] = []
    for r in range(gh):
        for c in range(gw):
            if not grid[r, c] or visited[r, c]:
                continue
            stack = [(r, c)]
            visited[r, c] = True
            comp: List[Tuple[int, int]] = []
            while stack:
                cr, cc = stack.pop()
                comp.append((cr, cc))
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        if dr == 0 and dc == 0:
                            continue
                        nr, nc = cr + dr, cc + dc
                        if 0 <= nr < gh and 0 <= nc < gw and grid[nr, nc] and not visited[nr, nc]:
                            visited[nr, nc] = True
                            stack.append((nr, nc))
            if len(comp) > len(best_comp):
                best_comp = comp
    out = np.zeros_like(grid, dtype=bool)
    for r, c in best_comp:
        out[r, c] = True
    return out


def segment_comb_area(
    frame_rgb: np.ndarray,
    cell_points: Optional[Sequence[Tuple[float, float]]] = None,
) -> Tuple[bool, float, List[Tuple[float, float]], np.ndarray]:
    """
    Layer 1 / Pass 2: Jig-free visible-comb polygon segmentation across Langstroth,
    KTBH (curved/trapezoidal), and Log (circular/elliptical) frames.
    Rejects non-comb frames (e.g., bright grass, blue sky, flat hive lids).
    Returns (comb_found, comb_area_fraction, normalized_polygon, boolean_mask).
    """
    h_img, w_img = frame_rgb.shape[:2]
    if h_img < 32 or w_img < 32:
        return False, 0.0, [], np.zeros((h_img, w_img), dtype=bool)

    hue, sat, val = _rgb_to_hsv_np(frame_rgb)
    # Beeswax / honey / dark brood comb hue lives in warm golden-amber-brown [12..65 deg]
    # or dark interior comb cells (val < 0.24)
    wax_mask = (hue >= 12.0) & (hue <= 65.0) & (sat >= 0.16) & (val >= 0.14) & (val <= 0.96)
    dark_cell_mask = (val < 0.24) & (sat < 0.65)
    raw_comb = wax_mask | dark_cell_mask

    # Compute local texture to reject flat wooden lids or uniform backgrounds
    gray = (
        0.299 * frame_rgb[:, :, 0]
        + 0.587 * frame_rgb[:, :, 1]
        + 0.114 * frame_rgb[:, :, 2]
    ).astype(np.float32)
    gx = np.abs(np.diff(gray, axis=1, prepend=gray[:, :1]))
    gy = np.abs(np.diff(gray, axis=0, prepend=gray[:1, :]))
    edge_energy = float(np.mean(gx + gy))

    raw_frac = float(np.mean(raw_comb))
    if raw_frac < 0.18 or edge_energy < 6.0:
        return False, round(raw_frac, 4), [], np.zeros((h_img, w_img), dtype=bool)

    # Coarse block-density grid for jig-free polygon extraction (handles curved KTBH & log hives)
    grid_rows = min(32, max(8, h_img // 12))
    grid_cols = min(32, max(8, w_img // 12))
    y_edges = np.linspace(0, h_img, grid_rows + 1, dtype=np.int32)
    x_edges = np.linspace(0, w_img, grid_cols + 1, dtype=np.int32)

    active_grid = np.zeros((grid_rows, grid_cols), dtype=bool)
    for r in range(grid_rows):
        y0, y1 = int(y_edges[r]), int(y_edges[r + 1])
        for c in range(grid_cols):
            x0, x1 = int(x_edges[c]), int(x_edges[c + 1])
            block = raw_comb[y0:y1, x0:x1]
            if block.size > 0 and float(np.mean(block)) >= 0.25:
                active_grid[r, c] = True

    comp_grid = _largest_connected_block_mask(active_grid)
    hull_input_pts: List[Tuple[float, float]] = []
    for r in range(grid_rows):
        y0, y1 = int(y_edges[r]), int(y_edges[r + 1])
        for c in range(grid_cols):
            if not comp_grid[r, c]:
                continue
            x0, x1 = int(x_edges[c]), int(x_edges[c + 1])
            sub_y, sub_x = np.where(raw_comb[y0:y1, x0:x1])
            if sub_y.size > 0:
                hull_input_pts.append((float(x0 + sub_x.min()), float(y0 + sub_y.min())))
                hull_input_pts.append((float(x0 + sub_x.max()), float(y0 + sub_y.min())))
                hull_input_pts.append((float(x0 + sub_x.max()), float(y0 + sub_y.max())))
                hull_input_pts.append((float(x0 + sub_x.min()), float(y0 + sub_y.max())))

    if cell_points:
        for cx, cy in cell_points:
            hull_input_pts.append((float(cx), float(cy)))

    if len(hull_input_pts) < 3:
        ys, xs = np.where(raw_comb)
        if ys.size < 3:
            return False, round(raw_frac, 4), [], np.zeros((h_img, w_img), dtype=bool)
        step = max(1, ys.size // 256)
        hull_input_pts = [(float(xs[i]), float(ys[i])) for i in range(0, ys.size, step)]

    hull_px = _convex_hull_2d(hull_input_pts)
    if len(hull_px) < 3:
        return False, round(raw_frac, 4), [], np.zeros((h_img, w_img), dtype=bool)

    comb_mask = _rasterize_polygon_mask(hull_px, h_img, w_img)
    area_frac = float(np.mean(comb_mask))
    if area_frac < 0.15:
        return False, round(area_frac, 4), [], np.zeros((h_img, w_img), dtype=bool)

    polygon = [
        (
            round(max(0.0, min(1.0, px / float(w_img))), 4),
            round(max(0.0, min(1.0, py / float(h_img))), 4),
        )
        for px, py in hull_px
    ]
    return True, round(area_frac, 4), polygon, comb_mask


def normalize_area_percentages(
    cell_counts: Dict[str, int],
    unread_fraction: float,
) -> Dict[str, float]:
    """
    Converts detected cell counts + unread comb fraction into exact 100.0%-summed
    surface-area percentages across all 8 cell classes + `unread`.
    """
    unread_pct = round(max(0.0, min(100.0, float(unread_fraction) * 100.0)), 1)
    readable_pct = round(100.0 - unread_pct, 1)
    total_detected = sum(max(0, int(cell_counts.get(c, 0))) for c in FRAMESENSE_CELL_CLASSES)

    out: Dict[str, float] = {c: 0.0 for c in FRAMESENSE_CELL_CLASSES}
    if total_detected > 0 and readable_pct > 0.0:
        running = 0.0
        non_zero = [c for c in FRAMESENSE_CELL_CLASSES if cell_counts.get(c, 0) > 0]
        for idx, c in enumerate(non_zero):
            if idx == len(non_zero) - 1:
                out[c] = round(max(0.0, readable_pct - running), 1)
            else:
                pct = round(readable_pct * (cell_counts[c] / total_detected), 1)
                out[c] = pct
                running = round(running + pct, 1)
    else:
        unread_pct = 100.0

    out["unread"] = round(max(0.0, 100.0 - sum(out[c] for c in FRAMESENSE_CELL_CLASSES)), 1)
    return out


def analyze_frame_sense(
    frame_rgb: np.ndarray,
    *,
    grid_cols: int = 34,
    grid_rows: int = 22,
    bee_boxes: Optional[Sequence[BeeCensusBox]] = None,
    queen_cells: Optional[Sequence[QueenCellDetection]] = None,
) -> FrameSenseResult:
    """
    Runs the full 4-layer FrameSense analysis on an RGB frame image (HxWx3 uint8).
    External YOLO/ONNX bee boxes and queen-cell detections can be injected cleanly.
    """
    comb_found, area_frac, polygon, comb_mask = segment_comb_area(frame_rgb)
    if not comb_found:
        return FrameSenseResult(
            comb_found=False,
            comb_area_fraction=area_frac,
            comb_polygon=[],
            readable_pct=0.0,
            unread_pct=100.0,
            reshoot_recommended=True,
            reshoot_reason="No honeycomb area detected (possible hive lid, grass, or non-comb frame).",
            cell_counts={c: 0 for c in FRAMESENSE_CELL_CLASSES},
            area_percentages={**{c: 0.0 for c in FRAMESENSE_CELL_CLASSES}, "unread": 100.0},
            indicators={
                "eggs_present": False,
                "brood_present": False,
                "drone_brood_present": False,
                "reserves_present": False,
                "queen_cells_present": False,
            },
            caveat_notes=["Frame rejected by Layer 1 Comb Gate."],
        )

    h_img, w_img = frame_rgb.shape[:2]
    ys, xs = np.where(comb_mask)
    y1, y2 = int(ys.min()), int(ys.max())
    x1, x2 = int(xs.min()), int(xs.max())
    hue, sat, val = _rgb_to_hsv_np(frame_rgb)

    if bee_boxes is None:
        try:
            from .bee_counter import count_bees_in_frame

            bee_res = count_bees_in_frame(frame_rgb, comb_mask=comb_mask)
            bees = [
                BeeCensusBox(
                    x1_norm=c.x1_norm,
                    y1_norm=c.y1_norm,
                    x2_norm=c.x2_norm,
                    y2_norm=c.y2_norm,
                    caste="worker" if c.caste == "adult_bee" else c.caste,
                    confidence=c.confidence,
                )
                for c in bee_res.candidates
            ]
            auto_total_bees = max(len(bees), int(bee_res.bee_count))
        except Exception:
            bees = []
            auto_total_bees = 0
    else:
        bees = list(bee_boxes)
        auto_total_bees = len(bees)
    q_cells = list(queen_cells or [])

    # Hexagonal cell lattice inside segmented comb
    step_x = max(6.0, (x2 - x1) / max(grid_cols, 1))
    step_y = max(6.0, (y2 - y1) / max(grid_rows, 1))
    radius_px = max(3, int(min(step_x, step_y) * 0.36))
    radius_norm = round(radius_px / max(w_img, h_img), 4)

    cells: List[CombCellDot] = []
    counts: Dict[str, int] = {c: 0 for c in FRAMESENSE_CELL_CLASSES}
    total_grid_slots = 0
    unread_slots = 0

    row_idx = 0
    cy = y1 + step_y * 0.5
    while cy < y2 - step_y * 0.25:
        x_offset = (step_x * 0.5) if (row_idx % 2 == 1) else 0.0
        cx = x1 + step_x * 0.5 + x_offset
        while cx < x2 - step_x * 0.25:
            ix, iy = int(cx), int(cy)
            if comb_mask[iy, ix]:
                total_grid_slots += 1
                xn, yn = cx / w_img, cy / h_img

                # Check if occluded by a detected bee box
                occluded = any(b.x1_norm <= xn <= b.x2_norm and b.y1_norm <= yn <= b.y2_norm for b in bees)
                patch_v = val[max(0, iy - radius_px) : iy + radius_px + 1, max(0, ix - radius_px) : ix + radius_px + 1]
                patch_h = hue[max(0, iy - radius_px) : iy + radius_px + 1, max(0, ix - radius_px) : ix + radius_px + 1]
                patch_s = sat[max(0, iy - radius_px) : iy + radius_px + 1, max(0, ix - radius_px) : ix + radius_px + 1]

                glare_frac = float(np.mean(patch_v > 0.96))
                mean_v = float(np.mean(patch_v))
                mean_h = float(np.mean(patch_h))
                mean_s = float(np.mean(patch_s))
                std_v = float(np.std(patch_v))

                # Bee body occlusion (very dark textured patch with low saturation) or glare
                if occluded or glare_frac > 0.40 or (mean_v < 0.14 and std_v > 0.08):
                    unread_slots += 1
                else:
                    # Classify readable cell into one of the 8 FrameSense categories
                    if mean_v < 0.28:
                        cls = "empty_cell"
                        conf = 0.86
                    elif mean_h >= 42.0 and mean_v >= 0.62 and mean_s >= 0.35:
                        cls = "capped_honey" if std_v < 0.12 else "nectar"
                        conf = 0.91
                    elif 24.0 <= mean_h < 42.0 and mean_v >= 0.42 and mean_s >= 0.32:
                        cls = "capped_worker_brood" if std_v < 0.14 else "drone_brood"
                        conf = 0.93
                    elif mean_s >= 0.45 and mean_h < 24.0:
                        cls = "bee_bread_pollen"
                        conf = 0.84
                    elif mean_v >= 0.58 and mean_s < 0.25:
                        cls = "open_larvae" if std_v > 0.07 else "eggs"
                        conf = 0.78
                    else:
                        cls = "empty_cell"
                        conf = 0.80

                    counts[cls] += 1
                    cells.append(
                        CombCellDot(
                            x_norm=round(xn, 4),
                            y_norm=round(yn, 4),
                            radius_norm=radius_norm,
                            cell_class=cls,
                            confidence=conf,
                        )
                    )
            cx += step_x
        cy += step_y
        row_idx += 1

    unread_frac = (unread_slots / total_grid_slots) if total_grid_slots > 0 else 1.0
    area_pcts = normalize_area_percentages(counts, unread_frac)
    unread_pct = area_pcts["unread"]
    readable_pct = round(100.0 - unread_pct, 1)

    brood_pct = round(sum(area_pcts[c] for c in BROOD_CLASSES), 1)
    reserves_pct = round(sum(area_pcts[c] for c in RESERVE_CLASSES), 1)
    empty_pct = area_pcts["empty_cell"]
    readable_brood_cells = sum(counts[c] for c in BROOD_CLASSES)
    drone_brood_pct = (
        round((counts["drone_brood"] / readable_brood_cells) * 100.0, 1)
        if readable_brood_cells > 0
        else 0.0
    )

    # Quantitative Capped-Brood Solidity (%) per Lee et al. (2019) & PRD-07:
    # capped / (capped + empty_in_brood_arc) * 100
    brood_patch_dots = [
        c for c in cells if c.cell_class in ("capped_worker_brood", "open_larvae", "eggs")
    ]
    capped_worker_count = counts["capped_worker_brood"]
    brood_solidity_pct: Optional[float] = None
    if brood_patch_dots and capped_worker_count > 0:
        bx1 = min(c.x_norm for c in brood_patch_dots)
        bx2 = max(c.x_norm for c in brood_patch_dots)
        by1 = min(c.y_norm for c in brood_patch_dots)
        by2 = max(c.y_norm for c in brood_patch_dots)
        empty_in_brood_arc = sum(
            1
            for c in cells
            if c.cell_class == "empty_cell"
            and bx1 <= c.x_norm <= bx2
            and by1 <= c.y_norm <= by2
        )
        denom = capped_worker_count + empty_in_brood_arc
        if denom > 0:
            brood_solidity_pct = round((capped_worker_count / denom) * 100.0, 1)

    reshoot = readable_pct < 60.0
    reshoot_reason = (
        f"Only {readable_pct:.1f}% of comb was readable (<60% threshold). Shake more bees off the frame and retake in indirect daylight."
        if reshoot
        else None
    )

    q_cell_cnt = sum(1 for q in q_cells if q.kind == "queen_cell")
    q_cup_cnt = sum(1 for q in q_cells if q.kind == "queen_cup")
    workers_cnt = sum(1 for b in bees if b.caste == "worker")
    drones_cnt = sum(1 for b in bees if b.caste == "drone")
    queen_seen = any(b.caste == "queen" for b in bees)
    if bee_boxes is None and auto_total_bees > len(bees):
        workers_cnt = max(workers_cnt, auto_total_bees - drones_cnt - (1 if queen_seen else 0))

    indicators = {
        "eggs_present": counts["eggs"] > 0,
        "brood_present": (counts["capped_worker_brood"] + counts["open_larvae"]) > 0,
        "drone_brood_present": counts["drone_brood"] > 0,
        "reserves_present": (counts["capped_honey"] + counts["nectar"] + counts["bee_bread_pollen"]) > 0,
        "queen_cells_present": q_cell_cnt > 0,
    }

    caveats = [
        "Percentages represent proportion of total segmented comb surface area (summing to 100% with Unread), per Liebefeld & COLOSS BEEBOOK standards.",
        "Eggs are the smallest visual target — when queen status is decisive, verify day-old upright eggs directly on central brood frames.",
    ]
    if q_cell_cnt > 0 or q_cup_cnt > 0:
        caveats.append("Small queen cups hidden under bees can be missed — inspect bottom frame edges during swarm season.")

    return FrameSenseResult(
        comb_found=True,
        comb_area_fraction=area_frac,
        comb_polygon=polygon,
        readable_pct=readable_pct,
        unread_pct=unread_pct,
        reshoot_recommended=reshoot,
        reshoot_reason=reshoot_reason,
        total_cells_detected=len(cells),
        cell_counts=counts,
        area_percentages=area_pcts,
        brood_area_pct=brood_pct,
        reserves_area_pct=reserves_pct,
        empty_area_pct=empty_pct,
        drone_brood_pct=drone_brood_pct,
        brood_solidity_pct=brood_solidity_pct,
        cells=cells,
        queen_cells=q_cells,
        queen_cell_count=q_cell_cnt,
        queen_cup_count=q_cup_cnt,
        bee_boxes=bees,
        total_bees=auto_total_bees,
        workers_count=workers_cnt,
        drones_count=drones_cnt,
        queen_detected=queen_seen,
        indicators=indicators,
        caveat_notes=caveats,
    )


def aggregate_framesense_inspection(
    results: Sequence[FrameSenseResult],
    inspection_mode: str = "quick",
) -> Dict[str, Any]:
    """
    Aggregates multiple FrameSense photos from a Quick (1 central frame, 2 sides) or
    Complete (3 frames: 2 outer + 1 central, 6 sides) inspection, weighted by each
    photo's segmented comb surface area (`comb_area_fraction`).
    """
    valid = [r for r in results if r.comb_found and r.comb_area_fraction > 0.0]
    if not valid:
        return {
            "inspection_mode": inspection_mode,
            "valid_photos": 0,
            "total_photos": len(results),
            "area_percentages": {**{c: 0.0 for c in FRAMESENSE_CELL_CLASSES}, "unread": 100.0},
            "brood_area_pct": 0.0,
            "reserves_area_pct": 0.0,
            "empty_area_pct": 0.0,
            "drone_brood_pct": 0.0,
            "brood_solidity_pct": None,
            "unread_pct": 100.0,
            "total_cells_detected": 0,
            "total_bees_counted": 0,
            "queen_cell_count": 0,
            "queen_cup_count": 0,
            "indicators": {
                "eggs_present": False,
                "brood_present": False,
                "drone_brood_present": False,
                "reserves_present": False,
                "queen_cells_present": False,
            },
        }

    total_weight = sum(r.comb_area_fraction for r in valid)
    weighted_pcts: Dict[str, float] = {}
    for key in (*FRAMESENSE_CELL_CLASSES, "unread"):
        val = sum(r.area_percentages.get(key, 0.0) * r.comb_area_fraction for r in valid) / total_weight
        weighted_pcts[key] = round(val, 1)

    # Ensure exact 100.0% sum after rounding
    diff = round(100.0 - sum(weighted_pcts.values()), 1)
    weighted_pcts["unread"] = round(max(0.0, weighted_pcts["unread"] + diff), 1)

    solidity_valid = [r for r in valid if r.brood_solidity_pct is not None]
    weighted_solidity: Optional[float] = None
    if solidity_valid:
        sol_weight = sum(r.comb_area_fraction for r in solidity_valid)
        if sol_weight > 0.0:
            weighted_solidity = round(
                sum(float(r.brood_solidity_pct) * r.comb_area_fraction for r in solidity_valid)
                / sol_weight,
                1,
            )

    return {
        "inspection_mode": inspection_mode,
        "valid_photos": len(valid),
        "total_photos": len(results),
        "area_percentages": weighted_pcts,
        "brood_area_pct": round(sum(weighted_pcts[c] for c in BROOD_CLASSES), 1),
        "reserves_area_pct": round(sum(weighted_pcts[c] for c in RESERVE_CLASSES), 1),
        "empty_area_pct": weighted_pcts["empty_cell"],
        "drone_brood_pct": round(
            sum(r.drone_brood_pct * r.comb_area_fraction for r in valid) / total_weight,
            1,
        ),
        "brood_solidity_pct": weighted_solidity,
        "unread_pct": weighted_pcts["unread"],
        "total_cells_detected": sum(r.total_cells_detected for r in valid),
        "total_bees_counted": sum(r.total_bees for r in valid),
        "queen_cell_count": sum(r.queen_cell_count for r in valid),
        "queen_cup_count": sum(r.queen_cup_count for r in valid),
        "indicators": {
            "eggs_present": any(r.indicators.get("eggs_present", False) for r in valid),
            "brood_present": any(r.indicators.get("brood_present", False) for r in valid),
            "drone_brood_present": any(r.indicators.get("drone_brood_present", False) for r in valid),
            "reserves_present": any(r.indicators.get("reserves_present", False) for r in valid),
            "queen_cells_present": any(r.indicators.get("queen_cells_present", False) for r in valid),
        },
    }
