"""Standalone Evaluation & External Field Validation CLI for BeeHealthAI v2.0."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any, Dict

import numpy as np
from PIL import Image, ImageOps

from .constants import BEEIMAGE_CLASSES
from .data import load_beeimage_records
from .infer import BeeHealthPredictor
from .iot_edge_runner import apply_iot_domain_shift
from .metrics import evaluate_predictions, render_markdown_report


DOMAIN_SHIFT_PROFILES = {
    "motion_blur": {"blur_radius": 1.5, "brightness_factor": 1.0, "noise_std": 0.0},
    "low_light": {"blur_radius": 0.0, "brightness_factor": 0.65, "noise_std": 0.02},
    "sun_glare": {"blur_radius": 0.0, "brightness_factor": 1.35, "noise_std": 0.0},
    "cmos_noise_blur": {"blur_radius": 1.0, "brightness_factor": 0.85, "noise_std": 0.04},
}


def evaluate_dataset(
    model_path: Path,
    data_dir: Path,
    fmt: str = "imagefolder",
    use_tta: bool = True,
    tta_views: int = 4,
    run_domain_shift: bool = False,
    out_json: Path | None = None,
    out_md: Path | None = None,
) -> Dict[str, Any]:
    predictor = BeeHealthPredictor(model_path=model_path)
    records = load_beeimage_records(data_dir=data_dir, fmt=fmt)

    y_true = np.array([r.label_idx for r in records], dtype=np.int64)
    probs = np.zeros((len(records), len(BEEIMAGE_CLASSES)), dtype=np.float64)
    latencies = []

    for i, rec in enumerate(records):
        with Image.open(rec.image_path) as raw_img:
            img = ImageOps.exif_transpose(raw_img).convert("RGB")
        t0 = time.perf_counter()
        res = predictor.predict_pil(img, use_tta=use_tta, tta_views=tta_views)
        latencies.append((time.perf_counter() - t0) * 1000.0)
        for cls_idx, cls_name in enumerate(BEEIMAGE_CLASSES):
            probs[i, cls_idx] = res["probabilities"].get(cls_name, 0.0)

    report = evaluate_predictions(y_true, probs, latency_ms=float(np.mean(latencies)) if latencies else None)
    report["model_path"] = str(model_path)
    report["data_dir"] = str(data_dir)
    report["use_tta"] = use_tta

    if run_domain_shift and len(records) > 0:
        shift_results: Dict[str, Any] = {}
        clean_wf1 = float(report["weighted_f1"])
        for profile_name, params in DOMAIN_SHIFT_PROFILES.items():
            s_probs = np.zeros((len(records), len(BEEIMAGE_CLASSES)), dtype=np.float64)
            for i, rec in enumerate(records):
                with Image.open(rec.image_path) as raw_img:
                    raw_rgb = ImageOps.exif_transpose(raw_img).convert("RGB")
                corrupted = apply_iot_domain_shift(raw_rgb, seed=42 + i, **params)
                res = predictor.predict_pil(corrupted, use_tta=use_tta, tta_views=tta_views)
                for cls_idx, cls_name in enumerate(BEEIMAGE_CLASSES):
                    s_probs[i, cls_idx] = res["probabilities"].get(cls_name, 0.0)
            s_rep = evaluate_predictions(y_true, s_probs)
            shift_results[profile_name] = {
                "weighted_f1": s_rep["weighted_f1"],
                "wf1_drop_vs_clean": round(clean_wf1 - float(s_rep["weighted_f1"]), 4),
                "ece_10bin": s_rep["ece_10bin"],
                "brier_score": s_rep["brier_score"],
                "iot_precision_gate": s_rep["iot_precision_gate"],
            }
        report["domain_shift_stress"] = shift_results

    if out_json:
        out_json.parent.mkdir(parents=True, exist_ok=True)
        out_json.write_text(json.dumps(report, indent=2), encoding="utf-8")
    if out_md:
        out_md.parent.mkdir(parents=True, exist_ok=True)
        out_md.write_text(render_markdown_report(report, title="BeeHealthAI v2.0 — External Evaluation"), encoding="utf-8")

    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate a BeeHealthAI checkpoint or ONNX model on held-out/external data")
    parser.add_argument("--checkpoint", type=str, required=True, help="Path to .pt or .onnx model")
    parser.add_argument("--data-dir", type=str, required=True, help="Evaluation dataset directory")
    parser.add_argument("--format", type=str, default="imagefolder", choices=["beeimage_csv", "imagefolder"])
    parser.add_argument("--tta", action="store_true", help="Enable 4-view Test-Time Augmentation")
    parser.add_argument("--tta-views", type=int, default=4)
    parser.add_argument("--domain-shift", action="store_true", help="Run IoT camera blur/noise/brightness stress suite")
    parser.add_argument("--out-json", type=str, default=None)
    parser.add_argument("--out-md", type=str, default=None)
    args = parser.parse_args()

    report = evaluate_dataset(
        model_path=Path(args.checkpoint),
        data_dir=Path(args.data_dir),
        fmt=args.format,
        use_tta=args.tta,
        tta_views=args.tta_views,
        run_domain_shift=bool(args.domain_shift),
        out_json=Path(args.out_json) if args.out_json else None,
        out_md=Path(args.out_md) if args.out_md else None,
    )
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
