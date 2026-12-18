"""
BeeYield & Shop Multi-Tenant Security Guards (FastAPI / Vercel Serverless).

Separates three layers on every protected backend call:
  1. Authentication: server-side JWT verification + verified email check (`require_verified_user`).
  2. Tenant Isolation: explicit `shop_memberships` check (`require_shop_access`) blocking Cross-Shop IDOR.
  3. Transport & Abuse Defense: strict origin-locked CORS (`strict_cors_headers`), sliding-window
     rate limiting (`check_rate_limit`), and PII/secret-safe security audit logging (`log_security_audit_event`).
"""

from __future__ import annotations

import logging
import os
import time
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse

from api._admin_beeyield import (
    _auth_project_candidates,
    _beeyield_service_key,
    _beeyield_url,
    _is_admin_user_payload,
    _is_email_verified,
)

logger = logging.getLogger("beeyield.security")

_DEFAULT_ALLOWED_ORIGINS = {
    "https://www.beeyield.com",
    "https://beeyield.com",
    "http://localhost:5173",
    "http://localhost:8080",
    "http://127.0.0.1:5173",
}

_SENSITIVE_KEYS = frozenset({"password", "password_hash", "token", "access_token", "refresh_token", "cookie", "authorization", "secret"})
_RATE_LIMIT_BUCKETS: Dict[str, List[float]] = {}
_BEEYIELD_ACCESS_CACHE: Dict[str, Tuple[bool, float]] = {}
_BEEYIELD_ACCESS_CACHE_TTL_S = 60.0
_SOLE_ADMIN_EMAIL = "timothynduva349@gmail.com"


def allowed_cors_origins() -> set[str]:
    origins = set(_DEFAULT_ALLOWED_ORIGINS)
    extra = os.environ.get("CORS_ALLOWED_ORIGINS") or ""
    for item in extra.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned:
            origins.add(cleaned)
    return origins


def strict_cors_headers(request: Optional[Request] = None) -> Dict[str, str]:
    """
    Lock CORS strictly to exact allowlisted frontend origins.
    Never combines wildcard '*' with Access-Control-Allow-Credentials.
    """
    origin = ""
    if request is not None:
        origin = (request.headers.get("origin") or request.headers.get("Origin") or "").strip().rstrip("/")
    allowed = allowed_cors_origins()
    resolved = origin if origin in allowed else "https://www.beeyield.com"
    return {
        "Access-Control-Allow-Origin": resolved,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-CSRF-Token, X-Backend",
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin",
    }


def check_rate_limit(bucket_key: str, max_requests: int = 10, window_seconds: int = 900) -> bool:
    """Sliding-window in-memory rate limiter. Returns True if allowed, False if throttled."""
    now = time.time()
    cutoff = now - window_seconds
    hits = [ts for ts in _RATE_LIMIT_BUCKETS.get(bucket_key, []) if ts > cutoff]
    if len(hits) >= max_requests:
        _RATE_LIMIT_BUCKETS[bucket_key] = hits
        return False
    hits.append(now)
    if len(_RATE_LIMIT_BUCKETS) > 5000:
        _RATE_LIMIT_BUCKETS.clear()
    _RATE_LIMIT_BUCKETS[bucket_key] = hits
    return True


def sanitize_audit_metadata(meta: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not isinstance(meta, dict):
        return {}
    return {k: v for k, v in meta.items() if str(k).strip().lower() not in _SENSITIVE_KEYS}


def log_security_audit_event(
    event_type: str,
    user_id: Optional[str] = None,
    ip: Optional[str] = None,
    target_shop_id: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Emit structured security audit log without ever recording passwords, tokens, or cookies."""
    entry = {
        "event_type": event_type,
        "user_id": user_id,
        "ip": ip,
        "target_shop_id": target_shop_id,
        "metadata": sanitize_audit_metadata(metadata),
        "ts": time.time(),
    }
    logger.info("SECURITY_AUDIT %s", entry)
    return entry


async def require_verified_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """Verify Supabase JWT server-side and enforce verified email for user & shop endpoints."""
    cors = strict_cors_headers(request)
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        return None, JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)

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
                        if not _is_email_verified(data):
                            return None, JSONResponse(
                                status_code=403,
                                content={"error": "Verified email required"},
                                headers=cors,
                            )
                        return data, None
            except Exception:
                continue

    return None, JSONResponse(status_code=401, content={"error": "Session invalid or expired"}, headers=cors)


async def require_shop_access(
    request: Request,
    shop_id: str,
    allowed_roles: Iterable[str] = ("owner", "manager"),
) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """
    Multi-tenant shop authorization guard (blocks Cross-Shop IDOR).
    Verifies both authenticated verified user AND an active `shop_memberships` row for `shop_id`.
    """
    cors = strict_cors_headers(request)
    user, err = await require_verified_user(request)
    if err is not None or not user:
        return None, None, err

    clean_shop_id = (shop_id or "").strip()
    if not clean_shop_id:
        return None, None, JSONResponse(status_code=403, content={"error": "Shop access denied"}, headers=cors)

    sb_url = _beeyield_url()
    sb_key = _beeyield_service_key()
    if not sb_url or not sb_key:
        return None, None, JSONResponse(status_code=403, content={"error": "Shop access denied"}, headers=cors)

    uid = str(user.get("id") or "")
    allowed_set = {r.strip().lower() for r in allowed_roles}
    url = (
        f"{sb_url}/rest/v1/shop_memberships"
        f"?user_id=eq.{quote(uid, safe='')}&shop_id=eq.{quote(clean_shop_id, safe='')}&status=eq.active&select=*"
    )
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                url,
                headers={"apikey": sb_key, "Authorization": f"Bearer {sb_key}", "Accept": "application/json"},
            )
            rows = resp.json() if resp.status_code == 200 else []
    except Exception:
        rows = []

    if not isinstance(rows, list) or not rows:
        log_security_audit_event("shop_access_denied", user_id=uid, target_shop_id=clean_shop_id)
        return None, None, JSONResponse(status_code=403, content={"error": "Shop access denied"}, headers=cors)

    membership = rows[0]
    role = str(membership.get("role") or "").strip().lower()
    if role not in allowed_set:
        log_security_audit_event("shop_role_denied", user_id=uid, target_shop_id=clean_shop_id, metadata={"role": role})
        return None, None, JSONResponse(status_code=403, content={"error": "Shop access denied"}, headers=cors)

    return user, membership, None


def clear_beeyield_access_cache(user_id: Optional[str] = None) -> None:
    """Clear cached BeeYield entitlement decisions (all users or a specific `user_id`)."""
    if user_id is None:
        _BEEYIELD_ACCESS_CACHE.clear()
        return
    _BEEYIELD_ACCESS_CACHE.pop(str(user_id).strip(), None)


async def user_has_beeyield_access(user: Dict[str, Any]) -> bool:
    """
    Check whether a verified user holds BeeYield dashboard entitlement.
    Allows verified admins immediately; otherwise checks `public.profiles`
    (`beeyield_access`, `role`) with a 60s TTL in-memory cache.
    """
    if not isinstance(user, dict):
        return False

    email = str(user.get("email") or "").strip().lower()
    if _is_admin_user_payload(user) or (email == _SOLE_ADMIN_EMAIL and _is_email_verified(user)):
        return True

    uid = str(user.get("id") or user.get("sub") or "").strip()
    if not uid:
        return False

    now = time.monotonic()
    cached = _BEEYIELD_ACCESS_CACHE.get(uid)
    if cached is not None:
        allowed, cached_at = cached
        if (now - cached_at) < _BEEYIELD_ACCESS_CACHE_TTL_S:
            return allowed
        _BEEYIELD_ACCESS_CACHE.pop(uid, None)

    sb_url = _beeyield_url()
    sb_key = _beeyield_service_key()
    if not sb_url or not sb_key:
        return False

    url = f"{sb_url}/rest/v1/profiles?id=eq.{quote(uid, safe='')}&select=beeyield_access,role&limit=1"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                url,
                headers={"apikey": sb_key, "Authorization": f"Bearer {sb_key}", "Accept": "application/json"},
            )
        if resp.status_code != 200:
            return False
        rows = resp.json()
    except Exception:
        return False

    has_access = False
    if isinstance(rows, list) and rows:
        row = rows[0] if isinstance(rows[0], dict) else {}
        role = str(row.get("role") or "").strip().lower()
        has_access = (row.get("beeyield_access") is True) or (role in {"admin", "super_admin", "superadmin"})

    if len(_BEEYIELD_ACCESS_CACHE) >= 5000:
        _BEEYIELD_ACCESS_CACHE.clear()
    _BEEYIELD_ACCESS_CACHE[uid] = (has_access, now)
    return has_access


async def require_beeyield_user(
    request: Request,
    *,
    _verify_fn: Optional[Any] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    """
    Enforce authenticated verified user AND BeeYield dashboard entitlement
    (`public.profiles.beeyield_access = true` or admin role).
    """
    verifier = _verify_fn if _verify_fn is not None else require_verified_user
    user, err = await verifier(request)
    if err is not None or not user:
        return None, err

    if await user_has_beeyield_access(user):
        return user, None

    uid = str(user.get("id") or user.get("sub") or "").strip() or None
    client_obj = getattr(request, "client", None)
    ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (
        client_obj.host if client_obj else ""
    ) or "unknown"
    log_security_audit_event("beeyield_access_denied", user_id=uid, ip=ip)
    return None, JSONResponse(
        status_code=403,
        content={
            "error": "BeeYield dashboard account required",
            "code": "BEEYIELD_ACCESS_REQUIRED",
        },
        headers=strict_cors_headers(request),
    )
