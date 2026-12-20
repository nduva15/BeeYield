"""Black-box acceptance tests for Milestone M1:
Vercel-native WhatsApp colored FrameSense overlay pipeline & `services/ml-api`
WhatsApp channel sizing.

Covers:
1. `whatsapp_webhook_inbound` with inline base64 `image` payload routes through
   FrameSense + colored overlay generation and dispatches `send_whatsapp_image`.
2. Document -> Gallery HD photo (`msg_type == "document"`,
   `mime_type == "application/octet-stream"`, `filename == "IMG_2026_comb.jpg"`)
   resolves via `infer_mime_from_filename` to `image/jpeg` and sends colored overlay.
3. `_proxy_comb_to_ml_api` & `_build_ml_api_comb_response`:
   - Sends `channel="whatsapp"`, `include_overlay="true"`, `return_overlay="true"`,
     and `X-Internal-Token` (`FRAMESENSE_INTERNAL_TOKEN`).
   - Decodes HTTP 200 across `CombTriageApiResponse` (`overlayImageB64`),
     `FrameSenseV3` (`overlay_image_b64` / `overlay.overlay_jpeg_base64`), and
     `backend/app/vision/service.py` (`{tier, gate, diagnostics, overlay_url}` +
     same-origin `GET overlay_url` with `X-Internal-Token`).
   - Maps HTTP 422 across both `{"opticalGate", "detail"}` and
     `{"gate", "rejection_reasons"}` to optical rejection without overlay.
   - Falls back from `/v1/analyze/comb` to `/api/v1/analyze/comb` on 404.
4. Local fallback when `ML_API_URL` is unset: preserves `overlay_image_bytes` on
   `vision_provider_unavailable` and `comb_found == False` with detections, keeps
   health scores `None` (zero fabrication), and strips `overlay_image_bytes` from
   HTTP JSON responses.
5. `send_whatsapp_image` failure (`ok=False`, Meta HTTP error or Twilio missing
   `image_url`) records `overlay_sent=False` / `overlay_error` in
   `whatsapp_messages.metadata` and folds a single concise fallback note into the
   single text reply (no double text messages); `ok=True` records `overlay_sent=True`
   and `overlay_media_id`.
6. `api/requirements.txt` contains zero heavy binary deps (`numpy`, `Pillow`,
   `torch`, `onnxruntime`), and `services/ml-api` `POST /v1/analyze/comb` with
   `channel="whatsapp"` produces a valid RGB JPEG `<= 409_600` bytes and
   `max_dim <= 1280` with rendered colored overlay pixels.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import importlib
import io
import json
import math
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import numpy as np
from PIL import Image
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._whatsapp_ceba as wa_mod  # noqa: E402
import api._whatsapp_media_pipeline as media_mod  # noqa: E402
from api._security_guards import _RATE_LIMIT_BUCKETS  # noqa: E402
from ml.beehealth_ai.beehealth.framesense import BeeCensusBox, FrameSenseResult  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_whatsapp_env_and_mem(monkeypatch: pytest.MonkeyPatch) -> None:
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()
    for var in (
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_APP_SECRET",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_OVERLAY_PUBLIC_BASE_URL",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "ML_API_URL",
        "ML_API_KEY",
        "FRAMESENSE_INTERNAL_TOKEN",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "ROBOFLOW_API_KEY",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._MEM_SEEN_PROVIDER_MSG_IDS.clear()
    _RATE_LIMIT_BUCKETS.clear()


def _make_comb_jpeg(width: int = 1600, height: int = 1200) -> bytes:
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


def _make_overlay_jpeg(width: int = 640, height: int = 480) -> bytes:
    rgb = np.full((height, width, 3), (160, 115, 45), dtype=np.uint8)
    rgb[20:60, 20:60] = (0, 229, 255)
    rgb[80:140, 80:140] = (255, 46, 46)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=82)
    return buf.getvalue()


def _make_webhook_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    return TestClient(app)


def _sign_meta(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _seed_linked_farmer(user_id: str = "farmer-m1-01", phone: str = "+254712345678") -> None:
    wa_mod._MEM_SETTINGS_BY_USER[user_id] = {
        "user_id": user_id,
        "phone_e164": phone,
        "phone_verified": True,
        "enabled": True,
        "ceba_chat_enabled": True,
        "preferred_language": "en",
    }


# ---------------------------------------------------------------------------
# 1 & 2. Webhook Inline-Base64 Image & Document->Gallery HD JPEG Routing
# ---------------------------------------------------------------------------


def test_webhook_inline_b64_image_and_document_hd_jpg_deliver_colored_overlays(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app_secret = "meta-secret-m1"
    monkeypatch.setenv("WHATSAPP_APP_SECRET", app_secret)
    monkeypatch.setenv("ML_API_URL", "https://ml-api.m1.test")
    _seed_linked_farmer()

    overlay_jpeg = _make_overlay_jpeg(800, 600)
    overlay_b64 = base64.b64encode(overlay_jpeg).decode("ascii")
    inbound_jpeg = _make_comb_jpeg(1600, 1200)
    inbound_b64 = base64.b64encode(inbound_jpeg).decode("ascii")

    sent_images: List[Dict[str, Any]] = []
    sent_texts: List[Dict[str, Any]] = []
    legacy_image_handler_called = False

    async def _forbid_legacy_image_handler(*_args: Any, **_kwargs: Any) -> Dict[str, Any]:
        nonlocal legacy_image_handler_called
        legacy_image_handler_called = True
        raise AssertionError("Legacy process_inbound_whatsapp_image bypass must NOT run")

    async def _fake_send_image(
        phone_e164: str,
        image_bytes: Optional[bytes] = None,
        image_url: Optional[str] = None,
        mime_type: str = "image/jpeg",
        caption: str = "",
        **_kwargs: Any,
    ) -> Dict[str, Any]:
        sent_images.append(
            {
                "phone": phone_e164,
                "bytes": image_bytes,
                "url": image_url,
                "mime_type": mime_type,
                "caption": caption,
            }
        )
        return {
            "ok": True,
            "sent": True,
            "provider": "meta_cloud",
            "media_id": f"ov_mid_{len(sent_images)}",
            "provider_message_id": f"wamid.ov.{len(sent_images)}",
        }

    async def _fake_send_interactive(phone: str, body_text: str, buttons: List[Dict[str, str]], **_kw: Any) -> Dict[str, Any]:
        sent_texts.append({"phone": phone, "body": body_text, "buttons": buttons})
        return {"ok": True, "sent": True, "provider": "meta_cloud", "provider_message_id": "wamid.btn.1"}

    async def _fake_download_media(**_kwargs: Any) -> Tuple[bytes, str, str]:
        return inbound_jpeg, "application/octet-stream", "IMG_2026_comb.jpg"

    class _MockMLClient:
        def __init__(self, *_a: Any, **_kw: Any) -> None:
            pass

        async def __aenter__(self) -> "_MockMLClient":
            return self

        async def __aexit__(self, *_a: Any) -> None:
            return None

        async def post(self, *_a: Any, **_kw: Any) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "opticalGate": {"tier": "optimal", "resolution_mode": "hd", "pipeline_mode": "mode_b"},
                    "beeCount": {"totalVisibleBees": 37, "combCoveragePct": 16.0},
                    "overlayImageB64": overlay_b64,
                    "abstained": False,
                },
            )

    monkeypatch.setattr(wa_mod, "process_inbound_whatsapp_image", _forbid_legacy_image_handler)
    monkeypatch.setattr(wa_mod, "send_whatsapp_image", _fake_send_image)
    monkeypatch.setattr(wa_mod, "send_whatsapp_interactive_buttons", _fake_send_interactive)
    monkeypatch.setattr(wa_mod, "_download_whatsapp_media", _fake_download_media)
    monkeypatch.setattr(media_mod.httpx, "AsyncClient", _MockMLClient)

    client = _make_webhook_client()

    # 1) Inline base64 image webhook
    inline_payload = json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {
                                        "id": "wamid.inline.b64.1",
                                        "from": "254712345678",
                                        "type": "image",
                                        "image": {
                                            "base64": inbound_b64,
                                            "mime_type": "image/jpeg",
                                            "caption": "Check brood frame",
                                        },
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")
    r1 = client.post(
        "/api/v1/whatsapp/webhook",
        content=inline_payload,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign_meta(app_secret, inline_payload)},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert legacy_image_handler_called is False
    assert len(sent_images) == 1
    assert sent_images[0]["bytes"] == overlay_jpeg
    assert sent_images[0]["mime_type"] == "image/jpeg"
    assert body1["processed"][0]["overlay_sent"] is True
    assert body1["processed"][0]["overlay_media_id"] == "ov_mid_1"
    assert "overlay_image_bytes" not in json.dumps(body1)

    # 2) Document -> Gallery HD photo with application/octet-stream + .jpg filename
    assert media_mod.infer_mime_from_filename("IMG_2026_comb.jpg") == "image/jpeg"
    doc_payload = json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {
                                        "id": "wamid.doc.hd.1",
                                        "from": "254712345678",
                                        "type": "document",
                                        "document": {
                                            "id": "meta_doc_hd_99",
                                            "mime_type": "application/octet-stream",
                                            "filename": "IMG_2026_comb.jpg",
                                            "caption": "HD comb photo",
                                        },
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")
    r2 = client.post(
        "/api/v1/whatsapp/webhook",
        content=doc_payload,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign_meta(app_secret, doc_payload)},
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert len(sent_images) == 2
    assert sent_images[1]["bytes"] == overlay_jpeg
    assert body2["processed"][0]["overlay_sent"] is True
    assert body2["processed"][0]["metadata"]["mime_type"] == "image/jpeg"
    assert "overlay_image_bytes" not in json.dumps(body2)


# ---------------------------------------------------------------------------
# 3. _proxy_comb_to_ml_api & _build_ml_api_comb_response Contract
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "variant",
    [
        "comb_triage_b64",
        "framesense_v3_direct_b64",
        "framesense_v3_nested_overlay_404_retry",
        "vision_service_overlay_url",
    ],
)
async def test_proxy_comb_to_ml_api_schemas_headers_and_404_fallback(
    monkeypatch: pytest.MonkeyPatch,
    variant: str,
) -> None:
    monkeypatch.setenv("ML_API_URL", "https://ml-proxy.test")
    monkeypatch.setenv("ML_API_KEY", "api-key-m1")
    monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "int-tok-m1")

    expected_overlay = _make_overlay_jpeg(512, 384)
    overlay_b64 = base64.b64encode(expected_overlay).decode("ascii")
    calls: List[Dict[str, Any]] = []

    class _ProxyClient:
        def __init__(self, *_a: Any, **_kw: Any) -> None:
            pass

        async def __aenter__(self) -> "_ProxyClient":
            return self

        async def __aexit__(self, *_a: Any) -> None:
            return None

        async def post(
            self,
            url: str,
            data: Any = None,
            files: Any = None,
            headers: Any = None,
        ) -> httpx.Response:
            calls.append({"method": "POST", "url": url, "data": dict(data or {}), "headers": dict(headers or {})})
            if variant == "comb_triage_b64":
                return httpx.Response(
                    200,
                    json={
                        "opticalGate": {"tier": "optimal", "resolution_mode": "hd", "pipeline_mode": "mode_b"},
                        "beeCount": {"totalVisibleBees": 29, "combCoveragePct": 14.0},
                        "overlayImageB64": overlay_b64,
                        "abstained": False,
                    },
                )
            if variant == "framesense_v3_direct_b64":
                return httpx.Response(
                    200,
                    json={
                        "optical_gate": {"tier": "optimal", "resolution_mode": "hd", "pipeline_mode": "mode_b"},
                        "pass1_comb": {"cell_counts": {"capped_worker_brood": 60}, "brood_solidity_pct": 88.0},
                        "pass2_bees": {"adult_bee_count": 33},
                        "pass3_issues": {"detections": [{"label": "varroa_mite", "bbox_norm": [0.2, 0.2, 0.3, 0.3], "confidence": 0.9}]},
                        "overlay_image_b64": overlay_b64,
                    },
                )
            if variant == "framesense_v3_nested_overlay_404_retry":
                if not url.endswith("/api/v1/analyze/comb"):
                    return httpx.Response(404, json={"detail": "Not found"})
                return httpx.Response(
                    200,
                    json={
                        "optical_gate": {"tier": "fair", "resolution_mode": "standard", "pipeline_mode": "mode_a"},
                        "pass1_comb": {"cell_counts": {"capped_worker_brood": 45}},
                        "pass2_bees": {"adult_bee_count": 21},
                        "pass3_issues": {"detections": []},
                        "overlay": {"overlay_jpeg_base64": overlay_b64},
                    },
                )
            # vision_service_overlay_url
            return httpx.Response(
                200,
                json={
                    "tier": "OPTIMAL",
                    "gate": {"tier": "OPTIMAL", "resolution_mode": "hd", "pipeline_mode": "mode_b"},
                    "diagnostics": {
                        "tier": "OPTIMAL",
                        "gate_passed": True,
                        "adult_bees": {"count": 44},
                        "cell_counts": {"capped_worker_brood": 90},
                        "brood_solidity_pct": 91.0,
                    },
                    "overlay_url": "/v1/inspections/insp-44/overlay.jpg",
                },
            )

        async def get(self, url: str, headers: Any = None, **_kw: Any) -> httpx.Response:
            calls.append({"method": "GET", "url": url, "headers": dict(headers or {})})
            return httpx.Response(200, content=expected_overlay, headers={"Content-Type": "image/jpeg"})

    monkeypatch.setattr(media_mod.httpx, "AsyncClient", _ProxyClient)
    res = await media_mod.analyze_whatsapp_hive_image(
        _make_comb_jpeg(800, 600),
        mime_type="image/jpeg",
        hive_id="HIVE-M1",
        hive_name="Hive M1",
    )

    assert res["status"] == "completed"
    assert res["overlay_image_bytes"] == expected_overlay
    assert res["overlay_mime_type"] == "image/jpeg"

    post_calls = [c for c in calls if c["method"] == "POST"]
    assert post_calls[0]["headers"]["X-Internal-Token"] == "int-tok-m1"
    assert post_calls[0]["data"]["channel"] == "whatsapp"
    assert post_calls[0]["data"]["include_overlay"] == "true"
    assert post_calls[0]["data"]["return_overlay"] == "true"

    if variant == "comb_triage_b64":
        assert res["bee_count"] == 29
    elif variant == "framesense_v3_direct_b64":
        assert res["bee_count"] == 33
        assert res["brood_solidity_pct"] == pytest.approx(88.0)
    elif variant == "framesense_v3_nested_overlay_404_retry":
        assert [c["url"] for c in post_calls] == [
            "https://ml-proxy.test/v1/analyze/comb",
            "https://ml-proxy.test/api/v1/analyze/comb",
        ]
        assert res["bee_count"] == 21
        assert res["pipeline_mode"] == "mode_a"
    else:
        get_calls = [c for c in calls if c["method"] == "GET"]
        assert len(get_calls) == 1
        assert get_calls[0]["url"] == "https://ml-proxy.test/v1/inspections/insp-44/overlay.jpg"
        assert get_calls[0]["headers"]["X-Internal-Token"] == "int-tok-m1"
        assert res["bee_count"] == 44


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body_422",
    [
        {
            "detail": {
                "opticalGate": {
                    "tier": "rejected",
                    "causeCode": "blur",
                    "coaching": {"en": "Blurry photo; hold steady.", "sw": "Picha ina ukungu."},
                }
            }
        },
        {
            "gate": {
                "tier": "REJECTED",
                "coaching_en": "Too dark or glared; reshoot in shade.",
                "coaching_sw": "Mwanga mkali au giza; piga kivulini.",
            },
            "rejection_reasons": ["glare"],
        },
    ],
)
async def test_proxy_comb_422_maps_both_rejection_schemas_without_overlay(
    monkeypatch: pytest.MonkeyPatch,
    body_422: Dict[str, Any],
) -> None:
    monkeypatch.setenv("ML_API_URL", "https://ml-proxy.test")

    class _Client422:
        def __init__(self, *_a: Any, **_kw: Any) -> None:
            pass

        async def __aenter__(self) -> "_Client422":
            return self

        async def __aexit__(self, *_a: Any) -> None:
            return None

        async def post(self, *_a: Any, **_kw: Any) -> httpx.Response:
            return httpx.Response(422, json=body_422)

    monkeypatch.setattr(media_mod.httpx, "AsyncClient", _Client422)
    res = await media_mod.analyze_whatsapp_hive_image(_make_comb_jpeg(800, 600), hive_id="HIVE-422")

    assert res["status"] == "optical_quality_rejected"
    assert res["optical_quality"]["tier"] == "rejected"
    assert res["bee_count"] is None
    assert res["health_score"] is None
    assert "overlay_image_bytes" not in res


# ---------------------------------------------------------------------------
# 4. Local Fallback When ML_API_URL Unset (Zero Fabrication + Overlay Kept)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_local_fallback_preserves_overlay_on_provider_unavailable_and_comb_found_false(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for var in (
        "ML_API_URL",
        "GEMINI_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "GOOGLE_API_KEY",
        "OPENAI_API_KEY",
        "GROQ_API_KEY",
        "OPENROUTER_API_KEY",
        "ANTHROPIC_API_KEY",
        "DEEPSEEK_API_KEY",
        "ROBOFLOW_API_KEY",
    ):
        monkeypatch.delenv(var, raising=False)

    comb_bytes = _make_comb_jpeg(1600, 1200)

    # A) vision_provider_unavailable with normal FrameSense -> preserves colored overlay & keeps health_score=None
    res_unavail = await media_mod.analyze_whatsapp_hive_image(
        comb_bytes,
        mime_type="image/jpeg",
        hive_id="HIVE-LOCAL-1",
    )
    assert res_unavail["status"] == "vision_provider_unavailable"
    assert res_unavail["health_score"] is None
    assert res_unavail["varroa_ile_pct"] is None
    assert res_unavail["predicted_health_class"] is None
    ov_bytes = res_unavail.get("overlay_image_bytes")
    assert isinstance(ov_bytes, bytes)
    assert 0 < len(ov_bytes) <= 409_600
    with Image.open(io.BytesIO(ov_bytes)) as ov_img, Image.open(io.BytesIO(comb_bytes)) as src_img:
        assert ov_img.format == "JPEG"
        assert ov_img.mode == "RGB"
        ow, oh = ov_img.size
        assert max(ow, oh) <= 1280
        ov_arr = np.asarray(ov_img, dtype=np.uint8)
        src_scaled = np.asarray(src_img.convert("RGB").resize((ow, oh), Image.Resampling.LANCZOS), dtype=np.uint8)
        assert float(np.mean(np.abs(ov_arr.astype(np.float32) - src_scaled.astype(np.float32)))) > 0.0

    # B) comb_found=False with bee detections -> still renders & preserves overlay_image_bytes
    def _mock_fs_no_comb(rgb: Any, **_kw: Any) -> FrameSenseResult:
        return FrameSenseResult(
            comb_found=False,
            comb_area_fraction=0.0,
            total_cells_detected=0,
            bee_boxes=[BeeCensusBox(0.2, 0.3, 0.3, 0.45, "worker", 0.92)],
            total_bees=1,
            workers_count=1,
        )

    monkeypatch.setattr(media_mod, "_analyze_frame_sense", _mock_fs_no_comb)
    res_no_comb = await media_mod.analyze_whatsapp_hive_image(
        comb_bytes,
        mime_type="image/jpeg",
        hive_id="HIVE-LOCAL-2",
    )
    assert res_no_comb["status"] == "vision_provider_unavailable"
    assert res_no_comb["health_score"] is None
    assert isinstance(res_no_comb.get("overlay_image_bytes"), bytes)
    assert len(res_no_comb["overlay_image_bytes"]) > 0

    # C) Through process_inbound_whatsapp_message -> overlay_image_bytes is stripped from JSON response
    _seed_linked_farmer()
    sent_ov: List[bytes] = []

    async def _cap_send_image(_phone: str, image_bytes: Optional[bytes] = None, **_kw: Any) -> Dict[str, Any]:
        if image_bytes:
            sent_ov.append(image_bytes)
        return {"ok": True, "sent": False, "dry_run": True, "provider": "dry_run"}

    monkeypatch.setattr(wa_mod, "send_whatsapp_image", _cap_send_image)
    turn_res = await wa_mod.process_inbound_whatsapp_message(
        phone_raw="+254712345678",
        text="",
        provider="meta_cloud",
        media={"media_type": "image", "media_bytes": comb_bytes, "mime_type": "image/jpeg"},
    )
    assert len(sent_ov) == 1
    assert "overlay_image_bytes" not in json.dumps(turn_res)


# ---------------------------------------------------------------------------
# 5. Outbound send_whatsapp_image Failure/Success & Single-Reply Metadata Audit
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "case",
    ["meta_ok_true", "meta_ok_false", "twilio_missing_image_url"],
)
async def test_send_whatsapp_image_outcomes_recorded_in_metadata_with_single_reply(
    monkeypatch: pytest.MonkeyPatch,
    case: str,
) -> None:
    _seed_linked_farmer()
    overlay_jpeg = _make_overlay_jpeg(640, 480)
    comb_jpeg = _make_comb_jpeg(1600, 1200)

    async def _fake_analysis(*_a: Any, **_kw: Any) -> Dict[str, Any]:
        return {
            "status": "completed",
            "media_type": "image",
            "pipeline": "framesense_v2_ml_api:mode_b",
            "health_status": "Healthy",
            "health_score": 90,
            "bee_count": 28,
            "total_bees": 28,
            "whatsapp_summary": "🐝 *BeeVision*: Healthy frame (28 bees).",
            "quick_reply_buttons": [{"id": "hive_summary", "title": "Hive Status"}],
            "overlay_image_bytes": overlay_jpeg,
            "overlay_mime_type": "image/jpeg",
            "overlay_caption": "FrameSense: 28 bees",
        }

    text_dispatches: List[str] = []

    async def _cap_interactive(_phone: str, body_text: str, _btns: Any, **_kw: Any) -> Dict[str, Any]:
        text_dispatches.append(body_text)
        return {"ok": True, "sent": True, "provider": "meta_cloud", "status": "sent", "provider_message_id": "wamid.txt.1"}

    async def _cap_text(_phone: str, body_text: str, **_kw: Any) -> Dict[str, Any]:
        text_dispatches.append(body_text)
        return {"ok": True, "sent": True, "provider": "meta_cloud", "status": "sent", "provider_message_id": "wamid.txt.1"}

    monkeypatch.setattr(media_mod, "analyze_whatsapp_hive_image", _fake_analysis)
    monkeypatch.setattr(wa_mod, "send_whatsapp_interactive_buttons", _cap_interactive)
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", _cap_text)

    if case == "twilio_missing_image_url":
        monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC_TEST")
        monkeypatch.setenv("TWILIO_AUTH_TOKEN", "tw_tok")
        monkeypatch.setenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")
        provider = "twilio"
    else:
        provider = "meta_cloud"

        async def _mock_meta_send_image(*_a: Any, **_kw: Any) -> Dict[str, Any]:
            if case == "meta_ok_true":
                return {
                    "ok": True,
                    "sent": True,
                    "dry_run": False,
                    "provider": "meta_cloud",
                    "media_id": "meta_ov_555",
                    "provider_message_id": "wamid.ov.555",
                }
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "error": "Meta Graph API HTTP 500",
            }

        monkeypatch.setattr(wa_mod, "send_whatsapp_image", _mock_meta_send_image)

    res = await wa_mod.process_inbound_whatsapp_message(
        phone_raw="+254712345678",
        text="",
        provider=provider,
        media={"media_type": "image", "media_bytes": comb_jpeg, "mime_type": "image/jpeg"},
    )

    assert len(text_dispatches) == 1
    outbound_rows = [m for m in wa_mod._MEM_MESSAGES if m.get("direction") == "outbound"]
    assert len(outbound_rows) == 1
    db_meta = outbound_rows[0]["metadata"]

    if case == "meta_ok_true":
        assert db_meta["overlay_sent"] is True
        assert db_meta["overlay_media_id"] == "meta_ov_555"
        assert db_meta["overlay_error"] is None
        assert res["overlay_sent"] is True
        assert res["overlay_media_id"] == "meta_ov_555"
    else:
        assert db_meta["overlay_sent"] is False
        assert db_meta["overlay_media_id"] is None
        assert db_meta["overlay_error"]
        assert res["overlay_sent"] is False
        assert "overlay" in text_dispatches[0].lower()
        if case == "twilio_missing_image_url":
            assert "twilio" in text_dispatches[0].lower()


# ---------------------------------------------------------------------------
# 6. Vercel Bundle Purity & services/ml-api WhatsApp Channel Overlay Sizing
# ---------------------------------------------------------------------------


def test_api_requirements_zero_heavy_binary_deps() -> None:
    req_path = REPO_ROOT / "api" / "requirements.txt"
    pkgs = {
        line.strip().split("==")[0].split(">=")[0].split("<=")[0].split("[")[0].strip().lower()
        for line in req_path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    }
    forbidden = {"numpy", "pillow", "pil", "opencv-python", "opencv-python-headless", "torch", "torchvision", "onnxruntime", "ultralytics"}
    assert pkgs.isdisjoint(forbidden), f"Forbidden heavy packages in api/requirements.txt: {pkgs & forbidden}"


def test_ml_api_analyze_comb_whatsapp_channel_produces_bounded_colored_jpeg() -> None:
    ml_api_root = REPO_ROOT / "services" / "ml-api"
    orig_sys_path = list(sys.path)
    saved_app_mods = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    try:
        for k in list(saved_app_mods):
            sys.modules.pop(k, None)
        sys.path.insert(0, str(ml_api_root))
        main_mod = importlib.import_module("app.main")
        client = TestClient(main_mod.app)

        for raw_jpeg in (_make_comb_jpeg(2000, 1500), _make_comb_jpeg(1200, 1600)):
            resp = client.post(
                "/v1/analyze/comb",
                files={"image": ("comb_hd.jpg", raw_jpeg, "image/jpeg")},
                data={"hive_id": "H-ML-1", "include_overlay": "true", "channel": "whatsapp"},
            )
            assert resp.status_code == 200
            body = resp.json()
            ov_b64 = body.get("overlayImageB64")
            assert isinstance(ov_b64, str) and ov_b64
            ov_bytes = base64.b64decode(ov_b64)
            assert 0 < len(ov_bytes) <= 409_600

            with Image.open(io.BytesIO(ov_bytes)) as ov_img, Image.open(io.BytesIO(raw_jpeg)) as src_img:
                assert ov_img.format == "JPEG"
                assert ov_img.mode == "RGB"
                w, h = ov_img.size
                assert max(w, h) <= 1280
                ov_arr = np.asarray(ov_img, dtype=np.uint8)
                src_scaled = np.asarray(src_img.convert("RGB").resize((w, h), Image.Resampling.LANCZOS), dtype=np.uint8)
                diff = float(np.mean(np.abs(ov_arr.astype(np.float32) - src_scaled.astype(np.float32))))
                assert diff > 2.0, f"Expected colored overlay modification on WhatsApp channel, got diff={diff:.3f}"
    finally:
        for k in [k for k in list(sys.modules) if k == "app" or k.startswith("app.")]:
            sys.modules.pop(k, None)
        sys.modules.update(saved_app_mods)
        sys.path[:] = orig_sys_path


def test_proxy_relative_overlay_path_and_zero_signal_abstained_regression() -> None:
    assert media_mod._is_safe_relative_overlay_path("/\\evil.com/x") is False
    assert media_mod._is_safe_relative_overlay_path("/v1/inspections/123/overlay.jpg") is True

    res = media_mod._build_ml_api_comb_response(
        payload={
            "tier": "OPTIMAL",
            "gate": {"tier": "OPTIMAL", "resolution_mode": "hd", "pipeline_mode": "mode_b"},
            "diagnostics": {"brood_solidity_pct": 0.0, "adult_bees": {"count": 0}, "cell_counts": {}},
        },
        image_bytes=_make_comb_jpeg(800, 600),
        hive_id="H-ZERO",
        hive_name="Zero Signal",
        hive_label="Zero Signal",
        caption="",
        lang="en",
    )
    assert res["abstained"] is True
    assert res["predicted_health_class"] is None
    assert res["health_score"] is None
