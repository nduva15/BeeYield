"""
CEBA Kitchen RabbitMQ Context Merger Consumer (`app/kitchen/consumer.py`)
=========================================================================
Consumes `kitchen.telemetry.*` and `kitchen.events.*` messages from the
`ceba.events` topic exchange:
  1. Persists latest external namespace metrics in `kitchen_external_state`
  2. Resolves target hives (single `hive_id` or all hives in `block_id`)
  3. Merges latest fusion/PLIP/FrameSense context with soil/weather/spray state
  4. Evaluates enabled CEBA JsonLogic Recipes (`evaluate_farmer_recipes`)
  5. Dispatches WhatsApp Utility/Interactive alerts via `ProactiveWorker`
"""

from __future__ import annotations

from datetime import datetime
import inspect
import logging
from typing import Any, Dict, List, Optional

from app.services.ceba_recipes_engine import evaluate_farmer_recipes
from app.services.proactive_worker import ProactiveWorker

logger = logging.getLogger("ceba.kitchen.consumer")


async def dispatch_hive_alert(
    alert_payload: Dict[str, Any],
    *,
    db: Any = None,
    wa: Any = None,
    proactive_worker: Optional[ProactiveWorker] = None,
    wa_repo: Any = None,
    recipe_repo: Any = None,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Dispatch a CEBA Kitchen recipe alert through `ProactiveWorker.dispatch_hive_alert`.

    Supports:
      - Pre-configured `proactive_worker` (preferred production path)
      - Direct `(wa_repo, wa)` construction of `ProactiveWorker`
      - Direct `db` / `wa` fallback when `db` implements WhatsApp session lookup
    """
    farmer_id = str(alert_payload.get("farmer_id") or "").strip()
    worker = proactive_worker

    if worker is None:
        eff_wa_repo = wa_repo
        if eff_wa_repo is None and db is not None and hasattr(db, "get_verified_session_by_farmer_id"):
            eff_wa_repo = db
        if eff_wa_repo is not None and wa is not None:
            worker = ProactiveWorker(
                repo=eff_wa_repo,
                client=wa,
                recipe_repo=recipe_repo,
                hive_farmer_resolver=lambda _hid: _return_async(farmer_id),
            )

    if worker is not None:
        return await worker.dispatch_hive_alert(
            alert_payload,
            farmer_id=farmer_id or None,
            now_utc=now_utc,
        )

    logger.warning(
        "No ProactiveWorker or WhatsApp session repository configured for farmer_id=%s hive_id=%s",
        farmer_id,
        alert_payload.get("hive_id"),
    )
    return {
        "status": "skipped_no_dispatcher",
        "farmer_id": farmer_id,
        "hive_id": alert_payload.get("hive_id"),
    }


async def _return_async(val: Any) -> Any:
    return val


async def handle_kitchen_event(
    event: Dict[str, Any],
    db: Any,
    wa: Any = None,
    *,
    recipe_repo: Any = None,
    proactive_worker: Optional[ProactiveWorker] = None,
    wa_repo: Any = None,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Process one CEBA Kitchen event from RabbitMQ:
      - Upsert `kitchen_external_state`
      - Fan out to single `hive_id` or every hive in `block_id`
      - Merge `telemetry_context` and tag `block_stage = "SPRAY_WINDOW"` when applicable
      - Evaluate farmer CEBA Recipes and dispatch WhatsApp alerts
    """
    farmer_id = str(event["owner_farmer_id"])
    block_id = str(event["block_id"]).upper()
    hive_id = event.get("hive_id")
    namespace = str(event["namespace"])
    metrics = dict(event.get("metrics") or {})

    # 1. Persist latest block/hive external namespace snapshot
    await db.upsert_external_state(
        owner_farmer_id=farmer_id,
        block_id=block_id,
        hive_id=hive_id or "__BLOCK__",
        namespace=namespace,
        metrics=metrics,
    )

    # 2. Fan out to affected hives (single hive or entire orchard/apiary block)
    target_hives: List[str] = (
        [str(hive_id)]
        if hive_id
        else list(await db.list_hives_in_block(farmer_id, block_id))
    )

    eff_recipe_repo = (
        recipe_repo
        if recipe_repo is not None
        else (getattr(proactive_worker, "recipe_repo", None) if proactive_worker else None)
    )

    all_alerts: List[Dict[str, Any]] = []
    dispatches: List[Dict[str, Any]] = []

    for hid in target_hives:
        # Merges latest fusion posteriors + PLIP + FrameSense + soil/weather/spray namespaces
        context = await db.build_merged_telemetry_context(farmer_id, hid, block_id)
        if namespace == "spray" and metrics.get("status") in ("SCHEDULED", "ACTIVE"):
            context["block_stage"] = "SPRAY_WINDOW"

        alerts = await evaluate_farmer_recipes(
            farmer_id=farmer_id,
            hive_id=hid,
            block_id=block_id,
            telemetry_context=context,
            repo=eff_recipe_repo,
            db=db,
            now_utc=now_utc,
        )
        for alert in alerts:
            alert_dict = {
                "recipe_id": alert.recipe_id,
                "recipe_name": alert.recipe_name,
                "pack_code": alert.pack_code,
                "farmer_id": alert.farmer_id,
                "hive_id": alert.hive_id,
                "alert_type": alert.alert_type,
                "severity": alert.severity,
                "evidence_summary": f"Triggered by CEBA Kitchen ({namespace}): {alert.evidence_summary}",
                "metric_summary": f"Triggered by CEBA Kitchen ({namespace})",
                "recommended_action": alert.message_en,
                "recommended_action_en": alert.message_en,
                "recommended_action_sw": alert.message_sw,
                "cooldown_minutes": alert.cooldown_minutes,
                "trigger_id": alert.trigger_id,
            }
            all_alerts.append(alert_dict)

            dispatch_res = await dispatch_hive_alert(
                alert_dict,
                db=db,
                wa=wa,
                proactive_worker=proactive_worker,
                wa_repo=wa_repo,
                recipe_repo=eff_recipe_repo,
                now_utc=now_utc,
            )
            if inspect.isawaitable(dispatch_res):
                dispatch_res = await dispatch_res
            dispatches.append(dispatch_res)

    return {
        "status": "processed",
        "event_id": event.get("event_id"),
        "owner_farmer_id": farmer_id,
        "block_id": block_id,
        "namespace": namespace,
        "target_hives": target_hives,
        "alerts_count": len(all_alerts),
        "alerts": all_alerts,
        "dispatches": dispatches,
    }
