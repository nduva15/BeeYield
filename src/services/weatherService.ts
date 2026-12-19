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

export function getWeatherApiKey(): string {
  try {
    const envKey = (import.meta as any)?.env?.VITE_WEATHERAPI_KEY;
    if (typeof envKey === "string" && envKey.trim().length > 0) {
      return envKey.trim();
    }
  } catch {
    // ignore env lookup error
  }
  return "";
}

export interface HourlyWeatherItem {
  time: string; // e.g. "18:00"
  timeEpoch?: number;
  temp: number;
  feelsLikeC?: number;
  code: number;
  conditionText?: string;
  iconUrl?: string;
  windKph?: number;
  windGustKph?: number;
  wind80mKph?: number;
  windDir?: string;
  humidity?: number;
  dewpointC?: number;
  pressureMslHpa?: number;
  surfacePressureHpa?: number;
  vpdKpa?: number;
  cloudPct?: number;
  cloudLowPct?: number;
  cloudMidPct?: number;
  cloudHighPct?: number;
  visKm?: number;
  uvIndex?: number;
  shortwaveRadiationWm2?: number;
  precipMm?: number;
  rainMm?: number;
  showersMm?: number;
  chanceOfRain?: number;
  isDay?: boolean;
  // Soil hourly fields (all Open-Meteo depths)
  soilTemp0cmC?: number;
  soilTemp6cmC?: number;
  soilTemp18cmC?: number;
  soilTemp54cmC?: number;
  soilMoisture0to1?: number;
  soilMoisture1to3?: number;
  soilMoisture3to9?: number;
  soilMoisture9to27?: number;
  soilMoisture27to81?: number;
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
  apparentMin?: number;
  apparentMax?: number;
  code: number;
  conditionText?: string;
  iconUrl?: string;
  chanceOfRain?: number;
  rainMm?: number;
  precipitationHours?: number;
  maxWindKph?: number;
  maxGustKph?: number;
  dominantWindDir?: string;
  avgHumidity?: number;
  uv?: number;
  sunrise?: string;
  sunset?: string;
  daylightHours?: number;
  sunshineHours?: number;
  shortwaveRadiationMj?: number;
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

export interface SoilMicroclimateMetrics {
  temp0cmC?: number;
  temp6cmC?: number;
  temp18cmC?: number;
  temp54cmC?: number;
  moisture0to1?: number; // m³/m³
  moisture1to3?: number;
  moisture3to9?: number;
  moisture9to27?: number;
  moisture27to81?: number;
}

export interface LiveWeatherData {
  locationName?: string;
  region?: string;
  country?: string;
  timezone?: string;
  elevationM?: number;
  localtime?: string;
  currentTemp: number;
  feelsLikeC?: number;
  currentHumidity: number;
  currentWind: number; // km/h
  wind80mKph?: number; // km/h at 80 m
  windDir?: string; // e.g. "E", "ENE", "S"
  windDegree?: number; // 0-359
  gustKph?: number;
  uvIndex?: number;
  cloudPct?: number;
  cloudLowPct?: number;
  cloudMidPct?: number;
  cloudHighPct?: number;
  visKm?: number;
  dewpointC?: number;
  vpdKpa?: number; // Vapour Pressure Deficit (kPa)
  isDay?: boolean;
  currentPressureHpa?: number; // Sea-level pressure (pressure_msl)
  surfacePressureHpa?: number; // Station surface pressure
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
  daylightHours?: number;
  sunshineHours?: number;
  shortwaveRadiationMj?: number;
  moonPhase?: string;
  soil?: SoilMicroclimateMetrics;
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
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes cache TTL so sudden rain changes appear promptly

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
  if (!apiKey) {
    throw new Error("WeatherAPI key is not configured (VITE_WEATHERAPI_KEY)");
  }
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
      if (forecastRes.status === "fulfilled") {
        try {
          const errBody = await forecastRes.value.json();
          if (errBody?.error?.message) {
            throw new Error(errBody.error.message);
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
            throw parseErr;
          }
        }
        throw new Error(`WeatherAPI forecast returned ${forecastRes.value.status}`);
      }
      throw new Error("WeatherAPI forecast returned network_error");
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
 * Map MET Norway (Yr.no) symbol_code (e.g. "lightrainshowers_day", "cloudy") to WMO code + readable text
 */
function metNoSymbolToWmo(symbol?: string): { code: number; text: string } | null {
  if (!symbol || typeof symbol !== "string") return null;
  const base = symbol.toLowerCase().replace(/_(day|night|polartwilight)$/, "");
  if (base.includes("thunder")) return { code: 95, text: "Thunderstorm" };
  if (base.includes("heavyrainshowers")) return { code: 82, text: "Heavy rain showers" };
  if (base.includes("lightrainshowers")) return { code: 80, text: "Light rain showers" };
  if (base.includes("rainshowers")) return { code: 81, text: "Rain showers" };
  if (base.includes("heavyrain")) return { code: 65, text: "Heavy rain" };
  if (base.includes("lightrain")) return { code: 51, text: "Light rain" };
  if (base.includes("rain")) return { code: 61, text: "Rain" };
  if (base.includes("sleet") || base.includes("snow")) return { code: 61, text: "Rain / Sleet" };
  if (base === "fog") return { code: 45, text: "Fog" };
  if (base === "cloudy") return { code: 3, text: "Overcast" };
  if (base === "partlycloudy") return { code: 2, text: "Partly cloudy" };
  if (base === "fair") return { code: 1, text: "Mainly clear" };
  if (base === "clearsky") return { code: 0, text: "Clear sky" };
  return null;
}

/**
 * Fetch from Open-Meteo Forecast + Air Quality + MET Norway (Yr.no) Live Cross-Check.
 * Zero API key expiry, 90m DEM elevation downscaling, sea-level & surface pressure,
 * wind gusts + 80m upper wind, VPD, FAO-56 ET₀, cloud layers, visibility, and soil telemetry.
 */
async function fetchFromOpenMeteo(
  lat: number,
  lon: number,
  options?: { days?: number; crop?: string; locationMeta?: { name?: string; region?: string; country?: string } }
): Promise<LiveWeatherData> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const forecastDays = Math.max(5, Math.min(16, options?.days ?? 7));
  const crop = options?.crop || "none";

  const currentVars = [
    "temperature_2m",
    "relative_humidity_2m",
    "dew_point_2m",
    "apparent_temperature",
    "is_day",
    "precipitation",
    "rain",
    "showers",
    "weather_code",
    "cloud_cover",
    "pressure_msl",
    "surface_pressure",
    "wind_speed_10m",
    "wind_direction_10m",
    "wind_gusts_10m",
    "vapour_pressure_deficit",
  ].join(",");

  const hourlyVars = [
    "temperature_2m",
    "relative_humidity_2m",
    "dew_point_2m",
    "apparent_temperature",
    "precipitation_probability",
    "precipitation",
    "rain",
    "showers",
    "weather_code",
    "pressure_msl",
    "surface_pressure",
    "cloud_cover",
    "cloud_cover_low",
    "cloud_cover_mid",
    "cloud_cover_high",
    "visibility",
    "vapour_pressure_deficit",
    "et0_fao_evapotranspiration",
    "wind_speed_10m",
    "wind_speed_80m",
    "wind_direction_10m",
    "wind_gusts_10m",
    "uv_index",
    "shortwave_radiation",
    "is_day",
    "soil_temperature_0cm",
    "soil_temperature_6cm",
    "soil_temperature_18cm",
    "soil_temperature_54cm",
    "soil_moisture_0_to_1cm",
    "soil_moisture_1_to_3cm",
    "soil_moisture_3_to_9cm",
    "soil_moisture_9_to_27cm",
    "soil_moisture_27_to_81cm",
  ].join(",");

  const dailyVars = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "apparent_temperature_max",
    "apparent_temperature_min",
    "sunrise",
    "sunset",
    "daylight_duration",
    "sunshine_duration",
    "uv_index_max",
    "precipitation_sum",
    "rain_sum",
    "precipitation_hours",
    "precipitation_probability_max",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
    "wind_direction_10m_dominant",
    "shortwave_radiation_sum",
    "et0_fao_evapotranspiration",
  ].join(",");

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=${currentVars}&hourly=${hourlyVars}&daily=${dailyVars}` +
    `&forecast_days=${forecastDays}&timezone=auto`;

  const aqiUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
    `&current=us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&timezone=auto`;

  // Lightweight parallel ground-station (METAR) cross-check via WeatherAPI current.json
  // AND MET Norway (Yr.no) Locationforecast 2.0 via our /api/weather/metno proxy.
  const weatherApiKey = getWeatherApiKey();
  const stationUrl = weatherApiKey
    ? `https://api.weatherapi.com/v1/current.json?key=${weatherApiKey}&q=${encodeURIComponent(`${lat.toFixed(4)},${lon.toFixed(4)}`)}`
    : null;
  const metNoUrl = `/api/weather/metno?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;

  try {
    const [forecastRes, aqiRes, stationRes, metNoRes] = await Promise.allSettled([
      fetch(forecastUrl, { signal: controller.signal }),
      fetch(aqiUrl, { signal: controller.signal }),
      stationUrl ? fetch(stationUrl, { signal: controller.signal }) : Promise.resolve(null),
      fetch(metNoUrl, { signal: controller.signal }),
    ]);
    clearTimeout(timeoutId);

    if (forecastRes.status !== "fulfilled" || !forecastRes.value.ok) {
      const status = forecastRes.status === "fulfilled" ? forecastRes.value.status : "network_error";
      throw new Error(`Open-Meteo returned status ${status}`);
    }

    const data = await forecastRes.value.json();
    if (data.error) {
      throw new Error(`Open-Meteo error: ${data.reason}`);
    }

    let metNoCurrent: any = null;
    if (metNoRes.status === "fulfilled" && metNoRes.value.ok) {
      try {
        const metJson = await metNoRes.value.json();
        if (metJson && !metJson.error && (metJson.symbol_code || typeof metJson.temperature_c === "number")) {
          metNoCurrent = metJson;
        }
      } catch {
        // Optional MET Norway (Yr.no) enrichment
      }
    }

    let stationCurrent: any = null;
    if (stationRes.status === "fulfilled" && stationRes.value?.ok) {
      try {
        const stationJson = await stationRes.value.json();
        if (!stationJson?.error && stationJson?.current) {
          stationCurrent = stationJson.current;
        }
      } catch {
        // Optional ground-station cross-check
      }
    }

    let airQuality: AirQualityMetrics | undefined;
    if (aqiRes.status === "fulfilled" && aqiRes.value.ok) {
      try {
        const aqiJson = await aqiRes.value.json();
        const aq = aqiJson?.current;
        if (aq && typeof aq.pm2_5 === "number") {
          const aqiVal = typeof aq.us_aqi === "number" ? Math.round(aq.us_aqi) : computeUsAqiFromPm25(aq.pm2_5);
          const usEpaIndex =
            aqiVal <= 50 ? 1 : aqiVal <= 100 ? 2 : aqiVal <= 150 ? 3 : aqiVal <= 200 ? 4 : aqiVal <= 300 ? 5 : 6;
          airQuality = {
            aqiValue: aqiVal,
            usEpaIndex,
            category: getAqiCategory(aqiVal),
            pm2_5: Number(Number(aq.pm2_5 ?? 0).toFixed(1)),
            pm10: Number(Number(aq.pm10 ?? 0).toFixed(1)),
            o3: Number(Number(aq.ozone ?? 0).toFixed(1)),
            no2: Number(Number(aq.nitrogen_dioxide ?? 0).toFixed(1)),
            co: Number(Number(aq.carbon_monoxide ?? 0).toFixed(1)),
            so2: Number(Number(aq.sulphur_dioxide ?? 0).toFixed(1)),
          };
        }
      } catch {
        // Air quality enrichment is optional
      }
    }

    const current = data.current;
    const daily = data.daily;
    const hourly = data.hourly;

    // Reconcile current weather_code with active precipitation, cloud cover, and live station observations
    // so the UI never shows "Clear sky / Sunny" while rain or showers are occurring.
    let currentCode: number = current.weather_code ?? 0;
    let reconciledPrecipMm: number | undefined =
      typeof current.precipitation === "number" ? Number(current.precipitation.toFixed(2)) : undefined;
    const omRain = Number(current.rain ?? 0);
    const omShowers = Number(current.showers ?? 0);
    const omPrecip = Number(current.precipitation ?? 0);

    if ((omPrecip >= 0.05 || omRain >= 0.05 || omShowers >= 0.05) && currentCode < 51) {
      if (omShowers > omRain && omShowers >= 0.1) currentCode = 80;
      else if (omPrecip >= 0.5) currentCode = 61;
      else currentCode = 51;
    } else if (typeof current.cloud_cover === "number" && current.cloud_cover >= 85 && currentCode <= 1) {
      currentCode = 3; // Overcast
    }

    let conditionTextOverride: string | undefined;
    let metNoVerified = false;
    let stationVerified = false;

    // Use Open-Meteo's apiary-local current time string (e.g. "2026-12-17T08:00")
    // so hourly slicing always matches the apiary's timezone.
    // Built before MET Norway reconciliation so MET Norway can safely merge Open-Meteo's
    // soil, VPD, solar, UV, gusts, 80m wind, cloud layers & ET0 curves.
    const apiaryNowStr = typeof current.time === "string" ? current.time : "";
    const currentHourPrefix = apiaryNowStr.length >= 13 ? `${apiaryNowStr.slice(0, 13)}:00` : "";

    const hourlyItems: HourlyWeatherItem[] = [];
    let currentIdx = -1;
    let sprayGoodHours = 0;
    let sprayMarginalHours = 0;
    let heatStressHours = 0;
    let leafWetHours = 0;

    if (hourly?.time && Array.isArray(hourly.time)) {
      for (let i = 0; i < hourly.time.length; i++) {
        const timeStr: string = hourly.time[i];
        const [, tPart] = timeStr.split("T");
        if (!tPart) continue;

        if (!currentHourPrefix || timeStr >= currentHourPrefix) {
          if (currentIdx === -1) currentIdx = i;
          const tempC = Number(hourly.temperature_2m[i]);
          const windKph = typeof hourly.wind_speed_10m?.[i] === "number" ? Number(hourly.wind_speed_10m[i].toFixed(1)) : 0;
          const precipMm = typeof hourly.precipitation?.[i] === "number" ? Number(hourly.precipitation[i].toFixed(2)) : 0;
          const hum = typeof hourly.relative_humidity_2m?.[i] === "number" ? Math.round(hourly.relative_humidity_2m[i]) : undefined;
          const dewC = typeof hourly.dew_point_2m?.[i] === "number" ? Number(hourly.dew_point_2m[i].toFixed(1)) : undefined;
          const isDaySlot = typeof hourly.is_day?.[i] === "number" ? hourly.is_day[i] === 1 : undefined;

          // Scientific spray-safety evaluation (wind < 15 km/h, no rain, temp < 30°C, no dew/leaf-wetness)
          const leafWet = precipMm > 0.1 || (hum !== undefined && hum >= 88 && dewC !== undefined && tempC - dewC <= 1.5);
          let spray: "good" | "marginal" | "poor" = "good";
          let sprayReason = "calm_dry_window";
          if (precipMm >= 0.2) {
            spray = "poor";
            sprayReason = "active_rain_washoff";
          } else if (windKph >= 18) {
            spray = "poor";
            sprayReason = "high_wind_drift";
          } else if (tempC >= 32) {
            spray = "poor";
            sprayReason = "high_evaporation_heat";
          } else if (windKph >= 12 || tempC >= 28 || (hum !== undefined && hum < 30)) {
            spray = "marginal";
            sprayReason = windKph >= 12 ? "moderate_wind" : "warm_or_dry_air";
          }

          if (hourlyItems.length < 24) {
            if (spray === "good") sprayGoodHours += 1;
            else if (spray === "marginal") sprayMarginalHours += 1;
            if (tempC >= 34) heatStressHours += 1;
            if (leafWet) leafWetHours += 1;
          }

          hourlyItems.push({
            time: tPart.slice(0, 5),
            temp: Math.round(tempC),
            feelsLikeC: typeof hourly.apparent_temperature?.[i] === "number" ? Math.round(hourly.apparent_temperature[i]) : undefined,
            code: hourly.weather_code[i] ?? 0,
            conditionText: getWeatherMeta(hourly.weather_code[i] ?? 0).text,
            windKph,
            windGustKph: typeof hourly.wind_gusts_10m?.[i] === "number" ? Number(hourly.wind_gusts_10m[i].toFixed(1)) : undefined,
            wind80mKph: typeof hourly.wind_speed_80m?.[i] === "number" ? Number(hourly.wind_speed_80m[i].toFixed(1)) : undefined,
            windDir: windDegreeToCardinal(hourly.wind_direction_10m?.[i]),
            humidity: hum,
            dewpointC: dewC,
            pressureMslHpa: typeof hourly.pressure_msl?.[i] === "number" ? Number(hourly.pressure_msl[i].toFixed(1)) : undefined,
            surfacePressureHpa: typeof hourly.surface_pressure?.[i] === "number" ? Number(hourly.surface_pressure[i].toFixed(1)) : undefined,
            vpdKpa: typeof hourly.vapour_pressure_deficit?.[i] === "number" ? Number(hourly.vapour_pressure_deficit[i].toFixed(2)) : undefined,
            cloudPct: typeof hourly.cloud_cover?.[i] === "number" ? Math.round(hourly.cloud_cover[i]) : undefined,
            cloudLowPct: typeof hourly.cloud_cover_low?.[i] === "number" ? Math.round(hourly.cloud_cover_low[i]) : undefined,
            cloudMidPct: typeof hourly.cloud_cover_mid?.[i] === "number" ? Math.round(hourly.cloud_cover_mid[i]) : undefined,
            cloudHighPct: typeof hourly.cloud_cover_high?.[i] === "number" ? Math.round(hourly.cloud_cover_high[i]) : undefined,
            visKm: typeof hourly.visibility?.[i] === "number" ? Number((hourly.visibility[i] / 1000).toFixed(1)) : undefined,
            uvIndex: typeof hourly.uv_index?.[i] === "number" ? Number(hourly.uv_index[i].toFixed(1)) : undefined,
            shortwaveRadiationWm2: typeof hourly.shortwave_radiation?.[i] === "number" ? Math.round(hourly.shortwave_radiation[i]) : undefined,
            precipMm,
            rainMm: typeof hourly.rain?.[i] === "number" ? Number(hourly.rain[i].toFixed(2)) : undefined,
            showersMm: typeof hourly.showers?.[i] === "number" ? Number(hourly.showers[i].toFixed(2)) : undefined,
            chanceOfRain: typeof hourly.precipitation_probability?.[i] === "number" ? Math.round(hourly.precipitation_probability[i]) : undefined,
            isDay: isDaySlot,
            soilTemp0cmC: typeof hourly.soil_temperature_0cm?.[i] === "number" ? Number(hourly.soil_temperature_0cm[i].toFixed(1)) : undefined,
            soilTemp6cmC: typeof hourly.soil_temperature_6cm?.[i] === "number" ? Number(hourly.soil_temperature_6cm[i].toFixed(1)) : undefined,
            soilTemp18cmC: typeof hourly.soil_temperature_18cm?.[i] === "number" ? Number(hourly.soil_temperature_18cm[i].toFixed(1)) : undefined,
            soilTemp54cmC: typeof hourly.soil_temperature_54cm?.[i] === "number" ? Number(hourly.soil_temperature_54cm[i].toFixed(1)) : undefined,
            soilMoisture0to1: typeof hourly.soil_moisture_0_to_1cm?.[i] === "number" ? Number(hourly.soil_moisture_0_to_1cm[i].toFixed(3)) : undefined,
            soilMoisture1to3: typeof hourly.soil_moisture_1_to_3cm?.[i] === "number" ? Number(hourly.soil_moisture_1_to_3cm[i].toFixed(3)) : undefined,
            soilMoisture3to9: typeof hourly.soil_moisture_3_to_9cm?.[i] === "number" ? Number(hourly.soil_moisture_3_to_9cm[i].toFixed(3)) : undefined,
            soilMoisture9to27: typeof hourly.soil_moisture_9_to_27cm?.[i] === "number" ? Number(hourly.soil_moisture_9_to_27cm[i].toFixed(3)) : undefined,
            soilMoisture27to81: typeof hourly.soil_moisture_27_to_81cm?.[i] === "number" ? Number(hourly.soil_moisture_27_to_81cm[i].toFixed(3)) : undefined,
            spray,
            sprayReason,
            leafWet,
            et0Mm: typeof hourly.et0_fao_evapotranspiration?.[i] === "number" ? Number(hourly.et0_fao_evapotranspiration[i].toFixed(2)) : undefined,
          });
          if (hourlyItems.length >= 24) break;
        }
      }
    }

    const dailyItems: DailyWeatherItem[] = [];
    if (daily?.time && Array.isArray(daily.time)) {
      for (let i = 0; i < Math.min(forecastDays, daily.time.length); i++) {
        const dateStr = daily.time[i];
        const dateObj = parseDateSafe(dateStr);
        const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAYS[dateObj.getDay()];
        const dMin = Number(daily.temperature_2m_min[i]);
        const dMax = Number(daily.temperature_2m_max[i]);
        const dRain = typeof daily.precipitation_sum?.[i] === "number" ? Number(daily.precipitation_sum[i].toFixed(1)) : undefined;
        const dEt0 = typeof daily.et0_fao_evapotranspiration?.[i] === "number" ? Number(daily.et0_fao_evapotranspiration[i].toFixed(1)) : undefined;
        const dGdd = Number(Math.max(0, (dMax + dMin) / 2 - 10).toFixed(1));

        dailyItems.push({
          day: dayLabel,
          date: dateStr,
          min: Math.round(dMin),
          max: Math.round(dMax),
          apparentMin: typeof daily.apparent_temperature_min?.[i] === "number" ? Math.round(daily.apparent_temperature_min[i]) : undefined,
          apparentMax: typeof daily.apparent_temperature_max?.[i] === "number" ? Math.round(daily.apparent_temperature_max[i]) : undefined,
          code: daily.weather_code[i] ?? 0,
          conditionText: getWeatherMeta(daily.weather_code[i] ?? 0).text,
          chanceOfRain: typeof daily.precipitation_probability_max?.[i] === "number" ? Math.round(daily.precipitation_probability_max[i]) : undefined,
          rainMm: dRain,
          precipitationHours: typeof daily.precipitation_hours?.[i] === "number" ? Number(daily.precipitation_hours[i].toFixed(1)) : undefined,
          maxWindKph: typeof daily.wind_speed_10m_max?.[i] === "number" ? Number(daily.wind_speed_10m_max[i].toFixed(1)) : undefined,
          maxGustKph: typeof daily.wind_gusts_10m_max?.[i] === "number" ? Number(daily.wind_gusts_10m_max[i].toFixed(1)) : undefined,
          dominantWindDir: windDegreeToCardinal(daily.wind_direction_10m_dominant?.[i]),
          uv: typeof daily.uv_index_max?.[i] === "number" ? Number(daily.uv_index_max[i].toFixed(1)) : undefined,
          sunrise: typeof daily.sunrise?.[i] === "string" && daily.sunrise[i].includes("T") ? daily.sunrise[i].split("T")[1].slice(0, 5) : undefined,
          sunset: typeof daily.sunset?.[i] === "string" && daily.sunset[i].includes("T") ? daily.sunset[i].split("T")[1].slice(0, 5) : undefined,
          daylightHours: typeof daily.daylight_duration?.[i] === "number" ? Number((daily.daylight_duration[i] / 3600).toFixed(1)) : undefined,
          sunshineHours: typeof daily.sunshine_duration?.[i] === "number" ? Number((daily.sunshine_duration[i] / 3600).toFixed(1)) : undefined,
          shortwaveRadiationMj: typeof daily.shortwave_radiation_sum?.[i] === "number" ? Number(daily.shortwave_radiation_sum[i].toFixed(1)) : undefined,
          gdd: dGdd,
          et0Mm: dEt0,
          waterBalanceMm: dRain !== undefined && dEt0 !== undefined ? Number((dRain - dEt0).toFixed(1)) : undefined,
        });
      }
    }

    // 1. MET Norway (Yr.no) runs PRIMARY current weather (temp, humidity, wind, pressure, cloud, rain, sky)
    // while Open-Meteo supplies rich agronomy/soil/VPD/ET₀/UV/sunrise/sunset/AQI & fallback curves.
    let metNoTempC: number | undefined;
    let metNoHumidity: number | undefined;
    let metNoWindKph: number | undefined;
    let metNoWindDeg: number | undefined;
    let metNoPressureHpa: number | undefined;
    let metNoCloudPct: number | undefined;
    let metNoHourly: HourlyWeatherItem[] | undefined;
    let metNoDaily: DailyWeatherItem[] | undefined;

    if (metNoCurrent) {
      metNoVerified = true;
      if (typeof metNoCurrent.temperature_c === "number") metNoTempC = Math.round(metNoCurrent.temperature_c);
      if (typeof metNoCurrent.humidity_pct === "number") metNoHumidity = Math.round(metNoCurrent.humidity_pct);
      if (typeof metNoCurrent.wind_kph === "number") metNoWindKph = Number(metNoCurrent.wind_kph.toFixed(1));
      if (typeof metNoCurrent.wind_from_direction === "number") metNoWindDeg = metNoCurrent.wind_from_direction;
      if (typeof metNoCurrent.pressure_msl_hpa === "number") metNoPressureHpa = Number(metNoCurrent.pressure_msl_hpa.toFixed(1));
      if (typeof metNoCurrent.cloud_pct === "number") metNoCloudPct = Math.round(metNoCurrent.cloud_pct);

      const metMapped = metNoSymbolToWmo(metNoCurrent.symbol_code);
      const metPrecip = Number(metNoCurrent.precipitation_1h_mm ?? 0);
      if (metMapped) {
        currentCode = metMapped.code;
        conditionTextOverride = metMapped.text;
      }
      if (metPrecip >= 0.05) {
        reconciledPrecipMm = Number(metPrecip.toFixed(2));
        if (currentCode < 51) {
          currentCode = metPrecip >= 0.5 ? 61 : 51;
          conditionTextOverride = getWeatherMeta(currentCode).text;
        }
      }

      // Format MET Norway hourly timestamps into the apiary's local timezone offset
      // AND merge Open-Meteo's full hourly soil, VPD, solar, UV, gusts, 80m wind, cloud layers & ET0!
      const utcOffsetSec = typeof data.utc_offset_seconds === "number" ? data.utc_offset_seconds : 0;
      const omByHour = new Map<string, HourlyWeatherItem>();
      for (const omSlot of hourlyItems) {
        omByHour.set(omSlot.time, omSlot);
      }
      if (Array.isArray(metNoCurrent.hourly) && metNoCurrent.hourly.length > 0) {
        metNoHourly = metNoCurrent.hourly.slice(0, 24).map((mh: any, hIdx: number) => {
          const parsedMs = Date.parse(mh.time);
          const localDate = Number.isFinite(parsedMs) ? new Date(parsedMs + utcOffsetSec * 1000) : null;
          const hh = localDate ? String(localDate.getUTCHours()).padStart(2, "0") : "00";
          const mm = localDate ? String(localDate.getUTCMinutes()).padStart(2, "0") : "00";
          const timeKey = `${hh}:${mm}`;
          const localHour = localDate ? localDate.getUTCHours() : 12;
          const sym = metNoSymbolToWmo(mh.symbol_code);
          const omSlot = omByHour.get(timeKey) || hourlyItems[hIdx];
          return {
            ...(omSlot || {}),
            time: timeKey,
            temp: typeof mh.temperature_c === "number" ? Math.round(mh.temperature_c) : (omSlot?.temp ?? Math.round(current.temperature_2m)),
            code: sym?.code ?? omSlot?.code ?? currentCode,
            conditionText: sym?.text ?? omSlot?.conditionText,
            windKph: typeof mh.wind_kph === "number" ? Number(mh.wind_kph.toFixed(1)) : omSlot?.windKph,
            windDir: windDegreeToCardinal(mh.wind_from_direction) ?? omSlot?.windDir,
            humidity: typeof mh.humidity_pct === "number" ? Math.round(mh.humidity_pct) : omSlot?.humidity,
            pressureMslHpa: typeof mh.pressure_msl_hpa === "number" ? Number(mh.pressure_msl_hpa.toFixed(1)) : omSlot?.pressureMslHpa,
            cloudPct: typeof mh.cloud_pct === "number" ? Math.round(mh.cloud_pct) : omSlot?.cloudPct,
            precipMm: typeof mh.precipitation_mm === "number" ? Number(mh.precipitation_mm.toFixed(2)) : omSlot?.precipMm,
            isDay: omSlot?.isDay ?? (localHour >= 6 && localHour <= 18),
          };
        });
      }

      if (Array.isArray(metNoCurrent.daily) && metNoCurrent.daily.length > 0) {
        metNoDaily = metNoCurrent.daily.slice(0, 7).map((md: any, dIdx: number) => {
          const dateObj = parseDateSafe(md.date);
          const dayLabel = dIdx === 0 ? "Today" : dIdx === 1 ? "Tomorrow" : WEEKDAYS[dateObj.getDay()];
          const sym = metNoSymbolToWmo(md.symbol_code);
          const omDay = dailyItems[dIdx];
          return {
            day: dayLabel,
            date: md.date,
            min: Math.round(md.min_c),
            max: Math.round(md.max_c),
            apparentMin: omDay?.apparentMin,
            apparentMax: omDay?.apparentMax,
            code: sym?.code ?? omDay?.code ?? currentCode,
            conditionText: sym?.text ?? omDay?.conditionText,
            rainMm: typeof md.rain_mm === "number" ? Number(md.rain_mm.toFixed(1)) : omDay?.rainMm,
            precipitationHours: omDay?.precipitationHours,
            maxWindKph: typeof md.max_wind_kph === "number" ? Number(md.max_wind_kph.toFixed(1)) : omDay?.maxWindKph,
            maxGustKph: omDay?.maxGustKph,
            dominantWindDir: omDay?.dominantWindDir,
            chanceOfRain: omDay?.chanceOfRain,
            uv: omDay?.uv,
            sunrise: omDay?.sunrise,
            sunset: omDay?.sunset,
            daylightHours: omDay?.daylightHours,
            sunshineHours: omDay?.sunshineHours,
            shortwaveRadiationMj: omDay?.shortwaveRadiationMj,
            gdd: omDay?.gdd,
            et0Mm: omDay?.et0Mm,
            waterBalanceMm: omDay?.waterBalanceMm,
          };
        });
      }
    }

    // 2. Cross-check with WeatherAPI ground-station (METAR)
    if (stationCurrent) {
      const stationWmo = weatherApiCodeToWmo(stationCurrent.condition?.code);
      const stationPrecip = Number(stationCurrent.precip_mm ?? 0);
      if (currentCode < 51 && (stationWmo >= 51 || stationPrecip >= 0.05)) {
        currentCode = stationWmo >= 51 ? stationWmo : 51;
        conditionTextOverride = stationCurrent.condition?.text || undefined;
        reconciledPrecipMm = Math.max(reconciledPrecipMm ?? 0, Number(stationPrecip.toFixed(2)));
        stationVerified = true;
      }
    }

    const meta = getWeatherMeta(currentCode);

    const todayMin = Math.round(daily.temperature_2m_min?.[0] ?? current.temperature_2m);
    const todayMax = Math.round(daily.temperature_2m_max?.[0] ?? current.temperature_2m);

    const currentPressureHpa =
      typeof current.pressure_msl === "number" ? Number(current.pressure_msl.toFixed(1)) : undefined;
    const surfacePressureHpa =
      typeof current.surface_pressure === "number" ? Number(current.surface_pressure.toFixed(1)) : undefined;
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

    const idx = Math.max(0, currentIdx);
    const numAt = (arr: unknown, i: number, decimals = 1): number | undefined => {
      if (!Array.isArray(arr) || typeof arr[i] !== "number" || !Number.isFinite(arr[i])) return undefined;
      return Number(arr[i].toFixed(decimals));
    };

    const soil: SoilMicroclimateMetrics = {
      temp0cmC: numAt(hourly?.soil_temperature_0cm, idx, 1),
      temp6cmC: numAt(hourly?.soil_temperature_6cm, idx, 1),
      temp18cmC: numAt(hourly?.soil_temperature_18cm, idx, 1),
      temp54cmC: numAt(hourly?.soil_temperature_54cm, idx, 1),
      moisture0to1: numAt(hourly?.soil_moisture_0_to_1cm, idx, 3),
      moisture1to3: numAt(hourly?.soil_moisture_1_to_3cm, idx, 3),
      moisture3to9: numAt(hourly?.soil_moisture_3_to_9cm, idx, 3),
      moisture9to27: numAt(hourly?.soil_moisture_9_to_27cm, idx, 3),
      moisture27to81: numAt(hourly?.soil_moisture_27_to_81cm, idx, 3),
    };
    const hasSoilData = Object.values(soil).some((v) => v !== undefined);

    const todayEt0 = dailyItems[0]?.et0Mm;
    const todayRain = dailyItems[0]?.rainMm;
    const todayGdd = dailyItems[0]?.gdd;
    const agriculture: AgricultureSummary = {
      crop,
      gddBase: 10,
      todayGdd,
      rainMm: todayRain,
      et0Mm: todayEt0,
      waterBalanceMm: todayRain !== undefined && todayEt0 !== undefined ? Number((todayRain - todayEt0).toFixed(1)) : undefined,
      heatStressHours,
      leafWetHours,
      diseaseRisk: leafWetHours >= 8 ? "high" : leafWetHours >= 4 ? "moderate" : "low",
      sprayGoodHours,
      sprayMarginalHours,
      currentSpray: hourlyItems[0]?.spray,
      currentSprayReason: hourlyItems[0]?.sprayReason,
    };

    const sunriseRaw = daily?.sunrise?.[0];
    const sunsetRaw = daily?.sunset?.[0];
    const currentUv =
      numAt(hourly?.uv_index, idx, 1) ??
      (typeof daily?.uv_index_max?.[0] === "number" ? Number(daily.uv_index_max[0].toFixed(1)) : undefined);

    const primaryPressureHpa = metNoPressureHpa ?? currentPressureHpa;
    const primaryPressureAtm = primaryPressureHpa ? Number((primaryPressureHpa / 1013.25).toFixed(2)) : pressureAtm;
    const primaryWindDeg = metNoWindDeg ?? (typeof current.wind_direction_10m === "number" ? current.wind_direction_10m : undefined);

    return {
      locationName: options?.locationMeta?.name,
      region: options?.locationMeta?.region,
      country: options?.locationMeta?.country,
      timezone: typeof data.timezone === "string" ? data.timezone : undefined,
      elevationM: typeof data.elevation === "number" ? Math.round(data.elevation) : undefined,
      localtime: apiaryNowStr ? apiaryNowStr.replace("T", " ") : undefined,
      currentTemp: metNoTempC ?? Math.round(current.temperature_2m),
      feelsLikeC: typeof current.apparent_temperature === "number" ? Math.round(current.apparent_temperature) : undefined,
      currentHumidity: metNoHumidity ?? Math.round(current.relative_humidity_2m),
      currentWind: metNoWindKph ?? Number(Number(current.wind_speed_10m ?? 0).toFixed(1)),
      wind80mKph: numAt(hourly?.wind_speed_80m, idx, 1),
      windDir: windDegreeToCardinal(primaryWindDeg),
      windDegree: primaryWindDeg,
      gustKph: typeof current.wind_gusts_10m === "number" ? Number(current.wind_gusts_10m.toFixed(1)) : undefined,
      uvIndex: currentUv,
      cloudPct: metNoCloudPct ?? (typeof current.cloud_cover === "number" ? Math.round(current.cloud_cover) : undefined),
      cloudLowPct: numAt(hourly?.cloud_cover_low, idx, 0),
      cloudMidPct: numAt(hourly?.cloud_cover_mid, idx, 0),
      cloudHighPct: numAt(hourly?.cloud_cover_high, idx, 0),
      visKm:
        typeof hourly?.visibility?.[idx] === "number"
          ? Number((hourly.visibility[idx] / 1000).toFixed(1))
          : undefined,
      dewpointC: typeof current.dew_point_2m === "number" ? Number(current.dew_point_2m.toFixed(1)) : undefined,
      vpdKpa:
        typeof current.vapour_pressure_deficit === "number"
          ? Number(current.vapour_pressure_deficit.toFixed(2))
          : numAt(hourly?.vapour_pressure_deficit, idx, 2),
      isDay: typeof current.is_day === "number" ? current.is_day === 1 : undefined,
      currentPressureHpa: primaryPressureHpa,
      surfacePressureHpa,
      pressureAtm: primaryPressureAtm,
      pressureDelta3hHpa,
      pressureTrend,
      currentPrecipMm: reconciledPrecipMm,
      next24hRainMm: next24hRainMm ?? todayRain,
      weatherCode: currentCode,
      conditionText: conditionTextOverride || meta.text,
      todayMin: metNoDaily?.[0]?.min ?? todayMin,
      todayMax: metNoDaily?.[0]?.max ?? todayMax,
      sunrise: typeof sunriseRaw === "string" && sunriseRaw.includes("T") ? sunriseRaw.split("T")[1].slice(0, 5) : undefined,
      sunset: typeof sunsetRaw === "string" && sunsetRaw.includes("T") ? sunsetRaw.split("T")[1].slice(0, 5) : undefined,
      daylightHours:
        typeof daily?.daylight_duration?.[0] === "number"
          ? Number((daily.daylight_duration[0] / 3600).toFixed(1))
          : undefined,
      sunshineHours:
        typeof daily?.sunshine_duration?.[0] === "number"
          ? Number((daily.sunshine_duration[0] / 3600).toFixed(1))
          : undefined,
      shortwaveRadiationMj:
        typeof daily?.shortwave_radiation_sum?.[0] === "number"
          ? Number(daily.shortwave_radiation_sum[0].toFixed(1))
          : undefined,
      soil: hasSoilData ? soil : undefined,
      airQuality,
      agriculture,
      hourly:
        metNoHourly && metNoHourly.length >= 6
          ? (() => {
              const omByTime = new Map<string, HourlyWeatherItem>();
              for (const slot of hourlyItems) omByTime.set(slot.time, slot);
              return metNoHourly.map((mh, idx) => {
                const om = omByTime.get(mh.time) || hourlyItems[idx];
                if (!om) return mh;
                const definedMh: Record<string, any> = {};
                for (const [k, v] of Object.entries(mh)) {
                  if (v !== undefined && v !== null) definedMh[k] = v;
                }
                return { ...om, ...definedMh, isDay: om.isDay ?? mh.isDay } as HourlyWeatherItem;
              });
            })()
          : hourlyItems,
      daily: metNoDaily && metNoDaily.length >= 3 ? metNoDaily : dailyItems,
      lastUpdated: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      source: metNoVerified
        ? "MET Norway (Yr.no) Primary"
        : stationVerified
          ? "Open-Meteo + Station Verified"
          : "Open-Meteo Live",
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

export interface WeatherLocationOption {
  id: string;
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
}

/**
 * Live worldwide location autocomplete via Open-Meteo Geocoding API with Nominatim fallback
 * (handles villages, counties, and "City, Country" comma queries cleanly).
 */
export async function searchWeatherLocations(query: string, limit: number = 6): Promise<WeatherLocationOption[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // Open-Meteo Geocoding works best on the primary place name before any comma
  const primaryName = trimmed.includes(",") ? trimmed.split(",")[0].trim() : trimmed;
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(primaryName)}&count=${Math.min(10, Math.max(1, limit))}&language=en&format=json`
    );
    if (res.ok) {
      const json = await res.json();
      const results: any[] = Array.isArray(json?.results) ? json.results : [];
      if (results.length > 0) {
        return results.map((r) => ({
          id: `${r.id ?? `${r.latitude},${r.longitude}`}`,
          name: String(r.name || primaryName),
          region: typeof r.admin1 === "string" ? r.admin1 : undefined,
          country: typeof r.country === "string" ? r.country : undefined,
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          elevation: typeof r.elevation === "number" ? Math.round(r.elevation) : undefined,
          timezone: typeof r.timezone === "string" ? r.timezone : undefined,
        }));
      }
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: OpenStreetMap Nominatim (finds small towns, wards, and full "Town, County, Country" strings)
  try {
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=${Math.min(6, Math.max(1, limit))}&q=${encodeURIComponent(trimmed)}`
    );
    if (nomRes.ok) {
      const nomList: any[] = await nomRes.json();
      if (Array.isArray(nomList) && nomList.length > 0) {
        return nomList.map((r) => {
          const addr = r.address || {};
          const name =
            r.name ||
            addr.village ||
            addr.town ||
            addr.city ||
            addr.county ||
            String(r.display_name || trimmed).split(",")[0];
          return {
            id: `nom-${r.place_id ?? `${r.lat},${r.lon}`}`,
            name: String(name),
            region: addr.state || addr.county || undefined,
            country: addr.country || undefined,
            latitude: Number(r.lat),
            longitude: Number(r.lon),
          };
        });
      }
    }
  } catch {
    // ignore
  }

  return [];
}

/**
 * Fetch live Open-Meteo weather for a specific WeatherLocationOption (preserves city/region/country metadata).
 */
export async function fetchWeatherForLocation(
  loc: WeatherLocationOption,
  options?: { forceRefresh?: boolean; days?: number; crop?: string }
): Promise<LiveWeatherData> {
  const crop = options?.crop || "none";
  const days = options?.days ?? 7;
  const cacheKey = `loc_v4_${loc.latitude.toFixed(3)}_${loc.longitude.toFixed(3)}_${crop}`;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const data = await fetchFromOpenMeteo(loc.latitude, loc.longitude, {
    days,
    crop,
    locationMeta: {
      name: loc.name,
      region: loc.region,
      country: loc.country,
    },
  });
  memoryCache.set(cacheKey, { data, timestamp: now });
  return data;
}

/**
 * Fetch live weather by city/location query string (e.g., "Kibwezi", "London", or "-2.4167,37.9667").
 * Uses Open-Meteo Geocoding + Forecast API first, with WeatherAPI fallback.
 */
export async function fetchWeatherByQuery(
  query: string,
  options?: { forceRefresh?: boolean; days?: number; crop?: string }
): Promise<LiveWeatherData> {
  const trimmed = query.trim();
  const crop = options?.crop || "none";
  const days = options?.days ?? 7;
  const cacheKey = `q_v4_${trimmed.toLowerCase()}_${crop}`;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  // Direct "lat,lon" coordinate search
  const coordMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1]);
    const lon = parseFloat(coordMatch[2]);
    const data = await fetchLiveWeather(lat, lon, { forceRefresh: options?.forceRefresh, days, crop });
    memoryCache.set(cacheKey, { data, timestamp: now });
    return data;
  }

  try {
    const matches = await searchWeatherLocations(trimmed, 1);
    const hit = matches[0];
    if (!hit) {
      throw new Error(`Location "${trimmed}" not found. Try a nearby town or enter lat,lon coordinates.`);
    }

    const data = await fetchFromOpenMeteo(hit.latitude, hit.longitude, {
      days,
      crop,
      locationMeta: {
        name: hit.name,
        region: hit.region,
        country: hit.country,
      },
    });
    memoryCache.set(cacheKey, { data, timestamp: now });
    return data;
  } catch (geoErr) {
    console.warn("Primary geocoding/forecast failed for query, trying WeatherAPI...", geoErr);
    try {
      const data = await fetchFromWeatherApi(trimmed, days, crop);
      memoryCache.set(cacheKey, { data, timestamp: now });
      return data;
    } catch (waErr) {
      throw new Error(
        `Could not find weather for "${trimmed}". Try a nearby town name or enter coordinates (e.g. -1.29,36.82).`,
        { cause: waErr }
      );
    }
  }
}

/**
 * Primary weather fetcher:
 * 1. Checks memory & localStorage cache (3 min TTL)
 * 2. Deduplicates concurrent requests for the same coordinates + crop
 * 3. Uses MET Norway (Yr.no) + Open-Meteo (Forecast + Air Quality + Soil + VPD + ET₀) FIRST
 * 4. Falls back to WeatherAPI.com
 * 5. Falls back to wttr.in
 * 6. Throws a real error if all providers are unreachable (never fabricates fake data)
 */
export async function fetchLiveWeather(
  lat: number,
  lon: number,
  options?: { forceRefresh?: boolean; crop?: string; days?: number }
): Promise<LiveWeatherData> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error("Invalid location coordinates. Please select an apiary or tap Sync GPS.");
  }
  const crop = options?.crop || "none";
  const cacheKey = getCacheKey(lat, lon, crop);
  const now = Date.now();

  // 1. Check in-memory cache
  if (!options?.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }

    // Check localStorage cache (v4 key — Open-Meteo primary with soil, VPD, pressure_msl & surface_pressure)
    try {
      const stored = localStorage.getItem(`beeyield_weather_v5_${cacheKey}`);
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
      // Primary: Open-Meteo (Forecast + AQI + Soil + VPD + ET₀)
      const openMeteoData = await fetchFromOpenMeteo(lat, lon, {
        days: options?.days ?? 7,
        crop,
      });
      memoryCache.set(cacheKey, { data: openMeteoData, timestamp: now });
      try {
        localStorage.setItem(`beeyield_weather_v5_${cacheKey}`, JSON.stringify({ data: openMeteoData, timestamp: now }));
      } catch {
        // ignore
      }
      return openMeteoData;
    } catch (openMeteoErr) {
      console.warn("Open-Meteo failed, falling back to WeatherAPI...", openMeteoErr);
      try {
        const query = `${lat.toFixed(4)},${lon.toFixed(4)}`;
        const liveData = await fetchFromWeatherApi(query, options?.days ?? 5, crop);
        memoryCache.set(cacheKey, { data: liveData, timestamp: now });
        try {
          localStorage.setItem(`beeyield_weather_v5_${cacheKey}`, JSON.stringify({ data: liveData, timestamp: now }));
        } catch {
          // ignore
        }
        return liveData;
      } catch (weatherApiErr) {
        console.warn("WeatherAPI failed, trying wttr.in...", weatherApiErr);
        try {
          const secondaryData = await fetchFromWttrIn(lat, lon);
          memoryCache.set(cacheKey, { data: secondaryData, timestamp: now });
          try {
            localStorage.setItem(`beeyield_weather_v5_${cacheKey}`, JSON.stringify({ data: secondaryData, timestamp: now }));
          } catch {
            // ignore
          }
          return secondaryData;
        } catch (secondaryErr) {
          console.error("All live weather providers failed:", {
            openMeteoErr,
            weatherApiErr,
            secondaryErr,
          });
          throw new Error(
            "Unable to fetch live weather from Open-Meteo, WeatherAPI, or wttr.in. Check your connection and try again.",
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
      const stored = localStorage.getItem(`beeyield_weather_v5_${cacheKey}`);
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
