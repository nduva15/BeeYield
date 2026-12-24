"""
Vercel-Native WhatsApp Workforce Bridge & Low-Bandwidth Ops WhatsApp Coordinator.

Self-contained inside `api/` (zero imports from `/backend`).
Handles:
1. Outbound farmer WhatsApp notifications for `workforce.task.input_required`,
   `workforce.task.completed`, and `workforce.task.failed` — automatically
   respecting Meta's 24-hour customer service window (<23h50m -> interactive
   Reply Buttons / text; outside 24h -> Utility Templates `ceba_task_question`
   and `ceba_task_update`).
2. Deterministic, non-prompt-injectable completion summaries + automatic
   follow-up task scheduling (`recommended_followup_days`).
3. Outbound `ceba_ops_new_brief` dispatch to allowlisted on-duty field officers
   (strictly privacy-scoped — zero farmer `wa_id` or `owner_farmer_id`).
4. Inbound farmer mid-task replies (`TASK_ANS:{task_id}:{req_id}:{idx}` and
   plain-text/voice replies while an active question is open).
5. Low-bandwidth Ops WhatsApp coordinator commands (`OPS_CLAIM:{task_id}`,
   `ASK {short_id}: {question} | {opt1},{opt2}`,
   `DONE {short_id} KES:{amount}: {summary}`).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import re
import secrets
from typing import Any, Callable, Dict, List, Optional

try:
    from api._ceba_workforce import (
        claim_workforce_task,
        clear_active_farmer_question,
        complete_workforce_task,
        get_active_farmer_question,
        get_workforce_task_for_owner,
        list_active_field_officers,
        project_safe_task,
        resolve_field_officer_by_phone,
        resolve_task_by_short_id,
        set_active_farmer_question,
        set_task_input_required,
        submit_task_input_responses,
    )
except ImportError:
    from _ceba_workforce import (  # type: ignore
        claim_workforce_task,
        clear_active_farmer_question,
        complete_workforce_task,
        get_active_farmer_question,
        get_workforce_task_for_owner,
        list_active_field_officers,
        project_safe_task,
        resolve_field_officer_by_phone,
        resolve_task_by_short_id,
        set_active_farmer_question,
        set_task_input_required,
        submit_task_input_responses,
    )

logger = logging.getLogger("beeyield.ceba_workforce_bridge")

_WINDOW_LIMIT = timedelta(hours=23, minutes=50)
_DISPATCH_LOG: List[Dict[str, Any]] = []
_FARMER_SESSION_OVERRIDE: Optional[Callable[[str], Any]] = None

_ASK_CMD_RE = re.compile(r"^ASK\s+([A-Za-z0-9_-]{4,40})\s*:\s*(.+)$", re.IGNORECASE | re.DOTALL)
_DONE_CMD_RE = re.compile(
    r"^DONE\s+([A-Za-z0-9_-]{4,40})(?:\s+KES\s*:\s*(\d+))?\s*:\s*(.+)$",
    re.IGNORECASE | re.DOTALL,
)


def set_farmer_session_resolver(resolver: Optional[Callable[[str], Any]]) -> None:
    """Test seam for injecting farmer session lookups (wa_id, preferred_lang, last_inbound_at)."""
    global _FARMER_SESSION_OVERRIDE
    _FARMER_SESSION_OVERRIDE = resolver


def get_bridge_dispatch_log() -> List[Dict[str, Any]]:
    return list(_DISPATCH_LOG)


def reset_bridge_state() -> None:
    global _FARMER_SESSION_OVERRIDE
    _DISPATCH_LOG.clear()
    _FARMER_SESSION_OVERRIDE = None


def is_meta_window_open(last_inbound: Any) -> bool:
    """Return True if the farmer messaged within the last 23h50m."""
    if not last_inbound:
        return False
    dt: Optional[datetime] = None
    if isinstance(last_inbound, datetime):
        dt = last_inbound if last_inbound.tzinfo else last_inbound.replace(tzinfo=timezone.utc)
    else:
        raw = str(last_inbound).strip()
        if raw:
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
            except ValueError:
                return False
    if not dt:
        return False
    return (datetime.now(timezone.utc) - dt) < _WINDOW_LIMIT


async def _resolve_farmer_session(farmer_id: str) -> Optional[Dict[str, Any]]:
    if _FARMER_SESSION_OVERRIDE is not None:
        res = _FARMER_SESSION_OVERRIDE(farmer_id)
        if hasattr(res, "__await__"):
            res = await res
        return res

    try:
        try:
            from api._whatsapp_ceba import _load_user_settings
        except ImportError:
            from _whatsapp_ceba import _load_user_settings  # type: ignore
        settings = await _load_user_settings(farmer_id)
        if not settings or not settings.get("phone_e164"):
            return None
        return {
            "farmer_id": farmer_id,
            "wa_id": str(settings["phone_e164"]),
            "first_name": str(settings.get("display_name") or settings.get("farmer_name") or "Beekeeper").split()[0],
            "preferred_lang": str(settings.get("preferred_language") or settings.get("language") or "en").lower()[:2],
            "last_inbound_at": settings.get("last_inbound_at") or settings.get("updated_at"),
        }
    except Exception as exc:
        logger.warning("Could not resolve farmer WhatsApp session for %s: %s", farmer_id, exc)
        return None


async def _wa_send_text(phone: str, body: str) -> Dict[str, Any]:
    try:
        from api._whatsapp_ceba import send_whatsapp_text
    except ImportError:
        from _whatsapp_ceba import send_whatsapp_text  # type: ignore
    return await send_whatsapp_text(phone, body)


async def _wa_send_buttons(phone: str, body: str, buttons: List[Dict[str, str]]) -> Dict[str, Any]:
    try:
        from api._whatsapp_ceba import send_whatsapp_interactive_buttons
    except ImportError:
        from _whatsapp_ceba import send_whatsapp_interactive_buttons  # type: ignore
    return await send_whatsapp_interactive_buttons(phone, body, buttons)


async def _wa_send_template(
    phone: str,
    template_name: str,
    language_code: str,
    body_params: List[str],
    quick_reply_buttons: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    try:
        from api._whatsapp_ceba import send_whatsapp_template
    except ImportError:
        from _whatsapp_ceba import send_whatsapp_template  # type: ignore
    return await send_whatsapp_template(
        phone,
        template_name=template_name,
        language_code=language_code,
        body_params=body_params,
        quick_reply_buttons=quick_reply_buttons,
    )


async def _schedule_followup_task(
    *,
    farmer_id: str,
    hive_id: Optional[str],
    days_ahead: int,
    summary: str,
    task_type: str,
) -> Optional[Dict[str, Any]]:
    try:
        try:
            from api._ceba_agent_tools import execute_agent_tool
        except ImportError:
            from _ceba_agent_tools import execute_agent_tool  # type: ignore
        due_date = (datetime.now(timezone.utc) + timedelta(days=max(1, min(90, int(days_ahead))))).date().isoformat()
        hive_prefix = f"[{hive_id}] " if hive_id else ""
        base_args: Dict[str, Any] = {
            "title": f"{hive_prefix}Follow-up ({task_type.replace('_', ' ')}): {summary[:75]}",
            "description": f"Scheduled automatically after BeeYield field coordinator task. Hive: {hive_id or 'apiary'}.",
            "due_date": due_date,
        }
        if hive_id:
            res = await execute_agent_tool(
                farmer_id,
                "create_task",
                {**base_args, "hive_id": hive_id},
                channel="workforce_bridge",
            )
            if res and res.get("ok"):
                return res
        return await execute_agent_tool(
            farmer_id,
            "create_task",
            base_args,
            channel="workforce_bridge",
        )
    except Exception as exc:
        logger.warning("Auto follow-up scheduling failed: %s", exc)
        return None


def _record_dispatch(entry: Dict[str, Any]) -> None:
    _DISPATCH_LOG.append(entry)
    if len(_DISPATCH_LOG) > 200:
        del _DISPATCH_LOG[:-200]


# ---------------------------------------------------------------------------
# Outbound Event Dispatch (Vercel BackgroundTasks)
# ---------------------------------------------------------------------------


async def dispatch_workforce_event(routing_key: str, event: Dict[str, Any]) -> Dict[str, Any]:
    """Dispatch `workforce.task.*` events directly to the farmer over WhatsApp."""
    farmer_id = str(event.get("farmer_id") or "").strip()
    farmer = await _resolve_farmer_session(farmer_id)
    if not farmer or not farmer.get("wa_id"):
        res = {"ok": False, "routing_key": routing_key, "skipped": "no_whatsapp_session"}
        _record_dispatch(res)
        return res

    lang = "sw" if str(farmer.get("preferred_lang") or "en").lower().startswith("sw") else "en"
    wa_id = str(farmer["wa_id"])
    first_name = str(farmer.get("first_name") or "Beekeeper")
    window_open = is_meta_window_open(farmer.get("last_inbound_at"))
    task_id = str(event.get("task_id") or "")
    short_id = task_id[-6:] if len(task_id) >= 6 else task_id

    if routing_key == "workforce.task.input_required":
        req = event.get("input_request") or {}
        req_id = str(req.get("request_id") or "q_1")
        question = str(req.get("question_sw") if lang == "sw" else req.get("question_en") or "").strip()
        options: List[str] = [str(o).strip()[:20] for o in (req.get("quick_options") or []) if str(o).strip()][:3]

        await set_active_farmer_question(
            farmer_id=farmer_id,
            task_id=task_id,
            request_id=req_id,
            requested_spend_override_kes=req.get("requested_spend_override_kes"),
        )

        if window_open:
            body = (
                f"*Swali kutoka kwa afisa wa BeeYield ({short_id}):*\n{question}"
                if lang == "sw"
                else f"*Quick question from your BeeYield coordinator ({short_id}):*\n{question}"
            )
            if options:
                buttons = [
                    {"id": f"TASK_ANS:{task_id}:{req_id}:{idx}", "title": opt}
                    for idx, opt in enumerate(options)
                ]
                delivery = await _wa_send_buttons(wa_id, body, buttons)
                mode = "interactive_buttons"
            else:
                suffix = (
                    "\n\nJibu kwa ujumbe mfupi au sauti."
                    if lang == "sw"
                    else "\n\nReply with a short text or voice note."
                )
                delivery = await _wa_send_text(wa_id, body + suffix)
                mode = "session_text"
        else:
            quick_buttons = (
                [{"id": f"TASK_ANS:{task_id}:{req_id}:{idx}", "title": opt} for idx, opt in enumerate(options)]
                if options
                else [{"id": f"TASK_ANS:{task_id}:{req_id}:ACK", "title": "Reply"}]
            )
            delivery = await _wa_send_template(
                wa_id,
                template_name="ceba_task_question",
                language_code=lang,
                body_params=[first_name, short_id, question[:280]],
                quick_reply_buttons=quick_buttons,
            )
            mode = "utility_template"

        record = {
            "ok": bool(delivery.get("ok", True)),
            "routing_key": routing_key,
            "task_id": task_id,
            "mode": mode,
            "window_open": window_open,
            "delivery": delivery,
        }
        _record_dispatch(record)
        return record

    if routing_key == "workforce.task.completed":
        res_data = event.get("result") or {}
        summary = str(res_data.get("outcome_summary") or "").strip()[:500]
        total_kes = int(res_data.get("total_kes") or 0)
        eta = str(res_data.get("scheduled_eta_iso") or "").strip()

        # Deterministic template formatting keeps untrusted human notes out of LLM prompt paths
        cost_line = f"\nTotal: *KES {total_kes:,}*" if total_kes > 0 else ""
        eta_line = f"\nETA: *{eta}*" if eta else ""

        if window_open:
            header = f"*Kazi imekamilika ({short_id})*" if lang == "sw" else f"*Task Completed ({short_id})*"
            delivery = await _wa_send_text(wa_id, f"{header}\n{summary}{cost_line}{eta_line}")
            mode = "session_text"
        else:
            delivery = await _wa_send_template(
                wa_id,
                template_name="ceba_task_update",
                language_code=lang,
                body_params=[first_name, short_id, summary[:280], f"KES {total_kes:,}"],
                quick_reply_buttons=[{"id": f"TASK_DETAILS:{task_id}", "title": "View Details"}],
            )
            mode = "utility_template"

        followup = None
        if res_data.get("recommended_followup_days"):
            followup = await _schedule_followup_task(
                farmer_id=farmer_id,
                hive_id=event.get("hive_id"),
                days_ahead=int(res_data["recommended_followup_days"]),
                summary=summary,
                task_type=str(event.get("task_type") or "field_task"),
            )

        record = {
            "ok": bool(delivery.get("ok", True)),
            "routing_key": routing_key,
            "task_id": task_id,
            "mode": mode,
            "window_open": window_open,
            "followup_scheduled": bool(followup and followup.get("ok")),
            "delivery": delivery,
        }
        _record_dispatch(record)
        return record

    if routing_key == "workforce.task.failed":
        reason = str(event.get("reason_code") or "other").replace("_", " ")
        notes = str(event.get("notes") or "").strip()[:280]
        if window_open:
            msg = (
                f"Taarifa kuhusu *{short_id}*: afisa wetu hakuweza kukamilisha sasa ({reason}). "
                f"Maelezo: {notes}\nJibu ikiwa ungependa tujaribu tena au kupanga upya."
                if lang == "sw"
                else (
                    f"Update on *{short_id}*: our coordinator couldn't complete this right now ({reason}). "
                    f"Details: {notes}\nReply if you'd like us to try an alternative supplier or reschedule."
                )
            )
            delivery = await _wa_send_text(wa_id, msg)
            mode = "session_text"
        else:
            delivery = await _wa_send_template(
                wa_id,
                template_name="ceba_task_update",
                language_code=lang,
                body_params=[first_name, short_id, notes or reason, "KES 0"],
                quick_reply_buttons=[{"id": f"TASK_RETRY:{task_id}", "title": "Try Again"}],
            )
            mode = "utility_template"

        record = {
            "ok": bool(delivery.get("ok", True)),
            "routing_key": routing_key,
            "task_id": task_id,
            "mode": mode,
            "window_open": window_open,
            "delivery": delivery,
        }
        _record_dispatch(record)
        return record

    return {"ok": False, "routing_key": routing_key, "error": "Unsupported routing key"}


async def notify_ops_new_brief(task_row: Dict[str, Any]) -> Dict[str, Any]:
    """Push a strictly privacy-scoped `ceba_ops_new_brief` notification to active field officers."""
    safe = project_safe_task(task_row)
    officers = await list_active_field_officers()
    notified: List[Dict[str, Any]] = []
    short_id = safe["task_id"][-6:]
    brief = safe["brief"]
    cap_label = f"KES {safe['spend_limit_kes']:,}"

    for officer in officers:
        wa_id = officer.get("wa_id")
        if not wa_id:
            continue
        delivery = await _wa_send_template(
            str(wa_id),
            template_name="ceba_ops_new_brief",
            language_code="en",
            body_params=[
                short_id,
                safe["task_type"].replace("_", " "),
                str(brief.get("objective") or "")[:180],
                f"{brief.get('target_contact_name')} ({brief.get('target_phone_or_location')}) | Cap {cap_label}",
            ],
            quick_reply_buttons=[{"id": f"OPS_CLAIM:{safe['task_id']}", "title": "Claim Brief"}],
        )
        notified.append({"officer_id": officer["officer_id"], "delivery": delivery})

    rec = {
        "ok": True,
        "routing_key": "workforce.ops.new_brief",
        "task_id": safe["task_id"],
        "officers_notified": len(notified),
    }
    _record_dispatch(rec)
    return rec


# ---------------------------------------------------------------------------
# Inbound WhatsApp Handlers (Farmer Replies & Ops Coordinator Fallback)
# ---------------------------------------------------------------------------


async def handle_farmer_task_button_reply(
    *,
    farmer_id: str,
    raw_interactive_id: str,
    lang: str = "en",
) -> Optional[Dict[str, Any]]:
    """Handle `TASK_ANS:{task_id}:{req_id}:{choice_idx}` button replies from farmers."""
    raw = str(raw_interactive_id or "").strip()
    if not raw.upper().startswith("TASK_ANS:"):
        return None
    parts = raw.split(":", 3)
    if len(parts) != 4:
        return None
    _, task_id, req_id, choice_idx = parts

    task = await get_workforce_task_for_owner(task_id=task_id, owner_farmer_id=farmer_id)
    if not task or task.get("status") != "input_required":
        reply = (
            "Swali hilo tayari lilishajibiwa au kazi imekamilika."
            if lang == "sw"
            else "That question was already answered or the brief is no longer waiting."
        )
        return {"ok": True, "handled": True, "already_answered": True, "reply": reply}

    reqs = task.get("input_requests_json") or []
    latest_req = next((r for r in reversed(reqs) if r.get("request_id") == req_id), reqs[-1] if reqs else {})
    options = latest_req.get("quick_options") or []
    if choice_idx.isdigit() and int(choice_idx) < len(options):
        answer_text = str(options[int(choice_idx)])
    else:
        answer_text = choice_idx

    responses: Dict[str, Any] = {req_id: answer_text}
    if latest_req.get("requested_spend_override_kes") and choice_idx == "0":
        responses["approved_spend_override_kes"] = int(latest_req["requested_spend_override_kes"])

    updated = await submit_task_input_responses(
        task_id=task_id,
        owner_farmer_id=farmer_id,
        responses=responses,
    )
    if not updated:
        return {
            "ok": False,
            "handled": True,
            "reply": "Could not save your reply right now—please try again.",
        }

    reply = (
        f"Sawa (*{answer_text}*). Tumerudisha jibu lako kwa afisa wa BeeYield aendelee."
        if lang == "sw"
        else f"Got it (*{answer_text}*). Sent back to your BeeYield coordinator to finish up."
    )
    return {
        "ok": True,
        "handled": True,
        "task_id": task_id,
        "request_id": req_id,
        "answer": answer_text,
        "approved_spend_override_kes": responses.get("approved_spend_override_kes"),
        "reply": reply,
    }


async def handle_farmer_active_question_text_reply(
    *,
    farmer_id: str,
    text: str,
    lang: str = "en",
) -> Optional[Dict[str, Any]]:
    """Route a farmer's plain-text/voice reply when an `input_required` coordinator question is pending."""
    clean_text = str(text or "").strip()
    if not clean_text:
        return None
    active = await get_active_farmer_question(farmer_id)
    if not active:
        return None

    task_id = str(active["task_id"])
    req_id = str(active["request_id"])
    task = await get_workforce_task_for_owner(task_id=task_id, owner_farmer_id=farmer_id)
    if not task or task.get("status") != "input_required":
        await clear_active_farmer_question(farmer_id)
        return None

    responses: Dict[str, Any] = {req_id: clean_text[:300]}
    override = active.get("requested_spend_override_kes")
    if override and re.search(r"\b(yes|approve|approved|ok|ndio|ndiyo|sawa|kubali)\b", clean_text, re.IGNORECASE):
        responses["approved_spend_override_kes"] = int(override)

    updated = await submit_task_input_responses(
        task_id=task_id,
        owner_farmer_id=farmer_id,
        responses=responses,
    )
    if not updated:
        return None

    reply = (
        f"Asante! Tumetuma jibu lako (*{clean_text[:80]}*) kwa afisa wa BeeYield akamilishe kazi."
        if lang == "sw"
        else f"Got it (*{clean_text[:80]}*). Sent back to your BeeYield coordinator to finish up."
    )
    return {
        "ok": True,
        "handled": True,
        "task_id": task_id,
        "request_id": req_id,
        "answer": clean_text[:300],
        "approved_spend_override_kes": responses.get("approved_spend_override_kes"),
        "reply": reply,
    }


async def handle_ops_whatsapp_command(
    *,
    phone_e164: str,
    text: str = "",
    interactive_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Low-bandwidth Ops WhatsApp fallback for allowlisted Kibwezi field officers:
    - Button `OPS_CLAIM:{task_id}` -> atomic claim
    - Text `ASK {short_id}: {question} | {opt1},{opt2}` -> transitions to `input_required` & notifies farmer
    - Text `DONE {short_id} KES:{amount}: {summary}` -> enforces spend cap, completes & notifies farmer
    """
    raw_iid = str(interactive_id or "").strip()
    clean_text = str(text or "").strip()
    is_ops_claim = raw_iid.upper().startswith("OPS_CLAIM:")
    ask_match = _ASK_CMD_RE.match(clean_text) if clean_text else None
    done_match = _DONE_CMD_RE.match(clean_text) if clean_text else None

    if not (is_ops_claim or ask_match or done_match):
        return None

    officer = await resolve_field_officer_by_phone(phone_e164)
    if not officer:
        return {
            "ok": False,
            "handled": True,
            "authorized": False,
            "reply": "Unauthorized: your WhatsApp number is not registered as an active BeeYield Field Officer.",
        }

    officer_id = str(officer["officer_id"])

    if is_ops_claim:
        task_id = raw_iid.split(":", 1)[1].strip()
        row = await claim_workforce_task(task_id=task_id, officer_id=officer_id)
        if not row:
            return {
                "ok": False,
                "handled": True,
                "authorized": True,
                "action": "ops_claim",
                "reply": f"Brief {task_id[-6:]} was already claimed by another officer or is no longer active.",
            }
        safe = project_safe_task(row)
        brief = safe["brief"]
        return {
            "ok": True,
            "handled": True,
            "authorized": True,
            "action": "ops_claim",
            "task": safe,
            "reply": (
                f"Claimed brief *{safe['task_id'][-6:]}*.\n"
                f"Objective: {brief['objective']}\n"
                f"Contact: {brief['target_contact_name']} ({brief['target_phone_or_location']})\n"
                f"Spend Cap: KES {safe['spend_limit_kes']:,}\n"
                f"Reply `ASK {safe['task_id'][-6:]}: <question> | Opt1,Opt2` or "
                f"`DONE {safe['task_id'][-6:]} KES:<amount>: <summary>`."
            ),
        }

    if ask_match:
        short_id, body = ask_match.group(1).strip(), ask_match.group(2).strip()
        target = await resolve_task_by_short_id(short_id)
        if not target:
            return {"ok": False, "handled": True, "authorized": True, "reply": f"Could not find brief '{short_id}'."}
        if "|" in body:
            q_part, opts_part = body.split("|", 1)
            quick_options = [o.strip()[:20] for o in opts_part.split(",") if o.strip()][:3]
        else:
            q_part, quick_options = body, []
        req_id = f"q_{int(datetime.now(timezone.utc).timestamp())}_{secrets.token_hex(2)}"
        input_request = {
            "request_id": req_id,
            "question_en": q_part.strip()[:300],
            "question_sw": q_part.strip()[:300],
            "quick_options": quick_options,
            "requested_spend_override_kes": None,
            "asked_by": officer_id,
            "asked_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }
        updated = await set_task_input_required(
            task_id=str(target["task_id"]),
            officer_id=officer_id,
            input_request=input_request,
        )
        if not updated:
            return {
                "ok": False,
                "handled": True,
                "authorized": True,
                "reply": f"Cannot ask farmer on {short_id}: task must be claimed by you and in 'working' state.",
            }
        await dispatch_workforce_event(
            "workforce.task.input_required",
            {
                "task_id": updated["task_id"],
                "farmer_id": updated["owner_farmer_id"],
                "task_type": updated["task_type"],
                "objective": (updated.get("brief_json") or {}).get("objective", ""),
                "input_request": input_request,
            },
        )
        return {
            "ok": True,
            "handled": True,
            "authorized": True,
            "action": "ops_ask_farmer",
            "task": project_safe_task(updated),
            "reply": f"Sent question to farmer for brief *{updated['task_id'][-6:]}*. Waiting for their WhatsApp reply.",
        }

    if done_match:
        short_id = done_match.group(1).strip()
        amount = int(done_match.group(2) or 0)
        summary = done_match.group(3).strip()
        target = await resolve_task_by_short_id(short_id)
        if not target:
            return {"ok": False, "handled": True, "authorized": True, "reply": f"Could not find brief '{short_id}'."}
        updated, err = await complete_workforce_task(
            task_id=str(target["task_id"]),
            officer_id=officer_id,
            result_payload={"outcome_summary": summary[:600], "total_kes": amount},
        )
        if err or not updated:
            return {
                "ok": False,
                "handled": True,
                "authorized": True,
                "action": "ops_done_rejected",
                "reply": f"Rejected for brief *{short_id}*: {err[1] if err else 'invalid state'}",
            }
        await dispatch_workforce_event(
            "workforce.task.completed",
            {
                "task_id": updated["task_id"],
                "farmer_id": updated["owner_farmer_id"],
                "hive_id": (updated.get("brief_json") or {}).get("hive_id"),
                "task_type": updated["task_type"],
                "result": updated["result_json"],
            },
        )
        return {
            "ok": True,
            "handled": True,
            "authorized": True,
            "action": "ops_complete",
            "task": project_safe_task(updated),
            "reply": f"Brief *{updated['task_id'][-6:]}* completed (KES {amount:,}) and farmer notified on WhatsApp.",
        }

    return None
