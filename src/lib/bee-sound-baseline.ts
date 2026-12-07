/**
 * Per-Hive Longitudinal Diurnal Acoustic Baseline & Drift Engine.
 *
 * Every beehive box (Langstroth, Kenyan Top-Bar, Log hive), colony size, and
 * microphone placement has its own acoustic resonance. Tracking within-hive
 * deviation against a hive's own rolling baseline (robust median + MAD)
 * outperforms single-clip cross-hive classification in peer-reviewed studies
 * (Ferrari et al., Zgank, Terenzi et al.).
 */

import type { AnalysisResult } from "./bee-sound";

export type HistoricalAcousticScan = {
  id: string;
  hive_label: string;
  recorded_at: string;
  health_state?: string;
  mic_placement?: string | null;
  features?: {
    aggregate?: {
      spectralCentroid?: number;
      spectralFlatness?: number;
      fundamentalHz?: number;
      harmonicity?: number;
      bandEnergy?: Record<string, number>;
    };
    osbhRatio?: number;
  } | null;
};

export type BaselineMetricDrift = {
  metric: string;
  current: number;
  baselineMedian: number;
  zScore: number;
  unit: string;
};

export type HiveBaselineDriftReport = {
  status: "ready" | "building";
  scansUsed: number;
  minScansRequired: number;
  diurnalMatched: boolean;
  /** Root-mean-square robust z-score across tracked acoustic features (≥ 2.0 = notable drift). */
  driftScore: number;
  severity: "normal" | "watch" | "significant";
  summary: string;
  /** Optional warning when current mic_placement differs from the hive's historical baseline placement. */
  placementMismatchWarning?: string | null;
  metrics: BaselineMetricDrift[];
};

const MIN_BASELINE_SCANS = 3;

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Robust scale estimator: 1.4826 * MAD with a physically meaningful floor. */
function robustScale(vals: number[], med: number, floor: number): number {
  const deviations = vals.map((v) => Math.abs(v - med));
  const mad = median(deviations);
  return Math.max(floor, 1.4826 * mad);
}

/**
 * Compare a new acoustic analysis against prior archived scans of the same hive.
 * Prefers prior scans recorded within ±3 hours of the same time-of-day when at
 * least 3 diurnal-matched scans exist, otherwise uses all prior scans of that hive.
 */
export function computeHiveBaselineDrift(
  current: AnalysisResult,
  hiveLabel: string,
  history: HistoricalAcousticScan[],
  recordedAt: Date = new Date(),
  currentMicPlacement?: string | null,
): HiveBaselineDriftReport {
  const normHive = hiveLabel.trim().toLowerCase();
  const candidates = history.filter((h) => {
    if ((h.hive_label || "").trim().toLowerCase() !== normHive) return false;
    return Boolean(h.features?.aggregate?.spectralCentroid != null);
  });

  if (candidates.length < MIN_BASELINE_SCANS) {
    return {
      status: "building",
      scansUsed: candidates.length,
      minScansRequired: MIN_BASELINE_SCANS,
      diurnalMatched: false,
      driftScore: 0,
      severity: "normal",
      summary: `Building per-hive acoustic baseline (${candidates.length}/${MIN_BASELINE_SCANS} archived scans for ${hiveLabel}). Archive ${MIN_BASELINE_SCANS - candidates.length} more scan(s) to unlock longitudinal drift detection.`,
      metrics: [],
    };
  }

  // Prefer diurnal-matched scans (±3 hours circular clock distance) if >= MIN_BASELINE_SCANS exist
  const curHour = recordedAt.getHours() + recordedAt.getMinutes() / 60;
  const diurnal = candidates.filter((h) => {
    const dt = new Date(h.recorded_at);
    if (Number.isNaN(dt.getTime())) return false;
    const hHour = dt.getHours() + dt.getMinutes() / 60;
    const diff = Math.abs(curHour - hHour);
    const circ = Math.min(diff, 24 - diff);
    return circ <= 3.0;
  });

  const diurnalMatched = diurnal.length >= MIN_BASELINE_SCANS;
  const pool = (diurnalMatched ? diurnal : candidates).slice(0, 20);

  // Detect if farmer switched mic placement compared to the hive's dominant baseline placement
  let placementMismatchWarning: string | null = null;
  if (currentMicPlacement) {
    const placementCounts = new Map<string, number>();
    for (const h of pool) {
      if (h.mic_placement) {
        placementCounts.set(h.mic_placement, (placementCounts.get(h.mic_placement) || 0) + 1);
      }
    }
    let dominantPlacement: string | null = null;
    let dominantCount = 0;
    placementCounts.forEach((cnt, pl) => {
      if (cnt > dominantCount) {
        dominantCount = cnt;
        dominantPlacement = pl;
      }
    });
    if (dominantPlacement && dominantPlacement !== currentMicPlacement && dominantCount >= 2) {
      placementMismatchWarning = `Mic placement changed from "${dominantPlacement}" to "${currentMicPlacement}" — acoustic drift may partly reflect mic position rather than colony change.`;
    }
  }

  const extractLow = (be?: Record<string, number>) =>
    be ? (be["100-200"] ?? 0) + (be["200-300"] ?? 0) : null;
  const extractHigh = (be?: Record<string, number>) =>
    be ? (be["1500-3000"] ?? 0) + (be["3000-8000"] ?? 0) : null;

  const metricSpecs: Array<{
    metric: string;
    unit: string;
    current: number;
    floor: number;
    pick: (h: HistoricalAcousticScan) => number | null;
  }> = [
    {
      metric: "Spectral centroid",
      unit: "Hz",
      current: current.aggregate.spectralCentroid,
      floor: 120,
      pick: (h) => h.features?.aggregate?.spectralCentroid ?? null,
    },
    {
      metric: "Spectral flatness",
      unit: "",
      current: current.aggregate.spectralFlatness,
      floor: 0.05,
      pick: (h) => h.features?.aggregate?.spectralFlatness ?? null,
    },
    {
      metric: "Low-band buzz (100–300 Hz)",
      unit: "%",
      current: ((current.aggregate.bandEnergy["100-200"] ?? 0) + (current.aggregate.bandEnergy["200-300"] ?? 0)) * 100,
      floor: 6,
      pick: (h) => {
        const v = extractLow(h.features?.aggregate?.bandEnergy);
        return v != null ? v * 100 : null;
      },
    },
    {
      metric: "High-band noise (1.5–8 kHz)",
      unit: "%",
      current: ((current.aggregate.bandEnergy["1500-3000"] ?? 0) + (current.aggregate.bandEnergy["3000-8000"] ?? 0)) * 100,
      floor: 5,
      pick: (h) => {
        const v = extractHigh(h.features?.aggregate?.bandEnergy);
        return v != null ? v * 100 : null;
      },
    },
    {
      metric: "YIN harmonicity",
      unit: "%",
      current: current.aggregate.harmonicity * 100,
      floor: 8,
      pick: (h) =>
        h.features?.aggregate?.harmonicity != null ? h.features.aggregate.harmonicity * 100 : null,
    },
  ];

  const metrics: BaselineMetricDrift[] = [];
  for (const spec of metricSpecs) {
    const histVals = pool.map(spec.pick).filter((v): v is number => v != null && Number.isFinite(v));
    if (histVals.length < MIN_BASELINE_SCANS) continue;
    const med = median(histVals);
    const scale = robustScale(histVals, med, spec.floor);
    const z = (spec.current - med) / scale;
    metrics.push({
      metric: spec.metric,
      current: Number(spec.current.toFixed(2)),
      baselineMedian: Number(med.toFixed(2)),
      zScore: Number(z.toFixed(2)),
      unit: spec.unit,
    });
  }

  const rmsZ =
    metrics.length > 0
      ? Math.sqrt(metrics.reduce((acc, m) => acc + m.zScore * m.zScore, 0) / metrics.length)
      : 0;
  const driftScore = Number(rmsZ.toFixed(2));
  const severity: HiveBaselineDriftReport["severity"] =
    driftScore >= 2.2 ? "significant" : driftScore >= 1.3 ? "watch" : "normal";

  const topMover = [...metrics].sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore))[0];
  const scope = diurnalMatched ? "diurnal (±3 h) baseline" : "rolling hive baseline";
  const summary =
    severity === "significant"
      ? `Significant acoustic drift (${driftScore}σ vs ${pool.length}-scan ${scope})${topMover ? ` — largest shift in ${topMover.metric} (${topMover.zScore > 0 ? "+" : ""}${topMover.zScore}σ)` : ""}. Inspect this hive.`
      : severity === "watch"
      ? `Moderate shift (${driftScore}σ vs ${pool.length}-scan ${scope}). Re-scan within 24–48 h to confirm trend.`
      : `Stable within normal range (${driftScore}σ vs ${pool.length}-scan ${scope}).`;

  return {
    status: "ready",
    scansUsed: pool.length,
    minScansRequired: MIN_BASELINE_SCANS,
    diurnalMatched,
    driftScore,
    severity,
    summary,
    placementMismatchWarning,
    metrics,
  };
}
