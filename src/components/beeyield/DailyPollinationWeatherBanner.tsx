import React, { useMemo, useState } from "react";
import {
  Calendar,
  CloudRain,
  Droplet,
  Hexagon,
  Radio,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { type DailyWeatherItem, type LiveWeatherData } from "@/services/weatherService";

export interface BannerHiveSummary {
  id: string;
  name?: string | null;
  hive_code?: string | null;
  hive_type?: string | null;
}

export interface DailyPollinationWeatherBannerProps {
  weather: LiveWeatherData | null;
  locationLabel?: string;
  hives?: BannerHiveSummary[];
  isLoading?: boolean;
  className?: string;
}

function classifyDayFlightReadiness(day: DailyWeatherItem): {
  label: "Optimal" | "Moderate" | "Restricted";
  dotClass: string;
  badgeClass: string;
  estFlightHours: number;
} {
  const rain = day.rainMm ?? 0;
  const wind = day.maxWindKph ?? 0;
  const maxT = day.max;
  const daylight = day.daylightHours ?? 12;
  const wetHrs = day.precipitationHours ?? (rain >= 2 ? 3 : rain > 0.3 ? 1 : 0);

  let usable = Math.max(0, daylight - wetHrs);
  if (maxT < 14 || maxT > 38) usable *= 0.35;
  else if (maxT < 17 || maxT > 35) usable *= 0.7;
  if (wind >= 28) usable *= 0.35;
  else if (wind >= 20) usable *= 0.7;
  const estFlightHours = Number(Math.max(0, Math.min(daylight, usable)).toFixed(1));

  if (rain >= 5 || wind >= 28 || maxT < 14 || estFlightHours < 4) {
    return {
      label: "Restricted",
      dotClass: "bg-rose-500",
      badgeClass: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25",
      estFlightHours,
    };
  }
  if (rain >= 1 || wind >= 20 || maxT > 35 || estFlightHours < 7) {
    return {
      label: "Moderate",
      dotClass: "bg-amber-500",
      badgeClass: "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30",
      estFlightHours,
    };
  }
  return {
    label: "Optimal",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    estFlightHours,
  };
}

export const DailyPollinationWeatherBanner: React.FC<DailyPollinationWeatherBannerProps> = ({
  weather,
  locationLabel,
  hives = [],
  isLoading = false,
  className,
}) => {
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);

  const today = weather?.daily?.[0];

  // Compute today's weather-modeled Bee Flight Hours directly from hourly live data
  const todayFlight = useMemo(() => {
    if (!weather) return null;
    const hourly = weather.hourly || [];
    if (hourly.length >= 6) {
      let optimalHrs = 0;
      let daylightHrs = 0;
      for (const h of hourly.slice(0, 24)) {
        if (h.isDay === false) continue;
        daylightHrs += 1;
        const tOk = h.temp >= 14 && h.temp <= 36;
        const wOk = (h.windKph ?? 0) < 25;
        const rOk = (h.precipMm ?? 0) < 0.2;
        if (tOk && wOk && rOk) optimalHrs += 1;
      }
      if (daylightHrs > 0) {
        const status =
          optimalHrs >= 7 ? "Optimal" : optimalHrs >= 4 ? "Moderate" : "Restricted";
        return { optimalHrs, daylightHrs, status };
      }
    }
    if (today) {
      const cls = classifyDayFlightReadiness(today);
      return {
        optimalHrs: cls.estFlightHours,
        daylightHrs: Math.round(today.daylightHours ?? 12),
        status: cls.label,
      };
    }
    return null;
  }, [weather, today]);

  const dailyList = (weather?.daily || []).slice(0, 7);
  const selectedDay = dailyList[selectedDayIdx] || dailyList[0] || null;

  if (!weather && isLoading) {
    return (
      <div className={cn("rounded-2xl border border-border bg-card p-4 space-y-3 animate-pulse", className)}>
        <div className="h-4 w-56 rounded bg-muted" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-muted/60" />
          ))}
        </div>
      </div>
    );
  }

  if (!weather) return null;

  const soilMoistPct =
    weather.soil?.moisture3to9 !== undefined
      ? Math.round(weather.soil.moisture3to9 * 100)
      : weather.soil?.moisture0to1 !== undefined
        ? Math.round(weather.soil.moisture0to1 * 100)
        : null;

  return (
    <section
      className={cn(
        "rounded-2xl border border-border bg-card shadow-xs p-4 space-y-4",
        className
      )}
    >
      {/* Header + Honest Data Source Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-semibold text-foreground tracking-tight">
              Daily Pollination Weather{locationLabel ? ` · ${locationLabel}` : ""}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Live Weather ({weather.source})
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
              Weather-Modeled Flight
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Radio className="w-3 h-3" />
              In-Hive Sensors: Not Connected
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Live daily telemetry from MET Norway (Yr.no) &amp; Open-Meteo. Sensor-only metrics remain unpopulated until hardware is paired.
          </p>
        </div>
      </div>

      {/* Top 4 Daily KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            Flight Window Today
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {todayFlight ? `${todayFlight.optimalHrs}h` : "--"}
            <span className="text-xs font-medium text-muted-foreground">
              {todayFlight ? ` / ${todayFlight.daylightHrs}h day` : ""}
            </span>
          </p>
          <p className="text-[10px] text-muted-foreground">
            {todayFlight ? `${todayFlight.status} bee flight (modeled)` : "Awaiting hourly forecast"}
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            Thermal &amp; Bloom Pace
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {weather.todayMin}° / {weather.todayMax}°
          </p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            {today?.gdd !== undefined ? `${today.gdd.toFixed(1)} GDD` : "GDD --"}
            {today?.sunshineHours !== undefined ? ` · ${today.sunshineHours}h sun` : ""}
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Droplet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            Nectar &amp; Soil Moisture
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {weather.vpdKpa !== undefined ? `${weather.vpdKpa} kPa` : `${weather.currentHumidity}% RH`}
          </p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            {soilMoistPct !== null ? `Soil ${soilMoistPct}%` : "Soil --"}
            {today?.waterBalanceMm !== undefined
              ? ` · Bal ${today.waterBalanceMm > 0 ? "+" : ""}${today.waterBalanceMm} mm`
              : ""}
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            Rain &amp; Wind Risk
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {today?.rainMm !== undefined ? `${today.rainMm} mm` : "--"}
            <span className="text-xs font-medium text-muted-foreground">
              {today?.maxWindKph !== undefined ? ` · ${today.maxWindKph} km/h` : ""}
            </span>
          </p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            {today?.chanceOfRain !== undefined ? `${today.chanceOfRain}% rain` : "Rain --"}
            {weather.pressureTrend ? ` · Pressure ${weather.pressureTrend.replace("_", " ")}` : ""}
          </p>
        </div>
      </div>

      {/* 7-Day Daily Flight-Readiness Strip */}
      {dailyList.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              7-Day Pollination Flight-Readiness Strip
            </p>
            <span className="text-[10px] text-muted-foreground">Tap any day for full metrics</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {dailyList.map((d, idx) => {
              const readiness = classifyDayFlightReadiness(d);
              const isSelected = idx === selectedDayIdx;
              return (
                <button
                  key={`${d.date || d.day}-${idx}`}
                  type="button"
                  onClick={() => setSelectedDayIdx(idx)}
                  className={cn(
                    "rounded-xl border p-2.5 text-left transition-colors cursor-pointer space-y-1",
                    isSelected
                      ? "bg-amber-500/10 border-amber-500/45 shadow-xs"
                      : "bg-muted/25 border-border hover:bg-muted/50"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-foreground truncate">{d.day}</span>
                    <span className={cn("w-2 h-2 rounded-full shrink-0", readiness.dotClass)} title={readiness.label} />
                  </div>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {d.min}° / {d.max}°
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums truncate">
                    {readiness.estFlightHours}h flight · {d.rainMm ?? 0}mm
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums truncate">
                    {d.gdd !== undefined ? `${d.gdd.toFixed(1)} GDD` : ""}
                    {d.maxWindKph !== undefined ? ` · ${Math.round(d.maxWindKph)}k/h` : ""}
                  </p>
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="rounded-xl bg-muted/30 border border-border px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px]">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <CloudRain className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                {selectedDay.day}
                {selectedDay.date ? ` (${selectedDay.date})` : ""}: {selectedDay.conditionText || "Forecast"}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                {selectedDay.apparentMin !== undefined && selectedDay.apparentMax !== undefined && (
                  <span>Feels {selectedDay.apparentMin}°/{selectedDay.apparentMax}°</span>
                )}
                {selectedDay.maxGustKph !== undefined && <span>Gusts {selectedDay.maxGustKph} km/h</span>}
                {selectedDay.uv !== undefined && <span>UV {selectedDay.uv}</span>}
                {selectedDay.et0Mm !== undefined && <span>ET₀ {selectedDay.et0Mm} mm</span>}
                {selectedDay.waterBalanceMm !== undefined && (
                  <span>Water bal {selectedDay.waterBalanceMm > 0 ? "+" : ""}{selectedDay.waterBalanceMm} mm</span>
                )}
                {selectedDay.sunrise && selectedDay.sunset && (
                  <span>Sun {selectedDay.sunrise}–{selectedDay.sunset}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Per-Hive Daily Data-Point Attribution Strip */}
      {hives.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Hexagon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Per-Hive Daily Weather Data Points ({hives.length} {hives.length === 1 ? "Hive" : "Hives"})
            </p>
            <span className="text-[10px] text-muted-foreground">
              Attributed daily via Apiary GPS · Satellite NDVI per PRD-08 (upcoming) · In-hive sensors N/A
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {hives.slice(0, 6).map((h) => (
              <div
                key={h.id}
                className="rounded-xl bg-muted/25 border border-border px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    {h.name || h.hive_code || "Hive"}
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums truncate">
                    {weather.currentTemp}°C · {todayFlight ? `${todayFlight.optimalHrs}h flight` : "--"} ·{" "}
                    {today?.gdd !== undefined ? `${today.gdd.toFixed(1)} GDD` : "GDD --"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-background border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  No sensor
                </span>
              </div>
            ))}
          </div>
          {hives.length > 6 && (
            <p className="text-[10px] text-muted-foreground">
              +{hives.length - 6} additional hives in this apiary receiving the same daily weather attribution.
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default DailyPollinationWeatherBanner;
