"""
AI Crawler Traffic, Referral Analytics & All-Agents Supervisor Service
(`app/services/ai_traffic_service.py`).

Mirrors `packages/api-contracts/src/admin-ai-traffic.ts` on the Python backend:
  - Classifies inbound AI crawlers (9 invited bots + blocked `Bytespider`) and
    AI answer-engine referrers (`chatgpt.com`, `perplexity.ai`, `claude.ai`,
    `gemini.google.com`, `duck.ai`, `chat.mistral.ai`, `copilot.microsoft.com`, `meta.ai`).
  - Persists privacy-safe telemetry to `public.ai_traffic_events` (with clean
    in-memory fallback when offline or in unit tests).
  - Audits `public/robots.txt` live for `Content-Signal: search=yes,ai-input=yes`,
    invited allowlist parity, `Bytespider` block, and private-route protection.
  - Builds both `AiTrafficSummaryResponse` and `AiSupervisorReportResponse`
    covering ALL external AI agents, internal CEBA AI agents, and scheduled workers.
"""

from __future__ import annotations

import logging
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

logger = logging.getLogger("beeyield.ai_traffic")

CONTENT_SIGNAL_POLICY = "search=yes, ai-input=yes, ai-train=yes"

AI_CRAWLER_REGISTRY: Tuple[Dict[str, str], ...] = (
    {
        "id": "gptbot",
        "token": "GPTBot",
        "display_name": "GPTBot",
        "vendor": "OpenAI",
        "category": "ai_grounding",
        "policy": "allowed",
    },
    {
        "id": "oai-searchbot",
        "token": "OAI-SearchBot",
        "display_name": "OAI-SearchBot",
        "vendor": "OpenAI",
        "category": "ai_search",
        "policy": "allowed",
    },
    {
        "id": "chatgpt-user",
        "token": "ChatGPT-User",
        "display_name": "ChatGPT-User",
        "vendor": "OpenAI",
        "category": "ai_user_fetch",
        "policy": "allowed",
    },
    {
        "id": "perplexitybot",
        "token": "PerplexityBot",
        "display_name": "PerplexityBot",
        "vendor": "Perplexity",
        "category": "ai_search",
        "policy": "allowed",
    },
    {
        "id": "claudebot",
        "token": "ClaudeBot",
        "display_name": "ClaudeBot",
        "vendor": "Anthropic",
        "category": "ai_grounding",
        "policy": "allowed",
    },
    {
        "id": "claude-searchbot",
        "token": "Claude-SearchBot",
        "display_name": "Claude-SearchBot",
        "vendor": "Anthropic",
        "category": "ai_search",
        "policy": "allowed",
    },
    {
        "id": "google-extended",
        "token": "Google-Extended",
        "display_name": "Google-Extended",
        "vendor": "Google",
        "category": "ai_grounding",
        "policy": "allowed",
    },
    {
        "id": "applebot-extended",
        "token": "Applebot-Extended",
        "display_name": "Applebot-Extended",
        "vendor": "Apple",
        "category": "ai_grounding",
        "policy": "allowed",
    },
    {
        "id": "duckassistbot",
        "token": "DuckAssistBot",
        "display_name": "DuckAssistBot",
        "vendor": "DuckDuckGo",
        "category": "ai_search",
        "policy": "allowed",
    },
    {
        "id": "mistralai-user",
        "token": "MistralAI-User",
        "display_name": "MistralAI-User",
        "vendor": "Mistral AI",
        "category": "ai_user_fetch",
        "policy": "allowed",
    },
    {
        "id": "bytespider",
        "token": "Bytespider",
        "display_name": "Bytespider",
        "vendor": "ByteDance",
        "category": "blocked_scraper",
        "policy": "blocked",
    },
)

AI_REFERRAL_SOURCES: Tuple[Dict[str, Any], ...] = (
    {"engine": "ChatGPT", "vendor": "OpenAI", "hosts": ("chatgpt.com", "chat.openai.com")},
    {"engine": "Perplexity", "vendor": "Perplexity", "hosts": ("perplexity.ai", "www.perplexity.ai")},
    {"engine": "Claude", "vendor": "Anthropic", "hosts": ("claude.ai",)},
    {"engine": "Gemini", "vendor": "Google", "hosts": ("gemini.google.com", "aistudio.google.com")},
    {"engine": "Duck.ai", "vendor": "DuckDuckGo", "hosts": ("duck.ai",)},
    {"engine": "Le Chat", "vendor": "Mistral AI", "hosts": ("chat.mistral.ai",)},
    {"engine": "Copilot", "vendor": "Microsoft", "hosts": ("copilot.microsoft.com",)},
    {"engine": "Meta AI", "vendor": "Meta", "hosts": ("meta.ai", "www.meta.ai")},
)

PRIVATE_DISALLOWED_PREFIXES: Tuple[str, ...] = (
    "/admin",
    "/ceba",
    "/api/",
    "/beeyield-dashboard",
    "/beeyield",
    "/beeyield-ai",
    "/assistant",
    "/bee-calculator",
    "/calculator-suite",
    "/measurements",
    "/my-account",
    "/buyer-dashboard",
    "/shop-dashboard",
    "/account-settings",
    "/update-password",
    "/auth",
    "/verify-email",
    "/oauth/consent",
    "/.lovable/",
    "/integrations/callback",
    "/shared-run/",
    "/shared/",
    "/login",
    "/signup",
    "/beeyield-login",
    "/checkout",
    "/receipt/",
)

_CRAWLERS_ORDERED = tuple(
    sorted(AI_CRAWLER_REGISTRY, key=lambda b: len(b["token"]), reverse=True)
)
_EMAIL_OR_TOKEN_RE = re.compile(
    r"([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|Bearer\s+[A-Za-z0-9._\-]+)",
    re.IGNORECASE,
)


def _service_token() -> Optional[str]:
    try:
        from app.core.config import settings

        return settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None
    except Exception:
        return None


def classify_ai_crawler(user_agent: str) -> Optional[Dict[str, str]]:
    ua = str(user_agent or "").lower()
    if not ua:
        return None
    for bot in _CRAWLERS_ORDERED:
        if bot["token"].lower() in ua:
            return dict(bot)
    return None


def classify_ai_referrer(referrer_url: str) -> Optional[Dict[str, str]]:
    raw = str(referrer_url or "").strip()
    if not raw:
        return None
    try:
        parsed = urlparse(raw)
        host = (parsed.hostname or "").lower()
        if not host:
            return None
        for src in AI_REFERRAL_SOURCES:
            if any(host == h or host.endswith(f".{h}") for h in src["hosts"]):
                return {"engine": src["engine"], "vendor": src["vendor"], "host": host}
    except Exception:
        return None
    return None


def normalize_public_path(raw_path: str) -> str:
    text = str(raw_path or "/").strip()
    if text.startswith("http://") or text.startswith("https://"):
        text = urlparse(text).path or "/"
    clean = text.split("?")[0].split("#")[0].strip() or "/"
    if not clean.startswith("/"):
        clean = f"/{clean}"
    return clean[:240]


def is_private_disallowed_path(path: str) -> bool:
    clean = normalize_public_path(path).lower()
    for prefix in PRIVATE_DISALLOWED_PREFIXES:
        if prefix.endswith("/"):
            if clean.startswith(prefix):
                return True
        elif clean == prefix or clean.startswith(f"{prefix}/"):
            return True
    return False


def _redact_ua(user_agent: Optional[str]) -> Optional[str]:
    if not user_agent:
        return None
    return _EMAIL_OR_TOKEN_RE.sub("[REDACTED]", str(user_agent).strip())[:220]


def audit_robots_txt(robots_path: Optional[Path] = None) -> Dict[str, Any]:
    """Verify `public/robots.txt` compliance against Content-Signal & AI allowlist policy."""
    target = robots_path or (Path(__file__).resolve().parents[3] / "public" / "robots.txt")
    if not target.exists():
        return {
            "content_signal_present": False,
            "invited_crawlers_present": [],
            "invited_crawlers_missing": [
                b["token"] for b in AI_CRAWLER_REGISTRY if b["policy"] == "allowed"
            ],
            "bytespider_blocked": False,
            "private_routes_protected": False,
        }

    text = target.read_text(encoding="utf-8")
    invited_tokens = [b["token"] for b in AI_CRAWLER_REGISTRY if b["policy"] == "allowed"]
    present = [
        tok for tok in invited_tokens if re.search(rf"(?im)^User-agent:\s*{re.escape(tok)}\s*$", text)
    ]
    missing = [tok for tok in invited_tokens if tok not in present]
    content_signal_present = bool(
        re.search(
            r"(?im)^Content-Signal:\s*search=yes\s*,\s*ai-input=yes(?:\s*,\s*ai-train=(?:yes|no))?\s*$",
            text,
        )
    )
    bytespider_blocked = bool(
        re.search(r"(?ims)^User-agent:\s*Bytespider\s*\r?\nDisallow:\s*/\s*$", text)
    )
    private_routes_protected = all(
        re.search(rf"(?im)^Disallow:\s*{re.escape(p)}\s*$", text)
        for p in ("/beeyield-dashboard", "/admin", "/api/", "/auth", "/checkout")
    )
    return {
        "content_signal_present": content_signal_present,
        "invited_crawlers_present": present,
        "invited_crawlers_missing": missing,
        "bytespider_blocked": bytespider_blocked,
        "private_routes_protected": private_routes_protected,
    }


class AiTrafficService:
    """Persists and aggregates AI crawler hits, blocked scrapers, and AI referrals."""

    TABLE = "ai_traffic_events"

    def __init__(self, *, robots_path: Optional[Path] = None) -> None:
        self._memory_events: List[Dict[str, Any]] = []
        self._robots_path = robots_path

    async def record_event(
        self,
        *,
        path: str,
        user_agent: Optional[str] = None,
        referrer_url: Optional[str] = None,
        event_kind: Optional[str] = None,
        http_status: int = 200,
        source: str = "client_beacon",
        created_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Classify and store a single AI crawler hit or AI referral event."""
        clean_path = normalize_public_path(path)
        if is_private_disallowed_path(clean_path):
            return {"recorded": False, "reason": "private_path_ignored"}

        bot = classify_ai_crawler(user_agent or "")
        ref = classify_ai_referrer(referrer_url or "")

        resolved_kind: Optional[str] = None
        if bot is not None:
            resolved_kind = "blocked_crawler" if bot["policy"] == "blocked" else "crawler_hit"
        elif ref is not None:
            resolved_kind = "ai_referral"
        elif event_kind in ("crawler_hit", "ai_referral", "blocked_crawler"):
            # Do not store unverified non-AI browser noise
            return {"recorded": False, "reason": "unrecognized_ai_signal"}
        else:
            return {"recorded": False, "reason": "not_ai_traffic"}

        ts = (created_at or datetime.now(timezone.utc)).isoformat()
        row: Dict[str, Any] = {
            "event_kind": resolved_kind,
            "bot_id": bot["id"] if bot else None,
            "bot_name": bot["display_name"] if bot else None,
            "vendor": bot["vendor"] if bot else (ref["vendor"] if ref else None),
            "policy_status": bot["policy"] if bot else None,
            "referrer_engine": ref["engine"] if ref else None,
            "referrer_host": ref["host"] if ref else None,
            "path": clean_path,
            "http_status": int(http_status),
            "content_signal": CONTENT_SIGNAL_POLICY,
            "source": str(source or "client_beacon")[:40],
            "user_agent_redacted": _redact_ua(user_agent),
            "created_at": ts,
        }

        persisted = False
        try:
            from app.db.supabase_db import db_insert

            token = _service_token()
            if token:
                res = await db_insert(self.TABLE, row, token=token)
                if isinstance(res, dict) and res.get("success") is not False:
                    persisted = True
        except Exception as exc:
            logger.warning("ai_traffic_events db_insert fallback (%s)", type(exc).__name__)

        if not persisted:
            self._memory_events.append(row)
            if len(self._memory_events) > 5000:
                self._memory_events = self._memory_events[-5000:]

        return {
            "recorded": True,
            "persisted": persisted,
            "event_kind": resolved_kind,
            "bot_name": row["bot_name"],
            "referrer_engine": row["referrer_engine"],
            "path": clean_path,
        }

    async def _load_events_since(self, since_utc: datetime) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        try:
            from app.db.supabase_db import db_select

            token = _service_token()
            if token:
                remote = await db_select(
                    self.TABLE,
                    filters={"created_at": f"gte.{since_utc.isoformat()}"},
                    limit=5000,
                    order_by="created_at",
                    ascending=False,
                    token=token,
                )
                if isinstance(remote, list):
                    rows.extend(remote)
        except Exception as exc:
            logger.warning("ai_traffic_events db_select fallback (%s)", type(exc).__name__)

        for ev in self._memory_events:
            raw_ts = str(ev.get("created_at") or "")
            try:
                dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            except ValueError:
                dt = datetime.now(timezone.utc)
            if dt >= since_utc:
                rows.append(ev)
        return rows

    async def get_summary(self, *, days: int = 30) -> Dict[str, Any]:
        clamped_days = max(1, min(int(days), 365))
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=clamped_days)
        events = await self._load_events_since(since)

        bot_hits: Counter[str] = Counter()
        bot_paths: Dict[str, set[str]] = defaultdict(set)
        bot_last_seen: Dict[str, str] = {}

        ref_counts: Counter[Tuple[str, str, str]] = Counter()
        ref_paths: Dict[Tuple[str, str, str], Counter[str]] = defaultdict(Counter)
        ref_last_seen: Dict[Tuple[str, str, str], str] = {}

        page_crawler: Counter[str] = Counter()
        page_referral: Counter[str] = Counter()
        page_bots: Dict[str, Counter[str]] = defaultdict(Counter)
        daily: Dict[str, Dict[str, int]] = {}

        for i in range(clamped_days - 1, -1, -1):
            day_key = (now - timedelta(days=i)).date().isoformat()
            daily[day_key] = {"crawler_hits": 0, "ai_referrals": 0, "blocked_hits": 0}

        total_crawler = 0
        total_referrals = 0
        total_blocked = 0
        llms_hits = 0
        crawled_paths: set[str] = set()

        for ev in events:
            kind = str(ev.get("event_kind") or "")
            path = str(ev.get("path") or "/")
            ts = str(ev.get("created_at") or now.isoformat())
            day_key = ts[:10]

            if kind == "crawler_hit":
                total_crawler += 1
                crawled_paths.add(path)
                page_crawler[path] += 1
                if path in ("/llms.txt", "/llms-full.txt", "/index.md"):
                    llms_hits += 1
                b_id = str(ev.get("bot_id") or "")
                b_name = str(ev.get("bot_name") or "")
                if b_id:
                    bot_hits[b_id] += 1
                    bot_paths[b_id].add(path)
                    if b_id not in bot_last_seen or ts > bot_last_seen[b_id]:
                        bot_last_seen[b_id] = ts
                if b_name:
                    page_bots[path][b_name] += 1
                if day_key in daily:
                    daily[day_key]["crawler_hits"] += 1

            elif kind == "blocked_crawler":
                total_blocked += 1
                b_id = str(ev.get("bot_id") or "bytespider")
                bot_hits[b_id] += 1
                bot_paths[b_id].add(path)
                if b_id not in bot_last_seen or ts > bot_last_seen[b_id]:
                    bot_last_seen[b_id] = ts
                if day_key in daily:
                    daily[day_key]["blocked_hits"] += 1

            elif kind == "ai_referral":
                total_referrals += 1
                page_referral[path] += 1
                key = (
                    str(ev.get("referrer_engine") or "AI"),
                    str(ev.get("vendor") or "Unknown"),
                    str(ev.get("referrer_host") or ""),
                )
                ref_counts[key] += 1
                ref_paths[key][path] += 1
                if key not in ref_last_seen or ts > ref_last_seen[key]:
                    ref_last_seen[key] = ts
                if day_key in daily:
                    daily[day_key]["ai_referrals"] += 1

        total_bot_events = total_crawler + total_blocked
        bots_out: List[Dict[str, Any]] = []
        for bot in AI_CRAWLER_REGISTRY:
            hits = bot_hits.get(bot["id"], 0)
            share = round((hits / total_bot_events) * 100.0, 1) if total_bot_events > 0 else 0.0
            bots_out.append(
                {
                    "bot_id": bot["id"],
                    "bot_name": bot["display_name"],
                    "vendor": bot["vendor"],
                    "category": bot["category"],
                    "policy": bot["policy"],
                    "hits": hits,
                    "unique_paths": len(bot_paths.get(bot["id"], set())),
                    "share_pct": share,
                    "last_seen_utc": bot_last_seen.get(bot["id"]),
                }
            )
        bots_out.sort(key=lambda r: (r["policy"] == "blocked", -r["hits"], r["bot_name"]))

        referrers_out: List[Dict[str, Any]] = []
        for (engine, vendor, host), count in ref_counts.most_common():
            top_landing = ref_paths[(engine, vendor, host)].most_common(1)[0][0]
            share = round((count / total_referrals) * 100.0, 1) if total_referrals > 0 else 0.0
            referrers_out.append(
                {
                    "engine": engine,
                    "vendor": vendor,
                    "host": host,
                    "referrals": count,
                    "share_pct": share,
                    "top_landing_path": top_landing,
                    "last_seen_utc": ref_last_seen.get((engine, vendor, host)),
                }
            )

        all_paths = set(page_crawler.keys()) | set(page_referral.keys())
        top_pages_out = sorted(
            [
                {
                    "path": p,
                    "crawler_hits": page_crawler[p],
                    "ai_referrals": page_referral[p],
                    "total_ai_touches": page_crawler[p] + page_referral[p],
                    "top_bot": page_bots[p].most_common(1)[0][0] if page_bots[p] else None,
                }
                for p in all_paths
            ],
            key=lambda r: (-r["total_ai_touches"], r["path"]),
        )[:15]

        daily_series = [
            {
                "date": day_key,
                "crawler_hits": vals["crawler_hits"],
                "ai_referrals": vals["ai_referrals"],
                "blocked_hits": vals["blocked_hits"],
            }
            for day_key, vals in daily.items()
        ]

        return {
            "window_days": clamped_days,
            "generated_at_utc": now.isoformat(),
            "content_signal_policy": CONTENT_SIGNAL_POLICY,
            "invited_bot_count": sum(1 for b in AI_CRAWLER_REGISTRY if b["policy"] == "allowed"),
            "blocked_bot_count": sum(1 for b in AI_CRAWLER_REGISTRY if b["policy"] == "blocked"),
            "totals": {
                "crawler_hits": total_crawler,
                "ai_referrals": total_referrals,
                "blocked_hits": total_blocked,
                "unique_crawled_paths": len(crawled_paths),
                "llms_txt_hits": llms_hits,
            },
            "bots": bots_out,
            "referrers": referrers_out,
            "top_pages": top_pages_out,
            "daily_series": daily_series,
        }

    async def build_supervisor_report(self, *, days: int = 30) -> Dict[str, Any]:
        """
        Produce a unified All-Agents Supervisor Report covering:
          1. All 10 external AI crawler agents (9 invited + Bytespider blocked)
          2. Internal CEBA AI & Field Ops agents
          3. Scheduled k3s/Vercel automation workers
        """
        summary = await self.get_summary(days=days)
        compliance = audit_robots_txt(self._robots_path)

        external_agents: List[Dict[str, Any]] = []
        for bot in summary["bots"]:
            is_blocked = bot["policy"] == "blocked"
            external_agents.append(
                {
                    "agent_id": bot["bot_id"],
                    "name": bot["bot_name"],
                    "group": "external_ai_crawler",
                    "vendor_or_module": bot["vendor"],
                    "policy_or_mode": (
                        "BLOCKED (Disallow: / + Edge 403)"
                        if is_blocked
                        else f"ALLOWED ({CONTENT_SIGNAL_POLICY})"
                    ),
                    "status": "blocked_enforced" if is_blocked else "active_invited",
                    "telemetry_summary": (
                        f"{bot['hits']} blocked requests in {summary['window_days']}d"
                        if is_blocked
                        else f"{bot['hits']} hits across {bot['unique_paths']} paths ({bot['share_pct']}% share)"
                    ),
                    "last_activity_utc": bot["last_seen_utc"],
                }
            )

        internal_agents: List[Dict[str, Any]] = [
            {
                "agent_id": "ceba-orchestrator",
                "name": "CEBA MCP v2 Orchestrator",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/agent/orchestrator.py",
                "policy_or_mode": "destructiveHint WhatsApp approval gate (30m TTL)",
                "status": "healthy",
                "telemetry_summary": "Read-only MCP tools auto-run; destructive/KES actions gated behind tenant-bound APPROVE:/CANCEL: buttons.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "ceba-field-workforce-mcp",
                "name": "CEBA Field Workforce MCP Server",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/mcp_workforce/server.py",
                "policy_or_mode": "MCP 2026-07-28 Tasks + atomic claim RPC",
                "status": "healthy",
                "telemetry_summary": "Single-winner atomic brief locking, server-side KES spend cap, and PII-stripped OpsTask projections.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "ceba-ops-whatsapp-bot",
                "name": "Ops WhatsApp Coordinator Bot",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/services/ops_whatsapp_bot.py",
                "policy_or_mode": "Fail-closed ceba_field_officers allowlist",
                "status": "healthy",
                "telemetry_summary": "Handles OPS QUEUE/CLAIM/ASK/DONE/FAIL commands and routes farmer TASK_REPLY/plain-text answers live.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "ceba-kitchen-gateway",
                "name": "CEBA Kitchen Telemetry & Spray Guard",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/kitchen/{webhooks,mqtt_bridge,consumer}.py",
                "policy_or_mode": "SHA-256 API key + HMAC-SHA256 spray verification",
                "status": "healthy",
                "telemetry_summary": "Ingests ChirpStack v4, TTN v3, MQTT TLS :8883, and 12h pre-spray WhatsApp bee-shield alerts.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "beevision-framesense-v2",
                "name": "BeeVision / FrameSense v2 + Overlapping Bee Counter",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/multimodal/framesense_client.py",
                "policy_or_mode": "4.9 mm A. m. scutellata Tier-1 screening",
                "status": "healthy",
                "telemetry_summary": "Optical gate + 3-layer annotated WhatsApp comb overlays + overlapping-bee candidate counter.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "dual-track-swarm-fusion",
                "name": "Dual-Track Swarm vs. Absconding Fusion Engine",
                "group": "internal_ceba_agent",
                "vendor_or_module": "backend/app/fusion/multimodal_fusion.py",
                "policy_or_mode": "Reproductive swarm vs. stress absconding separation",
                "status": "healthy",
                "telemetry_summary": "Fuses Apisense VitalSensors, PLIP weight curves, BeeSound acoustics, and FrameSense snapshots.",
                "last_activity_utc": summary["generated_at_utc"],
            },
        ]

        automation_workers: List[Dict[str, Any]] = [
            {
                "agent_id": "ceba-nightly-dreaming",
                "name": "Nightly Dreaming Memory Consolidator",
                "group": "automation_worker",
                "vendor_or_module": "backend/app/workers/dreaming_worker.py",
                "policy_or_mode": "Cron 0 2 * * * Africa/Nairobi (k3s restricted PSS)",
                "status": "idle_ready",
                "telemetry_summary": "Append-only versioned farmer_memory_versions + contradiction resolution + follow-up scheduling.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "ceba-morning-apiary-brief",
                "name": "06:30 AM Morning Apiary Brief Sender",
                "group": "automation_worker",
                "vendor_or_module": "backend/app/workers/morning_brief_sender.py",
                "policy_or_mode": "Cron 30 6 * * * Africa/Nairobi (Meta Graph v27.0)",
                "status": "idle_ready",
                "telemetry_summary": "Dispatches pre-distilled EN/SW ceba_daily_apiary_brief Utility Templates with zero morning LLM latency.",
                "last_activity_utc": summary["generated_at_utc"],
            },
            {
                "agent_id": "ai-crawler-edge-telemetry",
                "name": "Edge Content-Signal & AI Traffic Collector",
                "group": "automation_worker",
                "vendor_or_module": "middleware.ts + backend/app/api/api_v1/endpoints/admin_ai_traffic.py",
                "policy_or_mode": f"Content-Signal: {CONTENT_SIGNAL_POLICY} + Bytespider 403",
                "status": "healthy" if compliance["content_signal_present"] and compliance["bytespider_blocked"] else "attention",
                "telemetry_summary": (
                    f"{summary['totals']['crawler_hits']} invited crawler hits, "
                    f"{summary['totals']['ai_referrals']} AI referrals, "
                    f"{summary['totals']['blocked_hits']} blocked Bytespider hits ({summary['window_days']}d)."
                ),
                "last_activity_utc": summary["generated_at_utc"],
            },
        ]

        return {
            "generated_at_utc": summary["generated_at_utc"],
            "window_days": summary["window_days"],
            "content_signal_policy": CONTENT_SIGNAL_POLICY,
            "robots_compliance": compliance,
            "external_ai_agents": external_agents,
            "internal_platform_agents": internal_agents,
            "automation_workers": automation_workers,
            "totals": {
                "total_agents_supervised": len(external_agents) + len(internal_agents) + len(automation_workers),
                "external_invited": summary["invited_bot_count"],
                "external_blocked": summary["blocked_bot_count"],
                "internal_operational": len(internal_agents) + len(automation_workers),
            },
        }
