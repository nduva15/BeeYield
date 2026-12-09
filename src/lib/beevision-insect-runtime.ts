/**
 * BeeVision On-Device 15-Class Farm Insect Classifier Runtime
 * ============================================================
 * Loads `/models/beevision_farm_insects.json` (trained via zero-disk RAM streaming
 * on `tarundalal/dangerous-insects-dataset` / `utkarshsaxenadn/farm-insect-detection-transfer-learning`),
 * extracts the exact 48-D deterministic HSV/Center/Mini-HOG/Quadrant descriptor on
 * an HTML5 Canvas (matching `train_beevision_stream_in_ram.py` 1-for-1), and runs
 * calibrated MLP + Logistic Regression inference in <5 ms with zero server latency.
 */

export interface BeeVisionInsectArtifact {
  version: string;
  format: string;
  sourceKernel: string;
  sourceDataset: string;
  imgSize: number;
  featureDim: number;
  classes: string[];
  scaler: { mean: number[]; std: number[] };
  mlp: {
    w1: number[][];
    b1: number[];
    w2: number[][];
    b2: number[];
    w3: number[][];
    b3: number[];
  };
  linear: { weights: number[][]; bias: number[] };
  ensembleWeights: { mlp: number; linear: number };
  temperature: number;
  cvBenchmark: {
    evaluatedAt: string;
    folds: number;
    sampleCount: number;
    classCount: number;
    top1Accuracy: number;
    top3Accuracy: number;
    balancedAccuracy: number;
    macroF1: number;
    temperature: number;
  };
  ipmGuidance: Record<
    string,
    { role: string; roleSw: string; ipmEn: string; ipmSw: string }
  >;
}

export interface BeeVisionPrediction {
  label: string;
  probability: number;
  isPollinator: boolean;
  role: string;
  roleSw: string;
  ipmEn: string;
  ipmSw: string;
}

export interface BeeVisionLocalInferenceResult {
  version: string;
  topPredictions: BeeVisionPrediction[];
  pollinatorProtectionActive: boolean; // PRD v3.0 Spray-Safety Interlock (>= 0.45 bee prob)
  benchmark: BeeVisionInsectArtifact["cvBenchmark"];
  inferenceMs: number;
}

let cachedModel: BeeVisionInsectArtifact | null = null;
let loadingPromise: Promise<BeeVisionInsectArtifact | null> | null = null;

export async function loadBeeVisionInsectModel(): Promise<BeeVisionInsectArtifact | null> {
  if (cachedModel) return cachedModel;
  if (loadingPromise) return loadingPromise;
  loadingPromise = fetch("/models/beevision_farm_insects.json")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.format === "beevision-ensemble-v1" && Array.isArray(data.classes)) {
        cachedModel = data as BeeVisionInsectArtifact;
        return cachedModel;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      loadingPromise = null;
    });
  return loadingPromise;
}

function softmax(logits: number[], temp = 1.0): number[] {
  const t = Math.max(0.25, temp);
  const scaled = logits.map((v) => v / t);
  const maxVal = Math.max(...scaled);
  const exps = scaled.map((v) => Math.exp(v - maxVal));
  const sum = exps.reduce((a, b) => a + b, 0) || 1e-12;
  return exps.map((e) => e / sum);
}

function matVecRelu(w: number[][], b: number[], x: number[], applyRelu: boolean): number[] {
  const out = new Array<number>(w.length);
  for (let i = 0; i < w.length; i++) {
    const row = w[i];
    let s = b[i] || 0;
    for (let j = 0; j < row.length; j++) {
      s += row[j] * x[j];
    }
    out[i] = applyRelu ? (s > 0 ? s : 0) : s;
  }
  return out;
}

/**
 * Extracts the exact 48-D feature vector from an image dataUrl on a 64x64 Canvas.
 */
async function extractBeeVision48D(dataUrl: string, size = 64): Promise<number[]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Image load failed"));
    el.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.drawImage(img, 0, 0, size, size);
  const rgba = ctx.getImageData(0, 0, size, size).data;

  const totalPx = size * size;
  const rArr = new Float32Array(totalPx);
  const gArr = new Float32Array(totalPx);
  const bArr = new Float32Array(totalPx);
  const gray = new Float32Array(totalPx);

  const hHist = new Float64Array(12);
  const sHist = new Float64Array(6);
  const vHist = new Float64Array(6);

  let gSumR = 0, gSumG = 0, gSumB = 0;
  let cSumR = 0, cSumG = 0, cSumB = 0;
  let cCount = 0;
  let qTL = 0, qTR = 0, qBL = 0, qBR = 0;
  const qCount = (size / 2) * (size / 2);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const r = rgba[p] / 255;
      const g = rgba[p + 1] / 255;
      const b = rgba[p + 2] / 255;
      rArr[idx] = r;
      gArr[idx] = g;
      bArr[idx] = b;
      gray[idx] = 0.299 * r + 0.587 * g + 0.114 * b;

      gSumR += r; gSumG += g; gSumB += b;
      if (y >= 16 && y < 48 && x >= 16 && x < 48) {
        cSumR += r; cSumG += g; cSumB += b;
        cCount++;
      }

      const exg = 2 * g - r - b;
      if (y < 32) {
        if (x < 32) qTL += exg; else qTR += exg;
      } else {
        if (x < 32) qBL += exg; else qBR += exg;
      }

      const cmax = Math.max(r, g, b);
      const cmin = Math.min(r, g, b);
      const delta = cmax - cmin;
      let h = 0;
      if (delta > 1e-6) {
        if (cmax === r) h = (((g - b) / delta) % 6 + 6) % 6 / 6;
        else if (cmax === g) h = ((b - r) / delta + 2) / 6;
        else h = ((r - g) / delta + 4) / 6;
      }
      const s = cmax > 1e-6 ? delta / cmax : 0;
      const v = cmax;

      const hb = Math.min(11, Math.max(0, Math.floor(h * 12)));
      const sb = Math.min(5, Math.max(0, Math.floor(s * 6)));
      const vb = Math.min(5, Math.max(0, Math.floor(v * 6)));
      hHist[hb]++; sHist[sb]++; vHist[vb]++;
    }
  }

  const gMeanR = gSumR / totalPx, gMeanG = gSumG / totalPx, gMeanB = gSumB / totalPx;
  const cMeanR = cSumR / Math.max(cCount, 1), cMeanG = cSumG / Math.max(cCount, 1), cMeanB = cSumB / Math.max(cCount, 1);

  let gVarR = 0, gVarG = 0, gVarB = 0;
  let cVarR = 0, cVarG = 0, cVarB = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      gVarR += (rArr[idx] - gMeanR) ** 2;
      gVarG += (gArr[idx] - gMeanG) ** 2;
      gVarB += (bArr[idx] - gMeanB) ** 2;
      if (y >= 16 && y < 48 && x >= 16 && x < 48) {
        cVarR += (rArr[idx] - cMeanR) ** 2;
        cVarG += (gArr[idx] - cMeanG) ** 2;
        cVarB += (bArr[idx] - cMeanB) ** 2;
      }
    }
  }

  // Mini-HOG on interior pixels
  const oriHist = new Float64Array(5);
  let magSum = 0, magSqSum = 0, edgeHits = 0, hogCount = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const gx = gray[y * size + (x + 1)] - gray[y * size + (x - 1)];
      const gy = gray[(y + 1) * size + x] - gray[(y - 1) * size + x];
      const mag = Math.sqrt(gx * gx + gy * gy);
      magSum += mag;
      magSqSum += mag * mag;
      if (mag > 0.15) edgeHits++;
      let ang = Math.atan2(gy, gx) % Math.PI;
      if (ang < 0) ang += Math.PI;
      const ob = Math.min(4, Math.max(0, Math.floor((ang / Math.PI) * 5)));
      oriHist[ob] += mag;
      hogCount++;
    }
  }
  const magMean = magSum / Math.max(hogCount, 1);
  const magStd = Math.sqrt(Math.max(0, magSqSum / Math.max(hogCount, 1) - magMean * magMean));
  const edgeDensity = edgeHits / Math.max(hogCount, 1);
  const oriSum = oriHist.reduce((a, b) => a + b, 0) || 1e-6;

  const feats: number[] = [];
  for (let i = 0; i < 12; i++) feats.push(hHist[i] / totalPx);
  for (let i = 0; i < 6; i++) feats.push(sHist[i] / totalPx);
  for (let i = 0; i < 6; i++) feats.push(vHist[i] / totalPx);
  feats.push(
    cMeanR, cMeanG, cMeanB,
    Math.sqrt(cVarR / Math.max(cCount, 1)),
    Math.sqrt(cVarG / Math.max(cCount, 1)),
    Math.sqrt(cVarB / Math.max(cCount, 1)),
    gMeanR, gMeanG, gMeanB,
    Math.sqrt(gVarR / totalPx),
    Math.sqrt(gVarG / totalPx),
    Math.sqrt(gVarB / totalPx),
    magMean, magStd, edgeDensity,
    oriHist[0] / oriSum, oriHist[1] / oriSum, oriHist[2] / oriSum, oriHist[3] / oriSum, oriHist[4] / oriSum,
    qTL / qCount, qTR / qCount, qBL / qCount, qBR / qCount
  );
  return feats;
}

export async function runLocalBeeVisionInsectInference(
  dataUrl: string
): Promise<BeeVisionLocalInferenceResult | null> {
  const model = await loadBeeVisionInsectModel();
  if (!model) return null;

  const t0 = performance.now();
  const raw = await extractBeeVision48D(dataUrl, model.imgSize || 64);
  if (raw.length !== model.featureDim) return null;

  const scaled = raw.map((v, i) => (v - model.scaler.mean[i]) / Math.max(model.scaler.std[i], 1e-6));

  // 2-Layer ReLU MLP
  const h1 = matVecRelu(model.mlp.w1, model.mlp.b1, scaled, true);
  const h2 = matVecRelu(model.mlp.w2, model.mlp.b2, h1, true);
  const mlpLogits = matVecRelu(model.mlp.w3, model.mlp.b3, h2, false);
  const pMlp = softmax(mlpLogits, 1.0);

  // Multinomial Linear
  const linLogits = matVecRelu(model.linear.weights, model.linear.bias, scaled, false);
  const pLin = softmax(linLogits, 1.0);

  const wMlp = model.ensembleWeights.mlp ?? 0.65;
  const wLin = model.ensembleWeights.linear ?? 0.35;
  const blendedLogits = model.classes.map((_, i) => Math.log(Math.max(wMlp * pMlp[i] + wLin * pLin[i], 1e-9)));
  const finalProbs = softmax(blendedLogits, model.temperature || 1.0);

  const ranked = model.classes
    .map((label, idx) => {
      const ipm = model.ipmGuidance[label] || {
        role: "Agricultural Crop Pest",
        roleSw: "Mdudu wa Mazao ya Shamba",
        ipmEn: "Apply pollinator-safe IPM outside 07:00–18:30 bee flight hours.",
        ipmSw: "Tumia mbinu za IPM salama kwa nyuki baada ya saa 12:30 jioni.",
      };
      return {
        label,
        probability: finalProbs[idx],
        isPollinator: label.toLowerCase().includes("bee"),
        role: ipm.role,
        roleSw: ipm.roleSw,
        ipmEn: ipm.ipmEn,
        ipmSw: ipm.ipmSw,
      };
    })
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 3);

  const pollinatorProtectionActive = ranked.some((p) => p.isPollinator && p.probability >= 0.45);

  return {
    version: model.version,
    topPredictions: ranked,
    pollinatorProtectionActive,
    benchmark: model.cvBenchmark,
    inferenceMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}
