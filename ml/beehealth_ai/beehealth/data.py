"""Dataset loading, stratified 5-fold splitting, fold-isolated class weights, and augmentations."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Any, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageOps

from .constants import (
    BEEIMAGE_CLASSES,
    CLASS_TO_IDX,
    IMAGENET_MEAN,
    IMAGENET_STD,
    normalize_beeimage_label,
)

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


@dataclass(frozen=True)
class SampleRecord:
    image_path: str
    label_name: str
    label_idx: int
    hive_id: Optional[str] = None
    fold: Optional[int] = None


def load_beeimage_records(
    data_dir: Path,
    fmt: str = "beeimage_csv",
    csv_filename: str = "bee_data.csv",
    images_subdir: str = "bee_imgs",
    image_col: str = "file",
    label_col: str = "health",
) -> List[SampleRecord]:
    """Load samples from either BeeImage CSV (`bee_data.csv` + `bee_imgs/`) or `ImageFolder` layout."""
    records: List[SampleRecord] = []
    root = Path(data_dir)

    if fmt == "beeimage_csv":
        csv_path = root / csv_filename
        if not csv_path.exists():
            raise FileNotFoundError(f"BeeImage CSV not found: {csv_path}")
        img_root = root / images_subdir
        if not img_root.exists():
            img_root = root

        with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            for row in reader:
                raw_label = row.get(label_col, "")
                canonical = normalize_beeimage_label(raw_label)
                if canonical is None:
                    continue
                fname = (row.get(image_col) or "").strip()
                if not fname:
                    continue
                cand = Path(fname)
                if cand.is_absolute() and cand.exists():
                    img_path = cand
                else:
                    img_path = img_root / fname
                    if not img_path.exists():
                        alt_root = root / fname
                        nested = img_root / images_subdir / fname
                        if alt_root.exists():
                            img_path = alt_root
                        elif nested.exists():
                            img_path = nested
                        else:
                            continue
                raw_hive = (row.get("hive_id") or row.get("apiary_id") or "").strip() or None
                raw_fold_str = (row.get("fold") or "").strip()
                parsed_fold: Optional[int] = None
                if raw_fold_str:
                    try:
                        parsed_fold = int(raw_fold_str)
                    except ValueError:
                        parsed_fold = None
                records.append(
                    SampleRecord(
                        image_path=str(img_path.resolve()),
                        label_name=canonical,
                        label_idx=CLASS_TO_IDX[canonical],
                        hive_id=raw_hive,
                        fold=parsed_fold,
                    )
                )
    elif fmt == "imagefolder":
        if not root.exists():
            raise FileNotFoundError(f"ImageFolder directory not found: {root}")
        for subdir in sorted(p for p in root.iterdir() if p.is_dir()):
            canonical = normalize_beeimage_label(subdir.name)
            if canonical is None:
                continue
            for img_path in sorted(subdir.rglob("*")):
                if img_path.is_file() and img_path.suffix.lower() in IMAGE_EXTENSIONS:
                    records.append(
                        SampleRecord(
                            image_path=str(img_path.resolve()),
                            label_name=canonical,
                            label_idx=CLASS_TO_IDX[canonical],
                        )
                    )
    else:
        raise ValueError(f"Unsupported dataset format: {fmt!r}. Use 'beeimage_csv' or 'imagefolder'.")

    if not records:
        raise ValueError(f"No valid labeled BeeImage records found in {root} (format={fmt}).")
    return records


def build_stratified_folds(
    records: Sequence[SampleRecord],
    n_folds: int = 5,
    seed: int = 42,
    save_csv_path: Optional[Path] = None,
) -> List[Tuple[np.ndarray, np.ndarray]]:
    """
    Create deterministic K-fold splits, honoring pre-assigned hive-disjoint `fold`
    or `hive_id` columns (via StratifiedGroupKFold) whenever present to prevent
    same-hive leakage across train/val folds.
    """
    from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold

    y = np.array([r.label_idx for r in records], dtype=np.int64)
    has_folds = all(r.fold is not None and r.fold >= 0 for r in records)
    unique_folds = sorted({int(r.fold) for r in records if r.fold is not None and r.fold >= 0}) if has_folds else []
    hive_ids = [r.hive_id for r in records]
    has_any_hives = any(bool(h) for h in hive_ids)
    resolved_groups = [str(h) if h else f"__row_{i}" for i, h in enumerate(hive_ids)]
    unique_groups = sorted(set(resolved_groups)) if has_any_hives else []

    splits: List[Tuple[np.ndarray, np.ndarray]] = []
    if has_folds and len(unique_folds) >= 2:
        fold_arr = np.array([int(r.fold) for r in records], dtype=np.int64)
        for f_val in unique_folds:
            val_idx = np.where(fold_arr == f_val)[0]
            tr_idx = np.where(fold_arr != f_val)[0]
            if len(tr_idx) == 0 or len(val_idx) == 0:
                continue
            if has_any_hives:
                tr_hives = {str(records[i].hive_id) for i in tr_idx if records[i].hive_id}
                va_hives = {str(records[i].hive_id) for i in val_idx if records[i].hive_id}
                if tr_hives and va_hives and not tr_hives.isdisjoint(va_hives):
                    raise ValueError(
                        f"Hive leakage detected in pre-assigned fold {f_val}: "
                        f"{sorted(tr_hives & va_hives)[:5]}"
                    )
            splits.append((tr_idx, val_idx))
    elif has_any_hives and len(unique_groups) >= 2:
        effective_folds = min(n_folds, len(unique_groups))
        groups = np.array(resolved_groups)
        sgkf = StratifiedGroupKFold(n_splits=effective_folds, shuffle=True, random_state=seed)
        for tr_idx, val_idx in sgkf.split(np.zeros(len(records)), y, groups=groups):
            tr_hives = {str(records[i].hive_id) for i in tr_idx if records[i].hive_id}
            va_hives = {str(records[i].hive_id) for i in val_idx if records[i].hive_id}
            if tr_hives and va_hives and not tr_hives.isdisjoint(va_hives):
                raise ValueError(f"Hive leakage detected in StratifiedGroupKFold: {sorted(tr_hives & va_hives)[:5]}")
            splits.append((tr_idx, val_idx))
    else:
        skf = StratifiedKFold(n_splits=n_folds, shuffle=True, random_state=seed)
        splits = list(skf.split(np.zeros(len(records)), y))

    if save_csv_path is not None:
        save_csv_path.parent.mkdir(parents=True, exist_ok=True)
        fold_map = np.full(len(records), -1, dtype=np.int64)
        for fold_idx, (_, val_idx) in enumerate(splits):
            fold_map[val_idx] = fold_idx
        with save_csv_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["image_path", "label_name", "label_idx", "hive_id", "fold"])
            for i, rec in enumerate(records):
                writer.writerow([rec.image_path, rec.label_name, rec.label_idx, rec.hive_id or "", int(fold_map[i])])

    return splits


def compute_class_weights(train_labels: Sequence[int], num_classes: int = len(BEEIMAGE_CLASSES)) -> np.ndarray:
    """Compute smoothed inverse-frequency class weights strictly from the training fold distribution."""
    counts = np.bincount(np.asarray(train_labels, dtype=np.int64), minlength=num_classes).astype(np.float64)
    total = float(np.sum(counts))
    weights = np.ones(num_classes, dtype=np.float32)
    present_classes = int(np.sum(counts > 0))
    for i in range(num_classes):
        if counts[i] > 0:
            weights[i] = float(total / (max(present_classes, 1) * counts[i]))
        else:
            weights[i] = 0.0
    # Normalize mean weight of present classes to 1.0 for stable LR scaling
    pos_mean = float(np.mean(weights[weights > 0])) if np.any(weights > 0) else 1.0
    if pos_mean > 0:
        weights = weights / pos_mean
    return weights.astype(np.float32)


def preprocess_pil_to_numpy(image: Image.Image, image_size: int = 224) -> np.ndarray:
    """Deterministic EXIF-normalized RGB resize + ImageNet normalization -> float32 CHW array."""
    rgb = ImageOps.exif_transpose(image).convert("RGB").resize((image_size, image_size), Image.Resampling.BILINEAR)
    arr = np.asarray(rgb, dtype=np.float32) / 255.0
    mean = np.asarray(IMAGENET_MEAN, dtype=np.float32).reshape(1, 1, 3)
    std = np.asarray(IMAGENET_STD, dtype=np.float32).reshape(1, 1, 3)
    norm = (arr - mean) / std
    return np.transpose(norm, (2, 0, 1)).astype(np.float32)


def build_tta_numpy_batch(image: Image.Image, image_size: int = 224, views: int = 4) -> np.ndarray:
    """Generate deterministic 4-view TTA (orig, hflip, vflip, 180-deg hvflip) as NCHW float32."""
    base = ImageOps.exif_transpose(image).convert("RGB").resize((image_size, image_size), Image.Resampling.BILINEAR)
    candidates = [
        base,
        base.transpose(Image.Transpose.FLIP_LEFT_RIGHT),
        base.transpose(Image.Transpose.FLIP_TOP_BOTTOM),
        base.transpose(Image.Transpose.FLIP_LEFT_RIGHT).transpose(Image.Transpose.FLIP_TOP_BOTTOM),
    ]
    selected = candidates[: max(1, min(views, len(candidates)))]
    return np.stack([preprocess_pil_to_numpy(im, image_size=image_size) for im in selected], axis=0)


def build_torch_transforms(image_size: int = 224, policy: str = "strong", is_train: bool = True) -> Any:
    """Build Albumentations (preferred) or torchvision transform pipeline for PyTorch training/eval."""
    try:
        import albumentations as A
        from albumentations.pytorch import ToTensorV2

        if is_train and policy == "strong":
            return A.Compose([
                A.RandomResizedCrop(size=(image_size, image_size), scale=(0.8, 1.0), ratio=(0.85, 1.15)),
                A.HorizontalFlip(p=0.5),
                A.VerticalFlip(p=0.3),
                A.RandomRotate90(p=0.5),
                A.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2, hue=0.04, p=0.6),
                A.GaussianBlur(blur_limit=(3, 5), p=0.2),
                A.CoarseDropout(num_holes_range=(1, 4), hole_height_range=(8, 24), hole_width_range=(8, 24), p=0.25),
                A.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
                ToTensorV2(),
            ])
        if is_train:
            return A.Compose([
                A.Resize(height=image_size, width=image_size),
                A.HorizontalFlip(p=0.5),
                A.RandomRotate90(p=0.5),
                A.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
                ToTensorV2(),
            ])
        return A.Compose([
            A.Resize(height=image_size, width=image_size),
            A.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            ToTensorV2(),
        ])
    except ImportError:
        from torchvision import transforms

        if is_train:
            return transforms.Compose([
                transforms.RandomResizedCrop(image_size, scale=(0.82, 1.0)),
                transforms.RandomHorizontalFlip(p=0.5),
                transforms.RandomVerticalFlip(p=0.3),
                transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2),
                transforms.ToTensor(),
                transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            ])
        return transforms.Compose([
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ])


def create_torch_dataset(records: Sequence[SampleRecord], transform: Any):
    """Create a PyTorch Dataset supporting both Albumentations and torchvision transforms."""
    from torch.utils.data import Dataset

    class BeeHealthDataset(Dataset):
        def __init__(self, items: Sequence[SampleRecord], tfm: Any):
            self.items = list(items)
            self.tfm = tfm

        def __len__(self) -> int:
            return len(self.items)

        def __getitem__(self, idx: int):
            rec = self.items[idx]
            with Image.open(rec.image_path) as raw_img:
                img = ImageOps.exif_transpose(raw_img).convert("RGB")
            if self.tfm is not None:
                # Albumentations takes image=np.ndarray, torchvision takes PIL.Image
                if hasattr(self.tfm, "replay") or "albumentations" in type(self.tfm).__module__:
                    tensor = self.tfm(image=np.asarray(img))["image"]
                else:
                    tensor = self.tfm(img)
            else:
                import torch

                tensor = torch.from_numpy(preprocess_pil_to_numpy(img))
            return tensor, rec.label_idx, rec.image_path

    return BeeHealthDataset(records, transform)
