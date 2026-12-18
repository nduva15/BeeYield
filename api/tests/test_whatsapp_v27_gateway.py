"""
Black-box acceptance & integration tests for the Vercel Serverless WhatsApp v27.0
Gateway (`api/_whatsapp_v27_gateway.py` + `api/index.py`).

Covers:
  - `.vercelignore` self-containment invariant (zero `/backend` imports in `api/_whatsapp_v27_gateway.py`)
  - GET `/whatsapp/webhook` verification handshake & strict CORS headers
  - POST `/whatsapp/webhook` fail-closed `X-Hub-Signature-256`, normalization of all 5 types,
    status/malformed skipping, `wamid` deduplication, and `ceba.events` topic publishing
  - Backwards compatibility of legacy `/api/v1/whatsapp/webhook` on `api.index:app`
"""

from __future__ import annotations

import ast
import hashlib
import hmac
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional

from fastapi.testclient import TestClient
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._whatsapp_v27_gateway as gw_mod  # noqa: E402
from api.index import app as vercel_app  # noqa: E402


def _sign(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _payload(
    *,
    messages: Optional[List[Dict[str, Any]]] = None,
    statuses: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    val: Dict[str, Any] = {
        "messaging_product": "whatsapp",
        "metadata": {"display_phone_number": "+254700000001", "phone_number_id": "100200300"},
        "contacts": [{"profile": {"name": "Juma Otieno"}, "wa_id": "254712345678"}],
    }
    if messages is not None:
        val["messages"] = messages
    if statuses is not None:
        val["statuses"] = statuses
    return {
        "object": "whatsapp_business_account",
        "entry": [{"id": "waba_1", "changes": [{"field": "messages", "value": val}]}],
    }


class FakeGatewayPublisher:
    def __init__(self) -> None:
        self.published: List[Dict[str, Any]] = []

    async def publish_batch(self, events: List[Dict[str, Any]]) -> int:
        self.published.extend(events)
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
        ex = FakeAMQPExchange(name=name, exchange_type=ex_type, durable=durable)
        self.exchanges[name] = ex
        return ex


@pytest.fixture
def gateway_client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "vercel-verify-tok")
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "vercel-app-secret")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    pub = FakeGatewayPublisher()
    store = gw_mod.InMemoryWhatsAppV27Store()
    gw_mod.set_whatsapp_v27_gateway_deps(publisher=pub, store=store)
    yield TestClient(vercel_app), pub
    gw_mod.set_whatsapp_v27_gateway_deps(publisher=None, store=None)


# ------------------------------------------------------------------------------
# 1. Self-Contained `.vercelignore` Invariant
# ------------------------------------------------------------------------------


def test_gateway_module_has_zero_backend_imports() -> None:
    gw_path = REPO_ROOT / "api" / "_whatsapp_v27_gateway.py"
    assert gw_path.exists()
    tree = ast.parse(gw_path.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                assert not alias.name.startswith("backend"), f"Forbidden backend import: {alias.name}"
                assert not alias.name.startswith("app."), f"Forbidden backend app import: {alias.name}"
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            assert not mod.startswith("backend"), f"Forbidden backend import: {mod}"
            assert mod != "app" and not mod.startswith("app."), f"Forbidden backend app import: {mod}"


# ------------------------------------------------------------------------------
# 2. GET /whatsapp/webhook & Strict CORS Headers
# ------------------------------------------------------------------------------


def test_vercel_gateway_get_verification_and_strict_cors(gateway_client) -> None:
    client, _ = gateway_client

    ok = client.get(
        "/whatsapp/webhook",
        params={"hub.mode": "subscribe", "hub.verify_token": "vercel-verify-tok", "hub.challenge": "ch_12345"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert ok.status_code == 200
    assert ok.text == "ch_12345"
    assert ok.headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert ok.headers["Access-Control-Allow-Origin"] != "*"

    bad = client.get(
        "/whatsapp/webhook",
        params={"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "ch_12345"},
        headers={"Origin": "http://localhost:5173"},
    )
    assert bad.status_code == 403
    assert bad.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"


# ------------------------------------------------------------------------------
# 3. POST /whatsapp/webhook Security, Normalization & Deduplication
# ------------------------------------------------------------------------------


def test_vercel_gateway_post_security_and_status_skip(
    gateway_client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, pub = gateway_client
    raw = json.dumps(_payload(messages=[{"id": "wamid.v.1", "from": "254712345678", "type": "text", "text": {"body": "Hi"}}])).encode("utf-8")

    # Invalid signature -> 401 with strict CORS
    r401 = client.post(
        "/whatsapp/webhook",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-Hub-Signature-256": "sha256=bad",
            "Origin": "https://evil.example.com",
        },
    )
    assert r401.status_code == 401
    assert r401.headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"

    # Empty secret -> fail-closed 401
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "")
    r_empty = client.post(
        "/whatsapp/webhook",
        content=raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("vercel-app-secret", raw)},
    )
    assert r_empty.status_code == 401

    monkeypatch.setenv("WHATSAPP_APP_SECRET", "vercel-app-secret")
    # Status-only callback -> 200, queued=0
    status_raw = json.dumps(_payload(statuses=[{"id": "wamid.st.1", "status": "read"}])).encode("utf-8")
    r_st = client.post(
        "/whatsapp/webhook",
        content=status_raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("vercel-app-secret", status_raw)},
    )
    assert r_st.status_code == 200
    assert r_st.json()["queued"] == 0
    assert pub.published == []


@pytest.mark.parametrize(
    ("msg", "expected_type", "expected_rk"),
    [
        ({"id": "wamid.gw.txt", "from": "254712345678", "type": "text", "text": {"body": "Mzinga"}}, "text", "whatsapp.inbound.text"),
        ({"id": "wamid.gw.aud", "from": "254712345678", "type": "audio", "audio": {"id": "a1", "mime_type": "audio/ogg"}}, "audio", "whatsapp.inbound.audio"),
        ({"id": "wamid.gw.img", "from": "254712345678", "type": "image", "image": {"id": "i1", "mime_type": "image/jpeg", "caption": "Brood"}}, "image", "whatsapp.inbound.image"),
        (
            {
                "id": "wamid.gw.int",
                "from": "254712345678",
                "type": "interactive",
                "interactive": {"type": "button_reply", "button_reply": {"id": "ack", "title": "Inspecting Now"}},
            },
            "interactive",
            "whatsapp.inbound.interactive",
        ),
        (
            {
                "id": "wamid.gw.btn",
                "from": "254712345678",
                "type": "button",
                "button": {"payload": "ALERT_ACK_INSPECT", "text": "Inspecting Now"},
            },
            "button",
            "whatsapp.inbound.button",
        ),
    ],
)
def test_vercel_gateway_normalizes_and_deduplicates(
    gateway_client,
    msg: Dict[str, Any],
    expected_type: str,
    expected_rk: str,
) -> None:
    client, pub = gateway_client
    raw = json.dumps(_payload(messages=[msg])).encode("utf-8")
    headers = {"Content-Type": "application/json", "X-Hub-Signature-256": _sign("vercel-app-secret", raw)}

    first = client.post("/whatsapp/webhook", content=raw, headers=headers)
    assert first.status_code == 200
    assert first.json()["queued"] == 1
    assert expected_rk in first.json()["routing_keys"]
    assert len(pub.published) == 1
    assert pub.published[0]["message_type"] == expected_type
    assert pub.published[0]["routing_key"] == expected_rk

    dup = client.post("/whatsapp/webhook", content=raw, headers=headers)
    assert dup.status_code == 200
    assert dup.json()["queued"] == 0
    assert dup.json()["deduplicated"] == 1
    assert len(pub.published) == 1


@pytest.mark.asyncio
async def test_vercel_gateway_topic_publisher_and_legacy_route_preserved() -> None:
    # Verify gateway's RabbitMQ publisher class uses ceba.events topic & delivery_mode=2
    channel = FakeAMQPChannel()
    pub_cls = getattr(gw_mod, "LazyRabbitMQPublisher", None) or getattr(gw_mod, "RabbitMQPublisher", None)
    assert pub_cls is not None
    pub = pub_cls(channel=channel)
    count = await pub.publish_batch(
        [{"wamid": "wamid.gw.rmq.1", "wa_id": "254712345678", "message_type": "text", "routing_key": "whatsapp.inbound.text"}]
    )
    assert count == 1
    ex = channel.exchanges["ceba.events"]
    assert ex.exchange_type == "topic"
    assert ex.durable is True
    assert ex.published[0]["routing_key"] == "whatsapp.inbound.text"
    msg = ex.published[0]["message"]
    dm = getattr(msg, "delivery_mode", None)
    assert getattr(dm, "value", dm) == 2

    # Legacy /api/v1/whatsapp/webhook remains registered on api.index:app
    paths = {getattr(r, "path", "") for r in vercel_app.routes}
    assert "/whatsapp/webhook" in paths
    assert "/api/v1/whatsapp/webhook" in paths
