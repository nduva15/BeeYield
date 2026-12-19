#!/usr/bin/env python3
"""
BeeVision v3.0 — YOLO11n-P2 Custom Varifocal Weighted Loss & Rare-Queen Trainer
(PRD-02 / PRD-03 / PRD-06).

Implements:
1. VarifocalWeightedV8DetectionLoss:
   - Replaces stock unweighted BCE in Ultralytics v8DetectionLoss with
     quality-aware Varifocal BCE (Zhang et al., 2021) + per-class weights
     loaded from varroa_queen_yolo_p2.yaml (queen_bee=12.5, queen_cell=6.5).
   - Uses asymmetric positive/negative class scaling (full weight on positives,
     sqrt(weight) capped on negatives) to boost rare A. m. scutellata queen
     recall (>=0.80) while holding precision >=0.90.
   - Optional hard-negative mining (top-K negative focal loss selection) to
     suppress dark propolis specks and aged dryland beeswax false positives.
2. Rare-Class Weighted Image Oversampler:
   - Inspects YOLO label caches and builds a WeightedRandomSampler (single-GPU
     or rank-sharded DDP) boosting images containing queen_bee (8x),
     queen_cell (4x), SHB (3x), and ants/wasps (3x) without destructive
     queen copy-paste that severs the surrounding worker retinue.
3. Leakage-Free Split Verification:
   - Verifies zero image-path or hive-ID overlap between train and val splits
     before launching training.
4. Two-Stage Workflow + Release Gate Audit + FP32 ONNX Opset 17 Export:
   - Stage 1 (base training) and Stage 2 (Kenyan hive-disjoint fine-tune at
     lr=3e-5 with frozen early backbone layers).
   - Evaluates PRD-02/PRD-06 release gates and exports FP32 ONNX ready for
     ml/beehealth_ai/scripts/quantize_static_int8.py.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass, field
import json
import math
import os
from pathlib import Path
import re
import sys
from typing import Any, Dict, Iterator, List, Optional, Sequence, Tuple, Union

import numpy as np
import yaml

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch.utils.data import DataLoader, Sampler, WeightedRandomSampler
except ImportError:  # pragma: no cover
    torch = None  # type: ignore
    nn = None  # type: ignore
    F = None  # type: ignore
    DataLoader = None  # type: ignore
    Sampler = object  # type: ignore
    WeightedRandomSampler = None  # type: ignore

try:
    from ultralytics.models.yolo.detect import DetectionTrainer
    from ultralytics.utils.loss import v8DetectionLoss
    from ultralytics.utils.tal import make_anchors
except ImportError:  # pragma: no cover
    DetectionTrainer = None  # type: ignore
    v8DetectionLoss = None  # type: ignore
    make_anchors = None  # type: ignore


# ---------------------------------------------------------------------------
# 1. Config Loading & Leakage-Free Hive-Disjoint Verification
# ---------------------------------------------------------------------------


def load_yaml_config(config_path: Path) -> Dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ValueError(f"Expected mapping in {config_path}")
    return data


def _extract_hive_id_from_path(img_path: str) -> Optional[str]:
    """
    Extracts hive identifier from Kenyan dataset naming convention, e.g.
    `.../KBZ-KTBH-042/frame_001.jpg` or `.../hive_KBZ_042_001.jpg`.
    """
    p = Path(img_path)
    for part in reversed(p.parts[:-1]):
        if re.match(r"^(KBZ|MKN|HIVE)[-_][A-Z0-9_-]+$", part, re.IGNORECASE):
            return part.upper()
    m = re.search(r"(KBZ[-_][A-Z0-9_-]+|HIVE[-_][A-Z0-9]+)", p.stem, re.IGNORECASE)
    return m.group(1).upper() if m else None


def verify_split_disjointness(
    dataset_root: Path,
    train_rel: str,
    val_rel: str,
) -> Dict[str, Any]:
    """
    Ensures zero image overlap and zero hive_id leakage between train and val
    split manifests when text lists exist on disk.
    """
    train_file = dataset_root / train_rel
    val_file = dataset_root / val_rel
    if not train_file.is_file() or not val_file.is_file():
        return {"checked": False, "reason": "split_txt_not_found_on_disk"}

    train_lines = [
        line.strip()
        for line in train_file.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    val_lines = [
        line.strip()
        for line in val_file.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    overlap_images = set(train_lines).intersection(val_lines)
    if overlap_images:
        raise RuntimeError(
            f"DATA LEAKAGE BLOCKED: {len(overlap_images)} images appear in both train and val."
        )

    train_hives = {h for h in (_extract_hive_id_from_path(x) for x in train_lines) if h}
    val_hives = {h for h in (_extract_hive_id_from_path(x) for x in val_lines) if h}
    overlap_hives = train_hives.intersection(val_hives)
    if overlap_hives:
        raise RuntimeError(
            f"HIVE LEAKAGE BLOCKED (PRD-06): {sorted(overlap_hives)[:5]} "
            "appear in both train and val splits."
        )

    return {
        "checked": True,
        "train_images": len(train_lines),
        "val_images": len(val_lines),
        "train_hives_detected": len(train_hives),
        "val_hives_detected": len(val_hives),
    }


def _normalize_class_names(
    class_names: Optional[Union[Dict[Any, str], Sequence[str]]],
) -> Dict[int, str]:
    """Normalizes YAML `names` (dict or list) into `{int_id: class_name}`."""
    if class_names is None:
        return {}
    if isinstance(class_names, dict):
        return {int(k): str(v) for k, v in class_names.items()}
    return {int(idx): str(name) for idx, name in enumerate(class_names)}


def _get_aug_cfg(cfg: Dict[str, Any]) -> Dict[str, Any]:
    """Reads augmentation config from either `aug` (PRD-15) or legacy `augmentation`."""
    if isinstance(cfg.get("aug"), dict):
        return cfg["aug"]
    if isinstance(cfg.get("augmentation"), dict):
        return cfg["augmentation"]
    if "clahe_aug_prob" in cfg:
        return cfg
    return {}


def _resolve_per_class_weights(
    loss_cfg: Dict[str, Any],
    nc: int,
    class_names: Optional[Union[Dict[Any, str], Sequence[str]]] = None,
) -> List[float]:
    """Resolves per-class loss weights from `per_class_weights` (by index) or `class_weights` (by name)."""
    raw_by_idx = loss_cfg.get("per_class_weights", {}) or {}
    raw_by_name = loss_cfg.get("class_weights", {}) or {}
    id_to_name = _normalize_class_names(class_names)

    out: List[float] = []
    for i in range(nc):
        if i in raw_by_idx:
            out.append(float(raw_by_idx[i]))
        elif str(i) in raw_by_idx:
            out.append(float(raw_by_idx[str(i)]))
        elif id_to_name.get(i) in raw_by_name:
            out.append(float(raw_by_name[id_to_name[i]]))
        else:
            out.append(1.0)
    return out


def apply_hybrid_clahe_augmentation(
    rgb: np.ndarray,
    cfg: Dict[str, Any],
    rng: Optional[np.random.Generator] = None,
) -> np.ndarray:
    """
    Stochastic luminance-only CLAHE augmentation (PRD-15 §5).

    Reads:
      - `aug.clahe_aug_prob` (default 0.0; exact copy/no-op when 0.0)
      - `aug.clahe_clip_range` (default [1.5, 3.0])
      - `aug.clahe_grid_size` (default 8)

    100% deterministic when `rng` is provided. Never mutates caller's array.
    """
    arr = np.asarray(rgb)
    aug_cfg = _get_aug_cfg(cfg)
    prob = float(aug_cfg.get("clahe_aug_prob", 0.0))
    if prob <= 0.0:
        return arr.copy()

    generator = rng if rng is not None else np.random.default_rng()
    if float(generator.random()) >= prob:
        return arr.copy()

    clip_range = aug_cfg.get("clahe_clip_range", [1.5, 3.0])
    if isinstance(clip_range, (list, tuple)) and len(clip_range) >= 2:
        lo, hi = float(clip_range[0]), float(clip_range[1])
    else:
        lo = hi = float(clip_range)
    clip_limit = float(generator.uniform(lo, hi)) if hi > lo else lo
    grid_size = int(aug_cfg.get("clahe_grid_size", 8))

    try:
        from beehealth.iot_edge_runner import apply_clahe_luminance
    except ImportError:
        pkg_root = str(Path(__file__).resolve().parents[1])
        if pkg_root not in sys.path:
            sys.path.insert(0, pkg_root)
        from beehealth.iot_edge_runner import apply_clahe_luminance

    return apply_clahe_luminance(arr, clip_limit=clip_limit, grid_size=grid_size)


def write_ultralytics_data_yaml(cfg: Dict[str, Any], out_path: Path) -> Path:
    """Writes a clean Ultralytics dataset YAML derived from varroa_queen_yolo_p2.yaml."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "path": str(Path(cfg["path"]).resolve()),
        "train": cfg["train"],
        "val": cfg["val"],
        "test": cfg.get("test", cfg["val"]),
        "nc": int(cfg["nc"]),
        "names": {int(k): str(v) for k, v in cfg["names"].items()},
    }
    out_path.write_text(yaml.safe_dump(payload, sort_keys=False), encoding="utf-8")
    return out_path


# ---------------------------------------------------------------------------
# 2. Pure PyTorch Varifocal Per-Class Weighted Classification Loss
# ---------------------------------------------------------------------------


def compute_varifocal_weighted_cls_loss(
    pred_scores: "torch.Tensor",
    target_scores: "torch.Tensor",
    class_weights: "torch.Tensor",
    gamma: float = 2.0,
    alpha: float = 0.75,
    label_smoothing: float = 0.03,
    hnm_enabled: bool = True,
    hnm_neg_to_pos_ratio: float = 3.0,
    hnm_min_conf: float = 0.25,
) -> "torch.Tensor":
    """
    Quality-aware Varifocal BCE with per-class weighting and optional hard-negative
    mining (HNM) over Ultralytics Task-Aligned Assigner (TAL) targets.
    """
    dtype = pred_scores.dtype
    device = pred_scores.device
    cw_pos = class_weights.to(device=device, dtype=dtype).view(1, 1, -1)
    cw_neg = torch.clamp(torch.sqrt(cw_pos), min=1.0, max=2.5)

    pos_mask = (target_scores > 0.0).to(dtype)
    neg_mask = 1.0 - pos_mask

    smoothed_targets = torch.where(
        pos_mask > 0.5,
        target_scores * (1.0 - label_smoothing),
        torch.zeros_like(target_scores),
    )

    pred_prob = pred_scores.detach().sigmoid()
    vfl_weight = (
        target_scores * pos_mask
        + alpha * pred_prob.pow(gamma) * neg_mask
    )
    cls_weight = cw_pos * pos_mask + cw_neg * neg_mask

    raw_bce = F.binary_cross_entropy_with_logits(
        pred_scores, smoothed_targets, reduction="none"
    )
    weighted_loss = raw_bce * vfl_weight * cls_weight

    if hnm_enabled:
        pos_loss = (weighted_loss * pos_mask).sum()
        neg_loss_flat = (weighted_loss * neg_mask).reshape(-1)
        hard_neg_candidates = ((neg_mask > 0.5) & (pred_prob >= hnm_min_conf)).reshape(-1)

        num_pos = int(pos_mask.sum().item())
        max_hard_negs = max(int(math.ceil(max(num_pos, 1) * hnm_neg_to_pos_ratio)), 64)

        hard_neg_losses = neg_loss_flat[hard_neg_candidates]
        if hard_neg_losses.numel() > max_hard_negs:
            top_negs, _ = torch.topk(hard_neg_losses, k=max_hard_negs, largest=True)
            neg_loss = top_negs.sum()
        elif hard_neg_losses.numel() > 0:
            neg_loss = hard_neg_losses.sum()
        else:
            k_fallback = min(max_hard_negs, neg_loss_flat.numel())
            top_negs, _ = torch.topk(neg_loss_flat, k=k_fallback, largest=True)
            neg_loss = top_negs.sum()

        total_loss = pos_loss + neg_loss
    else:
        total_loss = weighted_loss.sum()

    weighted_pos_norm = (target_scores * cw_pos * pos_mask).sum().clamp(min=1.0)
    return total_loss / weighted_pos_norm


if v8DetectionLoss is not None:

    class VarifocalWeightedV8DetectionLoss(v8DetectionLoss):  # type: ignore[misc]
        """Drop-in replacement for Ultralytics v8DetectionLoss with Varifocal BCE."""

        def __init__(
            self,
            model: Any,
            loss_cfg: Dict[str, Any],
            nc: int,
            class_names: Optional[Union[Dict[Any, str], Sequence[str]]] = None,
        ) -> None:
            super().__init__(model)
            focal_cfg = loss_cfg.get("classification_focal", {})
            hnm_cfg = loss_cfg.get("hard_negative_mining", {})

            weight_vec = _resolve_per_class_weights(loss_cfg, nc=nc, class_names=class_names)
            self.class_weights = torch.tensor(weight_vec, dtype=torch.float32, device=self.device)
            self.vfl_enabled = bool(focal_cfg.get("enabled", True))
            self.vfl_gamma = float(focal_cfg.get("gamma", 2.0))
            self.vfl_alpha = float(focal_cfg.get("alpha", 0.75))
            self.label_smoothing = float(focal_cfg.get("label_smoothing", 0.03))
            self.hnm_enabled = bool(hnm_cfg.get("enabled", True))
            self.hnm_neg_to_pos_ratio = float(hnm_cfg.get("neg_to_pos_ratio", 3.0))
            self.hnm_min_conf = float(hnm_cfg.get("min_hard_neg_conf", 0.25))

        def __call__(self, preds: Any, batch: Dict[str, Any]) -> Tuple["torch.Tensor", "torch.Tensor"]:
            loss = torch.zeros(3, device=self.device)  # [box, cls, dfl]
            feats = preds[1] if isinstance(preds, tuple) else preds
            pred_distri, pred_scores = torch.cat(
                [xi.view(feats[0].shape[0], self.no, -1) for xi in feats], 2
            ).split((self.reg_max * 4, self.nc), 1)

            pred_scores = pred_scores.permute(0, 2, 1).contiguous()
            pred_distri = pred_distri.permute(0, 2, 1).contiguous()

            dtype = pred_scores.dtype
            batch_size = pred_scores.shape[0]
            imgsz = (
                torch.tensor(feats[0].shape[2:], device=self.device, dtype=dtype)
                * self.stride[0]
            )
            anchor_points, stride_tensor = make_anchors(feats, self.stride, 0.5)

            targets = torch.cat(
                (batch["batch_idx"].view(-1, 1), batch["cls"].view(-1, 1), batch["bboxes"]), 1
            )
            targets = self.preprocess(targets.to(self.device), batch_size, scale_tensor=imgsz[[1, 0, 1, 0]])
            gt_labels, gt_bboxes = targets.split((1, 4), 2)
            mask_gt = gt_bboxes.sum(2, keepdim=True).gt_(0.0)

            pred_bboxes = self.bbox_decode(anchor_points, pred_distri)
            _, target_bboxes, target_scores, fg_mask, _ = self.assigner(
                pred_scores.detach().sigmoid(),
                (pred_bboxes.detach() * stride_tensor).type(gt_bboxes.dtype),
                anchor_points * stride_tensor,
                gt_labels,
                gt_bboxes,
                mask_gt,
            )
            target_scores_sum = max(target_scores.sum(), 1)

            if self.vfl_enabled:
                loss[1] = compute_varifocal_weighted_cls_loss(
                    pred_scores=pred_scores,
                    target_scores=target_scores.to(dtype),
                    class_weights=self.class_weights,
                    gamma=self.vfl_gamma,
                    alpha=self.vfl_alpha,
                    label_smoothing=self.label_smoothing,
                    hnm_enabled=self.hnm_enabled,
                    hnm_neg_to_pos_ratio=self.hnm_neg_to_pos_ratio,
                    hnm_min_conf=self.hnm_min_conf,
                )
            else:
                loss[1] = self.bce(pred_scores, target_scores.to(dtype)).sum() / target_scores_sum

            if fg_mask.sum():
                target_bboxes /= stride_tensor
                loss[0], loss[2] = self.bbox_loss(
                    pred_distri,
                    pred_bboxes,
                    anchor_points,
                    target_bboxes,
                    target_scores,
                    target_scores_sum,
                    fg_mask,
                )

            loss[0] *= self.hyp.box
            loss[1] *= self.hyp.cls
            loss[2] *= self.hyp.dfl
            return loss.sum() * batch_size, loss.detach()


# ---------------------------------------------------------------------------
# 3. Rare-Queen & Pest Image Oversampler (Single-GPU & DDP-Safe)
# ---------------------------------------------------------------------------


def compute_rare_class_image_weights(
    dataset_labels: Sequence[Dict[str, Any]],
    sampling_cfg: Dict[str, Any],
    class_names: Optional[Union[Dict[Any, str], Sequence[str]]] = None,
) -> np.ndarray:
    """
    Computes per-image oversampling weights from Ultralytics cached label dicts.

    Dynamic YAML mode (when `class_names` is provided or `class_boost_multipliers`
    is present): matches class IDs to canonical names from YAML (`cfg["names"]`)
    and reads boosts from `sampling.class_boost_multipliers` (falling back to
    `sampling.image_boost_multipliers` / `contains_<name>` keys).

    Legacy mode (backward compatible with 2-arg calls):
      - comb_cell_5cls_yolo11n_p2.yaml: class 3 (larva), class 1 (bee_bread)
      - varroa_queen_yolo_p2.yaml: class 1 (queen_bee), 3 (queen_cell), 5 (SHB), 6/7 (ant/wasp)
    """
    boosts = sampling_cfg.get("class_boost_multipliers")
    if not isinstance(boosts, dict):
        boosts = sampling_cfg.get("image_boost_multipliers", {}) or {}

    w_base = float(
        boosts.get(
            "baseline_comb_tile",
            boosts.get("baseline_worker_comb", boosts.get("baseline", 1.0)),
        )
    )
    id_to_name = _normalize_class_names(class_names or sampling_cfg.get("names"))
    weights = np.full(len(dataset_labels), w_base, dtype=np.float64)

    if id_to_name:
        boost_by_id: Dict[int, float] = {}
        for cls_id, name in id_to_name.items():
            if name in boosts:
                boost_by_id[cls_id] = float(boosts[name])
            elif cls_id in boosts:
                boost_by_id[cls_id] = float(boosts[cls_id])
            elif str(cls_id) in boosts:
                boost_by_id[cls_id] = float(boosts[str(cls_id)])
            elif f"contains_{name}" in boosts:
                boost_by_id[cls_id] = float(boosts[f"contains_{name}"])
            elif name in ("ant", "wasp", "wasp_predator") and "contains_ant_or_wasp" in boosts:
                boost_by_id[cls_id] = float(boosts["contains_ant_or_wasp"])
            else:
                boost_by_id[cls_id] = w_base

        for idx, label_dict in enumerate(dataset_labels):
            cls_arr = label_dict.get("cls")
            if cls_arr is None or len(cls_arr) == 0:
                continue
            present = {int(c) for c in np.asarray(cls_arr).reshape(-1)}
            img_w = w_base
            for cls_id in present:
                img_w = max(img_w, boost_by_id.get(cls_id, w_base))
            weights[idx] = img_w
        return weights

    is_comb_5cls = "contains_larva" in boosts or "contains_bee_bread" in boosts
    if is_comb_5cls:
        w_larva = float(boosts.get("contains_larva", 3.5))
        w_bread = float(boosts.get("contains_bee_bread", 2.0))
        for idx, label_dict in enumerate(dataset_labels):
            cls_arr = label_dict.get("cls")
            if cls_arr is None or len(cls_arr) == 0:
                continue
            present = {int(c) for c in np.asarray(cls_arr).reshape(-1)}
            img_w = w_base
            if 3 in present:
                img_w = max(img_w, w_larva)
            if 1 in present:
                img_w = max(img_w, w_bread)
            weights[idx] = img_w
        return weights

    w_queen = float(boosts.get("contains_queen_bee", 8.0))
    w_qcell = float(boosts.get("contains_queen_cell", 4.0))
    w_shb = float(boosts.get("contains_small_hive_beetle", 3.0))
    w_ant_wasp = float(boosts.get("contains_ant_or_wasp", 3.0))

    for idx, label_dict in enumerate(dataset_labels):
        cls_arr = label_dict.get("cls")
        if cls_arr is None or len(cls_arr) == 0:
            continue
        present = {int(c) for c in np.asarray(cls_arr).reshape(-1)}
        img_w = w_base
        if 1 in present:
            img_w = max(img_w, w_queen)
        if 3 in present:
            img_w = max(img_w, w_qcell)
        if 5 in present:
            img_w = max(img_w, w_shb)
        if 6 in present or 7 in present:
            img_w = max(img_w, w_ant_wasp)
        weights[idx] = img_w

    return weights


class DistributedWeightedSampler(Sampler):  # type: ignore[misc]
    """Rank-sharded weighted sampler with replacement for multi-GPU DDP runs."""

    def __init__(
        self,
        weights: Sequence[float],
        num_replicas: int,
        rank: int,
        seed: int = 42,
    ) -> None:
        self.weights = torch.as_tensor(weights, dtype=torch.double)
        self.num_replicas = max(num_replicas, 1)
        self.rank = rank
        self.seed = seed
        self.epoch = 0
        self.num_samples = int(math.ceil(len(self.weights) / self.num_replicas))
        self.total_size = self.num_samples * self.num_replicas

    def set_epoch(self, epoch: int) -> None:
        self.epoch = epoch

    def __iter__(self) -> Iterator[int]:
        gen = torch.Generator()
        gen.manual_seed(self.seed + self.epoch)
        drawn = torch.multinomial(
            self.weights, self.total_size, replacement=True, generator=gen
        ).tolist()
        return iter(drawn[self.rank : self.total_size : self.num_replicas])

    def __len__(self) -> int:
        return self.num_samples


# ---------------------------------------------------------------------------
# 4. Custom Ultralytics DetectionTrainer (Varifocal + Rare-Queen Sampler)
# ---------------------------------------------------------------------------

class _HybridClaheDatasetWrapper:
    """Thin dataset wrapper applying deterministic hybrid luminance CLAHE on train samples."""

    def __init__(
        self,
        base_dataset: Any,
        cfg: Dict[str, Any],
        seed: int = 42,
        bgr_input: bool = False,
    ) -> None:
        self._base = base_dataset
        self._cfg = cfg
        self._seed = int(seed)
        self._bgr_input = bool(bgr_input)
        self._rng: Optional[np.random.Generator] = None
        self._rng_key: Optional[Tuple[int, int]] = None

    def _get_rng(self) -> np.random.Generator:
        pid = os.getpid()
        worker_id = 0
        if torch is not None:
            try:
                worker_info = torch.utils.data.get_worker_info()
            except (AttributeError, RuntimeError):
                worker_info = None
            if worker_info is not None:
                worker_id = int(worker_info.id)
        key = (pid, worker_id)
        if self._rng is None or self._rng_key != key:
            seed_u64 = self._seed % (1 << 64)
            self._rng = np.random.default_rng(
                np.random.SeedSequence([seed_u64, pid, worker_id])
            )
            self._rng_key = key
        return self._rng

    def __len__(self) -> int:
        return len(self._base)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._base, name)

    def __getitem__(self, index: int) -> Any:
        sample = self._base[index]
        if isinstance(sample, dict) and "img" in sample:
            img = sample["img"]
            if torch is not None and isinstance(img, torch.Tensor) and img.ndim == 3:
                chw = img.detach().cpu().numpy()
                is_unit = bool(
                    img.is_floating_point() and chw.size > 0 and float(chw.max()) <= 1.0
                )
                hwc = np.transpose(chw, (1, 2, 0))
                if self._bgr_input and hwc.shape[2] == 3:
                    hwc = hwc[..., ::-1]
                hwc_u8 = (
                    np.clip(np.round(hwc * 255.0), 0, 255).astype(np.uint8)
                    if is_unit
                    else np.clip(hwc, 0, 255).astype(np.uint8)
                )
                aug_u8 = apply_hybrid_clahe_augmentation(
                    hwc_u8, self._cfg, rng=self._get_rng()
                )
                if self._bgr_input and aug_u8.ndim == 3 and aug_u8.shape[2] == 3:
                    aug_u8 = aug_u8[..., ::-1]
                work_dtype = np.float64 if img.dtype == torch.float64 else np.float32
                aug_chw = np.ascontiguousarray(
                    np.transpose(
                        aug_u8.astype(work_dtype) / (255.0 if is_unit else 1.0),
                        (2, 0, 1),
                    )
                )
                updated = dict(sample)
                updated["img"] = torch.from_numpy(aug_chw).to(
                    device=img.device, dtype=img.dtype
                )
                return updated
            if isinstance(img, np.ndarray) and img.ndim == 3:
                is_float = bool(np.issubdtype(img.dtype, np.floating))
                is_unit = bool(is_float and img.size > 0 and float(img.max()) <= 1.0)
                hwc = (
                    img[..., ::-1]
                    if (self._bgr_input and img.shape[2] == 3)
                    else img
                )
                hwc_u8 = (
                    np.clip(np.round(hwc * 255.0), 0, 255).astype(np.uint8)
                    if is_unit
                    else np.clip(hwc, 0, 255).astype(np.uint8)
                )
                aug_u8 = apply_hybrid_clahe_augmentation(
                    hwc_u8, self._cfg, rng=self._get_rng()
                )
                aug_hwc = (
                    aug_u8[..., ::-1]
                    if (self._bgr_input and aug_u8.ndim == 3 and aug_u8.shape[2] == 3)
                    else aug_u8
                )
                if is_unit:
                    work_dtype = np.float64 if img.dtype == np.float64 else np.float32
                    aug_out = np.ascontiguousarray(
                        (aug_hwc.astype(work_dtype) / 255.0).astype(img.dtype, copy=False)
                    )
                else:
                    aug_out = np.ascontiguousarray(aug_hwc.astype(img.dtype, copy=False))
                updated = dict(sample)
                updated["img"] = aug_out
                return updated
        return sample


if DetectionTrainer is not None:

    class BeeVisionFocalTrainer(DetectionTrainer):  # type: ignore[misc]
        """
        Subclasses Ultralytics DetectionTrainer to inject:
          - VarifocalWeightedV8DetectionLoss
          - Rare-queen / pest / egg WeightedRandomSampler
          - Hybrid luminance CLAHE augmentation hook (`aug.clahe_aug_prob > 0`)
        """

        def __init__(
            self,
            beevision_cfg: Dict[str, Any],
            overrides: Optional[Dict[str, Any]] = None,
            **kwargs: Any,
        ) -> None:
            self.beevision_cfg = beevision_cfg
            self._clahe_rng = np.random.default_rng(
                int(beevision_cfg.get("experiment", {}).get("seed", 42))
            )
            super().__init__(overrides=overrides, **kwargs)

        def apply_train_clahe(self, rgb: np.ndarray) -> np.ndarray:
            """Hook applying stochastic luminance CLAHE configured by `aug` YAML."""
            return apply_hybrid_clahe_augmentation(
                rgb,
                self.beevision_cfg,
                rng=self._clahe_rng,
            )

        def get_model(
            self,
            cfg: Optional[Any] = None,
            weights: Optional[Any] = None,
            verbose: bool = True,
        ) -> Any:
            model = super().get_model(cfg=cfg, weights=weights, verbose=verbose)
            loss_cfg = self.beevision_cfg.get("loss", {})
            nc = int(self.beevision_cfg.get("nc", 8))
            class_names = self.beevision_cfg.get("names")

            def _custom_init_criterion() -> VarifocalWeightedV8DetectionLoss:
                return VarifocalWeightedV8DetectionLoss(
                    model,
                    loss_cfg=loss_cfg,
                    nc=nc,
                    class_names=class_names,
                )

            model.init_criterion = _custom_init_criterion
            return model

        def get_dataloader(
            self,
            dataset_path: str,
            batch_size: int = 16,
            rank: int = 0,
            mode: str = "train",
        ) -> Any:
            sampling_cfg = self.beevision_cfg.get("sampling", {})
            aug_cfg = _get_aug_cfg(self.beevision_cfg)
            clahe_prob = float(aug_cfg.get("clahe_aug_prob", 0.0))
            use_sampler = mode == "train" and bool(sampling_cfg.get("weighted_image_sampler", False))
            use_clahe = mode == "train" and clahe_prob > 0.0

            if not use_sampler and not use_clahe:
                return super().get_dataloader(dataset_path, batch_size, rank, mode)

            dataset = self.build_dataset(dataset_path, mode=mode, batch=batch_size)
            seed = int(self.beevision_cfg.get("experiment", {}).get("seed", 42))

            if use_sampler:
                weights = compute_rare_class_image_weights(
                    dataset.labels,
                    sampling_cfg,
                    class_names=self.beevision_cfg.get("names"),
                )
                if rank == -1 or self.world_size <= 1:
                    gen = torch.Generator()
                    gen.manual_seed(seed)
                    sampler: Optional[Sampler] = WeightedRandomSampler(
                        weights=torch.as_tensor(weights, dtype=torch.double),
                        num_samples=len(dataset),
                        replacement=True,
                        generator=gen,
                    )
                else:
                    sampler = DistributedWeightedSampler(
                        weights=weights,
                        num_replicas=self.world_size,
                        rank=rank,
                        seed=seed,
                    )
            else:
                sampler = None

            wrapped_dataset = (
                _HybridClaheDatasetWrapper(
                    dataset,
                    self.beevision_cfg,
                    seed=seed + max(rank, 0),
                    bgr_input=True,
                )
                if use_clahe
                else dataset
            )

            workers = min(int(self.args.workers), 8)
            loader = DataLoader(
                dataset=wrapped_dataset,
                batch_size=min(batch_size, len(wrapped_dataset)),
                sampler=sampler,
                shuffle=(sampler is None),
                num_workers=workers,
                pin_memory=True,
                collate_fn=getattr(dataset, "collate_fn", None),
            )
            loader.reset = lambda: None  # type: ignore[attr-defined]
            return loader


# ---------------------------------------------------------------------------
# 5. PRD-02 / PRD-06 Release Gate Audit & ONNX Opset 17 Export
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class GateEvaluationReport:
    overall_map50: float
    queen_precision: float
    queen_recall: float
    small_pest_map50: float
    passed_all_gates: bool
    failed_checks: Tuple[str, ...]
    exported_onnx_path: Optional[str] = None
    details: Dict[str, Any] = field(default_factory=dict)


def _compute_f1(precision: float, recall: float) -> float:
    denom = precision + recall
    return (2.0 * precision * recall / denom) if denom > 0.0 else 0.0


def evaluate_release_gates(
    val_metrics: Any,
    gates_cfg: Dict[str, Any],
    class_names: Optional[Union[Dict[Any, str], Sequence[str]]] = None,
) -> GateEvaluationReport:
    """
    Evaluates validation results dynamically against YAML `release_gates`.
    Supports legacy `varroa_queen_yolo_p2.yaml` / `comb_cell_5cls_yolo11n_p2.yaml`
    AND PRD-15 Pass 1 / Pass 2 / Pass 3 configs (`min_comb_macro_f1`,
    `min_larvae_accuracy`, `min_varroa_f1_hd`, `<class>_map50_min`, etc.).
    """
    box = val_metrics.box
    overall_map50 = float(getattr(box, "map50", 0.0))

    ap_class_index = list(getattr(box, "ap_class_index", []))
    p_arr = np.asarray(getattr(box, "p", []), dtype=np.float64)
    r_arr = np.asarray(getattr(box, "r", []), dtype=np.float64)
    ap50_arr = np.asarray(getattr(box, "ap50", []), dtype=np.float64)

    idx_map = {int(cls_id): pos for pos, cls_id in enumerate(ap_class_index)}
    id_to_name = _normalize_class_names(class_names)
    name_to_id = {name: cls_id for cls_id, name in id_to_name.items()}

    def _class_metric(cls_id: Optional[int], arr: np.ndarray) -> float:
        if cls_id is None:
            return 0.0
        pos = idx_map.get(cls_id)
        return float(arr[pos]) if (pos is not None and pos < arr.size) else 0.0

    queen_cls_id = name_to_id.get("queen_bee", 1 if not id_to_name else None)
    queen_p = _class_metric(queen_cls_id, p_arr)
    queen_r = _class_metric(queen_cls_id, r_arr)

    if id_to_name:
        pest_ids = [
            name_to_id[n]
            for n in ("small_hive_beetle", "ant", "wasp_predator", "varroa_mite", "deformed_wing_bee")
            if n in name_to_id
        ]
    else:
        pest_ids = [5, 6, 7]
    pest_ap50s = [
        float(ap50_arr[idx_map[c]])
        for c in pest_ids
        if c in idx_map and idx_map[c] < ap50_arr.size
    ]
    small_pest_map50 = float(np.mean(pest_ap50s)) if pest_ap50s else 0.0

    failed: List[str] = []
    details: Dict[str, Any] = {}

    if "overall_map50_min" in gates_cfg:
        thresh = float(gates_cfg["overall_map50_min"])
        details["overall_map50"] = round(overall_map50, 4)
        if overall_map50 < thresh:
            failed.append(f"overall_map50={overall_map50:.4f} < {thresh}")

    if "queen_bee_precision_min" in gates_cfg:
        thresh = float(gates_cfg["queen_bee_precision_min"])
        details["queen_bee_precision"] = round(queen_p, 4)
        if queen_p < thresh:
            failed.append(f"queen_precision={queen_p:.4f} < {thresh}")

    if "queen_bee_recall_min" in gates_cfg:
        thresh = float(gates_cfg["queen_bee_recall_min"])
        details["queen_bee_recall"] = round(queen_r, 4)
        if queen_r < thresh:
            failed.append(f"queen_recall={queen_r:.4f} < {thresh}")

    if "small_pest_map50_min" in gates_cfg:
        thresh = float(gates_cfg["small_pest_map50_min"])
        details["small_pest_map50"] = round(small_pest_map50, 4)
        if small_pest_map50 < thresh:
            failed.append(f"small_pest_map50={small_pest_map50:.4f} < {thresh}")

    if "min_comb_macro_f1" in gates_cfg:
        thresh = float(gates_cfg["min_comb_macro_f1"])
        explicit_macro_f1 = getattr(val_metrics, "macro_f1", getattr(box, "macro_f1", None))
        if explicit_macro_f1 is not None:
            macro_f1 = float(explicit_macro_f1)
        else:
            f1s = [
                _compute_f1(float(p_arr[pos]), float(r_arr[pos]))
                for pos in range(min(p_arr.size, r_arr.size))
            ]
            macro_f1 = float(np.mean(f1s)) if f1s else 0.0
        details["comb_macro_f1"] = round(macro_f1, 4)
        if macro_f1 < thresh:
            failed.append(f"comb_macro_f1={macro_f1:.4f} < {thresh}")

    if "min_larvae_accuracy" in gates_cfg:
        thresh = float(gates_cfg["min_larvae_accuracy"])
        explicit_larvae_acc = getattr(
            val_metrics, "larvae_accuracy", getattr(box, "larvae_accuracy", None)
        )
        if explicit_larvae_acc is not None:
            larvae_acc = float(explicit_larvae_acc)
        else:
            larvae_id = name_to_id.get("larvae", name_to_id.get("larva"))
            larvae_acc = _class_metric(larvae_id, r_arr)
        details["larvae_accuracy"] = round(larvae_acc, 4)
        if larvae_acc < thresh:
            failed.append(f"larvae_accuracy={larvae_acc:.4f} < {thresh}")

    if "min_varroa_f1_hd" in gates_cfg:
        thresh = float(gates_cfg["min_varroa_f1_hd"])
        explicit_varroa_f1 = getattr(
            val_metrics, "varroa_f1_hd", getattr(box, "varroa_f1_hd", None)
        )
        if explicit_varroa_f1 is not None:
            varroa_f1 = float(explicit_varroa_f1)
        else:
            varroa_id = name_to_id.get("varroa_mite", name_to_id.get("varroa"))
            vp = _class_metric(varroa_id, p_arr)
            vr = _class_metric(varroa_id, r_arr)
            varroa_f1 = _compute_f1(vp, vr)
        details["varroa_f1_hd"] = round(varroa_f1, 4)
        if varroa_f1 < thresh:
            failed.append(f"varroa_f1_hd={varroa_f1:.4f} < {thresh}")

    # Dynamic per-class `<class_name>_map50_min` gates
    for key, raw_thresh in gates_cfg.items():
        if key in ("overall_map50_min", "small_pest_map50_min") or not key.endswith("_map50_min"):
            continue
        cls_name = key[: -len("_map50_min")]
        if cls_name in name_to_id:
            cls_ap50 = _class_metric(name_to_id[cls_name], ap50_arr)
            thresh = float(raw_thresh)
            details[f"{cls_name}_map50"] = round(cls_ap50, 4)
            if cls_ap50 < thresh:
                failed.append(f"{cls_name}_map50={cls_ap50:.4f} < {thresh}")

    return GateEvaluationReport(
        overall_map50=round(overall_map50, 4),
        queen_precision=round(queen_p, 4),
        queen_recall=round(queen_r, 4),
        small_pest_map50=round(small_pest_map50, 4),
        passed_all_gates=(len(failed) == 0),
        failed_checks=tuple(failed),
        details=details,
    )


def build_trainer_overrides(
    cfg: Dict[str, Any],
    data_yaml: Path,
    stage: str,
    weights_override: Optional[str],
    project_dir: Path,
    device: str,
) -> Dict[str, Any]:
    """Maps varroa_queen_yolo_p2.yaml into Ultralytics trainer arguments."""
    stage_key = "stage1_base" if stage == "stage1" else "stage2_kenya_finetune"
    st = cfg["training"][stage_key]
    aug = _get_aug_cfg(cfg)
    loss_cfg = cfg["loss"]
    inf_cfg = cfg["inference"]
    model_cfg = cfg["model"]

    model_arg = weights_override or (
        model_cfg["architecture_yaml"]
        if stage == "stage1"
        else str(project_dir / "stage1_base" / "weights" / "best.pt")
    )

    overrides: Dict[str, Any] = {
        "model": model_arg,
        "data": str(data_yaml),
        "imgsz": int(model_cfg["imgsz"]),
        "epochs": int(st["epochs"]),
        "batch": int(st["batch"]),
        "optimizer": st["optimizer"],
        "lr0": float(st["lr0"]),
        "lrf": float(st["lrf"]),
        "weight_decay": float(st["weight_decay"]),
        "cos_lr": bool(st.get("cos_lr", True)),
        "patience": int(st["patience"]),
        "close_mosaic": int(st.get("close_mosaic", 15)),
        "seed": int(cfg["experiment"]["seed"]),
        "deterministic": bool(cfg["experiment"].get("deterministic", True)),
        "device": device,
        "project": str(project_dir),
        "name": stage_key,
        "exist_ok": True,
        "box": float(loss_cfg["box"]),
        "cls": float(loss_cfg["cls"]),
        "dfl": float(loss_cfg["dfl"]),
        "hsv_h": float(aug["hsv_h"]),
        "hsv_s": float(aug["hsv_s"]),
        "hsv_v": float(aug["hsv_v"]),
        "degrees": float(aug["degrees"]),
        "translate": float(aug["translate"]),
        "scale": float(aug["scale"]),
        "shear": float(aug["shear"]),
        "perspective": float(aug["perspective"]),
        "flipud": float(aug["flipud"]),
        "fliplr": float(aug["fliplr"]),
        "mosaic": float(aug["mosaic"]),
        "mixup": float(aug["mixup"]),
        "copy_paste": float(aug["copy_paste"]),
        "erasing": float(aug["erasing"]),
        "max_det": int(inf_cfg.get("max_det", 1200)),
        "iou": float(inf_cfg.get("nms_iou", 0.45)),
        "agnostic_nms": bool(inf_cfg.get("agnostic_nms", False)),
    }

    if "workers" in st:
        overrides["workers"] = int(st["workers"])
    if "warmup_epochs" in st:
        overrides["warmup_epochs"] = float(st["warmup_epochs"])
    if "amp" in st:
        overrides["amp"] = bool(st["amp"])
    if "freeze_backbone_layers" in st:
        overrides["freeze"] = int(st["freeze_backbone_layers"])

    if stage == "stage1" and not weights_override:
        pretrained = Path(model_cfg.get("pretrained_weights", ""))
        if pretrained.is_file():
            overrides["pretrained"] = str(pretrained)

    return overrides


# ---------------------------------------------------------------------------
# 6. CPU Self-Check & CLI Entry Point
# ---------------------------------------------------------------------------


def run_dry_run_unit_check(cfg: Dict[str, Any]) -> int:
    """
    Verifies Varifocal per-class loss gradients and rare-queen oversampling
    weights on CPU without requiring the full Kenyan image dataset.
    """
    if torch is None:
        print("PyTorch is required for --dry-run-unit-check.", file=sys.stderr)
        return 1

    nc = int(cfg["nc"])
    weight_vec = _resolve_per_class_weights(cfg["loss"], nc=nc, class_names=cfg.get("names"))
    weights = torch.tensor(weight_vec, dtype=torch.float32)

    logits = torch.zeros((2, 128, nc), dtype=torch.float32, requires_grad=True)
    targets = torch.zeros((2, 128, nc), dtype=torch.float32)
    targets[0, 0, 0] = 0.85
    targets[0, 1, 1] = 0.85

    loss = compute_varifocal_weighted_cls_loss(
        pred_scores=logits,
        target_scores=targets,
        class_weights=weights,
        gamma=float(cfg["loss"]["classification_focal"]["gamma"]),
        alpha=float(cfg["loss"]["classification_focal"]["alpha"]),
        label_smoothing=float(cfg["loss"]["classification_focal"]["label_smoothing"]),
        hnm_enabled=bool(cfg["loss"]["hard_negative_mining"]["enabled"]),
    )
    loss.backward()
    assert logits.grad is not None
    grad_worker = float(logits.grad[0, 0, 0].abs().item())
    grad_queen = float(logits.grad[0, 1, 1].abs().item())
    assert grad_queen > grad_worker * 10.0, (
        f"Expected queen_bee gradient >> bee_body gradient, got {grad_queen} vs {grad_worker}"
    )

    mock_labels = [
        {"cls": np.array([[0], [0], [0]])},
        {"cls": np.array([[0], [1]])},
        {"cls": np.array([[0], [3]])},
        {"cls": np.array([[0], [5]])},
        {"cls": np.array([[6]])},
    ]
    img_w = compute_rare_class_image_weights(mock_labels, cfg["sampling"])
    assert img_w.tolist() == [1.0, 8.0, 4.0, 3.0, 3.0], f"Unexpected weights: {img_w}"

    print(
        json.dumps(
            {
                "dry_run_status": "PASSED",
                "varifocal_loss": round(float(loss.item()), 4),
                "queen_to_worker_grad_ratio": round(grad_queen / max(grad_worker, 1e-8), 2),
                "sampler_weights": img_w.tolist(),
            },
            indent=2,
        )
    )
    return 0


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Train BeeVision v3.0 YOLO11n-P2 with Varifocal Weighted Loss"
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("ml/beehealth_ai/configs/varroa_queen_yolo_p2.yaml"),
    )
    parser.add_argument(
        "--stage",
        choices=("stage1", "stage2"),
        default="stage1",
        help="stage1=base training; stage2=Kenyan hive-disjoint fine-tune (lr=3e-5, frozen backbone)",
    )
    parser.add_argument(
        "--weights",
        type=str,
        default=None,
        help="Optional checkpoint path (required for stage2 if not using default stage1 best.pt)",
    )
    parser.add_argument(
        "--project",
        type=Path,
        default=Path("runs/beevision_v3_yolo11n_p2"),
    )
    parser.add_argument("--device", type=str, default="0")
    parser.add_argument("--export-onnx", action="store_true")
    parser.add_argument(
        "--dry-run-unit-check",
        action="store_true",
        help="Run CPU verification of Varifocal gradients and rare-queen oversampler without training.",
    )
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    cfg = load_yaml_config(args.config)

    if args.dry_run_unit_check:
        return run_dry_run_unit_check(cfg)

    if DetectionTrainer is None or torch is None:
        raise RuntimeError(
            "Both `torch` and `ultralytics` must be installed to run YOLO11n-P2 training."
        )

    disjoint_info = verify_split_disjointness(
        dataset_root=Path(cfg["path"]),
        train_rel=cfg["train"],
        val_rel=cfg["val"],
    )
    print(f"[PRD-06 Split Audit] {json.dumps(disjoint_info)}")

    data_yaml = write_ultralytics_data_yaml(
        cfg, args.project / f"{args.stage}_dataset.yaml"
    )
    overrides = build_trainer_overrides(
        cfg=cfg,
        data_yaml=data_yaml,
        stage=args.stage,
        weights_override=args.weights,
        project_dir=args.project,
        device=args.device,
    )

    trainer = BeeVisionFocalTrainer(beevision_cfg=cfg, overrides=overrides)
    trainer.train()

    from ultralytics import YOLO

    best_pt = Path(trainer.best)
    best_model = YOLO(str(best_pt))
    val_metrics = best_model.val(
        data=str(data_yaml),
        imgsz=int(cfg["model"]["imgsz"]),
        max_det=int(cfg["inference"].get("max_det", 1200)),
        iou=float(cfg["inference"].get("nms_iou", 0.45)),
        device=args.device,
    )
    report = evaluate_release_gates(
        val_metrics,
        cfg["release_gates"],
        class_names=cfg.get("names"),
    )

    exported_onnx: Optional[str] = None
    if args.export_onnx and report.passed_all_gates:
        exp_cfg = cfg["export_and_quantization"]
        exported_onnx = str(
            best_model.export(
                format="onnx",
                opset=int(exp_cfg.get("onnx_opset", 17)),
                simplify=bool(exp_cfg.get("simplify", True)),
                dynamic=bool(exp_cfg.get("dynamic_batch", False)),
                imgsz=int(cfg["model"]["imgsz"]),
            )
        )

    final_report = GateEvaluationReport(
        overall_map50=report.overall_map50,
        queen_precision=report.queen_precision,
        queen_recall=report.queen_recall,
        small_pest_map50=report.small_pest_map50,
        passed_all_gates=report.passed_all_gates,
        failed_checks=report.failed_checks,
        exported_onnx_path=exported_onnx,
        details=report.details,
    )
    report_path = args.project / f"{args.stage}_release_gate_report.json"
    report_path.write_text(json.dumps(asdict(final_report), indent=2), encoding="utf-8")
    print(json.dumps(asdict(final_report), indent=2))

    return 0 if final_report.passed_all_gates else 2


if __name__ == "__main__":
    sys.exit(main())
