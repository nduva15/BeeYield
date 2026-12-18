"""Stratified 5-Fold CV Training CLI for BeeHealthAI v2.0.

Implements PRD FR1–FR3:
  - Fixed deterministic seeding + saved fold manifest CSV
  - Fold-specific inverse-frequency class weights (zero data leakage)
  - Class-weighted CrossEntropyLoss with label smoothing (0.05)
  - AMP mixed precision, gradient clipping, OneCycleLR / CosineAnnealingLR
  - Best Weighted F1 checkpointing per fold + OOF TTA evaluation + Markdown report
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import yaml

from .constants import BEEIMAGE_CLASSES, LIMITATIONS_DISCLOSURE, MODEL_PACKAGE_VERSION
from .data import (
    SampleRecord,
    build_stratified_folds,
    build_torch_transforms,
    build_tta_numpy_batch,
    compute_class_weights,
    create_torch_dataset,
    load_beeimage_records,
)
from .metrics import (
    PrdGateThresholds,
    evaluate_predictions,
    fit_temperature_scaling,
    render_markdown_report,
    softmax_with_temperature,
)
from .models import build_classifier
from .seed import seed_everything


def _predict_validation(
    model,
    val_records: List[SampleRecord],
    device,
    image_size: int,
    batch_size: int,
    num_workers: int,
    use_tta: bool = True,
    tta_views: int = 4,
) -> np.ndarray:
    import torch
    from PIL import Image, ImageOps
    from torch.utils.data import DataLoader

    model.eval()
    probs_list: List[np.ndarray] = []

    if not use_tta:
        val_ds = create_torch_dataset(val_records, build_torch_transforms(image_size=image_size, is_train=False))
        loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers)
        with torch.no_grad():
            for imgs, _, _ in loader:
                imgs = imgs.to(device, non_blocking=True)
                logits = model(imgs)
                probs = torch.softmax(logits, dim=1).cpu().numpy()
                probs_list.append(probs)
        return np.concatenate(probs_list, axis=0)

    with torch.no_grad():
        for rec in val_records:
            with Image.open(rec.image_path) as raw_img:
                img = ImageOps.exif_transpose(raw_img).convert("RGB")
            batch_np = build_tta_numpy_batch(img, image_size=image_size, views=tta_views)
            tensor = torch.from_numpy(batch_np).to(device)
            logits = model(tensor)
            probs = torch.softmax(logits, dim=1).mean(dim=0, keepdim=True).cpu().numpy()
            probs_list.append(probs)
    return np.concatenate(probs_list, axis=0)


def train_cv(
    config: Dict[str, Any],
    data_dir: Path,
    out_dir: Path,
    folds_to_run: Optional[List[int]] = None,
) -> Dict[str, Any]:
    import torch
    import torch.nn as nn
    from torch.utils.data import DataLoader

    seed = int(config.get("seed", 42))
    seed_everything(seed)

    data_cfg = config.get("data", {})
    model_cfg = config.get("model", {})
    train_cfg = config.get("training", {})
    eval_cfg = config.get("evaluation") or {}

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "config_resolved.yaml").write_text(yaml.safe_dump(config, sort_keys=False), encoding="utf-8")

    records = load_beeimage_records(
        data_dir=data_dir,
        fmt=str(data_cfg.get("format", "beeimage_csv")),
        csv_filename=str(data_cfg.get("csv_filename", "bee_data.csv")),
        images_subdir=str(data_cfg.get("images_subdir", "bee_imgs")),
        image_col=str(data_cfg.get("image_col", "file")),
        label_col=str(data_cfg.get("label_col", "health")),
    )
    n_folds = int(data_cfg.get("n_folds", 5))
    splits = build_stratified_folds(
        records,
        n_folds=n_folds,
        seed=seed,
        save_csv_path=out_dir / "splits" / "folds.csv",
    )
    n_folds = len(splits)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = bool(train_cfg.get("mixed_precision", True) and device.type == "cuda")
    image_size = int(data_cfg.get("image_size", 224))
    batch_size = int(train_cfg.get("batch_size", 32))
    num_workers = int(data_cfg.get("num_workers", 4))
    epochs = int(train_cfg.get("epochs", 25))
    patience = int(train_cfg.get("early_stopping_patience", 7))
    thresholds = PrdGateThresholds(
        weighted_f1=float(eval_cfg.get("target_weighted_f1", 0.97)),
        accuracy=float(eval_cfg.get("target_accuracy", 0.98)),
        min_class_f1=float(eval_cfg.get("target_min_class_f1", 0.85)),
    )

    oof_probs = np.zeros((len(records), len(BEEIMAGE_CLASSES)), dtype=np.float64)
    oof_mask = np.zeros(len(records), dtype=bool)
    fold_reports: List[Dict[str, Any]] = []

    selected_folds = set(folds_to_run) if folds_to_run else set(range(n_folds))

    for fold_idx, (tr_idx, val_idx) in enumerate(splits):
        if fold_idx not in selected_folds:
            continue

        fold_dir = out_dir / f"fold_{fold_idx}"
        fold_dir.mkdir(parents=True, exist_ok=True)
        seed_everything(seed + fold_idx)

        tr_records = [records[i] for i in tr_idx]
        val_records = [records[i] for i in val_idx]
        tr_hives = {r.hive_id for r in tr_records if r.hive_id}
        val_hives = {r.hive_id for r in val_records if r.hive_id}
        if tr_hives and val_hives and not tr_hives.isdisjoint(val_hives):
            raise ValueError(
                f"Hive-disjoint CV violation in fold {fold_idx}: overlapping hives {sorted(tr_hives & val_hives)[:5]}"
            )
        tr_labels = [r.label_idx for r in tr_records]
        val_labels = np.array([r.label_idx for r in val_records], dtype=np.int64)

        tr_ds = create_torch_dataset(
            tr_records,
            build_torch_transforms(
                image_size=image_size,
                policy=str(train_cfg.get("augment_policy", "strong")),
                is_train=True,
            ),
        )
        tr_loader = DataLoader(
            tr_ds,
            batch_size=batch_size,
            shuffle=True,
            num_workers=num_workers,
            pin_memory=bool(data_cfg.get("pin_memory", True) and device.type == "cuda"),
            drop_last=False,
        )

        model = build_classifier(
            backbone=str(model_cfg.get("backbone", "tf_efficientnetv2_s.in21k_ft_in1k")),
            num_classes=len(BEEIMAGE_CLASSES),
            pretrained=bool(model_cfg.get("pretrained", True)),
            drop_rate=float(model_cfg.get("drop_rate", 0.25)),
        ).to(device)

        weight_tensor = None
        if bool(train_cfg.get("use_class_weights", True)):
            cw = compute_class_weights(tr_labels, num_classes=len(BEEIMAGE_CLASSES))
            weight_tensor = torch.tensor(cw, dtype=torch.float32, device=device)

        criterion = nn.CrossEntropyLoss(
            weight=weight_tensor,
            label_smoothing=float(train_cfg.get("label_smoothing", 0.05)),
        )
        optimizer = torch.optim.AdamW(
            model.parameters(),
            lr=float(train_cfg.get("lr", 3e-4)),
            weight_decay=float(train_cfg.get("weight_decay", 1e-2)),
        )
        sched_kind = str(train_cfg.get("scheduler", "onecycle")).lower()
        if sched_kind == "onecycle":
            scheduler = torch.optim.lr_scheduler.OneCycleLR(
                optimizer,
                max_lr=float(train_cfg.get("lr", 3e-4)),
                epochs=epochs,
                steps_per_epoch=max(len(tr_loader), 1),
            )
            step_per_batch = True
        else:
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))
            step_per_batch = False

        scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
        grad_clip = float(train_cfg.get("grad_clip_norm", 1.0))

        best_wf1 = -1.0
        stale_epochs = 0
        history: List[Dict[str, Any]] = []

        for epoch in range(1, epochs + 1):
            t0 = time.perf_counter()
            model.train()
            running_loss = 0.0
            n_seen = 0

            for imgs, targets, _ in tr_loader:
                imgs = imgs.to(device, non_blocking=True)
                targets = targets.to(device, non_blocking=True)
                optimizer.zero_grad(set_to_none=True)

                with torch.amp.autocast("cuda", enabled=use_amp):
                    logits = model(imgs)
                    loss = criterion(logits, targets)

                scaler.scale(loss).backward()
                scaler.unscale_(optimizer)
                if grad_clip > 0:
                    torch.nn.utils.clip_grad_norm_(model.parameters(), grad_clip)
                scaler.step(optimizer)
                scaler.update()
                if step_per_batch:
                    scheduler.step()

                running_loss += float(loss.item()) * len(targets)
                n_seen += len(targets)

            if not step_per_batch:
                scheduler.step()

            val_probs = _predict_validation(
                model, val_records, device, image_size, batch_size, num_workers, use_tta=False
            )
            val_metrics = evaluate_predictions(val_labels, val_probs, thresholds=thresholds)
            epoch_row = {
                "epoch": epoch,
                "train_loss": round(running_loss / max(n_seen, 1), 4),
                "val_accuracy": val_metrics["accuracy"],
                "val_weighted_f1": val_metrics["weighted_f1"],
                "val_macro_f1": val_metrics["macro_f1"],
                "val_min_class_f1": val_metrics["min_class_f1"],
                "epoch_sec": round(time.perf_counter() - t0, 1),
            }
            history.append(epoch_row)
            print(
                f"[Fold {fold_idx} | Ep {epoch:02d}/{epochs}] "
                f"loss={epoch_row['train_loss']:.4f} acc={epoch_row['val_accuracy']:.4f} "
                f"wF1={epoch_row['val_weighted_f1']:.4f} minF1={epoch_row['val_min_class_f1']:.4f}"
            )

            if val_metrics["weighted_f1"] > best_wf1:
                best_wf1 = val_metrics["weighted_f1"]
                stale_epochs = 0
                torch.save(
                    {
                        "schema_version": "3.0",
                        "model_state_dict": model.state_dict(),
                        "arch": str(model_cfg["backbone"]),
                        "backbone": str(model_cfg["backbone"]),
                        "img_size": image_size,
                        "image_size": image_size,
                        "class_names": BEEIMAGE_CLASSES,
                        "classes": BEEIMAGE_CLASSES,
                        "fold": fold_idx,
                        "best_weighted_f1": best_wf1,
                        "package_version": MODEL_PACKAGE_VERSION,
                        "config": config,
                    },
                    fold_dir / "best.pt",
                )
            else:
                stale_epochs += 1
                if stale_epochs >= patience:
                    print(f"[Fold {fold_idx}] Early stopping at epoch {epoch} (best wF1={best_wf1:.4f})")
                    break

        # Reload best checkpoint, evaluate with configured TTA, and fit post-hoc Temperature Scaling
        ckpt = torch.load(fold_dir / "best.pt", map_location=device, weights_only=False)
        model.load_state_dict(ckpt["model_state_dict"])
        final_val_probs = _predict_validation(
            model,
            val_records,
            device,
            image_size,
            batch_size,
            num_workers,
            use_tta=bool(eval_cfg.get("use_tta", True)),
            tta_views=int(eval_cfg.get("tta_views", 4)),
        )
        cal_cfg = config.get("calibration", {}) or {}
        if cal_cfg.get("enabled", True):
            log_probs = np.log(np.clip(final_val_probs, 1e-9, 1.0))
            fold_temp = fit_temperature_scaling(log_probs, val_labels)
            calibrated_val_probs = softmax_with_temperature(log_probs, fold_temp)
        else:
            fold_temp = 1.0
            calibrated_val_probs = final_val_probs

        ckpt["temperature"] = fold_temp
        torch.save(ckpt, fold_dir / "best.pt")

        fold_summary = evaluate_predictions(val_labels, calibrated_val_probs, thresholds=thresholds)
        fold_summary["fold"] = fold_idx
        fold_summary["temperature"] = fold_temp
        fold_summary["history"] = history
        (fold_dir / "metrics.json").write_text(json.dumps(fold_summary, indent=2), encoding="utf-8")
        fold_reports.append(fold_summary)

        oof_probs[val_idx] = calibrated_val_probs
        oof_mask[val_idx] = True

    all_y = np.array([r.label_idx for r in records], dtype=np.int64)
    oof_report = evaluate_predictions(all_y[oof_mask], oof_probs[oof_mask], thresholds=thresholds)
    summary: Dict[str, Any] = {
        "package_version": MODEL_PACKAGE_VERSION,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "backbone": str(model_cfg["backbone"]),
        "seed": seed,
        "n_folds": n_folds,
        "use_tta": bool(eval_cfg.get("use_tta", True)),
        "oof_metrics": oof_report,
        "fold_mean_std": {
            "weighted_f1": {
                "mean": round(float(np.mean([r["weighted_f1"] for r in fold_reports])), 4),
                "std": round(float(np.std([r["weighted_f1"] for r in fold_reports])), 4),
            },
            "accuracy": {
                "mean": round(float(np.mean([r["accuracy"] for r in fold_reports])), 4),
                "std": round(float(np.std([r["accuracy"] for r in fold_reports])), 4),
            },
            "ece_10bin": {
                "mean": round(float(np.mean([r["ece_10bin"] for r in fold_reports])), 4),
                "std": round(float(np.std([r["ece_10bin"] for r in fold_reports])), 4),
            },
            "brier_score": {
                "mean": round(float(np.mean([r["brier_score"] for r in fold_reports])), 4),
                "std": round(float(np.std([r["brier_score"] for r in fold_reports])), 4),
            },
        }
        if fold_reports
        else {},
        "fold_metrics": [
            {
                "fold": r["fold"],
                "accuracy": r["accuracy"],
                "weighted_f1": r["weighted_f1"],
                "macro_f1": r["macro_f1"],
                "min_class_f1": r["min_class_f1"],
                "ece_10bin": r["ece_10bin"],
                "brier_score": r["brier_score"],
                "temperature": r.get("temperature", 1.0),
            }
            for r in fold_reports
        ],
        "limitations_disclosure": LIMITATIONS_DISCLOSURE,
    }

    (out_dir / "cv_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    md_report = render_markdown_report(
        oof_report,
        title=f"BeeHealthAI v2.0 — {n_folds}-Fold Stratified CV Report ({model_cfg['backbone']})",
    )
    (out_dir / "cv_report.md").write_text(md_report, encoding="utf-8")
    print(f"Saved CV summary to {out_dir / 'cv_summary.json'} and {out_dir / 'cv_report.md'}")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="BeeHealthAI v2.0 — Stratified 5-Fold CV Training")
    parser.add_argument("--config", type=str, default="configs/default.yaml")
    parser.add_argument("--data-dir", type=str, required=True)
    parser.add_argument("--out-dir", type=str, default="artifacts/runs/default")
    parser.add_argument("--folds", type=int, nargs="*", default=None, help="Optional subset of fold indices to run")
    parser.add_argument("--backbone", type=str, default=None, help="Override backbone from config")
    parser.add_argument("--epochs", type=int, default=None, help="Override epochs from config")
    args = parser.parse_args()

    cfg = yaml.safe_load(Path(args.config).read_text(encoding="utf-8"))
    if args.backbone:
        cfg["model"]["backbone"] = args.backbone
    if args.epochs is not None:
        cfg["training"]["epochs"] = args.epochs

    train_cv(cfg, data_dir=Path(args.data_dir), out_dir=Path(args.out_dir), folds_to_run=args.folds)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
