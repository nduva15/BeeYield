"""
BeeVision — Zero-Local-Disk Cloud Transfer-Learning Trainer for Farm Insect Detection
=====================================================================================
Based on:
  - Kaggle Kernel: `utkarshsaxenadn/farm-insect-detection-transfer-learning`
  - Kaggle Dataset: `tarundalal/dangerous-insects-dataset` (15 agricultural insect classes)

Run this script inside **Google Colab** or a **Kaggle Notebook** so the 452 MB image
dataset is downloaded and trained entirely in the cloud (0 bytes on your laptop!).

What it does:
  1. Downloads `tarundalal/dangerous-insects-dataset` in the cloud via `kagglehub`.
  2. Fine-tunes a lightweight **MobileNetV3-Small** transfer-learning model on the 15
     farm insect classes (with pollinator-safe IPM metadata attached to every class).
  3. Exports a compact browser/edge-ready ONNX model (`beevision_farm_insects.onnx`)
     + metadata JSON (`beevision_farm_insects_meta.json`) to drop into `public/models/`.

Quick Start in Google Colab / Kaggle:
  !pip install -q kagglehub torch torchvision onnx
  !python train_beevision_farm_insects_colab.py --epochs 10 --out-dir ./beevision_out
"""

from __future__ import annotations

import argparse
import copy
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional

import kagglehub
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset, Subset, random_split
from torchvision import datasets, models, transforms

# Pollinator-safe East African IPM guidance attached to each dataset class
IPM_NOTES: Dict[str, Dict[str, str]] = {
    "Africanized Honey Bees (Killer Bees)": {
        "role": "Beneficial Pollinator — DO NOT SPRAY",
        "ipm": "Protect colony; relocate safely with a trained BeeYield apiarist if near walkways.",
    },
    "Fruit Flies": {
        "role": "Major Orchard Pest (Mango / Citrus)",
        "ipm": "Deploy methyl-eugenol pheromone traps & protein bait stations; zero daytime orchard insecticide sprays during bloom.",
    },
    "Fall Armyworms": {
        "role": "Major Cereal Pest (Maize / Sorghum)",
        "ipm": "Apply Bacillus thuringiensis (Bt) or neem extract at dusk (>18:30) to protect foraging bees.",
    },
    "Aphids": {
        "role": "Sap-Sucking Crop Pest",
        "ipm": "Use insecticidal soap or neem oil strictly after 18:30 when pollinators have returned to hives.",
    },
    "Thrips": {
        "role": "Blossom & Foliage Pest",
        "ipm": "Use blue sticky traps and evening biological controls; never spray neonicotinoids on open flowers.",
    },
    "Spider Mites": {
        "role": "Dryland Foliage Pest",
        "ipm": "Improve irrigation/humidity and apply horticultural oil or predatory mites outside flight hours.",
    },
}


class TransformSubset(Dataset):
    """Applies an independent transform to a dataset Subset without mutating the shared base dataset."""

    def __init__(self, subset: Subset, transform: Optional[Callable] = None) -> None:
        self.subset = subset
        self.transform = transform

    def __len__(self) -> int:
        return len(self.subset)

    def __getitem__(self, idx: int):
        img, label = self.subset[idx]
        if self.transform is not None:
            img = self.transform(img)
        return img, label


def find_image_root(dataset_dir: Path) -> Path:
    """Finds the folder containing the 15 insect class subdirectories."""
    for p in [dataset_dir, *dataset_dir.rglob("*")]:
        if p.is_dir():
            subdirs = [d for d in p.iterdir() if d.is_dir()]
            if len(subdirs) >= 10:
                return p
    return dataset_dir


def main() -> None:
    parser = argparse.ArgumentParser(description="Cloud Transfer-Learning Trainer for BeeVision Farm Insect Detection")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--out-dir", type=str, default="beevision_out")
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[BeeVision] Device: {device}")

    dataset_path = Path(kagglehub.dataset_download("tarundalal/dangerous-insects-dataset"))
    image_root = find_image_root(dataset_path)
    print(f"[BeeVision] Dataset image root: {image_root}")

    train_tf = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(15),
        transforms.ColorJitter(brightness=0.15, contrast=0.15),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    val_tf = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    # Keep base ImageFolder without a transform so train/val subsets apply isolated transforms (P0-M9)
    full_ds = datasets.ImageFolder(str(image_root), transform=None)
    class_names: List[str] = list(full_ds.classes)
    print(f"[BeeVision] Loaded {len(full_ds)} images across {len(class_names)} classes: {class_names}")

    val_size = max(1, int(0.2 * len(full_ds)))
    train_size = len(full_ds) - val_size
    train_subset, val_subset = random_split(full_ds, [train_size, val_size], generator=torch.Generator().manual_seed(42))
    train_ds = TransformSubset(train_subset, transform=train_tf)
    val_ds = TransformSubset(val_subset, transform=val_tf)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=2)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, num_workers=2)

    weights = models.MobileNet_V3_Small_Weights.DEFAULT
    model = models.mobilenet_v3_small(weights=weights)
    for param in model.features.parameters():
        param.requires_grad = False
    in_features = model.classifier[-1].in_features
    model.classifier[-1] = nn.Linear(in_features, len(class_names))
    model = model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.AdamW(model.classifier.parameters(), lr=args.lr)

    best_acc = -1.0
    best_state = copy.deepcopy(model.state_dict())
    for epoch in range(1, args.epochs + 1):
        model.train()
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()

        model.eval()
        correct = total = 0
        with torch.no_grad():
            for xb, yb in val_loader:
                xb, yb = xb.to(device), yb.to(device)
                preds = model(xb).argmax(dim=1)
                correct += int((preds == yb).sum().item())
                total += len(yb)
        val_acc = correct / max(total, 1)
        if val_acc > best_acc:
            best_acc = val_acc
            best_state = copy.deepcopy(model.state_dict())
        print(f"[BeeVision] Epoch {epoch}/{args.epochs} | val_acc={val_acc:.4f} (best={best_acc:.4f})")

    # Restore best validation checkpoint weights prior to ONNX export (P0-M9)
    model.load_state_dict(best_state)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = out_dir / "beevision_farm_insects.onnx"
    meta_path = out_dir / "beevision_farm_insects_meta.json"

    model.eval().cpu()
    dummy = torch.randn(1, 3, 224, 224)
    torch.onnx.export(
        model,
        dummy,
        str(onnx_path),
        input_names=["image"],
        output_names=["logits"],
        dynamic_axes={"image": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
    )

    meta = {
        "version": "1.0.0-mobilenetv3-farm-insects",
        "sourceKernel": "utkarshsaxenadn/farm-insect-detection-transfer-learning",
        "sourceDataset": "tarundalal/dangerous-insects-dataset",
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "inputSize": [224, 224],
        "valAccuracy": round(best_acc, 4),
        "classes": class_names,
        "ipmGuidance": {c: IPM_NOTES.get(c, {"role": "Agricultural Insect", "ipm": "Apply pollinator-safe IPM outside 07:00–18:30 bee flight hours."}) for c in class_names},
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"[BeeVision] Exported ONNX -> {onnx_path} ({onnx_path.stat().st_size / 1024 / 1024:.2f} MB)")
    print(f"[BeeVision] Exported Metadata -> {meta_path}")


if __name__ == "__main__":
    main()
