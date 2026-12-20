"""
Vercel-native BeeYield BeeHealthAI v2.0 Image Analysis & Model Status Endpoints.

Provides:
  - GET  /api/v1/image/model-status    (and /api/image/model-status)
  - GET  /api/v1/image/models/status   (and /api/image/models/status)
  - GET  /api/v1/image/analyses        (and /api/image/analyses)
  - POST /api/v1/image/analyze         (and /api/image/analyze)
  - POST /api/v1/image/classify-crop   (and /api/image/classify-crop)
  - POST /api/v1/image/explain-crop    (and /api/image/explain-crop)
  - POST /api/v1/image/track-sequence  (and /api/image/track-sequence)

Eliminates 405 Method Not Allowed in Vercel serverless deployments where the
wildcard `@app.options("/{path:path}")` handler would otherwise intercept POST
requests to unregistered `/api/v1/image/*` routes.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
from email.parser import BytesParser
from email.policy import default as email_default_policy
import json
import logging
import os
from pathlib import Path
import re
import time
from typing import Any, Dict, List, Optional, Tuple
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._security_guards import check_rate_limit, require_beeyield_user, require_verified_user, strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import check_rate_limit, require_beeyield_user, require_verified_user, strict_cors_headers  # type: ignore

try:
    from api._action_playbook import build_vision_playbook  # type: ignore
except ImportError:
    from _action_playbook import build_vision_playbook  # type: ignore

_ORIG_REQUIRE_VERIFIED_USER = require_verified_user


async def _require_beeyield_image_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    if require_verified_user is not _ORIG_REQUIRE_VERIFIED_USER:
        return await require_verified_user(request)
    return await require_beeyield_user(request)

logger = logging.getLogger("beeyield.image_edge")

IMAGE_EDGE_CORS_HEADERS: Dict[str, str] = strict_cors_headers(None)

BEEHEALTH_TAXONOMY: List[Dict[str, str]] = [
    {
        "key": "healthy",
        "display_name": "Healthy",
        "field_action": "Colony sample appears morphologically healthy. Continue standard 7-14 day frame checks.",
    },
    {
        "key": "varroa_small_hive_beetles",
        "display_name": "Varroa / Small Hive Beetles",
        "field_action": "Perform an immediate 300-bee alcohol/sugar wash to quantify Varroa load and inspect bottom board for small hive beetles.",
    },
    {
        "key": "ant_problems",
        "display_name": "Ant Problems",
        "field_action": "Inspect hive stand legs, grease/oil barriers, and clear vegetation bridges allowing ant intrusion.",
    },
    {
        "key": "few_varroa_hive_beetles",
        "display_name": "Few Varroa / Hive Beetles",
        "field_action": "Conduct a quantitative mite wash and inspect brood cappings early before mite populations expand.",
    },
    {
        "key": "hive_being_robbed",
        "display_name": "Hive Being Robbed",
        "field_action": "Reduce the hive entrance immediately, eliminate exposed syrup/comb, and check colony strength.",
    },
    {
        "key": "missing_queen",
        "display_name": "Missing Queen",
        "field_action": "Inspect central brood frames for day-old upright eggs and emergency queen cells to confirm queen status.",
    },
]

TAXONOMY_BY_KEY: Dict[str, Dict[str, str]] = {item["key"]: item for item in BEEHEALTH_TAXONOMY}

LIMITATIONS_DISCLOSURE = (
    "Scientific Limitations Disclosure: High stratified cross-validation accuracy on the public "
    "BeeImage dataset (controlled photography) does NOT guarantee equivalent field performance "
    "across East African Apis mellifera scutellata colonies, varied lighting, or mobile motion blur "
    "without local external validation and fine-tuning. Outputs are screening advisories and do not "
    "replace physical brood inspection, mite washes, or veterinary apicultural diagnosis."
)

CLINICAL_GOVERNANCE_DISCLOSURE = (
    "Clinical Governance Disclosure: BeeVision (BV-DET-v3.0) and Edge Sound (BS-ACOUSTIC-v5.0) are "
    "non-invasive early screening systems and do not replace confirmatory physical diagnostics: "
    "perform a 300-bee alcohol/soap wash for Varroa treatment thresholds (<2% acceptable, 2-3% caution, "
    ">3% colony loss risk), matchstick ropiness / microscopy for AFB/EFB, and refractometer (<18.5% "
    "moisture) testing prior to harvest."
)

MULTILABEL_PATHOLOGY_CLASSES: List[str] = [
    "varroa_visible",
    "dwv_visible",
    "small_hive_beetle",
    "ant_intrusion",
    "wax_moth",
    "robbing_behavior",
    "brood_anomaly",
    "heat_bearding",
]

_RECENT_ANALYSES: List[Dict[str, Any]] = []
_KENYA_90_MODEL_CACHE: Optional[Dict[str, Any]] = None
_BEEHEALTH_6CLASS_MODEL_CACHE: Optional[Dict[str, Any]] = None
_ROBOFLOW_DISTILL_MODEL_CACHE: Optional[Dict[str, Any]] = None


def _load_roboflow_distill_model() -> Optional[Dict[str, Any]]:
    """Load the Roboflow Teacher-Student distilled Kenyan bee detector weights (70 KB JSON)."""
    global _ROBOFLOW_DISTILL_MODEL_CACHE
    if _ROBOFLOW_DISTILL_MODEL_CACHE is not None:
        return _ROBOFLOW_DISTILL_MODEL_CACHE
    model_path = Path(__file__).resolve().parent / "_roboflow_kenya_distill_model.json"
    if not model_path.exists():
        return None
    try:
        data = json.loads(model_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("bee_crops_trained"):
            _ROBOFLOW_DISTILL_MODEL_CACHE = data
            return data
    except Exception as exc:
        logger.warning("Could not load Roboflow distilled model %s: %s", model_path, exc)
    return None


def _load_beehealth_6class_model() -> Optional[Dict[str, Any]]:
    """Load the trained 5,172-image 6-class BeeHealthAI MLP weights (169 KB JSON)."""
    global _BEEHEALTH_6CLASS_MODEL_CACHE
    if _BEEHEALTH_6CLASS_MODEL_CACHE is not None:
        return _BEEHEALTH_6CLASS_MODEL_CACHE
    model_path = Path(__file__).resolve().parent / "_beehealth_6class_model.json"
    if not model_path.exists():
        return None
    try:
        data = json.loads(model_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("layers") and data.get("classes"):
            _BEEHEALTH_6CLASS_MODEL_CACHE = data
            return data
    except Exception as exc:
        logger.warning("Could not load 6-class BeeHealthAI model %s: %s", model_path, exc)
    return None


def _load_kenya_90_model() -> Optional[Dict[str, Any]]:
    """Load the trained 90-image local Kenyan Apis mellifera scutellata domain calibration model."""
    global _KENYA_90_MODEL_CACHE
    if _KENYA_90_MODEL_CACHE is not None:
        return _KENYA_90_MODEL_CACHE
    model_path = Path(__file__).resolve().parent / "_kenya_bees_90_model.json"
    if not model_path.exists():
        return None
    try:
        data = json.loads(model_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("images_trained"):
            _KENYA_90_MODEL_CACHE = data
            return data
    except Exception as exc:
        logger.warning("Could not load Kenyan 90-image model %s: %s", model_path, exc)
    return None


def _parse_multipart_without_deps(
    content_type: str,
    body: bytes,
) -> Tuple[Dict[str, str], List[Tuple[str, str, str, bytes]]]:
    """Parse multipart/form-data using Python stdlib so Vercel works even without python-multipart."""
    fields: Dict[str, str] = {}
    files: List[Tuple[str, str, str, bytes]] = []

    if not body:
        return fields, files

    if "multipart/form-data" not in (content_type or "").lower():
        return fields, files

    raw_msg = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1") + body
    msg = BytesParser(policy=email_default_policy).parsebytes(raw_msg)
    if not msg.is_multipart():
        return fields, files

    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition") or ""
        filename = part.get_filename()
        payload = part.get_payload(decode=True) or b""
        if filename is not None:
            mime = part.get_content_type() or "application/octet-stream"
            files.append((name, filename, mime, payload))
        elif name:
            fields[name] = payload.decode("utf-8", errors="replace").strip()

    return fields, files


def _extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None


def _load_beehealth_status() -> Dict[str, Any]:
    repo_root = Path(__file__).resolve().parent.parent
    env_override = (os.environ.get("BEEHEALTH_ONNX_PATH") or "").strip()
    candidates: List[Path] = []
    if env_override:
        candidates.append(Path(env_override))
    candidates.extend([
        repo_root / "backend" / "brain" / "beehealth_v2.onnx",
        repo_root / "ml" / "beehealth_ai" / "artifacts" / "beehealth_v2.onnx",
        repo_root / "public" / "models" / "beehealth_v2.onnx",
    ])

    deployed_path: Optional[Path] = next((p for p in candidates if p.exists() and p.is_file()), None)
    verified_cv_metrics: Optional[Dict[str, Any]] = None
    backbone: Optional[str] = None
    tta_views: int = 4

    if deployed_path is not None:
        for meta_candidate in (
            deployed_path.with_suffix(".meta.json"),
            deployed_path.parent / "cv_summary.json",
        ):
            if meta_candidate.exists():
                try:
                    data = json.loads(meta_candidate.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        backbone = data.get("backbone") or backbone
                        verified_cv_metrics = data.get("cv_metrics") or data.get("overall_oof") or {
                            k: v
                            for k, v in data.items()
                            if k
                            in {
                                "accuracy",
                                "weighted_f1",
                                "macro_f1",
                                "min_class_f1",
                                "ece_10bin",
                                "best_fold_weighted_f1",
                                "cpu_latency_ms",
                                "max_abs_diff_vs_pytorch",
                            }
                            and v is not None
                        } or None
                        break
                except Exception as exc:
                    logger.warning("Could not parse BeeHealthAI metadata %s: %s", meta_candidate, exc)

    kenya_model = _load_kenya_90_model()
    mlp_model = _load_beehealth_6class_model()
    rf_distill = _load_roboflow_distill_model()
    if mlp_model and verified_cv_metrics is None:
        verified_cv_metrics = mlp_model.get("cv_metrics")
    if mlp_model and not backbone:
        backbone = f"{mlp_model.get('model_version')} (112d->128->64->6)"
    kenya_summary = (
        {
            "model_version": kenya_model.get("model_version"),
            "trained_at": kenya_model.get("trained_at"),
            "dataset_name": kenya_model.get("dataset_name"),
            "images_trained": kenya_model.get("images_trained"),
            "unique_source_frames": kenya_model.get("unique_source_frames"),
            "feature_dims": kenya_model.get("feature_dims"),
            "cv_folds": kenya_model.get("cv_folds"),
            "cv_in_domain_recall": kenya_model.get("cv_in_domain_recall"),
            "cluster_silhouette_score": kenya_model.get("cluster_silhouette_score"),
            "calibration_stats": kenya_model.get("calibration_stats"),
            "clusters": [
                {
                    "cluster_id": c.get("cluster_id"),
                    "name": c.get("name"),
                    "sample_count": c.get("sample_count"),
                    "avg_bee_amber_pct": c.get("avg_bee_amber_pct"),
                    "avg_dark_wax_pct": c.get("avg_dark_wax_pct"),
                }
                for c in (kenya_model.get("clusters") or [])
            ],
        }
        if kenya_model
        else None
    )

    return {
        "system": "BeeHealthAI",
        "package_version": "2.2.0",
        "dataset_foundation": (
            f"BeeImage (Jenny Yang, 2018 — {mlp_model.get('images_trained', 5172):,} trained) + "
            f"Local Kenyan Apis mellifera scutellata ({kenya_model.get('images_trained')} trained)"
            if kenya_model and mlp_model
            else (
                f"BeeImage (Jenny Yang, 2018) + Local Kenyan Apis mellifera scutellata ({kenya_model.get('images_trained')} images)"
                if kenya_model
                else "BeeImage (Jenny Yang, 2018)"
            )
        ),
        "onnx_deployed": deployed_path is not None,
        "onnx_filename": deployed_path.name if deployed_path is not None else None,
        "mlp_metadata_present": bool(mlp_model),
        "backbone": backbone,
        "tta_views": tta_views,
        "ml_api_configured": bool((os.environ.get("ML_API_URL") or "").strip()),
        "roboflow_configured": bool((os.environ.get("ROBOFLOW_API_KEY") or "").strip()),
        "roboflow_workflow_configured": bool(
            (os.environ.get("ROBOFLOW_API_KEY") or "").strip()
            and (os.environ.get("ROBOFLOW_WORKSPACE") or "").strip()
            and (os.environ.get("ROBOFLOW_WORKFLOW_ID") or "").strip()
        ),
        "roboflow_model_id": (os.environ.get("ROBOFLOW_MODEL_ID") or "honey-bee-detection-model-zgjnb/2").strip(),
        "roboflow_varroa_model_id": (os.environ.get("ROBOFLOW_VARROA_MODEL_ID") or "varroa-mite-detec/5").strip(),
        "roboflow_models": list(
            dict.fromkeys(
                [
                    (os.environ.get("ROBOFLOW_MODEL_ID") or "honey-bee-detection-model-zgjnb/2").strip(),
                    (os.environ.get("ROBOFLOW_FALLBACK_MODEL_ID") or "honey_bees_dataset/5").strip(),
                    (os.environ.get("ROBOFLOW_VARROA_MODEL_ID") or "varroa-mite-detec/5").strip(),
                ]
            )
        ),
        "roboflow_segmentation_workflow": (
            os.environ.get("ROBOFLOW_VARROA_WORKFLOW_PATH")
            or "timothy-mathuva/workflows/general-segmentation-api"
        ).strip(),
        "verified_cv_metrics": verified_cv_metrics,
        "beehealth_6class_training": (
            {
                "model_version": mlp_model.get("model_version"),
                "trained_at": mlp_model.get("trained_at"),
                "dataset": mlp_model.get("dataset"),
                "images_trained": mlp_model.get("images_trained"),
                "feature_dims": mlp_model.get("feature_dims"),
                "temperature": mlp_model.get("temperature"),
                "cv_metrics": mlp_model.get("cv_metrics"),
            }
            if mlp_model
            else None
        ),
        "kenya_local_training": kenya_summary,
        "roboflow_kenya_distill": (
            {
                "model_version": rf_distill.get("model_version"),
                "trained_at": rf_distill.get("trained_at"),
                "classes": rf_distill.get("classes"),
                "teacher_models": rf_distill.get("teacher_models"),
                "source_datasets": rf_distill.get("source_datasets"),
                "roboflow_workspace_images_streamed": rf_distill.get("roboflow_workspace_images_streamed"),
                "bee_crops_trained": rf_distill.get("bee_crops_trained"),
                "varroa_crops_trained": rf_distill.get("varroa_crops_trained"),
                "background_crops_trained": rf_distill.get("background_crops_trained"),
                "teacher_class_counts": rf_distill.get("teacher_class_counts"),
                "cv_metrics": rf_distill.get("cv_metrics"),
            }
            if rf_distill
            else None
        ),
        "prd_targets": {
            "weighted_f1": 0.97,
            "accuracy": 0.98,
            "min_class_f1": 0.85,
            "yolo_varroa_map50": 0.90,
            "gpu_latency_ms": 200,
            "cpu_latency_ms": 1000,
        },
        "taxonomy": BEEHEALTH_TAXONOMY,
        "multilabel_v3_classes": MULTILABEL_PATHOLOGY_CLASSES,
        "limitations_disclosure": LIMITATIONS_DISCLOSURE,
        "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }


async def _proxy_to_ml_api(
    path: str,
    method: str,
    fields: Optional[Dict[str, str]] = None,
    files: Optional[List[Tuple[str, str, str, bytes]]] = None,
    timeout: float = 45.0,
) -> Optional[Dict[str, Any]]:
    ml_base = (os.environ.get("ML_API_URL") or "").strip().rstrip("/")
    if not ml_base:
        return None
    url = f"{ml_base}{path}"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            if method == "GET":
                resp = await client.get(url)
            else:
                multipart_files = [
                    (field_name, (filename, data, mime))
                    for (field_name, filename, mime, data) in (files or [])
                ]
                resp = await client.post(url, data=fields or {}, files=multipart_files or None)
            if resp.status_code < 400:
                return resp.json()
            logger.warning("ML_API_URL %s returned %s: %s", url, resp.status_code, resp.text[:300])
    except Exception as exc:
        logger.warning("ML_API_URL proxy failed for %s: %s", url, exc)
    return None


def _get_gemini_keys() -> List[str]:
    keys: List[str] = []
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_FALLBACK_API_KEY"):
        val = (os.environ.get(var) or "").strip()
        if val and val not in keys:
            keys.append(val)
    return keys


def _has_anthropic_key() -> bool:
    api_key = (os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    return bool(api_key) and "REPLACE" not in api_key.upper()


def _get_gemini_vision_models() -> List[str]:
    """Resolve Gemini Vision models, preserving configured gemini-2.5/2.0/1.5 env vars."""
    candidates: List[str] = []
    for var in ("GEMINI_VISION_MODEL", "GEMINI_MODEL"):
        val = (os.environ.get(var) or "").strip()
        if val and val not in candidates:
            candidates.append(val)
    for fallback in (
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-flash-latest",
    ):
        if fallback not in candidates:
            candidates.append(fallback)
    return candidates


async def _analyze_with_anthropic_vision(
    image_bytes: bytes,
    safe_mime: str,
    prompt: str,
) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[str]]:
    api_key = (os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    if not api_key or "REPLACE" in api_key.upper():
        return None, None, None
    img_b64 = base64.b64encode(image_bytes).decode("ascii")
    env_model = (os.environ.get("ANTHROPIC_MODEL") or "").strip()
    models = [m for m in (env_model, "claude-sonnet-4-20250514", "claude-3-5-sonnet-latest") if m]
    last_err: Optional[str] = None
    async with httpx.AsyncClient(timeout=25.0) as client:
        for model in models:
            try:
                resp = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": model,
                        "max_tokens": 1400,
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "image", "source": {"type": "base64", "media_type": safe_mime, "data": img_b64}},
                                    {"type": "text", "text": prompt},
                                ],
                            }
                        ],
                    },
                )
                if resp.status_code != 200:
                    last_err = f"Anthropic Vision ({model}) HTTP {resp.status_code}"
                    logger.warning("%s: %s", last_err, resp.text[:240])
                    continue
                blocks = resp.json().get("content") or []
                text = "".join(str(b.get("text", "")) for b in blocks if isinstance(b, dict) and b.get("type") == "text")
                parsed = _extract_json_object(text)
                if isinstance(parsed, dict):
                    return parsed, model, None
                last_err = f"Anthropic Vision ({model}) returned unparseable JSON"
            except Exception as exc:
                last_err = f"Anthropic Vision ({model}) error: {exc}"
                logger.warning("%s", last_err)
    return None, None, last_err


async def _analyze_with_gemini_vision(
    image_bytes: bytes,
    mime_type: str,
    analysis_type: str = "full",
    caption: str = "",
) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[str]]:
    gemini_keys = _get_gemini_keys()
    has_anthropic = _has_anthropic_key()
    if not gemini_keys and not has_anthropic:
        return None, None, None

    models = _get_gemini_vision_models()
    img_b64 = base64.b64encode(image_bytes).decode("ascii")
    safe_mime = mime_type if mime_type in ("image/jpeg", "image/png", "image/webp") else "image/jpeg"

    kenya_model = _load_kenya_90_model()
    kenya_prior = (
        f"\nKENYAN FIELD DOMAIN CALIBRATION ({kenya_model.get('model_version')}):\n"
        f"{kenya_model.get('prompt_calibration_prior')}\n"
        if kenya_model and kenya_model.get("prompt_calibration_prior")
        else ""
    )
    caption_note = (
        f"\nFARMER CAPTION / FIELD NOTE: {caption.strip()[:300]}\n"
        if caption and caption.strip()
        else ""
    )

    prompt = (
        "You are BeeVision (BeeHealthAI v3.0), a senior apicultural veterinarian and precision-pollination scientist "
        "specializing in East African Apis mellifera scutellata, COLOSS BEEBOOK diagnostic standards, and zero-chemical IPM.\n"
        f"{kenya_prior}"
        f"{caption_note}"
        "Inspect this honey bee / hive / brood comb / entrance photo carefully and return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "bee_count": <int estimated visible bees, 0 if none>,\n'
        '  "predicted_health_class": <one of: "healthy", "varroa_small_hive_beetles", "ant_problems", '
        '"few_varroa_hive_beetles", "hive_being_robbed", "missing_queen">,\n'
        '  "health_status": <one of: "Healthy", "Warning", "Critical", "Unknown">,\n'
        '  "health_score": <int 0..100>,\n'
        '  "confidence": <float 0.0..1.0>,\n'
        '  "health_probabilities": {"healthy": <float>, "varroa_small_hive_beetles": <float>, '
        '"ant_problems": <float>, "few_varroa_hive_beetles": <float>, "hive_being_robbed": <float>, "missing_queen": <float>},\n'
        '  "disease_indicators": [{"disease": <str>, "probability": <float 0..1>, "affected_bees": [], '
        '"severity": <"Low"|"Medium"|"High"|"Critical">}],\n'
        '  "detections": [{"label": <e.g. "Healthy Bee"|"Pollen Bee"|"Varroa Mite"|"Small Hive Beetle"|"Deformed Wing"|"Ant"|"Queen Bee"|"Queen Cell"|"Brood Comb">, '
        '"health": <matching category string>, "confidence": <float 0.5..0.99>, "box_2d": [<int ymin 0..1000>, <int xmin 0..1000>, <int ymax 0..1000>, <int xmax 0..1000>]}],\n'
        '  "recommendations": [<5 to 7 specific, photo-grounded, quantitative beekeeping recommendations>]\n'
        "}\n"
        "STRICT RULES FOR `detections`:\n"
        "- Localize 6 to 24 clearly visible real targets (individual bees, mites/beetles/ants, queen/queen cells, or notable comb regions) using accurate [ymin, xmin, ymax, xmax] coordinates normalized to 0..1000.\n"
        "- Only return boxes for objects genuinely visible in this photo (empty list if not a bee/hive photo).\n"
        "STRICT RULES FOR `recommendations` (DO NOT VIOLATE):\n"
        "1. NEVER write generic filler like 'Monitor the colony regularly', 'Ensure adequate ventilation', or 'Maintain standard IPM practices'.\n"
        "2. Ground EVERY recommendation in what is specifically visible in THIS photo (e.g., wing integrity, thorax/abdomen mite check, "
        "pollen pellets, comb wax age, capped brood solidity %, sunken/perforated cappings, entrance crowding/bearding, SHB/ant presence, or photo focus/lighting).\n"
        "3. Structure the 5 to 7 items with clear tags and quantitative thresholds:\n"
        "   - [Visual Findings]: Describe the exact anatomical/comb cues observed in this image and what they indicate.\n"
        "   - [Varroa & IPM Protocol]: Give exact COLOSS BEEBOOK 300-bee alcohol/soap wash thresholds (<2% low, 2-3% caution, >3% treatment required) "
        "and honey-flow-safe organic options (oxalic acid dribble/vapor in broodless breaks, formic acid only <29C, zero synthetic acaricides during nectar flow).\n"
        "   - [Brood & Queen Check]: Specify what to verify on central frames (upright day-old eggs, >=85% solid capped brood vs <70% shotgun brood, pearly-white C-shaped larvae).\n"
        "   - [East African Biosecurity]: Tailor for A. m. scutellata absconding prevention (inspect early morning 06:30-09:00 or late afternoon <28C; "
        "never open brood nest in midday heat >30C; check used-oil/grease ant barriers on stand legs; keep shaded water floats within 30m; reduce entrance to 6-8 mm if robbing/SHB suspected).\n"
        "   - [Cross-Modal Verification]: Tell the farmer what to cross-check on BeeYield ApiSense (brood core 34.5-35.5C, Thermoregulation Index TI >= 0.85), "
        "Edge Sound (500-600 Hz swarm surge or 250-450 Hz queenless roar), and PLIP scale (WCRAW nectar gain vs dearth).\n"
        "   - [Next Inspection & Photo Tip]: State exact next check interval (e.g., 48h urgent vs 14-day routine) and one concrete macro capture tip (15-20 cm distance, indirect daylight, 30 deg angle to cut nectar glare).\n"
        f"Analysis mode requested: {analysis_type}. "
        "Probabilities must sum to ~1.0. If the image is unclear or not a bee/hive photo, set health_status to 'Unknown' "
        "and explain exactly why in [Visual Findings] plus how to retake the photo."
    )

    errors: List[str] = []
    deadline = time.perf_counter() + 18.0
    if gemini_keys:
        async with httpx.AsyncClient(timeout=12.0) as client:
            for gemini_key in gemini_keys:
                for gemini_model in models:
                    remaining = deadline - time.perf_counter()
                    if remaining <= 1.5:
                        errors.append("Gemini Vision retry time budget exhausted")
                        break
                    try:
                        gen_cfg: Dict[str, Any] = {
                            "temperature": 0.2,
                            "maxOutputTokens": 2048,
                            "responseMimeType": "application/json",
                        }
                        if gemini_model.startswith("gemini-2.5-flash"):
                            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
                        resp = await client.post(
                            f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model}:generateContent",
                            params={"key": gemini_key},
                            timeout=min(12.0, remaining),
                            json={
                                "contents": [
                                    {
                                        "parts": [
                                            {"text": prompt},
                                            {"inline_data": {"mime_type": safe_mime, "data": img_b64}},
                                        ]
                                    }
                                ],
                                "generationConfig": gen_cfg,
                            },
                        )
                        if resp.status_code != 200:
                            err = f"Gemini Vision ({gemini_model}) HTTP {resp.status_code}"
                            errors.append(err)
                            logger.warning("%s: %s", err, resp.text[:300])
                            continue

                        data = resp.json()
                        parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                        text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict) and not p.get("thought"))
                        parsed = _extract_json_object(text)
                        if isinstance(parsed, dict):
                            return parsed, gemini_model, None
                        err = f"Gemini Vision ({gemini_model}) unparseable JSON"
                        errors.append(err)
                        logger.warning("%s: %s", err, text[:200])
                    except Exception as exc:
                        logger.warning("Gemini Vision (%s) error: %s", gemini_model, exc)
                        errors.append(f"Gemini Vision ({gemini_model}) request failed")
                if (deadline - time.perf_counter()) <= 1.5:
                    break

    # Automatic fallback (or standalone path) to Anthropic Claude Vision if ANTHROPIC_API_KEY is configured
    ant_parsed, ant_model, ant_err = await _analyze_with_anthropic_vision(image_bytes, safe_mime, prompt)
    if isinstance(ant_parsed, dict):
        return ant_parsed, ant_model, None
    if ant_err:
        errors.append(ant_err)

    return None, None, "; ".join(errors[:3]) if errors else None


_ROBOFLOW_LABEL_MAP: Dict[str, str] = {
    "bee": "Healthy Bee",
    "honeybee": "Healthy Bee",
    "honey_bee": "Healthy Bee",
    "worker": "Healthy Bee",
    "worker_bee": "Healthy Bee",
    "drone": "Drone Bee",
    "drone_bee": "Drone Bee",
    "pollenbee": "Pollen Bee",
    "pollen_bee": "Pollen Bee",
    "queen": "Queen Bee",
    "queen_bee": "Queen Bee",
    "varroa": "Varroa Mite",
    "varroa mite": "Varroa Mite",
    "varroa_mite": "Varroa Mite",
    "varroa-mite": "Varroa Mite",
    "varroa_destructor": "Varroa Mite",
    "mite": "Varroa Mite",
}


def _extract_roboflow_predictions(payload: Any) -> List[Dict[str, Any]]:
    """Recursively collect Roboflow prediction dicts from either Serverless Workflow or direct detect JSON."""
    found: List[Dict[str, Any]] = []
    if isinstance(payload, dict):
        preds = payload.get("predictions")
        if isinstance(preds, list):
            for p in preds:
                if isinstance(p, dict) and "x" in p and "y" in p and "width" in p and "height" in p:
                    found.append(p)
        elif isinstance(preds, dict):
            found.extend(_extract_roboflow_predictions(preds))
        for k, v in payload.items():
            if k != "predictions" and isinstance(v, (dict, list)):
                found.extend(_extract_roboflow_predictions(v))
    elif isinstance(payload, list):
        for item in payload:
            if isinstance(item, (dict, list)):
                found.extend(_extract_roboflow_predictions(item))
    return found


def _convert_roboflow_predictions_to_detections(
    preds: List[Dict[str, Any]],
    image_size: Optional[Tuple[int, int]] = None,
) -> List[Dict[str, Any]]:
    """Convert Roboflow center-(x, y, width, height) predictions into BeeVision pixel bboxes."""
    img_w, img_h = image_size if image_size else (0, 0)
    out: List[Dict[str, Any]] = []
    for p in preds[:100]:
        try:
            cx = float(p["x"])
            cy = float(p["y"])
            pw = float(p["width"])
            ph = float(p["height"])
            conf = round(max(0.0, min(1.0, float(p.get("confidence", 0.75)))), 3)
        except Exception:
            continue
        if pw <= 1 or ph <= 1 or conf < 0.25:
            continue
        x0 = max(0, int(round(cx - pw / 2.0)))
        y0 = max(0, int(round(cy - ph / 2.0)))
        w_int = int(round(pw))
        h_int = int(round(ph))
        if img_w > 0:
            w_int = min(w_int, max(1, img_w - x0))
        if img_h > 0:
            h_int = min(h_int, max(1, img_h - y0))
        raw_cls = str(p.get("class") or p.get("label") or "bee").strip().lower()
        label = _ROBOFLOW_LABEL_MAP.get(raw_cls, raw_cls.replace("_", " ").title())
        out.append({
            "id": len(out) + 1,
            "label": label,
            "health": label,
            "confidence": conf,
            "health_confidence": conf,
            "bbox": {"x": x0, "y": y0, "width": w_int, "height": h_int},
            "source": "roboflow",
        })
    return out


def _extract_roboflow_annotated_image(payload: Any) -> Optional[str]:
    """Extract base64 annotated_image from Roboflow Serverless Workflow JSON as a data URL."""
    if isinstance(payload, dict):
        ann = payload.get("annotated_image")
        if isinstance(ann, dict) and isinstance(ann.get("value"), str) and ann["value"].strip():
            val = ann["value"].strip()
            if val.startswith("data:image/"):
                return val
            return f"data:image/jpeg;base64,{val}"
        if isinstance(ann, str) and len(ann.strip()) > 100:
            val = ann.strip()
            return val if val.startswith("data:image/") else f"data:image/jpeg;base64,{val}"
        for v in payload.values():
            if isinstance(v, (dict, list)):
                found = _extract_roboflow_annotated_image(v)
                if found:
                    return found
    elif isinstance(payload, list):
        for item in payload:
            if isinstance(item, (dict, list)):
                found = _extract_roboflow_annotated_image(item)
                if found:
                    return found
    return None


async def _detect_with_roboflow_serverless(
    image_bytes: bytes,
    image_size: Optional[Tuple[int, int]] = None,
    analysis_type: str = "full",
) -> Tuple[List[Dict[str, Any]], Optional[str], Optional[str], Optional[str]]:
    """
    Server-side Roboflow Inference proxy (keeps ROBOFLOW_API_KEY strictly secret on backend).
    Runs a 4-way parallel Serverless v1.5.0+ ensemble:
      1. varroa-mite-detec/5                                (Varroa destructor mite + bee detector)
      2. honey-bee-detection-model-zgjnb/2                  (caste: queen, drone, pollenbee, worker)
      3. honey_bees_dataset/5                               (dense honeybee counter)
      4. timothy-mathuva/workflows/general-segmentation-api (segmentation + annotated_image for "bee, varroa mite")
    Returns: (merged_detections, source_tag, annotated_image_data_url, last_error)
    """
    api_key = (os.environ.get("ROBOFLOW_API_KEY") or "").strip()
    if not api_key or "REPLACE" in api_key.upper():
        return [], None, None, None

    workspace = (os.environ.get("ROBOFLOW_WORKSPACE") or "").strip()
    workflow_id = (os.environ.get("ROBOFLOW_WORKFLOW_ID") or "").strip()
    primary_model_id = (os.environ.get("ROBOFLOW_MODEL_ID") or "honey-bee-detection-model-zgjnb/2").strip()
    fallback_model_id = (os.environ.get("ROBOFLOW_FALLBACK_MODEL_ID") or "honey_bees_dataset/5").strip()
    varroa_model_id = (os.environ.get("ROBOFLOW_VARROA_MODEL_ID") or "varroa-mite-detec/5").strip()
    varroa_workflow_path = (
        os.environ.get("ROBOFLOW_VARROA_WORKFLOW_PATH")
        or "timothy-mathuva/workflows/general-segmentation-api"
    ).strip().lstrip("/")
    classes_str = (os.environ.get("ROBOFLOW_CLASSES") or "bee, varroa mite").strip()
    img_b64 = base64.b64encode(image_bytes).decode("ascii")

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            model_ids = list(
                dict.fromkeys([m for m in (varroa_model_id, primary_model_id, fallback_model_id) if m])
            )
            import asyncio as _asyncio

            async def _call_one(mid: str) -> Tuple[str, List[Dict[str, Any]], Optional[str], Optional[str]]:
                url = f"https://serverless.roboflow.com/{mid}?confidence=20"
                resp = await client.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    content=img_b64,
                )
                if resp.status_code != 200:
                    err_msg = f"Roboflow ({mid}) HTTP {resp.status_code}"
                    logger.warning("%s: %s", err_msg, resp.text[:240])
                    return mid, [], None, err_msg
                preds = _extract_roboflow_predictions(resp.json())
                return mid, _convert_roboflow_predictions_to_detections(preds, image_size=image_size), None, None

            async def _call_workflow(
                wf_path: str, wf_classes: str
            ) -> Tuple[str, List[Dict[str, Any]], Optional[str], Optional[str]]:
                url = f"https://serverless.roboflow.com/{wf_path}"
                resp = await client.post(
                    url,
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {api_key}",
                    },
                    json={
                        "inputs": {
                            "image": {"type": "base64", "value": img_b64},
                            "classes": wf_classes,
                        }
                    },
                    timeout=18.0,
                )
                tag = f"workflow:{wf_path.split('/')[-1]}"
                if resp.status_code != 200:
                    err_msg = f"Roboflow ({tag}) HTTP {resp.status_code}"
                    logger.warning("%s: %s", err_msg, resp.text[:240])
                    return tag, [], None, err_msg
                payload = resp.json()
                preds = _extract_roboflow_predictions(payload)
                ann_url = _extract_roboflow_annotated_image(payload)
                return tag, _convert_roboflow_predictions_to_detections(preds, image_size=image_size), ann_url, None

            tasks = [_call_one(mid) for mid in model_ids]
            active_wf_path = f"{workspace}/workflows/{workflow_id}" if (workspace and workflow_id) else varroa_workflow_path
            if active_wf_path:
                tasks.append(_call_workflow(active_wf_path, classes_str))

            results = await _asyncio.gather(*tasks, return_exceptions=True)
            merged: List[Dict[str, Any]] = []
            used_models: List[str] = []
            annotated_image_url: Optional[str] = None
            last_err: Optional[str] = None

            def _box_iou(a: Dict[str, Any], b: Dict[str, Any]) -> float:
                ba, bb = a["bbox"], b["bbox"]
                ax1, ay1, ax2, ay2 = ba["x"], ba["y"], ba["x"] + ba["width"], ba["y"] + ba["height"]
                bx1, by1, bx2, by2 = bb["x"], bb["y"], bb["x"] + bb["width"], bb["y"] + bb["height"]
                ix1, iy1, ix2, iy2 = max(ax1, bx1), max(ay1, by1), min(ax2, bx2), min(ay2, by2)
                inter = max(0, ix2 - ix1) * max(0, iy2 - iy1)
                if inter <= 0:
                    return 0.0
                return inter / float(max(1, ba["width"] * ba["height"] + bb["width"] * bb["height"] - inter))

            for res in results:
                if isinstance(res, Exception):
                    last_err = str(res)
                    continue
                mid, dets, ann_url, err_msg = res
                if err_msg:
                    last_err = err_msg
                if ann_url and not annotated_image_url:
                    annotated_image_url = ann_url
                if dets:
                    used_models.append(mid)
                    for d in dets:
                        is_mite = d.get("label") == "Varroa Mite"
                        # Class-aware NMS: never let a bee box suppress a Varroa mite sitting on a bee!
                        if not any(
                            (ex.get("label") == "Varroa Mite") == is_mite and _box_iou(d, ex) > 0.45
                            for ex in merged
                        ):
                            d["id"] = len(merged) + 1
                            merged.append(d)

            if merged or annotated_image_url:
                return merged[:140], f"roboflow:{'+'.join(used_models) if used_models else 'workflow'}", annotated_image_url, None
            return [], None, None, last_err
    except Exception as exc:
        err = f"Roboflow inference error: {exc}"
        logger.warning("%s", err)
        return [], None, None, err


def _get_image_dimensions(image_bytes: bytes) -> Optional[Tuple[int, int]]:
    """EXIF-aware image dimension parser (Pillow with exif_transpose first, stdlib PNG/JPEG fallback)."""
    if not image_bytes or len(image_bytes) < 24:
        return None
    # Prefer Pillow + ImageOps.exif_transpose when mounted so EXIF-rotated JPEGs & WebP decode accurately
    try:
        import io as _io
        from PIL import Image, ImageOps  # type: ignore

        with Image.open(_io.BytesIO(image_bytes)) as im:
            im = ImageOps.exif_transpose(im)
            if im.width > 0 and im.height > 0:
                return int(im.width), int(im.height)
    except Exception:
        pass
    try:
        # Pure-Python stdlib fallback for minimal Vercel bundles without Pillow
        if image_bytes[:8] == b"\x89PNG\r\n\x1a\n":
            w = int.from_bytes(image_bytes[16:20], "big")
            h = int.from_bytes(image_bytes[20:24], "big")
            if w > 0 and h > 0:
                return w, h
        if image_bytes[:2] == b"\xff\xd8":
            i = 2
            n = len(image_bytes)
            while i < n - 9:
                if image_bytes[i] != 0xFF:
                    i += 1
                    continue
                marker = image_bytes[i + 1]
                if marker in (0xC0, 0xC1, 0xC2, 0xC3):
                    h = int.from_bytes(image_bytes[i + 5 : i + 7], "big")
                    w = int.from_bytes(image_bytes[i + 7 : i + 9], "big")
                    if w > 0 and h > 0:
                        return w, h
                    break
                if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                    i += 2
                    continue
                seg_len = int.from_bytes(image_bytes[i + 2 : i + 4], "big")
                if seg_len < 2:
                    break
                i += 2 + seg_len
    except Exception:
        return None
    return None


def _is_bee_detection(det: Dict[str, Any]) -> bool:
    """Return True if a detection is a bee (excludes mites, beetles, ants, wasps, and comb boxes)."""
    raw_label = str(det.get("label") or "").strip().lower()
    text = raw_label if raw_label else str(det.get("health") or "").strip().lower()
    if any(tok in text for tok in ("varroa", "mite", "beetle", "shb", "ant", "wasp", "hornet", "comb", "cell")):
        return False
    return True


def _is_varroa_detection(det: Dict[str, Any]) -> bool:
    """Return True if a detection is a localized Varroa mite box (not a bee's health label)."""
    raw_label = str(det.get("label") or "").strip().lower()
    text = raw_label if raw_label else str(det.get("health") or "").strip().lower()
    return any(tok in text for tok in ("varroa", "mite"))


_PRD01_EDGE_COACHING: Dict[str, Dict[str, str]] = {
    "ok": {
        "en": "Optimal focus and indirect lighting — ready for full SAHI Varroa, queen, and brood solidity analysis.",
        "sw": "Ukali wa picha na mwanga ni bora — tayari kwa uchambuzi kamili wa Varroa, malkia, na uthabiti wa sega.",
    },
    "fair_advisory": {
        "en": "Fair optical quality — advisory output enabled; automated alerts require multi-frame confirmation or Edge Sound corroboration.",
        "sw": "Ubora wa picha ni wa wastani — ushauri pekee utatolewa; tahadhari rasmi inahitaji uthibitisho wa picha zaidi au sauti ya Edge Sound.",
    },
    "blur": {
        "en": "Image is blurry — hold camera steady at 15-25 cm perpendicular to the brood comb and tap to focus before shooting.",
        "sw": "Picha ina ukungu — shika simu imara umbali wa sm 15-25 sawa na sega kisha gusa skrini kulenga kabla ya kupiga.",
    },
    "glare": {
        "en": "Too much glare on wet nectar — angle the frame 30 degrees away from direct noon sun and turn off flash.",
        "sw": "Mwanga mkali kwenye asali mbichi — geuza fremu nyuzi 30 mbali na jua la moja kwa moja na uzime tochi.",
    },
    "low_light": {
        "en": "Frame is too dark in deep comb shadow — move into brighter indirect daylight without using harsh flash.",
        "sw": "Picha ina giza mno kwenye kivuli cha sega — sogeza fremu kwenye mwanga wa kawaida wa mchana bila kutumia tochi kali.",
    },
    "partial_shade": {
        "en": "Harsh half-sun / half-shadow across the comb — shade the entire frame evenly with your body or hive lid and re-shoot.",
        "sw": "Mwanga na kivuli vikali vinagawanya sega — funika fremu yote kwa kivuli sawa kwa mwili wako au kifuniko cha mzinga kisha piga tena.",
    },
    "ood_non_hive": {
        "en": "No hive entrance, bees, or brood comb detected — fill the frame with the comb or hive entrance at 15-25 cm.",
        "sw": "Hakuna nyuki, mlango wa mzinga, au sega lililoonekana — jaza picha na sega au mlango wa mzinga umbali wa sm 15-25.",
    },
    "invalid_frame": {
        "en": "Camera frame could not be read — clean lens and capture again.",
        "sw": "Picha haikuweza kusomeka — safisha lenzi ya kamera kisha piga tena.",
    },
}


def _compute_resolution_gate_fields(
    dims: Optional[Tuple[int, int]],
    px_per_mm: Optional[float] = None,
) -> Dict[str, Any]:
    """Compute pure-stdlib resolution-tier & Pass-3 target status fields matching OpticalQualityGate."""
    import math as _math

    valid_px_mm: Optional[float] = None
    if px_per_mm is not None and not isinstance(px_per_mm, bool):
        try:
            f_px = float(px_per_mm)
            if _math.isfinite(f_px) and f_px > 0.0:
                valid_px_mm = f_px
        except (TypeError, ValueError):
            valid_px_mm = None

    if dims is None or not dims[0] or not dims[1]:
        return {
            "resolution_mode": None,
            "degraded_resolution": None,
            "varroa_egg_confidence": None,
            "resolution_advisory": None,
            "pipeline_mode": None,
            "target_status": {},
            "px_per_mm": valid_px_mm,
            "egg_cone_eligible": False,
        }
    long_edge = max(int(dims[0]), int(dims[1]))
    if long_edge < 1600:
        return {
            "resolution_mode": "standard",
            "degraded_resolution": True,
            "varroa_egg_confidence": "low",
            "resolution_advisory": (
                "Standard-resolution photo detected (<1,600 px long edge). "
                "Cell composition and adult bee counts are available, but send "
                "as an HD close-up (~30 cm / 15-25 cm) for reliable Varroa mite or egg checks."
            ),
            "pipeline_mode": "mode_a",
            "target_status": {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            },
            "px_per_mm": valid_px_mm,
            "egg_cone_eligible": False,
        }
    if valid_px_mm is not None and valid_px_mm < 4.5:
        return {
            "resolution_mode": "hd",
            "degraded_resolution": True,
            "varroa_egg_confidence": "low",
            "resolution_advisory": (
                f"Spatial resolution {valid_px_mm:.1f} px/mm is below the 4.5 px/mm "
                "Pass 3 threshold — re-shoot closer at 15-25 cm (~30 cm macro) "
                "for reliable Varroa mite, lesion, and egg detection."
            ),
            "pipeline_mode": "mode_b",
            "target_status": {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            },
            "px_per_mm": valid_px_mm,
            "egg_cone_eligible": False,
        }
    eggs_eligible = valid_px_mm is not None and valid_px_mm >= 8.0
    if valid_px_mm is not None and not eggs_eligible:
        res_advisory: Optional[str] = (
            f"Spatial scale {valid_px_mm:.1f} px/mm supports Varroa and brood lesions, "
            "but egg checks require >= 8.0 px/mm (15-25 cm macro close-up)."
        )
    elif valid_px_mm is None:
        res_advisory = (
            "Spatial scale (px/mm) is uncalibrated — Varroa/lesion checks enabled, "
            "but egg checks require calibrated scale >= 8.0 px/mm inside the central 60% cone."
        )
    else:
        res_advisory = None
    return {
        "resolution_mode": "hd",
        "degraded_resolution": False,
        "varroa_egg_confidence": "normal",
        "resolution_advisory": res_advisory,
        "pipeline_mode": "mode_b",
        "target_status": {
            "varroa_mite": "evaluated",
            "eggs": "evaluated" if eggs_eligible else "INSUFFICIENT_RESOLUTION",
            "abnormal_larva": "evaluated",
        },
        "px_per_mm": valid_px_mm,
        "egg_cone_eligible": eggs_eligible,
    }


def _evaluate_edge_optical_quality(image_bytes: Optional[bytes]) -> Dict[str, Any]:
    """
    Compute real PRD-01 optical & OOD quality metrics when PIL+NumPy are available
    (full parity with `ml/beehealth_ai/beehealth/optical_gate.py`).
    When unavailable in pure-stdlib Vercel edge bundles, explicitly report
    `gate_evaluated: False, gate_passed: None` rather than faking `gate_passed: True`,
    while still propagating pure-stdlib resolution-tier & target_status fields.
    """
    if image_bytes:
        try:
            import io as _io
            import math as _math
            import numpy as _np  # type: ignore
            from PIL import Image, ImageOps  # type: ignore

            with Image.open(_io.BytesIO(image_bytes)) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                w, h = im.size
                if w < 16 or h < 16:
                    coaching = _PRD01_EDGE_COACHING["invalid_frame"]
                    return {
                        "gate_evaluated": True,
                        "gate_passed": False,
                        "alert_eligible": False,
                        "tier": "rejected",
                        "cause_code": "invalid_frame",
                        "sharpness_tenengrad": 0.0,
                        "glare_pct": 0.0,
                        "shadow_pct": 0.0,
                        "clipped_pct": 0.0,
                        "mean_luminance": 0.0,
                        "median_michelson_contrast": 0.0,
                        "partial_shade_spread": 0.0,
                        "harsh_partial_shade": False,
                        "ood_bee_comb_prob": 0.0,
                        "ood_source": "invalid_frame",
                        "quality_score": 0.0,
                        "coaching_en": coaching["en"],
                        "coaching_sw": coaching["sw"],
                        "coaching": {"en": coaching["en"], "sw": coaching["sw"]},
                        "warnings": ["Frame dimensions below 16x16 px minimum: invalid frame."],
                        "resolution_mode": "hd",
                        "degraded_resolution": False,
                        "varroa_egg_confidence": "normal",
                        "resolution_advisory": None,
                        "pipeline_mode": "mode_b",
                        "target_status": {},
                        "px_per_mm": None,
                        "egg_cone_eligible": False,
                    }
                res_fields = _compute_resolution_gate_fields((w, h))
                short = max(1, min(w, h))
                scale = 512.0 / float(short)
                nw = max(64, int(round(w * scale)))
                nh = max(64, int(round(h * scale)))
                resized = im.resize((nw, nh), Image.Resampling.BILINEAR)
                arr = _np.asarray(resized, dtype=_np.float32)
                luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

                y1 = max(1, int(_math.floor(nh * 0.15)))
                y2 = min(nh - 1, int(_math.ceil(nh * 0.85)))
                x1 = max(1, int(_math.floor(nw * 0.15)))
                x2 = min(nw - 1, int(_math.ceil(nw * 0.85)))
                if y2 > y1 and x2 > x1:
                    sub = luma[y1 - 1 : y2 + 1, x1 - 1 : x2 + 1]
                    gx = (
                        -sub[:-2, :-2] + sub[:-2, 2:]
                        - 2.0 * sub[1:-1, :-2] + 2.0 * sub[1:-1, 2:]
                        - sub[2:, :-2] + sub[2:, 2:]
                    )
                    gy = (
                        -sub[:-2, :-2] - 2.0 * sub[:-2, 1:-1] - sub[:-2, 2:]
                        + sub[2:, :-2] + 2.0 * sub[2:, 1:-1] + sub[2:, 2:]
                    )
                    tenengrad = float(_math.sqrt(max(float(_np.mean(gx * gx + gy * gy)), 0.0)) * 0.72)
                else:
                    tenengrad = 0.0

                glare_pct = float(_np.mean(luma > 248.0) * 100.0)
                shadow_pct = float(_np.mean(luma < 10.0) * 100.0)
                clipped_pct = glare_pct + shadow_pct
                mean_lum = float(_np.mean(luma))

                tile_size = 64
                rows, cols = nh // tile_size, nw // tile_size
                if rows > 0 and cols > 0:
                    cropped = luma[: rows * tile_size, : cols * tile_size]
                    tiles = cropped.reshape(rows, tile_size, cols, tile_size).transpose(0, 2, 1, 3)
                    flat = tiles.reshape(rows * cols, tile_size * tile_size)
                    p95 = _np.percentile(flat, 95, axis=1)
                    p05 = _np.percentile(flat, 5, axis=1)
                    michelson = float(_np.median((p95 - p05) / (p95 + p05 + 1e-6)))
                    tile_means = _np.mean(flat, axis=1) / 255.0
                    shade_spread = float(_np.percentile(tile_means, 90) - _np.percentile(tile_means, 10))
                else:
                    hi = float(_np.percentile(luma, 95))
                    lo = float(_np.percentile(luma, 5))
                    michelson = float((hi - lo) / (hi + lo + 1e-6))
                    shade_spread = 0.0
                harsh_shade = shade_spread >= 0.56

                r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
                warm = (r >= g * 0.95) & (g >= b * 0.92) & (r > b + 8.0) & (luma > 22.0) & (luma < 238.0)
                foliage = (g > r * 1.12) & (g > b * 1.12)
                sky = (b > r * 1.18) & (b > g * 1.05)
                warm_frac = float(_np.mean(warm))
                neg_frac = float(_np.mean(foliage | sky))
                tex_bonus = float(_np.clip((michelson - 0.10) * 0.55, 0.0, 0.22))
                ood_val = float(_np.clip(0.35 + 0.72 * warm_frac + tex_bonus - 0.65 * neg_frac, 0.05, 0.96))

                if ood_val < 0.65:
                    tier, cause_code = "rejected", "ood_non_hive"
                elif glare_pct > 8.5 or (clipped_pct > 12.0 and glare_pct >= shadow_pct):
                    tier, cause_code = "rejected", "glare"
                elif shadow_pct > 12.0 or mean_lum < 22.0:
                    tier, cause_code = "rejected", "low_light"
                elif tenengrad < 38.0:
                    tier, cause_code = "rejected", "blur"
                elif harsh_shade and clipped_pct > 8.0:
                    tier, cause_code = "rejected", "partial_shade"
                elif (
                    tenengrad >= 60.0
                    and clipped_pct <= 8.0
                    and ood_val >= 0.75
                    and michelson >= 0.24
                    and not harsh_shade
                ):
                    tier, cause_code = "optimal", "ok"
                else:
                    tier = "fair"
                    cause_code = "partial_shade" if harsh_shade else "fair_advisory"

                sharp_s = float(_np.clip((tenengrad - 25.0) / 55.0, 0.0, 1.0))
                clip_s = float(_np.clip(1.0 - clipped_pct / 16.0, 0.0, 1.0))
                contrast_s = float(_np.clip((michelson - 0.08) / 0.35, 0.0, 1.0))
                shade_s = float(_np.clip(1.0 - max(0.0, shade_spread - 0.25) / 0.50, 0.0, 1.0))
                ood_s = float(_np.clip((ood_val - 0.45) / 0.50, 0.0, 1.0))
                raw_q = 0.32 * sharp_s + 0.22 * clip_s + 0.14 * contrast_s + 0.10 * shade_s + 0.22 * ood_s
                if tier == "rejected":
                    quality_score = min(raw_q, 0.30)
                elif tier == "fair":
                    quality_score = float(_np.clip(raw_q, 0.45, 0.72))
                else:
                    quality_score = float(_np.clip(raw_q, 0.75, 1.0))

                warnings: List[str] = []
                if tenengrad < 38.0:
                    warnings.append("Sharpness below PRD-01 threshold (blurry frame; hold steady at 15-25 cm).")
                if glare_pct > 8.5:
                    warnings.append("Specular nectar glare >8.5%; angle frame 30 deg from direct sun.")
                if shadow_pct > 12.0 or mean_lum < 22.0:
                    warnings.append("Deep shadow clipping >12%; move into brighter indirect daylight.")
                if harsh_shade:
                    warnings.append("Harsh partial shade across comb (spread >= 0.56); shade frame evenly.")
                if ood_val < 0.65:
                    warnings.append("Non-hive / OOD frame suspected (bee/comb prob < 0.65).")

                coaching = _PRD01_EDGE_COACHING[cause_code]
                return {
                    "gate_evaluated": True,
                    "gate_passed": tier != "rejected",
                    "alert_eligible": tier == "optimal",
                    "tier": tier,
                    "cause_code": cause_code,
                    "sharpness_tenengrad": round(tenengrad, 2),
                    "glare_pct": round(glare_pct, 2),
                    "shadow_pct": round(shadow_pct, 2),
                    "clipped_pct": round(clipped_pct, 2),
                    "mean_luminance": round(mean_lum, 2),
                    "median_michelson_contrast": round(michelson, 3),
                    "partial_shade_spread": round(shade_spread, 3),
                    "harsh_partial_shade": harsh_shade,
                    "ood_bee_comb_prob": round(ood_val, 4),
                    "ood_source": "heuristic_fallback",
                    "quality_score": round(quality_score, 3),
                    "coaching_en": coaching["en"],
                    "coaching_sw": coaching["sw"],
                    "coaching": {"en": coaching["en"], "sw": coaching["sw"]},
                    "warnings": warnings,
                    **res_fields,
                }
        except Exception as exc:
            logger.debug("PIL/NumPy optical gate fallback to pure-stdlib: %s", exc)

    dims = _get_image_dimensions(image_bytes) if image_bytes else None
    res_fields = _compute_resolution_gate_fields(dims)
    return {
        "gate_evaluated": False,
        "gate_passed": None,
        "alert_eligible": None,
        "tier": None,
        "cause_code": None,
        "sharpness_tenengrad": None,
        "glare_pct": None,
        "shadow_pct": None,
        "clipped_pct": None,
        "mean_luminance": None,
        "median_michelson_contrast": None,
        "partial_shade_spread": None,
        "harsh_partial_shade": None,
        "ood_bee_comb_prob": None,
        "ood_source": None,
        "quality_score": None,
        "coaching_en": None,
        "coaching_sw": None,
        "coaching": None,
        "warnings": ["Edge runtime optical gate unavailable (PIL/NumPy not mounted)."],
        **res_fields,
    }


def _compute_scientific_metrics(
    detections: List[Dict[str, Any]],
    bee_count: int,
    probs: Dict[str, float],
    optical_quality: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute Wilson 95% CI, Shannon entropy, bee-only Varroa ILE, and COLOSS BEEBOOK tier."""
    import math

    bee_dets = [d for d in detections if _is_bee_detection(d)]
    total_bees = max(max(0, int(bee_count)), len(bee_dets))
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

    prob_vals = [max(0.0, float(v)) for v in (probs or {}).values()]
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


def _parse_localized_detections(
    raw_detections: Any,
    image_size: Optional[Tuple[int, int]],
) -> List[Dict[str, Any]]:
    if not isinstance(raw_detections, list) or image_size is None:
        return []
    img_w, img_h = image_size
    if img_w <= 0 or img_h <= 0:
        return []
    out: List[Dict[str, Any]] = []
    for item in raw_detections[:30]:
        if not isinstance(item, dict):
            continue
        box = item.get("box_2d")
        raw_conf = item.get("confidence")
        if not isinstance(box, list) or len(box) != 4 or raw_conf is None:
            continue
        try:
            ymin, xmin, ymax, xmax = [float(v) for v in box]
            conf = round(max(0.0, min(1.0, float(raw_conf))), 3)
        except Exception:
            continue
        if conf <= 0.0:
            continue
        # Support both 0..1000 (Gemini standard) and 0..1 normalized boxes
        scale = 1000.0 if max(ymin, xmin, ymax, xmax) > 1.5 else 1.0
        y1 = max(0.0, min(1.0, min(ymin, ymax) / scale))
        y2 = max(0.0, min(1.0, max(ymin, ymax) / scale))
        x1 = max(0.0, min(1.0, min(xmin, xmax) / scale))
        x2 = max(0.0, min(1.0, max(xmin, xmax) / scale))
        px = int(round(x1 * img_w))
        py = int(round(y1 * img_h))
        pw = int(round((x2 - x1) * img_w))
        ph = int(round((y2 - y1) * img_h))
        if pw <= 2 or ph <= 2:
            continue
        label = str(item.get("label") or "").strip()[:48]
        if not label:
            continue
        health = str(item.get("health") or label).strip()[:48]
        out.append({
            "id": len(out) + 1,
            "label": label,
            "health": health,
            "confidence": conf,
            "health_confidence": conf,
            "bbox": {"x": px, "y": py, "width": pw, "height": ph},
        })
    return out


def _build_analysis_response(
    parsed: Optional[Dict[str, Any]],
    processing_ms: int,
    model_version: str,
    fallback_error: Optional[str] = None,
    image_size: Optional[Tuple[int, int]] = None,
    optical_quality: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    analysis_id = f"ana_{uuid.uuid4().hex[:12]}"
    created_at = datetime.now(timezone.utc).isoformat()
    resolved_optical = optical_quality or _evaluate_edge_optical_quality(None)

    if isinstance(parsed, dict):
        pred_cls = str(parsed.get("predicted_health_class") or "healthy").strip().lower()
        if pred_cls not in TAXONOMY_BY_KEY:
            pred_cls = "healthy"
        tax = TAXONOMY_BY_KEY[pred_cls]

        raw_probs = parsed.get("health_probabilities") or {}
        probs: Dict[str, float] = {}
        for item in BEEHEALTH_TAXONOMY:
            k = item["key"]
            try:
                probs[k] = max(0.0, min(1.0, float(raw_probs.get(k, 0.0))))
            except Exception:
                probs[k] = 0.0
        total_p = sum(probs.values())
        if total_p > 0:
            probs = {k: round(v / total_p, 4) for k, v in probs.items()}
        else:
            probs = {k: (1.0 if k == pred_cls else 0.0) for k in TAXONOMY_BY_KEY}

        confidence = float(parsed.get("confidence") or probs.get(pred_cls, 0.0))
        confidence = round(max(0.0, min(1.0, confidence)), 4)

        try:
            bee_count = max(0, int(parsed.get("bee_count", 0)))
        except Exception:
            bee_count = 0

        try:
            health_score = max(0, min(100, int(round(float(parsed.get("health_score", probs["healthy"] * 100))))))
        except Exception:
            health_score = int(round(probs["healthy"] * 100))

        health_status = str(parsed.get("health_status") or ("Healthy" if pred_cls == "healthy" else "Warning"))
        indicators = parsed.get("disease_indicators")
        if not isinstance(indicators, list):
            indicators = []
        recommendations = parsed.get("recommendations")
        if not isinstance(recommendations, list):
            recommendations = []

        detections = _parse_localized_detections(parsed.get("detections"), image_size)

        # Populate affected_bees IDs on disease indicators when matching localized detections exist
        if detections and indicators:
            for ind in indicators:
                if isinstance(ind, dict) and not ind.get("affected_bees"):
                    d_low = str(ind.get("disease") or "").lower()
                    matched_ids = [
                        d["id"]
                        for d in detections
                        if any(
                            tok in f"{d['label']} {d['health']}".lower()
                            for tok in ("varroa", "beetle", "shb", "ant", "dwv", "deformed", "robbing", "queen", "foulbrood", "chalkbrood")
                            if tok in d_low or ("varroa" in d_low and tok in ("varroa", "beetle", "shb"))
                        )
                    ]
                    if matched_ids:
                        ind["affected_bees"] = matched_ids

        scientific_metrics = _compute_scientific_metrics(
            detections=detections,
            bee_count=bee_count,
            probs=probs,
            optical_quality=resolved_optical,
        )
        total_bees = int(scientific_metrics["sample_size_n"])
        varroa_hits = sum(1 for d in detections if _is_varroa_detection(d))

        return {
            "success": True,
            "analysis_id": analysis_id,
            "status": "completed",
            "results": {
                "bee_count": total_bees,
                "varroa_count": varroa_hits,
                "varroa_rate_pct": scientific_metrics["varroa_ile_pct"],
                "health_status": health_status,
                "health_score": health_score,
                "confidence": confidence,
                "detections": detections,
                "disease_indicators": indicators,
                "recommendations": [str(r) for r in recommendations],
                "predicted_health_class": pred_cls,
                "predicted_health_display_name": tax["display_name"],
                "health_probabilities": probs,
                "model_version": model_version,
                "limitations_disclosure": LIMITATIONS_DISCLOSURE,
                "optical_quality": resolved_optical,
                "scientific_metrics": scientific_metrics,
            },
            "action_playbook": build_vision_playbook(
                pred_cls,
                confidence=confidence,
                disease_indicators=indicators,
                sensors_connected=False,
                technical_details={
                    "analysis_id": analysis_id,
                    "bee_count": total_bees,
                    "varroa_count": varroa_hits,
                    "varroa_rate_pct": scientific_metrics["varroa_ile_pct"],
                    "health_status": health_status,
                    "health_score": health_score,
                    "model_version": model_version,
                },
            ),
            "image_url": None,
            "annotated_image_url": None,
            "created_at": created_at,
            "processing_time_ms": processing_ms,
        }

    # Truthful failure payload (returned with HTTP 503 — never HTTP 200 completed)
    if fallback_error:
        logger.warning("Vision screening backend failed (analysis_id=%s): %s", analysis_id, fallback_error)
    advisory_recs = (
        [
            "Vision screening backend is temporarily unavailable.",
            "Retry shortly or verify deployment vision backend configuration.",
            "In the field, confirm Varroa load with a 300-bee alcohol/sugar-roll wash (action threshold >=2-3% phoretic mites; COLOSS BEEBOOK).",
        ]
        if fallback_error
        else [
            "No vision inference backend is configured in this deployment.",
            "Configure a vision inference backend in deployment settings and redeploy to enable live visual bee/Varroa screening.",
            "In the field, confirm Varroa load with a 300-bee alcohol/sugar-roll wash (action threshold >=2-3% phoretic mites; COLOSS BEEBOOK).",
        ]
    )
    return {
        "success": False,
        "analysis_id": analysis_id,
        "status": "failed",
        "detail": (
            "Vision screening backend is temporarily unavailable."
            if fallback_error
            else "Vision screening backend is not configured or unavailable."
        ),
        "results": {
            "bee_count": 0,
            "varroa_count": 0,
            "varroa_rate_pct": 0.0,
            "health_status": "Unknown",
            "health_score": 0,
            "confidence": 0.0,
            "detections": [],
            "disease_indicators": [],
            "recommendations": advisory_recs,
            "predicted_health_class": None,
            "predicted_health_display_name": "Vision Backend Error" if fallback_error else "Screening Backend Not Configured",
            "health_probabilities": None,
            "model_version": "beehealth-v3.0-edge-unavailable",
            "limitations_disclosure": LIMITATIONS_DISCLOSURE,
            "optical_quality": resolved_optical,
        },
        "action_playbook": build_vision_playbook(
            None,
            confidence=0.0,
            disease_indicators=[],
            sensors_connected=False,
            technical_details={
                "analysis_id": analysis_id,
                "model_version": "beehealth-v3.0-edge-unavailable",
                "error": fallback_error,
            },
        ),
        "image_url": None,
        "annotated_image_url": None,
        "created_at": created_at,
        "processing_time_ms": processing_ms,
    }


_TAXONOMY_SW: Dict[str, str] = {
    "healthy": "Afya Njema",
    "varroa_small_hive_beetles": "Varroa / Mende Wadogo wa Mzinga",
    "ant_problems": "Tatizo la Siafu / Mchwa",
    "few_varroa_hive_beetles": "Varroa Wachache / Mende wa Mzinga",
    "hive_being_robbed": "Mzinga Unaporwa (Robbing)",
    "missing_queen": "Malkia Hayupo",
}

_HEALTH_STATUS_SW: Dict[str, str] = {
    "Healthy": "Afya Njema",
    "Warning": "Tahadhari",
    "Critical": "Hatari",
    "Unknown": "Haijulikani",
}

_TAXONOMY_FIELD_ACTION_SW: Dict[str, str] = {
    "healthy": "Koloni inaonekana kuwa na afya njema. Endelea na ukaguzi wa kawaida kila siku 7–14.",
    "varroa_small_hive_beetles": "Fanya kipimo cha kuosha nyuki 300 kwa alkoholi/sabuni haraka kupima Varroa na kagua sakafu ya mzinga kuona mende wadogo.",
    "ant_problems": "Kagua miguu ya stendi ya mzinga, weka kizuizi cha grisi/mafuta, na ondoa majani yanayogusa mzinga.",
    "few_varroa_hive_beetles": "Panga kipimo cha kuosha nyuki 300 mapema na kagua vifuniko vya mayai kabla kupe hawajaongezeka.",
    "hive_being_robbed": "Punguza mlango wa mzinga mara moja (mm 6–8), ondoa asali au maji ya sukari yaliyo wazi, na kagua nguvu ya koloni.",
    "missing_queen": "Kagua fremu za katikati kutafuta mayai mapya yaliyosimama na seli za dharura za malkia kuthibitisha uwepo wa malkia.",
}


def _truncate_bullet(text: str, max_len: int = 160) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rstrip(" ,;:") + "…"


def _format_image_whatsapp_summaries(
    *,
    success: bool,
    bee_count: int,
    health_score: int,
    health_status: str,
    predicted_health_class: Optional[str],
    disease_indicators: List[Dict[str, Any]],
    recommendations: List[str],
    optical_quality: Dict[str, Any],
    varroa_ile_pct: float,
    error: Optional[str] = None,
) -> Tuple[str, str]:
    """Build concise mobile WhatsApp summaries in English and Kiswahili."""
    oq_tier = optical_quality.get("tier") if isinstance(optical_quality, dict) else None
    oq_en = optical_quality.get("coaching_en") if isinstance(optical_quality, dict) else None
    oq_sw = optical_quality.get("coaching_sw") if isinstance(optical_quality, dict) else None

    if not success:
        en_lines = [
            "*BeeVision Hive Photo Check — Unavailable*",
            f"• *Reason:* {_truncate_bullet(error or 'No vision inference backend is currently configured or reachable.', 180)}",
        ]
        sw_lines = [
            "*Ukaguzi wa Picha wa BeeVision — Haupatikani*",
            f"• *Sababu:* {_truncate_bullet('Huduma ya uchambuzi wa picha haipatikani au haijaunganishwa kwa sasa.' if not error else f'Huduma ya uchambuzi wa picha haikuweza kukamilika ({error}).', 180)}",
        ]
        if oq_tier == "rejected" and oq_en:
            en_lines.append(f"• *Photo Tip:* {_truncate_bullet(oq_en, 150)}")
        if oq_tier == "rejected" and oq_sw:
            sw_lines.append(f"• *Ushauri wa Picha:* {_truncate_bullet(oq_sw, 150)}")
        en_lines.append(
            "• *Field Check:* Confirm Varroa load manually with a 300-bee alcohol/soap wash (<2% low, 2–3% caution, >3% treat; COLOSS BEEBOOK)."
        )
        sw_lines.append(
            "• *Ukaguzi wa Shambani:* Thibitisha Varroa kwa kuosha nyuki 300 kwa alkoholi/sabuni (<2% chini, 2–3% tahadhari, >3% tibu; COLOSS BEEBOOK)."
        )
        return "\n".join(en_lines), "\n".join(sw_lines)

    tax_en = (TAXONOMY_BY_KEY.get(predicted_health_class or "") or {}).get("display_name") or (
        predicted_health_class or "Unknown"
    )
    tax_sw = _TAXONOMY_SW.get(predicted_health_class or "", tax_en)
    status_sw = _HEALTH_STATUS_SW.get(health_status, health_status)

    flagged_varroa_or_disease = bool(
        varroa_ile_pct > 0.0
        or disease_indicators
        or (predicted_health_class and predicted_health_class != "healthy")
        or health_status in ("Warning", "Critical")
    )

    en_lines = [
        "*BeeVision Hive Photo Report*",
        f"• *Status:* {health_status} ({health_score}/100) — {tax_en}",
        f"• *Bees Visible:* {bee_count} | *Varroa ILE:* {varroa_ile_pct:.1f}%",
    ]
    sw_lines = [
        "*Ripoti ya Picha ya Mzinga (BeeVision)*",
        f"• *Hali:* {status_sw} ({health_score}/100) — {tax_sw}",
        f"• *Nyuki Wanaoonekana:* {bee_count} | *Varroa ILE:* {varroa_ile_pct:.1f}%",
    ]

    if oq_tier in ("fair", "rejected"):
        if oq_en:
            en_lines.append(f"• *Photo Quality ({oq_tier}):* {_truncate_bullet(oq_en, 140)}")
        if oq_sw:
            sw_lines.append(f"• *Ubora wa Picha ({oq_tier}):* {_truncate_bullet(oq_sw, 140)}")

    if disease_indicators:
        ind_parts = []
        for ind in disease_indicators[:3]:
            if isinstance(ind, dict):
                d_name = str(ind.get("disease") or "Indicator").strip()
                sev = str(ind.get("severity") or "").strip()
                ind_parts.append(f"{d_name} ({sev})" if sev else d_name)
        if ind_parts:
            en_lines.append(f"• *Flags:* {', '.join(ind_parts)}")
            sw_lines.append(f"• *Dalili:* {', '.join(ind_parts)}")

    top_recs = [r for r in recommendations if str(r).strip()][:3]
    if top_recs:
        en_lines.append("*Actions:*")
        for rec in top_recs:
            en_lines.append(f"• {_truncate_bullet(rec, 155)}")

    sw_action = _TAXONOMY_FIELD_ACTION_SW.get(predicted_health_class or "")
    sw_lines.append("*Hatua za Kuchukua:*")
    if sw_action:
        sw_lines.append(f"• {sw_action}")
    if top_recs and not sw_action:
        sw_lines.append(f"• {_truncate_bullet(top_recs[0], 155)}")
    elif flagged_varroa_or_disease:
        sw_lines.append("• Kagua mzinga mapema asubuhi (06:30–09:00) ili kuepuka nyuki kuhama na punguza mlango wa mzinga iwapo kuna dalili za wizi wa asali.")

    if flagged_varroa_or_disease:
        en_lines.append(
            "_COLOSS BEEBOOK Disclaimer: Photo screening is advisory only. Confirm Varroa/disease physically "
            "(300-bee alcohol/soap wash: <2% low, 2–3% caution, >3% treat) before applying treatment._"
        )
        sw_lines.append(
            "_Tahadhari ya COLOSS BEEBOOK: Uchambuzi wa picha ni ushauri tu. Thibitisha Varroa/ugonjwa shambani "
            "(osha nyuki 300 kwa alkoholi/sabuni: <2% chini, 2–3% tahadhari, >3% tibu) kabla ya kutibu._"
        )

    return "\n".join(en_lines), "\n".join(sw_lines)


async def analyze_image_bytes(
    image_bytes: bytes,
    *,
    filename: str = "whatsapp_photo.jpg",
    content_type: str = "image/jpeg",
    locale: str = "en",
    caption: str = "",
) -> Dict[str, Any]:
    """
    Analyze raw hive/bee image bytes using the real BeeVision edge pipeline
    (optical gate -> ML_API_URL proxy -> Roboflow Serverless + Gemini/Anthropic Vision -> scientific metrics).
    Never fabricates detections when no vision backend/key is configured.
    """
    del locale  # Both EN and SW summaries are always generated
    started = time.perf_counter()

    if not image_bytes:
        optical_quality = _evaluate_edge_optical_quality(None)
        err_msg = "Empty image payload."
        sum_en, sum_sw = _format_image_whatsapp_summaries(
            success=False,
            bee_count=0,
            health_score=0,
            health_status="Unknown",
            predicted_health_class=None,
            disease_indicators=[],
            recommendations=[],
            optical_quality=optical_quality,
            varroa_ile_pct=0.0,
            error=err_msg,
        )
        return {
            "success": False,
            "bee_count": 0,
            "health_score": 0,
            "health_status": "Unknown",
            "predicted_health_class": None,
            "disease_indicators": [],
            "recommendations": [],
            "optical_quality": optical_quality,
            "varroa_ile_pct": 0.0,
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "error": err_msg,
        }

    safe_mime = (content_type or "image/jpeg").split(";")[0].strip().lower()
    if safe_mime not in ("image/jpeg", "image/png", "image/webp"):
        safe_mime = "image/jpeg"

    image_size = _get_image_dimensions(image_bytes)
    optical_quality = _evaluate_edge_optical_quality(image_bytes)

    # 1. Forward to dedicated ML Vision microservice if ML_API_URL is configured
    proxy_fields: Dict[str, str] = {"analysis_type": "full"}
    if caption and caption.strip():
        proxy_fields["caption"] = caption.strip()[:300]
    proxied = await _proxy_to_ml_api(
        "/api/v1/image/analyze",
        method="POST",
        fields=proxy_fields,
        files=[("image", filename or "whatsapp_photo.jpg", safe_mime, image_bytes)],
    )
    if isinstance(proxied, dict) and proxied.get("success") is not False and isinstance(proxied.get("results"), dict):
        res = proxied["results"]
        sci = res.get("scientific_metrics") if isinstance(res.get("scientific_metrics"), dict) else {}
        resolved_oq = (
            res.get("optical_quality")
            if isinstance(res.get("optical_quality"), dict) and res["optical_quality"].get("gate_evaluated")
            else optical_quality
        )
        bee_count = int(res.get("bee_count") or 0)
        health_score = int(res.get("health_score") or 0)
        health_status = str(res.get("health_status") or "Unknown")
        pred_cls = res.get("predicted_health_class")
        indicators = res.get("disease_indicators") if isinstance(res.get("disease_indicators"), list) else []
        recs = [str(r) for r in (res.get("recommendations") or [])]
        varroa_ile_pct = float(
            sci.get("varroa_ile_pct")
            if sci.get("varroa_ile_pct") is not None
            else (res.get("varroa_rate_pct") or 0.0)
        )
        sum_en, sum_sw = _format_image_whatsapp_summaries(
            success=True,
            bee_count=bee_count,
            health_score=health_score,
            health_status=health_status,
            predicted_health_class=pred_cls,
            disease_indicators=indicators,
            recommendations=recs,
            optical_quality=resolved_oq,
            varroa_ile_pct=varroa_ile_pct,
        )
        return {
            "success": True,
            "bee_count": bee_count,
            "health_score": health_score,
            "health_status": health_status,
            "predicted_health_class": pred_cls,
            "disease_indicators": indicators,
            "recommendations": recs,
            "optical_quality": resolved_oq,
            "varroa_ile_pct": round(varroa_ile_pct, 2),
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "error": None,
        }

    # 2. Run Roboflow Serverless Detection + Gemini/Anthropic Vision in parallel
    import asyncio as _asyncio

    rf_task = _detect_with_roboflow_serverless(
        image_bytes, image_size=image_size, analysis_type="full"
    )
    gm_task = _analyze_with_gemini_vision(
        image_bytes, safe_mime, analysis_type="full", caption=caption
    )
    (rf_detections, rf_source, _rf_annotated_url, rf_err), (gemini_parsed, used_model, gemini_err) = (
        await _asyncio.gather(rf_task, gm_task)
    )
    elapsed_ms = int((time.perf_counter() - started) * 1000)

    rf_varroa_dets = [d for d in rf_detections if _is_varroa_detection(d)]
    rf_bee_dets = [d for d in rf_detections if _is_bee_detection(d)]

    if rf_detections and not isinstance(gemini_parsed, dict):
        caste_counts: Dict[str, int] = {}
        for d in rf_detections:
            caste_counts[d["label"]] = caste_counts.get(d["label"], 0) + 1
        caste_summary = ", ".join(f"{cnt} {lbl}" for lbl, cnt in caste_counts.items())
        mite_cnt = len(rf_varroa_dets)
        bee_cnt = len(rf_bee_dets)
        mites_per_100 = round((mite_cnt / max(1, bee_cnt)) * 100.0, 2) if mite_cnt else 0.0
        is_high_varroa = mite_cnt > 0 and (mites_per_100 >= 3.0 or mite_cnt >= 3)
        pred_cls_rf = (
            "varroa_small_hive_beetles"
            if is_high_varroa
            else ("few_varroa_hive_beetles" if mite_cnt > 0 else "healthy")
        )
        h_status_rf = "Critical" if is_high_varroa else ("Warning" if mite_cnt > 0 else "Healthy")
        h_score_rf = max(25, 88 - mite_cnt * 12) if mite_cnt > 0 else 88
        gemini_parsed = {
            "bee_count": bee_cnt,
            "predicted_health_class": pred_cls_rf,
            "health_status": h_status_rf,
            "health_score": h_score_rf,
            "confidence": round(sum(d["confidence"] for d in rf_detections) / len(rf_detections), 3),
            "health_probabilities": (
                {"varroa_small_hive_beetles": 0.72, "few_varroa_hive_beetles": 0.18, "healthy": 0.06, "ant_problems": 0.02, "hive_being_robbed": 0.01, "missing_queen": 0.01}
                if is_high_varroa
                else (
                    {"few_varroa_hive_beetles": 0.65, "varroa_small_hive_beetles": 0.18, "healthy": 0.12, "ant_problems": 0.02, "hive_being_robbed": 0.02, "missing_queen": 0.01}
                    if mite_cnt > 0
                    else {"healthy": 0.88, "few_varroa_hive_beetles": 0.05, "varroa_small_hive_beetles": 0.02, "ant_problems": 0.02, "hive_being_robbed": 0.02, "missing_queen": 0.01}
                )
            ),
            "disease_indicators": (
                [
                    {
                        "disease": "Varroa destructor (Visible Mites)",
                        "probability": round(max(d["confidence"] for d in rf_varroa_dets), 3),
                        "affected_bees": [d["id"] for d in rf_varroa_dets],
                        "severity": "Critical" if is_high_varroa else "Medium",
                    }
                ]
                if mite_cnt > 0
                else []
            ),
            "detections": [],
            "recommendations": [
                f"[Visual Findings]: Ceba AI Vision localized {bee_cnt} bees and {mite_cnt} Varroa mites ({caste_summary}).",
                (
                    f"[Varroa & IPM Protocol]: {mite_cnt} visible Varroa mite(s) detected (~{mites_per_100}% visible rate across {max(1, bee_cnt)} bees). Perform an immediate 300-bee alcohol/soap wash (<2% low, 2-3% caution, >3% treatment required; COLOSS BEEBOOK) and plan organic oxalic/formic IPM."
                    if mite_cnt > 0
                    else "[Varroa & IPM Protocol]: 0 visible mites flagged in this frame. Still perform a confirmatory 300-bee alcohol/soap wash (<2% low, 2-3% caution, >3% treatment required; COLOSS BEEBOOK)."
                ),
                "[East African Biosecurity]: Inspect A. m. scutellata hives early morning (06:30-09:00) and maintain shaded water floats within 30 m.",
            ],
        }

    combined_err = "; ".join(e for e in (gemini_err, rf_err) if e) or None
    model_tag = "ceba-vision-v3"
    response_payload = _build_analysis_response(
        parsed=gemini_parsed,
        processing_ms=elapsed_ms,
        model_version=model_tag,
        fallback_error=combined_err,
        image_size=image_size,
        optical_quality=optical_quality,
    )

    res_obj = response_payload.get("results") or {}
    if not response_payload.get("success"):
        if combined_err:
            logger.warning("WhatsApp image vision fallback error: %s", combined_err)
        err_detail = "Vision screening service is temporarily unavailable."
        recs = [str(r) for r in (res_obj.get("recommendations") or [])]
        sum_en, sum_sw = _format_image_whatsapp_summaries(
            success=False,
            bee_count=0,
            health_score=0,
            health_status="Unknown",
            predicted_health_class=None,
            disease_indicators=[],
            recommendations=recs,
            optical_quality=optical_quality,
            varroa_ile_pct=0.0,
            error=err_detail,
        )
        return {
            "success": False,
            "bee_count": 0,
            "health_score": 0,
            "health_status": "Unknown",
            "predicted_health_class": None,
            "disease_indicators": [],
            "recommendations": recs,
            "optical_quality": optical_quality,
            "varroa_ile_pct": 0.0,
            "whatsapp_summary_en": sum_en,
            "whatsapp_summary_sw": sum_sw,
            "error": err_detail,
        }

    if rf_detections:
        res_obj["detections"] = rf_detections
        res_obj["bee_count"] = max(int(res_obj.get("bee_count") or 0), len(rf_bee_dets))
        if rf_varroa_dets:
            mite_cnt = len(rf_varroa_dets)
            bee_cnt = max(1, int(res_obj["bee_count"]))
            mites_per_100 = round((mite_cnt / bee_cnt) * 100.0, 2)
            indicators = list(res_obj.get("disease_indicators") or [])
            if not any("varroa" in str(ind.get("disease", "")).lower() for ind in indicators):
                indicators.insert(
                    0,
                    {
                        "disease": "Varroa destructor (Visible Mites)",
                        "probability": round(max(d["confidence"] for d in rf_varroa_dets), 3),
                        "affected_bees": [d["id"] for d in rf_varroa_dets],
                        "severity": "Critical" if (mites_per_100 >= 3.0 or mite_cnt >= 3) else "Medium",
                    },
                )
                res_obj["disease_indicators"] = indicators
            if res_obj.get("health_status") == "Healthy":
                res_obj["health_status"] = "Critical" if (mites_per_100 >= 3.0 or mite_cnt >= 3) else "Warning"
        fused_metrics = _compute_scientific_metrics(
            detections=res_obj["detections"],
            bee_count=int(res_obj.get("bee_count") or 0),
            probs=res_obj.get("health_probabilities") or {},
            optical_quality=optical_quality,
        )
        res_obj["scientific_metrics"] = fused_metrics
        res_obj["bee_count"] = int(fused_metrics["sample_size_n"])
        res_obj["varroa_count"] = len(rf_varroa_dets)
        res_obj["varroa_rate_pct"] = fused_metrics["varroa_ile_pct"]

    sci = res_obj.get("scientific_metrics") if isinstance(res_obj.get("scientific_metrics"), dict) else {}
    bee_count = int(res_obj.get("bee_count") or 0)
    health_score = int(res_obj.get("health_score") or 0)
    health_status = str(res_obj.get("health_status") or "Unknown")
    pred_cls = res_obj.get("predicted_health_class")
    indicators = res_obj.get("disease_indicators") if isinstance(res_obj.get("disease_indicators"), list) else []
    recs = [str(r) for r in (res_obj.get("recommendations") or [])]
    varroa_ile_pct = float(
        sci.get("varroa_ile_pct")
        if sci.get("varroa_ile_pct") is not None
        else (res_obj.get("varroa_rate_pct") or 0.0)
    )

    sum_en, sum_sw = _format_image_whatsapp_summaries(
        success=True,
        bee_count=bee_count,
        health_score=health_score,
        health_status=health_status,
        predicted_health_class=pred_cls,
        disease_indicators=indicators,
        recommendations=recs,
        optical_quality=optical_quality,
        varroa_ile_pct=varroa_ile_pct,
    )
    return {
        "success": True,
        "bee_count": bee_count,
        "health_score": health_score,
        "health_status": health_status,
        "predicted_health_class": pred_cls,
        "disease_indicators": indicators,
        "recommendations": recs,
        "optical_quality": optical_quality,
        "varroa_ile_pct": round(varroa_ile_pct, 2),
        "whatsapp_summary_en": sum_en,
        "whatsapp_summary_sw": sum_sw,
        "error": None,
    }


def register_image_edge_routes(app: FastAPI) -> None:
    """Mount BeeHealthAI v2.0 image status, analysis, crop classification, and history routes."""

    @app.get("/api/v1/image/model-status")
    @app.get("/api/v1/image/model-status/")
    @app.get("/api/image/model-status")
    async def image_model_status(request: Request):
        return JSONResponse(content=_load_beehealth_status(), headers=strict_cors_headers(request))

    @app.get("/api/v1/image/models/status")
    @app.get("/api/v1/image/models/status/")
    @app.get("/api/image/models/status")
    async def vision_models_status(request: Request):
        cors = strict_cors_headers(request)
        proxied = await _proxy_to_ml_api("/api/v1/image/models/status", method="GET", timeout=8.0)
        if proxied is not None:
            return JSONResponse(content=proxied, headers=cors)

        status = _load_beehealth_status()
        has_onnx = bool(status["onnx_deployed"])
        has_gemini = bool(_get_gemini_keys())
        has_anthropic = _has_anthropic_key()
        has_roboflow = bool(status["roboflow_configured"])
        has_ml_api = bool(status["ml_api_configured"])
        is_ready = has_ml_api or has_onnx or has_gemini or has_anthropic or has_roboflow

        clf_mode = "Ceba AI Health Classifier" if is_ready else "Standby"
        det_mode = "Ceba AI Vision" if is_ready else "Standby"

        return JSONResponse(
            content={
                "status": "ready" if is_ready else "advisory",
                "model_version": "ceba-vision-v3" if is_ready else "ceba-vision-standby",
                "device": "ceba-ai",
                "detector_mode": det_mode,
                "detector_weights_found": has_roboflow,
                "classifier_mode": clf_mode,
                "classifier_weights_found": has_onnx,
                "tta_enabled": has_onnx,
                "classifier_classes": [item["display_name"] for item in BEEHEALTH_TAXONOMY],
            },
            headers=cors,
        )

    @app.get("/api/v1/image/analyses")
    @app.get("/api/v1/image/analyses/")
    @app.get("/api/image/analyses")
    async def list_image_analyses(
        request: Request,
        hive_id: Optional[str] = None,
        apiary_id: Optional[str] = None,
        limit: int = 8,
        offset: int = 0,
    ):
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")
        items = [x for x in _RECENT_ANALYSES if x.get("user_id") == uid]
        if hive_id:
            items = [x for x in items if x.get("hive_id") == hive_id]
        if apiary_id:
            items = [x for x in items if x.get("apiary_id") == apiary_id]
        sliced = [
            {k: v for k, v in row.items() if k != "user_id"}
            for row in items[offset : offset + max(1, min(limit, 50))]
        ]
        return JSONResponse(
            content={"total": len(items), "items": sliced},
            headers=strict_cors_headers(request),
        )

    @app.post("/api/v1/image/analyze")
    @app.post("/api/v1/image/analyze/")
    @app.post("/api/image/analyze")
    @app.post("/api/image/analyze/")
    async def analyze_hive_image(request: Request):
        cors = strict_cors_headers(request)
        started = time.perf_counter()
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")

        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"image_analyze:{uid}:{ip}", max_requests=25, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "Image analysis rate limit reached. Please wait a few minutes."},
                headers=cors,
            )

        raw_body = await request.body()
        if len(raw_body) > 10 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded payload exceeds the 10 MB limit."},
                headers=cors,
            )
        content_type = request.headers.get("content-type") or ""
        fields, files = _parse_multipart_without_deps(content_type, raw_body)

        image_file = next((f for f in files if f[0] in ("image", "file")), files[0] if files else None)
        if image_file is None or not image_file[3]:
            return JSONResponse(
                status_code=400,
                content={"detail": "No image file provided in multipart field 'image'."},
                headers=cors,
            )

        # 1. Forward to dedicated ML Vision microservice if ML_API_URL is configured
        proxied = await _proxy_to_ml_api(
            "/api/v1/image/analyze",
            method="POST",
            fields=fields,
            files=[image_file],
        )
        if proxied is not None:
            results = proxied.get("results") or {}
            if isinstance(proxied, dict) and "action_playbook" not in proxied:
                proxied["action_playbook"] = build_vision_playbook(
                    results.get("predicted_health_class") if isinstance(results, dict) else None,
                    confidence=float(results.get("confidence") or 0.0) if isinstance(results, dict) else 0.0,
                    disease_indicators=(
                        results.get("disease_indicators")
                        if isinstance(results, dict) and isinstance(results.get("disease_indicators"), list)
                        else []
                    ),
                    sensors_connected=False,
                    technical_details={
                        "analysis_id": proxied.get("analysis_id"),
                        "bee_count": results.get("bee_count") if isinstance(results, dict) else 0,
                        "varroa_count": results.get("varroa_count") if isinstance(results, dict) else 0,
                        "health_status": results.get("health_status") if isinstance(results, dict) else "Unknown",
                        "model_version": results.get("model_version") if isinstance(results, dict) else None,
                    },
                )
            _RECENT_ANALYSES.insert(
                0,
                {
                    "id": proxied.get("analysis_id") or f"ana_{uuid.uuid4().hex[:10]}",
                    "user_id": uid,
                    "bee_count": results.get("bee_count", 0),
                    "health_score": results.get("health_score", 0),
                    "health_status": results.get("health_status", "Unknown"),
                    "created_at": proxied.get("created_at") or datetime.now(timezone.utc).isoformat(),
                    "hive_id": fields.get("hive_id") or None,
                    "apiary_id": fields.get("apiary_id") or None,
                },
            )
            del _RECENT_ANALYSES[200:]
            return JSONResponse(content=proxied, headers=cors)

        # 2. Run Roboflow Serverless Detection (if ROBOFLOW_API_KEY set) + Gemini/Anthropic Vision in parallel
        _, _, mime_type, image_bytes = image_file
        analysis_type = fields.get("analysis_type") or "full"
        image_size = _get_image_dimensions(image_bytes)
        optical_quality = _evaluate_edge_optical_quality(image_bytes)

        import asyncio as _asyncio
        rf_task = _detect_with_roboflow_serverless(
            image_bytes, image_size=image_size, analysis_type=analysis_type
        )
        gm_task = _analyze_with_gemini_vision(image_bytes, mime_type, analysis_type=analysis_type)
        (rf_detections, rf_source, rf_annotated_url, rf_err), (gemini_parsed, used_model, gemini_err) = await _asyncio.gather(
            rf_task, gm_task
        )
        elapsed_ms = int((time.perf_counter() - started) * 1000)

        rf_varroa_dets = [d for d in rf_detections if _is_varroa_detection(d)]
        rf_bee_dets = [d for d in rf_detections if _is_bee_detection(d)]

        # If Roboflow returned real bounding-box detections, fuse them as authoritative localization + bee/mite counts
        if rf_detections and not isinstance(gemini_parsed, dict):
            caste_counts: Dict[str, int] = {}
            for d in rf_detections:
                caste_counts[d["label"]] = caste_counts.get(d["label"], 0) + 1
            caste_summary = ", ".join(f"{cnt} {lbl}" for lbl, cnt in caste_counts.items())
            mite_cnt = len(rf_varroa_dets)
            bee_cnt = len(rf_bee_dets)
            mites_per_100 = round((mite_cnt / max(1, bee_cnt)) * 100.0, 2) if mite_cnt else 0.0
            is_high_varroa = mite_cnt > 0 and (mites_per_100 >= 3.0 or mite_cnt >= 3)
            pred_cls = (
                "varroa_small_hive_beetles"
                if is_high_varroa
                else ("few_varroa_hive_beetles" if mite_cnt > 0 else "healthy")
            )
            h_status = "Critical" if is_high_varroa else ("Warning" if mite_cnt > 0 else "Healthy")
            h_score = max(25, 88 - mite_cnt * 12) if mite_cnt > 0 else 88
            gemini_parsed = {
                "bee_count": bee_cnt,
                "predicted_health_class": pred_cls,
                "health_status": h_status,
                "health_score": h_score,
                "confidence": round(sum(d["confidence"] for d in rf_detections) / len(rf_detections), 3),
                "health_probabilities": (
                    {"varroa_small_hive_beetles": 0.72, "few_varroa_hive_beetles": 0.18, "healthy": 0.06, "ant_problems": 0.02, "hive_being_robbed": 0.01, "missing_queen": 0.01}
                    if is_high_varroa
                    else (
                        {"few_varroa_hive_beetles": 0.65, "varroa_small_hive_beetles": 0.18, "healthy": 0.12, "ant_problems": 0.02, "hive_being_robbed": 0.02, "missing_queen": 0.01}
                        if mite_cnt > 0
                        else {"healthy": 0.88, "few_varroa_hive_beetles": 0.05, "varroa_small_hive_beetles": 0.02, "ant_problems": 0.02, "hive_being_robbed": 0.02, "missing_queen": 0.01}
                    )
                ),
                "disease_indicators": (
                    [
                        {
                            "disease": "Varroa destructor (Visible Mites)",
                            "probability": round(max(d["confidence"] for d in rf_varroa_dets), 3),
                            "affected_bees": [d["id"] for d in rf_varroa_dets],
                            "severity": "Critical" if is_high_varroa else "Medium",
                        }
                    ]
                    if mite_cnt > 0
                    else []
                ),
                "detections": [],
                "recommendations": [
                    f"[Visual Findings]: Ceba AI Vision localized {bee_cnt} bees and {mite_cnt} Varroa mites ({caste_summary}).",
                    (
                        f"[Varroa & IPM Protocol]: {mite_cnt} visible Varroa mite(s) detected (~{mites_per_100}% visible rate across {max(1, bee_cnt)} bees). Perform an immediate 300-bee alcohol/soap wash (<2% low, 2-3% caution, >3% treatment required; COLOSS BEEBOOK) and plan organic oxalic/formic IPM."
                        if mite_cnt > 0
                        else "[Varroa & IPM Protocol]: 0 visible mites flagged in this frame. Still perform a confirmatory 300-bee alcohol/soap wash (<2% low, 2-3% caution, >3% treatment required; COLOSS BEEBOOK)."
                    ),
                    "[East African Biosecurity]: Inspect A. m. scutellata hives early morning (06:30-09:00) and maintain shaded water floats within 30 m.",
                ],
            }

        combined_err = "; ".join(e for e in (gemini_err, rf_err) if e) or None
        model_tag = "ceba-vision-v3"
        response_payload = _build_analysis_response(
            parsed=gemini_parsed,
            processing_ms=elapsed_ms,
            model_version=model_tag,
            fallback_error=combined_err,
            image_size=image_size,
            optical_quality=optical_quality,
        )
        # Truthful HTTP 503 when no inference backend succeeded (never HTTP 200 completed)
        if not response_payload.get("success"):
            return JSONResponse(status_code=503, content=response_payload, headers=cors)
        if combined_err:
            logger.warning("Partial vision screening backend error (analysis_id=%s): %s", response_payload.get("analysis_id"), combined_err)

        if rf_annotated_url:
            response_payload["annotated_image_url"] = rf_annotated_url
        if rf_detections and isinstance(response_payload.get("results"), dict):
            res_obj = response_payload["results"]
            res_obj["detections"] = rf_detections
            res_obj["bee_count"] = max(
                int(res_obj.get("bee_count") or 0),
                len(rf_bee_dets),
            )
            if rf_varroa_dets:
                mite_cnt = len(rf_varroa_dets)
                bee_cnt = max(1, int(res_obj["bee_count"]))
                mites_per_100 = round((mite_cnt / bee_cnt) * 100.0, 2)
                res_obj["varroa_count"] = mite_cnt
                res_obj["varroa_rate_pct"] = mites_per_100
                indicators = list(res_obj.get("disease_indicators") or [])
                if not any("varroa" in str(ind.get("disease", "")).lower() for ind in indicators):
                    indicators.insert(
                        0,
                        {
                            "disease": "Varroa destructor (Visible Mites)",
                            "probability": round(max(d["confidence"] for d in rf_varroa_dets), 3),
                            "affected_bees": [d["id"] for d in rf_varroa_dets],
                            "severity": "Critical" if (mites_per_100 >= 3.0 or mite_cnt >= 3) else "Medium",
                        },
                    )
                    res_obj["disease_indicators"] = indicators
                if res_obj.get("health_status") == "Healthy":
                    res_obj["health_status"] = "Critical" if (mites_per_100 >= 3.0 or mite_cnt >= 3) else "Warning"
            # Recompute scientific_metrics AFTER Roboflow fusion so ILE/CI/COLOSS tier stay consistent (P0-R5)
            fused_metrics = _compute_scientific_metrics(
                detections=res_obj["detections"],
                bee_count=int(res_obj.get("bee_count") or 0),
                probs=res_obj.get("health_probabilities") or {},
                optical_quality=optical_quality,
            )
            res_obj["scientific_metrics"] = fused_metrics
            res_obj["bee_count"] = int(fused_metrics["sample_size_n"])
            res_obj["varroa_count"] = len(rf_varroa_dets)
            res_obj["varroa_rate_pct"] = fused_metrics["varroa_ile_pct"]
            fused_pred_cls = res_obj.get("predicted_health_class")
            if rf_varroa_dets and fused_pred_cls == "healthy":
                fused_rate = float(fused_metrics.get("varroa_ile_pct") or 0.0)
                fused_pred_cls = (
                    "varroa_small_hive_beetles"
                    if (fused_rate >= 3.0 or len(rf_varroa_dets) >= 3)
                    else "few_varroa_hive_beetles"
                )
            response_payload["action_playbook"] = build_vision_playbook(
                fused_pred_cls,
                confidence=float(res_obj.get("confidence") or 0.0),
                disease_indicators=res_obj.get("disease_indicators") or [],
                sensors_connected=False,
                technical_details={
                    "analysis_id": response_payload.get("analysis_id"),
                    "bee_count": res_obj["bee_count"],
                    "varroa_count": res_obj["varroa_count"],
                    "varroa_rate_pct": res_obj["varroa_rate_pct"],
                    "health_status": res_obj.get("health_status"),
                    "health_score": res_obj.get("health_score"),
                    "model_version": res_obj.get("model_version"),
                },
            )

        res = response_payload["results"]
        _RECENT_ANALYSES.insert(
            0,
            {
                "id": response_payload["analysis_id"],
                "user_id": uid,
                "bee_count": res["bee_count"],
                "health_score": res["health_score"],
                "health_status": res["health_status"],
                "created_at": response_payload["created_at"],
                "hive_id": fields.get("hive_id") or None,
                "apiary_id": fields.get("apiary_id") or None,
            },
        )
        del _RECENT_ANALYSES[200:]
        return JSONResponse(content=response_payload, headers=cors)

    @app.post("/api/v1/image/classify-crop")
    @app.post("/api/v1/image/classify-crop/")
    @app.post("/api/v1/image/explain-crop")
    @app.post("/api/v1/image/explain-crop/")
    async def classify_or_explain_crop(request: Request):
        cors = strict_cors_headers(request)
        started = time.perf_counter()
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")

        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"image_crop:{uid}:{ip}", max_requests=40, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "Crop classification rate limit reached. Please wait a few minutes."},
                headers=cors,
            )

        raw_body = await request.body()
        if len(raw_body) > 10 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded payload exceeds the 10 MB limit."},
                headers=cors,
            )
        content_type = request.headers.get("content-type") or ""
        fields, files = _parse_multipart_without_deps(content_type, raw_body)

        image_file = next((f for f in files if f[0] in ("image", "file")), files[0] if files else None)
        if image_file is None or not image_file[3]:
            return JSONResponse(
                status_code=400,
                content={"detail": "No image file provided in multipart field 'image'."},
                headers=cors,
            )

        is_explain = "explain-crop" in request.url.path
        target_path = "/api/v1/image/explain-crop" if is_explain else "/api/v1/image/classify-crop"
        proxied = await _proxy_to_ml_api(target_path, method="POST", fields=fields, files=[image_file])
        if proxied is not None:
            return JSONResponse(content=proxied, headers=cors)

        _, _, mime_type, image_bytes = image_file
        parsed, used_model, gemini_err = await _analyze_with_gemini_vision(
            image_bytes, mime_type, analysis_type="health_only"
        )
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        if not isinstance(parsed, dict):
            if gemini_err:
                logger.warning("Crop classification vision backend failed: %s", gemini_err)
            return JSONResponse(
                status_code=503,
                content={
                    "detail": (
                        "Vision screening backend is temporarily unavailable."
                        if gemini_err
                        else "Crop classification backend is unavailable or not configured."
                    ),
                    "processing_time_ms": elapsed_ms,
                },
                headers=cors,
            )

        built = _build_analysis_response(
            parsed,
            processing_ms=elapsed_ms,
            model_version=f"beehealth-v3.0-{used_model}" if used_model else "beehealth-v3.0-vision",
            fallback_error=gemini_err,
        )
        res = built["results"]
        pred_cls = res.get("predicted_health_class")
        if not pred_cls:
            return JSONResponse(
                status_code=503,
                content={"detail": "Vision classifier returned no valid health class.", "processing_time_ms": elapsed_ms},
                headers=cors,
            )
        payload: Dict[str, Any] = {
            "predicted_class": pred_cls,
            "display_label": res.get("predicted_health_display_name") or pred_cls,
            "confidence": res.get("confidence", 0.0),
            "probabilities": res.get("health_probabilities") or {k: 0.0 for k in TAXONOMY_BY_KEY},
            "tta_enabled": False,
            "classifier_mode": res.get("model_version", "beehealth-v3.0-edge"),
            "processing_time_ms": elapsed_ms,
        }
        if is_explain:
            payload["heatmap_data_url"] = ""
            payload["explanation_method"] = "Grad-CAM requires ML_API_URL PyTorch backend"
        return JSONResponse(content=payload, headers=cors)

    @app.post("/api/v1/image/track-sequence")
    @app.post("/api/v1/image/track-sequence/")
    async def track_entrance_sequence(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")

        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"image_track:{uid}:{ip}", max_requests=15, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "Entrance tracking rate limit reached. Please wait a few minutes."},
                headers=cors,
            )

        raw_body = await request.body()
        if len(raw_body) > 25 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded burst payload exceeds the 25 MB limit."},
                headers=cors,
            )
        content_type = request.headers.get("content-type") or ""
        fields, files = _parse_multipart_without_deps(content_type, raw_body)

        proxied = await _proxy_to_ml_api("/api/v1/image/track-sequence", method="POST", fields=fields, files=files)
        if proxied is not None:
            return JSONResponse(content=proxied, headers=cors)

        return JSONResponse(
            status_code=503,
            content={
                "detail": "Multi-frame entrance tracking requires the dedicated ML Vision microservice (configure ML_API_URL)."
            },
            headers=cors,
        )

    @app.post("/api/v1/image/framesense")
    @app.post("/api/v1/image/framesense/")
    @app.post("/api/image/framesense")
    async def analyze_framesense_endpoint(request: Request):
        """
        BeeYield FrameSense 4-Layer AI Endpoint:
        Detects comb presence, queen cells vs. queen cups, and worker/drone/queen bee
        bounding boxes (normalized 0..1) via Gemini/Anthropic Vision to fuse with on-device
        hexagonal comb-cell dot classification.
        """
        cors = strict_cors_headers(request)
        started = time.perf_counter()
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")

        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"image_framesense:{uid}:{ip}", max_requests=25, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "FrameSense rate limit reached. Please wait a few minutes."},
                headers=cors,
            )

        raw_body = await request.body()
        if len(raw_body) > 10 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded payload exceeds the 10 MB limit."},
                headers=cors,
            )
        content_type = request.headers.get("content-type") or ""
        fields, files = _parse_multipart_without_deps(content_type, raw_body)

        image_file = next((f for f in files if f[0] in ("image", "file")), files[0] if files else None)
        if image_file is None or not image_file[3]:
            return JSONResponse(
                status_code=400,
                content={"detail": "No image file provided in multipart field 'image'."},
                headers=cors,
            )

        _, _, mime_type, image_bytes = image_file
        safe_mime = mime_type if mime_type in ("image/jpeg", "image/png", "image/webp") else "image/jpeg"
        gemini_keys = _get_gemini_keys()
        has_anthropic = _has_anthropic_key()
        if not gemini_keys and not has_anthropic:
            return JSONResponse(
                content={
                    "ai_enhanced": False,
                    "comb_found": None,
                    "queen_cells": [],
                    "bee_boxes": [],
                    "ai_summary": "On-device FrameSense active. Standard frame screening is ready.",
                    "processing_time_ms": int((time.perf_counter() - started) * 1000),
                },
                headers=cors,
            )

        fs_prompt = (
            "You are BeeYield FrameSense, an apicultural computer-vision detector following Liebefeld & COLOSS BEEBOOK standards.\n"
            "Analyze this beehive frame photo and return ONLY valid JSON with normalized coordinates in [0.0, 1.0]:\n"
            "{\n"
            '  "comb_found": <bool, true only if actual beeswax honeycomb is clearly visible; false for hive lids/grass/gloves>,\n'
            '  "queen_cells": [{"x1": <float>, "y1": <float>, "x2": <float>, "y2": <float>, "kind": <"queen_cell"|"queen_cup">, "confidence": <float 0..1>}],\n'
            '  "bee_boxes": [{"x1": <float>, "y1": <float>, "x2": <float>, "y2": <float>, "caste": <"worker"|"drone"|"queen">, "confidence": <float 0..1>}],\n'
            '  "ai_summary": <1-2 sentence scientific summary of brood coverage, honey/pollen reserves, queen-cell swarm risk, and bee population>\n'
            "}\n"
            "Rules: Return up to 80 clearly visible bees in `bee_boxes` (tight bounding boxes around each bee). "
            "Only include `queen_cells` if real protruding peanut-shaped queen cells or empty queen cups are visible. "
            "All coordinates must satisfy 0.0 <= x1 < x2 <= 1.0 and 0.0 <= y1 < y2 <= 1.0."
        )

        img_b64 = base64.b64encode(image_bytes).decode("ascii")
        models = _get_gemini_vision_models()
        parsed: Optional[Dict[str, Any]] = None
        used_model = "gemini-2.5-flash"
        deadline = time.perf_counter() + 18.0

        if gemini_keys:
            async with httpx.AsyncClient(timeout=12.0) as client:
                for gkey in gemini_keys:
                    for gmodel in models:
                        remaining = deadline - time.perf_counter()
                        if remaining <= 1.5:
                            break
                        try:
                            gen_cfg: Dict[str, Any] = {
                                "temperature": 0.15,
                                "maxOutputTokens": 4096,
                                "responseMimeType": "application/json",
                            }
                            if gmodel.startswith("gemini-2.5-flash"):
                                gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
                            resp = await client.post(
                                f"https://generativelanguage.googleapis.com/v1beta/models/{gmodel}:generateContent",
                                params={"key": gkey},
                                timeout=min(12.0, remaining),
                                json={
                                    "contents": [
                                        {
                                            "parts": [
                                                {"text": fs_prompt},
                                                {"inline_data": {"mime_type": safe_mime, "data": img_b64}},
                                            ]
                                        }
                                    ],
                                    "generationConfig": gen_cfg,
                                },
                            )
                            if resp.status_code != 200:
                                continue
                            data = resp.json()
                            parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                            text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict) and not p.get("thought"))
                            cand = _extract_json_object(text)
                            if isinstance(cand, dict):
                                parsed = cand
                                used_model = gmodel
                                break
                        except Exception as exc:
                            logger.warning("FrameSense Gemini (%s) failed: %s", gmodel, exc)
                    if parsed is not None or (deadline - time.perf_counter()) <= 1.5:
                        break

        if parsed is None and has_anthropic:
            ant_parsed, ant_model, _ = await _analyze_with_anthropic_vision(image_bytes, safe_mime, fs_prompt)
            if isinstance(ant_parsed, dict):
                parsed = ant_parsed
                used_model = ant_model or "claude-vision"

        def _clean_boxes(raw_list: Any, kind_key: str, allowed_vals: Tuple[str, ...]) -> List[Dict[str, Any]]:
            cleaned: List[Dict[str, Any]] = []
            if not isinstance(raw_list, list):
                return cleaned
            for item in raw_list[:90]:
                if not isinstance(item, dict):
                    continue
                try:
                    x1 = max(0.0, min(1.0, float(item.get("x1", 0.0))))
                    y1 = max(0.0, min(1.0, float(item.get("y1", 0.0))))
                    x2 = max(0.0, min(1.0, float(item.get("x2", 0.0))))
                    y2 = max(0.0, min(1.0, float(item.get("y2", 0.0))))
                    conf = max(0.0, min(1.0, float(item.get("confidence", 0.8))))
                    val = str(item.get(kind_key, allowed_vals[0])).lower()
                    if val not in allowed_vals:
                        val = allowed_vals[0]
                    if x2 > x1 and y2 > y1:
                        cleaned.append(
                            {
                                "x1": round(x1, 4),
                                "y1": round(y1, 4),
                                "x2": round(x2, 4),
                                "y2": round(y2, 4),
                                kind_key: val,
                                "confidence": round(conf, 2),
                            }
                        )
                except Exception as exc:
                    logger.debug("Skipping malformed FrameSense box: %s", exc)
                    continue
            return cleaned

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        if parsed is None:
            return JSONResponse(
                content={
                    "ai_enhanced": False,
                    "comb_found": None,
                    "queen_cells": [],
                    "bee_boxes": [],
                    "ai_summary": "Cloud AI unavailable — displaying instant on-device FrameSense 4-layer analysis.",
                    "processing_time_ms": elapsed_ms,
                },
                headers=cors,
            )

        return JSONResponse(
            content={
                "ai_enhanced": True,
                "model": used_model,
                "comb_found": bool(parsed.get("comb_found", True)),
                "queen_cells": _clean_boxes(parsed.get("queen_cells"), "kind", ("queen_cell", "queen_cup")),
                "bee_boxes": _clean_boxes(parsed.get("bee_boxes"), "caste", ("worker", "drone", "queen")),
                "ai_summary": str(parsed.get("ai_summary") or ""),
                "processing_time_ms": elapsed_ms,
            },
            headers=cors,
        )

    @app.post("/api/v1/analyze/comb")
    @app.post("/api/v1/analyze/comb/")
    @app.post("/api/analyze/comb")
    @app.post("/api/analyze/comb/")
    async def analyze_comb_proxy(request: Request):
        """
        Vercel-safe proxy for FrameSense v3 3-pass comb analysis (`POST /api/v1/analyze/comb`).
        Pure-Python dimension gating determines Mode A (<1600 px) vs Mode B (>=1600 px).
        Proxies multipart uploads to ML_API_URL with a hard 9.0s timeout; returns honest
        HTTP 503 (zero fabricated scores/counts) when ML_API_URL is unconfigured/unreachable.
        """
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_image_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user.get("id") or "")

        ip = (
            (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
            or (request.client.host if request.client else "")
            or "unknown"
        )
        if not check_rate_limit(f"analyze_comb:{uid}:{ip}", max_requests=25, window_seconds=900):
            return JSONResponse(
                status_code=429,
                content={"detail": "Comb analysis rate limit reached. Please wait a few minutes."},
                headers=cors,
            )

        raw_body = await request.body()
        if len(raw_body) > 10 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded payload exceeds the 10 MB limit."},
                headers=cors,
            )

        content_type = request.headers.get("content-type") or ""
        fields, files = _parse_multipart_without_deps(content_type, raw_body)
        image_file = next((f for f in files if f[0] in ("image", "file")), files[0] if files else None)
        if image_file is None or not image_file[3]:
            return JSONResponse(
                status_code=400,
                content={"detail": "No image file provided in multipart field 'image'."},
                headers=cors,
            )

        _, filename, mime_type, image_bytes = image_file
        if len(image_bytes) > 10 * 1024 * 1024:
            return JSONResponse(
                status_code=413,
                content={"detail": "Uploaded image exceeds the 10 MB limit."},
                headers=cors,
            )

        raw_force_mode = (fields.get("force_mode") or "").strip().lower()
        if raw_force_mode not in ("", "mode_a", "mode_b"):
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid force_mode. Allowed values: mode_a, mode_b."},
                headers=cors,
            )

        raw_hive_type = (fields.get("hive_type") or "ktbh").strip().lower()
        if raw_hive_type not in ("langstroth", "ktbh", "log"):
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid hive_type. Allowed values: langstroth, ktbh, log."},
                headers=cors,
            )

        dims = _get_image_dimensions(image_bytes)
        if raw_force_mode in ("mode_a", "mode_b"):
            pipeline_mode = raw_force_mode
        elif dims is not None:
            pipeline_mode = "mode_b" if max(dims[0], dims[1]) >= 1600 else "mode_a"
        else:
            pipeline_mode = "mode_a"

        resolution_mode = "hd" if pipeline_mode == "mode_b" else "standard"
        target_status: Dict[str, str] = {
            "varroa_mite": "evaluated" if pipeline_mode == "mode_b" else "INSUFFICIENT_RESOLUTION",
            "eggs": "evaluated" if pipeline_mode == "mode_b" else "INSUFFICIENT_RESOLUTION",
            "abnormal_larva": "evaluated" if pipeline_mode == "mode_b" else "INSUFFICIENT_RESOLUTION",
        }

        ml_base = (os.environ.get("ML_API_URL") or "").strip().rstrip("/")
        if not ml_base:
            return JSONResponse(
                status_code=503,
                content={
                    "available": False,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "target_status": target_status,
                    "error": "FrameSense v3 ML service is not configured in this deployment.",
                },
                headers=cors,
            )

        url = f"{ml_base}/api/v1/analyze/comb"
        proxy_headers: Dict[str, str] = {}
        ml_api_key = (os.environ.get("ML_API_KEY") or "").strip()
        if ml_api_key:
            proxy_headers["Authorization"] = f"Bearer {ml_api_key}"
            proxy_headers["X-API-Key"] = ml_api_key
        internal_token = (os.environ.get("FRAMESENSE_INTERNAL_TOKEN") or "").strip()
        if internal_token:
            proxy_headers["X-Internal-Token"] = internal_token

        try:
            async with httpx.AsyncClient(timeout=9.0) as client:
                post_kwargs: Dict[str, Any] = {
                    "data": fields,
                    "files": [("image", (filename or "comb.jpg", image_bytes, mime_type or "image/jpeg"))],
                }
                if proxy_headers:
                    post_kwargs["headers"] = proxy_headers
                resp = await client.post(url, **post_kwargs)
        except httpx.TimeoutException:
            logger.warning("ML_API_URL /api/v1/analyze/comb timed out after 9.0s")
            return JSONResponse(
                status_code=503,
                content={
                    "available": False,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "target_status": target_status,
                    "error": "FrameSense v3 ML service timed out.",
                },
                headers=cors,
            )
        except httpx.RequestError as exc:
            logger.warning("ML_API_URL /api/v1/analyze/comb unreachable: %s", type(exc).__name__)
            return JSONResponse(
                status_code=503,
                content={
                    "available": False,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "target_status": target_status,
                    "error": "FrameSense v3 ML service is unreachable.",
                },
                headers=cors,
            )
        except Exception as exc:
            logger.warning("ML_API_URL /api/v1/analyze/comb proxy error: %s", type(exc).__name__)
            return JSONResponse(
                status_code=503,
                content={
                    "available": False,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "target_status": target_status,
                    "error": "FrameSense v3 ML service is unavailable.",
                },
                headers=cors,
            )

        if resp.status_code >= 500:
            logger.warning("ML_API_URL /api/v1/analyze/comb returned HTTP %s", resp.status_code)
            return JSONResponse(
                status_code=503,
                content={
                    "available": False,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "target_status": target_status,
                    "error": "FrameSense v3 ML service encountered an upstream error.",
                },
                headers=cors,
            )

        try:
            body = resp.json()
        except Exception:
            body = {"detail": "Upstream ML service returned a non-JSON response."}

        if not isinstance(body, dict):
            body = {"data": body}

        return JSONResponse(status_code=resp.status_code, content=body, headers=cors)
