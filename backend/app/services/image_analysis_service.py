"""
BeeYield Image Analysis Service
===============================
Priority order:
1. Dedicated FastAPI CV microservice (`settings.ML_API_URL`) running YOLOv8/YOLOv11 +
   EfficientNetV2/Swin health classifier with Test-Time Augmentation (TTA).
2. Local custom YOLO weights (`BEE_DETECTOR_WEIGHTS`) if installed in-process.
3. Rust ImageEngine simulation fallback when ML services are not yet deployed.
"""
from typing import Dict, Any, List, Optional
import io
import json
import logging
import math
import os
from pathlib import Path
import time
import httpx
import numpy as np
from PIL import Image, ImageDraw, ImageOps

from app.core.config import settings

logger = logging.getLogger(__name__)

BEEHEALTH_CLASSES: List[str] = [
    "healthy",
    "varroa_small_hive_beetles",
    "ant_problems",
    "few_varroa_hive_beetles",
    "hive_being_robbed",
    "missing_queen",
]

BEEHEALTH_DISPLAY_NAMES: Dict[str, str] = {
    "healthy": "Healthy",
    "varroa_small_hive_beetles": "Varroa / Small Hive Beetles",
    "ant_problems": "Ant Problems",
    "few_varroa_hive_beetles": "Few Varroa / Hive Beetles",
    "hive_being_robbed": "Hive Being Robbed",
    "missing_queen": "Missing Queen",
}

BEEHEALTH_FIELD_ACTIONS: Dict[str, str] = {
    "healthy": "Colony sample appears morphologically healthy. Continue standard 7-14 day frame checks.",
    "varroa_small_hive_beetles": "Perform an immediate 300-bee alcohol/sugar wash to quantify Varroa load and inspect bottom board for small hive beetles.",
    "ant_problems": "Inspect hive stand legs, grease/oil barriers, and clear vegetation bridges allowing ant intrusion.",
    "few_varroa_hive_beetles": "Conduct a quantitative mite wash and inspect brood cappings early before mite populations expand.",
    "hive_being_robbed": "Reduce the hive entrance immediately, eliminate exposed syrup/comb, and check colony strength.",
    "missing_queen": "Inspect central brood frames for day-old upright eggs and emergency queen cells to confirm queen status.",
}

BEEHEALTH_LABEL_ALIASES: Dict[str, str] = {
    "healthy": "healthy",
    "varroa, small hive beetles": "varroa_small_hive_beetles",
    "varroa_small_hive_beetles": "varroa_small_hive_beetles",
    "varroa and small hive beetles": "varroa_small_hive_beetles",
    "ant problems": "ant_problems",
    "ant_problems": "ant_problems",
    "ants": "ant_problems",
    "few varroa, hive beetles": "few_varroa_hive_beetles",
    "few varrao, hive beetles": "few_varroa_hive_beetles",
    "few_varroa_hive_beetles": "few_varroa_hive_beetles",
    "few_varrao_hive_beetles": "few_varroa_hive_beetles",
    "few varroa and hive beetles": "few_varroa_hive_beetles",
    "hive being robbed": "hive_being_robbed",
    "hive_being_robbed": "hive_being_robbed",
    "robbed hive": "hive_being_robbed",
    "missing queen": "missing_queen",
    "missing_queen": "missing_queen",
    "queenless": "missing_queen",
}

CLINICAL_GOVERNANCE_DISCLOSURE = (
    "Clinical Governance Disclosure: BeeVision (BV-DET-v3.0) and Edge Sound (BS-ACOUSTIC-v5.0) are "
    "non-invasive early screening systems and do not replace confirmatory physical diagnostics: "
    "perform a 300-bee alcohol/soap wash for Varroa treatment thresholds (<2% acceptable, 2-3% caution, "
    ">3% colony loss risk), matchstick ropiness / microscopy for AFB/EFB, and refractometer (<18.5% "
    "moisture) testing prior to harvest."
)


def normalize_beehealth_label(raw_label: str) -> str:
    """Normalize BeeImage CSV/metadata labels (including Kaggle 'few varrao' typo) to canonical keys."""
    cleaned = " ".join(str(raw_label or "").strip().lower().replace("-", " ").split())
    if cleaned in BEEHEALTH_LABEL_ALIASES:
        return BEEHEALTH_LABEL_ALIASES[cleaned]
    underscored = cleaned.replace(" ", "_").replace(",", "")
    if underscored in BEEHEALTH_LABEL_ALIASES:
        return BEEHEALTH_LABEL_ALIASES[underscored]
    return underscored or "healthy"


def _is_bee_detection(det: Dict[str, Any]) -> bool:
    """Return True if a detection represents a bee (not a mite, beetle, ant, wasp, or comb)."""
    raw_label = str(det.get("label") or "").strip().lower()
    text = raw_label if raw_label else str(det.get("health") or "").strip().lower()
    if any(tok in text for tok in ("varroa", "mite", "beetle", "shb", "ant", "wasp", "hornet", "comb", "cell")):
        return False
    return True


def _is_varroa_detection(det: Dict[str, Any]) -> bool:
    """Return True if a detection is a localized Varroa mite box (not a bee crop's 6-class health label)."""
    raw_label = str(det.get("label") or "").strip().lower()
    text = raw_label if raw_label else str(det.get("health") or "").strip().lower()
    return any(tok in text for tok in ("varroa", "mite"))


def _compute_optical_quality(image_rgb: Image.Image) -> Dict[str, Any]:
    """Lightweight PRD-01 pure-NumPy optical quality check (512px Tenengrad, glare >248, shadow <10)."""
    w, h = image_rgb.size
    short = max(1, min(w, h))
    scale = 512.0 / float(short)
    nw = max(16, int(round(w * scale)))
    nh = max(16, int(round(h * scale)))
    resized = image_rgb.resize((nw, nh), Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32)
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Central 70% ROI for Tenengrad sharpness (Sobel gradient magnitude)
    y0, y1 = int(nh * 0.15), max(int(nh * 0.15) + 4, int(nh * 0.85))
    x0, x1 = int(nw * 0.15), max(int(nw * 0.15) + 4, int(nw * 0.85))
    roi = luma[y0:y1, x0:x1]
    gx = (
        -roi[:-2, :-2] + roi[:-2, 2:]
        - 2.0 * roi[1:-1, :-2] + 2.0 * roi[1:-1, 2:]
        - roi[2:, :-2] + roi[2:, 2:]
    )
    gy = (
        -roi[:-2, :-2] - 2.0 * roi[:-2, 1:-1] - roi[:-2, 2:]
        + roi[2:, :-2] + 2.0 * roi[2:, 1:-1] + roi[2:, 2:]
    )
    tenengrad = float(np.mean(np.sqrt(gx * gx + gy * gy))) if roi.shape[0] > 2 and roi.shape[1] > 2 else 0.0
    glare_pct = float(np.mean(luma > 248.0) * 100.0)
    shadow_pct = float(np.mean(luma < 10.0) * 100.0)

    warnings: List[str] = []
    if tenengrad < 38.0:
        warnings.append("Image sharpness below PRD-01 threshold (blurry frame; hold steady at 15-25 cm).")
    if glare_pct > 12.0:
        warnings.append("Excessive specular nectar glare (>12%); angle frame 30 deg from direct sun.")
    if shadow_pct > 25.0:
        warnings.append("Deep shadow clipping (>25%); move to brighter indirect daylight.")

    gate_passed = (tenengrad >= 38.0) and (glare_pct <= 12.0) and (shadow_pct <= 25.0)
    sharp_norm = min(1.0, tenengrad / 80.0)
    glare_pen = max(0.0, 1.0 - glare_pct / 25.0)
    shadow_pen = max(0.0, 1.0 - shadow_pct / 40.0)
    quality_score = round(max(0.0, min(1.0, 0.5 * sharp_norm + 0.25 * glare_pen + 0.25 * shadow_pen)), 3)

    return {
        "gate_evaluated": True,
        "gate_passed": gate_passed,
        "sharpness_tenengrad": round(tenengrad, 2),
        "glare_pct": round(glare_pct, 2),
        "shadow_pct": round(shadow_pct, 2),
        "quality_score": quality_score,
        "warnings": warnings,
    }


def _compute_scientific_metrics(
    detections: List[Dict[str, Any]],
    health_probabilities: Optional[Dict[str, float]],
    optical_quality: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute Wilson 95% CI, Shannon entropy, bee-only Varroa ILE, and COLOSS BEEBOOK tier."""
    bee_dets = [d for d in detections if _is_bee_detection(d)]
    total_bees = len(bee_dets)
    varroa_hits = sum(1 for d in detections if _is_varroa_detection(d))
    ile_pct = round((varroa_hits / float(total_bees)) * 100.0, 2) if total_bees > 0 else 0.0
    if total_bees > 0:
        z = 1.959963984540054
        p_hat = min(1.0, max(0.0, varroa_hits / float(total_bees)))
        z2 = z * z
        denom = 1.0 + z2 / total_bees
        center = (p_hat + z2 / (2.0 * total_bees)) / denom
        margin = (z * math.sqrt((p_hat * (1.0 - p_hat) + z2 / (4.0 * total_bees)) / total_bees)) / denom
        ci_95 = [round(max(0.0, center - margin) * 100.0, 2), round(min(1.0, center + margin) * 100.0, 2)]
    else:
        ci_95 = [0.0, 0.0]

    probs = health_probabilities or {}
    prob_vals = [max(0.0, float(v)) for v in probs.values()]
    p_sum = sum(prob_vals) or 1.0
    entropy_bits = round(
        -sum((v / p_sum) * math.log2(v / p_sum) for v in prob_vals if v > 1e-12),
        4,
    ) if prob_vals else 0.0
    max_ent = math.log2(len(prob_vals)) if len(prob_vals) > 1 else 1.0
    normalized_entropy = round(entropy_bits / max_ent, 4) if prob_vals else 0.0

    if ile_pct > 3.0:
        coloss_tier = "Tier 3 — Colony Loss Risk (>3%)"
        coloss_protocol = "Immediate confirmatory 300-bee alcohol/soap wash required; apply honey-flow-safe organic IPM if confirmed >=3%."
    elif ile_pct >= 2.0:
        coloss_tier = "Tier 2 — Caution / Monitoring (2–3%)"
        coloss_protocol = "Schedule a 300-bee alcohol/soap wash within 7 days and inspect drone brood cappings."
    else:
        coloss_tier = "Tier 1 — Acceptable (<2%)"
        coloss_protocol = "Visual phoretic load <2%; continue routine 14–21 day non-disruptive monitoring and seasonal 300-bee wash checks."

    sample_warning = (
        f"Small visual sample (n={total_bees} bees < 30); wide 95% CI — confirm with COLOSS 300-bee wash."
        if 0 < total_bees < 30
        else None
    )
    return {
        "optical_quality": optical_quality,
        "sample_size_n": total_bees,
        "sample_size_warning": sample_warning,
        "varroa_ile_pct": ile_pct,
        "varroa_ci_95_pct": ci_95,
        "mean_entropy_bits": entropy_bits,
        "normalized_entropy": normalized_entropy,
        "coloss_tier": coloss_tier,
        "coloss_protocol": coloss_protocol,
        "clinical_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }


BEEHEALTH_LIMITATIONS_DISCLOSURE = (
    "Scientific Limitations Disclosure: High stratified cross-validation accuracy on the public "
    "BeeImage dataset (controlled photography) does NOT guarantee equivalent field performance "
    "across East African Apis mellifera scutellata colonies, varied lighting, or mobile motion blur "
    "without local external validation and fine-tuning. Outputs are screening advisories and do not "
    "replace physical brood inspection, mite washes, or veterinary apicultural diagnosis."
)

_IMAGENET_MEAN = np.asarray((0.485, 0.456, 0.406), dtype=np.float32).reshape(1, 1, 3)
_IMAGENET_STD = np.asarray((0.229, 0.224, 0.225), dtype=np.float32).reshape(1, 1, 3)

try:
    from beeyield_core import ImageEngine as _RustEngine  # type: ignore
    RUST_ENGINE_AVAILABLE = True
except ImportError:
    _RustEngine = None
    RUST_ENGINE_AVAILABLE = False

# Optional ML imports (used if available; otherwise we fall back to ML API or Rust simulation)
try:
    import cv2  # noqa: F401
    CV2_AVAILABLE = True
except ImportError:
    CV2_AVAILABLE = False

try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
except ImportError:
    YOLO_AVAILABLE = False


class ImageAnalysisService:
    MODEL_VERSION = "v2.0-cv-hybrid"
    MAX_BEES_TO_CLASSIFY = 40
    
    _detector_model = None
    _onnx_session = None
    _onnx_meta: Dict[str, Any] = {}
    _onnx_checked = False
    _engine = _RustEngine() if RUST_ENGINE_AVAILABLE else None

    @classmethod
    def _get_beehealth_onnx_session(cls):
        """Load optional in-process BeeHealthAI v2.0 ONNX classifier if weights and onnxruntime exist."""
        if cls._onnx_checked:
            return cls._onnx_session
        cls._onnx_checked = True
        try:
            import onnxruntime as ort
        except ImportError:
            return None

        repo_root = Path(__file__).resolve().parents[3]
        env_path = (os.getenv("BEEHEALTH_ONNX_PATH") or "").strip()
        candidates: List[Path] = []
        if env_path:
            candidates.append(Path(env_path))
        candidates.extend([
            repo_root / "backend" / "brain" / "beehealth_v2.onnx",
            repo_root / "ml" / "beehealth_ai" / "artifacts" / "beehealth_v2.onnx",
            repo_root / "services" / "ml-api" / "weights" / "bee_health_classifier.onnx",
        ])
        model_path = next((p for p in candidates if p.exists() and p.is_file()), None)
        if model_path is None:
            return None

        try:
            cls._onnx_session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
            meta_path = model_path.with_suffix(".meta.json")
            if meta_path.exists():
                cls._onnx_meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            cls._onnx_session = None
        return cls._onnx_session

    @classmethod
    def _classify_beehealth_onnx(cls, image_rgb: Image.Image) -> Optional[Dict[str, Any]]:
        """Run deterministic 4-view TTA inference with BeeHealthAI v2.0/v3.0 ONNX classifier."""
        session = cls._get_beehealth_onnx_session()
        if session is None:
            return None

        image_size = int(cls._onnx_meta.get("img_size") or cls._onnx_meta.get("image_size") or 224)
        raw_classes = cls._onnx_meta.get("class_names") or cls._onnx_meta.get("classes") or BEEHEALTH_CLASSES
        classes = [normalize_beehealth_label(c) for c in raw_classes]
        temperature = max(0.25, float(cls._onnx_meta.get("temperature") or 1.0))

        base = image_rgb.resize((image_size, image_size), Image.Resampling.BILINEAR)
        views = [
            base,
            base.transpose(Image.Transpose.FLIP_LEFT_RIGHT),
            base.transpose(Image.Transpose.FLIP_TOP_BOTTOM),
            base.transpose(Image.Transpose.FLIP_LEFT_RIGHT).transpose(Image.Transpose.FLIP_TOP_BOTTOM),
        ]
        tensors = []
        for view in views:
            arr = np.asarray(view, dtype=np.float32) / 255.0
            norm = (arr - _IMAGENET_MEAN) / _IMAGENET_STD
            tensors.append(np.transpose(norm, (2, 0, 1)).astype(np.float32))
        batch = np.stack(tensors, axis=0)

        try:
            input_name = session.get_inputs()[0].name
            logits = np.asarray(session.run(None, {input_name: batch})[0], dtype=np.float64)
            scaled = logits / temperature
            shifted = scaled - np.max(scaled, axis=1, keepdims=True)
            exps = np.exp(shifted)
            probs = (exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)).mean(axis=0)
            # Logit-space Energy OOD score E(x; f) = -T * log sum exp(f_i / T) (Liu et al., 2020)
            mean_logits = logits.mean(axis=0)
            max_sl = float(np.max(mean_logits / temperature))
            energy_ood = float(-temperature * (max_sl + np.log(np.sum(np.exp((mean_logits / temperature) - max_sl)))))
            best_idx = int(np.argmax(probs))
            best_cls = classes[best_idx] if best_idx < len(classes) else "healthy"
            prob_map = {
                cls_name: round(float(probs[i]), 4)
                for i, cls_name in enumerate(classes)
                if i < len(probs)
            }
            return {
                "predicted_health_class": best_cls,
                "predicted_health_display_name": BEEHEALTH_DISPLAY_NAMES.get(best_cls, best_cls),
                "confidence": round(float(probs[best_idx]), 4),
                "health_probabilities": prob_map,
                "recommended_action": BEEHEALTH_FIELD_ACTIONS.get(best_cls, "Inspect colony frames physically."),
                "energy_ood_score": round(energy_ood, 4),
            }
        except Exception:
            return None
    
    @classmethod
    def _get_detector(cls):
        if not YOLO_AVAILABLE:
            return None
        if cls._detector_model is None:
            env_weights = (os.getenv("BEE_DETECTOR_WEIGHTS") or "").strip()
            repo_root = Path(__file__).resolve().parents[3]
            candidates: List[Path] = []
            if env_weights:
                candidates.append(Path(env_weights))
            candidates.append(repo_root / "services" / "ml-api" / "weights" / "bee_varroa_yolo.pt")
            weights_path = next((p for p in candidates if p.exists() and p.is_file()), None)
            if weights_path is None:
                return None
            try:
                cls._detector_model = YOLO(str(weights_path))
            except Exception:
                return None
        return cls._detector_model

    @staticmethod
    async def _analyze_via_ml_api(
        image_bytes: bytes,
        hive_id: Optional[str],
        apiary_id: Optional[str],
        confidence_threshold: float,
        overlap_threshold: float,
        analysis_type: str,
        width: int,
        height: int,
    ) -> Optional[Dict[str, Any]]:
        if not settings.ML_API_URL:
            return None

        endpoint = f"{settings.ML_API_URL.rstrip('/')}/api/v1/image/analyze"
        data = {
            "confidence_threshold": str(confidence_threshold),
            "overlap_threshold": str(overlap_threshold),
            "analysis_type": str(analysis_type.value if hasattr(analysis_type, "value") else analysis_type),
        }
        if hive_id:
            data["hive_id"] = hive_id
        if apiary_id:
            data["apiary_id"] = apiary_id

        try:
            async with httpx.AsyncClient(timeout=settings.ML_API_TIMEOUT_SECONDS) as client:
                response = await client.post(
                    endpoint,
                    files={"image": ("upload.jpg", image_bytes, "image/jpeg")},
                    data=data,
                )
                response.raise_for_status()
                payload = response.json()
                results = payload.get("results", {})
                return {
                    "bee_count": results.get("bee_count", 0),
                    "health_score": results.get("health_score", 0),
                    "health_status": results.get("health_status", "Unknown"),
                    "overall_confidence": results.get("confidence", 0.0),
                    "detections": results.get("detections", []),
                    "disease_indicators": results.get("disease_indicators", []),
                    "recommendations": results.get("recommendations", []),
                    "image_width": width,
                    "image_height": height,
                    "processing_time_ms": payload.get("processing_time_ms", 0),
                    "model_version": payload.get("model_version", ImageAnalysisService.MODEL_VERSION),
                    "predicted_health_class": results.get("predicted_health_class"),
                    "predicted_health_display_name": results.get("predicted_health_display_name"),
                    "health_probabilities": results.get("health_probabilities"),
                    "limitations_disclosure": results.get("limitations_disclosure", BEEHEALTH_LIMITATIONS_DISCLOSURE),
                    "varroa_count": results.get("varroa_count"),
                    "varroa_rate_pct": results.get("varroa_rate_pct"),
                    "uncertainty_flagged": results.get("uncertainty_flagged"),
                    "optical_quality": results.get("optical_quality") or (results.get("scientific_metrics") or {}).get("optical_quality"),
                    "scientific_metrics": results.get("scientific_metrics"),
                }
        except Exception as exc:
            print(f"[ImageAnalysisService] ML_API_URL call failed ({exc}); falling back locally.")
            return None
    
    @staticmethod
    async def analyze_image(
        image_bytes: bytes,
        user_id: str,
        hive_id: Optional[str] = None,
        apiary_id: Optional[str] = None,
        confidence_threshold: float = 0.4,
        overlap_threshold: float = 0.5,
        analysis_type: str = "full",
    ) -> Dict[str, Any]:
        start_time = time.time()
        
        try:
            image = Image.open(io.BytesIO(image_bytes))
            image = ImageOps.exif_transpose(image)
            image_rgb = image.convert("RGB")
            width, height = image_rgb.size
        except Exception as e:
            logger.warning("Failed to decode uploaded image: %s", e)
            return {"error": "Invalid or unreadable image file.", "bee_count": 0, "processing_time_ms": 0}

        analysis_type_str = str(analysis_type.value if hasattr(analysis_type, "value") else analysis_type).strip().lower()

        # 0) Delegate to dedicated ML Vision FastAPI service when configured
        ml_result = await ImageAnalysisService._analyze_via_ml_api(
            image_bytes=image_bytes,
            hive_id=hive_id,
            apiary_id=apiary_id,
            confidence_threshold=confidence_threshold,
            overlap_threshold=overlap_threshold,
            analysis_type=analysis_type_str,
            width=width,
            height=height,
        )
        if ml_result is not None:
            return ml_result
        
        optical_quality = _compute_optical_quality(image_rgb)

        # 1) Detection (custom apicultural YOLO if mounted; never COCO fallback or synthetic boxes)
        detections: List[Dict[str, Any]] = []
        if analysis_type_str != "health_only":
            detections = await ImageAnalysisService._detect_bees(image_rgb, confidence_threshold, overlap_threshold)

        # 1b) In-process BeeHealthAI 6-class ONNX classifier (4-view TTA)
        # Skip classification when analysis_type == "detection_only".
        # When bee detections exist, classify detected bee crops rather than squashing a full comb frame.
        onnx_pred: Optional[Dict[str, Any]] = None
        if analysis_type_str != "detection_only":
            bee_dets = [d for d in detections if _is_bee_detection(d)]
            if bee_dets:
                crop_preds: List[Dict[str, Any]] = []
                for det in bee_dets[: ImageAnalysisService.MAX_BEES_TO_CLASSIFY]:
                    bbox = det.get("bbox") or {}
                    x0 = max(0, int(bbox.get("x", 0)))
                    y0 = max(0, int(bbox.get("y", 0)))
                    x1 = min(width, x0 + max(1, int(bbox.get("width", 0))))
                    y1 = min(height, y0 + max(1, int(bbox.get("height", 0))))
                    if (x1 - x0) < 8 or (y1 - y0) < 8:
                        continue
                    crop = image_rgb.crop((x0, y0, x1, y1))
                    cpred = ImageAnalysisService._classify_beehealth_onnx(crop)
                    if cpred is not None:
                        det["health"] = cpred["predicted_health_display_name"]
                        det["health_confidence"] = cpred["confidence"]
                        crop_preds.append(cpred)
                if crop_preds:
                    agg_probs: Dict[str, float] = {}
                    for cls_key in BEEHEALTH_CLASSES:
                        agg_probs[cls_key] = round(
                            float(np.mean([cp["health_probabilities"].get(cls_key, 0.0) for cp in crop_preds])),
                            4,
                        )
                    best_cls = max(agg_probs.items(), key=lambda kv: kv[1])[0]
                    onnx_pred = {
                        "predicted_health_class": best_cls,
                        "predicted_health_display_name": BEEHEALTH_DISPLAY_NAMES.get(best_cls, best_cls),
                        "confidence": round(float(agg_probs[best_cls]), 4),
                        "health_probabilities": agg_probs,
                        "recommended_action": BEEHEALTH_FIELD_ACTIONS.get(best_cls, "Inspect colony frames physically."),
                    }
            else:
                onnx_pred = ImageAnalysisService._classify_beehealth_onnx(image_rgb)

        # Zero-fabrication guarantee (FIX-01 / P0-R1): NEVER invoke Rust pixel-blind
        # classify_health() / aggregate_diseases() which fabricated Varroa/DWV/Nosema alerts.
        disease_indicators: List[Dict[str, Any]] = []
        varroa_dets = [d for d in detections if _is_varroa_detection(d)]
        bee_only_count = sum(1 for d in detections if _is_bee_detection(d))
        varroa_count = len(varroa_dets)
        varroa_rate_pct = round((varroa_count / float(bee_only_count)) * 100.0, 2) if bee_only_count > 0 else 0.0

        if varroa_count > 0:
            disease_indicators.append({
                "disease": "Varroa destructor (Visible Mites)",
                "probability": round(max(float(d.get("confidence", 0.5)) for d in varroa_dets), 3),
                "affected_bees": [int(d.get("id", 0)) for d in varroa_dets],
                "severity": "Critical" if (varroa_rate_pct >= 3.0 or varroa_count >= 3) else "Medium",
            })

        health_score = 100 if (bee_only_count > 0 and varroa_count == 0) else (max(25, 88 - varroa_count * 12) if varroa_count > 0 else 0)
        health_status = (
            "Critical" if (varroa_count > 0 and (varroa_rate_pct >= 3.0 or varroa_count >= 3))
            else ("Warning" if varroa_count > 0 else ("Healthy" if bee_only_count > 0 else "Unknown"))
        )
        recommendations = [
            "Use Photo Triage (Ceba Vision) for COLOSS BEEBOOK clinical brood/pest assessment, or configure ML_API_URL / deploy beehealth_v2.onnx for EfficientNetV2 6-class screening.",
            "Always confirm visual Varroa or brood alerts with a 300-bee alcohol/sugar-roll wash (action threshold >=2-3% phoretic mites; Rosenkranz et al. 2010).",
        ]

        predicted_health_class: Optional[str] = None
        predicted_health_display_name: Optional[str] = None
        health_probabilities: Optional[Dict[str, float]] = None
        model_version = ImageAnalysisService.MODEL_VERSION

        if onnx_pred is not None:
            predicted_health_class = onnx_pred["predicted_health_class"]
            predicted_health_display_name = onnx_pred["predicted_health_display_name"]
            health_probabilities = onnx_pred["health_probabilities"]
            model_version = "beehealth-v3.0-onnx"
            healthy_prob = float(health_probabilities.get("healthy", 0.0))
            health_score = int(round(max(0.0, min(100.0, healthy_prob * 100.0))))
            if predicted_health_class == "healthy":
                health_status = "Healthy" if varroa_count == 0 else health_status
                if varroa_count == 0:
                    disease_indicators = []
            elif predicted_health_class in ("varroa_small_hive_beetles", "hive_being_robbed", "missing_queen"):
                health_status = "Critical"
            else:
                health_status = "Warning"
            if predicted_health_class != "healthy":
                disease_indicators = [
                    {
                        "disease": predicted_health_display_name or predicted_health_class,
                        "probability": float(onnx_pred["confidence"]),
                        "affected_bees": [],
                        "severity": "Critical" if health_status == "Critical" else "Medium",
                    }
                ] + [
                    d for d in disease_indicators
                    if str(d.get("disease", "")).lower() != str(predicted_health_display_name or "").lower()
                ]
            recommendations = ImageAnalysisService._enrich_scientific_recommendations(
                health_status,
                disease_indicators,
                [onnx_pred["recommended_action"]],
            )
        
        scientific_metrics = _compute_scientific_metrics(detections, health_probabilities, optical_quality)
        processing_time = int((time.time() - start_time) * 1000)
        if onnx_pred is not None:
            overall_confidence = round(float(onnx_pred["confidence"]), 2)
        else:
            overall_confidence = round(sum(d.get("confidence", 0) for d in detections) / len(detections), 2) if detections else 0.0
        
        return {
            "bee_count": bee_only_count,
            "health_score": health_score,
            "health_status": health_status,
            "overall_confidence": overall_confidence,
            "detections": detections,
            "disease_indicators": disease_indicators,
            "recommendations": recommendations,
            "predicted_health_class": predicted_health_class,
            "predicted_health_display_name": predicted_health_display_name,
            "health_probabilities": health_probabilities,
            "limitations_disclosure": BEEHEALTH_LIMITATIONS_DISCLOSURE,
            "varroa_count": varroa_count,
            "varroa_rate_pct": varroa_rate_pct,
            "optical_quality": optical_quality,
            "scientific_metrics": scientific_metrics,
            "image_width": width,
            "image_height": height,
            "processing_time_ms": processing_time,
            "model_version": model_version,
        }
    
    @staticmethod
    async def _detect_bees(image: Image.Image, confidence_threshold: float, overlap_threshold: float) -> List[Dict[str, Any]]:
        # YOLO path if custom apicultural weights are available
        if YOLO_AVAILABLE:
            model = ImageAnalysisService._get_detector()
            if model:
                try:
                    results = model.predict(source=np.array(image), conf=confidence_threshold, iou=overlap_threshold, verbose=False)
                    model_names = getattr(model, "names", {}) or {}
                    detections = []
                    for res in results:
                        res_names = getattr(res, "names", None) or model_names
                        if res.boxes:
                            for _i, box in enumerate(res.boxes):
                                x1, y1, x2, y2 = box.xyxy[0].tolist()
                                cls_id = int(box.cls[0]) if box.cls is not None else -1
                                raw_name = (
                                    res_names.get(cls_id)
                                    if isinstance(res_names, dict)
                                    else (res_names[cls_id] if isinstance(res_names, list) and 0 <= cls_id < len(res_names) else None)
                                )
                                label = str(raw_name or f"class_{cls_id}").strip()
                                detections.append({
                                    "id": len(detections) + 1,
                                    "label": label,
                                    "confidence": round(float(box.conf[0]), 2),
                                    "bbox": {"x": int(x1), "y": int(y1), "width": int(x2 - x1), "height": int(y2 - y1)},
                                })
                    if detections:
                        return detections[:100]
                except Exception as exc:
                    logger.warning("Local YOLO detection failed: %s", exc)
        
        # Zero guesswork: never fabricate simulated bee detections when custom YOLO is unavailable
        return []
    
    @staticmethod
    def _enrich_scientific_recommendations(
        health_status: str,
        disease_indicators: List[Dict[str, Any]],
        base_recommendations: List[str],
    ) -> List[str]:
        """Append peer-reviewed COLOSS BEEBOOK / WOAH confirmatory protocols & quantitative thresholds."""
        out: List[str] = list(base_recommendations or [])
        names = " ".join(str(d.get("disease") or "").lower() for d in (disease_indicators or []))

        if "varroa" in names or "mite" in names:
            out.append(
                "Confirmatory test (COLOSS BEEBOOK): Run a 300-bee alcohol or powdered-sugar roll wash; "
                "intervene if phoretic load >= 2-3% (Rosenkranz et al. 2010). Use honey-flow-safe organic IPM "
                "(oxalic/formic acid or thymol outside active supering; never synthetic acaricides during nectar flow)."
            )
        if "dwv" in names or "wing" in names:
            out.append(
                "Deformed Wing Virus (DWV) is tightly vectored by Varroa destructor — immediately quantify mite load "
                "on central brood frames and inspect emerging pupae for capped-cell mite reproduction."
            )
        if "foulbrood" in names or "afb" in names or "efb" in names:
            out.append(
                "Foulbrood screening (Genersch 2010; WOAH Terrestrial Manual): Perform the matchstick ropiness test "
                "(>2 cm brown ropy thread indicates AFB). Quarantine hive tools immediately and isolate suspected frames "
                "to prevent robbing-driven spore spread across the apiary."
            )
        if "nosema" in names:
            out.append(
                "Nosema screening: Visual signs alone cannot confirm Nosema apis/ceranae — verify via midgut spore "
                "microscopy (COLOSS BEEBOOK), ensure dry sunny hive placement, clean water, and fresh comb rotation."
            )
        if not out:
            out.append(
                "No acute visual pathology flagged. Maintain routine 14-day COLOSS BEEBOOK brood pattern and entrance checks."
            )
        return out

    @staticmethod
    async def generate_annotated_image(image_bytes: bytes, detections: List[Dict[str, Any]]) -> Optional[bytes]:
        try:
            image = Image.open(io.BytesIO(image_bytes))
            image = ImageOps.exif_transpose(image)
            image_rgb = image.convert("RGB")
            draw = ImageDraw.Draw(image_rgb)
            colors = {"Healthy": (0, 255, 0), "Varroa": (255, 0, 0), "DWV": (255, 165, 0), "Nosema": (255, 255, 0), "Unknown": (128, 128, 128)}
            for d in detections:
                b = d.get("bbox", {})
                x, y, w, h = b.get("x", 0), b.get("y", 0), b.get("width", 50), b.get("height", 50)
                color = colors.get(d.get("health", "Unknown"), (128, 128, 128))
                draw.rectangle([x, y, x + w, y + h], outline=color, width=2)
            out = io.BytesIO()
            image_rgb.save(out, format="JPEG", quality=85)
            return out.getvalue()
        except Exception:
            return None
