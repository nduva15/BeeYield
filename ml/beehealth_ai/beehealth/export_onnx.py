"""Export trained BeeHealthAI PyTorch checkpoints (.pt) to ONNX (opset 17) with parity & CPU latency checks."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any, Dict

import numpy as np

from .constants import BEEIMAGE_CLASSES, LIMITATIONS_DISCLOSURE, MODEL_PACKAGE_VERSION
from .iot_edge_runner import quantize_onnx_dynamic_int8
from .models import build_classifier


def export_checkpoint_to_onnx(
    checkpoint_path: Path,
    onnx_out_path: Path,
    opset: int = 17,
    benchmark_runs: int = 20,
    quantize_int8: bool = False,
) -> Dict[str, Any]:
    import onnxruntime as ort
    import torch

    ckpt = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    backbone = str(ckpt.get("backbone", "tf_efficientnetv2_s.in21k_ft_in1k"))
    image_size = int(ckpt.get("image_size", 224))
    classes = list(ckpt.get("classes", BEEIMAGE_CLASSES))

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
        "package_version": MODEL_PACKAGE_VERSION,
        "backbone": backbone,
        "image_size": image_size,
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
    }
    if quantize_int8:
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
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description="Export BeeHealthAI .pt checkpoint to ONNX (+ optional INT8)")
    parser.add_argument("--checkpoint", type=str, required=True)
    parser.add_argument("--out", type=str, default="artifacts/beehealth_v2.onnx")
    parser.add_argument("--opset", type=int, default=17)
    parser.add_argument("--quantize-int8", action="store_true", help="Also export dynamic INT8 ONNX for Pi 4/5")
    args = parser.parse_args()

    meta = export_checkpoint_to_onnx(
        Path(args.checkpoint),
        Path(args.out),
        opset=args.opset,
        quantize_int8=bool(args.quantize_int8),
    )
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
