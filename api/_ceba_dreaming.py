"""
CEBA AI Nightly "Dreaming" Memory Consolidator (02:00 EAT / 23:00 UTC).

Self-contained inside `api/` (zero imports from `/backend`).
Implements the 4-phase nightly memory consolidation pipeline writing immutable
versioned snapshots to `public.ceba_memory_versions` (with thread-safe in-memory
fallback when Supabase credentials are not configured):
1. Orient: gather persistent `ceba_memories`, completed/failed/active `workforce_tasks`,
   and any supplied daily interaction records.
2. Consolidate & Prune: deduplicate facts, detect contradictions across keys/claims,
   and promote verified workforce task outcomes into `ceba_memories` (passing the
   secret-leak guard).
3. Snapshot: persist `version_number` (`v1`, `v2`, ...) with concise, jargon-free
   bilingual `morning_brief_en` and `morning_brief_sw`.
4. Awaken: expose `get_latest_memory_version(farmer_id)` for the 06:00 EAT WhatsApp
   daily briefing and conversational continuity.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hmac
import logging
import os
import re
import secrets
import threading
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url, _require_admin_user
    from api._ceba_memory import contains_sensitive_secret, list_memories, upsert_memory
    from api._ceba_workforce import list_ops_workforce_tasks_raw
    from api._security_guards import strict_cors_headers
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url, _require_admin_user  # type: ignore
    from _ceba_memory import contains_sensitive_secret, list_memories, upsert_memory  # type: ignore
    from _ceba_workforce import list_ops_workforce_tasks_raw  # type: ignore
    from _security_guards import strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_dreaming")

_LOCK = threading.RLock()
_MEM_VERSIONS_BY_FARMER: Dict[str, List[Dict[str, Any]]] = {}
_MAX_VERSIONS_PER_FARMER = 30

_NUM_RE = re.compile(r"\b(\d+(?:\.\d+)?)\b")


def reset_dreaming_state() -> None:
    with _LOCK:
        _MEM_VERSIONS_BY_FARMER.clear()


def _sb_creds() -> Tuple[str, str]:
    return _beeyield_url(), _beeyield_service_key()


def _sb_headers(service_key: str, prefer: str = "") -> Dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _verify_cron_secret(request: Request) -> bool:
    expected = (os.environ.get("CRON_SECRET") or "").strip()
    if not expected:
        return False
    auth = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    if not auth.lower().startswith("bearer "):
        return False
    token = auth[7:].strip()
    return bool(token) and hmac.compare_digest(token, expected)


def _detect_contradictions(
    existing_facts: List[Dict[str, Any]],
    incoming_facts: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Detect conflicts where the same memory_key or hive state changes value/polarity."""
    by_key: Dict[str, Dict[str, Any]] = {}
    for f in existing_facts:
        k = str(f.get("memory_key") or "").strip().lower()
        if k:
            by_key[k] = f

    contradictions: List[Dict[str, Any]] = []
    for inc in incoming_facts:
        k = str(inc.get("memory_key") or "").strip().lower()
        new_val = str(inc.get("content") or "").strip()
        if not k or not new_val or k not in by_key:
            continue
        old_val = str(by_key[k].get("content") or "").strip()
        if old_val and old_val.lower() != new_val.lower():
            old_nums = _NUM_RE.findall(old_val)
            new_nums = _NUM_RE.findall(new_val)
            reason = (
                "numeric_update"
                if (old_nums and new_nums and old_nums != new_nums)
                else "fact_revision"
            )
            contradictions.append(
                {
                    "memory_key": k,
                    "previous": old_val[:220],
                    "updated": new_val[:220],
                    "resolution": "adopted_latest_verified_fact",
                    "reason": reason,
                }
            )
    return contradictions


def _build_bilingual_morning_brief(
    *,
    facts: List[Dict[str, Any]],
    completed_tasks: List[Dict[str, Any]],
    open_tasks: List[Dict[str, Any]],
    contradictions: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Generate concise, jargon-free EN and Kiswahili morning briefs."""
    parts_en: List[str] = ["Good morning from CEBA AI."]
    parts_sw: List[str] = ["Habari za asubuhi kutoka kwa CEBA AI."]

    if completed_tasks:
        latest = completed_tasks[0]
        res = latest.get("result_json") or {}
        summary = str(res.get("outcome_summary") or "Field request completed").strip()[:160]
        total_kes = int(res.get("total_kes") or 0)
        kes_en = f" (KES {total_kes:,})" if total_kes > 0 else ""
        parts_en.append(f"Yesterday's field update: {summary}{kes_en}.")
        parts_sw.append(f"Taarifa ya kazi ya jana: {summary}{kes_en}.")

    if open_tasks:
        waiting = sum(1 for t in open_tasks if t.get("status") == "input_required")
        working = sum(1 for t in open_tasks if t.get("status") == "working")
        if waiting:
            parts_en.append(f"{waiting} field brief needs your quick WhatsApp reply before we proceed.")
            parts_sw.append(f"Kazi {waiting} inasubiri jibu lako fupi la WhatsApp kabla hatujaendelea.")
        elif working:
            parts_en.append(f"{working} field brief is currently being handled by our BeeYield team.")
            parts_sw.append(f"Kazi {working} inaendelea kushughulikiwa na timu yetu ya BeeYield.")

    if contradictions:
        parts_en.append(f"We refreshed {len(contradictions)} updated hive or supplier detail in your memory.")
        parts_sw.append(f"Tumesasisha maelezo {len(contradictions)} mapya ya mizinga au wauzaji kwenye kumbukumbu yako.")

    if not completed_tasks and not open_tasks:
        parts_en.append(
            f"Your apiary memory is up to date ({len(facts)} saved notes). Reply anytime with a hive photo, sound clip, or request."
        )
        parts_sw.append(
            f"Kumbukumbu ya shamba lako la nyuki iko sawa (dondoo {len(facts)}). Tuma picha, sauti ya mzinga, au ombi muda wowote."
        )

    return " ".join(parts_en), " ".join(parts_sw)


async def list_memory_versions(farmer_id: str, limit: int = 10) -> List[Dict[str, Any]]:
    uid = str(farmer_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(30, int(limit)))

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_memory_versions"
                    f"?owner_farmer_id=eq.{quote(uid, safe='')}&order=version_number.desc&limit={cap}",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list):
                        return rows
        except Exception as exc:
            logger.warning("Supabase list_memory_versions failed: %s", exc)

    with _LOCK:
        rows = list(_MEM_VERSIONS_BY_FARMER.get(uid, []))
    rows.sort(key=lambda r: int(r.get("version_number") or 0), reverse=True)
    return [dict(r) for r in rows[:cap]]


async def get_latest_memory_version(farmer_id: str) -> Optional[Dict[str, Any]]:
    rows = await list_memory_versions(farmer_id, limit=1)
    return rows[0] if rows else None


async def consolidate_farmer_memory(
    farmer_id: str,
    *,
    extra_facts: Optional[List[Dict[str, Any]]] = None,
    consolidation_date: Optional[str] = None,
) -> Dict[str, Any]:
    """Run the 4-phase Nightly Dreaming consolidation for a single farmer."""
    uid = str(farmer_id or "").strip()
    if not uid:
        raise ValueError("farmer_id is required")

    # 1. Orient
    existing_memories = await list_memories(uid, limit=100)
    tasks = await list_ops_workforce_tasks_raw(owner_farmer_id=uid, limit=50)
    completed_tasks = [t for t in tasks if t.get("status") == "completed"]
    failed_tasks = [t for t in tasks if t.get("status") == "failed"]
    open_tasks = [t for t in tasks if t.get("status") in ("working", "input_required")]

    # Build incoming verified facts from completed workforce tasks + optional daily facts
    incoming: List[Dict[str, Any]] = []
    for task in completed_tasks[:10]:
        res = task.get("result_json") or {}
        summary = str(res.get("outcome_summary") or "").strip()
        if not summary or contains_sensitive_secret(summary):
            continue
        short_id = str(task.get("task_id") or "")[-6:]
        supplier = str(res.get("supplier_or_contact") or (task.get("brief_json") or {}).get("target_contact_name") or "").strip()
        total_kes = int(res.get("total_kes") or 0)
        fact_text = f"{summary}"
        if supplier and supplier.lower() not in fact_text.lower():
            fact_text = f"{supplier}: {fact_text}"
        if total_kes > 0 and str(total_kes) not in fact_text:
            fact_text = f"{fact_text} (KES {total_kes:,})"
        incoming.append(
            {
                "memory_key": f"workforce_{task.get('task_type')}_{short_id}",
                "content": fact_text[:450],
                "category": "apiary_fact",
                "source_channel": "workforce_dream",
                "confidence": 0.95,
            }
        )

    for raw_fact in extra_facts or []:
        content = str(raw_fact.get("content") or "").strip()
        if not content or contains_sensitive_secret(content):
            continue
        incoming.append(
            {
                "memory_key": str(raw_fact.get("memory_key") or f"daily_{secrets.token_hex(4)}"),
                "content": content[:450],
                "category": str(raw_fact.get("category") or "general"),
                "source_channel": str(raw_fact.get("source_channel") or "nightly_dream"),
                "confidence": float(raw_fact.get("confidence") or 0.9),
            }
        )

    # 2. Consolidate & Prune + Contradiction Detection
    contradictions = _detect_contradictions(existing_memories, incoming)
    for item in incoming:
        await upsert_memory(
            uid,
            memory_key=item["memory_key"],
            content=item["content"],
            category=item["category"],
            source_channel=item["source_channel"],
            confidence=item["confidence"],
        )

    consolidated_memories = await list_memories(uid, limit=100)
    facts_json = [
        {
            "memory_key": m.get("memory_key"),
            "category": m.get("category", "general"),
            "content": m.get("content", ""),
            "confidence": m.get("confidence", 1.0),
        }
        for m in consolidated_memories
    ]

    # 3. Snapshot
    latest = await get_latest_memory_version(uid)
    next_version = int(latest.get("version_number") or 0) + 1 if latest else 1
    now_utc = datetime.now(timezone.utc)
    c_date = consolidation_date or now_utc.date().isoformat()
    brief_en, brief_sw = _build_bilingual_morning_brief(
        facts=facts_json,
        completed_tasks=completed_tasks,
        open_tasks=open_tasks,
        contradictions=contradictions,
    )

    snapshot: Dict[str, Any] = {
        "version_id": f"memv_{secrets.token_hex(8)}",
        "owner_farmer_id": uid,
        "version_number": next_version,
        "consolidation_date": c_date,
        "facts_json": facts_json,
        "contradictions_json": contradictions,
        "morning_brief_en": brief_en,
        "morning_brief_sw": brief_sw,
        "source_counts_json": {
            "memories": len(facts_json),
            "workforce_completed": len(completed_tasks),
            "workforce_failed": len(failed_tasks),
            "workforce_open": len(open_tasks),
            "contradictions": len(contradictions),
            "sensors_connected": False,
        },
        "created_at": now_utc.isoformat().replace("+00:00", "Z"),
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_memory_versions",
                    headers=_sb_headers(sb_key, "return=representation"),
                    json=snapshot,
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        snapshot = rows[0]
        except Exception as exc:
            logger.warning("Supabase ceba_memory_versions insert failed: %s", exc)

    with _LOCK:
        bucket = _MEM_VERSIONS_BY_FARMER.setdefault(uid, [])
        bucket.append(dict(snapshot))
        if len(bucket) > _MAX_VERSIONS_PER_FARMER:
            del bucket[:-_MAX_VERSIONS_PER_FARMER]

    return dict(snapshot)


async def run_nightly_dream_batch(farmer_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    """Run Nightly Dreaming consolidation across active farmers (02:00 EAT cron)."""
    targets = [str(f).strip() for f in (farmer_ids or []) if str(f).strip()]
    if not targets:
        tasks = await list_ops_workforce_tasks_raw(limit=200)
        seen: set[str] = set()
        for t in tasks:
            uid = str(t.get("owner_farmer_id") or "").strip()
            if uid and uid not in seen:
                seen.add(uid)
                targets.append(uid)

    snapshots: List[Dict[str, Any]] = []
    for uid in targets[:100]:
        try:
            snap = await consolidate_farmer_memory(uid)
            snapshots.append(
                {
                    "owner_farmer_id": uid,
                    "version_id": snap["version_id"],
                    "version_number": snap["version_number"],
                    "facts_count": len(snap.get("facts_json") or []),
                    "contradictions_count": len(snap.get("contradictions_json") or []),
                }
            )
        except Exception as exc:
            logger.warning("Nightly dream consolidation failed for %s: %s", uid, exc)

    return {
        "ok": True,
        "schedule_eat": "02:00 EAT (23:00 UTC)",
        "farmers_processed": len(snapshots),
        "snapshots": snapshots,
        "sensors_connected": False,
        "ran_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


def register_ceba_dreaming_routes(app: FastAPI) -> None:
    """Mount Nightly Dreaming cron & inspection endpoints."""

    @app.api_route("/api/v1/ceba/dream/nightly-run", methods=["GET", "POST"])
    async def nightly_dream_run_endpoint(request: Request):
        cors = strict_cors_headers(request)
        authorized = _verify_cron_secret(request)
        if not authorized:
            _, err = await _require_admin_user(request)
            if err:
                return err

        farmer_ids: Optional[List[str]] = None
        if request.method == "POST":
            try:
                body = await request.json()
                if isinstance(body, dict) and isinstance(body.get("farmer_ids"), list):
                    farmer_ids = [str(x) for x in body["farmer_ids"]]
            except Exception:
                pass

        result = await run_nightly_dream_batch(farmer_ids=farmer_ids)
        return JSONResponse(content=result, headers=cors)

    @app.get("/api/v1/ceba/dream/versions/{farmer_id}")
    async def list_dream_versions_endpoint(farmer_id: str, request: Request, limit: int = 10):
        cors = strict_cors_headers(request)
        _, err = await _require_admin_user(request)
        if err:
            return err
        versions = await list_memory_versions(farmer_id, limit=limit)
        return JSONResponse(content={"farmer_id": farmer_id, "versions": versions}, headers=cors)
