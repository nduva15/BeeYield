"""Single-image and batch inference engine (PyTorch .pt + ONNX Runtime .onnx) with TTA & Grad-CAM."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from PIL import Image, ImageOps

from .constants import (
    BEEIMAGE_CLASSES,
    CLASS_DISPLAY_NAMES,
    CLASS_FIELD_ACTIONS,
    LIMITATIONS_DISCLOSURE,
    MODEL_PACKAGE_VERSION,
    normalize_class_names,
)
from .data import IMAGE_EXTENSIONS, build_tta_numpy_batch, preprocess_pil_to_numpy
from .models import build_classifier, generate_gradcam_overlay


def _softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(0.25, float(temperature))
    scaled = logits / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


def compute_energy_ood_score(logits: np.ndarray, temperature: float = 1.0) -> float:
    """Logit-space free-energy OOD score E(x; f) = -T * log sum exp(f_i / T) (Liu et al., 2020)."""
    t = max(0.25, float(temperature))
    arr = np.asarray(logits, dtype=np.float64)
    if arr.ndim == 1:
        arr = arr[None, :]
    scaled = arr / t
    max_s = np.max(scaled, axis=1, keepdims=True)
    lse = max_s[:, 0] + np.log(np.maximum(np.sum(np.exp(scaled - max_s), axis=1), 1e-12))
    return float(np.mean(-t * lse))


def _resolve_onnx_meta_path(model_path: Path) -> Optional[Path]:
    """Resolve sidecar `.meta.json` for FP32 or quantized (`.int8.onnx` / `.fp16.onnx`) ONNX models."""
    candidates = [model_path.with_suffix(".meta.json")]
    name = model_path.name
    for suffix in (".int8.onnx", ".fp16.onnx", "_int8.onnx"):
        if name.endswith(suffix):
            candidates.append(model_path.with_name(name[: -len(suffix)] + ".meta.json"))
    for cand in candidates:
        if cand.exists() and cand.is_file():
            return cand
    return None


class BeeHealthPredictor:
    """Unified inference wrapper supporting both ONNX Runtime (.onnx) and PyTorch (.pt) checkpoints."""

    def __init__(self, model_path: Path, device: Optional[str] = None):
        self.model_path = Path(model_path)
        self.classes: List[str] = list(BEEIMAGE_CLASSES)
        self.image_size: int = 224
        self.backbone: str = "unknown"
        self.temperature: float = 1.0
        self.ood_energy_threshold: Optional[float] = None
        self.backend: str = "onnx" if self.model_path.suffix.lower() == ".onnx" else "pytorch"
        self.metadata: Dict[str, Any] = {}
        self._ort_session = None
        self._pt_model = None
        self._device = None

        if self.backend == "onnx":
            import onnxruntime as ort

            providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if device == "cuda" else ["CPUExecutionProvider"]
            available = ort.get_available_providers()
            chosen = [p for p in providers if p in available] or ["CPUExecutionProvider"]
            self._ort_session = ort.InferenceSession(str(self.model_path), providers=chosen)
            meta_file = _resolve_onnx_meta_path(self.model_path)
            if meta_file is not None:
                self.metadata = json.loads(meta_file.read_text(encoding="utf-8"))
                raw_classes = self.metadata.get("class_names") or self.metadata.get("classes") or self.classes
                self.classes = normalize_class_names(raw_classes)
                self.image_size = int(self.metadata.get("img_size") or self.metadata.get("image_size") or self.image_size)
                self.backbone = str(self.metadata.get("arch") or self.metadata.get("backbone") or self.backbone)
                self.temperature = max(0.25, float(self.metadata.get("temperature") or 1.0))
                if self.metadata.get("ood_energy_threshold") is not None:
                    self.ood_energy_threshold = float(self.metadata["ood_energy_threshold"])
        else:
            import torch

            self._device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
            ckpt = torch.load(self.model_path, map_location=self._device, weights_only=False)
            self.backbone = str(ckpt.get("arch") or ckpt.get("backbone") or "tf_efficientnetv2_s.in21k_ft_in1k")
            self.image_size = int(ckpt.get("img_size") or ckpt.get("image_size") or 224)
            raw_classes = ckpt.get("class_names") or ckpt.get("classes") or self.classes
            self.classes = normalize_class_names(raw_classes)
            self.temperature = max(0.25, float(ckpt.get("temperature") or 1.0))
            if ckpt.get("ood_energy_threshold") is not None:
                self.ood_energy_threshold = float(ckpt["ood_energy_threshold"])
            self.metadata = {
                "backbone": self.backbone,
                "best_fold_weighted_f1": ckpt.get("best_weighted_f1"),
                "package_version": ckpt.get("package_version", MODEL_PACKAGE_VERSION),
            }
            model = build_classifier(self.backbone, num_classes=len(self.classes), pretrained=False, drop_rate=0.0)
            model.load_state_dict(ckpt["model_state_dict"])
            model.to(self._device)
            model.eval()
            self._pt_model = model

    def predict_pil(
        self,
        image: Image.Image,
        use_tta: bool = True,
        tta_views: int = 4,
        return_gradcam: bool = False,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        image = ImageOps.exif_transpose(image)
        batch_np = (
            build_tta_numpy_batch(image, image_size=self.image_size, views=tta_views)
            if use_tta
            else preprocess_pil_to_numpy(image, image_size=self.image_size)[None, ...]
        )

        if self.backend == "onnx":
            input_name = self._ort_session.get_inputs()[0].name
            logits = self._ort_session.run(None, {input_name: batch_np})[0]
            probs = _softmax(logits, self.temperature).mean(axis=0)
            energy_score = compute_energy_ood_score(logits, self.temperature)
            gradcam_img = None
        else:
            import torch

            tensor = torch.from_numpy(batch_np).to(self._device)
            with torch.no_grad():
                logits = self._pt_model(tensor)
                probs = torch.softmax(logits / max(0.25, self.temperature), dim=1).mean(dim=0).cpu().numpy()
                energy_score = compute_energy_ood_score(logits.cpu().numpy(), self.temperature)
            gradcam_img = None
            if return_gradcam:
                single = torch.from_numpy(preprocess_pil_to_numpy(image, image_size=self.image_size)[None, ...]).to(self._device)
                gradcam_img, _ = generate_gradcam_overlay(self._pt_model, single, image)

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        best_idx = int(np.argmax(probs))
        best_cls = self.classes[best_idx]
        prob_map = {cls_name: round(float(probs[i]), 4) for i, cls_name in enumerate(self.classes)}
        ood_flagged = (
            bool(energy_score > self.ood_energy_threshold)
            if self.ood_energy_threshold is not None
            else False
        )

        result: Dict[str, Any] = {
            "predicted_class": best_cls,
            "display_name": CLASS_DISPLAY_NAMES.get(best_cls, best_cls),
            "confidence": round(float(probs[best_idx]), 4),
            "probabilities": prob_map,
            "recommended_action": CLASS_FIELD_ACTIONS.get(best_cls, "Inspect colony frames physically."),
            "energy_ood_score": round(energy_score, 4),
            "ood_flagged": ood_flagged,
            "temperature": round(self.temperature, 4),
            "latency_ms": latency_ms,
            "backend": self.backend,
            "backbone": self.backbone,
            "tta_views": tta_views if use_tta else 1,
            "model_version": MODEL_PACKAGE_VERSION,
            "limitations_disclosure": LIMITATIONS_DISCLOSURE,
        }
        if gradcam_img is not None:
            result["gradcam_image"] = gradcam_img
        return result


def main() -> int:
    parser = argparse.ArgumentParser(description="BeeHealthAI v2.0 — Single or Batch Inference")
    parser.add_argument("--model", type=str, required=True, help="Path to .onnx or .pt checkpoint")
    parser.add_argument("--input", type=str, required=True, help="Image file or folder of images")
    parser.add_argument("--no-tta", action="store_true")
    parser.add_argument("--gradcam-out", type=str, default=None, help="Optional PNG path for Grad-CAM (.pt only)")
    parser.add_argument("--out-json", type=str, default=None)
    args = parser.parse_args()

    predictor = BeeHealthPredictor(Path(args.model))
    inp = Path(args.input)
    files = [inp] if inp.is_file() else sorted(p for p in inp.rglob("*") if p.suffix.lower() in IMAGE_EXTENSIONS)

    results = []
    for path in files:
        with Image.open(path) as raw_img:
            img = ImageOps.exif_transpose(raw_img).convert("RGB")
        res = predictor.predict_pil(img, use_tta=not args.no_tta, return_gradcam=bool(args.gradcam_out and len(files) == 1))
        if "gradcam_image" in res and args.gradcam_out:
            res.pop("gradcam_image").save(args.gradcam_out)
        res["file"] = str(path)
        results.append(res)

    payload = results[0] if len(results) == 1 else results
    if args.out_json:
        Path(args.out_json).write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps(payload, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
