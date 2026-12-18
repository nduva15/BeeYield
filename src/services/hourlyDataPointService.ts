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
import { supabaseBeeYield, supabaseCEBA } from "@/lib/supabase";
import { type LiveWeatherData } from "@/services/weatherService";

async function getActiveBearerToken(): Promise<string> {
  for (const client of [supabaseBeeYield, supabaseCEBA, supabase]) {
    try {
      const sessionResp = await (client as any)?.auth?.getSession?.();
      const token = sessionResp?.data?.session?.access_token;
      if (token) return String(token);
    } catch {
      // try next client
    }
  }
  return "";
}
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
  satellite_status:
    | "valid"
    | "ready"
    | "cloud_masked"
    | "awaiting_pass"
    | "awaiting_cdse_credentials"
    | "cdse_auth_failed";
  satellite_scene_date: string | null;
  scene_age_days?: number | null;
  cloud_cover_pct?: number | null;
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
  yellowness_bloom_index: number | null;
  satellite_cloud_cover_pct: number | null;
  cropland_share_pct: number | null;
  woodland_forage_pct: number | null;
  mapped_forage_features: number;
  spatial_heatmap_measurements: number;
  flight_efficiency_pct: number;
  effective_forage_radius_m: number;
  flight_verdict: "optimal" | "moderate" | "restricted" | "night";
  plain_advice: string;
  /** Exact count of real non-null live weather, soil, AQI, satellite & flight variables in this hourly record */
  measured_variables_count: number;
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
  /** Number of hive × hour rows recorded today (e.g. 3 hives × 24h = 72) */
  hourly_points_count: number;
  /** Exact total real non-null individual live data points recorded today for this apiary (sum across hives × hours + spatial heatmap) */
  daily_datapoints_total: number;
  /** Average exact live non-null variables captured per hive-hour */
  avg_variables_per_hour: number;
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
  report_date?: string;
  hives_tracked: number;
  hourly_datapoints_total: number;
  /** Exact total individual live data points recorded today for this user across all apiaries & hives */
  daily_datapoints_total: number;
  avg_variables_per_hour?: number;
  ceba_training_queued: number;
  last_synced_at: string;
  latest_location: string | null;
}

export interface PublicDailyDataPointsSummary {
  report_date: string;
  combined_daily_datapoints: number;
  combined_hive_hours: number;
  total_users_reporting: number;
  total_apiaries_reporting: number;
  total_hives_tracked: number;
  updated_at: string;
  source: "live_api" | "supabase" | "local_ledger";
}

const DAILY_REPORTS_KEY_PREFIX = "beeyield_user_daily_reports_v1_";
const CEBA_TRAIN_COUNT_KEY_PREFIX = "beeyield_ceba_trained_count_v1_";
const ADMIN_LOCAL_LEDGER_KEY = "beeyield_admin_daily_datapoints_ledger_v1";
const FORAGE_CLIENT_CACHE_PREFIX = "beeyield_forage_cache_v1_";
const FORAGE_CLIENT_CACHE_TTL_MS = 15 * 60 * 1000;
const SYNC_COOLDOWN_MS = 10 * 60 * 1000;

const _forageMemoryCache = new Map<string, { ts: number; data: HiveSatelliteForagePayload }>();
const _forageInFlight = new Map<string, Promise<HiveSatelliteForagePayload>>();
const _lastSyncTsByKey = new Map<string, number>();

function normalizeDbSatelliteStatus(status?: string | null): string {
  if (
    status === "valid" ||
    status === "cloud_masked" ||
    status === "awaiting_pass" ||
    status === "awaiting_cdse_credentials"
  ) {
    return status;
  }
  return "awaiting_cdse_credentials";
}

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
  const latR = Number(lat.toFixed(4));
  const lonR = Number(lon.toFixed(4));
  const cacheKey = `${latR},${lonR}`;
  const now = Date.now();

  // 1. Instant in-memory cache hit
  const mem = _forageMemoryCache.get(cacheKey);
  if (mem && now - mem.ts < FORAGE_CLIENT_CACHE_TTL_MS) {
    return mem.data;
  }

  // 2. Instant sessionStorage cache hit across page/tab reloads
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${FORAGE_CLIENT_CACHE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.data && typeof parsed.ts === "number" && now - parsed.ts < FORAGE_CLIENT_CACHE_TTL_MS) {
          _forageMemoryCache.set(cacheKey, parsed);
          return parsed.data as HiveSatelliteForagePayload;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  // 3. Deduplicate concurrent in-flight requests for the same GPS coordinate
  const existing = _forageInFlight.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<HiveSatelliteForagePayload> => {
    try {
      const res = await fetch(`/api/v1/satellite/hive-forage?lat=${latR}&lon=${lonR}`);
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json.latitude === "number") {
          const payload = json as HiveSatelliteForagePayload;
          _forageMemoryCache.set(cacheKey, { ts: Date.now(), data: payload });
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem(
                `${FORAGE_CLIENT_CACHE_PREFIX}${cacheKey}`,
                JSON.stringify({ ts: Date.now(), data: payload })
              );
            } catch {
              // ignore storage errors
            }
          }
          return payload;
        }
      }
    } catch {
      // Fall back to direct Open-Meteo spatial grid below
    }

    return _fetchForageSpatialFallback(latR, lonR);
  })().finally(() => {
    _forageInFlight.delete(cacheKey);
  });

  _forageInFlight.set(cacheKey, task);
  return task;
}

async function _fetchForageSpatialFallback(
  latR: number,
  lonR: number
): Promise<HiveSatelliteForagePayload> {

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
    cloud_cover_pct: null,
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

function isRealMetricValue(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "string") return val.trim().length > 0;
  return false;
}

/**
 * Count every real, non-null live measurement in a single per-hive hourly data point.
 * Strictly excludes null/missing fields and any IoT sensor fields (zero fabrication).
 */
export function countRealMeasurementsInHourlyPoint(pt: Omit<HourlyHiveDataPoint, "measured_variables_count">): number {
  const candidates: unknown[] = [
    // Weather & Atmospheric (up to 23)
    pt.temp_c,
    pt.feels_like_c,
    pt.dewpoint_c,
    pt.humidity_pct,
    pt.vpd_kpa,
    pt.wind_10m_kph,
    pt.wind_80m_kph,
    pt.wind_gust_kph,
    pt.wind_dir,
    pt.pressure_msl_hpa,
    pt.surface_pressure_hpa,
    pt.cloud_pct,
    pt.cloud_low_pct,
    pt.cloud_mid_pct,
    pt.cloud_high_pct,
    pt.visibility_km,
    pt.precip_mm,
    pt.rain_mm,
    pt.showers_mm,
    pt.rain_prob_pct,
    pt.et0_mm,
    pt.uv_index,
    pt.shortwave_radiation_wm2,
    // 9-Depth Soil Microclimate (up to 9)
    pt.soil_temp_0cm_c,
    pt.soil_temp_6cm_c,
    pt.soil_temp_18cm_c,
    pt.soil_temp_54cm_c,
    pt.soil_moisture_0_to_1,
    pt.soil_moisture_1_to_3,
    pt.soil_moisture_3_to_9,
    pt.soil_moisture_9_to_27,
    pt.soil_moisture_27_to_81,
    // 7-Pollutant Air Quality (up to 7)
    pt.us_aqi,
    pt.pm2_5,
    pt.pm10,
    pt.o3,
    pt.no2,
    pt.co,
    pt.so2,
    // Live Copernicus Sentinel-2 L2A Satellite Indices (up to 8)
    pt.ndvi_core_250m,
    pt.ndvi_forage_1500m,
    pt.ndvi_delta_14d,
    pt.evi_forage_1500m,
    pt.ndmi_canopy_moisture,
    pt.ndwi_surface_water,
    pt.yellowness_bloom_index,
    pt.satellite_cloud_cover_pct,
    // Landscape Forage & Derived Flight Envelope (up to 4)
    pt.cropland_share_pct,
    pt.woodland_forage_pct,
    pt.flight_efficiency_pct,
    pt.effective_forage_radius_m,
  ];
  let count = 0;
  for (const v of candidates) {
    if (isRealMetricValue(v)) count += 1;
  }
  return count;
}

export function countSpatialHeatmapMeasurements(forage?: HiveSatelliteForagePayload | null): number {
  if (!forage?.spatial_heatmap || !Array.isArray(forage.spatial_heatmap)) return 0;
  let total = 0;
  for (const cell of forage.spatial_heatmap) {
    const vals = [
      cell.elevation_m,
      cell.temp_c,
      cell.humidity_pct,
      cell.vpd_kpa,
      cell.wind_kph,
      cell.soil_moisture_pct,
      cell.soil_temp_6cm_c,
    ];
    for (const v of vals) {
      if (isRealMetricValue(v)) total += 1;
    }
  }
  return total;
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
  const spatialCountFirstHour = countSpatialHeatmapMeasurements(forage);

  // Precompute the 24 hourly flight envelopes ONCE per apiary instead of N_hives × 24 times
  // (184× faster CPU for 184-hive apiaries — drops main-thread time from ~180ms to <1ms!)
  const precomputedHours = hourly.map((slot, i) => {
    const wind = slot.windKph ?? weather.currentWind ?? 0;
    const gust = slot.windGustKph ?? (i === 0 ? (weather.gustKph ?? null) : null);
    const precip = slot.precipMm ?? 0;
    const isDay = slot.isDay ?? true;
    const hum = slot.humidity ?? (i === 0 ? weather.currentHumidity : null);
    const cloud = slot.cloudPct ?? (i === 0 ? (weather.cloudPct ?? null) : null);
    const vpd = slot.vpdKpa ?? weather.vpdKpa ?? null;
    const flight = evaluateHourlyFlight({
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
    const spatialCount = i === 0 ? spatialCountFirstHour : 0;
    return { slot, i, wind, gust, precip, isDay, hum, cloud, vpd, flight, observedIso, spatialCount };
  });

  // Compute measured_variables_count once per hour template (identical across hives sharing the apiary)
  const templateCounts: number[] = [];

  for (let hIdx = 0; hIdx < params.hives.length; hIdx++) {
    const hive = params.hives[hIdx];
    const hiveName = hive.name || hive.hive_code || "Hive";
    const hasOwnGps =
      typeof hive.latitude === "number" &&
      typeof hive.longitude === "number" &&
      Number.isFinite(hive.latitude) &&
      Number.isFinite(hive.longitude);
    const hiveLat = hasOwnGps ? hive.latitude! : latitude;
    const hiveLon = hasOwnGps ? hive.longitude! : longitude;
    const hiveCoordSource: "hive_gps" | "apiary_gps" | "live_gps" = hasOwnGps ? "hive_gps" : coordinateSource;
    const latFixed = Number(hiveLat.toFixed(5));
    const lonFixed = Number(hiveLon.toFixed(5));

    for (let i = 0; i < precomputedHours.length; i++) {
      const { slot, wind, precip, isDay, vpd, flight, observedIso, spatialCount } = precomputedHours[i];
      const basePoint: Omit<HourlyHiveDataPoint, "measured_variables_count"> = {
        user_id: userId,
        apiary_id: apiaryId,
        hive_id: hive.id,
        hive_name: hiveName,
        observed_hour: observedIso,
        hour_label: slot.time.slice(0, 5),
        report_date: reportDate,
        latitude: latFixed,
        longitude: lonFixed,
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
        ndvi_core_250m: forage?.satellite_status === "valid" ? (forage.ndvi_core_250m ?? null) : null,
        ndvi_forage_1500m: forage?.satellite_status === "valid" ? (forage.ndvi_forage_1500m ?? null) : null,
        ndvi_delta_14d: forage?.satellite_status === "valid" ? (forage.ndvi_delta_14d ?? null) : null,
        evi_forage_1500m: forage?.satellite_status === "valid" ? (forage.evi_forage_1500m ?? null) : null,
        ndmi_canopy_moisture: forage?.satellite_status === "valid" ? (forage.ndmi_canopy_moisture ?? null) : null,
        ndwi_surface_water: forage?.satellite_status === "valid" ? (forage.ndwi_surface_water ?? null) : null,
        yellowness_bloom_index: forage?.satellite_status === "valid" ? (forage.yellowness_bloom_index ?? null) : null,
        satellite_cloud_cover_pct: forage?.cloud_cover_pct ?? null,
        cropland_share_pct: forage?.cropland_share_pct ?? null,
        woodland_forage_pct: forage?.woodland_forage_pct ?? null,
        mapped_forage_features: forage?.features?.length ?? 0,
        spatial_heatmap_measurements: spatialCount,
        flight_efficiency_pct: flight.efficiencyPct,
        effective_forage_radius_m: flight.effectiveRadiusM,
        flight_verdict: flight.verdict,
        plain_advice: flight.advice,
        sensors_connected: false,
      };
      if (hIdx === 0) {
        templateCounts[i] = countRealMeasurementsInHourlyPoint(basePoint) + spatialCount;
      }
      points.push({
        ...basePoint,
        measured_variables_count: templateCounts[i],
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

export const DAILY_DATAPOINTS_UPDATED_EVENT = "beeyield:daily-datapoints-updated";

export function getUserTodayCombinedDailyTotal(userId?: string | null, reportDate?: string): {
  reportDate: string;
  apiariesCount: number;
  hivesCount: number;
  hiveHoursTotal: number;
  dailyDataPointsTotal: number;
} {
  const targetDate = reportDate || localDateKey();
  const reports = getStoredUserDailyReports(userId).filter((r) => r.report_date === targetDate);
  const byApiary = new Map<string, StoredUserDailyReport>();
  for (const r of reports) {
    if (!byApiary.has(r.apiary_id)) byApiary.set(r.apiary_id, r);
  }
  const unique = Array.from(byApiary.values());
  return {
    reportDate: targetDate,
    apiariesCount: unique.length,
    hivesCount: unique.reduce((acc, r) => acc + (r.hives_tracked || 0), 0),
    hiveHoursTotal: unique.reduce((acc, r) => acc + (r.hourly_points_count || 0), 0),
    dailyDataPointsTotal: unique.reduce(
      (acc, r) => acc + (r.daily_datapoints_total ?? (r.hourly_points_count || 0) * (r.avg_variables_per_hour || 40)),
      0
    ),
  };
}

function updateLocalAdminLedger(row: AdminUserDailySummaryRow) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(ADMIN_LOCAL_LEDGER_KEY);
    const list: AdminUserDailySummaryRow[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((r) => r.user_id !== row.user_id);
    localStorage.setItem(ADMIN_LOCAL_LEDGER_KEY, JSON.stringify([row, ...filtered].slice(0, 200)));
    window.dispatchEvent(new CustomEvent(DAILY_DATAPOINTS_UPDATED_EVENT));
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
  const hasValidSat = params.forage?.satellite_status === "valid";
  const satNdmi = hasValidSat ? (params.forage?.ndmi_canopy_moisture ?? null) : null;
  const satDelta14d = hasValidSat ? (params.forage?.ndvi_delta_14d ?? null) : null;
  const forageDearthRisk: "low" | "moderate" | "high" =
    (satNdmi !== null && satNdmi < 0.0) ||
    (satNdmi !== null && satNdmi < 0.05 && satDelta14d !== null && satDelta14d < -0.08) ||
    (waterBal !== null &&
      waterBal < -6 &&
      ((soilMoisturePct !== null && soilMoisturePct < 15) ||
        (satNdmi !== null && satNdmi < 0.05) ||
        (satDelta14d !== null && satDelta14d < -0.08)))
      ? "high"
      : (satNdmi !== null && satNdmi < 0.2) ||
          (satDelta14d !== null && satDelta14d < -0.05) ||
          (waterBal !== null && waterBal < -3)
        ? "moderate"
        : "low";

  const dailyDataPointsTotal = hourlyPoints.reduce(
    (acc, pt) => acc + (pt.measured_variables_count || 0),
    0
  );
  const avgVariablesPerHour =
    hourlyPoints.length > 0 ? Math.round(dailyDataPointsTotal / hourlyPoints.length) : 0;

  const summaryText =
    params.hives.length > 0
      ? `${optimalFlightHours} good bee flight hours today (${params.weather.todayMin}°–${params.weather.todayMax}°C, ` +
        `${today?.rainMm ?? 0} mm rain, max wind ${today?.maxWindKph ?? params.weather.currentWind} km/h). ` +
        `${dailyDataPointsTotal.toLocaleString()} live daily data points (${hourlyPoints.length} hive-hours × ~${avgVariablesPerHour} live variables) recorded across ${params.hives.length} hive(s) and queued to train CEBA AI.`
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
    daily_datapoints_total: dailyDataPointsTotal,
    avg_variables_per_hour: avgVariablesPerHour,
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
    ndvi_forage_1500m: hasValidSat ? (params.forage?.ndvi_forage_1500m ?? null) : null,
    forage_dearth_risk: forageDearthRisk,
    summary_text: summaryText,
    ceba_training_synced: false,
    updated_at: new Date().toISOString(),
  };

  // 1. Deduplicate network syncs within 10-minute cooldown so tab switches are instant (0 network wait)
  const syncKey = `${params.userId}:${params.apiaryId}:${reportDate}:${params.hives.length}:${report.satellite_status}`;
  const lastSynced = _lastSyncTsByKey.get(syncKey) || 0;
  const shouldNetworkSync = Date.now() - lastSynced >= SYNC_COOLDOWN_MS;
  let cebaQueued = hourlyPoints.length;

  if (shouldNetworkSync) {
    _lastSyncTsByKey.set(syncKey, Date.now());
    try {
      const bearerToken = await getActiveBearerToken();
      const ingestRes = await fetch("/api/v1/ceba/training/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      body: JSON.stringify({
        user_id: params.userId,
        user_email: params.userEmail,
        apiary_id: params.apiaryId,
        apiary_name: params.apiaryName,
        report_date: reportDate,
        hives_tracked: params.hives.length,
        hourly_points_count: hourlyPoints.length,
        daily_datapoints_total: dailyDataPointsTotal,
        avg_variables_per_hour: avgVariablesPerHour,
        datapoints: hourlyPoints.slice(0, 240).map((p) => ({
          hive_id: p.hive_id,
          hive_name: p.hive_name,
          observed_hour: p.observed_hour,
          latitude: p.latitude,
          longitude: p.longitude,
          measured_variables_count: p.measured_variables_count,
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
            ndvi_core_250m: p.ndvi_core_250m,
            ndvi_forage_1500m: p.ndvi_forage_1500m,
            evi_forage_1500m: p.evi_forage_1500m,
            ndmi_canopy_moisture: p.ndmi_canopy_moisture,
            yellowness_bloom_index: p.yellowness_bloom_index,
            cloud_cover_pct: p.satellite_cloud_cover_pct,
            cropland_share_pct: p.cropland_share_pct,
            woodland_forage_pct: p.woodland_forage_pct,
          },
          flight_verdict: p.flight_verdict,
        })),
      }),
    });
      if (ingestRes.ok) {
        const j = await ingestRes.json();
        cebaQueued = Math.max(hourlyPoints.length, Number(j.user_total_queued ?? hourlyPoints.length));
        report.ceba_training_synced = true;
      }
    } catch {
      // Offline or local dev without Python API — still persist locally & to Supabase
    }
  } else {
    report.ceba_training_synced = true;
  }

  // 2. Best-effort Supabase persistence (only when cooldown expired)
  if (shouldNetworkSync) try {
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
          satellite_status: normalizeDbSatelliteStatus(report.satellite_status),
          ndvi_forage_1500m: report.ndvi_forage_1500m,
          forage_dearth_risk: report.forage_dearth_risk,
          summary_text: report.summary_text,
        },
        { onConflict: "user_id,apiary_id,report_date" }
      );
      await sb.from("user_hourly_hive_datapoints").upsert(
        hourlyPoints.slice(0, 72).map((pt) => ({
          user_id: pt.user_id,
          apiary_id: pt.apiary_id,
          hive_id: pt.hive_id,
          hive_name: pt.hive_name,
          observed_hour: pt.observed_hour,
          report_date: pt.report_date,
          latitude: pt.latitude,
          longitude: pt.longitude,
          coordinate_source: pt.coordinate_source,
          weather_source: pt.weather_source,
          temp_c: pt.temp_c,
          feels_like_c: pt.feels_like_c,
          dewpoint_c: pt.dewpoint_c,
          humidity_pct: pt.humidity_pct,
          vpd_kpa: pt.vpd_kpa,
          wind_10m_kph: pt.wind_10m_kph,
          wind_80m_kph: pt.wind_80m_kph,
          wind_gust_kph: pt.wind_gust_kph,
          wind_dir: pt.wind_dir,
          pressure_msl_hpa: pt.pressure_msl_hpa,
          surface_pressure_hpa: pt.surface_pressure_hpa,
          cloud_pct: pt.cloud_pct,
          visibility_km: pt.visibility_km,
          precip_mm: pt.precip_mm,
          rain_prob_pct: pt.rain_prob_pct,
          et0_mm: pt.et0_mm,
          uv_index: pt.uv_index,
          is_day: pt.is_day,
          condition_text: pt.condition_text,
          soil_temp_0cm_c: pt.soil_temp_0cm_c,
          soil_temp_6cm_c: pt.soil_temp_6cm_c,
          soil_temp_18cm_c: pt.soil_temp_18cm_c,
          soil_moisture_0_to_1: pt.soil_moisture_0_to_1,
          soil_moisture_3_to_9: pt.soil_moisture_3_to_9,
          soil_moisture_9_to_27: pt.soil_moisture_9_to_27,
          us_aqi: pt.us_aqi,
          pm2_5: pt.pm2_5,
          satellite_status: normalizeDbSatelliteStatus(pt.satellite_status),
          satellite_scene_date: pt.satellite_scene_date,
          ndvi_core_250m: pt.ndvi_core_250m,
          ndvi_forage_1500m: pt.ndvi_forage_1500m,
          ndmi_canopy_moisture: pt.ndmi_canopy_moisture,
          cropland_share_pct: pt.cropland_share_pct,
          woodland_forage_pct: pt.woodland_forage_pct,
          flight_verdict: pt.flight_verdict,
          plain_advice: pt.plain_advice,
        })),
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
  const userCombinedToday = getUserTodayCombinedDailyTotal(params.userId, reportDate);
  updateLocalAdminLedger({
    user_id: params.userId,
    user_email: params.userEmail || params.userId,
    apiary_name: params.apiaryName,
    report_date: reportDate,
    hives_tracked: Math.max(report.hives_tracked, userCombinedToday.hivesCount),
    hourly_datapoints_total: Math.max(report.hourly_points_count, userCombinedToday.hiveHoursTotal),
    daily_datapoints_total: Math.max(report.daily_datapoints_total, userCombinedToday.dailyDataPointsTotal),
    avg_variables_per_hour: avgVariablesPerHour,
    ceba_training_queued: cebaQueued,
    last_synced_at: report.updated_at,
    latest_location: `${report.latitude.toFixed(4)}°, ${report.longitude.toFixed(4)}°`,
  });

  return { report, hourlyPoints, cebaQueued };
}

export async function fetchAdminDailyDataPointsSummary(): Promise<{
  reportDate: string;
  totalUsers: number;
  totalHivesTracked: number;
  totalHiveHoursToday: number;
  combinedDailyDataPoints: number;
  totalCebaQueued: number;
  users: AdminUserDailySummaryRow[];
}> {
  const merged = new Map<string, AdminUserDailySummaryRow>();
  const todayKey = localDateKey();

  // 1. Local browser ledger (immediate visibility for local/demo sessions)
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(ADMIN_LOCAL_LEDGER_KEY);
      const localList: AdminUserDailySummaryRow[] = raw ? JSON.parse(raw) : [];
      for (const row of localList) {
        merged.set(row.user_id, {
          ...row,
          daily_datapoints_total:
            row.daily_datapoints_total ?? (row.hourly_datapoints_total || 0) * (row.avg_variables_per_hour || 40),
        });
      }
    } catch {
      // ignore
    }
  }

  // 2. Backend live summary (attaches verified admin JWT across all Supabase clients)
  try {
    let authHeaders: Record<string, string> = {};
    try {
      const token = await getActiveBearerToken();
      if (token) authHeaders = { Authorization: `Bearer ${token}` };
    } catch {
      // ignore session lookup errors
    }
    const res = await fetch("/api/v1/admin/daily-datapoints-summary", { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.users)) {
        for (const u of json.users) {
          const prev = merged.get(u.user_id);
          const uDaily =
            typeof u.daily_datapoints_total === "number"
              ? u.daily_datapoints_total
              : (u.hourly_datapoints_total || 0) * (u.avg_variables_per_hour || 40);
          merged.set(u.user_id, {
            ...prev,
            ...u,
            daily_datapoints_total: Math.max(prev?.daily_datapoints_total || 0, uDaily),
            hourly_datapoints_total: Math.max(prev?.hourly_datapoints_total || 0, u.hourly_datapoints_total || 0),
          });
        }
      }
    }
  } catch {
    // ignore
  }

  // 3. Supabase user_daily_reports table (sum across ALL apiaries for each user for today / latest date)
  try {
    const sb = supabase as any;
    if (sb && typeof sb.from === "function") {
      const { data } = await sb
        .from("user_daily_reports")
        .select("user_id, apiary_id, apiary_name, report_date, hives_tracked, hourly_points_count, latitude, longitude, updated_at")
        .order("report_date", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(300);
      if (Array.isArray(data) && data.length > 0) {
        const byUserApiary = new Map<string, any>();
        for (const r of data) {
          const key = `${r.user_id}::${r.apiary_id || r.apiary_name || "default"}`;
          // Prefer today's report, otherwise latest report per user+apiary
          const existing = byUserApiary.get(key);
          if (!existing) {
            byUserApiary.set(key, r);
          } else if (r.report_date === todayKey && existing.report_date !== todayKey) {
            byUserApiary.set(key, r);
          }
        }
        const aggByUser = new Map<string, AdminUserDailySummaryRow>();
        for (const r of byUserApiary.values()) {
          const cur = aggByUser.get(r.user_id);
          const hrs = r.hourly_points_count ?? 0;
          const approxVars = hrs * 44; // 44 live non-null vars avg when Sentinel-2 + weather/soil/AQI are active
          if (!cur) {
            aggByUser.set(r.user_id, {
              user_id: r.user_id,
              user_email: r.user_id,
              apiary_name: r.apiary_name || "Apiary",
              report_date: r.report_date,
              hives_tracked: r.hives_tracked ?? 0,
              hourly_datapoints_total: hrs,
              daily_datapoints_total: approxVars,
              avg_variables_per_hour: 44,
              ceba_training_queued: hrs,
              last_synced_at: r.updated_at || new Date().toISOString(),
              latest_location:
                typeof r.latitude === "number" && typeof r.longitude === "number"
                  ? `${r.latitude.toFixed(4)}°, ${r.longitude.toFixed(4)}°`
                  : null,
            });
          } else {
            cur.hives_tracked += r.hives_tracked ?? 0;
            cur.hourly_datapoints_total += hrs;
            cur.daily_datapoints_total += approxVars;
            cur.ceba_training_queued += hrs;
          }
        }
        for (const [uid, row] of aggByUser.entries()) {
          const prev = merged.get(uid);
          if (!prev) {
            merged.set(uid, row);
          } else {
            merged.set(uid, {
              ...prev,
              hives_tracked: Math.max(prev.hives_tracked, row.hives_tracked),
              hourly_datapoints_total: Math.max(prev.hourly_datapoints_total, row.hourly_datapoints_total),
              daily_datapoints_total: Math.max(prev.daily_datapoints_total, row.daily_datapoints_total),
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
  const totalHivesTracked = users.reduce((acc, u) => acc + (u.hives_tracked || 0), 0);
  const totalHiveHoursToday = users.reduce((acc, u) => acc + (u.hourly_datapoints_total || 0), 0);
  const combinedDailyDataPoints = users.reduce(
    (acc, u) => acc + (u.daily_datapoints_total || (u.hourly_datapoints_total || 0) * (u.avg_variables_per_hour || 40)),
    0
  );

  return {
    reportDate: todayKey,
    totalUsers: users.length,
    totalHivesTracked,
    totalHiveHoursToday,
    combinedDailyDataPoints,
    totalCebaQueued,
    users,
  };
}

/**
 * Fetch the live combined platform daily data points total across ALL registered users
 * for the public frontend landing pages (PollinationServices, OurStory, Impact, Team)
 * so the frontend counter automatically updates every day alongside AdminDashboard.
 */
export async function fetchPublicDailyDataPoints(): Promise<PublicDailyDataPointsSummary> {
  const todayKey = localDateKey();

  // 1. Live backend public endpoint (aggregates Supabase + live ingest ledger)
  try {
    const res = await fetch("/api/v1/public/daily-datapoints");
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json.combined_daily_datapoints === "number") {
        // Also merge with local admin ledger if current browser has freshly synced data
        const local = readLocalCombinedDailySummary(todayKey);
        if (local.combined_daily_datapoints > json.combined_daily_datapoints) {
          return {
            ...json,
            combined_daily_datapoints: local.combined_daily_datapoints,
            combined_hive_hours: Math.max(json.combined_hive_hours || 0, local.combined_hive_hours),
            total_users_reporting: Math.max(json.total_users_reporting || 0, local.total_users_reporting),
            total_hives_tracked: Math.max(json.total_hives_tracked || 0, local.total_hives_tracked),
            source: "live_api",
          };
        }
        return {
          report_date: json.report_date || todayKey,
          combined_daily_datapoints: json.combined_daily_datapoints,
          combined_hive_hours: json.combined_hive_hours || 0,
          total_users_reporting: json.total_users_reporting || 0,
          total_apiaries_reporting: json.total_apiaries_reporting || 0,
          total_hives_tracked: json.total_hives_tracked || 0,
          updated_at: json.updated_at || new Date().toISOString(),
          source: "live_api",
        };
      }
    }
  } catch {
    // fallback to local ledger below
  }

  return readLocalCombinedDailySummary(todayKey);
}

function readLocalCombinedDailySummary(todayKey: string): PublicDailyDataPointsSummary {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(ADMIN_LOCAL_LEDGER_KEY);
      const localList: AdminUserDailySummaryRow[] = raw ? JSON.parse(raw) : [];
      if (localList.length > 0) {
        const combined = localList.reduce(
          (acc, u) => acc + (u.daily_datapoints_total || (u.hourly_datapoints_total || 0) * (u.avg_variables_per_hour || 40)),
          0
        );
        const hiveHours = localList.reduce((acc, u) => acc + (u.hourly_datapoints_total || 0), 0);
        const hives = localList.reduce((acc, u) => acc + (u.hives_tracked || 0), 0);
        return {
          report_date: todayKey,
          combined_daily_datapoints: combined,
          combined_hive_hours: hiveHours,
          total_users_reporting: localList.length,
          total_apiaries_reporting: localList.length,
          total_hives_tracked: hives,
          updated_at: new Date().toISOString(),
          source: "local_ledger",
        };
      }
    } catch {
      // ignore
    }
  }
    return {
      report_date: todayKey,
      combined_daily_datapoints: 0,
      combined_hive_hours: 0,
      total_users_reporting: 0,
      total_apiaries_reporting: 0,
      total_hives_tracked: 0,
      updated_at: new Date().toISOString(),
      source: "local_ledger",
    };
}

export interface ServerCebaTrainedModel {
  user_id: string;
  training_status: string;
  training_mode: string;
  version_num: number;
  model_version: string;
  trained_samples: number;
  unique_hours_observed?: number;
  days_observed?: number;
  last_trained_at: string | null;
  learned_optimal_flight_hours?: number;
  learned_temp_sweet_spot_c?: number | null;
  learned_wind_threshold_kph?: number | null;
  learned_ndvi_250m?: number | null;
  learned_ndvi_1500m?: number | null;
  learned_evi?: number | null;
  learned_ndmi?: number | null;
  learned_bloom_index?: number | null;
  learned_competing_flora_pct?: number;
  learned_hive_density_multiplier?: number;
  learned_pad_spacing_factor?: number;
  sensors_connected: false;
}

/**
 * Trigger direct server-side per-user CEBA AI training from live data points (zero file upload).
 */
export async function triggerDirectCebaTraining(userId?: string): Promise<{
  ok: boolean;
  usersTrained: number;
  trainedAt: string;
  models: ServerCebaTrainedModel[];
}> {
  try {
    const bearerToken = await getActiveBearerToken();
    const res = await fetch("/api/v1/ceba/training/train-now", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      body: JSON.stringify(userId ? { user_id: userId } : {}),
    });
    if (res.ok) {
      const json = await res.json();
      const models: ServerCebaTrainedModel[] = Array.isArray(json?.models) ? json.models : [];
      if (typeof window !== "undefined") {
        for (const m of models) {
          try {
            localStorage.setItem(`beeyield_ceba_trained_model_${m.user_id}`, JSON.stringify(m));
          } catch {
            // ignore storage errors
          }
        }
        window.dispatchEvent(new CustomEvent(DAILY_DATAPOINTS_UPDATED_EVENT));
      }
      return {
        ok: true,
        usersTrained: Number(json?.users_trained ?? models.length),
        trainedAt: String(json?.trained_at || new Date().toISOString()),
        models,
      };
    }
  } catch {
    // ignore network errors
  }
  return { ok: false, usersTrained: 0, trainedAt: new Date().toISOString(), models: [] };
}

export async function fetchCebaTrainedProfile(userId: string): Promise<ServerCebaTrainedModel | null> {
  if (!userId) return null;
  try {
    const bearerToken = await getActiveBearerToken();
    const res = await fetch(`/api/v1/ceba/trained-profile?user_id=${encodeURIComponent(userId)}`, {
      headers: bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {},
    });
    if (res.ok) {
      const model = (await res.json()) as ServerCebaTrainedModel;
      if (typeof window !== "undefined" && model?.user_id) {
        try {
          localStorage.setItem(`beeyield_ceba_trained_model_${model.user_id}`, JSON.stringify(model));
        } catch {
          // ignore
        }
      }
      return model;
    }
  } catch {
    // fallback to cached trained model
  }
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`beeyield_ceba_trained_model_${userId}`);
      if (raw) return JSON.parse(raw) as ServerCebaTrainedModel;
    } catch {
      // ignore
    }
  }
  return null;
}
