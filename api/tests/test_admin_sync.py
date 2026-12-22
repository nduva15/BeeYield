"""
Unit & Integration Tests for Unified Multi-Project Admin Sync & Public Intake
(`api/_admin_sync.py` & `api/index.py`).

Verifies:
  1. Newsletter & Impact/ESG report intake validation, schema-column retry, and activity logging.
  2. Strict 404 admin concealment on unauthenticated calls across EVERY admin sync endpoint
     (both on a standalone app and on `api.index.app`).
  3. Multi-project Supabase discovery (Shop/Main, BeeYield, CEBA) & parallel deduplication.
  4. Contact, Pollination, and Careers intake (JSON + multipart + fallback) and admin normalization.
  5. Cross-table merging for Payments, Invoices, History, Activity Logs, Documents, Products,
     Jobs, Applications, Stats, and Extended Dashboard.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

import api._admin_beeyield as admin_beeyield  # noqa: E402
import api._admin_sync as admin_sync  # noqa: E402
import api._security_guards as security_guards  # noqa: E402
from api.index import app as main_app  # noqa: E402

ALLOWED_ORIGIN = "https://www.beeyield.com"


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> None:
    security_guards._RATE_LIMIT_BUCKETS.clear()


@pytest.fixture
def isolated_app() -> FastAPI:
    test_app = FastAPI()
    admin_sync.register_admin_sync_routes(test_app)
    return test_app


@pytest.fixture
def isolated_client(isolated_app: FastAPI) -> TestClient:
    return TestClient(isolated_app)


@pytest.fixture
def three_projects_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "SUPABASE_URL_SHOP",
        "SUPABASE_SHOP_URL",
        "SUPABASE_URL",
        "VITE_SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY_SHOP",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "SUPABASE_URL_CEBA",
        "VITE_SUPABASE_URL_CEBA",
        "SUPABASE_SERVICE_ROLE_KEY_CEBA",
    ):
        monkeypatch.delenv(key, raising=False)

    monkeypatch.setenv("SUPABASE_URL_SHOP", "https://shop.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_SHOP", "shop-service-key")
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "beeyield-service-key")
    monkeypatch.setenv("SUPABASE_URL_CEBA", "https://ceba.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_CEBA", "ceba-service-key")


@pytest.fixture
def mock_admin_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _fake_require_admin(request: Any) -> Tuple[Dict[str, Any], None]:
        return {"id": "admin-1", "email": "timothynduva349@gmail.com"}, None

    monkeypatch.setattr(admin_sync, "_require_admin_user", _fake_require_admin)


# =============================================================================
# 1. MULTI-PROJECT DISCOVERY & DEDUPLICATION
# =============================================================================


def test_all_supabase_projects_discovery_and_deduplication(
    monkeypatch: pytest.MonkeyPatch, three_projects_env: None
) -> None:
    projects = admin_sync._all_supabase_projects()
    assert [label for label, _, _ in projects] == ["shop", "beeyield", "ceba"]
    primary = admin_sync._primary_public_project()
    assert primary is not None
    assert primary[0] == "shop"

    # Duplicate URLs across projects should be deduplicated cleanly
    monkeypatch.setenv("SUPABASE_URL_CEBA", "https://shop.supabase.co/")
    deduped = admin_sync._all_supabase_projects()
    assert [label for label, _, _ in deduped] == ["shop", "beeyield"]

    # When Shop is missing, primary falls back to BeeYield, then CEBA
    monkeypatch.delenv("SUPABASE_URL_SHOP", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY_SHOP", raising=False)
    monkeypatch.setenv("SUPABASE_URL_CEBA", "https://ceba.supabase.co")
    assert admin_sync._primary_public_project()[0] == "beeyield"  # type: ignore[index]


@pytest.mark.asyncio
async def test_fetch_merged_table_deduplicates_across_projects(
    monkeypatch: pytest.MonkeyPatch, three_projects_env: None
) -> None:
    dataset = {
        "https://shop.supabase.co": [
            {
                "id": "sub-1",
                "email": "Amina@Farm.ke",
                "first_name": "Amina",
                "source": "footer",
                "created_at": "2026-12-20T10:00:00Z",
            },
            {
                "id": "sub-2",
                "email": "daniel@orchard.ke",
                "first_name": "",
                "source": "esg_report",
                "created_at": "2026-12-21T08:00:00Z",
            },
        ],
        "https://beeyield.supabase.co": [
            {
                "id": "sub-2-dup",
                "email": "DANIEL@ORCHARD.KE",
                "first_name": "Daniel",
                "source": "esg_report",
                "created_at": "2026-12-21T08:00:00Z",
            },
            {
                "id": "sub-3",
                "email": "grace@makueni.ke",
                "first_name": "Grace",
                "source": "impact_report",
                "created_at": "2026-12-21T12:00:00Z",
            },
        ],
        "https://ceba.supabase.co": [
            {
                "id": "sub-4",
                "email": "kelvin@kibwezi.ke",
                "first_name": "Kelvin",
                "source": "footer",
                "created_at": "2026-12-19T09:00:00Z",
            }
        ],
    }

    async def _fake_get_table(
        client: Any,
        base_url: str,
        table: str,
        service_key: str,
        order_candidates: Tuple[str, ...] = ("created_at.desc",),
        limit: int = 2000,
    ) -> List[Dict[str, Any]]:
        assert table == "newsletter_subscribers"
        return dataset.get(base_url, [])

    monkeypatch.setattr(admin_sync, "_service_get_table", _fake_get_table)

    merged = await admin_sync._fetch_merged_table("newsletter_subscribers", dedupe_keys=("email", "id"))
    assert len(merged) == 4
    # Sorted newest first
    assert merged[0]["email"] == "grace@makueni.ke"
    # Merged missing first_name from duplicate row on BeeYield project
    daniel_row = next(r for r in merged if r["email"].lower() == "daniel@orchard.ke")
    assert daniel_row["first_name"] == "Daniel"


# =============================================================================
# 2. NEWSLETTER & IMPACT/ESG REPORT INTAKE VALIDATION + SCHEMA RETRY
# =============================================================================


def test_newsletter_intake_validation_upsert_and_schema_retry(
    monkeypatch: pytest.MonkeyPatch,
    isolated_client: TestClient,
    three_projects_env: None,
) -> None:
    # Invalid / missing email -> 422
    assert isolated_client.post("/api/v1/contact/newsletter", json={"email": "bad-email"}).status_code == 422
    assert isolated_client.post("/api/v1/contact/newsletter", json={}).status_code == 422

    # Simulate PostgREST rejecting unknown `status` column on first attempt, succeeding after retry
    attempts: List[Dict[str, Any]] = []
    activity_calls: List[Dict[str, Any]] = []

    async def _fake_request(
        self: httpx.AsyncClient,
        method: str,
        url: str,
        headers: Dict[str, str] | None = None,
        json: Dict[str, Any] | None = None,
        **kwargs: Any,
    ) -> httpx.Response:
        req = httpx.Request(method, url, headers=headers, json=json)
        if "/rest/v1/activity_logs" in url:
            activity_calls.append(dict(json or {}))
            return httpx.Response(201, json=[], request=req)
        attempts.append({"method": method, "url": url, "json": dict(json or {})})
        if json and "status" in json:
            return httpx.Response(
                400,
                json={"message": "Could not find the 'status' column of 'newsletter_subscribers' in the schema cache"},
                request=req,
            )
        return httpx.Response(201, json=[{"id": "nl-1", **(json or {})}], request=req)

    monkeypatch.setattr(httpx.AsyncClient, "request", _fake_request)

    resp = isolated_client.post(
        "/api/v1/contact/newsletter",
        json={"email": "  Wanjiku@BeeYield.org ", "first_name": "Wanjiku", "source": "homepage"},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert "subscribed" in body["message"].lower()
    assert resp.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN

    # Verify schema retry stripped `status` and used `on_conflict=email`
    assert len(attempts) == 2
    assert "on_conflict=email" in attempts[0]["url"]
    assert "status" in attempts[0]["json"]
    assert "status" not in attempts[1]["json"]
    assert attempts[1]["json"]["email"] == "wanjiku@beeyield.org"
    # Verify activity log recorded
    assert len(activity_calls) == 1
    assert activity_calls[0]["activity_type"] == "newsletter"


def test_impact_report_intake_esg_and_validation(
    monkeypatch: pytest.MonkeyPatch,
    isolated_client: TestClient,
    three_projects_env: None,
) -> None:
    writes: List[Tuple[str, Dict[str, Any], str | None]] = []

    async def _fake_write(
        table: str, payload: Dict[str, Any], *, on_conflict: str | None = None, prefer: str | None = None
    ) -> Tuple[int, Any]:
        writes.append((table, payload, on_conflict))
        return 200, [{"id": "sub-esg", **payload}]

    async def _noop_log(*args: Any, **kwargs: Any) -> None:
        return None

    monkeypatch.setattr(admin_sync, "_write_public_record", _fake_write)
    monkeypatch.setattr(admin_sync, "_log_activity_best_effort", _noop_log)

    assert isolated_client.post("/api/v1/contact/impact-report", json={"email": "nope"}).status_code == 422

    resp = isolated_client.post(
        "/api/v1/contact/impact-report",
        json={"email": "Investor@GreenFund.org", "first_name": "Faith", "report_type": "esg"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert body["subscribed"] is True
    assert body["email_sent"] is False
    assert "ESG Report" in body["message"]
    assert writes[0][0] == "newsletter_subscribers"
    assert writes[0][1]["source"] == "esg_report"
    assert writes[0][2] == "email"


# =============================================================================
# 3. STRICT 404 ADMIN CONCEALMENT ON UNAUTHENTICATED CALLS
# =============================================================================


ADMIN_GET_ENDPOINTS = [
    "/api/v1/admin/newsletter",
    "/api/v1/admin/contact",
    "/api/v1/admin/pollination",
    "/api/v1/admin/orders",
    "/api/v1/admin/products",
    "/api/v1/admin/stock-movements",
    "/api/v1/admin/payments",
    "/api/v1/admin/payments/stats",
    "/api/v1/admin/invoices",
    "/api/v1/admin/invoices/stats",
    "/api/v1/admin/activity-logs",
    "/api/v1/admin/activity-logs/stats",
    "/api/v1/admin/history",
    "/api/v1/admin/history/stats",
    "/api/v1/admin/documents",
    "/api/v1/admin/documents/stats",
    "/api/v1/admin/jobs",
    "/api/v1/admin/applications",
    "/api/v1/admin/stats",
    "/api/v1/admin/dashboard-extended",
    "/api/v1/contact/messages",
]


@pytest.mark.parametrize("path", ADMIN_GET_ENDPOINTS)
def test_admin_sync_endpoints_return_404_when_unauthenticated(
    isolated_client: TestClient, path: str
) -> None:
    resp = isolated_client.get(path)
    assert resp.status_code == 404
    assert resp.json() == {"error": "Not found"}


def test_admin_sync_write_endpoints_return_404_when_unauthenticated(isolated_client: TestClient) -> None:
    checks = [
        ("DELETE", "/api/v1/admin/newsletter/id-1", None),
        ("PUT", "/api/v1/admin/contact/id-1/status", {"status": "read"}),
        ("DELETE", "/api/v1/admin/contact/id-1", None),
        ("PATCH", "/api/v1/contact/messages/id-1/status", {"status": "read"}),
        ("PUT", "/api/v1/admin/pollination/id-1/status", {"status": "contacted"}),
        ("DELETE", "/api/v1/admin/pollination/id-1", None),
        ("PUT", "/api/v1/admin/orders/id-1/status", {"status": "completed"}),
        ("DELETE", "/api/v1/admin/orders/id-1", None),
        ("POST", "/api/v1/admin/products", {"name": "Acacia", "category": "honey"}),
        ("PUT", "/api/v1/admin/products/id-1", {"name": "Acacia"}),
        ("DELETE", "/api/v1/admin/products/id-1", None),
        ("POST", "/api/v1/admin/stock-movements", {"quantity": 10}),
        ("POST", "/api/v1/admin/payments", {"amount_kes": 1500}),
        ("POST", "/api/v1/admin/activity-logs", {"activity_type": "admin"}),
        ("POST", "/api/v1/admin/history", {"batch_code": "BEE-001"}),
        ("POST", "/api/v1/admin/documents", {"document_name": "report.pdf"}),
        ("POST", "/api/v1/admin/jobs", {"title": "Agronomist"}),
        ("PUT", "/api/v1/admin/jobs/id-1", {"title": "Lead Agronomist"}),
        ("DELETE", "/api/v1/admin/jobs/id-1", None),
        ("PUT", "/api/v1/admin/applications/id-1/status", {"status": "reviewing"}),
        ("DELETE", "/api/v1/admin/applications/id-1", None),
    ]
    for method, path, payload in checks:
        resp = isolated_client.request(method, path, json=payload)
        assert resp.status_code == 404, f"{method} {path} returned {resp.status_code} instead of 404"


def test_main_app_enforces_404_concealment_over_legacy_api_router() -> None:
    """Ensures admin routes in `api/index.py` preempt legacy 401/403 routes across all `/api/v1/admin/*` endpoints."""
    client = TestClient(main_app)
    for path in (
        "/api/v1/admin/newsletter",
        "/api/v1/admin/contact",
        "/api/v1/admin/pollination",
        "/api/v1/admin/orders",
        "/api/v1/admin/products",
        "/api/v1/admin/payments",
        "/api/v1/admin/invoices",
        "/api/v1/admin/activity-logs",
        "/api/v1/admin/history",
        "/api/v1/admin/documents",
        "/api/v1/admin/jobs",
        "/api/v1/admin/applications",
        "/api/v1/admin/stats",
        "/api/v1/admin/dashboard-extended",
        "/api/v1/admin/users",
        "/api/v1/admin/accounts",
        "/api/v1/admin/accounts/stats",
        "/api/v1/admin/farmers",
        "/api/v1/admin/apiaries",
        "/api/v1/admin/hives",
        "/api/v1/admin/harvests",
        "/api/v1/admin/batches",
        "/api/v1/contact/messages",
    ):
        resp = client.get(path)
        assert resp.status_code == 404, f"Main app GET {path} returned {resp.status_code} instead of 404"
    assert client.post("/api/v1/admin/sync-all").status_code == 404


# =============================================================================
# 4. CONTACT, POLLINATION & CAREERS PUBLIC INTAKE + ADMIN NORMALIZATION
# =============================================================================


def test_public_contact_pollination_and_careers_intake(
    monkeypatch: pytest.MonkeyPatch,
    isolated_client: TestClient,
) -> None:
    writes: List[Tuple[str, Dict[str, Any]]] = []
    fail_job_apps = {"enabled": False}

    async def _fake_write(
        table: str, payload: Dict[str, Any], *, on_conflict: str | None = None, prefer: str | None = None
    ) -> Tuple[int, Any]:
        if table == "job_applications" and fail_job_apps["enabled"]:
            return 404, {"message": "relation job_applications does not exist"}
        writes.append((table, payload))
        return 201, [{"id": f"row-{len(writes)}", **payload}]

    async def _noop_log(*args: Any, **kwargs: Any) -> None:
        return None

    monkeypatch.setattr(admin_sync, "_write_public_record", _fake_write)
    monkeypatch.setattr(admin_sync, "_log_activity_best_effort", _noop_log)

    # Contact submit
    r_submit = isolated_client.post(
        "/api/v1/contact/submit",
        json={
            "first_name": "Amina",
            "last_name": "Mwangi",
            "email": "amina@farmkenya.co.ke",
            "phone": "+254722111222",
            "city": "Makueni",
            "state": "Eastern",
            "country": "Kenya",
            "inquiry_type": "grower",
            "topic": "Mango Pollination",
            "farm_name": "Kibwezi Orchard",
            "crop_type": "Mango",
            "acres": 35,
            "hive_count": 70,
        },
    )
    assert r_submit.status_code == 200
    assert writes[-1][0] == "contact_submissions"
    assert writes[-1][1]["name"] == "Amina Mwangi"
    assert writes[-1][1]["acres"] == 35
    assert writes[-1][1]["hive_count"] == 70

    # Contact message
    r_msg = isolated_client.post(
        "/api/v1/contact/message",
        json={
            "full_name": "Samuel Mutiso",
            "email": "samuel@orchard.ke",
            "subject": "Pricing",
            "message": "Please share pollination rates.",
        },
    )
    assert r_msg.status_code == 200
    assert writes[-1][0] == "contact_messages"

    # Pollination request
    r_poll = isolated_client.post(
        "/api/v1/contact/pollination",
        json={
            "full_name": "Grace Mutua",
            "email": "grace@makuenifarms.ke",
            "phone": "+254733444555",
            "farm_name": "Sunrise Orchard",
            "farm_location": "Kibwezi, Makueni",
            "crop_type": "Avocado",
            "acres": 25,
            "preferred_start_date": "2026-09-01",
            "additional_info": "2 hives per acre",
        },
    )
    assert r_poll.status_code == 200
    assert writes[-1][0] == "pollination_requests"
    assert writes[-1][1]["acres"] == 25

    # Careers apply (multipart/form-data with PDF resume)
    r_mp = isolated_client.post(
        "/api/v1/careers/apply",
        data={
            "job_id": "job-101",
            "job_title": "Field Apiculturist",
            "full_name": "Mercy Nthenya",
            "email": "mercy@apiculture.ke",
            "phone": "+254711222333",
        },
        files={"resume": ("mercy-cv.pdf", b"%PDF-1.4 resume bytes", "application/pdf")},
    )
    assert r_mp.status_code == 200
    assert r_mp.json()["table"] == "job_applications"
    assert writes[-1][1]["resume_filename"] == "mercy-cv.pdf"
    assert writes[-1][1]["resume_size_bytes"] == len(b"%PDF-1.4 resume bytes")

    # Careers apply fallback to contact_submissions when job_applications table fails
    fail_job_apps["enabled"] = True
    r_fb = isolated_client.post(
        "/api/v1/careers/apply",
        json={
            "full_name": "Peter Kamau",
            "email": "peter@iot.ke",
            "job_title": "IoT Engineer",
        },
    )
    assert r_fb.status_code == 200
    assert r_fb.json()["table"] == "contact_submissions"
    assert writes[-1][0] == "contact_submissions"
    assert writes[-1][1]["inquiry_type"] == "careers"


def test_admin_contact_pollination_careers_payments_invoices_and_stats_normalization(
    monkeypatch: pytest.MonkeyPatch,
    isolated_client: TestClient,
    mock_admin_auth: None,
    three_projects_env: None,
) -> None:
    tables_data: Dict[str, List[Dict[str, Any]]] = {
        "newsletter_subscribers": [
            {"id": "nl-1", "email": "amina@farm.ke", "source": "footer", "created_at": "2026-12-20T10:00:00Z"},
        ],
        "contact_submissions": [
            {
                "id": "cs-1",
                "first_name": "Amina",
                "last_name": "Mwangi",
                "email": "amina@farm.ke",
                "inquiry_type": "grower",
                "topic": "Avocado Pollination",
                "message": "Need hives",
                "created_at": "2026-12-21T09:00:00Z",
            },
            {
                "id": "cs-career-1",
                "first_name": "Peter",
                "last_name": "Kamau",
                "email": "peter@iot.ke",
                "inquiry_type": "careers",
                "topic": "Career Application — IoT Engineer",
                "form_specific_data": {"job_title": "IoT Engineer", "resume_filename": "peter-cv.pdf"},
                "created_at": "2026-12-21T08:00:00Z",
            },
        ],
        "contact_messages": [
            {
                "id": "cm-1",
                "full_name": "Samuel Mutiso",
                "email": "samuel@orchard.ke",
                "subject": "Wholesale Honey",
                "message": "Looking for 50kg",
                "status": "new",
                "created_at": "2026-12-21T11:00:00Z",
            }
        ],
        "pollination_requests": [
            {
                "id": "pr-1",
                "full_name": "Grace Mutua",
                "email": "grace@makueni.ke",
                "phone": "+254733000111",
                "farm_name": "Sunrise Orchard",
                "farm_location": "Kibwezi",
                "crop_type": "Mango",
                "acres": 30,
                "additional_info": "Need early bloom setup",
                "status": "pending",
                "created_at": "2026-12-21T10:00:00Z",
            }
        ],
        "pollination_contracts": [
            {
                "id": "pc-1",
                "name": "David Kioko",
                "email": "david@kitui.ke",
                "crop": "Macadamia",
                "farm_size_acres": 20,
                "county": "Kitui",
                "notes": "Legacy contract",
                "status": "contacted",
                "created_at": "2026-12-18T10:00:00Z",
            }
        ],
        "jobs": [
            {"id": "job-1", "title": "Field Apiculturist", "location": "Kibwezi", "is_active": True}
        ],
        "job_applications": [
            {
                "id": "app-1",
                "job_id": "job-1",
                "full_name": "Mercy Nthenya",
                "email": "mercy@apiculture.ke",
                "phone": "+254711222333",
                "resume_filename": "mercy-cv.pdf",
                "status": "new",
                "created_at": "2026-12-21T12:00:00Z",
            }
        ],
        "orders": [
            {
                "id": "ord-1",
                "order_number": "ORD-1001",
                "customer_email": "buyer@nairobi.ke",
                "total_kes": 3500,
                "status": "paid",
                "payment_method": "mpesa",
                "created_at": "2026-12-21T07:00:00Z",
            },
            {
                "id": "ord-2",
                "order_number": "ORD-1002",
                "customer_email": "pending@nairobi.ke",
                "total_kes": 2000,
                "status": "pending",
                "created_at": "2026-12-21T06:00:00Z",
            },
        ],
        "products": [{"id": "prod-1", "name": "Kibwezi Raw Acacia Honey", "category": "honey"}],
        "product_variants": [{"id": "var-1", "product_id": "prod-1", "size": "1kg", "price_kes": 1500}],
        "payment_transactions": [],
        "invoices": [],
        "invoice_registry": [],
        "tracing_history": [
            {"id": "tr-1", "batch_code": "BEE-2026-01-0401", "trace_source": "qr_scan", "is_authenticated": True, "created_at": "2026-12-21T10:00:00Z"}
        ],
        "trace_logs": [
            {"id": "tr-2", "batch_code": "BEE-2026-01-0402", "source": "web", "is_authenticated": False, "created_at": "2026-12-21T09:00:00Z"}
        ],
        "generated_documents": [
            {"id": "doc-1", "document_name": "Harvest-2026.pdf", "file_format": "pdf", "download_count": 4, "created_at": "2026-12-21T08:00:00Z"}
        ],
        "documents": [],
        "activity_logs": [],
        "stock_movements": [{"id": "sm-1", "product_id": "prod-1", "quantity": 25, "created_at": "2026-12-21T08:00:00Z"}],
    }

    async def _fake_merged(
        table: str,
        dedupe_keys: Tuple[str, ...] = ("id",),
        order_candidates: Tuple[str, ...] = ("created_at.desc",),
        limit: int = 2000,
    ) -> List[Dict[str, Any]]:
        return list(tables_data.get(table, []))

    async def _fake_beeyield_snapshot() -> Dict[str, Any]:
        return {
            "configured": True,
            "stats": {
                "total_users": 12,
                "total_farmers": 8,
                "total_apiaries": 5,
                "total_hives": 140,
                "total_harvests": 24,
                "total_batches": 30,
                "total_honey_kg": 843.0,
                "total_acres": 55.0,
            },
        }

    monkeypatch.setattr(admin_sync, "_fetch_merged_table", _fake_merged)
    monkeypatch.setattr(admin_sync, "fetch_beeyield_admin_snapshot", _fake_beeyield_snapshot)

    # 1. Contact merges contact_submissions + contact_messages cleanly
    contacts = isolated_client.get("/api/v1/admin/contact").json()
    assert len(contacts) == 3
    msg_row = next(c for c in contacts if c["id"] == "cm-1")
    assert msg_row["name"] == "Samuel Mutiso"
    assert msg_row["source_table"] == "contact_messages"

    # 2. Pollination merges pollination_requests + pollination_contracts with normalized fields
    poll = isolated_client.get("/api/v1/admin/pollination").json()
    assert len(poll) == 2
    pr_row = next(p for p in poll if p["id"] == "pr-1")
    assert pr_row["name"] == "Grace Mutua"
    assert pr_row["farm_size"] == 30
    assert pr_row["location"] == "Kibwezi"
    assert pr_row["notes"] == "Need early bloom setup"
    pc_row = next(p for p in poll if p["id"] == "pc-1")
    assert pc_row["full_name"] == "David Kioko"
    assert pc_row["acres"] == 20
    assert pc_row["crop_type"] == "Macadamia"

    # 3. Applications merges job_applications + career contact_submissions and links jobs.title
    apps = isolated_client.get("/api/v1/admin/applications").json()
    assert len(apps) == 2
    app1 = next(a for a in apps if a["id"] == "app-1")
    assert app1["jobs"]["title"] == "Field Apiculturist"
    assert app1["status"] == "applied"
    app_fb = next(a for a in apps if a["id"] == "cs-career-1")
    assert app_fb["job_title"] == "IoT Engineer"
    assert app_fb["jobs"]["title"] == "IoT Engineer"

    # 4. Payments merges paid orders automatically
    payments = isolated_client.get("/api/v1/admin/payments").json()
    assert len(payments) == 1
    assert payments[0]["order_number"] == "ORD-1001"
    assert payments[0]["amount_kes"] == 3500.0
    pay_stats = isolated_client.get("/api/v1/admin/payments/stats").json()
    assert pay_stats["successful_amount_kes"] == 3500.0

    # 5. Invoices synthesizes from orders
    invoices = isolated_client.get("/api/v1/admin/invoices").json()
    assert len(invoices) == 2
    inv_stats = isolated_client.get("/api/v1/admin/invoices/stats").json()
    assert inv_stats["total_invoices"] == 2
    assert inv_stats["paid_amount_kes"] == 3500.0
    assert inv_stats["unpaid_amount_kes"] == 2000.0

    # 6. History merges tracing_history + trace_logs
    history = isolated_client.get("/api/v1/admin/history").json()
    assert len(history) == 2
    hist_stats = isolated_client.get("/api/v1/admin/history/stats").json()
    assert hist_stats["total_traces"] == 2
    assert hist_stats["by_source"]["qr_scan"] == 1

    # 7. Activity logs synthesizes events when activity_logs table is empty
    logs = isolated_client.get("/api/v1/admin/activity-logs").json()
    assert len(logs) >= 5
    types = {log["activity_type"] for log in logs}
    assert {"newsletter", "contact", "pollination", "payment", "careers"}.issubset(types)

    # 8. Products attaches variants
    products = isolated_client.get("/api/v1/admin/products").json()
    assert len(products) == 1
    assert len(products[0]["variants"]) == 1

    # 9. Aggregated Stats returns every required KPI
    stats = isolated_client.get("/api/v1/admin/stats").json()
    assert stats["total_subscribers"] == 1
    assert stats["total_contacts"] == 3
    assert stats["total_pollination_requests"] == 2
    assert stats["total_applications"] == 2
    assert stats["total_orders"] == 2
    assert stats["pending_orders"] == 1
    assert stats["total_revenue_kes"] == 5500.0
    assert stats["total_products"] == 1
    assert stats["total_users"] == 12
    assert stats["total_farmers"] == 8
    assert stats["total_apiaries"] == 5
    assert stats["total_hives"] == 140
    assert stats["total_harvests"] == 24
    assert stats["total_honey_kg"] == 843.0

    # 10. Extended dashboard returns complete breakdown
    ext = isolated_client.get("/api/v1/admin/dashboard-extended?days=30").json()
    assert ext["summary"]["revenue_kes"] == 3500.0
    assert ext["summary"]["total_subscribers"] == 1
    assert ext["documents"]["total_documents"] == 1
