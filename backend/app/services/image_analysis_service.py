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
import os
import time
import httpx
import numpy as np
from PIL import Image, ImageDraw

from app.core.config import settings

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
    _engine = _RustEngine() if RUST_ENGINE_AVAILABLE else None
    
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
                "Use Photo Triage (Ceba Vision) for COLOSS BEEBOOK clinical brood/pest assessment, or configure ML_API_URL for YOLOv8 + EfficientNetV2 detection.",
                "Always confirm visual Varroa or brood alerts with a 300-bee alcohol/sugar-roll wash (action threshold >=2-3% phoretic mites; Rosenkranz et al. 2010).",
            ]
        
        processing_time = int((time.time() - start_time) * 1000)
        overall_confidence = round(sum(d.get("confidence", 0) for d in detections) / len(detections), 2) if detections else 0.0
        
        return {
            "bee_count": len(detections),
            "health_score": health_score,
            "health_status": health_status,
            "overall_confidence": overall_confidence,
            "detections": detections,
            "disease_indicators": disease_indicators,
            "recommendations": recommendations,
            "image_width": width,
            "image_height": height,
            "processing_time_ms": processing_time,
            "model_version": ImageAnalysisService.MODEL_VERSION,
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
