"""Hive-grouped 7:2:1 dataset splitting and Pass 3 hybrid tile exporter for FrameSense v2."""

from __future__ import annotations

from collections import defaultdict
import math
from pathlib import Path
import random
import re
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Set, Tuple, Union

import numpy as np
from PIL import Image

STRATIFY_PRIORITY_LABELS: Tuple[str, ...] = (
    "varroa_mite",
    "deformed_wing_bee",
    "capped_queen_cell",
)

_PRIORITY_LABEL_ALIASES: Dict[str, str] = {
    "varroa_mite": "varroa_mite",
    "varroa": "varroa_mite",
    "0": "varroa_mite",
    "deformed_wing_bee": "deformed_wing_bee",
    "deformed_wing": "deformed_wing_bee",
    "dwv": "deformed_wing_bee",
    "1": "deformed_wing_bee",
    "capped_queen_cell": "capped_queen_cell",
    "queen_cell": "capped_queen_cell",
    "4": "capped_queen_cell",
}

_PASS3_ID_TO_PRIORITY_LABEL: Dict[int, str] = {
    0: "varroa_mite",
    1: "deformed_wing_bee",
    4: "capped_queen_cell",
}

_SPLIT_NAMES: Tuple[str, str, str] = ("train", "val", "test")

_RGB_TO_XYZ = np.array(
    [
        [0.4124564, 0.3575761, 0.1804375],
        [0.2126729, 0.7151522, 0.0721750],
        [0.0193339, 0.1191920, 0.9503041],
    ],
    dtype=np.float32,
)

_XYZ_TO_RGB = np.array(
    [
        [3.2404542, -1.5371385, -0.4985314],
        [-0.9692660, 1.8760108, 0.0415560],
        [0.0556434, -0.2040259, 1.0572252],
    ],
    dtype=np.float32,
)

_D65_WHITE = np.array([0.95047, 1.00000, 1.08883], dtype=np.float32)
_LAB_EPSILON = (6.0 / 29.0) ** 3
_LAB_KAPPA = (29.0 / 3.0) ** 3


def _canonical_priority_label(raw: Any) -> Optional[str]:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return _PASS3_ID_TO_PRIORITY_LABEL.get(raw)
    if isinstance(raw, Mapping):
        for key in ("label", "name", "class_name", "class_id", "cls"):
            if key in raw:
                resolved = _canonical_priority_label(raw[key])
                if resolved is not None:
                    return resolved
        return None
    key = str(raw).strip().lower()
    return _PRIORITY_LABEL_ALIASES.get(key)


def _extract_priority_labels(record: Mapping[str, Any], labels_key: str) -> Set[str]:
    found: Set[str] = set()
    raw_labels = record.get(labels_key)
    if raw_labels is None:
        raw_labels = record.get("classes")
    if isinstance(raw_labels, (str, int, Mapping)):
        raw_items: Sequence[Any] = [raw_labels]
    elif isinstance(raw_labels, Sequence):
        raw_items = raw_labels
    else:
        raw_items = ()

    for item in raw_items:
        lbl = _canonical_priority_label(item)
        if lbl in STRATIFY_PRIORITY_LABELS:
            found.add(lbl)

    if not found and isinstance(record.get("boxes"), Sequence):
        for box in record["boxes"]:
            if isinstance(box, Mapping):
                lbl = _canonical_priority_label(box)
            elif isinstance(box, Sequence) and not isinstance(box, (str, bytes)) and len(box) >= 1:
                lbl = _canonical_priority_label(box[0])
            else:
                lbl = None
            if lbl in STRATIFY_PRIORITY_LABELS:
                found.add(lbl)

    return found


def hive_grouped_stratified_split(
    records: Sequence[Mapping[str, Any]],
    *,
    ratios: Tuple[float, float, float] = (0.7, 0.2, 0.1),
    seed: int = 42,
    hive_key: str = "hive_id",
    date_key: str = "inspection_date",
    labels_key: str = "labels",
) -> Dict[str, List[Dict[str, Any]]]:
    """Split inspection records into train/val/test without (hive_id, inspection_date) leakage.

    Groups all records by ``(hive_id, inspection_date)`` and assigns entire groups to
    ``train``, ``val``, and ``test`` in ``ratios`` (default 7:2:1) while stratifying
    on ``varroa_mite``, ``deformed_wing_bee``, and ``capped_queen_cell``.
    """
    if len(ratios) != 3:
        raise ValueError(f"ratios must have 3 elements (train, val, test); got {ratios!r}")
    if any(r < 0.0 for r in ratios) or not math.isclose(sum(ratios), 1.0, abs_tol=1e-6):
        raise ValueError(f"ratios must be non-negative and sum to 1.0; got {ratios!r}")

    if not records:
        return {"train": [], "val": [], "test": []}

    grouped: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
    group_labels: Dict[Tuple[str, str], Set[str]] = defaultdict(set)

    for idx, rec in enumerate(records):
        if not isinstance(rec, Mapping):
            raise ValueError(f"Record at index {idx} must be a mapping")
        raw_hive = rec.get(hive_key)
        raw_date = rec.get(date_key)
        hive_val = "" if raw_hive is None else str(raw_hive).strip()
        date_val = "" if raw_date is None else str(raw_date).strip()
        if not hive_val:
            raise ValueError(f"Record at index {idx} is missing non-empty '{hive_key}'")
        if not date_val:
            raise ValueError(f"Record at index {idx} is missing non-empty '{date_key}'")

        gk = (hive_val, date_val)
        grouped[gk].append(dict(rec))
        group_labels[gk].update(_extract_priority_labels(rec, labels_key))

    rng = random.Random(seed)
    group_keys = list(grouped.keys())
    rng.shuffle(group_keys)

    label_group_counts: Dict[str, int] = {
        lbl: sum(1 for gk in group_keys if lbl in group_labels[gk])
        for lbl in STRATIFY_PRIORITY_LABELS
    }

    def _group_sort_key(gk: Tuple[str, str]) -> Tuple[int, int, int, int]:
        lbls = group_labels[gk]
        if lbls:
            rarest_count = min(label_group_counts[lbl] for lbl in lbls)
            has_priority = 0
        else:
            rarest_count = len(group_keys) + 1
            has_priority = 1
        return (has_priority, rarest_count, -len(lbls), -len(grouped[gk]))

    ordered_groups = sorted(group_keys, key=_group_sort_key)

    total_records = len(records)
    total_groups = len(group_keys)
    target_records = [r * total_records for r in ratios]
    target_groups = [r * total_groups for r in ratios]
    label_targets: Dict[str, List[float]] = {
        lbl: [r * label_group_counts[lbl] for r in ratios]
        for lbl in STRATIFY_PRIORITY_LABELS
    }

    assigned_records = [0, 0, 0]
    assigned_groups = [0, 0, 0]
    assigned_labels: Dict[str, List[int]] = {
        lbl: [0, 0, 0] for lbl in STRATIFY_PRIORITY_LABELS
    }
    splits: Dict[str, List[Dict[str, Any]]] = {"train": [], "val": [], "test": []}

    active_split_indices = [i for i, r in enumerate(ratios) if r > 0.0]

    for gk in ordered_groups:
        recs = grouped[gk]
        n_recs = len(recs)
        lbls = group_labels[gk]

        best_split = active_split_indices[0]
        best_score = -float("inf")

        for s_idx in active_split_indices:
            lbl_score = 0.0
            has_capacity_for_coverage = (
                assigned_groups[s_idx] < max(1, math.ceil(target_groups[s_idx]))
                and assigned_records[s_idx] < target_records[s_idx]
            )
            for lbl in lbls:
                tgt = label_targets[lbl][s_idx]
                if tgt > 0.0:
                    lbl_score += (tgt - assigned_labels[lbl][s_idx]) / tgt
                    if (
                        assigned_labels[lbl][s_idx] == 0
                        and label_group_counts[lbl] >= len(active_split_indices)
                        and has_capacity_for_coverage
                    ):
                        lbl_score += 1.0
                else:
                    lbl_score -= float(assigned_labels[lbl][s_idx] + 1)

            rec_tgt = max(target_records[s_idx], 1e-9)
            grp_tgt = max(target_groups[s_idx], 1e-9)
            rec_score = (target_records[s_idx] - assigned_records[s_idx]) / rec_tgt
            grp_score = (target_groups[s_idx] - assigned_groups[s_idx]) / grp_tgt

            overshoot_penalty = 0.0
            if assigned_records[s_idx] + n_recs > target_records[s_idx] and any(
                assigned_records[other] < target_records[other] for other in active_split_indices
            ):
                overshoot_penalty = 0.50 * ((assigned_records[s_idx] + n_recs - target_records[s_idx]) / rec_tgt)

            score = (4.0 * lbl_score) + (2.0 * rec_score) + (1.0 * grp_score) - overshoot_penalty
            if score > best_score:
                best_score = score
                best_split = s_idx

        splits[_SPLIT_NAMES[best_split]].extend(recs)
        assigned_records[best_split] += n_recs
        assigned_groups[best_split] += 1
        for lbl in lbls:
            assigned_labels[lbl][best_split] += 1

    return splits


def _srgb_to_linear(arr: np.ndarray) -> np.ndarray:
    return np.where(
        arr <= 0.04045,
        arr / 12.92,
        np.power(np.clip((arr + 0.055) / 1.055, 0.0, None), 2.4),
    ).astype(np.float32)


def _linear_to_srgb(arr: np.ndarray) -> np.ndarray:
    arr = np.clip(arr, 0.0, 1.0)
    return np.where(
        arr <= 0.0031308,
        arr * 12.92,
        1.055 * np.power(arr, 1.0 / 2.4) - 0.055,
    ).astype(np.float32)


def _rgb_to_lab(rgb: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    lin = _srgb_to_linear(rgb.astype(np.float32) / 255.0)
    xyz = lin @ _RGB_TO_XYZ.T
    xyz_norm = xyz / _D65_WHITE
    f = np.where(
        xyz_norm > _LAB_EPSILON,
        np.cbrt(np.clip(xyz_norm, 0.0, None)),
        (_LAB_KAPPA * xyz_norm + 16.0) / 116.0,
    ).astype(np.float32)
    fx, fy, fz = f[..., 0], f[..., 1], f[..., 2]
    l_star = 116.0 * fy - 16.0
    a_star = 500.0 * (fx - fy)
    b_star = 200.0 * (fy - fz)
    return l_star, a_star, b_star


def _lab_to_rgb(l_star: np.ndarray, a_star: np.ndarray, b_star: np.ndarray) -> np.ndarray:
    fy = (l_star + 16.0) / 116.0
    fx = fy + (a_star / 500.0)
    fz = fy - (b_star / 200.0)

    def _inv_f(t: np.ndarray) -> np.ndarray:
        t3 = t * t * t
        return np.where(t3 > _LAB_EPSILON, t3, (116.0 * t - 16.0) / _LAB_KAPPA)

    xyz = np.stack([_inv_f(fx), _inv_f(fy), _inv_f(fz)], axis=-1).astype(np.float32) * _D65_WHITE
    lin_rgb = xyz @ _XYZ_TO_RGB.T
    srgb = _linear_to_srgb(lin_rgb)
    return np.clip(np.round(srgb * 255.0), 0.0, 255.0).astype(np.uint8)


def _clahe_channel_uint8(
    channel: np.ndarray,
    *,
    clip_limit: float = 2.0,
    tile_grid_size: Tuple[int, int] = (8, 8),
) -> np.ndarray:
    height, width = channel.shape
    if height == 0 or width == 0:
        return channel.copy()

    nx = max(1, min(int(tile_grid_size[0]), width))
    ny = max(1, min(int(tile_grid_size[1]), height))

    y_edges = np.linspace(0, height, ny + 1, dtype=np.int64)
    x_edges = np.linspace(0, width, nx + 1, dtype=np.int64)

    luts = np.zeros((ny, nx, 256), dtype=np.float32)
    y_centers = np.zeros(ny, dtype=np.float32)
    x_centers = np.zeros(nx, dtype=np.float32)

    for ty in range(ny):
        y0, y1 = int(y_edges[ty]), int(y_edges[ty + 1])
        y_centers[ty] = 0.5 * (y0 + y1 - 1)
        for tx in range(nx):
            x0, x1 = int(x_edges[tx]), int(x_edges[tx + 1])
            if ty == 0:
                x_centers[tx] = 0.5 * (x0 + x1 - 1)
            tile = channel[y0:y1, x0:x1]
            n_pix = tile.size
            if n_pix == 0:
                luts[ty, tx] = np.arange(256, dtype=np.float32)
                continue
            hist = np.bincount(tile.ravel(), minlength=256).astype(np.int64)
            if clip_limit > 0.0:
                limit = max(1, int(round(clip_limit * (n_pix / 256.0))))
                excess = int(np.sum(np.maximum(hist - limit, 0)))
                hist = np.minimum(hist, limit)
                if excess > 0:
                    add_all, rem = divmod(excess, 256)
                    hist += add_all
                    if rem > 0:
                        step = max(1, 256 // rem)
                        indices = np.arange(0, 256, step)[:rem]
                        hist[indices] += 1
            cdf = np.cumsum(hist, dtype=np.float64)
            luts[ty, tx] = np.clip((cdf / float(n_pix)) * 255.0, 0.0, 255.0).astype(np.float32)

    ys = np.arange(height, dtype=np.float32)
    xs = np.arange(width, dtype=np.float32)

    if ny == 1:
        ty0 = np.zeros(height, dtype=np.int64)
        ty1 = np.zeros(height, dtype=np.int64)
        wy = np.zeros(height, dtype=np.float32)
    else:
        ty1 = np.searchsorted(y_centers, ys, side="right")
        ty1 = np.clip(ty1, 1, ny - 1)
        ty0 = ty1 - 1
        denom_y = np.maximum(y_centers[ty1] - y_centers[ty0], 1e-6)
        wy = np.clip((ys - y_centers[ty0]) / denom_y, 0.0, 1.0)

    if nx == 1:
        tx0 = np.zeros(width, dtype=np.int64)
        tx1 = np.zeros(width, dtype=np.int64)
        wx = np.zeros(width, dtype=np.float32)
    else:
        tx1 = np.searchsorted(x_centers, xs, side="right")
        tx1 = np.clip(tx1, 1, nx - 1)
        tx0 = tx1 - 1
        denom_x = np.maximum(x_centers[tx1] - x_centers[tx0], 1e-6)
        wx = np.clip((xs - x_centers[tx0]) / denom_x, 0.0, 1.0)

    wy2 = wy[:, None]
    wx2 = wx[None, :]
    ty0_g = ty0[:, None]
    ty1_g = ty1[:, None]
    tx0_g = tx0[None, :]
    tx1_g = tx1[None, :]

    v00 = luts[ty0_g, tx0_g, channel]
    v01 = luts[ty0_g, tx1_g, channel]
    v10 = luts[ty1_g, tx0_g, channel]
    v11 = luts[ty1_g, tx1_g, channel]

    interp = (
        (1.0 - wy2) * (1.0 - wx2) * v00
        + (1.0 - wy2) * wx2 * v01
        + wy2 * (1.0 - wx2) * v10
        + wy2 * wx2 * v11
    )
    return np.clip(np.round(interp), 0.0, 255.0).astype(np.uint8)


def apply_clahe_rgb(
    rgb: np.ndarray,
    *,
    clip_limit: float = 2.0,
    tile_grid_size: Tuple[int, int] = (8, 8),
) -> np.ndarray:
    """Apply CIE L*a*b* luminance CLAHE on an HxWx3 uint8 RGB array without OpenCV."""
    arr = np.asarray(rgb)
    if arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError(f"Expected HxWx3 RGB array, got shape {arr.shape}")
    if arr.dtype != np.uint8:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    else:
        arr = arr.copy()

    l_star, a_star, b_star = _rgb_to_lab(arr)
    l_u8 = np.clip(np.round(l_star * 2.55), 0.0, 255.0).astype(np.uint8)
    l_eq = _clahe_channel_uint8(l_u8, clip_limit=clip_limit, tile_grid_size=tile_grid_size)
    return _lab_to_rgb(l_eq.astype(np.float32) / 2.55, a_star, b_star)


def _generate_tile_coords(
    width: int,
    height: int,
    *,
    tile_size: int,
    overlap_ratio: float,
) -> List[Tuple[int, int, int, int]]:
    stride = max(1, int(round(tile_size * (1.0 - overlap_ratio))))

    def _axis_starts(length: int) -> List[int]:
        if length <= tile_size:
            return [0]
        starts: List[int] = []
        pos = 0
        while pos + tile_size < length:
            starts.append(pos)
            pos += stride
        last_start = length - tile_size
        if not starts or starts[-1] != last_start:
            starts.append(last_start)
        return starts

    xs = _axis_starts(width)
    ys = _axis_starts(height)
    tiles: List[Tuple[int, int, int, int]] = []
    for y1 in ys:
        y2 = min(height, y1 + tile_size) if height > tile_size else height
        for x1 in xs:
            x2 = min(width, x1 + tile_size) if width > tile_size else width
            tiles.append((x1, y1, x2, y2))
    return tiles


def _load_sample_rgb(sample: Mapping[str, Any]) -> np.ndarray:
    if "image" in sample and sample["image"] is not None:
        arr = np.asarray(sample["image"])
        if arr.ndim == 2:
            arr = np.stack([arr, arr, arr], axis=-1)
        if arr.ndim != 3 or arr.shape[2] < 3:
            raise ValueError(f"Invalid in-memory image shape: {arr.shape}")
        if arr.shape[2] > 3:
            arr = arr[..., :3]
        if arr.dtype != np.uint8:
            arr = np.clip(arr, 0, 255).astype(np.uint8)
        return arr

    image_path = sample.get("image_path")
    if image_path is not None:
        with Image.open(Path(image_path)) as im:
            return np.asarray(im.convert("RGB"), dtype=np.uint8)

    raise ValueError("Sample must provide either 'image' or 'image_path'")


def _sanitize_stem(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", raw.strip())
    return cleaned.strip("._") or "sample"


def _parse_box_to_xyxy_px(
    box: Any,
    width: int,
    height: int,
) -> Optional[Tuple[int, float, float, float, float]]:
    if isinstance(box, Mapping):
        cls_raw = box.get("class_id", box.get("cls", box.get("label_id")))
        if cls_raw is None:
            return None
        cls_id = int(cls_raw)
        norm_flag = box.get("normalized")
        if all(k in box for k in ("x1", "y1", "x2", "y2")):
            x1 = float(box["x1"])
            y1 = float(box["y1"])
            x2 = float(box["x2"])
            y2 = float(box["y2"])
            normalized = (
                bool(norm_flag)
                if norm_flag is not None
                else max(abs(x1), abs(y1), abs(x2), abs(y2)) <= 1.0
            )
            if normalized:
                x1, x2 = x1 * width, x2 * width
                y1, y2 = y1 * height, y2 * height
        elif all(k in box for k in ("cx", "cy", "w", "h")):
            cx = float(box["cx"])
            cy = float(box["cy"])
            bw = float(box["w"])
            bh = float(box["h"])
            if bw <= 0.0 or bh <= 0.0:
                return None
            normalized = (
                bool(norm_flag)
                if norm_flag is not None
                else max(abs(cx), abs(cy), abs(bw), abs(bh)) <= 1.0
            )
            if normalized:
                cx, bw = cx * width, bw * width
                cy, bh = cy * height, bh * height
            x1 = cx - 0.5 * bw
            y1 = cy - 0.5 * bh
            x2 = cx + 0.5 * bw
            y2 = cy + 0.5 * bh
        else:
            return None
    elif isinstance(box, Sequence) and not isinstance(box, (str, bytes)) and len(box) >= 5:
        cls_id = int(box[0])
        cx, cy, bw, bh = float(box[1]), float(box[2]), float(box[3]), float(box[4])
        if bw <= 0.0 or bh <= 0.0:
            return None
        x1 = (cx - 0.5 * bw) * width
        y1 = (cy - 0.5 * bh) * height
        x2 = (cx + 0.5 * bw) * width
        y2 = (cy + 0.5 * bh) * height
    else:
        return None

    x1 = max(0.0, min(float(width), x1))
    y1 = max(0.0, min(float(height), y1))
    x2 = max(0.0, min(float(width), x2))
    y2 = max(0.0, min(float(height), y2))
    if x2 <= x1 or y2 <= y1:
        return None
    return cls_id, x1, y1, x2, y2


def export_pass3_hybrid_tiles(
    samples_by_split: Mapping[str, Sequence[Mapping[str, Any]]],
    output_dir: Union[str, Path],
    *,
    tile_size: int = 640,
    overlap_ratio: float = 0.20,
    empty_tile_keep_prob: float = 0.15,
    min_box_overlap_ratio: float = 0.40,
    seed: int = 42,
    clahe_fn: Optional[Callable[[np.ndarray], np.ndarray]] = None,
) -> Dict[str, Any]:
    """Export 640x640 Pass 3 tiles with 20% overlap and train-only raw+CLAHE pairing.

    - ``train`` split writes both ``<stem>_raw.jpg/.txt`` and ``<stem>_clahe.jpg/.txt``.
    - ``val`` and ``test`` splits write only un-duplicated ``<stem>_clahe.jpg/.txt``.
    - Boxes are kept iff ``original_box_area > 0`` and ``intersection / original >= min_box_overlap_ratio``.
    - Empty tiles are retained stochastically with probability ``empty_tile_keep_prob``.
    """
    if tile_size <= 0:
        raise ValueError(f"tile_size must be > 0, got {tile_size}")
    if not (0.0 <= overlap_ratio < 1.0):
        raise ValueError(f"overlap_ratio must be in [0, 1), got {overlap_ratio}")
    if not (0.0 <= empty_tile_keep_prob <= 1.0):
        raise ValueError(f"empty_tile_keep_prob must be in [0, 1], got {empty_tile_keep_prob}")
    if not (0.0 < min_box_overlap_ratio <= 1.0):
        raise ValueError(f"min_box_overlap_ratio must be in (0, 1], got {min_box_overlap_ratio}")

    out_root = Path(output_dir)
    rng = random.Random(seed)
    clahe = clahe_fn or apply_clahe_rgb

    summary: Dict[str, Any] = {
        "train_tiles": 0,
        "val_tiles": 0,
        "test_tiles": 0,
        "empty_tiles_kept": 0,
        "empty_tiles_dropped": 0,
        "boxes_written": 0,
        "output_dir": str(out_root),
    }

    for split_name, samples in samples_by_split.items():
        img_dir = out_root / "images" / split_name
        lbl_dir = out_root / "labels" / split_name
        img_dir.mkdir(parents=True, exist_ok=True)
        lbl_dir.mkdir(parents=True, exist_ok=True)

        split_key = f"{split_name}_tiles"
        if split_key not in summary:
            summary[split_key] = 0

        for s_idx, sample in enumerate(samples):
            rgb = _load_sample_rgb(sample)
            height, width = rgb.shape[:2]

            if sample.get("image_id") is not None:
                base_stem = _sanitize_stem(str(sample["image_id"]))
            elif sample.get("image_path") is not None:
                base_stem = _sanitize_stem(Path(sample["image_path"]).stem)
            else:
                base_stem = f"sample_{s_idx:05d}"

            parsed_boxes: List[Tuple[int, float, float, float, float, float]] = []
            for raw_box in sample.get("boxes", ()):
                parsed = _parse_box_to_xyxy_px(raw_box, width, height)
                if parsed is None:
                    continue
                cls_id, bx1, by1, bx2, by2 = parsed
                area = (bx2 - bx1) * (by2 - by1)
                if area <= 0.0:
                    continue
                parsed_boxes.append((cls_id, bx1, by1, bx2, by2, area))

            tiles = _generate_tile_coords(
                width,
                height,
                tile_size=tile_size,
                overlap_ratio=overlap_ratio,
            )

            for t_idx, (tx1, ty1, tx2, ty2) in enumerate(tiles):
                tw = float(tx2 - tx1)
                th = float(ty2 - ty1)
                if tw <= 0.0 or th <= 0.0:
                    continue

                yolo_lines: List[str] = []
                for cls_id, bx1, by1, bx2, by2, orig_area in parsed_boxes:
                    ix1 = max(float(tx1), bx1)
                    iy1 = max(float(ty1), by1)
                    ix2 = min(float(tx2), bx2)
                    iy2 = min(float(ty2), by2)
                    if ix2 <= ix1 or iy2 <= iy1:
                        continue
                    inter_area = (ix2 - ix1) * (iy2 - iy1)
                    if (inter_area / orig_area) < min_box_overlap_ratio:
                        continue

                    ncx = max(0.0, min(1.0, ((ix1 - tx1) + (ix2 - tx1)) / (2.0 * tw)))
                    ncy = max(0.0, min(1.0, ((iy1 - ty1) + (iy2 - ty1)) / (2.0 * th)))
                    nw = max(0.0, min(1.0, (ix2 - ix1) / tw))
                    nh = max(0.0, min(1.0, (iy2 - iy1) / th))
                    if nw <= 0.0 or nh <= 0.0:
                        continue
                    yolo_lines.append(f"{cls_id} {ncx:.6f} {ncy:.6f} {nw:.6f} {nh:.6f}")

                if not yolo_lines:
                    if rng.random() >= empty_tile_keep_prob:
                        summary["empty_tiles_dropped"] += 1
                        continue
                    summary["empty_tiles_kept"] += 1

                label_text = ("\n".join(yolo_lines) + "\n") if yolo_lines else ""
                tile_rgb = rgb[ty1:ty2, tx1:tx2]
                tile_stem = f"{base_stem}_s{s_idx:04d}_t{t_idx:04d}_x{tx1}_y{ty1}"

                if split_name == "train":
                    Image.fromarray(tile_rgb).save(img_dir / f"{tile_stem}_raw.jpg", format="JPEG", quality=95)
                    (lbl_dir / f"{tile_stem}_raw.txt").write_text(label_text, encoding="utf-8")

                    tile_clahe = clahe(tile_rgb)
                    Image.fromarray(tile_clahe).save(img_dir / f"{tile_stem}_clahe.jpg", format="JPEG", quality=95)
                    (lbl_dir / f"{tile_stem}_clahe.txt").write_text(label_text, encoding="utf-8")

                    summary[split_key] += 2
                    summary["boxes_written"] += 2 * len(yolo_lines)
                else:
                    tile_clahe = clahe(tile_rgb)
                    Image.fromarray(tile_clahe).save(img_dir / f"{tile_stem}_clahe.jpg", format="JPEG", quality=95)
                    (lbl_dir / f"{tile_stem}_clahe.txt").write_text(label_text, encoding="utf-8")

                    summary[split_key] += 1
                    summary["boxes_written"] += len(yolo_lines)

    return summary
