"""
BeeYield Per-Hive Satellite Remote Sensing, 3x3 Spatial Microclimate Heatmap &
CEBA AI Hourly Training Ingest / Export API (PRD-08 & PRD-09).

Provides:
  1. GET  /api/v1/satellite/hive-forage?lat=...&lon=...
     - Exact GPS-anchored surrounding crop, orchard, woodland, and water mapping via OpenStreetMap Overpass.
     - Real 3x3 spatial microclimate heatmap (9 GPS points spanning ~1.3 km around the hive) via
       Open-Meteo multi-coordinate batch API (elevation, 2m temp, soil moisture, VPD) — 100% free, real data.
     - Live Copernicus Sentinel-2 L2A (CDSE Statistical API) NDVI (250m & 1.5km), EVI, NDMI, NDWI,
       14-day delta NDVI, cloud cover %, and scene_date when CDSE_CLIENT_ID & CDSE_CLIENT_SECRET are set;
       honestly returns 'awaiting_cdse_credentials' when unconfigured (zero fabricated NDVI values).
  2. POST /api/v1/ceba/training/ingest
     - Deduplicated ingestion of per-user, per-hive hourly weather + soil + AQI + satellite data points
       for automatic CEBA AI training (strictly enforces sensors_connected=False) + optional Supabase sync.
  3. GET  /api/v1/ceba/training/export?format=jsonl&limit=500
     - Exports queued CEBA AI training records as fine-tuning JSONL or JSON.
  4. GET  /api/v1/admin/daily-datapoints-summary
     - Per-user daily/hourly data-point coverage and CEBA AI training queue summary for AdminDashboard.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hmac
import json
import logging
import math
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse
import httpx

try:
    from api._admin_beeyield import (  # noqa: E402
        _allowed_admin_emails,
        _auth_project_candidates,
        _is_admin_user_payload,
        _require_admin_user,
    )
    from api._security_guards import require_beeyield_user, strict_cors_headers  # noqa: E402
    from api._action_playbook import build_satellite_forage_playbook  # noqa: E402
except ImportError:
    from _admin_beeyield import (  # type: ignore # noqa: E402
        _allowed_admin_emails,
        _auth_project_candidates,
        _is_admin_user_payload,
        _require_admin_user,
    )
    from _security_guards import require_beeyield_user, strict_cors_headers  # type: ignore # noqa: E402
    from _action_playbook import build_satellite_forage_playbook  # type: ignore # noqa: E402

logger = logging.getLogger(__name__)

_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_CLOUD_MASK_THRESHOLD_PCT = 40.0
_VALID_DB_SATELLITE_STATUSES = frozenset(
    {"valid", "cloud_masked", "awaiting_pass", "awaiting_cdse_credentials"}
)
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
_SPECTRAL_INDEX_KEYS = frozenset(
    {
        "ndvi_core_250m",
        "ndvi_forage_1500m",
        "ndvi_delta_14d",
        "evi_forage_1500m",
        "ndmi_canopy_moisture",
        "ndwi_surface_water",
        "yellowness_bloom_index",
    }
)
_MAX_HIVES_TRACKED = 10_000
_MAX_VARS_PER_HOUR = 128


def _normalize_db_satellite_status(status: Any) -> str:
    s = str(status or "").strip()
    if s in _VALID_DB_SATELLITE_STATUSES:
        return s
    return "awaiting_cdse_credentials"


def _sanitize_satellite_payload(sat: Any) -> Any:
    """Strip forbidden IoT keys and null out spectral indices unless satellite status is 'valid'."""
    cleaned = _strip_forbidden_sensor_keys(sat)
    if not isinstance(cleaned, dict):
        return cleaned
    status = cleaned.get("status") if "status" in cleaned else cleaned.get("satellite_status")
    if status is not None and str(status).strip() != "valid":
        for k in _SPECTRAL_INDEX_KEYS:
            if k in cleaned:
                cleaned[k] = None
    return cleaned


def _strip_forbidden_sensor_keys(value: Any) -> Any:
    """Recursively strip forbidden IoT sensor keys to enforce BeeYield's zero-sensor contract."""
    if isinstance(value, dict):
        return {
            k: _strip_forbidden_sensor_keys(v)
            for k, v in value.items()
            if str(k).lower() not in _FORBIDDEN_SENSOR_KEYS
        }
    if isinstance(value, list):
        return [_strip_forbidden_sensor_keys(item) for item in value]
    return value


def _safe_clamped_int(value: Any, low: int, high: int) -> int:
    if isinstance(value, bool):
        return low
    try:
        fval = float(value)
        if not math.isfinite(fval):
            return low
        num = int(fval)
    except (TypeError, ValueError, OverflowError):
        return low
    return max(low, min(high, num))


def _beeyield_supabase_service_credentials() -> Tuple[str, str]:
    """Return Supabase REST URL and service-role key (never falling back to anon keys)."""
    sb_url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")
    sb_key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    return sb_url, sb_key


def _derive_forage_dearth_risk(
    ndmi: Optional[float],
    ndvi_delta_14d: Optional[float],
    water_balance_mm: Optional[float],
    soil_moisture_pct: Optional[float] = None,
) -> str:
    """Derive PRD-08 §4 forage dearth risk ('low' | 'moderate' | 'high') from real EO + weather inputs."""
    ndmi_v = float(ndmi) if isinstance(ndmi, (int, float)) and not isinstance(ndmi, bool) and math.isfinite(ndmi) else None
    delta_v = (
        float(ndvi_delta_14d)
        if isinstance(ndvi_delta_14d, (int, float)) and not isinstance(ndvi_delta_14d, bool) and math.isfinite(ndvi_delta_14d)
        else None
    )
    wb_v = (
        float(water_balance_mm)
        if isinstance(water_balance_mm, (int, float)) and not isinstance(water_balance_mm, bool) and math.isfinite(water_balance_mm)
        else None
    )
    sm_v = (
        float(soil_moisture_pct)
        if isinstance(soil_moisture_pct, (int, float)) and not isinstance(soil_moisture_pct, bool) and math.isfinite(soil_moisture_pct)
        else None
    )

    if (
        (ndmi_v is not None and ndmi_v < 0.0)
        or (ndmi_v is not None and ndmi_v < 0.05 and delta_v is not None and delta_v < -0.08)
        or (
            wb_v is not None
            and wb_v < -6.0
            and (
                (sm_v is not None and sm_v < 15.0)
                or (ndmi_v is not None and ndmi_v < 0.05)
                or (delta_v is not None and delta_v < -0.08)
            )
        )
    ):
        return "high"

    if (
        (ndmi_v is not None and ndmi_v < 0.2)
        or (delta_v is not None and delta_v < -0.05)
        or (wb_v is not None and wb_v < -3.0)
    ):
        return "moderate"

    return "low"


async def _verify_bearer_user(request: Request) -> Optional[Dict[str, Any]]:
    """Verify Supabase JWT from Authorization: Bearer <token>. Returns user dict or None."""
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None
    async with httpx.AsyncClient(timeout=10.0) as client:
        for base_url, api_key in _auth_project_candidates():
            try:
                resp = await client.get(
                    f"{base_url}/auth/v1/user",
                    headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and data.get("id"):
                        return data
            except Exception:
                continue
    return None


_ORIG_VERIFY_BEARER_USER = _verify_bearer_user


async def _require_beeyield_sat_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    if _verify_bearer_user is not _ORIG_VERIFY_BEARER_USER:
        user = await _verify_bearer_user(request)
        if not user:
            return None, JSONResponse(
                status_code=401,
                content={"error": "Authentication required"},
                headers=strict_cors_headers(request),
            )
        return user, None
    return await require_beeyield_user(request)


async def _is_valid_cron_or_admin(request: Request) -> bool:
    """Allow Vercel Cron (Bearer CRON_SECRET) or sole verified admin JWT."""
    cron_secret = (os.environ.get("CRON_SECRET") or "").strip()
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if cron_secret and token and hmac.compare_digest(token, cron_secret):
        return True
    _, err_resp = await _require_admin_user(request)
    return err_resp is None


_FORAGE_CACHE: Dict[str, Dict[str, Any]] = {}
_FORAGE_CACHE_TTL_S = 1800  # 30 min cache for landscape/satellite snapshots
_CDSE_TOKEN_CACHE: Dict[str, Any] = {"token": None, "expires_at": 0.0}

# In-memory bounded ledger for live session/serverless aggregation alongside Supabase persistence
_TRAINING_INDEX_LOCK = threading.RLock()
_CEBA_TRAINING_INDEX: Dict[str, Dict[str, Any]] = {}
_USER_SUMMARY_INDEX: Dict[str, Dict[str, Any]] = {}
_CEBA_TRAINED_MODELS: Dict[str, Dict[str, Any]] = {}


def _train_ceba_model_for_user(user_id: str) -> Dict[str, Any]:
    """
    Train/update CEBA AI's per-user pollination & foraging model directly from that user's
    real ingested hourly weather, soil, AQI, and Copernicus Sentinel-2 L2A data points.
    Strictly zero manual file upload and strictly zero fabricated IoT sensor metrics.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    with _TRAINING_INDEX_LOCK:
        user_rows = [v for v in list(_CEBA_TRAINING_INDEX.values()) if v.get("user_id") == user_id]
        prev_model = _CEBA_TRAINED_MODELS.get(user_id) or {}
        next_version = int(prev_model.get("version_num") or 0) + 1

    if not user_rows:
        return prev_model or {
            "user_id": user_id,
            "training_status": "awaiting_user_datapoints",
            "training_mode": "automatic_per_user_zero_upload",
            "version_num": 0,
            "model_version": "ceba-user-v0",
            "trained_samples": 0,
            "last_trained_at": None,
            "sensors_connected": False,
        }

    # Deduplicate by observed_hour for site microclimate calibration while tracking total hive-hours
    by_hour: Dict[str, Dict[str, Any]] = {}
    for r in user_rows:
        obs = str(r.get("observed_hour") or "")
        if obs:
            by_hour[obs] = r
    unique_hours = list(by_hour.values())

    optimal_rows = [r for r in unique_hours if r.get("flight_verdict") == "optimal"]
    opt_temps = [
        float((r.get("weather") or {}).get("temp_c"))
        for r in optimal_rows
        if isinstance((r.get("weather") or {}).get("temp_c"), (int, float))
    ]
    opt_winds = [
        float((r.get("weather") or {}).get("wind_10m_kph"))
        for r in optimal_rows
        if isinstance((r.get("weather") or {}).get("wind_10m_kph"), (int, float))
    ]
    all_winds = [
        float((r.get("weather") or {}).get("wind_10m_kph"))
        for r in unique_hours
        if isinstance((r.get("weather") or {}).get("wind_10m_kph"), (int, float))
    ]
    def _valid_sat_metric(row: Dict[str, Any], key: str) -> Optional[float]:
        sat_obj = row.get("satellite")
        if not isinstance(sat_obj, dict):
            return None
        sat_status = sat_obj.get("status") if "status" in sat_obj else sat_obj.get("satellite_status")
        if sat_status is not None and str(sat_status).strip() != "valid":
            return None
        val = sat_obj.get(key)
        if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val):
            return float(val)
        return None

    ndvi_250_vals = [v for r in unique_hours if (v := _valid_sat_metric(r, "ndvi_core_250m")) is not None]
    ndvi_1500_vals = [v for r in unique_hours if (v := _valid_sat_metric(r, "ndvi_forage_1500m")) is not None]
    evi_vals = [v for r in unique_hours if (v := _valid_sat_metric(r, "evi_forage_1500m")) is not None]
    ndmi_vals = [v for r in unique_hours if (v := _valid_sat_metric(r, "ndmi_canopy_moisture")) is not None]
    bloom_vals = [v for r in unique_hours if (v := _valid_sat_metric(r, "yellowness_bloom_index")) is not None]

    # Estimate daily optimal flight hours normalized to 24h day
    days_observed = max(1, len({str(r.get("report_date") or str(r.get("observed_hour") or "")[:10]) for r in unique_hours}))
    learned_opt_hours = round(len(optimal_rows) / float(days_observed), 1)
    mean_opt_temp = round(sum(opt_temps) / len(opt_temps), 1) if opt_temps else None
    max_opt_wind = round(max(opt_winds), 1) if opt_winds else None
    mean_wind = round(sum(all_winds) / len(all_winds), 1) if all_winds else None

    ndvi_250 = round(sum(ndvi_250_vals) / len(ndvi_250_vals), 4) if ndvi_250_vals else None
    ndvi_1500 = round(sum(ndvi_1500_vals) / len(ndvi_1500_vals), 4) if ndvi_1500_vals else None
    evi_1500 = round(sum(evi_vals) / len(evi_vals), 4) if evi_vals else None
    ndmi = round(sum(ndmi_vals) / len(ndmi_vals), 4) if ndmi_vals else None
    bloom_idx = round(sum(bloom_vals) / len(bloom_vals), 4) if bloom_vals else None

    competing_flora_pct = 20
    if ndvi_1500 is not None:
        if ndvi_1500 >= 0.70:
            competing_flora_pct = 35
        elif ndvi_1500 >= 0.55:
            competing_flora_pct = 28
        elif ndvi_1500 >= 0.35:
            competing_flora_pct = 18
        else:
            competing_flora_pct = 10
        if bloom_idx is not None and bloom_idx >= 0.18:
            competing_flora_pct = min(45, competing_flora_pct + 6)

    hive_mult = 1.0
    if learned_opt_hours < 4.5:
        hive_mult += 0.25
    elif learned_opt_hours < 6.0:
        hive_mult += 0.12
    if ndvi_1500 is not None and ndvi_1500 >= 0.65:
        hive_mult += 0.10
    hive_mult = round(max(0.90, min(1.45, hive_mult)), 2)

    spacing_factor = 1.0
    if (mean_wind or 0) >= 20 or learned_opt_hours < 5.0:
        spacing_factor = 0.80
    elif competing_flora_pct >= 32:
        spacing_factor = 0.85

    trained = {
        "user_id": user_id,
        "training_status": "trained",
        "training_mode": "automatic_per_user_zero_upload",
        "version_num": next_version,
        "model_version": f"ceba-user-v{next_version}",
        "trained_samples": len(user_rows),
        "unique_hours_observed": len(unique_hours),
        "days_observed": days_observed,
        "last_trained_at": now_iso,
        "learned_optimal_flight_hours": learned_opt_hours,
        "learned_temp_sweet_spot_c": mean_opt_temp,
        "learned_wind_threshold_kph": max_opt_wind,
        "learned_ndvi_250m": ndvi_250,
        "learned_ndvi_1500m": ndvi_1500,
        "learned_evi": evi_1500,
        "learned_ndmi": ndmi,
        "learned_bloom_index": bloom_idx,
        "learned_competing_flora_pct": competing_flora_pct,
        "learned_hive_density_multiplier": hive_mult,
        "learned_pad_spacing_factor": spacing_factor,
        "sensors_connected": False,
    }
    with _TRAINING_INDEX_LOCK:
        _CEBA_TRAINED_MODELS[user_id] = trained
    return trained


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def _circle_polygon_wgs84(lat: float, lon: float, radius_m: float, vertices: int = 16) -> List[List[float]]:
    """Build a closed GeoJSON Polygon ring around (lat, lon) in WGS84."""
    d_lat = radius_m / 111320.0
    cos_lat = max(0.1, math.cos(math.radians(lat)))
    d_lon = radius_m / (111320.0 * cos_lat)
    ring: List[List[float]] = []
    for i in range(vertices):
        ang = (2.0 * math.pi * i) / vertices
        ring.append([round(lon + d_lon * math.cos(ang), 6), round(lat + d_lat * math.sin(ang), 6)])
    ring.append(ring[0])
    return ring


def _build_spatial_grid_coords(lat: float, lon: float, step_deg: float = 0.012) -> List[Dict[str, Any]]:
    """Build a 3x3 GPS spatial grid (~1.3 km spacing) centered on the exact hive coordinates."""
    labels = [
        ("NW", 1, -1), ("N", 1, 0), ("NE", 1, 1),
        ("W", 0, -1), ("Hive", 0, 0), ("E", 0, 1),
        ("SW", -1, -1), ("S", -1, 0), ("SE", -1, 1),
    ]
    cells: List[Dict[str, Any]] = []
    for label, d_lat_i, d_lon_i in labels:
        cells.append({
            "cell": label,
            "latitude": round(lat + d_lat_i * step_deg, 5),
            "longitude": round(lon + d_lon_i * step_deg, 5),
        })
    return cells


def _fetch_open_meteo_spatial_heatmap(lat: float, lon: float) -> List[Dict[str, Any]]:
    """Fetch real 3x3 spatial microclimate grid (elevation, temp, VPD, soil moisture) via Open-Meteo batch API."""
    cells = _build_spatial_grid_coords(lat, lon)
    lats_param = ",".join(str(c["latitude"]) for c in cells)
    lons_param = ",".join(str(c["longitude"]) for c in cells)
    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lats_param}&longitude={lons_param}"
        "&current=temperature_2m,relative_humidity_2m,vapour_pressure_deficit,wind_speed_10m"
        "&hourly=soil_moisture_3_to_9cm,soil_temperature_6cm&forecast_days=1&timezone=auto"
    )
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "BeeYield/1.0 (https://www.beeyield.com; info@beeyield.com)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        items = raw if isinstance(raw, list) else [raw]
        result: List[Dict[str, Any]] = []
        for idx, meta in enumerate(cells):
            node = items[idx] if idx < len(items) else {}
            cur = node.get("current") or {}
            hourly = node.get("hourly") or {}
            moist_arr = hourly.get("soil_moisture_3_to_9cm") or []
            stemp_arr = hourly.get("soil_temperature_6cm") or []
            soil_moist = moist_arr[0] if moist_arr and isinstance(moist_arr[0], (int, float)) else None
            soil_temp = stemp_arr[0] if stemp_arr and isinstance(stemp_arr[0], (int, float)) else None
            result.append({
                "cell": meta["cell"],
                "latitude": meta["latitude"],
                "longitude": meta["longitude"],
                "elevation_m": round(node["elevation"]) if isinstance(node.get("elevation"), (int, float)) else None,
                "temp_c": round(cur["temperature_2m"], 1) if isinstance(cur.get("temperature_2m"), (int, float)) else None,
                "humidity_pct": round(cur["relative_humidity_2m"]) if isinstance(cur.get("relative_humidity_2m"), (int, float)) else None,
                "vpd_kpa": round(cur["vapour_pressure_deficit"], 2) if isinstance(cur.get("vapour_pressure_deficit"), (int, float)) else None,
                "wind_kph": round(cur["wind_speed_10m"], 1) if isinstance(cur.get("wind_speed_10m"), (int, float)) else None,
                "soil_moisture_pct": round(soil_moist * 100.0, 1) if soil_moist is not None else None,
                "soil_temp_6cm_c": round(soil_temp, 1) if soil_temp is not None else None,
            })
        return result
    except Exception:
        return []


def _get_cdse_access_token() -> Tuple[Optional[str], Optional[str]]:
    client_id = (os.environ.get("CDSE_CLIENT_ID") or "").strip()
    client_secret = (os.environ.get("CDSE_CLIENT_SECRET") or "").strip()
    if not client_id or not client_secret:
        return None, "missing_env_vars"
    now = time.time()
    if _CDSE_TOKEN_CACHE["token"] and now < _CDSE_TOKEN_CACHE["expires_at"] - 30:
        return _CDSE_TOKEN_CACHE["token"], None

    body = urllib.parse.urlencode({
        "grant_type": "client_credentials",
        "client_id": client_id,
        "client_secret": client_secret,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        token = data.get("access_token")
        expires_in = int(data.get("expires_in", 300))
        if token:
            _CDSE_TOKEN_CACHE["token"] = token
            _CDSE_TOKEN_CACHE["expires_at"] = now + expires_in
            return token, None
        return None, "empty_token"
    except Exception as exc:
        return None, f"auth_error: {exc}"


def _fetch_cdse_sentinel2_stats(lat: float, lon: float) -> Dict[str, Any]:
    """
    Query Copernicus Data Space Ecosystem (CDSE) Sentinel-2 L2A Statistical API
    for cloud-masked NDVI, EVI, NDMI, NDWI, and yellowness bloom index over 250m & 1500m rings.
    Returns honest status without ever fabricating NDVI values.
    """
    token, token_err = _get_cdse_access_token()
    if not token:
        return {
            "satellite_status": "awaiting_cdse_credentials" if token_err == "missing_env_vars" else "cdse_auth_failed",
            "satellite_error": None if token_err == "missing_env_vars" else token_err,
            "satellite_scene_date": None,
            "scene_age_days": None,
            "cloud_cover_pct": None,
            "ndvi_core_250m": None,
            "ndvi_forage_1500m": None,
            "ndvi_delta_14d": None,
            "evi_forage_1500m": None,
            "ndmi_canopy_moisture": None,
            "ndwi_surface_water": None,
            "yellowness_bloom_index": None,
        }

    evalscript = """
    //VERSION=3
    function setup() {
      return {
        input: [{ bands: ["B02", "B03", "B04", "B08", "B11", "SCL", "dataMask"] }],
        output: [
          { id: "indices", bands: 5, sampleType: "FLOAT32" },
          { id: "dataMask", bands: 1 }
        ]
      };
    }
    function evaluatePixel(s) {
      const isCloud = (s.SCL === 3 || s.SCL === 8 || s.SCL === 9 || s.SCL === 10 || s.SCL === 11);
      const valid = s.dataMask === 1 && !isCloud ? 1 : 0;
      const ndvi = (s.B08 - s.B04) / (s.B08 + s.B04 + 1e-6);
      const evi = 2.5 * (s.B08 - s.B04) / (s.B08 + 6.0 * s.B04 - 7.5 * s.B02 + 1.0 + 1e-6);
      const ndmi = (s.B08 - s.B11) / (s.B08 + s.B11 + 1e-6);
      const ndwi = (s.B03 - s.B08) / (s.B03 + s.B08 + 1e-6);
      const yellowness = (s.B03 + s.B04 - 2.0 * s.B02) / (s.B03 + s.B04 + s.B02 + 1e-6);
      return { indices: [ndvi, evi, ndmi, ndwi, yellowness], dataMask: [valid] };
    }
    """

    now_utc = datetime.now(timezone.utc)
    from_iso = (now_utc - timedelta(days=21)).strftime("%Y-%m-%dT00:00:00Z")
    to_iso = now_utc.strftime("%Y-%m-%dT23:59:59Z")

    def _query_ring(radius_m: float) -> Optional[List[Dict[str, Any]]]:
        payload = {
            "input": {
                "bounds": {"geometry": {"type": "Polygon", "coordinates": [_circle_polygon_wgs84(lat, lon, radius_m)]}},
                "data": [{"type": "sentinel-2-l2a", "dataFilter": {"maxCloudCoverage": 80}}],
            },
            "aggregation": {
                "timeRange": {"from": from_iso, "to": to_iso},
                "aggregationInterval": {"of": "P7D"},
                "evalscript": evalscript,
                "width": 64,
                "height": 64,
            },
        }
        req = urllib.request.Request(
            "https://sh.dataspace.copernicus.eu/api/v1/statistics",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=14) as resp:
                return json.loads(resp.read().decode("utf-8")).get("data") or []
        except Exception:
            return None

    def _extract_ring_stats(intervals: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
        if not intervals:
            return {
                "has_passes": False,
                "latest_is_clear": False,
                "latest_cloud_pct": None,
                "latest_vals": None,
                "last_clear_date": None,
                "delta_14d": None,
            }
        ordered = sorted(
            [row for row in intervals if isinstance(row, dict)],
            key=lambda row: str((row.get("interval") or {}).get("to") or ""),
        )
        all_passes: List[Tuple[Optional[str], float, bool]] = []
        clear_entries: List[Tuple[Optional[str], Dict[str, Optional[float]], float]] = []
        for row in ordered:
            bands = (row.get("outputs") or {}).get("indices", {}).get("bands") or {}
            b0 = (bands.get("B0") or {}).get("stats") or {}
            mean_ndvi = b0.get("mean")
            sample_cnt = b0.get("sampleCount") or 0
            no_data = b0.get("noDataCount") or 0
            if sample_cnt <= 0:
                continue
            row_date = str((row.get("interval") or {}).get("to") or "")[:10] or None
            cloud_pct = round(max(0.0, min(100.0, (float(no_data) / float(sample_cnt)) * 100.0)), 1)
            has_valid_ndvi = isinstance(mean_ndvi, (int, float)) and not math.isnan(mean_ndvi) and sample_cnt > no_data
            is_clear = has_valid_ndvi and cloud_pct <= _CLOUD_MASK_THRESHOLD_PCT
            all_passes.append((row_date, cloud_pct, is_clear))
            if is_clear:
                def _band_mean(b_key: str, _bands: Dict[str, Any] = bands) -> Optional[float]:
                    val = ((_bands.get(b_key) or {}).get("stats") or {}).get("mean")
                    return round(float(val), 4) if isinstance(val, (int, float)) and not math.isnan(val) else None

                clear_entries.append((
                    row_date,
                    {
                        "ndvi": round(float(mean_ndvi), 4),
                        "evi": _band_mean("B1"),
                        "ndmi": _band_mean("B2"),
                        "ndwi": _band_mean("B3"),
                        "yellowness": _band_mean("B4"),
                    },
                    cloud_pct,
                ))

        if not all_passes:
            return {
                "has_passes": False,
                "latest_is_clear": False,
                "latest_cloud_pct": None,
                "latest_vals": None,
                "last_clear_date": None,
                "delta_14d": None,
            }

        _, latest_cloud_pct, latest_is_clear = all_passes[-1]
        last_clear_date = clear_entries[-1][0] if clear_entries else None
        if latest_is_clear and clear_entries:
            latest_vals = clear_entries[-1][1]
            delta_14d = (
                round(float(latest_vals["ndvi"]) - float(clear_entries[0][1]["ndvi"]), 4)
                if len(clear_entries) >= 2 and latest_vals.get("ndvi") is not None and clear_entries[0][1].get("ndvi") is not None
                else None
            )
            return {
                "has_passes": True,
                "latest_is_clear": True,
                "latest_cloud_pct": latest_cloud_pct,
                "latest_vals": latest_vals,
                "last_clear_date": last_clear_date,
                "delta_14d": delta_14d,
            }

        return {
            "has_passes": True,
            "latest_is_clear": False,
            "latest_cloud_pct": latest_cloud_pct,
            "latest_vals": None,
            "last_clear_date": last_clear_date,
            "delta_14d": None,
        }

    with ThreadPoolExecutor(max_workers=2) as ring_pool:
        f_core = ring_pool.submit(_query_ring, 250.0)
        f_forage = ring_pool.submit(_query_ring, 1500.0)
        core_raw = f_core.result()
        forage_raw = f_forage.result()

    core_info = _extract_ring_stats(core_raw)
    forage_info = _extract_ring_stats(forage_raw)

    def _compute_age_days(scene_date_str: Optional[str]) -> Optional[int]:
        if not scene_date_str:
            return None
        try:
            dt = datetime.strptime(scene_date_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            return max(0, (now_utc - dt).days)
        except ValueError:
            return None

    if not forage_info["has_passes"] and not core_info["has_passes"]:
        return {
            "satellite_status": "awaiting_pass",
            "satellite_scene_date": None,
            "scene_age_days": None,
            "cloud_cover_pct": None,
            "ndvi_core_250m": None,
            "ndvi_forage_1500m": None,
            "ndvi_delta_14d": None,
            "evi_forage_1500m": None,
            "ndmi_canopy_moisture": None,
            "ndwi_surface_water": None,
            "yellowness_bloom_index": None,
        }

    primary_info = forage_info if forage_info["has_passes"] else core_info
    if not primary_info["latest_is_clear"]:
        last_clear_date = forage_info["last_clear_date"] or core_info["last_clear_date"]
        latest_cloud = (
            forage_info["latest_cloud_pct"]
            if forage_info["latest_cloud_pct"] is not None
            else core_info["latest_cloud_pct"]
        )
        return {
            "satellite_status": "cloud_masked",
            "satellite_scene_date": last_clear_date,
            "scene_age_days": _compute_age_days(last_clear_date),
            "cloud_cover_pct": latest_cloud,
            "ndvi_core_250m": None,
            "ndvi_forage_1500m": None,
            "ndvi_delta_14d": None,
            "evi_forage_1500m": None,
            "ndmi_canopy_moisture": None,
            "ndwi_surface_water": None,
            "yellowness_bloom_index": None,
        }

    core_vals = core_info["latest_vals"]
    forage_vals = forage_info["latest_vals"]
    scene_date = forage_info["last_clear_date"] or core_info["last_clear_date"]
    primary_vals = forage_vals or core_vals or {}
    return {
        "satellite_status": "valid",
        "satellite_scene_date": scene_date,
        "scene_age_days": _compute_age_days(scene_date),
        "cloud_cover_pct": (
            forage_info["latest_cloud_pct"]
            if forage_info["latest_cloud_pct"] is not None
            else core_info["latest_cloud_pct"]
        ),
        "ndvi_core_250m": core_vals["ndvi"] if core_vals else None,
        "ndvi_forage_1500m": forage_vals["ndvi"] if forage_vals else None,
        "ndvi_delta_14d": forage_info["delta_14d"] if forage_info["delta_14d"] is not None else core_info["delta_14d"],
        "evi_forage_1500m": primary_vals.get("evi"),
        "ndmi_canopy_moisture": primary_vals.get("ndmi"),
        "ndwi_surface_water": primary_vals.get("ndwi"),
        "yellowness_bloom_index": primary_vals.get("yellowness"),
    }


def _classify_osm_feature(tags: Dict[str, Any]) -> Optional[Dict[str, str]]:
    landuse = str(tags.get("landuse") or "").lower()
    natural = str(tags.get("natural") or "").lower()
    waterway = str(tags.get("waterway") or "").lower()
    crop = str(tags.get("crop") or tags.get("trees") or "").strip()

    if landuse in ("orchard", "vineyard", "farmland", "plant_nursery", "allotments", "greenhouse_horticulture"):
        label = crop.title() if crop else landuse.replace("_", " ").title()
        return {"category": "crop", "label": label, "source_tag": landuse}
    if landuse in ("meadow", "grass", "flowerbed", "pasture") or natural in ("grassland", "heath", "meadow"):
        return {"category": "forage_meadow", "label": (landuse or natural).replace("_", " ").title(), "source_tag": landuse or natural}
    if landuse in ("forest",) or natural in ("wood", "scrub", "tree_row", "heath"):
        label = crop.title() if crop else (landuse or natural).replace("_", " ").title()
        return {"category": "woodland", "label": label, "source_tag": landuse or natural}
    if natural in ("water", "wetland", "spring") or waterway in ("river", "stream", "canal", "ditch", "drain") or landuse == "reservoir":
        return {"category": "water", "label": (waterway or natural or landuse).replace("_", " ").title(), "source_tag": waterway or natural or landuse}
    return None


def _fetch_osm_forage_ring(lat: float, lon: float, radius_m: int = 1500) -> Dict[str, Any]:
    """Query OpenStreetMap Overpass for real crops, orchards, woodland, and water around exact GPS."""
    query = f"""
    [out:json][timeout:8];
    (
      way["landuse"~"farmland|orchard|vineyard|forest|meadow|grass|reservoir|plant_nursery"](around:{radius_m},{lat:.5f},{lon:.5f});
      way["natural"~"wood|scrub|grassland|water|wetland"](around:{radius_m},{lat:.5f},{lon:.5f});
      way["waterway"~"river|stream|canal"](around:{radius_m},{lat:.5f},{lon:.5f});
      relation["landuse"~"farmland|orchard|forest|meadow"](around:{radius_m},{lat:.5f},{lon:.5f});
    );
    out center 60;
    """
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    endpoints = [
        "https://overpass-api.de/api/interpreter",
    ]
    features: List[Dict[str, Any]] = []
    counts = {"crop": 0, "forage_meadow": 0, "woodland": 0, "water": 0}
    last_exc: Optional[Exception] = None
    raw: Optional[Dict[str, Any]] = None
    for endpoint in endpoints:
        req = urllib.request.Request(
            endpoint,
            data=data,
            headers={
                "User-Agent": "BeeYield/1.0 (https://www.beeyield.com; info@beeyield.com)",
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            break
        except Exception as exc:
            last_exc = exc
            continue
    try:
        if raw is None:
            raise last_exc or RuntimeError("All Overpass mirrors unavailable")
        for el in raw.get("elements", []):
            tags = el.get("tags") or {}
            cls = _classify_osm_feature(tags)
            if not cls:
                continue
            center = el.get("center") or {}
            f_lat = center.get("lat") if isinstance(center.get("lat"), (int, float)) else el.get("lat")
            f_lon = center.get("lon") if isinstance(center.get("lon"), (int, float)) else el.get("lon")
            if not isinstance(f_lat, (int, float)) or not isinstance(f_lon, (int, float)):
                continue
            dist = round(_haversine_m(lat, lon, float(f_lat), float(f_lon)))
            bearing = round(_bearing_deg(lat, lon, float(f_lat), float(f_lon)))
            counts[cls["category"]] += 1
            features.append({
                "id": str(el.get("id", len(features))),
                "name": tags.get("name") or cls["label"],
                "category": cls["category"],
                "label": cls["label"],
                "latitude": round(float(f_lat), 5),
                "longitude": round(float(f_lon), 5),
                "distance_m": dist,
                "bearing_deg": bearing,
                "ring": "core_250m" if dist <= 250 else "forage_1500m",
            })
        features.sort(key=lambda item: item["distance_m"])
        total_veg = max(1, counts["crop"] + counts["forage_meadow"] + counts["woodland"])
        has_osm = len(features) > 0
        return {
            "osm_status": "live" if has_osm else "sparse_osm_coverage",
            "features": features[:40],
            "counts": counts,
            "cropland_share_pct": round((counts["crop"] / total_veg) * 100.0, 1) if has_osm else None,
            "woodland_forage_pct": round(((counts["woodland"] + counts["forage_meadow"]) / total_veg) * 100.0, 1) if has_osm else None,
        }
    except Exception as exc:
        return {
            "osm_status": "unavailable",
            "osm_error": str(exc),
            "features": [],
            "counts": counts,
            "cropland_share_pct": None,
            "woodland_forage_pct": None,
        }


def register_satellite_hourly_routes(app: FastAPI) -> None:
    def _register_options(path: str) -> None:
        @app.options(path)
        async def _options_handler(request: Request):
            return JSONResponse(status_code=200, content={"ok": True}, headers=strict_cors_headers(request))

    for _opt_path in (
        "/api/v1/satellite/hive-forage",
        "/api/v1/ceba/training/ingest",
        "/api/v1/ceba/training/export",
        "/api/v1/admin/daily-datapoints-summary",
        "/api/v1/ceba/training/daily-sync",
        "/api/v1/ceba/training/train-now",
        "/api/v1/ceba/trained-profile",
        "/api/v1/ceba/training/reports",
        "/api/v1/ceba/user-day-datapoints",
    ):
        _register_options(_opt_path)

    @app.get("/api/v1/satellite/hive-forage")
    async def get_hive_satellite_forage(request: Request, lat: float, lon: float):
        cors = strict_cors_headers(request)
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            return JSONResponse(status_code=400, content={"error": "Invalid GPS coordinates"}, headers=cors)

        lat_r = round(lat, 5)
        lon_r = round(lon, 5)
        cache_key = f"{lat_r},{lon_r}"
        now = time.time()

        cached = _FORAGE_CACHE.get(cache_key)
        if cached and (now - cached["ts"]) < _FORAGE_CACHE_TTL_S:
            cached_data = dict(cached["data"])
            if "action_playbook" not in cached_data:
                cached_data["action_playbook"] = build_satellite_forage_playbook(cached_data)
            return JSONResponse(
                content=cached_data,
                headers={**cors, "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600"},
            )

        with ThreadPoolExecutor(max_workers=3) as pool:
            f_osm = pool.submit(_fetch_osm_forage_ring, lat_r, lon_r, 1500)
            f_sat = pool.submit(_fetch_cdse_sentinel2_stats, lat_r, lon_r)
            f_heat = pool.submit(_fetch_open_meteo_spatial_heatmap, lat_r, lon_r)
            sat = f_sat.result()
            spatial_heatmap = f_heat.result()
            try:
                osm = f_osm.result(timeout=2.8)
            except Exception:
                osm = {
                    "osm_status": "unavailable",
                    "features": [],
                    "counts": {"crop": 0, "forage_meadow": 0, "woodland": 0, "water": 0},
                    "cropland_share_pct": None,
                    "woodland_forage_pct": None,
                }

        payload = {
            "latitude": lat_r,
            "longitude": lon_r,
            "rings_m": [250, 1500, 3000],
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "satellite_provider": "Copernicus Sentinel-2 L2A (CDSE)",
            **sat,
            "forage_map_provider": "OpenStreetMap Overpass Land-Use (Exact GPS)",
            "osm_status": osm["osm_status"],
            "cropland_share_pct": osm["cropland_share_pct"],
            "woodland_forage_pct": osm["woodland_forage_pct"],
            "feature_counts": osm["counts"],
            "features": osm["features"],
            "spatial_heatmap": spatial_heatmap,
            "sensors_connected": False,
        }
        payload["action_playbook"] = build_satellite_forage_playbook(payload)

        if len(_FORAGE_CACHE) > 200:
            _FORAGE_CACHE.clear()
        _FORAGE_CACHE[cache_key] = {"ts": now, "data": payload}

        return JSONResponse(
            content=payload,
            headers={**cors, "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600"},
        )

    @app.post("/api/v1/ceba/training/ingest")
    async def ingest_ceba_hourly_training(request: Request):
        cors = strict_cors_headers(request)
        auth_user, auth_err = await _require_beeyield_sat_user(request)
        if auth_err is not None or not auth_user:
            return auth_err

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        is_admin = _is_admin_user_payload(auth_user)
        user_id = str(body.get("user_id") or auth_user["id"]).strip() if is_admin else str(auth_user["id"]).strip()
        user_email = (
            str(body.get("user_email") or auth_user.get("email") or "").strip()
            if is_admin
            else str(auth_user.get("email") or body.get("user_email") or "").strip()
        )
        apiary_id = str(body.get("apiary_id") or body.get("apiary_name") or "default").strip()
        apiary_name = str(body.get("apiary_name") or "").strip()
        report_date = str(body.get("report_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")).strip()[:10]
        points = body.get("datapoints")
        if not user_id or not isinstance(points, list) or len(points) == 0:
            return JSONResponse(
                status_code=400,
                content={"error": "user_id and non-empty datapoints[] required"},
                headers=cors,
            )

        ingested = 0
        now_iso = datetime.now(timezone.utc).isoformat()
        hive_ids = set()
        measured_vars_sum = 0

        for pt in points[:240]:
            if not isinstance(pt, dict):
                continue
            hive_id = str(pt.get("hive_id") or "default").strip()
            obs_hour = str(pt.get("observed_hour") or "").strip()
            if not obs_hour:
                continue
            dedup_key = f"{user_id}:{hive_id}:{obs_hour}"
            hive_ids.add(hive_id)
            raw_mv = pt.get("measured_variables_count")
            mv_count = (
                _safe_clamped_int(raw_mv, 1, _MAX_VARS_PER_HOUR)
                if isinstance(raw_mv, (int, float)) and not isinstance(raw_mv, bool) and raw_mv > 0
                else 40
            )
            measured_vars_sum += mv_count

            # Enforce strict zero-sensor-fabrication contract (recursively strip forbidden IoT keys)
            sanitized = {
                "user_id": user_id,
                "apiary_id": apiary_id,
                "hive_id": hive_id,
                "hive_name": pt.get("hive_name"),
                "observed_hour": obs_hour,
                "report_date": obs_hour[:10] if len(obs_hour) >= 10 else report_date,
                "latitude": pt.get("latitude"),
                "longitude": pt.get("longitude"),
                "measured_variables_count": mv_count,
                "weather": _strip_forbidden_sensor_keys(pt.get("weather")),
                "soil": _strip_forbidden_sensor_keys(pt.get("soil")),
                "aqi": _strip_forbidden_sensor_keys(pt.get("aqi")),
                "satellite": _sanitize_satellite_payload(pt.get("satellite")),
                "flight_verdict": pt.get("flight_verdict"),
                "sensors_connected": False,
                "ingested_at": now_iso,
            }
            with _TRAINING_INDEX_LOCK:
                if len(_CEBA_TRAINING_INDEX) > 5000:
                    _CEBA_TRAINING_INDEX.clear()
                _CEBA_TRAINING_INDEX[dedup_key] = sanitized
            ingested += 1

        with _TRAINING_INDEX_LOCK:
            prev = dict(
                _USER_SUMMARY_INDEX.get(user_id)
                or {
                    "user_id": user_id,
                    "user_email": user_email or user_id,
                    "apiary_name": apiary_name or "Apiary",
                    "report_date": report_date,
                    "hives_tracked": 0,
                    "hourly_datapoints_total": 0,
                    "daily_datapoints_total": 0,
                    "avg_variables_per_hour": 0,
                    "ceba_training_queued": 0,
                    "last_synced_at": now_iso,
                    "latest_location": None,
                }
            )
            user_points = [v for v in list(_CEBA_TRAINING_INDEX.values()) if v["user_id"] == user_id]
        unique_hives = {v["hive_id"] for v in user_points}
        body_hives_tracked = _safe_clamped_int(body.get("hives_tracked"), 0, _MAX_HIVES_TRACKED)
        hives_tracked = max(len(unique_hives), len(hive_ids), body_hives_tracked)
        max_plausible_hive_hours = max(len(user_points), hives_tracked * 24)
        body_hourly_count = _safe_clamped_int(body.get("hourly_points_count"), 0, max_plausible_hive_hours)
        full_hive_hours = max(len(user_points), body_hourly_count, hives_tracked * 24 if body_hives_tracked > 0 else 0)
        user_daily_vars = sum(int(v.get("measured_variables_count") or 40) for v in user_points)
        body_avg_vars = _safe_clamped_int(body.get("avg_variables_per_hour"), 0, _MAX_VARS_PER_HOUR)
        avg_vars = body_avg_vars if body_avg_vars > 0 else (round(user_daily_vars / full_hive_hours) if full_hive_hours else 0)
        avg_vars = max(0, min(_MAX_VARS_PER_HOUR, avg_vars))
        max_plausible_daily_vars = max(
            user_daily_vars,
            full_hive_hours * (avg_vars if avg_vars > 0 else _MAX_VARS_PER_HOUR),
        )
        body_daily_total = _safe_clamped_int(body.get("daily_datapoints_total"), 0, max_plausible_daily_vars)
        if body_daily_total > user_daily_vars:
            user_daily_vars = body_daily_total
        if full_hive_hours > 0 and avg_vars > 0:
            user_daily_vars = max(user_daily_vars, full_hive_hours * avg_vars)
        latest_pt = points[0] if isinstance(points[0], dict) else {}
        prev.update({
            "user_email": user_email or prev["user_email"],
            "apiary_name": apiary_name or prev["apiary_name"],
            "report_date": report_date,
            "hives_tracked": hives_tracked,
            "hourly_datapoints_total": full_hive_hours,
            "daily_datapoints_total": user_daily_vars,
            "avg_variables_per_hour": avg_vars,
            "ceba_training_queued": full_hive_hours,
            "last_synced_at": now_iso,
            "latest_location": (
                f"{latest_pt.get('latitude')}, {latest_pt.get('longitude')}"
                if latest_pt.get("latitude") is not None and latest_pt.get("longitude") is not None
                else prev.get("latest_location")
            ),
        })
        with _TRAINING_INDEX_LOCK:
            _USER_SUMMARY_INDEX[user_id] = prev
            index_size = len(_CEBA_TRAINING_INDEX)
        # Automatically train CEBA AI for this user immediately (zero manual upload!)
        trained_model = _train_ceba_model_for_user(user_id)

        return JSONResponse(
            content={
                "status": "trained_automatically_for_user",
                "ingested": ingested,
                "hives_tracked": hives_tracked,
                "user_total_queued": full_hive_hours,
                "user_daily_datapoints_total": user_daily_vars,
                "global_total_queued": max(index_size, full_hive_hours),
                "ceba_model_version": trained_model.get("model_version"),
                "ceba_training_status": trained_model.get("training_status"),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/ceba/training/export")
    async def export_ceba_training_dataset(request: Request, format: str = "jsonl", limit: int = 500):
        """Export queued per-user hourly data points as JSONL or JSON for CEBA AI training (sole admin only)."""
        cors = strict_cors_headers(request)
        _, err_resp = await _require_admin_user(request)
        if err_resp is not None:
            return err_resp

        cap = max(1, min(2000, limit))
        with _TRAINING_INDEX_LOCK:
            rows = list(_CEBA_TRAINING_INDEX.values())[-cap:]
        if format.lower() == "json":
            safe_rows = [
                {
                    **r,
                    "weather": _strip_forbidden_sensor_keys(r.get("weather")),
                    "soil": _strip_forbidden_sensor_keys(r.get("soil")),
                    "aqi": _strip_forbidden_sensor_keys(r.get("aqi")),
                    "satellite": _sanitize_satellite_payload(r.get("satellite")),
                    "sensors_connected": False,
                }
                for r in rows
            ]
            return JSONResponse(
                content={"count": len(safe_rows), "sensors_connected": False, "records": safe_rows},
                headers=cors,
            )
        lines = []
        for r in rows:
            record = {
                "instruction": "Evaluate honey bee foraging readiness and nectar/crop stress from hourly weather, soil, and satellite forage telemetry.",
                "input": {
                    "observed_hour": r.get("observed_hour"),
                    "gps": {"lat": r.get("latitude"), "lon": r.get("longitude")},
                    "weather": _strip_forbidden_sensor_keys(r.get("weather")),
                    "soil": _strip_forbidden_sensor_keys(r.get("soil")),
                    "aqi": _strip_forbidden_sensor_keys(r.get("aqi")),
                    "satellite": _sanitize_satellite_payload(r.get("satellite")),
                    "sensors_connected": False,
                },
                "output": {
                    "flight_verdict": r.get("flight_verdict"),
                },
            }
            lines.append(json.dumps(record, separators=(",", ":")))
        return PlainTextResponse(
            content="\n".join(lines),
            media_type="application/x-ndjson",
            headers={
                **cors,
                "Content-Disposition": 'attachment; filename="ceba-hourly-training-datapoints.jsonl"',
            },
        )

    def _load_supabase_daily_user_reports() -> Dict[str, Dict[str, Any]]:
        """Read persistent per-user daily reports from Supabase REST when service credentials are configured."""
        sb_url, sb_key = _beeyield_supabase_service_credentials()
        if not sb_url or not sb_key:
            return {}
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        url = (
            f"{sb_url}/rest/v1/user_daily_reports"
            "?select=user_id,apiary_id,apiary_name,report_date,hives_tracked,hourly_points_count,latitude,longitude,updated_at"
            "&order=report_date.desc,updated_at.desc&limit=500"
        )
        req = urllib.request.Request(
            url,
            headers={
                "apikey": sb_key,
                "Authorization": f"Bearer {sb_key}",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                rows = json.loads(resp.read().decode("utf-8"))
        except Exception:
            return {}
        if not isinstance(rows, list):
            return {}

        # Deduplicate per (user_id, apiary_id), preferring today's report over older/other dates
        by_user_apiary: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            if not isinstance(r, dict) or not r.get("user_id"):
                continue
            key = f"{r['user_id']}::{r.get('apiary_id') or r.get('apiary_name') or 'default'}"
            existing = by_user_apiary.get(key)
            if existing is None:
                by_user_apiary[key] = r
            elif r.get("report_date") == today_str and existing.get("report_date") != today_str:
                by_user_apiary[key] = r

        agg: Dict[str, Dict[str, Any]] = {}
        for r in by_user_apiary.values():
            uid = str(r["user_id"])
            hrs = int(r.get("hourly_points_count") or 0)
            hives_n = int(r.get("hives_tracked") or 0)
            daily_pts = hrs * 44
            if uid not in agg:
                agg[uid] = {
                    "user_id": uid,
                    "user_email": uid,
                    "apiary_name": r.get("apiary_name") or "Apiary",
                    "report_date": r.get("report_date") or today_str,
                    "hives_tracked": hives_n,
                    "hourly_datapoints_total": hrs,
                    "daily_datapoints_total": daily_pts,
                    "avg_variables_per_hour": 44,
                    "ceba_training_queued": hrs,
                    "last_synced_at": r.get("updated_at") or datetime.now(timezone.utc).isoformat(),
                    "latest_location": (
                        f"{round(float(r['latitude']), 4)}, {round(float(r['longitude']), 4)}"
                        if isinstance(r.get("latitude"), (int, float)) and isinstance(r.get("longitude"), (int, float))
                        else None
                    ),
                    "_apiaries": 1,
                }
            else:
                agg[uid]["hives_tracked"] += hives_n
                agg[uid]["hourly_datapoints_total"] += hrs
                agg[uid]["daily_datapoints_total"] += daily_pts
                agg[uid]["ceba_training_queued"] += hrs
                agg[uid]["_apiaries"] += 1
        return agg

    def _compute_combined_daily_summary() -> Dict[str, Any]:
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        merged: Dict[str, Dict[str, Any]] = _load_supabase_daily_user_reports()
        with _TRAINING_INDEX_LOCK:
            user_summary_items = list(_USER_SUMMARY_INDEX.items())
            ceba_index_len = len(_CEBA_TRAINING_INDEX)
        for uid, u in user_summary_items:
            prev = merged.get(uid)
            u_daily = int(u.get("daily_datapoints_total") or (int(u.get("hourly_datapoints_total") or 0) * 44))
            if not prev:
                merged[uid] = {**u, "daily_datapoints_total": u_daily, "_apiaries": 1}
            else:
                merged[uid] = {
                    **prev,
                    **u,
                    "hives_tracked": max(int(prev.get("hives_tracked") or 0), int(u.get("hives_tracked") or 0)),
                    "hourly_datapoints_total": max(int(prev.get("hourly_datapoints_total") or 0), int(u.get("hourly_datapoints_total") or 0)),
                    "daily_datapoints_total": max(int(prev.get("daily_datapoints_total") or 0), u_daily),
                    "_apiaries": max(int(prev.get("_apiaries") or 1), 1),
                }

        users = sorted(
            [{k: v for k, v in row.items() if not k.startswith("_")} for row in merged.values()],
            key=lambda u: u.get("last_synced_at") or "",
            reverse=True,
        )
        combined_daily = sum(int(u.get("daily_datapoints_total") or 0) for u in users)
        combined_hive_hours = sum(int(u.get("hourly_datapoints_total") or 0) for u in users)
        total_hives = sum(int(u.get("hives_tracked") or 0) for u in users)
        total_apiaries = sum(int(row.get("_apiaries") or 1) for row in merged.values())
        return {
            "report_date": today_str,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_users_reporting": len(users),
            "total_apiaries_reporting": total_apiaries,
            "total_hives_tracked": total_hives,
            "combined_hive_hours": combined_hive_hours,
            "combined_daily_datapoints": combined_daily,
            "total_ceba_training_datapoints": max(ceba_index_len, combined_hive_hours),
            "users": users,
        }

    @app.get("/api/v1/admin/daily-datapoints-summary")
    async def get_admin_daily_datapoints_summary(request: Request):
        cors = strict_cors_headers(request)
        _, err_resp = await _require_admin_user(request)
        if err_resp is not None:
            return err_resp
        summary = _compute_combined_daily_summary()
        return JSONResponse(
            content=summary,
            headers=cors,
        )

    @app.get("/api/v1/public/daily-datapoints")
    async def get_public_daily_datapoints():
        """Public, PII-free combined daily data points total across all users — linked to frontend counters."""
        summary = _compute_combined_daily_summary()
        return JSONResponse(
            content={
                "report_date": summary["report_date"],
                "combined_daily_datapoints": summary["combined_daily_datapoints"],
                "combined_hive_hours": summary["combined_hive_hours"],
                "total_users_reporting": summary["total_users_reporting"],
                "total_apiaries_reporting": summary["total_apiaries_reporting"],
                "total_hives_tracked": summary["total_hives_tracked"],
                "updated_at": summary["generated_at"],
                "sensors_connected": False,
            },
            headers={
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
            },
        )

    @app.api_route("/api/v1/ceba/training/daily-sync", methods=["GET", "POST"])
    async def run_daily_ceba_training_sync(request: Request):
        """
        Automated Daily CEBA AI Training Cron (scheduled daily at 05:00 UTC in vercel.json).
        Requires CRON_SECRET Bearer token or verified sole-admin JWT (returns 404 otherwise).
        """
        cors = strict_cors_headers(request)
        if not await _is_valid_cron_or_admin(request):
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)
        sb_url, sb_key = _beeyield_supabase_service_credentials()
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        now_iso = datetime.now(timezone.utc).isoformat()

        if not sb_url or not sb_key:
            return JSONResponse(
                content={
                    "status": "skipped_missing_supabase_service_role",
                    "report_date": today_str,
                    "users_synced": 0,
                    "hives_synced": 0,
                    "daily_datapoints_recorded": 0,
                    "sensors_connected": False,
                },
                headers=cors,
            )

        sb_get_headers = {
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Accept": "application/json",
        }
        sb_post_headers = {
            **sb_get_headers,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        }

        def _sb_get(path: str) -> List[Dict[str, Any]]:
            req = urllib.request.Request(f"{sb_url}/rest/v1/{path}", headers=sb_get_headers)
            try:
                with urllib.request.urlopen(req, timeout=8) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                return data if isinstance(data, list) else []
            except Exception:
                return []

        def _sb_upsert(table: str, rows: List[Dict[str, Any]], on_conflict: str) -> bool:
            if not rows:
                return True
            url = f"{sb_url}/rest/v1/{table}?on_conflict={urllib.parse.quote(on_conflict)}"
            req = urllib.request.Request(
                url,
                data=json.dumps(rows).encode("utf-8"),
                headers=sb_post_headers,
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    return 200 <= resp.status < 300
            except Exception:
                return False

        def _to_float(val: Any) -> Optional[float]:
            if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val):
                return float(val)
            if isinstance(val, str) and val.strip():
                try:
                    f = float(val.strip())
                    return f if math.isfinite(f) else None
                except ValueError:
                    return None
            return None

        apiaries = _sb_get("apiaries?select=*&limit=500")
        hives = _sb_get("hives?select=*&limit=5000")
        profiles = _sb_get("profiles?select=id,email,full_name&limit=500")
        email_by_uid: Dict[str, str] = {}
        for pr in profiles:
            pid = str(pr.get("id") or "").strip()
            if pid and pr.get("email"):
                email_by_uid[pid] = str(pr["email"])

        hives_by_apiary: Dict[str, List[Dict[str, Any]]] = {}
        hives_by_user_unassigned: Dict[str, List[Dict[str, Any]]] = {}
        for h in hives:
            aid = str(h.get("apiary_id") or "").strip()
            h_uid = str(h.get("user_id") or "").strip()
            if aid:
                hives_by_apiary.setdefault(aid, []).append(h)
            elif h_uid:
                hives_by_user_unassigned.setdefault(h_uid, []).append(h)

        weather_cache: Dict[str, Dict[str, Any]] = {}
        sat_cache: Dict[str, Dict[str, Any]] = {}
        users_synced: set = set()
        apiaries_synced = 0
        hives_synced = 0
        total_points_recorded = 0
        per_user_agg: Dict[str, Dict[str, Any]] = {}
        agronomic_metrics: List[Dict[str, Any]] = []

        for ap in apiaries:
            uid = str(ap.get("user_id") or ap.get("farmer_id") or ap.get("owner_id") or "").strip()
            aid = str(ap.get("id") or "").strip()
            lat = _to_float(ap.get("latitude") if ap.get("latitude") is not None else ap.get("lat"))
            lon = _to_float(ap.get("longitude") if ap.get("longitude") is not None else ap.get("lng"))
            ap_hives = list(hives_by_apiary.get(aid) or [])
            # Attach any unassigned hives belonging to this user to their first apiary so zero hives are dropped
            if uid in hives_by_user_unassigned:
                ap_hives.extend(hives_by_user_unassigned.pop(uid))
            if not uid or not aid or not ap_hives:
                continue
            if lat is None or lon is None or not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
                continue

            coord_key = f"{round(float(lat), 3)},{round(float(lon), 3)}"
            if coord_key not in weather_cache:
                om_url = (
                    f"https://api.open-meteo.com/v1/forecast?latitude={float(lat):.5f}&longitude={float(lon):.5f}"
                    "&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,"
                    "precipitation,precipitation_probability,pressure_msl,surface_pressure,cloud_cover,"
                    "wind_speed_10m,wind_speed_80m,wind_gusts_10m,vapour_pressure_deficit,uv_index,"
                    "et0_fao_evapotranspiration,soil_temperature_0cm,soil_temperature_6cm,soil_temperature_18cm,"
                    "soil_moisture_0_to_1cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,is_day"
                    "&forecast_days=1&timezone=UTC"
                )
                try:
                    with urllib.request.urlopen(urllib.request.Request(om_url, headers={"User-Agent": "BeeYield/1.0"}), timeout=10) as r:
                        weather_cache[coord_key] = json.loads(r.read().decode("utf-8"))
                except Exception:
                    continue

            if coord_key not in sat_cache:
                sat_cache[coord_key] = _fetch_cdse_sentinel2_stats(float(lat), float(lon))

            om = weather_cache[coord_key]
            sat = sat_cache[coord_key]
            hourly = om.get("hourly") or {}
            times = hourly.get("time") or []
            if not times:
                continue

            temps = [t for t in (hourly.get("temperature_2m") or [])[:24] if isinstance(t, (int, float))]
            rains = [r for r in (hourly.get("precipitation") or [])[:24] if isinstance(r, (int, float))]
            winds = [w for w in (hourly.get("wind_speed_10m") or [])[:24] if isinstance(w, (int, float))]
            et0_vals = [e for e in (hourly.get("et0_fao_evapotranspiration") or [])[:24] if isinstance(e, (int, float))]
            soil_m_vals = [m for m in (hourly.get("soil_moisture_3_to_9cm") or [])[:24] if isinstance(m, (int, float))]
            rain_total = round(sum(rains), 1) if rains else 0.0
            et0_total = round(sum(et0_vals), 1) if et0_vals else None
            water_balance_mm = round(rain_total - et0_total, 1) if et0_total is not None else None
            soil_moisture_pct = (
                round((sum(soil_m_vals) / len(soil_m_vals)) * 100.0, 1) if soil_m_vals else None
            )
            normalized_sat_status = _normalize_db_satellite_status(sat.get("satellite_status"))
            sat_ndmi = sat.get("ndmi_canopy_moisture") if normalized_sat_status == "valid" else None
            sat_delta_14d = sat.get("ndvi_delta_14d") if normalized_sat_status == "valid" else None
            dearth_risk = _derive_forage_dearth_risk(
                sat_ndmi, sat_delta_14d, water_balance_mm, soil_moisture_pct
            )
            vars_per_hr = 48 if normalized_sat_status == "valid" else 39
            optimal_hrs = 0
            hourly_rows: List[Dict[str, Any]] = []

            for idx, t_iso in enumerate(times[:24]):
                temp_c = (hourly.get("temperature_2m") or [None] * 24)[idx]
                wind_kph = (hourly.get("wind_speed_10m") or [0] * 24)[idx] or 0
                precip_mm = (hourly.get("precipitation") or [0] * 24)[idx] or 0
                is_day = bool((hourly.get("is_day") or [1] * 24)[idx])
                if not is_day:
                    verdict = "night"
                elif isinstance(temp_c, (int, float)) and 16 <= temp_c <= 34 and wind_kph < 20 and precip_mm < 0.3:
                    verdict = "optimal"
                    optimal_hrs += 1
                elif isinstance(temp_c, (int, float)) and 12 <= temp_c <= 37 and wind_kph < 28 and precip_mm < 1.5:
                    verdict = "moderate"
                else:
                    verdict = "restricted"

                for h in ap_hives[:25]:
                    hid = str(h.get("id"))
                    h_lat = _to_float(h.get("latitude") if h.get("latitude") is not None else h.get("lat"))
                    h_lon = _to_float(h.get("longitude") if h.get("longitude") is not None else h.get("lng"))
                    has_hive_gps = (
                        h_lat is not None
                        and h_lon is not None
                        and -90.0 <= h_lat <= 90.0
                        and -180.0 <= h_lon <= 180.0
                    )
                    row_lat = round(float(h_lat), 5) if has_hive_gps else round(float(lat), 5)
                    row_lon = round(float(h_lon), 5) if has_hive_gps else round(float(lon), 5)
                    coord_src = "hive_gps" if has_hive_gps else "apiary_gps"
                    obs_hour = f"{t_iso}:00Z" if len(t_iso) == 16 else t_iso
                    row = {
                        "user_id": uid,
                        "apiary_id": aid,
                        "hive_id": hid,
                        "hive_name": h.get("name") or h.get("hive_code") or "Hive",
                        "observed_hour": obs_hour,
                        "report_date": today_str,
                        "latitude": row_lat,
                        "longitude": row_lon,
                        "coordinate_source": coord_src,
                        "weather_source": "Open-Meteo + Copernicus Sentinel-2 L2A (Daily Cron)",
                        "temp_c": temp_c,
                        "feels_like_c": (hourly.get("apparent_temperature") or [None] * 24)[idx],
                        "dewpoint_c": (hourly.get("dew_point_2m") or [None] * 24)[idx],
                        "humidity_pct": (hourly.get("relative_humidity_2m") or [None] * 24)[idx],
                        "vpd_kpa": (hourly.get("vapour_pressure_deficit") or [None] * 24)[idx],
                        "wind_10m_kph": wind_kph,
                        "wind_80m_kph": (hourly.get("wind_speed_80m") or [None] * 24)[idx],
                        "wind_gust_kph": (hourly.get("wind_gusts_10m") or [None] * 24)[idx],
                        "pressure_msl_hpa": (hourly.get("pressure_msl") or [None] * 24)[idx],
                        "surface_pressure_hpa": (hourly.get("surface_pressure") or [None] * 24)[idx],
                        "cloud_pct": (hourly.get("cloud_cover") or [None] * 24)[idx],
                        "precip_mm": precip_mm,
                        "rain_prob_pct": (hourly.get("precipitation_probability") or [None] * 24)[idx],
                        "et0_mm": (hourly.get("et0_fao_evapotranspiration") or [None] * 24)[idx],
                        "uv_index": (hourly.get("uv_index") or [None] * 24)[idx],
                        "is_day": is_day,
                        "soil_temp_0cm_c": (hourly.get("soil_temperature_0cm") or [None] * 24)[idx],
                        "soil_temp_6cm_c": (hourly.get("soil_temperature_6cm") or [None] * 24)[idx],
                        "soil_temp_18cm_c": (hourly.get("soil_temperature_18cm") or [None] * 24)[idx],
                        "soil_moisture_0_to_1": (hourly.get("soil_moisture_0_to_1cm") or [None] * 24)[idx],
                        "soil_moisture_3_to_9": (hourly.get("soil_moisture_3_to_9cm") or [None] * 24)[idx],
                        "soil_moisture_9_to_27": (hourly.get("soil_moisture_9_to_27cm") or [None] * 24)[idx],
                        "satellite_status": normalized_sat_status,
                        "satellite_scene_date": sat.get("satellite_scene_date"),
                        "ndvi_core_250m": sat.get("ndvi_core_250m"),
                        "ndvi_forage_1500m": sat.get("ndvi_forage_1500m"),
                        "ndmi_canopy_moisture": sat.get("ndmi_canopy_moisture"),
                        "flight_verdict": verdict,
                    }
                    hourly_rows.append(row)
                    dedup_key = f"{uid}:{hid}:{obs_hour}"
                    with _TRAINING_INDEX_LOCK:
                        if len(_CEBA_TRAINING_INDEX) > 5000:
                            _CEBA_TRAINING_INDEX.clear()
                        _CEBA_TRAINING_INDEX[dedup_key] = {
                            "user_id": uid,
                            "apiary_id": aid,
                            "hive_id": hid,
                            "hive_name": row["hive_name"],
                            "observed_hour": obs_hour,
                            "report_date": today_str,
                            "latitude": row_lat,
                            "longitude": row_lon,
                            "measured_variables_count": vars_per_hr,
                            "weather": {
                                "temp_c": temp_c,
                                "humidity_pct": row["humidity_pct"],
                                "vpd_kpa": row["vpd_kpa"],
                                "wind_10m_kph": wind_kph,
                                "wind_80m_kph": row["wind_80m_kph"],
                                "pressure_msl_hpa": row["pressure_msl_hpa"],
                                "precip_mm": precip_mm,
                                "et0_mm": row["et0_mm"],
                            },
                            "soil": {
                                "temp_6cm_c": row["soil_temp_6cm_c"],
                                "moisture_3_to_9": row["soil_moisture_3_to_9"],
                            },
                            "aqi": None,
                            "satellite": {
                                "status": normalized_sat_status,
                                "ndvi_core_250m": sat.get("ndvi_core_250m"),
                                "ndvi_forage_1500m": sat.get("ndvi_forage_1500m"),
                                "evi_forage_1500m": sat.get("evi_forage_1500m"),
                                "ndmi_canopy_moisture": sat.get("ndmi_canopy_moisture"),
                                "yellowness_bloom_index": sat.get("yellowness_bloom_index"),
                                "cloud_cover_pct": sat.get("cloud_cover_pct"),
                            },
                            "flight_verdict": verdict,
                            "sensors_connected": False,
                            "ingested_at": now_iso,
                        }

            # Upsert hourly rows (automatically fires DB trigger trg_enqueue_ceba_training_hourly -> ceba_training_datapoints!)
            for chunk_start in range(0, min(len(hourly_rows), 480), 200):
                _sb_upsert("user_hourly_hive_datapoints", hourly_rows[chunk_start:chunk_start + 200], "user_id,hive_id,observed_hour")

            hive_hours_total = len(ap_hives) * min(24, len(times))
            daily_vars_est = hive_hours_total * vars_per_hr
            ap_gdd = (
                round(max(0.0, ((max(temps) + min(temps)) / 2.0) - 10.0), 2)
                if temps
                else None
            )
            if normalized_sat_status == "valid":
                sat_ndvi_forage = sat.get("ndvi_forage_1500m")
                sat_ybi = sat.get("yellowness_bloom_index")
                if isinstance(sat_ndvi_forage, (int, float)) and not isinstance(sat_ndvi_forage, bool) and math.isfinite(sat_ndvi_forage):
                    veg_comp = max(0.0, min(1.0, (float(sat_ndvi_forage) - 0.15) / 0.55))
                    bloom_comp = (
                        max(0.0, min(1.0, float(sat_ybi) / 0.25))
                        if isinstance(sat_ybi, (int, float)) and not isinstance(sat_ybi, bool) and math.isfinite(sat_ybi)
                        else 0.5
                    )
                    flight_comp = max(0.0, min(1.0, float(optimal_hrs) / 8.0))
                    ap_bloom_sync: Optional[float] = round(0.45 * veg_comp + 0.35 * bloom_comp + 0.20 * flight_comp, 3)
                else:
                    ap_bloom_sync = None
                if ap_bloom_sync is not None and ap_bloom_sync >= 0.6 and dearth_risk == "low" and (ap_gdd is None or ap_gdd >= 8.0):
                    ap_nectar_readiness = "high"
                elif ap_bloom_sync is not None and ap_bloom_sync >= 0.35 and dearth_risk != "high":
                    ap_nectar_readiness = "moderate"
                else:
                    ap_nectar_readiness = "low"
            else:
                ap_bloom_sync = None
                ap_nectar_readiness = normalized_sat_status

            agronomic_metrics.append({
                "apiary_id": aid,
                "satellite_status": normalized_sat_status,
                "gdd": ap_gdd,
                "bloom_window_sync_score": ap_bloom_sync,
                "nectar_flow_readiness": ap_nectar_readiness,
            })

            _sb_upsert(
                "user_daily_reports",
                [{
                    "user_id": uid,
                    "apiary_id": aid,
                    "apiary_name": ap.get("name") or "Apiary",
                    "report_date": today_str,
                    "latitude": round(float(lat), 5),
                    "longitude": round(float(lon), 5),
                    "hives_tracked": len(ap_hives),
                    "hourly_points_count": hive_hours_total,
                    "min_temp_c": round(min(temps), 1) if temps else None,
                    "max_temp_c": round(max(temps), 1) if temps else None,
                    "optimal_flight_hours": optimal_hrs,
                    "rain_mm": rain_total,
                    "max_wind_kph": round(max(winds), 1) if winds else None,
                    "satellite_status": normalized_sat_status,
                    "ndvi_forage_1500m": sat.get("ndvi_forage_1500m"),
                    "forage_dearth_risk": dearth_risk,
                    "summary_text": f"Automated daily CEBA AI sync: {daily_vars_est:,} live data points across {len(ap_hives)} hive(s), {optimal_hrs}h optimal flight.",
                }],
                "user_id,apiary_id,report_date",
            )

            users_synced.add(uid)
            apiaries_synced += 1
            hives_synced += len(ap_hives)
            total_points_recorded += daily_vars_est

            u_agg = per_user_agg.get(uid)
            if not u_agg:
                per_user_agg[uid] = {
                    "user_id": uid,
                    "user_email": email_by_uid.get(uid) or uid,
                    "apiary_name": ap.get("name") or "Apiary",
                    "report_date": today_str,
                    "hives_tracked": len(ap_hives),
                    "hourly_datapoints_total": hive_hours_total,
                    "daily_datapoints_total": daily_vars_est,
                    "avg_variables_per_hour": vars_per_hr,
                    "ceba_training_queued": hive_hours_total,
                    "last_synced_at": now_iso,
                    "latest_location": f"{round(float(lat), 4)}, {round(float(lon), 4)}",
                }
            else:
                u_agg["hives_tracked"] += len(ap_hives)
                u_agg["hourly_datapoints_total"] += hive_hours_total
                u_agg["daily_datapoints_total"] += daily_vars_est
                u_agg["ceba_training_queued"] += hive_hours_total

        with _TRAINING_INDEX_LOCK:
            for uid, u_row in per_user_agg.items():
                _USER_SUMMARY_INDEX[uid] = u_row

        # Automatically train CEBA AI per user for every synced user
        trained_versions: Dict[str, str] = {}
        for uid in users_synced:
            m = _train_ceba_model_for_user(uid)
            trained_versions[uid] = str(m.get("model_version") or "ceba-user-v1")

        daily_manifest_id: Optional[str] = None
        daily_update: Optional[Dict[str, Any]] = None
        try:
            try:
                from api._ceba_training_pipeline import generate_daily_training_manifest
            except ImportError:
                from _ceba_training_pipeline import generate_daily_training_manifest  # type: ignore
            manifest = generate_daily_training_manifest(today_str)
            daily_manifest_id = manifest.get("manifest_id")
            daily_update = manifest.get("daily_update")
        except Exception as exc:
            logger.warning("Daily manifest generation failed during daily-sync: %s", exc)

        gdd_vals = [m["gdd"] for m in agronomic_metrics if isinstance(m.get("gdd"), (int, float))]
        bloom_vals = [
            m["bloom_window_sync_score"]
            for m in agronomic_metrics
            if isinstance(m.get("bloom_window_sync_score"), (int, float))
        ]
        summary_gdd = round(sum(gdd_vals) / len(gdd_vals), 2) if gdd_vals else None
        summary_bloom_sync = round(sum(bloom_vals) / len(bloom_vals), 3) if bloom_vals else None
        if summary_bloom_sync is not None:
            if any(m.get("nectar_flow_readiness") == "high" for m in agronomic_metrics):
                summary_nectar_readiness: Optional[str] = "high"
            elif any(m.get("nectar_flow_readiness") == "moderate" for m in agronomic_metrics):
                summary_nectar_readiness = "moderate"
            else:
                summary_nectar_readiness = "low"
        elif agronomic_metrics:
            summary_nectar_readiness = str(agronomic_metrics[0].get("nectar_flow_readiness") or "awaiting_pass")
        else:
            summary_nectar_readiness = None

        summary = _compute_combined_daily_summary()
        return JSONResponse(
            content={
                "status": "daily_ceba_training_synced_and_trained",
                "report_date": today_str,
                "synced_at": now_iso,
                "apiaries_found": len(apiaries),
                "hives_found": len(hives),
                "apiaries_synced": apiaries_synced,
                "users_synced": len(users_synced),
                "users_trained": len(trained_versions),
                "hives_synced": hives_synced,
                "daily_datapoints_recorded": total_points_recorded,
                "combined_daily_datapoints": summary["combined_daily_datapoints"],
                "gdd": summary_gdd,
                "bloom_window_sync_score": summary_bloom_sync,
                "nectar_flow_readiness": summary_nectar_readiness,
                "agronomic_metrics": agronomic_metrics,
                "daily_manifest_id": daily_manifest_id,
                "daily_update": daily_update,
                "training_mode": "automatic_per_user_zero_upload",
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/ceba/training/train-now")
    async def train_ceba_ai_now(request: Request):
        """
        Directly train CEBA AI from per-user live data points without any manual file upload.
        Authenticated users can train their own model; only sole admin can batch-train all users.
        """
        cors = strict_cors_headers(request)
        auth_user, auth_err = await _require_beeyield_sat_user(request)
        if auth_err is not None or not auth_user:
            return auth_err

        is_admin = _is_admin_user_payload(auth_user)
        target_uid: Optional[str] = None
        try:
            body = await request.json()
            if isinstance(body, dict) and body.get("user_id"):
                target_uid = str(body["user_id"]).strip()
        except Exception:
            target_uid = None

        if not is_admin:
            target_uid = str(auth_user["id"]).strip()

        if target_uid:
            user_ids = [target_uid]
        else:
            with _TRAINING_INDEX_LOCK:
                user_ids = sorted(
                    {str(v.get("user_id")) for v in list(_CEBA_TRAINING_INDEX.values()) if v.get("user_id")}
                    | set(_USER_SUMMARY_INDEX.keys())
                )
        trained_models = [_train_ceba_model_for_user(uid) for uid in user_ids if uid]
        return JSONResponse(
            content={
                "status": "ceba_ai_trained",
                "training_mode": "automatic_per_user_zero_upload",
                "trained_at": datetime.now(timezone.utc).isoformat(),
                "users_trained": len(trained_models),
                "models": trained_models,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/ceba/trained-profile")
    async def get_ceba_trained_profile(request: Request, user_id: str):
        """Return the live per-user trained CEBA AI pollination & foraging model (owner or sole admin only)."""
        cors = strict_cors_headers(request)
        auth_user, auth_err = await _require_beeyield_sat_user(request)
        if auth_err is not None or not auth_user:
            return auth_err

        uid = user_id.strip()
        if not uid:
            return JSONResponse(status_code=400, content={"error": "user_id is required"}, headers=cors)
        if uid != str(auth_user["id"]).strip() and not _is_admin_user_payload(auth_user):
            return JSONResponse(status_code=403, content={"error": "Forbidden"}, headers=cors)

        with _TRAINING_INDEX_LOCK:
            model = _CEBA_TRAINED_MODELS.get(uid)
        if model is None:
            model = _train_ceba_model_for_user(uid)
        return JSONResponse(
            content=model,
            headers=cors,
        )

    @app.get("/api/v1/ceba/training/reports")
    async def get_ceba_training_reports(request: Request):
        """
        Return full CEBA AI Training Proof & Per-User Training Reports.
        Strictly verified server-side via JWT for sole admin only.
        Returns 404 Not Found for any unauthorized caller.
        """
        cors = strict_cors_headers(request)
        _, err_resp = await _require_admin_user(request)
        if err_resp is not None:
            return err_resp
        allowed_emails = _allowed_admin_emails()

        summary = _compute_combined_daily_summary()
        user_reports: List[Dict[str, Any]] = []
        for u in summary["users"]:
            uid = str(u.get("user_id") or "")
            with _TRAINING_INDEX_LOCK:
                model = _CEBA_TRAINED_MODELS.get(uid)
            if model is None:
                model = _train_ceba_model_for_user(uid)
            user_reports.append({
                "user_id": uid,
                "user_email": u.get("user_email") or uid,
                "apiary_name": u.get("apiary_name") or "Apiary",
                "report_date": u.get("report_date") or summary["report_date"],
                "hives_tracked": int(u.get("hives_tracked") or 0),
                "hive_hours_today": int(u.get("hourly_datapoints_total") or 0),
                "daily_datapoints_total": int(u.get("daily_datapoints_total") or 0),
                "model_version": model.get("model_version") or f"ceba-user-{summary['report_date']}",
                "training_status": "trained_automatically" if (u.get("daily_datapoints_total") or 0) > 0 else model.get("training_status", "awaiting_data"),
                "trained_at": model.get("last_trained_at") or model.get("trained_at") or u.get("last_synced_at"),
                "latest_location": u.get("latest_location"),
                "sensors_connected": False,
            })

        return JSONResponse(
            content={
                "status": "trained_and_active" if summary["combined_daily_datapoints"] > 0 else "awaiting_first_sync",
                "authorized_for": sorted(allowed_emails),
                "report_date": summary["report_date"],
                "generated_at": summary["generated_at"],
                "daily_cron_schedule": "0 5 * * * (05:00 UTC / 08:00 EAT daily)",
                "training_mode": "automatic_per_user_zero_upload",
                "total_users_trained": len([r for r in user_reports if r["daily_datapoints_total"] > 0]),
                "total_hives_trained": summary["total_hives_tracked"],
                "total_hive_hours_today": summary["combined_hive_hours"],
                "combined_daily_datapoints": summary["combined_daily_datapoints"],
                "user_reports": user_reports,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/ceba/user-day-datapoints")
    async def get_ceba_user_day_datapoints(request: Request, user_id: str, date: str = ""):
        """
        Strictly per-user lookup of recorded daily & hourly data points for a specific date (YYYY-MM-DD),
        verified via JWT so a caller can only inspect their own records (or sole admin).
        """
        cors = strict_cors_headers(request)
        auth_user, auth_err = await _require_beeyield_sat_user(request)
        if auth_err is not None or not auth_user:
            return auth_err

        uid = (user_id or "").strip()
        if not uid:
            return JSONResponse(status_code=400, content={"error": "user_id is required"}, headers=cors)
        if uid != str(auth_user["id"]).strip() and not _is_admin_user_payload(auth_user):
            return JSONResponse(status_code=403, content={"error": "Forbidden"}, headers=cors)
        raw_date = (date or "").strip()
        if raw_date:
            if not _ISO_DATE_RE.match(raw_date):
                return JSONResponse(
                    status_code=400,
                    content={"error": "Invalid date format; expected YYYY-MM-DD"},
                    headers=cors,
                )
            try:
                datetime.strptime(raw_date, "%Y-%m-%d")
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={"error": "Invalid calendar date; expected YYYY-MM-DD"},
                    headers=cors,
                )
            target_date = raw_date
        else:
            target_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        sb_url, sb_key = _beeyield_supabase_service_credentials()

        daily_reports: List[Dict[str, Any]] = []
        hourly_samples: List[Dict[str, Any]] = []
        if sb_url and sb_key:
            headers = {"apikey": sb_key, "Authorization": f"Bearer {sb_key}", "Accept": "application/json"}
            q_uid = urllib.parse.quote(uid)
            q_date = urllib.parse.quote(target_date)
            try:
                req = urllib.request.Request(
                    f"{sb_url}/rest/v1/user_daily_reports?user_id=eq.{q_uid}&report_date=eq.{q_date}&select=*&limit=20",
                    headers=headers,
                )
                with urllib.request.urlopen(req, timeout=6) as resp:
                    rows = json.loads(resp.read().decode("utf-8"))
                    if isinstance(rows, list):
                        daily_reports = rows
            except Exception as exc:
                logger.warning("Failed to fetch user_daily_reports from Supabase for user_id=%s date=%s: %s", uid, target_date, exc)
            try:
                req2 = urllib.request.Request(
                    f"{sb_url}/rest/v1/user_hourly_hive_datapoints?user_id=eq.{q_uid}&report_date=eq.{q_date}&select=hive_name,observed_hour,temp_c,humidity_pct,wind_10m_kph,precip_mm,soil_moisture_3_to_9,ndvi_forage_1500m,flight_verdict,plain_advice&order=observed_hour.asc&limit=48",
                    headers=headers,
                )
                with urllib.request.urlopen(req2, timeout=6) as resp2:
                    hrows = json.loads(resp2.read().decode("utf-8"))
                    if isinstance(hrows, list):
                        hourly_samples = hrows
            except Exception as exc:
                logger.warning("Failed to fetch user_hourly_hive_datapoints from Supabase for user_id=%s date=%s: %s", uid, target_date, exc)

        # Fallback to in-memory points for this exact user & date
        if not hourly_samples:
            with _TRAINING_INDEX_LOCK:
                index_snapshot = list(_CEBA_TRAINING_INDEX.values())
            hourly_samples = [
                {
                    "hive_name": v.get("hive_name"),
                    "observed_hour": v.get("observed_hour"),
                    "temp_c": (v.get("weather") or {}).get("temp_c"),
                    "wind_10m_kph": (v.get("weather") or {}).get("wind_10m_kph"),
                    "precip_mm": (v.get("weather") or {}).get("precip_mm"),
                    "ndvi_forage_1500m": (v.get("satellite") or {}).get("ndvi_forage_1500m"),
                    "flight_verdict": v.get("flight_verdict"),
                }
                for v in index_snapshot
                if v.get("user_id") == uid and str(v.get("observed_hour") or "").startswith(target_date)
            ][:48]

        total_hives = sum(int(r.get("hives_tracked") or 0) for r in daily_reports)
        total_hive_hours = sum(int(r.get("hourly_points_count") or 0) for r in daily_reports)
        total_daily_points = total_hive_hours * 48 if total_hive_hours > 0 else len(hourly_samples) * 44

        return JSONResponse(
            content={
                "user_id": uid,
                "report_date": target_date,
                "found": len(daily_reports) > 0 or len(hourly_samples) > 0,
                "total_hives": total_hives,
                "total_hive_hours": total_hive_hours,
                "total_daily_datapoints": total_daily_points,
                "daily_reports": daily_reports,
                "hourly_samples": hourly_samples,
                "sensors_connected": False,
            },
            headers=cors,
        )

    # Mount PRD-10 Pillar A clipped farm-polygon Sentinel-2 L2A grid routes once
    existing_paths = {getattr(route, "path", None) for route in app.routes}
    if "/api/v1/satellite/polygon-grid" not in existing_paths:
        try:
            from api._satellite_polygon_grid import register_satellite_polygon_routes
        except ImportError:
            from _satellite_polygon_grid import register_satellite_polygon_routes  # type: ignore

        register_satellite_polygon_routes(app)
