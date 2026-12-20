"""
Meta WhatsApp Cloud API v27.0 Client for BeeYield CEBA.
======================================================

Provides:
  - `WhatsAppClient`: pinned to `META_GRAPH_API_VERSION` (default `"v27.0"`),
    supporting `send_text`, `send_interactive_buttons`, `send_utility_template`,
    and two-step `download_media` with strict SSRF protection, injectable
    `httpx.AsyncClient`, and honest `dry_run` mode when credentials are unset.
  - `normalize_wa_id`: strips leading `+`, whitespace, and `-`, enforcing
    7-15 digit E.164 digits (`^[1-9]\\d{6,14}$`).
  - `validate_interactive_buttons`: enforces 1..3 buttons, unique non-empty
    IDs (`<= 256` chars), and stripped titles capped at `<= 20` chars.
  - `_validate_meta_media_url`: strict HTTPS + Meta media host allowlist
    (`graph.facebook.com`, `lookaside.fbsbx.com`, `*.fbsbx.com`), rejecting
    IP literals, localhost, non-443 ports, and URL userinfo.
"""

from __future__ import annotations

import ipaddress
import logging
import math
import os
import re
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple
import urllib.parse

import httpx

from .whatsapp_templates import build_template_components, get_ceba_utility_template

try:
    from app.core.config import settings as _settings
except ImportError:  # pragma: no cover
    try:
        from backend.app.core.config import settings as _settings
    except ImportError:
        _settings = None  # type: ignore[assignment]

logger = logging.getLogger("beeyield.whatsapp_client")

META_GRAPH_API_VERSION = "v27.0"
DEFAULT_META_GRAPH_API_VERSION = META_GRAPH_API_VERSION
WHATSAPP_API_VERSION = META_GRAPH_API_VERSION

_META_API_VERSION_RE = re.compile(r"^v\d+\.\d+$")
_WA_ID_RE = re.compile(r"^[1-9]\d{6,14}$")
_MEDIA_ID_RE = re.compile(r"^[A-Za-z0-9._-]+$")

MAX_INTERACTIVE_BUTTONS = 3
MAX_INTERACTIVE_BUTTON_ID_CHARS = 256
MAX_INTERACTIVE_BUTTON_TITLE_CHARS = 20
MAX_TEXT_BODY_CHARS = 4096
MAX_INTERACTIVE_BODY_CHARS = 1024
MAX_INTERACTIVE_HEADER_FOOTER_CHARS = 60
MAX_MEDIA_REDIRECT_HOPS = 3
MAX_IMAGE_CAPTION_CHARS = 1024
MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024
WHATSAPP_OVERLAY_TARGET_BYTES = 409_600
ALLOWED_UPLOAD_IMAGE_MIME_TYPES: frozenset[str] = frozenset({"image/jpeg", "image/png"})

VALID_MEDIA_MIME_PREFIXES: Tuple[str, ...] = ("image/", "audio/")
_EXACT_ALLOWED_MEDIA_HOSTS = frozenset({"graph.facebook.com", "lookaside.fbsbx.com"})
_REDIRECT_STATUS_CODES = frozenset({301, 302, 303, 307, 308})
_REJECTED_BINARY_MIME_EXACT = frozenset({"text/html", "text/plain", "application/json", "application/xml"})


def _get_setting(attr: str) -> Optional[str]:
    if _settings is None:
        return None
    val = getattr(_settings, attr, None)
    return str(val) if val is not None else None


def _validate_api_version(raw_version: str) -> str:
    version = str(raw_version).strip()
    if not _META_API_VERSION_RE.fullmatch(version):
        raise ValueError(
            f"Invalid Meta Graph API version {raw_version!r}; expected format like 'v27.0'"
        )
    return version


def normalize_wa_id(to_wa_id: str) -> str:
    """
    Normalize a WhatsApp recipient ID to bare E.164 digits (`^[1-9]\\d{6,14}$`).

    Strips whitespace, hyphens, and a single leading `+`.
    """
    if not isinstance(to_wa_id, str):
        raise ValueError("WhatsApp recipient ID must be a string")
    cleaned = re.sub(r"[\s\-]+", "", to_wa_id).removeprefix("+")
    if not _WA_ID_RE.fullmatch(cleaned):
        raise ValueError("Invalid WhatsApp recipient ID: expected 7-15 digits without leading zero")
    return cleaned


def validate_interactive_buttons(buttons: Sequence[Mapping[str, Any]]) -> List[Dict[str, str]]:
    """
    Validate Meta 24-hour window interactive reply buttons.

    Enforces `1 <= len(buttons) <= 3`, unique non-empty `id` (`<= 256` chars),
    and non-empty `title` stripped and capped at `<= 20` chars.
    """
    if isinstance(buttons, (str, bytes, Mapping)):
        raise ValueError("Interactive buttons must be a sequence of button objects")

    button_list = list(buttons)
    if not (1 <= len(button_list) <= MAX_INTERACTIVE_BUTTONS):
        raise ValueError(
            f"Interactive reply messages require between 1 and {MAX_INTERACTIVE_BUTTONS} buttons, "
            f"got {len(button_list)}"
        )

    validated: List[Dict[str, str]] = []
    seen_ids: set[str] = set()

    for idx, btn in enumerate(button_list):
        if not isinstance(btn, Mapping):
            raise ValueError(f"Interactive button at index {idx} must be a mapping")
        raw_id = btn.get("id")
        raw_title = btn.get("title")
        if raw_id is None or not str(raw_id).strip():
            raise ValueError(f"Interactive button at index {idx} is missing a non-empty 'id'")
        btn_id = str(raw_id).strip()
        if len(btn_id) > MAX_INTERACTIVE_BUTTON_ID_CHARS:
            raise ValueError(
                f"Interactive button id at index {idx} exceeds {MAX_INTERACTIVE_BUTTON_ID_CHARS} chars"
            )
        if btn_id in seen_ids:
            raise ValueError(f"Duplicate interactive button id: {btn_id!r}")
        seen_ids.add(btn_id)

        if raw_title is None or not str(raw_title).strip():
            raise ValueError(f"Interactive button {btn_id!r} is missing a non-empty 'title'")
        capped_title = str(raw_title).strip()[:MAX_INTERACTIVE_BUTTON_TITLE_CHARS].strip()
        if not capped_title:
            raise ValueError(f"Interactive button {btn_id!r} title is empty after trimming")

        validated.append({"id": btn_id, "title": capped_title})

    return validated


def _validate_meta_media_url(url: str) -> str:
    """
    Strict SSRF guard for Meta Graph / CDN media URLs.

    Requires `https`, rejects userinfo, non-443 ports, IP literals, localhost,
    and any hostname outside `graph.facebook.com`, `lookaside.fbsbx.com`, or
    `*.fbsbx.com`.
    """
    if not isinstance(url, str) or not url:
        raise ValueError("Media URL must be a non-empty string")
    if any(ch.isspace() for ch in url) or "\\" in url:
        raise ValueError("Media URL contains illegal whitespace or backslashes")

    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme.lower() != "https":
        raise ValueError(f"Media URL must use HTTPS scheme, got {parsed.scheme!r}")
    if parsed.username is not None or parsed.password is not None or "@" in parsed.netloc:
        raise ValueError("Media URL must not contain userinfo credentials")

    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Media URL contains invalid port") from exc
    if port not in (None, 443):
        raise ValueError(f"Media URL port {port!r} is not allowed")

    raw_host = parsed.hostname
    if not raw_host:
        raise ValueError("Media URL is missing a valid hostname")

    host = raw_host.lower().rstrip(".")
    if not host or host.startswith(".") or ".." in host:
        raise ValueError("Media URL hostname is malformed")
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local") or host.endswith(".internal"):
        raise ValueError(f"Refusing local/internal hostname in media URL: {host!r}")

    bare_host = host.removeprefix("[").removesuffix("]")
    try:
        ipaddress.ip_address(bare_host)
    except ValueError:
        pass
    else:
        raise ValueError(f"IP literal hosts are not allowed in media URL: {host!r}")

    if host not in _EXACT_ALLOWED_MEDIA_HOSTS and not host.endswith(".fbsbx.com"):
        raise ValueError(f"Untrusted Meta media hostname: {host!r}")

    return url


def _normalize_mime_type(raw_mime: Optional[str]) -> Optional[str]:
    if not raw_mime or not isinstance(raw_mime, str):
        return None
    base = raw_mime.split(";", 1)[0].strip().lower()
    return base or None


def _is_valid_media_mime(mime_type: Optional[str]) -> bool:
    norm = _normalize_mime_type(mime_type)
    return bool(norm and norm.startswith(VALID_MEDIA_MIME_PREFIXES))


def _parse_byte_size(raw_value: Any, *, field_name: str) -> int:
    """Parse a non-negative integer byte count from int, integral float, or numeric string."""
    if isinstance(raw_value, bool):
        raise ValueError(f"Invalid {field_name}: boolean is not a valid byte count")

    if isinstance(raw_value, int):
        size = raw_value
    elif isinstance(raw_value, float):
        if not math.isfinite(raw_value) or not raw_value.is_integer():
            raise ValueError(f"Invalid {field_name}: expected finite integer byte count")
        size = int(raw_value)
    elif isinstance(raw_value, str):
        text = raw_value.strip()
        if not text:
            raise ValueError(f"Invalid {field_name}: empty byte count")
        try:
            size = int(text)
        except ValueError:
            try:
                num = float(text)
            except ValueError as exc:
                raise ValueError(f"Invalid {field_name}: non-numeric byte count") from exc
            if not math.isfinite(num) or not num.is_integer():
                raise ValueError(f"Invalid {field_name}: expected finite integer byte count")
            size = int(num)
    else:
        raise ValueError(f"Invalid {field_name}: unsupported type {type(raw_value).__name__}")

    if size < 0:
        raise ValueError(f"Invalid {field_name}: negative byte count ({size})")
    return size


class WhatsAppClient:
    """Async Meta WhatsApp Cloud API v27.0 client with dry-run & SSRF protections."""

    def __init__(
        self,
        *,
        access_token: Optional[str] = None,
        phone_number_id: Optional[str] = None,
        api_version: Optional[str] = None,
        http_client: Optional[httpx.AsyncClient] = None,
        client: Optional[httpx.AsyncClient] = None,
        dry_run: Optional[bool] = None,
        timeout: float = 20.0,
    ) -> None:
        if api_version is not None:
            raw_version = api_version
        elif "META_GRAPH_API_VERSION" in os.environ:
            raw_version = os.environ["META_GRAPH_API_VERSION"]
        elif "WHATSAPP_API_VERSION" in os.environ:
            raw_version = os.environ["WHATSAPP_API_VERSION"]
        else:
            raw_version = (
                _get_setting("META_GRAPH_API_VERSION")
                or _get_setting("WHATSAPP_API_VERSION")
                or DEFAULT_META_GRAPH_API_VERSION
            )

        self.api_version: str = _validate_api_version(raw_version)

        if access_token is not None:
            resolved_token = access_token
        else:
            resolved_token = (
                os.environ.get("WHATSAPP_ACCESS_TOKEN")
                or os.environ.get("META_WHATSAPP_TOKEN")
                or _get_setting("WHATSAPP_ACCESS_TOKEN")
                or _get_setting("META_WHATSAPP_TOKEN")
                or ""
            )
        self.access_token: str = str(resolved_token).strip()

        if phone_number_id is not None:
            resolved_phone_id = phone_number_id
        else:
            resolved_phone_id = (
                os.environ.get("WHATSAPP_PHONE_NUMBER_ID")
                or _get_setting("WHATSAPP_PHONE_NUMBER_ID")
                or ""
            )
        self.phone_number_id: str = str(resolved_phone_id).strip()

        self._http_client: Optional[httpx.AsyncClient] = http_client if http_client is not None else client
        self._timeout: float = float(timeout)

        if dry_run is not None:
            self.dry_run: bool = bool(dry_run)
        else:
            self.dry_run = not (bool(self.access_token) and bool(self.phone_number_id))

    @property
    def base_url(self) -> str:
        return f"https://graph.facebook.com/{self.api_version}"

    @property
    def messages_url(self) -> str:
        phone_segment = self.phone_number_id or "unconfigured"
        return f"{self.base_url}/{phone_segment}/messages"

    @property
    def media_url(self) -> str:
        phone_segment = self.phone_number_id or "unconfigured"
        return f"{self.base_url}/{phone_segment}/media"

    async def aclose(self) -> None:
        """No-op unless an external caller invokes close on an owned client."""
        return None

    async def _post_message(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if self.dry_run:
            return {
                "ok": True,
                "sent": False,
                "dry_run": True,
                "status": "dry_run",
                "api_version": self.api_version,
                "url": self.messages_url,
                "payload": payload,
                "message_id": None,
            }

        if not self.access_token or not self.phone_number_id:
            raise ValueError(
                "WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required when dry_run=False"
            )

        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        url = self.messages_url

        try:
            if self._http_client is not None:
                resp = await self._http_client.post(url, headers=headers, json=payload)
            else:
                async with httpx.AsyncClient(timeout=self._timeout) as local_client:
                    resp = await local_client.post(url, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            logger.warning("WhatsApp Cloud API transport error: %s", type(exc).__name__)
            return {
                "ok": False,
                "sent": False,
                "dry_run": False,
                "status": "error",
                "api_version": self.api_version,
                "url": url,
                "payload": payload,
                "message_id": None,
                "error": "Meta Graph API request failed",
            }

        resp_data: Dict[str, Any] = {}
        if resp.content:
            try:
                parsed_json = resp.json()
                if isinstance(parsed_json, dict):
                    resp_data = parsed_json
            except ValueError:
                resp_data = {}

        if resp.status_code >= 400:
            logger.warning("WhatsApp Cloud API HTTP %s", resp.status_code)
            return {
                "ok": False,
                "sent": False,
                "dry_run": False,
                "status": "error",
                "status_code": resp.status_code,
                "api_version": self.api_version,
                "url": url,
                "payload": payload,
                "message_id": None,
                "error": f"Meta Graph API HTTP {resp.status_code}",
                "response": resp_data,
            }

        message_id: Optional[str] = None
        messages = resp_data.get("messages")
        if isinstance(messages, list) and messages and isinstance(messages[0], dict):
            raw_msg_id = messages[0].get("id")
            if raw_msg_id:
                message_id = str(raw_msg_id)

        return {
            "ok": True,
            "sent": True,
            "dry_run": False,
            "status": "sent",
            "status_code": resp.status_code,
            "api_version": self.api_version,
            "url": url,
            "payload": payload,
            "message_id": message_id,
            "response": resp_data,
        }

    async def send_text(
        self,
        to_wa_id: str,
        body: str,
        *,
        preview_url: bool = False,
    ) -> Dict[str, Any]:
        """Send a free-form WhatsApp text message (within the 24h customer service window)."""
        digits = normalize_wa_id(to_wa_id)
        if not isinstance(body, str) or not body.strip():
            raise ValueError("WhatsApp text message body must be non-empty")

        payload: Dict[str, Any] = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": digits,
            "type": "text",
            "text": {
                "preview_url": bool(preview_url),
                "body": body.strip()[:MAX_TEXT_BODY_CHARS],
            },
        }
        return await self._post_message(payload)

    async def send_interactive_buttons(
        self,
        to_wa_id: str,
        body_text: str,
        buttons: Sequence[Mapping[str, Any]],
        *,
        header_text: Optional[str] = None,
        footer_text: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Send a 24-hour window interactive reply-button message (1 to 3 buttons)."""
        digits = normalize_wa_id(to_wa_id)
        if not isinstance(body_text, str) or not body_text.strip():
            raise ValueError("Interactive message body_text must be non-empty")

        validated_buttons = validate_interactive_buttons(buttons)
        interactive: Dict[str, Any] = {
            "type": "button",
            "body": {"text": body_text.strip()[:MAX_INTERACTIVE_BODY_CHARS]},
            "action": {
                "buttons": [
                    {
                        "type": "reply",
                        "reply": {"id": btn["id"], "title": btn["title"]},
                    }
                    for btn in validated_buttons
                ]
            },
        }

        if header_text is not None and header_text.strip():
            interactive["header"] = {
                "type": "text",
                "text": header_text.strip()[:MAX_INTERACTIVE_HEADER_FOOTER_CHARS],
            }
        if footer_text is not None and footer_text.strip():
            interactive["footer"] = {
                "type": "text",
                "text": footer_text.strip()[:MAX_INTERACTIVE_HEADER_FOOTER_CHARS],
            }

        payload: Dict[str, Any] = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": digits,
            "type": "interactive",
            "interactive": interactive,
        }
        return await self._post_message(payload)

    async def send_utility_template(
        self,
        to_wa_id: str,
        template_name: str,
        language_code: str = "en",
        body_params: Sequence[str] = (),
        quick_reply_payloads: Optional[Sequence[str]] = None,
    ) -> Dict[str, Any]:
        """Send an approved Meta Utility Template with indexed quick-reply buttons."""
        digits = normalize_wa_id(to_wa_id)
        template = get_ceba_utility_template(template_name, language_code)
        components = build_template_components(template, body_params, quick_reply_payloads)

        payload: Dict[str, Any] = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": digits,
            "type": "template",
            "template": {
                "name": template.name,
                "language": {"code": template.language},
                "components": components,
            },
        }
        return await self._post_message(payload)

    async def upload_media(
        self,
        image_bytes: bytes,
        mime_type: str = "image/jpeg",
        filename: str = "framesense_overlay.jpg",
    ) -> str:
        """
        Upload an image binary to Meta WhatsApp Cloud API (`POST /{version}/{phone_number_id}/media`).

        Validates `mime_type` in `{"image/jpeg", "image/png"}` and `len(image_bytes) <= 5 MB`.
        Returns the uploaded Meta media `id`.
        """
        if not isinstance(image_bytes, (bytes, bytearray)) or not image_bytes:
            raise ValueError("image_bytes must be non-empty bytes")
        raw_bytes = bytes(image_bytes)
        if len(raw_bytes) > MAX_IMAGE_UPLOAD_BYTES:
            raise ValueError(
                f"Media size ({len(raw_bytes)} bytes) exceeds WhatsApp 5 MB image upload limit"
            )
        clean_mime = _normalize_mime_type(mime_type)
        if clean_mime not in ALLOWED_UPLOAD_IMAGE_MIME_TYPES:
            raise ValueError(
                f"Unsupported image MIME type {mime_type!r}; expected one of {sorted(ALLOWED_UPLOAD_IMAGE_MIME_TYPES)}"
            )
        clean_filename = (filename or "framesense_overlay.jpg").strip() or "framesense_overlay.jpg"

        if self.dry_run:
            return "dry_run_media_id"

        if not self.access_token or not self.phone_number_id:
            raise ValueError(
                "WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required when dry_run=False"
            )

        headers = {"Authorization": f"Bearer {self.access_token}"}
        form_data = {"messaging_product": "whatsapp", "type": clean_mime}
        files = {"file": (clean_filename, raw_bytes, clean_mime)}
        url = self.media_url

        try:
            if self._http_client is not None:
                resp = await self._http_client.post(url, headers=headers, data=form_data, files=files)
            else:
                async with httpx.AsyncClient(timeout=self._timeout) as local_client:
                    resp = await local_client.post(url, headers=headers, data=form_data, files=files)
        except httpx.HTTPError as exc:
            logger.warning("WhatsApp Cloud API media upload transport error: %s", type(exc).__name__)
            raise RuntimeError("Meta Graph API media upload request failed") from exc

        resp_data: Dict[str, Any] = {}
        if resp.content:
            try:
                parsed_json = resp.json()
                if isinstance(parsed_json, dict):
                    resp_data = parsed_json
            except ValueError:
                resp_data = {}

        if resp.status_code >= 400:
            logger.warning("WhatsApp Cloud API media upload HTTP %s", resp.status_code)
            raise RuntimeError(f"Meta Graph API media upload HTTP {resp.status_code}")

        media_id = str(resp_data.get("id") or "").strip()
        if not media_id:
            raise RuntimeError("Meta Graph API media upload did not return an id")
        return media_id

    async def send_image(
        self,
        to_wa_id: str,
        *,
        media_id: Optional[str] = None,
        link: Optional[str] = None,
        caption: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Send a WhatsApp image message using exactly one of `media_id` or `link`.

        Truncates optional `caption` to 1024 characters per Meta Cloud API limits.
        """
        digits = normalize_wa_id(to_wa_id)
        clean_media_id = (media_id or "").strip() or None
        clean_link = (link or "").strip() or None
        if bool(clean_media_id) == bool(clean_link):
            raise ValueError("send_image requires exactly one of media_id or link")

        image_payload: Dict[str, Any] = (
            {"id": clean_media_id} if clean_media_id else {"link": clean_link}
        )
        if caption is not None and str(caption).strip():
            image_payload["caption"] = str(caption).strip()[:MAX_IMAGE_CAPTION_CHARS]

        payload: Dict[str, Any] = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": digits,
            "type": "image",
            "image": image_payload,
        }
        return await self._post_message(payload)

    async def download_media(
        self,
        media_id: str,
        *,
        max_bytes: int = 12 * 1024 * 1024,
    ) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
        """
        Two-step WhatsApp Cloud API media download with strict SSRF protection.

        Step 1: `GET https://graph.facebook.com/{api_version}/{media_id}` (`follow_redirects=False`)
        Step 2: Validate `url` with `_validate_meta_media_url`, fetch binary with
                `follow_redirects=False` and at most 3 pre-validated redirect hops
                (omitting Bearer credentials if redirect host differs).
        Returns `(media_bytes, mime_type, error)`.
        """
        clean_id = (media_id or "").strip()
        if not clean_id or ".." in clean_id or not _MEDIA_ID_RE.fullmatch(clean_id):
            return None, None, "Invalid or missing Meta media_id"

        if max_bytes <= 0:
            return None, None, "Invalid max_bytes limit"

        if not self.access_token:
            return None, None, "WhatsApp access token not configured"

        meta_url = f"{self.base_url}/{clean_id}"
        try:
            _validate_meta_media_url(meta_url)
        except ValueError as exc:
            return None, None, str(exc)

        auth_headers = {"Authorization": f"Bearer {self.access_token}"}

        async def _execute_download(client: httpx.AsyncClient) -> Tuple[Optional[bytes], Optional[str], Optional[str]]:
            meta_resp = await client.get(meta_url, headers=auth_headers, follow_redirects=False)
            if meta_resp.status_code != 200:
                return None, None, f"Meta media metadata HTTP {meta_resp.status_code}"

            try:
                meta_json = meta_resp.json()
            except ValueError:
                return None, None, "Meta media metadata response was not valid JSON"
            if not isinstance(meta_json, dict):
                return None, None, "Meta media metadata response was not a JSON object"

            raw_download_url = str(meta_json.get("url") or "").strip()
            meta_mime = _normalize_mime_type(meta_json.get("mime_type"))
            if not raw_download_url:
                return None, meta_mime, "Meta media metadata missing download url"

            try:
                current_url = _validate_meta_media_url(raw_download_url)
            except ValueError as exc:
                return None, meta_mime, f"Blocked unsafe media download url: {exc}"

            if meta_mime and not _is_valid_media_mime(meta_mime):
                return None, meta_mime, f"Unsupported media MIME type: {meta_mime}"

            raw_file_size = meta_json.get("file_size")
            if raw_file_size is not None and not (isinstance(raw_file_size, str) and not raw_file_size.strip()):
                try:
                    parsed_file_size = _parse_byte_size(raw_file_size, field_name="file_size")
                except ValueError as exc:
                    return None, meta_mime, str(exc)
                if parsed_file_size > max_bytes:
                    return (
                        None,
                        meta_mime,
                        f"Media file_size ({parsed_file_size} bytes) exceeds max_bytes ({max_bytes})",
                    )

            initial_host = (urllib.parse.urlsplit(current_url).hostname or "").lower().rstrip(".")
            bin_resp: Optional[httpx.Response] = None

            for hop in range(MAX_MEDIA_REDIRECT_HOPS + 1):
                hop_host = (urllib.parse.urlsplit(current_url).hostname or "").lower().rstrip(".")
                hop_headers = auth_headers if hop_host == initial_host else {}
                resp = await client.get(current_url, headers=hop_headers, follow_redirects=False)

                if resp.status_code in _REDIRECT_STATUS_CODES:
                    if hop >= MAX_MEDIA_REDIRECT_HOPS:
                        return None, meta_mime, f"Too many redirects (>{MAX_MEDIA_REDIRECT_HOPS}) downloading Meta media"
                    location = (resp.headers.get("location") or "").strip()
                    if not location:
                        return None, meta_mime, "Meta media redirect missing Location header"
                    resolved_next = urllib.parse.urljoin(current_url, location)
                    try:
                        current_url = _validate_meta_media_url(resolved_next)
                    except ValueError as exc:
                        return None, meta_mime, f"Blocked unsafe media redirect url: {exc}"
                    continue

                bin_resp = resp
                break

            if bin_resp is None:
                return None, meta_mime, "Meta media download failed without response"

            if bin_resp.status_code != 200:
                return None, meta_mime, f"Meta media binary download HTTP {bin_resp.status_code}"

            header_mime = _normalize_mime_type(bin_resp.headers.get("content-type"))
            if header_mime in _REJECTED_BINARY_MIME_EXACT:
                return None, header_mime, f"Unsupported media MIME type: {header_mime}"

            final_mime = meta_mime or header_mime
            if header_mime and _is_valid_media_mime(header_mime):
                final_mime = header_mime
            elif not _is_valid_media_mime(final_mime):
                return None, header_mime or meta_mime, f"Unsupported media MIME type: {header_mime or meta_mime}"

            content_len_hdr = bin_resp.headers.get("content-length")
            if content_len_hdr is not None and content_len_hdr.strip():
                try:
                    parsed_content_len = _parse_byte_size(content_len_hdr, field_name="Content-Length")
                except ValueError as exc:
                    return None, final_mime, str(exc)
                if parsed_content_len > max_bytes:
                    return (
                        None,
                        final_mime,
                        f"Media Content-Length ({parsed_content_len}) exceeds max_bytes ({max_bytes})",
                    )

            content = bin_resp.content
            if not content:
                return None, final_mime, "Downloaded Meta media payload is empty"
            if len(content) > max_bytes:
                return (
                    None,
                    final_mime,
                    f"Downloaded media ({len(content)} bytes) exceeds max_bytes ({max_bytes})",
                )

            return content, final_mime, None

        try:
            if self._http_client is not None:
                return await _execute_download(self._http_client)
            async with httpx.AsyncClient(timeout=self._timeout) as local_client:
                return await _execute_download(local_client)
        except httpx.HTTPError as exc:
            logger.warning("download_media(%s) transport error: %s", clean_id, type(exc).__name__)
            return None, None, "Meta media download transport error"


def clamp_whatsapp_jpeg(
    image_bytes: bytes,
    *,
    max_bytes: int = WHATSAPP_OVERLAY_TARGET_BYTES,
    hard_max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
) -> bytes:
    """Ensure a rendered JPEG stays <= `max_bytes` (400 KB target, <= 5 MB Meta hard cap)."""
    if not isinstance(image_bytes, (bytes, bytearray)) or not image_bytes:
        raise ValueError("image_bytes must be non-empty bytes")
    raw = bytes(image_bytes)
    if len(raw) <= max_bytes:
        return raw

    try:
        import io
        from PIL import Image

        with Image.open(io.BytesIO(raw)) as opened:
            rgb = opened.convert("RGB")
    except Exception:
        if len(raw) <= hard_max_bytes:
            return raw
        raise ValueError(
            f"Media size ({len(raw)} bytes) exceeds WhatsApp {hard_max_bytes} byte upload limit"
        )

    for quality in (82, 74, 66, 58, 48, 40):
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=quality, optimize=True)
        out = buf.getvalue()
        if len(out) <= max_bytes:
            return out

    w, h = rgb.size
    for scale in (0.85, 0.72, 0.60, 0.48, 0.36, 0.25):
        scaled = rgb.resize(
            (max(64, int(round(w * scale))), max(64, int(round(h * scale)))),
            Image.Resampling.LANCZOS,
        )
        for quality in (72, 58, 46, 38):
            buf = io.BytesIO()
            scaled.save(buf, format="JPEG", quality=quality, optimize=True)
            out = buf.getvalue()
            if len(out) <= max_bytes:
                return out

    if len(out) <= hard_max_bytes:
        return out
    raise ValueError(
        f"Media size ({len(out)} bytes) exceeds WhatsApp {hard_max_bytes} byte upload limit"
    )


__all__ = [
    "ALLOWED_UPLOAD_IMAGE_MIME_TYPES",
    "DEFAULT_META_GRAPH_API_VERSION",
    "MAX_IMAGE_CAPTION_CHARS",
    "MAX_IMAGE_UPLOAD_BYTES",
    "MAX_INTERACTIVE_BUTTONS",
    "MAX_INTERACTIVE_BUTTON_ID_CHARS",
    "MAX_INTERACTIVE_BUTTON_TITLE_CHARS",
    "MAX_MEDIA_REDIRECT_HOPS",
    "META_GRAPH_API_VERSION",
    "VALID_MEDIA_MIME_PREFIXES",
    "WHATSAPP_API_VERSION",
    "WHATSAPP_OVERLAY_TARGET_BYTES",
    "WhatsAppClient",
    "_validate_meta_media_url",
    "clamp_whatsapp_jpeg",
    "normalize_wa_id",
    "validate_interactive_buttons",
]
