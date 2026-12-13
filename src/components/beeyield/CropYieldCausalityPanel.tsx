import React, { useEffect, useMemo, useState } from "react";
import {
  Thermometer,
  Droplets,
  Gauge,
  Wind,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Loader2,
  SlidersHorizontal,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SCIENTIFIC_CROPS } from "@/lib/pollinationScience";
import { getLastSyncedGps } from "@/services/gpsSyncService";
import {
  loadSharedPollinationContext,
  saveSharedPollinationContext,
  subscribePollinationContext,
  type SharedPollinationContext,
} from "@/lib/pollinationPhenologyAndReports";
import { computeCropYieldCausality } from "@/lib/cropYieldBiophysics";

interface CropYieldCausalityPanelProps {
  showCropSelector?: boolean;
  className?: string;
}

type PanelTab = "yield" | "weather" | "actions";

export const CropYieldCausalityPanel: React.FC<CropYieldCausalityPanelProps> = ({
  showCropSelector = true,
  className,
}) => {
  const [ctx, setCtx] = useState<SharedPollinationContext>(() =>
    loadSharedPollinationContext()
  );
  const [activeTab, setActiveTab] = useState<PanelTab>("yield");
  const [syncingWeather, setSyncingWeather] = useState(false);

  useEffect(() => subscribePollinationContext(setCtx), []);

  const update = (patch: Partial<SharedPollinationContext>) => {
    setCtx(saveSharedPollinationContext(patch));
  };

  const syncLiveWeather = async () => {
    setSyncingWeather(true);
    try {
      const gps = getLastSyncedGps();
      const lat = gps?.latitude ?? -2.409;
      const lng = gps?.longitude ?? 37.967;
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        `&hourly=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation` +
        `&forecast_days=1&timezone=auto`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const h = data?.hourly;
      const nowHour = Math.min(23, Math.max(0, new Date().getHours()));
      const prevHour = Math.max(0, nowHour - 3);
      const tempC = Math.round(Number(h?.temperature_2m?.[nowHour] ?? ctx.ambientTempC));
      const rhPct = Math.round(Number(h?.relative_humidity_2m?.[nowHour] ?? ctx.relativeHumidityPct));
      const pressureNow = Math.round(Number(h?.surface_pressure?.[nowHour] ?? ctx.surfacePressureHpa));
      const pressurePrev = Number(h?.surface_pressure?.[prevHour] ?? pressureNow);
      const delta3h = Math.round((pressureNow - pressurePrev) * 10) / 10;
      const windKmh = Math.round(Number(h?.wind_speed_10m?.[nowHour] ?? ctx.windKmh));
      const precipMm = Number(h?.precipitation?.[nowHour] ?? 0);

      update({
        ambientTempC: tempC,
        relativeHumidityPct: rhPct,
        surfacePressureHpa: pressureNow,
        pressureDelta3hHpa: delta3h,
        windKmh,
        precipMm,
      });
      toast.success(
        `Weather updated: ${tempC}°C, ${rhPct}% RH, ${pressureNow} hPa`
      );
    } catch {
      toast.error("Could not fetch weather. Adjust controls manually.");
    } finally {
      setSyncingWeather(false);
    }
  };

  const causality = useMemo(() => computeCropYieldCausality(ctx), [ctx]);

  const metrics = [
    { label: "Pollen temp", pct: Math.round(causality.factors.etaPollenTemp * 100), detail: `${ctx.ambientTempC}°C` },
    { label: "VPD / stigma", pct: Math.round(causality.factors.etaHumidityVpd * 100), detail: `${causality.vpdKpa.toFixed(2)} kPa` },
    { label: "Nectar flow", pct: Math.round(causality.factors.etaNectarViscosity * 100), detail: `${ctx.relativeHumidityPct}% RH` },
    { label: "Pressure", pct: Math.round(causality.factors.etaBarometric * 100), detail: `${ctx.pressureDelta3hHpa >= 0 ? "+" : ""}${ctx.pressureDelta3hHpa.toFixed(1)} hPa` },
    { label: "Forage reach", pct: Math.round(causality.factors.etaFlightForage * 100), detail: `${ctx.forageFlightRadiusM} m` },
    { label: "Bloom sync", pct: Math.round(causality.factors.etaBloomSync * 100), detail: `BBCH ${ctx.bbchStage}` },
  ];

  const issueCount = causality.attributions.filter((a) => a.kgLostTotal > 0).length;

  return (
    <section
      className={cn(
        "rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs overflow-hidden",
        className
      )}
    >
      {/* Clean Header */}
      <div className="p-4 sm:p-5 border-b border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h3 className="text-base sm:text-lg font-bold text-foreground tracking-tight">
              {causality.crop.name}
            </h3>
            <span className="text-xs text-muted-foreground italic">
              {causality.crop.scientificName}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Projected{" "}
            <strong className="text-foreground font-semibold">
              {causality.realizedYieldKgPerHa.toLocaleString()} kg/ha
            </strong>{" "}
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              (+{causality.realizedYieldLiftPct}%)
            </span>
            {causality.totalRecoverableKg > 0 && (
              <>
                {" · "}
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  +{causality.totalRecoverableKg.toLocaleString()} kg recoverable
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {showCropSelector && (
            <select
              value={ctx.cropId}
              onChange={(e) => update({ cropId: e.target.value })}
              aria-label="Select crop"
              className="flex-1 sm:flex-none h-10 rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground"
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={syncLiveWeather}
            disabled={syncingWeather}
            className="h-10 px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-xs sm:text-sm font-semibold text-foreground inline-flex items-center justify-center gap-1.5 shrink-0 transition"
          >
            {syncingWeather ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudSun className="w-4 h-4 text-[#1B9157]" />
            )}
            <span>Live Weather</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Segmented Tabs */}
      <div className="px-4 sm:px-5 pt-3 border-b border-border flex gap-1 overflow-x-auto">
        {[
          { id: "yield" as const, label: "Yield & Packout", Icon: TrendingUp },
          { id: "weather" as const, label: "Weather & Forage", Icon: SlidersHorizontal },
          {
            id: "actions" as const,
            label: issueCount > 0 ? `Recovery (${issueCount})` : "Recovery",
            Icon: Wrench,
          },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={cn(
              "h-10 px-3.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 -mb-px transition-colors",
              activeTab === id
                ? "border-[#1B9157] text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="p-4 sm:p-5">
        {activeTab === "yield" && (
          <div className="space-y-4">
            {/* 3 Crop-Specific Commercial Output Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {causality.yieldComponents.map((comp) => (
                <div
                  key={comp.label}
                  className="rounded-xl border border-border bg-background/60 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {comp.label}
                    </span>
                    <span
                      className={cn(
                        "w-2 h-2 rounded-full shrink-0",
                        comp.status === "optimal"
                          ? "bg-emerald-500"
                          : comp.status === "moderate"
                          ? "bg-amber-500"
                          : "bg-red-500"
                      )}
                    />
                  </div>
                  <div className="text-xl font-bold text-foreground tracking-tight">
                    {comp.value}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Target {comp.target}
                  </div>
                </div>
              ))}
            </div>

            {/* Compact 6-Factor Status Grid (2-col on phone, 6-col on desktop) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-border bg-muted/20 p-3"
                >
                  <div className="text-xs text-muted-foreground">{m.label}</div>
                  <div
                    className={cn(
                      "text-lg font-bold mt-0.5 tabular-nums",
                      m.pct >= 90
                        ? "text-emerald-600 dark:text-emerald-400"
                        : m.pct >= 72
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                    )}
                  >
                    {m.pct}%
                  </div>
                  <div className="text-xs text-muted-foreground font-mono">
                    {m.detail}
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {causality.profile.reproductiveRiskMechanism}
            </p>
          </div>
        )}

        {activeTab === "weather" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Thermometer className="w-4 h-4 text-amber-500" /> Temperature
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.ambientTempC}°C
                </span>
              </div>
              <input
                type="range"
                min={8}
                max={42}
                step={1}
                value={ctx.ambientTempC}
                onChange={(e) => update({ ambientTempC: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                Optimal pollen window: {causality.profile.pollenOptMinC}–{causality.profile.pollenOptMaxC}°C
              </div>
            </label>

            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Droplets className="w-4 h-4 text-sky-500" /> Humidity (VPD)
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.relativeHumidityPct}% · {causality.vpdKpa.toFixed(2)} kPa
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={98}
                step={1}
                value={ctx.relativeHumidityPct}
                onChange={(e) => update({ relativeHumidityPct: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                Safe VPD ≤ {causality.profile.maxSafeVpdKpa} kPa · Clumping &gt; {causality.profile.highRhClumpingPct}% RH
              </div>
            </label>

            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Gauge className="w-4 h-4 text-indigo-500" /> Barometric Pressure
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.surfacePressureHpa} hPa
                </span>
              </div>
              <input
                type="range"
                min={800}
                max={1030}
                step={2}
                value={ctx.surfacePressureHpa}
                onChange={(e) => update({ surfacePressureHpa: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                Elevation air density baseline
              </div>
            </label>

            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Gauge className="w-4 h-4 text-purple-500" /> 3-Hour Pressure Trend
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.pressureDelta3hHpa >= 0 ? "+" : ""}
                  {ctx.pressureDelta3hHpa.toFixed(1)} hPa
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={4}
                step={0.5}
                value={ctx.pressureDelta3hHpa}
                onChange={(e) => update({ pressureDelta3hHpa: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                {causality.baroState === "storm_suppression"
                  ? "Storm drop suppressing flights"
                  : causality.baroState === "pre_front_surge"
                  ? "Pre-front foraging surge"
                  : "Stable atmospheric pressure"}
              </div>
            </label>

            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Wind className="w-4 h-4 text-teal-500" /> Wind Speed
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.windKmh} km/h
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={38}
                step={1}
                value={ctx.windKmh}
                onChange={(e) => update({ windKmh: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                Foraging drops ~50% above 24 km/h
              </div>
            </label>

            <label className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2 block">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Navigation className="w-4 h-4 text-emerald-500" /> Forage Flight Reach
                </span>
                <span className="text-sm font-bold text-foreground font-mono">
                  {ctx.forageFlightRadiusM} m
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={800}
                step={20}
                value={ctx.forageFlightRadiusM}
                onChange={(e) => update({ forageFlightRadiusM: Number(e.target.value) })}
                className="w-full h-2 accent-[#1B9157]"
              />
              <div className="text-xs text-muted-foreground">
                Target pad reach ≤ {causality.profile.optimalForageRadiusM} m
              </div>
            </label>
          </div>
        )}

        {activeTab === "actions" && (
          <div className="space-y-2.5">
            {causality.attributions.map((attr) => (
              <div
                key={attr.id}
                className="rounded-xl border border-border bg-background/60 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {attr.severity === "optimal" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle
                        className={cn(
                          "w-4 h-4 shrink-0",
                          attr.severity === "critical" ? "text-red-500" : "text-amber-500"
                        )}
                      />
                    )}
                    <span className="text-sm font-semibold text-foreground">
                      {attr.driver}
                    </span>
                    <span className="text-xs font-mono text-muted-foreground">
                      {attr.efficiencyPct}%
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed pl-6">
                    {attr.recoveryAction}
                  </p>
                </div>
                <div className="pl-6 sm:pl-0 sm:text-right shrink-0">
                  {attr.kgLostTotal > 0 ? (
                    <>
                      <div className="text-sm font-bold text-red-600 dark:text-red-400 tabular-nums">
                        −{attr.kgLostTotal.toLocaleString()} kg
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        −${attr.usdLostTotal.toLocaleString()}
                      </div>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-600">
                      On target
                    </span>
                  )}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground pt-1">
              Source: {causality.profile.physiologyCitation}
            </p>
          </div>
        )}
      </div>
    </section>
  );
};

export default CropYieldCausalityPanel;
