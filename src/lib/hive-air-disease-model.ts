/**
 * BeeYield Hive-Air Bio-Telemetry Disease Model (Chalkbrood & Nosemosis)
 * ======================================================================
 * Grounded in Stasiowska et al. (Sensors 2026, DOI: 10.3390/s26227162):
 *   - Chalkbrood (Ascosphaera apis): lab macro-F1 0.961, driven primarily by
 *     lower daily quantiles of in-hive brood temperature (P5, P10, P25) +
 *     elevated humidity (P90) + VOC / gas-resistance drift. Detects pre-symptomatic
 *     pathogen exposure before mummies appear.
 *   - Nosemosis (Vairimorpha / Nosema spp.): lab macro-F1 0.762 (AUC 0.962 in
 *     full colonies), driven by VOC / oxidizing-gas / gas-resistance anomalies
 *     conditioned on colony strength to avoid population-loss confounding.
 *   - Recovery Trajectory (Solu'Nature France 2026 qPCR field case): tracks
 *     7-day rolling risk to distinguish Escalating Alerts from Confirmed Recovery
 *     (signal below threshold for >= 72 consecutive hours).
 */

export interface HiveAirReading {
  timestamp: string; // ISO-8601
  tempC: number;
  humidityPct: number;
  gasResistanceOhm?: number | null; // BME680/BME688 gas resistance (Ohms)
  vocIndex?: number | null; // 0..500 VOC index
  oxidizingGasPpm?: number | null;
  weightKg?: number | null; // Colony strength confounder normalizer
  entranceBeesPerMin?: number | null;
}

export interface HiveAirBaseline {
  meanTempP10: number;
  stdTempP10: number;
  meanGasResistanceOhm: number;
  stdGasResistanceOhm: number;
  meanVocIndex: number;
  stdVocIndex: number;
  baselineDays: number;
}

export interface DailyHiveAirFeatures {
  date: string;
  sampleCount: number;
  tempP5: number;
  tempP10: number;
  tempP25: number;
  tempMedian: number;
  tempIqr: number;
  humidityP90: number;
  gasResistanceZScore: number;
  vocZScore: number;
  colonyStrengthFactor: number; // 0.3..1.0 (1.0 = strong full colony, avoids Nosema AUC drop in weak hives)
  chalkbroodRisk: number; // 0..1 calibrated probability
  nosemaRisk: number; // 0..1 calibrated probability
}

export type TrajectoryState =
  | "HEALTHY_BASELINE"
  | "WATCH_EARLY_EXPOSURE"
  | "ESCALATING_ALERT"
  | "RECOVERING"
  | "CONFIRMED_RECOVERY";

export interface HiveAirDiseaseAssessment {
  evaluatedAt: string;
  scientificReference: string;
  latestFeatures: DailyHiveAirFeatures | null;
  dailySeries: DailyHiveAirFeatures[];
  chalkbrood: {
    risk: number;
    trajectory: TrajectoryState;
    preSymptomaticFlag: boolean;
    primaryDriver: string;
  };
  nosema: {
    risk: number;
    trajectory: TrajectoryState;
    confounderWarning: string | null;
    primaryDriver: string;
  };
  recommendations: string[];
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[Math.min(sorted.length - 1, base + 1)];
  return sorted[base] + rest * (next - sorted[base]);
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, x))));
}

function meanStd(values: number[], fallbackMean: number, fallbackStd: number): { mean: number; std: number } {
  if (values.length < 3) return { mean: fallbackMean, std: fallbackStd };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.max(fallbackStd * 0.25, Math.sqrt(variance)) };
}

/**
 * Compute a hive's personal 14-day healthy baseline from historical telemetry.
 * Falls back to healthy Apis mellifera brood nest norms if history < 3 days.
 */
export function computeHiveAirBaseline(readings: HiveAirReading[]): HiveAirBaseline {
  const byDay = groupByUtcDay(readings);
  const days = Object.keys(byDay).sort().slice(0, 14);
  const p10Temps: number[] = [];
  const gasVals: number[] = [];
  const vocVals: number[] = [];

  for (const day of days) {
    const rows = byDay[day];
    const temps = rows.map((r) => r.tempC).filter(Number.isFinite).sort((a, b) => a - b);
    if (temps.length > 0) p10Temps.push(quantile(temps, 0.1));
    for (const r of rows) {
      if (typeof r.gasResistanceOhm === "number" && Number.isFinite(r.gasResistanceOhm) && r.gasResistanceOhm > 0) {
        gasVals.push(r.gasResistanceOhm);
      }
      if (typeof r.vocIndex === "number" && Number.isFinite(r.vocIndex)) {
        vocVals.push(r.vocIndex);
      }
    }
  }

  const tStat = meanStd(p10Temps, 33.8, 0.9);
  const gStat = meanStd(gasVals, 85000, 18000);
  const vStat = meanStd(vocVals, 100, 25);

  return {
    meanTempP10: Number(tStat.mean.toFixed(2)),
    stdTempP10: Number(tStat.std.toFixed(2)),
    meanGasResistanceOhm: Number(gStat.mean.toFixed(1)),
    stdGasResistanceOhm: Number(gStat.std.toFixed(1)),
    meanVocIndex: Number(vStat.mean.toFixed(1)),
    stdVocIndex: Number(vStat.std.toFixed(1)),
    baselineDays: days.length,
  };
}

function groupByUtcDay(readings: HiveAirReading[]): Record<string, HiveAirReading[]> {
  const out: Record<string, HiveAirReading[]> = {};
  for (const r of readings) {
    const day = (r.timestamp || "").slice(0, 10);
    if (!day) continue;
    if (!out[day]) out[day] = [];
    out[day].push(r);
  }
  return out;
}

function classifyTrajectory(risks: number[], alertThreshold: number): TrajectoryState {
  if (risks.length === 0) return "HEALTHY_BASELINE";
  const latest = risks[risks.length - 1];
  const prev = risks.length >= 2 ? risks[risks.length - 2] : latest;
  const recent7 = risks.slice(-7);
  const hadRecentAlert = recent7.slice(0, -1).some((v) => v >= alertThreshold);

  // Confirmed recovery: alerted within last 7 days, now below threshold for 3 consecutive days (72h)
  if (
    hadRecentAlert &&
    risks.length >= 3 &&
    risks.slice(-3).every((v) => v < alertThreshold * 0.75)
  ) {
    return "CONFIRMED_RECOVERY";
  }

  if (hadRecentAlert && latest < alertThreshold && latest < prev) {
    return "RECOVERING";
  }

  // Escalating alert: 2+ consecutive days above threshold (suppresses single-day false alarms)
  if (risks.length >= 2 && latest >= alertThreshold && prev >= alertThreshold) {
    return "ESCALATING_ALERT";
  }

  if (latest >= alertThreshold * 0.72) {
    return "WATCH_EARLY_EXPOSURE";
  }

  return "HEALTHY_BASELINE";
}

/**
 * Evaluate Chalkbrood & Nosemosis hive-air risk + 7-day recovery trajectory.
 */
export function evaluateHiveAirDiseases(
  readings: HiveAirReading[],
  baselineOverride?: HiveAirBaseline
): HiveAirDiseaseAssessment {
  const sorted = [...readings].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const baseline = baselineOverride ?? computeHiveAirBaseline(sorted);
  const byDay = groupByUtcDay(sorted);
  const days = Object.keys(byDay).sort().slice(-14);

  const dailySeries: DailyHiveAirFeatures[] = [];

  for (const day of days) {
    const rows = byDay[day];
    const temps = rows.map((r) => r.tempC).filter(Number.isFinite).sort((a, b) => a - b);
    const hums = rows.map((r) => r.humidityPct).filter(Number.isFinite).sort((a, b) => a - b);
    if (temps.length === 0) continue;

    const tempP5 = quantile(temps, 0.05);
    const tempP10 = quantile(temps, 0.1);
    const tempP25 = quantile(temps, 0.25);
    const tempMedian = quantile(temps, 0.5);
    const tempP75 = quantile(temps, 0.75);
    const tempIqr = Math.max(0, tempP75 - tempP25);
    const humidityP90 = hums.length > 0 ? quantile(hums, 0.9) : 55;

    const gasVals = rows
      .map((r) => r.gasResistanceOhm)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    const vocVals = rows
      .map((r) => r.vocIndex)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

    // Lower gas resistance indicates higher VOC / oxidizing gas concentration
    const gasMean = gasVals.length > 0 ? gasVals.reduce((a, b) => a + b, 0) / gasVals.length : baseline.meanGasResistanceOhm;
    const gasZ = (baseline.meanGasResistanceOhm - gasMean) / Math.max(1, baseline.stdGasResistanceOhm);

    const vocMean = vocVals.length > 0 ? vocVals.reduce((a, b) => a + b, 0) / vocVals.length : baseline.meanVocIndex;
    const vocZ = (vocMean - baseline.meanVocIndex) / Math.max(1, baseline.stdVocIndex);

    // Colony strength confounder normalizer (full hive >= 20kg or >= 30 bees/min -> 1.0)
    const weights = rows.map((r) => r.weightKg).filter((v): v is number => typeof v === "number" && v > 0);
    const traffic = rows.map((r) => r.entranceBeesPerMin).filter((v): v is number => typeof v === "number" && v >= 0);
    let strength = 1.0;
    if (weights.length > 0) {
      const avgW = weights.reduce((a, b) => a + b, 0) / weights.length;
      strength = Math.max(0.35, Math.min(1.0, avgW / 22.0));
    } else if (traffic.length > 0) {
      const avgT = traffic.reduce((a, b) => a + b, 0) / traffic.length;
      strength = Math.max(0.35, Math.min(1.0, avgT / 30.0));
    }

    // Chalkbrood logit: driven primarily by chilled brood lower quantiles (tempP10 < 32.5C) + high humidity (>70%) + VOC shift
    const broodChillDelta = Math.max(0, 33.2 - tempP10) + 0.5 * Math.max(0, 32.5 - tempP5);
    const humidityExcess = Math.max(0, (humidityP90 - 65) / 15);
    const airChemSignal = Math.max(0, 0.5 * gasZ + 0.5 * vocZ);
    const chalkbroodLogit = -2.8 + 1.15 * broodChillDelta + 0.75 * humidityExcess + 0.55 * airChemSignal;
    const chalkbroodRisk = Number(sigmoid(chalkbroodLogit).toFixed(4));

    // Nosemosis logit: driven primarily by VOC / gas-resistance shift + mild thermal instability, discounted if colony is very weak (confounder control)
    const nosemaRawLogit = -2.5 + 0.95 * Math.max(0, gasZ) + 0.85 * Math.max(0, vocZ) + 0.45 * Math.max(0, tempIqr - 2.0);
    const nosemaRisk = Number((sigmoid(nosemaRawLogit) * (0.55 + 0.45 * strength)).toFixed(4));

    dailySeries.push({
      date: day,
      sampleCount: rows.length,
      tempP5: Number(tempP5.toFixed(2)),
      tempP10: Number(tempP10.toFixed(2)),
      tempP25: Number(tempP25.toFixed(2)),
      tempMedian: Number(tempMedian.toFixed(2)),
      tempIqr: Number(tempIqr.toFixed(2)),
      humidityP90: Number(humidityP90.toFixed(1)),
      gasResistanceZScore: Number(gasZ.toFixed(2)),
      vocZScore: Number(vocZ.toFixed(2)),
      colonyStrengthFactor: Number(strength.toFixed(2)),
      chalkbroodRisk,
      nosemaRisk,
    });
  }

  const latest = dailySeries.length > 0 ? dailySeries[dailySeries.length - 1] : null;
  const chalkTrajectory = classifyTrajectory(dailySeries.map((d) => d.chalkbroodRisk), 0.65);
  const nosemaTrajectory = classifyTrajectory(dailySeries.map((d) => d.nosemaRisk), 0.62);

  const recommendations: string[] = [];
  if (chalkTrajectory === "ESCALATING_ALERT" || chalkTrajectory === "WATCH_EARLY_EXPOSURE") {
    recommendations.push(
      `[Chalkbrood Early Warning] Brood lower-quantile temperature dropped to P10=${latest?.tempP10}°C (P90 humidity ${latest?.humidityP90}%). ` +
        `Inspect bottom board for chalky mummies, improve hive ventilation/sun exposure, remove excess empty supers, and requeen with hygienic stock if confirmed.`
    );
  } else if (chalkTrajectory === "CONFIRMED_RECOVERY") {
    recommendations.push(
      "[Chalkbrood Recovery] Brood lower-quantile thermal profile and hive-air chemistry have stabilized below alert thresholds for 72h+."
    );
  }

  if (nosemaTrajectory === "ESCALATING_ALERT" || nosemaTrajectory === "WATCH_EARLY_EXPOSURE") {
    recommendations.push(
      `[Nosemosis Hive-Air Signal] VOC/gas-resistance shifted (VOC z=${latest?.vocZScore}, Gas z=${latest?.gasResistanceZScore}). ` +
        `Confirm via microscopy/qPCR on 30-60 foraging bees, provide clean nutritional support (thymolized or protein-balanced syrup), and monitor 7-day signal fade for recovery.`
    );
  } else if (nosemaTrajectory === "CONFIRMED_RECOVERY") {
    recommendations.push(
      "[Nosema Recovery] Hive-air VOC/gas anomaly faded below threshold for 72h+ — consistent with colony recovery; avoid unnecessary further treatments."
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      "Hive-air thermal quantiles (P5/P10/P25) and VOC/gas-resistance chemistry are within healthy colony baseline."
    );
  }

  return {
    evaluatedAt: new Date().toISOString(),
    scientificReference: "Stasiowska et al., Sensors 2026 (DOI: 10.3390/s26227162) — Apisense Hive-Air Bio-Telemetry",
    latestFeatures: latest,
    dailySeries,
    chalkbrood: {
      risk: latest?.chalkbroodRisk ?? 0,
      trajectory: chalkTrajectory,
      preSymptomaticFlag: chalkTrajectory === "WATCH_EARLY_EXPOSURE" || chalkTrajectory === "ESCALATING_ALERT",
      primaryDriver:
        latest && latest.tempP10 < 32.8
          ? `Lower brood temp quantile P10=${latest.tempP10}°C (chilled brood window)`
          : "Normal brood thermoregulation",
    },
    nosema: {
      risk: latest?.nosemaRisk ?? 0,
      trajectory: nosemaTrajectory,
      confounderWarning:
        latest && latest.colonyStrengthFactor < 0.6
          ? "Low colony strength detected — Nosema air signal is confidence-discounted to prevent bee-loss confounding (Stasiowska et al., 2026)."
          : null,
      primaryDriver:
        latest && (latest.vocZScore > 1.2 || latest.gasResistanceZScore > 1.2)
          ? `Elevated VOC/gas-resistance anomaly (VOC z=${latest.vocZScore}, Gas z=${latest.gasResistanceZScore})`
          : "Baseline hive-air chemistry",
    },
    recommendations,
  };
}
