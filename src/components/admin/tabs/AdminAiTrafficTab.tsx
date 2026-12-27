import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield, supabaseCEBA } from "@/lib/supabase";
import {
  AI_CRAWLER_REGISTRY,
  CONTENT_SIGNAL_POLICY,
  type AiSupervisorReportResponse,
  type AiTrafficSummaryResponse,
} from "../../../../packages/api-contracts/src/admin-ai-traffic";

async function resolveAdminBearerToken(): Promise<string> {
  for (const client of [supabaseCEBA, supabaseBeeYield, supabase]) {
    try {
      const resp = await (
        client as unknown as {
          auth?: { getSession?: () => Promise<{ data?: { session?: { access_token?: string } } }> };
        }
      )?.auth?.getSession?.();
      if (resp?.data?.session?.access_token) {
        return String(resp.data.session.access_token);
      }
    } catch {
      // try next client
    }
  }
  return "";
}

const STATUS_PILL: Record<string, string> = {
  healthy: "bg-emerald-100 text-emerald-800 border-emerald-200",
  active_invited: "bg-emerald-50 text-emerald-900 border-emerald-200",
  blocked_enforced: "bg-red-100 text-red-800 border-red-200",
  idle_ready: "bg-sky-50 text-sky-900 border-sky-200",
  attention: "bg-amber-100 text-amber-900 border-amber-200",
};

export const AdminAiTrafficTab: React.FC = () => {
  const [days, setDays] = useState<number>(30);
  const [summary, setSummary] = useState<AiTrafficSummaryResponse | null>(null);
  const [report, setReport] = useState<AiSupervisorReportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await resolveAdminBearerToken();
      if (!token) {
        setError("Admin session token unavailable. Sign in again to inspect live AI telemetry.");
        return;
      }
      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      };
      const [sumRes, repRes] = await Promise.all([
        fetch(`/api/v1/admin/ai-traffic/summary?days=${days}`, { headers }),
        fetch(`/api/v1/admin/ai-traffic/supervisor-report?days=${days}`, { headers }),
      ]);
      if (!sumRes.ok || !repRes.ok) {
        setError(`Failed loading AI traffic telemetry (HTTP ${sumRes.status}/${repRes.status}).`);
        return;
      }
      setSummary((await sumRes.json()) as AiTrafficSummaryResponse);
      setReport((await repRes.json()) as AiSupervisorReportResponse);
    } catch {
      setError("Network error loading AI traffic & supervisor endpoints.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const compliance = report?.robots_compliance;

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <Bot className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-emerald-950">
              AI Crawler Traffic, Referrals &amp; All-Agents Supervisor
            </p>
            <p className="text-xs text-emerald-800">
              Active Policy: <code className="font-mono font-semibold">Content-Signal: {CONTENT_SIGNAL_POLICY}</code> ·{" "}
              {AI_CRAWLER_REGISTRY.filter((b) => b.policy === "allowed").length} invited AI crawlers · Bytespider blocked at robots.txt &amp; Edge.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                days === d
                  ? "bg-neutral-900 text-white"
                  : "bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50"
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Invited AI Crawler Hits
          </p>
          <p className="mt-1.5 text-2xl font-bold text-neutral-900">
            {summary?.totals.crawler_hits ?? 0}
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            {summary?.totals.unique_crawled_paths ?? 0} unique public paths ({summary?.totals.llms_txt_hits ?? 0} on llms.txt)
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            AI Engine Referrals
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700">
            {summary?.totals.ai_referrals ?? 0}
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Human visits from ChatGPT, Perplexity, Claude, Gemini &amp; Le Chat
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Blocked Scrapers (Bytespider)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-red-700">
            {summary?.totals.blocked_hits ?? 0}
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Disallowed in robots.txt + HTTP 403 at Edge middleware
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Total Supervised Agents
          </p>
          <p className="mt-1.5 text-2xl font-bold text-neutral-900">
            {report?.totals.total_agents_supervised ?? 19}
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            {report?.totals.external_invited ?? 9} invited · {report?.totals.external_blocked ?? 1} blocked · {report?.totals.internal_operational ?? 9} internal
          </p>
        </div>
      </div>

      {/* Live robots.txt Compliance Banner */}
      {compliance && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4 flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-900">
            {compliance.content_signal_present && compliance.bytespider_blocked && compliance.private_routes_protected ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-600" />
            )}
            robots.txt Live Audit:
          </span>
          <span className="text-emerald-800 font-medium">
            Content-Signal: {compliance.content_signal_present ? "PASS" : "MISSING"}
          </span>
          <span className="text-emerald-800 font-medium">
            Invited AI Bots: {compliance.invited_crawlers_present.length}/{AI_CRAWLER_REGISTRY.filter((b) => b.policy === "allowed").length}
          </span>
          <span className="text-emerald-800 font-medium">
            Bytespider Block: {compliance.bytespider_blocked ? "ENFORCED" : "MISSING"}
          </span>
          <span className="text-emerald-800 font-medium">
            Private Routes Protected: {compliance.private_routes_protected ? "PASS" : "CHECK"}
          </span>
        </div>
      )}

      {/* External AI Crawlers & Referral Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <Globe className="h-4 w-4 text-emerald-700" />
              External AI Crawler Agents (Policy &amp; {days}d Hits)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500">
                  <th className="py-2 pr-3 font-semibold">Bot</th>
                  <th className="py-2 pr-3 font-semibold">Vendor</th>
                  <th className="py-2 pr-3 font-semibold">Policy</th>
                  <th className="py-2 pr-3 font-semibold text-right">Hits</th>
                  <th className="py-2 font-semibold text-right">Paths</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(summary?.bots || []).map((bot) => (
                  <tr key={bot.bot_id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-neutral-900">{bot.bot_name}</td>
                    <td className="py-2.5 pr-3 text-neutral-600">{bot.vendor}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          bot.policy === "allowed"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-red-50 text-red-800 border-red-200"
                        }`}
                      >
                        {bot.policy === "allowed" ? "Invited" : "Blocked"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold text-neutral-900">{bot.hits}</td>
                    <td className="py-2.5 text-right text-neutral-600">{bot.unique_paths}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <ExternalLink className="h-4 w-4 text-emerald-700" />
              AI Answer-Engine Referrals
            </h3>
            {summary && summary.referrers.length > 0 ? (
              <div className="space-y-2.5">
                {summary.referrers.map((ref) => (
                  <div
                    key={`${ref.engine}-${ref.host}`}
                    className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-neutral-900">{ref.engine}</p>
                      <p className="text-neutral-500">
                        {ref.host} · Top: {ref.top_landing_path || "/"}
                      </p>
                    </div>
                    <span className="font-bold text-emerald-800">
                      {ref.referrals} ({ref.share_pct}%)
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-500">
                No AI referral clicks recorded in the last {days} days yet. Referrals from ChatGPT, Perplexity, Claude, Gemini, Duck.ai, and Le Chat appear here automatically.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-700" />
              Top Crawled &amp; Cited Pages
            </h3>
            {summary && summary.top_pages.length > 0 ? (
              <div className="space-y-2 text-xs">
                {summary.top_pages.slice(0, 6).map((p) => (
                  <div key={p.path} className="flex items-center justify-between border-b border-neutral-100 pb-1.5 last:border-0">
                    <span className="font-mono text-neutral-800 truncate max-w-[210px]">{p.path}</span>
                    <span className="text-neutral-600 shrink-0">
                      {p.crawler_hits} crawl · {p.ai_referrals} ref
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-500">
                Public landing pages, pSEO guides, and <code>/llms.txt</code> hits will populate here as bots crawl.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Internal CEBA Agents & Scheduled Workers Supervisor Table */}
      {report && (
        <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-700" />
            Internal CEBA AI Agents &amp; Automation Workers Supervisor Status
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500">
                  <th className="py-2 pr-3 font-semibold">Agent / Worker</th>
                  <th className="py-2 pr-3 font-semibold">Module</th>
                  <th className="py-2 pr-3 font-semibold">Policy / Schedule</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Supervisor Telemetry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {[...report.internal_platform_agents, ...report.automation_workers].map((agent) => (
                  <tr key={agent.agent_id}>
                    <td className="py-2.5 pr-3 font-semibold text-neutral-900">{agent.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-neutral-600">{agent.vendor_or_module}</td>
                    <td className="py-2.5 pr-3 text-neutral-700">{agent.policy_or_mode}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          STATUS_PILL[agent.status] || "bg-neutral-100 text-neutral-700 border-neutral-200"
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {agent.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-2.5 text-neutral-600">{agent.telemetry_summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAiTrafficTab;
