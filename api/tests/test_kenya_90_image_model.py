"""
Verification tests for the 90-image Local Kenyan Apis mellifera scutellata
Bee Image Analysis training artifact & API integration.
"""

from __future__ import annotations

import json
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api._image_edge import register_image_edge_routes


def test_kenya_90_model_artifact_and_manifest() -> None:
    model_path = Path("api/_kenya_bees_90_model.json")
    report_path = Path("ml/beehealth_ai/reports/kenya_bees_90_training_report.json")
    assert model_path.exists()
    assert report_path.exists()

    model = json.loads(model_path.read_text(encoding="utf-8"))
    assert model["model_version"] == "kenya-scutellata-90-v1.0"
    assert model["images_trained"] == 90
    assert model["feature_dims"] == 36
    assert model["cv_in_domain_recall"] >= 0.90
    assert len(model["clusters"]) == 3
    assert len(model["scaler_mean"]) == 36
    assert "90 real Kenyan Apis mellifera scutellata" in model["prompt_calibration_prior"]

    report = json.loads(report_path.read_text(encoding="utf-8"))
    assert len(report["training_manifest"]) == 90


def test_image_model_status_exposes_kenya_90_training() -> None:
    app = FastAPI()
    register_image_edge_routes(app)
    client = TestClient(app)

    resp = client.get("/api/v1/image/model-status")
    assert resp.status_code == 200
    body = resp.json()
    assert "90 trained" in body["dataset_foundation"]
    assert "5,172 trained" in body["dataset_foundation"]
    assert body["kenya_local_training"]["images_trained"] == 90
    assert body["kenya_local_training"]["model_version"] == "kenya-scutellata-90-v1.0"
    assert body["kenya_local_training"]["cv_in_domain_recall"] >= 0.90
    assert body["beehealth_6class_training"]["images_trained"] == 5172
    assert body["beehealth_6class_training"]["cv_metrics"]["accuracy"] >= 0.95
    assert body["beehealth_6class_training"]["cv_metrics"]["weighted_f1"] >= 0.95
    assert body["beehealth_6class_training"]["cv_metrics"]["min_class_f1"] >= 0.85
    assert body["verified_cv_metrics"]["accuracy"] >= 0.95
