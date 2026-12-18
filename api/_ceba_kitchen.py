"""
CEBA Kitchen Platform — Pillar 5 (Vercel-Native Pure Python).

Self-contained inside `api/` (zero imports from `/backend`, `numpy`, or `scipy`).
Implements:
  1. RBAC Role & Scope System (`KITCHEN_ROLES`, `_require_kitchen_auth`) supporting
     both per-user `ceba_wh_...` webhook keys and verified BeeYield JWT users.
  2. Hardware Device Registry & Multi-Protocol Telemetry Ingestion
     (LoRaWAN TTN, LoRaWAN ChirpStack, MQTT, ApiSense, PLIP solar microclimate /
     hive scales, soil moisture / irrigation / weather stations) with JsonLogic
     recipe evaluation and Colony Watchdog checks.
  3. Traceability, ERP & M-Pesa B2C Payout Hooks with SSRF-guarded HTTPS URLs,
     HMAC-SHA256 `X-CEBA-Signature`, 50/50 ethical harvest rule, and Codex/Kenya
     <18.5% honey moisture biosecurity enforcement.
  4. 5 Versioned Crop-Specific JsonLogic Recipe Packs (`CROP_RECIPE_PACKS`) and
     multi-block deployment (`deploy_crop_recipe_pack`).
  5. FastAPI route registration (`register_kitchen_routes`).
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import inspect
import ipaddress
import json
import logging
import math
import os
import re
import socket
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote, urlparse
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    import api._ceba_recipes as recipes_mod
    import api._messaging_channels as msg_mod
    from api._security_guards import check_rate_limit, strict_cors_headers
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    import _ceba_recipes as recipes_mod  # type: ignore
    import _messaging_channels as msg_mod  # type: ignore
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_kitchen")

# ---------------------------------------------------------------------------
# 1. RBAC Role & Scope System
# ---------------------------------------------------------------------------

KITCHEN_ROLES: Dict[str, List[str]] = {
    "viewer": ["recipes:read", "devices:read", "readings:read"],
    "field_officer": ["recipes:read", "devices:read", "readings:read", "ingest:telemetry"],
    "agronomist": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "readings:read",
        "ingest:telemetry",
        "hooks:dispatch",
    ],
    "coop_admin": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "devices:manage",
        "readings:read",
        "ingest:telemetry",
        "hooks:manage",
        "hooks:dispatch",
    ],
    "developer": [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "devices:manage",
        "readings:read",
        "ingest:telemetry",
        "hooks:manage",
        "hooks:dispatch",
    ],
}

ALL_KITCHEN_SCOPES: Tuple[str, ...] = tuple(KITCHEN_ROLES["developer"])

# Bounded in-memory fallbacks when Supabase env vars are absent or unreachable
_MEM_SENSOR_DEVICES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_SENSOR_READINGS: Dict[str, List[Dict[str, Any]]] = {}
_MEM_KITCHEN_HOOKS: Dict[str, List[Dict[str, Any]]] = {}

_MEM_MAX_USERS = 500
_MEM_MAX_DEVICES_PER_USER = 200
_MEM_MAX_READINGS_PER_USER = 1000
_MEM_MAX_HOOKS_PER_USER = 100

VALID_HOOK_TYPES = frozenset(
    {"qr_traceability_batch", "erp_inventory_sync", "mpesa_payout_trigger", "custom_webhook"}
)
VALID_PROTOCOLS = frozenset(
    {
        "lorawan_ttn",
        "lorawan_chirpstack",
        "mqtt",
        "apisense",
        "plip",
        "weather_station",
        "soil_irrigation",
        "http_webhook",
        "custom",
    }
)
_E164_RE = re.compile(r"^\+[1-9]\d{7,14}$")
_SAFE_SLUG_RE = re.compile(r"[^a-z0-9_-]+")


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


async def _sb_get_rows(path: str) -> Optional[List[Dict[str, Any]]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
            if resp.status_code < 400:
                data = resp.json()
                if isinstance(data, list):
                    return data
            else:
                logger.warning("Supabase GET %s returned %s", path.split("?")[0], resp.status_code)
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    return None


async def _sb_post_row(table: str, record: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{sb_url}/rest/v1/{table}",
                headers=_sb_headers(sb_key, prefer="return=representation"),
                json=record,
            )
            if resp.status_code < 400:
                data = resp.json()
                if isinstance(data, list) and data and isinstance(data[0], dict):
                    return data[0]
            else:
                logger.warning("Supabase POST %s returned %s", table, resp.status_code)
    except Exception as exc:
        logger.warning("Supabase POST %s failed: %s", table, exc)
    return None


async def _sb_patch_rows(path: str, patch: Dict[str, Any]) -> Optional[List[Dict[str, Any]]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.patch(
                f"{sb_url}/rest/v1/{path}",
                headers=_sb_headers(sb_key, prefer="return=representation"),
                json=patch,
            )
            if resp.status_code < 400 and resp.content:
                data = resp.json()
                if isinstance(data, list):
                    return data
    except Exception as exc:
        logger.warning("Supabase PATCH %s failed: %s", path.split("?")[0], exc)
    return None


async def _sb_delete_rows(path: str) -> bool:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return False
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.delete(
                f"{sb_url}/rest/v1/{path}",
                headers=_sb_headers(sb_key, prefer="return=representation"),
            )
            if resp.status_code < 400 and resp.content:
                data = resp.json()
                if isinstance(data, list) and len(data) > 0:
                    return True
    except Exception as exc:
        logger.warning("Supabase DELETE %s failed: %s", path.split("?")[0], exc)
    return False


def _trim_mem_bucket(store: Dict[str, List[Dict[str, Any]]], uid: str, max_per_user: int) -> None:
    if len(store) > _MEM_MAX_USERS:
        store.clear()
    bucket = store.get(uid)
    if bucket is not None and len(bucket) > max_per_user:
        del bucket[max_per_user:]


def _json_safe(val: Any) -> Any:
    if val is None or isinstance(val, (bool, str, int)):
        return val
    if isinstance(val, float):
        return val if math.isfinite(val) else None
    if isinstance(val, dict):
        return {str(k): _json_safe(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_json_safe(v) for v in val]
    return str(val)


def _safe_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _safe_bool(val: Any) -> Optional[bool]:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)) and val in (0, 1):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes", "open", "on"):
            return True
        if low in ("false", "0", "no", "closed", "off"):
            return False
    return None


def _extract_webhook_token(request: Request) -> Tuple[Optional[str], bool]:
    """Return `(token, explicit_header_present)` for X-CEBA-Webhook-Key or Bearer ceba_wh_..."""
    for header_name in request.headers.keys():
        if header_name.lower() == "x-ceba-webhook-key":
            raw = (request.headers.get(header_name) or "").strip()
            return (raw or None), True

    auth = (request.headers.get("authorization") or request.headers.get("Authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        bearer_token = auth[7:].strip()
        if bearer_token.startswith("ceba_wh_"):
            return bearer_token, True
    return None, False


async def _require_kitchen_auth(
    request: Request,
    required_scope: str,
    *,
    alternate_scopes: Optional[Sequence[str]] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """
    Authenticate a Kitchen API caller via:
      1. `X-CEBA-Webhook-Key` or `Authorization: Bearer ceba_wh_...` (with RBAC scopes), OR
      2. Verified BeeYield JWT via `_require_beeyield_messaging_user` (full owner scopes).
    """
    cors = strict_cors_headers(request)
    raw_key, has_webhook_auth = _extract_webhook_token(request)

    if has_webhook_auth:
        if not raw_key:
            return None, JSONResponse(
                status_code=401,
                content={"error": "Invalid or missing Kitchen webhook key"},
                headers=cors,
            )
        matched = await msg_mod._resolve_webhook_key_owner(raw_key)
        if not matched or matched.get("revoked"):
            return None, JSONResponse(
                status_code=401,
                content={"error": "Invalid or revoked Kitchen webhook key"},
                headers=cors,
            )

        raw_role = matched.get("role")
        role = str(raw_role or "developer").strip().lower()
        raw_scopes = matched.get("scopes")
        if raw_scopes is None:
            scopes = list(KITCHEN_ROLES.get(role, []))
        elif isinstance(raw_scopes, (list, tuple, set)):
            scopes = [str(s).strip() for s in raw_scopes if str(s).strip()]
        elif isinstance(raw_scopes, str):
            scopes = [s.strip() for s in raw_scopes.split(",") if s.strip()]
        else:
            scopes = []

        allowed_candidates = {required_scope}
        if alternate_scopes:
            allowed_candidates.update(alternate_scopes)

        if not any(candidate in scopes for candidate in allowed_candidates):
            return None, JSONResponse(
                status_code=403,
                content={"error": f"Insufficient Kitchen scope: requires {required_scope}"},
                headers=cors,
            )

        uid = str(matched.get("user_id") or "").strip()
        if not uid:
            return None, JSONResponse(
                status_code=401,
                content={"error": "Invalid webhook key owner"},
                headers=cors,
            )
        return {
            "id": uid,
            "user_id": uid,
            "auth_type": "webhook_key",
            "key_id": matched.get("id"),
            "role": role,
            "scopes": scopes,
        }, None

    user, auth_err = await msg_mod._require_beeyield_messaging_user(request)
    if auth_err is not None or not user:
        return None, auth_err

    uid = str(user.get("id") or "").strip()
    return {
        **user,
        "id": uid,
        "user_id": uid,
        "auth_type": "jwt",
        "role": "owner",
        "scopes": list(KITCHEN_ROLES["developer"]),
    }, None


# ---------------------------------------------------------------------------
# Lazy Pure-Python Bridges for JsonLogic & Watchdog (Zero-Cross-Dependency Safe)
# ---------------------------------------------------------------------------


def _resolve_var(data: Any, path: Any, default: Any = None) -> Any:
    if path is None or path == "":
        return data
    if not isinstance(data, dict):
        return default
    cur: Any = data
    for part in str(path).split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        elif isinstance(cur, list):
            try:
                cur = cur[int(part)]
            except (ValueError, IndexError):
                return default
        else:
            return default
    return default if cur is None else cur


def _fallback_validate_jsonlogic(rule: Any, _depth: int = 0) -> Tuple[bool, Optional[str]]:
    if _depth > 12:
        return False, "JsonLogic rule exceeds maximum nesting depth (12)"
    if rule is None or isinstance(rule, (bool, int, float, str)):
        return True, None
    if isinstance(rule, list):
        for item in rule:
            ok, err = _fallback_validate_jsonlogic(item, _depth + 1)
            if not ok:
                return False, err
        return True, None
    if not isinstance(rule, dict) or len(rule) != 1:
        return False, "JsonLogic expression object must have exactly one operator"
    op, args = next(iter(rule.items()))
    allowed_ops = {
        "var",
        "missing",
        "and",
        "or",
        "!",
        "not",
        "==",
        "===",
        "!=",
        "!==",
        "<",
        "<=",
        ">",
        ">=",
        "in",
        "+",
        "-",
        "*",
        "/",
        "%",
        "min",
        "max",
    }
    if op not in allowed_ops:
        return False, f"Unsupported JsonLogic operator: {op}"
    if isinstance(args, list):
        for item in args:
            ok, err = _fallback_validate_jsonlogic(item, _depth + 1)
            if not ok:
                return False, err
    else:
        ok, err = _fallback_validate_jsonlogic(args, _depth + 1)
        if not ok:
            return False, err
    return True, None


def _num_cmp(a: Any, b: Any, cmp_fn: Callable[[float, float], bool]) -> bool:
    fa = _safe_float(a)
    fb = _safe_float(b)
    if fa is None or fb is None:
        return False
    return cmp_fn(fa, fb)


def _fallback_evaluate_jsonlogic(rule: Any, data: Dict[str, Any], _depth: int = 0) -> Any:
    if _depth > 12:
        return False
    if rule is None or isinstance(rule, (bool, int, float, str)):
        return rule
    if isinstance(rule, list):
        return [_fallback_evaluate_jsonlogic(item, data, _depth + 1) for item in rule]
    if not isinstance(rule, dict) or not rule:
        return False

    op, raw_args = next(iter(rule.items()))
    if op == "var":
        if isinstance(raw_args, list):
            path = raw_args[0] if raw_args else ""
            default = raw_args[1] if len(raw_args) > 1 else None
            return _resolve_var(data, path, default)
        return _resolve_var(data, raw_args, None)

    if op == "missing":
        keys = raw_args if isinstance(raw_args, list) else [raw_args]
        return [k for k in keys if _resolve_var(data, k, None) is None]

    args = raw_args if isinstance(raw_args, list) else [raw_args]

    if op == "and":
        result: Any = True
        for item in args:
            result = _fallback_evaluate_jsonlogic(item, data, _depth + 1)
            if not result:
                return result
        return result

    if op == "or":
        result = False
        for item in args:
            result = _fallback_evaluate_jsonlogic(item, data, _depth + 1)
            if result:
                return result
        return result

    if op in ("!", "not"):
        return not bool(_fallback_evaluate_jsonlogic(args[0], data, _depth + 1))

    vals = [_fallback_evaluate_jsonlogic(a, data, _depth + 1) for a in args]

    if op in ("==", "==="):
        return len(vals) >= 2 and vals[0] == vals[1]
    if op in ("!=", "!=="):
        return len(vals) >= 2 and vals[0] != vals[1]
    if op == "<":
        if len(vals) == 3:
            return _num_cmp(vals[0], vals[1], lambda x, y: x < y) and _num_cmp(
                vals[1], vals[2], lambda x, y: x < y
            )
        return len(vals) >= 2 and _num_cmp(vals[0], vals[1], lambda x, y: x < y)
    if op == "<=":
        if len(vals) == 3:
            return _num_cmp(vals[0], vals[1], lambda x, y: x <= y) and _num_cmp(
                vals[1], vals[2], lambda x, y: x <= y
            )
        return len(vals) >= 2 and _num_cmp(vals[0], vals[1], lambda x, y: x <= y)
    if op == ">":
        return len(vals) >= 2 and _num_cmp(vals[0], vals[1], lambda x, y: x > y)
    if op == ">=":
        return len(vals) >= 2 and _num_cmp(vals[0], vals[1], lambda x, y: x >= y)
    if op == "in":
        if len(vals) < 2 or vals[1] is None:
            return False
        return vals[0] in vals[1]
    if op == "+":
        nums = [_safe_float(v) for v in vals]
        return sum(n for n in nums if n is not None)
    if op == "-":
        nums = [_safe_float(v) for v in vals]
        if len(nums) == 1 and nums[0] is not None:
            return -nums[0]
        if len(nums) >= 2 and nums[0] is not None and nums[1] is not None:
            return nums[0] - nums[1]
        return None
    if op == "*":
        prod = 1.0
        for v in vals:
            fv = _safe_float(v)
            if fv is None:
                return None
            prod *= fv
        return prod
    if op == "/":
        a, b = (_safe_float(vals[0]), _safe_float(vals[1])) if len(vals) >= 2 else (None, None)
        return None if (a is None or b is None or b == 0) else (a / b)
    if op == "%":
        a, b = (_safe_float(vals[0]), _safe_float(vals[1])) if len(vals) >= 2 else (None, None)
        return None if (a is None or b is None or b == 0) else (a % b)
    if op == "min":
        nums = [n for n in (_safe_float(v) for v in vals) if n is not None]
        return min(nums) if nums else None
    if op == "max":
        nums = [n for n in (_safe_float(v) for v in vals) if n is not None]
        return max(nums) if nums else None
    return False


def _get_jsonlogic_funcs() -> Tuple[Callable[..., Any], Callable[..., Any]]:
    try:
        from api._ceba_jsonlogic import evaluate_jsonlogic, validate_jsonlogic

        return evaluate_jsonlogic, validate_jsonlogic
    except ImportError:
        try:
            from _ceba_jsonlogic import evaluate_jsonlogic, validate_jsonlogic  # type: ignore

            return evaluate_jsonlogic, validate_jsonlogic
        except ImportError:
            return _fallback_evaluate_jsonlogic, _fallback_validate_jsonlogic


def _check_jsonlogic_valid(rule: Any) -> Tuple[bool, Optional[str]]:
    _, validate_fn = _get_jsonlogic_funcs()
    try:
        res = validate_fn(rule)
    except Exception as exc:
        return False, str(exc)
    if isinstance(res, tuple):
        ok = bool(res[0])
        err = str(res[1]) if len(res) > 1 and res[1] else None
        return ok, err
    if isinstance(res, bool):
        return res, None if res else "Invalid JsonLogic rule"
    return True, None


async def _fallback_evaluate_colony_watchdog(
    user_id: str,
    telemetry: Dict[str, Any],
    *,
    dispatch: bool = False,
) -> Dict[str, Any]:
    anomalies: List[Dict[str, Any]] = []
    brood_temp = _safe_float(telemetry.get("brood_temp_c"))
    brood_swing = _safe_float(telemetry.get("brood_temp_swing_c"))
    weight_delta = _safe_float(telemetry.get("weight_delta_24h_kg"))
    acoustic_event = str(telemetry.get("acoustic_event") or "").strip().lower()
    foraging_idx = _safe_float(telemetry.get("foraging_activity_index"))

    if brood_temp is not None and (brood_temp < 32.0 or brood_temp > 37.5):
        anomalies.append(
            {
                "code": "brood_temp_out_of_range",
                "severity": "critical" if (brood_temp < 30.0 or brood_temp > 39.0) else "high",
                "detail": f"Brood temperature {brood_temp}°C outside optimal 32.0–37.5°C band",
            }
        )
    if brood_swing is not None and brood_swing >= 2.5:
        anomalies.append(
            {
                "code": "brood_thermal_instability",
                "severity": "high",
                "detail": f"Brood thermal swing {brood_swing}°C >= 2.5°C",
            }
        )
    if weight_delta is not None and weight_delta <= -1.2:
        anomalies.append(
            {
                "code": "rapid_weight_drop",
                "severity": "critical" if weight_delta <= -2.0 else "high",
                "detail": f"24h hive weight delta {weight_delta} kg indicates swarming/absconding or robbing",
            }
        )
    if acoustic_event in ("swarming", "queenless", "piping", "roaring", "distress"):
        anomalies.append(
            {
                "code": f"acoustic_{acoustic_event}",
                "severity": "critical" if acoustic_event in ("swarming", "queenless") else "high",
                "detail": f"Acoustic event detected: {acoustic_event}",
            }
        )
    if foraging_idx is not None and foraging_idx < 0.35:
        anomalies.append(
            {
                "code": "foraging_collapse",
                "severity": "medium",
                "detail": f"Foraging activity index {foraging_idx} < 0.35",
            }
        )

    return {
        "ok": True,
        "user_id": user_id,
        "sensors_connected": bool(telemetry.get("sensors_connected", True)),
        "status": "alert" if anomalies else "healthy",
        "alert_count": len(anomalies),
        "alerts": anomalies,
        "dispatched": False if not dispatch else len(anomalies) > 0,
        "source": "pure_python_fallback",
    }


async def _run_colony_watchdog(
    user_id: str,
    telemetry: Dict[str, Any],
    *,
    dispatch: bool = False,
) -> Dict[str, Any]:
    try:
        from api._ceba_watchdog import evaluate_colony_watchdog

        fn = evaluate_colony_watchdog
    except ImportError:
        try:
            from _ceba_watchdog import evaluate_colony_watchdog  # type: ignore

            fn = evaluate_colony_watchdog
        except ImportError:
            fn = _fallback_evaluate_colony_watchdog

    res = fn(user_id, telemetry, dispatch=dispatch)
    if inspect.isawaitable(res):
        res = await res
    return res if isinstance(res, dict) else {"status": "ok", "result": res}


# ---------------------------------------------------------------------------
# 2. Hardware Device Registry & Multi-Protocol Telemetry Ingestion
# ---------------------------------------------------------------------------


def _normalize_protocol_name(raw_protocol: Optional[str], payload: Dict[str, Any]) -> str:
    if raw_protocol:
        p = str(raw_protocol).strip().lower().replace("-", "_")
        alias_map = {
            "ttn": "lorawan_ttn",
            "lorawan": "lorawan_ttn",
            "chirpstack": "lorawan_chirpstack",
            "weather": "weather_station",
            "soil": "soil_irrigation",
            "irrigation": "soil_irrigation",
            "webhook": "http_webhook",
        }
        p = alias_map.get(p, p)
        if p in VALID_PROTOCOLS:
            return p
        return "custom"

    if "uplink_message" in payload or "end_device_ids" in payload:
        return "lorawan_ttn"
    if "deviceInfo" in payload or ("object" in payload and isinstance(payload.get("object"), dict)) or "objectJSON" in payload:
        return "lorawan_chirpstack"
    if "topic" in payload and "payload" in payload:
        return "mqtt"
    if any(k in payload for k in ("brood_temp_c", "brood_temp", "brood_temp_swing_c", "acoustic_peak_hz", "acoustic_event")):
        return "apisense"
    if any(
        k in payload
        for k in (
            "foraging_activity_index",
            "foraging_index",
            "weight_delta_24h_kg",
            "weight_drop_24h_kg",
            "weight_kg",
        )
    ):
        return "plip"
    if any(k in payload for k in ("soil_moisture_pct", "soil_moisture", "valve_open")):
        return "soil_irrigation"
    if any(k in payload for k in ("wind_kph", "precip_mm", "rain_mm")):
        return "weather_station"
    return "http_webhook"


def _pick(d: Dict[str, Any], *keys: str) -> Any:
    for k in keys:
        if k in d and d[k] is not None:
            return d[k]
    return None


def normalize_hardware_payload(
    payload: Dict[str, Any],
    protocol: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Normalize multi-protocol hardware telemetry (LoRaWAN TTN, ChirpStack, MQTT,
    ApiSense, PLIP solar microclimate/scales, soil moisture/weather stations)
    into a canonical telemetry dictionary with `sensors_connected: True`.
    """
    if not isinstance(payload, dict):
        raise ValueError("Telemetry payload must be a JSON object")

    proto = _normalize_protocol_name(protocol or payload.get("protocol"), payload)
    inner: Dict[str, Any] = dict(payload)
    extracted_device_id: Optional[str] = None
    extracted_device_name: Optional[str] = None
    recorded_at: Optional[str] = None
    extra_meta: Dict[str, Any] = {}

    if proto == "lorawan_ttn":
        end_ids = payload.get("end_device_ids") if isinstance(payload.get("end_device_ids"), dict) else {}
        uplink = payload.get("uplink_message") if isinstance(payload.get("uplink_message"), dict) else {}
        decoded = uplink.get("decoded_payload")
        if not isinstance(decoded, dict):
            decoded = uplink.get("decoded") if isinstance(uplink.get("decoded"), dict) else {}
        inner = {**payload, **decoded}
        extracted_device_id = str(end_ids.get("device_id") or end_ids.get("dev_eui") or "").strip() or None
        recorded_at = str(uplink.get("received_at") or payload.get("received_at") or "").strip() or None
        if uplink.get("f_port") is not None:
            extra_meta["f_port"] = uplink.get("f_port")
        rx_meta = uplink.get("rx_metadata")
        if isinstance(rx_meta, list) and rx_meta and isinstance(rx_meta[0], dict):
            if rx_meta[0].get("rssi") is not None:
                extra_meta["rssi"] = _safe_float(rx_meta[0].get("rssi"))
            if rx_meta[0].get("snr") is not None:
                extra_meta["snr"] = _safe_float(rx_meta[0].get("snr"))

    elif proto == "lorawan_chirpstack":
        dev_info = payload.get("deviceInfo") if isinstance(payload.get("deviceInfo"), dict) else {}
        obj = payload.get("object") if isinstance(payload.get("object"), dict) else {}
        if not obj and isinstance(payload.get("objectJSON"), str) and payload["objectJSON"].strip():
            try:
                parsed_obj = json.loads(payload["objectJSON"])
                if isinstance(parsed_obj, dict):
                    obj = parsed_obj
            except Exception as exc:
                raise ValueError("Invalid ChirpStack objectJSON payload") from exc
        inner = {**payload, **obj}
        extracted_device_id = str(
            dev_info.get("devEui") or payload.get("devEUI") or dev_info.get("deviceName") or ""
        ).strip() or None
        extracted_device_name = str(dev_info.get("deviceName") or "").strip() or None
        recorded_at = str(payload.get("time") or "").strip() or None

    elif proto == "mqtt":
        topic = str(payload.get("topic") or "").strip()
        raw_mqtt_payload = payload.get("payload")
        if isinstance(raw_mqtt_payload, str):
            try:
                parsed_mqtt = json.loads(raw_mqtt_payload)
            except Exception as exc:
                raise ValueError("Invalid MQTT JSON payload string") from exc
            if not isinstance(parsed_mqtt, dict):
                raise ValueError("MQTT JSON payload must decode to an object")
            mqtt_dict = parsed_mqtt
        elif isinstance(raw_mqtt_payload, dict):
            mqtt_dict = raw_mqtt_payload
        else:
            mqtt_dict = {}
        inner = {**payload, **mqtt_dict}
        if topic:
            extra_meta["mqtt_topic"] = topic
            parts = [p for p in topic.split("/") if p]
            if len(parts) >= 2:
                candidate = parts[-2] if parts[-1] in ("telemetry", "data", "status", "uplink") else parts[-1]
                extracted_device_id = extracted_device_id or candidate

    device_id = str(
        _pick(inner, "device_id", "deviceId", "external_device_id", "sensor_id") or extracted_device_id or ""
    ).strip() or None
    device_name = str(_pick(inner, "device_name", "deviceName") or extracted_device_name or "").strip() or None
    hive_id = str(_pick(inner, "hive_id", "hiveId") or "").strip() or None
    hive_name = str(_pick(inner, "hive_name", "hiveName", "hive") or "").strip() or None
    apiary_id = str(_pick(inner, "apiary_id", "apiaryId") or "").strip() or None
    farm_block = str(_pick(inner, "farm_block", "farmBlock", "block") or "").strip() or None
    recorded_at = (
        str(_pick(inner, "recorded_at", "recordedAt", "timestamp", "ts") or recorded_at or "").strip()
        or datetime.now(timezone.utc).isoformat()
    )

    metrics: Dict[str, Any] = {}

    def _set_num(canonical: str, *aliases: str) -> None:
        raw = _pick(inner, canonical, *aliases)
        val = _safe_float(raw)
        if val is not None:
            metrics[canonical] = round(val, 4)

    # ApiSense metrics
    _set_num("brood_temp_c", "broodTempC", "brood_temp")
    _set_num("brood_temp_swing_c", "broodTempSwingC", "brood_swing_c")
    _set_num("acoustic_peak_hz", "acousticPeakHz", "peak_hz", "acoustic_hz")
    acoustic_ev = _pick(inner, "acoustic_event", "acousticEvent", "audio_event")
    if acoustic_ev is not None and str(acoustic_ev).strip():
        metrics["acoustic_event"] = str(acoustic_ev).strip().lower()

    # PLIP solar microclimate / external hive scale metrics
    _set_num("weight_kg", "weightKg", "weight", "hive_weight_kg")
    delta_raw = _pick(inner, "weight_delta_24h_kg", "weightDelta24hKg")
    delta_val = _safe_float(delta_raw)
    if delta_val is not None:
        metrics["weight_delta_24h_kg"] = round(delta_val, 4)
    else:
        drop_raw = _pick(inner, "weight_drop_24h_kg", "weightDrop24hKg")
        drop_val = _safe_float(drop_raw)
        if drop_val is not None:
            metrics["weight_delta_24h_kg"] = round(-abs(drop_val), 4)

    _set_num("ambient_temp_c", "ambientTempC", "temp", "temp_c", "temperature_c")
    _set_num("humidity_pct", "humidityPct", "humidity", "rh_pct")
    _set_num("foraging_activity_index", "foragingActivityIndex", "foraging_index", "flight_activity")
    _set_num("solar_irradiance_wm2", "solarIrradianceWm2", "solar_lux")
    _set_num("battery_pct", "batteryPct", "battery")

    # Soil moisture / irrigation / weather station metrics
    _set_num("soil_moisture_pct", "soilMoisturePct", "soil_moisture")
    valve_raw = _pick(inner, "valve_open", "valveOpen", "irrigation_valve_open")
    valve_bool = _safe_bool(valve_raw)
    if valve_bool is not None:
        metrics["valve_open"] = valve_bool
    _set_num("wind_kph", "windKph", "wind_speed_kph", "wind")
    _set_num("precip_mm", "precipMm", "rain_mm", "rainfall_mm", "precipitation_mm")
    _set_num("ndvi", "ndvi_1500m")

    bloom_stage = _pick(inner, "bloom_stage", "bloomStage")
    if bloom_stage is not None and str(bloom_stage).strip():
        metrics["bloom_stage"] = str(bloom_stage).strip().lower()

    spray_active = _safe_bool(_pick(inner, "spray_window_active", "sprayWindowActive"))
    if spray_active is not None:
        metrics["spray_window_active"] = spray_active

    normalized: Dict[str, Any] = {
        "protocol": proto,
        "device_id": device_id,
        "device_name": device_name,
        "hive_id": hive_id,
        "hive_name": hive_name,
        "apiary_id": apiary_id,
        "farm_block": farm_block,
        "recorded_at": recorded_at,
        "sensors_connected": True,
        "metrics": metrics,
        **extra_meta,
        **metrics,
    }
    return normalized


async def list_sensor_devices(user_id: str) -> List[Dict[str, Any]]:
    uid = str(user_id or "").strip()
    if not uid:
        return []
    rows = await _sb_get_rows(
        f"ceba_sensor_devices?user_id=eq.{quote(uid, safe='')}&order=created_at.desc&limit=200"
    )
    if rows is not None:
        return rows
    return [dict(r) for r in _MEM_SENSOR_DEVICES.get(uid, [])]


async def register_sensor_device(user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("JSON object required")

    name = str(payload.get("name") or payload.get("device_name") or "").strip()[:120]
    external_id = str(
        payload.get("external_device_id") or payload.get("device_id") or payload.get("dev_eui") or ""
    ).strip()[:120]
    if not name and not external_id:
        raise ValueError("name or external_device_id is required")
    if not name:
        name = external_id
    if not external_id:
        external_id = f"dev-{uuid.uuid4().hex[:10]}"

    proto = _normalize_protocol_name(payload.get("protocol"), payload)
    now_iso = datetime.now(timezone.utc).isoformat()
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "name": name,
        "external_device_id": external_id,
        "protocol": proto,
        "device_type": str(payload.get("device_type") or proto).strip()[:60],
        "hive_id": str(payload.get("hive_id") or "").strip() or None,
        "hive_name": str(payload.get("hive_name") or payload.get("hive") or "").strip() or None,
        "apiary_id": str(payload.get("apiary_id") or "").strip() or None,
        "farm_block": str(payload.get("farm_block") or payload.get("block") or "").strip() or None,
        "status": "registered",
        "metadata": _json_safe(payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}),
        "last_seen_at": None,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_row = await _sb_post_row("ceba_sensor_devices", record)
    if sb_row is not None:
        record = sb_row

    bucket = _MEM_SENSOR_DEVICES.setdefault(uid, [])
    bucket.insert(0, dict(record))
    _trim_mem_bucket(_MEM_SENSOR_DEVICES, uid, _MEM_MAX_DEVICES_PER_USER)
    return record


async def _touch_device_last_seen(user_id: str, external_or_id: Optional[str], now_iso: str) -> Optional[str]:
    if not external_or_id:
        return None
    target = external_or_id.strip()
    matched_id: Optional[str] = None

    for row in _MEM_SENSOR_DEVICES.get(user_id, []):
        if str(row.get("id") or "") == target or str(row.get("external_device_id") or "") == target:
            row["last_seen_at"] = now_iso
            row["updated_at"] = now_iso
            row["status"] = "online"
            matched_id = str(row.get("id") or "")
            break

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_uid = quote(user_id, safe="")
        q_tgt = quote(target, safe="")
        patched = await _sb_patch_rows(
            f"ceba_sensor_devices?user_id=eq.{q_uid}&or=(id.eq.{q_tgt},external_device_id.eq.{q_tgt})",
            {"last_seen_at": now_iso, "updated_at": now_iso, "status": "online"},
        )
        if patched and isinstance(patched[0], dict) and patched[0].get("id"):
            matched_id = str(patched[0]["id"])
    return matched_id


async def list_sensor_readings(
    user_id: str,
    *,
    device_id: Optional[str] = None,
    hive_id: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    uid = str(user_id or "").strip()
    if not uid:
        return []
    safe_limit = max(1, min(200, int(limit)))

    query = f"ceba_sensor_readings?user_id=eq.{quote(uid, safe='')}"
    if device_id:
        q_dev = quote(str(device_id).strip(), safe="")
        query += f"&or=(device_id.eq.{q_dev},external_device_id.eq.{q_dev})"
    if hive_id:
        query += f"&hive_id=eq.{quote(str(hive_id).strip(), safe='')}"
    query += f"&order=created_at.desc&limit={safe_limit}"

    rows = await _sb_get_rows(query)
    if rows is not None:
        return rows

    items = _MEM_SENSOR_READINGS.get(uid, [])
    filtered: List[Dict[str, Any]] = []
    for r in items:
        if device_id and str(r.get("device_id") or "") != device_id and str(r.get("external_device_id") or "") != device_id:
            continue
        if hive_id and str(r.get("hive_id") or "") != hive_id:
            continue
        filtered.append(dict(r))
        if len(filtered) >= safe_limit:
            break
    return filtered


def _extract_recipe_jsonlogic(recipe: Dict[str, Any]) -> Any:
    if recipe.get("jsonlogic_json") is not None:
        return recipe["jsonlogic_json"]
    cond = recipe.get("condition_json")
    if isinstance(cond, dict):
        if cond.get("jsonlogic_json") is not None:
            return cond["jsonlogic_json"]
        if cond.get("jsonlogic") is not None:
            return cond["jsonlogic"]
    action_payload = recipe.get("action_payload")
    if isinstance(action_payload, dict) and isinstance(action_payload.get("metadata"), dict):
        return action_payload["metadata"].get("jsonlogic_json")
    return None


def _extract_recipe_farm_block(recipe: Dict[str, Any]) -> Optional[str]:
    if recipe.get("farm_block"):
        return str(recipe["farm_block"]).strip()
    cond = recipe.get("condition_json")
    if isinstance(cond, dict) and cond.get("farm_block"):
        return str(cond["farm_block"]).strip()
    ap = recipe.get("action_payload")
    if isinstance(ap, dict) and ap.get("farm_block"):
        return str(ap["farm_block"]).strip()
    return None


async def ingest_hardware_telemetry(user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Normalize multi-protocol hardware telemetry, persist reading, update device
    last_seen_at, evaluate user's enabled JsonLogic recipes, and run Watchdog.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    normalized = normalize_hardware_payload(payload, protocol=payload.get("protocol"))
    now_iso = datetime.now(timezone.utc).isoformat()

    matched_device_id = await _touch_device_last_seen(uid, normalized.get("device_id"), now_iso)

    reading_record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "device_id": matched_device_id or normalized.get("device_id"),
        "external_device_id": normalized.get("device_id"),
        "protocol": normalized.get("protocol"),
        "hive_id": normalized.get("hive_id"),
        "hive_name": normalized.get("hive_name"),
        "apiary_id": normalized.get("apiary_id"),
        "farm_block": normalized.get("farm_block"),
        "metrics_json": _json_safe(normalized.get("metrics") or {}),
        "raw_payload": _json_safe(payload),
        "sensors_connected": True,
        "recorded_at": normalized.get("recorded_at"),
        "created_at": now_iso,
    }

    sb_row = await _sb_post_row("ceba_sensor_readings", reading_record)
    if sb_row is not None:
        reading_record = sb_row

    bucket = _MEM_SENSOR_READINGS.setdefault(uid, [])
    bucket.insert(0, dict(reading_record))
    _trim_mem_bucket(_MEM_SENSOR_READINGS, uid, _MEM_MAX_READINGS_PER_USER)

    evaluate_jl, _ = _get_jsonlogic_funcs()
    recipes = await recipes_mod.list_recipes(uid)
    eval_ctx: Dict[str, Any] = {
        **normalized,
        **(normalized.get("metrics") or {}),
        "user_id": uid,
        "sensors_connected": True,
    }

    matched_recipes: List[Dict[str, Any]] = []
    incoming_block = (normalized.get("farm_block") or "").strip().lower()

    for recipe in recipes:
        if not recipe.get("enabled", True):
            continue
        jl_rule = _extract_recipe_jsonlogic(recipe)
        if not jl_rule:
            continue
        recipe_block = _extract_recipe_farm_block(recipe)
        if (
            recipe_block
            and recipe_block.lower() != "default"
            and incoming_block
            and recipe_block.lower() != incoming_block
        ):
            continue

        try:
            res = evaluate_jl(jl_rule, eval_ctx)
        except Exception as exc:
            logger.warning("JsonLogic evaluation failed for recipe %s: %s", recipe.get("id"), exc)
            continue

        if bool(res):
            matched_recipes.append(
                {
                    "recipe_id": recipe.get("id"),
                    "slug": recipe.get("slug"),
                    "name": recipe.get("name"),
                    "farm_block": recipe_block,
                    "action_type": recipe.get("action_type"),
                    "action_payload": recipe.get("action_payload"),
                    "matched": True,
                }
            )

    watchdog_res = await _run_colony_watchdog(
        uid,
        normalized,
        dispatch=bool(payload.get("dispatch_alerts")),
    )

    return {
        "status": "ingested",
        "sensors_connected": True,
        "reading": reading_record,
        "normalized": normalized,
        "matched_recipes": matched_recipes,
        "watchdog": watchdog_res,
    }


# ---------------------------------------------------------------------------
# 3. Traceability, ERP & M-Pesa Payout Hooks + SSRF Protection
# ---------------------------------------------------------------------------


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    )


def _validate_https_hook_url(url: str) -> Tuple[bool, Optional[str]]:
    """
    Validate outbound webhook URL against SSRF:
      - Must be HTTPS
      - Reject localhost, 127.0.0.1, ::1, 0.0.0.0, .local/.internal domains
      - Reject private/link-local/reserved IPv4 & IPv6 literals or resolved IPs
    """
    raw = str(url or "").strip()
    if not raw:
        return False, "target_url is required"
    try:
        parsed = urlparse(raw)
    except Exception:
        return False, "Invalid URL format"

    if parsed.scheme.lower() != "https":
        return False, "Webhook target_url must use https://"
    if not parsed.netloc or not parsed.hostname:
        return False, "Webhook target_url must include a valid hostname"
    if parsed.username or parsed.password:
        return False, "Webhook target_url must not embed credentials"

    host = parsed.hostname.strip().rstrip(".").lower()
    host_unbracketed = host.strip("[]")
    if not host_unbracketed:
        return False, "Invalid hostname"

    if host_unbracketed in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):  # noqa: S104
        return False, f"SSRF blocked: forbidden host '{host_unbracketed}'"
    if host_unbracketed.endswith((".local", ".localhost", ".internal", ".lan")):
        return False, f"SSRF blocked: forbidden internal domain '{host_unbracketed}'"

    try:
        ip_literal = ipaddress.ip_address(host_unbracketed)
        if _is_blocked_ip(ip_literal):
            return False, f"SSRF blocked: private or reserved IP '{host_unbracketed}'"
        return True, None
    except ValueError:
        pass

    # Best-effort DNS resolution check (do not fail offline test domains on gaierror)
    try:
        infos = socket.getaddrinfo(host_unbracketed, parsed.port or 443, type=socket.SOCK_STREAM)
        for info in infos:
            addr_str = str(info[4][0]).split("%")[0]
            try:
                resolved_ip = ipaddress.ip_address(addr_str)
            except ValueError:
                continue
            if _is_blocked_ip(resolved_ip):
                return False, f"SSRF blocked: hostname resolves to non-global IP '{addr_str}'"
    except socket.gaierror:
        pass

    return True, None


def _sanitize_hook(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row.get("id"),
        "user_id": row.get("user_id"),
        "name": row.get("name"),
        "hook_type": row.get("hook_type"),
        "target_url": row.get("target_url"),
        "enabled": bool(row.get("enabled", True)),
        "has_signing_secret": bool(row.get("signing_secret")),
        "metadata": row.get("metadata") if isinstance(row.get("metadata"), dict) else {},
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


async def list_kitchen_hooks(user_id: str) -> List[Dict[str, Any]]:
    uid = str(user_id or "").strip()
    if not uid:
        return []
    rows = await _sb_get_rows(
        f"ceba_kitchen_hooks?user_id=eq.{quote(uid, safe='')}&order=created_at.desc&limit=100"
    )
    if rows is not None:
        return [_sanitize_hook(r) for r in rows]
    return [_sanitize_hook(r) for r in _MEM_KITCHEN_HOOKS.get(uid, [])]


async def create_kitchen_hook(user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("JSON object required")

    hook_type = str(payload.get("hook_type") or "").strip().lower()
    if hook_type not in VALID_HOOK_TYPES:
        raise ValueError(f"Unsupported hook_type: {hook_type}")

    name = str(payload.get("name") or hook_type.replace("_", " ").title()).strip()[:120]
    target_url = str(payload.get("target_url") or "").strip() or None
    if target_url is not None:
        ok, err = _validate_https_hook_url(target_url)
        if not ok:
            raise ValueError(err or "Invalid target_url")
    elif hook_type in ("erp_inventory_sync", "custom_webhook"):
        raise ValueError("target_url is required for webhook/ERP hooks")

    now_iso = datetime.now(timezone.utc).isoformat()
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "name": name,
        "hook_type": hook_type,
        "target_url": target_url,
        "signing_secret": str(payload.get("signing_secret") or "").strip() or None,
        "enabled": bool(payload.get("enabled", True)),
        "metadata": _json_safe(payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}),
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_row = await _sb_post_row("ceba_kitchen_hooks", record)
    if sb_row is not None:
        record = sb_row

    bucket = _MEM_KITCHEN_HOOKS.setdefault(uid, [])
    bucket.insert(0, dict(record))
    _trim_mem_bucket(_MEM_KITCHEN_HOOKS, uid, _MEM_MAX_HOOKS_PER_USER)
    return _sanitize_hook(record)


async def delete_kitchen_hook(user_id: str, hook_id: str) -> bool:
    uid = str(user_id or "").strip()
    hid = str(hook_id or "").strip()
    if not uid or not hid:
        return False

    deleted = await _sb_delete_rows(
        f"ceba_kitchen_hooks?id=eq.{quote(hid, safe='')}&user_id=eq.{quote(uid, safe='')}"
    )

    bucket = _MEM_KITCHEN_HOOKS.get(uid, [])
    remaining = [r for r in bucket if str(r.get("id") or "") != hid]
    if len(remaining) < len(bucket):
        _MEM_KITCHEN_HOOKS[uid] = remaining
        deleted = True
    return deleted


async def _find_saved_hook(user_id: str, hook_id: Optional[str]) -> Optional[Dict[str, Any]]:
    if not hook_id:
        return None
    hid = str(hook_id).strip()
    rows = await _sb_get_rows(
        f"ceba_kitchen_hooks?id=eq.{quote(hid, safe='')}&user_id=eq.{quote(user_id, safe='')}&limit=1"
    )
    if rows:
        return rows[0]
    for row in _MEM_KITCHEN_HOOKS.get(user_id, []):
        if str(row.get("id") or "") == hid:
            return dict(row)
    return None


def _compute_hmac_signature(secret: str, raw_bytes: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def _resolve_yyyymm(harvest_date: Optional[str]) -> str:
    if harvest_date:
        m = re.match(r"^(\d{4})-(\d{2})", str(harvest_date).strip())
        if m:
            return f"{m.group(1)}{m.group(2)}"
    return datetime.now(timezone.utc).strftime("%Y%m")


async def dispatch_kitchen_hook(user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Execute or dry-run a Kitchen integration hook:
      - `qr_traceability_batch`
      - `erp_inventory_sync`
      - `mpesa_payout_trigger`
      - `custom_webhook`
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("JSON object required")

    saved_hook = await _find_saved_hook(uid, payload.get("hook_id"))
    hook_type = str(
        payload.get("hook_type") or (saved_hook.get("hook_type") if saved_hook else "") or ""
    ).strip().lower()
    if hook_type not in VALID_HOOK_TYPES:
        raise ValueError(f"Unsupported hook_type: {hook_type}")

    live_dispatch = bool(payload.get("live_dispatch", False))

    if hook_type == "qr_traceability_batch":
        weight_kg = _safe_float(payload.get("weight_kg"))
        if weight_kg is None or weight_kg <= 0:
            raise ValueError("weight_kg must be greater than 0")
        moisture_pct = _safe_float(payload.get("moisture_pct"))
        if moisture_pct is None:
            raise ValueError("moisture_pct is required for QR traceability batch")
        if moisture_pct >= 18.5:
            raise ValueError(
                f"Biosecurity rejection: moisture_pct {moisture_pct}% >= 18.5% maximum for raw honey traceability"
            )

        left_for_bees_kg = round(weight_kg, 3)
        harvest_date = str(payload.get("harvest_date") or "").strip() or None
        yyyymm = _resolve_yyyymm(harvest_date)

        canonical_manifest: Dict[str, Any] = {
            "user_id": uid,
            "apiary_id": str(payload.get("apiary_id") or "").strip() or None,
            "hive_id": str(payload.get("hive_id") or "").strip() or None,
            "floral_source": str(payload.get("floral_source") or "Multifloral").strip(),
            "harvest_date": harvest_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "weight_kg": round(weight_kg, 3),
            "left_for_bees_kg": left_for_bees_kg,
            "moisture_pct": round(moisture_pct, 2),
            "ethical_harvest_rule": "50_50_split",
        }
        canonical_bytes = json.dumps(canonical_manifest, sort_keys=True, separators=(",", ":")).encode("utf-8")
        integrity_digest = hashlib.sha256(canonical_bytes).hexdigest()
        batch_code = f"BEE-{yyyymm}-{integrity_digest[:8].upper()}"
        qr_url = f"https://www.beeyield.com/verify/{batch_code}"

        return {
            "status": "issued",
            "hook_type": "qr_traceability_batch",
            "batch_code": batch_code,
            "qr_url": qr_url,
            "integrity_digest": integrity_digest,
            "weight_kg": canonical_manifest["weight_kg"],
            "left_for_bees_kg": left_for_bees_kg,
            "ethical_harvest_rule": "50_50_split",
            "moisture_pct": canonical_manifest["moisture_pct"],
            "biosecurity_passed": True,
            "manifest": canonical_manifest,
            "sensors_connected": bool(payload.get("sensors_connected", False)),
        }

    if hook_type in ("erp_inventory_sync", "custom_webhook"):
        target_url = str(
            payload.get("target_url") or (saved_hook.get("target_url") if saved_hook else "") or ""
        ).strip()
        if target_url:
            ok, err = _validate_https_hook_url(target_url)
            if not ok:
                raise ValueError(err or "Invalid target_url")
        elif live_dispatch or hook_type == "custom_webhook":
            raise ValueError("target_url is required")

        event_body: Dict[str, Any] = {
            "event_id": str(uuid.uuid4()),
            "hook_type": hook_type,
            "user_id": uid,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": _json_safe(
                payload.get("data")
                if isinstance(payload.get("data"), dict)
                else {
                    k: v
                    for k, v in payload.items()
                    if k not in ("hook_type", "hook_id", "target_url", "signing_secret", "live_dispatch")
                }
            ),
        }
        body_bytes = json.dumps(event_body, sort_keys=True, separators=(",", ":")).encode("utf-8")
        secret = (
            str(payload.get("signing_secret") or "").strip()
            or (str(saved_hook.get("signing_secret") or "").strip() if saved_hook else "")
            or (os.environ.get("CEBA_KITCHEN_SIGNING_SECRET") or "").strip()
            or hashlib.sha256(f"ceba-kitchen:{uid}".encode("utf-8")).hexdigest()
        )
        sig = _compute_hmac_signature(secret, body_bytes)
        headers_preview = {
            "Content-Type": "application/json",
            "X-CEBA-Signature": sig,
        }

        if live_dispatch and target_url:
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.post(target_url, content=body_bytes, headers=headers_preview)
                return {
                    "status": "dispatched" if resp.status_code < 400 else "failed",
                    "hook_type": hook_type,
                    "target_url": target_url,
                    "http_status": resp.status_code,
                    "x_ceba_signature": sig,
                    "headers_preview": headers_preview,
                    "payload_preview": event_body,
                    "live_dispatched": True,
                }
            except Exception as exc:
                return {
                    "status": "failed",
                    "hook_type": hook_type,
                    "target_url": target_url,
                    "error": str(exc),
                    "x_ceba_signature": sig,
                    "headers_preview": headers_preview,
                    "payload_preview": event_body,
                    "live_dispatched": False,
                }

        return {
            "status": "dry_run",
            "hook_type": hook_type,
            "target_url": target_url or None,
            "x_ceba_signature": sig,
            "headers_preview": headers_preview,
            "payload_preview": event_body,
            "live_dispatched": False,
        }

    # mpesa_payout_trigger
    weight_kg = _safe_float(payload.get("weight_kg"))
    if weight_kg is None or weight_kg <= 0:
        raise ValueError("weight_kg must be greater than 0")
    moisture_pct = _safe_float(payload.get("moisture_pct"))
    if moisture_pct is None:
        raise ValueError("moisture_pct is required for M-Pesa payout trigger")
    if moisture_pct >= 18.5:
        raise ValueError(
            f"Biosecurity rejection: moisture_pct {moisture_pct}% >= 18.5% maximum for honey payout"
        )
    phone_e164 = re.sub(r"[\s\-()]+", "", str(payload.get("phone_e164") or "").strip())
    if not _E164_RE.match(phone_e164):
        raise ValueError("phone_e164 must be a valid E.164 phone number (e.g. +254712345678)")
    rate_kes_per_kg = _safe_float(payload.get("rate_kes_per_kg"))
    if rate_kes_per_kg is None or rate_kes_per_kg <= 0:
        raise ValueError("rate_kes_per_kg must be greater than 0")

    payout_kes = round(weight_kg * rate_kes_per_kg, 2)
    originator_id = f"CEBA-{uuid.uuid4().hex[:12].upper()}"
    shortcode = (os.environ.get("MPESA_B2C_SHORTCODE") or os.environ.get("MPESA_SHORTCODE") or "").strip()
    consumer_key = (os.environ.get("MPESA_CONSUMER_KEY") or "").strip()
    consumer_secret = (os.environ.get("MPESA_CONSUMER_SECRET") or "").strip()
    initiator = (os.environ.get("MPESA_INITIATOR_NAME") or "").strip()
    sec_cred = (os.environ.get("MPESA_SECURITY_CREDENTIAL") or "").strip()

    daraja_b2c_request: Dict[str, Any] = {
        "OriginatorConversationID": originator_id,
        "InitiatorName": initiator or "beeyield_b2c_api",
        "SecurityCredential": "***REDACTED***" if sec_cred else "UNCONFIGURED_DRY_RUN",
        "CommandID": "BusinessPayment",
        "Amount": payout_kes,
        "PartyA": shortcode or "UNCONFIGURED_SHORTCODE",
        "PartyB": phone_e164.lstrip("+"),
        "Remarks": str(payload.get("remarks") or f"BeeYield honey payout ({round(weight_kg, 2)} kg)").strip()[:100],
        "Occasion": str(payload.get("batch_code") or "HoneyHarvestPayout").strip()[:100],
        "QueueTimeOutURL": str(payload.get("timeout_url") or "https://www.beeyield.com/api/v1/mpesa/b2c/timeout"),
        "ResultURL": str(payload.get("result_url") or "https://www.beeyield.com/api/v1/mpesa/b2c/result"),
    }

    has_daraja_creds = bool(consumer_key and consumer_secret and shortcode and initiator and sec_cred)
    if live_dispatch and has_daraja_creds:
        b2c_url = (
            os.environ.get("MPESA_B2C_URL") or "https://api.safaricom.co.ke/mpesa/b2c/v3/paymentrequest"
        ).strip()
        oauth_url = (
            os.environ.get("MPESA_OAUTH_URL")
            or "https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials"
        ).strip()
        ok_b2c, err_b2c = _validate_https_hook_url(b2c_url)
        ok_oauth, err_oauth = _validate_https_hook_url(oauth_url)
        if not ok_b2c or not ok_oauth:
            raise ValueError(err_b2c or err_oauth or "Invalid Daraja URL")
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                tok_resp = await client.get(oauth_url, auth=(consumer_key, consumer_secret))
                tok_resp.raise_for_status()
                access_token = str((tok_resp.json() or {}).get("access_token") or "")
                live_body = {**daraja_b2c_request, "SecurityCredential": sec_cred}
                b2c_resp = await client.post(
                    b2c_url,
                    headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
                    json=live_body,
                )
                return {
                    "status": "dispatched" if b2c_resp.status_code < 400 else "failed",
                    "hook_type": "mpesa_payout_trigger",
                    "phone_e164": phone_e164,
                    "weight_kg": round(weight_kg, 3),
                    "moisture_pct": round(moisture_pct, 2),
                    "rate_kes_per_kg": round(rate_kes_per_kg, 2),
                    "payout_kes": payout_kes,
                    "http_status": b2c_resp.status_code,
                    "daraja_b2c_request": daraja_b2c_request,
                    "live_dispatched": b2c_resp.status_code < 400,
                }
        except Exception as exc:
            return {
                "status": "failed",
                "hook_type": "mpesa_payout_trigger",
                "phone_e164": phone_e164,
                "weight_kg": round(weight_kg, 3),
                "moisture_pct": round(moisture_pct, 2),
                "rate_kes_per_kg": round(rate_kes_per_kg, 2),
                "payout_kes": payout_kes,
                "error": str(exc),
                "daraja_b2c_request": daraja_b2c_request,
                "live_dispatched": False,
            }

    return {
        "status": "dry_run",
        "hook_type": "mpesa_payout_trigger",
        "phone_e164": phone_e164,
        "weight_kg": round(weight_kg, 3),
        "moisture_pct": round(moisture_pct, 2),
        "rate_kes_per_kg": round(rate_kes_per_kg, 2),
        "payout_kes": payout_kes,
        "biosecurity_passed": True,
        "daraja_b2c_request": daraja_b2c_request,
        "live_dispatched": False,
    }


# ---------------------------------------------------------------------------
# 4. 5 Versioned Crop-Specific JsonLogic Recipe Packs
# ---------------------------------------------------------------------------

CROP_RECIPE_PACKS: List[Dict[str, Any]] = [
    {
        "slug": "avocado_pollination_v1",
        "crop": "avocado",
        "version": "1.0.0",
        "name": "Avocado Dichogamous Pollination Pack v1",
        "description": (
            "Protects Hass/Fuerte synchronous flower-opening pollination windows against "
            "foraging drops, swarming weight loss, and heat/wind/spray disruption."
        ),
        "rules": [
            {
                "rule_id": "avocado_foraging_drop_peak_bloom",
                "name": "Avocado Peak Bloom Foraging Drop",
                "description": "Triggers when foraging activity drops below 0.45 during peak avocado bloom.",
                "trigger_type": "forage_dearth",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Inspect entrance traffic and verify competing floral attractants.",
                "jsonlogic_json": {
                    "and": [
                        {"!=": [{"var": "foraging_activity_index"}, None]},
                        {"<": [{"var": "foraging_activity_index"}, 0.45]},
                        {
                            "or": [
                                {"==": [{"var": "bloom_stage"}, "peak"]},
                                {
                                    "and": [
                                        {"!=": [{"var": "ndvi"}, None]},
                                        {">=": [{"var": "ndvi"}, 0.55]},
                                    ]
                                },
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "avocado_overnight_weight_swarm_guard",
                "name": "Avocado Overnight Weight Drop & Swarming Guard",
                "description": "Triggers on >= 1.2 kg 24h hive weight drop, swarming acoustics, or brood swing.",
                "trigger_type": "webhook_event",
                "action_type": "send_alert",
                "cooldown_minutes": 120,
                "recommended_action": "Check queen cells, add super space, and inspect for robbing.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "weight_delta_24h_kg"}, None]},
                                {"<=": [{"var": "weight_delta_24h_kg"}, -1.2]},
                            ]
                        },
                        {"==": [{"var": "acoustic_event"}, "swarming"]},
                        {
                            "and": [
                                {"!=": [{"var": "brood_temp_swing_c"}, None]},
                                {">=": [{"var": "brood_temp_swing_c"}, 2.5]},
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "avocado_heat_wind_spray_timing",
                "name": "Avocado Heat, Wind & Spray Protection",
                "description": "Protects active avocado pollinators from >= 33°C heat, >= 24 km/h wind, or sprays.",
                "trigger_type": "weather_threshold",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Halt agrochemical spraying and provide shaded hive water.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "ambient_temp_c"}, None]},
                                {">=": [{"var": "ambient_temp_c"}, 33.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "wind_kph"}, None]},
                                {">=": [{"var": "wind_kph"}, 24.0]},
                            ]
                        },
                        {"==": [{"var": "spray_window_active"}, True]},
                    ]
                },
            },
        ],
    },
    {
        "slug": "macadamia_pollination_v1",
        "crop": "macadamia",
        "version": "1.0.0",
        "name": "Macadamia Raceme Pollination Pack v1",
        "description": (
            "Monitors macadamia raceme bloom foraging density, colony absconding/swarming risk, "
            "and dry-wind pollen desiccation."
        ),
        "rules": [
            {
                "rule_id": "macadamia_foraging_drop_raceme_bloom",
                "name": "Macadamia Raceme Foraging Drop",
                "description": "Triggers when foraging index falls below 0.50 during macadamia raceme bloom.",
                "trigger_type": "forage_dearth",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Verify hive placement along orchard windbreaks and check colony strength.",
                "jsonlogic_json": {
                    "and": [
                        {"!=": [{"var": "foraging_activity_index"}, None]},
                        {"<": [{"var": "foraging_activity_index"}, 0.50]},
                        {
                            "or": [
                                {"==": [{"var": "bloom_stage"}, "peak"]},
                                {
                                    "and": [
                                        {"!=": [{"var": "ndvi"}, None]},
                                        {">=": [{"var": "ndvi"}, 0.52]},
                                    ]
                                },
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "macadamia_weight_drop_abscond_guard",
                "name": "Macadamia Weight Drop & Absconding Guard",
                "description": "Triggers on >= 1.0 kg 24h weight drop, swarming/queenless audio, or chilled brood.",
                "trigger_type": "webhook_event",
                "action_type": "send_alert",
                "cooldown_minutes": 120,
                "recommended_action": "Inspect brood nest and confirm queen presence immediately.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "weight_delta_24h_kg"}, None]},
                                {"<=": [{"var": "weight_delta_24h_kg"}, -1.0]},
                            ]
                        },
                        {"in": [{"var": "acoustic_event"}, ["swarming", "queenless"]]},
                        {
                            "and": [
                                {"!=": [{"var": "brood_temp_c"}, None]},
                                {"<": [{"var": "brood_temp_c"}, 32.0]},
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "macadamia_heat_humidity_spray_guard",
                "name": "Macadamia Heat, Dry Air & Spray Protection",
                "description": "Alerts on >= 32°C heat, < 35% humidity, >= 22 km/h wind, or active spray window.",
                "trigger_type": "weather_threshold",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Restrict sprays to post-sunset and top up apiary water stations.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "ambient_temp_c"}, None]},
                                {">=": [{"var": "ambient_temp_c"}, 32.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "humidity_pct"}, None]},
                                {"<": [{"var": "humidity_pct"}, 35.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "wind_kph"}, None]},
                                {">=": [{"var": "wind_kph"}, 22.0]},
                            ]
                        },
                        {"==": [{"var": "spray_window_active"}, True]},
                    ]
                },
            },
        ],
    },
    {
        "slug": "coffee_pollination_v1",
        "crop": "coffee",
        "version": "1.0.0",
        "name": "Coffee Blossom Flush Pollination Pack v1",
        "description": (
            "Tracks rain-triggered coffee blossom flush foraging, colony stability, "
            "and pesticide spray timing."
        ),
        "rules": [
            {
                "rule_id": "coffee_foraging_drop_blossom_flush",
                "name": "Coffee Blossom Flush Foraging Drop",
                "description": "Triggers when foraging drops below 0.48 during peak coffee blossom.",
                "trigger_type": "forage_dearth",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Check hive entrance orientation and blossom stage across rows.",
                "jsonlogic_json": {
                    "and": [
                        {"!=": [{"var": "foraging_activity_index"}, None]},
                        {"<": [{"var": "foraging_activity_index"}, 0.48]},
                        {
                            "or": [
                                {"==": [{"var": "bloom_stage"}, "peak"]},
                                {
                                    "and": [
                                        {"!=": [{"var": "ndvi"}, None]},
                                        {">=": [{"var": "ndvi"}, 0.50]},
                                    ]
                                },
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "coffee_weight_swarm_guard",
                "name": "Coffee Colony Weight & Swarming Guard",
                "description": "Triggers on >= 1.1 kg 24h hive weight drop, swarming audio, or >= 2.2°C brood swing.",
                "trigger_type": "webhook_event",
                "action_type": "send_alert",
                "cooldown_minutes": 120,
                "recommended_action": "Split overcrowded colonies or add honey supers ahead of main nectar flow.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "weight_delta_24h_kg"}, None]},
                                {"<=": [{"var": "weight_delta_24h_kg"}, -1.1]},
                            ]
                        },
                        {"==": [{"var": "acoustic_event"}, "swarming"]},
                        {
                            "and": [
                                {"!=": [{"var": "brood_temp_swing_c"}, None]},
                                {">=": [{"var": "brood_temp_swing_c"}, 2.2]},
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "coffee_heat_wind_spray_timing",
                "name": "Coffee Heat, Wind & Spray Window",
                "description": "Alerts on >= 34°C heat, >= 25 km/h wind, or active spray scheduling.",
                "trigger_type": "weather_threshold",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Defer fungicide/insecticide application until after petal drop.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "ambient_temp_c"}, None]},
                                {">=": [{"var": "ambient_temp_c"}, 34.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "wind_kph"}, None]},
                                {">=": [{"var": "wind_kph"}, 25.0]},
                            ]
                        },
                        {"==": [{"var": "spray_window_active"}, True]},
                    ]
                },
            },
        ],
    },
    {
        "slug": "sunflower_pollination_v1",
        "crop": "sunflower",
        "version": "1.0.0",
        "name": "Sunflower Anthesis Pollination Pack v1",
        "description": (
            "Guards high-nectar sunflower anthesis against foraging dips, heavy nectar-flow "
            "swarming, and midday heat/wind stress."
        ),
        "rules": [
            {
                "rule_id": "sunflower_foraging_drop_anthesis",
                "name": "Sunflower Anthesis Foraging Drop",
                "description": "Triggers when foraging activity drops below 0.52 during sunflower anthesis.",
                "trigger_type": "forage_dearth",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Assess pollen presentation and verify colony brood demand.",
                "jsonlogic_json": {
                    "and": [
                        {"!=": [{"var": "foraging_activity_index"}, None]},
                        {"<": [{"var": "foraging_activity_index"}, 0.52]},
                        {
                            "or": [
                                {"==": [{"var": "bloom_stage"}, "peak"]},
                                {
                                    "and": [
                                        {"!=": [{"var": "ndvi"}, None]},
                                        {">=": [{"var": "ndvi"}, 0.50]},
                                    ]
                                },
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "sunflower_nectar_flow_swarm_guard",
                "name": "Sunflower Nectar Flow Weight & Swarm Guard",
                "description": "Triggers on >= 1.5 kg 24h weight drop or swarming audio.",
                "trigger_type": "webhook_event",
                "action_type": "send_alert",
                "cooldown_minutes": 120,
                "recommended_action": "Inspect for swarm departure and ensure sufficient comb capacity.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "weight_delta_24h_kg"}, None]},
                                {"<=": [{"var": "weight_delta_24h_kg"}, -1.5]},
                            ]
                        },
                        {"==": [{"var": "acoustic_event"}, "swarming"]},
                    ]
                },
            },
            {
                "rule_id": "sunflower_heat_wind_spray_window",
                "name": "Sunflower Heat, Wind & Spray Window",
                "description": "Alerts on >= 35°C heat, >= 26 km/h wind, or active spray window.",
                "trigger_type": "weather_threshold",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Ventilate hive roofs and pause field sprays.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "ambient_temp_c"}, None]},
                                {">=": [{"var": "ambient_temp_c"}, 35.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "wind_kph"}, None]},
                                {">=": [{"var": "wind_kph"}, 26.0]},
                            ]
                        },
                        {"==": [{"var": "spray_window_active"}, True]},
                    ]
                },
            },
        ],
    },
    {
        "slug": "melons_pollination_v1",
        "crop": "melons",
        "version": "1.0.0",
        "name": "Melons Cucurbit Pollination Pack v1",
        "description": (
            "Protects early-morning cucurbit flower pollination windows (melons/squash) "
            "against low foraging, colony drift/swarming, and midday heat cutoffs."
        ),
        "rules": [
            {
                "rule_id": "melons_early_morning_foraging_drop",
                "name": "Melons Early-Morning Foraging Drop",
                "description": "Triggers when foraging drops below 0.55 during peak bloom or low soil moisture.",
                "trigger_type": "forage_dearth",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Verify irrigation scheduling and morning bee visitation on female flowers.",
                "jsonlogic_json": {
                    "and": [
                        {"!=": [{"var": "foraging_activity_index"}, None]},
                        {"<": [{"var": "foraging_activity_index"}, 0.55]},
                        {
                            "or": [
                                {"==": [{"var": "bloom_stage"}, "peak"]},
                                {
                                    "and": [
                                        {"!=": [{"var": "soil_moisture_pct"}, None]},
                                        {"<": [{"var": "soil_moisture_pct"}, 25.0]},
                                    ]
                                },
                            ]
                        },
                    ]
                },
            },
            {
                "rule_id": "melons_weight_brood_swarm_guard",
                "name": "Melons Colony Weight & Brood Guard",
                "description": "Triggers on >= 1.0 kg 24h weight drop, >= 2.0°C brood swing, or swarming audio.",
                "trigger_type": "webhook_event",
                "action_type": "send_alert",
                "cooldown_minutes": 120,
                "recommended_action": "Check colony population and shade hives near plastic-mulch blocks.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "weight_delta_24h_kg"}, None]},
                                {"<=": [{"var": "weight_delta_24h_kg"}, -1.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "brood_temp_swing_c"}, None]},
                                {">=": [{"var": "brood_temp_swing_c"}, 2.0]},
                            ]
                        },
                        {"==": [{"var": "acoustic_event"}, "swarming"]},
                    ]
                },
            },
            {
                "rule_id": "melons_heat_wind_spray_cutoff",
                "name": "Melons Heat, Wind & Spray Cutoff",
                "description": "Alerts on >= 31°C heat, >= 20 km/h wind, or active spray window.",
                "trigger_type": "weather_threshold",
                "action_type": "send_alert",
                "cooldown_minutes": 180,
                "recommended_action": "Apply sprays only after cucurbit flowers close in late afternoon.",
                "jsonlogic_json": {
                    "or": [
                        {
                            "and": [
                                {"!=": [{"var": "ambient_temp_c"}, None]},
                                {">=": [{"var": "ambient_temp_c"}, 31.0]},
                            ]
                        },
                        {
                            "and": [
                                {"!=": [{"var": "wind_kph"}, None]},
                                {">=": [{"var": "wind_kph"}, 20.0]},
                            ]
                        },
                        {"==": [{"var": "spray_window_active"}, True]},
                    ]
                },
            },
        ],
    },
]

_CROP_PACKS_BY_SLUG: Dict[str, Dict[str, Any]] = {p["slug"]: p for p in CROP_RECIPE_PACKS}


def list_crop_recipe_packs() -> List[Dict[str, Any]]:
    return [dict(p) for p in CROP_RECIPE_PACKS]


async def deploy_crop_recipe_pack(
    user_id: str,
    pack_slug: str,
    farm_blocks: Optional[List[str]] = None,
    channel_preference: str = "whatsapp",
) -> Dict[str, Any]:
    """
    Validate and install all JsonLogic rules from a versioned crop recipe pack
    across every requested farm block via `create_recipe`.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    slug = str(pack_slug or "").strip()
    pack = _CROP_PACKS_BY_SLUG.get(slug)
    if not pack:
        raise KeyError(f"Unknown crop recipe pack: {slug}")

    blocks: List[str] = []
    if farm_blocks:
        seen: set[str] = set()
        for b in farm_blocks:
            cleaned = str(b or "").strip()
            if cleaned and cleaned.lower() not in seen:
                seen.add(cleaned.lower())
                blocks.append(cleaned)
    if not blocks:
        blocks = ["default"]

    ch_pref = str(channel_preference or "whatsapp").strip().lower()
    if ch_pref not in recipes_mod.VALID_CHANNEL_PREFS:
        ch_pref = "whatsapp"

    # Validate every JsonLogic rule before installing
    for rule in pack["rules"]:
        ok, err = _check_jsonlogic_valid(rule["jsonlogic_json"])
        if not ok:
            raise ValueError(f"Invalid JsonLogic in pack {slug} ({rule['rule_id']}): {err}")

    installed_recipes: List[Dict[str, Any]] = []
    for block in blocks:
        block_slug = _SAFE_SLUG_RE.sub("_", block.lower()).strip("_") or "default"
        for rule in pack["rules"]:
            recipe_payload: Dict[str, Any] = {
                "slug": f"{pack['slug']}__{rule['rule_id']}__{block_slug}",
                "name": f"[{pack['crop'].title()} · {block}] {rule['name']}"[:120],
                "description": rule["description"],
                "source": "custom",
                "trigger_type": rule.get("trigger_type", "webhook_event"),
                "condition_json": {
                    "jsonlogic_json": rule["jsonlogic_json"],
                    "farm_block": block,
                    "crop": pack["crop"],
                    "crop_pack_slug": pack["slug"],
                    "crop_pack_version": pack["version"],
                    "rule_id": rule["rule_id"],
                },
                "action_type": rule.get("action_type", "send_alert"),
                "action_payload": {
                    "category": "hive_alert",
                    "crop": pack["crop"],
                    "crop_pack_slug": pack["slug"],
                    "crop_pack_version": pack["version"],
                    "farm_block": block,
                    "recommended_action": rule.get("recommended_action", ""),
                    "metadata": {
                        "jsonlogic_json": rule["jsonlogic_json"],
                        "farm_block": block,
                        "crop_pack_slug": pack["slug"],
                        "crop_pack_version": pack["version"],
                    },
                },
                "channel_preference": ch_pref,
                "cooldown_minutes": int(rule.get("cooldown_minutes", 180)),
                "enabled": True,
            }
            created = await recipes_mod.create_recipe(uid, recipe_payload, _resolve_preset=False)
            installed_recipes.append(created)

    return {
        "status": "deployed",
        "pack_slug": pack["slug"],
        "crop": pack["crop"],
        "version": pack["version"],
        "farm_blocks": blocks,
        "channel_preference": ch_pref,
        "installed_count": len(installed_recipes),
        "recipes": installed_recipes,
    }


# ---------------------------------------------------------------------------
# 5. FastAPI Route Registration
# ---------------------------------------------------------------------------


def register_kitchen_routes(app: FastAPI) -> None:
    """Register all CEBA Kitchen Platform endpoints (with and without trailing slash)."""

    async def _parse_json_obj(request: Request, cors: Dict[str, str], *, allow_empty: bool = False) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
        raw_bytes = await request.body()
        if not raw_bytes.strip():
            if allow_empty:
                return {}, None
            return None, JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
        try:
            body = json.loads(raw_bytes.decode("utf-8"))
        except Exception:
            return None, JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return None, JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
        return body, None

    @app.get("/api/v1/kitchen/devices")
    @app.get("/api/v1/kitchen/devices/")
    async def list_devices_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "devices:read")
        if auth_err is not None or not user:
            return auth_err
        devices = await list_sensor_devices(str(user["id"]))
        return JSONResponse(content={"devices": devices, "count": len(devices)}, headers=cors)

    @app.post("/api/v1/kitchen/devices")
    @app.post("/api/v1/kitchen/devices/")
    async def register_device_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "devices:manage")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_devices:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        body, err_resp = await _parse_json_obj(request, cors)
        if err_resp is not None or body is None:
            return err_resp

        try:
            device = await register_sensor_device(uid, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content=device, headers=cors)

    @app.post("/api/v1/kitchen/ingest/telemetry")
    @app.post("/api/v1/kitchen/ingest/telemetry/")
    async def ingest_telemetry_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "ingest:telemetry")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_ingest:{uid}", max_requests=120, window_seconds=60):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        body, err_resp = await _parse_json_obj(request, cors)
        if err_resp is not None or body is None:
            return err_resp

        try:
            result = await ingest_hardware_telemetry(uid, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=200, content=result, headers=cors)

    @app.get("/api/v1/kitchen/readings")
    @app.get("/api/v1/kitchen/readings/")
    async def list_readings_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "readings:read")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        device_id = (request.query_params.get("device_id") or "").strip() or None
        hive_id = (request.query_params.get("hive_id") or "").strip() or None
        raw_limit = request.query_params.get("limit")
        try:
            limit = int(raw_limit) if raw_limit is not None else 50
        except ValueError:
            limit = 50

        readings = await list_sensor_readings(uid, device_id=device_id, hive_id=hive_id, limit=limit)
        return JSONResponse(
            content={
                "readings": readings,
                "count": len(readings),
                "sensors_connected": len(readings) > 0,
            },
            headers=cors,
        )

    @app.get("/api/v1/kitchen/hooks")
    @app.get("/api/v1/kitchen/hooks/")
    async def list_hooks_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(
            request,
            "hooks:manage",
            alternate_scopes=("recipes:read",),
        )
        if auth_err is not None or not user:
            return auth_err
        hooks = await list_kitchen_hooks(str(user["id"]))
        return JSONResponse(content={"hooks": hooks, "count": len(hooks)}, headers=cors)

    @app.post("/api/v1/kitchen/hooks")
    @app.post("/api/v1/kitchen/hooks/")
    async def create_hook_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "hooks:manage")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_hooks:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        body, err_resp = await _parse_json_obj(request, cors)
        if err_resp is not None or body is None:
            return err_resp

        try:
            hook = await create_kitchen_hook(uid, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content=hook, headers=cors)

    @app.delete("/api/v1/kitchen/hooks/{hook_id}")
    @app.delete("/api/v1/kitchen/hooks/{hook_id}/")
    async def delete_hook_endpoint(hook_id: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "hooks:manage")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_hooks:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        deleted = await delete_kitchen_hook(uid, hook_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Hook not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": hook_id}, headers=cors)

    @app.post("/api/v1/kitchen/hooks/dispatch")
    @app.post("/api/v1/kitchen/hooks/dispatch/")
    async def dispatch_hook_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "hooks:dispatch")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_dispatch:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        body, err_resp = await _parse_json_obj(request, cors)
        if err_resp is not None or body is None:
            return err_resp

        try:
            result = await dispatch_kitchen_hook(uid, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=200, content=result, headers=cors)

    @app.get("/api/v1/kitchen/crop-packs")
    @app.get("/api/v1/kitchen/crop-packs/")
    async def list_crop_packs_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "recipes:read")
        if auth_err is not None or not user:
            return auth_err
        packs = list_crop_recipe_packs()
        return JSONResponse(content={"crop_packs": packs, "count": len(packs)}, headers=cors)

    @app.post("/api/v1/kitchen/crop-packs/{pack_slug}/deploy")
    @app.post("/api/v1/kitchen/crop-packs/{pack_slug}/deploy/")
    async def deploy_crop_pack_endpoint(pack_slug: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_kitchen_auth(request, "recipes:deploy")
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"kitchen_deploy:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        body, err_resp = await _parse_json_obj(request, cors, allow_empty=True)
        if err_resp is not None or body is None:
            return err_resp

        raw_blocks = body.get("farm_blocks")
        if raw_blocks is not None and not isinstance(raw_blocks, list):
            return JSONResponse(
                status_code=400,
                content={"error": "farm_blocks must be a list of strings"},
                headers=cors,
            )
        ch_pref = str(body.get("channel_preference") or "whatsapp")

        try:
            result = await deploy_crop_recipe_pack(
                uid,
                pack_slug,
                farm_blocks=raw_blocks,
                channel_preference=ch_pref,
            )
        except KeyError as exc:
            return JSONResponse(status_code=404, content={"error": str(exc)}, headers=cors)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=200, content=result, headers=cors)
