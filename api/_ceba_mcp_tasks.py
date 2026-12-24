"""
MCP 2026-07-28 Tasks Extension (`io.modelcontextprotocol/tasks`) for `/api/mcp`.

Self-contained inside `api/` (zero imports from `/backend`).
Implements stateless Streamable HTTP JSON-RPC 2.0 handlers for:
- `ceba_delegate_field_task` (async MCP tool returning `CreateTaskResult`)
- `tasks/get`
- `tasks/update`
- `tasks/result`
- `tasks/cancel`

All workforce task operations require a verified caller identity (Supabase Bearer JWT
or test-injected `request.state.mcp_farmer_id`) and enforce strict per-farmer scoping.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

from fastapi import Request
import httpx

try:
    from api._admin_beeyield import _auth_project_candidates
    from api._ceba_workforce import (
        TERMINAL_TASK_STATUSES,
        VALID_TASK_TYPES,
        cancel_workforce_task,
        create_workforce_task,
        get_workforce_task_for_owner,
        submit_task_input_responses,
    )
    from api._ceba_workforce_bridge import notify_ops_new_brief
except ImportError:
    from _admin_beeyield import _auth_project_candidates  # type: ignore
    from _ceba_workforce import (  # type: ignore
        TERMINAL_TASK_STATUSES,
        VALID_TASK_TYPES,
        cancel_workforce_task,
        create_workforce_task,
        get_workforce_task_for_owner,
        submit_task_input_responses,
    )
    from _ceba_workforce_bridge import notify_ops_new_brief  # type: ignore

logger = logging.getLogger("beeyield.ceba_mcp_tasks")

MCP_WORKFORCE_TOOL_DEF: Dict[str, Any] = {
    "name": "ceba_delegate_field_task",
    "description": (
        "Delegate a real-world beekeeping or supplier coordination task to a vetted BeeYield human "
        "field coordinator using a privacy-scoped brief and hard KES spend ceiling. Returns an "
        "MCP Tasks handle (`io.modelcontextprotocol/tasks`) that transitions through "
        "working <-> input_required -> completed | failed | cancelled."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "task_type": {
                "type": "string",
                "enum": sorted(VALID_TASK_TYPES),
                "description": "Category of field or phone coordination task.",
            },
            "objective": {
                "type": "string",
                "description": "Clear, concrete goal for the coordinator (no private farmer chat logs).",
            },
            "target_contact_name": {
                "type": "string",
                "description": "Agrovet, supplier, grower, or site contact name.",
            },
            "target_phone_or_location": {
                "type": "string",
                "description": "Target supplier phone number or apiary/farm location.",
            },
            "hive_id": {"type": "string"},
            "facts_known": {"type": "array", "items": {"type": "string"}},
            "must_not_agree_to": {"type": "array", "items": {"type": "string"}},
            "spend_limit_kes": {
                "type": "integer",
                "minimum": 0,
                "description": "Hard farmer-approved KES budget ceiling.",
            },
            "ttl_hours": {"type": "integer", "minimum": 1, "maximum": 168, "default": 24},
        },
        "required": ["task_type", "objective", "target_contact_name", "target_phone_or_location"],
    },
    "annotations": {"taskSupport": "required"},
}

MCP_TASKS_CAPABILITY: Dict[str, Any] = {
    "io.modelcontextprotocol/tasks": {
        "list": False,
        "get": True,
        "result": True,
        "update": True,
        "cancel": True,
    }
}


async def resolve_mcp_farmer_id(request: Request) -> Optional[str]:
    """Resolve authenticated farmer user_id from request.state (tests) or Supabase Bearer JWT."""
    injected = getattr(request.state, "mcp_farmer_id", None)
    if injected:
        return str(injected).strip()

    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None

    async with httpx.AsyncClient(timeout=8.0) as client:
        for base_url, api_key in _auth_project_candidates():
            try:
                resp = await client.get(
                    f"{base_url}/auth/v1/user",
                    headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and data.get("id"):
                        return str(data["id"])
            except Exception as exc:
                logger.warning("MCP Bearer verification failed against %s: %s", base_url, exc)
                continue
    return None


def _format_mcp_task_handle(row: Dict[str, Any]) -> Dict[str, Any]:
    status = str(row.get("status") or "working")
    handle: Dict[str, Any] = {
        "taskId": row["task_id"],
        "status": status,
        "taskType": row["task_type"],
        "spendLimitKes": int(row.get("spend_limit_kes") or 0),
        "createdAt": row.get("created_at"),
        "lastUpdatedAt": row.get("updated_at"),
        "expiresAt": row.get("expires_at_utc"),
        "pollIntervalMs": 5000,
    }
    if status == "input_required":
        handle["inputRequests"] = list(row.get("input_requests_json") or [])
    if status == "completed" and row.get("result_json") is not None:
        handle["result"] = row["result_json"]
    if status == "failed" and row.get("result_json") is not None:
        handle["error"] = row["result_json"]
    if status == "cancelled" and row.get("cancel_reason"):
        handle["cancelReason"] = row["cancel_reason"]
    return handle


async def handle_mcp_delegate_field_task(
    request: Request,
    args: Dict[str, Any],
) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """Execute `ceba_delegate_field_task` and return an MCP `CreateTaskResult`."""
    farmer_id = await resolve_mcp_farmer_id(request)
    if not farmer_id:
        return None, {"code": -32001, "message": "Authentication required (Bearer token) for ceba_delegate_field_task"}

    try:
        row = await create_workforce_task(
            owner_farmer_id=farmer_id,
            task_type=str(args.get("task_type") or ""),
            brief_json={
                "objective": args.get("objective", ""),
                "target_contact_name": args.get("target_contact_name", ""),
                "target_phone_or_location": args.get("target_phone_or_location", ""),
                "hive_id": args.get("hive_id"),
                "facts_known": args.get("facts_known") or [],
                "must_not_agree_to": args.get("must_not_agree_to") or [],
            },
            spend_limit_kes=int(args.get("spend_limit_kes") or 0),
            ttl_hours=int(args.get("ttl_hours") or 24),
        )
    except (TypeError, ValueError) as exc:
        return None, {"code": -32602, "message": str(exc)}

    await notify_ops_new_brief(row)
    ttl_ms = int(args.get("ttl_hours") or 24) * 3600 * 1000
    return {
        "resultType": "task",
        "task": _format_mcp_task_handle(row),
        "ttlMs": ttl_ms,
        "pollIntervalMs": 5000,
    }, None


async def handle_mcp_tasks_method(
    method: str,
    params: Dict[str, Any],
    request: Request,
) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """Dispatch `tasks/get`, `tasks/update`, `tasks/result`, and `tasks/cancel`."""
    farmer_id = await resolve_mcp_farmer_id(request)
    if not farmer_id:
        return None, {"code": -32001, "message": f"Authentication required (Bearer token) for {method}"}

    task_id = str(params.get("taskId") or params.get("task_id") or "").strip()
    if not task_id:
        return None, {"code": -32602, "message": "taskId is required"}

    if method == "tasks/get":
        row = await get_workforce_task_for_owner(task_id=task_id, owner_farmer_id=farmer_id)
        if not row:
            return None, {"code": -32004, "message": f"Task not found: {task_id}"}
        return _format_mcp_task_handle(row), None

    if method == "tasks/result":
        row = await get_workforce_task_for_owner(task_id=task_id, owner_farmer_id=farmer_id)
        if not row:
            return None, {"code": -32004, "message": f"Task not found: {task_id}"}
        status = str(row.get("status") or "")
        if status not in TERMINAL_TASK_STATUSES:
            return None, {
                "code": -32002,
                "message": f"Task {task_id} is still '{status}' (not terminal); poll with tasks/get.",
            }
        return {
            "taskId": row["task_id"],
            "status": status,
            "isError": status != "completed",
            "result": row.get("result_json"),
            "cancelReason": row.get("cancel_reason"),
        }, None

    if method == "tasks/update":
        responses = params.get("inputResponses") or params.get("input_responses")
        if not isinstance(responses, dict) or not responses:
            return None, {"code": -32602, "message": "inputResponses object is required for tasks/update"}
        updated = await submit_task_input_responses(
            task_id=task_id,
            owner_farmer_id=farmer_id,
            responses=responses,
        )
        if not updated:
            return None, {"code": -32003, "message": f"Task {task_id} is not awaiting input_required"}
        return _format_mcp_task_handle(updated), None

    if method == "tasks/cancel":
        reason = str(params.get("reason") or "Cancelled via MCP client")
        updated = await cancel_workforce_task(
            task_id=task_id,
            owner_farmer_id=farmer_id,
            reason=reason,
        )
        if not updated:
            return None, {"code": -32003, "message": f"Task {task_id} cannot be cancelled (not found or terminal)"}
        return _format_mcp_task_handle(updated), None

    return None, {"code": -32601, "message": f"Unknown tasks method: {method}"}
