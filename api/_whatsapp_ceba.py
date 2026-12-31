"""
BeeYield WhatsApp Messaging, Notifications & CEBA AI Bot (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Supports:
  - Meta WhatsApp Cloud API (Graph API v27.0+) with X-Hub-Signature-256 HMAC-SHA256 verification
  - Twilio WhatsApp Business API with X-Twilio-Signature HMAC-SHA1 verification
  - Honest `dry_run` mode when provider credentials are not configured
  - OTP phone linking & verification, STOP/START opt-out/in, 1/Kweli & 2/Sio Kweli ground-truth verdicts,
    BRIEF/STATUS quick commands, natural-language CEBA AI mobile chat, and daily briefing cron.
  - Strictly sets `sensors_connected: False` when no hardware IoT sensors are reporting.
"""

from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import inspect
import ipaddress
import json
import logging
import os
import re
import secrets
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urljoin, urlparse
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse, Response
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._beegpt import generate_beegpt_completion
    from api._ceba_history_sync import sync_whatsapp_turn_to_ceba_history
    from api._ceba_memory import contains_sensitive_secret
    from api._ceba_recipes import resolve_local_hour, validate_timezone_name
    from api._satellite_hourly import _is_valid_cron_or_admin, _verify_bearer_user
    from api._security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers
    from api._sms_alerts import parse_farmer_sms_reply
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _beegpt import generate_beegpt_completion  # type: ignore
    from _ceba_history_sync import sync_whatsapp_turn_to_ceba_history  # type: ignore
    from _ceba_memory import contains_sensitive_secret  # type: ignore
    from _ceba_recipes import resolve_local_hour, validate_timezone_name  # type: ignore
    from _satellite_hourly import _is_valid_cron_or_admin, _verify_bearer_user  # type: ignore
    from _security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore
    from _sms_alerts import parse_farmer_sms_reply  # type: ignore

_ORIG_VERIFY_BEARER_USER = _verify_bearer_user


async def _require_beeyield_wa_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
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

try:
    from api._image_edge import analyze_image_bytes
except ImportError:
    try:
        from _image_edge import analyze_image_bytes  # type: ignore
    except ImportError:
        analyze_image_bytes = None  # type: ignore

try:
    from api._acoustic_edge import analyze_audio_bytes
except ImportError:
    try:
        from _acoustic_edge import analyze_audio_bytes  # type: ignore
    except ImportError:
        analyze_audio_bytes = None  # type: ignore

_ORIG_ANALYZE_IMAGE_BYTES = analyze_image_bytes
_ORIG_ANALYZE_AUDIO_BYTES = analyze_audio_bytes
_ORIG_GENERATE_BEEGPT_COMPLETION = generate_beegpt_completion

try:
    import api._whatsapp_media_pipeline as _media_pipe
except ImportError:
    try:
        import _whatsapp_media_pipeline as _media_pipe  # type: ignore
    except ImportError:
        _media_pipe = None  # type: ignore

logger = logging.getLogger("beeyield.whatsapp_ceba")

_PHONE_E164_RE = re.compile(r"^\+[1-9]\d{8,14}$")
_TABLE_SEP_RE = re.compile(r"^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$")
_MAX_WHATSAPP_CHUNK_CHARS = 3800
_MAX_TWILIO_WHATSAPP_CHUNK_CHARS = 1500
_MAX_WHATSAPP_MEDIA_BYTES = 12 * 1024 * 1024  # 12 MB max media download
_ALLOWED_MEDIA_EXACT_HOSTS = frozenset(
    {
        "graph.facebook.com",
        "lookaside.fbsbx.com",
        "api.twilio.com",
        "media.twiliocdn.com",
    }
)
_ALLOWED_META_MEDIA_EXACT_HOSTS = frozenset(
    {
        "graph.facebook.com",
        "lookaside.fbsbx.com",
    }
)
_SWAHILI_SINGLE_WORDS = frozenset(
    {
        "habari",
        "mambo",
        "nyuki",
        "mzinga",
        "mizinga",
        "asali",
        "malkia",
        "kupe",
        "varroa",
        "hali",
        "muhtasari",
        "msaada",
        "kumbusha",
        "kumbuka",
        "acha",
        "anza",
        "sauti",
        "picha",
        "mavuno",
        "uchavushaji",
        "lugha",
        "asante",
        "shamba",
        "ripoti",
        "kweli",
        "kiswahili",
        "kiota",
        "viota",
        "karibu",
        "tafadhali",
        "kesho",
        "leo",
        "jambo",
        "shikamoo",
        "thibitisha",
    }
)
_SWAHILI_PHRASES = (
    "hali ya hewa",
    "sio kweli",
    "mzinga wa",
    "kila siku",
    "kila asubuhi",
)
_WORD_TOKEN_RE = re.compile(r"[a-zA-Z0-9_]+")

_VALID_CATEGORIES = frozenset(
    {
        "ceba_chat",
        "daily_briefing",
        "weather_alert",
        "hive_alert",
        "hourly_report",
        "proactive_recipe",
        "agent_action",
        "media_diagnostic",
        "voice_note",
        "agronomist_escalation",
        "template_alert",
        "verification",
        "system",
    }
)
_VALID_LANGUAGES = frozenset({"en", "sw", "sheng", "auto"})
_VALID_MEDIA_TYPES = frozenset(
    {"text", "image", "audio", "voice", "video", "document", "interactive", "template", "location"}
)
_VALID_VOICE_REPLY_MODES = frozenset({"off", "mirror", "always"})
_IMAGE_DIAGNOSTIC_BUTTONS: List[Dict[str, str]] = [
    {"id": "btn_log_inspection", "title": "Log Inspection"},
    {"id": "btn_escalate_agronomist", "title": "Talk to Agronomist"},
    {"id": "btn_hive_status", "title": "Hive Status"},
]

# Bounded in-memory fallbacks used when Supabase service-role credentials are unconfigured
_MEM_SETTINGS_BY_USER: Dict[str, Dict[str, Any]] = {}
_MEM_MESSAGES: List[Dict[str, Any]] = []
_MEM_SEEN_PROVIDER_MSG_IDS: Dict[str, float] = {}
_MEM_STATUS_RECEIPTS: Dict[str, Dict[str, Any]] = {}
_MEM_CONNECT_TOKENS: Dict[str, Dict[str, Any]] = {}
_MEM_GUEST_FARMERS: Dict[str, Dict[str, Any]] = {}
_MEM_MAX_SETTINGS = 1000
_MEM_MAX_MESSAGES = 1000
_MEM_MAX_SEEN_IDS = 2000
_MEM_MAX_STATUS_RECEIPTS = 2000
_MEM_MAX_TOKENS = 1000
_MEM_MAX_GUESTS = 2000

_CONNECT_CMD_RE = re.compile(r"^(?:CONNECT|LINK)\s+([A-Z0-9\-]{6,20})$", re.IGNORECASE)
_GREETING_ONLY_RE = re.compile(
    r"^(?:hi|hello|hey|habari|jambo|mambo|sasa|niaje|start|anza|help|msaada|ping)[!.?\s]*$",
    re.IGNORECASE,
)


def _get_bot_whatsapp_info(prefilled_text: str = "Hi CEBA, connect my apiary") -> Dict[str, Any]:
    """Return configured bot WhatsApp identity & wa.me deep link (never fabricates a phone number)."""
    candidates = [
        os.environ.get("WHATSAPP_BOT_NUMBER") or "",
        os.environ.get("WHATSAPP_DISPLAY_PHONE") or "",
        os.environ.get("TWILIO_WHATSAPP_FROM") or "",
    ]
    bot_phone_e164 = ""
    for raw in candidates:
        norm = normalize_whatsapp_phone(raw)
        if norm:
            bot_phone_e164 = norm
            break

    bot_wa_digits = bot_phone_e164.lstrip("+") if bot_phone_e164 else ""
    encoded_text = quote(prefilled_text, safe="")
    wa_me_url = (
        f"https://wa.me/{bot_wa_digits}?text={encoded_text}"
        if bot_wa_digits
        else f"https://wa.me/?text={encoded_text}"
    )
    return {
        "bot_phone_e164": bot_phone_e164 or None,
        "bot_wa_digits": bot_wa_digits or None,
        "bot_configured": bool(bot_phone_e164),
        "display_name": "CEBA AI (BeeYield)",
        "wa_me_url": wa_me_url,
        "vcard_url": "/api/v1/whatsapp/contact.vcf",
        "prefilled_text": prefilled_text,
    }


def _build_ceba_vcard_text() -> str:
    """Build vCard 3.0 contact card so farmers can save CEBA AI directly in their phone Contacts."""
    info = _get_bot_whatsapp_info()
    lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:AI;CEBA;;;",
        "FN:CEBA AI (BeeYield)",
        "ORG:BeeYield Precision Pollination",
        "TITLE:24/7 Apiary, Pollination & Bee Copilot",
    ]
    if info["bot_phone_e164"]:
        lines.append(f"TEL;TYPE=CELL,WHATSAPP:{info['bot_phone_e164']}")
    lines.extend(
        [
            "URL:https://www.beeyield.com/whatsapp",
            "NOTE:Message CEBA AI on WhatsApp for morning apiary briefings, weather & flight alerts, pollination updates, and colony diagnostics.",
            "END:VCARD",
        ]
    )
    return "\r\n".join(lines) + "\r\n"


def _token_hash(raw_token: str) -> str:
    return hashlib.sha256(raw_token.strip().upper().encode("utf-8")).hexdigest()


async def _store_connect_token(user_id: str, raw_token: Optional[str] = None, ttl_minutes: int = 15) -> Dict[str, Any]:
    token = (raw_token or f"CEBA{secrets.token_hex(3).upper()}").strip().upper()
    t_hash = _token_hash(token)
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(minutes=ttl_minutes)).isoformat()
    row: Dict[str, Any] = {
        "token_hash": t_hash,
        "user_id": user_id,
        "short_code": token,
        "expires_at": expires_at,
        "consumed_at": None,
        "linked_phone_e164": None,
        "created_at": now.isoformat(),
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{sb_url}/rest/v1/whatsapp_connect_tokens?on_conflict=token_hash",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=minimal"),
                    json=row,
                )
        except Exception as exc:
            logger.warning("Supabase store whatsapp_connect_tokens failed: %s", exc)

    if len(_MEM_CONNECT_TOKENS) >= _MEM_MAX_TOKENS:
        _MEM_CONNECT_TOKENS.clear()
    _MEM_CONNECT_TOKENS[t_hash] = dict(row)
    return {"token": token, **row}


async def _consume_connect_token(raw_token: str, phone_e164: str) -> Optional[Dict[str, Any]]:
    t_hash = _token_hash(raw_token)
    now = datetime.now(timezone.utc)
    record: Optional[Dict[str, Any]] = None

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"whatsapp_connect_tokens?token_hash=eq.{quote(t_hash, safe='')}&limit=1"
        )
        if rows:
            record = rows[0]
    if record is None and t_hash in _MEM_CONNECT_TOKENS:
        record = dict(_MEM_CONNECT_TOKENS[t_hash])

    if not record or record.get("consumed_at"):
        return None
    try:
        exp_dt = datetime.fromisoformat(str(record.get("expires_at") or "").replace("Z", "+00:00"))
        if exp_dt <= now:
            return None
    except ValueError:
        return None

    consumed_at = now.isoformat()
    record["consumed_at"] = consumed_at
    record["linked_phone_e164"] = phone_e164
    _MEM_CONNECT_TOKENS[t_hash] = dict(record)

    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.patch(
                    f"{sb_url}/rest/v1/whatsapp_connect_tokens?token_hash=eq.{quote(t_hash, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=minimal"),
                    json={"consumed_at": consumed_at, "linked_phone_e164": phone_e164},
                )
        except Exception as exc:
            logger.warning("Supabase update whatsapp_connect_tokens failed: %s", exc)

    return record


async def _find_user_id_by_profile_phone(phone_e164: str) -> Optional[str]:
    """Check public.profiles and public.farmers for a matching normalized or E.164 phone."""
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    digits_no_plus = phone_e164.lstrip("+")
    local_ke = f"0{digits_no_plus[3:]}" if digits_no_plus.startswith("254") and len(digits_no_plus) == 12 else ""
    or_terms = [
        f"phone_normalized.eq.{quote(digits_no_plus, safe='')}",
        f"phone.eq.{quote(phone_e164, safe='')}",
        f"phone.eq.{quote(digits_no_plus, safe='')}",
    ]
    if local_ke:
        or_terms.append(f"phone.eq.{quote(local_ke, safe='')}")
    rows = await _sb_get_rows(f"profiles?or=({','.join(or_terms)})&select=id&limit=1")
    if rows and rows[0].get("id"):
        return str(rows[0]["id"])
    farmer_terms = [
        f"phone.eq.{quote(phone_e164, safe='')}",
        f"phone.eq.{quote(digits_no_plus, safe='')}",
    ]
    if local_ke:
        farmer_terms.append(f"phone.eq.{quote(local_ke, safe='')}")
    f_rows = await _sb_get_rows(f"farmers?or=({','.join(farmer_terms)})&select=user_id&limit=1")
    if f_rows and f_rows[0].get("user_id"):
        return str(f_rows[0]["user_id"])
    return None


async def _sync_profile_phone_in_supabase(
    user_id: str,
    phone_e164: str,
    user_email: str = "",
) -> None:
    """Best-effort backfill of normalized phone/email onto public.profiles for bidirectional matching."""
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key or not user_id or not phone_e164:
        return
    digits_no_plus = phone_e164.lstrip("+")
    patch: Dict[str, Any] = {
        "phone": phone_e164,
        "phone_normalized": digits_no_plus,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if user_email:
        patch["email"] = user_email.strip().lower()
    q_uid = quote(user_id, safe="")
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            for _ in range(3):
                resp = await client.patch(
                    f"{sb_url}/rest/v1/profiles?id=eq.{q_uid}",
                    headers=_sb_headers(sb_key, prefer="return=minimal"),
                    json=patch,
                )
                if resp.status_code < 400:
                    break
                missing = _extract_missing_col(resp.text)
                if missing and missing in patch:
                    patch.pop(missing, None)
                    if not patch:
                        break
                    continue
                break
    except Exception as exc:
        logger.warning("Best-effort profiles phone backfill failed: %s", exc)


async def _sync_user_whatsapp_from_profile(
    user_id: str,
    *,
    auth_user: Optional[Dict[str, Any]] = None,
    explicit_phone: Optional[str] = None,
    source: str = "login",
) -> Dict[str, Any]:
    """
    Bidirectionally match & link a BeeYield personal account (email + phone) with WhatsApp CEBA.

    Checks (in priority order):
      1. `explicit_phone` (from signup, onboarding, or 1-tap widget linking)
      2. existing `whatsapp_user_settings.phone_e164`
      3. `public.profiles` (`phone` / `phone_normalized`, looked up by `id` then verified `email`)
      4. `auth_user.user_metadata` (`whatsapp_phone` / `phone`)
      5. `public.farmers` (`phone` looked up by `user_id` then verified `email`)
    """
    uid = str(user_id or "").strip()
    user_meta = (auth_user or {}).get("user_metadata") if isinstance((auth_user or {}).get("user_metadata"), dict) else {}
    user_email = str((auth_user or {}).get("email") or "").strip().lower()
    user_name = str(
        user_meta.get("full_name")
        or " ".join(p for p in [user_meta.get("first_name"), user_meta.get("last_name")] if p).strip()
        or (user_email.split("@")[0] if user_email else "Beekeeper")
    ).strip()

    current = await _get_user_settings(uid)
    existing_phone = normalize_whatsapp_phone(str(current.get("phone_e164") or ""))

    matched_phone: Optional[str] = None
    matched_source: Optional[str] = None
    profile_phone_existing: Optional[str] = None

    # 1. Explicit phone passed from onboarding / signup / floating widget
    if explicit_phone and str(explicit_phone).strip():
        norm_explicit = normalize_whatsapp_phone(str(explicit_phone))
        if not norm_explicit:
            return {
                "ok": False,
                "error": "Enter a valid phone number (e.g. 0712345678 or +254712345678).",
                "status_code": 400,
            }
        matched_phone = norm_explicit
        matched_source = source or "explicit"

    # 2. Check public.profiles by user_id (and email fallback for email-signup accounts)
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_uid = quote(uid, safe="")
        prof_rows = await _sb_get_rows(f"profiles?id=eq.{q_uid}&select=id,email,full_name,phone,phone_normalized&limit=1")
        if not prof_rows and user_email:
            q_email = quote(user_email, safe="")
            prof_rows = await _sb_get_rows(
                f"profiles?email=eq.{q_email}&select=id,email,full_name,phone,phone_normalized&limit=1"
            )
        if prof_rows:
            prow = prof_rows[0]
            if prow.get("full_name"):
                user_name = str(prow["full_name"]).strip()
            raw_prof_phone = str(prow.get("phone") or prow.get("phone_normalized") or "").strip()
            profile_phone_existing = normalize_whatsapp_phone(raw_prof_phone)
            if not matched_phone and profile_phone_existing:
                matched_phone = profile_phone_existing
                matched_source = "beeyield_profile"

    # 3. Existing whatsapp_user_settings
    if not matched_phone and existing_phone:
        matched_phone = existing_phone
        matched_source = "whatsapp_settings"

    # 4. Supabase auth user_metadata (populated on email signup or onboarding)
    if not matched_phone:
        raw_meta_phone = str(user_meta.get("whatsapp_phone") or user_meta.get("phone") or "").strip()
        norm_meta = normalize_whatsapp_phone(raw_meta_phone)
        if norm_meta:
            matched_phone = norm_meta
            matched_source = "signup_metadata"

    # 5. public.farmers fallback (by user_id or verified email)
    if not matched_phone and sb_url and sb_key:
        q_uid = quote(uid, safe="")
        farmer_rows = await _sb_get_rows(f"farmers?user_id=eq.{q_uid}&select=phone,name&limit=1")
        if not farmer_rows and user_email:
            q_email = quote(user_email, safe="")
            farmer_rows = await _sb_get_rows(f"farmers?email=eq.{q_email}&select=phone,name&limit=1")
        if farmer_rows:
            norm_farmer = normalize_whatsapp_phone(str(farmer_rows[0].get("phone") or ""))
            if norm_farmer:
                matched_phone = norm_farmer
                matched_source = "farmers_record"

    synced = False
    settings = dict(current)
    if matched_phone:
        if await _has_whatsapp_phone_conflict(uid, matched_phone):
            return {
                "ok": False,
                "error": "This WhatsApp phone number is already linked to another BeeYield account.",
                "status_code": 409,
            }
        needs_wa_update = (
            matched_phone != existing_phone
            or not bool(current.get("phone_verified"))
            or not bool(current.get("enabled"))
            or not bool(current.get("ceba_chat_enabled"))
        )
        if needs_wa_update:
            settings = await _upsert_user_settings(
                uid,
                {
                    "phone_e164": matched_phone,
                    "phone_verified": True,
                    "enabled": True,
                    "ceba_chat_enabled": True,
                },
            )
            synced = True
        # Mirror cleanly into user_channel_bindings (whatsapp)
        try:
            try:
                from api import _messaging_channels as mc_mod  # type: ignore
            except ImportError:
                import _messaging_channels as mc_mod  # type: ignore
            if hasattr(mc_mod, "upsert_channel_binding"):
                await mc_mod.upsert_channel_binding(
                    uid,
                    "whatsapp",
                    {
                        "address": matched_phone,
                        "verified": True,
                        "enabled": True,
                        "ceba_chat_enabled": True,
                    },
                )
        except Exception:
            pass
        # Bidirectional backfill onto public.profiles if missing or explicitly updated
        if (explicit_phone or not profile_phone_existing) and matched_phone != profile_phone_existing:
            await _sync_profile_phone_in_supabase(uid, matched_phone, user_email=user_email)

    ctx = await _load_user_whatsapp_context(uid, user_email=user_email, user_name=user_name)
    user_ctx = ctx.get("user") if isinstance(ctx.get("user"), dict) else {}
    apiaries = ctx.get("apiaries") if isinstance(ctx.get("apiaries"), list) else []
    hives = ctx.get("hives") if isinstance(ctx.get("hives"), list) else []

    return {
        "ok": True,
        "matched": bool(matched_phone),
        "synced": synced,
        "user_id": uid,
        "email": user_email or None,
        "account_name": str(user_ctx.get("name") or user_name),
        "phone_e164": matched_phone,
        "phone_verified": bool(settings.get("phone_verified")) if matched_phone else False,
        "matched_source": matched_source,
        "total_apiaries": len(apiaries),
        "total_hives": len(hives),
        "dashboard_url": "/beeyield-dashboard",
        "settings": _public_settings(settings),
        "provider_status": detect_whatsapp_provider(),
        "sensors_connected": False,
    }


async def _get_or_create_guest_farmer(phone_e164: str) -> Dict[str, Any]:
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"whatsapp_guest_farmers?phone_e164=eq.{quote(phone_e164, safe='')}&limit=1"
        )
        if rows:
            return rows[0]
    if phone_e164 in _MEM_GUEST_FARMERS:
        return dict(_MEM_GUEST_FARMERS[phone_e164])
    now_iso = datetime.now(timezone.utc).isoformat()
    default_row: Dict[str, Any] = {
        "phone_e164": phone_e164,
        "display_name": None,
        "county_or_location": None,
        "latitude": None,
        "longitude": None,
        "hive_count": None,
        "primary_crop": None,
        "preferred_language": "auto",
        "onboarding_step": "new",
        "linked_user_id": None,
        "last_inbound_at": None,
        "last_outbound_at": None,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    return default_row


async def _upsert_guest_farmer(phone_e164: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    existing = await _get_or_create_guest_farmer(phone_e164)
    now_iso = datetime.now(timezone.utc).isoformat()
    merged = {
        **existing,
        **patch,
        "phone_e164": phone_e164,
        "updated_at": now_iso,
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/whatsapp_guest_farmers?on_conflict=phone_e164",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=representation"),
                    json=merged,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        merged = data[0]
        except Exception as exc:
            logger.warning("Supabase upsert whatsapp_guest_farmers failed: %s", exc)

    if len(_MEM_GUEST_FARMERS) >= _MEM_MAX_GUESTS:
        _MEM_GUEST_FARMERS.clear()
    _MEM_GUEST_FARMERS[phone_e164] = dict(merged)
    return merged


def _build_poke_guest_welcome(
    *,
    lang: str,
    name: Optional[str] = None,
    county: Optional[str] = None,
) -> str:
    """Concise Poke.com-style zero-app welcome greeting for WhatsApp."""
    who = f" {name}" if name else ""
    where = f" in *{county}*" if county else ""
    if lang == "sw":
        where_sw = f" ({county})" if county else ""
        return (
            f"🐝 *Habari{who}! Mimi ni CEBA AI wa BeeYield*{where_sw}.\n\n"
            "Nitakutumia taarifa za asubuhi kuhusu viota, hali ya hewa ya kuruka kwa nyuki, uchavushaji (pollination), na afya ya mizinga moja kwa moja hapa WhatsApp.\n\n"
            "Nijibu na:\n"
            "• *Jina lako, kaunti/eneo, na idadi ya mizinga* (au tuma *GPS Location Pin* ya shamba lako)\n"
            "• Au uliza swali lolote sasa (mfano: _\"Je, ni salama kunyunyizia dawa karibu na mizinga?\"_)"
        )
    return (
        f"🐝 *Hey{who}! I'm CEBA AI from BeeYield*{where}.\n\n"
        "I work right here on WhatsApp — sending your morning apiary briefing, flight weather windows, pollination alerts, and instant colony advice.\n\n"
        "Reply with:\n"
        "• Your *name, county/town, and hive count* (or share a *WhatsApp Location Pin*)\n"
        "• Or ask me anything now (e.g. _\"Is it safe to spray near my hives today?\"_)"
    )


def _extract_guest_profile_updates(text: str, location: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Lightweight extraction of county/location, hive count, and name from a WhatsApp onboarding reply."""
    patch: Dict[str, Any] = {}
    if isinstance(location, dict):
        lat = _to_float(location.get("latitude"))
        lon = _to_float(location.get("longitude"))
        if lat is not None and lon is not None:
            patch["latitude"] = lat
            patch["longitude"] = lon
        loc_name = str(location.get("name") or location.get("address") or "").strip()
        if loc_name:
            patch["county_or_location"] = loc_name[:80]

    cleaned = (text or "").strip()
    if cleaned:
        hive_m = re.search(r"\b(\d{1,4})\s*(?:hives?|mizinga|colonies)\b", cleaned, re.IGNORECASE)
        if hive_m:
            patch["hive_count"] = int(hive_m.group(1))
        in_m = re.search(r"\b(?:in|from|at|kwenye|kutoka)\s+([A-Za-z][A-Za-z\s\-]{2,30})", cleaned, re.IGNORECASE)
        if in_m and "county_or_location" not in patch:
            patch["county_or_location"] = in_m.group(1).strip(" .,")[:80]
        name_m = re.search(r"\b(?:i am|i'm|my name is|mimi ni|jina langu ni)\s+([A-Za-z]{2,30})", cleaned, re.IGNORECASE)
        if name_m:
            patch["display_name"] = name_m.group(1).strip().title()
    return patch


async def _handle_guest_whatsapp_turn(
    *,
    phone: str,
    cleaned: str,
    provider: str,
    location: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Zero-app Poke.com-style onboarding and instant AI assistance for unlinked farmers."""
    guest = await _get_or_create_guest_farmer(phone)
    lang = _resolve_lang(str(guest.get("preferred_language") or "auto"), cleaned)
    now_iso = datetime.now(timezone.utc).isoformat()
    updates = _extract_guest_profile_updates(cleaned, location=location)
    updates["last_inbound_at"] = now_iso
    if lang in ("en", "sw") and guest.get("preferred_language") == "auto":
        updates["preferred_language"] = lang

    merged_guest = await _upsert_guest_farmer(phone, updates)
    is_greeting = bool(_GREETING_ONLY_RE.match(cleaned)) and not location

    ceba_provider: Optional[str] = None
    if is_greeting and not updates.get("hive_count") and not updates.get("county_or_location"):
        reply_text = _build_poke_guest_welcome(
            lang=lang,
            name=merged_guest.get("display_name"),
            county=merged_guest.get("county_or_location"),
        )
        await _upsert_guest_farmer(phone, {"onboarding_step": "asked_farm_details", "last_outbound_at": now_iso})
    elif location and not cleaned:
        loc_label = merged_guest.get("county_or_location") or (
            f"{merged_guest['latitude']:.4f}, {merged_guest['longitude']:.4f}"
            if merged_guest.get("latitude") is not None
            else "your pin"
        )
        wx = None
        if merged_guest.get("latitude") is not None and merged_guest.get("longitude") is not None:
            wx = await _fetch_open_meteo_current(float(merged_guest["latitude"]), float(merged_guest["longitude"]))
        p_disp = _format_pressure_display(
            wx.get("pressureAtm") if wx else None,
            wx.get("pressureHpa") if wx else None,
            wx.get("surfacePressureHpa") if wx else None,
            wx.get("pressureTrend") if wx else None,
        )
        p_part = f", pressure {p_disp}" if p_disp else ""
        wx_line = (
            f" Outside weather right now: {wx['outsideTemp']}°C, wind {wx['outsideWind']} km/h{p_part}, bee flight *{str(wx['flightViability']).upper()}*."
            if wx and wx.get("outsideTemp") is not None
            else ""
        )
        reply_text = (
            f"📍 Saved *{loc_label}*!{wx_line}\n\n"
            "How many hives or pollination acres are you managing there? You can also ask me any beekeeping question anytime."
            if lang != "sw"
            else f"📍 Eneo *{loc_label}* limehifadhiwa!{wx_line}\n\n"
            "Una mizinga mingapi au ekari ngapi za uchavushaji hapo? Niulize swali lolote la nyuki muda wowote."
        )
        await _upsert_guest_farmer(phone, {"onboarding_step": "active_guest", "last_outbound_at": now_iso})
    elif updates and len(cleaned.split()) <= 8 and ("?" not in cleaned) and (updates.get("hive_count") or updates.get("county_or_location") or updates.get("display_name")):
        loc_label = merged_guest.get("county_or_location") or "your apiary"
        hives_txt = f"{merged_guest['hive_count']} hives" if merged_guest.get("hive_count") else "your colonies"
        reply_text = (
            f"✅ Got it{', ' + merged_guest['display_name'] if merged_guest.get('display_name') else ''}! I've noted *{hives_txt}* at *{loc_label}*.\n\n"
            "Ask me anything about your bees, pollination timing, pests/varroa, or weather — or sign in/sign up to your BeeYield Dashboard anytime at *beeyield.com/beeyield-login* to link your hives and WhatsApp."
            if lang != "sw"
            else f"✅ Nimepokea{', ' + merged_guest['display_name'] if merged_guest.get('display_name') else ''}! Nimehifadhi *{hives_txt}* ({loc_label}).\n\n"
            "Niulize kuhusu nyuki, uchavushaji, wadudu/varroa, au hali ya hewa — au ingia/jisajili kwenye BeeYield Dashboard kupitia *beeyield.com/beeyield-login* kuunganisha mizinga yako na WhatsApp."
        )
        await _upsert_guest_farmer(phone, {"onboarding_step": "active_guest", "last_outbound_at": now_iso})
    else:
        # Meta 2026 Domain Guardrail before calling LLM
        if _media_pipe is not None:
            guest_scope = _media_pipe.check_meta_2026_domain_scope(cleaned, language=lang)
            if not guest_scope.get("in_scope"):
                reply_text = str(guest_scope.get("refusal_reply") or "I am BeeYield CEBA, your beekeeping assistant.")
                ceba_provider = "meta_2026_domain_guardrail"
                await _upsert_guest_farmer(phone, {"onboarding_step": "active_guest", "last_outbound_at": now_iso})
                send_res = await send_whatsapp_text(phone, reply_text)
                return {
                    "ok": True,
                    "linked": False,
                    "guest": True,
                    "phone_e164": phone,
                    "ceba_provider": ceba_provider,
                    "reply": reply_text,
                    "delivery": send_res,
                    "sensors_connected": False,
                }
        # Answer the farmer's beekeeping / pollination / weather question immediately!
        wx_map: Dict[str, Any] = {}
        if merged_guest.get("latitude") is not None and merged_guest.get("longitude") is not None:
            wx = await _fetch_open_meteo_current(float(merged_guest["latitude"]), float(merged_guest["longitude"]))
            if wx:
                wx_map["guest_pin"] = {"apiaryName": merged_guest.get("county_or_location") or "Farm Pin", **wx}
        guest_ctx = {
            "user": {
                "id": f"guest:{phone}",
                "name": merged_guest.get("display_name") or "Beekeeper",
                "isGuest": True,
                "totalHives": int(merged_guest.get("hive_count") or 0),
                "activeHives": int(merged_guest.get("hive_count") or 0),
            },
            "apiaries": (
                [{"name": merged_guest.get("county_or_location") or "Farm", "latitude": merged_guest.get("latitude"), "longitude": merged_guest.get("longitude")}]
                if merged_guest.get("county_or_location") or merged_guest.get("latitude") is not None
                else []
            ),
            "hives": [],
            "harvests": [],
            "weatherByApiary": wx_map,
            "sensors_connected": False,
        }
        raw_reply, ceba_provider = await generate_beegpt_completion(
            {
                "messages": [{"role": "user", "content": cleaned}],
                "promptVariant": "whatsapp_concise",
                "language": lang,
                "telemetryContext": guest_ctx,
            }
        )
        chunks = format_for_whatsapp(raw_reply)
        formatted = "\n\n".join(chunks) if chunks else raw_reply
        claim_url = f"https://www.beeyield.com/beeyield-login?mode=register&phone={quote(phone, safe='')}&source=wa_guest"
        if merged_guest.get("county_or_location"):
            claim_url += f"&county={quote(str(merged_guest['county_or_location']), safe='')}"
        sync_tip = (
            f"\n\n_Save your hives & 7:00 AM EAT daily briefings free: {claim_url}_"
            if lang != "sw"
            else f"\n\n_Hifadhi mizinga yako na ripoti za saa 1 asubuhi bure: {claim_url}_"
        )
        reply_text = f"{formatted}{sync_tip}"
        await _upsert_guest_farmer(phone, {"onboarding_step": "active_guest", "last_outbound_at": now_iso})

    send_res = await send_whatsapp_text(phone, reply_text)
    return {
        "ok": True,
        "linked": False,
        "guest": True,
        "phone_e164": phone,
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        "delivery": send_res,
        "sensors_connected": False,
    }


def _default_settings(user_id: str) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    return {
        "user_id": user_id,
        "phone_e164": None,
        "phone_verified": False,
        "verification_code_hash": None,
        "verification_expires_at": None,
        "enabled": False,
        "daily_briefing_enabled": True,
        "daily_briefing_hour": 7,
        "weather_alerts_enabled": True,
        "hive_alerts_enabled": True,
        "hourly_report_enabled": False,
        "ceba_chat_enabled": True,
        "preferred_language": "auto",
        "voice_reply_enabled": False,
        "voice_reply_mode": "mirror",
        "timezone": "Africa/Nairobi",
        "quiet_hours_start": None,
        "quiet_hours_end": None,
        "last_inbound_at": None,
        "last_outbound_at": None,
        "created_at": now_iso,
        "updated_at": now_iso,
    }


def _public_settings(row: Dict[str, Any]) -> Dict[str, Any]:
    """Strip sensitive verification hashes before returning settings to clients."""
    clean = dict(row)
    clean.pop("verification_code_hash", None)
    clean.pop("verification_expires_at", None)
    return clean


def _otp_hash(user_id: str, code: str) -> str:
    return hashlib.sha256(f"{user_id}:{code.strip()}".encode("utf-8")).hexdigest()


def _verify_otp_hash(expected_hash: str, user_id: str, code: str, channel: str = "whatsapp") -> bool:
    """Accept both legacy `sha256(user_id:code)` and channel-scoped `sha256(user_id:channel:code)`."""
    if not expected_hash:
        return False
    clean_code = code.strip()
    legacy = _otp_hash(user_id, clean_code)
    scoped = hashlib.sha256(f"{user_id}:{channel}:{clean_code}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(expected_hash, legacy) or hmac.compare_digest(expected_hash, scoped)


def normalize_whatsapp_phone(raw: str) -> Optional[str]:
    """Normalize WhatsApp / East African phone numbers to strict E.164."""
    text = (raw or "").strip()
    if text.lower().startswith("whatsapp:"):
        text = text[9:].strip()
    cleaned = re.sub(r"[\s\-()]", "", text)
    if (cleaned.startswith("07") or cleaned.startswith("01")) and len(cleaned) == 10 and cleaned.isdigit():
        cleaned = "+254" + cleaned[1:]
    elif cleaned.startswith("254") and len(cleaned) == 12 and cleaned.isdigit():
        cleaned = "+" + cleaned
    return cleaned if _PHONE_E164_RE.match(cleaned) else None


def _split_table_row(line: str) -> List[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    return [cell.strip() for cell in stripped.split("|")]


def _inline_md_to_whatsapp(text: str) -> str:
    out = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r"\1 (\2)", text)
    bold_tokens: List[str] = []

    def _stash_bold(match: re.Match[str]) -> str:
        token = f"\x00WABOLD{len(bold_tokens)}\x00"
        bold_tokens.append(match.group(1))
        return token

    # Convert **bold** and __bold__ to placeholders first so single *italic* never collides with bold.
    out = re.sub(r"\*\*(.+?)\*\*", _stash_bold, out)
    out = re.sub(r"__(.+?)__", _stash_bold, out)
    # Convert single-asterisk Markdown italics to native WhatsApp _italic_.
    out = re.sub(r"(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)", r"_\1_", out)
    for i, content in enumerate(bold_tokens):
        out = out.replace(f"\x00WABOLD{i}\x00", f"*{content}*")
    return out


def format_for_whatsapp(
    markdown_text: str,
    max_chars: Optional[int] = None,
) -> List[str]:
    """
    Convert Markdown into mobile-friendly WhatsApp text chunks.
    Meta Cloud API defaults to <= 3,800 chars; callers (e.g. Twilio) can pass max_chars=1500.
    Converts ### headers to *Header*, **bold**/__bold__ to *bold*, *italic* to _italic_,
    preserves > quotes and numbered lists, turns horizontal rules into blank breaks,
    and formats Markdown tables for mobile screens.
    """
    raw = (markdown_text or "").replace("\r\n", "\n").strip()
    if not raw:
        return []

    chunk_limit = max_chars if (max_chars is not None and max_chars > 0) else _MAX_WHATSAPP_CHUNK_CHARS

    lines = raw.split("\n")
    out_lines: List[str] = []
    idx = 0
    while idx < len(lines):
        line = lines[idx]
        # Detect Markdown table block (header row + separator row)
        if (
            "|" in line
            and idx + 1 < len(lines)
            and _TABLE_SEP_RE.match(lines[idx + 1])
        ):
            headers = [
                re.sub(r"^[_*]+|[_*]+$", "", _inline_md_to_whatsapp(h)).strip()
                for h in _split_table_row(line)
            ]
            use_grouped_rows = len(headers) >= 3
            idx += 2
            table_rows: List[List[str]] = []
            while idx < len(lines) and "|" in lines[idx] and lines[idx].strip().startswith("|"):
                cells = [_inline_md_to_whatsapp(c).strip() for c in _split_table_row(lines[idx])]
                pairs = []
                for col_i, cell_val in enumerate(cells):
                    if not cell_val:
                        continue
                    hdr = headers[col_i] if col_i < len(headers) and headers[col_i] else f"Col {col_i + 1}"
                    pairs.append(f"*{hdr}*: {cell_val}")
                if pairs:
                    table_rows.append(pairs)
                idx += 1
            if table_rows:
                if out_lines and out_lines[-1] != "":
                    out_lines.append("")
                for row_i, pairs in enumerate(table_rows):
                    if use_grouped_rows:
                        if row_i > 0:
                            out_lines.append("")
                        out_lines.append(f"• {pairs[0]}")
                        for pair in pairs[1:]:
                            out_lines.append(f"  {pair}")
                    else:
                        out_lines.append("• " + " | ".join(pairs))
                out_lines.append("")
            continue

        stripped = line.strip()

        # Convert horizontal rules (---, ***, ___) to clean blank-line section breaks
        if re.match(r"^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$", stripped):
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
            idx += 1
            continue

        heading_match = re.match(r"^#{1,6}\s+(.+)$", stripped)
        if heading_match:
            title = heading_match.group(1).replace("**", "").replace("__", "").strip()
            title = re.sub(r"^\*(.+)\*$", r"\1", title).strip()
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
            out_lines.append(f"*{title}*")
            idx += 1
            continue

        # Preserve WhatsApp native blockquote syntax (> quote)
        if stripped.startswith(">"):
            quote_body = re.sub(r"^>+\s*", "", stripped)
            out_lines.append(f"> {_inline_md_to_whatsapp(quote_body)}" if quote_body else ">")
            idx += 1
            continue

        # Preserve numbered lists cleanly
        if re.match(r"^\s*\d+[.)]\s+", line):
            out_lines.append(_inline_md_to_whatsapp(line))
            idx += 1
            continue

        # Normalize Markdown unordered bullets (- / *) to clean WhatsApp bullet rhythm (• )
        bullet_match = re.match(r"^(\s*)[-*]\s+(.+)$", line)
        if bullet_match:
            out_lines.append(f"{bullet_match.group(1)}• {_inline_md_to_whatsapp(bullet_match.group(2))}")
            idx += 1
            continue

        out_lines.append(_inline_md_to_whatsapp(line))
        idx += 1

    normalized = re.sub(r"\n{3,}", "\n\n", "\n".join(out_lines)).strip()
    if not normalized:
        return []
    if len(normalized) <= chunk_limit:
        return [normalized]

    chunks: List[str] = []
    remaining = normalized
    while remaining:
        if len(remaining) <= chunk_limit:
            chunks.append(remaining.strip())
            break
        window = remaining[:chunk_limit]
        split_at = window.rfind("\n\n")
        if split_at < chunk_limit // 3:
            split_at = window.rfind("\n")
        if split_at < chunk_limit // 3:
            split_at = window.rfind(" ")
        if split_at <= 0:
            split_at = chunk_limit
        chunks.append(remaining[:split_at].strip())
        remaining = remaining[split_at:].strip()
    return [c for c in chunks if c]


def detect_whatsapp_provider() -> Dict[str, Any]:
    """Detect configured WhatsApp provider (Meta Cloud API -> Twilio -> dry_run)."""
    meta_token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    meta_phone_id = (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or "").strip()
    api_version = (os.environ.get("WHATSAPP_API_VERSION") or "v27.0").strip() or "v27.0"
    display_phone = (os.environ.get("WHATSAPP_DISPLAY_PHONE") or "").strip() or None

    if meta_token and meta_phone_id:
        return {
            "provider": "meta_cloud",
            "configured": True,
            "api_version": api_version,
            "phone_number_id": meta_phone_id,
            "display_phone": display_phone,
            "required_env_vars": [
                "WHATSAPP_ACCESS_TOKEN",
                "WHATSAPP_PHONE_NUMBER_ID",
                "WHATSAPP_VERIFY_TOKEN",
                "WHATSAPP_APP_SECRET",
            ],
        }

    tw_sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
    tw_token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    tw_from = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
    if tw_sid and tw_token and tw_from:
        return {
            "provider": "twilio",
            "configured": True,
            "from": tw_from,
            "display_phone": display_phone or tw_from.replace("whatsapp:", ""),
            "required_env_vars": [
                "TWILIO_ACCOUNT_SID",
                "TWILIO_AUTH_TOKEN",
                "TWILIO_WHATSAPP_FROM",
            ],
        }

    return {
        "provider": "dry_run",
        "configured": False,
        "display_phone": display_phone,
        "required_env_vars": [
            "WHATSAPP_ACCESS_TOKEN",
            "WHATSAPP_PHONE_NUMBER_ID",
            "WHATSAPP_VERIFY_TOKEN",
            "WHATSAPP_APP_SECRET",
        ],
    }


async def send_whatsapp_text(
    phone_e164: str,
    body: str,
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send WhatsApp text message via Meta Cloud API, Twilio, or honest dry_run."""
    phone = normalize_whatsapp_phone(phone_e164)
    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": detect_whatsapp_provider()["provider"],
            "status": "failed",
            "error": "Invalid E.164 phone number",
        }

    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    max_chunk_chars = (
        _MAX_TWILIO_WHATSAPP_CHUNK_CHARS
        if provider == "twilio"
        else _MAX_WHATSAPP_CHUNK_CHARS
    )
    chunks = format_for_whatsapp(body, max_chars=max_chunk_chars)
    if not chunks:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Message body is empty",
        }

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "chunks": len(chunks),
            "formatted_body": "\n\n".join(chunks),
            "provider_message_id": None,
        }

    message_ids: List[str] = []
    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        if provider == "meta_cloud":
            token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
            phone_id = provider_info["phone_number_id"]
            api_ver = provider_info["api_version"]
            url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
            headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            for chunk in chunks:
                resp = await http_client.post(
                    url,
                    headers=headers,
                    json={
                        "messaging_product": "whatsapp",
                        "recipient_type": "individual",
                        "to": phone.lstrip("+"),
                        "type": "text",
                        "text": {"preview_url": False, "body": chunk},
                    },
                )
                if resp.status_code >= 400:
                    logger.warning("Meta WhatsApp send HTTP %s: %s", resp.status_code, resp.text[:240])
                    return {
                        "ok": False,
                        "sent": False,
                        "provider": "meta_cloud",
                        "status": "failed",
                        "phone_e164": phone,
                        "error": f"Meta Graph API HTTP {resp.status_code}",
                    }
                data = resp.json() if resp.content else {}
                msgs = data.get("messages") if isinstance(data, dict) else None
                if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id"):
                    message_ids.append(str(msgs[0]["id"]))
        elif provider == "twilio":
            sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
            token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
            tw_from = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
            if not tw_from.lower().startswith("whatsapp:"):
                tw_from = f"whatsapp:{tw_from}"
            url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
            for chunk in chunks:
                resp = await http_client.post(
                    url,
                    auth=(sid, token),
                    data={"From": tw_from, "To": f"whatsapp:{phone}", "Body": chunk},
                )
                if resp.status_code >= 400:
                    logger.warning("Twilio WhatsApp send HTTP %s: %s", resp.status_code, resp.text[:240])
                    return {
                        "ok": False,
                        "sent": False,
                        "provider": "twilio",
                        "status": "failed",
                        "phone_e164": phone,
                        "error": f"Twilio API HTTP {resp.status_code}",
                    }
                data = resp.json() if resp.content else {}
                if isinstance(data, dict) and data.get("sid"):
                    message_ids.append(str(data["sid"]))
    except Exception as exc:
        logger.warning("WhatsApp send via %s failed: %s", provider, exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "error": "Upstream WhatsApp delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()

    return {
        "ok": True,
        "sent": True,
        "dry_run": False,
        "provider": provider,
        "status": "sent",
        "phone_e164": phone,
        "chunks": len(chunks),
        "formatted_body": "\n\n".join(chunks),
        "provider_message_id": message_ids[-1] if message_ids else None,
        "provider_message_ids": message_ids,
    }


_MAX_BEE_PHOTO_BYTES = 6 * 1024 * 1024


def _clean_interactive_buttons(buttons: List[Dict[str, str]]) -> List[Dict[str, str]]:
    """Enforce Meta WhatsApp Cloud API reply button rules: max 3 buttons, <=20 char titles."""
    if _media_pipe is not None and hasattr(_media_pipe, "validate_quick_reply_buttons"):
        return _media_pipe.validate_quick_reply_buttons(buttons or [])
    cleaned: List[Dict[str, str]] = []
    seen_ids: set[str] = set()
    for idx, btn in enumerate(buttons or []):
        if len(cleaned) >= 3:
            break
        if not isinstance(btn, dict):
            continue
        raw_id = str(btn.get("id") or f"btn_{idx + 1}").strip()[:64]
        raw_title = str(btn.get("title") or "").strip()[:20].strip()
        if not raw_title:
            continue
        if raw_id in seen_ids:
            raw_id = f"{raw_id[:58]}_{idx + 1}"
        seen_ids.add(raw_id)
        cleaned.append({"id": raw_id, "title": raw_title})
    return cleaned


_normalize_interactive_buttons = _clean_interactive_buttons


def _render_template_preview(
    template_name: str,
    body_params: Optional[List[str]] = None,
) -> Tuple[str, List[Dict[str, str]]]:
    """Build a human-readable template body preview and default quick reply buttons."""
    tpl = (
        _media_pipe.get_meta_utility_template(template_name)
        if _media_pipe is not None and hasattr(_media_pipe, "get_meta_utility_template")
        else None
    )
    params = [str(p) for p in (body_params or [])]
    if isinstance(tpl, dict):
        preview = str(tpl.get("body_preview") or f"[{template_name}]")
        for idx, val in enumerate(params, start=1):
            preview = preview.replace(f"{{{{{idx}}}}}", val)
        default_buttons = _clean_interactive_buttons(tpl.get("quick_reply_buttons") or [])
        return preview, default_buttons
    if params:
        return f"[{template_name}] " + " | ".join(params), []
    return f"[{template_name}]", []


async def send_whatsapp_interactive_buttons(
    phone_e164: str,
    body: str,
    buttons: List[Dict[str, str]],
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send Meta Cloud API interactive reply-button message (max 3 buttons <=20 chars) with dry_run & Twilio fallback."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Invalid E.164 phone number",
        }

    chunks = format_for_whatsapp(body)
    formatted_body = "\n\n".join(chunks) if chunks else (body or "").strip()
    if not formatted_body:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Message body is empty",
        }

    clean_buttons = _clean_interactive_buttons(buttons)
    if not clean_buttons:
        return await send_whatsapp_text(phone, formatted_body, client=client)

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "interactive_button",
            "formatted_body": formatted_body[:1024],
            "buttons": clean_buttons,
            "provider_message_id": None,
        }

    if provider == "twilio":
        opt_lines = "\n".join(f"{idx}. {btn['title']}" for idx, btn in enumerate(clean_buttons, start=1))
        fallback_body = f"{formatted_body}\n\n{opt_lines}"
        res = await send_whatsapp_text(phone, fallback_body, client=client)
        return {
            **res,
            "type": "interactive_button",
            "interactive_fallback": True,
            "buttons": clean_buttons,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": phone.lstrip("+"),
            "type": "interactive",
            "interactive": {
                "type": "button",
                "body": {"text": formatted_body[:1024]},
                "action": {
                    "buttons": [
                        {"type": "reply", "reply": {"id": b["id"], "title": b["title"]}}
                        for b in clean_buttons
                    ]
                },
            },
        }
        resp = await http_client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            logger.warning("Meta interactive buttons HTTP %s: %s", resp.status_code, resp.text[:240])
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "status": "failed",
                "phone_e164": phone,
                "type": "interactive_button",
                "buttons": clean_buttons,
                "error": f"Meta Graph API HTTP {resp.status_code}",
            }
        data = resp.json() if resp.content else {}
        msgs = data.get("messages") if isinstance(data, dict) else None
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "interactive_button",
            "formatted_body": formatted_body[:1024],
            "buttons": clean_buttons,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp interactive buttons failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "type": "interactive_button",
            "error": "Upstream WhatsApp interactive delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()


async def send_whatsapp_interactive_list(
    phone_e164: str,
    body: str,
    button_label: str,
    sections: List[Dict[str, Any]],
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send Meta Cloud API interactive list message with graceful dry_run & Twilio text fallback."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Invalid E.164 phone number",
        }

    chunks = format_for_whatsapp(body)
    formatted_body = "\n\n".join(chunks) if chunks else (body or "").strip()
    if not formatted_body:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Message body is empty",
        }

    clean_label = (str(button_label or "Options").strip()[:20].strip()) or "Options"
    clean_sections: List[Dict[str, Any]] = []
    for sec in (sections or [])[:10]:
        if not isinstance(sec, dict):
            continue
        rows_out: List[Dict[str, Any]] = []
        for idx, row in enumerate(sec.get("rows") or []):
            if len(rows_out) >= 10:
                break
            if not isinstance(row, dict):
                continue
            r_title = str(row.get("title") or "").strip()[:24].strip()
            if not r_title:
                continue
            r_obj: Dict[str, Any] = {
                "id": str(row.get("id") or f"row_{idx + 1}").strip()[:200],
                "title": r_title,
            }
            desc = str(row.get("description") or "").strip()[:72].strip()
            if desc:
                r_obj["description"] = desc
            rows_out.append(r_obj)
        if rows_out:
            clean_sections.append(
                {
                    "title": str(sec.get("title") or "Options").strip()[:24].strip() or "Options",
                    "rows": rows_out,
                }
            )

    if not clean_sections:
        return await send_whatsapp_text(phone, formatted_body, client=client)

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "interactive_list",
            "formatted_body": formatted_body[:1024],
            "button_label": clean_label,
            "sections": clean_sections,
            "provider_message_id": None,
        }

    if provider == "twilio":
        lines = [formatted_body, ""]
        for sec in clean_sections:
            lines.append(f"*{sec['title']}*")
            for row in sec["rows"]:
                desc = f" — {row['description']}" if row.get("description") else ""
                lines.append(f"• {row['title']}{desc}")
        res = await send_whatsapp_text(phone, "\n".join(lines), client=client)
        return {
            **res,
            "type": "interactive_list",
            "interactive_fallback": True,
            "button_label": clean_label,
            "sections": clean_sections,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": phone.lstrip("+"),
            "type": "interactive",
            "interactive": {
                "type": "list",
                "body": {"text": formatted_body[:1024]},
                "action": {
                    "button": clean_label,
                    "sections": clean_sections,
                },
            },
        }
        resp = await http_client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            logger.warning("Meta interactive list HTTP %s: %s", resp.status_code, resp.text[:240])
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "status": "failed",
                "phone_e164": phone,
                "type": "interactive_list",
                "error": f"Meta Graph API HTTP {resp.status_code}",
            }
        data = resp.json() if resp.content else {}
        msgs = data.get("messages") if isinstance(data, dict) else None
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "interactive_list",
            "formatted_body": formatted_body[:1024],
            "button_label": clean_label,
            "sections": clean_sections,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp interactive list failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "type": "interactive_list",
            "error": "Upstream WhatsApp interactive list delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()


async def send_whatsapp_template(
    phone_e164: str,
    template_name: str,
    language_code: str = "en",
    body_params: Optional[List[str]] = None,
    quick_reply_buttons: Optional[List[Dict[str, str]]] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send a Meta WhatsApp Business Utility template message with graceful dry_run & Twilio fallback."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    clean_name = (template_name or "").strip().lower()
    clean_lang = (language_code or "en").strip().lower() or "en"
    clean_params = [str(p) for p in (body_params or [])]

    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "template_name": clean_name,
            "error": "Invalid E.164 phone number",
        }
    if not clean_name:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "template_name": clean_name,
            "error": "template_name is required",
        }

    body_preview, default_buttons = _render_template_preview(clean_name, clean_params)
    clean_buttons = (
        _clean_interactive_buttons(quick_reply_buttons)
        if quick_reply_buttons is not None
        else default_buttons
    )

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "template",
            "template_name": clean_name,
            "language_code": clean_lang,
            "body_params": clean_params,
            "body_preview": body_preview,
            "quick_reply_buttons": clean_buttons,
            "provider_message_id": None,
        }

    if provider == "twilio":
        res = await send_whatsapp_text(phone, body_preview, client=client)
        return {
            **res,
            "type": "template",
            "template_name": clean_name,
            "language_code": clean_lang,
            "body_params": clean_params,
            "body_preview": body_preview,
            "quick_reply_buttons": clean_buttons,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        components: List[Dict[str, Any]] = []
        if clean_params:
            components.append(
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": p[:1024]} for p in clean_params],
                }
            )
        for idx, btn in enumerate(clean_buttons):
            components.append(
                {
                    "type": "button",
                    "sub_type": "quick_reply",
                    "index": str(idx),
                    "parameters": [{"type": "payload", "payload": btn["id"]}],
                }
            )
        tpl_obj: Dict[str, Any] = {
            "name": clean_name,
            "language": {"code": clean_lang},
        }
        if components:
            tpl_obj["components"] = components

        resp = await http_client.post(
            url,
            headers=headers,
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone.lstrip("+"),
                "type": "template",
                "template": tpl_obj,
            },
        )
        if resp.status_code >= 400:
            logger.warning("Meta template %s HTTP %s: %s", clean_name, resp.status_code, resp.text[:240])
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "status": "failed",
                "phone_e164": phone,
                "type": "template",
                "template_name": clean_name,
                "language_code": clean_lang,
                "body_preview": body_preview,
                "quick_reply_buttons": clean_buttons,
                "error": f"Meta Graph API HTTP {resp.status_code}",
            }
        data = resp.json() if resp.content else {}
        msgs = data.get("messages") if isinstance(data, dict) else None
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "template",
            "template_name": clean_name,
            "language_code": clean_lang,
            "body_params": clean_params,
            "body_preview": body_preview,
            "quick_reply_buttons": clean_buttons,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp template send failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "type": "template",
            "template_name": clean_name,
            "body_preview": body_preview,
            "quick_reply_buttons": clean_buttons,
            "error": "Upstream WhatsApp template delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()


_MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024
_MAX_IMAGE_CAPTION_CHARS = 1024
_ALLOWED_UPLOAD_IMAGE_MIME_TYPES = frozenset({"image/jpeg", "image/png"})


async def _upload_meta_media(
    http_client: httpx.AsyncClient,
    *,
    api_ver: str,
    phone_id: str,
    token: str,
    media_bytes: bytes,
    mime_type: str,
    filename: str,
) -> Tuple[Optional[str], Optional[str]]:
    """Upload binary media to Meta WhatsApp Cloud API; returns `(media_id, error)`."""
    upload_url = f"https://graph.facebook.com/{api_ver}/{phone_id}/media"
    auth_headers = {"Authorization": f"Bearer {token}"}
    up_resp = await http_client.post(
        upload_url,
        headers=auth_headers,
        data={"messaging_product": "whatsapp", "type": mime_type},
        files={"file": (filename, media_bytes, mime_type)},
    )
    if up_resp.status_code >= 400:
        return None, f"Meta media upload HTTP {up_resp.status_code}"
    up_data = up_resp.json() if up_resp.content else {}
    media_id = str(up_data.get("id") or "").strip() if isinstance(up_data, dict) else ""
    if not media_id:
        return None, "Meta media upload did not return an id"
    return media_id, None


async def send_whatsapp_audio(
    phone_e164: str,
    audio_url: Optional[str] = None,
    audio_bytes: Optional[bytes] = None,
    mime_type: str = "audio/ogg",
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send an audio/voice-note message via Meta Cloud API, Twilio (URL), or honest dry_run."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    clean_mime = (mime_type or "audio/ogg").split(";")[0].strip().lower() or "audio/ogg"
    clean_url = (audio_url or "").strip() or None

    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Invalid E.164 phone number",
        }
    if not clean_url and not audio_bytes:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "audio_url or audio_bytes is required",
        }

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "audio",
            "audio_url": clean_url,
            "mime_type": clean_mime,
            "byte_length": len(audio_bytes) if audio_bytes else None,
            "provider_message_id": None,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=20.0)
    try:
        if provider == "twilio":
            if not clean_url:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "twilio",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "audio",
                    "error": "Twilio WhatsApp audio delivery requires a public audio_url",
                }
            sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
            token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
            tw_from = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
            if not tw_from.lower().startswith("whatsapp:"):
                tw_from = f"whatsapp:{tw_from}"
            url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
            resp = await http_client.post(
                url,
                auth=(sid, token),
                data={"From": tw_from, "To": f"whatsapp:{phone}", "MediaUrl": clean_url},
            )
            if resp.status_code >= 400:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "twilio",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "audio",
                    "error": f"Twilio API HTTP {resp.status_code}",
                }
            data = resp.json() if resp.content else {}
            return {
                "ok": True,
                "sent": True,
                "dry_run": False,
                "provider": "twilio",
                "status": "sent",
                "phone_e164": phone,
                "type": "audio",
                "audio_url": clean_url,
                "mime_type": clean_mime,
                "provider_message_id": str(data.get("sid")) if isinstance(data, dict) and data.get("sid") else None,
            }

        # Meta Cloud API
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        auth_headers = {"Authorization": f"Bearer {token}"}
        audio_payload: Dict[str, Any]

        if audio_bytes and not clean_url:
            filename = _guess_media_filename(clean_mime, "audio")
            media_id, up_err = await _upload_meta_media(
                http_client,
                api_ver=api_ver,
                phone_id=phone_id,
                token=token,
                media_bytes=audio_bytes,
                mime_type=clean_mime,
                filename=filename,
            )
            if not media_id:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "meta_cloud",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "audio",
                    "error": up_err or "Meta media upload failed",
                }
            audio_payload = {"id": media_id}
        else:
            audio_payload = {"link": clean_url}

        msg_url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        resp = await http_client.post(
            msg_url,
            headers={**auth_headers, "Content-Type": "application/json"},
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone.lstrip("+"),
                "type": "audio",
                "audio": audio_payload,
            },
        )
        if resp.status_code >= 400:
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "status": "failed",
                "phone_e164": phone,
                "type": "audio",
                "error": f"Meta Graph API HTTP {resp.status_code}",
            }
        data = resp.json() if resp.content else {}
        msgs = data.get("messages") if isinstance(data, dict) else None
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "audio",
            "audio_url": clean_url,
            "mime_type": clean_mime,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp audio send failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "type": "audio",
            "error": "Upstream WhatsApp audio delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()


async def send_whatsapp_image(
    phone_e164: str,
    image_bytes: Optional[bytes] = None,
    image_url: Optional[str] = None,
    mime_type: str = "image/jpeg",
    caption: str = "",
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send an image message (e.g. FrameSense overlay) via Meta Cloud API, Twilio (URL), or dry_run."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    clean_mime = (mime_type or "image/jpeg").split(";")[0].strip().lower() or "image/jpeg"
    clean_url = (image_url or "").strip() or None
    clean_caption = (caption or "").strip()[:_MAX_IMAGE_CAPTION_CHARS]

    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "type": "image",
            "error": "Invalid E.164 phone number",
        }
    if not clean_url and not image_bytes:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "type": "image",
            "error": "image_url or image_bytes is required",
        }
    if image_bytes is not None and not clean_url:
        if len(image_bytes) > _MAX_IMAGE_UPLOAD_BYTES:
            return {
                "ok": False,
                "sent": False,
                "provider": provider,
                "status": "failed",
                "phone_e164": phone,
                "type": "image",
                "error": f"Image size ({len(image_bytes)} bytes) exceeds 5 MB WhatsApp limit",
            }
        if clean_mime not in _ALLOWED_UPLOAD_IMAGE_MIME_TYPES:
            return {
                "ok": False,
                "sent": False,
                "provider": provider,
                "status": "failed",
                "phone_e164": phone,
                "type": "image",
                "error": f"Unsupported image MIME type: {clean_mime}",
            }

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "image",
            "image_url": clean_url,
            "mime_type": clean_mime,
            "caption": clean_caption,
            "byte_length": len(image_bytes) if image_bytes else None,
            "provider_message_id": None,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=20.0)
    try:
        if provider == "twilio":
            if not clean_url:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "twilio",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "image",
                    "error": "Twilio WhatsApp image delivery requires a public image_url",
                }
            sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
            token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
            tw_from = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
            if not tw_from.lower().startswith("whatsapp:"):
                tw_from = f"whatsapp:{tw_from}"
            url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
            form_data: Dict[str, str] = {
                "From": tw_from,
                "To": f"whatsapp:{phone}",
                "MediaUrl": clean_url,
            }
            if clean_caption:
                form_data["Body"] = clean_caption
            resp = await http_client.post(url, auth=(sid, token), data=form_data)
            if resp.status_code >= 400:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "twilio",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "image",
                    "error": f"Twilio API HTTP {resp.status_code}",
                }
            data = resp.json() if resp.content else {}
            return {
                "ok": True,
                "sent": True,
                "dry_run": False,
                "provider": "twilio",
                "status": "sent",
                "phone_e164": phone,
                "type": "image",
                "image_url": clean_url,
                "mime_type": clean_mime,
                "caption": clean_caption,
                "provider_message_id": str(data.get("sid")) if isinstance(data, dict) and data.get("sid") else None,
            }

        # Meta Cloud API
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        auth_headers = {"Authorization": f"Bearer {token}"}
        image_payload: Dict[str, Any]
        uploaded_media_id: Optional[str] = None

        if image_bytes and not clean_url:
            filename = _guess_media_filename(clean_mime, "image")
            media_id, up_err = await _upload_meta_media(
                http_client,
                api_ver=api_ver,
                phone_id=phone_id,
                token=token,
                media_bytes=image_bytes,
                mime_type=clean_mime,
                filename=filename,
            )
            if not media_id:
                return {
                    "ok": False,
                    "sent": False,
                    "provider": "meta_cloud",
                    "status": "failed",
                    "phone_e164": phone,
                    "type": "image",
                    "error": up_err or "Meta media upload failed",
                }
            uploaded_media_id = media_id
            image_payload = {"id": media_id}
        else:
            image_payload = {"link": clean_url}

        if clean_caption:
            image_payload["caption"] = clean_caption

        msg_url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        resp = await http_client.post(
            msg_url,
            headers={**auth_headers, "Content-Type": "application/json"},
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone.lstrip("+"),
                "type": "image",
                "image": image_payload,
            },
        )
        if resp.status_code >= 400:
            return {
                "ok": False,
                "sent": False,
                "provider": "meta_cloud",
                "status": "failed",
                "phone_e164": phone,
                "type": "image",
                "error": f"Meta Graph API HTTP {resp.status_code}",
            }
        data = resp.json() if resp.content else {}
        msgs = data.get("messages") if isinstance(data, dict) else None
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "image",
            "image_url": clean_url,
            "media_id": uploaded_media_id,
            "mime_type": clean_mime,
            "caption": clean_caption,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp image send failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "phone_e164": phone,
            "type": "image",
            "error": "Upstream WhatsApp image delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()


async def send_whatsapp_document(
    phone_e164: str,
    document_url: str,
    filename: str = "document.pdf",
    caption: str = "",
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send an outbound document attachment via Meta Cloud API, Twilio, or honest dry_run fallback."""
    phone = normalize_whatsapp_phone(phone_e164)
    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Invalid phone number",
        }
    clean_url = (document_url or "").strip()
    if not clean_url.startswith(("https://", "http://")):
        return {
            "ok": False,
            "sent": False,
            "provider": provider,
            "status": "failed",
            "error": "Valid http(s) document_url is required",
        }
    clean_name = (filename or "document.pdf").strip()[:128] or "document.pdf"
    clean_caption = (caption or "").strip()[:1024]

    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "type": "document",
            "document_url": clean_url,
            "filename": clean_name,
            "provider_message_id": None,
        }

    if provider == "twilio":
        sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        auth = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        from_num = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
        if not from_num.startswith("whatsapp:"):
            from_num = f"whatsapp:{from_num}"
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        owns_client = client is None
        http_client = client or httpx.AsyncClient(timeout=15.0)
        try:
            resp = await http_client.post(
                url,
                auth=(sid, auth),
                data={
                    "From": from_num,
                    "To": f"whatsapp:{phone}",
                    "MediaUrl": clean_url,
                    **({"Body": clean_caption} if clean_caption else {}),
                },
            )
            data = resp.json() if resp.content else {}
            if resp.status_code >= 400:
                return {"ok": False, "sent": False, "provider": "twilio", "status": "failed", "error": data.get("message")}
            return {
                "ok": True,
                "sent": True,
                "dry_run": False,
                "provider": "twilio",
                "status": "sent",
                "phone_e164": phone,
                "type": "document",
                "document_url": clean_url,
                "filename": clean_name,
                "provider_message_id": data.get("sid"),
            }
        finally:
            if owns_client:
                await http_client.aclose()

    access_token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    phone_number_id = (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or "").strip()
    api_ver = (os.environ.get("WHATSAPP_API_VERSION") or "v27.0").strip() or "v27.0"
    url = f"https://graph.facebook.com/{api_ver}/{phone_number_id}/messages"
    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        doc_obj: Dict[str, Any] = {"link": clean_url, "filename": clean_name}
        if clean_caption:
            doc_obj["caption"] = clean_caption
        resp = await http_client.post(
            url,
            headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone.lstrip("+"),
                "type": "document",
                "document": doc_obj,
            },
        )
        data = resp.json() if resp.content else {}
        if resp.status_code >= 400:
            return {"ok": False, "sent": False, "provider": "meta_cloud", "status": "failed", "error": (data.get("error") or {}).get("message")}
        msgs = data.get("messages") or []
        msg_id = msgs[0].get("id") if msgs and isinstance(msgs[0], dict) else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "type": "document",
            "document_url": clean_url,
            "filename": clean_name,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp document send failed: %s", exc)
        return {"ok": False, "sent": False, "provider": provider, "status": "failed", "type": "document", "error": "Upstream WhatsApp document delivery failed"}
    finally:
        if owns_client:
            await http_client.aclose()


async def mark_whatsapp_message_read(
    message_id: str,
    client: Optional[httpx.AsyncClient] = None,
) -> bool:
    """Send a Meta WhatsApp Cloud API read receipt (`status: read`) for an inbound message ID."""
    clean_id = (message_id or "").strip()
    if not clean_id:
        return False
    provider_info = detect_whatsapp_provider()
    if provider_info["provider"] != "meta_cloud":
        return False

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=10.0)
    try:
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        resp = await http_client.post(
            url,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json={
                "messaging_product": "whatsapp",
                "status": "read",
                "message_id": clean_id,
            },
        )
        return resp.status_code < 400
    except Exception as exc:
        logger.debug("mark_whatsapp_message_read(%s) failed: %s", clean_id, exc)
        return False
    finally:
        if owns_client:
            await http_client.aclose()


def _decode_image_b64_safe(image_b64: str) -> Tuple[Optional[str], Optional[bytes], Optional[str]]:
    raw = (image_b64 or "").strip()
    if not raw:
        return None, None, "Image payload is empty."
    if raw.startswith("data:") and ";base64," in raw[:64]:
        raw = raw.split(";base64,", 1)[1].strip()
    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception:
        return None, None, "Invalid base64 image payload."
    if not decoded:
        return None, None, "Image payload is empty."
    if len(decoded) > _MAX_BEE_PHOTO_BYTES:
        return None, None, "Image exceeds 6 MB maximum size."
    return raw, decoded, None


async def analyze_inbound_bee_photo(
    image_b64: str,
    mime_type: str,
    caption: str,
    user_id: str,
    ctx: Dict[str, Any],
    lang: str = "en",
    completion_fn: Optional[Any] = None,
) -> Dict[str, Any]:
    """Run BeeVision 6-Point Comb Triage + optional Roboflow detection on an inbound bee/comb photo."""
    is_sw = str(lang or "en").strip().lower().startswith("sw")
    clean_b64, raw_bytes, dec_err = _decode_image_b64_safe(image_b64)
    if dec_err or not clean_b64 or not raw_bytes:
        err_reply = (
            f"📷 Picha haikuweza kusomwa: {dec_err}"
            if is_sw
            else f"📷 Could not process image: {dec_err}"
        )
        return {
            "ok": False,
            "error": dec_err or "Invalid image",
            "reply": err_reply,
            "ceba_provider": "beevision_guard",
            "roboflow_detections": [],
            "sensors_connected": False,
        }

    clean_mime = (mime_type or "image/jpeg").strip().lower()
    if not clean_mime.startswith("image/"):
        clean_mime = "image/jpeg"

    detections: List[Dict[str, Any]] = []
    rf_source: Optional[str] = None
    if (os.environ.get("ROBOFLOW_API_KEY") or "").strip():
        try:
            try:
                from api._image_edge import _detect_with_roboflow_serverless
            except ImportError:
                from _image_edge import _detect_with_roboflow_serverless  # type: ignore
            rf_dets, rf_src, _, _ = await _detect_with_roboflow_serverless(raw_bytes, analysis_type="full")
            if isinstance(rf_dets, list):
                detections = rf_dets[:20]
            rf_source = rf_src
        except Exception as exc:
            logger.warning("Roboflow photo triage fallback for user %s: %s", user_id, exc)

    rf_summary = ""
    if detections:
        counts: Dict[str, int] = {}
        for d in detections:
            lbl = str(d.get("class") or d.get("label") or "object").strip()
            counts[lbl] = counts.get(lbl, 0) + 1
        rf_summary = "Roboflow pre-detections: " + ", ".join(f"{k}={v}" for k, v in counts.items()) + "."

    user_caption = (caption or "").strip() or ("Tathmini picha hii ya mzinga/sega." if is_sw else "Assess this hive/comb photo.")
    triage_prompt = (
        "Perform a concise BeeVision 6-Point Comb Triage on the attached hive/comb photo:\n"
        "1) Colony strength & bee density\n"
        "2) Brood pattern & queen signs\n"
        "3) Varroa mites, Small Hive Beetles, ants, or wax moth signs\n"
        "4) Capped honey & pollen stores (50/50 rule)\n"
        "5) Robbing, swarming, or heat bearding cues\n"
        "6) Immediate field action & biosecurity step (300-bee alcohol/sugar wash before miticides, <18.5% moisture).\n"
        f"User caption: {user_caption}\n"
        + (f"{rf_summary}\n" if rf_summary else "")
        + "Remember: IoT sensors are NOT connected (sensors_connected: false). Do not fabricate IoT telemetry."
    )

    comp = completion_fn or generate_beegpt_completion
    raw_reply, ceba_provider = await comp(
        {
            "messages": [{"role": "user", "content": triage_prompt}],
            "imageBase64": clean_b64,
            "imageType": clean_mime,
            "promptVariant": "whatsapp_concise",
            "language": "sw" if is_sw else "en",
            "telemetryContext": ctx,
        }
    )
    chunks = format_for_whatsapp(raw_reply)
    formatted = "\n\n".join(chunks) if chunks else raw_reply
    return {
        "ok": True,
        "reply": formatted,
        "ceba_provider": ceba_provider,
        "roboflow_detections": detections,
        "roboflow_source": rf_source,
        "sensors_connected": False,
    }


_ORIG_ANALYZE_INBOUND_BEE_PHOTO = analyze_inbound_bee_photo


async def _dispatch_whatsapp_overlay_image(
    *,
    phone: str,
    overlay_bytes: Optional[bytes],
    overlay_mime: str,
    overlay_caption: str,
    lang: str,
    provider: str,
    reply_text: str,
    meta_dict: Dict[str, Any],
    overlay_url: Optional[str] = None,
) -> str:
    """
    Dispatch rendered FrameSense overlay image BEFORE text/button reply & DB logging.
    Captures `img_res = await send_whatsapp_image(...)`, logs warnings on failure,
    records `overlay_sent`, `overlay_media_id`, and `overlay_error` into `meta_dict`,
    and folds a single concise note into `reply_text` when `ok=False`.
    """
    clean_url = (overlay_url or "").strip() or None
    if not overlay_bytes and not clean_url:
        return reply_text

    if not clean_url and (provider == "twilio" or detect_whatsapp_provider().get("provider") == "twilio"):
        pub_base = (os.environ.get("WHATSAPP_OVERLAY_PUBLIC_BASE_URL") or "").strip().rstrip("/")
        rel_ov = str(meta_dict.get("overlay_url") or "").strip()
        if pub_base and rel_ov.startswith("/"):
            clean_url = f"{pub_base}{rel_ov}"

    try:
        img_res = await send_whatsapp_image(
            phone,
            image_bytes=overlay_bytes,
            image_url=clean_url,
            mime_type=overlay_mime or "image/jpeg",
            caption=overlay_caption or "",
        )
    except Exception as ov_exc:
        img_res = {"ok": False, "sent": False, "error": str(ov_exc)}

    if not isinstance(img_res, dict):
        img_res = {"ok": False, "sent": False, "error": "invalid_send_whatsapp_image_response"}

    if img_res.get("ok"):
        is_dry_run = bool(img_res.get("dry_run", False))
        meta_dict["overlay_sent"] = bool(img_res.get("sent", not is_dry_run))
        meta_dict["overlay_media_id"] = img_res.get("media_id") or img_res.get("provider_message_id")
        meta_dict["overlay_error"] = None
        return reply_text

    err_msg = str(img_res.get("error") or img_res.get("reason") or "overlay_send_failed")
    logger.warning("WhatsApp FrameSense overlay send failed for %s: %s", phone, err_msg)
    meta_dict["overlay_sent"] = False
    meta_dict["overlay_media_id"] = None
    meta_dict["overlay_error"] = err_msg

    err_low = err_msg.lower()
    if "twilio" in err_low or "image_url" in err_low:
        if lang == "sw":
            note = "🖼️ _Picha ya uchambuzi (overlay) haikuweza kutumwa kupitia Twilio bila kiungo cha umma._"
        elif lang == "sheng":
            note = "🖼️ _Overlay image haikutumwa kwa Twilio bila public image URL._"
        else:
            note = "🖼️ _Note: Annotated FrameSense overlay image could not be attached via Twilio without a public image URL._"
    else:
        if lang == "sw":
            note = "🖼️ _Tahadhari: Picha ya uchambuzi (overlay) haikuweza kutumwa kwa WhatsApp sasa hivi._"
        elif lang == "sheng":
            note = "🖼️ _Note: Annotated overlay image haikuweza kutumwa sasa hivi._"
        else:
            note = "🖼️ _Note: Annotated FrameSense overlay image could not be delivered right now._"

    return f"{reply_text}\n\n{note}" if reply_text else note


def verify_meta_signature(raw_body: bytes, signature_header: str) -> bool:
    """Verify Meta X-Hub-Signature-256 (sha256=...) using WHATSAPP_APP_SECRET."""
    app_secret = (os.environ.get("WHATSAPP_APP_SECRET") or "").strip()
    sig = (signature_header or "").strip()
    if not app_secret or not sig or not sig.startswith("sha256="):
        return False
    digest = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    expected = f"sha256={digest}"
    return hmac.compare_digest(expected, sig)


def verify_twilio_signature(url: str, form_params: Dict[str, str], signature_header: str) -> bool:
    """Verify Twilio X-Twilio-Signature HMAC-SHA1 base64 signature using TWILIO_AUTH_TOKEN."""
    auth_token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    sig = (signature_header or "").strip()
    if not auth_token or not sig or not url:
        return False
    payload = url + "".join(f"{k}{form_params[k]}" for k in sorted(form_params.keys()))
    mac = hmac.new(auth_token.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()
    expected = base64.b64encode(mac).decode("utf-8")
    return hmac.compare_digest(expected, sig)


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


async def _sb_get_rows(
    path: str,
    client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return []
    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=8.0)
    try:
        resp = await http_client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
        if resp.status_code < 400:
            data = resp.json()
            return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    finally:
        if owns_client:
            await http_client.aclose()
    return []


async def _get_user_settings(user_id: str) -> Dict[str, Any]:
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(f"whatsapp_user_settings?user_id=eq.{quote(user_id, safe='')}&limit=1")
        if rows:
            return rows[0]
    if user_id in _MEM_SETTINGS_BY_USER:
        return dict(_MEM_SETTINGS_BY_USER[user_id])
    return _default_settings(user_id)


async def _get_settings_by_phone(phone_e164: str) -> Optional[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(f"whatsapp_user_settings?phone_e164=eq.{quote(phone_e164, safe='')}&limit=1")
        if rows:
            return rows[0]
    for row in _MEM_SETTINGS_BY_USER.values():
        if row.get("phone_e164") == phone_e164:
            return dict(row)
    return None


def _extract_missing_col(error_payload: Any) -> Optional[str]:
    text = str(error_payload or "")
    m = re.search(r"Could not find the '([^']+)' column", text)
    if m:
        return m.group(1)
    m = re.search(r'column "([^"]+)" of relation', text)
    if m:
        return m.group(1)
    return None


async def _sb_write_with_column_retry(
    path: str,
    method: str,
    payload: Dict[str, Any],
    *,
    prefer: str = "return=representation",
) -> Tuple[int, Any]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return 0, None
    clean_payload = {k: v for k, v in payload.items() if not str(k).startswith("_")}
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            for _ in range(10):
                resp = await client.request(
                    method,
                    f"{sb_url}/rest/v1/{path}",
                    headers=_sb_headers(sb_key, prefer=prefer),
                    json=clean_payload,
                )
                try:
                    data = resp.json() if resp.content else []
                except Exception:
                    data = resp.text
                if resp.status_code < 400:
                    return resp.status_code, data
                missing = _extract_missing_col(data)
                if missing and missing in clean_payload:
                    clean_payload.pop(missing, None)
                    continue
                return resp.status_code, data
    except Exception as exc:
        logger.warning("Supabase %s %s failed: %s", method, path.split("?")[0], exc)
        return 500, None
    return 400, None


async def _has_whatsapp_phone_conflict(user_id: str, phone_e164: str) -> bool:
    if not phone_e164:
        return False
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"whatsapp_user_settings?phone_e164=eq.{quote(phone_e164, safe='')}&select=user_id&limit=5"
        )
        if any(str(r.get("user_id") or "") != user_id for r in rows):
            return True
    for uid, row in _MEM_SETTINGS_BY_USER.items():
        if uid != user_id and row.get("phone_e164") == phone_e164:
            return True
    try:
        try:
            from api._messaging_channels import check_address_conflict
        except ImportError:
            from _messaging_channels import check_address_conflict  # type: ignore
        if await check_address_conflict(user_id, "whatsapp", phone_e164):
            return True
    except Exception:
        pass
    return False


async def _upsert_user_settings(user_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    existing = await _get_user_settings(user_id)
    clean_patch = dict(patch or {})
    skip_sync = clean_patch.pop("_skip_channel_sync", False) is True
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_patch = {k: v for k, v in patch.items() if not str(k).startswith("_")}
    merged = {
        **_default_settings(user_id),
        **existing,
        **clean_patch,
        "user_id": user_id,
        "updated_at": now_iso,
    }
    merged.pop("_skip_channel_sync", None)
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, data = await _sb_write_with_column_retry(
            "whatsapp_user_settings?on_conflict=user_id",
            "POST",
            merged,
            prefer="resolution=merge-duplicates,return=representation",
        )
        if sc and sc < 400 and isinstance(data, list) and data:
            merged = {**merged, **data[0]}

    if len(_MEM_SETTINGS_BY_USER) >= _MEM_MAX_SETTINGS:
        _MEM_SETTINGS_BY_USER.clear()
    _MEM_SETTINGS_BY_USER[user_id] = dict(merged)
    if not skip_sync:
        try:
            try:
                from api._messaging_channels import sync_whatsapp_binding_from_settings
            except ImportError:
                from _messaging_channels import sync_whatsapp_binding_from_settings  # type: ignore
            await sync_whatsapp_binding_from_settings(merged)
        except Exception:
            pass
    return merged


async def _update_message_delivery_status(
    provider_message_id: str,
    status: str,
    *,
    recipient_id: Optional[str] = None,
    error_codes: Optional[List[int]] = None,
    error_details: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Update delivery receipt status (`sent|delivered|read|failed`) & Meta error codes (131047, 131026)."""
    wamid = (provider_message_id or "").strip()
    norm_status = (status or "").strip().lower()
    if not wamid or norm_status not in ("sent", "delivered", "read", "failed"):
        return {"ok": False, "provider_message_id": wamid, "status": norm_status}

    now_iso = datetime.now(timezone.utc).isoformat()
    codes = [int(c) for c in (error_codes or []) if isinstance(c, (int, float)) or str(c).isdigit()]
    receipt: Dict[str, Any] = {
        "provider_message_id": wamid,
        "status": norm_status,
        "recipient_id": recipient_id,
        "error_codes": codes,
        "errors": error_details or [],
        "window_expired": 131047 in codes,
        "undeliverable": 131026 in codes,
        "updated_at": now_iso,
    }
    if len(_MEM_STATUS_RECEIPTS) >= _MEM_MAX_STATUS_RECEIPTS:
        _MEM_STATUS_RECEIPTS.clear()
    _MEM_STATUS_RECEIPTS[wamid] = dict(receipt)

    updated_wa = 0
    for msg in _MEM_MESSAGES:
        if msg.get("provider_message_id") == wamid:
            msg["status"] = norm_status
            meta = dict(msg.get("metadata") or {})
            meta["delivery_status"] = norm_status
            meta["status_updated_at"] = now_iso
            if codes:
                meta["meta_error_codes"] = codes
                meta["meta_errors"] = error_details or []
                if 131047 in codes:
                    meta["window_expired"] = True
                if 131026 in codes:
                    meta["undeliverable"] = True
            msg["metadata"] = meta
            updated_wa += 1

    try:
        try:
            from api._messaging_channels import _MEM_CHANNEL_MESSAGES
        except ImportError:
            from _messaging_channels import _MEM_CHANNEL_MESSAGES  # type: ignore
        for cmsg in _MEM_CHANNEL_MESSAGES:
            if cmsg.get("provider_message_id") == wamid:
                cmsg["status"] = norm_status
                meta = dict(cmsg.get("metadata") or {})
                meta["delivery_status"] = norm_status
                meta["status_updated_at"] = now_iso
                if codes:
                    meta["meta_error_codes"] = codes
                    meta["meta_errors"] = error_details or []
                    if 131047 in codes:
                        meta["window_expired"] = True
                cmsg["metadata"] = meta
    except Exception:
        pass

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        q_wamid = quote(wamid, safe="")
        patch_body: Dict[str, Any] = {"status": norm_status}
        await _sb_write_with_column_retry(
            f"whatsapp_messages?provider_message_id=eq.{q_wamid}",
            "PATCH",
            patch_body,
            prefer="return=minimal",
        )
        await _sb_write_with_column_retry(
            f"ceba_messages?provider_message_id=eq.{q_wamid}",
            "PATCH",
            patch_body,
            prefer="return=minimal",
        )

    return {"ok": True, "updated_records": updated_wa, **receipt}


async def _has_provider_message_id(provider_message_id: Optional[str]) -> bool:
    pid = (provider_message_id or "").strip()
    if not pid:
        return False
    if pid in _MEM_SEEN_PROVIDER_MSG_IDS:
        return True
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"whatsapp_messages?provider_message_id=eq.{quote(pid, safe='')}&select=id&limit=1"
        )
        if rows:
            _MEM_SEEN_PROVIDER_MSG_IDS[pid] = datetime.now(timezone.utc).timestamp()
            return True
    return False


async def _insert_whatsapp_message(
    *,
    user_id: str,
    phone_e164: str,
    direction: str,
    category: str,
    body: str,
    provider: str,
    status: str,
    provider_message_id: Optional[str] = None,
    ceba_provider: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    media_type: str = "text",
    media_url: Optional[str] = None,
    media_mime_type: Optional[str] = None,
    provider_media_id: Optional[str] = None,
    reply_audio_url: Optional[str] = None,
    template_name: Optional[str] = None,
    media_analysis_json: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_body = (body or "").strip() or "(empty)"
    pid = (provider_message_id or "").strip() or None
    if pid:
        if len(_MEM_SEEN_PROVIDER_MSG_IDS) >= _MEM_MAX_SEEN_IDS:
            _MEM_SEEN_PROVIDER_MSG_IDS.clear()
        _MEM_SEEN_PROVIDER_MSG_IDS[pid] = datetime.now(timezone.utc).timestamp()

    safe_media_type = (media_type or "text").strip().lower()
    if safe_media_type not in _VALID_MEDIA_TYPES:
        safe_media_type = "text"

    clean_meta = {
        k: v
        for k, v in (metadata.items() if isinstance(metadata, dict) else [])
        if not str(k).startswith("_")
    }
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "phone_e164": phone_e164,
        "direction": direction,
        "category": category if category in _VALID_CATEGORIES else "ceba_chat",
        "body": clean_body,
        "provider": provider if provider in ("meta_cloud", "twilio", "dry_run") else "dry_run",
        "provider_message_id": pid,
        "status": status,
        "ceba_provider": ceba_provider,
        "media_type": safe_media_type,
        "media_url": media_url,
        "media_mime_type": media_mime_type,
        "provider_media_id": provider_media_id,
        "reply_audio_url": reply_audio_url,
        "template_name": template_name,
        "media_analysis_json": media_analysis_json if isinstance(media_analysis_json, dict) else None,
        "metadata": clean_meta,
        "created_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, data = await _sb_write_with_column_retry(
            "whatsapp_messages",
            "POST",
            record,
            prefer="return=representation",
        )
        if sc and sc < 400 and isinstance(data, list) and data:
            record = {**record, **data[0]}

    _MEM_MESSAGES.insert(0, dict(record))
    if len(_MEM_MESSAGES) > _MEM_MAX_MESSAGES:
        del _MEM_MESSAGES[_MEM_MAX_MESSAGES:]
    if not (isinstance(metadata, dict) and metadata.get("_skip_channel_mirror")):
        try:
            try:
                from api._messaging_channels import insert_channel_message
            except ImportError:
                from _messaging_channels import insert_channel_message  # type: ignore
            uni_cat = "agent_action" if (isinstance(metadata, dict) and metadata.get("agent_action")) else record["category"]
            await insert_channel_message(
                user_id=user_id,
                channel="whatsapp",
                address=phone_e164,
                direction=direction,
                category=uni_cat,
                body=clean_body,
                provider=provider,
                status=status,
                provider_message_id=pid,
                ceba_provider=ceba_provider,
                metadata=record["metadata"],
                media_type=safe_media_type,
                media_url=media_url,
                media_mime_type=media_mime_type,
                provider_media_id=provider_media_id,
                reply_audio_url=reply_audio_url,
                template_name=template_name,
                media_analysis_json=record["media_analysis_json"],
                mirror_whatsapp=False,
            )
        except Exception:
            pass
    return record


async def _list_user_messages(user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    cap = max(1, min(100, limit))
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"whatsapp_messages?user_id=eq.{quote(user_id, safe='')}&order=created_at.desc&limit={cap}"
        )
        if rows:
            return rows
    return [dict(m) for m in _MEM_MESSAGES if m.get("user_id") == user_id][:cap]


_OPEN_METEO_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_OPEN_METEO_CACHE_TTL_S = 300.0


def _to_float(val: Any) -> Optional[float]:
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str) and val.strip():
        try:
            return float(val.strip())
        except ValueError:
            return None
    return None


def _compute_pressure_atm(pressure_hpa: Optional[float], explicit_atm: Optional[float] = None) -> Optional[float]:
    if explicit_atm is not None:
        return explicit_atm
    if pressure_hpa is None:
        return None
    if pressure_hpa < 50:
        return pressure_hpa
    return round(pressure_hpa / 1013.25, 2)


def _format_num_clean(val: float, decimals: int = 2) -> str:
    if val == int(val):
        return str(int(val))
    rounded = round(val, decimals)
    if rounded == int(rounded):
        return str(int(rounded))
    return f"{rounded:.{decimals}f}".rstrip("0").rstrip(".")


def _format_pressure_display(
    pressure_atm: Optional[float],
    pressure_hpa: Optional[float],
    surface_hpa: Optional[float] = None,
    pressure_trend: Optional[str] = None,
) -> Optional[str]:
    if pressure_atm is None and pressure_hpa is None and surface_hpa is None:
        return None

    parts: List[str] = []
    if pressure_atm is not None:
        if pressure_hpa is not None and pressure_hpa >= 50:
            atm_txt = f"{pressure_atm:.2f} atm" if pressure_atm != int(pressure_atm) else f"{int(pressure_atm)} ({pressure_atm:.2f} atm)"
            parts.append(atm_txt)
        else:
            parts.append(f"{_format_num_clean(pressure_atm, 2)} atm")

    if pressure_hpa is not None:
        if pressure_hpa < 50 and pressure_atm is None:
            parts.append(_format_num_clean(pressure_hpa, 2))
        elif pressure_hpa >= 50:
            parts.append(f"{round(pressure_hpa)} hPa MSL")

    if surface_hpa is not None and surface_hpa >= 50:
        parts.append(f"Surface {round(surface_hpa)} hPa")

    if not parts:
        return None

    main = parts[0]
    details = parts[1:]
    if pressure_trend:
        details.append(str(pressure_trend).replace("_", " "))
    if details:
        return f"{main} ({', '.join(details)})"
    return main


def _sanitize_dashboard_weather(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict) or not raw:
        return None

    out: Dict[str, Any] = {}
    if raw.get("apiaryId") is not None:
        out["apiaryId"] = str(raw["apiaryId"]).strip()
    if raw.get("apiaryName") is not None:
        out["apiaryName"] = str(raw["apiaryName"]).strip()

    temp = _to_float(raw.get("outsideTemp") if raw.get("outsideTemp") is not None else raw.get("currentTemp"))
    if temp is not None:
        out["outsideTemp"] = temp
    feels = _to_float(raw.get("feelsLikeC"))
    if feels is not None:
        out["feelsLikeC"] = feels
    hum = _to_float(raw.get("outsideHumidity") if raw.get("outsideHumidity") is not None else raw.get("currentHumidity"))
    if hum is not None:
        out["outsideHumidity"] = round(hum)
    wind = _to_float(raw.get("outsideWind") if raw.get("outsideWind") is not None else raw.get("currentWind"))
    if wind is not None:
        out["outsideWind"] = wind
    gust = _to_float(raw.get("gustKph"))
    if gust is not None:
        out["gustKph"] = gust
    precip = _to_float(raw.get("outsidePrecipMm") if raw.get("outsidePrecipMm") is not None else raw.get("currentPrecipMm"))
    if precip is not None:
        out["outsidePrecipMm"] = precip

    raw_p_atm = _to_float(raw.get("pressureAtm"))
    raw_p_hpa = _to_float(raw.get("pressureHpa") if raw.get("pressureHpa") is not None else raw.get("currentPressureHpa"))
    raw_surf_hpa = _to_float(raw.get("surfacePressureHpa"))
    raw_p_delta = _to_float(raw.get("pressureDelta3hHpa"))

    if raw_p_hpa is not None:
        out["pressureHpa"] = raw_p_hpa
        out["currentPressureHpa"] = raw_p_hpa
    if raw_surf_hpa is not None:
        out["surfacePressureHpa"] = raw_surf_hpa
    p_atm = _compute_pressure_atm(raw_p_hpa, raw_p_atm)
    if p_atm is not None:
        out["pressureAtm"] = p_atm
    if raw_p_delta is not None:
        out["pressureDelta3hHpa"] = raw_p_delta
    if isinstance(raw.get("pressureTrend"), str) and raw["pressureTrend"].strip():
        out["pressureTrend"] = raw["pressureTrend"].strip()

    vpd = _to_float(raw.get("vpdKpa"))
    if vpd is not None:
        out["vpdKpa"] = vpd
    uv = _to_float(raw.get("uvIndex"))
    if uv is not None:
        out["uvIndex"] = uv
    cloud = _to_float(raw.get("cloudPct"))
    if cloud is not None:
        out["cloudPct"] = round(cloud)
    tmin = _to_float(raw.get("todayMin"))
    if tmin is not None:
        out["todayMin"] = tmin
    tmax = _to_float(raw.get("todayMax"))
    if tmax is not None:
        out["todayMax"] = tmax
    aqi = _to_float(raw.get("aqiValue"))
    if aqi is not None:
        out["aqiValue"] = round(aqi)

    for str_key in ("sunrise", "sunset", "conditionText", "flightViability", "weatherSource"):
        val = raw.get(str_key)
        if isinstance(val, str) and val.strip():
            out[str_key] = val.strip()

    if "flightViability" not in out and temp is not None and wind is not None:
        p_val = precip or 0.0
        if 16 <= temp <= 34 and wind < 20 and p_val < 0.3:
            out["flightViability"] = "optimal"
        elif 12 <= temp <= 37 and wind < 28 and p_val < 1.5:
            out["flightViability"] = "moderate"
        else:
            out["flightViability"] = "restricted"

    return out or None


async def _fetch_open_meteo_current(lat: float, lon: float) -> Optional[Dict[str, Any]]:
    cache_key = f"{lat:.2f},{lon:.2f}"
    now_ts = datetime.now(timezone.utc).timestamp()
    cached = _OPEN_METEO_CACHE.get(cache_key)
    if cached and (now_ts - cached[0]) < _OPEN_METEO_CACHE_TTL_S:
        return dict(cached[1])

    om_url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat:.5f}&longitude={lon:.5f}"
        "&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,"
        "precipitation,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,"
        "wind_gusts_10m,vapour_pressure_deficit"
        "&hourly=pressure_msl,surface_pressure,uv_index,vapour_pressure_deficit"
        "&daily=temperature_2m_min,temperature_2m_max,uv_index_max,sunrise,sunset"
        "&forecast_days=1&timezone=auto"
    )
    metno_url = f"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:.4f}&lon={lon:.4f}"

    om_data: Optional[Dict[str, Any]] = None
    metno_data: Optional[Dict[str, Any]] = None

    async def _get_json(client: httpx.AsyncClient, url: str, headers: Dict[str, str]) -> Optional[Dict[str, Any]]:
        try:
            resp = await client.get(url, headers=headers)
            if resp.status_code == 200:
                payload = resp.json()
                return payload if isinstance(payload, dict) else None
        except Exception:
            return None
        return None

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            om_res, metno_res = await asyncio.gather(
                _get_json(client, om_url, {"User-Agent": "BeeYield/1.0"}),
                _get_json(
                    client,
                    metno_url,
                    {
                        "User-Agent": "BeeYield/1.0 (https://www.beeyield.com; info@beeyield.com)",
                        "Accept": "application/json",
                    },
                ),
            )
            om_data = om_res
            metno_data = metno_res
    except Exception:
        return None

    if not om_data and not metno_data:
        return None

    cur = (om_data or {}).get("current") or {}
    hourly = (om_data or {}).get("hourly") or {}
    daily = (om_data or {}).get("daily") or {}

    metno_ts = ((metno_data or {}).get("properties") or {}).get("timeseries") or []
    metno_first = metno_ts[0] if metno_ts and isinstance(metno_ts[0], dict) else {}
    metno_inst = ((metno_first.get("data") or {}).get("instant") or {}).get("details") or {}
    metno_1h = ((metno_first.get("data") or {}).get("next_1_hours") or {})

    # Reconcile MET Norway (primary) + Open-Meteo (agronomy/fallback) identically to weatherService.ts
    metno_temp = _to_float(metno_inst.get("air_temperature"))
    om_temp = _to_float(cur.get("temperature_2m"))
    temp = round(metno_temp) if metno_temp is not None else (round(om_temp, 1) if om_temp is not None else None)

    metno_hum = _to_float(metno_inst.get("relative_humidity"))
    om_hum = _to_float(cur.get("relative_humidity_2m"))
    hum = round(metno_hum) if metno_hum is not None else (round(om_hum) if om_hum is not None else None)

    metno_wind_ms = _to_float(metno_inst.get("wind_speed"))
    om_wind = _to_float(cur.get("wind_speed_10m"))
    wind = round(metno_wind_ms * 3.6, 1) if metno_wind_ms is not None else (round(om_wind, 1) if om_wind is not None else None)

    metno_precip = _to_float((metno_1h.get("details") or {}).get("precipitation_amount"))
    om_precip = _to_float(cur.get("precipitation"))
    precip = metno_precip if (metno_precip is not None and metno_precip >= 0.05) else (om_precip if om_precip is not None else metno_precip)

    metno_p_msl = _to_float(metno_inst.get("air_pressure_at_sea_level"))
    om_p_msl = _to_float(cur.get("pressure_msl"))
    primary_p_hpa = (
        round(metno_p_msl, 1)
        if metno_p_msl is not None
        else (round(om_p_msl, 1) if om_p_msl is not None else None)
    )
    surface_p_hpa = _to_float(cur.get("surface_pressure"))
    if surface_p_hpa is not None:
        surface_p_hpa = round(surface_p_hpa, 1)

    pressure_atm = _compute_pressure_atm(primary_p_hpa)

    # 3-hour barometric trend matching weatherService.ts
    pressure_delta_3h: Optional[float] = None
    pressure_trend: Optional[str] = None
    h_times = hourly.get("time") or []
    h_pressures = hourly.get("pressure_msl") or []
    cur_idx = -1
    cur_time = str(cur.get("time") or "")
    if cur_time and isinstance(h_times, list) and h_times:
        for i, ht in enumerate(h_times):
            if str(ht) == cur_time or str(ht)[:13] == cur_time[:13]:
                cur_idx = i
                break
    if cur_idx < 0 and isinstance(h_pressures, list) and h_pressures:
        cur_idx = 0
    if cur_idx >= 0 and isinstance(h_pressures, list) and cur_idx < len(h_pressures):
        p_now = _to_float(h_pressures[cur_idx])
        p_next = _to_float(h_pressures[min(len(h_pressures) - 1, cur_idx + 3)])
        p_prev = _to_float(h_pressures[max(0, cur_idx - 3)])
        delta = (
            round(p_next - p_now, 1)
            if (p_next is not None and p_now is not None and cur_idx + 3 < len(h_pressures))
            else (round(p_now - p_prev, 1) if (p_now is not None and p_prev is not None) else None)
        )
        if delta is not None:
            pressure_delta_3h = delta
            if delta <= -3.0:
                pressure_trend = "rapid_drop"
            elif delta <= -1.0:
                pressure_trend = "falling"
            elif delta >= 1.0:
                pressure_trend = "rising"
            else:
                pressure_trend = "steady"

    mins = daily.get("temperature_2m_min") or []
    maxs = daily.get("temperature_2m_max") or []
    uv_maxs = daily.get("uv_index_max") or []
    h_uvs = hourly.get("uv_index") or []
    h_vpds = hourly.get("vapour_pressure_deficit") or []
    sunrises = daily.get("sunrise") or []
    sunsets = daily.get("sunset") or []

    uv_idx = _to_float(h_uvs[cur_idx]) if (0 <= cur_idx < len(h_uvs)) else None
    if uv_idx is None and uv_maxs:
        uv_idx = _to_float(uv_maxs[0])

    vpd_kpa = _to_float(cur.get("vapour_pressure_deficit"))
    if vpd_kpa is None and 0 <= cur_idx < len(h_vpds):
        vpd_kpa = _to_float(h_vpds[cur_idx])

    viability = "moderate"
    if temp is not None and wind is not None:
        p_val = float(precip or 0.0)
        if 16 <= temp <= 34 and wind < 20 and p_val < 0.3:
            viability = "optimal"
        elif 12 <= temp <= 37 and wind < 28 and p_val < 1.5:
            viability = "moderate"
        else:
            viability = "restricted"

    metno_sym = ((metno_1h.get("summary") or {}).get("symbol_code")) or None
    cond_txt = (
        str(metno_sym).replace("_", " ").title()
        if metno_sym
        else (f"Precip {round(precip, 1)} mm" if precip is not None else "Clear")
    )

    result = {
        "outsideTemp": temp,
        "feelsLikeC": round(_to_float(cur.get("apparent_temperature"))) if _to_float(cur.get("apparent_temperature")) is not None else None,
        "dewpointC": round(_to_float(cur.get("dew_point_2m")), 1) if _to_float(cur.get("dew_point_2m")) is not None else None,
        "outsideHumidity": hum,
        "outsideWind": wind,
        "gustKph": round(_to_float(cur.get("wind_gusts_10m")), 1) if _to_float(cur.get("wind_gusts_10m")) is not None else None,
        "outsidePrecipMm": round(precip, 1) if precip is not None else None,
        "pressureHpa": primary_p_hpa,
        "currentPressureHpa": primary_p_hpa,
        "surfacePressureHpa": surface_p_hpa,
        "pressureAtm": pressure_atm,
        "pressureDelta3hHpa": pressure_delta_3h,
        "pressureTrend": pressure_trend,
        "vpdKpa": round(vpd_kpa, 2) if vpd_kpa is not None else None,
        "uvIndex": round(uv_idx, 1) if uv_idx is not None else None,
        "cloudPct": round(_to_float(metno_inst.get("cloud_area_fraction"))) if _to_float(metno_inst.get("cloud_area_fraction")) is not None else (round(_to_float(cur.get("cloud_cover"))) if _to_float(cur.get("cloud_cover")) is not None else None),
        "todayMin": round(float(mins[0]), 1) if mins and isinstance(mins[0], (int, float)) else None,
        "todayMax": round(float(maxs[0]), 1) if maxs and isinstance(maxs[0], (int, float)) else None,
        "sunrise": str(sunrises[0]).split("T")[1][:5] if sunrises and "T" in str(sunrises[0]) else None,
        "sunset": str(sunsets[0]).split("T")[1][:5] if sunsets and "T" in str(sunsets[0]) else None,
        "flightViability": viability,
        "conditionText": cond_txt,
        "weatherSource": "MET Norway (Yr.no) + Open-Meteo" if (metno_first and om_data) else ("MET Norway (Yr.no)" if metno_first else "Open-Meteo"),
    }
    if len(_OPEN_METEO_CACHE) >= 200:
        _OPEN_METEO_CACHE.clear()
    _OPEN_METEO_CACHE[cache_key] = (now_ts, dict(result))
    return result


async def _load_user_whatsapp_context(
    user_id: str,
    user_email: str = "",
    user_name: str = "",
    dashboard_weather: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Load real per-user apiaries, hives, harvests, hourly datapoints, IoT hardware, and live weather."""
    q_uid = quote(user_id, safe="")
    sb_url, sb_key = _sb_creds()

    profiles: List[Dict[str, Any]] = []
    apiaries: List[Dict[str, Any]] = []
    hives: List[Dict[str, Any]] = []
    harvests: List[Dict[str, Any]] = []
    hourly_rows: List[Dict[str, Any]] = []
    daily_reports: List[Dict[str, Any]] = []
    training_rows: List[Dict[str, Any]] = []
    inspections: List[Dict[str, Any]] = []
    notes: List[Dict[str, Any]] = []
    tasks: List[Dict[str, Any]] = []
    memories: List[Dict[str, Any]] = []
    sensor_readings: List[Dict[str, Any]] = []
    ceba_sensor_readings: List[Dict[str, Any]] = []
    iot_devices: List[Dict[str, Any]] = []
    ceba_devices: List[Dict[str, Any]] = []

    if sb_url and sb_key:
        async with httpx.AsyncClient(timeout=3.5) as sb_client:
            (
                profiles,
                apiaries,
                hives,
                harvests,
                hourly_rows,
                daily_reports,
                training_rows,
                inspections,
                notes,
                tasks,
                memories,
                sensor_readings,
                ceba_sensor_readings,
                iot_devices,
                ceba_devices,
            ) = await asyncio.gather(
                _sb_get_rows(f"profiles?id=eq.{q_uid}&select=id,email,full_name&limit=1", client=sb_client),
                _sb_get_rows(f"apiaries?user_id=eq.{q_uid}&limit=20", client=sb_client),
                _sb_get_rows(f"hives?user_id=eq.{q_uid}&limit=200", client=sb_client),
                _sb_get_rows(f"harvests?user_id=eq.{q_uid}&order=harvest_date.desc&limit=15", client=sb_client),
                _sb_get_rows(f"user_hourly_hive_datapoints?user_id=eq.{q_uid}&order=observed_hour.desc&limit=24", client=sb_client),
                _sb_get_rows(f"user_daily_reports?user_id=eq.{q_uid}&order=report_date.desc&limit=5", client=sb_client),
                _sb_get_rows(f"ceba_training_datapoints?user_id=eq.{q_uid}&order=observed_hour.desc&limit=10", client=sb_client),
                _sb_get_rows(f"inspections?user_id=eq.{q_uid}&order=inspection_date.desc&limit=10", client=sb_client),
                _sb_get_rows(f"notes?user_id=eq.{q_uid}&order=created_at.desc&limit=10", client=sb_client),
                _sb_get_rows(f"tasks?user_id=eq.{q_uid}&order=due_date.asc&limit=20", client=sb_client),
                _sb_get_rows(f"ceba_memories?user_id=eq.{q_uid}&order=is_pinned.desc,updated_at.desc&limit=15", client=sb_client),
                _sb_get_rows(f"sensor_readings?user_id=eq.{q_uid}&order=recorded_at.desc&limit=25", client=sb_client),
                _sb_get_rows(f"ceba_sensor_readings?user_id=eq.{q_uid}&order=recorded_at.desc&limit=25", client=sb_client),
                _sb_get_rows(f"iot_devices?user_id=eq.{q_uid}&limit=50", client=sb_client),
                _sb_get_rows(f"ceba_sensor_devices?user_id=eq.{q_uid}&limit=50", client=sb_client),
            )

    try:
        try:
            from api._ceba_agent_tools import (
                _MEM_APIARIES_BY_USER,
                _MEM_HARVESTS,
                _MEM_HIVES_BY_USER,
                _MEM_INSPECTIONS,
                _MEM_NOTES,
                _MEM_TASKS,
            )
            from api._ceba_memory import _MEM_MEMORIES_BY_USER
        except ImportError:
            from _ceba_agent_tools import (  # type: ignore
                _MEM_APIARIES_BY_USER,
                _MEM_HARVESTS,
                _MEM_HIVES_BY_USER,
                _MEM_INSPECTIONS,
                _MEM_NOTES,
                _MEM_TASKS,
            )
            from _ceba_memory import _MEM_MEMORIES_BY_USER  # type: ignore

        if not (sb_url and sb_key):
            if not apiaries:
                apiaries = [dict(a) for a in _MEM_APIARIES_BY_USER.get(user_id, [])][:20]
            if not hives:
                hives = [dict(h) for h in _MEM_HIVES_BY_USER.get(user_id, [])][:200]
            if not harvests:
                harvests = [dict(h) for h in _MEM_HARVESTS.get(user_id, [])][:15]
            if not inspections:
                inspections = [dict(i) for i in _MEM_INSPECTIONS.get(user_id, [])][:10]
            if not notes:
                notes = [dict(n) for n in _MEM_NOTES.get(user_id, [])][:10]
            if not tasks:
                tasks = [dict(t) for t in _MEM_TASKS.get(user_id, [])][:20]
            if not memories:
                memories = [dict(m) for m in _MEM_MEMORIES_BY_USER.get(user_id, [])][:15]
    except Exception:
        pass

    prof = profiles[0] if profiles else {}
    resolved_email = (user_email or prof.get("email") or "").strip()
    resolved_name = (
        user_name
        or prof.get("full_name")
        or (resolved_email.split("@")[0] if resolved_email else "Beekeeper")
    ).strip()

    inactive_statuses = {"inactive", "dormant", "standby", "dead", "archived"}
    active_hives = sum(
        1
        for h in hives
        if str(h.get("status") or "active").strip().lower() not in inactive_statuses
    )
    total_yield = sum(_to_float(hr.get("quantity_kg") or hr.get("weight_kg")) or 0.0 for hr in harvests)

    weather_by_apiary: Dict[str, Any] = {}
    coord_apiaries: List[Tuple[Dict[str, Any], float, float]] = []
    for ap in apiaries:
        if len(coord_apiaries) >= 5:
            break
        lat = _to_float(ap.get("latitude") if ap.get("latitude") is not None else ap.get("lat"))
        lon = _to_float(ap.get("longitude") if ap.get("longitude") is not None else ap.get("lng"))
        if lat is not None and lon is not None and (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0):
            coord_apiaries.append((ap, lat, lon))

    if coord_apiaries:
        wx_results = await asyncio.gather(
            *(_fetch_open_meteo_current(lat, lon) for _, lat, lon in coord_apiaries),
            return_exceptions=True,
        )
        for (ap, _, _), wx in zip(coord_apiaries, wx_results, strict=True):
            if isinstance(wx, dict) and wx:
                ap_name = ap.get("name") or "Primary Apiary"
                weather_by_apiary[str(ap.get("id") or ap_name)] = {
                    "apiaryName": ap_name,
                    **wx,
                }

    latest_h = hourly_rows[0] if hourly_rows else {}
    latest_rep = daily_reports[0] if daily_reports else {}
    latest_p_msl = _to_float(latest_h.get("pressure_msl_hpa"))
    latest_p_surf = _to_float(latest_h.get("surface_pressure_hpa"))
    latest_p_atm = _compute_pressure_atm(latest_p_msl)
    hourly_summary: Dict[str, Any] = {
        "hourlyPointsCount": len(hourly_rows),
        "dailyReportsCount": len(daily_reports),
        "cebaTrainingQueued": len(training_rows),
        "latestObservedHour": latest_h.get("observed_hour"),
        "latestTempC": _to_float(latest_h.get("temp_c")),
        "latestFeelsLikeC": _to_float(latest_h.get("feels_like_c")),
        "latestDewpointC": _to_float(latest_h.get("dewpoint_c")),
        "latestHumidityPct": _to_float(latest_h.get("humidity_pct")),
        "latestWindKph": _to_float(latest_h.get("wind_10m_kph")),
        "latestPrecipMm": _to_float(latest_h.get("precip_mm")),
        "latestPressureMslHpa": latest_p_msl,
        "latestSurfacePressureHpa": latest_p_surf,
        "latestPressureAtm": latest_p_atm,
        "latestVpdKpa": _to_float(latest_h.get("vpd_kpa")),
        "latestUvIndex": _to_float(latest_h.get("uv_index")),
        "latestCloudPct": _to_float(latest_h.get("cloud_pct")),
        "latestSoilMoisture": _to_float(latest_h.get("soil_moisture_0_to_1")),
        "latestUsAqi": _to_float(latest_h.get("us_aqi")),
        "latestFlightVerdict": latest_h.get("flight_verdict"),
        "latestNdviForage1500m": _to_float(latest_h.get("ndvi_forage_1500m")),
        "optimalFlightHours": _to_float(latest_rep.get("optimal_flight_hours")),
        "forageDearthRisk": latest_rep.get("forage_dearth_risk"),
    }

    # Backfill missing live weather fields from fresh Dashboard-synced hourly datapoints
    if weather_by_apiary:
        first_key = next(iter(weather_by_apiary))
        first_wx = weather_by_apiary[first_key]
        if first_wx.get("pressureHpa") is None and latest_p_msl is not None:
            first_wx["pressureHpa"] = latest_p_msl
            first_wx["currentPressureHpa"] = latest_p_msl
        if first_wx.get("surfacePressureHpa") is None and latest_p_surf is not None:
            first_wx["surfacePressureHpa"] = latest_p_surf
        if first_wx.get("pressureAtm") is None and latest_p_atm is not None:
            first_wx["pressureAtm"] = latest_p_atm
        if first_wx.get("vpdKpa") is None and hourly_summary["latestVpdKpa"] is not None:
            first_wx["vpdKpa"] = hourly_summary["latestVpdKpa"]
        if first_wx.get("uvIndex") is None and hourly_summary["latestUvIndex"] is not None:
            first_wx["uvIndex"] = hourly_summary["latestUvIndex"]
    elif latest_h:
        fallback_ap_name = apiaries[0].get("name") if apiaries else "Primary Apiary"
        fallback_ap_id = str(apiaries[0].get("id") or fallback_ap_name) if apiaries else "primary"
        weather_by_apiary[fallback_ap_id] = {
            "apiaryName": fallback_ap_name,
            "outsideTemp": hourly_summary["latestTempC"],
            "feelsLikeC": hourly_summary["latestFeelsLikeC"],
            "outsideHumidity": hourly_summary["latestHumidityPct"],
            "outsideWind": hourly_summary["latestWindKph"],
            "outsidePrecipMm": hourly_summary["latestPrecipMm"],
            "pressureHpa": latest_p_msl,
            "currentPressureHpa": latest_p_msl,
            "surfacePressureHpa": latest_p_surf,
            "pressureAtm": latest_p_atm,
            "vpdKpa": hourly_summary["latestVpdKpa"],
            "uvIndex": hourly_summary["latestUvIndex"],
            "flightViability": hourly_summary["latestFlightVerdict"],
            "weatherSource": "Dashboard Hourly Sync",
        }

    # Exact 1:1 Dashboard weather overlay when authenticated Dashboard passes live gauge state
    dash_wx = _sanitize_dashboard_weather(dashboard_weather)
    if dash_wx:
        target_key = str(dash_wx.get("apiaryId") or "")
        if not target_key:
            if weather_by_apiary:
                target_key = next(iter(weather_by_apiary))
            elif apiaries:
                target_key = str(apiaries[0].get("id") or apiaries[0].get("name") or "primary")
            else:
                target_key = "primary"
        existing = weather_by_apiary.get(target_key, {})
        ap_name_default = existing.get("apiaryName") or (apiaries[0].get("name") if apiaries else "Primary Apiary")
        merged_wx = {**existing, "apiaryName": dash_wx.get("apiaryName") or ap_name_default, **dash_wx}
        if "pressureAtm" in dash_wx and "pressureHpa" not in dash_wx:
            merged_wx.pop("pressureHpa", None)
            merged_wx.pop("currentPressureHpa", None)
            merged_wx.pop("surfacePressureHpa", None)
            merged_wx.pop("pressureDelta3hHpa", None)
        elif "pressureHpa" in dash_wx and "pressureAtm" not in dash_wx:
            merged_wx["pressureAtm"] = _compute_pressure_atm(_to_float(dash_wx["pressureHpa"]))
        weather_by_apiary[target_key] = merged_wx

        if merged_wx.get("outsideTemp") is not None:
            hourly_summary["latestTempC"] = merged_wx["outsideTemp"]
        if merged_wx.get("outsideHumidity") is not None:
            hourly_summary["latestHumidityPct"] = merged_wx["outsideHumidity"]
        if merged_wx.get("outsideWind") is not None:
            hourly_summary["latestWindKph"] = merged_wx["outsideWind"]
        if merged_wx.get("outsidePrecipMm") is not None:
            hourly_summary["latestPrecipMm"] = merged_wx["outsidePrecipMm"]
        if merged_wx.get("pressureHpa") is not None:
            hourly_summary["latestPressureMslHpa"] = merged_wx["pressureHpa"]
        elif "pressureAtm" in dash_wx and "pressureHpa" not in dash_wx:
            hourly_summary["latestPressureMslHpa"] = None
        if merged_wx.get("surfacePressureHpa") is not None:
            hourly_summary["latestSurfacePressureHpa"] = merged_wx["surfacePressureHpa"]
        elif "pressureAtm" in dash_wx and "surfacePressureHpa" not in dash_wx:
            hourly_summary["latestSurfacePressureHpa"] = None
        if merged_wx.get("pressureAtm") is not None:
            hourly_summary["latestPressureAtm"] = merged_wx["pressureAtm"]
        if merged_wx.get("vpdKpa") is not None:
            hourly_summary["latestVpdKpa"] = merged_wx["vpdKpa"]
        if merged_wx.get("uvIndex") is not None:
            hourly_summary["latestUvIndex"] = merged_wx["uvIndex"]

    # Real IoT hardware & sensor readings (strictly per-user; sensors_connected=False if none)
    all_readings = [*sensor_readings, *ceba_sensor_readings]
    all_devices = [*iot_devices, *ceba_devices]
    sensors_connected = bool(all_readings or all_devices)

    latest_reading_by_hive: Dict[str, Dict[str, Any]] = {}
    latest_reading_by_device: Dict[str, Dict[str, Any]] = {}
    for r in all_readings:
        if not isinstance(r, dict):
            continue
        metrics_json = r.get("metrics_json") if isinstance(r.get("metrics_json"), dict) else {}
        raw_json = (
            r.get("raw_payload_json")
            if isinstance(r.get("raw_payload_json"), dict)
            else (r.get("raw_payload") if isinstance(r.get("raw_payload"), dict) else {})
        )
        r_merged = {**raw_json, **metrics_json, **r}
        for hk in (r.get("hive_id"), r.get("hive_name"), r.get("hive_code")):
            if hk:
                key = str(hk).strip().lower()
                if key not in latest_reading_by_hive:
                    latest_reading_by_hive[key] = r_merged
        for dk in (r.get("device_id"), r.get("device_uid"), r.get("external_device_id")):
            if dk:
                key = str(dk).strip().lower()
                if key not in latest_reading_by_device:
                    latest_reading_by_device[key] = r_merged

    synced_devices: List[Dict[str, Any]] = []
    if sensors_connected:
        seen_serials: set[str] = set()
        for dev in all_devices:
            if not isinstance(dev, dict):
                continue
            serial = str(dev.get("serial_number") or dev.get("device_uid") or dev.get("external_device_id") or dev.get("id") or "").strip()
            if not serial or serial in seen_serials:
                continue
            seen_serials.add(serial)
            r_match = (
                latest_reading_by_device.get(serial.lower())
                or latest_reading_by_device.get(str(dev.get("id") or "").strip().lower())
                or latest_reading_by_hive.get(str(dev.get("hive_id") or "").strip().lower())
                or latest_reading_by_hive.get(str(dev.get("hive_name") or "").strip().lower())
                or {}
            )
            p_raw = _to_float(
                r_match.get("pressure_hpa")
                if r_match.get("pressure_hpa") is not None
                else (r_match.get("pressure") if r_match.get("pressure") is not None else r_match.get("pressureHpa"))
            )
            synced_devices.append(
                {
                    "serial": serial,
                    "name": dev.get("name") or dev.get("device_name") or serial,
                    "hiveId": dev.get("hive_id"),
                    "hiveCode": dev.get("hive_name") or dev.get("hive_code") or r_match.get("hive_name"),
                    "syncStatus": dev.get("status") or dev.get("sync_status") or "online",
                    "batteryPct": _to_float(r_match.get("battery_pct") or r_match.get("battery_percentage") or dev.get("battery_percentage")),
                    "rssiDbm": _to_float(r_match.get("rssi_dbm") or dev.get("rssi_dbm")),
                    "broodTempC": _to_float(r_match.get("brood_temp_c") or r_match.get("temperature") or r_match.get("broodTempC")),
                    "internalHumidityPct": _to_float(r_match.get("humidity_pct") or r_match.get("humidity") or r_match.get("internalHumidityPct")),
                    "pressureHpa": p_raw,
                    "pressureAtm": _compute_pressure_atm(p_raw),
                    "hiveWeightKg": _to_float(r_match.get("weight_kg") or r_match.get("weight") or r_match.get("hiveWeightKg")),
                    "acousticHz": _to_float(r_match.get("acoustic_peak_hz") or r_match.get("acoustic_hz") or r_match.get("acousticHz")),
                    "acousticVerdict": r_match.get("acoustic_event") or r_match.get("acousticVerdict"),
                    "lastReport": r_match.get("recorded_at") or dev.get("last_seen_at"),
                }
            )
        if not synced_devices and all_readings:
            r0 = all_readings[0]
            metrics_json = r0.get("metrics_json") if isinstance(r0.get("metrics_json"), dict) else {}
            raw_json = r0.get("raw_payload_json") if isinstance(r0.get("raw_payload_json"), dict) else {}
            r_merged = {**raw_json, **metrics_json, **r0}
            p_raw = _to_float(r_merged.get("pressure_hpa") if r_merged.get("pressure_hpa") is not None else r_merged.get("pressure"))
            synced_devices.append(
                {
                    "serial": str(r0.get("device_uid") or r0.get("device_id") or "IOT-SENSOR"),
                    "name": str(r0.get("hive_name") or "Connected Hive Sensor"),
                    "hiveId": r0.get("hive_id"),
                    "hiveCode": r0.get("hive_name"),
                    "syncStatus": "online",
                    "broodTempC": _to_float(r_merged.get("brood_temp_c") or r_merged.get("temperature")),
                    "internalHumidityPct": _to_float(r_merged.get("humidity_pct") or r_merged.get("humidity")),
                    "pressureHpa": p_raw,
                    "pressureAtm": _compute_pressure_atm(p_raw),
                    "hiveWeightKg": _to_float(r_merged.get("weight_kg") or r_merged.get("weight")),
                    "acousticHz": _to_float(r_merged.get("acoustic_peak_hz") or r_merged.get("acoustic_hz")),
                    "lastReport": r0.get("recorded_at") or r0.get("created_at"),
                }
            )

    # Inject recent BeeVision & BeeSound media diagnostics from stored user messages
    recent_vision_analyses: List[Dict[str, Any]] = []
    recent_sound_analyses: List[Dict[str, Any]] = []
    try:
        recent_msgs = await _list_user_messages(user_id, limit=25)
        for m in recent_msgs:
            if not isinstance(m, dict):
                continue
            raw_analysis = m.get("media_analysis_json") or (m.get("metadata") or {}).get("media_analysis_json")
            if not isinstance(raw_analysis, dict) or not raw_analysis:
                continue
            inner = raw_analysis.get("analysis") if isinstance(raw_analysis.get("analysis"), dict) else raw_analysis
            fusion = raw_analysis.get("fusion") if isinstance(raw_analysis.get("fusion"), dict) else None
            m_type = str(m.get("media_type") or inner.get("media_type") or "").strip().lower()
            if m_type == "image" and len(recent_vision_analyses) < 5:
                recent_vision_analyses.append(
                    {
                        "created_at": m.get("created_at"),
                        "hive_id": inner.get("hive_id"),
                        "hive_name": inner.get("hive_name"),
                        "status": inner.get("status"),
                        "health_status": inner.get("health_status"),
                        "health_score": inner.get("health_score"),
                        "predicted_health_class": inner.get("predicted_health_class"),
                        "bee_count": inner.get("bee_count"),
                        "varroa_count": inner.get("varroa_count"),
                        "varroa_ile_pct": inner.get("varroa_ile_pct"),
                        "coloss_tier": inner.get("coloss_tier"),
                        "queen_cells_count": inner.get("queen_cells_count"),
                        "fusion_status": fusion.get("status") if fusion else None,
                        "summary": inner.get("whatsapp_summary"),
                    }
                )
            elif m_type in ("audio", "voice") and len(recent_sound_analyses) < 5:
                recent_sound_analyses.append(
                    {
                        "created_at": m.get("created_at"),
                        "hive_id": inner.get("hive_id"),
                        "hive_name": inner.get("hive_name"),
                        "status": inner.get("status"),
                        "audio_kind": inner.get("audio_kind"),
                        "acoustic_state": inner.get("acoustic_state"),
                        "dsp_mode": inner.get("dsp_mode"),
                        "transcript": inner.get("transcript"),
                        "biological_interpretation": inner.get("biological_interpretation"),
                        "fusion_status": fusion.get("status") if fusion else None,
                        "summary": inner.get("whatsapp_summary"),
                    }
                )
    except Exception:
        pass

    enriched_hives: List[Dict[str, Any]] = []
    for h in hives:
        h_id = str(h.get("id") or "").strip().lower()
        h_code = str(h.get("hive_code") or "").strip().lower()
        h_name = str(h.get("nickname") or h.get("name") or "").strip().lower()
        r_match = (
            (latest_reading_by_hive.get(h_id) if h_id else None)
            or (latest_reading_by_hive.get(h_code) if h_code else None)
            or (latest_reading_by_hive.get(h_name) if h_name else None)
        )
        has_iot = sensors_connected and (
            r_match is not None
            or any(str(d.get("hiveId") or "").strip().lower() == h_id for d in synced_devices if h_id)
        )
        p_val = (
            _to_float(
                (r_match or {}).get("pressure_hpa")
                if (r_match or {}).get("pressure_hpa") is not None
                else (r_match or {}).get("pressure")
            )
            if has_iot
            else None
        )
        enriched_hives.append(
            {
                **h,
                "has_sensors": has_iot,
                "latest_temp": _to_float((r_match or {}).get("brood_temp_c") or (r_match or {}).get("temperature")) if has_iot else None,
                "latest_humidity": _to_float((r_match or {}).get("humidity_pct") or (r_match or {}).get("humidity")) if has_iot else None,
                "latest_weight": _to_float((r_match or {}).get("weight_kg") or (r_match or {}).get("weight")) if has_iot else None,
                "latest_pressure": p_val,
            }
        )

    return {
        "user": {
            "id": user_id,
            "name": resolved_name,
            "email": resolved_email or None,
            "isTimothy": resolved_email.lower() == "timothynduva349@gmail.com",
            "isGuest": False,
            "totalHives": len(hives),
            "activeHives": active_hives,
            "totalYieldKg": round(total_yield, 2),
            "totalBatches": len(harvests),
        },
        "apiaries": apiaries,
        "hives": enriched_hives,
        "harvests": harvests,
        "recentInspections": inspections[:5],
        "recentNotes": notes[:5],
        "recentVisionAnalyses": recent_vision_analyses,
        "recentSoundAnalyses": recent_sound_analyses,
        "pendingTasks": [
            t
            for t in tasks
            if not t.get("is_completed") and str(t.get("status") or "").lower() != "completed"
        ][:8],
        "tasks": tasks[:20],
        "memories": memories[:12],
        "weatherByApiary": weather_by_apiary,
        "syncedDevices": synced_devices,
        "hourlySummary": hourly_summary,
        "userHourlyDataPoints": hourly_rows[:24],
        "userDailyReports": daily_reports[:5],
        "sensors_connected": sensors_connected,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def _build_user_daily_briefing_text(
    ctx: Dict[str, Any],
    language: str = "en",
    category: str = "daily_briefing",
) -> str:
    """Build concise EN/SW WhatsApp briefing grounded strictly in real BeeYield Dashboard context."""
    lang = "sw" if (language or "en").strip().lower().startswith("sw") else "en"
    user = ctx.get("user") or {}
    name = user.get("name") or ("Mfugaji" if lang == "sw" else "Beekeeper")
    apiaries = ctx.get("apiaries") or []
    total_hives = int(user.get("totalHives") or len(ctx.get("hives") or []))
    active_hives = int(user.get("activeHives") or 0)
    total_yield = float(user.get("totalYieldKg") or 0.0)
    wx_map = ctx.get("weatherByApiary") or {}
    wx = next(iter(wx_map.values()), {}) if isinstance(wx_map, dict) and wx_map else {}
    hourly = ctx.get("hourlySummary") or {}
    synced_devices = ctx.get("syncedDevices") or []
    sensors_connected = bool(ctx.get("sensors_connected")) and bool(synced_devices)

    temp = wx.get("outsideTemp") if wx.get("outsideTemp") is not None else hourly.get("latestTempC")
    hum = wx.get("outsideHumidity") if wx.get("outsideHumidity") is not None else hourly.get("latestHumidityPct")
    wind = wx.get("outsideWind") if wx.get("outsideWind") is not None else hourly.get("latestWindKph")
    pressure_hpa = _to_float(wx.get("pressureHpa") if wx.get("pressureHpa") is not None else hourly.get("latestPressureMslHpa"))
    surface_hpa = _to_float(wx.get("surfacePressureHpa") if wx.get("surfacePressureHpa") is not None else hourly.get("latestSurfacePressureHpa"))
    pressure_atm = _compute_pressure_atm(
        pressure_hpa,
        _to_float(wx.get("pressureAtm") if wx.get("pressureAtm") is not None else hourly.get("latestPressureAtm")),
    )
    pressure_trend = wx.get("pressureTrend")
    vpd_kpa = _to_float(wx.get("vpdKpa") if wx.get("vpdKpa") is not None else hourly.get("latestVpdKpa"))
    pressure_str = _format_pressure_display(pressure_atm, pressure_hpa, surface_hpa, pressure_trend)

    viability = wx.get("flightViability") or hourly.get("latestFlightVerdict") or "N/A"
    opt_hours = hourly.get("optimalFlightHours")
    ndvi = hourly.get("latestNdviForage1500m")
    pts_cnt = int(hourly.get("hourlyPointsCount") or 0)

    wx_str = (
        f"{temp}°C, {hum if hum is not None else 'N/A'}% RH, {wind if wind is not None else 'N/A'} km/h"
        if temp is not None
        else ("Haijapakuliwa (ongeza GPS ya kiota)" if lang == "sw" else "Not reported (add apiary GPS)")
    )

    if sensors_connected:
        d0 = synced_devices[0]
        sensor_bits: List[str] = []
        if d0.get("broodTempC") is not None:
            sensor_bits.append(f"Brood {d0['broodTempC']}°C")
        if d0.get("internalHumidityPct") is not None:
            sensor_bits.append(f"RH {d0['internalHumidityPct']}%")
        if d0.get("hiveWeightKg") is not None:
            sensor_bits.append(f"Weight {d0['hiveWeightKg']} kg")
        dev_p_str = _format_pressure_display(d0.get("pressureAtm"), d0.get("pressureHpa"))
        if dev_p_str:
            sensor_bits.append(f"Pressure {dev_p_str}")
        if d0.get("acousticHz") is not None:
            sensor_bits.append(f"Acoustic {d0['acousticHz']} Hz")
        sensor_detail = ", ".join(sensor_bits) if sensor_bits else f"{len(synced_devices)} device(s) online"
        iot_line_sw = f"- **Sensor za IoT ({len(synced_devices)})**: {sensor_detail} (sensors_connected: true)."
        iot_line_en = f"- **IoT Hardware Sensors ({len(synced_devices)})**: {sensor_detail} (sensors_connected: true)."
    else:
        iot_line_sw = "- **Sensor za IoT**: Hakuna vihisi vilivyounganishwa bado (sensors_connected: false — hali ya hewa na setilaiti zinafanya kazi)."
        iot_line_en = "- **IoT Hardware Sensors**: Not connected (sensors_connected: false — weather & satellite active)."

    if lang == "sw":
        title_map = {
            "daily_briefing": f"### 🐝 Ripoti ya Asubuhi ya BeeYield — {name}",
            "weather_alert": f"### 🌦️ Tahadhari ya Hali ya Hewa — {name}",
            "hive_alert": f"### 🪴 Hali ya Mizinga — {name}",
            "hourly_report": f"### ⏱️ Muhtasari wa Saa wa CEBA — {name}",
        }
        header = title_map.get(category, title_map["daily_briefing"])
        lines = [
            header,
            f"- **Viota (Apiaries)**: {len(apiaries)} | **Mizinga**: {total_hives} ({active_hives} hai)",
            f"- **Mavuno yote**: {total_yield:.1f} kg",
            f"- **Hali ya Hewa**: {wx_str} | **Kuruka kwa Nyuki**: {str(viability).upper()}",
        ]
        if pressure_str or vpd_kpa is not None:
            p_line = f"- **Shinikizo la Hewa (Pressure)**: {pressure_str or 'N/A'}"
            if vpd_kpa is not None:
                p_line += f" | **VPD**: {vpd_kpa} kPa"
            lines.append(p_line)
        lines.extend(
            [
                f"- **Data ya Saa (CEBA)**: nukta {pts_cnt}"
                + (f" | saa bora: {opt_hours}h" if opt_hours is not None else "")
                + (f" | NDVI: {ndvi}" if ndvi is not None else ""),
                iot_line_sw,
                "",
                "Jibu kwa swali lolote la ufugaji nyuki, `MUHTASARI`/`BRIEF`, `MSAADA`/`HELP`, tuma picha au sauti ya mzinga, au `ACHA`/`STOP` kusitisha.",
            ]
        )
        return "\n".join(lines)

    title_map_en = {
        "daily_briefing": f"### 🐝 BeeYield Daily Briefing — {name}",
        "weather_alert": f"### 🌦️ BeeYield Weather & Flight Alert — {name}",
        "hive_alert": f"### 🪴 BeeYield Hive Status — {name}",
        "hourly_report": f"### ⏱️ BeeYield Hourly Telemetry Summary — {name}",
    }
    header = title_map_en.get(category, title_map_en["daily_briefing"])
    lines = [
        header,
        f"- **Apiaries**: {len(apiaries)} | **Hives**: {total_hives} ({active_hives} active)",
        f"- **Recorded Yield**: {total_yield:.1f} kg",
        f"- **Outside Weather**: {wx_str} | **Flight**: {str(viability).upper()}",
    ]
    if pressure_str or vpd_kpa is not None:
        p_line = f"- **Pressure**: {pressure_str or 'N/A'}"
        if vpd_kpa is not None:
            p_line += f" | **VPD**: {vpd_kpa} kPa"
        lines.append(p_line)
    lines.extend(
        [
            f"- **Hourly Datapoints**: {pts_cnt}"
            + (f" | Optimal flight: {opt_hours}h" if opt_hours is not None else "")
            + (f" | NDVI 1.5km: {ndvi}" if ndvi is not None else ""),
            iot_line_en,
            "",
            "Reply with any beekeeping question, `BRIEF`, `HELP`, send a hive photo or voice note, or `STOP` to unsubscribe.",
        ]
    )
    return "\n".join(lines)


def _detect_language(text: str) -> str:
    """Detect Kenyan Kiswahili ('sw') vs English ('en') from inbound WhatsApp text or caption."""
    lower = (text or "").strip().lower()
    if not lower:
        return "en"
    if any(phrase in lower for phrase in _SWAHILI_PHRASES):
        return "sw"
    tokens = set(_WORD_TOKEN_RE.findall(lower))
    if tokens & _SWAHILI_SINGLE_WORDS:
        return "sw"
    return "en"


def _resolve_lang(preferred: str, text: str) -> str:
    pref = (preferred or "auto").strip().lower()
    if pref in ("en", "sw", "sheng"):
        return pref
    if _media_pipe is not None and hasattr(_media_pipe, "detect_whatsapp_language"):
        detected = _media_pipe.detect_whatsapp_language(text, preferred_language="auto")
        if detected == "sheng":
            return "sheng"
    return _detect_language(text)


def _build_whatsapp_help_text(language: str = "en") -> str:
    """Build bilingual (EN / SW) CEBA AI WhatsApp Poke.com command & media-scan help menu."""
    if (language or "en").strip().lower().startswith("sw"):
        return "\n".join(
            [
                "🐝 *MSAADA wa CEBA AI WhatsApp (BeeYield)*",
                "",
                "*Amri za Haraka:*",
                "• *HALI* (STATUS) — Hali ya mizinga na hali ya hewa ya sasa",
                "• *MUHTASARI* (BRIEF) — Ripoti ya kila siku ya kiota chako",
                "• *MSAADA* (HELP) — Orodha hii ya amri na mwongozo",
                "• *KUMBUSHA <ujumbe>* — Weka kikumbusho au otomatiki (mf. _KUMBUSHA kukagua mzinga kesho_)",
                "• *KUMBUKA <ukweli>* — Hifadhi kumbukumbu ya shamba (mf. _KUMBUKA nina mizinga 12 Kibwezi_)",
                "• *LUGHA SW* / *LUGHA EN* — Badilisha lugha kuwa Kiswahili au Kiingereza",
                "• *ACHA* (STOP) / *ANZA* (START) — Sitisha au washa tena arifa",
                "• *1* (Kweli) / *2* (Sio Kweli) — Thibitisha tahadhari za mzinga",
                "",
                "*Uchunguzi wa Picha na Sauti (AI):*",
                "• 📸 *Tuma Picha* ya fremu, mzinga, au nyuki — CEBA AI itachunguza kupe (Varroa), majira ya malkia, na afya ya kizazi.",
                "• 🎙️ *Tuma Sauti / Voice Note* ya mzinga — CEBA AI itasikiliza sauti ya nyuki kutambua ukosefu wa malkia au dalili za kuhama (swarming).",
                "",
                "Au uliza swali lolote la ufugaji nyuki kwa Kiswahili au Kiingereza!",
            ]
        )
    return "\n".join(
        [
            "🐝 *CEBA AI WhatsApp Help (BeeYield)*",
            "",
            "*Quick Commands:*",
            "• *STATUS* (HALI) — Current hive & apiary weather status",
            "• *BRIEF* (MUHTASARI) — Today's daily apiary briefing",
            "• *HELP* (MSAADA) — Show this command & scanning guide",
            "• *REMIND <task or rule>* (KUMBUSHA) — Set a reminder or automation",
            "• *REMEMBER <fact>* (KUMBUKA) — Save a persistent apiary memory",
            "• *LUGHA SW* / *LUGHA EN* — Switch language to Kiswahili or English",
            "• *STOP* (ACHA) / *START* (ANZA) — Unsubscribe or re-enable alerts",
            "• *1* (Yes/Kweli) / *2* (No/Sio Kweli) — Confirm hive alert ground truth",
            "",
            "*AI Photo & Voice Note Scanning:*",
            "• 📸 *Send a Photo* of a comb frame, brood, or hive — CEBA AI scans for Varroa mites, brood health, and pests.",
            "• 🎙️ *Send a Voice Note / Audio* of your hive — CEBA AI analyzes colony acoustics for queenlessness and swarming cues.",
            "",
            "Or just ask any beekeeping question in English or Kiswahili!",
        ]
    )


def _is_allowed_whatsapp_media_url(url: str, *, meta_only: bool = False) -> bool:
    """Strict SSRF allowlist for Meta (& optionally Twilio) WhatsApp media URLs."""
    raw = (url or "").strip()
    if not raw or any(ch in raw for ch in ("\r", "\n", "\x00")):
        return False
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    if parsed.scheme.lower() != "https":
        return False
    if parsed.username is not None or parsed.password is not None or "@" in (parsed.netloc or ""):
        return False
    try:
        port = parsed.port
    except ValueError:
        return False
    if port is not None and port != 443:
        return False
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    if host in _ALLOWED_META_MEDIA_EXACT_HOSTS:
        return True
    if (
        host.endswith(".fbsbx.com")
        and len(host) > len(".fbsbx.com")
        and all(lbl and all(c.isalnum() or c == "-" for c in lbl) for lbl in host.split("."))
    ):
        return True
    if not meta_only and host in _ALLOWED_MEDIA_EXACT_HOSTS:
        return True
    return False


def _is_allowed_meta_media_url(url: str) -> bool:
    """Strict SSRF allowlist restricted to Meta WhatsApp Cloud API hosts only."""
    return _is_allowed_whatsapp_media_url(url, meta_only=True)


def _guess_media_filename(mime_type: str, media_type: str) -> str:
    clean = (mime_type or "").split(";")[0].strip().lower()
    ext_map = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/heic": ".heic",
        "audio/ogg": ".ogg",
        "audio/opus": ".opus",
        "audio/mpeg": ".mp3",
        "audio/mp3": ".mp3",
        "audio/mp4": ".m4a",
        "audio/m4a": ".m4a",
        "audio/aac": ".aac",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/amr": ".amr",
        "audio/webm": ".webm",
        "application/pdf": ".pdf",
        "text/plain": ".txt",
        "text/csv": ".csv",
        "text/markdown": ".md",
        "application/json": ".json",
        "application/msword": ".doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
        "application/vnd.ms-excel": ".xls",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    }
    if clean in ext_map:
        if clean.startswith("image/"):
            prefix = "whatsapp_photo"
        elif clean.startswith("audio/"):
            prefix = "whatsapp_voice"
        else:
            prefix = "whatsapp_doc"
        return f"{prefix}{ext_map[clean]}"
    if media_type == "image":
        return "whatsapp_photo.jpg"
    if media_type in ("audio", "voice"):
        return "whatsapp_voice.ogg"
    if media_type == "document":
        return "whatsapp_doc.pdf"
    return "whatsapp_media.bin"


async def _download_whatsapp_media(
    *,
    provider: str,
    media_id: Optional[str] = None,
    media_url: Optional[str] = None,
    mime_type: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Tuple[bytes, str, str]:
    """
    Securely download inbound WhatsApp media (Meta Cloud API or Twilio) with:
      - Strict HTTPS-only SSRF host allowlist (graph.facebook.com, lookaside.fbsbx.com,
        *.fbsbx.com, api.twilio.com, media.twiliocdn.com)
      - Manual redirect validation (max 3 hops)
      - Max payload size enforcement (12 MB)
      - Provider-scoped Meta Bearer / Twilio Basic auth
    """
    prov = (provider or "").strip().lower()
    target_url = (media_url or "").strip()
    allow_fn = _is_allowed_meta_media_url if prov == "meta_cloud" else _is_allowed_whatsapp_media_url
    if target_url and not allow_fn(target_url):
        raise ValueError(f"Disallowed WhatsApp media URL host: {target_url}")

    meta_token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    meta_api_ver = (os.environ.get("WHATSAPP_API_VERSION") or "v27.0").strip() or "v27.0"
    tw_sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
    tw_token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=20.0)
    resolved_mime = (mime_type or "").split(";")[0].strip().lower()

    try:
        if prov == "meta_cloud" and not target_url:
            mid = (media_id or "").strip()
            if not mid or not re.fullmatch(r"[A-Za-z0-9_.\-]{1,128}", mid):
                raise ValueError("Invalid Meta media_id")
            if not meta_token:
                raise RuntimeError("WHATSAPP_ACCESS_TOKEN not configured for Meta media download")
            lookup_url = f"https://graph.facebook.com/{meta_api_ver}/{mid}"
            if not _is_allowed_meta_media_url(lookup_url):
                raise ValueError("Disallowed Meta lookup URL")
            meta_resp = await http_client.get(
                lookup_url,
                headers={"Authorization": f"Bearer {meta_token}"},
                follow_redirects=False,
            )
            if meta_resp.status_code in (301, 302, 303, 307, 308):
                raise ValueError("Disallowed redirect during Meta media lookup")
            if meta_resp.status_code >= 400:
                raise RuntimeError(f"Meta media lookup failed with HTTP {meta_resp.status_code}")
            meta_json = meta_resp.json() if meta_resp.content else {}
            target_url = str((meta_json or {}).get("url") or "").strip()
            if not resolved_mime and isinstance(meta_json, dict) and meta_json.get("mime_type"):
                resolved_mime = str(meta_json["mime_type"]).split(";")[0].strip().lower()
            if not _is_allowed_meta_media_url(target_url):
                raise ValueError("Disallowed Meta media download URL")

        if not target_url:
            raise ValueError("Missing WhatsApp media URL")

        current_url = target_url
        resp: Optional[httpx.Response] = None
        max_redirects = 3
        for hop in range(max_redirects + 1):
            if not allow_fn(current_url):
                raise ValueError(f"Blocked disallowed media redirect URL: {current_url}")
            host = (urlparse(current_url).hostname or "").strip().lower().rstrip(".")
            headers: Dict[str, str] = {}
            auth: Optional[Tuple[str, str]] = None
            if prov == "meta_cloud" and meta_token and _is_allowed_meta_media_url(current_url):
                headers["Authorization"] = f"Bearer {meta_token}"
            elif prov == "twilio" and host == "api.twilio.com" and tw_sid and tw_token:
                auth = (tw_sid, tw_token)

            resp = await http_client.get(
                current_url,
                headers=headers,
                auth=auth,
                follow_redirects=False,
            )
            if resp.status_code in (301, 302, 303, 307, 308):
                if hop >= max_redirects:
                    raise ValueError("Too many WhatsApp media redirects")
                loc = (resp.headers.get("location") or "").strip()
                next_url = urljoin(current_url, loc) if loc else ""
                if not next_url or not allow_fn(next_url):
                    raise ValueError("Blocked redirect to disallowed media host")
                current_url = next_url
                continue
            break

        if resp is None or resp.status_code >= 400:
            code = resp.status_code if resp is not None else 0
            raise RuntimeError(f"WhatsApp media download failed with HTTP {code}")

        content_length_hdr = (resp.headers.get("content-length") or "").strip()
        if content_length_hdr.isdigit() and int(content_length_hdr) > _MAX_WHATSAPP_MEDIA_BYTES:
            raise ValueError("WhatsApp media exceeds 12 MB limit")

        data = resp.content
        if not data:
            raise ValueError("Downloaded WhatsApp media is empty")
        if len(data) > _MAX_WHATSAPP_MEDIA_BYTES:
            raise ValueError("WhatsApp media exceeds 12 MB limit")

        hdr_ct = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
        if hdr_ct and hdr_ct != "application/octet-stream":
            resolved_mime = hdr_ct
        if not resolved_mime:
            resolved_mime = "application/octet-stream"

        media_kind = "image" if resolved_mime.startswith("image/") else ("audio" if resolved_mime.startswith("audio/") else "media")
        filename = _guess_media_filename(resolved_mime, media_kind)
        return data, resolved_mime, filename
    finally:
        if owns_client:
            await http_client.aclose()


def _hd_resend_guide_text(lang: str) -> str:
    """Concise EN/SW/Sheng instructions for sending a WhatsApp HD comb photo."""
    if lang == "sw":
        return (
            "📸 *Jinsi ya Kutuma Picha ya HD (Hatua 3)*\n"
            "1. Shika simu *~30 cm* sawa na fremu ya sega (gusa skrini kulenga).\n"
            "2. Piga kwenye *kivuli* — zima tochi na epuka jua la moja kwa moja.\n"
            "3. Kabla ya kutuma WhatsApp, gusa aikoni ya *HD* juu ya picha kisha tuma.\n"
            "4. Njia mbadala (bila kubana): tuma kama *Document → Gallery*.\n"
            "_Hii huwezesha ukaguzi sahihi wa Varroa, mayai, na lava._"
        )
    if lang == "sheng":
        return (
            "📸 *How Kutuma Picha ya HD (3 Steps)*\n"
            "1. Hold simu *~30 cm* from comb frame na u-tap kufocus.\n"
            "2. Piga kwa *shade* — zima flash na avoid jua direct.\n"
            "3. Before kutuma kwa WhatsApp, tap icon ya *HD* hapo juu then send.\n"
            "4. Backup (lossless): tuma kama *Document → Gallery* ndio WhatsApp isi-compress.\n"
            "_Hiyo inatusaidia kuona Varroa, mayai, na larvae poa._"
        )
    return (
        "📸 *How to Send an HD Comb Photo (3 Steps)*\n"
        "1. Hold your phone *~30 cm* parallel to the comb frame and tap to focus.\n"
        "2. Shoot in even *shade* — turn off flash and avoid direct noon glare.\n"
        "3. Before sending on WhatsApp, tap the *HD* icon at the top, then send.\n"
        "4. Lossless fallback: send via *Document → Gallery* to skip WhatsApp compression.\n"
        "_HD resolution unlocks reliable Varroa mite, egg, and larva checks._"
    )


async def _analyze_whatsapp_media(
    *,
    media: Dict[str, Any],
    provider: str,
    lang: str,
    caption: str = "",
    user_id: Optional[str] = None,
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    ctx: Optional[Dict[str, Any]] = None,
) -> Tuple[str, str, str, Dict[str, Any]]:
    """
    Download and route inbound WhatsApp image/* or audio/* media through the
    Dashboard-parity multimodal pipeline (`api._whatsapp_media_pipeline`), fuse
    cross-modal diagnostics, and auto-escalate critical findings to an agronomist.
    Returns: (reply_text, outbound_category, ceba_provider, metadata).
    """
    raw_media_type = str(media.get("media_type") or "").strip().lower()
    raw_mime = str(media.get("mime_type") or "").split(";")[0].strip().lower()
    explicit_filename = str(media.get("filename") or "").strip() or None
    if (not raw_mime or raw_mime == "application/octet-stream") and explicit_filename and _media_pipe is not None:
        raw_mime = _media_pipe.infer_mime_from_filename(explicit_filename) or raw_mime
    if raw_media_type == "voice":
        raw_media_type = "audio"
    if raw_mime.startswith("image/"):
        raw_media_type = "image"
    elif not raw_media_type:
        if raw_mime.startswith("audio/"):
            raw_media_type = "audio"
        elif _media_pipe is not None and _media_pipe.is_document_mime(raw_mime):
            raw_media_type = "document"

    media_bytes: Optional[bytes] = None
    resolved_mime = raw_mime
    filename = explicit_filename or _guess_media_filename(raw_mime, raw_media_type)
    dl_error: Optional[str] = None

    if isinstance(media.get("media_bytes"), (bytes, bytearray)):
        media_bytes = bytes(media["media_bytes"])
        resolved_mime = raw_mime or (
            "image/jpeg"
            if raw_media_type == "image"
            else ("application/pdf" if raw_media_type == "document" else "audio/ogg")
        )
        filename = explicit_filename or _guess_media_filename(resolved_mime, raw_media_type)
    else:
        try:
            media_bytes, resolved_mime, dl_filename = await _download_whatsapp_media(
                provider=provider,
                media_id=media.get("media_id"),
                media_url=media.get("media_url"),
                mime_type=raw_mime or None,
            )
            filename = explicit_filename or dl_filename
        except ValueError as exc:
            logger.warning("WhatsApp media rejected (%s): %s", provider, exc)
            err_reply = (
                "⚠️ Faili uliyotuma haikukubaliwa (ukubwa usizidi 12 MB au chanzo hakiruhusiwi). Tafadhali jaribu tena."
                if lang == "sw"
                else "⚠️ The attached media could not be accepted (must be <= 12 MB from an official WhatsApp media host). Please try again."
            )
            return err_reply, "ceba_chat", "whatsapp_media_guard", {
                "media_scan": False,
                "media_type": raw_media_type or "unknown",
                "error": str(exc),
            }
        except Exception as exc:
            logger.warning("WhatsApp media download failed (%s): %s", provider, exc)
            dl_error = str(exc)

    if (not resolved_mime or resolved_mime == "application/octet-stream") and filename and _media_pipe is not None:
        resolved_mime = _media_pipe.infer_mime_from_filename(filename) or resolved_mime

    if not media_bytes:
        logger.warning("WhatsApp media download returned empty (%s): %s", provider, dl_error)
        is_audio_req = raw_media_type == "audio" or resolved_mime.startswith("audio/")
        if is_audio_req:
            err_reply = (
                "🎙️ Nimepokea ujumbe wako wa sauti. Kwa hatua za haraka za mizinga (ukaguzi, mavuno, kazi), tafadhali tuma maandishi mafupi au tuma sauti tena baada ya muda mfupi."
                if lang == "sw"
                else "🎙️ Voice note received. For deterministic hive actions (inspections, harvests, tasks), please send a short text message or resend the audio clip shortly."
            )
        else:
            err_reply = (
                "⚠️ Imeshindwa kupakua picha yako kutoka WhatsApp. Tafadhali tuma tena baada ya muda mfupi."
                if lang == "sw"
                else "⚠️ Could not download your WhatsApp photo right now. Please try sending it again."
            )
        return err_reply, "ceba_chat", "whatsapp_media_error", {
            "media_scan": False,
            "media_type": raw_media_type or "unknown",
            "error": dl_error or "media_download_failed",
        }

    is_image = resolved_mime.startswith("image/") or (
        raw_media_type == "image" and not resolved_mime.startswith(("audio/", "application/"))
    )
    is_audio = (not is_image) and (raw_media_type == "audio" or resolved_mime.startswith("audio/"))
    is_document = (not is_image and not is_audio) and (
        raw_media_type == "document"
        or (_media_pipe is not None and _media_pipe.is_document_mime(resolved_mime))
    )
    fusion_hive_id = str(hive_id or hive_name or "default_hive")
    fusion_user_id = str(user_id or "guest")

    async def _maybe_auto_escalate(
        *,
        m_type: str,
        analysis_dict: Dict[str, Any],
        fusion_dict: Optional[Dict[str, Any]],
    ) -> Tuple[bool, Optional[str]]:
        should_esc = bool(analysis_dict.get("should_escalate")) or (
            isinstance(fusion_dict, dict) and str(fusion_dict.get("severity") or "").lower() == "critical"
        )
        if not should_esc or not user_id:
            return False, None
        try:
            try:
                from api._ceba_agent_tools import execute_agent_tool
            except ImportError:
                from _ceba_agent_tools import execute_agent_tool  # type: ignore
            esc_reason = str(
                analysis_dict.get("escalation_reason")
                or (fusion_dict.get("recommended_action") if isinstance(fusion_dict, dict) else None)
                or analysis_dict.get("biological_interpretation")
                or analysis_dict.get("whatsapp_summary")
                or f"Critical WhatsApp {m_type} diagnostic finding"
            ).strip()[:1000]
            esc_sev = str(
                (fusion_dict.get("severity") if isinstance(fusion_dict, dict) and fusion_dict.get("severity") == "critical" else None)
                or analysis_dict.get("severity")
                or "high"
            ).strip().lower()
            esc_res = await execute_agent_tool(
                user_id,
                "escalate_to_agronomist",
                {
                    "hive_id": hive_id,
                    "hive_name": hive_name,
                    "reason": esc_reason,
                    "severity": esc_sev,
                    "ai_summary": str(analysis_dict.get("whatsapp_summary") or esc_reason),
                    "media_type": m_type,
                    "media_url": media.get("media_url"),
                    "media_analysis_json": {"analysis": analysis_dict, "fusion": fusion_dict},
                },
                channel="whatsapp",
                ctx=ctx,
                lang=lang,
            )
            if esc_res.get("ok") and isinstance(esc_res.get("result"), dict):
                return True, str(esc_res["result"].get("id") or "") or None
        except Exception as exc:
            logger.warning("WhatsApp media auto-escalation failed: %s", exc)
        return False, None

    if is_image:
        use_legacy_image = analyze_image_bytes is not None and analyze_image_bytes is not _ORIG_ANALYZE_IMAGE_BYTES
        if _media_pipe is not None and not use_legacy_image:
            try:
                analysis = await _media_pipe.analyze_whatsapp_hive_image(
                    media_bytes,
                    mime_type=resolved_mime or "image/jpeg",
                    hive_id=hive_id,
                    hive_name=hive_name,
                    caption=caption,
                    preferred_language=lang,
                )
                fusion = _media_pipe.fuse_whatsapp_hive_diagnostics(
                    user_id=fusion_user_id,
                    hive_id=fusion_hive_id,
                    vision_diag=analysis,
                )
                # Auto-record Varroa episodic memory for 14-day follow-up nudge
                if user_id:
                    try:
                        varroa_count = float(analysis.get("varroa_mites_per_100") or analysis.get("mites_per_100_bees") or 0.0)
                    except (TypeError, ValueError):
                        varroa_count = 0.0
                    lbl_low = str(analysis.get("label") or analysis.get("predicted_class") or "").lower()
                    sev_low = str(analysis.get("severity") or "").lower()
                    if varroa_count >= 3.0 or ("varroa" in lbl_low and sev_low in ("medium", "high", "critical")):
                        try:
                            try:
                                from api._ceba_watchdog import record_hive_episode
                            except ImportError:
                                from _ceba_watchdog import record_hive_episode  # type: ignore
                            await record_hive_episode(
                                user_id,
                                {
                                    "hive_id": hive_id,
                                    "hive_name": hive_name or fusion_hive_id,
                                    "episode_type": "varroa_elevated",
                                    "severity": sev_low if sev_low in ("low", "medium", "high", "critical") else "high",
                                    "summary": str(analysis.get("whatsapp_summary") or "FrameSense flagged elevated Varroa."),
                                    "metrics_json": {"varroa_mites_per_100": varroa_count, "source": "framesense_whatsapp"},
                                    "source": "framesense_whatsapp",
                                },
                            )
                        except Exception as ep_exc:
                            logger.warning("Failed to record Varroa episode: %s", ep_exc)
                overlay_image_bytes = analysis.pop("overlay_image_bytes", None)
                overlay_mime_type = analysis.get("overlay_mime_type")
                overlay_caption = analysis.get("overlay_caption")
                resolution_mode = analysis.get("resolution_mode")
                varroa_egg_confidence = analysis.get("varroa_egg_confidence")

                escalated, escalation_id = await _maybe_auto_escalate(
                    m_type="image",
                    analysis_dict=analysis,
                    fusion_dict=fusion,
                )
                summary_parts = [str(analysis.get("whatsapp_summary") or "").strip()]
                if isinstance(fusion, dict) and (
                    fusion.get("corroborated") or fusion.get("status") not in ("HEALTHY", "WATCH_LIST")
                ):
                    summary_parts.append(str(fusion.get("whatsapp_summary") or "").strip())
                if escalated and escalation_id:
                    short_esc = escalation_id[:8]
                    summary_parts.append(
                        f"🚨 *Imetumwa kwa Mtaalamu wa BeeYield* (#{short_esc})."
                        if lang == "sw"
                        else f"🚨 *Auto-escalated to BeeYield Field Agronomist* (#{short_esc})."
                    )
                combined_summary = "\n\n".join(p for p in summary_parts if p) or "📸 *Hive Photo Scan Complete*."
                chunks = format_for_whatsapp(combined_summary)
                formatted = "\n\n".join(chunks) if chunks else combined_summary
                dynamic_analysis_btns = (
                    analysis.get("quick_reply_buttons")
                    if isinstance(analysis, dict)
                    else None
                )
                bee_count_val = analysis.get("bee_count")
                total_bees_val = (
                    analysis.get("total_bees")
                    if analysis.get("total_bees") is not None
                    else bee_count_val
                )
                meta_out: Dict[str, Any] = {
                    "media_scan": True,
                    "media_type": "image",
                    "mime_type": resolved_mime,
                    "filename": filename,
                    "caption": caption or None,
                    "bee_count": bee_count_val,
                    "total_bees": total_bees_val,
                    "analysis": analysis,
                    "fusion": fusion,
                    "media_analysis_json": {"analysis": analysis, "fusion": fusion},
                    "quick_reply_buttons": (
                        list(dynamic_analysis_btns)
                        if isinstance(dynamic_analysis_btns, list) and dynamic_analysis_btns
                        else list(_IMAGE_DIAGNOSTIC_BUTTONS)
                    ),
                    "escalated": escalated,
                    "escalation_id": escalation_id,
                    "overlay_mime_type": overlay_mime_type,
                    "overlay_caption": overlay_caption,
                    "resolution_mode": resolution_mode,
                    "varroa_egg_confidence": varroa_egg_confidence,
                }
                if analysis.get("ml_api_reason"):
                    meta_out["ml_api_reason"] = analysis.get("ml_api_reason")
                if overlay_image_bytes is not None:
                    meta_out["overlay_image_bytes"] = overlay_image_bytes
                return formatted, "hive_alert", f"beevision:{analysis.get('pipeline', 'edge')}", meta_out
            except Exception as exc:
                logger.warning("WhatsApp multimodal image pipeline failed: %s", exc)

        # Fallback to legacy image_edge if media pipeline unavailable
        analyzer = analyze_image_bytes
        if analyzer is None:
            unavail = (
                "📸 Picha imepokelewa, lakini huduma ya uchunguzi wa picha haipatikani kwa sasa."
                if lang == "sw"
                else "📸 Photo received, but the hive image analyzer is temporarily unavailable."
            )
            return unavail, "ceba_chat", "image_edge_unavailable", {
                "media_scan": False,
                "media_type": "image",
                "mime_type": resolved_mime,
                "filename": filename,
            }
        try:
            res = analyzer(
                media_bytes,
                filename=filename,
                content_type=resolved_mime,
                locale=lang,
                caption=caption,
            )
            if inspect.isawaitable(res):
                res = await res
        except Exception as exc:
            logger.warning("WhatsApp image analysis failed: %s", exc)
            fail_msg = (
                "⚠️ Imeshindwa kuchanganua picha ya mzinga. Hakikisha picha iko wazi na ujaribu tena."
                if lang == "sw"
                else "⚠️ Could not analyze the hive photo. Please send a clear photo of the frame or hive and try again."
            )
            return fail_msg, "ceba_chat", "image_edge_error", {
                "media_scan": False,
                "media_type": "image",
                "mime_type": resolved_mime,
                "filename": filename,
                "error": "image_analysis_failed",
            }
        summary = ""
        if isinstance(res, dict):
            summary = str(
                (res.get("whatsapp_summary_sw") or res.get("whatsapp_summary_en"))
                if lang == "sw"
                else (res.get("whatsapp_summary_en") or res.get("whatsapp_summary_sw"))
                or ""
            ).strip()
        if not summary:
            summary = (
                "📸 *Uchunguzi wa Picha ya Mzinga Umekamilika* — Hakuna hatari kubwa iliyoripotiwa."
                if lang == "sw"
                else "📸 *Hive Photo Scan Complete* — No major anomalies reported."
            )
        chunks = format_for_whatsapp(summary)
        formatted = "\n\n".join(chunks) if chunks else summary
        return formatted, "hive_alert", "image_edge", {
            "media_scan": True,
            "media_type": "image",
            "mime_type": resolved_mime,
            "filename": filename,
            "caption": caption or None,
            "quick_reply_buttons": list(_IMAGE_DIAGNOSTIC_BUTTONS),
        }

    if is_audio:
        use_legacy_audio = analyze_audio_bytes is not None and analyze_audio_bytes is not _ORIG_ANALYZE_AUDIO_BYTES
        if _media_pipe is not None and not use_legacy_audio:
            try:
                analysis = await _media_pipe.analyze_whatsapp_audio(
                    media_bytes,
                    mime_type=resolved_mime or "audio/ogg",
                    hive_id=hive_id,
                    hive_name=hive_name,
                    preferred_language=lang,
                )
                audio_kind = str(analysis.get("audio_kind") or "hive_audio").strip().lower()
                transcript = analysis.get("transcript")
                fusion: Optional[Dict[str, Any]] = None
                sound_obs = analysis.get("sound_observation")
                if audio_kind in ("hive_audio", "mixed") and isinstance(sound_obs, dict) and sound_obs.get("available"):
                    fusion = _media_pipe.fuse_whatsapp_hive_diagnostics(
                        user_id=fusion_user_id,
                        hive_id=fusion_hive_id,
                        sound_diag=analysis,
                    )
                escalated, escalation_id = await _maybe_auto_escalate(
                    m_type="audio",
                    analysis_dict=analysis,
                    fusion_dict=fusion,
                )
                summary_parts = [str(analysis.get("whatsapp_summary") or "").strip()]
                if isinstance(fusion, dict) and (
                    fusion.get("corroborated") or fusion.get("status") not in ("HEALTHY", "WATCH_LIST")
                ):
                    summary_parts.append(str(fusion.get("whatsapp_summary") or "").strip())
                if escalated and escalation_id:
                    short_esc = escalation_id[:8]
                    summary_parts.append(
                        f"🚨 *Imetumwa kwa Mtaalamu wa BeeYield* (#{short_esc})."
                        if lang == "sw"
                        else f"🚨 *Auto-escalated to BeeYield Field Agronomist* (#{short_esc})."
                    )
                combined_summary = "\n\n".join(p for p in summary_parts if p) or "🎙️ *Hive Audio Scan Complete*."
                chunks = format_for_whatsapp(combined_summary)
                formatted = "\n\n".join(chunks) if chunks else combined_summary
                out_cat = "voice_note" if audio_kind == "voice_note" else "hive_alert"
                return formatted, out_cat, f"beesound:{analysis.get('dsp_mode', 'edge')}", {
                    "media_scan": True,
                    "media_type": "audio",
                    "mime_type": resolved_mime,
                    "filename": filename,
                    "caption": caption or None,
                    "audio_kind": audio_kind,
                    "transcript": transcript,
                    "detected_language": analysis.get("detected_language"),
                    "analysis": analysis,
                    "fusion": fusion,
                    "media_analysis_json": {"analysis": analysis, "fusion": fusion},
                    "quick_reply_buttons": analysis.get("quick_reply_buttons") or list(_IMAGE_DIAGNOSTIC_BUTTONS),
                    "escalated": escalated,
                    "escalation_id": escalation_id,
                }
            except Exception as exc:
                logger.warning("WhatsApp multimodal audio pipeline failed: %s", exc)

        analyzer = analyze_audio_bytes
        if analyzer is None:
            unavail = (
                "🎙️ Sauti imepokelewa, lakini huduma ya uchunguzi wa sauti ya nyuki haipatikani kwa sasa."
                if lang == "sw"
                else "🎙️ Voice note received, but the acoustic hive analyzer is temporarily unavailable."
            )
            return unavail, "ceba_chat", "acoustic_edge_unavailable", {
                "media_scan": False,
                "media_type": "audio",
                "mime_type": resolved_mime,
                "filename": filename,
            }
        try:
            res = analyzer(
                media_bytes,
                filename=filename,
                content_type=resolved_mime,
                locale=lang,
                caption=caption,
            )
            if inspect.isawaitable(res):
                res = await res
        except Exception as exc:
            logger.warning("WhatsApp audio analysis failed: %s", exc)
            fail_msg = (
                "⚠️ Imeshindwa kuchanganua sauti ya mzinga. Rekodi sekunde 5-15 karibu na mzinga kisha utume tena."
                if lang == "sw"
                else "⚠️ Could not analyze the hive audio clip. Please record 5–15 seconds near the hive and try again."
            )
            return fail_msg, "ceba_chat", "acoustic_edge_error", {
                "media_scan": False,
                "media_type": "audio",
                "mime_type": resolved_mime,
                "filename": filename,
                "error": "audio_analysis_failed",
            }
        summary = ""
        if isinstance(res, dict):
            summary = str(
                (res.get("whatsapp_summary_sw") or res.get("whatsapp_summary_en"))
                if lang == "sw"
                else (res.get("whatsapp_summary_en") or res.get("whatsapp_summary_sw"))
                or ""
            ).strip()
        if not summary:
            summary = (
                "🎙️ *Uchunguzi wa Sauti ya Mzinga Umekamilika* — Sauti ya kundi inaonekana tulivu."
                if lang == "sw"
                else "🎙️ *Hive Audio Scan Complete* — Colony acoustic profile appears steady."
            )
        chunks = format_for_whatsapp(summary)
        formatted = "\n\n".join(chunks) if chunks else summary
        return formatted, "hive_alert", "acoustic_edge", {
            "media_scan": True,
            "media_type": "audio",
            "mime_type": resolved_mime,
            "filename": filename,
            "caption": caption or None,
        }

    if is_document and _media_pipe is not None:
        try:
            doc_analysis = await _media_pipe.analyze_whatsapp_document(
                media_bytes,
                mime_type=resolved_mime or "application/pdf",
                filename=filename,
                hive_id=hive_id,
                hive_name=hive_name,
                caption=caption,
                preferred_language=lang,
                ctx=ctx,
            )
            escalated, escalation_id = await _maybe_auto_escalate(
                m_type="document",
                analysis_dict=doc_analysis,
                fusion_dict=None,
            )
            summary_txt = str(doc_analysis.get("whatsapp_summary") or "📄 *Document Analyzed*.").strip()
            if escalated and escalation_id:
                short_esc = escalation_id[:8]
                summary_txt += (
                    f"\n\n🚨 *Imetumwa kwa Mtaalamu wa BeeYield* (#{short_esc})."
                    if lang == "sw"
                    else f"\n\n🚨 *Auto-escalated to BeeYield Field Agronomist* (#{short_esc})."
                )
            chunks = format_for_whatsapp(summary_txt)
            formatted = "\n\n".join(chunks) if chunks else summary_txt
            return formatted, "media_diagnostic", "ceba_document_reader", {
                "media_scan": True,
                "media_type": "document",
                "mime_type": doc_analysis.get("mime_type") or resolved_mime,
                "filename": doc_analysis.get("filename") or filename,
                "caption": caption or None,
                "analysis": doc_analysis,
                "media_analysis_json": {"analysis": doc_analysis},
                "quick_reply_buttons": doc_analysis.get("quick_reply_buttons") or list(_IMAGE_DIAGNOSTIC_BUTTONS),
                "escalated": escalated,
                "escalation_id": escalation_id,
            }
        except ValueError as exc:
            err_reply = (
                f"⚠️ Hati haikuweza kusomwa: {exc}"
                if lang == "sw"
                else f"⚠️ Could not process document: {exc}"
            )
            return err_reply, "ceba_chat", "whatsapp_document_guard", {
                "media_scan": False,
                "media_type": "document",
                "mime_type": resolved_mime,
                "filename": filename,
                "error": str(exc),
            }
        except Exception as exc:
            logger.warning("WhatsApp document analysis failed: %s", exc)

    unsupported = (
        "⚠️ Aina hii ya faili haitumiki. Tuma *picha* (JPEG/PNG), *hati* (PDF/CSV/Word/Excel), au *sauti / voice note* ya mzinga."
        if lang == "sw"
        else "⚠️ Unsupported media type. Please send a hive *photo* (JPEG/PNG), *document* (PDF/CSV/DOCX/XLSX/TXT), or *voice note / audio* clip."
    )
    return unsupported, "ceba_chat", "whatsapp_media_unsupported", {
        "media_scan": False,
        "media_type": raw_media_type or "unknown",
        "mime_type": resolved_mime,
    }


def _build_location_weather_reply(
    location: Dict[str, Any],
    wx: Optional[Dict[str, Any]],
    lang: str,
) -> str:
    """Format localized (EN/SW/Sheng) flight-window & weather reply for an inbound WhatsApp GPS pin."""
    lat = _to_float(location.get("latitude"))
    lon = _to_float(location.get("longitude"))
    loc_label = str(location.get("name") or location.get("address") or "").strip()
    if not loc_label and lat is not None and lon is not None:
        loc_label = f"{lat:.4f}, {lon:.4f}"
    loc_label = loc_label or "your location"

    if not wx or wx.get("outsideTemp") is None:
        if lang == "sw":
            return (
                f"📍 Eneo *{loc_label}* limepokelewa, lakini data ya hali ya hewa ya Open-Meteo haikupatikana sasa hivi. "
                "Jaribu tena baadaye. Hakuna vihisi vilivyounganishwa bado."
            )
        if lang == "sheng":
            return (
                f"📍 Location *{loc_label}* imefika, lakini weather ya Open-Meteo haikupatikana saa hii. "
                "Jaribu tena kiasi. Hakuna live sensors bado."
            )
        return (
            f"📍 Received pin for *{loc_label}*, but live Open-Meteo weather could not be fetched right now. "
            "Please retry shortly. No live sensors linked yet."
        )

    temp = wx.get("outsideTemp")
    hum = wx.get("outsideHumidity")
    wind = wx.get("outsideWind")
    precip = wx.get("outsidePrecipMm")
    pressure_str = _format_pressure_display(
        _compute_pressure_atm(_to_float(wx.get("pressureHpa")), _to_float(wx.get("pressureAtm"))),
        _to_float(wx.get("pressureHpa")),
        _to_float(wx.get("surfacePressureHpa")),
        wx.get("pressureTrend"),
    )
    viability = str(wx.get("flightViability") or "moderate").upper()
    t_min = wx.get("todayMin")
    t_max = wx.get("todayMax")
    range_str = f" ({t_min}–{t_max}°C today)" if t_min is not None and t_max is not None else ""

    if lang == "sw":
        guidance = (
            "Hali bora kwa nyuki kuruka na ukaguzi wa mizinga."
            if viability == "OPTIMAL"
            else (
                "Upepo/joto au mvua inazuia nyuki — epuka kufungua mizinga sasa."
                if viability == "RESTRICTED"
                else "Hali ya wastani — fanya ukaguzi mfupi asubuhi au jioni."
            )
        )
        p_line = f"• *Shinikizo la Hewa (Pressure)*: {pressure_str}\n" if pressure_str else ""
        return (
            f"📍 *Hali ya Hewa ya Eneo — {loc_label}*\n"
            f"• *Joto*: {temp}°C{range_str} | *Unyevu*: {hum if hum is not None else 'N/A'}%\n"
            f"• *Upepo*: {wind if wind is not None else 'N/A'} km/h | *Mvua*: {precip if precip is not None else 0} mm\n"
            f"{p_line}"
            f"• *Kuruka kwa Nyuki*: *{viability}* — {guidance}\n"
            "• _MET Norway + Open-Meteo live GPS weather (hakuna vihisi vilivyounganishwa bado)._"
        )
    if lang == "sheng":
        guidance = (
            "Weather iko fiti sana kwa flight ya nyuki na hive check."
            if viability == "OPTIMAL"
            else (
                "Upepo ama mvua iko juu — usifungue mizinga saa hii."
                if viability == "RESTRICTED"
                else "Weather iko kiasi — fanya quick check asubuhi."
            )
        )
        p_line = f"• *Pressure*: {pressure_str}\n" if pressure_str else ""
        return (
            f"📍 *Weather ya GPS Pin — {loc_label}*\n"
            f"• *Temp*: {temp}°C{range_str} | *Humidity*: {hum if hum is not None else 'N/A'}%\n"
            f"• *Wind*: {wind if wind is not None else 'N/A'} km/h | *Rain*: {precip if precip is not None else 0} mm\n"
            f"{p_line}"
            f"• *Flight Window*: *{viability}* — {guidance}\n"
            "• _MET Norway + Open-Meteo live GPS weather (hakuna live sensors bado)._"
        )
    guidance = (
        "Good bee foraging and brood-inspection window."
        if viability == "OPTIMAL"
        else (
            "Wind, rain, or temperature restricts flight — avoid opening brood frames right now."
            if viability == "RESTRICTED"
            else "Moderate flight conditions — keep hive openings brief."
        )
    )
    p_line = f"• *Pressure*: {pressure_str}\n" if pressure_str else ""
    return (
        f"📍 *Live Apiary Weather — {loc_label}*\n"
        f"• *Temperature*: {temp}°C{range_str} | *Humidity*: {hum if hum is not None else 'N/A'}%\n"
        f"• *Wind*: {wind if wind is not None else 'N/A'} km/h | *Precip*: {precip if precip is not None else 0} mm\n"
        f"{p_line}"
        f"• *Bee Flight Window*: *{viability}* — {guidance}\n"
        "• _Live MET Norway + Open-Meteo GPS forecast (no live sensors linked yet)._"
    )


def _onboarding_menu_buttons(lang: str) -> List[Dict[str, str]]:
    if str(lang or "en").lower().startswith("sw"):
        return [
            {"id": "cmd_brief", "title": "Ripoti ya Leo"},
            {"id": "cmd_status", "title": "Hali ya Mizinga"},
            {"id": "cmd_help", "title": "Msaada & Kanuni"},
        ]
    return [
        {"id": "cmd_brief", "title": "Daily Brief"},
        {"id": "cmd_status", "title": "Hive Status"},
        {"id": "cmd_help", "title": "Help & Rules"},
    ]


def _onboarding_help_text(lang: str) -> str:
    if str(lang or "en").lower().startswith("sw"):
        return (
            "🐝 *Karibu BeeYield CEBA AI!*\n"
            "• *BRIEF* / *RIPOTI*: Ripoti ya asubuhi na hali ya hewa\n"
            "• *STATUS* / *HALI*: Hali ya mizinga na mavuno\n"
            "• *Andika ukaguzi wa KIB-001: nzuri, malkia ameonekana*\n"
            "• *Andika mavuno: 12 kg kutoka KIB-001*\n"
            "• *Ripoti ya saa*: Nukta za hali ya hewa & Sentinel-2 NDVI\n"
            "• Tuma *picha ya sega/nyuki* kwa uchunguzi wa BeeVision (hakuna vihisi vilivyounganishwa bado)."
        )
    return (
        "🐝 *Welcome to BeeYield CEBA AI!*\n"
        "• *BRIEF*: Today's apiary weather & flight briefing\n"
        "• *STATUS*: Hive & harvest summary\n"
        "• *Log inspection for KIB-001: healthy, queen seen, 0 varroa*\n"
        "• *Log harvest: 12 kg from KIB-001, 17.5% moisture*\n"
        "• *Hourly report*: Weather, soil, AQI & Sentinel-2 NDVI\n"
        "• Send a *hive/comb photo* anytime for BeeVision 6-Point Triage (no live sensors linked yet)."
    )


async def _fetch_meta_media_base64(media_id: str) -> Tuple[Optional[str], Optional[str]]:
    token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    if not token or not media_id:
        return None, None
    api_ver = (os.environ.get("WHATSAPP_API_VERSION") or "v27.0").strip() or "v27.0"
    lookup_url = f"https://graph.facebook.com/{api_ver}/{quote(media_id, safe='')}"
    if not _is_allowed_meta_media_url(lookup_url):
        return None, None
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            meta_resp = await client.get(
                lookup_url,
                headers={"Authorization": f"Bearer {token}"},
                follow_redirects=False,
            )
            if meta_resp.status_code in (301, 302, 303, 307, 308) or meta_resp.status_code >= 400:
                return None, None
            meta_json = meta_resp.json() if meta_resp.content else {}
            media_url = str(meta_json.get("url") or "").strip()
            mime_type = str(meta_json.get("mime_type") or "image/jpeg").strip()
            if not media_url or not _is_allowed_meta_media_url(media_url):
                logger.warning("Blocked disallowed Meta media URL (%s)", media_id)
                return None, None

            current_url = media_url
            bin_resp: Optional[httpx.Response] = None
            max_redirects = 3
            for hop in range(max_redirects + 1):
                if not _is_allowed_meta_media_url(current_url):
                    logger.warning("Blocked disallowed Meta media redirect (%s)", media_id)
                    return None, None
                bin_resp = await client.get(
                    current_url,
                    headers={"Authorization": f"Bearer {token}"},
                    follow_redirects=False,
                )
                if bin_resp.status_code in (301, 302, 303, 307, 308):
                    if hop >= max_redirects:
                        logger.warning("Too many Meta media redirects (%s)", media_id)
                        return None, None
                    loc = (bin_resp.headers.get("location") or "").strip()
                    next_url = urljoin(current_url, loc) if loc else ""
                    if not next_url or not _is_allowed_meta_media_url(next_url):
                        logger.warning("Blocked Meta media redirect host (%s)", media_id)
                        return None, None
                    current_url = next_url
                    continue
                break

            if bin_resp is None or bin_resp.status_code >= 400 or not bin_resp.content:
                return None, None
            if len(bin_resp.content) > _MAX_BEE_PHOTO_BYTES:
                return None, None
            return base64.b64encode(bin_resp.content).decode("ascii"), mime_type
    except Exception as exc:
        logger.warning("Meta media download failed (%s): %s", media_id, exc)
        return None, None


async def process_inbound_whatsapp_image(
    phone_raw: str,
    image_b64: Optional[str],
    mime_type: str = "image/jpeg",
    caption: str = "",
    provider: str = "meta_cloud",
    provider_message_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Process an inbound WhatsApp comb/hive photo via BeeVision 6-Point Triage."""
    phone = normalize_whatsapp_phone(phone_raw)
    if not phone:
        return {"ok": False, "error": "Invalid phone number"}
    if await _has_provider_message_id(provider_message_id):
        return {"ok": True, "deduplicated": True, "provider_message_id": provider_message_id}

    settings = await _get_settings_by_phone(phone)
    if not settings:
        reply = (
            "🐝 *BeeYield WhatsApp*: Link & verify your number in the BeeYield Dashboard before sending comb photos."
        )
        delivery = await send_whatsapp_text(phone, reply)
        return {"ok": True, "linked": False, "action": "unlinked_prompt", "delivery": delivery}

    user_id = str(settings["user_id"])
    await _upsert_user_settings(user_id, {"last_inbound_at": datetime.now(timezone.utc).isoformat()})
    lang = _resolve_lang(str(settings.get("preferred_language") or "auto"), caption)
    inbound_body = f"[Photo] {caption}".strip() if caption.strip() else "[Photo]"

    in_img_msg = await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
        direction="inbound",
        category="ceba_chat",
        body=inbound_body,
        provider=provider,
        status="received",
        provider_message_id=provider_message_id,
        metadata={"media_type": "image", "mime_type": mime_type},
    )

    outbound_meta: Dict[str, Any] = {"media_analysis": "beevision", "sensors_connected": False}
    outbound_buttons: Optional[List[Dict[str, str]]] = None
    outbound_media_analysis: Optional[Dict[str, Any]] = None
    triage: Dict[str, Any] = {"ok": False, "sensors_connected": False}

    if settings.get("ceba_chat_enabled") is False:
        reply_text = (
            "Gumzo la CEBA AI limezimwa katika mipangilio yako ya WhatsApp."
            if lang == "sw"
            else "CEBA AI WhatsApp chat is disabled in your settings."
        )
        ceba_provider = "system"
    elif not image_b64:
        reply_text = (
            "📷 Picha imepokelewa, lakini haikuweza kupakuliwa. Tafadhali tuma tena au tumia kipimo cha BeeVision kwenye dashibodi."
            if lang == "sw"
            else "📷 Photo received, but image bytes could not be downloaded. Please resend or upload in BeeVision on your dashboard."
        )
        ceba_provider = "beevision_guard"
    else:
        ctx = await _load_user_whatsapp_context(user_id)
        use_framesense_pipeline = (
            _media_pipe is not None
            and analyze_inbound_bee_photo is _ORIG_ANALYZE_INBOUND_BEE_PHOTO
            and generate_beegpt_completion is _ORIG_GENERATE_BEEGPT_COMPLETION
        )
        raw_bytes: Optional[bytes] = None
        if use_framesense_pipeline:
            _, raw_bytes, _ = _decode_image_b64_safe(image_b64)

        if use_framesense_pipeline and raw_bytes:
            hives_list = ctx.get("hives") or []
            primary_hive = hives_list[0] if hives_list else {}
            h_id = str(primary_hive.get("id") or "") or None
            h_name = str(primary_hive.get("hive_code") or primary_hive.get("nickname") or primary_hive.get("name") or "") or None
            reply_text, _out_cat, ceba_provider, media_out_meta = await _analyze_whatsapp_media(
                media={
                    "media_type": "image",
                    "media_bytes": raw_bytes,
                    "mime_type": mime_type,
                    "caption": caption,
                },
                provider=provider,
                lang=lang,
                caption=caption,
                user_id=user_id,
                hive_id=h_id,
                hive_name=h_name,
                ctx=ctx,
            )
            ov_bytes = media_out_meta.pop("overlay_image_bytes", None)
            ov_mime = str(media_out_meta.get("overlay_mime_type") or "image/jpeg")
            ov_caption = str(media_out_meta.get("overlay_caption") or "")
            outbound_meta.update(media_out_meta)
            outbound_media_analysis = media_out_meta.get("media_analysis_json")
            raw_btns = media_out_meta.get("quick_reply_buttons")
            if isinstance(raw_btns, list) and raw_btns:
                outbound_buttons = list(raw_btns)
            if ov_bytes:
                reply_text = await _dispatch_whatsapp_overlay_image(
                    phone=phone,
                    overlay_bytes=ov_bytes,
                    overlay_mime=ov_mime,
                    overlay_caption=ov_caption,
                    lang=lang,
                    provider=provider,
                    reply_text=reply_text,
                    meta_dict=outbound_meta,
                    overlay_url=outbound_meta.get("overlay_public_url"),
                )
        else:
            triage = await analyze_inbound_bee_photo(image_b64, mime_type, caption, user_id, ctx, lang=lang)
            reply_text = str(triage.get("reply") or "")
            ceba_provider = str(triage.get("ceba_provider") or "beevision")

    if outbound_buttons:
        delivery = await send_whatsapp_interactive_buttons(phone, reply_text, outbound_buttons)
    else:
        delivery = await send_whatsapp_text(phone, reply_text)
    await _upsert_user_settings(user_id, {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
    out_msg = await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
        direction="outbound",
        category="ceba_chat",
        body=reply_text,
        provider=str(delivery.get("provider") or provider),
        status=str(delivery.get("status") or "dry_run"),
        provider_message_id=delivery.get("provider_message_id"),
        ceba_provider=ceba_provider,
        metadata=outbound_meta,
        media_type="image" if outbound_media_analysis is not None else "text",
        media_analysis_json=outbound_media_analysis,
    )
    synced_conv_id: Optional[str] = None
    try:
        sync_res = await sync_whatsapp_turn_to_ceba_history(
            user_id=user_id,
            user_prompt=inbound_body,
            assistant_reply=reply_text,
            channel="whatsapp",
            category="ceba_chat",
            media_type="image",
            metadata=outbound_meta,
            inbound_external_id=f"wa:{in_img_msg['id']}" if isinstance(in_img_msg, dict) and in_img_msg.get("id") else None,
            outbound_external_id=f"wa:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
        )
        if sync_res:
            synced_conv_id = sync_res.get("conversation_id")
    except Exception as exc:
        logger.warning("process_inbound_whatsapp_image history sync failed for %s: %s", user_id, exc)
    return {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": "ceba_chat",
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        "delivery": delivery,
        "message_id": out_msg["id"],
        "conversation_id": synced_conv_id,
        "metadata": outbound_meta,
        **({"overlay_sent": outbound_meta["overlay_sent"]} if "overlay_sent" in outbound_meta else {}),
        **({"bee_count": outbound_meta["bee_count"]} if "bee_count" in outbound_meta else {}),
        **({"total_bees": outbound_meta["total_bees"]} if "total_bees" in outbound_meta else {}),
        "roboflow_detections": triage.get("roboflow_detections", []),
        "sensors_connected": False,
    }


async def process_inbound_whatsapp_audio(
    phone_raw: str,
    provider: str = "meta_cloud",
    provider_message_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Acknowledge inbound WhatsApp voice notes cleanly in EN/SW."""
    phone = normalize_whatsapp_phone(phone_raw)
    if not phone:
        return {"ok": False, "error": "Invalid phone number"}
    if await _has_provider_message_id(provider_message_id):
        return {"ok": True, "deduplicated": True, "provider_message_id": provider_message_id}

    settings = await _get_settings_by_phone(phone)
    if not settings:
        delivery = await send_whatsapp_text(
            phone,
            "🐝 *BeeYield WhatsApp*: Link & verify your number in the BeeYield Dashboard first.",
        )
        return {"ok": True, "linked": False, "action": "unlinked_prompt", "delivery": delivery}

    user_id = str(settings["user_id"])
    lang = _resolve_lang(str(settings.get("preferred_language") or "auto"), "")
    in_aud_msg = await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
        direction="inbound",
        category="ceba_chat",
        body="[Audio]",
        provider=provider,
        status="received",
        provider_message_id=provider_message_id,
        metadata={"media_type": "audio"},
    )
    reply_text = (
        "🎙️ Nimepokea ujumbe wako wa sauti. Kwa hatua za haraka za mizinga (ukaguzi, mavuno, kazi), tafadhali tuma maandishi mafupi au maelezo ya picha."
        if lang == "sw"
        else "🎙️ Voice note received. For deterministic hive actions (inspections, harvests, tasks), please send a short text message or photo caption."
    )
    delivery = await send_whatsapp_text(phone, reply_text)
    out_msg = await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
        direction="outbound",
        category="ceba_chat",
        body=reply_text,
        provider=str(delivery.get("provider") or provider),
        status=str(delivery.get("status") or "dry_run"),
        provider_message_id=delivery.get("provider_message_id"),
        ceba_provider="system",
        metadata={"media_type": "audio"},
    )
    synced_conv_id: Optional[str] = None
    try:
        sync_res = await sync_whatsapp_turn_to_ceba_history(
            user_id=user_id,
            user_prompt="[Audio]",
            assistant_reply=reply_text,
            channel="whatsapp",
            category="ceba_chat",
            media_type="audio",
            inbound_external_id=f"wa:{in_aud_msg['id']}" if isinstance(in_aud_msg, dict) and in_aud_msg.get("id") else None,
            outbound_external_id=f"wa:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
        )
        if sync_res:
            synced_conv_id = sync_res.get("conversation_id")
    except Exception as exc:
        logger.warning("process_inbound_whatsapp_audio history sync failed for %s: %s", user_id, exc)
    return {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": "ceba_chat",
        "reply": reply_text,
        "delivery": delivery,
        "message_id": out_msg["id"],
        "conversation_id": synced_conv_id,
        "sensors_connected": False,
    }


async def process_inbound_whatsapp_message(
    phone_raw: str,
    text: str = "",
    provider: str = "meta_cloud",
    provider_message_id: Optional[str] = None,
    location: Optional[Dict[str, Any]] = None,
    media: Optional[Dict[str, Any]] = None,
    interactive_id: Optional[str] = None,
    _suppress_outbound_send: bool = False,
) -> Dict[str, Any]:
    """Process an inbound WhatsApp message: dedupe, magic connect, auto-match, media scan, interactive callbacks, location, OTP, commands, or CEBA AI."""
    phone = normalize_whatsapp_phone(phone_raw)
    if not phone:
        return {"ok": False, "error": "Invalid phone number"}

    if await _has_provider_message_id(provider_message_id):
        return {"ok": True, "deduplicated": True, "provider_message_id": provider_message_id}

    cleaned = (text or "").strip()
    clean_interactive_id = (interactive_id or "").strip().lower() or None
    media_caption = str((media or {}).get("caption") or "").strip()
    effective_text = cleaned or media_caption

    # 0. Poke-style 1-tap `CONNECT <TOKEN>` / `LINK <TOKEN>` magic link handshake
    connect_match = _CONNECT_CMD_RE.match(cleaned)
    if connect_match:
        token_str = connect_match.group(1).upper()
        consumed = await _consume_connect_token(token_str, phone)
        if consumed and consumed.get("user_id"):
            linked_uid = str(consumed["user_id"])
            now_iso = datetime.now(timezone.utc).isoformat()
            await _upsert_user_settings(
                linked_uid,
                {
                    "phone_e164": phone,
                    "phone_verified": True,
                    "enabled": True,
                    "ceba_chat_enabled": True,
                    "daily_briefing_enabled": True,
                    "last_inbound_at": now_iso,
                    "last_outbound_at": now_iso,
                },
            )
            await _upsert_guest_farmer(
                phone,
                {"linked_user_id": linked_uid, "onboarding_step": "completed", "last_inbound_at": now_iso},
            )
            ctx = await _load_user_whatsapp_context(linked_uid)
            lang = _resolve_lang("auto", cleaned)
            brief = _build_user_daily_briefing_text(ctx, language=lang, category="daily_briefing")
            welcome_header = (
                "🐝 *Connected! CEBA AI is now active on your WhatsApp.*\n\n"
                "I'll proactively watch your apiaries, flight weather, and pollination windows and message you here.\n\n"
                if lang != "sw"
                else "🐝 *Imeunganishwa! CEBA AI sasa iko tayari kwenye WhatsApp yako.*\n\n"
                "Nitakutumia taarifa za viota, hali ya hewa na uchavushaji moja kwa moja hapa.\n\n"
            )
            reply_text = f"{welcome_header}{brief}"
            in_magic_msg = await _insert_whatsapp_message(
                user_id=linked_uid,
                phone_e164=phone,
                direction="inbound",
                category="verification",
                body=cleaned,
                provider=provider,
                status="received",
                provider_message_id=provider_message_id,
                metadata={"magic_connect": True},
            )
            send_res = await send_whatsapp_text(phone, reply_text)
            out_msg = await _insert_whatsapp_message(
                user_id=linked_uid,
                phone_e164=phone,
                direction="outbound",
                category="daily_briefing",
                body=reply_text,
                provider=str(send_res.get("provider") or provider),
                status=str(send_res.get("status") or "dry_run"),
                provider_message_id=send_res.get("provider_message_id"),
                metadata={"magic_connect": True},
            )
            magic_conv_id: Optional[str] = None
            try:
                sync_res = await sync_whatsapp_turn_to_ceba_history(
                    user_id=linked_uid,
                    user_prompt=cleaned,
                    assistant_reply=reply_text,
                    channel="whatsapp",
                    category="daily_briefing",
                    inbound_external_id=f"wa:{in_magic_msg['id']}" if isinstance(in_magic_msg, dict) and in_magic_msg.get("id") else None,
                    outbound_external_id=f"wa:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
                )
                if sync_res:
                    magic_conv_id = sync_res.get("conversation_id")
            except Exception as exc:
                logger.warning("magic_connect history sync failed for %s: %s", linked_uid, exc)
            return {
                "ok": True,
                "linked": True,
                "magic_connected": True,
                "user_id": linked_uid,
                "reply": reply_text,
                "delivery": send_res,
                "message_id": out_msg["id"],
                "conversation_id": magic_conv_id,
                "sensors_connected": False,
            }
        invalid_msg = (
            "❌ That connect link has expired or was already used. "
            "Sign in at *beeyield.com/beeyield-login* to open your BeeYield Dashboard and tap Connect again, or ask me any beekeeping question right here!"
        )
        send_res = await send_whatsapp_text(phone, invalid_msg)
        return {"ok": True, "linked": False, "action": "invalid_connect_token", "reply": invalid_msg, "delivery": send_res}

    # 0. Low-bandwidth Ops WhatsApp Coordinator Fallback (OPS_CLAIM / ASK / DONE for allowlisted field officers)
    try:
        try:
            from api._ceba_workforce_bridge import handle_ops_whatsapp_command
        except ImportError:
            from _ceba_workforce_bridge import handle_ops_whatsapp_command  # type: ignore
        ops_res = await handle_ops_whatsapp_command(
            phone_e164=phone,
            text=effective_text,
            interactive_id=interactive_id,
        )
    except Exception as ops_exc:
        logger.warning("Ops WhatsApp command dispatch failed: %s", ops_exc)
        ops_res = None
    if ops_res and ops_res.get("handled"):
        ops_reply = str(ops_res.get("reply") or "Ops command processed.")
        send_res = await send_whatsapp_text(phone, ops_reply)
        return {
            "ok": bool(ops_res.get("ok")),
            "linked": False,
            "action": ops_res.get("action") or "ops_whatsapp_command",
            "authorized": bool(ops_res.get("authorized")),
            "category": "workforce_ops",
            "ceba_provider": "ceba_workforce",
            "reply": ops_reply,
            "delivery": send_res,
            "metadata": {"ops_result": ops_res},
            "sensors_connected": False,
        }

    settings = await _get_settings_by_phone(phone)

    # Auto-match existing BeeYield farmer profiles by phone number
    if not settings:
        matched_uid = await _find_user_id_by_profile_phone(phone)
        if matched_uid:
            settings = await _upsert_user_settings(
                matched_uid,
                {
                    "phone_e164": phone,
                    "phone_verified": True,
                    "enabled": True,
                    "ceba_chat_enabled": True,
                },
            )

    if not settings:
        if clean_interactive_id and clean_interactive_id.startswith(
            ("shadow_approve:", "shadow_false_pos:")
        ):
            raw_cb = str(interactive_id or clean_interactive_id).strip()
            try:
                try:
                    from api._ceba_watchdog import handle_shadow_mode_officer_callback
                except ImportError:
                    from _ceba_watchdog import handle_shadow_mode_officer_callback  # type: ignore
                cb_res = await handle_shadow_mode_officer_callback(phone, raw_cb)
            except Exception as cb_exc:
                logger.warning("Shadow officer callback failed (unlinked): %s", cb_exc)
                cb_res = {
                    "ok": False,
                    "authorized": False,
                    "reply": "⚠️ Could not verify shadow alert action right now.",
                }
            cb_reply = str(cb_res.get("reply") or "Shadow alert action processed.")
            send_res = await send_whatsapp_text(phone, cb_reply)
            return {
                "ok": bool(cb_res.get("ok")),
                "linked": False,
                "action": "shadow_officer_callback",
                "authorized": bool(cb_res.get("authorized")),
                "category": "hive_alert",
                "ceba_provider": "ceba_watchdog",
                "reply": cb_reply,
                "delivery": send_res,
                "metadata": {"interactive_id": clean_interactive_id, "shadow_callback": cb_res},
                "sensors_connected": False,
            }
        if clean_interactive_id == "hd_resend_guide":
            guest_lang = _resolve_lang("auto", effective_text)
            hd_reply = _hd_resend_guide_text(guest_lang)
            send_res = await send_whatsapp_text(phone, hd_reply)
            return {
                "ok": True,
                "linked": False,
                "action": "hd_resend_guide",
                "category": "system",
                "ceba_provider": "system",
                "reply": hd_reply,
                "delivery": send_res,
                "metadata": {"interactive_id": "hd_resend_guide"},
                "sensors_connected": False,
            }
        if media:
            guest_lang = _resolve_lang("auto", effective_text)
            scan_reply, scan_cat, scan_provider, scan_meta = await _analyze_whatsapp_media(
                media=media,
                provider=provider,
                lang=guest_lang,
                caption=effective_text,
            )
            guest_overlay_bytes = scan_meta.pop("overlay_image_bytes", None)
            guest_overlay_mime = str(scan_meta.get("overlay_mime_type") or "image/jpeg")
            guest_overlay_caption = str(scan_meta.get("overlay_caption") or "")
            if guest_overlay_bytes:
                scan_reply = await _dispatch_whatsapp_overlay_image(
                    phone=phone,
                    overlay_bytes=guest_overlay_bytes,
                    overlay_mime=guest_overlay_mime,
                    overlay_caption=guest_overlay_caption,
                    lang=guest_lang,
                    provider=provider,
                    reply_text=scan_reply,
                    meta_dict=scan_meta,
                    overlay_url=scan_meta.get("overlay_public_url"),
                )
            guest_buttons = scan_meta.get("quick_reply_buttons")
            if isinstance(guest_buttons, list) and guest_buttons and scan_meta.get("media_type") == "image":
                send_res = await send_whatsapp_interactive_buttons(phone, scan_reply, guest_buttons)
            else:
                send_res = await send_whatsapp_text(phone, scan_reply)
            return {
                "ok": True,
                "linked": False,
                "action": "guest_media_scan",
                "category": scan_cat,
                "ceba_provider": scan_provider,
                "reply": scan_reply,
                "delivery": send_res,
                "metadata": scan_meta,
                "sensors_connected": False,
            }
        return await _handle_guest_whatsapp_turn(
            phone=phone,
            cleaned=cleaned,
            provider=provider,
            location=location,
        )

    user_id = str(settings["user_id"])
    now_iso = datetime.now(timezone.utc).isoformat()
    if not _suppress_outbound_send:
        await _upsert_user_settings(user_id, {"last_inbound_at": now_iso})

    lang = _resolve_lang(str(settings.get("preferred_language") or "auto"), effective_text)
    upper = re.sub(r"\s+", " ", cleaned).upper()

    # Determine inbound category & optional verdict metadata
    otp_match = re.match(r"^(?:(?:VERIFY|THIBITISHA)\s+)?(\d{6})$", upper)
    verdict = parse_farmer_sms_reply(cleaned) if cleaned else "unsure"
    is_verdict_cmd = (not media) and (not clean_interactive_id) and verdict in ("confirmed", "false_alarm") and len(cleaned) <= 24
    is_greeting_cmd = (not media) and (not clean_interactive_id) and upper in ("HI", "HELLO", "HABARI")
    is_inspect_prompt = (not media) and (not clean_interactive_id) and upper == "__CMD_INSPECT__"
    lang_sw_cmds = ("LUGHA SW", "LUGHA KISWAHILI", "LANG SW", "LANGUAGE SW", "LANGUAGE SWAHILI", "KISWAHILI")
    lang_en_cmds = ("LUGHA EN", "LUGHA ENGLISH", "LUGHA KIINGEREZA", "LANG EN", "LANGUAGE EN", "LANGUAGE ENGLISH")
    lang_sheng_cmds = ("LUGHA SHENG", "LANG SHENG", "LANGUAGE SHENG", "SHENG")
    lang_auto_cmds = ("LUGHA AUTO", "LANG AUTO", "LANGUAGE AUTO")
    kumbusha_match = (
        re.match(r"^(KUMBUSHA|REMIND(?:\s+ME)?)\s*[:,-]?\s*(.+)$", cleaned, re.IGNORECASE)
        if (not media and not clean_interactive_id and cleaned)
        else None
    )
    kumbuka_match = (
        re.match(r"^(KUMBUKA(?:\s+KWAMBA)?|REMEMBER(?:\s+THAT)?)\s*[:,-]?\s*(.+)$", cleaned, re.IGNORECASE)
        if (not media and not clean_interactive_id and cleaned)
        else None
    )

    inbound_cat = "ceba_chat"
    inbound_meta: Dict[str, Any] = {}
    inbound_body = cleaned or "(empty)"
    inbound_media_type = "text"
    inbound_media_mime: Optional[str] = None
    inbound_media_url: Optional[str] = None
    inbound_provider_media_id: Optional[str] = None

    if clean_interactive_id:
        inbound_media_type = "interactive"
        inbound_meta["interactive_id"] = clean_interactive_id
        inbound_meta["interactive_title"] = cleaned

    if media:
        m_type = str(media.get("media_type") or "media").lower()
        if m_type == "voice":
            m_type = "audio"
        m_mime = str(media.get("mime_type") or "").strip()
        inbound_media_type = m_type if m_type in _VALID_MEDIA_TYPES else "text"
        inbound_media_mime = m_mime or None
        inbound_media_url = str(media.get("media_url") or "").strip() or None
        inbound_provider_media_id = str(media.get("media_id") or "").strip() or None
        inbound_cat = "hive_alert"
        inbound_meta.update(
            {
                "media_scan": True,
                "media_type": m_type,
                "mime_type": m_mime or None,
                "media_id": inbound_provider_media_id,
                "has_media_url": bool(inbound_media_url),
            }
        )
        inbound_body = (
            f"[{m_type.upper()}] {media_caption or cleaned}"
            if (media_caption or cleaned)
            else f"[{m_type.upper()}] ({m_mime or 'media'})"
        )
    elif isinstance(location, dict) and (location.get("latitude") is not None or location.get("longitude") is not None):
        inbound_media_type = "location"
        inbound_cat = "weather_alert"
        inbound_meta["location"] = location
        inbound_body = cleaned or f"[LOCATION] {location.get('latitude')}, {location.get('longitude')}"
    elif otp_match:
        inbound_cat = "verification"
    elif upper in (
        "STOP",
        "UNSUBSCRIBE",
        "OPT OUT",
        "ACHA",
        "START",
        "SUBSCRIBE",
        "OPT IN",
        "ANZA",
        "HELP",
        "COMMANDS",
        "MENU",
        "MSAADA",
        *lang_sw_cmds,
        *lang_en_cmds,
        *lang_sheng_cmds,
        *lang_auto_cmds,
    ) or is_greeting_cmd:
        inbound_cat = "system"
    elif is_inspect_prompt:
        inbound_cat = "hive_alert"
    elif is_verdict_cmd:
        inbound_cat = "hive_alert"
        inbound_meta["verdict"] = verdict
    elif upper in ("BRIEF", "REPORT", "DAILY", "RIPOTI", "MUHTASARI"):
        inbound_cat = "daily_briefing"
    elif upper in ("STATUS", "HIVES", "HALI"):
        inbound_cat = "hive_alert"

    in_msg: Optional[Dict[str, Any]] = None
    if not _suppress_outbound_send:
        in_msg = await _insert_whatsapp_message(
            user_id=user_id,
            phone_e164=phone,
            direction="inbound",
            category=inbound_cat,
            body=inbound_body,
            provider=provider,
            status="received",
            provider_message_id=provider_message_id,
            metadata=inbound_meta,
            media_type=inbound_media_type,
            media_url=inbound_media_url,
            media_mime_type=inbound_media_mime,
            provider_media_id=inbound_provider_media_id,
        )

    reply_text = ""
    outbound_cat = inbound_cat
    ceba_provider: Optional[str] = None
    outbound_meta: Dict[str, Any] = {"verdict": verdict} if is_verdict_cmd else {}
    outbound_buttons: Optional[List[Dict[str, str]]] = None
    outbound_media_type = "text"
    outbound_media_analysis: Optional[Dict[str, Any]] = None
    media_transcript: Optional[str] = None
    media_analysis: Optional[Dict[str, Any]] = None
    media_fusion: Optional[Dict[str, Any]] = None
    media_escalated = False
    media_escalation_id: Optional[str] = None
    ctx: Optional[Dict[str, Any]] = None

    # 0-pre. Active mid-task coordinator question (routes plain-text/voice replies straight back to the waiting officer)
    _wf_text_res: Optional[Dict[str, Any]] = None
    if (
        (not media)
        and (not clean_interactive_id)
        and cleaned
        and upper
        not in ("STOP", "UNSUBSCRIBE", "OPT OUT", "ACHA", "START", "RESUME", "OPT IN", "ANZA", "HELP", "MSAADA", "STATUS", "HALI", "BRIEF")
    ):
        try:
            try:
                from api._ceba_workforce_bridge import handle_farmer_active_question_text_reply
            except ImportError:
                from _ceba_workforce_bridge import handle_farmer_active_question_text_reply  # type: ignore
            _wf_text_res = await handle_farmer_active_question_text_reply(
                farmer_id=user_id,
                text=cleaned,
                lang=lang,
            )
        except Exception as wf_txt_exc:
            logger.warning("Active workforce text reply routing failed: %s", wf_txt_exc)

    if _wf_text_res and _wf_text_res.get("handled"):
        reply_text = str(_wf_text_res.get("reply") or "Got it — sent back to your BeeYield coordinator.")
        outbound_cat = "workforce_ops"
        ceba_provider = "ceba_workforce"
        outbound_meta["workforce_reply"] = _wf_text_res
    # 0. Inbound Photo / Voice Note / Audio Scan (Dashboard-parity BeeVision / BeeSound + Fusion)
    elif media:
        ctx = await _load_user_whatsapp_context(user_id)
        hives_list = ctx.get("hives") or []
        primary_hive = hives_list[0] if hives_list else {}
        h_id = str(primary_hive.get("id") or "") or None
        h_name = str(primary_hive.get("hive_code") or primary_hive.get("nickname") or primary_hive.get("name") or "") or None

        reply_text, outbound_cat, ceba_provider, media_out_meta = await _analyze_whatsapp_media(
            media=media,
            provider=provider,
            lang=lang,
            caption=effective_text,
            user_id=user_id,
            hive_id=h_id,
            hive_name=h_name,
            ctx=ctx,
        )
        outbound_meta.update(media_out_meta)
        resolved_out_mtype = str(media_out_meta.get("media_type") or "").lower()
        outbound_media_type = resolved_out_mtype if resolved_out_mtype in ("image", "audio", "document") else "audio"
        outbound_media_analysis = media_out_meta.get("media_analysis_json")
        media_analysis = media_out_meta.get("analysis")
        media_fusion = media_out_meta.get("fusion")
        media_transcript = media_out_meta.get("transcript")
        media_escalated = bool(media_out_meta.get("escalated"))
        media_escalation_id = media_out_meta.get("escalation_id")
        if media_out_meta.get("media_type") == "image":
            dynamic_btns = media_out_meta.get("quick_reply_buttons") or (
                media_analysis.get("quick_reply_buttons")
                if isinstance(media_analysis, dict)
                else None
            )
            outbound_buttons = (
                list(dynamic_btns)
                if isinstance(dynamic_btns, list) and dynamic_btns
                else list(_IMAGE_DIAGNOSTIC_BUTTONS)
            )

        # Route voice-note transcripts seamlessly through process_inbound_whatsapp_message
        audio_kind = str(media_out_meta.get("audio_kind") or "").lower()
        if media_out_meta.get("media_type") == "audio" and media_transcript and audio_kind in ("voice_note", "mixed"):
            voice_turn = await process_inbound_whatsapp_message(
                phone_raw=phone,
                text=str(media_transcript),
                provider=provider,
                provider_message_id=None,
                _suppress_outbound_send=True,
            )
            voice_reply = str(voice_turn.get("reply") or "").strip()
            if voice_reply:
                if audio_kind == "voice_note":
                    reply_text = f'🎙️ _"{media_transcript}"_\n\n{voice_reply}'
                    outbound_cat = "voice_note"
                    ceba_provider = voice_turn.get("ceba_provider") or ceba_provider
                else:
                    reply_text = f'{reply_text}\n\n🎙️ _"{media_transcript}"_\n{voice_reply}'
                outbound_meta["voice_routed_category"] = voice_turn.get("category")
    # 0b. Inbound GPS Location Pin -> Live Open-Meteo weather & flight guidance
    elif isinstance(location, dict) and (location.get("latitude") is not None and location.get("longitude") is not None):
        lat = _to_float(location.get("latitude"))
        lon = _to_float(location.get("longitude"))
        wx: Optional[Dict[str, Any]] = None
        if lat is not None and lon is not None and (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0):
            wx = await _fetch_open_meteo_current(lat, lon)
        reply_text = _build_location_weather_reply(location, wx, lang)
        outbound_cat = "weather_alert"
        outbound_meta["location"] = location
        outbound_meta["weather"] = wx
    # 0c. Interactive Callback IDs (meta button_reply / list_reply / template quick_reply)
    elif clean_interactive_id and clean_interactive_id.startswith("task_ans:"):
        raw_iid = str(interactive_id or clean_interactive_id).strip()
        outbound_meta["interactive_id"] = clean_interactive_id
        outbound_meta["interactive_title"] = cleaned
        try:
            try:
                from api._ceba_workforce_bridge import handle_farmer_task_button_reply
            except ImportError:
                from _ceba_workforce_bridge import handle_farmer_task_button_reply  # type: ignore
            wf_res = await handle_farmer_task_button_reply(
                farmer_id=user_id,
                raw_interactive_id=raw_iid,
                lang=lang,
            )
        except Exception as wf_exc:
            logger.warning("Farmer TASK_ANS callback failed: %s", wf_exc)
            wf_res = None
        reply_text = str((wf_res or {}).get("reply") or "Thank you! Your reply was sent to our BeeYield coordinator.")
        outbound_cat = "workforce_ops"
        ceba_provider = "ceba_workforce"
        outbound_meta["workforce_reply"] = wf_res
    elif clean_interactive_id and clean_interactive_id.startswith(
        ("triage_swarm_ok:", "triage_abscond_ok:", "triage_false_alarm:")
    ):
        raw_iid = str(interactive_id or clean_interactive_id).strip()
        prefix, _, target_ref = raw_iid.partition(":")
        prefix_low = prefix.strip().lower()
        ref_id = target_ref.strip() or None
        outbound_meta["interactive_id"] = clean_interactive_id
        outbound_meta["interactive_title"] = cleaned
        if prefix_low == "triage_swarm_ok":
            triage_verdict = "swarm_confirmed"
            triage_label = "Swarming"
            reply_text = (
                "✅ Asante! *Kugawanyika kwa kundi (Swarm)* kumerekodiwa. "
                "Tumeweka kumbukumbu ya kugawa mzinga/mtego wa nyuki (swarm-trap) kuboresha CEBA AI."
                if lang == "sw"
                else (
                    "✅ Thank you! *Reproductive swarm confirmed* — split / swarm-trap event logged "
                    "to calibrate CEBA AI."
                )
            )
        elif prefix_low == "triage_abscond_ok":
            triage_verdict = "abscond_confirmed"
            triage_label = "Stressed"
            reply_text = (
                "✅ Asante! *Kuhama kwa nyuki kwa msongo (Absconding)* kumerekodiwa. "
                "Kagua siafu, joto, nondo, au ukame karibu na mzinga."
                if lang == "sw"
                else (
                    "✅ Thank you! *Stress absconding confirmed* and logged. "
                    "Check hive surroundings for ants, heat stress, pests, or forage dearth."
                )
            )
        else:
            triage_verdict = "false_alarm"
            triage_label = "Healthy"
            reply_text = (
                "✅ Asante! *Tahadhari ya uongo (False Alarm)* imerekodiwa kuboresha usahihi wa CEBA AI."
                if lang == "sw"
                else "✅ Thank you! *False alarm* logged to improve CEBA AI accuracy."
            )
        outbound_meta["verdict"] = triage_verdict
        if ref_id:
            outbound_meta["triage_ref_id"] = ref_id
        try:
            try:
                from api._active_learning_edge import _is_valid_uuid, record_whatsapp_triage_verdict
            except ImportError:
                from _active_learning_edge import _is_valid_uuid, record_whatsapp_triage_verdict  # type: ignore
            triage_decision_id = ref_id if (ref_id and _is_valid_uuid(ref_id)) else None
            triage_receipt = await record_whatsapp_triage_verdict(
                user_id=user_id,
                phone=phone,
                verdict=triage_verdict,
                decision_id=triage_decision_id,
                sample_id=ref_id,
                has_acoustic=(triage_verdict in ("swarm_confirmed", "abscond_confirmed")),
                verified_label=triage_label,
                notes=cleaned or raw_iid,
            )
            outbound_meta["triage_persistence"] = triage_receipt
        except Exception as triage_exc:
            logger.warning("WhatsApp triage verdict persistence failed: %s", triage_exc)
            outbound_meta["triage_persistence"] = {"ok": False, "error": type(triage_exc).__name__}
        outbound_cat = "hive_alert"
        ceba_provider = "active_learning_triage"
    elif clean_interactive_id and clean_interactive_id.startswith(
        ("shadow_approve:", "shadow_false_pos:")
    ):
        outbound_meta["interactive_id"] = clean_interactive_id
        outbound_meta["interactive_title"] = cleaned
        try:
            try:
                from api._ceba_watchdog import handle_shadow_mode_officer_callback
            except ImportError:
                from _ceba_watchdog import handle_shadow_mode_officer_callback  # type: ignore
            cb_res = await handle_shadow_mode_officer_callback(
                phone,
                str(interactive_id or clean_interactive_id).strip(),
            )
            reply_text = str(cb_res.get("reply") or "Shadow alert action processed.")
            outbound_cat = "hive_alert"
            ceba_provider = "ceba_watchdog"
            outbound_meta["shadow_callback"] = cb_res
        except Exception as cb_exc:
            logger.warning("Shadow officer callback failed: %s", cb_exc)
            reply_text = "⚠️ Could not verify shadow alert action right now."
            outbound_cat = "hive_alert"
            ceba_provider = "ceba_watchdog"
    elif clean_interactive_id and clean_interactive_id.startswith(
        ("wd_full_metrics:", "wd_log_inspection:", "wd_call_officer:")
    ):
        outbound_meta["interactive_id"] = clean_interactive_id
        outbound_meta["interactive_title"] = cleaned
        try:
            try:
                from api._ceba_watchdog import handle_watchdog_button_action
            except ImportError:
                from _ceba_watchdog import handle_watchdog_button_action  # type: ignore
            wd_res = await handle_watchdog_button_action(
                user_id,
                str(interactive_id or clean_interactive_id).strip(),
                channel="whatsapp",
            )
            reply_text = str(wd_res.get("reply") or "✅ Watchdog action completed.")
            outbound_cat = "hive_alert"
            ceba_provider = "ceba_watchdog"
            outbound_meta["watchdog_action"] = wd_res
        except Exception as wd_exc:
            logger.warning("Watchdog interactive button failed: %s", wd_exc)
            reply_text = "⚠️ Could not run Watchdog action right now. Please try again."
            outbound_cat = "hive_alert"
    elif clean_interactive_id in (
        "btn_hive_status",
        "view_hives",
        "hive_status",
        "hive_summary",
        "hive_details",
        "btn_log_inspection",
        "log_inspection",
        "log_done",
        "btn_escalate_agronomist",
        "escalate_agronomist",
        "btn_snooze_24h",
        "snooze_24h",
        "mute_24h",
        "confirm_kweli",
        "confirm_alert",
        "deny_hapana",
        "false_alarm",
        "hd_resend_guide",
    ):
        outbound_meta["interactive_id"] = clean_interactive_id
        outbound_meta["interactive_title"] = cleaned
        if clean_interactive_id in ("btn_hive_status", "view_hives", "hive_status", "hive_summary", "hive_details"):
            ctx = await _load_user_whatsapp_context(user_id)
            reply_text = _build_user_daily_briefing_text(ctx, language=lang, category="hive_alert")
            outbound_cat = "hive_alert"
        elif clean_interactive_id in ("btn_log_inspection", "log_inspection", "log_done"):
            if lang == "sw":
                reply_text = (
                    "📝 Tayari kurekodi ukaguzi! Jibu kwa mfano:\n"
                    "_Log inspection for <MSINGI/HIVE>: healthy, queen seen, 0 varroa_"
                )
            elif lang == "sheng":
                reply_text = (
                    "📝 Sawa! Tuma details za inspection kama:\n"
                    "_Log inspection for <HIVE>: healthy, queen seen, 0 varroa_"
                )
            else:
                reply_text = (
                    "📝 Ready to log your hive inspection! Reply with:\n"
                    "_Log inspection for <HIVE>: healthy, queen seen, 0 varroa_"
                )
            outbound_cat = "ceba_chat"
            outbound_meta["interactive_action"] = "log_inspection"
        elif clean_interactive_id in ("btn_escalate_agronomist", "escalate_agronomist"):
            ctx = await _load_user_whatsapp_context(user_id)
            hives_list = ctx.get("hives") or []
            primary_h = hives_list[0] if hives_list else {}
            try:
                try:
                    from api._ceba_agent_tools import execute_agent_tool
                except ImportError:
                    from _ceba_agent_tools import execute_agent_tool  # type: ignore
                esc_out = await execute_agent_tool(
                    user_id,
                    "escalate_to_agronomist",
                    {
                        "hive_id": primary_h.get("id"),
                        "hive_name": primary_h.get("hive_code") or primary_h.get("nickname"),
                        "reason": f"Farmer tapped '{cleaned or clean_interactive_id}' on WhatsApp requesting agronomist follow-up.",
                        "severity": "high",
                    },
                    channel="whatsapp",
                    ctx=ctx,
                    lang=lang,
                )
                reply_text = str(esc_out.get("reply") or "🚨 Escalated to BeeYield field agronomist.")
                if isinstance(esc_out.get("result"), dict):
                    media_escalated = True
                    media_escalation_id = str(esc_out["result"].get("id") or "") or None
                    outbound_meta["escalation_id"] = media_escalation_id
            except Exception as exc:
                logger.warning("Interactive escalate_to_agronomist failed: %s", exc)
                reply_text = "🚨 Your request has been queued for a BeeYield field agronomist."
            outbound_cat = "agronomist_escalation"
            ceba_provider = "ceba_agent_tools"
            outbound_meta["agent_action"] = True
            outbound_meta["tool_name"] = "escalate_to_agronomist"
        elif clean_interactive_id in ("btn_snooze_24h", "snooze_24h", "mute_24h"):
            snooze_until = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
            outbound_meta["snoozed_until"] = snooze_until
            if lang == "sw":
                reply_text = "🔕 Arifa za kawaida zimesitishwa kwa saa 24. Jibu *ANZA* wakati wowote kuwasha mapema."
            elif lang == "sheng":
                reply_text = "🔕 Alerts zimesnooziwa kwa 24h. Tuma *START* anytime kuzirudisha mapema."
            else:
                reply_text = "🔕 Non-critical alerts snoozed for 24 hours. Reply *START* anytime to resume earlier."
            outbound_cat = "system"
        elif clean_interactive_id == "hd_resend_guide":
            reply_text = _hd_resend_guide_text(lang)
            outbound_cat = "system"
            ceba_provider = "system"
            outbound_meta["interactive_action"] = "hd_resend_guide"
        elif clean_interactive_id in ("confirm_kweli", "confirm_alert"):
            outbound_meta["verdict"] = "confirmed"
            try:
                try:
                    from api._active_learning_edge import record_whatsapp_triage_verdict
                except ImportError:
                    from _active_learning_edge import record_whatsapp_triage_verdict  # type: ignore
                outbound_meta["triage_persistence"] = await record_whatsapp_triage_verdict(
                    user_id=user_id,
                    phone=phone,
                    verdict="confirmed",
                    notes=cleaned or clean_interactive_id,
                )
            except Exception as triage_exc:
                logger.warning("WhatsApp confirm_kweli triage persistence failed: %s", triage_exc)
                outbound_meta["triage_persistence"] = {"ok": False, "error": type(triage_exc).__name__}
            reply_text = (
                "✅ Asante! Jibu lako (*Kweli*) limehifadhiwa kuboresha CEBA AI."
                if lang == "sw"
                else "✅ Thank you! Ground-truth verdict recorded (*confirmed*) for CEBA AI calibration."
            )
            outbound_cat = "hive_alert"
        else:
            outbound_meta["verdict"] = "false_alarm"
            try:
                try:
                    from api._active_learning_edge import record_whatsapp_triage_verdict
                except ImportError:
                    from _active_learning_edge import record_whatsapp_triage_verdict  # type: ignore
                outbound_meta["triage_persistence"] = await record_whatsapp_triage_verdict(
                    user_id=user_id,
                    phone=phone,
                    verdict="false_alarm",
                    notes=cleaned or clean_interactive_id,
                )
            except Exception as triage_exc:
                logger.warning("WhatsApp false_alarm triage persistence failed: %s", triage_exc)
                outbound_meta["triage_persistence"] = {"ok": False, "error": type(triage_exc).__name__}
            reply_text = (
                "✅ Asante! Jibu lako (*Sio Kweli*) limehifadhiwa kuboresha CEBA AI."
                if lang == "sw"
                else "✅ Thank you! Ground-truth verdict recorded (*false_alarm*) for CEBA AI calibration."
            )
            outbound_cat = "hive_alert"
    # 1. Language Switch Commands (LUGHA SW / LUGHA EN / LUGHA SHENG / LUGHA AUTO)
    elif upper in lang_sw_cmds:
        await _upsert_user_settings(user_id, {"preferred_language": "sw"})
        reply_text = (
            "✅ Lugha ya BeeYield WhatsApp imewekwa kuwa *Kiswahili*! "
            "Jibu *MSAADA* kuona amri zote, *HALI* kwa mizinga, au *MUHTASARI* kwa ripoti ya leo."
        )
        outbound_cat = "system"
        outbound_meta["preferred_language"] = "sw"
    elif upper in lang_en_cmds:
        await _upsert_user_settings(user_id, {"preferred_language": "en"})
        reply_text = (
            "✅ BeeYield WhatsApp language set to *English*! "
            "Reply *HELP* for all commands, *STATUS* for hives, or *BRIEF* for today's report."
        )
        outbound_cat = "system"
        outbound_meta["preferred_language"] = "en"
    elif upper in lang_sheng_cmds:
        await _upsert_user_settings(user_id, {"preferred_language": "sheng"})
        reply_text = (
            "✅ Sawa! Lugha ya BeeYield WhatsApp imewekwa *Sheng*! "
            "Tuma *STATUS* kucheki mizinga, *BRIEF* ya leo, ama tuma picha/voice note ya hive."
        )
        outbound_cat = "system"
        outbound_meta["preferred_language"] = "sheng"
    elif upper in lang_auto_cmds:
        await _upsert_user_settings(user_id, {"preferred_language": "auto"})
        reply_text = (
            "✅ Lugha imewekwa kuwa *Otomatiki (Auto)* — CEBA AI itajibu kwa lugha utakayotumia."
            if lang == "sw"
            else "✅ Language set to *Auto* — CEBA AI will automatically match English, Kiswahili, or Sheng."
        )
        outbound_cat = "system"
        outbound_meta["preferred_language"] = "auto"
    elif is_greeting_cmd:
        reply_text = _onboarding_help_text(lang)
        outbound_buttons = _onboarding_menu_buttons(lang)
        outbound_cat = "system"
        ceba_provider = "system"
    elif is_inspect_prompt:
        reply_text = (
            "🪴 Tuma ukaguzi kama: *Andika ukaguzi wa KIB-001: nzuri, malkia ameonekana, 0 varroa*"
            if lang == "sw"
            else "🪴 Reply with: *Log inspection for KIB-001: healthy, queen seen, 0 varroa*"
        )
        outbound_cat = "hive_alert"
        ceba_provider = "system"
    # 2. Opt-out / Opt-in
    elif upper in ("STOP", "UNSUBSCRIBE", "OPT OUT", "ACHA"):
        cmd_lang = "sw" if upper == "ACHA" else lang
        await _upsert_user_settings(user_id, {"enabled": False})
        reply_text = (
            "Umesitisha arifa za BeeYield WhatsApp. Jibu *ANZA* au *START* wakati wowote kuwasha tena."
            if cmd_lang == "sw"
            else "You have been unsubscribed from BeeYield WhatsApp notifications. Reply *START* anytime to re-enable."
        )
        outbound_cat = "system"
    elif upper in ("START", "SUBSCRIBE", "OPT IN", "ANZA"):
        cmd_lang = "sw" if upper == "ANZA" else lang
        await _upsert_user_settings(user_id, {"enabled": True})
        reply_text = (
            "Arifa za BeeYield WhatsApp zimewashwa tena! Jibu *MUHTASARI* kupata ripoti ya leo au *MSAADA* kwa amri."
            if cmd_lang == "sw"
            else "BeeYield WhatsApp notifications are now enabled! Reply *BRIEF* for today's report or *HELP* for commands."
        )
        outbound_cat = "system"
    # 3. HELP / MSAADA
    elif upper in ("HELP", "COMMANDS", "MENU", "MSAADA"):
        cmd_lang = "sw" if upper == "MSAADA" else lang
        reply_text = _build_whatsapp_help_text(language=cmd_lang)
        outbound_buttons = _onboarding_menu_buttons(cmd_lang)
        outbound_cat = "system"
    # 4. 6-digit OTP verification (accepts BOTH sha256(user_id:code) and sha256(user_id:whatsapp:code))
    elif otp_match:
        code = otp_match.group(1)
        expected_hash = settings.get("verification_code_hash") or ""
        expires_raw = settings.get("verification_expires_at")
        not_expired = False
        if expires_raw:
            try:
                exp_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
                not_expired = exp_dt > datetime.now(timezone.utc)
            except ValueError:
                not_expired = False
        if expected_hash and not_expired and _verify_otp_hash(expected_hash, user_id, code, channel="whatsapp"):
            await _upsert_user_settings(
                user_id,
                {
                    "phone_verified": True,
                    "enabled": True,
                    "verification_code_hash": None,
                    "verification_expires_at": None,
                },
            )
            reply_text = (
                "✅ Nambari yako ya WhatsApp imethibitishwa na kuwashwa kwenye BeeYield!"
                if lang == "sw"
                else "✅ Your WhatsApp number is verified and enabled on BeeYield!"
            )
        else:
            reply_text = (
                "❌ Msimbo wa uthibitisho si sahihi au muda wake umeisha. Omba msimbo mpya kwenye dashibodi."
                if lang == "sw"
                else "❌ Invalid or expired verification code. Request a new code from your BeeYield Dashboard."
            )
        outbound_cat = "verification"
    # 5. 1/Kweli or 2/Sio Kweli ground-truth verdicts
    elif is_verdict_cmd:
        try:
            try:
                from api._active_learning_edge import record_whatsapp_triage_verdict
            except ImportError:
                from _active_learning_edge import record_whatsapp_triage_verdict  # type: ignore
            outbound_meta["triage_persistence"] = await record_whatsapp_triage_verdict(
                user_id=user_id,
                phone=phone,
                verdict=verdict,
                notes=cleaned,
            )
        except Exception as triage_exc:
            logger.warning("WhatsApp text verdict triage persistence failed: %s", triage_exc)
            outbound_meta["triage_persistence"] = {"ok": False, "error": type(triage_exc).__name__}
        reply_text = (
            f"✅ Asante! Jibu lako (*{'Kweli' if verdict == 'confirmed' else 'Sio Kweli'}*) limehifadhiwa kuboresha CEBA AI."
            if lang == "sw"
            else f"✅ Thank you! Ground-truth verdict recorded (*{verdict}*) for CEBA AI calibration."
        )
        outbound_cat = "hive_alert"
    # 6. BRIEF / REPORT / DAILY / RIPOTI / MUHTASARI
    elif upper in ("BRIEF", "REPORT", "DAILY", "RIPOTI", "MUHTASARI"):
        cmd_lang = "sw" if upper in ("MUHTASARI", "RIPOTI") else lang
        ctx = await _load_user_whatsapp_context(user_id)
        reply_text = _build_user_daily_briefing_text(ctx, language=cmd_lang, category="daily_briefing")
        outbound_cat = "daily_briefing"
    # 7. STATUS / HIVES / HALI
    elif upper in ("STATUS", "HIVES", "HALI"):
        cmd_lang = "sw" if upper == "HALI" else lang
        ctx = await _load_user_whatsapp_context(user_id)
        reply_text = _build_user_daily_briefing_text(ctx, language=cmd_lang, category="hive_alert")
        outbound_cat = "hive_alert"
    # 8. KUMBUSHA ... / REMIND ... (Swahili & English reminder / automation command)
    elif kumbusha_match:
        cmd_kw = kumbusha_match.group(1).upper()
        cmd_lang = "sw" if cmd_kw.startswith("KUMBUSHA") else lang
        rem_body = kumbusha_match.group(2).strip()
        rem_low = rem_body.lower()
        is_automation = any(
            k in rem_low
            for k in ("kila ", "every ", "wakati ", "when ", "upepo", "joto", "mvua", "ndvi", "kila asubuhi", "kila siku")
        )
        ctx = await _load_user_whatsapp_context(user_id)
        tool_used = "manage_recipe" if is_automation else "create_task"
        tool_out: Optional[Dict[str, Any]] = None
        try:
            try:
                from api._ceba_agent_tools import _parse_due_date, execute_agent_tool
            except ImportError:
                from _ceba_agent_tools import _parse_due_date, execute_agent_tool  # type: ignore
            if is_automation:
                tool_out = await execute_agent_tool(
                    user_id,
                    "manage_recipe",
                    {"action": "create", "natural_language_rule": rem_body},
                    channel="whatsapp",
                    ctx=ctx,
                    lang=cmd_lang,
                )
            else:
                due_hint = (
                    "tomorrow"
                    if ("kesho" in rem_low or "tomorrow" in rem_low)
                    else ("today" if ("leo" in rem_low or "today" in rem_low) else None)
                )
                tool_out = await execute_agent_tool(
                    user_id,
                    "create_task",
                    {"title": rem_body, "due_date": _parse_due_date(due_hint, rem_body)},
                    channel="whatsapp",
                    ctx=ctx,
                    lang=cmd_lang,
                )
        except Exception as exc:
            logger.warning("KUMBUSHA/REMIND tool execution failed: %s", exc)
            tool_out = None

        if tool_out and tool_out.get("reply") and (cmd_lang != "sw" or _detect_language(str(tool_out.get("reply"))) == "sw"):
            reply_text = str(tool_out["reply"])
        elif is_automation:
            reply_text = (
                f"⏰ Nimeunda otomatiki/kikumbusho cha CEBA AI: *{rem_body}*"
                if cmd_lang == "sw"
                else f"⏰ Created CEBA AI automation/reminder: *{rem_body}*"
            )
        else:
            reply_text = (
                f"⏰ Nimehifadhi kikumbusho chako: *{rem_body}*"
                if cmd_lang == "sw"
                else f"⏰ Reminder saved: *{rem_body}*"
            )
        outbound_cat = "ceba_chat"
        ceba_provider = "ceba_agent_tools"
        outbound_meta["agent_action"] = True
        outbound_meta["tool_name"] = tool_used
        outbound_meta["tool_status"] = (tool_out or {}).get("status", "ok")
    # 9. KUMBUKA ... / REMEMBER ... (Swahili & English persistent memory command)
    elif kumbuka_match:
        cmd_kw = kumbuka_match.group(1).upper()
        cmd_lang = "sw" if cmd_kw.startswith("KUMBUKA") else lang
        fact_body = kumbuka_match.group(2).strip()
        saved_mem: Optional[Dict[str, Any]] = None
        try:
            try:
                from api._ceba_memory import _slugify_key, upsert_memory
            except ImportError:
                from _ceba_memory import _slugify_key, upsert_memory  # type: ignore
            saved_mem = await upsert_memory(
                user_id,
                memory_key=_slugify_key(fact_body, prefix="fact"),
                content=fact_body,
                category="apiary_fact",
                source_channel="whatsapp",
                is_pinned=False,
                confidence=0.95,
            )
        except Exception as exc:
            logger.warning("KUMBUKA/REMEMBER upsert_memory failed: %s", exc)
            saved_mem = None
        reply_text = (
            f"🧠 Nimekumbuka na kuhifadhi kwenye kumbukumbu ya CEBA AI: *{fact_body}*"
            if cmd_lang == "sw"
            else f"🧠 Remembered and saved to CEBA AI memory: *{fact_body}*"
        )
        outbound_cat = "ceba_chat"
        ceba_provider = "ceba_agent_tools"
        outbound_meta["agent_action"] = True
        outbound_meta["tool_name"] = "manage_memory"
        outbound_meta["memory_id"] = (saved_mem or {}).get("id")
    # 10. Natural-language CEBA AI question
    else:
        if settings.get("ceba_chat_enabled") is False:
            reply_text = (
                "Gumzo la CEBA AI limezimwa katika mipangilio yako ya WhatsApp. Liwashe kwenye dashibodi."
                if lang == "sw"
                else "CEBA AI WhatsApp chat is disabled in your settings. Enable it in your BeeYield Dashboard."
            )
            outbound_cat = "system"
        else:
            ctx = await _load_user_whatsapp_context(user_id)
            try:
                try:
                    from api._ceba_agent_tools import detect_and_execute_agent_turn
                    from api._ceba_memory import extract_memory_candidates, retrieve_relevant_memories, upsert_memory
                except ImportError:
                    from _ceba_agent_tools import detect_and_execute_agent_turn  # type: ignore
                    from _ceba_memory import extract_memory_candidates, retrieve_relevant_memories, upsert_memory  # type: ignore
            except Exception:
                detect_and_execute_agent_turn = None  # type: ignore
                extract_memory_candidates = None  # type: ignore
                retrieve_relevant_memories = None  # type: ignore
                upsert_memory = None  # type: ignore

            agent_res: Optional[Dict[str, Any]] = None
            if detect_and_execute_agent_turn is not None:
                agent_res = await detect_and_execute_agent_turn(user_id, cleaned, "whatsapp", ctx, lang=lang)

            if agent_res and agent_res.get("handled"):
                raw_agent_reply = str(agent_res.get("reply") or "")
                chunks = format_for_whatsapp(raw_agent_reply)
                reply_text = "\n\n".join(chunks) if chunks else raw_agent_reply
                outbound_cat = "ceba_chat"
                ceba_provider = "ceba_agent_tools"
                outbound_meta["agent_action"] = True
                outbound_meta["tool_name"] = agent_res.get("tool_name")
                outbound_meta["tool_status"] = agent_res.get("status")
            else:
                # Meta 2026 Domain Guardrail BEFORE calling _beegpt LLM
                domain_check = (
                    _media_pipe.check_meta_2026_domain_scope(cleaned, language=str(settings.get("preferred_language") or "auto"))
                    if _media_pipe is not None
                    else {"in_scope": True}
                )
                if not domain_check.get("in_scope"):
                    reply_text = str(
                        domain_check.get("refusal_reply")
                        or "I am BeeYield CEBA, your beekeeping and apiary assistant."
                    )
                    outbound_cat = "system"
                    ceba_provider = "meta_2026_domain_guardrail"
                    outbound_meta["domain_guardrail"] = domain_check.get("reason")
                else:
                    if extract_memory_candidates is not None and upsert_memory is not None:
                        for cand in extract_memory_candidates(cleaned):
                            await upsert_memory(
                                user_id,
                                memory_key=cand["memory_key"],
                                content=cand["content"],
                                category=cand["category"],
                                source_channel="whatsapp",
                                is_pinned=bool(cand.get("is_pinned")),
                                confidence=float(cand.get("confidence", 0.95)),
                            )
                    if retrieve_relevant_memories is not None:
                        ctx["memories"] = await retrieve_relevant_memories(user_id, cleaned, limit=12)

                    recent = await _list_user_messages(user_id, limit=6)
                    history = [
                        {
                            "role": "user" if m.get("direction") == "inbound" else "assistant",
                            "content": str(m.get("body") or ""),
                        }
                        for m in reversed(recent)
                        if m.get("body")
                    ]
                    if not history or history[-1].get("content") != cleaned:
                        history.append({"role": "user", "content": cleaned})
                    raw_reply, ceba_provider = await generate_beegpt_completion(
                        {
                            "messages": history[-6:],
                            "promptVariant": "whatsapp_concise",
                            "language": lang,
                            "telemetryContext": ctx,
                        }
                    )
                    chunks = format_for_whatsapp(raw_reply)
                    reply_text = "\n\n".join(chunks) if chunks else raw_reply
                    outbound_cat = "ceba_chat"

    linked_overlay_bytes = outbound_meta.pop("overlay_image_bytes", None)
    linked_overlay_mime = str(outbound_meta.get("overlay_mime_type") or "image/jpeg")
    linked_overlay_caption = str(outbound_meta.get("overlay_caption") or "")
    resolved_sensors_connected = bool((ctx or {}).get("sensors_connected", False))
    if _suppress_outbound_send:
        return {
            "ok": True,
            "linked": True,
            "user_id": user_id,
            "category": outbound_cat,
            "ceba_provider": ceba_provider,
            "reply": reply_text,
            "metadata": outbound_meta,
            "sensors_connected": resolved_sensors_connected,
        }

    if linked_overlay_bytes:
        reply_text = await _dispatch_whatsapp_overlay_image(
            phone=phone,
            overlay_bytes=linked_overlay_bytes,
            overlay_mime=linked_overlay_mime,
            overlay_caption=linked_overlay_caption,
            lang=lang,
            provider=provider,
            reply_text=reply_text,
            meta_dict=outbound_meta,
            overlay_url=outbound_meta.get("overlay_public_url"),
        )
    if outbound_buttons:
        delivery = await send_whatsapp_interactive_buttons(phone, reply_text, outbound_buttons)
    else:
        delivery = await send_whatsapp_text(phone, reply_text)
    await _upsert_user_settings(user_id, {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
    out_msg = await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
        direction="outbound",
        category=outbound_cat,
        body=reply_text,
        provider=str(delivery.get("provider") or provider),
        status=str(delivery.get("status") or "dry_run"),
        provider_message_id=delivery.get("provider_message_id"),
        ceba_provider=ceba_provider,
        metadata=outbound_meta,
        media_type=outbound_media_type,
        media_analysis_json=outbound_media_analysis,
    )
    synced_conv_id: Optional[str] = None
    if inbound_cat != "verification" and outbound_cat != "verification":
        try:
            if media_transcript:
                sync_prompt = f'{inbound_body}\n🎙️ "{media_transcript}"' if inbound_body else f"🎙️ {media_transcript}"
            else:
                sync_prompt = inbound_body
            sync_res = await sync_whatsapp_turn_to_ceba_history(
                user_id=user_id,
                user_prompt=sync_prompt,
                assistant_reply=reply_text,
                channel="whatsapp",
                category=outbound_cat,
                media_type=inbound_media_type,
                metadata=outbound_meta,
                inbound_external_id=f"wa:{in_msg['id']}" if isinstance(in_msg, dict) and in_msg.get("id") else None,
                outbound_external_id=f"wa:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
            )
            if sync_res:
                synced_conv_id = sync_res.get("conversation_id")
        except Exception as exc:
            logger.warning("process_inbound_whatsapp_message history sync failed for %s: %s", user_id, exc)
    result_payload: Dict[str, Any] = {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": outbound_cat,
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        **({"buttons": outbound_buttons} if outbound_buttons else {}),
        "delivery": delivery,
        "message_id": out_msg["id"],
        "conversation_id": synced_conv_id,
        "metadata": outbound_meta,
        **({"overlay_sent": outbound_meta["overlay_sent"]} if "overlay_sent" in outbound_meta else {}),
        **({"overlay_media_id": outbound_meta["overlay_media_id"]} if "overlay_media_id" in outbound_meta else {}),
        **({"overlay_error": outbound_meta["overlay_error"]} if "overlay_error" in outbound_meta else {}),
        **({"bee_count": outbound_meta["bee_count"]} if "bee_count" in outbound_meta else {}),
        **({"total_bees": outbound_meta["total_bees"]} if "total_bees" in outbound_meta else {}),
        "sensors_connected": resolved_sensors_connected,
    }
    if outbound_buttons:
        result_payload["quick_reply_buttons"] = outbound_buttons
    if media_analysis is not None:
        result_payload["analysis"] = media_analysis
    if media_fusion is not None:
        result_payload["fusion"] = media_fusion
    if media_transcript is not None:
        result_payload["transcript"] = media_transcript
    if media_escalated:
        result_payload["escalated"] = True
        result_payload["escalation_id"] = media_escalation_id
    return result_payload


def _in_quiet_hours(settings: Dict[str, Any], utc_hour: int) -> bool:
    start = settings.get("quiet_hours_start")
    end = settings.get("quiet_hours_end")
    if start is None or end is None:
        return False
    try:
        s_hr = int(start)
        e_hr = int(end)
    except (TypeError, ValueError):
        return False
    if s_hr == e_hr:
        return False
    if s_hr < e_hr:
        return s_hr <= utc_hour < e_hr
    return utc_hour >= s_hr or utc_hour < e_hr


def register_whatsapp_ceba_routes(app: FastAPI) -> None:
    """Register all 11 WhatsApp webhook, settings, verification, send, CEBA test, messages & cron routes."""

    @app.get("/api/v1/whatsapp/public-info")
    @app.get("/api/v1/whatsapp/public-info/")
    async def get_whatsapp_public_info(request: Request):
        cors = strict_cors_headers(request)
        info = _get_bot_whatsapp_info()
        return JSONResponse(
            content={
                **info,
                "provider_status": detect_whatsapp_provider(),
            },
            headers=cors,
        )

    @app.get("/api/v1/whatsapp/contact.vcf")
    @app.get("/api/v1/whatsapp/contact.vcf/")
    async def download_ceba_vcard(request: Request):
        cors = strict_cors_headers(request)
        vcard = _build_ceba_vcard_text()
        headers = {
            **cors,
            "Content-Disposition": 'attachment; filename="CEBA-AI-BeeYield.vcf"',
            "Cache-Control": "public, max-age=300",
        }
        return Response(content=vcard, media_type="text/vcard; charset=utf-8", headers=headers)

    @app.post("/api/v1/whatsapp/connect-link")
    @app.post("/api/v1/whatsapp/connect-link/")
    async def create_whatsapp_connect_link(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"wa_connect_link:{uid}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Too many link requests. Try again shortly."}, headers=cors)

        token_rec = await _store_connect_token(uid, ttl_minutes=15)
        prefilled = f"CONNECT {token_rec['token']}"
        info = _get_bot_whatsapp_info(prefilled_text=prefilled)
        return JSONResponse(
            content={
                "token": token_rec["token"],
                "expires_at": token_rec["expires_at"],
                "prefilled_text": prefilled,
                "wa_me_url": info["wa_me_url"],
                "bot_phone_e164": info["bot_phone_e164"],
                "bot_configured": info["bot_configured"],
                "vcard_url": info["vcard_url"],
                "provider_status": detect_whatsapp_provider(),
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/public-start")
    @app.post("/api/v1/whatsapp/public-start/")
    async def public_start_whatsapp_on_phone(request: Request):
        cors = strict_cors_headers(request)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        raw_phone = str(body.get("phone") or body.get("phone_e164") or "").strip()
        phone = normalize_whatsapp_phone(raw_phone)
        if not phone:
            return JSONResponse(
                status_code=400,
                content={"error": "Enter a valid WhatsApp number (e.g. 0712345678 or +254712345678)"},
                headers=cors,
            )

        client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "") or "anon").split(",")[0].strip()
        if not check_rate_limit(f"wa_pub_start_ip:{client_ip}", max_requests=3, window_seconds=3600):
            return JSONResponse(status_code=429, content={"error": "Too many requests from this connection. Please try again in an hour."}, headers=cors)
        if not check_rate_limit(f"wa_pub_start_phone:{phone}", max_requests=2, window_seconds=86400):
            return JSONResponse(status_code=429, content={"error": "We already sent a WhatsApp starter to this number today. Open WhatsApp or tap the direct chat button."}, headers=cors)

        name = str(body.get("name") or "").strip()[:60] or None
        county = str(body.get("county") or body.get("location") or "").strip()[:80] or None
        sandbox_summary = str(body.get("sandbox_summary") or "").strip()[:400] or None
        lang = str(body.get("language") or "auto").strip().lower()
        if lang not in _VALID_LANGUAGES:
            lang = "auto"

        resolved_lang = "sw" if lang == "sw" else "en"
        now_iso = datetime.now(timezone.utc).isoformat()
        await _upsert_guest_farmer(
            phone,
            {
                "display_name": name,
                "county_or_location": county,
                "preferred_language": lang,
                "onboarding_step": "asked_farm_details",
                "last_outbound_at": now_iso,
            },
        )
        welcome_text = _build_poke_guest_welcome(lang=resolved_lang, name=name, county=county)
        if sandbox_summary:
            prefix = "Your BeeYield Web Sandbox Result:" if resolved_lang != "sw" else "Matokeo ya Jaribio lako la BeeYield:"
            welcome_text = f"{welcome_text}\n\n*{prefix}*\n{sandbox_summary}"
        delivery = await send_whatsapp_text(phone, welcome_text)
        info = _get_bot_whatsapp_info(prefilled_text="Hi CEBA, connect my apiary")
        return JSONResponse(
            content={
                "ok": True,
                "phone_e164": phone,
                "delivery": delivery,
                "preview_message": welcome_text,
                "wa_me_url": info["wa_me_url"],
                "vcard_url": info["vcard_url"],
                "bot_configured": info["bot_configured"],
                "provider_status": detect_whatsapp_provider(),
            },
            headers=cors,
        )

    @app.get("/api/v1/whatsapp/webhook")
    @app.get("/api/v1/whatsapp/webhook/")
    async def whatsapp_webhook_verify(request: Request):
        mode = (request.query_params.get("hub.mode") or "").strip()
        token = (request.query_params.get("hub.verify_token") or "").strip()
        challenge = request.query_params.get("hub.challenge") or ""
        expected_token = (os.environ.get("WHATSAPP_VERIFY_TOKEN") or "").strip()
        if mode == "subscribe" and expected_token and token and hmac.compare_digest(token, expected_token):
            return PlainTextResponse(content=challenge, status_code=200)
        return JSONResponse(status_code=403, content={"error": "Webhook verification failed"})

    @app.post("/api/v1/whatsapp/webhook")
    @app.post("/api/v1/whatsapp/webhook/")
    async def whatsapp_webhook_inbound(request: Request):
        raw_body = await request.body()
        sig = request.headers.get("X-Hub-Signature-256") or request.headers.get("x-hub-signature-256") or ""
        if not verify_meta_signature(raw_body, sig):
            return JSONResponse(status_code=401, content={"error": "Invalid webhook signature"})

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON payload"})
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"})

        processed: List[Dict[str, Any]] = []
        status_updates: List[Dict[str, Any]] = []
        for entry in payload.get("entry") or []:
            if not isinstance(entry, dict):
                continue
            for change in entry.get("changes") or []:
                if not isinstance(change, dict):
                    continue
                value = change.get("value") or {}
                # 1. Process Meta delivery/read/failed status receipts
                for st in value.get("statuses") or []:
                    if not isinstance(st, dict):
                        continue
                    wamid = str(st.get("id") or "").strip()
                    st_val = str(st.get("status") or "").strip().lower()
                    if not wamid or not st_val:
                        continue
                    raw_errors = st.get("errors") if isinstance(st.get("errors"), list) else []
                    err_codes: List[int] = []
                    err_details: List[Dict[str, Any]] = []
                    for err_obj in raw_errors:
                        if isinstance(err_obj, dict):
                            code_raw = err_obj.get("code")
                            if code_raw is not None and (isinstance(code_raw, int) or str(code_raw).isdigit()):
                                err_codes.append(int(code_raw))
                            err_details.append(
                                {
                                    "code": code_raw,
                                    "title": err_obj.get("title"),
                                    "message": err_obj.get("message") or (err_obj.get("error_data") or {}).get("details"),
                                }
                            )
                    st_res = await _update_message_delivery_status(
                        wamid,
                        st_val,
                        recipient_id=str(st.get("recipient_id") or "").strip() or None,
                        error_codes=err_codes,
                        error_details=err_details,
                    )
                    status_updates.append(st_res)

                # 2. Process inbound messages (text, interactive, button, location, image, audio/voice)
                for msg in value.get("messages") or []:
                    if not isinstance(msg, dict):
                        continue
                    msg_type = str(msg.get("type") or "").lower()
                    sender_phone = str(msg.get("from") or "").strip()
                    msg_id = str(msg.get("id") or "").strip() or None
                    if not sender_phone:
                        continue
                    body_text = ""
                    interactive_id: Optional[str] = None
                    media_info: Optional[Dict[str, Any]] = None
                    if msg_type == "text":
                        body_text = str((msg.get("text") or {}).get("body") or "")
                    elif msg_type == "button":
                        btn_obj = msg.get("button") or {}
                        interactive_id = str(btn_obj.get("payload") or "").strip() or None
                        body_text = str(btn_obj.get("text") or "") or (interactive_id or "")
                    elif msg_type == "interactive":
                        inter = msg.get("interactive") or {}
                        btn_reply = inter.get("button_reply") or {}
                        list_reply = inter.get("list_reply") or {}
                        interactive_id = str(btn_reply.get("id") or list_reply.get("id") or "").strip() or None
                        id_map = {
                            "cmd_brief": "BRIEF",
                            "cmd_status": "STATUS",
                            "cmd_confirm": "1",
                            "cmd_false": "2",
                            "cmd_help": "HELP",
                            "cmd_inspect": "__CMD_INSPECT__",
                        }
                        raw_title = str(btn_reply.get("title") or list_reply.get("title") or "").strip()
                        body_text = id_map.get(interactive_id or "", raw_title or (interactive_id or ""))
                    elif msg_type == "location":
                        loc_obj = msg.get("location") or {}
                        if msg_id and detect_whatsapp_provider().get("provider") == "meta_cloud":
                            await mark_whatsapp_message_read(msg_id)
                        res = await process_inbound_whatsapp_message(
                            phone_raw=sender_phone,
                            text=str(loc_obj.get("name") or loc_obj.get("address") or ""),
                            provider="meta_cloud",
                            provider_message_id=msg_id,
                            location=loc_obj,
                        )
                        processed.append(res)
                        continue
                    elif msg_type == "image":
                        img_obj = msg.get("image") or {}
                        caption = str(img_obj.get("caption") or "").strip()
                        inline_b64 = img_obj.get("base64") or img_obj.get("data")
                        img_mime = str(img_obj.get("mime_type") or "image/jpeg").strip()
                        if inline_b64:
                            use_media_route = (
                                _media_pipe is not None
                                and analyze_inbound_bee_photo is _ORIG_ANALYZE_INBOUND_BEE_PHOTO
                                and generate_beegpt_completion is _ORIG_GENERATE_BEEGPT_COMPLETION
                            )
                            _, decoded_img_bytes, _ = (
                                _decode_image_b64_safe(str(inline_b64))
                                if use_media_route
                                else (None, None, None)
                            )
                            if use_media_route and decoded_img_bytes:
                                body_text = caption
                                media_info = {
                                    "media_type": "image",
                                    "media_id": str(img_obj.get("id") or "").strip() or None,
                                    "media_url": str(img_obj.get("url") or "").strip() or None,
                                    "mime_type": img_mime,
                                    "caption": caption,
                                    "media_bytes": decoded_img_bytes,
                                }
                            else:
                                res = await process_inbound_whatsapp_image(
                                    phone_raw=sender_phone,
                                    image_b64=str(inline_b64),
                                    mime_type=img_mime,
                                    caption=caption,
                                    provider="meta_cloud",
                                    provider_message_id=msg_id,
                                )
                                processed.append(res)
                                continue
                        else:
                            body_text = caption
                            media_info = {
                                "media_type": "image",
                                "media_id": str(img_obj.get("id") or "").strip() or None,
                                "media_url": str(img_obj.get("url") or "").strip() or None,
                                "mime_type": img_mime,
                                "caption": caption,
                            }
                    elif msg_type in ("audio", "voice"):
                        aud_obj = msg.get(msg_type) or msg.get("audio") or msg.get("voice") or {}
                        caption = str(aud_obj.get("caption") or "").strip()
                        body_text = caption
                        media_info = {
                            "media_type": "audio",
                            "media_id": str(aud_obj.get("id") or "").strip() or None,
                            "media_url": str(aud_obj.get("url") or "").strip() or None,
                            "mime_type": str(aud_obj.get("mime_type") or "audio/ogg").strip(),
                            "caption": caption,
                        }
                    elif msg_type == "document":
                        doc_obj = msg.get("document") or {}
                        caption = str(doc_obj.get("caption") or "").strip()
                        doc_filename = str(doc_obj.get("filename") or "").strip() or None
                        doc_mime = str(doc_obj.get("mime_type") or "").split(";")[0].strip().lower()
                        if (not doc_mime or doc_mime == "application/octet-stream") and doc_filename and _media_pipe is not None:
                            doc_mime = _media_pipe.infer_mime_from_filename(doc_filename) or doc_mime or "application/pdf"
                        resolved_doc_mime = doc_mime or "application/pdf"
                        resolved_doc_media_type = "image" if resolved_doc_mime.startswith("image/") else "document"
                        inline_doc_b64 = doc_obj.get("base64") or doc_obj.get("data")
                        media_bytes_inline: Optional[bytes] = None
                        if inline_doc_b64:
                            try:
                                raw_doc_b64 = str(inline_doc_b64).strip()
                                if raw_doc_b64.startswith("data:") and "," in raw_doc_b64:
                                    raw_doc_b64 = raw_doc_b64.split(",", 1)[1].strip()
                                media_bytes_inline = base64.b64decode(raw_doc_b64)
                            except Exception:
                                media_bytes_inline = None
                        body_text = caption
                        media_info = {
                            "media_type": resolved_doc_media_type,
                            "media_id": str(doc_obj.get("id") or "").strip() or None,
                            "media_url": str(doc_obj.get("url") or "").strip() or None,
                            "mime_type": resolved_doc_mime,
                            "filename": doc_filename,
                            "caption": caption,
                            **({"media_bytes": media_bytes_inline} if media_bytes_inline is not None else {}),
                        }
                    if body_text.strip() or media_info or interactive_id:
                        if msg_id and detect_whatsapp_provider().get("provider") == "meta_cloud":
                            await mark_whatsapp_message_read(msg_id)
                        res = await process_inbound_whatsapp_message(
                            phone_raw=sender_phone,
                            text=body_text,
                            provider="meta_cloud",
                            provider_message_id=msg_id,
                            media=media_info,
                            interactive_id=interactive_id,
                        )
                        processed.append(res)

        return JSONResponse(
            status_code=200,
            content={"status": "ok", "processed": processed, "status_updates": status_updates},
        )

    @app.post("/api/v1/whatsapp/webhook/twilio")
    @app.post("/api/v1/whatsapp/webhook/twilio/")
    async def whatsapp_webhook_twilio(request: Request):
        form = await request.form()
        params = {str(k): str(v) for k, v in form.items()}
        sig = request.headers.get("X-Twilio-Signature") or request.headers.get("x-twilio-signature") or ""

        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
        forwarded_url = f"{proto}://{host}{request.url.path}" if host else str(request.url)
        if not (
            verify_twilio_signature(str(request.url), params, sig)
            or verify_twilio_signature(forwarded_url, params, sig)
        ):
            return JSONResponse(status_code=401, content={"error": "Invalid Twilio signature"})

        sender = params.get("From") or params.get("WaId") or ""
        body_text = params.get("Body") or ""
        msg_sid = params.get("MessageSid") or None
        media_info: Optional[Dict[str, Any]] = None
        try:
            num_media = int(params.get("NumMedia") or "0")
        except (TypeError, ValueError):
            num_media = 0
        if num_media > 0:
            media_url0 = (params.get("MediaUrl0") or "").strip()
            media_ct0 = (params.get("MediaContentType0") or "").strip().lower()
            is_tw_doc = _media_pipe is not None and _media_pipe.is_document_mime(media_ct0)
            if media_url0 and (media_ct0.startswith("image/") or media_ct0.startswith("audio/") or is_tw_doc):
                media_info = {
                    "media_type": "image" if media_ct0.startswith("image/") else ("document" if is_tw_doc else "audio"),
                    "media_url": media_url0,
                    "mime_type": media_ct0,
                    "caption": body_text.strip(),
                }
        loc_info: Optional[Dict[str, Any]] = None
        tw_lat = _to_float(params.get("Latitude"))
        tw_lon = _to_float(params.get("Longitude"))
        if tw_lat is not None and tw_lon is not None:
            loc_info = {
                "latitude": tw_lat,
                "longitude": tw_lon,
                "name": params.get("Label") or "",
                "address": params.get("Address") or "",
            }
        tw_interactive_id = (params.get("ButtonPayload") or params.get("ListId") or "").strip() or None
        if sender and (body_text.strip() or media_info or loc_info or tw_interactive_id):
            await process_inbound_whatsapp_message(
                phone_raw=sender,
                text=body_text,
                provider="twilio",
                provider_message_id=msg_sid,
                location=loc_info,
                media=media_info,
                interactive_id=tw_interactive_id,
            )
        return PlainTextResponse(content="<Response></Response>", media_type="application/xml", status_code=200)

    @app.get("/api/v1/whatsapp/settings")
    @app.get("/api/v1/whatsapp/settings/")
    async def get_whatsapp_settings(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        settings = await _get_user_settings(uid)
        if not settings.get("phone_e164"):
            sync_res = await _sync_user_whatsapp_from_profile(uid, auth_user=user, source="settings_load")
            if sync_res.get("ok") and isinstance(sync_res.get("settings"), dict):
                settings = await _get_user_settings(uid)
        return JSONResponse(
            content={
                "settings": _public_settings(settings),
                "provider_status": detect_whatsapp_provider(),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/sync-account-phone")
    @app.post("/api/v1/whatsapp/sync-account-phone/")
    async def sync_whatsapp_account_phone_endpoint(request: Request):
        """Auto-match & bidirectionally link the logged-in BeeYield account (email + phone) with WhatsApp CEBA."""
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}
        explicit_phone = str(body.get("phone") or body.get("phone_e164") or "").strip() or None
        source = str(body.get("source") or "login").strip()[:40] or "login"

        result = await _sync_user_whatsapp_from_profile(
            uid,
            auth_user=user,
            explicit_phone=explicit_phone,
            source=source,
        )
        if not result.get("ok"):
            return JSONResponse(
                status_code=int(result.get("status_code") or 400),
                content={"error": result.get("error") or "Unable to link WhatsApp number."},
                headers=cors,
            )
        return JSONResponse(content=result, headers=cors)

    @app.put("/api/v1/whatsapp/settings")
    @app.put("/api/v1/whatsapp/settings/")
    async def update_whatsapp_settings(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        uid = str(user["id"])
        current = await _get_user_settings(uid)
        patch: Dict[str, Any] = {}

        if "phone_e164" in body or "phone" in body:
            raw_phone = body.get("phone_e164") if "phone_e164" in body else body.get("phone")
            if raw_phone in (None, ""):
                patch["phone_e164"] = None
                patch["phone_verified"] = False
            else:
                norm = normalize_whatsapp_phone(str(raw_phone))
                if not norm:
                    return JSONResponse(
                        status_code=400,
                        content={"error": "Invalid phone number (use E.164 like +254712345678)"},
                        headers=cors,
                    )
                if await _has_whatsapp_phone_conflict(uid, norm):
                    return JSONResponse(
                        status_code=409,
                        content={"error": "This WhatsApp phone number is already linked to another BeeYield account."},
                        headers=cors,
                    )
                if norm != current.get("phone_e164"):
                    patch["phone_verified"] = False
                    patch["verification_code_hash"] = None
                    patch["verification_expires_at"] = None
                patch["phone_e164"] = norm

        for bool_field in (
            "enabled",
            "daily_briefing_enabled",
            "weather_alerts_enabled",
            "hive_alerts_enabled",
            "hourly_report_enabled",
            "ceba_chat_enabled",
            "voice_reply_enabled",
        ):
            if bool_field in body:
                patch[bool_field] = bool(body[bool_field])

        if "voice_reply_mode" in body:
            v_mode = str(body["voice_reply_mode"] or "mirror").strip().lower()
            if v_mode not in _VALID_VOICE_REPLY_MODES:
                return JSONResponse(
                    status_code=400,
                    content={"error": "voice_reply_mode must be off, mirror, or always"},
                    headers=cors,
                )
            patch["voice_reply_mode"] = v_mode

        if "timezone" in body:
            tz_val = str(body["timezone"] or "").strip()[:64]
            if not tz_val:
                return JSONResponse(
                    status_code=400,
                    content={"error": "timezone must be a non-empty IANA timezone string"},
                    headers=cors,
                )
            patch["timezone"] = tz_val

        if "daily_briefing_hour" in body:
            try:
                hr = int(body["daily_briefing_hour"])
            except (TypeError, ValueError):
                return JSONResponse(status_code=400, content={"error": "daily_briefing_hour must be 0..23"}, headers=cors)
            if not (0 <= hr <= 23):
                return JSONResponse(status_code=400, content={"error": "daily_briefing_hour must be 0..23"}, headers=cors)
            patch["daily_briefing_hour"] = hr

        for q_field in ("quiet_hours_start", "quiet_hours_end"):
            if q_field in body:
                if body[q_field] is None or body[q_field] == "":
                    patch[q_field] = None
                else:
                    try:
                        q_hr = int(body[q_field])
                    except (TypeError, ValueError):
                        return JSONResponse(status_code=400, content={"error": f"{q_field} must be 0..23"}, headers=cors)
                    if not (0 <= q_hr <= 23):
                        return JSONResponse(status_code=400, content={"error": f"{q_field} must be 0..23"}, headers=cors)
                    patch[q_field] = q_hr

        if "preferred_language" in body:
            lang = str(body["preferred_language"] or "auto").strip().lower()
            if lang not in _VALID_LANGUAGES:
                return JSONResponse(
                    status_code=400,
                    content={"error": "preferred_language must be en, sw, sheng, or auto"},
                    headers=cors,
                )
            patch["preferred_language"] = lang

        if "timezone" in body:
            valid_tz = validate_timezone_name(body["timezone"])
            if not valid_tz:
                return JSONResponse(status_code=400, content={"error": "Invalid IANA timezone"}, headers=cors)
            patch["timezone"] = valid_tz

        updated = await _upsert_user_settings(uid, patch)
        return JSONResponse(
            content={
                "settings": _public_settings(updated),
                "provider_status": detect_whatsapp_provider(),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/verify/request")
    @app.post("/api/v1/whatsapp/verify/request/")
    async def request_whatsapp_verification(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"wa_verify_req:{uid}", max_requests=5, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Too many verification attempts. Try again later."}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}

        current = await _get_user_settings(uid)
        raw_phone = body.get("phone_e164") or body.get("phone") or current.get("phone_e164") or ""
        phone = normalize_whatsapp_phone(str(raw_phone))
        if not phone:
            return JSONResponse(
                status_code=400,
                content={"error": "Valid WhatsApp phone_e164 is required"},
                headers=cors,
            )
        if await _has_whatsapp_phone_conflict(uid, phone):
            return JSONResponse(
                status_code=409,
                content={"error": "This WhatsApp phone number is already linked to another BeeYield account."},
                headers=cors,
            )

        try:
            try:
                from api._messaging_channels import check_address_conflict
            except ImportError:
                from _messaging_channels import check_address_conflict  # type: ignore
            if await check_address_conflict(uid, "whatsapp", phone):
                return JSONResponse(
                    status_code=409,
                    content={"error": "This whatsapp address is already linked to another BeeYield account."},
                    headers=cors,
                )
        except Exception:
            pass

        code = f"{secrets.randbelow(900000) + 100000:06d}"
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
        await _upsert_user_settings(
            uid,
            {
                "phone_e164": phone,
                "phone_verified": False,
                "verification_code_hash": _otp_hash(uid, code),
                "verification_expires_at": expires_at,
            },
        )

        lang = _resolve_lang(str(current.get("preferred_language") or "auto"), "")
        otp_msg = (
            f"🐝 *BeeYield WhatsApp Verification*\n\nYour 6-digit verification code is *{code}* (expires in 15 minutes)."
            if lang != "sw"
            else f"🐝 *Uthibitisho wa BeeYield WhatsApp*\n\nMsimbo wako wa tarakimu 6 ni *{code}* (muda: dakika 15)."
        )
        delivery = await send_whatsapp_text(phone, otp_msg)
        await _insert_whatsapp_message(
            user_id=uid,
            phone_e164=phone,
            direction="outbound",
            category="verification",
            body="BeeYield WhatsApp 6-digit verification code dispatched.",
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
        )

        resp_payload: Dict[str, Any] = {
            "status": "verification_sent",
            "phone_e164": phone,
            "expires_at": expires_at,
            "provider": delivery.get("provider"),
            "delivery_status": delivery.get("status"),
        }
        if delivery.get("provider") == "dry_run":
            resp_payload["dry_run_code"] = code
        return JSONResponse(content=resp_payload, headers=cors)

    @app.post("/api/v1/whatsapp/verify/confirm")
    @app.post("/api/v1/whatsapp/verify/confirm/")
    async def confirm_whatsapp_verification(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"wa_verify_conf:{uid}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Too many confirmation attempts. Try again later."}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        code = str((body or {}).get("code") or "").strip() if isinstance(body, dict) else ""
        if not re.match(r"^\d{6}$", code):
            return JSONResponse(status_code=400, content={"error": "6-digit verification code required"}, headers=cors)

        settings = await _get_user_settings(uid)
        expected_hash = settings.get("verification_code_hash") or ""
        expires_raw = settings.get("verification_expires_at")
        not_expired = False
        if expires_raw:
            try:
                exp_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
                not_expired = exp_dt > datetime.now(timezone.utc)
            except ValueError:
                not_expired = False

        if not expected_hash or not not_expired or not _verify_otp_hash(expected_hash, uid, code, channel="whatsapp"):
            return JSONResponse(status_code=400, content={"error": "Invalid or expired verification code"}, headers=cors)

        updated = await _upsert_user_settings(
            uid,
            {
                "phone_verified": True,
                "enabled": True,
                "verification_code_hash": None,
                "verification_expires_at": None,
            },
        )
        return JSONResponse(
            content={
                "verified": True,
                "settings": _public_settings(updated),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/send")
    @app.post("/api/v1/whatsapp/send/")
    async def send_whatsapp_message_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"wa_send:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}

        settings = await _get_user_settings(uid)
        phone = settings.get("phone_e164")
        if not phone or not settings.get("phone_verified"):
            return JSONResponse(
                status_code=400,
                content={"error": "Verify your WhatsApp phone number before sending messages"},
                headers=cors,
            )

        category = str(body.get("category") or "daily_briefing").strip().lower()
        if category not in _VALID_CATEGORIES:
            category = "system"
        lang = _resolve_lang(str(body.get("language") or settings.get("preferred_language") or "auto"), "")
        custom_msg = str(body.get("message") or "").strip()
        dashboard_weather = body.get("dashboard_weather")

        ctx: Optional[Dict[str, Any]] = None
        if custom_msg:
            message_text = custom_msg
        else:
            ctx = await _load_user_whatsapp_context(
                uid,
                user_email=str(user.get("email") or ""),
                user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
                dashboard_weather=dashboard_weather,
            )
            message_text = _build_user_daily_briefing_text(ctx, language=lang, category=category)

        delivery = await send_whatsapp_text(phone, message_text)
        await _upsert_user_settings(uid, {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
        msg_row = await _insert_whatsapp_message(
            user_id=uid,
            phone_e164=phone,
            direction="outbound",
            category=category,
            body=message_text,
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
        )
        synced_conv_id: Optional[str] = None
        if category != "verification":
            try:
                sync_res = await sync_whatsapp_turn_to_ceba_history(
                    user_id=uid,
                    user_prompt=None,
                    assistant_reply=message_text,
                    channel="whatsapp",
                    category=category,
                    outbound_external_id=f"wa:{msg_row['id']}" if isinstance(msg_row, dict) and msg_row.get("id") else None,
                )
                if sync_res:
                    synced_conv_id = sync_res.get("conversation_id")
            except Exception as exc:
                logger.warning("send_whatsapp_message history sync failed for %s: %s", uid, exc)
        return JSONResponse(
            content={
                "status": delivery.get("status"),
                "delivery": delivery,
                "message": msg_row,
                "conversation_id": synced_conv_id,
                "sensors_connected": bool((ctx or {}).get("sensors_connected", False)),
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/ceba-test")
    @app.post("/api/v1/whatsapp/ceba-test/")
    async def ceba_whatsapp_test_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"wa_ceba_test:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        prompt = str(body.get("prompt") or body.get("message") or "").strip()
        if not prompt:
            return JSONResponse(status_code=400, content={"error": "prompt is required"}, headers=cors)

        settings = await _get_user_settings(uid)
        lang = str(body.get("language") or settings.get("preferred_language") or "auto").strip().lower()
        ctx = await _load_user_whatsapp_context(
            uid,
            user_email=str(user.get("email") or ""),
            user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
            dashboard_weather=body.get("dashboard_weather"),
        )
        resolved_lang = _resolve_lang(lang, prompt)
        agent_res: Optional[Dict[str, Any]] = None
        if body.get("execute_tools", True):
            try:
                try:
                    from api._ceba_agent_tools import detect_and_execute_agent_turn
                    from api._ceba_memory import extract_memory_candidates, retrieve_relevant_memories, upsert_memory
                except ImportError:
                    from _ceba_agent_tools import detect_and_execute_agent_turn  # type: ignore
                    from _ceba_memory import extract_memory_candidates, retrieve_relevant_memories, upsert_memory  # type: ignore
                agent_res = await detect_and_execute_agent_turn(uid, prompt, "whatsapp", ctx, lang=resolved_lang)
                if not agent_res:
                    for cand in extract_memory_candidates(prompt):
                        await upsert_memory(
                            uid,
                            memory_key=cand["memory_key"],
                            content=cand["content"],
                            category=cand["category"],
                            source_channel="whatsapp",
                            is_pinned=bool(cand.get("is_pinned")),
                            confidence=float(cand.get("confidence", 0.95)),
                        )
                    ctx["memories"] = await retrieve_relevant_memories(uid, prompt, limit=12)
            except Exception:
                agent_res = None

        if agent_res and agent_res.get("handled"):
            raw_reply = str(agent_res.get("reply") or "")
            ceba_provider = "ceba_agent_tools"
        else:
            raw_reply, ceba_provider = await generate_beegpt_completion(
                {
                    "messages": [{"role": "user", "content": prompt}],
                    "promptVariant": "whatsapp_concise",
                    "language": lang if lang in ("en", "sw", "sheng") else "",
                    "telemetryContext": ctx,
                }
            )
        chunks = format_for_whatsapp(raw_reply)
        formatted = "\n\n".join(chunks) if chunks else raw_reply

        delivery: Optional[Dict[str, Any]] = None
        if body.get("send_to_whatsapp") and settings.get("phone_e164") and settings.get("phone_verified"):
            delivery = await send_whatsapp_text(str(settings["phone_e164"]), formatted)

        is_secret_rejected = (
            agent_res is not None and agent_res.get("status") == "rejected"
        ) or contains_sensitive_secret(prompt)
        effective_phone = str(settings.get("phone_e164") or f"dashboard:{uid}")
        synced_conv_id: Optional[str] = None

        if not is_secret_rejected:
            in_msg: Optional[Dict[str, Any]] = None
            out_msg: Optional[Dict[str, Any]] = None
            try:
                in_msg = await _insert_whatsapp_message(
                    user_id=uid,
                    phone_e164=effective_phone,
                    direction="inbound",
                    category="ceba_chat",
                    body=prompt,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status="received",
                    metadata={"source": "whatsapp_ceba_test"},
                )
            except Exception as exc:
                logger.warning("whatsapp/ceba-test inbound log failed for %s: %s", uid, exc)

            try:
                out_msg = await _insert_whatsapp_message(
                    user_id=uid,
                    phone_e164=effective_phone,
                    direction="outbound",
                    category="ceba_chat",
                    body=formatted,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status=str((delivery or {}).get("status") or "dry_run"),
                    provider_message_id=(delivery or {}).get("provider_message_id"),
                    ceba_provider=ceba_provider,
                    metadata={"agent_action": True, "tool_name": agent_res.get("tool_name")} if (agent_res and agent_res.get("handled")) else {"source": "whatsapp_ceba_test"},
                )
            except Exception as exc:
                logger.warning("whatsapp/ceba-test outbound log failed for %s: %s", uid, exc)

            try:
                sync_res = await sync_whatsapp_turn_to_ceba_history(
                    user_id=uid,
                    user_prompt=prompt,
                    assistant_reply=formatted,
                    channel="whatsapp",
                    category="ceba_chat",
                    inbound_external_id=f"wa:{in_msg['id']}" if isinstance(in_msg, dict) and in_msg.get("id") else None,
                    outbound_external_id=f"wa:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
                )
                if sync_res:
                    synced_conv_id = sync_res.get("conversation_id")
            except Exception as exc:
                logger.warning("whatsapp/ceba-test history sync failed for %s: %s", uid, exc)

        return JSONResponse(
            content={
                "reply": formatted,
                "whatsapp_chunks": chunks,
                "ceba_provider": ceba_provider,
                "sensors_connected": bool(ctx.get("sensors_connected", False)),
                "sent": bool(delivery and delivery.get("sent")),
                "delivery": delivery,
                "conversation_id": synced_conv_id,
                **({"action": agent_res} if (agent_res and agent_res.get("handled")) else {}),
            },
            headers=cors,
        )

    @app.get("/api/v1/whatsapp/messages")
    @app.get("/api/v1/whatsapp/messages/")
    async def list_whatsapp_messages(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_wa_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        rows = await _list_user_messages(uid, limit=limit)
        return JSONResponse(
            content={
                "messages": rows,
                "count": len(rows),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.api_route("/api/v1/whatsapp/cron/daily-briefings", methods=["POST", "GET"])
    @app.api_route("/api/v1/whatsapp/cron/daily-briefings/", methods=["POST", "GET"])
    async def cron_send_daily_briefings(request: Request):
        cors = strict_cors_headers(request)
        if not await _is_valid_cron_or_admin(request):
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        force = (request.query_params.get("force") or "").strip().lower() in ("1", "true", "yes")
        now_utc = datetime.now(timezone.utc)
        utc_hour = now_utc.hour

        sb_url, sb_key = _sb_creds()
        candidates: List[Dict[str, Any]] = []
        if sb_url and sb_key:
            candidates = await _sb_get_rows(
                "whatsapp_user_settings?enabled=eq.true&phone_verified=eq.true&daily_briefing_enabled=eq.true&limit=500"
            )
        else:
            candidates = [
                dict(s)
                for s in _MEM_SETTINGS_BY_USER.values()
                if s.get("enabled") and s.get("phone_verified") and s.get("daily_briefing_enabled")
            ]

        today_str = now_utc.strftime("%Y-%m-%d")
        today_start_iso = f"{today_str}T00:00:00+00:00"
        sent_count = 0
        skipped_count = 0
        deduplicated_count = 0
        for row in candidates:
            phone = row.get("phone_e164")
            uid = str(row.get("user_id") or "")
            if not phone or not uid:
                skipped_count += 1
                continue
            local_hour = resolve_local_hour(row.get("timezone"), now_utc)
            if not force and int(row.get("daily_briefing_hour", 7)) != local_hour:
                skipped_count += 1
                continue
            if not force and _in_quiet_hours(row, local_hour):
                skipped_count += 1
                continue

            # Deduplicate per (user_id, YYYY-MM-DD) so repeated cron invocations never double-send
            dedupe_key = f"cron_daily_briefing:{uid}:{today_str}"
            already_sent = dedupe_key in _MEM_SEEN_PROVIDER_MSG_IDS
            if not already_sent and sb_url and sb_key:
                existing_today = await _sb_get_rows(
                    f"whatsapp_messages?user_id=eq.{quote(uid, safe='')}&direction=eq.outbound"
                    f"&category=eq.daily_briefing&created_at=gte.{quote(today_start_iso, safe='')}&select=id&limit=1"
                )
                already_sent = bool(existing_today)
            if already_sent:
                skipped_count += 1
                deduplicated_count += 1
                continue

            ctx = await _load_user_whatsapp_context(uid)
            lang = _resolve_lang(str(row.get("preferred_language") or "auto"), "")
            briefing = _build_user_daily_briefing_text(ctx, language=lang, category="daily_briefing")

            window_info = (
                _media_pipe.is_within_whatsapp_24h_window(row.get("last_inbound_at"), now_utc)
                if _media_pipe is not None and hasattr(_media_pipe, "is_within_whatsapp_24h_window")
                else {"open": False}
            )
            window_open = bool(window_info.get("open"))
            used_template = False

            if window_open:
                delivery = await send_whatsapp_text(str(phone), briefing)
            else:
                hives_list = ctx.get("hives") if isinstance(ctx.get("hives"), list) else []
                alerts_list = ctx.get("anomalies") if isinstance(ctx.get("anomalies"), list) else []
                wx_map = ctx.get("weatherByApiary") if isinstance(ctx.get("weatherByApiary"), dict) else {}
                first_wx = next((v for v in wx_map.values() if isinstance(v, dict)), {})
                wx_summary = (
                    f"{first_wx.get('outsideTemp')}°C, {str(first_wx.get('flightViability') or 'good')} flight"
                    if first_wx.get("outsideTemp") is not None
                    else ("Check local forage window" if lang != "sw" else "Kagua hali ya hewa ya nyuki")
                )
                delivery = await send_whatsapp_template(
                    str(phone),
                    "daily_apiary_brief",
                    language_code="sw" if lang == "sw" else "en",
                    body_params=[today_str, str(len(hives_list)), str(len(alerts_list)), wx_summary],
                )
                used_template = True
                if isinstance(delivery.get("body_preview"), str) and delivery["body_preview"].strip():
                    briefing = delivery["body_preview"]

            await _upsert_user_settings(uid, {"last_outbound_at": now_utc.isoformat()})
            await _insert_whatsapp_message(
                user_id=uid,
                phone_e164=str(phone),
                direction="outbound",
                category="daily_briefing",
                body=briefing,
                provider=str(delivery.get("provider") or "dry_run"),
                status=str(delivery.get("status") or "dry_run"),
                provider_message_id=delivery.get("provider_message_id"),
                metadata={
                    "cron_briefing_date": today_str,
                    "used_template": used_template,
                    "template_name": "daily_apiary_brief" if used_template else None,
                    "window_24h_open": window_open,
                },
            )
            if len(_MEM_SEEN_PROVIDER_MSG_IDS) >= _MEM_MAX_SEEN_IDS:
                _MEM_SEEN_PROVIDER_MSG_IDS.clear()
            _MEM_SEEN_PROVIDER_MSG_IDS[dedupe_key] = now_utc.timestamp()
            sent_count += 1

        return JSONResponse(
            content={
                "status": "completed",
                "utc_hour": utc_hour,
                "date": today_str,
                "candidates": len(candidates),
                "sent": sent_count,
                "skipped": skipped_count,
                "deduplicated": deduplicated_count,
                "sensors_connected": False,
            },
            headers=cors,
        )
