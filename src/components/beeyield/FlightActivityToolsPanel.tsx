import React, { useEffect, useState } from "react";
import {
  Activity,
  CloudSun,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import {
  computeThermalFlightFactor,
  computeWindFlightFactor,
} from "@/lib/pollinationScience";
import { saveSharedPollinationContext } from "@/lib/pollinationPhenologyAndReports";

type ForecastPoint = {
  date: string;
  hour: number;
  label: string;
  tempC: number;
  windKmh: number;
  precipMm: number;
  predictedBpm: number;
  band: string;
};

interface Props {
  mode: "counter" | "forecast";
  apiaryName: string;
  latitude: number;
  longitude: number;
  hives: Array<{ id: string; name: string; status?: string }>;
  iotDevices: any[];
  onAskCeba?: (prompt: string) => void;
}

function getVpmBand(vpm: number) {
  if (vpm < 20)
    return {
      label: "Weak / Dearth",
      tone: "bg-rose-500/15 text-rose-600 border-rose-500/30",
      advice: "Low entrance traffic — inspect queen status, weather limits, or dearth feeding.",
    };
  if (vpm < 60)
    return {
      label: "Baseline Foraging",
      tone: "bg-amber-500/15 text-amber-700 border-amber-500/30",
      advice: "Normal baseline activity; continue regular monitoring.",
    };
  if (vpm < 120)
    return {
      label: "Healthy Mid-Season",
      tone: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
      advice: "Strong brood-raising and pollination foraging rate.",
    };
  if (vpm < 250)
    return {
      label: "Strong Nectar Flow",
      tone: "bg-teal-500/15 text-teal-700 border-teal-500/30",
      advice: "Heavy nectar mobilization — ensure super space to avoid honey-bound brood.",
    };
  return {
    label: "Peak / Robbing Alert",
    tone: "bg-purple-500/15 text-purple-700 border-purple-500/30",
    advice: "Extreme entrance traffic — verify healthy peak flow vs. robbing or swarm onset.",
  };
}

export const FlightActivityToolsPanel: React.FC<Props> = ({
  mode,
  apiaryName,
  latitude,
  longitude,
  hives,
  iotDevices,
  onAskCeba,
}) => {
  const deviceId = useDeviceId();

  // ── Activity Counter (VPM & 60s Field Audit) ────────────────────────────
  const [selectedHive, setSelectedHive] = useState(hives[0]?.name || "Hive 1");
  const [manualCount, setManualCount] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [running, setRunning] = useState(false);
  const [pollenPct, setPollenPct] = useState(35);
  const [savingLog, setSavingLog] = useState(false);
  const [recentLogs, setRecentLogs] = useState<any[]>([]);

  useEffect(() => {
    if (hives[0]?.name && !hives.some((h) => h.name === selectedHive)) {
      setSelectedHive(hives[0].name);
    }
  }, [hives, selectedHive]);

  useEffect(() => {
    if (!running) return;
    if (secondsLeft <= 0) {
      setRunning(false);
      toast.success(`60s audit complete: ${manualCount} bees/min`);
      return;
    }
    const id = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [running, secondsLeft, manualCount]);

  useEffect(() => {
    if (mode !== "counter") return;
    supabase
      .from("bee_flight_logs")
      .select("id, hive_label, bees_per_minute, observed_at")
      .eq("device_id", deviceId)
      .order("observed_at", { ascending: false })
      .limit(8)
      .then(({ data }) => {
        if (Array.isArray(data)) setRecentLogs(data);
      });
  }, [mode, deviceId]);

  const elapsed = Math.max(1, 60 - secondsLeft);
  const projectedVpm =
    secondsLeft === 60
      ? manualCount
      : Math.round((manualCount / elapsed) * 60);
  const vpmBand = getVpmBand(projectedVpm);

  const saveAuditLog = async () => {
    setSavingLog(true);
    const vpm = projectedVpm;
    const { error } = await supabase.from("bee_flight_logs").insert([
      {
        device_id: deviceId,
        hive_label: selectedHive,
        bees_per_minute: vpm,
        observed_at: new Date().toISOString(),
      },
    ]);
    saveSharedPollinationContext({ observedBpm: vpm });
    setSavingLog(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Saved ${vpm} bees/min for ${selectedHive} & synced to Pollination`);
    setRecentLogs((prev) => [
      {
        id: `local-${Date.now()}`,
        hive_label: selectedHive,
        bees_per_minute: vpm,
        observed_at: new Date().toISOString(),
      },
      ...prev.slice(0, 7),
    ]);
  };

  // ── 7-Day Bee Flight Forecaster (Open-Meteo Hourly BFH) ─────────────────
  const [baselineBpm, setBaselineBpm] = useState(100);
  const [florageFactor, setFlorageFactor] = useState(1.0);
  const [forecast, setForecast] = useState<ForecastPoint[]>([]);
  const [todayBfh, setTodayBfh] = useState<number | null>(null);
  const [loadingForecast, setLoadingForecast] = useState(false);

  const loadForecast = async () => {
    setLoadingForecast(true);
    try {
      const lat = Number.isFinite(latitude) && latitude !== 0 ? latitude : -2.4078;
      const lng = Number.isFinite(longitude) && longitude !== 0 ? longitude : 37.9658;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,wind_speed_10m,precipitation&forecast_days=7&timezone=auto`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      const times: string[] = data.hourly?.time || [];
      const temps: number[] = data.hourly?.temperature_2m || [];
      const winds: number[] = data.hourly?.wind_speed_10m || [];
      const precs: number[] = data.hourly?.precipitation || [];

      const pts: ForecastPoint[] = [];
      for (let i = 0; i < times.length; i++) {
        const hour = parseInt(times[i].slice(11, 13), 10);
        if (hour < 7 || hour > 19) continue;
        const t = Number(temps[i] ?? 24);
        const w = Number(winds[i] ?? 10);
        const p = Number(precs[i] ?? 0);
        const tF = computeThermalFlightFactor(t);
        const wF = computeWindFlightFactor(w);
        const pF = p < 0.1 ? 1 : p < 1 ? 0.45 : 0.05;
        const bpm = Math.round(baselineBpm * tF * wF * pF * florageFactor);
        const band =
          bpm < 20 ? "weak" : bpm < 60 ? "normal" : bpm < 120 ? "healthy" : bpm < 250 ? "strong" : "peak";
        pts.push({
          date: times[i].slice(5, 10),
          hour,
          label: `${times[i].slice(5, 10)} ${String(hour).padStart(2, "0")}h`,
          tempC: t,
          windKmh: w,
          precipMm: p,
          predictedBpm: bpm,
          band,
        });
      }
      setForecast(pts);

      const firstDate = pts[0]?.date;
      const todayPts = pts.filter((p) => p.date === firstDate);
      if (todayPts.length > 0) {
        const bfh = todayPts.reduce((sum, pt) => {
          const eff =
            computeThermalFlightFactor(pt.tempC) *
            computeWindFlightFactor(pt.windKmh) *
            (pt.precipMm < 0.1 ? 1 : pt.precipMm < 1 ? 0.45 : 0.05);
          return sum + eff;
        }, 0);
        const roundedBfh = Number(bfh.toFixed(1));
        setTodayBfh(roundedBfh);
        const meanTemp = todayPts.reduce((s, p) => s + p.tempC, 0) / todayPts.length;
        const meanWind = todayPts.reduce((s, p) => s + p.windKmh, 0) / todayPts.length;
        const meanBpm = Math.round(
          todayPts.reduce((s, p) => s + p.predictedBpm, 0) / todayPts.length
        );
        saveSharedPollinationContext({
          ambientTempC: Number(meanTemp.toFixed(1)),
          windKmh: Math.round(meanWind),
          observedBpm: meanBpm,
          observedDailyBfhHours: roundedBfh,
        });
      }
      toast.success(`Loaded ${pts.length} hourly bee flight forecasts & synced BFH`);
    } catch {
      toast.error("Could not load Open-Meteo 7-day flight forecast");
    } finally {
      setLoadingForecast(false);
    }
  };

  useEffect(() => {
    if (mode === "forecast" && forecast.length === 0 && !loadingForecast) {
      void loadForecast();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  if (mode === "counter") {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Entrance Activity Counter (VPM · IoT Synced)
                </h3>
                <p className="text-xs text-muted-foreground">
                  60-second entrance bees-per-minute audit synced to {apiaryName} ({iotDevices.length} IoT devices)
                </p>
              </div>
            </div>
            <span className={`px-3 py-1 rounded-full border text-xs font-bold ${vpmBand.tone}`}>
              {vpmBand.label}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground">Target Hive</label>
              <select
                value={selectedHive}
                onChange={(e) => setSelectedHive(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
              >
                {(hives.length > 0 ? hives : [{ id: "h1", name: "Hive 1" }]).map((h) => (
                  <option key={h.id} value={h.name}>
                    {h.name}
                  </option>
                ))}
              </select>
              <label className="text-xs font-semibold text-muted-foreground block pt-1">
                Pollen Foragers Share: {pollenPct}%
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={pollenPct}
                onChange={(e) => setPollenPct(+e.target.value)}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="rounded-2xl border border-border bg-muted/30 p-4 flex flex-col items-center justify-center text-center">
              <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                {running ? `Counting (${secondsLeft}s left)` : "Projected Bees / Min"}
              </div>
              <div className="text-4xl font-bold text-foreground font-mono my-1">
                {projectedVpm}
              </div>
              <div className="text-xs text-muted-foreground">
                Raw taps: {manualCount} · {vpmBand.advice}
              </div>
            </div>

            <div className="flex flex-col justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!running && secondsLeft === 0) {
                    setSecondsLeft(60);
                    setManualCount(0);
                  }
                  setManualCount((c) => c + 1);
                  if (!running) setRunning(true);
                }}
                className="h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Tap Bee Crossing (+1)
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {running ? "Pause" : "Start"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(60);
                    setManualCount(0);
                  }}
                  className="h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={saveAuditLog}
                  disabled={savingLog}
                  className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </div>
          </div>

          {recentLogs.length > 0 && (
            <div className="pt-3 border-t border-border">
              <div className="text-xs font-bold text-muted-foreground mb-2">
                Recent Entrance VPM Audits
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {recentLogs.slice(0, 4).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-border bg-background p-2.5 text-xs flex items-center justify-between"
                  >
                    <span className="font-semibold truncate">{log.hive_label}</span>
                    <span className="font-mono font-bold text-emerald-600">
                      {log.bees_per_minute} vpm
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600">
            <CloudSun className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              7-Day Bee Flight Activity Forecaster (BFH)
            </h3>
            <p className="text-xs text-muted-foreground">
              Vicens &amp; Bosch (2000) &amp; A. m. scutellata hourly flight model for {apiaryName} ({latitude.toFixed(4)}, {longitude.toFixed(4)})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {todayBfh !== null && (
            <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              Today BFH: {todayBfh} h/day
            </span>
          )}
          <button
            type="button"
            onClick={loadForecast}
            disabled={loadingForecast}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-60"
          >
            {loadingForecast ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5" />}
            Refresh Forecast
          </button>
          {onAskCeba && (
            <button
              type="button"
              onClick={() =>
                onAskCeba(
                  `Analyze my 7-day bee flight forecast for ${apiaryName} (today BFH: ${todayBfh ?? "N/A"} h/day, baseline ${baselineBpm} bees/min) and recommend optimal pollination hours.`
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask Ceba AI
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted-foreground">
            Colony Baseline Activity: {baselineBpm} bees/min
          </span>
          <input
            type="range"
            min={30}
            max={250}
            step={10}
            value={baselineBpm}
            onChange={(e) => setBaselineBpm(+e.target.value)}
            className="w-full accent-emerald-600"
          />
        </label>
        <label className="text-xs space-y-1">
          <span className="font-semibold text-muted-foreground">
            Forage Abundance Multiplier: {florageFactor.toFixed(1)}×
          </span>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.1}
            value={florageFactor}
            onChange={(e) => setFlorageFactor(+e.target.value)}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="h-64 w-full">
        {forecast.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={forecast.slice(0, 48)}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={5} />
              <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="predictedBpm"
                name="Predicted Bees/Min"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.2}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="tempC"
                name="Temp (°C)"
                stroke="#f59e0b"
                dot={false}
                strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
            {loadingForecast ? "Fetching Open-Meteo 7-day hourly flight forecast..." : "Click Refresh Forecast to load 7-day hourly predictions."}
          </div>
        )}
      </div>
    </div>
  );
};
