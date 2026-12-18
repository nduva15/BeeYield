"""
BeeYield WhatsApp Messaging, Notifications & CEBA AI Bot (Vercel-Native).

Self-contained inside `api/` (zero imports from `/backend`).
Supports:
  - Meta WhatsApp Cloud API (Graph API v21.0+) with X-Hub-Signature-256 HMAC-SHA256 verification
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
    from api._beegpt import generate_beegpt_completion
    from api._ceba_recipes import resolve_local_hour, validate_timezone_name
    from api._satellite_hourly import _is_valid_cron_or_admin, _verify_bearer_user
    from api._security_guards import check_rate_limit, strict_cors_headers
    from api._sms_alerts import parse_farmer_sms_reply
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _beegpt import generate_beegpt_completion  # type: ignore
    from _ceba_recipes import resolve_local_hour, validate_timezone_name  # type: ignore
    from _satellite_hourly import _is_valid_cron_or_admin, _verify_bearer_user  # type: ignore
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore
    from _sms_alerts import parse_farmer_sms_reply  # type: ignore

logger = logging.getLogger("beeyield.whatsapp_ceba")

_PHONE_E164_RE = re.compile(r"^\+[1-9]\d{8,14}$")
_TABLE_SEP_RE = re.compile(r"^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$")
_MAX_WHATSAPP_CHUNK_CHARS = 3800

_VALID_CATEGORIES = frozenset(
    {
        "ceba_chat",
        "daily_briefing",
        "weather_alert",
        "hive_alert",
        "hourly_report",
        "verification",
        "system",
    }
)
_VALID_LANGUAGES = frozenset({"en", "sw", "auto"})

# Bounded in-memory fallbacks used when Supabase service-role credentials are unconfigured
_MEM_SETTINGS_BY_USER: Dict[str, Dict[str, Any]] = {}
_MEM_MESSAGES: List[Dict[str, Any]] = []
_MEM_SEEN_PROVIDER_MSG_IDS: Dict[str, float] = {}
_MEM_MAX_SETTINGS = 1000
_MEM_MAX_MESSAGES = 1000
_MEM_MAX_SEEN_IDS = 2000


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
    out = re.sub(r"\*\*(.+?)\*\*", r"*\1*", out)
    out = re.sub(r"__(.+?)__", r"*\1*", out)
    return out


def format_for_whatsapp(markdown_text: str) -> List[str]:
    """
    Convert Markdown into mobile-friendly WhatsApp text chunks (<= 3,800 chars).
    Converts ### headers to *Header*, **bold** to *bold*, and Markdown tables to bullet lines.
    """
    raw = (markdown_text or "").replace("\r\n", "\n").strip()
    if not raw:
        return []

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
            headers = [_inline_md_to_whatsapp(h).replace("*", "").strip() for h in _split_table_row(line)]
            idx += 2
            while idx < len(lines) and "|" in lines[idx] and lines[idx].strip().startswith("|"):
                cells = [_inline_md_to_whatsapp(c).strip() for c in _split_table_row(lines[idx])]
                pairs = []
                for col_i, cell_val in enumerate(cells):
                    if not cell_val:
                        continue
                    hdr = headers[col_i] if col_i < len(headers) and headers[col_i] else f"Col {col_i + 1}"
                    pairs.append(f"*{hdr}*: {cell_val}")
                if pairs:
                    out_lines.append("• " + " | ".join(pairs))
                idx += 1
            continue

        stripped = line.strip()
        heading_match = re.match(r"^#{1,6}\s+(.+)$", stripped)
        if heading_match:
            title = heading_match.group(1).replace("**", "").replace("__", "").strip()
            title = re.sub(r"^\*(.+)\*$", r"\1", title).strip()
            out_lines.append(f"*{title}*")
            idx += 1
            continue

        if stripped.startswith(">"):
            stripped = stripped.lstrip(">").strip()
            out_lines.append(_inline_md_to_whatsapp(stripped))
            idx += 1
            continue

        out_lines.append(_inline_md_to_whatsapp(line))
        idx += 1

    normalized = re.sub(r"\n{3,}", "\n\n", "\n".join(out_lines)).strip()
    if not normalized:
        return []
    if len(normalized) <= _MAX_WHATSAPP_CHUNK_CHARS:
        return [normalized]

    chunks: List[str] = []
    remaining = normalized
    while remaining:
        if len(remaining) <= _MAX_WHATSAPP_CHUNK_CHARS:
            chunks.append(remaining.strip())
            break
        window = remaining[:_MAX_WHATSAPP_CHUNK_CHARS]
        split_at = window.rfind("\n\n")
        if split_at < _MAX_WHATSAPP_CHUNK_CHARS // 3:
            split_at = window.rfind("\n")
        if split_at < _MAX_WHATSAPP_CHUNK_CHARS // 3:
            split_at = window.rfind(" ")
        if split_at <= 0:
            split_at = _MAX_WHATSAPP_CHUNK_CHARS
        chunks.append(remaining[:split_at].strip())
        remaining = remaining[split_at:].strip()
    return [c for c in chunks if c]


def detect_whatsapp_provider() -> Dict[str, Any]:
    """Detect configured WhatsApp provider (Meta Cloud API -> Twilio -> dry_run)."""
    meta_token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    meta_phone_id = (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or "").strip()
    api_version = (os.environ.get("WHATSAPP_API_VERSION") or "v21.0").strip() or "v21.0"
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

    chunks = format_for_whatsapp(body)
    if not chunks:
        return {
            "ok": False,
            "sent": False,
            "provider": detect_whatsapp_provider()["provider"],
            "status": "failed",
            "error": "Message body is empty",
        }

    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]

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


def _normalize_interactive_buttons(buttons: List[Dict[str, str]]) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for idx, btn in enumerate(buttons[:3]):
        if not isinstance(btn, dict):
            continue
        b_id = str(btn.get("id") or f"btn_{idx + 1}").strip()[:256]
        b_title = str(btn.get("title") or btn.get("label") or f"Option {idx + 1}").strip()[:20]
        if b_id and b_title:
            out.append({"id": b_id, "title": b_title})
    return out


async def send_whatsapp_interactive_buttons(
    phone_e164: str,
    body: str,
    buttons: List[Dict[str, str]],
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Send WhatsApp interactive quick-reply buttons (Meta Cloud API) or numbered fallback."""
    phone = normalize_whatsapp_phone(phone_e164)
    if not phone:
        return {
            "ok": False,
            "sent": False,
            "provider": detect_whatsapp_provider()["provider"],
            "status": "failed",
            "error": "Invalid E.164 phone number",
        }

    norm_buttons = _normalize_interactive_buttons(buttons)
    if not norm_buttons:
        return await send_whatsapp_text(phone, body, client=client)

    chunks = format_for_whatsapp(body)
    formatted_body = "\n\n".join(chunks) if chunks else (body or "").strip()
    if not formatted_body:
        return {
            "ok": False,
            "sent": False,
            "provider": detect_whatsapp_provider()["provider"],
            "status": "failed",
            "error": "Message body is empty",
        }

    provider_info = detect_whatsapp_provider()
    provider = provider_info["provider"]
    if provider == "dry_run":
        return {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "provider": "dry_run",
            "status": "dry_run",
            "phone_e164": phone,
            "chunks": len(chunks) or 1,
            "formatted_body": formatted_body,
            "buttons": norm_buttons,
            "provider_message_id": None,
        }

    if provider == "twilio":
        numbered = "\n".join(f"{i}. {b['title']}" for i, b in enumerate(norm_buttons, 1))
        res = await send_whatsapp_text(phone, f"{formatted_body}\n\n{numbered}", client=client)
        res["buttons"] = norm_buttons
        return res

    owns_client = client is None
    http_client = client or httpx.AsyncClient(timeout=15.0)
    try:
        token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
        phone_id = provider_info["phone_number_id"]
        api_ver = provider_info["api_version"]
        url = f"https://graph.facebook.com/{api_ver}/{phone_id}/messages"
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        resp = await http_client.post(
            url,
            headers=headers,
            json={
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
                            for b in norm_buttons
                        ]
                    },
                },
            },
        )
        if resp.status_code >= 400:
            logger.warning("Meta interactive send HTTP %s: %s", resp.status_code, resp.text[:240])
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
        msg_id = str(msgs[0]["id"]) if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("id") else None
        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "provider": "meta_cloud",
            "status": "sent",
            "phone_e164": phone,
            "chunks": 1,
            "formatted_body": formatted_body,
            "buttons": norm_buttons,
            "provider_message_id": msg_id,
        }
    except Exception as exc:
        logger.warning("WhatsApp interactive send failed: %s", exc)
        return {
            "ok": False,
            "sent": False,
            "provider": "meta_cloud",
            "status": "failed",
            "phone_e164": phone,
            "error": "Upstream WhatsApp delivery failed",
        }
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
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/whatsapp_user_settings?on_conflict=user_id",
                    headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=representation"),
                    json=merged,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        merged = data[0]
        except Exception as exc:
            logger.warning("Supabase upsert whatsapp_user_settings failed: %s", exc)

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
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_body = (body or "").strip() or "(empty)"
    pid = (provider_message_id or "").strip() or None
    if pid:
        if len(_MEM_SEEN_PROVIDER_MSG_IDS) >= _MEM_MAX_SEEN_IDS:
            _MEM_SEEN_PROVIDER_MSG_IDS.clear()
        _MEM_SEEN_PROVIDER_MSG_IDS[pid] = datetime.now(timezone.utc).timestamp()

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
        "metadata": metadata if isinstance(metadata, dict) else {},
        "created_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/whatsapp_messages",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase insert whatsapp_messages failed: %s", exc)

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


async def _fetch_open_meteo_current(lat: float, lon: float) -> Optional[Dict[str, Any]]:
    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat:.5f}&longitude={lon:.5f}"
        "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation"
        "&daily=temperature_2m_min,temperature_2m_max&forecast_days=1&timezone=auto"
    )
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url, headers={"User-Agent": "BeeYield/1.0"})
            if resp.status_code != 200:
                return None
            data = resp.json()
    except Exception:
        return None

    cur = data.get("current") or {}
    daily = data.get("daily") or {}
    temp = cur.get("temperature_2m")
    hum = cur.get("relative_humidity_2m")
    wind = cur.get("wind_speed_10m")
    precip = cur.get("precipitation") or 0
    mins = daily.get("temperature_2m_min") or []
    maxs = daily.get("temperature_2m_max") or []

    viability = "moderate"
    if isinstance(temp, (int, float)) and isinstance(wind, (int, float)):
        if 16 <= temp <= 34 and wind < 20 and float(precip or 0) < 0.3:
            viability = "optimal"
        elif 12 <= temp <= 37 and wind < 28 and float(precip or 0) < 1.5:
            viability = "moderate"
        else:
            viability = "restricted"

    return {
        "outsideTemp": round(float(temp), 1) if isinstance(temp, (int, float)) else None,
        "outsideHumidity": round(float(hum)) if isinstance(hum, (int, float)) else None,
        "outsideWind": round(float(wind), 1) if isinstance(wind, (int, float)) else None,
        "outsidePrecipMm": round(float(precip), 1) if isinstance(precip, (int, float)) else None,
        "todayMin": round(float(mins[0]), 1) if mins and isinstance(mins[0], (int, float)) else None,
        "todayMax": round(float(maxs[0]), 1) if maxs and isinstance(maxs[0], (int, float)) else None,
        "flightViability": viability,
        "conditionText": f"Precip {precip} mm" if isinstance(precip, (int, float)) else "Clear",
    }


def _to_float(val: Any) -> Optional[float]:
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str) and val.strip():
        try:
            return float(val.strip())
        except ValueError:
            return None
    return None


async def _load_user_whatsapp_context(
    user_id: str,
    user_email: str = "",
    user_name: str = "",
) -> Dict[str, Any]:
    """Load real per-user apiaries, hives, harvests, hourly datapoints, and live weather (sensors_connected=False)."""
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

    if sb_url and sb_key:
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
        ) = await asyncio.gather(
            _sb_get_rows(f"profiles?id=eq.{q_uid}&select=id,email,full_name&limit=1"),
            _sb_get_rows(f"apiaries?user_id=eq.{q_uid}&limit=20"),
            _sb_get_rows(f"hives?user_id=eq.{q_uid}&limit=200"),
            _sb_get_rows(f"harvests?user_id=eq.{q_uid}&order=harvest_date.desc&limit=15"),
            _sb_get_rows(f"user_hourly_hive_datapoints?user_id=eq.{q_uid}&order=observed_hour.desc&limit=24"),
            _sb_get_rows(f"user_daily_reports?user_id=eq.{q_uid}&order=report_date.desc&limit=5"),
            _sb_get_rows(f"ceba_training_datapoints?user_id=eq.{q_uid}&order=observed_hour.desc&limit=10"),
            _sb_get_rows(f"inspections?user_id=eq.{q_uid}&order=inspection_date.desc&limit=10"),
            _sb_get_rows(f"notes?user_id=eq.{q_uid}&order=created_at.desc&limit=10"),
            _sb_get_rows(f"tasks?user_id=eq.{q_uid}&order=due_date.asc&limit=20"),
            _sb_get_rows(f"ceba_memories?user_id=eq.{q_uid}&order=is_pinned.desc,updated_at.desc&limit=15"),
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

    active_hives = sum(
        1
        for h in hives
        if str(h.get("status") or "").strip().lower() in ("active", "active colony", "healthy", "strong")
    )
    total_yield = sum(_to_float(hr.get("quantity_kg") or hr.get("weight_kg")) or 0.0 for hr in harvests)

    weather_by_apiary: Dict[str, Any] = {}
    if apiaries:
        primary = apiaries[0]
        lat = _to_float(primary.get("latitude") if primary.get("latitude") is not None else primary.get("lat"))
        lon = _to_float(primary.get("longitude") if primary.get("longitude") is not None else primary.get("lng"))
        if lat is not None and lon is not None and (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0):
            wx = await _fetch_open_meteo_current(lat, lon)
            if wx:
                ap_name = primary.get("name") or "Primary Apiary"
                weather_by_apiary[str(primary.get("id") or ap_name)] = {
                    "apiaryName": ap_name,
                    **wx,
                }

    latest_h = hourly_rows[0] if hourly_rows else {}
    latest_rep = daily_reports[0] if daily_reports else {}
    hourly_summary: Dict[str, Any] = {
        "hourlyPointsCount": len(hourly_rows),
        "dailyReportsCount": len(daily_reports),
        "cebaTrainingQueued": len(training_rows),
        "latestObservedHour": latest_h.get("observed_hour"),
        "latestTempC": _to_float(latest_h.get("temp_c")),
        "latestHumidityPct": _to_float(latest_h.get("humidity_pct")),
        "latestWindKph": _to_float(latest_h.get("wind_10m_kph")),
        "latestPrecipMm": _to_float(latest_h.get("precip_mm")),
        "latestFlightVerdict": latest_h.get("flight_verdict"),
        "latestNdviForage1500m": _to_float(latest_h.get("ndvi_forage_1500m")),
        "optimalFlightHours": _to_float(latest_rep.get("optimal_flight_hours")),
        "forageDearthRisk": latest_rep.get("forage_dearth_risk"),
    }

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
        "hives": [
            {
                **h,
                "has_sensors": False,
                "latest_temp": None,
                "latest_humidity": None,
                "latest_weight": None,
            }
            for h in hives
        ],
        "harvests": harvests,
        "recentInspections": inspections[:5],
        "recentNotes": notes[:5],
        "pendingTasks": [
            t
            for t in tasks
            if not t.get("is_completed") and str(t.get("status") or "").lower() != "completed"
        ][:8],
        "tasks": tasks[:20],
        "memories": memories[:12],
        "weatherByApiary": weather_by_apiary,
        "syncedDevices": [],
        "hourlySummary": hourly_summary,
        "sensors_connected": False,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def _build_user_daily_briefing_text(
    ctx: Dict[str, Any],
    language: str = "en",
    category: str = "daily_briefing",
) -> str:
    """Build concise EN/SW WhatsApp briefing grounded strictly in real user context & sensors_connected=False."""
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

    temp = wx.get("outsideTemp") if wx.get("outsideTemp") is not None else hourly.get("latestTempC")
    hum = wx.get("outsideHumidity") if wx.get("outsideHumidity") is not None else hourly.get("latestHumidityPct")
    wind = wx.get("outsideWind") if wx.get("outsideWind") is not None else hourly.get("latestWindKph")
    viability = wx.get("flightViability") or hourly.get("latestFlightVerdict") or "N/A"
    opt_hours = hourly.get("optimalFlightHours")
    ndvi = hourly.get("latestNdviForage1500m")
    pts_cnt = int(hourly.get("hourlyPointsCount") or 0)

    wx_str = (
        f"{temp}°C, {hum if hum is not None else 'N/A'}% RH, {wind if wind is not None else 'N/A'} km/h"
        if temp is not None
        else ("Haijapakuliwa (ongeza GPS ya kiota)" if lang == "sw" else "Not reported (add apiary GPS)")
    )

    if lang == "sw":
        title_map = {
            "daily_briefing": f"🐝 *Ripoti ya Asubuhi ya BeeYield — {name}*",
            "weather_alert": f"🌦️ *Tahadhari ya Hali ya Hewa — {name}*",
            "hive_alert": f"🪴 *Hali ya Mizinga — {name}*",
            "hourly_report": f"⏱️ *Muhtasari wa Saa wa CEBA — {name}*",
        }
        header = title_map.get(category, title_map["daily_briefing"])
        lines = [
            header,
            f"• *Viota (Apiaries)*: {len(apiaries)} | *Mizinga*: {total_hives} ({active_hives} hai)",
            f"• *Mavuno yote*: {total_yield:.1f} kg",
            f"• *Hali ya Hewa*: {wx_str} | *Kuruka kwa Nyuki*: {str(viability).upper()}",
            f"• *Data ya Saa (CEBA)*: nukta {pts_cnt}"
            + (f" | saa bora: {opt_hours}h" if opt_hours is not None else "")
            + (f" | NDVI: {ndvi}" if ndvi is not None else ""),
            "• *Sensor za IoT*: Hazijaunganishwa (sensors_connected: false — hakuna vipimo bandia).",
            "",
            "Jibu kwa swali lolote la ufugaji nyuki, *BRIEF* kwa muhtasari, au *STOP* kusitisha.",
        ]
        return "\n".join(lines)

    title_map_en = {
        "daily_briefing": f"🐝 *BeeYield Daily Briefing — {name}*",
        "weather_alert": f"🌦️ *BeeYield Weather & Flight Alert — {name}*",
        "hive_alert": f"🪴 *BeeYield Hive Status — {name}*",
        "hourly_report": f"⏱️ *BeeYield Hourly Telemetry Summary — {name}*",
    }
    header = title_map_en.get(category, title_map_en["daily_briefing"])
    lines = [
        header,
        f"• *Apiaries*: {len(apiaries)} | *Hives*: {total_hives} ({active_hives} active)",
        f"• *Recorded Yield*: {total_yield:.1f} kg",
        f"• *Outside Weather*: {wx_str} | *Flight*: {str(viability).upper()}",
        f"• *Hourly Datapoints*: {pts_cnt}"
        + (f" | Optimal flight: {opt_hours}h" if opt_hours is not None else "")
        + (f" | NDVI 1.5km: {ndvi}" if ndvi is not None else ""),
        "• *IoT Hardware Sensors*: Not connected (sensors_connected: false — weather & satellite active).",
        "",
        "Reply with any beekeeping question, *BRIEF* for today's report, or *STOP* to unsubscribe.",
    ]
    return "\n".join(lines)


def _resolve_lang(preferred: str, text: str) -> str:
    pref = (preferred or "auto").strip().lower()
    if pref in ("en", "sw"):
        return pref
    lower = (text or "").lower()
    sw_hints = ("habari", "nyuki", "mzinga", "mizinga", "asali", "ripoti", "hali", "kweli", "acha", "anza")
    return "sw" if any(k in lower for k in sw_hints) else "en"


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
            "• Tuma *picha ya sega/nyuki* kwa uchunguzi wa BeeVision (sensors_connected: false)."
        )
    return (
        "🐝 *Welcome to BeeYield CEBA AI!*\n"
        "• *BRIEF*: Today's apiary weather & flight briefing\n"
        "• *STATUS*: Hive & harvest summary\n"
        "• *Log inspection for KIB-001: healthy, queen seen, 0 varroa*\n"
        "• *Log harvest: 12 kg from KIB-001, 17.5% moisture*\n"
        "• *Hourly report*: Weather, soil, AQI & Sentinel-2 NDVI\n"
        "• Send a *hive/comb photo* anytime for BeeVision 6-Point Triage (sensors_connected: false)."
    )


async def _fetch_meta_media_base64(media_id: str) -> Tuple[Optional[str], Optional[str]]:
    token = (os.environ.get("WHATSAPP_ACCESS_TOKEN") or "").strip()
    if not token or not media_id:
        return None, None
    api_ver = (os.environ.get("WHATSAPP_API_VERSION") or "v21.0").strip() or "v21.0"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            meta_resp = await client.get(
                f"https://graph.facebook.com/{api_ver}/{quote(media_id, safe='')}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if meta_resp.status_code >= 400:
                return None, None
            meta_json = meta_resp.json() if meta_resp.content else {}
            media_url = str(meta_json.get("url") or "").strip()
            mime_type = str(meta_json.get("mime_type") or "image/jpeg").strip()
            if not media_url:
                return None, None
            bin_resp = await client.get(media_url, headers={"Authorization": f"Bearer {token}"})
            if bin_resp.status_code >= 400 or not bin_resp.content:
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

    await _insert_whatsapp_message(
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

    if settings.get("ceba_chat_enabled") is False:
        reply_text = (
            "Gumzo la CEBA AI limezimwa katika mipangilio yako ya WhatsApp."
            if lang == "sw"
            else "CEBA AI WhatsApp chat is disabled in your settings."
        )
        ceba_provider = "system"
        triage: Dict[str, Any] = {"ok": False, "sensors_connected": False}
    elif not image_b64:
        reply_text = (
            "📷 Picha imepokelewa, lakini haikuweza kupakuliwa. Tafadhali tuma tena au tumia kipimo cha BeeVision kwenye dashibodi (sensors_connected: false)."
            if lang == "sw"
            else "📷 Photo received, but image bytes could not be downloaded. Please resend or upload in BeeVision on your dashboard (sensors_connected: false)."
        )
        ceba_provider = "beevision_guard"
        triage = {"ok": False, "sensors_connected": False}
    else:
        ctx = await _load_user_whatsapp_context(user_id)
        triage = await analyze_inbound_bee_photo(image_b64, mime_type, caption, user_id, ctx, lang=lang)
        reply_text = str(triage.get("reply") or "")
        ceba_provider = str(triage.get("ceba_provider") or "beevision")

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
        metadata={"media_analysis": "beevision", "sensors_connected": False},
    )
    return {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": "ceba_chat",
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        "delivery": delivery,
        "message_id": out_msg["id"],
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
    await _insert_whatsapp_message(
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
    return {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": "ceba_chat",
        "reply": reply_text,
        "delivery": delivery,
        "message_id": out_msg["id"],
        "sensors_connected": False,
    }


async def process_inbound_whatsapp_message(
    phone_raw: str,
    text: str,
    provider: str = "meta_cloud",
    provider_message_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Process an inbound WhatsApp message: dedupe, verify OTP, handle commands, or query CEBA AI."""
    phone = normalize_whatsapp_phone(phone_raw)
    if not phone:
        return {"ok": False, "error": "Invalid phone number"}

    if await _has_provider_message_id(provider_message_id):
        return {"ok": True, "deduplicated": True, "provider_message_id": provider_message_id}

    cleaned = (text or "").strip()
    settings = await _get_settings_by_phone(phone)

    if not settings:
        reply = (
            "🐝 *BeeYield WhatsApp*: This number is not yet linked to a BeeYield account. "
            "Sign in to your BeeYield Dashboard -> WhatsApp Settings to link and verify this number."
        )
        send_res = await send_whatsapp_text(phone, reply)
        return {"ok": True, "linked": False, "action": "unlinked_prompt", "delivery": send_res}

    user_id = str(settings["user_id"])
    now_iso = datetime.now(timezone.utc).isoformat()
    await _upsert_user_settings(user_id, {"last_inbound_at": now_iso})

    lang = _resolve_lang(str(settings.get("preferred_language") or "auto"), cleaned)
    upper = cleaned.upper()

    # Determine inbound category & optional verdict metadata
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

    await _insert_whatsapp_message(
        user_id=user_id,
        phone_e164=phone,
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

    # 1. Opt-out / Opt-in / Onboarding HELP & MENU
    if is_help_cmd:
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
    elif upper in ("STOP", "UNSUBSCRIBE", "OPT OUT", "ACHA"):
        await _upsert_user_settings(user_id, {"enabled": False})
        reply_text = (
            "Umesitisha arifa za BeeYield WhatsApp. Jibu *START* wakati wowote kuwasha tena."
            if lang == "sw"
            else "You have been unsubscribed from BeeYield WhatsApp notifications. Reply *START* anytime to re-enable."
        )
        outbound_cat = "system"
    elif upper in ("START", "SUBSCRIBE", "OPT IN", "ANZA"):
        await _upsert_user_settings(user_id, {"enabled": True})
        reply_text = (
            "Arifa za BeeYield WhatsApp zimewashwa tena! Jibu *BRIEF* kupata ripoti ya leo."
            if lang == "sw"
            else "BeeYield WhatsApp notifications are now enabled! Reply *BRIEF* for today's report."
        )
        outbound_cat = "system"
    # 2. 6-digit OTP verification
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
        if expected_hash and not_expired and hmac.compare_digest(expected_hash, _otp_hash(user_id, code)):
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
    # 3. 1/Kweli or 2/Sio Kweli ground-truth verdicts
    elif is_verdict_cmd:
        reply_text = (
            f"✅ Asante! Jibu lako (*{'Kweli' if verdict == 'confirmed' else 'Sio Kweli'}*) limehifadhiwa kuboresha CEBA AI."
            if lang == "sw"
            else f"✅ Thank you! Ground-truth verdict recorded (*{verdict}*) for CEBA AI calibration."
        )
        outbound_cat = "hive_alert"
    # 4. BRIEF / REPORT / DAILY
    elif upper in ("BRIEF", "REPORT", "DAILY", "RIPOTI"):
        ctx = await _load_user_whatsapp_context(user_id)
        reply_text = _build_user_daily_briefing_text(ctx, language=lang, category="daily_briefing")
        outbound_cat = "daily_briefing"
    # 5. STATUS / HIVES
    elif upper in ("STATUS", "HIVES", "HALI"):
        ctx = await _load_user_whatsapp_context(user_id)
        reply_text = _build_user_daily_briefing_text(ctx, language=lang, category="hive_alert")
        outbound_cat = "hive_alert"
    # 6. Natural-language CEBA AI question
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
    )
    return {
        "ok": True,
        "linked": True,
        "user_id": user_id,
        "category": outbound_cat,
        "ceba_provider": ceba_provider,
        "reply": reply_text,
        **({"buttons": outbound_buttons} if outbound_buttons else {}),
        "delivery": delivery,
        "message_id": out_msg["id"],
        "sensors_connected": False,
    }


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
        for entry in payload.get("entry") or []:
            if not isinstance(entry, dict):
                continue
            for change in entry.get("changes") or []:
                if not isinstance(change, dict):
                    continue
                value = change.get("value") or {}
                for msg in value.get("messages") or []:
                    if not isinstance(msg, dict):
                        continue
                    msg_type = str(msg.get("type") or "").lower()
                    sender_phone = str(msg.get("from") or "")
                    msg_id = str(msg.get("id") or "") or None
                    if not sender_phone:
                        continue

                    if msg_type == "image":
                        img_obj = msg.get("image") or {}
                        caption = str(img_obj.get("caption") or "").strip()
                        mime_type = str(img_obj.get("mime_type") or "image/jpeg").strip()
                        img_b64 = img_obj.get("base64") or img_obj.get("data")
                        if not img_b64 and img_obj.get("id"):
                            img_b64, fetched_mime = await _fetch_meta_media_base64(str(img_obj["id"]))
                            if fetched_mime:
                                mime_type = fetched_mime
                        res = await process_inbound_whatsapp_image(
                            phone_raw=sender_phone,
                            image_b64=str(img_b64) if img_b64 else None,
                            mime_type=mime_type,
                            caption=caption,
                            provider="meta_cloud",
                            provider_message_id=msg_id,
                        )
                        processed.append(res)
                        continue

                    if msg_type == "audio":
                        res = await process_inbound_whatsapp_audio(
                            phone_raw=sender_phone,
                            provider="meta_cloud",
                            provider_message_id=msg_id,
                        )
                        processed.append(res)
                        continue

                    body_text = ""
                    if msg_type == "text":
                        body_text = str((msg.get("text") or {}).get("body") or "")
                    elif msg_type == "button":
                        body_text = str((msg.get("button") or {}).get("text") or "")
                    elif msg_type == "interactive":
                        inter = msg.get("interactive") or {}
                        btn_rep = inter.get("button_reply") or {}
                        list_rep = inter.get("list_reply") or {}
                        rep_id = str(btn_rep.get("id") or list_rep.get("id") or "").strip()
                        rep_title = str(btn_rep.get("title") or list_rep.get("title") or "").strip()
                        id_map = {
                            "cmd_brief": "BRIEF",
                            "cmd_status": "STATUS",
                            "cmd_confirm": "1",
                            "cmd_false": "2",
                            "cmd_help": "HELP",
                            "cmd_inspect": "__CMD_INSPECT__",
                        }
                        body_text = id_map.get(rep_id, rep_title or rep_id)

                    if body_text.strip():
                        res = await process_inbound_whatsapp_message(
                            phone_raw=sender_phone,
                            text=body_text,
                            provider="meta_cloud",
                            provider_message_id=msg_id,
                        )
                        processed.append(res)

        return JSONResponse(status_code=200, content={"status": "ok", "processed": processed})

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
        if sender and body_text.strip():
            await process_inbound_whatsapp_message(
                phone_raw=sender,
                text=body_text,
                provider="twilio",
                provider_message_id=msg_sid,
            )
        return PlainTextResponse(content="<Response></Response>", media_type="application/xml", status_code=200)

    @app.get("/api/v1/whatsapp/settings")
    @app.get("/api/v1/whatsapp/settings/")
    async def get_whatsapp_settings(request: Request):
        cors = strict_cors_headers(request)
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
        uid = str(user["id"])
        settings = await _get_user_settings(uid)
        return JSONResponse(
            content={
                "settings": _public_settings(settings),
                "provider_status": detect_whatsapp_provider(),
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.put("/api/v1/whatsapp/settings")
    @app.put("/api/v1/whatsapp/settings/")
    async def update_whatsapp_settings(request: Request):
        cors = strict_cors_headers(request)
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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

        if not expected_hash or not not_expired or not hmac.compare_digest(expected_hash, _otp_hash(uid, code)):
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
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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

        if custom_msg:
            message_text = custom_msg
        else:
            ctx = await _load_user_whatsapp_context(
                uid,
                user_email=str(user.get("email") or ""),
                user_name=str((user.get("user_metadata") or {}).get("full_name") or ""),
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
        return JSONResponse(
            content={
                "status": delivery.get("status"),
                "delivery": delivery,
                "message": msg_row,
                "sensors_connected": False,
            },
            headers=cors,
        )

    @app.post("/api/v1/whatsapp/ceba-test")
    @app.post("/api/v1/whatsapp/ceba-test/")
    async def ceba_whatsapp_test_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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
                    "language": lang if lang in ("en", "sw") else "",
                    "telemetryContext": ctx,
                }
            )
        chunks = format_for_whatsapp(raw_reply)
        formatted = "\n\n".join(chunks) if chunks else raw_reply

        delivery: Optional[Dict[str, Any]] = None
        if body.get("send_to_whatsapp") and settings.get("phone_e164") and settings.get("phone_verified"):
            delivery = await send_whatsapp_text(str(settings["phone_e164"]), formatted)
            await _insert_whatsapp_message(
                user_id=uid,
                phone_e164=str(settings["phone_e164"]),
                direction="outbound",
                category="ceba_chat",
                body=formatted,
                provider=str(delivery.get("provider") or "dry_run"),
                status=str(delivery.get("status") or "dry_run"),
                provider_message_id=delivery.get("provider_message_id"),
                ceba_provider=ceba_provider,
                metadata={"agent_action": True, "tool_name": agent_res.get("tool_name")} if (agent_res and agent_res.get("handled")) else None,
            )

        return JSONResponse(
            content={
                "reply": formatted,
                "whatsapp_chunks": chunks,
                "ceba_provider": ceba_provider,
                "sensors_connected": False,
                "sent": bool(delivery and delivery.get("sent")),
                "delivery": delivery,
                **({"action": agent_res} if (agent_res and agent_res.get("handled")) else {}),
            },
            headers=cors,
        )

    @app.get("/api/v1/whatsapp/messages")
    @app.get("/api/v1/whatsapp/messages/")
    async def list_whatsapp_messages(request: Request, limit: int = 50):
        cors = strict_cors_headers(request)
        user = await _verify_bearer_user(request)
        if not user:
            return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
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

        sent_count = 0
        skipped_count = 0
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

            ctx = await _load_user_whatsapp_context(uid)
            lang = _resolve_lang(str(row.get("preferred_language") or "auto"), "")
            briefing = _build_user_daily_briefing_text(ctx, language=lang, category="daily_briefing")
            delivery = await send_whatsapp_text(str(phone), briefing)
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
            )
            sent_count += 1

        return JSONResponse(
            content={
                "status": "completed",
                "utc_hour": utc_hour,
                "candidates": len(candidates),
                "sent": sent_count,
                "skipped": skipped_count,
                "sensors_connected": False,
            },
            headers=cors,
        )
