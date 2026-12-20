"""
BeeYield Dashboard Command Center & Workspace Sync Router (Standalone FastAPI Backend)
======================================================================================
Mirrors `api/_dashboard_command.py` so both Vercel serverless and standalone
`uvicorn backend/main.py` expose `/api/v1/dashboard/system-status` and
`/api/v1/dashboard/workspace-prefs`.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

try:
    from api._security_guards import require_beeyield_user  # type: ignore
except ImportError:
    try:
        from _security_guards import require_beeyield_user  # type: ignore
    except ImportError:
        require_beeyield_user = None  # type: ignore

from app.core.config import settings
from app.services.image_analysis_service import BEEHEALTH_CLASSES, BEEHEALTH_LIMITATIONS_DISCLOSURE

router = APIRouter()


def _inspect_deployed_artifacts() -> Dict[str, Any]:
    repo_root = Path(__file__).resolve().parents[5]

    # Vision ONNX artifact check
    onnx_candidates = [
        Path(os.getenv("BEEHEALTH_ONNX_PATH", "").strip()) if os.getenv("BEEHEALTH_ONNX_PATH", "").strip() else None,
        repo_root / "backend" / "brain" / "beehealth_v2.onnx",
        repo_root / "ml" / "beehealth_ai" / "artifacts" / "beehealth_v2.onnx",
        repo_root / "public" / "models" / "beehealth_v2.onnx",
    ]
    deployed_onnx = next((p for p in onnx_candidates if p is not None and p.exists() and p.is_file()), None)
    vision_cv_metrics: Optional[Dict[str, Any]] = None
    vision_backbone: Optional[str] = None
    if deployed_onnx is not None:
        meta_file = deployed_onnx.with_suffix(".meta.json")
        if meta_file.exists():
            try:
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
                vision_backbone = meta.get("backbone")
                vision_cv_metrics = meta.get("cv_metrics") or meta.get("overall_oof")
            except Exception:
                vision_cv_metrics = None

    # Acoustic edge artifact check (enforces quarantine floor matching api/_acoustic_edge.py)
    acoustic_candidates = [
        repo_root / "public" / "models" / "beesound_v3_ensemble.json",
        repo_root / "backend" / "brain" / "beesound_v3_ensemble.json",
    ]
    deployed_acoustic = next((p for p in acoustic_candidates if p.exists() and p.is_file()), None)
    acoustic_info: Dict[str, Any] = {
        "engine": "conditioned-dsp-gaussian-v3",
        "version": "3.0.0-dsp",
        "checkpoint_loaded": False,
        "checkpoint_quarantined": False,
        "quarantine_reason": None,
        "loho_benchmark": None,
        "bee_gate_benchmark": None,
        "pollination_pam": {
            "available": True,
            "pam_weights_loaded": False,
            "evidence_tier": "pollination-telemetry",
            "domain_validation_status": "dsp-screening-no-pam-weights",
            "window_sec": 1.0,
            "target_precision": 0.90,
        },
    }
    if deployed_acoustic is not None:
        try:
            adata = json.loads(deployed_acoustic.read_text(encoding="utf-8"))
            loho = adata.get("lohoBenchmark") if isinstance(adata.get("lohoBenchmark"), dict) else {}
            bee_gate = adata.get("beeGate") if isinstance(adata.get("beeGate"), dict) else {}
            loho_f1 = float(loho.get("macroF1") or 0.0) if loho.get("macroF1") is not None else 0.0
            bee_auc = float(bee_gate.get("rocAuc") or 0.0) if bee_gate.get("rocAuc") is not None else None
            scaler_mean = bee_gate.get("scalerMean") if isinstance(bee_gate.get("scalerMean"), list) else []
            flat_mean = float(scaler_mean[3]) if len(scaler_mean) > 3 else None

            reasons = []
            if loho_f1 < 0.65:
                reasons.append(f"loho_macro_f1={loho_f1:.4f} < 0.65")
            if bee_auc is not None and bee_auc < 0.70:
                reasons.append(f"bee_gate_roc_auc={bee_auc:.4f} < 0.70")
            if flat_mean is not None and flat_mean < 0.005:
                reasons.append(f"bee_gate_flatness_mean={flat_mean:.6f} < 0.005")

            if reasons:
                acoustic_info = {
                    **acoustic_info,
                    "checkpoint_loaded": False,
                    "checkpoint_quarantined": True,
                    "quarantine_reason": "; ".join(reasons),
                    "loho_benchmark": loho or None,
                    "bee_gate_benchmark": bee_gate or None,
                }
            else:
                acoustic_info = {
                    **acoustic_info,
                    "engine": "cnn2d-edge" if adata.get("cnn2d") else ("onnx-web" if adata.get("onnxModelUrl") else "trained-ensemble-json"),
                    "version": adata.get("version", "3.0.0"),
                    "checkpoint_loaded": True,
                    "loho_benchmark": loho or None,
                    "bee_gate_benchmark": bee_gate or None,
                }
        except Exception:
            pass

    cdse_configured = bool(
        (os.environ.get("CDSE_CLIENT_ID") or "").strip()
        and (os.environ.get("CDSE_CLIENT_SECRET") or "").strip()
    )

    return {
        "status": "operational",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "vision": {
            "system": "BeeHealthAI",
            "version": "2.0.0",
            "onnx_deployed": deployed_onnx is not None,
            "onnx_filename": deployed_onnx.name if deployed_onnx is not None else None,
            "backbone": vision_backbone,
            "tta_views": 4,
            "class_count": len(BEEHEALTH_CLASSES),
            "verified_cv_metrics": vision_cv_metrics,
            "limitations_disclosure": BEEHEALTH_LIMITATIONS_DISCLOSURE,
        },
        "acoustic": acoustic_info,
        "satellite": {
            "provider": "Copernicus Sentinel-2 L2A (CDSE) + Element84 STAC",
            "cdse_configured": cdse_configured,
            "stac_fallback_ready": True,
            "polygon_grid_endpoint": "/api/v1/satellite/polygon-grid",
        },
        "ceba_training": {
            "available": False,
            "status": "standby",
            "hourly_cron": "0 * * * *",
            "daily_cron": "0 5 * * *",
            "hourly_runs_recorded": 0,
            "daily_manifests_recorded": 0,
            "latest_hourly_update": None,
            "latest_daily_update": None,
            "sensors_connected": False,
        },
        "swarm_governance": {
            "available": False,
            "status": "standby",
            "swarms_count": 0,
            "invariants_valid": True,
            "overall_supervisor": "Chief AI & Engineering Supervisor",
            "governance_endpoint": "/api/v1/swarms/governance",
        },
        "infrastructure": {
            "supabase_configured": bool(settings.SUPABASE_URL and (settings.SUPABASE_ANON_KEY or settings.SUPABASE_KEY or settings.SUPABASE_SERVICE_ROLE_KEY)),
            "cnpg_rw_configured": bool(settings.POSTGRES_RW_DSN),
            "cnpg_ro_configured": bool(settings.POSTGRES_RO_DSN),
            "ml_vision_api_configured": bool(settings.ML_API_URL),
            "ceba_gemini_configured": bool(settings.GEMINI_API_KEY or settings.GOOGLE_API_KEY),
        },
    }


def _supabase_auth_base() -> tuple[str, str]:
    base = (settings.SUPABASE_URL_BEEYIELD or settings.SUPABASE_URL or "").rstrip("/")
    key = (
        settings.SUPABASE_KEY_BEEYIELD
        or settings.SUPABASE_ANON_KEY
        or settings.SUPABASE_KEY
        or settings.SUPABASE_SERVICE_ROLE_KEY
        or ""
    ).strip()
    return base, key


async def _fetch_supabase_user(request: Request) -> tuple[Dict[str, Any], str]:
    auth_header = request.headers.get("Authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required")
    base, api_key = _supabase_auth_base()
    if not base or not api_key:
        raise HTTPException(status_code=503, detail="Supabase auth backend not configured")
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{base}/auth/v1/user",
            headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
        )
        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid or expired user session")
        user_data = resp.json()
        if not isinstance(user_data, dict) or not user_data.get("id"):
            raise HTTPException(status_code=401, detail="Invalid user payload")
        return user_data, token


async def _verify_beeyield_dashboard_user(request: Request) -> tuple[Optional[Dict[str, Any]], Optional[str], Optional[JSONResponse]]:
    if require_beeyield_user is not None:
        user_data, err = await require_beeyield_user(request)
        if err is not None or not user_data:
            return None, None, err
        auth_header = request.headers.get("Authorization") or ""
        token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        return user_data, token, None

    user_data, token = await _fetch_supabase_user(request)
    # Fail closed if standalone security guard module unavailable
    base, _ = _supabase_auth_base()
    srv_key = (getattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "") or "").strip()
    uid = str(user_data.get("id") or "").strip()
    if base and srv_key and uid:
        async with httpx.AsyncClient(timeout=8.0) as client:
            prof = await client.get(
                f"{base}/rest/v1/profiles?id=eq.{uid}&select=beeyield_access,role&limit=1",
                headers={"apikey": srv_key, "Authorization": f"Bearer {srv_key}"},
            )
            rows = prof.json() if prof.status_code == 200 else []
        row = rows[0] if isinstance(rows, list) and rows else {}
        role = str(row.get("role") or "").strip().lower()
        if row.get("beeyield_access") is True or role in {"admin", "super_admin", "superadmin"}:
            return user_data, token, None
    return None, None, JSONResponse(
        status_code=403,
        content={"error": "BeeYield dashboard account required", "code": "BEEYIELD_ACCESS_REQUIRED"},
    )


@router.get("/system-status")
async def get_dashboard_system_status() -> Dict[str, Any]:
    try:
        try:
            from api._dashboard_command import build_dashboard_system_status  # type: ignore
        except ImportError:
            from _dashboard_command import build_dashboard_system_status  # type: ignore
        return build_dashboard_system_status()
    except ImportError:
        return _inspect_deployed_artifacts()


@router.get("/workspace-prefs")
async def get_dashboard_workspace_prefs(request: Request) -> Any:
    user_data, _, err = await _verify_beeyield_dashboard_user(request)
    if err is not None or not user_data:
        return err
    meta = user_data.get("user_metadata") or {}
    prefs = meta.get("beeyield_workspace") if isinstance(meta, dict) else {}
    if not isinstance(prefs, dict):
        prefs = {}
    return {
        "active_apiary_id": prefs.get("active_apiary_id") or "",
        "active_hive_id": prefs.get("active_hive_id") or "",
        "last_active_tab": prefs.get("last_active_tab") or "home",
        "updated_at": prefs.get("updated_at"),
    }


@router.put("/workspace-prefs")
async def update_dashboard_workspace_prefs(request: Request) -> Any:
    user_data, token, err = await _verify_beeyield_dashboard_user(request)
    if err is not None or not user_data or not token:
        return err
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    meta = user_data.get("user_metadata") or {}
    existing = meta.get("beeyield_workspace") if isinstance(meta, dict) else {}
    if not isinstance(existing, dict):
        existing = {}

    updated = {
        "active_apiary_id": str(
            body["active_apiary_id"] if "active_apiary_id" in body else existing.get("active_apiary_id", "")
        ).strip()[:128],
        "active_hive_id": str(
            body["active_hive_id"] if "active_hive_id" in body else existing.get("active_hive_id", "")
        ).strip()[:128],
        "last_active_tab": str(
            body["last_active_tab"] if "last_active_tab" in body else existing.get("last_active_tab", "home")
        ).strip()[:64] or "home",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    base, api_key = _supabase_auth_base()
    saved_remotely = False
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.put(
                f"{base}/auth/v1/user",
                headers={
                    "apikey": api_key,
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
                json={"data": {"beeyield_workspace": updated}},
            )
            saved_remotely = resp.status_code < 400
    except Exception:
        saved_remotely = False

    return {"saved_remotely": saved_remotely, **updated}
