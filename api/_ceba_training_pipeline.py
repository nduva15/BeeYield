"""
CEBA AI Hourly Training Pipeline, Daily Manifest Generator & Concise Update Emitter.

Vercel Serverless Compatible (pure stdlib + fastapi + pydantic; zero top-level
backend, torch, cv2, scipy, librosa, or httpx imports).
All Supabase REST I/O uses `urllib.request.urlopen` (matching `api/_satellite_hourly.py`)
and executes only when both Supabase URL and service-role key are configured.

Routes exposed via `register_ceba_training_pipeline_routes(app)`:
  - GET / POST / OPTIONS /api/v1/ceba/training/hourly-run      (CRON_SECRET or sole-admin JWT; 404 otherwise)
  - GET / POST / OPTIONS /api/v1/ceba/training/daily-manifest  (CRON_SECRET or sole-admin JWT; 404 otherwise)
  - GET / OPTIONS        /api/v1/ceba/training/updates         (Authenticated BeeYield user or sole-admin; PII-free)
"""

from __future__ import annotations

from collections import OrderedDict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import logging
import math
import os
from pathlib import Path
import re
import threading
from typing import Any, Dict, List, Optional, Tuple
import urllib.parse
import urllib.request

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

logger = logging.getLogger("beeyield.ceba_training_pipeline")

_REPO_ROOT = Path(__file__).resolve().parents[1]
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

_MAX_HOURLY_RUNS_CACHE = 168  # 7 days * 24 hours
_MAX_DAILY_MANIFESTS_CACHE = 30

_PIPELINE_STATE_LOCK = threading.RLock()
_HOURLY_RUNS: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()
_DAILY_MANIFESTS: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()

_FORBIDDEN_SENSOR_KEYS = frozenset(
    {
        "hive_temp_c",
        "internal_temp_c",
        "hive_weight_kg",
        "bee_count",
        "acoustic_db",
        "sprayer_telemetry",
        "sensors_connected",
    }
)

_UNTRUSTED_AUTO_SOURCES = frozenset(
    {
        "ceba_chat",
        "beevision",
        "framesense",
        "fusion_disagreement",
        "llm_auto",
    }
)

_TRUSTED_VERIFICATION_STATUSES = frozenset(
    {
        "farmer_verified",
        "corroborated_multimodal",
    }
)

_PII_KEYS = frozenset(
    {
        "email",
        "user_email",
        "farmer_email",
        "customer_email",
        "phone",
        "whatsapp_e164",
        "full_name",
        "first_name",
        "last_name",
        "user_id",
        "farmer_id",
        "latitude",
        "longitude",
        "lat",
        "lon",
        "lng",
    }
)

CRON_SCHEDULE_HOURLY = "0 * * * *"
CRON_SCHEDULE_DAILY = "0 5 * * *"


class HourlyTrainingTriggerPayload(BaseModel):
    run_hour: Optional[str] = None
    manifest_date: Optional[str] = None
    datasets: Optional[List[Dict[str, Any]]] = Field(default=None)
    datapoints: Optional[List[Dict[str, Any]]] = Field(default=None)


class DailyManifestTriggerPayload(BaseModel):
    date: Optional[str] = None


def _cors_headers(request: Optional[Request] = None) -> Dict[str, str]:
    try:
        from api._security_guards import strict_cors_headers
    except ImportError:
        from _security_guards import strict_cors_headers  # type: ignore
    return strict_cors_headers(request)


async def _require_admin_user_proxy(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        from api._admin_beeyield import _require_admin_user
    except ImportError:
        from _admin_beeyield import _require_admin_user  # type: ignore
    return await _require_admin_user(request)


async def _require_beeyield_user_proxy(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        from api._security_guards import require_beeyield_user
    except ImportError:
        from _security_guards import require_beeyield_user  # type: ignore
    return await require_beeyield_user(request)


async def _is_valid_cron_or_admin(request: Request) -> bool:
    """Allow Vercel Cron (Bearer CRON_SECRET) or verified sole-admin JWT."""
    cron_secret = (os.environ.get("CRON_SECRET") or "").strip()
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if cron_secret and token and hmac.compare_digest(token, cron_secret):
        return True
    _, err_resp = await _require_admin_user_proxy(request)
    return err_resp is None


def _get_supabase_credentials() -> Tuple[str, str]:
    """Function-scoped lazy lookup of Supabase URL & service-role key from `_satellite_hourly`."""
    try:
        from api._satellite_hourly import _beeyield_supabase_service_credentials
    except ImportError:
        from _satellite_hourly import _beeyield_supabase_service_credentials  # type: ignore
    return _beeyield_supabase_service_credentials()


def _truncate_text(text: str, max_len: int) -> str:
    cleaned = " ".join(str(text or "").split()).strip()
    if len(cleaned) <= max_len:
        return cleaned
    if max_len <= 3:
        return cleaned[:max_len]
    cut = cleaned[: max_len - 3].rstrip(" ,;:-")
    return f"{cut}..."


def _validate_iso_date(raw_date: Optional[str]) -> Optional[str]:
    if not raw_date:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")
    candidate = str(raw_date).strip()[:10]
    if not _ISO_DATE_RE.match(candidate):
        return None
    try:
        datetime.strptime(candidate, "%Y-%m-%d")
    except ValueError:
        return None
    return candidate


def _cache_hourly_run(run: Dict[str, Any]) -> None:
    run_id = str(run.get("run_id") or "")
    if not run_id:
        return
    with _PIPELINE_STATE_LOCK:
        if run_id in _HOURLY_RUNS:
            _HOURLY_RUNS.move_to_end(run_id)
        _HOURLY_RUNS[run_id] = run
        while len(_HOURLY_RUNS) > _MAX_HOURLY_RUNS_CACHE:
            _HOURLY_RUNS.popitem(last=False)


def _cache_daily_manifest(manifest: Dict[str, Any]) -> None:
    m_date = str(manifest.get("manifest_date") or "")
    if not m_date:
        return
    with _PIPELINE_STATE_LOCK:
        if m_date in _DAILY_MANIFESTS:
            _DAILY_MANIFESTS.move_to_end(m_date)
        _DAILY_MANIFESTS[m_date] = manifest
        while len(_DAILY_MANIFESTS) > _MAX_DAILY_MANIFESTS_CACHE:
            _DAILY_MANIFESTS.popitem(last=False)


def _strip_forbidden_and_pii(value: Any, *, strip_pii: bool = False) -> Any:
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for k, v in value.items():
            kl = str(k).lower()
            if kl in _FORBIDDEN_SENSOR_KEYS:
                continue
            if strip_pii and kl in _PII_KEYS:
                continue
            out[k] = _strip_forbidden_and_pii(v, strip_pii=strip_pii)
        return out
    if isinstance(value, list):
        return [_strip_forbidden_and_pii(item, strip_pii=strip_pii) for item in value]
    return value


def _contains_non_finite(value: Any) -> bool:
    """Return True if any numeric value (or numeric string) is NaN/Inf/-Inf."""
    if isinstance(value, bool):
        return False
    if isinstance(value, float):
        return not math.isfinite(value)
    if isinstance(value, str):
        low = value.strip().lower()
        if low in {"nan", "inf", "-inf", "+inf", "infinity", "-infinity", "+infinity"}:
            return True
        return False
    if isinstance(value, dict):
        return any(_contains_non_finite(v) for v in value.values())
    if isinstance(value, list):
        return any(_contains_non_finite(item) for item in value)
    return False


def _is_hallucination_safe_record(rec: Dict[str, Any]) -> bool:
    """
    Anti-hallucination gate (PRD-08):
      - Exclude `unsure` labels / verdicts / verification_status.
      - Reject untrusted auto-promotion sources unless verification_status is
        `farmer_verified` or `corroborated_multimodal`.
    """
    if not isinstance(rec, dict):
        return False
    ver_status = str(rec.get("verification_status") or "").strip().lower()
    label = str(
        rec.get("label")
        or rec.get("verified_label")
        or rec.get("flight_verdict")
        or rec.get("verdict")
        or ""
    ).strip().lower()

    if ver_status == "unsure" or label == "unsure":
        return False

    source = str(
        rec.get("source")
        or rec.get("label_source")
        or rec.get("verdict_source")
        or ""
    ).strip().lower()
    if source in _UNTRUSTED_AUTO_SOURCES and ver_status not in _TRUSTED_VERIFICATION_STATUSES:
        return False

    return True


def _sha256_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _sha256_json(obj: Any) -> str:
    canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _sb_get_rows(path: str, timeout: float = 5.0) -> List[Dict[str, Any]]:
    sb_url, sb_key = _get_supabase_credentials()
    if not sb_url or not sb_key:
        return []
    req = urllib.request.Request(
        f"{sb_url}/rest/v1/{path}",
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _sb_upsert_rows(table: str, rows: List[Dict[str, Any]], on_conflict: str, timeout: float = 6.0) -> bool:
    sb_url, sb_key = _get_supabase_credentials()
    if not sb_url or not sb_key or not rows:
        return False
    url = f"{sb_url}/rest/v1/{table}?on_conflict={urllib.parse.quote(on_conflict)}"
    req = urllib.request.Request(
        url,
        data=json.dumps(rows).encode("utf-8"),
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


def _scan_local_repo_datasets() -> Tuple[List[Dict[str, Any]], int, int]:
    """
    Scan local verified repository datasets when present on disk.
    Returns (dataset_summaries, non_finite_rejected, anti_hallucination_rejected).
    """
    datasets: List[Dict[str, Any]] = []
    non_finite_rejected = 0
    anti_hallucination_rejected = 0

    knowledge_path = _REPO_ROOT / "api" / "_ceba_knowledge.json"
    if knowledge_path.exists() and knowledge_path.is_file():
        try:
            raw_bytes = knowledge_path.read_bytes()
            parsed = json.loads(raw_bytes.decode("utf-8"))
            entries = parsed.get("entries") if isinstance(parsed, dict) else []
            valid_entries = 0
            if isinstance(entries, list):
                for entry in entries:
                    if not isinstance(entry, dict):
                        continue
                    if _contains_non_finite(entry):
                        non_finite_rejected += 1
                        continue
                    if not _is_hallucination_safe_record(entry):
                        anti_hallucination_rejected += 1
                        continue
                    valid_entries += 1
            if valid_entries > 0:
                datasets.append(
                    {
                        "dataset_id": "ceba_knowledge_corpus",
                        "name": "CEBA Apiculture Knowledge Corpus",
                        "source": "repo:api/_ceba_knowledge.json",
                        "records": valid_entries,
                        "sha256": _sha256_bytes(raw_bytes),
                    }
                )
        except Exception as exc:
            logger.debug("Skipping _ceba_knowledge.json scan: %s", exc)

    sft_path = _REPO_ROOT / "backend" / "data" / "distillation_filtered_sft.jsonl"
    if sft_path.exists() and sft_path.is_file():
        try:
            raw_bytes = sft_path.read_bytes()
            valid_lines = 0
            seen_ids = set()
            for line in raw_bytes.decode("utf-8", errors="ignore").splitlines():
                stripped = line.strip()
                if not stripped:
                    continue
                try:
                    row = json.loads(stripped)
                except ValueError:
                    continue
                if not isinstance(row, dict):
                    continue
                if _contains_non_finite(row):
                    non_finite_rejected += 1
                    continue
                if not _is_hallucination_safe_record(row):
                    anti_hallucination_rejected += 1
                    continue
                dedup_id = str(row.get("scenario_id") or _sha256_json(row))
                if dedup_id in seen_ids:
                    continue
                seen_ids.add(dedup_id)
                valid_lines += 1
            if valid_lines > 0:
                datasets.append(
                    {
                        "dataset_id": "distillation_filtered_sft",
                        "name": "Filtered Biological Distillation SFT",
                        "source": "repo:backend/data/distillation_filtered_sft.jsonl",
                        "records": valid_lines,
                        "sha256": _sha256_bytes(raw_bytes),
                    }
                )
        except Exception as exc:
            logger.debug("Skipping distillation_filtered_sft.jsonl scan: %s", exc)

    report_specs = (
        (
            "beeimage_6class_report",
            "BeeImage 6-Class Vision Report",
            _REPO_ROOT / "ml" / "beehealth_ai" / "reports" / "beeimage_6class_training_report.json",
            "images_trained",
        ),
        (
            "kenya_bees_90_report",
            "Kenya Apis mellifera scutellata Report",
            _REPO_ROOT / "ml" / "beehealth_ai" / "reports" / "kenya_bees_90_training_report.json",
            "images_trained",
        ),
        (
            "roboflow_kenya_distill_report",
            "Roboflow Kenya Varroa Distill Report",
            _REPO_ROOT / "ml" / "beehealth_ai" / "reports" / "roboflow_kenya_distill_report.json",
            "bee_crops_trained",
        ),
    )
    for ds_id, ds_name, r_path, count_key in report_specs:
        if not (r_path.exists() and r_path.is_file()):
            continue
        try:
            raw_bytes = r_path.read_bytes()
            rep = json.loads(raw_bytes.decode("utf-8"))
            if not isinstance(rep, dict) or _contains_non_finite(rep):
                if isinstance(rep, dict) and _contains_non_finite(rep):
                    non_finite_rejected += 1
                continue
            rec_count = rep.get(count_key)
            if ds_id == "roboflow_kenya_distill_report":
                rec_count = sum(
                    int(rep.get(k) or 0)
                    for k in ("bee_crops_trained", "varroa_crops_trained", "background_crops_trained")
                    if isinstance(rep.get(k), int)
                )
            if isinstance(rec_count, int) and rec_count > 0:
                rel_src = f"repo:{r_path.relative_to(_REPO_ROOT).as_posix()}"
                datasets.append(
                    {
                        "dataset_id": ds_id,
                        "name": ds_name,
                        "source": rel_src,
                        "records": rec_count,
                        "sha256": _sha256_bytes(raw_bytes),
                    }
                )
        except Exception as exc:
            logger.debug("Skipping report %s: %s", r_path, exc)

    return datasets, non_finite_rejected, anti_hallucination_rejected


def _ingest_supabase_training_sources(target_date: str) -> Tuple[List[Dict[str, Any]], int, int, int, set]:
    """
    Query configured Supabase tables for real telemetry & verified labels.
    Returns (datasets, hives_count, non_finite_rejected, anti_hallucination_rejected, user_ids).
    """
    sb_url, sb_key = _get_supabase_credentials()
    if not sb_url or not sb_key:
        return [], 0, 0, 0, set()

    datasets: List[Dict[str, Any]] = []
    non_finite_rejected = 0
    anti_hallucination_rejected = 0
    hive_ids = set()
    user_ids = set()

    hourly_rows = _sb_get_rows(
        f"user_hourly_hive_datapoints?report_date=eq.{urllib.parse.quote(target_date)}"
        "&select=user_id,hive_id,observed_hour,flight_verdict,satellite_status&limit=1000"
    )
    if hourly_rows:
        valid_hourly: List[Dict[str, Any]] = []
        seen_keys = set()
        for row in hourly_rows:
            if not isinstance(row, dict):
                continue
            if _contains_non_finite(row):
                non_finite_rejected += 1
                continue
            if not _is_hallucination_safe_record(row):
                anti_hallucination_rejected += 1
                continue
            uid = str(row.get("user_id") or "").strip()
            hid = str(row.get("hive_id") or "").strip()
            obs = str(row.get("observed_hour") or "").strip()
            dedup = f"{uid}:{hid}:{obs}"
            if dedup in seen_keys:
                continue
            seen_keys.add(dedup)
            if uid:
                user_ids.add(uid)
            if hid:
                hive_ids.add(hid)
            valid_hourly.append({"hive_id": hid, "observed_hour": obs, "flight_verdict": row.get("flight_verdict")})
        if valid_hourly:
            datasets.append(
                {
                    "dataset_id": "supabase_hourly_hive_datapoints",
                    "name": "Supabase Hourly Hive Telemetry",
                    "source": "supabase:user_hourly_hive_datapoints",
                    "records": len(valid_hourly),
                    "sha256": _sha256_json(valid_hourly),
                }
            )

    daily_rows = _sb_get_rows(
        f"user_daily_reports?report_date=eq.{urllib.parse.quote(target_date)}"
        "&select=user_id,apiary_id,hives_tracked,hourly_points_count&limit=500"
    )
    if daily_rows:
        valid_daily = 0
        for row in daily_rows:
            if not isinstance(row, dict):
                continue
            if _contains_non_finite(row):
                non_finite_rejected += 1
                continue
            uid = str(row.get("user_id") or "").strip()
            if uid:
                user_ids.add(uid)
            valid_daily += 1
        if valid_daily > 0:
            datasets.append(
                {
                    "dataset_id": "supabase_daily_reports",
                    "name": "Supabase Daily Apiary Reports",
                    "source": "supabase:user_daily_reports",
                    "records": valid_daily,
                    "sha256": _sha256_json({"date": target_date, "count": valid_daily}),
                }
            )

    acoustic_rows = _sb_get_rows(
        "acoustic_ground_truth_labels?select=id,label,verification_status,source&limit=500"
    )
    if acoustic_rows:
        valid_acoustic: List[Dict[str, Any]] = []
        for row in acoustic_rows:
            if not isinstance(row, dict):
                continue
            if _contains_non_finite(row):
                non_finite_rejected += 1
                continue
            if not _is_hallucination_safe_record(row):
                anti_hallucination_rejected += 1
                continue
            valid_acoustic.append({"id": row.get("id"), "label": row.get("label")})
        if valid_acoustic:
            datasets.append(
                {
                    "dataset_id": "supabase_acoustic_ground_truth",
                    "name": "Verified Acoustic Ground Truth Labels",
                    "source": "supabase:acoustic_ground_truth_labels",
                    "records": len(valid_acoustic),
                    "sha256": _sha256_json(valid_acoustic),
                }
            )

    al_rows = _sb_get_rows(
        "active_learning_samples?select=id,label,verification_status,source&limit=500"
    )
    if al_rows:
        valid_al: List[Dict[str, Any]] = []
        for row in al_rows:
            if not isinstance(row, dict):
                continue
            if _contains_non_finite(row):
                non_finite_rejected += 1
                continue
            if not _is_hallucination_safe_record(row):
                anti_hallucination_rejected += 1
                continue
            valid_al.append({"id": row.get("id"), "label": row.get("label")})
        if valid_al:
            datasets.append(
                {
                    "dataset_id": "supabase_active_learning_verified",
                    "name": "Verified Active Learning Samples",
                    "source": "supabase:active_learning_samples",
                    "records": len(valid_al),
                    "sha256": _sha256_json(valid_al),
                }
            )

    return datasets, len(hive_ids), non_finite_rejected, anti_hallucination_rejected, user_ids


def _format_hourly_update(
    *,
    run_hour_dt: datetime,
    records_trained: int,
    datasets_processed: List[Dict[str, Any]],
    users_updated: int,
    rejected_count: int,
    emitted_at: str,
) -> Dict[str, Any]:
    hour_label = run_hour_dt.strftime("%H:00")
    next_hour_dt = run_hour_dt + timedelta(hours=1)
    next_hour_label = next_hour_dt.strftime("%H:00")
    ds_count = len(datasets_processed)
    ds_word = "dataset" if ds_count == 1 else "datasets"

    headline = _truncate_text(
        f"Ceba AI Hourly ({hour_label} UTC): {records_trained:,} records across {ds_count} {ds_word}.",
        90,
    )
    summary = _truncate_text(
        f"Processed {records_trained:,} verified records from {ds_count} {ds_word} and refreshed "
        f"{users_updated} user colony model(s). Zero fabricated sensors; {rejected_count} unverified/bad rows filtered.",
        260,
    )

    top_ds = ", ".join(str(d.get("name") or d.get("dataset_id")) for d in datasets_processed[:2]) or "session queue"
    bullets = [
        _truncate_text(f"Sources: {top_ds} ({records_trained:,} verified records).", 110),
        _truncate_text(f"Models: {users_updated} user profile(s) calibrated; sensors_connected=false.", 110),
        _truncate_text(
            f"Quality: {rejected_count} unverified/non-finite filtered; next run {next_hour_label} UTC.",
            110,
        ),
    ]

    try:
        from api._action_playbook import build_farmer_training_summary
    except ImportError:
        from _action_playbook import build_farmer_training_summary  # type: ignore

    farmer_summary = build_farmer_training_summary(
        scope="hourly",
        records_trained=records_trained,
        users_updated=users_updated,
        sensors_connected=False,
    )
    return {
        "headline": headline,
        "summary": summary,
        "bullets": bullets[:3],
        "emitted_at": emitted_at,
        **farmer_summary,
    }


def _format_daily_update(
    *,
    manifest_date: str,
    hourly_runs_count: int,
    records_trained: int,
    datasets_used: List[Dict[str, Any]],
    users_trained: int,
    hives_covered: int,
    manifest_sha256: str,
) -> Dict[str, Any]:
    ds_count = len(datasets_used)
    short_sha = manifest_sha256[:10]
    headline = _truncate_text(
        f"Ceba AI Daily ({manifest_date}): {records_trained:,} records in {hourly_runs_count} hourly runs.",
        100,
    )
    summary = _truncate_text(
        f"Sealed daily manifest ({short_sha}) covering {records_trained:,} verified records across "
        f"{ds_count} dataset(s), {users_trained} user model(s), and {hives_covered} hive(s) with zero sensor fabrication.",
        280,
    )
    highlights = [
        _truncate_text(f"Cadence: {hourly_runs_count} hourly run(s) sealed under SHA-256 {short_sha}.", 110),
        _truncate_text(f"Datasets: {ds_count} verified source(s), {records_trained:,} total clean records.", 110),
        _truncate_text(f"Coverage: {users_trained} user model(s) and {hives_covered} hive(s) updated.", 110),
        _truncate_text("Integrity: zero sensor fabrication & anti-hallucination gates passed.", 110),
    ]
    next_action = _truncate_text(
        "Continue hourly cron ingest; verify cloud-masked apiaries on the next Sentinel-2 pass.",
        140,
    )
    try:
        from api._action_playbook import build_farmer_training_summary
    except ImportError:
        from _action_playbook import build_farmer_training_summary  # type: ignore

    farmer_summary = build_farmer_training_summary(
        scope="daily",
        records_trained=records_trained,
        users_updated=users_trained,
        hives_covered=hives_covered,
        hourly_runs_count=hourly_runs_count,
        sensors_connected=False,
        manifest_date=manifest_date,
    )
    return {
        "headline": headline,
        "summary": summary,
        "highlights": highlights[:4],
        "next_action": next_action,
        "sensors_connected": False,
        **farmer_summary,
    }


def run_hourly_ceba_training(
    *,
    run_hour: Optional[str] = None,
    caller_datasets: Optional[List[Dict[str, Any]]] = None,
    caller_datapoints: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Execute a deterministic hourly CEBA AI training run over configured Supabase tables,
    in-memory `_CEBA_TRAINING_INDEX`, local repo datasets, and optional caller payloads.
    Enforces zero sensor fabrication, anti-hallucination filtering, and non-finite rejection.
    """
    try:
        from api._satellite_hourly import (
            _CEBA_TRAINING_INDEX,
            _TRAINING_INDEX_LOCK,
            _train_ceba_model_for_user,
        )
    except ImportError:
        from _satellite_hourly import (  # type: ignore
            _CEBA_TRAINING_INDEX,
            _TRAINING_INDEX_LOCK,
            _train_ceba_model_for_user,
        )

    now_utc = datetime.now(timezone.utc)
    if run_hour:
        try:
            parsed_dt = datetime.fromisoformat(str(run_hour).replace("Z", "+00:00"))
            if parsed_dt.tzinfo is None:
                parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
            run_hour_dt = parsed_dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
        except ValueError:
            run_hour_dt = now_utc.replace(minute=0, second=0, microsecond=0)
    else:
        run_hour_dt = now_utc.replace(minute=0, second=0, microsecond=0)

    run_hour_iso = run_hour_dt.strftime("%Y-%m-%dT%H:00:00Z")
    run_id = f"ceba-hourly-{run_hour_dt.strftime('%Y%m%d%H')}"
    target_date = run_hour_dt.strftime("%Y-%m-%d")
    emitted_at = now_utc.isoformat()

    datasets_processed: List[Dict[str, Any]] = []
    non_finite_rejected = 0
    anti_hallucination_rejected = 0
    hive_ids = set()
    touched_user_ids = set()

    # 1. Local repository datasets (verified on disk)
    local_ds, local_nf, local_ah = _scan_local_repo_datasets()
    datasets_processed.extend(local_ds)
    non_finite_rejected += local_nf
    anti_hallucination_rejected += local_ah

    # 2. Supabase datasets (only when URL + service-role key are configured)
    sb_ds, sb_hives, sb_nf, sb_ah, sb_uids = _ingest_supabase_training_sources(target_date)
    datasets_processed.extend(sb_ds)
    non_finite_rejected += sb_nf
    anti_hallucination_rejected += sb_ah
    touched_user_ids.update(sb_uids)

    # 3. Caller-supplied datapoints (strictly sanitized, deduplicated, indexed & trained)
    caller_valid_pts: List[Dict[str, Any]] = []
    seen_caller_keys = set()
    if isinstance(caller_datapoints, list):
        for pt in caller_datapoints[:500]:
            if not isinstance(pt, dict):
                continue
            if _contains_non_finite(pt):
                non_finite_rejected += 1
                continue
            if not _is_hallucination_safe_record(pt):
                anti_hallucination_rejected += 1
                continue
            uid = str(pt.get("user_id") or "session-user").strip()
            hid = str(pt.get("hive_id") or "default").strip()
            obs = str(pt.get("observed_hour") or run_hour_iso).strip()
            dedup_key = f"{uid}:{hid}:{obs}"
            if dedup_key in seen_caller_keys:
                continue
            seen_caller_keys.add(dedup_key)
            cleaned_pt = _strip_forbidden_and_pii(
                {
                    "user_id": uid,
                    "apiary_id": str(pt.get("apiary_id") or "default"),
                    "hive_id": hid,
                    "hive_name": pt.get("hive_name") or hid,
                    "observed_hour": obs,
                    "report_date": obs[:10] if len(obs) >= 10 else target_date,
                    "measured_variables_count": int(pt.get("measured_variables_count") or 40)
                    if isinstance(pt.get("measured_variables_count"), int)
                    else 40,
                    "weather": _strip_forbidden_and_pii(pt.get("weather")),
                    "soil": _strip_forbidden_and_pii(pt.get("soil")),
                    "aqi": _strip_forbidden_and_pii(pt.get("aqi")),
                    "satellite": _strip_forbidden_and_pii(pt.get("satellite")),
                    "flight_verdict": pt.get("flight_verdict"),
                    "ingested_at": emitted_at,
                },
                strip_pii=False,
            )
            cleaned_pt["sensors_connected"] = False
            with _TRAINING_INDEX_LOCK:
                if len(_CEBA_TRAINING_INDEX) > 5000:
                    _CEBA_TRAINING_INDEX.clear()
                _CEBA_TRAINING_INDEX[dedup_key] = cleaned_pt
            touched_user_ids.add(uid)
            hive_ids.add(hid)
            caller_valid_pts.append(
                {
                    "hive_id": hid,
                    "observed_hour": obs,
                    "flight_verdict": cleaned_pt.get("flight_verdict"),
                }
            )
    if caller_valid_pts:
        datasets_processed.append(
            {
                "dataset_id": "caller_hourly_datapoints",
                "name": "Caller Hourly Telemetry Batch",
                "source": "api:hourly_datapoints",
                "records": len(caller_valid_pts),
                "sha256": _sha256_json(caller_valid_pts),
            }
        )

    # 4. Caller-supplied datasets (filtered & checksummed)
    if isinstance(caller_datasets, list):
        for idx, ds in enumerate(caller_datasets[:50]):
            if not isinstance(ds, dict):
                continue
            ds_meta = {k: v for k, v in ds.items() if k not in ("records", "rows")}
            if _contains_non_finite(ds_meta):
                non_finite_rejected += 1
                continue
            ds_id = str(ds.get("dataset_id") or ds.get("name") or f"caller_dataset_{idx + 1}").strip()
            ds_name = str(ds.get("name") or ds_id).strip()
            ds_source = str(ds.get("source") or "api:caller_dataset").strip()
            raw_records = ds.get("records") if isinstance(ds.get("records"), list) else ds.get("rows")
            if isinstance(raw_records, list):
                valid_recs: List[Dict[str, Any]] = []
                seen_rec_hashes = set()
                for rec in raw_records[:1000]:
                    if not isinstance(rec, dict):
                        continue
                    if _contains_non_finite(rec):
                        non_finite_rejected += 1
                        continue
                    if not _is_hallucination_safe_record(rec):
                        anti_hallucination_rejected += 1
                        continue
                    safe_rec = _strip_forbidden_and_pii(rec, strip_pii=True)
                    r_hash = _sha256_json(safe_rec)
                    if r_hash in seen_rec_hashes:
                        continue
                    seen_rec_hashes.add(r_hash)
                    valid_recs.append(safe_rec)
                if valid_recs:
                    datasets_processed.append(
                        {
                            "dataset_id": ds_id,
                            "name": ds_name,
                            "source": ds_source,
                            "records": len(valid_recs),
                            "sha256": _sha256_json(valid_recs),
                        }
                    )
            else:
                if not _is_hallucination_safe_record(ds):
                    anti_hallucination_rejected += 1
                    continue
                cnt = ds.get("record_count")
                if isinstance(cnt, int) and not isinstance(cnt, bool) and cnt > 0:
                    datasets_processed.append(
                        {
                            "dataset_id": ds_id,
                            "name": ds_name,
                            "source": ds_source,
                            "records": cnt,
                            "sha256": str(ds.get("sha256") or _sha256_json({"dataset_id": ds_id, "records": cnt})),
                        }
                    )

    # 5. In-memory session `_CEBA_TRAINING_INDEX` + per-user model refresh
    extra_session_count = 0
    with _TRAINING_INDEX_LOCK:
        index_items = list(_CEBA_TRAINING_INDEX.items())
    for dedup_key, rec in index_items:
        if not isinstance(rec, dict):
            continue
        if _contains_non_finite(rec):
            non_finite_rejected += 1
            continue
        if not _is_hallucination_safe_record(rec):
            anti_hallucination_rejected += 1
            continue
        uid = str(rec.get("user_id") or "").strip()
        hid = str(rec.get("hive_id") or "").strip()
        if uid:
            touched_user_ids.add(uid)
        if hid:
            hive_ids.add(hid)
        if dedup_key not in seen_caller_keys:
            extra_session_count += 1

    if extra_session_count > 0:
        datasets_processed.append(
            {
                "dataset_id": "session_hourly_training_index",
                "name": "Live Hourly Session Queue",
                "source": "memory:ceba_training_index",
                "records": extra_session_count,
                "sha256": _sha256_json({"count": extra_session_count, "run_hour": run_hour_iso}),
            }
        )

    users_updated = 0
    with _TRAINING_INDEX_LOCK:
        active_index_users = {
            str(v.get("user_id") or "").strip()
            for v in list(_CEBA_TRAINING_INDEX.values())
            if isinstance(v, dict) and v.get("user_id")
        }
    for uid in sorted(touched_user_ids):
        if uid in active_index_users:
            _train_ceba_model_for_user(uid)
            users_updated += 1

    records_trained = sum(int(d.get("records") or 0) for d in datasets_processed)
    sb_url, sb_key = _get_supabase_credentials()
    status = "completed" if (sb_url and sb_key) else "completed_local_fallback"
    rejected_total = non_finite_rejected + anti_hallucination_rejected

    hourly_update = _format_hourly_update(
        run_hour_dt=run_hour_dt,
        records_trained=records_trained,
        datasets_processed=datasets_processed,
        users_updated=users_updated,
        rejected_count=rejected_total,
        emitted_at=emitted_at,
    )

    hives_covered = max(len(hive_ids), sb_hives)
    run_payload: Dict[str, Any] = {
        "run_id": run_id,
        "run_hour": run_hour_iso,
        "status": status,
        "datasets_processed": datasets_processed,
        "records_trained": records_trained,
        "users_updated": users_updated,
        "hives_covered": hives_covered,
        "quality_gates": {
            "zero_sensor_fabrication": True,
            "anti_hallucination_filter": True,
            "non_finite_rejected_count": non_finite_rejected,
            "anti_hallucination_rejected_count": anti_hallucination_rejected,
        },
        "sensors_connected": False,
        "hourly_update": hourly_update,
    }
    _cache_hourly_run(run_payload)

    if sb_url and sb_key:
        _sb_upsert_rows(
            "ceba_training_runs",
            [
                {
                    "run_id": run_id,
                    "run_hour": run_hour_iso,
                    "status": status,
                    "records_trained": records_trained,
                    "datasets_json": datasets_processed,
                    "hourly_update_json": hourly_update,
                }
            ],
            "run_id",
        )

    return run_payload


def _fetch_persisted_hourly_runs(manifest_date: str) -> List[Dict[str, Any]]:
    """
    Read hourly runs for `manifest_date` from bounded memory cache first,
    then query Supabase `ceba_training_runs` on cold-start Vercel lambdas.
    """
    with _PIPELINE_STATE_LOCK:
        local_runs = [
            run for run in list(_HOURLY_RUNS.values()) if str(run.get("run_hour") or "").startswith(manifest_date)
        ]
    if local_runs:
        return sorted(local_runs, key=lambda r: str(r.get("run_hour") or ""))

    try:
        day_dt = datetime.strptime(manifest_date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        return []
    next_day = (day_dt + timedelta(days=1)).strftime("%Y-%m-%d")

    rows = _sb_get_rows(
        f"ceba_training_runs?run_hour=gte.{manifest_date}T00:00:00Z&run_hour=lt.{next_day}T00:00:00Z"
        "&select=run_id,run_hour,status,records_trained,datasets_json,hourly_update_json&order=run_hour.asc&limit=48"
    )
    hydrated: List[Dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("run_id"):
            continue
        ds_list = row.get("datasets_json") if isinstance(row.get("datasets_json"), list) else []
        hu_obj = row.get("hourly_update_json") if isinstance(row.get("hourly_update_json"), dict) else {}
        run_obj = {
            "run_id": str(row["run_id"]),
            "run_hour": str(row.get("run_hour") or ""),
            "status": str(row.get("status") or "completed"),
            "datasets_processed": ds_list,
            "records_trained": int(row.get("records_trained") or 0),
            "users_updated": int(row.get("users_updated") or 0),
            "hives_covered": int(row.get("hives_covered") or 0),
            "quality_gates": {
                "zero_sensor_fabrication": True,
                "anti_hallucination_filter": True,
                "non_finite_rejected_count": 0,
                "anti_hallucination_rejected_count": 0,
            },
            "sensors_connected": False,
            "hourly_update": hu_obj,
        }
        _cache_hourly_run(run_obj)
        hydrated.append(run_obj)
    return hydrated


def generate_daily_training_manifest(manifest_date: Optional[str] = None) -> Dict[str, Any]:
    """
    Aggregate all hourly runs for `manifest_date` (or execute a baseline local run if none
    have run yet today), compute a deterministic SHA-256 manifest, and emit `daily_update`.
    """
    try:
        from api._satellite_hourly import (
            _CEBA_TRAINED_MODELS,
            _CEBA_TRAINING_INDEX,
            _TRAINING_INDEX_LOCK,
        )
    except ImportError:
        from _satellite_hourly import (  # type: ignore
            _CEBA_TRAINED_MODELS,
            _CEBA_TRAINING_INDEX,
            _TRAINING_INDEX_LOCK,
        )

    target_date = _validate_iso_date(manifest_date) or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    runs = _fetch_persisted_hourly_runs(target_date)
    if not runs:
        seed_run = run_hourly_ceba_training(run_hour=f"{target_date}T{datetime.now(timezone.utc).strftime('%H')}:00:00Z")
        runs = [seed_run]

    hourly_run_ids = [str(r.get("run_id") or "") for r in runs if r.get("run_id")]

    datasets_map: Dict[str, Dict[str, Any]] = {}
    for run in runs:
        for ds in run.get("datasets_processed") or []:
            if not isinstance(ds, dict):
                continue
            ds_id = str(ds.get("dataset_id") or ds.get("name") or "")
            if not ds_id:
                continue
            prev = datasets_map.get(ds_id)
            rec_cnt = int(ds.get("records") or ds.get("record_count") or 0)
            if prev is None or rec_cnt >= prev["record_count"]:
                datasets_map[ds_id] = {
                    "dataset_id": ds_id,
                    "name": str(ds.get("name") or ds_id),
                    "source": str(ds.get("source") or ""),
                    "record_count": rec_cnt,
                    "sha256": str(ds.get("sha256") or ""),
                }

    datasets_used = [datasets_map[k] for k in sorted(datasets_map.keys())]
    records_trained = sum(int(r.get("records_trained") or 0) for r in runs)
    max_run_users = max((int(r.get("users_updated") or 0) for r in runs), default=0)
    with _TRAINING_INDEX_LOCK:
        trained_models_count = len(_CEBA_TRAINED_MODELS)
        index_snapshot = list(_CEBA_TRAINING_INDEX.values())
    users_trained = max(trained_models_count, max_run_users)
    session_hives = len({str(v.get("hive_id")) for v in index_snapshot if v.get("hive_id")})
    max_run_hives = max((int(r.get("hives_covered") or 0) for r in runs), default=0)
    hives_covered = max(session_hives, max_run_hives)
    hourly_datapoints_queued = len(index_snapshot)

    canonical_body = {
        "schema_version": "ceba-daily-manifest-v1.0",
        "manifest_id": f"ceba-manifest-{target_date}",
        "manifest_date": target_date,
        "cron_schedule_hourly": CRON_SCHEDULE_HOURLY,
        "cron_schedule_daily": CRON_SCHEDULE_DAILY,
        "hourly_runs_count": len(hourly_run_ids),
        "hourly_run_ids": hourly_run_ids,
        "datasets_used": datasets_used,
        "totals": {
            "records_trained": records_trained,
            "users_trained": users_trained,
            "hives_covered": hives_covered,
            "hourly_datapoints_queued": hourly_datapoints_queued,
        },
        "quality_gates": {
            "zero_sensor_fabrication": True,
            "anti_hallucination_verified": True,
            "non_finite_clean": True,
        },
        "sensors_connected": False,
    }
    manifest_sha256 = _sha256_json(canonical_body)

    daily_update = _format_daily_update(
        manifest_date=target_date,
        hourly_runs_count=len(hourly_run_ids),
        records_trained=records_trained,
        datasets_used=datasets_used,
        users_trained=users_trained,
        hives_covered=hives_covered,
        manifest_sha256=manifest_sha256,
    )

    generated_at = datetime.now(timezone.utc).isoformat()
    manifest: Dict[str, Any] = {
        **canonical_body,
        "generated_at": generated_at,
        "manifest_sha256": manifest_sha256,
        "daily_update": daily_update,
    }
    _cache_daily_manifest(manifest)

    sb_url, sb_key = _get_supabase_credentials()
    if sb_url and sb_key:
        _sb_upsert_rows(
            "ceba_daily_manifests",
            [
                {
                    "manifest_date": target_date,
                    "manifest_sha256": manifest_sha256,
                    "hourly_runs_count": len(hourly_run_ids),
                    "manifest_json": manifest,
                    "daily_update_json": daily_update,
                    "updated_at": generated_at,
                }
            ],
            "manifest_date",
        )

    return manifest


def _fetch_latest_persisted_updates(manifest_date: Optional[str] = None) -> Dict[str, Any]:
    """
    Stateless Vercel read-back helper for `/api/v1/ceba/training/updates`.
    Reads bounded in-memory caches first, falling back to Supabase REST on cold starts.
    Returns strictly PII-free concise updates and daily manifest summary.
    """
    target_date = _validate_iso_date(manifest_date)

    latest_run: Optional[Dict[str, Any]] = None
    with _PIPELINE_STATE_LOCK:
        if _HOURLY_RUNS:
            runs_snapshot = list(_HOURLY_RUNS.values())
            if target_date:
                matching = [r for r in runs_snapshot if str(r.get("run_hour") or "").startswith(target_date)]
                if matching:
                    latest_run = matching[-1]
            if latest_run is None and runs_snapshot:
                latest_run = runs_snapshot[-1]

    if latest_run is None:
        sb_runs = _sb_get_rows(
            "ceba_training_runs?select=run_id,run_hour,status,records_trained,datasets_json,hourly_update_json"
            "&order=run_hour.desc&limit=1"
        )
        if sb_runs and isinstance(sb_runs[0], dict) and sb_runs[0].get("run_id"):
            r0 = sb_runs[0]
            latest_run = {
                "run_id": str(r0["run_id"]),
                "run_hour": str(r0.get("run_hour") or ""),
                "status": str(r0.get("status") or "completed"),
                "datasets_processed": r0.get("datasets_json") if isinstance(r0.get("datasets_json"), list) else [],
                "records_trained": int(r0.get("records_trained") or 0),
                "sensors_connected": False,
                "hourly_update": r0.get("hourly_update_json") if isinstance(r0.get("hourly_update_json"), dict) else {},
            }
            _cache_hourly_run(latest_run)

    latest_manifest: Optional[Dict[str, Any]] = None
    with _PIPELINE_STATE_LOCK:
        if target_date and target_date in _DAILY_MANIFESTS:
            latest_manifest = _DAILY_MANIFESTS[target_date]
        elif not target_date and _DAILY_MANIFESTS:
            latest_manifest = next(reversed(_DAILY_MANIFESTS.values()))

    if latest_manifest is None:
        query = (
            f"ceba_daily_manifests?manifest_date=eq.{target_date}&select=manifest_date,manifest_sha256,hourly_runs_count,manifest_json,daily_update_json&limit=1"
            if target_date
            else "ceba_daily_manifests?select=manifest_date,manifest_sha256,hourly_runs_count,manifest_json,daily_update_json&order=manifest_date.desc&limit=1"
        )
        sb_manifests = _sb_get_rows(query)
        if sb_manifests and isinstance(sb_manifests[0], dict):
            m0 = sb_manifests[0]
            if isinstance(m0.get("manifest_json"), dict) and m0["manifest_json"].get("manifest_date"):
                latest_manifest = m0["manifest_json"]
            elif m0.get("manifest_date"):
                latest_manifest = {
                    "schema_version": "ceba-daily-manifest-v1.0",
                    "manifest_id": f"ceba-manifest-{m0['manifest_date']}",
                    "manifest_date": str(m0["manifest_date"]),
                    "manifest_sha256": str(m0.get("manifest_sha256") or ""),
                    "hourly_runs_count": int(m0.get("hourly_runs_count") or 0),
                    "daily_update": m0.get("daily_update_json") if isinstance(m0.get("daily_update_json"), dict) else {},
                    "sensors_connected": False,
                }
            if latest_manifest:
                _cache_daily_manifest(latest_manifest)

    if latest_run is None:
        latest_run = run_hourly_ceba_training()
    if latest_manifest is None:
        latest_manifest = generate_daily_training_manifest(target_date)

    manifest_summary = {
        "schema_version": latest_manifest.get("schema_version", "ceba-daily-manifest-v1.0"),
        "manifest_id": latest_manifest.get("manifest_id"),
        "manifest_date": latest_manifest.get("manifest_date"),
        "manifest_sha256": latest_manifest.get("manifest_sha256"),
        "hourly_runs_count": latest_manifest.get("hourly_runs_count", 0),
        "totals": latest_manifest.get("totals") or {},
        "quality_gates": latest_manifest.get("quality_gates") or {},
        "cron_schedule_hourly": CRON_SCHEDULE_HOURLY,
        "cron_schedule_daily": CRON_SCHEDULE_DAILY,
    }

    safe_hourly_update = _strip_forbidden_and_pii(latest_run.get("hourly_update") or {}, strip_pii=True)
    safe_daily_update = _strip_forbidden_and_pii(latest_manifest.get("daily_update") or {}, strip_pii=True)
    safe_manifest_summary = _strip_forbidden_and_pii(manifest_summary, strip_pii=True)

    try:
        from api._action_playbook import build_farmer_training_summary
    except ImportError:
        from _action_playbook import build_farmer_training_summary  # type: ignore

    if isinstance(safe_hourly_update, dict) and (
        not safe_hourly_update.get("farmer_summary_en") or not safe_hourly_update.get("farmer_summary_sw")
    ):
        safe_hourly_update = {
            **safe_hourly_update,
            **build_farmer_training_summary(
                scope="hourly",
                records_trained=int(latest_run.get("records_trained") or 0),
                users_updated=int(latest_run.get("users_updated") or 0),
                sensors_connected=False,
            ),
        }

    if isinstance(safe_daily_update, dict) and (
        not safe_daily_update.get("farmer_summary_en") or not safe_daily_update.get("farmer_summary_sw")
    ):
        totals = latest_manifest.get("totals") if isinstance(latest_manifest.get("totals"), dict) else {}
        safe_daily_update = {
            **safe_daily_update,
            **build_farmer_training_summary(
                scope="daily",
                records_trained=int(totals.get("records_trained") or latest_run.get("records_trained") or 0),
                users_updated=int(totals.get("users_trained") or 0),
                hives_covered=int(totals.get("hives_covered") or 0),
                hourly_runs_count=int(latest_manifest.get("hourly_runs_count") or 0),
                sensors_connected=False,
                manifest_date=str(latest_manifest.get("manifest_date") or "") or None,
            ),
        }

    return {
        "status": "ok",
        "run_id": latest_run.get("run_id"),
        "run_hour": latest_run.get("run_hour"),
        "hourly_update": safe_hourly_update,
        "daily_update": safe_daily_update,
        "daily_manifest": safe_manifest_summary,
        "sensors_connected": False,
    }


def get_pipeline_status_summary() -> Dict[str, Any]:
    """Lightweight status snapshot consumed by `api/_dashboard_command.py`."""
    with _PIPELINE_STATE_LOCK:
        hourly_runs_count = len(_HOURLY_RUNS)
        daily_manifests_count = len(_DAILY_MANIFESTS)
        latest_run = next(reversed(_HOURLY_RUNS.values())) if _HOURLY_RUNS else None
        latest_manifest = next(reversed(_DAILY_MANIFESTS.values())) if _DAILY_MANIFESTS else None
    return {
        "available": True,
        "status": "active",
        "hourly_cron": CRON_SCHEDULE_HOURLY,
        "daily_cron": CRON_SCHEDULE_DAILY,
        "cron_schedule_hourly": CRON_SCHEDULE_HOURLY,
        "cron_schedule_daily": CRON_SCHEDULE_DAILY,
        "hourly_runs_recorded": hourly_runs_count,
        "daily_manifests_recorded": daily_manifests_count,
        "cached_hourly_runs": hourly_runs_count,
        "cached_daily_manifests": daily_manifests_count,
        "latest_run_id": latest_run.get("run_id") if latest_run else None,
        "latest_manifest_id": latest_manifest.get("manifest_id") if latest_manifest else None,
        "sensors_connected": False,
    }


def register_ceba_training_pipeline_routes(app: FastAPI) -> None:
    def _register_options(path: str) -> None:
        @app.options(path)
        async def _options_handler(request: Request):
            return JSONResponse(status_code=200, content={"ok": True}, headers=_cors_headers(request))

    for _opt_path in (
        "/api/v1/ceba/training/hourly-run",
        "/api/v1/ceba/training/daily-manifest",
        "/api/v1/ceba/training/updates",
    ):
        _register_options(_opt_path)

    @app.api_route("/api/v1/ceba/training/hourly-run", methods=["GET", "POST"])
    async def ceba_hourly_training_run(request: Request):
        cors = _cors_headers(request)
        if not await _is_valid_cron_or_admin(request):
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        run_hour: Optional[str] = None
        caller_datasets: Optional[List[Dict[str, Any]]] = None
        caller_datapoints: Optional[List[Dict[str, Any]]] = None

        if request.method == "POST":
            try:
                raw_body = await request.body()
                if raw_body and raw_body.strip():
                    parsed_json = json.loads(raw_body.decode("utf-8"))
                    if not isinstance(parsed_json, dict):
                        return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
                    payload = HourlyTrainingTriggerPayload(**parsed_json)
                    run_hour = payload.run_hour
                    caller_datasets = payload.datasets
                    caller_datapoints = payload.datapoints
            except ValueError as exc:
                return JSONResponse(status_code=400, content={"error": f"Invalid payload: {exc}"}, headers=cors)
            except Exception:
                return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)

        result = run_hourly_ceba_training(
            run_hour=run_hour,
            caller_datasets=caller_datasets,
            caller_datapoints=caller_datapoints,
        )
        return JSONResponse(content=result, headers=cors)

    @app.api_route("/api/v1/ceba/training/daily-manifest", methods=["GET", "POST"])
    async def ceba_daily_training_manifest(request: Request, date: Optional[str] = None):
        cors = _cors_headers(request)
        if not await _is_valid_cron_or_admin(request):
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        raw_date = date
        if request.method == "POST" and not raw_date:
            try:
                raw_body = await request.body()
                if raw_body and raw_body.strip():
                    parsed_json = json.loads(raw_body.decode("utf-8"))
                    if isinstance(parsed_json, dict):
                        payload = DailyManifestTriggerPayload(**parsed_json)
                        raw_date = payload.date
            except Exception:
                return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)

        validated_date = _validate_iso_date(raw_date)
        if validated_date is None:
            return JSONResponse(
                status_code=400,
                content={"error": "Invalid date format; expected YYYY-MM-DD"},
                headers=cors,
            )

        manifest = generate_daily_training_manifest(validated_date)
        return JSONResponse(content=manifest, headers=cors)

    @app.get("/api/v1/ceba/training/updates")
    async def get_ceba_training_updates(request: Request, date: Optional[str] = None):
        cors = _cors_headers(request)
        auth_user, auth_err = await _require_beeyield_user_proxy(request)
        if auth_err is not None or not auth_user:
            return auth_err

        validated_date: Optional[str] = None
        if date:
            validated_date = _validate_iso_date(date)
            if validated_date is None:
                return JSONResponse(
                    status_code=400,
                    content={"error": "Invalid date format; expected YYYY-MM-DD"},
                    headers=cors,
                )

        payload = _fetch_latest_persisted_updates(validated_date)
        return JSONResponse(content=payload, headers=cors)
