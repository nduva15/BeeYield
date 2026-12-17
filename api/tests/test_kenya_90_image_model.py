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
    assert body["roboflow_model_id"] == "honey-bee-detection-model-zgjnb/2"
    assert body["roboflow_varroa_model_id"] == "varroa-mite-detec/5"
    assert "varroa-mite-detec/5" in body["roboflow_models"]
    assert "honey_bees_dataset/5" in body["roboflow_models"]
    assert body["roboflow_segmentation_workflow"] == "timothy-mathuva/workflows/general-segmentation-api"
    assert body["roboflow_kenya_distill"]["model_version"] == "roboflow-kenya-varroa-distill-v2.0"
    assert body["roboflow_kenya_distill"]["bee_crops_trained"] >= 1300
    assert body["roboflow_kenya_distill"]["varroa_crops_trained"] >= 350
    assert body["roboflow_kenya_distill"]["cv_metrics"]["bee_detection_f1"] >= 0.88
    assert body["roboflow_kenya_distill"]["cv_metrics"]["varroa_detection_f1"] >= 0.95


def test_roboflow_serverless_workflow_prediction_parser() -> None:
    from api._image_edge import (
        _convert_roboflow_predictions_to_detections,
        _extract_roboflow_annotated_image,
        _extract_roboflow_predictions,
    )

    sample_workflow_response = {
        "outputs": [
            {
                "annotated_image": {"type": "base64", "value": "/9j/4AAQSkZJRgABAQAAAQABAAD"},
                "predictions": {
                    "image": {"width": 800, "height": 600},
                    "predictions": [
                        {"x": 200, "y": 150, "width": 80, "height": 60, "confidence": 0.92, "class": "pollenbee"},
                        {"x": 450, "y": 300, "width": 110, "height": 70, "confidence": 0.88, "class": "queen"},
                        {"x": 120, "y": 400, "width": 64, "height": 48, "confidence": 0.81, "class": "drone"},
                        {"x": 208, "y": 152, "width": 14, "height": 12, "confidence": 0.79, "class": "varroa mite"},
                    ],
                },
            }
        ]
    }
    preds = _extract_roboflow_predictions(sample_workflow_response)
    assert len(preds) == 4
    dets = _convert_roboflow_predictions_to_detections(preds, image_size=(800, 600))
    assert [d["label"] for d in dets] == ["Pollen Bee", "Queen Bee", "Drone Bee", "Varroa Mite"]
    assert dets[0]["bbox"] == {"x": 160, "y": 120, "width": 80, "height": 60}
    ann_url = _extract_roboflow_annotated_image(sample_workflow_response)
    assert ann_url == "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD"
