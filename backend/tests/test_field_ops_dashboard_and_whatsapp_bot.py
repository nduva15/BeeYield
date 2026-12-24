"""
End-to-end tests for:
  1. Field Ops Dashboard REST API (`/api/v1/ops/tasks*`) matching `FieldOpsQueueView.tsx`
  2. Atomic single-winner claiming & strict PII isolation
  3. Server-side KES spend-cap enforcement & WhatsApp budget-override loop
  4. Ops WhatsApp Coordinator Bot (`OPS QUEUE`, `OPS_CLAIM:`, `OPS ASK`, `OPS DONE`, `OPS FAIL`)
  5. Bidirectional farmer reply routing (`TASK_REPLY:...` buttons + plain-text via active question)
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.api_v1.endpoints.field_ops import (
    get_farmer_contact_lookup,
    get_field_ops_store,
    get_field_ops_wa_client,
    router as field_ops_router,
)
from app.core import security
from app.mcp_workforce.server import InMemoryWorkforceStore
from app.mcp_workforce.supabase_store import SupabaseWorkforceStore
from app.services.inbound_worker import InboundWorker
from app.services.ops_whatsapp_bot import OpsWhatsAppCoordinatorBot


class _CapturingWaClient:
    def __init__(self) -> None:
        self.messages: List[Dict[str, Any]] = []

    async def send_interactive_buttons(
        self, *, to_wa_id: str, body_text: str, buttons: List[Dict[str, str]]
    ) -> Dict[str, Any]:
        self.messages.append({"kind": "buttons", "to": to_wa_id, "body": body_text, "buttons": buttons})
        return {"ok": True}

    async def send_text(self, *, to_wa_id: str, body: str) -> Dict[str, Any]:
        self.messages.append({"kind": "text", "to": to_wa_id, "body": body, "buttons": []})
        return {"ok": True}


class _FakeSessionRepo:
    def __init__(self, sessions: Dict[str, Dict[str, Any]]) -> None:
        self._sessions = sessions

    async def get_session_by_wa_id(self, wa_id: str) -> Optional[Dict[str, Any]]:
        return self._sessions.get(wa_id)

    async def update_message_status(self, *args: Any, **kwargs: Any) -> None:
        return None


async def _seed_store_async() -> tuple[SupabaseWorkforceStore, InMemoryWorkforceStore]:
    mem = InMemoryWorkforceStore()
    mem.register_officer(
        officer_id="off_grace",
        user_id="uid_grace",
        wa_id="254700111222",
        display_name="Grace M.",
    )
    mem.register_officer(
        officer_id="off_peter",
        user_id="uid_peter",
        wa_id="254700333444",
        display_name="Peter K.",
    )
    await mem.create_workforce_task(
        task_id="tsk_agrovet_001",
        owner_farmer_id="frm_amina",
        task_type="supplier_quote",
        brief={
            "objective": "Reserve 2 packs Formic Pro strips at Kibwezi Agrovet",
            "target_contact_name": "Kibwezi Agrovet",
            "target_phone_or_location": "+254711222333",
            "hive_id": "KIB-H12",
            "facts_known": ["Varroa wash 4.5%"],
            "must_not_agree_to": ["Do not pay above KES 3,000"],
        },
        spend_limit_kes=3000,
        expires_at_utc=datetime.now(timezone.utc) + timedelta(hours=8),
    )
    return SupabaseWorkforceStore(fallback=mem), mem


def _seed_store() -> tuple[SupabaseWorkforceStore, InMemoryWorkforceStore]:
    return asyncio.run(_seed_store_async())


# ---------------------------------------------------------------------------
# 1. Field Ops Dashboard REST API
# ---------------------------------------------------------------------------

def test_field_ops_api_auth_atomic_claim_spend_cap_override_and_complete() -> None:
    store, mem = _seed_store()
    wa = _CapturingWaClient()
    active_user: Dict[str, Any] = {"sub": "uid_intruder", "email": "random@example.com"}

    async def _fake_lookup(farmer_id: str) -> Optional[Dict[str, Any]]:
        if farmer_id == "frm_amina":
            return {"farmer_id": "frm_amina", "wa_id": "254712345678", "preferred_language": "en"}
        return None

    app = FastAPI()
    app.include_router(field_ops_router, prefix="/api/v1")
    app.dependency_overrides[security.get_current_user] = lambda: active_user
    app.dependency_overrides[get_field_ops_store] = lambda: store
    app.dependency_overrides[get_field_ops_wa_client] = lambda: wa
    app.dependency_overrides[get_farmer_contact_lookup] = lambda: _fake_lookup
    client = TestClient(app)

    # Non-officer/non-admin user MUST be rejected with 403
    assert client.get("/api/v1/ops/tasks").status_code == 403

    # Switch to allowlisted officer Grace
    active_user = {"sub": "uid_grace", "email": "grace@beeyield.com"}
    list_resp = client.get("/api/v1/ops/tasks?status=working")
    assert list_resp.status_code == 200
    body = list_resp.json()
    assert body["count"] == 1
    task_view = body["tasks"][0]
    assert task_view["task_id"] == "tsk_agrovet_001"
    # Strict PII isolation: never expose owner_farmer_id to ops dashboard
    assert "owner_farmer_id" not in task_view

    # Grace claims atomically -> 200
    claim_a = client.post("/api/v1/ops/tasks/tsk_agrovet_001/claim")
    assert claim_a.status_code == 200
    assert claim_a.json()["assigned_officer_id"] == "uid_grace"

    # Peter tries to claim the exact same brief -> 409 Conflict (single-winner lock)
    active_user = {"sub": "uid_peter", "email": "peter@beeyield.com"}
    claim_b = client.post("/api/v1/ops/tasks/tsk_agrovet_001/claim")
    assert claim_b.status_code == 409

    # Back to Grace: attempting to complete over KES 3,000 cap -> 400 Bad Request
    active_user = {"sub": "uid_grace", "email": "grace@beeyield.com"}
    over_cap = client.post(
        "/api/v1/ops/tasks/tsk_agrovet_001/complete",
        json={"outcome_summary": "Bought 2 packs", "total_kes": 4200},
    )
    assert over_cap.status_code == 400
    assert "exceeds approved spend cap" in over_cap.json()["detail"].lower()

    # Grace asks farmer for KES 4,500 budget override via WhatsApp
    ask_resp = client.post(
        "/api/v1/ops/tasks/tsk_agrovet_001/ask-farmer",
        json={
            "question_en": "Formic Pro price is KES 4,200 today. Approve budget update?",
            "quick_options": ["Approve", "Skip"],
            "requested_spend_override_kes": 4500,
        },
    )
    assert ask_resp.status_code == 200
    assert ask_resp.json()["status"] == "input_required"
    assert len(wa.messages) == 1
    assert wa.messages[0]["to"] == "254712345678"
    assert wa.messages[0]["buttons"][0]["id"].startswith("TASK_REPLY:tsk_agrovet_001:")

    # Farmer replies "Approve" -> unlocks KES 4,500 cap and returns task to working
    req_id = ask_resp.json()["input_requests"][0]["request_id"]
    resumed = asyncio.run(
        store.record_farmer_reply(
            owner_farmer_id="frm_amina",
            reply_text="Approve",
            task_id="tsk_agrovet_001",
            request_id=req_id,
        )
    )
    assert resumed is not None
    assert resumed["status"] == "working"
    assert resumed["input_responses_json"]["approved_spend_override_kes"] == 4500

    # Now Grace completes at KES 4,200 -> 200 & deterministic WhatsApp summary sent to farmer
    done_resp = client.post(
        "/api/v1/ops/tasks/tsk_agrovet_001/complete",
        json={
            "outcome_summary": "Reserved 2 packs Formic Pro at Kibwezi Agrovet for pickup.",
            "supplier_or_contact": "Kibwezi Agrovet",
            "total_kes": 4200,
            "recommended_followup_days": 14,
        },
    )
    assert done_resp.status_code == 200
    assert done_resp.json()["status"] == "completed"
    assert done_resp.json()["result"]["total_kes"] == 4200
    assert "KES 4,200" in wa.messages[-1]["body"]
    assert "14 days" in wa.messages[-1]["body"]


def test_field_ops_api_fail_endpoint_notifies_farmer() -> None:
    store, _ = _seed_store()
    wa = _CapturingWaClient()
    active_user = {"sub": "uid_grace", "email": "grace@beeyield.com"}

    async def _fake_lookup(farmer_id: str) -> Optional[Dict[str, Any]]:
        return {"farmer_id": farmer_id, "wa_id": "254712345678", "preferred_language": "sw"}

    app = FastAPI()
    app.include_router(field_ops_router, prefix="/api/v1")
    app.dependency_overrides[security.get_current_user] = lambda: active_user
    app.dependency_overrides[get_field_ops_store] = lambda: store
    app.dependency_overrides[get_field_ops_wa_client] = lambda: wa
    app.dependency_overrides[get_farmer_contact_lookup] = lambda: _fake_lookup
    client = TestClient(app)

    assert client.post("/api/v1/ops/tasks/tsk_agrovet_001/claim").status_code == 200
    fail_resp = client.post(
        "/api/v1/ops/tasks/tsk_agrovet_001/fail",
        json={"reason_code": "out_of_stock", "notes": "Kibwezi Agrovet restocks Friday."},
    )
    assert fail_resp.status_code == 200
    assert fail_resp.json()["status"] == "failed"
    assert "imesimamishwa" in wa.messages[-1]["body"].lower()


# ---------------------------------------------------------------------------
# 2. Ops WhatsApp Coordinator Bot + InboundWorker Bidirectional Loop
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ops_whatsapp_bot_full_bidirectional_coordinator_and_farmer_loop() -> None:
    store, _ = await _seed_store_async()
    wa = _CapturingWaClient()

    async def _fake_lookup(farmer_id: str) -> Optional[Dict[str, Any]]:
        if farmer_id == "frm_amina":
            return {"farmer_id": "frm_amina", "wa_id": "254712345678", "preferred_language": "sw"}
        return None

    ops_bot = OpsWhatsAppCoordinatorBot(store=store, wa_client=wa, farmer_lookup=_fake_lookup)
    repo = _FakeSessionRepo(
        {
            "254712345678": {
                "farmer_id": "frm_amina",
                "wa_id": "254712345678",
                "verified": True,
                "preferred_language": "sw",
            }
        }
    )
    worker = InboundWorker(repo=repo, client=wa, ops_bot=ops_bot)

    # 1. Unallowlisted WhatsApp number attempting OPS_CLAIM MUST fail closed
    intruder = await worker.process_event(
        {
            "wamid": "wamid.ops.intruder",
            "wa_id": "254799999999",
            "message_type": "interactive",
            "interactive": {"id": "OPS_CLAIM:tsk_agrovet_001", "title": "Claim Brief"},
        }
    )
    assert intruder["status"] == "ops_command_processed"
    assert intruder["ops_result"]["status"] == "unauthorized_officer"
    assert len(wa.messages) == 0

    # 2. Allowlisted officer Grace lists queue via `OPS QUEUE`
    q_res = await worker.process_event(
        {
            "wamid": "wamid.ops.queue",
            "wa_id": "254700111222",
            "message_type": "text",
            "text": "OPS QUEUE",
        }
    )
    assert q_res["ops_result"]["status"] == "queue_listed"
    assert wa.messages[-1]["buttons"][0]["id"] == "OPS_CLAIM:tsk_agrovet_001"

    # 3. Grace taps `OPS_CLAIM:tsk_agrovet_001` -> claims atomically & receives scoped brief
    claim_res = await worker.process_event(
        {
            "wamid": "wamid.ops.claim",
            "wa_id": "254700111222",
            "message_type": "interactive",
            "interactive": {"id": "OPS_CLAIM:tsk_agrovet_001", "title": "Claim Brief"},
        }
    )
    assert claim_res["ops_result"]["status"] == "claimed"
    assert "Kibwezi Agrovet" in wa.messages[-1]["body"]

    # 4. Grace asks farmer mid-call with `| CAP 3600` override
    ask_res = await worker.process_event(
        {
            "wamid": "wamid.ops.ask",
            "wa_id": "254700111222",
            "message_type": "text",
            "text": "OPS ASK tsk_agrovet_001 Agrovet price is KES 3,500. Approve? | CAP 3600 | OPTS Ndio,Ghairi",
        }
    )
    assert ask_res["ops_result"]["status"] == "input_required"
    farmer_msgs = [m for m in wa.messages if m["to"] == "254712345678"]
    assert len(farmer_msgs) == 1
    assert "KES 3,600" in farmer_msgs[0]["body"]

    # 5. Farmer replies in plain Kiswahili text ("Ndio") -> routed via ceba_active_workforce_questions
    reply_res = await worker.process_event(
        {
            "wamid": "wamid.farmer.reply",
            "wa_id": "254712345678",
            "message_type": "text",
            "text": "Ndio",
        }
    )
    assert reply_res["status"] == "workforce_farmer_reply_routed"
    assert reply_res["reply_result"]["effective_spend_cap_kes"] == 3600
    # Officer Grace receives WhatsApp resume notification with updated cap
    officer_msgs = [m for m in wa.messages if m["to"] == "254700111222"]
    assert any("Farmer Replied" in m["body"] and "KES 3,600" in m["body"] for m in officer_msgs)

    # 6. Grace closes brief via `OPS DONE tsk_agrovet_001 3500 Reserved Formic Pro`
    done_res = await worker.process_event(
        {
            "wamid": "wamid.ops.done",
            "wa_id": "254700111222",
            "message_type": "text",
            "text": "OPS DONE tsk_agrovet_001 3500 Reserved 2 packs Formic Pro at Kibwezi Agrovet",
        }
    )
    assert done_res["ops_result"]["status"] == "completed"
    farmer_msgs = [m for m in wa.messages if m["to"] == "254712345678"]
    assert any("Kazi imekamilika" in m["body"] and "KES 3,500" in m["body"] for m in farmer_msgs)
