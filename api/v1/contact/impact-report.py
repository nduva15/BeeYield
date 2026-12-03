import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler

from api._forms import (
    FormError,
    compact,
    handle_options,
    json_response,
    optional_string,
    read_json_body,
    require_email,
    supabase_write,
)

MAX_PDF_BASE64_LEN = 3_500_000  # ~2.5 MB decoded PDF cap


def _build_report_email_html(first_name: str | None, is_esg: bool) -> str:
    greeting = f"Hi {first_name}," if first_name else "Hello,"
    title = "BeeYield 2026 ESG Report" if is_esg else "BeeYield 2026 Impact Report"
    full_name = (
        "BeeYield 2026 Environmental, Social &amp; Governance (ESG) Report"
        if is_esg
        else "BeeYield 2026 Ecological Impact &amp; Precision Pollination Report"
    )
    cta_url = "https://www.beeyield.com/esg" if is_esg else "https://www.beeyield.com/impact"
    cta_label = "View Live ESG Page" if is_esg else "View Live Impact Page"
    return f"""
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 600px; margin: 0 auto; line-height: 1.6;">
      <div style="border-top: 4px solid #1B9157; padding: 24px 0 12px;">
        <h2 style="margin: 0 0 6px; color: #1B9157; font-size: 22px;">{title}</h2>
        <p style="margin: 0; color: #525252; font-size: 13px;">Your Partner in Pollination &amp; Traceable Honey</p>
      </div>
      <p>{greeting}</p>
      <p>Thank you for requesting the <strong>{full_name}</strong>. Your PDF copy is attached to this email.</p>
      <div style="background: #FAF9F5; border: 1px solid #E5E2DA; border-radius: 12px; padding: 16px 20px; margin: 20px 0;">
        <p style="margin: 0 0 8px; font-weight: 700; color: #171717;">2026 Highlights at a Glance</p>
        <ul style="margin: 0; padding-left: 18px; color: #525252; font-size: 14px;">
          <li><strong>184+ managed hives</strong> and <strong>23 live partner IoT devices</strong> (20 Apisense in-hive sensors, 1 in-land PLIP unit, 2 precision weight scales)</li>
          <li><strong>105+ acres pollinated</strong> across 7 commercial crops with <strong>9&ndash;18%</strong> observed yield lift</li>
          <li><strong>2,500+ indigenous trees planted</strong> toward our 45,000-tree Panda Miti goal in Kibwezi</li>
          <li><strong>50/50 Ethical Rule</strong>: at least half of every harvest stays in the hive for the bees</li>
        </ul>
      </div>
      <p style="font-size: 14px; color: #525252;">
        You&apos;ve also been added to the BeeYield newsletter for seasonal pollination updates, field research, and traceable honey releases. You can unsubscribe anytime.
      </p>
      <p style="margin-top: 24px;">
        <a href="{cta_url}" style="display: inline-block; background: #1B9157; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px; font-size: 14px;">{cta_label}</a>
      </p>
      <p style="margin-top: 28px; font-size: 13px; color: #737373;">
        Warm regards,<br />
        <strong>The BeeYield Team</strong> &bull; Kibwezi &amp; Nairobi, Kenya
      </p>
    </div>
    """


def _send_via_resend(
    to_email: str,
    first_name: str | None,
    pdf_base64: str | None,
    is_esg: bool = False,
) -> bool:
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    if not api_key or api_key == "REPLACE_WITH_YOUR_RESEND_KEY":
        return False

    from_email = os.getenv("EMAIL_FROM_ADDRESS", "info@beeyield.com").strip()
    from_name = os.getenv("EMAIL_FROM_NAME", "BeeYield").strip()
    subject = "Your BeeYield 2026 ESG Report" if is_esg else "Your BeeYield 2026 Impact Report"
    filename = "BeeYield-ESG-Report-2026.pdf" if is_esg else "BeeYield-Impact-Report-2026.pdf"

    body = {
        "from": f"{from_name} <{from_email}>",
        "to": [to_email],
        "subject": subject,
        "html": _build_report_email_html(first_name, is_esg),
    }
    if pdf_base64 and len(pdf_base64) <= MAX_PDF_BASE64_LEN:
        body["attachments"] = [
            {
                "filename": filename,
                "content": pdf_base64,
            }
        ]

    req = urllib.request.Request(  # noqa: S310
        "https://api.resend.com/emails",
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "BeeYield-ImpactReport/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:  # noqa: S310
            return 200 <= resp.status < 300
    except (urllib.error.HTTPError, urllib.error.URLError, Exception):
        return False


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        handle_options(self)

    def do_POST(self):
        try:
            data = read_json_body(self)
            email = require_email(data)
            first_name = optional_string(data, "first_name")
            pdf_base64 = optional_string(data, "pdf_base64")
            report_type = (optional_string(data, "report_type") or "impact").lower()
            is_esg = report_type == "esg"
            report_label = "2026 ESG Report" if is_esg else "2026 Impact Report"

            # 1. Automatically subscribe requester to the BeeYield newsletter
            newsletter_row = compact(
                {
                    "email": email,
                    "first_name": first_name,
                    "source": "esg_report" if is_esg else "impact_report",
                }
            )
            supabase_write(
                "newsletter_subscribers",
                newsletter_row,
                on_conflict="email",
                ignore_duplicates=True,
            )

            # 2. Email the report PDF via Resend if configured
            email_sent = _send_via_resend(email, first_name, pdf_base64, is_esg=is_esg)

            message = (
                f"Your {report_label} has been emailed to you, and you're now subscribed to our newsletter."
                if email_sent
                else f"You're subscribed to our newsletter! Your {report_label} PDF is downloading now."
            )

            json_response(
                self,
                HTTPStatus.OK,
                {
                    "status": "success",
                    "email_sent": email_sent,
                    "subscribed": True,
                    "message": message,
                    "saved_at": datetime.now(timezone.utc).isoformat(),
                },
            )
        except FormError as error:
            json_response(self, error.status_code, {"detail": error.detail})
        except Exception:
            json_response(
                self,
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"detail": "Could not process impact report request."},
            )
