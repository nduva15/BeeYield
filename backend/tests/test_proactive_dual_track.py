"""Tests for dual-track FusionEvent handling in ProactiveWorker and WhatsAppV27Repository."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
import uuid

import httpx
import pytest

from app.fusion.multimodal_fusion import AlertTier, FusionEvent, RiskTrack
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.proactive_worker import ProactiveWorker, _normalize_fusion_event

EAT = timezone(timedelta(hours=3))


class _StubWhatsAppClient:
    def __init__(self) -> None:
        self.sent: List[Dict[str, Any]] = []

    async def send_text(self, to_wa_id: str, body: str, **kwargs: Any) -> Dict[str, Any]:
        self.sent.append({"kind": "text", "to": to_wa_id, "body": body, **kwargs})
        return {"ok": True, "sent": True, "status": "sent"}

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
        return {"ok": True, "sent": True, "status": "sent"}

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
        return {"ok": True, "sent": True, "status": "sent"}


def _make_dual_track_event(
    *,
    farmer_id: str,
    hive_id: str = "hive-dt-01",
    track: RiskTrack = RiskTrack.NORMAL,
    tier: AlertTier = AlertTier.NONE,
    shadow_mode: bool = False,
    p_swarm: float = 0.12,
    p_abscond: float = 0.08,
    action_en: str = "Continue routine weekly checks.",
    action_sw: str = "Endelea na ukaguzi wa kawaida wa kila wiki.",
) -> FusionEvent:
    return FusionEvent(
        event_id=str(uuid.uuid4()),
        timestamp_utc=datetime(2026, 12, 18, 19, 30, tzinfo=timezone.utc).isoformat(),
        farmer_id=farmer_id,
        hive_id=hive_id,
        track=track,
        tier=tier,
        shadow_mode=shadow_mode,
        p_swarm_reproductive=p_swarm,
        p_abscond_stress=p_abscond,
        evidence={"summary": "corroborated sensor signal", "season": "TRANSITION"},
        llr_breakdown={
            "swarm": {"total_logit": -1.5},
            "abscond": {"total_logit": -2.0},
        },
        recommended_action_en=action_en,
        recommended_action_sw=action_sw,
    )


async def _async_val(value: Any) -> Any:
    return value


@pytest.mark.asyncio
async def test_normal_none_event_returns_ignored_none_and_persists() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )

    ev = _make_dual_track_event(
        farmer_id=farmer_id,
        hive_id="hive-norm-01",
        track=RiskTrack.NORMAL,
        tier=AlertTier.NONE,
        shadow_mode=False,
    )
    res = await worker.process_fusion_event(ev)

    assert res["status"] == "ignored_none"
    assert res["hive_id"] == "hive-norm-01"
    assert client.sent == []

    saved = await repo.list_fusion_events(hive_id="hive-norm-01")
    assert len(saved) == 1
    assert saved[0]["track"] == "NORMAL"
    assert saved[0]["tier"] == "NONE"


@pytest.mark.asyncio
async def test_swarm_reproductive_shadow_mode_routes_to_officer_without_sending() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )

    ev = _make_dual_track_event(
        farmer_id=farmer_id,
        hive_id="hive-swarm-01",
        track=RiskTrack.SWARM_REPRODUCTIVE,
        tier=AlertTier.IMMINENT,
        shadow_mode=True,
        p_swarm=0.91,
        p_abscond=0.05,
        action_en="Prepare a nucleus split before swarm departure.",
        action_sw="Andaa mgawanyo wa kundi kabla halijaondoka.",
    )

    norm = _normalize_fusion_event(ev)
    assert norm["shadow_mode"] is True
    assert norm["track"] == "SWARM_REPRODUCTIVE"
    assert norm["p_swarm_reproductive"] == pytest.approx(0.91)
    assert norm["p_abscond_stress"] == pytest.approx(0.05)
    assert norm["farmer_id"] == farmer_id
    assert norm["hive_id"] == "hive-swarm-01"
    assert norm["recommended_action"] == "Prepare a nucleus split before swarm departure."

    res = await worker.process_fusion_event(ev, now_utc=now_utc)
    assert res["status"] == "routed_shadow_mode"
    assert res["hive_id"] == "hive-swarm-01"
    assert res["track"] == "SWARM_REPRODUCTIVE"
    assert res["severity"] == "CRITICAL"
    assert client.sent == []

    shadow_rows = await repo.list_officer_shadow_alerts(hive_id="hive-swarm-01")
    assert len(shadow_rows) == 1
    assert shadow_rows[0]["track"] == "SWARM_REPRODUCTIVE"
    assert shadow_rows[0]["tier"] == "IMMINENT"

    saved_events = await repo.list_fusion_events(hive_id="hive-swarm-01")
    assert len(saved_events) == 1


@pytest.mark.asyncio
async def test_abscond_stress_imminent_bypasses_eat_quiet_hours_and_uses_swahili() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    # 22:30 EAT (inside 21:00-05:00 quiet hours)
    night_utc = datetime(2026, 12, 18, 22, 30, tzinfo=EAT).astimezone(timezone.utc)

    await repo.upsert_session(
        wa_id="254712000111",
        farmer_id=farmer_id,
        preferred_language="sw",
        verified=True,
        last_inbound_at=night_utc - timedelta(hours=2),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )

    ev = _make_dual_track_event(
        farmer_id=farmer_id,
        hive_id="hive-abscond-crit",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.IMMINENT,
        shadow_mode=False,
        p_swarm=0.07,
        p_abscond=0.89,
        action_en="Inspect hive immediately for acute stress.",
        action_sw="Kagua mzinga mara moja kwa msongo mkali.",
    )

    res = await worker.process_fusion_event(ev.to_contract_dict(), now_utc=night_utc)
    assert res["status"] == "dispatched"
    assert res["severity"] == "CRITICAL"
    assert res["cooldown_seconds"] == 4 * 3600
    assert len(client.sent) == 1
    assert "Kagua mzinga mara moja" in client.sent[0]["body"]


@pytest.mark.asyncio
async def test_abscond_stress_prepare_and_watch_defer_during_eat_quiet_hours() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    night_utc = datetime(2026, 12, 18, 22, 30, tzinfo=EAT).astimezone(timezone.utc)
    expected_digest_utc = datetime(2026, 12, 19, 6, 30, tzinfo=EAT).astimezone(timezone.utc)

    await repo.upsert_session(
        wa_id="254712000222",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=night_utc - timedelta(hours=3),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )

    prepare_ev = _make_dual_track_event(
        farmer_id=farmer_id,
        hive_id="hive-abscond-prep",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.PREPARE,
        shadow_mode=False,
        p_swarm=0.05,
        p_abscond=0.76,
    )
    res_prep = await worker.process_fusion_event(prepare_ev, now_utc=night_utc)
    assert res_prep["status"] == "deferred_quiet_hours"
    assert res_prep["severity"] == "HIGH"
    assert datetime.fromisoformat(res_prep["deferred_until"]) == expected_digest_utc
    assert client.sent == []

    watch_ev = _make_dual_track_event(
        farmer_id=farmer_id,
        hive_id="hive-abscond-watch",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.WATCH,
        shadow_mode=False,
        p_swarm=0.04,
        p_abscond=0.55,
    )
    res_watch = await worker.process_fusion_event(watch_ev, now_utc=night_utc)
    assert res_watch["status"] == "deferred_quiet_hours"
    assert res_watch["severity"] == "MEDIUM"
    assert datetime.fromisoformat(res_watch["deferred_until"]) == expected_digest_utc
    assert client.sent == []


@pytest.mark.asyncio
async def test_legacy_fusion_decision_dict_backward_compatible() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    day_utc = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254712000333",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=day_utc - timedelta(hours=1),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )

    legacy_dict = {
        "hive_id": "hive-legacy-01",
        "status": "swarm_urgent",
        "severity": "critical_sms",
        "fused_probability": 0.93,
        "recommended_action": "Inspect queen cells today",
        "evidence": {"summary": "high buzzing"},
    }
    res = await worker.process_fusion_event(legacy_dict, now_utc=day_utc)
    assert res["status"] == "dispatched"
    assert res["severity"] == "CRITICAL"
    assert res["delivery_mode"] == "interactive_24h"
    assert len(client.sent) == 1
    assert "Inspect queen cells today" in client.sent[0]["body"]


@pytest.mark.asyncio
async def test_repository_supabase_offline_fallback_records_in_memory() -> None:
    def failing_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    async with httpx.AsyncClient(transport=httpx.MockTransport(failing_handler)) as hc:
        repo = WhatsAppV27Repository(
            in_memory=False,
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="service-key",
            http_client=hc,
        )
        saved = await repo.save_fusion_event({"event_id": "ev-1", "hive_id": "h-1"})
        queued = await repo.enqueue_officer_shadow_alert(
            {"event_id": "ev-2", "hive_id": "h-2"}
        )

    assert saved["persisted"] is False
    assert queued["persisted"] is False
    assert len(repo._mem_fusion_events) == 1
    assert len(repo._mem_officer_shadow_alerts) == 1
