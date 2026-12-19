"""
Regression & Contract Tests for:
  - api/_active_learning_edge.py (queue, verify, enqueue, PRD-08 guards, record_whatsapp_triage_verdict)
  - api/_ceba_field_scheduler.py (parse_compound_field_log colony_events EN/SW/Sheng)
  - api/_whatsapp_ceba.py (closed-loop triage buttons & 1/Kweli, 2/Sio Kweli persistence)
  - src/services/ApisenseSyncManager.js (UTC ISO-8601 fix, zero hardcoded dates)
  - Vercel serverless safety AST checks (zero top-level heavy imports)
"""

from __future__ import annotations

import ast
import json
from pathlib import Path
from typing import Any, Dict, List

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
import pytest

import api._active_learning_edge as al_mod
from api._active_learning_edge import (
    UNTRUSTED_AUTO_PROMOTION_SOURCES,
    VALID_VERDICTS,
    record_whatsapp_triage_verdict,
    register_active_learning_routes,
)
from api._ceba_field_scheduler import parse_compound_field_log
from api._security_guards import _RATE_LIMIT_BUCKETS
import api._whatsapp_ceba as wa_mod
from api._whatsapp_ceba import (
    _MEM_MESSAGES,
    _MEM_SEEN_PROVIDER_MSG_IDS,
    _MEM_SETTINGS_BY_USER,
    process_inbound_whatsapp_message,
)

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
TEST_USER_ID = "11111111-1111-4111-8111-111111111111"
SPOOFED_USER_ID = "99999999-9999-4999-8999-999999999999"


class _FakeResponse:
    def __init__(self, status_code: int, payload: Any = None):
        self.status_code = status_code
        self._payload = payload if payload is not None else []
        self.text = json.dumps(self._payload)

    def json(self) -> Any:
        return self._payload


class _FakeAsyncClient:
    """In-memory httpx.AsyncClient double capturing all Supabase REST requests."""

    def __init__(
        self,
        calls: List[Dict[str, Any]],
        *,
        get_rows: List[Dict[str, Any]] | None = None,
        status_by_table: Dict[str, int] | None = None,
    ):
        self._calls = calls
        self._get_rows = get_rows if get_rows is not None else []
        self._status_by_table = status_by_table or {}

    async def __aenter__(self) -> "_FakeAsyncClient":
        return self

    async def __aexit__(self, *args: Any) -> bool:
        return False

    def _status_for(self, url: str) -> int:
        for table, code in self._status_by_table.items():
            if f"/rest/v1/{table}" in url:
                return code
        return 200

    async def get(self, url: str, headers: Dict[str, str] | None = None) -> _FakeResponse:
        self._calls.append({"method": "GET", "url": url, "headers": headers or {}})
        return _FakeResponse(self._status_for(url), self._get_rows)

    async def patch(
        self,
        url: str,
        headers: Dict[str, str] | None = None,
        json: Dict[str, Any] | None = None,
    ) -> _FakeResponse:
        self._calls.append({"method": "PATCH", "url": url, "headers": headers or {}, "json": json})
        code = self._status_for(url)
        return _FakeResponse(code, [json] if 200 <= code < 300 and json else {"error": "err"})

    async def post(
        self,
        url: str,
        headers: Dict[str, str] | None = None,
        json: Dict[str, Any] | None = None,
    ) -> _FakeResponse:
        self._calls.append({"method": "POST", "url": url, "headers": headers or {}, "json": json})
        code = self._status_for(url)
        return _FakeResponse(code, [json] if 200 <= code < 300 and json else {"error": "err"})


@pytest.fixture(autouse=True)
def _clean_state(monkeypatch: pytest.MonkeyPatch):
    _RATE_LIMIT_BUCKETS.clear()
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()
    yield
    _RATE_LIMIT_BUCKETS.clear()
    _MEM_SETTINGS_BY_USER.clear()
    _MEM_MESSAGES.clear()
    _MEM_SEEN_PROVIDER_MSG_IDS.clear()


def _make_al_client(monkeypatch: pytest.MonkeyPatch, *, authed: bool = True) -> TestClient:
    app = FastAPI()
    register_active_learning_routes(app)

    async def _fake_require_user(request: Any):
        if not authed:
            return None, JSONResponse(status_code=401, content={"error": "Authentication required"})
        return {"id": TEST_USER_ID, "email": "farmer@beeyield.com"}, None

    monkeypatch.setattr(al_mod, "require_beeyield_user", _fake_require_user)
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Active Learning REST API Tests
# ---------------------------------------------------------------------------


def test_active_learning_routes_require_auth(monkeypatch: pytest.MonkeyPatch):
    client = _make_al_client(monkeypatch, authed=False)
    assert client.get("/api/v1/active-learning/queue").status_code == 401
    assert client.post("/api/v1/active-learning/verify", json={"sample_id": "s1", "verdict": "confirmed"}).status_code == 401
    assert client.post("/api/v1/active-learning/enqueue", json={"confidence": 0.5}).status_code == 401


def test_queue_unconfigured_returns_empty_without_fabrication(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("", "", ""))
    client = _make_al_client(monkeypatch, authed=True)
    resp = client.get("/api/v1/active-learning/queue")
    assert resp.status_code == 200
    body = resp.json()
    assert body == {"items": [], "total": 0, "storage_status": "unconfigured"}


def test_queue_filters_by_jwt_user_and_media_type(monkeypatch: pytest.MonkeyPatch):
    calls: List[Dict[str, Any]] = []
    sample_rows = [
        {
            "sample_id": "img-1",
            "user_id": TEST_USER_ID,
            "hive_id": "h-1",
            "source": "framesense",
            "predicted_label": "varroa_suspected",
            "fused_probability": 0.52,
            "verification_status": "pending",
            "evidence_json": {"media_type": "image", "hive_name": "KIB-001"},
            "created_at": "2026-12-19T10:00:00Z",
        },
        {
            "sample_id": "aud-1",
            "user_id": TEST_USER_ID,
            "hive_id": "h-2",
            "source": "beesound",
            "predicted_label": "swarming",
            "fused_probability": 0.48,
            "verification_status": "pending",
            "evidence_json": {"media_type": "audio", "hive_name": "KIB-002"},
            "created_at": "2026-12-19T10:05:00Z",
        },
    ]
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=10.0: _FakeAsyncClient(calls, get_rows=sample_rows))

    client = _make_al_client(monkeypatch, authed=True)
    resp = client.get("/api/v1/active-learning/queue?status=pending&media_type=image")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 1
    assert data["items"][0]["sampleId"] == "img-1"
    assert data["items"][0]["hiveName"] == "KIB-001"
    assert data["items"][0]["confidence"] == 0.52
    assert f"user_id=eq.{TEST_USER_ID}" in calls[0]["url"]
    assert "verification_status=eq.pending" in calls[0]["url"]


def test_verify_valid_persists_scoped_to_jwt_user(monkeypatch: pytest.MonkeyPatch):
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=10.0: _FakeAsyncClient(calls))

    client = _make_al_client(monkeypatch, authed=True)
    resp = client.post(
        "/api/v1/active-learning/verify",
        json={
            "sampleId": "sample-42",
            "verdict": "confirmed",
            "washMitesPer300Bees": 9,
            "queen_or_eggs_seen": True,
            "notes": "Confirmed during alcohol wash",
            "user_id": SPOOFED_USER_ID,  # must be ignored!
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is True
    assert data["persisted"] is True
    assert data["sampleId"] == "sample-42"
    assert data["user_id"] == TEST_USER_ID
    assert data["alcohol_wash_mites_per_100"] == 3.0
    assert data["washMitesPer300Bees"] == 9.0
    assert len(calls) == 1
    assert calls[0]["method"] == "PATCH"
    assert f"sample_id=eq.sample-42&user_id=eq.{TEST_USER_ID}" in calls[0]["url"]
    assert calls[0]["json"]["verification_status"] == "farmer_verified"


def test_verify_rejects_invalid_verdict_and_nan(monkeypatch: pytest.MonkeyPatch):
    client = _make_al_client(monkeypatch, authed=True)

    bad_verdict = client.post(
        "/api/v1/active-learning/verify",
        json={"sample_id": "s1", "verdict": "totally_made_up"},
    )
    assert bad_verdict.status_code == 400

    # Raw JSON NaN must be rejected with HTTP 400
    nan_resp = client.post(
        "/api/v1/active-learning/verify",
        content='{"sample_id": "s1", "verdict": "confirmed", "alcohol_wash_mites_per_100": NaN}',
        headers={"Content-Type": "application/json"},
    )
    assert nan_resp.status_code == 400

    inf_resp = client.post(
        "/api/v1/active-learning/verify",
        content='{"sample_id": "s1", "verdict": "confirmed", "washMitesPer300Bees": Infinity}',
        headers={"Content-Type": "application/json"},
    )
    assert inf_resp.status_code == 400


@pytest.mark.parametrize("source", sorted(UNTRUSTED_AUTO_PROMOTION_SOURCES))
def test_verify_blocks_auto_promote_from_untrusted_sources(monkeypatch: pytest.MonkeyPatch, source: str):
    client = _make_al_client(monkeypatch, authed=True)
    resp = client.post(
        "/api/v1/active-learning/verify",
        json={"sample_id": "s1", "verdict": "confirmed", "source": source, "auto_promote": True},
    )
    assert resp.status_code == 400
    assert "PRD-08" in resp.json()["detail"]


def test_enqueue_ignores_spoofed_user_id_and_respects_uncertainty_band(monkeypatch: pytest.MonkeyPatch):
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=10.0: _FakeAsyncClient(calls))

    client = _make_al_client(monkeypatch, authed=True)

    # Outside uncertainty band & low disagreement -> not enqueued
    skip = client.post(
        "/api/v1/active-learning/enqueue",
        json={"confidence": 0.92, "disagreement_score": 0.05, "predicted_label": "healthy"},
    )
    assert skip.status_code == 200
    assert skip.json()["enqueued"] is False
    assert calls == []

    # Inside uncertainty band [0.35, 0.65] -> enqueued with JWT user_id (never spoofed user_id)
    ok = client.post(
        "/api/v1/active-learning/enqueue",
        json={
            "user_id": SPOOFED_USER_ID,
            "sample_id": "enq-1",
            "hive_id": "h-1",
            "predicted_label": "chalkbrood",
            "confidence": 0.51,
            "source": "framesense",
            "media_type": "image",
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["enqueued"] is True
    assert body["persisted"] is True
    assert body["user_id"] == TEST_USER_ID
    assert calls[0]["method"] == "POST"
    assert calls[0]["json"]["user_id"] == TEST_USER_ID
    assert calls[0]["json"]["user_id"] != SPOOFED_USER_ID


@pytest.mark.asyncio
async def test_record_whatsapp_triage_verdict_updates_all_tables_and_handles_partial_errors(
    monkeypatch: pytest.MonkeyPatch,
):
    # Unconfigured graceful return
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("", "", ""))
    res_unconf = await record_whatsapp_triage_verdict(
        user_id=TEST_USER_ID,
        phone="+254700000001",
        verdict="swarm_confirmed",
        decision_id="dec-1",
        sample_id="samp-1",
        has_acoustic=True,
    )
    assert res_unconf["ok"] is True
    assert res_unconf["storage_status"] == "unconfigured"

    # Configured with one failing table (404) -> still succeeds partially
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(
        al_mod.httpx,
        "AsyncClient",
        lambda timeout=8.0: _FakeAsyncClient(calls, status_by_table={"colony_event_logs": 404}),
    )
    res = await record_whatsapp_triage_verdict(
        user_id=TEST_USER_ID,
        phone="+254700000001",
        verdict="swarm_confirmed",
        decision_id="dec-1",
        sample_id="samp-1",
        hive_id=TEST_USER_ID,
        hive_name="KIB-001",
        has_acoustic=True,
        notes="Swarm trap set",
    )
    assert res["ok"] is True
    assert res["verdict"] == "swarm_confirmed"
    assert set(res["tables_attempted"]) == {
        "fusion_decisions",
        "active_learning_samples",
        "acoustic_ground_truth_labels",
        "colony_event_logs",
    }
    assert "fusion_decisions" in res["tables_updated"]
    assert "active_learning_samples" in res["tables_updated"]
    assert "acoustic_ground_truth_labels" in res["tables_updated"]
    assert any("colony_event_logs:HTTP 404" in e for e in res["errors"])


# ---------------------------------------------------------------------------
# 2. Compound Voice-to-Log colony_events Tests (EN & Kiswahili)
# ---------------------------------------------------------------------------


def test_parse_compound_field_log_colony_events_en_and_sw():
    # English: split + queen cells + feeding + reminder (preserving existing keys)
    res_en = parse_compound_field_log(
        "Fed hive 2 sugar syrup; made a split hive 3; saw 4 capped queen cells; remind me tomorrow 7am to check hive 3"
    )
    assert len(res_en["feeding_logs"]) >= 1
    assert len(res_en["reminders"]) >= 1
    ev_types = {e["event_type"] for e in res_en["colony_events"]}
    assert "split_performed" in ev_types
    assert "queen_cells" in ev_types
    qc_event = next(e for e in res_en["colony_events"] if e["event_type"] == "queen_cells")
    assert qc_event["queen_cell_count"] == 4
    assert qc_event["capped_state"] == "capped"
    assert qc_event["capped"] is True

    # Swahili: split + swarm departed
    res_sw_split = parse_compound_field_log("Nimegawa mzinga 4 leo asubuhi")
    assert any(e["event_type"] == "split_performed" for e in res_sw_split["colony_events"])

    res_sw_swarm = parse_compound_field_log("Kundi limegawanyika kutoka mzinga 5")
    assert any(e["event_type"] == "swarm_departed" for e in res_sw_swarm["colony_events"])

    # English swarm departed
    res_en_swarm = parse_compound_field_log("Swarm left Hive 6 at noon")
    assert any(e["event_type"] == "swarm_departed" for e in res_en_swarm["colony_events"])

    # Absconding triggers: ants, dearth, heat, predator
    for text, expected_trigger in [
        ("Hive 2 absconded due to siafu ants", "ants"),
        ("Bees abandoned Hive 7 because of dearth and drought", "dearth"),
        ("Hive 8 absconded from extreme heat", "heat"),
        ("Nyuki wamehama mzinga 9 kwa sababu ya nyegere predator", "predator"),
    ]:
        parsed = parse_compound_field_log(text)
        abs_events = [e for e in parsed["colony_events"] if e["event_type"] == "absconding_event"]
        assert abs_events, f"Expected absconding_event for: {text}"
        assert abs_events[0]["absconding_trigger"] == expected_trigger


# ---------------------------------------------------------------------------
# 3. WhatsApp Closed-Loop Triage Button Callbacks
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "interactive_id,expected_verdict,expected_substr",
    [
        ("triage_swarm_ok:dec-101", "swarm_confirmed", "swarm"),
        ("triage_abscond_ok:dec-102", "abscond_confirmed", "absconding"),
        ("triage_false_alarm:dec-103", "false_alarm", "false alarm"),
    ],
)
async def test_whatsapp_triage_buttons_invoke_record_verdict(
    monkeypatch: pytest.MonkeyPatch,
    interactive_id: str,
    expected_verdict: str,
    expected_substr: str,
):
    phone = "+254712345678"
    _MEM_SETTINGS_BY_USER[TEST_USER_ID] = {
        "user_id": TEST_USER_ID,
        "phone_e164": phone,
        "enabled": True,
        "phone_verified": True,
        "preferred_language": "en",
    }

    captured: List[Dict[str, Any]] = []

    async def _fake_record(**kwargs: Any) -> Dict[str, Any]:
        captured.append(kwargs)
        return {"ok": True, "verdict": kwargs["verdict"], "tables_updated": ["fusion_decisions"]}

    monkeypatch.setattr(al_mod, "record_whatsapp_triage_verdict", _fake_record)
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", lambda *args, **kwargs: _async_ok())

    out = await process_inbound_whatsapp_message(
        phone_raw=phone,
        text="Confirm",
        provider="meta",
        interactive_id=interactive_id,
    )
    assert out["ok"] is True
    assert expected_substr in out["reply"].lower()
    assert len(captured) == 1
    assert captured[0]["verdict"] == expected_verdict
    assert captured[0]["user_id"] == TEST_USER_ID
    assert captured[0]["decision_id"] == interactive_id.split(":", 1)[1]
    outbound_rows = [m for m in _MEM_MESSAGES if m.get("direction") == "outbound"]
    assert outbound_rows, "Expected outbound WhatsApp message recorded"
    assert outbound_rows[-1]["metadata"]["triage_persistence"]["ok"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "text_reply,expected_verdict",
    [
        ("1", "confirmed"),
        ("Kweli", "confirmed"),
        ("2", "false_alarm"),
        ("Sio Kweli", "false_alarm"),
    ],
)
async def test_whatsapp_text_verdicts_invoke_record_verdict(
    monkeypatch: pytest.MonkeyPatch,
    text_reply: str,
    expected_verdict: str,
):
    phone = "+254712345679"
    _MEM_SETTINGS_BY_USER[TEST_USER_ID] = {
        "user_id": TEST_USER_ID,
        "phone_e164": phone,
        "enabled": True,
        "phone_verified": True,
        "preferred_language": "sw",
    }
    captured: List[Dict[str, Any]] = []

    async def _fake_record(**kwargs: Any) -> Dict[str, Any]:
        captured.append(kwargs)
        return {"ok": True, "verdict": kwargs["verdict"], "tables_updated": []}

    monkeypatch.setattr(al_mod, "record_whatsapp_triage_verdict", _fake_record)
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", lambda *args, **kwargs: _async_ok())

    out = await process_inbound_whatsapp_message(
        phone_raw=phone,
        text=text_reply,
        provider="meta",
    )
    assert out["ok"] is True
    assert len(captured) == 1
    assert captured[0]["verdict"] == expected_verdict
    outbound_rows = [m for m in _MEM_MESSAGES if m.get("direction") == "outbound"]
    assert outbound_rows[-1]["metadata"]["triage_persistence"]["ok"] is True


async def _async_ok() -> Dict[str, Any]:
    return {"sent": False, "provider": "dry_run", "status": "dry_run"}


# ---------------------------------------------------------------------------
# 4. ApisenseSyncManager.js UTC ISO-8601 Regression Check
# ---------------------------------------------------------------------------


def test_apisense_sync_manager_has_no_hardcoded_dates_or_tz_stripping():
    src = (REPO_ROOT / "src" / "services" / "ApisenseSyncManager.js").read_text(encoding="utf-8")
    assert "2026-09-30" not in src
    assert ".slice(0, 19)" not in src
    assert "new Date().toISOString()" in src


# ---------------------------------------------------------------------------
# 5. Vercel Serverless Safety AST Checks (zero top-level heavy imports)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "rel_path",
    [
        "api/_active_learning_edge.py",
        "api/_whatsapp_ceba.py",
    ],
)
def test_no_top_level_heavy_imports(rel_path: str):
    forbidden = {"numpy", "PIL", "cv2", "torch", "onnxruntime", "scipy", "librosa", "ml"}
    source = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
    tree = ast.parse(source, filename=rel_path)

    violations: List[str] = []
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in forbidden:
                    violations.append(f"line {node.lineno}: import {alias.name}")
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            if root in forbidden:
                violations.append(f"line {node.lineno}: from {node.module} import ...")

    assert not violations, f"Forbidden top-level imports in {rel_path}: {violations}"
    assert "confirmed" in VALID_VERDICTS
