"""
BeeYield Email Verification Endpoints (Vercel-native).

Provides HMAC-signed email verification links + Resend/SMTP delivery + Supabase
Admin verification confirmation so email verification is enforced during signup
and before signin regardless of whether Supabase's built-in mailer or auto-confirm
is toggled.

Endpoints registered:
  POST /api/auth/send-verification   (and /api/v1/auth/send-verification)
  POST /api/auth/resend-verification (and /api/v1/auth/resend-verification)
  POST /api/auth/verify-email        (and /api/v1/auth/verify-email)
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import json
import logging
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple
from urllib.parse import quote, urlencode, urlparse

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

try:
    from api._signup_emails import _dispatch_email, _is_valid_email  # type: ignore
    from api._security_guards import allowed_cors_origins, check_rate_limit, strict_cors_headers  # type: ignore
except ImportError:
    from _signup_emails import _dispatch_email, _is_valid_email  # type: ignore
    from _security_guards import allowed_cors_origins, check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.email_verification")

VERIFICATION_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "https://www.beeyield.com",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
}

TOKEN_TTL_SECONDS = 24 * 60 * 60  # 24 hours
VALID_BACKENDS = {"shop", "beeyield", "ceba"}


def _normalize_backend(raw: Any) -> str:
    val = str(raw or "beeyield").strip().lower()
    return val if val in VALID_BACKENDS else "beeyield"


def _normalize_return_to(raw: Any, backend: str) -> str:
    val = str(raw or "").strip()
    if val.startswith("/") and not val.startswith("//"):
        return val
    return {
        "shop": "/shop-dashboard",
        "beeyield": "/beeyield-dashboard",
        "ceba": "/ceba",
    }.get(backend, "/beeyield-dashboard")


def _supabase_credentials_for_backend(backend: str) -> Tuple[str, str, str]:
    """Return (supabase_url, anon_or_publishable_key, service_role_key) for the given backend."""
    b = _normalize_backend(backend)
    if b == "ceba":
        url = (
            os.environ.get("SUPABASE_URL_CEBA")
            or os.environ.get("VITE_SUPABASE_URL_CEBA")
            or os.environ.get("SUPABASE_URL_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
            or os.environ.get("SUPABASE_URL")
            or os.environ.get("VITE_SUPABASE_URL")
            or ""
        )
        anon_key = (
            os.environ.get("SUPABASE_KEY_CEBA")
            or os.environ.get("VITE_SUPABASE_ANON_KEY_CEBA")
            or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("SUPABASE_ANON_KEY")
            or os.environ.get("VITE_SUPABASE_ANON_KEY")
            or ""
        )
        service_key = (
            os.environ.get("SUPABASE_SERVICE_ROLE_KEY_CEBA")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
            or ""
        )
    elif b == "shop":
        url = (
            os.environ.get("SUPABASE_URL_SHOP")
            or os.environ.get("VITE_SUPABASE_URL_SHOP")
            or os.environ.get("SUPABASE_URL")
            or os.environ.get("VITE_SUPABASE_URL")
            or ""
        )
        anon_key = (
            os.environ.get("SUPABASE_KEY_SHOP")
            or os.environ.get("VITE_SUPABASE_ANON_KEY_SHOP")
            or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("SUPABASE_ANON_KEY")
            or os.environ.get("VITE_SUPABASE_ANON_KEY")
            or ""
        )
        service_key = (
            os.environ.get("SUPABASE_SERVICE_ROLE_KEY_SHOP")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
            or ""
        )
    else:
        url = (
            os.environ.get("SUPABASE_URL_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
            or os.environ.get("SUPABASE_URL")
            or os.environ.get("VITE_SUPABASE_URL")
            or ""
        )
        anon_key = (
            os.environ.get("SUPABASE_KEY_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_ANON_KEY_BEEYIELD")
            or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("SUPABASE_ANON_KEY")
            or os.environ.get("VITE_SUPABASE_ANON_KEY")
            or ""
        )
        service_key = (
            os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
            or ""
        )
    return url.rstrip("/"), anon_key.strip(), service_key.strip()


def _signing_secret() -> bytes:
    raw = (
        os.environ.get("EMAIL_VERIFICATION_SECRET")
        or os.environ.get("SUPABASE_JWT_SECRET")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("SECRET_KEY")
        or ""
    ).strip()
    if not raw:
        return b""
    return hashlib.sha256(f"beeyield-email-verify-v1:{raw}".encode("utf-8")).digest()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    padded = raw + "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def create_verification_token(uid: str, email: str, backend: str, return_to: str) -> Optional[str]:
    secret = _signing_secret()
    if not secret:
        return None
    payload = {
        "uid": uid,
        "email": email.strip().lower(),
        "backend": _normalize_backend(backend),
        "return_to": _normalize_return_to(return_to, backend),
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
        "n": secrets.token_urlsafe(8),
    }
    encoded_payload = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(secret, encoded_payload.encode("ascii"), hashlib.sha256).digest()
    return f"{encoded_payload}.{_b64url_encode(sig)}"


def verify_verification_token(token: str) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    secret = _signing_secret()
    if not secret:
        return None, "Email verification secret is not configured on the server."
    if not token or "." not in token:
        return None, "Invalid verification link."
    parts = token.strip().split(".", 1)
    if len(parts) != 2:
        return None, "Invalid verification link."
    encoded_payload, encoded_sig = parts
    expected_sig = _b64url_encode(
        hmac.new(secret, encoded_payload.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(encoded_sig, expected_sig):
        return None, "Verification link is invalid or has been tampered with."
    try:
        payload = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
    except Exception:
        return None, "Malformed verification token."
    if not isinstance(payload, dict) or not payload.get("uid") or not payload.get("email"):
        return None, "Incomplete verification token."
    if int(payload.get("exp") or 0) < int(time.time()):
        return None, "This verification link has expired. Please request a new verification email."
    return payload, None


def _resolve_public_origin(request: Request, body: Dict[str, Any]) -> str:
    """Restrict email verification link origins strictly to allowlisted hosts (blocks phishing injection)."""
    allowed = allowed_cors_origins()
    default_origin = (os.environ.get("PUBLIC_SITE_URL") or "https://www.beeyield.com").strip().rstrip("/")
    candidates = [
        str(body.get("origin") or "").strip().rstrip("/"),
        (request.headers.get("origin") or "").strip().rstrip("/"),
    ]
    for candidate in candidates:
        if not candidate:
            continue
        parsed = urlparse(candidate)
        normalized = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
        if parsed.scheme in ("https", "http") and normalized in allowed:
            if parsed.scheme == "http" and (parsed.hostname or "").lower() not in ("localhost", "127.0.0.1"):
                continue
            return normalized
    return default_origin if default_origin in allowed else "https://www.beeyield.com"


def _build_verification_email(
    full_name: str,
    verify_url: str,
    backend: str,
) -> Tuple[str, str, str]:
    brand_area = {
        "shop": "BeeYield Honey Shop",
        "ceba": "BeeYield Admin Portal",
        "beeyield": "BeeYield Dashboard",
    }.get(backend, "BeeYield")

    safe_name = html.escape(full_name or "there")
    safe_url = html.escape(verify_url, quote=True)
    safe_area = html.escape(brand_area)

    subject = f"Verify your email address — {brand_area}"
    html_body = f"""
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #18231c; background: #fcfaf5; border-radius: 14px; overflow: hidden; border: 1px solid #e5e7eb;">
      <div style="background: #1B9157; color: #ffffff; padding: 26px 28px;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 800;">Verify Your Email Address</h1>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">{safe_area} • Account Activation</p>
      </div>
      <div style="padding: 28px; background: #ffffff; line-height: 1.65; font-size: 15px;">
        <p style="margin-top: 0;">Hi <strong>{safe_name}</strong>,</p>
        <p>Thank you for creating your account on <strong>{safe_area}</strong>. Before you can sign in, please confirm your email address by clicking the button below:</p>
        <p style="margin: 26px 0; text-align: center;">
          <a href="{safe_url}" style="display: inline-block; background: #1B9157; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 10px; font-weight: 700; font-size: 15px;">
            Verify My Email Address
          </a>
        </p>
        <p style="font-size: 13px; color: #4b5563;">This verification link will expire in <strong>24 hours</strong>. If you did not create this account, you can safely ignore this email.</p>
        <p style="font-size: 12px; color: #6b7280; word-break: break-all; margin-top: 18px; padding-top: 14px; border-top: 1px solid #f3f4f6;">
          If the button doesn&apos;t work, copy and paste this link into your browser:<br />
          <a href="{safe_url}" style="color: #1B9157;">{safe_url}</a>
        </p>
      </div>
    </div>
    """
    text_body = (
        f"Hi {full_name or 'there'},\n\n"
        f"Thank you for creating your account on {brand_area}.\n"
        "Please verify your email address before signing in by opening this link:\n\n"
        f"{verify_url}\n\n"
        "This link expires in 24 hours. If you did not create this account, you can ignore this email.\n"
    )
    return subject, html_body, text_body


async def _find_auth_user_by_email(
    client: httpx.AsyncClient,
    base_url: str,
    service_key: str,
    target_email: str,
) -> Optional[Dict[str, Any]]:
    wanted = target_email.strip().lower()
    if not base_url or not service_key or not wanted:
        return None
    try:
        resp = await client.get(
            f"{base_url}/auth/v1/admin/users?page=1&per_page=1000",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
            },
        )
        if resp.status_code >= 400:
            return None
        payload = resp.json()
        users = payload.get("users", []) if isinstance(payload, dict) else (payload if isinstance(payload, list) else [])
        for u in users:
            if isinstance(u, dict) and str(u.get("email") or "").strip().lower() == wanted:
                return u
    except Exception as exc:
        logger.warning("Failed to look up auth user by email: %s", exc)
    return None


async def _update_auth_user_verification_state(
    client: httpx.AsyncClient,
    base_url: str,
    service_key: str,
    uid: str,
    existing_meta: Dict[str, Any],
    *,
    pending: bool,
    confirm_email: bool = False,
) -> bool:
    if not base_url or not service_key or not uid:
        return False
    now_iso = datetime.now(timezone.utc).isoformat()
    next_meta = dict(existing_meta or {})
    next_meta["email_verification_pending"] = pending
    if pending:
        next_meta["email_verification_sent_at"] = now_iso
    else:
        next_meta["email_verified_at"] = now_iso

    update_body: Dict[str, Any] = {"user_metadata": next_meta}
    if confirm_email:
        update_body["email_confirm"] = True

    try:
        resp = await client.put(
            f"{base_url}/auth/v1/admin/users/{quote(uid, safe='')}",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
            },
            json=update_body,
        )
        return resp.status_code < 400
    except Exception as exc:
        logger.warning("Failed to update user verification metadata for %s: %s", uid, exc)
        return False


def register_email_verification_routes(app: FastAPI) -> None:
    """Mount email verification send/resend/confirm endpoints onto FastAPI app."""

    @app.post("/api/auth/send-verification")
    @app.post("/api/v1/auth/send-verification")
    async def send_verification_email(request: Request):
        cors = strict_cors_headers(request)
        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"send_verif_ip:{ip}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"ok": False, "detail": "Too many verification requests."}, headers=cors)

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
        bearer = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        if not bearer:
            return JSONResponse(
                status_code=401,
                content={"ok": False, "detail": "Missing authorization token"},
                headers=cors,
            )

        backend = _normalize_backend(body.get("backend"))
        return_to = _normalize_return_to(body.get("return_to") or body.get("returnTo"), backend)
        base_url, anon_key, service_key = _supabase_credentials_for_backend(backend)
        if not base_url or not (anon_key or service_key):
            return JSONResponse(
                status_code=200,
                content={"ok": False, "email_sent": False, "verification_required": False, "provider": "unconfigured"},
                headers=cors,
            )

        async with httpx.AsyncClient(timeout=12.0) as client:
            user_resp = await client.get(
                f"{base_url}/auth/v1/user",
                headers={
                    "apikey": anon_key or service_key,
                    "Authorization": f"Bearer {bearer}",
                },
            )
            if user_resp.status_code != 200:
                return JSONResponse(
                    status_code=401,
                    content={"ok": False, "detail": "Invalid session token"},
                    headers=cors,
                )
            user_data = user_resp.json()
            uid = str(user_data.get("id") or "").strip()
            email = str(user_data.get("email") or "").strip().lower()
            if not uid or not _is_valid_email(email):
                return JSONResponse(
                    status_code=400,
                    content={"ok": False, "detail": "Valid account email required"},
                    headers=cors,
                )

            existing_meta = user_data.get("user_metadata") if isinstance(user_data.get("user_metadata"), dict) else {}
            full_name = (
                str(body.get("full_name") or body.get("fullName") or "").strip()
                or str(existing_meta.get("full_name") or existing_meta.get("name") or "").strip()
                or f"{existing_meta.get('first_name', '')} {existing_meta.get('last_name', '')}".strip()
                or email.split("@")[0]
            )

            token = create_verification_token(uid, email, backend, return_to)
            if not token:
                return JSONResponse(
                    status_code=200,
                    content={"ok": False, "email_sent": False, "verification_required": False, "provider": "unconfigured"},
                    headers=cors,
                )

            origin = _resolve_public_origin(request, body)
            verify_query = urlencode({"token": token, "backend": backend, "returnTo": return_to})
            verify_url = f"{origin}/auth/verify-email?{verify_query}"
            subject, html_body, text_body = _build_verification_email(full_name, verify_url, backend)

            sent, provider = _dispatch_email([email], subject, html_body, text_body)
            marked_pending = False
            if sent and service_key:
                marked_pending = await _update_auth_user_verification_state(
                    client, base_url, service_key, uid, existing_meta, pending=True, confirm_email=False
                )

            return JSONResponse(
                status_code=200,
                content={
                    "ok": True,
                    "email_sent": sent,
                    "verification_required": bool(sent and marked_pending),
                    "provider": provider,
                },
                headers=cors,
            )

    @app.post("/api/auth/resend-verification")
    @app.post("/api/v1/auth/resend-verification")
    async def resend_verification_email(request: Request):
        cors = strict_cors_headers(request)
        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"resend_verif_ip:{ip}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"ok": False, "detail": "Too many verification requests."}, headers=cors)

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        email = str(body.get("email") or "").strip().lower()
        if not _is_valid_email(email):
            return JSONResponse(
                status_code=400,
                content={"ok": False, "detail": "Please provide a valid email address."},
                headers=cors,
            )

        backend = _normalize_backend(body.get("backend"))
        return_to = _normalize_return_to(body.get("return_to") or body.get("returnTo"), backend)
        base_url, _, service_key = _supabase_credentials_for_backend(backend)
        if not base_url or not service_key:
            return JSONResponse(
                status_code=200,
                content={"ok": True, "email_sent": False, "provider": "unconfigured"},
                headers=cors,
            )

        async with httpx.AsyncClient(timeout=12.0) as client:
            user_data = await _find_auth_user_by_email(client, base_url, service_key, email)
            if not user_data:
                return JSONResponse(
                    status_code=200,
                    content={
                        "ok": True,
                        "email_sent": False,
                        "message": "If an unverified account exists for this email, a verification link has been sent.",
                    },
                    headers=cors,
                )

            uid = str(user_data.get("id") or "").strip()
            existing_meta = user_data.get("user_metadata") if isinstance(user_data.get("user_metadata"), dict) else {}
            is_unverified = (not user_data.get("email_confirmed_at")) or bool(
                existing_meta.get("email_verification_pending") is True
            )
            if not is_unverified:
                return JSONResponse(
                    status_code=200,
                    content={
                        "ok": True,
                        "already_verified": True,
                        "email_sent": False,
                        "message": "This email address is already verified. You can sign in now.",
                    },
                    headers=cors,
                )

            token = create_verification_token(uid, email, backend, return_to)
            if not token:
                return JSONResponse(
                    status_code=200,
                    content={"ok": True, "email_sent": False, "provider": "unconfigured"},
                    headers=cors,
                )

            full_name = (
                str(existing_meta.get("full_name") or existing_meta.get("name") or "").strip()
                or f"{existing_meta.get('first_name', '')} {existing_meta.get('last_name', '')}".strip()
                or email.split("@")[0]
            )
            origin = _resolve_public_origin(request, body)
            verify_query = urlencode({"token": token, "backend": backend, "returnTo": return_to})
            verify_url = f"{origin}/auth/verify-email?{verify_query}"
            subject, html_body, text_body = _build_verification_email(full_name, verify_url, backend)

            sent, provider = _dispatch_email([email], subject, html_body, text_body)
            return JSONResponse(
                status_code=200,
                content={
                    "ok": True,
                    "email_sent": sent,
                    "provider": provider,
                    "message": "Verification email resent. Please check your inbox and spam folder."
                    if sent
                    else "Verification email provider not configured.",
                },
                headers=cors,
            )

    @app.post("/api/auth/verify-email")
    @app.post("/api/v1/auth/verify-email")
    async def confirm_verification_email(request: Request):
        cors = strict_cors_headers(request)
        ip = ((request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
              or (request.client.host if request.client else "") or "unknown")
        if not check_rate_limit(f"verify_email_ip:{ip}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"ok": False, "verified": False, "detail": "Too many verification attempts."}, headers=cors)

        try:
            body = await request.json()
            if not isinstance(body, dict):
                body = {}
        except Exception:
            body = {}

        token = str(body.get("token") or "").strip()
        payload, err_msg = verify_verification_token(token)
        if err_msg or not payload:
            return JSONResponse(
                status_code=400,
                content={"ok": False, "verified": False, "detail": err_msg or "Invalid verification link."},
                headers=cors,
            )

        uid = str(payload["uid"])
        email = str(payload["email"])
        backend = _normalize_backend(payload.get("backend"))
        return_to = _normalize_return_to(payload.get("return_to"), backend)

        base_url, _, service_key = _supabase_credentials_for_backend(backend)
        if not base_url or not service_key:
            return JSONResponse(
                status_code=503,
                content={"ok": False, "verified": False, "detail": "Verification service is temporarily unavailable."},
                headers=cors,
            )

        async with httpx.AsyncClient(timeout=12.0) as client:
            existing_meta: Dict[str, Any] = {}
            try:
                get_resp = await client.get(
                    f"{base_url}/auth/v1/admin/users/{quote(uid, safe='')}",
                    headers={
                        "apikey": service_key,
                        "Authorization": f"Bearer {service_key}",
                    },
                )
                if get_resp.status_code == 200:
                    user_obj = get_resp.json()
                    if isinstance(user_obj, dict) and isinstance(user_obj.get("user_metadata"), dict):
                        existing_meta = user_obj["user_metadata"]
            except Exception as exc:
                logger.warning("Failed to fetch user %s before email confirmation: %s", uid, exc)

            ok = await _update_auth_user_verification_state(
                client,
                base_url,
                service_key,
                uid,
                existing_meta,
                pending=False,
                confirm_email=True,
            )
            if not ok:
                return JSONResponse(
                    status_code=500,
                    content={"ok": False, "verified": False, "detail": "Could not activate your account. Please try again."},
                    headers=cors,
                )

        return JSONResponse(
            status_code=200,
            content={
                "ok": True,
                "verified": True,
                "email": email,
                "backend": backend,
                "return_to": return_to,
            },
            headers=cors,
        )
