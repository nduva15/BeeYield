"""
Tests for Vercel-safe `POST /api/v1/analyze/comb` (and alias `/api/analyze/comb`)
in `api/_image_edge.py`.
"""

from __future__ import annotations

import ast
import io
from pathlib import Path
import sys
from typing import Any, Dict, List

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
from PIL import Image
import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

import api._image_edge as edge_mod  # noqa: E402
from api._security_guards import _RATE_LIMIT_BUCKETS  # noqa: E402


def _make_jpeg(width: int, height: int) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=(190, 140, 55)).save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def _make_client() -> TestClient:
    app = FastAPI()
    edge_mod.register_image_edge_routes(app)
    return TestClient(app)


def test_image_edge_has_zero_top_level_heavy_imports() -> None:
    edge_path = _REPO_ROOT / "api" / "_image_edge.py"
    tree = ast.parse(edge_path.read_text(encoding="utf-8"), filename=str(edge_path))
    forbidden = {"numpy", "PIL", "cv2", "torch", "onnxruntime", "scipy", "librosa", "ml"}

    offenders: List[str] = []
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in forbidden:
                    offenders.append(alias.name)
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                root = node.module.split(".")[0]
                if root in forbidden:
                    offenders.append(node.module)
    assert offenders == [], f"Forbidden top-level imports in api/_image_edge.py: {offenders}"


def test_analyze_comb_proxy_requires_auth() -> None:
    _RATE_LIMIT_BUCKETS.clear()
    client = _make_client()
    img = _make_jpeg(800, 600)

    for path in ("/api/v1/analyze/comb", "/api/analyze/comb"):
        resp = client.post(path, files={"image": ("comb.jpg", img, "image/jpeg")})
        assert resp.status_code == 401


def test_analyze_comb_proxy_rejects_oversized_and_invalid_inputs(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()

    async def _fake_user(_req):
        return {"id": "user-comb-1", "email": "farmer@beeyield.com"}, None

    monkeypatch.setattr(edge_mod, "require_verified_user", _fake_user)
    monkeypatch.delenv("ML_API_URL", raising=False)
    client = _make_client()

    # > 10 MB rejected with HTTP 413
    oversized = b"\x00" * (10 * 1024 * 1024 + 512)
    resp_413 = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("huge.jpg", oversized, "image/jpeg")},
    )
    assert resp_413.status_code == 413

    # Missing file -> HTTP 400
    resp_missing = client.post("/api/v1/analyze/comb", data={"hive_type": "ktbh"})
    assert resp_missing.status_code == 400

    # Invalid force_mode -> HTTP 400
    resp_bad_mode = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("ok.jpg", _make_jpeg(800, 600), "image/jpeg")},
        data={"force_mode": "ultra"},
    )
    assert resp_bad_mode.status_code == 400

    # Invalid hive_type -> HTTP 400
    resp_bad_hive = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("ok.jpg", _make_jpeg(800, 600), "image/jpeg")},
        data={"hive_type": "invalid_box"},
    )
    assert resp_bad_hive.status_code == 400


def test_analyze_comb_proxy_forwards_to_ml_api_with_9s_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()

    async def _fake_user(_req):
        return {"id": "user-comb-2", "email": "farmer@beeyield.com"}, None

    monkeypatch.setattr(edge_mod, "require_verified_user", _fake_user)
    monkeypatch.setenv("ML_API_URL", "https://ml-internal.example.test/")

    captured: Dict[str, Any] = {}
    upstream_payload = {
        "pipeline_mode": "mode_b",
        "resolution_mode": "hd",
        "target_status": {
            "varroa_mite": "evaluated",
            "eggs": "evaluated",
            "abnormal_larva": "evaluated",
        },
        "pass1_comb": {},
        "pass2_bees": {},
        "pass3_issues": {},
        "overlay_image_b64": "/9j/4AAQSkZJRg==",
    }

    class _MockAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            captured["timeout"] = kwargs.get("timeout")

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def post(self, url: str, data=None, files=None):
            captured["url"] = url
            captured["data"] = dict(data or {})
            captured["files"] = files
            return httpx.Response(200, json=upstream_payload)

    monkeypatch.setattr(edge_mod.httpx, "AsyncClient", _MockAsyncClient)
    client = _make_client()

    img = _make_jpeg(2000, 1500)
    resp = client.post(
        "/api/analyze/comb",
        files={"image": ("macro.jpg", img, "image/jpeg")},
        data={"hive_id": "hive-ke-9", "hive_type": "langstroth", "return_overlay": "true"},
        headers={"Origin": "https://www.beeyield.com"},
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    assert resp.json() == upstream_payload
    assert captured["timeout"] == 9.0
    assert captured["url"] == "https://ml-internal.example.test/api/v1/analyze/comb"
    assert captured["data"]["hive_id"] == "hive-ke-9"
    assert captured["data"]["hive_type"] == "langstroth"


def test_analyze_comb_proxy_honest_503_when_unconfigured_or_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    _RATE_LIMIT_BUCKETS.clear()

    async def _fake_user(_req):
        return {"id": "user-comb-3", "email": "farmer@beeyield.com"}, None

    monkeypatch.setattr(edge_mod, "require_verified_user", _fake_user)
    monkeypatch.delenv("ML_API_URL", raising=False)
    client = _make_client()

    # 1. Unconfigured ML_API_URL, Mode A (800x600)
    resp_a = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("std.jpg", _make_jpeg(800, 600), "image/jpeg")},
    )
    assert resp_a.status_code == 503
    body_a = resp_a.json()
    assert body_a["available"] is False
    assert body_a["pipeline_mode"] == "mode_a"
    assert body_a["resolution_mode"] == "standard"
    assert body_a["target_status"]["varroa_mite"] == "INSUFFICIENT_RESOLUTION"
    assert "error" in body_a
    # Zero fabricated scores or counts
    assert "health_score" not in body_a
    assert "bee_count" not in body_a
    assert "varroa_count" not in body_a

    # 2. Unconfigured ML_API_URL, Mode B (2000x1500)
    resp_b = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("macro.jpg", _make_jpeg(2000, 1500), "image/jpeg")},
    )
    assert resp_b.status_code == 503
    body_b = resp_b.json()
    assert body_b["available"] is False
    assert body_b["pipeline_mode"] == "mode_b"
    assert body_b["resolution_mode"] == "hd"
    assert body_b["target_status"]["varroa_mite"] == "evaluated"
    assert body_b["target_status"]["eggs"] == "evaluated"
    assert body_b["target_status"]["abnormal_larva"] == "evaluated"

    # 3. Unreachable ML_API_URL -> honest 503, no secret URL leaked
    monkeypatch.setenv("ML_API_URL", "https://secret-internal-host.example.test")

    class _TimeoutAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def post(self, url: str, data=None, files=None):
            raise httpx.ReadTimeout("timed out connecting to secret-internal-host.example.test")

    monkeypatch.setattr(edge_mod.httpx, "AsyncClient", _TimeoutAsyncClient)
    resp_timeout = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("macro.jpg", _make_jpeg(2000, 1500), "image/jpeg")},
    )
    assert resp_timeout.status_code == 503
    body_t = resp_timeout.json()
    assert body_t["available"] is False
    assert "secret-internal-host" not in body_t["error"]
    assert body_t["pipeline_mode"] == "mode_b"

    # 4. Upstream 500 -> honest sanitized 503
    class _ServerErrorAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def post(self, url: str, data=None, files=None):
            return httpx.Response(500, text="Traceback: internal DB password=xyz")

    monkeypatch.setattr(edge_mod.httpx, "AsyncClient", _ServerErrorAsyncClient)
    resp_500 = client.post(
        "/api/v1/analyze/comb",
        files={"image": ("std.jpg", _make_jpeg(800, 600), "image/jpeg")},
    )
    assert resp_500.status_code == 503
    assert "password" not in resp_500.text
    assert resp_500.json()["available"] is False
