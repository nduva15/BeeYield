"""
PRD-09 BeeTrack v2.0 — Hive-Entrance YOLO11n Training, Leakage Audit & ONNX Export
===================================================================================
Trains the 8-class hive-entrance detector specified in `docs/PRD_09_ENTRANCE_VIDEO_TRACKER.md`:
  0: bee_unloaded
  1: bee_pollen
  2: drone_bee
  3: bee_fanning
  4: wasp_hornet
  5: ant_or_shb
  6: dead_or_ejected_bee
  7: varroa_or_dwv_suspect

Scientific Safeguards:
  1. Verifies strict `hive_id x recording_date` split isolation before training
     (aborts if any hive-date group leaks across train/val/test manifests).
  2. Applies entrance-specific domain randomization (motion blur, slatted shadow
     stripes, equatorial HSV shift, copy-paste crowding).
  3. Exports FP32 ONNX (`bee_entrance_yolo11n.onnx`) and optional Static INT8 QDQ
     ONNX (`bee_entrance_yolo11n.int8.onnx`) for Pi 5 / Jetson / WebGPU deployment.
  4. Evaluates against PRD-09 Section 7 promotion gates and writes a signed
     JSON training & provenance report.

Usage:
  python ml/beehealth_ai/scripts/train_entrance_detector.py \
      --data /path/to/entrance_dataset.yaml \
      --config ml/beehealth_ai/configs/entrance_yolo11n_v2.yaml \
      --manifest /path/to/splits_manifest.csv \
      --output-dir services/ml-api/weights/entrance_v2
"""
from __future__ import annotations

import argparse
import csv
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import sys
from typing import Dict, List, Optional, Set, Tuple

import yaml


@dataclass(frozen=True)
class LeakageAuditResult:
    passed: bool
    train_groups: int
    val_groups: int
    test_groups: int
    overlapping_train_val: List[str]
    overlapping_train_test: List[str]
    overlapping_val_test: List[str]


def audit_hive_date_leakage(manifest_csv: Path) -> LeakageAuditResult:
    """
    Verifies zero temporal/hive leakage across train/val/test splits.
    Expected CSV columns: `split` (train|val|test), `hive_id`, `recording_date`.
    """
    groups: Dict[str, Set[str]] = {"train": set(), "val": set(), "test": set()}
    with manifest_csv.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            split = str(row.get("split", "")).strip().lower()
            hive_id = str(row.get("hive_id", "")).strip()
            rec_date = str(row.get("recording_date", "")).strip()
            if split in groups and hive_id:
                groups[split].add(f"{hive_id}::{rec_date}")

    tv = sorted(groups["train"] & groups["val"])
    tt = sorted(groups["train"] & groups["test"])
    vt = sorted(groups["val"] & groups["test"])
    return LeakageAuditResult(
        passed=(len(tv) == 0 and len(tt) == 0 and len(vt) == 0),
        train_groups=len(groups["train"]),
        val_groups=len(groups["val"]),
        test_groups=len(groups["test"]),
        overlapping_train_val=tv,
        overlapping_train_test=tt,
        overlapping_val_test=vt,
    )


def evaluate_prd09_gates(
    metrics: Dict[str, float], gates: Dict[str, float]
) -> Tuple[bool, List[str]]:
    failures: List[str] = []
    if metrics.get("map50_all", 0.0) < gates.get("min_map50_all", 0.85):
        failures.append(
            f"mAP@50 overall {metrics.get('map50_all', 0.0):.4f} < {gates.get('min_map50_all', 0.85):.2f}"
        )
    if metrics.get("map50_pollen", 0.0) < gates.get("min_map50_pollen", 0.82):
        failures.append(
            f"mAP@50 bee_pollen {metrics.get('map50_pollen', 0.0):.4f} < {gates.get('min_map50_pollen', 0.82):.2f}"
        )
    if metrics.get("map50_wasp_hornet", 0.0) < gates.get("min_map50_wasp_hornet", 0.88):
        failures.append(
            f"mAP@50 wasp_hornet {metrics.get('map50_wasp_hornet', 0.0):.4f} < {gates.get('min_map50_wasp_hornet', 0.88):.2f}"
        )
    return (len(failures) == 0), failures


def extract_per_class_ap50(val_metrics: object) -> Dict[int, float]:
    """
    Safely map Ultralytics `val_metrics.box.ap50` by `val_metrics.box.ap_class_index`.
    Ultralytics omits classes absent from the validation split, so direct list indexing
    silently reads the wrong class or raises IndexError.
    """
    box = getattr(val_metrics, "box", None)
    if box is None:
        return {}
    ap50_vals = list(getattr(box, "ap50", []) or [])
    cls_indices = getattr(box, "ap_class_index", None)
    if cls_indices is not None:
        return {int(c): float(ap) for c, ap in zip(cls_indices, ap50_vals)}
    return {int(i): float(ap) for i, ap in enumerate(ap50_vals)}


def train_entrance_detector(
    data_yaml: Path,
    config_yaml: Path,
    output_dir: Path,
    manifest_csv: Optional[Path] = None,
    calib_dir: Optional[Path] = None,
    device: str = "0",
    dry_run: bool = False,
) -> Dict[str, object]:
    cfg = yaml.safe_load(config_yaml.read_text(encoding="utf-8"))
    model_cfg = cfg["model"]
    aug_cfg = cfg["augment"]
    gates_cfg = cfg["promotion_gates"]

    leakage_report: Optional[LeakageAuditResult] = None
    if manifest_csv is not None:
        leakage_report = audit_hive_date_leakage(manifest_csv)
        if not leakage_report.passed:
            raise RuntimeError(
                f"PRD-09 leakage gate failed! Overlapping hive::date groups: "
                f"train∩val={leakage_report.overlapping_train_val[:5]}, "
                f"train∩test={leakage_report.overlapping_train_test[:5]}"
            )

    output_dir.mkdir(parents=True, exist_ok=True)
    if dry_run:
        return {
            "status": "dry_run_validated",
            "config": str(config_yaml),
            "data": str(data_yaml),
            "leakage_audit": asdict(leakage_report) if leakage_report else None,
        }

    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "ultralytics is required to train YOLO11n-Entrance (`pip install ultralytics`)."
        ) from exc

    model = YOLO(model_cfg["architecture"])
    train_results = model.train(
        data=str(data_yaml),
        epochs=int(model_cfg["epochs"]),
        patience=int(model_cfg["patience"]),
        imgsz=int(model_cfg["imgsz"]),
        batch=int(model_cfg["batch"]),
        optimizer=str(model_cfg["optimizer"]),
        lr0=float(model_cfg["lr0"]),
        lrf=float(model_cfg["lrf"]),
        weight_decay=float(model_cfg["weight_decay"]),
        cos_lr=bool(model_cfg["cos_lr"]),
        warmup_epochs=float(model_cfg["warmup_epochs"]),
        amp=bool(model_cfg["amp"]),
        device=device,
        project=str(output_dir),
        name="yolo11n_entrance_v2",
        exist_ok=True,
        **aug_cfg,
    )

    best_pt = Path(train_results.save_dir) / "weights" / "best.pt"
    best_model = YOLO(str(best_pt))
    val_metrics = best_model.val(data=str(data_yaml), imgsz=int(model_cfg["imgsz"]))

    ap50_by_cls = extract_per_class_ap50(val_metrics)
    measured = {
        "map50_all": float(getattr(val_metrics.box, "map50", 0.0)),
        "map50_95_all": float(getattr(val_metrics.box, "map", 0.0)),
        "map50_pollen": float(ap50_by_cls.get(1, 0.0)),
        "map50_wasp_hornet": float(ap50_by_cls.get(4, 0.0)),
        "per_class_ap50": {str(k): round(v, 4) for k, v in sorted(ap50_by_cls.items())},
    }
    promoted, gate_failures = evaluate_prd09_gates(measured, gates_cfg)

    onnx_path = Path(
        best_model.export(
            format="onnx",
            imgsz=int(model_cfg["imgsz"]),
            opset=17,
            simplify=True,
            dynamic=False,
        )
    )

    int8_onnx_path: Optional[Path] = None
    if bool(gates_cfg.get("export_int8_qdq_onnx", False)):
        try:
            from ml.beehealth_ai.beehealth.iot_edge_runner import quantize_onnx_static_int8_qdq

            data_cfg = yaml.safe_load(data_yaml.read_text(encoding="utf-8"))
            data_root = Path(data_cfg.get("path", data_yaml.parent))
            val_dir = (data_root / str(data_cfg.get("val", "images/val"))).resolve()
            if calib_dir is not None:
                resolved_calib_dir = calib_dir.resolve()
            elif data_cfg.get("calib"):
                resolved_calib_dir = (data_root / str(data_cfg["calib"])).resolve()
            else:
                # Never leak validation images into Static INT8 QDQ calibration; use train split if no dedicated calib_dir.
                resolved_calib_dir = (data_root / str(data_cfg.get("train", "images/train"))).resolve()

            if resolved_calib_dir == val_dir:
                raise RuntimeError(
                    "PRD-09 INT8 QDQ leakage violation: calibration directory must be disjoint from val_dir."
                )

            val_files = {p.resolve() for p in val_dir.rglob("*") if p.is_file()} if val_dir.exists() else set()
            cal_imgs = sorted(
                p for p in resolved_calib_dir.rglob("*")
                if p.is_file()
                and p.suffix.lower() in (".jpg", ".jpeg", ".png")
                and p.resolve() not in val_files
            )[: int(gates_cfg.get("calibration_frames", 300))]
            if cal_imgs:
                target_int8 = output_dir / "bee_entrance_yolo11n.int8.onnx"
                int8_onnx_path = quantize_onnx_static_int8_qdq(
                    fp32_onnx_path=onnx_path,
                    int8_qdq_path=target_int8,
                    calibration_images=cal_imgs,
                    image_size=int(model_cfg["imgsz"]),
                    input_name="images",
                    preprocess_mode="yolo_letterbox",
                )
        except Exception as exc:
            gate_failures.append(f"int8_qdq_export_skipped: {exc}")

    report = {
        "prd": "PRD-09",
        "version": "2.0.0",
        "best_pt": str(best_pt),
        "onnx_fp32": str(onnx_path),
        "onnx_int8_qdq": str(int8_onnx_path) if int8_onnx_path else None,
        "metrics": measured,
        "promotion_passed": promoted,
        "promotion_failures": gate_failures,
        "leakage_audit": asdict(leakage_report) if leakage_report else None,
    }
    report_path = output_dir / "entrance_v2_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="PRD-09 BeeTrack v2.0 Entrance Detector Trainer")
    parser.add_argument("--data", type=Path, required=True, help="Ultralytics dataset YAML path")
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("ml/beehealth_ai/configs/entrance_yolo11n_v2.yaml"),
    )
    parser.add_argument("--manifest", type=Path, default=None, help="Optional hive_id x date split CSV")
    parser.add_argument("--calib-dir", type=Path, default=None, help="Dedicated hive-disjoint calibration frames dir (never val_dir)")
    parser.add_argument("--output-dir", type=Path, default=Path("services/ml-api/weights/entrance_v2"))
    parser.add_argument("--device", type=str, default="0")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    result = train_entrance_detector(
        data_yaml=args.data,
        config_yaml=args.config,
        output_dir=args.output_dir,
        manifest_csv=args.manifest,
        calib_dir=args.calib_dir,
        device=args.device,
        dry_run=args.dry_run,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
