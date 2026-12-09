/**
 * BeeYield Multi-Modal Late-Fusion Colony Health Engine
 * =====================================================
 * Fuses calibrated outputs from all three BeeYield sensing modalities:
 *   1. BeeSound v4.1 (2D Log-Mel CNN + TBON Bee Gate)
 *   2. BeeVision v2.1 (Varroa YOLOv8n + Calibrated EfficientNetV2-S with TTA)
 *   3. Hive-Air / ApiSense (Stasiowska et al. Sensors 2026: P5/P10/P25 temp, VOC, gas resistance)
 *
 * Enforces:
 *   - Uncertainty-weighted reliability fusion (missing or low-confidence modalities never dominate)
 *   - Cross-modal agreement boost & conflict detection
 *   - Beekeeper safety gate: "UNCERTAIN -> NO ALERT" when calibrated confidence < threshold
 */

import type { HiveAirDiseaseAssessment } from "./hive-air-disease-model";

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

export interface MultiModalColonyAssessment {
  fusedHealthScore: number; // 0..100
  status: "Healthy" | "Watch" | "Warning" | "Critical" | "Uncertain";
  alertTriggered: boolean;
  uncertain: boolean;
  modalitiesUsed: Array<"acoustic" | "vision" | "hive_air">;
  crossModalAgreement: number; // 0..1
  dominantRisks: Array<{
    condition: string;
    score: number;
    sources: string[];
    severity: "Low" | "Medium" | "High" | "Critical";
  }>;
  recommendations: string[];
}

export function fuseColonyModalities(params: {
  acoustic?: AcousticModalityInput | null;
  vision?: VisionModalityInput | null;
  hiveAir?: HiveAirDiseaseAssessment | null;
  alertThreshold?: number;
}): MultiModalColonyAssessment {
  const alertThreshold = params.alertThreshold ?? 0.65;
  const modalitiesUsed: Array<"acoustic" | "vision" | "hive_air"> = [];
  const modalityHealthScores: number[] = [];
  const modalityWeights: number[] = [];

  const riskMap = new Map<string, { scores: number[]; sources: string[] }>();
  const addRisk = (condition: string, score: number, source: string) => {
    if (score < 0.2) return;
    const entry = riskMap.get(condition) ?? { scores: [], sources: [] };
    entry.scores.push(score);
    if (!entry.sources.includes(source)) entry.sources.push(source);
    riskMap.set(condition, entry);
  };

  // 1. BeeSound v4.1 (weighted by TBON bee gate + SNR quality)
  if (params.acoustic && params.acoustic.beeGateConfidence >= 0.45) {
    modalitiesUsed.push("acoustic");
    const a = params.acoustic;
    const snrFactor = typeof a.snrDb === "number" ? Math.max(0.4, Math.min(1.0, (a.snrDb + 5) / 25)) : 0.85;
    const w = 0.30 * a.beeGateConfidence * snrFactor;
    const acousticHealth = Math.round(
      Math.max(0, Math.min(100, a.probabilities.Healthy * 100 - a.probabilities.Queenless * 35 - a.probabilities.Stressed * 30 - a.probabilities.Swarming * 25))
    );
    modalityHealthScores.push(acousticHealth);
    modalityWeights.push(w);

    addRisk("Queenless Colony Stress", a.probabilities.Queenless, "BeeSound v4.1");
    addRisk("Swarming / Colony Agitation", a.probabilities.Swarming, "BeeSound v4.1");
    addRisk("Thermal / Colony Stress", a.probabilities.Stressed, "BeeSound v4.1");
  }

  // 2. BeeVision v2.1 (highest reliability when not flagged uncertain)
  if (params.vision) {
    modalitiesUsed.push("vision");
    const v = params.vision;
    const miteRate = v.beeCount > 0 ? (v.varroaMitesDetected / v.beeCount) * 100 : v.varroaMitesDetected > 0 ? 5 : 0;
    const varroaVisionRisk = Math.min(0.99, miteRate >= 3 ? 0.92 : miteRate >= 1.5 ? 0.72 : v.varroaMitesDetected > 0 ? 0.55 : 0.05);
    const clsLower = (v.calibratedClass || "healthy").toLowerCase();
    const isDiseaseCls = clsLower !== "healthy" && !v.uncertain;
    const visionPenalty =
      (varroaVisionRisk >= 0.55 ? varroaVisionRisk * 45 : 0) +
      (isDiseaseCls ? v.calibratedConfidence * 40 : 0);
    const visionHealth = Math.round(Math.max(0, Math.min(100, 100 - visionPenalty)));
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
    const airHealth = Math.round(Math.max(0, Math.min(100, 100 - airPenalty)));
    modalityHealthScores.push(airHealth);
    modalityWeights.push(0.35);

    addRisk("Chalkbrood (Ascosphaera apis)", h.chalkbrood.risk, "ApiSense Hive-Air (P10 Temp + VOC)");
    addRisk("Nosemosis (Vairimorpha/Nosema)", h.nosema.risk, "ApiSense Hive-Air (VOC + Gas Resistance)");
  }

  if (modalitiesUsed.length === 0) {
    return {
      fusedHealthScore: 0,
      status: "Uncertain",
      alertTriggered: false,
      uncertain: true,
      modalitiesUsed: [],
      crossModalAgreement: 0,
      dominantRisks: [],
      recommendations: [
        "No valid sensor modality available. Capture a clear brood/entrance photo, 10s hive audio, or sync ApiSense telemetry.",
      ],
    };
  }

  const totalW = modalityWeights.reduce((a, b) => a + b, 0) || 1;
  const fusedHealthScore = Math.round(
    modalityHealthScores.reduce((acc, s, i) => acc + s * modalityWeights[i], 0) / totalW
  );

  // Agreement = 1 - normalized spread across active modalities
  const spread =
    modalityHealthScores.length > 1
      ? (Math.max(...modalityHealthScores) - Math.min(...modalityHealthScores)) / 100
      : 0.1;
  const crossModalAgreement = Number(Math.max(0, Math.min(1, 1 - spread)).toFixed(3));

  const dominantRisks = Array.from(riskMap.entries())
    .map(([condition, data]) => {
      // Cross-modal corroboration boosts confidence when >=2 independent sensors agree
      const maxS = Math.max(...data.scores);
      const fusedScore = Number(
        Math.min(0.99, data.sources.length >= 2 ? maxS + 0.08 * (1 - maxS) : maxS).toFixed(4)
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
      "Uncertain cross-modal signal (no alert triggered): verify with a second modality (300-bee alcohol wash, 10s entrance audio, or brood frame photo) before treating."
    );
  }
  if (topRisk && alertTriggered) {
    recommendations.push(
      `Corroborated ${topRisk.condition} alert (${Math.round(topRisk.score * 100)}% calibrated score via ${topRisk.sources.join(" + ")}): inspect hive within 24-48h.`
    );
  }
  if (params.hiveAir?.recommendations.length) {
    recommendations.push(...params.hiveAir.recommendations.slice(0, 2));
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `All ${modalitiesUsed.length} active sensing modalities agree the colony is healthy (score ${fusedHealthScore}/100). Continue 14-day routine inspections.`
    );
  }

  return {
    fusedHealthScore,
    status,
    alertTriggered,
    uncertain,
    modalitiesUsed,
    crossModalAgreement,
    dominantRisks,
    recommendations,
  };
}
