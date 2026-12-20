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
import { useViewMode } from "@/contexts/ViewModeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { ActionPlaybookCard } from "./ActionPlaybookCard";
import { buildSatelliteForagePlaybook, type ActionPlaybook } from "@/lib/beekeeper-playbook";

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
  const { isFieldView } = useViewMode();
  const { language } = useLanguage();
  const isSw = (language || "").toLowerCase().startsWith("sw");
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

  const soilMoistPct =
    weather?.soil?.moisture3to9 !== undefined
      ? Math.round(weather.soil.moisture3to9 * 100)
      : weather?.soil?.moisture0to1 !== undefined
        ? Math.round(weather.soil.moisture0to1 * 100)
        : null;

  const weatherForagePlaybook = useMemo<ActionPlaybook | null>(() => {
    if (!weather) return null;
    const maxT = weather.todayMax;
    const rainMm = today?.rainMm ?? 0;
    const windKph = today?.maxWindKph ?? 0;
    const vpd = weather.vpdKpa;
    const isHotDry =
      maxT >= 34 ||
      (vpd !== undefined && vpd >= 2.2) ||
      (soilMoistPct !== null && soilMoistPct < 15);
    const isModerateDry =
      !isHotDry &&
      (maxT >= 30 ||
        (vpd !== undefined && vpd >= 1.5) ||
        (soilMoistPct !== null && soilMoistPct < 24));
    const base = buildSatelliteForagePlaybook({
      status: "valid",
      droughtStatus: isHotDry ? "high" : isModerateDry ? "moderate" : "adequate",
      dearthRisk: isHotDry ? "high" : isModerateDry ? "moderate" : "low",
      bloomPhase: todayFlight?.status === "Optimal" && !isHotDry ? "active" : undefined,
      ndvi: null,
      ndmi: null,
      county: locationLabel,
    });

    const flightHrs = todayFlight?.optimalHrs ?? 0;
    const flightStatus = todayFlight?.status ?? "Moderate";
    const weatherStepEn =
      flightStatus === "Optimal"
        ? `Strong bee flight expected (${flightHrs}h window) — keep hive entrances clear and delay any orchard spraying until after sunset.`
        : flightStatus === "Restricted"
          ? `Limited bee flight today (${flightHrs}h, ${rainMm} mm rain, ${Math.round(windKph)} km/h wind) — avoid opening brood boxes in wet or windy spells.`
          : `Moderate flight window (${flightHrs}h) — schedule quick inspections during calm mid-morning warmth.`;
    const weatherStepSw =
      flightStatus === "Optimal"
        ? `Nyuki wataruka vizuri leo (saa ${flightHrs}) — hakikisha milango iko wazi na usinyunyizie dawa za shamba hadi baada ya jua kutua.`
        : flightStatus === "Restricted"
          ? `Hali ya hewa inapunguza kuruka kwa nyuki leo (saa ${flightHrs}, mvua ${rainMm} mm, upepo ${Math.round(windKph)} km/h) — usifungue mizinga kwenye mvua au upepo mkali.`
          : `Muda wa wastani wa kuruka (saa ${flightHrs}) — fanya ukaguzi mfupi asubuhi joto likiwa shwari.`;

    const heatWaterStepEn = isHotDry
      ? `Hot dry air (${maxT}°C) — top up shaded water troughs with landing floats within 20 m and verify hive roof shade.`
      : `Confirm clean shaded drinking water with floating sticks stays within 20 m of the apiary.`;
    const heatWaterStepSw = isHotDry
      ? `Joto na ukavu (${maxT}°C) — jaza maji safi kwenye kivuli ndani ya mita 20 na kagua kivuli cha paa la mzinga.`
      : `Hakikisha maji safi kwenye kivuli yenye vijiti vya kutua yapo ndani ya mita 20.`;

    const sprayGuardEn =
      "Do NOT spray pesticides or fungicides while bees are flying — wait until after sunset when foragers are inside the hive.";
    const sprayGuardSw =
      "USINYUNYIZIE dawa za wadudu au kuvu wakati nyuki wanaruka — subiri baada ya jua kutua nyuki wote wakiwa mzingani.";

    const techDetails = [
      { label: "Weather source", value: weather.source },
      { label: "Temp range", value: `${weather.todayMin}°C – ${weather.todayMax}°C` },
      { label: "Flight window", value: todayFlight ? `${todayFlight.optimalHrs}h / ${todayFlight.daylightHrs}h (${todayFlight.status})` : "—" },
      ...(vpd !== undefined ? [{ label: "VPD", value: `${vpd} kPa` }] : []),
      ...(today?.gdd !== undefined ? [{ label: "GDD", value: today.gdd.toFixed(1) }] : []),
      ...(today?.et0Mm !== undefined ? [{ label: "ET₀", value: `${today.et0Mm} mm` }] : []),
      { label: "Rain / Wind", value: `${rainMm} mm · ${Math.round(windKph)} km/h` },
    ];

    return {
      ...base,
      id: `weather-pollination-${flightStatus.toLowerCase()}-${isHotDry ? "dry" : "ok"}`,
      headline: {
        en:
          flightStatus === "Optimal" && !isHotDry
            ? `Good pollination flight day (${flightHrs}h) — protect active foragers from sprays`
            : isHotDry
              ? `Hot dry conditions (${maxT}°C) — add shade, water & watch nectar stores`
              : flightStatus === "Restricted"
                ? `Rain or wind limiting bee flight (${flightHrs}h) — keep hives closed and warm`
                : `Steady foraging day (${flightHrs}h window) — plan calm morning checks`,
        sw:
          flightStatus === "Optimal" && !isHotDry
            ? `Siku nzuri ya uchavushaji (saa ${flightHrs}) — linda nyuki dhidi ya dawa`
            : isHotDry
              ? `Joto na ukavu (${maxT}°C) — weka kivuli, maji na kagua akiba ya chakula`
              : flightStatus === "Restricted"
                ? `Mvua au upepo vinapunguza kuruka (saa ${flightHrs}) — acha mizinga imefungwa`
                : `Siku ya wastani ya kutafuta chakula (saa ${flightHrs}) — kagua asubuhi kwa utulivu`,
      },
      steps: {
        en: [weatherStepEn, heatWaterStepEn, ...base.steps.en.slice(0, 1)],
        sw: [weatherStepSw, heatWaterStepSw, ...base.steps.sw.slice(0, 1)],
      },
      doNotDo: {
        en: [sprayGuardEn, ...base.doNotDo.en.filter((d) => !d.toLowerCase().includes("spray")).slice(0, 1)],
        sw: [sprayGuardSw, ...base.doNotDo.sw.filter((d) => !d.toLowerCase().includes("dawa")).slice(0, 1)],
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
    };
  }, [weather, today, todayFlight, soilMoistPct, locationLabel]);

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
              {isFieldView ? (isSw ? "Hali ya Hewa Hai" : "Live Local Weather") : `Live Weather (${weather.source})`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
              {isFieldView ? (isSw ? "Kadirio la Kuruka kwa Nyuki" : "Bee Flight Forecast") : "Weather-Modeled Flight"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Radio className="w-3 h-3" />
              {isFieldView
                ? isSw
                  ? "Hakuna Sensa ya Ndani Bado"
                  : "No Hive Sensor Linked"
                : "In-Hive Sensors: Not Connected"}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {isFieldView
              ? isSw
                ? "Utabiri wa moja kwa moja wa hali ya hewa kwa mizinga yako. Unganisha sensa ya mzinga wakati wowote kwa vipimo vya ndani."
                : "Live local weather for your apiary. Pair an in-hive sensor anytime for inside-hive temperature and weight."
              : "Live daily telemetry from MET Norway (Yr.no) & Open-Meteo. Sensor-only metrics remain unpopulated until hardware is paired."}
          </p>
        </div>
      </div>

      {/* Plain-Language Flight, Water, Shade & Spray-Safety Playbook */}
      {weatherForagePlaybook && (
        <ActionPlaybookCard playbook={weatherForagePlaybook} compact />
      )}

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
            {isFieldView ? "Daytime Warmth" : "Thermal & Bloom Pace"}
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {weather.todayMin}° / {weather.todayMax}°
          </p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            {isFieldView
              ? today?.sunshineHours !== undefined
                ? `${today.sunshineHours}h sunshine today`
                : "Local temperature range"
              : `${today?.gdd !== undefined ? `${today.gdd.toFixed(1)} GDD` : "GDD --"}${today?.sunshineHours !== undefined ? ` · ${today.sunshineHours}h sun` : ""}`}
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-3 space-y-1">
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Droplet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {isFieldView ? "Humidity & Soil Moisture" : "Nectar & Soil Moisture"}
          </p>
          <p className="text-lg font-bold text-foreground tabular-nums">
            {isFieldView
              ? `${weather.currentHumidity}% RH`
              : weather.vpdKpa !== undefined
                ? `${weather.vpdKpa} kPa`
                : `${weather.currentHumidity}% RH`}
          </p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            {soilMoistPct !== null ? `Soil ${soilMoistPct}%` : "Soil --"}
            {!isFieldView && today?.waterBalanceMm !== undefined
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
                    {!isFieldView && d.gdd !== undefined ? `${d.gdd.toFixed(1)} GDD` : readiness.label}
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
                {!isFieldView && selectedDay.et0Mm !== undefined && <span>ET₀ {selectedDay.et0Mm} mm</span>}
                {!isFieldView && selectedDay.waterBalanceMm !== undefined && (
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
              {isFieldView
                ? "Daily weather matched to your apiary location"
                : "Attributed daily via Apiary GPS · Satellite NDVI per PRD-08 (upcoming) · In-hive sensors N/A"}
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
