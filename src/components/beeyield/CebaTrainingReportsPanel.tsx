import React, { useCallback, useEffect, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessCebaTrainingReports } from "@/config/constants";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield, supabaseCEBA } from "@/lib/supabase";
import { API_BASE_URL } from "@/services/api";

interface CebaUserTrainingReportRow {
  user_id: string;
  user_email: string;
  apiary_name: string;
  report_date: string;
  hives_tracked: number;
  hive_hours_today: number;
  daily_datapoints_total: number;
  model_version: string;
  training_status: string;
  trained_at: string | null;
  latest_location: string | null;
}

interface CebaTrainingReportPayload {
  status: string;
  report_date: string;
  generated_at: string;
  daily_cron_schedule: string;
  training_mode: string;
  total_users_trained: number;
  total_hives_trained: number;
  total_hive_hours_today: number;
  combined_daily_datapoints: number;
  user_reports: CebaUserTrainingReportRow[];
  sensors_connected: false;
}

export interface CebaTrainingReportsPanelProps {
  /** Set true inside AdminDashboard so admins always see it */
  forceVisible?: boolean;
  className?: string;
}

async function getActiveAdminBearerToken(): Promise<string> {
  for (const client of [supabaseCEBA, supabaseBeeYield, supabase]) {
    try {
      const sessionResp = await (client as any)?.auth?.getSession?.();
      const accessToken = sessionResp?.data?.session?.access_token;
      if (accessToken) {
        return String(accessToken);
      }
    } catch {
      // try next client
    }
  }
  return "";
}

function formatTrainedTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  return new Date(ts).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const CebaTrainingReportsPanel: React.FC<CebaTrainingReportsPanelProps> = ({
  forceVisible = false,
  className = "",
}) => {
  const { user, beeyieldUser } = useAuth();
  const email = user?.email || beeyieldUser?.email || "";
  const authorized = forceVisible || canAccessCebaTrainingReports(email);

  const [report, setReport] = useState<CebaTrainingReportPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [trainingNow, setTrainingNow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async () => {
    if (!authorized) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getActiveAdminBearerToken();
      const res = await fetch(`${API_BASE_URL}/ceba/training/reports`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 404) {
          throw new Error(
            "Sole-admin verification required. Please sign in with the authorized admin account to view CEBA AI training reports."
          );
        }
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as CebaTrainingReportPayload;
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load CEBA AI training report");
    } finally {
      setLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleTrainNow = async () => {
    setTrainingNow(true);
    setError(null);
    try {
      const token = await getActiveAdminBearerToken();
      const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const syncRes = await fetch(`${API_BASE_URL}/ceba/training/daily-sync`, {
        method: "POST",
        headers: authHeaders,
      });
      if (!syncRes.ok) {
        if (syncRes.status === 401 || syncRes.status === 404) {
          throw new Error("Sole-admin authorization required to trigger daily CEBA AI sync.");
        }
        const j = await syncRes.json().catch(() => ({}));
        throw new Error(j.error || `Daily sync failed (HTTP ${syncRes.status})`);
      }
      const trainRes = await fetch(`${API_BASE_URL}/ceba/training/train-now`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({}),
      });
      if (!trainRes.ok) {
        if (trainRes.status === 401 || trainRes.status === 404) {
          throw new Error("Sole-admin authorization required to run CEBA AI training.");
        }
        const j = await trainRes.json().catch(() => ({}));
        throw new Error(j.error || `Training trigger failed (HTTP ${trainRes.status})`);
      }
      await fetchReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Training trigger failed");
    } finally {
      setTrainingNow(false);
    }
  };

  const downloadJsonReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ceba-ai-training-report-${report.report_date}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authorized) return null;

  return (
    <div className={`rounded-2xl border border-emerald-500/30 bg-card shadow-xs p-4 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Brain className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              CEBA AI Training Proof &amp; Audit Reports
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3 h-3" />
              {report?.status === "trained_and_active" ? "Trained & Active" : "Ready"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
              <ShieldCheck className="w-3 h-3" /> Authorized: Sole Admin
            </span>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <Clock className="w-3 h-3 text-amber-600 shrink-0" />
            <span>Auto-trains daily via cron ({report?.daily_cron_schedule || "05:00 UTC / 08:00 EAT"}) · Zero manual upload · Zero fake sensor data</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleTrainNow}
            disabled={trainingNow}
            className="h-8 px-3 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className={`w-3.5 h-3.5 ${trainingNow ? "animate-spin" : ""}`} />
            {trainingNow ? "Training CEBA AI..." : "Sync & Train Now"}
          </button>
          <button
            type="button"
            onClick={downloadJsonReport}
            disabled={!report}
            className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>
          <button
            type="button"
            onClick={fetchReport}
            disabled={loading}
            className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 px-3 py-2">
              <p className="text-[10px] text-emerald-800 dark:text-emerald-300 font-medium">Trained Data Points Today</p>
              <p className="text-base font-bold text-foreground tabular-nums">
                {report.combined_daily_datapoints.toLocaleString()}
              </p>
              <p className="text-[10px] text-muted-foreground">{report.report_date}</p>
            </div>
            <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
              <p className="text-[10px] text-muted-foreground">Users Trained</p>
              <p className="text-base font-bold text-foreground tabular-nums">{report.total_users_trained}</p>
              <p className="text-[10px] text-muted-foreground">Per-user isolated models</p>
            </div>
            <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
              <p className="text-[10px] text-muted-foreground">Hives Trained</p>
              <p className="text-base font-bold text-foreground tabular-nums">
                {report.total_hives_trained.toLocaleString()}
              </p>
              <p className="text-[10px] text-muted-foreground">{report.total_hive_hours_today.toLocaleString()} hive-hrs/day</p>
            </div>
            <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
              <p className="text-[10px] text-muted-foreground">Last Verified</p>
              <p className="text-xs font-bold text-foreground tabular-nums pt-1">
                {Number.isFinite(Date.parse(report.generated_at))
                  ? new Date(report.generated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                  : "—"}
              </p>
              <p className="text-[10px] text-muted-foreground">Auto-cron active</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground text-[11px]">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">User / Account</th>
                  <th className="px-3 py-2 text-left font-semibold">Apiary</th>
                  <th className="px-3 py-2 text-right font-semibold">Hives</th>
                  <th className="px-3 py-2 text-right font-semibold">Daily Points Trained</th>
                  <th className="px-3 py-2 text-left font-semibold">Model Version</th>
                  <th className="px-3 py-2 text-left font-semibold">Trained At</th>
                  <th className="px-3 py-2 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.user_reports.length > 0 ? (
                  report.user_reports.map((row) => (
                    <tr key={row.user_id} className="hover:bg-muted/25">
                      <td className="px-3 py-2 font-medium text-foreground truncate max-w-[180px]">
                        {row.user_email}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{row.apiary_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{row.hives_tracked}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {row.daily_datapoints_total.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{row.model_version}</td>
                      <td className="px-3 py-2 text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatTrainedTimestamp(row.trained_at)}
                      </td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {row.training_status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-muted-foreground">
                      No per-user training records synced yet today — click &quot;Sync &amp; Train Now&quot;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default CebaTrainingReportsPanel;
