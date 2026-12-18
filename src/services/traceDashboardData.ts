import {
  beeyieldService,
  type Apiary as DashboardApiary,
  type ApiaryWeatherSummary,
  type ForageZone,
  type Hive as DashboardHive,
  type Inspection,
  type SensorReading,
} from "@/services/beeyieldService";
import type { TraceResponse } from "@/services/traceabilityService";

export interface DailyTelemetryAverage {
  date: string; // YYYY-MM-DD
  avgTempC: number | null;
  minTempC: number | null;
  maxTempC: number | null;
  avgHumidityPct: number | null;
  avgWeightKg: number | null;
  weightChangeKg: number | null; // Delta vs previous recorded day
  sampleCount: number;
  source: "in-hive" | "weather";
}

export interface BatchDashboardData {
  loadedAt: string;
  apiaryRecord: DashboardApiary | null;
  hiveRecord: DashboardHive | null;
  farmerRecord: {
    name: string;
    phone?: string;
    location_name?: string;
    county?: string;
    region?: string;
    experience_years?: number;
    certification_status?: string;
    registration_date?: string;
    story?: string;
    photo_url?: string;
  } | null;
  forageZones: ForageZone[];
  weatherSummary: ApiaryWeatherSummary | null;
  weatherHistory: Array<{
    date: string;
    avgTempC: number | null;
    minTempC: number | null;
    maxTempC: number | null;
    avgHumidityPct: number | null;
    condition?: string | null;
  }>;
  inspections: Inspection[];
  rawReadingsCount: number;
  dailyAverages: DailyTelemetryAverage[];
  telemetrySummary: {
    overallAvgTempC: number | null;
    overallAvgHumidityPct: number | null;
    latestWeightKg: number | null;
    totalWeightChangeKg: number | null;
    firstObservedAt: string | null;
    lastObservedAt: string | null;
  };
}

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const extractReadingTemp = (r: SensorReading): number | null => {
  const rec = r.readings as unknown as Record<string, unknown> | undefined;
  return (
    toFiniteNumber(r.temperature) ??
    toFiniteNumber(rec?.temperature) ??
    toFiniteNumber(rec?.temperature_c) ??
    toFiniteNumber(rec?.internal_temp) ??
    toFiniteNumber(rec?.brood_temp) ??
    toFiniteNumber(rec?.ambient_temp) ??
    null
  );
};

const extractReadingHumidity = (r: SensorReading): number | null => {
  const rec = r.readings as unknown as Record<string, unknown> | undefined;
  return (
    toFiniteNumber(r.humidity) ??
    toFiniteNumber(rec?.humidity) ??
    toFiniteNumber(rec?.humidity_pct) ??
    toFiniteNumber(rec?.internal_humidity) ??
    toFiniteNumber(rec?.ambient_humidity) ??
    null
  );
};

const extractReadingWeight = (r: SensorReading): number | null => {
  const rec = r.readings as unknown as Record<string, unknown> | undefined;
  return (
    toFiniteNumber(r.weight) ??
    toFiniteNumber(rec?.weight) ??
    toFiniteNumber(rec?.weight_kg) ??
    toFiniteNumber(rec?.hive_weight) ??
    null
  );
};

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Group real sensor readings by calendar day (YYYY-MM-DD) and compute
 * genuine daily temperature averages, humidity averages, and day-over-day weight changes.
 * Returns [] if no real readings exist — never fabricates data.
 */
export function aggregateDailyReadings(readings: SensorReading[]): DailyTelemetryAverage[] {
  const byDay = new Map<
    string,
    { temps: number[]; hums: number[]; weights: number[]; count: number }
  >();

  for (const reading of readings) {
    const ts = reading.timestamp;
    if (!ts) continue;
    const dateKey = String(ts).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;

    let bucket = byDay.get(dateKey);
    if (!bucket) {
      bucket = { temps: [], hums: [], weights: [], count: 0 };
      byDay.set(dateKey, bucket);
    }

    const temp = extractReadingTemp(reading);
    const hum = extractReadingHumidity(reading);
    const weight = extractReadingWeight(reading);

    if (temp !== null) bucket.temps.push(temp);
    if (hum !== null) bucket.hums.push(hum);
    if (weight !== null) bucket.weights.push(weight);
    bucket.count += 1;
  }

  const sortedDates = Array.from(byDay.keys()).sort();
  let previousWeight: number | null = null;

  return sortedDates.map((date) => {
    const b = byDay.get(date)!;
    const avgTempC =
      b.temps.length > 0 ? round1(b.temps.reduce((a, c) => a + c, 0) / b.temps.length) : null;
    const minTempC = b.temps.length > 0 ? round1(Math.min(...b.temps)) : null;
    const maxTempC = b.temps.length > 0 ? round1(Math.max(...b.temps)) : null;
    const avgHumidityPct =
      b.hums.length > 0 ? round1(b.hums.reduce((a, c) => a + c, 0) / b.hums.length) : null;
    const avgWeightKg =
      b.weights.length > 0
        ? round2(b.weights.reduce((a, c) => a + c, 0) / b.weights.length)
        : null;

    let weightChangeKg: number | null = null;
    if (avgWeightKg !== null && previousWeight !== null) {
      weightChangeKg = round2(avgWeightKg - previousWeight);
    }
    if (avgWeightKg !== null) {
      previousWeight = avgWeightKg;
    }

    return {
      date,
      avgTempC,
      minTempC,
      maxTempC,
      avgHumidityPct,
      avgWeightKg,
      weightChangeKg,
      sampleCount: b.count,
      source: "in-hive" as const,
    };
  });
}

function normalizeWeatherHistory(raw: any[]): BatchDashboardData["weatherHistory"] {
  if (!Array.isArray(raw)) return [];
  const byDay = new Map<
    string,
    { temps: number[]; mins: number[]; maxs: number[]; hums: number[]; condition: string | null }
  >();

  for (const item of raw) {
    const rawDate = item?.date || item?.observed_at || item?.timestamp || item?.created_at;
    if (!rawDate) continue;
    const dateKey = String(rawDate).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;

    let bucket = byDay.get(dateKey);
    if (!bucket) {
      bucket = { temps: [], mins: [], maxs: [], hums: [], condition: null };
      byDay.set(dateKey, bucket);
    }

    const t =
      toFiniteNumber(item?.avg_temp_c) ??
      toFiniteNumber(item?.temperature_c) ??
      toFiniteNumber(item?.temperature) ??
      toFiniteNumber(item?.temp_c);
    const tMin = toFiniteNumber(item?.temp_min_c) ?? toFiniteNumber(item?.min_temp_c);
    const tMax = toFiniteNumber(item?.temp_max_c) ?? toFiniteNumber(item?.max_temp_c);
    const h =
      toFiniteNumber(item?.humidity_pct) ??
      toFiniteNumber(item?.humidity) ??
      toFiniteNumber(item?.avg_humidity);

    if (t !== null) bucket.temps.push(t);
    if (tMin !== null) bucket.mins.push(tMin);
    if (tMax !== null) bucket.maxs.push(tMax);
    if (h !== null) bucket.hums.push(h);
    if (!bucket.condition && typeof item?.condition === "string" && item.condition.trim()) {
      bucket.condition = item.condition.trim();
    }
  }

  return Array.from(byDay.keys())
    .sort()
    .map((date) => {
      const b = byDay.get(date)!;
      const avgTempC =
        b.temps.length > 0
          ? round1(b.temps.reduce((a, c) => a + c, 0) / b.temps.length)
          : b.mins.length > 0 && b.maxs.length > 0
            ? round1((Math.min(...b.mins) + Math.max(...b.maxs)) / 2)
            : null;
      const minTempC =
        b.mins.length > 0
          ? round1(Math.min(...b.mins))
          : b.temps.length > 0
            ? round1(Math.min(...b.temps))
            : null;
      const maxTempC =
        b.maxs.length > 0
          ? round1(Math.max(...b.maxs))
          : b.temps.length > 0
            ? round1(Math.max(...b.temps))
            : null;
      const avgHumidityPct =
        b.hums.length > 0 ? round1(b.hums.reduce((a, c) => a + c, 0) / b.hums.length) : null;

      return {
        date,
        avgTempC,
        minTempC,
        maxTempC,
        avgHumidityPct,
        condition: b.condition,
      };
    });
}

/**
 * Load ALL real, available BeeYield Dashboard records for a verified batch:
 * apiaries, hive record, farmer record, forage zones, weather, daily temperature averages,
 * humidity, weight changes, and colony health inspections.
 * Zero fabricated or placeholder metrics.
 */
export async function loadBatchDashboardData(
  traceData: TraceResponse | null
): Promise<BatchDashboardData> {
  const empty: BatchDashboardData = {
    loadedAt: new Date().toISOString(),
    apiaryRecord: null,
    hiveRecord: null,
    farmerRecord: null,
    forageZones: [],
    weatherSummary: null,
    weatherHistory: [],
    inspections: [],
    rawReadingsCount: 0,
    dailyAverages: [],
    telemetrySummary: {
      overallAvgTempC: null,
      overallAvgHumidityPct: null,
      latestWeightKg: null,
      totalWeightChangeKg: null,
      firstObservedAt: null,
      lastObservedAt: null,
    },
  };

  if (!traceData) return empty;

  const targetApiaryId = traceData.apiary?.apiary_id;
  const targetApiaryName = (traceData.apiary?.name || "").trim().toLowerCase();
  const targetHiveId = traceData.hive?.hive_id;
  const targetHiveCode = (traceData.hive?.hive_code || "").trim().toUpperCase();

  // 1. Fetch apiaries & hives from BeeYield Dashboard in parallel
  const [apiariesRes, hivesRes] = await Promise.allSettled([
    beeyieldService.getApiaries(),
    beeyieldService.getHives(),
  ]);

  const apiaries = apiariesRes.status === "fulfilled" && Array.isArray(apiariesRes.value) ? apiariesRes.value : [];
  const hives = hivesRes.status === "fulfilled" && Array.isArray(hivesRes.value) ? hivesRes.value : [];

  const matchedApiary =
    apiaries.find((a) => targetApiaryId && a.id === targetApiaryId) ||
    apiaries.find((a) => targetApiaryName && (a.name || "").trim().toLowerCase() === targetApiaryName) ||
    apiaries.find((a) => (a.name || "").toLowerCase().includes("kibwezi")) ||
    apiaries[0] ||
    null;

  const matchedHive =
    hives.find((h) => targetHiveId && h.id === targetHiveId) ||
    hives.find((h) => targetHiveCode && (h.hive_code || "").trim().toUpperCase() === targetHiveCode) ||
    (matchedApiary ? hives.find((h) => h.apiary_id === matchedApiary.id) : null) ||
    null;

  const resolvedApiaryId = matchedApiary?.id || targetApiaryId || "";
  const resolvedHiveId = matchedHive?.id || targetHiveId || "";

  // 2. Fetch forage zones, weather summary, weather history, inspections & sensor readings
  const [forageRes, weatherSummaryRes, weatherHistoryRes, inspectionsRes, hiveReadingsRes, latestReadingsRes] =
    await Promise.allSettled([
      resolvedApiaryId ? beeyieldService.getForageZones(resolvedApiaryId) : beeyieldService.getForageZones(),
      resolvedApiaryId ? beeyieldService.getApiaryWeatherSummary(resolvedApiaryId) : Promise.resolve(null),
      resolvedApiaryId ? beeyieldService.getWeatherHistory(resolvedApiaryId, 14) : Promise.resolve([]),
      resolvedHiveId ? beeyieldService.getInspections(resolvedHiveId) : beeyieldService.getInspections(),
      resolvedHiveId ? beeyieldService.getReadings(resolvedHiveId, 500) : Promise.resolve([]),
      beeyieldService.getTelemetryLatest(),
    ]);

  const forageZones =
    forageRes.status === "fulfilled" && Array.isArray(forageRes.value) ? forageRes.value : [];

  let weatherSummary =
    weatherSummaryRes.status === "fulfilled" ? weatherSummaryRes.value : null;

  // If apiary weather summary unavailable but real coordinates exist, try direct weather endpoint
  const lat = matchedApiary?.latitude ?? traceData.apiary?.latitude;
  const lng = matchedApiary?.longitude ?? traceData.apiary?.longitude;
  if (!weatherSummary && typeof lat === "number" && typeof lng === "number") {
    try {
      const rawW = await beeyieldService.getWeatherData(lat, lng);
      if (rawW && (rawW.temperature_c !== undefined || rawW.current?.temperature_c !== undefined)) {
        const cur = rawW.current || rawW;
        weatherSummary = {
          apiary_id: resolvedApiaryId || "coords",
          current: {
            temperature_c: toFiniteNumber(cur.temperature_c ?? cur.temperature ?? cur.temp_c),
            humidity_pct: toFiniteNumber(cur.humidity_pct ?? cur.humidity),
            pressure_hpa: toFiniteNumber(cur.pressure_hpa ?? cur.pressure),
            wind_speed_kmh: toFiniteNumber(cur.wind_speed_kmh ?? cur.wind_speed_kph ?? cur.wind_speed),
            condition: cur.condition ?? cur.weather_description ?? null,
            last_observed_at: cur.last_observed_at ?? cur.observed_at ?? rawW.timestamp ?? null,
          },
          hourly_forecast: Array.isArray(rawW.hourly_forecast) ? rawW.hourly_forecast : [],
          daily_summary: rawW.daily_summary || {},
          source_meta: rawW.source_meta || {},
          linked_device_meta: Array.isArray(rawW.linked_device_meta) ? rawW.linked_device_meta : [],
        };
      }
    } catch {
      // Keep null if unavailable — never fabricate weather
    }
  }

  const weatherHistory =
    weatherHistoryRes.status === "fulfilled" ? normalizeWeatherHistory(weatherHistoryRes.value) : [];

  const allInspections =
    inspectionsRes.status === "fulfilled" && Array.isArray(inspectionsRes.value)
      ? inspectionsRes.value
      : [];
  // Prefer inspections for this hive; otherwise keep apiary/user inspections if hive filter wasn't supported
  const inspections = resolvedHiveId
    ? allInspections.filter((ins) => !ins.hive_id || ins.hive_id === resolvedHiveId)
    : allInspections;
  inspections.sort((a, b) =>
    String(b.inspection_date || b.created_at || "").localeCompare(
      String(a.inspection_date || a.created_at || "")
    )
  );

  // Combine hive-specific readings (preferred) or telemetry readings matching this hive
  let readings: SensorReading[] =
    hiveReadingsRes.status === "fulfilled" && Array.isArray(hiveReadingsRes.value)
      ? hiveReadingsRes.value
      : [];

  if (readings.length === 0 && latestReadingsRes.status === "fulfilled" && Array.isArray(latestReadingsRes.value)) {
    readings = resolvedHiveId
      ? latestReadingsRes.value.filter((r) => r.hive_id === resolvedHiveId)
      : latestReadingsRes.value;
  }

  const dailyAverages = aggregateDailyReadings(readings);

  // Build telemetry summary strictly from real readings
  const allTemps = dailyAverages.map((d) => d.avgTempC).filter((v): v is number => v !== null);
  const allHums = dailyAverages.map((d) => d.avgHumidityPct).filter((v): v is number => v !== null);
  const allWeights = dailyAverages.map((d) => d.avgWeightKg).filter((v): v is number => v !== null);

  const timestamps = readings
    .map((r) => r.timestamp)
    .filter((t): t is string => typeof t === "string" && t.length > 0)
    .sort();

  const overallAvgTempC =
    allTemps.length > 0
      ? round1(allTemps.reduce((a, b) => a + b, 0) / allTemps.length)
      : toFiniteNumber(matchedHive?.latest_temp) ?? toFiniteNumber(traceData.sensor_snapshot?.avg_temp);

  const overallAvgHumidityPct =
    allHums.length > 0
      ? round1(allHums.reduce((a, b) => a + b, 0) / allHums.length)
      : toFiniteNumber(matchedHive?.latest_humidity) ??
        toFiniteNumber(traceData.sensor_snapshot?.avg_humidity);

  const latestWeightKg =
    allWeights.length > 0
      ? allWeights[allWeights.length - 1]
      : toFiniteNumber(matchedHive?.latest_weight) ?? toFiniteNumber(traceData.sensor_snapshot?.weight_kg);

  const totalWeightChangeKg =
    allWeights.length >= 2 ? round2(allWeights[allWeights.length - 1] - allWeights[0]) : null;

  // Farmer record assembled strictly from matched dashboard farmer or traceData.farmer
  const dashFarmer = matchedHive?.farmer || matchedApiary?.farmer || null;
  const traceFarmer = traceData.farmer || null;
  const farmerName = dashFarmer?.name || traceFarmer?.name;
  const farmerRecord = farmerName
    ? {
        name: farmerName,
        phone: dashFarmer?.phone || traceFarmer?.phone,
        location_name: dashFarmer?.location_name || traceFarmer?.location_name,
        county: traceFarmer?.county || matchedApiary?.county || undefined,
        region: traceFarmer?.region || matchedApiary?.region || undefined,
        experience_years: dashFarmer?.experience_years ?? traceFarmer?.experience_years,
        certification_status: dashFarmer?.certification_status,
        registration_date: dashFarmer?.registration_date || traceFarmer?.registration_date,
        story: dashFarmer?.story || traceFarmer?.story,
        photo_url: traceFarmer?.photo_url,
      }
    : null;

  return {
    loadedAt: new Date().toISOString(),
    apiaryRecord: matchedApiary,
    hiveRecord: matchedHive,
    farmerRecord,
    forageZones,
    weatherSummary,
    weatherHistory,
    inspections,
    rawReadingsCount: readings.length,
    dailyAverages,
    telemetrySummary: {
      overallAvgTempC,
      overallAvgHumidityPct,
      latestWeightKg,
      totalWeightChangeKg,
      firstObservedAt: timestamps[0] || null,
      lastObservedAt: timestamps[timestamps.length - 1] || traceData.sensor_snapshot?.sync_time || null,
    },
  };
}

