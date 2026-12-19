"""
Black-box acceptance tests for Milestone A2 & C1 in `api/_whatsapp_media_pipeline.py`
and `api/_image_edge.py`:
  - `ML_API_URL` `/v1/analyze/comb` proxy + `overlayImageB64` decoding
  - HTTP `422` optical rejection fails closed without Gemini/Roboflow fallback
  - Local fallback `fs_queen_cells` non-shadowing, Layer-3 `issues` vs `bee_boxes`
    separation, and `max_dim=1920` overlay rendering
  - Pure-stdlib `_evaluate_edge_optical_quality()` & `_run_optical_quality_gate()`
    optical field propagation (when `numpy`/`PIL` are absent on Vercel)
  - `download_meta_media()` `v27.0` default, Meta host allowlist & `follow_redirects=False`
"""

from __future__ import annotations

import base64
import builtins
import io
import json
import math
from pathlib import Path
import sys
from typing import Any, Dict, List

import httpx
import numpy as np
from PIL import Image
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._image_edge as image_edge_mod  # noqa: E402
import api._whatsapp_media_pipeline as media_mod  # noqa: E402


def _make_comb_jpeg(width: int = 800, height: int = 600) -> bytes:
    yy, xx = np.mgrid[0:height, 0:width]
    pat = (
        np.sin(2.0 * math.pi * xx / 18.0) * np.cos(2.0 * math.pi * yy / 16.0)
        + 0.4 * np.sin(2.0 * math.pi * (xx + yy) / 12.0)
    )
    rgb = np.zeros((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(182 + 45 * pat, 35, 235).astype(np.uint8)
    rgb[:, :, 1] = np.clip(130 + 38 * pat, 25, 205).astype(np.uint8)
    rgb[:, :, 2] = np.clip(45 + 16 * pat, 15, 110).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=88)
    return buf.getvalue()


@pytest.mark.asyncio
async def test_ml_api_url_proxy_200_and_422_without_gemini_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ML_API_URL", "https://ml-api.internal.example")
    monkeypatch.setenv("ML_API_KEY", "secret-ml-key")

    tiny_overlay_b64 = base64.b64encode(_make_comb_jpeg(64, 64)).decode("ascii")
    called_urls: List[str] = []
    called_headers: List[Dict[str, str]] = []

    async def _forbid_gemini(*_args: Any, **_kwargs: Any):
        raise AssertionError("Gemini fallback must NOT be called when ML_API_URL returns 200 or 422")

    monkeypatch.setattr(media_mod, "_call_gemini_vision", _forbid_gemini)

    # 1. HTTP 200 -> mapped CombTriageApiResponse + overlay_image_bytes
    class _Client200:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_Client200":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def post(self, url: str, data: Any = None, files: Any = None, headers: Any = None) -> httpx.Response:
            called_urls.append(url)
            called_headers.append(dict(headers or {}))
            assert data["include_overlay"] == "true"
            return httpx.Response(
                200,
                json={
                    "sampleId": "smp-proxy-1",
                    "hiveId": "KBZ-P1",
                    "tileCount": 4,
                    "imageWidth": 1800,
                    "imageHeight": 1200,
                    "opticalGate": {
                        "tier": "optimal",
                        "alertEligible": True,
                        "qualityScore": 0.91,
                        "tenengradScore": 84.0,
                        "glarePct": 0.5,
                        "shadowPct": 0.2,
                        "clippedPct": 0.7,
                        "meanLuminance": 128.0,
                        "medianMichelsonContrast": 0.34,
                        "partialShadeSpread": 0.14,
                        "harshPartialShade": False,
                        "oodBeeCombProb": 0.92,
                        "oodSource": "heuristic",
                        "latencyMs": 3.5,
                        "causeCode": "ok",
                        "coaching": {"en": "OK", "sw": "Sawa"},
                        "resolution_mode": "hd",
                        "degraded_resolution": False,
                        "varroa_egg_confidence": "normal",
                        "pipeline_mode": "mode_b",
                        "target_status": {"varroa_mite": "evaluated", "eggs": "INSUFFICIENT_RESOLUTION"},
                    },
                    "detections": [
                        {"x1": 10, "y1": 10, "x2": 90, "y2": 90, "score": 0.91, "className": "bee_body"},
                    ],
                    "pathologyProbs": {"varroa_mite": 0.12},
                    "broodReport": {
                        "broodSolidityPct": 89.0,
                        "status": "healthy_solid",
                        "rankedHypotheses": [],
                        "advisoryMessage": "Solid brood",
                        "droneBroodPct": 4.2,
                    },
                    "queenAnalysis": {
                        "queenDetected": False,
                        "queenCellCount": 2,
                        "queenCupCount": 0,
                        "queenCellType": "swarm_margin",
                        "status": "queen_cells_spotted",
                        "advisoryMessage": "2 swarm-margin cells",
                    },
                    "beeCount": {
                        "totalVisibleBees": 25,
                        "workerCount": 24,
                        "droneCount": 1,
                        "queenCount": 0,
                        "combCoveragePct": 18.0,
                        "crowdingLevel": "sparse",
                        "liebefeldEstimatedMin": 25,
                        "liebefeldEstimatedMax": 27,
                        "droneRatioPct": 4.0,
                        "varroaPer100VisibleBees": 0.0,
                    },
                    "framesenseDots": {
                        "countsByCategory": {"capped_worker_brood": 40, "drone_brood": 2},
                        "colonyHealthIndicators": {"broodSolidityPct": 89.0, "droneBroodPct": 4.8},
                    },
                    "combPolygon": [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9]],
                    "droneBroodPct": 4.2,
                    "overlayImageB64": tiny_overlay_b64,
                    "queuedForActiveLearning": False,
                    "clinicalDisclosure": "Screening advisory only.",
                    "abstained": False,
                    "modelInfo": {"pipelineMode": "mode_b"},
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", _Client200)
    res_200 = await media_mod.analyze_whatsapp_hive_image(
        _make_comb_jpeg(800, 600),
        hive_id="KBZ-P1",
        hive_name="Kibwezi P1",
    )
    assert called_urls == ["https://ml-api.internal.example/v1/analyze/comb"]
    assert called_headers[0]["X-API-Key"] == "secret-ml-key"
    assert res_200["status"] == "completed"
    assert res_200["pipeline"] == "framesense_v2_ml_api:mode_b"
    assert res_200["drone_brood_pct"] == pytest.approx(4.2)
    assert res_200["queen_cell_type"] == "swarm_margin"
    assert res_200["overlay_mime_type"] == "image/jpeg"
    assert len(res_200["overlay_image_bytes"]) > 0

    # 2. HTTP 422 -> status="optical_quality_rejected" with zero Gemini fallback
    class _Client422(_Client200):
        async def post(self, url: str, **_kwargs: Any) -> httpx.Response:
            return httpx.Response(
                422,
                json={
                    "detail": {
                        "message": "Optical gate rejected frame",
                        "opticalGate": {
                            "tier": "rejected",
                            "causeCode": "blur",
                            "coaching": {"en": "Hold steady at 15-25 cm", "sw": "Shika simu imara"},
                        },
                    }
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", _Client422)
    res_422 = await media_mod.analyze_whatsapp_hive_image(
        _make_comb_jpeg(800, 600),
        hive_id="KBZ-P1",
    )
    assert res_422["status"] == "optical_quality_rejected"
    assert res_422["pipeline"] == "ml_api_optical_gate_rejected"
    assert res_422["optical_quality"]["tier"] == "rejected"
    assert "Hold steady" in res_422["whatsapp_summary"]


@pytest.mark.asyncio
async def test_local_fallback_overlay_wires_queen_cells_issues_and_bees_without_shadowing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("ML_API_URL", raising=False)

    async def _fake_gemini(*_args: Any, **_kwargs: Any):
        return (
            {
                "bee_count": 2,
                "predicted_health_class": "varroa_small_hive_beetles",
                "health_status": "Warning",
                "health_score": 68,
                "confidence": 0.86,
                "health_probabilities": {"varroa_small_hive_beetles": 0.86},
                "detections": [
                    {"label": "Healthy Bee", "confidence": 0.94, "bbox": [0.1, 0.1, 0.3, 0.3]},
                    {"label": "Varroa Mite", "confidence": 0.89, "bbox": [0.15, 0.15, 0.2, 0.2]},
                    {"label": "Queen Cell", "confidence": 0.91, "bbox": [0.6, 0.6, 0.7, 0.75]},
                ],
                "recommendations": ["Confirm with 300-bee alcohol wash."],
            },
            "gemini-2.5-flash",
            None,
        )

    monkeypatch.setattr(media_mod, "_call_gemini_vision", _fake_gemini)

    captured_render_calls: List[Dict[str, Any]] = []
    orig_render = media_mod._render_framesense_overlay

    def _spy_render(rgb, fs_res, **kwargs):
        captured_render_calls.append(
            {
                "queen_cells_type": type(fs_res.queen_cells),
                "queen_cell_count": fs_res.queen_cell_count,
                "bee_boxes_len": len(fs_res.bee_boxes),
                "total_cells_detected": fs_res.total_cells_detected,
                "issues": list(kwargs.get("issues") or []),
                "max_dim": kwargs.get("max_dim"),
            }
        )
        return orig_render(rgb, fs_res, **kwargs) if orig_render else b"JPEG"

    monkeypatch.setattr(media_mod, "_render_framesense_overlay", _spy_render)

    res = await media_mod.analyze_whatsapp_hive_image(
        _make_comb_jpeg(800, 600),
        hive_id="KBZ-LOCAL",
    )
    assert res["status"] == "completed"
    assert len(captured_render_calls) == 1
    call = captured_render_calls[0]
    assert call["queen_cells_type"] is list
    assert call["max_dim"] == 1920
    assert call["bee_boxes_len"] >= 1
    assert any("varroa" in str(i.get("label", "")).lower() for i in call["issues"])
    assert not any("healthy bee" in str(i.get("label", "")).lower() for i in call["issues"])


def test_pure_stdlib_optical_gate_fallback_propagates_all_v2_fields(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_import = builtins.__import__

    def _block_numpy_pil(name: str, globals: Any = None, locals: Any = None, fromlist: Any = (), level: int = 0):
        if name in ("numpy", "PIL") or name.startswith("PIL."):
            raise ImportError(f"Simulated Vercel pure-stdlib without {name}")
        return real_import(name, globals, locals, fromlist, level)

    img_bytes = _make_comb_jpeg(800, 600)
    monkeypatch.setattr(builtins, "__import__", _block_numpy_pil)
    monkeypatch.setattr(media_mod, "_OpticalQualityGate", None)

    og_edge = image_edge_mod._evaluate_edge_optical_quality(img_bytes)
    for key in (
        "resolution_mode",
        "degraded_resolution",
        "varroa_egg_confidence",
        "resolution_advisory",
        "pipeline_mode",
        "target_status",
        "median_michelson_contrast",
        "partial_shade_spread",
        "harsh_partial_shade",
    ):
        assert key in og_edge
    assert og_edge["resolution_mode"] == "standard"
    assert og_edge["degraded_resolution"] is True
    assert og_edge["pipeline_mode"] == "mode_a"
    assert og_edge["target_status"]["varroa_mite"] == "INSUFFICIENT_RESOLUTION"

    og_pipe = media_mod._run_optical_quality_gate(img_bytes)
    assert og_pipe["resolution_mode"] == "standard"
    assert og_pipe["degraded_resolution"] is True
    assert og_pipe["pipeline_mode"] == "mode_a"
    assert og_pipe["target_status"]["varroa_mite"] == "INSUFFICIENT_RESOLUTION"


@pytest.mark.asyncio
async def test_download_meta_media_v27_ssrf_and_no_redirects(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "tok-test")
    captured_urls: List[str] = []

    def _handler(request: httpx.Request) -> httpx.Response:
        captured_urls.append(str(request.url))
        if "graph.facebook.com" in request.url.host:
            return httpx.Response(
                200,
                json={"url": "https://evil-fbsbx.com/steal", "mime_type": "image/jpeg"},
            )
        raise AssertionError("Disallowed download URL must be blocked before fetching")

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(_handler),
        follow_redirects=False,
    ) as client:
        data, _mime, err = await media_mod.download_meta_media("mid_999", client=client)
    assert data is None
    assert err is not None and "Blocked" in err
    assert captured_urls == ["https://graph.facebook.com/v27.0/mid_999"]
