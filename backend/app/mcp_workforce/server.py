"""
CEBA Field Workforce MCP Server (`ceba-field-workforce`).

Implements the MCP 2026-07-28 Tasks pattern (`working` -> `input_required` ->
`completed` | `failed` | `cancelled`) with:
- High-entropy capability task IDs (`tsk_...`) bound strictly to `owner_farmer_id`.
- Privacy-scoped human briefs (never exposes full WhatsApp chat history or accounts).
- Lazy `mcp.server.fastmcp.FastMCP` mounting (`stateless_http=True`,
  `json_response=True`) so the core service and tests run even without the
  optional `mcp` SDK installed.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Protocol

VALID_TASK_TYPES = frozenset(
    {"phone_call", "field_visit", "supplier_quote", "spray_verify"}
)
VALID_TASK_STATUSES = frozenset(
    {"working", "input_required", "completed", "failed", "cancelled"}
)
VALID_FAIL_REASONS = frozenset(
    {"no_answer", "out_of_stock", "over_budget", "weather_blocked", "other"}
)
_SPEND_APPROVAL_TOKENS = frozenset(
    {"approve", "approved", "yes", "ndio", "thibitisha", "ok", "sawa", "confirm"}
)


def compute_effective_spend_cap(row: Dict[str, Any]) -> int:
    base_cap = max(0, int(row.get("spend_limit_kes") or 0))
    responses = row.get("input_responses_json") or {}
    override = 0
    if isinstance(responses, dict):
        try:
            override = max(0, int(responses.get("approved_spend_override_kes") or 0))
        except (TypeError, ValueError):
            override = 0
    return max(base_cap, override)


def serialize_ops_task(row: Dict[str, Any]) -> Dict[str, Any]:
    """
    Privacy-scoped OpsTask projection matching `FieldOpsQueueView.tsx`.
    Strictly strips `owner_farmer_id` and any private farmer metadata.
    """
    brief_raw = row.get("brief_json") if isinstance(row.get("brief_json"), dict) else {}
    return {
        "task_id": str(row.get("task_id") or ""),
        "task_type": str(row.get("task_type") or "phone_call"),
        "status": str(row.get("status") or "working"),
        "spend_limit_kes": max(0, int(row.get("spend_limit_kes") or 0)),
        "assigned_officer_id": row.get("assigned_officer_id"),
        "brief": {
            "objective": str(brief_raw.get("objective") or ""),
            "target_contact_name": str(brief_raw.get("target_contact_name") or ""),
            "target_phone_or_location": str(brief_raw.get("target_phone_or_location") or ""),
            "hive_id": brief_raw.get("hive_id"),
            "facts_known": list(brief_raw.get("facts_known") or []),
            "must_not_agree_to": list(brief_raw.get("must_not_agree_to") or []),
        },
        "input_requests": list(row.get("input_requests_json") or []),
        "input_responses": dict(row.get("input_responses_json") or {}),
        "result": dict(row["result_json"]) if isinstance(row.get("result_json"), dict) else None,
        "expires_at_utc": str(row.get("expires_at_utc") or ""),
        "updated_at": str(row.get("updated_at") or ""),
    }


TaskType = Literal["phone_call", "field_visit", "supplier_quote", "spray_verify"]


def _new_task_id() -> str:
    """High-entropy capability token (never sequential IDs)."""
    return f"tsk_{secrets.token_urlsafe(24)}"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class WorkforceStoreProtocol(Protocol):
    async def create_workforce_task(
        self,
        *,
        task_id: str,
        owner_farmer_id: str,
        task_type: str,
        brief: Dict[str, Any],
        spend_limit_kes: int,
        expires_at_utc: datetime,
    ) -> Dict[str, Any]: ...

    async def get_workforce_task(
        self, *, task_id: str, owner_farmer_id: str
    ) -> Optional[Dict[str, Any]]: ...

    async def submit_task_input_responses(
        self,
        *,
        task_id: str,
        owner_farmer_id: str,
        responses: Dict[str, str],
    ) -> bool: ...

    async def mark_task_cancelled(
        self, *, task_id: str, owner_farmer_id: str, reason: str
    ) -> bool: ...


class OpsNotifierProtocol(Protocol):
    async def notify_new_brief(
        self, *, task_id: str, brief: Dict[str, Any]
    ) -> None: ...

    async def notify_operator_resume(
        self, *, task_id: str, responses: Dict[str, str]
    ) -> None: ...

    async def notify_operator_cancelled(
        self, *, task_id: str, reason: str
    ) -> None: ...


class InMemoryWorkforceStore:
    """Deterministic in-memory task, officer allowlist & active question store."""

    def __init__(self) -> None:
        self._tasks: Dict[str, Dict[str, Any]] = {}
        self._officers: Dict[str, Dict[str, Any]] = {}
        self._active_questions: Dict[str, Dict[str, Any]] = {}

    def register_officer(
        self,
        *,
        officer_id: str,
        display_name: str,
        user_id: Optional[str] = None,
        wa_id: Optional[str] = None,
        region: str = "Kibwezi / Makueni",
        active: bool = True,
    ) -> Dict[str, Any]:
        row = {
            "officer_id": str(officer_id),
            "user_id": str(user_id) if user_id else str(officer_id),
            "wa_id": str(wa_id).strip().lstrip("+") if wa_id else None,
            "display_name": display_name,
            "region": region,
            "active": bool(active),
        }
        self._officers[row["officer_id"]] = row
        return dict(row)

    async def get_officer_by_user_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return None
        for row in self._officers.values():
            if row.get("active") is True and (row.get("user_id") == uid or row.get("officer_id") == uid):
                return dict(row)
        return None

    async def get_officer_by_wa_id(self, wa_id: str) -> Optional[Dict[str, Any]]:
        clean = str(wa_id or "").strip().lstrip("+")
        if not clean:
            return None
        for row in self._officers.values():
            if row.get("active") is True and row.get("wa_id") == clean:
                return dict(row)
        return None

    async def get_officer_by_id(self, officer_id: str) -> Optional[Dict[str, Any]]:
        row = self._officers.get(str(officer_id or "").strip())
        if row and row.get("active") is True:
            return dict(row)
        return None

    async def get_task_internal(self, task_id: str) -> Optional[Dict[str, Any]]:
        row = self._tasks.get(str(task_id or "").strip())
        return dict(row) if row else None

    async def list_tasks(
        self, *, status: Optional[str] = None, limit: int = 50
    ) -> List[Dict[str, Any]]:
        rows = list(self._tasks.values())
        if status and status != "all":
            rows = [r for r in rows if r.get("status") == status]
        rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
        return [dict(r) for r in rows[: max(1, min(int(limit), 200))]]

    async def claim_workforce_task_atomic(
        self, *, task_id: str, officer_id: str, now_utc: Optional[datetime] = None
    ) -> Optional[Dict[str, Any]]:
        row = self._tasks.get(task_id)
        if not row:
            return None
        if row["status"] != "working" or row.get("assigned_officer_id") is not None:
            return None
        now = now_utc or _utc_now()
        exp_raw = row.get("expires_at_utc")
        if isinstance(exp_raw, str) and exp_raw:
            exp_dt = datetime.fromisoformat(exp_raw.replace("Z", "+00:00"))
            if exp_dt <= now:
                return None
        row["assigned_officer_id"] = str(officer_id)
        row["updated_at"] = now.isoformat()
        return dict(row)

    async def ask_farmer_question(
        self,
        *,
        task_id: str,
        officer_id: str,
        question_en: str,
        question_sw: Optional[str] = None,
        quick_options: Optional[List[str]] = None,
        requested_spend_override_kes: Optional[int] = None,
    ) -> Optional[tuple[Dict[str, Any], Dict[str, Any]]]:
        row = self._tasks.get(task_id)
        if not row or row["status"] != "working":
            return None
        if row.get("assigned_officer_id") != str(officer_id):
            return None
        now = _utc_now()
        req_id = f"q_{secrets.token_hex(4)}"
        opts = [str(o).strip()[:20] for o in (quick_options or []) if str(o).strip()][:3]
        override = (
            max(0, int(requested_spend_override_kes))
            if requested_spend_override_kes is not None
            else None
        )
        req_item: Dict[str, Any] = {
            "request_id": req_id,
            "question_en": str(question_en).strip(),
            "question_sw": str(question_sw).strip() if question_sw else None,
            "quick_options": opts,
            "requested_spend_override_kes": override,
            "asked_at_utc": now.isoformat(),
        }
        reqs = list(row.get("input_requests_json") or [])
        reqs.append(req_item)
        row["input_requests_json"] = reqs
        row["status"] = "input_required"
        row["updated_at"] = now.isoformat()

        self._active_questions[str(row["owner_farmer_id"])] = {
            "owner_farmer_id": str(row["owner_farmer_id"]),
            "task_id": task_id,
            "request_id": req_id,
            "requested_spend_override_kes": override,
            "updated_at": now.isoformat(),
        }
        return dict(row), req_item

    async def get_active_question_for_farmer(
        self, owner_farmer_id: str
    ) -> Optional[Dict[str, Any]]:
        q = self._active_questions.get(str(owner_farmer_id or "").strip())
        return dict(q) if q else None

    async def clear_active_question_for_farmer(self, owner_farmer_id: str) -> None:
        self._active_questions.pop(str(owner_farmer_id or "").strip(), None)

    async def record_farmer_reply(
        self,
        *,
        owner_farmer_id: str,
        reply_text: str,
        task_id: Optional[str] = None,
        request_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        farmer_key = str(owner_farmer_id or "").strip()
        active = self._active_questions.get(farmer_key)
        resolved_task_id = task_id or (active["task_id"] if active else None)
        resolved_req_id = request_id or (active["request_id"] if active else None)
        if not resolved_task_id or not resolved_req_id:
            return None

        row = self._tasks.get(resolved_task_id)
        if not row or row["owner_farmer_id"] != farmer_key or row["status"] != "input_required":
            return None

        clean_reply = str(reply_text or "").strip()[:500]
        merged = dict(row.get("input_responses_json") or {})
        merged[resolved_req_id] = clean_reply

        # Unlock requested spend override only if farmer explicitly approved it
        requested_override = None
        if active and active.get("request_id") == resolved_req_id:
            requested_override = active.get("requested_spend_override_kes")
        if requested_override is None:
            for item in row.get("input_requests_json") or []:
                if isinstance(item, dict) and item.get("request_id") == resolved_req_id:
                    requested_override = item.get("requested_spend_override_kes")
                    break
        if requested_override is not None:
            first_tok = clean_reply.lower().split()[0] if clean_reply.split() else ""
            if clean_reply.lower() in _SPEND_APPROVAL_TOKENS or first_tok in _SPEND_APPROVAL_TOKENS:
                prev_override = int(merged.get("approved_spend_override_kes") or 0)
                merged["approved_spend_override_kes"] = max(prev_override, int(requested_override))

        row["input_responses_json"] = merged
        row["status"] = "working"
        row["updated_at"] = _utc_now().isoformat()
        self._active_questions.pop(farmer_key, None)
        return dict(row)

    async def complete_workforce_task_checked(
        self,
        *,
        task_id: str,
        officer_id: str,
        outcome_summary: str,
        supplier_or_contact: Optional[str] = None,
        total_kes: int = 0,
        scheduled_eta_iso: Optional[str] = None,
        recommended_followup_days: Optional[int] = None,
    ) -> Optional[Dict[str, Any]]:
        row = self._tasks.get(task_id)
        if not row or row["status"] != "working":
            return None
        if row.get("assigned_officer_id") != str(officer_id):
            raise PermissionError("Task is not assigned to this coordinator")

        safe_kes = max(0, int(total_kes))
        effective_cap = compute_effective_spend_cap(row)
        if safe_kes > effective_cap:
            raise ValueError(
                f"Total KES {safe_kes:,} exceeds approved spend cap (KES {effective_cap:,}). "
                "Request a WhatsApp budget override from the farmer first."
            )

        from app.services.mcp_client import sanitize_task_output

        result = sanitize_task_output(
            {
                "outcome_summary": str(outcome_summary).strip(),
                "supplier_or_contact": str(supplier_or_contact).strip() if supplier_or_contact else None,
                "total_kes": safe_kes,
                "scheduled_eta_iso": scheduled_eta_iso,
                "recommended_followup_days": recommended_followup_days,
            }
        )
        row["status"] = "completed"
        row["result_json"] = result
        row["updated_at"] = _utc_now().isoformat()
        self._active_questions.pop(str(row["owner_farmer_id"]), None)
        return dict(row)

    async def fail_workforce_task(
        self,
        *,
        task_id: str,
        officer_id: str,
        reason_code: str,
        notes: str,
    ) -> Optional[Dict[str, Any]]:
        if reason_code not in VALID_FAIL_REASONS:
            raise ValueError(f"Unsupported failure reason_code: {reason_code}")
        row = self._tasks.get(task_id)
        if not row or row["status"] not in ("working", "input_required"):
            return None
        if row.get("assigned_officer_id") != str(officer_id):
            raise PermissionError("Task is not assigned to this coordinator")

        from app.services.mcp_client import sanitize_task_output

        row["status"] = "failed"
        row["result_json"] = sanitize_task_output(
            {"reason_code": reason_code, "notes": str(notes).strip()}
        )
        row["updated_at"] = _utc_now().isoformat()
        self._active_questions.pop(str(row["owner_farmer_id"]), None)
        return dict(row)

    async def create_workforce_task(
        self,
        *,
        task_id: str,
        owner_farmer_id: str,
        task_type: str,
        brief: Dict[str, Any],
        spend_limit_kes: int,
        expires_at_utc: datetime,
    ) -> Dict[str, Any]:
        now = _utc_now()
        row: Dict[str, Any] = {
            "task_id": task_id,
            "owner_farmer_id": owner_farmer_id,
            "task_type": task_type,
            "status": "working",
            "brief_json": dict(brief),
            "spend_limit_kes": max(0, int(spend_limit_kes)),
            "assigned_officer_id": None,
            "input_requests_json": [],
            "input_responses_json": {},
            "result_json": None,
            "cancel_reason": None,
            "expires_at_utc": expires_at_utc.isoformat(),
            "created_at": now.isoformat(),
            "updated_at": now.isoformat(),
        }
        self._tasks[task_id] = row
        return dict(row)

    async def get_workforce_task(
        self, *, task_id: str, owner_farmer_id: str
    ) -> Optional[Dict[str, Any]]:
        row = self._tasks.get(task_id)
        if not row or row["owner_farmer_id"] != owner_farmer_id:
            return None
        return dict(row)

    async def request_farmer_input(
        self,
        *,
        task_id: str,
        officer_id: str,
        input_requests: List[Dict[str, Any]],
    ) -> bool:
        """Operator transitions task from `working` -> `input_required`."""
        row = self._tasks.get(task_id)
        if not row or row["status"] != "working":
            return False
        row["assigned_officer_id"] = officer_id
        row["status"] = "input_required"
        row["input_requests_json"] = list(input_requests)
        row["updated_at"] = _utc_now().isoformat()
        return True

    async def complete_workforce_task(
        self, *, task_id: str, officer_id: str, result: Dict[str, Any]
    ) -> bool:
        """Operator completes task with structured outcome JSON."""
        row = self._tasks.get(task_id)
        if not row or row["status"] not in ("working", "input_required"):
            return False
        row["assigned_officer_id"] = officer_id
        row["status"] = "completed"
        row["result_json"] = dict(result)
        row["updated_at"] = _utc_now().isoformat()
        return True

    async def submit_task_input_responses(
        self,
        *,
        task_id: str,
        owner_farmer_id: str,
        responses: Dict[str, str],
    ) -> bool:
        row = self._tasks.get(task_id)
        if not row or row["owner_farmer_id"] != owner_farmer_id:
            return False
        if row["status"] != "input_required":
            return False
        merged = dict(row["input_responses_json"])
        merged.update(responses)
        row["input_responses_json"] = merged
        row["status"] = "working"
        row["updated_at"] = _utc_now().isoformat()
        return True

    async def mark_task_cancelled(
        self, *, task_id: str, owner_farmer_id: str, reason: str
    ) -> bool:
        row = self._tasks.get(task_id)
        if not row or row["owner_farmer_id"] != owner_farmer_id:
            return False
        if row["status"] in ("completed", "failed", "cancelled"):
            return False
        row["status"] = "cancelled"
        row["cancel_reason"] = str(reason or "").strip()[:240]
        row["updated_at"] = _utc_now().isoformat()
        return True


class InMemoryOpsNotifier:
    """Captures outbound operator notifications for tests & local debugging."""

    def __init__(self) -> None:
        self.events: List[Dict[str, Any]] = []

    async def notify_new_brief(
        self, *, task_id: str, brief: Dict[str, Any]
    ) -> None:
        self.events.append({"event": "new_brief", "task_id": task_id, "brief": brief})

    async def notify_operator_resume(
        self, *, task_id: str, responses: Dict[str, str]
    ) -> None:
        self.events.append(
            {"event": "resume", "task_id": task_id, "responses": responses}
        )

    async def notify_operator_cancelled(
        self, *, task_id: str, reason: str
    ) -> None:
        self.events.append({"event": "cancelled", "task_id": task_id, "reason": reason})


class WorkforceTaskService:
    """Core protocol-agnostic business logic for `ceba-field-workforce` MCP tools."""

    def __init__(
        self,
        store: Optional[WorkforceStoreProtocol] = None,
        ops_notifier: Optional[OpsNotifierProtocol] = None,
    ) -> None:
        self.store = store or InMemoryWorkforceStore()
        self.ops_notifier = ops_notifier or InMemoryOpsNotifier()

    async def dispatch_human_task(
        self,
        *,
        farmer_id: str,
        task_type: TaskType,
        objective: str,
        target_contact_name: str,
        target_phone_or_location: str,
        facts_known: List[str],
        must_not_agree_to: List[str],
        spend_limit_kes: int = 0,
        hive_id: Optional[str] = None,
        ttl_hours: int = 12,
    ) -> Dict[str, Any]:
        if not farmer_id or not str(farmer_id).strip():
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        if task_type not in VALID_TASK_TYPES:
            raise ValueError(f"Unsupported task_type: {task_type}")

        task_id = _new_task_id()
        now = _utc_now()
        clamped_ttl = max(1, min(int(ttl_hours), 72))
        expires_at = now + timedelta(hours=clamped_ttl)
        safe_spend = max(0, int(spend_limit_kes))

        brief: Dict[str, Any] = {
            "task_type": task_type,
            "objective": str(objective).strip()[:500],
            "target_contact_name": str(target_contact_name).strip()[:160],
            "target_phone_or_location": str(target_phone_or_location).strip()[:200],
            "hive_id": str(hive_id).strip()[:64] if hive_id else None,
            "facts_known": [str(f).strip()[:240] for f in facts_known][:20],
            "must_not_agree_to": [str(m).strip()[:240] for m in must_not_agree_to][:20],
            "spend_limit_kes": safe_spend,
        }

        await self.store.create_workforce_task(
            task_id=task_id,
            owner_farmer_id=str(farmer_id),
            task_type=task_type,
            brief=brief,
            spend_limit_kes=safe_spend,
            expires_at_utc=expires_at,
        )
        await self.ops_notifier.notify_new_brief(task_id=task_id, brief=brief)

        return {
            "resultType": "task",
            "taskId": task_id,
            "status": "working",
            "ttlMs": int((expires_at - now).total_seconds() * 1000),
            "pollIntervalMs": 15000,
        }

    async def get_human_task_status(
        self, *, farmer_id: str, task_id: str
    ) -> Dict[str, Any]:
        if not farmer_id:
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        task = await self.store.get_workforce_task(
            task_id=task_id, owner_farmer_id=str(farmer_id)
        )
        if not task:
            raise PermissionError("Task not found or not authorized for this tenant")

        resp: Dict[str, Any] = {
            "taskId": task["task_id"],
            "status": task["status"],
            "assignedOfficer": task.get("assigned_officer_id"),
        }
        if task["status"] == "input_required":
            resp["inputRequests"] = task["input_requests_json"]
        elif task["status"] == "completed":
            resp["result"] = task["result_json"]
        return resp

    async def answer_human_task_question(
        self, *, farmer_id: str, task_id: str, responses: Dict[str, str]
    ) -> Dict[str, Any]:
        if not farmer_id:
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        updated = await self.store.submit_task_input_responses(
            task_id=task_id,
            owner_farmer_id=str(farmer_id),
            responses={str(k): str(v)[:500] for k, v in responses.items()},
        )
        if not updated:
            raise ValueError("Task is not awaiting input or unauthorized")

        await self.ops_notifier.notify_operator_resume(
            task_id=task_id, responses=responses
        )
        return {"resultType": "complete", "taskId": task_id, "status": "working"}

    async def cancel_human_task(
        self, *, farmer_id: str, task_id: str, reason: str
    ) -> Dict[str, Any]:
        if not farmer_id:
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        cancelled = await self.store.mark_task_cancelled(
            task_id=task_id, owner_farmer_id=str(farmer_id), reason=reason
        )
        if not cancelled:
            raise ValueError("Task cannot be cancelled or unauthorized")

        await self.ops_notifier.notify_operator_cancelled(
            task_id=task_id, reason=reason
        )
        return {"resultType": "complete", "taskId": task_id, "status": "cancelled"}


def build_fastmcp_server(service: Optional[WorkforceTaskService] = None) -> Any:
    """
    Build a stateless Streamable HTTP MCP server (`mcp 2026-07-28` spec).
    Supports both MCP Python SDK v2 (`from mcp.server import MCPServer`) and
    legacy v1 (`from mcp.server.fastmcp import FastMCP`), importing lazily so
    environments without the optional `mcp` SDK remain clean.
    """
    try:
        from mcp.server import Context, MCPServer  # type: ignore[import-not-found]
        server_cls = MCPServer
    except ImportError:
        from mcp.server.fastmcp import Context, FastMCP  # type: ignore[import-not-found]
        server_cls = FastMCP

    from mcp.types import ToolAnnotations  # type: ignore[import-not-found]

    svc = service or WorkforceTaskService()
    mcp = server_cls(
        name="ceba-field-workforce",
        stateless_http=True,
        json_response=True,
    )

    def _require_farmer_id(ctx: Context) -> str:
        meta = ctx.request_context.meta if ctx.request_context else None
        farmer_id = meta.get("authenticated_farmer_id") if isinstance(meta, dict) else None
        if not farmer_id:
            raise PermissionError("Missing authenticated OAuth 2.1 farmer context")
        return str(farmer_id)

    @mcp.tool(
        annotations=ToolAnnotations(
            readOnlyHint=False, destructiveHint=True, openWorldHint=True
        )
    )
    async def dispatch_human_task(
        ctx: Context,
        task_type: TaskType,
        objective: str,
        target_contact_name: str,
        target_phone_or_location: str,
        facts_known: List[str],
        must_not_agree_to: List[str],
        spend_limit_kes: int = 0,
        hive_id: Optional[str] = None,
        ttl_hours: int = 12,
    ) -> Dict[str, Any]:
        return await svc.dispatch_human_task(
            farmer_id=_require_farmer_id(ctx),
            task_type=task_type,
            objective=objective,
            target_contact_name=target_contact_name,
            target_phone_or_location=target_phone_or_location,
            facts_known=facts_known,
            must_not_agree_to=must_not_agree_to,
            spend_limit_kes=spend_limit_kes,
            hive_id=hive_id,
            ttl_hours=ttl_hours,
        )

    @mcp.tool(
        annotations=ToolAnnotations(
            readOnlyHint=True, destructiveHint=False, openWorldHint=False
        )
    )
    async def get_human_task_status(ctx: Context, task_id: str) -> Dict[str, Any]:
        return await svc.get_human_task_status(
            farmer_id=_require_farmer_id(ctx), task_id=task_id
        )

    @mcp.tool(
        annotations=ToolAnnotations(
            readOnlyHint=False, destructiveHint=False, openWorldHint=False
        )
    )
    async def answer_human_task_question(
        ctx: Context, task_id: str, responses: Dict[str, str]
    ) -> Dict[str, Any]:
        return await svc.answer_human_task_question(
            farmer_id=_require_farmer_id(ctx), task_id=task_id, responses=responses
        )

    @mcp.tool(
        annotations=ToolAnnotations(
            readOnlyHint=False, destructiveHint=True, openWorldHint=False
        )
    )
    async def cancel_human_task(
        ctx: Context, task_id: str, reason: str
    ) -> Dict[str, Any]:
        return await svc.cancel_human_task(
            farmer_id=_require_farmer_id(ctx), task_id=task_id, reason=reason
        )

    return mcp
