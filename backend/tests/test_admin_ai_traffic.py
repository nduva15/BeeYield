"""
Tests for BeeYield AI Crawler Traffic Collector, Summary Rollups,
robots.txt Content-Signal Audit & All-Agents Supervisor Report API.
"""

from __future__ import annotations

from typing import Any, Dict

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.api_v1.endpoints.admin_ai_traffic import (
    get_ai_traffic_service,
    router as ai_traffic_router,
)
from app.core import security
from app.services.ai_traffic_service import (
    CONTENT_SIGNAL_POLICY,
    AiTrafficService,
    audit_robots_txt,
)


def test_robots_txt_audit_passes_content_signal_allowlist_and_bytespider_block() -> None:
    audit = audit_robots_txt()
    assert audit["content_signal_present"] is True
    assert audit["bytespider_blocked"] is True
    assert audit["private_routes_protected"] is True
    assert audit["invited_crawlers_missing"] == []
    assert len(audit["invited_crawlers_present"]) == 10


def test_ai_traffic_collect_summary_and_supervisor_report_api() -> None:
    svc = AiTrafficService()
    active_user: Dict[str, Any] = {"sub": "uid_regular", "email": "farmer@example.com"}

    app = FastAPI()
    app.include_router(ai_traffic_router, prefix="/api/v1")
    app.dependency_overrides[security.get_current_user] = lambda: active_user
    app.dependency_overrides[get_ai_traffic_service] = lambda: svc
    client = TestClient(app)

    # 1. Public collection accepts invited AI bots, blocked Bytespider, and AI referrers
    r1 = client.post(
        "/api/v1/ai-traffic/collect",
        json={
            "event_kind": "crawler_hit",
            "path": "/llms.txt",
            "user_agent": "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)",
            "source": "edge_middleware",
        },
    )
    assert r1.status_code == 200
    assert r1.json()["recorded"] is True
    assert r1.json()["bot_name"] == "OAI-SearchBot"

    r2 = client.post(
        "/api/v1/ai-traffic/collect",
        json={
            "event_kind": "crawler_hit",
            "path": "/precision-pollination",
            "user_agent": "PerplexityBot/1.0",
            "source": "edge_middleware",
        },
    )
    assert r2.json()["recorded"] is True
    assert r2.json()["bot_name"] == "PerplexityBot"

    r3 = client.post(
        "/api/v1/ai-traffic/collect",
        json={
            "event_kind": "blocked_crawler",
            "path": "/blogs/what-is-precision-pollination-why-it-matters-2026",
            "user_agent": "Mozilla/5.0 (compatible; Bytespider)",
            "http_status": 403,
            "source": "edge_middleware",
        },
    )
    assert r3.json()["recorded"] is True
    assert r3.json()["event_kind"] == "blocked_crawler"

    r4 = client.post(
        "/api/v1/ai-traffic/collect",
        json={
            "event_kind": "ai_referral",
            "path": "/crops/mangoes",
            "referrer_url": "https://chatgpt.com/c/demo-thread",
            "source": "client_beacon",
        },
    )
    assert r4.json()["recorded"] is True
    assert r4.json()["referrer_engine"] == "ChatGPT"

    # Private routes and non-AI browser noise are ignored cleanly
    r_priv = client.post(
        "/api/v1/ai-traffic/collect",
        json={"path": "/beeyield-dashboard", "user_agent": "OAI-SearchBot/1.0"},
    )
    assert r_priv.json()["recorded"] is False
    assert r_priv.json()["reason"] == "private_path_ignored"

    r_noise = client.post(
        "/api/v1/ai-traffic/collect",
        json={"path": "/", "user_agent": "Mozilla/5.0 Chrome/131.0"},
    )
    assert r_noise.json()["recorded"] is False

    # 2. Non-admin user MUST be blocked from admin summary & supervisor report (403)
    assert client.get("/api/v1/admin/ai-traffic/summary").status_code == 403
    assert client.get("/api/v1/admin/ai-traffic/supervisor-report").status_code == 403

    # 3. Server-verified admin retrieves summary & All-Agents Supervisor Report
    active_user = {
        "sub": "uid_admin",
        "email": "timothynduva349@gmail.com",
        "email_confirmed_at": "2026-01-01T00:00:00Z",
        "app_metadata": {"role": "admin"},
    }
    sum_resp = client.get("/api/v1/admin/ai-traffic/summary?days=30")
    assert sum_resp.status_code == 200
    summary = sum_resp.json()
    assert summary["content_signal_policy"] == CONTENT_SIGNAL_POLICY
    assert summary["invited_bot_count"] == 10
    assert summary["blocked_bot_count"] == 1
    assert summary["totals"]["crawler_hits"] == 2
    assert summary["totals"]["ai_referrals"] == 1
    assert summary["totals"]["blocked_hits"] == 1
    assert summary["totals"]["llms_txt_hits"] == 1
    assert summary["referrers"][0]["engine"] == "ChatGPT"

    sup_resp = client.get("/api/v1/admin/ai-traffic/supervisor-report?days=30")
    assert sup_resp.status_code == 200
    report = sup_resp.json()
    assert report["robots_compliance"]["content_signal_present"] is True
    assert report["robots_compliance"]["bytespider_blocked"] is True
    assert report["totals"]["external_invited"] == 10
    assert report["totals"]["external_blocked"] == 1
    assert report["totals"]["internal_operational"] >= 9
    assert len(report["external_ai_agents"]) == 11
    assert len(report["internal_platform_agents"]) >= 6
    assert len(report["automation_workers"]) >= 3
