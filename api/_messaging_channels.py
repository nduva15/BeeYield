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

import base64
import binascii
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import logging
import math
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
    import api._ceba_agent_tools as _agent_tools_mod
    from api._ceba_agent_tools import (
        detect_and_execute_agent_turn,
        execute_agent_tool,
        list_action_logs,
        list_agronomist_escalations,
        update_agronomist_escalation,
    )
    from api._ceba_memory import (
        contains_sensitive_secret,
        delete_memory,
        extract_memory_candidates,
        list_memories,
        retrieve_relevant_memories,
        upsert_memory,
    )
    from api._ceba_history_sync import sync_whatsapp_turn_to_ceba_history
    from api._ceba_recipes import (
        ALL_RECIPE_PRESETS,
        MULTIMODAL_RECIPE_PRESETS,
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
    from api._security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers
    from api._sms_alerts import parse_farmer_sms_reply
    import api._whatsapp_ceba as wa_mod
    import api._whatsapp_media_pipeline as _media_pipe
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _beegpt import generate_beegpt_completion as _default_beegpt_completion  # type: ignore
    import _ceba_agent_tools as _agent_tools_mod  # type: ignore
    from _ceba_agent_tools import (  # type: ignore
        detect_and_execute_agent_turn,
        execute_agent_tool,
        list_action_logs,
        list_agronomist_escalations,
        update_agronomist_escalation,
    )
    from _ceba_memory import (  # type: ignore
        contains_sensitive_secret,
        delete_memory,
        extract_memory_candidates,
        list_memories,
        retrieve_relevant_memories,
        upsert_memory,
    )
    from _ceba_history_sync import sync_whatsapp_turn_to_ceba_history  # type: ignore
    from _ceba_recipes import (  # type: ignore
        ALL_RECIPE_PRESETS,
        MULTIMODAL_RECIPE_PRESETS,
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
    from _security_guards import check_rate_limit, require_beeyield_user, strict_cors_headers  # type: ignore
    from _sms_alerts import parse_farmer_sms_reply  # type: ignore
    import _whatsapp_ceba as wa_mod  # type: ignore
    import _whatsapp_media_pipeline as _media_pipe  # type: ignore

logger = logging.getLogger("beeyield.messaging_channels")

SUPPORTED_CHANNELS: Tuple[str, ...] = ("whatsapp", "sms", "telegram", "imessage")
_VALID_CHANNELS = frozenset(SUPPORTED_CHANNELS)
_VALID_LANGUAGES = frozenset({"en", "sw", "sheng", "auto"})
_VALID_VOICE_REPLY_MODES = frozenset({"off", "mirror", "always"})
_VALID_MEDIA_TYPES = frozenset(
    {"text", "image", "audio", "voice", "video", "document", "interactive", "template", "location"}
)
_MAX_MEDIA_TEST_BYTES = 10 * 1024 * 1024  # 10 MB strict cap for ceba-media-test
_VALID_MSG_CATEGORIES = frozenset(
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
_TEMPLATE_UI_META: Dict[str, Tuple[str, str]] = {
    "hive_critical_alert": (
        "Colony Critical Health & Pest Alert",
        "Urgent Varroa, robbing, swarm, or brood pathology alert outside the 24h window.",
    ),
    "daily_apiary_brief": (
        "Daily Apiary Briefing",
        "Scheduled morning summary of hives, active alerts, and bee flight weather.",
    ),
    "inspection_reminder": (
        "Hive Inspection Reminder",
        "Proactive reminder for due brood, queen, or super inspections.",
    ),
    "harvest_readiness": (
        "Harvest Readiness Notice",
        "Notifies the farmer when colony weight gain indicates honey harvest readiness.",
    ),
    "sensor_offline_warning": (
        "IoT Sensor Offline Warning",
        "Alerts when a linked ApiSense hardware node stops reporting telemetry.",
    ),
    "media_diagnostic_alert": (
        "BeeVision / BeeSound Diagnostic Alert",
        "Follow-up alert summarizing a comb-photo or hive-audio screening result.",
    ),
}

_TELEGRAM_USER_RE = re.compile(r"^@[A-Za-z0-9_]{5,32}$")
_TELEGRAM_ID_RE = re.compile(r"^-?\d{5,20}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Monkeypatchable seams (tests can patch either wa_mod or this module)
_verify_bearer_user = _default_verify_bearer_user
generate_beegpt_completion = _default_beegpt_completion
_is_valid_cron_or_admin = _default_is_valid_cron_or_admin


def _json_safe(val: Any) -> Any:
    """Recursively sanitize raw bytes, numpy scalars, and non-finite floats before DB/JSON serialization."""
    if val is None or isinstance(val, (bool, str, int)):
        return val
    if isinstance(val, (bytes, bytearray, memoryview)):
        return {"_omitted_bytes": len(val)}
    if isinstance(val, float):
        return val if math.isfinite(val) else None
    item_fn = getattr(val, "item", None)
    if callable(item_fn) and not isinstance(val, (dict, list, tuple)):
        try:
            return _json_safe(item_fn())
        except Exception:
            return str(val)
    if isinstance(val, dict):
        return {str(k): _json_safe(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_json_safe(v) for v in val]
    return val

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


async def _require_beeyield_messaging_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    if (
        _verify_bearer_user is not _default_verify_bearer_user
        or wa_mod._verify_bearer_user is not wa_mod._ORIG_VERIFY_BEARER_USER
    ):
        user = await _resolve_auth_user(request)
        if not user:
            return None, JSONResponse(
                status_code=401,
                content={"error": "Authentication required"},
                headers=strict_cors_headers(request),
            )
        return user, None
    return await require_beeyield_user(request)


async def _resolve_beegpt(payload: Dict[str, Any]) -> Tuple[str, str]:
    if generate_beegpt_completion is not _default_beegpt_completion:
        return await generate_beegpt_completion(payload)
    return await wa_mod.generate_beegpt_completion(payload)


def _otp_hash(user_id: str, channel: str, code: str) -> str:
    return hashlib.sha256(f"{user_id}:{channel}:{code.strip()}".encode("utf-8")).hexdigest()


def _verify_otp_hash(expected_hash: str, user_id: str, channel: str, code: str) -> bool:
    """Accept BOTH channel-scoped `sha256(user_id:channel:code)` and legacy `sha256(user_id:code)`."""
    if not expected_hash:
        return False
    clean_code = code.strip()
    scoped = _otp_hash(user_id, channel, clean_code)
    legacy = hashlib.sha256(f"{user_id}:{clean_code}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(expected_hash, scoped) or hmac.compare_digest(expected_hash, legacy)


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
        "voice_reply_enabled": False,
        "voice_reply_mode": "mirror",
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
    clean = {k: v for k, v in row.items() if not str(k).startswith("_")}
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
            "voice_reply_enabled": bool(wa.get("voice_reply_enabled", False)),
            "voice_reply_mode": wa.get("voice_reply_mode", "mirror"),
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

    stale_keys: List[Tuple[str, str]] = []
    for (uid, b_ch), row in list(_MEM_CHANNEL_BINDINGS.items()):
        if (
            b_ch == "whatsapp"
            and (row.get("_synced_from_wa_settings") or (not (sb_url and sb_key) and uid in _MEM_WA_MIRRORED_USERS))
            and uid not in wa_mod._MEM_SETTINGS_BY_USER
        ):
            stale_keys.append((uid, b_ch))
            _MEM_WA_MIRRORED_USERS.discard(uid)
            continue
        if b_ch == ch and uid != user_id and row.get("address") == addr:
            return True
    for sk in stale_keys:
        _MEM_CHANNEL_BINDINGS.pop(sk, None)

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
        db_payload = {k: v for k, v in merged.items() if k != "id" and not str(k).startswith("_")}
        sc, data = await wa_mod._sb_write_with_column_retry(
            "ceba_channel_bindings?on_conflict=user_id,channel",
            "POST",
            db_payload,
            prefer="resolution=merge-duplicates,return=representation",
        )
        if sc and sc < 400 and isinstance(data, list) and data:
            merged = {**merged, **data[0]}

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
            "voice_reply_enabled": bool(merged.get("voice_reply_enabled", False)),
            "voice_reply_mode": merged.get("voice_reply_mode", "mirror"),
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
    synced["_synced_from_wa_settings"] = True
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
    media_type: str = "text",
    media_url: Optional[str] = None,
    media_mime_type: Optional[str] = None,
    provider_media_id: Optional[str] = None,
    reply_audio_url: Optional[str] = None,
    template_name: Optional[str] = None,
    media_analysis_json: Optional[Dict[str, Any]] = None,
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
    safe_media_type = (media_type or "text").strip().lower()
    if safe_media_type not in _VALID_MEDIA_TYPES:
        safe_media_type = "text"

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
        "media_type": safe_media_type,
        "media_url": media_url,
        "media_mime_type": media_mime_type,
        "provider_media_id": provider_media_id,
        "reply_audio_url": reply_audio_url,
        "template_name": template_name,
        "media_analysis_json": media_analysis_json if isinstance(media_analysis_json, dict) else None,
        "metadata": metadata if isinstance(metadata, dict) else {},
        "created_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, data = await wa_mod._sb_write_with_column_retry(
            "ceba_messages",
            "POST",
            record,
            prefer="return=representation",
        )
        if sc and sc < 400 and isinstance(data, list) and data:
            record = {**record, **data[0]}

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
            media_type=safe_media_type,
            media_url=media_url,
            media_mime_type=media_mime_type,
            provider_media_id=provider_media_id,
            reply_audio_url=reply_audio_url,
            template_name=template_name,
            media_analysis_json=record["media_analysis_json"],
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
    elif cleaned.lower().startswith(("wd_full_metrics:", "wd_log_inspection:", "wd_call_officer:")):
        try:
            try:
                from api._ceba_watchdog import handle_watchdog_button_action
            except ImportError:
                from _ceba_watchdog import handle_watchdog_button_action  # type: ignore
            wd_res = await handle_watchdog_button_action(user_id, cleaned, channel=ch)
            reply_text = str(wd_res.get("reply") or "✅ Watchdog action completed.")
            outbound_cat = "hive_alert"
            ceba_provider = "ceba_watchdog"
            outbound_meta["watchdog_action"] = wd_res
        except Exception as wd_exc:
            logger.warning("Channel watchdog action failed: %s", wd_exc)
            reply_text = "⚠️ Watchdog action unavailable right now."
            outbound_cat = "hive_alert"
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
        if expected_hash and not_expired and _verify_otp_hash(expected_hash, user_id, ch, code):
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
    role = str(row.get("role") or "developer").strip() or "developer"
    raw_scopes = row.get("scopes")
    scopes = list(raw_scopes) if isinstance(raw_scopes, list) else None
    return {
        "id": row.get("id"),
        "label": row.get("label"),
        "key_prefix": row.get("key_prefix"),
        "role": role,
        "scopes": scopes,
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


async def _create_webhook_key(
    user_id: str,
    label: str,
    *,
    role: str = "developer",
    scopes: Optional[List[str]] = None,
) -> Tuple[Dict[str, Any], str]:
    raw_key = f"ceba_wh_{secrets.token_urlsafe(24)}"
    key_hash = _hash_webhook_key(raw_key)
    key_prefix = raw_key[:16]
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_role = str(role or "developer").strip().lower() or "developer"
    default_scopes = [
        "recipes:read",
        "recipes:deploy",
        "devices:read",
        "devices:manage",
        "readings:read",
        "ingest:telemetry",
        "hooks:manage",
        "hooks:dispatch",
    ]
    clean_scopes = [str(s).strip() for s in scopes if str(s).strip()] if isinstance(scopes, list) else default_scopes
    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "label": label[:80],
        "key_prefix": key_prefix,
        "key_hash": key_hash,
        "role": clean_role,
        "scopes": clean_scopes,
        "revoked": False,
        "last_used_at": None,
        "created_at": now_iso,
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                sb_body = dict(record)
                for _ in range(3):
                    resp = await client.post(
                        f"{sb_url}/rest/v1/ceba_webhook_keys",
                        headers=_sb_headers(sb_key, prefer="return=representation"),
                        json=sb_body,
                    )
                    if resp.status_code < 400:
                        data = resp.json()
                        if isinstance(data, list) and data:
                            record = {**record, **data[0]}
                        break
                    err_txt = resp.text or ""
                    missing_m = re.search(r"Could not find the '([^']+)' column", err_txt)
                    if missing_m and missing_m.group(1) in sb_body:
                        sb_body.pop(missing_m.group(1), None)
                        continue
                    break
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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

        if not expected_hash or not not_expired or not _verify_otp_hash(expected_hash, uid, ch, code):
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        dashboard_weather = body.get("dashboard_weather")

        ctx: Optional[Dict[str, Any]] = None
        if custom_msg:
            message_text = custom_msg
        else:
            ctx = await wa_mod._load_user_whatsapp_context(
                uid,
                user_email=str(user.get("email") or ""),
                user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
                dashboard_weather=dashboard_weather,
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
        synced_conv_id: Optional[str] = None
        if ch == "whatsapp" and category != "verification":
            try:
                sync_res = await sync_whatsapp_turn_to_ceba_history(
                    user_id=uid,
                    user_prompt=custom_msg if custom_msg else None,
                    assistant_reply=message_text,
                    channel="whatsapp",
                    category=category,
                    outbound_external_id=f"ceba_msg:{msg_row['id']}" if isinstance(msg_row, dict) and msg_row.get("id") else None,
                )
                if sync_res:
                    synced_conv_id = sync_res.get("conversation_id")
            except Exception as exc:
                logger.warning("send_messaging sync_whatsapp_turn_to_ceba_history failed for %s: %s", uid, exc)
        return JSONResponse(
            content={
                "status": delivery.get("status"),
                "channel": ch,
                "delivery": delivery,
                "message": msg_row,
                "conversation_id": synced_conv_id,
                "sensors_connected": bool((ctx or {}).get("sensors_connected", False)),
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/ceba-test")
    @app.post("/api/v1/messaging/ceba-test/")
    async def ceba_messaging_test_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
            dashboard_weather=body.get("dashboard_weather"),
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
        elif prompt.upper() in ("STATUS", "HALI", "BRIEF", "MUHTASARI"):
            brief_cat = "status_snapshot" if prompt.upper() in ("STATUS", "HALI") else "daily_briefing"
            raw_reply = wa_mod._build_user_daily_briefing_text(ctx, language=resolved_lang, category=brief_cat)
            buttons_preview = wa_mod._onboarding_menu_buttons(resolved_lang)
            ceba_provider = "ceba_ai"
            out_cat = "daily_briefing"
        else:
            if body.get("execute_tools", True):
                agent_res = await detect_and_execute_agent_turn(uid, prompt, ch, ctx, lang=resolved_lang)

            if agent_res and agent_res.get("handled"):
                raw_reply = str(agent_res.get("reply") or "")
                ceba_provider = "ceba_agent_tools"
                out_cat = "agent_action"
            else:
                scope_blocked = False
                if wa_mod._media_pipe is not None:
                    scope = wa_mod._media_pipe.check_meta_2026_domain_scope(prompt, language=resolved_lang)
                    if not scope.get("in_scope"):
                        raw_reply = str(
                            scope.get("refusal_reply")
                            or "I am BeeYield CEBA AI, dedicated to beekeeping, pollination, and hive health."
                        )
                        ceba_provider = "meta_2026_domain_guardrail"
                        out_cat = "ceba_chat"
                        scope_blocked = True

                if not scope_blocked:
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
                    is_live_delivery = bool(body.get("deliver"))
                    raw_reply, ceba_provider = await _resolve_beegpt(
                        {
                            "messages": [{"role": "user", "content": prompt}],
                            "promptVariant": "whatsapp_concise" if is_live_delivery else "",
                            "language": lang_pref if lang_pref in ("en", "sw", "sheng") else "",
                            "telemetryContext": ctx,
                        }
                    )
                    out_cat = "ceba_chat"

        chunks = format_for_channel(ch, raw_reply)
        wa_formatted = "\n\n".join(chunks) if chunks else raw_reply
        display_reply = wa_formatted if body.get("deliver") else (raw_reply or wa_formatted)

        delivery: Optional[Dict[str, Any]] = None
        if body.get("deliver") and binding.get("address") and binding.get("verified"):
            delivery = await send_channel_message(ch, str(binding["address"]), wa_formatted, buttons=buttons_preview)

        is_secret_rejected = (
            agent_res is not None and agent_res.get("status") == "rejected"
        ) or contains_sensitive_secret(prompt)
        effective_addr = str(binding.get("address") or f"dashboard:{uid}")
        synced_conv_id: Optional[str] = None

        if not is_secret_rejected:
            in_msg: Optional[Dict[str, Any]] = None
            out_msg: Optional[Dict[str, Any]] = None
            try:
                in_msg = await insert_channel_message(
                    user_id=uid,
                    channel=ch,
                    address=effective_addr,
                    direction="inbound",
                    category="ceba_chat" if out_cat == "agent_action" else out_cat,
                    body=prompt,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status="received",
                    media_type="image" if has_image else "text",
                    metadata={"source": "dashboard_ceba_test"},
                )
            except Exception as exc:
                logger.warning("ceba-test inbound insert_channel_message failed for %s: %s", uid, exc)

            try:
                out_meta = (
                    {"tool_name": agent_res.get("tool_name"), "source": "dashboard_ceba_test"}
                    if (agent_res and agent_res.get("handled"))
                    else {"source": "dashboard_ceba_test"}
                )
                out_msg = await insert_channel_message(
                    user_id=uid,
                    channel=ch,
                    address=effective_addr,
                    direction="outbound",
                    category=out_cat,
                    body=display_reply,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status=str((delivery or {}).get("status") or "dry_run"),
                    provider_message_id=(delivery or {}).get("provider_message_id"),
                    ceba_provider=ceba_provider,
                    media_type="image" if has_image else "text",
                    metadata=out_meta,
                )
            except Exception as exc:
                logger.warning("ceba-test outbound insert_channel_message failed for %s: %s", uid, exc)

            if ch == "whatsapp":
                try:
                    sync_res = await sync_whatsapp_turn_to_ceba_history(
                        user_id=uid,
                        user_prompt=prompt,
                        assistant_reply=display_reply,
                        channel="whatsapp",
                        category=out_cat,
                        media_type="image" if has_image else "text",
                        metadata={"source": "dashboard_ceba_test"},
                        inbound_external_id=f"ceba_msg:{in_msg['id']}" if isinstance(in_msg, dict) and in_msg.get("id") else None,
                        outbound_external_id=f"ceba_msg:{out_msg['id']}" if isinstance(out_msg, dict) and out_msg.get("id") else None,
                    )
                    if sync_res:
                        synced_conv_id = sync_res.get("conversation_id")
                except Exception as exc:
                    logger.warning("ceba-test sync_whatsapp_turn_to_ceba_history failed for %s: %s", uid, exc)

        return JSONResponse(
            content={
                "channel": ch,
                "reply": display_reply,
                "chunks": chunks,
                "ceba_provider": ceba_provider,
                "action": agent_res if (agent_res and agent_res.get("handled")) else None,
                **({"buttons": buttons_preview} if buttons_preview else {}),
                "memories_used": len(ctx.get("memories") or []),
                "conversation_id": synced_conv_id,
                "sensors_connected": bool(ctx.get("sensors_connected", False)),
                "sent": bool(delivery and delivery.get("sent")),
                "delivery": delivery,
            },
            headers=cors,
        )

    @app.get("/api/v1/messaging/messages")
    @app.get("/api/v1/messaging/messages/")
    async def get_messaging_messages(request: Request, channel: str = "", limit: int = 50):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
    async def get_recipe_presets(request: Request, include_multimodal: bool = False):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        presets_list = ALL_RECIPE_PRESETS if include_multimodal else RECIPE_PRESETS
        return JSONResponse(
            content={
                "presets": presets_list,
                "multimodal_presets": MULTIMODAL_RECIPE_PRESETS,
                "total_presets": len(ALL_RECIPE_PRESETS),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/messaging/recipes")
    @app.get("/api/v1/messaging/recipes/")
    async def list_user_recipes_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        rows = await list_recipes(uid)
        return JSONResponse(content={"recipes": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/recipes")
    @app.post("/api/v1/messaging/recipes/")
    async def create_user_recipe_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        deleted = await delete_recipe(uid, recipe_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Recipe not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": recipe_id, "sensors_connected": False}, headers=cors)

    @app.get("/api/v1/messaging/memories")
    @app.get("/api/v1/messaging/memories/")
    async def list_memories_endpoint(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        rows = await list_memories(uid, limit=limit)
        return JSONResponse(content={"memories": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/memories")
    @app.post("/api/v1/messaging/memories/")
    async def upsert_memory_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        deleted = await delete_memory(uid, memory_id)
        if not deleted:
            return JSONResponse(status_code=404, content={"error": "Memory not found"}, headers=cors)
        return JSONResponse(content={"deleted": True, "id": memory_id, "sensors_connected": False}, headers=cors)

    @app.get("/api/v1/messaging/actions")
    @app.get("/api/v1/messaging/actions/")
    async def list_actions_endpoint(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        rows = await list_action_logs(uid, limit=limit)
        return JSONResponse(content={"actions": rows, "count": len(rows), "sensors_connected": False}, headers=cors)

    @app.post("/api/v1/messaging/tools/execute")
    @app.post("/api/v1/messaging/tools/execute/")
    async def execute_tool_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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
            dashboard_weather=body.get("dashboard_weather"),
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
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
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

        req_role = str(body.get("role") or "developer").strip().lower() or "developer"
        req_scopes: Optional[List[str]] = None
        if isinstance(body.get("scopes"), list):
            req_scopes = [str(s).strip() for s in body["scopes"] if str(s).strip()]
        else:
            try:
                try:
                    from api._ceba_kitchen import KITCHEN_ROLES
                except ImportError:
                    from _ceba_kitchen import KITCHEN_ROLES  # type: ignore
                if req_role not in KITCHEN_ROLES:
                    return JSONResponse(status_code=400, content={"error": f"Invalid Kitchen role: {req_role}"}, headers=cors)
                req_scopes = list(KITCHEN_ROLES[req_role])
            except ImportError:
                req_scopes = None

        sanitized, raw_key = await _create_webhook_key(uid, label, role=req_role, scopes=req_scopes)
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
            auth_user, auth_err = await _require_beeyield_messaging_user(request)
            if auth_err is not None or not auth_user:
                return auth_err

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

    # ------------------------------------------------------------------
    # Multimodal CEBA Media Test, Meta Utility Templates & Escalations
    # ------------------------------------------------------------------

    @app.post("/api/v1/messaging/ceba-media-test")
    @app.post("/api/v1/messaging/ceba-media-test/")
    async def ceba_media_test_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"msg_media_test:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        ch = str(body.get("channel") or "whatsapp").strip().lower()
        if ch not in _VALID_CHANNELS:
            ch = "whatsapp"

        media_type = str(body.get("mediaType") or body.get("media_type") or "").strip().lower()
        if media_type == "voice":
            media_type = "audio"
        elif media_type in ("file", "doc", "pdf"):
            media_type = "document"
        if media_type not in ("image", "audio", "document"):
            return JSONResponse(
                status_code=400,
                content={"error": "mediaType must be 'image', 'audio', or 'document'"},
                headers=cors,
            )

        raw_b64 = str(body.get("mediaBase64") or body.get("media_base64") or "").strip()
        if not raw_b64:
            return JSONResponse(status_code=400, content={"error": "mediaBase64 is required"}, headers=cors)
        if raw_b64.startswith("data:") and "," in raw_b64:
            raw_b64 = raw_b64.split(",", 1)[1].strip()
        try:
            media_bytes = base64.b64decode(raw_b64, validate=True)
        except (binascii.Error, ValueError):
            try:
                media_bytes = base64.b64decode(raw_b64)
            except Exception:
                return JSONResponse(status_code=400, content={"error": "Invalid base64 media payload"}, headers=cors)
        if not media_bytes:
            return JSONResponse(status_code=400, content={"error": "Decoded media payload is empty"}, headers=cors)
        if len(media_bytes) > _MAX_MEDIA_TEST_BYTES:
            return JSONResponse(
                status_code=413,
                content={"error": "Media payload exceeds 10 MB limit"},
                headers=cors,
            )

        filename = str(body.get("filename") or "").strip() or None
        raw_mime = str(body.get("mimeType") or body.get("mime_type") or "").split(";")[0].strip().lower()
        if not raw_mime and filename:
            raw_mime = _media_pipe.infer_mime_from_filename(filename) or ""
        if raw_mime in ("application/octet-stream", "binary/octet-stream") and filename:
            raw_mime = _media_pipe.infer_mime_from_filename(filename) or raw_mime
        mime_type = raw_mime or (
            "image/jpeg"
            if media_type == "image"
            else ("application/pdf" if media_type == "document" else "audio/ogg")
        )
        if not _media_pipe._is_valid_media_mime(mime_type):
            return JSONResponse(
                status_code=400,
                content={"error": f"Unsupported media MIME type: {mime_type}"},
                headers=cors,
            )
        if media_type == "image" and not mime_type.startswith("image/"):
            return JSONResponse(status_code=400, content={"error": f"Unsupported image MIME type: {mime_type}"}, headers=cors)
        if media_type == "audio" and not mime_type.startswith("audio/"):
            return JSONResponse(status_code=400, content={"error": f"Unsupported audio MIME type: {mime_type}"}, headers=cors)
        if media_type == "document" and not _media_pipe.is_document_mime(mime_type):
            return JSONResponse(status_code=400, content={"error": f"Unsupported document MIME type: {mime_type}"}, headers=cors)
        hive_id = str(body.get("hiveId") or body.get("hive_id") or "").strip() or None
        hive_name = str(body.get("hiveName") or body.get("hive_name") or "").strip() or None
        caption = str(body.get("caption") or "").strip()
        deliver_to_channel = bool(
            body.get("deliverToChannel")
            if "deliverToChannel" in body
            else body.get("deliver_to_channel", False)
        )

        try:
            binding: Dict[str, Any] = {}
            try:
                binding = await get_channel_binding(uid, ch)
            except Exception as exc:
                logger.warning("ceba-media-test get_channel_binding(%s, %s) failed: %s", uid, ch, exc)
                binding = {}

            lang_pref = str(body.get("language") or binding.get("preferred_language") or "auto").strip().lower()
            resolved_lang = wa_mod._resolve_lang(lang_pref, caption)

            # Fast path: only fetch 1 hive row unless full context is needed for speech routing / escalation
            if not hive_id and not hive_name:
                try:
                    hive_rows = await wa_mod._sb_get_rows(f"hives?user_id=eq.{quote(uid, safe='')}&limit=1")
                    if not hive_rows:
                        hive_rows = [dict(h) for h in _agent_tools_mod._MEM_HIVES_BY_USER.get(uid, [])][:1]
                    if hive_rows:
                        first_h = hive_rows[0]
                        hive_id = str(first_h.get("id") or "") or None
                        hive_name = (
                            str(first_h.get("hive_code") or first_h.get("nickname") or first_h.get("name") or "")
                            or None
                        )
                except Exception as exc:
                    logger.warning("ceba-media-test fast hive lookup failed for %s: %s", uid, exc)

            cached_ctx: Optional[Dict[str, Any]] = None

            async def _get_full_ctx() -> Dict[str, Any]:
                nonlocal cached_ctx
                if cached_ctx is None:
                    cached_ctx = await wa_mod._load_user_whatsapp_context(
                        uid,
                        user_email=str(user.get("email") or ""),
                        user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
                    )
                return cached_ctx

            fusion_hive_id = str(hive_id or hive_name or "default_hive")

            analysis: Dict[str, Any] = {}
            fusion: Optional[Dict[str, Any]] = None
            transcript: Optional[str] = None
            quick_reply_buttons: List[Dict[str, str]] = []
            reply = ""
            msg_category = "media_diagnostic"
            ceba_provider = "whatsapp_media_pipeline"

            if media_type == "image":
                analysis = await _media_pipe.analyze_whatsapp_hive_image(
                    media_bytes,
                    mime_type=mime_type,
                    hive_id=hive_id,
                    hive_name=hive_name,
                    caption=caption,
                    preferred_language=lang_pref,
                )
                fusion = _media_pipe.fuse_whatsapp_hive_diagnostics(
                    user_id=uid,
                    hive_id=fusion_hive_id,
                    vision_diag=analysis,
                )
                summary_parts = [str(analysis.get("whatsapp_summary") or "").strip()]
                if isinstance(fusion, dict) and (
                    fusion.get("corroborated") or fusion.get("status") not in ("HEALTHY", "WATCH_LIST")
                ):
                    summary_parts.append(str(fusion.get("whatsapp_summary") or "").strip())
                reply = "\n\n".join(p for p in summary_parts if p) or "📸 Hive image scan completed."
                quick_reply_buttons = list(analysis.get("quick_reply_buttons") or wa_mod._IMAGE_DIAGNOSTIC_BUTTONS)
                ceba_provider = f"beevision:{analysis.get('pipeline', 'edge')}"
            elif media_type == "document":
                try:
                    doc_ctx = await _get_full_ctx()
                except Exception:
                    doc_ctx = None
                try:
                    analysis = await _media_pipe.analyze_whatsapp_document(
                        media_bytes,
                        mime_type=mime_type,
                        filename=filename,
                        hive_id=hive_id,
                        hive_name=hive_name,
                        caption=caption,
                        preferred_language=lang_pref,
                        ctx=doc_ctx,
                    )
                except ValueError as exc:
                    return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)
                reply = str(analysis.get("whatsapp_summary") or "📄 Document analyzed.")
                quick_reply_buttons = list(analysis.get("quick_reply_buttons") or wa_mod._IMAGE_DIAGNOSTIC_BUTTONS)
                ceba_provider = "ceba_document_reader"
            else:
                analysis = await _media_pipe.analyze_whatsapp_audio(
                    media_bytes,
                    mime_type=mime_type,
                    hive_id=hive_id,
                    hive_name=hive_name,
                    preferred_language=lang_pref,
                )
                audio_kind = str(analysis.get("audio_kind") or "hive_audio").strip().lower()
                transcript = analysis.get("transcript")
                sound_obs = analysis.get("sound_observation")
                if audio_kind in ("hive_audio", "mixed") and isinstance(sound_obs, dict) and sound_obs.get("available"):
                    fusion = _media_pipe.fuse_whatsapp_hive_diagnostics(
                        user_id=uid,
                        hive_id=fusion_hive_id,
                        sound_diag=analysis,
                    )
                quick_reply_buttons = list(analysis.get("quick_reply_buttons") or wa_mod._IMAGE_DIAGNOSTIC_BUTTONS)
                ceba_provider = f"beesound:{analysis.get('dsp_mode', 'edge')}"

                if audio_kind in ("voice_note", "mixed") and transcript:
                    msg_category = "voice_note" if audio_kind == "voice_note" else "media_diagnostic"
                    tx_lang = wa_mod._resolve_lang(lang_pref, str(transcript))
                    scope = _media_pipe.check_meta_2026_domain_scope(str(transcript), language=lang_pref)
                    if not scope.get("in_scope"):
                        voice_reply = str(scope.get("refusal_reply") or "I am BeeYield CEBA, your beekeeping assistant.")
                        ceba_provider = "meta_2026_domain_guardrail"
                    else:
                        ctx = await _get_full_ctx()
                        agent_res = await detect_and_execute_agent_turn(uid, str(transcript), ch, ctx, lang=tx_lang)
                        if agent_res and agent_res.get("handled"):
                            voice_reply = str(agent_res.get("reply") or "")
                            ceba_provider = "ceba_agent_tools"
                        else:
                            ctx["memories"] = await retrieve_relevant_memories(uid, str(transcript), limit=12)
                            raw_voice_reply, ceba_provider = await _resolve_beegpt(
                                {
                                    "messages": [{"role": "user", "content": str(transcript)}],
                                    "promptVariant": "whatsapp_concise",
                                    "language": tx_lang if tx_lang in ("en", "sw", "sheng") else "",
                                    "telemetryContext": ctx,
                                }
                            )
                            v_chunks = format_for_channel(ch, raw_voice_reply)
                            voice_reply = "\n\n".join(v_chunks) if v_chunks else raw_voice_reply
                    if audio_kind == "voice_note":
                        reply = f'🎙️ _"{transcript}"_\n\n{voice_reply}'
                    else:
                        acoustic_summary = str(analysis.get("whatsapp_summary") or "").strip()
                        reply = f'{acoustic_summary}\n\n🎙️ _"{transcript}"_\n{voice_reply}'
                else:
                    summary_parts = [str(analysis.get("whatsapp_summary") or "").strip()]
                    if isinstance(fusion, dict) and (
                        fusion.get("corroborated") or fusion.get("status") not in ("HEALTHY", "WATCH_LIST")
                    ):
                        summary_parts.append(str(fusion.get("whatsapp_summary") or "").strip())
                    reply = "\n\n".join(p for p in summary_parts if p) or "🎙️ Hive audio scan completed."

            if isinstance(analysis, dict) and "overlay_image_bytes" in analysis:
                raw_overlay = analysis.pop("overlay_image_bytes", None)
                if isinstance(raw_overlay, (bytes, bytearray, memoryview)) and raw_overlay:
                    analysis["overlay_rendered"] = True
                    analysis["overlay_bytes_len"] = len(raw_overlay)
                else:
                    analysis.setdefault("overlay_rendered", False)

            analysis_safe = _json_safe(analysis)
            fusion_safe = _json_safe(fusion) if fusion is not None else None

            escalated = False
            escalation_id: Optional[str] = None
            should_esc = bool(analysis_safe.get("should_escalate")) or (
                isinstance(fusion_safe, dict) and str(fusion_safe.get("severity") or "").lower() == "critical"
            )
            if should_esc:
                try:
                    esc_ctx = await _get_full_ctx()
                    esc_reason = str(
                        analysis_safe.get("escalation_reason")
                        or (fusion_safe.get("recommended_action") if isinstance(fusion_safe, dict) else None)
                        or analysis_safe.get("biological_interpretation")
                        or analysis_safe.get("whatsapp_summary")
                        or f"Critical {media_type} diagnostic finding"
                    ).strip()[:1000]
                    esc_sev = str(
                        (
                            fusion_safe.get("severity")
                            if isinstance(fusion_safe, dict) and fusion_safe.get("severity") == "critical"
                            else None
                        )
                        or analysis_safe.get("severity")
                        or "high"
                    ).strip().lower()
                    esc_out = await execute_agent_tool(
                        uid,
                        "escalate_to_agronomist",
                        {
                            "hive_id": hive_id,
                            "hive_name": hive_name,
                            "reason": esc_reason,
                            "severity": esc_sev,
                            "ai_summary": reply[:2000],
                            "media_type": media_type,
                            "media_analysis_json": {"analysis": analysis_safe, "fusion": fusion_safe},
                        },
                        channel=ch,
                        ctx=esc_ctx,
                        lang=resolved_lang,
                    )
                    if esc_out.get("ok") and isinstance(esc_out.get("result"), dict):
                        escalated = True
                        escalation_id = str(esc_out["result"].get("id") or "") or None
                        if escalation_id:
                            reply = f"{reply}\n\n🚨 *Auto-escalated to BeeYield Field Agronomist* (#{escalation_id[:8]})."
                except Exception as exc:
                    logger.warning("ceba-media-test auto-escalation failed for %s: %s", uid, exc)

            delivered = False
            delivery: Optional[Dict[str, Any]] = None
            if deliver_to_channel and binding.get("address") and binding.get("verified"):
                try:
                    if ch == "whatsapp" and quick_reply_buttons:
                        delivery = await wa_mod.send_whatsapp_interactive_buttons(
                            str(binding["address"]),
                            reply,
                            quick_reply_buttons,
                        )
                    else:
                        delivery = await send_channel_message(ch, str(binding["address"]), reply)
                    delivered = bool(delivery and delivery.get("ok"))
                except Exception as exc:
                    logger.warning("ceba-media-test delivery failed for %s: %s", uid, exc)
                    delivery = {"ok": False, "status": "failed", "error": "Channel delivery failed"}

            media_addr = str(binding.get("address") or f"dashboard:{uid}")
            media_label_parts = [f"[{media_type.upper()}]"]
            if filename:
                media_label_parts.append(filename)
            if hive_name:
                media_label_parts.append(f"({hive_name})")
            inbound_media_body = " ".join(media_label_parts)
            if caption and transcript:
                inbound_media_body = f'{inbound_media_body}: {caption} — "{transcript}"'
            elif caption:
                inbound_media_body = f"{inbound_media_body}: {caption}"
            elif transcript:
                inbound_media_body = f'{inbound_media_body} — "{transcript}"'

            in_media_msg: Optional[Dict[str, Any]] = None
            out_media_msg: Optional[Dict[str, Any]] = None
            try:
                in_media_msg = await insert_channel_message(
                    user_id=uid,
                    channel=ch,
                    address=media_addr,
                    direction="inbound",
                    category=msg_category,
                    body=inbound_media_body,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status="received",
                    media_type=media_type,
                    media_mime_type=mime_type,
                    metadata={
                        "source": "dashboard_ceba_media_test",
                        "filename": filename,
                        "hive_id": hive_id,
                        "hive_name": hive_name,
                        "transcript": transcript,
                    },
                )
            except Exception as exc:
                logger.warning("ceba-media-test inbound insert_channel_message failed for %s: %s", uid, exc)

            try:
                out_media_msg = await insert_channel_message(
                    user_id=uid,
                    channel=ch,
                    address=media_addr,
                    direction="outbound",
                    category=msg_category,
                    body=reply,
                    provider=str((delivery or {}).get("provider") or "dry_run"),
                    status=str((delivery or {}).get("status") or "dry_run"),
                    provider_message_id=(delivery or {}).get("provider_message_id"),
                    ceba_provider=ceba_provider,
                    media_type=media_type,
                    media_mime_type=mime_type,
                    media_analysis_json={"analysis": analysis_safe, "fusion": fusion_safe},
                    metadata={
                        "filename": filename,
                        "hive_id": hive_id,
                        "hive_name": hive_name,
                        "escalated": escalated,
                        "escalation_id": escalation_id,
                        "transcript": transcript,
                    },
                )
            except Exception as exc:
                logger.warning("ceba-media-test insert_channel_message failed for %s: %s", uid, exc)

            synced_media_conv_id: Optional[str] = None
            if ch == "whatsapp":
                try:
                    sync_res = await sync_whatsapp_turn_to_ceba_history(
                        user_id=uid,
                        user_prompt=inbound_media_body,
                        assistant_reply=reply,
                        channel="whatsapp",
                        category=msg_category,
                        media_type=media_type,
                        metadata={
                            "source": "dashboard_ceba_media_test",
                            "filename": filename,
                            "hive_name": hive_name,
                            "transcript": transcript,
                        },
                        inbound_external_id=f"ceba_msg:{in_media_msg['id']}" if isinstance(in_media_msg, dict) and in_media_msg.get("id") else None,
                        outbound_external_id=f"ceba_msg:{out_media_msg['id']}" if isinstance(out_media_msg, dict) and out_media_msg.get("id") else None,
                    )
                    if sync_res:
                        synced_media_conv_id = sync_res.get("conversation_id")
                except Exception as exc:
                    logger.warning("ceba-media-test sync_whatsapp_turn_to_ceba_history failed for %s: %s", uid, exc)

            return JSONResponse(
                content=_json_safe(
                    {
                        "ok": True,
                        "media_type": media_type,
                        "analysis": analysis_safe,
                        "fusion": fusion_safe,
                        "reply": reply,
                        "transcript": transcript,
                        "quick_reply_buttons": quick_reply_buttons,
                        "escalated": escalated,
                        "escalation_id": escalation_id,
                        "delivered": delivered,
                        "delivery": delivery,
                        "conversation_id": synced_media_conv_id,
                        "sensors_connected": False,
                    }
                ),
                headers=cors,
            )
        except Exception:
            logger.exception("Unhandled error in ceba_media_test_endpoint for user %s", uid)
            return JSONResponse(
                status_code=503,
                content={"ok": False, "error": "Media analysis service temporarily unavailable. Please retry shortly."},
                headers=cors,
            )

    @app.get("/api/v1/messaging/templates")
    @app.get("/api/v1/messaging/templates/")
    async def list_messaging_templates(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        wa_binding = await get_channel_binding(uid, "whatsapp")
        window = _media_pipe.is_within_whatsapp_24h_window(wa_binding.get("last_inbound_at"))
        templates_out: List[Dict[str, Any]] = []
        for tpl in _media_pipe.META_UTILITY_TEMPLATES.values():
            name = str(tpl.get("name") or "")
            title, use_case = _TEMPLATE_UI_META.get(
                name,
                (name.replace("_", " ").title(), str(tpl.get("body_preview") or "")),
            )
            templates_out.append(
                {
                    **tpl,
                    "title": tpl.get("title") or title,
                    "use_case": tpl.get("use_case") or use_case,
                }
            )
        return JSONResponse(
            content={
                "templates": templates_out,
                "window": window,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/send-template")
    @app.post("/api/v1/messaging/send-template/")
    async def send_messaging_template_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"msg_send_tpl:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        template_name = str(body.get("templateName") or body.get("template_name") or "").strip().lower()
        if not template_name or not re.fullmatch(r"[a-z0-9_]{2,80}", template_name):
            return JSONResponse(status_code=400, content={"error": "Valid templateName is required"}, headers=cors)

        ch = str(body.get("channel") or "whatsapp").strip().lower()
        if ch not in _VALID_CHANNELS:
            ch = "whatsapp"

        wa_binding = await get_channel_binding(uid, "whatsapp")
        phone = wa_binding.get("address")
        if not phone or not wa_binding.get("verified"):
            return JSONResponse(
                status_code=400,
                content={"error": "Verify your WhatsApp phone number before sending templates"},
                headers=cors,
            )

        raw_vars = body.get("variables") if body.get("variables") is not None else body.get("body_params")
        variables = [str(v) for v in raw_vars] if isinstance(raw_vars, list) else []
        lang_code = str(
            body.get("language_code")
            or body.get("language")
            or ("sw" if wa_binding.get("preferred_language") == "sw" else "en")
        ).strip().lower()
        if lang_code not in ("en", "sw"):
            lang_code = "en"

        tpl_def = _media_pipe.get_meta_utility_template(template_name)
        quick_btns = tpl_def.get("quick_reply_buttons") if isinstance(tpl_def, dict) else None

        delivery = await wa_mod.send_whatsapp_template(
            str(phone),
            template_name,
            language_code=lang_code,
            body_params=variables,
            quick_reply_buttons=quick_btns,
        )
        await upsert_channel_binding(uid, "whatsapp", {"last_outbound_at": datetime.now(timezone.utc).isoformat()})
        await insert_channel_message(
            user_id=uid,
            channel=ch,
            address=str(phone),
            direction="outbound",
            category="template_alert",
            body=str(delivery.get("body_preview") or f"[Template: {template_name}]"),
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
            media_type="template",
            template_name=template_name,
            metadata={"template_name": template_name, "variables": variables, "language_code": lang_code},
        )
        return JSONResponse(
            content={
                "ok": bool(delivery.get("ok", True)),
                "delivery": delivery,
                "template_name": template_name,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.get("/api/v1/messaging/escalations")
    @app.get("/api/v1/messaging/escalations/")
    async def list_escalations_endpoint(request: Request, status: str = "", limit: int = 50):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        status_filter = status.strip().lower()
        if status_filter in ("in_review", "dismissed"):
            all_rows = await list_agronomist_escalations(uid, status=None, limit=limit)
            rows = [r for r in all_rows if str(r.get("status") or "").lower() == status_filter]
        elif status_filter:
            rows = await list_agronomist_escalations(uid, status=status_filter, limit=limit)
        else:
            rows = await list_agronomist_escalations(uid, limit=limit)
        return JSONResponse(
            content={
                "escalations": rows,
                "count": len(rows),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/messaging/escalations")
    @app.post("/api/v1/messaging/escalations/")
    async def create_escalation_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        reason = str(body.get("reason") or "").strip()
        if not reason:
            return JSONResponse(status_code=400, content={"error": "reason is required"}, headers=cors)

        ch = str(body.get("channel") or "dashboard").strip().lower()
        args = {
            "reason": reason,
            "severity": body.get("severity"),
            "hive_id": body.get("hive_id") or body.get("hiveId"),
            "hive_name": body.get("hive_name") or body.get("hiveName"),
            "ai_summary": body.get("ai_summary") or body.get("aiSummary"),
            "media_type": body.get("media_type") or body.get("mediaType"),
            "media_url": body.get("media_url") or body.get("mediaUrl"),
            "media_analysis_json": body.get("media_analysis_json"),
            "channel": ch,
        }
        ctx = await wa_mod._load_user_whatsapp_context(
            uid,
            user_email=str(user.get("email") or ""),
            user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
            dashboard_weather=body.get("dashboard_weather"),
        )
        res = await execute_agent_tool(uid, "escalate_to_agronomist", args, channel=ch, ctx=ctx)
        if not res.get("ok") or not isinstance(res.get("result"), dict):
            return JSONResponse(
                status_code=400,
                content={"error": res.get("error") or "Unable to create escalation"},
                headers=cors,
            )
        return JSONResponse(status_code=201, content=res["result"], headers=cors)

    @app.patch("/api/v1/messaging/escalations/{escalation_id}")
    @app.patch("/api/v1/messaging/escalations/{escalation_id}/")
    async def patch_escalation_endpoint(escalation_id: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_beeyield_messaging_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        db_status_map = {
            "open": "open",
            "in_review": "in_review",
            "assigned": "in_review",
            "in_progress": "in_review",
            "resolved": "resolved",
            "dismissed": "dismissed",
            "closed": "dismissed",
        }
        patch_data: Dict[str, Any] = {}
        normalized_status: Optional[str] = None
        if "status" in body and body["status"] is not None:
            raw_st = str(body["status"]).strip().lower()
            if raw_st not in db_status_map:
                return JSONResponse(
                    status_code=400,
                    content={"error": "status must be open, in_review, resolved, or dismissed"},
                    headers=cors,
                )
            normalized_status = db_status_map[raw_st]
            patch_data["status"] = normalized_status

        notes_val = body.get("agronomist_notes") if "agronomist_notes" in body else body.get("agronomistNotes")
        if notes_val is not None:
            patch_data["agronomist_notes"] = str(notes_val).strip()[:2000]

        if not patch_data:
            return JSONResponse(
                status_code=400,
                content={"error": "Provide status or agronomist_notes to update"},
                headers=cors,
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        updated: Optional[Dict[str, Any]] = None

        # Use W2's tool helper for statuses it accepts natively; handle DB CHECK statuses (`in_review`, `dismissed`) seamlessly too
        if normalized_status in (None, "open", "resolved"):
            updated = await update_agronomist_escalation(uid, escalation_id, patch_data)
        else:
            db_patch = dict(patch_data)
            db_patch["updated_at"] = now_iso
            if normalized_status in ("resolved", "dismissed"):
                db_patch["resolved_at"] = now_iso
            sb_url, sb_key = _sb_creds()
            if sb_url and sb_key:
                q_uid = quote(uid, safe="")
                q_eid = quote(escalation_id, safe="")
                sc, db_data = await wa_mod._sb_write_with_column_retry(
                    f"agronomist_escalations?id=eq.{q_eid}&user_id=eq.{q_uid}",
                    "PATCH",
                    db_patch,
                    prefer="return=representation",
                )
                if sc and sc < 400 and isinstance(db_data, list) and db_data:
                    updated = dict(db_data[0])
            bucket = _agent_tools_mod._MEM_ESCALATIONS.get(uid, [])
            for idx, row in enumerate(bucket):
                if str(row.get("id") or "") == escalation_id:
                    merged_row = {**row, **db_patch}
                    bucket[idx] = merged_row
                    if updated is None:
                        updated = dict(merged_row)
                    break

        if not updated:
            return JSONResponse(status_code=404, content={"error": "Escalation not found"}, headers=cors)
        return JSONResponse(content=updated, headers=cors)
