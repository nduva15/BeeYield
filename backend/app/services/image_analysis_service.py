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
import os
from pathlib import Path
import time
import httpx
import numpy as np
from PIL import Image, ImageDraw

from app.core.config import settings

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
        """Run deterministic 4-view TTA inference with BeeHealthAI v2.0 ONNX classifier."""
        session = cls._get_beehealth_onnx_session()
        if session is None:
            return None

        image_size = int(cls._onnx_meta.get("image_size", 224))
        classes = list(cls._onnx_meta.get("classes", BEEHEALTH_CLASSES))
        base = image_rgb.resize((image_size, image_size), Image.Resampling.BILINEAR)
        views = [
            base,
            base.transpose(Image.Transpose.FLIP_LEFT_RIGHT),
            base.transpose(Image.Transpose.FLIP_TOP_BOTTOM),
            base.transpose(Image.Transpose.ROTATE_90),
        ]
        tensors = []
        for view in views:
            arr = np.asarray(view, dtype=np.float32) / 255.0
            norm = (arr - _IMAGENET_MEAN) / _IMAGENET_STD
            tensors.append(np.transpose(norm, (2, 0, 1)).astype(np.float32))
        batch = np.stack(tensors, axis=0)

        try:
            input_name = session.get_inputs()[0].name
            logits = session.run(None, {input_name: batch})[0]
            shifted = logits - np.max(logits, axis=1, keepdims=True)
            exps = np.exp(shifted)
            probs = (exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)).mean(axis=0)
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
            }
        except Exception:
            return None
    
    @classmethod
    def _get_detector(cls):
        if not YOLO_AVAILABLE:
            return None
        if cls._detector_model is None:
            weights_path = os.getenv("BEE_DETECTOR_WEIGHTS", "yolov8n.pt")
            try:
                cls._detector_model = YOLO(weights_path)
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
            image_rgb = image.convert("RGB")
            width, height = image.size
        except Exception as e:
            return {"error": f"Invalid image: {str(e)}", "bee_count": 0, "processing_time_ms": 0}

        # 0) Delegate to dedicated ML Vision FastAPI service when configured
        ml_result = await ImageAnalysisService._analyze_via_ml_api(
            image_bytes=image_bytes,
            hive_id=hive_id,
            apiary_id=apiary_id,
            confidence_threshold=confidence_threshold,
            overlap_threshold=overlap_threshold,
            analysis_type=analysis_type,
            width=width,
            height=height,
        )
        if ml_result is not None:
            return ml_result
        
        # 1) Detection (YOLO if present, otherwise Rust simulation)
        detections = await ImageAnalysisService._detect_bees(image_rgb, confidence_threshold, overlap_threshold)

        # 1b) Optional in-process BeeHealthAI v2.0 6-class ONNX classifier (4-view TTA)
        onnx_pred = ImageAnalysisService._classify_beehealth_onnx(image_rgb)
        
        if ImageAnalysisService._engine is not None:
            # 2) Health classification (Rust)
            if analysis_type in ["full", "health_only"] and detections:
                detections = ImageAnalysisService._engine.classify_health(detections)
            
            # 3) Aggregate diseases (Rust)
            disease_indicators = ImageAnalysisService._engine.aggregate_diseases(detections)
            disease_indicators.sort(key=lambda x: x["probability"], reverse=True)
            
            # 4) Health score (Rust)
            health_score, health_status = ImageAnalysisService._engine.calculate_health_score(len(detections), disease_indicators)
            
            # 5) Recommendations (Rust + evidence-graded COLOSS BEEBOOK / IPM enrichment)
            recommendations = ImageAnalysisService._engine.generate_recommendations(health_status, disease_indicators, len(detections))
            recommendations = ImageAnalysisService._enrich_scientific_recommendations(health_status, disease_indicators, recommendations)
        else:
            disease_indicators = []
            health_score = 100 if detections else 0
            health_status = "Healthy" if detections else "Unknown"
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
            model_version = "beehealth-v2.0-onnx"
            healthy_prob = float(health_probabilities.get("healthy", 0.0))
            health_score = int(round(max(0.0, min(100.0, healthy_prob * 100.0))))
            if predicted_health_class == "healthy":
                health_status = "Healthy"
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
        
        processing_time = int((time.time() - start_time) * 1000)
        if onnx_pred is not None:
            overall_confidence = round(float(onnx_pred["confidence"]), 2)
        else:
            overall_confidence = round(sum(d.get("confidence", 0) for d in detections) / len(detections), 2) if detections else 0.0
        
        return {
            "bee_count": len(detections),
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
            "image_width": width,
            "image_height": height,
            "processing_time_ms": processing_time,
            "model_version": model_version,
        }
    
    @staticmethod
    async def _detect_bees(image: Image.Image, confidence_threshold: float, overlap_threshold: float) -> List[Dict[str, Any]]:
        width, height = image.size
        
        # YOLO path if available
        if YOLO_AVAILABLE:
            model = ImageAnalysisService._get_detector()
            if model:
                try:
                    results = model.predict(source=np.array(image), conf=confidence_threshold, iou=overlap_threshold, verbose=False)
                    detections = []
                    for res in results:
                        if res.boxes:
                            for i, box in enumerate(res.boxes):
                                x1, y1, x2, y2 = box.xyxy[0].tolist()
                                detections.append({
                                    "id": i + 1,
                                    "label": "Bee",
                                    "confidence": round(float(box.conf[0]), 2),
                                    "bbox": {"x": int(x1), "y": int(y1), "width": int(x2 - x1), "height": int(y2 - y1)},
                                })
                    if detections:
                        return detections[:100]
                except Exception:
                    pass
        
        if ImageAnalysisService._engine is None:
            return []

        # Rust simulation path
        img_array = np.array(image)
        brightness = np.mean(img_array)
        contrast = np.std(img_array)
        yellow_mask = (img_array[:, :, 0] > 150) & (img_array[:, :, 1] > 100) & (img_array[:, :, 2] < 100)
        yellow_ratio = np.sum(yellow_mask) / (width * height)
        
        return ImageAnalysisService._engine.simulate_detections(
            width, height, brightness, contrast, yellow_ratio, confidence_threshold
        )
    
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
