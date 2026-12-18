"""
Gate 2 Challenger Regression Tests for WhatsApp Cloud API v27.0,
Proactive Alert Dispatcher, SSRF Media Guard, and CEBA AI Tool Isolation.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import math
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional
import uuid

import httpx
import pytest
from fastapi import FastAPI

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
for _p in (str(REPO_ROOT), str(BACKEND_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)


def _sign_body(raw_body: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


@pytest.mark.asyncio
async def test_concurrent_wamid_burst_backend_and_gateway_dedup(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api.api_v1.endpoints.whatsapp_webhook import (
        router as backend_wh_router,
        set_whatsapp_webhook_deps,
    )
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    from app.services.rabbitmq_publisher import RabbitMQPublisher
    import api._whatsapp_v27_gateway as gw

    monkeypatch.setenv("WHATSAPP_APP_SECRET", "challenger-secret")

    payload = {
        "object": "whatsapp_business_account",
        "entry": [
            {
                "id": "entry-1",
                "changes": [
                    {
                        "field": "messages",
                        "value": {
                            "metadata": {"phone_number_id": "100200300"},
                            "contacts": [{"wa_id": "254712345678", "profile": {"name": "Amina"}}],
                            "messages": [
                                {
                                    "from": "254712345678",
                                    "id": "wamid.challenger.burst.1",
                                    "timestamp": "1766034000",
                                    "type": "text",
                                    "text": {"body": "Swarming check"},
                                }
                            ],
                        },
                    }
                ],
            }
        ],
    }
    raw_body = json.dumps(payload).encode("utf-8")
    sig = _sign_body(raw_body, "challenger-secret")

    be_app = FastAPI()
    be_app.include_router(backend_wh_router)
    repo = WhatsAppV27Repository(in_memory=True)
    pub = RabbitMQPublisher()
    set_whatsapp_webhook_deps(publisher=pub, repo=repo)
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=be_app), base_url="http://testserver"
        ) as client:
            resps = await asyncio.gather(
                *[
                    client.post(
                        "/whatsapp/webhook",
                        content=raw_body,
                        headers={"X-Hub-Signature-256": sig},
                    )
                    for _ in range(20)
                ]
            )
        assert all(r.status_code == 200 for r in resps)
        assert sum(r.json()["queued"] for r in resps) == 1
        assert sum(r.json()["deduplicated"] for r in resps) == 19
        assert len(pub.published_events) == 1
    finally:
        set_whatsapp_webhook_deps(publisher=None, repo=None)

    gw_app = FastAPI()
    gw.register_whatsapp_v27_routes(gw_app)
    gw_store = gw.InMemoryWhatsAppV27Store()
    gw_pub = gw.LazyRabbitMQPublisher()
    gw.set_whatsapp_v27_gateway_deps(publisher=gw_pub, store=gw_store)
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=gw_app), base_url="http://testserver"
        ) as client:
            gw_resps = await asyncio.gather(
                *[
                    client.post(
                        "/whatsapp/webhook",
                        content=raw_body,
                        headers={"X-Hub-Signature-256": sig},
                    )
                    for _ in range(20)
                ]
            )
        assert all(r.status_code == 200 for r in gw_resps)
        assert sum(r.json()["queued"] for r in gw_resps) == 1
        assert sum(r.json()["deduplicated"] for r in gw_resps) == 19
        assert len(gw_pub.published_events) == 1
    finally:
        gw.set_whatsapp_v27_gateway_deps(publisher=None, store=None)


@pytest.mark.asyncio
async def test_eat_quiet_hours_and_24h_and_cooldown_exact_boundaries() -> None:
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    from app.services.proactive_worker import (
        EAT_TZ,
        ProactiveWorker,
        is_24h_window_open,
        is_quiet_hours_eat,
        next_06_30_eat_utc,
    )
    from app.services.whatsapp_client import WhatsAppClient

    t_2059 = datetime(2026, 12, 18, 20, 59, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    t_2100 = datetime(2026, 12, 18, 21, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    t_0459 = datetime(2026, 12, 19, 4, 59, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    t_0500 = datetime(2026, 12, 19, 5, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    expected_0630 = datetime(2026, 12, 19, 6, 30, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)

    assert is_quiet_hours_eat(t_2059) is False
    assert is_quiet_hours_eat(t_2100) is True
    assert next_06_30_eat_utc(t_2100) == expected_0630
    assert is_quiet_hours_eat(t_0459) is True
    assert next_06_30_eat_utc(t_0459) == expected_0630
    assert is_quiet_hours_eat(t_0500) is False

    inbound = datetime(2026, 12, 18, 10, 0, 0, tzinfo=timezone.utc)
    sess = {
        "last_inbound_at": inbound,
        "window_expires_at": inbound + timedelta(hours=24),
    }
    assert is_24h_window_open(sess, inbound + timedelta(hours=23, minutes=59, seconds=59)) is True
    assert is_24h_window_open(sess, inbound + timedelta(hours=24)) is False

    repo = WhatsAppV27Repository(in_memory=True)
    client = WhatsAppClient(access_token="", phone_number_id="", dry_run=True)
    worker = ProactiveWorker(repo=repo, client=client)
    fid = str(uuid.uuid4())
    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=fid,
        verified=True,
        last_inbound_at=datetime(2026, 12, 18, 9, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc),
    )

    t0 = datetime(2026, 12, 18, 10, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    crit = {"hive_id": "h-1", "status": "robbing_critical", "severity": "critical_sms"}
    assert (await worker.process_fusion_event(crit, wa_id="254711111111", now_utc=t0))["status"] == "dispatched"
    assert (
        await worker.process_fusion_event(
            crit, wa_id="254711111111", now_utc=t0 + timedelta(hours=3, minutes=59, seconds=59)
        )
    )["status"] == "suppressed_cooldown"
    assert (
        await worker.process_fusion_event(crit, wa_id="254711111111", now_utc=t0 + timedelta(hours=4))
    )["status"] == "dispatched"

    adv = {"hive_id": "h-2", "status": "varroa_action", "severity": "advisory"}
    t_adv = datetime(2026, 12, 18, 6, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    assert (await worker.process_fusion_event(adv, wa_id="254711111111", now_utc=t_adv))["status"] == "dispatched"
    assert (
        await worker.process_fusion_event(
            adv, wa_id="254711111111", now_utc=t_adv + timedelta(hours=11, minutes=59, seconds=59)
        )
    )["status"] == "suppressed_cooldown"
    assert (
        await worker.process_fusion_event(adv, wa_id="254711111111", now_utc=t_adv + timedelta(hours=12))
    )["status"] == "dispatched"


@pytest.mark.asyncio
async def test_deferred_alert_superseded_or_blocked_by_intervening_critical_cooldown() -> None:
    """
    Regression: When a non-critical alert is deferred during quiet hours (22:00 EAT -> 06:30 EAT)
    and a CRITICAL alert for the same (farmer_id, hive_id, alert_type) dispatches at 04:00 EAT
    (setting a 4h cooldown until 08:00 EAT), flushing the 06:30 EAT digest must NOT dispatch
    the stale deferred alert inside the active cooldown window (nor escalate its severity).
    """
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    from app.services.proactive_worker import EAT_TZ, ProactiveWorker
    from app.services.whatsapp_client import WhatsAppClient

    repo = WhatsAppV27Repository(in_memory=True)
    client = WhatsAppClient(access_token="", phone_number_id="", dry_run=True)
    worker = ProactiveWorker(repo=repo, client=client)
    fid = str(uuid.uuid4())
    await repo.upsert_session(wa_id="254722222222", farmer_id=fid, verified=True)

    t_2200 = datetime(2026, 12, 18, 22, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    t_0400 = datetime(2026, 12, 19, 4, 0, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)
    t_0630 = datetime(2026, 12, 19, 6, 30, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)

    d_res = await worker.process_fusion_event(
        {"hive_id": "hive-edge", "status": "dearth_absconding_risk", "severity": "high"},
        wa_id="254722222222",
        now_utc=t_2200,
    )
    assert d_res["status"] == "deferred_quiet_hours"

    c_res = await worker.process_fusion_event(
        {"hive_id": "hive-edge", "status": "dearth_absconding_risk", "severity": "critical_sms"},
        wa_id="254722222222",
        now_utc=t_0400,
    )
    assert c_res["status"] == "dispatched"

    flushed = await worker.flush_deferred_digest(now_utc=t_0630)
    dispatched_at_0630 = [item for item in flushed if item.get("status") == "dispatched"]
    assert dispatched_at_0630 == []


@pytest.mark.asyncio
async def test_download_media_rejects_float_string_file_size_before_fetch() -> None:
    """
    Regression: Step 1 metadata `file_size: "2048.0"` (float string) must still be
    rejected before fetching the binary URL when max_bytes=1024.
    """
    from app.services.whatsapp_client import WhatsAppClient

    requests_seen: List[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(str(request.url))
        if request.url.host == "graph.facebook.com":
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/m/1",
                    "mime_type": "image/jpeg",
                    "file_size": "2048.0",
                },
            )
        return httpx.Response(200, content=b"x" * 10, headers={"Content-Type": "image/jpeg"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as hc:
        client = WhatsAppClient(
            access_token="secret-tok", phone_number_id="100200", http_client=hc, dry_run=False
        )
        data, _, err = await client.download_media("media-123", max_bytes=1024)

    assert data is None
    assert err is not None
    assert len(requests_seen) == 1


@pytest.mark.asyncio
async def test_ceba_tools_reject_bool_varroa_and_invalid_calendar_date() -> None:
    """
    Regression: `varroa_count=True` (bool subclass of int) and impossible calendar dates
    like `2026-02-30` must be rejected by `CebaToolExecutor`.
    """
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    from app.services.ceba_whatsapp_tools import CebaToolExecutor

    fid = str(uuid.uuid4())
    hid = str(uuid.uuid4())
    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(wa_id="254799999999", farmer_id=fid, verified=True)

    class SimpleStore:
        async def list_farmer_hives(self, *, farmer_id: str, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
            return [{"id": hid, "hive_code": "H-1"}]

        async def get_hive_for_farmer(
            self, *, farmer_id: str, hive_ref: str, user_id: Optional[str] = None
        ) -> Optional[Dict[str, Any]]:
            return {"id": hid, "hive_code": "H-1"} if hive_ref in (hid, "H-1") else None

        async def get_hive_telemetry_inputs(
            self, *, farmer_id: str, hive_id: str, user_id: Optional[str] = None
        ) -> Dict[str, Any]:
            return {}

        async def insert_field_action(
            self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
        ) -> Dict[str, Any]:
            return record

        async def insert_poke_recipe(
            self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
        ) -> Dict[str, Any]:
            return record

        async def insert_farm_reminder(
            self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
        ) -> Dict[str, Any]:
            return record

        async def insert_field_escalation(
            self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]
        ) -> Dict[str, Any]:
            return record

    executor = CebaToolExecutor(repo=repo, store=SimpleStore())

    res_bool = await executor.execute_tool(
        verified_wa_id="254799999999",
        tool_name="log_field_action",
        arguments={"hive_id": "H-1", "action_type": "inspection", "notes": "check", "varroa_count": True},
    )
    assert res_bool["ok"] is False

    res_date = await executor.execute_tool(
        verified_wa_id="254799999999",
        tool_name="log_field_action",
        arguments={"hive_id": "H-1", "action_type": "inspection", "notes": "check", "action_date": "2026-02-30"},
    )
    assert res_date["ok"] is False


@pytest.mark.asyncio
async def test_ceba_multimodal_fusion_differential_match() -> None:
    from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    from app.services.ceba_whatsapp_tools import CebaToolExecutor
    from ml.fusion.multimodal_fusion import (
        HivePersistenceState,
        MultimodalFusionEngine,
        SoundObservation,
        VisionObservation,
        compute_thermal_phenology,
        compute_weight_phenology,
    )

    fid = str(uuid.uuid4())
    hid = str(uuid.uuid4())
    hourly_weights = [24.0 + 0.015 * h + 0.25 * math.sin(2.0 * math.pi * h / 24.0) for h in range(72)]
    hourly_internal = [34.6 + 0.4 * math.sin(2.0 * math.pi * h / 24.0) for h in range(48)]
    hourly_internal[-3:] = [35.1, 34.4, 33.2]
    hourly_external = [22.0 + 6.0 * math.sin(2.0 * math.pi * h / 24.0) for h in range(48)]
    ts_s = 1766034000.0

    ref_w = compute_weight_phenology(hourly_weights)
    ref_t = compute_thermal_phenology(hourly_internal, hourly_external)
    ref_dec = MultimodalFusionEngine().evaluate(
        hive_id=hid,
        timestamp_s=ts_s,
        vision=VisionObservation(available=True, quality_score=0.86, queen_cell_count=3),
        sound=SoundObservation(available=True, quality_score=0.91, prime_swarm_500_600hz_prob=0.88, is_daytime=True),
        thermal=ref_t,
        weight=ref_w,
        state=HivePersistenceState(),
    )

    repo = WhatsAppV27Repository(in_memory=True)
    await repo.upsert_session(wa_id="254700000001", farmer_id=fid, verified=True)

    class DiffStore:
        async def list_farmer_hives(self, *, farmer_id: str, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
            return [{"id": hid, "hive_code": "A-01"}]

        async def get_hive_for_farmer(
            self, *, farmer_id: str, hive_ref: str, user_id: Optional[str] = None
        ) -> Optional[Dict[str, Any]]:
            return {"id": hid, "hive_code": "A-01"} if hive_ref in (hid, "A-01") else None

        async def get_hive_telemetry_inputs(
            self, *, farmer_id: str, hive_id: str, user_id: Optional[str] = None
        ) -> Dict[str, Any]:
            return {
                "sensors_connected": True,
                "hourly_weights_kg": hourly_weights,
                "hourly_internal_c": hourly_internal,
                "hourly_external_c": hourly_external,
                "sound": {"available": True, "quality_score": 0.91, "prime_swarm_500_600hz_prob": 0.88, "is_daytime": True},
                "vision": {"available": True, "quality_score": 0.86, "queen_cell_count": 3},
                "timestamp_s": ts_s,
            }

        async def insert_field_action(self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]) -> Dict[str, Any]:
            return record

        async def insert_poke_recipe(self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]) -> Dict[str, Any]:
            return record

        async def insert_farm_reminder(self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]) -> Dict[str, Any]:
            return record

        async def insert_field_escalation(self, *, farmer_id: str, user_id: Optional[str], record: Dict[str, Any]) -> Dict[str, Any]:
            return record

    executor = CebaToolExecutor(repo=repo, store=DiffStore())
    res = await executor.execute_tool(
        verified_wa_id="254700000001",
        tool_name="get_hive_telemetry",
        arguments={"hive_id": hid, "farmer_id": "attacker", "tenant_id": "attacker"},
    )
    assert res["ok"] is True
    assert res["farmer_id"] == fid
    h = res["hives"][0]
    assert h["wcraw_g_per_day"] == round(ref_w.wcraw_g_per_day, 2)
    assert h["wa_amplitude_kg"] == round(ref_w.wa_amplitude_kg, 4)
    assert h["ta_internal_c"] == round(ref_t.ta_internal_c, 3)
    assert h["thermoregulation_index"] == round(ref_t.thermoregulation_index, 4)
    assert h["fusion_status"] == ref_dec.status.value
