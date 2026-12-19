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

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
import json
import logging
import math
from pathlib import Path
import time
from typing import Any, Callable, Deque, Dict, List, Literal, Optional, Sequence, Tuple, Union

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

try:
    import onnxruntime as ort
except ImportError:  # pragma: no cover
    ort = None  # type: ignore

from .constants import BEEIMAGE_CLASSES, CLASS_DISPLAY_NAMES, CLASS_FIELD_ACTIONS, normalize_class_names
from .data import preprocess_pil_to_numpy
from .metrics import softmax_with_temperature

logger = logging.getLogger(__name__)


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
    jpeg_quality: Optional[int] = None,
    glare_patch: bool = False,
    seed: int = 42,
) -> Image.Image:
    """
    Simulates real IoT camera artefacts (motion blur, low-light/glare exposure,
    CMOS sensor noise, JPEG quality 55 compression, and synthetic midday glare
    patches) for PRD-06 scientific domain-shift stress testing.
    """
    import io

    out = image.convert("RGB")
    if blur_radius > 0:
        out = out.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    if brightness_factor != 1.0:
        out = ImageEnhance.Brightness(out).enhance(brightness_factor)
    if noise_std > 0 or glare_patch:
        rng = np.random.default_rng(seed)
        arr = np.asarray(out, dtype=np.float32) / 255.0
        if noise_std > 0:
            arr = np.clip(arr + rng.normal(0.0, noise_std, size=arr.shape), 0.0, 1.0)
        if glare_patch:
            h, w = arr.shape[:2]
            gh, gw = max(8, h // 5), max(8, w // 5)
            y0 = int(rng.integers(0, max(1, h - gh)))
            x0 = int(rng.integers(0, max(1, w - gw)))
            arr[y0 : y0 + gh, x0 : x0 + gw, :] = np.clip(arr[y0 : y0 + gh, x0 : x0 + gw, :] + 0.65, 0.0, 1.0)
        out = Image.fromarray((arr * 255.0).astype(np.uint8), mode="RGB")
    if jpeg_quality is not None:
        buf = io.BytesIO()
        out.save(buf, format="JPEG", quality=max(10, min(95, int(jpeg_quality))))
        buf.seek(0)
        out = Image.open(buf).convert("RGB")
    return out


def quantize_onnx_dynamic_int8(fp32_onnx_path: Path, int8_onnx_path: Path) -> Path:
    """Legacy dynamic INT8 (Linear/MatMul only). Prefer `quantize_onnx_static_int8_qdq` for CNNs."""
    from onnxruntime.quantization import QuantType, quantize_dynamic

    int8_onnx_path.parent.mkdir(parents=True, exist_ok=True)
    quantize_dynamic(
        model_input=str(fp32_onnx_path),
        model_output=str(int8_onnx_path),
        weight_type=QuantType.QUInt8,
    )
    return int8_onnx_path


def preprocess_yolo_letterbox_to_numpy(
    image: Image.Image,
    image_size: int = 640,
    pad_color: Tuple[int, int, int] = (114, 114, 114),
) -> np.ndarray:
    """
    Aspect-preserving letterbox resize with (114, 114, 114) padding and strict
    [0.0, 1.0] float32 CHW RGB scaling for YOLO11n / YOLOv8 calibration & inference.
    """
    rgb = ImageOps.exif_transpose(image).convert("RGB")
    w, h = rgb.size
    if w <= 0 or h <= 0:
        raise ValueError(f"Invalid image dimensions: {(w, h)}")
    scale = min(float(image_size) / float(w), float(image_size) / float(h))
    new_w = max(1, min(image_size, int(round(w * scale))))
    new_h = max(1, min(image_size, int(round(h * scale))))
    resized = rgb.resize((new_w, new_h), Image.Resampling.BILINEAR)

    canvas = Image.new("RGB", (image_size, image_size), pad_color)
    pad_x = (image_size - new_w) // 2
    pad_y = (image_size - new_h) // 2
    canvas.paste(resized, (pad_x, pad_y))

    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    return np.transpose(arr, (2, 0, 1)).astype(np.float32)


def quantize_onnx_static_int8_qdq(
    fp32_onnx_path: Path,
    int8_qdq_path: Path,
    calibration_images: Sequence[Path],
    image_size: int = 224,
    input_name: str = "image",
    preprocess_mode: Literal["imagenet", "yolo_letterbox"] = "imagenet",
) -> Path:
    """
    PRD v3.0 Static INT8 QDQ Quantization for CNNs (EfficientNetV2, MobileNetV3, YOLO).
    Quantizes Conv2d + Linear operators using representative Kenyan hive calibration frames.

    `preprocess_mode`:
      - `"imagenet"`: squashed resize + ImageNet mean/std normalization (classifiers).
      - `"yolo_letterbox"`: aspect-preserving (114, 114, 114) letterbox + [0.0, 1.0] RGB (YOLO).
    """
    if preprocess_mode not in ("imagenet", "yolo_letterbox"):
        raise ValueError(f"Unsupported preprocess_mode={preprocess_mode!r}; use 'imagenet' or 'yolo_letterbox'.")

    from onnxruntime.quantization import CalibrationDataReader, QuantFormat, QuantType, quantize_static

    class _HiveCalibrationReader(CalibrationDataReader):
        def __init__(self, paths: Sequence[Path]):
            self._iter = iter(paths)

        def get_next(self) -> Optional[Dict[str, np.ndarray]]:
            for p in self._iter:
                try:
                    with Image.open(p) as raw_img:
                        img = ImageOps.exif_transpose(raw_img).convert("RGB")
                    if preprocess_mode == "yolo_letterbox":
                        arr = preprocess_yolo_letterbox_to_numpy(img, image_size=image_size)[None, ...]
                    else:
                        arr = preprocess_pil_to_numpy(img, image_size=image_size)[None, ...]
                    return {input_name: arr}
                except Exception as exc:
                    logger.warning("Skipping unreadable calibration frame %s: %s", p, exc)
                    continue
            return None

    int8_qdq_path.parent.mkdir(parents=True, exist_ok=True)
    quantize_static(
        model_input=str(fp32_onnx_path),
        model_output=str(int8_qdq_path),
        calibration_data_reader=_HiveCalibrationReader(calibration_images),
        quant_format=QuantFormat.QDQ,
        activation_type=QuantType.QUInt8,
        weight_type=QuantType.QInt8,
    )
    return int8_qdq_path


def generate_sahi_tiles(
    image_or_h: Optional[Union[Image.Image, int]] = None,
    img_w: Optional[int] = None,
    tile_size: int = 640,
    overlap_ratio: float = 0.20,
    *,
    img_h: Optional[int] = None,
) -> List[Any]:
    """
    PRD v3.0 / PRD-02 Mode B SAHI Tiling (640x640, 20% overlap): preserves native
    pixel resolution so 1.5 mm Varroa mites do not collapse into 3-5 pixels.

    Accepts either:
      - `(image: PIL.Image.Image, tile_size=640, overlap_ratio=0.20)` -> `List[Dict]` with cropped PIL tiles
      - `(img_h: int, img_w: int, tile_size=640, overlap_ratio=0.20)` -> `List[Tuple[int, int, int, int]]`
    """
    if isinstance(image_or_h, Image.Image):
        rgb = image_or_h.convert("RGB")
        w, h = rgb.size
        step = max(1, int(round(tile_size * (1.0 - overlap_ratio))))
        xs = list(range(0, max(1, w - tile_size + 1), step))
        ys = list(range(0, max(1, h - tile_size + 1), step))
        if w > tile_size and xs[-1] != w - tile_size:
            xs.append(w - tile_size)
        if h > tile_size and ys[-1] != h - tile_size:
            ys.append(h - tile_size)

        tiles: List[Dict[str, Any]] = []
        for y in ys:
            for x in xs:
                x2 = min(w, x + tile_size)
                y2 = min(h, y + tile_size)
                tiles.append({"x1": x, "y1": y, "x2": x2, "y2": y2, "tile": rgb.crop((x, y, x2, y2))})
        return tiles

    h = int(img_h if img_h is not None else (image_or_h if image_or_h is not None else tile_size))
    w = int(img_w if img_w is not None else h)
    if h <= tile_size and w <= tile_size:
        return [(0, 0, w, h)]
    stride = max(1, int(round(tile_size * (1.0 - overlap_ratio))))
    xs = list(range(0, max(1, w - tile_size + 1), stride))
    ys = list(range(0, max(1, h - tile_size + 1), stride))
    if not xs or xs[-1] + tile_size < w:
        xs.append(max(0, w - tile_size))
    if not ys or ys[-1] + tile_size < h:
        ys.append(max(0, h - tile_size))

    coord_tiles: List[Tuple[int, int, int, int]] = []
    for y1 in ys:
        y2 = min(h, y1 + tile_size)
        for x1 in xs:
            x2 = min(w, x1 + tile_size)
            coord_tiles.append((x1, y1, x2, y2))
    return coord_tiles


def evaluate_k_of_n_consensus(
    frame_probs: Sequence[float],
    threshold: float = 0.85,
    k: int = 3,
    n: int = 5,
) -> Dict[str, Any]:
    """
    PRD v3.0 Temporal K-of-N Voting: eliminates single-frame motion blur & propolis
    false positives by requiring >= K of the last N frames to exceed `threshold`.
    """
    window = [float(p) for p in list(frame_probs)[-max(1, n) :]]
    hits = sum(1 for p in window if p >= threshold)
    return {
        "confirmed": hits >= k,
        "hits": hits,
        "window_len": len(window),
        "required_k": k,
        "mean_prob": round(float(np.mean(window)), 4) if window else 0.0,
    }


def apply_clahe_luminance(
    rgb: np.ndarray,
    *,
    clip_limit: float = 2.0,
    grid_size: int = 8,
) -> np.ndarray:
    """
    Pure-NumPy tile-based Contrast Limited Adaptive Histogram Equalization (CLAHE)
    operating on Rec.601 luminance with bilinear tile-LUT interpolation.
    Never mutates the caller's array and requires no OpenCV (`cv2`) dependency.
    """
    arr = np.asarray(rgb)
    if arr.ndim != 3 or arr.shape[2] != 3 or arr.size == 0:
        return arr.copy().astype(np.uint8)

    src = np.clip(arr, 0, 255).astype(np.uint8)
    h, w, _ = src.shape
    f_rgb = src.astype(np.float32)
    lum = 0.299 * f_rgb[:, :, 0] + 0.587 * f_rgb[:, :, 1] + 0.114 * f_rgb[:, :, 2]
    lum_u8 = np.clip(np.round(lum), 0, 255).astype(np.uint8)

    gy = max(1, min(int(grid_size), h))
    gx = max(1, min(int(grid_size), w))

    y_edges = np.linspace(0, h, gy + 1, dtype=np.int32)
    x_edges = np.linspace(0, w, gx + 1, dtype=np.int32)

    luts = np.zeros((gy, gx, 256), dtype=np.float32)
    for ty in range(gy):
        y0, y1 = int(y_edges[ty]), int(y_edges[ty + 1])
        for tx in range(gx):
            x0, x1 = int(x_edges[tx]), int(x_edges[tx + 1])
            tile = lum_u8[y0:y1, x0:x1]
            n_px = float(max(tile.size, 1))
            hist = np.bincount(tile.ravel(), minlength=256).astype(np.float32)

            if clip_limit > 0.0:
                clip_val = max(1.0, float(clip_limit) * (n_px / 256.0))
                excess = float(np.sum(np.maximum(hist - clip_val, 0.0)))
                hist = np.minimum(hist, clip_val)
                redistrib = excess / 256.0
                hist += redistrib

            cdf = np.cumsum(hist)
            cdf_min = float(cdf[np.nonzero(cdf)[0][0]]) if np.any(cdf > 0) else 0.0
            denom = max(float(cdf[-1]) - cdf_min, 1.0)
            luts[ty, tx] = np.clip(((cdf - cdf_min) / denom) * 255.0, 0.0, 255.0)

    # Bilinear interpolation across tile centers
    if gy == 1 and gx == 1:
        lum_eq = luts[0, 0, lum_u8]
    else:
        y_centers = 0.5 * (y_edges[:-1] + y_edges[1:] - 1)
        x_centers = 0.5 * (x_edges[:-1] + x_edges[1:] - 1)

        ys = np.arange(h, dtype=np.float32)
        xs = np.arange(w, dtype=np.float32)

        # Normalized tile coordinate indices clamped to [0, g - 1]
        if gy == 1:
            fy = np.zeros(h, dtype=np.float32)
        else:
            fy = np.interp(ys, y_centers, np.arange(gy, dtype=np.float32))
        if gx == 1:
            fx = np.zeros(w, dtype=np.float32)
        else:
            fx = np.interp(xs, x_centers, np.arange(gx, dtype=np.float32))

        y_lo = np.floor(fy).astype(np.int32)
        y_hi = np.minimum(y_lo + 1, gy - 1)
        wy = (fy - y_lo)[:, None]

        x_lo = np.floor(fx).astype(np.int32)
        x_hi = np.minimum(x_lo + 1, gx - 1)
        wx = (fx - x_lo)[None, :]

        v00 = luts[y_lo[:, None], x_lo[None, :], lum_u8]
        v01 = luts[y_lo[:, None], x_hi[None, :], lum_u8]
        v10 = luts[y_hi[:, None], x_lo[None, :], lum_u8]
        v11 = luts[y_hi[:, None], x_hi[None, :], lum_u8]

        top = v00 * (1.0 - wx) + v01 * wx
        bot = v10 * (1.0 - wx) + v11 * wx
        lum_eq = top * (1.0 - wy) + bot * wy

    # Apply luminance ratio back to RGB while avoiding blow-up on near-black pixels
    ratio = np.where(lum > 4.0, lum_eq / np.maximum(lum, 1.0), 1.0)
    out = f_rgb * ratio[:, :, None]
    near_black = lum <= 4.0
    if np.any(near_black):
        delta = (lum_eq - lum)
        out[near_black] = f_rgb[near_black] + delta[near_black, None]

    return np.clip(np.round(out), 0.0, 255.0).astype(np.uint8)


def evaluate_thermal_duty_policy(
    soc_temp_c: float,
    was_paused: bool = False,
) -> Dict[str, Any]:
    """PRD v3.0 Dryland Thermal Guardrail (Kibwezi/Makueni 35-42C enclosures)."""
    if soc_temp_c >= 82.0 or (was_paused and soc_temp_c > 70.0):
        return {"vision_enabled": False, "target_fps": 0, "mode": "thermal_pause_audio_only"}
    if soc_temp_c >= 75.0:
        return {"vision_enabled": True, "target_fps": 2, "mode": "thermal_throttled_2fps"}
    return {"vision_enabled": True, "target_fps": 10, "mode": "nominal_10fps"}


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
        self.backbone: str = "unknown"
        self.temperature: float = 1.0

        meta_candidates = [self.classifier_path.with_suffix(".meta.json")]
        clf_name = self.classifier_path.name
        for suffix in (".int8.onnx", ".fp16.onnx", "_int8.onnx"):
            if clf_name.endswith(suffix):
                meta_candidates.append(self.classifier_path.with_name(clf_name[: -len(suffix)] + ".meta.json"))
        meta_file = next((p for p in meta_candidates if p.exists() and p.is_file()), None)
        if meta_file is not None:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            raw_classes = meta.get("class_names") or meta.get("classes") or self.classes
            self.classes = normalize_class_names(raw_classes)
            self.image_size = int(meta.get("img_size") or meta.get("image_size") or self.image_size)
            self.backbone = str(meta.get("arch") or meta.get("backbone") or self.backbone)
            self.temperature = max(0.25, float(meta.get("temperature") or 1.0))
        if temperature is not None:
            self.temperature = max(0.25, float(temperature))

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
        image = ImageOps.exif_transpose(image)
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


# ===========================================================================
# PRD-02 & PRD-03: Dual-Mode IoT Edge Runner, Two-Stage Varroa ILE,
# ByteTrack-Lite, Brood Solidity & 3-Stage Dryland Thermal/Power Governor
# ===========================================================================

EPSILON = 1e-7

ENTRANCE_CLASSES: Tuple[str, ...] = (
    "bee_body",
    "corbicular_pollen",
    "small_hive_beetle",
    "ant",
    "wasp_predator",
)

UNIFIED_DETECTOR_CLASSES: Tuple[str, ...] = (
    "bee_body",
    "queen_bee",
    "drone_bee",
    "queen_cell",
    "corbicular_pollen",
    "small_hive_beetle",
    "ant",
    "wasp_predator",
)

# Pass 3: Canonical 8 Small-Object Pathologies & Swarm Markers
PASS3_CLASSES: Tuple[str, ...] = (
    "varroa_mite",
    "deformed_wing_bee",
    "abnormal_larva",
    "chalkbrood_mummy",
    "wax_moth_gallery",
    "queen_cup",
    "capped_queen_cell",
    "queen_bee",
)

PASS3_PATHOLOGY_CLASSES: frozenset[str] = frozenset(
    {
        "varroa_mite",
        "deformed_wing_bee",
        "abnormal_larva",
        "chalkbrood_mummy",
        "wax_moth_gallery",
    }
)

PASS3_ALIAS_MAP: Dict[str, str] = {
    "varroa": "varroa_mite",
    "varroa_mite": "varroa_mite",
    "phoretic_varroa": "varroa_mite",
    "deformed_wing": "deformed_wing_bee",
    "deformed_wing_bee": "deformed_wing_bee",
    "dwv_bee": "deformed_wing_bee",
    "abnormal_larva": "abnormal_larva",
    "chalkbrood": "chalkbrood_mummy",
    "chalkbrood_mummy": "chalkbrood_mummy",
    "wax_moth": "wax_moth_gallery",
    "wax_moth_gallery": "wax_moth_gallery",
    "queen_cup": "queen_cup",
    "queen_cell": "capped_queen_cell",
    "capped_queen_cell": "capped_queen_cell",
    "queen_bee": "queen_bee",
}

MUTUALLY_EXCLUSIVE_SUPER_GROUPS: Dict[str, frozenset[str]] = {
    "adult_bees": frozenset({"bee_body", "drone_bee", "queen_bee"}),
    "pests": frozenset({"small_hive_beetle", "ant", "wax_moth_gallery"}),
    "brood_pathology": frozenset({"chalkbrood_mummy", "abnormal_larva"}),
}


def normalize_pass3_class_name(raw_name: str) -> str:
    """Normalizes legacy detector aliases to canonical Pass 3 class names."""
    key = str(raw_name or "").strip().lower()
    return PASS3_ALIAS_MAP.get(key, key)

# COLOSS BEEBOOK Liebefeld approximate adult bees at 100% single-side coverage
LIEBEFELD_FULL_SIDE_BEES: Dict[str, int] = {
    "langstroth": 1250,
    "ktbh": 780,
    "log": 650,
}

MICRO_CLASSES: Tuple[str, ...] = (
    "phoretic_varroa",
    "deformed_wing",
    "chalkbrood_debris",
)

PATHOLOGY_CLASSES: Tuple[str, ...] = (
    "varroa_visible",
    "dwv_visible",
    "small_hive_beetle",
    "ant_intrusion",
    "wax_moth",
    "robbing_behavior",
    "brood_anomaly",
    "heat_bearding",
)

SEG_BG = 0
SEG_CAPPED_BROOD = 1
SEG_EMPTY_BROOD_CELL = 2
SEG_CAPPED_HONEY = 3
SEG_POLLEN = 4

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


class ThermalMode(str, Enum):
    NOMINAL = "nominal"
    THROTTLED = "throttled"
    SUSPENDED = "suspended"
    NIGHT_SLEEP = "night_sleep"


@dataclass(frozen=True)
class EdgeRunnerConfig:
    # Mode A: Entrance Cascade
    detector_input_hw: Tuple[int, int] = (640, 640)
    micro_crop_size: int = 128
    top_k_bees_per_frame: int = 12
    min_bee_box_px: int = 24
    max_occlusion_iou: float = 0.35
    detector_conf_low: float = 0.15
    detector_conf_high: float = 0.50
    nms_iou_threshold: float = 0.45
    entrance_line_y_norm: float = 0.55

    # Mode B: SAHI Comb Inspection
    sahi_tile_size: int = 640
    sahi_overlap_ratio: float = 0.20
    sahi_conf_threshold: float = 0.45
    sahi_nms_iou: float = 0.45
    pathology_input_hw: Tuple[int, int] = (384, 384)
    enable_dual_pass: bool = False
    enable_clahe: bool = False

    # PRD-03 Thermal & Solar Governor Thresholds
    throttle_temp_c: float = 72.0
    suspend_temp_c: float = 80.0
    resume_temp_c: float = 68.0
    suspend_battery_pct: float = 20.0
    resume_battery_pct: float = 30.0
    nominal_fps: float = 10.0
    throttled_fps: float = 2.0
    daylight_start_hour: float = 6.5
    daylight_end_hour: float = 18.5

    # Active Learning Queue Bounds (PRD-06)
    borderline_low: float = 0.55
    borderline_high: float = 0.85
    active_learning_log_path: Optional[str] = "uncertain_queue.jsonl"
    intra_op_threads: int = 4


@dataclass(frozen=True)
class GovernorDecision:
    mode: ThermalMode
    allow_vision: bool
    allow_sahi: bool
    target_fps: float
    soc_temp_c: Optional[float]
    battery_pct: Optional[float]
    reason: str


@dataclass(frozen=True)
class DetectionBox:
    x1: float
    y1: float
    x2: float
    y2: float
    score: float
    class_id: int
    class_name: str

    @property
    def width(self) -> float:
        return max(0.0, self.x2 - self.x1)

    @property
    def height(self) -> float:
        return max(0.0, self.y2 - self.y1)

    @property
    def area(self) -> float:
        return self.width * self.height

    @property
    def centroid(self) -> Tuple[float, float]:
        return (0.5 * (self.x1 + self.x2), 0.5 * (self.y1 + self.y2))


@dataclass(frozen=True)
class MicroCropScore:
    phoretic_varroa: float
    deformed_wing: float
    chalkbrood_debris: float


@dataclass
class BeeTrack:
    """Single tracked bee across a 5-second entrance burst."""

    track_id: int
    bbox: DetectionBox
    frames_seen: int = 1
    frames_missed: int = 0
    centroids: List[Tuple[float, float]] = field(default_factory=list)
    varroa_scores: List[float] = field(default_factory=list)
    dwv_scores: List[float] = field(default_factory=list)
    chalkbrood_scores: List[float] = field(default_factory=list)
    pollen_detected_frames: int = 0
    crossed_direction: Optional[str] = None  # "in" | "out" | None

    @property
    def has_varroa_consensus(self) -> bool:
        if not self.varroa_scores:
            return False
        positives = sum(1 for s in self.varroa_scores if s >= 0.65)
        mean_score = float(np.mean(self.varroa_scores))
        if len(self.varroa_scores) == 1:
            return self.varroa_scores[0] >= 0.85
        return (positives / len(self.varroa_scores)) >= 0.50 and mean_score >= 0.60

    @property
    def has_dwv_consensus(self) -> bool:
        if not self.dwv_scores:
            return False
        positives = sum(1 for s in self.dwv_scores if s >= 0.65)
        mean_score = float(np.mean(self.dwv_scores))
        if len(self.dwv_scores) == 1:
            return self.dwv_scores[0] >= 0.85
        return (positives / len(self.dwv_scores)) >= 0.50 and mean_score >= 0.60

    @property
    def has_pollen_load(self) -> bool:
        return self.pollen_detected_frames >= 2 or (
            self.frames_seen <= 2 and self.pollen_detected_frames >= 1
        )


@dataclass(frozen=True)
class EntranceBurstResult:
    hive_id: str
    timestamp_s: float
    governor: GovernorDecision
    frames_processed: int
    tracked_unique_bees: int
    positive_varroa_bees: int
    positive_dwv_bees: int
    mites_per_100_bees_ile: float
    varroa_confirmed_bursts: int
    varroa_prob: float
    dwv_prob: float
    entries_per_min: float
    exits_per_min: float
    forager_flux_ratio: Optional[float]
    pollen_return_ratio: Optional[float]
    entrance_turbulence_index: float
    bearding_turbulence_prob: float
    robbing_fighting_prob: float
    ant_intrusion_prob: float
    shb_prob: float
    predator_wasp_prob: float
    quality_score: float

    def to_fusion_observation_kwargs(
        self, brood_solidity_pct: Optional[float] = None
    ) -> Dict[str, Any]:
        """Returns kwargs ready for ml.fusion.multimodal_fusion Vision adapters."""
        return {
            "available": self.governor.allow_vision and self.frames_processed > 0,
            "quality_score": self.quality_score,
            "varroa_prob": self.varroa_prob,
            "dwv_prob": self.dwv_prob,
            "mites_per_100_bees_ile": self.mites_per_100_bees_ile,
            "varroa_confirmed_bursts": self.varroa_confirmed_bursts,
            "ant_intrusion_prob": self.ant_intrusion_prob,
            "shb_prob": self.shb_prob,
            "predator_wasp_prob": self.predator_wasp_prob,
            "robbing_fighting_prob": self.robbing_fighting_prob,
            "bearding_turbulence_prob": self.bearding_turbulence_prob,
            "pollen_return_ratio": self.pollen_return_ratio,
            "forager_flux_ratio": self.forager_flux_ratio,
            "brood_solidity_pct": brood_solidity_pct,
        }


@dataclass(frozen=True)
class BroodSolidityReport:
    brood_solidity_pct: float
    capped_brood_pixels: int
    empty_cell_pixels: int
    honey_pixels: int
    pollen_pixels: int
    status: str
    ranked_hypotheses: Tuple[str, ...]
    advisory_message: str


@dataclass(frozen=True)
class QueenCandidate:
    box: DetectionBox
    calibrated_prob: float
    retinue_worker_count: int
    aspect_ratio: float


@dataclass(frozen=True)
class QueenAnalysisReport:
    queen_detected: bool
    best_candidate: Optional[QueenCandidate]
    queen_cell_count: int
    queen_cell_boxes: Tuple[DetectionBox, ...]
    status: str  # "queen_confirmed_visual" | "queen_cells_spotted" | "not_visible_in_frame"
    advisory_message: str
    queen_cup_count: int = 0
    queen_cell_type: str = "unknown"  # "play_cup" | "swarm_margin" | "supersedure_or_emergency_face" | "unknown"


@dataclass(frozen=True)
class BeeCountReport:
    total_visible_bees: int
    worker_count: int
    drone_count: int
    queen_count: int
    comb_coverage_pct: float
    crowding_level: str  # "sparse" | "moderate" | "crowded_occluded"
    liebefeld_estimated_min: int
    liebefeld_estimated_max: int
    drone_ratio_pct: float
    varroa_per_100_visible_bees: Optional[float]


@dataclass(frozen=True)
class CombInspectionResult:
    hive_id: str
    timestamp_s: float
    governor: GovernorDecision
    tile_count: int
    detections: Tuple[DetectionBox, ...]
    pathology_probs: Dict[str, float]
    brood_report: Optional[BroodSolidityReport]
    quality_score: float
    queued_for_active_learning: bool
    queen_report: Optional[QueenAnalysisReport] = None
    bee_count_report: Optional[BeeCountReport] = None
    comb_polygon: Tuple[Tuple[float, float], ...] = ()
    pass3_target_status: Dict[str, str] = field(default_factory=dict)
    px_per_mm: Optional[float] = None

    def to_fusion_observation_kwargs(self) -> Dict[str, Any]:
        return {
            "available": self.governor.allow_vision,
            "quality_score": self.quality_score,
            "varroa_prob": self.pathology_probs.get("varroa_visible", 0.0),
            "dwv_prob": self.pathology_probs.get("dwv_visible", 0.0),
            "mites_per_100_bees_ile": 0.0,
            "varroa_confirmed_bursts": 0,
            "ant_intrusion_prob": self.pathology_probs.get("ant_intrusion", 0.0),
            "shb_prob": self.pathology_probs.get("small_hive_beetle", 0.0),
            "predator_wasp_prob": 0.0,
            "robbing_fighting_prob": self.pathology_probs.get("robbing_behavior", 0.0),
            "bearding_turbulence_prob": self.pathology_probs.get("heat_bearding", 0.0),
            "pollen_return_ratio": None,
            "forager_flux_ratio": None,
            "brood_solidity_pct": (
                self.brood_report.brood_solidity_pct if self.brood_report else None
            ),
            "queen_status": self.queen_report.status if self.queen_report else None,
            "queen_confirmed_prob": (
                self.queen_report.best_candidate.calibrated_prob
                if (self.queen_report and self.queen_report.best_candidate)
                else None
            ),
            "queen_cell_count": self.queen_report.queen_cell_count if self.queen_report else 0,
        }


def read_linux_soc_temp_c() -> Optional[float]:
    """Reads Raspberry Pi / Jetson SoC temperature from Linux sysfs."""
    path = Path("/sys/class/thermal/thermal_zone0/temp")
    if not path.exists():
        return None
    try:
        raw = float(path.read_text(encoding="utf-8").strip())
        return raw / 1000.0 if raw > 200.0 else raw
    except OSError:
        return None


class ThermalPowerGovernor:
    """Enforces PRD-03 dryland thermal & solar autonomy guardrails with hysteresis."""

    def __init__(self, cfg: EdgeRunnerConfig) -> None:
        self.cfg = cfg
        self._suspended: bool = False

    def evaluate(
        self,
        local_hour: Optional[float] = None,
        soc_temp_c: Optional[float] = None,
        battery_pct: Optional[float] = None,
        ignore_night_sleep: bool = False,
    ) -> GovernorDecision:
        temp = soc_temp_c if soc_temp_c is not None else read_linux_soc_temp_c()

        if (
            not ignore_night_sleep
            and local_hour is not None
            and not (self.cfg.daylight_start_hour <= (local_hour % 24.0) <= self.cfg.daylight_end_hour)
        ):
            return GovernorDecision(
                mode=ThermalMode.NIGHT_SLEEP,
                allow_vision=False,
                allow_sahi=False,
                target_fps=0.0,
                soc_temp_c=temp,
                battery_pct=battery_pct,
                reason="Nighttime duty-cycle sleep (audio and brood temp continue 24/7).",
            )

        temp_critical = temp is not None and temp >= self.cfg.suspend_temp_c
        batt_critical = battery_pct is not None and battery_pct < self.cfg.suspend_battery_pct
        if temp_critical or batt_critical:
            self._suspended = True

        if self._suspended:
            temp_recovered = temp is None or temp <= self.cfg.resume_temp_c
            batt_recovered = battery_pct is None or battery_pct >= self.cfg.resume_battery_pct
            if temp_recovered and batt_recovered:
                self._suspended = False
            else:
                return GovernorDecision(
                    mode=ThermalMode.SUSPENDED,
                    allow_vision=False,
                    allow_sahi=False,
                    target_fps=0.0,
                    soc_temp_c=temp,
                    battery_pct=battery_pct,
                    reason=(
                        f"Vision suspended (hysteresis active: temp={temp}C, "
                        f"battery={battery_pct}%). Preserving <0.4W audio/temp logging."
                    ),
                )

        if temp is not None and temp >= self.cfg.throttle_temp_c:
            return GovernorDecision(
                mode=ThermalMode.THROTTLED,
                allow_vision=True,
                allow_sahi=False,
                target_fps=self.cfg.throttled_fps,
                soc_temp_c=temp,
                battery_pct=battery_pct,
                reason=f"SoC temp {temp:.1f}C >= {self.cfg.throttle_temp_c:.0f}C; throttled to 2 FPS, SAHI deferred.",
            )

        return GovernorDecision(
            mode=ThermalMode.NOMINAL,
            allow_vision=True,
            allow_sahi=True,
            target_fps=self.cfg.nominal_fps,
            soc_temp_c=temp,
            battery_pct=battery_pct,
            reason="Nominal dryland thermal and battery envelope.",
        )


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -40.0, 40.0)))


def _resize_bilinear_rgb(img: np.ndarray, target_h: int, target_w: int) -> np.ndarray:
    src_h, src_w = img.shape[:2]
    if src_h == target_h and src_w == target_w:
        return img.copy()

    y_coords = np.linspace(0.0, src_h - 1, target_h, dtype=np.float32)
    x_coords = np.linspace(0.0, src_w - 1, target_w, dtype=np.float32)

    y0 = np.floor(y_coords).astype(np.int32)
    x0 = np.floor(x_coords).astype(np.int32)
    y1 = np.minimum(y0 + 1, src_h - 1)
    x1 = np.minimum(x0 + 1, src_w - 1)

    wy = (y_coords - y0)[:, None, None]
    wx = (x_coords - x0)[None, :, None]

    top_left = img[y0[:, None], x0[None, :]].astype(np.float32)
    top_right = img[y0[:, None], x1[None, :]].astype(np.float32)
    bot_left = img[y1[:, None], x0[None, :]].astype(np.float32)
    bot_right = img[y1[:, None], x1[None, :]].astype(np.float32)

    top = top_left * (1.0 - wx) + top_right * wx
    bot = bot_left * (1.0 - wx) + bot_right * wx
    out = top * (1.0 - wy) + bot * wy
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def letterbox_image(
    img_rgb: np.ndarray, target_hw: Tuple[int, int]
) -> Tuple[np.ndarray, float, int, int]:
    src_h, src_w = img_rgb.shape[:2]
    tgt_h, tgt_w = target_hw
    scale = min(tgt_w / max(src_w, 1), tgt_h / max(src_h, 1))
    new_w = max(1, int(round(src_w * scale)))
    new_h = max(1, int(round(src_h * scale)))

    resized = _resize_bilinear_rgb(img_rgb, new_h, new_w)
    canvas = np.full((tgt_h, tgt_w, 3), 114, dtype=np.uint8)
    pad_x = (tgt_w - new_w) // 2
    pad_y = (tgt_h - new_h) // 2
    canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = resized
    return canvas, scale, pad_x, pad_y


def compute_iou_matrix(
    boxes_a: Sequence[DetectionBox], boxes_b: Sequence[DetectionBox]
) -> np.ndarray:
    if not boxes_a or not boxes_b:
        return np.zeros((len(boxes_a), len(boxes_b)), dtype=np.float32)

    a = np.array([[b.x1, b.y1, b.x2, b.y2] for b in boxes_a], dtype=np.float32)
    b = np.array([[b.x1, b.y1, b.x2, b.y2] for b in boxes_b], dtype=np.float32)

    ix1 = np.maximum(a[:, None, 0], b[None, :, 0])
    iy1 = np.maximum(a[:, None, 1], b[None, :, 1])
    ix2 = np.minimum(a[:, None, 2], b[None, :, 2])
    iy2 = np.minimum(a[:, None, 3], b[None, :, 3])

    inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
    area_a = np.maximum(0.0, a[:, 2] - a[:, 0]) * np.maximum(0.0, a[:, 3] - a[:, 1])
    area_b = np.maximum(0.0, b[:, 2] - b[:, 0]) * np.maximum(0.0, b[:, 3] - b[:, 1])
    union = area_a[:, None] + area_b[None, :] - inter
    return np.where(union > EPSILON, inter / np.maximum(union, EPSILON), 0.0)


def compute_iom_matrix(
    boxes_a: Sequence[DetectionBox], boxes_b: Sequence[DetectionBox]
) -> np.ndarray:
    """Computes Intersection over Minimum box area (IoM) for nested SAHI boxes."""
    if not boxes_a or not boxes_b:
        return np.zeros((len(boxes_a), len(boxes_b)), dtype=np.float32)

    a = np.array([[b.x1, b.y1, b.x2, b.y2] for b in boxes_a], dtype=np.float32)
    b = np.array([[b.x1, b.y1, b.x2, b.y2] for b in boxes_b], dtype=np.float32)

    ix1 = np.maximum(a[:, None, 0], b[None, :, 0])
    iy1 = np.maximum(a[:, None, 1], b[None, :, 1])
    ix2 = np.minimum(a[:, None, 2], b[None, :, 2])
    iy2 = np.minimum(a[:, None, 3], b[None, :, 3])

    inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
    area_a = np.maximum(0.0, a[:, 2] - a[:, 0]) * np.maximum(0.0, a[:, 3] - a[:, 1])
    area_b = np.maximum(0.0, b[:, 2] - b[:, 0]) * np.maximum(0.0, b[:, 3] - b[:, 1])
    min_area = np.minimum(area_a[:, None], area_b[None, :])
    return np.where(min_area > EPSILON, inter / np.maximum(min_area, EPSILON), 0.0)


def class_aware_nms(
    boxes: Sequence[DetectionBox], iou_threshold: float = 0.45
) -> List[DetectionBox]:
    if not boxes:
        return []

    kept: List[DetectionBox] = []
    by_class: Dict[int, List[DetectionBox]] = {}
    for box in boxes:
        by_class.setdefault(box.class_id, []).append(box)

    for cls_boxes in by_class.values():
        ordered = sorted(cls_boxes, key=lambda b: b.score, reverse=True)
        while ordered:
            best = ordered.pop(0)
            kept.append(best)
            if not ordered:
                break
            ious = compute_iou_matrix([best], ordered)[0]
            ordered = [b for b, iou in zip(ordered, ious) if iou < iou_threshold]

    kept.sort(key=lambda b: b.score, reverse=True)
    return kept


def class_agnostic_iom_nms(
    boxes: Sequence[DetectionBox],
    iou_threshold: float = 0.45,
    iom_threshold: float = 0.65,
    super_groups: Optional[Dict[str, Sequence[str]]] = None,
) -> List[DetectionBox]:
    """
    Collapses nested SAHI duplicates and cross-label conflicts within mutually
    exclusive super-groups (`adult_bees`, `pests`, `brood_pathology`) using both
    IoU and IoM (Intersection over Minimum area), while allowing cross-superclass
    nesting (e.g., `varroa_mite` inside `bee_body`).
    """
    if not boxes:
        return []

    active_groups = super_groups if super_groups is not None else MUTUALLY_EXCLUSIVE_SUPER_GROUPS
    class_to_group: Dict[str, str] = {}
    for grp_name, members in active_groups.items():
        for cls_name in members:
            class_to_group[str(cls_name).strip().lower()] = grp_name

    def _group_key(box: DetectionBox) -> str:
        cname = str(box.class_name).strip().lower()
        return class_to_group.get(cname, f"__solo__:{cname}")

    ordered = sorted(boxes, key=lambda b: b.score, reverse=True)
    kept: List[DetectionBox] = []

    while ordered:
        best = ordered.pop(0)
        kept.append(best)
        if not ordered:
            break
        best_grp = _group_key(best)
        ious = compute_iou_matrix([best], ordered)[0]
        ioms = compute_iom_matrix([best], ordered)[0]
        remaining: List[DetectionBox] = []
        for cand, iou, iom in zip(ordered, ious, ioms):
            if _group_key(cand) == best_grp and (iou >= iou_threshold or iom >= iom_threshold):
                continue
            remaining.append(cand)
        ordered = remaining

    kept.sort(key=lambda b: b.score, reverse=True)
    return kept


def crop_tenengrad_sharpness(crop_rgb: np.ndarray) -> float:
    if crop_rgb.shape[0] < 3 or crop_rgb.shape[1] < 3:
        return 0.0
    gray = (
        0.299 * crop_rgb[:, :, 0]
        + 0.587 * crop_rgb[:, :, 1]
        + 0.114 * crop_rgb[:, :, 2]
    ).astype(np.float32)
    gx = (
        -gray[:-2, :-2] + gray[:-2, 2:]
        - 2.0 * gray[1:-1, :-2] + 2.0 * gray[1:-1, 2:]
        - gray[2:, :-2] + gray[2:, 2:]
    )
    gy = (
        -gray[:-2, :-2] - 2.0 * gray[:-2, 1:-1] - gray[:-2, 2:]
        + gray[2:, :-2] + 2.0 * gray[2:, 1:-1] + gray[2:, 2:]
    )
    return float(np.mean(gx * gx + gy * gy) / 100.0)


def extract_native_bee_crop(
    frame_rgb: np.ndarray,
    box: DetectionBox,
    out_size: int = 128,
    margin_ratio: float = 0.08,
) -> np.ndarray:
    h, w = frame_rgb.shape[:2]
    cx, cy = box.centroid
    side = max(box.width, box.height) * (1.0 + 2.0 * margin_ratio)
    half = max(side * 0.5, 16.0)

    x1 = max(0, int(math.floor(cx - half)))
    y1 = max(0, int(math.floor(cy - half)))
    x2 = min(w, int(math.ceil(cx + half)))
    y2 = min(h, int(math.ceil(cy + half)))

    crop = frame_rgb[y1:y2, x1:x2]
    if crop.size == 0:
        return np.zeros((out_size, out_size, 3), dtype=np.uint8)

    ch, cw = crop.shape[:2]
    sq = max(ch, cw)
    padded = np.full((sq, sq, 3), 114, dtype=np.uint8)
    py = (sq - ch) // 2
    px = (sq - cw) // 2
    padded[py : py + ch, px : px + cw] = crop
    return _resize_bilinear_rgb(padded, out_size, out_size)


class ByteTrackLiteILE:
    """Two-stage IoU tracker computing unique-bee ILE, flux, pollen ratio, and turbulence."""

    def __init__(
        self,
        frame_height: int,
        entrance_line_y_norm: float = 0.55,
        high_thresh: float = 0.50,
        low_thresh: float = 0.15,
        match_iou_thresh: float = 0.25,
        max_lost_frames: int = 4,
    ) -> None:
        self.frame_height = max(frame_height, 1)
        self.entrance_line_y = self.frame_height * entrance_line_y_norm
        self.high_thresh = high_thresh
        self.low_thresh = low_thresh
        self.match_iou_thresh = match_iou_thresh
        self.max_lost_frames = max_lost_frames

        self._next_id = 1
        self.active_tracks: List[BeeTrack] = []
        self.completed_tracks: List[BeeTrack] = []
        self._fighting_pair_frames: int = 0
        self._total_frames: int = 0

    @staticmethod
    def _greedy_associate(
        tracks: Sequence[BeeTrack],
        dets: Sequence[DetectionBox],
        iou_thresh: float,
    ) -> Tuple[List[Tuple[int, int]], List[int], List[int]]:
        if not tracks or not dets:
            return [], list(range(len(tracks))), list(range(len(dets)))

        iou_mat = compute_iou_matrix([t.bbox for t in tracks], dets)
        pairs: List[Tuple[float, int, int]] = []
        for ti in range(len(tracks)):
            for di in range(len(dets)):
                if iou_mat[ti, di] >= iou_thresh:
                    pairs.append((float(iou_mat[ti, di]), ti, di))
        pairs.sort(key=lambda item: item[0], reverse=True)

        matched: List[Tuple[int, int]] = []
        used_t = set()
        used_d = set()
        for _, ti, di in pairs:
            if ti not in used_t and di not in used_d:
                matched.append((ti, di))
                used_t.add(ti)
                used_d.add(di)

        unmatched_t = [i for i in range(len(tracks)) if i not in used_t]
        unmatched_d = [i for i in range(len(dets)) if i not in used_d]
        return matched, unmatched_t, unmatched_d

    def _update_track(
        self,
        track: BeeTrack,
        det: DetectionBox,
        pollen_boxes: Sequence[DetectionBox],
    ) -> None:
        prev_y = track.centroids[-1][1] if track.centroids else det.centroid[1]
        cur_cx, cur_cy = det.centroid
        track.bbox = det
        track.frames_seen += 1
        track.frames_missed = 0
        track.centroids.append((cur_cx, cur_cy))

        if track.crossed_direction is None:
            if prev_y >= self.entrance_line_y > cur_cy:
                track.crossed_direction = "in"
            elif prev_y <= self.entrance_line_y < cur_cy:
                track.crossed_direction = "out"

        if pollen_boxes:
            ious = compute_iou_matrix([det], pollen_boxes)[0]
            if float(np.max(ious)) >= 0.05:
                track.pollen_detected_frames += 1

    def update(
        self,
        bee_detections: Sequence[DetectionBox],
        pollen_detections: Sequence[DetectionBox] = (),
    ) -> List[BeeTrack]:
        self._total_frames += 1

        if len(bee_detections) >= 2:
            self_iou = compute_iou_matrix(bee_detections, bee_detections)
            np.fill_diagonal(self_iou, 0.0)
            fighting_pairs = int(np.sum(self_iou >= 0.35)) // 2
            if fighting_pairs >= 2:
                self._fighting_pair_frames += 1

        high_dets = [d for d in bee_detections if d.score >= self.high_thresh]
        low_dets = [
            d for d in bee_detections if self.low_thresh <= d.score < self.high_thresh
        ]

        matched_hi, unm_tracks_1, unm_hi_dets = self._greedy_associate(
            self.active_tracks, high_dets, self.match_iou_thresh
        )
        updated_tracks: List[BeeTrack] = []
        for ti, di in matched_hi:
            trk = self.active_tracks[ti]
            self._update_track(trk, high_dets[di], pollen_detections)
            updated_tracks.append(trk)

        rem_tracks = [self.active_tracks[i] for i in unm_tracks_1]
        matched_lo, unm_tracks_2, _ = self._greedy_associate(
            rem_tracks, low_dets, iou_thresh=0.20
        )
        for ti, di in matched_lo:
            trk = rem_tracks[ti]
            self._update_track(trk, low_dets[di], pollen_detections)
            updated_tracks.append(trk)

        still_alive: List[BeeTrack] = []
        for ti in unm_tracks_2:
            trk = rem_tracks[ti]
            trk.frames_missed += 1
            if trk.frames_missed <= self.max_lost_frames:
                still_alive.append(trk)
            else:
                self.completed_tracks.append(trk)

        for di in unm_hi_dets:
            det = high_dets[di]
            new_trk = BeeTrack(
                track_id=self._next_id,
                bbox=det,
                centroids=[det.centroid],
            )
            self._next_id += 1
            if pollen_detections:
                ious = compute_iou_matrix([det], pollen_detections)[0]
                if float(np.max(ious)) >= 0.05:
                    new_trk.pollen_detected_frames = 1
            updated_tracks.append(new_trk)

        self.active_tracks = updated_tracks + still_alive
        return updated_tracks

    def summarize(self, burst_duration_s: float) -> Dict[str, Any]:
        all_tracks = [
            t
            for t in (self.completed_tracks + self.active_tracks)
            if t.frames_seen >= 2
        ]
        n_unique = len(all_tracks)
        pos_varroa = sum(1 for t in all_tracks if t.has_varroa_consensus)
        pos_dwv = sum(1 for t in all_tracks if t.has_dwv_consensus)
        ile_per_100 = (100.0 * pos_varroa / n_unique) if n_unique > 0 else 0.0

        entries = sum(1 for t in all_tracks if t.crossed_direction == "in")
        exits = sum(1 for t in all_tracks if t.crossed_direction == "out")
        dur_min = max(burst_duration_s / 60.0, 1e-3)
        entries_per_min = entries / dur_min
        exits_per_min = exits / dur_min

        returning_tracks = [t for t in all_tracks if t.crossed_direction == "in"]
        if returning_tracks:
            pollen_ratio = sum(
                1 for t in returning_tracks if t.has_pollen_load
            ) / len(returning_tracks)
        elif n_unique > 0:
            pollen_ratio = sum(1 for t in all_tracks if t.has_pollen_load) / n_unique
        else:
            pollen_ratio = None

        tortuosities: List[float] = []
        for trk in all_tracks:
            if len(trk.centroids) >= 3:
                pts = np.asarray(trk.centroids, dtype=np.float32)
                steps = np.linalg.norm(np.diff(pts, axis=0), axis=1)
                path_len = float(np.sum(steps))
                net_disp = float(np.linalg.norm(pts[-1] - pts[0]))
                if path_len > 10.0:
                    tortuosities.append(1.0 - min(net_disp / path_len, 1.0))

        mean_tortuosity = float(np.mean(tortuosities)) if tortuosities else 0.0
        fight_frac = self._fighting_pair_frames / max(self._total_frames, 1)
        turbulence = float(np.clip(0.55 * mean_tortuosity + 0.45 * fight_frac, 0.0, 1.0))

        return {
            "tracked_unique_bees": n_unique,
            "positive_varroa_bees": pos_varroa,
            "positive_dwv_bees": pos_dwv,
            "mites_per_100_bees_ile": ile_per_100,
            "entries_per_min": entries_per_min,
            "exits_per_min": exits_per_min,
            "pollen_return_ratio": pollen_ratio,
            "entrance_turbulence_index": turbulence,
            "fighting_fraction": fight_frac,
            "max_track_varroa_prob": max(
                (float(np.mean(t.varroa_scores)) for t in all_tracks if t.varroa_scores),
                default=0.0,
            ),
            "max_track_dwv_prob": max(
                (float(np.mean(t.dwv_scores)) for t in all_tracks if t.dwv_scores),
                default=0.0,
            ),
        }


def analyze_queen_presence(
    detections: Sequence[DetectionBox],
    queen_conf_threshold: float = 0.78,
    image_hw: Optional[Tuple[int, int]] = None,
) -> QueenAnalysisReport:
    """
    Evaluates visual queen presence and queen cells with strict asymmetric
    evidence rules:
      - Positive detection scores surrounding worker retinue + body elongation.
      - Absence NEVER implies queenlessness on a single comb frame.
    """
    workers = [d for d in detections if d.class_name == "bee_body"]
    queens = [
        d
        for d in detections
        if d.class_name == "queen_bee" and d.score >= queen_conf_threshold
    ]
    queen_cells = tuple(
        d
        for d in detections
        if d.class_name in ("queen_cell", "capped_queen_cell") and d.score >= 0.55
    )
    queen_cups = tuple(
        d for d in detections if d.class_name == "queen_cup" and d.score >= 0.55
    )

    queen_cell_type = "unknown"
    if queen_cells:
        if image_hw is not None and image_hw[0] > 0 and image_hw[1] > 0:
            ih, iw = float(image_hw[0]), float(image_hw[1])
            margin_hits = 0
            face_hits = 0
            for qc in queen_cells:
                cx, cy = qc.centroid
                xn, yn = cx / iw, cy / ih
                if yn >= 0.72 or xn <= 0.18 or xn >= 0.82:
                    margin_hits += 1
                elif 0.22 <= xn <= 0.78 and 0.22 <= yn <= 0.72:
                    face_hits += 1
            if margin_hits > 0 and face_hits == 0:
                queen_cell_type = "swarm_margin"
            elif face_hits > 0:
                queen_cell_type = "supersedure_or_emergency_face"
    elif queen_cups:
        queen_cell_type = "play_cup"

    candidates: List[QueenCandidate] = []
    for q in queens:
        q_cx, q_cy = q.centroid
        body_len = max(q.width, q.height, 1.0)
        body_w = max(min(q.width, q.height), 1.0)
        aspect_ratio = body_len / body_w
        retinue_radius = 1.8 * body_len

        retinue = 0
        for w in workers:
            wx, wy = w.centroid
            if math.hypot(wx - q_cx, wy - q_cy) <= retinue_radius:
                retinue += 1

        candidates.append(
            QueenCandidate(
                box=q,
                calibrated_prob=q.score,
                retinue_worker_count=retinue,
                aspect_ratio=aspect_ratio,
            )
        )

    if candidates:
        best = max(
            candidates,
            key=lambda c: (c.calibrated_prob, c.retinue_worker_count),
        )
        msg = (
            f"Queen visually spotted ({best.calibrated_prob * 100:.0f}% confidence, "
            f"{best.retinue_worker_count} nearby retinue workers). Verify using the "
            "zoomed 128x128 crop."
        )
        if queen_cells:
            msg += (
                f" Also detected {len(queen_cells)} queen cell(s) — check for "
                "swarming or supersedure preparation."
            )
        return QueenAnalysisReport(
            queen_detected=True,
            best_candidate=best,
            queen_cell_count=len(queen_cells),
            queen_cell_boxes=queen_cells,
            status="queen_confirmed_visual",
            advisory_message=msg,
            queen_cup_count=len(queen_cups),
            queen_cell_type=queen_cell_type,
        )

    if queen_cells or queen_cups:
        total_q = len(queen_cells) + len(queen_cups)
        return QueenAnalysisReport(
            queen_detected=False,
            best_candidate=None,
            queen_cell_count=len(queen_cells),
            queen_cell_boxes=queen_cells,
            status="queen_cells_spotted",
            advisory_message=(
                f"Queen not visible in this frame (normal), but {total_q} "
                "queen cell(s)/cup(s) detected. Inspect comb margins for swarm cells vs. "
                "central emergency/supersedure cells."
            ),
            queen_cup_count=len(queen_cups),
            queen_cell_type=queen_cell_type,
        )

    return QueenAnalysisReport(
        queen_detected=False,
        best_candidate=None,
        queen_cell_count=0,
        queen_cell_boxes=(),
        status="not_visible_in_frame",
        advisory_message=(
            "Queen not visible in this frame — this is normal on a single photo. "
            "Check fresh single eggs or corroborate with Edge Sound v5.0 & ApiSense TI."
        ),
        queen_cup_count=0,
        queen_cell_type="unknown",
    )


def compute_bee_count_report(
    detections: Sequence[DetectionBox],
    image_hw: Tuple[int, int],
    hive_type: str = "ktbh",
    confirmed_varroa_mites: int = 0,
) -> BeeCountReport:
    """
    Computes exact SAHI localized bee counts (workers, drones, queen) plus
    COLOSS Liebefeld coverage-adjusted estimates for crowded multi-layer frames.
    """
    img_h, img_w = max(image_hw[0], 1), max(image_hw[1], 1)
    frame_area = float(img_h * img_w)

    workers = [d for d in detections if d.class_name == "bee_body"]
    drones = [d for d in detections if d.class_name == "drone_bee"]
    queens = [d for d in detections if d.class_name == "queen_bee"]
    all_bees = workers + drones + queens

    total_visible = len(all_bees)
    worker_count = len(workers)
    drone_count = len(drones)
    queen_count = 1 if queens else 0

    grid_h, grid_w = 160, 160
    occ_grid = np.zeros((grid_h, grid_w), dtype=np.bool_)
    sx = grid_w / float(img_w)
    sy = grid_h / float(img_h)
    for b in all_bees:
        gx1 = max(0, min(grid_w - 1, int(math.floor(b.x1 * sx))))
        gy1 = max(0, min(grid_h - 1, int(math.floor(b.y1 * sy))))
        gx2 = max(gx1 + 1, min(grid_w, int(math.ceil(b.x2 * sx))))
        gy2 = max(gy1 + 1, min(grid_h, int(math.ceil(b.y2 * sy))))
        occ_grid[gy1:gy2, gx1:gx2] = True

    coverage_pct = float(np.mean(occ_grid) * 100.0) if frame_area > 0 else 0.0

    full_cap = LIEBEFELD_FULL_SIDE_BEES.get(hive_type.lower(), 780)
    liebefeld_mid = int(round((coverage_pct / 100.0) * full_cap))

    if coverage_pct < 20.0:
        crowding = "sparse"
        est_min = total_visible
        est_max = int(round(total_visible * 1.08))
    elif coverage_pct < 45.0:
        crowding = "moderate"
        est_min = total_visible
        est_max = max(int(round(total_visible * 1.22)), liebefeld_mid)
    else:
        crowding = "crowded_occluded"
        anchor = max(total_visible, liebefeld_mid)
        est_min = max(total_visible, int(round(anchor * 0.88)))
        est_max = int(round(anchor * 1.35))

    drone_ratio = (100.0 * drone_count / total_visible) if total_visible > 0 else 0.0
    varroa_per_100 = (
        round(100.0 * confirmed_varroa_mites / total_visible, 2)
        if total_visible >= 20
        else None
    )

    return BeeCountReport(
        total_visible_bees=total_visible,
        worker_count=worker_count,
        drone_count=drone_count,
        queen_count=queen_count,
        comb_coverage_pct=round(coverage_pct, 1),
        crowding_level=crowding,
        liebefeld_estimated_min=est_min,
        liebefeld_estimated_max=est_max,
        drone_ratio_pct=round(drone_ratio, 1),
        varroa_per_100_visible_bees=varroa_per_100,
    )


def compute_brood_solidity_report(seg_mask: np.ndarray) -> BroodSolidityReport:
    """Computes Capped-Brood Solidity (%) per Lee et al. (2019) & A. m. scutellata biology."""
    capped = int(np.sum(seg_mask == SEG_CAPPED_BROOD))
    empty = int(np.sum(seg_mask == SEG_EMPTY_BROOD_CELL))
    honey = int(np.sum(seg_mask == SEG_CAPPED_HONEY))
    pollen = int(np.sum(seg_mask == SEG_POLLEN))

    brood_total = capped + empty
    solidity_pct = (100.0 * capped / brood_total) if brood_total > 0 else 100.0

    if solidity_pct >= 85.0:
        return BroodSolidityReport(
            brood_solidity_pct=solidity_pct,
            capped_brood_pixels=capped,
            empty_cell_pixels=empty,
            honey_pixels=honey,
            pollen_pixels=pollen,
            status="healthy_solid",
            ranked_hypotheses=(),
            advisory_message=f"Solid capped brood pattern ({solidity_pct:.1f}%).",
        )

    if solidity_pct >= 75.0:
        return BroodSolidityReport(
            brood_solidity_pct=solidity_pct,
            capped_brood_pixels=capped,
            empty_cell_pixels=empty,
            honey_pixels=honey,
            pollen_pixels=pollen,
            status="monitor",
            ranked_hypotheses=(
                "Normal brood emergence cycle or minor hygienic uncapping",
                "Early pollen/nectar dearth",
            ),
            advisory_message=(
                f"Moderate brood solidity ({solidity_pct:.1f}%): log longitudinal "
                "trend and re-check at next scheduled inspection."
            ),
        )

    return BroodSolidityReport(
        brood_solidity_pct=solidity_pct,
        capped_brood_pixels=capped,
        empty_cell_pixels=empty,
        honey_pixels=honey,
        pollen_pixels=pollen,
        status="colony_comb_stress_advisory",
        ranked_hypotheses=(
            "Hygienic uncapping of Varroa-parasitized pupae (common in A. m. scutellata)",
            "Chilled or nutritionally stressed brood during dryland dearth",
            "Brood disease (chalkbrood, EFB, or AFB — verify physically)",
            "Aged dark comb wax accumulation",
            "Queen mating/laying decline (confirm with Edge Sound + ApiSense TI before requeening)",
        ),
        advisory_message=(
            f"Spotty brood detected ({solidity_pct:.1f}% solidity). Do NOT requeen "
            "from a single comb photo alone: inspect uncapped cells for mites/larval "
            "disease and corroborate with Edge Sound v5.0 and ApiSense thermal TI."
        ),
    )


def build_edge_ort_session(model_path: str, intra_op_threads: int = 4) -> Any:
    if ort is None:
        raise RuntimeError("onnxruntime is required to load ONNX models.")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = intra_op_threads
    opts.inter_op_num_threads = 1
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    avail = set(ort.get_available_providers())
    providers = (
        ["XNNPACKExecutionProvider", "CPUExecutionProvider"]
        if "XNNPACKExecutionProvider" in avail
        else ["CPUExecutionProvider"]
    )
    return ort.InferenceSession(model_path, sess_options=opts, providers=providers)


def decode_yolo11_output(
    raw_output: np.ndarray,
    class_names: Sequence[str],
    scale: float,
    pad_x: int,
    pad_y: int,
    orig_hw: Tuple[int, int],
    conf_thresh: float,
    nms_iou: float,
) -> List[DetectionBox]:
    arr = np.asarray(raw_output, dtype=np.float32)
    if arr.ndim == 3:
        arr = arr[0]
    n_classes = len(class_names)
    if arr.shape[0] == 4 + n_classes and arr.shape[1] != 4 + n_classes:
        arr = arr.T

    if arr.shape[0] == 0:
        return []

    boxes_xywh = arr[:, :4]
    cls_scores = arr[:, 4 : 4 + n_classes]
    cls_ids = np.argmax(cls_scores, axis=1)
    best_scores = cls_scores[np.arange(arr.shape[0]), cls_ids]

    keep = best_scores >= conf_thresh
    if not np.any(keep):
        return []

    boxes_xywh = boxes_xywh[keep]
    cls_ids = cls_ids[keep]
    best_scores = best_scores[keep]

    orig_h, orig_w = orig_hw
    dets: List[DetectionBox] = []
    for (cx, cy, bw, bh), cid, score in zip(boxes_xywh, cls_ids, best_scores):
        x1 = float(np.clip((cx - 0.5 * bw - pad_x) / max(scale, EPSILON), 0.0, orig_w))
        y1 = float(np.clip((cy - 0.5 * bh - pad_y) / max(scale, EPSILON), 0.0, orig_h))
        x2 = float(np.clip((cx + 0.5 * bw - pad_x) / max(scale, EPSILON), 0.0, orig_w))
        y2 = float(np.clip((cy + 0.5 * bh - pad_y) / max(scale, EPSILON), 0.0, orig_h))
        if x2 > x1 and y2 > y1:
            dets.append(
                DetectionBox(
                    x1=x1,
                    y1=y1,
                    x2=x2,
                    y2=y2,
                    score=float(score),
                    class_id=int(cid),
                    class_name=class_names[int(cid)],
                )
            )
    return class_aware_nms(dets, iou_threshold=nms_iou)


DetectorFn = Callable[[np.ndarray], List[DetectionBox]]
MicroClassifierFn = Callable[[np.ndarray], MicroCropScore]
PathologyClassifierFn = Callable[[np.ndarray], Dict[str, float]]
BroodSegmenterFn = Callable[[np.ndarray], np.ndarray]


def wrap_onnx_yolo_detector(
    session: Any,
    input_hw: Tuple[int, int] = (640, 640),
    class_names: Sequence[str] = ENTRANCE_CLASSES,
    conf_thresh: float = 0.15,
    nms_iou: float = 0.45,
) -> DetectorFn:
    input_name = session.get_inputs()[0].name

    def _infer(img_rgb: np.ndarray) -> List[DetectionBox]:
        lb, scale, pad_x, pad_y = letterbox_image(img_rgb, input_hw)
        tensor = (lb.astype(np.float32) / 255.0).transpose(2, 0, 1)[None, ...]
        raw = session.run(None, {input_name: np.ascontiguousarray(tensor)})[0]
        return decode_yolo11_output(
            raw,
            class_names=class_names,
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_hw=img_rgb.shape[:2],
            conf_thresh=conf_thresh,
            nms_iou=nms_iou,
        )

    return _infer


def wrap_onnx_micro_classifier(
    session: Any,
    temperature_scale: float = 1.0,
) -> MicroClassifierFn:
    input_name = session.get_inputs()[0].name
    temp = max(temperature_scale, 0.05)

    def _infer(crop_rgb: np.ndarray) -> MicroCropScore:
        chw = (crop_rgb.astype(np.float32) / 255.0).transpose(2, 0, 1)
        tensor = ((chw - IMAGENET_MEAN) / IMAGENET_STD)[None, ...]
        logits = np.asarray(
            session.run(None, {input_name: np.ascontiguousarray(tensor)})[0],
            dtype=np.float32,
        ).reshape(-1)
        probs = _sigmoid(logits / temp)
        return MicroCropScore(
            phoretic_varroa=float(probs[0]) if probs.size > 0 else 0.0,
            deformed_wing=float(probs[1]) if probs.size > 1 else 0.0,
            chalkbrood_debris=float(probs[2]) if probs.size > 2 else 0.0,
        )

    return _infer


def wrap_onnx_pathology_classifier(
    session: Any,
    input_hw: Tuple[int, int] = (384, 384),
    temperature_scale: float = 1.0,
) -> PathologyClassifierFn:
    input_name = session.get_inputs()[0].name
    temp = max(temperature_scale, 0.05)

    def _infer(img_rgb: np.ndarray) -> Dict[str, float]:
        resized = _resize_bilinear_rgb(img_rgb, input_hw[0], input_hw[1])
        chw = (resized.astype(np.float32) / 255.0).transpose(2, 0, 1)
        tensor = ((chw - IMAGENET_MEAN) / IMAGENET_STD)[None, ...]
        logits = np.asarray(
            session.run(None, {input_name: np.ascontiguousarray(tensor)})[0],
            dtype=np.float32,
        ).reshape(-1)
        probs = _sigmoid(logits / temp)
        return {
            name: float(probs[i]) if i < probs.size else 0.0
            for i, name in enumerate(PATHOLOGY_CLASSES)
        }

    return _infer


CellPredictorFn = Callable[[np.ndarray, Sequence[DetectionBox]], Sequence[Any]]


class IoTEdgeRunner:
    """Dual-mode BeeVision v3.0 runner: Mode A Entrance ILE + Mode B SAHI Comb Inspection."""

    def __init__(
        self,
        cfg: Optional[EdgeRunnerConfig] = None,
        entrance_detector: Optional[DetectorFn] = None,
        micro_classifier: Optional[MicroClassifierFn] = None,
        pathology_classifier: Optional[PathologyClassifierFn] = None,
        brood_segmenter: Optional[BroodSegmenterFn] = None,
        optical_gate: Optional[Any] = None,
        cell_predictor: Optional[CellPredictorFn] = None,
    ) -> None:
        self.cfg = cfg or EdgeRunnerConfig()
        self.governor = ThermalPowerGovernor(self.cfg)
        self.entrance_detector = entrance_detector
        self.micro_classifier = micro_classifier
        self.pathology_classifier = pathology_classifier
        self.brood_segmenter = brood_segmenter
        self.optical_gate = optical_gate
        self.cell_predictor = cell_predictor
        self._varroa_burst_history: Dict[str, Deque[bool]] = {}

    def _log_uncertain_sample(self, record: Dict[str, Any]) -> None:
        if not self.cfg.active_learning_log_path:
            return
        log_path = Path(self.cfg.active_learning_log_path)
        log_path.parent.mkdir(parents=True, exist_ok=True)
        with log_path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record) + "\n")

    def _select_sharp_unoccluded_tracks(
        self,
        frame_rgb: np.ndarray,
        tracks: Sequence[BeeTrack],
    ) -> List[Tuple[BeeTrack, np.ndarray]]:
        if not tracks:
            return []

        boxes = [t.bbox for t in tracks]
        iou_mat = compute_iou_matrix(boxes, boxes)
        np.fill_diagonal(iou_mat, 0.0)

        scored: List[Tuple[float, BeeTrack, np.ndarray]] = []
        for idx, trk in enumerate(tracks):
            if (
                trk.bbox.width < self.cfg.min_bee_box_px
                or trk.bbox.height < self.cfg.min_bee_box_px
            ):
                continue
            max_overlap = float(np.max(iou_mat[idx])) if len(tracks) > 1 else 0.0
            if max_overlap > self.cfg.max_occlusion_iou:
                continue

            crop = extract_native_bee_crop(
                frame_rgb, trk.bbox, out_size=self.cfg.micro_crop_size
            )
            sharpness = crop_tenengrad_sharpness(crop)
            scored.append((sharpness, trk, crop))

        scored.sort(key=lambda item: item[0], reverse=True)
        return [(trk, crop) for _, trk, crop in scored[: self.cfg.top_k_bees_per_frame]]

    def run_entrance_burst(
        self,
        hive_id: str,
        frames_rgb: Sequence[np.ndarray],
        timestamp_s: float,
        burst_duration_s: float = 5.0,
        local_hour: Optional[float] = 10.0,
        soc_temp_c: Optional[float] = None,
        battery_pct: Optional[float] = None,
        optical_quality_score: float = 1.0,
        baseline_flux_per_min: Optional[float] = None,
        baseline_pollen_ratio: Optional[float] = None,
    ) -> EntranceBurstResult:
        gov = self.governor.evaluate(
            local_hour=local_hour,
            soc_temp_c=soc_temp_c,
            battery_pct=battery_pct,
        )
        history = self._varroa_burst_history.setdefault(hive_id, deque(maxlen=5))

        gate_rejected = False
        if self.optical_gate is not None and frames_rgb:
            gate_report = self.optical_gate.evaluate(frames_rgb[0])
            if not gate_report.passed:
                gate_rejected = True
            else:
                optical_quality_score = float(gate_report.quality_score)

        if not gov.allow_vision or not frames_rgb or self.entrance_detector is None or gate_rejected:
            return EntranceBurstResult(
                hive_id=hive_id,
                timestamp_s=timestamp_s,
                governor=gov,
                frames_processed=0,
                tracked_unique_bees=0,
                positive_varroa_bees=0,
                positive_dwv_bees=0,
                mites_per_100_bees_ile=0.0,
                varroa_confirmed_bursts=sum(1 for x in history if x),
                varroa_prob=0.0,
                dwv_prob=0.0,
                entries_per_min=0.0,
                exits_per_min=0.0,
                forager_flux_ratio=None,
                pollen_return_ratio=None,
                entrance_turbulence_index=0.0,
                bearding_turbulence_prob=0.0,
                robbing_fighting_prob=0.0,
                ant_intrusion_prob=0.0,
                shb_prob=0.0,
                predator_wasp_prob=0.0,
                quality_score=0.0,
            )

        step = (
            max(1, int(round(self.cfg.nominal_fps / max(gov.target_fps, 1.0))))
            if gov.mode == ThermalMode.THROTTLED
            else 1
        )
        sampled_frames = frames_rgb[::step]

        tracker = ByteTrackLiteILE(
            frame_height=sampled_frames[0].shape[0],
            entrance_line_y_norm=self.cfg.entrance_line_y_norm,
            high_thresh=self.cfg.detector_conf_high,
            low_thresh=self.cfg.detector_conf_low,
        )

        max_ant = 0.0
        max_shb = 0.0
        max_wasp = 0.0
        bee_counts: List[int] = []

        for frame in sampled_frames:
            dets = self.entrance_detector(frame)
            bees = [d for d in dets if d.class_name == "bee_body"]
            pollen = [d for d in dets if d.class_name == "corbicular_pollen"]
            bee_counts.append(len(bees))

            for d in dets:
                if d.class_name == "ant":
                    max_ant = max(max_ant, d.score)
                elif d.class_name == "small_hive_beetle":
                    max_shb = max(max_shb, d.score)
                elif d.class_name == "wasp_predator":
                    max_wasp = max(max_wasp, d.score)

            active_tracks = tracker.update(bees, pollen)

            if self.micro_classifier is not None and active_tracks:
                candidates = self._select_sharp_unoccluded_tracks(frame, active_tracks)
                for trk, crop in candidates:
                    micro = self.micro_classifier(crop)
                    trk.varroa_scores.append(micro.phoretic_varroa)
                    trk.dwv_scores.append(micro.deformed_wing)
                    trk.chalkbrood_scores.append(micro.chalkbrood_debris)

        stats = tracker.summarize(burst_duration_s=burst_duration_s)
        ile = float(stats["mites_per_100_bees_ile"])
        varroa_prob = float(stats["max_track_varroa_prob"])
        dwv_prob = float(stats["max_track_dwv_prob"])

        burst_varroa_positive = (ile >= 2.0) and (max(varroa_prob, dwv_prob) >= 0.75)
        history.append(burst_varroa_positive)
        confirmed_bursts = sum(1 for flag in history if flag)

        total_flux = float(stats["entries_per_min"] + stats["exits_per_min"])
        flux_ratio = (
            total_flux / max(baseline_flux_per_min, EPSILON)
            if baseline_flux_per_min and baseline_flux_per_min > 0.0
            else None
        )

        raw_pollen = stats["pollen_return_ratio"]
        if raw_pollen is not None and baseline_pollen_ratio and baseline_pollen_ratio > 0.0:
            pollen_ratio_norm = float(raw_pollen / baseline_pollen_ratio)
        else:
            pollen_ratio_norm = raw_pollen

        turbulence = float(stats["entrance_turbulence_index"])
        mean_bees = float(np.mean(bee_counts)) if bee_counts else 0.0
        bearding_prob = float(
            np.clip(0.5 * turbulence + 0.5 * min(mean_bees / 40.0, 1.0), 0.0, 1.0)
        )
        robbing_fighting_prob = float(
            np.clip(0.6 * float(stats["fighting_fraction"]) + 0.4 * turbulence, 0.0, 1.0)
        )

        peak_disease = max(varroa_prob, dwv_prob, max_ant, max_shb, robbing_fighting_prob)
        if self.cfg.borderline_low <= peak_disease < self.cfg.borderline_high:
            self._log_uncertain_sample(
                {
                    "mode": "entrance_burst",
                    "hive_id": hive_id,
                    "timestamp_s": timestamp_s,
                    "peak_prob": round(peak_disease, 4),
                    "ile_mites_per_100": round(ile, 2),
                }
            )

        return EntranceBurstResult(
            hive_id=hive_id,
            timestamp_s=timestamp_s,
            governor=gov,
            frames_processed=len(sampled_frames),
            tracked_unique_bees=int(stats["tracked_unique_bees"]),
            positive_varroa_bees=int(stats["positive_varroa_bees"]),
            positive_dwv_bees=int(stats["positive_dwv_bees"]),
            mites_per_100_bees_ile=ile,
            varroa_confirmed_bursts=confirmed_bursts,
            varroa_prob=varroa_prob,
            dwv_prob=dwv_prob,
            entries_per_min=float(stats["entries_per_min"]),
            exits_per_min=float(stats["exits_per_min"]),
            forager_flux_ratio=flux_ratio,
            pollen_return_ratio=pollen_ratio_norm,
            entrance_turbulence_index=turbulence,
            bearding_turbulence_prob=bearding_prob,
            robbing_fighting_prob=robbing_fighting_prob,
            ant_intrusion_prob=max_ant,
            shb_prob=max_shb,
            predator_wasp_prob=max_wasp,
            quality_score=float(np.clip(optical_quality_score, 0.0, 1.0)),
        )

    def run_comb_inspection(
        self,
        hive_id: str,
        comb_rgb: np.ndarray,
        timestamp_s: float,
        soc_temp_c: Optional[float] = None,
        battery_pct: Optional[float] = None,
        optical_quality_score: float = 1.0,
        hive_type: str = "ktbh",
        px_per_mm: Optional[float] = None,
    ) -> CombInspectionResult:
        gov = self.governor.evaluate(
            soc_temp_c=soc_temp_c,
            battery_pct=battery_pct,
            ignore_night_sleep=True,
        )
        if not gov.allow_vision:
            return CombInspectionResult(
                hive_id=hive_id,
                timestamp_s=timestamp_s,
                governor=gov,
                tile_count=0,
                detections=(),
                pathology_probs={},
                brood_report=None,
                quality_score=0.0,
                queued_for_active_learning=False,
            )

        merged_dets: List[DetectionBox] = []
        tile_count = 0
        raw_comb_rgb = comb_rgb
        h, w = raw_comb_rgb.shape[:2]
        long_edge = max(h, w)

        if self.entrance_detector is not None:
            # PRD-15 isolation invariant: keep comb_rgb strictly original raw RGB
            # for comb/bee passes. NEVER overwrite the frame globally with CLAHE.
            if gov.allow_sahi:
                tiles = generate_sahi_tiles(
                    h,
                    w,
                    tile_size=self.cfg.sahi_tile_size,
                    overlap_ratio=self.cfg.sahi_overlap_ratio,
                )
                if self.cfg.enable_dual_pass:
                    tiles = [(0, 0, w, h)] + list(tiles)
            else:
                tiles = [(0, 0, w, h)]

            tile_count = len(tiles)
            raw_global_dets: List[DetectionBox] = []
            pass3_issue_classes = {
                "varroa",
                "varroa_mite",
                "deformed_wing",
                "deformed_wing_bee",
                "abnormal_larva",
                "chalkbrood",
                "chalkbrood_mummy",
                "wax_moth",
                "wax_moth_gallery",
                "queen_cup",
                "queen_cell",
                "capped_queen_cell",
                "queen_bee",
                "small_hive_beetle",
                "ant",
                "wasp_predator",
            }
            for x1, y1, x2, y2 in tiles:
                raw_tile_img = raw_comb_rgb[y1:y2, x1:x2]
                tile_dets = self.entrance_detector(raw_tile_img)
                for d in tile_dets:
                    if d.score < self.cfg.sahi_conf_threshold:
                        continue
                    raw_global_dets.append(
                        DetectionBox(
                            x1=d.x1 + x1,
                            y1=d.y1 + y1,
                            x2=d.x2 + x1,
                            y2=d.y2 + y1,
                            score=d.score,
                            class_id=d.class_id,
                            class_name=d.class_name,
                        )
                    )

                # Hybrid Raw + CLAHE Pass-3 tile-local detection merged via IoM + superclass NMS
                if self.cfg.enable_clahe:
                    clahe_tile_img = apply_clahe_luminance(
                        raw_tile_img,
                        clip_limit=2.0,
                        grid_size=8,
                    )
                    clahe_dets = self.entrance_detector(clahe_tile_img)
                    for d in clahe_dets:
                        if d.score < self.cfg.sahi_conf_threshold:
                            continue
                        if str(d.class_name).strip().lower() not in pass3_issue_classes:
                            continue
                        raw_global_dets.append(
                            DetectionBox(
                                x1=d.x1 + x1,
                                y1=d.y1 + y1,
                                x2=d.x2 + x1,
                                y2=d.y2 + y1,
                                score=d.score,
                                class_id=d.class_id,
                                class_name=d.class_name,
                            )
                        )
            merged_dets = class_agnostic_iom_nms(
                raw_global_dets,
                iou_threshold=self.cfg.sahi_nms_iou,
                iom_threshold=0.65,
            )

        # Pass 3 small-object gate: requires BOTH long_edge >= 1,600 px AND px_per_mm >= 4.5
        eff_px_per_mm: Optional[float] = px_per_mm
        if eff_px_per_mm is None:
            worker_lens = [
                max(d.width, d.height)
                for d in merged_dets
                if d.class_name == "bee_body" and max(d.width, d.height) >= 16.0
            ]
            if len(worker_lens) >= 3:
                eff_px_per_mm = float(np.median(worker_lens)) / 11.5

        pass3_allowed = (long_edge >= 1600) and (
            eff_px_per_mm is None or eff_px_per_mm >= 4.5
        )
        pass3_target_status: Dict[str, str] = {
            cls: ("evaluated" if pass3_allowed else "INSUFFICIENT_RESOLUTION")
            for cls in PASS3_PATHOLOGY_CLASSES
        }
        pass3_target_status["eggs"] = (
            "evaluated"
            if (long_edge >= 1600 and eff_px_per_mm is not None and eff_px_per_mm >= 8.0)
            else "INSUFFICIENT_RESOLUTION"
        )
        if not pass3_allowed:
            merged_dets = [
                d
                for d in merged_dets
                if normalize_pass3_class_name(d.class_name) not in PASS3_PATHOLOGY_CLASSES
            ]

        pathology_probs = (
            self.pathology_classifier(comb_rgb)
            if self.pathology_classifier is not None
            else {name: 0.0 for name in PATHOLOGY_CLASSES}
        )

        for d in merged_dets:
            if d.class_name == "small_hive_beetle":
                pathology_probs["small_hive_beetle"] = max(
                    pathology_probs.get("small_hive_beetle", 0.0), d.score
                )
            elif d.class_name == "ant":
                pathology_probs["ant_intrusion"] = max(
                    pathology_probs.get("ant_intrusion", 0.0), d.score
                )

        brood_report: Optional[BroodSolidityReport] = None
        if self.brood_segmenter is not None:
            seg_mask = self.brood_segmenter(comb_rgb)
            brood_report = compute_brood_solidity_report(seg_mask)
            if brood_report.brood_solidity_pct < 75.0:
                pathology_probs["brood_anomaly"] = max(
                    pathology_probs.get("brood_anomaly", 0.0), 0.78
                )

        peak_prob = max(pathology_probs.values(), default=0.0)
        queued = self.cfg.borderline_low <= peak_prob < self.cfg.borderline_high
        if queued:
            self._log_uncertain_sample(
                {
                    "mode": "comb_inspection",
                    "hive_id": hive_id,
                    "timestamp_s": timestamp_s,
                    "peak_prob": round(peak_prob, 4),
                    "pathology_probs": {
                        k: round(v, 4) for k, v in pathology_probs.items()
                    },
                    "brood_solidity_pct": (
                        round(brood_report.brood_solidity_pct, 1)
                        if brood_report
                        else None
                    ),
                }
            )

        queen_report = analyze_queen_presence(merged_dets, image_hw=(h, w))
        bee_count_report = compute_bee_count_report(
            merged_dets,
            comb_rgb.shape[:2],
            hive_type=hive_type,
        )

        return CombInspectionResult(
            hive_id=hive_id,
            timestamp_s=timestamp_s,
            governor=gov,
            tile_count=tile_count,
            detections=tuple(merged_dets),
            pathology_probs=pathology_probs,
            brood_report=brood_report,
            quality_score=float(np.clip(optical_quality_score, 0.0, 1.0)),
            queued_for_active_learning=queued,
            queen_report=queen_report,
            bee_count_report=bee_count_report,
            pass3_target_status=pass3_target_status,
            px_per_mm=eff_px_per_mm,
        )
