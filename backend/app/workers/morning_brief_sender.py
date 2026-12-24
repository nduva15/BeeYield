"""
6:30 AM EAT Morning Apiary Brief Sender (`app/workers/morning_brief_sender.py`).

Reads each active farmer's latest pre-distilled `morning_brief_json` (created
at 02:00 AM EAT by `dreaming_worker.py`, eliminating morning LLM latency)
alongside live overnight fleet metrics and dispatches the approved
`ceba_daily_apiary_brief` WhatsApp Utility Template.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, List

logger = logging.getLogger("ceba.morning_brief_sender")

MORNING_BRIEF_TEMPLATE_NAME = "ceba_daily_apiary_brief"
MORNING_BRIEF_BUTTON_PAYLOADS: List[str] = [
    "BRIEF:FLAGGED",
    "BRIEF:TASKS",
    "BRIEF:MUTE_3D",
]


async def send_morning_brief(farmer: Dict[str, Any], db: Any, wa: Any) -> Dict[str, Any]:
    """Send the 06:30 AM EAT `ceba_daily_apiary_brief` Utility Template to one farmer."""
    farmer_id = str(farmer["farmer_id"])
    mem = await db.get_latest_farmer_memory(farmer_id)
    fleet = await db.get_farmer_fleet_overnight_summary(farmer_id)
    brief = (mem.get("morning_brief_json") or {}) if isinstance(mem, dict) else {}

    raw_lang = str(farmer.get("preferred_lang") or farmer.get("preferred_language") or "en").lower()
    lang = "sw" if raw_lang.startswith("sw") else "en"

    flagged = brief.get("flagged_hives_summary") or fleet.get("flagged_summary") or "None"
    default_action = "Ukaguzi wa kawaida" if lang == "sw" else "Routine check"
    action_key = "top_priority_action_sw" if lang == "sw" else "top_priority_action_en"
    action = brief.get(action_key) or default_action

    net_weight = float(fleet.get("net_weight_24h_kg") or 0.0)
    priority_label = "Kipaumbele" if lang == "sw" else "Priority"

    body_params = [
        str(farmer.get("first_name") or "Farmer"),
        str(fleet.get("apiary_name") or farmer.get("apiary_name") or "Kibwezi"),
        f"{int(fleet.get('online_hives', 0))}/{int(fleet.get('total_hives', 0))}",
        str(flagged),
        f"{net_weight:+.2f} kg",
        f"{fleet.get('weather_summary') or 'Clear'} | {priority_label}: {action}",
    ]

    result = await wa.send_utility_template(
        to_wa_id=str(farmer["wa_id"]),
        template_name=MORNING_BRIEF_TEMPLATE_NAME,
        language_code=lang,
        body_params=body_params,
        button_payloads=list(MORNING_BRIEF_BUTTON_PAYLOADS),
    )
    return {
        "farmer_id": farmer_id,
        "wa_id": str(farmer["wa_id"]),
        "language_code": lang,
        "template_name": MORNING_BRIEF_TEMPLATE_NAME,
        "body_params": body_params,
        "button_payloads": list(MORNING_BRIEF_BUTTON_PAYLOADS),
        "send_result": result,
    }


async def run_morning_brief_batch(
    db: Any,
    wa: Any,
    *,
    max_concurrency: int = 10,
) -> Dict[str, Any]:
    """Dispatch the 06:30 AM EAT brief across all active opted-in farmers."""
    farmers: List[Dict[str, Any]] = await db.list_active_brief_farmers()
    sem = asyncio.Semaphore(max(1, int(max_concurrency)))
    sent = 0
    failed = 0

    async def _send_one(farmer: Dict[str, Any]) -> None:
        nonlocal sent, failed
        async with sem:
            try:
                await send_morning_brief(farmer, db=db, wa=wa)
                sent += 1
            except Exception:
                failed += 1
                logger.exception(
                    "Morning brief delivery failed for farmer=%s",
                    farmer.get("farmer_id"),
                )

    await asyncio.gather(*(_send_one(f) for f in farmers))
    return {"total_farmers": len(farmers), "sent": sent, "failed": failed}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    logger.info(
        "morning_brief_sender CLI invoked; bind DB and WhatsApp client via your runtime bootstrap."
    )
