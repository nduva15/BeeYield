import React, { useCallback, useEffect, useState } from "react";
import {
  BatteryCharging,
  Cpu,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  Wrench,
} from "lucide-react";

export interface EdgeNodeHealthSnapshot {
  device_id: string;
  hive_id: string;
  thermal_mode: "nominal" | "throttled" | "suspended" | "night_sleep" | string;
  soc_temp_c: number | null;
  battery_pct: number | null;
  propolis_occlusion_flagged: boolean;
  audio_duty_cycle_min: number | null;
  last_seen_epoch_s: number;
}

export interface ShadowOtaStatus {
  active_version: string | null;
  active_sha256: string | null;
  canary_version: string | null;
  canary_rollout_pct: number;
  canary_status: string;
  canary_p95_latency_ms: number | null;
  prod_p95_latency_ms: number | null;
  canary_alert_rate_per_hive_mo: number | null;
  prod_alert_rate_per_hive_mo: number | null;
}

export interface HardwareOpsOtaPanelProps {
  apiBaseUrl?: string;
  authToken?: string;
}

const THERMAL_BADGE: Record<string, { label: string; cls: string }> = {
  nominal: {
    label: "NOMINAL (10 FPS)",
    cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  throttled: {
    label: "THROTTLED (2 FPS)",
    cls: "bg-amber-100 text-amber-900 border-amber-200",
  },
  suspended: {
    label: "SUSPENDED (COOLING)",
    cls: "bg-rose-100 text-rose-900 border-rose-200",
  },
  night_sleep: {
    label: "NIGHT SLEEP",
    cls: "bg-indigo-100 text-indigo-900 border-indigo-200",
  },
};

export const HardwareOpsOtaPanel: React.FC<HardwareOpsOtaPanelProps> = ({
  apiBaseUrl = "",
  authToken,
}) => {
  const [nodes, setNodes] = useState<EdgeNodeHealthSnapshot[]>([]);
  const [ota, setOta] = useState<ShadowOtaStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/ops/hardware-status`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          nodes?: EdgeNodeHealthSnapshot[];
          ota?: ShadowOtaStatus;
        };
        setNodes(data.nodes ?? []);
        if (data.ota) setOta(data.ota);
      }
    } catch {
      // Keep cached view when offline
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, authToken]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const handleRollback = async () => {
    setRollingBack(true);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/ops/ota/rollback?reason=operator_ui_rollback`,
        {
          method: "POST",
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { ota?: ShadowOtaStatus };
        if (data.ota) setOta(data.ota);
        setNotice("Shadow canary rolled back to 0% — production weights active.");
      }
    } finally {
      setRollingBack(false);
    }
  };

  const propolisTasks = nodes.filter((n) => n.propolis_occlusion_flagged);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Field Hardware Ops, Propolis Health & Shadow Canary OTA
          </h2>
          <p className="text-xs text-slate-500">
            PRD-03 / PRD-04 / PRD-07 — Solar LiFePO4 Autonomy, Thermal Governor & Model Rollback
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchStatus()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Propolis Occlusion Maintenance Banner (Hardware Maintenance — Never a Colony Disease Alarm) */}
      {propolisTasks.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
            <Wrench className="h-4 w-4 text-amber-700" />
            Propolis Mic-Mesh Maintenance Required ({propolisTasks.length} node
            {propolisTasks.length > 1 ? "s" : ""})
          </div>
          <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
            {propolisTasks.map((n) => (
              <li key={n.device_id}>
                Clean or replace ePTFE mic mesh on{" "}
                <span className="font-mono font-semibold">{n.hive_id}</span> (
                {n.device_id}) — 14-day ≥12 dB roll-off detected in 1.5–3.0 kHz
                (hardware task, not a colony disease alert).
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Deployed Edge Nodes Table */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Deployed Edge Nodes ({nodes.length})
        </h3>
        {nodes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
            No edge telemetry bundles received yet. Nodes appear automatically once
            `/api/v1/edge/telemetry-bundle` ingests a heartbeat.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {nodes.map((node) => {
              const badge = THERMAL_BADGE[node.thermal_mode] ?? {
                label: node.thermal_mode.toUpperCase(),
                cls: "bg-slate-100 text-slate-800 border-slate-200",
              };
              return (
                <div
                  key={node.device_id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold font-mono text-slate-900">
                        {node.device_id}
                      </p>
                      <p className="text-[11px] text-slate-500">Hive: {node.hive_id}</p>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="flex items-center gap-1 text-slate-700">
                      <Thermometer className="h-3.5 w-3.5 text-rose-500" />
                      <span className="font-mono">
                        {node.soc_temp_c != null ? `${node.soc_temp_c.toFixed(1)}°C` : "—"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-700">
                      <BatteryCharging className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="font-mono">
                        {node.battery_pct != null ? `${Math.round(node.battery_pct)}%` : "—"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-700">
                      <Cpu className="h-3.5 w-3.5 text-amber-600" />
                      <span className="font-mono">
                        {node.audio_duty_cycle_min != null ? `${node.audio_duty_cycle_min}m cycle` : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Shadow Canary OTA Manager */}
      {ota && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Shadow Canary OTA Manifest
              </h3>
            </div>
            <button
              type="button"
              disabled={rollingBack || ota.canary_rollout_pct === 0}
              onClick={() => void handleRollback()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              1-Click Rollback Canary
            </button>
          </div>

          {notice && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">
              {notice}
            </p>
          )}

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-[11px] text-slate-500">Active Prod</dt>
              <dd className="font-mono font-bold text-slate-900">
                {ota.active_version ?? "Unconfigured"}
              </dd>
              <dd className="truncate font-mono text-[10px] text-slate-400">
                {ota.active_sha256 ? `sha256:${ota.active_sha256.slice(0, 12)}…` : "sha256:—"}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-[11px] text-slate-500">Canary ({ota.canary_rollout_pct}%)</dt>
              <dd className="font-mono font-bold text-amber-800">
                {ota.canary_version ?? "None"}
              </dd>
              <dd className="font-mono text-[10px] text-slate-500">{ota.canary_status}</dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-[11px] text-slate-500">p95 Latency (ms)</dt>
              <dd className="font-mono font-bold text-slate-900">
                {ota.canary_p95_latency_ms != null ? `${ota.canary_p95_latency_ms} ms` : "—"}{" "}
                <span className="font-normal text-slate-500">
                  vs {ota.prod_p95_latency_ms != null ? `${ota.prod_p95_latency_ms} ms` : "—"}
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-[11px] text-slate-500">Alerts / Hive / Mo</dt>
              <dd className="font-mono font-bold text-emerald-700">
                {ota.canary_alert_rate_per_hive_mo != null ? ota.canary_alert_rate_per_hive_mo : "—"}{" "}
                <span className="font-normal text-slate-500">
                  vs {ota.prod_alert_rate_per_hive_mo != null ? ota.prod_alert_rate_per_hive_mo : "—"} (≤0.5 target)
                </span>
              </dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
};
