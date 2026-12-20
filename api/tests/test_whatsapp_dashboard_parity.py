"""
Regression tests verifying 1:1 parity between BeeYield Dashboard data and CEBA WhatsApp output:
  - MET Norway + Open-Meteo reconciliation computes exact Dashboard pressureAtm/pressureHpa/surfacePressureHpa.
  - When Dashboard pressure is 1 (e.g. pressureAtm=1 or pressureHpa=1), CEBA WhatsApp output
    (BRIEF, STATUS, /messaging/ceba-test, /whatsapp/ceba-test, fallback responses) outputs 1 verbatim
    and never substitutes hardcoded 1012/1013 values.
  - `query_hourly_report` and `get_hive_status` output exact pressure_msl_hpa / pressure_atm.
  - `sensors_connected` stays False when no real hardware rows exist and becomes True with real
    hardware readings when present in Supabase.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

import api._beegpt as beegpt_mod
import api._ceba_agent_tools as tools_mod
import api._messaging_channels as msg_mod
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod


@pytest.fixture(autouse=True)
def _reset_parity_state(monkeypatch):
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._OPEN_METEO_CACHE.clear()
    msg_mod._MEM_CHANNEL_BINDINGS.clear()
    msg_mod._MEM_CHANNEL_MESSAGES.clear()
    _RATE_LIMIT_BUCKETS.clear()
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "ANTHROPIC_API_KEY",
        "GEMINI_API_KEY",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    wa_mod._MEM_MESSAGES.clear()
    wa_mod._OPEN_METEO_CACHE.clear()
    msg_mod._MEM_CHANNEL_BINDINGS.clear()
    msg_mod._MEM_CHANNEL_MESSAGES.clear()
    _RATE_LIMIT_BUCKETS.clear()


def _make_client() -> TestClient:
    app = FastAPI()
    wa_mod.register_whatsapp_ceba_routes(app)
    msg_mod.register_messaging_routes(app)
    return TestClient(app)


@pytest.mark.asyncio
async def test_fetch_open_meteo_current_reconciles_metno_and_pressure_atm(monkeypatch) -> None:
    class _FakeResp:
        def __init__(self, status_code: int, payload: Dict[str, Any]) -> None:
            self.status_code = status_code
            self._payload = payload

        def json(self) -> Dict[str, Any]:
            return self._payload

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url: str, headers: Optional[Dict[str, str]] = None):
            if "api.met.no" in url:
                return _FakeResp(
                    200,
                    {
                        "properties": {
                            "timeseries": [
                                {
                                    "time": "2026-12-18T12:00:00Z",
                                    "data": {
                                        "instant": {
                                            "details": {
                                                "air_temperature": 26.2,
                                                "relative_humidity": 54.0,
                                                "air_pressure_at_sea_level": 1013.25,
                                                "cloud_area_fraction": 20.0,
                                                "wind_speed": 3.0,
                                            }
                                        },
                                        "next_1_hours": {
                                            "summary": {"symbol_code": "fair_day"},
                                            "details": {"precipitation_amount": 0.0},
                                        },
                                    },
                                }
                            ]
                        }
                    },
                )
            return _FakeResp(
                200,
                {
                    "current": {
                        "time": "2026-12-18T12:00",
                        "temperature_2m": 25.8,
                        "relative_humidity_2m": 56,
                        "apparent_temperature": 27.1,
                        "dew_point_2m": 16.0,
                        "precipitation": 0.0,
                        "cloud_cover": 25,
                        "pressure_msl": 1014.0,
                        "surface_pressure": 935.4,
                        "wind_speed_10m": 11.5,
                        "wind_gusts_10m": 18.2,
                        "vapour_pressure_deficit": 1.45,
                    },
                    "hourly": {
                        "time": [
                            "2026-12-18T12:00",
                            "2026-12-18T13:00",
                            "2026-12-18T14:00",
                            "2026-12-18T15:00",
                        ],
                        "pressure_msl": [1014.0, 1013.5, 1012.8, 1012.5],
                        "uv_index": [6.5, 6.0, 5.0, 3.5],
                        "vapour_pressure_deficit": [1.45, 1.5, 1.4, 1.2],
                    },
                    "daily": {
                        "temperature_2m_min": [18.2],
                        "temperature_2m_max": [29.4],
                        "uv_index_max": [7.2],
                        "sunrise": ["2026-12-18T06:18"],
                        "sunset": ["2026-12-18T18:32"],
                    },
                },
            )

    monkeypatch.setattr(wa_mod.httpx, "AsyncClient", _FakeAsyncClient)

    wx = await wa_mod._fetch_open_meteo_current(-2.4167, 37.9667)
    assert wx is not None
    assert wx["pressureHpa"] == 1013.2
    assert wx["pressureAtm"] == 1.0
    assert wx["surfacePressureHpa"] == 935.4
    assert wx["pressureDelta3hHpa"] == -1.5
    assert wx["pressureTrend"] == "falling"
    assert wx["outsideTemp"] == 26
    assert wx["outsideHumidity"] == 54
    assert wx["outsideWind"] == 10.8
    assert wx["vpdKpa"] == 1.45
    assert wx["uvIndex"] == 6.5


@pytest.mark.asyncio
async def test_dashboard_pressure_1_matches_ceba_whatsapp_outputs(monkeypatch) -> None:
    uid = "user-parity-1"
    tools_mod._MEM_APIARIES_BY_USER[uid] = [
        {"id": "ap-1", "user_id": uid, "name": "Home Yard", "latitude": -1.29, "longitude": 36.82}
    ]
    tools_mod._MEM_HIVES_BY_USER[uid] = [
        {"id": "h-1", "user_id": uid, "hive_code": "HIVE-01", "status": "active"}
    ]

    try:
        # Case A: Dashboard pressureAtm = 1 (without hPa)
        ctx_atm = await wa_mod._load_user_whatsapp_context(
            uid,
            dashboard_weather={
                "apiaryId": "ap-1",
                "apiaryName": "Home Yard",
                "outsideTemp": 25,
                "outsideHumidity": 55,
                "outsideWind": 10.2,
                "pressureAtm": 1,
                "conditionText": "Clear",
            },
        )
        assert ctx_atm["sensors_connected"] is False
        assert ctx_atm["weatherByApiary"]["ap-1"]["pressureAtm"] == 1.0
        assert ctx_atm["hourlySummary"]["latestPressureAtm"] == 1.0

        brief_en = wa_mod._build_user_daily_briefing_text(ctx_atm, language="en", category="daily_briefing")
        brief_sw = wa_mod._build_user_daily_briefing_text(ctx_atm, language="sw", category="daily_briefing")
        assert "Pressure" in brief_en
        assert "1 atm" in brief_en
        assert "1012" not in brief_en
        assert "1 atm" in brief_sw

        # Case B: Dashboard pressureHpa = 1 (raw numeric 1)
        ctx_raw = await wa_mod._load_user_whatsapp_context(
            uid,
            dashboard_weather={
                "apiaryId": "ap-1",
                "outsideTemp": 24,
                "outsideHumidity": 60,
                "outsideWind": 8.0,
                "pressureHpa": 1,
            },
        )
        brief_raw = wa_mod._build_user_daily_briefing_text(ctx_raw, language="en", category="daily_briefing")
        assert "1 atm" in brief_raw
        assert "1012" not in brief_raw
        assert "1013" not in brief_raw

        # Case C: Scoped BeeGPT fallback response preserves exact pressure 1 for personal queries
        compact = beegpt_mod.compact_telemetry_context(ctx_atm)
        fallback_wx = beegpt_mod.generate_scoped_fallback_response("What is my barometric pressure and weather?", compact)
        assert "Pressure" in fallback_wx
        assert "1 atm" in fallback_wx
        assert "1012" not in fallback_wx
    finally:
        tools_mod._MEM_APIARIES_BY_USER.pop(uid, None)
        tools_mod._MEM_HIVES_BY_USER.pop(uid, None)


def test_messaging_and_whatsapp_ceba_test_endpoints_preserve_dashboard_pressure(monkeypatch) -> None:
    client = _make_client()
    uid = "user-parity-endpoint"

    async def _fake_bearer(request: Request) -> Optional[Dict[str, Any]]:
        if (request.headers.get("Authorization") or "") == "Bearer tok-parity":
            return {"id": uid, "email": "farmer@beeyield.com", "user_metadata": {"full_name": "Parity Farmer"}}
        return None

    monkeypatch.setattr(wa_mod, "_verify_bearer_user", _fake_bearer)
    monkeypatch.setattr(msg_mod, "_verify_bearer_user", _fake_bearer)

    # Messaging ceba-test STATUS with dashboard_weather pressureAtm=1
    res_status = client.post(
        "/api/v1/messaging/ceba-test",
        headers={"Authorization": "Bearer tok-parity"},
        json={
            "channel": "whatsapp",
            "prompt": "STATUS",
            "dashboard_weather": {
                "apiaryName": "Kibwezi Main",
                "outsideTemp": 27,
                "outsideHumidity": 50,
                "outsideWind": 12.0,
                "pressureAtm": 1,
                "pressureHpa": 1013.2,
            },
        },
    )
    assert res_status.status_code == 200
    body_status = res_status.json()
    assert body_status["sensors_connected"] is False
    assert "1 (1.00 atm)" in body_status["reply"]
    assert "1013 hPa MSL" in body_status["reply"]

    # WhatsApp ceba-test natural-language pressure query with no LLM key -> scoped fallback uses exact pressure 1
    for env_key in (
        "GEMINI_API_KEY",
        "GEMINI_FALLBACK_API_KEY",
        "GOOGLE_API_KEY",
        "OPENAI_API_KEY",
        "GROQ_API_KEY",
        "OPENROUTER_API_KEY",
        "ANTHROPIC_API_KEY",
        "DEEPSEEK_API_KEY",
    ):
        monkeypatch.delenv(env_key, raising=False)

    res_chat = client.post(
        "/api/v1/whatsapp/ceba-test",
        headers={"Authorization": "Bearer tok-parity"},
        json={
            "prompt": "What is my apiary barometric pressure today?",
            "dashboard_weather": {
                "apiaryName": "Kibwezi Main",
                "outsideTemp": 27,
                "outsideHumidity": 50,
                "outsideWind": 12.0,
                "pressureAtm": 1,
            },
        },
    )
    assert res_chat.status_code == 200
    body_chat = res_chat.json()
    assert body_chat["sensors_connected"] is False
    assert "1 atm" in body_chat["reply"]


@pytest.mark.asyncio
async def test_query_hourly_report_and_get_hive_status_include_exact_pressure() -> None:
    uid = "user-parity-tools"
    ctx = {
        "apiaries": [{"id": "ap-1", "name": "Home Yard"}],
        "hives": [{"id": "h-1", "hive_code": "HIVE-01", "status": "active"}],
        "weatherByApiary": {
            "ap-1": {
                "apiaryName": "Home Yard",
                "outsideTemp": 26.0,
                "outsideWind": 10.0,
                "pressureAtm": 1,
                "pressureHpa": 1013.2,
                "flightViability": "optimal",
            }
        },
        "hourlyRows": [
            {
                "observed_hour": "2026-12-18T14:00:00Z",
                "report_date": "2026-12-18",
                "temp_c": 26.0,
                "humidity_pct": 52.0,
                "wind_10m_kph": 10.0,
                "precip_mm": 0.0,
                "pressure_msl_hpa": 1013.2,
                "surface_pressure_hpa": 938.0,
                "flight_verdict": "optimal",
            }
        ],
        "hourlySummary": {
            "hourlyPointsCount": 1,
            "latestObservedHour": "2026-12-18T14:00:00Z",
            "latestPressureMslHpa": 1013.2,
            "latestSurfacePressureHpa": 938.0,
            "latestPressureAtm": 1,
        },
        "syncedDevices": [],
        "sensors_connected": False,
    }

    hr_res = await tools_mod.execute_agent_tool(uid, "query_hourly_report", {}, channel="whatsapp", ctx=ctx)
    assert hr_res["ok"] is True
    assert hr_res["result"]["pressure_msl_hpa"] == 1013.2
    assert hr_res["result"]["surface_pressure_hpa"] == 938.0
    assert hr_res["result"]["pressure_atm"] == 1
    assert "Pressure" in hr_res["reply"]
    assert "1 (1.00 atm)" in hr_res["reply"]

    st_res = await tools_mod.execute_agent_tool(uid, "get_hive_status", {}, channel="whatsapp", ctx=ctx)
    assert st_res["ok"] is True
    assert st_res["result"]["weather"]["pressure_atm"] == 1
    assert st_res["result"]["weather"]["pressure_msl_hpa"] == 1013.2
    assert "pressure 1 (1.00 atm) / 1013 hPa" in st_res["reply"]


@pytest.mark.asyncio
async def test_real_iot_sensors_connect_dynamically_with_exact_pressure(monkeypatch) -> None:
    uid = "user-parity-iot"
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")

    async def _fake_sb_get(path: str, client=None) -> List[Dict[str, Any]]:
        if path.startswith("apiaries?"):
            return [{"id": "ap-1", "user_id": uid, "name": "Sensor Yard"}]
        if path.startswith("hives?"):
            return [{"id": "h-1", "user_id": uid, "hive_code": "HIVE-01", "status": "active"}]
        if path.startswith("ceba_sensor_devices?"):
            return [
                {
                    "id": "dev-1",
                    "user_id": uid,
                    "device_uid": "SENS-01",
                    "name": "ApiSense Node 1",
                    "hive_id": "h-1",
                    "hive_name": "HIVE-01",
                    "status": "online",
                }
            ]
        if path.startswith("ceba_sensor_readings?"):
            return [
                {
                    "id": "r-1",
                    "user_id": uid,
                    "device_id": "dev-1",
                    "hive_id": "h-1",
                    "hive_name": "HIVE-01",
                    "brood_temp_c": 34.8,
                    "humidity_pct": 58,
                    "weight_kg": 33.2,
                    "metrics_json": {"pressure": 1},
                    "recorded_at": "2026-12-18T14:00:00Z",
                }
            ]
        return []

    monkeypatch.setattr(wa_mod, "_sb_get_rows", _fake_sb_get)

    ctx = await wa_mod._load_user_whatsapp_context(uid)
    assert ctx["sensors_connected"] is True
    assert len(ctx["syncedDevices"]) == 1
    assert ctx["syncedDevices"][0]["pressureHpa"] == 1.0
    assert ctx["syncedDevices"][0]["pressureAtm"] == 1.0
    assert ctx["hives"][0]["has_sensors"] is True
    assert ctx["hives"][0]["latest_pressure"] == 1.0

    brief = wa_mod._build_user_daily_briefing_text(ctx, language="en", category="daily_briefing")
    assert "sensors_connected: true" in brief
    assert "Pressure 1 atm" in brief
