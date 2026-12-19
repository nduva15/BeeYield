"""
Integration tests for Dual-Track `FusionEvent` handling in `ProactiveWorker`
and `WhatsAppV27Repository` persistence (`fusion_events`, `officer_shadow_alerts`,
and `update_wamid_status`).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
import uuid

import httpx
import pytest

from app.fusion.multimodal_fusion import (
    AlertTier,
    FusionEvent,
    RiskTrack,
)
from app.repositories.whatsapp_v27_repository import (
    MAX_OFFLINE_BUFFER,
    WhatsAppV27Repository,
)
from app.services.proactive_worker import (
    EAT_TZ,
    ProactiveWorker,
    _format_evidence_summary,
    _normalize_fusion_event,
)
from ml.fusion.multimodal_fusion import (
    AlertSeverity,
    EventDecisionStatus,
    FusionDecision,
)


class StubWhatsAppClient:
    """Test double capturing outbound WhatsApp API calls."""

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
    event_id: str = "fus_TEST001",
    farmer_id: str = "farmer-1",
    hive_id: str = "hive-1",
    track: RiskTrack = RiskTrack.ABSCOND_STRESS,
    tier: AlertTier = AlertTier.IMMINENT,
    shadow_mode: bool = False,
    p_swarm: float = 0.12,
    p_abscond: float = 0.91,
    action_en: str = "Add shade and provide sugar syrup immediately.",
    action_sw: str = "Ongeza kivuli na wape shira ya sukari mara moja.",
) -> FusionEvent:
    return FusionEvent(
        event_id=event_id,
        timestamp_utc="2026-12-18T20:00:00Z",
        farmer_id=farmer_id,
        hive_id=hive_id,
        track=track,
        tier=tier,
        shadow_mode=shadow_mode,
        p_swarm_reproductive=p_swarm,
        p_abscond_stress=p_abscond,
        evidence={"season": "DRYLAND_DEARTH", "weight_7d_wcraw_delta_kg": -1.4},
        llr_breakdown={"abscond_stress": {"final_logit": 2.3}},
        recommended_action_en=action_en,
        recommended_action_sw=action_sw,
    )


async def _async_val(val: Any) -> Any:
    return val


@pytest.mark.asyncio
async def test_normal_none_event_persisted_and_ignored() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    ev = _make_dual_track_event(
        event_id="fus_NORM01",
        farmer_id=farmer_id,
        hive_id="hive-norm",
        track=RiskTrack.NORMAL,
        tier=AlertTier.NONE,
        shadow_mode=False,
        p_swarm=0.08,
        p_abscond=0.05,
    )

    res = await worker.process_fusion_event(ev, now_utc=now_utc)
    assert res == {
        "status": "ignored_none",
        "hive_id": "hive-norm",
        "event_id": "fus_NORM01",
    }
    assert client.sent == []

    events = await repo.list_fusion_events(hive_id="hive-norm")
    assert len(events) == 1
    assert events[0]["event_id"] == "fus_NORM01"
    assert events[0]["track"] == "NORMAL"
    assert events[0]["tier"] == "NONE"
    assert events[0]["persisted_at"]
    assert await repo.list_officer_shadow_alerts(hive_id="hive-norm") == []


@pytest.mark.asyncio
async def test_shadow_mode_swarm_event_queued_for_officer_never_sent_to_farmer() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)  # 12:00 EAT

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(minutes=30),  # open 24h window
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )

    # 1. Dataclass FusionEvent with shadow_mode=True and IMMINENT tier
    ev_dc = _make_dual_track_event(
        event_id="fus_SHADOW_DC",
        farmer_id=farmer_id,
        hive_id="hive-swarm-1",
        track=RiskTrack.SWARM_REPRODUCTIVE,
        tier=AlertTier.IMMINENT,
        shadow_mode=True,
        p_swarm=0.92,
        p_abscond=0.06,
    )
    res_dc = await worker.process_fusion_event(ev_dc, now_utc=now_utc)
    assert res_dc == {
        "status": "routed_shadow_mode",
        "shadow_mode": True,
        "hive_id": "hive-swarm-1",
        "track": "SWARM_REPRODUCTIVE",
        "tier": "IMMINENT",
        "severity": "CRITICAL",
        "event_id": "fus_SHADOW_DC",
    }

    # 2. Contract dict input with shadow_mode=True (and enum prefix strings)
    ev_dict: Dict[str, Any] = {
        "event_id": "fus_SHADOW_DICT",
        "farmer_id": farmer_id,
        "hive_id": "hive-swarm-2",
        "track": "RiskTrack.SWARM_REPRODUCTIVE",
        "tier": "AlertTier.PREPARE",
        "shadow_mode": True,
        "posteriors": {"p_swarm_reproductive": 0.78, "p_abscond_stress": 0.11},
        "evidence": {"piping_detected": False},
        "recommended_action_en": "Inspect brood frames.",
        "recommended_action_sw": "Kagua fremu za watoto.",
    }
    res_dict = await worker.process_fusion_event(ev_dict, now_utc=now_utc)
    assert res_dict == {
        "status": "routed_shadow_mode",
        "shadow_mode": True,
        "hive_id": "hive-swarm-2",
        "track": "SWARM_REPRODUCTIVE",
        "tier": "PREPARE",
        "severity": "HIGH",
        "event_id": "fus_SHADOW_DICT",
    }

    # Strictly zero farmer messages and zero farmer cooldowns
    assert client.sent == []
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-swarm-1",
            alert_type="swarm_reproductive",
            now_utc=now_utc,
        )
        is False
    )
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-swarm-2",
            alert_type="swarm_reproductive",
            now_utc=now_utc,
        )
        is False
    )

    # Both persisted to fusion_events and enqueued in officer_shadow_alerts
    assert len(await repo.list_fusion_events(farmer_id=farmer_id)) == 2
    officer_alerts = await repo.list_officer_shadow_alerts(farmer_id=farmer_id)
    assert len(officer_alerts) == 2
    assert {a["event_id"] for a in officer_alerts} == {"fus_SHADOW_DC", "fus_SHADOW_DICT"}
    assert all(a["queue_status"] == "pending_review" for a in officer_alerts)
    assert all(a.get("queued_at") for a in officer_alerts)


@pytest.mark.asyncio
async def test_abscond_imminent_bypasses_quiet_hours_and_sets_4h_cooldown() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    eat_2300 = datetime(2026, 12, 18, 23, 0, tzinfo=EAT_TZ).astimezone(timezone.utc)

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=eat_2300 - timedelta(hours=2),  # open 24h window
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    ev = _make_dual_track_event(
        event_id="fus_ABS_IMM",
        farmer_id=farmer_id,
        hive_id="hive-abs-1",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.IMMINENT,
        shadow_mode=False,
    )

    res = await worker.process_fusion_event(ev, now_utc=eat_2300)
    assert res["status"] == "dispatched"
    assert res["severity"] == "CRITICAL"
    assert res["cooldown_seconds"] == 4 * 3600
    assert res["delivery_mode"] == "interactive_24h"
    assert len(client.sent) == 1
    assert client.sent[0]["kind"] == "interactive_buttons"

    # Persisted, NOT queued for officer
    assert len(await repo.list_fusion_events(hive_id="hive-abs-1")) == 1
    assert await repo.list_officer_shadow_alerts(hive_id="hive-abs-1") == []

    # 4h cooldown enforced
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-abs-1",
            alert_type="abscond_stress",
            now_utc=eat_2300 + timedelta(hours=3, minutes=59),
        )
        is True
    )
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-abs-1",
            alert_type="abscond_stress",
            now_utc=eat_2300 + timedelta(hours=4),
        )
        is False
    )


@pytest.mark.asyncio
async def test_abscond_watch_and_prepare_deferred_quiet_hours_with_12h_cooldown() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    eat_2230 = datetime(2026, 12, 18, 22, 30, tzinfo=EAT_TZ).astimezone(timezone.utc)
    expected_0630 = datetime(2026, 12, 19, 6, 30, tzinfo=EAT_TZ).astimezone(timezone.utc)

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="sw",
        verified=True,
        last_inbound_at=None,  # closed 24h window -> utility template
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )

    ev_watch = _make_dual_track_event(
        event_id="fus_ABS_WATCH",
        farmer_id=farmer_id,
        hive_id="hive-watch-1",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.WATCH,
        shadow_mode=False,
        action_en="English watch action.",
        action_sw="Hatua ya Kiswahili kwa uangalizi.",
    )
    ev_prepare = _make_dual_track_event(
        event_id="fus_ABS_PREP",
        farmer_id=farmer_id,
        hive_id="hive-prep-1",
        track=RiskTrack.ABSCOND_STRESS,
        tier=AlertTier.PREPARE,
        shadow_mode=False,
        action_en="English prepare action.",
        action_sw="Hatua ya Kiswahili kwa maandalizi.",
    )

    r_watch = await worker.process_fusion_event(ev_watch, now_utc=eat_2230)
    assert r_watch["status"] == "deferred_quiet_hours"
    assert r_watch["severity"] == "MEDIUM"
    assert datetime.fromisoformat(r_watch["deferred_until"]) == expected_0630

    r_prep = await worker.process_fusion_event(ev_prepare, now_utc=eat_2230)
    assert r_prep["status"] == "deferred_quiet_hours"
    assert r_prep["severity"] == "HIGH"
    assert datetime.fromisoformat(r_prep["deferred_until"]) == expected_0630

    assert client.sent == []

    flushed = await worker.flush_deferred_digest(now_utc=expected_0630)
    assert len(flushed) == 2
    assert len(client.sent) == 2
    assert all(m["kind"] == "utility_template" for m in client.sent)
    assert all(m["language_code"] == "sw" for m in client.sent)
    bodies = " ".join(param for m in client.sent for param in m["body_params"])
    assert "Hatua ya Kiswahili kwa uangalizi" in bodies
    assert "Hatua ya Kiswahili kwa maandalizi" in bodies
    assert "English watch action" not in bodies

    # 12h cooldown armed after flush
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-watch-1",
            alert_type="abscond_stress",
            now_utc=expected_0630 + timedelta(hours=11, minutes=59),
        )
        is True
    )
    assert (
        await repo.is_in_cooldown(
            farmer_id=farmer_id,
            hive_id="hive-watch-1",
            alert_type="abscond_stress",
            now_utc=expected_0630 + timedelta(hours=12),
        )
        is False
    )


@pytest.mark.asyncio
async def test_language_selection_and_24h_window_vs_template() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_sw = str(uuid.uuid4())
    farmer_en = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)  # 13:00 EAT

    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=farmer_sw,
        preferred_language="sw",
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),  # open 24h window
    )
    await repo.upsert_session(
        wa_id="254722222222",
        farmer_id=farmer_en,
        preferred_language="en",
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=30),  # closed 24h window
    )

    hive_map = {"hive-sw": farmer_sw, "hive-en": farmer_en}
    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda hid: _async_val(hive_map.get(hid)),
    )

    ev_sw = _make_dual_track_event(
        event_id="fus_SW",
        farmer_id=farmer_sw,
        hive_id="hive-sw",
        action_en="Check shade and water.",
        action_sw="Kagua kivuli na maji.",
    )
    ev_en = _make_dual_track_event(
        event_id="fus_EN",
        farmer_id=farmer_en,
        hive_id="hive-en",
        action_en="Check shade and water.",
        action_sw="Kagua kivuli na maji.",
    )

    r_sw = await worker.process_fusion_event(ev_sw, now_utc=now_utc)
    assert r_sw["status"] == "dispatched"
    assert r_sw["delivery_mode"] == "interactive_24h"
    assert "Kagua kivuli na maji" in client.sent[-1]["body"]

    r_en = await worker.process_fusion_event(ev_en, now_utc=now_utc)
    assert r_en["status"] == "dispatched"
    assert r_en["delivery_mode"] == "utility_template"
    assert client.sent[-1]["language_code"] == "en"
    assert "Check shade and water" in " ".join(client.sent[-1]["body_params"])


@pytest.mark.asyncio
async def test_update_wamid_status_transitions_and_validation() -> None:
    repo = WhatsAppV27Repository(in_memory=True)

    with pytest.raises(ValueError):
        await repo.update_wamid_status("", "processed")
    with pytest.raises(ValueError):
        await repo.update_wamid_status("   ", "processed")
    with pytest.raises(ValueError):
        await repo.update_wamid_status("wamid.1", "bogus_status")

    assert await repo.update_wamid_status("wamid.missing", "processed") is False

    claimed = await repo.claim_wamid(
        wamid="wamid.lifecycle.1",
        wa_id="254712345678",
        message_type="text",
    )
    assert claimed is True

    t_pub = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
    assert await repo.update_wamid_status("wamid.lifecycle.1", "published", now_utc=t_pub) is True
    assert repo._mem_dedup["wamid.lifecycle.1"]["status"] == "published"
    assert repo._mem_dedup["wamid.lifecycle.1"]["processed_at"] is None

    t_proc = datetime(2026, 12, 18, 12, 1, tzinfo=timezone.utc)
    assert await repo.update_wamid_status("wamid.lifecycle.1", "processed", now_utc=t_proc) is True
    assert repo._mem_dedup["wamid.lifecycle.1"]["status"] == "processed"
    assert repo._mem_dedup["wamid.lifecycle.1"]["processed_at"] == t_proc

    t_fail = datetime(2026, 12, 18, 12, 2, tzinfo=timezone.utc)
    assert await repo.update_wamid_status("wamid.lifecycle.1", "failed", now_utc=t_fail) is True
    assert repo._mem_dedup["wamid.lifecycle.1"]["status"] == "failed"
    assert repo._mem_dedup["wamid.lifecycle.1"]["processed_at"] == t_fail


@pytest.mark.asyncio
async def test_legacy_fusion_decision_backward_compatibility() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254733333333",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=2),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    legacy = FusionDecision(
        hive_id="hive-legacy-1",
        timestamp_s=1766000000.0,
        status=EventDecisionStatus.SWARM_URGENT,
        severity=AlertSeverity.CRITICAL_SMS,
        fused_probability=0.89,
        active_modalities=("sound", "thermal"),
        disagreement_score=0.05,
        corroborated=True,
        route_to_active_learning=False,
        recommended_action="Inspect queen cells",
        evidence={"reason": "piping"},
    )
    norm = _normalize_fusion_event(legacy)
    assert norm["is_dual_track"] is False

    res = await worker.process_fusion_event(legacy, now_utc=now_utc)
    assert res["status"] == "dispatched"
    assert res["severity"] == "CRITICAL"
    assert res["alert_type"] == "swarm_urgent"
    assert "event_id" not in res
    assert await repo.list_fusion_events() == []
    assert len(client.sent) == 1


@pytest.mark.asyncio
async def test_repository_deep_copy_no_caller_mutation() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    caller_payload: Dict[str, Any] = {
        "event_id": "fus_COPY1",
        "farmer_id": "f-1",
        "hive_id": "h-1",
        "track": "ABSCOND_STRESS",
        "tier": "WATCH",
        "nested": {"items": [1, 2, 3]},
    }

    saved = await repo.save_fusion_event(caller_payload)
    assert "persisted_at" not in caller_payload
    assert "persisted" not in caller_payload

    caller_payload["nested"]["items"].append(999)
    saved["nested"]["items"].append(888)
    stored_events = await repo.list_fusion_events(hive_id="h-1")
    assert stored_events[0]["nested"]["items"] == [1, 2, 3]

    alert_payload: Dict[str, Any] = {
        "event_id": "fus_COPY2",
        "farmer_id": "f-1",
        "hive_id": "h-1",
        "track": "SWARM_REPRODUCTIVE",
        "tier": "PREPARE",
        "nested": {"tags": ["a"]},
    }
    queued = await repo.enqueue_officer_shadow_alert(alert_payload)
    assert "queued_at" not in alert_payload
    assert "queue_status" not in alert_payload

    alert_payload["nested"]["tags"].append("mutated_caller")
    queued["nested"]["tags"].append("mutated_return")
    stored_alerts = await repo.list_officer_shadow_alerts(hive_id="h-1")
    assert stored_alerts[0]["nested"]["tags"] == ["a"]


@pytest.mark.asyncio
async def test_repository_sql_and_supabase_graceful_fallback() -> None:
    # SQL mode raising missing-table error must never crash save/enqueue/list
    class FailingSqlSession:
        async def execute(self, *_args: Any, **_kwargs: Any) -> Any:
            raise RuntimeError("relation does not exist")

    sql_repo = WhatsAppV27Repository(session_factory=FailingSqlSession())  # type: ignore[arg-type]
    res_save = await sql_repo.save_fusion_event({"event_id": "e1", "hive_id": "h1"})
    assert res_save["persisted"] is False
    res_q = await sql_repo.enqueue_officer_shadow_alert({"event_id": "e1", "hive_id": "h1"})
    assert res_q["persisted"] is False
    assert await sql_repo.list_fusion_events(hive_id="h1") == []
    assert await sql_repo.list_officer_shadow_alerts(hive_id="h1") == []

    # Supabase mode returning 404/500 must degrade gracefully
    def sb_handler(request: httpx.Request) -> httpx.Response:
        if request.method == "PATCH" and "wa_message_dedup" in request.url.path:
            return httpx.Response(200, json=[{"wamid": "wamid.sb.1"}])
        return httpx.Response(404, json={"message": "table not found"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(sb_handler)) as hc:
        sb_repo = WhatsAppV27Repository(
            in_memory=False,
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="service-role-test",
            http_client=hc,
        )
        sb_save = await sb_repo.save_fusion_event({"event_id": "e2", "hive_id": "h2"})
        assert sb_save["persisted"] is False
        sb_q = await sb_repo.enqueue_officer_shadow_alert({"event_id": "e2", "hive_id": "h2"})
        assert sb_q["persisted"] is False
        assert await sb_repo.list_fusion_events(hive_id="h2") == []
        assert await sb_repo.list_officer_shadow_alerts(hive_id="h2") == []
        assert await sb_repo.update_wamid_status("wamid.sb.1", "processed") is True


@pytest.mark.asyncio
async def test_spoofed_event_identity_cannot_hijack_victim_hive() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    victim_id = str(uuid.uuid4())
    attacker_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254700000111",
        farmer_id=victim_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )
    await repo.upsert_session(
        wa_id="254799999888",
        farmer_id=attacker_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )

    spoofed_event: Dict[str, Any] = {
        "event_id": "fus_SPOOF_1",
        "hive_id": "hive-victim",
        "farmer_id": attacker_id,
        "wa_id": "254799999888",
        "track": "ABSCOND_STRESS",
        "tier": "IMMINENT",
        "shadow_mode": False,
        "posteriors": {"p_swarm_reproductive": 0.1, "p_abscond_stress": 0.9},
        "evidence": {"reason": "test"},
        "recommended_action_en": "Inspect hive.",
        "recommended_action_sw": "Kagua mzinga.",
    }

    # 1. With resolver: untrusted event keys ignored; victim receives alert, not attacker.
    worker_with_resolver = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda hid: _async_val(victim_id if hid == "hive-victim" else None),
    )
    res_victim = await worker_with_resolver.process_fusion_event(spoofed_event, now_utc=now_utc)
    assert res_victim["status"] == "dispatched"
    assert res_victim["farmer_id"] == victim_id
    assert res_victim["wa_id"] == "254700000111"
    assert client.sent[-1]["to"] == "254700000111"

    # 2. With resolver + mismatched explicit kwargs -> tenant_mismatch, no send, no cooldown.
    sent_before = len(client.sent)
    res_mismatch = await worker_with_resolver.process_fusion_event(
        spoofed_event,
        wa_id="254799999888",
        farmer_id=attacker_id,
        now_utc=now_utc,
    )
    assert res_mismatch == {"status": "tenant_mismatch", "hive_id": "hive-victim"}
    assert len(client.sent) == sent_before
    assert (
        await repo.is_in_cooldown(
            farmer_id=attacker_id,
            hive_id="hive-victim",
            alert_type="abscond_stress",
            now_utc=now_utc,
        )
        is False
    )

    # 3. Without resolver: untrusted event dict keys are ignored completely.
    worker_no_resolver = ProactiveWorker(repo=repo, client=client)
    res_no_res = await worker_no_resolver.process_fusion_event(spoofed_event, now_utc=now_utc)
    assert res_no_res["status"] == "no_verified_session"
    assert len(client.sent) == sent_before


@pytest.mark.asyncio
async def test_nan_inf_bool_posteriors_handled_safely() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )
    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )

    for bad_prob in (float("nan"), float("inf"), float("-inf"), True, False):
        summary = _format_evidence_summary({"reason": "probe"}, bad_prob)
        assert "100 pct" not in summary
        assert "nan" not in summary.lower()
        assert "inf" not in summary.lower()

        ev_dict: Dict[str, Any] = {
            "event_id": f"fus_BAD_{bad_prob}",
            "hive_id": f"hive-bad-{bad_prob}",
            "track": "ABSCOND_STRESS",
            "tier": "IMMINENT",
            "shadow_mode": False,
            "posteriors": {
                "p_swarm_reproductive": bad_prob,
                "p_abscond_stress": bad_prob,
            },
            "evidence": {"summary": "sensor drift"},
            "recommended_action_en": "Inspect hive.",
            "recommended_action_sw": "Kagua mzinga.",
        }
        norm = _normalize_fusion_event(ev_dict)
        assert norm["fused_probability"] is None
        assert norm["p_swarm_reproductive"] is None
        assert norm["p_abscond_stress"] is None

        res = await worker.process_fusion_event(ev_dict, now_utc=now_utc)
        assert res["status"] == "dispatched"
        assert "100 pct" not in client.sent[-1]["body"]


@pytest.mark.asyncio
async def test_repository_offline_buffer_is_bounded() -> None:
    def failing_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    total = MAX_OFFLINE_BUFFER + 50
    async with httpx.AsyncClient(transport=httpx.MockTransport(failing_handler)) as hc:
        repo = WhatsAppV27Repository(
            in_memory=False,
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="service-key",
            http_client=hc,
        )
        for i in range(total):
            saved = await repo.save_fusion_event({"event_id": f"fe-{i}", "hive_id": "h-1"})
            assert saved["persisted"] is False
            queued = await repo.enqueue_officer_shadow_alert(
                {"event_id": f"oa-{i}", "hive_id": "h-1"}
            )
            assert queued["persisted"] is False

    assert len(repo._mem_fusion_events) == MAX_OFFLINE_BUFFER
    assert len(repo._mem_officer_shadow_alerts) == MAX_OFFLINE_BUFFER
    # FIFO eviction kept the newest entries
    assert repo._mem_fusion_events[0]["event_id"] == "fe-50"
    assert repo._mem_fusion_events[-1]["event_id"] == f"fe-{total - 1}"
    assert repo._mem_officer_shadow_alerts[0]["event_id"] == "oa-50"
    assert repo._mem_officer_shadow_alerts[-1]["event_id"] == f"oa-{total - 1}"

