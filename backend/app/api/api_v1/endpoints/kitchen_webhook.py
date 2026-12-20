"""
CEBA Kitchen Public Webhook Endpoints:
  - `POST /kitchen/webhooks/telemetry` (mounted under `/api/v1` -> `/api/v1/kitchen/webhooks/telemetry`)
  - `POST /kitchen/webhooks/spray-schedule` (mounted under `/api/v1` -> `/api/v1/kitchen/webhooks/spray-schedule`)

Enforces:
  - Raw body size cap of `262144` bytes (256 KB) -> HTTP `413` BEFORE JSON parsing.
  - Fail-closed auth via `X-CEBA-Webhook-Key` (SHA-256 `key_hash` in `ceba_webhook_keys`)
    OR `X-CEBA-Signature` (`sha256=<hex>` HMAC-SHA256) + bound `device_id` in `device_registry`.
  - Per-device/per-tenant sliding-window rate limiting -> HTTP `429`.
  - Strict Pydantic v2 finite-bounds validation -> HTTP `422` / `400`.
  - Never trusts unauthenticated `farmer_id`/`user_id` from request JSON bodies.
"""

from __future__ import annotations

import json
import logging
import math
import os
from typing import Any, Dict, Optional, Tuple

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.schemas.kitchen_ingestion import (
    CropSpraySchedulePayload,
    LoRaWANProbeWebhookPayload,
)
from app.services.kitchen_ingestion import (
    CebaWebhookKeyResolver,
    KitchenIngestionService,
    MAX_WEBHOOK_BODY_BYTES,
    extract_device_id_from_payload,
    verify_kitchen_signature,
)

logger = logging.getLogger("beeyield.kitchen_webhook")

router = APIRouter(tags=["CEBA Kitchen Webhooks"])

_OVERRIDE_SERVICE: Optional[KitchenIngestionService] = None
_OVERRIDE_RESOLVER: Optional[CebaWebhookKeyResolver] = None
_OVERRIDE_DEVICE_REGISTRY: Any = None
_OVERRIDE_RECIPE_REPO: Any = None
_OVERRIDE_PROACTIVE_WORKER: Any = None
_DEFAULT_SERVICE: Optional[KitchenIngestionService] = None
_CACHED_SERVICE: Optional[KitchenIngestionService] = None
_CACHED_SERVICE_DEPS: Optional[Tuple[Any, Any, Any, Any]] = None


class _NonFiniteJsonError(ValueError):
    """Raised when incoming JSON contains NaN, Infinity, or -Infinity."""


def _reject_json_constant(const: str) -> Any:
    raise _NonFiniteJsonError(f"Non-finite JSON constant '{const}' is not allowed")


def _json_safe_error_detail(val: Any) -> Any:
    """Recursively sanitize Pydantic ValidationError dicts for strict JSON serialization."""
    if val is None or isinstance(val, (bool, str, int)):
        return val
    if isinstance(val, float):
        return val if math.isfinite(val) else str(val)
    if isinstance(val, BaseException):
        return str(val)
    if isinstance(val, dict):
        return {str(k): _json_safe_error_detail(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_json_safe_error_detail(v) for v in val]
    return str(val)


def set_kitchen_webhook_deps(
    *,
    ingestion_service: Optional[KitchenIngestionService] = None,
    webhook_key_resolver: Optional[CebaWebhookKeyResolver] = None,
    device_registry: Any = None,
    recipe_repo: Any = None,
    proactive_worker: Any = None,
) -> None:
    """Inject or reset test doubles for CEBA Kitchen webhook dependencies."""
    global _OVERRIDE_SERVICE, _OVERRIDE_RESOLVER, _OVERRIDE_DEVICE_REGISTRY
    global _OVERRIDE_RECIPE_REPO, _OVERRIDE_PROACTIVE_WORKER, _DEFAULT_SERVICE
    global _CACHED_SERVICE, _CACHED_SERVICE_DEPS
    _OVERRIDE_SERVICE = ingestion_service
    _OVERRIDE_RESOLVER = webhook_key_resolver
    _OVERRIDE_DEVICE_REGISTRY = device_registry
    _OVERRIDE_RECIPE_REPO = recipe_repo
    _OVERRIDE_PROACTIVE_WORKER = proactive_worker
    _DEFAULT_SERVICE = None
    _CACHED_SERVICE = None
    _CACHED_SERVICE_DEPS = None


def _deps_match(a: Optional[Tuple[Any, Any, Any, Any]], b: Tuple[Any, Any, Any, Any]) -> bool:
    if a is None or len(a) != len(b):
        return False
    return all(x is y for x, y in zip(a, b, strict=True))


def _get_service(request: Request) -> KitchenIngestionService:
    global _DEFAULT_SERVICE, _CACHED_SERVICE, _CACHED_SERVICE_DEPS
    app_state = getattr(getattr(request, "app", None), "state", None)
    state_service = getattr(app_state, "kitchen_ingestion_service", None) if app_state else None
    if state_service is not None:
        return state_service

    if _OVERRIDE_SERVICE is not None:
        return _OVERRIDE_SERVICE

    state_resolver = getattr(app_state, "kitchen_webhook_key_resolver", None) if app_state else None
    state_registry = getattr(app_state, "kitchen_device_registry", None) if app_state else None
    state_recipe_repo = getattr(app_state, "ceba_recipes_repo", None) if app_state else None
    state_worker = getattr(app_state, "proactive_worker", None) if app_state else None

    eff_recipe_repo = _OVERRIDE_RECIPE_REPO if _OVERRIDE_RECIPE_REPO is not None else state_recipe_repo
    eff_worker = _OVERRIDE_PROACTIVE_WORKER if _OVERRIDE_PROACTIVE_WORKER is not None else state_worker
    eff_registry = _OVERRIDE_DEVICE_REGISTRY if _OVERRIDE_DEVICE_REGISTRY is not None else state_registry
    eff_resolver = _OVERRIDE_RESOLVER if _OVERRIDE_RESOLVER is not None else state_resolver
    deps_tuple = (eff_recipe_repo, eff_worker, eff_registry, eff_resolver)

    if any(x is not None for x in deps_tuple):
        if app_state is not None:
            cached_deps = getattr(app_state, "_cached_kitchen_service_deps", None)
            cached_svc = getattr(app_state, "_cached_kitchen_service", None)
            if cached_svc is not None and _deps_match(cached_deps, deps_tuple):
                return cached_svc
            svc = KitchenIngestionService(
                recipe_repo=eff_recipe_repo,
                proactive_worker=eff_worker,
                device_registry=eff_registry,
                webhook_key_resolver=eff_resolver,
            )
            app_state._cached_kitchen_service = svc
            app_state._cached_kitchen_service_deps = deps_tuple
            return svc

        if _CACHED_SERVICE is not None and _deps_match(_CACHED_SERVICE_DEPS, deps_tuple):
            return _CACHED_SERVICE
        _CACHED_SERVICE = KitchenIngestionService(
            recipe_repo=eff_recipe_repo,
            proactive_worker=eff_worker,
            device_registry=eff_registry,
            webhook_key_resolver=eff_resolver,
        )
        _CACHED_SERVICE_DEPS = deps_tuple
        return _CACHED_SERVICE

    if _DEFAULT_SERVICE is None:
        _DEFAULT_SERVICE = KitchenIngestionService()
    return _DEFAULT_SERVICE


def _extract_webhook_key(request: Request) -> Tuple[Optional[str], bool]:
    for header_name in request.headers.keys():
        if header_name.lower() == "x-ceba-webhook-key":
            raw = (request.headers.get(header_name) or "").strip()
            return (raw or None), True

    auth = (request.headers.get("authorization") or request.headers.get("Authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        if token.startswith("ceba_wh_"):
            return token, True
    return None, False


def _get_signing_secret() -> Optional[str]:
    env_val = os.environ.get("CEBA_KITCHEN_SIGNING_SECRET")
    if env_val is not None:
        return env_val.strip()
    return None


async def _read_bounded_body(request: Request) -> Tuple[Optional[bytes], Optional[JSONResponse]]:
    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            if int(raw_len) > MAX_WEBHOOK_BODY_BYTES:
                return None, JSONResponse(
                    status_code=413,
                    content={"detail": f"Payload exceeds {MAX_WEBHOOK_BODY_BYTES} bytes"},
                )
        except ValueError:
            pass

    raw_body = await request.body()
    if len(raw_body) > MAX_WEBHOOK_BODY_BYTES:
        return None, JSONResponse(
            status_code=413,
            content={"detail": f"Payload exceeds {MAX_WEBHOOK_BODY_BYTES} bytes"},
        )
    return raw_body, None


async def _authenticate_and_parse(
    request: Request,
    service: KitchenIngestionService,
) -> Tuple[
    Optional[Dict[str, Any]],
    Optional[Dict[str, Any]],
    Optional[Dict[str, Any]],
    Optional[JSONResponse],
]:
    """
    Enforce body cap -> fail-closed auth -> JSON object parse -> device resolution.
    Returns `(payload_dict, auth_context, device_binding, error_response)`.
    """
    raw_body, size_err = await _read_bounded_body(request)
    if size_err is not None or raw_body is None:
        return None, None, None, size_err

    raw_key, has_key_header = _extract_webhook_key(request)
    sig_header = request.headers.get("x-ceba-signature")

    auth_context: Optional[Dict[str, Any]] = None
    verified_via_hmac = False

    if has_key_header:
        if not raw_key:
            return (
                None,
                None,
                None,
                JSONResponse(status_code=401, content={"detail": "Invalid or missing webhook key"}),
            )
        auth_context = await service.webhook_key_resolver.resolve(raw_key)
        if not auth_context:
            return (
                None,
                None,
                None,
                JSONResponse(status_code=401, content={"detail": "Invalid or revoked webhook key"}),
            )
        scopes = auth_context.get("scopes") or []
        if "ingest:telemetry" not in scopes:
            return (
                None,
                None,
                None,
                JSONResponse(
                    status_code=403,
                    content={"detail": "Insufficient scope: requires ingest:telemetry"},
                ),
            )
    else:
        if not verify_kitchen_signature(raw_body, sig_header, _get_signing_secret()):
            return (
                None,
                None,
                None,
                JSONResponse(
                    status_code=401,
                    content={"detail": "Missing or invalid webhook authentication"},
                ),
            )
        verified_via_hmac = True

    try:
        payload = json.loads(raw_body.decode("utf-8"), parse_constant=_reject_json_constant)
    except _NonFiniteJsonError as exc:
        return (
            None,
            None,
            None,
            JSONResponse(status_code=422, content={"detail": str(exc)}),
        )
    except Exception:
        return (
            None,
            None,
            None,
            JSONResponse(status_code=400, content={"detail": "Invalid JSON payload"}),
        )

    if not isinstance(payload, dict):
        return (
            None,
            None,
            None,
            JSONResponse(status_code=400, content={"detail": "Webhook payload must be a JSON object"}),
        )

    device_id = extract_device_id_from_payload(payload)
    device_binding: Optional[Dict[str, Any]] = None
    if device_id:
        device_binding = await service.resolve_device(device_id)

    if verified_via_hmac:
        if not device_id or device_binding is None:
            return (
                None,
                None,
                None,
                JSONResponse(
                    status_code=401,
                    content={"detail": "HMAC-authenticated webhook requires a bound device_id"},
                ),
            )

    if auth_context is not None and device_binding is not None:
        auth_farmer = str(auth_context.get("farmer_id") or auth_context.get("user_id") or "").strip()
        dev_farmer = str(device_binding.get("farmer_id") or device_binding.get("user_id") or "").strip()
        if auth_farmer and dev_farmer and auth_farmer != dev_farmer:
            return (
                None,
                None,
                None,
                JSONResponse(
                    status_code=403,
                    content={"detail": "Device does not belong to authenticated tenant"},
                ),
            )

    farmer_key = (
        (device_binding or {}).get("farmer_id")
        or (auth_context or {}).get("farmer_id")
        or (auth_context or {}).get("user_id")
        or "unknown"
    )
    rate_bucket = f"kitchen:{farmer_key}:{device_id or 'global'}"
    if not service.check_rate_limit(rate_bucket):
        return (
            None,
            None,
            None,
            JSONResponse(status_code=429, content={"detail": "Ingestion rate limit exceeded"}),
        )

    return payload, auth_context, device_binding, None


@router.post("/kitchen/webhooks/telemetry")
@router.post("/kitchen/webhooks/telemetry/")
async def ingest_kitchen_telemetry_webhook(request: Request):
    """Public CEBA Kitchen webhook for LoRaWAN (TTN/ChirpStack) & soil/weather probes."""
    service = _get_service(request)
    payload, auth_context, device_binding, err_resp = await _authenticate_and_parse(request, service)
    if err_resp is not None or payload is None:
        return err_resp

    try:
        validated = LoRaWANProbeWebhookPayload.model_validate(payload)
    except ValidationError as exc:
        return JSONResponse(status_code=422, content={"detail": _json_safe_error_detail(exc.errors())})

    try:
        result = await service.ingest_telemetry_webhook(
            validated,
            auth_context=auth_context,
            device_binding=device_binding,
            source="webhook",
        )
    except PermissionError as exc:
        return JSONResponse(status_code=403, content={"detail": str(exc)})
    except ValueError as exc:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    return JSONResponse(status_code=200, content=result.model_dump(mode="json"))


@router.post("/kitchen/webhooks/spray-schedule")
@router.post("/kitchen/webhooks/spray-schedule/")
async def ingest_kitchen_spray_schedule_webhook(request: Request):
    """Public CEBA Kitchen webhook for crop/orchard spray-window schedules."""
    service = _get_service(request)
    payload, auth_context, device_binding, err_resp = await _authenticate_and_parse(request, service)
    if err_resp is not None or payload is None:
        return err_resp

    try:
        validated = CropSpraySchedulePayload.model_validate(payload)
    except ValidationError as exc:
        return JSONResponse(status_code=422, content={"detail": _json_safe_error_detail(exc.errors())})

    try:
        result = await service.ingest_spray_schedule(
            validated,
            auth_context=auth_context,
            device_binding=device_binding,
            source="webhook",
        )
    except PermissionError as exc:
        return JSONResponse(status_code=403, content={"detail": str(exc)})
    except ValueError as exc:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    return JSONResponse(status_code=200, content=result.model_dump(mode="json"))
