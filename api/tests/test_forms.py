"""
Unit & Integration Tests for BeeYield Unified Public Forms Backend (`api/_forms.py` & `api/index.py`).

Covers all 6 public form endpoints:
  1. POST /api/v1/contact/submit
  2. POST /api/v1/contact/message
  3. POST /api/v1/contact/pollination
  4. POST /api/v1/contact/newsletter
  5. POST /api/v1/contact/impact-report
  6. POST /api/v1/careers/apply (JSON + multipart/form-data + contact_submissions fallback)

Runs completely offline with mocked `supabase_write` and no live network calls.
"""

from __future__ import annotations

import sys
from http import HTTPStatus
from pathlib import Path
from typing import Any, Dict, List

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

import api._forms as forms_mod  # noqa: E402
import api._security_guards as security_guards  # noqa: E402
from api.index import app  # noqa: E402

ALLOWED_ORIGIN = "https://www.beeyield.com"
UNTRUSTED_ORIGIN = "https://evil.example.com"


@pytest.fixture(autouse=True)
def _clean_rate_limits_and_resend(monkeypatch: pytest.MonkeyPatch) -> None:
    security_guards._RATE_LIMIT_BUCKETS.clear()
    monkeypatch.delenv("RESEND_API_KEY", raising=False)


@pytest.fixture
def mock_supabase(monkeypatch: pytest.MonkeyPatch) -> List[Dict[str, Any]]:
    calls: List[Dict[str, Any]] = []

    def _fake_write(
        table: str,
        payload: Dict[str, Any],
        on_conflict: str | None = None,
        ignore_duplicates: bool = False,
    ) -> List[Dict[str, Any]]:
        calls.append(
            {
                "table": table,
                "payload": payload,
                "on_conflict": on_conflict,
                "ignore_duplicates": ignore_duplicates,
            }
        )
        return [{"id": "mock-row-1", **payload}]

    monkeypatch.setattr(forms_mod, "supabase_write", _fake_write)
    return calls


client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. POST /api/v1/contact/submit
# ---------------------------------------------------------------------------


def test_contact_submit_valid_and_cors(mock_supabase: List[Dict[str, Any]]) -> None:
    payload = {
        "first_name": "Amina",
        "last_name": "Mwangi",
        "email": "Amina@FarmKenya.co.ke",
        "phone": "+254 712 345 678",
        "city": "Nairobi",
        "state": "Nairobi",
        "country": "Kenya",
        "inquiry_type": "grower",
        "topic": "Pollination Services",
        "farm_name": "Kibwezi Orchard",
        "crop_type": "Mango",
        "acres": 25,
    }
    resp = client.post(
        "/api/v1/contact/submit",
        json=payload,
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert "saved_at" in body
    assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert resp.headers.get("access-control-allow-credentials") == "true"

    assert len(mock_supabase) == 1
    assert mock_supabase[0]["table"] == "contact_submissions"
    assert mock_supabase[0]["payload"]["email"] == "amina@farmkenya.co.ke"
    assert mock_supabase[0]["payload"]["name"] == "Amina Mwangi"
    assert mock_supabase[0]["payload"]["subject"] == "GROWER: Pollination Services"


def test_contact_submit_invalid_email_and_missing_fields(mock_supabase: List[Dict[str, Any]]) -> None:
    # Invalid email -> 422
    resp_bad_email = client.post(
        "/api/v1/contact/submit/",
        json={
            "first_name": "Amina",
            "last_name": "Mwangi",
            "email": "not-an-email",
            "phone": "+254700000000",
            "city": "Nairobi",
            "state": "Nairobi",
            "country": "Kenya",
            "inquiry_type": "general",
            "topic": "General Question",
        },
        headers={"Origin": UNTRUSTED_ORIGIN},
    )
    assert resp_bad_email.status_code == 422
    assert resp_bad_email.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN

    # Missing required fields -> 422
    resp_missing = client.post("/api/v1/contact/submit", json={"email": "a@b.com"})
    assert resp_missing.status_code == 422
    assert len(mock_supabase) == 0


# ---------------------------------------------------------------------------
# 2. POST /api/v1/contact/message
# ---------------------------------------------------------------------------


def test_contact_message_valid_invalid_and_missing(mock_supabase: List[Dict[str, Any]]) -> None:
    resp = client.post(
        "/api/v1/contact/message",
        json={
            "full_name": "Timothy Nduva",
            "email": "timothy@beeyield.com",
            "subject": "Hive inquiry",
            "message": "Interested in deploying 20 hives for mango season.",
        },
        headers={"Origin": "http://localhost:5173"},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert mock_supabase[0]["table"] == "contact_messages"

    resp_bad_email = client.post(
        "/api/v1/contact/message",
        json={"full_name": "Test", "email": "bad@", "message": "Hi"},
    )
    assert resp_bad_email.status_code == 422

    resp_missing = client.post(
        "/api/v1/contact/message",
        json={"full_name": "Test", "email": "test@example.com"},
    )
    assert resp_missing.status_code == 422


# ---------------------------------------------------------------------------
# 3. POST /api/v1/contact/pollination
# ---------------------------------------------------------------------------


def test_pollination_request_valid_invalid_and_missing(mock_supabase: List[Dict[str, Any]]) -> None:
    resp = client.post(
        "/api/v1/contact/pollination",
        json={
            "full_name": "Grace Mutua",
            "email": "grace@makuenifarms.ke",
            "phone": "+254 722 000 111",
            "farm_name": "Makueni Sunrise Orchard",
            "farm_location": "Kibwezi, Makueni County",
            "crop_type": "mango",
            "acres": 40,
            "preferred_start_date": "2026-08-15",
            "additional_info": "Need 2 hives per acre.",
        },
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"
    assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert mock_supabase[0]["table"] == "pollination_requests"
    assert mock_supabase[0]["payload"]["acres"] == 40

    # Invalid email -> 422
    resp_bad_email = client.post(
        "/api/v1/contact/pollination",
        json={
            "full_name": "Grace Mutua",
            "email": "invalid-email",
            "phone": "+254700000000",
            "farm_name": "Farm",
            "farm_location": "Kibwezi",
            "crop_type": "mango",
            "acres": 10,
            "preferred_start_date": "2026-08-15",
        },
    )
    assert resp_bad_email.status_code == 422

    # Missing required fields (crop_type, acres) -> 422
    resp_missing = client.post(
        "/api/v1/contact/pollination",
        json={"full_name": "Grace", "email": "grace@example.com"},
    )
    assert resp_missing.status_code == 422


def test_pollination_request_phone_only_and_estimator_metadata(
    monkeypatch: pytest.MonkeyPatch, mock_supabase: List[Dict[str, Any]]
) -> None:
    emailed_calls: List[Dict[str, Any]] = []

    def _fake_notify(subject: str, summary_lines: List[str]) -> bool:
        emailed_calls.append({"type": "team", "subject": subject, "lines": summary_lines})
        return True

    def _fake_send(to_email: str, subject: str, html: str, attachments=None) -> bool:
        emailed_calls.append({"type": "grower", "to": to_email, "subject": subject, "html": html})
        return True

    monkeypatch.setattr(forms_mod, "_notify_team_via_resend", _fake_notify)
    monkeypatch.setattr(forms_mod, "_send_resend_email", _fake_send)

    # Phone-only Kenyan grower (no email, no farm_name, flexible bloom window)
    resp = client.post(
        "/api/v1/contact/pollination",
        json={
            "full_name": "Clement Mutuku",
            "phone": "+254 712 345 678",
            "farm_location": "Kibarani, Makueni County",
            "county": "Makueni",
            "crop_type": "mango",
            "acres": 25,
            "bloom_window": "Within 2-3 Weeks (Urgent)",
            "target_fpa": 24,
            "hives_requested": "50-100 strong graded hives",
            "monitoring_tier": "iot_verified",
            "pool_neighbours": False,
            "additional_info": "Apple & Ngowe blocks",
        },
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert body.get("reference_id", "").startswith("BY-Q-")

    saved = mock_supabase[0]["payload"]
    assert saved["phone"] == "+254 712 345 678"
    assert "email" not in saved
    assert saved["target_fpa"] == 24
    assert saved["monitoring_tier"] == "iot_verified"
    assert saved["hives_requested"] == "50-100 strong graded hives"

    # Team alert MUST include farm_location, preferred_start_date, additional_info (previously dropped!)
    team_msg = next(c for c in emailed_calls if c["type"] == "team")
    joined = "\n".join(team_msg["lines"])
    assert "Kibarani, Makueni County" in joined
    assert "Within 2-3 Weeks (Urgent)" in joined
    assert "Apple & Ngowe blocks" in joined
    assert not any(c["type"] == "grower" for c in emailed_calls)

    # When grower provides email, confirmation email fires too
    resp_with_email = client.post(
        "/api/v1/contact/pollination",
        json={
            "full_name": "Grace Mutua",
            "email": "grace@makuenifarms.ke",
            "phone": "+254 722 000 111",
            "farm_location": "Kibwezi, Makueni",
            "crop_type": "avocado",
            "acres": 15,
            "bloom_window": "Next 1-2 Months",
        },
    )
    assert resp_with_email.status_code == 200
    assert any(c["type"] == "grower" and c["to"] == "grace@makuenifarms.ke" for c in emailed_calls)


# ---------------------------------------------------------------------------
# 4. POST /api/v1/contact/newsletter
# ---------------------------------------------------------------------------


def test_newsletter_subscribe_valid_duplicate_and_invalid(
    monkeypatch: pytest.MonkeyPatch, mock_supabase: List[Dict[str, Any]]
) -> None:
    resp = client.post(
        "/api/v1/contact/newsletter",
        json={"email": "beekeeper@kenya.org", "first_name": "Daniel", "source": "footer"},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"
    assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert mock_supabase[0]["table"] == "newsletter_subscribers"
    assert mock_supabase[0]["on_conflict"] == "email"
    assert mock_supabase[0]["ignore_duplicates"] is True

    # Already subscribed (empty list returned on conflict)
    monkeypatch.setattr(forms_mod, "supabase_write", lambda *a, **kw: [])
    resp_dup = client.post(
        "/api/v1/contact/newsletter/",
        json={"email": "beekeeper@kenya.org"},
    )
    assert resp_dup.status_code == 200
    assert "already subscribed" in resp_dup.json()["message"].lower()

    # Invalid email -> 422
    resp_bad = client.post("/api/v1/contact/newsletter", json={"email": "bad-email"})
    assert resp_bad.status_code == 422

    # Missing email -> 422
    resp_missing = client.post("/api/v1/contact/newsletter", json={})
    assert resp_missing.status_code == 422


# ---------------------------------------------------------------------------
# 5. POST /api/v1/contact/impact-report
# ---------------------------------------------------------------------------


def test_impact_report_valid_esg_and_invalid(mock_supabase: List[Dict[str, Any]]) -> None:
    resp = client.post(
        "/api/v1/contact/impact-report",
        json={
            "email": "investor@greenfund.org",
            "first_name": "Wanjiku",
            "report_type": "esg",
        },
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert body["subscribed"] is True
    assert body["email_sent"] is False  # RESEND_API_KEY unset
    assert "ESG Report" in body["message"]
    assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN

    assert mock_supabase[0]["table"] == "newsletter_subscribers"
    assert mock_supabase[0]["payload"]["source"] == "esg_report"
    assert mock_supabase[0]["on_conflict"] == "email"

    # Invalid email -> 422
    resp_bad = client.post("/api/v1/contact/impact-report", json={"email": "invalid"})
    assert resp_bad.status_code == 422

    # Missing email -> 422
    resp_missing = client.post("/api/v1/contact/impact-report", json={"report_type": "impact"})
    assert resp_missing.status_code == 422


# ---------------------------------------------------------------------------
# 6. POST /api/v1/careers/apply
# ---------------------------------------------------------------------------


def test_careers_apply_json_multipart_and_fallback(
    monkeypatch: pytest.MonkeyPatch, mock_supabase: List[Dict[str, Any]]
) -> None:
    # A. JSON submission
    resp_json = client.post(
        "/api/v1/careers/apply",
        json={
            "job_id": "job-field-ops-01",
            "job_title": "Field Apiculture Engineer",
            "full_name": "Kelvin Musyoka",
            "email": "kelvin@example.com",
            "phone": "+254 701 234 567",
            "linkedin_url": "https://linkedin.com/in/kelvin",
        },
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp_json.status_code == 200
    assert resp_json.json()["status"] == "success"
    assert resp_json.json()["table"] == "job_applications"
    assert resp_json.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    assert mock_supabase[0]["table"] == "job_applications"

    # B. Multipart form-data with PDF resume
    resp_mp = client.post(
        "/api/v1/careers/apply/",
        data={
            "job_id": "job-agronomy-02",
            "job_title": "Pollination Agronomist",
            "full_name": "Faith Ndunge",
            "email": "faith@example.com",
            "phone": "+254 711 999 888",
        },
        files={"resume": ("faith-cv.pdf", b"%PDF-1.4 mock resume bytes", "application/pdf")},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp_mp.status_code == 200
    assert resp_mp.json()["status"] == "success"
    assert mock_supabase[1]["payload"]["resume_filename"] == "faith-cv.pdf"
    assert mock_supabase[1]["payload"]["resume_size_bytes"] == len(b"%PDF-1.4 mock resume bytes")

    # C. Fallback to contact_submissions if job_applications write fails
    fallback_tables: List[str] = []

    def _fail_job_apps(table: str, payload: Dict[str, Any], *args: Any, **kwargs: Any) -> List[Dict[str, Any]]:
        fallback_tables.append(table)
        if table == "job_applications":
            raise forms_mod.FormError(HTTPStatus.INTERNAL_SERVER_ERROR, "relation job_applications does not exist")
        return [{"id": "fallback-1", **payload}]

    monkeypatch.setattr(forms_mod, "supabase_write", _fail_job_apps)
    resp_fb = client.post(
        "/api/v1/careers/apply",
        json={
            "full_name": "Peter Kamau",
            "email": "peter@example.com",
            "job_title": "IoT Technician",
        },
    )
    assert resp_fb.status_code == 200
    assert resp_fb.json()["table"] == "contact_submissions"
    assert fallback_tables == ["job_applications", "contact_submissions"]

    # D. Validation errors (422)
    assert client.post("/api/v1/careers/apply", json={"full_name": "Test", "email": "not-email"}).status_code == 422
    assert client.post("/api/v1/careers/apply", json={"email": "test@example.com"}).status_code == 422


def test_forms_options_preflight_cors() -> None:
    for path in (
        "/api/v1/contact/submit",
        "/api/v1/contact/message",
        "/api/v1/contact/pollination",
        "/api/v1/contact/newsletter",
        "/api/v1/contact/impact-report",
        "/api/v1/careers/apply",
    ):
        resp = client.options(path, headers={"Origin": ALLOWED_ORIGIN})
        assert resp.status_code in (200, 204)
        assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
