"""
End-to-end verification tests for Dream-style CEBA AI on WhatsApp:
- Field Ops Coordinator API (atomic claim lock, hard KES spend cap, strict PII isolation)
- WhatsApp Workforce Bridge (Meta <23h50m interactive buttons vs >24h utility templates)
- Farmer WhatsApp replies (`TASK_ANS:*` buttons + plain-text active question routing)
- Low-bandwidth Ops WhatsApp Coordinator fallback (`OPS_CLAIM`, `ASK`, `DONE`)
- MCP 2026-07-28 Tasks lifecycle (`tools/call`, `tasks/get`, `tasks/update`, `tasks/result`, `tasks/cancel`)
- CEBA Agent Tools (`delegate_field_task`, `check_field_task`, `cancel_field_task`)
- 02:00 EAT Nightly Dreaming consolidator (`ceba_memory_versions`, contradiction detection, EN/SW morning briefs)
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from api import _ceba_agent_tools as agent_tools
from api import _ceba_dreaming as dreaming
from api import _ceba_memory as ceba_memory
from api import _ceba_workforce as workforce
from api import _ceba_workforce_bridge as bridge
import api.index as api_index


@pytest.fixture(autouse=True)
def _clean_env_and_state(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "BEEYIELD_OPS_OFFICER_PHONES",
        "CRON_SECRET",
    ):
        monkeypatch.delenv(var, raising=False)
    workforce.reset_workforce_state()
    bridge.reset_bridge_state()
    dreaming.reset_dreaming_state()
    ceba_memory._MEM_MEMORIES_BY_USER.clear()
    agent_tools._MEM_TASKS.clear()


def _make_ops_app(officer_id: str = "officer_alice", role: str = "beeyield_field_officer") -> FastAPI:
    app = FastAPI()

    @app.middleware("http")
    async def inject_officer(request: Request, call_next):
        hdr_officer = request.headers.get("X-Test-Officer")
        hdr_role = request.headers.get("X-Test-Role", role)
        if hdr_officer != "NONE":
            request.state.auth_user = {
                "sub": hdr_officer or officer_id,
                "name": "Field Officer",
                "roles": [hdr_role] if hdr_role else [],
            }
        return await call_next(request)

    workforce.register_ceba_workforce_routes(app)
    dreaming.register_ceba_dreaming_routes(app)
    return app


@pytest.mark.asyncio
async def test_pii_isolation_atomic_claim_and_spend_cap_override_loop() -> None:
    farmer_id = "farmer_secret_99"
    farmer_wa = "+254711223344"

    # Inject active farmer session inside Meta 24h window
    bridge.set_farmer_session_resolver(
        lambda uid: {
            "farmer_id": uid,
            "wa_id": farmer_wa,
            "first_name": "Juma",
            "preferred_lang": "en",
            "last_inbound_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
        }
        if uid == farmer_id
        else None
    )

    # Attempt to pass farmer PII keys inside brief_json — sanitizer MUST strip them
    created = await workforce.create_workforce_task(
        owner_farmer_id=farmer_id,
        task_type="supplier_quote",
        brief_json={
            "objective": "Check Apivar strip stock and reserve 2 packs at Kibwezi Agrovet",
            "target_contact_name": "Kibwezi Agrovet",
            "target_phone_or_location": "+254700999888",
            "hive_id": "KIB-004",
            "facts_known": ["Varroa wash measured 4.2%"],
            "must_not_agree_to": ["Do not exceed KES 1,500 without farmer approval"],
            "owner_farmer_id": farmer_id,
            "wa_id": farmer_wa,
            "farmer_phone": farmer_wa,
            "raw_chat_history": "PRIVATE CHAT SHOULD NEVER LEAK",
        },
        spend_limit_kes=1500,
    )
    task_id = created["task_id"]

    app = _make_ops_app()
    client = TestClient(app)

    # 1. Strict PII isolation in /api/v1/ops/tasks
    resp_list = client.get("/api/v1/ops/tasks")
    assert resp_list.status_code == 200
    raw_json = json.dumps(resp_list.json())
    assert farmer_id not in raw_json
    assert farmer_wa not in raw_json
    assert "PRIVATE CHAT" not in raw_json
    assert resp_list.json()["tasks"][0]["spend_limit_kes"] == 1500

    # 2. Unauthorized role rejected with 403
    resp_forbid = client.get("/api/v1/ops/tasks", headers={"X-Test-Role": "farmer"})
    assert resp_forbid.status_code == 403

    # 3. Atomic Claim Lock: Officer 1 wins, Officer 2 gets 409 Conflict
    c1 = client.post(f"/api/v1/ops/tasks/{task_id}/claim", headers={"X-Test-Officer": "officer_1"})
    assert c1.status_code == 200
    assert c1.json()["assigned_officer_id"] == "officer_1"

    c2 = client.post(f"/api/v1/ops/tasks/{task_id}/claim", headers={"X-Test-Officer": "officer_2"})
    assert c2.status_code == 409

    # 4. Hard KES Spend-Cap Enforcement: 2100 > 1500 rejected with 400
    over_resp = client.post(
        f"/api/v1/ops/tasks/{task_id}/complete",
        headers={"X-Test-Officer": "officer_1"},
        json={"outcome_summary": "Reserved 2 Formic Pro packs at Kibwezi Agrovet", "total_kes": 2100},
    )
    assert over_resp.status_code == 400
    assert "exceeds farmer spend cap" in over_resp.json()["detail"]

    # 5. Officer asks farmer mid-call via WhatsApp with spend override request
    ask_resp = client.post(
        f"/api/v1/ops/tasks/{task_id}/ask-farmer",
        headers={"X-Test-Officer": "officer_1"},
        json={
            "question_en": "Apivar is out of stock. Formic Pro is KES 2,100. Approve substitute?",
            "question_sw": "Apivar imeisha. Formic Pro ni KES 2,100. Tukubali?",
            "quick_options": ["Approve KES 2,100", "Skip"],
            "requested_spend_override_kes": 2200,
        },
    )
    assert ask_resp.status_code == 200
    assert ask_resp.json()["status"] == "input_required"
    req_id = ask_resp.json()["input_requests"][-1]["request_id"]

    # Verify WhatsApp bridge sent interactive Reply Buttons (inside Meta 24h window)
    dispatches = bridge.get_bridge_dispatch_log()
    assert any(d["routing_key"] == "workforce.task.input_required" and d["mode"] == "interactive_buttons" for d in dispatches)

    # 6. Farmer taps button 0 (`TASK_ANS:{task_id}:{req_id}:0`) -> resumes to `working` with override
    btn_res = await bridge.handle_farmer_task_button_reply(
        farmer_id=farmer_id,
        raw_interactive_id=f"TASK_ANS:{task_id}:{req_id}:0",
        lang="en",
    )
    assert btn_res and btn_res["ok"] is True
    assert btn_res["approved_spend_override_kes"] == 2200

    # 7. Officer can now complete at KES 2,100 and auto-schedule +14d follow-up
    done_resp = client.post(
        f"/api/v1/ops/tasks/{task_id}/complete",
        headers={"X-Test-Officer": "officer_1"},
        json={
            "outcome_summary": "Reserved 2 Formic Pro packs at Kibwezi Agrovet for pickup at 4pm",
            "supplier_or_contact": "Kibwezi Agrovet",
            "total_kes": 2100,
            "recommended_followup_days": 14,
        },
    )
    assert done_resp.status_code == 200
    assert done_resp.json()["status"] == "completed"
    assert done_resp.json()["result"]["total_kes"] == 2100

    # Verify completion WhatsApp dispatch + auto +14d follow-up task created
    completed_dispatch = [d for d in bridge.get_bridge_dispatch_log() if d["routing_key"] == "workforce.task.completed"]
    assert completed_dispatch and completed_dispatch[-1]["followup_scheduled"] is True
    assert len(agent_tools._MEM_TASKS.get(farmer_id, [])) == 1


@pytest.mark.asyncio
async def test_meta_24h_window_closed_uses_utility_template_and_plain_text_reply() -> None:
    farmer_id = "farmer_old_window"
    bridge.set_farmer_session_resolver(
        lambda uid: {
            "farmer_id": uid,
            "wa_id": "+254722000111",
            "first_name": "Amina",
            "preferred_lang": "sw",
            "last_inbound_at": (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat(),
        }
    )

    row = await workforce.create_workforce_task(
        owner_farmer_id=farmer_id,
        task_type="phone_call",
        brief_json={
            "objective": "Confirm mango block spray schedule with farm manager",
            "target_contact_name": "Kibarani Farm Manager",
            "target_phone_or_location": "+254700111222",
        },
        spend_limit_kes=500,
    )
    await workforce.claim_workforce_task(row["task_id"], "officer_kibwezi")
    req = {
        "request_id": "q_tpl_1",
        "question_en": "Manager wants to spray at 5pm. Should we close hive entrances?",
        "question_sw": "Meneja anapanga kunyunyiza saa 11 jioni. Tufunge milango ya mizinga?",
        "quick_options": ["Ndiyo", "Hapana"],
        "requested_spend_override_kes": 1000,
    }
    await workforce.set_task_input_required(task_id=row["task_id"], officer_id="officer_kibwezi", input_request=req)
    dispatch = await bridge.dispatch_workforce_event(
        "workforce.task.input_required",
        {"task_id": row["task_id"], "farmer_id": farmer_id, "input_request": req},
    )
    assert dispatch["window_open"] is False
    assert dispatch["mode"] == "utility_template"
    assert dispatch["delivery"]["template_name"] == "ceba_task_question"

    # Farmer replies in plain Kiswahili text ("Ndiyo, kubali") -> routes back & resumes working
    txt_res = await bridge.handle_farmer_active_question_text_reply(
        farmer_id=farmer_id,
        text="Ndiyo, kubali kufunga milango",
        lang="sw",
    )
    assert txt_res and txt_res["handled"] is True
    assert txt_res["approved_spend_override_kes"] == 1000
    reloaded = await workforce.get_workforce_task_for_owner(row["task_id"], farmer_id)
    assert reloaded and reloaded["status"] == "working"


@pytest.mark.asyncio
async def test_ops_whatsapp_low_bandwidth_coordinator_fallback() -> None:
    farmer_id = "farmer_kibwezi_01"
    officer_phone = "+254799887766"
    bridge.set_farmer_session_resolver(
        lambda uid: {
            "farmer_id": uid,
            "wa_id": "+254712345678",
            "first_name": "Peter",
            "preferred_lang": "en",
            "last_inbound_at": datetime.now(timezone.utc).isoformat(),
        }
    )

    await workforce.register_field_officer(
        officer_id="off_kibwezi_1",
        wa_id=officer_phone,
        display_name="Mwangi Field Tech",
        region="Kibwezi",
    )
    row = await workforce.create_workforce_task(
        owner_farmer_id=farmer_id,
        task_type="field_visit",
        brief_json={
            "objective": "Inspect Hive KIB-012 for ant intrusion and grease stand legs",
            "target_contact_name": "Kiunduani Apiary",
            "target_phone_or_location": "Kiunduani Sector B",
            "hive_id": "KIB-012",
        },
        spend_limit_kes=1500,
    )
    tid = row["task_id"]
    short_id = tid[-6:]

    # Unauthorized phone blocked
    unauth = await bridge.handle_ops_whatsapp_command(phone_e164="+254700000000", interactive_id=f"OPS_CLAIM:{tid}")
    assert unauth and unauth["authorized"] is False

    # Allowlisted officer claims via button
    claimed = await bridge.handle_ops_whatsapp_command(phone_e164=officer_phone, interactive_id=f"OPS_CLAIM:{tid}")
    assert claimed and claimed["ok"] is True and claimed["action"] == "ops_claim"
    assert farmer_id not in claimed["reply"]

    # Officer tries DONE over spend cap -> rejected
    over = await bridge.handle_ops_whatsapp_command(
        phone_e164=officer_phone,
        text=f"DONE {short_id} KES:3000: Bought expensive stand",
    )
    assert over and over["ok"] is False and over["action"] == "ops_done_rejected"

    # Officer completes within budget
    done = await bridge.handle_ops_whatsapp_command(
        phone_e164=officer_phone,
        text=f"DONE {short_id} KES:800: Greased all 4 legs and cleared safari ant trail",
    )
    assert done and done["ok"] is True and done["action"] == "ops_complete"
    final_row = await workforce.get_workforce_task_for_owner(tid, farmer_id)
    assert final_row and final_row["status"] == "completed"


@pytest.mark.asyncio
async def test_mcp_2026_tasks_lifecycle_and_owner_scoping() -> None:
    mcp_app = FastAPI()

    @mcp_app.middleware("http")
    async def inject_mcp_farmer(request: Request, call_next):
        uid = request.headers.get("X-MCP-Farmer")
        if uid:
            request.state.mcp_farmer_id = uid
        return await call_next(request)

    mcp_app.add_api_route("/api/mcp", api_index.mcp_info, methods=["GET"])
    mcp_app.add_api_route("/api/mcp", api_index.mcp_rpc, methods=["POST"])
    client = TestClient(mcp_app)

    # 1. Initialize advertises MCP Tasks extension
    init = client.post("/api/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init.status_code == 200
    init_res = init.json()["result"]
    assert init_res["protocolVersion"] == "2026-07-28"
    assert "io.modelcontextprotocol/tasks" in init_res["capabilities"]["extensions"]

    # 2. Unauthenticated ceba_delegate_field_task rejected with -32001
    unauth = client.post(
        "/api/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "ceba_delegate_field_task",
                "arguments": {
                    "task_type": "spray_verify",
                    "objective": "Verify neighbor spray schedule",
                    "target_contact_name": "Neighbor Farm",
                    "target_phone_or_location": "Kibwezi East",
                },
            },
        },
    )
    assert unauth.json()["error"]["code"] == -32001

    # 3. Authenticated ceba_delegate_field_task returns CreateTaskResult
    created = client.post(
        "/api/mcp",
        headers={"X-MCP-Farmer": "farmer_mcp_1"},
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "ceba_delegate_field_task",
                "arguments": {
                    "task_type": "spray_verify",
                    "objective": "Verify neighbor mango orchard spray window for Friday",
                    "target_contact_name": "East Orchard",
                    "target_phone_or_location": "Kibwezi East",
                    "spend_limit_kes": 1000,
                },
            },
        },
    )
    res_obj = created.json()["result"]
    assert res_obj["resultType"] == "task"
    task_id = res_obj["task"]["taskId"]
    assert res_obj["task"]["status"] == "working"

    # 4. Different farmer cannot read task via tasks/get
    wrong_owner = client.post(
        "/api/mcp",
        headers={"X-MCP-Farmer": "farmer_other"},
        json={"jsonrpc": "2.0", "id": 4, "method": "tasks/get", "params": {"taskId": task_id}},
    )
    assert wrong_owner.json()["error"]["code"] == -32004

    # 5. Officer asks clarification -> MCP tasks/get shows input_required -> tasks/update resumes working
    await workforce.claim_workforce_task(task_id, "off_1")
    await workforce.set_task_input_required(
        task_id=task_id,
        officer_id="off_1",
        input_request={"request_id": "q_mcp", "question_en": "Confirm evening window?", "quick_options": ["Yes"]},
    )
    polled = client.post(
        "/api/mcp",
        headers={"X-MCP-Farmer": "farmer_mcp_1"},
        json={"jsonrpc": "2.0", "id": 5, "method": "tasks/get", "params": {"taskId": task_id}},
    )
    assert polled.json()["result"]["status"] == "input_required"
    assert len(polled.json()["result"]["inputRequests"]) == 1

    upd = client.post(
        "/api/mcp",
        headers={"X-MCP-Farmer": "farmer_mcp_1"},
        json={
            "jsonrpc": "2.0",
            "id": 6,
            "method": "tasks/update",
            "params": {"taskId": task_id, "inputResponses": {"q_mcp": "Yes"}},
        },
    )
    assert upd.json()["result"]["status"] == "working"

    # 6. Complete task -> tasks/result returns structured outcome
    await workforce.complete_workforce_task(
        task_id=task_id,
        officer_id="off_1",
        result_payload={"outcome_summary": "Orchard confirmed spraying moved to 6:30pm after bee flight", "total_kes": 0},
    )
    final_res = client.post(
        "/api/mcp",
        headers={"X-MCP-Farmer": "farmer_mcp_1"},
        json={"jsonrpc": "2.0", "id": 7, "method": "tasks/result", "params": {"taskId": task_id}},
    )
    assert final_res.json()["result"]["status"] == "completed"
    assert final_res.json()["result"]["isError"] is False
    assert "6:30pm" in final_res.json()["result"]["result"]["outcome_summary"]

    # 7. Public MCP tools remain 100% backwards-compatible without auth
    pub = client.post(
        "/api/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 8,
            "method": "tools/call",
            "params": {"name": "beeyield_calculate_hives_per_acre", "arguments": {"crop": "mango", "acres": 5}},
        },
    )
    assert pub.status_code == 200
    assert "recommended_hives" in pub.json()["result"]["content"][0]["text"]


@pytest.mark.asyncio
async def test_ceba_agent_tools_and_nightly_dreaming_consolidator(monkeypatch: pytest.MonkeyPatch) -> None:
    farmer_id = "farmer_dream_01"

    # Delegate via CEBA agent tool (Kiswahili)
    delegated = await agent_tools.execute_agent_tool(
        farmer_id,
        "delegate_field_task",
        {
            "task_type": "supplier_quote",
            "objective": "Get quote for 10 Langstroth supers in Makueni",
            "target_contact_name": "Makueni Carpentry",
            "target_phone_or_location": "Wote Town",
            "spend_limit_kes": 25000,
        },
        channel="whatsapp",
        lang="sw",
    )
    assert delegated["ok"] is True
    tid = delegated["result"]["task_id"]

    # Check via CEBA agent tool
    checked = await agent_tools.execute_agent_tool(farmer_id, "check_field_task", {"task_id": tid}, lang="en")
    assert checked["ok"] is True and checked["result"]["status"] == "working"

    # Complete task so Nightly Dreaming consolidates it
    await workforce.claim_workforce_task(tid, "off_dream")
    await workforce.complete_workforce_task(
        task_id=tid,
        officer_id="off_dream",
        result_payload={"outcome_summary": "10 Langstroth supers quoted at KES 22,000 total", "total_kes": 22000},
    )

    # Seed existing memory & introduce a contradictory update for dreaming to detect
    await ceba_memory.upsert_memory(
        farmer_id,
        memory_key="apiary_hive_count",
        content="Farmer manages 12 Langstroth hives in Kibwezi",
        category="apiary_fact",
    )
    snap1 = await dreaming.consolidate_farmer_memory(
        farmer_id,
        extra_facts=[
            {
                "memory_key": "apiary_hive_count",
                "content": "Farmer manages 18 Langstroth hives in Kibwezi after splitting",
                "category": "apiary_fact",
            }
        ],
    )
    assert snap1["version_number"] == 1
    assert len(snap1["contradictions_json"]) == 1
    assert snap1["contradictions_json"][0]["reason"] == "numeric_update"
    assert "KES 22,000" in snap1["morning_brief_en"]
    assert "KES 22,000" in snap1["morning_brief_sw"]
    assert snap1["source_counts_json"]["sensors_connected"] is False

    # Cron endpoint concealment (404 without CRON_SECRET) + authorized execution
    monkeypatch.setenv("CRON_SECRET", "dream-secret-test")
    app = _make_ops_app()
    client = TestClient(app)

    unauth = client.post("/api/v1/ceba/dream/nightly-run", headers={"X-Test-Officer": "NONE"})
    assert unauth.status_code == 404

    auth_run = client.post(
        "/api/v1/ceba/dream/nightly-run",
        headers={"Authorization": "Bearer dream-secret-test", "X-Test-Officer": "NONE"},
        json={"farmer_ids": [farmer_id]},
    )
    assert auth_run.status_code == 200
    assert auth_run.json()["farmers_processed"] == 1
    assert auth_run.json()["snapshots"][0]["version_number"] == 2
