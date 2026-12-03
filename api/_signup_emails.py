"""
Signup confirmation & admin notification email dispatcher.

Sends:
1. A confirmation / welcome email to the newly registered user.
2. An internal signup alert email to BeeYield (info@beeyield.com + ADMIN_EMAIL / SIGNUP_NOTIFY_EMAILS).

Supports Resend REST API (via RESEND_API_KEY) with automatic SMTP fallback
(SMTP_SERVER / SMTP_PORT / SMTP_USER / SMTP_PASSWORD). Never raises on missing
credentials so user signup is never blocked.
"""

from __future__ import annotations

import html
import json
import logging
import os
import re
import smtplib
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("beeyield.signup_emails")

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _is_valid_email(value: Optional[str]) -> bool:
    return bool(value and isinstance(value, str) and EMAIL_RE.match(value.strip()))


def _get_from_header() -> Tuple[str, str]:
    from_addr = (
        os.environ.get("EMAIL_FROM_ADDRESS")
        or os.environ.get("FROM_EMAIL")
        or "noreply@beeyield.com"
    ).strip()
    from_name = (os.environ.get("EMAIL_FROM_NAME") or "BeeYield").strip()
    return from_addr, f"{from_name} <{from_addr}>"


def _get_admin_recipients() -> List[str]:
    raw = os.environ.get("SIGNUP_NOTIFY_EMAILS") or ""
    candidates: List[str] = []
    if raw.strip():
        candidates.extend(p.strip() for p in raw.split(","))
    else:
        candidates.append("info@beeyield.com")
        admin_email = (os.environ.get("ADMIN_EMAIL") or "timothynduva349@gmail.com").strip()
        if admin_email:
            candidates.append(admin_email)

    deduped: List[str] = []
    for addr in candidates:
        lower = addr.lower()
        if _is_valid_email(lower) and lower not in deduped:
            deduped.append(lower)
    return deduped


def _send_via_resend(to_emails: List[str], subject: str, html_body: str, text_body: str) -> bool:
    api_key = (os.environ.get("RESEND_API_KEY") or "").strip()
    if not api_key or api_key.upper().startswith("REPLACE"):
        return False

    _, from_header = _get_from_header()
    payload = json.dumps(
        {
            "from": from_header,
            "to": to_emails,
            "subject": subject,
            "html": html_body,
            "text": text_body,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "BeeYield/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            if 200 <= resp.status < 300:
                return True
            logger.warning("Resend HTTP %s for %s", resp.status, to_emails)
            return False
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")[:240]
        logger.warning("Resend HTTPError %s for %s: %s", exc.code, to_emails, err_body)
        return False
    except Exception as exc:
        logger.warning("Resend request failed for %s: %s", to_emails, exc)
        return False


def _send_via_smtp(to_emails: List[str], subject: str, html_body: str, text_body: str) -> bool:
    smtp_server = (os.environ.get("SMTP_SERVER") or "").strip()
    smtp_user = (os.environ.get("SMTP_USER") or "").strip()
    smtp_password = (os.environ.get("SMTP_PASSWORD") or "").strip()
    if not (smtp_server and smtp_user and smtp_password):
        return False

    smtp_port = int(os.environ.get("SMTP_PORT") or "587")
    from_addr, from_header = _get_from_header()

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = from_header
    msg["To"] = ", ".join(to_emails)
    msg.attach(MIMEText(text_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        with smtplib.SMTP(smtp_server, smtp_port, timeout=12) as server:
            server.starttls()
            server.login(smtp_user, smtp_password)
            server.sendmail(from_addr, to_emails, msg.as_string())
        return True
    except Exception as exc:
        logger.warning("SMTP send failed for %s: %s", to_emails, exc)
        return False


def _dispatch_email(to_emails: List[str], subject: str, html_body: str, text_body: str) -> Tuple[bool, str]:
    if not to_emails:
        return False, "none"
    if _send_via_resend(to_emails, subject, html_body, text_body):
        return True, "resend"
    if _send_via_smtp(to_emails, subject, html_body, text_body):
        return True, "smtp"
    return False, "unconfigured"


def send_signup_emails(payload: Dict[str, Any]) -> Dict[str, Any]:
    raw_email = str(payload.get("email") or "").strip().lower()
    if not _is_valid_email(raw_email):
        return {
            "ok": False,
            "error": "Valid email is required",
            "user_email_sent": False,
            "admin_email_sent": False,
            "provider": "none",
        }

    full_name = str(payload.get("full_name") or payload.get("fullName") or "").strip() or raw_email.split("@")[0]
    phone = str(payload.get("phone") or "").strip() or "Not provided"
    country = str(payload.get("country") or "").strip() or "Not provided"
    source = str(payload.get("source") or "beeyield").strip()
    email_confirmed = bool(payload.get("email_confirmed") or payload.get("emailConfirmed"))
    timestamp_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    safe_name = html.escape(full_name)
    safe_email = html.escape(raw_email)
    safe_phone = html.escape(phone)
    safe_country = html.escape(country)
    safe_source = html.escape(source)

    # 1. User confirmation / welcome email
    if email_confirmed:
        user_subject = "Welcome to BeeYield — Your Account is Ready"
        status_note_html = (
            "<p>Your BeeYield account is active and ready to use. You can access your dashboard, "
            "Ceba AI apicultural assistant, and traceable honey tools right away.</p>"
        )
        status_note_text = (
            "Your BeeYield account is active and ready to use. "
            "Sign in at https://www.beeyield.com/beeyield-dashboard"
        )
    else:
        user_subject = "Welcome to BeeYield — Please Confirm Your Email"
        status_note_html = (
            "<p>Thank you for creating your BeeYield account! Please click the <strong>verification link</strong> "
            "in the separate confirmation email from BeeYield Auth to activate your account.</p>"
        )
        status_note_text = (
            "Thank you for creating your BeeYield account! Please click the verification link "
            "in the confirmation email to activate your account."
        )

    user_html = f"""
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #18231c; background: #fcfaf5; border-radius: 12px; overflow: hidden; border: 1px solid #e5e7eb;">
      <div style="background: #1B9157; color: #ffffff; padding: 24px 28px;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 800;">Welcome to BeeYield</h1>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">Your Partner in Pollination &amp; Traceable Honey</p>
      </div>
      <div style="padding: 28px; background: #ffffff; line-height: 1.6; font-size: 15px;">
        <p style="margin-top: 0;">Hi <strong>{safe_name}</strong>,</p>
        {status_note_html}
        <p style="margin: 24px 0;">
          <a href="https://www.beeyield.com/beeyield-dashboard" style="display: inline-block; background: #1B9157; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 700;">
            Open BeeYield Dashboard
          </a>
        </p>
        <p style="font-size: 13px; color: #4b5563;">
          Need help? Reply or contact us at <a href="mailto:info@beeyield.com" style="color: #1B9157;">info@beeyield.com</a> or <a href="tel:+254742004187" style="color: #1B9157;">+254 742 004 187</a>.
        </p>
      </div>
    </div>
    """
    user_text = (
        f"Hi {full_name},\n\n"
        f"{status_note_text}\n\n"
        "Dashboard: https://www.beeyield.com/beeyield-dashboard\n"
        "Support: info@beeyield.com | +254 742 004 187\n"
    )

    user_sent, user_provider = _dispatch_email([raw_email], user_subject, user_html, user_text)

    # 2. Internal BeeYield team notification email
    admin_recipients = _get_admin_recipients()
    admin_subject = f"New BeeYield Signup: {full_name} ({raw_email})"
    admin_html = f"""
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #18231c; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: #18231c; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">New User Registration on BeeYield</h2>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 8px 0; color: #6b7280; width: 140px;">Full Name</td><td style="padding: 8px 0; font-weight: 600;">{safe_name}</td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Email</td><td style="padding: 8px 0;"><a href="mailto:{safe_email}" style="color: #1B9157;">{safe_email}</a></td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Phone</td><td style="padding: 8px 0;">{safe_phone}</td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Country</td><td style="padding: 8px 0;">{safe_country}</td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Signup Source</td><td style="padding: 8px 0;">{safe_source}</td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Email Confirmed</td><td style="padding: 8px 0;">{"Yes" if email_confirmed else "Pending Verification"}</td></tr>
          <tr><td style="padding: 8px 0; color: #6b7280;">Signed Up At</td><td style="padding: 8px 0;">{timestamp_utc}</td></tr>
        </table>
      </div>
    </div>
    """
    admin_text = (
        "New User Registration on BeeYield\n"
        f"Name: {full_name}\n"
        f"Email: {raw_email}\n"
        f"Phone: {phone}\n"
        f"Country: {country}\n"
        f"Source: {source}\n"
        f"Email Confirmed: {'Yes' if email_confirmed else 'Pending Verification'}\n"
        f"Timestamp: {timestamp_utc}\n"
    )

    admin_sent, admin_provider = _dispatch_email(admin_recipients, admin_subject, admin_html, admin_text)

    provider = user_provider if user_sent else (admin_provider if admin_sent else "unconfigured")
    return {
        "ok": True,
        "user_email_sent": user_sent,
        "admin_email_sent": admin_sent,
        "admin_recipients": admin_recipients,
        "provider": provider,
    }
