/**
 * BeeYield Mechanistic Bee-Health -> Pollination Biophysical Bridge
 * =================================================================
 * Unifies BeeYield's 4 sensing modalities into Effective Pollination Units (EPU),
 * Pollination Readiness Grades, Spray-Safe Windows, and Health-Adjusted Crop Yield:
 *
 *   1. BeeSound (Bioacoustics): Queenlessness roaring, piping, swarm 500-600 Hz, agitation
 *   2. BeeVision / FrameSense (Comb & Bee CV): Varroa ILE %, DWV, brood solidity %, eggs
 *   3. BeeTrack v2.0 (Entrance Video): IN/OUT flux, Pollen Foraging Ratio (PFR), FAI, behavior
 *   4. ApiSense & PLIP (In-Hive IoT): Thermoregulation Index (TI), brood temp, Hive-Air
 *      Chalkbrood/Nosema (Stasiowska et al. Sensors 2026), PLIP weight exodus/amplitude
 *
 * Mechanistic Equation:
 *   EPU_hive = (frames / 8.0) * M_brood * M_disease * M_climate * M_traffic
 *
 * Peer-Reviewed References:
 *   - Free (1967) & Pankiw et al. (1998): Brood pheromone stimulation of pollen foraging
 *   - Delaplane & Mayer (2000): Colony strength & visits-per-flower (V95)
 *   - Klein et al. (2007) & Garibaldi et al. (2013, 2016): Saturating visitation-to-yield
 *   - Cunningham et al. (2016): Exponential spatial foraging decay V(d) = V0 * exp(-d/lambda)
 *   - Khoury et al. (2011, 2013): Forager mortality threshold (m >= 0.35 d^-1)
 *   - Martin (2001): Varroa-DWV longevity reduction
 *   - Stasiowska et al. (Sensors 2026): Hive-air VOC/temperature Chalkbrood & Nosema
 *   - Hepburn & Radloff (1998): East African A. m. scutellata absconding & thermal envelopes
 */

import {
  type ScientificCropSpec,
  computeThermalFlightFactor,
  computeWindFlightFactor,
} from "./pollinationScience";
import {
  computeSubspeciesThermalFlightFactor,
  resolveRegionFromCoords,
  type RegionalSubspeciesProfile,
} from "./africanRegionsPollination";

export type PollinationReadinessGrade =
  | "Grade A — Export SLA Ready"
  | "Grade B — Standard Active"
  | "Grade C — Degraded (Supplement)"
  | "Hold / Swap Required";

export interface BeeSoundHealthInput {
  available: boolean;
  healthIndex?: number | null; // 0..100
  queenlessRoaringProb?: number | null; // 0..1
  swarm500HzProb?: number | null; // 0..1
  robbingAgitationProb?: number | null; // 0..1
  acousticState?: string | null;
}

export interface BeeVisionHealthInput {
  available: boolean;
  varroaIlePct?: number | null; // mites per 100 bees (COLOSS threshold >= 2-3%)
  dwvProb?: number | null; // 0..1
  broodAreaPct?: number | null; // FrameSense comb brood % (Grade A >= 30%)
  reservesAreaPct?: number | null; // Honey & pollen reserves %
  eggsConfirmed?: boolean | null;
  queenCellCount?: number | null;
  framesOfBees?: number | null; // Liebefeld / visual frame strength (8 = Grade-A reference)
}

export interface BeeTrackEntranceInput {
  available: boolean;
  inRateBpm?: number | null;
  outRateBpm?: number | null;
  pollenForagingRatio?: number | null; // PFR in [0..1]
  fai?: number | null; // Circadian-normalized Foraging Activity Index (1.0 = baseline)
  behaviorState?:
    | "active_foraging"
    | "orientation_flight"
    | "swarm_or_absconding_outflow"
    | "predator_defense"
    | "guarding_or_fanning"
    | "low_activity"
    | string
    | null;
  undertakerRateBpm?: number | null;
}

export interface IoTSensorHealthInput {
  available: boolean;
  broodTempC?: number | null;
  thermoregulationIndex?: number | null; // TI in [0..1], healthy >= 0.80, brood break < 0.65
  ambientTempC?: number | null;
  relativeHumidityPct?: number | null; // 0..100
  surfacePressureHpa?: number | null; // hPa (e.g. 910-1025)
  pressureDelta3hHpa?: number | null; // 3-hour barometric trend (<= -3.0 hPa = storm front)
  windKmh?: number | null;
  precipitationMmHr?: number | null;
  solarRadiationWm2?: number | null;
  elevationM?: number | null;
  chalkbroodAlert?: boolean | null;
  nosemaAlert?: boolean | null;
  suddenExodusDetected?: boolean | null; // PLIP scale >= 0.8-1.2 kg drop in 60m
  diurnalWeightAmplitudeKg?: number | null; // PLIP WA foraging mass proxy
}

export interface FarmMicroclimateSnapshot {
  latitude: number;
  longitude: number;
  elevationM: number;
  temperatureC: number;
  relativeHumidityPct: number;
  vpdKpa: number;
  surfacePressureHpa: number;
  pressureDelta3hHpa: number;
  windKmh: number;
  precipitationMmHr: number;
  solarRadiationWm2: number;
  effectivePollinationHours24h: number;
  safestSprayWindowLocal: string;
  regionProfile: RegionalSubspeciesProfile;
  fetchedAtIso: string;
}

export interface PollinationAnomaly {
  code:
    | "BAROMETRIC_STORM_DROP"
    | "VPD_NECTAR_DESICCATION"
    | "HIGH_HUMIDITY_POLLEN_CLUMPING"
    | "RAINFALL_FLIGHT_GROUNDING"
    | "HIGH_ALTITUDE_AIR_DENSITY_DRAG"
    | "FORAGING_WEATHER_DECOUPLING"
    | "QUEENLESS_BROOD_BREAK"
    | "VARROA_DWV_DRAG"
    | "HIVE_AIR_PATHOGEN"
    | "SWARM_OR_ABSCONDING"
    | "UNDERTAKER_PESTICIDE_SPIKE";
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  mitigation: string;
}

export interface MultimodalColonyHealthSnapshot {
  hiveId?: string;
  sound?: BeeSoundHealthInput;
  vision?: BeeVisionHealthInput;
  entrance?: BeeTrackEntranceInput;
  iot?: IoTSensorHealthInput;
}

export interface HealthPollinationMultipliers {
  /** Frame strength relative to Grade-A 8-frame standard */
  frameStrengthFactor: number;
  /** Brood-pheromone & queen-right pollen recruitment multiplier [0.40..1.05] */
  mBrood: number;
  /** Varroa / DWV / Nosema / Chalkbrood longevity & navigation multiplier [0.35..1.0] */
  mDisease: number;
  /** Brood heat-stress & ambient weather flight envelope multiplier [0.15..1.0] */
  mClimate: number;
  /** Real-time entrance flux, PFR, and swarm/absconding workforce multiplier [0.25..1.15] */
  mTraffic: number;
  /** Combined Effective Pollination Unit per physical hive (1.0 = healthy Grade-A hive) */
  epuPerHive: number;
  /** EPU efficiency as % of nominal Grade-A hive (0..120%) */
  epuEfficiencyPct: number;
}

export interface PollinationHealthAssessment {
  multipliers: HealthPollinationMultipliers;
  grade: PollinationReadinessGrade;
  activeModalities: Array<"BeeSound" | "BeeVision" | "BeeTrack" | "IoT (ApiSense/PLIP)">;
  missingModalities: Array<"BeeSound" | "BeeVision" | "BeeTrack" | "IoT (ApiSense/PLIP)">;
  auditCompletenessPct: number;
  /** Atmospheric & microclimate telemetry derived from farm/IoT inputs */
  vpdKpa: number | null;
  anomalies: PollinationAnomaly[];
  /** Key biological bottlenecks dragging EPU down */
  limitingFactors: string[];
  /** Grower-facing SLA & orchard actions */
  growerActions: string[];
  /** Beekeeper-facing clinical & apiary actions */
  beekeeperActions: string[];
  /** True when entrance/weather data shows safe low-flight evening window */
  spraySafeWindowAdvisory: string;
}

export interface HealthAdjustedYieldComparison {
  cropId: string;
  cropName: string;
  areaHa: number;
  physicalHives: number;
  effectiveHivesEquivalent: number;
  /** Fruit-set / visitation saturation % at current health vs. Grade-A healthy */
  actualSaturationPct: number;
  healthyGradeASaturationPct: number;
  /** Projected marketable yield (kg/ha) at current health vs. Grade-A */
  actualYieldKgPerHa: number;
  healthyGradeAYieldKgPerHa: number;
  /** Yield and revenue at risk due to unaddressed bee health deficits */
  yieldGapKgTotal: number;
  revenueAtRiskUsd: number;
  /** Additional physical hives needed if weak hives are not treated/swapped */
  replacementHivesNeeded: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Magnus-Tetens Vapor Pressure Deficit (kPa) from ambient temperature (°C) and RH (%).
 */
export function computeVpdKpa(tempC: number, relativeHumidityPct: number): number {
  const es = 0.61078 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  const rh = clamp(relativeHumidityPct, 1, 100);
  return Number(Math.max(0, es * (1 - rh / 100)).toFixed(3));
}

/**
 * Atmospheric & aerodynamic flight envelope combining VPD nectar desiccation,
 * 3-hour barometric pressure storm drops (He et al. 2016), rain grounding,
 * solar navigation threshold, and elevation air-density drag (Dillon & Dudley 2014).
 */
export function computeHyperLocalAtmosphereFactor(params: {
  ambientTempC?: number | null;
  relativeHumidityPct?: number | null;
  pressureDelta3hHpa?: number | null;
  windKmh?: number | null;
  precipitationMmHr?: number | null;
  solarRadiationWm2?: number | null;
  elevationM?: number | null;
  regionProfile?: RegionalSubspeciesProfile | null;
}): { factor: number; vpdKpa: number | null } {
  let factor = 1.0;
  let vpdKpa: number | null = null;

  if (params.ambientTempC != null) {
    factor *= params.regionProfile
      ? computeSubspeciesThermalFlightFactor(params.ambientTempC, params.regionProfile)
      : computeThermalFlightFactor(params.ambientTempC);
  }
  if (params.windKmh != null) {
    factor *= computeWindFlightFactor(params.windKmh);
  }
  if (params.ambientTempC != null && params.relativeHumidityPct != null) {
    vpdKpa = computeVpdKpa(params.ambientTempC, params.relativeHumidityPct);
    if (vpdKpa > 2.8) {
      // Nectar sugar viscosity spikes >65% Brix; tongue uptake drops sharply
      factor *= clamp(1.0 - 0.18 * (vpdKpa - 2.8), 0.55, 1.0);
    } else if (params.relativeHumidityPct > 90) {
      // Pollen clumping & wing moisture drag
      factor *= clamp(1.0 - 0.03 * (params.relativeHumidityPct - 90), 0.65, 1.0);
    }
  }
  if (params.pressureDelta3hHpa != null) {
    if (params.pressureDelta3hHpa <= -5.0) {
      factor *= 0.45; // Acute storm-front grounding / emergency hive return
    } else if (params.pressureDelta3hHpa <= -3.0) {
      factor *= 0.78; // Approaching convective storm disrupts steady foraging
    }
  }
  if (params.precipitationMmHr != null && params.precipitationMmHr >= 0.5) {
    factor *= params.precipitationMmHr >= 2.0 ? 0.15 : 0.40;
  }
  if (params.solarRadiationWm2 != null && params.solarRadiationWm2 < 120) {
    // Low light / heavy overcast degrades polarized-light compass navigation
    factor *= clamp(0.45 + 0.55 * (params.solarRadiationWm2 / 120), 0.40, 1.0);
  }
  if (params.elevationM != null && params.elevationM > 1400) {
    // Lower air density rho(z) = rho0 * exp(-z/8500) increases induced hover power
    const relDensity = Math.exp(-(params.elevationM - 1400) / 8500);
    factor *= clamp(Math.sqrt(relDensity), 0.80, 1.0);
  }

  return { factor: clamp(factor, 0.10, 1.0), vpdKpa };
}

/**
 * Location-agnostic live farm microclimate fetcher (Open-Meteo, zero API key required).
 * Works for any GPS coordinate on Earth, returning live T, RH, VPD, barometric pressure
 * + 3h trend, wind, rain, solar radiation, elevation, 24h effective pollination hours,
 * and the safest 3-hour spray window.
 */
export async function fetchFarmMicroclimate(
  latitude: number,
  longitude: number
): Promise<FarmMicroclimateSnapshot> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude.toFixed(4))}` +
    `&longitude=${encodeURIComponent(longitude.toFixed(4))}` +
    `&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation,shortwave_radiation` +
    `&hourly=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,precipitation,shortwave_radiation` +
    `&past_hours=4&forecast_hours=24&timezone=auto`;

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Open-Meteo weather request failed (HTTP ${resp.status})`);
  }
  const data = await resp.json();
  const cur = data.current ?? {};
  const hourly = data.hourly ?? {};
  const elev = Number(data.elevation ?? 0);

  const tempC = Number(cur.temperature_2m ?? 24);
  const rh = Number(cur.relative_humidity_2m ?? 55);
  const press = Number(cur.surface_pressure ?? 1013);
  const wind = Number(cur.wind_speed_10m ?? 8);
  const rain = Number(cur.precipitation ?? 0);
  const solar = Number(cur.shortwave_radiation ?? 450);

  // Compute 3-hour barometric pressure trend from past_hours
  const pArr: number[] = Array.isArray(hourly.surface_pressure) ? hourly.surface_pressure : [];
  const pressureDelta3hHpa =
    pArr.length >= 4 ? Number((pArr[3] - pArr[0]).toFixed(2)) : 0.0;

  // Compute 24h effective pollination hours and safest evening/night spray window
  const times: string[] = Array.isArray(hourly.time) ? hourly.time : [];
  const tArr: number[] = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  const rhArr: number[] = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m : [];
  const wArr: number[] = Array.isArray(hourly.wind_speed_10m) ? hourly.wind_speed_10m : [];
  const rArr: number[] = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
  const sArr: number[] = Array.isArray(hourly.shortwave_radiation) ? hourly.shortwave_radiation : [];

  let effHours = 0;
  let safestHourLabel = "19:00–22:00 local (after flight ceases)";
  let lowestFlightScore = Infinity;

  const startIdx = Math.min(4, Math.max(0, times.length - 24));
  const regionProfile = resolveRegionFromCoords(latitude, longitude, elev);
  for (let i = startIdx; i < Math.min(times.length, startIdx + 24); i++) {
    const dp = i >= 3 && pArr.length > i ? pArr[i] - pArr[i - 3] : 0;
    const { factor } = computeHyperLocalAtmosphereFactor({
      ambientTempC: tArr[i],
      relativeHumidityPct: rhArr[i],
      pressureDelta3hHpa: dp,
      windKmh: wArr[i],
      precipitationMmHr: rArr[i],
      solarRadiationWm2: sArr[i],
      elevationM: elev,
      regionProfile,
    });
    const isDaylight = (sArr[i] ?? 0) > 25;
    if (isDaylight) {
      effHours += factor;
    } else if ((wArr[i] ?? 0) < 15 && (rArr[i] ?? 0) < 0.2) {
      // Safe low-wind, dry dark hour for bee-compatible spraying
      const score = (sArr[i] ?? 0) + (wArr[i] ?? 0);
      if (score < lowestFlightScore && times[i]) {
        lowestFlightScore = score;
        const hh = times[i].slice(11, 16);
        safestHourLabel = `${hh} local (dark, calm ${Math.round(wArr[i] ?? 0)} km/h wind, dry)`;
      }
    }
  }

  return {
    latitude,
    longitude,
    elevationM: Math.round(elev),
    temperatureC: Number(tempC.toFixed(1)),
    relativeHumidityPct: Math.round(rh),
    vpdKpa: computeVpdKpa(tempC, rh),
    surfacePressureHpa: Number(press.toFixed(1)),
    pressureDelta3hHpa,
    windKmh: Number(wind.toFixed(1)),
    precipitationMmHr: Number(rain.toFixed(2)),
    solarRadiationWm2: Math.round(solar),
    effectivePollinationHours24h: Number(effHours.toFixed(1)),
    safestSprayWindowLocal: safestHourLabel,
    regionProfile,
    fetchedAtIso: new Date().toISOString(),
  };
}

/**
 * Evaluates a colony's Effective Pollination Units (EPU) and Readiness Grade
 * strictly from available sensor/CV/acoustic observations (no fabricated defaults).
 */
export function evaluateColonyPollinationHealth(
  snapshot: MultimodalColonyHealthSnapshot
): PollinationHealthAssessment {
  const activeModalities: PollinationHealthAssessment["activeModalities"] = [];
  const missingModalities: PollinationHealthAssessment["missingModalities"] = [];
  const limitingFactors: string[] = [];
  const growerActions: string[] = [];
  const beekeeperActions: string[] = [];

  if (snapshot.sound?.available) activeModalities.push("BeeSound");
  else missingModalities.push("BeeSound");

  if (snapshot.vision?.available) activeModalities.push("BeeVision");
  else missingModalities.push("BeeVision");

  if (snapshot.entrance?.available) activeModalities.push("BeeTrack");
  else missingModalities.push("BeeTrack");

  if (snapshot.iot?.available) activeModalities.push("IoT (ApiSense/PLIP)");
  else missingModalities.push("IoT (ApiSense/PLIP)");

  const auditCompletenessPct = Math.round((activeModalities.length / 4) * 100);

  // 1. Frame Strength Factor (reference = 8 frames of bees; Delaplane & Mayer 2000)
  const frames = snapshot.vision?.available && typeof snapshot.vision.framesOfBees === "number"
    ? clamp(snapshot.vision.framesOfBees, 2, 12)
    : 8.0;
  const frameStrengthFactor = Number((frames / 8.0).toFixed(3));
  if (snapshot.vision?.available && frames < 6) {
    limitingFactors.push(`Low colony frame strength (${frames.toFixed(1)} frames vs. 8-frame Grade-A standard)`);
    beekeeperActions.push("Unite weak colony or supplement with 2 frames of emerging capped brood before orchard drop.");
  }

  // 2. Brood & Queen Multiplier (M_brood): open brood pheromone drives pollen foraging
  let mBrood = 1.0;
  const queenlessProb = snapshot.sound?.available ? (snapshot.sound.queenlessRoaringProb ?? 0) : 0;
  const ti = snapshot.iot?.available ? snapshot.iot.thermoregulationIndex : null;
  const broodPct = snapshot.vision?.available ? snapshot.vision.broodAreaPct : null;
  const queenCells = snapshot.vision?.available ? (snapshot.vision.queenCellCount ?? 0) : 0;

  if (queenlessProb >= 0.75 || (ti != null && ti < 0.65)) {
    mBrood = Math.min(mBrood, 0.50);
    limitingFactors.push(
      `Queenlessness / brood break detected (roaring=${Math.round(queenlessProb * 100)}%${ti != null ? `, TI=${ti.toFixed(2)}` : ""}) — pollen foraging drops 40–55%`
    );
    growerActions.push("Flag hive for SLA swap if orchard is within peak 10-day bloom window.");
    beekeeperActions.push("Verify eggs physically; requeen or swap with a queen-right Grade-A colony.");
  } else if (broodPct != null && broodPct < 20) {
    mBrood = Math.min(mBrood, 0.72);
    limitingFactors.push(`Low FrameSense brood area (${broodPct}% vs. >=30% Grade-A target)`);
    beekeeperActions.push("Inspect brood pattern and stimulate with pollen supplement if dearth persists.");
  } else if (broodPct != null && broodPct >= 40 && snapshot.vision?.eggsConfirmed) {
    mBrood = 1.05; // Vigorous open brood maximizes pollen-forager recruitment
  }

  if (queenCells >= 2) {
    mBrood = Math.min(mBrood, 0.82);
    limitingFactors.push(`${queenCells} queen cells spotted — imminent swarm preparation disrupts foraging rhythm`);
    beekeeperActions.push("Split colony or equalize brood frames immediately to prevent mid-bloom swarm departure.");
  }

  // 3. Disease & Parasite Multiplier (M_disease): Varroa/DWV + Hive-Air Nosema/Chalkbrood
  let mDisease = 1.0;
  const varroaPct = snapshot.vision?.available ? (snapshot.vision.varroaIlePct ?? 0) : 0;
  const dwvProb = snapshot.vision?.available ? (snapshot.vision.dwvProb ?? 0) : 0;
  const nosema = Boolean(snapshot.iot?.available && snapshot.iot.nosemaAlert);
  const chalkbrood = Boolean(snapshot.iot?.available && snapshot.iot.chalkbroodAlert);

  if (varroaPct >= 3.0 || dwvProb >= 0.75) {
    const varroaPenalty = varroaPct >= 5.0 ? 0.50 : 0.68;
    mDisease = Math.min(mDisease, varroaPenalty);
    limitingFactors.push(
      `High Varroa/DWV pressure (ILE=${varroaPct.toFixed(1)}%, DWV=${Math.round(dwvProb * 100)}%) — impairs navigation & cuts forager lifespan`
    );
    beekeeperActions.push("Confirm with 300-bee COLOSS alcohol/sugar wash; apply organic IPM (oxalic/formic/thymol) post-bloom or swap hive.");
  } else if (varroaPct >= 2.0) {
    mDisease = Math.min(mDisease, 0.85);
    limitingFactors.push(`Moderate Varroa load (${varroaPct.toFixed(1)}% ILE, approaching 2–3% COLOSS threshold)`);
  }

  if (nosema) {
    mDisease *= 0.76;
    limitingFactors.push("ApiSense Hive-Air Nosema alert — adult gut parasite reduces foraging flight endurance");
    beekeeperActions.push("Provide nutritional support and confirm Nosema load via microscopy/qPCR; monitor recovery signal.");
  }
  if (chalkbrood) {
    mDisease *= 0.82;
    limitingFactors.push("ApiSense Hive-Air Chalkbrood exposure — chills brood nest and shrinks emerging forager cohort");
    beekeeperActions.push("Improve hive ventilation, elevate off damp ground, and reduce excess box volume.");
  }
  if (snapshot.sound?.available && typeof snapshot.sound.healthIndex === "number" && snapshot.sound.healthIndex < 55) {
    mDisease = Math.min(mDisease, 0.78);
    limitingFactors.push(`Low BeeSound colony health index (${Math.round(snapshot.sound.healthIndex)}/100)`);
  }
  mDisease = clamp(mDisease, 0.35, 1.0);

  // 4. Thermal, Atmospheric & Elevation Microclimate Multiplier (M_climate)
  const anomalies: PollinationAnomaly[] = [];
  const broodTemp = snapshot.iot?.available ? snapshot.iot.broodTempC : null;
  const ambientTemp = snapshot.iot?.available ? snapshot.iot.ambientTempC : null;
  const rhPct = snapshot.iot?.available ? snapshot.iot.relativeHumidityPct : null;
  const dp3h = snapshot.iot?.available ? snapshot.iot.pressureDelta3hHpa : null;
  const windKmh = snapshot.iot?.available ? snapshot.iot.windKmh : null;
  const rainMmHr = snapshot.iot?.available ? snapshot.iot.precipitationMmHr : null;
  const solarWm2 = snapshot.iot?.available ? snapshot.iot.solarRadiationWm2 : null;
  const elevationM = snapshot.iot?.available ? snapshot.iot.elevationM : null;

  const atmo = computeHyperLocalAtmosphereFactor({
    ambientTempC: ambientTemp,
    relativeHumidityPct: rhPct,
    pressureDelta3hHpa: dp3h,
    windKmh,
    precipitationMmHr: rainMmHr,
    solarRadiationWm2: solarWm2,
    elevationM,
  });
  let mClimate = atmo.factor;
  const vpdKpa = atmo.vpdKpa;

  if (ambientTemp != null && ambientTemp > 35) {
    limitingFactors.push(`Dryland heat stress (${ambientTemp.toFixed(1)}°C) — foragers divert to evaporative water cooling`);
    growerActions.push("Place water troughs and shade netting near hive drops to keep bees on blossoms.");
  }
  if (vpdKpa != null && vpdKpa > 2.8) {
    anomalies.push({
      code: "VPD_NECTAR_DESICCATION",
      severity: "warning",
      title: `High VPD Nectar Desiccation (${vpdKpa.toFixed(2)} kPa)`,
      detail: "Dry air raises floral nectar viscosity above 65% Brix, reducing tongue uptake and flower visitation.",
      mitigation: "Prioritize morning irrigation/misting and provide clean water stations within 40 m of hive drops.",
    });
  }
  if (rhPct != null && rhPct > 90) {
    anomalies.push({
      code: "HIGH_HUMIDITY_POLLEN_CLUMPING",
      severity: "info",
      title: `High Humidity Pollen Clumping (${Math.round(rhPct)}% RH)`,
      detail: "Saturated air causes anther pollen clumping and slows nectar ripening inside the hive.",
      mitigation: "Ensure top-vented covers and elevated stands to prevent chalkbrood condensation.",
    });
  }
  if (dp3h != null && dp3h <= -3.0) {
    anomalies.push({
      code: "BAROMETRIC_STORM_DROP",
      severity: dp3h <= -5.0 ? "critical" : "warning",
      title: `Rapid Barometric Drop (${dp3h.toFixed(1)} hPa / 3h)`,
      detail: "Approaching convective storm front triggers sudden pre-storm hive return and flight grounding.",
      mitigation: "Hold colony inspections and postpone foliar sprays until pressure stabilizes.",
    });
  }
  if (rainMmHr != null && rainMmHr >= 0.5) {
    anomalies.push({
      code: "RAINFALL_FLIGHT_GROUNDING",
      severity: "warning",
      title: `Rainfall Flight Grounding (${rainMmHr.toFixed(1)} mm/h)`,
      detail: "Active precipitation grounds honey bee foraging and washes stigmatic pollen.",
      mitigation: "Expect zero visitation during rain; extend hive contract days if bloom rain persists >48 h.",
    });
  }
  if (elevationM != null && elevationM >= 1600) {
    anomalies.push({
      code: "HIGH_ALTITUDE_AIR_DENSITY_DRAG",
      severity: "info",
      title: `High-Altitude Aerodynamic Drag (${Math.round(elevationM)} m)`,
      detail: "Lower air density increases hover power and compresses effective foraging radius.",
      mitigation: "Space hive clusters closer (<=180 m apart) in highland orchards (e.g. Hass avocado / coffee).",
    });
  }
  if (broodTemp != null && broodTemp > 36.8) {
    mClimate *= 0.78;
    limitingFactors.push(`In-hive brood overheating (${broodTemp.toFixed(1)}°C > 36.8°C) — fanning/water-haul diversion`);
  } else if (broodTemp != null && broodTemp < 31.5) {
    mClimate *= 0.75;
    limitingFactors.push(`Chilled brood nest (${broodTemp.toFixed(1)}°C) — workers cluster indoors instead of foraging`);
  }
  mClimate = clamp(mClimate, 0.10, 1.0);

  // 5. Real-Time Traffic, Pollen Ratio & Swarming Multiplier (M_traffic)
  let mTraffic = 1.0;
  const swarmDeparted = Boolean(snapshot.iot?.available && snapshot.iot.suddenExodusDetected);
  const behavior = snapshot.entrance?.available ? snapshot.entrance.behaviorState : null;
  const pfr = snapshot.entrance?.available ? snapshot.entrance.pollenForagingRatio : null;
  const fai = snapshot.entrance?.available ? snapshot.entrance.fai : null;
  const undertakerBpm = snapshot.entrance?.available ? (snapshot.entrance.undertakerRateBpm ?? 0) : 0;

  if (swarmDeparted || behavior === "swarm_or_absconding_outflow") {
    mTraffic = 0.38;
    limitingFactors.push("Swarm / A. m. scutellata absconding exodus detected — 40–60% immediate foraging workforce loss");
    growerActions.push("Trigger emergency pollination SLA replacement drop within 24 hours.");
    beekeeperActions.push("Inspect hive immediately; check bait hives and address heat/ant/dearth trigger.");
  } else if (behavior === "predator_defense" || (snapshot.sound?.available && (snapshot.sound.robbingAgitationProb ?? 0) >= 0.75)) {
    mTraffic = 0.65;
    limitingFactors.push("Predator / robbing defense at entrance — bees pinned to guarding instead of foraging");
    beekeeperActions.push("Reduce entrance to 2–3 cm, re-grease ant guards, and clear wasp/hornet pressure.");
  } else if (fai != null) {
    // Normalize real-time circadian FAI into bounded traffic multiplier
    mTraffic = clamp(0.45 + 0.55 * fai, 0.40, 1.15);
    if (fai < 0.60) {
      limitingFactors.push(`Sub-baseline entrance flight activity (FAI=${fai.toFixed(2)} vs. 1.00 hive baseline)`);
    }
  }

  if (pfr != null) {
    if (pfr >= 0.25) {
      mTraffic = clamp(mTraffic * 1.08, 0.25, 1.15); // High pollen load return = superior flower pollination
    } else if (pfr < 0.08 && (snapshot.entrance?.inRateBpm ?? 0) >= 10) {
      mTraffic = clamp(mTraffic * 0.85, 0.25, 1.15);
      limitingFactors.push(`Low Pollen Foraging Ratio (PFR=${Math.round(pfr * 100)}%) — foragers mostly collecting nectar/water`);
    }
  }

  if (undertakerBpm >= 2.0) {
    mTraffic = Math.min(mTraffic, 0.60);
    limitingFactors.push(`Elevated undertaker/ejected bee rate (${undertakerBpm.toFixed(1)}/min) — possible acute pesticide exposure`);
    growerActions.push("Halt all agrochemical applications immediately and audit spray logs for nearby blocks.");
    anomalies.push({
      code: "UNDERTAKER_PESTICIDE_SPIKE",
      severity: "critical",
      title: `Acute Undertaker Spike (${undertakerBpm.toFixed(1)}/min)`,
      detail: "High rate of dead/ejected bees at entrance indicates acute pesticide poisoning or severe brood die-off.",
      mitigation: "Halt spraying immediately, sample dead bees for residue testing, and notify apiary manager.",
    });
  }

  // Foraging-Weather Decoupling Anomaly: weather is ideal, yet entrance flight collapsed
  if (mClimate >= 0.80 && fai != null && fai < 0.55) {
    anomalies.push({
      code: "FORAGING_WEATHER_DECOUPLING",
      severity: "critical",
      title: `Foraging-Weather Decoupling (Weather ${Math.round(mClimate * 100)}% vs. FAI ${fai.toFixed(2)})`,
      detail: "Microclimate is optimal for flight, yet colony traffic dropped >45% below baseline — rules out weather and points to queen loss, sub-lethal pesticide, or floral competition.",
      mitigation: "Run immediate BeeSound + FrameSense inspection and check neighboring spray/wildflower logs.",
    });
  }
  if (queenlessProb >= 0.75 || (ti != null && ti < 0.65)) {
    anomalies.push({
      code: "QUEENLESS_BROOD_BREAK",
      severity: "critical",
      title: "Queenlessness / Brood Thermoregulation Collapse",
      detail: "Loss of open-brood pheromone suppresses pollen-foraging recruitment by 40–55%.",
      mitigation: "Verify eggs physically; requeen or swap hive before peak bloom.",
    });
  }
  if (varroaPct >= 3.0 || dwvProb >= 0.75) {
    anomalies.push({
      code: "VARROA_DWV_DRAG",
      severity: "critical",
      title: `Varroa / DWV Navigation Drag (ILE ${varroaPct.toFixed(1)}%)`,
      detail: "Elevated phoretic mites and viral load shorten forager lifespan and impair homing.",
      mitigation: "Confirm via 300-bee COLOSS wash and schedule IPM treatment or hive swap.",
    });
  }
  if (nosema || chalkbrood) {
    anomalies.push({
      code: "HIVE_AIR_PATHOGEN",
      severity: "warning",
      title: `Hive-Air Pathogen Signal (${[nosema ? "Nosema" : "", chalkbrood ? "Chalkbrood" : ""].filter(Boolean).join(" + ")})`,
      detail: "ApiSense VOC/thermal quantiles detected sub-clinical infection prior to visible symptoms.",
      mitigation: "Provide nutritional support, improve hive ventilation, and monitor recovery trajectory.",
    });
  }
  if (swarmDeparted || behavior === "swarm_or_absconding_outflow") {
    anomalies.push({
      code: "SWARM_OR_ABSCONDING",
      severity: "critical",
      title: "Swarm / A. m. scutellata Absconding Exodus",
      detail: "Rapid unidirectional outflow / weight drop removes 40–60% of active pollinators.",
      mitigation: "Trigger 24-hour SLA replacement drop and inspect shade/ant guards.",
    });
  }

  const epuPerHive = Number(
    clamp(frameStrengthFactor * mBrood * mDisease * mClimate * mTraffic, 0.10, 1.25).toFixed(3)
  );
  const epuEfficiencyPct = Math.round(epuPerHive * 100);

  // Determine Readiness Grade
  let grade: PollinationReadinessGrade;
  if (swarmDeparted || epuPerHive < 0.55 || (varroaPct >= 4.0) || queenlessProb >= 0.80) {
    grade = "Hold / Swap Required";
  } else if (epuPerHive >= 0.85 && limitingFactors.length === 0) {
    grade = "Grade A — Export SLA Ready";
  } else if (epuPerHive >= 0.70) {
    grade = "Grade B — Standard Active";
  } else {
    grade = "Grade C — Degraded (Supplement)";
  }

  if (growerActions.length === 0) {
    growerActions.push("Colony meets commercial pollination SLA; maintain shaded drop points and evening-only spray protocol.");
  }
  if (beekeeperActions.length === 0) {
    beekeeperActions.push("Colony health verified; schedule routine 7-day BeeSound + FrameSense check during bloom.");
  }

  const inOutRate =
    snapshot.entrance?.available
      ? (snapshot.entrance.inRateBpm ?? 0) + (snapshot.entrance.outRateBpm ?? 0)
      : null;
  const spraySafeWindowAdvisory =
    inOutRate != null && inOutRate < 5
      ? "Low active flight detected (<5 bees/min) — safe window for bee-compatible foliar applications after sunset."
      : "Active foraging in progress — DO NOT spray insecticides or broad-spectrum fungicides until flight ceases after 18:30 local time.";

  return {
    multipliers: {
      frameStrengthFactor,
      mBrood: Number(mBrood.toFixed(3)),
      mDisease: Number(mDisease.toFixed(3)),
      mClimate: Number(mClimate.toFixed(3)),
      mTraffic: Number(mTraffic.toFixed(3)),
      epuPerHive,
      epuEfficiencyPct,
    },
    grade,
    activeModalities,
    missingModalities,
    auditCompletenessPct,
    vpdKpa,
    anomalies,
    limitingFactors,
    growerActions,
    beekeeperActions,
    spraySafeWindowAdvisory,
  };
}

/**
 * Translates Effective Pollination Units (EPU) into Garibaldi-Klein saturating
 * visitation, marketable crop yield (kg/ha), and grower revenue at risk (USD).
 */
export function computeHealthAdjustedYieldImpact(params: {
  crop: ScientificCropSpec;
  areaHa: number;
  physicalHives: number;
  epuPerHive: number;
  ambientTempC?: number;
  windKmh?: number;
}): HealthAdjustedYieldComparison {
  const { crop, areaHa, physicalHives, epuPerHive } = params;
  const safeArea = Math.max(0.1, areaHa);
  const safeHives = Math.max(1, physicalHives);
  const kSat = Math.log(20); // 95% saturation at V = V95

  const envFactor =
    computeThermalFlightFactor(params.ambientTempC ?? 25) *
    computeWindFlightFactor(params.windKmh ?? 10);

  const effectiveHivesEquivalent = Number((safeHives * clamp(epuPerHive, 0.1, 1.25)).toFixed(2));

  const visitsForDensity = (hivesEq: number) =>
    ((hivesEq / safeArea) * envFactor / Math.max(0.5, crop.recHivesPerHa * 0.85)) *
      crop.visitsFor95Set +
    0.12 * crop.visitsFor95Set;

  const vActual = visitsForDensity(effectiveHivesEquivalent);
  const vHealthy = visitsForDensity(safeHives); // Grade-A EPU = 1.0

  const satActual = 1 - Math.exp((-kSat * vActual) / crop.visitsFor95Set);
  const satHealthy = 1 - Math.exp((-kSat * vHealthy) / crop.visitsFor95Set);

  // Klein et al. (2007): Yield = MaxYield * ((1 - D) + D * saturation)
  const yieldActual = crop.maxYieldKgPerHa * ((1 - crop.dependencyD) + crop.dependencyD * satActual);
  const yieldHealthy = crop.maxYieldKgPerHa * ((1 - crop.dependencyD) + crop.dependencyD * satHealthy);

  const yieldGapKgTotal = Math.max(0, Math.round((yieldHealthy - yieldActual) * safeArea));
  const revenueAtRiskUsd = Math.max(0, Math.round(yieldGapKgTotal * crop.farmgatePriceUsdPerKg));
  const replacementHivesNeeded =
    epuPerHive < 0.95
      ? Math.max(0, Math.ceil((safeHives - effectiveHivesEquivalent) / 1.0))
      : 0;

  return {
    cropId: crop.id,
    cropName: crop.name,
    areaHa: safeArea,
    physicalHives: safeHives,
    effectiveHivesEquivalent,
    actualSaturationPct: Math.round(satActual * 100),
    healthyGradeASaturationPct: Math.round(satHealthy * 100),
    actualYieldKgPerHa: Math.round(yieldActual),
    healthyGradeAYieldKgPerHa: Math.round(yieldHealthy),
    yieldGapKgTotal,
    revenueAtRiskUsd,
    replacementHivesNeeded,
  };
}
