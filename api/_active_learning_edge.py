"""
Vercel-native BeeYield Active Learning & Closed-Loop Triage API.

Pure stdlib + fastapi + pydantic + httpx ONLY (zero numpy, PIL, cv2, torch,
onnxruntime, scipy, librosa, or ml.* imports) for Vercel serverless safety.

Provides:
  - GET  /api/v1/active-learning/queue    : Owner-scoped active learning queue
  - POST /api/v1/active-learning/verify   : Human-verified ground-truth submission (PRD-08 safe)
  - POST /api/v1/active-learning/enqueue  : Low-confidence (0.35..0.65) sample enqueue
  - record_whatsapp_triage_verdict(...)   : Shared helper for closed-loop WhatsApp triage
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import math
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._acoustic_edge import _beeyield_supabase_creds  # type: ignore
except ImportError:
    from _acoustic_edge import _beeyield_supabase_creds  # type: ignore

try:
    from api._security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.active_learning_edge")

UNTRUSTED_AUTO_PROMOTION_SOURCES = frozenset(
    {"ceba_chat", "beevision", "framesense", "fusion_disagreement", "llm_auto"}
)

VALID_VERDICTS = frozenset(
    {"confirmed", "false_alarm", "unsure", "swarm_confirmed", "abscond_confirmed"}
)

UNCERTAINTY_BAND_LOW = 0.35
UNCERTAINTY_BAND_HIGH = 0.65
BORDERLINE_DISAGREEMENT_MIN = 0.25

_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)

_ACOUSTIC_VERDICT_LABEL_MAP: Dict[str, str] = {
    "swarm_confirmed": "Swarming",
    "abscond_confirmed": "Stressed",
    "confirmed": "Stressed",
    "false_alarm": "Healthy",
    "unsure": "Stressed",
}

_VALID_ACOUSTIC_LABELS = frozenset({"Healthy", "Queenless", "Swarming", "Stressed", "Noise_NonBee"})


def _is_valid_uuid(value: str) -> bool:
    return bool(_UUID_RE.match((value or "").strip()))


def _client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    client = getattr(request, "client", None)
    return str(client.host) if client and getattr(client, "host", None) else "unknown"


def _sanitize_text(value: Any, max_len: int = 500) -> str:
    if value is None:
        return ""
    return str(value).strip()[:max_len]


def _parse_strict_bool(value: Any) -> bool:
    """Parse boolean strictly so strings like 'false', '0', 'no', '' evaluate to False."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        if not math.isfinite(value):
            return False
        return value == 1
    if isinstance(value, str):
        return value.strip().lower() in ("true", "1", "yes", "on")
    return False


def _parse_finite_float(value: Any) -> Tuple[Optional[float], bool]:
    """Parse value into a finite float. Returns (None, True) for None, (None, False) for NaN/Inf/invalid."""
    if value is None or value == "":
        return None, True
    if isinstance(value, bool):
        return None, False
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None, False
    if not math.isfinite(parsed):
        return None, False
    return parsed, True


def _sb_headers(api_key: str, *, prefer: Optional[str] = None) -> Dict[str, str]:
    headers: Dict[str, str] = {
        "apikey": api_key,
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _map_acoustic_label(verdict: str, verified_label: Optional[str] = None) -> str:
    if verified_label:
        cand = verified_label.strip()
        if cand in _VALID_ACOUSTIC_LABELS:
            return cand
        low = cand.lower()
        if "swarm" in low:
            return "Swarming"
        if "queenless" in low:
            return "Queenless"
        if "healthy" in low or "false" in low or "normal" in low:
            return "Healthy"
        if "noise" in low or "non_bee" in low or "non-bee" in low:
            return "Noise_NonBee"
        if "stress" in low or "abscond" in low or "robbing" in low:
            return "Stressed"
    return _ACOUSTIC_VERDICT_LABEL_MAP.get(verdict, "Stressed")


def _normalize_queue_row(row: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize a Supabase `active_learning_samples` row for both snake_case and camelCase consumers."""
    evidence = row.get("evidence_json") if isinstance(row.get("evidence_json"), dict) else {}
    sample_id = str(row.get("sample_id") or "")
    hive_id = str(row.get("hive_id") or "unlinked-hive")
    hive_name = str(evidence.get("hive_name") or row.get("hive_name") or hive_id)
    apiary_id = row.get("apiary_id")
    user_id = str(row.get("user_id") or "")
    predicted_label = str(row.get("predicted_label") or "unknown")
    confidence_raw = row.get("fused_probability")
    confidence = float(confidence_raw) if isinstance(confidence_raw, (int, float)) and math.isfinite(confidence_raw) else 0.0
    captured_at = str(row.get("created_at") or evidence.get("captured_at") or "")
    hive_type = str(row.get("hive_type") or "langstroth")
    lighting_bucket = str(row.get("lighting_bucket") or "noon_glare")
    verification_status = str(row.get("verification_status") or "pending")
    ui_status = "synced" if verification_status in ("confirmed", "false_alarm", "unsure", "farmer_verified") else "pending"
    media_type = str(row.get("media_type") or evidence.get("media_type") or "image")
    wash_per_100 = row.get("alcohol_wash_mites_per_100")
    wash_per_300 = round(float(wash_per_100) * 3.0, 2) if isinstance(wash_per_100, (int, float)) and math.isfinite(wash_per_100) else None
    notes = str(row.get("farmer_notes") or "")

    return {
        # Snake-case DB contract
        "sample_id": sample_id,
        "hive_id": hive_id,
        "apiary_id": apiary_id,
        "user_id": user_id,
        "source": str(row.get("source") or "framesense"),
        "media_type": media_type,
        "predicted_label": predicted_label,
        "fused_probability": round(confidence, 4),
        "disagreement_score": float(row.get("disagreement_score") or 0.0),
        "hive_type": hive_type,
        "lighting_bucket": lighting_bucket,
        "verification_status": verification_status,
        "verified_label": row.get("verified_label"),
        "alcohol_wash_mites_per_100": wash_per_100,
        "farmer_notes": notes,
        "verified_at": row.get("verified_at"),
        "created_at": captured_at,
        "evidence_json": evidence,
        # Camel-case frontend contract (`src/services/activeLearningService.ts`)
        "sampleId": sample_id,
        "hiveId": hive_id,
        "hiveName": hive_name,
        "apiaryId": apiary_id,
        "userId": user_id,
        "predictedLabel": predicted_label,
        "confidence": round(confidence, 4),
        "reason": str(evidence.get("reason") or f"Active learning review ({int(round(confidence * 100))}% confidence)"),
        "capturedAt": captured_at,
        "hiveType": hive_type,
        "lightingBucket": lighting_bucket,
        "status": ui_status,
        "verdict": row.get("verified_label") if row.get("verified_label") in VALID_VERDICTS else None,
        "washMitesPer300Bees": wash_per_300,
        "queenOrEggsSeen": evidence.get("queen_or_eggs_seen"),
        "notes": notes,
    }


async def _read_json_body(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    try:
        raw = await request.body()
        if not raw:
            return {}, None
        # Reject JSON literal NaN/Infinity tokens explicitly by checking parsed payload afterwards
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict):
            return None, "JSON body must be an object"
        return payload, None
    except Exception:
        return None, "Invalid JSON payload"


async def record_whatsapp_triage_verdict(
    *,
    user_id: str,
    phone: Optional[str] = None,
    verdict: str,
    decision_id: Optional[str] = None,
    sample_id: Optional[str] = None,
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    apiary_id: Optional[str] = None,
    has_acoustic: bool = False,
    verified_label: Optional[str] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Persist a closed-loop WhatsApp triage verdict across Supabase tables when configured.

    Gracefully tolerates missing Supabase credentials or partial table errors
    (e.g., schema migrations not yet applied) without raising.
    """
    raw_verdict = str(verdict or "").strip().lower()
    norm_verdict = raw_verdict if raw_verdict in VALID_VERDICTS else "unsure"
    resolved_label = _sanitize_text(verified_label, 120) or norm_verdict
    clean_notes = _sanitize_text(notes, 500)
    clean_uid = _sanitize_text(user_id, 128)
    clean_decision_id = _sanitize_text(decision_id, 128) if decision_id else ""
    clean_sample_id = _sanitize_text(sample_id, 128) if sample_id else ""
    clean_hive_id = _sanitize_text(hive_id, 128) if hive_id else ""
    clean_hive_name = _sanitize_text(hive_name, 128) if hive_name else ""
    clean_apiary_id = _sanitize_text(apiary_id, 128) if apiary_id else ""
    now_iso = datetime.now(timezone.utc).isoformat()

    tables_attempted: List[str] = []
    tables_updated: List[str] = []
    errors: List[str] = []

    base_url, anon_key, service_key = _beeyield_supabase_creds()
    api_key = service_key or anon_key
    if not base_url or not api_key or not clean_uid:
        return {
            "ok": True,
            "verdict": norm_verdict,
            "verified_label": resolved_label,
            "storage_status": "unconfigured",
            "tables_attempted": tables_attempted,
            "tables_updated": tables_updated,
            "errors": errors,
        }

    headers = _sb_headers(api_key, prefer="return=minimal")
    uid_q = quote(clean_uid, safe="")

    async with httpx.AsyncClient(timeout=8.0) as client:
        # 1. fusion_decisions (farmer_verdict, verdict_source="whatsapp", verdict_at)
        # Guard UUID syntax to avoid Postgres 22P02 when ref_id is a TEXT sample_id.
        if clean_decision_id and _is_valid_uuid(clean_decision_id):
            tables_attempted.append("fusion_decisions")
            try:
                resp = await client.patch(
                    f"{base_url}/rest/v1/fusion_decisions?decision_id=eq.{quote(clean_decision_id, safe='')}&user_id=eq.{uid_q}",
                    headers=headers,
                    json={
                        "farmer_verdict": norm_verdict,
                        "verdict_source": "whatsapp",
                        "verdict_at": now_iso,
                    },
                )
                if 200 <= resp.status_code < 300:
                    tables_updated.append("fusion_decisions")
                else:
                    errors.append(f"fusion_decisions:HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"fusion_decisions:{type(exc).__name__}")

        # 2. active_learning_samples (verification_status="farmer_verified", verified_label)
        if clean_sample_id:
            tables_attempted.append("active_learning_samples")
            try:
                patch_body: Dict[str, Any] = {
                    "verification_status": "farmer_verified",
                    "verified_label": resolved_label,
                    "verified_at": now_iso,
                }
                if clean_notes:
                    patch_body["farmer_notes"] = clean_notes
                resp = await client.patch(
                    f"{base_url}/rest/v1/active_learning_samples?sample_id=eq.{quote(clean_sample_id, safe='')}&user_id=eq.{uid_q}",
                    headers=headers,
                    json=patch_body,
                )
                if 200 <= resp.status_code < 300:
                    tables_updated.append("active_learning_samples")
                else:
                    errors.append(f"active_learning_samples:HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"active_learning_samples:{type(exc).__name__}")

        # 3. acoustic_ground_truth_labels (when has_acoustic is True)
        if has_acoustic:
            tables_attempted.append("acoustic_ground_truth_labels")
            try:
                acoustic_label = _map_acoustic_label(norm_verdict, verified_label)
                gt_payload: Dict[str, Any] = {
                    "user_id": clean_uid,
                    "hive_code": clean_hive_name or clean_hive_id or "WhatsApp Hive",
                    "predicted_state": norm_verdict,
                    "verified_label": acoustic_label,
                    "swarm_cells_seen": True if norm_verdict == "swarm_confirmed" else None,
                    "pests_or_robbing_seen": True if norm_verdict == "abscond_confirmed" else None,
                    "feature_vector": [],
                    "model_version": "whatsapp-triage-v1",
                    "triage_notes": clean_notes or f"WhatsApp triage verdict: {norm_verdict}",
                    "consent_for_training": True,
                }
                if clean_hive_id and _is_valid_uuid(clean_hive_id):
                    gt_payload["hive_id"] = clean_hive_id
                resp = await client.post(
                    f"{base_url}/rest/v1/acoustic_ground_truth_labels",
                    headers=headers,
                    json=gt_payload,
                )
                if 200 <= resp.status_code < 300:
                    tables_updated.append("acoustic_ground_truth_labels")
                else:
                    errors.append(f"acoustic_ground_truth_labels:HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"acoustic_ground_truth_labels:{type(exc).__name__}")

        # 4. colony_event_logs (for swarm_confirmed / abscond_confirmed)
        # Strictly aligned with public.colony_event_logs DDL in
        # supabase/migrations/20261219180000_prd15_prd16_framesense_swarm_shadow_triage.sql
        if norm_verdict in ("swarm_confirmed", "abscond_confirmed"):
            tables_attempted.append("colony_event_logs")
            try:
                event_type = "swarm_departed" if norm_verdict == "swarm_confirmed" else "absconding_event"
                note_parts: List[str] = [clean_notes or f"Confirmed via WhatsApp triage ({norm_verdict})"]
                if clean_hive_name:
                    note_parts.append(f"hive_name={clean_hive_name}")
                note_parts.append(f"verdict={norm_verdict}")
                if resolved_label:
                    note_parts.append(f"label={resolved_label}")
                if clean_decision_id:
                    note_parts.append(f"decision_id={clean_decision_id}")
                if clean_sample_id and clean_sample_id != clean_decision_id:
                    note_parts.append(f"sample_id={clean_sample_id}")
                event_payload: Dict[str, Any] = {
                    "user_id": clean_uid,
                    "hive_id": clean_hive_id or "unassigned",
                    "apiary_id": clean_apiary_id or "unassigned",
                    "event_type": event_type,
                    "capture_channel": "whatsapp_button",
                    "observed_at": now_iso,
                    "notes": " | ".join(note_parts)[:1000],
                }
                if event_type == "absconding_event":
                    event_payload["absconding_trigger"] = "unknown"
                resp = await client.post(
                    f"{base_url}/rest/v1/colony_event_logs",
                    headers=headers,
                    json=event_payload,
                )
                if 200 <= resp.status_code < 300:
                    tables_updated.append("colony_event_logs")
                else:
                    errors.append(f"colony_event_logs:HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"colony_event_logs:{type(exc).__name__}")

    if tables_updated:
        storage_status = "persisted" if not errors else "partial"
    elif errors:
        storage_status = "error"
    else:
        storage_status = "no_targets"

    return {
        "ok": True,
        "verdict": norm_verdict,
        "verified_label": resolved_label,
        "storage_status": storage_status,
        "tables_attempted": tables_attempted,
        "tables_updated": tables_updated,
        "errors": errors,
    }


def register_active_learning_routes(app: FastAPI) -> None:
    """Register Vercel-native Active Learning endpoints on the FastAPI app."""

    @app.get("/api/v1/active-learning/queue")
    @app.get("/api/v1/active-learning/queue/")
    async def get_active_learning_queue(
        request: Request,
        status: Optional[str] = None,
        media_type: Optional[str] = None,
        limit: int = 50,
    ):
        cors = strict_cors_headers(request)
        user, auth_err = await require_beeyield_user(request)
        if auth_err is not None or not user:
            return auth_err

        uid = str(user["id"])
        if not check_rate_limit(f"al_queue:{uid}:{_client_ip(request)}", max_requests=60, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"}, headers=cors)

        base_url, anon_key, service_key = _beeyield_supabase_creds()
        api_key = service_key or anon_key
        if not base_url or not api_key:
            return JSONResponse(
                content={"items": [], "total": 0, "storage_status": "unconfigured"},
                headers=cors,
            )

        safe_limit = max(1, min(int(limit or 50), 200))
        query = (
            f"active_learning_samples?user_id=eq.{quote(uid, safe='')}"
            f"&order=created_at.desc&limit={safe_limit}"
        )
        if status:
            clean_status = status.strip().lower()
            if clean_status:
                query += f"&verification_status=eq.{quote(clean_status, safe='')}"

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"{base_url}/rest/v1/{query}",
                    headers=_sb_headers(api_key),
                )
            if resp.status_code >= 400:
                logger.warning("active_learning_samples queue fetch HTTP %s", resp.status_code)
                return JSONResponse(
                    content={"items": [], "total": 0, "storage_status": "unavailable"},
                    headers=cors,
                )
            raw_rows = resp.json()
            rows = raw_rows if isinstance(raw_rows, list) else []
        except Exception as exc:
            logger.warning("active_learning_samples queue fetch failed: %s", exc)
            return JSONResponse(
                content={"items": [], "total": 0, "storage_status": "unavailable"},
                headers=cors,
            )

        normalized = [_normalize_queue_row(r) for r in rows if isinstance(r, dict)]
        if media_type:
            mt = media_type.strip().lower()
            normalized = [item for item in normalized if str(item.get("media_type") or "").lower() == mt]

        return JSONResponse(
            content={
                "items": normalized,
                "total": len(normalized),
                "storage_status": "ok",
            },
            headers=cors,
        )

    @app.post("/api/v1/active-learning/verify")
    @app.post("/api/v1/active-learning/verify/")
    async def verify_active_learning_sample(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await require_beeyield_user(request)
        if auth_err is not None or not user:
            return auth_err

        uid = str(user["id"])
        if not check_rate_limit(f"al_verify:{uid}:{_client_ip(request)}", max_requests=40, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"}, headers=cors)

        body, parse_err = await _read_json_body(request)
        if parse_err or body is None:
            return JSONResponse(status_code=400, content={"detail": parse_err or "Invalid JSON"}, headers=cors)

        sample_id = _sanitize_text(body.get("sample_id") or body.get("sampleId"), 128)
        if not sample_id:
            return JSONResponse(status_code=400, content={"detail": "sample_id is required"}, headers=cors)

        verdict = str(body.get("verdict") or "").strip().lower()
        if verdict not in VALID_VERDICTS:
            return JSONResponse(
                status_code=400,
                content={
                    "detail": f"Invalid verdict. Must be one of: {', '.join(sorted(VALID_VERDICTS))}",
                },
                headers=cors,
            )

        source = _sanitize_text(body.get("source"), 64).lower()
        auto_promote = _parse_strict_bool(body.get("auto_promote")) or _parse_strict_bool(body.get("autoPromote"))
        if auto_promote and (not source or source in UNTRUSTED_AUTO_PROMOTION_SOURCES):
            return JSONResponse(
                status_code=400,
                content={
                    "detail": "PRD-08 anti-hallucination rule: untrusted sources cannot auto-promote samples without human verification",
                },
                headers=cors,
            )

        mites_100_raw = body.get("alcohol_wash_mites_per_100")
        mites_300_raw = (
            body.get("washMitesPer300Bees")
            if body.get("washMitesPer300Bees") is not None
            else body.get("wash_mites_per_300_bees")
        )
        mites_100, ok_100 = _parse_finite_float(mites_100_raw)
        mites_300, ok_300 = _parse_finite_float(mites_300_raw)
        if not ok_100 or not ok_300:
            return JSONResponse(
                status_code=400,
                content={"detail": "Numeric mite count fields must be finite numbers"},
                headers=cors,
            )
        if (mites_100 is not None and mites_100 < 0) or (mites_300 is not None and mites_300 < 0):
            return JSONResponse(
                status_code=400,
                content={"detail": "Mite count fields must be non-negative"},
                headers=cors,
            )
        if mites_100 is None and mites_300 is not None:
            mites_100 = round(mites_300 / 3.0, 2)
        elif mites_300 is None and mites_100 is not None:
            mites_300 = round(mites_100 * 3.0, 2)

        verified_label = _sanitize_text(body.get("verified_label") or body.get("verifiedLabel"), 120) or verdict
        notes = _sanitize_text(body.get("notes") or body.get("farmer_notes"), 500)
        queen_or_eggs_seen = (
            body.get("queen_or_eggs_seen")
            if "queen_or_eggs_seen" in body
            else body.get("queenOrEggsSeen")
        )
        if queen_or_eggs_seen is not None and not isinstance(queen_or_eggs_seen, bool):
            return JSONResponse(
                status_code=400,
                content={"detail": "queen_or_eggs_seen must be a boolean or null"},
                headers=cors,
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        patch_payload: Dict[str, Any] = {
            "verification_status": "farmer_verified",
            "verified_label": verified_label,
            "alcohol_wash_mites_per_100": mites_100,
            "farmer_notes": notes,
            "verified_at": now_iso,
        }

        base_url, anon_key, service_key = _beeyield_supabase_creds()
        api_key = service_key or anon_key
        storage_status = "unconfigured"
        persisted = False

        if base_url and api_key:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.patch(
                        f"{base_url}/rest/v1/active_learning_samples?sample_id=eq.{quote(sample_id, safe='')}&user_id=eq.{quote(uid, safe='')}",
                        headers=_sb_headers(api_key, prefer="return=representation"),
                        json=patch_payload,
                    )
                if 200 <= resp.status_code < 300:
                    try:
                        rows = resp.json()
                    except Exception:
                        rows = None
                    if not isinstance(rows, list) or len(rows) == 0:
                        return JSONResponse(
                            status_code=404,
                            content={"detail": "Active learning sample not found for this account"},
                            headers=cors,
                        )
                    persisted = True
                    storage_status = "persisted"
                else:
                    logger.warning("active_learning verify PATCH HTTP %s", resp.status_code)
                    storage_status = "error"
            except Exception as exc:
                logger.warning("active_learning verify PATCH failed: %s", exc)
                storage_status = "error"

        return JSONResponse(
            content={
                "ok": True,
                "persisted": persisted,
                "storage_status": storage_status,
                "user_id": uid,
                "userId": uid,
                "sample_id": sample_id,
                "sampleId": sample_id,
                "verdict": verdict,
                "verification_status": "farmer_verified",
                "status": "synced" if persisted else "verified_local",
                "verified_label": verified_label,
                "alcohol_wash_mites_per_100": mites_100,
                "washMitesPer300Bees": mites_300,
                "queen_or_eggs_seen": queen_or_eggs_seen,
                "queenOrEggsSeen": queen_or_eggs_seen,
                "notes": notes,
                "source": source or None,
                "verified_at": now_iso,
            },
            headers=cors,
        )

    @app.post("/api/v1/active-learning/enqueue")
    @app.post("/api/v1/active-learning/enqueue/")
    async def enqueue_active_learning_sample(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await require_beeyield_user(request)
        if auth_err is not None or not user:
            return auth_err

        # Strictly trust ONLY JWT user_id — never client-supplied user_id.
        uid = str(user["id"])
        if not check_rate_limit(f"al_enqueue:{uid}:{_client_ip(request)}", max_requests=60, window_seconds=60):
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"}, headers=cors)

        body, parse_err = await _read_json_body(request)
        if parse_err or body is None:
            return JSONResponse(status_code=400, content={"detail": parse_err or "Invalid JSON"}, headers=cors)

        conf_raw = (
            body.get("confidence")
            if body.get("confidence") is not None
            else body.get("fused_probability")
        )
        conf, ok_conf = _parse_finite_float(conf_raw)
        if not ok_conf or conf is None or not (0.0 <= conf <= 1.0):
            return JSONResponse(
                status_code=400,
                content={"detail": "confidence must be a finite float between 0.0 and 1.0"},
                headers=cors,
            )

        disagree_raw = body.get("disagreement_score")
        disagreement, ok_disagree = _parse_finite_float(disagree_raw)
        if not ok_disagree or (disagreement is not None and not (0.0 <= disagreement <= 1.0)):
            return JSONResponse(
                status_code=400,
                content={"detail": "disagreement_score must be a finite float between 0.0 and 1.0"},
                headers=cors,
            )
        disagreement_val = disagreement if disagreement is not None else 0.0

        in_uncertainty_band = UNCERTAINTY_BAND_LOW <= conf <= UNCERTAINTY_BAND_HIGH
        borderline_fusion = disagreement_val >= BORDERLINE_DISAGREEMENT_MIN
        if not (in_uncertainty_band or borderline_fusion):
            return JSONResponse(
                content={
                    "ok": True,
                    "enqueued": False,
                    "reason": "outside_uncertainty_band",
                    "confidence": round(conf, 4),
                    "disagreement_score": round(disagreement_val, 4),
                    "band": [UNCERTAINTY_BAND_LOW, UNCERTAINTY_BAND_HIGH],
                },
                headers=cors,
            )

        sample_id = _sanitize_text(body.get("sample_id") or body.get("sampleId"), 128) or f"al-{uuid.uuid4().hex[:16]}"
        hive_id = _sanitize_text(body.get("hive_id") or body.get("hiveId"), 128) or "unlinked-hive"
        hive_name = _sanitize_text(body.get("hive_name") or body.get("hiveName"), 128) or hive_id
        apiary_id = _sanitize_text(body.get("apiary_id") or body.get("apiaryId"), 128) or None
        hive_type = _sanitize_text(body.get("hive_type") or body.get("hiveType"), 64) or "langstroth"
        lighting_bucket = _sanitize_text(body.get("lighting_bucket") or body.get("lightingBucket"), 64) or "noon_glare"
        source = _sanitize_text(body.get("source"), 64).lower() or "framesense"
        media_type = _sanitize_text(body.get("media_type") or body.get("mediaType"), 32).lower() or "image"
        predicted_label = _sanitize_text(body.get("predicted_label") or body.get("predictedLabel"), 120) or "unknown"
        reason = _sanitize_text(
            body.get("reason"),
            240,
        ) or (
            f"Low-confidence uncertainty band ({round(conf, 3)})"
            if in_uncertainty_band
            else f"Borderline fusion disagreement ({round(disagreement_val, 3)})"
        )

        extra_evidence = body.get("evidence_json") if isinstance(body.get("evidence_json"), dict) else {}
        evidence_json: Dict[str, Any] = {
            **extra_evidence,
            "media_type": media_type,
            "hive_name": hive_name,
            "reason": reason,
            "confidence": round(conf, 4),
        }

        row_payload: Dict[str, Any] = {
            "sample_id": sample_id,
            "user_id": uid,
            "hive_id": hive_id,
            "apiary_id": apiary_id,
            "hive_type": hive_type,
            "lighting_bucket": lighting_bucket,
            "source": source,
            "predicted_label": predicted_label,
            "fused_probability": round(conf, 4),
            "disagreement_score": round(disagreement_val, 4),
            "evidence_json": evidence_json,
            "verification_status": "pending",
        }

        base_url, anon_key, service_key = _beeyield_supabase_creds()
        api_key = service_key or anon_key
        storage_status = "unconfigured"
        persisted = False

        if base_url and api_key:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(
                        f"{base_url}/rest/v1/active_learning_samples",
                        headers=_sb_headers(api_key, prefer="resolution=merge-duplicates,return=representation"),
                        json=row_payload,
                    )
                if 200 <= resp.status_code < 300:
                    persisted = True
                    storage_status = "persisted"
                else:
                    logger.warning("active_learning enqueue POST HTTP %s", resp.status_code)
                    storage_status = "error"
            except Exception as exc:
                logger.warning("active_learning enqueue POST failed: %s", exc)
                storage_status = "error"

        return JSONResponse(
            content={
                "ok": True,
                "enqueued": True,
                "persisted": persisted,
                "storage_status": storage_status,
                "user_id": uid,
                "userId": uid,
                "sample_id": sample_id,
                "sampleId": sample_id,
                "hive_id": hive_id,
                "hiveId": hive_id,
                "hive_name": hive_name,
                "hiveName": hive_name,
                "media_type": media_type,
                "source": source,
                "predicted_label": predicted_label,
                "predictedLabel": predicted_label,
                "confidence": round(conf, 4),
                "fused_probability": round(conf, 4),
                "disagreement_score": round(disagreement_val, 4),
                "verification_status": "pending",
                "status": "pending",
                "reason": reason,
            },
            headers=cors,
        )
