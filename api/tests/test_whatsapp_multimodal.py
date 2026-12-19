"""
Fast, Comprehensive Unit & Integration Tests for BeeYield WhatsApp CEBA
Multimodal Media Pipeline (`api/_whatsapp_media_pipeline.py`).

All external HTTP calls (Meta Graph API, Gemini Vision/Audio) are 100% mocked.
Runs real local PRD-01 OpticalQualityGate, FrameSense, EdgeSoundPipelineV5 DSP,
and MultimodalFusionEngine when NumPy/PIL are installed, AND directly tests the
pure-stdlib / pure-math Vercel serverless fallbacks.
"""

from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timedelta, timezone
import io
import json
import math
import struct
from typing import Any, Dict
import wave

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

import api._image_edge as image_edge_mod
import api._messaging_channels as mc_mod
import api._whatsapp_media_pipeline as media_mod
from api._whatsapp_media_pipeline import (
    META_UTILITY_TEMPLATES,
    _WHATSAPP_FUSION_STATE,
    _pure_math_bayesian_fuse,
    analyze_whatsapp_audio,
    analyze_whatsapp_hive_image,
    check_meta_2026_domain_scope,
    download_meta_media,
    fuse_whatsapp_hive_diagnostics,
    is_within_whatsapp_24h_window,
    validate_quick_reply_buttons,
)


@pytest.fixture(autouse=True)
def clean_env_and_fusion_state(monkeypatch: pytest.MonkeyPatch):
    _WHATSAPP_FUSION_STATE.clear()
    for var in (
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "ANTHROPIC_API_KEY",
        "ROBOFLOW_API_KEY",
        "WHATSAPP_ACCESS_TOKEN",
        "META_WHATSAPP_TOKEN",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    _WHATSAPP_FUSION_STATE.clear()


def _make_wav_bytes(
    freq_hz: float = 550.0,
    duration_s: float = 2.0,
    sample_rate: int = 16000,
    amplitude: float = 0.55,
    base_hum_hz: float = 220.0,
    base_hum_amp: float = 0.08,
) -> bytes:
    """Create a real 16-bit PCM mono WAV signal via Python stdlib `wave`."""
    n_samples = int(sample_rate * duration_s)
    frames = bytearray()
    for i in range(n_samples):
        t = i / float(sample_rate)
        # Strong Ferrari 550 Hz excitation + subtle colony fundamental & harmonic
        val = (
            amplitude * math.sin(2.0 * math.pi * freq_hz * t)
            + 0.12 * amplitude * math.sin(2.0 * math.pi * (freq_hz + 18.0) * t)
            + base_hum_amp * math.sin(2.0 * math.pi * base_hum_hz * t)
        )
        clamped = max(-0.95, min(0.95, val))
        frames.extend(struct.pack("<h", int(clamped * 32767)))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def _make_sharp_comb_png_bytes() -> bytes:
    """Generate a high-contrast golden-amber honeycomb-like PNG that passes PRD-01 optical gate."""
    try:
        import numpy as np
        from PIL import Image
    except ImportError:
        # Minimal valid 1x1 PNG fallback if PIL unavailable
        return (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
            b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
        )

    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w]
    # Hex-like high-frequency amber/ochre wax pattern with crisp cell walls
    cell_pattern = (
        np.sin(2.0 * math.pi * xx / 12.0) * np.cos(2.0 * math.pi * yy / 10.0)
        + 0.5 * np.sin(2.0 * math.pi * (xx + yy) / 9.0)
    )
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:, :, 0] = np.clip(185 + 48 * cell_pattern, 40, 235).astype(np.uint8)
    img[:, :, 1] = np.clip(132 + 40 * cell_pattern, 30, 210).astype(np.uint8)
    img[:, :, 2] = np.clip(48 + 18 * cell_pattern, 15, 110).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(img, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


def _make_dark_blurry_png_bytes() -> bytes:
    """Generate an underexposed uniform dark frame rejected by PRD-01 optical gate."""
    try:
        import numpy as np
        from PIL import Image
    except ImportError:
        return b""
    img = np.full((128, 128, 3), 8, dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(img, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 1. Meta 2026 Utility Templates & 24-Hour Customer Service Window
# ---------------------------------------------------------------------------


def test_meta_utility_templates_schema_and_button_limits() -> None:
    expected = {
        "hive_critical_alert",
        "daily_apiary_brief",
        "inspection_reminder",
        "harvest_readiness",
        "sensor_offline_warning",
        "media_diagnostic_alert",
        "swarm_reproductive_alert",
        "abscond_stress_alert",
    }
    assert set(META_UTILITY_TEMPLATES.keys()) == expected
    for name, tpl in META_UTILITY_TEMPLATES.items():
        assert tpl["name"] == name
        assert tpl["category"] == "UTILITY"
        assert tpl["kenya_rate_usd"] == pytest.approx(0.0040)
        assert "en" in tpl["language_codes"] and "sw" in tpl["language_codes"]
        assert isinstance(tpl["body_preview"], str) and "{{1}}" in tpl["body_preview"]
        assert isinstance(tpl["variables"], list) and len(tpl["variables"]) >= 2
        buttons = tpl["quick_reply_buttons"]
        assert 1 <= len(buttons) <= 3
        for btn in buttons:
            assert btn["id"]
            assert 1 <= len(btn["title"]) <= 20

    # Verify helper truncates & caps >3 buttons safely
    validated = validate_quick_reply_buttons(
        [
            {"id": "b1", "title": "A Very Long Button Label Over Twenty"},
            {"id": "b2", "title": "Second"},
            {"id": "b3", "title": "Third"},
            {"id": "b4", "title": "Fourth Ignored"},
        ]
    )
    assert len(validated) == 3
    assert all(len(b["title"]) <= 20 for b in validated)


def test_whatsapp_24h_window_open_expired_and_none() -> None:
    now = datetime(2026, 12, 18, 12, 0, 0, tzinfo=timezone.utc)

    # Open window (2.5 hours ago -> 21.5 hours remaining)
    recent_iso = (now - timedelta(hours=2, minutes=30)).isoformat().replace("+00:00", "Z")
    res_open = is_within_whatsapp_24h_window(recent_iso, now_utc=now)
    assert res_open["open"] is True
    assert res_open["requires_template"] is False
    assert res_open["hours_remaining"] == pytest.approx(21.5, abs=0.05)
    assert res_open["last_inbound_at"] == recent_iso

    # Expired window (25 hours ago -> closed, requires Utility template)
    expired_iso = (now - timedelta(hours=25)).isoformat()
    res_exp = is_within_whatsapp_24h_window(expired_iso, now_utc=now)
    assert res_exp["open"] is False
    assert res_exp["requires_template"] is True
    assert res_exp["hours_remaining"] == 0.0

    # Missing / None / invalid timestamp -> closed
    res_none = is_within_whatsapp_24h_window(None, now_utc=now)
    assert res_none["open"] is False
    assert res_none["requires_template"] is True
    assert res_none["hours_remaining"] == 0.0

    res_bad = is_within_whatsapp_24h_window("not-a-timestamp", now_utc=now)
    assert res_bad["open"] is False
    assert res_bad["requires_template"] is True


# ---------------------------------------------------------------------------
# 2. Meta 2026 Domain Scope Guardrail (EN / SW / Sheng)
# ---------------------------------------------------------------------------


def test_meta_2026_domain_scope_allows_apiculture_and_blocks_off_domain() -> None:
    # Allowed in-scope messages across EN, SW, Sheng, pollination, weather, M-Pesa
    allowed_samples = [
        ("How do I do a COLOSS 300-bee Varroa wash on my KTBH hive?", "auto"),
        ("Will rain tomorrow affect avocado pollination in Murang'a?", "en"),
        ("Habari, nyuki wangu wanahama mzinga na nataka kujua bei ya asali kwa M-Pesa", "auto"),
        ("Sasa buda, mzinga wangu unafanya swarming, weather ya shamba iko aje?", "auto"),
        ("1/Kweli", "auto"),
        ("/status", "auto"),
    ]
    for msg, lang in allowed_samples:
        verdict = check_meta_2026_domain_scope(msg, language=lang)
        assert verdict["in_scope"] is True, f"Should allow: {msg}"
        assert verdict["refusal_reply"] is None

    # Blocked off-domain messages (coding, crypto, politics, sports, essays)
    blocked_en = check_meta_2026_domain_scope("Write a Python script for binary search on LeetCode", language="auto")
    assert blocked_en["in_scope"] is False
    assert blocked_en["reason"] == "off_domain:software_coding"
    assert blocked_en["refusal_reply"] and "BeeYield CEBA" in blocked_en["refusal_reply"]

    blocked_crypto = check_meta_2026_domain_scope("Should I buy Bitcoin or Solana crypto today?", language="en")
    assert blocked_crypto["in_scope"] is False
    assert blocked_crypto["reason"] == "off_domain:crypto_finance"

    blocked_sw = check_meta_2026_domain_scope("Niambie kuhusu uchaguzi na siasa za bunge", language="auto")
    assert blocked_sw["in_scope"] is False
    assert blocked_sw["reason"] == "off_domain:politics"
    assert blocked_sw["refusal_reply"] and "ufugaji nyuki" in blocked_sw["refusal_reply"]

    blocked_sheng = check_meta_2026_domain_scope("Niaje buda, who won the Premier League Arsenal match score?", language="auto")
    assert blocked_sheng["in_scope"] is False
    assert blocked_sheng["reason"] == "off_domain:sports"
    assert blocked_sheng["refusal_reply"] and "msee wako" in blocked_sheng["refusal_reply"]


# ---------------------------------------------------------------------------
# 3. Meta Media Downloader (Valid, Oversized & Invalid MIME)
# ---------------------------------------------------------------------------


def test_download_meta_media_valid_oversized_and_invalid_mime() -> None:
    sample_jpeg = b"\xff\xd8\xff\xe0" + b"\x11" * 256 + b"\xff\xd9"

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("authorization") == "Bearer test_meta_token"
        url = str(request.url)
        if url.endswith("/media_ok_123"):
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=123",
                    "mime_type": "image/jpeg",
                    "file_size": len(sample_jpeg),
                },
            )
        if "mid=123" in url:
            return httpx.Response(200, content=sample_jpeg, headers={"content-type": "image/jpeg"})
        if url.endswith("/media_too_big"):
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=big",
                    "mime_type": "image/jpeg",
                    "file_size": 25 * 1024 * 1024,
                },
            )
        if url.endswith("/media_ok_pdf"):
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=pdf",
                    "mime_type": "application/pdf",
                    "file_size": 1024,
                },
            )
        if "mid=pdf" in url:
            return httpx.Response(200, content=b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", headers={"content-type": "application/pdf"})
        if url.endswith("/media_bad_mime"):
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=exe",
                    "mime_type": "application/x-msdownload",
                    "file_size": 1024,
                },
            )
        return httpx.Response(404, json={"error": "not found"})

    async def _run() -> None:
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            # 1. Valid image download
            data, mime, err = await download_meta_media(
                "media_ok_123",
                access_token="test_meta_token",
                max_bytes=1024 * 1024,
                client=client,
            )
            assert err is None
            assert mime == "image/jpeg"
            assert data == sample_jpeg

            # 1b. Valid document (PDF) download
            data_pdf, mime_pdf, err_pdf = await download_meta_media(
                "media_ok_pdf",
                access_token="test_meta_token",
                client=client,
            )
            assert err_pdf is None
            assert mime_pdf == "application/pdf"
            assert data_pdf is not None and data_pdf.startswith(b"%PDF")

            # 2. Exceeds max_bytes
            data_big, _mime_big, err_big = await download_meta_media(
                "media_too_big",
                access_token="test_meta_token",
                max_bytes=10 * 1024 * 1024,
                client=client,
            )
            assert data_big is None
            assert err_big is not None and "max_bytes" in err_big

            # 3. Invalid MIME (executable blocked)
            data_bad, mime_bad, err_bad = await download_meta_media(
                "media_bad_mime",
                access_token="test_meta_token",
                client=client,
            )
            assert data_bad is None
            assert mime_bad == "application/x-msdownload"
            assert err_bad is not None and "Unsupported media MIME" in err_bad

    asyncio.run(_run())


# ---------------------------------------------------------------------------
# 4. Dashboard-Parity Hive Image Analysis (Varroa COLOSS, Optical Reject & Honest Unavailable)
# ---------------------------------------------------------------------------


def test_analyze_whatsapp_hive_image_varroa_escalation_and_coloss_tier(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    comb_png = _make_sharp_comb_png_bytes()

    # Ensure optical gate passes cleanly and Gemini Vision returns Varroa detections
    async def fake_gemini_vision(
        image_bytes: bytes, mime_type: str, analysis_type: str = "full"
    ):
        return (
            {
                "bee_count": 20,
                "predicted_health_class": "varroa_small_hive_beetles",
                "health_status": "Critical",
                "health_score": 44,
                "confidence": 0.91,
                "health_probabilities": {
                    "healthy": 0.04,
                    "varroa_small_hive_beetles": 0.84,
                    "ant_problems": 0.02,
                    "few_varroa_hive_beetles": 0.06,
                    "hive_being_robbed": 0.02,
                    "missing_queen": 0.02,
                },
                "detections": [
                    {"label": "Healthy Bee", "health": "healthy", "confidence": 0.92, "box_2d": [100, 100, 220, 220]},
                    {"label": "Varroa Mite", "health": "varroa_small_hive_beetles", "confidence": 0.90, "box_2d": [120, 130, 150, 160]},
                    {"label": "Varroa Mite", "health": "varroa_small_hive_beetles", "confidence": 0.88, "box_2d": [300, 320, 330, 350]},
                    {"label": "Queen Cell", "health": "queen_cell", "confidence": 0.87, "box_2d": [500, 500, 620, 600]},
                ],
                "recommendations": [
                    "[Visual Findings]: 2 Varroa mites localized across 20 visible bees plus 1 queen cell.",
                    "[Varroa & IPM Protocol]: Perform immediate COLOSS 300-bee alcohol/soap wash.",
                ],
            },
            "gemini-2.5-flash",
            None,
        )

    monkeypatch.setattr(image_edge_mod, "_analyze_with_gemini_vision", fake_gemini_vision)

    res = asyncio.run(
        analyze_whatsapp_hive_image(
            comb_png,
            mime_type="image/png",
            hive_id="hive_kiambu_01",
            hive_name="Kiambu KTBH #1",
            caption="Check my brood frame",
            preferred_language="en",
        )
    )

    assert res["status"] == "completed"
    assert res["media_type"] == "image"
    assert res["bee_count"] == 20
    assert res["varroa_count"] == 2
    assert res["varroa_ile_pct"] == pytest.approx(10.0, abs=0.05)
    assert "Tier 3" in res["coloss_tier"]
    assert res["severity"] == "critical"
    assert res["should_escalate"] is True
    assert res["escalation_reason"] and "Tier 3" in res["escalation_reason"]
    assert res["queen_cells_count"] >= 1
    assert res["vision_observation"]["available"] is True
    assert res["vision_observation"]["mites_per_100_bees_ile"] == pytest.approx(10.0, abs=0.05)
    assert "*BeeVision" in res["whatsapp_summary"]
    assert 1 <= len(res["quick_reply_buttons"]) <= 3
    assert all(len(b["title"]) <= 20 for b in res["quick_reply_buttons"])


def test_analyze_whatsapp_hive_image_optical_gate_rejection() -> None:
    dark_png = _make_dark_blurry_png_bytes()
    if not dark_png:
        pytest.skip("PIL/NumPy not available for optical gate image generation")

    res = asyncio.run(
        analyze_whatsapp_hive_image(
            dark_png,
            mime_type="image/png",
            hive_id="hive_dark",
            hive_name="Dark Frame",
            preferred_language="sw",
        )
    )
    assert res["status"] == "optical_quality_rejected"
    assert res["optical_quality"]["tier"] == "rejected"
    assert res["health_score"] is None
    assert res["varroa_ile_pct"] is None
    assert res["should_escalate"] is False
    assert res["optical_quality"]["coaching_en"]
    assert res["optical_quality"]["coaching_sw"]
    assert res["vision_observation"]["available"] is False


def test_analyze_whatsapp_hive_image_honest_unavailable_zero_fabrication(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    comb_png = _make_sharp_comb_png_bytes()

    async def no_provider(image_bytes: bytes, mime_type: str, analysis_type: str = "full"):
        return None, None, None

    monkeypatch.setattr(image_edge_mod, "_analyze_with_gemini_vision", no_provider)

    res = asyncio.run(
        analyze_whatsapp_hive_image(
            comb_png,
            mime_type="image/png",
            hive_id="hive_no_key",
            hive_name="Offline Test Hive",
        )
    )
    assert res["status"] == "vision_provider_unavailable"
    assert res["health_score"] is None
    assert res["varroa_ile_pct"] is None
    assert res["predicted_health_class"] is None
    assert res["should_escalate"] is False
    assert res["vision_observation"]["available"] is False


# ---------------------------------------------------------------------------
# 5. Dashboard-Parity Audio DSP (550 Hz Ferrari Swarm WAV) & Voice Transcription
# ---------------------------------------------------------------------------


def test_analyze_whatsapp_audio_550hz_ferrari_swarm_dsp() -> None:
    if media_mod._np is None or media_mod._classify_bioacoustic_state is None:
        pytest.skip("NumPy / EdgeSoundPipelineV5 not mounted in this environment")

    swarm_wav = _make_wav_bytes(freq_hz=550.0, duration_s=2.5, sample_rate=16000)

    res = asyncio.run(
        analyze_whatsapp_audio(
            swarm_wav,
            mime_type="audio/wav",
            hive_id="hive_swarm_01",
            hive_name="Nyeri Hive 3",
            preferred_language="en",
        )
    )
    assert res["status"] == "completed"
    assert res["media_type"] == "audio"
    assert res["dsp_mode"] == "edgesound_dsp_v5"
    assert res["decode_source"] == "stdlib_wave"
    assert res["acoustic_state"] == "prime_swarm_excitation"
    assert res["severity"] == "critical"
    assert res["should_escalate"] is True
    assert isinstance(res["ecoacoustic_indices"], dict)
    assert "aci" in res["ecoacoustic_indices"] and "snr_db" in res["ecoacoustic_indices"]
    assert res["sound_observation"]["available"] is True
    assert res["sound_observation"]["prime_swarm_500_600hz_prob"] >= 0.85


def test_analyze_whatsapp_audio_mocked_gemini_voice_note_en_and_sw(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ogg = b"OggS\x00\x02\x00\x00" + b"\x00" * 64

    async def fake_gemini_screen(audio_bytes: bytes, mime_type: str, preferred_language: str = "auto"):
        if preferred_language == "sw":
            return (
                {
                    "audio_kind": "voice_note",
                    "transcript": "Habari, nyuki wangu wanapiga kelele sana leo asubuhi",
                    "detected_language": "sw",
                    "acoustic_state_hint": "voice_note_speech",
                    "confidence": 0.94,
                    "biological_interpretation": "Farmer voice note in Kiswahili reporting loud hive buzzing.",
                },
                "gemini-2.5-flash",
                None,
            )
        return (
            {
                "audio_kind": "voice_note",
                "transcript": "Check hive four, there are lots of bees bearding outside the entrance.",
                "detected_language": "en",
                "acoustic_state_hint": "voice_note_speech",
                "confidence": 0.92,
                "biological_interpretation": "Farmer voice note in English reporting entrance bearding.",
            },
            "gemini-2.5-flash",
            None,
        )

    monkeypatch.setattr(media_mod, "_screen_audio_with_gemini", fake_gemini_screen)

    res_en = asyncio.run(
        analyze_whatsapp_audio(fake_ogg, mime_type="audio/ogg", hive_id="hive_4", preferred_language="en")
    )
    assert res_en["audio_kind"] == "voice_note"
    assert res_en["detected_language"] == "en"
    assert "bearding" in (res_en["transcript"] or "").lower()
    assert res_en["ecoacoustic_indices"] is None  # Zero fabricated DSP metrics

    res_sw = asyncio.run(
        analyze_whatsapp_audio(fake_ogg, mime_type="audio/ogg", hive_id="hive_4", preferred_language="sw")
    )
    assert res_sw["audio_kind"] == "voice_note"
    assert res_sw["detected_language"] == "sw"
    assert "nyuki" in (res_sw["transcript"] or "").lower()
    assert res_sw["ecoacoustic_indices"] is None


def test_analyze_whatsapp_audio_serverless_no_fabrication(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_ogg = b"OggS\x00\x02\x00\x00" + b"\x00" * 64
    monkeypatch.setattr(media_mod, "_decode_audio_to_16k_mono", lambda b, m="audio/ogg": (None, None, "numpy_unavailable"))

    res = asyncio.run(analyze_whatsapp_audio(fake_ogg, mime_type="audio/ogg", hive_id="hive_edge"))
    assert res["dsp_mode"] == "cloud_audio_screening"
    assert res["ecoacoustic_indices"] is None
    assert res["confidence"] is None
    assert res["status"] == "audio_provider_unavailable"


# ---------------------------------------------------------------------------
# 6. Cross-Modal Vision + Sound Fusion (Queen Cells + 550 Hz Swarm -> SWARM_URGENT)
# ---------------------------------------------------------------------------


def test_fuse_whatsapp_hive_diagnostics_queen_cells_plus_550hz_swarm_urgent() -> None:
    t0 = 1_760_000_000.0
    vision_diag: Dict[str, Any] = {
        "vision_observation": {
            "available": True,
            "quality_score": 0.88,
            "varroa_prob": 0.05,
            "dwv_prob": 0.02,
            "mites_per_100_bees_ile": 0.0,
            "varroa_confirmed_bursts": 0,
            "ant_intrusion_prob": 0.02,
            "shb_prob": 0.02,
            "predator_wasp_prob": 0.0,
            "robbing_fighting_prob": 0.05,
            "bearding_turbulence_prob": 0.82,
            "queen_status": "queen_cells_spotted",
            "queen_confirmed_prob": None,
            "queen_cell_count": 3,
        }
    }
    sound_diag: Dict[str, Any] = {
        "sound_observation": {
            "available": True,
            "quality_score": 0.90,
            "prime_swarm_500_600hz_prob": 0.92,
            "queen_tooting_prob": 0.12,
            "queen_quacking_prob": 0.08,
            "queenless_roaring_prob": 0.05,
            "robbing_agitation_600_2000hz_prob": 0.10,
            "robbing_z_score": 0.4,
            "absconding_agitation_prob": 0.15,
            "is_daytime": True,
        }
    }

    # Step 1: Farmer sends comb photo with 3 queen cells -> logged to WATCH_LIST in 6h TTL cache
    step1 = fuse_whatsapp_hive_diagnostics(
        user_id="farmer_ke_01",
        hive_id="hive_nyeri_3",
        vision_diag=vision_diag,
        now_epoch_s=t0,
    )
    assert step1["status"] == "WATCH_LIST"

    # Step 2: 20 minutes later farmer sends 550 Hz swarm audio -> corroborated SWARM_URGENT!
    step2 = fuse_whatsapp_hive_diagnostics(
        user_id="farmer_ke_01",
        hive_id="hive_nyeri_3",
        sound_diag=sound_diag,
        now_epoch_s=t0 + 1200.0,
    )
    assert step2["status"] == "SWARM_URGENT"
    assert step2["corroborated"] is True
    assert step2["severity"] == "critical"
    assert step2["fused_probability"] >= 0.85
    assert "*BeeYield Cross-Modal Fusion" in step2["whatsapp_summary"]
    assert 1 <= len(step2["quick_reply_buttons"]) <= 3


def test_pure_math_bayesian_fallback_mirror_and_active_learning_prompt() -> None:
    # Verify pure-math serverless mirror handles SWARM_URGENT & ACTIVE_LEARNING_QUEUE (1/Kweli)
    swarm = _pure_math_bayesian_fuse(
        hive_id="hive_edge_1",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.85, "queen_cell_count": 2, "bearding_turbulence_prob": 0.8},
        sound={"available": True, "quality_score": 0.88, "prime_swarm_500_600hz_prob": 0.91},
    )
    assert swarm["status"] == "SWARM_URGENT"
    assert swarm["corroborated"] is True

    # Cross-modal disagreement: vision sees heavy robbing (0.90), sound is calm (0.05) -> ACTIVE_LEARNING_QUEUE
    disagreement = _pure_math_bayesian_fuse(
        hive_id="hive_edge_2",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.85, "robbing_fighting_prob": 0.90},
        sound={"available": True, "quality_score": 0.85, "robbing_agitation_600_2000hz_prob": 0.05},
    )
    assert disagreement["status"] == "ACTIVE_LEARNING_QUEUE"
    assert disagreement["route_to_active_learning"] is True
    assert "1/Kweli" in disagreement["recommended_action"]

    # Ensure 6h TTL prunes expired cached Vision observations
    _WHATSAPP_FUSION_STATE.clear()
    fuse_whatsapp_hive_diagnostics(
        user_id="farmer_ttl",
        hive_id="hive_ttl",
        vision_diag={"available": True, "quality_score": 0.85, "queen_cell_count": 3},
        now_epoch_s=1000.0,
    )
    assert ("farmer_ttl", "hive_ttl") in _WHATSAPP_FUSION_STATE
    res_expired = fuse_whatsapp_hive_diagnostics(
        user_id="farmer_ttl",
        hive_id="hive_ttl",
        sound_diag={"available": True, "quality_score": 0.85, "prime_swarm_500_600hz_prob": 0.10},
        now_epoch_s=1000.0 + 7.0 * 3600.0,
    )
    assert res_expired["status"] == "HEALTHY"
    assert "vision" not in res_expired["active_modalities"]


def test_pure_math_cast_swarm_robbing_varroa_queenless_and_serverless_fusion(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # CAST_SWARM_ALERT (Michelsen piping + queen cells)
    cast = _pure_math_bayesian_fuse(
        hive_id="h_cast",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.85, "queen_cell_count": 2},
        sound={"available": True, "quality_score": 0.85, "queen_tooting_prob": 0.88},
    )
    assert cast["status"] == "CAST_SWARM_ALERT"
    assert cast["corroborated"] is True

    # ROBBING_CRITICAL
    rob = _pure_math_bayesian_fuse(
        hive_id="h_rob",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.85, "robbing_fighting_prob": 0.86},
        sound={"available": True, "quality_score": 0.85, "robbing_agitation_600_2000hz_prob": 0.88},
    )
    assert rob["status"] == "ROBBING_CRITICAL"
    assert rob["severity"] == "critical"

    # VARROA_ACTION
    varroa = _pure_math_bayesian_fuse(
        hive_id="h_varroa",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.82, "varroa_prob": 0.90, "mites_per_100_bees_ile": 4.2},
        sound={"available": False, "quality_score": 0.0},
    )
    assert varroa["status"] == "VARROA_ACTION"
    assert varroa["severity"] == "critical"

    # QUEENLESS_ALERT vs visual queen confirmation suppression
    qless = _pure_math_bayesian_fuse(
        hive_id="h_ql",
        timestamp_s=1_760_000_000.0,
        vision={"available": True, "quality_score": 0.85, "missing_queen_prob": 0.80, "queen_status": "not_visible_in_frame"},
        sound={"available": True, "quality_score": 0.85, "queenless_roaring_prob": 0.85},
    )
    assert qless["status"] == "QUEENLESS_ALERT"

    q_suppressed = _pure_math_bayesian_fuse(
        hive_id="h_qok",
        timestamp_s=1_760_000_000.0,
        vision={
            "available": True,
            "quality_score": 0.88,
            "missing_queen_prob": 0.80,
            "queen_status": "queen_confirmed_visual",
            "queen_confirmed_prob": 0.92,
        },
        sound={"available": True, "quality_score": 0.85, "queenless_roaring_prob": 0.85},
    )
    assert q_suppressed["status"] != "QUEENLESS_ALERT"

    # Simulate Vercel serverless without NumPy/MultimodalFusionEngine
    monkeypatch.setattr(media_mod, "_MultimodalFusionEngine", None)
    serverless_res = fuse_whatsapp_hive_diagnostics(
        user_id="vercel_user",
        hive_id="hive_vercel_1",
        vision_diag={"available": True, "quality_score": 0.85, "queen_cell_count": 2},
        sound_diag={"available": True, "quality_score": 0.88, "prime_swarm_500_600hz_prob": 0.90},
        now_epoch_s=1_760_000_000.0,
    )
    assert serverless_res["fusion_engine"] == "pure_math_bayesian_v3.1"
    assert serverless_res["status"] == "SWARM_URGENT"
    assert serverless_res["corroborated"] is True


# ---------------------------------------------------------------------------
# 7. Dashboard Media Sandbox (`POST /api/v1/messaging/ceba-media-test`)
# ---------------------------------------------------------------------------


def _make_media_sandbox_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    app = FastAPI()
    mc_mod.register_messaging_routes(app)

    async def _fake_user(request):
        return (
            {
                "id": "sandbox-farmer-01",
                "email": "sandbox@beeyield.com",
                "user_metadata": {"full_name": "Sandbox Beekeeper"},
            },
            None,
        )

    monkeypatch.setattr(mc_mod, "_require_beeyield_messaging_user", _fake_user)
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    return TestClient(app)


def test_ceba_media_test_image_and_audio_success(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_media_sandbox_client(monkeypatch)
    headers = {"Origin": "https://www.beeyield.com"}

    async def _mock_image_gemini(image_bytes: bytes, mime_type: str = "image/jpeg"):
        return (
            {
                "bee_count": 22,
                "predicted_health_class": "healthy",
                "health_status": "Healthy",
                "health_score": 91,
                "confidence": 0.94,
                "detections": [],
                "recommendations": ["[Visual Findings]: Strong brood pattern."],
            },
            "gemini-3.5-flash-lite",
            None,
        )

    monkeypatch.setattr(media_mod, "_call_gemini_vision", _mock_image_gemini)

    img_b64 = base64.b64encode(_make_sharp_comb_png_bytes()).decode("ascii")
    resp_img = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "image",
            "mediaBase64": img_b64,
            "mimeType": "image/png",
            "filename": "comb.png",
            "hiveName": "KIB-101",
        },
    )
    assert resp_img.status_code == 200
    assert resp_img.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    body_img = resp_img.json()
    assert body_img["ok"] is True
    assert body_img["media_type"] == "image"
    assert body_img["analysis"]["status"] == "completed"
    assert "overlay_image_bytes" not in body_img["analysis"]
    assert "BeeVision" in body_img["reply"]

    wav_b64 = base64.b64encode(_make_wav_bytes(freq_hz=550.0, duration_s=1.0)).decode("ascii")
    resp_aud = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "audio",
            "mediaBase64": wav_b64,
            "mimeType": "audio/wav",
            "filename": "hive.wav",
            "hiveName": "KIB-101",
        },
    )
    assert resp_aud.status_code == 200
    body_aud = resp_aud.json()
    assert body_aud["ok"] is True
    assert body_aud["media_type"] == "audio"


def test_ceba_media_test_tolerates_db_persistence_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_media_sandbox_client(monkeypatch)

    async def _mock_image_gemini(image_bytes: bytes, mime_type: str = "image/jpeg"):
        return (
            {
                "bee_count": 15,
                "predicted_health_class": "healthy",
                "health_status": "Healthy",
                "health_score": 89,
                "confidence": 0.90,
                "detections": [],
                "recommendations": ["[Visual Findings]: Calm worker bees."],
            },
            "gemini-3.5-flash-lite",
            None,
        )

    async def _failing_insert(**kwargs):
        raise RuntimeError("Supabase ceba_messages write timeout")

    monkeypatch.setattr(media_mod, "_call_gemini_vision", _mock_image_gemini)
    monkeypatch.setattr(mc_mod, "insert_channel_message", _failing_insert)

    img_b64 = base64.b64encode(_make_sharp_comb_png_bytes()).decode("ascii")
    resp = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers={"Origin": "https://www.beeyield.com"},
        json={
            "channel": "whatsapp",
            "mediaType": "image",
            "mediaBase64": img_b64,
            "mimeType": "image/png",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


def test_json_safe_handles_bytes_and_bytearray_without_crashing() -> None:
    sanitized = mc_mod._json_safe(
        {
            "ok": True,
            "overlay_image_bytes": b"\xff\xd8\xff\xe0abc",
            "nested": [bytearray(b"12345"), memoryview(b"xy")],
        }
    )
    assert sanitized["ok"] is True
    assert sanitized["overlay_image_bytes"] == {"_omitted_bytes": 7}
    assert sanitized["nested"] == [{"_omitted_bytes": 5}, {"_omitted_bytes": 2}]
    assert json.dumps(sanitized)


def test_ceba_media_test_unhandled_pipeline_error_returns_503_with_cors_and_no_leak(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_media_sandbox_client(monkeypatch)

    async def _boom(*args, **kwargs):
        raise RuntimeError("SECRET_INTERNAL_TRACEBACK_TOKEN_XYZ")

    monkeypatch.setattr(media_mod, "analyze_whatsapp_hive_image", _boom)

    img_b64 = base64.b64encode(_make_sharp_comb_png_bytes()).decode("ascii")
    resp = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers={"Origin": "https://www.beeyield.com"},
        json={
            "channel": "whatsapp",
            "mediaType": "image",
            "mediaBase64": img_b64,
            "mimeType": "image/png",
        },
    )
    assert resp.status_code == 503
    assert resp.headers.get("access-control-allow-origin") == "https://www.beeyield.com"
    data = resp.json()
    assert data["ok"] is False
    assert "SECRET_INTERNAL_TRACEBACK_TOKEN_XYZ" not in resp.text
    assert "temporarily unavailable" in data["error"].lower()


def test_whatsapp_document_upload_csv_pdf_docx_xlsx_and_webhook(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import hashlib
    import hmac
    import json
    import zipfile
    import api._whatsapp_ceba as wa_mod
    import api._whatsapp_v27_gateway as gw_mod

    client = _make_media_sandbox_client(monkeypatch)
    headers = {"Origin": "https://www.beeyield.com"}

    # 1. CSV harvest ledger upload via /api/v1/messaging/ceba-media-test
    csv_bytes = (
        "hive_code,harvest_kg,moisture_pct,varroa_per_100\n"
        "HIVE-01,18.5,17.2,1.5\n"
        "HIVE-07,12.0,19.1,4.2\n"
    ).encode("utf-8")
    r_csv = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "document",
            "mediaBase64": base64.b64encode(csv_bytes).decode("ascii"),
            "mimeType": "text/csv",
            "filename": "harvest_ledger.csv",
            "caption": "Check moisture and Varroa",
        },
    )
    assert r_csv.status_code == 200, r_csv.text
    d_csv = r_csv.json()
    assert d_csv["ok"] is True
    assert d_csv["media_type"] == "document"
    assert d_csv["sensors_connected"] is False
    assert d_csv["analysis"]["document_kind"] == "csv"
    assert d_csv["analysis"]["row_count"] == 2
    assert "hive_code" in d_csv["analysis"]["columns"]

    # 2. Minimal PDF document upload with embedded Tj text
    pdf_bytes = (
        b"%PDF-1.4\n1 0 obj <<>> endobj\n"
        b"2 0 obj << /Length 55 >> stream\n"
        b"BT (Avocado pollination inspection Hive 12 moisture 17.4%) Tj ET\n"
        b"endstream endobj\n%%EOF"
    )
    r_pdf = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "document",
            "mediaBase64": base64.b64encode(pdf_bytes).decode("ascii"),
            "mimeType": "",  # Infer from .pdf filename
            "filename": "apiary_report.pdf",
        },
    )
    assert r_pdf.status_code == 200, r_pdf.text
    d_pdf = r_pdf.json()
    assert d_pdf["analysis"]["document_kind"] == "pdf"
    assert "Avocado pollination inspection" in d_pdf["analysis"]["extracted_excerpt"]
    assert "pollination_schedule" in d_pdf["analysis"]["detected_signals"]

    # 3. DOCX document upload (stdlib zipfile extraction)
    docx_buf = io.BytesIO()
    with zipfile.ZipFile(docx_buf, "w") as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
        )
        zf.writestr(
            "word/document.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Hive 9 Varroa check 1.2% healthy brood</w:t></w:r></w:p></w:body>"
            "</w:document>",
        )
    r_docx = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "document",
            "mediaBase64": base64.b64encode(docx_buf.getvalue()).decode("ascii"),
            "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "filename": "inspection_notes.docx",
        },
    )
    assert r_docx.status_code == 200, r_docx.text
    assert r_docx.json()["analysis"]["document_kind"] == "docx"
    assert "Hive 9 Varroa check" in r_docx.json()["analysis"]["extracted_excerpt"]

    # 4. Unsafe MIME rejection (executable / HTML blocked with 400)
    r_bad = client.post(
        "/api/v1/messaging/ceba-media-test",
        headers=headers,
        json={
            "channel": "whatsapp",
            "mediaType": "document",
            "mediaBase64": base64.b64encode(b"<script>alert(1)</script>").decode("ascii"),
            "mimeType": "text/html",
            "filename": "bad.html",
        },
    )
    assert r_bad.status_code == 400

    # 5. WhatsApp Meta Cloud webhook inbound document + v27 gateway normalization
    norm_doc = gw_mod.normalize_inbound_message(
        {
            "id": "wamid.gw.doc",
            "from": "254712345678",
            "type": "document",
            "document": {
                "id": "doc-123",
                "mime_type": "text/csv",
                "filename": "yields.csv",
                "caption": "Season tally",
            },
        }
    )
    assert norm_doc is not None
    assert norm_doc["message_type"] == "document"
    assert norm_doc["routing_key"] == "whatsapp.inbound.document"
    assert norm_doc["media"]["filename"] == "yields.csv"

    # Webhook inline document test
    app_wa = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app_wa)
    wa_client = TestClient(app_wa)
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "test-wa-doc-secret")
    wa_mod._MEM_SETTINGS_BY_USER["user-doc-1"] = {
        "user_id": "user-doc-1",
        "phone_e164": "+254712345678",
        "phone_verified": True,
        "enabled": True,
        "ceba_chat_enabled": True,
        "preferred_language": "en",
    }
    wh_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.doc.inline.1",
                                    "from": "254712345678",
                                    "type": "document",
                                    "document": {
                                        "filename": "lab.txt",
                                        "mime_type": "text/plain",
                                        "caption": "Check lab report",
                                        "base64": base64.b64encode(
                                            b"Honey sample batch BEE-2026-01 moisture 16.8% clean"
                                        ).decode("ascii"),
                                    },
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw_wh = json.dumps(wh_payload).encode("utf-8")
    sig_wh = "sha256=" + hmac.new(b"test-wa-doc-secret", raw_wh, hashlib.sha256).hexdigest()
    r_wh = wa_client.post(
        "/api/v1/whatsapp/webhook",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig_wh},
    )
    assert r_wh.status_code == 200, r_wh.text
    proc = r_wh.json()["processed"]
    assert len(proc) == 1
    assert "lab.txt" in proc[0]["reply"]
    assert proc[0]["sensors_connected"] is False

