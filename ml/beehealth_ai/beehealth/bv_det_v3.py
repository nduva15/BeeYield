"""
PRD-02: BeeVision Small-Object Detection, Tracking & Brood Biometrics (BV-DET-v3.0)
===================================================================================
Implements:
  - Mode A: Two-Stage Entrance Cascade (top-K sharp 128x128 bee cropper) +
    ByteTrack-lite IoU tracker + Temporal Infestation Level Estimator (ILE)
    reporting standardized phoretic mites per 100 tracked bees, forager flux
    (in/out per min), pollen-return ratio (%), and entrance turbulence index.
  - Mode B: Capped-Brood Solidity Segmentation metrics (Lee et al. 2019) +
    scientifically accurate Colony & Comb Stress Advisory (<75% solidity) that
    never issues an automatic "requeen now" directive without acoustic + thermal
    corroboration.
  - Multi-Label Sigmoid Pathology Head utilities: calibrated independent binary
    sigmoids across 8 conditions (focal loss + fold-isolated positive weights),
    removing standalone `missing_queen`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image

from .constants import (
    CLINICAL_GOVERNANCE_DISCLOSURE,
    MULTILABEL_DISPLAY_NAMES,
    MULTILABEL_FIELD_ACTIONS,
    MULTILABEL_PATHOLOGY_CLASSES,
)


# ---------------------------------------------------------------------------
# Multi-Label Sigmoid Pathology Head (Focal Loss + Fold-Isolated Pos Weights)
# ---------------------------------------------------------------------------

def compute_fold_isolated_pos_weights(
    y_train: np.ndarray,
    max_weight: float = 15.0,
) -> np.ndarray:
    """
    Compute fold-isolated positive class weights (neg / pos) strictly on training
    fold labels to handle rare co-occurring stressors without leakage.
    """
    y = np.asarray(y_train, dtype=np.float64)
    if y.ndim != 2:
        raise ValueError(f"Expected 2D binary label matrix (N, C), got shape {y.shape}")
    pos = np.sum(y > 0.5, axis=0)
    neg = y.shape[0] - pos
    weights = np.where(pos > 0, neg / np.maximum(pos, 1.0), 1.0)
    return np.clip(weights, 1.0, max_weight).astype(np.float32)


def binary_focal_loss_numpy(
    logits: np.ndarray,
    targets: np.ndarray,
    pos_weights: Optional[np.ndarray] = None,
    gamma: float = 2.0,
) -> float:
    """Numerically stable multi-label sigmoid focal loss with optional positive weights."""
    x = np.asarray(logits, dtype=np.float64)
    y = np.asarray(targets, dtype=np.float64)
    probs = 1.0 / (1.0 + np.exp(-np.clip(x, -40.0, 40.0)))
    pt = np.where(y > 0.5, probs, 1.0 - probs)
    bce = np.maximum(x, 0.0) - x * y + np.log1p(np.exp(-np.abs(x)))
    focal_weight = (1.0 - pt) ** gamma
    if pos_weights is not None:
        pw = np.asarray(pos_weights, dtype=np.float64)
        alpha = np.where(y > 0.5, pw, 1.0)
        loss = alpha * focal_weight * bce
    else:
        loss = focal_weight * bce
    return float(np.mean(loss))


def score_multilabel_sigmoids(
    logits: Sequence[float],
    temperatures: Optional[Sequence[float]] = None,
    thresholds: Optional[Dict[str, float]] = None,
    classes: Sequence[str] = MULTILABEL_PATHOLOGY_CLASSES,
) -> Dict[str, Any]:
    """
    Convert 8 independent logits into calibrated binary sigmoid probabilities.
    Supports co-occurring stressors (e.g., Varroa + SHB + ants simultaneously)
    and never emits standalone `missing_queen`.
    """
    raw = np.asarray(logits, dtype=np.float64)
    if len(raw) != len(classes):
        raise ValueError(f"Expected {len(classes)} logits, got {len(raw)}")
    temps = np.asarray(temperatures if temperatures is not None else np.ones_like(raw), dtype=np.float64)
    temps = np.maximum(temps, 0.1)
    scaled = np.clip(raw / temps, -40.0, 40.0)
    probs = 1.0 / (1.0 + np.exp(-scaled))

    th_map = thresholds or {}
    prob_dict: Dict[str, float] = {}
    active_conditions: List[Dict[str, Any]] = []
    for cls_name, p in zip(classes, probs):
        pf = round(float(p), 4)
        prob_dict[cls_name] = pf
        th = float(th_map.get(cls_name, 0.50))
        if pf >= th:
            active_conditions.append(
                {
                    "condition": cls_name,
                    "display_name": MULTILABEL_DISPLAY_NAMES.get(cls_name, cls_name),
                    "probability": pf,
                    "threshold": th,
                    "recommended_action": MULTILABEL_FIELD_ACTIONS.get(cls_name, "Inspect colony physically."),
                }
            )
    active_conditions.sort(key=lambda item: item["probability"], reverse=True)
    return {
        "model_spec": "BV-DET-v3.0",
        "probabilities": prob_dict,
        "active_conditions": active_conditions,
        "coinfection_detected": len(active_conditions) >= 2,
        "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }


# ---------------------------------------------------------------------------
# Mode A: Top-K Sharp 128x128 Bee Cropper + ByteTrack-lite + Temporal ILE
# ---------------------------------------------------------------------------

def _tenengrad_sharpness_gray(arr: np.ndarray) -> float:
    if arr.shape[0] < 3 or arr.shape[1] < 3:
        return 0.0
    gx = arr[1:-1, 2:] - arr[1:-1, :-2]
    gy = arr[2:, 1:-1] - arr[:-2, 1:-1]
    return float(np.mean(gx * gx + gy * gy))


def _box_iou(a: Sequence[float], b: Sequence[float]) -> float:
    x1 = max(float(a[0]), float(b[0]))
    y1 = max(float(a[1]), float(b[1]))
    x2 = min(float(a[2]), float(b[2]))
    y2 = min(float(a[3]), float(b[3]))
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, float(a[2]) - float(a[0])) * max(0.0, float(a[3]) - float(a[1]))
    area_b = max(0.0, float(b[2]) - float(b[0])) * max(0.0, float(b[3]) - float(b[1]))
    return inter / max(area_a + area_b - inter, 1e-9)


def crop_top_k_sharp_bees(
    image: Image.Image,
    bee_boxes_xyxy: Sequence[Sequence[float]],
    top_k: int = 8,
    crop_size: int = 128,
    max_occlusion_iou: float = 0.45,
) -> List[Dict[str, Any]]:
    """
    PRD-02 Mode A Stage 2 Micro-Inspection Cropper:
    Filters heavily occluded bee boxes, ranks remaining crops by Tenengrad
    sharpness, and returns the top-K native-resolution crops resized to 128x128.
    """
    rgb = image.convert("RGB")
    w, h = rgb.size
    boxes = [list(map(float, b[:4])) for b in bee_boxes_xyxy]

    candidates: List[Dict[str, Any]] = []
    for idx, box in enumerate(boxes):
        # Occlusion check against neighboring bee detections
        occluded = any(
            j != idx and _box_iou(box, other) > max_occlusion_iou
            for j, other in enumerate(boxes)
        )
        if occluded:
            continue
        x1 = max(0, int(round(box[0])))
        y1 = max(0, int(round(box[1])))
        x2 = min(w, int(round(box[2])))
        y2 = min(h, int(round(box[3])))
        if x2 - x1 < 8 or y2 - y1 < 8:
            continue
        crop = rgb.crop((x1, y1, x2, y2))
        gray = np.asarray(crop.convert("L"), dtype=np.float32)
        sharpness = _tenengrad_sharpness_gray(gray)
        resized = crop.resize((crop_size, crop_size), Image.Resampling.BILINEAR)
        candidates.append(
            {
                "det_index": idx,
                "box_xyxy": [x1, y1, x2, y2],
                "sharpness": round(sharpness, 2),
                "crop": resized,
            }
        )

    candidates.sort(key=lambda item: item["sharpness"], reverse=True)
    return candidates[: max(1, top_k)]


@dataclass
class TrackDetection:
    box_xyxy: List[float]
    cls: str = "bee_body"
    conf: float = 0.9
    varroa_prob: float = 0.0
    dwv_prob: float = 0.0
    has_pollen: bool = False


@dataclass
class _ActiveTrack:
    track_id: int
    box_xyxy: List[float]
    first_cy: float
    last_cy: float
    velocities: List[float] = field(default_factory=list)
    varroa_votes: List[bool] = field(default_factory=list)
    dwv_votes: List[bool] = field(default_factory=list)
    pollen_votes: List[bool] = field(default_factory=list)
    missed_frames: int = 0


class TemporalILETracker:
    """
    PRD-02 Mode A: ByteTrack-lite IoU tracker + Temporal Infestation Level Estimator (ILE).
    Tracks unique bee IDs across 5-second bursts (5-10 FPS) so each bee is scored
    via majority vote across its track rather than double-counted across frames.
    """

    def __init__(
        self,
        iou_threshold: float = 0.30,
        max_missed_frames: int = 3,
        varroa_threshold: float = 0.50,
        dwv_threshold: float = 0.50,
        entrance_line_y: Optional[float] = None,
    ):
        self.iou_threshold = iou_threshold
        self.max_missed_frames = max_missed_frames
        self.varroa_threshold = varroa_threshold
        self.dwv_threshold = dwv_threshold
        self.entrance_line_y = entrance_line_y
        self._next_id = 1
        self._active: Dict[int, _ActiveTrack] = {}
        self._all_tracks: Dict[int, _ActiveTrack] = {}
        self._frame_count = 0
        self._predator_hits = 0

    def update(self, detections: Sequence[TrackDetection]) -> List[int]:
        """Ingest one frame of Stage 1 + Stage 2 detections and return assigned track IDs."""
        self._frame_count += 1
        bee_dets: List[TrackDetection] = []
        for d in detections:
            if d.cls in ("wasp_predator", "ant", "small_hive_beetle"):
                self._predator_hits += 1
            else:
                bee_dets.append(d)

        assigned_ids: List[int] = []
        matched_track_ids = set()

        for det in bee_dets:
            cy = 0.5 * (det.box_xyxy[1] + det.box_xyxy[3])
            best_tid: Optional[int] = None
            best_iou = self.iou_threshold
            for tid, tr in self._active.items():
                if tid in matched_track_ids:
                    continue
                iou = _box_iou(det.box_xyxy, tr.box_xyxy)
                if iou >= best_iou:
                    best_iou = iou
                    best_tid = tid

            if best_tid is not None:
                tr = self._active[best_tid]
                dy = cy - tr.last_cy
                tr.velocities.append(dy)
                tr.box_xyxy = list(det.box_xyxy)
                tr.last_cy = cy
                tr.missed_frames = 0
                tr.varroa_votes.append(det.varroa_prob >= self.varroa_threshold)
                tr.dwv_votes.append(det.dwv_prob >= self.dwv_threshold)
                tr.pollen_votes.append(bool(det.has_pollen))
                matched_track_ids.add(best_tid)
                assigned_ids.append(best_tid)
            else:
                tid = self._next_id
                self._next_id += 1
                tr = _ActiveTrack(
                    track_id=tid,
                    box_xyxy=list(det.box_xyxy),
                    first_cy=cy,
                    last_cy=cy,
                    varroa_votes=[det.varroa_prob >= self.varroa_threshold],
                    dwv_votes=[det.dwv_prob >= self.dwv_threshold],
                    pollen_votes=[bool(det.has_pollen)],
                )
                self._active[tid] = tr
                self._all_tracks[tid] = tr
                matched_track_ids.add(tid)
                assigned_ids.append(tid)

        # Age unmatched tracks
        for tid in list(self._active.keys()):
            if tid not in matched_track_ids:
                self._active[tid].missed_frames += 1
                if self._active[tid].missed_frames > self.max_missed_frames:
                    del self._active[tid]

        return assigned_ids

    def summarize(self, burst_duration_sec: float = 5.0) -> Dict[str, Any]:
        """Compute standardized ILE and entrance traffic metrics over the burst."""
        tracks = list(self._all_tracks.values())
        n_unique = len(tracks)
        if n_unique == 0:
            return {
                "unique_tracked_bees": 0,
                "varroa_positive_bees": 0,
                "dwv_positive_bees": 0,
                "mites_per_100_tracked_bees": 0.0,
                "forager_in_per_min": 0.0,
                "forager_out_per_min": 0.0,
                "forager_flux_per_min": 0.0,
                "pollen_return_ratio_pct": 0.0,
                "entrance_turbulence_index": 0.0,
                "predator_detections": self._predator_hits,
                "frames_processed": self._frame_count,
            }

        varroa_bees = sum(1 for tr in tracks if sum(tr.varroa_votes) > len(tr.varroa_votes) / 2.0)
        dwv_bees = sum(1 for tr in tracks if sum(tr.dwv_votes) > len(tr.dwv_votes) / 2.0)

        # Direction heuristic: dy < -5 => moving upward into hive (returning), dy > 5 => exiting
        in_count = 0
        out_count = 0
        returning_pollen = 0
        direction_flips = 0

        for tr in tracks:
            net_dy = tr.last_cy - tr.first_cy
            has_pollen = sum(tr.pollen_votes) > len(tr.pollen_votes) / 2.0
            if net_dy <= -5.0:
                in_count += 1
                if has_pollen:
                    returning_pollen += 1
            elif net_dy >= 5.0:
                out_count += 1

            # Turbulence: rapid sign changes in vertical velocity (hovering / fighting pairs)
            if len(tr.velocities) >= 2:
                flips = sum(
                    1
                    for a, b in zip(tr.velocities[:-1], tr.velocities[1:])
                    if (a > 2.0 and b < -2.0) or (a < -2.0 and b > 2.0)
                )
                direction_flips += flips

        scale_min = 60.0 / max(burst_duration_sec, 0.1)
        mites_per_100 = round((varroa_bees / n_unique) * 100.0, 2)
        pollen_ratio = round((returning_pollen / max(in_count, 1)) * 100.0, 2) if in_count > 0 else 0.0
        turbulence = round(min(1.0, (direction_flips / max(n_unique, 1)) * 0.5 + (self._predator_hits * 0.1)), 3)

        return {
            "unique_tracked_bees": n_unique,
            "varroa_positive_bees": varroa_bees,
            "dwv_positive_bees": dwv_bees,
            "mites_per_100_tracked_bees": mites_per_100,
            "forager_in_per_min": round(in_count * scale_min, 1),
            "forager_out_per_min": round(out_count * scale_min, 1),
            "forager_flux_per_min": round((in_count + out_count) * scale_min, 1),
            "pollen_return_ratio_pct": pollen_ratio,
            "entrance_turbulence_index": turbulence,
            "predator_detections": self._predator_hits,
            "frames_processed": self._frame_count,
        }


# ---------------------------------------------------------------------------
# Mode B: Capped-Brood Solidity Segmentation & Stress Advisory (Lee et al. 2019)
# ---------------------------------------------------------------------------

def compute_brood_solidity(seg_mask: np.ndarray) -> Dict[str, Any]:
    """
    Compute quantitative Capped-Brood Solidity (%) from a 2D class-index mask:
      1 = capped_worker_brood
      2 = empty_cells_within_brood_arc
      3 = capped_honey
      4 = pollen_cells
    Matches Lee et al. (2019) percent-brood evaluation.
    """
    mask = np.asarray(seg_mask, dtype=np.int32)
    capped_brood = int(np.sum(mask == 1))
    empty_in_arc = int(np.sum(mask == 2))
    capped_honey = int(np.sum(mask == 3))
    pollen_cells = int(np.sum(mask == 4))
    brood_arc_total = capped_brood + empty_in_arc
    solidity_pct = round((capped_brood / brood_arc_total) * 100.0, 2) if brood_arc_total > 0 else 0.0
    return {
        "brood_solidity_pct": solidity_pct,
        "capped_worker_brood_px": capped_brood,
        "empty_cells_within_brood_arc_px": empty_in_arc,
        "capped_honey_px": capped_honey,
        "pollen_cells_px": pollen_cells,
        "brood_arc_total_px": brood_arc_total,
    }


def evaluate_brood_stress_advisory(
    brood_solidity_pct: float,
    acoustic_queenless_confirmed: bool = False,
    brood_temp_c: Optional[float] = None,
    varroa_visible_prob: float = 0.0,
) -> Dict[str, Any]:
    """
    PRD-02 Mode B Scientifically Accurate Diagnostic Framing:
    Brood solidity < 75% outputs a Colony & Comb Stress Advisory with ranked
    hypotheses (hygienic Varroa uncapping in East African A. m. scutellata,
    chilled/starved brood, chalkbrood/EFB, comb wax age, or queen mating failure)
    — NEVER an automatic "requeen now" directive without acoustic + thermal corroboration.
    """
    solidity = round(float(brood_solidity_pct), 2)
    if solidity >= 75.0:
        return {
            "advisory_type": "Nominal Brood Pattern",
            "brood_solidity_pct": solidity,
            "auto_requeen_recommended": False,
            "ranked_hypotheses": [],
            "recommended_action": "Brood pattern solidity is >=75% (solid). Continue routine 14-day inspections.",
            "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
        }

    hypotheses: List[Dict[str, Any]] = [
        {
            "rank": 1,
            "hypothesis": "Hygienic Varroa uncapping (A. m. scutellata removes 86.6-99.6% of damaged brood within 24h)",
            "likelihood": "High" if varroa_visible_prob >= 0.40 else "Moderate-High",
            "verification": "Perform a 300-bee alcohol/soap wash (action threshold >=2-3% phoretic mites).",
        },
        {
            "rank": 2,
            "hypothesis": "Chilled or starved brood (nectar/pollen dearth or cold night snaps)",
            "likelihood": "High" if (brood_temp_c is not None and brood_temp_c < 33.5) else "Moderate",
            "verification": "Check pollen stores adjacent to brood arc and review ApiSense nighttime brood temperatures.",
        },
        {
            "rank": 3,
            "hypothesis": "Chalkbrood / European Foulbrood (EFB) or American Foulbrood (AFB)",
            "likelihood": "Moderate",
            "verification": "Inspect uncapped larvae for chalky mummies, twisted/yellowed larvae, or perform matchstick ropiness test.",
        },
        {
            "rank": 4,
            "hypothesis": "Aged/contaminated comb wax (Lee et al. 2019 showed comb environment drives spotty brood)",
            "likelihood": "Moderate",
            "verification": "Rotate dark, brittle combs >3 years old out of the central brood nest.",
        },
        {
            "rank": 5,
            "hypothesis": "Queen mating / laying failure (requires multi-modal corroboration before requeening)",
            "likelihood": "Corroborated" if (acoustic_queenless_confirmed and brood_temp_c is not None and brood_temp_c < 33.5) else "Low-Unconfirmed",
            "verification": "Check central frames for day-old upright single eggs and corroborate with Edge Sound v5.0 (>=24h queenless roaring) + ApiSense brood temperature.",
        },
    ]

    return {
        "advisory_type": "Colony & Comb Stress Advisory",
        "brood_solidity_pct": solidity,
        "auto_requeen_recommended": False,  # Explicitly prohibited by PRD-02 without physical egg verification
        "corroborated_queen_investigation": bool(
            acoustic_queenless_confirmed and brood_temp_c is not None and brood_temp_c < 33.5
        ),
        "ranked_hypotheses": hypotheses,
        "recommended_action": (
            "Do NOT destroy or replace the queen based on spotty brood alone. "
            "Run a 300-bee alcohol/soap wash, inspect larvae for chalkbrood/EFB/AFB, "
            "and check for fresh single eggs corroborated with Edge Sound v5.0 + brood temp."
        ),
        "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }
