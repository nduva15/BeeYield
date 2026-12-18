"""
JWT-Authenticated CEBA WhatsApp AI Prompt, Tool Schemas & Tool Execution Endpoint.

Mounted under `/api/v1` via `backend/app/api/api_v1/api.py`:
  - `GET  /whatsapp/ceba/prompt`
  - `GET  /whatsapp/ceba/tools`
  - `POST /whatsapp/ceba/tools/execute`

Enforces strict JWT authentication via `Depends(security.get_current_user)` and
cross-tenant IDOR verification against `wa_farmer_sessions.user_id == current_user["sub"]`.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core import security
from app.services.ceba_whatsapp_tools import (
    CEBA_TOOL_SCHEMAS,
    CebaToolExecutor,
    CebaToolStore,
    SupabaseCebaToolStore,
    build_ceba_whatsapp_system_prompt,
    normalize_prompt_language,
)

logger = logging.getLogger("beeyield.whatsapp_ceba_ai")

router = APIRouter()


class CebaToolExecuteRequest(BaseModel):
    tool_name: str = Field(..., min_length=1, max_length=128)
    arguments: Dict[str, Any] = Field(default_factory=dict)
    wa_id: Optional[str] = Field(default=None, max_length=64)


def get_whatsapp_v27_repository() -> Any:
    try:
        from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
    except ImportError as exc:
        logger.error("WhatsAppV27Repository module unavailable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="WhatsApp session repository unavailable",
        ) from exc
    return WhatsAppV27Repository()


def get_ceba_tool_store() -> CebaToolStore:
    return SupabaseCebaToolStore()


@router.get("/whatsapp/ceba/prompt")
async def get_ceba_whatsapp_prompt(
    language: str = Query(default="en"),
    current_user: Dict[str, Any] = Depends(security.get_current_user),
) -> Dict[str, Any]:
    _ = current_user
    lang = normalize_prompt_language(language)
    return {
        "language": lang,
        "system_prompt": build_ceba_whatsapp_system_prompt(lang),
    }


@router.get("/whatsapp/ceba/tools")
async def get_ceba_whatsapp_tools(
    current_user: Dict[str, Any] = Depends(security.get_current_user),
) -> Dict[str, Any]:
    _ = current_user
    return {
        "tools": CEBA_TOOL_SCHEMAS,
    }


@router.post("/whatsapp/ceba/tools/execute")
async def execute_ceba_whatsapp_tool(
    payload: CebaToolExecuteRequest,
    current_user: Dict[str, Any] = Depends(security.get_current_user),
    repo: Any = Depends(get_whatsapp_v27_repository),
    store: CebaToolStore = Depends(get_ceba_tool_store),
) -> Dict[str, Any]:
    caller_user_id = str(current_user.get("sub") or "").strip()
    if not caller_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
        )

    supplied_wa_id = str(payload.wa_id or "").strip()
    if supplied_wa_id:
        session = await repo.get_session_by_wa_id(supplied_wa_id)
        if session is None:
            digits_only = re.sub(r"\D+", "", supplied_wa_id)
            if digits_only and digits_only != supplied_wa_id:
                session = await repo.get_session_by_wa_id(digits_only)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="WhatsApp session not found",
            )
        session_user_id = str(session.get("user_id") or "").strip()
        if not session_user_id or session_user_id != caller_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access this WhatsApp session",
            )
        if not bool(session.get("verified")):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Verified WhatsApp session not found",
            )
        verified_wa_id = str(session.get("wa_id") or supplied_wa_id)
    else:
        session = await repo.get_verified_session_by_user_id(caller_user_id)
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No verified WhatsApp session linked to this account",
            )
        session_user_id = str(session.get("user_id") or "").strip()
        if session_user_id and session_user_id != caller_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access this WhatsApp session",
            )
        verified_wa_id = str(session.get("wa_id") or "").strip()
        if not verified_wa_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No verified WhatsApp session linked to this account",
            )

    executor = CebaToolExecutor(repo=repo, store=store)
    try:
        return await executor.execute_tool(
            verified_wa_id=verified_wa_id,
            tool_name=payload.tool_name,
            arguments=payload.arguments,
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Unexpected failure executing CEBA WhatsApp tool %s", payload.tool_name)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Tool execution failed",
        )
