"""
End-to-end & unit acceptance tests for CEBA Kitchen Gateway, Async MQTT Bridge,
CloudNativePG Schema, RabbitMQ Context Merger, Kitchen Recipe Packs, and APISIX Route.

Runs completely offline using in-memory repositories and injectable RabbitMQ/WhatsApp
test doubles.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Tuple
import uuid

import httpx
import pytest
import yaml

from app.db.models.ceba_kitchen import (
    KitchenApiKey,
    KitchenCropSpraySchedule,
    KitchenDevice,
    KitchenExternalState,
)
from app.kitchen.consumer import handle_kitchen_event
from app.kitchen.mqtt_bridge import (
    _worker_loop,
    parse_mqtt_topic,
    process_mqtt_message,
)
from app.kitchen.webhooks import MAX_KITCHEN_BODY_BYTES, apply_field_map
from app.repositories.ceba_kitchen_repository import CebaKitchenRepository
from app.repositories.ceba_recipes_repository import CebaRecipesRepository
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.ceba_recipes_engine import (
    ALLOWED_VARIABLES,
    COOP_RECIPE_PACKS,
    KITCHEN_EXTERNAL_VARIABLES,
    KITCHEN_RECIPE_PACKS,
    evaluate_recipe_ast,
    validate_recipe_ast,
)
from app.services.proactive_worker import ProactiveWorker
from app.services.rabbitmq_consumer import QUEUE_BINDINGS, ROLE_QUEUES, RabbitMQConsumer

REPO_ROOT = Path(__file__).resolve().parents[2]
SQL_SCHEMA_PATH = REPO_ROOT / "sql" / "ceba_kitchen.sql"
MIGRATION_008_PATH = REPO_ROOT / "backend" / "migrations" / "008_ceba_kitchen_cnpg.sql"
APISIX_KITCHEN_ROUTE_PATH = REPO_ROOT / "k8s" / "03-apisix-kitchen-route.yaml"


class RecordingPublisher:
    def __init__(self) -> None:
        self.events: List[Tuple[str, Dict[str, Any]]] = []

    async def publish(
        self,
        routing_key: str,
        payload: Dict[str, Any],
        *,
        persistent: bool = True,
        message_id: str | None = None,
    ) -> bool:
        self.events.append((routing_key, dict(payload)))
        return True


class RecordingExchange:
    def __init__(self) -> None:
        self.published: List[Tuple[str, Dict[str, Any]]] = []

    async def publish(self, message: Any, *, routing_key: str) -> None:
        raw = message.body if hasattr(message, "body") else message["body"]
        self.published.append((routing_key, json.loads(raw.decode("utf-8"))))


class StubWhatsAppClient:
    def __init__(self) -> None:
        self.sent: List[Dict[str, Any]] = []

    async def send_interactive_buttons(
        self, to_wa_id: str, body_text: str, buttons: Any, **kwargs: Any
    ) -> Dict[str, Any]:
        self.sent.append(
            {
                "kind": "interactive_buttons",
                "to": to_wa_id,
                "body": body_text,
                "buttons": list(buttons),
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


def _sign_hmac(secret: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


async def _async_val(val: Any) -> Any:
    return val


# ------------------------------------------------------------------------------
# 1. CloudNativePG Schema & SQLAlchemy ORM Contract
# ------------------------------------------------------------------------------


def test_kitchen_sql_schema_and_orm_alignment() -> None:
    for path in (SQL_SCHEMA_PATH, MIGRATION_008_PATH):
        assert path.exists(), f"Missing SQL file: {path}"
        sql = path.read_text(encoding="utf-8")
        sql_no_comments = re.sub(r"/\*.*?\*/", "", sql, flags=re.DOTALL)
        sql_no_comments = re.sub(r"--[^\r\n]*", "", sql_no_comments)
        low = sql_no_comments.lower()

        assert "auth.users" not in low
        assert "private." not in low
        assert sql_no_comments.count("(") == sql_no_comments.count(")")

        for table in (
            "kitchen_api_keys",
            "kitchen_devices",
            "kitchen_external_state",
            "kitchen_crop_spray_schedules",
        ):
            assert re.search(
                rf"create\s+table\s+(?:if\s+not\s+exists\s+)?{table}\b", low
            ), f"Missing table {table} in {path}"

    assert KitchenApiKey.__tablename__ == "kitchen_api_keys"
    assert KitchenDevice.__tablename__ == "kitchen_devices"
    assert KitchenExternalState.__tablename__ == "kitchen_external_state"
    assert KitchenCropSpraySchedule.__tablename__ == "kitchen_crop_spray_schedules"

    assert {
        "key_id",
        "owner_farmer_id",
        "label",
        "key_hash_sha256",
        "hmac_secret",
        "allowed_scopes",
        "enabled",
        "created_at",
    } <= set(KitchenApiKey.__table__.columns.keys())
    assert {
        "device_id",
        "owner_farmer_id",
        "device_type",
        "protocol",
        "block_id",
        "hive_id",
        "field_map_json",
        "last_seen_at",
        "created_at",
    } <= set(KitchenDevice.__table__.columns.keys())
    assert {
        "owner_farmer_id",
        "block_id",
        "hive_id",
        "namespace",
        "metrics_json",
        "updated_at",
    } <= set(KitchenExternalState.__table__.columns.keys())
    assert {
        "spray_id",
        "owner_farmer_id",
        "block_id",
        "chemical_name",
        "bee_toxicity",
        "starts_at_utc",
        "ends_at_utc",
        "reentry_hours",
        "status",
        "created_at",
    } <= set(KitchenCropSpraySchedule.__table__.columns.keys())


# ------------------------------------------------------------------------------
# 2. Kitchen Variables, Recipe Packs & Field Map
# ------------------------------------------------------------------------------


def test_kitchen_variables_and_recipe_packs_evaluate_dotted_and_nested_contexts() -> None:
    assert KITCHEN_EXTERNAL_VARIABLES <= ALLOWED_VARIABLES
    assert {"PACK-SPRAY-BEE-SHIELD", "PACK-NECTAR-DROUGHT-WATCH"} <= set(
        KITCHEN_RECIPE_PACKS.keys()
    )
    assert {"PACK-SPRAY-BEE-SHIELD", "PACK-NECTAR-DROUGHT-WATCH"} <= set(
        COOP_RECIPE_PACKS.keys()
    )

    spray_pack = KITCHEN_RECIPE_PACKS["PACK-SPRAY-BEE-SHIELD"]
    drought_pack = KITCHEN_RECIPE_PACKS["PACK-NECTAR-DROUGHT-WATCH"]
    assert validate_recipe_ast(spray_pack["rule_ast"]) == (True, None)
    assert validate_recipe_ast(drought_pack["rule_ast"]) == (True, None)

    # Nested dict evaluation
    assert (
        evaluate_recipe_ast(
            spray_pack["rule_ast"],
            {"spray": {"toxicity_class": "HIGH_CONTACT", "active": False, "hours_until_start": 6.0}},
        )
        is True
    )
    # Flat dotted key evaluation
    assert (
        evaluate_recipe_ast(
            spray_pack["rule_ast"],
            {"spray.toxicity_class": "MODERATE", "spray.active": True, "spray.hours_until_start": 24.0},
        )
        is True
    )
    # Low toxicity does not trigger
    assert (
        evaluate_recipe_ast(
            spray_pack["rule_ast"],
            {"spray.toxicity_class": "LOW", "spray.active": True, "spray.hours_until_start": 0.0},
        )
        is False
    )

    # PACK-NECTAR-DROUGHT-WATCH
    assert (
        evaluate_recipe_ast(
            drought_pack["rule_ast"],
            {"soil": {"moisture_pct": 12.5}, "weight_7d_wcraw_delta_kg": -0.75},
        )
        is True
    )
    assert (
        evaluate_recipe_ast(
            drought_pack["rule_ast"],
            {"soil.moisture_pct": 22.0, "weight_7d_wcraw_delta_kg": -0.75},
        )
        is False
    )

    # apply_field_map preserves zero/false and skips None
    mapped = apply_field_map(
        {"water_SOIL": 12.4, "temp_SOIL": 0.0, "rain": False, "ignored": None, "extra": 3},
        {"water_SOIL": "moisture_pct", "temp_SOIL": "temp_c"},
    )
    assert mapped == {"moisture_pct": 12.4, "temp_c": 0.0, "rain": False, "extra": 3}


# ------------------------------------------------------------------------------
# 3. FastAPI Gateway Endpoints (/v1/kitchen/ingest/* & /v1/kitchen/events/crop-spray)
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_v1_kitchen_webhooks_chirpstack_ttn_generic_and_spray_e2e() -> None:
    import app.main as backend_main

    kitchen_db = CebaKitchenRepository(in_memory=True)
    publisher = RecordingPublisher()
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    wa_client = StubWhatsAppClient()

    farmer_a = str(uuid.uuid4())
    farmer_b = str(uuid.uuid4())
    now = datetime.now(timezone.utc)

    raw_key_a = "kit_live_kibwezi_estate_001"
    hmac_secret_a = "kibwezi-hmac-secret-999"
    raw_key_b = "kit_live_other_estate_002"
    raw_key_disabled = "kit_live_disabled_003"
    raw_key_telemetry_only = "kit_live_telem_only_004"

    await kitchen_db.create_kitchen_api_key(
        owner_farmer_id=farmer_a,
        label="Kibwezi Estate ChirpStack",
        raw_api_key=raw_key_a,
        hmac_secret=hmac_secret_a,
        allowed_scopes=["ingest:telemetry", "events:spray"],
    )
    await kitchen_db.create_kitchen_api_key(
        owner_farmer_id=farmer_b,
        label="Other Estate",
        raw_api_key=raw_key_b,
        hmac_secret="other-secret",
        allowed_scopes=["ingest:telemetry", "events:spray"],
    )
    await kitchen_db.create_kitchen_api_key(
        owner_farmer_id=farmer_a,
        label="Disabled Key",
        raw_api_key=raw_key_disabled,
        hmac_secret="disabled-secret",
        allowed_scopes=["ingest:telemetry"],
        enabled=False,
    )
    await kitchen_db.create_kitchen_api_key(
        owner_farmer_id=farmer_a,
        label="Telemetry Only Key",
        raw_api_key=raw_key_telemetry_only,
        hmac_secret=hmac_secret_a,
        allowed_scopes=["ingest:telemetry"],
    )

    await kitchen_db.register_kitchen_device(
        device_id="A84041000181C201",
        owner_farmer_id=farmer_a,
        device_type="soil_probe",
        protocol="chirpstack_v4",
        block_id="BLOCK-AVOCADO-A",
        field_map_json={"water_SOIL": "moisture_pct", "temp_SOIL": "temp_c"},
    )
    await kitchen_db.register_kitchen_device(
        device_id="70B3D57ED0051234",
        owner_farmer_id=farmer_a,
        device_type="weather_station",
        protocol="ttn_v3",
        block_id="BLOCK-AVOCADO-A",
        field_map_json={"wind": "wind_kph", "rain24": "rain_mm_24h"},
    )
    await kitchen_db.register_kitchen_device(
        device_id="SCALE-HIVE-01",
        owner_farmer_id=farmer_a,
        device_type="hive_scale",
        protocol="http",
        block_id="BLOCK-AVOCADO-A",
        hive_id="HIVE-AVO-01",
    )
    await kitchen_db.register_block_hives(farmer_a, "BLOCK-AVOCADO-A", ["HIVE-AVO-01", "HIVE-AVO-02"])
    await kitchen_db.set_hive_base_context(
        farmer_a, "HIVE-AVO-01", {"weight_7d_wcraw_delta_kg": -0.75}
    )

    await wa_repo.upsert_session(
        wa_id="254712340001",
        farmer_id=farmer_a,
        preferred_language="en",
        verified=True,
        last_inbound_at=now - timedelta(hours=30),  # Closed 24h window -> Utility template!
    )
    await recipe_repo.create_recipe(
        {**KITCHEN_RECIPE_PACKS["PACK-SPRAY-BEE-SHIELD"], "farmer_id": farmer_a}
    )
    await recipe_repo.create_recipe(
        {**KITCHEN_RECIPE_PACKS["PACK-NECTAR-DROUGHT-WATCH"], "farmer_id": farmer_a}
    )

    prev_kdb = getattr(backend_main.app.state, "kitchen_db", None)
    prev_kpub = getattr(backend_main.app.state, "kitchen_publisher", None)
    backend_main.app.state.kitchen_db = kitchen_db
    backend_main.app.state.kitchen_publisher = publisher

    try:
        transport = httpx.ASGITransport(app=backend_main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
            # 1. Auth failures
            r_bad_key = await http.post(
                "/v1/kitchen/ingest/generic",
                headers={"X-Kitchen-API-Key": "wrong-key"},
                json={"device_id": "SCALE-HIVE-01", "metrics": {"weight_kg": 18.2}},
            )
            assert r_bad_key.status_code == 401

            r_disabled = await http.post(
                "/v1/kitchen/ingest/generic",
                headers={"X-Kitchen-API-Key": raw_key_disabled},
                json={"device_id": "SCALE-HIVE-01", "metrics": {"weight_kg": 18.2}},
            )
            assert r_disabled.status_code == 401

            # 2. Cross-tenant isolation (Farmer B cannot access Farmer A's DevEUI)
            r_xtenant = await http.post(
                "/v1/kitchen/ingest/chirpstack?event=up",
                headers={"X-Kitchen-API-Key": raw_key_b},
                json={
                    "deviceInfo": {"devEui": "a84041000181c201"},
                    "object": {"water_SOIL": 11.2},
                },
            )
            assert r_xtenant.status_code == 404

            # 3. Oversized > 128 KB body -> 413
            oversized = b'{"device_id":"SCALE-HIVE-01","metrics":{"note":"' + (
                b"x" * (MAX_KITCHEN_BODY_BYTES + 100)
            ) + b'"}}'
            r_413 = await http.post(
                "/v1/kitchen/ingest/generic",
                headers={"X-Kitchen-API-Key": raw_key_a, "Content-Type": "application/json"},
                content=oversized,
            )
            assert r_413.status_code == 413

            # 4. ChirpStack join event ignored
            r_join = await http.post(
                "/v1/kitchen/ingest/chirpstack?event=join",
                headers={"X-Kitchen-API-Key": raw_key_a},
                json={"deviceInfo": {"devEui": "a84041000181c201"}},
            )
            assert r_join.status_code == 200
            assert r_join.json()["status"] == "ignored"

            # 5. ChirpStack v4 uplink applies field_map_json and queues kitchen.telemetry.soil
            r_cs = await http.post(
                "/v1/kitchen/ingest/chirpstack?event=up",
                headers={"X-Kitchen-API-Key": raw_key_a},
                json={
                    "time": now.isoformat().replace("+00:00", "Z"),
                    "deviceInfo": {"devEui": "a84041000181c201"},
                    "object": {"water_SOIL": 12.2, "temp_SOIL": 27.5},
                },
            )
            assert r_cs.status_code == 200
            assert r_cs.json()["status"] == "accepted"
            assert set(r_cs.json()["mapped_keys"]) == {"moisture_pct", "temp_c"}
            assert publisher.events[-1][0] == "kitchen.telemetry.soil"
            soil_event = publisher.events[-1][1]
            assert soil_event["metrics"] == {"moisture_pct": 12.2, "temp_c": 27.5}

            # 6. TTN v3 uplink safely handles empty/zero decoded_payload fields
            r_ttn = await http.post(
                "/v1/kitchen/ingest/ttn",
                headers={"X-Kitchen-API-Key": raw_key_a},
                json={
                    "end_device_ids": {"dev_eui": "70b3d57ed0051234"},
                    "uplink_message": {
                        "received_at": now.isoformat().replace("+00:00", "Z"),
                        "decoded_payload": {"wind": 18.5, "rain24": 0.0},
                    },
                },
            )
            assert r_ttn.status_code == 200
            assert publisher.events[-1][0] == "kitchen.telemetry.weather"
            assert publisher.events[-1][1]["metrics"] == {"wind_kph": 18.5, "rain_mm_24h": 0.0}

            # 7. Generic HTTP hive_scale uplink
            r_gen = await http.post(
                "/v1/kitchen/ingest/generic",
                headers={"X-Kitchen-API-Key": raw_key_a},
                json={"device_id": "scale-hive-01", "metrics": {"weight_kg": 19.4}},
            )
            assert r_gen.status_code == 200
            assert publisher.events[-1][0] == "kitchen.telemetry.hive_external"

            # 8. Crop-Spray: requires events:spray scope AND valid X-CEBA-Signature-256
            spray_payload = {
                "block_id": "BLOCK-AVOCADO-A",
                "chemical_name": "Lambda-cyhalothrin",
                "bee_toxicity": "HIGH_CONTACT",
                "starts_at_utc": (now + timedelta(hours=4)).isoformat().replace("+00:00", "Z"),
                "ends_at_utc": (now + timedelta(hours=8)).isoformat().replace("+00:00", "Z"),
                "reentry_hours": 24,
                "status": "SCHEDULED",
            }
            spray_bytes = json.dumps(spray_payload).encode("utf-8")

            r_no_sig = await http.post(
                "/v1/kitchen/events/crop-spray",
                headers={"X-Kitchen-API-Key": raw_key_a, "Content-Type": "application/json"},
                content=spray_bytes,
            )
            assert r_no_sig.status_code == 401

            r_bad_sig = await http.post(
                "/v1/kitchen/events/crop-spray",
                headers={
                    "X-Kitchen-API-Key": raw_key_a,
                    "X-CEBA-Signature-256": "sha256=deadbeef",
                    "Content-Type": "application/json",
                },
                content=spray_bytes,
            )
            assert r_bad_sig.status_code == 401

            r_no_scope = await http.post(
                "/v1/kitchen/events/crop-spray",
                headers={
                    "X-Kitchen-API-Key": raw_key_telemetry_only,
                    "X-CEBA-Signature-256": _sign_hmac(hmac_secret_a, spray_bytes),
                    "Content-Type": "application/json",
                },
                content=spray_bytes,
            )
            assert r_no_scope.status_code == 403

            # Valid HMAC-signed crop-spray webhook!
            r_spray = await http.post(
                "/v1/kitchen/events/crop-spray",
                headers={
                    "X-Kitchen-API-Key": raw_key_a,
                    "X-CEBA-Signature-256": _sign_hmac(hmac_secret_a, spray_bytes),
                    "Content-Type": "application/json",
                },
                content=spray_bytes,
            )
            assert r_spray.status_code == 200
            spray_resp = r_spray.json()
            assert spray_resp["status"] == "accepted"
            assert spray_resp["spray_id"].startswith("SPR_") or spray_resp["spray_id"].startswith("spr_")
            assert 0.0 <= spray_resp["hours_until_start"] <= 5.0
            assert publisher.events[-1][0] == "kitchen.events.crop_spray"
            spray_event = publisher.events[-1][1]
    finally:
        backend_main.app.state.kitchen_db = prev_kdb
        backend_main.app.state.kitchen_publisher = prev_kpub

    # 9. Feed published RabbitMQ events through RabbitMQConsumer -> handle_kitchen_event
    #    Verify soil drought fires on HIVE-AVO-01 AND spray alert fans out to BOTH hives!
    worker = ProactiveWorker(
        repo=wa_repo,
        client=wa_client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_a),
    )
    consumer = RabbitMQConsumer(
        repo=wa_repo,
        client=wa_client,
        proactive_worker=worker,
        kitchen_db=kitchen_db,
        recipe_repo=recipe_repo,
        role="kitchen",
    )
    assert "kitchen.events" in QUEUE_BINDINGS
    assert "kitchen" in ROLE_QUEUES

    # Process soil event -> triggers PACK-NECTAR-DROUGHT-WATCH on HIVE-AVO-01 (which has -0.75kg delta)
    soil_res = await handle_kitchen_event(
        soil_event,
        db=kitchen_db,
        wa=wa_client,
        recipe_repo=recipe_repo,
        proactive_worker=worker,
        wa_repo=wa_repo,
        now_utc=datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc),  # 12:00 EAT (daytime)
    )
    assert soil_res["status"] == "processed"
    assert soil_res["alerts_count"] == 1
    assert soil_res["alerts"][0]["pack_code"] == "PACK-NECTAR-DROUGHT-WATCH"
    assert "HIVE-AVO-01" in soil_res["alerts"][0]["recommended_action"]

    # Process spray event through RabbitMQConsumer.dispatch_payload -> fans out to BOTH hives
    # Even with closed 24h window, CRITICAL alert dispatches WhatsApp Utility template!
    spray_dispatch = await consumer.dispatch_payload("kitchen.events.crop_spray", spray_event)
    assert spray_dispatch["status"] == "processed"
    assert spray_dispatch["target_hives"] == ["HIVE-AVO-01", "HIVE-AVO-02"]
    assert spray_dispatch["alerts_count"] == 2
    assert all(a["pack_code"] == "PACK-SPRAY-BEE-SHIELD" for a in spray_dispatch["alerts"])
    assert all(a["severity"] == "CRITICAL" for a in spray_dispatch["alerts"])

    # Verify kitchen_external_state updated with namespace='spray'
    ext_rows = await kitchen_db.get_external_state_rows(farmer_a, "BLOCK-AVOCADO-A")
    namespaces = {r["namespace"] for r in ext_rows}
    assert {"soil", "spray"} <= namespaces

    # Verify WhatsApp Utility templates were dispatched to farmer_a for both hives
    utility_msgs = [m for m in wa_client.sent if m["kind"] == "utility_template"]
    assert len(utility_msgs) >= 2
    assert all(m["to"] == "254712340001" for m in utility_msgs)


# ------------------------------------------------------------------------------
# 4. Async MQTT Bridge Topic Parser & Bounded Worker Pool
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_mqtt_bridge_topic_parsing_tenant_check_and_queue_worker() -> None:
    # Pattern A: Native CEBA Kitchen topic
    t_hint, dev_id, metrics, proto = parse_mqtt_topic(
        "ceba/kitchen/farmer-1/devices/probe-a1/telemetry",
        {"metrics": {"water_SOIL": 13.1}},
    )
    assert (t_hint, dev_id, metrics, proto) == (
        "farmer-1",
        "PROBE-A1",
        {"water_SOIL": 13.1},
        "mqtt_kitchen",
    )

    # Pattern B: ChirpStack v4 MQTT uplink
    t_hint2, dev_id2, metrics2, proto2 = parse_mqtt_topic(
        "application/42/device/a84041000181c201/event/up",
        {"object": {"water_SOIL": 10.5, "temp_SOIL": 29.0}},
    )
    assert (t_hint2, dev_id2, metrics2, proto2) == (
        None,
        "A84041000181C201",
        {"water_SOIL": 10.5, "temp_SOIL": 29.0},
        "mqtt_chirpstack_v4",
    )

    # Invalid topic rejected cleanly
    assert parse_mqtt_topic("random/topic", {"a": 1}) == (None, None, {}, "unknown")

    kitchen_db = CebaKitchenRepository(in_memory=True)
    await kitchen_db.register_kitchen_device(
        device_id="A84041000181C201",
        owner_farmer_id="farmer-1",
        device_type="soil_probe",
        protocol="mqtt",
        block_id="BLOCK-AVOCADO-A",
        field_map_json={"water_SOIL": "moisture_pct", "temp_SOIL": "temp_c"},
    )
    exchange = RecordingExchange()

    # Cross-tenant spoofed topic is dropped fail-closed
    dropped_spoof = await process_mqtt_message(
        "ceba/kitchen/farmer-attacker/devices/A84041000181C201/telemetry",
        json.dumps({"metrics": {"water_SOIL": 5.0}}).encode("utf-8"),
        kitchen_db,
        exchange,
    )
    assert dropped_spoof is None
    assert len(exchange.published) == 0

    # Unregistered device is dropped
    dropped_unknown = await process_mqtt_message(
        "application/1/device/DEADBEEF00000000/event/up",
        json.dumps({"object": {"water_SOIL": 5.0}}).encode("utf-8"),
        kitchen_db,
        exchange,
    )
    assert dropped_unknown is None

    # Bounded queue + worker pool drains valid ChirpStack MQTT message onto RabbitMQ
    queue: asyncio.Queue[Tuple[str, bytes]] = asyncio.Queue(maxsize=10)
    worker_task = asyncio.create_task(_worker_loop(queue, kitchen_db, exchange))
    try:
        await queue.put(
            (
                "application/42/device/a84041000181c201/event/up",
                json.dumps({"object": {"water_SOIL": 11.8, "temp_SOIL": 26.4}}).encode("utf-8"),
            )
        )
        await queue.join()
    finally:
        worker_task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await worker_task

    assert len(exchange.published) == 1
    rkey, pub_event = exchange.published[0]
    assert rkey == "kitchen.telemetry.soil"
    assert pub_event["owner_farmer_id"] == "farmer-1"
    assert pub_event["block_id"] == "BLOCK-AVOCADO-A"
    assert pub_event["metrics"] == {"moisture_pct": 11.8, "temp_c": 26.4}


# ------------------------------------------------------------------------------
# 5. APISIX Kitchen Route Manifest Contract
# ------------------------------------------------------------------------------


def test_apisix_kitchen_route_manifest_contract() -> None:
    assert APISIX_KITCHEN_ROUTE_PATH.exists(), f"Missing {APISIX_KITCHEN_ROUTE_PATH}"
    docs = [d for d in yaml.safe_load_all(APISIX_KITCHEN_ROUTE_PATH.read_text(encoding="utf-8")) if d]
    by_kind = {d["kind"]: d for d in docs}

    assert "ApisixRoute" in by_kind
    route = by_kind["ApisixRoute"]
    assert route["apiVersion"] == "apisix.apache.org/v2"
    assert route["metadata"]["name"] == "ceba-kitchen-ingest-route"
    assert route["metadata"]["namespace"] == "ceba-ai"

    http_rule = route["spec"]["http"][0]
    assert http_rule["match"]["hosts"] == ["ceba-api.beeyield.co.ke"]
    assert http_rule["match"]["paths"] == ["/v1/kitchen/ingest/*", "/v1/kitchen/events/*"]
    assert http_rule["match"]["methods"] == ["POST"]
    assert http_rule["backends"][0] == {
        "serviceName": "ceba-whatsapp-gateway",
        "servicePort": 8000,
    }

    plugins = {p["name"]: p["config"] for p in http_rule["plugins"]}
    assert plugins["limit-req"]["rate"] == 15
    assert plugins["limit-req"]["burst"] == 30
    assert plugins["limit-req"]["key"] == "http_x_kitchen_api_key"
    assert plugins["limit-req"]["rejected_code"] == 429
    assert plugins["client-control"]["max_body_size"] == 131072
