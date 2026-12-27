/**
 * Shared TypeScript API Contract for BeeYield AI Crawler Traffic, Referrals &
 * All-Agents Supervisor Reporting (`packages/api-contracts/src/admin-ai-traffic.ts`).
 *
 * Mirrors `public/robots.txt` (`Content-Signal: search=yes,ai-input=yes`) and
 * backs `/api/v1/ai-traffic/collect`, `/api/v1/admin/ai-traffic/summary`,
 * `/api/v1/admin/ai-traffic/supervisor-report`, and `AdminAiTrafficTab.tsx`.
 */

export const CONTENT_SIGNAL_POLICY = "search=yes, ai-input=yes, ai-train=yes" as const;

export type AiCrawlerPolicyStatus = "allowed" | "blocked";
export type AiCrawlerCategory = "ai_search" | "ai_user_fetch" | "ai_grounding" | "search_engine" | "blocked_scraper";
export type AiTrafficEventKind = "crawler_hit" | "ai_referral" | "blocked_crawler";

export interface AiCrawlerDefinition {
  id: string;
  userAgentToken: string;
  displayName: string;
  vendor: string;
  category: AiCrawlerCategory;
  policy: AiCrawlerPolicyStatus;
  contentSignal: string;
  purpose: string;
}

export const AI_CRAWLER_REGISTRY: readonly AiCrawlerDefinition[] = [
  {
    id: "gptbot",
    userAgentToken: "GPTBot",
    displayName: "GPTBot",
    vendor: "OpenAI",
    category: "ai_grounding",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "OpenAI web crawler grounding ChatGPT and GPT models in BeeYield public pages.",
  },
  {
    id: "oai-searchbot",
    userAgentToken: "OAI-SearchBot",
    displayName: "OAI-SearchBot",
    vendor: "OpenAI",
    category: "ai_search",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Indexes public BeeYield pages and llms.txt for ChatGPT Search citations.",
  },
  {
    id: "chatgpt-user",
    userAgentToken: "ChatGPT-User",
    displayName: "ChatGPT-User",
    vendor: "OpenAI",
    category: "ai_user_fetch",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "On-demand user-triggered page fetches from live ChatGPT browsing sessions.",
  },
  {
    id: "perplexitybot",
    userAgentToken: "PerplexityBot",
    displayName: "PerplexityBot",
    vendor: "Perplexity",
    category: "ai_search",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Indexes BeeYield agronomy, pSEO, and honey traceability pages for Perplexity answers.",
  },
  {
    id: "claudebot",
    userAgentToken: "ClaudeBot",
    displayName: "ClaudeBot",
    vendor: "Anthropic",
    category: "ai_grounding",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Anthropic web crawler grounding Claude knowledge in BeeYield public docs.",
  },
  {
    id: "claude-searchbot",
    userAgentToken: "Claude-SearchBot",
    displayName: "Claude-SearchBot",
    vendor: "Anthropic",
    category: "ai_search",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Real-time search indexing for Claude web-search citations.",
  },
  {
    id: "google-extended",
    userAgentToken: "Google-Extended",
    displayName: "Google-Extended",
    vendor: "Google",
    category: "ai_grounding",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Google Gemini & Vertex AI grounding access for BeeYield public content.",
  },
  {
    id: "applebot-extended",
    userAgentToken: "Applebot-Extended",
    displayName: "Applebot-Extended",
    vendor: "Apple",
    category: "ai_grounding",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Apple Intelligence grounding and Siri citation eligibility.",
  },
  {
    id: "duckassistbot",
    userAgentToken: "DuckAssistBot",
    displayName: "DuckAssistBot",
    vendor: "DuckDuckGo",
    category: "ai_search",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "DuckDuckGo DuckAssist real-time AI answer synthesis.",
  },
  {
    id: "mistralai-user",
    userAgentToken: "MistralAI-User",
    displayName: "MistralAI-User",
    vendor: "Mistral AI",
    category: "ai_user_fetch",
    policy: "allowed",
    contentSignal: CONTENT_SIGNAL_POLICY,
    purpose: "Live user-initiated page fetches from Mistral Le Chat.",
  },
  {
    id: "bytespider",
    userAgentToken: "Bytespider",
    displayName: "Bytespider",
    vendor: "ByteDance",
    category: "blocked_scraper",
    policy: "blocked",
    contentSignal: "none",
    purpose: "Explicitly disallowed in robots.txt and blocked at Edge middleware (high-volume non-attribution scraper).",
  },
] as const;

export const INVITED_AI_CRAWLER_TOKENS: readonly string[] = AI_CRAWLER_REGISTRY
  .filter((bot) => bot.policy === "allowed")
  .map((bot) => bot.userAgentToken);

export const BLOCKED_AI_CRAWLER_TOKENS: readonly string[] = AI_CRAWLER_REGISTRY
  .filter((bot) => bot.policy === "blocked")
  .map((bot) => bot.userAgentToken);

export interface AiReferrerDefinition {
  engine: string;
  vendor: string;
  hosts: readonly string[];
}

export const AI_REFERRAL_SOURCES: readonly AiReferrerDefinition[] = [
  { engine: "ChatGPT", vendor: "OpenAI", hosts: ["chatgpt.com", "chat.openai.com"] },
  { engine: "Perplexity", vendor: "Perplexity", hosts: ["perplexity.ai", "www.perplexity.ai"] },
  { engine: "Claude", vendor: "Anthropic", hosts: ["claude.ai"] },
  { engine: "Gemini", vendor: "Google", hosts: ["gemini.google.com", "aistudio.google.com"] },
  { engine: "Duck.ai", vendor: "DuckDuckGo", hosts: ["duck.ai"] },
  { engine: "Le Chat", vendor: "Mistral AI", hosts: ["chat.mistral.ai"] },
  { engine: "Copilot", vendor: "Microsoft", hosts: ["copilot.microsoft.com"] },
  { engine: "Meta AI", vendor: "Meta", hosts: ["meta.ai", "www.meta.ai"] },
] as const;

export const PRIVATE_DISALLOWED_PREFIXES: readonly string[] = [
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
] as const;

/**
 * Identify whether a User-Agent string belongs to one of the registered AI crawlers.
 * Checks more specific tokens first (e.g. `Claude-SearchBot` before `ClaudeBot`).
 */
export function classifyAiCrawlerUserAgent(userAgent: string): AiCrawlerDefinition | null {
  const ua = String(userAgent || "").toLowerCase();
  if (!ua) return null;
  const ordered = [...AI_CRAWLER_REGISTRY].sort(
    (a, b) => b.userAgentToken.length - a.userAgentToken.length
  );
  for (const bot of ordered) {
    if (ua.includes(bot.userAgentToken.toLowerCase())) {
      return bot;
    }
  }
  return null;
}

/**
 * Identify whether a document.referrer or HTTP Referer URL came from an AI answer engine.
 */
export function classifyAiReferrer(
  referrerUrl: string
): { engine: string; vendor: string; host: string } | null {
  const raw = String(referrerUrl || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    for (const src of AI_REFERRAL_SOURCES) {
      if (src.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
        return { engine: src.engine, vendor: src.vendor, host };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function isPrivateDisallowedPath(pathname: string): boolean {
  const clean = String(pathname || "/").split(/[?#]/)[0].toLowerCase();
  return PRIVATE_DISALLOWED_PREFIXES.some((prefix) => {
    if (prefix.endsWith("/")) return clean.startsWith(prefix);
    return clean === prefix || clean.startsWith(`${prefix}/`);
  });
}

// ---------------------------------------------------------------------------
// API Request & Response Contracts
// ---------------------------------------------------------------------------

export interface AiTrafficCollectRequest {
  event_kind: AiTrafficEventKind;
  path: string;
  referrer_url?: string | null;
  user_agent?: string | null;
  http_status?: number;
  source?: "edge_middleware" | "client_beacon" | "backend_middleware";
}

export interface AiBotBreakdownRow {
  bot_id: string;
  bot_name: string;
  vendor: string;
  category: AiCrawlerCategory;
  policy: AiCrawlerPolicyStatus;
  hits: number;
  unique_paths: number;
  share_pct: number;
  last_seen_utc: string | null;
}

export interface AiReferrerBreakdownRow {
  engine: string;
  vendor: string;
  host: string;
  referrals: number;
  share_pct: number;
  top_landing_path: string | null;
  last_seen_utc: string | null;
}

export interface AiTopPageRow {
  path: string;
  crawler_hits: number;
  ai_referrals: number;
  total_ai_touches: number;
  top_bot: string | null;
}

export interface AiDailySeriesPoint {
  date: string;
  crawler_hits: number;
  ai_referrals: number;
  blocked_hits: number;
}

export interface AiTrafficSummaryResponse {
  window_days: number;
  generated_at_utc: string;
  content_signal_policy: string;
  invited_bot_count: number;
  blocked_bot_count: number;
  totals: {
    crawler_hits: number;
    ai_referrals: number;
    blocked_hits: number;
    unique_crawled_paths: number;
    llms_txt_hits: number;
  };
  bots: AiBotBreakdownRow[];
  referrers: AiReferrerBreakdownRow[];
  top_pages: AiTopPageRow[];
  daily_series: AiDailySeriesPoint[];
}

export interface SupervisorAgentRecord {
  agent_id: string;
  name: string;
  group: "external_ai_crawler" | "internal_ceba_agent" | "automation_worker";
  vendor_or_module: string;
  policy_or_mode: string;
  status: "healthy" | "active_invited" | "blocked_enforced" | "idle_ready" | "attention";
  telemetry_summary: string;
  last_activity_utc: string | null;
}

export interface AiSupervisorReportResponse {
  generated_at_utc: string;
  window_days: number;
  content_signal_policy: string;
  robots_compliance: {
    content_signal_present: boolean;
    invited_crawlers_present: string[];
    invited_crawlers_missing: string[];
    bytespider_blocked: boolean;
    private_routes_protected: boolean;
  };
  external_ai_agents: SupervisorAgentRecord[];
  internal_platform_agents: SupervisorAgentRecord[];
  automation_workers: SupervisorAgentRecord[];
  totals: {
    total_agents_supervised: number;
    external_invited: number;
    external_blocked: number;
    internal_operational: number;
  };
}
