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
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            <WifiOff className="w-4 h-4 text-amber-600" />
            <span>{summary.statusLabel} · No Telemetry Data</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-500/30 bg-background/70 hover:bg-background text-[11px] font-semibold"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
              Check IoT Sync
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {summary.statusMessage}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
          <div className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
            <div className="text-muted-foreground">Colony Health</div>
            <div className="font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
            <div className="text-muted-foreground">Brood Temp</div>
            <div className="font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
            <div className="text-muted-foreground">In-Hive RH</div>
            <div className="font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
            <div className="text-muted-foreground">Pollination Force</div>
            <div className="font-bold text-foreground">—</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <HeartPulse className="w-4 h-4 text-emerald-600" />
          <span>{summary.statusLabel}</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-300">
            {summary.connectedDeviceCount} Live Sensor{summary.connectedDeviceCount === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {summary.lastSyncedAt && (
            <span className="inline-flex items-center gap-1">
              <Signal className="w-3 h-3 text-emerald-600" />
              Synced {new Date(summary.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:border-emerald-500/50 text-[11px] font-semibold text-foreground"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
              Sync
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{summary.statusMessage}</p>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
        <div className="rounded-xl border border-emerald-500/20 bg-background/80 px-3 py-2">
          <div className="text-muted-foreground flex items-center gap-1">
            <HeartPulse className="w-3 h-3 text-emerald-600" />
            Colony Health
          </div>
          <div className="font-bold text-sm text-emerald-700 dark:text-emerald-300">
            {summary.meanColonyHealthPct !== null ? `${summary.meanColonyHealthPct}%` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2">
          <div className="text-muted-foreground flex items-center gap-1">
            <Activity className="w-3 h-3 text-amber-600" />
            Hives/Acre Force
          </div>
          <div className="font-bold text-sm text-foreground">
            {summary.colonyHealthMultiplier !== null
              ? `${Math.round(summary.colonyHealthMultiplier * 100)}%`
              : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2">
          <div className="text-muted-foreground flex items-center gap-1">
            <Thermometer className="w-3 h-3 text-orange-500" />
            Brood Temp
          </div>
          <div className="font-bold text-sm text-foreground">
            {summary.avgBroodTempC !== null ? `${summary.avgBroodTempC}°C` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2">
          <div className="text-muted-foreground flex items-center gap-1">
            <Droplets className="w-3 h-3 text-sky-500" />
            In-Hive RH
          </div>
          <div className="font-bold text-sm text-foreground">
            {summary.avgHumidityPct !== null ? `${summary.avgHumidityPct}%` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-2">
          <div className="text-muted-foreground flex items-center gap-1">
            <Scale className="w-3 h-3 text-emerald-600" />
            Avg Weight
          </div>
          <div className="font-bold text-sm text-foreground">
            {summary.avgWeightKg !== null ? `${summary.avgWeightKg} kg` : "—"}
          </div>
        </div>
      </div>
    </div>
  );
};
