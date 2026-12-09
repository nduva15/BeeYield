import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  Eye,
  Flame,
  RefreshCw,
  Thermometer,
  Volume2,
  Weight,
  Wind,
} from "lucide-react";
import { type AppLocale, type HiveType } from "../../../lib/beevision-offline-db";

export type PhenologyWindow = "24h" | "7d" | "30d";

export interface PhenologyDataPoint {
  timestampMs: number;
  // Track 1: PLIP Scale Weight Phenology (Meikle 25h detrending)
  rawWeightKg: number | null;
  runningAvg25hKg: number | null;
  wcrawGPerDay: number | null;
  waAmplitudeKg: number | null;
  suddenExodusEvent?: boolean;
  exodusDropKg?: number | null;

  // Track 2: ApiSense Brood Thermoregulation (Meikle Ta/TI & Ferrari drop)
  broodTempC: number | null;
  externalTempC: number | null;
  thermoregulationIndex: number | null; // TI = 1 - Ta / Text [0..1]
  ferrariThermalDropEvent?: boolean;

  // Track 3: Edge Sound v5.0 Bioacoustics
  audioDriftZ: number | null; // Max band drift z-score vs. circadian EWMA
  aci: number | null; // Acoustic Complexity Index
  adi: number | null; // Acoustic Diversity Index
  audioRejected?: boolean; // Wind / rain-on-iron / cicada noise gate rejection
  audioRejectionReason?: string | null;
  ferrariSwarm500HzEvent?: boolean;
  michelsenPipingEvent?: boolean; // Queen tooting (350-500 Hz) / quacking (200-350 Hz)

  // Track 4: BeeVision v3.0 Entrance & Comb Visual Biometrics
  ileMitesPer100Bees: number | null; // null during nighttime camera sleep
  foragerFluxPerMin: number | null;
  pollenReturnPct: number | null; // 0..100
  broodSolidityPct: number | null; // Periodic comb inspection points (0..100)
}

export interface HivePhenologyTimelineProps {
  hiveId: string;
  hiveName: string;
  hiveType?: HiveType;
  locale?: AppLocale;
  initialWindow?: PhenologyWindow;
  /** Optional preloaded series; if omitted, fetches GET /api/v1/hives/{hiveId}/analysis-timeline */
  data?: PhenologyDataPoint[];
  apiBaseUrl?: string;
  authToken?: string;
  onWindowChange?: (window: PhenologyWindow) => void;
}

interface TimeRangeBand {
  start: number;
  end: number;
}

const I18N = {
  en: {
    title: "Synchronized 4-Track Hive Phenology",
    subtitle: "Hover any track to align PLIP weight, ApiSense thermal, Sound v5.0 & BeeVision telemetry",
    loading: "Loading synchronized hive phenology...",
    empty: "No telemetry points available for this window.",
    refresh: "Refresh",
    track1Title: "1. PLIP Scale Weight Phenology (Meikle 25h)",
    track1Legend: "Raw kg · 25h Avg · WCRAW dearth shading · Wa amplitude",
    track2Title: "2. ApiSense Brood Thermoregulation",
    track2Legend: "Brood °C (34–36°C band) · Ambient °C · TI · 37.5°C ceiling",
    track3Title: "3. Edge Sound v5.0 Bioacoustics",
    track3Legend: "Circadian Drift (z) · ACI · Ferrari 500–600 Hz · Michelsen Piping · Gray = Rejected Noise",
    track4Title: "4. BeeVision v3.0 Entrance & Comb Biometrics",
    track4Legend: "Varroa ILE (/100 bees) · Pollen Return % · Brood Solidity % · Gaps = Night Sleep",
    exodusMarker: "Exodus",
    ferrariDropMarker: "Ferrari Drop",
    swarmAudioMarker: "500-600Hz",
    pipingMarker: "Piping",
    noiseRejectedLabel: "Wind/Rain/Cicada Rejected",
    heatStressLine: "37.5°C Heat Stress",
    driftGateLine: "2.5σ Drift Gate",
    colossCautionLine: "2.0/100 ILE Caution",
    noData: "—",
  },
  sw: {
    title: "Mwenendo wa Sensa 4 za Mzinga kwa Wakati Mmoja",
    subtitle: "Gusa chati yoyote kulinganisha uzito (PLIP), joto (ApiSense), sauti (v5.0) na picha (BeeVision)",
    loading: "Inapakia data za mwenendo wa mzinga...",
    empty: "Hakuna data za sensa katika kipindi hiki.",
    refresh: "Onyesha Upya",
    track1Title: "1. Uzito wa Mzinga wa PLIP (Wastani wa Saa 25)",
    track1Legend: "Uzito (kg) · Wastani 25h · Kivuli cha ukame (WCRAW) · Wa",
    track2Title: "2. Udhibiti wa Joto la Mayai (ApiSense)",
    track2Legend: "Joto la Mayai (34–36°C) · Joto la Nje · TI · Kikomo 37.5°C",
    track3Title: "3. Uchambuzi wa Sauti ya Nyuki (Edge Sound v5.0)",
    track3Legend: "Mabadiliko (z) · ACI · Ferrari 500–600 Hz · Sauti ya Malkia · Kijivu = Kelele Imekataliwa",
    track4Title: "4. Uchunguzi wa Picha wa BeeVision v3.0",
    track4Legend: "Varroa ILE (/nyuki 100) · Chavua % · Uthabiti wa Sega % · Nafasi = Usiku",
    exodusMarker: "Kuhama",
    ferrariDropMarker: "Kushuka Joto",
    swarmAudioMarker: "500-600Hz",
    pipingMarker: "Malkia",
    noiseRejectedLabel: "Kelele ya Upepo/Mvua Imekataliwa",
    heatStressLine: "Joto Kali 37.5°C",
    driftGateLine: "Kiwango 2.5σ",
    colossCautionLine: "Tahadhari 2.0/100 ILE",
    noData: "—",
  },
} as const;

function formatAxisTime(tsMs: number, window: PhenologyWindow): string {
  const d = new Date(tsMs);
  if (window === "24h") {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatTooltipTime(tsMs: number): string {
  return new Date(tsMs).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function computeContiguousBands(
  points: PhenologyDataPoint[],
  predicate: (pt: PhenologyDataPoint) => boolean
): TimeRangeBand[] {
  if (points.length < 2) return [];
  const deltas: number[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const dt = points[i].timestampMs - points[i - 1].timestampMs;
    if (dt > 0) deltas.push(dt);
  }
  const halfStep = deltas.length > 0 ? Math.min(...deltas) * 0.5 : 1800_000;

  const bands: TimeRangeBand[] = [];
  let start: number | null = null;
  let lastMatched: number | null = null;

  for (const pt of points) {
    if (predicate(pt)) {
      if (start === null) start = pt.timestampMs - halfStep;
      lastMatched = pt.timestampMs + halfStep;
    } else if (start !== null && lastMatched !== null) {
      bands.push({ start, end: lastMatched });
      start = null;
      lastMatched = null;
    }
  }
  if (start !== null && lastMatched !== null) {
    bands.push({ start, end: lastMatched });
  }
  return bands;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: number;
  payload?: Array<{
    name?: string;
    value?: number | string | null;
    color?: string;
    payload?: PhenologyDataPoint;
  }>;
  track: "weight" | "thermal" | "sound" | "vision";
  locale: AppLocale;
}

const TrackTooltip: React.FC<CustomTooltipProps> = ({
  active,
  label,
  payload,
  track,
  locale,
}) => {
  if (!active || !payload || payload.length === 0 || label == null) {
    return null;
  }
  const point = payload[0]?.payload;
  const t = I18N[locale];

  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur text-xs space-y-1.5 min-w-[200px]">
      <p className="font-semibold text-slate-900 border-b border-slate-100 pb-1">
        {formatTooltipTime(label)}
      </p>

      {payload.map((entry, idx) => {
        if (entry.value == null) return null;
        const formatted =
          typeof entry.value === "number" ? entry.value.toFixed(2) : entry.value;
        return (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? "#64748b" }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-slate-900">{formatted}</span>
          </div>
        );
      })}

      {track === "weight" && point && (
        <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-600 space-y-0.5">
          {point.wcrawGPerDay != null && (
            <div className="flex justify-between">
              <span>WCRAW</span>
              <span
                className={`font-mono font-semibold ${
                  point.wcrawGPerDay < 0 ? "text-orange-700" : "text-emerald-700"
                }`}
              >
                {point.wcrawGPerDay > 0 ? "+" : ""}
                {point.wcrawGPerDay.toFixed(1)} g/day
              </span>
            </div>
          )}
          {point.waAmplitudeKg != null && (
            <div className="flex justify-between">
              <span>Diurnal Wa</span>
              <span className="font-mono">{point.waAmplitudeKg.toFixed(3)} kg</span>
            </div>
          )}
          {point.suddenExodusEvent && (
            <p className="font-bold text-red-700">
              ⚠ {t.exodusMarker} ({point.exodusDropKg?.toFixed(2) ?? "-1.0"} kg / 60m)
            </p>
          )}
        </div>
      )}

      {track === "thermal" && point?.ferrariThermalDropEvent && (
        <p className="pt-1 border-t border-slate-100 text-[11px] font-bold text-red-700">
          ⚠ {t.ferrariDropMarker} (35°C warming → ventilation drop)
        </p>
      )}

      {track === "sound" && point && (
        <div className="pt-1 border-t border-slate-100 text-[11px] space-y-0.5">
          {point.audioRejected && (
            <p className="font-semibold text-slate-500">
              {t.noiseRejectedLabel}
              {point.audioRejectionReason ? ` (${point.audioRejectionReason})` : ""}
            </p>
          )}
          {point.ferrariSwarm500HzEvent && (
            <p className="font-bold text-red-700">⚠ Ferrari 500–600 Hz Prime Swarm Surge</p>
          )}
          {point.michelsenPipingEvent && (
            <p className="font-bold text-amber-700">
              ⚠ Michelsen Queen Tooting/Quacking (Cast Swarm)
            </p>
          )}
        </div>
      )}

      {track === "vision" && point?.foragerFluxPerMin != null && (
        <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-600 flex justify-between">
          <span>Forager Flux</span>
          <span className="font-mono font-semibold">
            {point.foragerFluxPerMin.toFixed(1)} /min
          </span>
        </div>
      )}
    </div>
  );
};

export const HivePhenologyTimeline: React.FC<HivePhenologyTimelineProps> = ({
  hiveId,
  hiveName,
  hiveType = "ktbh",
  locale = "en",
  initialWindow = "7d",
  data: controlledData,
  apiBaseUrl = "",
  authToken,
  onWindowChange,
}) => {
  const t = I18N[locale];
  const syncId = `beeyield-phenology-${hiveId}`;

  const [windowRange, setWindowRange] = useState<PhenologyWindow>(initialWindow);
  const [fetchedData, setFetchedData] = useState<PhenologyDataPoint[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTimeline = useCallback(
    async (targetWindow: PhenologyWindow) => {
      if (controlledData) return;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(
          `${apiBaseUrl}/api/v1/hives/${encodeURIComponent(hiveId)}/analysis-timeline?window=${targetWindow}`,
          {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
          }
        );
        if (!res.ok) {
          throw new Error(`Timeline API returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as { points: PhenologyDataPoint[] };
        setFetchedData(json.points ?? []);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load phenology timeline.");
      } finally {
        setIsLoading(false);
      }
    },
    [apiBaseUrl, authToken, controlledData, hiveId]
  );

  useEffect(() => {
    void loadTimeline(windowRange);
  }, [loadTimeline, windowRange]);

  const points = useMemo(() => {
    const raw = controlledData ?? fetchedData;
    return [...raw].sort((a, b) => a.timestampMs - b.timestampMs);
  }, [controlledData, fetchedData]);

  const handleWindowClick = (next: PhenologyWindow) => {
    setWindowRange(next);
    onWindowChange?.(next);
  };

  // Precompute shaded ReferenceArea intervals & biological event markers
  const dearthBands = useMemo(
    () => computeContiguousBands(points, (p) => p.wcrawGPerDay != null && p.wcrawGPerDay < 0),
    [points]
  );
  const rejectedNoiseBands = useMemo(
    () => computeContiguousBands(points, (p) => Boolean(p.audioRejected)),
    [points]
  );

  const exodusPoints = useMemo(
    () => points.filter((p) => p.suddenExodusEvent && p.rawWeightKg != null),
    [points]
  );
  const ferrariThermalPoints = useMemo(
    () => points.filter((p) => p.ferrariThermalDropEvent && p.broodTempC != null),
    [points]
  );
  const swarmAudioPoints = useMemo(
    () => points.filter((p) => p.ferrariSwarm500HzEvent && p.audioDriftZ != null),
    [points]
  );
  const pipingAudioPoints = useMemo(
    () => points.filter((p) => p.michelsenPipingEvent && p.audioDriftZ != null),
    [points]
  );

  // Latest KPI badges per track
  const latest = points.length > 0 ? points[points.length - 1] : null;
  const latestVisual = useMemo(
    () => [...points].reverse().find((p) => p.ileMitesPer100Bees != null) ?? null,
    [points]
  );

  const xAxisProps = {
    dataKey: "timestampMs",
    type: "number" as const,
    domain: ["dataMin", "dataMax"] as ["dataMin", "dataMax"],
    scale: "time" as const,
    tickFormatter: (val: number) => formatAxisTime(val, windowRange),
    tick: { fontSize: 11, fill: "#64748b" },
    minTickGap: 36,
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      {/* Workspace Header & 24h / 7d / 30d Window Selector */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Activity className="h-5 w-5 text-amber-600" />
            {t.title}
          </h2>
          <p className="text-xs text-slate-500">
            {hiveName} ({hiveId} · {hiveType.toUpperCase()}) — {t.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            {(["24h", "7d", "30d"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => handleWindowClick(w)}
                className={`rounded-md px-3 py-1 transition ${
                  windowRange === w
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          {!controlledData && (
            <button
              type="button"
              onClick={() => void loadTimeline(windowRange)}
              disabled={isLoading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              {t.refresh}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isLoading && points.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">{t.loading}</div>
      ) : points.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">{t.empty}</div>
      ) : (
        <div className="space-y-4">
          {/* ============================================================= */}
          {/* TRACK 1: PLIP Scale Weight Phenology (Meikle 25h Detrending)  */}
          {/* ============================================================= */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                  <Weight className="h-4 w-4 text-emerald-600" />
                  {t.track1Title}
                </h3>
                <p className="text-[11px] text-slate-500">{t.track1Legend}</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    (latest?.wcrawGPerDay ?? 0) < 0
                      ? "bg-orange-100 text-orange-900"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  WCRAW:{" "}
                  {latest?.wcrawGPerDay != null
                    ? `${latest.wcrawGPerDay > 0 ? "+" : ""}${latest.wcrawGPerDay.toFixed(1)} g/d`
                    : t.noData}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                  Wa: {latest?.waAmplitudeKg != null ? `${latest.waAmplitudeKg.toFixed(3)} kg` : t.noData}
                </span>
              </div>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={points}
                  syncId={syncId}
                  margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis {...xAxisProps} hide />
                  <YAxis
                    yAxisId="kg"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    domain={["auto", "auto"]}
                    unit=" kg"
                    width={54}
                  />
                  <YAxis
                    yAxisId="wa"
                    orientation="right"
                    tick={{ fontSize: 11, fill: "#059669" }}
                    domain={[0, "auto"]}
                    unit=" kg"
                    width={52}
                  />
                  <Tooltip content={<TrackTooltip track="weight" locale={locale} />} />

                  {dearthBands.map((b, i) => (
                    <ReferenceArea
                      key={`dearth-${i}`}
                      yAxisId="kg"
                      x1={b.start}
                      x2={b.end}
                      fill="#fed7aa"
                      fillOpacity={0.35}
                    />
                  ))}

                  <Area
                    yAxisId="wa"
                    type="monotone"
                    dataKey="waAmplitudeKg"
                    name="Foraging Wa (kg)"
                    fill="#a7f3d0"
                    fillOpacity={0.35}
                    stroke="#10b981"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    yAxisId="kg"
                    type="monotone"
                    dataKey="rawWeightKg"
                    name="Raw Weight (kg)"
                    stroke="#94a3b8"
                    strokeWidth={1.25}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    yAxisId="kg"
                    type="monotone"
                    dataKey="runningAvg25hKg"
                    name="Meikle 25h Avg (kg)"
                    stroke="#0f766e"
                    strokeWidth={2.25}
                    dot={false}
                    connectNulls
                  />

                  {exodusPoints.map((pt, i) => (
                    <ReferenceDot
                      key={`exodus-${i}`}
                      yAxisId="kg"
                      x={pt.timestampMs}
                      y={pt.rawWeightKg as number}
                      r={5}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      label={{ value: t.exodusMarker, position: "top", fill: "#dc2626", fontSize: 10 }}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ============================================================= */}
          {/* TRACK 2: ApiSense Brood Thermoregulation (Brood C, Amb C, TI) */}
          {/* ============================================================= */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                  <Thermometer className="h-4 w-4 text-rose-600" />
                  {t.track2Title}
                </h3>
                <p className="text-[11px] text-slate-500">{t.track2Legend}</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold flex items-center gap-1 ${
                    (latest?.broodTempC ?? 0) >= 37.5
                      ? "bg-red-100 text-red-900"
                      : "bg-rose-50 text-rose-900"
                  }`}
                >
                  {(latest?.broodTempC ?? 0) >= 37.5 && <Flame className="h-3 w-3" />}
                  Brood: {latest?.broodTempC != null ? `${latest.broodTempC.toFixed(1)}°C` : t.noData}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    latest?.thermoregulationIndex != null && latest.thermoregulationIndex < 0.65
                      ? "bg-amber-100 text-amber-950"
                      : "bg-emerald-50 text-emerald-900"
                  }`}
                >
                  TI:{" "}
                  {latest?.thermoregulationIndex != null
                    ? latest.thermoregulationIndex.toFixed(2)
                    : t.noData}
                </span>
              </div>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={points}
                  syncId={syncId}
                  margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis {...xAxisProps} hide />
                  <YAxis
                    yAxisId="temp"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    domain={[15, 42]}
                    unit="°C"
                    width={54}
                  />
                  <YAxis
                    yAxisId="ti"
                    orientation="right"
                    tick={{ fontSize: 11, fill: "#7c3aed" }}
                    domain={[0, 1]}
                    width={52}
                  />
                  <Tooltip content={<TrackTooltip track="thermal" locale={locale} />} />

                  {/* Optimal 34-36C Capped Brood Band */}
                  <ReferenceArea
                    yAxisId="temp"
                    y1={34}
                    y2={36}
                    fill="#bbf7d0"
                    fillOpacity={0.35}
                  />

                  {/* 37.5C Heat-Stress / Absconding Ceiling */}
                  <ReferenceLine
                    yAxisId="temp"
                    y={37.5}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    label={{
                      value: t.heatStressLine,
                      position: "insideTopRight",
                      fill: "#dc2626",
                      fontSize: 10,
                    }}
                  />

                  <Line
                    yAxisId="temp"
                    type="monotone"
                    dataKey="externalTempC"
                    name="Ambient (°C)"
                    stroke="#94a3b8"
                    strokeDasharray="3 3"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    yAxisId="temp"
                    type="monotone"
                    dataKey="broodTempC"
                    name="Brood Core (°C)"
                    stroke="#e11d48"
                    strokeWidth={2.25}
                    dot={false}
                    connectNulls
                  />
                  <Line
                    yAxisId="ti"
                    type="monotone"
                    dataKey="thermoregulationIndex"
                    name="Thermoregulation TI"
                    stroke="#7c3aed"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                  />

                  {ferrariThermalPoints.map((pt, i) => (
                    <ReferenceDot
                      key={`fdrop-${i}`}
                      yAxisId="temp"
                      x={pt.timestampMs}
                      y={pt.broodTempC as number}
                      r={5}
                      fill="#ea580c"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      label={{
                        value: t.ferrariDropMarker,
                        position: "bottom",
                        fill: "#ea580c",
                        fontSize: 10,
                      }}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ============================================================= */}
          {/* TRACK 3: Edge Sound v5.0 (Circadian Drift z, ACI, Events)     */}
          {/* ============================================================= */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                  <Volume2 className="h-4 w-4 text-indigo-600" />
                  {t.track3Title}
                </h3>
                <p className="text-[11px] text-slate-500">{t.track3Legend}</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    (latest?.audioDriftZ ?? 0) >= 2.5
                      ? "bg-amber-100 text-amber-950"
                      : "bg-indigo-50 text-indigo-900"
                  }`}
                >
                  Drift z: {latest?.audioDriftZ != null ? `${latest.audioDriftZ.toFixed(2)}σ` : t.noData}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                  ACI: {latest?.aci != null ? latest.aci.toFixed(1) : t.noData}
                </span>
                {rejectedNoiseBands.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700">
                    <Wind className="h-3 w-3" /> {rejectedNoiseBands.length}
                  </span>
                )}
              </div>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={points}
                  syncId={syncId}
                  margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis {...xAxisProps} hide />
                  <YAxis
                    yAxisId="z"
                    tick={{ fontSize: 11, fill: "#4f46e5" }}
                    domain={[-1, "auto"]}
                    unit="σ"
                    width={54}
                  />
                  <YAxis
                    yAxisId="aci"
                    orientation="right"
                    tick={{ fontSize: 11, fill: "#0284c7" }}
                    domain={[0, "auto"]}
                    width={52}
                  />
                  <Tooltip content={<TrackTooltip track="sound" locale={locale} />} />

                  {/* Grayed-out Wind / Rain-on-Iron / Cicada Rejected Intervals */}
                  {rejectedNoiseBands.map((b, i) => (
                    <ReferenceArea
                      key={`noise-${i}`}
                      yAxisId="z"
                      x1={b.start}
                      x2={b.end}
                      fill="#cbd5e1"
                      fillOpacity={0.55}
                    />
                  ))}

                  <ReferenceLine
                    yAxisId="z"
                    y={2.5}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    label={{
                      value: t.driftGateLine,
                      position: "insideTopRight",
                      fill: "#b45309",
                      fontSize: 10,
                    }}
                  />

                  <Area
                    yAxisId="aci"
                    type="monotone"
                    dataKey="aci"
                    name="Ecoacoustic ACI"
                    fill="#bae6fd"
                    fillOpacity={0.35}
                    stroke="#0284c7"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    yAxisId="z"
                    type="monotone"
                    dataKey="audioDriftZ"
                    name="Circadian Drift (σ)"
                    stroke="#4f46e5"
                    strokeWidth={2.25}
                    dot={false}
                    connectNulls={false}
                  />

                  {swarmAudioPoints.map((pt, i) => (
                    <ReferenceDot
                      key={`swm-${i}`}
                      yAxisId="z"
                      x={pt.timestampMs}
                      y={pt.audioDriftZ as number}
                      r={5}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      label={{ value: t.swarmAudioMarker, position: "top", fill: "#dc2626", fontSize: 10 }}
                    />
                  ))}

                  {pipingAudioPoints.map((pt, i) => (
                    <ReferenceDot
                      key={`pip-${i}`}
                      yAxisId="z"
                      x={pt.timestampMs}
                      y={pt.audioDriftZ as number}
                      r={5}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      label={{ value: t.pipingMarker, position: "top", fill: "#b45309", fontSize: 10 }}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ============================================================= */}
          {/* TRACK 4: BeeVision v3.0 (ILE, Pollen Return %, Brood Solidity) */}
          {/* ============================================================= */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                  <Eye className="h-4 w-4 text-amber-600" />
                  {t.track4Title}
                </h3>
                <p className="text-[11px] text-slate-500">{t.track4Legend}</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    (latestVisual?.ileMitesPer100Bees ?? 0) >= 2.0
                      ? "bg-rose-100 text-rose-900"
                      : "bg-amber-50 text-amber-900"
                  }`}
                >
                  ILE:{" "}
                  {latestVisual?.ileMitesPer100Bees != null
                    ? `${latestVisual.ileMitesPer100Bees.toFixed(1)}/100`
                    : t.noData}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                  Pollen:{" "}
                  {latestVisual?.pollenReturnPct != null
                    ? `${latestVisual.pollenReturnPct.toFixed(0)}%`
                    : t.noData}
                </span>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={points}
                  syncId={syncId}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis {...xAxisProps} />
                  <YAxis
                    yAxisId="ile"
                    tick={{ fontSize: 11, fill: "#dc2626" }}
                    domain={[0, "auto"]}
                    width={54}
                  />
                  <YAxis
                    yAxisId="pct"
                    orientation="right"
                    tick={{ fontSize: 11, fill: "#d97706" }}
                    domain={[0, 100]}
                    unit="%"
                    width={52}
                  />
                  <Tooltip content={<TrackTooltip track="vision" locale={locale} />} />

                  <ReferenceLine
                    yAxisId="ile"
                    y={2.0}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    label={{
                      value: t.colossCautionLine,
                      position: "insideTopLeft",
                      fill: "#dc2626",
                      fontSize: 10,
                    }}
                  />

                  <Bar
                    yAxisId="pct"
                    dataKey="pollenReturnPct"
                    name="Pollen Return (%)"
                    fill="#fde68a"
                    stroke="#f59e0b"
                    barSize={10}
                    radius={[3, 3, 0, 0]}
                  />
                  {/* connectNulls={false} accurately displays nighttime camera sleep */}
                  <Line
                    yAxisId="ile"
                    type="monotone"
                    dataKey="ileMitesPer100Bees"
                    name="Varroa ILE (/100 bees)"
                    stroke="#dc2626"
                    strokeWidth={2.25}
                    dot={{ r: 2.5 }}
                    connectNulls={false}
                  />
                  {/* Discrete periodic comb inspection solidity points */}
                  <Line
                    yAxisId="pct"
                    type="monotone"
                    dataKey="broodSolidityPct"
                    name="Brood Solidity (%)"
                    stroke="#0f766e"
                    strokeWidth={0}
                    dot={{ r: 5, fill: "#0f766e", stroke: "#ffffff", strokeWidth: 1.5 }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default HivePhenologyTimeline;
