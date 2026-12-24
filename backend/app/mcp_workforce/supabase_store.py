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

from app.mcp_workforce.server import (
    InMemoryWorkforceStore,
    VALID_FAIL_REASONS,
    _SPEND_APPROVAL_TOKENS,
    compute_effective_spend_cap,
)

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
    OFFICERS_TABLE = "ceba_field_officers"
    ACTIVE_QUESTIONS_TABLE = "ceba_active_workforce_questions"

    def __init__(self, fallback: Optional[InMemoryWorkforceStore] = None) -> None:
        self._fallback = fallback or InMemoryWorkforceStore()

    async def get_officer_by_user_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return None
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.OFFICERS_TABLE,
                filters={"user_id": uid, "active": "true"},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_officer_by_user_id fallback (%s)", type(exc).__name__)
        return await self._fallback.get_officer_by_user_id(uid)

    async def get_officer_by_wa_id(self, wa_id: str) -> Optional[Dict[str, Any]]:
        clean = str(wa_id or "").strip().lstrip("+")
        if not clean:
            return None
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.OFFICERS_TABLE,
                filters={"wa_id": clean, "active": "true"},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_officer_by_wa_id fallback (%s)", type(exc).__name__)
        return await self._fallback.get_officer_by_wa_id(clean)

    async def get_officer_by_id(self, officer_id: str) -> Optional[Dict[str, Any]]:
        oid = str(officer_id or "").strip()
        if not oid:
            return None
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.OFFICERS_TABLE,
                filters={"officer_id": oid, "active": "true"},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_officer_by_id fallback (%s)", type(exc).__name__)
        return await self._fallback.get_officer_by_id(oid)

    async def get_task_internal(self, task_id: str) -> Optional[Dict[str, Any]]:
        tid = str(task_id or "").strip()
        if not tid:
            return None
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.TABLE,
                filters={"task_id": tid},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_task_internal fallback (%s)", type(exc).__name__)
        return await self._fallback.get_task_internal(tid)

    async def list_tasks(
        self, *, status: Optional[str] = None, limit: int = 50
    ) -> List[Dict[str, Any]]:
        """List workforce tasks for Field Ops console (optionally filtered by status)."""
        remote_rows: List[Dict[str, Any]] = []
        filters: Dict[str, Any] = {}
        if status and status != "all":
            filters["status"] = status
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.TABLE,
                filters=filters or None,
                limit=max(1, min(int(limit), 200)),
                order_by="created_at",
                ascending=False,
                token=_service_token(),
            )
            if isinstance(rows, list):
                remote_rows = rows
        except Exception as exc:
            logger.warning("Supabase list_tasks fallback (%s)", type(exc).__name__)

        seen = {str(r.get("task_id")) for r in remote_rows if r.get("task_id")}
        fallback_rows = [
            r
            for r in await self._fallback.list_tasks(status=status, limit=limit)
            if str(r.get("task_id")) not in seen
        ]
        return (remote_rows + fallback_rows)[:limit]

    async def claim_workforce_task_atomic(
        self, *, task_id: str, officer_id: str, now_utc: Optional[datetime] = None
    ) -> Optional[Dict[str, Any]]:
        """Single-winner atomic claim via `public.claim_workforce_task_atomic` RPC."""
        try:
            from app.db.supabase_db import db_rpc

            res = await db_rpc(
                "claim_workforce_task_atomic",
                {"p_task_id": task_id, "p_officer_id": str(officer_id)},
                token=_service_token(),
            )
            if isinstance(res, list) and res:
                return dict(res[0])
            if isinstance(res, dict) and res.get("task_id"):
                return dict(res)
            if isinstance(res, list) and len(res) == 0:
                # RPC executed cleanly and found no claimable row; check fallback only if task lives in fallback
                if task_id not in self._fallback._tasks:
                    return None
        except Exception as exc:
            logger.warning("Supabase claim_workforce_task_atomic fallback (%s)", type(exc).__name__)

        return await self._fallback.claim_workforce_task_atomic(
            task_id=task_id, officer_id=officer_id, now_utc=now_utc
        )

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
        import secrets

        existing = await self.get_task_internal(task_id)
        if not existing or existing.get("status") != "working":
            return None
        if existing.get("assigned_officer_id") != str(officer_id):
            return None

        now = datetime.now(timezone.utc)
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
        reqs = list(existing.get("input_requests_json") or [])
        reqs.append(req_item)

        if task_id not in self._fallback._tasks:
            try:
                from app.db.supabase_db import db_update, db_upsert

                res = await db_update(
                    self.TABLE,
                    {
                        "status": "input_required",
                        "input_requests_json": reqs,
                        "updated_at": now.isoformat(),
                    },
                    filters={
                        "task_id": task_id,
                        "status": "working",
                        "assigned_officer_id": str(officer_id),
                    },
                    token=_service_token(),
                )
                if isinstance(res, dict) and res.get("success") is not False:
                    await db_upsert(
                        self.ACTIVE_QUESTIONS_TABLE,
                        {
                            "owner_farmer_id": str(existing["owner_farmer_id"]),
                            "task_id": task_id,
                            "request_id": req_id,
                            "requested_spend_override_kes": override,
                            "updated_at": now.isoformat(),
                        },
                        on_conflict="owner_farmer_id",
                        token=_service_token(),
                    )
                    updated = dict(existing)
                    updated["status"] = "input_required"
                    updated["input_requests_json"] = reqs
                    updated["updated_at"] = now.isoformat()
                    return updated, req_item
            except Exception as exc:
                logger.warning("Supabase ask_farmer_question fallback (%s)", type(exc).__name__)

        return await self._fallback.ask_farmer_question(
            task_id=task_id,
            officer_id=officer_id,
            question_en=question_en,
            question_sw=question_sw,
            quick_options=quick_options,
            requested_spend_override_kes=requested_spend_override_kes,
        )

    async def get_active_question_for_farmer(
        self, owner_farmer_id: str
    ) -> Optional[Dict[str, Any]]:
        fid = str(owner_farmer_id or "").strip()
        if not fid:
            return None
        try:
            from app.db.supabase_db import db_select

            rows = await db_select(
                self.ACTIVE_QUESTIONS_TABLE,
                filters={"owner_farmer_id": fid},
                limit=1,
                token=_service_token(),
            )
            if isinstance(rows, list) and rows:
                return dict(rows[0])
        except Exception as exc:
            logger.warning("Supabase get_active_question_for_farmer fallback (%s)", type(exc).__name__)
        return await self._fallback.get_active_question_for_farmer(fid)

    async def record_farmer_reply(
        self,
        *,
        owner_farmer_id: str,
        reply_text: str,
        task_id: Optional[str] = None,
        request_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        fid = str(owner_farmer_id or "").strip()
        active = await self.get_active_question_for_farmer(fid)
        resolved_task_id = task_id or (active["task_id"] if active else None)
        resolved_req_id = request_id or (active["request_id"] if active else None)
        if not resolved_task_id or not resolved_req_id:
            return None

        if resolved_task_id in self._fallback._tasks:
            return await self._fallback.record_farmer_reply(
                owner_farmer_id=fid,
                reply_text=reply_text,
                task_id=resolved_task_id,
                request_id=resolved_req_id,
            )

        existing = await self.get_workforce_task(task_id=resolved_task_id, owner_farmer_id=fid)
        if not existing or existing.get("status") != "input_required":
            return None

        clean_reply = str(reply_text or "").strip()[:500]
        merged = dict(existing.get("input_responses_json") or {})
        merged[resolved_req_id] = clean_reply

        requested_override = active.get("requested_spend_override_kes") if active else None
        if requested_override is not None:
            first_tok = clean_reply.lower().split()[0] if clean_reply.split() else ""
            if clean_reply.lower() in _SPEND_APPROVAL_TOKENS or first_tok in _SPEND_APPROVAL_TOKENS:
                prev_override = int(merged.get("approved_spend_override_kes") or 0)
                merged["approved_spend_override_kes"] = max(prev_override, int(requested_override))

        try:
            from app.db.supabase_db import db_delete, db_update

            now = datetime.now(timezone.utc)
            res = await db_update(
                self.TABLE,
                {
                    "status": "working",
                    "input_responses_json": merged,
                    "updated_at": now.isoformat(),
                },
                filters={
                    "task_id": resolved_task_id,
                    "owner_farmer_id": fid,
                    "status": "input_required",
                },
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                await db_delete(
                    self.ACTIVE_QUESTIONS_TABLE,
                    filters={"owner_farmer_id": fid},
                    token=_service_token(),
                )
                updated = dict(existing)
                updated["status"] = "working"
                updated["input_responses_json"] = merged
                updated["updated_at"] = now.isoformat()
                return updated
        except Exception as exc:
            logger.warning("Supabase record_farmer_reply fallback (%s)", type(exc).__name__)
        return None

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
        if task_id in self._fallback._tasks:
            return await self._fallback.complete_workforce_task_checked(
                task_id=task_id,
                officer_id=officer_id,
                outcome_summary=outcome_summary,
                supplier_or_contact=supplier_or_contact,
                total_kes=total_kes,
                scheduled_eta_iso=scheduled_eta_iso,
                recommended_followup_days=recommended_followup_days,
            )

        existing = await self.get_task_internal(task_id)
        if not existing or existing.get("status") != "working":
            return None
        if existing.get("assigned_officer_id") != str(officer_id):
            raise PermissionError("Task is not assigned to this coordinator")

        safe_kes = max(0, int(total_kes))
        effective_cap = compute_effective_spend_cap(existing)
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
        try:
            from app.db.supabase_db import db_delete, db_update

            now = datetime.now(timezone.utc)
            res = await db_update(
                self.TABLE,
                {
                    "status": "completed",
                    "result_json": result,
                    "updated_at": now.isoformat(),
                },
                filters={
                    "task_id": task_id,
                    "assigned_officer_id": str(officer_id),
                    "status": "working",
                },
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                await db_delete(
                    self.ACTIVE_QUESTIONS_TABLE,
                    filters={"owner_farmer_id": str(existing["owner_farmer_id"])},
                    token=_service_token(),
                )
                updated = dict(existing)
                updated["status"] = "completed"
                updated["result_json"] = result
                updated["updated_at"] = now.isoformat()
                return updated
        except Exception as exc:
            logger.warning("Supabase complete_workforce_task_checked fallback (%s)", type(exc).__name__)
        return None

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
        if task_id in self._fallback._tasks:
            return await self._fallback.fail_workforce_task(
                task_id=task_id,
                officer_id=officer_id,
                reason_code=reason_code,
                notes=notes,
            )

        existing = await self.get_task_internal(task_id)
        if not existing or existing.get("status") not in ("working", "input_required"):
            return None
        if existing.get("assigned_officer_id") != str(officer_id):
            raise PermissionError("Task is not assigned to this coordinator")

        from app.services.mcp_client import sanitize_task_output

        result = sanitize_task_output(
            {"reason_code": reason_code, "notes": str(notes).strip()}
        )
        try:
            from app.db.supabase_db import db_delete, db_update

            now = datetime.now(timezone.utc)
            res = await db_update(
                self.TABLE,
                {
                    "status": "failed",
                    "result_json": result,
                    "updated_at": now.isoformat(),
                },
                filters={"task_id": task_id, "assigned_officer_id": str(officer_id)},
                token=_service_token(),
            )
            if isinstance(res, dict) and res.get("success") is not False:
                await db_delete(
                    self.ACTIVE_QUESTIONS_TABLE,
                    filters={"owner_farmer_id": str(existing["owner_farmer_id"])},
                    token=_service_token(),
                )
                updated = dict(existing)
                updated["status"] = "failed"
                updated["result_json"] = result
                updated["updated_at"] = now.isoformat()
                return updated
        except Exception as exc:
            logger.warning("Supabase fail_workforce_task fallback (%s)", type(exc).__name__)
        return None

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
