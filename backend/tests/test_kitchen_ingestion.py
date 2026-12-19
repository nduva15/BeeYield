"""
Black-box acceptance & integration tests for CEBA Kitchen Public Webhook &
MQTT Ingestion (R3).

Covers:
  - `docs/CEBA_KITCHEN_WEBHOOK_MQTT_SPEC.md` completeness
  - `KitchenIngestionService`: TTN v3, ChirpStack v4, flat LoRaWAN probe
    normalization (`sensors_connected=True`), crop-spray schedule normalization,
    `farm_block` multi-hive fan-out & `block:<farm_block>` fallback, and
    automatic CEBA Recipe evaluation -> `ProactiveWorker.dispatch_hive_alert`
  - `KitchenMqttIngestor`: offline `ceba/v1/{device_id}/telemetry/{soil|weather|lorawan}`
    and `ceba/v1/{device_id}/spray/schedule` handling + fail-closed rejections
  - FastAPI webhook endpoints (`/api/v1/kitchen/webhooks/telemetry` and
    `/api/v1/kitchen/webhooks/spray-schedule`) via `httpx.ASGITransport`
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from pathlib import Path
from typing import Any, Dict, List
import uuid

import httpx
from fastapi import FastAPI
import pytest

from app.repositories.ceba_recipes_repository import CebaRecipesRepository
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.ceba_recipes_engine import COOP_RECIPE_PACKS, compile_simple_recipe
from app.services.kitchen_ingestion import (
    CebaWebhookKeyResolver,
    KitchenIngestionService,
    MAX_WEBHOOK_BODY_BYTES,
)
from app.services.mqtt_ingestor import (
    KitchenMqttIngestor,
    MAX_MQTT_PAYLOAD_BYTES,
    MqttDeviceAuthError,
    MqttIngestionError,
    MqttPayloadTooLargeError,
    MqttTopicError,
)
from app.services.proactive_worker import ProactiveWorker

REPO_ROOT = Path(__file__).resolve().parents[2]
SPEC_DOC_PATH = REPO_ROOT / "docs" / "CEBA_KITCHEN_WEBHOOK_MQTT_SPEC.md"


class StubWhatsAppClient:
    def __init__(self) -> None:
        self.sent: List[Dict[str, Any]] = []

    async def send_text(self, to_wa_id: str, body: str, **kwargs: Any) -> Dict[str, Any]:
        self.sent.append({"kind": "text", "to": to_wa_id, "body": body, **kwargs})
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}

    async def send_interactive_buttons(
        self, to_wa_id: str, body_text: str, buttons: Any, **kwargs: Any
    ) -> Dict[str, Any]:
        self.sent.append(
            {
                "kind": "interactive_buttons",
                "to": to_wa_id,
                "body": body_text,
                "buttons": list(buttons),
                **kwargs,
            }
        )
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}

    async def send_utility_template(
        self,
        to_wa_id: str,
        template_name: str,
        language_code: str = "en",
        body_params: Any = (),
        quick_reply_payloads: Any = None,
    ) -> Dict[str, Any]:
        self.sent.append(
            {
                "kind": "utility_template",
                "to": to_wa_id,
                "template_name": template_name,
                "language_code": language_code,
                "body_params": list(body_params),
                "quick_reply_payloads": quick_reply_payloads,
            }
        )
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}


def _sign_body(secret: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


async def _async_val(val: Any) -> Any:
    return val


def _collect_route_paths(routes: Any, prefix: str = "") -> set[str]:
    collected: set[str] = set()
    for route in routes:
        path = getattr(route, "path", None)
        if isinstance(path, str) and path:
            collected.add(f"{prefix}{path}")
        if hasattr(route, "effective_route_contexts"):
            for ctx in route.effective_route_contexts():
                ctx_path = getattr(ctx, "path", None)
                if isinstance(ctx_path, str) and ctx_path:
                    collected.add(f"{prefix}{ctx_path}")
        elif hasattr(route, "original_router"):
            include_ctx = getattr(route, "include_context", None)
            sub_prefix = f"{prefix}{getattr(include_ctx, 'prefix', '')}"
            collected.update(_collect_route_paths(route.original_router.routes, sub_prefix))
    return collected


# ------------------------------------------------------------------------------
# 1. Specification Document Verification
# ------------------------------------------------------------------------------


def test_kitchen_webhook_mqtt_spec_doc_covers_required_contracts() -> None:
    assert SPEC_DOC_PATH.exists(), f"Missing spec doc: {SPEC_DOC_PATH}"
    text = SPEC_DOC_PATH.read_text(encoding="utf-8")

    for required_token in (
        "/api/v1/kitchen/webhooks/telemetry",
        "/api/v1/kitchen/webhooks/spray-schedule",
        "X-CEBA-Webhook-Key",
        "X-CEBA-Signature",
        "ceba/v1/{device_id}/telemetry",
        "ceba/v1/{device_id}/spray/schedule",
        "telemetry_context",
        "sensors_connected",
    ):
        assert required_token in text, f"Spec doc missing {required_token!r}"


# ------------------------------------------------------------------------------
# 2. KitchenIngestionService Normalization, Fan-Out & Automatic Recipe Dispatch
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_lorawan_normalization_and_auto_recipe_trigger() -> None:
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)  # 13:00 EAT

    await wa_repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )

    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-DRYLAND-GUARD"], "farmer_id": farmer_id}
    )
    await recipe_repo.create_recipe(
        compile_simple_recipe(
            "soil_temp_c >= 31.0",
            farmer_id=farmer_id,
            name="Hot Soil Probe",
            severity="HIGH",
            cooldown_minutes=60,
        )
    )

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    device_registry = {
        "ttn-soil-01": {
            "farmer_id": farmer_id,
            "hive_id": "hive-soil-1",
            "farm_block": "north-ridge",
            "crop": "acacia",
        },
        "cs-eui-0011223344556677": {
            "farmer_id": farmer_id,
            "hive_id": "hive-weather-2",
            "farm_block": "south-valley",
            "crop": "avocado",
            "bloom_stage": "peak",
        },
        "flat-probe-03": {
            "farmer_id": farmer_id,
            "hive_id": "hive-flat-3",
            "farm_block": "east-plot",
        },
    }
    service = KitchenIngestionService(
        recipe_repo=recipe_repo,
        proactive_worker=worker,
        device_registry=device_registry,
    )

    # 1. TTN v3 uplink triggers PACK-DRYLAND-GUARD (soil_moisture_pct < 20.0)
    ttn_payload = {
        "end_device_ids": {"device_id": "ttn-soil-01", "dev_eui": "70B3D57ED0000001"},
        "uplink_message": {
            "decoded_payload": {
                "soil_moisture_pct": 13.5,
                "soil_temp_c": 26.0,
                "soil_ec_ds_m": 1.4,
                "ambient_temp_c": 31.0,
                "humidity_pct": 38.0,
            }
        },
    }
    ttn_res = await service.ingest_telemetry_webhook(ttn_payload, now_utc=now)
    assert ttn_res.status == "ingested"
    assert ttn_res.farmer_id == farmer_id
    assert ttn_res.hive_ids == ["hive-soil-1"]
    assert ttn_res.telemetry_context["sensors_connected"] is True
    assert ttn_res.telemetry_context["soil_moisture_pct"] == pytest.approx(13.5)
    assert ttn_res.telemetry_context["soil_ec_ds_m"] == pytest.approx(1.4)
    assert ttn_res.alerts_count == 1
    assert ttn_res.alerts_triggered[0]["pack_code"] == "PACK-DRYLAND-GUARD"
    assert len(client.sent) == 1

    # 2. ChirpStack v4 uplink triggers Hot Soil Probe (soil_temp_c >= 31.0)
    cs_payload = {
        "deviceInfo": {"devEui": "cs-eui-0011223344556677", "deviceName": "cs-probe"},
        "object": {
            "soilMoisturePct": 45.0,
            "soilTempC": 33.2,
            "wind_kph": 12.0,
            "precip_mm": 0.0,
        },
    }
    cs_res = await service.ingest_telemetry_webhook(cs_payload, now_utc=now)
    assert cs_res.hive_ids == ["hive-weather-2"]
    assert cs_res.telemetry_context["sensors_connected"] is True
    assert cs_res.telemetry_context["soil_temp_c"] == pytest.approx(33.2)
    assert cs_res.alerts_count == 1
    assert len(client.sent) == 2

    # 3. Flat LoRaWAN probe normalization
    flat_payload = {
        "device_id": "flat-probe-03",
        "soil_moisture_pct": 52.0,
        "soil_temp_c": 22.0,
        "ambient_temp_c": 25.0,
        "humidity_pct": 60.0,
        "wind_kph": 8.0,
        "precip_mm": 2.5,
        "solar_irradiance_wm2": 640.0,
        "ndvi": 0.62,
        "valve_open": True,
    }
    flat_res = await service.ingest_telemetry_webhook(flat_payload, now_utc=now)
    assert flat_res.telemetry_context["sensors_connected"] is True
    assert flat_res.telemetry_context["precip_mm"] == pytest.approx(2.5)
    assert flat_res.telemetry_context["solar_irradiance_wm2"] == pytest.approx(640.0)
    assert flat_res.telemetry_context["valve_open"] is True
    assert flat_res.alerts_count == 0


@pytest.mark.asyncio
async def test_spray_schedule_farm_block_fanout_and_fallback() -> None:
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)

    await wa_repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )
    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-AVOCADO-BLOOM"], "farmer_id": farmer_id}
    )

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    service = KitchenIngestionService(
        recipe_repo=recipe_repo,
        proactive_worker=worker,
        device_registry={
            "sprayer-block-a": {
                "farmer_id": farmer_id,
                "farm_block": "avocado-block-a",
                "hive_ids": ["hive-avo-1", "hive-avo-2"],
                "crop": "avocado",
                "bloom_stage": "peak",
            },
            "sprayer-block-b": {
                "farmer_id": farmer_id,
                "farm_block": "avocado-block-b",
                "crop": "avocado",
                "bloom_stage": "peak",
            },
        },
    )

    # Multi-hive fan-out for block A
    spray_a = {
        "device_id": "sprayer-block-a",
        "crop": "avocado",
        "farm_block": "avocado-block-a",
        "bloom_stage": "peak",
        "chemical_name": "Lambda-cyhalothrin",
        "hazard_tier": "bee_toxic",
        "spray_window_active": True,
        "reentry_hours": 48.0,
    }
    res_a = await service.ingest_spray_schedule(spray_a, now_utc=now)
    assert res_a.hive_ids == ["hive-avo-1", "hive-avo-2"]
    assert res_a.telemetry_context["sensors_connected"] is True
    assert res_a.telemetry_context["spray_window_active"] is True
    assert res_a.telemetry_context["spray_hazard_tier"] == "bee_toxic"
    assert res_a.alerts_count == 2
    assert len(client.sent) == 2

    # Fallback to block:<farm_block> when device_binding has no hive_ids
    spray_b = {
        "device_id": "sprayer-block-b",
        "crop": "avocado",
        "farm_block": "avocado-block-b",
        "bloom_stage": "peak",
        "chemical_name": "Copper Oxychloride",
        "hazard_tier": "moderate",
        "spray_window_active": True,
        "reentry_hours": 12.0,
    }
    res_b = await service.ingest_spray_schedule(spray_b, now_utc=now)
    assert res_b.hive_ids == ["block:avocado-block-b"]
    assert res_b.alerts_count == 1
    assert len(client.sent) == 3


# ------------------------------------------------------------------------------
# 3. KitchenMqttIngestor (Completely Offline, No Broker)
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_mqtt_ingestor_happy_paths_and_fail_closed_rejections() -> None:
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)

    await wa_repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )
    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-DRYLAND-GUARD"], "farmer_id": farmer_id}
    )
    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-AVOCADO-BLOOM"], "farmer_id": farmer_id}
    )

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    service = KitchenIngestionService(
        recipe_repo=recipe_repo,
        proactive_worker=worker,
        device_registry={
            "dev-soil-01": {
                "farmer_id": farmer_id,
                "hive_id": "hive-mqtt-1",
                "farm_block": "dry-block",
            },
            "dev-weather-01": {
                "farmer_id": farmer_id,
                "hive_id": "hive-mqtt-2",
                "crop": "avocado",
                "bloom_stage": "peak",
            },
            "dev-lora-01": {
                "farmer_id": farmer_id,
                "hive_id": "hive-mqtt-3",
            },
            "dev-spray-01": {
                "farmer_id": farmer_id,
                "hive_ids": ["hive-mqtt-spray-a", "hive-mqtt-spray-b"],
                "farm_block": "orchard-1",
                "crop": "avocado",
                "bloom_stage": "peak",
            },
        },
    )
    ingestor = KitchenMqttIngestor(service)

    # Valid telemetry/{soil|weather|lorawan}
    r_soil = await ingestor.handle_message(
        "ceba/v1/dev-soil-01/telemetry/soil",
        json.dumps({"device_id": "dev-soil-01", "soil_moisture_pct": 11.0}).encode("utf-8"),
        now_utc=now,
    )
    assert r_soil.source == "mqtt"
    assert r_soil.alerts_count == 1

    r_weather = await ingestor.handle_message(
        "ceba/v1/dev-weather-01/telemetry/weather",
        json.dumps({"wind_kph": 29.0, "ambient_temp_c": 34.0}).encode("utf-8"),
        now_utc=now,
    )
    assert r_weather.alerts_count == 1

    r_lora = await ingestor.handle_message(
        "ceba/v1/dev-lora-01/telemetry/lorawan",
        json.dumps({"ndvi": 0.24}).encode("utf-8"),
        now_utc=now,
    )
    assert r_lora.alerts_count == 1

    # Valid spray/schedule
    r_spray = await ingestor.handle_message(
        "ceba/v1/dev-spray-01/spray/schedule",
        json.dumps(
            {
                "crop": "avocado",
                "chemical_name": "Abamectin",
                "hazard_tier": "bee_toxic",
                "spray_window_active": True,
                "reentry_hours": 24,
            }
        ).encode("utf-8"),
        now_utc=now,
    )
    assert r_spray.hive_ids == ["hive-mqtt-spray-a", "hive-mqtt-spray-b"]
    assert r_spray.alerts_count == 2
    assert len(client.sent) == 5

    # Fail-closed rejections:
    # 1. Unknown device
    with pytest.raises(MqttDeviceAuthError):
        await ingestor.handle_message(
            "ceba/v1/unknown-dev/telemetry/soil",
            b'{"soil_moisture_pct": 10}',
        )

    # 2. Topic vs payload device_id mismatch
    with pytest.raises(MqttDeviceAuthError):
        await ingestor.handle_message(
            "ceba/v1/dev-soil-01/telemetry/soil",
            b'{"device_id": "dev-other-99", "soil_moisture_pct": 10}',
        )

    # 3. Bad / wildcard / unsupported topics
    for bad_topic in (
        "ceba/v2/dev-soil-01/telemetry/soil",
        "ceba/v1/+/telemetry/soil",
        "ceba/v1/dev-soil-01/telemetry/unknown_kind",
        "ceba/v1/dev-soil-01/other",
    ):
        with pytest.raises(MqttTopicError):
            await ingestor.handle_message(bad_topic, b"{}")

    # 4. Oversized > 64 KB payload
    oversized = b'{"note":"' + (b"x" * (MAX_MQTT_PAYLOAD_BYTES + 100)) + b'"}'
    with pytest.raises(MqttPayloadTooLargeError):
        await ingestor.handle_message("ceba/v1/dev-soil-01/telemetry/soil", oversized)

    # 5. Invalid JSON or non-dict JSON
    with pytest.raises(MqttIngestionError):
        await ingestor.handle_message("ceba/v1/dev-soil-01/telemetry/soil", b"{not-json")
    with pytest.raises(MqttIngestionError):
        await ingestor.handle_message("ceba/v1/dev-soil-01/telemetry/soil", b"[1, 2, 3]")


# ------------------------------------------------------------------------------
# 4. FastAPI Webhook Endpoint Tests (`httpx.ASGITransport`)
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_kitchen_webhook_endpoints_auth_bounds_tenant_binding_and_e2e(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.main as backend_main
    from app.api.api_v1.endpoints import kitchen_webhook as kw_mod

    paths = _collect_route_paths(backend_main.app.routes)
    assert "/api/v1/kitchen/webhooks/telemetry" in paths
    assert "/api/v1/kitchen/webhooks/spray-schedule" in paths

    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient()
    victim_id = str(uuid.uuid4())
    attacker_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)

    await wa_repo.upsert_session(
        wa_id="254700000111",
        farmer_id=victim_id,
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )
    await wa_repo.upsert_session(
        wa_id="254799999888",
        farmer_id=attacker_id,
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )

    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-DRYLAND-GUARD"], "farmer_id": victim_id}
    )
    await recipe_repo.create_recipe(
        {**COOP_RECIPE_PACKS["PACK-AVOCADO-BLOOM"], "farmer_id": victim_id}
    )

    key_resolver = CebaWebhookKeyResolver()
    victim_key = "ceba_wh_victim_valid_key_001"
    revoked_key = "ceba_wh_revoked_key_002"
    key_resolver.register_key(victim_key, user_id=victim_id, farmer_id=victim_id, role="field_officer")
    key_resolver.register_key(revoked_key, user_id=victim_id, farmer_id=victim_id, role="field_officer", revoked=True)

    signing_secret = "kitchen-test-hmac-secret-123"
    monkeypatch.setenv("CEBA_KITCHEN_SIGNING_SECRET", signing_secret)

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda hid: _async_val(
            victim_id if hid.startswith("hive-vic") or hid.startswith("block:vic") else attacker_id
        ),
    )
    service = KitchenIngestionService(
        recipe_repo=recipe_repo,
        proactive_worker=worker,
        webhook_key_resolver=key_resolver,
        device_registry={
            "dev-vic-soil": {
                "farmer_id": victim_id,
                "hive_id": "hive-vic-1",
                "farm_block": "vic-dry-block",
            },
            "dev-vic-hmac": {
                "farmer_id": victim_id,
                "hive_id": "hive-vic-2",
                "farm_block": "vic-dry-block",
            },
            "dev-vic-spray": {
                "farmer_id": victim_id,
                "hive_ids": ["hive-vic-avo-1"],
                "farm_block": "vic-avo-block",
                "crop": "avocado",
                "bloom_stage": "peak",
            },
        },
    )

    # Wire service via all supported injection hooks
    prev_state = getattr(backend_main.app.state, "kitchen_ingestion_service", None)
    backend_main.app.state.kitchen_ingestion_service = service
    set_deps_fn = getattr(kw_mod, "set_kitchen_webhook_deps", None)
    if callable(set_deps_fn):
        set_deps_fn(ingestion_service=service)
    get_svc_dep = getattr(kw_mod, "get_kitchen_ingestion_service", None)
    if callable(get_svc_dep):
        backend_main.app.dependency_overrides[get_svc_dep] = lambda: service

    try:
        transport = httpx.ASGITransport(app=backend_main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
            # 1. Fail-closed 401 on missing / bad / revoked keys & bad HMAC
            r_no_auth = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                json={"device_id": "dev-vic-soil", "soil_moisture_pct": 12.0},
            )
            assert r_no_auth.status_code == 401

            r_bad_key = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": "ceba_wh_wrong"},
                json={"device_id": "dev-vic-soil", "soil_moisture_pct": 12.0},
            )
            assert r_bad_key.status_code == 401

            r_revoked = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": revoked_key},
                json={"device_id": "dev-vic-soil", "soil_moisture_pct": 12.0},
            )
            assert r_revoked.status_code == 401

            raw_hmac_bad = json.dumps({"device_id": "dev-vic-hmac", "soil_moisture_pct": 12.0}).encode("utf-8")
            r_bad_sig = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Signature": "sha256=deadbeef", "Content-Type": "application/json"},
                content=raw_hmac_bad,
            )
            assert r_bad_sig.status_code == 401

            # 2. Spray-schedule without auth -> 401
            r_spray_no_auth = await http.post(
                "/api/v1/kitchen/webhooks/spray-schedule",
                json={
                    "device_id": "dev-vic-spray",
                    "crop": "avocado",
                    "farm_block": "vic-avo-block",
                    "chemical_name": "Imidacloprid",
                    "hazard_tier": "bee_toxic",
                },
            )
            assert r_spray_no_auth.status_code == 401

            # 3. Oversized > 256 KB body -> 413
            huge_body = b'{"device_id":"dev-vic-soil","pad":"' + (b"a" * (MAX_WEBHOOK_BODY_BYTES + 100)) + b'"}'
            r_413 = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": victim_key, "Content-Type": "application/json"},
                content=huge_body,
            )
            assert r_413.status_code == 413

            # 4. Tenant binding: spoofed farmer_id in JSON body is ignored
            r_spoof_body = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": victim_key},
                json={
                    "device_id": "dev-vic-soil",
                    "farmer_id": attacker_id,
                    "user_id": attacker_id,
                    "soil_moisture_pct": 12.0,
                },
            )
            assert r_spoof_body.status_code in (200, 202)
            body_spoof = r_spoof_body.json()
            assert body_spoof["farmer_id"] == victim_id
            assert body_spoof["alerts_count"] == 1
            assert client.sent[-1]["to"] == "254700000111"
            assert all(m["to"] != "254799999888" for m in client.sent)

            # 5. Valid HMAC signature + bound device_id -> 200/202 and alert dispatch
            hmac_bytes = json.dumps(
                {"device_id": "dev-vic-hmac", "soil_moisture_pct": 11.5}
            ).encode("utf-8")
            r_hmac_ok = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={
                    "X-CEBA-Signature": _sign_body(signing_secret, hmac_bytes),
                    "Content-Type": "application/json",
                },
                content=hmac_bytes,
            )
            assert r_hmac_ok.status_code in (200, 202)
            assert r_hmac_ok.json()["farmer_id"] == victim_id
            assert r_hmac_ok.json()["alerts_count"] == 1

            # 6. End-to-end spray-schedule -> 200/202 and PACK-AVOCADO-BLOOM dispatch
            r_spray_ok = await http.post(
                "/api/v1/kitchen/webhooks/spray-schedule",
                headers={"X-CEBA-Webhook-Key": victim_key},
                json={
                    "device_id": "dev-vic-spray",
                    "crop": "avocado",
                    "farm_block": "vic-avo-block",
                    "bloom_stage": "peak",
                    "chemical_name": "Lambda-cyhalothrin",
                    "hazard_tier": "bee_toxic",
                    "spray_window_active": True,
                    "reentry_hours": 48,
                },
            )
            assert r_spray_ok.status_code in (200, 202)
            spray_json = r_spray_ok.json()
            assert spray_json["farmer_id"] == victim_id
            assert spray_json["alerts_count"] == 1
            if spray_json.get("dispatch_results"):
                assert spray_json["dispatch_results"][0]["status"] in (
                    "dispatched",
                    "deferred_quiet_hours",
                )
            if client.sent:
                assert all(m["to"] == "254700000111" for m in client.sent)
    finally:
        backend_main.app.state.kitchen_ingestion_service = prev_state
        if callable(set_deps_fn):
            set_deps_fn(ingestion_service=None)
        if callable(get_svc_dep):
            backend_main.app.dependency_overrides.pop(get_svc_dep, None)


@pytest.mark.asyncio
async def test_kitchen_webhook_422_serialization_and_strict_json_constants() -> None:
    from app.api.api_v1.endpoints import kitchen_webhook as kw_mod

    farmer_id = str(uuid.uuid4())
    key_resolver = CebaWebhookKeyResolver()
    valid_key = "ceba_wh_validation_422_key"
    key_resolver.register_key(valid_key, user_id=farmer_id, farmer_id=farmer_id, role="field_officer")

    service = KitchenIngestionService(
        recipe_repo=CebaRecipesRepository(in_memory=True),
        webhook_key_resolver=key_resolver,
        device_registry={"dev-422": {"farmer_id": farmer_id, "hive_id": "hive-422"}},
    )

    test_app = FastAPI()
    test_app.include_router(kw_mod.router, prefix="/api/v1")
    test_app.state.kitchen_ingestion_service = service

    transport = httpx.ASGITransport(app=test_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        # 1. Raw JSON NaN / Infinity / -Infinity -> clean 422 (never 500)
        for bad_const in ("NaN", "Infinity", "-Infinity"):
            raw = f'{{"device_id": "dev-422", "soil_moisture_pct": {bad_const}}}'.encode("utf-8")
            resp = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": valid_key, "Content-Type": "application/json"},
                content=raw,
            )
            assert resp.status_code == 422
            assert isinstance(resp.json().get("detail"), (str, list))

        # 2. Invalid typed / custom ValueError validators on /telemetry -> clean 422 JSON
        invalid_telemetry_bodies: List[Dict[str, Any]] = [
            {"device_id": "dev-422", "soil_moisture_pct": "not-a-number"},
            {"device_id": "dev-422", "soil_moisture_pct": 150.0},
            {"device_id": "dev-422", "uplink_message": {"decoded_payload": ["not", "a", "dict"]}},
            {"device_id": "dev-422", "objectJSON": "{invalid-json"},
        ]
        for body in invalid_telemetry_bodies:
            resp = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": valid_key},
                json=body,
            )
            assert resp.status_code == 422
            assert isinstance(resp.json().get("detail"), (str, list))

        # 3. Custom ValueError validator on /spray-schedule (blank crop) -> clean 422 JSON
        resp_spray = await http.post(
            "/api/v1/kitchen/webhooks/spray-schedule",
            headers={"X-CEBA-Webhook-Key": valid_key},
            json={
                "device_id": "dev-422",
                "crop": "   ",
                "chemical_name": "Copper",
                "hazard_tier": "low",
            },
        )
        assert resp_spray.status_code == 422
        assert isinstance(resp_spray.json().get("detail"), (str, list))


@pytest.mark.asyncio
async def test_kitchen_webhook_get_service_caches_rate_limiter_across_requests() -> None:
    from app.api.api_v1.endpoints import kitchen_webhook as kw_mod

    farmer_id = str(uuid.uuid4())
    key_resolver = CebaWebhookKeyResolver()
    valid_key = "ceba_wh_ratelimit_persist_key"
    key_resolver.register_key(valid_key, user_id=farmer_id, farmer_id=farmer_id, role="field_officer")

    test_app = FastAPI()
    test_app.include_router(kw_mod.router, prefix="/api/v1")
    # Intentionally set individual app.state dependencies WITHOUT kitchen_ingestion_service
    test_app.state.ceba_recipes_repo = CebaRecipesRepository(in_memory=True)
    test_app.state.kitchen_webhook_key_resolver = key_resolver
    test_app.state.kitchen_device_registry = {
        "dev-rl-1": {"farmer_id": farmer_id, "hive_id": "hive-rl-1"}
    }

    transport = httpx.ASGITransport(app=test_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        for _ in range(120):
            r_ok = await http.post(
                "/api/v1/kitchen/webhooks/telemetry",
                headers={"X-CEBA-Webhook-Key": valid_key},
                json={"device_id": "dev-rl-1", "soil_moisture_pct": 35.0},
            )
            assert r_ok.status_code in (200, 202)

        r_429 = await http.post(
            "/api/v1/kitchen/webhooks/telemetry",
            headers={"X-CEBA-Webhook-Key": valid_key},
            json={"device_id": "dev-rl-1", "soil_moisture_pct": 35.0},
        )
        assert r_429.status_code == 429
