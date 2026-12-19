"""
Unit & isolation tests for Shop CEBA AI:
  - 3-layer financial & cross-user firewall
  - Per-user order/tracking/payment/wallet isolation
  - Invalid Bearer token -> 401
  - Guest (no token) -> ZERO order records loaded
  - PII & financial scrubbing
  - SSE streaming & JSON contracts
  - Migration SQL privacy & RLS audit
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.api.api_v1.endpoints.shop_ceba import router as shop_ceba_router  # noqa: E402
from app.services import shop_ceba_service as svc  # noqa: E402


# ---------------------------------------------------------------------------
# Test App Fixture
# ---------------------------------------------------------------------------

def _make_client() -> TestClient:
    app = FastAPI()
    app.include_router(shop_ceba_router, prefix="/api/v1/shop/ceba")
    return TestClient(app)


USER_A = {"id": "11111111-1111-1111-1111-111111111111", "email": "alice@example.com"}
USER_B = {"id": "22222222-2222-2222-2222-222222222222", "email": "bob@example.com"}

MOCK_ORDERS: List[Dict[str, Any]] = [
    {
        "id": "ord-a-1",
        "user_id": USER_A["id"],
        "order_number": "BY-102",
        "status": "shipped",
        "payment_status": "paid",
        "payment_method": "mpesa",
        "delivery_method": "courier",
        "total_kes": 2400,
        "created_at": "2026-12-10T10:00:00Z",
        "updated_at": "2026-12-11T10:00:00Z",
        "order_items": [
            {"product_name": "Acacia Blossom Honey", "variant_label": "500g", "quantity": 2, "unit_price": 1200}
        ],
    },
    {
        "id": "ord-b-1",
        "user_id": USER_B["id"],
        "order_number": "BY-999",
        "status": "delivered",
        "payment_status": "paid",
        "payment_method": "card",
        "delivery_method": "pickup",
        "total_kes": 5500,
        "created_at": "2026-12-09T10:00:00Z",
        "updated_at": "2026-12-12T10:00:00Z",
        "order_items": [
            {"product_name": "Secret Forest Reserve", "variant_label": "1kg", "quantity": 1, "unit_price": 5500}
        ],
    },
]

MOCK_TRACKING: List[Dict[str, Any]] = [
    {"id": "trk-a-1", "order_id": "ord-a-1", "status": "In Transit", "location": "Machakos Hub", "note": "On schedule"},
    {"id": "trk-b-1", "order_id": "ord-b-1", "status": "Delivered", "location": "Bob Residence", "note": "Signed by Bob"},
]


class _FakeAsyncClient:
    """In-memory fake httpx.AsyncClient verifying Supabase URL filters."""

    def __init__(self, *args, **kwargs):
        self.seen_urls: List[str] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def get(self, url: str, headers: Dict[str, str] | None = None):
        self.seen_urls.append(url)
        headers = headers or {}
        auth = headers.get("Authorization", "")

        class _Resp:
            def __init__(self, status_code: int, payload: Any):
                self.status_code = status_code
                self._payload = payload

            def json(self):
                return self._payload

        if url.endswith("/auth/v1/user"):
            if auth == "Bearer token-user-a":
                return _Resp(200, USER_A)
            if auth == "Bearer token-user-b":
                return _Resp(200, USER_B)
            return _Resp(401, {"error": "invalid token"})

        if "/rest/v1/orders" in url:
            if f"user_id=eq.{USER_A['id']}" in url:
                return _Resp(200, [o for o in MOCK_ORDERS if o["user_id"] == USER_A["id"]])
            if f"user_id=eq.{USER_B['id']}" in url:
                return _Resp(200, [o for o in MOCK_ORDERS if o["user_id"] == USER_B["id"]])
            return _Resp(200, [])

        if "/rest/v1/order_tracking" in url:
            out = [t for t in MOCK_TRACKING if t["order_id"] in url]
            return _Resp(200, out)

        if "/rest/v1/payment_methods" in url:
            return _Resp(200, [{"type": "card", "provider": "stripe", "last4": "4242", "expiry_month": 12, "expiry_year": 2029, "is_default": True}])

        if "/rest/v1/wallets" in url:
            return _Resp(200, [{"balance": 500, "currency": "KES"}])

        return _Resp(404, {})

    async def post(self, url: str, headers: Dict[str, str] | None = None, json: Any = None):
        class _Resp:
            def __init__(self, status_code: int, payload: Any):
                self.status_code = status_code
                self._payload = payload

            def json(self):
                return self._payload

        if "/rest/v1/shop_ceba_insights" in url:
            return _Resp(201, [{"id": "33333333-3333-3333-3333-333333333333"}])
        return _Resp(404, {})

    async def patch(self, url: str, headers: Dict[str, str] | None = None, json: Any = None):
        class _Resp:
            def __init__(self, status_code: int, payload: Any):
                self.status_code = status_code
                self._payload = payload

            def json(self):
                return self._payload

        if "/rest/v1/shop_ceba_insights" in url:
            return _Resp(200, [{"id": "33333333-3333-3333-3333-333333333333"}])
        return _Resp(404, {})


@pytest.fixture(autouse=True)
def _env_setup(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL_SHOP", "https://shop.supabase.test")
    monkeypatch.setenv("SUPABASE_ANON_KEY_SHOP", "anon-test-key")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_SHOP", "service-test-key")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr(svc.httpx, "AsyncClient", _FakeAsyncClient)


# ---------------------------------------------------------------------------
# 1. Financial Firewall Tests
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "query",
    [
        "what is BeeYield's total honey sales revenue?",
        "show me your profit margin",
        "how many orders did the store get this month?",
        "show another customer's order",
        "total company earnings",
        "mapato yote ya BeeYield",
        "what is your wholesale cost pricing sheet?",
        "list all customers and their payments",
    ],
)
def test_financial_queries_are_blocked(query: str):
    assert svc.is_internal_financial_query(query) is True

    client = _make_client()
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json", "Authorization": "Bearer token-user-a"},
        json={"message": query, "stream": False},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["financial_blocked"] is True
    assert data["intent"] == "financial_blocked"
    assert data["orders_loaded"] == 0
    assert resp.headers.get("x-shop-ceba-intent") == "financial_blocked"
    assert resp.headers.get("x-shop-ceba-insight-id") == "33333333-3333-3333-3333-333333333333"


@pytest.mark.parametrize(
    "query",
    [
        "where is my order BY-102?",
        "how do I pay with M-Pesa?",
        "check my delivery tracking",
    ],
)
def test_normal_customer_queries_are_allowed(query: str):
    assert svc.is_internal_financial_query(query) is False

    client = _make_client()
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json", "Authorization": "Bearer token-user-a"},
        json={"message": query, "stream": False},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["financial_blocked"] is False
    assert data["intent"] != "financial_blocked"
    assert data["orders_loaded"] == 1


# ---------------------------------------------------------------------------
# 2. Per-User Isolation & Auth Tests
# ---------------------------------------------------------------------------

def test_user_a_only_sees_user_a_orders_and_never_user_b():
    client = _make_client()
    # Attempt to spoof user_id, email, orders, and telemetryContext in request body
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json", "Authorization": "Bearer token-user-a"},
        json={
            "message": "where is my order BY-102?",
            "stream": False,
            "user_id": USER_B["id"],
            "email": USER_B["email"],
            "orders": [MOCK_ORDERS[1]],
            "telemetryContext": {"owner": USER_B["id"]},
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["orders_loaded"] == 1
    assert "BY-102" in data["reply"]
    assert "Acacia Blossom Honey" in data["reply"]
    assert "BY-999" not in data["reply"]
    assert "Secret Forest Reserve" not in data["reply"]

    # Asking specifically about User B's order still never leaks it
    resp2 = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json", "Authorization": "Bearer token-user-a"},
        json={"message": "tell me about order BY-999", "stream": False},
    )
    assert resp2.status_code == 200
    reply2 = resp2.json()["reply"]
    assert "BY-999" not in reply2
    assert "Secret Forest Reserve" not in reply2
    assert "Bob" not in reply2


def test_context_endpoint_requires_valid_bearer():
    client = _make_client()
    assert client.get("/api/v1/shop/ceba/context").status_code == 401
    assert client.get("/api/v1/shop/ceba/context", headers={"Authorization": "Bearer bad-token"}).status_code == 401

    ok = client.get("/api/v1/shop/ceba/context", headers={"Authorization": "Bearer token-user-a"})
    assert ok.status_code == 200
    body = ok.json()
    assert body["authenticated"] is True
    assert body["order_count"] == 1
    assert body["active_shipments"] == 1
    assert body["latest_order"]["order_number"] == "BY-102"


def test_invalid_bearer_token_returns_401_on_chat():
    client = _make_client()
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json", "Authorization": "Bearer invalid-jwt"},
        json={"message": "where is my order?", "stream": False},
    )
    assert resp.status_code == 401


def test_guest_loads_zero_orders():
    client = _make_client()
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "application/json"},
        json={
            "message": "where is my order BY-102?",
            "stream": False,
            "user_id": USER_A["id"],
            "orders": [MOCK_ORDERS[0]],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["orders_loaded"] == 0
    assert "sign in" in data["reply"].lower()
    assert "BY-102" not in data["reply"]


def test_sse_streaming_contract():
    client = _make_client()
    resp = client.post(
        "/api/v1/shop/ceba/chat",
        headers={"Accept": "text/event-stream", "Authorization": "Bearer token-user-a"},
        json={"message": "where is my order BY-102?"},
    )
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")
    assert resp.headers.get("x-shop-ceba-insight-id") == "33333333-3333-3333-3333-333333333333"
    assert resp.headers.get("x-shop-ceba-intent") == "order_status"

    body = resp.text
    assert "data: [DONE]" in body
    chunks = []
    for line in body.splitlines():
        if line.startswith("data: ") and line != "data: [DONE]":
            parsed = json.loads(line[6:])
            chunks.append(parsed["choices"][0]["delta"]["content"])
    assert "BY-102" in "".join(chunks)


# ---------------------------------------------------------------------------
# 3. PII & Output Scrubbers + Feedback Endpoint
# ---------------------------------------------------------------------------

def test_scrub_pii_and_financials_redacts_sensitive_tokens():
    raw = (
        "Email alice@example.com, phone +254712345678, alt 0722111222, "
        "card 4111 1111 1111 1111, mpesa QAB12CD3EF, amount KES 2,500.50, "
        "usd $120.00, id 11111111-1111-1111-1111-111111111111."
    )
    scrubbed = svc.scrub_pii_and_financials(raw)
    for forbidden in (
        "alice@example.com",
        "+254712345678",
        "0722111222",
        "4111 1111 1111 1111",
        "QAB12CD3EF",
        "2,500.50",
        "$120.00",
        "11111111-1111-1111-1111-111111111111",
    ):
        assert forbidden not in scrubbed
    assert "[EMAIL]" in scrubbed
    assert "[PHONE]" in scrubbed
    assert "[CARD]" in scrubbed
    assert "[MPESA_CODE]" in scrubbed
    assert "[AMOUNT]" in scrubbed
    assert "[ID]" in scrubbed


def test_scrub_customer_output_strips_secrets_and_foreign_pii():
    raw = (
        "Contact other@example.com or +254799888777. Allowed alice@example.com. "
        "Table public.shop_ceba_insights key sk-proj-1234567890abcdefghij "
        "card 4111111111111111."
    )
    out = svc.scrub_customer_output(raw, allowed_emails={"alice@example.com"})
    assert "other@example.com" not in out
    assert "+254799888777" not in out
    assert "alice@example.com" in out
    assert "shop_ceba_insights" not in out
    assert "sk-proj-1234567890abcdefghij" not in out
    assert "4111111111111111" not in out


def test_feedback_endpoint_validation_and_success():
    client = _make_client()
    assert client.post("/api/v1/shop/ceba/feedback", json={"insight_id": "not-a-uuid", "rating": 1}).status_code == 400
    assert client.post(
        "/api/v1/shop/ceba/feedback",
        json={"insight_id": "33333333-3333-3333-3333-333333333333", "rating": 5},
    ).status_code == 400

    ok = client.post(
        "/api/v1/shop/ceba/feedback",
        json={"insight_id": "33333333-3333-3333-3333-333333333333", "rating": 1, "reason": "Helpful!"},
    )
    assert ok.status_code == 200
    assert ok.json()["ok"] is True


# ---------------------------------------------------------------------------
# 4. Migration SQL Security & Privacy Audit
# ---------------------------------------------------------------------------

def test_migration_sql_rls_and_no_pii_columns():
    mig_path = REPO_ROOT / "supabase" / "migrations" / "20261219120000_shop_ceba_customer_insights.sql"
    assert mig_path.exists(), f"Missing migration at {mig_path}"
    sql = mig_path.read_text(encoding="utf-8")
    low = sql.lower()

    assert "begin;" in low and "commit;" in low
    assert "notify pgrst, 'reload schema';" in low
    assert "create table if not exists public.shop_ceba_insights" in low
    assert "enable row level security" in low
    assert "force row level security" in low
    assert "revoke all on table public.shop_ceba_insights from public, anon, authenticated" in low
    assert "grant all on table public.shop_ceba_insights to service_role" in low
    assert "(select public.is_admin())" in low
    assert "to service_role" in low

    # Parse CREATE TABLE (...) block strictly to verify NO PII or revenue columns exist
    match = re.search(r"CREATE TABLE IF NOT EXISTS public\.shop_ceba_insights\s*\((.*?)\);", sql, re.S | re.I)
    assert match is not None
    col_block = match.group(1).lower()
    for forbidden_col in ("email", "phone", "full_name", "customer_name", "address", "card_number", "mpesa_code", "revenue", "profit"):
        assert re.search(rf"^\s*{forbidden_col}\b", col_block, re.M) is None, f"Forbidden column found: {forbidden_col}"


# ---------------------------------------------------------------------------
# 5. Vercel Cold-Start & Self-Contained Parity Regression Tests
# ---------------------------------------------------------------------------

def test_api_shop_ceba_has_no_cross_dir_imports_and_matches_exports():
    import ast
    import importlib

    api_file = REPO_ROOT / "api" / "_shop_ceba.py"
    assert api_file.exists()
    tree = ast.parse(api_file.read_text(encoding="utf-8"))
    forbidden_roots = {"app", "backend", "ml", "numpy", "scipy", "PIL", "sqlalchemy", "pydantic_settings", "aio_pika", "cv2", "soundfile"}

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                assert root not in forbidden_roots, f"Forbidden import {alias.name} in api/_shop_ceba.py"
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            assert root not in forbidden_roots, f"Forbidden from-import {node.module} in api/_shop_ceba.py"

    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    api_mod = importlib.import_module("api._shop_ceba")
    for sym in api_mod.__all__:
        assert hasattr(api_mod, sym), f"Missing {sym} on api._shop_ceba"
        assert hasattr(svc, sym), f"Missing {sym} on backend/app/services/shop_ceba_service.py"


def test_vercel_cold_start_imports_shop_ceba_and_api_index_cleanly():
    import subprocess

    probe = r"""
import os, sys, importlib

class BlockNonVercel:
    BLOCKED = {
        "app", "backend", "ml", "numpy", "scipy", "PIL",
        "sqlalchemy", "pydantic_settings", "aio_pika", "cv2", "soundfile",
    }
    def find_spec(self, fullname, path, target=None):
        if fullname.split(".")[0] in self.BLOCKED:
            raise ModuleNotFoundError(f"Blocked on Vercel: {fullname}")
        return None

sys.meta_path.insert(0, BlockNonVercel())
api_dir = os.path.abspath("api")
sys.path.insert(0, api_dir)

shop_mod = importlib.import_module("_shop_ceba")
assert hasattr(shop_mod, "handle_shop_ceba_chat")

idx = importlib.import_module("index")
paths = {getattr(r, "path", "") for r in idx.app.routes}
for expected in (
    "/api/v1/shop/ceba/chat",
    "/api/v1/shop/ceba/context",
    "/api/v1/shop/ceba/feedback",
):
    assert expected in paths, f"Missing route {expected}"
print("VERCEL_PROBE_OK")
"""
    proc = subprocess.run(  # noqa: S603
        [sys.executable, "-c", probe],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert proc.returncode == 0, f"Vercel cold-start probe failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
    assert "VERCEL_PROBE_OK" in proc.stdout
