"""FastAPI microservice for FrameSense v2 comb analysis and overlay retrieval."""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import re
import tempfile
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterator, Optional, Tuple

from fastapi import APIRouter, FastAPI, File, Form, Header, HTTPException, Response, UploadFile
from fastapi.responses import JSONResponse

from app.vision.inference_engine import FrameSenseEngine, FrameSenseInferenceResult
from app.vision.optical_gate import OpticalTier
from app.vision.overlay_renderer import render_framesense_overlay

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES: int = 15 * 1024 * 1024  # 15 MB
_INSPECTION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}\Z")

router = APIRouter()
app = FastAPI(title="FrameSense v2 Vision Service")

_engine: Optional[FrameSenseEngine] = None


class _RefCountedLock:
    __slots__ = ("lock", "refs")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.refs = 0


_PATH_LOCKS_GUARD = threading.Lock()
_PATH_LOCKS: Dict[str, _RefCountedLock] = {}


@contextmanager
def _locked_path(path: Path) -> Iterator[None]:
    key = str(path.resolve())
    with _PATH_LOCKS_GUARD:
        entry = _PATH_LOCKS.get(key)
        if entry is None:
            entry = _RefCountedLock()
            _PATH_LOCKS[key] = entry
        entry.refs += 1
    try:
        with entry.lock:
            yield
    finally:
        with _PATH_LOCKS_GUARD:
            entry.refs -= 1
            if entry.refs == 0:
                _PATH_LOCKS.pop(key, None)


def get_engine() -> FrameSenseEngine:
    """Return the active FrameSenseEngine (app.state.engine or lazy module singleton)."""
    global _engine
    state_engine = getattr(app.state, "engine", None)
    if state_engine is not None:
        return state_engine
    if _engine is None:
        _engine = FrameSenseEngine(
            pass1_weights=os.getenv("FRAMESENSE_PASS1_WEIGHTS") or None,
            pass2_weights=os.getenv("FRAMESENSE_PASS2_WEIGHTS") or None,
            pass3_weights=os.getenv("FRAMESENSE_PASS3_WEIGHTS") or None,
        )
    return _engine


def set_engine(engine: Optional[FrameSenseEngine]) -> None:
    """Inject or clear the FrameSenseEngine used by service endpoints."""
    global _engine
    _engine = engine
    app.state.engine = engine


def _verify_internal_token(x_internal_token: Optional[str]) -> None:
    expected = os.getenv("FRAMESENSE_INTERNAL_TOKEN", "").strip()
    if not expected:
        return
    if not x_internal_token or not hmac.compare_digest(
        x_internal_token.encode("utf-8"),
        expected.encode("utf-8"),
    ):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Internal-Token")


def _validate_inspection_id(inspection_id: str) -> str:
    if not _INSPECTION_ID_RE.fullmatch(inspection_id):
        raise HTTPException(status_code=400, detail="Invalid inspection_id")
    return inspection_id


def _get_cache_dir() -> Path:
    raw = os.getenv("FRAMESENSE_CACHE_DIR", "").strip()
    return Path(raw) if raw else (Path(tempfile.gettempdir()) / "framesense_cache")


def _run_pipeline_sync(
    engine: FrameSenseEngine,
    raw_bytes: bytes,
    title: str = "FrameSense v2",
) -> FrameSenseInferenceResult:
    return engine.run_sync(raw_bytes, title=title)


def _write_atomic_bytes(target_path: Path, data: bytes) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    with _locked_path(target_path):
        tmp_path: Optional[str] = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="wb",
                dir=str(target_path.parent),
                prefix=f".{target_path.stem}_",
                suffix=".tmp",
                delete=False,
            ) as handle:
                tmp_path = handle.name
                handle.write(data)
                handle.flush()
                try:
                    os.fsync(handle.fileno())
                except OSError:
                    pass

            for attempt in range(5):
                try:
                    os.replace(tmp_path, target_path)
                    tmp_path = None
                    break
                except PermissionError:
                    if attempt == 4:
                        raise
                    time.sleep(0.01 * (attempt + 1))
        finally:
            if tmp_path:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass


def _read_bytes_locked(target_path: Path) -> bytes:
    with _locked_path(target_path):
        return target_path.read_bytes()


def _upload_overlay_to_s3_sync(
    bucket: str,
    key: str,
    jpeg_bytes: bytes,
) -> None:
    import boto3  # type: ignore[import-not-found]

    client_kwargs: Dict[str, Any] = {}
    endpoint_url = os.getenv("AWS_ENDPOINT_URL", "").strip()
    region_name = (os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION") or "").strip()
    if endpoint_url:
        client_kwargs["endpoint_url"] = endpoint_url
    if region_name:
        client_kwargs["region_name"] = region_name

    s3 = boto3.client("s3", **client_kwargs)
    s3.put_object(
        Bucket=bucket,
        Key=key,
        Body=jpeg_bytes,
        ContentType="image/jpeg",
    )


async def _archive_overlay_jpeg(
    cache_path: Path,
    jpeg_bytes: bytes,
    inspection_id: str,
) -> Tuple[str, str]:
    """Archive overlay JPEG to S3 when configured; fall back cleanly to local file URI."""
    bucket = os.getenv("FRAMESENSE_S3_BUCKET", "").strip()
    aws_key = os.getenv("AWS_ACCESS_KEY_ID", "").strip()
    aws_secret = os.getenv("AWS_SECRET_ACCESS_KEY", "").strip()
    force_local = os.getenv("FRAMESENSE_S3_FORCE_LOCAL", "").strip() == "1"

    if bucket and aws_key and aws_secret and not force_local:
        key = f"inspections/{inspection_id}/overlay.jpg"
        try:
            await asyncio.to_thread(_upload_overlay_to_s3_sync, bucket, key, jpeg_bytes)
            return f"s3://{bucket}/{key}", "s3"
        except Exception as exc:
            logger.warning(
                "FrameSense S3 overlay archive failed for inspection %s; falling back to local cache: %s",
                inspection_id,
                exc,
            )

    return cache_path.resolve().as_uri(), "local_file"


@router.get("/health")
async def health() -> Dict[str, Any]:
    """Liveness and readiness probe endpoint."""
    return {"ok": True, "service": "framesense-v2"}


@router.post("/v1/analyze/comb")
async def analyze_comb(
    image: UploadFile = File(...),
    hive_id: Optional[str] = Form(None),
    inspection_id: Optional[str] = Form(None),
    channel: Optional[str] = Form(None),
    include_overlay: bool = Form(True),
    x_internal_token: Optional[str] = Header(default=None, alias="X-Internal-Token"),
) -> Any:
    """Analyze a comb frame via the optical gate and 3-pass inference engine."""
    _verify_internal_token(x_internal_token)

    resolved_inspection_id = (
        _validate_inspection_id(inspection_id)
        if inspection_id is not None
        else uuid.uuid4().hex
    )

    raw_bytes = await image.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty image payload")
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image payload exceeds 15 MB limit")

    title = f"Hive {hive_id}" if hive_id else "FrameSense v2"
    engine = get_engine()
    result = await asyncio.to_thread(_run_pipeline_sync, engine, raw_bytes, title)

    if result.gate_result.tier == OpticalTier.REJECTED:
        return JSONResponse(
            status_code=422,
            content={
                "ok": False,
                "gate_passed": False,
                "tier": OpticalTier.REJECTED.value,
                "rejection_reasons": list(result.gate_result.rejection_reasons),
                "gate": result.gate_result.to_dict(),
                "diagnostics": result.diagnostics,
            },
        )

    if not include_overlay:
        return {
            "ok": True,
            "gate_passed": True,
            "inspection_id": resolved_inspection_id,
            "hive_id": hive_id,
            "tier": result.gate_result.tier.value,
            "resolution_mode": result.gate_result.resolution_mode,
            "pest_screening_status": result.pest_screening_status,
            "overlay_url": None,
            "overlay_uri": None,
            "storage_backend": None,
            "overlay_bytes_len": 0,
            "diagnostics": result.diagnostics,
        }

    jpeg_bytes = await asyncio.to_thread(
        render_framesense_overlay,
        raw_bytes,
        result.overlay_payload,
        occluded_mask=result.occluded_mask,
        channel=channel,
    )

    cache_dir = _get_cache_dir()
    cache_path = cache_dir / f"{resolved_inspection_id}.jpg"
    await asyncio.to_thread(_write_atomic_bytes, cache_path, jpeg_bytes)

    overlay_uri, storage_backend = await _archive_overlay_jpeg(
        cache_path,
        jpeg_bytes,
        resolved_inspection_id,
    )

    return {
        "ok": True,
        "gate_passed": True,
        "inspection_id": resolved_inspection_id,
        "hive_id": hive_id,
        "tier": result.gate_result.tier.value,
        "resolution_mode": result.gate_result.resolution_mode,
        "pest_screening_status": result.pest_screening_status,
        "overlay_url": f"/v1/inspections/{resolved_inspection_id}/overlay.jpg",
        "overlay_uri": overlay_uri,
        "storage_backend": storage_backend,
        "overlay_bytes_len": len(jpeg_bytes),
        "diagnostics": result.diagnostics,
    }


@router.get("/v1/inspections/{inspection_id}/overlay.jpg")
async def get_inspection_overlay(
    inspection_id: str,
    x_internal_token: Optional[str] = Header(default=None, alias="X-Internal-Token"),
) -> Response:
    """Serve the cached rendered JPEG overlay for a completed inspection."""
    _verify_internal_token(x_internal_token)
    _validate_inspection_id(inspection_id)

    cache_path = _get_cache_dir() / f"{inspection_id}.jpg"
    if not cache_path.is_file():
        raise HTTPException(status_code=404, detail="Overlay not found")

    jpeg_bytes = await asyncio.to_thread(_read_bytes_locked, cache_path)
    return Response(content=jpeg_bytes, media_type="image/jpeg")


app.include_router(router)
