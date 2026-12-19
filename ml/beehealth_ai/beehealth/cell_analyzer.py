"""
FrameSense Layer-2: Hexagonal Cell Detector & 7-Class Kenyan Comb Classifier
(FS-CELL-v3.0).

Implements:
1. Stage-1 Bee Occlusion Masking:
   - Imports Stage-1 bee_body, drone_bee, queen_bee, and queen_cell boxes,
     shrinks each box inward by 10%, and removes occluded cell candidates so
     bees walking across comb are never cropped as cells.
2. Stage 2A — SAHI Hexagonal Cell-Center Detection + Lattice Filtering:
   - Runs single-class `comb_cell` detection across 640x640 SAHI tiles (20%
     overlap, max_det=2000/tile).
   - Merges overlapping tiles via O(N) spatial-hash center-distance NMS
     (min_dist = 0.55 * median_diameter_px).
   - Filters false positives on wooden top-bars, fingers, and hive walls by
     requiring >= 2 neighboring cells within [0.75, 1.35] * median_pitch_px.
   - Auto-calibrates physical scale: px_per_mm = median_diameter_px / 4.9 mm
     (East African Apis mellifera scutellata worker cell pitch).
3. Stage 2B — 1.45x Context-Padded 64x64 Batched INT8 ONNX 7-Class Classifier:
   - Extracts square native patches of side 2.9 * radius_px resized to 64x64.
   - Runs mini-batches of 128 x [3, 64, 64] through mobilenetv3_small_100
     Static INT8 QDQ ONNX with per-class Temperature Scaling (T).
   - Enforces resolution-aware and central-60% egg-parallax probability masking
     aligned with `framesense_dots.py`.
   - Prioritizes centrally located cells when capping cell counts on Pi 4.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
import json
import math
from pathlib import Path
import time
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
import numpy as np

from ml.beehealth_ai.beehealth.framesense_dots import (
    CellPrediction,
    MIN_PX_PER_MM,
    SCUTELLATA_CELL_PITCH_MM,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    IMAGENET_MEAN,
    IMAGENET_STD,
    _resize_bilinear_rgb,
    build_edge_ort_session,
    decode_yolo11_output,
    generate_sahi_tiles,
    letterbox_image,
)


EPSILON = 1e-7

# Exact 7-Class FrameSense Cell Taxonomy (FS-CELL-v3.0)
CELL_CLASS_NAMES: Tuple[str, ...] = (
    "egg",
    "healthy_larva",
    "healthy_capped_brood",
    "pollen_cell",
    "nectar_honey_cell",
    "suspected_disease_cell",
    "empty",
)

CELL_CLASS_TO_IDX: Dict[str, int] = {
    name: idx for idx, name in enumerate(CELL_CLASS_NAMES)
}

# Canonical 8-Class Comb Cell Census Taxonomy (Pass 1)
PASS1_CELL_CENSUS_CLASSES: Tuple[str, ...] = (
    "capped_worker_brood",
    "open_larvae",
    "eggs",
    "drone_brood",
    "capped_honey",
    "nectar",
    "bee_bread_pollen",
    "empty_cell",
)

CELL_LABEL_NORMALIZATION: Dict[str, str] = {
    "empty": "empty_cell",
    "empty_cell": "empty_cell",
    "healthy_capped_brood": "capped_worker_brood",
    "capped_worker_brood": "capped_worker_brood",
    "healthy_larva": "open_larvae",
    "open_larvae": "open_larvae",
    "egg": "eggs",
    "eggs": "eggs",
    "drone_brood": "drone_brood",
    "pollen_cell": "bee_bread_pollen",
    "bee_bread_pollen": "bee_bread_pollen",
    "nectar_honey_cell": "capped_honey",
    "capped_honey": "capped_honey",
    "nectar": "nectar",
}


def normalize_cell_label(label: str, *, target: str = "pass1") -> str:
    """Keeps FS-CELL-v3.0 (`empty`) and Pass-1 8-class (`empty_cell`) consistent."""
    cleaned = str(label or "").strip().lower()
    if target == "fs_cell":
        rev = {
            "empty_cell": "empty",
            "capped_worker_brood": "healthy_capped_brood",
            "open_larvae": "healthy_larva",
            "eggs": "egg",
            "bee_bread_pollen": "pollen_cell",
            "capped_honey": "nectar_honey_cell",
            "nectar": "nectar_honey_cell",
        }
        return rev.get(cleaned, cleaned)
    return CELL_LABEL_NORMALIZATION.get(cleaned, cleaned)

# FS-CELL-v3.0 Auxiliary Clinical Sub-Label Taxonomy (synced with comb_cell_cls_v3.yaml)
CELL_SUB_LABEL_NAMES: Tuple[str, ...] = (
    "none",
    "single_centered_egg",
    "multiple_or_wall_eggs",
    "perforated_or_sunken_capping",
    "chalkbrood_mummy",
    "discolored_or_melted_larva",
    "sacbrood_pointed_head",
    "bald_brood_wax_moth_gallery",
)

# Stage-1 classes that physically occlude comb cells beneath them
OCCLUDING_STAGE1_CLASSES = frozenset(
    {"bee_body", "drone_bee", "queen_bee", "queen_cell", "capped_queen_cell"}
)


# ---------------------------------------------------------------------------
# Configuration & Internal Schemas
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class CellAnalyzerConfig:
    # Stage-1 Bee Occlusion Masking
    bee_box_shrink_ratio: float = 0.10  # Shrink width & height inward by 10%

    # Stage 2A: SAHI Hexagonal Cell-Center Detection
    sahi_tile_size: int = 640
    sahi_overlap_ratio: float = 0.20
    cell_det_input_hw: Tuple[int, int] = (640, 640)
    cell_det_conf_threshold: float = 0.35
    cell_det_nms_iou: float = 0.45
    max_det_per_tile: int = 2000

    # Spatial Center-Distance NMS & Hexagonal Lattice Consistency
    center_nms_diameter_ratio: float = 0.55  # min_dist = 0.55 * median_diam
    lattice_min_neighbors: int = 2
    lattice_pitch_min_ratio: float = 0.75  # Natural KTBH/Log transition lower bound
    lattice_pitch_max_ratio: float = 1.35  # Natural KTBH/Log transition upper bound
    min_cell_radius_px: float = 4.0

    # Stage 2B: Context-Padded 64x64 Batched 7-Class Classification
    crop_context_scale: float = 1.45  # Side = 1.45 * diameter = 2.9 * radius_px
    crop_size_px: int = 64
    batch_size: int = 128
    # Optional edge budget (e.g. 512 on Pi 4; None = classify all detected cells)
    max_cells_to_classify: Optional[int] = None
    egg_parallax_zone_radius_norm: float = 0.30
    min_center_luminance: float = 10.0  # FS-CELL-v3.0 Section 3 deep-shadow discard floor
    intra_op_threads: int = 4


@dataclass(frozen=True)
class RawCellCandidate:
    cx: float
    cy: float
    radius_px: float
    score: float


@dataclass(frozen=True)
class CellAnalysisReport:
    cells: Tuple[CellPrediction, ...]
    raw_tile_candidates: int
    after_center_nms: int
    after_bee_masking: int
    after_lattice_filter: int
    classified_count: int
    median_cell_diameter_px: Optional[float]
    calibrated_px_per_mm: Optional[float]
    tile_count: int
    latency_ms: float
    discarded_shadow_cells: int = 0
    counts_by_label: Dict[str, int] = field(default_factory=dict)
    brood_solidity_pct: Optional[float] = None
    drone_brood_pct: float = 0.0
    pass1_census_counts: Dict[str, int] = field(default_factory=dict)


# Injectable model hooks for unit testing, ONNX Runtime, TensorRT, or TFLite
CellTileDetectorFn = Callable[[np.ndarray], List[RawCellCandidate]]
CellBatchClassifierFn = Callable[
    [np.ndarray], Tuple[np.ndarray, Optional[List[Optional[str]]]]
]


# ---------------------------------------------------------------------------
# 1. Stage-1 Bee Occlusion Masking
# ---------------------------------------------------------------------------


def shrink_occluding_bee_boxes(
    bee_boxes: Sequence[DetectionBox],
    shrink_ratio: float = 0.10,
) -> List[Tuple[float, float, float, float]]:
    """
    Filters Stage-1 detections to comb-occluding classes and shrinks each box
    inward by `shrink_ratio` (5% per side -> 10% total width/height reduction)
    so adjacent unoccluded comb cells around bee legs remain eligible.
    """
    half_shrink = float(np.clip(shrink_ratio, 0.0, 0.5)) * 0.5
    shrunk: List[Tuple[float, float, float, float]] = []
    for box in bee_boxes:
        if box.class_name not in OCCLUDING_STAGE1_CLASSES:
            continue
        dx = box.width * half_shrink
        dy = box.height * half_shrink
        x1 = box.x1 + dx
        y1 = box.y1 + dy
        x2 = box.x2 - dx
        y2 = box.y2 - dy
        if x2 > x1 and y2 > y1:
            shrunk.append((x1, y1, x2, y2))
    return shrunk


def filter_bee_occluded_cells(
    candidates: Sequence[RawCellCandidate],
    shrunk_bee_boxes: Sequence[Tuple[float, float, float, float]],
) -> List[RawCellCandidate]:
    """
    Drops cell candidates whose center falls inside a shrunk Stage-1 bee box
    or where more than ~30% of the cell radius penetrates a bee box.
    """
    if not candidates or not shrunk_bee_boxes:
        return list(candidates)

    boxes = np.asarray(shrunk_bee_boxes, dtype=np.float32)  # [M, 4]
    kept: List[RawCellCandidate] = []
    for c in candidates:
        # Expand check slightly by 0.20 * radius_px (~30% circle overlap heuristic)
        margin = 0.20 * c.radius_px
        occluded = np.any(
            (c.cx >= boxes[:, 0] - margin)
            & (c.cx <= boxes[:, 2] + margin)
            & (c.cy >= boxes[:, 1] - margin)
            & (c.cy <= boxes[:, 3] + margin)
        )
        if not occluded:
            kept.append(c)
    return kept


# ---------------------------------------------------------------------------
# 2. O(N) Spatial-Hash Center-Distance NMS & Hexagonal Lattice Filter
# ---------------------------------------------------------------------------


def _build_spatial_grid(
    candidates: Sequence[RawCellCandidate], cell_step: float
) -> Dict[Tuple[int, int], List[int]]:
    inv_step = 1.0 / max(cell_step, 1.0)
    grid: Dict[Tuple[int, int], List[int]] = defaultdict(list)
    for idx, c in enumerate(candidates):
        gx = int(math.floor(c.cx * inv_step))
        gy = int(math.floor(c.cy * inv_step))
        grid[(gx, gy)].append(idx)
    return grid


def center_distance_nms(
    candidates: Sequence[RawCellCandidate],
    diameter_ratio: float = 0.55,
) -> Tuple[List[RawCellCandidate], Optional[float]]:
    """
    Merges duplicate SAHI tile cell detections using O(N) spatial-hash greedy
    suppression with `min_dist = diameter_ratio * median_diameter_px`.
    """
    if not candidates:
        return [], None

    diameters = np.array([2.0 * c.radius_px for c in candidates], dtype=np.float64)
    median_diam = float(np.median(diameters))
    min_dist = max(4.0, diameter_ratio * median_diam)
    min_dist_sq = min_dist * min_dist

    ordered = sorted(candidates, key=lambda c: c.score, reverse=True)
    kept: List[RawCellCandidate] = []
    kept_grid: Dict[Tuple[int, int], List[int]] = defaultdict(list)
    inv_step = 1.0 / min_dist

    for cand in ordered:
        gx = int(math.floor(cand.cx * inv_step))
        gy = int(math.floor(cand.cy * inv_step))
        duplicate = False
        for nx in (gx - 1, gx, gx + 1):
            for ny in (gy - 1, gy, gy + 1):
                for k_idx in kept_grid.get((nx, ny), ()):
                    prev = kept[k_idx]
                    dx = prev.cx - cand.cx
                    dy = prev.cy - cand.cy
                    if (dx * dx + dy * dy) < min_dist_sq:
                        duplicate = True
                        break
                if duplicate:
                    break
            if duplicate:
                break
        if not duplicate:
            kept_idx = len(kept)
            kept.append(cand)
            kept_grid[(gx, gy)].append(kept_idx)

    final_median = (
        float(np.median([2.0 * c.radius_px for c in kept])) if kept else median_diam
    )
    return kept, final_median


def filter_hexagonal_lattice_consistency(
    candidates: Sequence[RawCellCandidate],
    median_pitch_px: float,
    min_neighbors: int = 2,
    pitch_min_ratio: float = 0.75,
    pitch_max_ratio: float = 1.35,
) -> List[RawCellCandidate]:
    """
    Retains only cell centers supported by local hexagonal comb geometry
    (>= `min_neighbors` neighbors within [0.75, 1.35] * median_pitch_px).
    Rejects isolated false positives on wooden top-bars, gloves, or hive walls
    while accommodating irregular KTBH / Log comb transition cells.
    """
    if len(candidates) <= min_neighbors or median_pitch_px <= 0.0:
        return list(candidates)

    d_min = pitch_min_ratio * median_pitch_px
    d_max = pitch_max_ratio * median_pitch_px
    d_min_sq = d_min * d_min
    d_max_sq = d_max * d_max

    grid = _build_spatial_grid(candidates, cell_step=d_max)
    inv_step = 1.0 / max(d_max, 1.0)
    kept: List[RawCellCandidate] = []

    for idx, c in enumerate(candidates):
        gx = int(math.floor(c.cx * inv_step))
        gy = int(math.floor(c.cy * inv_step))
        neighbor_count = 0
        for nx in (gx - 1, gx, gx + 1):
            for ny in (gy - 1, gy, gy + 1):
                for other_idx in grid.get((nx, ny), ()):
                    if other_idx == idx:
                        continue
                    other = candidates[other_idx]
                    dx = other.cx - c.cx
                    dy = other.cy - c.cy
                    dist_sq = dx * dx + dy * dy
                    if d_min_sq <= dist_sq <= d_max_sq:
                        neighbor_count += 1
                        if neighbor_count >= min_neighbors:
                            break
                if neighbor_count >= min_neighbors:
                    break
            if neighbor_count >= min_neighbors:
                break

        if neighbor_count >= min_neighbors:
            kept.append(c)

    return kept


# ---------------------------------------------------------------------------
# 3. Context-Padded 64x64 Cell Cropper & ONNX Runtime Wrappers
# ---------------------------------------------------------------------------


def extract_context_cell_crop(
    comb_rgb: np.ndarray,
    cx: float,
    cy: float,
    radius_px: float,
    context_scale: float = 1.45,
    out_size: int = 64,
) -> np.ndarray:
    """
    Extracts a square native-resolution cell crop of side `2 * context_scale * radius_px`
    (2.9 * radius_px = 1.45x cell diameter) so surrounding wax rims and adjacent
    cell edges stay visible for sunken/perforated capping & specular-glare rejection.
    """
    img_h, img_w = comb_rgb.shape[:2]
    half_side = max(radius_px * context_scale, 6.0)

    x1 = int(math.floor(cx - half_side))
    y1 = int(math.floor(cy - half_side))
    x2 = int(math.ceil(cx + half_side))
    y2 = int(math.ceil(cy + half_side))

    crop_w = max(1, x2 - x1)
    crop_h = max(1, y2 - y1)

    # Edge-padded slice handles cells lying close to frame borders cleanly
    if x1 >= 0 and y1 >= 0 and x2 <= img_w and y2 <= img_h:
        patch = comb_rgb[y1:y2, x1:x2]
    else:
        patch = np.full((crop_h, crop_w, 3), 114, dtype=np.uint8)
        sx1, sy1 = max(0, x1), max(0, y1)
        sx2, sy2 = min(img_w, x2), min(img_h, y2)
        if sx2 > sx1 and sy2 > sy1:
            dx1, dy1 = sx1 - x1, sy1 - y1
            patch[dy1 : dy1 + (sy2 - sy1), dx1 : dx1 + (sx2 - sx1)] = comb_rgb[
                sy1:sy2, sx1:sx2
            ]

    return _resize_bilinear_rgb(patch, out_size, out_size)


def _softmax_batch(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    exps = np.exp(np.clip(shifted, -40.0, 0.0))
    return exps / (np.sum(exps, axis=1, keepdims=True) + EPSILON)


def wrap_onnx_cell_tile_detector(
    session: Any,
    input_hw: Tuple[int, int] = (640, 640),
    conf_threshold: float = 0.35,
    nms_iou: float = 0.45,
    max_det: int = 2000,
    min_radius_px: float = 4.0,
) -> CellTileDetectorFn:
    """Wraps a single-class `comb_cell` YOLO11n-P2 ONNX session for Stage 2A."""
    input_name = session.get_inputs()[0].name

    def _infer(tile_rgb: np.ndarray) -> List[RawCellCandidate]:
        lb, scale, pad_x, pad_y = letterbox_image(tile_rgb, input_hw)
        tensor = (lb.astype(np.float32) / 255.0).transpose(2, 0, 1)[None, ...]
        raw = session.run(None, {input_name: np.ascontiguousarray(tensor)})[0]
        boxes = decode_yolo11_output(
            raw,
            class_names=("comb_cell",),
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_hw=tile_rgb.shape[:2],
            conf_thresh=conf_threshold,
            nms_iou=nms_iou,
        )[:max_det]

        candidates: List[RawCellCandidate] = []
        for b in boxes:
            radius = 0.25 * (b.width + b.height)
            if radius >= min_radius_px:
                cx, cy = b.centroid
                candidates.append(
                    RawCellCandidate(cx=cx, cy=cy, radius_px=radius, score=b.score)
                )
        return candidates

    return _infer


def wrap_onnx_cell_batch_classifier(
    session: Any,
    temperature_scale: float | Sequence[float] = 1.0,
    sub_label_names: Optional[Sequence[str]] = None,
) -> CellBatchClassifierFn:
    """
    Wraps a Static INT8 QDQ `mobilenetv3_small_100` ONNX session accepting
    batched [N, 3, 64, 64] float32 ImageNet-normalized tensors and returning
    Temperature-Scaled 7-class probabilities (plus optional auxiliary sub-labels).
    """
    input_name = session.get_inputs()[0].name
    if isinstance(temperature_scale, (int, float)):
        t_val = float(temperature_scale)
        safe_t = t_val if math.isfinite(t_val) else 1.0
        temp_vec = np.full(
            (1, len(CELL_CLASS_NAMES)),
            max(safe_t, 0.05),
            dtype=np.float64,
        )
    else:
        arr = np.asarray(temperature_scale, dtype=np.float64).reshape(1, -1)
        arr = np.where(np.isfinite(arr), arr, 1.0)
        temp_vec = np.maximum(arr, 0.05)

    def _infer(
        batch_rgb_uint8: np.ndarray,
    ) -> Tuple[np.ndarray, Optional[List[Optional[str]]]]:
        # batch_rgb_uint8: [N, 64, 64, 3]
        nchw = (batch_rgb_uint8.astype(np.float32) / 255.0).transpose(0, 3, 1, 2)
        tensor = (nchw - IMAGENET_MEAN[None, :, :, :]) / IMAGENET_STD[None, :, :, :]
        outputs = session.run(None, {input_name: np.ascontiguousarray(tensor)})

        logits = np.asarray(outputs[0], dtype=np.float64)
        if logits.ndim == 1:
            logits = logits[None, :]
        probs = _softmax_batch(logits / temp_vec[:, : logits.shape[1]])

        sub_labels: Optional[List[Optional[str]]] = None
        if len(outputs) >= 2 and sub_label_names:
            sub_logits = np.asarray(outputs[1], dtype=np.float64)
            if sub_logits.ndim == 1:
                sub_logits = sub_logits[None, :]
            sub_ids = np.argmax(sub_logits, axis=1)
            sub_labels = [
                (
                    None
                    if sub_label_names[int(i)] == "none"
                    else sub_label_names[int(i)]
                )
                if int(i) < len(sub_label_names)
                else None
                for i in sub_ids
            ]
        return probs, sub_labels

    return _infer


# ---------------------------------------------------------------------------
# 4. Main Layer-2 CombCellAnalyzer (Wires Directly Into framesense_dots.py)
# ---------------------------------------------------------------------------


class CombCellAnalyzer:
    """
    End-to-end FrameSense Layer-2 comb analyzer:
      1. Runs SAHI Stage-2A hexagonal cell detection + center-distance NMS.
      2. Masks out Stage-1 bees (shrunk 10% inward).
      3. Enforces local hexagonal lattice neighbor consistency (>= 2 neighbors).
      4. Auto-calibrates px/mm from median cell pitch (4.9 mm A. m. scutellata).
      5. Batches 1.45x context-padded 64x64 cell crops through the 7-class INT8
         classifier with resolution-aware and egg-parallax probability masking.
      6. Emits `List[CellPrediction]` ready for `build_framesense_dots()`.
    """

    def __init__(
        self,
        cfg: Optional[CellAnalyzerConfig] = None,
        cell_tile_detector: Optional[CellTileDetectorFn] = None,
        cell_batch_classifier: Optional[CellBatchClassifierFn] = None,
        detector_onnx_path: Optional[str] = None,
        classifier_onnx_path: Optional[str] = None,
        classifier_temperature: float | Sequence[float] = 1.0,
        sub_label_names: Optional[Sequence[str]] = CELL_SUB_LABEL_NAMES,
    ) -> None:
        self.cfg = cfg or CellAnalyzerConfig()

        if cell_tile_detector is not None:
            self.cell_tile_detector: Optional[CellTileDetectorFn] = cell_tile_detector
        elif detector_onnx_path is not None:
            det_sess = build_edge_ort_session(
                detector_onnx_path, intra_op_threads=self.cfg.intra_op_threads
            )
            self.cell_tile_detector = wrap_onnx_cell_tile_detector(
                det_sess,
                input_hw=self.cfg.cell_det_input_hw,
                conf_threshold=self.cfg.cell_det_conf_threshold,
                nms_iou=self.cfg.cell_det_nms_iou,
                max_det=self.cfg.max_det_per_tile,
                min_radius_px=self.cfg.min_cell_radius_px,
            )
        else:
            self.cell_tile_detector = None

        if cell_batch_classifier is not None:
            self.cell_batch_classifier: Optional[CellBatchClassifierFn] = (
                cell_batch_classifier
            )
        elif classifier_onnx_path is not None:
            cls_sess = build_edge_ort_session(
                classifier_onnx_path, intra_op_threads=self.cfg.intra_op_threads
            )
            self.cell_batch_classifier = wrap_onnx_cell_batch_classifier(
                cls_sess,
                temperature_scale=classifier_temperature,
                sub_label_names=sub_label_names,
            )
        else:
            self.cell_batch_classifier = None

    @classmethod
    def from_weights_dir(
        cls,
        weights_dir: str | Path,
        cfg: Optional[CellAnalyzerConfig] = None,
        detector_filename: str = "comb_cell_det_v3.onnx",
        classifier_filename: str = "comb_cell_cls_v3.onnx",
    ) -> Optional["CombCellAnalyzer"]:
        """
        Loads Layer-2 ONNX weights from `weights_dir` (plus optional `.meta.json`
        calibrated per-class temperature vector). Returns None gracefully when
        either ONNX checkpoint is absent so callers never fabricate synthetic cells.
        """
        base = Path(weights_dir)
        det_path = base / detector_filename
        cls_path = base / classifier_filename
        if not det_path.is_file() or not cls_path.is_file():
            return None

        temp_scale: float | Sequence[float] = 1.0
        meta_path = cls_path.with_suffix(".meta.json")
        if meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                calib = meta.get("calibration") or {}
                t_vec = calib.get("temperature_vector")
                if isinstance(t_vec, list) and len(t_vec) == len(CELL_CLASS_NAMES):
                    parsed = [float(v) for v in t_vec]
                    if all(math.isfinite(v) and v > 0.0 for v in parsed):
                        temp_scale = parsed
            except (OSError, ValueError, TypeError):
                temp_scale = 1.0

        return cls(
            cfg=cfg,
            detector_onnx_path=str(det_path),
            classifier_onnx_path=str(cls_path),
            classifier_temperature=temp_scale,
            sub_label_names=CELL_SUB_LABEL_NAMES,
        )

    @staticmethod
    def _compute_drone_brood_pct(predictions: Sequence[CellPrediction]) -> float:
        brood_labels = frozenset(
            {
                "healthy_capped_brood",
                "capped_worker_brood",
                "healthy_larva",
                "open_larvae",
                "egg",
                "eggs",
                "drone_brood",
                "suspected_disease_cell",
            }
        )
        brood_total = sum(1 for c in predictions if c.label in brood_labels)
        if brood_total <= 0:
            return 0.0
        drone_count = sum(1 for c in predictions if c.label == "drone_brood")
        return round((drone_count / float(brood_total)) * 100.0, 1)

    @staticmethod
    def _compute_pass1_census_counts(predictions: Sequence[CellPrediction]) -> Dict[str, int]:
        census: Dict[str, int] = {name: 0 for name in PASS1_CELL_CENSUS_CLASSES}
        for c in predictions:
            canon = normalize_cell_label(c.label, target="pass1")
            if canon in census:
                census[canon] += 1
        return census

    @staticmethod
    def _compute_brood_solidity_pct(
        predictions: Sequence[CellPrediction],
    ) -> Optional[float]:
        """
        Quantitative Capped-Brood Solidity (%) per Lee et al. (2019) & PRD-07:
            capped / (capped + empty_in_brood_arc) * 100
        """
        brood_labels = frozenset(
            {"healthy_capped_brood", "healthy_larva", "egg", "suspected_disease_cell"}
        )
        brood_cells = [c for c in predictions if c.label in brood_labels]
        capped_count = sum(1 for c in brood_cells if c.label == "healthy_capped_brood")
        if not brood_cells or capped_count == 0:
            return None

        bx1 = min(c.cx for c in brood_cells)
        bx2 = max(c.cx for c in brood_cells)
        by1 = min(c.cy for c in brood_cells)
        by2 = max(c.cy for c in brood_cells)

        empty_in_brood_arc = sum(
            1
            for c in predictions
            if c.label in ("empty", "empty_cell")
            and bx1 <= c.cx <= bx2
            and by1 <= c.cy <= by2
        )
        denom = capped_count + empty_in_brood_arc
        return round((capped_count / denom) * 100.0, 1) if denom > 0 else None

    def _prioritize_central_cells(
        self,
        cells: Sequence[RawCellCandidate],
        img_w: int,
        img_h: int,
    ) -> List[RawCellCandidate]:
        """
        When capped for Pi 4 latency (e.g., max_cells_to_classify=512), sorts
        cells closest to the optical center first so the central 60% egg
        parallax cone is always evaluated completely.
        """
        limit = self.cfg.max_cells_to_classify
        if limit is None or len(cells) <= limit:
            return list(cells)
        cx0, cy0 = img_w * 0.5, img_h * 0.5
        ranked = sorted(
            cells,
            key=lambda c: (c.cx - cx0) ** 2 + (c.cy - cy0) ** 2,
        )
        return ranked[:limit]

    @staticmethod
    def _center_floor_luminance(crop_rgb: np.ndarray) -> float:
        """Mean Rec.601 grayscale luminance inside the central 40% cell-floor ROI."""
        h, w = crop_rgb.shape[:2]
        y0, y1 = int(h * 0.30), max(int(h * 0.70), int(h * 0.30) + 1)
        x0, x1 = int(w * 0.30), max(int(w * 0.70), int(w * 0.30) + 1)
        core = crop_rgb[y0:y1, x0:x1].astype(np.float32)
        lum = 0.299 * core[..., 0] + 0.587 * core[..., 1] + 0.114 * core[..., 2]
        return float(np.mean(lum))

    def _apply_resolution_and_parallax_mask(
        self,
        probs_row: np.ndarray,
        cx: float,
        cy: float,
        img_w: int,
        img_h: int,
        px_per_mm: Optional[float],
    ) -> Tuple[str, float]:
        """
        Applies FS-CELL-v3.0 resolution & egg-parallax masking before emitting
        CellPrediction so low-resolution, uncalibrated, or off-axis angled cells
        never emit false egg, larva, or lesion labels.
        """
        masked = probs_row.astype(np.float64).copy()
        cone_r = min(img_w, img_h) * self.cfg.egg_parallax_zone_radius_norm
        inside_cone = math.hypot(cx - img_w * 0.5, cy - img_h * 0.5) <= cone_r

        # Egg gate: requires >= 8.0 px/mm AND inside central 60% perpendicular cone.
        # Redistribute clamped egg mass to `empty` so unrelated classes never get inflated.
        egg_idx = CELL_CLASS_TO_IDX["egg"]
        empty_idx = CELL_CLASS_TO_IDX["empty"]
        if (
            px_per_mm is None
            or px_per_mm < MIN_PX_PER_MM["egg"]
            or not inside_cone
        ):
            masked[empty_idx] += masked[egg_idx]
            masked[egg_idx] = 0.0

        # Young larva gate: requires calibrated >= 5.5 px/mm
        if px_per_mm is None or px_per_mm < MIN_PX_PER_MM["healthy_larva"]:
            masked[CELL_CLASS_TO_IDX["healthy_larva"]] = 0.0

        # Suspected disease lesion gate: requires calibrated >= 4.5 px/mm
        if px_per_mm is None or px_per_mm < MIN_PX_PER_MM["suspected_disease_cell"]:
            masked[CELL_CLASS_TO_IDX["suspected_disease_cell"]] = 0.0

        total = float(np.sum(masked))
        if total <= EPSILON:
            return "empty", 0.0

        masked /= total
        best_idx = int(np.argmax(masked))
        return CELL_CLASS_NAMES[best_idx], float(masked[best_idx])

    def analyze(
        self,
        comb_rgb: np.ndarray,
        bee_boxes: Sequence[DetectionBox] = (),
        explicit_px_per_mm: Optional[float] = None,
    ) -> CellAnalysisReport:
        """Executes full Layer-2 Stage 2A + Stage 2B analysis with diagnostics."""
        t0 = time.perf_counter()
        if comb_rgb.ndim != 3 or comb_rgb.shape[0] < 16 or comb_rgb.shape[1] < 16:
            return CellAnalysisReport(
                cells=(),
                raw_tile_candidates=0,
                after_center_nms=0,
                after_bee_masking=0,
                after_lattice_filter=0,
                classified_count=0,
                median_cell_diameter_px=None,
                calibrated_px_per_mm=explicit_px_per_mm,
                tile_count=0,
                latency_ms=0.0,
            )

        img_h, img_w = int(comb_rgb.shape[0]), int(comb_rgb.shape[1])

        if self.cell_tile_detector is None:
            return CellAnalysisReport(
                cells=(),
                raw_tile_candidates=0,
                after_center_nms=0,
                after_bee_masking=0,
                after_lattice_filter=0,
                classified_count=0,
                median_cell_diameter_px=None,
                calibrated_px_per_mm=explicit_px_per_mm,
                tile_count=0,
                latency_ms=(time.perf_counter() - t0) * 1000.0,
            )

        # ------------------------------------------------------------------
        # Stage 2A: SAHI Tiled Cell-Center Detection
        # ------------------------------------------------------------------
        tiles = generate_sahi_tiles(
            img_h,
            img_w,
            tile_size=self.cfg.sahi_tile_size,
            overlap_ratio=self.cfg.sahi_overlap_ratio,
        )
        raw_candidates: List[RawCellCandidate] = []
        for x1, y1, x2, y2 in tiles:
            tile_img = comb_rgb[y1:y2, x1:x2]
            for cand in self.cell_tile_detector(tile_img):
                if cand.score < self.cfg.cell_det_conf_threshold:
                    continue
                if cand.radius_px < self.cfg.min_cell_radius_px:
                    continue
                raw_candidates.append(
                    RawCellCandidate(
                        cx=cand.cx + x1,
                        cy=cand.cy + y1,
                        radius_px=cand.radius_px,
                        score=cand.score,
                    )
                )

        # Center-distance NMS across SAHI tile overlap strips
        merged_cells, median_diam_px = center_distance_nms(
            raw_candidates, diameter_ratio=self.cfg.center_nms_diameter_ratio
        )

        # Stage-1 Bee Occlusion Masking (boxes shrunk 10% inward)
        shrunk_bees = shrink_occluding_bee_boxes(
            bee_boxes, shrink_ratio=self.cfg.bee_box_shrink_ratio
        )
        unoccluded_cells = filter_bee_occluded_cells(merged_cells, shrunk_bees)

        # Local Hexagonal Lattice Consistency Filter (>= 2 neighbors in [0.75, 1.35] * pitch)
        if median_diam_px is not None and len(unoccluded_cells) > self.cfg.lattice_min_neighbors:
            lattice_cells = filter_hexagonal_lattice_consistency(
                unoccluded_cells,
                median_pitch_px=median_diam_px,
                min_neighbors=self.cfg.lattice_min_neighbors,
                pitch_min_ratio=self.cfg.lattice_pitch_min_ratio,
                pitch_max_ratio=self.cfg.lattice_pitch_max_ratio,
            )
        else:
            lattice_cells = unoccluded_cells

        final_median_diam = (
            float(np.median([2.0 * c.radius_px for c in lattice_cells]))
            if lattice_cells
            else median_diam_px
        )
        px_per_mm = (
            explicit_px_per_mm
            if explicit_px_per_mm is not None
            else (
                final_median_diam / SCUTELLATA_CELL_PITCH_MM
                if (final_median_diam is not None and len(lattice_cells) >= 8)
                else None
            )
        )

        # ------------------------------------------------------------------
        # Stage 2B: Context-Padded 64x64 Batched 7-Class Classification
        # ------------------------------------------------------------------
        selected_cells = self._prioritize_central_cells(lattice_cells, img_w, img_h)
        predictions: List[CellPrediction] = []
        counts: Dict[str, int] = {}
        discarded_shadow_cells = 0

        if self.cell_batch_classifier is not None and selected_cells:
            # Extract context-padded crops and discard deep-shadow unreadable floors
            # (luminance < 10) before classification so dark cells never learn false `empty`
            readable_cells: List[RawCellCandidate] = []
            readable_crops: List[np.ndarray] = []
            for cand in selected_cells:
                crop = extract_context_cell_crop(
                    comb_rgb,
                    cand.cx,
                    cand.cy,
                    cand.radius_px,
                    context_scale=self.cfg.crop_context_scale,
                    out_size=self.cfg.crop_size_px,
                )
                if self._center_floor_luminance(crop) < self.cfg.min_center_luminance:
                    discarded_shadow_cells += 1
                    continue
                readable_cells.append(cand)
                readable_crops.append(crop)

            bs = max(1, self.cfg.batch_size)
            for start in range(0, len(readable_cells), bs):
                chunk = readable_cells[start : start + bs]
                crops = np.stack(readable_crops[start : start + bs], axis=0)
                probs_batch, sub_labels = self.cell_batch_classifier(crops)
                for idx, cand in enumerate(chunk):
                    label, prob = self._apply_resolution_and_parallax_mask(
                        probs_row=probs_batch[idx],
                        cx=cand.cx,
                        cy=cand.cy,
                        img_w=img_w,
                        img_h=img_h,
                        px_per_mm=px_per_mm,
                    )
                    sub_lbl = (
                        sub_labels[idx]
                        if (sub_labels is not None and idx < len(sub_labels))
                        else None
                    )
                    # Only attach clinical sub-labels to egg or suspected_disease_cell
                    if label not in ("egg", "suspected_disease_cell"):
                        sub_lbl = None

                    predictions.append(
                        CellPrediction(
                            cx=cand.cx,
                            cy=cand.cy,
                            radius_px=cand.radius_px,
                            label=label,
                            prob=prob,
                            sub_label=sub_lbl,
                        )
                    )
                    counts[label] = counts.get(label, 0) + 1

        latency_ms = (time.perf_counter() - t0) * 1000.0
        brood_solidity = self._compute_brood_solidity_pct(predictions)
        drone_brood_pct = self._compute_drone_brood_pct(predictions)
        pass1_census = self._compute_pass1_census_counts(predictions)
        return CellAnalysisReport(
            cells=tuple(predictions),
            raw_tile_candidates=len(raw_candidates),
            after_center_nms=len(merged_cells),
            after_bee_masking=len(unoccluded_cells),
            after_lattice_filter=len(lattice_cells),
            classified_count=len(predictions),
            median_cell_diameter_px=final_median_diam,
            calibrated_px_per_mm=px_per_mm,
            tile_count=len(tiles),
            latency_ms=latency_ms,
            discarded_shadow_cells=discarded_shadow_cells,
            counts_by_label=counts,
            brood_solidity_pct=brood_solidity,
            drone_brood_pct=drone_brood_pct,
            pass1_census_counts=pass1_census,
        )

    def predict_cells(
        self,
        comb_rgb: np.ndarray,
        bee_boxes: Sequence[DetectionBox] = (),
        explicit_px_per_mm: Optional[float] = None,
    ) -> List[CellPrediction]:
        """Convenience adapter returning `List[CellPrediction]` for `framesense_dots.py`."""
        return list(
            self.analyze(
                comb_rgb,
                bee_boxes=bee_boxes,
                explicit_px_per_mm=explicit_px_per_mm,
            ).cells
        )

    def __call__(
        self,
        comb_rgb: np.ndarray,
        bee_boxes: Sequence[DetectionBox] = (),
    ) -> List[CellPrediction]:
        """
        Allows direct mounting onto `svc.edge_runner.cell_predictor = analyzer`
        inside `backend/app/routers/beeyield_ai.py`.
        """
        return self.predict_cells(comb_rgb, bee_boxes=bee_boxes)


# ---------------------------------------------------------------------------
# Self-Test Verification (Run: python -m ml.beehealth_ai.beehealth.cell_analyzer)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    from ml.beehealth_ai.beehealth.framesense_dots import build_framesense_dots

    rng = np.random.default_rng(19)
    # 1000x1000 macro Kenyan comb (pitch=49 px -> 49/4.9 = 10.0 px/mm)
    comb_img = rng.integers(55, 165, size=(1000, 1000, 3), dtype=np.uint8)

    # Synthesize a hexagonal grid of cells + 2 isolated top-bar false positives
    pitch = 49.0
    row_step = pitch * math.sqrt(3.0) / 2.0
    true_centers: List[Tuple[float, float]] = []
    for r_idx in range(10):
        cy = 240.0 + r_idx * row_step
        x_off = (pitch * 0.5) if (r_idx % 2 == 1) else 0.0
        for c_idx in range(10):
            cx = 240.0 + x_off + c_idx * pitch
            true_centers.append((cx, cy))

    # Stamp a distinct blue signature on one central cell (egg) and red on one cell (disease)
    egg_cell = true_centers[44]
    comb_img[int(egg_cell[1]) - 8 : int(egg_cell[1]) + 8, int(egg_cell[0]) - 8 : int(egg_cell[0]) + 8, 2] = 250
    lesion_cell = true_centers[46]
    comb_img[int(lesion_cell[1]) - 8 : int(lesion_cell[1]) + 8, int(lesion_cell[0]) - 8 : int(lesion_cell[0]) + 8, 0] = 250

    # Place one Stage-1 worker bee occluding ~4 cells in the top-left of the grid
    bee_boxes = [DetectionBox(215.0, 215.0, 335.0, 325.0, 0.93, 0, "bee_body")]

    # Tile-aware mock detector matching SAHI tile coordinates via global coordinates
    tiles = generate_sahi_tiles(1000, 1000, tile_size=640, overlap_ratio=0.20)
    tile_cursor = {"i": 0}

    def sahi_mock_detector(_tile_rgb: np.ndarray) -> List[RawCellCandidate]:
        x1, y1, x2, y2 = tiles[tile_cursor["i"]]
        tile_cursor["i"] += 1
        out: List[RawCellCandidate] = []
        for cx, cy in true_centers:
            if x1 <= cx < x2 and y1 <= cy < y2:
                out.append(RawCellCandidate(cx=cx - x1, cy=cy - y1, radius_px=24.5, score=0.92))
        # Inject 2 isolated wooden top-bar false positives in tile 0 (should be filtered by lattice)
        if x1 == 0 and y1 == 0:
            out.append(RawCellCandidate(cx=35.0, cy=35.0, radius_px=24.5, score=0.88))
            out.append(RawCellCandidate(cx=580.0, cy=30.0, radius_px=24.5, score=0.86))
        return out

    def mock_batch_classifier(
        batch_uint8: np.ndarray,
    ) -> Tuple[np.ndarray, Optional[List[Optional[str]]]]:
        n = batch_uint8.shape[0]
        probs = np.full((n, len(CELL_CLASS_NAMES)), 0.02, dtype=np.float64)
        sub_labels: List[Optional[str]] = [None] * n
        for i in range(n):
            crop = batch_uint8[i]
            center = crop[24:40, 24:40]
            if float(np.mean(center[:, :, 2])) > 210.0:
                probs[i, CELL_CLASS_TO_IDX["egg"]] = 0.88
                sub_labels[i] = "single_centered_egg"
            elif float(np.mean(center[:, :, 0])) > 210.0:
                probs[i, CELL_CLASS_TO_IDX["suspected_disease_cell"]] = 0.88
                sub_labels[i] = "perforated_or_sunken_capping"
            else:
                probs[i, CELL_CLASS_TO_IDX["healthy_capped_brood"]] = 0.88
        probs /= np.sum(probs, axis=1, keepdims=True)
        return probs, sub_labels

    analyzer = CombCellAnalyzer(
        cell_tile_detector=sahi_mock_detector,
        cell_batch_classifier=mock_batch_classifier,
    )
    report = analyzer.analyze(comb_img, bee_boxes=bee_boxes)
    fs_dots = build_framesense_dots(
        image_hw=(1000, 1000),
        detections=bee_boxes,
        cell_predictions=report.cells,
    )

    print(
        f"[Layer-2 Cell Analyzer] raw={report.raw_tile_candidates} "
        f"nms={report.after_center_nms} unoccluded={report.after_bee_masking} "
        f"lattice={report.after_lattice_filter} px/mm={report.calibrated_px_per_mm:.1f} "
        f"counts={report.counts_by_label} ({report.latency_ms:.1f} ms)"
    )
    print(
        f"[FrameSense Dots]       scale={fs_dots.scale.method}@{fs_dots.scale.px_per_mm:.1f}px/mm "
        f"counts={fs_dots.counts_by_category} health={fs_dots.colony_health_indicators}"
    )
