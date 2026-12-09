"""
Vercel-native BeeYield BeeHealthAI v2.0 Image Model Status Endpoint.

Provides:
  - GET /api/v1/image/model-status (and /api/image/model-status)
    Returns the locked 6-class BeeImage taxonomy, whether a trained BeeHealthAI v2.0
    ONNX checkpoint (`beehealth_v2.onnx`) is deployed, verified cross-validation
    metrics strictly when present in a sibling `.meta.json` or `cv_summary.json`
    (never fabricated), PRD v2.0 quantitative targets, and the mandatory
    Scientific Limitations Disclosure.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse

logger = logging.getLogger("beeyield.image_edge")

IMAGE_EDGE_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "*",
}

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

LIMITATIONS_DISCLOSURE = (
    "Scientific Limitations Disclosure: High stratified cross-validation accuracy on the public "
    "BeeImage dataset (controlled photography) does NOT guarantee equivalent field performance "
    "across East African Apis mellifera scutellata colonies, varied lighting, or mobile motion blur "
    "without local external validation and fine-tuning. Outputs are screening advisories and do not "
    "replace physical brood inspection, mite washes, or veterinary apicultural diagnosis."
)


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

    return {
        "system": "BeeHealthAI",
        "package_version": "2.0.0",
        "dataset_foundation": "BeeImage (Jenny Yang, 2018)",
        "onnx_deployed": deployed_path is not None,
        "onnx_filename": deployed_path.name if deployed_path is not None else None,
        "backbone": backbone,
        "tta_views": tta_views,
        "ml_api_configured": bool((os.environ.get("ML_API_URL") or "").strip()),
        "verified_cv_metrics": verified_cv_metrics,
        "prd_targets": {
            "weighted_f1": 0.97,
            "accuracy": 0.98,
            "min_class_f1": 0.85,
            "yolo_varroa_map50": 0.90,
            "gpu_latency_ms": 200,
            "cpu_latency_ms": 1000,
        },
        "taxonomy": BEEHEALTH_TAXONOMY,
        "limitations_disclosure": LIMITATIONS_DISCLOSURE,
    }


def register_image_edge_routes(app: FastAPI) -> None:
    """Mount BeeHealthAI v2.0 image model provenance & taxonomy status routes."""

    @app.get("/api/v1/image/model-status")
    @app.get("/api/image/model-status")
    async def image_model_status():
        return JSONResponse(content=_load_beehealth_status(), headers=IMAGE_EDGE_CORS_HEADERS)
