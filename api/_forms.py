import asyncio
import json
import logging
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any, Callable, Dict, Optional, Tuple

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

try:
    from api._security_guards import (  # type: ignore
        allowed_cors_origins,
        check_rate_limit,
        strict_cors_headers,
    )
except ImportError:
    from _security_guards import (  # type: ignore
        allowed_cors_origins,
        check_rate_limit,
        strict_cors_headers,
    )

logger = logging.getLogger("beeyield.forms")


EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MAX_PDF_BASE64_LEN = 3_500_000  # ~2.5 MB decoded PDF cap


class FormError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def load_local_env():
    env_path = os.path.join(os.path.dirname(__file__), "..", ".env")
    if not os.path.exists(env_path):
        return

    with open(env_path, "r", encoding="utf-8") as env_file:
        for raw_line in env_file:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def get_supabase_config():
    load_local_env()
    url = os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL")
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("VITE_SUPABASE_ANON_KEY")
    )

    if not url or not key:
        raise FormError(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            "Database is not configured. Missing Supabase URL or key.",
        )

    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise FormError(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            "Database URL must use http or https.",
        )

    return url.rstrip("/"), key


def read_json_body(request):
    try:
        length = int(request.headers.get("content-length", "0") or "0")
    except ValueError:
        length = 0

    if length <= 0:
        return {}

    try:
        return json.loads(request.rfile.read(length).decode("utf-8"))
    except json.JSONDecodeError as error:
        raise FormError(
            HTTPStatus.BAD_REQUEST, "Invalid JSON request body."
        ) from error


def require_string(data, field):
    value = data.get(field)
    if not isinstance(value, str) or not value.strip():
        raise FormError(HTTPStatus.UNPROCESSABLE_ENTITY, f"{field} is required.")
    return value.strip()


def optional_string(data, field):
    value = data.get(field)
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return str(value)


def require_email(data):
    email = require_string(data, "email").lower()
    if not EMAIL_RE.match(email):
        raise FormError(HTTPStatus.UNPROCESSABLE_ENTITY, "A valid email is required.")
    return email


def number_or_none(data, field):
    value = data.get(field)
    if value in (None, ""):
        return None
    try:
        number = float(value)
        return int(number) if number.is_integer() else number
    except (TypeError, ValueError) as error:
        raise FormError(
            HTTPStatus.UNPROCESSABLE_ENTITY, f"{field} must be a number."
        ) from error


def int_or_none(data, field):
    value = data.get(field)
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError) as error:
        raise FormError(
            HTTPStatus.UNPROCESSABLE_ENTITY, f"{field} must be an integer."
        ) from error


def compact(payload):
    return {key: value for key, value in payload.items() if value is not None}


def supabase_write(table, payload, on_conflict=None, ignore_duplicates=False):
    base_url, key = get_supabase_config()
    query = {}
    if on_conflict:
        query["on_conflict"] = on_conflict

    endpoint = f"{base_url}/rest/v1/{table}"
    if query:
        endpoint = f"{endpoint}?{urllib.parse.urlencode(query)}"

    parsed = urllib.parse.urlparse(endpoint)
    if parsed.scheme not in ("https", "http"):
        raise FormError(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            "Invalid database endpoint scheme.",
        )

    prefer_parts = ["return=representation"]
    if on_conflict:
        mode = "ignore-duplicates" if ignore_duplicates else "merge-duplicates"
        prefer_parts.append(f"resolution={mode}")

    request = urllib.request.Request(  # noqa: S310
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": ",".join(prefer_parts),
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=15) as response:  # noqa: S310
            body = response.read().decode("utf-8")
            return json.loads(body) if body else []
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        logger.warning("Supabase write HTTP %s on %s: %s", error.code, table, detail[:300])
        raise FormError(
            HTTPStatus.INTERNAL_SERVER_ERROR,
            "Database insert failed.",
        ) from error
    except urllib.error.URLError as error:
        logger.warning("Supabase write network error on %s: %s", table, error.reason)
        raise FormError(
            HTTPStatus.SERVICE_UNAVAILABLE,
            "Database service temporarily unavailable.",
        ) from error


def newsletter_payload(data):
    email = require_email(data)
    return compact(
        {
            "email": email,
            "first_name": optional_string(data, "first_name"),
            "source": optional_string(data, "source") or "footer",
        }
    )


def contact_message_payload(data):
    return compact(
        {
            "full_name": require_string(data, "full_name"),
            "email": require_email(data),
            "subject": optional_string(data, "subject"),
            "message": require_string(data, "message"),
            "status": "new",
        }
    )


def contact_submission_payload(data):
    first_name = require_string(data, "first_name")
    last_name = require_string(data, "last_name")
    inquiry_type = require_string(data, "inquiry_type")
    topic = require_string(data, "topic")

    return compact(
        {
            "first_name": first_name,
            "last_name": last_name,
            "name": f"{first_name} {last_name}".strip(),
            "email": require_email(data),
            "phone": require_string(data, "phone"),
            "city": require_string(data, "city"),
            "state": require_string(data, "state"),
            "country": require_string(data, "country"),
            "inquiry_type": inquiry_type,
            "topic": topic,
            "subject": f"{inquiry_type.upper()}: {topic}",
            "message": optional_string(data, "message"),
            "company": optional_string(data, "company"),
            "farm_name": optional_string(data, "farm_name"),
            "apiary_name": optional_string(data, "apiary_name"),
            "crop_type": optional_string(data, "crop_type"),
            "acres": number_or_none(data, "acres"),
            "hive_count": int_or_none(data, "hive_count"),
            "experience_years": optional_string(data, "experience_years"),
            "form_specific_data": data.get("form_specific_data"),
            "status": "new",
        }
    )


def optional_email(data: Dict[str, Any], key: str = "email") -> Optional[str]:
    raw = optional_string(data, key)
    if not raw:
        return None
    if not EMAIL_RE.match(raw):
        raise FormError(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            f"{key} must be a valid email address.",
        )
    return raw.lower()


def _generate_quote_reference() -> str:
    now = datetime.now(timezone.utc)
    rand_hex = os.urandom(2).hex().upper()
    return f"BY-Q-{now.year}-{rand_hex}"


def pollination_payload(data):
    acres = number_or_none(data, "acres")
    if acres is None or acres <= 0:
        raise FormError(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "acres must be a positive number.",
        )
    quote_ref = optional_string(data, "quote_reference") or _generate_quote_reference()
    bloom_window = optional_string(data, "bloom_window")
    preferred_start = optional_string(data, "preferred_start_date") or bloom_window or "Flexible"
    farm_location = optional_string(data, "farm_location") or optional_string(data, "county")
    if not farm_location:
        raise FormError(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "farm_location is required.",
        )

    monitoring_tier = (optional_string(data, "monitoring_tier") or "standard").lower()
    if monitoring_tier not in ("standard", "iot_verified", "iot"):
        monitoring_tier = "standard"

    pool_raw = data.get("pool_neighbours")
    pool_neighbours = bool(pool_raw) if isinstance(pool_raw, bool) else str(pool_raw or "").strip().lower() in ("1", "true", "yes")

    return compact(
        {
            "full_name": require_string(data, "full_name"),
            "email": optional_email(data, "email"),
            "phone": require_string(data, "phone"),
            "farm_name": optional_string(data, "farm_name"),
            "farm_location": farm_location,
            "crop_type": require_string(data, "crop_type"),
            "acres": acres,
            "preferred_start_date": preferred_start,
            "additional_info": optional_string(data, "additional_info"),
            "quote_reference": quote_ref,
            "county": optional_string(data, "county"),
            "target_fpa": int_or_none(data, "target_fpa"),
            "hives_requested": optional_string(data, "hives_requested"),
            "monitoring_tier": monitoring_tier,
            "pool_neighbours": pool_neighbours,
            "bloom_window": bloom_window,
            "status": "pending",
        }
    )


_POLLINATION_EXTENDED_COLUMNS = (
    "quote_reference",
    "county",
    "target_fpa",
    "hives_requested",
    "monitoring_tier",
    "pool_neighbours",
    "bloom_window",
)


def _build_pollination_grower_confirmation_html(payload: Dict[str, Any]) -> str:
    ref_id = payload.get("quote_reference") or "BY-Q"
    name = payload.get("full_name") or "Grower"
    crop = payload.get("crop_type") or "your orchard"
    acres = payload.get("acres") or ""
    loc = payload.get("farm_location") or payload.get("county") or "Kenya"
    hives = payload.get("hives_requested") or "Custom FPA grading"
    fpa = payload.get("target_fpa")
    start_date = payload.get("preferred_start_date") or payload.get("bloom_window") or "Flexible"
    fpa_row = f"<li><strong>Target FPA:</strong> {fpa} frames/acre</li>" if fpa else ""
    return f"""
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 600px; margin: 0 auto; line-height: 1.6;">
      <div style="border-top: 4px solid #1B9157; padding: 24px 0 12px;">
        <h2 style="margin: 0 0 6px; color: #1B9157; font-size: 21px;">Your BeeYield Orchard Bloom Plan ({ref_id})</h2>
        <p style="margin: 0; color: #525252; font-size: 13px;">Kibwezi Precision Pollination &bull; Custom Written Quote Request</p>
      </div>
      <p>Hi {name},</p>
      <p>Thank you for requesting a precision pollination plan with BeeYield. Our Kibwezi agronomy team has received your orchard details and will follow up within 24 hours with your tailored written quote.</p>
      <div style="background: #FAF9F5; border: 1px solid #E5E2DA; border-radius: 12px; padding: 16px 20px; margin: 18px 0;">
        <p style="margin: 0 0 8px; font-weight: 700; color: #171717;">Plan Summary &mdash; Ref: {ref_id}</p>
        <ul style="margin: 0; padding-left: 18px; color: #404040; font-size: 14px;">
          <li><strong>Crop &amp; Scale:</strong> {crop} ({acres} acres)</li>
          <li><strong>Location:</strong> {loc}</li>
          <li><strong>Recommended Colonies:</strong> {hives}</li>
          {fpa_row}
          <li><strong>Bloom Window / Start:</strong> {start_date}</li>
        </ul>
      </div>
      <p style="font-size: 14px; color: #404040;">
        <strong>Pre-Delivery Spray Safety:</strong> Pause broad-spectrum insecticides 7&ndash;10 days before hive arrival and stage colonies at 10&ndash;20% open bloom. Every active deployment includes 12h &amp; 2h WhatsApp spray-guard alerts.
      </p>
      <p style="margin-top: 20px;">
        <a href="https://wa.me/254742004187" style="display: inline-block; background: #25D366; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px; font-size: 14px;">Fast-Track on WhatsApp (+254 742 004 187)</a>
      </p>
      <p style="margin-top: 24px; font-size: 12px; color: #737373;">
        BeeYield &bull; Kibwezi, Makueni County, Kenya &bull; +254 742 004 187 &bull; info@beeyield.com
      </p>
    </div>
    """


def impact_report_payload(data: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[str], Optional[str], bool]:
    email = require_email(data)
    first_name = optional_string(data, "first_name")
    pdf_base64 = optional_string(data, "pdf_base64")
    report_type = (optional_string(data, "report_type") or "impact").lower()
    is_esg = report_type == "esg"
    newsletter_row = compact(
        {
            "email": email,
            "first_name": first_name,
            "source": "esg_report" if is_esg else "impact_report",
        }
    )
    return newsletter_row, first_name, pdf_base64, is_esg


def career_application_payload(data: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    raw_full_name = optional_string(data, "full_name")
    if not raw_full_name:
        first = optional_string(data, "first_name") or ""
        last = optional_string(data, "last_name") or ""
        raw_full_name = f"{first} {last}".strip()
    if not raw_full_name:
        raise FormError(HTTPStatus.UNPROCESSABLE_ENTITY, "full_name is required.")

    email = require_email(data)
    phone = optional_string(data, "phone") or "N/A"
    job_id = optional_string(data, "job_id")
    job_title = optional_string(data, "job_title") or optional_string(data, "role") or "General Application"
    linkedin_url = optional_string(data, "linkedin_url") or optional_string(data, "linkedin")
    cover_letter = optional_string(data, "cover_letter") or optional_string(data, "message")
    resume_filename = optional_string(data, "resume_filename")
    resume_content_type = optional_string(data, "resume_content_type")
    resume_size_bytes = int_or_none(data, "resume_size_bytes")

    parts = raw_full_name.split()
    first_name = parts[0]
    last_name = " ".join(parts[1:]) if len(parts) > 1 else "Applicant"

    job_app_row = compact(
        {
            "job_id": job_id,
            "job_title": job_title,
            "full_name": raw_full_name,
            "email": email,
            "phone": phone,
            "linkedin_url": linkedin_url,
            "cover_letter": cover_letter,
            "resume_filename": resume_filename,
            "resume_content_type": resume_content_type,
            "resume_size_bytes": resume_size_bytes,
            "status": "new",
        }
    )

    fallback_message_parts = [f"Role: {job_title}"]
    if job_id:
        fallback_message_parts.append(f"Job ID: {job_id}")
    if linkedin_url:
        fallback_message_parts.append(f"LinkedIn: {linkedin_url}")
    if resume_filename:
        fallback_message_parts.append(f"Resume: {resume_filename}")
    if cover_letter:
        fallback_message_parts.append(cover_letter)

    fallback_contact_row = compact(
        {
            "first_name": first_name,
            "last_name": last_name,
            "name": raw_full_name,
            "email": email,
            "phone": phone,
            "city": "Nairobi",
            "state": "Nairobi",
            "country": "Kenya",
            "inquiry_type": "careers",
            "topic": f"Career Application — {job_title}",
            "subject": f"CAREERS: {job_title}",
            "message": "\n".join(fallback_message_parts),
            "form_specific_data": compact(
                {
                    "source": "careers_page",
                    "job_id": job_id,
                    "job_title": job_title,
                    "linkedin_url": linkedin_url,
                    "resume_filename": resume_filename,
                    "resume_content_type": resume_content_type,
                    "resume_size_bytes": resume_size_bytes,
                }
            ),
            "status": "new",
        }
    )

    return job_app_row, fallback_contact_row


def _build_report_email_html(first_name: Optional[str], is_esg: bool) -> str:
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
          <li><strong>140+ active managed hives</strong> (184 total Kibwezi stands) and <strong>21 live IoT units</strong> (20 Apisense VitalSensors + 1 BeeYield PLIP cellular station paired with 2 Intelligent Hives load-cell scales)</li>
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


def _send_resend_email(
    to_email: str,
    subject: str,
    html: str,
    attachments: Optional[list] = None,
) -> bool:
    load_local_env()
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    if not api_key or api_key == "REPLACE_WITH_YOUR_RESEND_KEY":
        return False

    from_email = os.getenv("EMAIL_FROM_ADDRESS", "info@beeyield.com").strip()
    from_name = os.getenv("EMAIL_FROM_NAME", "BeeYield").strip()

    body: Dict[str, Any] = {
        "from": f"{from_name} <{from_email}>",
        "to": [to_email],
        "subject": subject,
        "html": html,
    }
    if attachments:
        body["attachments"] = attachments

    req = urllib.request.Request(  # noqa: S310
        "https://api.resend.com/emails",
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "BeeYield-Forms/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:  # noqa: S310
            return 200 <= resp.status < 300
    except (urllib.error.HTTPError, urllib.error.URLError, Exception) as exc:
        logger.warning("Resend email delivery skipped/failed: %s", exc)
        return False


def _send_impact_report_via_resend(
    to_email: str,
    first_name: Optional[str],
    pdf_base64: Optional[str],
    is_esg: bool = False,
) -> bool:
    subject = "Your BeeYield 2026 ESG Report" if is_esg else "Your BeeYield 2026 Impact Report"
    filename = "BeeYield-ESG-Report-2026.pdf" if is_esg else "BeeYield-Impact-Report-2026.pdf"
    attachments = None
    if pdf_base64 and len(pdf_base64) <= MAX_PDF_BASE64_LEN:
        attachments = [{"filename": filename, "content": pdf_base64}]
    return _send_resend_email(
        to_email=to_email,
        subject=subject,
        html=_build_report_email_html(first_name, is_esg),
        attachments=attachments,
    )


def _notify_team_via_resend(subject: str, summary_lines: list[str]) -> bool:
    notify_to = os.getenv("FORM_NOTIFICATION_EMAIL", "info@beeyield.com").strip()
    safe_lines = "".join(
        f"<p style='margin:4px 0;font-size:14px;color:#262626;'>{line}</p>"
        for line in summary_lines
    )
    html = (
        "<div style='font-family:Inter,sans-serif;max-width:600px;margin:0 auto;'>"
        f"<h3 style='color:#1B9157;margin-bottom:12px;'>{subject}</h3>"
        f"{safe_lines}"
        "</div>"
    )
    return _send_resend_email(to_email=notify_to, subject=subject, html=html)


def _resolve_cors_origin(handler):
    headers = getattr(handler, "headers", None)
    origin = ""
    if headers is not None:
        origin = (headers.get("origin") or headers.get("Origin") or "").strip().rstrip("/")
    return origin if origin in allowed_cors_origins() else "https://www.beeyield.com"


def json_response(handler, status_code, payload):
    encoded = json.dumps(payload).encode("utf-8")
    handler.send_response(status_code)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Access-Control-Allow-Origin", _resolve_cors_origin(handler))
    handler.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
    handler.send_header("Access-Control-Allow-Credentials", "true")
    handler.send_header("Vary", "Origin")
    handler.send_header("Content-Length", str(len(encoded)))
    handler.end_headers()
    handler.wfile.write(encoded)


def handle_options(handler):
    json_response(handler, HTTPStatus.NO_CONTENT, {})


def handle_form(
    handler,
    build_payload,
    table,
    success_message,
    on_conflict=None,
    ignore_duplicates=False,
):
    try:
        data = read_json_body(handler)
        payload = build_payload(data)
        rows = supabase_write(
            table,
            payload,
            on_conflict=on_conflict,
            ignore_duplicates=ignore_duplicates,
        )
        message = success_message
        if on_conflict and isinstance(rows, list) and not rows:
            message = (
                "You're already subscribed! Check your inbox for our latest updates."
            )

        json_response(
            handler,
            HTTPStatus.OK,
            {
                "status": "success",
                "message": message,
                "saved_at": datetime.now(timezone.utc).isoformat(),
            },
        )
    except FormError as error:
        json_response(handler, error.status_code, {"detail": error.detail})
    except Exception:
        json_response(
            handler,
            HTTPStatus.INTERNAL_SERVER_ERROR,
            {"detail": "Submission failed due to an internal error."},
        )


def _get_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return (request.client.host if request.client else "") or "unknown"


async def _parse_json_request(request: Request) -> Dict[str, Any]:
    try:
        data = await request.json()
    except Exception as exc:
        raise FormError(HTTPStatus.BAD_REQUEST, "Invalid JSON request body.") from exc
    if not isinstance(data, dict):
        raise FormError(HTTPStatus.BAD_REQUEST, "Request body must be a JSON object.")
    return data


async def _parse_career_request(request: Request) -> Dict[str, Any]:
    content_type = (request.headers.get("content-type") or "").lower()
    if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
        try:
            form = await request.form()
        except Exception as exc:
            raise FormError(HTTPStatus.BAD_REQUEST, "Invalid multipart form body.") from exc

        data: Dict[str, Any] = {}
        for key, value in form.multi_items():
            if hasattr(value, "filename") and hasattr(value, "read"):
                raw_bytes = await value.read()
                if len(raw_bytes) > 5 * 1024 * 1024:
                    raise FormError(
                        HTTPStatus.UNPROCESSABLE_ENTITY,
                        "Resume file must be 5 MB or smaller.",
                    )
                data["resume_filename"] = getattr(value, "filename", None) or "resume.pdf"
                data["resume_content_type"] = getattr(value, "content_type", None) or "application/pdf"
                data["resume_size_bytes"] = len(raw_bytes)
            else:
                data[key] = str(value)
        return data

    return await _parse_json_request(request)


async def _handle_fastapi_form(
    request: Request,
    bucket: str,
    build_payload: Callable[[Dict[str, Any]], Dict[str, Any]],
    table: str,
    success_message: str,
    *,
    on_conflict: Optional[str] = None,
    ignore_duplicates: bool = False,
    notify_subject: Optional[str] = None,
) -> JSONResponse:
    cors = strict_cors_headers(request)
    ip = _get_client_ip(request)
    if not check_rate_limit(f"form:{bucket}:{ip}", max_requests=30, window_seconds=60):
        return JSONResponse(
            status_code=int(HTTPStatus.TOO_MANY_REQUESTS),
            content={"detail": "Too many submissions. Please wait a moment and try again."},
            headers=cors,
        )

    try:
        data = await _parse_json_request(request)
        payload = build_payload(data)
        try:
            rows = await asyncio.to_thread(
                supabase_write,
                table,
                payload,
                on_conflict,
                ignore_duplicates,
            )
        except FormError as write_err:
            # Backward-compatible retry if pollination_requests extended columns are not yet migrated
            if table == "pollination_requests" and any(k in payload for k in _POLLINATION_EXTENDED_COLUMNS):
                meta_bits = [
                    f"{k}={payload[k]}"
                    for k in _POLLINATION_EXTENDED_COLUMNS
                    if payload.get(k) not in (None, "", False)
                ]
                fallback_payload = {k: v for k, v in payload.items() if k not in _POLLINATION_EXTENDED_COLUMNS}
                if not fallback_payload.get("email"):
                    phone_digits = "".join(ch for ch in str(fallback_payload.get("phone") or "") if ch.isdigit()) or "grower"
                    fallback_payload["email"] = f"phone-{phone_digits}@lead.beeyield.com"
                if not fallback_payload.get("farm_name"):
                    fallback_payload["farm_name"] = f"{fallback_payload.get('full_name', 'Grower')} Farm"
                existing_info = fallback_payload.get("additional_info") or ""
                if meta_bits:
                    meta_line = "[Plan Meta] " + " | ".join(meta_bits)
                    fallback_payload["additional_info"] = f"{existing_info}\n{meta_line}".strip()
                rows = await asyncio.to_thread(
                    supabase_write,
                    table,
                    fallback_payload,
                    on_conflict,
                    ignore_duplicates,
                )
            else:
                raise write_err

        message = success_message
        if on_conflict and isinstance(rows, list) and not rows:
            message = "You're already subscribed! Check your inbox for our latest updates."

        if notify_subject:
            summary_keys = (
                "quote_reference",
                "name",
                "full_name",
                "email",
                "phone",
                "inquiry_type",
                "topic",
                "subject",
                "farm_name",
                "farm_location",
                "county",
                "crop_type",
                "acres",
                "target_fpa",
                "hives_requested",
                "preferred_start_date",
                "bloom_window",
                "monitoring_tier",
                "pool_neighbours",
                "additional_info",
                "message",
            )
            summary = [
                f"<strong>{k}:</strong> {v}"
                for k, v in payload.items()
                if k in summary_keys and v is not None and v != ""
            ]
            await asyncio.to_thread(_notify_team_via_resend, notify_subject, summary)

        if table == "pollination_requests" and payload.get("email"):
            ref_id = payload.get("quote_reference") or "BY-Q"
            await asyncio.to_thread(
                _send_resend_email,
                str(payload["email"]),
                f"Your BeeYield Orchard Bloom Plan ({ref_id})",
                _build_pollination_grower_confirmation_html(payload),
            )

        resp_body: Dict[str, Any] = {
            "status": "success",
            "message": message,
            "saved_at": datetime.now(timezone.utc).isoformat(),
        }
        if payload.get("quote_reference"):
            resp_body["reference_id"] = payload["quote_reference"]

        return JSONResponse(
            status_code=int(HTTPStatus.OK),
            content=resp_body,
            headers=cors,
        )
    except FormError as error:
        return JSONResponse(
            status_code=int(error.status_code),
            content={"detail": error.detail},
            headers=cors,
        )
    except Exception as exc:
        logger.exception("Form handler error (%s): %s", bucket, exc)
        return JSONResponse(
            status_code=int(HTTPStatus.INTERNAL_SERVER_ERROR),
            content={"detail": "Submission failed due to an internal error."},
            headers=cors,
        )


def register_form_routes(app: FastAPI) -> None:
    """Register Vercel-native public form endpoints directly on the FastAPI app."""

    @app.options("/api/v1/contact/submit")
    @app.options("/api/v1/contact/submit/")
    @app.options("/api/v1/contact/message")
    @app.options("/api/v1/contact/message/")
    @app.options("/api/v1/contact/pollination")
    @app.options("/api/v1/contact/pollination/")
    @app.options("/api/v1/contact/newsletter")
    @app.options("/api/v1/contact/newsletter/")
    @app.options("/api/v1/contact/impact-report")
    @app.options("/api/v1/contact/impact-report/")
    @app.options("/api/v1/careers/apply")
    @app.options("/api/v1/careers/apply/")
    @app.options("/api/v1/jobs/apply")
    @app.options("/api/v1/jobs/apply/")
    async def forms_options(request: Request) -> Response:
        return Response(status_code=204, headers=strict_cors_headers(request))

    @app.post("/api/v1/contact/submit")
    @app.post("/api/v1/contact/submit/")
    async def submit_contact_endpoint(request: Request) -> JSONResponse:
        return await _handle_fastapi_form(
            request,
            "contact_submit",
            contact_submission_payload,
            "contact_submissions",
            "Thank you for contacting us! We've received your inquiry and will get back to you shortly.",
            notify_subject="New BeeYield Website Inquiry",
        )

    @app.post("/api/v1/contact/message")
    @app.post("/api/v1/contact/message/")
    async def submit_contact_message_endpoint(request: Request) -> JSONResponse:
        return await _handle_fastapi_form(
            request,
            "contact_message",
            contact_message_payload,
            "contact_messages",
            "Message sent! We will get back to you shortly.",
            notify_subject="New BeeYield Quick Contact Message",
        )

    @app.post("/api/v1/contact/pollination")
    @app.post("/api/v1/contact/pollination/")
    async def submit_pollination_endpoint(request: Request) -> JSONResponse:
        return await _handle_fastapi_form(
            request,
            "contact_pollination",
            pollination_payload,
            "pollination_requests",
            "Thank you for your interest in our pollination services! We've received your request and will contact you shortly to discuss your needs.",
            notify_subject="New BeeYield Pollination Service Request",
        )

    @app.post("/api/v1/contact/newsletter")
    @app.post("/api/v1/contact/newsletter/")
    async def submit_newsletter_endpoint(request: Request) -> JSONResponse:
        return await _handle_fastapi_form(
            request,
            "contact_newsletter",
            newsletter_payload,
            "newsletter_subscribers",
            "Welcome to BeeYield! You're now subscribed to our newsletter.",
            on_conflict="email",
            ignore_duplicates=True,
        )

    @app.post("/api/v1/contact/impact-report")
    @app.post("/api/v1/contact/impact-report/")
    async def submit_impact_report_endpoint(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"form:impact_report:{ip}", max_requests=30, window_seconds=60):
            return JSONResponse(
                status_code=int(HTTPStatus.TOO_MANY_REQUESTS),
                content={"detail": "Too many requests. Please wait a moment and try again."},
                headers=cors,
            )

        try:
            data = await _parse_json_request(request)
            newsletter_row, first_name, pdf_base64, is_esg = impact_report_payload(data)
            report_label = "2026 ESG Report" if is_esg else "2026 Impact Report"

            await asyncio.to_thread(
                supabase_write,
                "newsletter_subscribers",
                newsletter_row,
                "email",
                True,
            )

            email_sent = await asyncio.to_thread(
                _send_impact_report_via_resend,
                newsletter_row["email"],
                first_name,
                pdf_base64,
                is_esg,
            )

            message = (
                f"Your {report_label} has been emailed to you, and you're now subscribed to our newsletter."
                if email_sent
                else f"You're subscribed to our newsletter! Your {report_label} PDF is downloading now."
            )

            return JSONResponse(
                status_code=int(HTTPStatus.OK),
                content={
                    "status": "success",
                    "email_sent": email_sent,
                    "subscribed": True,
                    "message": message,
                    "saved_at": datetime.now(timezone.utc).isoformat(),
                },
                headers=cors,
            )
        except FormError as error:
            return JSONResponse(
                status_code=int(error.status_code),
                content={"detail": error.detail},
                headers=cors,
            )
        except Exception as exc:
            logger.exception("Impact report request failed: %s", exc)
            return JSONResponse(
                status_code=int(HTTPStatus.INTERNAL_SERVER_ERROR),
                content={"detail": "Could not process impact report request."},
                headers=cors,
            )

    @app.post("/api/v1/careers/apply")
    @app.post("/api/v1/careers/apply/")
    @app.post("/api/v1/jobs/apply")
    @app.post("/api/v1/jobs/apply/")
    async def submit_career_application_endpoint(request: Request) -> JSONResponse:
        cors = strict_cors_headers(request)
        ip = _get_client_ip(request)
        if not check_rate_limit(f"form:careers_apply:{ip}", max_requests=20, window_seconds=60):
            return JSONResponse(
                status_code=int(HTTPStatus.TOO_MANY_REQUESTS),
                content={"detail": "Too many applications submitted. Please wait a moment and try again."},
                headers=cors,
            )

        try:
            data = await _parse_career_request(request)
            job_app_row, fallback_contact_row = career_application_payload(data)

            persisted_table = "job_applications"
            try:
                await asyncio.to_thread(supabase_write, "job_applications", job_app_row)
            except FormError:
                persisted_table = "contact_submissions"
                await asyncio.to_thread(supabase_write, "contact_submissions", fallback_contact_row)

            await asyncio.to_thread(
                _notify_team_via_resend,
                f"New Career Application: {job_app_row.get('job_title', 'General Application')}",
                [
                    f"<strong>Applicant:</strong> {job_app_row['full_name']}",
                    f"<strong>Email:</strong> {job_app_row['email']}",
                    f"<strong>Phone:</strong> {job_app_row.get('phone', 'N/A')}",
                    f"<strong>Role:</strong> {job_app_row.get('job_title', 'General Application')}",
                    f"<strong>Resume:</strong> {job_app_row.get('resume_filename', 'Not attached')}",
                ],
            )

            return JSONResponse(
                status_code=int(HTTPStatus.OK),
                content={
                    "status": "success",
                    "table": persisted_table,
                    "message": "Application received! We will review your details and contact you shortly.",
                    "saved_at": datetime.now(timezone.utc).isoformat(),
                },
                headers=cors,
            )
        except FormError as error:
            return JSONResponse(
                status_code=int(error.status_code),
                content={"detail": error.detail},
                headers=cors,
            )
        except Exception as exc:
            logger.exception("Career application failed: %s", exc)
            return JSONResponse(
                status_code=int(HTTPStatus.INTERNAL_SERVER_ERROR),
                content={"detail": "Could not submit career application."},
                headers=cors,
            )
