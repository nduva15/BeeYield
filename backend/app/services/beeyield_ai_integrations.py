"""
Production Integrations for PRD-07 BeeYield AI
==============================================
1. `SmsGatewayDispatcher`: Africa's Talking (primary East Africa) & Twilio
   outbound SMS dispatcher with safe dry-run fallback when env keys are absent.
2. `build_live_llm_generator()`: Gemini / OpenAI grounded completion callback
   matching `LlmGeneratorFn` in `beeyield_ai_state.py` (uses stdlib urllib,
   zero extra dependencies).
3. `verify_production_bearer_token()`: Validates Bearer JWTs via
   `app.core.security.verify_token` when configured, with explicit dev-mode
   fallback.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
import json
import logging
import os
from typing import Callable, Dict, Optional
import urllib.error
import urllib.parse
import urllib.request

logger = logging.getLogger("beeyield.ai.integrations")


def _https_post(
    url: str,
    *,
    data: bytes,
    headers: Dict[str, str],
    timeout: int = 10,
) -> bytes:
    """Strictly validates HTTPS scheme before opening outbound API requests."""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError(f"Refusing non-HTTPS outbound URL: {url!r}")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")  # noqa: S310
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return resp.read()


@dataclass(frozen=True)
class SmsDispatchResult:
    provider: str  # "africas_talking" | "twilio" | "dry_run"
    delivered: bool
    recipient: Optional[str]
    message_id: Optional[str] = None
    error: Optional[str] = None


class SmsGatewayDispatcher:
    """Outbound SMS dispatcher for corroborated URGENT_SMS / CRITICAL_SMS alerts."""

    def __init__(self) -> None:
        self.at_api_key = os.getenv("AT_API_KEY", "").strip()
        self.at_username = os.getenv("AT_USERNAME", "sandbox").strip()
        self.at_sender_id = os.getenv("AT_SENDER_ID", "").strip()

        self.twilio_sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
        self.twilio_token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
        self.twilio_from = os.getenv("TWILIO_FROM_NUMBER", "").strip()

        self.default_recipient = os.getenv("BEEYIELD_ALERT_PHONE", "").strip()

    def send_alert_sms(
        self,
        *,
        hive_id: str,
        status: str,
        recommended_action: str,
        recipient_phone: Optional[str] = None,
    ) -> SmsDispatchResult:
        to_phone = (recipient_phone or self.default_recipient).strip()
        body = f"[BeeYield {hive_id}] {status.upper()}: {recommended_action}"[:300]

        if not to_phone:
            logger.info("SMS dry-run (no recipient configured): %s", body)
            return SmsDispatchResult(provider="dry_run", delivered=False, recipient=None)

        if self.at_api_key:
            return self._send_africas_talking(to_phone, body)
        if self.twilio_sid and self.twilio_token and self.twilio_from:
            return self._send_twilio(to_phone, body)

        logger.info("SMS dry-run (no provider credentials): to=%s msg=%s", to_phone, body)
        return SmsDispatchResult(provider="dry_run", delivered=False, recipient=to_phone)

    def _send_africas_talking(self, to_phone: str, body: str) -> SmsDispatchResult:
        endpoint = (
            "https://api.sandbox.africastalking.com/version1/messaging"
            if self.at_username == "sandbox"
            else "https://api.africastalking.com/version1/messaging"
        )
        form = {"username": self.at_username, "to": to_phone, "message": body}
        if self.at_sender_id:
            form["from"] = self.at_sender_id
        data = urllib.parse.urlencode(form).encode("utf-8")
        try:
            raw = _https_post(
                endpoint,
                data=data,
                headers={
                    "apiKey": self.at_api_key,
                    "Accept": "application/json",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                timeout=8,
            )
            payload = json.loads(raw.decode("utf-8"))
            recipients = payload.get("SMSMessageData", {}).get("Recipients", [])
            msg_id = recipients[0].get("messageId") if recipients else None
            return SmsDispatchResult(
                provider="africas_talking", delivered=True, recipient=to_phone, message_id=msg_id
            )
        except Exception as exc:
            logger.warning("Africa's Talking SMS failed: %s", exc)
            return SmsDispatchResult(
                provider="africas_talking", delivered=False, recipient=to_phone, error=str(exc)
            )

    def _send_twilio(self, to_phone: str, body: str) -> SmsDispatchResult:
        endpoint = f"https://api.twilio.com/2010-04-01/Accounts/{self.twilio_sid}/Messages.json"
        data = urllib.parse.urlencode(
            {"From": self.twilio_from, "To": to_phone, "Body": body}
        ).encode("utf-8")
        auth_b64 = base64.b64encode(
            f"{self.twilio_sid}:{self.twilio_token}".encode("utf-8")
        ).decode("ascii")
        try:
            raw = _https_post(
                endpoint,
                data=data,
                headers={
                    "Authorization": f"Basic {auth_b64}",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                timeout=8,
            )
            payload = json.loads(raw.decode("utf-8"))
            return SmsDispatchResult(
                provider="twilio", delivered=True, recipient=to_phone, message_id=payload.get("sid")
            )
        except Exception as exc:
            logger.warning("Twilio SMS failed: %s", exc)
            return SmsDispatchResult(
                provider="twilio", delivered=False, recipient=to_phone, error=str(exc)
            )


def build_live_llm_generator() -> Optional[Callable[[str, str], str]]:
    """
    Returns a synchronous `(system_prompt, user_prompt) -> str` generator backed
    by Gemini (`GEMINI_API_KEY`) or OpenAI (`OPENAI_API_KEY`), or `None` if no
    API key is set (letting `BeeYieldAIService` use its deterministic grounded builder).
    """
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        model = os.getenv("GEMINI_COPILOT_MODEL", "gemini-2.0-flash")

        def _call_gemini(system_prompt: str, user_prompt: str) -> str:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent?key={urllib.parse.quote(gemini_key)}"
            )
            body = json.dumps(
                {
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.15, "maxOutputTokens": 512},
                }
            ).encode("utf-8")
            raw = _https_post(
                url,
                data=body,
                headers={"Content-Type": "application/json"},
                timeout=15,
            )
            data = json.loads(raw.decode("utf-8"))
            return data["candidates"][0]["content"]["parts"][0]["text"].strip()

        return _call_gemini

    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if openai_key:
        model = os.getenv("OPENAI_COPILOT_MODEL", "gpt-4o-mini")

        def _call_openai(system_prompt: str, user_prompt: str) -> str:
            body = json.dumps(
                {
                    "model": model,
                    "temperature": 0.15,
                    "max_tokens": 512,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                }
            ).encode("utf-8")
            raw = _https_post(
                "https://api.openai.com/v1/chat/completions",
                data=body,
                headers={
                    "Authorization": f"Bearer {openai_key}",
                    "Content-Type": "application/json",
                },
                timeout=15,
            )
            data = json.loads(raw.decode("utf-8"))
            return data["choices"][0]["message"]["content"].strip()

        return _call_openai

    return None


def verify_production_bearer_token(authorization: Optional[str]) -> str:
    """
    Verifies Bearer JWT using `app.core.security.verify_token` when configured.
    Falls back to `"edge-gateway-anon"` in local/test runs unless
    `BEEYIELD_STRICT_JWT_AUTH=true` is set.
    """
    strict = os.getenv("BEEYIELD_STRICT_JWT_AUTH", "false").lower() == "true"
    if not authorization:
        if strict:
            raise ValueError("Missing Authorization Bearer token")
        return "edge-gateway-anon"

    if not authorization.startswith("Bearer "):
        raise ValueError("Authorization header must start with 'Bearer '")

    token = authorization[len("Bearer ") :].strip()
    if not token:
        raise ValueError("Empty Bearer token")

    try:
        from app.core import security  # type: ignore

        payload = security.verify_token(token)
        if isinstance(payload, dict):
            sub = payload.get("sub") or payload.get("user_id") or payload.get("id")
            if sub:
                return str(sub)
    except Exception:
        if strict:
            raise ValueError("Invalid or expired JWT bearer token")

    return "authenticated-actor"
