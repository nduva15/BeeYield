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


# ---------------------------------------------------------------------------
# 3. FIX-01 through FIX-12 Audit Regression Coverage
# ---------------------------------------------------------------------------


def test_fix01_rust_image_engine_source_contract_zero_fabrication() -> None:
    rust_path = _REPO_ROOT / "backend" / "beeyield_core" / "src" / "image.rs"
    assert rust_path.exists()
    src = rust_path.read_text(encoding="utf-8")
    assert '"Unclassified"' in src
    # classify_health must never fabricate Varroa/DWV/Nosema strings as return labels
    fn_start = src.index("fn classify_health")
    fn_block = src[fn_start : fn_start + 1500]
    assert '"Varroa"' not in fn_block
    assert '"DWV"' not in fn_block
    assert '"Nosema"' not in fn_block


def test_fix03_detector_never_falls_back_to_coco_yolov8n(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("BEE_DETECTOR_WEIGHTS", raising=False)
    monkeypatch.setattr(ImageAnalysisService, "_detector_model", None)
    # Even if YOLO_AVAILABLE is True, missing custom weights must return None (never download yolov8n.pt)
    monkeypatch.setattr(svc_mod, "YOLO_AVAILABLE", True)
    fake_weights = tmp_path / "does_not_exist.pt"
    monkeypatch.setenv("BEE_DETECTOR_WEIGHTS", str(fake_weights))
    # Patch default repo weight existence only if it happens to exist locally
    det = ImageAnalysisService._get_detector()
    if not (_REPO_ROOT / "services" / "ml-api" / "weights" / "bee_varroa_yolo.pt").exists():
        assert det is None
        img = Image.new("RGB", (64, 64), color=(150, 110, 40))
        assert asyncio.run(ImageAnalysisService._detect_bees(img, 0.4, 0.5)) == []


def test_fix04_fastapi_endpoint_rejects_corrupt_bytes_before_storage_and_db(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.api.api_v1.endpoints.image_analysis as ep_mod

    storage_uploads: List[str] = []
    db_inserts: List[Dict[str, Any]] = []

    class _FakeBucket:
        def upload(self, path, *_args, **_kwargs):
            storage_uploads.append(path)

        def get_public_url(self, path):
            return f"https://example.invalid/{path}"

    class _FakeStorage:
        def from_(self, _bucket):
            return _FakeBucket()

    class _FakeSupabase:
        storage = _FakeStorage()

    async def _fake_db_insert(table: str, record: Dict[str, Any]):
        db_inserts.append({"table": table, "record": record})

    monkeypatch.setattr(ep_mod, "get_supabase", lambda: _FakeSupabase())
    monkeypatch.setattr(ep_mod, "db_insert", _fake_db_insert)

    app = FastAPI()
    app.dependency_overrides[ep_mod.get_current_user_id] = lambda: "user-fix04"
    app.include_router(ep_mod.router, prefix="/api/v1/image")
    client = TestClient(app)

    resp = client.post(
        "/api/v1/image/analyze",
        files={"image": ("corrupt.jpg", b"not-valid-jpeg-bytes", "image/jpeg")},
    )
    assert resp.status_code == 400
    assert storage_uploads == []
    assert db_inserts == []


def test_fix05_edge_auth_tenant_isolation_status_and_anthropic_standalone(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()
    edge_mod._RECENT_ANALYSES.clear()

    # 1. Unauthenticated /analyses returns 401
    app = FastAPI()
    edge_mod.register_image_edge_routes(app)
    client = TestClient(app)
    unauth = client.get("/api/v1/image/analyses")
    assert unauth.status_code == 401

    # 2. Strict per-user tenant isolation on _RECENT_ANALYSES
    edge_mod._RECENT_ANALYSES.extend([
        {"id": "ana_u1", "user_id": "user-A", "bee_count": 5, "health_score": 90, "health_status": "Healthy", "created_at": "2026-01-01T00:00:00Z"},
        {"id": "ana_u2", "user_id": "user-B", "bee_count": 3, "health_score": 40, "health_status": "Critical", "created_at": "2026-01-01T00:01:00Z"},
    ])

    async def _user_a(_req):
        return {"id": "user-A", "email": "a@example.com"}, None

    monkeypatch.setattr(edge_mod, "require_verified_user", _user_a)
    resp_a = client.get("/api/v1/image/analyses")
    assert resp_a.status_code == 200
    body_a = resp_a.json()
    assert body_a["total"] == 1
    assert [it["id"] for it in body_a["items"]] == ["ana_u1"]
    assert "user_id" not in body_a["items"][0]

    # 3. Truthful advisory status when no vision backends are configured
    for var in ("ML_API_URL", "ROBOFLOW_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_FALLBACK_API_KEY", "ANTHROPIC_API_KEY", "BEEHEALTH_ONNX_PATH"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setattr(edge_mod, "_load_beehealth_status", lambda: {
        "onnx_deployed": False,
        "roboflow_configured": False,
        "ml_api_configured": False,
    })
    status_resp = client.get("/api/v1/image/models/status")
    assert status_resp.status_code == 200
    st = status_resp.json()
    assert st["status"] == "advisory"
    assert st["classifier_weights_found"] is False

    # 4. Gemini env model list preserves gemini-2.5-flash & gemini-2.0-flash
    monkeypatch.setenv("GEMINI_VISION_MODEL", "gemini-2.5-flash")
    models = edge_mod._get_gemini_vision_models()
    assert models[0] == "gemini-2.5-flash"
    assert "gemini-2.0-flash" in models

    # 5. Standalone Anthropic Vision path reachable when ONLY ANTHROPIC_API_KEY is set
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-key")
    called_anthropic: List[bool] = []

    async def _fake_anthropic(_img, _mime, _prompt):
        called_anthropic.append(True)
        return {"predicted_health_class": "healthy", "health_status": "Healthy", "bee_count": 2}, "claude-sonnet-4-20250514", None

    monkeypatch.setattr(edge_mod, "_analyze_with_anthropic_vision", _fake_anthropic)
    parsed, used_model, err = asyncio.run(edge_mod._analyze_with_gemini_vision(b"img", "image/jpeg"))
    assert called_anthropic == [True]
    assert used_model == "claude-sonnet-4-20250514"
    assert parsed is not None and err is None


def test_fix12_ml_api_inference_degraded_status_int8_exif_and_prd01_optical_gate(tmp_path: Path) -> None:
    import importlib.util

    ml_api_root = _REPO_ROOT / "services" / "ml-api"
    # Temporarily prioritize services/ml-api on sys.path while loading inference module cleanly
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(ml_api_root))
        spec = importlib.util.spec_from_file_location("ml_api_inference_test", ml_api_root / "app" / "inference.py")
        assert spec is not None and spec.loader is not None
        inf_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(inf_mod)
        cfg_mod = sys.modules["app.config"]

        # 1. Degraded status when no weights exist in temp weights dir
        empty_weights = tmp_path / "empty_weights"
        empty_weights.mkdir()
        settings_empty = cfg_mod.MLSettings(
            WEIGHTS_DIR=empty_weights,
            DETECTOR_WEIGHTS=empty_weights / "bee_varroa_yolo.pt",
            CLASSIFIER_ONNX=empty_weights / "bee_health_classifier.onnx",
            CLASSIFIER_WEIGHTS=empty_weights / "bee_health_classifier.pt",
            CLASSIFIER_JOBLIB=empty_weights / "bee_health_classifier.joblib",
            CLASSIFIER_META=empty_weights / "bee_health_classifier.meta.json",
        )
        pipe_empty = inf_mod.BeeVisionPipeline(settings=settings_empty)
        st_empty = pipe_empty.get_status()
        assert st_empty["status"] == "degraded"
        assert st_empty["classifier_weights_found"] is False

        # 2. INT8 ONNX presence sets classifier_weights_found=True
        (empty_weights / "bee_health_classifier.int8.onnx").write_bytes(b"placeholder")
        assert pipe_empty.get_status()["classifier_weights_found"] is True

        # 3. Kaggle typo normalization in metadata loader
        meta_file = empty_weights / "bee_health_classifier.meta.json"
        meta_file.write_text(
            '{"class_names": ["ant problems", "few varrao, hive beetles", "healthy"], "temperature": 1.0664}',
            encoding="utf-8",
        )
        pipe_meta = inf_mod.BeeVisionPipeline(settings=settings_empty)
        assert pipe_meta.classifier_classes[1] == "few varroa, hive beetles"
        assert abs(pipe_meta.classifier_temperature - 1.0664) < 1e-6

        # 4. EXIF-rotated image dimensions & PRD-01 Tier 1/2/3 optical gate with EN/SW coaching
        rotated = _make_textured_comb_jpeg(width=320, height=240, exif_orientation=6)
        out = pipe_empty.analyze_image(rotated, analysis_type="detection_only")
        assert out["image_width"] == 240
        assert out["image_height"] == 320
        oq = out["scientific_metrics"]["optical_quality"]
        assert oq["tier"] == "optimal"
        assert oq["cause_code"] == "ok"
        assert oq["alert_eligible"] is True
        assert "en" in oq["coaching"] and "sw" in oq["coaching"]
        assert oq["coaching_en"] == oq["coaching"]["en"]
        assert oq["coaching_sw"] == oq["coaching"]["sw"]

        # Tier 3 rejected cases: blur/OOD, glare, low_light, partial_shade
        glare_res = inf_mod.evaluate_prd01_optical_quality(Image.new("RGB", (256, 256), color=(255, 255, 255)), ood_prob=0.9)
        assert glare_res["tier"] == "rejected" and glare_res["cause_code"] == "glare" and glare_res["gate_passed"] is False

        dark_res = inf_mod.evaluate_prd01_optical_quality(Image.new("RGB", (256, 256), color=(5, 5, 5)), ood_prob=0.9)
        assert dark_res["tier"] == "rejected" and dark_res["cause_code"] == "low_light"

        ood_res = inf_mod.evaluate_prd01_optical_quality(Image.new("RGB", (256, 256), color=(40, 180, 40)))
        assert ood_res["tier"] == "rejected" and ood_res["cause_code"] == "ood_non_hive"

        # Fair tier (OOD in 0.65..0.74 with sharp comb)
        comb_img = Image.open(io.BytesIO(_make_textured_comb_jpeg())).convert("RGB")
        fair_res = inf_mod.evaluate_prd01_optical_quality(comb_img, ood_prob=0.70)
        assert fair_res["tier"] == "fair" and fair_res["gate_passed"] is True and fair_res["alert_eligible"] is False

        # Sub-16px frame -> invalid_frame rejected
        tiny_res = inf_mod.evaluate_prd01_optical_quality(Image.new("RGB", (8, 8), color=(150, 120, 60)))
        assert tiny_res["tier"] == "rejected" and tiny_res["cause_code"] == "invalid_frame" and tiny_res["gate_passed"] is False

        # PRD-01 Section 3: Tier 3 Rejected frame MUST block disease inference & abstain
        pipe_empty.classifier_mode = "onnx_int8"
        classify_called: List[bool] = []

        def _should_not_run(*_args, **_kwargs):
            classify_called.append(True)
            return "varroa, small hive beetles", 0.99, {"varroa, small hive beetles": 0.99, "healthy": 0.01}, 0.0, 0.98

        pipe_empty.classify_crop_with_uncertainty = _should_not_run  # type: ignore[method-assign]
        green_ood_bytes = _make_uniform_jpeg(width=256, height=256, color=(40, 180, 40))
        rej_out = pipe_empty.analyze_image(green_ood_bytes, analysis_type="full")
        assert classify_called == []
        assert rej_out["health_status"] == "Inconclusive (Abstained)"
        assert rej_out["health_score"] == 0
        assert rej_out["disease_indicators"] == []
        assert rej_out["scientific_metrics"]["abstained"] is True
        assert rej_out["scientific_metrics"]["optical_quality"]["tier"] == "rejected"
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path


def test_prd01_tier3_rejection_blocks_backend_disease_inference(monkeypatch: pytest.MonkeyPatch) -> None:
    """PRD-01 Section 3: Backend service must block YOLO/ONNX disease inference on Tier 3 Rejected frames."""
    monkeypatch.setattr(svc_mod.settings, "ML_API_URL", None)
    onnx_calls: List[bool] = []

    def _fake_onnx(_cls, _img):
        onnx_calls.append(True)
        return {
            "predicted_health_class": "varroa_small_hive_beetles",
            "predicted_health_display_name": "Varroa / Small Hive Beetles",
            "confidence": 0.99,
            "health_probabilities": {"varroa_small_hive_beetles": 0.99, "healthy": 0.01},
            "recommended_action": "Test",
        }

    monkeypatch.setattr(ImageAnalysisService, "_classify_beehealth_onnx", classmethod(_fake_onnx))
    monkeypatch.setattr(ImageAnalysisService, "_get_detector", classmethod(lambda cls: None))

    # Green foliage OOD frame -> rejected; ONNX classifier MUST NOT be called
    green_bytes = _make_uniform_jpeg(width=256, height=256, color=(40, 180, 40))
    res = asyncio.run(ImageAnalysisService.analyze_image(green_bytes, user_id="u1", analysis_type="full"))
    assert onnx_calls == []
    assert res["optical_quality"]["tier"] == "rejected"
    assert res["optical_quality"]["cause_code"] == "ood_non_hive"
    assert res["uncertainty_flagged"] is True
    assert res["disease_indicators"] == []
    assert res["health_status"] == "Unknown"
    assert res["health_score"] == 0
    assert any("PRD-01 Optical Gate Rejected" in r for r in res["recommendations"])

    # Sub-16px tiny frame -> invalid_frame rejected across backend and edge
    tiny_buf = io.BytesIO()
    Image.new("RGB", (8, 8), color=(180, 140, 60)).save(tiny_buf, format="PNG")
    tiny_bytes = tiny_buf.getvalue()
    tiny_backend = svc_mod._compute_optical_quality(Image.open(io.BytesIO(tiny_bytes)).convert("RGB"))
    tiny_edge = edge_mod._evaluate_edge_optical_quality(tiny_bytes)
    assert tiny_backend["tier"] == "rejected" and tiny_backend["cause_code"] == "invalid_frame"
    assert tiny_edge["tier"] == "rejected" and tiny_edge["cause_code"] == "invalid_frame"


def test_backend_int8_onnx_resolves_shared_meta_sidecar(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """P0-R2 regression: backend ONNX loader with `*.int8.onnx` must find sibling `*.meta.json`."""
    import json
    from types import ModuleType

    int8_path = tmp_path / "bee_health_classifier.int8.onnx"
    int8_path.write_bytes(b"fake-int8")
    meta = {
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
    (tmp_path / "bee_health_classifier.meta.json").write_text(json.dumps(meta), encoding="utf-8")

    class _MockOrtSession:
        def __init__(self, _path, providers=None):
            self.providers = providers

        def get_inputs(self):
            return [SimpleNamespace(name="image")]

        def run(self, _outputs, feed):
            b = feed["image"].shape[0]
            return [np.tile(np.array([[-1.0, -1.0, 5.0, -1.0, -1.0, -1.0]], dtype=np.float32), (b, 1))]

    fake_ort = ModuleType("onnxruntime")
    fake_ort.InferenceSession = _MockOrtSession  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "onnxruntime", fake_ort)
    monkeypatch.setenv("BEEHEALTH_ONNX_PATH", str(int8_path))
    monkeypatch.setattr(ImageAnalysisService, "_onnx_checked", False)
    monkeypatch.setattr(ImageAnalysisService, "_onnx_session", None)
    monkeypatch.setattr(ImageAnalysisService, "_onnx_meta", {})

    session = ImageAnalysisService._get_beehealth_onnx_session()
    assert session is not None
    assert abs(float(ImageAnalysisService._onnx_meta["temperature"]) - 1.0664) < 1e-6

    pred = ImageAnalysisService._classify_beehealth_onnx(Image.new("RGB", (64, 64), color=(180, 140, 60)))
    assert pred is not None
    assert pred["predicted_health_class"] == "healthy"


def test_prd01_cross_surface_parity_core_backend_edge() -> None:
    """Verify exact tier & cause_code parity across optical_gate.py, backend service, and Vercel edge."""
    _ml_root = _REPO_ROOT / "ml" / "beehealth_ai"
    if str(_ml_root) not in sys.path:
        sys.path.insert(0, str(_ml_root))
    from beehealth.optical_gate import OpticalQualityGate

    core_gate = OpticalQualityGate()

    cases = [
        ("sharp_comb", _make_textured_comb_jpeg(320, 240)),
        ("glare", _make_uniform_jpeg(256, 256, (255, 255, 255))),
        ("low_light", _make_uniform_jpeg(256, 256, (5, 5, 5))),
        ("ood_green", _make_uniform_jpeg(256, 256, (40, 180, 40))),
        ("blur_warm", _make_uniform_jpeg(256, 256, (180, 130, 50))),
    ]
    for name, raw_bytes in cases:
        img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
        r_core = core_gate.evaluate(np.asarray(img))
        r_backend = svc_mod._compute_optical_quality(img)
        r_edge = edge_mod._evaluate_edge_optical_quality(raw_bytes)
        assert r_backend["tier"] == r_core.tier.value, f"{name}: backend vs core tier mismatch"
        assert r_edge["tier"] == r_core.tier.value, f"{name}: edge vs core tier mismatch"
        assert r_backend["cause_code"] == r_core.cause_code.value, f"{name}: backend vs core cause mismatch"
        assert r_edge["cause_code"] == r_core.cause_code.value, f"{name}: edge vs core cause mismatch"
        assert r_backend["gate_passed"] == r_core.passed
        assert r_edge["gate_passed"] == r_core.passed
        assert r_backend["alert_eligible"] == r_core.alert_eligible
        assert r_edge["alert_eligible"] == r_core.alert_eligible


