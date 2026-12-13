import React from "react";
import {
  Activity,
  Droplets,
  HeartPulse,
  RefreshCw,
  Scale,
  Signal,
  Thermometer,
  WifiOff,
} from "lucide-react";
import type { IoTColonyHealthSummary } from "@/lib/iot-colony-health-sync";

export interface IoTColonyHealthStatusCardProps {
  summary: IoTColonyHealthSummary;
  loading?: boolean;
  onRefresh?: () => void;
}

export const IoTColonyHealthStatusCard: React.FC<IoTColonyHealthStatusCardProps> = ({
  summary,
  loading = false,
  onRefresh,
}) => {
  if (!summary.hasConnectedIoT) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-white dark:bg-card shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <WifiOff className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <span>{summary.statusLabel} · No Telemetry Data</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background hover:bg-neutral-100 dark:hover:bg-muted text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
              Check IoT Sync
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {summary.statusMessage}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-0.5 text-[11px]">
          <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
            <div className="text-muted-foreground font-medium">Colony Health</div>
            <div className="font-bold text-sm text-foreground tabular-nums mt-0.5">—</div>
          </div>
          <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
            <div className="text-muted-foreground font-medium">Brood Temp</div>
            <div className="font-bold text-sm text-foreground tabular-nums mt-0.5">—</div>
          </div>
          <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
            <div className="text-muted-foreground font-medium">In-Hive RH</div>
            <div className="font-bold text-sm text-foreground tabular-nums mt-0.5">—</div>
          </div>
          <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
            <div className="text-muted-foreground font-medium">Pollination Force</div>
            <div className="font-bold text-sm text-foreground tabular-nums mt-0.5">—</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-card shadow-xs p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
            <HeartPulse className="w-3.5 h-3.5 text-[#1B9157]" />
          </div>
          <span>{summary.statusLabel}</span>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-600/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300">
            {summary.connectedDeviceCount} Live Sensor{summary.connectedDeviceCount === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {summary.lastSyncedAt && (
            <span className="inline-flex items-center gap-1">
              <Signal className="w-3 h-3 text-[#1B9157]" />
              Synced {new Date(summary.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-neutral-50 dark:bg-background hover:border-emerald-500/50 text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
              Sync
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{summary.statusMessage}</p>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-[11px]">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-500/10 px-3 py-2.5">
          <div className="text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1">
            <HeartPulse className="w-3 h-3 text-[#1B9157]" />
            Colony Health
          </div>
          <div className="font-bold text-base text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
            {summary.meanColonyHealthPct !== null ? `${summary.meanColonyHealthPct}%` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
          <div className="text-muted-foreground font-medium flex items-center gap-1">
            <Activity className="w-3 h-3 text-amber-600" />
            Hives/Acre Force
          </div>
          <div className="font-bold text-base text-foreground tabular-nums mt-0.5">
            {summary.colonyHealthMultiplier !== null
              ? `${Math.round(summary.colonyHealthMultiplier * 100)}%`
              : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
          <div className="text-muted-foreground font-medium flex items-center gap-1">
            <Thermometer className="w-3 h-3 text-orange-500" />
            Brood Temp
          </div>
          <div className="font-bold text-base text-foreground tabular-nums mt-0.5">
            {summary.avgBroodTempC !== null ? `${summary.avgBroodTempC}°C` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
          <div className="text-muted-foreground font-medium flex items-center gap-1">
            <Droplets className="w-3 h-3 text-sky-600" />
            In-Hive RH
          </div>
          <div className="font-bold text-base text-foreground tabular-nums mt-0.5">
            {summary.avgHumidityPct !== null ? `${summary.avgHumidityPct}%` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 px-3 py-2.5">
          <div className="text-muted-foreground font-medium flex items-center gap-1">
            <Scale className="w-3 h-3 text-[#1B9157]" />
            Avg Weight
          </div>
          <div className="font-bold text-base text-foreground tabular-nums mt-0.5">
            {summary.avgWeightKg !== null ? `${summary.avgWeightKg} kg` : "—"}
          </div>
        </div>
      </div>
    </div>
  );
};
