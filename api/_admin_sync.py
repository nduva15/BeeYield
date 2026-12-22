"""
Vercel-native Unified Multi-Project Admin Sync & Public Intake Endpoints.

Self-contained inside `api/` (underscore-prefixed so Vercel does not mount it as
a separate serverless function). Ensures:
  1. Every public website submission (Newsletter, Impact/ESG Report, Contact Form,
     Contact Message, Pollination Request, Careers/Job Application) validates
     strictly, writes reliably to the primary configured Supabase project with
     schema-mismatch column retry, and records a best-effort audit entry in
     `activity_logs`.
  2. Every Admin Dashboard page (Newsletter, Contact, Pollination, Orders,
     Products, Stock Movements, Payments, Invoices, Activity Logs, Tracing
     History, Documents, Recruitment/Jobs/Applications, Stats & Extended
     Dashboard) aggregates across ALL configured Supabase projects (Shop/Main,
     BeeYield, CEBA) in parallel, deduplicates cleanly, and enforces strict 404
     admin concealment for unauthenticated or non-admin callers.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple
from urllib.parse import quote

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

try:
    from api._admin_beeyield import (  # type: ignore
        _admin_cors,
        _parse_response_payload,
        _require_admin_user,
        _service_get_table,
        _service_headers,
        _service_write_with_schema_retry,
        fetch_beeyield_admin_snapshot,
    )
except ImportError:
    from _admin_beeyield import (  # type: ignore
        _admin_cors,
        _parse_response_payload,
        _require_admin_user,
        _service_get_table,
        _service_headers,
        _service_write_with_schema_retry,
        fetch_beeyield_admin_snapshot,
    )

try:
    from api._security_guards import check_rate_limit  # type: ignore
except ImportError:
    try:
        from _security_guards import check_rate_limit  # type: ignore
    except ImportError:
        def check_rate_limit(
            bucket_key: str, max_requests: int = 10, window_seconds: int = 900
        ) -> bool:
            return True

logger = logging.getLogger("beeyield.admin_sync")

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MAX_RESUME_BYTES = 5 * 1024 * 1024


def _get_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    client_obj = getattr(request, "client", None)
    return (client_obj.host if client_obj else "") or "unknown"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip()


def _optional_str(data: Dict[str, Any], key: str) -> Optional[str]:
    val = data.get(key)
    if val is None:
        return None
    cleaned = str(val).strip()
    return cleaned or None


def _number_or_none(val: Any) -> Optional[float]:
    if val in (None, ""):
        return None
    try:
        num = float(val)
        return int(num) if num.is_integer() else num
    except (TypeError, ValueError):
        return None


def _int_or_none(val: Any) -> Optional[int]:
    if val in (None, ""):
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


def _valid_email(raw: Any) -> Optional[str]:
    cleaned = _clean_str(raw).lower()
    if not cleaned or not EMAIL_RE.match(cleaned):
        return None
    return cleaned


def _compact(payload: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in payload.items() if v is not None}


def _parse_iso_dt(raw: Any) -> Optional[datetime]:
    s = _clean_str(raw)
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _sort_newest_first(rows: List[Dict[str, Any]], ts_keys: Tuple[str, ...] = ("created_at", "updated_at", "harvest_date")) -> List[Dict[str, Any]]:
    def _key(row: Dict[str, Any]) -> str:
        for tk in ts_keys:
            val = row.get(tk)
            if val:
                return str(val)
        return ""

    return sorted(rows, key=_key, reverse=True)


def _filter_by_days(rows: List[Dict[str, Any]], days: Optional[int]) -> List[Dict[str, Any]]:
    if not days or days <= 0:
        return rows
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    kept: List[Dict[str, Any]] = []
    for row in rows:
        dt = _parse_iso_dt(row.get("created_at") or row.get("updated_at"))
        if dt is None or dt >= cutoff:
            kept.append(row)
    return kept


def _query_int(request: Request, name: str, default: int, minimum: int = 1, maximum: int = 1000) -> int:
    raw = request.query_params.get(name)
    if raw is None or not str(raw).strip():
        return default
    try:
        val = int(raw)
        return max(minimum, min(maximum, val))
    except (TypeError, ValueError):
        return default


async def _parse_json_body(request: Request) -> Dict[str, Any]:
    try:
        raw = await request.json()
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


# =============================================================================
# MULTI-PROJECT SUPABASE DISCOVERY, READ MERGING & WRITE HELPERS
# =============================================================================


def _all_supabase_projects() -> List[Tuple[str, str, str]]:
    """
    Returns deduplicated `(label, url, service_key)` tuples for ALL configured
    Supabase projects:
      1. Shop/Main
      2. BeeYield
      3. CEBA
    """
    candidates: List[Tuple[str, str, str]] = [
        (
            "shop",
            (
                os.environ.get("SUPABASE_URL_SHOP")
                or os.environ.get("SUPABASE_SHOP_URL")
                or os.environ.get("SUPABASE_URL")
                or os.environ.get("VITE_SUPABASE_URL")
                or ""
            ).strip().rstrip("/"),
            (
                os.environ.get("SUPABASE_SERVICE_ROLE_KEY_SHOP")
                or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
                or ""
            ).strip(),
        ),
        (
            "beeyield",
            (
                os.environ.get("SUPABASE_URL_BEEYIELD")
                or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
                or ""
            ).strip().rstrip("/"),
            (
                os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
                or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
                or ""
            ).strip(),
        ),
        (
            "ceba",
            (
                os.environ.get("SUPABASE_URL_CEBA")
                or os.environ.get("VITE_SUPABASE_URL_CEBA")
                or ""
            ).strip().rstrip("/"),
            (
                os.environ.get("SUPABASE_SERVICE_ROLE_KEY_CEBA")
                or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
                or ""
            ).strip(),
        ),
    ]

    projects: List[Tuple[str, str, str]] = []
    seen_urls: set[str] = set()
    for label, url, key in candidates:
        if not url or not key:
            continue
        norm_url = url.lower()
        if norm_url in seen_urls:
            continue
        seen_urls.add(norm_url)
        projects.append((label, url, key))
    return projects


def _primary_public_project() -> Optional[Tuple[str, str, str]]:
    """Prefers Shop/Main first, then BeeYield, then CEBA for public writes."""
    projects = _all_supabase_projects()
    if not projects:
        return None
    for preferred in ("shop", "beeyield", "ceba"):
        for proj in projects:
            if proj[0] == preferred:
                return proj
    return projects[0]


def _extract_dedupe_key(row: Dict[str, Any], dedupe_keys: Sequence[str]) -> Optional[str]:
    for key in dedupe_keys:
        val = row.get(key)
        if val is not None and str(val).strip():
            return f"{key}:{str(val).strip().lower()}"
    return None


async def _fetch_merged_table(
    table: str,
    dedupe_keys: Tuple[str, ...] = ("id",),
    order_candidates: Tuple[str, ...] = ("created_at.desc",),
    limit: int = 2000,
) -> List[Dict[str, Any]]:
    """
    Queries ALL configured Supabase projects in parallel for `table` and
    deduplicates cleanly so NO record written to ANY project is ever invisible
    in Admin.
    """
    projects = _all_supabase_projects()
    if not projects:
        return []

    async def _fetch_one(
        client: httpx.AsyncClient, label: str, base_url: str, service_key: str
    ) -> Tuple[str, List[Dict[str, Any]]]:
        try:
            rows = await _service_get_table(
                client, base_url, table, service_key, order_candidates=order_candidates, limit=limit
            )
            return label, rows if isinstance(rows, list) else []
        except Exception as exc:
            logger.warning("Merged fetch %s on project %s failed: %s", table, label, exc)
            return label, []

    async with httpx.AsyncClient(timeout=15.0) as client:
        results = await asyncio.gather(
            *[_fetch_one(client, label, url, key) for label, url, key in projects]
        )

    merged: List[Dict[str, Any]] = []
    seen_index: Dict[str, int] = {}

    for label, rows in results:
        for raw_row in rows:
            if not isinstance(raw_row, dict):
                continue
            row = dict(raw_row)
            dkey = _extract_dedupe_key(row, dedupe_keys)
            if dkey and dkey in seen_index:
                existing = merged[seen_index[dkey]]
                for k, v in row.items():
                    if (existing.get(k) is None or existing.get(k) == "") and v not in (None, ""):
                        existing[k] = v
                continue
            if dkey:
                seen_index[dkey] = len(merged)
            merged.append(row)

    return _sort_newest_first(merged)


async def _write_public_record(
    table: str,
    payload: Dict[str, Any],
    *,
    on_conflict: Optional[str] = None,
    prefer: Optional[str] = None,
) -> Tuple[int, Any]:
    """Writes a public form/intake payload to the primary Supabase project with schema retry."""
    project = _primary_public_project()
    if not project:
        return 503, {"detail": "Supabase service key is not configured"}

    _, base_url, service_key = project
    url = f"{base_url}/rest/v1/{table}"
    if on_conflict:
        url = f"{url}?on_conflict={quote(on_conflict, safe='')}"
    resolved_prefer = prefer or (
        "resolution=merge-duplicates,return=representation" if on_conflict else "return=representation"
    )

    async with httpx.AsyncClient(timeout=15.0) as client:
        return await _service_write_with_schema_retry(
            client, "POST", url, service_key, payload, prefer=resolved_prefer
        )


async def _log_activity_best_effort(
    activity_type: str,
    action: str,
    entity_type: str,
    *,
    entity_id: Optional[str] = None,
    entity_reference: Optional[str] = None,
    user_email: Optional[str] = None,
    user_name: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """Best-effort audit insert into `activity_logs`; never fails the primary request."""
    project = _primary_public_project()
    if not project:
        return
    _, base_url, service_key = project
    entry = _compact(
        {
            "activity_type": activity_type,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "entity_reference": entity_reference,
            "user_email": user_email,
            "user_name": user_name,
            "metadata": metadata or {},
        }
    )
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            await _service_write_with_schema_retry(
                client,
                "POST",
                f"{base_url}/rest/v1/activity_logs",
                service_key,
                entry,
                prefer="return=minimal",
            )
    except Exception as exc:
        logger.debug("Best-effort activity_logs write skipped: %s", exc)


async def _update_across_projects(
    tables: Sequence[str],
    item_id: str,
    payload: Dict[str, Any],
    match_col: str = "id",
) -> Tuple[int, Any]:
    """Updates a record by ID across all configured projects and candidate tables."""
    projects = _all_supabase_projects()
    if not projects:
        return 503, {"detail": "Supabase service key is not configured"}

    safe_id = quote(item_id, safe="")
    updated_row: Optional[Dict[str, Any]] = None
    last_status = 404
    last_data: Any = {"detail": "Record not found"}

    async with httpx.AsyncClient(timeout=15.0) as client:
        for _, base_url, service_key in projects:
            for table in tables:
                status, data = await _service_write_with_schema_retry(
                    client,
                    "PATCH",
                    f"{base_url}/rest/v1/{table}?{match_col}=eq.{safe_id}",
                    service_key,
                    payload,
                    prefer="return=representation",
                )
                last_status = status
                last_data = data
                if status < 400 and isinstance(data, list) and data:
                    updated_row = data[0]

    if updated_row is not None:
        return 200, updated_row
    if last_status < 400:
        return 200, {"id": item_id, **payload}
    return last_status, {"detail": f"Failed to update record ({last_status})"}


async def _delete_across_projects(
    tables: Sequence[str],
    item_id: str,
    match_col: str = "id",
) -> Tuple[int, Any]:
    """Deletes a record by ID across all configured projects and candidate tables."""
    projects = _all_supabase_projects()
    if not projects:
        return 503, {"detail": "Supabase service key is not configured"}

    safe_id = quote(item_id, safe="")
    any_ok = False
    last_status = 500

    async with httpx.AsyncClient(timeout=15.0) as client:
        for _, base_url, service_key in projects:
            for table in tables:
                try:
                    resp = await client.delete(
                        f"{base_url}/rest/v1/{table}?{match_col}=eq.{safe_id}",
                        headers=_service_headers(service_key, prefer="return=minimal"),
                    )
                    last_status = resp.status_code
                    if resp.status_code < 400:
                        any_ok = True
                except Exception as exc:
                    logger.warning("Delete %s/%s failed: %s", table, item_id, exc)

    if any_ok:
        return 200, {"success": True, "id": item_id}
    return last_status, {"detail": "Failed to delete record"}


async def _create_in_primary_project(table: str, payload: Dict[str, Any]) -> Tuple[int, Any]:
    project = _primary_public_project()
    if not project:
        return 503, {"detail": "Supabase service key is not configured"}

    _, base_url, service_key = project
    clean = {k: v for k, v in payload.items() if v is not None and k not in {"id", "created_at", "updated_at"}}
    if not clean:
        return 400, {"detail": f"No valid fields provided for {table}"}

    async with httpx.AsyncClient(timeout=15.0) as client:
        status, data = await _service_write_with_schema_retry(
            client, "POST", f"{base_url}/rest/v1/{table}", service_key, clean
        )
        if status >= 400:
            logger.warning("Admin create %s failed (%s): %s", table, status, data)
            return status, {"detail": f"Failed to create {table} record"}
        if isinstance(data, list) and data:
            return 200, data[0]
        return 200, data


# =============================================================================
# RECORD NORMALIZERS (CONTACT, POLLINATION, APPLICATIONS, PAYMENTS, INVOICES)
# =============================================================================


def normalize_contact_row(row: Dict[str, Any], source_table: str = "contact_submissions") -> Dict[str, Any]:
    """Normalizes both `contact_submissions` and `contact_messages` into a single admin schema."""
    first = _clean_str(row.get("first_name"))
    last = _clean_str(row.get("last_name"))
    full_name = (
        _clean_str(row.get("name"))
        or _clean_str(row.get("full_name"))
        or f"{first} {last}".strip()
        or _clean_str(row.get("email")).split("@")[0]
        or "Visitor"
    )
    if not first and full_name:
        parts = full_name.split()
        first = parts[0]
        last = " ".join(parts[1:]) if len(parts) > 1 else ""

    inquiry_type = _clean_str(row.get("inquiry_type")) or ("message" if source_table == "contact_messages" else "general")
    topic = _clean_str(row.get("topic")) or _clean_str(row.get("subject")) or "General Inquiry"
    subject = _clean_str(row.get("subject")) or (
        f"{inquiry_type.upper()}: {topic}" if topic else "General Inquiry"
    )

    return {
        **row,
        "id": str(row.get("id") or f"{source_table}:{_clean_str(row.get('email'))}:{_clean_str(row.get('created_at'))}"),
        "name": full_name,
        "full_name": full_name,
        "first_name": first,
        "last_name": last,
        "email": _clean_str(row.get("email")).lower(),
        "phone": _clean_str(row.get("phone")),
        "city": _clean_str(row.get("city")),
        "state": _clean_str(row.get("state")),
        "country": _clean_str(row.get("country")),
        "inquiry_type": inquiry_type,
        "topic": topic,
        "subject": subject,
        "message": _clean_str(row.get("message")),
        "status": _clean_str(row.get("status")) or "new",
        "source_table": source_table,
        "created_at": _clean_str(row.get("created_at")) or _now_iso(),
    }


def normalize_pollination_row(row: Dict[str, Any], source_table: str = "pollination_requests") -> Dict[str, Any]:
    """Normalizes both `pollination_requests` and `pollination_contracts` for Admin Dashboard."""
    full_name = (
        _clean_str(row.get("full_name"))
        or _clean_str(row.get("name"))
        or _clean_str(row.get("farmer_name"))
        or _clean_str(row.get("first_name"))
        or _clean_str(row.get("email")).split("@")[0]
        or "Grower"
    )
    acres_val = (
        _number_or_none(row.get("acres"))
        or _number_or_none(row.get("farm_size_acres"))
        or _number_or_none(row.get("farm_size"))
        or _number_or_none(row.get("acreage"))
        or 0
    )
    location = (
        _clean_str(row.get("farm_location"))
        or _clean_str(row.get("location"))
        or _clean_str(row.get("county"))
        or _clean_str(row.get("region"))
    )
    notes = (
        _clean_str(row.get("additional_info"))
        or _clean_str(row.get("notes"))
        or _clean_str(row.get("message"))
    )
    crop = _clean_str(row.get("crop_type")) or _clean_str(row.get("crop")) or "General"
    start_date = _clean_str(row.get("preferred_start_date")) or _clean_str(row.get("contract_start_date"))

    return {
        **row,
        "id": str(row.get("id") or f"{source_table}:{_clean_str(row.get('email'))}:{_clean_str(row.get('created_at'))}"),
        "full_name": full_name,
        "name": full_name,
        "email": _clean_str(row.get("email")).lower(),
        "phone": _clean_str(row.get("phone")),
        "farm_name": _clean_str(row.get("farm_name")),
        "farm_location": location,
        "location": location,
        "county": _clean_str(row.get("county")) or location,
        "crop_type": crop,
        "crop": crop,
        "acres": acres_val,
        "farm_size": acres_val,
        "acreage": acres_val,
        "farm_size_acres": acres_val,
        "preferred_start_date": start_date,
        "additional_info": notes,
        "notes": notes,
        "status": _clean_str(row.get("status")) or "pending",
        "source_table": source_table,
        "created_at": _clean_str(row.get("created_at")) or _now_iso(),
    }


def normalize_application_row(
    row: Dict[str, Any],
    jobs_by_id: Optional[Dict[str, Dict[str, Any]]] = None,
    source_table: str = "job_applications",
) -> Dict[str, Any]:
    """Normalizes `job_applications` and career-type `contact_submissions` into a unified format."""
    jobs_map = jobs_by_id or {}
    form_data = row.get("form_specific_data") if isinstance(row.get("form_specific_data"), dict) else {}

    job_id = _clean_str(row.get("job_id")) or _clean_str(form_data.get("job_id")) or None
    linked_job = jobs_map.get(job_id) if job_id else None
    existing_jobs_obj = row.get("jobs") if isinstance(row.get("jobs"), dict) else {}

    job_title = (
        _clean_str(existing_jobs_obj.get("title"))
        or _clean_str(linked_job.get("title") if linked_job else None)
        or _clean_str(row.get("job_title"))
        or _clean_str(form_data.get("job_title"))
        or _clean_str(row.get("topic")).replace("Career Application — ", "")
        or "General Application"
    )
    full_name = (
        _clean_str(row.get("full_name"))
        or _clean_str(row.get("name"))
        or f"{_clean_str(row.get('first_name'))} {_clean_str(row.get('last_name'))}".strip()
        or _clean_str(row.get("email")).split("@")[0]
        or "Applicant"
    )
    raw_status = _clean_str(row.get("status")).lower()
    status = "applied" if raw_status in ("", "new") else raw_status

    return {
        **row,
        "id": str(row.get("id") or f"{source_table}:{_clean_str(row.get('email'))}:{_clean_str(row.get('created_at'))}"),
        "job_id": job_id,
        "job_title": job_title,
        "jobs": {"id": job_id, "title": job_title},
        "full_name": full_name,
        "name": full_name,
        "email": _clean_str(row.get("email")).lower(),
        "phone": _clean_str(row.get("phone")) or "N/A",
        "linkedin_url": _clean_str(row.get("linkedin_url")) or _clean_str(form_data.get("linkedin_url")) or None,
        "cover_letter": _clean_str(row.get("cover_letter")) or _clean_str(row.get("message")) or "",
        "resume_url": _clean_str(row.get("resume_url")) or _clean_str(row.get("resume_filename")) or _clean_str(form_data.get("resume_filename")) or "",
        "resume_filename": _clean_str(row.get("resume_filename")) or _clean_str(form_data.get("resume_filename")) or None,
        "resume_content_type": _clean_str(row.get("resume_content_type")) or _clean_str(form_data.get("resume_content_type")) or None,
        "resume_size_bytes": _int_or_none(row.get("resume_size_bytes") or form_data.get("resume_size_bytes")),
        "status": status,
        "source_table": source_table,
        "created_at": _clean_str(row.get("created_at")) or _now_iso(),
    }


def _normalize_payment_from_order(order: Dict[str, Any]) -> Dict[str, Any]:
    amount = float(
        _number_or_none(order.get("total_kes"))
        or _number_or_none(order.get("total_amount"))
        or _number_or_none(order.get("total"))
        or 0
    )
    raw_status = _clean_str(order.get("payment_status") or order.get("status")).lower()
    status = "completed" if raw_status in ("paid", "completed", "succeeded", "success", "delivered") else (raw_status or "pending")
    method = _clean_str(order.get("payment_method") or order.get("payment_provider") or "mpesa").lower()
    order_num = _clean_str(order.get("order_number")) or _clean_str(order.get("id"))[:12]
    email = _clean_str(order.get("customer_email") or order.get("email") or (order.get("shipping_address") or {}).get("email"))
    return {
        "id": f"order-pay-{order.get('id') or order_num}",
        "order_id": order.get("id"),
        "order_number": order_num,
        "payment_method": method,
        "amount_kes": amount,
        "amount": amount,
        "status": status,
        "customer_email": email,
        "mpesa_receipt_number": order.get("mpesa_receipt_number"),
        "created_at": _clean_str(order.get("created_at")) or _now_iso(),
        "source_table": "orders",
    }


def _normalize_invoice_from_order(order: Dict[str, Any]) -> Dict[str, Any]:
    amount = float(
        _number_or_none(order.get("total_kes"))
        or _number_or_none(order.get("total_amount"))
        or _number_or_none(order.get("total"))
        or 0
    )
    order_num = _clean_str(order.get("order_number")) or str(order.get("id") or "")[:12]
    raw_status = _clean_str(order.get("payment_status") or order.get("status")).lower()
    if raw_status in ("paid", "completed", "succeeded", "delivered"):
        inv_status = "paid"
    elif raw_status in ("cancelled", "canceled", "refunded"):
        inv_status = "cancelled"
    else:
        inv_status = "unpaid"
    email = _clean_str(order.get("customer_email") or order.get("email") or (order.get("shipping_address") or {}).get("email"))
    return {
        "id": f"order-inv-{order.get('id') or order_num}",
        "invoice_number": f"INV-{order_num}",
        "order_id": order.get("id"),
        "order_number": order_num,
        "customer_email": email,
        "total_kes": amount,
        "status": inv_status,
        "created_at": _clean_str(order.get("created_at")) or _now_iso(),
        "source_table": "orders",
    }


# =============================================================================
# AGGREGATION HELPERS FOR ADMIN ENDPOINTS
# =============================================================================


async def _get_merged_contacts() -> List[Dict[str, Any]]:
    submissions, messages = await asyncio.gather(
        _fetch_merged_table("contact_submissions", dedupe_keys=("id",)),
        _fetch_merged_table("contact_messages", dedupe_keys=("id",)),
    )
    combined: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for row in submissions:
        norm = normalize_contact_row(row, "contact_submissions")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)
    for row in messages:
        norm = normalize_contact_row(row, "contact_messages")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)
    return _sort_newest_first(combined)


async def _get_merged_pollination() -> List[Dict[str, Any]]:
    requests_rows, contracts_rows = await asyncio.gather(
        _fetch_merged_table("pollination_requests", dedupe_keys=("id",)),
        _fetch_merged_table("pollination_contracts", dedupe_keys=("id",)),
    )
    combined: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for row in requests_rows:
        norm = normalize_pollination_row(row, "pollination_requests")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)
    for row in contracts_rows:
        norm = normalize_pollination_row(row, "pollination_contracts")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)
    return _sort_newest_first(combined)


async def _get_merged_applications() -> List[Dict[str, Any]]:
    apps_rows, jobs_rows, contact_rows = await asyncio.gather(
        _fetch_merged_table("job_applications", dedupe_keys=("id",)),
        _fetch_merged_table("jobs", dedupe_keys=("id",)),
        _fetch_merged_table("contact_submissions", dedupe_keys=("id",)),
    )
    jobs_by_id = {str(j["id"]): j for j in jobs_rows if j.get("id")}

    combined: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for row in apps_rows:
        norm = normalize_application_row(row, jobs_by_id, "job_applications")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)

    for row in contact_rows:
        if _clean_str(row.get("inquiry_type")).lower() != "careers":
            continue
        norm = normalize_application_row(row, jobs_by_id, "contact_submissions")
        if norm["id"] not in seen:
            seen.add(norm["id"])
            combined.append(norm)

    return _sort_newest_first(combined)


async def _get_merged_products() -> List[Dict[str, Any]]:
    products, variants = await asyncio.gather(
        _fetch_merged_table("products", dedupe_keys=("id",)),
        _fetch_merged_table("product_variants", dedupe_keys=("id",)),
    )
    variants_by_product: Dict[str, List[Dict[str, Any]]] = {}
    for v in variants:
        pid = _clean_str(v.get("product_id"))
        if pid:
            variants_by_product.setdefault(pid, []).append(v)

    enriched: List[Dict[str, Any]] = []
    for p in products:
        pid = _clean_str(p.get("id"))
        existing_variants = p.get("variants") or p.get("product_variants") or []
        merged_variants = variants_by_product.get(pid) or (existing_variants if isinstance(existing_variants, list) else [])
        enriched.append({**p, "variants": merged_variants})
    return enriched


async def _get_merged_payments() -> List[Dict[str, Any]]:
    tx_rows, order_rows = await asyncio.gather(
        _fetch_merged_table("payment_transactions", dedupe_keys=("id",)),
        _fetch_merged_table("orders", dedupe_keys=("id", "order_number")),
    )
    combined: List[Dict[str, Any]] = []
    seen_order_refs: set[str] = set()

    for tx in tx_rows:
        amount = float(_number_or_none(tx.get("amount_kes")) or _number_or_none(tx.get("amount")) or 0)
        order_num = _clean_str(tx.get("order_number"))
        if order_num:
            seen_order_refs.add(order_num.lower())
        if tx.get("order_id"):
            seen_order_refs.add(str(tx["order_id"]).lower())
        combined.append(
            {
                **tx,
                "amount_kes": amount,
                "amount": amount,
                "payment_method": _clean_str(tx.get("payment_method")) or "mpesa",
                "status": _clean_str(tx.get("status")) or "completed",
                "created_at": _clean_str(tx.get("created_at")) or _now_iso(),
            }
        )

    for order in order_rows:
        st = _clean_str(order.get("payment_status") or order.get("status")).lower()
        if st not in ("paid", "completed", "succeeded", "success", "delivered"):
            continue
        order_num = _clean_str(order.get("order_number")).lower()
        order_id = _clean_str(order.get("id")).lower()
        if (order_num and order_num in seen_order_refs) or (order_id and order_id in seen_order_refs):
            continue
        combined.append(_normalize_payment_from_order(order))

    return _sort_newest_first(combined)


def _compute_payment_stats(payments: List[Dict[str, Any]], days: int = 30) -> Dict[str, Any]:
    filtered = _filter_by_days(payments, days)
    by_method: Dict[str, int] = {}
    amount_by_method: Dict[str, float] = {}
    by_status: Dict[str, int] = {}
    total_amount = 0.0
    successful_amount = 0.0

    for p in filtered:
        method = _clean_str(p.get("payment_method")).lower() or "unknown"
        status = _clean_str(p.get("status")).lower() or "unknown"
        amt = float(_number_or_none(p.get("amount_kes")) or _number_or_none(p.get("amount")) or 0)

        by_method[method] = by_method.get(method, 0) + 1
        amount_by_method[method] = round(amount_by_method.get(method, 0.0) + amt, 2)
        by_status[status] = by_status.get(status, 0) + 1
        total_amount += amt
        if status in ("completed", "paid", "succeeded", "success"):
            successful_amount += amt

    return {
        "total_transactions": len(filtered),
        "total_amount_kes": round(total_amount, 2),
        "successful_amount_kes": round(successful_amount, 2),
        "by_method": by_method,
        "amount_by_method": amount_by_method,
        "by_status": by_status,
        "average_transaction_kes": round(total_amount / len(filtered), 2) if filtered else 0,
        "period_days": days,
    }


async def _get_merged_invoices() -> List[Dict[str, Any]]:
    inv_rows, inv_reg_rows, order_rows = await asyncio.gather(
        _fetch_merged_table("invoices", dedupe_keys=("id", "invoice_number")),
        _fetch_merged_table("invoice_registry", dedupe_keys=("id", "invoice_number")),
        _fetch_merged_table("orders", dedupe_keys=("id", "order_number")),
    )
    combined: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_order_refs: set[str] = set()

    for inv in [*inv_rows, *inv_reg_rows]:
        inv_id = _clean_str(inv.get("id"))
        inv_num = _clean_str(inv.get("invoice_number"))
        dedupe = inv_num.lower() or inv_id.lower()
        if dedupe and dedupe in seen_ids:
            continue
        if dedupe:
            seen_ids.add(dedupe)
        order_num = _clean_str(inv.get("order_number")).lower()
        if order_num:
            seen_order_refs.add(order_num)
        if inv.get("order_id"):
            seen_order_refs.add(str(inv["order_id"]).lower())
        total_val = float(
            _number_or_none(inv.get("total_kes"))
            or _number_or_none(inv.get("total_amount"))
            or _number_or_none(inv.get("amount"))
            or 0
        )
        combined.append(
            {
                **inv,
                "id": inv_id or inv_num or f"inv-{len(combined)}",
                "invoice_number": inv_num or f"INV-{inv_id[:8]}",
                "total_kes": total_val,
                "status": _clean_str(inv.get("status")) or "unpaid",
                "created_at": _clean_str(inv.get("created_at")) or _now_iso(),
            }
        )

    for order in order_rows:
        order_num = _clean_str(order.get("order_number")).lower()
        order_id = _clean_str(order.get("id")).lower()
        if (order_num and order_num in seen_order_refs) or (order_id and order_id in seen_order_refs):
            continue
        combined.append(_normalize_invoice_from_order(order))

    return _sort_newest_first(combined)


def _compute_invoice_stats(invoices: List[Dict[str, Any]], days: int = 30) -> Dict[str, Any]:
    filtered = _filter_by_days(invoices, days)
    by_status: Dict[str, int] = {}
    amount_by_status: Dict[str, float] = {}
    total_amount = 0.0
    paid_amount = 0.0

    for inv in filtered:
        st = _clean_str(inv.get("status")).lower() or "unpaid"
        amt = float(_number_or_none(inv.get("total_kes")) or 0)
        by_status[st] = by_status.get(st, 0) + 1
        amount_by_status[st] = round(amount_by_status.get(st, 0.0) + amt, 2)
        total_amount += amt
        if st == "paid":
            paid_amount += amt

    return {
        "total_invoices": len(filtered),
        "total_amount_kes": round(total_amount, 2),
        "paid_amount_kes": round(paid_amount, 2),
        "unpaid_amount_kes": round(max(total_amount - paid_amount, 0.0), 2),
        "by_status": by_status,
        "amount_by_status": amount_by_status,
        "period_days": days,
    }


async def _get_merged_history() -> List[Dict[str, Any]]:
    tracing_rows, trace_log_rows = await asyncio.gather(
        _fetch_merged_table("tracing_history", dedupe_keys=("id",)),
        _fetch_merged_table("trace_logs", dedupe_keys=("id",)),
    )
    combined: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for row in [*tracing_rows, *trace_log_rows]:
        rid = str(row.get("id") or f"trace:{row.get('batch_code')}:{row.get('created_at')}")
        if rid in seen:
            continue
        seen.add(rid)
        combined.append(
            {
                **row,
                "id": rid,
                "batch_code": _clean_str(row.get("batch_code") or row.get("code") or "UNKNOWN"),
                "honey_type": _clean_str(row.get("honey_type")),
                "farmer_name": _clean_str(row.get("farmer_name")),
                "trace_source": _clean_str(row.get("trace_source") or row.get("source") or "web"),
                "device_type": _clean_str(row.get("device_type") or "desktop"),
                "is_authenticated": bool(row.get("is_authenticated", False)),
                "created_at": _clean_str(row.get("created_at")) or _now_iso(),
            }
        )
    return _sort_newest_first(combined)


def _compute_history_stats(traces: List[Dict[str, Any]], days: int = 30) -> Dict[str, Any]:
    filtered = _filter_by_days(traces, days)
    by_source: Dict[str, int] = {}
    by_device: Dict[str, int] = {}
    unique_batches: set[str] = set()
    auth_count = 0

    for t in filtered:
        src = _clean_str(t.get("trace_source")) or "web"
        dev = _clean_str(t.get("device_type")) or "desktop"
        by_source[src] = by_source.get(src, 0) + 1
        by_device[dev] = by_device.get(dev, 0) + 1
        code = _clean_str(t.get("batch_code"))
        if code:
            unique_batches.add(code)
        if t.get("is_authenticated"):
            auth_count += 1

    return {
        "total_traces": len(filtered),
        "unique_batches": len(unique_batches),
        "authenticated_traces": auth_count,
        "anonymous_traces": len(filtered) - auth_count,
        "by_source": by_source,
        "by_device": by_device,
        "period_days": days,
    }


async def _get_merged_documents() -> List[Dict[str, Any]]:
    gen_docs, docs_rows = await asyncio.gather(
        _fetch_merged_table("generated_documents", dedupe_keys=("id",)),
        _fetch_merged_table("documents", dedupe_keys=("id",)),
    )
    combined: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for d in [*gen_docs, *docs_rows]:
        did = str(d.get("id") or f"doc:{d.get('document_name') or d.get('name')}:{d.get('created_at')}")
        if did in seen:
            continue
        seen.add(did)
        combined.append(
            {
                **d,
                "id": did,
                "document_type": _clean_str(d.get("document_type") or d.get("type") or "report"),
                "document_name": _clean_str(d.get("document_name") or d.get("name") or "Document"),
                "file_format": _clean_str(d.get("file_format") or d.get("format") or "pdf").lower(),
                "category": _clean_str(d.get("category") or "general"),
                "download_count": int(_int_or_none(d.get("download_count")) or 0),
                "created_at": _clean_str(d.get("created_at")) or _now_iso(),
            }
        )
    return _sort_newest_first(combined)


def _compute_document_stats(docs: List[Dict[str, Any]], days: int = 30) -> Dict[str, Any]:
    filtered = _filter_by_days(docs, days)
    by_type: Dict[str, int] = {}
    by_format: Dict[str, int] = {}
    by_category: Dict[str, int] = {}
    total_downloads = 0

    for d in filtered:
        t = _clean_str(d.get("document_type")) or "other"
        f = _clean_str(d.get("file_format")).lower() or "pdf"
        c = _clean_str(d.get("category")) or "other"
        by_type[t] = by_type.get(t, 0) + 1
        by_format[f] = by_format.get(f, 0) + 1
        by_category[c] = by_category.get(c, 0) + 1
        total_downloads += int(_int_or_none(d.get("download_count")) or 0)

    return {
        "total_documents": len(filtered),
        "total_downloads": total_downloads,
        "by_type": by_type,
        "by_format": by_format,
        "by_category": by_category,
        "period_days": days,
    }


async def _get_merged_activity_logs() -> List[Dict[str, Any]]:
    logs = await _fetch_merged_table("activity_logs", dedupe_keys=("id",))
    if len(logs) >= 20:
        return logs

    # Synthesize recent events from live domain tables when activity_logs is sparse
    subs, contacts, poll_rows, orders, apps = await asyncio.gather(
        _fetch_merged_table("newsletter_subscribers", dedupe_keys=("email", "id"), limit=50),
        _get_merged_contacts(),
        _get_merged_pollination(),
        _fetch_merged_table("orders", dedupe_keys=("id", "order_number"), limit=50),
        _get_merged_applications(),
    )

    synthesized: List[Dict[str, Any]] = list(logs)
    seen_ids = {str(item.get("id")) for item in synthesized if item.get("id")}

    def _add_synth(item: Dict[str, Any]) -> None:
        if item["id"] not in seen_ids:
            seen_ids.add(item["id"])
            synthesized.append(item)

    for s in subs[:25]:
        _add_synth(
            {
                "id": f"synth-sub-{s.get('id') or s.get('email')}",
                "activity_type": "newsletter",
                "action": "created",
                "entity_type": "newsletter_subscriber",
                "entity_id": str(s.get("id") or ""),
                "entity_reference": _clean_str(s.get("email")),
                "user_email": _clean_str(s.get("email")),
                "user_name": _clean_str(s.get("first_name")) or _clean_str(s.get("email")),
                "created_at": _clean_str(s.get("created_at")) or _now_iso(),
                "metadata": {"source": s.get("source") or "footer", "synthesized": True},
            }
        )

    for c in contacts[:25]:
        _add_synth(
            {
                "id": f"synth-contact-{c.get('id')}",
                "activity_type": "contact",
                "action": "created",
                "entity_type": c.get("source_table") or "contact_submission",
                "entity_id": str(c.get("id") or ""),
                "entity_reference": _clean_str(c.get("subject") or c.get("topic")),
                "user_email": _clean_str(c.get("email")),
                "user_name": _clean_str(c.get("name")),
                "created_at": _clean_str(c.get("created_at")) or _now_iso(),
                "metadata": {"inquiry_type": c.get("inquiry_type"), "synthesized": True},
            }
        )

    for p in poll_rows[:25]:
        _add_synth(
            {
                "id": f"synth-poll-{p.get('id')}",
                "activity_type": "pollination",
                "action": "created",
                "entity_type": p.get("source_table") or "pollination_request",
                "entity_id": str(p.get("id") or ""),
                "entity_reference": f"{_clean_str(p.get('farm_name') or p.get('crop_type'))} ({p.get('acres', 0)} acres)",
                "user_email": _clean_str(p.get("email")),
                "user_name": _clean_str(p.get("full_name")),
                "created_at": _clean_str(p.get("created_at")) or _now_iso(),
                "metadata": {"crop_type": p.get("crop_type"), "synthesized": True},
            }
        )

    for o in orders[:25]:
        _add_synth(
            {
                "id": f"synth-order-{o.get('id')}",
                "activity_type": "payment",
                "action": "created",
                "entity_type": "order",
                "entity_id": str(o.get("id") or ""),
                "entity_reference": _clean_str(o.get("order_number") or o.get("id")),
                "user_email": _clean_str(o.get("customer_email") or o.get("email")),
                "user_name": _clean_str(o.get("customer_name") or o.get("customer_email")),
                "created_at": _clean_str(o.get("created_at")) or _now_iso(),
                "metadata": {"status": o.get("status"), "synthesized": True},
            }
        )

    for a in apps[:25]:
        _add_synth(
            {
                "id": f"synth-app-{a.get('id')}",
                "activity_type": "careers",
                "action": "created",
                "entity_type": "job_application",
                "entity_id": str(a.get("id") or ""),
                "entity_reference": _clean_str(a.get("job_title")),
                "user_email": _clean_str(a.get("email")),
                "user_name": _clean_str(a.get("full_name")),
                "created_at": _clean_str(a.get("created_at")) or _now_iso(),
                "metadata": {"status": a.get("status"), "synthesized": True},
            }
        )

    return _sort_newest_first(synthesized)


def _compute_activity_stats(logs: List[Dict[str, Any]], days: int = 30) -> Dict[str, Any]:
    filtered = _filter_by_days(logs, days)
    by_type: Dict[str, int] = {}
    by_action: Dict[str, int] = {}
    for item in filtered:
        t = _clean_str(item.get("activity_type")) or "other"
        a = _clean_str(item.get("action")) or "event"
        by_type[t] = by_type.get(t, 0) + 1
        by_action[a] = by_action.get(a, 0) + 1
    return {
        "total_activities": len(filtered),
        "by_type": by_type,
        "by_action": by_action,
        "period_days": days,
    }


async def _compute_aggregated_stats() -> Dict[str, Any]:
    """Computes real aggregated metrics across ALL tables and configured Supabase projects."""
    (
        subs,
        contacts,
        pollination,
        applications,
        orders,
        products,
        beeyield_snapshot,
    ) = await asyncio.gather(
        _fetch_merged_table("newsletter_subscribers", dedupe_keys=("email", "id")),
        _get_merged_contacts(),
        _get_merged_pollination(),
        _get_merged_applications(),
        _fetch_merged_table("orders", dedupe_keys=("id", "order_number")),
        _get_merged_products(),
        fetch_beeyield_admin_snapshot(),
    )

    pending_orders = sum(
        1
        for o in orders
        if _clean_str(o.get("status") or "pending").lower() in ("pending", "processing")
    )
    total_revenue_kes = round(
        sum(
            float(_number_or_none(o.get("total_kes")) or _number_or_none(o.get("total_amount")) or _number_or_none(o.get("total")) or 0)
            for o in orders
            if _clean_str(o.get("status")).lower() not in ("cancelled", "canceled", "refunded", "failed")
        ),
        2,
    )
    pollination_acres = round(sum(float(_number_or_none(p.get("acres")) or 0) for p in pollination), 2)

    by_stats = beeyield_snapshot.get("stats") if isinstance(beeyield_snapshot, dict) else {}
    by_stats = by_stats if isinstance(by_stats, dict) else {}

    category_counts: Dict[str, int] = {"honey": 0, "learn": 0, "sensors": 0}
    for prod in products:
        cat = _clean_str(prod.get("category")).lower()
        if "sensor" in cat or "iot" in cat or "hardware" in cat:
            category_counts["sensors"] += 1
        elif "learn" in cat or "course" in cat or "book" in cat or "guide" in cat:
            category_counts["learn"] += 1
        else:
            category_counts["honey"] += 1

    return {
        "total_subscribers": len(subs),
        "total_contacts": len(contacts),
        "total_pollination_requests": len(pollination),
        "total_applications": len(applications),
        "total_orders": len(orders),
        "pending_orders": pending_orders,
        "total_revenue_kes": total_revenue_kes,
        "total_products": len(products),
        "total_users": int(by_stats.get("total_users", 0)),
        "total_farmers": int(by_stats.get("total_farmers", 0)),
        "total_apiaries": int(by_stats.get("total_apiaries", 0)),
        "total_hives": int(by_stats.get("total_hives", 0)),
        "total_harvests": int(by_stats.get("total_harvests", 0)),
        "total_batches": int(by_stats.get("total_batches", 0)),
        "total_honey_kg": float(by_stats.get("total_honey_kg", 0.0)),
        "total_acres": round(float(by_stats.get("total_acres", 0.0)) + pollination_acres, 2),
        "category_counts": category_counts,
        "configured_projects": [label for label, _, _ in _all_supabase_projects()],
        "synced_at": _now_iso(),
    }


# =============================================================================
# PUBLIC INTAKE HANDLERS
# =============================================================================


async def _parse_career_application_request(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    cors = _admin_cors(request)
    content_type = (request.headers.get("content-type") or "").lower()
    if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
        try:
            form = await request.form()
        except Exception:
            return None, JSONResponse(status_code=400, content={"detail": "Invalid multipart form body."}, headers=cors)
        data: Dict[str, Any] = {}
        for key, value in form.multi_items():
            if hasattr(value, "filename") and hasattr(value, "read"):
                raw_bytes = await value.read()
                if len(raw_bytes) > MAX_RESUME_BYTES:
                    return None, JSONResponse(
                        status_code=422,
                        content={"detail": "Resume file must be 5 MB or smaller."},
                        headers=cors,
                    )
                data["resume_filename"] = getattr(value, "filename", None) or "resume.pdf"
                data["resume_content_type"] = getattr(value, "content_type", None) or "application/pdf"
                data["resume_size_bytes"] = len(raw_bytes)
            else:
                data[key] = str(value)
        return data, None

    try:
        raw = await request.json()
        if not isinstance(raw, dict):
            return None, JSONResponse(status_code=400, content={"detail": "Request body must be a JSON object."}, headers=cors)
        return raw, None
    except Exception:
        return None, JSONResponse(status_code=400, content={"detail": "Invalid JSON request body."}, headers=cors)


# =============================================================================
# ROUTE REGISTRATION
# =============================================================================


def register_admin_sync_routes(app: FastAPI) -> None:
    """
    Mounts unified multi-project Admin Dashboard endpoints (strict 404 concealment)
    and public intake endpoints on the FastAPI app.

    Admin routes are promoted ahead of legacy `api_router` routes so that even
    when the backend monolith router is loaded, every admin table syncs across
    all configured Supabase projects and enforces 404 concealment.
    Does NOT re-register routes owned by `api/_admin_beeyield.py`.
    """
    admin_routes_start = len(app.router.routes)

    # -------------------------------------------------------------------------
    # 1. ADMIN NEWSLETTER
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/newsletter")
    @app.get("/api/v1/admin/newsletter/")
    async def admin_sync_get_newsletter(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _fetch_merged_table("newsletter_subscribers", dedupe_keys=("email", "id"))
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/newsletter/{item_id}")
    @app.delete("/api/v1/admin/newsletter/{item_id}/")
    async def admin_sync_delete_newsletter(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(["newsletter_subscribers"], item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 2. ADMIN CONTACT (merges contact_submissions + contact_messages)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/contact")
    @app.get("/api/v1/admin/contact/")
    async def admin_sync_get_contact(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_contacts()
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.put("/api/v1/admin/contact/{item_id}/status")
    @app.patch("/api/v1/admin/contact/{item_id}/status")
    async def admin_sync_update_contact_status(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_val = _clean_str(body.get("status"))
        if not status_val:
            return JSONResponse(status_code=422, content={"detail": "status is required"}, headers=_admin_cors(request))
        status_code, payload = await _update_across_projects(
            ["contact_submissions", "contact_messages"], item_id, {"status": status_val}
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/contact/{item_id}")
    @app.delete("/api/v1/admin/contact/{item_id}/")
    async def admin_sync_delete_contact(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(
            ["contact_submissions", "contact_messages"], item_id
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # Admin-only Contact Messages alias routes
    @app.get("/api/v1/contact/messages")
    @app.get("/api/v1/contact/messages/")
    async def admin_sync_get_contact_messages(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_contacts()
        status_filter = _clean_str(request.query_params.get("status")).lower()
        if status_filter:
            rows = [r for r in rows if _clean_str(r.get("status")).lower() == status_filter]
        limit = _query_int(request, "limit", default=200, minimum=1, maximum=1000)
        return JSONResponse(content=rows[:limit], headers=_admin_cors(request))

    @app.patch("/api/v1/contact/messages/{message_id}/status")
    @app.put("/api/v1/contact/messages/{message_id}/status")
    async def admin_sync_patch_contact_message_status(message_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_val = _clean_str(body.get("status"))
        if not status_val:
            return JSONResponse(status_code=422, content={"detail": "status is required"}, headers=_admin_cors(request))
        status_code, _ = await _update_across_projects(
            ["contact_messages", "contact_submissions"], message_id, {"status": status_val}
        )
        if status_code >= 400:
            return JSONResponse(status_code=status_code, content={"detail": "Failed to update message status"}, headers=_admin_cors(request))
        return JSONResponse(
            content={"status": "success", "message": f"Message status updated to {status_val}"},
            headers=_admin_cors(request),
        )

    # -------------------------------------------------------------------------
    # 3. ADMIN POLLINATION (merges pollination_requests + pollination_contracts)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/pollination")
    @app.get("/api/v1/admin/pollination/")
    async def admin_sync_get_pollination(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_pollination()
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.put("/api/v1/admin/pollination/{item_id}/status")
    @app.patch("/api/v1/admin/pollination/{item_id}/status")
    async def admin_sync_update_pollination_status(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_val = _clean_str(body.get("status"))
        if not status_val:
            return JSONResponse(status_code=422, content={"detail": "status is required"}, headers=_admin_cors(request))
        status_code, payload = await _update_across_projects(
            ["pollination_requests", "pollination_contracts"], item_id, {"status": status_val}
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/pollination/{item_id}")
    @app.delete("/api/v1/admin/pollination/{item_id}/")
    async def admin_sync_delete_pollination(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(
            ["pollination_requests", "pollination_contracts"], item_id
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 4. ADMIN ORDERS
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/orders")
    @app.get("/api/v1/admin/orders/")
    async def admin_sync_get_orders(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _fetch_merged_table("orders", dedupe_keys=("id", "order_number"))
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.put("/api/v1/admin/orders/{item_id}/status")
    @app.patch("/api/v1/admin/orders/{item_id}/status")
    async def admin_sync_update_order_status(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_val = _clean_str(body.get("status"))
        if not status_val:
            return JSONResponse(status_code=422, content={"detail": "status is required"}, headers=_admin_cors(request))
        status_code, payload = await _update_across_projects(["orders"], item_id, {"status": status_val})
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/orders/{item_id}")
    @app.delete("/api/v1/admin/orders/{item_id}/")
    async def admin_sync_delete_order(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(["orders"], item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 5. ADMIN PRODUCTS
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/products")
    @app.get("/api/v1/admin/products/")
    async def admin_sync_get_products(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_products()
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.post("/api/v1/admin/products")
    @app.post("/api/v1/admin/products/")
    async def admin_sync_create_product(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        variants = body.pop("variants", None)
        status_code, created = await _create_in_primary_project("products", body)
        if status_code >= 400:
            return JSONResponse(status_code=status_code, content=created, headers=_admin_cors(request))

        created_variants: List[Dict[str, Any]] = []
        prod_id = created.get("id") if isinstance(created, dict) else None
        if prod_id and isinstance(variants, list):
            for v in variants:
                if isinstance(v, dict):
                    v_status, v_data = await _create_in_primary_project(
                        "product_variants", {**v, "product_id": prod_id}
                    )
                    if v_status < 400 and isinstance(v_data, dict):
                        created_variants.append(v_data)
        if isinstance(created, dict):
            created["variants"] = created_variants
        return JSONResponse(content=created, headers=_admin_cors(request))

    @app.put("/api/v1/admin/products/{item_id}")
    @app.patch("/api/v1/admin/products/{item_id}")
    async def admin_sync_update_product(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        variants = body.pop("variants", None)
        clean_body = {k: v for k, v in body.items() if k not in {"id", "created_at", "product_variants"}}
        status_code, updated = await _update_across_projects(["products"], item_id, clean_body)
        if status_code >= 400:
            return JSONResponse(status_code=status_code, content=updated, headers=_admin_cors(request))

        if isinstance(variants, list):
            await _delete_across_projects(["product_variants"], item_id, match_col="product_id")
            created_variants: List[Dict[str, Any]] = []
            for v in variants:
                if isinstance(v, dict):
                    v_status, v_data = await _create_in_primary_project(
                        "product_variants", {**v, "product_id": item_id}
                    )
                    if v_status < 400 and isinstance(v_data, dict):
                        created_variants.append(v_data)
            if isinstance(updated, dict):
                updated["variants"] = created_variants
        return JSONResponse(content=updated, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/products/{item_id}")
    @app.delete("/api/v1/admin/products/{item_id}/")
    async def admin_sync_delete_product(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, _ = await _update_across_projects(["products"], item_id, {"is_active": False})
        if status_code >= 400:
            status_code, payload = await _delete_across_projects(["products"], item_id)
            return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))
        return JSONResponse(content={"success": True, "id": item_id}, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 6. ADMIN STOCK MOVEMENTS
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/stock-movements")
    @app.get("/api/v1/admin/stock-movements/")
    async def admin_sync_get_stock_movements(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _fetch_merged_table("stock_movements", dedupe_keys=("id",))
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.post("/api/v1/admin/stock-movements")
    @app.post("/api/v1/admin/stock-movements/")
    async def admin_sync_create_stock_movement(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_in_primary_project("stock_movements", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 7. ADMIN PAYMENTS (merges payment_transactions + paid orders)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/payments")
    @app.get("/api/v1/admin/payments/")
    async def admin_sync_get_payments(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_payments()
        days = _query_int(request, "days", default=365, minimum=1, maximum=3650)
        rows = _filter_by_days(rows, days)
        status_filter = _clean_str(request.query_params.get("status")).lower()
        if status_filter:
            rows = [r for r in rows if _clean_str(r.get("status")).lower() == status_filter]
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.get("/api/v1/admin/payments/stats")
    @app.get("/api/v1/admin/payments/stats/")
    async def admin_sync_get_payment_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        rows = await _get_merged_payments()
        return JSONResponse(content=_compute_payment_stats(rows, days=days), headers=_admin_cors(request))

    @app.post("/api/v1/admin/payments")
    @app.post("/api/v1/admin/payments/")
    async def admin_sync_create_payment(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_in_primary_project("payment_transactions", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 8. ADMIN INVOICES (merges invoices + invoice_registry + orders)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/invoices")
    @app.get("/api/v1/admin/invoices/")
    async def admin_sync_get_invoices(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_invoices()
        status_filter = _clean_str(request.query_params.get("status")).lower()
        if status_filter:
            rows = [r for r in rows if _clean_str(r.get("status")).lower() == status_filter]
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.get("/api/v1/admin/invoices/stats")
    @app.get("/api/v1/admin/invoices/stats/")
    async def admin_sync_get_invoice_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        rows = await _get_merged_invoices()
        return JSONResponse(content=_compute_invoice_stats(rows, days=days), headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 9. ADMIN ACTIVITY LOGS (merges activity_logs + synthesized events if sparse)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/activity-logs")
    @app.get("/api/v1/admin/activity-logs/")
    async def admin_sync_get_activity_logs(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        limit = _query_int(request, "limit", default=200, minimum=1, maximum=1000)
        activity_type = _clean_str(request.query_params.get("activity_type")).lower()

        rows = _filter_by_days(await _get_merged_activity_logs(), days)
        if activity_type and activity_type != "all":
            rows = [r for r in rows if _clean_str(r.get("activity_type")).lower() == activity_type]
        return JSONResponse(content=rows[:limit], headers=_admin_cors(request))

    @app.get("/api/v1/admin/activity-logs/stats")
    @app.get("/api/v1/admin/activity-logs/stats/")
    async def admin_sync_get_activity_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        rows = await _get_merged_activity_logs()
        return JSONResponse(content=_compute_activity_stats(rows, days=days), headers=_admin_cors(request))

    @app.post("/api/v1/admin/activity-logs")
    @app.post("/api/v1/admin/activity-logs/")
    async def admin_sync_create_activity_log(request: Request):
        admin_user, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        if admin_user:
            body.setdefault("user_id", admin_user.get("id"))
            body.setdefault("user_email", admin_user.get("email"))
        status_code, payload = await _create_in_primary_project("activity_logs", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 10. ADMIN TRACING HISTORY (merges tracing_history + trace_logs)
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/history")
    @app.get("/api/v1/admin/history/")
    async def admin_sync_get_history(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        limit = _query_int(request, "limit", default=200, minimum=1, maximum=1000)
        batch_code = _clean_str(request.query_params.get("batch_code")).lower()
        trace_source = _clean_str(request.query_params.get("trace_source")).lower()

        rows = _filter_by_days(await _get_merged_history(), days)
        if batch_code:
            rows = [r for r in rows if batch_code in _clean_str(r.get("batch_code")).lower()]
        if trace_source:
            rows = [r for r in rows if _clean_str(r.get("trace_source")).lower() == trace_source]
        return JSONResponse(content=rows[:limit], headers=_admin_cors(request))

    @app.get("/api/v1/admin/history/stats")
    @app.get("/api/v1/admin/history/stats/")
    @app.get("/api/v1/admin/tracing-history/stats")
    async def admin_sync_get_history_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        rows = await _get_merged_history()
        return JSONResponse(content=_compute_history_stats(rows, days=days), headers=_admin_cors(request))

    @app.post("/api/v1/admin/history")
    @app.post("/api/v1/admin/history/")
    async def admin_sync_create_history(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_in_primary_project("tracing_history", body)
        if status_code >= 400:
            status_code, payload = await _create_in_primary_project("trace_logs", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 11. ADMIN DOCUMENTS
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/documents")
    @app.get("/api/v1/admin/documents/")
    async def admin_sync_get_documents(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_documents()
        doc_type = _clean_str(request.query_params.get("document_type")).lower()
        file_format = _clean_str(request.query_params.get("file_format")).lower()
        category = _clean_str(request.query_params.get("category")).lower()
        if doc_type:
            rows = [r for r in rows if _clean_str(r.get("document_type")).lower() == doc_type]
        if file_format:
            rows = [r for r in rows if _clean_str(r.get("file_format")).lower() == file_format]
        if category:
            rows = [r for r in rows if _clean_str(r.get("category")).lower() == category]
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.get("/api/v1/admin/documents/stats")
    @app.get("/api/v1/admin/documents/stats/")
    async def admin_sync_get_document_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=30, minimum=1, maximum=365)
        rows = await _get_merged_documents()
        return JSONResponse(content=_compute_document_stats(rows, days=days), headers=_admin_cors(request))

    @app.post("/api/v1/admin/documents")
    @app.post("/api/v1/admin/documents/")
    async def admin_sync_create_document(request: Request):
        admin_user, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        if admin_user:
            body.setdefault("generated_by_user_id", admin_user.get("id"))
        status_code, payload = await _create_in_primary_project("generated_documents", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 12. ADMIN RECRUITMENT — JOBS & APPLICATIONS
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/jobs")
    @app.get("/api/v1/admin/jobs/")
    async def admin_sync_get_jobs(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _fetch_merged_table("jobs", dedupe_keys=("id",))
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.post("/api/v1/admin/jobs")
    @app.post("/api/v1/admin/jobs/")
    async def admin_sync_create_job(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_in_primary_project("jobs", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/jobs/{item_id}")
    @app.patch("/api/v1/admin/jobs/{item_id}")
    async def admin_sync_update_job(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        clean_body = {k: v for k, v in body.items() if k not in {"id", "created_at"}}
        status_code, payload = await _update_across_projects(["jobs"], item_id, clean_body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/jobs/{item_id}")
    @app.delete("/api/v1/admin/jobs/{item_id}/")
    async def admin_sync_delete_job(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(["jobs"], item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.get("/api/v1/admin/applications")
    @app.get("/api/v1/admin/applications/")
    async def admin_sync_get_applications(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        rows = await _get_merged_applications()
        return JSONResponse(content=rows, headers=_admin_cors(request))

    @app.put("/api/v1/admin/applications/{item_id}/status")
    @app.patch("/api/v1/admin/applications/{item_id}/status")
    async def admin_sync_update_application_status(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_val = _clean_str(body.get("status"))
        if not status_val:
            return JSONResponse(status_code=422, content={"detail": "status is required"}, headers=_admin_cors(request))
        status_code, payload = await _update_across_projects(
            ["job_applications", "contact_submissions"], item_id, {"status": status_val}
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/applications/{item_id}")
    @app.delete("/api/v1/admin/applications/{item_id}/")
    async def admin_sync_delete_application(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_across_projects(
            ["job_applications", "contact_submissions"], item_id
        )
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # -------------------------------------------------------------------------
    # 13. ADMIN STATS & EXTENDED DASHBOARD
    # -------------------------------------------------------------------------
    @app.get("/api/v1/admin/stats")
    @app.get("/api/v1/admin/stats/")
    async def admin_sync_get_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        stats = await _compute_aggregated_stats()
        return JSONResponse(content=stats, headers=_admin_cors(request))

    @app.get("/api/v1/admin/dashboard-extended")
    @app.get("/api/v1/admin/dashboard-extended/")
    async def admin_sync_get_dashboard_extended(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        days = _query_int(request, "days", default=7, minimum=1, maximum=365)
        logs, docs, traces, payments, invoices, stats = await asyncio.gather(
            _get_merged_activity_logs(),
            _get_merged_documents(),
            _get_merged_history(),
            _get_merged_payments(),
            _get_merged_invoices(),
            _compute_aggregated_stats(),
        )
        activity_stats = _compute_activity_stats(logs, days=days)
        doc_stats = _compute_document_stats(docs, days=days)
        trace_stats = _compute_history_stats(traces, days=days)
        payment_stats = _compute_payment_stats(payments, days=days)
        invoice_stats = _compute_invoice_stats(invoices, days=days)

        return JSONResponse(
            content={
                "period_days": days,
                "activities": activity_stats,
                "documents": doc_stats,
                "tracing": trace_stats,
                "payments": payment_stats,
                "accounts": {
                    "total_accounts": stats["total_users"],
                    "active_accounts": stats["total_users"],
                    "period_days": days,
                },
                "invoices": invoice_stats,
                "stats": stats,
                "summary": {
                    "total_traces_today": trace_stats["total_traces"],
                    "documents_generated": doc_stats["total_documents"],
                    "revenue_kes": payment_stats["successful_amount_kes"],
                    "new_accounts": stats["total_users"],
                    "total_subscribers": stats["total_subscribers"],
                    "total_contacts": stats["total_contacts"],
                    "total_pollination_requests": stats["total_pollination_requests"],
                    "total_applications": stats["total_applications"],
                },
            },
            headers=_admin_cors(request),
        )

    # Promote newly registered admin sync routes ahead of legacy `api_router`
    # routes so multi-project aggregation + strict 404 concealment always win.
    admin_routes_end = len(app.router.routes)
    newly_added_admin_routes = app.router.routes[admin_routes_start:admin_routes_end]
    del app.router.routes[admin_routes_start:admin_routes_end]
    app.router.routes[0:0] = newly_added_admin_routes

    # -------------------------------------------------------------------------
    # 14. PUBLIC INTAKE ENDPOINTS (rate-limited, strict validation, zero auth)
    # -------------------------------------------------------------------------
    @app.options("/api/v1/contact/newsletter")
    @app.options("/api/v1/contact/newsletter/")
    @app.options("/api/v1/contact/impact-report")
    @app.options("/api/v1/contact/impact-report/")
    @app.options("/api/v1/contact/submit")
    @app.options("/api/v1/contact/submit/")
    @app.options("/api/v1/contact/message")
    @app.options("/api/v1/contact/message/")
    @app.options("/api/v1/contact/pollination")
    @app.options("/api/v1/contact/pollination/")
    @app.options("/api/v1/careers/apply")
    @app.options("/api/v1/careers/apply/")
    async def public_intake_options(request: Request) -> Response:
        return Response(status_code=204, headers=_admin_cors(request))

    @app.post("/api/v1/contact/newsletter")
    @app.post("/api/v1/contact/newsletter/")
    async def public_intake_newsletter(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:newsletter:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body = await _parse_json_body(request)
        email = _valid_email(body.get("email"))
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)

        payload = _compact(
            {
                "email": email,
                "first_name": _optional_str(body, "first_name"),
                "source": _optional_str(body, "source") or "footer",
                "status": "active",
            }
        )
        status_code, data = await _write_public_record(
            "newsletter_subscribers",
            payload,
            on_conflict="email",
            prefer="resolution=merge-duplicates,return=representation",
        )
        if status_code >= 400:
            logger.warning("Newsletter upsert failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to save newsletter subscription."}, headers=cors)

        await _log_activity_best_effort(
            "newsletter",
            "created",
            "newsletter_subscriber",
            entity_reference=email,
            user_email=email,
            user_name=payload.get("first_name"),
            metadata={"source": payload.get("source")},
        )
        return JSONResponse(
            content={
                "status": "success",
                "message": "Welcome to BeeYield! You're now subscribed to our newsletter.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )

    @app.post("/api/v1/contact/impact-report")
    @app.post("/api/v1/contact/impact-report/")
    async def public_intake_impact_report(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:impact_report:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body = await _parse_json_body(request)
        email = _valid_email(body.get("email"))
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)

        report_type = _clean_str(body.get("report_type") or "impact").lower()
        is_esg = report_type == "esg"
        source = "esg_report" if is_esg else "impact_report"
        report_label = "2026 ESG Report" if is_esg else "2026 Impact Report"

        payload = _compact(
            {
                "email": email,
                "first_name": _optional_str(body, "first_name"),
                "source": source,
                "status": "active",
            }
        )
        status_code, data = await _write_public_record(
            "newsletter_subscribers",
            payload,
            on_conflict="email",
            prefer="resolution=merge-duplicates,return=representation",
        )
        if status_code >= 400:
            logger.warning("Impact report subscribe failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to save report request."}, headers=cors)

        await _log_activity_best_effort(
            "document",
            "downloaded",
            source,
            entity_reference=report_label,
            user_email=email,
            user_name=payload.get("first_name"),
            metadata={"report_type": report_type},
        )
        return JSONResponse(
            content={
                "status": "success",
                "subscribed": True,
                "email_sent": False,
                "message": f"You're subscribed to our newsletter! Your {report_label} PDF is downloading now.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )

    @app.post("/api/v1/contact/submit")
    @app.post("/api/v1/contact/submit/")
    async def public_intake_contact_submit(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:contact_submit:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body = await _parse_json_body(request)
        email = _valid_email(body.get("email"))
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)

        first_name = _clean_str(body.get("first_name"))
        last_name = _clean_str(body.get("last_name"))
        full_name = _clean_str(body.get("name") or body.get("full_name")) or f"{first_name} {last_name}".strip()
        if not full_name:
            return JSONResponse(status_code=422, content={"detail": "Name is required."}, headers=cors)
        if not first_name:
            parts = full_name.split()
            first_name = parts[0]
            last_name = " ".join(parts[1:]) if len(parts) > 1 else ""

        inquiry_type = _clean_str(body.get("inquiry_type")) or "general"
        topic = _clean_str(body.get("topic") or body.get("subject"))
        if not topic:
            return JSONResponse(status_code=422, content={"detail": "topic is required."}, headers=cors)

        subject = _clean_str(body.get("subject")) or f"{inquiry_type.upper()}: {topic}"
        payload = _compact(
            {
                "first_name": first_name,
                "last_name": last_name or None,
                "name": full_name,
                "email": email,
                "phone": _optional_str(body, "phone"),
                "city": _optional_str(body, "city"),
                "state": _optional_str(body, "state"),
                "country": _optional_str(body, "country"),
                "inquiry_type": inquiry_type,
                "topic": topic,
                "subject": subject,
                "message": _optional_str(body, "message"),
                "company": _optional_str(body, "company"),
                "farm_name": _optional_str(body, "farm_name"),
                "apiary_name": _optional_str(body, "apiary_name"),
                "crop_type": _optional_str(body, "crop_type"),
                "acres": _number_or_none(body.get("acres")),
                "hive_count": _int_or_none(body.get("hive_count")),
                "experience_years": _optional_str(body, "experience_years"),
                "form_specific_data": body.get("form_specific_data") if isinstance(body.get("form_specific_data"), dict) else None,
                "status": "new",
            }
        )

        status_code, data = await _write_public_record("contact_submissions", payload)
        if status_code >= 400:
            logger.warning("Contact submit failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to save contact submission."}, headers=cors)

        saved_id = str(data[0].get("id")) if isinstance(data, list) and data and isinstance(data[0], dict) else None
        await _log_activity_best_effort(
            "contact",
            "created",
            "contact_submission",
            entity_id=saved_id,
            entity_reference=subject,
            user_email=email,
            user_name=full_name,
            metadata={"inquiry_type": inquiry_type},
        )
        return JSONResponse(
            content={
                "status": "success",
                "message": "Thank you for contacting us! We've received your inquiry and will get back to you shortly.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )

    @app.post("/api/v1/contact/message")
    @app.post("/api/v1/contact/message/")
    async def public_intake_contact_message(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:contact_message:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body = await _parse_json_body(request)
        full_name = _clean_str(body.get("full_name") or body.get("name"))
        email = _valid_email(body.get("email"))
        message = _clean_str(body.get("message"))
        if not full_name:
            return JSONResponse(status_code=422, content={"detail": "full_name is required."}, headers=cors)
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)
        if not message:
            return JSONResponse(status_code=422, content={"detail": "message is required."}, headers=cors)

        subject = _optional_str(body, "subject") or "Quick Contact Message"
        msg_payload = _compact(
            {
                "full_name": full_name,
                "email": email,
                "subject": subject,
                "message": message,
                "status": "new",
            }
        )
        status_code, data = await _write_public_record("contact_messages", msg_payload)
        saved_table = "contact_messages"
        if status_code >= 400:
            parts = full_name.split()
            mirror_payload = _compact(
                {
                    "first_name": parts[0],
                    "last_name": " ".join(parts[1:]) if len(parts) > 1 else None,
                    "name": full_name,
                    "email": email,
                    "inquiry_type": "general",
                    "topic": subject,
                    "subject": subject,
                    "message": message,
                    "status": "new",
                }
            )
            status_code, data = await _write_public_record("contact_submissions", mirror_payload)
            saved_table = "contact_submissions"

        if status_code >= 400:
            logger.warning("Contact message failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to send contact message."}, headers=cors)

        saved_id = str(data[0].get("id")) if isinstance(data, list) and data and isinstance(data[0], dict) else None
        await _log_activity_best_effort(
            "contact",
            "created",
            saved_table,
            entity_id=saved_id,
            entity_reference=subject,
            user_email=email,
            user_name=full_name,
        )
        return JSONResponse(
            content={
                "status": "success",
                "message": "Message sent! We will get back to you shortly.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )

    @app.post("/api/v1/contact/pollination")
    @app.post("/api/v1/contact/pollination/")
    async def public_intake_pollination(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:pollination:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body = await _parse_json_body(request)
        full_name = _clean_str(body.get("full_name") or body.get("name"))
        email = _valid_email(body.get("email"))
        phone = _clean_str(body.get("phone"))
        farm_name = _clean_str(body.get("farm_name"))
        farm_location = _clean_str(body.get("farm_location") or body.get("location"))
        crop_type = _clean_str(body.get("crop_type") or body.get("crop"))
        acres = _number_or_none(body.get("acres") or body.get("farm_size") or body.get("acreage"))
        preferred_start_date = _clean_str(body.get("preferred_start_date") or body.get("contract_start_date"))

        if not full_name:
            return JSONResponse(status_code=422, content={"detail": "full_name is required."}, headers=cors)
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)
        if not crop_type:
            return JSONResponse(status_code=422, content={"detail": "crop_type is required."}, headers=cors)
        if acres is None or acres <= 0:
            return JSONResponse(status_code=422, content={"detail": "acres must be a positive number."}, headers=cors)

        payload = _compact(
            {
                "full_name": full_name,
                "email": email,
                "phone": phone or None,
                "farm_name": farm_name or None,
                "farm_location": farm_location or None,
                "crop_type": crop_type,
                "acres": acres,
                "preferred_start_date": preferred_start_date or None,
                "additional_info": _optional_str(body, "additional_info") or _optional_str(body, "notes"),
                "status": "pending",
            }
        )
        status_code, data = await _write_public_record("pollination_requests", payload)
        if status_code >= 400:
            logger.warning("Pollination request failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to save pollination request."}, headers=cors)

        saved_id = str(data[0].get("id")) if isinstance(data, list) and data and isinstance(data[0], dict) else None
        await _log_activity_best_effort(
            "pollination",
            "created",
            "pollination_request",
            entity_id=saved_id,
            entity_reference=f"{farm_name or crop_type} ({acres} acres)",
            user_email=email,
            user_name=full_name,
            metadata={"crop_type": crop_type, "acres": acres},
        )
        return JSONResponse(
            content={
                "status": "success",
                "message": "Thank you for your interest in our pollination services! We've received your request and will contact you shortly.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )

    @app.post("/api/v1/careers/apply")
    @app.post("/api/v1/careers/apply/")
    async def public_intake_careers_apply(request: Request):
        cors = _admin_cors(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"public:careers_apply:{ip}", max_requests=20, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Too many requests. Please try again later."}, headers=cors)

        body, parse_err = await _parse_career_application_request(request)
        if parse_err is not None or body is None:
            return parse_err

        full_name = _clean_str(body.get("full_name") or body.get("name"))
        if not full_name:
            first = _clean_str(body.get("first_name"))
            last = _clean_str(body.get("last_name"))
            full_name = f"{first} {last}".strip()
        email = _valid_email(body.get("email"))
        if not full_name:
            return JSONResponse(status_code=422, content={"detail": "full_name is required."}, headers=cors)
        if not email:
            return JSONResponse(status_code=422, content={"detail": "A valid email address is required."}, headers=cors)

        phone = _optional_str(body, "phone") or "N/A"
        job_id = _optional_str(body, "job_id")
        job_title = _optional_str(body, "job_title") or _optional_str(body, "role") or "General Application"
        linkedin_url = _optional_str(body, "linkedin_url") or _optional_str(body, "linkedin")
        cover_letter = _optional_str(body, "cover_letter") or _optional_str(body, "message")
        resume_filename = _optional_str(body, "resume_filename")
        resume_content_type = _optional_str(body, "resume_content_type")
        resume_size_bytes = _int_or_none(body.get("resume_size_bytes"))

        app_payload = _compact(
            {
                "job_id": job_id,
                "job_title": job_title,
                "full_name": full_name,
                "email": email,
                "phone": phone,
                "linkedin_url": linkedin_url,
                "cover_letter": cover_letter,
                "resume_filename": resume_filename,
                "resume_content_type": resume_content_type,
                "resume_size_bytes": resume_size_bytes,
                "status": "applied",
            }
        )
        status_code, data = await _write_public_record("job_applications", app_payload)
        saved_table = "job_applications"

        if status_code >= 400:
            parts = full_name.split()
            msg_lines = [f"Role: {job_title}"]
            if job_id:
                msg_lines.append(f"Job ID: {job_id}")
            if linkedin_url:
                msg_lines.append(f"LinkedIn: {linkedin_url}")
            if resume_filename:
                msg_lines.append(f"Resume: {resume_filename}")
            if cover_letter:
                msg_lines.append(cover_letter)

            fallback_payload = _compact(
                {
                    "first_name": parts[0],
                    "last_name": " ".join(parts[1:]) if len(parts) > 1 else "Applicant",
                    "name": full_name,
                    "email": email,
                    "phone": phone,
                    "inquiry_type": "careers",
                    "topic": f"Career Application — {job_title}",
                    "subject": f"CAREERS: {job_title}",
                    "message": "\n".join(msg_lines),
                    "form_specific_data": _compact(
                        {
                            "source": "careers_page",
                            "job_id": job_id,
                            "job_title": job_title,
                            "linkedin_url": linkedin_url,
                            "resume_filename": resume_filename,
                            "resume_content_type": resume_content_type,
                            "resume_size_bytes": resume_size_bytes,
                        }
                    ),
                    "status": "new",
                }
            )
            status_code, data = await _write_public_record("contact_submissions", fallback_payload)
            saved_table = "contact_submissions"

        if status_code >= 400:
            logger.warning("Career application failed (%s): %s", status_code, data)
            return JSONResponse(status_code=500, content={"detail": "Failed to submit job application."}, headers=cors)

        saved_id = str(data[0].get("id")) if isinstance(data, list) and data and isinstance(data[0], dict) else None
        await _log_activity_best_effort(
            "careers",
            "created",
            saved_table,
            entity_id=saved_id,
            entity_reference=job_title,
            user_email=email,
            user_name=full_name,
            metadata={"job_id": job_id, "resume_filename": resume_filename},
        )
        return JSONResponse(
            content={
                "status": "success",
                "table": saved_table,
                "message": "Thank you for applying! Your application has been received by our hiring team.",
                "saved_at": _now_iso(),
            },
            headers=cors,
        )
