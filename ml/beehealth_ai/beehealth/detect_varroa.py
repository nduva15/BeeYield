"""Optional YOLOv8 / YOLOv11 Varroa Mite & Deformed Wing Detection Branch (PRD Secondary Goal)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List


def _require_ultralytics():
    try:
        from ultralytics import YOLO

        return YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Ultralytics is required for the optional YOLO Varroa detection branch. "
            "Install via: pip install ultralytics"
        ) from exc


def train_varroa_detector(
    data_yaml: Path,
    model_name: str = "yolov8n.pt",
    epochs: int = 60,
    imgsz: int = 640,
    batch: int = 16,
    project: str = "artifacts/yolo_varroa",
    seed: int = 42,
) -> Dict[str, Any]:
    YOLO = _require_ultralytics()
    model = YOLO(model_name)
    results = model.train(
        data=str(data_yaml),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        project=project,
        name="varroa_detector",
        seed=seed,
        deterministic=True,
    )
    metrics = getattr(results, "results_dict", {}) or {}
    map50 = float(metrics.get("metrics/mAP50(B)", 0.0))
    return {
        "model": model_name,
        "data_yaml": str(data_yaml),
        "map50": round(map50, 4),
        "target_map50_met": map50 >= 0.90,
        "results_dict": {k: float(v) for k, v in metrics.items()},
    }


def detect_varroa_on_image(
    weights_path: Path,
    image_path: Path,
    conf: float = 0.25,
    iou: float = 0.45,
) -> Dict[str, Any]:
    YOLO = _require_ultralytics()
    model = YOLO(str(weights_path))
    preds = model.predict(str(image_path), conf=conf, iou=iou, verbose=False)
    detections: List[Dict[str, Any]] = []
    if preds:
        r = preds[0]
        names = r.names or {}
        for box in r.boxes:
            x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
            cls_id = int(box.cls[0].item())
            detections.append({
                "label": str(names.get(cls_id, cls_id)),
                "confidence": round(float(box.conf[0].item()), 4),
                "bbox_xyxy": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
            })
    return {
        "image": str(image_path),
        "detections": detections,
        "count": len(detections),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="BeeHealthAI v2.0 — Optional YOLO Varroa Detection CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    tr = sub.add_parser("train", help="Train YOLOv8/YOLOv11 Varroa detector")
    tr.add_argument("--data", type=str, required=True, help="YOLO data.yaml path")
    tr.add_argument("--model", type=str, default="yolov8n.pt")
    tr.add_argument("--epochs", type=int, default=60)
    tr.add_argument("--imgsz", type=int, default=640)
    tr.add_argument("--batch", type=int, default=16)
    tr.add_argument("--project", type=str, default="artifacts/yolo_varroa")

    pr = sub.add_parser("predict", help="Run Varroa detection on an image")
    pr.add_argument("--weights", type=str, required=True)
    pr.add_argument("--image", type=str, required=True)
    pr.add_argument("--conf", type=float, default=0.25)
    pr.add_argument("--iou", type=float, default=0.45)

    args = parser.parse_args()
    if args.cmd == "train":
        out = train_varroa_detector(
            Path(args.data),
            model_name=args.model,
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            project=args.project,
        )
    else:
        out = detect_varroa_on_image(Path(args.weights), Path(args.image), conf=args.conf, iou=args.iou)

    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
