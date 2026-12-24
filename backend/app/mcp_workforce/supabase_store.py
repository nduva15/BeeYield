"""
Supabase/PostgREST store adapter for `ceba-field-workforce` MCP tasks.

Uses the repo's shared `app.db.supabase_db` (`db_insert`, `db_select`,
`db_update`) with service-role credentials and falls back gracefully to
`InMemoryWorkforceStore` when Supabase is unavailable or unconfigured.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.mcp_workforce.server import InMemoryWorkforceStore

logger = logging.getLogger("beeyield.mcp_workforce.supabase_store")


def _service_token() -> Optional[str]:
    try:
        from app.core.config import settings

        return settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None
    except Exception:
        return None


class SupabaseWorkforceStore:
    """Persistent `public.workforce_tasks` store with safe offline fallback."""

    TABLE = "workforce_tasks"

    def __init__(self, fallback: Optional[InMemoryWorkforceStore] = None) -> None:
        self._fallback = fallback or InMemoryWorkforceStore()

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
        now = datetime.now(timezone.utc)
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
        try:
            from app.db.supabase_db import db_insert

            res = await db_insert(self.TABLE, row, token=_service_token())
            if isinstance(res, dict) and res.get("success") is not False:
                return row
            logger.warning("db_insert %s returned unsuccessful result; using fallback", self.TABLE)
        except Exception as exc:
            logger.warning("Supabase create_workforce_task fallback (%s)", type(exc).__name__)

        return await self._fallback.create_workforce_task(
            task_id=task_id,
            owner_farmer_id=owner_farmer_id,
            task_type=task_type,
            brief=brief,
            spend_limit_kes=spend_limit_kes,
            expires_at_utc=expires_at_utc,
        )

    async def get_workforce_task(
        self, *, task_id: str, owner_farmer_id: str
    ) -> Optional[Dict[str, Any]]:
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.TABLE,
                filters={"task_id": task_id, "owner_farmer_id": owner_farmer_id},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_workforce_task fallback (%s)", type(exc).__name__)

        return await self._fallback.get_workforce_task(
            task_id=task_id, owner_farmer_id=owner_farmer_id
        )

    async def list_open_tasks(self, *, limit: int = 50) -> List[Dict[str, Any]]:
        """Ops console listing of `working` / `input_required` tasks."""
        remote_rows: List[Dict[str, Any]] = []
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.TABLE,
                filters={"status": "in.(working,input_required)"},
                limit=max(1, min(limit, 200)),
                order_by="created_at",
                ascending=False,
                token=_service_token(),
            )
            if isinstance(rows, list):
                remote_rows = rows
        except Exception as exc:
            logger.warning("Supabase list_open_tasks fallback (%s)", type(exc).__name__)

        seen = {str(r.get("task_id")) for r in remote_rows if r.get("task_id")}
        fallback_rows = [
            dict(r)
            for r in self._fallback._tasks.values()
            if r.get("status") in ("working", "input_required")
            and str(r.get("task_id")) not in seen
        ]
        return (remote_rows + fallback_rows)[:limit]

    async def request_farmer_input(
        self,
        *,
        task_id: str,
        officer_id: str,
        input_requests: List[Dict[str, Any]],
    ) -> bool:
        try:
            from app.db.supabase_db import db_update

            res = await db_update(
                self.TABLE,
                {
                    "status": "input_required",
                    "assigned_officer_id": officer_id,
                    "input_requests_json": list(input_requests),
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                filters={"task_id": task_id, "status": "working"},
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                return True
        except Exception as exc:
            logger.warning("Supabase request_farmer_input fallback (%s)", type(exc).__name__)

        return await self._fallback.request_farmer_input(
            task_id=task_id, officer_id=officer_id, input_requests=input_requests
        )

    async def submit_task_input_responses(
        self,
        *,
        task_id: str,
        owner_farmer_id: str,
        responses: Dict[str, str],
    ) -> bool:
        existing = await self.get_workforce_task(
            task_id=task_id, owner_farmer_id=owner_farmer_id
        )
        if not existing or existing.get("status") != "input_required":
            return False

        merged = dict(existing.get("input_responses_json") or {})
        merged.update(responses)
        try:
            from app.db.supabase_db import db_update

            res = await db_update(
                self.TABLE,
                {
                    "status": "working",
                    "input_responses_json": merged,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                filters={
                    "task_id": task_id,
                    "owner_farmer_id": owner_farmer_id,
                    "status": "input_required",
                },
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                return True
        except Exception as exc:
            logger.warning("Supabase submit_task_input_responses fallback (%s)", type(exc).__name__)

        return await self._fallback.submit_task_input_responses(
            task_id=task_id, owner_farmer_id=owner_farmer_id, responses=responses
        )

    async def complete_workforce_task(
        self, *, task_id: str, officer_id: str, result: Dict[str, Any]
    ) -> bool:
        try:
            from app.db.supabase_db import db_update

            res = await db_update(
                self.TABLE,
                {
                    "status": "completed",
                    "assigned_officer_id": officer_id,
                    "result_json": dict(result),
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                filters={"task_id": task_id},
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                return True
        except Exception as exc:
            logger.warning("Supabase complete_workforce_task fallback (%s)", type(exc).__name__)

        return await self._fallback.complete_workforce_task(
            task_id=task_id, officer_id=officer_id, result=result
        )

    async def mark_task_cancelled(
        self, *, task_id: str, owner_farmer_id: str, reason: str
    ) -> bool:
        try:
            from app.db.supabase_db import db_update

            res = await db_update(
                self.TABLE,
                {
                    "status": "cancelled",
                    "cancel_reason": str(reason or "").strip()[:240],
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                filters={"task_id": task_id, "owner_farmer_id": owner_farmer_id},
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                return True
        except Exception as exc:
            logger.warning("Supabase mark_task_cancelled fallback (%s)", type(exc).__name__)

        return await self._fallback.mark_task_cancelled(
            task_id=task_id, owner_farmer_id=owner_farmer_id, reason=reason
        )
