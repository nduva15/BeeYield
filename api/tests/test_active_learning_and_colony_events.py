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
import re
from typing import Any, Dict, List, Set, Tuple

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
MIGRATION_PRD15_16 = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261219180000_prd15_prd16_framesense_swarm_shadow_triage.sql"
)
TEST_USER_ID = "11111111-1111-4111-8111-111111111111"
TEST_DECISION_UUID = "22222222-2222-4222-8222-222222222222"
SPOOFED_USER_ID = "99999999-9999-4999-8999-999999999999"


def _parse_colony_event_logs_ddl() -> Tuple[Set[str], Set[str], Dict[str, Set[str]]]:
    """Parse columns, NOT NULL cols without DEFAULT, and CHECK enums directly from SQL DDL."""
    sql = MIGRATION_PRD15_16.read_text(encoding="utf-8")
    m = re.search(
        r"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.colony_event_logs\s*\((.*?)\);\s*\n",
        sql,
        re.DOTALL | re.IGNORECASE,
    )
    assert m is not None, "Could not locate CREATE TABLE public.colony_event_logs in migration"
    block = m.group(1)

    # Split top-level comma-separated definitions (respecting parentheses)
    items: List[str] = []
    depth = 0
    buf: List[str] = []
    for ch in block:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            items.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if "".join(buf).strip():
        items.append("".join(buf).strip())

    columns: Set[str] = set()
    required_not_null: Set[str] = set()
    check_enums: Dict[str, Set[str]] = {}
    for raw_item in items:
        item = " ".join(raw_item.split())
        if not item or item.upper().startswith(("CONSTRAINT ", "PRIMARY KEY", "UNIQUE ", "CHECK ")):
            continue
        col_name = item.split()[0]
        columns.add(col_name)
        item_up = item.upper()
        if "NOT NULL" in item_up and "DEFAULT " not in item_up:
            required_not_null.add(col_name)
        cm = re.search(r"CHECK\s*\(\s*" + re.escape(col_name) + r"\s+IN\s*\(([^)]+)\)\s*\)", item, re.IGNORECASE)
        if cm:
            vals = set(re.findall(r"'([^']+)'", cm.group(1)))
            check_enums[col_name] = vals
    return columns, required_not_null, check_enums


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
        patch_response_override: Any = ...,
    ):
        self._calls = calls
        self._get_rows = get_rows if get_rows is not None else []
        self._status_by_table = status_by_table or {}
        self._patch_response_override = patch_response_override

    async def __aenter__(self) -> "_FakeAsyncClient":
        return self

    async def __aexit__(self, *args: Any) -> bool:
        return False

    async def aclose(self) -> None:
        return None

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
        if self._patch_response_override is not ...:
            return _FakeResponse(code, self._patch_response_override if 200 <= code < 300 else {"error": "err"})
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
    for env_key in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "SUPABASE_ANON_KEY",
        "SUPABASE_KEY_BEEYIELD",
        "SUPABASE_PUBLISHABLE_KEY",
        "VITE_SUPABASE_PUBLISHABLE_KEY",
        "VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD",
    ):
        monkeypatch.delenv(env_key, raising=False)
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


def test_verify_cross_tenant_empty_patch_returns_404(monkeypatch: pytest.MonkeyPatch):
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(
        al_mod.httpx,
        "AsyncClient",
        lambda timeout=10.0: _FakeAsyncClient(calls, patch_response_override=[]),
    )
    client = _make_al_client(monkeypatch, authed=True)
    resp = client.post(
        "/api/v1/active-learning/verify",
        json={"sample_id": "other-users-sample", "verdict": "confirmed"},
    )
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()
    assert len(calls) == 1
    assert f"user_id=eq.{TEST_USER_ID}" in calls[0]["url"]


@pytest.mark.parametrize("falsy_val", ["false", "0", "no", "", None, False, 0])
def test_verify_strict_bool_auto_promote_falsy_allowed(monkeypatch: pytest.MonkeyPatch, falsy_val: Any):
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=10.0: _FakeAsyncClient(calls))
    client = _make_al_client(monkeypatch, authed=True)
    resp = client.post(
        "/api/v1/active-learning/verify",
        json={
            "sample_id": "s-ok",
            "verdict": "confirmed",
            "source": "framesense",
            "auto_promote": falsy_val,
        },
    )
    assert resp.status_code == 200
    assert resp.json()["persisted"] is True


@pytest.mark.parametrize("truthy_val", ["true", "1", "yes", True, 1])
def test_verify_strict_bool_auto_promote_truthy_blocked(monkeypatch: pytest.MonkeyPatch, truthy_val: Any):
    client = _make_al_client(monkeypatch, authed=True)
    resp = client.post(
        "/api/v1/active-learning/verify",
        json={
            "sample_id": "s-block",
            "verdict": "confirmed",
            "source": "framesense",
            "auto_promote": truthy_val,
        },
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
        decision_id=TEST_DECISION_UUID,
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


@pytest.mark.asyncio
@pytest.mark.parametrize("verdict,expected_event_type", [("swarm_confirmed", "swarm_departed"), ("abscond_confirmed", "absconding_event")])
async def test_record_whatsapp_triage_verdict_colony_event_logs_matches_sql_ddl(
    monkeypatch: pytest.MonkeyPatch,
    verdict: str,
    expected_event_type: str,
):
    columns, required_not_null, check_enums = _parse_colony_event_logs_ddl()
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=8.0: _FakeAsyncClient(calls))

    res = await record_whatsapp_triage_verdict(
        user_id=TEST_USER_ID,
        phone="+254700000001",
        verdict=verdict,
        decision_id=TEST_DECISION_UUID,
        sample_id="samp-ddl-1",
        hive_id=None,
        apiary_id=None,
        hive_name="KIB-007",
        has_acoustic=False,
        notes="DDL parity test",
    )
    assert res["ok"] is True
    assert "colony_event_logs" in res["tables_updated"]
    cel_calls = [c for c in calls if "/rest/v1/colony_event_logs" in c["url"]]
    assert len(cel_calls) == 1
    payload = cel_calls[0]["json"]

    unknown_keys = set(payload.keys()) - columns
    assert not unknown_keys, f"Non-existent colony_event_logs columns emitted: {unknown_keys}"
    missing_required = {col for col in required_not_null if payload.get(col) is None or payload.get(col) == ""}
    assert not missing_required, f"Missing required NOT NULL columns: {missing_required}"
    assert payload["event_type"] == expected_event_type
    assert payload["event_type"] in check_enums["event_type"]
    assert payload["capture_channel"] in check_enums["capture_channel"]
    if expected_event_type == "absconding_event":
        assert payload.get("absconding_trigger") in check_enums["absconding_trigger"]
    assert "KIB-007" in payload["notes"]
    assert verdict in payload["notes"]
    assert TEST_DECISION_UUID in payload["notes"]


@pytest.mark.asyncio
async def test_non_uuid_ref_id_skips_fusion_decisions_patch(monkeypatch: pytest.MonkeyPatch):
    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(al_mod, "_beeyield_supabase_creds", lambda: ("https://sb.test", "anon", "service"))
    monkeypatch.setattr(al_mod.httpx, "AsyncClient", lambda timeout=8.0: _FakeAsyncClient(calls))

    res = await record_whatsapp_triage_verdict(
        user_id=TEST_USER_ID,
        phone="+254700000001",
        verdict="false_alarm",
        decision_id="sample-abc-123",
        sample_id="sample-abc-123",
    )
    assert res["ok"] is True
    assert "fusion_decisions" not in res["tables_attempted"]
    assert "active_learning_samples" in res["tables_updated"]
    assert not any("/rest/v1/fusion_decisions" in c["url"] for c in calls)

    # Also test end-to-end WhatsApp callback with non-UUID ref_id
    phone = "+254712345680"
    _MEM_SETTINGS_BY_USER[TEST_USER_ID] = {
        "user_id": TEST_USER_ID,
        "phone_e164": phone,
        "enabled": True,
        "phone_verified": True,
        "preferred_language": "en",
    }
    calls.clear()
    monkeypatch.setattr(wa_mod, "send_whatsapp_text", lambda *args, **kwargs: _async_ok())
    out = await process_inbound_whatsapp_message(
        phone_raw=phone,
        text="False Alarm",
        provider="meta",
        interactive_id="triage_false_alarm:sample-abc-123",
    )
    assert out["ok"] is True
    assert not any("/rest/v1/fusion_decisions" in c["url"] for c in calls)
    assert any("/rest/v1/active_learning_samples?sample_id=eq.sample-abc-123" in c["url"] for c in calls)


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

    # Absconding triggers mapped strictly to public.colony_event_logs.absconding_trigger CHECK enum
    _, _, check_enums = _parse_colony_event_logs_ddl()
    valid_sql_triggers = check_enums["absconding_trigger"]
    for text, expected_trigger, expected_raw_kw in [
        ("Hive 2 absconded due to siafu ants", "ants", "siafu"),
        ("Bees abandoned Hive 7 because of dearth and drought", "dearth", "dearth"),
        ("Hive 8 absconded from extreme heat", "heat_stress", "heat"),
        ("Nyuki wamehama mzinga 8 kwa sababu ya joto", "heat_stress", "joto"),
        ("Nyuki wamehama mzinga 9 kwa sababu ya nyegere predator", "honey_badger", "nyegere"),
        ("Hive 10 absconded due to wasps", "wasp_hornet", "wasps"),
        ("Hive 11 absconded because of lack of water", "water_deficit", "water"),
        ("Hive 12 absconded due to small hive beetle", "shb", "small hive beetle"),
        ("Hive 13 absconded after pesticide spray", "pesticide", "pesticide"),
        ("Hive 14 absconded after disturbance during inspection", "disturbance_inspection", "disturbance"),
        ("Hive 15 absconded because of wax moth", "unknown", "wax moth"),
        ("Hive 16 absconded due to varroa mites", "unknown", "varroa"),
        ("Hive 17 absconded due to predator attack", "unknown", "predator"),
    ]:
        parsed = parse_compound_field_log(text)
        abs_events = [e for e in parsed["colony_events"] if e["event_type"] == "absconding_event"]
        assert abs_events, f"Expected absconding_event for: {text}"
        trig = abs_events[0]["absconding_trigger"]
        assert trig in valid_sql_triggers, f"Trigger {trig!r} violates SQL CHECK enum {valid_sql_triggers}"
        assert trig == expected_trigger, f"For {text!r}, expected {expected_trigger!r}, got {trig!r}"
        assert abs_events[0].get("raw_trigger_keyword") == expected_raw_kw


# ---------------------------------------------------------------------------
# 3. WhatsApp Closed-Loop Triage Button Callbacks
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "interactive_id,expected_verdict,expected_substr,expected_decision_id,expected_sample_id",
    [
        (f"triage_swarm_ok:{TEST_DECISION_UUID}", "swarm_confirmed", "swarm", TEST_DECISION_UUID, TEST_DECISION_UUID),
        ("triage_abscond_ok:sample-abs-102", "abscond_confirmed", "absconding", None, "sample-abs-102"),
        ("triage_false_alarm:dec-103", "false_alarm", "false alarm", None, "dec-103"),
    ],
)
async def test_whatsapp_triage_buttons_invoke_record_verdict(
    monkeypatch: pytest.MonkeyPatch,
    interactive_id: str,
    expected_verdict: str,
    expected_substr: str,
    expected_decision_id: str | None,
    expected_sample_id: str,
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
    assert captured[0]["decision_id"] == expected_decision_id
    assert captured[0]["sample_id"] == expected_sample_id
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
        "api/_ceba_field_scheduler.py",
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
