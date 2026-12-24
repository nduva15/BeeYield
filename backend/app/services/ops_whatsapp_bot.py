"""
Ops WhatsApp Coordinator Bot & Bidirectional Farmer Mid-Task Reply Router
(`app/services/ops_whatsapp_bot.py`).

Enables vetted BeeYield coordinators (allowlisted in `public.ceba_field_officers`)
to claim briefs, ask farmers mid-call clarification questions (with optional KES
budget override), and submit structured completion/failure outcomes directly via
WhatsApp, while routing farmer Quick Reply button taps (`TASK_REPLY:...`) and
plain-text replies (`ceba_active_workforce_questions`) straight back to the
assigned coordinator.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from app.mcp_workforce.server import (
    VALID_FAIL_REASONS,
    compute_effective_spend_cap,
)

logger = logging.getLogger("beeyield.ops_whatsapp_bot")

MAX_WA_BUTTON_TITLE = 20

FarmerLookupFn = Callable[[str], Awaitable[Optional[Dict[str, Any]]]]

_OPS_CLAIM_RE = re.compile(r"^(?:OPS\s+CLAIM|/claim)\s+(tsk_[A-Za-z0-9_\-]+)\s*$", re.IGNORECASE)
_OPS_ASK_RE = re.compile(r"^(?:OPS\s+ASK|/ask)\s+(tsk_[A-Za-z0-9_\-]+)\s+(.+)$", re.IGNORECASE | re.DOTALL)
_OPS_DONE_RE = re.compile(
    r"^(?:OPS\s+DONE|/done)\s+(tsk_[A-Za-z0-9_\-]+)\s+(\d+)\s+(.+)$",
    re.IGNORECASE | re.DOTALL,
)
_OPS_FAIL_RE = re.compile(
    r"^(?:OPS\s+FAIL|/fail)\s+(tsk_[A-Za-z0-9_\-]+)\s+([a-z_]+)\s+(.+)$",
    re.IGNORECASE | re.DOTALL,
)
_OPS_QUEUE_RE = re.compile(r"^(?:OPS\s+QUEUE|/queue)\s*$", re.IGNORECASE)


async def default_farmer_contact_lookup(owner_farmer_id: str) -> Optional[Dict[str, Any]]:
    """Resolve a farmer's verified `wa_id` and `preferred_language` from `wa_farmer_sessions`."""
    fid = str(owner_farmer_id or "").strip()
    if not fid:
        return None
    try:
        from app.core.config import settings
        from app.db.supabase_db import db_select

        token = settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None
        rows = await db_select(
            "wa_farmer_sessions",
            filters={"farmer_id": fid, "verified": "true"},
            limit=1,
            token=token,
        )
        if isinstance(rows, list) and rows:
            row = rows[0]
            return {
                "farmer_id": fid,
                "wa_id": str(row.get("wa_id") or "").strip(),
                "preferred_language": str(row.get("preferred_language") or "en").strip().lower(),
            }
    except Exception as exc:
        logger.warning("default_farmer_contact_lookup failed (%s)", type(exc).__name__)
    return None


def _parse_ask_modifiers(raw_body: str) -> Tuple[str, Optional[int], List[str]]:
    """
    Parse optional `| CAP <kes>` and `| OPTS <opt1,opt2>` suffixes in `OPS ASK`.
    Example: `Agrovet out of Apivar; Formic Pro is KES 2100? | CAP 2500 | OPTS Approve,Skip`
    """
    segments = [seg.strip() for seg in raw_body.split("|") if seg.strip()]
    question = segments[0] if segments else raw_body.strip()
    override_kes: Optional[int] = None
    quick_options: List[str] = ["Approve", "Skip"]

    for seg in segments[1:]:
        m_cap = re.match(r"^CAP\s+(\d+)$", seg, re.IGNORECASE)
        if m_cap:
            override_kes = int(m_cap.group(1))
            continue
        m_opts = re.match(r"^OPTS\s+(.+)$", seg, re.IGNORECASE)
        if m_opts:
            parsed = [o.strip()[:MAX_WA_BUTTON_TITLE] for o in m_opts.group(1).split(",") if o.strip()]
            if parsed:
                quick_options = parsed[:3]

    return question, override_kes, quick_options


async def _send_wa_buttons_or_text(
    wa_client: Any,
    *,
    to_wa_id: str,
    body_text: str,
    buttons: Optional[List[Dict[str, str]]] = None,
) -> Any:
    if wa_client is None or not to_wa_id:
        return None
    if buttons:
        clean_buttons = [
            {"id": str(b["id"])[:256], "title": str(b["title"])[:MAX_WA_BUTTON_TITLE]}
            for b in buttons[:3]
        ]
        if hasattr(wa_client, "send_interactive_buttons"):
            return await wa_client.send_interactive_buttons(
                to_wa_id=to_wa_id, body_text=body_text, buttons=clean_buttons
            )
    if hasattr(wa_client, "send_text"):
        return await wa_client.send_text(to_wa_id=to_wa_id, body=body_text)
    return None


async def notify_farmer_question(
    *,
    wa_client: Any,
    farmer_wa_id: str,
    lang: str,
    task_row: Dict[str, Any],
    request_item: Dict[str, Any],
) -> Any:
    """Push coordinator mid-task clarification question to farmer on WhatsApp."""
    is_sw = str(lang or "en").lower().startswith("sw")
    task_id = str(task_row["task_id"])
    req_id = str(request_item["request_id"])
    q_text = (
        request_item.get("question_sw") or request_item.get("question_en")
        if is_sw
        else request_item.get("question_en")
    )
    override = request_item.get("requested_spend_override_kes")
    cap_line = ""
    if override is not None:
        cap_line = (
            f"\nKiwango kipya kinachoombwa: *KES {int(override):,}*"
            if is_sw
            else f"\nRequested budget cap update: *KES {int(override):,}*"
        )

    prefix = (
        f"*Swali kutoka kwa Afisa wa BeeYield* (`{task_id[-6:]}`):\n"
        if is_sw
        else f"*Quick Question from your BeeYield Coordinator* (`{task_id[-6:]}`):\n"
    )
    body = f"{prefix}{q_text}{cap_line}"
    quick_opts = list(request_item.get("quick_options") or [])[:3]
    buttons = [
        {"id": f"TASK_REPLY:{task_id}:{req_id}:{opt}", "title": opt[:MAX_WA_BUTTON_TITLE]}
        for opt in quick_opts
    ]
    return await _send_wa_buttons_or_text(
        wa_client, to_wa_id=farmer_wa_id, body_text=body, buttons=buttons or None
    )


async def notify_farmer_completion(
    *,
    wa_client: Any,
    farmer_wa_id: str,
    lang: str,
    task_row: Dict[str, Any],
) -> Any:
    """Dispatch deterministic structured completion summary to the farmer on WhatsApp."""
    is_sw = str(lang or "en").lower().startswith("sw")
    result = task_row.get("result_json") or {}
    summary = str(result.get("outcome_summary") or "Task completed.")
    total_kes = int(result.get("total_kes") or 0)
    followup = result.get("recommended_followup_days")
    task_id = str(task_row["task_id"])

    kes_part = f"\nTotal: *KES {total_kes:,}*" if total_kes > 0 else ""
    fup_part = ""
    if followup:
        fup_part = (
            f"\nUkaguzi wa ufuatiliaji umewekwa baada ya siku *{int(followup)}*."
            if is_sw
            else f"\nFollow-up check scheduled in *{int(followup)} days*."
        )

    body = (
        f"*Kazi imekamilika* (`{task_id[-6:]}`):\n{summary}{kes_part}{fup_part}"
        if is_sw
        else f"*Coordinator Brief Completed* (`{task_id[-6:]}`):\n{summary}{kes_part}{fup_part}"
    )
    return await _send_wa_buttons_or_text(wa_client, to_wa_id=farmer_wa_id, body_text=body)


async def notify_farmer_failure(
    *,
    wa_client: Any,
    farmer_wa_id: str,
    lang: str,
    task_row: Dict[str, Any],
) -> Any:
    """Notify the farmer factually when a field brief could not be completed."""
    is_sw = str(lang or "en").lower().startswith("sw")
    result = task_row.get("result_json") or {}
    reason = str(result.get("reason_code") or "other").replace("_", " ")
    notes = str(result.get("notes") or "")
    task_id = str(task_row["task_id"])
    body = (
        f"*Kazi imesimamishwa* (`{task_id[-6:]}` · {reason}):\n{notes}"
        if is_sw
        else f"*Coordinator Brief Blocked* (`{task_id[-6:]}` · {reason}):\n{notes}"
    )
    return await _send_wa_buttons_or_text(wa_client, to_wa_id=farmer_wa_id, body_text=body)


def _format_claimed_brief_for_officer(task_row: Dict[str, Any]) -> str:
    brief = task_row.get("brief_json") or {}
    task_id = str(task_row["task_id"])
    cap = compute_effective_spend_cap(task_row)
    facts = "; ".join(brief.get("facts_known") or []) or "None"
    guardrails = "; ".join(brief.get("must_not_agree_to") or []) or "None"
    return (
        f"*Claimed Brief* `{task_id}` ({task_row.get('task_type')})\n"
        f"Objective: {brief.get('objective')}\n"
        f"Contact: *{brief.get('target_contact_name')}* ({brief.get('target_phone_or_location')})\n"
        f"Cap: *KES {cap:,}*\n"
        f"Facts: {facts}\n"
        f"Do NOT agree to: {guardrails}\n\n"
        f"Reply:\n"
        f"- `OPS ASK {task_id} <question> | CAP <kes>`\n"
        f"- `OPS DONE {task_id} <total_kes> <summary>`\n"
        f"- `OPS FAIL {task_id} <reason_code> <notes>`"
    )


class OpsWhatsAppCoordinatorBot:
    """
    Handles WhatsApp coordinator commands (allowlisted via `ceba_field_officers`)
    and farmer mid-task replies (`TASK_REPLY:...` or active question text).
    """

    def __init__(
        self,
        *,
        store: Any,
        wa_client: Any,
        farmer_lookup: Optional[FarmerLookupFn] = None,
    ) -> None:
        self.store = store
        self.wa = wa_client
        self._farmer_lookup = farmer_lookup or default_farmer_contact_lookup

    @staticmethod
    def _extract_button_id(event: Dict[str, Any]) -> Optional[str]:
        interactive = event.get("interactive")
        if isinstance(interactive, dict) and interactive.get("id"):
            return str(interactive["id"]).strip()
        button = event.get("button")
        if isinstance(button, dict) and button.get("payload"):
            return str(button["payload"]).strip()
        return None

    async def notify_officer_new_brief(self, *, officer_wa_id: str, task_row: Dict[str, Any]) -> Any:
        brief = task_row.get("brief_json") or {}
        task_id = str(task_row["task_id"])
        body = (
            f"*New Field Brief* (`{task_id[-6:]}` · {task_row.get('task_type')})\n"
            f"{brief.get('objective')}\n"
            f"Target: {brief.get('target_contact_name')} | Cap: *KES {int(task_row.get('spend_limit_kes') or 0):,}*"
        )
        return await _send_wa_buttons_or_text(
            self.wa,
            to_wa_id=officer_wa_id,
            body_text=body,
            buttons=[{"id": f"OPS_CLAIM:{task_id}", "title": "Claim Brief"}],
        )

    async def try_handle_officer_event(
        self, *, sender_wa_id: str, event: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        """
        Inspect an inbound WhatsApp event for coordinator commands/buttons.
        Fail-closed: only active rows in `ceba_field_officers` may execute ops actions.
        """
        btn_id = self._extract_button_id(event)
        raw_text = str(event.get("text") or "").strip()

        is_ops_signal = bool(
            (btn_id and btn_id.upper().startswith("OPS_"))
            or _OPS_QUEUE_RE.match(raw_text)
            or _OPS_CLAIM_RE.match(raw_text)
            or _OPS_ASK_RE.match(raw_text)
            or _OPS_DONE_RE.match(raw_text)
            or _OPS_FAIL_RE.match(raw_text)
        )
        if not is_ops_signal:
            return None

        officer = await self.store.get_officer_by_wa_id(sender_wa_id)
        if not officer:
            return {"handled": True, "status": "unauthorized_officer", "wa_id": sender_wa_id}

        officer_id = str(officer.get("user_id") or officer["officer_id"])

        # 1. OPS_CLAIM:<task_id> button OR `OPS CLAIM <task_id>`
        claim_task_id: Optional[str] = None
        if btn_id and btn_id.upper().startswith("OPS_CLAIM:"):
            claim_task_id = btn_id.split(":", 1)[1].strip()
        else:
            m_claim = _OPS_CLAIM_RE.match(raw_text)
            if m_claim:
                claim_task_id = m_claim.group(1)

        if claim_task_id:
            claimed = await self.store.claim_workforce_task_atomic(
                task_id=claim_task_id, officer_id=officer_id
            )
            if not claimed:
                await _send_wa_buttons_or_text(
                    self.wa,
                    to_wa_id=sender_wa_id,
                    body_text=f"Brief `{claim_task_id[-6:]}` is already claimed, expired, or closed.",
                )
                return {"handled": True, "status": "claim_conflict", "task_id": claim_task_id}
            await _send_wa_buttons_or_text(
                self.wa,
                to_wa_id=sender_wa_id,
                body_text=_format_claimed_brief_for_officer(claimed),
            )
            return {"handled": True, "status": "claimed", "task_id": claim_task_id, "officer_id": officer_id}

        # 2. OPS QUEUE
        if _OPS_QUEUE_RE.match(raw_text):
            open_tasks = await self.store.list_tasks(status="working", limit=5)
            unclaimed = [t for t in open_tasks if not t.get("assigned_officer_id")][:3]
            if not unclaimed:
                await _send_wa_buttons_or_text(
                    self.wa, to_wa_id=sender_wa_id, body_text="No unclaimed field briefs right now."
                )
                return {"handled": True, "status": "queue_empty"}
            lines = ["*Open Unclaimed Briefs:*"]
            buttons: List[Dict[str, str]] = []
            for t in unclaimed:
                tid = str(t["task_id"])
                obj = str((t.get("brief_json") or {}).get("objective") or "")[:70]
                lines.append(f"- `{tid[-6:]}`: {obj} (Cap KES {int(t.get('spend_limit_kes') or 0):,})")
                buttons.append({"id": f"OPS_CLAIM:{tid}", "title": f"Claim {tid[-6:]}"})
            await _send_wa_buttons_or_text(
                self.wa, to_wa_id=sender_wa_id, body_text="\n".join(lines), buttons=buttons
            )
            return {"handled": True, "status": "queue_listed", "count": len(unclaimed)}

        # 3. OPS ASK <task_id> <question> [| CAP <kes>] [| OPTS a,b]
        m_ask = _OPS_ASK_RE.match(raw_text)
        if m_ask:
            task_id = m_ask.group(1)
            q_text, override_kes, quick_opts = _parse_ask_modifiers(m_ask.group(2))
            asked = await self.store.ask_farmer_question(
                task_id=task_id,
                officer_id=officer_id,
                question_en=q_text,
                quick_options=quick_opts,
                requested_spend_override_kes=override_kes,
            )
            if not asked:
                await _send_wa_buttons_or_text(
                    self.wa,
                    to_wa_id=sender_wa_id,
                    body_text=f"Cannot ask farmer on `{task_id[-6:]}` (must be assigned to you and working).",
                )
                return {"handled": True, "status": "ask_rejected", "task_id": task_id}

            task_row, req_item = asked
            farmer_contact = await self._farmer_lookup(str(task_row["owner_farmer_id"]))
            if farmer_contact and farmer_contact.get("wa_id"):
                await notify_farmer_question(
                    wa_client=self.wa,
                    farmer_wa_id=farmer_contact["wa_id"],
                    lang=farmer_contact.get("preferred_language", "en"),
                    task_row=task_row,
                    request_item=req_item,
                )
            await _send_wa_buttons_or_text(
                self.wa,
                to_wa_id=sender_wa_id,
                body_text=f"Question sent to farmer for `{task_id[-6:]}`. I'll ping you here as soon as they reply.",
            )
            return {"handled": True, "status": "input_required", "task_id": task_id, "request_id": req_item["request_id"]}

        # 4. OPS DONE <task_id> <total_kes> <summary>
        m_done = _OPS_DONE_RE.match(raw_text)
        if m_done:
            task_id = m_done.group(1)
            total_kes = int(m_done.group(2))
            summary = m_done.group(3).strip()
            try:
                completed = await self.store.complete_workforce_task_checked(
                    task_id=task_id,
                    officer_id=officer_id,
                    outcome_summary=summary,
                    total_kes=total_kes,
                )
            except (PermissionError, ValueError) as exc:
                await _send_wa_buttons_or_text(
                    self.wa, to_wa_id=sender_wa_id, body_text=f"Blocked: {exc}"
                )
                return {"handled": True, "status": "complete_rejected", "error": str(exc)}

            if not completed:
                await _send_wa_buttons_or_text(
                    self.wa,
                    to_wa_id=sender_wa_id,
                    body_text=f"Brief `{task_id[-6:]}` is not in working state.",
                )
                return {"handled": True, "status": "complete_conflict", "task_id": task_id}

            farmer_contact = await self._farmer_lookup(str(completed["owner_farmer_id"]))
            if farmer_contact and farmer_contact.get("wa_id"):
                await notify_farmer_completion(
                    wa_client=self.wa,
                    farmer_wa_id=farmer_contact["wa_id"],
                    lang=farmer_contact.get("preferred_language", "en"),
                    task_row=completed,
                )
            await _send_wa_buttons_or_text(
                self.wa,
                to_wa_id=sender_wa_id,
                body_text=f"Logged completion for `{task_id[-6:]}` (KES {total_kes:,}) and notified the farmer.",
            )
            return {"handled": True, "status": "completed", "task_id": task_id, "total_kes": total_kes}

        # 5. OPS FAIL <task_id> <reason_code> <notes>
        m_fail = _OPS_FAIL_RE.match(raw_text)
        if m_fail:
            task_id = m_fail.group(1)
            reason = m_fail.group(2).strip().lower()
            notes = m_fail.group(3).strip()
            if reason not in VALID_FAIL_REASONS:
                reason = "other"
            try:
                failed = await self.store.fail_workforce_task(
                    task_id=task_id,
                    officer_id=officer_id,
                    reason_code=reason,
                    notes=notes,
                )
            except (PermissionError, ValueError) as exc:
                await _send_wa_buttons_or_text(
                    self.wa, to_wa_id=sender_wa_id, body_text=f"Blocked: {exc}"
                )
                return {"handled": True, "status": "fail_rejected", "error": str(exc)}

            if not failed:
                await _send_wa_buttons_or_text(
                    self.wa, to_wa_id=sender_wa_id, body_text=f"Brief `{task_id[-6:]}` cannot be marked failed."
                )
                return {"handled": True, "status": "fail_conflict", "task_id": task_id}

            farmer_contact = await self._farmer_lookup(str(failed["owner_farmer_id"]))
            if farmer_contact and farmer_contact.get("wa_id"):
                await notify_farmer_failure(
                    wa_client=self.wa,
                    farmer_wa_id=farmer_contact["wa_id"],
                    lang=farmer_contact.get("preferred_language", "en"),
                    task_row=failed,
                )
            await _send_wa_buttons_or_text(
                self.wa,
                to_wa_id=sender_wa_id,
                body_text=f"Marked `{task_id[-6:]}` as failed ({reason}) and notified the farmer.",
            )
            return {"handled": True, "status": "failed", "task_id": task_id}

        return None

    async def try_handle_farmer_reply(
        self,
        *,
        farmer_id: str,
        farmer_wa_id: str,
        lang: str,
        event: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """
        Route farmer `TASK_REPLY:{task_id}:{request_id}:{choice}` button taps OR
        plain-text replies when an active question exists in `ceba_active_workforce_questions`.
        """
        btn_id = self._extract_button_id(event)
        task_id: Optional[str] = None
        request_id: Optional[str] = None
        reply_text: str = ""

        if btn_id and btn_id.startswith("TASK_REPLY:"):
            parts = btn_id.split(":", 3)
            if len(parts) != 4:
                return None
            _, task_id, request_id, reply_text = parts
        else:
            raw_text = str(event.get("text") or "").strip()
            if not raw_text:
                return None
            active = await self.store.get_active_question_for_farmer(farmer_id)
            if not active:
                return None
            task_id = str(active["task_id"])
            request_id = str(active["request_id"])
            reply_text = raw_text

        resumed = await self.store.record_farmer_reply(
            owner_farmer_id=farmer_id,
            reply_text=reply_text,
            task_id=task_id,
            request_id=request_id,
        )
        if not resumed:
            return None

        is_sw = str(lang or "en").lower().startswith("sw")
        confirm_msg = (
            f"Asante—nimemtumia afisa wa BeeYield jibu lako (*{reply_text}*). Atakamilisha kazi sasa."
            if is_sw
            else f"Got it—I've sent your answer (*{reply_text}*) to your BeeYield coordinator so they can finish up."
        )
        await _send_wa_buttons_or_text(self.wa, to_wa_id=farmer_wa_id, body_text=confirm_msg)

        # Notify assigned coordinator on WhatsApp so they can close the call immediately
        assigned_id = resumed.get("assigned_officer_id")
        if assigned_id:
            officer = await self.store.get_officer_by_user_id(str(assigned_id))
            if not officer:
                officer = await self.store.get_officer_by_id(str(assigned_id))
            if officer and officer.get("wa_id"):
                new_cap = compute_effective_spend_cap(resumed)
                await _send_wa_buttons_or_text(
                    self.wa,
                    to_wa_id=officer["wa_id"],
                    body_text=(
                        f"*Farmer Replied on* `{resumed['task_id'][-6:]}`:\n"
                        f"Answer: *{reply_text}*\n"
                        f"Approved Spend Cap: *KES {new_cap:,}*\n"
                        f"Brief is back to `working`. Close with `OPS DONE {resumed['task_id']} <kes> <summary>`."
                    ),
                )

        return {
            "handled": True,
            "status": "farmer_reply_routed",
            "task_id": str(resumed["task_id"]),
            "request_id": request_id,
            "reply_text": reply_text,
            "effective_spend_cap_kes": compute_effective_spend_cap(resumed),
        }
