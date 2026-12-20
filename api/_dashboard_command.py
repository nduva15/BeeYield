"""
Vercel-native BeeYield Dashboard Command Center & Workspace Sync API.

Provides:
  - GET /api/v1/dashboard/system-status
      Unified real-time health & provenance snapshot combining:
        * BeeHealthAI v2.0 Vision classifier status (ONNX / verified CV metrics / limitations)
        * BeeSound Edge Acoustic v3/v4 model status (engine / checkpoint / LOHO benchmark)
        * Database, CloudNativePG RW/RO Pooler, ML Vision API, and Ceba AI readiness flags
  - GET /api/v1/dashboard/workspace-prefs
      Returns the authenticated user's synced workspace state (active_apiary_id, active_hive_id, last_active_tab).
  - PUT /api/v1/dashboard/workspace-prefs
      Persists the authenticated user's active apiary/hive/tab selection into Supabase user_metadata
      so the workspace stays synchronized across browsers and devices.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

try:
    from _acoustic_edge import _beeyield_supabase_creds, _load_deployed_ensemble_meta  # type: ignore
except ImportError:
    from api._acoustic_edge import _beeyield_supabase_creds, _load_deployed_ensemble_meta  # type: ignore

try:
    from _image_edge import _load_beehealth_status  # type: ignore
except ImportError:
    from api._image_edge import _load_beehealth_status  # type: ignore

try:
    from api._action_playbook import build_farmer_system_status_summary  # type: ignore
except ImportError:
    from _action_playbook import build_farmer_system_status_summary  # type: ignore

logger = logging.getLogger("beeyield.dashboard_command")

DASHBOARD_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "https://www.beeyield.com",
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-CSRF-Token",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
}

try:
    from api._security_guards import require_beeyield_user, strict_cors_headers as _strict_dash_cors  # type: ignore
except ImportError:
    from _security_guards import require_beeyield_user, strict_cors_headers as _strict_dash_cors  # type: ignore


_DEFAULT_POLLINATION_PAM: Dict[str, Any] = {
    "available": True,
    "pam_weights_loaded": False,
    "evidence_tier": "pollination-telemetry",
    "domain_validation_status": "dsp-screening-no-pam-weights",
    "window_sec": 1.0,
    "target_precision": 0.90,
}


def _load_ceba_training_summary() -> Dict[str, Any]:
    try:
        try:
            from api._ceba_training_pipeline import get_pipeline_status_summary  # type: ignore
        except ImportError:
            from _ceba_training_pipeline import get_pipeline_status_summary  # type: ignore
        raw = get_pipeline_status_summary()
        if isinstance(raw, dict):
            raw_status = raw.get("status")
            available = bool(raw.get("available", raw_status == "active"))
            status = str(raw_status or ("active" if available else "standby"))
            hourly_runs_raw = raw.get("hourly_runs_recorded", raw.get("cached_hourly_runs", 0))
            daily_manifests_raw = raw.get("daily_manifests_recorded", raw.get("cached_daily_manifests", 0))
            hourly_runs = int(hourly_runs_raw) if isinstance(hourly_runs_raw, (int, float)) and not isinstance(hourly_runs_raw, bool) else 0
            daily_manifests = int(daily_manifests_raw) if isinstance(daily_manifests_raw, (int, float)) and not isinstance(daily_manifests_raw, bool) else 0
            hourly_cron = str(raw.get("hourly_cron") or raw.get("cron_schedule_hourly") or "0 * * * *")
            daily_cron = str(raw.get("daily_cron") or raw.get("cron_schedule_daily") or "0 5 * * *")
            return {
                **raw,
                "available": available,
                "status": status,
                "hourly_cron": hourly_cron,
                "daily_cron": daily_cron,
                "cron_schedule_hourly": str(raw.get("cron_schedule_hourly") or hourly_cron),
                "cron_schedule_daily": str(raw.get("cron_schedule_daily") or daily_cron),
                "hourly_runs_recorded": hourly_runs,
                "daily_manifests_recorded": daily_manifests,
                "cached_hourly_runs": int(raw.get("cached_hourly_runs", hourly_runs) if isinstance(raw.get("cached_hourly_runs", hourly_runs), (int, float)) and not isinstance(raw.get("cached_hourly_runs", hourly_runs), bool) else hourly_runs),
                "cached_daily_manifests": int(raw.get("cached_daily_manifests", daily_manifests) if isinstance(raw.get("cached_daily_manifests", daily_manifests), (int, float)) and not isinstance(raw.get("cached_daily_manifests", daily_manifests), bool) else daily_manifests),
                "latest_hourly_update": raw.get("latest_hourly_update"),
                "latest_daily_update": raw.get("latest_daily_update"),
                "sensors_connected": bool(raw.get("sensors_connected", False)),
            }
    except ImportError:
        pass
    except Exception as exc:
        logger.warning("Could not load ceba_training status summary: %s", exc)
    return {
        "available": False,
        "status": "standby",
        "hourly_cron": "0 * * * *",
        "daily_cron": "0 5 * * *",
        "cron_schedule_hourly": "0 * * * *",
        "cron_schedule_daily": "0 5 * * *",
        "hourly_runs_recorded": 0,
        "daily_manifests_recorded": 0,
        "cached_hourly_runs": 0,
        "cached_daily_manifests": 0,
        "latest_hourly_update": None,
        "latest_daily_update": None,
        "sensors_connected": False,
    }


def _load_swarm_governance_summary() -> Dict[str, Any]:
    try:
        try:
            from api._swarm_governance import get_governance_summary  # type: ignore
        except ImportError:
            from _swarm_governance import get_governance_summary  # type: ignore
        summary = get_governance_summary()
        if isinstance(summary, dict):
            return summary
    except ImportError:
        pass
    except Exception as exc:
        logger.warning("Could not load swarm_governance status summary: %s", exc)
    return {
        "available": False,
        "status": "standby",
        "swarms_count": 0,
        "invariants_valid": True,
        "overall_supervisor": "Chief AI & Engineering Supervisor",
        "governance_endpoint": "/api/v1/swarms/governance",
    }


def build_dashboard_system_status() -> Dict[str, Any]:
    """Assemble live AI model, database, and backend readiness metadata (never fabricated)."""
    vision = _load_beehealth_status()
    acoustic = _load_deployed_ensemble_meta()
    sb_url, sb_anon, sb_service = _beeyield_supabase_creds()

    cnpg_rw = bool((os.environ.get("POSTGRES_RW_DSN") or "").strip())
    cnpg_ro = bool((os.environ.get("POSTGRES_RO_DSN") or "").strip())
    ml_api_url = (os.environ.get("ML_API_URL") or "").strip()
    gemini_ready = bool(
        (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    )
    cdse_configured = bool(
        (os.environ.get("CDSE_CLIENT_ID") or "").strip()
        and (os.environ.get("CDSE_CLIENT_SECRET") or "").strip()
    )
    pollination_pam = acoustic.get("pollination_pam")
    if not isinstance(pollination_pam, dict):
        pollination_pam = dict(_DEFAULT_POLLINATION_PAM)

    payload: Dict[str, Any] = {
        "status": "operational",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "vision": {
            "system": vision.get("system", "BeeHealthAI"),
            "version": vision.get("package_version", "2.0.0"),
            "onnx_deployed": bool(vision.get("onnx_deployed")),
            "onnx_filename": vision.get("onnx_filename"),
            "backbone": vision.get("backbone"),
            "tta_views": vision.get("tta_views", 4),
            "class_count": len(vision.get("taxonomy") or []),
            "verified_cv_metrics": vision.get("verified_cv_metrics"),
            "limitations_disclosure": vision.get("limitations_disclosure"),
        },
        "acoustic": {
            "engine": acoustic.get("engine", "conditioned-dsp-gaussian-v3"),
            "version": acoustic.get("version", "3.0.0-dsp"),
            "checkpoint_loaded": bool(acoustic.get("checkpoint_loaded")),
            "checkpoint_quarantined": bool(acoustic.get("checkpoint_quarantined")),
            "quarantine_reason": acoustic.get("quarantine_reason"),
            "loho_benchmark": acoustic.get("loho_benchmark"),
            "bee_gate_benchmark": acoustic.get("bee_gate_benchmark"),
            "pollination_pam": dict(pollination_pam),
        },
        "satellite": {
            "provider": "Copernicus Sentinel-2 L2A (CDSE) + Element84 STAC",
            "cdse_configured": cdse_configured,
            "stac_fallback_ready": True,
            "polygon_grid_endpoint": "/api/v1/satellite/polygon-grid",
        },
        "ceba_training": _load_ceba_training_summary(),
        "swarm_governance": _load_swarm_governance_summary(),
        "infrastructure": {
            "supabase_configured": bool(sb_url and (sb_anon or sb_service)),
            "cnpg_rw_configured": cnpg_rw,
            "cnpg_ro_configured": cnpg_ro,
            "ml_vision_api_configured": bool(ml_api_url),
            "ceba_gemini_configured": gemini_ready,
        },
    }
    farmer_status = build_farmer_system_status_summary(payload)
    payload["farmer_summary_en"] = farmer_status["farmer_summary_en"]
    payload["farmer_summary_sw"] = farmer_status["farmer_summary_sw"]
    return payload


async def _verify_bearer_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    user_data, err = await require_beeyield_user(request)
    if err is not None or not user_data:
        return None, err
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    return {"user": user_data, "token": token}, None


def register_dashboard_command_routes(app: FastAPI) -> None:
    """Mount BeeYield Dashboard Command Center system-status & cross-device workspace sync routes."""

    @app.get("/api/v1/dashboard/system-status")
    @app.get("/api/dashboard/system-status")
    async def dashboard_system_status(request: Request):
        return JSONResponse(content=build_dashboard_system_status(), headers=_strict_dash_cors(request))

    @app.get("/api/v1/dashboard/workspace-prefs")
    @app.get("/api/dashboard/workspace-prefs")
    async def get_workspace_prefs(request: Request):
        cors = _strict_dash_cors(request)
        verified, err = await _verify_bearer_user(request)
        if err or not verified:
            return err
        meta = verified["user"].get("user_metadata") or {}
        prefs = meta.get("beeyield_workspace") if isinstance(meta, dict) else {}
        if not isinstance(prefs, dict):
            prefs = {}
        return JSONResponse(
            content={
                "active_apiary_id": prefs.get("active_apiary_id") or "",
                "active_hive_id": prefs.get("active_hive_id") or "",
                "last_active_tab": prefs.get("last_active_tab") or "home",
                "updated_at": prefs.get("updated_at"),
            },
            headers=cors,
        )

    @app.put("/api/v1/dashboard/workspace-prefs")
    @app.put("/api/dashboard/workspace-prefs")
    async def put_workspace_prefs(request: Request):
        cors = _strict_dash_cors(request)
        verified, err = await _verify_bearer_user(request)
        if err or not verified:
            return err

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        current_meta = verified["user"].get("user_metadata") or {}
        existing = current_meta.get("beeyield_workspace") if isinstance(current_meta, dict) else {}
        if not isinstance(existing, dict):
            existing = {}

        updated_prefs = {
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

        sb_url, sb_anon, sb_service = _beeyield_supabase_creds()
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.put(
                    f"{sb_url}/auth/v1/user",
                    headers={
                        "apikey": sb_anon or sb_service,
                        "Authorization": f"Bearer {verified['token']}",
                        "Content-Type": "application/json",
                    },
                    json={"data": {"beeyield_workspace": updated_prefs}},
                )
                if resp.status_code >= 400:
                    return JSONResponse(
                        status_code=200,
                        content={"saved_remotely": False, **updated_prefs},
                        headers=cors,
                    )
        except Exception as exc:
            logger.warning("Could not persist workspace prefs remotely: %s", exc)
            return JSONResponse(
                status_code=200,
                content={"saved_remotely": False, **updated_prefs},
                headers=cors,
            )

        return JSONResponse(
            content={"saved_remotely": True, **updated_prefs},
            headers=cors,
        )
