"""
Vercel-native BeeYield Edge Acoustic API Endpoints.

Provides:
  - GET  /api/v1/acoustic/model-status   : Returns active edge model status & verified LOHO benchmark (if checkpoint present)
  - POST /api/v1/acoustic/ground-truth   : Persists physical-inspection verified ground-truth labels for LOHO retraining
  - POST /api/v1/acoustic/ceba-triage    : Multi-modal Ceba AI scientific acoustic triage (Gemini when configured + deterministic scientific fallback)
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

try:
    from api._security_guards import check_rate_limit, strict_cors_headers  # type: ignore
except ImportError:
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.acoustic_edge")

ACOUSTIC_CORS_HEADERS: Dict[str, str] = strict_cors_headers(None)

VALID_VERIFIED_LABELS = {"Healthy", "Queenless", "Swarming", "Stressed", "Noise_NonBee"}
MIN_PROMOTION_LOHO_MACRO_F1 = 0.65
MIN_PROMOTION_BEE_GATE_ROC_AUC = 0.70
MIN_MAGNITUDE_FLATNESS_MEAN = 0.005
MAX_TRIAGE_PROMPT_CHARS = 12000
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
POLLINATION_PAM_STATUS: Dict[str, Any] = {
    "available": True,
    "pam_weights_loaded": False,
    "evidence_tier": "pollination-telemetry",
    "domain_validation_status": "dsp-screening-no-pam-weights",
    "window_sec": 1.0,
    "target_precision": 0.90,
}


def _is_valid_uuid(value: str) -> bool:
    return bool(_UUID_RE.match(value))


def _beeyield_supabase_creds() -> Tuple[str, str, str]:
    url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).rstrip("/")
    anon = (
        os.environ.get("SUPABASE_KEY_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or ""
    ).strip()
    service = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    return url, anon, service


def _load_deployed_ensemble_meta() -> Dict[str, Any]:
    candidates = [
        Path(__file__).resolve().parent.parent / "public" / "models" / "beesound_v3_ensemble.json",
        Path(__file__).resolve().parent.parent / "backend" / "brain" / "beesound_v3_ensemble.json",
    ]
    for path in candidates:
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                loho = data.get("lohoBenchmark") if isinstance(data.get("lohoBenchmark"), dict) else None
                macro_f1 = float(loho.get("macroF1", 0.0)) if loho else 0.0
                quarantined = macro_f1 < MIN_PROMOTION_LOHO_MACRO_F1
                quarantine_reason = (
                    f"LOHO Macro-F1 {macro_f1:.4f} below {MIN_PROMOTION_LOHO_MACRO_F1:.2f} promotion floor"
                    if quarantined
                    else None
                )
                bee_gate = data.get("beeGate") if isinstance(data.get("beeGate"), dict) else None
                gate_roc = float(bee_gate.get("lohoRocAuc", 0.0)) if bee_gate else 0.0
                gate_means = bee_gate.get("scalerMean") if bee_gate else None
                gate_flat_mean = float(gate_means[3]) if isinstance(gate_means, list) and len(gate_means) > 3 else 0.0
                bee_gate_quarantined = bool(
                    bee_gate
                    and (gate_roc < MIN_PROMOTION_BEE_GATE_ROC_AUC or gate_flat_mean < MIN_MAGNITUDE_FLATNESS_MEAN)
                )
                active_engine = (
                    "conditioned-dsp-gaussian-v3"
                    if quarantined
                    else ("cnn2d-edge" if data.get("cnn2d") else "trained-ensemble-json")
                )
                return {
                    "engine": active_engine,
                    "version": "3.0.0-dsp" if quarantined else data.get("version", "3.0.0"),
                    "checkpoint_loaded": not quarantined,
                    "checkpoint_quarantined": quarantined,
                    "quarantine_reason": quarantine_reason,
                    "quarantined_version": data.get("version") if quarantined else None,
                    "loho_benchmark": loho,
                    "bee_gate_benchmark": bee_gate,
                    "bee_gate_quarantined": bee_gate_quarantined,
                    "onnx_model_url": data.get("onnxModelUrl"),
                    "pollination_pam": dict(POLLINATION_PAM_STATUS),
                }
            except Exception as exc:
                logger.warning("Could not parse deployed ensemble artifact %s: %s", path, exc)
    return {
        "engine": "conditioned-dsp-gaussian-v3",
        "version": "3.0.0-dsp",
        "checkpoint_loaded": False,
        "checkpoint_quarantined": False,
        "quarantine_reason": None,
        "quarantined_version": None,
        "loho_benchmark": None,
        "bee_gate_benchmark": None,
        "bee_gate_quarantined": False,
        "onnx_model_url": None,
        "pollination_pam": dict(POLLINATION_PAM_STATUS),
    }


async def _verify_user_jwt(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    cors = strict_cors_headers(request)
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None, JSONResponse(
            status_code=401,
            content={"detail": "Authentication required"},
            headers=cors,
        )

    base_url, anon_key, service_key = _beeyield_supabase_creds()
    if not base_url or not (anon_key or service_key):
        return None, JSONResponse(
            status_code=503,
            content={"detail": "Supabase auth backend not configured"},
            headers=cors,
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{base_url}/auth/v1/user",
            headers={"apikey": anon_key or service_key, "Authorization": f"Bearer {token}"},
        )
        if resp.status_code == 200:
            user_data = resp.json()
            if isinstance(user_data, dict) and user_data.get("id"):
                return user_data, None

    return None, JSONResponse(
        status_code=401,
        content={"detail": "Invalid or expired user session"},
        headers=cors,
    )


async def _call_gemini_acoustic_triage(prompt: str) -> Optional[str]:
    api_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    if not api_key:
        return None
    model = (os.environ.get("GEMINI_MODEL") or "gemini-2.5-flash").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={quote(api_key, safe='')}"
    try:
        async with httpx.AsyncClient(timeout=24.0) as client:
            resp = await client.post(
                url,
                json={
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1800},
                },
            )
            if resp.status_code < 400:
                payload = resp.json()
                candidates = payload.get("candidates") or []
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts") or []
                    text = "".join(str(p.get("text") or "") for p in parts).strip()
                    if text:
                        return text
            else:
                logger.warning(
                    "Gemini acoustic triage returned HTTP %s for model %s: %s",
                    resp.status_code,
                    model,
                    resp.text[:200],
                )
    except Exception as exc:
        logger.warning("Gemini acoustic triage fallback triggered: %s", exc)
    return None


def register_acoustic_edge_routes(app: FastAPI) -> None:
    """Mount Vercel-native edge sound model status, Ceba AI triage, and ground-truth label routes."""

    @app.get("/api/v1/acoustic/model-status")
    async def acoustic_model_status(request: Request):
        return JSONResponse(content=_load_deployed_ensemble_meta(), headers=strict_cors_headers(request))

    @app.post("/api/v1/acoustic/ground-truth")
    async def save_acoustic_ground_truth(request: Request):
        cors = strict_cors_headers(request)
        user_data, err = await _verify_user_jwt(request)
        if err or not user_data:
            return err

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        verified_label = str(body.get("verified_label") or "").strip()
        if verified_label not in VALID_VERIFIED_LABELS:
            return JSONResponse(
                status_code=400,
                content={"detail": f"verified_label must be one of {sorted(VALID_VERIFIED_LABELS)}"},
                headers=cors,
            )

        feature_vector = body.get("feature_vector")
        if not isinstance(feature_vector, list) or len(feature_vector) != 13:
            return JSONResponse(
                status_code=400,
                content={"detail": "feature_vector must be a 13-element numeric array"},
                headers=cors,
            )

        parsed_vector: list[float] = []
        for elem in feature_vector:
            if isinstance(elem, bool) or not isinstance(elem, (int, float)):
                return JSONResponse(
                    status_code=400,
                    content={"detail": "feature_vector must contain 13 finite numeric values"},
                    headers=cors,
                )
            fval = float(elem)
            if not math.isfinite(fval):
                return JSONResponse(
                    status_code=400,
                    content={"detail": "feature_vector must contain 13 finite numeric values"},
                    headers=cors,
                )
            parsed_vector.append(fval)

        uid = str(user_data["id"])
        base_url, _, service_key = _beeyield_supabase_creds()
        if not base_url or not service_key:
            return JSONResponse(
                status_code=503,
                content={"detail": "Supabase service key not configured"},
                headers=cors,
            )

        row: Dict[str, Any] = {
            "user_id": uid,
            "hive_code": str(body.get("hive_code") or "HIVE").strip(),
            "predicted_state": str(body.get("predicted_state") or "Unknown").strip(),
            "predicted_confidence": body.get("predicted_confidence"),
            "verified_label": verified_label,
            "queen_seen": body.get("queen_seen"),
            "eggs_seen": body.get("eggs_seen"),
            "swarm_cells_seen": body.get("swarm_cells_seen"),
            "pests_or_robbing_seen": body.get("pests_or_robbing_seen"),
            "hive_type": body.get("hive_type") or "Langstroth",
            "subspecies": body.get("subspecies") or "apis_mellifera_scutellata",
            "mic_placement": body.get("mic_placement") or "entrance",
            "ambient_temp_c": body.get("ambient_temp_c"),
            "snr_db": body.get("snr_db"),
            "feature_vector": parsed_vector,
            "osbh_ratio": body.get("osbh_ratio"),
            "fundamental_hz": body.get("fundamental_hz"),
            "model_version": str(body.get("model_version") or "3.0.0"),
            "triage_notes": body.get("triage_notes"),
            "consent_for_training": bool(body.get("consent_for_training", True)),
        }
        for fk in ("sound_analysis_id", "hive_id", "apiary_id"):
            raw_fk = body.get(fk)
            if raw_fk is not None and str(raw_fk).strip() != "":
                fk_val = str(raw_fk).strip()
                if not _is_valid_uuid(fk_val):
                    return JSONResponse(
                        status_code=400,
                        content={"detail": f"{fk} must be a valid UUID"},
                        headers=cors,
                    )
                row[fk] = fk_val

        headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        async with httpx.AsyncClient(timeout=12.0) as client:
            ins_resp = await client.post(
                f"{base_url}/rest/v1/acoustic_ground_truth_labels",
                headers=headers,
                json=row,
            )
            if ins_resp.status_code >= 400:
                logger.warning("Failed to store acoustic ground-truth label (%s): %s", ins_resp.status_code, ins_resp.text[:300])
                return JSONResponse(
                    status_code=ins_resp.status_code,
                    content={"detail": "Failed to store ground-truth label"},
                    headers=cors,
                )

            if row.get("sound_analysis_id"):
                await client.patch(
                    f"{base_url}/rest/v1/sound_analyses?id=eq.{quote(row['sound_analysis_id'], safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=headers,
                    json={
                        "ground_truth_label": verified_label,
                        "verified_by_inspection": True,
                        "verified_at": datetime.now(timezone.utc).isoformat(),
                    },
                )

            saved = ins_resp.json()
            return JSONResponse(
                status_code=200,
                content={"ok": True, "record": saved[0] if isinstance(saved, list) and saved else saved},
                headers=cors,
            )

    @app.post("/api/v1/acoustic/ceba-triage")
    async def acoustic_ceba_triage(request: Request):
        cors = strict_cors_headers(request)
        user_data, err = await _verify_user_jwt(request)
        if err or not user_data:
            return err

        uid = str(user_data["id"])
        client_ip = (
            (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
            or (request.client.host if request.client else "unknown")
        )
        if not check_rate_limit(f"acoustic_ceba_triage:{uid}:{client_ip}", max_requests=15, window_seconds=60):
            return JSONResponse(
                status_code=429,
                content={"ok": False, "detail": "Rate limit exceeded; retry in one minute"},
                headers=cors,
            )

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        prompt = str(body.get("prompt") or "").strip()
        if not prompt:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Prompt is required"},
                headers=cors,
            )
        if len(prompt) > MAX_TRIAGE_PROMPT_CHARS:
            return JSONResponse(
                status_code=413,
                content={"ok": False, "detail": f"Prompt exceeds {MAX_TRIAGE_PROMPT_CHARS} character limit"},
                headers=cors,
            )

        ai_text = await _call_gemini_acoustic_triage(prompt)
        if ai_text:
            return JSONResponse(
                status_code=200,
                content={"ok": True, "provider": "gemini", "analysis": ai_text},
                headers=cors,
            )

        return JSONResponse(
            status_code=200,
            content={"ok": False, "provider": "fallback_required", "analysis": None},
            headers=cors,
        )
