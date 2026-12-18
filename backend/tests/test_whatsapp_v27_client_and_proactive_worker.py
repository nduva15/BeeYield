"""
Black-box acceptance & integration tests for WhatsAppClient (Graph API v27.0)
and ProactiveWorker Alert Dispatcher (R2).

Covers:
  - `META_GRAPH_API_VERSION` configuration (default `v27.0`) & strict validation
  - `normalize_wa_id` / recipient validation
  - `send_text`, `send_interactive_buttons` (1..3 buttons, title <=20), `send_utility_template`
  - Two-step `download_media` with `httpx.MockTransport`, `max_bytes`, MIME, and SSRF/redirect guards
  - `ProactiveWorker` severity mapping, 4h `CRITICAL` vs 12h non-critical cooldowns
  - East Africa quiet hours (21:00-05:00 EAT) deferral to 06:30 EAT (same-day vs next-day),
    repeated alert merge preserving earlier `deferred_until`, `flush_deferred_digest`, `run_daily_digest`
  - 24-hour interactive session window vs Utility Template routing
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from typing import Any, Dict, List
import uuid

import httpx
import pytest

from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.proactive_worker import ProactiveWorker
from app.services.whatsapp_client import WhatsAppClient
from ml.fusion.multimodal_fusion import AlertSeverity, EventDecisionStatus, FusionDecision


EAT = timezone(timedelta(hours=3))


def _make_fusion_decision(
    *,
    hive_id: str = "hive-kib-01",
    status: EventDecisionStatus = EventDecisionStatus.SWARM_URGENT,
    severity: AlertSeverity = AlertSeverity.CRITICAL_SMS,
    recommended_action: str = "Inspect queen cells immediately",
    fused_probability: float = 0.91,
) -> FusionDecision:
    return FusionDecision(
        hive_id=hive_id,
        timestamp_s=1766000000.0,
        status=status,
        severity=severity,
        fused_probability=fused_probability,
        active_modalities=("sound", "thermal", "weight"),
        disagreement_score=0.04,
        corroborated=True,
        route_to_active_learning=False,
        recommended_action=recommended_action,
        evidence={"wcraw_g_per_day": -145.0, "ferrari_drop_c": 1.8},
    )


# ------------------------------------------------------------------------------
# 1. WhatsAppClient v27.0 Formatting, Validation & MockTransport
# ------------------------------------------------------------------------------


def test_whatsapp_client_version_and_recipient_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("META_GRAPH_API_VERSION", raising=False)
    default_client = WhatsAppClient(access_token="tok_test", phone_number_id="123456789")
    assert default_client.api_version == "v27.0"

    monkeypatch.setenv("META_GRAPH_API_VERSION", "v28.0")
    env_client = WhatsAppClient(access_token="tok_test", phone_number_id="123456789")
    assert env_client.api_version == "v28.0"

    for bad_ver in ("27.0", "v27", "v27.0/../../evil", ""):
        with pytest.raises(ValueError):
            WhatsAppClient(api_version=bad_ver, access_token="tok_test", phone_number_id="123456789")


@pytest.mark.asyncio
async def test_whatsapp_client_send_text_interactive_and_utility_template() -> None:
    captured_requests: List[Dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(
            {
                "method": request.method,
                "url": str(request.url),
                "auth": request.headers.get("Authorization"),
                "json": json.loads(request.content.decode("utf-8")),
            }
        )
        return httpx.Response(200, json={"messaging_product": "whatsapp", "messages": [{"id": "wamid.out.1"}]})

    async_http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    try:
        client = WhatsAppClient(
            api_version="v27.0",
            access_token="test-token-abc",
            phone_number_id="9988776655",
            http_client=async_http,
        )

        # 1. send_text
        res_text = await client.send_text("+254 712-345-678", "Colony status normal.")
        assert res_text["ok"] is True
        assert res_text["message_id"] == "wamid.out.1"
        assert res_text["response"]["messages"][0]["id"] == "wamid.out.1"
        req_text = captured_requests[-1]
        assert req_text["url"] == "https://graph.facebook.com/v27.0/9988776655/messages"
        assert req_text["auth"] == "Bearer test-token-abc"
        assert req_text["json"] == {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": "254712345678",
            "type": "text",
            "text": {"preview_url": False, "body": "Colony status normal."},
        }

        # Invalid recipient rejected
        for bad_phone in ("", "0712345678", "123", "not-a-phone"):
            with pytest.raises(ValueError):
                await client.send_text(bad_phone, "hi")

        # 2. send_interactive_buttons (1..3 valid, >3 or 0 rejected, title <=20)
        await client.send_interactive_buttons(
            "254712345678",
            "Choose action for Hive KIB-01",
            buttons=[
                {"id": "btn_1", "title": "Inspecting Now"},
                {"id": "btn_2", "title": "This Title Exceeds Twenty Chars"},
                {"id": "btn_3", "title": "Field Officer"},
            ],
        )
        req_btn = captured_requests[-1]["json"]
        assert req_btn["type"] == "interactive"
        buttons_out = req_btn["interactive"]["action"]["buttons"]
        assert len(buttons_out) == 3
        assert len(buttons_out[1]["reply"]["title"]) <= 20

        with pytest.raises(ValueError):
            await client.send_interactive_buttons("254712345678", "Too many", buttons=[
                {"id": f"b{i}", "title": f"Btn {i}"} for i in range(4)
            ])
        with pytest.raises(ValueError):
            await client.send_interactive_buttons("254712345678", "Empty", buttons=[])

        # 3. send_utility_template
        await client.send_utility_template(
            "254712345678",
            "ceba_hive_critical_alert",
            language_code="sw",
            body_params=("KIB-01", "Msukosuko wa Kundi", "550Hz", "Kagua mzinga"),
        )
        req_tpl = captured_requests[-1]["json"]
        assert req_tpl["type"] == "template"
        assert req_tpl["template"]["name"] == "ceba_hive_critical_alert"
        assert req_tpl["template"]["language"] == {"code": "sw"}
        comps = req_tpl["template"]["components"]
        btn_comps = [c for c in comps if c.get("type") == "button"]
        assert [c["index"] for c in btn_comps] == ["0", "1", "2"]
        assert all(c["sub_type"] == "quick_reply" for c in btn_comps)

        # Validation failures on template
        with pytest.raises(ValueError):
            await client.send_utility_template("254712345678", "unknown_template", "en")
        with pytest.raises(ValueError):
            await client.send_utility_template("254712345678", "ceba_hive_critical_alert", "en", body_params=("only_one",))
    finally:
        await async_http.aclose()


# ------------------------------------------------------------------------------
# 2. WhatsAppClient Two-Step Media Download & SSRF / Redirect Guards
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_whatsapp_client_download_media_two_step_and_ssrf_guards() -> None:
    sample_audio = b"OggS\x00\x02fake-opus-payload"

    def happy_handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "graph.facebook.com":
            assert request.url.path == "/v27.0/media_ok_1"
            assert request.headers.get("Authorization") == "Bearer media-tok"
            return httpx.Response(
                200,
                json={
                    "url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=media_ok_1",
                    "mime_type": "audio/ogg; codecs=opus",
                    "file_size": len(sample_audio),
                },
            )
        if request.url.host == "lookaside.fbsbx.com":
            assert request.headers.get("Authorization") == "Bearer media-tok"
            return httpx.Response(200, content=sample_audio, headers={"Content-Type": "audio/ogg"})
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(happy_handler)) as hc:
        client = WhatsAppClient(access_token="media-tok", phone_number_id="111", http_client=hc)
        data, mime, err = await client.download_media("media_ok_1")
        assert err is None
        assert data == sample_audio
        assert mime and mime.startswith("audio/ogg")

    # SSRF: Step 1 returns non-Meta / private IP / http URL -> must reject before fetching
    for malicious_url in (
        "http://lookaside.fbsbx.com/media",
        "https://169.254.169.254/latest/meta-data/",
        "https://127.0.0.1:8000/internal",
        "https://evil.example.com/steal-token",
        "https://user:pass@lookaside.fbsbx.com/media",
    ):
        visited_hosts: List[str] = []

        def ssrf_handler(request: httpx.Request, target: str = malicious_url, log: List[str] = visited_hosts) -> httpx.Response:
            log.append(request.url.host or "")
            if request.url.host == "graph.facebook.com":
                return httpx.Response(200, json={"url": target, "mime_type": "image/jpeg", "file_size": 100})
            return httpx.Response(200, content=b"should-never-fetch", headers={"Content-Type": "image/jpeg"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(ssrf_handler)) as hc:
            client = WhatsAppClient(access_token="media-tok", phone_number_id="111", http_client=hc)
            data, mime, err = await client.download_media("media_ssrf")
            assert data is None
            assert err is not None
            assert visited_hosts == ["graph.facebook.com"]

    # SSRF via 302 redirect from lookaside.fbsbx.com to evil host
    redirect_hosts: List[str] = []

    def redirect_handler(request: httpx.Request) -> httpx.Response:
        redirect_hosts.append(request.url.host or "")
        if request.url.host == "graph.facebook.com":
            return httpx.Response(
                200,
                json={"url": "https://lookaside.fbsbx.com/hop1", "mime_type": "image/jpeg", "file_size": 50},
            )
        if request.url.host == "lookaside.fbsbx.com":
            return httpx.Response(302, headers={"Location": "https://evil.example.com/leak"})
        return httpx.Response(200, content=b"bad", headers={"Content-Type": "image/jpeg"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(redirect_handler)) as hc:
        client = WhatsAppClient(access_token="media-tok", phone_number_id="111", http_client=hc)
        data, mime, err = await client.download_media("media_redir")
        assert data is None
        assert err is not None
        assert "evil.example.com" not in redirect_hosts

    # Size & disallowed MIME checks
    def oversized_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"url": "https://lookaside.fbsbx.com/big", "mime_type": "image/png", "file_size": 999999},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(oversized_handler)) as hc:
        client = WhatsAppClient(access_token="media-tok", phone_number_id="111", http_client=hc)
        data, _, err = await client.download_media("media_big", max_bytes=1024)
        assert data is None and err is not None

    def bad_mime_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"url": "https://lookaside.fbsbx.com/html", "mime_type": "text/html", "file_size": 10},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(bad_mime_handler)) as hc:
        client = WhatsAppClient(access_token="media-tok", phone_number_id="111", http_client=hc)
        data, _, err = await client.download_media("media_html")
        assert data is None and err is not None


# ------------------------------------------------------------------------------
# 3. ProactiveWorker Cooldowns, Quiet Hours, 06:30 EAT Digest & 24h Window Routing
# ------------------------------------------------------------------------------


class StubWhatsAppClient:
    """Test double capturing outbound WhatsApp calls."""

    def __init__(self, *, return_error: bool = False) -> None:
        self.sent: List[Dict[str, Any]] = []
        self.return_error = return_error

    def _result(self) -> Dict[str, Any]:
        if self.return_error:
            return {"ok": False, "sent": False, "status": "error"}
        return {"ok": True, "sent": True, "status": "sent"}

    async def send_text(self, to_wa_id: str, body: str, **kwargs: Any) -> Dict[str, Any]:
        self.sent.append({"kind": "text", "to": to_wa_id, "body": body, **kwargs})
        return self._result()

    async def send_interactive_buttons(
        self, to_wa_id: str, body_text: str, buttons: Any, **kwargs: Any
    ) -> Dict[str, Any]:
        self.sent.append({"kind": "interactive_buttons", "to": to_wa_id, "body": body_text, "buttons": list(buttons), **kwargs})
        return self._result()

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
        return self._result()


@pytest.mark.asyncio
async def test_proactive_worker_cooldowns_4h_critical_vs_12h_non_critical() -> None:
    repo = WhatsAppV27Repository()
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    user_id = str(uuid.uuid4())

    daytime_utc = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)  # 12:00 EAT (outside quiet hours)
    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        user_id=user_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=daytime_utc - timedelta(hours=2),  # open 24h window
    )

    async def resolver(hive_id: str) -> str:
        assert hive_id == "hive-kib-01"
        return farmer_id

    worker = ProactiveWorker(repo=repo, client=client, hive_farmer_resolver=resolver)

    # NONE severity is ignored
    res_none = await worker.process_fusion_event(
        _make_fusion_decision(status=EventDecisionStatus.HEALTHY, severity=AlertSeverity.NONE),
        now_utc=daytime_utc,
    )
    assert res_none["status"] == "ignored_none"
    assert len(client.sent) == 0

    # CRITICAL_SMS -> 4h cooldown
    crit_ev = _make_fusion_decision(status=EventDecisionStatus.SWARM_URGENT, severity=AlertSeverity.CRITICAL_SMS)
    r1 = await worker.process_fusion_event(crit_ev, now_utc=daytime_utc)
    assert r1["status"] == "dispatched"
    assert r1["severity"] == "CRITICAL"
    assert len(client.sent) == 1

    # Inside 4h (e.g. +3h59m) -> suppressed
    r2 = await worker.process_fusion_event(crit_ev, now_utc=daytime_utc + timedelta(hours=3, minutes=59))
    assert r2["status"] == "suppressed_cooldown"
    assert len(client.sent) == 1

    # At +4h -> allowed again
    r3 = await worker.process_fusion_event(crit_ev, now_utc=daytime_utc + timedelta(hours=4))
    assert r3["status"] == "dispatched"
    assert len(client.sent) == 2

    # Non-critical (ADVISORY) -> 12h cooldown on separate alert_type
    adv_ev = _make_fusion_decision(
        status=EventDecisionStatus.VARROA_ACTION,
        severity=AlertSeverity.ADVISORY,
        recommended_action="Perform sugar roll check",
    )
    a1 = await worker.process_fusion_event(adv_ev, now_utc=daytime_utc)
    assert a1["status"] == "dispatched"
    assert len(client.sent) == 3

    # At +11h (still daytime? +11h from 12:00 EAT is 23:00 EAT, so use 06:00 EAT base for 12h check)
    morning_utc = datetime(2026, 12, 19, 3, 0, tzinfo=timezone.utc)  # 06:00 EAT
    adv_ev2 = _make_fusion_decision(status=EventDecisionStatus.WATCH_LIST, severity=AlertSeverity.WATCH_LIST)
    w1 = await worker.process_fusion_event(adv_ev2, now_utc=morning_utc)
    assert w1["status"] == "dispatched"
    w_sup = await worker.process_fusion_event(adv_ev2, now_utc=morning_utc + timedelta(hours=11, minutes=59))
    assert w_sup["status"] == "suppressed_cooldown"
    w_ok = await worker.process_fusion_event(adv_ev2, now_utc=morning_utc + timedelta(hours=12))
    assert w_ok["status"] == "dispatched"


@pytest.mark.asyncio
async def test_proactive_worker_quiet_hours_and_0630_eat_digest() -> None:
    repo = WhatsAppV27Repository()
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    user_id = str(uuid.uuid4())
    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        user_id=user_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=None,  # closed 24h window -> Utility Template
    )

    worker = ProactiveWorker(repo=repo, client=client, hive_farmer_resolver=lambda _h: _async_val(farmer_id))

    # 1. 22:30 EAT (19:30 UTC) on Dec 18 -> non-critical deferred to NEXT DAY 06:30 EAT (Dec 19 03:30 UTC)
    eat_2230 = datetime(2026, 12, 18, 22, 30, tzinfo=EAT).astimezone(timezone.utc)
    adv_night = _make_fusion_decision(
        hive_id="hive-night-1",
        status=EventDecisionStatus.VARROA_ACTION,
        severity=AlertSeverity.ADVISORY,
    )
    res_defer_2230 = await worker.process_fusion_event(adv_night, now_utc=eat_2230)
    assert res_defer_2230["status"] == "deferred_quiet_hours"
    expected_dec19_0630_utc = datetime(2026, 12, 19, 6, 30, tzinfo=EAT).astimezone(timezone.utc)
    assert datetime.fromisoformat(res_defer_2230["deferred_until"]) == expected_dec19_0630_utc
    assert len(client.sent) == 0

    # Repeated non-critical alert at 00:30 EAT Dec 19 keeps earlier deferred_until and merges payload
    eat_0030 = datetime(2026, 12, 19, 0, 30, tzinfo=EAT).astimezone(timezone.utc)
    res_repeat = await worker.process_fusion_event(
        _make_fusion_decision(
            hive_id="hive-night-1",
            status=EventDecisionStatus.VARROA_ACTION,
            severity=AlertSeverity.URGENT_SMS,
        ),
        now_utc=eat_0030,
    )
    assert res_repeat["status"] == "deferred_quiet_hours"
    assert datetime.fromisoformat(res_repeat["deferred_until"]) == expected_dec19_0630_utc

    # 2. Separate alert arriving at 00:30 EAT Dec 19 -> deferred to SAME DAY 06:30 EAT (Dec 19 03:30 UTC)
    res_defer_0030 = await worker.process_fusion_event(
        _make_fusion_decision(
            hive_id="hive-night-2",
            status=EventDecisionStatus.WATCH_LIST,
            severity=AlertSeverity.WATCH_LIST,
        ),
        now_utc=eat_0030,
    )
    assert res_defer_0030["status"] == "deferred_quiet_hours"
    assert datetime.fromisoformat(res_defer_0030["deferred_until"]) == expected_dec19_0630_utc

    # 3. CRITICAL alert at 22:30 EAT bypasses quiet hours and dispatches immediately!
    crit_night = _make_fusion_decision(
        hive_id="hive-night-crit",
        status=EventDecisionStatus.ROBBING_CRITICAL,
        severity=AlertSeverity.CRITICAL_SMS,
    )
    res_crit = await worker.process_fusion_event(crit_night, now_utc=eat_2230)
    assert res_crit["status"] == "dispatched"
    assert res_crit["delivery_mode"] == "utility_template"
    assert len(client.sent) == 1
    assert client.sent[0]["kind"] == "utility_template"
    assert client.sent[0]["template_name"] == "ceba_hive_critical_alert"

    # 4. Before 06:30 EAT (06:00 EAT), flush returns nothing
    eat_0600 = datetime(2026, 12, 19, 6, 0, tzinfo=EAT).astimezone(timezone.utc)
    assert await worker.flush_deferred_digest(now_utc=eat_0600) == []

    # 5. At 06:30 EAT, flush dispatches both deferred hives atomically and clears deferral
    flushed = await worker.flush_deferred_digest(now_utc=expected_dec19_0630_utc)
    assert len(flushed) == 2
    assert len(client.sent) == 3  # 1 critical + 2 flushed

    # Second flush at same time sends nothing (atomic pop)
    assert await worker.flush_deferred_digest(now_utc=expected_dec19_0630_utc) == []

    # Flushed alerts also armed 12h cooldown
    res_post_flush = await worker.process_fusion_event(adv_night, now_utc=expected_dec19_0630_utc + timedelta(hours=1))
    assert res_post_flush["status"] == "suppressed_cooldown"

    # 6. run_daily_digest sends daily apiary brief + flushes any deferred alerts
    digest_res = await worker.run_daily_digest(
        briefs=[
            {
                "wa_id": "254712345678",
                "farmer_id": farmer_id,
                "language": "en",
                "date_label": "2026-12-19",
                "hive_count": "6",
                "alert_count": "1",
                "weather_summary": "Warm 24C, light breeze",
            }
        ],
        now_utc=expected_dec19_0630_utc,
    )
    assert digest_res["briefs_sent"] == 1
    assert any(m.get("template_name") == "ceba_daily_apiary_brief" for m in client.sent)


@pytest.mark.asyncio
async def test_proactive_worker_24h_window_vs_template_and_unverified_skip() -> None:
    repo = WhatsAppV27Repository()
    client = StubWhatsAppClient()
    farmer_open = str(uuid.uuid4())
    farmer_expired = str(uuid.uuid4())

    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)  # 13:00 EAT
    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=farmer_open,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=10),  # open (<24h)
    )
    await repo.upsert_session(
        wa_id="254722222222",
        farmer_id=farmer_expired,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=25),  # expired (>=24h)
    )

    hive_map = {"hive-open": farmer_open, "hive-expired": farmer_expired}
    worker = ProactiveWorker(
        repo=repo,
        client=client,
        hive_farmer_resolver=lambda hid: _async_val(hive_map.get(hid)),
    )

    # Open 24h window -> interactive_buttons (<=3 buttons) or free_form_24h
    r_open = await worker.process_fusion_event(
        _make_fusion_decision(hive_id="hive-open", severity=AlertSeverity.CRITICAL_SMS),
        now_utc=now_utc,
    )
    assert r_open["status"] == "dispatched"
    assert r_open["delivery_mode"] in {"interactive_24h", "free_form_24h"}
    assert client.sent[-1]["kind"] in {"interactive_buttons", "text"}
    if client.sent[-1]["kind"] == "interactive_buttons":
        assert 1 <= len(client.sent[-1]["buttons"]) <= 3

    # Expired 24h window -> utility_template
    r_exp = await worker.process_fusion_event(
        _make_fusion_decision(hive_id="hive-expired", severity=AlertSeverity.CRITICAL_SMS),
        now_utc=now_utc,
    )
    assert r_exp["status"] == "dispatched"
    assert r_exp["delivery_mode"] == "utility_template"
    assert client.sent[-1]["kind"] == "utility_template"

    # Unverified / unmapped hive -> no_verified_session
    r_unknown = await worker.process_fusion_event(
        _make_fusion_decision(hive_id="hive-unknown", severity=AlertSeverity.CRITICAL_SMS),
        now_utc=now_utc,
    )
    assert r_unknown["status"] == "no_verified_session"


@pytest.mark.asyncio
async def test_proactive_worker_send_failed_does_not_record_cooldown() -> None:
    repo = WhatsAppV27Repository()
    failing_client = StubWhatsAppClient(return_error=True)
    farmer_id = str(uuid.uuid4())
    now_utc = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)

    await repo.upsert_session(
        wa_id="254733333333",
        farmer_id=farmer_id,
        verified=True,
        last_inbound_at=now_utc - timedelta(hours=1),
    )

    worker = ProactiveWorker(
        repo=repo,
        client=failing_client,
        hive_farmer_resolver=lambda _hid: _async_val(farmer_id),
    )
    ev = _make_fusion_decision(
        hive_id="hive-fail-1",
        status=EventDecisionStatus.SWARM_URGENT,
        severity=AlertSeverity.CRITICAL_SMS,
    )

    res = await worker.process_fusion_event(ev, now_utc=now_utc)
    assert res["status"] == "send_failed"
    assert await repo.is_in_cooldown(
        farmer_id=farmer_id,
        hive_id="hive-fail-1",
        alert_type="swarm_urgent",
        now_utc=now_utc,
    ) is False

    # Retry succeeds once provider recovers (not blocked by a false cooldown)
    failing_client.return_error = False
    retry_res = await worker.process_fusion_event(ev, now_utc=now_utc + timedelta(minutes=1))
    assert retry_res["status"] == "dispatched"


async def _async_val(v: Any) -> Any:
    return v
