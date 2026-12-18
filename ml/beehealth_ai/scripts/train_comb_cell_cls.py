"""
FrameSense Layer-2 7-Class Comb Cell Classifier Trainer (FS-CELL-v3.0)
======================================================================
Driven directly by `ml/beehealth_ai/configs/comb_cell_cls_v3.yaml`.

Implements:
  1. Compact dual-head `mobilenetv3_small_100` (width_mult=0.75, 64x64 RGB):
       - Primary 7-class head (CELL_CLASS_NAMES)
       - Auxiliary 8-class clinical sub-label head (egg & suspected_disease_cell)
  2. Fold-isolated Cui et al. (2019) Effective-Number Class-Balanced Multi-Class
     Focal Loss (gamma=2.0, label_smoothing=0.03) + priority multipliers + aux CE.
  3. Egg-safe augmentations: 360-degree rotation, mild shift/scale, dryland color
     jitter, and Central-40%-Protected RandomErasing (disabled on egg & larva).
  4. WeightedRandomSampler + 2.5x hard-negative upsampling.
  5. Post-hoc per-class LBFGS Temperature Scaling on held-out calibration hives
     with 10-bin ECE & Brier score verification.
  6. Dynamic-batch ONNX opset-17 export (`input_crops: [N, 3, 64, 64]`,
     `primary_logits`, `sub_label_logits`) + FS-CELL-v3.0 release-gate report.

Requires PyTorch + timm + torchvision on a CUDA/CPU training host.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import random
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
import yaml

from ml.beehealth_ai.beehealth.cell_analyzer import (
    CELL_CLASS_NAMES,
    CELL_CLASS_TO_IDX,
)


def compute_effective_number_weights(
    class_counts: Sequence[int],
    beta: float = 0.999,
    priority_multipliers: Optional[Dict[int, float]] = None,
) -> np.ndarray:
    """
    Cui et al. (2019) Class-Balanced Effective-Number weights computed strictly
    inside a single training fold:
        w_c = (1 - beta) / (1 - beta^n_c) * priority_c
    Normalized so mean(w) = 1.0.
    """
    counts = np.maximum(np.asarray(class_counts, dtype=np.float64), 1.0)
    eff_num = 1.0 - np.power(beta, counts)
    weights = (1.0 - beta) / np.maximum(eff_num, 1e-12)
    if priority_multipliers:
        for idx, mult in priority_multipliers.items():
            if 0 <= int(idx) < len(weights):
                weights[int(idx)] *= float(mult)
    weights = weights / np.maximum(np.mean(weights), 1e-12)
    return weights.astype(np.float32)


def compute_ece_and_brier(
    probs: np.ndarray,
    targets: np.ndarray,
    n_bins: int = 10,
) -> Tuple[float, float]:
    """Computes 10-bin Expected Calibration Error (ECE) and multi-class Brier score."""
    probs = np.asarray(probs, dtype=np.float64)
    targets = np.asarray(targets, dtype=np.int64)
    n, k = probs.shape
    if n == 0:
        return 0.0, 0.0

    # Multi-class Brier score
    one_hot = np.zeros((n, k), dtype=np.float64)
    one_hot[np.arange(n), targets] = 1.0
    brier = float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))

    # Top-label 10-bin ECE
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == targets).astype(np.float64)

    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for i in range(n_bins):
        lo, hi = bin_edges[i], bin_edges[i + 1]
        mask = (confidences > lo) & (confidences <= hi) if i > 0 else (confidences >= lo) & (confidences <= hi)
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(accuracies[mask])) - float(np.mean(confidences[mask])))
    return float(ece), brier


def apply_central_protected_erasing(
    img_chw: np.ndarray,
    class_idx: int,
    *,
    prob: float = 0.15,
    scale: Tuple[float, float] = (0.02, 0.08),
    protect_central_roi_fraction: float = 0.40,
    disable_for_classes: Sequence[int] = (0, 1),
    rng: Optional[np.random.Generator] = None,
) -> np.ndarray:
    """
    Egg-safe RandomErasing:
      - Disabled completely for classes in `disable_for_classes` (egg=0, healthy_larva=1)
      - Rejects any erasing box that overlaps the central 40% cell-floor ROI.
    """
    if class_idx in disable_for_classes:
        return img_chw
    gen = rng if rng is not None else np.random.default_rng()
    if float(gen.random()) >= prob:
        return img_chw

    _, h, w = img_chw.shape
    area = h * w
    margin_h = (1.0 - protect_central_roi_fraction) * 0.5
    margin_w = (1.0 - protect_central_roi_fraction) * 0.5
    roi_y1, roi_y2 = int(round(h * margin_h)), int(round(h * (1.0 - margin_h)))
    roi_x1, roi_x2 = int(round(w * margin_w)), int(round(w * (1.0 - margin_w)))

    out = img_chw.copy()
    for _ in range(12):
        target_area = float(gen.uniform(scale[0], scale[1])) * area
        aspect = float(gen.uniform(0.5, 2.0))
        eh = max(2, int(round(math.sqrt(target_area * aspect))))
        ew = max(2, int(round(math.sqrt(target_area / aspect))))
        if eh >= h or ew >= w:
            continue
        ey = int(gen.integers(0, h - eh + 1))
        ex = int(gen.integers(0, w - ew + 1))
        # Reject if erasing box intersects central protected cell floor
        intersects_center = not (
            (ex + ew) <= roi_x1 or ex >= roi_x2 or (ey + eh) <= roi_y1 or ey >= roi_y2
        )
        if intersects_center:
            continue
        out[:, ey : ey + eh, ex : ex + ew] = 0.0
        return out
    return out


def build_onnx_export_spec(aux_enabled: bool, opset: int = 17) -> Dict[str, Any]:
    """
    Returns the deterministic ONNX export contract for comb_cell_cls_v3:
      - aux_enabled=True  -> 2 outputs (`primary_logits`, `sub_label_logits`)
      - aux_enabled=False -> 1 output (`primary_logits`) wrapped via PrimaryOnlyOnnxWrapper
    """
    output_names = (
        ["primary_logits", "sub_label_logits"] if aux_enabled else ["primary_logits"]
    )
    dynamic_axes: Dict[str, Dict[int, str]] = {
        "input_crops": {0: "batch_size"},
        "primary_logits": {0: "batch_size"},
    }
    if aux_enabled:
        dynamic_axes["sub_label_logits"] = {0: "batch_size"}
    return {
        "opset_version": int(opset),
        "input_names": ["input_crops"],
        "output_names": output_names,
        "dynamic_axes": dynamic_axes,
        "wrap_primary_only": not aux_enabled,
    }


def evaluate_fs_cell_release_gates(
    metrics: Dict[str, Any],
    cfg: Dict[str, Any],
) -> Tuple[bool, List[str]]:
    """
    Evaluates measured validation/calibration metrics against FS-CELL-v3.0
    Section 5.2 hard production release gates defined in `comb_cell_cls_v3.yaml`.
    """
    gates = cfg.get("release_gates") or {}
    calib_cfg = cfg.get("calibration") or {}
    failures: List[str] = []
    evaluated = 0

    checks = [
        ("stage2b_macro_f1", "stage2b_macro_f1_min", 0.90, "min"),
        ("egg_precision_at_080", "egg_precision_at_080_min", 0.92, "min"),
        ("egg_recall_at_080", "egg_recall_at_080_min", 0.82, "min"),
        ("suspected_disease_recall", "suspected_disease_recall_min", 0.88, "min"),
        ("suspected_disease_precision", "suspected_disease_precision_min", 0.85, "min"),
        ("ece_10bin", "ece_10bin_max", 0.04, "max"),
        ("int8_macro_f1_drop", "int8_macro_f1_drop_max", 0.01, "max"),
    ]
    for metric_key, gate_key, default_thr, mode in checks:
        if metric_key not in metrics or metrics[metric_key] is None:
            continue
        evaluated += 1
        val = float(metrics[metric_key])
        thr = float(gates.get(gate_key, default_thr))
        if not math.isfinite(val):
            failures.append(f"{metric_key} is non-finite ({val})")
        elif mode == "min" and val < thr:
            failures.append(f"{metric_key}={val:.4f} < {thr:.4f}")
        elif mode == "max" and val > thr:
            failures.append(f"{metric_key}={val:.4f} > {thr:.4f}")

    if "brier_improved" in metrics and metrics["brier_improved"] is not None:
        evaluated += 1
        if bool(calib_cfg.get("require_strict_brier_improvement", True)) and not bool(
            metrics["brier_improved"]
        ):
            failures.append("brier_improved=False (post-T Brier score did not strictly improve)")

    if evaluated == 0:
        failures.append("no release-gate metrics provided")

    return (len(failures) == 0), failures


def _run_torch_training(cfg: Dict[str, Any], manifest_path: Path, fold: int, out_dir: Path, stage: str) -> None:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
    import timm
    from PIL import Image, ImageOps
    from torchvision import transforms

    seed = int(cfg["experiment"]["seed"])
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ds_cfg = cfg["dataset"]
    root_dir = Path(ds_cfg["root_dir"])
    num_classes = int(ds_cfg["num_classes"])
    aux_enabled = bool(ds_cfg.get("auxiliary_sub_labels", {}).get("enabled", True))
    aux_names = ds_cfg.get("auxiliary_sub_labels", {}).get("names", {})
    sub_label_to_idx = {str(v): int(k) for k, v in aux_names.items()}

    norm_mean = ds_cfg["crop_spec"]["normalization"]["mean"]
    norm_std = ds_cfg["crop_spec"]["normalization"]["std"]
    aug_cfg = cfg["augmentation"]["train"]
    erasing_cfg = aug_cfg.get("random_erasing", {})

    # Load exported QA manifest (supports cell_dataset_qa.py `export` schema)
    all_records: List[Dict[str, Any]] = []
    with manifest_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                all_records.append(json.loads(line))

    def _is_calib(r: Dict[str, Any]) -> bool:
        return bool(r.get("is_calibration_hive")) or r.get("split") == "calibration" or int(r.get("fold", r.get("cv_fold", -1))) == -1

    def _fold_of(r: Dict[str, Any]) -> int:
        return int(r.get("fold", r.get("cv_fold", -1)))

    def _label_of(r: Dict[str, Any]) -> str:
        return str(r.get("label") or r.get("primary_label"))

    train_recs = [r for r in all_records if not _is_calib(r) and _fold_of(r) != fold]
    val_recs = [r for r in all_records if not _is_calib(r) and _fold_of(r) == fold]
    calib_recs = [r for r in all_records if _is_calib(r)]

    if not train_recs or not val_recs:
        raise ValueError(f"Fold {fold} has empty train ({len(train_recs)}) or val ({len(val_recs)}) split.")

    train_tf = transforms.Compose([
        transforms.Resize((64, 64)),
        transforms.RandomRotation(degrees=float(aug_cfg["random_rotation_360"]["degrees"])),
        transforms.RandomHorizontalFlip(p=float(aug_cfg["horizontal_flip_prob"])),
        transforms.RandomVerticalFlip(p=float(aug_cfg["vertical_flip_prob"])),
        transforms.RandomAffine(
            degrees=0,
            translate=(
                float(aug_cfg["random_shift_scale"]["translate_limit"]),
                float(aug_cfg["random_shift_scale"]["translate_limit"]),
            ),
            scale=(
                1.0 - float(aug_cfg["random_shift_scale"]["scale_limit"]),
                1.0 + float(aug_cfg["random_shift_scale"]["scale_limit"]),
            ),
        ),
        transforms.ColorJitter(
            brightness=(0.75, 1.25),
            contrast=(0.75, 1.25),
            saturation=(0.85, 1.15),
            hue=(-0.015, 0.015),
        ),
        transforms.ToTensor(),
        transforms.Normalize(mean=norm_mean, std=norm_std),
    ])

    eval_tf = transforms.Compose([
        transforms.Resize((64, 64)),
        transforms.ToTensor(),
        transforms.Normalize(mean=norm_mean, std=norm_std),
    ])

    class CellCropDataset(Dataset):
        def __init__(self, records: Sequence[Dict[str, Any]], is_train: bool) -> None:
            self.records = list(records)
            self.is_train = is_train

        def __len__(self) -> int:
            return len(self.records)

        def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int, int]:
            rec = self.records[idx]
            img_path = Path(rec.get("crop_path") or rec["image_path"])
            if not img_path.is_absolute():
                img_path = root_dir / img_path
            with Image.open(img_path) as raw_img:
                img = ImageOps.exif_transpose(raw_img).convert("RGB")
            label_idx = CELL_CLASS_TO_IDX[_label_of(rec)]
            sub_idx = sub_label_to_idx.get(str(rec.get("sub_label") or "none"), 0)

            tensor = train_tf(img) if self.is_train else eval_tf(img)
            if self.is_train and erasing_cfg.get("enabled", False):
                arr = apply_central_protected_erasing(
                    tensor.numpy(),
                    label_idx,
                    prob=float(erasing_cfg.get("prob", 0.15)),
                    scale=tuple(erasing_cfg.get("scale", [0.02, 0.08])),
                    protect_central_roi_fraction=float(erasing_cfg.get("protect_central_roi_fraction", 0.40)),
                    disable_for_classes=erasing_cfg.get("disable_for_classes", [0, 1]),
                )
                tensor = torch.from_numpy(arr)
            return tensor, label_idx, sub_idx

    def _resolve_backbone_with_width_mult(backbone_name: str, width_mult: Optional[float]) -> str:
        """Map config width_mult (e.g. 0.75 on mobilenetv3_small_100) to the matching timm width variant."""
        if width_mult is None or abs(float(width_mult) - 1.0) < 1e-6:
            return backbone_name
        pct = int(round(float(width_mult) * 100))
        if backbone_name.endswith("_100"):
            candidate = f"{backbone_name[:-4]}_{pct:03d}"
            if hasattr(timm, "is_model") and timm.is_model(candidate):
                return candidate
        return backbone_name

    class DualHeadCombCellNet(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            m_cfg = cfg["model"]
            resolved_backbone = _resolve_backbone_with_width_mult(
                str(m_cfg["backbone"]),
                m_cfg.get("width_mult"),
            )
            self.resolved_backbone = resolved_backbone
            self.backbone = timm.create_model(
                resolved_backbone,
                pretrained=bool(m_cfg["timm_kwargs"].get("pretrained", True)),
                num_classes=0,
                global_pool=m_cfg.get("global_pool", "avg"),
                drop_rate=float(m_cfg["timm_kwargs"].get("drop_rate", 0.20)),
                drop_path_rate=float(m_cfg["timm_kwargs"].get("drop_path_rate", 0.10)),
            )
            in_feat = self.backbone.num_features
            self.classifier = nn.Linear(in_feat, num_classes)
            self.auxiliary_sub_label = (
                nn.Linear(in_feat, int(m_cfg["heads"]["auxiliary_sub_label"]["out_features"]))
                if aux_enabled
                else None
            )

        def forward(self, x: torch.Tensor) -> Tuple[torch.Tensor, Optional[torch.Tensor]]:
            feats = self.backbone(x)
            primary = self.classifier(feats)
            aux = self.auxiliary_sub_label(feats) if self.auxiliary_sub_label is not None else None
            return primary, aux

    class PrimaryOnlyOnnxWrapper(nn.Module):
        """Returns a single primary_logits tensor for clean ONNX export when aux_enabled=False."""

        def __init__(self, inner: DualHeadCombCellNet) -> None:
            super().__init__()
            self.inner = inner

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            primary, _ = self.inner(x)
            return primary

    class ClassBalancedFocalLoss(nn.Module):
        def __init__(self, weights: torch.Tensor, gamma: float = 2.0, label_smoothing: float = 0.03) -> None:
            super().__init__()
            self.register_buffer("weights", weights)
            self.gamma = gamma
            self.label_smoothing = label_smoothing

        def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
            ce = F.cross_entropy(
                logits,
                targets,
                weight=self.weights,
                reduction="none",
                label_smoothing=self.label_smoothing,
            )
            pt = torch.exp(-F.cross_entropy(logits, targets, reduction="none"))
            focal = ((1.0 - pt) ** self.gamma) * ce
            return focal.mean()

    # Fold-isolated effective-number weights
    fold_counts = Counter(CELL_CLASS_TO_IDX[_label_of(r)] for r in train_recs)
    counts_vec = [fold_counts.get(i, 0) for i in range(num_classes)]
    loss_cfg = cfg["loss"]["primary"]
    cb_weights = compute_effective_number_weights(
        counts_vec,
        beta=float(loss_cfg["effective_number_weighting"]["beta"]),
        priority_multipliers={
            int(k): float(v) for k, v in loss_cfg["class_priority_multipliers"].items()
        },
    )

    # WeightedRandomSampler + hard-negative upsampling
    hard_neg_factor = float(cfg["sampling"].get("hard_negative_upsample_factor", 2.5))
    sample_weights = []
    for r in train_recs:
        c_idx = CELL_CLASS_TO_IDX[_label_of(r)]
        w = 1.0 / max(counts_vec[c_idx], 1)
        if r.get("is_hard_negative"):
            w *= hard_neg_factor
        sample_weights.append(w)

    stage_cfg = cfg["training"]["stage1_cv" if stage == "stage1" else "stage2_kenya_active_learning"]
    batch_size = int(stage_cfg["batch_size"])
    num_workers = int(stage_cfg.get("num_workers", 4))

    train_ds = CellCropDataset(train_recs, is_train=True)
    val_ds = CellCropDataset(val_recs, is_train=False)
    sampler = WeightedRandomSampler(sample_weights, num_samples=len(train_recs), replacement=True)
    use_pin_memory = bool(torch.cuda.is_available())
    train_loader = DataLoader(train_ds, batch_size=batch_size, sampler=sampler, num_workers=num_workers, pin_memory=use_pin_memory)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, pin_memory=use_pin_memory)

    model = DualHeadCombCellNet().to(device)
    criterion_primary = ClassBalancedFocalLoss(
        torch.tensor(cb_weights, device=device),
        gamma=float(loss_cfg["gamma"]),
        label_smoothing=float(loss_cfg["label_smoothing"]),
    )
    aux_weight = float(cfg["loss"]["auxiliary_sub_label"].get("weight", 0.25))
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(stage_cfg["lr"]),
        weight_decay=float(stage_cfg["weight_decay"]),
    )
    epochs = int(stage_cfg["epochs"])
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))

    from sklearn.metrics import f1_score

    best_f1 = -1.0
    best_path = out_dir / f"comb_cell_cls_v3_fold{fold}.pt"
    out_dir.mkdir(parents=True, exist_ok=True)

    for epoch in range(1, epochs + 1):
        model.train()
        for x, y_pri, y_aux in train_loader:
            x, y_pri, y_aux = x.to(device), y_pri.to(device), y_aux.to(device)
            optimizer.zero_grad(set_to_none=True)
            logits_pri, logits_aux = model(x)
            loss = criterion_primary(logits_pri, y_pri)
            if logits_aux is not None and torch.any(y_aux != 0):
                loss = loss + aux_weight * F.cross_entropy(logits_aux, y_aux, ignore_index=0)
            loss.backward()
            optimizer.step()
        scheduler.step()

        model.eval()
        preds_all, targets_all = [], []
        with torch.no_grad():
            for x, y_pri, _ in val_loader:
                logits_pri, _ = model(x.to(device))
                preds_all.extend(torch.argmax(logits_pri, dim=1).cpu().tolist())
                targets_all.extend(y_pri.tolist())
        macro_f1 = float(f1_score(targets_all, preds_all, average="macro", zero_division=0))
        if macro_f1 > best_f1:
            best_f1 = macro_f1
            torch.save({"state_dict": model.state_dict(), "val_macro_f1": best_f1, "class_names": CELL_CLASS_NAMES}, best_path)

    # Always restore best validation macro-F1 checkpoint before calibration AND ONNX export (P0-M10)
    if best_path.exists():
        ckpt = torch.load(best_path, map_location=device, weights_only=False)
        model.load_state_dict(ckpt["state_dict"])
    model.eval()

    # Post-hoc Per-Class Temperature Scaling on held-out calibration hives
    temp_vector = np.ones(num_classes, dtype=np.float32)
    calib_summary: Dict[str, Any] = {"fitted": False}
    if calib_recs:
        calib_loader = DataLoader(CellCropDataset(calib_recs, is_train=False), batch_size=batch_size, shuffle=False)
        logits_list, targets_list = [], []
        with torch.no_grad():
            for x, y_pri, _ in calib_loader:
                lp, _ = model(x.to(device))
                logits_list.append(lp.cpu())
                targets_list.append(y_pri)
        logits_t = torch.cat(logits_list, dim=0)
        targets_t = torch.cat(targets_list, dim=0)

        pre_probs = F.softmax(logits_t, dim=1).numpy()
        pre_ece, pre_brier = compute_ece_and_brier(pre_probs, targets_t.numpy(), n_bins=10)

        log_t = nn.Parameter(torch.zeros(num_classes))
        lbfgs = torch.optim.LBFGS([log_t], lr=0.05, max_iter=60)

        def _closure() -> torch.Tensor:
            lbfgs.zero_grad()
            t_vec = torch.clamp(torch.exp(log_t), min=0.25, max=5.0)
            loss_nll = F.cross_entropy(logits_t / t_vec.unsqueeze(0), targets_t)
            loss_nll.backward()
            return loss_nll

        lbfgs.step(_closure)
        temp_vector = torch.clamp(torch.exp(log_t.detach()), min=0.25, max=5.0).numpy()
        post_probs = F.softmax(logits_t / torch.from_numpy(temp_vector).unsqueeze(0), dim=1).numpy()
        post_ece, post_brier = compute_ece_and_brier(post_probs, targets_t.numpy(), n_bins=10)
        calib_summary = {
            "fitted": True,
            "temperature_vector": [round(float(v), 4) for v in temp_vector],
            "pre_ece_10bin": round(pre_ece, 4),
            "post_ece_10bin": round(post_ece, 4),
            "pre_brier": round(pre_brier, 4),
            "post_brier": round(post_brier, 4),
            "brier_improved": bool(post_brier < pre_brier),
        }

    # Dynamic-batch ONNX opset-17 export (wrap when aux_enabled=False so forward returns a single tensor)
    onnx_path = out_dir / f"comb_cell_cls_v3_fold{fold}.onnx"
    dummy = torch.randn(4, 3, 64, 64, device=device)
    export_spec = build_onnx_export_spec(
        aux_enabled=aux_enabled,
        opset=int(cfg["export_and_quantization"].get("onnx_opset", 17)),
    )
    export_module: nn.Module = (
        PrimaryOnlyOnnxWrapper(model) if export_spec["wrap_primary_only"] else model
    )
    export_module.eval()
    torch.onnx.export(
        export_module,
        dummy,
        str(onnx_path),
        opset_version=export_spec["opset_version"],
        input_names=export_spec["input_names"],
        output_names=export_spec["output_names"],
        dynamic_axes=export_spec["dynamic_axes"],
    )

    gate_metrics: Dict[str, Any] = {"stage2b_macro_f1": round(best_f1, 4)}
    if calib_summary.get("fitted"):
        gate_metrics["ece_10bin"] = calib_summary.get("post_ece_10bin")
        gate_metrics["brier_improved"] = calib_summary.get("brier_improved")
    gates_passed, gate_failures = evaluate_fs_cell_release_gates(gate_metrics, cfg)

    meta = {
        "schema_version": "3.0",
        "task": "comb_cell_7class",
        "experiment": cfg["experiment"]["name"],
        "arch": model.resolved_backbone,
        "width_mult": cfg["model"].get("width_mult"),
        "img_size": int(ds_cfg["crop_spec"].get("input_size", 64)),
        "fold": fold,
        "best_val_macro_f1": round(best_f1, 4),
        "class_names": list(CELL_CLASS_NAMES),
        "aux_enabled": aux_enabled,
        "calibration": calib_summary,
        "release_gates": {
            "passed": gates_passed,
            "failures": gate_failures,
        },
        "onnx_path": str(onnx_path),
    }
    (out_dir / f"comb_cell_cls_v3_fold{fold}.meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(json.dumps(meta, indent=2))


def run_dry_run_unit_check(cfg: Dict[str, Any]) -> Dict[str, Any]:
    """
    Zero-dataset verification of the comb_cell_cls_v3 config schema, Cui et al.
    effective-number focal loss gradients, central-40%-protected erasing, and
    per-class LBFGS temperature scaling calibration.
    """
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    # 1. Validate every nested config key read by _run_torch_training()
    ds_cfg = cfg["dataset"]
    num_classes = int(ds_cfg["num_classes"])
    if num_classes != len(CELL_CLASS_NAMES):
        raise AssertionError(f"Config num_classes={num_classes} != {len(CELL_CLASS_NAMES)}")
    _ = Path(ds_cfg["root_dir"])
    _ = ds_cfg["crop_spec"]["normalization"]["mean"]
    _ = ds_cfg["crop_spec"]["normalization"]["std"]
    aux_names = ds_cfg["auxiliary_sub_labels"]["names"]
    aux_out = int(cfg["model"]["heads"]["auxiliary_sub_label"]["out_features"])
    if len(aux_names) != aux_out:
        raise AssertionError(f"aux names ({len(aux_names)}) != aux_out ({aux_out})")
    aug_cfg = cfg["augmentation"]["train"]
    _ = float(aug_cfg["random_rotation_360"]["degrees"])
    _ = float(aug_cfg["horizontal_flip_prob"])
    _ = float(aug_cfg["vertical_flip_prob"])
    _ = float(aug_cfg["random_shift_scale"]["translate_limit"])
    _ = float(aug_cfg["random_shift_scale"]["scale_limit"])
    erasing_cfg = aug_cfg["random_erasing"]
    _ = float(cfg["sampling"]["hard_negative_upsample_factor"])
    for stage_key in ("stage1_cv", "stage2_kenya_active_learning"):
        sc = cfg["training"][stage_key]
        _ = (int(sc["epochs"]), int(sc["batch_size"]), float(sc["lr"]), float(sc["weight_decay"]))

    # 2. Verify fold-isolated Cui effective-number + priority class weights
    loss_cfg = cfg["loss"]["primary"]
    mock_counts = [200, 800, 5000, 1200, 3000, 150, 4000]
    cb_weights = compute_effective_number_weights(
        mock_counts,
        beta=float(loss_cfg["effective_number_weighting"]["beta"]),
        priority_multipliers={
            int(k): float(v) for k, v in loss_cfg["class_priority_multipliers"].items()
        },
    )
    if not (cb_weights[0] > cb_weights[2] and cb_weights[5] > cb_weights[2]):
        raise AssertionError(f"Expected egg & disease weights > capped brood: {cb_weights}")

    # 3. Verify focal loss gradient flow & finite backward pass
    torch.manual_seed(int(cfg["experiment"]["seed"]))
    logits = torch.randn(16, num_classes, requires_grad=True)
    targets = torch.tensor([0, 1, 2, 3, 4, 5, 6, 0, 5, 2, 2, 6, 4, 3, 1, 5], dtype=torch.long)
    w_t = torch.tensor(cb_weights, dtype=torch.float32)
    ce = F.cross_entropy(
        logits,
        targets,
        weight=w_t,
        reduction="none",
        label_smoothing=float(loss_cfg["label_smoothing"]),
    )
    pt = torch.exp(-F.cross_entropy(logits, targets, reduction="none"))
    focal_loss = (((1.0 - pt) ** float(loss_cfg["gamma"])) * ce).mean()
    focal_loss.backward()
    if logits.grad is None or not torch.isfinite(logits.grad).all():
        raise AssertionError("Non-finite focal loss gradients detected.")

    # 4. Verify egg-safe central-40%-protected RandomErasing
    rng = np.random.default_rng(42)
    ones = np.ones((3, 64, 64), dtype=np.float32)
    egg_out = apply_central_protected_erasing(
        ones,
        class_idx=0,
        prob=1.0,
        protect_central_roi_fraction=float(erasing_cfg["protect_central_roi_fraction"]),
        disable_for_classes=erasing_cfg["disable_for_classes"],
        rng=rng,
    )
    if not np.all(egg_out == 1.0):
        raise AssertionError("RandomErasing modified egg class despite disable_for_classes.")
    brood_out = apply_central_protected_erasing(
        ones,
        class_idx=2,
        prob=1.0,
        protect_central_roi_fraction=float(erasing_cfg["protect_central_roi_fraction"]),
        disable_for_classes=erasing_cfg["disable_for_classes"],
        rng=rng,
    )
    # Central 40% ROI is [19:45, 19:45] -> must stay 100% untouched
    if not np.all(brood_out[:, 20:44, 20:44] == 1.0):
        raise AssertionError("RandomErasing corrupted protected central 40% cell floor ROI.")

    # 5. Verify LBFGS per-class Temperature Scaling improves overconfident calibration
    calib_targets = torch.arange(num_classes).repeat(40)
    calib_logits = torch.full((calib_targets.numel(), num_classes), -0.4)
    for i, y in enumerate(calib_targets):
        # Intentionally overconfident logits (85% accuracy, ~99% confidence)
        pred_cls = int(y) if (i % 7 != 0) else int((y + 1) % num_classes)
        calib_logits[i, pred_cls] = 4.5
    pre_probs = F.softmax(calib_logits, dim=1).numpy()
    pre_ece, pre_brier = compute_ece_and_brier(pre_probs, calib_targets.numpy(), n_bins=10)

    log_t = nn.Parameter(torch.zeros(num_classes))
    lbfgs = torch.optim.LBFGS([log_t], lr=0.1, max_iter=60)

    def _closure() -> torch.Tensor:
        lbfgs.zero_grad()
        t_vec = torch.clamp(torch.exp(log_t), min=0.25, max=5.0)
        loss_nll = F.cross_entropy(calib_logits / t_vec.unsqueeze(0), calib_targets)
        loss_nll.backward()
        return loss_nll

    lbfgs.step(_closure)
    t_fitted = torch.clamp(torch.exp(log_t.detach()), min=0.25, max=5.0)
    post_probs = F.softmax(calib_logits / t_fitted.unsqueeze(0), dim=1).numpy()
    post_ece, post_brier = compute_ece_and_brier(post_probs, calib_targets.numpy(), n_bins=10)
    if not (post_brier < pre_brier and post_ece < pre_ece):
        raise AssertionError(
            f"Temperature scaling failed to improve calibration: ECE {pre_ece:.4f}->{post_ece:.4f}, "
            f"Brier {pre_brier:.4f}->{post_brier:.4f}"
        )

    return {
        "dry_run_status": "PASSED",
        "config_schema_verified": True,
        "focal_loss": round(float(focal_loss.item()), 4),
        "egg_to_brood_weight_ratio": round(float(cb_weights[0] / cb_weights[2]), 2),
        "disease_to_brood_weight_ratio": round(float(cb_weights[5] / cb_weights[2]), 2),
        "central_roi_protected": True,
        "calibration_check": {
            "pre_ece_10bin": round(pre_ece, 4),
            "post_ece_10bin": round(post_ece, 4),
            "pre_brier": round(pre_brier, 4),
            "post_brier": round(post_brier, 4),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train FrameSense FS-CELL-v3.0 7-class comb cell classifier.")
    parser.add_argument("--config", type=Path, default=Path("ml/beehealth_ai/configs/comb_cell_cls_v3.yaml"))
    parser.add_argument("--manifest", type=Path, default=None, help="QA-cleaned JSONL manifest from cell_dataset_qa.py")
    parser.add_argument("--fold", type=int, default=0)
    parser.add_argument("--stage", choices=["stage1", "stage2"], default="stage1")
    parser.add_argument("--output-dir", type=Path, default=Path("ml/beehealth_ai/weights/comb_cell_cls_v3"))
    parser.add_argument("--dry-run-unit-check", action="store_true", help="Verify config schema, focal loss, egg-safe erasing, and calibration without dataset.")
    args = parser.parse_args()

    cfg = yaml.safe_load(args.config.read_text(encoding="utf-8"))
    if args.dry_run_unit_check:
        report = run_dry_run_unit_check(cfg)
        print(json.dumps(report, indent=2))
        return
    if args.manifest is None:
        parser.error("--manifest is required unless --dry-run-unit-check is passed.")
    _run_torch_training(cfg, args.manifest, args.fold, args.output_dir, args.stage)


if __name__ == "__main__":
    main()
