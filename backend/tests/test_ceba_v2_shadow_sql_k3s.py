"""
CEBA AI v2 Subsystem C Black-Box Acceptance Tests (Backend, Shadow Mode, SQL & k3s):
  - Supabase migration `20261219100000_ceba_v2_framesense_swarm_shadow_mode.sql`
    (idempotent, in-place ALTER framesense_inspections, widened CHECKs,
     extension_officer_assignments + swarm_ground_truth_events, FORCE RLS,
     REVOKE ALL FROM PUBLIC, anon, InitPlan `(SELECT auth.uid())` policies)
  - `'document'` inbound message type normalization across webhook & repository
  - `shadow_mode` county extension officer routing (`Approve & Forward` /
    `Mark False Positive`, fail-closed auth, `swarm_ground_truth_events` verdicts)
  - k3s `infra/k8s/beeyield-ai/workloads/*` restricted PSS & `cnpg/05-networkpolicy.yaml`
  - `backend/requirements.txt` pins `aio-pika>=9.4.0`
"""

from __future__ import annotations

import hashlib
import hmac
import json
from pathlib import Path
import re
from typing import Any, Dict, List

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
import yaml

from app.api.api_v1.endpoints.whatsapp_webhook import (
    router as whatsapp_webhook_router,
    set_whatsapp_webhook_deps,
)
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.proactive_worker import ProactiveWorker

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261219100000_ceba_v2_framesense_swarm_shadow_mode.sql"
)
INFRA_K8S_DIR = REPO_ROOT / "infra" / "k8s" / "beeyield-ai"
WORKLOADS_DIR = INFRA_K8S_DIR / "workloads"
CNPG_NETPOL_PATH = INFRA_K8S_DIR / "cnpg" / "05-networkpolicy.yaml"


def _sign(secret: str, raw_body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


class _RecordingPublisher:
    def __init__(self) -> None:
        self.events: List[Dict[str, Any]] = []

    async def publish_batch(self, events: List[Dict[str, Any]]) -> int:
        self.events.extend(events)
        return len(events)


class _StubWhatsAppClient:
    def __init__(self) -> None:
        self.texts: List[Dict[str, Any]] = []
        self.interactive: List[Dict[str, Any]] = []
        self.templates: List[Dict[str, Any]] = []

    async def send_text(self, to_wa_id: str, body: str) -> Dict[str, Any]:
        self.texts.append({"to": to_wa_id, "body": body})
        return {"ok": True, "message_id": f"wamid.txt.{len(self.texts)}"}

    async def send_interactive_buttons(
        self,
        to_wa_id: str,
        body_text: str,
        buttons: List[Dict[str, str]],
    ) -> Dict[str, Any]:
        self.interactive.append({"to": to_wa_id, "body": body_text, "buttons": buttons})
        return {"ok": True, "message_id": f"wamid.btn.{len(self.interactive)}"}

    async def send_utility_template(
        self,
        to_wa_id: str,
        template_name: str,
        language_code: str,
        body_params: List[str],
        quick_reply_payloads: Any = None,
    ) -> Dict[str, Any]:
        self.templates.append(
            {
                "to": to_wa_id,
                "template": template_name,
                "lang": language_code,
                "params": body_params,
                "payloads": quick_reply_payloads,
            }
        )
        return {"ok": True, "message_id": f"wamid.tpl.{len(self.templates)}"}


# ===========================================================================
# 1. Supabase SQL Migration Structure, Idempotency & Security Advisor Rules
# ===========================================================================


def test_supabase_migration_ceba_v2_shadow_mode_and_rls() -> None:
    assert MIGRATION_PATH.exists(), f"Missing migration: {MIGRATION_PATH}"
    sql = MIGRATION_PATH.read_text(encoding="utf-8")
    low = sql.lower()

    # 1. Idempotency & in-place alteration of framesense_inspections (NEVER drop/recreate)
    assert not re.search(r"drop\s+table\s+.*\bframesense_inspections\b", low)
    assert not re.search(r"create\s+table\s+.*\bframesense_inspections\b", low)
    assert "alter table public.framesense_inspections" in low
    for col in (
        "hive_uuid",
        "farmer_id",
        "wamid",
        "optical_tier",
        "overlay_storage_uri",
        "model_version",
        "shadow_mode",
    ):
        assert f"add column if not exists {col}" in low, f"Missing column {col}"

    # 2. Widened CHECK constraints
    assert "wa_message_dedup_message_type_check" in low
    assert "'document'" in low
    assert "ceba_proactive_runs_run_kind_check" in low
    assert "'harvest_readiness'" in low and "'media_diagnostic'" in low

    # 3. New tables with UUID FKs + Security Advisor RLS compliance
    for tbl in ("public.extension_officer_assignments", "public.swarm_ground_truth_events"):
        assert f"create table if not exists {tbl}" in low
        assert f"alter table {tbl} enable row level security" in low
        assert f"alter table {tbl} force row level security" in low
        assert f"revoke all on {tbl} from public, anon" in low

    assert "(select auth.uid())" in low
    assert "references auth.users(id)" in low
    assert "references public.extension_officer_assignments(id)" in low
    assert "to authenticated" in low
    for policy_block in re.findall(r"create policy[\s\S]*?;", low):
        if "to authenticated" in policy_block or "to anon" in policy_block:
            assert "using (true)" not in policy_block
            assert "with check (true)" not in policy_block


# ===========================================================================
# 2. Inbound 'document' Message Type & Shadow-Mode Officer Routing
# ===========================================================================


def test_webhook_accepts_document_message_type(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "sec-doc-test")
    pub = _RecordingPublisher()
    repo = WhatsAppV27Repository(in_memory=True)
    set_whatsapp_webhook_deps(publisher=pub, repo=repo)
    try:
        app = FastAPI()
        app.include_router(whatsapp_webhook_router)
        client = TestClient(app)

        payload = {
            "object": "whatsapp_business_account",
            "entry": [
                {
                    "id": "waba_1",
                    "changes": [
                        {
                            "field": "messages",
                            "value": {
                                "messaging_product": "whatsapp",
                                "metadata": {"phone_number_id": "100200300"},
                                "contacts": [{"profile": {"name": "Amina"}, "wa_id": "254712345678"}],
                                "messages": [
                                    {
                                        "id": "wamid.doc.1",
                                        "from": "254712345678",
                                        "type": "document",
                                        "document": {
                                            "id": "doc-media-1",
                                            "mime_type": "application/pdf",
                                            "filename": "inspection.pdf",
                                        },
                                    }
                                ],
                            },
                        }
                    ],
                }
            ],
        }
        raw = json.dumps(payload).encode("utf-8")
        resp = client.post(
            "/whatsapp/webhook",
            content=raw,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": _sign("sec-doc-test", raw)},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["queued"] == 1
        assert "whatsapp.inbound.document" in body["routing_keys"]
        assert pub.events[0]["message_type"] == "document"
    finally:
        set_whatsapp_webhook_deps(publisher=None, repo=None)


@pytest.mark.asyncio
async def test_shadow_mode_routes_to_county_officer_and_enforces_fail_closed_verdicts() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    client = _StubWhatsAppClient()

    farmer_id = "00000000-0000-4000-8000-00000000f001"
    await repo.upsert_session(
        wa_id="254711111111",
        farmer_id=farmer_id,
        user_id=farmer_id,
        verified=True,
        preferred_language="en",
    )
    officer_row = await repo.upsert_extension_officer_assignment(
        full_name="Grace Mwangi",
        county="Makueni",
        whatsapp_e164="+254722222222",
        active=True,
    )

    async def _hive_owner(_hive_id: str):
        return (farmer_id, farmer_id)

    worker = ProactiveWorker(repo=repo, client=client, hive_farmer_resolver=_hive_owner)

    # 1. Dual-track SWARM_REPRODUCTIVE with shadow_mode=True -> suppresses farmer, notifies officer
    shadow_event = {
        "event_id": "evt-shadow-001",
        "hive_id": "KBZ-HIVE-01",
        "hive_name": "Kibwezi Hive 01",
        "farmer_id": farmer_id,
        "county": "Makueni",
        "track": "SWARM_REPRODUCTIVE",
        "tier": "IMMINENT",
        "status": "swarm_urgent",
        "severity": "urgent_sms",
        "fused_probability": 0.91,
        "p_swarm_reproductive": 0.88,
        "p_abscond_stress": 0.04,
        "shadow_mode": True,
        "evidence": {"ferrari_temp_drop_c": 1.9, "sound_500_600hz_prob": 0.90},
        "recommended_action_en": "Inspect swarm-margin queen cells and prepare split",
    }
    res_shadow = await worker.process_fusion_event(shadow_event, evaluate_recipes=False)
    assert res_shadow["status"] == "routed_shadow_mode"
    assert res_shadow["shadow_mode"] is True
    assert res_shadow["officer_notified"] is True
    gt_id = res_shadow["ground_truth_event_id"]

    # Farmer MUST NOT have received an alert yet; officer received interactive buttons
    assert len(client.interactive) == 1
    assert client.interactive[0]["to"] == "+254722222222"
    btn_ids = {b["id"] for b in client.interactive[0]["buttons"]}
    btn_titles = {b["title"] for b in client.interactive[0]["buttons"]}
    assert btn_ids == {f"SHADOW_APPROVE:{gt_id}", f"SHADOW_FALSE_POS:{gt_id}"}
    assert btn_titles == {"Approve & Forward", "Mark False Positive"}

    # 2. Fail-closed authorization: unauthorized phone CANNOT approve
    unauth = await worker.handle_officer_shadow_verdict(
        sender_wa_id="254799999999",
        action_token=f"SHADOW_APPROVE:{gt_id}",
    )
    assert unauth["status"] == "unauthorized_officer"
    assert len(client.templates) == 0

    # 3. Authorized officer approves & forwards -> updates ground_truth_events & notifies farmer
    approved = await worker.handle_officer_shadow_verdict(
        sender_wa_id="254722222222",
        action_token=f"SHADOW_APPROVE:{gt_id}",
        officer_notes="Confirmed margin swarm cells",
    )
    assert approved["status"] == "approved_forwarded"
    assert approved["farmer_notified"] is True
    assert approved["ground_truth_event"]["status"] == "approved_forwarded"
    assert approved["ground_truth_event"]["officer_assignment_id"] == officer_row["id"]
    assert len(client.templates) == 1
    assert client.templates[0]["to"] == "254711111111"

    # 4. Second event marked false positive -> never alerts farmer
    shadow_fp_evt = {**shadow_event, "event_id": "evt-shadow-002", "track": "ABSCOND_STRESS"}
    res_shadow_2 = await worker.process_fusion_event(shadow_fp_evt, evaluate_recipes=False)
    gt_id_2 = res_shadow_2["ground_truth_event_id"]

    fp_res = await worker.handle_officer_shadow_verdict(
        sender_wa_id="254722222222",
        action_token=f"SHADOW_FALSE_POS:{gt_id_2}",
        officer_notes="External wind noise",
    )
    assert fp_res["status"] == "marked_false_positive"
    assert fp_res["farmer_notified"] is False
    assert fp_res["ground_truth_event"]["status"] == "marked_false_positive"
    assert len(client.templates) == 1

    # 5. Cross-county officer rejected when officer_assignment_id=None (event county="Makueni")
    await repo.upsert_extension_officer_assignment(
        full_name="Cross County Officer",
        county="Kitui",
        whatsapp_e164="+254733333333",
        active=True,
    )
    unassigned_county_gt = await repo.create_swarm_ground_truth_event(
        farmer_id=farmer_id,
        hive_id="KBZ-HIVE-02",
        event_type="SWARM_REPRODUCTIVE",
        p_swarm_reproductive=0.90,
        p_abscond_stress=0.05,
        p_nominal=0.05,
        fused_prob=0.90,
        officer_assignment_id=None,
        evidence_json={"county": "Makueni"},
    )
    cross_res = await worker.handle_officer_shadow_verdict(
        sender_wa_id="254733333333",
        action_token=f"SHADOW_APPROVE:{unassigned_county_gt['id']}",
    )
    assert cross_res["status"] == "unauthorized_officer_assignment"
    assert len(client.templates) == 1

    # 6. Missing both officer_assignment_id and county fails closed
    no_scope_gt = await repo.create_swarm_ground_truth_event(
        farmer_id=farmer_id,
        hive_id="KBZ-HIVE-03",
        event_type="SWARM_REPRODUCTIVE",
        p_swarm_reproductive=0.90,
        p_abscond_stress=0.05,
        p_nominal=0.05,
        fused_prob=0.90,
        officer_assignment_id=None,
        evidence_json={},
    )
    no_scope_res = await worker.handle_officer_shadow_verdict(
        sender_wa_id="254722222222",
        action_token=f"SHADOW_APPROVE:{no_scope_gt['id']}",
    )
    assert no_scope_res["status"] == "unauthorized_officer_assignment"
    assert len(client.templates) == 1


@pytest.mark.asyncio
async def test_claim_wamid_reclaims_failed_status() -> None:
    repo = WhatsAppV27Repository(in_memory=True)
    assert await repo.claim_wamid(wamid="wamid.retry.1", wa_id="254711111111", message_type="text") is True
    assert await repo.claim_wamid(wamid="wamid.retry.1", wa_id="254711111111", message_type="text") is False
    assert await repo.update_wamid_status("wamid.retry.1", "failed") is True
    assert await repo.claim_wamid(wamid="wamid.retry.1", wa_id="254711111111", message_type="text") is True


# ===========================================================================
# 3. k3s Manifests, CNPG NetworkPolicy & backend/requirements.txt
# ===========================================================================


def test_k3s_beeyield_ai_workloads_cnpg_netpol_and_aio_pika_pin() -> None:
    reqs = (REPO_ROOT / "backend" / "requirements.txt").read_text(encoding="utf-8")
    assert "aio-pika>=9.4.0" in reqs

    cnpg_np = yaml.safe_load(CNPG_NETPOL_PATH.read_text(encoding="utf-8"))
    assert cnpg_np["spec"]["podSelector"]["matchLabels"]["cnpg.io/cluster"] == "beeyield-pg"
    assert cnpg_np["spec"]["policyTypes"] == ["Ingress"]
    db_rule = cnpg_np["spec"]["ingress"][0]
    from_match_labels = [item.get("podSelector", {}).get("matchLabels", {}) for item in db_rule["from"]]
    assert {"app.kubernetes.io/name": "beeyield-api"} in from_match_labels
    assert {"beeyield-ai/db-access": "true"} in from_match_labels
    ports = {p["port"] for p in db_rule["ports"]}
    assert 5432 in ports and 8000 in ports and 6432 not in ports

    kustomize = yaml.safe_load((WORKLOADS_DIR / "kustomization.yaml").read_text(encoding="utf-8"))
    expected_files = [
        "01-rabbitmq.yaml",
        "02-ml-api-gpu.yaml",
        "03-media-worker.yaml",
        "04-proactive-worker.yaml",
        "05-worker-networkpolicy.yaml",
    ]
    assert kustomize["resources"] == expected_files
    assert kustomize["namespace"] == "beeyield-ai"

    for fname in expected_files:
        docs = [d for d in yaml.safe_load_all((WORKLOADS_DIR / fname).read_text(encoding="utf-8")) if d]
        assert docs, f"Empty manifest {fname}"
        for d in docs:
            assert d["metadata"]["namespace"] == "beeyield-ai"
            if d["kind"] in ("Deployment", "StatefulSet"):
                pspec = d["spec"]["template"]["spec"]
                assert pspec.get("automountServiceAccountToken") is False
                for c in pspec["containers"]:
                    sc = c["securityContext"]
                    assert sc["runAsNonRoot"] is True
                    assert sc["allowPrivilegeEscalation"] is False
                    assert sc["readOnlyRootFilesystem"] is True
                    assert "ALL" in sc["capabilities"]["drop"]
                    assert sc["seccompProfile"]["type"] == "RuntimeDefault"
            if fname == "03-media-worker.yaml":
                c0 = d["spec"]["template"]["spec"]["containers"][0]
                assert "inbound" in c0["command"]
                env_map = {e["name"]: e.get("value") for e in c0.get("env", [])}
                assert env_map.get("CEBA_WORKER_ROLE") == "inbound"
