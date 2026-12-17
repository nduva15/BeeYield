"""
Security Verification Harness for BeeYield API & Frontend Static Guards.

Covers:
  - `strict_cors_headers`: allowlist enforcement, no wildcard `*`, no evil origin reflection
  - `check_rate_limit`: sliding-window throttling after `max_requests`
  - `sanitize_audit_metadata`: strips sensitive credential/token/cookie fields
  - Hardened endpoint checks: auth enforcement & strict CORS on protected/edge routes
  - Static repository security scan across `src/`, `api/`, `backend/app/`
"""

from __future__ import annotations

import io
import json
import re
import sys
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from api._acoustic_edge import register_acoustic_edge_routes  # noqa: E402
from api._admin_beeyield import register_admin_routes  # noqa: E402
from api._dashboard_command import register_dashboard_command_routes  # noqa: E402
from api._email_verification import register_email_verification_routes  # noqa: E402
from api._forms import json_response  # noqa: E402
from api._image_edge import register_image_edge_routes  # noqa: E402
from api._security_guards import (  # noqa: E402
    _RATE_LIMIT_BUCKETS,
    check_rate_limit,
    sanitize_audit_metadata,
    strict_cors_headers,
)
from api.index import app  # noqa: E402


def _fake_request(origin: str | None = None) -> SimpleNamespace:
    headers = {}
    if origin is not None:
        headers["origin"] = origin
    return SimpleNamespace(headers=headers)


def test_strict_cors_headers_allowlist_and_origin_locking() -> None:
    prod_headers = strict_cors_headers(_fake_request("https://www.beeyield.com"))
    assert prod_headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert prod_headers["Access-Control-Allow-Origin"] != "*"
    assert prod_headers["Access-Control-Allow-Credentials"] == "true"

    dev_headers = strict_cors_headers(_fake_request("http://localhost:5173"))
    assert dev_headers["Access-Control-Allow-Origin"] == "http://localhost:5173"
    assert dev_headers["Access-Control-Allow-Origin"] != "*"

    evil_headers = strict_cors_headers(_fake_request("https://evil.example.com"))
    assert evil_headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert evil_headers["Access-Control-Allow-Origin"] != "https://evil.example.com"
    assert evil_headers["Access-Control-Allow-Origin"] != "*"

    none_headers = strict_cors_headers(None)
    assert none_headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert none_headers["Access-Control-Allow-Origin"] != "*"


def test_check_rate_limit_enforces_sliding_window() -> None:
    bucket = f"test_harness_{uuid.uuid4().hex}"
    _RATE_LIMIT_BUCKETS.pop(bucket, None)
    try:
        for _ in range(3):
            assert check_rate_limit(bucket, max_requests=3, window_seconds=60) is True
        # 4th request within window must be throttled
        assert check_rate_limit(bucket, max_requests=3, window_seconds=60) is False

        # Simulate expired timestamps outside window -> allowed again
        _RATE_LIMIT_BUCKETS[bucket] = [time.time() - 120.0, time.time() - 90.0]
        assert check_rate_limit(bucket, max_requests=3, window_seconds=60) is True
    finally:
        _RATE_LIMIT_BUCKETS.pop(bucket, None)


def test_sanitize_audit_metadata_strips_sensitive_keys() -> None:
    raw = {
        "password": "my-secret-password",
        "token": "tok_123",
        "access_token": "acc_123",
        "refresh_token": "ref_123",
        "cookie": "session=abc",
        "authorization": "Bearer xyz",
        "secret": "top-secret",
        "Authorization": "Bearer upper",
        "hive_id": "hive-001",
        "ip": "127.0.0.1",
    }
    cleaned = sanitize_audit_metadata(raw)
    for stripped in (
        "password",
        "token",
        "access_token",
        "refresh_token",
        "cookie",
        "authorization",
        "secret",
        "Authorization",
    ):
        assert stripped not in cleaned
    assert cleaned["hive_id"] == "hive-001"
    assert cleaned["ip"] == "127.0.0.1"
    assert sanitize_audit_metadata(None) == {}


def test_forms_json_response_uses_strict_origin_locking() -> None:
    class _FakeHandler:
        def __init__(self, origin: str) -> None:
            self.headers = {"Origin": origin}
            self.status_code = None
            self.sent_headers: dict[str, str] = {}
            self.wfile = io.BytesIO()

        def send_response(self, code: int) -> None:
            self.status_code = code

        def send_header(self, k: str, v: str) -> None:
            self.sent_headers[k] = v

        def end_headers(self) -> None:
            pass

    evil_h = _FakeHandler("https://evil.example.com")
    json_response(evil_h, 200, {"ok": True})
    assert evil_h.sent_headers["Access-Control-Allow-Origin"] == "https://www.beeyield.com"
    assert evil_h.sent_headers["Access-Control-Allow-Origin"] != "*"

    dev_h = _FakeHandler("http://localhost:5173")
    json_response(dev_h, 200, {"ok": True})
    assert dev_h.sent_headers["Access-Control-Allow-Origin"] == "http://localhost:5173"
    assert json.loads(dev_h.wfile.getvalue().decode("utf-8")) == {"ok": True}


def test_api_endpoints_cors_and_auth_hardening() -> None:
    client = TestClient(app)

    # Unauthenticated mutation on harvests must fail with 401 and strict CORS
    r_harv = client.post(
        "/api/v1/harvests",
        json={"quantity_kg": 10},
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_harv.status_code == 401
    assert r_harv.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Unauthenticated admin endpoint must conceal with 404 and strict CORS
    r_admin = client.get(
        "/api/v1/admin/beeyield-overview",
        headers={"Origin": "http://localhost:5173"},
    )
    assert r_admin.status_code == 404
    assert r_admin.headers.get("access-control-allow-origin") == "http://localhost:5173"

    # Catch-all OPTIONS preflight must never emit wildcard '*'
    r_opt = client.options(
        "/api/v1/beeyield/apiaries",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_opt.status_code == 200
    assert r_opt.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Edge / Dashboard / BeeGPT OPTIONS must honor allowlisted origin and block evil origin
    r_beegpt = client.options("/api/v1/beegpt", headers={"Origin": "http://localhost:5173"})
    assert r_beegpt.status_code == 200
    assert r_beegpt.headers.get("access-control-allow-origin") == "http://localhost:5173"

    r_dash = client.get(
        "/api/dashboard/system-status",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_dash.status_code == 200
    assert r_dash.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    # Standalone serverless module checks (unaffected by backend/app router precedence)
    edge_app = FastAPI()
    register_admin_routes(edge_app)
    register_dashboard_command_routes(edge_app)
    register_email_verification_routes(edge_app)
    register_acoustic_edge_routes(edge_app)
    register_image_edge_routes(edge_app)
    edge_client = TestClient(edge_app)

    r_edge_dash = edge_client.get(
        "/api/v1/dashboard/system-status",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_edge_dash.status_code == 200
    assert r_edge_dash.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    r_edge_dash_ok = edge_client.get(
        "/api/v1/dashboard/system-status",
        headers={"Origin": "http://localhost:5173"},
    )
    assert r_edge_dash_ok.status_code == 200
    assert r_edge_dash_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    r_edge_admin = edge_client.get(
        "/api/v1/admin/beeyield-overview",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_edge_admin.status_code == 404
    assert r_edge_admin.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    r_edge_ac = edge_client.get(
        "/api/v1/acoustic/model-status",
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_edge_ac.status_code == 200
    assert r_edge_ac.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    r_edge_img = edge_client.get(
        "/api/v1/image/model-status",
        headers={"Origin": "http://localhost:5173"},
    )
    assert r_edge_img.status_code == 200
    assert r_edge_img.headers.get("access-control-allow-origin") == "http://localhost:5173"

    r_edge_verif = edge_client.post(
        "/api/auth/verify-email",
        json={"token": "invalid"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert r_edge_verif.status_code == 400
    assert r_edge_verif.headers.get("access-control-allow-origin") == "https://www.beeyield.com"


def test_static_repository_security_scan() -> None:
    secret_patterns = [
        re.compile(r"\b" + "sk_" + r"live_[A-Za-z0-9]{16,}"),
        re.compile(r"\b" + "KG" + r"AT_[A-Za-z0-9]{16,}"),
        re.compile(r"\b" + "gh" + r"p_[A-Za-z0-9]{16,}"),
        re.compile(r"\b" + "AIza" + r"Sy[A-Za-z0-9_-]{20,}"),
    ]
    scan_exts = {".ts", ".tsx", ".js", ".jsx", ".py", ".json"}
    secret_hits: list[str] = []
    eval_hits: list[str] = []

    for rel_dir in ("src", "api", "backend/app"):
        base = REPO_ROOT / rel_dir
        if not base.exists():
            continue
        for file_path in base.rglob("*"):
            if not file_path.is_file() or file_path.suffix.lower() not in scan_exts:
                continue
            text = file_path.read_text(encoding="utf-8", errors="ignore")
            for pat in secret_patterns:
                if pat.search(text):
                    secret_hits.append(f"{file_path.relative_to(REPO_ROOT)} matched {pat.pattern}")
            if rel_dir == "src":
                if re.search(r"\beval\s*\(", text) or re.search(r"\bnew\s+Function\s*\(", text):
                    eval_hits.append(str(file_path.relative_to(REPO_ROOT)))

    assert secret_hits == [], f"Live secret patterns detected: {secret_hits}"
    assert eval_hits == [], f"Unsafe eval/new Function detected in src/: {eval_hits}"

    careers_path = REPO_ROOT / "src" / "pages" / "Careers.tsx"
    careers_text = careers_path.read_text(encoding="utf-8")
    assert "sanitizeHtml" in careers_text
    for match in re.finditer(r"dangerouslySetInnerHTML\s*=\s*\{\{\s*__html:\s*([^}]+)\}\}", careers_text):
        assert "sanitizeHtml(" in match.group(1), f"Unsanitized dangerouslySetInnerHTML in Careers.tsx: {match.group(0)}"

    beeyield_service_path = REPO_ROOT / "src" / "services" / "beeyieldService.ts"
    service_text = beeyield_service_path.read_text(encoding="utf-8")
    assert not re.search(
        r'import\.meta\.env\.PROD\s*\?\s*["\']http://localhost:8000',
        service_text,
    ), "PROD branch must not fall back to http://localhost:8000"
    for line_no, line in enumerate(service_text.splitlines(), start=1):
        if "http://localhost:8000" in line:
            assert 'import.meta.env.PROD ? "" : "http://localhost:8000"' in line, (
                f"Unguarded localhost:8000 fallback in beeyieldService.ts:{line_no}: {line.strip()}"
            )
