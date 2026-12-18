"""
BeeYield Unified Multi-Channel CEBA Messaging, Recipes, Tools & Memory API (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Supports:
  - WhatsApp (`meta_cloud` / `twilio` / `dry_run`)
  - SMS (`twilio_sms` / `africastalking` / `dry_run`)
  - Telegram (`telegram_bot` / `dry_run`)
  - iMessage (`imessage_relay` / `dry_run`)

All user routes enforce Bearer JWT authentication, strict CORS (`strict_cors_headers`),
rate limiting (`check_rate_limit`), 409 address-conflict protection, fail-closed webhook
signature/secret verification (401), and `sensors_connected: False`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._beegpt import generate_beegpt_completion as _default_beegpt_completion
    from api._ceba_agent_tools import (
        detect_and_execute_agent_turn,
        execute_agent_tool,
        list_action_logs,
    )
    from api._ceba_memory import (
        delete_memory,
        extract_memory_candidates,
        list_memories,
        retrieve_relevant_memories,
        upsert_memory,
    )
    from api._ceba_recipes import (
        RECIPE_PRESETS,
        create_recipe,
        delete_recipe,
        list_recipes,
        run_proactive_outreach_batch,
        run_proactive_outreach_for_user,
        update_recipe,
        validate_timezone_name,
    )
    from api._satellite_hourly import (
        _is_valid_cron_or_admin as _default_is_valid_cron_or_admin,
        _verify_bearer_user as _default_verify_bearer_user,
    )
    from api._security_guards import check_rate_limit, strict_cors_headers
    from api._sms_alerts import parse_farmer_sms_reply
    import api._whatsapp_ceba as wa_mod
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _beegpt import generate_beegpt_completion as _default_beegpt_completion  # type: ignore
    from _ceba_agent_tools import (  # type: ignore
        detect_and_execute_agent_turn,
        execute_agent_tool,
        list_action_logs,
    )
    from _ceba_memory import (  # type: ignore
        delete_memory,
        extract_memory_candidates,
        list_memories,
        retrieve_relevant_memories,
        upsert_memory,
    )
    from _ceba_recipes import (  # type: ignore
        RECIPE_PRESETS,
        create_recipe,
        delete_recipe,
        list_recipes,
        run_proactive_outreach_batch,
        run_proactive_outreach_for_user,
        update_recipe,
        validate_timezone_name,
    )
    from _satellite_hourly import (  # type: ignore
        _is_valid_cron_or_admin as _default_is_valid_cron_or_admin,
        _verify_bearer_user as _default_verify_bearer_user,
    )
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore
    from _sms_alerts import parse_farmer_sms_reply  # type: ignore
    import _whatsapp_ceba as wa_mod  # type: ignore

logger = logging.getLogger("beeyield.messaging_channels")

SUPPORTED_CHANNELS: Tuple[str, ...] = ("whatsapp", "sms", "telegram", "imessage")
_VALID_CHANNELS = frozenset(SUPPORTED_CHANNELS)
_VALID_LANGUAGES = frozenset({"en", "sw", "auto"})
_VALID_MSG_CATEGORIES = frozenset(
    {
        "ceba_chat",
        "daily_briefing",
        "weather_alert",
        "hive_alert",
        "hourly_report",
        "proactive_recipe",
        "agent_action",
        "verification",
        "system",
    }
)

_TELEGRAM_USER_RE = re.compile(r"^@[A-Za-z0-9_]{5,32}$")
_TELEGRAM_ID_RE = re.compile(r"^-?\d{5,20}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Monkeypatchable seams (tests can patch either wa_mod or this module)
_verify_bearer_user = _default_verify_bearer_user
generate_beegpt_completion = _default_beegpt_completion
_is_valid_cron_or_admin = _default_is_valid_cron_or_admin

# Bounded in-memory stores for offline / test execution without Supabase env vars
_MEM_CHANNEL_BINDINGS: Dict[Tuple[str, str], Dict[str, Any]] = {}
_MEM_WA_MIRRORED_USERS: set[str] = set()
_MEM_CHANNEL_MESSAGES: List[Dict[str, Any]] = []
_MEM_CHANNEL_SEEN_IDS: Dict[str, float] = {}
_MEM_WEBHOOK_KEYS_BY_USER: Dict[str, List[Dict[str, Any]]] = {}
_MEM_WEBHOOK_KEYS_BY_HASH: Dict[str, Dict[str, Any]] = {}
_MEM_MAX_BINDINGS = 2000
_MEM_MAX_MESSAGES = 1000
_MEM_MAX_SEEN_IDS = 2000
_MEM_MAX_KEYS_USERS = 1000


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


async def _sb_get_rows(path: str) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return []
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
            if resp.status_code < 400:
                data = resp.json()
                return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    return []


async def _resolve_auth_user(request: Request) -> Optional[Dict[str, Any]]:
    if _verify_bearer_user is not _default_verify_bearer_user:
        return await _verify_bearer_user(request)
    return await wa_mod._verify_bearer_user(request)


async def _resolve_beegpt(payload: Dict[str, Any]) -> Tuple[str, str]:
    if generate_beegpt_completion is not _default_beegpt_completion:
        return await generate_beegpt_completion(payload)
    return await wa_mod.generate_beegpt_completion(payload)


def _otp_hash(user_id: str, channel: str, code: str) -> str:
    return hashlib.sha256(f"{user_id}:{channel}:{code.strip()}".encode("utf-8")).hexdigest()


def normalize_channel_address(channel: str, raw: str) -> Optional[str]:
    """Normalize messaging addresses for whatsapp, sms, telegram, and imessage."""
    ch = (channel or "").strip().lower()
    text = (raw or "").strip()
    if not text or ch not in _VALID_CHANNELS:
        return None

    if ch in ("whatsapp", "sms"):
        if text.lower().startswith("sms:"):
            text = text[4:].strip()
        return wa_mod.normalize_whatsapp_phone(text)

    if ch == "telegram":
        if text.lower().startswith("telegram:"):
            text = text[9:].strip()
        if _TELEGRAM_ID_RE.match(text):
            return text
        if _TELEGRAM_USER_RE.match(text):
            return text.lower()
        return None

    if ch == "imessage":
        if text.lower().startswith("imessage:"):
            text = text[9:].strip()
        phone = wa_mod.normalize_whatsapp_phone(text)
        if phone:
            return phone
        if _EMAIL_RE.match(text):
            return text.lower()
        return None

    return None


def _strip_markdown_plain(text: str) -> str:
    out = (text or "").replace("\r\n", "\n")
    out = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r"\1 (\2)", out)
    out = re.sub(r"^#{1,6}\s+", "", out, flags=re.MULTILINE)
    out = re.sub(r"\*\*(.+?)\*\*", r"\1", out)
    out = re.sub(r"__(.+?)__", r"\1", out)
    out = re.sub(r"\*(.+?)\*", r"\1", out)
    out = out.replace("`", "")
    out = re.sub(r"\n{3,}", "\n\n", out).strip()
    return out


def _chunk_text(text: str, limit: int) -> List[str]:
    if not text:
        return []
    if len(text) <= limit:
        return [text]
    chunks: List[str] = []
    remaining = text
    while remaining:
        if len(remaining) <= limit:
            chunks.append(remaining.strip())
            break
        window = remaining[:limit]
        split_at = window.rfind("\n\n")
        if split_at < limit // 3:
            split_at = window.rfind("\n")
        if split_at < limit // 3:
            split_at = window.rfind(" ")
        if split_at <= 0:
            split_at = limit
        chunks.append(remaining[:split_at].strip())
        remaining = remaining[split_at:].strip()
    return [c for c in chunks if c]


def format_for_channel(channel: str, markdown_text: str) -> List[str]:
    """Format CEBA responses appropriately for each messaging channel."""
    ch = (channel or "whatsapp").strip().lower()
    if ch == "whatsapp":
        return wa_mod.format_for_whatsapp(markdown_text)
    if ch == "sms":
        return _chunk_text(_strip_markdown_plain(markdown_text), 1500)
    if ch == "telegram":
        wa_chunks = wa_mod.format_for_whatsapp(markdown_text)
        joined = "\n\n".join(wa_chunks) if wa_chunks else (markdown_text or "").strip()
        return _chunk_text(joined, 4000)
    if ch == "imessage":
        return _chunk_text(_strip_markdown_plain(markdown_text), 3500)
    return _chunk_text((markdown_text or "").strip(), 3500)


def detect_channel_provider(channel: str) -> Dict[str, Any]:
    """Detect live provider credentials or return honest dry_run status for each channel."""
    ch = (channel or "").strip().lower()
    if ch == "whatsapp":
        return {"channel": "whatsapp", **wa_mod.detect_whatsapp_provider()}

    if ch == "sms":
        tw_sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        tw_token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        tw_from = (os.environ.get("TWILIO_SMS_FROM") or "").strip()
        if tw_sid and tw_token and tw_from:
            return {
                "channel": "sms",
                "provider": "twilio_sms",
                "configured": True,
                "from": tw_from,
                "required_env_vars": ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_SMS_FROM"],
            }
        at_key = (os.environ.get("AFRICASTALKING_API_KEY") or "").strip()
        if at_key:
            return {
                "channel": "sms",
                "provider": "africastalking",
                "configured": True,
                "username": (os.environ.get("AFRICASTALKING_USERNAME") or "sandbox").strip(),
                "required_env_vars": ["AFRICASTALKING_API_KEY", "AFRICASTALKING_USERNAME", "AFRICASTALKING_WEBHOOK_SECRET"],
            }
        return {
            "channel": "sms",
            "provider": "dry_run",
            "configured": False,
            "required_env_vars": ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_SMS_FROM"],
        }

    if ch == "telegram":
        bot_token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
        bot_username = (os.environ.get("TELEGRAM_BOT_USERNAME") or "").strip() or None
        if bot_token:
            return {
                "channel": "telegram",
                "provider": "telegram_bot",
                "configured": True,
                "bot_username": bot_username,
                "required_env_vars": ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"],
            }
        return {
            "channel": "telegram",
            "provider": "dry_run",
            "configured": False,
            "bot_username": bot_username,
            "required_env_vars": ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"],
        }

    if ch == "imessage":
        relay_url = (os.environ.get("IMESSAGE_RELAY_URL") or "").strip()
        relay_secret = (os.environ.get("IMESSAGE_RELAY_SECRET") or "").strip()
        apple_token = (os.environ.get("APPLE_MFB_TOKEN") or "").strip()
        if (relay_url and relay_secret) or apple_token:
            return {
                "channel": "imessage",
                "provider": "imessage_relay",
                "configured": True,
                "required_env_vars": ["IMESSAGE_RELAY_URL", "IMESSAGE_RELAY_SECRET", "IMESSAGE_WEBHOOK_SECRET"],
            }
        return {
            "channel": "imessage",
            "provider": "dry_run",
            "configured": False,
            "required_env_vars": ["IMESSAGE_RELAY_URL", "IMESSAGE_RELAY_SECRET", "IMESSAGE_WEBHOOK_SECRET"],
        }

    return {"channel": ch, "provider": "dry_run", "configured": False, "required_env_vars": []}


async def send_channel_message(
    channel: str,
    address: str,
    body: str,
    client: Optional[httpx.AsyncClient] = None,
    buttons: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """Send outbound message across WhatsApp, SMS, Telegram, or iMessage with dry_run fallback."""
    ch = (channel or "").strip().lower()
    norm_addr = normalize_channel_address(ch, address)
    if not norm_addr:
        return {
            "ok": False,
            "sent": False,
            "channel": ch,
            "provider": detect_channel_provider(ch)["provider"],
            "status": "failed",
            "error": f"Invalid {ch} address",
        }

    norm_buttons = wa_mod._normalize_interactive_buttons(buttons) if buttons else []

    if ch == "whatsapp":
        if norm_buttons:
            res = await wa_mod.send_whatsapp_interactive_buttons(norm_addr, body, norm_buttons, client=client)
        else:
            res = await wa_mod.send_whatsapp_text(norm_addr, body, client=client)
        return {"channel": "whatsapp", "address": norm_addr, **res}

    chunks = format_for_channel(ch, body)
    if not chunks:
        return {
            "ok": False,
            "sent": False,
            "channel": ch,
            "provider": detect_channel_provider(ch)["provider"],
            "status": "failed",
            "error": "Message body is empty",
        }

    p_info = detect_channel_provider(ch)
    provider = p_info["provider"]
    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "channel": ch,
            "address": norm_addr,
            "provider": "dry_run",
            "status": "dry_run",
            "chunks": len(chunks),
            "formatted_body": "\n\n".join(chunks),
            **({"buttons": norm_buttons} if norm_buttons else {}),
            "provider_message_id": None,
        }

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    message_ids: List[str] = []
    try:
        if ch == "sms" and provider == "twilio_sms":
            sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
            token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
            tw_from = (os.environ.get("TWILIO_SMS_FROM") or "").strip()
            url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
            for chunk in chunks:
                resp = await http_client.post(url, auth=(sid, token), data={"From": tw_from, "To": norm_addr, "Body": chunk})
                if resp.status_code >= 400:
                    return {"ok": False, "sent": False, "channel": ch, "provider": provider, "status": "failed", "error": f"Twilio SMS HTTP {resp.status_code}"}
                data = resp.json() if resp.content else {}
                if isinstance(data, dict) and data.get("sid"):
                    message_ids.append(str(data["sid"]))

        elif ch == "sms" and provider == "africastalking":
            api_key = (os.environ.get("AFRICASTALKING_API_KEY") or "").strip()
            username = (os.environ.get("AFRICASTALKING_USERNAME") or "sandbox").strip()
            sender_id = (os.environ.get("AFRICASTALKING_SENDER_ID") or "").strip()
            endpoint = (
                "https://api.sandbox.africastalking.com/version1/messaging"
                if username == "sandbox"
                else "https://api.africastalking.com/version1/messaging"
            )
            for chunk in chunks:
                form_data: Dict[str, str] = {"username": username, "to": norm_addr, "message": chunk}
                if sender_id:
                    form_data["from"] = sender_id
                resp = await http_client.post(endpoint, data=form_data, headers={"apiKey": api_key, "Accept": "application/json"})
                if resp.status_code >= 400:
                    return {"ok": False, "sent": False, "channel": ch, "provider": provider, "status": "failed", "error": f"Africa's Talking HTTP {resp.status_code}"}
                data = resp.json() if resp.content else {}
                recips = ((data.get("SMSMessageData") or {}).get("Recipients") or []) if isinstance(data, dict) else []
                if recips and isinstance(recips[0], dict) and recips[0].get("messageId"):
                    message_ids.append(str(recips[0]["messageId"]))

        elif ch == "telegram":
            bot_token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
            url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
            for idx_c, chunk in enumerate(chunks):
                tg_payload: Dict[str, Any] = {"chat_id": norm_addr, "text": chunk}
                if norm_buttons and idx_c == len(chunks) - 1:
                    tg_payload["reply_markup"] = {
                        "inline_keyboard": [
                            [{"text": b["title"], "callback_data": b["id"]}] for b in norm_buttons
                        ]
                    }
                resp = await http_client.post(url, json=tg_payload)
                if resp.status_code >= 400:
                    return {"ok": False, "sent": False, "channel": ch, "provider": provider, "status": "failed", "error": f"Telegram HTTP {resp.status_code}"}
                data = resp.json() if resp.content else {}
                msg_id = ((data.get("result") or {}).get("message_id")) if isinstance(data, dict) else None
                if msg_id is not None:
                    message_ids.append(str(msg_id))

        elif ch == "imessage":
            relay_url = (os.environ.get("IMESSAGE_RELAY_URL") or "").strip()
            relay_secret = (os.environ.get("IMESSAGE_RELAY_SECRET") or os.environ.get("APPLE_MFB_TOKEN") or "").strip()
            if not relay_url:
                return {"ok": False, "sent": False, "channel": ch, "provider": provider, "status": "failed", "error": "IMESSAGE_RELAY_URL missing"}
            for chunk in chunks:
                resp = await http_client.post(
                    relay_url,
                    headers={"Authorization": f"Bearer {relay_secret}", "Content-Type": "application/json"},
                    json={"to": norm_addr, "text": chunk},
                )
                if resp.status_code >= 400:
                    return {"ok": False, "sent": False, "channel": ch, "provider": provider, "status": "failed", "error": f"iMessage Relay HTTP {resp.status_code}"}
                data = resp.json() if resp.content else {}
                if isinstance(data, dict) and data.get("id"):
                    message_ids.append(str(data["id"]))

    except Exception as exc:
        logger.warning("Channel %s send via %s failed: %s", ch, provider, exc)
        return {
            "ok": False,
            "sent": False,
            "channel": ch,
            "address": norm_addr,
            "provider": provider,
            "status": "failed",
            "error": f"Upstream {ch} delivery failed",
        }
    finally:
        if owns_client:
            await http_client.aclose()

    return {
        "ok": True,
        "sent": True,
        "dry_run": False,
        "channel": ch,
        "address": norm_addr,
        "provider": provider,
        "status": "sent",
        "chunks": len(chunks),
        "formatted_body": "\n\n".join(chunks),
        "provider_message_id": message_ids[-1] if message_ids else None,
        "provider_message_ids": message_ids,
    }


def _default_channel_binding(user_id: str, channel: str) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    return {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "channel": channel,
        "address": None,
        "display_label": None,
        "verified": False,
        "verification_code_hash": None,
        "verification_expires_at": None,
        "enabled": False,
        "daily_briefing_enabled": True,
        "daily_briefing_hour": 7,
        "weather_alerts_enabled": True,
        "hive_alerts_enabled": True,
        "hourly_report_enabled": False,
        "ceba_chat_enabled": True,
        "proactive_enabled": True,
        "preferred_language": "auto",
        "timezone": "Africa/Nairobi",
        "quiet_hours_start": None,
        "quiet_hours_end": None,
        "metadata": {},
        "last_inbound_at": None,
        "last_outbound_at": None,
        "created_at": now_iso,
        "updated_at": now_iso,
    }


def _public_binding(row: Dict[str, Any]) -> Dict[str, Any]:
    clean = dict(row)
    clean.pop("verification_code_hash", None)
    clean.pop("verification_expires_at", None)
    return clean


async def get_channel_binding(user_id: str, channel: str) -> Dict[str, Any]:
    ch = (channel or "").strip().lower()
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"ceba_channel_bindings?user_id=eq.{quote(user_id, safe='')}&channel=eq.{quote(ch, safe='')}&limit=1"
        )
        if rows:
            return rows[0]
    if (user_id, ch) in _MEM_CHANNEL_BINDINGS:
        return dict(_MEM_CHANNEL_BINDINGS[(user_id, ch)])
    if ch == "whatsapp":
        wa = await wa_mod._get_user_settings(user_id)
        if wa.get("phone_e164") or wa.get("phone_verified") or wa.get("enabled"):
            return _binding_from_wa_settings(wa)
    return _default_channel_binding(user_id, ch)


def _binding_from_wa_settings(wa: Dict[str, Any]) -> Dict[str, Any]:
    uid = str(wa.get("user_id") or "")
    base = _default_channel_binding(uid, "whatsapp")
    base.update(
        {
            "address": wa.get("phone_e164"),
            "verified": bool(wa.get("phone_verified")),
            "verification_code_hash": wa.get("verification_code_hash"),
            "verification_expires_at": wa.get("verification_expires_at"),
            "enabled": bool(wa.get("enabled")),
            "daily_briefing_enabled": bool(wa.get("daily_briefing_enabled", True)),
            "daily_briefing_hour": int(wa.get("daily_briefing_hour", 7)),
            "weather_alerts_enabled": bool(wa.get("weather_alerts_enabled", True)),
            "hive_alerts_enabled": bool(wa.get("hive_alerts_enabled", True)),
            "hourly_report_enabled": bool(wa.get("hourly_report_enabled", False)),
            "ceba_chat_enabled": bool(wa.get("ceba_chat_enabled", True)),
            "preferred_language": wa.get("preferred_language", "auto"),
            "timezone": wa.get("timezone", "Africa/Nairobi"),
            "quiet_hours_start": wa.get("quiet_hours_start"),
            "quiet_hours_end": wa.get("quiet_hours_end"),
            "last_inbound_at": wa.get("last_inbound_at"),
            "last_outbound_at": wa.get("last_outbound_at"),
            "updated_at": wa.get("updated_at") or base["updated_at"],
        }
    )
    return base


async def list_user_channel_bindings(user_id: str) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    rows_by_ch: Dict[str, Dict[str, Any]] = {}
    if sb_url and sb_key:
        db_rows = await _sb_get_rows(f"ceba_channel_bindings?user_id=eq.{quote(user_id, safe='')}&limit=10")
        for r in db_rows:
            rows_by_ch[str(r.get("channel") or "")] = r

    for (uid, ch), row in _MEM_CHANNEL_BINDINGS.items():
        if uid == user_id and ch not in rows_by_ch:
            rows_by_ch[ch] = dict(row)

    if "whatsapp" not in rows_by_ch:
        wa = await wa_mod._get_user_settings(user_id)
        if wa.get("phone_e164") or wa.get("phone_verified") or wa.get("enabled"):
            rows_by_ch["whatsapp"] = _binding_from_wa_settings(wa)

    out: List[Dict[str, Any]] = []
    for ch in SUPPORTED_CHANNELS:
        out.append(rows_by_ch.get(ch) or _default_channel_binding(user_id, ch))
    return out


async def check_address_conflict(user_id: str, channel: str, address: str) -> bool:
    """Return True if `(channel, address)` is already owned/verified by another `user_id`."""
    ch = (channel or "").strip().lower()
    addr = (address or "").strip()
    if not ch or not addr:
        return False

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"ceba_channel_bindings?channel=eq.{quote(ch, safe='')}&address=eq.{quote(addr, safe='')}&select=user_id&limit=5"
        )
        if any(str(r.get("user_id") or "") != user_id for r in rows):
            return True
        if ch == "whatsapp":
            wa_rows = await _sb_get_rows(
                f"whatsapp_user_settings?phone_e164=eq.{quote(addr, safe='')}&select=user_id&limit=5"
            )
            if any(str(r.get("user_id") or "") != user_id for r in wa_rows):
                return True

    for (uid, b_ch), row in list(_MEM_CHANNEL_BINDINGS.items()):
        if (
            b_ch == "whatsapp"
            and not (sb_url and sb_key)
            and uid in _MEM_WA_MIRRORED_USERS
            and uid not in wa_mod._MEM_SETTINGS_BY_USER
        ):
            _MEM_CHANNEL_BINDINGS.pop((uid, b_ch), None)
            _MEM_WA_MIRRORED_USERS.discard(uid)
            continue
        if b_ch == ch and uid != user_id and row.get("address") == addr:
            return True

    if ch == "whatsapp":
        for uid, row in wa_mod._MEM_SETTINGS_BY_USER.items():
            if uid != user_id and row.get("phone_e164") == addr:
                return True

    return False


async def upsert_channel_binding(
    user_id: str,
    channel: str,
    patch: Dict[str, Any],
    *,
    mirror_whatsapp: bool = True,
) -> Dict[str, Any]:
    ch = (channel or "").strip().lower()
    existing = await get_channel_binding(user_id, ch)
    now_iso = datetime.now(timezone.utc).isoformat()
    merged = {
        **_default_channel_binding(user_id, ch),
        **existing,
        **patch,
        "user_id": user_id,
        "channel": ch,
        "updated_at": now_iso,
    }
    if not merged.get("address"):
        merged["address"] = None

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key and merged.get("address"):
        try:
            db_payload = {k: v for k, v in merged.items() if k != "id"}
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_channel_bindings?on_conflict=user_id,channel",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=representation"),
                    json=db_payload,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        merged = data[0]
        except Exception as exc:
            logger.warning("Supabase upsert ceba_channel_bindings failed: %s", exc)

    if len(_MEM_CHANNEL_BINDINGS) >= _MEM_MAX_BINDINGS:
        _MEM_CHANNEL_BINDINGS.clear()
        _MEM_WA_MIRRORED_USERS.clear()
    _MEM_CHANNEL_BINDINGS[(user_id, ch)] = dict(merged)
    if ch == "whatsapp" and mirror_whatsapp:
        _MEM_WA_MIRRORED_USERS.discard(user_id)

    if ch == "whatsapp" and mirror_whatsapp:
        wa_patch = {
            "phone_e164": merged.get("address"),
            "phone_verified": bool(merged.get("verified")),
            "verification_code_hash": merged.get("verification_code_hash"),
            "verification_expires_at": merged.get("verification_expires_at"),
            "enabled": bool(merged.get("enabled")),
            "daily_briefing_enabled": bool(merged.get("daily_briefing_enabled", True)),
            "daily_briefing_hour": int(merged.get("daily_briefing_hour", 7)),
            "weather_alerts_enabled": bool(merged.get("weather_alerts_enabled", True)),
            "hive_alerts_enabled": bool(merged.get("hive_alerts_enabled", True)),
            "hourly_report_enabled": bool(merged.get("hourly_report_enabled", False)),
            "ceba_chat_enabled": bool(merged.get("ceba_chat_enabled", True)),
            "preferred_language": merged.get("preferred_language", "auto"),
            "timezone": merged.get("timezone", "Africa/Nairobi"),
            "quiet_hours_start": merged.get("quiet_hours_start"),
            "quiet_hours_end": merged.get("quiet_hours_end"),
            "last_inbound_at": merged.get("last_inbound_at"),
            "last_outbound_at": merged.get("last_outbound_at"),
            "_skip_channel_sync": True,
        }
        await wa_mod._upsert_user_settings(user_id, wa_patch)

    return merged


async def sync_whatsapp_binding_from_settings(settings_row: Dict[str, Any]) -> None:
    """Sync whatsapp_user_settings updates into ceba_channel_bindings."""
    uid = str(settings_row.get("user_id") or "")
    if not uid:
        return
    if not settings_row.get("phone_e164") and (uid, "whatsapp") not in _MEM_CHANNEL_BINDINGS:
        return
    synced = _binding_from_wa_settings(settings_row)
    await upsert_channel_binding(uid, "whatsapp", synced, mirror_whatsapp=False)
    _MEM_WA_MIRRORED_USERS.add(uid)


async def update_user_channel_preferences(
    user_id: str,
    pref_patch: Dict[str, Any],
    channel: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Update preferences on specified channel or all linked channels for `user_id`."""
    updated: List[Dict[str, Any]] = []
    if channel and channel.strip().lower() in _VALID_CHANNELS:
        ch = channel.strip().lower()
        updated.append(_public_binding(await upsert_channel_binding(user_id, ch, pref_patch)))
        return updated

    bindings = await list_user_channel_bindings(user_id)
    linked = [b for b in bindings if b.get("address") or b.get("verified") or b.get("enabled")]
    if not linked:
        updated.append(_public_binding(await upsert_channel_binding(user_id, "whatsapp", pref_patch)))
    else:
        for b in linked:
            updated.append(_public_binding(await upsert_channel_binding(user_id, str(b["channel"]), pref_patch)))
    return updated


async def get_binding_by_address(channel: str, address: str) -> Optional[Dict[str, Any]]:
    ch = (channel or "").strip().lower()
    addr = (address or "").strip()
    if not ch or not addr:
        return None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"ceba_channel_bindings?channel=eq.{quote(ch, safe='')}&address=eq.{quote(addr, safe='')}&limit=1"
        )
        if rows:
            return rows[0]
    for (_, b_ch), row in _MEM_CHANNEL_BINDINGS.items():
        if b_ch == ch and row.get("address") == addr:
            return dict(row)
    if ch == "whatsapp":
        wa = await wa_mod._get_settings_by_phone(addr)
        if wa:
            return _binding_from_wa_settings(wa)
    return None


async def list_all_active_binding_user_ids() -> List[str]:
    """Return deduplicated user IDs with at least one verified & enabled binding or whatsapp_user_settings."""
    uids: List[str] = []
    seen: set[str] = set()

    def _add(uid_val: Any) -> None:
        s = str(uid_val or "").strip()
        if s and s not in seen:
            seen.add(s)
            uids.append(s)

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        cb_rows = await _sb_get_rows(
            "ceba_channel_bindings?enabled=eq.true&verified=eq.true&select=user_id&limit=500"
        )
        for r in cb_rows:
            _add(r.get("user_id"))
        wa_rows = await _sb_get_rows(
            "whatsapp_user_settings?enabled=eq.true&phone_verified=eq.true&select=user_id&limit=500"
        )
        for r in wa_rows:
            _add(r.get("user_id"))

    for (uid, _), row in _MEM_CHANNEL_BINDINGS.items():
        if row.get("enabled") and row.get("verified") and row.get("address"):
            _add(uid)
    for uid, row in wa_mod._MEM_SETTINGS_BY_USER.items():
        if row.get("enabled") and row.get("phone_verified") and row.get("phone_e164"):
            _add(uid)

    return uids


async def _has_channel_message_id(channel: str, provider_message_id: Optional[str]) -> bool:
    pid = (provider_message_id or "").strip()
    if not pid:
        return False
    dedupe = f"{channel}:{pid}"
    if dedupe in _MEM_CHANNEL_SEEN_IDS:
        return True
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"ceba_messages?channel=eq.{quote(channel, safe='')}&provider_message_id=eq.{quote(pid, safe='')}&select=id&limit=1"
        )
        if rows:
            _MEM_CHANNEL_SEEN_IDS[dedupe] = datetime.now(timezone.utc).timestamp()
            return True
    return False


async def insert_channel_message(
    *,
    user_id: str,
    channel: str,
    address: str,
    direction: str,
    category: str,
    body: str,
    provider: str,
    status: str,
    provider_message_id: Optional[str] = None,
    ceba_provider: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    mirror_whatsapp: bool = True,
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    ch = channel if channel in _VALID_CHANNELS else "whatsapp"
    clean_body = (body or "").strip() or "(empty)"
    pid = (provider_message_id or "").strip() or None
    if pid:
        if len(_MEM_CHANNEL_SEEN_IDS) >= _MEM_MAX_SEEN_IDS:
            _MEM_CHANNEL_SEEN_IDS.clear()
        _MEM_CHANNEL_SEEN_IDS[f"{ch}:{pid}"] = datetime.now(timezone.utc).timestamp()

    safe_cat = category if category in _VALID_MSG_CATEGORIES else "ceba_chat"
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "channel": ch,
        "address": address,
        "direction": direction if direction in ("inbound", "outbound") else "outbound",
        "category": safe_cat,
        "body": clean_body,
        "provider": provider or "dry_run",
        "provider_message_id": pid,
        "status": status if status in ("queued", "sent", "delivered", "read", "received", "failed", "dry_run") else "dry_run",
        "ceba_provider": ceba_provider,
        "metadata": metadata if isinstance(metadata, dict) else {},
        "created_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_messages",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase insert ceba_messages failed: %s", exc)

    _MEM_CHANNEL_MESSAGES.insert(0, dict(record))
    if len(_MEM_CHANNEL_MESSAGES) > _MEM_MAX_MESSAGES:
        del _MEM_CHANNEL_MESSAGES[_MEM_MAX_MESSAGES:]

    if ch == "whatsapp" and mirror_whatsapp:
        wa_cat = safe_cat if safe_cat in wa_mod._VALID_CATEGORIES else "ceba_chat"
        await wa_mod._insert_whatsapp_message(
            user_id=user_id,
            phone_e164=address,
            direction=record["direction"],
            category=wa_cat,
            body=clean_body,
            provider=record["provider"],
            status=record["status"],
            provider_message_id=pid,
            ceba_provider=ceba_provider,
            metadata={**(record["metadata"] or {}), "_skip_channel_mirror": True},
        )

    return record


async def list_channel_messages(
    user_id: str,
    *,
    channel: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    cap = max(1, min(100, int(limit)))
    ch_filter = (channel or "").strip().lower()
    if ch_filter and ch_filter not in _VALID_CHANNELS:
        ch_filter = ""

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        query = f"ceba_messages?user_id=eq.{quote(user_id, safe='')}&order=created_at.desc&limit={cap}"
        if ch_filter:
            query += f"&channel=eq.{quote(ch_filter, safe='')}"
        rows = await _sb_get_rows(query)
        if rows:
            return rows

    return [
        dict(m)
        for m in _MEM_CHANNEL_MESSAGES
        if m.get("user_id") == user_id and (not ch_filter or m.get("channel") == ch_filter)
    ][:cap]


async def process_inbound_channel_message(
    channel: str,
    address_raw: str,
    text: str,
    provider: str = "dry_run",
    provider_message_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Unified inbound processor across WhatsApp, SMS, Telegram, and iMessage."""
    ch = (channel or "").strip().lower()
    if ch == "whatsapp":
        return await wa_mod.process_inbound_whatsapp_message(
            phone_raw=address_raw,
            text=text,
            provider=provider,
            provider_message_id=provider_message_id,
        )

    addr = normalize_channel_address(ch, address_raw)
    if not addr:
        return {"ok": False, "error": f"Invalid {ch} address"}

    if await _has_channel_message_id(ch, provider_message_id):
        return {"ok": True, "deduplicated": True, "channel": ch, "provider_message_id": provider_message_id}

    cleaned = (text or "").strip()
    binding = await get_binding_by_address(ch, addr)
    if not binding:
        reply = (
            f"🐝 *BeeYield {ch.title()}*: This {ch} handle is not yet linked to a BeeYield account. "
            "Sign in to your BeeYield Dashboard -> Messaging Settings to link and verify it."
        )
        delivery = await send_channel_message(ch, addr, reply)
        return {"ok": True, "linked": False, "channel": ch, "action": "unlinked_prompt", "delivery": delivery}

    user_id = str(binding["user_id"])
    now_iso = datetime.now(timezone.utc).isoformat()
    await upsert_channel_binding(user_id, ch, {"last_inbound_at": now_iso})

    lang = wa_mod._resolve_lang(str(binding.get("preferred_language") or "auto"), cleaned)
    upper = cleaned.upper()

    otp_match = re.match(r"^(?:VERIFY\s+)?(\d{6})$", upper)
    verdict = parse_farmer_sms_reply(cleaned) if cleaned else "unsure"
    is_verdict_cmd = verdict in ("confirmed", "false_alarm") and len(cleaned) <= 24
    is_help_cmd = upper in ("HI", "HELLO", "HABARI", "HELP", "MENU", "MSAADA")
    is_inspect_prompt = upper == "__CMD_INSPECT__"

    inbound_cat = "ceba_chat"
    inbound_meta: Dict[str, Any] = {}
    if otp_match:
        inbound_cat = "verification"
    elif upper in ("STOP", "UNSUBSCRIBE", "OPT OUT", "ACHA", "START", "SUBSCRIBE", "OPT IN", "ANZA") or is_help_cmd:
        inbound_cat = "system"
    elif is_verdict_cmd:
        inbound_cat = "hive_alert"
        inbound_meta["verdict"] = verdict
    elif upper in ("BRIEF", "REPORT", "DAILY", "RIPOTI"):
        inbound_cat = "daily_briefing"
    elif upper in ("STATUS", "HIVES", "HALI"):
        inbound_cat = "hive_alert"

    await insert_channel_message(
        user_id=user_id,
        channel=ch,
        address=addr,
        direction="inbound",
        category=inbound_cat,
        body=cleaned or "(empty)",
        provider=provider,
        status="received",
        provider_message_id=provider_message_id,
        metadata=inbound_meta,
    )

    reply_text = ""
    outbound_cat = inbound_cat
    ceba_provider: Optional[str] = None
    outbound_meta: Dict[str, Any] = {"verdict": verdict} if is_verdict_cmd else {}
    outbound_buttons: Optional[List[Dict[str, str]]] = None

    if is_help_cmd:
        reply_text = wa_mod._onboarding_help_text(lang)
        outbound_buttons = wa_mod._onboarding_menu_buttons(lang)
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
    elif upper in ("STOP", "UNSUBSCRIBE", "OPT OUT", "ACHA"):
        await upsert_channel_binding(user_id, ch, {"enabled": False})
        reply_text = (
            f"Umesitisha arifa za BeeYield ({ch}). Jibu START wakati wowote kuwasha tena."
            if lang == "sw"
            else f"You have been unsubscribed from BeeYield {ch} notifications. Reply START anytime to re-enable."
        )
        outbound_cat = "system"
    elif upper in ("START", "SUBSCRIBE", "OPT IN", "ANZA"):
        await upsert_channel_binding(user_id, ch, {"enabled": True})
        reply_text = (
            f"Arifa za BeeYield ({ch}) zimewashwa tena! Jibu BRIEF kupata ripoti ya leo."
            if lang == "sw"
            else f"BeeYield {ch} notifications are now enabled! Reply BRIEF for today's report."
        )
        outbound_cat = "system"
    elif otp_match:
        code = otp_match.group(1)
        expected_hash = binding.get("verification_code_hash") or ""
        expires_raw = binding.get("verification_expires_at")
        not_expired = False
        if expires_raw:
            try:
                exp_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
                not_expired = exp_dt > datetime.now(timezone.utc)
            except ValueError:
                not_expired = False
        if expected_hash and not_expired and hmac.compare_digest(expected_hash, _otp_hash(user_id, ch, code)):
            await upsert_channel_binding(
                user_id,
                ch,
                {
                    "verified": True,
                    "enabled": True,
                    "verification_code_hash": None,
                    "verification_expires_at": None,
                },
            )
            reply_text = (
                f"✅ Akaunti yako ya {ch} imethibitishwa na kuwashwa kwenye BeeYield!"
                if lang == "sw"
                else f"✅ Your {ch} channel is verified and enabled on BeeYield!"
            )
        else:
            reply_text = (
                "❌ Msimbo wa uthibitisho si sahihi au muda wake umeisha. Omba msimbo mpya kwenye dashibodi."
                if lang == "sw"
                else "❌ Invalid or expired verification code. Request a new code from your BeeYield Dashboard."
            )
        outbound_cat = "verification"
    elif is_verdict_cmd:
        reply_text = (
            f"✅ Asante! Jibu lako (*{'Kweli' if verdict == 'confirmed' else 'Sio Kweli'}*) limehifadhiwa kuboresha CEBA AI."
            if lang == "sw"
            else f"✅ Thank you! Ground-truth verdict recorded (*{verdict}*) for CEBA AI calibration."
        )
        outbound_cat = "hive_alert"
    elif upper in ("BRIEF", "REPORT", "DAILY", "RIPOTI"):
        ctx = await wa_mod._load_user_whatsapp_context(user_id)
        reply_text = wa_mod._build_user_daily_briefing_text(ctx, language=lang, category="daily_briefing")
        outbound_cat = "daily_briefing"
    elif upper in ("STATUS", "HIVES", "HALI"):
        ctx = await wa_mod._load_user_whatsapp_context(user_id)
        reply_text = wa_mod._build_user_daily_briefing_text(ctx, language=lang, category="hive_alert")
        outbound_cat = "hive_alert"
    else:
        if binding.get("ceba_chat_enabled") is False:
            reply_text = (
                "Gumzo la CEBA AI limezimwa katika mipangilio yako. Liwashe kwenye dashibodi."
                if lang == "sw"
                else "CEBA AI chat is disabled in your channel settings. Enable it in your BeeYield Dashboard."
            )
            outbound_cat = "system"
        else:
            ctx = await wa_mod._load_user_whatsapp_context(user_id)
            agent_res = await detect_and_execute_agent_turn(user_id, cleaned, ch, ctx, lang=lang)
            if agent_res and agent_res.get("handled"):
                chunks = format_for_channel(ch, str(agent_res.get("reply") or ""))
                reply_text = "\n\n".join(chunks) if chunks else str(agent_res.get("reply") or "")
                outbound_cat = "agent_action"
                ceba_provider = "ceba_agent_tools"
                outbound_meta["tool_name"] = agent_res.get("tool_name")
                outbound_meta["tool_status"] = agent_res.get("status")
            else:
                for cand in extract_memory_candidates(cleaned):
                    await upsert_memory(
                        user_id,
                        memory_key=cand["memory_key"],
                        content=cand["content"],
                        category=cand["category"],
                        source_channel=ch,
                        is_pinned=bool(cand.get("is_pinned")),
                        confidence=float(cand.get("confidence", 0.95)),
                    )
                ctx["memories"] = await retrieve_relevant_memories(user_id, cleaned, limit=12)
                recent = await list_channel_messages(user_id, channel=ch, limit=6)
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
                raw_reply, ceba_provider = await _resolve_beegpt(
                    {
                        "messages": history[-6:],
                        "promptVariant": "whatsapp_concise",
                        "language": lang,
                        "telemetryContext": ctx,
                    }
                )
                chunks = format_for_channel(ch, raw_reply)
                reply_text = "\n\n".join(chunks) if chunks else raw_reply
                outbound_cat = "ceba_chat"

    delivery = await send_channel_message(ch, addr, reply_text, buttons=outbound_buttons)
    await upsert_channel_binding(user_id, ch, {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
    out_msg = await insert_channel_message(
        user_id=user_id,
        channel=ch,
        address=addr,
        direction="outbound",
        category=outbound_cat,
        body=reply_text,
        provider=str(delivery.get("provider") or provider),
        status=str(delivery.get("status") or "dry_run"),
        provider_message_id=delivery.get("provider_message_id"),
        ceba_provider=ceba_provider,
        metadata=outbound_meta,
    )
    return {
        "ok": True,
        "linked": True,
        "channel": ch,
        "user_id": user_id,
        "category": outbound_cat,
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        **({"buttons": outbound_buttons} if outbound_buttons else {}),
        "delivery": delivery,
        "message_id": out_msg["id"],
        "sensors_connected": False,
    }


def _hash_webhook_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def _sanitize_webhook_key(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row.get("id"),
        "label": row.get("label"),
        "key_prefix": row.get("key_prefix"),
        "revoked": bool(row.get("revoked", False)),
        "last_used_at": row.get("last_used_at"),
        "created_at": row.get("created_at"),
    }


async def _list_webhook_keys(user_id: str) -> List[Dict[str, Any]]:
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(
            f"ceba_webhook_keys?user_id=eq.{quote(user_id, safe='')}&order=created_at.desc&limit=50"
        )
        if rows:
            return [_sanitize_webhook_key(r) for r in rows]
    return [_sanitize_webhook_key(r) for r in _MEM_WEBHOOK_KEYS_BY_USER.get(user_id, [])]


async def _create_webhook_key(user_id: str, label: str) -> Tuple[Dict[str, Any], str]:
    raw_key = f"ceba_wh_{secrets.token_urlsafe(24)}"
    key_hash = _hash_webhook_key(raw_key)
    key_prefix = raw_key[:16]
    now_iso = datetime.now(timezone.utc).isoformat()
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "label": label[:80],
        "key_prefix": key_prefix,
        "key_hash": key_hash,
        "revoked": False,
        "last_used_at": None,
        "created_at": now_iso,
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_webhook_keys",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase insert ceba_webhook_keys failed: %s", exc)

    if len(_MEM_WEBHOOK_KEYS_BY_USER) >= _MEM_MAX_KEYS_USERS:
        _MEM_WEBHOOK_KEYS_BY_USER.clear()
        _MEM_WEBHOOK_KEYS_BY_HASH.clear()
    _MEM_WEBHOOK_KEYS_BY_USER.setdefault(user_id, []).insert(0, dict(record))
    _MEM_WEBHOOK_KEYS_BY_HASH[key_hash] = dict(record)
    return _sanitize_webhook_key(record), raw_key


async def _revoke_webhook_key(user_id: str, key_id: str) -> bool:
    revoked_any = False
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(
                    f"{sb_url}/rest/v1/ceba_webhook_keys?id=eq.{quote(key_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json={"revoked": True},
                )
                if resp.status_code < 400 and resp.content:
                    data = resp.json()
                    if isinstance(data, list) and len(data) > 0:
                        revoked_any = True
        except Exception as exc:
            logger.warning("Supabase revoke ceba_webhook_keys failed: %s", exc)

    for row in _MEM_WEBHOOK_KEYS_BY_USER.get(user_id, []):
        if str(row.get("id") or "") == key_id:
            row["revoked"] = True
            k_hash = str(row.get("key_hash") or "")
            if k_hash and k_hash in _MEM_WEBHOOK_KEYS_BY_HASH:
                _MEM_WEBHOOK_KEYS_BY_HASH[k_hash]["revoked"] = True
            revoked_any = True
    return revoked_any


async def _resolve_webhook_key_owner(raw_key: str) -> Optional[Dict[str, Any]]:
    token = (raw_key or "").strip()
    if not token:
        return None
    key_hash = _hash_webhook_key(token)
    matched: Optional[Dict[str, Any]] = None

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        rows = await _sb_get_rows(f"ceba_webhook_keys?key_hash=eq.{quote(key_hash, safe='')}&limit=1")
        if rows:
            matched = rows[0]

    if matched is None:
        mem_row = _MEM_WEBHOOK_KEYS_BY_HASH.get(key_hash)
        if mem_row:
            matched = dict(mem_row)

    if not matched:
        return None
    if not hmac.compare_digest(str(matched.get("key_hash") or ""), key_hash):
        return None
    if matched.get("revoked"):
        return None

    now_iso = datetime.now(timezone.utc).isoformat()
    matched["last_used_at"] = now_iso
    if key_hash in _MEM_WEBHOOK_KEYS_BY_HASH:
        _MEM_WEBHOOK_KEYS_BY_HASH[key_hash]["last_used_at"] = now_iso
    for row in _MEM_WEBHOOK_KEYS_BY_USER.get(str(matched.get("user_id") or ""), []):
        if str(row.get("id") or "") == str(matched.get("id") or ""):
            row["last_used_at"] = now_iso
            break
    if sb_url and sb_key and matched.get("id"):
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.patch(
                    f"{sb_url}/rest/v1/ceba_webhook_keys?id=eq.{quote(str(matched['id']), safe='')}",
                    headers=_sb_headers(sb_key),
                    json={"last_used_at": now_iso},
                )
        except Exception:
            pass
    return matched


def _verify_imessage_webhook(raw_body: bytes, request: Request) -> bool:
    secret = (os.environ.get("IMESSAGE_WEBHOOK_SECRET") or "").strip()
    if not secret:
        return False
    relay_hdr = (request.headers.get("X-Relay-Secret") or request.headers.get("x-relay-secret") or "").strip()
    if relay_hdr and hmac.compare_digest(relay_hdr, secret):
        return True
    sig_hdr = (request.headers.get("X-iMessage-Signature") or request.headers.get("x-imessage-signature") or "").strip().lower()
    if sig_hdr.startswith("sha256="):
        digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest().lower()
        return hmac.compare_digest(f"sha256={digest}", sig_hdr)
    return False


def _verify_telegram_webhook(request: Request) -> bool:
    secret = (os.environ.get("TELEGRAM_WEBHOOK_SECRET") or "").strip()
    if not secret:
        return False
    token_hdr = (
        request.headers.get("X-Telegram-Bot-Api-Secret-Token")
        or request.headers.get("x-telegram-bot-api-secret-token")
        or ""
    ).strip()
    return bool(token_hdr and hmac.compare_digest(token_hdr, secret))


def _verify_sms_webhook(request: Request, form_params: Dict[str, str]) -> Tuple[bool, str]:
    at_secret = (os.environ.get("AFRICASTALKING_WEBHOOK_SECRET") or "").strip()
    at_hdr = (request.headers.get("X-AT-Webhook-Secret") or request.headers.get("x-at-webhook-secret") or "").strip()
    if at_secret and at_hdr and hmac.compare_digest(at_hdr, at_secret):
        return True, "africastalking"

    tw_sig = (request.headers.get("X-Twilio-Signature") or request.headers.get("x-twilio-signature") or "").strip()
    if tw_sig:
        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
        forwarded_url = f"{proto}://{host}{request.url.path}" if host else str(request.url)
        if wa_mod.verify_twilio_signature(str(request.url), form_params, tw_sig) or wa_mod.verify_twilio_signature(
            forwarded_url, form_params, tw_sig
        ):
            return True, "twilio_sms"

    return False, "unauthorized"


def register_messaging_routes(app: FastAPI) -> None:
    """Register unified multi-channel messaging, recipe, memory, tool & webhook routes."""

    @app.get("/api/v1/messaging/channels")
    @app.get("/api/v1/messaging/channels/")
    async def list_messaging_channels(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        bindings = await list_user_channel_bindings(uid)
        return JSONResponse(
            content={
                "channels": [_public_binding(b) for b in bindings],
                "providers": {ch: detect_channel_provider(ch) for ch in SUPPORTED_CHANNELS},
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.put("/api/v1/messaging/channels/{channel}")
    @app.put("/api/v1/messaging/channels/{channel}/")
    async def update_messaging_channel(channel: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        ch = channel.strip().lower()
        if ch not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch}"}, headers=cors)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        uid = str(user["id"])
        current = await get_channel_binding(uid, ch)
        patch: Dict[str, Any] = {}

        if "address" in body or "phone_e164" in body or "phone" in body:
            raw_addr = body.get("address")
            if raw_addr is None:
                raw_addr = body.get("phone_e164") if "phone_e164" in body else body.get("phone")
            if raw_addr in (None, ""):
                patch["address"] = None
                patch["verified"] = False
            else:
                norm = normalize_channel_address(ch, str(raw_addr))
                if not norm:
                    return JSONResponse(status_code=400, content={"error": f"Invalid {ch} address format"}, headers=cors)
                if await check_address_conflict(uid, ch, norm):
                    return JSONResponse(
                        status_code=409,
                        content={"error": f"This {ch} address is already linked to another BeeYield account."},
                        headers=cors,
                    )
                if norm != current.get("address"):
                    patch["verified"] = False
                    patch["verification_code_hash"] = None
                    patch["verification_expires_at"] = None
                patch["address"] = norm

        if "display_label" in body:
            patch["display_label"] = str(body["display_label"] or "").strip()[:120] or None

        for bool_field in (
            "enabled",
            "daily_briefing_enabled",
            "weather_alerts_enabled",
            "hive_alerts_enabled",
            "hourly_report_enabled",
            "ceba_chat_enabled",
            "proactive_enabled",
        ):
            if bool_field in body:
                patch[bool_field] = bool(body[bool_field])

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
                return JSONResponse(status_code=400, content={"error": "preferred_language must be en, sw, or auto"}, headers=cors)
            patch["preferred_language"] = lang

        if "timezone" in body:
            valid_tz = validate_timezone_name(body["timezone"])
            if not valid_tz:
                return JSONResponse(status_code=400, content={"error": "Invalid IANA timezone"}, headers=cors)
            patch["timezone"] = valid_tz

        updated = await upsert_channel_binding(uid, ch, patch)
        return JSONResponse(
            content={
                "binding": _public_binding(updated),
                "provider_status": detect_channel_provider(ch),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/channels/{channel}/verify/request")
    @app.post("/api/v1/messaging/channels/{channel}/verify/request/")
    async def request_channel_verification(channel: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        ch = channel.strip().lower()
        if ch not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch}"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_verify_req:{uid}:{ch}", max_requests=5, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Too many verification attempts. Try again later."}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}

        current = await get_channel_binding(uid, ch)
        raw_addr = body.get("address") or body.get("phone_e164") or body.get("phone") or current.get("address") or ""
        addr = normalize_channel_address(ch, str(raw_addr))
        if not addr:
            return JSONResponse(status_code=400, content={"error": f"Valid {ch} address is required"}, headers=cors)

        if await check_address_conflict(uid, ch, addr):
            return JSONResponse(
                status_code=409,
                content={"error": f"This {ch} address is already linked to another BeeYield account."},
                headers=cors,
            )

        code = f"{secrets.randbelow(900000) + 100000:06d}"
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
        await upsert_channel_binding(
            uid,
            ch,
            {
                "address": addr,
                "verified": False,
                "verification_code_hash": _otp_hash(uid, ch, code),
                "verification_expires_at": expires_at,
            },
        )

        lang = wa_mod._resolve_lang(str(current.get("preferred_language") or "auto"), "")
        otp_msg = (
            f"🐝 *BeeYield {ch.title()} Verification*\n\nYour 6-digit verification code is *{code}* (expires in 15 minutes)."
            if lang != "sw"
            else f"🐝 *Uthibitisho wa BeeYield ({ch})*\n\nMsimbo wako wa tarakimu 6 ni *{code}* (muda: dakika 15)."
        )
        delivery = await send_channel_message(ch, addr, otp_msg)
        await insert_channel_message(
            user_id=uid,
            channel=ch,
            address=addr,
            direction="outbound",
            category="verification",
            body=f"BeeYield {ch} 6-digit verification code dispatched.",
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
        )

        resp_payload: Dict[str, Any] = {
            "status": "verification_sent",
            "channel": ch,
            "address": addr,
            "expires_at": expires_at,
            "provider": delivery.get("provider"),
            "delivery_status": delivery.get("status"),
            "sensors_connected": False,
        }
        if delivery.get("provider") == "dry_run":
            resp_payload["dry_run_code"] = code
        return JSONResponse(content=resp_payload, headers=cors)

    @app.post("/api/v1/messaging/channels/{channel}/verify/confirm")
    @app.post("/api/v1/messaging/channels/{channel}/verify/confirm/")
    async def confirm_channel_verification(channel: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        ch = channel.strip().lower()
        if ch not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch}"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_verify_conf:{uid}:{ch}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Too many confirmation attempts. Try again later."}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        code = str((body or {}).get("code") or "").strip() if isinstance(body, dict) else ""
        if not re.match(r"^\d{6}$", code):
            return JSONResponse(status_code=400, content={"error": "6-digit verification code required"}, headers=cors)

        binding = await get_channel_binding(uid, ch)
        expected_hash = binding.get("verification_code_hash") or ""
        expires_raw = binding.get("verification_expires_at")
        not_expired = False
        if expires_raw:
            try:
                exp_dt = datetime.fromisoformat(str(expires_raw).replace("Z", "+00:00"))
                not_expired = exp_dt > datetime.now(timezone.utc)
            except ValueError:
                not_expired = False

        if not expected_hash or not not_expired or not hmac.compare_digest(expected_hash, _otp_hash(uid, ch, code)):
            return JSONResponse(status_code=400, content={"error": "Invalid or expired verification code"}, headers=cors)

        updated = await upsert_channel_binding(
            uid,
            ch,
            {
                "verified": True,
                "enabled": True,
                "verification_code_hash": None,
                "verification_expires_at": None,
            },
        )
        return JSONResponse(
            content={
                "verified": True,
                "channel": ch,
                "binding": _public_binding(updated),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/send")
    @app.post("/api/v1/messaging/send/")
    async def send_messaging_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_send:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}

        ch = str(body.get("channel") or "whatsapp").strip().lower()
        if ch not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch}"}, headers=cors)

        binding = await get_channel_binding(uid, ch)
        addr = binding.get("address")
        if not addr or not binding.get("verified"):
            return JSONResponse(
                status_code=400,
                content={"error": f"Verify your {ch} channel before sending messages"},
                headers=cors,
            )

        category = str(body.get("category") or "daily_briefing").strip().lower()
        if category not in _VALID_MSG_CATEGORIES:
            category = "system"
        lang = wa_mod._resolve_lang(str(body.get("language") or binding.get("preferred_language") or "auto"), "")
        custom_msg = str(body.get("message") or "").strip()

        if custom_msg:
            message_text = custom_msg
        else:
            ctx = await wa_mod._load_user_whatsapp_context(
                uid,
                user_email=str(user.get("email") or ""),
                user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
            )
            message_text = wa_mod._build_user_daily_briefing_text(ctx, language=lang, category=category)

        delivery = await send_channel_message(ch, str(addr), message_text)
        await upsert_channel_binding(uid, ch, {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
        msg_row = await insert_channel_message(
            user_id=uid,
            channel=ch,
            address=str(addr),
            direction="outbound",
            category=category,
            body=message_text,
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
        )
        return JSONResponse(
            content={
                "status": delivery.get("status"),
                "channel": ch,
                "delivery": delivery,
                "message": msg_row,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/ceba-test")
    @app.post("/api/v1/messaging/ceba-test/")
    async def ceba_messaging_test_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_ceba_test:{uid}", max_requests=25, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        prompt = str(body.get("prompt") or body.get("message") or "").strip()
        raw_image_b64 = body.get("image_base64")
        raw_image_type = str(body.get("image_type") or "image/jpeg").strip()
        has_image = raw_image_b64 is not None and str(raw_image_b64).strip() != ""
        if not prompt and not has_image:
            return JSONResponse(status_code=400, content={"error": "prompt or image_base64 is required"}, headers=cors)
        if not prompt:
            prompt = "Analyze this hive comb photo"

        ch = str(body.get("channel") or "whatsapp").strip().lower()
        if ch not in _VALID_CHANNELS:
            ch = "whatsapp"

        binding = await get_channel_binding(uid, ch)
        lang_pref = str(body.get("language") or binding.get("preferred_language") or "auto").strip().lower()
        resolved_lang = wa_mod._resolve_lang(lang_pref, prompt)
        ctx = await wa_mod._load_user_whatsapp_context(
            uid,
            user_email=str(user.get("email") or ""),
            user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
        )

        agent_res: Optional[Dict[str, Any]] = None
        buttons_preview: Optional[List[Dict[str, str]]] = None
        if has_image:
            clean_b64, _, img_err = wa_mod._decode_image_b64_safe(str(raw_image_b64))
            if img_err or not clean_b64:
                return JSONResponse(status_code=400, content={"error": img_err or "Invalid image_base64"}, headers=cors)
            triage = await wa_mod.analyze_inbound_bee_photo(
                clean_b64,
                raw_image_type,
                prompt,
                uid,
                ctx,
                lang=resolved_lang,
                completion_fn=_resolve_beegpt,
            )
            if not triage.get("ok"):
                return JSONResponse(status_code=400, content={"error": triage.get("error") or "Invalid image"}, headers=cors)
            raw_reply = str(triage.get("reply") or "")
            ceba_provider = str(triage.get("ceba_provider") or "beevision")
            out_cat = "ceba_chat"
        elif prompt.upper() in ("HI", "HELLO", "HABARI", "HELP", "MENU", "MSAADA"):
            raw_reply = wa_mod._onboarding_help_text(resolved_lang)
            buttons_preview = wa_mod._onboarding_menu_buttons(resolved_lang)
            ceba_provider = "system"
            out_cat = "system"
        else:
            if body.get("execute_tools", True):
                agent_res = await detect_and_execute_agent_turn(uid, prompt, ch, ctx, lang=resolved_lang)

            if agent_res and agent_res.get("handled"):
                raw_reply = str(agent_res.get("reply") or "")
                ceba_provider = "ceba_agent_tools"
                out_cat = "agent_action"
            else:
                for cand in extract_memory_candidates(prompt):
                    await upsert_memory(
                        uid,
                        memory_key=cand["memory_key"],
                        content=cand["content"],
                        category=cand["category"],
                        source_channel=ch,
                        is_pinned=bool(cand.get("is_pinned")),
                        confidence=float(cand.get("confidence", 0.95)),
                    )
                ctx["memories"] = await retrieve_relevant_memories(uid, prompt, limit=12)
                raw_reply, ceba_provider = await _resolve_beegpt(
                    {
                        "messages": [{"role": "user", "content": prompt}],
                        "promptVariant": "whatsapp_concise",
                        "language": lang_pref if lang_pref in ("en", "sw") else "",
                        "telemetryContext": ctx,
                    }
                )
                out_cat = "ceba_chat"

        chunks = format_for_channel(ch, raw_reply)
        formatted = "\n\n".join(chunks) if chunks else raw_reply

        delivery: Optional[Dict[str, Any]] = None
        if body.get("deliver") and binding.get("address") and binding.get("verified"):
            delivery = await send_channel_message(ch, str(binding["address"]), formatted, buttons=buttons_preview)
            await insert_channel_message(
                user_id=uid,
                channel=ch,
                address=str(binding["address"]),
                direction="outbound",
                category=out_cat,
                body=formatted,
                provider=str(delivery.get("provider") or "dry_run"),
                status=str(delivery.get("status") or "dry_run"),
                provider_message_id=delivery.get("provider_message_id"),
                ceba_provider=ceba_provider,
                metadata={"tool_name": agent_res.get("tool_name")} if (agent_res and agent_res.get("handled")) else {},
            )

        return JSONResponse(
            content={
                "channel": ch,
                "reply": formatted,
                "chunks": chunks,
                "ceba_provider": ceba_provider,
                "action": agent_res if (agent_res and agent_res.get("handled")) else None,
                **({"buttons": buttons_preview} if buttons_preview else {}),
                "memories_used": len(ctx.get("memories") or []),
                "sensors_connected": False,
                "sent": bool(delivery and delivery.get("sent")),
                "delivery": delivery,
            },
            headers=cors,
        )

    @app.get("/api/v1/messaging/messages")
    @app.get("/api/v1/messaging/messages/")
    async def get_messaging_messages(request: Request, channel: str = "", limit: int = 50):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        rows = await list_channel_messages(uid, channel=channel, limit=limit)
        return JSONResponse(
            content={
                "messages": rows,
                "count": len(rows),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/messaging/recipes/presets")
    @app.get("/api/v1/messaging/recipes/presets/")
    async def get_recipe_presets(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        return JSONResponse(
            content={"presets": RECIPE_PRESETS, "sensors_connected": False},
            headers=cors,
        )

    @app.get("/api/v1/messaging/recipes")
    @app.get("/api/v1/messaging/recipes/")
    async def list_user_recipes_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        rows = await list_recipes(uid)
        return JSONResponse(content={"recipes": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/recipes")
    @app.post("/api/v1/messaging/recipes/")
    async def create_user_recipe_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
        try:
            created = await create_recipe(uid, body)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content={"recipe": created, "sensors_connected": False}, headers=cors)

    @app.patch("/api/v1/messaging/recipes/{recipe_id}")
    @app.patch("/api/v1/messaging/recipes/{recipe_id}/")
    async def update_user_recipe_endpoint(recipe_id: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
        try:
            updated = await update_recipe(uid, recipe_id, body)
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        if not updated:
            return JSONResponse(status_code=404, content={"error": "Recipe not found"}, headers=cors)
        return JSONResponse(content={"recipe": updated, "sensors_connected": False}, headers=cors)

    @app.delete("/api/v1/messaging/recipes/{recipe_id}")
    @app.delete("/api/v1/messaging/recipes/{recipe_id}/")
    async def delete_user_recipe_endpoint(recipe_id: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        deleted = await delete_recipe(uid, recipe_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Recipe not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": recipe_id, "sensors_connected": False}, headers=cors)

    @app.get("/api/v1/messaging/memories")
    @app.get("/api/v1/messaging/memories/")
    async def list_memories_endpoint(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        rows = await list_memories(uid, limit=limit)
        return JSONResponse(content={"memories": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/memories")
    @app.post("/api/v1/messaging/memories/")
    async def upsert_memory_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        content = str(body.get("content") or "").strip()
        if not content:
            return JSONResponse(status_code=400, content={"error": "content is required"}, headers=cors)
        mem_key = str(body.get("memory_key") or "").strip() or re.sub(r"[^a-z0-9]+", "_", content.lower()).strip("_")[:48]
        raw_conf = body.get("confidence", 1.0)
        if raw_conf is None:
            raw_conf = 1.0
        try:
            saved = await upsert_memory(
                uid,
                memory_key=mem_key,
                content=content,
                category=str(body.get("category") or "general"),
                source_channel=str(body.get("source_channel") or "dashboard"),
                is_pinned=bool(body.get("is_pinned", False)),
                confidence=raw_conf,
            )
        except (TypeError, ValueError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
        return JSONResponse(status_code=201, content={"memory": saved, "sensors_connected": False}, headers=cors)

    @app.delete("/api/v1/messaging/memories/{memory_id}")
    @app.delete("/api/v1/messaging/memories/{memory_id}/")
    async def delete_memory_endpoint(memory_id: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        deleted = await delete_memory(uid, memory_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Memory not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": memory_id, "sensors_connected": False}, headers=cors)

    @app.get("/api/v1/messaging/actions")
    @app.get("/api/v1/messaging/actions/")
    async def list_actions_endpoint(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        rows = await list_action_logs(uid, limit=limit)
        return JSONResponse(content={"actions": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/tools/execute")
    @app.post("/api/v1/messaging/tools/execute/")
    async def execute_tool_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_tool_exec:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        tool_name = str(body.get("tool_name") or "").strip()
        if not tool_name:
            return JSONResponse(status_code=400, content={"error": "tool_name is required"}, headers=cors)
        arguments = body.get("arguments") if isinstance(body.get("arguments"), dict) else {}
        channel = str(body.get("channel") or "dashboard").strip().lower()
        ctx = await wa_mod._load_user_whatsapp_context(
            uid,
            user_email=str(user.get("email") or ""),
            user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
        )
        try:
            res = await execute_agent_tool(uid, tool_name, arguments, channel=channel, ctx=ctx)
        except (TypeError, ValueError) as exc:
            return JSONResponse(
                status_code=400,
                content={
                    "ok": False,
                    "tool_name": tool_name,
                    "status": "rejected",
                    "error": str(exc),
                    "sensors_connected": False,
                },
                headers=cors,
            )
        status_code = 200 if res.get("ok") else 400
        return JSONResponse(status_code=status_code, content=res, headers=cors)

    @app.post("/api/v1/messaging/proactive/run")
    @app.post("/api/v1/messaging/proactive/run/")
    async def run_proactive_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_proactive:{uid}", max_requests=15, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            body = {}

        force = bool(body.get("force", False))
        dry_run_preview = bool(body.get("dry_run_preview", False))
        ch_override = str(body.get("channel") or "").strip().lower() or None
        if ch_override and ch_override not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch_override}"}, headers=cors)

        rep = await run_proactive_outreach_for_user(
            uid,
            force=force,
            trigger_source="manual",
            channel_override=ch_override,
            dry_run_preview=dry_run_preview,
        )
        return JSONResponse(content=rep, headers=cors)

    @app.get("/api/v1/messaging/webhook-keys")
    @app.get("/api/v1/messaging/webhook-keys/")
    async def list_webhook_keys_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        keys = await _list_webhook_keys(uid)
        return JSONResponse(content={"keys": keys, "count": len(keys), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/webhook-keys")
    @app.post("/api/v1/messaging/webhook-keys/")
    async def create_webhook_key_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])

        if not check_rate_limit(f"msg_wh_key_create:{uid}", max_requests=10, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        if "label" in body:
            label = str(body.get("label") or "").strip()
            if not label:
                return JSONResponse(status_code=400, content={"error": "label cannot be empty"}, headers=cors)
        else:
            label = "Poke Kitchen Key"

        sanitized, raw_key = await _create_webhook_key(uid, label)
        return JSONResponse(
            status_code=201,
            content={
                "key": sanitized,
                "api_key": raw_key,
                "webhook_url": "https://www.beeyield.com/api/v1/messaging/inbound/api-message",
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.delete("/api/v1/messaging/webhook-keys/{key_id}")
    @app.delete("/api/v1/messaging/webhook-keys/{key_id}/")
    async def revoke_webhook_key_endpoint(key_id: str, request: Request):
        cors = strict_cors_headers(request)
        user = await _resolve_auth_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        revoked = await _revoke_webhook_key(uid, key_id)
        if not revoked:
            return JSONResponse(status_code=404, content={"error": "Webhook key not found"}, headers=cors)
        return JSONResponse(content={"revoked": True, "id": key_id, "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/inbound/api-message")
    @app.post("/api/v1/messaging/inbound/api-message/")
    async def inbound_api_message_endpoint(request: Request):
        cors = strict_cors_headers(request)
        auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
        token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        wh_key_hdr = (
            request.headers.get("X-CEBA-Webhook-Key")
            or request.headers.get("x-ceba-webhook-key")
            or ""
        ).strip()
        cron_secret = (os.environ.get("CRON_SECRET") or "").strip()

        key_owner: Optional[Dict[str, Any]] = None
        is_cron = False
        auth_user: Optional[Dict[str, Any]] = None

        if wh_key_hdr or token.startswith("ceba_wh_"):
            candidate_key = wh_key_hdr or token
            key_owner = await _resolve_webhook_key_owner(candidate_key)
            if not key_owner:
                return JSONResponse(status_code=401, content={"error": "Invalid or revoked webhook key"}, headers=cors)
        elif cron_secret and token and hmac.compare_digest(token, cron_secret):
            is_cron = True
        else:
            auth_user = await _resolve_auth_user(request)
            if not auth_user:
                return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        if key_owner:
            target_uid = str(key_owner["user_id"])
        elif is_cron:
            target_uid = str(body.get("user_id") or "").strip()
        else:
            target_uid = str(auth_user["id"])  # type: ignore[index]
        if not target_uid:
            return JSONResponse(status_code=400, content={"error": "user_id is required when authenticating with CRON_SECRET"}, headers=cors)

        if not check_rate_limit(f"msg_inbound_api:{target_uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        ch_override = str(body.get("channel") or "").strip().lower() or None
        if ch_override and ch_override not in _VALID_CHANNELS:
            return JSONResponse(status_code=400, content={"error": f"Unsupported channel: {ch_override}"}, headers=cors)

        event_payload = body.get("event") if isinstance(body.get("event"), dict) else {}
        if body.get("event_type") or body.get("message"):
            event_payload = {
                **event_payload,
                "event_type": body.get("event_type") or event_payload.get("event_type") or "api_message",
                "message": body.get("message") or event_payload.get("message") or "",
                "event_id": body.get("event_id") or event_payload.get("event_id") or str(uuid.uuid4()),
            }

        rep = await run_proactive_outreach_for_user(
            target_uid,
            force=bool(body.get("force", False)),
            trigger_source="api_message",
            event_payload=event_payload or None,
            channel_override=ch_override,
        )
        return JSONResponse(content=rep, headers=cors)

    @app.api_route("/api/v1/messaging/cron/proactive", methods=["POST", "GET"])
    @app.api_route("/api/v1/messaging/cron/proactive/", methods=["POST", "GET"])
    async def cron_proactive_outreach(request: Request):
        cors = strict_cors_headers(request)
        if _is_valid_cron_or_admin is not _default_is_valid_cron_or_admin:
            authorized = await _is_valid_cron_or_admin(request)
        else:
            authorized = await wa_mod._is_valid_cron_or_admin(request)
        if not authorized:
            return JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        force = (request.query_params.get("force") or "").strip().lower() in ("1", "true", "yes")
        report = await run_proactive_outreach_batch(force=force)
        return JSONResponse(content=report, headers=cors)

    @app.post("/api/v1/messaging/webhook/sms")
    @app.post("/api/v1/messaging/webhook/sms/")
    async def sms_webhook_inbound(request: Request):
        at_secret = (os.environ.get("AFRICASTALKING_WEBHOOK_SECRET") or "").strip()
        at_hdr = (request.headers.get("X-AT-Webhook-Secret") or request.headers.get("x-at-webhook-secret") or "").strip()
        at_verified = bool(at_secret and at_hdr and hmac.compare_digest(at_hdr, at_secret))
        tw_sig = (request.headers.get("X-Twilio-Signature") or request.headers.get("x-twilio-signature") or "").strip()
        tw_secret = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()

        if not at_verified and not (tw_sig and tw_secret):
            return JSONResponse(status_code=401, content={"error": "Invalid SMS webhook signature or secret"})

        content_type = (request.headers.get("content-type") or "").lower()
        params: Dict[str, str] = {}
        payload: Dict[str, Any] = {}
        if "application/json" in content_type:
            try:
                parsed = await request.json()
            except Exception:
                if not at_verified:
                    return JSONResponse(status_code=401, content={"error": "Invalid SMS webhook signature or secret"})
                return JSONResponse(status_code=400, content={"error": "Invalid JSON payload"})
            if not isinstance(parsed, dict):
                if not at_verified:
                    return JSONResponse(status_code=401, content={"error": "Invalid SMS webhook signature or secret"})
                return JSONResponse(status_code=400, content={"error": "JSON object required"})
            payload = parsed
            params = {str(k): str(v) for k, v in parsed.items()}
        else:
            try:
                form = await request.form()
            except Exception:
                if not at_verified:
                    return JSONResponse(status_code=401, content={"error": "Invalid SMS webhook signature or secret"})
                return JSONResponse(status_code=400, content={"error": "Invalid form payload"})
            params = {str(k): str(v) for k, v in form.items()}
            payload = dict(params)

        verified, provider_name = _verify_sms_webhook(request, params)
        if not verified:
            return JSONResponse(status_code=401, content={"error": "Invalid SMS webhook signature or secret"})

        sender = str(payload.get("From") or payload.get("from") or payload.get("phone") or "").strip()
        body_text = str(payload.get("Body") or payload.get("text") or payload.get("message") or "").strip()
        msg_id = str(payload.get("MessageSid") or payload.get("id") or "").strip() or None

        res: Optional[Dict[str, Any]] = None
        if sender and body_text:
            res = await process_inbound_channel_message(
                channel="sms",
                address_raw=sender,
                text=body_text,
                provider=provider_name,
                provider_message_id=msg_id,
            )

        if provider_name == "twilio_sms":
            return PlainTextResponse(content="<Response></Response>", media_type="application/xml", status_code=200)
        return JSONResponse(status_code=200, content={"status": "ok", "processed": res})

    @app.post("/api/v1/messaging/webhook/telegram")
    @app.post("/api/v1/messaging/webhook/telegram/")
    async def telegram_webhook_inbound(request: Request):
        if not _verify_telegram_webhook(request):
            return JSONResponse(status_code=401, content={"error": "Invalid Telegram webhook secret"})

        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON payload"})
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"})

        msg = payload.get("message") or payload.get("edited_message") or {}
        if not isinstance(msg, dict) or not msg:
            cb = payload.get("callback_query") or {}
            if isinstance(cb, dict):
                cb_id = str(cb.get("id") or "").strip()
                cb_data = str(cb.get("data") or "").strip()
                cb_map = {
                    "cmd_brief": "BRIEF",
                    "cmd_status": "STATUS",
                    "cmd_confirm": "1",
                    "cmd_false": "2",
                    "cmd_help": "HELP",
                    "cmd_inspect": "__CMD_INSPECT__",
                }
                mapped_data = cb_map.get(cb_data, cb_data)
                cb_chat = (cb.get("message") or {}).get("chat") or {}
                if not cb_chat and isinstance(cb.get("from"), dict) and cb["from"].get("id") is not None:
                    cb_chat = {"id": cb["from"]["id"]}
                if cb_chat.get("id") is not None:
                    msg = {
                        "chat": cb_chat,
                        "text": mapped_data,
                        "message_id": cb_id,
                    }
                    bot_token = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
                    if bot_token and cb_id:
                        try:
                            async with httpx.AsyncClient(timeout=5.0) as client:
                                await client.post(
                                    f"https://api.telegram.org/bot{bot_token}/answerCallbackQuery",
                                    json={"callback_query_id": cb_id},
                                )
                        except Exception:
                            pass

        chat = msg.get("chat") if isinstance(msg, dict) else {}
        chat_id = str((chat or {}).get("id") or "").strip()
        body_text = str((msg or {}).get("text") or "").strip()
        msg_id = str((msg or {}).get("message_id") or "").strip() or None

        res: Optional[Dict[str, Any]] = None
        if chat_id and body_text:
            res = await process_inbound_channel_message(
                channel="telegram",
                address_raw=chat_id,
                text=body_text,
                provider="telegram_bot",
                provider_message_id=msg_id,
            )
        return JSONResponse(status_code=200, content={"ok": True, "processed": res})

    @app.post("/api/v1/messaging/webhook/imessage")
    @app.post("/api/v1/messaging/webhook/imessage/")
    async def imessage_webhook_inbound(request: Request):
        raw_body = await request.body()
        if not _verify_imessage_webhook(raw_body, request):
            return JSONResponse(status_code=401, content={"error": "Invalid iMessage webhook signature or secret"})

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON payload"})
        if not isinstance(payload, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"})

        sender = str(
            payload.get("from")
            or payload.get("sender")
            or payload.get("handle")
            or payload.get("address")
            or ""
        ).strip()
        body_text = str(payload.get("text") or payload.get("body") or payload.get("message") or "").strip()
        msg_id = str(payload.get("message_id") or payload.get("id") or "").strip() or None

        res: Optional[Dict[str, Any]] = None
        if sender and body_text:
            res = await process_inbound_channel_message(
                channel="imessage",
                address_raw=sender,
                text=body_text,
                provider="imessage_relay",
                provider_message_id=msg_id,
            )
        return JSONResponse(status_code=200, content={"ok": True, "processed": res})
