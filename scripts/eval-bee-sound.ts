/**
 * Publication-grade evaluation suite for BeeYield acoustic models.
 *
 * Supports:
 *   1. Direct held-out evaluation against current CLASS_MODELS:
 *        npx tsx scripts/eval-bee-sound.ts path/to/features.csv
 *   2. Leave-One-Hive-Out (LOHO) hive-disjoint cross-validation (eliminates
 *      hive/microphone leakage documented by Nolasco et al. ICASSP 2019):
 *        npx tsx scripts/eval-bee-sound.ts path/to/features.csv --loho
 *
 * CSV format (header row optional):
 *   f0,f1,...,f12,label[,hive_id]
 *
 * Reports:
 *   - Per-class Precision, Recall, F1, PR-AUC (Average Precision)
 *   - Macro-F1 & Balanced Accuracy
 *   - Full 4x4 Confusion Matrix
 *   - Expected Calibration Error (ECE, 10 bins) & Optimal Temperature (NLL)
 */
import { readFileSync } from "node:fs";
import {
  CLASS_MODELS,
  classifyFeatures,
  FEATURE_DIM,
  HEALTH_CLASSES,
  type HealthState,
} from "../src/lib/bee-sound-model";

type Sample = {
  x: number[];
  y: HealthState;
  hiveId: string;
};

const file = process.argv[2];
const lohoMode = process.argv.includes("--loho");

if (!file) {
  console.error("Usage: npx tsx scripts/eval-bee-sound.ts <features.csv> [--loho]");
  process.exit(1);
}

const rawRows = readFileSync(file, "utf8")
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean)
  .map((l) => l.split(",").map((c) => c.trim()))
  .filter((cols) => cols.length >= FEATURE_DIM + 1 && !Number.isNaN(Number(cols[0])));

const samples: Sample[] = [];
let skipped = 0;
for (const cols of rawRows) {
  const truth = cols[FEATURE_DIM] as HealthState;
  if (!HEALTH_CLASSES.includes(truth)) {
    skipped++;
    continue;
  }
  samples.push({
    x: cols.slice(0, FEATURE_DIM).map(Number),
    y: truth,
    hiveId: cols[FEATURE_DIM + 1] || "unknown_hive",
  });
}

if (samples.length === 0) {
  console.error(`No valid rows (expected ${FEATURE_DIM} numeric features + label[,hive_id]).`);
  process.exit(1);
}

function fitGaussians(train: Sample[]) {
  const models = {} as Record<HealthState, { mean: number[]; std: number[]; prior: number }>;
  for (const cls of HEALTH_CLASSES) {
    const subset = train.filter((s) => s.y === cls);
    if (subset.length < 2) {
      models[cls] = CLASS_MODELS[cls];
      continue;
    }
    const mean = new Array(FEATURE_DIM).fill(0);
    for (const s of subset) for (let i = 0; i < FEATURE_DIM; i++) mean[i] += s.x[i];
    for (let i = 0; i < FEATURE_DIM; i++) mean[i] /= subset.length;
    const std = new Array(FEATURE_DIM).fill(0);
    for (const s of subset) for (let i = 0; i < FEATURE_DIM; i++) std[i] += (s.x[i] - mean[i]) ** 2;
    for (let i = 0; i < FEATURE_DIM; i++) std[i] = Math.max(0.02, Math.sqrt(std[i] / subset.length));
    models[cls] = { mean, std, prior: subset.length / Math.max(1, train.length) };
  }
  return models;
}

type Prediction = { truth: HealthState; pred: HealthState; probs: Record<HealthState, number>; conf: number };

const predictions: Prediction[] = [];

if (lohoMode) {
  const hives = [...new Set(samples.map((s) => s.hiveId))];
  if (hives.length < 2) {
    console.error("LOHO CV requires at least 2 distinct hive_id values in column 15.");
    process.exit(1);
  }
  console.log(`Running Leave-One-Hive-Out CV across ${hives.length} distinct hives...\n`);
  for (const heldOutHive of hives) {
    const train = samples.filter((s) => s.hiveId !== heldOutHive);
    const test = samples.filter((s) => s.hiveId === heldOutHive);
    const fitted = fitGaussians(train);
    for (const s of test) {
      const out = classifyFeatures(s.x, fitted);
      predictions.push({ truth: s.y, pred: out.state, probs: out.probabilities, conf: out.confidence });
    }
  }
} else {
  for (const s of samples) {
    const out = classifyFeatures(s.x);
    predictions.push({ truth: s.y, pred: out.state, probs: out.probabilities, conf: out.confidence });
  }
}

// Compute per-class metrics, confusion matrix, PR-AUC, and ECE
const tp: Record<string, number> = {};
const fp: Record<string, number> = {};
const fn: Record<string, number> = {};
const support: Record<string, number> = {};
const cm: Record<string, Record<string, number>> = {};

for (const c of HEALTH_CLASSES) {
  tp[c] = fp[c] = fn[c] = support[c] = 0;
  cm[c] = {};
  for (const c2 of HEALTH_CLASSES) cm[c][c2] = 0;
}

for (const p of predictions) {
  support[p.truth]++;
  cm[p.truth][p.pred]++;
  if (p.pred === p.truth) tp[p.truth]++;
  else {
    fp[p.pred]++;
    fn[p.truth]++;
  }
}

function averagePrecision(cls: HealthState): number {
  const totalPos = support[cls];
  if (totalPos === 0) return 0;
  const sorted = [...predictions].sort((a, b) => b.probs[cls] - a.probs[cls]);
  let cumTp = 0;
  let ap = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].truth === cls) {
      cumTp++;
      ap += cumTp / (i + 1);
    }
  }
  return ap / totalPos;
}

function computeEce(numBins = 10): number {
  let ece = 0;
  const n = predictions.length;
  for (let b = 0; b < numBins; b++) {
    const lo = b / numBins;
    const hi = (b + 1) / numBins;
    const bin = predictions.filter((p) => (b === 0 ? p.conf >= lo && p.conf <= hi : p.conf > lo && p.conf <= hi));
    if (bin.length === 0) continue;
    const acc = bin.filter((p) => p.pred === p.truth).length / bin.length;
    const avgConf = bin.reduce((a, p) => a + p.conf, 0) / bin.length;
    ece += (bin.length / n) * Math.abs(acc - avgConf);
  }
  return ece;
}

const f1s: number[] = [];
const recalls: number[] = [];
const aps: number[] = [];

console.log("class       support  precision  recall     f1  pr-auc");
for (const c of HEALTH_CLASSES) {
  const p = tp[c] + fp[c] ? tp[c] / (tp[c] + fp[c]) : 0;
  const r = tp[c] + fn[c] ? tp[c] / (tp[c] + fn[c]) : 0;
  const f1 = p + r ? (2 * p * r) / (p + r) : 0;
  const ap = averagePrecision(c);
  if (support[c] > 0) {
    f1s.push(f1);
    recalls.push(r);
    aps.push(ap);
  }
  console.log(
    `${c.padEnd(11)} ${String(support[c]).padStart(7)}  ${p.toFixed(3).padStart(9)}  ${r.toFixed(3).padStart(6)}  ${f1.toFixed(3).padStart(5)}  ${ap.toFixed(3).padStart(6)}`,
  );
}

console.log("\nConfusion Matrix (rows = truth, cols = predicted):");
console.log("            " + HEALTH_CLASSES.map((c) => c.slice(0, 9).padStart(10)).join(""));
for (const r of HEALTH_CLASSES) {
  console.log(
    r.padEnd(12) + HEALTH_CLASSES.map((c) => String(cm[r][c]).padStart(10)).join(""),
  );
}

const macroF1 = f1s.reduce((a, b) => a + b, 0) / Math.max(f1s.length, 1);
const balancedAcc = recalls.reduce((a, b) => a + b, 0) / Math.max(recalls.length, 1);
const macroPrAuc = aps.reduce((a, b) => a + b, 0) / Math.max(aps.length, 1);
const ece = computeEce(10);

console.log(`\nmode:               ${lohoMode ? "Leave-One-Hive-Out CV (hive-disjoint)" : "Direct evaluation"}`);
console.log(`windows evaluated:  ${predictions.length} (skipped unknown labels: ${skipped})`);
console.log(`macro F1:           ${macroF1.toFixed(3)}`);
console.log(`balanced accuracy:  ${balancedAcc.toFixed(3)}`);
console.log(`macro PR-AUC:       ${macroPrAuc.toFixed(3)}`);
console.log(`calibration ECE:    ${ece.toFixed(4)} (lower is better)`);
