"""
FastAPI TestClient Suite for PRD-07 BeeYield AI & Analysis Router.

Covers:
1. POST /api/v1/edge/telemetry-bundle:
   - Idempotent bundle replay (no duplicate SMS or state mutation)
   - 6-hour per-hive identical-event SMS cooldown & post-cooldown recovery
   - Escalation bypass (SWARM_URGENT -> SWARM_DEPARTED dispatches immediately)
   - Zero SMS dispatch for WATCH_LIST events
   - Raw base64 PCM16 audio processing via EdgeSoundPipelineV5
2. POST /api/v1/ai/triage/comb-photo:
   - HTTP 422 rejection of optical_tier="rejected" frames
   - HTTP 400 rejection of corrupt image uploads
   - SAHI tiled inference, camelCase response contract, decoded 128x128 px
     native JPEG mite crops, Brood Solidity framing, and clinical disclosure
3. POST /api/v1/ai/copilot/analyze:
   - Bilingual (EN & SW) numerical hallucination detection & deterministic
     grounded fallback (faithfulness_verified=False)
   - Faithful LLM passthrough (faithfulness_verified=True)
   - Mandatory clinical disclosure injection & hive_id mismatch HTTP 400
4. POST /api/v1/active-learning/verify:
   - COLOSS 300-bee alcohol/soap wash thresholds (<2% acceptable, 2-3% caution,
     >3% treatment_urgent, and None omitted) + hive-disjoint stratum tagging
"""

from __future__ import annotations

import base64
import io
import math
from typing import Callable, List, Optional

from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from backend.app.routers.beeyield_ai import router as beeyield_ai_router
from backend.app.services.beeyield_ai_state import (
    BeeYieldAIService,
    CLINICAL_DISCLOSURE_BY_LOCALE,
    SMS_COOLDOWN_SECONDS,
    get_beeyield_ai_service,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (
    DetectionBox,
    EdgeRunnerConfig,
    IoTEdgeRunner,
    MicroCropScore,
    SEG_CAPPED_BROOD,
    SEG_EMPTY_BROOD_CELL,
)


def _build_test_client(service: BeeYieldAIService) -> TestClient:
    app = FastAPI()
    app.include_router(beeyield_ai_router)
    app.dependency_overrides[get_beeyield_ai_service] = lambda: service
    return TestClient(app)


def _encode_png_bytes(width: int = 1280, height: int = 960) -> bytes:
    rng = np.random.default_rng(17)
    arr = rng.integers(50, 210, size=(height, width, 3), dtype=np.uint8)
    arr[200:264, 300:364, 0] = 245
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def _encode_pcm16_ferrari_swarm_b64(duration_s: float = 4.0, sr: int = 16000) -> str:
    rng = np.random.default_rng(9)
    t = np.arange(int(duration_s * sr), dtype=np.float64) / sr
    wave = (
        0.10 * np.sin(2.0 * math.pi * 185.0 * t)
        + 0.14 * np.sin(2.0 * math.pi * 300.0 * t)
        + 0.38 * np.sin(2.0 * math.pi * 550.0 * t)
        + 0.012 * rng.normal(size=t.size)
    )
    pcm16 = np.clip(np.round(wave * 32767.0), -32768, 32767).astype(np.int16)
    return base64.b64encode(pcm16.tobytes()).decode("ascii")


def _nominal_hourly_thermal() -> tuple[List[float], List[float]]:
    hours = np.arange(48, dtype=np.float64)
    ext = (27.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)).tolist()
    internal = (35.0 + 0.5 * np.sin(2.0 * math.pi * hours / 24.0)).tolist()
    return internal, ext


def _robbing_bundle(bundle_id: str, timestamp_s: float, hive_id: str = "KBZ-KTBH-042") -> dict:
    return {
        "bundle_id": bundle_id,
        "device_id": "pi4-kbz-042",
        "hive_id": hive_id,
        "timestamp_s": timestamp_s,
        "local_hour": 13.0,
        "ambient_temp_c": 32.0,
        "vision": {
            "available": True,
            "quality_score": 0.92,
            "robbing_fighting_prob": 0.89,
        },
        "sound": {
            "available": True,
            "quality_score": 0.91,
            "robbing_agitation_600_2000hz_prob": 0.88,
            "robbing_z_score": 3.8,
            "is_daytime": True,
        },
    }


def _grounded_snapshot_payload(hive_id: str = "KBZ-KTBH-042") -> dict:
    return {
        "decisionId": "dec-998877665544",
        "hiveId": hive_id,
        "hiveName": "Kibwezi East #42",
        "hiveType": "ktbh",
        "timestampIso": "2026-12-09T10:30:00Z",
        "status": "dearth_absconding_risk",
        "severity": "advisory",
        "fusedProbability": 0.86,
        "activeModalities": ["weight", "thermal", "sound", "vision"],
        "disagreementScore": 0.08,
        "corroborated": True,
        "recommendedAction": "Provide clean water, canopy shade, and supplemental feeding.",
        "thermalMode": "nominal",
        "metrics": {
            "wcrawGPerDay": -42.5,
            "negativeWcrawDays": 16,
            "waAmplitudeKg": 0.145,
            "thermoregulationIndex": 0.58,
            "broodTempC": 33.4,
            "ileMitesPer100Bees": 2.4,
            "broodSolidityPct": 68.5,
        },
    }


class TestTelemetryBundleEndpoint:
    def test_idempotent_replay_and_six_hour_sms_cooldown(self) -> None:
        svc = BeeYieldAIService()
        client = _build_test_client(svc)
        t0 = 1765270000.0

        resp1 = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={"bundles": [_robbing_bundle("bnd-001", t0)]},
        )
        assert resp1.status_code == 200
        r1 = resp1.json()["results"][0]
        assert r1["status"] == "robbing_critical"
        assert r1["sms_dispatched"] is True
        assert r1["idempotent_replay"] is False

        resp_replay = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={"bundles": [_robbing_bundle("bnd-001", t0)]},
        )
        assert resp_replay.status_code == 200
        r_rep = resp_replay.json()["results"][0]
        assert r_rep["idempotent_replay"] is True
        assert r_rep["decision_id"] == r1["decision_id"]

        resp_cool = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={"bundles": [_robbing_bundle("bnd-002", t0 + 3600.0)]},
        )
        assert resp_cool.status_code == 200
        r_cool = resp_cool.json()["results"][0]
        assert r_cool["status"] == "robbing_critical"
        assert r_cool["sms_dispatched"] is False
        assert r_cool["sms_suppression_reason"] == "cooldown_active_6h"

        resp_after = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={
                "bundles": [
                    _robbing_bundle("bnd-003", t0 + SMS_COOLDOWN_SECONDS + 120.0)
                ]
            },
        )
        assert resp_after.status_code == 200
        r_after = resp_after.json()["results"][0]
        assert r_after["sms_dispatched"] is True
        assert r_after["sms_suppression_reason"] is None

    def test_swarm_urgent_to_departed_escalation_bypasses_cooldown_with_pcm16_audio(
        self,
    ) -> None:
        svc = BeeYieldAIService()
        client = _build_test_client(svc)
        t0 = 1765280000.0
        int_c, ext_c = _nominal_hourly_thermal()
        ferrari_drop_5min = [34.2, 34.8, 35.3, 34.4, 33.7, 33.1]
        swarm_pcm_b64 = _encode_pcm16_ferrari_swarm_b64()

        resp1 = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={
                "bundles": [
                    {
                        "bundle_id": "bnd-swarm-1",
                        "device_id": "pi4-kbz-008",
                        "hive_id": "KBZ-LG-008",
                        "timestamp_s": t0,
                        "local_hour": 12.0,
                        "ambient_temp_c": 31.0,
                        "audio_pcm16_b64": swarm_pcm_b64,
                        "hourly_internal_c": int_c,
                        "hourly_external_c": ext_c,
                        "recent_internal_5min_c": ferrari_drop_5min,
                    }
                ]
            },
        )
        assert resp1.status_code == 200
        r1 = resp1.json()["results"][0]
        assert r1["status"] == "swarm_urgent"
        assert r1["sms_dispatched"] is True

        hours = np.arange(48, dtype=np.float64)
        weights = (26.0 + 0.15 * np.sin(2.0 * math.pi * hours / 24.0)).tolist()
        resp2 = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={
                "bundles": [
                    {
                        "bundle_id": "bnd-swarm-2",
                        "device_id": "pi4-kbz-008",
                        "hive_id": "KBZ-LG-008",
                        "timestamp_s": t0 + 900.0,
                        "local_hour": 12.25,
                        "ambient_temp_c": 31.0,
                        "audio_pcm16_b64": swarm_pcm_b64,
                        "hourly_weights_kg": weights,
                        "recent_subhourly_kg": [
                            [t0, 26.1],
                            [t0 + 450.0, 25.9],
                            [t0 + 900.0, 24.7],
                        ],
                        "hourly_internal_c": int_c,
                        "hourly_external_c": ext_c,
                        "recent_internal_5min_c": ferrari_drop_5min,
                    }
                ]
            },
        )
        assert resp2.status_code == 200
        r2 = resp2.json()["results"][0]
        assert r2["status"] == "swarm_departed"
        assert r2["sms_dispatched"] is True

    def test_watch_list_never_dispatches_sms(self) -> None:
        svc = BeeYieldAIService()
        client = _build_test_client(svc)

        resp = client.post(
            "/api/v1/edge/telemetry-bundle",
            json={
                "bundles": [
                    {
                        "bundle_id": "bnd-watch-1",
                        "device_id": "pi4-kbz-012",
                        "hive_id": "KBZ-KTBH-012",
                        "timestamp_s": 1765285000.0,
                        "local_hour": 11.0,
                        "sound": {
                            "available": True,
                            "quality_score": 0.90,
                            "prime_swarm_500_600hz_prob": 0.91,
                            "is_daytime": True,
                        },
                    }
                ]
            },
        )
        assert resp.status_code == 200
        r = resp.json()["results"][0]
        assert r["status"] == "watch_list"
        assert r["sms_dispatched"] is False
        assert r["sms_suppression_reason"] == "non_sms_severity:watch_list"


class TestCombPhotoTriageEndpoint:
    def test_rejected_optical_tier_returns_422(self) -> None:
        client = _build_test_client(BeeYieldAIService())
        resp = client.post(
            "/api/v1/ai/triage/comb-photo",
            files={"image": ("blur.png", _encode_png_bytes(320, 240), "image/png")},
            data={
                "hive_id": "KBZ-KTBH-042",
                "hive_type": "ktbh",
                "lighting_bucket": "noon_glare",
                "optical_tier": "rejected",
                "tenengrad_score": "24.1",
                "ood_prob": "0.52",
            },
        )
        assert resp.status_code == 422

    def test_corrupt_image_bytes_returns_400(self) -> None:
        client = _build_test_client(BeeYieldAIService())
        resp = client.post(
            "/api/v1/ai/triage/comb-photo",
            files={"image": ("bad.jpg", b"not-a-valid-image", "image/jpeg")},
            data={
                "hive_id": "KBZ-KTBH-042",
                "optical_tier": "optimal",
            },
        )
        assert resp.status_code == 400

    def test_sahi_triage_generates_128px_native_mite_crops_and_brood_framing(
        self,
    ) -> None:
        def mock_detector(tile: np.ndarray) -> List[DetectionBox]:
            ys, xs = np.where(tile[:, :, 0] > 235)
            if xs.size == 0:
                return []
            return [
                DetectionBox(
                    float(xs.min()),
                    float(ys.min()),
                    float(xs.max() + 1),
                    float(ys.max() + 1),
                    0.93,
                    0,
                    "bee_body",
                )
            ]

        def mock_micro(_crop: np.ndarray) -> MicroCropScore:
            return MicroCropScore(
                phoretic_varroa=0.89, deformed_wing=0.14, chalkbrood_debris=0.05
            )

        def mock_pathology(_img: np.ndarray) -> dict[str, float]:
            return {
                "varroa_visible": 0.72,
                "dwv_visible": 0.12,
                "small_hive_beetle": 0.04,
                "ant_intrusion": 0.02,
                "wax_moth": 0.01,
                "robbing_behavior": 0.03,
                "brood_anomaly": 0.65,
                "heat_bearding": 0.05,
            }

        def mock_brood_seg(_img: np.ndarray) -> np.ndarray:
            mask = np.full((100, 100), SEG_CAPPED_BROOD, dtype=np.uint8)
            mask[:32, :] = SEG_EMPTY_BROOD_CELL
            return mask

        runner = IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None),
            entrance_detector=mock_detector,
            micro_classifier=mock_micro,
            pathology_classifier=mock_pathology,
            brood_segmenter=mock_brood_seg,
        )
        client = _build_test_client(BeeYieldAIService(edge_runner=runner))

        resp = client.post(
            "/api/v1/ai/triage/comb-photo",
            files={"image": ("comb.png", _encode_png_bytes(1280, 960), "image/png")},
            data={
                "hive_id": "KBZ-KTBH-042",
                "hive_type": "ktbh",
                "lighting_bucket": "shade",
                "optical_tier": "optimal",
                "tenengrad_score": "74.5",
                "ood_prob": "0.94",
            },
        )
        assert resp.status_code == 200
        body = resp.json()

        assert body["hiveId"] == "KBZ-KTBH-042"
        assert body["imageWidth"] == 1280
        assert body["imageHeight"] == 960
        assert body["tileCount"] >= 4
        assert body["queuedForActiveLearning"] is True
        assert body["requiresClinicalDisclosure"] is True

        assert len(body["miteCrops"]) == 1
        crop_item = body["miteCrops"][0]
        assert crop_item["phoreticVarroaProb"] == pytest.approx(0.89, abs=1e-3)
        data_url: str = crop_item["imageDataUrl"]
        assert data_url.startswith("data:image/jpeg;base64,")
        raw_jpeg = base64.b64decode(data_url.split(",", 1)[1])
        with Image.open(io.BytesIO(raw_jpeg)) as crop_img:
            assert crop_img.size == (128, 128)

        brood = body["broodReport"]
        assert brood["broodSolidityPct"] == pytest.approx(68.0, abs=0.1)
        assert brood["status"] == "colony_comb_stress_advisory"
        assert "Do NOT requeen" in brood["advisoryMessage"]


class TestGroundedCopilotEndpoint:
    @pytest.mark.parametrize(
        ("locale", "hallucinated_llm_reply", "expected_fallback_phrase"),
        [
            (
                "en",
                "Hive temperature spiked to 43.9C with 19.4 mites per 100 bees.",
                "WCRAW) is -42.5 g/day",
            ),
            (
                "sw",
                "Joto la mzinga limefika 43.9C na kuna kupe 19.4 kwa nyuki 100.",
                "WCRAW) ni -42.5 g/siku",
            ),
        ],
    )
    def test_copilot_hallucination_triggers_deterministic_fallback_en_and_sw(
        self,
        locale: str,
        hallucinated_llm_reply: str,
        expected_fallback_phrase: str,
    ) -> None:
        fake_llm: Callable[[str, str], str] = lambda _sys, _usr: hallucinated_llm_reply
        client = _build_test_client(BeeYieldAIService(llm_generator=fake_llm))

        resp = client.post(
            "/api/v1/ai/copilot/analyze",
            json={
                "hive_id": "KBZ-KTBH-042",
                "decision_id": "dec-998877665544",
                "locale": locale,
                "workflow": "root_cause_trend",
                "question": "Explain the Varroa and dearth trend for this hive.",
                "grounded_snapshot": _grounded_snapshot_payload(),
            },
        )
        assert resp.status_code == 200
        body = resp.json()

        assert body["faithfulness_verified"] is False
        assert body["policy_override_blocked"] is True
        assert "43.9" not in body["answer"]
        assert "19.4" not in body["answer"]
        assert expected_fallback_phrase in body["answer"]
        assert body["requires_clinical_disclosure"] is True
        assert body["clinical_disclosure"] == CLINICAL_DISCLOSURE_BY_LOCALE[locale]

    def test_copilot_accepts_numerically_faithful_llm_response(self) -> None:
        faithful_llm: Callable[[str, str], str] = (
            lambda _sys, _usr: (
                "Kibwezi East #42 shows WCRAW at -42.5 g/day over 16 days and "
                "TI at 0.58 (86% fused confidence). Add shade and water."
            )
        )
        client = _build_test_client(BeeYieldAIService(llm_generator=faithful_llm))

        resp = client.post(
            "/api/v1/ai/copilot/analyze",
            json={
                "hive_id": "KBZ-KTBH-042",
                "decision_id": "dec-998877665544",
                "locale": "en",
                "workflow": "triage_briefing",
                "question": "Give me a morning briefing.",
                "grounded_snapshot": _grounded_snapshot_payload(),
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["faithfulness_verified"] is True
        assert "WCRAW at -42.5 g/day" in body["answer"]
        assert any(c["metric"] == "TI" and c["value"] == "0.58" for c in body["citations"])

    def test_copilot_rejects_mismatched_hive_id(self) -> None:
        client = _build_test_client(BeeYieldAIService())
        resp = client.post(
            "/api/v1/ai/copilot/analyze",
            json={
                "hive_id": "KBZ-OTHER-999",
                "decision_id": "dec-998877665544",
                "locale": "en",
                "workflow": "triage_briefing",
                "question": "Status?",
                "grounded_snapshot": _grounded_snapshot_payload("KBZ-KTBH-042"),
            },
        )
        assert resp.status_code == 400


class TestActiveLearningVerifyEndpoint:
    @pytest.mark.parametrize(
        ("wash_mites", "expected_pct", "expected_band"),
        [
            (0, 0.0, "acceptable"),
            (5, 1.67, "acceptable"),
            (6, 2.0, "caution"),
            (9, 3.0, "caution"),
            (10, 3.33, "treatment_urgent"),
            (None, None, None),
        ],
    )
    def test_coloss_300_bee_wash_thresholds_and_stratum_tagging(
        self,
        wash_mites: Optional[int],
        expected_pct: Optional[float],
        expected_band: Optional[str],
    ) -> None:
        client = _build_test_client(BeeYieldAIService())
        payload = {
            "sample_id": "smp-KBZ-KTBH-042-001",
            "hive_id": "KBZ-KTBH-042",
            "hive_type": "ktbh",
            "lighting_bucket": "noon_glare",
            "verdict": "confirmed",
            "wash_mites_per_300_bees": wash_mites,
            "queen_or_eggs_seen": True,
            "notes": "Verified during morning Kibwezi inspection",
            "captured_at": "2026-12-09T08:15:00Z",
        }
        resp = client.post("/api/v1/active-learning/verify", json=payload)
        assert resp.status_code == 201
        body = resp.json()

        assert body["stratum_key"] == "ktbh:noon_glare"
        assert body["stored_for_hive_disjoint_export"] is True
        assert body["coloss_risk_band"] == expected_band
        if expected_pct is None:
            assert body["coloss_wash_infestation_pct"] is None
        else:
            assert body["coloss_wash_infestation_pct"] == pytest.approx(
                expected_pct, abs=0.01
            )
