"""
Regression & Schema-Parity Tests for Durable Watchdog Cooldowns in Supabase
(`public.wa_alert_cooldowns` via `api/_ceba_watchdog.py`).
"""

from __future__ import annotations

import ast
import asyncio
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Tuple
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

import api._ceba_watchdog as wd_mod

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261218060000_whatsapp_v27_sessions_dedup_cooldowns.sql"
)
WATCHDOG_PATH = REPO_ROOT / "api" / "_ceba_watchdog.py"

VALID_FARMER_UUID = "11111111-2222-3333-4444-555555555555"


@pytest.fixture(autouse=True)
def _reset_state(monkeypatch: pytest.MonkeyPatch):
    wd_mod._MEM_WATCHDOG_COOLDOWNS.clear()
    wd_mod._MEM_HIVE_EPISODES.clear()
    wd_mod._MEM_SWARM_GROUND_TRUTH_EVENTS.clear()
    wd_mod._MEM_EXTENSION_OFFICERS.clear()
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "SWARM_ALERT_SHADOW_MODE",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    wd_mod._MEM_WATCHDOG_COOLDOWNS.clear()
    wd_mod._MEM_HIVE_EPISODES.clear()
    wd_mod._MEM_SWARM_GROUND_TRUTH_EVENTS.clear()
    wd_mod._MEM_EXTENSION_OFFICERS.clear()


def _install_fake_supabase_cooldowns(
    monkeypatch: pytest.MonkeyPatch,
) -> Dict[str, Any]:
    """Install mocked Supabase REST creds + httpx.AsyncClient backed by an in-memory table."""
    monkeypatch.setenv("SUPABASE_URL", "https://mock.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "mock-service-role-key")

    state: Dict[str, Any] = {
        "rows": {},  # (farmer_id, hive_id, alert_type) -> dict
        "requests": [],  # list of {method, url, headers, json}
    }

    def _strip_eq(val: str) -> str:
        return val[3:] if val.startswith("eq.") else val

    def _handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        parsed = urlparse(url_str)
        qs = parse_qs(parsed.query)
        body_json = None
        if request.content:
            try:
                body_json = json.loads(request.content.decode("utf-8"))
            except Exception:
                body_json = None

        state["requests"].append(
            {
                "method": request.method,
                "url": url_str,
                "path": parsed.path,
                "query": qs,
                "headers": dict(request.headers),
                "json": body_json,
            }
        )

        if parsed.path.endswith("/rest/v1/wa_alert_cooldowns"):
            if request.method == "GET":
                f_id = _strip_eq((qs.get("farmer_id") or [""])[0])
                h_id = _strip_eq((qs.get("hive_id") or [""])[0])
                a_type = _strip_eq((qs.get("alert_type") or [""])[0])
                row = state["rows"].get((f_id, h_id, a_type))
                return httpx.Response(200, json=[row] if row else [])
            if request.method == "POST" and isinstance(body_json, dict):
                key = (
                    str(body_json.get("farmer_id") or ""),
                    str(body_json.get("hive_id") or ""),
                    str(body_json.get("alert_type") or ""),
                )
                state["rows"][key] = dict(body_json)
                return httpx.Response(201, content=b"")

        # Return empty list / 201 for unrelated tables (e.g., episodes/shadow events)
        if request.method == "GET":
            return httpx.Response(200, json=[])
        return httpx.Response(201, json=[])

    transport = httpx.MockTransport(_handler)
    real_async_client = httpx.AsyncClient

    class _PatchedAsyncClient(real_async_client):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            kwargs.pop("transport", None)
            super().__init__(*args, transport=transport, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", _PatchedAsyncClient)
    return state


def _parse_wa_alert_cooldowns_ddl() -> Tuple[set[str], set[str], set[str]]:
    """Parse columns, NOT NULL cols without DEFAULT, and severity CHECK values from SQL DDL."""
    sql = MIGRATION_PATH.read_text(encoding="utf-8")
    m = re.search(
        r"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.wa_alert_cooldowns\s*\(([\s\S]*?)\)\s*;",
        sql,
        re.IGNORECASE,
    )
    assert m, "Could not locate CREATE TABLE public.wa_alert_cooldowns in migration"
    block = m.group(1)

    all_cols: set[str] = set()
    required_cols: set[str] = set()

    # Split top-level comma-separated definitions (handles parens & inline constraints)
    parts: List[str] = []
    depth = 0
    buf: List[str] = []
    for ch in block:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth = max(0, depth - 1)
        if ch == "," and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf).strip())

    for part in parts:
        clean = re.sub(r"--[^\n]*", "", part).strip()
        if not clean:
            continue
        upper = clean.upper()
        if upper.startswith(("CONSTRAINT ", "UNIQUE ", "PRIMARY KEY", "CHECK ", "FOREIGN KEY")):
            continue
        col_name = clean.split()[0].strip('"')
        all_cols.add(col_name)
        if "NOT NULL" in upper and "DEFAULT" not in upper:
            required_cols.add(col_name)

    sev_m = re.search(
        r"CONSTRAINT\s+wa_alert_cooldowns_severity_check\s+CHECK\s*\(\s*severity\s+IN\s*\(([^)]+)\)\s*\)",
        block,
        re.IGNORECASE,
    )
    assert sev_m, "Could not locate wa_alert_cooldowns_severity_check enum in migration"
    sev_enum = set(re.findall(r"'([^']+)'", sev_m.group(1)))
    return all_cols, required_cols, sev_enum


# ============================================================================
# 1. Cold-Start Persistence & L1 Hydration
# ============================================================================


def test_cold_start_cooldown_persists_and_suppresses_after_mem_clear(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)
    base_dt = datetime(2026, 12, 19, 12, 0, 0, tzinfo=timezone.utc)

    # Alert 1: dispatches & persists to wa_alert_cooldowns
    res1 = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "KIB-12",
                "weight_delta_24h_kg": -1.4,
                "observed_at": base_dt.isoformat(),
                "cooldown_minutes": 180,
                "wa_id": "+254712345678",
            },
            dispatch=True,
            force=False,
        )
    )
    assert res1["dispatched"] is True
    assert res1["status"] == "dispatched"

    posts = [
        r for r in state["requests"]
        if r["method"] == "POST" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert len(posts) == 1
    post = posts[0]
    assert post["query"].get("on_conflict") == ["farmer_id,hive_id,alert_type"]
    assert post["headers"].get("prefer") == "resolution=merge-duplicates,return=minimal"
    assert post["json"]["farmer_id"] == VALID_FARMER_UUID
    assert post["json"]["user_id"] == VALID_FARMER_UUID
    assert post["json"]["wa_id"] == "254712345678"
    assert post["json"]["hive_id"] == "kib-12"
    assert post["json"]["alert_type"] == "weight_drop"
    assert post["json"]["severity"] == "HIGH"

    # Simulate Vercel serverless cold start by wiping L1 memory cache
    wd_mod._MEM_WATCHDOG_COOLDOWNS.clear()
    state["requests"].clear()

    # Alert 2: 30 minutes later -> queries mocked Supabase, hydrates L1, suppresses
    later_dt = base_dt + timedelta(minutes=30)
    res2 = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "KIB-12",
                "weight_delta_24h_kg": -1.5,
                "observed_at": later_dt.isoformat(),
                "cooldown_minutes": 180,
            },
            dispatch=True,
            force=False,
        )
    )
    assert res2["status"] == "suppressed_cooldown"
    assert res2["dispatched"] is False
    assert res2["suppressed_cooldown"] is True
    cd_gets = [
        r for r in state["requests"]
        if r["method"] == "GET" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert len(cd_gets) == 1
    assert (VALID_FARMER_UUID, "kib-12", "weight_drop") in wd_mod._MEM_WATCHDOG_COOLDOWNS

    # Alert 3: warm L1 hit avoids DB round-trip
    state["requests"].clear()
    res3 = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "KIB-12",
                "weight_delta_24h_kg": -1.6,
                "observed_at": (base_dt + timedelta(minutes=45)).isoformat(),
                "cooldown_minutes": 180,
            },
            dispatch=True,
            force=False,
        )
    )
    assert res3["status"] == "suppressed_cooldown"
    assert res3["dispatched"] is False
    assert not [
        r for r in state["requests"]
        if r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]


# ============================================================================
# 2. Live SQL Schema Parity
# ============================================================================


def test_live_sql_schema_parity_for_wa_alert_cooldowns(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    all_cols, required_cols, sev_enum = _parse_wa_alert_cooldowns_ddl()
    assert sev_enum == {"CRITICAL", "HIGH", "MEDIUM", "LOW", "ADVISORY"}

    for raw_sev in ("critical", "high", "medium", "low", "advisory", "unknown", "", "CRITICAL", "severe"):
        mapped = wd_mod._map_watchdog_severity_to_db(raw_sev)
        assert mapped in sev_enum, f"Mapped severity {mapped!r} for {raw_sev!r} not in SQL CHECK enum"
    assert wd_mod._map_watchdog_severity_to_db("critical") == "CRITICAL"
    assert wd_mod._map_watchdog_severity_to_db("high") == "HIGH"
    assert wd_mod._map_watchdog_severity_to_db("medium") == "MEDIUM"
    assert wd_mod._map_watchdog_severity_to_db("low") == "LOW"
    assert wd_mod._map_watchdog_severity_to_db("other") == "ADVISORY"

    state = _install_fake_supabase_cooldowns(monkeypatch)
    sent_dt = datetime(2026, 12, 19, 14, 0, 0, tzinfo=timezone.utc)
    ok = asyncio.run(
        wd_mod._persist_durable_cooldown(
            VALID_FARMER_UUID,
            "",  # verify non-null "unknown" fallback
            "hive 7",
            "absconding_risk",
            "critical",
            sent_dt,
            180,
        )
    )
    assert ok is True

    posts = [
        r for r in state["requests"]
        if r["method"] == "POST" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert len(posts) == 1
    payload = posts[0]["json"]
    assert isinstance(payload, dict)

    # Every emitted key exists in DDL
    unknown_keys = set(payload.keys()) - all_cols
    assert not unknown_keys, f"Payload contains columns missing from DDL: {unknown_keys}"

    # Every NOT NULL column without DEFAULT is present and non-null
    for col in required_cols:
        assert col in payload, f"Missing NOT NULL column without default: {col}"
        assert payload[col] is not None and str(payload[col]) != "", f"Column {col} must be non-null/non-empty"

    assert payload["wa_id"] == "unknown"
    assert payload["severity"] in sev_enum


# ============================================================================
# 3. Shadow-Mode Non-Consumption & Mixed Alerts
# ============================================================================


def test_shadow_suppressed_swarming_risk_does_not_burn_cooldown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)
    monkeypatch.setenv("SWARM_ALERT_SHADOW_MODE", "true")

    res = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "KIB-07",
                "acoustic_peak_hz": 550.0,
                "acoustic_event": "swarming",
            },
            dispatch=True,
            force=False,
        )
    )
    assert res["dispatched"] is False
    assert res["shadow_suppressed_types"] == ["swarming_risk"]

    cd_posts = [
        r for r in state["requests"]
        if r["method"] == "POST" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert cd_posts == []
    assert wd_mod._MEM_WATCHDOG_COOLDOWNS == {}


def test_mixed_overheating_and_swarming_persists_only_overheating_cooldown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)
    monkeypatch.setenv("SWARM_ALERT_SHADOW_MODE", "true")

    res = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "KIB-09",
                "brood_temp_c": 39.8,
                "weight_delta_24h_kg": -1.6,
                "acoustic_peak_hz": 550.0,
                "acoustic_event": "swarming",
            },
            dispatch=True,
            force=False,
        )
    )
    assert res["dispatched"] is True
    assert res["shadow_suppressed_types"] == ["swarming_risk"]

    cd_posts = [
        r for r in state["requests"]
        if r["method"] == "POST" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    persisted_types = [p["json"]["alert_type"] for p in cd_posts]
    assert persisted_types == ["absconding_risk"]
    assert "swarming_risk" not in persisted_types
    assert list(wd_mod._MEM_WATCHDOG_COOLDOWNS.keys()) == [
        (VALID_FARMER_UUID, "kib-09", "absconding_risk")
    ]


# ============================================================================
# 4. Failed Send Does Not Burn Cooldown
# ============================================================================


@pytest.mark.parametrize(
    "failed_delivery",
    [
        {"ok": False, "sent": False, "status": "failed"},
        {"ok": True, "sent": False, "status": "failed"},
    ],
)
def test_failed_dispatch_does_not_burn_cooldown(
    monkeypatch: pytest.MonkeyPatch,
    failed_delivery: Dict[str, Any],
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)

    async def _fake_dispatch(*args: Any, **kwargs: Any) -> Dict[str, Any]:
        return dict(failed_delivery)

    monkeypatch.setattr(wd_mod, "_dispatch_watchdog_message", _fake_dispatch)

    asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {"hive_name": "KIB-14", "weight_delta_24h_kg": -1.2},
            dispatch=True,
            force=False,
        )
    )
    cd_posts = [
        r for r in state["requests"]
        if r["method"] == "POST" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert cd_posts == []
    assert wd_mod._MEM_WATCHDOG_COOLDOWNS == {}


# ============================================================================
# 5. Graceful Offline Fallback & Network Failure Resilience
# ============================================================================


def test_offline_without_supabase_creds_uses_l1_cooldown_gracefully() -> None:
    base_dt = datetime(2026, 12, 19, 10, 0, 0, tzinfo=timezone.utc)
    res1 = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "OFF-1",
                "weight_delta_24h_kg": -1.1,
                "observed_at": base_dt.isoformat(),
                "cooldown_minutes": 180,
            },
            dispatch=True,
            force=False,
        )
    )
    assert res1["dispatched"] is True

    res2 = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            VALID_FARMER_UUID,
            {
                "hive_name": "OFF-1",
                "weight_delta_24h_kg": -1.3,
                "observed_at": (base_dt + timedelta(minutes=15)).isoformat(),
                "cooldown_minutes": 180,
            },
            dispatch=True,
            force=False,
        )
    )
    assert res2["status"] == "suppressed_cooldown"
    assert res2["dispatched"] is False


def test_supabase_network_errors_fail_open_without_crashing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://mock.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "mock-key")

    def _boom_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network down", request=request)

    transport = httpx.MockTransport(_boom_handler)
    real_async_client = httpx.AsyncClient

    class _BoomClient(real_async_client):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            kwargs.pop("transport", None)
            super().__init__(*args, transport=transport, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", _BoomClient)

    assert asyncio.run(wd_mod._fetch_durable_cooldown_until_epoch(VALID_FARMER_UUID, "h1", "weight_drop")) is None
    assert (
        asyncio.run(
            wd_mod._persist_durable_cooldown(
                VALID_FARMER_UUID,
                "254712345678",
                "h1",
                "weight_drop",
                "high",
                datetime.now(timezone.utc),
                180,
            )
        )
        is False
    )


# ============================================================================
# 6. Non-UUID uid Safely Skips DB & URL Encoding
# ============================================================================


def test_non_uuid_uid_skips_supabase_cooldown_queries_and_upserts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)
    non_uuid = "user-5p-legacy-string"

    assert wd_mod._is_valid_uuid_str(non_uuid) is False
    assert wd_mod._is_valid_uuid_str(VALID_FARMER_UUID) is True

    fetched = asyncio.run(wd_mod._fetch_durable_cooldown_until_epoch(non_uuid, "hive 1", "weight_drop"))
    assert fetched is None
    persisted = asyncio.run(
        wd_mod._persist_durable_cooldown(
            non_uuid,
            "254712345678",
            "hive 1",
            "weight_drop",
            "high",
            datetime.now(timezone.utc),
            180,
        )
    )
    assert persisted is False

    res = asyncio.run(
        wd_mod.evaluate_colony_watchdog(
            non_uuid,
            {"hive_name": "Hive 1", "weight_delta_24h_kg": -1.0},
            dispatch=True,
        )
    )
    assert res["dispatched"] is True
    assert not [
        r for r in state["requests"]
        if r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]


def test_fetch_url_encodes_special_characters_in_hive_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _install_fake_supabase_cooldowns(monkeypatch)
    asyncio.run(
        wd_mod._fetch_durable_cooldown_until_epoch(
            VALID_FARMER_UUID,
            "hive #12 / north&east",
            "weight_drop",
        )
    )
    cd_gets = [
        r for r in state["requests"]
        if r["method"] == "GET" and r["path"].endswith("/rest/v1/wa_alert_cooldowns")
    ]
    assert len(cd_gets) == 1
    assert "hive%20%2312%20%2F%20north%26east" in cd_gets[0]["url"]


# ============================================================================
# 7. AST Vercel Safety Check (Zero Top-Level Heavy Imports)
# ============================================================================


def test_ceba_watchdog_has_no_top_level_heavy_imports() -> None:
    forbidden_roots = {"numpy", "PIL", "cv2", "torch", "onnxruntime", "scipy", "librosa", "ml"}
    tree = ast.parse(WATCHDOG_PATH.read_text(encoding="utf-8"), filename=str(WATCHDOG_PATH))
    offenders: List[Tuple[int, str]] = []
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in forbidden_roots:
                    offenders.append((node.lineno, alias.name))
        elif isinstance(node, ast.ImportFrom) and node.module:
            root = node.module.split(".")[0]
            if root in forbidden_roots:
                offenders.append((node.lineno, node.module))
    assert not offenders, f"Forbidden top-level heavy imports in _ceba_watchdog.py: {offenders}"
