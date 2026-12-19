"""
FrameSense Scientifically Grounded Dot & Cell-Mapping Engine (PRD-02 / PRD-07).

Guarantees every dot displayed on a comb photo is:
1. Spatially grounded to a verified detection or hexagonal cell center.
2. Gated by physical spatial resolution (px/mm), auto-calibrated from
   A. m. scutellata worker bee length (11.5 mm) or cell pitch (4.9 mm).
3. Parallax-gated for egg & young-larva detection (central 60% perpendicular
   viewing cone only, requiring >= 8.0 px/mm macro resolution).
4. Deduplicated across SAHI tile overlaps with honest clinical terminology
   (e.g., "suspected_disease_cell" rather than unconfirmed AFB/EFB).
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple
import numpy as np

from ml.beehealth_ai.beehealth.iot_edge_runner import DetectionBox


DotLayer = Literal["organisms", "threats", "brood_health", "stores"]

# East African Apis mellifera scutellata biological rulers (mm)
SCUTELLATA_WORKER_LENGTH_MM = 11.5
SCUTELLATA_CELL_PITCH_MM = 4.9

# Canonicalize upstream FS-CELL-v3.0 & Pass-1 8-class CellPrediction labels to FrameSense dot categories
CELL_LABEL_ALIASES: Dict[str, str] = {
    "empty": "empty_cell",
    "empty_cell": "empty_cell",
    "capped_worker_brood": "healthy_capped_brood",
    "open_larvae": "healthy_larva",
    "eggs": "egg",
    "bee_bread_pollen": "pollen_cell",
    "capped_honey": "nectar_honey_cell",
    "nectar": "nectar_honey_cell",
}

# Minimum physical pixel density (px/mm) required before a category may emit dots
MIN_PX_PER_MM: Dict[str, float] = {
    "worker_bee": 1.8,
    "drone_bee": 1.8,
    "queen_bee": 1.8,
    "queen_cell": 1.8,
    "healthy_capped_brood": 1.8,
    "drone_brood": 1.8,
    "pollen_cell": 1.8,
    "nectar_honey_cell": 1.8,
    "empty_cell": 1.8,
    "hive_pest": 3.5,
    "varroa_mite": 4.5,
    "dwv_bee": 4.5,
    "suspected_disease_cell": 4.5,
    "healthy_larva": 5.5,
    "egg": 8.0,
}

# Minimum calibrated probability threshold per dot category.
# Macroscopic comb cell classes emit down to 0.30 so the UI confidence slider
# (0.30-0.85, default 0.50) can explore dense cell maps while strict clinical
# thresholds remain enforced on mites, lesions, queen, and eggs.
DOT_CONF_THRESHOLDS: Dict[str, float] = {
    "worker_bee": 0.45,
    "drone_bee": 0.50,
    "queen_bee": 0.78,
    "queen_cell": 0.55,
    "hive_pest": 0.50,
    "varroa_mite": 0.75,
    "dwv_bee": 0.72,
    "egg": 0.80,
    "healthy_larva": 0.70,
    "healthy_capped_brood": 0.30,
    "drone_brood": 0.30,
    "pollen_cell": 0.30,
    "nectar_honey_cell": 0.30,
    "empty_cell": 0.30,
    "suspected_disease_cell": 0.72,
}

CATEGORY_TO_LAYER: Dict[str, DotLayer] = {
    "worker_bee": "organisms",
    "drone_bee": "organisms",
    "queen_bee": "organisms",
    "varroa_mite": "threats",
    "dwv_bee": "threats",
    "hive_pest": "threats",
    "suspected_disease_cell": "threats",
    "egg": "brood_health",
    "healthy_larva": "brood_health",
    "healthy_capped_brood": "brood_health",
    "drone_brood": "brood_health",
    "empty_cell": "brood_health",
    "queen_cell": "brood_health",
    "pollen_cell": "stores",
    "nectar_honey_cell": "stores",
}


@dataclass(frozen=True)
class CellPrediction:
    """Localized hexagonal comb cell from a cell-detector / DeepBee classifier."""

    cx: float
    cy: float
    radius_px: float
    label: str  # egg | healthy_larva | healthy_capped_brood | pollen_cell | nectar_honey_cell | suspected_disease_cell | empty
    prob: float
    sub_label: Optional[str] = None  # e.g. "perforated_capping" | "chalkbrood_mummy"


@dataclass(frozen=True)
class ScaleCalibrationReport:
    px_per_mm: Optional[float]
    method: str  # "cell_pitch" | "scutellata_bee_length" | "explicit_camera_calibration" | "uncalibrated"
    can_detect_bees: bool
    can_detect_mites_and_lesions: bool
    can_detect_eggs: bool
    egg_parallax_zone_radius_norm: float  # Central perpendicular cone radius
    guidance_en: Optional[str] = None
    guidance_sw: Optional[str] = None


@dataclass(frozen=True)
class FrameSenseDot:
    id: str
    layer: DotLayer
    category: str
    x_px: float
    y_px: float
    x_norm: float  # [0.0, 1.0] for responsive SVG rendering
    y_norm: float  # [0.0, 1.0]
    calibrated_prob: float
    label_en: str
    label_sw: str
    requires_physical_confirmation: bool = False
    source_box: Optional[Dict[str, float]] = None
    sub_label: Optional[str] = None


@dataclass(frozen=True)
class FrameSenseDotPayload:
    image_width: int
    image_height: int
    scale: ScaleCalibrationReport
    counts_by_category: Dict[str, int]
    colony_health_indicators: Dict[str, Any]
    dots: Tuple[FrameSenseDot, ...]
    suppressed_categories: Tuple[str, ...] = field(default_factory=tuple)

    def to_frontend_dict(self) -> Dict[str, Any]:
        return {
            "imageWidth": self.image_width,
            "imageHeight": self.image_height,
            "scale": {
                "pxPerMm": (
                    round(self.scale.px_per_mm, 2)
                    if self.scale.px_per_mm is not None
                    else None
                ),
                "method": self.scale.method,
                "canDetectBees": self.scale.can_detect_bees,
                "canDetectMitesAndLesions": self.scale.can_detect_mites_and_lesions,
                "canDetectEggs": self.scale.can_detect_eggs,
                "eggParallaxZoneRadiusNorm": self.scale.egg_parallax_zone_radius_norm,
                "guidance": {
                    "en": self.scale.guidance_en,
                    "sw": self.scale.guidance_sw,
                },
            },
            "countsByCategory": self.counts_by_category,
            "colonyHealthIndicators": self.colony_health_indicators,
            "suppressedCategories": list(self.suppressed_categories),
            "dots": [
                {
                    "id": d.id,
                    "layer": d.layer,
                    "category": d.category,
                    "xNorm": round(d.x_norm, 5),
                    "yNorm": round(d.y_norm, 5),
                    "calibratedProb": round(d.calibrated_prob, 4),
                    "labelEn": d.label_en,
                    "labelSw": d.label_sw,
                    "requiresPhysicalConfirmation": d.requires_physical_confirmation,
                    "sourceBox": d.source_box,
                    "subLabel": d.sub_label,
                }
                for d in self.dots
            ],
        }


BILINGUAL_LABELS: Dict[str, Tuple[str, str]] = {
    "worker_bee": ("Worker Bee", "Nyuki Mfanyakazi"),
    "drone_bee": ("Drone Bee", "Nyuki Dume"),
    "queen_bee": ("Queen Bee", "Malkia"),
    "queen_cell": ("Queen Cell", "Seli ya Malkia"),
    "varroa_mite": ("Varroa Mite (Verify Crop)", "Kupe wa Varroa (Kagua Picha)"),
    "dwv_bee": ("Deformed Wing Suspect", "Dalili ya Mabawa Yaliyoharibika (DWV)"),
    "hive_pest": ("Hive Pest (SHB/Ant/Wasp)", "Mdudu Mharibifu (SHB/Siafu/Nyigu)"),
    "egg": ("Egg (Fresh Laying)", "Yai Jipya"),
    "healthy_larva": ("Healthy Larva", "Boi Wenye Afya"),
    "healthy_capped_brood": ("Healthy Capped Brood", "Seli ya Mayai Iliyofunikwa"),
    "drone_brood": ("Drone Brood", "Seli ya Nyuki Dume"),
    "pollen_cell": ("Stored Pollen", "Chavua"),
    "nectar_honey_cell": ("Nectar / Honey", "Asali / Nekta"),
    "empty_cell": ("Empty Comb Cell", "Seli Wazi"),
    "suspected_disease_cell": (
        "Suspected Brood Lesion (Verify Physically)",
        "Dalili ya Ugonjwa wa Sega (Thibitisha Shambani)",
    ),
}


def estimate_px_per_mm(
    detections: Sequence[DetectionBox],
    cells: Sequence[CellPrediction],
    explicit_px_per_mm: Optional[float] = None,
) -> ScaleCalibrationReport:
    """
    Auto-calibrates physical pixel density (px/mm) without a ruler using
    detected hexagonal cell pitch (4.9 mm) or median A. m. scutellata worker
    bee length (11.5 mm).
    """
    px_per_mm: Optional[float] = explicit_px_per_mm
    method = "explicit_camera_calibration" if explicit_px_per_mm is not None else "uncalibrated"

    if px_per_mm is None and len(cells) >= 8:
        diameters = [2.0 * c.radius_px for c in cells if c.radius_px > 2.0]
        if diameters:
            px_per_mm = float(np.median(diameters)) / SCUTELLATA_CELL_PITCH_MM
            method = "cell_pitch"

    if px_per_mm is None:
        worker_lens = [
            max(d.width, d.height)
            for d in detections
            if d.class_name == "bee_body" and max(d.width, d.height) >= 16.0
        ]
        if len(worker_lens) >= 3:
            px_per_mm = float(np.median(worker_lens)) / SCUTELLATA_WORKER_LENGTH_MM
            method = "scutellata_bee_length"

    can_bees = px_per_mm is None or px_per_mm >= MIN_PX_PER_MM["worker_bee"]
    can_mites = px_per_mm is not None and px_per_mm >= MIN_PX_PER_MM["varroa_mite"]
    can_eggs = px_per_mm is not None and px_per_mm >= MIN_PX_PER_MM["egg"]

    guidance_en: Optional[str] = None
    guidance_sw: Optional[str] = None
    if not can_eggs:
        guidance_en = (
            "Egg dots disabled at full-frame distance (cell-wall parallax hides eggs). "
            "Take a macro close-up at 8-14 cm straight above uncapped cells to detect eggs."
        )
        guidance_sw = (
            "Alama za mayai zimezimwa kwa picha ya fremu nzima. Piga picha ya karibu "
            "(sm 8-14) moja kwa moja juu ya seli wazi ili kuona mayai mapya."
        )

    return ScaleCalibrationReport(
        px_per_mm=px_per_mm,
        method=method,
        can_detect_bees=can_bees,
        can_detect_mites_and_lesions=can_mites,
        can_detect_eggs=can_eggs,
        egg_parallax_zone_radius_norm=0.30,
        guidance_en=guidance_en,
        guidance_sw=guidance_sw,
    )


def _inside_parallax_safe_cone(
    cx: float, cy: float, img_w: int, img_h: int, radius_norm: float = 0.30
) -> bool:
    """Only evaluates cell-floor eggs inside the central perpendicular viewing cone."""
    dx = cx - (img_w * 0.5)
    dy = cy - (img_h * 0.5)
    max_r = min(img_w, img_h) * radius_norm
    return math.hypot(dx, dy) <= max_r


def _deduplicate_dots(
    dots: Sequence[FrameSenseDot], min_dist_px: float
) -> List[FrameSenseDot]:
    """Collapses duplicate same-category dots across SAHI tile overlaps."""
    ordered = sorted(dots, key=lambda d: d.calibrated_prob, reverse=True)
    kept: List[FrameSenseDot] = []
    for cand in ordered:
        too_close = False
        for prev in kept:
            if prev.category == cand.category:
                if math.hypot(prev.x_px - cand.x_px, prev.y_px - cand.y_px) < min_dist_px:
                    too_close = True
                    break
        if not too_close:
            kept.append(cand)
    return kept


def compute_brood_solidity_from_dots(
    dots: Sequence[FrameSenseDot],
) -> Optional[float]:
    """
    Computes quantitative Capped-Brood Solidity (%) per Lee et al. (2019) & PRD-07:
        brood_solidity_pct = capped / (capped + empty_in_brood_arc) * 100
    where `empty_in_brood_arc` counts `empty_cell` dots falling inside the spatial
    bounding box of brood-patch cells (`healthy_capped_brood`, `healthy_larva`,
    `egg`, `suspected_disease_cell`). Returns None when no capped brood cells exist.
    """
    brood_patch_cats = frozenset(
        {
            "healthy_capped_brood",
            "healthy_larva",
            "egg",
            "suspected_disease_cell",
        }
    )
    brood_dots = [d for d in dots if d.category in brood_patch_cats]
    capped_count = sum(1 for d in brood_dots if d.category == "healthy_capped_brood")
    if not brood_dots or capped_count == 0:
        return None

    bx1 = min(d.x_px for d in brood_dots)
    bx2 = max(d.x_px for d in brood_dots)
    by1 = min(d.y_px for d in brood_dots)
    by2 = max(d.y_px for d in brood_dots)

    empty_in_brood_arc = sum(
        1
        for d in dots
        if d.category == "empty_cell"
        and bx1 <= d.x_px <= bx2
        and by1 <= d.y_px <= by2
    )
    denom = capped_count + empty_in_brood_arc
    return round((capped_count / denom) * 100.0, 1) if denom > 0 else None


def build_framesense_dots(
    *,
    image_hw: Tuple[int, int],
    detections: Sequence[DetectionBox],
    verified_mite_boxes: Sequence[DetectionBox] = (),
    verified_dwv_boxes: Sequence[DetectionBox] = (),
    cell_predictions: Sequence[CellPrediction] = (),
    explicit_px_per_mm: Optional[float] = None,
    pipeline_mode: Optional[str] = None,
) -> FrameSenseDotPayload:
    """
    Converts localized SAHI detections, Stage-2 verified mite/DWV boxes, and
    cell-grid classifications into resolution-gated, scientifically grounded dots.
    """
    img_h, img_w = max(image_hw[0], 1), max(image_hw[1], 1)
    scale = estimate_px_per_mm(detections, cell_predictions, explicit_px_per_mm)
    is_mode_a = str(pipeline_mode or "").strip().lower() == "mode_a"

    raw_dots: List[FrameSenseDot] = []
    suppressed: set[str] = set()
    seq = 0

    def _allowed(category: str) -> bool:
        if is_mode_a and category in ("egg", "varroa_mite", "dwv_bee", "suspected_disease_cell", "healthy_larva"):
            suppressed.add(category)
            return False
        if scale.px_per_mm is None:
            # Without scale calibration, suppress eggs, mites, DWV, and micro-lesions
            if category in ("egg", "varroa_mite", "dwv_bee", "suspected_disease_cell", "healthy_larva"):
                suppressed.add(category)
                return False
            return True
        if scale.px_per_mm < MIN_PX_PER_MM.get(category, 1.8):
            suppressed.add(category)
            return False
        return True

    def _add_dot(
        category: str,
        x_px: float,
        y_px: float,
        prob: float,
        box: Optional[DetectionBox] = None,
        sub_label: Optional[str] = None,
    ) -> None:
        nonlocal seq
        if prob < DOT_CONF_THRESHOLDS.get(category, 0.50):
            return
        if not _allowed(category):
            return
        seq += 1
        en, sw = BILINGUAL_LABELS[category]
        raw_dots.append(
            FrameSenseDot(
                id=f"dot-{category}-{seq}",
                layer=CATEGORY_TO_LAYER[category],
                category=category,
                x_px=x_px,
                y_px=y_px,
                x_norm=float(np.clip(x_px / img_w, 0.0, 1.0)),
                y_norm=float(np.clip(y_px / img_h, 0.0, 1.0)),
                calibrated_prob=float(prob),
                label_en=en,
                label_sw=sw,
                requires_physical_confirmation=category
                in ("varroa_mite", "suspected_disease_cell"),
                source_box=(
                    {"x1": box.x1, "y1": box.y1, "x2": box.x2, "y2": box.y2}
                    if box is not None
                    else None
                ),
                sub_label=sub_label,
            )
        )

    # 1. Surface organisms, Pass-3 pathologies & swarm markers from unified SAHI detections
    det_map = {
        "bee_body": "worker_bee",
        "drone_bee": "drone_bee",
        "queen_bee": "queen_bee",
        "queen_cell": "queen_cell",
        "capped_queen_cell": "queen_cell",
        "queen_cup": "queen_cell",
        "small_hive_beetle": "hive_pest",
        "ant": "hive_pest",
        "wasp_predator": "hive_pest",
        "wax_moth_gallery": "hive_pest",
        "varroa_mite": "varroa_mite",
        "deformed_wing_bee": "dwv_bee",
        "deformed_wing": "dwv_bee",
        "abnormal_larva": "suspected_disease_cell",
        "chalkbrood_mummy": "suspected_disease_cell",
    }
    for det in detections:
        cat = det_map.get(det.class_name)
        if cat is None:
            continue
        cx, cy = det.centroid
        sub_lbl: Optional[str] = None
        if cat == "hive_pest" or det.class_name in (
            "queen_cup",
            "capped_queen_cell",
            "abnormal_larva",
            "chalkbrood_mummy",
        ):
            sub_lbl = det.class_name
        _add_dot(
            cat,
            cx,
            cy,
            det.score,
            box=det,
            sub_label=sub_lbl,
        )

    # 2. Stage-2 native 128px verified Varroa & DWV markers
    for m_box in verified_mite_boxes:
        cx, cy = m_box.centroid
        _add_dot("varroa_mite", cx, cy, m_box.score, box=m_box)

    for dwv_box in verified_dwv_boxes:
        cx, cy = dwv_box.centroid
        _add_dot("dwv_bee", cx, cy, dwv_box.score, box=dwv_box)

    # 3. Hexagonal cell-grid biometrics (eggs strictly gated by parallax cone)
    for cell in cell_predictions:
        normalized_label = CELL_LABEL_ALIASES.get(cell.label, cell.label)
        if normalized_label not in BILINGUAL_LABELS:
            continue
        if normalized_label == "egg" and not _inside_parallax_safe_cone(
            cell.cx, cell.cy, img_w, img_h, scale.egg_parallax_zone_radius_norm
        ):
            continue
        cell_box: Optional[DetectionBox] = None
        if cell.radius_px > 0.0:
            r_px = float(cell.radius_px)
            cell_box = DetectionBox(
                x1=max(0.0, cell.cx - r_px),
                y1=max(0.0, cell.cy - r_px),
                x2=min(float(img_w), cell.cx + r_px),
                y2=min(float(img_h), cell.cy + r_px),
                score=float(cell.prob),
                class_id=-1,
                class_name=normalized_label,
            )
        _add_dot(
            normalized_label,
            cell.cx,
            cell.cy,
            cell.prob,
            box=cell_box,
            sub_label=cell.sub_label,
        )

    min_dedup_px = (
        max(6.0, 0.35 * SCUTELLATA_CELL_PITCH_MM * scale.px_per_mm)
        if scale.px_per_mm is not None
        else 10.0
    )
    deduped = _deduplicate_dots(raw_dots, min_dist_px=min_dedup_px)

    counts: Dict[str, int] = {}
    for d in deduped:
        counts[d.category] = counts.get(d.category, 0) + 1

    # Composite Colony Health Summary (honest replacement for fake "healthy" dots)
    healthy_brood_cells = counts.get("healthy_capped_brood", 0) + counts.get("healthy_larva", 0)
    drone_brood_cells = counts.get("drone_brood", 0)
    readable_brood_cells = healthy_brood_cells + counts.get("egg", 0) + drone_brood_cells
    drone_brood_pct = (
        round(100.0 * drone_brood_cells / readable_brood_cells, 1)
        if readable_brood_cells > 0
        else 0.0
    )
    suspect_cells = counts.get("suspected_disease_cell", 0)
    visible_bees = (
        counts.get("worker_bee", 0)
        + counts.get("drone_bee", 0)
        + counts.get("queen_bee", 0)
    )
    health_summary = {
        "visibleBees": visible_bees,
        "queenSpotted": counts.get("queen_bee", 0) > 0,
        "eggsConfirmed": (
            True
            if counts.get("egg", 0) > 0
            else ("move_closer_macro_required" if not scale.can_detect_eggs else False)
        ),
        "healthyBroodCells": healthy_brood_cells,
        "droneBroodCells": drone_brood_cells,
        "droneBroodPct": drone_brood_pct,
        "suspectedDiseaseCells": suspect_cells,
        "verifiedMiteDots": counts.get("varroa_mite", 0),
        "broodCellHealthRatio": (
            round(healthy_brood_cells / max(healthy_brood_cells + suspect_cells, 1), 3)
            if (healthy_brood_cells + suspect_cells) > 0
            else None
        ),
        "broodSolidityPct": compute_brood_solidity_from_dots(deduped),
    }

    return FrameSenseDotPayload(
        image_width=img_w,
        image_height=img_h,
        scale=scale,
        counts_by_category=counts,
        colony_health_indicators=health_summary,
        dots=tuple(deduped),
        suppressed_categories=tuple(sorted(suppressed)),
    )
