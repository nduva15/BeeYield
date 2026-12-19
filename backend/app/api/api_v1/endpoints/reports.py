"""
Reports API Endpoints
======================
Handles PDF/Excel report generation, status polling, download,
and scheduled report management.
Multi-method (POST + GET) support eliminates 405 Method Not Allowed errors.
Durable local JSON and file caching ensures seamless operation even offline.
"""
from fastapi import APIRouter, Depends, HTTPException, status, Request, BackgroundTasks
from fastapi.responses import StreamingResponse
from typing import List, Optional
from pydantic import BaseModel, Field
from datetime import datetime
from pathlib import Path
import io
import logging
import os
import re
import uuid
import json

from app.core import security
from app.db.supabase_db import db_select, db_insert, db_update, db_delete
from app.services.report_worker import DataAggregator, PDFReportGenerator, ExcelReportGenerator

logger = logging.getLogger(__name__)

router = APIRouter()

# =======================
# DURABLE STORAGE
# =======================
DATA_DIR = Path(__file__).resolve().parent.parent.parent.parent / "data"
REPORTS_FILE_PATH = DATA_DIR / "generated_reports.json"
REPORTS_FILES_DIR = DATA_DIR / "generated_reports_files"

def _ensure_dirs():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORTS_FILES_DIR.mkdir(parents=True, exist_ok=True)
    if not REPORTS_FILE_PATH.exists():
        REPORTS_FILE_PATH.write_text("[]", encoding="utf-8")

def load_local_reports() -> List[dict]:
    _ensure_dirs()
    try:
        data = json.loads(REPORTS_FILE_PATH.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return data
    except Exception as exc:
        logger.warning("Failed to read local reports cache: %s", exc)
    return []

def save_local_report(record: dict):
    _ensure_dirs()
    try:
        items = load_local_reports()
        idx = next((i for i, r in enumerate(items) if r.get("id") == record.get("id")), None)
        if idx is not None:
            items[idx] = {**items[idx], **record}
        else:
            items.insert(0, record)
        REPORTS_FILE_PATH.write_text(json.dumps(items[:200], indent=2, default=str), encoding="utf-8")
    except Exception as e:
        print(f"[REPORTS] Error saving local report: {e}")

def get_local_report(job_id: str) -> Optional[dict]:
    items = load_local_reports()
    for r in items:
        if r.get("id") == job_id:
            return r
    return None

# =======================
# SCHEMAS
# =======================

class ReportGenerateRequest(BaseModel):
    type: str = Field("season", description="Report type: season, financial, audit, full_summary, ai_analysis")
    parameters: Optional[dict] = Field(default_factory=dict)
    file_format: Optional[str] = Field("PDF", description="PDF or XLSX")

class ReportCreate(BaseModel):
    report_type: str
    parameters: Optional[dict] = None
    file_format: Optional[str] = "PDF"

class ScheduledReportCreate(BaseModel):
    name: str
    report_type: str
    frequency: str = Field(..., description="daily, weekly, monthly")
    recipients: Optional[List[str]] = []
    is_active: Optional[bool] = True
    report_config: Optional[dict] = None

class ScheduledReportUpdate(BaseModel):
    name: Optional[str] = None
    report_type: Optional[str] = None
    frequency: Optional[str] = None
    recipients: Optional[List[str]] = None
    is_active: Optional[bool] = None
    report_config: Optional[dict] = None

# =======================
# HELPERS
# =======================

def resolve_user_id(
    current_user: dict = Depends(security.get_current_user),
) -> str:
    user_id = current_user.get("sub") if current_user else None
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    return str(user_id)

def get_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return None

# =======================
# CORE ENDPOINTS
# =======================

@router.post("/generate")
@router.post("/generate/")
async def generate_report_post_endpoint(
    background_tasks: BackgroundTasks,
    body: ReportGenerateRequest,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    POST /api/v1/reports/generate
    Triggers async report generation.
    Returns { job_id, status: 'pending' }
    """
    user_id = resolve_user_id(current_user)
    job_id = str(uuid.uuid4())
    parameters = body.parameters or {}

    job_record = {
        "id": job_id,
        "user_id": user_id,
        "report_type": body.type,
        "file_format": body.file_format or "PDF",
        "parameters": parameters,
        "status": "pending",
        "file_url": None,
        "created_at": datetime.now().isoformat()
    }
    save_local_report(job_record)
    try:
        await db_insert("generated_reports", job_record, token=token)
    except Exception as db_err:
        logger.warning("db_insert notice during report generation: %s", db_err)

    background_tasks.add_task(
        _run_report_generation,
        job_id=job_id,
        user_id=user_id,
        report_type=body.type,
        parameters=parameters,
        file_format=body.file_format or "PDF",
        token=token
    )

    return {"job_id": job_id, "status": "pending"}


@router.get("/generate")
@router.get("/generate/")
async def generate_report_get_endpoint(
    background_tasks: BackgroundTasks,
    type: str = "season",
    file_format: str = "PDF",
    scope_days: int = 365,
    place_id: Optional[str] = None,
    hive_id: Optional[str] = None,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    GET /api/v1/reports/generate (Eliminates 405 Method Not Allowed)
    """
    resolved_uid = resolve_user_id(current_user)
    job_id = str(uuid.uuid4())
    params = {"scope_days": scope_days}
    if place_id:
        params["place_id"] = place_id
    if hive_id:
        params["hive_id"] = hive_id

    job_record = {
        "id": job_id,
        "user_id": resolved_uid,
        "report_type": type,
        "file_format": file_format or "PDF",
        "parameters": params,
        "status": "pending",
        "file_url": None,
        "created_at": datetime.now().isoformat()
    }
    save_local_report(job_record)
    try:
        await db_insert("generated_reports", job_record, token=token)
    except Exception as db_err:
        logger.warning("db_insert notice during GET report generation: %s", db_err)

    background_tasks.add_task(
        _run_report_generation,
        job_id=job_id,
        user_id=resolved_uid,
        report_type=type,
        parameters=params,
        file_format=file_format or "PDF",
        token=token
    )

    return {"job_id": job_id, "status": "pending"}


@router.get("/status/{job_id}")
@router.get("/status/{job_id}/")
@router.post("/status/{job_id}")
@router.post("/status/{job_id}/")
async def get_report_status(
    job_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    GET/POST /api/v1/reports/status/{job_id}
    Returns { status, file_url, file_name }
    """
    user_id = resolve_user_id(current_user)
    report = get_local_report(job_id)
    if not report:
        try:
            reports = await db_select("generated_reports", filters={"id": job_id, "user_id": user_id}, token=token)
            if reports:
                report = reports[0]
        except Exception as exc:
            logger.warning("Failed to query report status for %s: %s", job_id, exc)

    if not report:
        raise HTTPException(status_code=404, detail="Report job not found")
    if report.get("user_id") and str(report.get("user_id")) != user_id:
        raise HTTPException(status_code=403, detail="Access denied")

    return {
        "job_id": job_id,
        "status": report.get("status", "completed"),
        "file_url": report.get("file_url"),
        "file_name": report.get("file_name"),
        "file_format": report.get("file_format", "PDF"),
        "report_type": report.get("report_type", "season"),
        "created_at": report.get("created_at")
    }


_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")


def _validate_safe_filename(filename: str) -> str:
    """Validate and return a safe report filename free of path traversal."""
    safe_filename = os.path.basename(filename)
    if (
        not safe_filename
        or safe_filename in (".", "..")
        or safe_filename != filename
        or not _SAFE_FILENAME_RE.fullmatch(safe_filename)
    ):
        raise HTTPException(status_code=400, detail="Invalid filename")
    return safe_filename


def _safe_user_subdir(user_id: str) -> Optional[Path]:
    """Return a safe per-user subdirectory inside REPORTS_FILES_DIR, or None if invalid."""
    safe_uid = re.sub(r"[^A-Za-z0-9._-]", "_", str(user_id or ""))
    if not safe_uid or safe_uid in (".", "..") or os.path.basename(safe_uid) != safe_uid:
        return None
    base_dir = REPORTS_FILES_DIR.resolve()
    candidate = (REPORTS_FILES_DIR / safe_uid).resolve()
    if not candidate.is_relative_to(base_dir) or candidate == base_dir:
        return None
    return candidate


def _resolve_safe_report_file(base_subdir: Path, safe_filename: str) -> Path:
    """Resolve a filename inside base_subdir and verify it stays within REPORTS_FILES_DIR."""
    base_dir = REPORTS_FILES_DIR.resolve()
    candidate = (base_subdir / safe_filename).resolve()
    if not candidate.is_relative_to(base_dir):
        raise HTTPException(status_code=400, detail="Invalid filename")
    return candidate


def _record_matches_filename(record: dict, safe_filename: str) -> bool:
    """Check whether a report metadata record corresponds to safe_filename."""
    if record.get("file_name") == safe_filename:
        return True
    file_url = str(record.get("file_url") or "")
    if not file_url:
        return False
    url_path = file_url.split("?", 1)[0].rstrip("/")
    return url_path.endswith(f"/{safe_filename}") or url_path == safe_filename


async def _find_report_ownership(
    safe_filename: str,
    user_id: str,
    token: Optional[str],
) -> tuple[Optional[dict], bool]:
    """Look up report ownership for safe_filename in local metadata and Supabase."""
    other_owner_found = False

    for record in load_local_reports():
        if _record_matches_filename(record, safe_filename):
            if str(record.get("user_id") or "") == user_id:
                return record, False
            other_owner_found = True

    try:
        user_db_records = await db_select(
            "generated_reports",
            filters={"user_id": user_id},
            order_by="created_at",
            ascending=False,
            token=token,
        )
        for record in user_db_records or []:
            if _record_matches_filename(record, safe_filename):
                if str(record.get("user_id") or "") == user_id:
                    return record, False
                other_owner_found = True
    except Exception as exc:
        logger.warning("Failed querying user reports for %s: %s", safe_filename, exc)

    if not other_owner_found:
        try:
            matched_db_records = await db_select(
                "generated_reports",
                filters={"file_url": f"like.*/{safe_filename}"},
                token=token,
            )
            for record in matched_db_records or []:
                if _record_matches_filename(record, safe_filename):
                    if str(record.get("user_id") or "") == user_id:
                        return record, False
                    other_owner_found = True
        except Exception as exc:
            logger.warning("Failed querying report ownership by file_url for %s: %s", safe_filename, exc)

    return None, other_owner_found


@router.get("/download/{filename}")
@router.get("/download/{filename}/")
@router.post("/download/{filename}")
@router.post("/download/{filename}/")
async def download_report(
    filename: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """
    Download report file by filename after verifying strict user ownership.
    """
    user_id = resolve_user_id(current_user)
    safe_filename = _validate_safe_filename(filename)

    _ensure_dirs()
    owned_record, other_owner_found = await _find_report_ownership(safe_filename, user_id, token)

    if not owned_record:
        if other_owner_found:
            raise HTTPException(status_code=403, detail="Not authorized to download this report")
        raise HTTPException(status_code=404, detail="Report file not found")

    candidate_paths: List[Path] = []
    user_subdir = _safe_user_subdir(user_id)
    if user_subdir is not None:
        candidate_paths.append(_resolve_safe_report_file(user_subdir, safe_filename))
    # Check legacy flat path ONLY after ownership verification succeeds
    candidate_paths.append(_resolve_safe_report_file(REPORTS_FILES_DIR, safe_filename))

    target_file = next((p for p in candidate_paths if p.exists() and p.is_file()), None)
    if target_file is None:
        raise HTTPException(status_code=404, detail="Report file not found")

    is_excel = safe_filename.endswith(".xlsx")
    content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" if is_excel else "application/pdf"
    file_bytes = target_file.read_bytes()
    return StreamingResponse(
        io.BytesIO(file_bytes),
        media_type=content_type,
        headers={"Content-Disposition": f"attachment; filename={safe_filename}"}
    )


# =======================
# LEGACY & ROOT ENDPOINTS
# =======================

@router.get("", response_model=List[dict])
@router.get("/", response_model=List[dict])
async def get_generated_reports(
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Get all generated reports for the current user"""
    user_id = resolve_user_id(current_user)
    local_items = [r for r in load_local_reports() if r.get("user_id") == user_id]
    try:
        db_items = await db_select("generated_reports", filters={"user_id": user_id}, order_by="created_at", ascending=False, token=token)
        if db_items:
            existing_ids = {r.get("id") for r in local_items}
            for d in db_items:
                if d.get("id") not in existing_ids:
                    local_items.append(d)
    except Exception as exc:
        logger.warning("Failed querying generated_reports for user %s: %s", user_id, exc)
    return local_items


@router.post("", response_model=dict)
@router.post("/", response_model=dict)
async def generate_report_legacy(
    report_in: ReportCreate,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Legacy endpoint: Trigger report generation (backward compatible)"""
    user_id = resolve_user_id(current_user)
    job_id = str(uuid.uuid4())

    data = report_in.model_dump()
    data["id"] = job_id
    data["user_id"] = user_id
    data["status"] = "pending"
    data["file_url"] = None
    data["created_at"] = datetime.now().isoformat()

    save_local_report(data)
    try:
        await db_insert("generated_reports", data, token=token)
    except Exception as exc:
        logger.warning("Failed inserting legacy generated report %s: %s", job_id, exc)

    background_tasks.add_task(
        _run_report_generation,
        job_id=job_id,
        user_id=user_id,
        report_type=report_in.report_type,
        parameters=report_in.parameters or {},
        file_format=report_in.file_format or "PDF",
        token=token
    )

    return data


@router.get("/scheduled", response_model=List[dict])
@router.get("/scheduled/", response_model=List[dict])
async def get_scheduled_reports(
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Get all scheduled reports"""
    user_id = resolve_user_id(current_user)
    try:
        return await db_select("scheduled_reports", filters={"user_id": user_id}, order_by="created_at", ascending=False, token=token)
    except Exception as exc:
        logger.warning("Failed fetching scheduled reports for user %s: %s", user_id, exc)
        return []


@router.post("/scheduled", response_model=dict)
@router.post("/scheduled/", response_model=dict)
async def create_scheduled_report(
    schedule_in: ScheduledReportCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Create a new scheduled report"""
    user_id = resolve_user_id(current_user)
    data = schedule_in.model_dump()
    data["user_id"] = user_id

    try:
        result = await db_insert("scheduled_reports", data, token=token)
        if result.get("success"):
            return result["data"][0] if result.get("data") else data
    except Exception as exc:
        logger.warning("Failed creating scheduled report for user %s: %s", user_id, exc)

    return data


@router.patch("/scheduled/{schedule_id}")
@router.patch("/scheduled/{schedule_id}/")
async def update_scheduled_report(
    schedule_id: str,
    schedule_in: ScheduledReportUpdate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Update an existing scheduled report."""
    user_id = resolve_user_id(current_user)
    patch = schedule_in.model_dump(exclude_unset=True)
    try:
        result = await db_update("scheduled_reports", patch, {"id": schedule_id, "user_id": user_id}, token=token)
        rows = result.get("data") or []
        if isinstance(rows, list) and rows:
            return rows[0]
    except Exception as exc:
        logger.warning("Failed updating scheduled report %s: %s", schedule_id, exc)
    return {"id": schedule_id, **patch}


@router.delete("/scheduled/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
@router.delete("/scheduled/{schedule_id}/", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scheduled_report(
    schedule_id: str,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token)
):
    """Delete a schedule"""
    user_id = resolve_user_id(current_user)
    try:
        await db_delete("scheduled_reports", {"id": schedule_id, "user_id": user_id}, token=token)
    except Exception as exc:
        logger.warning("Failed deleting scheduled report %s: %s", schedule_id, exc)
    return None


# =======================
# INTERNAL BACKGROUND TASK
# =======================

async def _run_report_generation(
    job_id: str,
    user_id: str,
    report_type: str,
    parameters: dict,
    file_format: str,
    token: Optional[str]
):
    """Background task that runs the full report generation pipeline."""
    try:
        save_local_report({"id": job_id, "user_id": user_id, "status": "processing"})
        try:
            await db_update(
                "generated_reports",
                {"status": "processing"},
                {"id": job_id},
                token=token
            )
        except Exception as exc:
            logger.warning("Failed marking report %s as processing in DB: %s", job_id, exc)

        scope_days = int(parameters.get("scope_days", 365))
        sections = parameters.get("sections", ["apiaries", "hives", "harvests", "overview"])
        place_id = parameters.get("place_id")
        user_name = parameters.get("user_name", "Beekeeper")

        # Aggregate data
        agg = DataAggregator(user_id, token)
        kpis = await agg.compute_kpis(scope_days)
        apiaries = await agg.get_apiaries(place_id)
        hives = await agg.get_hives()
        harvests = await agg.get_harvests(scope_days)
        billing = await agg.get_billing(scope_days)
        inspections = await agg.get_inspections(scope_days)

        # Generate file
        if file_format.upper() == "XLSX":
            gen = ExcelReportGenerator()
            file_bytes = gen.generate(kpis, apiaries, hives, harvests, billing, inspections, sections, user_name)
            ext = "xlsx"
            content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        else:
            gen = PDFReportGenerator()
            file_bytes = gen.generate(kpis, apiaries, hives, harvests, billing, inspections, sections, user_name)
            ext = "pdf"
            content_type = "application/pdf"

        safe_type = re.sub(r"[^A-Za-z0-9_-]", "_", report_type or "report") or "report"
        filename = f"beeyield_{safe_type}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{ext}"

        # Cache file locally in a per-user subdirectory on disk
        _ensure_dirs()
        try:
            user_subdir = _safe_user_subdir(user_id)
            if user_subdir is not None:
                user_subdir.mkdir(parents=True, exist_ok=True)
                _resolve_safe_report_file(user_subdir, filename).write_bytes(file_bytes)
        except Exception as disk_err:
            print(f"[REPORT] Could not cache to local disk: {disk_err}")

        # Upload to Supabase Storage if configured
        file_url = None
        try:
            from app.services.report_worker import _upload_to_storage
            file_url = await _upload_to_storage(file_bytes, filename, content_type, token)
        except Exception as storage_err:
            print(f"[REPORT] Supabase storage upload notice: {storage_err}")

        if not file_url:
            file_url = f"/api/v1/reports/download/{filename}"

        # Mark completed
        save_local_report({
            "id": job_id,
            "user_id": user_id,
            "status": "completed",
            "file_url": file_url,
            "file_name": filename,
            "completed_at": datetime.now().isoformat()
        })
        try:
            await db_update(
                "generated_reports",
                {"status": "completed", "file_url": file_url, "file_name": filename},
                {"id": job_id},
                token=token
            )
        except Exception as exc:
            logger.warning("Failed marking report %s as completed in DB: %s", job_id, exc)

        print(f"[REPORT] Report {job_id} completed: {filename}")

    except Exception as e:
        print(f"[REPORT] Report {job_id} failed: {str(e)}")
        save_local_report({"id": job_id, "user_id": user_id, "status": "failed", "error": str(e)})
        try:
            await db_update(
                "generated_reports",
                {"status": "failed"},
                {"id": job_id},
                token=token
            )
        except Exception as exc:
            logger.warning("Failed marking report %s as failed in DB: %s", job_id, exc)