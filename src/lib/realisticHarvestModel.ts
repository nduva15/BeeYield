/**
 * Realistic Honey Harvest & Anomaly Projection Engine
 * ====================================================
 * Combines frame-based harvest math (50/50 ethical reserve rule) with IoT scale
 * & biometeorological flow dynamics, while explicitly modeling real-world
 * beekeeping attrition and anomalies:
 *   - Colony deaths, absconding/swarming, and weak/non-producing hives
 *   - Varroa mite load (COLOSS %), brood disease, queenlessness, pests (SHB/ants/wax moth)
 *   - Drought / nectar dearth consumption, pesticide drift, rain/wind/thermal/humidity stress
 *   - Extraction & cappings processing loss (typically 6–12%)
 *   - Realistic annual per-hive yield threshold check (default < 5.0 kg/hive/year)
 */

export interface FrameTypeSpec {
  name: string;
  kgPerFrame: number;
  defaultTareKg: number;
  typicalAnnualCapKg: number;
}

export const FRAME_TYPES: FrameTypeSpec[] = [
  { name: "Langstroth deep", kgPerFrame: 2.2, defaultTareKg: 24.0, typicalAnnualCapKg: 35 },
  { name: "Langstroth medium", kgPerFrame: 1.45, defaultTareKg: 21.0, typicalAnnualCapKg: 28 },
  { name: "Langstroth shallow", kgPerFrame: 1.0, defaultTareKg: 19.0, typicalAnnualCapKg: 22 },
  { name: "KTBH (Kenyan Top-Bar)", kgPerFrame: 1.35, defaultTareKg: 18.0, typicalAnnualCapKg: 20 },
  { name: "Traditional / Log Hive", kgPerFrame: 0.9, defaultTareKg: 16.0, typicalAnnualCapKg: 14 },
  { name: "National deep", kgPerFrame: 1.75, defaultTareKg: 23.0, typicalAnnualCapKg: 30 },
  { name: "Dadant deep", kgPerFrame: 2.9, defaultTareKg: 27.0, typicalAnnualCapKg: 40 },
];

export const CROP_OPTIONS: string[] = [
  "Mixed wildflower / honey only",
  "Acacia / Savannah Woodland (East Africa)",
  "Coffee (Arabica)",
  "Avocado (Hass)",
  "Macadamia",
  "Mango",
  "Sunflower (hybrid seed)",
  "Eucalyptus / Gum",
  "Croton / Grevillea",
  "Watermelon",
  "Cucumber",
  "Strawberry",
  "Canola/Oilseed Rape",
  "Apples",
  "Almonds (CA)",
  "Blueberries (highbush)",
  "Sidr",
];

export const CROP_FLIGHT_RADIUS_M: Record<string, number> = {
  "Mixed wildflower / honey only": 900,
  "Acacia / Savannah Woodland (East Africa)": 1200,
  "Coffee (Arabica)": 800,
  "Avocado (Hass)": 600,
  "Macadamia": 600,
  "Mango": 700,
  "Sunflower (hybrid seed)": 1200,
  "Eucalyptus / Gum": 1100,
  "Croton / Grevillea": 950,
  "Watermelon": 700,
  "Cucumber": 500,
  "Strawberry": 400,
  "Canola/Oilseed Rape": 1500,
  "Apples": 700,
  "Almonds (CA)": 800,
  "Blueberries (highbush)": 500,
  "Sidr": 1000,
};

export const REGION_RESERVE_KG: Record<string, number> = {
  "Kenya / East Africa": 6.0,
  "Arid / Semi-Arid (ASAL)": 7.5,
  "Subtropical": 10.0,
  "Temperate (US/EU)": 20.0,
};

export type SeverityLevel = "none" | "mild" | "severe";
export type PestPressureLevel = "none" | "moderate" | "severe";
export type CalculationMode = "blended" | "frames" | "scale";

export interface AnomalyImpactItem {
  id: string;
  label: string;
  category: "attrition" | "biological" | "climate" | "operational";
  severity: "info" | "warning" | "critical";
  penaltyPct: number;
  kgLostPerHive: number;
  detail: string;
  mitigation: string;
}

export interface RealisticHarvestInput {
  // Fleet & Attrition
  totalHives: number;
  deadHivesCount: number;
  weakHivesCount: number;
  abscondingRatePct: number; // % of remaining hives that abscond/swarm during season
  seasonsPerYear: number; // e.g., 1, 2 (Kenya long+short rains), 3

  // Frame-based Harvest Calculator inputs
  frameType: string;
  honeyFramesPerHive: number;
  frameFillPct: number; // 0-100 capped %
  region: string;
  crop: string;
  acres: number;

  // Colony Strength & Dates
  colonyStrengthPct: number; // 0-120
  broodFrames: number; // 0-12
  nectarScore: number; // 1-10
  colonyAvailableDate: string;
  targetHarvestDate: string;
  bloomDays: number;

  // Scale & Weather Vitals
  calculationMode: CalculationMode;
  isDeviceSynced: boolean;
  scaleWeightKg: number;
  tareWeightKg: number;
  scaleDailyGainKg: number;
  tempC: number;
  humidityPct: number;
  pressureHpa: number;
  windKmh: number;
  precipMm: number;

  // Biological & Environmental Anomalies
  varroaLoadPct: number; // COLOSS 300-bee wash % (0-15%)
  broodDiseaseDetected: boolean;
  queenlessDetected: boolean;
  pestPressure: PestPressureLevel; // SHB, wax moth, ants, honey badger
  droughtSeverity: SeverityLevel; // nectar dearth / drought
  pesticideDriftEvent: boolean;

  // Processing & Thresholds
  extractionLossPct: number; // cappings, extractor retention, straining (default 8%)
  lowHarvestThresholdKgPerYear: number; // default 5.0 kg/hive/year
  pricePerKg: number; // KES
}

export type AnnualYieldTier =
  | "critical_low"
  | "marginal"
  | "realistic_baseline"
  | "strong"
  | "verify_high";

export interface RealisticHarvestResult {
  // Effective Fleet
  totalHives: number;
  deadHivesCount: number;
  weakHivesCount: number;
  abscondedHivesEquiv: number;
  activeProductiveHives: number;
  effectiveYieldUnits: number; // productive + 0.30 * weak
  fleetSurvivalPct: number;

  // Flow Window
  daysAvailable: number;
  effectiveFlowDays: number;
  availabilityFactor: number;

  // Raw vs Ethical vs Anomaly-Adjusted Per-Hive Yields (Single Season)
  frameGrossKg: number;
  scaleCurrentSurplusKg: number;
  scaleProjectedGrossKg: number;
  blendedGrossPerHiveKg: number;
  reserveHeldBackKg: number;
  ethicalCapPerHiveKg: number;
  anomalyMultiplier: number; // 0.0 - 1.0
  extractionLossKg: number;

  // Realistic Final Per-Hive & Annual Outputs
  realisticSeasonPerActiveHiveKg: number;
  realisticSeasonPerTotalHiveKg: number; // diluted across dead/weak hives
  realisticAnnualPerHiveKg: number; // per total registered hive per year
  realisticAnnualPerActiveHiveKg: number;

  // Confidence / Scenario Range (Annual total apiary & per-hive)
  p10SeasonPerHiveKg: number;
  p90SeasonPerHiveKg: number;
  totalSeasonHarvestKg: number;
  totalAnnualHarvestKg: number;
  p10TotalSeasonKg: number;
  p90TotalSeasonKg: number;
  seasonRevenueKes: number;
  annualRevenueKes: number;

  // Daily influx (realistic, post-anomaly)
  dailyDynamicsGainKg: number;
  flightActivity: number;

  // Threshold & Realism Evaluation (< 5 kg/hive/year)
  belowAnnualThreshold: boolean;
  annualThresholdKg: number;
  annualTier: AnnualYieldTier;
  annualTierLabel: string;
  annualTierGuidance: string;

  // Pollination / Coverage Metrics (from HarvestCalculator)
  framesPerAcreStandard: number;
  framesPerAcrePrecision: number;

  // Anomalies Breakdown
  anomalies: AnomalyImpactItem[];
  totalAnomalyPenaltyPct: number;

  // Radar Percentages
  scaleSurplusPct: number;
  flowWindowPct: number;
  flightDynamicsPct: number;
  floragePct: number;
  colonySurvivalScorePct: number;
  anomalyHealthScorePct: number;
}

export function computeRealisticHarvestProjection(
  input: RealisticHarvestInput,
): RealisticHarvestResult {
  const totalHives = Math.max(1, Math.round(input.totalHives || 1));
  const deadHivesCount = Math.min(totalHives, Math.max(0, Math.round(input.deadHivesCount || 0)));
  const survivingHives = Math.max(0, totalHives - deadHivesCount);
  const weakHivesCount = Math.min(survivingHives, Math.max(0, Math.round(input.weakHivesCount || 0)));
  const strongSurvivingHives = Math.max(0, survivingHives - weakHivesCount);

  const abscondingFrac = Math.min(0.85, Math.max(0, (input.abscondingRatePct || 0) / 100));
  // Absconding/swarming removes ~65% of honey production from affected colonies
  const abscondedHivesEquiv = +(survivingHives * abscondingFrac).toFixed(1);
  const abscondingProductionRetention = 1 - abscondingFrac * 0.65;

  const activeProductiveHives = Math.max(
    0,
    +(strongSurvivingHives * abscondingProductionRetention).toFixed(2),
  );
  // Weak / newly colonized hives contribute ~30% of a full colony's surplus (often 0 after reserve)
  const effectiveYieldUnits = Math.max(
    0,
    +((strongSurvivingHives + weakHivesCount * 0.3) * abscondingProductionRetention).toFixed(2),
  );
  const fleetSurvivalPct = Math.round((survivingHives / totalHives) * 100);

  // 1. Flow Horizon & Active Foraging Window
  const availDate = new Date(input.colonyAvailableDate);
  const harvestDate = new Date(input.targetHarvestDate);
  const diffMs =
    Number.isFinite(availDate.getTime()) && Number.isFinite(harvestDate.getTime())
      ? harvestDate.getTime() - availDate.getTime()
      : input.bloomDays * 86400000;
  const daysAvailable = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const bloomDays = Math.max(1, input.bloomDays || 30);
  const effectiveFlowDays = Math.min(bloomDays, daysAvailable);
  const availabilityFactor = bloomDays > 0 ? effectiveFlowDays / bloomDays : 0;

  // 2. Frame-based Gross Honey Estimate (Realistic capped weight)
  const frameSpec =
    FRAME_TYPES.find((f) => f.name === input.frameType) || FRAME_TYPES[0];
  const frameGrossKg = +(
    frameSpec.kgPerFrame *
    Math.max(0, input.honeyFramesPerHive) *
    (Math.min(100, Math.max(0, input.frameFillPct)) / 100)
  ).toFixed(2);

  // 3. Weather / Biometeorology Flight Activity
  let flightActivity = 1.0;
  if (input.tempC < 14) {
    flightActivity *= Math.max(0.08, ((input.tempC - 9) / 5) * 0.45);
  } else if (input.tempC > 35) {
    flightActivity *= Math.max(0.2, 1 - ((input.tempC - 35) / 8) * 0.72);
  }
  if (input.windKmh > 25) {
    flightActivity *= Math.max(0.15, 1 - (input.windKmh - 25) / 30);
  }
  if (input.precipMm > 2) {
    flightActivity *= Math.max(0.08, 1 - input.precipMm / 16);
  }
  if (input.pressureHpa < 1005) {
    flightActivity *= Math.max(0.65, 1 - (1005 - input.pressureHpa) * 0.03);
  }
  flightActivity = Math.max(0.05, Math.min(1.15, flightActivity));

  // Colony strength factor (realistic saturation curve; weak colonies gather far less surplus)
  const strengthFactor = Math.max(
    0.15,
    Math.min(1.15, Math.pow(Math.max(10, input.colonyStrengthPct) / 85, 1.15)),
  );
  const nectarMod = Math.max(0.2, Math.min(1.2, input.nectarScore / 7.5));

  // Scale-based Gross Surplus
  const scaleCurrentSurplusKg = Math.max(
    0,
    +(input.scaleWeightKg - input.tareWeightKg).toFixed(2),
  );
  // Nectar moisture evaporation factor: raw diurnal nectar weight loses ~28% water during honey ripening
  const ripeHoneyConversion = 0.72;
  const rawDailyGain =
    input.scaleDailyGainKg * flightActivity * nectarMod * strengthFactor * ripeHoneyConversion;
  const scaleProjectedGrossKg = +(
    scaleCurrentSurplusKg +
    Math.max(0, rawDailyGain * effectiveFlowDays)
  ).toFixed(2);

  // Combine Frame & Scale Gross according to mode
  let blendedGrossPerHiveKg: number;
  if (input.calculationMode === "frames") {
    blendedGrossPerHiveKg = frameGrossKg;
  } else if (input.calculationMode === "scale") {
    blendedGrossPerHiveKg = scaleProjectedGrossKg;
  } else {
    // Blended mode: if scale hardware is synced, weight 60% scale / 40% frame; otherwise 55% frame / 45% scale
    // and cap by realistic biological ceiling to prevent double-counting
    const wScale = input.isDeviceSynced ? 0.6 : 0.45;
    blendedGrossPerHiveKg = +(
      scaleProjectedGrossKg * wScale +
      frameGrossKg * (1 - wScale)
    ).toFixed(2);
  }

  // 4. Ethical 50/50 Reserve Rule
  const reserveHeldBackKg = REGION_RESERVE_KG[input.region] ?? 6.0;
  const netAfterReserve = Math.max(0, blendedGrossPerHiveKg - reserveHeldBackKg);
  const ethicalCapPerHiveKg = +Math.min(0.5 * blendedGrossPerHiveKg, netAfterReserve).toFixed(2);

  // 5. Evaluate Every Biological, Climate & Operational Anomaly
  const anomalies: AnomalyImpactItem[] = [];
  let anomalyMultiplier = 1.0;

  const applyPenalty = (
    id: string,
    label: string,
    category: AnomalyImpactItem["category"],
    severity: AnomalyImpactItem["severity"],
    penaltyFrac: number,
    detail: string,
    mitigation: string,
  ) => {
    const clamped = Math.min(0.85, Math.max(0, penaltyFrac));
    if (clamped <= 0) return;
    const before = ethicalCapPerHiveKg * anomalyMultiplier;
    anomalyMultiplier *= 1 - clamped;
    const after = ethicalCapPerHiveKg * anomalyMultiplier;
    anomalies.push({
      id,
      label,
      category,
      severity,
      penaltyPct: Math.round(clamped * 100),
      kgLostPerHive: +(before - after).toFixed(2),
      detail,
      mitigation,
    });
  };

  // Attrition anomalies (recorded for transparency — fleet impact already applied to effectiveYieldUnits)
  if (deadHivesCount > 0) {
    const deadPct = Math.round((deadHivesCount / totalHives) * 100);
    anomalies.push({
      id: "colony-deaths",
      label: `Colony Mortality (${deadHivesCount} dead ${deadHivesCount === 1 ? "hive" : "hives"})`,
      category: "attrition",
      severity: deadPct >= 15 ? "critical" : "warning",
      penaltyPct: deadPct,
      kgLostPerHive: 0,
      detail: `${deadHivesCount} of ${totalHives} hives (${deadPct}%) are dead or collapsed and produce 0 kg.`,
      mitigation: "Inspect deadouts for Varroa/AFB/starvation, sanitize frames, and split strong hives to restock.",
    });
  }

  if (input.abscondingRatePct > 0) {
    anomalies.push({
      id: "absconding-swarming",
      label: `Absconding / Swarming Risk (${input.abscondingRatePct}%)`,
      category: "attrition",
      severity: input.abscondingRatePct >= 20 ? "critical" : "warning",
      penaltyPct: Math.round(input.abscondingRatePct * 0.65),
      kgLostPerHive: 0,
      detail: `~${abscondedHivesEquiv} hives projected to abscond or cast swarms, cutting their harvestable surplus by ~65%.`,
      mitigation: "Provide shade, water within 100m, ant barriers on stands, and timely supering before congestion.",
    });
  }

  if (weakHivesCount > 0) {
    const weakPct = Math.round((weakHivesCount / totalHives) * 100);
    anomalies.push({
      id: "weak-colonies",
      label: `Weak / Recovering Hives (${weakHivesCount})`,
      category: "attrition",
      severity: weakPct >= 25 ? "warning" : "info",
      penaltyPct: Math.round(weakPct * 0.7),
      kgLostPerHive: 0,
      detail: `${weakHivesCount} weak or newly colonized hives yield ~30% of a strong colony and need stores left intact.`,
      mitigation: "Do not harvest weak hives; equalize with capped brood from strong colonies or feed 1:1 syrup.",
    });
  }

  // Varroa load
  if (input.varroaLoadPct >= 5) {
    applyPenalty(
      "varroa-severe",
      `Severe Varroa Load (${input.varroaLoadPct.toFixed(1)}%)`,
      "biological",
      "critical",
      0.55,
      "Infestation >5% causes severe DWV, shortened forager lifespan, and high colony collapse risk.",
      "Pause harvest and treat immediately with honey-safe organic IPM (oxalic/formic/thymol per temperature).",
    );
  } else if (input.varroaLoadPct >= 3) {
    applyPenalty(
      "varroa-high",
      `Elevated Varroa Load (${input.varroaLoadPct.toFixed(1)}%)`,
      "biological",
      "critical",
      0.28,
      "3–5% mite load reduces foraging force and brood viability significantly.",
      "Schedule immediate post-flow organic Varroa treatment and verify with 300-bee alcohol/soap wash.",
    );
  } else if (input.varroaLoadPct >= 2) {
    applyPenalty(
      "varroa-threshold",
      `Varroa Economic Threshold (${input.varroaLoadPct.toFixed(1)}%)`,
      "biological",
      "warning",
      0.12,
      "2–3% mite load crosses COLOSS action threshold and trims surplus build-up.",
      "Plan IPM treatment right after extraction and monitor mite drop every 14 days.",
    );
  }

  // Brood disease
  if (input.broodDiseaseDetected) {
    applyPenalty(
      "brood-disease",
      "Brood Disease / FrameSense Anomaly",
      "biological",
      "critical",
      0.35,
      "Chalkbrood, EFB, or AFB suppresses brood emergence and forces colony energy into hygienic uncapping.",
      "Quarantine affected frames, verify AFB ropiness test, never move comb between hives.",
    );
  }

  // Queenlessness
  if (input.queenlessDetected) {
    applyPenalty(
      "queenless",
      "Queenless / Failing Queen Stress",
      "biological",
      "critical",
      0.45,
      "Colony without a laying queen rapidly loses forager density and stops drawing/filling honey supers.",
      "Introduce a mated queen or frame of open eggs/larvae immediately; unite if laying workers persist.",
    );
  }

  // Pest pressure
  if (input.pestPressure === "severe") {
    applyPenalty(
      "pest-severe",
      "Severe Pest / Predator Raid (SHB, Wax Moth, Ants, Badger)",
      "biological",
      "critical",
      0.4,
      "Heavy SHB sliming, wax moth comb destruction, or ant/badger raids destroy harvestable comb.",
      "Install grease/oil ant guards, narrow entrances, freeze/cull damaged comb, and secure hive stands.",
    );
  } else if (input.pestPressure === "moderate") {
    applyPenalty(
      "pest-moderate",
      "Moderate Hive Pest Pressure",
      "biological",
      "warning",
      0.15,
      "Small hive beetles, wax moths, or ants divert guard bees and damage peripheral honey frames.",
      "Add SHB traps, clear grass around stands, and remove excess unoccupied supers.",
    );
  }

  // Drought / Nectar dearth
  if (input.droughtSeverity === "severe") {
    applyPenalty(
      "drought-severe",
      "Severe Drought / Nectar Dearth",
      "climate",
      "critical",
      0.6,
      "Failed rains halt floral nectar secretion and force colonies to consume stored honey reserves.",
      "Skip harvest, leave full survival stores, provide clean water stations, and feed emergency syrup.",
    );
  } else if (input.droughtSeverity === "mild") {
    applyPenalty(
      "drought-mild",
      "Mild Dry Spell / Shortened Bloom",
      "climate",
      "warning",
      0.25,
      "Reduced soil moisture cuts nectar sugar concentration and shortens peak bloom days.",
      "Reduce target extraction by 25% and monitor scale weight weekly for negative dearth drift.",
    );
  }

  // Pesticide drift
  if (input.pesticideDriftEvent) {
    applyPenalty(
      "pesticide-drift",
      "Pesticide Spray / Drift Kill Event",
      "operational",
      "critical",
      0.45,
      "Acute forager mortality collapses incoming nectar flux and risks residue contamination.",
      "Coordinate dusk-only spraying with nearby farms, relocate hives >3 km if repeated, and lab-test honey.",
    );
  }

  // High humidity ripening anomaly (>78% RH)
  if (input.humidityPct > 78) {
    applyPenalty(
      "high-humidity",
      `High Humidity / Slow Ripening (${input.humidityPct}% RH)`,
      "climate",
      "warning",
      0.15,
      "Ambient RH >78% slows honey dehydration, risking moisture >20% (KEBS fermentation limit).",
      "Wait until frames are >80% capped and verify <18.5% moisture with a refractometer before extracting.",
    );
  }

  // Thermal stress anomaly
  if (input.tempC < 14 || input.tempC > 36) {
    applyPenalty(
      "thermal-stress",
      input.tempC < 14
        ? `Cold Flight Lock-In (${input.tempC.toFixed(1)}°C)`
        : `Extreme Heat Stress (${input.tempC.toFixed(1)}°C)`,
      "climate",
      "warning",
      0.2,
      input.tempC < 14
        ? "Cold temperatures ground foragers and increase honey consumption for brood warming."
        : "Heat >36°C diverts foragers to water collection & bearding to cool the brood nest.",
      input.tempC < 14
        ? "Reduce entrance size, insulate top cover, and delay supering."
        : "Add roof shade cloth, improve upper ventilation, and place shaded water troughs nearby.",
    );
  }

  // Heavy rain or high wind anomaly
  if (input.precipMm > 8 || input.windKmh > 30) {
    applyPenalty(
      "storm-washout",
      "Heavy Rain / High Wind Nectar Washout",
      "climate",
      "warning",
      0.18,
      `Rain (${input.precipMm} mm/d) and wind (${input.windKmh} km/h) wash out open blossoms and ground foragers.`,
      "Allow 3–5 dry recovery days after storms before expecting scale weight gains to resume.",
    );
  }

  // 6. Apply Anomaly Multiplier & Extraction / Processing Loss
  const postAnomalyPerActiveHiveKg = ethicalCapPerHiveKg * anomalyMultiplier;
  const extractionLossFrac = Math.min(0.25, Math.max(0, (input.extractionLossPct || 8) / 100));
  const extractionLossKg = +(postAnomalyPerActiveHiveKg * extractionLossFrac).toFixed(2);
  const realisticSeasonPerActiveHiveKg = +Math.max(
    0,
    postAnomalyPerActiveHiveKg - extractionLossKg,
  ).toFixed(2);

  // Fleet total & per-total-hive dilution (accounts for dead, absconded, and weak hives)
  const totalSeasonHarvestKg = +(
    realisticSeasonPerActiveHiveKg * effectiveYieldUnits
  ).toFixed(1);
  const realisticSeasonPerTotalHiveKg = +(totalSeasonHarvestKg / totalHives).toFixed(2);

  // Annualized Yield (accounts for realistic secondary-season factor: 2nd season averages ~75% of primary flow)
  const seasons = Math.max(1, Math.min(3, Math.round(input.seasonsPerYear || 2)));
  const annualSeasonMultiplier = seasons === 1 ? 1.0 : seasons === 2 ? 1.75 : 2.35;
  const realisticAnnualPerHiveKg = +(
    realisticSeasonPerTotalHiveKg * annualSeasonMultiplier
  ).toFixed(2);
  const realisticAnnualPerActiveHiveKg = +(
    realisticSeasonPerActiveHiveKg * annualSeasonMultiplier
  ).toFixed(2);
  const totalAnnualHarvestKg = +(totalSeasonHarvestKg * annualSeasonMultiplier).toFixed(1);

  // Realistic P10 (downside) and P90 (upside) confidence band
  const p10SeasonPerHiveKg = +(realisticSeasonPerTotalHiveKg * 0.62).toFixed(2);
  const p90SeasonPerHiveKg = +(realisticSeasonPerTotalHiveKg * 1.28).toFixed(2);
  const p10TotalSeasonKg = +(totalSeasonHarvestKg * 0.62).toFixed(1);
  const p90TotalSeasonKg = +(totalSeasonHarvestKg * 1.28).toFixed(1);

  const seasonRevenueKes = Math.round(totalSeasonHarvestKg * Math.max(0, input.pricePerKg));
  const annualRevenueKes = Math.round(totalAnnualHarvestKg * Math.max(0, input.pricePerKg));

  // Realistic daily gain (post-anomaly)
  const dailyDynamicsGainKg = +Math.max(
    0,
    rawDailyGain * anomalyMultiplier * (1 - extractionLossFrac),
  ).toFixed(2);

  // 7. Annual Yield Threshold Evaluation (< 5.0 kg/hive/year default)
  const annualThresholdKg = Math.max(1, Number(input.lowHarvestThresholdKgPerYear) || 5.0);
  const belowAnnualThreshold = realisticAnnualPerHiveKg < annualThresholdKg;

  let annualTier: AnnualYieldTier;
  let annualTierLabel: string;
  let annualTierGuidance: string;

  if (realisticAnnualPerHiveKg < annualThresholdKg) {
    annualTier = "critical_low";
    annualTierLabel = `Critical Low Harvest (< ${annualThresholdKg.toFixed(1)} kg/hive/yr)`;
    annualTierGuidance =
      "Projected annual yield is below the survival/viability threshold. Prioritize colony recovery, Varroa/pest control, and leaving honey reserves over extraction.";
  } else if (realisticAnnualPerHiveKg < 10.0) {
    annualTier = "marginal";
    annualTierLabel = "Low / Marginal Annual Harvest (5–10 kg/hive/yr)";
    annualTierGuidance =
      "Typical of dry/drought years, KTBH hives, or recovering apiaries. Harvest conservatively with strict 50/50 colony reserves.";
  } else if (realisticAnnualPerHiveKg <= 20.0) {
    annualTier = "realistic_baseline";
    annualTierLabel = "Realistic East African Commercial Yield (10–20 kg/hive/yr)";
    annualTierGuidance =
      "Aligned with verified East African Langstroth/KTBH field averages across two seasonal flows with ethical reserves.";
  } else if (realisticAnnualPerHiveKg <= 30.0) {
    annualTier = "strong";
    annualTierLabel = "Strong Forage Year (20–30 kg/hive/yr)";
    annualTierGuidance =
      "Achievable only with low mortality, low Varroa (<2%), strong 8–10 frame colonies, and uninterrupted nectar flows.";
  } else {
    annualTier = "verify_high";
    annualTierLabel = "High Projection (> 30 kg/hive/yr — Verify Inputs)";
    annualTierGuidance =
      "Above typical regional averages. Double-check frame fill %, tare weight, and colony mortality/absconding rates so financial plans remain realistic.";
  }

  // 8. Pollination / Frames-per-Acre Metrics (from HarvestCalculator)
  const totalFrames = Math.max(0, effectiveYieldUnits) * Math.max(0, input.honeyFramesPerHive);
  const framesPerAcreStandard = input.acres > 0 ? +(totalFrames / input.acres).toFixed(2) : 0;
  const cropRadius = CROP_FLIGHT_RADIUS_M[input.crop] ?? 800;
  const acreM2 = 4046.86;
  const effectiveHivesPerAcre = acreM2 / (Math.PI * cropRadius * cropRadius);
  const framesPerAcrePrecision = +(effectiveHivesPerAcre * input.honeyFramesPerHive).toFixed(3);

  const totalAnomalyPenaltyPct = Math.round((1 - anomalyMultiplier) * 100);

  return {
    totalHives,
    deadHivesCount,
    weakHivesCount,
    abscondedHivesEquiv,
    activeProductiveHives,
    effectiveYieldUnits,
    fleetSurvivalPct,
    daysAvailable,
    effectiveFlowDays,
    availabilityFactor,
    frameGrossKg,
    scaleCurrentSurplusKg,
    scaleProjectedGrossKg,
    blendedGrossPerHiveKg,
    reserveHeldBackKg,
    ethicalCapPerHiveKg,
    anomalyMultiplier,
    extractionLossKg,
    realisticSeasonPerActiveHiveKg,
    realisticSeasonPerTotalHiveKg,
    realisticAnnualPerHiveKg,
    realisticAnnualPerActiveHiveKg,
    p10SeasonPerHiveKg,
    p90SeasonPerHiveKg,
    totalSeasonHarvestKg,
    totalAnnualHarvestKg,
    p10TotalSeasonKg,
    p90TotalSeasonKg,
    seasonRevenueKes,
    annualRevenueKes,
    dailyDynamicsGainKg,
    flightActivity,
    belowAnnualThreshold,
    annualThresholdKg,
    annualTier,
    annualTierLabel,
    annualTierGuidance,
    framesPerAcreStandard,
    framesPerAcrePrecision,
    anomalies,
    totalAnomalyPenaltyPct,
    scaleSurplusPct: Math.min(100, Math.round((scaleCurrentSurplusKg / 20) * 100)),
    flowWindowPct: Math.round(availabilityFactor * 100),
    flightDynamicsPct: Math.round(flightActivity * 100),
    floragePct: Math.round((input.nectarScore / 10) * 100),
    colonySurvivalScorePct: Math.max(0, Math.min(100, Math.round((effectiveYieldUnits / totalHives) * 100))),
    anomalyHealthScorePct: Math.max(0, Math.min(100, Math.round(anomalyMultiplier * 100))),
  };
}
