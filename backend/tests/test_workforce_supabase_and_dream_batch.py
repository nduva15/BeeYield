"""Tests for SupabaseWorkforceStore fallback, nightly Dreaming batch runner, and Ops MCP routes."""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.api_v1.endpoints.workforce_mcp import get_workforce_store, router as workforce_router
from app.mcp_workforce.server import InMemoryWorkforceStore, WorkforceTaskService
from app.mcp_workforce.supabase_store import SupabaseWorkforceStore
from app.services.dreaming_batch import run_nightly_dreaming_batch


@pytest.mark.asyncio
async def test_supabase_store_falls_back_cleanly_offline_and_supports_ops_lifecycle() -> None:
    store = SupabaseWorkforceStore(fallback=InMemoryWorkforceStore())
    svc = WorkforceTaskService(store=store)

    created = await svc.dispatch_human_task(
        farmer_id="frm_200",
        task_type="spray_verify",
        objective="Confirm neighboring mango spray schedule",
        target_contact_name="Orchard Lead",
        target_phone_or_location="+254711000111",
        facts_known=["10 BeeYield hives on north boundary"],
        must_not_agree_to=["Do not accept aerial spraying without 12h notice"],
        hive_id="KIB-H03",
    )
    task_id = created["taskId"]

    open_tasks = await store.list_open_tasks()
    assert any(t["task_id"] == task_id for t in open_tasks)

    assert await store.request_farmer_input(
        task_id=task_id,
        officer_id="off_77",
        input_requests=[{"id": "move", "question": "Close hive entrances until 10 AM?"}],
    )
    assert (await svc.get_human_task_status(farmer_id="frm_200", task_id=task_id))["status"] == "input_required"

    await svc.answer_human_task_question(
        farmer_id="frm_200", task_id=task_id, responses={"move": "Yes"}
    )
    assert await store.complete_workforce_task(
        task_id=task_id,
        officer_id="off_77",
        result={"confirmed": True, "safe_entry_time": "10:00 EAT"},
    )
    done = await svc.get_human_task_status(farmer_id="frm_200", task_id=task_id)
    assert done["status"] == "completed"
    assert done["result"]["safe_entry_time"] == "10:00 EAT"


@pytest.mark.asyncio
async def test_run_nightly_dreaming_batch_persists_and_formats_bilingual_digests() -> None:
    inserted: List[Dict[str, Any]] = []

    async def fake_insert(table: str, row: Dict[str, Any]) -> Dict[str, Any]:
        inserted.append({"table": table, "row": row})
        return {"success": True}

    result = await run_nightly_dreaming_batch(
        [
            {
                "owner_farmer_id": "frm_en",
                "preferred_language": "en",
                "existing_facts": [{"text": "KIB-H12 appears queenless", "hive_id": "KIB-H12"}],
                "framesense_events": [{"hive_id": "KIB-H12", "eggs_confirmed": True}],
            },
            {
                "owner_farmer_id": "frm_sw",
                "preferred_language": "sw",
                "recent_chats": [{"text": "KIB-H04 harvested 6 kg honey"}],
            },
        ],
        consolidation_date=date(2026, 12, 24),
        persist=True,
        db_insert_fn=fake_insert,
    )

    assert result["farmers_processed"] == 2
    assert result["persisted_count"] == 2
    assert len(inserted) == 2
    assert inserted[0]["table"] == "ceba_memory_versions"

    en_item, sw_item = result["digest_items"]
    assert en_item["alert_type"] == "morning_apiary_brief"
    assert en_item["contradictions_resolved_count"] == 1
    assert en_item["summary"].startswith("Morning Apiary Brief:")
    assert sw_item["preferred_language"] == "sw"
    assert sw_item["summary"].startswith("Muhtasari wa Asubuhi:")


def test_workforce_ops_routes_enforce_token_and_transition_status(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "test-secret-token")
    mem_store = SupabaseWorkforceStore(fallback=InMemoryWorkforceStore())

    app = FastAPI()
    app.include_router(workforce_router)
    app.dependency_overrides[get_workforce_store] = lambda: mem_store
    client = TestClient(app)

    # Unauthorized request must be rejected
    assert client.get("/workforce/tasks").status_code == 401

    headers = {"X-Internal-Token": "test-secret-token"}
    resp = client.get("/workforce/tasks", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["count"] == 0

    # Create a task directly in fallback store and drive ops endpoints
    import asyncio
    from datetime import datetime, timedelta, timezone

    asyncio.run(
        mem_store._fallback.create_workforce_task(
            task_id="tsk_ops_demo_1",
            owner_farmer_id="frm_1",
            task_type="phone_call",
            brief={"objective": "Call agrovet"},
            spend_limit_kes=1500,
            expires_at_utc=datetime.now(timezone.utc) + timedelta(hours=6),
        )
    )

    ask_resp = client.post(
        "/workforce/tasks/tsk_ops_demo_1/ask",
        headers=headers,
        json={"officer_id": "off_9", "input_requests": [{"id": "q1", "question": "Approve?"}]},
    )
    assert ask_resp.status_code == 200
    assert ask_resp.json()["status"] == "input_required"

    comp_resp = client.post(
        "/workforce/tasks/tsk_ops_demo_1/complete",
        headers=headers,
        json={"officer_id": "off_9", "result": {"ordered": True}},
    )
    assert comp_resp.status_code == 200
    assert comp_resp.json()["status"] == "completed"
