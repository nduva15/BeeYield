"""Export trained BeeHealthAI PyTorch checkpoints (.pt) to ONNX (opset 17) with parity & CPU latency checks."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any, Dict

import numpy as np

from .constants import (
    BEEIMAGE_CLASSES,
    CLINICAL_GOVERNANCE_DISCLOSURE,
    IMAGENET_MEAN,
    IMAGENET_STD,
    LIMITATIONS_DISCLOSURE,
    MODEL_PACKAGE_VERSION,
    normalize_class_names,
)
from .iot_edge_runner import quantize_onnx_dynamic_int8, quantize_onnx_static_int8_qdq
from .models import build_classifier
from .ota_manager import build_atomic_manifest


def export_checkpoint_to_onnx(
    checkpoint_path: Path,
    onnx_out_path: Path,
    opset: int = 17,
    benchmark_runs: int = 20,
    quantize_int8: bool = False,
    quantize_static_qdq: bool = False,
    calibration_dir: Path | None = None,
    emit_ota_manifest: bool = True,
) -> Dict[str, Any]:
    import onnxruntime as ort
    import torch

    ckpt = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    backbone = str(ckpt.get("arch") or ckpt.get("backbone") or "tf_efficientnetv2_s.in21k_ft_in1k")
    image_size = int(ckpt.get("img_size") or ckpt.get("image_size") or 224)
    raw_classes = ckpt.get("class_names") or ckpt.get("classes") or BEEIMAGE_CLASSES
    classes = normalize_class_names(raw_classes)

    model = build_classifier(backbone=backbone, num_classes=len(classes), pretrained=False, drop_rate=0.0)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    dummy = torch.randn(1, 3, image_size, image_size, dtype=torch.float32)
    onnx_out_path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model,
        dummy,
        str(onnx_out_path),
        export_params=True,
        opset_version=opset,
        do_constant_folding=True,
        input_names=["image"],
        output_names=["logits"],
        dynamic_axes={"image": {0: "batch_size"}, "logits": {0: "batch_size"}},
    )

    # Verify numerical parity + CPU latency via ONNX Runtime
    with torch.no_grad():
        pt_out = model(dummy).numpy()

    session = ort.InferenceSession(str(onnx_out_path), providers=["CPUExecutionProvider"])
    ort_out = session.run(["logits"], {"image": dummy.numpy()})[0]
    max_abs_diff = float(np.max(np.abs(pt_out - ort_out)))

    latencies = []
    for _ in range(max(1, benchmark_runs)):
        t0 = time.perf_counter()
        session.run(["logits"], {"image": dummy.numpy()})
        latencies.append((time.perf_counter() - t0) * 1000.0)

    edge_gating_cfg = (ckpt.get("config") or {}).get("edge_gating") or {
        "disease_alert_threshold": 0.87,
        "yolo_varroa_conf_threshold": 0.50,
        "uncertain_active_learning_threshold": 0.60,
    }
    meta: Dict[str, Any] = {
        "schema_version": "3.0",
        "task": "bee_health_6class",
        "package_version": MODEL_PACKAGE_VERSION,
        "arch": backbone,
        "backbone": backbone,
        "img_size": image_size,
        "image_size": image_size,
        "preprocessing": {
            "color_space": "RGB",
            "exif_transpose": True,
            "resize_mode": "bilinear",
            "scale": "imagenet_norm",
            "mean": list(IMAGENET_MEAN),
            "std": list(IMAGENET_STD),
        },
        "tta_policy": ["orig", "hflip", "vflip", "hvflip_180"],
        "class_names": classes,
        "classes": classes,
        "temperature": float(ckpt.get("temperature", 1.0)),
        "edge_gating": edge_gating_cfg,
        "onnx_opset": opset,
        "max_abs_diff_vs_pytorch": round(max_abs_diff, 6),
        "cpu_latency_ms_mean": round(float(np.mean(latencies)), 2),
        "cpu_latency_ms_p95": round(float(np.percentile(latencies, 95)), 2),
        "best_fold_weighted_f1": ckpt.get("best_weighted_f1"),
        "source_checkpoint": str(checkpoint_path),
        "limitations_disclosure": LIMITATIONS_DISCLOSURE,
        "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }
    if quantize_static_qdq and calibration_dir is not None and Path(calibration_dir).is_dir():
        cal_imgs = sorted(
            p for p in Path(calibration_dir).rglob("*")
            if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
        )[:500]
        if cal_imgs:
            qdq_path = onnx_out_path.with_name(f"{onnx_out_path.stem}_static_int8_qdq.onnx")
            quantize_onnx_static_int8_qdq(
                onnx_out_path,
                qdq_path,
                calibration_images=cal_imgs,
                image_size=image_size,
                input_name="image",
            )
            q_sess = ort.InferenceSession(str(qdq_path), providers=["CPUExecutionProvider"])
            q_lat = []
            for _ in range(max(1, benchmark_runs)):
                t0 = time.perf_counter()
                q_sess.run(["logits"], {"image": dummy.numpy()})
                q_lat.append((time.perf_counter() - t0) * 1000.0)
            meta["static_int8_qdq_path"] = str(qdq_path)
            meta["static_int8_calibration_count"] = len(cal_imgs)
            meta["static_int8_cpu_latency_ms_p95"] = round(float(np.percentile(q_lat, 95)), 2)
            qdq_path.with_suffix(".meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    elif quantize_int8:
        int8_path = onnx_out_path.with_name(f"{onnx_out_path.stem}_int8.onnx")
        quantize_onnx_dynamic_int8(onnx_out_path, int8_path)
        q_sess = ort.InferenceSession(str(int8_path), providers=["CPUExecutionProvider"])
        q_lat = []
        for _ in range(max(1, benchmark_runs)):
            t0 = time.perf_counter()
            q_sess.run(["logits"], {"image": dummy.numpy()})
            q_lat.append((time.perf_counter() - t0) * 1000.0)
        meta["int8_onnx_path"] = str(int8_path)
        meta["int8_cpu_latency_ms_mean"] = round(float(np.mean(q_lat)), 2)
        int8_path.with_suffix(".meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    meta_path = onnx_out_path.with_suffix(".meta.json")
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    if emit_ota_manifest:
        primary_weights = Path(meta.get("static_int8_qdq_path") or onnx_out_path)
        manifest = build_atomic_manifest(
            model_version=f"{MODEL_PACKAGE_VERSION}-{backbone}",
            weights_path=primary_weights,
            temperature_t=meta["temperature"],
            optical_thresholds={"min_tenengrad": 60.0, "max_glare_pct": 8.0, "min_ood_score": 0.65},
            runtime_config={"image_size": image_size, "edge_gating": edge_gating_cfg},
            manifest_out_path=onnx_out_path.parent / "model_manifest.json",
        )
        meta["manifest_sha256"] = manifest["manifest_sha256"]
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description="Export BeeHealthAI .pt checkpoint to ONNX (+ optional INT8)")
    parser.add_argument("--checkpoint", type=str, required=True)
    parser.add_argument("--out", type=str, default="artifacts/beehealth_v2.onnx")
    parser.add_argument("--opset", type=int, default=17)
    parser.add_argument("--quantize-int8", action="store_true", help="Legacy dynamic INT8 ONNX")
    parser.add_argument("--quantize-static-qdq", action="store_true", help="PRD-03 Static INT8 QDQ ONNX for CNNs")
    parser.add_argument("--calibration-dir", type=str, default=None, help="Stratified Kenyan hive calibration images dir")
    args = parser.parse_args()

    meta = export_checkpoint_to_onnx(
        Path(args.checkpoint),
        Path(args.out),
        opset=args.opset,
        quantize_int8=bool(args.quantize_int8),
        quantize_static_qdq=bool(args.quantize_static_qdq),
        calibration_dir=Path(args.calibration_dir) if args.calibration_dir else None,
    )
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
