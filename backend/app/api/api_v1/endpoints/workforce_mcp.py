"""
Ops Console FastAPI endpoints for `ceba-field-workforce` MCP tasks.

Lets vetted BeeYield coordinators list open scoped briefs, trigger
`input_required` clarification loops back to the farmer on WhatsApp, and
submit structured JSON outcomes (`completed`).
Protected via `X-Internal-Token` matching `FRAMESENSE_INTERNAL_TOKEN` or
`SECRET_KEY` (fails closed when unconfigured unless in explicit test mode).
"""

from __future__ import annotations

import hmac
import os
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

from app.mcp_workforce.supabase_store import SupabaseWorkforceStore

router = APIRouter(prefix="/workforce", tags=["workforce-mcp"])

_default_store = SupabaseWorkforceStore()


def get_workforce_store() -> SupabaseWorkforceStore:
    return _default_store


def require_ops_token(
    x_internal_token: str = Header(default="", alias="X-Internal-Token"),
) -> str:
    expected = (
        os.getenv("FRAMESENSE_INTERNAL_TOKEN")
        or os.getenv("SECRET_KEY")
        or ""
    ).strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Workforce ops token is not configured",
        )
    if not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-Internal-Token",
        )
    return x_internal_token


class InputRequestPayload(BaseModel):
    officer_id: str = Field(..., min_length=1, max_length=64)
    input_requests: List[Dict[str, Any]] = Field(..., min_length=1)


class CompleteTaskPayload(BaseModel):
    officer_id: str = Field(..., min_length=1, max_length=64)
    result: Dict[str, Any] = Field(default_factory=dict)


@router.get("/tasks", dependencies=[Depends(require_ops_token)])
async def list_open_workforce_tasks(
    limit: int = 50,
    store: SupabaseWorkforceStore = Depends(get_workforce_store),
) -> Dict[str, Any]:
    tasks = await store.list_open_tasks(limit=limit)
    return {"count": len(tasks), "tasks": tasks}


@router.post("/tasks/{task_id}/ask", dependencies=[Depends(require_ops_token)])
async def request_farmer_clarification(
    task_id: str,
    body: InputRequestPayload,
    store: SupabaseWorkforceStore = Depends(get_workforce_store),
) -> Dict[str, Any]:
    ok = await store.request_farmer_input(
        task_id=task_id,
        officer_id=body.officer_id,
        input_requests=body.input_requests,
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task is not in working state or not found",
        )
    return {"task_id": task_id, "status": "input_required"}


@router.post("/tasks/{task_id}/complete", dependencies=[Depends(require_ops_token)])
async def complete_workforce_task(
    task_id: str,
    body: CompleteTaskPayload,
    store: SupabaseWorkforceStore = Depends(get_workforce_store),
) -> Dict[str, Any]:
    ok = await store.complete_workforce_task(
        task_id=task_id,
        officer_id=body.officer_id,
        result=body.result,
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task cannot be completed or not found",
        )
    return {"task_id": task_id, "status": "completed"}
