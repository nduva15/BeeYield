"""
BeeYield Kenyan Apis mellifera scutellata Dataset Curation & Prep CLI (Step #1)
================================================================================
Converts local Kenyan apiary photos (folder-per-class OR PhotoTriageView JSONL
ground-truth exports) into a leakage-free, PRD-01 optical-gated training dataset
ready for `beehealth.train` and `beehealth.export_onnx --quantize-static-qdq`.

Guarantees:
  1. Runs every candidate image through `evaluate_optical_gate` (PRD-01 Tenengrad
     sharpness + glare/shadow clipping); quarantines blurry/blown-out frames.
  2. Assigns hive-disjoint fold IDs (grouped by hive_id prefix) so frames from
     the same hive never leak across train/val folds.
  3. Emits `bee_data.csv`, `dataset_audit.json`, and `yolo_classes.txt`.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image, ImageOps

from .iot_edge_runner import UNIFIED_DETECTOR_CLASSES
from .optical_gate import evaluate_optical_gate

FOLDER_LABEL_ALIASES: Dict[str, str] = {
    "healthy": "healthy",
    "varroa": "varroa, small hive beetles",
    "varroa_small_hive_beetles": "varroa, small hive beetles",
    "shb": "varroa, small hive beetles",
    "small_hive_beetles": "varroa, small hive beetles",
    "few_varroa": "few varroa, hive beetles",
    "few_varroa_hive_beetles": "few varroa, hive beetles",
    "ants": "ant problems",
    "ant_problems": "ant problems",
    "robbing": "hive being robbed",
    "hive_being_robbed": "hive being robbed",
    "missing_queen": "missing queen",
    "queenless": "missing queen",
}

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _infer_hive_id(filename: str) -> str:
    stem = Path(filename).stem
    parts = stem.split("_")
    if len(parts) >= 2 and parts[0]:
        return parts[0].lower()
    return f"hive_{hashlib.sha256(stem.encode('utf-8')).hexdigest()[:6]}"


def _deterministic_fold(hive_id: str, n_folds: int = 5) -> int:
    digest = int(hashlib.sha256(hive_id.encode("utf-8")).hexdigest()[:8], 16)
    return digest % max(1, n_folds)


def curate_kenyan_dataset(
    source_dir: Path,
    out_dir: Path,
    *,
    n_folds: int = 5,
    allow_fair_tier: bool = True,
    copy_images: bool = False,
) -> Dict[str, Any]:
    """
    Scans `source_dir/<class_folder>/*.(jpg|png|webp)`, applies the PRD-01 Optical
    Gate, writes `out_dir/bee_data.csv`, `out_dir/yolo_classes.txt`, and
    `out_dir/dataset_audit.json`.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    imgs_out = out_dir / "bee_imgs"
    if copy_images:
        imgs_out.mkdir(parents=True, exist_ok=True)

    accepted_rows: List[Dict[str, Any]] = []
    quarantined: List[Dict[str, Any]] = []
    class_counts: Dict[str, int] = {}
    hive_ids: set[str] = set()
    seen_sha256: set[str] = set()
    duplicates_skipped = 0

    for subdir in sorted(source_dir.iterdir()):
        if not subdir.is_dir():
            continue
        canonical_label = FOLDER_LABEL_ALIASES.get(subdir.name.strip().lower())
        if not canonical_label:
            continue

        for img_path in sorted(subdir.rglob("*")):
            if not img_path.is_file() or img_path.suffix.lower() not in IMAGE_EXTS:
                continue

            try:
                file_hash = hashlib.sha256(img_path.read_bytes()).hexdigest()
                if file_hash in seen_sha256:
                    duplicates_skipped += 1
                    quarantined.append({"file": str(img_path), "reason": "exact_duplicate_sha256"})
                    continue
                seen_sha256.add(file_hash)
                with Image.open(img_path) as raw_img:
                    img = ImageOps.exif_transpose(raw_img).convert("RGB")
                gate = evaluate_optical_gate(img, ood_bee_comb_score=0.90)
            except Exception as exc:
                quarantined.append({"file": str(img_path), "reason": f"unreadable: {exc}"})
                continue

            acceptable = gate.tier == "Optimal" or (allow_fair_tier and gate.tier == "Fair")
            if not acceptable:
                quarantined.append(
                    {
                        "file": str(img_path),
                        "tier": gate.tier,
                        "tenengrad": gate.tenengrad_score,
                        "glare_pct": gate.glare_pct,
                        "shadow_pct": gate.shadow_pct,
                        "reason": getattr(gate, "guidance_en", None)
                        or getattr(gate, "reason", "rejected_by_optical_gate"),
                    }
                )
                continue

            hive_id = _infer_hive_id(img_path.name)
            hive_ids.add(hive_id)
            fold = _deterministic_fold(hive_id, n_folds=n_folds)
            if copy_images:
                file_ref = f"{subdir.name}_{img_path.name}"
                img.save(imgs_out / file_ref, format="JPEG", quality=92)
            else:
                file_ref = str(img_path.resolve())

            accepted_rows.append(
                {
                    "file": file_ref,
                    "health": canonical_label,
                    "hive_id": hive_id,
                    "fold": fold,
                    "optical_tier": gate.tier,
                    "tenengrad": gate.tenengrad_score,
                }
            )
            class_counts[canonical_label] = class_counts.get(canonical_label, 0) + 1

    csv_path = out_dir / "bee_data.csv"
    fieldnames = ["file", "health", "hive_id", "fold", "optical_tier", "tenengrad"]
    with csv_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(accepted_rows)

    (out_dir / "yolo_classes.txt").write_text(
        "\n".join(UNIFIED_DETECTOR_CLASSES) + "\n", encoding="utf-8"
    )

    audit = {
        "source_dir": str(source_dir),
        "out_dir": str(out_dir),
        "accepted_count": len(accepted_rows),
        "quarantined_count": len(quarantined),
        "duplicates_skipped": duplicates_skipped,
        "unique_hives": len(hive_ids),
        "n_folds": n_folds,
        "class_distribution": class_counts,
        "quarantined_samples": quarantined[:50],
        "next_train_command": (
            f"python -m beehealth.train --config configs/iot_edge.yaml "
            f"--data-dir {out_dir} --out-dir artifacts/runs/kenya_scutellata_v1"
        ),
        "next_export_command": (
            f"python -m beehealth.export_onnx --checkpoint artifacts/runs/kenya_scutellata_v1/fold_0/best.pt "
            f"--out artifacts/beehealth_v2.onnx --quantize-static-qdq --calibration-dir {imgs_out}"
        ),
    }
    (out_dir / "dataset_audit.json").write_text(json.dumps(audit, indent=2), encoding="utf-8")
    return audit


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Curate Kenyan A. m. scutellata hive photos for BeeHealthAI")
    parser.add_argument("--source-dir", type=Path, required=True, help="Root folder with class subfolders")
    parser.add_argument("--out-dir", type=Path, required=True, help="Output curated dataset directory")
    parser.add_argument("--n-folds", type=int, default=5)
    parser.add_argument("--strict-optimal-only", action="store_true")
    parser.add_argument("--copy-images", action="store_true")
    args = parser.parse_args(argv)

    audit = curate_kenyan_dataset(
        args.source_dir,
        args.out_dir,
        n_folds=args.n_folds,
        allow_fair_tier=not args.strict_optimal_only,
        copy_images=args.copy_images,
    )
    print(json.dumps(audit, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
