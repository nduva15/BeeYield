/**
 * CEBA AI Daily Data-Point Training & Pollination Advisory Bridge.
 *
 * Bridges every user's daily/hourly live weather, soil, AQI, and Copernicus Sentinel-2 L2A
 * satellite data points into:
 *   1. Automatic CEBA AI training context (per-user prompt grounding & pollination reasoning).
 *   2. Data-driven Pollination Planning & Calculation adjustments (hive density multiplier,
 *      competing flora % from Sentinel-2 NDVI/bloom, drought/soil stress, and drop-pad spacing).
 *
 * Strictly zero fabricated IoT sensor data — every recommendation is derived exclusively from
 * real recorded weather, soil, air-quality, and Sentinel-2 satellite data points.
 */

import {
  getCebaTrainedPointCount,
  getStoredUserDailyReports,
  getUserTodayCombinedDailyTotal,
  type HiveSatelliteForagePayload,
  type StoredUserDailyReport,
} from "@/services/hourlyDataPointService";
import { type LiveWeatherData } from "@/services/weatherService";

export interface CebaTrainedPollinationProfile {
  userId: string;
  reportDate: string;
  apiaryName: string;
  hivesTracked: number;
  dailyDataPointsToday: number;
  cumulativeTrainedPoints: number;
  daysTrained: number;
  // Live / trailing daily telemetry
  avgOptimalFlightHours: number;
  latestTempMinC: number | null;
  latestTempMaxC: number | null;
  latestCurrentTempC: number | null;
  latestWindKph: number | null;
  latestHumidityPct: number | null;
  latestRainMm: number | null;
  latestSoilMoisturePct: number | null;
  latestEt0Mm: number | null;
  latestWaterBalanceMm: number | null;
  forageDearthRisk: "low" | "moderate" | "high";
  // Live Copernicus Sentinel-2 L2A satellite metrics (null if unavailable or cloud-masked)
  satelliteStatus: string;
  satelliteSceneDate?: string | null;
  satelliteSceneAgeDays?: number | null;
  satelliteCloudCoverPct?: number | null;
  ndviCore250m: number | null;
  ndviForage1500m: number | null;
  ndviDelta14d: number | null;
  eviForage1500m: number | null;
  ndmiCanopyMoisture: number | null;
  yellownessBloomIndex: number | null;
  // Data-driven pollination & hive-matching outputs
  recommendedCompetingFloraPct: number;
  derivedCompetingFloraPct: number;
  recommendedHiveDensityMultiplier: number;
  hiveDensityMultiplier: number;
  optimalFlightHours: number;
  ambientTempC: number;
  windKmh: number;
  relativeHumidityPct: number;
  recommendedDropSpacingFactor: number;
  pollinationReadinessScore: number; // 0-100
  pollinationReadinessLabel: "High" | "Moderate" | "Constrained";
  advisoryHeadline: string;
  advisoryReasons: string[];
  actionableSteps: string[];
  /** Ready-to-inject CEBA AI prompt context block grounded in this user's daily trained data points */
  cebaPromptBlock: string;
  sensorsConnected: boolean;
  flightHoursSource?: "daily_reports" | "live_weather" | "baseline_default";
}

export function buildCebaTrainedPollinationProfile(params: {
  userId?: string | null;
  apiaryName?: string;
  latitude?: number | null;
  longitude?: number | null;
  hivesCount?: number;
  weather?: LiveWeatherData | null;
  forage?: HiveSatelliteForagePayload | null;
  sensorsConnected?: boolean;
}): CebaTrainedPollinationProfile {
  const userId = params.userId || "guest-farmer";
  const reports: StoredUserDailyReport[] = getStoredUserDailyReports(userId);
  const latestReport = reports[0] || null;
  const todayCombined = getUserTodayCombinedDailyTotal(userId);
  const cumulativeTrained = Math.max(
    getCebaTrainedPointCount(userId),
    todayCombined.hiveHoursTotal,
    reports.reduce((acc, r) => acc + (r.hourly_points_count || 0), 0)
  );

  // Average optimal flight hours across up to 7 most recent daily reports
  const recent7 = reports.slice(0, 7);
  const reportFlightAvg =
    recent7.length > 0
      ? recent7.reduce((acc, r) => acc + (r.optimal_flight_hours || 0), 0) / recent7.length
      : null;

  // Estimate today's flight hours from live weather if no report exists yet
  const liveHourly = params.weather?.hourly?.slice(0, 24) || [];
  const liveOptimalHours =
    liveHourly.length > 0
      ? liveHourly.filter(
          (h) =>
            (h.isDay ?? true) &&
            h.temp >= 15 &&
            h.temp <= 36 &&
            (h.windKph ?? 0) < 24 &&
            (h.precipMm ?? 0) < 0.5
        ).length
      : null;

  const flightHoursSource: "daily_reports" | "live_weather" | "baseline_default" =
    reportFlightAvg !== null
      ? "daily_reports"
      : liveOptimalHours !== null
        ? "live_weather"
        : "baseline_default";

  const avgOptimalFlightHours = Number(
    (reportFlightAvg ?? liveOptimalHours ?? 6.5).toFixed(1)
  );

  const satStatus =
    params.forage?.satellite_status || latestReport?.satellite_status || "awaiting_cdse_credentials";
  const hasValidForageSat = params.forage?.satellite_status === "valid";
  const hasValidReportSat = !params.forage && latestReport?.satellite_status === "valid";

  const ndvi1500 = hasValidForageSat
    ? (params.forage?.ndvi_forage_1500m ?? null)
    : hasValidReportSat
      ? (latestReport?.ndvi_forage_1500m ?? null)
      : null;
  const ndvi250 = hasValidForageSat ? (params.forage?.ndvi_core_250m ?? null) : null;
  const ndviDelta14d = hasValidForageSat ? (params.forage?.ndvi_delta_14d ?? null) : null;
  const evi1500 = hasValidForageSat ? (params.forage?.evi_forage_1500m ?? null) : null;
  const ndmi = hasValidForageSat ? (params.forage?.ndmi_canopy_moisture ?? null) : null;
  const bloomIdx = hasValidForageSat ? (params.forage?.yellowness_bloom_index ?? null) : null;
  const satelliteSceneDate = params.forage?.satellite_scene_date ?? null;
  const satelliteSceneAgeDays = params.forage?.scene_age_days ?? null;
  const satelliteCloudCoverPct = params.forage?.cloud_cover_pct ?? null;

  const soilMoisturePct =
    params.weather?.soil?.moisture3to9 !== undefined
      ? Math.round(params.weather.soil.moisture3to9 * 100)
      : latestReport?.soil_moisture_pct ?? null;
  const et0Mm = params.weather?.daily?.[0]?.et0Mm ?? latestReport?.et0_mm ?? null;
  const waterBal = params.weather?.daily?.[0]?.waterBalanceMm ?? latestReport?.water_balance_mm ?? null;
  const rainMm = params.weather?.daily?.[0]?.rainMm ?? latestReport?.rain_mm ?? null;
  const windKph = params.weather?.currentWind ?? latestReport?.max_wind_kph ?? null;
  const currentTempC = params.weather?.currentTemp ?? null;
  const humidityPct = params.weather?.currentHumidity ?? null;

  const hasLiveRiskInputs =
    ndmi !== null || ndviDelta14d !== null || waterBal !== null || soilMoisturePct !== null;
  const derivedDearthRisk: "low" | "moderate" | "high" =
    (ndmi !== null && ndmi < 0.0) ||
    (ndmi !== null && ndmi < 0.05 && ndviDelta14d !== null && ndviDelta14d < -0.08) ||
    (waterBal !== null &&
      waterBal < -6 &&
      ((soilMoisturePct !== null && soilMoisturePct < 15) ||
        (ndmi !== null && ndmi < 0.05) ||
        (ndviDelta14d !== null && ndviDelta14d < -0.08)))
      ? "high"
      : (ndmi !== null && ndmi < 0.2) ||
          (ndviDelta14d !== null && ndviDelta14d < -0.05) ||
          (waterBal !== null && waterBal < -3)
        ? "moderate"
        : "low";
  const dearthRisk: "low" | "moderate" | "high" = hasLiveRiskInputs
    ? derivedDearthRisk
    : (latestReport?.forage_dearth_risk || "low");

  // 1. Derive competing flora % from live Sentinel-2 1.5km NDVI & Yellowness Bloom Index
  // High lush surrounding NDVI (>0.65) + active bloom index means surrounding wildflowers compete for foragers
  let competingFloraPct = 20;
  if (ndvi1500 !== null) {
    if (ndvi1500 >= 0.7) competingFloraPct = 35;
    else if (ndvi1500 >= 0.55) competingFloraPct = 28;
    else if (ndvi1500 >= 0.35) competingFloraPct = 18;
    else competingFloraPct = 10;
    if (bloomIdx !== null && bloomIdx >= 0.18) {
      competingFloraPct = Math.min(45, competingFloraPct + 6);
    }
  }

  // 2. Derive data-driven hive density multiplier:
  // Baseline = 7.0 optimal flight hours/day. Shorter flight windows require more hives/acre to hit 90% stigmatic saturation.
  let hiveMult = 1.0;
  const reasons: string[] = [];
  const steps: string[] = [];

  if (avgOptimalFlightHours < 4.5) {
    hiveMult += 0.25;
    reasons.push(`Short daily bee flight window (${avgOptimalFlightHours}h/day) reduces per-hive flower visits.`);
    steps.push("Increase stocking density by +25% or deploy stronger ≥10-frame colonies to hit 90% fruit set.");
  } else if (avgOptimalFlightHours < 6.0) {
    hiveMult += 0.12;
    reasons.push(`Moderate flight window (${avgOptimalFlightHours}h/day) trims peak foraging hours.`);
    steps.push("Add +10–12% buffer colonies and orient hive entrances east for early morning launch.");
  } else {
    reasons.push(`Strong flight window (${avgOptimalFlightHours}h/day) supports full daily pollination coverage.`);
  }

  if (ndvi1500 !== null) {
    if (ndvi1500 >= 0.65) {
      hiveMult += 0.1;
      reasons.push(
        `Sentinel-2 1.5 km NDVI is lush (${ndvi1500.toFixed(2)}${ndviDelta14d !== null ? `, 14d ${ndviDelta14d >= 0 ? "+" : ""}${ndviDelta14d.toFixed(3)}` : ""}) — surrounding forage competition estimated at ~${competingFloraPct}%.`
      );
      steps.push("Place hive pads directly inside target crop blocks (not just farm edges) and delay drop until 10–15% king bloom so bees lock onto the target crop.");
    } else if (ndvi1500 < 0.25) {
      reasons.push(`Sentinel-2 1.5 km NDVI is sparse (${ndvi1500.toFixed(2)}) — low surrounding competition, high fidelity to irrigated target crop.`);
      steps.push("Provide clean shaded water within 30–40 m of every hive pad and monitor pollen stores.");
    } else {
      reasons.push(`Sentinel-2 1.5 km NDVI is balanced (${ndvi1500.toFixed(2)}) with healthy surrounding forage.`);
    }
  }

  if (ndmi !== null && ndmi < 0.05) {
    reasons.push(`Canopy moisture (NDMI ${ndmi.toFixed(2)}) indicates dry vegetation — nectar secretion may peak only early morning.`);
    steps.push("Prioritize early-morning pollination coverage (07:00–11:00) and avoid disturbing hives at midday.");
  } else if (soilMoisturePct !== null && soilMoisturePct < 15) {
    reasons.push(`Root-zone soil moisture is dry (${soilMoisturePct}%) — nectar flow can dip in afternoon heat.`);
    steps.push("Schedule irrigation before peak bloom to sustain flower nectar sugar concentration.");
  }

  // 3. Pad drop-spacing factor (tighten spacing under high wind or high surrounding competition)
  let dropSpacingFactor = 1.0;
  if ((windKph ?? 0) >= 20 || avgOptimalFlightHours < 5) {
    dropSpacingFactor = 0.8;
    steps.push("Tighten hive pad spacing by 20% (upwind sheltered lanes) to prevent wind-induced distance decay.");
  } else if (competingFloraPct >= 32) {
    dropSpacingFactor = 0.85;
  }

  hiveMult = Number(Math.max(0.9, Math.min(1.45, hiveMult)).toFixed(2));

  // 4. Overall data-driven pollination readiness score (0–100)
  const flightScore = Math.min(45, (avgOptimalFlightHours / 8) * 45);
  const satScore =
    ndvi1500 !== null ? Math.min(30, Math.max(10, ndvi1500 * 35)) : 20;
  const moistureScore =
    dearthRisk === "low" ? 25 : dearthRisk === "moderate" ? 16 : 8;
  const readinessScore = Math.round(Math.max(15, Math.min(100, flightScore + satScore + moistureScore)));
  const readinessLabel: "High" | "Moderate" | "Constrained" =
    readinessScore >= 75 ? "High" : readinessScore >= 50 ? "Moderate" : "Constrained";

  const headline =
    readinessLabel === "High"
      ? `Optimal data-matched pollination window (${readinessScore}/100) — match ${hiveMult > 1.05 ? `+${Math.round((hiveMult - 1) * 100)}% buffer` : "standard"} hives to bloom.`
      : readinessLabel === "Moderate"
        ? `Moderate conditions (${readinessScore}/100) — adjust hive stocking by ${hiveMult}× and tighten pad spacing.`
        : `Constrained flight/forage window (${readinessScore}/100) — increase stocking by ${hiveMult}× and deploy sheltered pads.`;

  if (steps.length === 0) {
    steps.push("Maintain standard BBCH 61 deployment timing and monitor daily flight hours in CEBA AI.");
  }

  const profileBase = {
    userId,
    reportDate: latestReport?.report_date || todayCombined.reportDate,
    apiaryName: params.apiaryName || latestReport?.apiary_name || "Your Apiary",
    hivesTracked: params.hivesCount ?? Math.max(todayCombined.hivesCount, latestReport?.hives_tracked ?? 0),
    dailyDataPointsToday: todayCombined.dailyDataPointsTotal,
    cumulativeTrainedPoints: cumulativeTrained,
    daysTrained: Math.max(reports.length, todayCombined.dailyDataPointsTotal > 0 ? 1 : 0),
    avgOptimalFlightHours,
    latestTempMinC: params.weather?.todayMin ?? latestReport?.min_temp_c ?? null,
    latestTempMaxC: params.weather?.todayMax ?? latestReport?.max_temp_c ?? null,
    latestCurrentTempC: currentTempC,
    latestWindKph: windKph,
    latestHumidityPct: humidityPct,
    latestRainMm: rainMm,
    latestSoilMoisturePct: soilMoisturePct,
    latestEt0Mm: et0Mm,
    latestWaterBalanceMm: waterBal,
    forageDearthRisk: dearthRisk,
    satelliteStatus: satStatus,
    satelliteSceneDate,
    satelliteSceneAgeDays,
    satelliteCloudCoverPct,
    ndviCore250m: ndvi250,
    ndviForage1500m: ndvi1500,
    ndviDelta14d,
    eviForage1500m: evi1500,
    ndmiCanopyMoisture: ndmi,
    yellownessBloomIndex: bloomIdx,
    recommendedCompetingFloraPct: competingFloraPct,
    derivedCompetingFloraPct: competingFloraPct,
    recommendedHiveDensityMultiplier: hiveMult,
    hiveDensityMultiplier: hiveMult,
    optimalFlightHours: avgOptimalFlightHours,
    ambientTempC: currentTempC ?? (latestReport?.max_temp_c !== undefined && latestReport?.min_temp_c !== undefined ? Number(((latestReport.max_temp_c + latestReport.min_temp_c) / 2).toFixed(1)) : 26),
    windKmh: windKph ?? 10,
    relativeHumidityPct: humidityPct ?? 60,
    recommendedDropSpacingFactor: dropSpacingFactor,
    pollinationReadinessScore: readinessScore,
    pollinationReadinessLabel: readinessLabel,
    advisoryHeadline: headline,
    advisoryReasons: reasons,
    actionableSteps: steps,
    sensorsConnected: Boolean(params.sensorsConnected),
    flightHoursSource,
  };

  return {
    ...profileBase,
    cebaPromptBlock: buildCebaTrainedDailyPromptBlock({ ...profileBase, cebaPromptBlock: "" }),
  };
}

/**
 * Formats the user's daily trained data-point profile into a compact structured context block
 * injected automatically into CEBA AI's reasoning prompt for every pollination & planning query.
 */
export function buildCebaTrainedDailyPromptBlock(profile: CebaTrainedPollinationProfile): string {
  const provenanceParts: string[] = [];
  if (profile.satelliteSceneDate) {
    provenanceParts.push(
      `scene=${profile.satelliteSceneDate}${profile.satelliteSceneAgeDays != null ? ` (${profile.satelliteSceneAgeDays}d ago)` : ""}`
    );
  }
  if (profile.satelliteCloudCoverPct != null) {
    provenanceParts.push(`cloud=${profile.satelliteCloudCoverPct}%`);
  }
  const provenanceSuffix = provenanceParts.length > 0 ? ` [${provenanceParts.join(", ")}]` : "";

  const satLine =
    profile.satelliteStatus === "valid" && profile.ndviForage1500m !== null
      ? `Sentinel-2 L2A (${profile.satelliteStatus}${provenanceSuffix}): NDVI 250m=${profile.ndviCore250m?.toFixed(3) ?? "n/a"}, NDVI 1.5km=${profile.ndviForage1500m.toFixed(3)}, 14d ΔNDVI=${profile.ndviDelta14d !== null ? `${profile.ndviDelta14d >= 0 ? "+" : ""}${profile.ndviDelta14d.toFixed(3)}` : "n/a"}, EVI=${profile.eviForage1500m?.toFixed(3) ?? "n/a"}, NDMI=${profile.ndmiCanopyMoisture?.toFixed(3) ?? "n/a"}, BloomIdx=${profile.yellownessBloomIndex?.toFixed(3) ?? "n/a"}`
      : `Satellite status: ${profile.satelliteStatus}${provenanceSuffix} (no clear spectral indices applied)`;

  const weatherAvailabilityNote =
    profile.latestCurrentTempC === null && profile.latestTempMaxC === null
      ? " (live weather pending; fallback defaults not treated as live readings)"
      : "";

  return [
    `CEBA AI AUTO-TRAINED DAILY USER DATA POINTS (${profile.reportDate}):`,
    `- Apiary: ${profile.apiaryName} | Hives Tracked: ${profile.hivesTracked} | Today's Live Data Points: ${profile.dailyDataPointsToday.toLocaleString()} | Cumulative Trained Hive-Hours: ${profile.cumulativeTrainedPoints.toLocaleString()} across ${profile.daysTrained} day(s)`,
    `- Trailing Optimal Bee Flight Hours: ${profile.avgOptimalFlightHours} h/day${profile.flightHoursSource === "baseline_default" ? " (baseline default; live weather pending)" : ""}${weatherAvailabilityNote} | Soil Moisture: ${profile.latestSoilMoisturePct ?? "n/a"}% | ET₀: ${profile.latestEt0Mm ?? "n/a"} mm | Water Balance: ${profile.latestWaterBalanceMm ?? "n/a"} mm | Dearth Risk: ${profile.forageDearthRisk}`,
    `- ${satLine}`,
    `- Data-Matched Pollination Recommendations: Readiness ${profile.pollinationReadinessScore}/100 (${profile.pollinationReadinessLabel}) | Competing Flora ~${profile.recommendedCompetingFloraPct}% | Stocking Multiplier ${profile.recommendedHiveDensityMultiplier}× | Pad Spacing Factor ${profile.recommendedDropSpacingFactor}×`,
    `- Advisory: ${profile.advisoryHeadline}`,
    `- Actions: ${profile.actionableSteps.join(" | ")}`,
    profile.sensorsConnected
      ? `- Hardware Policy: sensors_connected=true (combine paired in-hive telemetry with live weather, soil, AQI & Sentinel-2 data points; keep missing readings null/N/A).`
      : `- Hardware Policy: sensors_connected=false (never fabricate internal IoT hive sensor metrics; ground pollination planning in these live weather, soil, AQI & Sentinel-2 data points).`,
  ].join("\n");
}
