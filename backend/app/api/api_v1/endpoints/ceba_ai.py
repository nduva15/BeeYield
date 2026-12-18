"""
CEBA AI Multi-Tenant Scoped Context API Endpoints
Routes AI queries through strict zero-trust tenant isolation boundaries,
evaluating RLS scoped context prior to LLM payload construction.
"""

import time
from typing import Dict, Any, Optional
from fastapi import APIRouter, Depends, Request

from app.core import security
from app.core.config import settings
from app.services.ceba_context_engine import (
    ScopedContextPayload,
    CebaChatRequest,
    CebaChatResponse,
    extract_tenant_context,
    sanitize_user_prompt,
    fetch_scoped_context,
    execute_ceba_ai_engine_with_meta,
    log_ceba_audit,
)
from app.services.ceba_router import get_complexity_router

router = APIRouter()


def _extract_bearer_token(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    auth = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        tok = auth[7:].strip()
        return tok or None
    return None


@router.post("/chat", response_model=CebaChatResponse)
async def ceba_scoped_chat(
    payload: CebaChatRequest,
    request: Request,
    current_user: Dict[str, Any] = Depends(security.get_current_user),
):
    """
    FR-1 & FR-3: Scoped CEBA AI Chat endpoint.
    1. Authenticates JWT & extracts tenant scope (FR-1.1, FR-1.2)
    2. Sanitizes input to neutralize prompt injection (FR-4.1)
    3. Resolves data strictly within tenant boundary with forwarded RLS JWT (FR-2.1 - FR-2.3)
    4. Routes through ComplexityRouter / verified Cloud Teacher with accurate model attribution
    5. Writes immutable audit log (NFR Section 6)
    """
    start_time = time.perf_counter()

    # 1. Identity & Authorization Context Extraction
    tenant = extract_tenant_context(current_user)
    auth_token = _extract_bearer_token(request)

    # 2. Prompt Sanitization
    sanitized_query = sanitize_user_prompt(payload.query)

    # 3. Scoped Context Resolution (Sub-200ms target SLA, forwarding user JWT for Postgres RLS)
    context_payload = await fetch_scoped_context(tenant, sanitized_query, auth_token=auth_token)

    # 4. CEBA AI Engine Execution (Edge Student vs Cloud Teacher via Complexity Router)
    model_used = "deterministic_fallback"
    standardized_response = None
    target_decision = None
    routing_reason = None

    if getattr(settings, "CEBA_ROUTER_ENABLED", True):
        router_result = await get_complexity_router().route_and_execute(sanitized_query, context_payload)
        ai_response = router_result.get("response") or ""
        model_used = router_result.get("model_used") or "deterministic_fallback"
        standardized_response = router_result.get("diagnostic")
        target_decision = router_result.get("decision")
        routing_reason = router_result.get("reason")
    else:
        ai_response, model_used, _ = await execute_ceba_ai_engine_with_meta(sanitized_query, context_payload)

    latency_ms = int((time.perf_counter() - start_time) * 1000)

    # 5. Immutable Security Audit Logging
    await log_ceba_audit(
        tenant_id=tenant.tenant_id,
        user_id=tenant.user_id,
        user_name=tenant.user_name,
        prompt_sanitized=sanitized_query,
        response=ai_response,
        latency_ms=latency_ms,
        status_code=200,
        model_executed=model_used,
    )

    return CebaChatResponse(
        response=ai_response,
        context_payload=context_payload,
        latency_ms=latency_ms,
        model=model_used,
        audit_logged=True,
        target_decision=target_decision,
        routing_reason=routing_reason,
        standardized_response=standardized_response,
    )


@router.get("/context", response_model=ScopedContextPayload)
async def get_my_scoped_context(
    request: Request,
    current_user: Dict[str, Any] = Depends(security.get_current_user),
):
    """
    Returns the compiled Section 5 JSON context payload for the authenticated tenant.
    """
    tenant = extract_tenant_context(current_user)
    auth_token = _extract_bearer_token(request)
    return await fetch_scoped_context(tenant, auth_token=auth_token)
