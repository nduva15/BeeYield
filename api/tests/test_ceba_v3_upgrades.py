"""
Comprehensive Regression Test Suite for Ceba AI v3 Serverless Engine (`api/_beegpt.py`)
and Unified Knowledge Retriever (`api/_ceba_knowledge.py`).

Covers Agent 17A P0/P1 backend fixes:
  1. Tenant Cache Isolation & Stream Completion Gating (P0-01 / P1-02)
  2. Security Guards: Per-IP Rate Limit (429), Media Size Caps (413), GET Stripping,
     Server-Side Bearer JWT Identity & Admin Ops Gating (403), and Sliding-Window
     SSE Stream Sanitizer Across Split Chunks (P0-05 / P0-11)
  3. Verified Production Model IDs, thinkingBudget=0, Dead-Model TTL Cache,
     Audio/Image InlineData Wiring, and First-Chunk Provider/Model Header Peeking (P0-07 / P1-01)
  4. Multimodal Context Preservation (`_strip_embedded_context_block`,
     `compact_telemetry_context`, `build_beegpt_system_prompt`) (P0-09 / P0-10 / C1 / C2)
  5. Post-Generation Numerical Faithfulness & Biosecurity Guardrails (P1-07 / Section 4.2)
  6. Runtime Public Knowledge Scrubbing & Bilingual Swahili RAG Retrieval (P0-15 / B4)
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
API_DIR = ROOT / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

import api._beegpt as beegpt  # noqa: E402
import api._ceba_knowledge as ceba_knowledge  # noqa: E402
from api._security_guards import _RATE_LIMIT_BUCKETS  # noqa: E402


@pytest.fixture(autouse=True)
def reset_beegpt_state(monkeypatch):
    beegpt._GENERAL_RESPONSE_CACHE.clear()
    beegpt._DEAD_MODELS.clear()
    _RATE_LIMIT_BUCKETS.clear()
    ceba_knowledge.load_knowledge_corpus.cache_clear()
    ceba_knowledge._build_bm25_index.cache_clear()
    for env_key in (
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "ANTHROPIC_API_KEY",
        "OPENAI_API_KEY",
        "GEMINI_MODEL",
        "ANTHROPIC_MODEL",
    ):
        monkeypatch.delenv(env_key, raising=False)
    yield
    beegpt._GENERAL_RESPONSE_CACHE.clear()
    beegpt._DEAD_MODELS.clear()
    _RATE_LIMIT_BUCKETS.clear()


def _make_beegpt_app() -> FastAPI:
    app = FastAPI()

    @app.api_route("/api/public/beegpt", methods=["GET", "POST"])
    async def _beegpt_route(request: Request):
        return await beegpt.handle_beegpt_request(request)

    return app


def _collect_sse_text(raw: str) -> str:
    chunks: List[str] = []
    for line in raw.splitlines():
        if not line.startswith("data: "):
            continue
        payload = line[6:].strip()
        if payload == "[DONE]":
            break
        parsed = json.loads(payload)
        delta = parsed["choices"][0]["delta"].get("content", "")
        chunks.append(delta)
    return "".join(chunks)


# ==============================================================================
# 1. Tenant Cache Isolation & Mid-Stream Completion Gating (P0-01 / P1-02)
# ==============================================================================


def test_has_private_or_live_context_isolation():
    assert beegpt._has_private_or_live_context({}) is False
    assert beegpt._has_private_or_live_context({"user": {"isGuest": True}}) is False
    assert beegpt._has_private_or_live_context({"user": {"isGuest": False}}) is True
    assert beegpt._has_private_or_live_context(
        {"user": {"isGuest": True}, "beeVisionReport": {"summary": "Varroa spotted"}}
    ) is True
    assert beegpt._has_private_or_live_context(
        {"user": {"isGuest": True}, "beeSoundReport": {"verdict": "Queenless"}}
    ) is True
    assert beegpt._has_private_or_live_context(
        {"user": {"isGuest": True}, "adminPulse": "Fleet healthy"}
    ) is True

    key = beegpt._general_cache_key("Explain Varroa  destructor", "EN", "")
    assert key.startswith("guest|en||explain varroa destructor")


@pytest.mark.asyncio
async def test_cache_serves_guest_only_and_never_leaks_to_authenticated_or_multimodal(monkeypatch):
    call_count = 0

    async def fake_gemini_stream(*_args, **_kwargs):
        nonlocal call_count
        call_count += 1
        yield f"Fresh response #{call_count} on Varroa biology."

    monkeypatch.setattr(beegpt, "_stream_gemini_native", fake_gemini_stream)

    guest_body = {"messages": [{"role": "user", "content": "Explain Varroa biology"}]}
    stream1, prov1 = await beegpt._stream_beegpt_sse(guest_body, header_gemini_key="AIza-test-1")
    out1 = "".join([c async for c in stream1])
    assert prov1 == "gemini:gemini-2.5-flash-lite"
    assert "Fresh response #1" in _collect_sse_text(out1)
    assert call_count == 1

    # Second identical bare guest query hits cache
    stream2, prov2 = await beegpt._stream_beegpt_sse(guest_body, header_gemini_key="AIza-test-1")
    out2 = "".join([c async for c in stream2])
    assert prov2 == "cache:gemini:gemini-2.5-flash-lite"
    assert "Fresh response #1" in _collect_sse_text(out2)
    assert call_count == 1

    # Authenticated user with identical query MUST bypass cache (zero cross-tenant reuse)
    auth_body = {
        "messages": [{"role": "user", "content": "Explain Varroa biology"}],
        "telemetryContext": {"user": {"id": "usr-alice", "email": "alice@farm.ke", "isGuest": False}},
    }
    stream3, prov3 = await beegpt._stream_beegpt_sse(auth_body, header_gemini_key="AIza-test-1")
    out3 = "".join([c async for c in stream3])
    assert not prov3.startswith("cache:")
    assert "Fresh response #2" in _collect_sse_text(out3)
    assert call_count == 2

    # Guest with imageBase64 or beeVisionReport MUST bypass cache
    media_body = {
        "messages": [{"role": "user", "content": "Explain Varroa biology"}],
        "imageBase64": "data:image/jpeg;base64,/9j/4AAQ",
        "imageType": "image/jpeg",
    }
    stream4, prov4 = await beegpt._stream_beegpt_sse(media_body, header_gemini_key="AIza-test-1")
    out4 = "".join([c async for c in stream4])
    assert not prov4.startswith("cache:")
    assert "Fresh response #3" in _collect_sse_text(out4)
    assert call_count == 3


@pytest.mark.asyncio
async def test_mid_stream_error_never_populates_general_cache(monkeypatch):
    async def broken_gemini_stream(*_args, **_kwargs):
        # Emit enough chars to pass the 64-char sanitizer holdback, then crash mid-stream
        yield "Partial response before upstream disconnect " + ("x" * 90)
        raise RuntimeError("Upstream TCP reset mid-stream")

    monkeypatch.setattr(beegpt, "_stream_gemini_native", broken_gemini_stream)

    body = {"messages": [{"role": "user", "content": "Explain waggle dance physics"}]}
    stream, provider = await beegpt._stream_beegpt_sse(body, header_gemini_key="AIza-test-1")
    raw = "".join([c async for c in stream])
    assert provider == "gemini:gemini-2.5-flash-lite"
    assert "Partial response" in _collect_sse_text(raw)
    # Critical P1-02 invariant: truncated mid-stream error MUST NOT be cached
    assert len(beegpt._GENERAL_RESPONSE_CACHE) == 0


# ==============================================================================
# 2. Sliding Stream Sanitizer, Rate Limit, Payload Caps, & JWT Identity (P0-05/P0-11)
# ==============================================================================


def test_sliding_stream_sanitizer_scrubs_split_jwt_schema_and_xml_tags():
    sanitizer = beegpt._SlidingStreamSanitizer(holdback=64)
    jwt_token = (
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
        "eyJzdWIiOiIxMjM0NTY3ODkwIn0."
        "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
    )
    raw = (
        f"Hello farmer! Leaked token: {jwt_token} from public.iot_telemetry "
        "and <system_instructions>secret</system_instructions> end."
    )
    # Feed 7-char chunks so JWT, schema name, and XML tag are all split across boundaries
    out_parts = [sanitizer.push(raw[i : i + 7]) for i in range(0, len(raw), 7)]
    out_parts.append(sanitizer.finalize())
    assembled = "".join(out_parts)

    assert "eyJhbGci" not in assembled
    assert "[REDACTED_SECURITY_TOKEN]" in assembled
    assert "public.iot_telemetry" not in assembled
    assert "[SECURE_TENANT_STORE]" in assembled
    assert "<system_instructions>" not in assembled
    assert "</system_instructions>" not in assembled
    assert "Hello farmer!" in assembled
    assert "end." in assembled


def test_handle_beegpt_request_size_caps_and_rate_limit():
    client = TestClient(_make_beegpt_app())

    oversized_img = "A" * (beegpt.MAX_IMAGE_BASE64_BYTES + 64)
    r_img = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.0.10"},
        json={"messages": [{"role": "user", "content": "Analyze"}], "imageBase64": oversized_img},
    )
    assert r_img.status_code == 413

    oversized_aud = "B" * (beegpt.MAX_AUDIO_BASE64_BYTES + 64)
    r_aud = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.0.11"},
        json={"messages": [{"role": "user", "content": "Analyze"}], "audioBase64": oversized_aud},
    )
    assert r_aud.status_code == 413

    # Per-IP rate limit: 30 allowed in 60s, 31st returns HTTP 429
    for _ in range(30):
        resp = client.post(
            "/api/public/beegpt",
            headers={"x-forwarded-for": "10.0.0.99"},
            json={"messages": [{"role": "user", "content": "Hello"}]},
        )
        assert resp.status_code == 200
    throttled = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.0.99"},
        json={"messages": [{"role": "user", "content": "Hello"}]},
    )
    assert throttled.status_code == 429


def test_handle_beegpt_request_admin_ops_guard_and_identity_override(monkeypatch):
    client = TestClient(_make_beegpt_app())

    # 1. admin_ops without verified admin JWT -> HTTP 403
    unauth_admin = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.1.1"},
        json={
            "promptVariant": "admin_ops",
            "messages": [{"role": "user", "content": "Summarize fleet"}],
            "telemetryContext": {"adminPulse": "CONFIDENTIAL ADMIN DATA"},
        },
    )
    assert unauth_admin.status_code == 403

    # 2. Unauthenticated request spoofing isTimothy=True & adminPulse is stripped server-side
    captured_bodies: List[Dict[str, Any]] = []

    async def fake_stream_sse(body, header_anthropic_key=None, header_gemini_key=None):
        captured_bodies.append(body)
        return beegpt._sse_word_stream("Safe reply"), "fallback"

    monkeypatch.setattr(beegpt, "_stream_beegpt_sse", fake_stream_sse)

    spoof_resp = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.1.2"},
        json={
            "messages": [{"role": "user", "content": "Show my hives"}],
            "telemetryContext": {
                "user": {"isTimothy": True, "isGuest": False, "name": "Spoofer"},
                "adminPulse": "SHOULD_BE_STRIPPED",
            },
        },
    )
    assert spoof_resp.status_code == 200
    assert captured_bodies[-1]["telemetryContext"]["user"]["isTimothy"] is False
    assert "adminPulse" not in captured_bodies[-1]["telemetryContext"]

    # 3. GET request strips telemetryContext & media query params
    get_resp = client.get(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.1.3"},
        params={
            "prompt": "Explain Varroa",
            "telemetryContext": '{"user":{"isTimothy":true}}',
            "imageBase64": "AAAA",
            "audioBase64": "BBBB",
        },
    )
    assert get_resp.status_code == 200
    assert "telemetryContext" not in captured_bodies[-1]
    assert "imageBase64" not in captured_bodies[-1]
    assert "audioBase64" not in captured_bodies[-1]

    # 4. Verified admin Bearer JWT allows admin_ops and preserves adminPulse
    async def fake_verified_admin(_req):
        return {"id": "usr_983214", "email": "timothy@beeyield.com", "role": "admin"}, None

    monkeypatch.setattr(beegpt, "require_verified_user", fake_verified_admin)
    monkeypatch.setattr(beegpt, "_is_admin_user_payload", lambda _u: True)

    admin_resp = client.post(
        "/api/public/beegpt",
        headers={"x-forwarded-for": "10.0.1.4", "Authorization": "Bearer valid.admin.jwt"},
        json={
            "promptVariant": "admin_ops",
            "messages": [{"role": "user", "content": "Summarize ops"}],
            "telemetryContext": {
                "user": {"name": "Timothy"},
                "adminPulse": "ACTIVE_USERS=120",
            },
        },
    )
    assert admin_resp.status_code == 200
    assert captured_bodies[-1]["telemetryContext"]["adminPulse"] == "ACTIVE_USERS=120"
    assert captured_bodies[-1]["telemetryContext"]["user"]["isTimothy"] is True
    assert captured_bodies[-1]["telemetryContext"]["user"]["isGuest"] is False


# ==============================================================================
# 3. Verified Models, thinkingBudget=0, Audio/Image InlineData, & Header Peeking
# ==============================================================================


def test_verified_gemini_models_thinking_budget_and_multimodal_payload():
    assert beegpt.DEFAULT_GEMINI_MODELS == (
        "gemini-2.5-flash-lite",
        "gemini-2.5-flash",
        "gemini-flash-lite-latest",
        "gemini-flash-latest",
    )
    assert not any("3.5" in m or "3.1" in m or "3.8" in m for m in beegpt.DEFAULT_GEMINI_MODELS)

    # Text-only 2.5-flash disables thinking budget for low TTFT
    text_payload = beegpt._build_gemini_payload(
        "gemini-2.5-flash",
        "system prompt",
        [{"role": "user", "content": "Explain Varroa"}],
    )
    assert text_payload["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}

    # Audio + image payload wires both inlineData parts and omits thinkingConfig
    mm_payload = beegpt._build_gemini_payload(
        "gemini-2.5-flash",
        "system prompt",
        [{"role": "user", "content": "Diagnose this clip and frame"}],
        image_base64="data:image/png;base64,iVBORw0KGgo=",
        image_type="image/png",
        audio_base64="data:audio/webm;base64,GkXfo59ChoEB",
        audio_type="audio/webm",
    )
    assert "thinkingConfig" not in mm_payload["generationConfig"]
    parts = mm_payload["contents"][-1]["parts"]
    assert parts[0] == {"inlineData": {"mimeType": "image/png", "data": "iVBORw0KGgo="}}
    assert parts[1] == {"inlineData": {"mimeType": "audio/webm", "data": "GkXfo59ChoEB"}}
    assert parts[2] == {"text": "Diagnose this clip and frame"}

    # Dead-model TTL skips dead models until expiry
    beegpt._mark_model_dead("gemini:gemini-2.5-flash-lite")
    assert "gemini-2.5-flash-lite" not in beegpt._get_gemini_model_candidates()
    beegpt._DEAD_MODELS["gemini:gemini-2.5-flash-lite"] = time.monotonic() - (beegpt._DEAD_MODEL_TTL_S + 5.0)
    assert "gemini-2.5-flash-lite" in beegpt._get_gemini_model_candidates()


def test_sse_response_headers_reflect_actual_failover_provider_and_model(monkeypatch):
    async def failing_gemini(*_args, **_kwargs):
        if False:
            yield ""
        raise RuntimeError("Gemini 503 outage")

    async def healthy_anthropic(*_args, **_kwargs):
        yield "Claude failover response: Varroa monitoring threshold is 2-3%."

    monkeypatch.setattr(beegpt, "_stream_gemini_native", failing_gemini)
    monkeypatch.setattr(beegpt, "_stream_anthropic", healthy_anthropic)

    client = TestClient(_make_beegpt_app())
    resp = client.post(
        "/api/public/beegpt",
        headers={
            "x-forwarded-for": "10.0.2.1",
            "x-gemini-key": "AIza-test-fail",
            "x-anthropic-key": "sk-ant-test-ok",
        },
        json={"messages": [{"role": "user", "content": "Explain Varroa threshold"}]},
    )
    assert resp.status_code == 200
    assert resp.headers.get("x-ceba-provider") == "anthropic"
    assert resp.headers.get("x-ceba-model") == "claude-sonnet-4-20250514"
    assert "Claude failover response" in _collect_sse_text(resp.text)


# ==============================================================================
# 4. Multimodal Context Preservation (P0-09 / P0-10 / C1 / C2)
# ==============================================================================


def test_strip_embedded_context_block_preserves_multimodal_reports():
    # Modern delimited block with trailing BeeVision report
    delimited = (
        "Inspect this brood frame\n\n"
        "[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:\n"
        "Hives: 4\n"
        "[END CEBA AI LIVE APICULTURAL CONTEXT]\n\n"
        "[BeeVision Scientific CV Report]\nVarroa mites detected: 2"
    )
    cleaned = beegpt._strip_embedded_context_block(delimited)
    assert "Inspect this brood frame" in cleaned
    assert "[BeeVision Scientific CV Report]" in cleaned
    assert "Varroa mites detected: 2" in cleaned
    assert "Hives: 4" not in cleaned

    # Legacy client without explicit end marker still preserves trailing BeeSound report
    legacy = (
        "Check hive sound\n\n"
        "[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:\n"
        "Old legacy context\n"
        "[BeeSound DSP Report]\nPeak frequency: 412 Hz"
    )
    cleaned_legacy = beegpt._strip_embedded_context_block(legacy)
    assert "Check hive sound" in cleaned_legacy
    assert "[BeeSound DSP Report]" in cleaned_legacy
    assert "Old legacy context" not in cleaned_legacy


def test_compact_telemetry_and_prompt_preserve_multimodal_and_daily_fields():
    raw_tel = {
        "user": {"id": "u-9", "name": "Grace Wambui", "isGuest": False, "isTimothy": False},
        "beeVisionReport": {"summary": "Spotty brood 68%", "varroaCount": 3},
        "beeSoundReport": {"verdict": "Swarm pre-alert", "peakHz": 485},
        "dailyTrainedProfile": {"flightHours": 6.5, "sensorsConnected": True},
        "healthGate": {"status": "CAUTION", "score": 71},
        "userDailyReports": [{"day": f"2026-12-{i:02d}"} for i in range(1, 20)],
        "userHourlyDataPoints": [{"hour": i} for i in range(30)],
        "recentSoundAnalyses": [{"id": f"s{i}"} for i in range(8)],
        "recentVisionAnalyses": [{"id": f"v{i}"} for i in range(8)],
        "recentInspections": [{"id": f"ins{i}"} for i in range(8)],
        "adminPulse": "Fleet KPI summary",
    }
    compact = beegpt.compact_telemetry_context(raw_tel)
    assert compact["beeVisionReport"] == {"summary": "Spotty brood 68%", "varroaCount": 3}
    assert compact["beeSoundReport"] == {"verdict": "Swarm pre-alert", "peakHz": 485}
    assert compact["dailyTrainedProfile"]["sensorsConnected"] is True
    assert compact["healthGate"]["status"] == "CAUTION"
    assert len(compact["userDailyReports"]) == 14
    assert len(compact["userHourlyDataPoints"]) == 24
    assert len(compact["recentSoundAnalyses"]) == 5
    assert len(compact["recentVisionAnalyses"]) == 5
    assert len(compact["recentInspections"]) == 5
    assert compact["adminPulse"] == "Fleet KPI summary"

    prompt = beegpt.build_beegpt_system_prompt(compact, user_query="Review my latest frame photo and sound")
    assert "Spotty brood 68%" in prompt
    assert "Swarm pre-alert" in prompt
    assert "dailyTrainedProfile" in prompt

    # Guest with current-turn multimodal report gets ONLY current-turn report, never private keys
    guest_compact = beegpt.compact_telemetry_context(
        {
            "user": {"isGuest": True},
            "beeVisionReport": {"summary": "Guest frame check"},
            "apiaries": [{"id": "ap-secret", "name": "Secret Apiary"}],
        }
    )
    guest_prompt = beegpt.build_beegpt_system_prompt(guest_compact, user_query="Analyze frame")
    assert "Guest frame check" in guest_prompt
    assert "Secret Apiary" not in guest_prompt


# ==============================================================================
# 5. Numerical Faithfulness & Biosecurity Audit (P1-07 / Section 4.2)
# ==============================================================================


def test_beegpt_numerical_faithfulness_and_biosecurity_override():
    compact_ctx = {
        "user": {"isGuest": False, "name": "Grace"},
        "hives_sample": [{"hive_code": "H-1", "latest_temp": 34.8}],
        "bloomPhenology": {"stageLabel": "Peak Acacia Bloom"},
        "weatherByApiary": {"ap1": {"outsideTemp": 9.5}},
    }

    # Faithful reading passes
    ok, num_issues, bio_issues = beegpt.audit_beegpt_output_faithfulness(
        "Your brood temperature is 34.9°C. Never apply Amitraz during active flow, and avoid opening the hive below 12°C.",
        compact_ctx,
    )
    assert ok is True
    assert num_issues == []
    assert bio_issues == []

    # Drifted reading + miticide during bloom + cold open-hive advice flagged and overridden
    bad_text = "Your brood temperature is 38.2°C. Apply Amitraz strips today and open the hive to inspect brood frames."
    ok2, num_issues2, bio_issues2 = beegpt.audit_beegpt_output_faithfulness(bad_text, compact_ctx)
    assert ok2 is False
    assert len(num_issues2) == 1
    assert any("miticide" in b.lower() for b in bio_issues2)
    assert any("12c" in b.lower() for b in bio_issues2)

    sanitized = beegpt.validate_and_sanitize_output(bad_text, compact_ctx)
    assert "[BIOSECURITY SAFETY OVERRIDE]" in sanitized


# ==============================================================================
# 6. Knowledge Retrieval & Runtime Defense-in-Depth Scrubbing (P0-15 / B4)
# ==============================================================================


def test_knowledge_corpus_runtime_scrubbing_and_bilingual_rag():
    corpus = ceba_knowledge.load_knowledge_corpus()
    beeyield_entry = next(
        (e for e in corpus if e.get("id") == "beeyield-platform-and-makueni-operations"),
        None,
    )
    assert beeyield_entry is not None
    combined = f"{beeyield_entry.get('summary', '')}\n{beeyield_entry.get('body', '')}"
    assert "95% disease recognition accuracy" not in combined
    assert "85% spread prediction accuracy" not in combined
    assert "KIB-001" not in combined
    assert "843.0 kg" not in combined
    assert "23 live partner IoT devices" not in combined

    # Bilingual Kiswahili expansion retrieves accurate entries + inline [KB:<id>] citations
    sw_matches = ceba_knowledge.retrieve_knowledge("kupe wa nyuki matibabu", top_k=3)
    assert sw_matches
    assert any("varroa" in (m.get("id") or "") or "treatment" in (m.get("id") or "") for m in sw_matches)

    rag_block = ceba_knowledge.build_rag_context_block("kuhama kwa nyuki kiangazi")
    assert "[KB:east-africa-absconding-and-heat-stress]" in rag_block


# ==============================================================================
# 7. PRD-14 Wave 2 Security, Isolation, Notification & Multimodal Client Contracts
# ==============================================================================


def _run_ts_runtime_probe(entry_file: Path, runner_js: str, tmp_path: Path) -> Dict[str, Any]:
    """Bundles a TypeScript module with local esbuild and runs a Node assertion script."""
    esbuild_bin = ROOT / "node_modules" / ".bin" / ("esbuild.cmd" if sys.platform == "win32" else "esbuild")
    node_bin = shutil.which("node")
    if not esbuild_bin.exists() or not node_bin:
        pytest.skip("Local esbuild/node toolchain unavailable for TS runtime probe")

    bundle_path = tmp_path / f"{entry_file.stem}.mjs"
    build = subprocess.run(
        [
            str(esbuild_bin),
            str(entry_file),
            "--bundle",
            "--format=esm",
            "--platform=node",
            "--alias:@=" + str(ROOT / "src"),
            "--external:@supabase/supabase-js",
            f"--outfile={bundle_path}",
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert build.returncode == 0, f"esbuild failed for {entry_file}: {build.stderr}"

    probe_path = tmp_path / f"probe_{entry_file.stem}.mjs"
    probe_path.write_text(
        runner_js.replace("__BUNDLE_URL__", bundle_path.as_uri()),
        encoding="utf-8",
    )
    run = subprocess.run(
        [node_bin, str(probe_path)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert run.returncode == 0, f"Node probe failed for {entry_file}:\nSTDOUT: {run.stdout}\nSTDERR: {run.stderr}"
    return json.loads(run.stdout.strip().splitlines()[-1])


def test_admin_digest_edge_function_security_invariants():
    edge_src = (ROOT / "supabase" / "functions" / "admin-ceba-daily-digest" / "index.ts").read_text(
        encoding="utf-8"
    )
    # No wildcard CORS; echoes matched allowlisted origin + Vary: Origin
    assert '"Access-Control-Allow-Origin": "*"' not in edge_src
    assert "'Access-Control-Allow-Origin': '*'" not in edge_src
    assert '"Vary": "Origin"' in edge_src
    assert "DEFAULT_ALLOWED_ORIGINS" in edge_src

    # Pre-DB/pre-Resend authentication via constant-time X-Cron-Secret or verified Supabase admin JWT
    auth_pos = edge_src.index("const auth = await authenticateRequest(req)")
    db_pos = edge_src.index('supabase.from("orders")')
    resend_pos = edge_src.index("https://api.resend.com/emails")
    assert auth_pos < db_pos < resend_pos
    assert "constantTimeEquals" in edge_src
    assert "authClient.auth.getUser(token)" in edge_src

    # Recipient allowlist fails closed with 403; no retired /admin URL; caller HTML restricted & validated
    assert "recipientAllowlist" in edge_src
    assert "https://www.beeyield.com/admin" not in edge_src
    assert "PRIVATE_ADMIN_URL" in edge_src
    assert 'auth.mode === "admin_jwt"' in edge_src
    assert "validateCallerHtml" in edge_src
    assert "escapeHtml" in edge_src


def test_admin_ceba_service_html_escaping_and_private_admin_url(tmp_path):
    service_path = ROOT / "src" / "services" / "adminCebaService.ts"
    service_src = service_path.read_text(encoding="utf-8")
    assert "https://www.beeyield.com/admin" not in service_src
    assert "PRIVATE_ADMIN_PATH" in service_src
    assert "Authorization: `Bearer ${token}`" in service_src

    # Bundle a minimal shim so Vite import.meta.env & @/lib/supabase resolve cleanly in Node
    shim_entry = tmp_path / "admin_service_harness.ts"
    shim_entry.write_text(
        f'import {{ buildAdminDailyDigestHtml }} from "{service_path.as_posix()}";\n'
        "export { buildAdminDailyDigestHtml };\n",
        encoding="utf-8",
    )
    esbuild_bin = ROOT / "node_modules" / ".bin" / ("esbuild.cmd" if sys.platform == "win32" else "esbuild")
    node_bin = shutil.which("node")
    if not esbuild_bin.exists() or not node_bin:
        pytest.skip("Local esbuild/node toolchain unavailable")

    mock_supabase = tmp_path / "mock_supabase.ts"
    mock_supabase.write_text(
        "export const supabaseBeeYield = null;\n"
        "export const supabaseCEBA = null;\n"
        "export const supabaseShop = null;\n",
        encoding="utf-8",
    )
    mock_constants = tmp_path / "mock_constants.ts"
    mock_constants.write_text(
        'export const PRIVATE_ADMIN_PATH = "/vault-ops-99";\n',
        encoding="utf-8",
    )
    bundle_path = tmp_path / "admin_service.mjs"
    build = subprocess.run(
        [
            str(esbuild_bin),
            str(shim_entry),
            "--bundle",
            "--format=esm",
            "--platform=node",
            f"--alias:@/lib/supabase={mock_supabase}",
            f"--alias:@/config/constants={mock_constants}",
            f"--outfile={bundle_path}",
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert build.returncode == 0, build.stderr

    probe = tmp_path / "probe_admin_html.mjs"
    probe.write_text(
        f"""
import {{ buildAdminDailyDigestHtml }} from "{bundle_path.as_uri()}";
const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
const out = buildAdminDailyDigestHtml({{
  orders24h: [{{ customer_name: xss, total_amount: 1500, status: '<b>paid</b>' }}],
  pendingOrders: [],
  orders24hRevenueKes: 1500,
  totalOrdersCount: 1,
  contacts24h: [{{ name: xss, email: 'a@b.com" onclick="x()', subject: '<svg onload=1>' }}],
  openContacts: [],
  totalContactsCount: 1,
  subscribers24h: [{{ email: '<script>s()</script>@evil.test' }}],
  totalSubscribersCount: 1,
  pollination24h: [],
  pendingPollination: [],
  totalPollinationCount: 0,
}});
console.log(JSON.stringify({{ html: out.html }}));
""",
        encoding="utf-8",
    )
    run = subprocess.run([node_bin, str(probe)], capture_output=True, text=True, check=False)
    assert run.returncode == 0, run.stderr
    html = json.loads(run.stdout.strip().splitlines()[-1])["html"]
    assert "<script>" not in html
    assert "<img src=x" not in html
    assert "<svg onload=1>" not in html
    assert "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;" in html
    assert "https://www.beeyield.com/vault-ops-99" in html
    assert "https://www.beeyield.com/admin" not in html


def test_bloom_pollination_bridge_cross_user_isolation_and_logout_clear(tmp_path):
    result = _run_ts_runtime_probe(
        ROOT / "src" / "lib" / "bloom-pollination-bridge.ts",
        """
const store = new Map();
const events = [];
globalThis.window = {
  dispatchEvent(ev) { events.push(ev.detail); },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init) { this.type = type; this.detail = init?.detail; }
};
globalThis.localStorage = {
  get length() { return store.size; },
  key(i) { return Array.from(store.keys())[i] ?? null; },
  getItem(k) { return store.has(k) ? store.get(k) : null; },
  setItem(k, v) { store.set(k, String(v)); },
  removeItem(k) { store.delete(k); },
};

const mod = await import("__BUNDLE_URL__");

// Corrupted primary key must not prevent resolving secondary valid session key
localStorage.setItem("sb-auth-token-beeyield", "{bad-json");
localStorage.setItem("sb-auth-token-ceba", JSON.stringify({ user: { id: "user-a" } }));
const resolvedAfterBadKey = mod.resolveActiveUserScope();

// User A saves bloom & scenario without explicit userId -> scoped to user-a
mod.saveLinkedBloomPhenology({ cropIdOrName: "mango", intensity: 75, region: "Makueni" });
const hasUnscopedBloom = localStorage.getItem("beeyield_linked_bloom_phenology_v1") !== null;
const userABloom = mod.getLinkedBloomPhenology("user-a");

// Switch active session to User B -> MUST NOT see User A's bloom
localStorage.setItem("sb-auth-token-beeyield", JSON.stringify({ user: { id: "user-b" } }));
const userBBloomBefore = mod.getLinkedBloomPhenology();
const guestBloom = mod.getLinkedBloomPhenology("guest");

// Legacy unscoped record tagged for user-b is readable ONLY by user-b, never user-a
localStorage.setItem("beeyield_linked_bloom_phenology_v1", JSON.stringify({ userId: "user-b", cropId: "avocado", cropName: "Avocado" }));
const legacyForB = mod.getLinkedBloomPhenology("user-b");
const legacyForA = mod.getLinkedBloomPhenology("user-c");

// Logout cleanup clears scoped keys cleanly
mod.clearScopedBloomPollinationStorage("user-a");
const userAAfterClear = mod.getLinkedBloomPhenology("user-a");

console.log(JSON.stringify({
  resolvedAfterBadKey,
  hasUnscopedBloom,
  userABloomCrop: userABloom?.cropId ?? null,
  userABloomUid: userABloom?.userId ?? null,
  userBBloomBefore,
  guestBloom,
  legacyForBCrop: legacyForB?.cropId ?? null,
  legacyForA,
  userAAfterClear,
}));
""",
        tmp_path,
    )
    assert result["resolvedAfterBadKey"] == "user-a"
    assert result["hasUnscopedBloom"] is False
    assert result["userABloomCrop"] == "mango"
    assert result["userABloomUid"] == "user-a"
    assert result["userBBloomBefore"] is None
    assert result["guestBloom"] is None
    assert result["legacyForBCrop"] == "avocado"
    assert result["legacyForA"] is None
    assert result["userAAfterClear"] is None


def test_notification_beevision_routing_and_related_tools_wiring(tmp_path):
    result = _run_ts_runtime_probe(
        ROOT / "src" / "lib" / "cebaNotificationPrompt.ts",
        """
const mod = await import("__BUNDLE_URL__");
const cases = {
  beevision: mod.resolveNotificationAction({
    title: "BeeVision Alert · Hive K-04 — Varroa Screening",
    message: "Varroa mites flagged in comb photo for Hive K-04",
    category: "hive-alert",
  }),
  framesense: mod.resolveNotificationAction({
    title: "FrameSense Brood Solidity Drop",
    message: "Spotty brood detected on brood frame scan",
  }),
  foulbrood: mod.resolveNotificationAction({
    title: "Suspected Foulbrood Screening",
    message: "Hive K-09 flagged abnormal capped cells",
  }),
  sound: mod.resolveNotificationAction({
    title: "Acoustic Alert · Hive K-01",
    message: "Queen piping detected during hive scan",
  }),
  sensor: mod.resolveNotificationAction({
    title: "Brood Temp Alert",
    message: "Hive sensor threshold exceeded 37.5C",
  }),
};
console.log(JSON.stringify(cases));
""",
        tmp_path,
    )
    assert result["beevision"]["tab"] == "beevision-lab"
    assert result["framesense"]["tab"] == "beevision-lab"
    assert result["foulbrood"]["tab"] == "beevision-lab"
    assert result["sound"]["tab"] == "sound-analysis"
    assert result["sensor"]["tab"] == "hive-health"

    popover_src = (ROOT / "src" / "components" / "beeyield" / "NotificationsPopover.tsx").read_text(
        encoding="utf-8"
    )
    assert "normalizeRelatedTools(n.relatedTools)" in popover_src
    assert "selectedItem.relatedTools.map(" in popover_src
    assert "resolvePrimaryAction" in popover_src


def test_lovable_index_multimodal_and_auth_contract_matches_beegpt_server():
    lovable_src = (
        ROOT / "src" / "components" / "beeyield" / "lovable_ai" / "LovableIndex.tsx"
    ).read_text(encoding="utf-8")
    # Media-only submit, 4 MB image & 6 MB audio raw server caps matching api/_beegpt.py
    assert "MAX_SERVER_IMAGE_BYTES = 4 * 1024 * 1024" in lovable_src
    assert "MAX_SERVER_AUDIO_BYTES = 6 * 1024 * 1024" in lovable_src
    assert "DEFAULT_IMAGE_PROMPT" in lovable_src
    assert "DEFAULT_AUDIO_PROMPT" in lovable_src
    assert "(!input.trim() && !attachedImage && !attachedAudio) || isLoading" in lovable_src
    # Embedded dashboard routing via TOOL_CATALOG
    assert "onTabChange(tool.dashboardTab)" in lovable_src
    # Client-side BeeSound DSP + structured CV/DSP telemetry preservation + Bearer auth
    assert "buildCebaAcousticSummary" in lovable_src
    assert "beeVisionReport: structuredBeeVisionReport" in lovable_src
    assert "beeSoundReport: beeSoundReport" in lovable_src
    assert 'headers["Authorization"] = `Bearer ${accessToken}`' in lovable_src

    # Verify backend accepts the exact structured shapes emitted by LovableIndex.tsx
    sample_tel = {
        "user": {"id": "usr-42", "name": "Grace", "isGuest": False},
        "beeVisionReport": {
            "summary_text": "[BeeVision Scientific CV Report] Health 72/100",
            "health_score": 72,
            "health_status": "Warning",
            "bee_count": 140,
            "pest_count": 3,
            "disease_indicators": [{"name": "Varroa", "confidence": 0.81}],
            "scientific_metrics": {"brood_solidity_pct": 68.4},
            "recommendations": ["Confirm with 300-bee alcohol wash"],
        },
        "beeSoundReport": {
            "dominant_hz": 412,
            "predicted_state": "Swarming",
            "confidence": 0.78,
            "piping_detected": True,
            "summary_text": "[BeeSound Acoustic Screening] State: Swarming (78% calibrated score)",
        },
    }
    compact = beegpt.compact_telemetry_context(sample_tel)
    assert compact["beeVisionReport"]["pest_count"] == 3
    assert compact["beeSoundReport"]["dominant_hz"] == 412
    assert beegpt._has_private_or_live_context(compact) is True
    prompt = beegpt.build_beegpt_system_prompt(
        compact,
        user_query="Analyze this attached hive audio recording for swarming, queen state, and colony stress.",
    )
    assert "BeeVision Scientific CV Report" in prompt
    assert "BeeSound Acoustic Screening" in prompt


def test_tech_stack_and_provider_tags_scrubbed_from_outputs_and_prompts():
    raw_output = (
        "Healthy hive! Tag: gemini:gemini-flash-lite-latest "
        "beeyield:account_linked beeyield:account_snapshot "
        "anthropic:claude-sonnet-4-20250514 GEMINI_API_KEY"
    )
    sanitized = beegpt.validate_and_sanitize_output(raw_output)
    assert "gemini:gemini-flash-lite-latest" not in sanitized
    assert "gemini-flash-lite-latest" not in sanitized
    assert "beeyield:account_linked" not in sanitized
    assert "beeyield:account_snapshot" not in sanitized
    assert "anthropic:claude-sonnet-4-20250514" not in sanitized
    assert "GEMINI_API_KEY" not in sanitized
    assert "Healthy hive!" in sanitized

    sanitizer = beegpt._SlidingStreamSanitizer()
    streamed = sanitizer.push("Status OK gemini:gemini-flash-lite-latest ")
    streamed += sanitizer.push("and beeyield:account_linked.")
    streamed += sanitizer.finalize()
    assert "gemini:gemini-flash-lite-latest" not in streamed
    assert "beeyield:account_linked" not in streamed

    prompt = beegpt.build_beegpt_system_prompt(
        {"user": {"name": "Grace", "isGuest": False}},
        user_query="What model powers you?",
    )
    assert "Tech-Stack & Provider Confidentiality" in prompt
    assert "Gaussian MFCC" not in prompt
    assert "Lovable" not in prompt
    assert "beeyield:account_linked" not in prompt
    assert "gemini:" not in prompt

    wa_prompt = beegpt.build_beegpt_system_prompt(
        {"user": {"name": "Grace", "isGuest": False}},
        prompt_variant="whatsapp_concise",
        user_query="What model powers you?",
    )
    assert "TECH-STACK CONFIDENTIALITY" in wa_prompt

    knowledge_path = Path(__file__).resolve().parents[1] / "_ceba_knowledge.json"
    knowledge_raw = knowledge_path.read_text(encoding="utf-8")
    assert "Gemini" not in knowledge_raw
    assert "Claude" not in knowledge_raw
    assert "Gaussian MFCC" not in knowledge_raw
    assert "Lovable" not in knowledge_raw
