#!/usr/bin/env python3
"""
Phase 1: Unified BeeVision + Edge Sound Base Pretraining & Leakage-Free Dataset Prep.

Supports:
- Vision Datasets:
  1. VarroaDataset (Zenodo) — 13.5k+ images, ~4k Varroa bounding boxes
  2. BeeImage (Kaggle: jenny18/honey-bee-annotated-images) — ~5.1k health labels
  3. Roboflow Queen/Brood/Varroa YOLO exports — 8-class detector training
  4. CellDet (Zenodo) — comb & brood cell segmentation masks
- Audio Datasets:
  1. To Bee or Not to Bee (Zenodo: OSBH + NU-Hive) — Bee-VAD & noise rejection
  2. BeeHive Audio Queen Present/Absent (Kaggle) — queenless roaring pretraining
  3. Queenless Honeybee Acoustic Patterns (Mendeley) — low-cost field recordings

Enforces strict Leave-One-Hive-Out (LOHO) / Apiary-Disjoint k-fold splitting so
zero images or audio clips from any validation hive leak into training.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple


@dataclass(frozen=True)
class PublicDatasetSpec:
    dataset_id: str
    modality: str  # "vision" | "audio"
    platform: str
    identifier: str
    target_classes: Tuple[str, ...]
    purpose: str


PHASE1_DATASET_CATALOG: Tuple[PublicDatasetSpec, ...] = (
    PublicDatasetSpec(
        dataset_id="zenodo_varroa_dataset",
        modality="vision",
        platform="Zenodo",
        identifier="VarroaDataset",
        target_classes=("bee_body", "phoretic_varroa"),
        purpose="Stage-2 micro-crop Varroa destructor F1 >= 0.90 benchmark",
    ),
    PublicDatasetSpec(
        dataset_id="kaggle_beeimage",
        modality="vision",
        platform="Kaggle",
        identifier="jenny18/honey-bee-annotated-images",
        target_classes=("healthy", "varroa", "ant_intrusion", "small_hive_beetle", "robbing"),
        purpose="Multi-label bee pathology pretraining",
    ),
    PublicDatasetSpec(
        dataset_id="roboflow_queen_brood_varroa",
        modality="vision",
        platform="Roboflow Universe",
        identifier="queen-bee-brood-varroa-yolo",
        target_classes=(
            "bee_body",
            "queen_bee",
            "drone_bee",
            "queen_cell",
            "corbicular_pollen",
            "small_hive_beetle",
            "ant",
            "wasp_predator",
        ),
        purpose="Stage-1 YOLO11n-P2 8-class entrance & comb detector",
    ),
    PublicDatasetSpec(
        dataset_id="zenodo_celldet",
        modality="vision",
        platform="Zenodo",
        identifier="CellDet-Honeybee-Comb",
        target_classes=("capped_worker_brood", "empty_cell", "capped_honey", "pollen_cell"),
        purpose="Capped-brood solidity segmentation (MAE <= 4.0%)",
    ),
    PublicDatasetSpec(
        dataset_id="zenodo_osbh_nuhive",
        modality="audio",
        platform="Zenodo",
        identifier="to-bee-or-not-to-bee-osbh-nuhive",
        target_classes=("bee_active", "no_bee_noise"),
        purpose="TinyML Bee-VAD & environmental wind/rain/cicada rejection",
    ),
    PublicDatasetSpec(
        dataset_id="kaggle_queen_audio",
        modality="audio",
        platform="Kaggle",
        identifier="beehive-audio-queen-present-absent",
        target_classes=("queenright", "queenless_roaring"),
        purpose="PCEN + ACI/ADI colony-state classifier pretraining",
    ),
    PublicDatasetSpec(
        dataset_id="mendeley_queenless_uaz",
        modality="audio",
        platform="Mendeley Data",
        identifier="queenless-honeybee-acoustic-patterns",
        target_classes=("queenright", "queenless_roaring"),
        purpose="Low-cost field Raspberry Pi cross-hive LOHO validation",
    ),
)


def build_loho_splits(
    records: Sequence[Dict[str, Any]],
    *,
    hive_key: str = "hive_id",
    n_folds: int = 5,
) -> List[Dict[str, List[Dict[str, Any]]]]:
    """
    Deterministic Leave-One-Hive-Out / Hive-Disjoint k-fold splitter.
    Guarantees zero hive_id overlap between train and val in every fold.
    """
    if n_folds < 2:
        raise ValueError("n_folds must be >= 2")

    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for rec in records:
        hid = str(rec.get(hive_key) or "").strip()
        if not hid:
            raise ValueError(f"Record missing required hive_id field '{hive_key}': {rec}")
        grouped.setdefault(hid, []).append(rec)

    hive_ids = sorted(
        grouped.keys(),
        key=lambda h: hashlib.sha256(h.encode("utf-8")).hexdigest(),
    )
    if len(hive_ids) < n_folds:
        raise ValueError(f"Need at least {n_folds} distinct hives for {n_folds}-fold LOHO, got {len(hive_ids)}")

    folds: List[Dict[str, List[Dict[str, Any]]]] = []
    for fold_idx in range(n_folds):
        val_hives = {h for i, h in enumerate(hive_ids) if i % n_folds == fold_idx}
        train_items: List[Dict[str, Any]] = []
        val_items: List[Dict[str, Any]] = []
        for h, items in grouped.items():
            if h in val_hives:
                val_items.extend(items)
            else:
                train_items.extend(items)
        folds.append({"train": train_items, "val": val_items})
    return folds


def verify_zero_hive_leakage(
    train_records: Sequence[Dict[str, Any]],
    val_records: Sequence[Dict[str, Any]],
    *,
    hive_key: str = "hive_id",
) -> None:
    """Raises ValueError if any hive_id appears in both train and validation sets."""
    train_hives = {str(r.get(hive_key, "")).strip() for r in train_records}
    val_hives = {str(r.get(hive_key, "")).strip() for r in val_records}
    overlap = (train_hives & val_hives) - {""}
    if overlap:
        raise ValueError(f"Data leakage detected! Hives in both train & val: {sorted(overlap)}")


def export_phase1_plan(output_dir: Path) -> Path:
    """Writes a reproducible Phase 1 dataset & training manifest JSON."""
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = output_dir / "phase1_training_manifest.json"
    payload = {
        "phase": "phase_1_base_pretraining",
        "datasets": [asdict(d) for d in PHASE1_DATASET_CATALOG],
        "vision_stage1_trainer": "ml/beehealth_ai/scripts/train_yolo_p2_focal.py",
        "vision_stage1_config": "ml/beehealth_ai/configs/varroa_queen_yolo_p2.yaml",
        "vision_stage2_backbone": "mobilenetv3_small_100",
        "audio_frontend": "PCEN-64Mel + Dual-STFT + ACI/ADI (Edge Sound v5.0)",
        "splitting_policy": "strict_loho_5fold_zero_hive_leakage",
    }
    manifest_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return manifest_path


def main() -> None:
    parser = argparse.ArgumentParser(description="BeeYield Phase 1 Dataset & Pretraining Planner")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path("ml/training/artifacts"),
        help="Directory to write Phase 1 manifest JSON",
    )
    args = parser.parse_args()
    out = export_phase1_plan(args.out_dir)
    print(f"[Phase 1] Wrote unified vision + audio training manifest to {out}")


if __name__ == "__main__":
    main()
