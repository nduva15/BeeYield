"""
Nightly 02:00 EAT "Dreaming" batch runner & 06:30 EAT ProactiveWorker digest bridge.

Persists immutable `MemorySnapshot` rows to `public.ceba_memory_versions` when
Supabase is configured, and formats concise EN/SW digest items ready for
`ProactiveWorker` dispatch at 06:30 EAT.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from app.services.dreaming_consolidator import DreamingMemoryConsolidator, MemorySnapshot

logger = logging.getLogger("beeyield.dreaming_batch")


def build_morning_brief_digest_item(
    snapshot: MemorySnapshot,
    *,
    preferred_language: str = "en",
) -> Dict[str, Any]:
    """Convert a consolidated `MemorySnapshot` into a `ProactiveWorker` digest item."""
    lang = "sw" if str(preferred_language).strip().lower() == "sw" else "en"
    summary = snapshot.morning_brief_sw if lang == "sw" else snapshot.morning_brief_en
    return {
        "farmer_id": snapshot.owner_farmer_id,
        "version_id": snapshot.version_id,
        "version_number": snapshot.version_number,
        "consolidation_date": snapshot.consolidation_date,
        "preferred_language": lang,
        "summary": summary,
        "contradictions_resolved_count": len(snapshot.contradictions_resolved),
        "active_facts_count": len(snapshot.facts),
        "source_counts": dict(snapshot.source_counts),
        "alert_type": "morning_apiary_brief",
        "severity": "ADVISORY",
    }


async def persist_memory_snapshot(
    snapshot: MemorySnapshot,
    *,
    db_insert_fn: Optional[Callable[..., Any]] = None,
) -> Dict[str, Any]:
    """Insert a versioned snapshot into `public.ceba_memory_versions` (safe offline fallback)."""
    row = snapshot.to_db_row()
    try:
        if db_insert_fn is not None:
            res = await db_insert_fn("ceba_memory_versions", row)
        else:
            from app.core.config import settings
            from app.db.supabase_db import db_insert

            token = settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None
            res = await db_insert("ceba_memory_versions", row, token=token)
        if isinstance(res, dict) and res.get("success") is not False:
            return {"persisted": True, "version_id": snapshot.version_id}
    except Exception as exc:
        logger.warning("persist_memory_snapshot offline fallback (%s)", type(exc).__name__)
    return {"persisted": False, "version_id": snapshot.version_id}


async def run_nightly_dreaming_batch(
    farmer_bundles: List[Dict[str, Any]],
    *,
    consolidator: Optional[DreamingMemoryConsolidator] = None,
    consolidation_date: Optional[date] = None,
    persist: bool = True,
    db_insert_fn: Optional[Callable[..., Any]] = None,
) -> Dict[str, Any]:
    """
    Execute the 02:00 EAT consolidation pass across all active farmer bundles.

    Each bundle supports keys:
      - `owner_farmer_id` (required)
      - `preferred_language` ("en" | "sw")
      - `existing_facts`, `recent_chats`, `framesense_events`, `completed_tasks`
    """
    engine = consolidator or DreamingMemoryConsolidator()
    run_date = consolidation_date or datetime.now(timezone.utc).date()
    snapshots: List[MemorySnapshot] = []
    digest_items: List[Dict[str, Any]] = []
    persisted_count = 0

    for bundle in farmer_bundles:
        farmer_id = str(bundle.get("owner_farmer_id") or "").strip()
        if not farmer_id:
            continue
        snap = engine.consolidate(
            owner_farmer_id=farmer_id,
            existing_facts=bundle.get("existing_facts"),
            recent_chats=bundle.get("recent_chats"),
            framesense_events=bundle.get("framesense_events"),
            completed_tasks=bundle.get("completed_tasks"),
            consolidation_date=run_date,
        )
        snapshots.append(snap)
        if persist:
            p_res = await persist_memory_snapshot(snap, db_insert_fn=db_insert_fn)
            if p_res.get("persisted"):
                persisted_count += 1
        digest_items.append(
            build_morning_brief_digest_item(
                snap,
                preferred_language=str(bundle.get("preferred_language") or "en"),
            )
        )

    return {
        "consolidation_date": run_date.isoformat(),
        "farmers_processed": len(snapshots),
        "persisted_count": persisted_count,
        "digest_items": digest_items,
    }
