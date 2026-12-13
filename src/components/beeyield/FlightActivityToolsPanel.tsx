import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Compass,
  Info,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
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
import { useDeviceId } from "@/hooks/use-device-id";
import { saveSharedPollinationContext } from "@/lib/pollinationPhenologyAndReports";
import {
  computeRealisticFlightEnvelope,
  deleteFlightObservation,
  ENTRANCE_BEHAVIOR_OPTIONS,
  evaluateFlightObservation,
  fetchLiveFlightWeather,
  FLIGHT_OBS_UPDATED_EVENT,
  loadFlightObservations,
  persistFlightObservation,
  type EntranceBehaviorTag,
  type LiveFlightWeatherContext,
  type SavedFlightObservation,
} from "@/lib/flightAnomalyEngine";
import { computeVpdKpa } from "@/lib/site-microclimate-topography";

type ForecastPoint = {
  date: string;
  hour: number;
  label: string;
  tempC: number;
  rhPct: number;
  vpdKpa: number;
  windKmh: number;
  gustKmh: number;
  precipMm: number;
  predictedBpm: number;
  efficiencyPct: number;
  status: string;
  anomalyCount: number;
  topAnomaly: string | null;
};

interface Props {
  mode: "counter" | "forecast";
  apiaryName: string;
  latitude: number;
  longitude: number;
  hives: Array<{ id: string; name: string; status?: string; latitude?: number; longitude?: number }>;
  iotDevices: any[];
  liveWeather?: LiveFlightWeatherContext | null;
  onAskCeba?: (prompt: string) => void;
}

const COMPASS_OPTIONS = [
  { label: "N (0°)", deg: 0 },
  { label: "NE (45°)", deg: 45 },
  { label: "E (90°)", deg: 90 },
  { label: "SE (135°)", deg: 135 },
  { label: "S (180°)", deg: 180 },
  { label: "SW (225°)", deg: 225 },
  { label: "W (270°)", deg: 270 },
  { label: "NW (315°)", deg: 315 },
];

export const FlightActivityToolsPanel: React.FC<Props> = ({
  mode,
  apiaryName,
  latitude,
  longitude,
  hives,
  iotDevices,
  liveWeather,
  onAskCeba,
}) => {
  const deviceId = useDeviceId();

  // ── Guided Entrance Observation & Dual Counter ─────────────────────────
  const [selectedHive, setSelectedHive] = useState(hives[0]?.name || "");
  const [customHiveName, setCustomHiveName] = useState("");
  const [sampleWindowSec, setSampleWindowSec] = useState<15 | 30 | 60>(60);
  const [returningTaps, setReturningTaps] = useState(0);
  const [pollenTaps, setPollenTaps] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [running, setRunning] = useState(false);
  const [manualOverride, setManualOverride] = useState(false);
  const [manualBpm, setManualBpm] = useState(0);
  const [manualPollen, setManualPollen] = useState(0);
  const [exitingBpm, setExitingBpm] = useState<string>("");
  const [behaviorTag, setBehaviorTag] = useState<EntranceBehaviorTag>("normal_foraging");
  const [flightDistanceM, setFlightDistanceM] = useState(500);
  const [flightBearingDeg, setFlightBearingDeg] = useState(90);
  const [florageSource, setFlorageSource] = useState("");
  const [notes, setNotes] = useState("");
  const [weatherSummary, setWeatherSummary] = useState("");
  const [activeWeather, setActiveWeather] = useState<LiveFlightWeatherContext | null>(
    liveWeather ?? null
  );
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [savingLog, setSavingLog] = useState(false);
  const [recentLogs, setRecentLogs] = useState<SavedFlightObservation[]>([]);
  const timerStartRef = useRef<number | null>(null);
  const carriedElapsedRef = useRef<number>(0);
  const returningTapsRef = useRef<number>(0);
  const pollenTapsRef = useRef<number>(0);
  const userEditedWeatherRef = useRef<boolean>(false);

  useEffect(() => {
    returningTapsRef.current = returningTaps;
    pollenTapsRef.current = pollenTaps;
  }, [returningTaps, pollenTaps]);

  useEffect(() => {
    if (hives.length === 0) return;
    if (selectedHive !== "__custom__" && !hives.some((h) => h.name === selectedHive)) {
      setSelectedHive(hives[0].name);
    }
  }, [hives, selectedHive, apiaryName]);

  useEffect(() => {
    // When switching apiary location, re-enable auto weather fill
    userEditedWeatherRef.current = false;
  }, [latitude, longitude, apiaryName]);

  useEffect(() => {
    if (liveWeather) {
      setActiveWeather(liveWeather);
      if (!userEditedWeatherRef.current) {
        const parts = [
          liveWeather.condition || null,
          liveWeather.temperatureC != null ? `${Math.round(liveWeather.temperatureC)}°C` : null,
          liveWeather.windKmh != null ? `Wind ${Math.round(liveWeather.windKmh)} km/h` : null,
          liveWeather.relativeHumidityPct != null ? `RH ${Math.round(liveWeather.relativeHumidityPct)}%` : null,
          liveWeather.precipMm != null && liveWeather.precipMm > 0 ? `Rain ${liveWeather.precipMm.toFixed(1)}mm` : null,
        ].filter(Boolean);
        if (parts.length > 0) setWeatherSummary(parts.join(", "));
      }
    }
  }, [liveWeather]);

  const refreshLiveWeather = useCallback(async () => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) {
      toast.error("Sync apiary GPS coordinates first to fetch live weather.");
      return;
    }
    setFetchingWeather(true);
    try {
      const wx = await fetchLiveFlightWeather(latitude, longitude);
      setActiveWeather(wx);
      userEditedWeatherRef.current = false;
      setWeatherSummary(wx.summaryText);
      toast.success(`Live weather synced: ${wx.summaryText}`);
    } catch {
      toast.error("Could not fetch Open-Meteo weather right now.");
    } finally {
      setFetchingWeather(false);
    }
  }, [latitude, longitude]);

  // Drift-free timer using Date.now() — never resets interval on button taps
  useEffect(() => {
    if (!running) return;
    timerStartRef.current = Date.now();
    const interval = window.setInterval(() => {
      if (timerStartRef.current == null) return;
      const total = carriedElapsedRef.current + (Date.now() - timerStartRef.current) / 1000;
      if (total >= sampleWindowSec) {
        carriedElapsedRef.current = sampleWindowSec;
        setElapsedSec(sampleWindowSec);
        setRunning(false);
        const factor = 60 / sampleWindowSec;
        toast.success(
          `${sampleWindowSec}s observation complete: ${Math.round(returningTapsRef.current * factor)} bees/min (${Math.round(pollenTapsRef.current * factor)} with pollen)`
        );
      } else {
        setElapsedSec(Math.floor(total));
      }
    }, 200);
    return () => {
      if (timerStartRef.current != null) {
        carriedElapsedRef.current = Math.min(
          sampleWindowSec,
          carriedElapsedRef.current + (Date.now() - timerStartRef.current) / 1000
        );
        timerStartRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [running, sampleWindowSec]);

  const reloadLogs = useCallback(() => {
    loadFlightObservations(deviceId, 20).then(setRecentLogs);
  }, [deviceId]);

  useEffect(() => {
    if (mode !== "counter") return;
    reloadLogs();
    window.addEventListener(FLIGHT_OBS_UPDATED_EVENT, reloadLogs);
    return () => window.removeEventListener(FLIGHT_OBS_UPDATED_EVENT, reloadLogs);
  }, [mode, reloadLogs]);

  const resetCounter = (newWindow?: 15 | 30 | 60) => {
    setRunning(false);
    timerStartRef.current = null;
    carriedElapsedRef.current = 0;
    setElapsedSec(0);
    setReturningTaps(0);
    setPollenTaps(0);
    setManualOverride(false);
    if (newWindow) setSampleWindowSec(newWindow);
  };

  const scaleToPerMinute = (taps: number) => {
    if (taps === 0) return 0;
    const effectiveSec = running
      ? Math.max(5, elapsedSec || 1)
      : elapsedSec > 0
      ? elapsedSec
      : sampleWindowSec;
    return Math.round((taps / effectiveSec) * 60);
  };

  const effectiveBpm = manualOverride ? manualBpm : scaleToPerMinute(returningTaps);
  const effectivePollen = Math.min(
    effectiveBpm,
    manualOverride ? manualPollen : scaleToPerMinute(pollenTaps)
  );
  const targetHiveLabel = selectedHive === "__custom__" ? customHiveName.trim() : selectedHive || customHiveName.trim();

  const previousBaselineBpm = useMemo(() => {
    const sameHive = recentLogs.filter(
      (l) => l.hive_label.toLowerCase() === targetHiveLabel.toLowerCase() && l.bees_per_minute > 0
    );
    if (sameHive.length === 0) return null;
    const vals = sameHive.slice(0, 5).map((l) => l.bees_per_minute).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  }, [recentLogs, targetHiveLabel]);

  const evaluation = useMemo(
    () =>
      evaluateFlightObservation({
        hiveLabel: targetHiveLabel,
        apiaryName,
        beesPerMinute: effectiveBpm,
        pollenLoads: effectivePollen,
        exitingPerMinute: exitingBpm.trim() !== "" ? Number(exitingBpm) : null,
        sampleDurationSec: manualOverride ? 60 : Math.max(1, elapsedSec || sampleWindowSec),
        targetWindowSec: sampleWindowSec,
        isManualEntry: manualOverride,
        behaviorTag,
        flightDistanceM,
        flightBearingDeg,
        florageSource,
        weatherSummary,
        weather: activeWeather ?? undefined,
        hiveLat: latitude,
        hiveLng: longitude,
        notes,
        previousBaselineBpm,
      }),
    [
      targetHiveLabel,
      apiaryName,
      effectiveBpm,
      effectivePollen,
      exitingBpm,
      manualOverride,
      elapsedSec,
      sampleWindowSec,
      behaviorTag,
      flightDistanceM,
      flightBearingDeg,
      florageSource,
      weatherSummary,
      activeWeather,
      latitude,
      longitude,
      notes,
      previousBaselineBpm,
    ]
  );

  const handleSaveObservation = async () => {
    if (!evaluation.isPlausible) {
      toast.error(evaluation.blockingErrors[0] || "Fix validation issues before saving.");
      return;
    }
    setSavingLog(true);
    const matchedHive = hives.find((h) => h.name === targetHiveLabel);
    const { record, errorMessage } = await persistFlightObservation({
      deviceId,
      input: {
        hiveLabel: targetHiveLabel,
        apiaryName,
        beesPerMinute: effectiveBpm,
        pollenLoads: effectivePollen,
        exitingPerMinute: exitingBpm.trim() !== "" ? Number(exitingBpm) : null,
        sampleDurationSec: manualOverride ? 60 : Math.max(1, elapsedSec || sampleWindowSec),
        behaviorTag,
        flightDistanceM,
        flightBearingDeg,
        florageSource,
        weatherSummary,
        weather: activeWeather ?? undefined,
        hiveLat: matchedHive?.latitude ?? latitude,
        hiveLng: matchedHive?.longitude ?? longitude,
        notes,
      },
      evaluation,
    });

    if (behaviorTag === "normal_foraging" && effectiveBpm > 0) {
      saveSharedPollinationContext({ observedBpm: effectiveBpm });
    }

    setSavingLog(false);
    reloadLogs();
    if (record.syncStatus === "local_only") {
      toast.warning(
        `Observation saved locally (${effectiveBpm} bees/min). Cloud sync pending: ${errorMessage || "offline"}`
      );
    } else {
      toast.success(
        `Saved ${effectiveBpm} bees/min (${evaluation.pollenForagingRatioPct}% pollen) for ${targetHiveLabel} & plotted on Flight Map`
      );
    }
    setNotes("");
    resetCounter();
  };

  // ── 7-Day Bee Flight Forecaster (Open-Meteo Hourly BFH + Anomaly Engine) ─
  const [baselineBpm, setBaselineBpm] = useState(100);
  const [florageFactor, setFlorageFactor] = useState(1.0);
  const [forecast, setForecast] = useState<ForecastPoint[]>([]);
  const [todayBfh, setTodayBfh] = useState<number | null>(null);
  const [forecastAnomalySummary, setForecastAnomalySummary] = useState<
    Array<{ label: string; count: number; severity: string }>
  >([]);
  const [loadingForecast, setLoadingForecast] = useState(false);

  // Instant slider recalculation without needing to re-fetch Open-Meteo
  const adjustedForecast = useMemo(
    () =>
      forecast.map((pt) => ({
        ...pt,
        predictedBpm: Math.round(baselineBpm * (pt.efficiencyPct / 100) * florageFactor),
      })),
    [forecast, baselineBpm, florageFactor]
  );

  const handleDeleteLog = async (id: string) => {
    await deleteFlightObservation(deviceId, id);
    toast.success("Observation removed");
    reloadLogs();
  };

  const loadForecast = async () => {
    setLoadingForecast(true);
    try {
      const lat = Number.isFinite(latitude) && latitude !== 0 ? latitude : -2.4078;
      const lng = Number.isFinite(longitude) && longitude !== 0 ? longitude : 37.9658;
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation,cloud_cover,surface_pressure&forecast_days=7&timezone=auto`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      const times: string[] = data.hourly?.time || [];
      const temps: number[] = data.hourly?.temperature_2m || [];
      const rhs: number[] = data.hourly?.relative_humidity_2m || [];
      const winds: number[] = data.hourly?.wind_speed_10m || [];
      const gusts: number[] = data.hourly?.wind_gusts_10m || [];
      const precs: number[] = data.hourly?.precipitation || [];
      const clouds: number[] = data.hourly?.cloud_cover || [];
      const pressures: number[] = data.hourly?.surface_pressure || [];

      const pts: ForecastPoint[] = [];
      const anomalyTally = new Map<string, { label: string; count: number; severity: string }>();

      for (let i = 0; i < times.length; i++) {
        const hour = parseInt(times[i].slice(11, 13), 10);
        if (hour < 6 || hour > 19) continue;
        const t = Number(temps[i] ?? 24);
        const rh = Number(rhs[i] ?? 55);
        const w = Number(winds[i] ?? 10);
        const g = Number(gusts[i] ?? w);
        const p = Number(precs[i] ?? 0);
        const cld = Number(clouds[i] ?? 20);
        const pDelta =
          i >= 3 && Number.isFinite(pressures[i]) && Number.isFinite(pressures[i - 3])
            ? Number((pressures[i] - pressures[i - 3]).toFixed(1))
            : null;
        const vpd = computeVpdKpa(t, rh);

        const env = computeRealisticFlightEnvelope({
          nominalRadiusM: 2000,
          weather: {
            temperatureC: t,
            relativeHumidityPct: rh,
            vpdKpa: vpd,
            windKmh: w,
            windGustsKmh: g,
            precipMm: p,
            cloudPct: cld,
            pressureDelta3hHpa: pDelta,
            localHour: hour + 0.5,
          },
        });

        for (const a of env.anomalies) {
          if (a.category === "meteorological" && a.code !== "twilight_low_light" && a.code !== "nighttime_no_foraging") {
            const cur = anomalyTally.get(a.code) || { label: a.title, count: 0, severity: a.severity };
            cur.count += 1;
            if (a.severity === "critical") cur.severity = "critical";
            anomalyTally.set(a.code, cur);
          }
        }

        const eff = env.flightEfficiencyPct / 100;
        const bpm = Math.round(baselineBpm * eff * florageFactor);
        pts.push({
          date: times[i].slice(5, 10),
          hour,
          label: `${times[i].slice(5, 10)} ${String(hour).padStart(2, "0")}h`,
          tempC: Number(t.toFixed(1)),
          rhPct: Math.round(rh),
          vpdKpa: vpd,
          windKmh: Math.round(w),
          gustKmh: Math.round(g),
          precipMm: Number(p.toFixed(1)),
          predictedBpm: bpm,
          efficiencyPct: env.flightEfficiencyPct,
          status: env.status,
          anomalyCount: env.anomalies.filter((a) => a.severity !== "advisory").length,
          topAnomaly: env.anomalies[0]?.title ?? null,
        });
      }
      setForecast(pts);
      setForecastAnomalySummary(
        Array.from(anomalyTally.values()).sort((a, b) => b.count - a.count).slice(0, 6)
      );

      const firstDate = pts[0]?.date;
      const todayPts = pts.filter((p) => p.date === firstDate);
      if (todayPts.length > 0) {
        const bfh = todayPts.reduce((sum, pt) => sum + pt.efficiencyPct / 100, 0);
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
      toast.success(`Loaded ${pts.length} anomaly-aware hourly flight forecasts & synced BFH`);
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
    const secondsLeft = Math.max(0, sampleWindowSec - elapsedSec);
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-5 shadow-sm">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Guided Entrance Observation &amp; Activity Counter
                </h3>
                <p className="text-xs text-muted-foreground">
                  Scientifically validated field count for {apiaryName} ({iotDevices.length} IoT devices) · Plots directly onto Flight Map
                </p>
              </div>
            </div>
            <span className={`px-3 py-1 rounded-full border text-xs font-bold ${evaluation.activityBand.tone}`}>
              {evaluation.activityBand.label}
            </span>
          </div>

          {/* Field SOP Quick Guide */}
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-foreground flex items-start gap-2.5">
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">How to log an accurate observation (Field SOP):</div>
              <div className="text-muted-foreground">
                1. Stand <strong className="text-foreground">to the side</strong> of the entrance (never block the flight lane), ideally 08:30–11:30 or 14:30–16:30. ·
                2. Choose <strong className="text-foreground">15s</strong> for busy hives (&gt;100/min) or <strong className="text-foreground">60s</strong> for calm/weak hives. ·
                3. Tap <strong className="text-foreground">+1 Returning</strong> for nectar/water bees and <strong className="text-foreground">+1 With Pollen</strong> for bees carrying visible pollen baskets (automatically counted in total so pollen never exceeds returning bees). ·
                4. Tag any abnormal entrance behavior before saving.
              </div>
            </div>
          </div>

          {/* Step 1: Hive, Weather & Sample Window */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2.5">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  1. Target Hive
                </label>
                <select
                  value={selectedHive}
                  onChange={(e) => setSelectedHive(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                >
                  {hives.map((h) => (
                    <option key={h.id} value={h.name}>
                      {h.name} {h.status ? `(${h.status})` : ""}
                    </option>
                  ))}
                  <option value="__custom__">+ Enter Custom Hive Name...</option>
                </select>
                {(selectedHive === "__custom__" || hives.length === 0) && (
                  <input
                    type="text"
                    value={customHiveName}
                    onChange={(e) => setCustomHiveName(e.target.value)}
                    placeholder="e.g. Kibwezi KTBH-04"
                    className="mt-1.5 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Live Weather Context
                  </label>
                  <button
                    type="button"
                    onClick={refreshLiveWeather}
                    disabled={fetchingWeather}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    {fetchingWeather && <Loader2 className="w-3 h-3 animate-spin" />}
                    Auto-Fill Live
                  </button>
                </div>
                <input
                  type="text"
                  value={weatherSummary}
                  onChange={(e) => {
                    userEditedWeatherRef.current = true;
                    setWeatherSummary(e.target.value);
                  }}
                  placeholder="Click Auto-Fill Live (temp, wind, RH, rain)"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Count Window
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([15, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => resetCounter(sec)}
                      className={`h-8 rounded-lg border text-xs font-bold transition-colors ${
                        sampleWindowSec === sec
                          ? "bg-emerald-600 text-white border-emerald-500"
                          : "bg-background border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {sec}s (×{60 / sec})
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 2: Live Readout */}
            <div className="rounded-2xl border border-border bg-muted/30 p-4 flex flex-col items-center justify-center text-center space-y-1.5">
              <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                {running
                  ? `Counting · ${secondsLeft}s left`
                  : manualOverride
                  ? "Manual Entry (Per Min)"
                  : `Projected Rate (${sampleWindowSec}s window)`}
              </div>
              <div className="flex items-baseline gap-3">
                <div>
                  <div className="text-4xl font-bold text-foreground font-mono">{effectiveBpm}</div>
                  <div className="text-[11px] text-muted-foreground">Returning / min</div>
                </div>
                <div className="border-l border-border pl-3">
                  <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 font-mono">
                    {effectivePollen}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Pollen ({evaluation.pollenForagingRatioPct}%)
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Raw taps: {returningTaps} total ({pollenTaps} pollen) · {evaluation.activityBand.guidance}
              </div>
            </div>

            {/* Step 2B: Dual Tactile Buttons */}
            <div className="flex flex-col justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setManualOverride(false);
                  if (!running && secondsLeft === 0) resetCounter();
                  setReturningTaps((c) => c + 1);
                  if (!running) setRunning(true);
                }}
                className="h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                +1 Returning Bee (No Pollen)
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualOverride(false);
                  if (!running && secondsLeft === 0) resetCounter();
                  setReturningTaps((c) => c + 1);
                  setPollenTaps((p) => p + 1);
                  if (!running) setRunning(true);
                }}
                className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                +1 Returning WITH Pollen Basket
              </button>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {running ? "Pause" : "Timer"}
                </button>
                <button
                  type="button"
                  onClick={() => resetCounter()}
                  className="h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!manualOverride) {
                      setManualBpm(effectiveBpm);
                      setManualPollen(effectivePollen);
                    }
                    setManualOverride((m) => !m);
                  }}
                  className={`h-9 rounded-xl border text-xs font-semibold ${
                    manualOverride
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                      : "border-border bg-background hover:bg-muted text-foreground"
                  }`}
                >
                  {manualOverride ? "Manual ON" : "Type #"}
                </button>
              </div>
            </div>
          </div>

          {/* Optional Manual Numbers + Behavioral & Flight Corridor Details */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-border">
            {manualOverride && (
              <>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">
                    Returning Bees / min
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={manualBpm}
                    onChange={(e) => {
                      const next = Math.max(0, Number(e.target.value) || 0);
                      setManualBpm(next);
                      if (manualPollen > next) setManualPollen(next);
                    }}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">
                    Pollen Loads / min (≤ returning)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={manualBpm}
                    value={manualPollen}
                    onChange={(e) => setManualPollen(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
                  />
                </div>
              </>
            )}

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">
                Observed Entrance Behavior
              </label>
              <select
                value={behaviorTag}
                onChange={(e) => setBehaviorTag(e.target.value as EntranceBehaviorTag)}
                className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs text-foreground"
              >
                {ENTRANCE_BEHAVIOR_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">
                Exiting / min (optional swarm check)
              </label>
              <input
                type="number"
                min={0}
                max={600}
                value={exitingBpm}
                onChange={(e) => setExitingBpm(e.target.value)}
                placeholder="Leave blank if not counted"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">
                Flight Direction &amp; Est. Distance
              </label>
              <div className="flex gap-1.5">
                <select
                  value={flightBearingDeg}
                  onChange={(e) => setFlightBearingDeg(Number(e.target.value))}
                  className="w-1/2 h-9 rounded-xl border border-border bg-background px-2 text-xs text-foreground"
                >
                  {COMPASS_OPTIONS.map((c) => (
                    <option key={c.deg} value={c.deg}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  max={6000}
                  step={50}
                  value={flightDistanceM}
                  onChange={(e) => setFlightDistanceM(Math.max(0, Number(e.target.value) || 0))}
                  className="w-1/2 h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono text-foreground"
                  title="Estimated forage distance in meters"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">
                Target Flora / Bloom Source
              </label>
              <input
                type="text"
                value={florageSource}
                onChange={(e) => setFlorageSource(e.target.value)}
                placeholder="e.g. Acacia, Mango, Sunflower"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Field notes (e.g. pollen color, shade, nearby farm sprays, ants on stand)..."
              className="flex-1 h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            />
            <button
              type="button"
              onClick={handleSaveObservation}
              disabled={savingLog || !evaluation.isPlausible}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              {savingLog ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Verified Observation
            </button>
          </div>

          {/* Live Pre-Save Plausibility & Anomaly Checks */}
          {evaluation.blockingErrors.length > 0 && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                Cannot save — fix unrealistic values first:
              </div>
              {evaluation.blockingErrors.map((err) => (
                <div key={err}>• {err}</div>
              ))}
            </div>
          )}

          {evaluation.anomalies.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Detected Observation Anomalies ({evaluation.anomalies.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {evaluation.anomalies.map((a) => (
                  <div
                    key={a.code}
                    className={`rounded-xl border p-2.5 text-xs space-y-0.5 ${
                      a.severity === "critical"
                        ? "border-red-500/35 bg-red-500/10"
                        : a.severity === "warning"
                        ? "border-amber-500/35 bg-amber-500/10"
                        : "border-sky-500/30 bg-sky-500/10"
                    }`}
                  >
                    <div className="font-bold text-foreground flex items-center justify-between gap-2">
                      <span>{a.title}</span>
                      <span className="text-[10px] uppercase font-mono">{a.severity}</span>
                    </div>
                    <div className="text-muted-foreground">{a.impact}</div>
                    <div className="text-foreground font-medium">Action: {a.action}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Observation passes all physical &amp; biological plausibility checks.</span>
            </div>
          )}

          {/* Recent Saved Audits */}
          {recentLogs.length > 0 && (
            <div className="pt-3 border-t border-border">
              <div className="text-xs font-bold text-muted-foreground mb-2">
                Recent Entrance Observations ({recentLogs.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {recentLogs.slice(0, 8).map((log) => {
                  const pfr =
                    log.bees_per_minute > 0
                      ? Math.round((log.pollen_loads / log.bees_per_minute) * 100)
                      : 0;
                  return (
                    <div
                      key={log.id}
                      className="rounded-xl border border-border bg-background p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground truncate">{log.hive_label}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            {log.bees_per_minute} bpm
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(log.id)}
                            className="p-0.5 text-muted-foreground hover:text-destructive"
                            title="Delete observation"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Pollen {pfr}%</span>
                        <span>{log.flight_distance_m ? `${log.flight_distance_m}m` : "—"}</span>
                      </div>
                      {log.ai_insights && (
                        <div className="text-[11px] text-muted-foreground truncate" title={log.ai_insights}>
                          {log.ai_insights}
                        </div>
                      )}
                    </div>
                  );
                })}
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
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CloudSun className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              7-Day Anomaly-Aware Flight Forecaster (BFH)
            </h3>
            <p className="text-xs text-muted-foreground">
              Temp, wind gusts, rain, VPD nectar desiccation, high RH &amp; barometric storm drops for {apiaryName} ({latitude.toFixed(4)}, {longitude.toFixed(4)})
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
                  `Analyze my 7-day anomaly-aware bee flight forecast for ${apiaryName} (today BFH: ${todayBfh ?? "N/A"} h/day, baseline ${baselineBpm} bees/min, upcoming anomalies: ${forecastAnomalySummary.map((a) => `${a.label} (${a.count}h)`).join("; ") || "none"}) and recommend optimal pollination hours.`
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
        {adjustedForecast.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={adjustedForecast.slice(0, 56)}>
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
                name="Anomaly-Adjusted Bees/Min"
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
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="windKmh"
                name="Wind (km/h)"
                stroke="#0284c7"
                dot={false}
                strokeWidth={1.5}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
            {loadingForecast
              ? "Fetching Open-Meteo 7-day hourly microclimate & anomaly forecast..."
              : "Click Refresh Forecast to load 7-day hourly predictions."}
          </div>
        )}
      </div>

      {forecastAnomalySummary.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
          <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Upcoming 7-Day Weather Anomaly Windows Detected
          </div>
          <div className="flex flex-wrap gap-2">
            {forecastAnomalySummary.map((item) => (
              <span
                key={item.label}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                  item.severity === "critical"
                    ? "bg-red-500/15 border-red-500/35 text-red-800 dark:text-red-200"
                    : "bg-background border-border text-foreground"
                }`}
              >
                {item.label}: <span className="font-mono font-bold">{item.count}h</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
