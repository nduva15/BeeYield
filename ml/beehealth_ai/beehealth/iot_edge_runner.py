"""
BeeHealthAI — Production IoT Edge Inference, Calibration & Domain-Shift Runner
==============================================================================
Designed for resource-constrained edge nodes (Raspberry Pi 4/5, NVIDIA Jetson
Nano / Orin Nano, Coral TPU hosts).

Implements:
  1. Temperature-scaled ONNX Runtime classification (<150–250 ms target on Pi 4).
  2. Optional YOLO Varroa / Deformed-Wing object-detection fusion (`conf >= 0.50`).
  3. High-precision alert gating: triggers a hive alert ONLY when a disease class
     exceeds the calibrated confidence threshold (default >= 0.87).
  4. Active-learning queue: logs uncertain predictions (< 0.60) for local Kenyan
     hive fine-tuning without spamming beekeepers with false alarms.
  5. Domain-shift perturbation helper (blur, sensor noise, brightness shift) and
     ONNX dynamic INT8 quantization helper.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

from .constants import BEEIMAGE_CLASSES, CLASS_DISPLAY_NAMES, CLASS_FIELD_ACTIONS
from .data import preprocess_pil_to_numpy
from .metrics import softmax_with_temperature


@dataclass
class EdgeGatingConfig:
    disease_alert_threshold: float = 0.87
    yolo_varroa_conf_threshold: float = 0.50
    uncertain_threshold: float = 0.60
    healthy_class_name: str = "healthy"


@dataclass
class YoloDetection:
    cls: str
    conf: float
    box_xyxy: Optional[List[float]] = None


def evaluate_edge_decision(
    predicted_class: str,
    calibrated_prob: float,
    yolo_detections: Optional[Sequence[YoloDetection]] = None,
    config: Optional[EdgeGatingConfig] = None,
) -> Dict[str, Any]:
    """
    Pure, deterministic IoT edge decision gate combining calibrated classifier
    probabilities with optional YOLO Varroa/Deformed-Wing detections.
    """
    cfg = config or EdgeGatingConfig()
    dets = list(yolo_detections or [])
    is_disease = predicted_class.lower() != cfg.healthy_class_name.lower()

    high_conf_varroa = [
        d for d in dets if d.cls.lower() in ("varroa", "varroa_mite", "mite") and d.conf >= cfg.yolo_varroa_conf_threshold
    ]
    high_conf_deformed = [
        d for d in dets if d.cls.lower() in ("deformed", "deformed_wing") and d.conf >= cfg.yolo_varroa_conf_threshold
    ]

    status = "monitor"
    alert_triggered = False
    alert_message: Optional[str] = None
    log_for_active_learning = False

    if is_disease and calibrated_prob >= cfg.disease_alert_threshold:
        alert_triggered = True
        if high_conf_varroa:
            status = "critical_alert"
            alert_message = (
                f"High-confidence Varroa confirmed ({len(high_conf_varroa)} mite detection(s), "
                f"classifier={calibrated_prob:.2f})"
            )
        else:
            status = "disease_alert"
            disp = CLASS_DISPLAY_NAMES.get(predicted_class, predicted_class)
            alert_message = f"High-confidence {disp} alert (calibrated prob={calibrated_prob:.2f})"
    elif high_conf_varroa and calibrated_prob >= cfg.uncertain_threshold:
        alert_triggered = True
        status = "varroa_detection_alert"
        alert_message = f"YOLO detected {len(high_conf_varroa)} high-confidence Varroa mite(s)"
    elif calibrated_prob < cfg.uncertain_threshold:
        status = "uncertain_logged"
        log_for_active_learning = True
    elif not is_disease:
        status = "healthy"
    else:
        # Borderline disease prediction (0.60 <= prob < 0.87): suppress false alarm, flag for review
        status = "borderline_review"
        log_for_active_learning = True

    return {
        "status": status,
        "alert_triggered": alert_triggered,
        "alert_message": alert_message,
        "log_for_active_learning": log_for_active_learning,
        "predicted_class": predicted_class,
        "display_name": CLASS_DISPLAY_NAMES.get(predicted_class, predicted_class),
        "calibrated_prob": round(float(calibrated_prob), 4),
        "varroa_detections_count": len(high_conf_varroa),
        "deformed_wing_detections_count": len(high_conf_deformed),
        "recommended_action": CLASS_FIELD_ACTIONS.get(predicted_class, "Inspect colony frames physically."),
    }


def apply_iot_domain_shift(
    image: Image.Image,
    blur_radius: float = 0.0,
    brightness_factor: float = 1.0,
    noise_std: float = 0.0,
    seed: int = 42,
) -> Image.Image:
    """
    Simulates real IoT camera artefacts (motion blur, low-light/glare exposure,
    and CMOS sensor noise) for scientific domain-shift stress testing.
    """
    out = image.convert("RGB")
    if blur_radius > 0:
        out = out.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    if brightness_factor != 1.0:
        out = ImageEnhance.Brightness(out).enhance(brightness_factor)
    if noise_std > 0:
        rng = np.random.default_rng(seed)
        arr = np.asarray(out, dtype=np.float32) / 255.0
        noisy = np.clip(arr + rng.normal(0.0, noise_std, size=arr.shape), 0.0, 1.0)
        out = Image.fromarray((noisy * 255.0).astype(np.uint8), mode="RGB")
    return out


def quantize_onnx_dynamic_int8(fp32_onnx_path: Path, int8_onnx_path: Path) -> Path:
    """Quantizes an exported FP32 ONNX classifier to INT8 for fast Raspberry Pi 4/5 CPU inference."""
    from onnxruntime.quantization import QuantType, quantize_dynamic

    int8_onnx_path.parent.mkdir(parents=True, exist_ok=True)
    quantize_dynamic(
        model_input=str(fp32_onnx_path),
        model_output=str(int8_onnx_path),
        weight_type=QuantType.QUInt8,
    )
    return int8_onnx_path


class IoTEdgeBeeNode:
    """
    Edge inference node combining a temperature-calibrated ONNX classifier with an
    optional YOLO Varroa detector and local active-learning uncertain queue.
    """

    def __init__(
        self,
        classifier_onnx_path: Path,
        yolo_model_path: Optional[Path] = None,
        uncertain_dir: Optional[Path] = None,
        gating: Optional[EdgeGatingConfig] = None,
        temperature: Optional[float] = None,
    ):
        import onnxruntime as ort

        self.classifier_path = Path(classifier_onnx_path)
        self.gating = gating or EdgeGatingConfig()
        self.uncertain_dir = Path(uncertain_dir) if uncertain_dir else None

        self.classes: List[str] = list(BEEIMAGE_CLASSES)
        self.image_size: int = 224
        self.temperature: float = 1.0

        meta_file = self.classifier_path.with_suffix(".meta.json")
        if meta_file.exists():
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            self.classes = list(meta.get("classes", self.classes))
            self.image_size = int(meta.get("image_size", self.image_size))
            self.temperature = float(meta.get("temperature", 1.0))
        if temperature is not None:
            self.temperature = float(temperature)

        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        avail = ort.get_available_providers()
        chosen = [p for p in providers if p in avail] or ["CPUExecutionProvider"]
        self._session = ort.InferenceSession(str(self.classifier_path), providers=chosen)
        self._input_name = self._session.get_inputs()[0].name

        self._yolo = None
        if yolo_model_path and Path(yolo_model_path).exists():
            from ultralytics import YOLO

            self._yolo = YOLO(str(yolo_model_path))

    def _log_uncertain(self, image: Image.Image, decision: Dict[str, Any], hive_id: str) -> None:
        if not self.uncertain_dir:
            return
        self.uncertain_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        img_name = f"{hive_id}_{ts}_{decision['predicted_class']}.jpg"
        image.convert("RGB").save(self.uncertain_dir / img_name, format="JPEG", quality=85)
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "hive_id": hive_id,
            "image": img_name,
            **decision,
        }
        with (self.uncertain_dir / "uncertain_queue.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")

    def inspect_image(self, image: Image.Image, hive_id: str = "HIVE-EDGE-01") -> Dict[str, Any]:
        t0 = time.perf_counter()
        arr = preprocess_pil_to_numpy(image, image_size=self.image_size)[None, ...]
        logits = self._session.run(None, {self._input_name: arr})[0]
        probs = softmax_with_temperature(logits, self.temperature)[0]
        best_idx = int(np.argmax(probs))
        pred_cls = self.classes[best_idx]
        cal_prob = float(probs[best_idx])

        yolo_dets: List[YoloDetection] = []
        if self._yolo is not None:
            results = self._yolo.predict(image, conf=self.gating.yolo_varroa_conf_threshold, verbose=False)
            for res in results:
                names = res.names or {}
                for box in res.boxes:
                    cls_id = int(box.cls[0].item())
                    yolo_dets.append(
                        YoloDetection(
                            cls=str(names.get(cls_id, cls_id)),
                            conf=float(box.conf[0].item()),
                            box_xyxy=[round(float(v), 1) for v in box.xyxy[0].tolist()],
                        )
                    )

        decision = evaluate_edge_decision(pred_cls, cal_prob, yolo_dets, self.gating)
        decision["hive_id"] = hive_id
        decision["temperature"] = self.temperature
        decision["latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        decision["probabilities"] = {c: round(float(probs[i]), 4) for i, c in enumerate(self.classes)}

        if decision["log_for_active_learning"]:
            self._log_uncertain(image, decision, hive_id)

        return decision
