/**
 * BeeYield Site Microclimate, Topography (DEM) & Anomaly Physics Engine
 * =====================================================================
 * Integrates:
 *  1. Copernicus 90m DEM Elevation via Open-Meteo `/v1/elevation` (5-point stencil
 *     at center + N/S/E/W ±150m to compute real Elevation, Slope %, Compass Aspect,
 *     and Landform Class: Valley Frost Basin, Mid-Slope Thermal Belt, Exposed Ridge, Plain).
 *  2. Live Open-Meteo `/v1/forecast`: Temperature, Relative Humidity (RH%),
 *     Vapor Pressure Deficit (VPD kPa), Wind Speed, Wind Gusts, Precipitation.
 *  3. Atmospheric & Pollination Anomaly Detection:
 *     - Heatwave / Pollen Sterility (>=35°C)
 *     - Extreme VPD / Nectar Desiccation (>=2.5 kPa)
 *     - High-Humidity Anther Lockout (>=85% RH)
 *     - Wind-Gust Grounding (>=30 km/h gusts or >=24 km/h sustained, +25% on ridges)
 *     - Cold-Air Drainage / Valley Frost Pocket (valley landform + T_min <= 11°C)
 *     - Rain Washout (>=5 mm)
 */

export type LandformClass =
  | "valley_basin"
  | "mid_slope"
  | "exposed_ridge"
  | "flat_plain";

export interface TopographyProfile {
  elevationM: number;
  slopePct: number;
  slopeDeg: number;
  aspectCardinal: "Flat" | "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
  landform: LandformClass;
  landformLabel: string;
  /** Environmental lapse-rate delta relative to sea level (-6.5°C / 1000m) */
  lapseRateOffsetC: number;
  /** Ridge wind exposure multiplier (1.25 on exposed ridge, 0.85 in sheltered basin) */
  windExposureMultiplier: number;
  /** Cold-air drainage overnight risk */
  coldAirDrainageRisk: "Low" | "Moderate" | "High";
  recommendedEntranceBearing: string;
}

export interface SiteAnomaly {
  code:
    | "heatwave_sterility"
    | "vpd_nectar_desiccation"
    | "high_rh_anther_lock"
    | "wind_gust_grounding"
    | "cold_air_drainage"
    | "rain_washout";
  severity: "warning" | "critical";
  title: string;
  metric: string;
  impact: string;
  mitigation: string;
}

export interface SiteMicroclimateSnapshot {
  latitude: number;
  longitude: number;
  fetchedAt: string;
  source: string;
  temperatureC: number;
  tempMinTodayC: number;
  tempMaxTodayC: number;
  relativeHumidityPct: number;
  vpdKpa: number;
  windKmh: number;
  windGustsKmh: number;
  precipMmToday: number;
  cloudPct: number;
  topography: TopographyProfile;
  anomalies: SiteAnomaly[];
  /** Combined microclimate + topography + VPD efficiency modifier (0.45..1.10) */
  combinedSiteMultiplier: number;
}

/**
 * Magnus-Tetens Vapor Pressure Deficit (kPa) fallback when API VPD is absent.
 */
export function computeVpdKpa(tempC: number, rhPct: number): number {
  const es = 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  const vpd = es * (1 - Math.max(0, Math.min(100, rhPct)) / 100);
  return Number(Math.max(0, vpd).toFixed(2));
}

function aspectFromVector(dzDx: number, dzDy: number, slopePct: number): TopographyProfile["aspectCardinal"] {
  if (slopePct < 1.5) return "Flat";
  // Downhill normal vector (-dzDx east, -dzDy north) -> azimuth clockwise from North
  const rad = Math.atan2(-dzDx, -dzDy);
  const deg = ((rad * 180) / Math.PI + 360) % 360;
  const dirs: TopographyProfile["aspectCardinal"][] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

/**
 * Computes slope, aspect, landform class, and cold-air drainage risk from a 5-point
 * 150m Copernicus DEM elevation stencil: [center, N, S, E, W].
 */
export function deriveTopographyFromStencil(
  elevations: [number, number, number, number, number],
  latitude: number,
): TopographyProfile {
  const [c, n, s, e, w] = elevations;
  const stepM = 150;
  const dzDy = (n - s) / (2 * stepM); // positive = rising North
  const dzDx = (e - w) / (2 * stepM); // positive = rising East
  const grad = Math.sqrt(dzDx * dzDx + dzDy * dzDy);
  const slopePct = Number((grad * 100).toFixed(1));
  const slopeDeg = Number(((Math.atan(grad) * 180) / Math.PI).toFixed(1));
  const aspectCardinal = aspectFromVector(dzDx, dzDy, slopePct);

  const avgNeighbors = (n + s + e + w) / 4;
  const reliefDelta = c - avgNeighbors; // negative = sitting in basin; positive = sitting on ridge

  let landform: LandformClass = "flat_plain";
  let landformLabel = "Flat Plain / Plateau";
  let windExposureMultiplier = 1.0;
  let coldAirDrainageRisk: "Low" | "Moderate" | "High" = "Low";

  if (reliefDelta <= -4.5) {
    landform = "valley_basin";
    landformLabel = "Valley / Cold-Air Basin";
    windExposureMultiplier = 0.85;
    coldAirDrainageRisk = "High";
  } else if (reliefDelta >= 4.5) {
    landform = "exposed_ridge";
    landformLabel = "Exposed Ridge / Crest";
    windExposureMultiplier = 1.25;
    coldAirDrainageRisk = "Low";
  } else if (slopePct >= 4.0) {
    landform = "mid_slope";
    landformLabel = "Mid-Slope Thermal Belt";
    windExposureMultiplier = 1.05;
    coldAirDrainageRisk = "Moderate";
  }

  const lapseRateOffsetC = Number((-(c / 1000) * 6.5).toFixed(1));
  // Equatorial / Southern Hemisphere: East / North-East captures early morning sun; Northern Hemisphere: East / South-East
  const recommendedEntranceBearing =
    latitude <= 0
      ? "East / North-East (75°–105°) — maximizes early morning flight warmth"
      : "East / South-East (100°–130°) — maximizes early morning flight warmth";

  return {
    elevationM: Math.round(c),
    slopePct,
    slopeDeg,
    aspectCardinal,
    landform,
    landformLabel,
    lapseRateOffsetC,
    windExposureMultiplier,
    coldAirDrainageRisk,
    recommendedEntranceBearing,
  };
}

export function detectSiteAnomalies(params: {
  temperatureC: number;
  tempMinTodayC: number;
  tempMaxTodayC: number;
  relativeHumidityPct: number;
  vpdKpa: number;
  windKmh: number;
  windGustsKmh: number;
  precipMmToday: number;
  topography: TopographyProfile;
}): { anomalies: SiteAnomaly[]; combinedSiteMultiplier: number } {
  const {
    temperatureC,
    tempMinTodayC,
    tempMaxTodayC,
    relativeHumidityPct,
    vpdKpa,
    windKmh,
    windGustsKmh,
    precipMmToday,
    topography,
  } = params;

  const anomalies: SiteAnomaly[] = [];
  let mult = 1.0;

  const effectiveWind = windKmh * topography.windExposureMultiplier;
  const effectiveGust = windGustsKmh * topography.windExposureMultiplier;

  // 1. Heatwave / Pollen Sterility Anomaly
  if (tempMaxTodayC >= 35 || temperatureC >= 35) {
    anomalies.push({
      code: "heatwave_sterility",
      severity: tempMaxTodayC >= 38 ? "critical" : "warning",
      title: "Heatwave & Pollen Sterility Anomaly",
      metric: `Peak ${tempMaxTodayC.toFixed(1)}°C (Now ${temperatureC.toFixed(1)}°C)`,
      impact:
        "Extreme heat (>35°C) degrades pollen viability, accelerates stigma aging, and forces honeybees into evaporative hive-cooling / water-foraging mode.",
      mitigation:
        "Place hives under dense canopy shade, keep clean water troughs with floats within 20 m, and add +15–25% strong colonies to cover morning 06:30–10:30 flights.",
    });
    mult *= tempMaxTodayC >= 38 ? 0.72 : 0.85;
  }

  // 2. Extreme Vapor Pressure Deficit (Nectar Desiccation)
  if (vpdKpa >= 2.5) {
    anomalies.push({
      code: "vpd_nectar_desiccation",
      severity: vpdKpa >= 3.2 ? "critical" : "warning",
      title: "High VPD — Rapid Nectar Evaporation",
      metric: `VPD ${vpdKpa.toFixed(2)} kPa (RH ${Math.round(relativeHumidityPct)}%)`,
      impact:
        "Air moisture demand above 2.5 kPa desiccates floral nectar into viscous sugars bees cannot ingest and shortens Effective Pollination Period (EPP).",
      mitigation:
        "Schedule orchard drip/micro-sprinkler irrigation in late evening to stabilize morning humidity and maintain nectar secretion.",
    });
    mult *= vpdKpa >= 3.2 ? 0.78 : 0.88;
  }

  // 3. High Humidity Anther Lockout
  if (relativeHumidityPct >= 85) {
    anomalies.push({
      code: "high_rh_anther_lock",
      severity: relativeHumidityPct >= 92 ? "critical" : "warning",
      title: "High Humidity — Anther Dehiscence Delay",
      metric: `RH ${Math.round(relativeHumidityPct)}% (VPD ${vpdKpa.toFixed(2)} kPa)`,
      impact:
        "Very humid air (>85% RH) delays pollen release from anthers, dilutes nectar °Brix, and dampens floral scent dispersal.",
      mitigation:
        "Expect delayed morning flight until RH drops below 80%; position hives in open sunlit alleys with airflow.",
    });
    mult *= 0.86;
  }

  // 4. Wind Gust / Ridge Exposure Flight Grounding
  if (effectiveGust >= 30 || effectiveWind >= 24) {
    anomalies.push({
      code: "wind_gust_grounding",
      severity: effectiveGust >= 38 || effectiveWind >= 32 ? "critical" : "warning",
      title:
        topography.landform === "exposed_ridge"
          ? "Ridge Wind-Gust Flight Grounding"
          : "High Wind Gusts Restricting Flights",
      metric: `Wind ${effectiveWind.toFixed(0)} km/h · Gusts ${effectiveGust.toFixed(0)} km/h`,
      impact:
        "Gusts ≥30 km/h force honeybees back to the hive and mechanically bruise open blossoms, sharply cutting visits/flower.",
      mitigation:
        "Shelter hive drops behind windbreaks or leeward slopes, orient entrances away from prevailing wind, and increase interior drops.",
    });
    mult *= effectiveGust >= 38 ? 0.65 : 0.82;
  }

  // 5. Cold-Air Drainage / Valley Frost Pocket
  if (
    (topography.landform === "valley_basin" && tempMinTodayC <= 12) ||
    tempMinTodayC <= 8
  ) {
    anomalies.push({
      code: "cold_air_drainage",
      severity: tempMinTodayC <= 7 ? "critical" : "warning",
      title: "Cold-Air Drainage / Valley Chill Risk",
      metric: `Low ${tempMinTodayC.toFixed(1)}°C · ${topography.landformLabel} (${topography.elevationM} m)`,
      impact:
        "Dense cold air pools in low basins overnight, delaying morning honeybee flights (<12°C) and disrupting avocado dichogamy.",
      mitigation:
        "Move hive drops upslope onto the Mid-Slope Thermal Belt (+1.5–3°C warmer nights) and face entrances East for early solar warming.",
    });
    mult *= 0.85;
  }

  // 6. Rain Washout
  if (precipMmToday >= 5) {
    anomalies.push({
      code: "rain_washout",
      severity: precipMmToday >= 15 ? "critical" : "warning",
      title: "Precipitation & Pollen Washout",
      metric: `${precipMmToday.toFixed(1)} mm forecast today`,
      impact:
        "Rain washes pollen off stigmas and halts honeybee flights, compressing effective pollination hours.",
      mitigation:
        "Deploy strong ≥10-frame colonies that can rapidly exploit brief dry clearing windows between showers.",
    });
    mult *= precipMmToday >= 15 ? 0.65 : 0.84;
  }

  // Mid-slope thermal belt slight natural advantage when no anomalies exist
  if (anomalies.length === 0 && topography.landform === "mid_slope") {
    mult = 1.04;
  }

  return {
    anomalies,
    combinedSiteMultiplier: Number(Math.max(0.45, Math.min(1.1, mult)).toFixed(2)),
  };
}

/**
 * Fetches live Open-Meteo Elevation (5-point DEM stencil) + Current/Daily Weather
 * (Temp, RH, VPD, Wind, Gusts, Rain) for exact GPS coordinates.
 */
export async function fetchSiteMicroclimateAndTopography(
  latitude: number,
  longitude: number,
): Promise<SiteMicroclimateSnapshot> {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const dLat = 150 / 111_320; // ~150 m north/south
  const dLng = 150 / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))); // ~150 m east/west

  const elevLats = [lat, lat + dLat, lat - dLat, lat, lat].map((v) => v.toFixed(5)).join(",");
  const elevLngs = [lng, lng, lng, lng + dLng, lng - dLng].map((v) => v.toFixed(5)).join(",");

  const elevUrl = `https://api.open-meteo.com/v1/elevation?latitude=${elevLats}&longitude=${elevLngs}`;
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,cloud_cover,vapour_pressure_deficit` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,windspeed_10m_max,windgusts_10m_max` +
    `&timezone=auto&forecast_days=3`;

  const [elevRes, wxRes] = await Promise.allSettled([fetch(elevUrl), fetch(weatherUrl)]);

  let stencil: [number, number, number, number, number] = [920, 922, 918, 921, 919];
  if (elevRes.status === "fulfilled" && elevRes.value.ok) {
    try {
      const ej = await elevRes.value.json();
      if (Array.isArray(ej?.elevation) && ej.elevation.length >= 5) {
        stencil = [
          Number(ej.elevation[0]) || 0,
          Number(ej.elevation[1]) || 0,
          Number(ej.elevation[2]) || 0,
          Number(ej.elevation[3]) || 0,
          Number(ej.elevation[4]) || 0,
        ];
      }
    } catch {
      // keep default
    }
  }

  let temperatureC = 26.5;
  let tempMinTodayC = 17.0;
  let tempMaxTodayC = 30.0;
  let relativeHumidityPct = 54;
  let vpdKpa = computeVpdKpa(temperatureC, relativeHumidityPct);
  let windKmh = 12;
  let windGustsKmh = 18;
  let precipMmToday = 0;
  let cloudPct = 30;
  let source = "Offline Baseline";

  if (wxRes.status === "fulfilled" && wxRes.value.ok) {
    try {
      const wj = await wxRes.value.json();
      const cur = wj?.current || {};
      const day = wj?.daily || {};
      if (typeof cur.temperature_2m === "number") temperatureC = cur.temperature_2m;
      if (typeof cur.relative_humidity_2m === "number") relativeHumidityPct = cur.relative_humidity_2m;
      if (typeof cur.wind_speed_10m === "number") windKmh = cur.wind_speed_10m;
      if (typeof cur.wind_gusts_10m === "number") windGustsKmh = cur.wind_gusts_10m;
      if (typeof cur.cloud_cover === "number") cloudPct = cur.cloud_cover;
      vpdKpa =
        typeof cur.vapour_pressure_deficit === "number"
          ? Number(cur.vapour_pressure_deficit.toFixed(2))
          : computeVpdKpa(temperatureC, relativeHumidityPct);

      if (Array.isArray(day.temperature_2m_min) && typeof day.temperature_2m_min[0] === "number") {
        tempMinTodayC = day.temperature_2m_min[0];
      }
      if (Array.isArray(day.temperature_2m_max) && typeof day.temperature_2m_max[0] === "number") {
        tempMaxTodayC = day.temperature_2m_max[0];
      }
      if (Array.isArray(day.precipitation_sum) && typeof day.precipitation_sum[0] === "number") {
        precipMmToday = day.precipitation_sum[0];
      }
      if (Array.isArray(day.windgusts_10m_max) && typeof day.windgusts_10m_max[0] === "number") {
        windGustsKmh = Math.max(windGustsKmh, day.windgusts_10m_max[0]);
      }
      source = "Open-Meteo Weather + Copernicus 90m DEM";
    } catch {
      // keep fallback
    }
  }

  const topography = deriveTopographyFromStencil(stencil, lat);
  const { anomalies, combinedSiteMultiplier } = detectSiteAnomalies({
    temperatureC,
    tempMinTodayC,
    tempMaxTodayC,
    relativeHumidityPct,
    vpdKpa,
    windKmh,
    windGustsKmh,
    precipMmToday,
    topography,
  });

  return {
    latitude: lat,
    longitude: lng,
    fetchedAt: new Date().toISOString(),
    source,
    temperatureC: Number(temperatureC.toFixed(1)),
    tempMinTodayC: Number(tempMinTodayC.toFixed(1)),
    tempMaxTodayC: Number(tempMaxTodayC.toFixed(1)),
    relativeHumidityPct: Math.round(relativeHumidityPct),
    vpdKpa,
    windKmh: Number(windKmh.toFixed(1)),
    windGustsKmh: Number(windGustsKmh.toFixed(1)),
    precipMmToday: Number(precipMmToday.toFixed(1)),
    cloudPct: Math.round(cloudPct),
    topography,
    anomalies,
    combinedSiteMultiplier,
  };
}
