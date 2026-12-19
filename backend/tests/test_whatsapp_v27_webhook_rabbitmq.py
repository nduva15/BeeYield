"""
Black-box acceptance & integration tests for WhatsApp Cloud API v27.0 Webhook,
RabbitMQ `ceba.events` Topic Publisher, and PostgreSQL v27 Migration (R1 & R2).

Covers:
  - GET `/whatsapp/webhook` verification handshake (200 / 403 fail-closed)
  - POST `/whatsapp/webhook` X-Hub-Signature-256 HMAC verification (401 fail-closed)
  - Status-only callback skipping & malformed message skipping
  - Sequential & concurrent `wamid` deduplication (`wa_message_dedup`)
  - Inbound normalization (`text`, `audio`/`voice`, `image`, `interactive` button/list, `button`)
  - Non-blocking immediate HTTP 200 before slow background RabbitMQ publish
  - `RabbitMQPublisher` `ceba.events` topic exchange (`delivery_mode=2`, `whatsapp.inbound.<type>`)
  - `wa_farmer_sessions` inbound 24h window touch
  - App wiring on both `backend.main:app` and `backend.app.main:app`
  - PostgreSQL migration schema, constraints, indexes, and strict RLS audit
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
from pathlib import Path
import re
import time
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

from app.api.api_v1.endpoints.whatsapp_webhook import (
    router as whatsapp_webhook_router,
    set_whatsapp_webhook_deps,
)
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.rabbitmq_publisher import RabbitMQPublisher


REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261218060000_whatsapp_v27_sessions_dedup_cooldowns.sql"
)


def _sign(secret: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def _meta_webhook_payload(
    *,
    messages: Optional[List[Dict[str, Any]]] = None,
    statuses: Optional[List[Dict[str, Any]]] = None,
    contacts: Optional[List[Dict[str, Any]]] = None,
    phone_number_id: str = "100200300400",
) -> Dict[str, Any]:
    value: Dict[str, Any] = {
        "messaging_product": "whatsapp",
        "metadata": {
            "display_phone_number": "+254700000001",
            "phone_number_id": phone_number_id,
        },
    }
    if contacts is not None:
        value["contacts"] = contacts
    if messages is not None:
        value["messages"] = messages
    if statuses is not None:
        value["statuses"] = statuses
    return {
        "object": "whatsapp_business_account",
        "entry": [
            {
                "id": "waba_1",
                "changes": [{"field": "messages", "value": value}],
            }
        ],
    }


class RecordingPublisher:
    """In-memory test double recording all published events."""

    def __init__(self, *, delay_seconds: float = 0.0) -> None:
        self.delay_seconds = delay_seconds
        self.events: List[Dict[str, Any]] = []
        self.publish_started_at: Optional[float] = None
        self.publish_finished_at: Optional[float] = None

    async def publish_batch(self, events: List[Dict[str, Any]]) -> int:
        self.publish_started_at = time.monotonic()
        if self.delay_seconds > 0:
            await asyncio.sleep(self.delay_seconds)
        self.events.extend(events)
        self.publish_finished_at = time.monotonic()
        return len(events)


class FakeAMQPExchange:
    def __init__(self, name: str, exchange_type: str, durable: bool) -> None:
        self.name = name
        self.exchange_type = exchange_type
        self.durable = durable
        self.published: List[Dict[str, Any]] = []

    async def publish(self, message: Any, *, routing_key: str) -> None:
        self.published.append({"message": message, "routing_key": routing_key})


class FakeAMQPChannel:
    def __init__(self) -> None:
        self.exchanges: Dict[str, FakeAMQPExchange] = {}

    async def declare_exchange(
        self,
        name: str,
        type: Any = "topic",
        durable: bool = True,
        **_: Any,
    ) -> FakeAMQPExchange:
        ex_type = getattr(type, "value", str(type))
        exchange = FakeAMQPExchange(name=name, exchange_type=ex_type, durable=durable)
        self.exchanges[name] = exchange
        return exchange


@pytest.fixture
def webhook_env(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "beeyield-verify-secret-2026")
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "meta-app-secret-2026")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    repo = WhatsAppV27Repository()
    publisher = RecordingPublisher()
    app = FastAPI()
    app.include_router(whatsapp_webhook_router)
    app.state.whatsapp_v27_repo = repo
    app.state.whatsapp_v27_publisher = publisher
    set_whatsapp_webhook_deps(publisher=None, repo=None)
    yield SimpleNamespace(app=app, client=TestClient(app), repo=repo, publisher=publisher)
    set_whatsapp_webhook_deps(publisher=None, repo=None)


# ------------------------------------------------------------------------------
# 1. GET /whatsapp/webhook Handshake
# ------------------------------------------------------------------------------


def test_get_webhook_verification_valid_and_invalid(
    webhook_env: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client: TestClient = webhook_env.client

    ok = client.get(
        "/whatsapp/webhook",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "beeyield-verify-secret-2026",
            "hub.challenge": "987654321",
        },
    )
    assert ok.status_code == 200
    assert ok.text == "987654321"

    bad_token = client.get(
        "/whatsapp/webhook",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "wrong-token",
            "hub.challenge": "987654321",
        },
    )
    assert bad_token.status_code == 403
    assert "beeyield-verify-secret-2026" not in bad_token.text

    bad_mode = client.get(
        "/whatsapp/webhook",
        params={
            "hub.mode": "unsubscribe",
            "hub.verify_token": "beeyield-verify-secret-2026",
            "hub.challenge": "987654321",
        },
    )
    assert bad_mode.status_code == 403

    monkeypatch.delenv("WHATSAPP_VERIFY_TOKEN", raising=False)
    unconfigured = client.get(
        "/whatsapp/webhook",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "",
            "hub.challenge": "987654321",
        },
    )
    assert unconfigured.status_code == 403


# ------------------------------------------------------------------------------
# 2. POST /whatsapp/webhook Signature Verification & Error Handling
# ------------------------------------------------------------------------------


def test_post_webhook_signature_fail_closed(
    webhook_env: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client: TestClient = webhook_env.client
    body = json.dumps(
        _meta_webhook_payload(
            messages=[{"id": "wamid.sig.1", "from": "254712345678", "type": "text", "text": {"body": "Hi"}}]
        )
    ).encode("utf-8")

    # Missing header -> 401
    r_missing = client.post("/whatsapp/webhook", content=body, headers={"Content-Type": "application/json"})
    assert r_missing.status_code == 401

    # Wrong signature -> 401
    r_bad = client.post(
        "/whatsapp/webhook",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=" + ("0" * 64)},
    )
    assert r_bad.status_code == 401

    # Missing sha256= prefix -> 401
    raw_hex = hmac.new(b"meta-app-secret-2026", body, hashlib.sha256).hexdigest()
    r_no_prefix = client.post(
        "/whatsapp/webhook",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": raw_hex},
    )
    assert r_no_prefix.status_code == 401

    # Empty WHATSAPP_APP_SECRET -> fail-closed 401 even with valid-looking sig
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "")
    r_empty_secret = client.post(
        "/whatsapp/webhook",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("meta-app-secret-2026", body)},
    )
    assert r_empty_secret.status_code == 401
    assert webhook_env.publisher.events == []

    # Invalid JSON with valid signature -> 400
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "meta-app-secret-2026")
    bad_json = b"{not-json"
    r_bad_json = client.post(
        "/whatsapp/webhook",
        content=bad_json,
        headers={"Content-Type": "application/json", "x-hub-signature-256": _sign("meta-app-secret-2026", bad_json)},
    )
    assert r_bad_json.status_code == 400


# ------------------------------------------------------------------------------
# 3. Inbound Event Normalization (All 5 Types) + Status & Malformed Skipping
# ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw_msg", "expected_type", "expected_routing_key", "expected_text"),
    [
        (
            {
                "id": "wamid.text.1",
                "from": "254712345678",
                "timestamp": "1766000000",
                "type": "text",
                "text": {"body": "Hali ya mzinga KIB-01"},
            },
            "text",
            "whatsapp.inbound.text",
            "Hali ya mzinga KIB-01",
        ),
        (
            {
                "id": "wamid.audio.1",
                "from": "254712345678",
                "timestamp": "1766000001",
                "type": "audio",
                "audio": {"id": "media_aud_1", "mime_type": "audio/ogg; codecs=opus", "sha256": "abc123", "voice": True},
            },
            "audio",
            "whatsapp.inbound.audio",
            None,
        ),
        (
            {
                "id": "wamid.voice.1",
                "from": "254712345678",
                "timestamp": "1766000002",
                "type": "voice",
                "voice": {"id": "media_voice_1", "mime_type": "audio/ogg", "sha256": "def456"},
            },
            "audio",
            "whatsapp.inbound.audio",
            None,
        ),
        (
            {
                "id": "wamid.image.1",
                "from": "254712345678",
                "timestamp": "1766000003",
                "type": "image",
                "image": {"id": "media_img_1", "mime_type": "image/jpeg", "sha256": "img789", "caption": "Comb check"},
            },
            "image",
            "whatsapp.inbound.image",
            "Comb check",
        ),
        (
            {
                "id": "wamid.inter.btn.1",
                "from": "254712345678",
                "timestamp": "1766000004",
                "type": "interactive",
                "interactive": {
                    "type": "button_reply",
                    "button_reply": {"id": "ack_inspecting", "title": "Inspecting Now"},
                },
            },
            "interactive",
            "whatsapp.inbound.interactive",
            "Inspecting Now",
        ),
        (
            {
                "id": "wamid.inter.list.1",
                "from": "254712345678",
                "timestamp": "1766000005",
                "type": "interactive",
                "interactive": {
                    "type": "list_reply",
                    "list_reply": {
                        "id": "hive_kib_02",
                        "title": "Hive KIB-02",
                        "description": "Upper apiary stand",
                    },
                },
            },
            "interactive",
            "whatsapp.inbound.interactive",
            "Hive KIB-02",
        ),
        (
            {
                "id": "wamid.btn.1",
                "from": "254712345678",
                "timestamp": "1766000006",
                "type": "button",
                "button": {"payload": "ALERT_ACK_INSPECT", "text": "Inspecting Now"},
            },
            "button",
            "whatsapp.inbound.button",
            "Inspecting Now",
        ),
    ],
)
def test_post_webhook_normalizes_all_message_types(
    webhook_env: SimpleNamespace,
    raw_msg: Dict[str, Any],
    expected_type: str,
    expected_routing_key: str,
    expected_text: Optional[str],
) -> None:
    payload = _meta_webhook_payload(
        messages=[raw_msg],
        contacts=[{"profile": {"name": "Amina Wanjiku"}, "wa_id": "254712345678"}],
    )
    body = json.dumps(payload).encode("utf-8")
    resp = webhook_env.client.post(
        "/whatsapp/webhook",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("meta-app-secret-2026", body)},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "accepted"
    assert data["queued"] == 1
    assert data["deduplicated"] == 0
    assert expected_routing_key in data["routing_keys"]

    assert len(webhook_env.publisher.events) == 1
    ev = webhook_env.publisher.events[0]
    assert ev["wamid"] == raw_msg["id"]
    assert ev["wa_id"] == "254712345678"
    assert ev["phone_e164"] == "+254712345678"
    assert ev["profile_name"] == "Amina Wanjiku"
    assert ev["message_type"] == expected_type
    assert ev["routing_key"] == expected_routing_key
    assert ev["text"] == expected_text

    if expected_type in {"audio", "image"}:
        assert ev["media"]["media_id"]
        assert ev["media"]["mime_type"]
    if raw_msg["type"] == "interactive":
        assert ev["interactive"]["subtype"] in {"button_reply", "list_reply"}
        assert ev["interactive"]["id"]
    if raw_msg["type"] == "button":
        assert ev["button"]["payload"] == "ALERT_ACK_INSPECT"


def test_post_webhook_skips_status_only_and_malformed_messages(webhook_env: SimpleNamespace) -> None:
    # Status-only callback
    status_body = json.dumps(
        _meta_webhook_payload(
            statuses=[{"id": "wamid.status.1", "status": "delivered", "recipient_id": "254712345678"}]
        )
    ).encode("utf-8")
    r_status = webhook_env.client.post(
        "/whatsapp/webhook",
        content=status_body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("meta-app-secret-2026", status_body)},
    )
    assert r_status.status_code == 200
    status_json = r_status.json()
    assert status_json["queued"] == 0
    assert status_json["statuses_ignored"] == 1
    assert webhook_env.publisher.events == []

    # Malformed entries alongside one valid message
    mixed_body = json.dumps(
        _meta_webhook_payload(
            messages=[
                "not-a-dict",  # type: ignore[list-item]
                {"from": "254712345678", "type": "text", "text": {"body": "missing id"}},
                {"id": "wamid.no_from", "type": "text", "text": {"body": "missing from"}},
                {"id": "wamid.valid.99", "from": "+254 712 345 678", "type": "text", "text": {"body": "Valid"}},
            ]
        )
    ).encode("utf-8")
    r_mixed = webhook_env.client.post(
        "/whatsapp/webhook",
        content=mixed_body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("meta-app-secret-2026", mixed_body)},
    )
    assert r_mixed.status_code == 200
    mixed_json = r_mixed.json()
    assert mixed_json["queued"] == 1
    assert mixed_json["skipped"] >= 3
    assert len(webhook_env.publisher.events) == 1
    assert webhook_env.publisher.events[0]["wamid"] == "wamid.valid.99"


# ------------------------------------------------------------------------------
# 4. wamid Deduplication & 24h Session Window Touch
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_wamid_deduplication_sequential_and_concurrent(webhook_env: SimpleNamespace) -> None:
    repo: WhatsAppV27Repository = webhook_env.repo
    farmer_id = str(uuid.uuid4())
    user_id = str(uuid.uuid4())
    await repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        user_id=user_id,
        preferred_language="sw",
        verified=True,
        last_inbound_at=None,
    )

    body = json.dumps(
        _meta_webhook_payload(
            messages=[
                {
                    "id": "wamid.dedup.seq.1",
                    "from": "254712345678",
                    "type": "text",
                    "text": {"body": "Check hive"},
                }
            ]
        )
    ).encode("utf-8")
    headers = {"Content-Type": "application/json", "X-Hub-Signature-256": _sign("meta-app-secret-2026", body)}

    first = webhook_env.client.post("/whatsapp/webhook", content=body, headers=headers)
    second = webhook_env.client.post("/whatsapp/webhook", content=body, headers=headers)
    assert first.status_code == 200 and first.json()["queued"] == 1
    assert second.status_code == 200 and second.json()["queued"] == 0 and second.json()["deduplicated"] == 1
    assert len(webhook_env.publisher.events) == 1

    # Inbound webhook should have touched existing verified session's 24h window
    sess = await repo.get_session_by_wa_id("254712345678")
    assert sess is not None
    assert sess["last_inbound_at"] is not None
    assert sess["window_expires_at"] is not None

    # Unknown wa_id touch returns None cleanly without error
    assert await repo.touch_inbound_window("254799999999") is None

    # Concurrent claim_wamid must only grant ownership to 1 caller
    results = await asyncio.gather(
        *[
            repo.claim_wamid(wamid="wamid.concurrent.1", wa_id="254712345678", message_type="text")
            for _ in range(10)
        ]
    )
    assert results.count(True) == 1
    assert results.count(False) == 9


@pytest.mark.asyncio
async def test_supabase_claim_wamid_500_raises_and_webhook_returns_503(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "meta-app-secret-2026")

    def handler(request: httpx.Request) -> httpx.Response:
        if "wa_farmer_sessions" in str(request.url):
            return httpx.Response(200, json=[])
        if "wa_message_dedup" in str(request.url):
            return httpx.Response(500, json={"message": "postgres connection error"})
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as hc:
        repo = WhatsAppV27Repository(
            in_memory=False,
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="srv-test-key",
            http_client=hc,
        )
        with pytest.raises(httpx.HTTPStatusError):
            await repo.claim_wamid(
                wamid="wamid.supabase.err.1",
                wa_id="254712345678",
                message_type="text",
            )

        publisher = RecordingPublisher()
        app = FastAPI()
        app.include_router(whatsapp_webhook_router)
        app.state.whatsapp_v27_repo = repo
        app.state.whatsapp_v27_publisher = publisher

        body = json.dumps(
            _meta_webhook_payload(
                messages=[
                    {
                        "id": "wamid.supabase.err.2",
                        "from": "254712345678",
                        "type": "text",
                        "text": {"body": "Need help"},
                    }
                ]
            )
        ).encode("utf-8")

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as api_client:
            resp = await api_client.post(
                "/whatsapp/webhook",
                content=body,
                headers={
                    "Content-Type": "application/json",
                    "X-Hub-Signature-256": _sign("meta-app-secret-2026", body),
                },
            )
        assert resp.status_code == 503
        assert publisher.events == []


# ------------------------------------------------------------------------------
# 5. Immediate HTTP 200 (Non-Blocking Background Publish)
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_post_webhook_returns_http_200_before_slow_publisher_completes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "meta-app-secret-2026")
    slow_pub = RecordingPublisher(delay_seconds=0.35)
    repo = WhatsAppV27Repository()
    app = FastAPI()
    app.include_router(whatsapp_webhook_router)
    app.state.whatsapp_v27_repo = repo
    app.state.whatsapp_v27_publisher = slow_pub

    body = json.dumps(
        _meta_webhook_payload(
            messages=[{"id": "wamid.slow.1", "from": "254712345678", "type": "text", "text": {"body": "Urgent"}}]
        )
    ).encode("utf-8")

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/whatsapp/webhook",
        "raw_path": b"/whatsapp/webhook",
        "query_string": b"",
        "headers": [
            (b"content-type", b"application/json"),
            (b"x-hub-signature-256", _sign("meta-app-secret-2026", body).encode("utf-8")),
            (b"content-length", str(len(body)).encode("utf-8")),
        ],
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    sent_status: Optional[int] = None
    body_sent_at: Optional[float] = None
    body_delivered = False

    async def receive() -> Dict[str, Any]:
        nonlocal body_delivered
        if not body_delivered:
            body_delivered = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message: Dict[str, Any]) -> None:
        nonlocal sent_status, body_sent_at
        if message["type"] == "http.response.start":
            sent_status = message["status"]
        elif message["type"] == "http.response.body" and not message.get("more_body", False):
            body_sent_at = time.monotonic()

    await app(scope, receive, send)

    assert sent_status == 200
    assert body_sent_at is not None
    assert slow_pub.publish_finished_at is not None
    # HTTP 200 response body MUST be sent before the 0.35s background RabbitMQ publish completes
    assert body_sent_at < slow_pub.publish_finished_at
    assert len(slow_pub.events) == 1


# ------------------------------------------------------------------------------
# 6. RabbitMQPublisher `ceba.events` Topic Exchange Test Double
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_rabbitmq_publisher_topic_exchange_and_persistent_delivery() -> None:
    fake_channel = FakeAMQPChannel()
    publisher = RabbitMQPublisher(channel=fake_channel)

    events = [
        {
            "event_id": str(uuid.uuid4()),
            "wamid": "wamid.rmq.text.1",
            "wa_id": "254712345678",
            "message_type": "text",
            "routing_key": "whatsapp.inbound.text",
            "text": "Status check",
        },
        {
            "event_id": str(uuid.uuid4()),
            "wamid": "wamid.rmq.audio.1",
            "wa_id": "254712345678",
            "message_type": "audio",
            "routing_key": "whatsapp.inbound.audio",
            "media": {"media_id": "aud_1", "mime_type": "audio/ogg"},
        },
    ]

    published_count = await publisher.publish_batch(events)
    assert published_count == 2
    assert "ceba.events" in fake_channel.exchanges
    ex = fake_channel.exchanges["ceba.events"]
    assert ex.exchange_type == "topic"
    assert ex.durable is True
    assert [item["routing_key"] for item in ex.published] == [
        "whatsapp.inbound.text",
        "whatsapp.inbound.audio",
    ]

    for item, src in zip(ex.published, events, strict=True):
        msg = item["message"]
        delivery_mode = getattr(msg, "delivery_mode", None)
        mode_val = getattr(delivery_mode, "value", delivery_mode)
        assert mode_val == 2
        assert getattr(msg, "content_type", None) == "application/json"
        assert getattr(msg, "message_id", None) == src["wamid"]
        headers = getattr(msg, "headers", {})
        assert headers.get("wamid") == src["wamid"]
        assert headers.get("wa_id") == src["wa_id"]
        decoded = json.loads(msg.body.decode("utf-8"))
        assert decoded["wamid"] == src["wamid"]

    # Unconfigured RABBITMQ_URL in-memory fallback never crashes
    stub_pub = RabbitMQPublisher(rabbitmq_url="")
    assert await stub_pub.publish_inbound_event(events[0]) is True


# ------------------------------------------------------------------------------
# 7. App Wiring Check (`backend.main:app` & `backend.app.main:app`)
# ------------------------------------------------------------------------------


def test_backend_apps_mount_whatsapp_webhook_route() -> None:
    import backend.main as root_backend_main
    import backend.app.main as inner_backend_main

    def _collect_route_paths(routes: Any, prefix: str = "") -> set[str]:
        collected: set[str] = set()
        for route in routes:
            path = getattr(route, "path", None)
            if isinstance(path, str) and path:
                collected.add(f"{prefix}{path}")
            # FastAPI >= 0.168 keeps included routers as `_IncludedRouter` wrappers
            # instead of flattening their routes directly into `app.routes`.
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

    for app_obj in (root_backend_main.app, inner_backend_main.app):
        paths = _collect_route_paths(app_obj.routes)
        assert "/whatsapp/webhook" in paths


# ------------------------------------------------------------------------------
# 8. PostgreSQL Migration Audit (`20261218060000_whatsapp_v27_sessions_dedup_cooldowns.sql`)
# ------------------------------------------------------------------------------


def test_postgres_migration_schema_constraints_and_strict_rls() -> None:
    assert MIGRATION_PATH.exists(), f"Missing migration: {MIGRATION_PATH}"
    sql = MIGRATION_PATH.read_text(encoding="utf-8")
    low = sql.lower()

    assert "begin;" in low
    assert "notify pgrst, 'reload schema';" in low
    assert "commit;" in low

    for table in ("wa_farmer_sessions", "wa_message_dedup", "wa_alert_cooldowns"):
        assert f"public.{table}" in low
        assert re.search(rf"alter\s+table\s+(?:if\s+exists\s+)?public\.{table}\s+enable\s+row\s+level\s+security", low)
        assert re.search(rf"alter\s+table\s+(?:if\s+exists\s+)?public\.{table}\s+force\s+row\s+level\s+security", low)
        assert re.search(rf"revoke\s+all\s+on\s+(?:table\s+)?public\.{table}\s+from\s+public,\s*anon", low)
        assert re.search(rf"grant\s+all\s+on\s+(?:table\s+)?public\.{table}\s+to\s+service_role", low)

    # Required columns & constraints on wa_farmer_sessions
    for col in (
        "wa_id",
        "farmer_id",
        "user_id",
        "phone_e164",
        "preferred_language",
        "verified",
        "last_inbound_at",
        "window_expires_at",
        "last_outbound_at",
        "session_state",
    ):
        assert col in low
    assert "preferred_language in ('en', 'sw', 'sheng', 'auto')" in low

    # Required columns & constraints on wa_message_dedup (system-only, no authenticated grant)
    for col in ("wamid", "wa_id", "message_type", "status", "payload_hash", "received_at", "processed_at", "expires_at"):
        assert col in low
    assert "wamid text primary key" in low
    assert "message_type in ('text', 'audio', 'image', 'interactive', 'button', 'location', 'unknown')" in low
    assert "status in ('accepted', 'published', 'processed', 'failed')" in low
    assert re.search(r"revoke\s+all\s+on\s+(?:table\s+)?public\.wa_message_dedup\s+from\s+public,\s*anon,\s*authenticated", low)

    # Required columns & unique constraint on wa_alert_cooldowns
    for col in ("hive_id", "alert_type", "severity", "last_sent_at", "cooldown_until", "deferred_until", "deferred_payload"):
        assert col in low
    assert "severity in ('critical', 'high', 'medium', 'low', 'advisory')" in low
    assert "unique (farmer_id, hive_id, alert_type)" in low

    # Strict InitPlan owner RLS policy (`(SELECT auth.uid()) = user_id`), no permissive authenticated/anon USING (true)
    assert "(select auth.uid()) = user_id" in low
    assert re.search(r"to\s+service_role\s+using\s*\(\s*true\s*\)", low)
    assert not re.search(r"to\s+(?:public|anon|authenticated)\s+using\s*\(\s*true\s*\)", low)
