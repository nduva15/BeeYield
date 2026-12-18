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

import ast
import importlib.util
import io
import json
import pytest
import re
import shutil
import subprocess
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

    _assert_no_unsafe_dangerously_set_inner_html()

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


_REGEX_PRECEDERS = frozenset("(=,:[!&|?;{}~^+-*%")
_REGEX_KEYWORDS = frozenset(
    {
        "return",
        "throw",
        "case",
        "else",
        "do",
        "typeof",
        "void",
        "delete",
        "in",
        "instanceof",
        "new",
        "await",
        "yield",
        "export",
        "default",
    }
)
_JS_SCAN_EXTS = {".ts", ".tsx", ".js", ".jsx"}
_PRINT_PREVIEW_ALLOWED_FILES = frozenset(
    {
        "src/lib/pollinationCertificate.ts",
        "src/pages/pollination/PollinationReports.tsx",
    }
)
_KNOWN_SAFE_DANGEROUS_HTML_FILES = frozenset({"src/components/ui/chart.tsx"})


def _can_start_regex(prev_kind: str | None, prev_text: str) -> bool:
    if prev_kind is None:
        return True
    if prev_kind == "punct" and (prev_text in _REGEX_PRECEDERS or prev_text == "=>"):
        return True
    if prev_kind == "ident" and prev_text in _REGEX_KEYWORDS:
        return True
    return False


def _skip_quoted_string(text: str, idx: int) -> int:
    quote = text[idx]
    # Apostrophes inside JSX text words (e.g. We've, bees') are never JS string literals.
    if quote in ("'", '"') and idx > 0 and (text[idx - 1].isalnum() or text[idx - 1] == "_"):
        return idx + 1
    j = idx + 1
    while j < len(text):
        ch = text[j]
        if ch in ("\n", "\r"):
            return idx + 1
        if ch == "\\":
            j += 2
            continue
        if ch == quote:
            return j + 1
        j += 1
    return idx + 1


def _skip_regex_literal(text: str, idx: int) -> int:
    j = idx + 1
    in_class = False
    while j < len(text):
        ch = text[j]
        if ch in ("\n", "\r"):
            return idx + 1
        if ch == "\\":
            j += 2
            continue
        if ch == "[":
            in_class = True
        elif ch == "]":
            in_class = False
        elif ch == "/" and not in_class:
            j += 1
            while j < len(text) and text[j].isalpha():
                j += 1
            return j
        j += 1
    return j


def _skip_template_literal(text: str, idx: int) -> int:
    j = idx + 1
    while j < len(text):
        ch = text[j]
        if ch == "\\":
            j += 2
            continue
        if ch == "`":
            return j + 1
        if ch == "$" and j + 1 < len(text) and text[j + 1] == "{":
            j = _scan_balanced_block(text, j + 2, "{", "}")
            continue
        j += 1
    return j


def _step_js_non_code(
    text: str, idx: int, prev_kind: str | None, prev_text: str
) -> tuple[int, str | None, str, bool]:
    """Advance past JS/TS whitespace, comments, strings, templates, or regex literals."""
    ch = text[idx]
    if ch.isspace():
        j = idx + 1
        while j < len(text) and text[j].isspace():
            j += 1
        return j, prev_kind, prev_text, False

    if ch == "/" and idx + 1 < len(text):
        nxt = text[idx + 1]
        if nxt == "/":
            nl = text.find("\n", idx + 2)
            return (len(text) if nl == -1 else nl + 1), prev_kind, prev_text, True
        if nxt == "*":
            end = text.find("*/", idx + 2)
            return (len(text) if end == -1 else end + 2), prev_kind, prev_text, True
        if _can_start_regex(prev_kind, prev_text):
            return _skip_regex_literal(text, idx), "regex", "/", False

    if ch in ("'", '"'):
        return _skip_quoted_string(text, idx), "string", ch, False

    if ch == "`":
        return _skip_template_literal(text, idx), "string", "`", False

    return idx, prev_kind, prev_text, False


def _read_js_token(text: str, idx: int) -> tuple[int, str, str]:
    ch = text[idx]
    if ch == "=" and idx + 1 < len(text) and text[idx + 1] == ">":
        return idx + 2, "punct", "=>"
    if ch.isalpha() or ch in ("_", "$"):
        j = idx + 1
        while j < len(text) and (text[j].isalnum() or text[j] in ("_", "$")):
            j += 1
        return j, "ident", text[idx:j]
    if ch.isdigit():
        j = idx + 1
        while j < len(text) and (text[j].isalnum() or text[j] in ("_", ".")):
            j += 1
        return j, "number", text[idx:j]
    if ch in (")", "]"):
        return idx + 1, "close", ch
    return idx + 1, "punct", ch


def _skip_ws_and_comments(text: str, idx: int) -> int:
    while idx < len(text):
        if text[idx].isspace():
            idx += 1
        elif text.startswith("//", idx):
            nl = text.find("\n", idx + 2)
            idx = len(text) if nl == -1 else nl + 1
        elif text.startswith("/*", idx):
            end = text.find("*/", idx + 2)
            idx = len(text) if end == -1 else end + 2
        else:
            break
    return idx


def _scan_balanced_block(text: str, idx: int, open_ch: str, close_ch: str) -> int:
    """Scan from just after `open_ch` until the matching `close_ch`, skipping non-code tokens."""
    depth = 1
    prev_kind: str | None = "punct"
    prev_text = open_ch
    while idx < len(text) and depth > 0:
        next_idx, pk, pt, _ = _step_js_non_code(text, idx, prev_kind, prev_text)
        if next_idx != idx:
            idx, prev_kind, prev_text = next_idx, pk, pt
            continue
        ch = text[idx]
        if ch == open_ch:
            depth += 1
            idx += 1
            prev_kind, prev_text = "punct", open_ch
        elif ch == close_ch:
            depth -= 1
            idx += 1
            prev_kind, prev_text = "close", close_ch
            if depth == 0:
                return idx
        else:
            idx, prev_kind, prev_text = _read_js_token(text, idx)
    return idx


def _extract_window_open_calls(text: str) -> list[list[str]]:
    """Return top-level argument lists for every `window.open(...)` call in `text`."""
    calls: list[list[str]] = []
    idx = 0
    prev_kind: str | None = None
    prev_text = ""

    while idx < len(text):
        next_idx, pk, pt, _ = _step_js_non_code(text, idx, prev_kind, prev_text)
        if next_idx != idx:
            idx, prev_kind, prev_text = next_idx, pk, pt
            continue

        end_idx, tok_kind, tok_text = _read_js_token(text, idx)
        if tok_kind == "ident" and tok_text == "window":
            p = _skip_ws_and_comments(text, end_idx)
            if p < len(text) and text[p] == ".":
                p = _skip_ws_and_comments(text, p + 1)
                if p < len(text) and (text[p].isalpha() or text[p] in ("_", "$")):
                    open_end, open_kind, open_tok = _read_js_token(text, p)
                    if open_kind == "ident" and open_tok == "open":
                        p = _skip_ws_and_comments(text, open_end)
                        if p < len(text) and text[p] == "(":
                            p += 1
                            depth = 1
                            buf: list[str] = []
                            args: list[str] = []
                            ap_kind: str | None = "punct"
                            ap_text = "("

                            while p < len(text) and depth > 0:
                                np, npk, npt, is_comment = _step_js_non_code(text, p, ap_kind, ap_text)
                                if np != p:
                                    if not is_comment:
                                        buf.append(text[p:np])
                                    p, ap_kind, ap_text = np, npk, npt
                                    continue

                                ach = text[p]
                                if ach == "(":
                                    depth += 1
                                    buf.append(ach)
                                    p += 1
                                    ap_kind, ap_text = "punct", "("
                                elif ach == ")":
                                    depth -= 1
                                    if depth == 0:
                                        last_arg = "".join(buf).strip()
                                        if last_arg:
                                            args.append(last_arg)
                                        p += 1
                                        break
                                    buf.append(ach)
                                    p += 1
                                    ap_kind, ap_text = "close", ")"
                                elif ach == "," and depth == 1:
                                    args.append("".join(buf).strip())
                                    buf.clear()
                                    p += 1
                                    ap_kind, ap_text = "punct", ","
                                else:
                                    ep, ek, et = _read_js_token(text, p)
                                    buf.append(text[p:ep])
                                    p, ap_kind, ap_text = ep, ek, et

                            if depth == 0:
                                calls.append(args)
                                idx, prev_kind, prev_text = p, "close", ")"
                                continue

        idx, prev_kind, prev_text = end_idx, tok_kind, tok_text

    return calls


def _extract_html_value_from_object(obj_body: str) -> str | None:
    """Extract the `__html` property value expression from an object literal body."""
    idx = 0
    prev_kind: str | None = "punct"
    prev_text = "{"
    brace_depth = 0
    paren_depth = 0
    bracket_depth = 0

    while idx < len(obj_body):
        next_idx, pk, pt, _ = _step_js_non_code(obj_body, idx, prev_kind, prev_text)
        if next_idx != idx:
            idx, prev_kind, prev_text = next_idx, pk, pt
            continue

        end_idx, tok_kind, tok_text = _read_js_token(obj_body, idx)
        if brace_depth == 0 and paren_depth == 0 and bracket_depth == 0:
            if tok_kind == "ident" and tok_text == "__html":
                p = _skip_ws_and_comments(obj_body, end_idx)
                if p < len(obj_body) and obj_body[p] == ":":
                    val_start = _skip_ws_and_comments(obj_body, p + 1)
                    q = val_start
                    vp_kind: str | None = "punct"
                    vp_text = ":"
                    b_d = p_d = k_d = 0
                    while q < len(obj_body):
                        nq, npk, npt, _ = _step_js_non_code(obj_body, q, vp_kind, vp_text)
                        if nq != q:
                            q, vp_kind, vp_text = nq, npk, npt
                            continue
                        ch = obj_body[q]
                        if ch == "{":
                            b_d += 1
                        elif ch == "}":
                            b_d = max(0, b_d - 1)
                        elif ch == "(":
                            p_d += 1
                        elif ch == ")":
                            p_d = max(0, p_d - 1)
                        elif ch == "[":
                            k_d += 1
                        elif ch == "]":
                            k_d = max(0, k_d - 1)
                        elif ch == "," and b_d == 0 and p_d == 0 and k_d == 0:
                            break
                        eq, ek, et = _read_js_token(obj_body, q)
                        q, vp_kind, vp_text = eq, ek, et
                    return obj_body[val_start:q].strip()

        if tok_text == "{":
            brace_depth += 1
        elif tok_text == "}":
            brace_depth = max(0, brace_depth - 1)
        elif tok_text == "(":
            paren_depth += 1
        elif tok_text == ")":
            paren_depth = max(0, paren_depth - 1)
        elif tok_text == "[":
            bracket_depth += 1
        elif tok_text == "]":
            bracket_depth = max(0, bracket_depth - 1)
        idx, prev_kind, prev_text = end_idx, tok_kind, tok_text

    return None


def _extract_dangerously_set_inner_html_exprs(text: str) -> list[str]:
    """Balance-aware extractor for every `dangerouslySetInnerHTML={...}` expression in `text`."""
    exprs: list[str] = []
    idx = 0
    prev_kind: str | None = None
    prev_text = ""

    while idx < len(text):
        next_idx, pk, pt, _ = _step_js_non_code(text, idx, prev_kind, prev_text)
        if next_idx != idx:
            idx, prev_kind, prev_text = next_idx, pk, pt
            continue

        end_idx, tok_kind, tok_text = _read_js_token(text, idx)
        if tok_kind == "ident" and tok_text == "dangerouslySetInnerHTML":
            p = _skip_ws_and_comments(text, end_idx)
            if p < len(text) and text[p] == "=":
                p = _skip_ws_and_comments(text, p + 1)
                if p < len(text) and text[p] == "{":
                    outer_end = _scan_balanced_block(text, p + 1, "{", "}")
                    jsx_inner = text[p + 1 : outer_end - 1]
                    inner_pos = _skip_ws_and_comments(jsx_inner, 0)
                    if inner_pos < len(jsx_inner) and jsx_inner[inner_pos] == "{":
                        obj_end = _scan_balanced_block(jsx_inner, inner_pos + 1, "{", "}")
                        obj_body = jsx_inner[inner_pos + 1 : obj_end - 1]
                        html_val = _extract_html_value_from_object(obj_body)
                        exprs.append(html_val if html_val is not None else jsx_inner.strip())
                    else:
                        exprs.append(jsx_inner.strip())
                    idx, prev_kind, prev_text = outer_end, "close", "}"
                    continue

        idx, prev_kind, prev_text = end_idx, tok_kind, tok_text

    return exprs


def _extract_js_function_body(text: str, func_name: str) -> str:
    """Return the braced body of `function <func_name>(...) [: ReturnType] { ... }`."""
    match = re.search(rf"\bfunction\s+{re.escape(func_name)}\s*\(", text)
    assert match, f"Expected function '{func_name}' to exist"
    paren_end = _scan_balanced_block(text, match.end(), "(", ")")
    pos = _skip_ws_and_comments(text, paren_end)
    if pos < len(text) and text[pos] == ":":
        pos += 1
        p_d = k_d = a_d = 0
        prev_kind: str | None = "punct"
        prev_text = ":"
        while pos < len(text):
            np, npk, npt, _ = _step_js_non_code(text, pos, prev_kind, prev_text)
            if np != pos:
                pos, prev_kind, prev_text = np, npk, npt
                continue
            ep, ek, et = _read_js_token(text, pos)
            if et == "{" and p_d == 0 and k_d == 0 and a_d == 0:
                break
            if et == "(":
                p_d += 1
            elif et == ")":
                p_d = max(0, p_d - 1)
            elif et == "[":
                k_d += 1
            elif et == "]":
                k_d = max(0, k_d - 1)
            elif et == "<":
                a_d += 1
            elif et == ">" and prev_text != "=":
                a_d = max(0, a_d - 1)
            pos, prev_kind, prev_text = ep, ek, et
    assert pos < len(text) and text[pos] == "{", (
        f"Expected '{{' opening body for function '{func_name}'"
    )
    brace_end = _scan_balanced_block(text, pos + 1, "{", "}")
    return text[pos:brace_end]


def _assert_no_unsafe_dangerously_set_inner_html() -> None:
    src_dir = REPO_ROOT / "src"
    violations: list[str] = []
    for file_path in sorted(src_dir.rglob("*")):
        if not file_path.is_file() or file_path.suffix.lower() not in _JS_SCAN_EXTS:
            continue
        rel_path = file_path.relative_to(REPO_ROOT).as_posix()
        if rel_path in _KNOWN_SAFE_DANGEROUS_HTML_FILES:
            continue
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        for expr in _extract_dangerously_set_inner_html_exprs(text):
            if not re.search(r"\bsanitizeHtml\s*\(", expr) or "sanitizeHtml" not in text:
                violations.append(f"{rel_path}: dangerouslySetInnerHTML={{ __html: {expr} }}")

    assert violations == [], (
        "All dangerouslySetInnerHTML usages in src/ must wrap HTML in sanitizeHtml(): "
        f"{violations}"
    )


def test_extract_window_open_calls_parser_edge_cases() -> None:
    sample = """
    // window.open("https://commented.example.com", "_blank")
    /* window.open("https://block-comment.example.com") */
    const re = /['")]/;
    const single = window.open("https://one-arg.example.com");
    const zero = window.open();
    const zeroWithComment = window.open(/* nothing */);
    const tpl = window.open(`/trace/${`a${`b`}`}`, `_BLANK`, 'noopener,noreferrer');
    function f() { return /['")]/; }
    """
    calls = _extract_window_open_calls(sample)
    assert calls == [
        ['"https://one-arg.example.com"'],
        [],
        [],
        ['`/trace/${`a${`b`}`}`', "`_BLANK`", "'noopener,noreferrer'"],
    ]

    # Call-specific print-preview exemption checks
    assert _find_window_open_violations(
        "src/lib/pollinationCertificate.ts",
        'const w = window.open("", "_blank", "width=840"); if (w) w.opener = null;',
    ) == []
    assert _find_window_open_violations(
        "src/lib/pollinationCertificate.ts",
        "const w = window.open('', '_blank'); if (w) w.opener = null;",
    ) == []
    assert len(
        _find_window_open_violations(
            "src/lib/pollinationCertificate.ts",
            'const w = window.open("", "_blank");',
        )
    ) == 1
    assert len(
        _find_window_open_violations(
            "src/lib/pollinationCertificate.ts",
            'const w = window.open("https://example.com", "_blank"); if (w) w.opener = null;',
        )
    ) == 1
    assert _find_window_open_violations(
        "src/lib/pollinationCertificate.ts",
        'const w = window.open("https://example.com", "_blank", "noopener,noreferrer"); if (w) w.opener = null;',
    ) == []


def test_extract_dangerously_set_inner_html_exprs_balanced_braces() -> None:
    sample = """
    // <div dangerouslySetInnerHTML={{ __html: raw }} />
    <p>We've got news and bees' honey.</p>
    const a = <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(item.html || { a: "}" }.a) }} />;
    const b = <div dangerouslySetInnerHTML={{ __html: `<span>${x}</span>` }} />;
    """
    exprs = _extract_dangerously_set_inner_html_exprs(sample)
    assert exprs == [
        'sanitizeHtml(item.html || { a: "}" }.a)',
        "`<span>${x}</span>`",
    ]


def test_harvest_export_no_hardcoded_farmer_name() -> None:
    """Ensure harvest export and ApiariesPage certificates/cards never hardcode static farmer/yield data."""
    export_path = REPO_ROOT / "src" / "lib" / "harvest-export.ts"
    text = export_path.read_text(encoding="utf-8")
    assert not re.search(r"timothy\s+nduva", text, re.IGNORECASE), (
        "src/lib/harvest-export.ts must not hardcode 'Timothy Nduva' as a static farmer name"
    )

    apiaries_path = REPO_ROOT / "src" / "components" / "ApiariesPage.tsx"
    apiaries_text = apiaries_path.read_text(encoding="utf-8")
    assert "843.0 kg KEBS Certified" not in apiaries_text, (
        "ApiariesPage.tsx must not hardcode '843.0 kg KEBS Certified'"
    )

    batch_cert_body = _extract_js_function_body(apiaries_text, "downloadBatchCert")
    assert not re.search(r"timothy\s+nduva", batch_cert_body, re.IGNORECASE), (
        "ApiariesPage.tsx downloadBatchCert must not hardcode 'Timothy Nduva'"
    )

    harvest_cert_body = _extract_js_function_body(apiaries_text, "downloadHarvestCert")
    assert not re.search(r"timothy\s+nduva", harvest_cert_body, re.IGNORECASE), (
        "ApiariesPage.tsx downloadHarvestCert must not hardcode 'Timothy Nduva'"
    )
    assert "843.0 kg" not in harvest_cert_body, (
        "ApiariesPage.tsx downloadHarvestCert must not hardcode '843.0 kg'"
    )

    assert not re.search(
        r"Acres\s*·\s*Lead Beekeeper:\s*Timothy\s+Nduva",
        apiaries_text,
        re.IGNORECASE,
    ), "ApiariesPage.tsx apiary card footer must not hardcode 'Lead Beekeeper: Timothy Nduva'"

    # Verify initial formData state and '+ Add Apiary' click defaults do not pre-fill Timothy Nduva
    form_state_marker = "const [formData, setFormData] = useState("
    form_state_idx = apiaries_text.find(form_state_marker)
    assert form_state_idx != -1, "Expected formData useState in ApiariesPage.tsx"
    form_state_end = _scan_balanced_block(
        apiaries_text, form_state_idx + len(form_state_marker), "(", ")"
    )
    form_state_block = apiaries_text[form_state_idx:form_state_end]
    assert not re.search(r"timothy\s+nduva", form_state_block, re.IGNORECASE), (
        "ApiariesPage.tsx initial formData defaults must not pre-fill 'Timothy Nduva'"
    )

    add_apiary_label_idx = apiaries_text.find("Add Apiary")
    assert add_apiary_label_idx != -1, "Expected '+ Add Apiary' button in ApiariesPage.tsx"
    add_btn_start = apiaries_text.rfind("<button", 0, add_apiary_label_idx)
    assert add_btn_start != -1, "Expected enclosing <button> for '+ Add Apiary'"
    add_btn_snippet = apiaries_text[add_btn_start:add_apiary_label_idx]
    reset_marker = "setFormData("
    reset_idx = add_btn_snippet.find(reset_marker)
    assert reset_idx != -1, "Expected setFormData(...) reset inside '+ Add Apiary' handler"
    reset_abs_start = add_btn_start + reset_idx + len(reset_marker)
    reset_end = _scan_balanced_block(apiaries_text, reset_abs_start, "(", ")")
    add_apiary_defaults = apiaries_text[add_btn_start + reset_idx : reset_end]
    assert not re.search(r"timothy\s+nduva", add_apiary_defaults, re.IGNORECASE), (
        "ApiariesPage.tsx '+ Add Apiary' defaults must not pre-fill 'Timothy Nduva'"
    )


def _is_empty_string_literal(expr: str) -> bool:
    """Return True when a JS/TS expression is an empty single- or double-quoted string."""
    return expr.strip() in ('""', "''")


def _find_window_open_violations(rel_path: str, text: str) -> list[str]:
    """Return reverse-tabnabbing violations for `window.open(...)` calls in a source file."""
    violations: list[str] = []
    has_opener_null = bool(re.search(r"\.opener\s*=\s*null\b", text))

    for args in _extract_window_open_calls(text):
        if not args:
            continue
        if (
            rel_path in _PRINT_PREVIEW_ALLOWED_FILES
            and has_opener_null
            and _is_empty_string_literal(args[0])
        ):
            continue
        if len(args) == 1:
            violations.append(f"{rel_path}: 1-arg window.open({args[0]})")
        elif len(args) >= 2 and re.fullmatch(r"""(['"`])_blank\1""", args[1].strip(), re.IGNORECASE):
            features = args[2].lower() if len(args) >= 3 else ""
            if "noopener" not in features:
                violations.append(f"{rel_path}: window.open({', '.join(args)})")

    return violations


def test_window_open_blank_uses_noopener_and_careers_sanitizes_html() -> None:
    """Prevent reverse tabnabbing across all of src/ and verify XSS/escaping hardening."""
    violations: list[str] = []
    src_dir = REPO_ROOT / "src"
    for file_path in sorted(src_dir.rglob("*")):
        if not file_path.is_file() or file_path.suffix.lower() not in _JS_SCAN_EXTS:
            continue
        rel_path = file_path.relative_to(REPO_ROOT).as_posix()
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        violations.extend(_find_window_open_violations(rel_path, text))

    assert violations == [], (
        "Every 1-arg or '_blank' window.open() call in src/ must pass 'noopener' "
        f"(or pass an empty URL with win.opener = null in approved print helpers): {violations}"
    )

    # Assert approved print-preview helpers sever opener and escape interpolated HTML
    for rel_preview in sorted(_PRINT_PREVIEW_ALLOWED_FILES):
        preview_text = (REPO_ROOT / rel_preview).read_text(encoding="utf-8")
        assert re.search(r"\.opener\s*=\s*null\b", preview_text), (
            f"{rel_preview} must explicitly set win.opener = null on print preview windows"
        )

    for rel_escape_file in (
        "src/lib/pollinationCertificate.ts",
        "src/lib/pollinationPhenologyAndReports.ts",
    ):
        escape_text = (REPO_ROOT / rel_escape_file).read_text(encoding="utf-8")
        assert "escapeHtml(" in escape_text, (
            f"{rel_escape_file} must sanitize interpolated HTML fields with escapeHtml("
        )

    _assert_no_unsafe_dangerously_set_inner_html()

    careers_path = REPO_ROOT / "src" / "pages" / "Careers.tsx"
    careers_text = careers_path.read_text(encoding="utf-8")
    assert re.search(
        r"""import\s*\{[^}]*\bsanitizeHtml\b[^}]*\}\s*from\s*["']@/lib/sanitizeHtml["']""",
        careers_text,
    ), "Careers.tsx must import sanitizeHtml from '@/lib/sanitizeHtml'"
    html_usages = _extract_dangerously_set_inner_html_exprs(careers_text)
    assert html_usages, "Expected dangerouslySetInnerHTML usage check in Careers.tsx"
    for expr in html_usages:
        assert "sanitizeHtml(" in expr, (
            f"Unsanitized dangerouslySetInnerHTML in Careers.tsx: {expr}"
        )


def test_sanitize_html_strips_style_and_checks_target_case_insensitively() -> None:
    """Verify sanitizeHtml.ts strips style attributes and normalizes target case."""
    sanitize_path = REPO_ROOT / "src" / "lib" / "sanitizeHtml.ts"
    text = sanitize_path.read_text(encoding="utf-8")

    tree_body = _extract_js_function_body(text, "sanitizeElementTree")
    fallback_body = _extract_js_function_body(text, "sanitizeHtmlFallback")

    assert re.search(r"""["']style["']""", tree_body), (
        "sanitizeElementTree in sanitizeHtml.ts must strip 'style' attributes"
    )
    assert re.search(r"""\bstyle\b""", fallback_body), (
        "sanitizeHtmlFallback in sanitizeHtml.ts must strip 'style' attributes"
    )
    assert re.search(
        r"""getAttribute\(\s*["']target["']\s*\)[^\n;]*\.toLowerCase\s*\(""",
        tree_body,
    ), "sanitizeElementTree in sanitizeHtml.ts must check target attribute case-insensitively with toLowerCase()"


def _assert_backend_route_has_auth_dependency(rel_path: str, func_name: str) -> None:
    """Verify via AST that a backend FastAPI route declares a non-optional auth Depends(...)."""
    tree = ast.parse((REPO_ROOT / rel_path).read_text(encoding="utf-8"), filename=rel_path)
    target = next(
        (
            node
            for node in ast.walk(tree)
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == func_name
        ),
        None,
    )
    assert target is not None, f"Route handler '{func_name}' not found in {rel_path}"

    allowed_auth_deps = {"get_current_user", "check_admin_role", "require_admin", "get_user_id"}
    defaults = [*target.args.defaults, *(d for d in target.args.kw_defaults if d is not None)]
    for default in defaults:
        if (
            isinstance(default, ast.Call)
            and isinstance(default.func, ast.Name)
            and default.func.id == "Depends"
            and default.args
        ):
            dep = default.args[0]
            dep_name = dep.attr if isinstance(dep, ast.Attribute) else (dep.id if isinstance(dep, ast.Name) else "")
            if dep_name in allowed_auth_deps:
                return

    raise AssertionError(
        f"{rel_path}:{func_name} must require authentication via Depends({sorted(allowed_auth_deps)})"
    )


def test_protected_endpoints_require_authentication() -> None:
    """Verify all newly hardened mutation/report/registry endpoints enforce JWT auth."""
    import api.index as index_mod

    client = TestClient(app)

    # Vercel-native endpoints on api.index.app (always mounted)
    assert client.post(
        "/api/v1/reports/generate",
        json={"type": "season", "file_format": "PDF"},
    ).status_code == 401
    assert client.get("/api/v1/reports").status_code == 401

    assert client.post("/api/v1/shop/wishlist/prod-1").status_code == 401
    assert client.delete("/api/v1/shop/wishlist/prod-1").status_code == 401

    # Backend-router endpoints: always verify auth dependency in AST, and verify live HTTP when mounted
    backend_targets = (
        ("backend/app/api/api_v1/endpoints/sensors.py", "update_sensor_telemetry"),
        ("backend/app/api/api_v1/endpoints/meters.py", "create_meter"),
        ("backend/app/api/api_v1/endpoints/blog.py", "create_blog_post"),
        ("backend/app/api/api_v1/endpoints/traceability.py", "record_sensor_data"),
        ("backend/app/api/api_v1/endpoints/beeyield.py", "update_infrastructure_registry"),
        ("backend/app/api/api_v1/endpoints/ai.py", "generate_blurb"),
    )
    for rel_path, func_name in backend_targets:
        _assert_backend_route_has_auth_dependency(rel_path, func_name)

    if getattr(index_mod, "_api_router_loaded", False):
        assert client.post(
            "/api/v1/sensors/H26110038001/telemetry",
            json={"temperature_c": 34.5},
        ).status_code == 401

        assert client.post(
            "/api/v1/meters/devices",
            json={"building_id": "b1", "meter_type": "Water", "meter_number": "M-1"},
        ).status_code in (401, 403)

        assert client.post(
            "/api/v1/blog/posts",
            json={"title": "Test", "excerpt": "Test", "content": "Test", "category": "bees"},
        ).status_code in (401, 403)

        assert client.post(
            "/api/v1/traceability/sensors",
            json={
                "hive_id": "h1",
                "temperature_celsius": 34.5,
                "humidity_percent": 55.0,
                "weight_kg": 22.0,
                "sound_level_db": 45.0,
                "battery_level": 90.0,
            },
        ).status_code in (401, 403)

        assert client.patch(
            "/api/v1/beeyield/infrastructure-registry/H26110038001",
            json={"status": "active"},
        ).status_code in (401, 403)

        assert client.post(
            "/api/v1/ai/generate-blurb",
            json={"floral_type": "Acacia", "location": "Kenya", "harvest_year": "2026"},
        ).status_code in (401, 403)


def _assert_backend_download_report_checks_ownership() -> None:
    """Verify via AST that reports.py:download_report checks user_id ownership and can raise 403."""
    rel_path = "backend/app/api/api_v1/endpoints/reports.py"
    _assert_backend_route_has_auth_dependency(rel_path, "download_report")

    tree = ast.parse((REPO_ROOT / rel_path).read_text(encoding="utf-8"), filename=rel_path)
    funcs = {
        node.name: node
        for node in ast.walk(tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    }
    target = funcs.get("download_report")
    assert target is not None, f"Route handler 'download_report' not found in {rel_path}"

    # Traverse download_report and any same-module helpers it calls
    visited: set[str] = set()
    queue = [target]
    reachable: list[ast.AST] = []
    while queue:
        fn = queue.pop()
        if fn.name in visited:
            continue
        visited.add(fn.name)
        reachable.append(fn)
        for sub in ast.walk(fn):
            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name) and sub.func.id in funcs:
                queue.append(funcs[sub.func.id])

    has_user_id_compare = False
    has_403_status = False
    for fn in reachable:
        for node in ast.walk(fn):
            if isinstance(node, ast.Compare):
                has_uid_name = any(
                    isinstance(sub, ast.Name) and sub.id == "user_id" for sub in ast.walk(node)
                )
                has_uid_key = any(
                    isinstance(sub, ast.Constant) and sub.value == "user_id"
                    for sub in ast.walk(node)
                )
                if has_uid_name and has_uid_key:
                    has_user_id_compare = True
            if isinstance(node, ast.Constant) and node.value == 403:
                has_403_status = True
            if isinstance(node, ast.Attribute) and node.attr == "HTTP_403_FORBIDDEN":
                has_403_status = True

    assert has_user_id_compare, (
        f"{rel_path}:download_report must check record 'user_id' ownership against current user_id"
    )
    assert has_403_status, (
        f"{rel_path}:download_report must raise HTTP 403 when report is owned by another user"
    )


def test_report_download_enforces_owner_authorization(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """AuthZ/IDOR regression: downloading another user's report PDF must return 403."""
    import api.index as index_mod

    _assert_backend_download_report_checks_ownership()

    filename = "beeyield_season_20261218_000000.pdf"
    owner_uid = "owner-user-123"
    attacker_uid = "other-user-456"

    # Serverless fallback handler on api.index.app (always mounted)
    async def _fake_require_verified_user(_request):
        return {"id": attacker_uid, "sub": attacker_uid}, None

    monkeypatch.setattr(index_mod, "require_verified_user", _fake_require_verified_user)
    monkeypatch.setattr(
        index_mod,
        "GENERATED_REPORTS_STORE",
        [
            {
                "id": "job-owner-1",
                "job_id": "job-owner-1",
                "user_id": owner_uid,
                "file_name": filename,
                "status": "completed",
            }
        ],
    )
    vercel_client = TestClient(app)
    r_vercel = vercel_client.get(f"/api/v1/reports/download/{filename}")
    assert r_vercel.status_code == 403

    # Backend FastAPI router handler (mounted when full backend deps are present)
    if getattr(index_mod, "_api_router_loaded", False):
        import app.api.api_v1.endpoints.reports as reports_mod

        reports_files_dir = tmp_path / "generated_reports_files"
        owner_dir = reports_files_dir / owner_uid
        owner_dir.mkdir(parents=True, exist_ok=True)
        (owner_dir / filename).write_bytes(b"%PDF-1.4\n%%EOF")
        (reports_files_dir / filename).write_bytes(b"%PDF-1.4\n%%EOF")

        reports_json = tmp_path / "generated_reports.json"
        reports_json.write_text(
            json.dumps(
                [
                    {
                        "id": "job-owner-1",
                        "user_id": owner_uid,
                        "report_type": "season",
                        "file_format": "PDF",
                        "status": "completed",
                        "file_name": filename,
                        "file_url": f"/api/v1/reports/download/{filename}",
                    }
                ]
            ),
            encoding="utf-8",
        )

        async def _fake_db_select(*_args, **_kwargs):
            return []

        monkeypatch.setattr(reports_mod, "DATA_DIR", tmp_path)
        monkeypatch.setattr(reports_mod, "REPORTS_FILE_PATH", reports_json)
        monkeypatch.setattr(reports_mod, "REPORTS_FILES_DIR", reports_files_dir)
        monkeypatch.setattr(reports_mod, "db_select", _fake_db_select)

        active_uid = {"sub": attacker_uid}
        backend_test_app = FastAPI()
        backend_test_app.include_router(reports_mod.router, prefix="/api/v1/reports")
        backend_test_app.dependency_overrides[reports_mod.security.get_current_user] = (
            lambda: dict(active_uid)
        )
        backend_client = TestClient(backend_test_app)

        r_idor = backend_client.get(f"/api/v1/reports/download/{filename}")
        assert r_idor.status_code == 403

        active_uid["sub"] = owner_uid
        r_owner = backend_client.get(f"/api/v1/reports/download/{filename}")
        assert r_owner.status_code == 200


def test_sensors_endpoint_no_synthetic_h261_branch() -> None:
    """Ensure IoT telemetry endpoint never reintroduces synthetic H261 fabrication branches."""
    sensors_path = REPO_ROOT / "backend" / "app" / "api" / "api_v1" / "endpoints" / "sensors.py"
    text = sensors_path.read_text(encoding="utf-8")
    assert 'startswith("H261")' not in text and "startswith('H261')" not in text, (
        "sensors.py must not contain synthetic H261 fabrication branches (startswith('H261'))"
    )
    assert not re.search(r"""\bH261\b""", text), (
        "sensors.py must not hardcode synthetic H261 device identifiers"
    )


def _resolve_ruff_cmd() -> list[str]:
    """Resolve ruff via active Python module when installed, else PATH binary."""
    if importlib.util.find_spec("ruff") is not None:
        return [sys.executable, "-m", "ruff"]
    ruff_bin = shutil.which("ruff")
    if ruff_bin:
        return [ruff_bin]
    raise AssertionError(
        "ruff is not installed as a Python module in this interpreter and was not found on PATH"
    )


def test_ruff_critical_bug_and_security_gate() -> None:
    """Run Ruff critical bug and security checks across api/ and backend/app."""
    result = subprocess.run(
        [
            *_resolve_ruff_cmd(),
            "check",
            "api",
            "backend/app",
            "--select",
            "E9,F63,F7,F82,B005,B023,B028,B905,S104",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, (
        "Ruff critical bug & security gate failed:\n"
        f"{result.stdout}\n{result.stderr}"
    )
