/**
 * BeeYield Expert Varroa destructor & DWV Colony Dynamics Engine
 * ==============================================================
 * Two-compartment (phoretic + capped-brood reproductive) mechanistic model
 * coupled with Deformed Wing Virus (DWV) adult lifespan shortening, COLOSS
 * diagnostic conversions, and realistic multi-day IPM miticide kinetics.
 *
 * Peer-Reviewed Foundations:
 * - Martin (1998), Ecol. Modell. 109:267-281 — Phoretic vs. capped-brood mite model
 * - Martin (2001), J. Appl. Ecol. 38:1082-1093 — Varroa-DWV vector collapse dynamics
 * - Fries et al. (1994) & Calis et al. (1999) — Worker vs. drone cell reproduction
 * - Dietemann et al. (2013), COLOSS BEEBOOK — 300-bee wash & sticky-board conversions
 * - Strauss et al. (2016) & Martin & Medina (2004) — A. m. scutellata hygienic traits
 * - Peck & Seeley (2019), PLoS ONE — External robbing/drift mite re-invasion ("mite bombs")
 */

export type BeeSubspecies = "scutellata" | "european" | "vsh_hygienic";
export type DiagnosticMethod = "alcohol_wash_300" | "sugar_roll_300" | "sticky_board_24h";
export type TreatmentTypeId =
  | "oa_vapor_single"
  | "oa_vapor_3x"
  | "oa_dribble"
  | "formic_pads"
  | "thymol_gel"
  | "amitraz_strips"
  | "brood_break_mech";

export interface TreatmentSpec {
  id: TreatmentTypeId;
  name: string;
  shortName: string;
  durationDays: number;
  /** Daily phoretic knockdown fraction [0..1] (distributed over durationDays) */
  phoreticEfficacyPct: number;
  /** Capped-brood penetration efficacy [0..100] (0 for Oxalic Acid!) */
  broodPenetrationPct: number;
  minTempC: number;
  maxTempC: number;
  honeySuperSafe: boolean;
  resistanceRisk: "none" | "low" | "high";
  /** For repeated vaporizations (e.g. 3 pulses spaced 5 days apart) */
  pulseOffsetsDays?: number[];
  /** Optional brood-break pause (days queen caged / broodless) */
  broodPauseDays?: number;
  notes: string;
}

export const TREATMENT_LIBRARY: Record<TreatmentTypeId, TreatmentSpec> = {
  oa_vapor_single: {
    id: "oa_vapor_single",
    name: "Oxalic Acid Vapor (Single)",
    shortName: "OA Vapor 1×",
    durationDays: 1,
    phoreticEfficacyPct: 92,
    broodPenetrationPct: 0,
    minTempC: 4,
    maxTempC: 38,
    honeySuperSafe: true,
    resistanceRisk: "none",
    notes: "Kills phoretic mites only; low total efficacy (<35%) when capped brood is abundant.",
  },
  oa_vapor_3x: {
    id: "oa_vapor_3x",
    name: "Oxalic Acid Vapor (3× @ 5-day interval)",
    shortName: "OA Vapor 3×",
    durationDays: 11,
    phoreticEfficacyPct: 90,
    broodPenetrationPct: 0,
    minTempC: 4,
    maxTempC: 38,
    honeySuperSafe: true,
    resistanceRisk: "none",
    pulseOffsetsDays: [0, 5, 10],
    notes: "Hits emerging brood mites across an 11-day window; honey-super safe and zero resistance.",
  },
  oa_dribble: {
    id: "oa_dribble",
    name: "Oxalic Acid Sugar Dribble",
    shortName: "OA Dribble",
    durationDays: 1,
    phoreticEfficacyPct: 90,
    broodPenetrationPct: 0,
    minTempC: 4,
    maxTempC: 34,
    honeySuperSafe: true,
    resistanceRisk: "none",
    notes: "Best used during a natural or induced brood break; limit to 1× per brood generation.",
  },
  formic_pads: {
    id: "formic_pads",
    name: "Formic Acid Pads (14-day)",
    shortName: "Formic Acid",
    durationDays: 14,
    phoreticEfficacyPct: 88,
    broodPenetrationPct: 78,
    minTempC: 10,
    maxTempC: 29.5,
    honeySuperSafe: true,
    resistanceRisk: "none",
    notes: "Penetrates wax cappings and honey-super safe, but DO NOT apply above 29.5°C (queen-kill risk).",
  },
  thymol_gel: {
    id: "thymol_gel",
    name: "Thymol Gel / Wafers (28-day)",
    shortName: "Thymol",
    durationDays: 28,
    phoreticEfficacyPct: 86,
    broodPenetrationPct: 35,
    minTempC: 15,
    maxTempC: 32,
    honeySuperSafe: false,
    resistanceRisk: "none",
    notes: "Remove honey supers before use (aroma taint). Strong multi-week knockdown in warm climates.",
  },
  amitraz_strips: {
    id: "amitraz_strips",
    name: "Amitraz Contact Strips (42-day)",
    shortName: "Amitraz",
    durationDays: 42,
    phoreticEfficacyPct: 94,
    broodPenetrationPct: 0,
    minTempC: 5,
    maxTempC: 38,
    honeySuperSafe: false,
    resistanceRisk: "high",
    notes: "Covers 2+ full brood cycles; remove honey supers and rotate with organic acids to avoid resistance.",
  },
  brood_break_mech: {
    id: "brood_break_mech",
    name: "Drone Trap + 14d Brood Break",
    shortName: "Brood Break",
    durationDays: 14,
    phoreticEfficacyPct: 45,
    broodPenetrationPct: 55,
    minTempC: 5,
    maxTempC: 42,
    honeySuperSafe: true,
    resistanceRisk: "none",
    broodPauseDays: 14,
    notes: "Chemical-free IPM: traps high-fertility drone-brood mites and forces remaining mites phoretic.",
  },
};

export interface ScheduledTreatment {
  id: string;
  day: number;
  type: TreatmentTypeId;
}

export interface SubspeciesProfile {
  id: BeeSubspecies;
  label: string;
  postCappingDays: number;
  /** Net reproductive multiplier relative to European baseline (1.0) */
  miteGrowthMultiplier: number;
  groomingRemovalPerDay: number;
  notes: string;
}

export const SUBSPECIES_PROFILES: Record<BeeSubspecies, SubspeciesProfile> = {
  scutellata: {
    id: "scutellata",
    label: "A. m. scutellata (East African)",
    postCappingDays: 11.2,
    miteGrowthMultiplier: 0.72,
    groomingRemovalPerDay: 0.006,
    notes: "Shorter 11.2d capping & stronger hygienic grooming slow mite doubling, but drought/drift still drives spikes.",
  },
  european: {
    id: "european",
    label: "A. m. ligustica / carnica (European)",
    postCappingDays: 12.0,
    miteGrowthMultiplier: 1.0,
    groomingRemovalPerDay: 0.002,
    notes: "Standard 12.0d worker capping; mite population doubles every ~25–30 days during active brood rearing.",
  },
  vsh_hygienic: {
    id: "vsh_hygienic",
    label: "VSH / Hygienic Selected Stock",
    postCappingDays: 11.8,
    miteGrowthMultiplier: 0.62,
    groomingRemovalPerDay: 0.008,
    notes: "Varroa-Sensitive Hygiene uncapping interrupts reproduction and cuts foundress fertility ~38%.",
  },
};

export interface VarroaSimulationInputs {
  days: number;
  subspecies: BeeSubspecies;
  initialAdultBees: number;
  /** Brood rearing intensity [0 = broodless .. 1 = peak spring/flow brood] */
  broodIntensity: number;
  /** Fraction of capped brood that is drone brood [0..0.25] */
  droneBroodFraction: number;
  /** External mite drift / robbing immigration (mites/day) */
  immigrationMitesPerDay: number;
  /** Ambient temperature (°C) for treatment safety & brood rate */
  ambientTempC: number;
  /** Whether honey supers are currently on the hive */
  honeySupersOn: boolean;
  /** Initial diagnostic measurement */
  diagnosticMethod: DiagnosticMethod;
  diagnosticCount: number;
  treatments: ScheduledTreatment[];
}

export interface DiagnosticConversion {
  phoreticPct: number;
  initialPhoreticMites: number;
  initialBroodMites: number;
  initialTotalMites: number;
  colossTier: "Low (<1%)" | "Monitor (1–2%)" | "Action Threshold (2–3%)" | "Critical (>3%)";
}

/**
 * Converts a real COLOSS field diagnostic count (300-bee alcohol wash, 300-bee sugar roll,
 * or 24-hour natural sticky-board mite drop) into initial phoretic + capped-brood mite counts.
 */
export function convertColossDiagnostic(
  method: DiagnosticMethod,
  count: number,
  adultBees: number,
  broodIntensity: number
): DiagnosticConversion {
  const safeCount = Math.max(0, count);
  let phoreticPct = 0;

  if (method === "alcohol_wash_300") {
    // Gold standard (~95% dislodgement efficiency on 300 bees)
    phoreticPct = (safeCount / 300) * 100 / 0.95;
  } else if (method === "sugar_roll_300") {
    // ~78% dislodgement efficiency (Dietemann et al. 2013)
    phoreticPct = (safeCount / 300) * 100 / 0.78;
  } else {
    // 24h sticky board natural drop: ~1% of total mites fall/day with brood, ~0.4% broodless
    const estTotal = safeCount * (broodIntensity > 0.25 ? 110 : 220);
    const phoreticShare = Math.max(0.22, 1 - broodIntensity * 0.68);
    phoreticPct = ((estTotal * phoreticShare) / Math.max(1000, adultBees)) * 100;
  }

  phoreticPct = Math.round(phoreticPct * 100) / 100;
  const initialPhoreticMites = Math.max(1, Math.round((phoreticPct / 100) * adultBees));
  // With active brood (broodIntensity=0.8), ~65-75% of mites are sealed inside capped cells!
  const broodShare = Math.min(0.76, Math.max(0.05, broodIntensity * 0.72));
  const initialTotalMites = Math.round(initialPhoreticMites / (1 - broodShare));
  const initialBroodMites = Math.max(0, initialTotalMites - initialPhoreticMites);

  const colossTier: DiagnosticConversion["colossTier"] =
    phoreticPct < 1
      ? "Low (<1%)"
      : phoreticPct < 2
      ? "Monitor (1–2%)"
      : phoreticPct <= 3
      ? "Action Threshold (2–3%)"
      : "Critical (>3%)";

  return {
    phoreticPct,
    initialPhoreticMites,
    initialBroodMites,
    initialTotalMites,
    colossTier,
  };
}

export interface VarroaDailyPoint {
  day: number;
  phoreticMites: number;
  broodMites: number;
  totalMites: number;
  /** Mites per 100 adult bees (300-bee alcohol wash equivalent %) */
  washLoadPct: number;
  /** Overt Deformed Wing Virus (DWV) clinical prevalence (%) */
  dwvPrevalencePct: number;
  adultBees: number;
  /** Monte Carlo 10th and 90th percentile wash load % (populated in ensemble) */
  loadP10?: number;
  loadP90?: number;
}

export interface TreatmentSafetyWarning {
  treatmentId: string;
  treatmentName: string;
  day: number;
  severity: "critical" | "warning";
  message: string;
}

export interface VarroaSimulationSummary {
  diagnostic: DiagnosticConversion;
  series: VarroaDailyPoint[];
  peakWashLoadPct: number;
  finalWashLoadPct: number;
  finalAdultBees: number;
  peakDwvPrevalencePct: number;
  /** First day wash load crosses 3% COLOSS treatment threshold (null if never) */
  daysToActionThreshold: number | null;
  /** First day colony collapses (<5,000 bees or >12% mite load) (null if survives) */
  daysToCollapse: number | null;
  colonySurvives: boolean;
  /** Pollination readiness impact: Grade-A pollination requires <2% wash load & >=14,400 bees */
  pollinationReadyAtEnd: boolean;
  safetyWarnings: TreatmentSafetyWarning[];
}

function runSingleTrajectory(
  inputs: VarroaSimulationInputs,
  diag: DiagnosticConversion,
  noiseScale: number,
  seed: number
): VarroaDailyPoint[] {
  // Simple deterministic Mulberry32 PRNG so Monte Carlo bands are reproducible
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const sub = SUBSPECIES_PROFILES[inputs.subspecies];
  let mp = diag.initialPhoreticMites;
  let mb = diag.initialBroodMites;
  let bees = Math.max(4000, inputs.initialAdultBees);
  let dwvIndex = Math.min(1, Math.max(0.02, diag.phoreticPct / 12));

  // Pre-build daily treatment effects map
  const phoreticKillByDay = new Float64Array(inputs.days);
  const broodKillByDay = new Float64Array(inputs.days);
  const broodPauseByDay = new Uint8Array(inputs.days);

  for (const tr of inputs.treatments) {
    const spec = TREATMENT_LIBRARY[tr.type];
    if (!spec) continue;
    if (spec.pulseOffsetsDays && spec.pulseOffsetsDays.length > 0) {
      for (const offset of spec.pulseOffsetsDays) {
        const d = tr.day + offset;
        if (d >= 0 && d < inputs.days) {
          phoreticKillByDay[d] = Math.max(phoreticKillByDay[d], spec.phoreticEfficacyPct / 100);
        }
      }
    } else {
      const dur = Math.max(1, spec.durationDays);
      // Convert cumulative efficacy E over D days to daily kill rate k = 1 - (1 - E)^(1/D)
      const dailyP = 1 - Math.pow(1 - Math.min(0.98, spec.phoreticEfficacyPct / 100), 1 / dur);
      const dailyB = 1 - Math.pow(1 - Math.min(0.95, spec.broodPenetrationPct / 100), 1 / dur);
      for (let k = 0; k < dur; k++) {
        const d = tr.day + k;
        if (d >= 0 && d < inputs.days) {
          phoreticKillByDay[d] = Math.max(phoreticKillByDay[d], dailyP);
          broodKillByDay[d] = Math.max(broodKillByDay[d], dailyB);
          if (spec.broodPauseDays && k < spec.broodPauseDays) {
            broodPauseByDay[d] = 1;
          }
        }
      }
    }
  }

  const out: VarroaDailyPoint[] = [];

  for (let d = 0; d < inputs.days; d++) {
    const noise = noiseScale > 0 ? 1 + (rand() - 0.5) * 2 * noiseScale : 1;
    // Seasonal sinusoidal brood curve modulated by user's broodIntensity
    const seasonalBrood =
      broodPauseByDay[d] === 1
        ? 0.05
        : Math.max(0.08, Math.min(1, inputs.broodIntensity * (0.82 + 0.22 * Math.sin((d / 180) * Math.PI))));

    // Effective daughter mites per foundress (worker ~1.35, drone ~2.4)
    const workerOffspring = 1.35 * sub.miteGrowthMultiplier;
    const droneOffspring = 2.35 * sub.miteGrowthMultiplier;
    const avgOffspring =
      (1 - inputs.droneBroodFraction) * workerOffspring +
      inputs.droneBroodFraction * droneOffspring;

    // Daily invasion from phoretic -> capped brood & emergence from capped brood -> phoretic
    const invasionRate = seasonalBrood * 0.14 * noise;
    const emergenceRate = 1 / sub.postCappingDays;

    const invading = mp * invasionRate;
    const emergingFoundresses = mb * emergenceRate;
    const densityCap = Math.max(0.15, 1 - (mp + mb) / Math.max(1500, bees * 0.35));
    const newlyEmergedMites = emergingFoundresses * (1 + Math.max(0, avgOffspring - 1) * densityCap);

    // Natural + grooming phoretic mortality
    const naturalMortality = mp * (0.006 + sub.groomingRemovalPerDay);
    const broodMortality = mb * 0.004;

    mp = Math.max(0, mp - invading + newlyEmergedMites - naturalMortality + inputs.immigrationMitesPerDay * noise);
    mb = Math.max(0, mb + invading - emergingFoundresses - broodMortality);

    // Apply scheduled miticide kinetics for day d
    if (phoreticKillByDay[d] > 0) {
      const effP = Math.min(0.98, phoreticKillByDay[d] * (noiseScale > 0 ? 0.92 + rand() * 0.16 : 1));
      mp = mp * (1 - effP);
    }
    if (broodKillByDay[d] > 0) {
      const effB = Math.min(0.95, broodKillByDay[d] * (noiseScale > 0 ? 0.92 + rand() * 0.16 : 1));
      mb = mb * (1 - effB);
    }

    const totalMites = mp + mb;
    const washLoadPct = Math.min(45, (mp / Math.max(500, bees)) * 100);

    // Coupled DWV Viral Amplification (Martin 2001): accelerates sharply above 2.5% wash load
    const targetDwv = 1 / (1 + Math.exp(-(washLoadPct - 3.8) / 1.3));
    dwvIndex = Math.min(1, Math.max(0.01, dwvIndex + (targetDwv - dwvIndex) * 0.06));
    const dwvPrevalencePct = Math.round(dwvIndex * 100);

    // Adult bee population dynamics: queen laying recruitment vs lifespan mortality shortened by DWV
    const maxBees = Math.max(18000, inputs.initialAdultBees * 1.35);
    const dailyRecruitment = seasonalBrood * 950 * Math.max(0.25, 1 - bees / maxBees);
    const healthyLifespanDays = 36;
    const dwvAdjustedLifespan = Math.max(11, healthyLifespanDays * (1 - 0.65 * dwvIndex));
    const dailyBeeDeaths = bees / dwvAdjustedLifespan;
    bees = Math.max(1000, bees + dailyRecruitment - dailyBeeDeaths);

    out.push({
      day: d,
      phoreticMites: Math.round(mp),
      broodMites: Math.round(mb),
      totalMites: Math.round(totalMites),
      washLoadPct: Math.round(washLoadPct * 100) / 100,
      dwvPrevalencePct,
      adultBees: Math.round(bees),
    });
  }

  return out;
}

/**
 * Runs deterministic 2-compartment trajectory + 25-run Monte Carlo ensemble (P10/P90)
 * and evaluates temperature, honey-super, and brood-penetration safety rules.
 */
export function runExpertVarroaSimulation(
  inputs: VarroaSimulationInputs,
  monteCarloRuns = 25
): VarroaSimulationSummary {
  const diagnostic = convertColossDiagnostic(
    inputs.diagnosticMethod,
    inputs.diagnosticCount,
    inputs.initialAdultBees,
    inputs.broodIntensity
  );

  const det = runSingleTrajectory(inputs, diagnostic, 0, 42);

  // Monte Carlo P10 / P90 confidence envelope
  if (monteCarloRuns > 0) {
    const ensembles: VarroaDailyPoint[][] = [];
    for (let r = 0; r < monteCarloRuns; r++) {
      ensembles.push(runSingleTrajectory(inputs, diagnostic, 0.18, 1001 + r * 37));
    }
    for (let d = 0; d < det.length; d++) {
      const vals = ensembles.map((e) => e[d].washLoadPct).sort((a, b) => a - b);
      det[d].loadP10 = vals[Math.floor(vals.length * 0.1)];
      det[d].loadP90 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.9))];
    }
  }

  const safetyWarnings: TreatmentSafetyWarning[] = [];
  for (const tr of inputs.treatments) {
    const spec = TREATMENT_LIBRARY[tr.type];
    if (!spec) continue;
    if (inputs.ambientTempC > spec.maxTempC) {
      safetyWarnings.push({
        treatmentId: tr.id,
        treatmentName: spec.shortName,
        day: tr.day,
        severity: "critical",
        message: `Ambient ${inputs.ambientTempC}°C exceeds ${spec.shortName} ceiling (${spec.maxTempC}°C) — high risk of queen loss & brood kill.`,
      });
    } else if (inputs.ambientTempC < spec.minTempC) {
      safetyWarnings.push({
        treatmentId: tr.id,
        treatmentName: spec.shortName,
        day: tr.day,
        severity: "warning",
        message: `Ambient ${inputs.ambientTempC}°C is below ${spec.shortName} effective minimum (${spec.minTempC}°C).`,
      });
    }
    if (inputs.honeySupersOn && !spec.honeySuperSafe) {
      safetyWarnings.push({
        treatmentId: tr.id,
        treatmentName: spec.shortName,
        day: tr.day,
        severity: "critical",
        message: `${spec.shortName} is NOT honey-super safe — remove harvest supers before Day ${tr.day} to avoid honey residue/taint.`,
      });
    }
    if (
      spec.broodPenetrationPct === 0 &&
      !spec.pulseOffsetsDays &&
      spec.durationDays <= 2 &&
      inputs.broodIntensity >= 0.5
    ) {
      safetyWarnings.push({
        treatmentId: tr.id,
        treatmentName: spec.shortName,
        day: tr.day,
        severity: "warning",
        message: `Single ${spec.shortName} on Day ${tr.day} cannot penetrate capped brood (~${Math.round(inputs.broodIntensity * 70)}% of mites sealed). Switch to OA Vapor 3× or pair with a brood break.`,
      });
    }
  }

  const peakWashLoadPct = Math.max(...det.map((p) => p.washLoadPct));
  const peakDwvPrevalencePct = Math.max(...det.map((p) => p.dwvPrevalencePct));
  const last = det[det.length - 1];
  const actionDay = det.find((p) => p.washLoadPct >= 3.0)?.day ?? null;
  const collapseDay = det.find((p) => p.adultBees < 5500 || p.washLoadPct >= 14.0)?.day ?? null;

  return {
    diagnostic,
    series: det,
    peakWashLoadPct: Math.round(peakWashLoadPct * 100) / 100,
    finalWashLoadPct: last?.washLoadPct ?? 0,
    finalAdultBees: last?.adultBees ?? 0,
    peakDwvPrevalencePct,
    daysToActionThreshold: actionDay,
    daysToCollapse: collapseDay,
    colonySurvives: collapseDay === null && (last?.adultBees ?? 0) >= 6000,
    pollinationReadyAtEnd: (last?.washLoadPct ?? 99) < 2.0 && (last?.adultBees ?? 0) >= 14400,
    safetyWarnings,
  };
}

export const PRESET_IPM_STRATEGIES: Array<{
  id: string;
  name: string;
  description: string;
  treatments: ScheduledTreatment[];
}> = [
  {
    id: "none",
    name: "Untreated Control",
    description: "Baseline natural mite & DWV trajectory with zero intervention.",
    treatments: [],
  },
  {
    id: "oa_single",
    name: "Single OA Vapor (Day 45)",
    description: "Shows why 1× Oxalic Acid fails when capped brood shields 65%+ of mites.",
    treatments: [{ id: "s1", day: 45, type: "oa_vapor_single" }],
  },
  {
    id: "oa_3x_organic",
    name: "Organic OA 3× Series (Days 40 & 120)",
    description: "Honey-super safe 3-pulse vaporization hitting emerging brood mites.",
    treatments: [
      { id: "o1", day: 40, type: "oa_vapor_3x" },
      { id: "o2", day: 120, type: "oa_vapor_3x" },
    ],
  },
  {
    id: "integrated_ipm",
    name: "Integrated IPM (Brood Break + OA + Formic)",
    description: "Mechanical drone/brood break followed by organic acid rotation.",
    treatments: [
      { id: "i1", day: 35, type: "brood_break_mech" },
      { id: "i2", day: 49, type: "oa_dribble" },
      { id: "i3", day: 125, type: "oa_vapor_3x" },
    ],
  },
];
