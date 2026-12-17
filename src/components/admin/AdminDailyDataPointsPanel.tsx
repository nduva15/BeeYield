import React, { useEffect, useState } from "react";
import { Brain, Database, Download, MapPin, Radio, RefreshCw, Users } from "lucide-react";
import {
  fetchAdminDailyDataPointsSummary,
  type AdminUserDailySummaryRow,
} from "@/services/hourlyDataPointService";

export const AdminDailyDataPointsPanel: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalCebaQueued, setTotalCebaQueued] = useState(0);
  const [users, setUsers] = useState<AdminUserDailySummaryRow[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchAdminDailyDataPointsSummary();
      setTotalUsers(res.totalUsers);
      setTotalCebaQueued(res.totalCebaQueued);
      setUsers(res.users);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <section className="rounded-2xl border border-border bg-card shadow-xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-semibold text-foreground flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            Per-User Daily Data Points &amp; CEBA AI Training Pipeline
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live hourly weather, soil, air-quality, and GPS forage points collected per user/hive and queued automatically to train CEBA AI (zero IoT sensor fabrication).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/v1/ceba/training/export?format=jsonl&limit=500"
            download="ceba-hourly-training-datapoints.jsonl"
            className="h-8 px-3 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CEBA JSONL
          </a>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-600" /> Users Reporting Daily
          </p>
          <p className="text-xl font-bold text-foreground tabular-nums">{totalUsers}</p>
        </div>
        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Brain className="w-3.5 h-3.5 text-emerald-600" /> CEBA AI Training Points Queued
          </p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {totalCebaQueued.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-muted-foreground" /> IoT Sensor Policy
          </p>
          <p className="text-xs font-semibold text-foreground pt-1">
            Strict Zero-Fake Guardrail (Weather + Satellite Only)
          </p>
        </div>
      </div>

      {users.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/45 text-[11px] text-muted-foreground border-b border-border">
              <tr>
                <th className="px-3 py-2 font-semibold">User</th>
                <th className="px-3 py-2 font-semibold">Apiary</th>
                <th className="px-3 py-2 font-semibold">Exact GPS</th>
                <th className="px-3 py-2 font-semibold">Hives</th>
                <th className="px-3 py-2 font-semibold">Hourly Points</th>
                <th className="px-3 py-2 font-semibold">CEBA Queued</th>
                <th className="px-3 py-2 font-semibold">Last Synced</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {users.map((u) => (
                <tr key={u.user_id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-medium text-foreground truncate max-w-[180px]">
                    {u.user_email}
                  </td>
                  <td className="px-3 py-2 text-foreground">{u.apiary_name}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {u.latest_location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-amber-600" />
                        {u.latest_location}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{u.hives_tracked}</td>
                  <td className="px-3 py-2 font-semibold tabular-nums">{u.hourly_datapoints_total}</td>
                  <td className="px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {u.ceba_training_queued}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                    {u.last_synced_at ? new Date(u.last_synced_at).toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground text-center py-4">
          No user hourly data points have synced yet. As farmers open their dashboard weather/pollination views, their per-hive hourly data points populate here automatically.
        </p>
      )}
    </section>
  );
};

export default AdminDailyDataPointsPanel;
