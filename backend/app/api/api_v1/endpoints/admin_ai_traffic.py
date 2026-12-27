"""
AI Crawler Traffic, Referral Collector & Admin Supervisor Report API
(`app/api/api_v1/endpoints/admin_ai_traffic.py`).

Endpoints:
  - POST /api/v1/ai-traffic/collect            (Public beacon/edge collector; PII-safe, drops non-AI noise)
  - GET  /api/v1/admin/ai-traffic/summary      (Admin-only rollup matching `packages/api-contracts/src/admin-ai-traffic.ts`)
  - GET  /api/v1/admin/ai-traffic/supervisor-report (Admin-only All-Agents Supervisor Report)
"""

from __future__ import annotations

from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.api_v1.endpoints.admin import check_admin_role
from app.services.ai_traffic_service import AiTrafficService

router = APIRouter(tags=["AI Crawler Traffic & Supervisor"])

_default_service = AiTrafficService()


def get_ai_traffic_service() -> AiTrafficService:
    return _default_service


class AiTrafficCollectPayload(BaseModel):
    event_kind: Optional[Literal["crawler_hit", "ai_referral", "blocked_crawler"]] = None
    path: str = Field(..., min_length=1, max_length=300)
    referrer_url: Optional[str] = Field(default=None, max_length=600)
    user_agent: Optional[str] = Field(default=None, max_length=400)
    http_status: int = Field(default=200, ge=100, le=599)
    source: Literal["edge_middleware", "client_beacon", "backend_middleware"] = "client_beacon"


@router.post("/ai-traffic/collect")
async def collect_ai_traffic_event(
    payload: AiTrafficCollectPayload,
    request: Request,
    svc: AiTrafficService = Depends(get_ai_traffic_service),
) -> Dict[str, Any]:
    effective_ua = payload.user_agent or request.headers.get("user-agent") or ""
    effective_ref = payload.referrer_url or request.headers.get("referer") or ""
    return await svc.record_event(
        path=payload.path,
        user_agent=effective_ua,
        referrer_url=effective_ref,
        event_kind=payload.event_kind,
        http_status=payload.http_status,
        source=payload.source,
    )


@router.get("/admin/ai-traffic/summary", dependencies=[Depends(check_admin_role)])
async def get_admin_ai_traffic_summary(
    days: int = Query(default=30, ge=1, le=365),
    svc: AiTrafficService = Depends(get_ai_traffic_service),
) -> Dict[str, Any]:
    return await svc.get_summary(days=days)


@router.get("/admin/ai-traffic/supervisor-report", dependencies=[Depends(check_admin_role)])
async def get_admin_ai_supervisor_report(
    days: int = Query(default=30, ge=1, le=365),
    svc: AiTrafficService = Depends(get_ai_traffic_service),
) -> Dict[str, Any]:
    return await svc.build_supervisor_report(days=days)
