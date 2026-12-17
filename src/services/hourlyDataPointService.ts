/**
 * Per-User Hourly Weather + Soil + Satellite Data Points Service (PRD-08 & PRD-09).
 *
 * Responsibilities:
 * 1. Fetch exact-GPS surrounding crop & forage mapping (/api/v1/satellite/hive-forage).
 * 2. Build 24-hour per-hive data points combining every live weather, soil, AQI, and
 *    satellite/forage variable — strictly ZERO fabricated IoT sensor data.
 * 3. Persist per-user daily reports & hourly snapshots to Supabase (with local fallback).
 * 4. Automatically feed every per-user hourly data point into the CEBA AI training pipeline.
 * 5. Push plain-language daily report & weather/forage alerts to the user's Notification Center.
 */

import { supabase } from "@/integrations/supabase/client";
import { type LiveWeatherData } from "@/services/weatherService";
import { CEBA_NOTIS_EVENT, type CebaNotification } from "@/services/cebaDailyBriefingService";
import { computeRealisticFlightEnvelope } from "@/lib/flightAnomalyEngine";

export interface ForageMapFeature {
  id: string;
  name: string;
  category: "crop" | "forage_meadow" | "woodland" | "water";
  label: string;
  latitude: number;
  longitude: number;
  distance_m: number;
  bearing_deg: number;
  ring: "core_250m" | "forage_1500m";
}

export interface SpatialHeatmapCell {
  cell: string; // "NW" | "N" | "NE" | "W" | "Hive" | "E" | "SW" | "S" | "SE"
  latitude: number;
  longitude: number;
  elevation_m: number | null;
  temp_c: number | null;
  humidity_pct: number | null;
  vpd_kpa: number | null;
  wind_kph: number | null;
  soil_moisture_pct: number | null;
  soil_temp_6cm_c: number | null;
}

export interface HiveSatelliteForagePayload {
  latitude: number;
  longitude: number;
  rings_m: number[];
  fetched_at: string;
  satellite_provider: string;
  satellite_status: "valid" | "ready" | "cloud_masked" | "awaiting_pass" | "awaiting_cdse_credentials";
  satellite_scene_date: string | null;
  scene_age_days?: number | null;
  ndvi_core_250m: number | null;
  ndvi_forage_1500m: number | null;
  ndvi_delta_14d?: number | null;
  evi_forage_1500m?: number | null;
  ndmi_canopy_moisture: number | null;
  ndwi_surface_water?: number | null;
  yellowness_bloom_index?: number | null;
  forage_map_provider: string;
  osm_status: string;
  cropland_share_pct: number | null;
  woodland_forage_pct: number | null;
  feature_counts: {
    crop: number;
    forage_meadow: number;
    woodland: number;
    water: number;
  };
  features: ForageMapFeature[];
  spatial_heatmap?: SpatialHeatmapCell[];
  sensors_connected: false;
}

export interface HourlyHiveDataPoint {
  user_id: string;
  apiary_id: string;
  hive_id: string;
  hive_name: string;
  observed_hour: string; // ISO or local "HH:MM"
  hour_label: string; // "08:00"
  report_date: string; // "YYYY-MM-DD"
  latitude: number;
  longitude: number;
  coordinate_source: "hive_gps" | "apiary_gps" | "live_gps";
  weather_source: string;
  temp_c: number;
  feels_like_c: number | null;
  dewpoint_c: number | null;
  humidity_pct: number | null;
  vpd_kpa: number | null;
  wind_10m_kph: number | null;
  wind_80m_kph: number | null;
  wind_gust_kph: number | null;
  wind_dir: string | null;
  pressure_msl_hpa: number | null;
  surface_pressure_hpa: number | null;
  cloud_pct: number | null;
  cloud_low_pct: number | null;
  cloud_mid_pct: number | null;
  cloud_high_pct: number | null;
  visibility_km: number | null;
  precip_mm: number | null;
  rain_mm: number | null;
  showers_mm: number | null;
  rain_prob_pct: number | null;
  et0_mm: number | null;
  uv_index: number | null;
  shortwave_radiation_wm2: number | null;
  is_day: boolean;
  condition_text: string;
  soil_temp_0cm_c: number | null;
  soil_temp_6cm_c: number | null;
  soil_temp_18cm_c: number | null;
  soil_temp_54cm_c: number | null;
  soil_moisture_0_to_1: number | null;
  soil_moisture_1_to_3: number | null;
  soil_moisture_3_to_9: number | null;
  soil_moisture_9_to_27: number | null;
  soil_moisture_27_to_81: number | null;
  us_aqi: number | null;
  pm2_5: number | null;
  pm10: number | null;
  o3: number | null;
  no2: number | null;
  co: number | null;
  so2: number | null;
  satellite_status: string;
  satellite_scene_date: string | null;
  ndvi_core_250m: number | null;
  ndvi_forage_1500m: number | null;
  ndvi_delta_14d: number | null;
  evi_forage_1500m: number | null;
  ndmi_canopy_moisture: number | null;
  ndwi_surface_water: number | null;
  cropland_share_pct: number | null;
  woodland_forage_pct: number | null;
  mapped_forage_features: number;
  flight_efficiency_pct: number;
  effective_forage_radius_m: number;
  flight_verdict: "optimal" | "moderate" | "restricted" | "night";
  plain_advice: string;
  sensors_connected: false;
}

export interface StoredUserDailyReport {
  id: string;
  user_id: string;
  user_email?: string;
  apiary_id: string;
  apiary_name: string;
  report_date: string;
  latitude: number;
  longitude: number;
  hives_tracked: number;
  hourly_points_count: number;
  min_temp_c: number;
  max_temp_c: number;
  optimal_flight_hours: number;
  rain_mm: number;
  max_wind_kph: number | null;
  gdd: number | null;
  et0_mm: number | null;
  water_balance_mm: number | null;
  avg_vpd_kpa: number | null;
  soil_moisture_pct: number | null;
  satellite_status: string;
  ndvi_forage_1500m: number | null;
  forage_dearth_risk: "low" | "moderate" | "high";
  summary_text: string;
  ceba_training_synced: boolean;
  updated_at: string;
}

export interface AdminUserDailySummaryRow {
  user_id: string;
  user_email: string;
  apiary_name: string;
  hives_tracked: number;
  hourly_datapoints_total: number;
  ceba_training_queued: number;
  last_synced_at: string;
  latest_location: string | null;
}

const DAILY_REPORTS_KEY_PREFIX = "beeyield_user_daily_reports_v1_";
const CEBA_TRAIN_COUNT_KEY_PREFIX = "beeyield_ceba_trained_count_v1_";
const ADMIN_LOCAL_LEDGER_KEY = "beeyield_admin_daily_datapoints_ledger_v1";

function localDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function fetchHiveSatelliteForage(
  lat: number,
  lon: number
): Promise<HiveSatelliteForagePayload> {
  const latR = Number(lat.toFixed(5));
  const lonR = Number(lon.toFixed(5));
  try {
    const res = await fetch(`/api/v1/satellite/hive-forage?lat=${latR}&lon=${lonR}`);
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json.latitude === "number") {
        return json as HiveSatelliteForagePayload;
      }
    }
  } catch {
    // Fall back to direct Overpass client lookup below
  }

  // Client fallback: fetch live 3x3 Open-Meteo spatial microclimate grid directly if backend proxy is unavailable
  let spatialHeatmap: SpatialHeatmapCell[] = [];
  try {
    const step = 0.012;
    const gridDefs: Array<[string, number, number]> = [
      ["NW", 1, -1], ["N", 1, 0], ["NE", 1, 1],
      ["W", 0, -1], ["Hive", 0, 0], ["E", 0, 1],
      ["SW", -1, -1], ["S", -1, 0], ["SE", -1, 1],
    ];
    const lats = gridDefs.map(([, dLat]) => (latR + dLat * step).toFixed(5)).join(",");
    const lons = gridDefs.map(([, , dLon]) => (lonR + dLon * step).toFixed(5)).join(",");
    const omRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        "&current=temperature_2m,relative_humidity_2m,vapour_pressure_deficit,wind_speed_10m" +
        "&hourly=soil_moisture_3_to_9cm,soil_temperature_6cm&forecast_days=1&timezone=auto"
    );
    if (omRes.ok) {
      const raw = await omRes.json();
      const nodes = Array.isArray(raw) ? raw : [raw];
      spatialHeatmap = gridDefs.map(([cell, dLat, dLon], idx) => {
        const node = nodes[idx] || {};
        const cur = node.current || {};
        const moist = node.hourly?.soil_moisture_3_to_9cm?.[0];
        const stemp = node.hourly?.soil_temperature_6cm?.[0];
        return {
          cell,
          latitude: Number((latR + dLat * step).toFixed(5)),
          longitude: Number((lonR + dLon * step).toFixed(5)),
          elevation_m: typeof node.elevation === "number" ? Math.round(node.elevation) : null,
          temp_c: typeof cur.temperature_2m === "number" ? Number(cur.temperature_2m.toFixed(1)) : null,
          humidity_pct: typeof cur.relative_humidity_2m === "number" ? Math.round(cur.relative_humidity_2m) : null,
          vpd_kpa: typeof cur.vapour_pressure_deficit === "number" ? Number(cur.vapour_pressure_deficit.toFixed(2)) : null,
          wind_kph: typeof cur.wind_speed_10m === "number" ? Number(cur.wind_speed_10m.toFixed(1)) : null,
          soil_moisture_pct: typeof moist === "number" ? Number((moist * 100).toFixed(1)) : null,
          soil_temp_6cm_c: typeof stemp === "number" ? Number(stemp.toFixed(1)) : null,
        };
      });
    }
  } catch {
    // ignore spatial fallback errors
  }

  return {
    latitude: latR,
    longitude: lonR,
    rings_m: [250, 1500, 3000],
    fetched_at: new Date().toISOString(),
    satellite_provider: "Copernicus Sentinel-2 L2A (CDSE)",
    satellite_status: "awaiting_cdse_credentials",
    satellite_scene_date: null,
    scene_age_days: null,
    ndvi_core_250m: null,
    ndvi_forage_1500m: null,
    ndvi_delta_14d: null,
    evi_forage_1500m: null,
    ndmi_canopy_moisture: null,
    ndwi_surface_water: null,
    yellowness_bloom_index: null,
    forage_map_provider: "OpenStreetMap Overpass Land-Use (Exact GPS)",
    osm_status: "offline_or_pending",
    cropland_share_pct: null,
    woodland_forage_pct: null,
    feature_counts: { crop: 0, forage_meadow: 0, woodland: 0, water: 0 },
    features: [],
    spatial_heatmap: spatialHeatmap,
    sensors_connected: false,
  };
}

function evaluateHourlyFlight(params: {
  hourLabel: string;
  tempC: number;
  humidityPct: number | null;
  vpdKpa: number | null;
  windKph: number;
  gustKph: number | null;
  precipMm: number;
  cloudPct: number | null;
  pressureDelta3hHpa: number | null;
  isDay: boolean;
  forage?: HiveSatelliteForagePayload | null;
}): {
  verdict: "optimal" | "moderate" | "restricted" | "night";
  efficiencyPct: number;
  effectiveRadiusM: number;
  advice: string;
} {
  const parsedHour = parseInt(params.hourLabel.slice(0, 2), 10);
  const localHour = Number.isFinite(parsedHour) ? parsedHour : 12;

  const env = computeRealisticFlightEnvelope({
    nominalRadiusM: 1500,
    maxNominalRadiusM: 3000,
    weather: {
      temperatureC: params.tempC,
      relativeHumidityPct: params.humidityPct,
      vpdKpa: params.vpdKpa,
      windKmh: params.windKph,
      windGustsKmh: params.gustKph,
      precipMm: params.precipMm,
      cloudPct: params.cloudPct,
      pressureDelta3hHpa: params.pressureDelta3hHpa,
      localHour,
    },
  });

  // Modulate slightly by real satellite canopy moisture / NDVI when live Sentinel-2 pass is present
  let forageMult = 1.0;
  if (params.forage?.satellite_status === "valid" && params.forage.ndvi_forage_1500m !== null) {
    if (params.forage.ndvi_forage_1500m < 0.2) forageMult = 0.85;
    else if (params.forage.ndvi_forage_1500m >= 0.55) forageMult = 1.05;
  }

  const efficiencyPct = !params.isDay
    ? 0
    : Math.max(0, Math.min(100, Math.round(env.flightEfficiencyPct * forageMult)));
  const effectiveRadiusM = !params.isDay ? 0 : Math.round(env.effectiveRadiusM);

  if (!params.isDay) {
    return {
      verdict: "night",
      efficiencyPct: 0,
      effectiveRadiusM: 0,
      advice: "Nighttime — bees rest inside the hive.",
    };
  }
  if (efficiencyPct < 35) {
    const reason = env.anomalies[0]?.title || "Rain, strong wind, or temperature stress";
    return {
      verdict: "restricted",
      efficiencyPct,
      effectiveRadiusM,
      advice: `${reason} — bees stay inside (${efficiencyPct}% flight efficiency).`,
    };
  }
  if (efficiencyPct < 70) {
    const reason = env.anomalies[0]?.title || "Moderate wind, cloud, or heat";
    return {
      verdict: "moderate",
      efficiencyPct,
      effectiveRadiusM,
      advice: `${reason} — shorter foraging trips up to ${effectiveRadiusM} m (${efficiencyPct}% efficiency).`,
    };
  }
  return {
    verdict: "optimal",
    efficiencyPct,
    effectiveRadiusM,
    advice: `Strong bee foraging up to ${effectiveRadiusM} m (${efficiencyPct}% flight efficiency).`,
  };
}

export function buildUserHourlyHiveDataPoints(params: {
  userId: string;
  apiaryId: string;
  hives: Array<{
    id: string;
    name?: string | null;
    hive_code?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }>;
  latitude: number;
  longitude: number;
  coordinateSource?: "hive_gps" | "apiary_gps" | "live_gps";
  weather: LiveWeatherData;
  forage?: HiveSatelliteForagePayload | null;
}): HourlyHiveDataPoint[] {
  const {
    userId,
    apiaryId,
    latitude,
    longitude,
    coordinateSource = "apiary_gps",
    weather,
    forage,
  } = params;

  // Zero fake hives: only generate per-hive hourly data points for real registered hives in the apiary
  if (!Array.isArray(params.hives) || params.hives.length === 0) {
    return [];
  }

  const reportDate = weather.daily?.[0]?.date || localDateKey();
  const hourly = (weather.hourly || []).slice(0, 24);
  const points: HourlyHiveDataPoint[] = [];

  for (const hive of params.hives) {
    const hiveName = hive.name || hive.hive_code || "Hive";
    const hasOwnGps =
      typeof hive.latitude === "number" &&
      typeof hive.longitude === "number" &&
      Number.isFinite(hive.latitude) &&
      Number.isFinite(hive.longitude);
    const hiveLat = hasOwnGps ? hive.latitude! : latitude;
    const hiveLon = hasOwnGps ? hive.longitude! : longitude;
    const hiveCoordSource: "hive_gps" | "apiary_gps" | "live_gps" = hasOwnGps ? "hive_gps" : coordinateSource;
    for (let i = 0; i < hourly.length; i++) {
      const slot = hourly[i];
      const wind = slot.windKph ?? weather.currentWind ?? 0;
      const gust = slot.windGustKph ?? (i === 0 ? (weather.gustKph ?? null) : null);
      const precip = slot.precipMm ?? 0;
      const isDay = slot.isDay ?? true;
      const hum = slot.humidity ?? (i === 0 ? weather.currentHumidity : null);
      const cloud = slot.cloudPct ?? (i === 0 ? (weather.cloudPct ?? null) : null);
      const vpd = slot.vpdKpa ?? weather.vpdKpa ?? null;
      const { verdict, efficiencyPct, effectiveRadiusM, advice } = evaluateHourlyFlight({
        hourLabel: slot.time.slice(0, 5),
        tempC: slot.temp,
        humidityPct: hum,
        vpdKpa: vpd,
        windKph: wind,
        gustKph: gust,
        precipMm: precip,
        cloudPct: cloud,
        pressureDelta3hHpa: weather.pressureDelta3hHpa ?? null,
        isDay,
        forage,
      });

      const observedIso = `${reportDate}T${slot.time.slice(0, 5)}:00Z`;
      points.push({
        user_id: userId,
        apiary_id: apiaryId,
        hive_id: hive.id,
        hive_name: hiveName,
        observed_hour: observedIso,
        hour_label: slot.time.slice(0, 5),
        report_date: reportDate,
        latitude: Number(hiveLat.toFixed(5)),
        longitude: Number(hiveLon.toFixed(5)),
        coordinate_source: hiveCoordSource,
        weather_source: weather.source,
        temp_c: slot.temp,
        feels_like_c: slot.feelsLikeC ?? (i === 0 ? (weather.feelsLikeC ?? slot.temp) : null),
        dewpoint_c: slot.dewpointC ?? (i === 0 ? (weather.dewpointC ?? null) : null),
        humidity_pct: slot.humidity ?? (i === 0 ? weather.currentHumidity : null),
        vpd_kpa: vpd,
        wind_10m_kph: wind,
        wind_80m_kph: slot.wind80mKph ?? (i === 0 ? (weather.wind80mKph ?? null) : null),
        wind_gust_kph: slot.windGustKph ?? (i === 0 ? (weather.gustKph ?? null) : null),
        wind_dir: slot.windDir ?? weather.windDir ?? null,
        pressure_msl_hpa: slot.pressureMslHpa ?? weather.currentPressureHpa ?? null,
        surface_pressure_hpa: slot.surfacePressureHpa ?? weather.surfacePressureHpa ?? null,
        cloud_pct: slot.cloudPct ?? (i === 0 ? (weather.cloudPct ?? null) : null),
        cloud_low_pct: slot.cloudLowPct ?? (i === 0 ? (weather.cloudLowPct ?? null) : null),
        cloud_mid_pct: slot.cloudMidPct ?? (i === 0 ? (weather.cloudMidPct ?? null) : null),
        cloud_high_pct: slot.cloudHighPct ?? (i === 0 ? (weather.cloudHighPct ?? null) : null),
        visibility_km: slot.visKm ?? (i === 0 ? (weather.visKm ?? null) : null),
        precip_mm: precip,
        rain_mm: slot.rainMm ?? null,
        showers_mm: slot.showersMm ?? null,
        rain_prob_pct: slot.chanceOfRain ?? null,
        et0_mm: slot.et0Mm ?? null,
        uv_index: slot.uvIndex ?? (i === 0 ? (weather.uvIndex ?? null) : null),
        shortwave_radiation_wm2: slot.shortwaveRadiationWm2 ?? null,
        is_day: isDay,
        condition_text: slot.conditionText || weather.conditionText,
        soil_temp_0cm_c: slot.soilTemp0cmC ?? weather.soil?.temp0cmC ?? null,
        soil_temp_6cm_c: slot.soilTemp6cmC ?? weather.soil?.temp6cmC ?? null,
        soil_temp_18cm_c: slot.soilTemp18cmC ?? weather.soil?.temp18cmC ?? null,
        soil_temp_54cm_c: slot.soilTemp54cmC ?? weather.soil?.temp54cmC ?? null,
        soil_moisture_0_to_1: slot.soilMoisture0to1 ?? weather.soil?.moisture0to1 ?? null,
        soil_moisture_1_to_3: slot.soilMoisture1to3 ?? weather.soil?.moisture1to3 ?? null,
        soil_moisture_3_to_9: slot.soilMoisture3to9 ?? weather.soil?.moisture3to9 ?? null,
        soil_moisture_9_to_27: slot.soilMoisture9to27 ?? weather.soil?.moisture9to27 ?? null,
        soil_moisture_27_to_81: slot.soilMoisture27to81 ?? weather.soil?.moisture27to81 ?? null,
        us_aqi: weather.airQuality?.aqiValue ?? null,
        pm2_5: weather.airQuality?.pm2_5 ?? null,
        pm10: weather.airQuality?.pm10 ?? null,
        o3: weather.airQuality?.o3 ?? null,
        no2: weather.airQuality?.no2 ?? null,
        co: weather.airQuality?.co ?? null,
        so2: weather.airQuality?.so2 ?? null,
        satellite_status: forage?.satellite_status || "awaiting_cdse_credentials",
        satellite_scene_date: forage?.satellite_scene_date ?? null,
        ndvi_core_250m: forage?.ndvi_core_250m ?? null,
        ndvi_forage_1500m: forage?.ndvi_forage_1500m ?? null,
        ndvi_delta_14d: forage?.ndvi_delta_14d ?? null,
        evi_forage_1500m: forage?.evi_forage_1500m ?? null,
        ndmi_canopy_moisture: forage?.ndmi_canopy_moisture ?? null,
        ndwi_surface_water: forage?.ndwi_surface_water ?? null,
        cropland_share_pct: forage?.cropland_share_pct ?? null,
        woodland_forage_pct: forage?.woodland_forage_pct ?? null,
        mapped_forage_features: forage?.features?.length ?? 0,
        flight_efficiency_pct: efficiencyPct,
        effective_forage_radius_m: effectiveRadiusM,
        flight_verdict: verdict,
        plain_advice: advice,
        sensors_connected: false,
      });
    }
  }

  return points;
}

export function getStoredUserDailyReports(userId?: string | null): StoredUserDailyReport[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`${DAILY_REPORTS_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getCebaTrainedPointCount(userId?: string | null): number {
  if (!userId || typeof window === "undefined") return 0;
  try {
    return Number(localStorage.getItem(`${CEBA_TRAIN_COUNT_KEY_PREFIX}${userId}`) || "0") || 0;
  } catch {
    return 0;
  }
}

function pushDailyReportNotification(userId: string, report: StoredUserDailyReport) {
  if (typeof window === "undefined") return;
  try {
    const storageKey = `beeyield_ceba_notis_${userId}`;
    const existingRaw = localStorage.getItem(storageKey);
    const existing: CebaNotification[] = existingRaw ? JSON.parse(existingRaw) : [];
    const notiId = `daily-dp-${report.apiary_id}-${report.report_date}`;
    if (existing.some((n) => n.id === notiId)) return;

    const severity: "info" | "warning" | "critical" =
      report.rain_mm >= 8 || (report.max_wind_kph ?? 0) >= 28 || report.optimal_flight_hours < 3
        ? "warning"
        : "info";

    const flightStatus: "Optimal" | "Moderate" | "Restricted" =
      report.optimal_flight_hours >= 7
        ? "Optimal"
        : report.optimal_flight_hours >= 4
          ? "Moderate"
          : "Restricted";

    const notification: CebaNotification = {
      id: notiId,
      userId,
      title: `Daily Data Report · ${report.apiary_name} (${report.report_date})`,
      summary: report.summary_text,
      markdownReport: [
        `### Daily Weather & Forage Report — ${report.apiary_name}`,
        `- **Exact GPS:** ${report.latitude.toFixed(4)}°, ${report.longitude.toFixed(4)}°`,
        `- **Tracked:** ${report.hives_tracked} hive(s) · ${report.hourly_points_count} hourly data points synced to CEBA AI`,
        `- **Temperature:** ${report.min_temp_c}°C – ${report.max_temp_c}°C (${report.gdd ?? "--"} GDD)`,
        `- **Bee Flight Window:** ${report.optimal_flight_hours} hours (${flightStatus})`,
        `- **Rain & Wind:** ${report.rain_mm} mm rain · max wind ${report.max_wind_kph ?? "--"} km/h`,
        `- **Soil & Water:** Soil moisture ${report.soil_moisture_pct ?? "--"}% · ET₀ ${report.et0_mm ?? "--"} mm`,
        `- **In-Hive IoT Sensors:** Not connected (weather & landscape only)`,
      ].join("\n"),
      severity,
      category: "daily-briefing",
      apiaryName: report.apiary_name,
      apiaryCount: 1,
      hiveCount: report.hives_tracked,
      weather: {
        tempC: Math.round((report.min_temp_c + report.max_temp_c) / 2),
        minC: report.min_temp_c,
        maxC: report.max_temp_c,
        windKmh: report.max_wind_kph,
        maxWindKmh: report.max_wind_kph,
        humidityPct: null,
        rainMm: report.rain_mm,
        flightStatus,
      },
      created_at: new Date().toISOString(),
      dateKey: report.report_date,
      read: false,
      relatedTools: [
        { tab: "weather", label: "Open Live Weather & Hourly Hub" },
        { tab: "pollination-planning", label: "Open Pollination Planning" },
      ],
    };

    const next = [notification, ...existing].slice(0, 30);
    localStorage.setItem(storageKey, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(CEBA_NOTIS_EVENT));
  } catch {
    // ignore notification storage errors
  }
}

function updateLocalAdminLedger(row: AdminUserDailySummaryRow) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(ADMIN_LOCAL_LEDGER_KEY);
    const list: AdminUserDailySummaryRow[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((r) => r.user_id !== row.user_id);
    localStorage.setItem(ADMIN_LOCAL_LEDGER_KEY, JSON.stringify([row, ...filtered].slice(0, 100)));
  } catch {
    // ignore
  }
}

export async function syncUserHourlyDataPointsAndTrainCeba(params: {
  userId: string;
  userEmail?: string;
  apiaryId: string;
  apiaryName: string;
  latitude: number;
  longitude: number;
  hives: Array<{ id: string; name?: string | null; hive_code?: string | null }>;
  weather: LiveWeatherData;
  forage?: HiveSatelliteForagePayload | null;
}): Promise<{ report: StoredUserDailyReport; hourlyPoints: HourlyHiveDataPoint[]; cebaQueued: number }> {
  const hourlyPoints = buildUserHourlyHiveDataPoints({
    userId: params.userId,
    apiaryId: params.apiaryId,
    hives: params.hives,
    latitude: params.latitude,
    longitude: params.longitude,
    weather: params.weather,
    forage: params.forage,
  });

  const today = params.weather.daily?.[0];
  const reportDate = today?.date || localDateKey();
  const firstHivePoints = hourlyPoints.slice(0, Math.min(24, hourlyPoints.length));
  const optimalFlightHours = firstHivePoints.filter((p) => p.flight_verdict === "optimal").length;
  const soilMoisturePct =
    params.weather.soil?.moisture3to9 !== undefined
      ? Math.round(params.weather.soil.moisture3to9 * 100)
      : params.weather.soil?.moisture0to1 !== undefined
        ? Math.round(params.weather.soil.moisture0to1 * 100)
        : null;

  const waterBal = today?.waterBalanceMm ?? null;
  const forageDearthRisk: "low" | "moderate" | "high" =
    waterBal !== null && waterBal < -6 && (soilMoisturePct ?? 50) < 15
      ? "high"
      : waterBal !== null && waterBal < -3
        ? "moderate"
        : "low";

  const summaryText =
    params.hives.length > 0
      ? `${optimalFlightHours} good bee flight hours today (${params.weather.todayMin}°–${params.weather.todayMax}°C, ` +
        `${today?.rainMm ?? 0} mm rain, max wind ${today?.maxWindKph ?? params.weather.currentWind} km/h). ` +
        `${hourlyPoints.length} per-hive hourly data points recorded across ${params.hives.length} hive(s) and queued to train CEBA AI.`
      : `Live apiary weather synced (${params.weather.todayMin}°–${params.weather.todayMax}°C), awaiting registered hives in ${params.apiaryName} to record per-hive hourly points.`;

  const report: StoredUserDailyReport = {
    id: `${params.userId}-${params.apiaryId}-${reportDate}`,
    user_id: params.userId,
    user_email: params.userEmail,
    apiary_id: params.apiaryId,
    apiary_name: params.apiaryName,
    report_date: reportDate,
    latitude: Number(params.latitude.toFixed(5)),
    longitude: Number(params.longitude.toFixed(5)),
    hives_tracked: params.hives.length,
    hourly_points_count: hourlyPoints.length,
    min_temp_c: params.weather.todayMin,
    max_temp_c: params.weather.todayMax,
    optimal_flight_hours: optimalFlightHours,
    rain_mm: today?.rainMm ?? 0,
    max_wind_kph: today?.maxWindKph ?? params.weather.currentWind ?? null,
    gdd: today?.gdd ?? null,
    et0_mm: today?.et0Mm ?? null,
    water_balance_mm: waterBal,
    avg_vpd_kpa: params.weather.vpdKpa ?? null,
    soil_moisture_pct: soilMoisturePct,
    satellite_status: params.forage?.satellite_status || "awaiting_cdse_credentials",
    ndvi_forage_1500m: params.forage?.ndvi_forage_1500m ?? null,
    forage_dearth_risk: forageDearthRisk,
    summary_text: summaryText,
    ceba_training_synced: false,
    updated_at: new Date().toISOString(),
  };

  // 1. Automatically send hourly data points to CEBA AI training ingest endpoint
  let cebaQueued = hourlyPoints.length;
  try {
    const ingestRes = await fetch("/api/v1/ceba/training/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: params.userId,
        user_email: params.userEmail,
        apiary_name: params.apiaryName,
        datapoints: hourlyPoints.slice(0, 120).map((p) => ({
          hive_id: p.hive_id,
          hive_name: p.hive_name,
          observed_hour: p.observed_hour,
          latitude: p.latitude,
          longitude: p.longitude,
          weather: {
            temp_c: p.temp_c,
            humidity_pct: p.humidity_pct,
            vpd_kpa: p.vpd_kpa,
            wind_10m_kph: p.wind_10m_kph,
            wind_80m_kph: p.wind_80m_kph,
            pressure_msl_hpa: p.pressure_msl_hpa,
            precip_mm: p.precip_mm,
            et0_mm: p.et0_mm,
          },
          soil: {
            temp_6cm_c: p.soil_temp_6cm_c,
            moisture_3_to_9: p.soil_moisture_3_to_9,
          },
          aqi: { us_aqi: p.us_aqi, pm2_5: p.pm2_5 },
          satellite: {
            status: p.satellite_status,
            ndvi_forage_1500m: p.ndvi_forage_1500m,
            cropland_share_pct: p.cropland_share_pct,
            woodland_forage_pct: p.woodland_forage_pct,
          },
          flight_verdict: p.flight_verdict,
        })),
      }),
    });
    if (ingestRes.ok) {
      const j = await ingestRes.json();
      cebaQueued = Number(j.user_total_queued ?? hourlyPoints.length);
      report.ceba_training_synced = true;
    }
  } catch {
    // Offline or local dev without Python API — still persist locally & to Supabase
  }

  // 2. Best-effort Supabase persistence (succeeds automatically once migration is applied)
  try {
    const sb = supabase as any;
    if (sb && typeof sb.from === "function") {
      await sb.from("user_daily_reports").upsert(
        {
          user_id: report.user_id,
          apiary_id: report.apiary_id,
          apiary_name: report.apiary_name,
          report_date: report.report_date,
          latitude: report.latitude,
          longitude: report.longitude,
          hives_tracked: report.hives_tracked,
          hourly_points_count: report.hourly_points_count,
          min_temp_c: report.min_temp_c,
          max_temp_c: report.max_temp_c,
          optimal_flight_hours: report.optimal_flight_hours,
          rain_mm: report.rain_mm,
          max_wind_kph: report.max_wind_kph,
          gdd: report.gdd,
          et0_mm: report.et0_mm,
          water_balance_mm: report.water_balance_mm,
          avg_vpd_kpa: report.avg_vpd_kpa,
          soil_moisture_pct: report.soil_moisture_pct,
          satellite_status: report.satellite_status,
          ndvi_forage_1500m: report.ndvi_forage_1500m,
          forage_dearth_risk: report.forage_dearth_risk,
          summary_text: report.summary_text,
        },
        { onConflict: "user_id,apiary_id,report_date" }
      );
      await sb.from("user_hourly_hive_datapoints").upsert(
        hourlyPoints.slice(0, 72).map(({ hour_label: _hl, sensors_connected: _sc, ...row }) => row),
        { onConflict: "user_id,hive_id,observed_hour" }
      );
      report.ceba_training_synced = true;
    }
  } catch {
    // Graceful fallback when Supabase migration hasn't been applied yet
  }

  // 3. Persist daily report locally per user + update CEBA count + Notification Center + Admin ledger
  if (typeof window !== "undefined") {
    try {
      const existing = getStoredUserDailyReports(params.userId).filter((r) => r.id !== report.id);
      localStorage.setItem(
        `${DAILY_REPORTS_KEY_PREFIX}${params.userId}`,
        JSON.stringify([report, ...existing].slice(0, 30))
      );
      localStorage.setItem(`${CEBA_TRAIN_COUNT_KEY_PREFIX}${params.userId}`, String(cebaQueued));
    } catch {
      // ignore storage errors
    }
  }

  pushDailyReportNotification(params.userId, report);
  updateLocalAdminLedger({
    user_id: params.userId,
    user_email: params.userEmail || params.userId,
    apiary_name: params.apiaryName,
    hives_tracked: report.hives_tracked,
    hourly_datapoints_total: report.hourly_points_count,
    ceba_training_queued: cebaQueued,
    last_synced_at: report.updated_at,
    latest_location: `${report.latitude.toFixed(4)}°, ${report.longitude.toFixed(4)}°`,
  });

  return { report, hourlyPoints, cebaQueued };
}

export async function fetchAdminDailyDataPointsSummary(): Promise<{
  totalUsers: number;
  totalCebaQueued: number;
  users: AdminUserDailySummaryRow[];
}> {
  const merged = new Map<string, AdminUserDailySummaryRow>();

  // 1. Local browser ledger (immediate visibility for local/demo sessions)
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(ADMIN_LOCAL_LEDGER_KEY);
      const localList: AdminUserDailySummaryRow[] = raw ? JSON.parse(raw) : [];
      for (const row of localList) merged.set(row.user_id, row);
    } catch {
      // ignore
    }
  }

  // 2. Backend live summary
  try {
    const res = await fetch("/api/v1/admin/daily-datapoints-summary");
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.users)) {
        for (const u of json.users) {
          merged.set(u.user_id, u);
        }
      }
    }
  } catch {
    // ignore
  }

  // 3. Supabase user_daily_reports table (if migrated)
  try {
    const sb = supabase as any;
    if (sb && typeof sb.from === "function") {
      const { data } = await sb
        .from("user_daily_reports")
        .select("user_id, apiary_name, hives_tracked, hourly_points_count, latitude, longitude, updated_at")
        .order("updated_at", { ascending: false })
        .limit(100);
      if (Array.isArray(data)) {
        for (const r of data) {
          if (!merged.has(r.user_id)) {
            merged.set(r.user_id, {
              user_id: r.user_id,
              user_email: r.user_id,
              apiary_name: r.apiary_name || "Apiary",
              hives_tracked: r.hives_tracked ?? 1,
              hourly_datapoints_total: r.hourly_points_count ?? 24,
              ceba_training_queued: r.hourly_points_count ?? 24,
              last_synced_at: r.updated_at || new Date().toISOString(),
              latest_location:
                typeof r.latitude === "number" && typeof r.longitude === "number"
                  ? `${r.latitude.toFixed(4)}°, ${r.longitude.toFixed(4)}°`
                  : null,
            });
          }
        }
      }
    }
  } catch {
    // ignore
  }

  const users = Array.from(merged.values()).sort((a, b) =>
    (b.last_synced_at || "").localeCompare(a.last_synced_at || "")
  );
  const totalCebaQueued = users.reduce((acc, u) => acc + (u.ceba_training_queued || 0), 0);

  return {
    totalUsers: users.length,
    totalCebaQueued,
    users,
  };
}
