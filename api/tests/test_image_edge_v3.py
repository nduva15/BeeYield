"""
Tests for BeeVision v3.0 Edge API (`api/_image_edge.py`),
Backend Image Analysis Service (`backend/app/services/image_analysis_service.py`),
and Schema Parity (`backend/app/schemas/image_analysis.py`).
"""

from __future__ import annotations

import asyncio
import io
from pathlib import Path
import sys
from types import SimpleNamespace
from typing import Any, Dict, List

from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
from pydantic import ValidationError
import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

import api._image_edge as edge_mod  # noqa: E402
from api._security_guards import _RATE_LIMIT_BUCKETS  # noqa: E402
from app.schemas.image_analysis import (  # noqa: E402
    AnalysisResults,
    ImageAnalysisResponse,
)
import app.services.image_analysis_service as svc_mod  # noqa: E402
from app.services.image_analysis_service import (  # noqa: E402
    BEEHEALTH_CLASSES,
    ImageAnalysisService,
    normalize_beehealth_label,
)


def _make_textured_comb_jpeg(
    width: int = 320,
    height: int = 240,
    exif_orientation: int | None = None,
) -> bytes:
    """Create a sharp, warm honeycomb-like RGB JPEG with optional EXIF orientation."""
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    arr = np.zeros((height, width, 3), dtype=np.uint8)
    arr[:, :, 0] = (120 + 75 * pattern).astype(np.uint8)
    arr[:, :, 1] = (88 + 55 * pattern).astype(np.uint8)
    arr[:, :, 2] = (32 + 20 * pattern).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    buf = io.BytesIO()
    if exif_orientation is not None:
        exif = img.getexif()
        exif[274] = exif_orientation  # Orientation tag
        img.save(buf, format="JPEG", quality=92, exif=exif)
    else:
        img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _make_uniform_jpeg(width: int = 160, height: int = 120, color: tuple[int, int, int] = (120, 120, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buf, format="JPEG", quality=90)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 1. api/_image_edge.py unit & endpoint tests
# ---------------------------------------------------------------------------


def test_edge_optical_quality_sharp_blur_and_none() -> None:
    sharp_bytes = _make_textured_comb_jpeg()
    sharp_res = edge_mod._evaluate_edge_optical_quality(sharp_bytes)
    assert sharp_res["gate_evaluated"] is True
    assert sharp_res["gate_passed"] is True
    assert sharp_res["sharpness_tenengrad"] >= 38.0
    assert sharp_res["glare_pct"] <= 12.0
    assert sharp_res["shadow_pct"] <= 25.0
    assert 0.0 <= sharp_res["quality_score"] <= 1.0
    assert sharp_res["warnings"] == []

    flat_bytes = _make_uniform_jpeg(color=(128, 128, 128))
    blur_res = edge_mod._evaluate_edge_optical_quality(flat_bytes)
    assert blur_res["gate_evaluated"] is True
    assert blur_res["gate_passed"] is False
    assert blur_res["sharpness_tenengrad"] < 38.0
    assert any("Sharpness" in w for w in blur_res["warnings"])

    # When no bytes / runtime unavailable, MUST NOT fake gate_passed=True
    none_res = edge_mod._evaluate_edge_optical_quality(None)
    assert none_res["gate_evaluated"] is False
    assert none_res["gate_passed"] is None
    assert none_res["quality_score"] is None


def test_edge_image_dimensions_respects_exif_transpose() -> None:
    # Raw 320x240 image with EXIF Orientation=6 (90 deg CW) -> transposed dimensions (240, 320)
    rotated = _make_textured_comb_jpeg(width=320, height=240, exif_orientation=6)
    dims = edge_mod._get_image_dimensions(rotated)
    assert dims == (240, 320)


def test_edge_bee_only_varroa_ile_and_coloss_tiers() -> None:
    assert edge_mod._is_bee_detection({"label": "Healthy Bee", "health": "Healthy"}) is True
    assert edge_mod._is_bee_detection({"label": "Pollen Bee", "health": "Pollen Bee"}) is True
    assert edge_mod._is_bee_detection({"label": "Varroa Mite", "health": "Varroa Mite"}) is False
    assert edge_mod._is_bee_detection({"label": "Small Hive Beetle", "health": "SHB"}) is False
    assert edge_mod._is_bee_detection({"label": "Brood Comb", "health": "Comb"}) is False

    # 10 bees + 1 Varroa mite + 2 non-bee boxes (SHB, Ant) -> denominator must be 10 (NOT 13)
    detections: List[Dict[str, Any]] = [
        {"id": i + 1, "label": "Healthy Bee", "health": "Healthy", "confidence": 0.9, "bbox": {"x": 0, "y": 0, "width": 20, "height": 20}}
        for i in range(10)
    ]
    detections.append({"id": 11, "label": "Varroa Mite", "health": "Varroa Mite", "confidence": 0.85, "bbox": {"x": 5, "y": 5, "width": 6, "height": 6}})
    detections.append({"id": 12, "label": "Small Hive Beetle", "health": "SHB", "confidence": 0.8, "bbox": {"x": 10, "y": 10, "width": 8, "height": 8}})
    detections.append({"id": 13, "label": "Ant", "health": "Ant", "confidence": 0.75, "bbox": {"x": 15, "y": 15, "width": 5, "height": 5}})

    opt = edge_mod._evaluate_edge_optical_quality(None)
    probs = {"healthy": 0.7, "varroa_small_hive_beetles": 0.2, "few_varroa_hive_beetles": 0.1}
    metrics = edge_mod._compute_scientific_metrics(detections=detections, bee_count=0, probs=probs, optical_quality=opt)

    assert metrics["sample_size_n"] == 10
    assert metrics["varroa_ile_pct"] == 10.0  # 1/10 * 100
    lo, hi = metrics["varroa_ci_95_pct"]
    assert 0.0 <= lo <= 10.0 <= hi <= 100.0
    assert "Tier 3" in metrics["coloss_tier"]
    assert metrics["sample_size_warning"] is not None
    assert 0.0 < metrics["normalized_entropy"] <= 1.0

    # Tier 2 check (2.5% = 1 mite / 40 bees) -> no small-sample warning since n=40 >= 30
    dets_40 = [
        {"id": i + 1, "label": "Healthy Bee", "health": "Healthy", "confidence": 0.9, "bbox": {"x": 0, "y": 0, "width": 20, "height": 20}}
        for i in range(40)
    ] + [{"id": 41, "label": "Varroa Mite", "health": "Varroa Mite", "confidence": 0.88, "bbox": {"x": 2, "y": 2, "width": 6, "height": 6}}]
    m_t2 = edge_mod._compute_scientific_metrics(detections=dets_40, bee_count=40, probs={"healthy": 1.0}, optical_quality=opt)
    assert m_t2["sample_size_n"] == 40
    assert m_t2["varroa_ile_pct"] == 2.5
    assert "Tier 2" in m_t2["coloss_tier"]
    assert m_t2["sample_size_warning"] is None

    # Tier 1 check (0%)
    m_t1 = edge_mod._compute_scientific_metrics(detections=dets_40[:-1], bee_count=40, probs={"healthy": 1.0}, optical_quality=opt)
    assert m_t1["varroa_ile_pct"] == 0.0
    assert "Tier 1" in m_t1["coloss_tier"]


def test_edge_response_schema_parity_with_backend_pydantic() -> None:
    parsed = {
        "bee_count": 4,
        "predicted_health_class": "few_varroa_hive_beetles",
        "health_status": "Warning",
        "health_score": 68,
        "confidence": 0.84,
        "health_probabilities": {
            "healthy": 0.12,
            "varroa_small_hive_beetles": 0.10,
            "ant_problems": 0.02,
            "few_varroa_hive_beetles": 0.72,
            "hive_being_robbed": 0.02,
            "missing_queen": 0.02,
        },
        "disease_indicators": [
            {"disease": "Varroa Mite", "probability": 0.81, "affected_bees": [], "severity": "Medium"}
        ],
        "detections": [
            {"label": "Healthy Bee", "health": "Healthy Bee", "confidence": 0.92, "box_2d": [100, 100, 300, 300]},
            {"label": "Varroa Mite", "health": "Varroa Mite", "confidence": 0.81, "box_2d": [140, 140, 180, 180]},
        ],
        "recommendations": ["[Varroa & IPM Protocol]: Run 300-bee wash."],
    }
    opt = edge_mod._evaluate_edge_optical_quality(_make_textured_comb_jpeg())
    payload = edge_mod._build_analysis_response(
        parsed=parsed,
        processing_ms=42,
        model_version="beehealth-v3.0-test",
        image_size=(320, 240),
        optical_quality=opt,
    )
    # Direct Pydantic schema parity verification against backend/app/schemas/image_analysis.py
    validated = ImageAnalysisResponse.model_validate(payload)
    assert validated.success is True
    assert validated.status == "completed"
    assert validated.results.predicted_health_class == "few_varroa_hive_beetles"
    assert validated.results.varroa_count == 1
    assert validated.results.optical_quality is not None
    assert validated.results.scientific_metrics is not None
    # Indicator affected_bees should be auto-linked to detection id=2 (Varroa Mite)
    assert validated.results.disease_indicators[0].affected_bees == [2]

    # Truthful failure payload (parsed=None) also validates cleanly against ImageAnalysisResponse
    failed_payload = edge_mod._build_analysis_response(
        parsed=None,
        processing_ms=15,
        model_version="beehealth-v3.0-edge",
        fallback_error="Upstream timeout",
        optical_quality=opt,
    )
    failed_validated = ImageAnalysisResponse.model_validate(failed_payload)
    assert failed_validated.success is False
    assert failed_validated.status == "failed"
    assert failed_validated.results.health_status == "Unknown"
    assert failed_validated.results.model_version == "beehealth-v3.0-edge-unavailable"


def test_edge_analyze_endpoint_503_on_unavailable_and_roboflow_fusion(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()

    async def _fake_user(_req):
        return {"id": "user-test-1", "email": "farmer@beeyield.com"}, None

    async def _no_proxy(*_args, **_kwargs):
        return None

    async def _no_rf(*_args, **_kwargs):
        return [], None, None, None

    async def _no_gemini(*_args, **_kwargs):
        return None, None, "No API key"

    monkeypatch.setattr(edge_mod, "require_verified_user", _fake_user)
    monkeypatch.setattr(edge_mod, "_proxy_to_ml_api", _no_proxy)
    monkeypatch.setattr(edge_mod, "_detect_with_roboflow_serverless", _no_rf)
    monkeypatch.setattr(edge_mod, "_analyze_with_gemini_vision", _no_gemini)

    app = FastAPI()
    edge_mod.register_image_edge_routes(app)
    client = TestClient(app)

    img_bytes = _make_textured_comb_jpeg()

    # 1. Missing backend -> MUST return HTTP 503 (never HTTP 200 completed)
    resp_503 = client.post(
        "/api/v1/image/analyze",
        files={"image": ("hive.jpg", img_bytes, "image/jpeg")},
        data={"analysis_type": "full"},
    )
    assert resp_503.status_code == 503
    body_503 = resp_503.json()
    assert body_503["success"] is False
    assert body_503["status"] == "failed"

    # 2. classify-crop when unavailable -> HTTP 503
    crop_503 = client.post(
        "/api/v1/image/classify-crop",
        files={"image": ("crop.jpg", img_bytes, "image/jpeg")},
    )
    assert crop_503.status_code == 503

    # 3. Missing image field -> HTTP 400
    resp_400 = client.post(
        "/api/v1/image/analyze",
        data={"analysis_type": "full"},
    )
    assert resp_400.status_code == 400

    # 4. Roboflow fusion path recomputes scientific_metrics cleanly & matches ImageAnalysisResponse
    async def _mock_rf(*_args, **_kwargs):
        dets = [
            {"id": 1, "label": "Healthy Bee", "health": "Healthy Bee", "confidence": 0.91, "health_confidence": 0.91, "bbox": {"x": 10, "y": 10, "width": 50, "height": 40}},
            {"id": 2, "label": "Pollen Bee", "health": "Pollen Bee", "confidence": 0.89, "health_confidence": 0.89, "bbox": {"x": 80, "y": 20, "width": 52, "height": 42}},
            {"id": 3, "label": "Varroa Mite", "health": "Varroa Mite", "confidence": 0.86, "health_confidence": 0.86, "bbox": {"x": 22, "y": 24, "width": 10, "height": 8}},
        ]
        return dets, "roboflow:varroa-mite-detec/5", "data:image/jpeg;base64,/9j/4AAQ", None

    monkeypatch.setattr(edge_mod, "_detect_with_roboflow_serverless", _mock_rf)
    resp_ok = client.post(
        "/api/v1/image/analyze",
        files={"image": ("hive.jpg", img_bytes, "image/jpeg")},
        data={"analysis_type": "full", "hive_id": "hive-ke-1"},
    )
    assert resp_ok.status_code == 200
    body_ok = resp_ok.json()
    validated = ImageAnalysisResponse.model_validate(body_ok)
    assert validated.success is True
    assert validated.results.bee_count == 2
    assert validated.results.varroa_count == 1
    assert validated.results.varroa_rate_pct == 50.0
    assert validated.results.scientific_metrics is not None
    assert validated.results.scientific_metrics["varroa_ile_pct"] == 50.0
    assert "Tier 3" in validated.results.scientific_metrics["coloss_tier"]
    assert validated.annotated_image_url == "data:image/jpeg;base64,/9j/4AAQ"


# ---------------------------------------------------------------------------
# 2. backend/app/services/image_analysis_service.py & schema tests
# ---------------------------------------------------------------------------


def test_backend_label_normalization_handles_kaggle_typo() -> None:
    assert normalize_beehealth_label("few varrao, hive beetles") == "few_varroa_hive_beetles"
    assert normalize_beehealth_label("few_varrao_hive_beetles") == "few_varroa_hive_beetles"
    assert normalize_beehealth_label("varroa, small hive beetles") == "varroa_small_hive_beetles"
    assert normalize_beehealth_label("Ant Problems") == "ant_problems"
    assert normalize_beehealth_label("Hive Being Robbed") == "hive_being_robbed"
    assert normalize_beehealth_label("Missing Queen") == "missing_queen"
    assert normalize_beehealth_label("healthy") == "healthy"


def test_backend_optical_quality_glare_shadow_and_blur() -> None:
    sharp_img = Image.open(io.BytesIO(_make_textured_comb_jpeg())).convert("RGB")
    q_sharp = svc_mod._compute_optical_quality(sharp_img)
    assert q_sharp["gate_evaluated"] is True
    assert q_sharp["gate_passed"] is True

    glare_img = Image.new("RGB", (256, 256), color=(255, 255, 255))
    q_glare = svc_mod._compute_optical_quality(glare_img)
    assert q_glare["gate_passed"] is False
    assert q_glare["glare_pct"] > 95.0

    shadow_img = Image.new("RGB", (256, 256), color=(2, 2, 2))
    q_shadow = svc_mod._compute_optical_quality(shadow_img)
    assert q_shadow["gate_passed"] is False
    assert q_shadow["shadow_pct"] > 95.0


def test_backend_service_zero_fabrication_and_corrupt_image(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(svc_mod.settings, "ML_API_URL", None)
    monkeypatch.setattr(ImageAnalysisService, "_get_detector", classmethod(lambda cls: None))
    monkeypatch.setattr(ImageAnalysisService, "_get_beehealth_onnx_session", classmethod(lambda cls: None))

    # 1. Corrupt bytes -> error dictionary, no crash
    err_res = asyncio.run(ImageAnalysisService.analyze_image(b"not-an-image", user_id="u1"))
    assert "error" in err_res
    assert err_res["bee_count"] == 0

    # 2. Valid EXIF-rotated JPEG with no ML backends -> ZERO fabricated detections/diseases
    rotated_jpeg = _make_textured_comb_jpeg(width=320, height=240, exif_orientation=6)
    res = asyncio.run(ImageAnalysisService.analyze_image(rotated_jpeg, user_id="u1"))
    assert "error" not in res
    assert res["image_width"] == 240
    assert res["image_height"] == 320
    assert res["bee_count"] == 0
    assert res["detections"] == []
    assert res["disease_indicators"] == []
    assert res["health_status"] == "Unknown"
    assert res["health_score"] == 0
    assert res["optical_quality"]["gate_evaluated"] is True
    assert res["scientific_metrics"]["sample_size_n"] == 0

    # Schema validation on AnalysisResults
    ar = AnalysisResults.model_validate({
        "bee_count": res["bee_count"],
        "health_status": res["health_status"],
        "health_score": res["health_score"],
        "confidence": res["overall_confidence"],
        "detections": res["detections"],
        "disease_indicators": res["disease_indicators"],
        "recommendations": res["recommendations"],
        "predicted_health_class": res["predicted_health_class"],
        "predicted_health_display_name": res["predicted_health_display_name"],
        "health_probabilities": res["health_probabilities"],
        "model_version": res["model_version"],
        "limitations_disclosure": res["limitations_disclosure"],
        "varroa_count": res["varroa_count"],
        "varroa_rate_pct": res["varroa_rate_pct"],
        "optical_quality": res["optical_quality"],
        "scientific_metrics": res["scientific_metrics"],
    })
    assert ar.health_status == "Unknown"


def test_backend_service_onnx_tta_typo_normalization_and_crop_classification(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured_batches: List[np.ndarray] = []

    class _FakeOnnxSession:
        def get_inputs(self):
            return [SimpleNamespace(name="image")]

        def run(self, _outputs, feed):
            batch = feed["image"]
            captured_batches.append(batch.copy())
            # 6-class logits matching alphabetical meta order with Kaggle typo at idx=1
            logits = np.tile(np.array([[0.1, 4.2, 0.3, -0.5, -1.0, 0.2]], dtype=np.float32), (batch.shape[0], 1))
            return [logits]

    meta_with_typo = {
        "img_size": 224,
        "temperature": 1.0664,
        "class_names": [
            "ant problems",
            "few varrao, hive beetles",
            "healthy",
            "hive being robbed",
            "missing queen",
            "varroa, small hive beetles",
        ],
    }

    monkeypatch.setattr(svc_mod.settings, "ML_API_URL", None)
    monkeypatch.setattr(ImageAnalysisService, "_get_beehealth_onnx_session", classmethod(lambda cls: _FakeOnnxSession()))
    monkeypatch.setattr(ImageAnalysisService, "_onnx_meta", meta_with_typo)

    async def _fake_detect(_image, _conf, _iou):
        return [
            {"id": 1, "label": "bee_body", "confidence": 0.92, "bbox": {"x": 20, "y": 20, "width": 80, "height": 80}},
            {"id": 2, "label": "bee_body", "confidence": 0.88, "bbox": {"x": 120, "y": 40, "width": 70, "height": 70}},
        ]

    monkeypatch.setattr(ImageAnalysisService, "_detect_bees", staticmethod(_fake_detect))

    img_bytes = _make_textured_comb_jpeg(width=320, height=240)
    res = asyncio.run(ImageAnalysisService.analyze_image(img_bytes, user_id="u1", analysis_type="full"))

    # Classified 2 crops, each with 4-view TTA batch shape (4, 3, 224, 224)
    assert len(captured_batches) == 2
    assert captured_batches[0].shape == (4, 3, 224, 224)
    # 4th TTA view must be 180-deg HV-flip of view 0 (not 90-deg rotation)
    assert np.allclose(captured_batches[0][3], np.flip(captured_batches[0][0], axis=(1, 2)), atol=1e-5)

    assert res["predicted_health_class"] == "few_varroa_hive_beetles"
    assert set(res["health_probabilities"].keys()) == set(BEEHEALTH_CLASSES)
    assert res["health_status"] == "Warning"
    assert res["bee_count"] == 2
    assert res["varroa_count"] == 0
    assert res["detections"][0]["health"] == "Few Varroa / Hive Beetles"
    assert res["detections"][0]["health_confidence"] > 0.7

    # detection_only skips ONNX classification
    captured_batches.clear()
    res_det_only = asyncio.run(ImageAnalysisService.analyze_image(img_bytes, user_id="u1", analysis_type="detection_only"))
    assert len(captured_batches) == 0
    assert res_det_only["predicted_health_class"] is None
    assert res_det_only["bee_count"] == 2

    # generate_annotated_image works on EXIF-rotated bytes
    ann = asyncio.run(ImageAnalysisService.generate_annotated_image(img_bytes, res["detections"]))
    assert ann is not None and len(ann) > 100


def test_backend_schema_validation_rejects_out_of_range_values() -> None:
    with pytest.raises(ValidationError):
        AnalysisResults(
            bee_count=1,
            health_status="Healthy",
            health_score=105,  # > 100 invalid
            confidence=0.9,
        )
    with pytest.raises(ValidationError):
        AnalysisResults(
            bee_count=-1,  # < 0 invalid
            health_status="Healthy",
            health_score=90,
            confidence=0.9,
        )
