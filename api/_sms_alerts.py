"""
BeeYield Closed-Loop Africa's Talking SMS / WhatsApp Alert & 1-Reply Ground-Truth Engine (Step #3)
==================================================================================================
Provides:
  - POST /api/v1/alerts/sms/dispatch  — Sends corroborated PRD-05 EN/SW alerts via Africa's Talking
                                        (enforces single-sensor suppression + per-hive cooldown SLA).
  - POST /api/v1/alerts/sms/inbound   — Receives Africa's Talking 2-way farmer replies
                                        ("1"/"Kweli" -> confirmed, "2"/"Sio Kweli" -> false_alarm)
                                        feeding directly into active-learning calibration.
"""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

logger = logging.getLogger("beeyield.sms_alerts")

SMS_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "*",
}

# Only corroborated PRD-05 high-severity events are eligible for SMS dispatch
SMS_ELIGIBLE_STATUSES = {
    "swarm_urgent",
    "swarm_departed",
    "cast_swarm_alert",
    "queenless_alert",
    "dearth_absconding_risk",
    "disturbance_urgent",
    "robbing_critical",
    "varroa_action",
}

_ALERT_TEMPLATES: Dict[str, Dict[str, str]] = {
    "swarm_urgent": {
        "en": "BeeYield ALERT ({hive}): Prime swarm imminent! Split colony or add super now. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "TAHADHARI BeeYield ({hive}): Nyuki wanakaribia kuhama (swarm)! Gawanya koloni au ongeza sanduku sasa. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "swarm_departed": {
        "en": "BeeYield ({hive}): Swarm departed (-0.8kg+ drop). Locate nearby bivouac cluster & check queen cells. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "BeeYield ({hive}): Kundi la nyuki limehama (uzito umeshuka). Tafuta kundi karibu na kagua seli za malkia. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "robbing_critical": {
        "en": "BeeYield URGENT ({hive}): Robbing/predator attack! Narrow hive entrance & inspect ant/badger barriers now. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "DHARURA BeeYield ({hive}): Wizi wa asali/adui mzingani! Punguza mlango wa mzinga na kagua vizuizi vya siafu sasa. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "disturbance_urgent": {
        "en": "BeeYield URGENT ({hive}): Absconding disturbance (ants/SHB or >=37.5C heat). Grease ant guards & add shade; avoid midday opening. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "DHARURA BeeYield ({hive}): Hatari ya kuhama (siafu au joto kali >=37.5C). Paka grisi/mafuta miguuni na weka kivuli. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "dearth_absconding_risk": {
        "en": "BeeYield ({hive}): 14-day dearth absconding risk. Provide clean water floats & supplemental feed/shade. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "BeeYield ({hive}): Ukame wa siku 14 — hatari ya nyuki kuhama. Weka maji safi, kivuli na chakula cha nyongeza. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "queenless_alert": {
        "en": "BeeYield ({hive}): Queenless/brood break corroborated. Check central frames for upright eggs. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "BeeYield ({hive}): Dalili ya kukosa malkia. Kagua fremu za kati kuona mayai mapya. Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "varroa_action": {
        "en": "BeeYield ({hive}): Varroa/DWV alert. Perform COLOSS 300-bee alcohol/soap wash (>=2-3% threshold). Reply 1=Confirmed, 2=False Alarm.",
        "sw": "BeeYield ({hive}): Tahadhari ya kupe Varroa. Fanya kipimo cha COLOSS (nyuki 300) kuthibitisha (>=2-3%). Jibu 1=Kweli, 2=Sio Kweli.",
    },
    "cast_swarm_alert": {
        "en": "BeeYield ({hive}): Queen tooting+quacking detected (afterswarm risk). Inspect/cull surplus queen cells within 24-48h. Reply 1=Confirmed, 2=False Alarm.",
        "sw": "BeeYield ({hive}): Sauti za malkia mpya (hatari ya kuhama tena). Kagua seli za malkia ndani ya saa 24-48. Jibu 1=Kweli, 2=Sio Kweli.",
    },
}

_PHONE_E164_RE = re.compile(r"^\+[1-9]\d{8,14}$")
_LAST_DISPATCH_TS: Dict[Tuple[str, str], float] = {}
_INBOUND_VERDICTS: List[Dict[str, Any]] = []


def normalize_kenya_phone(raw: str) -> Optional[str]:
    """Normalizes Kenyan numbers (07xx / 01xx / 2547xx / +2547xx) to strict E.164."""
    cleaned = re.sub(r"[\s\-()]", "", (raw or "").strip())
    if cleaned.startswith("0") and len(cleaned) == 10:
        cleaned = "+254" + cleaned[1:]
    elif cleaned.startswith("254") and len(cleaned) == 12:
        cleaned = "+" + cleaned
    return cleaned if _PHONE_E164_RE.match(cleaned) else None


def format_bilingual_alert_sms(hive_id: str, event_status: str, locale: str = "sw") -> str:
    lang = "sw" if (locale or "sw").lower().startswith("sw") else "en"
    tpl = _ALERT_TEMPLATES.get(event_status)
    if tpl:
        return tpl[lang].format(hive=hive_id)
    if lang == "sw":
        return f"BeeYield ({hive_id}): Tahadhari ya koloni ({event_status}). Jibu 1=Kweli, 2=Sio Kweli."
    return f"BeeYield ({hive_id}): Colony alert ({event_status}). Reply 1=Confirmed, 2=False Alarm."


def parse_farmer_sms_reply(text: str) -> str:
    """Parses 1-reply Kiswahili/English farmer verification into `confirmed`, `false_alarm`, or `unsure`."""
    norm = (text or "").strip().lower()
    if norm in ("1", "yes", "y", "kweli", "ndio", "ndiyo", "confirmed", "true") or norm.startswith(("1 ", "kweli", "yes")):
        return "confirmed"
    if norm in ("2", "no", "n", "sio kweli", "hapana", "false", "false alarm") or norm.startswith(("2 ", "sio", "hapana", "false")):
        return "false_alarm"
    return "unsure"


async def dispatch_africastalking_sms(
    *,
    hive_id: str,
    phone_raw: str,
    event_status: str,
    corroborated: bool = True,
    locale: str = "sw",
    cooldown_seconds: float = 21600.0,  # 6-hour per-hive/event anti-spam cooldown
    now_ts: Optional[float] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[Dict[str, Any], int]:
    """Dispatches a corroborated PRD-05 bilingual SMS alert via Africa's Talking."""
    if not corroborated or event_status not in SMS_ELIGIBLE_STATUSES:
        return {
            "dispatched": False,
            "suppressed": True,
            "reason": "Uncorroborated or non-SMS event — routed silently to watch_list to preserve <=0.5 false alerts/hive/month SLA.",
        }, 200

    phone = normalize_kenya_phone(phone_raw)
    if not phone:
        return {"dispatched": False, "error": "Invalid phone number (use +2547... or 07...)."}, 400

    ts = float(now_ts if now_ts is not None else time.time())
    key = (hive_id, event_status)
    last_ts = _LAST_DISPATCH_TS.get(key)
    if last_ts is not None and (ts - last_ts) < cooldown_seconds:
        return {
            "dispatched": False,
            "suppressed": True,
            "reason": f"Cooldown active ({int(cooldown_seconds - (ts - last_ts))}s remaining) for {hive_id}/{event_status}.",
        }, 200

    message = format_bilingual_alert_sms(hive_id, event_status, locale=locale)
    api_key = (os.environ.get("AFRICASTALKING_API_KEY") or "").strip()
    username = (os.environ.get("AFRICASTALKING_USERNAME") or "sandbox").strip()
    sender_id = (os.environ.get("AFRICASTALKING_SENDER_ID") or "").strip()

    if not api_key:
        _LAST_DISPATCH_TS[key] = ts
        return {
            "dispatched": False,
            "dry_run": True,
            "hive_id": hive_id,
            "phone": phone,
            "event_status": event_status,
            "locale": locale,
            "message": message,
            "note": "AFRICASTALKING_API_KEY not configured; formatted alert verified in dry-run mode.",
        }, 200

    endpoint = (
        "https://api.sandbox.africastalking.com/version1/messaging"
        if username == "sandbox"
        else "https://api.africastalking.com/version1/messaging"
    )
    form: Dict[str, str] = {"username": username, "to": phone, "message": message}
    if sender_id:
        form["from"] = sender_id
    headers = {"apiKey": api_key, "Accept": "application/json"}

    try:
        if client is not None:
            resp = await client.post(endpoint, data=form, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=15.0) as local_client:
                resp = await local_client.post(endpoint, data=form, headers=headers)
        if resp.status_code >= 400:
            logger.warning("Africa's Talking HTTP %s: %s", resp.status_code, resp.text[:240])
            return {"dispatched": False, "error": f"Africa's Talking HTTP {resp.status_code}"}, 502
        _LAST_DISPATCH_TS[key] = ts
        return {
            "dispatched": True,
            "hive_id": hive_id,
            "phone": phone,
            "event_status": event_status,
            "locale": locale,
            "message": message,
            "provider_response": resp.json(),
        }, 200
    except Exception as exc:
        logger.error("Africa's Talking SMS dispatch failed: %s", exc)
        return {"dispatched": False, "error": "Unable to reach Africa's Talking SMS gateway."}, 502


def register_sms_alert_routes(app: FastAPI) -> None:
    @app.post("/api/v1/alerts/sms/dispatch")
    async def sms_dispatch_endpoint(request: Request) -> JSONResponse:
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body."}, headers=SMS_CORS_HEADERS)

        result, code = await dispatch_africastalking_sms(
            hive_id=str(body.get("hive_id") or "HIVE-01"),
            phone_raw=str(body.get("phone") or ""),
            event_status=str(body.get("event_status") or ""),
            corroborated=bool(body.get("corroborated", True)),
            locale=str(body.get("locale") or "sw"),
        )
        return JSONResponse(status_code=code, content=result, headers=SMS_CORS_HEADERS)

    @app.post("/api/v1/alerts/sms/inbound")
    async def sms_inbound_reply_endpoint(request: Request) -> JSONResponse:
        """Webhook for Africa's Talking 2-way farmer SMS replies (1=Confirmed, 2=False Alarm)."""
        content_type = (request.headers.get("content-type") or "").lower()
        if "application/json" in content_type:
            payload = await request.json()
        else:
            form = await request.form()
            payload = dict(form)

        sender = normalize_kenya_phone(str(payload.get("from") or payload.get("phone") or "")) or str(
            payload.get("from") or ""
        )
        text = str(payload.get("text") or payload.get("message") or "")
        verdict = parse_farmer_sms_reply(text)
        record = {
            "phone": sender,
            "raw_reply": text,
            "verdict": verdict,
            "received_at": datetime.now(timezone.utc).isoformat(),
        }
        _INBOUND_VERDICTS.insert(0, record)
        del _INBOUND_VERDICTS[100:]
        logger.info("Recorded farmer SMS ground-truth reply: %s -> %s", sender, verdict)
        return JSONResponse(content={"recorded": True, **record}, headers=SMS_CORS_HEADERS)
