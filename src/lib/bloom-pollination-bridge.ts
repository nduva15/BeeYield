/**
 * BeeYield Bloom Phenology <-> Precision Pollination <-> Ceba AI Bridge
 * =====================================================================
 * Synchronizes active Bloom Phenology observations and Precision Pollination
 * scenarios across all Bee Dashboard tools (Bloom Phenology, Pollination Planner,
 * Precision Drill-Down Grid, Pollination Calculations, and Ceba AI) in real time.
 */

import {
  getCropPhenologyProfile,
  getScientificCrop,
  type ForageFlightBiophysics,
} from "./pollinationScience";

export type BloomPhenologyStage =
  | "pre_bloom"
  | "early_bloom_deploy"
  | "peak_bloom"
  | "late_bloom_petal_fall"
  | "post_bloom";

export interface LinkedBloomPhenology {
  cropId: string;
  cropName: string;
  region: string;
  zoneLabel?: string;
  observedOn: string;
  bloomStart?: string | null;
  peakBloom?: string | null;
  bloomEnd?: string | null;
  intensity: number; // 0..100
  stage: BloomPhenologyStage;
  stageLabel: string;
  deploymentAction: string;
  phenologyMultiplier: number; // 0.65..1.15 feeding into pollination readiness
  anchorLat?: number | null;
  anchorLng?: number | null;
  notes?: string | null;
  updatedAt: string;
}

export interface LinkedPollinationScenario {
  sourceTool: "pollination-engine" | "precision-drilldown" | "pollination-calcs" | "bloom-phenology";
  cropId: string;
  cropName: string;
  acres: number;
  hectares: number;
  hives: number;
  framesPerHive: number;
  hivesPerAcre: number;
  framesPerAcre: number;
  recommendedHivesPerAcre: number;
  optimalHives: number;
  gapHives: number;
  ambientTempC: number;
  windKmh: number;
  relativeHumidityPct: number;
  competingFloraPct: number;
  stigmaticSaturationPct: number;
  yieldLiftPct: number;
  yieldLiftLowPct: number;
  yieldLiftHighPct: number;
  netRoi?: number;
  optimalClusterSpacingM: number;
  effectiveForagingRadiusM: number;
  effectiveFlightHoursPerDay: number;
  flightStatus: ForageFlightBiophysics["flightStatus"];
  updatedAt: string;
}

const BLOOM_STORAGE_KEY = "beeyield_linked_bloom_phenology_v1";
const SCENARIO_STORAGE_KEY = "beeyield_linked_pollination_scenario_v1";
export const BLOOM_POLLINATION_SYNC_EVENT = "beeyield:bloom-pollination-sync";

export function resolveBloomStage(params: {
  bloomStart?: string | null;
  peakBloom?: string | null;
  bloomEnd?: string | null;
  intensity: number;
  referenceDate?: Date;
}): {
  stage: BloomPhenologyStage;
  stageLabel: string;
  deploymentAction: string;
  phenologyMultiplier: number;
} {
  const ref = params.referenceDate ?? new Date();
  const refMs = ref.getTime();
  const startMs = params.bloomStart ? Date.parse(params.bloomStart) : NaN;
  const peakMs = params.peakBloom ? Date.parse(params.peakBloom) : NaN;
  const endMs = params.bloomEnd ? Date.parse(params.bloomEnd) : NaN;
  const intensity = Math.max(0, Math.min(100, Number(params.intensity) || 0));

  if (Number.isFinite(endMs) && refMs > endMs) {
    return {
      stage: "post_bloom",
      stageLabel: "Post-Bloom / Petal Fall Complete",
      deploymentAction:
        "Remove hives immediately before post-bloom sprays and inspect surplus honey (<18.5% moisture).",
      phenologyMultiplier: 0.7,
    };
  }

  if (Number.isFinite(startMs) && refMs < startMs) {
    const daysToStart = Math.max(1, Math.ceil((startMs - refMs) / 86_400_000));
    return {
      stage: "pre_bloom",
      stageLabel: `Pre-Bloom (${daysToStart}d to bloom start)`,
      deploymentAction:
        daysToStart <= 3
          ? "Stage Grade-A (≥8-frame) colonies for night transport; deploy at 5–10% open bloom."
          : `Prepare colonies (${daysToStart}d remaining): verify <1.5% Varroa, strong brood, and zero-spray buffer.`,
      phenologyMultiplier: 0.85,
    };
  }

  if (
    intensity >= 50 ||
    (Number.isFinite(peakMs) && Math.abs(refMs - peakMs) <= 4 * 86_400_000)
  ) {
    return {
      stage: "peak_bloom",
      stageLabel: `Peak Bloom (${intensity}% intensity)`,
      deploymentAction:
        "Peak floral receptivity: maintain full stocking density, verify 5-min flower transect visits, and enforce zero daytime spraying.",
      phenologyMultiplier: 1.12,
    };
  }

  if (intensity >= 10) {
    return {
      stage: "early_bloom_deploy",
      stageLabel: `Early Bloom (${intensity}% — Deploy Window)`,
      deploymentAction:
        "Optimal hive introduction window (5–15% open bloom): deploy hives now at night so foragers lock onto target crop rather than competing weeds.",
      phenologyMultiplier: 1.0,
    };
  }

  return {
    stage: "late_bloom_petal_fall",
    stageLabel: `Low / Transition Bloom (${intensity}%)`,
    deploymentAction:
      "Monitor floral progression daily; deploy at 5–10% open flowers or schedule removal once petal fall exceeds 85%.",
    phenologyMultiplier: 0.82,
  };
}

export function saveLinkedBloomPhenology(input: {
  cropIdOrName: string;
  region?: string;
  zoneLabel?: string;
  observedOn?: string;
  bloomStart?: string | null;
  peakBloom?: string | null;
  bloomEnd?: string | null;
  intensity: number;
  anchorLat?: number | null;
  anchorLng?: number | null;
  notes?: string | null;
}): LinkedBloomPhenology {
  const spec = getScientificCrop(input.cropIdOrName);
  const resolved = resolveBloomStage({
    bloomStart: input.bloomStart,
    peakBloom: input.peakBloom,
    bloomEnd: input.bloomEnd,
    intensity: input.intensity,
  });

  const payload: LinkedBloomPhenology = {
    cropId: spec.id,
    cropName: spec.name,
    region: input.region || spec.regionFocus,
    zoneLabel: input.zoneLabel || undefined,
    observedOn: input.observedOn || new Date().toISOString().slice(0, 10),
    bloomStart: input.bloomStart || null,
    peakBloom: input.peakBloom || null,
    bloomEnd: input.bloomEnd || null,
    intensity: Math.max(0, Math.min(100, Math.round(input.intensity))),
    stage: resolved.stage,
    stageLabel: resolved.stageLabel,
    deploymentAction: resolved.deploymentAction,
    phenologyMultiplier: resolved.phenologyMultiplier,
    anchorLat: input.anchorLat ?? null,
    anchorLng: input.anchorLng ?? null,
    notes: input.notes ?? null,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(BLOOM_STORAGE_KEY, JSON.stringify(payload));
      window.dispatchEvent(
        new CustomEvent(BLOOM_POLLINATION_SYNC_EVENT, {
          detail: { type: "bloom", payload },
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return payload;
}

export function getLinkedBloomPhenology(): LinkedBloomPhenology | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BLOOM_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LinkedBloomPhenology;
  } catch {
    return null;
  }
}

export function saveLinkedPollinationScenario(
  scenario: Omit<LinkedPollinationScenario, "updatedAt">
): LinkedPollinationScenario {
  const payload: LinkedPollinationScenario = {
    ...scenario,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SCENARIO_STORAGE_KEY, JSON.stringify(payload));
      window.dispatchEvent(
        new CustomEvent(BLOOM_POLLINATION_SYNC_EVENT, {
          detail: { type: "scenario", payload },
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return payload;
}

export function getLinkedPollinationScenario(): LinkedPollinationScenario | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SCENARIO_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LinkedPollinationScenario;
  } catch {
    return null;
  }
}

export function subscribeBloomPollinationSync(
  listener: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener(BLOOM_POLLINATION_SYNC_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BLOOM_POLLINATION_SYNC_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function buildCebaPollinationPrompt(params: {
  bloom?: LinkedBloomPhenology | null;
  scenario?: LinkedPollinationScenario | null;
  questionFocus?: string;
}): string {
  const bloom = params.bloom ?? getLinkedBloomPhenology();
  const scenario = params.scenario ?? getLinkedPollinationScenario();
  const cropId = scenario?.cropId || bloom?.cropId || "mango";
  const spec = getScientificCrop(cropId);
  const pheno = getCropPhenologyProfile(cropId);

  const lines: string[] = [
    `Analyze my scientific precision pollination & bloom phenology plan for ${spec.name} (${spec.scientificName}) and recommend how to maximize crop yield:`,
  ];

  if (bloom) {
    lines.push(
      `- Active Bloom Phenology: ${bloom.stageLabel} | Intensity: ${bloom.intensity}% | Region: ${bloom.region}${bloom.zoneLabel ? ` (${bloom.zoneLabel})` : ""} | Start: ${bloom.bloomStart || "TBD"} | Peak: ${bloom.peakBloom || "TBD"} | End: ${bloom.bloomEnd || "TBD"}`
    );
  }
  if (scenario) {
    lines.push(
      `- Pollination Scenario (${scenario.sourceTool}): ${scenario.acres.toFixed(1)} acres (${scenario.hectares.toFixed(1)} ha) | Deployed: ${scenario.hives} hives (${scenario.framesPerHive} frames/hive = ${scenario.framesPerAcre.toFixed(1)} frames/acre, ${scenario.hivesPerAcre.toFixed(2)} hives/acre vs recommended ${scenario.recommendedHivesPerAcre} hives/acre) | Optimal Hives: ${scenario.optimalHives} (Gap: ${scenario.gapHives})`
    );
    lines.push(
      `- Flight & Forage Biophysics: ${scenario.ambientTempC}°C, ${scenario.windKmh} km/h wind, ${scenario.relativeHumidityPct}% RH -> Flight Status: ${scenario.flightStatus} (${scenario.effectiveFlightHoursPerDay} h/day, 80% foraging radius ${scenario.effectiveForagingRadiusM} m, optimal cluster spacing <=${scenario.optimalClusterSpacingM} m) | Stigmatic Saturation: ${scenario.stigmaticSaturationPct}% | Projected Yield Lift: +${scenario.yieldLiftPct}% (95% CI ${scenario.yieldLiftLowPct}–${scenario.yieldLiftHighPct}%)`
    );
  } else {
    lines.push(
      `- Crop Benchmark: Recommended ${pheno.recHivesPerAcre} hives/acre (${pheno.recFramesPerAcre} frames/acre), diurnal peak ${pheno.diurnalAnthesisWindow}, target ${pheno.targetBeesPerFlower}.`
    );
  }

  if (params.questionFocus) {
    lines.push(`- Specific Focus: ${params.questionFocus}`);
  }
  lines.push(
    `Give me exact hives-per-acre & frames-per-acre targets, precision hive placement spacing & entrance orientation, bee flight/forage window tactics, and bloom-linked yield optimization steps.`
  );
  return lines.join("\n");
}
