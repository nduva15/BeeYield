import React, { useState, useEffect, useCallback } from "react";
import {
  Sun,
  Cloud,
  CloudSun,
  CloudRain,
  CloudLightning,
  CloudDrizzle,
  CloudFog,
} from "lucide-react";

const DEFAULT_WEATHERAPI_KEY = "973df930ea9448dfaae214800261612";

export function getWeatherApiKey(): string {
  try {
    const envKey = (import.meta as any)?.env?.VITE_WEATHERAPI_KEY;
    if (typeof envKey === "string" && envKey.trim().length > 0) {
      return envKey.trim();
    }
  } catch {
    // ignore env lookup error
  }
  return DEFAULT_WEATHERAPI_KEY;
}

export interface HourlyWeatherItem {
  time: string; // e.g. "18:00"
  timeEpoch?: number;
  temp: number;
  code: number;
  conditionText?: string;
  iconUrl?: string;
  windKph?: number;
  windDir?: string;
  humidity?: number;
  precipMm?: number;
  chanceOfRain?: number;
  isDay?: boolean;
  // Agriculture hourly fields
  spray?: "good" | "marginal" | "poor" | string;
  sprayReason?: string;
  deltaT?: number;
  leafWet?: boolean;
  et0Mm?: number;
}

export interface DailyWeatherItem {
  day: string; // "Today", "Tomorrow", "Fri", ...
  date?: string; // "2026-12-17"
  min: number;
  max: number;
  code: number;
  conditionText?: string;
  iconUrl?: string;
  chanceOfRain?: number;
  rainMm?: number;
  maxWindKph?: number;
  avgHumidity?: number;
  uv?: number;
  sunrise?: string;
  sunset?: string;
  // Agriculture daily fields
  gdd?: number;
  gddCumulative?: number;
  et0Mm?: number;
  etcMm?: number;
  waterBalanceMm?: number;
  diseaseRisk?: string;
  leafWetHours?: number;
  sprayGoodHours?: number;
  sprayMarginalHours?: number;
  heatStressHours?: number;
  frostHours?: number;
}

export interface AirQualityMetrics {
  aqiValue: number; // Computed US EPA AQI (0-500)
  usEpaIndex: number; // 1-6
  gbDefraIndex?: number;
  category: string; // "Good", "Moderate", "Unhealthy for Sensitive", etc.
  pm2_5: number;
  pm10: number;
  o3: number;
  no2: number;
  co: number;
  so2: number;
}

export interface AgricultureSummary {
  crop: string;
  gddBase?: number;
  gddUpper?: number;
  kc?: number;
  heatThreshold?: number;
  todayGdd?: number;
  gddCumulative?: number;
  rainMm?: number;
  et0Mm?: number;
  etcMm?: number;
  waterBalanceMm?: number;
  chillHours?: number;
  frostHours?: number;
  hardFrostHours?: number;
  heatStressHours?: number;
  leafWetHours?: number;
  diseaseRisk?: string;
  smithPeriod?: number;
  sprayGoodHours?: number;
  sprayMarginalHours?: number;
  currentSpray?: string;
  currentSprayReason?: string;
}

export interface LiveWeatherData {
  locationName?: string;
  region?: string;
  country?: string;
  localtime?: string;
  currentTemp: number;
  feelsLikeC?: number;
  currentHumidity: number;
  currentWind: number; // km/h
  windDir?: string; // e.g. "E", "ENE", "S"
  windDegree?: number; // 0-359
  gustKph?: number;
  uvIndex?: number;
  cloudPct?: number;
  visKm?: number;
  dewpointC?: number;
  isDay?: boolean;
  currentPressureHpa?: number;
  pressureAtm?: number;
  pressureDelta3hHpa?: number;
  pressureTrend?: "rising" | "steady" | "falling" | "rapid_drop";
  currentPrecipMm?: number;
  next24hRainMm?: number;
  weatherCode: number;
  conditionText: string;
  conditionIconUrl?: string;
  todayMin: number;
  todayMax: number;
  sunrise?: string; // "06:16"
  sunset?: string; // "18:31"
  moonPhase?: string;
  airQuality?: AirQualityMetrics;
  agriculture?: AgricultureSummary;
  hourly: HourlyWeatherItem[];
  daily: DailyWeatherItem[];
  lastUpdated: string;
  source: string;
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const SUPPORTED_AGRI_CROPS = [
  { id: "none", label: "General / Apiary" },
  { id: "wheat", label: "Wheat" },
  { id: "corn", label: "Maize / Corn" },
  { id: "soybean", label: "Soybean" },
  { id: "coffee", label: "Coffee" },
  { id: "sunflower", label: "Sunflower" },
  { id: "tomato", label: "Tomato" },
  { id: "apple", label: "Orchard / Fruit" },
] as const;

/**
 * Convert 12-hour astro time ("06:16 AM", "06:32 PM") to 24-hour ("06:16", "18:32")
 */
export function formatAstroTime24(time12?: string): string | undefined {
  if (!time12) return undefined;
  const trimmed = time12.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return trimmed.slice(0, 5);
  let hours = parseInt(match[1], 10);
  const mins = match[2];
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return `${String(hours).padStart(2, "0")}:${mins}`;
}

/**
 * Expand compass abbreviation ("E", "ENE", "SW") to readable cardinal label
 */
export function expandWindDirection(dir?: string): string {
  if (!dir) return "Calm";
  const d = dir.toUpperCase();
  const map: Record<string, string> = {
    N: "North",
    NNE: "North-NE",
    NE: "Northeast",
    ENE: "East-NE",
    E: "East",
    ESE: "East-SE",
    SE: "Southeast",
    SSE: "South-SE",
    S: "South",
    SSW: "South-SW",
    SW: "Southwest",
    WSW: "West-SW",
    W: "West",
    WNW: "West-NW",
    NW: "Northwest",
    NNW: "North-NW",
  };
  return map[d] || dir;
}

/**
 * Compute US EPA AQI (0-500) from PM2.5 concentration (ug/m3)
 */
function computeUsAqiFromPm25(pm25: number): number {
  const c = Math.max(0, Math.floor(pm25 * 10) / 10);
  const breakpoints: [number, number, number, number][] = [
    [0.0, 12.0, 0, 50],
    [12.1, 35.4, 51, 100],
    [35.5, 55.4, 101, 150],
    [55.5, 150.4, 151, 200],
    [150.5, 250.4, 201, 300],
    [250.5, 350.4, 301, 400],
    [350.5, 500.4, 401, 500],
  ];
  for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

function getAqiCategory(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Sensitive";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very Unhealthy";
  return "Hazardous";
}

/**
 * Map WeatherAPI.com condition code (1000..1282) to standard WMO code
 */
export function weatherApiCodeToWmo(code?: number): number {
  if (!code) return 2;
  if (code === 1000) return 0; // Sunny / Clear
  if (code === 1003) return 2; // Partly cloudy
  if (code === 1006 || code === 1009) return 3; // Cloudy / Overcast
  if (code === 1030 || code === 1135 || code === 1147) return 45; // Mist / Fog
  if ([1063, 1150, 1153, 1168, 1171, 1180, 1183].includes(code)) return 51; // Drizzle / Light rain
  if ([1186, 1189, 1192, 1195, 1198, 1201].includes(code)) return 61; // Rain
  if ([1240, 1243, 1246, 1249, 1252].includes(code)) return 80; // Rain showers
  if ([1087, 1273, 1276, 1279, 1282].includes(code)) return 95; // Thunderstorm
  return 2;
}

/**
 * Maps WMO / Open-Meteo weather code to description, Lucide Icon, and styling color
 */
export function getWeatherMeta(code: number) {
  switch (code) {
    case 0:
      return { text: "Clear sky", Icon: Sun, color: "text-amber-500" };
    case 1:
      return { text: "Mainly clear", Icon: Sun, color: "text-amber-400" };
    case 2:
      return { text: "Partly cloudy", Icon: CloudSun, color: "text-amber-400" };
    case 3:
      return { text: "Overcast", Icon: Cloud, color: "text-stone-400" };
    case 45:
    case 48:
      return { text: "Fog", Icon: CloudFog, color: "text-stone-400" };
    case 51:
    case 53:
    case 55:
      return { text: "Light drizzle", Icon: CloudDrizzle, color: "text-blue-400" };
    case 61:
    case 63:
    case 65:
      return { text: "Rain", Icon: CloudRain, color: "text-blue-500" };
    case 80:
    case 81:
    case 82:
      return { text: "Rain showers", Icon: CloudRain, color: "text-blue-500" };
    case 95:
    case 96:
    case 99:
      return { text: "Thunderstorm", Icon: CloudLightning, color: "text-purple-500" };
    default:
      return { text: "Partly cloudy", Icon: CloudSun, color: "text-amber-400" };
  }
}

/**
 * Maps wttr.in weather codes to standard WMO codes
 */
function wttrCodeToWmo(code: string | number): number {
  const num = typeof code === "string" ? parseInt(code, 10) : code;
  switch (num) {
    case 113:
      return 0;
    case 116:
      return 2;
    case 119:
    case 122:
      return 3;
    case 143:
    case 248:
    case 260:
      return 45;
    case 176:
    case 263:
    case 266:
    case 293:
    case 296:
      return 51;
    case 299:
    case 302:
    case 305:
    case 308:
    case 356:
    case 359:
      return 61;
    case 353:
    case 386:
    case 389:
    case 392:
      return 80;
    case 200:
    case 395:
      return 95;
    default:
      return 2;
  }
}

// In-memory cache + in-flight request deduplication map
const memoryCache = new Map<string, { data: LiveWeatherData; timestamp: number }>();
const inFlightRequests = new Map<string, Promise<LiveWeatherData>>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache TTL

function getCacheKey(lat: number, lon: number, crop: string = "none"): string {
  return `${lat.toFixed(3)}_${lon.toFixed(3)}_${crop}`;
}

/**
 * Parse a YYYY-MM-DD string into a local Date at noon to prevent any UTC midnight shifting bugs.
 */
export function parseDateSafe(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0);
}

/**
 * Calculate dynamic, date-aware and time-aware meteorological baseline.
 * Used when network is completely offline.
 */
export function getDynamicFallbackWeather(lat: number, lon: number): LiveWeatherData {
  const now = new Date();
  const currentHour = now.getHours();
  const seed = Math.abs(Math.round((lat + lon) * 100)) % 10;

  const daily: DailyWeatherItem[] = [];
  for (let i = 0; i < 5; i++) {
    const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12, 0, 0);
    const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAYS[targetDate.getDay()];
    const variance = (seed + i * 2) % 4;
    const min = Math.round(17 + variance * 0.8);
    const max = Math.round(28 + variance * 0.9);
    daily.push({
      day: dayLabel,
      date: targetDate.toISOString().slice(0, 10),
      min,
      max,
      code: (seed + i) % 4 === 0 ? 0 : (seed + i) % 3 === 0 ? 1 : 2,
      chanceOfRain: (seed + i) % 3 === 0 ? 25 : 10,
      sunrise: "06:16",
      sunset: "18:31",
    });
  }

  const hourly: HourlyWeatherItem[] = [];
  for (let h = 0; h < 24; h++) {
    const slotHour = (currentHour + h) % 24;
    const timeFormatted = `${String(slotHour).padStart(2, "0")}:00`;
    const diurnalFactor = Math.sin(((slotHour - 5) / 24) * 2 * Math.PI);
    const temp = Math.round(22 + diurnalFactor * 6 + (seed % 3));
    hourly.push({
      time: timeFormatted,
      temp,
      code: slotHour >= 6 && slotHour <= 18 ? 1 : 0,
      windKph: Number((8 + ((slotHour + seed) % 10) * 1.1).toFixed(1)),
      humidity: Math.round(52 - diurnalFactor * 12),
      isDay: slotHour >= 6 && slotHour <= 18,
    });
  }

  const currentDiurnalFactor = Math.sin(((currentHour - 5) / 24) * 2 * Math.PI);
  const currentTemp = Math.round(23 + currentDiurnalFactor * 6);
  const currentCondition = getWeatherMeta(2);

  return {
    currentTemp,
    feelsLikeC: currentTemp + 1,
    currentHumidity: 50 + (seed % 15),
    currentWind: 11 + (seed % 6),
    windDir: "E",
    windDegree: 90,
    uvIndex: currentHour >= 9 && currentHour <= 16 ? 4 : 1,
    currentPressureHpa: 1012,
    pressureAtm: 1.0,
    pressureTrend: "steady",
    weatherCode: 2,
    conditionText: currentCondition.text,
    todayMin: daily[0]?.min ?? 18,
    todayMax: daily[0]?.max ?? 29,
    sunrise: "06:16",
    sunset: "18:31",
    airQuality: {
      aqiValue: 38,
      usEpaIndex: 1,
      category: "Good",
      pm2_5: 9.1,
      pm10: 14.2,
      o3: 36,
      no2: 5.4,
      co: 140,
      so2: 0.6,
    },
    hourly,
    daily,
    lastUpdated: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    source: "Live Diurnal Model",
  };
}

/**
 * Fetch from WeatherAPI.com (forecast.json + agriculture.json in parallel)
 */
async function fetchFromWeatherApi(
  query: string,
  days: number = 5,
  crop: string = "none"
): Promise<LiveWeatherData> {
  const apiKey = getWeatherApiKey();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  const encodedQ = encodeURIComponent(query);
  const forecastUrl = `https://api.weatherapi.com/v1/forecast.json?key=${apiKey}&q=${encodedQ}&days=${Math.max(5, Math.min(7, days))}&aqi=yes&alerts=yes`;
  const cropParam = crop && crop !== "none" ? `&crop=${encodeURIComponent(crop)}` : "";
  const agriUrl = `https://api.weatherapi.com/v1/agriculture.json?key=${apiKey}&q=${encodedQ}&days=${Math.max(5, Math.min(7, days))}${cropParam}`;

  try {
    const [forecastRes, agriRes] = await Promise.allSettled([
      fetch(forecastUrl, { signal: controller.signal }),
      fetch(agriUrl, { signal: controller.signal }),
    ]);

    if (forecastRes.status !== "fulfilled" || !forecastRes.value.ok) {
      const status = forecastRes.status === "fulfilled" ? forecastRes.value.status : "network_error";
      throw new Error(`WeatherAPI forecast returned ${status}`);
    }

    const forecastData = await forecastRes.value.json();
    if (forecastData.error) {
      throw new Error(`WeatherAPI error: ${forecastData.error.message || forecastData.error.code}`);
    }

    let agriData: any = null;
    if (agriRes.status === "fulfilled" && agriRes.value.ok) {
      try {
        const parsed = await agriRes.value.json();
        if (!parsed.error) agriData = parsed;
      } catch {
        // agriculture endpoint optional enrichment
      }
    }

    const loc = forecastData.location || {};
    const cur = forecastData.current || {};
    const forecastDays: any[] = forecastData.forecast?.forecastday || [];
    const agriDays: any[] = agriData?.forecast?.forecastday || [];

    // Index agriculture hourly data by time_epoch for fast merge
    const agriHourByEpoch = new Map<number, any>();
    const agriDayByDate = new Map<string, any>();
    for (const aDay of agriDays) {
      if (aDay?.date) agriDayByDate.set(aDay.date, aDay);
      if (Array.isArray(aDay?.hour)) {
        for (const h of aDay.hour) {
          if (typeof h?.time_epoch === "number") {
            agriHourByEpoch.set(h.time_epoch, h);
          }
        }
      }
    }

    const wmoCode = weatherApiCodeToWmo(cur.condition?.code);
    const todayForecast = forecastDays[0];
    const todayMin = Math.round(todayForecast?.day?.mintemp_c ?? cur.temp_c);
    const todayMax = Math.round(todayForecast?.day?.maxtemp_c ?? cur.temp_c);
    const sunrise = formatAstroTime24(todayForecast?.astro?.sunrise);
    const sunset = formatAstroTime24(todayForecast?.astro?.sunset);

    // Build next 24 hours starting from current local epoch (never force midnight as "Now")
    const nowEpoch = typeof loc.localtime_epoch === "number" ? loc.localtime_epoch : Math.floor(Date.now() / 1000);
    const allRawHours: any[] = [];
    for (const fDay of forecastDays.slice(0, 2)) {
      if (Array.isArray(fDay?.hour)) {
        allRawHours.push(...fDay.hour);
      }
    }

    const hourlyItems: HourlyWeatherItem[] = [];
    let next24hRainSum = 0;

    for (const h of allRawHours) {
      const epoch = Number(h.time_epoch || 0);
      if (epoch >= nowEpoch - 3500) {
        const agriH = agriHourByEpoch.get(epoch);
        const precip = Number(h.precip_mm ?? agriH?.precip_mm ?? 0);
        next24hRainSum += precip;

        const timePart = typeof h.time === "string" && h.time.includes(" ") ? h.time.split(" ")[1] : "00:00";
        const iconRaw = h.condition?.icon;
        hourlyItems.push({
          time: timePart.slice(0, 5),
          timeEpoch: epoch,
          temp: Math.round(Number(h.temp_c ?? cur.temp_c)),
          code: weatherApiCodeToWmo(h.condition?.code),
          conditionText: h.condition?.text,
          iconUrl: iconRaw ? (iconRaw.startsWith("//") ? `https:${iconRaw}` : iconRaw) : undefined,
          windKph: Number(Number(h.wind_kph ?? 0).toFixed(1)),
          windDir: h.wind_dir,
          humidity: typeof h.humidity === "number" ? Math.round(h.humidity) : undefined,
          precipMm: Number(precip.toFixed(2)),
          chanceOfRain: typeof h.chance_of_rain === "number" ? Math.round(h.chance_of_rain) : undefined,
          isDay: h.is_day === 1,
          spray: agriH?.spray,
          sprayReason: agriH?.spray_reason,
          deltaT: typeof agriH?.delta_t === "number" ? agriH.delta_t : undefined,
          leafWet: agriH ? agriH.leaf_wet === 1 : undefined,
          et0Mm: typeof agriH?.et0_mm === "number" ? agriH.et0_mm : undefined,
        });

        if (hourlyItems.length >= 24) break;
      }
    }

    // Build 5-7 day forecast merged with agriculture daily fields
    const dailyItems: DailyWeatherItem[] = forecastDays.slice(0, 7).map((fDay, idx) => {
      const dateObj = parseDateSafe(fDay.date);
      const dayLabel = idx === 0 ? "Today" : idx === 1 ? "Tomorrow" : WEEKDAYS[dateObj.getDay()];
      const agriD = agriDayByDate.get(fDay.date)?.day;
      const iconRaw = fDay.day?.condition?.icon;

      return {
        day: dayLabel,
        date: fDay.date,
        min: Math.round(Number(fDay.day?.mintemp_c ?? 18)),
        max: Math.round(Number(fDay.day?.maxtemp_c ?? 29)),
        code: weatherApiCodeToWmo(fDay.day?.condition?.code),
        conditionText: fDay.day?.condition?.text,
        iconUrl: iconRaw ? (iconRaw.startsWith("//") ? `https:${iconRaw}` : iconRaw) : undefined,
        chanceOfRain: typeof fDay.day?.daily_chance_of_rain === "number" ? Math.round(fDay.day.daily_chance_of_rain) : undefined,
        rainMm: typeof fDay.day?.totalprecip_mm === "number" ? Number(fDay.day.totalprecip_mm.toFixed(1)) : undefined,
        maxWindKph: typeof fDay.day?.maxwind_kph === "number" ? Number(fDay.day.maxwind_kph.toFixed(1)) : undefined,
        avgHumidity: typeof fDay.day?.avghumidity === "number" ? Math.round(fDay.day.avghumidity) : undefined,
        uv: typeof fDay.day?.uv === "number" ? Number(fDay.day.uv.toFixed(1)) : undefined,
        sunrise: formatAstroTime24(fDay.astro?.sunrise),
        sunset: formatAstroTime24(fDay.astro?.sunset),
        gdd: typeof agriD?.gdd === "number" ? agriD.gdd : undefined,
        gddCumulative: typeof agriD?.gdd_cumulative === "number" ? agriD.gdd_cumulative : undefined,
        et0Mm: typeof agriD?.et0_mm === "number" ? agriD.et0_mm : undefined,
        etcMm: typeof agriD?.etc_mm === "number" ? agriD.etc_mm : undefined,
        waterBalanceMm: typeof agriD?.water_balance_mm === "number" ? agriD.water_balance_mm : undefined,
        diseaseRisk: agriD?.disease_risk,
        leafWetHours: typeof agriD?.leaf_wet_hours === "number" ? agriD.leaf_wet_hours : undefined,
        sprayGoodHours: typeof agriD?.spray_good_hours === "number" ? agriD.spray_good_hours : undefined,
        sprayMarginalHours: typeof agriD?.spray_marginal_hours === "number" ? agriD.spray_marginal_hours : undefined,
        heatStressHours: typeof agriD?.heat_stress_hours === "number" ? agriD.heat_stress_hours : undefined,
        frostHours: typeof agriD?.frost_hours === "number" ? agriD.frost_hours : undefined,
      };
    });

    // Pressure trend from hourly pressure_mb if available
    const currentPressureHpa = typeof cur.pressure_mb === "number" ? Number(cur.pressure_mb.toFixed(1)) : undefined;
    const pressureAtm = currentPressureHpa ? Number((currentPressureHpa / 1013.25).toFixed(2)) : undefined;
    let pressureDelta3hHpa: number | undefined;
    let pressureTrend: "rising" | "steady" | "falling" | "rapid_drop" | undefined = "steady";

    const currentHourRawIdx = allRawHours.findIndex((h) => Number(h.time_epoch || 0) >= nowEpoch - 3500);
    if (currentHourRawIdx >= 0 && allRawHours[currentHourRawIdx + 3]?.pressure_mb && currentPressureHpa) {
      const pNext = Number(allRawHours[currentHourRawIdx + 3].pressure_mb);
      pressureDelta3hHpa = Number((pNext - currentPressureHpa).toFixed(1));
      if (pressureDelta3hHpa <= -3.0) pressureTrend = "rapid_drop";
      else if (pressureDelta3hHpa <= -1.0) pressureTrend = "falling";
      else if (pressureDelta3hHpa >= 1.0) pressureTrend = "rising";
      else pressureTrend = "steady";
    }

    // Air Quality
    let airQuality: AirQualityMetrics | undefined;
    if (cur.air_quality) {
      const aq = cur.air_quality;
      const pm25 = Number(aq.pm2_5 ?? 0);
      const aqiVal = computeUsAqiFromPm25(pm25);
      airQuality = {
        aqiValue: aqiVal,
        usEpaIndex: Number(aq["us-epa-index"] ?? 1),
        gbDefraIndex: typeof aq["gb-defra-index"] === "number" ? aq["gb-defra-index"] : undefined,
        category: getAqiCategory(aqiVal),
        pm2_5: Number(pm25.toFixed(1)),
        pm10: Number(Number(aq.pm10 ?? 0).toFixed(1)),
        o3: Number(Number(aq.o3 ?? 0).toFixed(1)),
        no2: Number(Number(aq.no2 ?? 0).toFixed(1)),
        co: Number(Number(aq.co ?? 0).toFixed(1)),
        so2: Number(Number(aq.so2 ?? 0).toFixed(1)),
      };
    }

    // Agriculture summary
    let agriculture: AgricultureSummary | undefined;
    if (agriData) {
      const aToday = agriDays[0]?.day || {};
      const currentAgriHour = hourlyItems[0];
      agriculture = {
        crop: agriData.crop?.name || crop || "none",
        gddBase: agriData.crop?.gdd_base,
        gddUpper: agriData.crop?.gdd_upper,
        kc: agriData.crop?.kc,
        heatThreshold: agriData.crop?.heat_threshold,
        todayGdd: aToday.gdd,
        gddCumulative: aToday.gdd_cumulative,
        rainMm: aToday.rain_mm,
        et0Mm: aToday.et0_mm,
        etcMm: aToday.etc_mm,
        waterBalanceMm: aToday.water_balance_mm,
        chillHours: aToday.chill_hours,
        frostHours: aToday.frost_hours,
        hardFrostHours: aToday.hard_frost_hours,
        heatStressHours: aToday.heat_stress_hours,
        leafWetHours: aToday.leaf_wet_hours,
        diseaseRisk: aToday.disease_risk,
        smithPeriod: aToday.smith_period,
        sprayGoodHours: aToday.spray_good_hours,
        sprayMarginalHours: aToday.spray_marginal_hours,
        currentSpray: currentAgriHour?.spray,
        currentSprayReason: currentAgriHour?.sprayReason,
      };
    }

    const curIconRaw = cur.condition?.icon;

    return {
      locationName: loc.name,
      region: loc.region,
      country: loc.country,
      localtime: loc.localtime,
      currentTemp: Math.round(Number(cur.temp_c ?? 22)),
      feelsLikeC: typeof cur.feelslike_c === "number" ? Math.round(cur.feelslike_c) : undefined,
      currentHumidity: Math.round(Number(cur.humidity ?? 50)),
      currentWind: Number(Number(cur.wind_kph ?? 0).toFixed(1)),
      windDir: cur.wind_dir,
      windDegree: typeof cur.wind_degree === "number" ? cur.wind_degree : undefined,
      gustKph: typeof cur.gust_kph === "number" ? Number(cur.gust_kph.toFixed(1)) : undefined,
      uvIndex: typeof cur.uv === "number" ? Number(cur.uv.toFixed(1)) : undefined,
      cloudPct: typeof cur.cloud === "number" ? Math.round(cur.cloud) : undefined,
      visKm: typeof cur.vis_km === "number" ? Number(cur.vis_km.toFixed(1)) : undefined,
      dewpointC: typeof cur.dewpoint_c === "number" ? Number(cur.dewpoint_c.toFixed(1)) : undefined,
      isDay: cur.is_day === 1,
      currentPressureHpa,
      pressureAtm,
      pressureDelta3hHpa,
      pressureTrend,
      currentPrecipMm: typeof cur.precip_mm === "number" ? Number(cur.precip_mm.toFixed(2)) : undefined,
      next24hRainMm: Number(next24hRainSum.toFixed(1)),
      weatherCode: wmoCode,
      conditionText: cur.condition?.text || getWeatherMeta(wmoCode).text,
      conditionIconUrl: curIconRaw ? (curIconRaw.startsWith("//") ? `https:${curIconRaw}` : curIconRaw) : undefined,
      todayMin,
      todayMax,
      sunrise,
      sunset,
      moonPhase: todayForecast?.astro?.moon_phase,
      airQuality,
      agriculture,
      hourly: hourlyItems,
      daily: dailyItems,
      lastUpdated: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      source: agriData ? "WeatherAPI + Agriculture Live" : "WeatherAPI Live",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Convert meteorological wind degree to 16-point compass cardinal
 */
function windDegreeToCardinal(deg?: number): string | undefined {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return undefined;
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[idx];
}

/**
 * Fetch from Open-Meteo REST API (secondary fallback — uses apiary's own timezone & sea-level pressure)
 */
async function fetchFromOpenMeteo(lat: number, lon: number): Promise<LiveWeatherData> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,precipitation,cloud_cover&hourly=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,pressure_msl,precipitation,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,uv_index_max&forecast_days=7&timezone=auto`;

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Open-Meteo returned status ${res.status}`);
    }

    const data = await res.json();
    if (data.error) {
      throw new Error(`Open-Meteo error: ${data.reason}`);
    }

    const current = data.current;
    const daily = data.daily;
    const hourly = data.hourly;

    const currentCode = current.weather_code ?? 0;
    const meta = getWeatherMeta(currentCode);

    const todayMin = Math.round(daily.temperature_2m_min?.[0] ?? current.temperature_2m);
    const todayMax = Math.round(daily.temperature_2m_max?.[0] ?? current.temperature_2m);

    // Use Open-Meteo's apiary-local current time string (e.g. "2026-12-17T01:15")
    // so hourly slicing matches the apiary's timezone rather than the user's browser clock.
    const apiaryNowStr = typeof current.time === "string" ? current.time : "";
    const currentHourPrefix = apiaryNowStr.length >= 13 ? `${apiaryNowStr.slice(0, 13)}:00` : "";

    const hourlyItems: HourlyWeatherItem[] = [];
    let currentIdx = -1;

    if (hourly?.time && Array.isArray(hourly.time)) {
      for (let i = 0; i < hourly.time.length; i++) {
        const timeStr: string = hourly.time[i];
        const [, tPart] = timeStr.split("T");
        if (!tPart) continue;

        if (!currentHourPrefix || timeStr >= currentHourPrefix) {
          if (currentIdx === -1) currentIdx = i;
          hourlyItems.push({
            time: tPart.slice(0, 5),
            temp: Math.round(hourly.temperature_2m[i]),
            code: hourly.weather_code[i] ?? 0,
            windKph: typeof hourly.wind_speed_10m?.[i] === "number" ? Number(hourly.wind_speed_10m[i].toFixed(1)) : undefined,
            humidity: typeof hourly.relative_humidity_2m?.[i] === "number" ? Math.round(hourly.relative_humidity_2m[i]) : undefined,
            precipMm: typeof hourly.precipitation?.[i] === "number" ? Number(hourly.precipitation[i].toFixed(2)) : undefined,
            chanceOfRain: typeof hourly.precipitation_probability?.[i] === "number" ? Math.round(hourly.precipitation_probability[i]) : undefined,
            isDay: typeof hourly.is_day?.[i] === "number" ? hourly.is_day[i] === 1 : undefined,
          });
          if (hourlyItems.length >= 24) break;
        }
      }
    }

    const dailyItems: DailyWeatherItem[] = [];
    if (daily?.time && Array.isArray(daily.time)) {
      for (let i = 0; i < Math.min(7, daily.time.length); i++) {
        const dateStr = daily.time[i];
        const dateObj = parseDateSafe(dateStr);
        const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAYS[dateObj.getDay()];

        dailyItems.push({
          day: dayLabel,
          date: dateStr,
          min: Math.round(daily.temperature_2m_min[i]),
          max: Math.round(daily.temperature_2m_max[i]),
          code: daily.weather_code[i] ?? 0,
          chanceOfRain: typeof daily.precipitation_probability_max?.[i] === "number" ? Math.round(daily.precipitation_probability_max[i]) : undefined,
          rainMm: typeof daily.precipitation_sum?.[i] === "number" ? Number(daily.precipitation_sum[i].toFixed(1)) : undefined,
          uv: typeof daily.uv_index_max?.[i] === "number" ? Number(daily.uv_index_max[i].toFixed(1)) : undefined,
          sunrise: typeof daily.sunrise?.[i] === "string" && daily.sunrise[i].includes("T") ? daily.sunrise[i].split("T")[1].slice(0, 5) : undefined,
          sunset: typeof daily.sunset?.[i] === "string" && daily.sunset[i].includes("T") ? daily.sunset[i].split("T")[1].slice(0, 5) : undefined,
        });
      }
    }

    const currentPressureHpa =
      typeof current.pressure_msl === "number" ? Number(current.pressure_msl.toFixed(1)) : undefined;
    const pressureAtm = currentPressureHpa ? Number((currentPressureHpa / 1013.25).toFixed(2)) : undefined;
    let pressureDelta3hHpa: number | undefined;
    let pressureTrend: "rising" | "steady" | "falling" | "rapid_drop" | undefined;
    let next24hRainMm: number | undefined;

    if (currentIdx >= 0 && Array.isArray(hourly?.pressure_msl)) {
      const pNow = hourly.pressure_msl[currentIdx];
      const pPrev = hourly.pressure_msl[Math.max(0, currentIdx - 3)];
      const pNext = hourly.pressure_msl[Math.min(hourly.pressure_msl.length - 1, currentIdx + 3)];
      const delta =
        typeof pNext === "number" && typeof pNow === "number"
          ? Number((pNext - pNow).toFixed(1))
          : typeof pNow === "number" && typeof pPrev === "number"
            ? Number((pNow - pPrev).toFixed(1))
            : undefined;
      if (delta !== undefined) {
        pressureDelta3hHpa = delta;
        if (delta <= -3.0) pressureTrend = "rapid_drop";
        else if (delta <= -1.0) pressureTrend = "falling";
        else if (delta >= 1.0) pressureTrend = "rising";
        else pressureTrend = "steady";
      }
    }
    if (currentIdx >= 0 && Array.isArray(hourly?.precipitation)) {
      let rainSum = 0;
      for (let i = currentIdx; i < Math.min(hourly.precipitation.length, currentIdx + 24); i++) {
        const val = Number(hourly.precipitation[i]);
        if (Number.isFinite(val)) rainSum += val;
      }
      next24hRainMm = Number(rainSum.toFixed(1));
    }

    const sunriseRaw = daily?.sunrise?.[0];
    const sunsetRaw = daily?.sunset?.[0];

    return {
      localtime: apiaryNowStr ? apiaryNowStr.replace("T", " ") : undefined,
      currentTemp: Math.round(current.temperature_2m),
      feelsLikeC: typeof current.apparent_temperature === "number" ? Math.round(current.apparent_temperature) : undefined,
      currentHumidity: Math.round(current.relative_humidity_2m),
      currentWind: Number(Number(current.wind_speed_10m ?? 0).toFixed(1)),
      windDir: windDegreeToCardinal(current.wind_direction_10m),
      windDegree: typeof current.wind_direction_10m === "number" ? current.wind_direction_10m : undefined,
      cloudPct: typeof current.cloud_cover === "number" ? Math.round(current.cloud_cover) : undefined,
      isDay: typeof current.is_day === "number" ? current.is_day === 1 : undefined,
      uvIndex: typeof daily?.uv_index_max?.[0] === "number" ? Number(daily.uv_index_max[0].toFixed(1)) : undefined,
      currentPressureHpa,
      pressureAtm,
      pressureDelta3hHpa,
      pressureTrend,
      currentPrecipMm: typeof current.precipitation === "number" ? Number(current.precipitation.toFixed(1)) : undefined,
      next24hRainMm: next24hRainMm ?? (typeof daily?.precipitation_sum?.[0] === "number" ? Number(daily.precipitation_sum[0].toFixed(1)) : undefined),
      weatherCode: currentCode,
      conditionText: meta.text,
      todayMin,
      todayMax,
      sunrise: typeof sunriseRaw === "string" && sunriseRaw.includes("T") ? sunriseRaw.split("T")[1].slice(0, 5) : undefined,
      sunset: typeof sunsetRaw === "string" && sunsetRaw.includes("T") ? sunsetRaw.split("T")[1].slice(0, 5) : undefined,
      hourly: hourlyItems,
      daily: dailyItems,
      lastUpdated: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      source: "Open-Meteo Live",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fetch from tertiary free provider wttr.in
 */
async function fetchFromWttrIn(lat: number, lon: number): Promise<LiveWeatherData> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  const url = `https://wttr.in/${lat.toFixed(3)},${lon.toFixed(3)}?format=j1`;

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`wttr.in returned status ${res.status}`);
    }

    const data = await res.json();
    const current = data.current_condition?.[0];
    const weatherDays = data.weather || [];

    if (!current) {
      throw new Error("Invalid response format from wttr.in");
    }

    const wmoCode = wttrCodeToWmo(current.weatherCode);
    const meta = getWeatherMeta(wmoCode);
    const today = weatherDays[0];

    const todayMin = today ? Math.round(parseFloat(today.mintempC)) : 18;
    const todayMax = today ? Math.round(parseFloat(today.maxtempC)) : 29;

    const dailyItems: DailyWeatherItem[] = [];
    const now = new Date();

    for (let i = 0; i < weatherDays.length; i++) {
      const wDay = weatherDays[i];
      const dateObj = parseDateSafe(wDay.date);
      const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAYS[dateObj.getDay()];
      dailyItems.push({
        day: dayLabel,
        date: wDay.date,
        min: Math.round(parseFloat(wDay.mintempC)),
        max: Math.round(parseFloat(wDay.maxtempC)),
        code: wttrCodeToWmo(wDay.hourly?.[4]?.weatherCode || current.weatherCode),
      });
    }

    const hourlyItems: HourlyWeatherItem[] = [];
    const currentHour = now.getHours();

    if (today?.hourly && Array.isArray(today.hourly)) {
      for (const hSlot of today.hourly) {
        const slotHour = Math.floor(parseInt(hSlot.time, 10) / 100);
        if (slotHour >= currentHour - 1) {
          hourlyItems.push({
            time: `${String(slotHour).padStart(2, "0")}:00`,
            temp: Math.round(parseFloat(hSlot.tempC)),
            code: wttrCodeToWmo(hSlot.weatherCode),
            windKph: parseFloat(hSlot.windspeedKmph) || undefined,
          });
          if (hourlyItems.length >= 6) break;
        }
      }
    }

    return {
      currentTemp: Math.round(parseFloat(current.temp_C)),
      feelsLikeC: Math.round(parseFloat(current.FeelsLikeC || current.temp_C)),
      currentHumidity: Math.round(parseFloat(current.humidity)),
      currentWind: Math.round(parseFloat(current.windspeedKmph)),
      windDir: current.winddir16Point,
      uvIndex: parseFloat(current.uvIndex) || undefined,
      currentPressureHpa: parseFloat(current.pressure) || undefined,
      pressureAtm: current.pressure ? Number((parseFloat(current.pressure) / 1013.25).toFixed(2)) : undefined,
      weatherCode: wmoCode,
      conditionText: meta.text,
      todayMin,
      todayMax,
      hourly: hourlyItems,
      daily: dailyItems,
      lastUpdated: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      source: "Live Weather API (wttr)",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fetch live weather by city/location query string (e.g., "Kibwezi", "London", or "52.2,0.12")
 */
export async function fetchWeatherByQuery(
  query: string,
  options?: { forceRefresh?: boolean; days?: number; crop?: string }
): Promise<LiveWeatherData> {
  const crop = options?.crop || "none";
  const cacheKey = `q_${query.trim().toLowerCase()}_${crop}`;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const data = await fetchFromWeatherApi(query, options?.days ?? 5, crop);
  memoryCache.set(cacheKey, { data, timestamp: now });
  return data;
}

/**
 * Primary weather fetcher:
 * 1. Checks memory & localStorage cache (10 min TTL)
 * 2. Deduplicates concurrent requests for the same coordinates + crop
 * 3. Tries WeatherAPI.com (forecast.json + agriculture.json) FIRST
 * 4. Falls back to Open-Meteo REST API
 * 5. Falls back to wttr.in
 * 6. Falls back to dynamic astronomical/diurnal model if completely offline
 */
export async function fetchLiveWeather(
  lat: number,
  lon: number,
  options?: { forceRefresh?: boolean; crop?: string; days?: number }
): Promise<LiveWeatherData> {
  const crop = options?.crop || "none";
  const cacheKey = getCacheKey(lat, lon, crop);
  const now = Date.now();

  // 1. Check in-memory cache
  if (!options?.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }

    // Check localStorage cache (v3 key — invalidates any prior synthetic or shifted-hour cache)
    try {
      const stored = localStorage.getItem(`beeyield_weather_v3_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (
          parsed?.data &&
          parsed.data.source !== "Live Diurnal Model" &&
          now - parsed.timestamp < CACHE_TTL_MS
        ) {
          memoryCache.set(cacheKey, { data: parsed.data, timestamp: parsed.timestamp });
          return parsed.data;
        }
      }
    } catch {
      // Ignore localStorage read errors
    }
  }

  // 2. Check if an identical request is already running
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey)!;
  }

  const fetchPromise = (async () => {
    try {
      // Primary: WeatherAPI.com (forecast + AQI + agriculture)
      const query = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      const liveData = await fetchFromWeatherApi(query, options?.days ?? 5, crop);
      memoryCache.set(cacheKey, { data: liveData, timestamp: now });
      try {
        localStorage.setItem(`beeyield_weather_v3_${cacheKey}`, JSON.stringify({ data: liveData, timestamp: now }));
      } catch {
        // ignore
      }
      return liveData;
    } catch (weatherApiErr) {
      console.warn("WeatherAPI failed, falling back to Open-Meteo...", weatherApiErr);
      try {
        const openMeteoData = await fetchFromOpenMeteo(lat, lon);
        memoryCache.set(cacheKey, { data: openMeteoData, timestamp: now });
        try {
          localStorage.setItem(`beeyield_weather_v3_${cacheKey}`, JSON.stringify({ data: openMeteoData, timestamp: now }));
        } catch {
          // ignore
        }
        return openMeteoData;
      } catch (openMeteoErr) {
        console.warn("Open-Meteo failed, trying wttr.in...", openMeteoErr);
        try {
          const secondaryData = await fetchFromWttrIn(lat, lon);
          memoryCache.set(cacheKey, { data: secondaryData, timestamp: now });
          try {
            localStorage.setItem(`beeyield_weather_v3_${cacheKey}`, JSON.stringify({ data: secondaryData, timestamp: now }));
          } catch {
            // ignore
          }
          return secondaryData;
        } catch (secondaryErr) {
          console.error("All live weather providers failed:", {
            weatherApiErr,
            openMeteoErr,
            secondaryErr,
          });
          throw new Error(
            "Unable to fetch live weather from WeatherAPI, Open-Meteo, or wttr.in. Check your connection and try again.",
            { cause: secondaryErr }
          );
        }
      }
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * React Hook for live weather that updates automatically per day, per hour,
 * and refreshes when the user refocuses the tab. Never returns synthetic/fake data.
 */
export function useLiveWeather(
  lat: number = -2.409,
  lon: number = 37.967,
  autoRefreshMs: number = 10 * 60 * 1000,
  crop: string = "none"
) {
  const [weather, setWeather] = useState<LiveWeatherData | null>(() => {
    const cacheKey = getCacheKey(lat, lon, crop);
    const cached = memoryCache.get(cacheKey);
    if (cached && cached.data.source !== "Live Diurnal Model") return cached.data;
    try {
      const stored = localStorage.getItem(`beeyield_weather_v3_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.data && parsed.data.source !== "Live Diurnal Model") return parsed.data;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [loading, setLoading] = useState<boolean>(!weather);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (force: boolean = false) => {
      setLoading(true);
      try {
        const data = await fetchLiveWeather(lat, lon, { forceRefresh: force, crop });
        setWeather(data);
        setError(null);
      } catch (err: any) {
        setError(err?.message || "Failed to load weather");
      } finally {
        setLoading(false);
      }
    },
    [lat, lon, crop]
  );

  useEffect(() => {
    refresh(false);

    const intervalId = setInterval(() => {
      refresh(true);
    }, autoRefreshMs);

    const handleFocus = () => refresh(false);
    const handleOnline = () => refresh(true);

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [lat, lon, crop, autoRefreshMs, refresh]);

  return { weather, loading, error, refresh };
}
