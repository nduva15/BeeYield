"""
Shop CEBA AI — FastAPI Router (mounted under /api/v1/shop/ceba).
"""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.services.shop_ceba_service import (
    handle_shop_ceba_chat,
    handle_shop_ceba_context,
    handle_shop_ceba_feedback,
    handle_shop_ceba_options,
)

router = APIRouter()


@router.options("/context")
@router.options("/context/")
@router.options("/chat")
@router.options("/chat/")
@router.options("/feedback")
@router.options("/feedback/")
async def shop_ceba_options(request: Request):
    return handle_shop_ceba_options(request)


@router.get("/context")
@router.get("/context/")
async def shop_ceba_context(request: Request):
    return await handle_shop_ceba_context(request)


@router.post("/chat")
@router.post("/chat/")
async def shop_ceba_chat(request: Request):
    return await handle_shop_ceba_chat(request)


@router.post("/feedback")
@router.post("/feedback/")
async def shop_ceba_feedback(request: Request):
    return await handle_shop_ceba_feedback(request)
