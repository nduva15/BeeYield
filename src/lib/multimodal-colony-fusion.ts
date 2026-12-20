/**
 * BeeYield Multi-Modal Late-Fusion Colony Health Engine
 * =====================================================
 * Fuses calibrated outputs from BeeYield sensing & EO modalities:
 *   1. BeeSound v5.0 (DSP + PCEN + Quality Gate)
 *   2. BeeVision v3.0 (Varroa YOLOv8n + Calibrated EfficientNetV2-S with TTA)
 *   3. Hive-Air / ApiSense (Stasiowska et al. Sensors 2026: P5/P10/P25 temp, VOC, gas resistance)
 *   4. Thermal Phenology (ApiSense TI + Ferrari 2008 pre-swarm drop + heat-stress ceiling)
 *   5. Weight Phenology (PLIP Scale Meikle 25h WCRAW + sudden exodus detection)
 *   6. Copernicus Sentinel-2 L2A Satellite EO (strictly gated on satelliteStatus === "valid")
 *
 * Enforces:
 *   - Zero-Fabrication Guards: absent IoT/phenology or non-valid satellite inputs never
 *     contribute weights, modalitiesUsed entries, or alerts.
 *   - Uncertainty-weighted reliability fusion (missing or low-confidence modalities never dominate)
 *   - Cross-modal agreement boost & conflict detection
 *   - Beekeeper safety gate: "UNCERTAIN -> NO ALERT" when calibrated confidence < threshold
 */

import type { HiveAirDiseaseAssessment } from "./hive-air-disease-model";
import {
  ActionPlaybook,
  buildDualTrackPlaybook,
  buildPlaybooksFromFusion,
} from "./beekeeper-playbook";

export type ColonyModalityId =
  | "acoustic"
  | "vision"
  | "hive_air"
  | "thermal_phenology"
  | "weight_phenology"
  | "satellite";

export interface AcousticModalityInput {
  beeGateConfidence: number; // 0..1 from TBON bee gate
  probabilities: {
    Healthy: number;
    Queenless: number;
    Swarming: number;
    Stressed: number;
  };
  snrDb?: number;
}

export interface VisionModalityInput {
  beeCount: number;
  varroaMitesDetected: number;
  calibratedClass: string;
  calibratedConfidence: number; // temperature-scaled 0..1
  uncertain: boolean;
}

export interface ThermalPhenologyInput {
  broodTempC?: number | null;
  thermoregulationIndex?: number | null;
  ferrariSwarmDropC?: number | null;
}

export interface WeightPhenologyInput {
  wcrawGPerDay?: number | null;
  negativeWcrawDays?: number | null;
  suddenExodusDetected?: boolean | null;
}

export interface SatelliteModalityInput {
  satelliteStatus?: string | null;
  ndmiCanopyMoisture?: number | null;
  ndviDelta14d?: number | null;
  forageDearthRisk?: "low" | "moderate" | "high" | string | null;
}

export interface ColonyRiskTrack {
  stage: "none" | "watch" | "prepare" | "imminent" | "departed";
  probability: number; // 0..1
  reasons: string[];
  playbook?: ActionPlaybook;
}

export interface MultiModalColonyAssessment {
  fusedHealthScore: number; // 0..100
  status: "Healthy" | "Watch" | "Warning" | "Critical" | "Uncertain";
  alertTriggered: boolean;
  uncertain: boolean;
  modalitiesUsed: Array<ColonyModalityId>;
  crossModalAgreement: number; // 0..1
  dominantRisks: Array<{
    condition: string;
    score: number;
    sources: string[];
    severity: "Low" | "Medium" | "High" | "Critical";
  }>;
  recommendations: string[];
  swarmTrack?: ColonyRiskTrack;
  abscondingTrack?: ColonyRiskTrack;
  playbooks?: ActionPlaybook[];
}

export type MultimodalFusionResult = MultiModalColonyAssessment;

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

export function fuseColonyModalities(params: {
  acoustic?: AcousticModalityInput | null;
  vision?: VisionModalityInput | null;
  hiveAir?: HiveAirDiseaseAssessment | null;
  thermalPhenology?: ThermalPhenologyInput | null;
  weightPhenology?: WeightPhenologyInput | null;
  satellite?: SatelliteModalityInput | null;
  alertThreshold?: number;
}): MultiModalColonyAssessment {
  const alertThreshold = params.alertThreshold ?? 0.65;
  const modalitiesUsed: Array<ColonyModalityId> = [];
  const modalityHealthScores: number[] = [];
  const modalityWeights: number[] = [];

  const riskMap = new Map<string, { scores: number[]; sources: string[] }>();
  const addRisk = (condition: string, score: number, source: string) => {
    if (!Number.isFinite(score) || score < 0.2) return;
    const entry = riskMap.get(condition) ?? { scores: [], sources: [] };
    entry.scores.push(score);
    if (!entry.sources.includes(source)) entry.sources.push(source);
    riskMap.set(condition, entry);
  };

  // 1. BeeSound (weighted by TBON bee gate + SNR quality)
  const acousticValid = Boolean(params.acoustic && params.acoustic.beeGateConfidence >= 0.45);
  if (acousticValid && params.acoustic) {
    modalitiesUsed.push("acoustic");
    const a = params.acoustic;
    const snrFactor = typeof a.snrDb === "number" ? clamp((a.snrDb + 5) / 25, 0.4, 1.0) : 0.85;
    const w = 0.30 * a.beeGateConfidence * snrFactor;
    const acousticHealth = Math.round(
      clamp(
        a.probabilities.Healthy * 100 -
          a.probabilities.Queenless * 35 -
          a.probabilities.Stressed * 30 -
          a.probabilities.Swarming * 25,
        0,
        100,
      ),
    );
    modalityHealthScores.push(acousticHealth);
    modalityWeights.push(w);

    addRisk("Queenless Colony Stress", a.probabilities.Queenless, "BeeSound v5.0");
    addRisk("Swarming / Colony Agitation", a.probabilities.Swarming, "BeeSound v5.0");
    addRisk("Thermal / Colony Stress", a.probabilities.Stressed, "BeeSound v5.0");
  }

  // 2. BeeVision (highest reliability when not flagged uncertain)
  if (params.vision) {
    modalitiesUsed.push("vision");
    const v = params.vision;
    const miteRate =
      v.beeCount > 0 ? (v.varroaMitesDetected / v.beeCount) * 100 : v.varroaMitesDetected > 0 ? 5 : 0;
    const varroaVisionRisk = Math.min(
      0.99,
      miteRate >= 3 ? 0.92 : miteRate >= 1.5 ? 0.72 : v.varroaMitesDetected > 0 ? 0.55 : 0.05,
    );
    const clsLower = (v.calibratedClass || "healthy").toLowerCase();
    const isDiseaseCls = clsLower !== "healthy" && !v.uncertain;
    const visionPenalty =
      (varroaVisionRisk >= 0.55 ? varroaVisionRisk * 45 : 0) +
      (isDiseaseCls ? v.calibratedConfidence * 40 : 0);
    const visionHealth = Math.round(clamp(100 - visionPenalty, 0, 100));
    const w = v.uncertain ? 0.15 : 0.40 * Math.max(0.5, v.calibratedConfidence);
    modalityHealthScores.push(visionHealth);
    modalityWeights.push(w);

    if (varroaVisionRisk >= 0.45) {
      addRisk("Varroa Destructor", varroaVisionRisk, "BeeVision YOLOv8n");
    }
    if (isDiseaseCls) {
      if (clsLower.includes("varroa")) addRisk("Varroa Destructor", v.calibratedConfidence, "BeeVision EfficientNetV2-S");
      else if (clsLower.includes("missing queen")) addRisk("Queenless Colony Stress", v.calibratedConfidence, "BeeVision EfficientNetV2-S");
      else if (clsLower.includes("robbed")) addRisk("Hive Robbing Stress", v.calibratedConfidence, "BeeVision EfficientNetV2-S");
      else if (clsLower.includes("ant")) addRisk("Ant Pest Pressure", v.calibratedConfidence, "BeeVision EfficientNetV2-S");
    }
  }

  // 3. Hive-Air / ApiSense (Stasiowska et al., Sensors 2026)
  if (params.hiveAir && params.hiveAir.latestFeatures) {
    modalitiesUsed.push("hive_air");
    const h = params.hiveAir;
    const airPenalty = h.chalkbrood.risk * 42 + h.nosema.risk * 38;
    const airHealth = Math.round(clamp(100 - airPenalty, 0, 100));
    modalityHealthScores.push(airHealth);
    modalityWeights.push(0.35);

    addRisk("Chalkbrood (Ascosphaera apis)", h.chalkbrood.risk, "ApiSense Hive-Air (P10 Temp + VOC)");
    addRisk("Nosemosis (Vairimorpha/Nosema)", h.nosema.risk, "ApiSense Hive-Air (VOC + Gas Resistance)");
  }

  // 4. Thermal Phenology (Zero-fabrication: only when real finite telemetry fields are present)
  const tp = params.thermalPhenology;
  const hasThermalTelemetry = Boolean(
    tp &&
      (isFiniteNum(tp.broodTempC) ||
        isFiniteNum(tp.thermoregulationIndex) ||
        isFiniteNum(tp.ferrariSwarmDropC)),
  );
  const ferrariDropActive = Boolean(tp && isFiniteNum(tp.ferrariSwarmDropC) && tp.ferrariSwarmDropC >= 1.5);
  const heatStressActive = Boolean(tp && isFiniteNum(tp.broodTempC) && tp.broodTempC >= 37.5);
  const lowTiActive = Boolean(tp && isFiniteNum(tp.thermoregulationIndex) && tp.thermoregulationIndex < 0.72);
  const broodBreakTi = Boolean(tp && isFiniteNum(tp.thermoregulationIndex) && tp.thermoregulationIndex < 0.65);

  if (hasThermalTelemetry && tp) {
    modalitiesUsed.push("thermal_phenology");
    let thermalHealth = 100;
    if (isFiniteNum(tp.broodTempC)) {
      if (tp.broodTempC >= 37.5) {
        const heatScore = clamp(0.72 + (tp.broodTempC - 37.5) * 0.12, 0.72, 0.96);
        addRisk("Thermal / Colony Stress", heatScore, "ApiSense Thermal Phenology");
        thermalHealth -= 35;
      } else if (tp.broodTempC < 31.5) {
        const chillScore = clamp(0.55 + (31.5 - tp.broodTempC) * 0.12, 0.55, 0.9);
        addRisk("Brood Chill / Thermoregulation Loss", chillScore, "ApiSense Thermal Phenology");
        thermalHealth -= 25;
      }
    }
    if (isFiniteNum(tp.thermoregulationIndex) && tp.thermoregulationIndex < 0.65) {
      const tiScore = clamp(0.58 + (0.65 - tp.thermoregulationIndex) * 1.1, 0.58, 0.92);
      addRisk("Queenless Colony Stress", tiScore, "ApiSense Thermal TI");
      thermalHealth -= (0.65 - tp.thermoregulationIndex) * 65;
    }
    if (isFiniteNum(tp.ferrariSwarmDropC) && tp.ferrariSwarmDropC >= 1.5) {
      const swarmThermScore = clamp(0.72 + (tp.ferrariSwarmDropC - 1.5) * 0.12, 0.72, 0.94);
      addRisk("Swarming / Colony Agitation", swarmThermScore, "Ferrari Thermal Drop");
      thermalHealth -= 22;
    }
    modalityHealthScores.push(Math.round(clamp(thermalHealth, 0, 100)));
    modalityWeights.push(0.28);
  }

  // 5. Weight Phenology (Zero-fabrication: only when real scale telemetry is present)
  const wp = params.weightPhenology;
  const hasWeightTelemetry = Boolean(
    wp &&
      (isFiniteNum(wp.wcrawGPerDay) ||
        isFiniteNum(wp.negativeWcrawDays) ||
        wp.suddenExodusDetected === true),
  );
  const negWcrawDays = wp && isFiniteNum(wp.negativeWcrawDays) ? wp.negativeWcrawDays : 0;
  const wcrawGPerDay = wp && isFiniteNum(wp.wcrawGPerDay) ? wp.wcrawGPerDay : 0;
  const suddenExodus = Boolean(wp && wp.suddenExodusDetected === true);

  if (hasWeightTelemetry && wp) {
    modalitiesUsed.push("weight_phenology");
    let weightHealth = 100;
    if (suddenExodus) {
      addRisk("Sudden Colony Exodus / Swarm", 0.88, "PLIP Scale Weight");
      weightHealth -= 35;
    }
    if (negWcrawDays >= 14 || (negWcrawDays >= 7 && wcrawGPerDay <= -40)) {
      const dearthScore = clamp(0.55 + negWcrawDays * 0.02, 0.55, 0.9);
      addRisk("Seasonal Forage Dearth", dearthScore, "PLIP Scale WCRAW");
      weightHealth -= 28;
    } else if (negWcrawDays >= 7) {
      weightHealth -= 12;
    }
    modalityHealthScores.push(Math.round(clamp(weightHealth, 0, 100)));
    modalityWeights.push(0.25);
  }

  // 6. Satellite EO (STRICT Zero-Fabrication Guard: ONLY active when satelliteStatus === "valid")
  const sat = params.satellite;
  const satelliteValid = Boolean(
    sat &&
      sat.satelliteStatus === "valid" &&
      (isFiniteNum(sat.ndmiCanopyMoisture) ||
        isFiniteNum(sat.ndviDelta14d) ||
        typeof sat.forageDearthRisk === "string"),
  );
  const satNdmi = satelliteValid && sat && isFiniteNum(sat.ndmiCanopyMoisture) ? sat.ndmiCanopyMoisture : null;
  const satDelta14d = satelliteValid && sat && isFiniteNum(sat.ndviDelta14d) ? sat.ndviDelta14d : null;
  const satDearthRisk =
    satelliteValid && sat && typeof sat.forageDearthRisk === "string"
      ? sat.forageDearthRisk.trim().toLowerCase()
      : "";
  const satDearthHigh = satDearthRisk === "high" || (satNdmi !== null && satNdmi < 0.0);

  if (satelliteValid) {
    modalitiesUsed.push("satellite");
    let satHealth = 100;
    if (satDearthHigh) {
      addRisk("Seasonal Forage Dearth", 0.78, "Sentinel-2 L2A (CDSE)");
      satHealth -= 28;
    } else if (satDearthRisk === "moderate" || (satNdmi !== null && satNdmi < 0.2) || (satDelta14d !== null && satDelta14d < -0.05)) {
      addRisk("Seasonal Forage Dearth", 0.5, "Sentinel-2 L2A (CDSE)");
      satHealth -= 14;
    }
    modalityHealthScores.push(Math.round(clamp(satHealth, 0, 100)));
    modalityWeights.push(0.15);
  }

  // Parallel Swarm & Absconding Risk Tracks (PRD-05 v3.2)
  const acousticSwarmProb = acousticValid && params.acoustic ? params.acoustic.probabilities.Swarming : 0;
  const acousticStressedProb = acousticValid && params.acoustic ? params.acoustic.probabilities.Stressed : 0;
  const swarmReasons: string[] = [];
  if (acousticSwarmProb >= 0.35) {
    swarmReasons.push(`500-600 Hz swarm acoustic signal (${Math.round(acousticSwarmProb * 100)}%)`);
  }
  if (ferrariDropActive && tp && isFiniteNum(tp.ferrariSwarmDropC)) {
    swarmReasons.push(`Ferrari pre-swarm thermal drop (${tp.ferrariSwarmDropC.toFixed(1)}°C)`);
  }
  if (suddenExodus && (acousticSwarmProb >= 0.55 || ferrariDropActive)) {
    swarmReasons.push("Sudden PLIP scale biomass exodus");
  }

  const rawSwarmProb = clamp(
    0.55 * acousticSwarmProb +
      (ferrariDropActive ? 0.35 : 0) +
      (suddenExodus && (acousticSwarmProb >= 0.55 || ferrariDropActive) ? 0.25 : 0),
    0,
    0.99,
  );
  let swarmStage: ColonyRiskTrack["stage"] = "none";
  if (suddenExodus && (acousticSwarmProb >= 0.55 || ferrariDropActive)) {
    swarmStage = "departed";
  } else if ((acousticSwarmProb >= 0.75 && ferrariDropActive) || rawSwarmProb >= 0.8) {
    swarmStage = "imminent";
  } else if (acousticSwarmProb >= 0.55 || ferrariDropActive || rawSwarmProb >= 0.55) {
    swarmStage = "prepare";
  } else if (acousticSwarmProb >= 0.3) {
    swarmStage = "watch";
  }
  const sensorsConnected = modalitiesUsed.some(
    (m) => m === "hive_air" || m === "thermal_phenology" || m === "weight_phenology",
  );

  const swarmTrack: ColonyRiskTrack = {
    stage: swarmStage,
    probability: Number(rawSwarmProb.toFixed(4)),
    reasons: swarmReasons,
    playbook: buildDualTrackPlaybook(
      "swarm",
      swarmStage,
      Number(rawSwarmProb.toFixed(4)),
      swarmReasons,
      sensorsConnected,
    ),
  };

  const abscondReasons: string[] = [];
  if (negWcrawDays >= 7) {
    abscondReasons.push(`Negative WCRAW streak (${negWcrawDays} days)`);
  }
  if (lowTiActive && tp && isFiniteNum(tp.thermoregulationIndex)) {
    abscondReasons.push(`Weakened brood thermoregulation (TI=${tp.thermoregulationIndex.toFixed(2)})`);
  }
  if (heatStressActive && tp && isFiniteNum(tp.broodTempC)) {
    abscondReasons.push(`Brood interior heat stress (${tp.broodTempC.toFixed(1)}°C)`);
  }
  if (satDearthHigh) {
    abscondReasons.push("Sentinel-2 canopy moisture drought / forage dearth");
  }
  if (acousticStressedProb >= 0.5) {
    abscondReasons.push(`Colony agitation acoustics (${Math.round(acousticStressedProb * 100)}%)`);
  }
  const dearthContext = negWcrawDays >= 7 || lowTiActive || satDearthHigh || heatStressActive;
  if (suddenExodus && dearthContext) {
    abscondReasons.push("Sudden PLIP scale exodus under dearth/disturbance stress");
  }

  const rawAbscondProb = clamp(
    (negWcrawDays >= 14 ? 0.38 : negWcrawDays >= 7 ? 0.2 : 0) +
      (broodBreakTi ? 0.28 : lowTiActive ? 0.16 : 0) +
      (heatStressActive ? 0.35 : 0) +
      (satDearthHigh ? 0.25 : 0) +
      0.32 * acousticStressedProb +
      (suddenExodus && dearthContext ? 0.3 : 0),
    0,
    0.99,
  );
  let abscondStage: ColonyRiskTrack["stage"] = "none";
  if (suddenExodus && dearthContext) {
    abscondStage = "departed";
  } else if (
    (heatStressActive && acousticStressedProb >= 0.6) ||
    (negWcrawDays >= 14 && lowTiActive && satDearthHigh) ||
    rawAbscondProb >= 0.8
  ) {
    abscondStage = "imminent";
  } else if ((negWcrawDays >= 14 && (lowTiActive || satDearthHigh)) || rawAbscondProb >= 0.55) {
    abscondStage = "prepare";
  } else if (negWcrawDays >= 7 || lowTiActive || heatStressActive || satDearthHigh || rawAbscondProb >= 0.25) {
    abscondStage = "watch";
  }
  const abscondingTrack: ColonyRiskTrack = {
    stage: abscondStage,
    probability: Number(rawAbscondProb.toFixed(4)),
    reasons: abscondReasons,
    playbook: buildDualTrackPlaybook(
      "absconding",
      abscondStage,
      Number(rawAbscondProb.toFixed(4)),
      abscondReasons,
      sensorsConnected,
    ),
  };

  if (modalitiesUsed.length === 0) {
    const emptyAssessment: MultiModalColonyAssessment = {
      fusedHealthScore: 0,
      status: "Uncertain",
      alertTriggered: false,
      uncertain: true,
      modalitiesUsed: [],
      crossModalAgreement: 0,
      dominantRisks: [],
      recommendations: [
        "No valid hive check available yet. Capture a clear brood or entrance photo, record a 10-second hive audio clip, or sync your hive sensor.",
      ],
      swarmTrack,
      abscondingTrack,
    };
    emptyAssessment.playbooks = buildPlaybooksFromFusion(emptyAssessment);
    return emptyAssessment;
  }

  const totalW = modalityWeights.reduce((a, b) => a + b, 0) || 1;
  const fusedHealthScore = Math.round(
    modalityHealthScores.reduce((acc, s, i) => acc + s * modalityWeights[i], 0) / totalW,
  );

  // Agreement = 1 - normalized spread across active modalities
  const spread =
    modalityHealthScores.length > 1
      ? (Math.max(...modalityHealthScores) - Math.min(...modalityHealthScores)) / 100
      : 0.1;
  const crossModalAgreement = Number(clamp(1 - spread, 0, 1).toFixed(3));

  const dominantRisks = Array.from(riskMap.entries())
    .map(([condition, data]) => {
      // Cross-modal corroboration boosts confidence when >=2 independent sensors agree
      const maxS = Math.max(...data.scores);
      const fusedScore = Number(
        Math.min(0.99, data.sources.length >= 2 ? maxS + 0.08 * (1 - maxS) : maxS).toFixed(4),
      );
      const severity: "Low" | "Medium" | "High" | "Critical" =
        fusedScore >= 0.85 ? "Critical" : fusedScore >= 0.68 ? "High" : fusedScore >= 0.45 ? "Medium" : "Low";
      return { condition, score: fusedScore, sources: data.sources, severity };
    })
    .sort((a, b) => b.score - a.score);

  const topRisk = dominantRisks[0];
  const uncertain =
    Boolean(params.vision?.uncertain && modalitiesUsed.length === 1) ||
    (Boolean(topRisk) && topRisk.score < alertThreshold && topRisk.score >= 0.35 && crossModalAgreement < 0.65);

  const alertTriggered = !uncertain && Boolean(topRisk && topRisk.score >= alertThreshold);

  let status: MultiModalColonyAssessment["status"] = "Healthy";
  if (uncertain) status = "Uncertain";
  else if (topRisk && topRisk.severity === "Critical") status = "Critical";
  else if (alertTriggered || fusedHealthScore < 65) status = "Warning";
  else if (fusedHealthScore < 82) status = "Watch";

  const recommendations: string[] = [];
  if (uncertain) {
    recommendations.push(
      "Uncertain cross-modal signal (no alert triggered): verify with a second modality (300-bee alcohol wash, 10s entrance audio, or brood frame photo) before treating.",
    );
  }
  if (topRisk && alertTriggered) {
    recommendations.push(
      `Corroborated ${topRisk.condition} alert (${Math.round(topRisk.score * 100)}% calibrated score via ${topRisk.sources.join(" + ")}): inspect hive within 24-48h.`,
    );
  }
  if (params.hiveAir?.recommendations.length) {
    recommendations.push(...params.hiveAir.recommendations.slice(0, 2));
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `All ${modalitiesUsed.length} active sensing modalities agree the colony is healthy (score ${fusedHealthScore}/100). Continue 14-day routine inspections.`,
    );
  }

  const assessment: MultiModalColonyAssessment = {
    fusedHealthScore,
    status,
    alertTriggered,
    uncertain,
    modalitiesUsed,
    crossModalAgreement,
    dominantRisks,
    recommendations,
    swarmTrack,
    abscondingTrack,
  };
  assessment.playbooks = buildPlaybooksFromFusion(assessment);
  return assessment;
}
