"""
Field Ops Dashboard REST API (`/api/v1/ops/*`).

Backs `src/components/admin/tabs/FieldOpsQueueView.tsx` with:
  - Fail-closed officer authentication (active row in `public.ceba_field_officers`
    or server-verified admin role via `check_admin_role`).
  - Strict PII isolation (`serialize_ops_task` strips `owner_farmer_id` & raw farmer PII).
  - Atomic single-winner claim (`public.claim_workforce_task_atomic`).
  - Bidirectional WhatsApp mid-call clarification (`ask-farmer`) with optional KES cap override.
  - Strict server-side KES spend-cap validation on completion (`400 Bad Request` if over cap).
  - Deterministic WhatsApp completion & failure notifications to the farmer.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.api_v1.endpoints.admin import check_admin_role
from app.core import security
from app.mcp_workforce.server import serialize_ops_task
from app.mcp_workforce.supabase_store import SupabaseWorkforceStore
from app.services.ops_whatsapp_bot import (
    FarmerLookupFn,
    default_farmer_contact_lookup,
    notify_farmer_completion,
    notify_farmer_failure,
    notify_farmer_question,
)
from app.services.whatsapp_client import WhatsAppClient

logger = logging.getLogger("beeyield.api.field_ops")

router = APIRouter(prefix="/ops", tags=["field-ops"])

_default_store = SupabaseWorkforceStore()
_default_wa_client = WhatsAppClient()


def get_field_ops_store() -> SupabaseWorkforceStore:
    return _default_store


def get_field_ops_wa_client() -> Any:
    return _default_wa_client


def get_farmer_contact_lookup() -> FarmerLookupFn:
    return default_farmer_contact_lookup


async def require_field_officer(
    current_user: Dict[str, Any] = Depends(security.get_current_user),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
) -> Dict[str, Any]:
    """
    Verify Bearer JWT maps to either an active `ceba_field_officers` coordinator
    or a server-verified BeeYield admin.
    """
    uid = str(current_user.get("sub") or current_user.get("id") or "").strip()
    if uid:
        officer = await store.get_officer_by_user_id(uid)
        if officer:
            return {
                "officer_id": str(officer.get("user_id") or officer["officer_id"]),
                "display_name": str(officer.get("display_name") or "Field Coordinator"),
                "wa_id": officer.get("wa_id"),
            }

    # Allow server-verified admins using the AdminDashboard Field Ops tab
    try:
        await check_admin_role(current_user)
        if uid:
            return {
                "officer_id": uid,
                "display_name": str(current_user.get("email") or "BeeYield Admin"),
                "wa_id": None,
            }
    except HTTPException:
        pass

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Active BeeYield Field Officer or Admin credentials required.",
    )


class AskFarmerRequest(BaseModel):
    question_en: str = Field(..., min_length=3, max_length=600)
    question_sw: Optional[str] = Field(default=None, max_length=600)
    quick_options: List[str] = Field(default_factory=list, max_length=3)
    requested_spend_override_kes: Optional[int] = Field(default=None, ge=0, le=500000)


class CompleteBriefRequest(BaseModel):
    outcome_summary: str = Field(..., min_length=3, max_length=1200)
    supplier_or_contact: Optional[str] = Field(default=None, max_length=200)
    total_kes: int = Field(default=0, ge=0, le=500000)
    scheduled_eta_iso: Optional[str] = Field(default=None, max_length=64)
    recommended_followup_days: Optional[int] = Field(default=None, ge=1, le=90)


class FailBriefRequest(BaseModel):
    reason_code: Literal["no_answer", "out_of_stock", "over_budget", "weather_blocked", "other"]
    notes: str = Field(..., min_length=3, max_length=800)


@router.get("/tasks")
async def list_field_ops_tasks(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    _officer: Dict[str, Any] = Depends(require_field_officer),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
) -> Dict[str, Any]:
    rows = await store.list_tasks(status=status_filter, limit=limit)
    serialized = [serialize_ops_task(r) for r in rows]
    return {"count": len(serialized), "tasks": serialized}


@router.post("/tasks/{task_id}/claim")
async def claim_field_ops_task(
    task_id: str,
    officer: Dict[str, Any] = Depends(require_field_officer),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
) -> Dict[str, Any]:
    claimed = await store.claim_workforce_task_atomic(
        task_id=task_id, officer_id=officer["officer_id"]
    )
    if not claimed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Brief was already claimed by another coordinator, expired, or is no longer working.",
        )
    return serialize_ops_task(claimed)


@router.post("/tasks/{task_id}/ask-farmer")
async def ask_farmer_on_task(
    task_id: str,
    body: AskFarmerRequest,
    officer: Dict[str, Any] = Depends(require_field_officer),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
    wa_client: Any = Depends(get_field_ops_wa_client),
    farmer_lookup: FarmerLookupFn = Depends(get_farmer_contact_lookup),
) -> Dict[str, Any]:
    asked = await store.ask_farmer_question(
        task_id=task_id,
        officer_id=officer["officer_id"],
        question_en=body.question_en,
        question_sw=body.question_sw,
        quick_options=body.quick_options,
        requested_spend_override_kes=body.requested_spend_override_kes,
    )
    if not asked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task must be assigned to you and in 'working' state before asking the farmer.",
        )

    task_row, req_item = asked
    farmer_contact = await farmer_lookup(str(task_row["owner_farmer_id"]))
    if farmer_contact and farmer_contact.get("wa_id"):
        try:
            await notify_farmer_question(
                wa_client=wa_client,
                farmer_wa_id=farmer_contact["wa_id"],
                lang=farmer_contact.get("preferred_language", "en"),
                task_row=task_row,
                request_item=req_item,
            )
        except Exception as exc:
            logger.warning("Failed sending WhatsApp question for task=%s (%s)", task_id, type(exc).__name__)

    return serialize_ops_task(task_row)


@router.post("/tasks/{task_id}/complete")
async def complete_field_ops_task(
    task_id: str,
    body: CompleteBriefRequest,
    officer: Dict[str, Any] = Depends(require_field_officer),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
    wa_client: Any = Depends(get_field_ops_wa_client),
    farmer_lookup: FarmerLookupFn = Depends(get_farmer_contact_lookup),
) -> Dict[str, Any]:
    try:
        completed = await store.complete_workforce_task_checked(
            task_id=task_id,
            officer_id=officer["officer_id"],
            outcome_summary=body.outcome_summary,
            supplier_or_contact=body.supplier_or_contact,
            total_kes=body.total_kes,
            scheduled_eta_iso=body.scheduled_eta_iso,
            recommended_followup_days=body.recommended_followup_days,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not completed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Brief is not in 'working' state or was not found.",
        )

    farmer_contact = await farmer_lookup(str(completed["owner_farmer_id"]))
    if farmer_contact and farmer_contact.get("wa_id"):
        try:
            await notify_farmer_completion(
                wa_client=wa_client,
                farmer_wa_id=farmer_contact["wa_id"],
                lang=farmer_contact.get("preferred_language", "en"),
                task_row=completed,
            )
        except Exception as exc:
            logger.warning("Failed sending WhatsApp completion for task=%s (%s)", task_id, type(exc).__name__)

    return serialize_ops_task(completed)


@router.post("/tasks/{task_id}/fail")
async def fail_field_ops_task(
    task_id: str,
    body: FailBriefRequest,
    officer: Dict[str, Any] = Depends(require_field_officer),
    store: SupabaseWorkforceStore = Depends(get_field_ops_store),
    wa_client: Any = Depends(get_field_ops_wa_client),
    farmer_lookup: FarmerLookupFn = Depends(get_farmer_contact_lookup),
) -> Dict[str, Any]:
    try:
        failed = await store.fail_workforce_task(
            task_id=task_id,
            officer_id=officer["officer_id"],
            reason_code=body.reason_code,
            notes=body.notes,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not failed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Brief cannot be marked failed or was not found.",
        )

    farmer_contact = await farmer_lookup(str(failed["owner_farmer_id"]))
    if farmer_contact and farmer_contact.get("wa_id"):
        try:
            await notify_farmer_failure(
                wa_client=wa_client,
                farmer_wa_id=farmer_contact["wa_id"],
                lang=farmer_contact.get("preferred_language", "en"),
                task_row=failed,
            )
        except Exception as exc:
            logger.warning("Failed sending WhatsApp failure for task=%s (%s)", task_id, type(exc).__name__)

    return serialize_ops_task(failed)
