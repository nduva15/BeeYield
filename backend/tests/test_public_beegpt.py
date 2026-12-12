"""
Tests for the shared Public BeeGPT / CEBA AI streaming endpoint (`/api/public/beegpt`).

Covers:
1. Route registration in `backend/main.py` (no 404/405 in local/Docker/K8s FastAPI).
2. Strict tenant isolation — guests & non-Timothy users NEVER receive Timothy Nduva's data.
3. No fabricated sensor metrics when no devices are paired.
4. Compact telemetry serialization caps huge hive/harvest arrays while keeping totals.
5. Provider failover: Anthropic (primary) -> Gemini (secondary) -> Scoped fallback,
   including SSE framing (`data: {"choices": ...}` + `data: [DONE]`) and `X-Ceba-Provider`.
6. Output sanitization (scrubs JWTs and internal schema identifiers).
"""

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.services.beegpt_public_service import (
    compact_telemetry_context,
    generate_beegpt_completion,
)
from main import app


def _parse_sse(raw: str) -> str:
    parts = []
    for line in raw.splitlines():
        if not line.startswith("data: "):
            continue
        payload = line[6:].strip()
        if payload == "[DONE]":
            break
        parsed = json.loads(payload)
        delta = parsed["choices"][0]["delta"]["content"]
        parts.append(delta)
    return "".join(parts)


def test_compact_telemetry_caps_large_arrays():
    huge = {
        "user": {
            "name": "Timothy Nduva",
            "email": "info@beeyield.com",
            "isTimothy": True,
            "isGuest": False,
            "totalHives": 184,
            "activeHives": 150,
            "totalYieldKg": 843.0,
            "totalBatches": 423,
        },
        "hives": [{"hive_code": f"KIB-{i:03d}", "status": "ACTIVE"} for i in range(184)],
        "harvests": [{"batch_code": f"B-{i:03d}", "quantity_kg": 2.0} for i in range(423)],
        "apiaries": [{"id": "ap-1", "name": "Kibwezi"}],
        "weatherByApiary": {},
        "syncedDevices": [],
    }
    compact = compact_telemetry_context(huge)
    assert len(compact["hives_sample"]) == 15
    assert compact["hives_total"] == 184
    assert len(compact["harvests_recent"]) == 10
    assert compact["harvests_total"] == 423
    assert compact["user"]["totalHives"] == 184
    assert compact["user"]["totalYieldKg"] == 843.0


@pytest.mark.asyncio
async def test_guest_fallback_never_leaks_timothy_data(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_FALLBACK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    with patch("app.services.beegpt_public_service.settings.ANTHROPIC_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GEMINI_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GOOGLE_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GEMINI_FALLBACK_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.OPENAI_API_KEY", None):
        text, provider = await generate_beegpt_completion(
            {
                "messages": [{"role": "user", "content": "Show my hives and harvest batches"}],
                "telemetryContext": {"user": {"name": "Guest Beekeeper", "isGuest": True, "isTimothy": False}},
            }
        )
    assert provider == "fallback"
    assert "Timothy" not in text
    assert "Kibwezi" not in text
    assert "843" not in text
    assert "184" not in text


@pytest.mark.asyncio
async def test_other_user_sensor_fallback_never_invents_readings(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_FALLBACK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    with patch("app.services.beegpt_public_service.settings.ANTHROPIC_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GEMINI_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GOOGLE_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GEMINI_FALLBACK_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.OPENAI_API_KEY", None):
        text, provider = await generate_beegpt_completion(
            {
                "messages": [{"role": "user", "content": "Show my IoT sensor telemetry"}],
                "telemetryContext": {
                    "user": {"id": "u-42", "name": "Jane Wanjiku", "email": "jane@example.com", "isGuest": False, "isTimothy": False},
                    "hives": [{"hive_code": "JW-001", "status": "ACTIVE"}],
                    "syncedDevices": [],
                },
            }
        )
    assert provider == "fallback"
    assert "Jane Wanjiku" in text
    assert "No paired Apisense" in text
    assert "34.8" not in text
    assert "Timothy" not in text


@pytest.mark.asyncio
async def test_anthropic_primary_and_output_scrubbing(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_FALLBACK_API_KEY", raising=False)
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "content": [
            {
                "type": "text",
                "text": "Your brood temperature is optimal. Debug leak: public.iot_telemetry token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc1234567890",
            }
        ]
    }
    with patch("app.services.beegpt_public_service.settings.GEMINI_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GOOGLE_API_KEY", None), \
         patch("app.services.beegpt_public_service.settings.GEMINI_FALLBACK_API_KEY", None), \
         patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)):
        text, provider = await generate_beegpt_completion(
            {"messages": [{"role": "user", "content": "Check my hive"}]},
            header_anthropic_key="sk-ant-test-key-12345",
        )
    assert provider == "anthropic"
    assert "brood temperature is optimal" in text
    assert "public.iot_telemetry" not in text
    assert "eyJhbGci" not in text


def test_public_beegpt_endpoint_registered_and_streams_sse():
    sse_line = (
        'data: {"candidates":[{"content":{"parts":[{"text":"Gemini live response: bees can forage safely today."}]}}]}'
    )

    class _FakeStreamResponse:
        status_code = 200

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def aiter_lines(self):
            yield sse_line

    client = TestClient(app)
    with patch("app.services.beegpt_public_service.settings.ANTHROPIC_API_KEY", None), \
         patch("httpx.AsyncClient.stream", return_value=_FakeStreamResponse()):
        res = client.post(
            "/api/public/beegpt",
            headers={"x-gemini-key": "AIza-test-key-12345"},
            json={
                "messages": [{"role": "user", "content": "Can my bees fly today?"}],
                "promptVariant": "flight-only",
            },
        )
    assert res.status_code == 200
    assert res.headers.get("x-ceba-provider") == "gemini"
    assert "text/event-stream" in res.headers.get("content-type", "")
    assert "data: [DONE]" in res.text
    assembled = _parse_sse(res.text)
    assert "bees can forage safely today" in assembled
