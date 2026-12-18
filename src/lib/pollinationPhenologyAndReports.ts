/**
 * BeeYield Unified Bloom Phenology, Bee-Flight Synchronization & Expert Report Engine
 * ===================================================================================
 * Connects Bloom Phenology (GDD + BBCH + Effective Pollination Period),
 * Bee Flight Activity (Vicens & Bosch 2000 BFH), Anisotropic Forage Placement
 * (Cunningham 2016 + Riley 2005), and Yield Proof (Klein 2007 + Garibaldi 2013)
 * into a single synchronized scientific layer shared across all dashboard tools.
 *
 * Key References:
 * - Baskerville & Emin (1969), Ecology 50:514-517 — Growing Degree Days (GDD)
 * - Meier (2001), BBCH Monograph — Standardized floral phenology stages (59-69)
 * - Williams (1965) & Sanzol & Herrero (2001), Sci. Hortic. 90:1-17 —
 *   Effective Pollination Period (EPP = ovule longevity - pollen-tube growth time)
 * - Corbet et al. (1993), Ecol. Entomol. 18:17-30 — Diurnal nectar & foraging overlap
 * - Vicens & Bosch (2000), Environ. Entomol. 29:413-420 — Thermal/wind flight envelope
 */

import { escapeHtml } from "./sanitizeHtml";
import {
  computeFloralCompetitionFactor,
  computeScientificYieldProof,
  computeThermalFlightFactor,
  computeWindFlightFactor,
  getScientificCrop,
  type ScientificCropSpec,
  type YieldProofResult,
} from "./pollinationScience";
import {
  DEMO_MAKUENI_ORCHARD_POLYGON,
  optimizeForagePatternPlacement,
  type ForageOptimizationResult,
} from "./foragePlacementOptimizer";

export type BbchFloralStage = 59 | 61 | 63 | 65 | 67 | 69;

export interface CropPhenologySpec {
  cropId: string;
  baseTempC: number;
  /** GDD required from floral budbreak to BBCH 61 (10% King Bloom) */
  gddToBbch61: number;
  /** GDD span from BBCH 61 to BBCH 65 (Full Bloom) */
  gddToBbch65: number;
  /** GDD span from BBCH 61 to BBCH 69 (End of Bloom) */
  gddToBbch69: number;
  /** Baseline ovule longevity at 20°C (days) — Williams (1965) */
  ovuleLongevityDays20C: number;
  /** Baseline pollen-tube growth time to ovule at 20°C (days) */
  pollenTubeDays20C: number;
  /** Peak diurnal floral receptivity / nectar secretion window (local 24h hours) */
  peakReceptivityStartHour: number;
  peakReceptivityEndHour: number;
  /** East Africa / Kenya typical bloom calendar */
  eastAfricaWindow: string;
  /** Northern Hemisphere / Temperate typical bloom calendar */
  temperateWindow: string;
  /** Optimal hive drop trigger & rationale */
  hiveDropProtocol: string;
}

export const CROP_PHENOLOGY_SPECS: Record<string, CropPhenologySpec> = {
  mango: {
    cropId: "mango",
    baseTempC: 12.0,
    gddToBbch61: 180,
    gddToBbch65: 290,
    gddToBbch69: 430,
    ovuleLongevityDays20C: 2.2,
    pollenTubeDays20C: 0.9,
    peakReceptivityStartHour: 7,
    peakReceptivityEndHour: 12,
    eastAfricaWindow: "Jul–Sep (Main) / Jan–Feb (Off-season)",
    temperateWindow: "Feb–Apr (Subtropical)",
    hiveDropProtocol:
      "Deploy at BBCH 61 (10–15% panicle opening). Morning anthesis peaks 07:00–12:00 before dryland heat >35°C diverts bees to water collection.",
  },
  avocado: {
    cropId: "avocado",
    baseTempC: 10.0,
    gddToBbch61: 210,
    gddToBbch65: 350,
    gddToBbch69: 540,
    ovuleLongevityDays20C: 1.4,
    pollenTubeDays20C: 0.6,
    peakReceptivityStartHour: 10,
    peakReceptivityEndHour: 15,
    eastAfricaWindow: "Aug–Oct (Central/Rift Highlands)",
    temperateWindow: "Mar–May",
    hiveDropProtocol:
      "Deploy at BBCH 61–62 (15% bloom) when Type-A female and Type-B male phases overlap midday (11:00–14:30). Mow competing weeds before drop.",
  },
  citrus: {
    cropId: "citrus",
    baseTempC: 12.5,
    gddToBbch61: 190,
    gddToBbch65: 280,
    gddToBbch69: 400,
    ovuleLongevityDays20C: 3.6,
    pollenTubeDays20C: 1.2,
    peakReceptivityStartHour: 8,
    peakReceptivityEndHour: 15,
    eastAfricaWindow: "Aug–Sep & Mar–Apr (Bimodal rains)",
    temperateWindow: "Mar–May",
    hiveDropProtocol:
      "Deploy at BBCH 61 (10% open blossoms). High nectar sugar (>30° Brix) locks bee fidelity quickly; avoid spraying within 7 days of petal open.",
  },
  macadamia: {
    cropId: "macadamia",
    baseTempC: 10.0,
    gddToBbch61: 200,
    gddToBbch65: 330,
    gddToBbch69: 480,
    ovuleLongevityDays20C: 3.0,
    pollenTubeDays20C: 1.3,
    peakReceptivityStartHour: 8,
    peakReceptivityEndHour: 14,
    eastAfricaWindow: "Jul–Sep (Main flowering) / Jan–Feb",
    temperateWindow: "Aug–Sep (Southern Hemisphere)",
    hiveDropProtocol:
      "Deploy at BBCH 61 (10% raceme opening) with high density (4–6 hives/ha) distributed every 150–200 m to drive inter-cultivar cross-pollination.",
  },
  coffee: {
    cropId: "coffee",
    baseTempC: 11.0,
    gddToBbch61: 110,
    gddToBbch65: 155,
    gddToBbch69: 210,
    ovuleLongevityDays20C: 2.0,
    pollenTubeDays20C: 0.7,
    peakReceptivityStartHour: 7,
    peakReceptivityEndHour: 13,
    eastAfricaWindow: "Oct–Nov & Mar–Apr (7–10 days post-rain trigger)",
    temperateWindow: "Spring post-rain flush",
    hiveDropProtocol:
      "Pre-stage hives at BBCH 59 (white candle bud, 24–48 h before mass opening). Arabica mass bloom lasts only 5–7 days; late delivery misses peak set.",
  },
  sunflower: {
    cropId: "sunflower",
    baseTempC: 8.0,
    gddToBbch61: 260,
    gddToBbch65: 390,
    gddToBbch69: 560,
    ovuleLongevityDays20C: 3.2,
    pollenTubeDays20C: 0.8,
    peakReceptivityStartHour: 8,
    peakReceptivityEndHour: 16,
    eastAfricaWindow: "May–Jun & Nov–Dec",
    temperateWindow: "Jul–Aug",
    hiveDropProtocol:
      "Deploy at BBCH 61 (10–15% ray florets open). Florets open concentrically over 10–14 days; maintain steady foraging through BBCH 65 for full center fill.",
  },
  watermelon: {
    cropId: "watermelon",
    baseTempC: 10.0,
    gddToBbch61: 220,
    gddToBbch65: 380,
    gddToBbch69: 620,
    ovuleLongevityDays20C: 0.65,
    pollenTubeDays20C: 0.25,
    peakReceptivityStartHour: 6,
    peakReceptivityEndHour: 11,
    eastAfricaWindow: "Year-round irrigated (dryland peak Jan–Mar / Aug–Oct)",
    temperateWindow: "Jun–Aug",
    hiveDropProtocol:
      "Deploy at first female flower opening (BBCH 61). Female flowers are receptive ONLY 06:00–11:30 for a single morning and need 8–12 visits to prevent misshapen fruit.",
  },
  almonds: {
    cropId: "almonds",
    baseTempC: 4.5,
    gddToBbch61: 140,
    gddToBbch65: 220,
    gddToBbch69: 340,
    ovuleLongevityDays20C: 3.5,
    pollenTubeDays20C: 1.8,
    peakReceptivityStartHour: 10,
    peakReceptivityEndHour: 16,
    eastAfricaWindow: "N/A (Temperate chill crop)",
    temperateWindow: "Feb 10 – Mar 15",
    hiveDropProtocol:
      "Stage Grade-A (≥8 frame) hives 24 h before BBCH 61 (5–10% bloom) for immediate Nonpareil × pollinizer overlap.",
  },
  apples: {
    cropId: "apples",
    baseTempC: 5.0,
    gddToBbch61: 165,
    gddToBbch65: 250,
    gddToBbch69: 370,
    ovuleLongevityDays20C: 4.0,
    pollenTubeDays20C: 1.9,
    peakReceptivityStartHour: 9,
    peakReceptivityEndHour: 16,
    eastAfricaWindow: "Sep–Oct (High-altitude chill zones)",
    temperateWindow: "Apr 15 – May 10",
    hiveDropProtocol:
      "Deploy at 10–15% King Bloom (BBCH 61). King blossoms produce 70% of Grade-A fruit; eliminate competing dandelions prior to drop.",
  },
  blueberries: {
    cropId: "blueberries",
    baseTempC: 7.0,
    gddToBbch61: 175,
    gddToBbch65: 290,
    gddToBbch69: 440,
    ovuleLongevityDays20C: 4.5,
    pollenTubeDays20C: 1.6,
    peakReceptivityStartHour: 9,
    peakReceptivityEndHour: 16,
    eastAfricaWindow: "Highland tunnel / irrigated blocks",
    temperateWindow: "Apr 01 – May 05",
    hiveDropProtocol:
      "Deploy in two waves: 50% of hives at 10% bloom (BBCH 61) and 50% at 25% bloom (BBCH 63) so naive foragers focus on target cultivars.",
  },
};

export function getCropPhenologySpec(cropIdOrName: string): CropPhenologySpec {
  const crop = getScientificCrop(cropIdOrName);
  return CROP_PHENOLOGY_SPECS[crop.id] ?? CROP_PHENOLOGY_SPECS.mango;
}

export const BBCH_STAGE_META: Record<
  BbchFloralStage,
  { code: string; label: string; openBloomPct: number; receptivityWeight: number; hiveAction: string }
> = {
  59: {
    code: "BBCH 59",
    label: "Balloon / First Petal",
    openBloomPct: 5,
    receptivityWeight: 0.35,
    hiveAction: "Stage hives nearby; finalize weed mowing & 48h spray lock",
  },
  61: {
    code: "BBCH 61",
    label: "Beginning / King Bloom (10–20%)",
    openBloomPct: 15,
    receptivityWeight: 0.88,
    hiveAction: "OPTIMAL HIVE DROP WINDOW — deploy colonies immediately",
  },
  63: {
    code: "BBCH 63",
    label: "Early-Mid Bloom (30–40%)",
    openBloomPct: 35,
    receptivityWeight: 0.96,
    hiveAction: "Deploy wave-2 hives if staggered; verify entrance BPM >= 60",
  },
  65: {
    code: "BBCH 65",
    label: "Full Bloom (50–100%)",
    openBloomPct: 85,
    receptivityWeight: 1.0,
    hiveAction: "Peak pollination — zero daytime sprays, monitor cold spots",
  },
  67: {
    code: "BBCH 67",
    label: "Petal Fall (Fading)",
    openBloomPct: 30,
    receptivityWeight: 0.45,
    hiveAction: "Secondary lateral bloom only; prepare post-bloom hive removal",
  },
  69: {
    code: "BBCH 69",
    label: "End of Flowering",
    openBloomPct: 5,
    receptivityWeight: 0.1,
    hiveAction: "Remove pollination hives before post-bloom insecticide sprays",
  },
};

export interface BloomPhenologyEvaluation {
  crop: ScientificCropSpec;
  phenology: CropPhenologySpec;
  bbchStage: BbchFloralStage;
  stageMeta: (typeof BBCH_STAGE_META)[BbchFloralStage];
  /** Daily GDD accumulated at current ambient temperature */
  dailyGdd: number;
  /** Effective Pollination Period (days) adjusted for temperature (Williams 1965) */
  effectivePollinationPeriodDays: number;
  /** Ovule longevity at current temp (days) */
  ovuleLongevityDays: number;
  /** Pollen-tube growth time to ovule at current temp (days) */
  pollenTubeDays: number;
  /** Effective Bee-Foraging Hours per day overlapping floral receptivity window */
  overlappingBfhHours: number;
  /** Total floral receptivity window hours/day */
  receptivityWindowHours: number;
  /** Phenology × Flight Synchronization Index in [0, 1] */
  syncIndex: number;
  syncStatus: "optimal" | "moderate" | "mismatch_risk";
  /** Estimated yield penalty (%) if hive delivery is delayed past BBCH 61 */
  lateDeploymentPenaltyPct: number;
  /** Actionable phenology prescription */
  prescription: string;
}

/**
 * Evaluates thermal GDD progress, Williams (1965) Effective Pollination Period (EPP),
 * and diurnal overlap between floral stigma receptivity and Vicens & Bosch (2000) bee flight.
 */
export function evaluateBloomPhenologySync(params: {
  cropIdOrName: string;
  bbchStage: BbchFloralStage;
  ambientTempC: number;
  windKmh: number;
  precipMm?: number;
  bloomIntensityPct?: number;
  /** Optional observed daily Bee-Foraging Hours from ActivityForecaster */
  observedDailyBfhHours?: number | null;
}): BloomPhenologyEvaluation {
  const crop = getScientificCrop(params.cropIdOrName);
  const phenology = getCropPhenologySpec(crop.id);
  const stageMeta = BBCH_STAGE_META[params.bbchStage];
  const precipMm = Math.max(0, params.precipMm ?? 0);
  const intensityRatio = Math.min(1.15, Math.max(0.25, (params.bloomIntensityPct ?? 80) / 80));

  const dailyGdd = Math.max(0, params.ambientTempC - phenology.baseTempC);

  // Temperature sensitivity of EPP (Sanzol & Herrero 2001):
  // Higher temp accelerates pollen-tube growth (Q10 ~ 1.8) but shortens ovule viability (Q10 ~ 1.6)
  const deltaT = params.ambientTempC - 20;
  const ovuleLongevityDays = Math.max(
    0.35,
    phenology.ovuleLongevityDays20C * Math.pow(0.955, deltaT)
  );
  const pollenTubeDays = Math.max(
    0.15,
    phenology.pollenTubeDays20C * Math.pow(0.945, deltaT)
  );
  const effectivePollinationPeriodDays = Math.max(
    0.2,
    ovuleLongevityDays - pollenTubeDays
  );

  // Diurnal overlap between floral receptivity hours and bee flight activity
  const startH = phenology.peakReceptivityStartHour;
  const endH = phenology.peakReceptivityEndHour;
  const receptivityWindowHours = Math.max(1, endH - startH);

  const precipFactor = precipMm < 0.1 ? 1.0 : precipMm < 1.0 ? 0.45 : 0.08;
  const windFactor = computeWindFlightFactor(params.windKmh);

  let overlappingBfhHours = 0;
  for (let h = startH; h < endH; h++) {
    // Realistic diurnal temperature swing around daily mean (±4°C peaking at 14:00)
    const hourTemp = params.ambientTempC + 4.0 * Math.sin(((h - 8) / 12) * Math.PI);
    const hourFlight = computeThermalFlightFactor(hourTemp) * windFactor * precipFactor;
    overlappingBfhHours += hourFlight;
  }

  // Blend with observed BFH from ActivityForecaster if available
  if (
    typeof params.observedDailyBfhHours === "number" &&
    Number.isFinite(params.observedDailyBfhHours) &&
    params.observedDailyBfhHours > 0
  ) {
    const scaledObserved = Math.min(
      receptivityWindowHours,
      (params.observedDailyBfhHours / 10) * receptivityWindowHours
    );
    overlappingBfhHours = 0.55 * overlappingBfhHours + 0.45 * scaledObserved;
  }

  const diurnalOverlapRatio = Math.min(1, overlappingBfhHours / receptivityWindowHours);
  const eppAdequacy = Math.min(1, effectivePollinationPeriodDays / Math.max(0.5, crop.flowerReceptivityDays * 0.75));
  const syncIndex = Math.min(
    1,
    Math.max(0.05, diurnalOverlapRatio * (0.65 + 0.35 * eppAdequacy) * Math.min(1, intensityRatio))
  );

  const syncStatus: BloomPhenologyEvaluation["syncStatus"] =
    syncIndex >= 0.75 ? "optimal" : syncIndex >= 0.5 ? "moderate" : "mismatch_risk";

  // Late deployment penalty if arriving after BBCH 61/63
  const lateDeploymentPenaltyPct =
    params.bbchStage <= 61
      ? 0
      : params.bbchStage === 63
      ? Math.round(crop.dependencyD * 14)
      : params.bbchStage === 65
      ? Math.round(crop.dependencyD * 28)
      : Math.round(crop.dependencyD * 55);

  let prescription = phenology.hiveDropProtocol;
  if (syncStatus === "mismatch_risk") {
    if (params.ambientTempC > 34) {
      prescription = `Heat-stress desync (${params.ambientTempC}°C): EPP compressed to ${effectivePollinationPeriodDays.toFixed(1)}d & bees shift to water foraging. Face entrances East (090–115°), shade hives, and place water within 30 m to maximize 06:30–10:30 morning pollination.`;
    } else if (params.windKmh > 20) {
      prescription = `Wind shear (${params.windKmh} km/h) cuts flight overlap to ${overlappingBfhHours.toFixed(1)}/${receptivityWindowHours}h. Deploy hives on leeward/upwind sheltered edges spaced <=${Math.round(crop.decayLambdaM * 0.65)} m apart.`;
    } else if (precipMm >= 1.0) {
      prescription = `Rain suppression (${precipMm} mm/h) restricts flights. Feed 1:1 stimulatory syrup during dry breaks and increase colony density +20% to exploit brief clear windows.`;
    } else {
      prescription = `Low thermal flight overlap (${overlappingBfhHours.toFixed(1)}h). Use strong Grade-A (≥8 frame) colonies facing SE for early morning flight initiation.`;
    }
  }

  return {
    crop,
    phenology,
    bbchStage: params.bbchStage,
    stageMeta,
    dailyGdd: Math.round(dailyGdd * 10) / 10,
    effectivePollinationPeriodDays: Math.round(effectivePollinationPeriodDays * 100) / 100,
    ovuleLongevityDays: Math.round(ovuleLongevityDays * 100) / 100,
    pollenTubeDays: Math.round(pollenTubeDays * 100) / 100,
    overlappingBfhHours: Math.round(overlappingBfhHours * 10) / 10,
    receptivityWindowHours,
    syncIndex: Math.round(syncIndex * 1000) / 1000,
    syncStatus,
    lateDeploymentPenaltyPct,
    prescription,
  };
}

// ===========================================================================
// Shared Cross-Tool Pollination Context (Live Sync across Dashboard Pages)
// ===========================================================================

export interface PrecisePlacementPad {
  id: number;
  lat: number;
  lng: number;
  hivesAllocated: number;
  entranceBearingDeg: number;
  entranceCompass: string;
  localSaturationPct: number;
  rationale?: string;
}

export interface PreciseHivePlacementSnapshot {
  source: "ceba_ai_optimizer" | "manual_gps_map";
  updatedAtIso: string;
  cropId: string;
  cropName: string;
  hectares: number;
  acres: number;
  totalHives: number;
  framesPerHive: number;
  fieldPolygon: Array<{ lat: number; lng: number }>;
  pads: PrecisePlacementPad[];
  meanFieldSaturationPct: number;
  coldSpotPct: number;
  effectiveDecayLambdaM: number;
  windKmh: number;
  windFromDeg: number;
  ambientTempC: number;
  competingFloraPct: number;
}

export interface SharedPollinationContext {
  cropId: string;
  region: string;
  hectares: number;
  hives: number;
  framesPerHive: number;
  ambientTempC: number;
  /** Ambient Relative Humidity (10..100%) for Magnus-Tetens VPD calculation */
  relativeHumidityPct: number;
  /** Local surface barometric pressure (hPa; ~1013 sea level, ~840-940 highlands) */
  surfacePressureHpa: number;
  /** 3-hour barometric pressure trend (hPa/3h; <= -2.5 signals approaching storm front) */
  pressureDelta3hHpa: number;
  windKmh: number;
  windFromDeg: number;
  precipMm: number;
  competingFloraPressure: number; // 0..1
  bbchStage: BbchFloralStage;
  bloomIntensityPct: number;
  hiveCostUsd: number;
  observedBpm: number | null;
  observedDailyBfhHours: number | null;
  /** Effective forage flight radius observed/planned (meters) */
  forageFlightRadiusM: number;
  /** Optional summary from CEBA AI HivePlacementMap run */
  placementMeanSatPct: number | null;
  placementColdSpotPct: number | null;
  placementPadCount: number | null;
  placementEntranceBearingDeg: number | null;
  /** Full non-symmetrical GPS polygon & placed hive pads shared across Planning, Calcs & Precision Builds */
  precisePlacement: PreciseHivePlacementSnapshot | null;
  updatedAtIso: string;
}

const STORAGE_KEY = "beeyield_shared_pollination_ctx_v1";
const SYNC_EVENT = "beeyield:pollination-context-updated";

export const DEFAULT_SHARED_POLLINATION_CONTEXT: SharedPollinationContext = {
  cropId: "mango",
  region: "Makueni County, Kenya",
  hectares: 16.3,
  hives: 48,
  framesPerHive: 8,
  ambientTempC: 29,
  relativeHumidityPct: 58,
  surfacePressureHpa: 938,
  pressureDelta3hHpa: -0.4,
  windKmh: 14,
  windFromDeg: 95,
  precipMm: 0,
  competingFloraPressure: 0.25,
  bbchStage: 61,
  bloomIntensityPct: 82,
  hiveCostUsd: 45,
  observedBpm: 95,
  observedDailyBfhHours: 6.4,
  forageFlightRadiusM: 260,
  placementMeanSatPct: null,
  placementColdSpotPct: null,
  placementPadCount: null,
  placementEntranceBearingDeg: null,
  precisePlacement: null,
  updatedAtIso: new Date().toISOString(),
};

export function loadSharedPollinationContext(): SharedPollinationContext {
  if (typeof window === "undefined") return DEFAULT_SHARED_POLLINATION_CONTEXT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHARED_POLLINATION_CONTEXT;
    const parsed = JSON.parse(raw) as Partial<SharedPollinationContext>;
    return {
      ...DEFAULT_SHARED_POLLINATION_CONTEXT,
      ...parsed,
    };
  } catch {
    return DEFAULT_SHARED_POLLINATION_CONTEXT;
  }
}

export function saveSharedPollinationContext(
  patch: Partial<SharedPollinationContext>
): SharedPollinationContext {
  const next: SharedPollinationContext = {
    ...loadSharedPollinationContext(),
    ...patch,
    updatedAtIso: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: next }));
    } catch {
      // Ignore quota/storage errors in private browsing
    }
  }
  return next;
}

export function subscribePollinationContext(
  listener: (ctx: SharedPollinationContext) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<SharedPollinationContext>).detail;
    listener(detail ?? loadSharedPollinationContext());
  };
  window.addEventListener(SYNC_EVENT, handler);
  return () => window.removeEventListener(SYNC_EVENT, handler);
}

// ===========================================================================
// Expert Scientific Pollination Report Builder & Multi-Format Exporters
// ===========================================================================

export interface YieldImprovementLever {
  id: string;
  title: string;
  category: "Spatial Placement" | "Bloom Timing" | "Colony Strength" | "Floral Competition" | "Microclimate";
  currentState: string;
  targetState: string;
  projectedAdditionalKg: number;
  projectedAdditionalUsd: number;
  scientificBasis: string;
}

export interface ExpertPollinationReport {
  reportId: string;
  generatedAtIso: string;
  context: SharedPollinationContext;
  crop: ScientificCropSpec;
  yieldProof: YieldProofResult;
  phenology: BloomPhenologyEvaluation;
  spatialPlacement: ForageOptimizationResult;
  /** Yield-limiting diagnostic levers sorted by marginal USD impact */
  improvementLevers: YieldImprovementLever[];
  /** Overall Pollination Readiness Score (0..100) */
  readinessScore: number;
  readinessGrade: "A (Optimal)" | "B (Strong)" | "C (Yield-Limited)" | "D (Critical Deficit)";
  citations: string[];
}

export function buildExpertPollinationReport(
  ctx: SharedPollinationContext
): ExpertPollinationReport {
  const crop = getScientificCrop(ctx.cropId);
  const phenology = evaluateBloomPhenologySync({
    cropIdOrName: crop.id,
    bbchStage: ctx.bbchStage,
    ambientTempC: ctx.ambientTempC,
    windKmh: ctx.windKmh,
    precipMm: ctx.precipMm,
    bloomIntensityPct: ctx.bloomIntensityPct,
    observedDailyBfhHours: ctx.observedDailyBfhHours,
  });

  // Run CEBA AI anisotropic forage placement on the user's real drawn polygon when linked
  const activePolygon =
    ctx.precisePlacement && ctx.precisePlacement.fieldPolygon.length >= 3
      ? ctx.precisePlacement.fieldPolygon
      : DEMO_MAKUENI_ORCHARD_POLYGON;

  const rawSpatialPlacement =
    optimizeForagePatternPlacement({
      fieldPolygon: activePolygon,
      cropName: crop.name,
      framesPerHive: ctx.framesPerHive,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      windFromDeg: ctx.windFromDeg,
      competingFloraPct: Math.round(ctx.competingFloraPressure * 100),
    }) ??
    optimizeForagePatternPlacement({
      fieldPolygon: DEMO_MAKUENI_ORCHARD_POLYGON,
      cropName: crop.name,
      framesPerHive: ctx.framesPerHive,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      windFromDeg: ctx.windFromDeg,
      competingFloraPct: Math.round(ctx.competingFloraPressure * 100),
    });

  if (!rawSpatialPlacement) {
    throw new Error("Unable to compute spatial hive placement for pollination report.");
  }
  const spatialPlacement: ForageOptimizationResult = rawSpatialPlacement;

  const spatialCoverageFactor =
    ctx.placementMeanSatPct != null
      ? Math.min(1, Math.max(0.35, ctx.placementMeanSatPct / 100))
      : Math.min(1, Math.max(0.35, spatialPlacement.meanFieldSaturationPct / 100));

  // Couple Bloom × Flight sync into realized pollination efficiency
  const effectiveSpatialAndSync = Math.min(
    1,
    spatialCoverageFactor * (0.7 + 0.3 * phenology.syncIndex)
  );

  const yieldProof = computeScientificYieldProof({
    crop,
    hectares: ctx.hectares,
    hives: ctx.hives,
    framesPerHive: ctx.framesPerHive,
    ambientTempC: ctx.ambientTempC,
    windKmh: ctx.windKmh,
    competingFloraPressure: ctx.competingFloraPressure,
    spatialCoverageFactor: effectiveSpatialAndSync,
    hiveCostUsd: ctx.hiveCostUsd,
  });

  // Compute counterfactual marginal yield levers (what unlocks the most extra kg/ha!)
  const levers: YieldImprovementLever[] = [];

  // Lever 1: Upgrading weak colonies to Grade-A (8-frame)
  if (ctx.framesPerHive < 8) {
    const upgraded = computeScientificYieldProof({
      crop,
      hectares: ctx.hectares,
      hives: ctx.hives,
      framesPerHive: 8,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      competingFloraPressure: ctx.competingFloraPressure,
      spatialCoverageFactor: effectiveSpatialAndSync,
      hiveCostUsd: ctx.hiveCostUsd,
    });
    const extraKg = Math.max(0, Math.round(upgraded.totalYieldGainKg - yieldProof.totalYieldGainKg));
    if (extraKg > 0) {
      levers.push({
        id: "colony_grade",
        title: "Upgrade Colonies to USDA Grade-A (8+ Frames of Bees)",
        category: "Colony Strength",
        currentState: `${ctx.framesPerHive} frames/hive`,
        targetState: "8 frames/hive (≥14,400 adult bees)",
        projectedAdditionalKg: extraKg,
        projectedAdditionalUsd: Math.round(extraKg * crop.farmgatePriceUsdPerKg),
        scientificBasis:
          "Delaplane & Mayer (2000): Forager workforce scales non-linearly with brood/adult frame strength.",
      });
    }
  }

  // Lever 2: Closing stocking density deficit
  if (ctx.hives < yieldProof.optimalHivesFor90Saturation) {
    const stocked = computeScientificYieldProof({
      crop,
      hectares: ctx.hectares,
      hives: yieldProof.optimalHivesFor90Saturation,
      framesPerHive: ctx.framesPerHive,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      competingFloraPressure: ctx.competingFloraPressure,
      spatialCoverageFactor: effectiveSpatialAndSync,
      hiveCostUsd: ctx.hiveCostUsd,
    });
    const extraKg = Math.max(0, Math.round(stocked.totalYieldGainKg - yieldProof.totalYieldGainKg));
    if (extraKg > 0) {
      levers.push({
        id: "stocking_density",
        title: `Add ${yieldProof.optimalHivesFor90Saturation - ctx.hives} Colonies to Reach 90% Stigmatic Saturation`,
        category: "Spatial Placement",
        currentState: `${ctx.hives} hives (${(ctx.hives / Math.max(0.1, ctx.hectares)).toFixed(1)}/ha)`,
        targetState: `${yieldProof.optimalHivesFor90Saturation} hives (${(yieldProof.optimalHivesFor90Saturation / Math.max(0.1, ctx.hectares)).toFixed(1)}/ha)`,
        projectedAdditionalKg: extraKg,
        projectedAdditionalUsd: Math.round(extraKg * crop.farmgatePriceUsdPerKg),
        scientificBasis:
          "Garibaldi et al. (2013, Science): Saturating visitation curve S(v) = 1 - exp(-k*v) reaches 90% set at target stocking.",
      });
    }
  }

  // Lever 3: Eliminating competing weed flora during bloom
  if (ctx.competingFloraPressure > 0.1) {
    const mowed = computeScientificYieldProof({
      crop,
      hectares: ctx.hectares,
      hives: ctx.hives,
      framesPerHive: ctx.framesPerHive,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      competingFloraPressure: 0.05,
      spatialCoverageFactor: effectiveSpatialAndSync,
      hiveCostUsd: ctx.hiveCostUsd,
    });
    const extraKg = Math.max(0, Math.round(mowed.totalYieldGainKg - yieldProof.totalYieldGainKg));
    if (extraKg > 0) {
      levers.push({
        id: "weed_mowing",
        title: "Mow Competing Orchard Floor Weeds 48h Before Hive Drop",
        category: "Floral Competition",
        currentState: `${Math.round(ctx.competingFloraPressure * 100)}% competing flora (η_comp = ${computeFloralCompetitionFactor(crop.nectarAttractiveness, ctx.competingFloraPressure).toFixed(2)})`,
        targetState: "≤5% competing weeds during bloom",
        projectedAdditionalKg: extraKg,
        projectedAdditionalUsd: Math.round(extraKg * crop.farmgatePriceUsdPerKg),
        scientificBasis:
          "Free (1993): Simultaneous high-nectar weeds divert 20–45% of foragers away from lower-nectar tree crops.",
      });
    }
  }

  // Lever 4: CEBA AI Upwind Perimeter + Internal Pad Distribution
  const singleClusterCoverage = 0.62;
  if (spatialCoverageFactor > singleClusterCoverage) {
    const clustered = computeScientificYieldProof({
      crop,
      hectares: ctx.hectares,
      hives: ctx.hives,
      framesPerHive: ctx.framesPerHive,
      ambientTempC: ctx.ambientTempC,
      windKmh: ctx.windKmh,
      competingFloraPressure: ctx.competingFloraPressure,
      spatialCoverageFactor: singleClusterCoverage * (0.7 + 0.3 * phenology.syncIndex),
      hiveCostUsd: ctx.hiveCostUsd,
    });
    const savedKg = Math.max(0, Math.round(yieldProof.totalYieldGainKg - clustered.totalYieldGainKg));
    const primaryBearing = spatialPlacement.pads[0]?.entranceBearingDeg ?? 115;
    levers.push({
      id: "ceba_spatial_advantage",
      title: `CEBA AI Multi-Pad Upwind Placement (${spatialPlacement.pads.length} Pads, Bearing ${primaryBearing}°)`,
      category: "Spatial Placement",
      currentState: "Single edge drop (~62% effective spatial coverage)",
      targetState: `${spatialPlacement.pads.length} distributed pads (${spatialPlacement.meanFieldSaturationPct}% coverage, ${spatialPlacement.coldSpotPct}% cold spots)`,
      projectedAdditionalKg: savedKg,
      projectedAdditionalUsd: Math.round(savedKg * crop.farmgatePriceUsdPerKg),
      scientificBasis:
        "Cunningham et al. (2016, J. Appl. Ecol.) & Riley et al. (2005): Distributed upwind drops eliminate interior exponential decay cold spots.",
    });
  }

  // Lever 5: Bloom timing alignment
  if (phenology.lateDeploymentPenaltyPct > 0) {
    const recoveredKg = Math.round(
      yieldProof.totalYieldGainKg * (phenology.lateDeploymentPenaltyPct / 100)
    );
    levers.push({
      id: "bloom_sync",
      title: "Synchronize Hive Drop to BBCH 61 (10–15% King Bloom)",
      category: "Bloom Timing",
      currentState: `${phenology.stageMeta.code} (${phenology.lateDeploymentPenaltyPct}% king-bloom window missed)`,
      targetState: "BBCH 61 arrival (0% king-bloom loss)",
      projectedAdditionalKg: recoveredKg,
      projectedAdditionalUsd: Math.round(recoveredKg * crop.farmgatePriceUsdPerKg),
      scientificBasis:
        "Williams (1965) & Sanzol & Herrero (2001): King blossoms have finite EPP and generate the highest-grade fruit.",
    });
  }

  levers.sort((a, b) => b.projectedAdditionalUsd - a.projectedAdditionalUsd);

  const readinessScore = Math.round(
    Math.min(
      100,
      Math.max(
        0,
        yieldProof.stigmaticSaturation * 45 +
          phenology.syncIndex * 25 +
          (spatialPlacement.meanFieldSaturationPct / 100) * 20 +
          Math.min(1, ctx.framesPerHive / 8) * 10
      )
    )
  );

  const readinessGrade: ExpertPollinationReport["readinessGrade"] =
    readinessScore >= 85
      ? "A (Optimal)"
      : readinessScore >= 70
      ? "B (Strong)"
      : readinessScore >= 52
      ? "C (Yield-Limited)"
      : "D (Critical Deficit)";

  return {
    reportId: `BY-POL-${crop.id.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
    generatedAtIso: new Date().toISOString(),
    context: ctx,
    crop,
    yieldProof,
    phenology,
    spatialPlacement,
    improvementLevers: levers,
    readinessScore,
    readinessGrade,
    citations: [
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313 — Crop pollination dependency (D)",
      "Garibaldi et al. (2013, Science 339:1608; 2016, Science 351:388) — Saturating visitation-to-yield response",
      "Cunningham et al. (2016), J. Appl. Ecol. 53:350–359 — Exponential spatial foraging decay V(d)",
      "Delaplane & Mayer (2000), Crop Pollination by Bees — Colony strength & V95 thresholds",
      "Vicens & Bosch (2000), Environ. Entomol. 29:413–420 — Thermal & wind flight envelopes",
      "Williams (1965) & Sanzol & Herrero (2001), Sci. Hortic. 90:1–17 — Effective Pollination Period (EPP)",
      "Riley et al. (2005), Nature 435:205–207 — Upwind odor-plume & waggle-dance flight orientation",
    ],
  };
}

export interface ExportReportExtras {
  vpdKpa?: number;
  certificateId?: string;
  complianceStatus?: string;
  colonyGrade?: string;
  deliveredBeeHoursPerHaDay?: number;
  targetBeeHoursPerHaDay?: number;
  qualityPackoutScore?: number;
  realizedYieldKgPerHa?: number;
  yieldComponents?: Array<{ label: string; value: string; target: string; explanation: string }>;
  attributions?: Array<{ driver: string; currentReading: string; kgLostTotal: number; usdLostTotal: number; recoveryAction: string }>;
}

export function exportExpertReportCsv(
  report: ExpertPollinationReport,
  extras?: ExportReportExtras
): string {
  const rows: string[][] = [
    ["BeeYield Expert Scientific Pollination Audit Report"],
    ["Report ID", report.reportId, "Generated At", report.generatedAtIso],
    ...(extras?.certificateId
      ? [["Verification Certificate", extras.certificateId, "Compliance Status", extras.complianceStatus ?? ""]]
      : []),
    ["Crop", `${report.crop.name} (${report.crop.scientificName})`, "Region", report.context.region],
    ["Area (ha)", String(report.context.hectares), "Deployed Hives", String(report.context.hives)],
    ["Colony Strength", `${report.context.framesPerHive} frames/hive (${extras?.colonyGrade ?? "Grade A/B"})`, "Readiness Score", `${report.readinessScore}/100 (${report.readinessGrade})`],
    ["Microclimate", `${report.context.ambientTempC}C | ${report.context.relativeHumidityPct ?? 58}% RH | VPD ${extras?.vpdKpa?.toFixed(2) ?? "—"} kPa | ${report.context.surfacePressureHpa ?? 940} hPa (d3h ${report.context.pressureDelta3hHpa ?? 0})`, "Wind / Forage Reach", `${report.context.windKmh} km/h | ${report.context.forageFlightRadiusM ?? 260} m`],
    ...(extras?.deliveredBeeHoursPerHaDay != null
      ? [["Delivered Bee-Hours/ha/day", `${extras.deliveredBeeHoursPerHaDay} / ${extras.targetBeeHoursPerHaDay ?? "—"}`, "Export Packout Score", `${extras.qualityPackoutScore ?? "—"}/100`]]
      : []),
    ["Bloom Stage", `${report.phenology.stageMeta.code} - ${report.phenology.stageMeta.label}`, "EPP (days)", String(report.phenology.effectivePollinationPeriodDays)],
    ["Bloom-Flight Sync", `${Math.round(report.phenology.syncIndex * 100)}%`, "Overlapping BFH/day", `${report.phenology.overlappingBfhHours} h`],
    ["Stigmatic Saturation", `${Math.round(report.yieldProof.stigmaticSaturation * 100)}%`, "Realized Visits/Flower", String(report.yieldProof.realizedVisitsPerFlower)],
    ["Yield Lift vs Unpollinated", `+${report.yieldProof.yieldLiftPct}% (95% CI: +${report.yieldProof.yieldLiftLowPct}% to +${report.yieldProof.yieldLiftHighPct}%)`, "Total Yield Gain (kg)", String(report.yieldProof.totalYieldGainKg)],
    ["Gross Revenue Lift (USD)", `$${report.yieldProof.grossRevenueLiftUsd}`, "Net ROI Ratio", `${report.yieldProof.netRoiRatio}x`],
    ...(extras?.yieldComponents?.length
      ? [
          [],
          ["Crop-Specific Commercial Yield Components"],
          ["Component", "Realized", "Target", "Mechanism"],
          ...extras.yieldComponents.map((c) => [c.label, c.value, c.target, c.explanation]),
        ]
      : []),
    ...(extras?.attributions?.length
      ? [
          [],
          ["Weather & Forage Yield-Loss Attribution"],
          ["Driver", "Reading", "Loss (kg)", "Loss (USD)", "Recovery Action"],
          ...extras.attributions.map((a) => [
            a.driver,
            a.currentReading,
            String(a.kgLostTotal),
            String(a.usdLostTotal),
            a.recoveryAction,
          ]),
        ]
      : []),
    [],
    ["CEBA AI Optimal Hive Pad GPS Coordinates"],
    ["Pad Label", "Latitude", "Longitude", "Hives Assigned", "Entrance Bearing (deg)", "Local Saturation %"],
    ...report.spatialPlacement.pads.map((p) => [
      `Pad #${p.id}`,
      p.lat.toFixed(6),
      p.lng.toFixed(6),
      String(p.hivesAllocated),
      `${p.entranceBearingDeg}° ${p.entranceCompass}`,
      `${p.localSaturationPct}%`,
    ]),
    [],
    ["Yield Improvement Levers (Ranked by Economic Impact)"],
    ["Lever", "Category", "Current", "Target", "Extra Yield (kg)", "Extra Value (USD)", "Scientific Basis"],
    ...report.improvementLevers.map((l) => [
      l.title,
      l.category,
      l.currentState,
      l.targetState,
      String(l.projectedAdditionalKg),
      String(l.projectedAdditionalUsd),
      l.scientificBasis,
    ]),
  ];

  return rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

export function exportExpertReportHtml(
  report: ExpertPollinationReport,
  extras?: ExportReportExtras
): string {
  const padRows = report.spatialPlacement.pads
    .map(
      (p) =>
        `<tr><td>Pad #${escapeHtml(p.id)}</td><td>${escapeHtml(p.lat.toFixed(5))}, ${escapeHtml(p.lng.toFixed(5))}</td><td>${escapeHtml(p.hivesAllocated)}</td><td>${escapeHtml(p.entranceBearingDeg)}° (${escapeHtml(p.entranceCompass)})</td><td>${escapeHtml(p.localSaturationPct)}%</td></tr>`
    )
    .join("");
  const leverRows = report.improvementLevers
    .map(
      (l) =>
        `<tr><td><strong>${escapeHtml(l.title)}</strong><br/><small>${escapeHtml(l.scientificBasis)}</small></td><td>${escapeHtml(l.currentState)} → ${escapeHtml(l.targetState)}</td><td>+${escapeHtml(l.projectedAdditionalKg.toLocaleString())} kg</td><td>+$${escapeHtml(l.projectedAdditionalUsd.toLocaleString())}</td></tr>`
    )
    .join("");
  const compRows = (extras?.yieldComponents ?? [])
    .map(
      (c) =>
        `<tr><td><strong>${escapeHtml(c.label)}</strong></td><td>${escapeHtml(c.value)}</td><td>${escapeHtml(c.target)}</td><td>${escapeHtml(c.explanation)}</td></tr>`
    )
    .join("");
  const attrRows = (extras?.attributions ?? [])
    .map(
      (a) =>
        `<tr><td><strong>${escapeHtml(a.driver)}</strong><br/><small>${escapeHtml(a.currentReading)}</small></td><td>-${escapeHtml(a.kgLostTotal.toLocaleString())} kg</td><td>-$${escapeHtml(a.usdLostTotal.toLocaleString())}</td><td>${escapeHtml(a.recoveryAction)}</td></tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>BeeYield Expert Pollination Report — ${escapeHtml(report.crop.name)} (${escapeHtml(report.reportId)})</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; max-width: 960px; margin: 24px auto; padding: 0 20px; line-height: 1.5; }
  h1, h2, h3 { color: #064e3b; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #10b981; padding-bottom: 12px; margin-bottom: 20px; }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #ecfdf5; color: #065f46; font-weight: 700; font-size: 12px; border: 1px solid #a7f3d0; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; background: #f9fafb; }
  .card .k { font-size: 11px; text-transform: uppercase; color: #6b7280; font-weight: 600; }
  .card .v { font-size: 20px; font-weight: 800; color: #111827; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; }
  th { background: #f3f4f6; font-weight: 700; }
  .note { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px; font-size: 13px; margin: 12px 0; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;">BeeYield Expert Pollination & Yield Proof Report</h1>
      <p style="margin:4px 0 0;color:#4b5563;">${escapeHtml(report.crop.name)} (<em>${escapeHtml(report.crop.scientificName)}</em>) · ${escapeHtml(report.context.region)} · ${escapeHtml(report.context.hectares)} ha</p>
    </div>
    <div style="text-align:right;">
      <div class="badge">Readiness: ${escapeHtml(report.readinessScore)}/100 · ${escapeHtml(report.readinessGrade)}</div>
      <div style="font-size:11px;color:#6b7280;margin-top:6px;">ID: ${escapeHtml(report.reportId)}<br/>${escapeHtml(new Date(report.generatedAtIso).toLocaleString())}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card"><div class="k">Projected Yield Lift</div><div class="v">+${escapeHtml(report.yieldProof.yieldLiftPct)}%</div><div style="font-size:11px;color:#6b7280;">95% CI: +${escapeHtml(report.yieldProof.yieldLiftLowPct)}% to +${escapeHtml(report.yieldProof.yieldLiftHighPct)}%</div></div>
    <div class="card"><div class="k">Incremental Harvest</div><div class="v">+${escapeHtml(report.yieldProof.totalYieldGainKg.toLocaleString())} kg</div><div style="font-size:11px;color:#6b7280;">+$${escapeHtml(report.yieldProof.grossRevenueLiftUsd.toLocaleString())} gross</div></div>
    <div class="card"><div class="k">Stigmatic Saturation</div><div class="v">${escapeHtml(Math.round(report.yieldProof.stigmaticSaturation * 100))}%</div><div style="font-size:11px;color:#6b7280;">${escapeHtml(report.yieldProof.realizedVisitsPerFlower)} / ${escapeHtml(report.crop.visitsFor95Set)} visits/flw</div></div>
    <div class="card"><div class="k">Bloom × Flight Sync</div><div class="v">${escapeHtml(Math.round(report.phenology.syncIndex * 100))}%</div><div style="font-size:11px;color:#6b7280;">${escapeHtml(report.phenology.overlappingBfhHours)}h BFH · EPP ${escapeHtml(report.phenology.effectivePollinationPeriodDays)}d</div></div>
  </div>

  <h2>1. Bloom Phenology & Effective Pollination Period (EPP) Audit</h2>
  ${
    extras?.certificateId
      ? `<div class="note" style="background:#ecfdf5;border-color:#a7f3d0;"><strong>Grower Pollination Verification Certificate (${escapeHtml(extras.certificateId)}):</strong> ${escapeHtml(extras.complianceStatus)} · Delivered <strong>${escapeHtml(extras.deliveredBeeHoursPerHaDay)} / ${escapeHtml(extras.targetBeeHoursPerHaDay)} Bee-Hours/ha/day</strong> · ${escapeHtml(extras.colonyGrade)} · Export Packout Score: <strong>${escapeHtml(extras.qualityPackoutScore)}/100</strong> · Microclimate: ${escapeHtml(report.context.ambientTempC)}°C, ${escapeHtml(report.context.relativeHumidityPct ?? 58)}% RH (VPD ${escapeHtml(extras.vpdKpa?.toFixed(2) ?? "—")} kPa), ${escapeHtml(report.context.surfacePressureHpa ?? 940)} hPa (Δ3h ${escapeHtml(report.context.pressureDelta3hHpa ?? 0)} hPa).</div>`
      : ""
  }
  ${
    compRows
      ? `<h2>1B. ${escapeHtml(report.crop.name)} Commercial Yield Components & Weather/Forage Attribution</h2>
  <table><thead><tr><th>Commercial Component</th><th>Realized</th><th>Target</th><th>Physiological Basis</th></tr></thead><tbody>${compRows}</tbody></table>
  <table><thead><tr><th>Weather / Forage Driver</th><th>Loss (kg)</th><th>Loss (USD)</th><th>Crop-Specific Recovery Action</th></tr></thead><tbody>${attrRows}</tbody></table>`
      : ""
  }
  <p><strong>Current Stage:</strong> ${escapeHtml(report.phenology.stageMeta.code)} (${escapeHtml(report.phenology.stageMeta.label)}) · <strong>Daily GDD:</strong> ${escapeHtml(report.phenology.dailyGdd)} °C·d (T<sub>base</sub> ${escapeHtml(report.phenology.phenology.baseTempC)}°C) · <strong>EPP:</strong> ${escapeHtml(report.phenology.effectivePollinationPeriodDays)} days (Ovule ${escapeHtml(report.phenology.ovuleLongevityDays)}d − Pollen tube ${escapeHtml(report.phenology.pollenTubeDays)}d).</p>
  <div class="note"><strong>Agronomic Prescription:</strong> ${escapeHtml(report.phenology.prescription)}</div>

  <h2>2. CEBA AI Anisotropic Forage-Pattern Placement Plan</h2>
  <p><strong>Spatial Coverage:</strong> ${escapeHtml(report.spatialPlacement.meanFieldSaturationPct)}% mean saturation · <strong>Cold Spots (&lt;75%):</strong> ${escapeHtml(report.spatialPlacement.coldSpotPct)}% · <strong>Effective Decay λ<sub>eff</sub>:</strong> ${escapeHtml(report.spatialPlacement.effectiveDecayLambdaM)} m · <strong>Wind:</strong> ${escapeHtml(report.context.windKmh)} km/h from ${escapeHtml(report.context.windFromDeg)}°.</p>
  <table>
    <thead><tr><th>Pad</th><th>GPS Coordinates</th><th>Hives</th><th>Entrance Bearing</th><th>Local Saturation</th></tr></thead>
    <tbody>${padRows}</tbody>
  </table>

  <h2>3. Ranked Yield-Improvement Levers (Counterfactual Proof)</h2>
  <table>
    <thead><tr><th>Intervention & Scientific Basis</th><th>Shift</th><th>Extra Yield</th><th>Value Lift</th></tr></thead>
    <tbody>${leverRows || "<tr><td colspan='4'>All parameters are currently at optimal scientific thresholds.</td></tr>"}</tbody>
  </table>

  <h2>4. Peer-Reviewed Scientific Citations</h2>
  <ul style="font-size:12px;color:#374151;">${report.citations.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
</body>
</html>`;
}
