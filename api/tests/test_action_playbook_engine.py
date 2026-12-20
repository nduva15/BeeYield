"""
Comprehensive Unit & Integration Tests for the BeeYield AI Beekeeper Action Playbook Engine.

Covers:
  - Canonical schema & English/Kiswahili parity across all 10 categories and 4 urgency tiers.
  - Banned-jargon sanitization & validation gate across every banned token.
  - Critical apicultural safety guardrails:
      * Opposite guidance for SWARM_REPRODUCTIVE (add space / split / check margins)
        vs. ABSCOND_STRESS (DO NOT split / USIGAWE, fix ants, shade, water, feed).
      * Protection of face-of-comb supersedure/emergency queen cells.
  - Zero-fabrication offline/awaiting-data honesty (`sensors_connected=False`).
  - Additive endpoint integration across all 6 backend modules:
      * api/_acoustic_edge.py (analyze_audio_bytes, /iot-telemetry, /pollination-pam + quarantine intact)
      * api/_satellite_hourly.py (/api/v1/satellite/hive-forage)
      * api/_satellite_polygon_grid.py (/api/v1/satellite/polygon-grid agronomic_summary.action_playbook)
      * api/_ceba_watchdog.py (per-alert + top-level /api/v1/watchdog/evaluate)
      * api/_ceba_training_pipeline.py (/api/v1/ceba/training/updates farmer_summary_en/sw)
      * api/_dashboard_command.py (/api/v1/dashboard/system-status farmer_summary_en/sw)
"""

from __future__ import annotations

import asyncio
import base64
import io
import math
import struct
import wave
from typing import Any, Dict, List

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

import api._acoustic_edge as acoustic_mod
import api._action_playbook as pb_mod
import api._ceba_training_pipeline as pipeline_mod
import api._ceba_watchdog as watchdog_mod
import api._dashboard_command as dash_mod
import api._image_edge as image_mod
import api._satellite_hourly as sat_mod
import api._satellite_polygon_grid as poly_mod


def _assert_canonical_playbook(pb: Dict[str, Any]) -> None:
    assert isinstance(pb, dict)
    for key in pb_mod.CANONICAL_PLAYBOOK_KEYS:
        assert key in pb, f"Missing canonical key: {key}"
    assert pb["category"] in pb_mod.PLAYBOOK_CATEGORIES
    assert pb["urgency_tier"] in pb_mod.URGENCY_TIERS
    assert isinstance(pb["sensors_connected"], bool)
    assert isinstance(pb["technical_details"], dict)

    # Full EN/SW non-empty string parity
    for field in pb_mod.FARMER_FACING_SCALAR_FIELDS:
        assert isinstance(pb[field], str) and len(pb[field].strip()) >= 8, f"Empty/short {field}"

    # Full EN/SW list parity
    for base in ("steps", "inspection_checklist", "do_not_do"):
        en_list = pb[f"{base}_en"]
        sw_list = pb[f"{base}_sw"]
        assert isinstance(en_list, list) and len(en_list) >= 1, f"Empty {base}_en"
        assert isinstance(sw_list, list) and len(sw_list) >= 1, f"Empty {base}_sw"
        assert len(en_list) == len(sw_list), f"EN/SW list length mismatch on {base}"
        for item in en_list + sw_list:
            assert isinstance(item, str) and len(item.strip()) >= 8

    # Zero banned jargon gate
    violations = pb_mod.validate_no_banned_jargon(pb)
    assert violations == [], f"Banned jargon leaked into farmer copy: {violations}"


def _make_sine_wav(freq_hz: float, duration_s: float = 2.0, sample_rate: int = 8000, harmonic2: float = 0.0) -> bytes:
    n_samples = int(duration_s * sample_rate)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n_samples):
            t = i / float(sample_rate)
            val = 0.45 * math.sin(2.0 * math.pi * freq_hz * t)
            if harmonic2 > 0.0:
                val += harmonic2 * math.sin(2.0 * math.pi * (2.0 * freq_hz) * t)
            s = max(-32767, min(32767, int(val * 32767)))
            frames.extend(struct.pack("<h", s))
        wf.writeframes(bytes(frames))
    return bytes(buf.getvalue())


def _make_iot_packet_b64(
    *,
    p_low200: int = 10,
    p_swarm520: int = 10,
    p_pipe: int = 10,
    p_abscond: int = 10,
    brood_temp_x100: int = 3450,
    battery_mv: int = 3900,
) -> str:
    fields: List[Any] = [
        acoustic_mod._IOT_PACKET_MAGIC_VER,  # magic_ver
        123456789,                           # hive_id_hash
        1766220000000,                       # device_rtc_utc_ms
        1,                                   # seq_num
        0,                                   # flags
        2500,                                # ambient_temp_c x100
        brood_temp_x100,                     # brood_temp_c x100
        battery_mv,                          # battery_mv
        1800,                                # snr_db x100
        1500,                                # flatness x10000
        1200,                                # hnr_db x100
        0,                                   # clipping_bps
        50,                                  # cicada_ratio x100
        100,                                 # aci x100
        100,                                 # adi x100
        *([0] * 8),                          # band_db
        *([0] * 6),                          # piping_summary
        *([0] * 4),                          # ferrari_desc
        *([0] * 40),                         # mfcc/spec
        *([0] * 16),                         # extra
        p_low200,
        p_swarm520,
        p_pipe,
        p_abscond,
        -75,
        8,
    ]
    body = struct.pack(acoustic_mod._IOT_PACKET_BODY_FMT, *fields)
    crc = acoustic_mod._crc16_ccitt(body)
    return base64.b64encode(body + struct.pack("<H", crc)).decode("ascii")


# ---------------------------------------------------------------------------
# 1. All 10 Categories, All 4 Urgency Tiers & Banned-Jargon Gate
# ---------------------------------------------------------------------------


def test_all_ten_categories_and_four_urgency_tiers_covered_with_en_sw_parity() -> None:
    playbooks = [
        pb_mod.build_watchdog_alert_playbook("swarming_risk", hive_name="Hive A"),
        pb_mod.build_watchdog_alert_playbook("absconding_risk", hive_name="Hive B"),
        pb_mod.build_watchdog_alert_playbook("queenless_risk", hive_name="Hive C"),
        pb_mod.build_watchdog_alert_playbook("brood_chilling", hive_name="Hive D", metrics={"brood_temp_c": 30.2}),
        pb_mod.build_watchdog_alert_playbook("varroa_elevated", hive_name="Hive E", metrics={"varroa_mites_per_100": 4.2}),
        pb_mod.build_watchdog_alert_playbook("disease_air", hive_name="Hive F"),
        pb_mod.build_watchdog_alert_playbook("weather_forage_conflict", hive_name="Hive G", metrics={"dry_spell_days": 10}),
        pb_mod.build_watchdog_alert_playbook("weather_forage_conflict", hive_name="Hive H", metrics={"rain_mm": 25.0}),
        pb_mod.build_pollination_pam_playbook({"activity_tier": "moderate", "pollination_activity_index": 10.0, "sensors_connected": False}),
        pb_mod.build_watchdog_alert_playbook("healthy", hive_name="Hive I"),
    ]

    seen_categories = set()
    seen_urgencies = set()
    for pb in playbooks:
        _assert_canonical_playbook(pb)
        seen_categories.add(pb["category"])
        seen_urgencies.add(pb["urgency_tier"])

    assert seen_categories == set(pb_mod.PLAYBOOK_CATEGORIES)
    assert seen_urgencies == set(pb_mod.URGENCY_TIERS)


def test_banned_jargon_gate_detects_and_sanitizes_every_banned_token() -> None:
    for token in pb_mod.BANNED_FARMER_TOKENS:
        dirty = f"Alert notice involving {token} for this hive."
        violations = pb_mod.validate_no_banned_jargon(dirty)
        assert violations, f"Expected banned token '{token}' to be caught"

        cleaned = pb_mod.sanitize_farmer_copy(dirty)
        assert pb_mod.validate_no_banned_jargon(cleaned) == [], (
            f"sanitize_farmer_copy failed to clean token '{token}': {cleaned}"
        )

    # technical_details is allowed to store raw diagnostic keys without tripping the farmer-copy gate
    pb = pb_mod.build_watchdog_alert_playbook(
        "healthy",
        hive_name="Hive Clean",
        metrics={"NDMI": 0.35, "VPD": 1.2, "LOHO": 0.61, "sensors_connected": False},
    )
    assert pb_mod.validate_no_banned_jargon(pb) == []

    # Leaking a banned token into a farmer-facing field must be caught immediately
    tainted = dict(pb)
    tainted["headline_en"] = "Check NDMI and LOHO telemetry on 0 * * * *"
    tainted_violations = pb_mod.validate_no_banned_jargon(tainted)
    assert len(tainted_violations) >= 4


# ---------------------------------------------------------------------------
# 2. Critical Safety Guardrails (Swarm vs. Absconding & Queen Cell Protection)
# ---------------------------------------------------------------------------


def test_swarm_vs_absconding_opposite_safety_guardrails() -> None:
    swarm_pb = pb_mod.build_watchdog_alert_playbook("SWARM_REPRODUCTIVE", hive_name="Kibwezi-1")
    abscond_pb = pb_mod.build_watchdog_alert_playbook("ABSCOND_STRESS", hive_name="Kibwezi-2")

    _assert_canonical_playbook(swarm_pb)
    _assert_canonical_playbook(abscond_pb)

    assert swarm_pb["category"] == "swarm"
    assert swarm_pb["urgency_tier"] == "act_now_24h"
    swarm_steps_en = " ".join(swarm_pb["steps_en"]).lower()
    swarm_donot_en = " ".join(swarm_pb["do_not_do_en"]).lower()
    swarm_donot_sw = " ".join(swarm_pb["do_not_do_sw"]).lower()
    assert "super" in swarm_steps_en or "split" in swarm_steps_en
    assert "margin" in swarm_steps_en
    assert "supersedure" in swarm_donot_en and "face" in swarm_donot_en
    assert "usivunje" in swarm_donot_sw

    assert abscond_pb["category"] == "absconding"
    assert abscond_pb["urgency_tier"] == "act_now_24h"
    abscond_steps_en = " ".join(abscond_pb["steps_en"]).lower()
    abscond_donot_en = " ".join(abscond_pb["do_not_do_en"]).lower()
    abscond_donot_sw = " ".join(abscond_pb["do_not_do_sw"]).lower()
    assert "ant" in abscond_steps_en and "shade" in abscond_steps_en and "water" in abscond_steps_en
    assert "do not split" in abscond_donot_en
    assert "usigawe" in abscond_donot_sw


def test_queen_cell_supersedure_face_protection_guardrail() -> None:
    qc_face = pb_mod.build_watchdog_alert_playbook(
        "queen_cells",
        hive_name="Nyeri-3",
        queen_cell_type="supersedure_or_emergency_face",
    )
    qc_generic = pb_mod.build_watchdog_alert_playbook("queen_cells", hive_name="Nyeri-4")
    ql_pb = pb_mod.build_acoustic_playbook("queenless", confidence=0.82)

    for pb in (qc_face, qc_generic, ql_pb):
        _assert_canonical_playbook(pb)
        donot_en = " ".join(pb["do_not_do_en"]).lower()
        donot_sw = " ".join(pb["do_not_do_sw"]).lower()
        assert "do not destroy" in donot_en
        assert "face" in donot_en
        assert "usivunje" in donot_sw


# ---------------------------------------------------------------------------
# 3. Zero-Fabrication Offline / Awaiting-Data Behavior
# ---------------------------------------------------------------------------


def test_zero_fabrication_offline_and_awaiting_data_playbooks() -> None:
    sat_awaiting = pb_mod.build_satellite_forage_playbook(
        {"satellite_status": "awaiting_cdse_credentials", "sensors_connected": False}
    )
    sat_cloudy = pb_mod.build_satellite_forage_playbook(
        {"satellite_status": "cloud_masked", "cloud_cover_pct": 88.0, "sensors_connected": False}
    )
    poly_stac = pb_mod.build_polygon_grid_playbook(
        {"spectral_status": "stac_scene_metadata_only", "sensors_connected": False},
        {"mean_ndvi": None, "drop_point_audit": {"status": "awaiting_spectral_data"}},
    )
    poly_offline = pb_mod.build_polygon_grid_playbook(
        {"spectral_status": "offline_unavailable", "sensors_connected": False},
        {"mean_ndvi": None, "drop_point_audit": {"status": "awaiting_spectral_data"}},
    )
    pam_noisy = pb_mod.build_pollination_pam_playbook(
        {"activity_tier": "insufficient_signal", "valid_windows": 0, "rejected_noise_windows": 5, "sensors_connected": False}
    )
    audio_fail = pb_mod.build_acoustic_playbook(None, success=False, error="Could not decode", sensors_connected=False)

    for pb in (sat_awaiting, sat_cloudy, poly_stac, poly_offline, pam_noisy, audio_fail):
        _assert_canonical_playbook(pb)
        assert pb["sensors_connected"] is False

    assert "cloud" in sat_cloudy["headline_en"].lower()
    assert "not" in sat_awaiting["headline_en"].lower() or "await" in sat_awaiting["confidence_plain_en"].lower()
    assert "no guess" in audio_fail["headline_en"].lower() or "no colony reading" in audio_fail["what_bees_are_signaling_en"].lower()


# ---------------------------------------------------------------------------
# 4. Endpoint Integration Tests Across All 6 Modified Backend Modules
# ---------------------------------------------------------------------------


def test_acoustic_edge_analyze_audio_bytes_and_quarantine_intact(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_FALLBACK_API_KEY", raising=False)

    # 1. Empty payload
    res_empty = asyncio.run(acoustic_mod.analyze_audio_bytes(b""))
    assert res_empty["success"] is False
    _assert_canonical_playbook(res_empty["action_playbook"])
    assert res_empty["action_playbook"]["sensors_connected"] is False

    # 2. WAV swarming 540 Hz -> DSP fallback playbook
    swarm_wav = _make_sine_wav(540.0, duration_s=1.5)
    res_swarm = asyncio.run(acoustic_mod.analyze_audio_bytes(swarm_wav, filename="hive.wav", content_type="audio/wav"))
    assert res_swarm["success"] is True
    assert res_swarm["colony_state"] == "swarming"
    _assert_canonical_playbook(res_swarm["action_playbook"])
    assert res_swarm["action_playbook"]["category"] == "swarm"
    assert res_swarm["action_playbook"]["urgency_tier"] == "act_now_24h"
    assert res_swarm["action_playbook"]["sensors_connected"] is False

    # 3. Compressed OGG without Gemini -> honest failure playbook
    res_ogg = asyncio.run(acoustic_mod.analyze_audio_bytes(b"OggSfakecompressedbytes", filename="clip.ogg", content_type="audio/ogg"))
    assert res_ogg["success"] is False
    _assert_canonical_playbook(res_ogg["action_playbook"])
    assert res_ogg["action_playbook"]["sensors_connected"] is False

    # 4. Verify beesound_v3_ensemble.json quarantine remains 100% intact
    meta = acoustic_mod._load_deployed_ensemble_meta()
    assert meta["checkpoint_quarantined"] is True
    assert meta["checkpoint_loaded"] is False


def test_acoustic_edge_iot_telemetry_and_pollination_pam_endpoints(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _fake_user(_req: Request):
        return {"id": "user-pb-1", "email": "beekeeper@beeyield.com"}, None

    monkeypatch.setattr(acoustic_mod, "_require_beeyield_acoustic_user", _fake_user)

    app = FastAPI()
    acoustic_mod.register_acoustic_edge_routes(app)
    client = TestClient(app)

    # IoT swarming escalation
    r_iot_swarm = client.post(
        "/api/v1/acoustic/iot-telemetry",
        json={
            "hive_id": "HIVE-10",
            "device_id": "dev-01",
            "device_rtc_utc": "2026-12-20T10:00:00Z",
            "piping_prob": 0.78,
            "swarm_prob": 0.72,
        },
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_iot_swarm.status_code == 200
    body_swarm = r_iot_swarm.json()
    assert body_swarm["request_audio_clip"] is True
    _assert_canonical_playbook(body_swarm["action_playbook"])
    assert body_swarm["action_playbook"]["category"] == "swarm"
    assert body_swarm["action_playbook"]["sensors_connected"] is True

    # IoT absconding packet -> DO NOT split guardrail
    pkt_abscond = _make_iot_packet_b64(p_abscond=230, p_swarm520=10, p_pipe=10)
    r_iot_abscond = client.post(
        "/api/v1/acoustic/iot-telemetry",
        json={
            "hive_id": "HIVE-11",
            "device_id": "dev-02",
            "packet_b64": pkt_abscond,
        },
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_iot_abscond.status_code == 200
    pb_abs = r_iot_abscond.json()["action_playbook"]
    _assert_canonical_playbook(pb_abs)
    assert pb_abs["category"] == "absconding"
    assert "do not split" in " ".join(pb_abs["do_not_do_en"]).lower()

    # Pollination PAM endpoint
    buzz_wav = _make_sine_wav(250.0, duration_s=2.0, sample_rate=8000, harmonic2=0.35)
    r_pam = client.post(
        "/api/v1/acoustic/pollination-pam",
        json={"audio_b64": base64.b64encode(buzz_wav).decode("ascii")},
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_pam.status_code == 200
    pam_body = r_pam.json()
    assert pam_body["ok"] is True
    assert pam_body["sensors_connected"] is False
    _assert_canonical_playbook(pam_body["action_playbook"])
    assert pam_body["action_playbook"]["category"] == "pollination"
    assert pam_body["action_playbook"]["sensors_connected"] is False


def test_satellite_hive_forage_endpoint_includes_action_playbook(monkeypatch: pytest.MonkeyPatch) -> None:
    sat_mod._FORAGE_CACHE.clear()
    monkeypatch.setattr(
        sat_mod,
        "_fetch_osm_forage_ring",
        lambda _lat, _lon, _r=1500: {
            "osm_status": "live",
            "features": [],
            "counts": {"crop": 2, "forage_meadow": 1, "woodland": 1, "water": 0},
            "cropland_share_pct": 50.0,
            "woodland_forage_pct": 50.0,
        },
    )
    monkeypatch.setattr(
        sat_mod,
        "_fetch_open_meteo_spatial_heatmap",
        lambda _lat, _lon: [{"cell": "Hive", "temp_c": 34.0, "vpd_kpa": 2.6, "soil_moisture_pct": 11.0}],
    )
    monkeypatch.setattr(
        sat_mod,
        "_fetch_cdse_sentinel2_stats",
        lambda _lat, _lon: {
            "satellite_status": "awaiting_cdse_credentials",
            "satellite_scene_date": None,
            "scene_age_days": None,
            "cloud_cover_pct": None,
            "ndvi_core_250m": None,
            "ndvi_forage_1500m": None,
            "ndvi_delta_14d": None,
            "evi_forage_1500m": None,
            "ndmi_canopy_moisture": None,
            "ndwi_surface_water": None,
            "yellowness_bloom_index": None,
        },
    )

    app = FastAPI()
    sat_mod.register_satellite_hourly_routes(app)
    client = TestClient(app)

    r1 = client.get("/api/v1/satellite/hive-forage?lat=-1.2921&lon=36.8219")
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["sensors_connected"] is False
    _assert_canonical_playbook(body1["action_playbook"])
    assert body1["action_playbook"]["category"] == "forage_drought"
    assert body1["action_playbook"]["sensors_connected"] is False

    # Live severe drought case
    sat_mod._FORAGE_CACHE.clear()
    monkeypatch.setattr(
        sat_mod,
        "_fetch_cdse_sentinel2_stats",
        lambda _lat, _lon: {
            "satellite_status": "valid",
            "satellite_scene_date": "2026-12-18",
            "scene_age_days": 2,
            "cloud_cover_pct": 8.0,
            "ndvi_core_250m": 0.24,
            "ndvi_forage_1500m": 0.22,
            "ndvi_delta_14d": -0.11,
            "evi_forage_1500m": 0.18,
            "ndmi_canopy_moisture": -0.09,
            "ndwi_surface_water": -0.12,
            "yellowness_bloom_index": 0.04,
        },
    )
    r2 = client.get("/api/v1/satellite/hive-forage?lat=-2.4167&lon=37.9667")
    assert r2.status_code == 200
    pb2 = r2.json()["action_playbook"]
    _assert_canonical_playbook(pb2)
    assert pb2["category"] == "forage_drought"
    assert pb2["urgency_tier"] == "act_now_24h"
    assert pb2["sensors_connected"] is False


def test_satellite_polygon_grid_endpoint_includes_agronomic_action_playbook(monkeypatch: pytest.MonkeyPatch) -> None:
    poly_mod._POLYGON_GRID_CACHE.clear()
    monkeypatch.delenv("CDSE_CLIENT_ID", raising=False)
    monkeypatch.delenv("CDSE_CLIENT_SECRET", raising=False)
    monkeypatch.setattr(
        poly_mod,
        "fetch_element84_stac_scenes",
        lambda **_kwargs: (
            [
                {
                    "scene_id": "S2A_TEST_01",
                    "source": "element84_earth_search_stac",
                    "collection": "sentinel-2-l2a",
                    "acquired_at": "2026-12-18T08:00:00Z",
                    "scene_date": "2026-12-18",
                    "cloud_cover_pct": 12.0,
                    "scl_clear_pct": 88.0,
                    "is_cloud_free": True,
                    "platform": "sentinel-2a",
                    "mgrs_tile": "37MBU",
                    "spectral": {"ndvi": None, "evi": None, "ndmi": None, "ndwi": None, "ybi": None},
                }
            ],
            None,
        ),
    )

    app = FastAPI()
    poly_mod.register_satellite_polygon_routes(app)
    client = TestClient(app)

    polygon = [
        [-1.300, 36.800],
        [-1.300, 36.804],
        [-1.304, 36.804],
        [-1.304, 36.800],
    ]
    resp = client.post("/api/v1/satellite/polygon-grid", json={"polygon": polygon})
    assert resp.status_code == 200
    body = resp.json()
    agro = body["agronomic_summary"]
    assert "action_playbook" in agro
    _assert_canonical_playbook(agro["action_playbook"])
    assert agro["action_playbook"]["sensors_connected"] is False
    assert agro["drop_point_audit"]["status"] == "awaiting_spectral_data"

    # Also test live CDSE drought & bloom via summarize_polygon_grid_agronomy directly
    live_drought_payload = {
        "spectral_status": "live_cdse_sentinel2",
        "sensors_connected": False,
        "summary": {
            "ndvi": 0.28,
            "ndmi": -0.08,
            "drought_stress": {"status": "severe_drought"},
            "bloom_evaluation": {"phase": "senescence_or_harvest"},
        },
        "grid_geojson": {
            "type": "FeatureCollection",
            "features": [
                {"type": "Feature", "properties": {"ndvi": 0.28, "ndmi": -0.08, "drought_stress": "severe_drought", "bloom_probability": 0.1}}
            ],
        },
    }
    agro_drought = poly_mod.summarize_polygon_grid_agronomy(live_drought_payload)
    _assert_canonical_playbook(agro_drought["action_playbook"])
    assert agro_drought["action_playbook"]["category"] == "forage_drought"
    assert agro_drought["action_playbook"]["urgency_tier"] == "act_now_24h"


def test_watchdog_evaluate_endpoint_attaches_per_alert_and_top_level_playbooks(monkeypatch: pytest.MonkeyPatch) -> None:
    watchdog_mod._MEM_HIVE_EPISODES.clear()
    watchdog_mod._MEM_WATCHDOG_COOLDOWNS.clear()

    async def _fake_auth(_req: Request):
        return {"id": "farmer-wd-1", "email": "wd@beeyield.com"}, None

    monkeypatch.setattr(watchdog_mod, "_require_auth", _fake_auth)

    app = FastAPI()
    watchdog_mod.register_watchdog_routes(app)
    client = TestClient(app)

    # 1. Healthy evaluation
    r_healthy = client.post(
        "/api/v1/watchdog/evaluate",
        json={"hive_name": "Kibwezi-Healthy", "dispatch": False},
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_healthy.status_code == 200
    body_h = r_healthy.json()
    assert body_h["status"] == "healthy"
    _assert_canonical_playbook(body_h["action_playbook"])
    assert body_h["action_playbook"]["category"] == "healthy"
    assert body_h["action_playbook"]["urgency_tier"] == "routine_clear"
    assert body_h["action_playbook"]["sensors_connected"] is False

    # 2. Multi-alert evaluation: absconding (critical) + varroa (high)
    r_alert = client.post(
        "/api/v1/watchdog/evaluate",
        json={
            "hive_name": "Kibwezi-Alert",
            "weight_drop_24h_kg": 1.4,
            "brood_temp_swing_c": 3.2,
            "varroa_mites_per_100": 4.5,
            "dispatch": False,
        },
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_alert.status_code == 200
    body_a = r_alert.json()
    assert body_a["alert_count"] >= 2
    for al in body_a["alerts"]:
        assert "action_playbook" in al
        _assert_canonical_playbook(al["action_playbook"])
    _assert_canonical_playbook(body_a["action_playbook"])
    # Highest-urgency critical absconding playbook wins top-level slot
    assert body_a["action_playbook"]["category"] == "absconding"
    assert body_a["action_playbook"]["urgency_tier"] == "act_now_24h"
    assert body_a["action_playbook"]["sensors_connected"] is True
    assert "do not split" in " ".join(body_a["action_playbook"]["do_not_do_en"]).lower()


def test_training_updates_and_dashboard_system_status_farmer_summaries(monkeypatch: pytest.MonkeyPatch) -> None:
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()

    async def _fake_beeyield_user(_req: Request):
        return {"id": "farmer-tr-1", "email": "tr@beeyield.com"}, None

    monkeypatch.setattr(pipeline_mod, "_require_beeyield_user_proxy", _fake_beeyield_user)

    app = FastAPI()
    pipeline_mod.register_ceba_training_pipeline_routes(app)
    dash_mod.register_dashboard_command_routes(app)
    client = TestClient(app)

    # 1. /api/v1/ceba/training/updates
    r_upd = client.get(
        "/api/v1/ceba/training/updates",
        headers={"Authorization": "Bearer test-token"},
    )
    assert r_upd.status_code == 200
    upd_body = r_upd.json()
    for section_key in ("hourly_update", "daily_update"):
        sec = upd_body[section_key]
        assert isinstance(sec.get("farmer_summary_en"), str) and len(sec["farmer_summary_en"]) >= 30
        assert isinstance(sec.get("farmer_summary_sw"), str) and len(sec["farmer_summary_sw"]) >= 30
        assert pb_mod.validate_no_banned_jargon(
            {"farmer_summary_en": sec["farmer_summary_en"], "farmer_summary_sw": sec["farmer_summary_sw"]}
        ) == []

    # 2. /api/v1/dashboard/system-status
    r_sys = client.get("/api/v1/dashboard/system-status")
    assert r_sys.status_code == 200
    sys_body = r_sys.json()
    assert isinstance(sys_body.get("farmer_summary_en"), str) and len(sys_body["farmer_summary_en"]) >= 30
    assert isinstance(sys_body.get("farmer_summary_sw"), str) and len(sys_body["farmer_summary_sw"]) >= 30
    assert pb_mod.validate_no_banned_jargon(
        {"farmer_summary_en": sys_body["farmer_summary_en"], "farmer_summary_sw": sys_body["farmer_summary_sw"]}
    ) == []
    # Confirm quarantine stays intact
    assert sys_body["acoustic"]["checkpoint_quarantined"] is True


# ---------------------------------------------------------------------------
# 5. BeeVision / FrameSense Image Playbook Unit & Endpoint Tests
# ---------------------------------------------------------------------------


def test_build_vision_playbook_all_ten_classes_guardrails_and_unavailable() -> None:
    expected_classes = {
        "healthy": ("healthy", "routine_clear"),
        "varroa_small_hive_beetles": ("varroa_pests", "act_now_24h"),
        "ant_problems": ("varroa_pests", "act_now_24h"),
        "few_varroa_hive_beetles": ("varroa_pests", "inspect_48h"),
        "hive_being_robbed": ("absconding", "act_now_24h"),
        "missing_queen": ("queen_health", "inspect_48h"),
        "dwv_visible": ("varroa_pests", "act_now_24h"),
        "wax_moth": ("varroa_pests", "inspect_48h"),
        "brood_anomaly": ("disease_air", "inspect_48h"),
        "heat_bearding": ("brood_thermal", "act_now_24h"),
    }

    for cls_name, (exp_cat, exp_urg) in expected_classes.items():
        pb = pb_mod.build_vision_playbook(
            cls_name,
            confidence=0.86,
            disease_indicators=[{"disease": cls_name, "probability": 0.86, "severity": "High"}],
            sensors_connected=False,
            technical_details={"source": "unit_test"},
        )
        _assert_canonical_playbook(pb)
        assert pb["category"] == exp_cat, f"Unexpected category for {cls_name}: {pb['category']}"
        assert pb["urgency_tier"] == exp_urg, f"Unexpected urgency for {cls_name}: {pb['urgency_tier']}"
        assert pb["sensors_connected"] is False

    # Critical vision safety guardrails
    mq = pb_mod.build_vision_playbook("missing_queen", confidence=0.80)
    mq_donot_en = " ".join(mq["do_not_do_en"]).lower()
    mq_donot_sw = " ".join(mq["do_not_do_sw"]).lower()
    assert "do not requeen" in mq_donot_en and "single photo" in mq_donot_en
    assert "do not destroy" in mq_donot_en and "face" in mq_donot_en
    assert "usibadilishe malkia" in mq_donot_sw and "usivunje" in mq_donot_sw

    ants = pb_mod.build_vision_playbook("ant_problems", confidence=0.88)
    ants_donot_en = " ".join(ants["do_not_do_en"]).lower()
    assert "do not spray pesticides" in ants_donot_en
    assert "do not split" in ants_donot_en

    robbing = pb_mod.build_vision_playbook("hive_being_robbed", confidence=0.90)
    assert "do not split" in " ".join(robbing["do_not_do_en"]).lower()

    bearding = pb_mod.build_vision_playbook("heat_bearding", confidence=0.84)
    assert "split" in " ".join(bearding["do_not_do_en"]).lower()

    # Honest unavailable fallback (no fabrication)
    unavail = pb_mod.build_vision_playbook(None, confidence=0.0, sensors_connected=False)
    _assert_canonical_playbook(unavail)
    assert unavail["signal_code"] == "vision_unavailable"
    assert unavail["sensors_connected"] is False


def test_image_analyze_endpoint_attaches_additive_action_playbook(monkeypatch: pytest.MonkeyPatch) -> None:
    from PIL import Image

    async def _fake_user(_req: Request):
        return {"id": "farmer-img-1", "email": "img@beeyield.com"}, None

    async def _no_proxy(*_args, **_kwargs):
        return None

    async def _no_rf(*_args, **_kwargs):
        return [], None, None, None

    async def _no_gemini(*_args, **_kwargs):
        return None, None, "Vision backend offline"

    monkeypatch.setattr(image_mod, "_require_beeyield_image_user", _fake_user)
    monkeypatch.setattr(image_mod, "_proxy_to_ml_api", _no_proxy)
    monkeypatch.setattr(image_mod, "_detect_with_roboflow_serverless", _no_rf)
    monkeypatch.setattr(image_mod, "_analyze_with_gemini_vision", _no_gemini)

    buf = io.BytesIO()
    Image.new("RGB", (120, 90), color=(180, 140, 60)).save(buf, format="JPEG", quality=85)
    img_bytes = buf.getvalue()

    app = FastAPI()
    image_mod.register_image_edge_routes(app)
    client = TestClient(app)

    # 1. Truthful 503 unavailable still includes honest action_playbook
    r_503 = client.post(
        "/api/v1/image/analyze",
        files={"image": ("comb.jpg", img_bytes, "image/jpeg")},
        data={"analysis_type": "full"},
    )
    assert r_503.status_code == 503
    body_503 = r_503.json()
    assert body_503["success"] is False
    _assert_canonical_playbook(body_503["action_playbook"])
    assert body_503["action_playbook"]["signal_code"] == "vision_unavailable"
    assert body_503["action_playbook"]["sensors_connected"] is False

    # 2. Live Gemini missing_queen classification -> queen_health playbook with single-photo guardrail
    async def _mock_gemini_mq(*_args, **_kwargs):
        return (
            {
                "bee_count": 12,
                "predicted_health_class": "missing_queen",
                "health_status": "Warning",
                "health_score": 62,
                "confidence": 0.81,
                "health_probabilities": {
                    "healthy": 0.12,
                    "varroa_small_hive_beetles": 0.02,
                    "ant_problems": 0.02,
                    "few_varroa_hive_beetles": 0.02,
                    "hive_being_robbed": 0.01,
                    "missing_queen": 0.81,
                },
                "disease_indicators": [],
                "detections": [],
                "recommendations": ["Inspect central brood frames for day-old upright eggs."],
            },
            "gemini-2.5-flash",
            None,
        )

    monkeypatch.setattr(image_mod, "_analyze_with_gemini_vision", _mock_gemini_mq)
    r_mq = client.post(
        "/api/v1/image/analyze",
        files={"image": ("comb.jpg", img_bytes, "image/jpeg")},
        data={"analysis_type": "full"},
    )
    assert r_mq.status_code == 200
    body_mq = r_mq.json()
    assert body_mq["success"] is True
    assert body_mq["results"]["predicted_health_class"] == "missing_queen"
    _assert_canonical_playbook(body_mq["action_playbook"])
    assert body_mq["action_playbook"]["category"] == "queen_health"
    assert "do not requeen" in " ".join(body_mq["action_playbook"]["do_not_do_en"]).lower()

    # 3. Roboflow mite detection fusion updates action_playbook to varroa_pests
    async def _mock_rf_mites(*_args, **_kwargs):
        dets = [
            {"id": 1, "label": "Healthy Bee", "health": "Healthy Bee", "confidence": 0.91, "health_confidence": 0.91, "bbox": {"x": 5, "y": 5, "width": 30, "height": 30}},
            {"id": 2, "label": "Varroa Mite", "health": "Varroa Mite", "confidence": 0.89, "health_confidence": 0.89, "bbox": {"x": 10, "y": 10, "width": 8, "height": 8}},
        ]
        return dets, "roboflow:varroa-mite-detec/5", None, None

    monkeypatch.setattr(image_mod, "_analyze_with_gemini_vision", _no_gemini)
    monkeypatch.setattr(image_mod, "_detect_with_roboflow_serverless", _mock_rf_mites)
    r_rf = client.post(
        "/api/v1/image/analyze",
        files={"image": ("comb.jpg", img_bytes, "image/jpeg")},
        data={"analysis_type": "full"},
    )
    assert r_rf.status_code == 200
    body_rf = r_rf.json()
    assert body_rf["results"]["varroa_count"] == 1
    _assert_canonical_playbook(body_rf["action_playbook"])
    assert body_rf["action_playbook"]["category"] == "varroa_pests"
    assert body_rf["action_playbook"]["urgency_tier"] == "act_now_24h"
    assert body_rf["action_playbook"]["sensors_connected"] is False
