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
    """Deterministic in-memory task store for local development & unit tests."""

    def __init__(self) -> None:
        self._tasks: Dict[str, Dict[str, Any]] = {}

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
