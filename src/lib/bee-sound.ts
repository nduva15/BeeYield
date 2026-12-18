/**
 * BeeYield Scientific Bioacoustics Engine (v2.0).
 *
 * Signal chain (matching backend/app/services/acoustic_analyzer.py):
 *   1. Pre-filter quality inspection: clipping ratio, 50/60 Hz mains hum check.
 *   2. Anti-aliased resampling to 22 050 Hz mono (low-pass at 0.45 * targetSr before decimation).
 *   3. Zero-phase 4th-order Butterworth-equivalent bandpass (100 Hz – 8 kHz via filtfilt).
 *   4. 2.0 s overlapping analysis windows (0.5 s overlap) decomposed via frame-level STFT
 *      (N_FFT = 1024 ≈ 46.4 ms, hop = 256 ≈ 11.6 ms, Hann window):
 *        - Welch Power Spectral Density (PSD) for low-variance band ratios, centroid, rolloff,
 *          Wiener flatness, and normalized spectral entropy.
 *        - 128-band Slaney log-mel -> 13 MFCCs per frame -> true temporal Δ-MFCC RMS energy.
 *        - YIN harmonic pitch estimation (f0 in 100–650 Hz) + Harmonic-to-Noise Ratio (HNR).
 *        - Harmonic overtone-verified queen piping SED (Tooting vs. Quacking) & defensive hissing.
 *   5. Gain-invariant 13-D feature vector -> Bee/Not-Bee gate + SNR/clipping abstention gate
 *      -> calibrated diagonal-Gaussian colony state classifier.
 *   6. Evidence-tiered findings separating validated bioacoustic markers from correlative
 *      physical-inspection advisories (never claiming standalone acoustic diagnosis of AFB/Nosema).
 */

import {
  classifyFeatures,
  FEATURE_DIM,
  melPowerSpectrum,
  melPowerToNormDb,
  mfccFromMel,
  voteClassifications,
  HEALTH_CLASSES,
  STFT_N_FFT,
  STFT_HOP,
  type Classification,
  type HealthState as ModelHealthState,
} from "./bee-sound-model";
import {
  classifyWithEdgeRuntime,
  getEdgeRuntimeStatus,
  loadEdgeAcousticRuntime,
  type AcousticConditioningContext,
  type EdgeRuntimeStatus,
} from "./bee-sound-runtime";

export const TARGET_SR = 22050;
export const WINDOW_SEC = 2.0;
export const OVERLAP_SEC = 0.5;
export const BAND_LOW = 100;
export const BAND_HIGH = 8000;
export const PIPING_BAND: [number, number] = [300, 600];
export const OSBH_ALERT_RATIO = 0.6;

export type SegmentFeatures = {
  index: number;
  startSec: number;
  rms: number;
  zcr: number;
  spectralCentroid: number;
  spectralRolloff: number;
  spectralFlatness: number;
  spectralEntropy: number;
  spectralFlux: number;
  dominantFreq: number;
  fundamentalHz: number;
  fundamentalIqrHz: number;
  harmonicity: number;
  hnrDb: number;
  bandEnergy: Record<string, number>;
  pipingScore: number;
  tootingEvents: number;
  quackingEvents: number;
  hissingScore: number;
  hissingDetected: boolean;
  /** Welch PSD power in 200–300 Hz band (OSBH "250 Hz" reference). */
  osbhLow: number;
  /** Welch PSD power in 450–550 Hz band (OSBH "500 Hz" alert band). */
  osbhHigh: number;
  mfcc: number[];
  deltaMfccEnergy: number;
  modelVector: number[];
  classification: Classification;
};

export type HealthState = ModelHealthState;

export type EvidenceTier = "validated-acoustic" | "correlative-advisory";

export type DiseaseRisk = {
  name: string;
  score: number; // 0..1
  severity: "low" | "moderate" | "high";
  evidenceTier: EvidenceTier;
  requiresPhysicalCheck: boolean;
  rationale: string;
  acousticMarker: string;
};

export type SignalQualityReport = {
  snrDb: number;
  clippingRatio: number;
  mainsHumDetected: boolean;
  mainsHumHz: number | null;
  hnrDb: number;
  qualityGrade: "good" | "fair" | "poor";
  inconclusive: boolean;
  inconclusiveReason?: string;
};

export type AnalysisResult = {
  durationSec: number;
  sampleRate: number;
  segments: SegmentFeatures[];
  aggregate: {
    rms: number;
    zcr: number;
    spectralCentroid: number;
    spectralRolloff: number;
    spectralFlatness: number;
    spectralEntropy: number;
    spectralFlux: number;
    dominantFreq: number;
    fundamentalHz: number;
    fundamentalIqrHz: number;
    harmonicity: number;
    hnrDb: number;
    bandEnergy: Record<string, number>;
  };
  quality: SignalQualityReport;
  species: {
    name: string;
    confidence: number;
    cladeNote: string;
    abstained: boolean;
  };
  health: {
    state: HealthState;
    confidence: number;
    probabilities: Record<HealthState, number>;
    beeConfidence: number;
    windowsAnalyzed: number;
    windowsRejected: number;
    inconclusive: boolean;
    inconclusiveReason?: string;
  };
  piping: {
    detected: boolean;
    confidence: number;
    events: number;
    tootingEvents: number;
    quackingEvents: number;
    peakHarmonicHz: number | null;
  };
  hissing: {
    detected: boolean;
    confidence: number;
    events: number;
  };
  /** OSBH AudioHealth rule: Welch PSD 450–550 Hz / 200–300 Hz power ratio. */
  osbh: { state: "ACTIVE" | "QUEEN_MISSING" | "LOW_ACTIVITY"; ratio: number; thresholdMet: boolean };
  /** Evidence-tiered acoustic findings & physical-inspection advisories. */
  diseases: DiseaseRisk[];
  spectrum: { freq: number; magnitude: number }[];
  waveform: number[];
  /** Clip-mean gain-invariant 13-D feature vector (for active learning ground-truth logging & LOHO retraining). */
  meanModelVector?: number[];
  /** Domain conditioning notes applied (subspecies, hive type, mic placement, heatwave fanning). */
  conditioningNotes?: string[];
  /** Active edge inference engine used to score this clip. */
  runtimeEngine?: EdgeRuntimeStatus["engine"];
  /** Exact runtime status from the thread/worker that actually executed this scan. */
  runtimeStatus?: EdgeRuntimeStatus;
  inferenceMode:
    | "stft-welch-yin-gaussian-v2"
    | "cnn2d-edge"
    | "onnx-web"
    | "trained-ensemble-json"
    | "conditioned-dsp-gaussian-v3";
};

export type ReferenceClip = {
  id: string;
  name: string;
  filename: string;
  url: string;
  expectedState: HealthState;
  description: string;
};

export const REFERENCE_CLIPS: ReferenceClip[] = [];

/* ------------------------------------------------------------------ FFT ---- */

const hannCache = new Map<number, Float32Array>();
function getHannWindow(n: number): Float32Array {
  const existing = hannCache.get(n);
  if (existing) return existing;
  const w = new Float32Array(n);
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / denom);
  }
  hannCache.set(n, w);
  return w;
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      const halfLen = len >> 1;
      for (let k = 0; k < halfLen; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + halfLen] * curRe - im[i + k + halfLen] * curIm;
        const vIm = re[i + k + halfLen] * curIm + im[i + k + halfLen] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + halfLen] = uRe - vRe;
        im[i + k + halfLen] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function frameMagnitudeSpectrum(frame: Float32Array, fftSize = STFT_N_FFT): Float32Array {
  const n = Math.min(frame.length, fftSize);
  const win = getHannWindow(n);
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  for (let i = 0; i < n; i++) re[i] = frame[i] * win[i];
  fft(re, im);
  const nBins = (fftSize >> 1) + 1;
  const mag = new Float32Array(nBins);
  for (let i = 0; i < nBins; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

/* ------------------------------------------- zero-phase IIR filtering ---- */

function biquadForward(x: Float32Array, sr: number, f0: number, type: "lowpass" | "highpass", q = Math.SQRT1_2): Float32Array {
  const clampedF0 = Math.max(1, Math.min(sr * 0.49, f0));
  const w0 = (2 * Math.PI * clampedF0) / sr;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0, na1 = a1 / a0, na2 = a2 / a0;

  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const v = nb0 * xi + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/** Forward-backward zero-phase filtering (equivalent to scipy.signal.filtfilt). */
function biquadZeroPhase(x: Float32Array, sr: number, f0: number, type: "lowpass" | "highpass"): Float32Array {
  const fwd = biquadForward(x, sr, f0, type);
  const rev = new Float32Array(fwd.length);
  for (let i = 0; i < fwd.length; i++) rev[i] = fwd[fwd.length - 1 - i];
  const bwd = biquadForward(rev, sr, f0, type);
  const out = new Float32Array(bwd.length);
  for (let i = 0; i < bwd.length; i++) out[i] = bwd[bwd.length - 1 - i];
  return out;
}

/** Zero-phase 4th-order Butterworth-equivalent bandpass (100 Hz – 8 kHz). */
export function bandpass(input: Float32Array, sr: number, low = BAND_LOW, high = BAND_HIGH): Float32Array {
  if (input.length < 16) return Float32Array.from(input);
  let out = biquadZeroPhase(input, sr, low, "highpass");
  out = biquadZeroPhase(out, sr, high, "lowpass");
  return out;
}

/** Spectral-subtraction floor removal on a Welch PSD / magnitude spectrum. */
export function denoise(mag: Float32Array, floorPct = 0.1): Float32Array {
  const sorted = Float32Array.from(mag).sort();
  const floor = sorted[Math.floor(sorted.length * floorPct)] || 0;
  const out = new Float32Array(mag.length);
  for (let i = 0; i < mag.length; i++) out[i] = Math.max(mag[i] - floor, 0);
  return out;
}

/** Anti-aliased resampling: low-pass filters below Nyquist before downsampling. */
function resample(audio: Float32Array, from: number, to: number): Float32Array {
  if (from === to || audio.length === 0) return audio;
  const source = from > to ? biquadZeroPhase(audio, from, to * 0.45, "lowpass") : audio;
  const ratio = to / from;
  const out = new Float32Array(Math.max(1, Math.floor(source.length * ratio)));
  for (let i = 0; i < out.length; i++) {
    const src = i / ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(source.length - 1, i0 + 1);
    const t = src - i0;
    out[i] = source[i0] * (1 - t) + source[i1] * t;
  }
  return out;
}

/* ---------------------------------------------- YIN harmonic pitch/HNR ---- */

/**
 * YIN fundamental frequency estimator (de Cheveigné & Kawahara, 2002)
 * over the insect bioacoustic range [100 Hz, 650 Hz].
 * Returns { f0, harmonicity (0..1), hnrDb }.
 */
function estimateYinPitch(frame: Float32Array, sr: number, fMin = 100, fMax = 650): {
  f0: number;
  harmonicity: number;
  hnrDb: number;
} {
  const maxTau = Math.min(Math.floor(sr / fMin), Math.floor(frame.length / 2) - 1);
  const minTau = Math.max(2, Math.floor(sr / fMax));
  if (maxTau <= minTau + 2) return { f0: 0, harmonicity: 0, hnrDb: -20 };

  const half = frame.length - maxTau;
  let frameEnergy = 0;
  for (let i = 0; i < half; i++) frameEnergy += frame[i] * frame[i];
  if (frameEnergy < 1e-12) return { f0: 0, harmonicity: 0, hnrDb: -20 };

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const d = frame[i] - frame[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function (CMNDF) with scale-relative epsilon
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  const runningEps = Math.max(frameEnergy * 1e-12, 1e-30);
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > runningEps ? (diff[tau] * tau) / runningSum : 1;
  }

  // Find lowest-tau dip below threshold, else global minimum in [minTau, maxTau]
  const threshold = 0.25;
  let bestTau = minTau;
  let bestVal = cmndf[minTau];
  let foundDip = false;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) tau++;
      bestTau = tau;
      bestVal = cmndf[tau];
      foundDip = true;
      break;
    }
    if (cmndf[tau] < bestVal) {
      bestVal = cmndf[tau];
      bestTau = tau;
    }
  }

  // Parabolic interpolation for sub-sample pitch precision
  let refinedTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);
    if (Math.abs(denom) > 1e-9) {
      refinedTau = bestTau + (s0 - s2) / denom;
    }
  }

  const harmonicity = Math.max(0, Math.min(1, 1 - Math.min(1, bestVal)));
  const hnrLinear = harmonicity / Math.max(1 - harmonicity, 0.01);
  const hnrDb = Math.max(-20, Math.min(30, 10 * Math.log10(Math.max(hnrLinear, 1e-3))));
  const f0 = foundDip || harmonicity >= 0.45 ? sr / Math.max(minTau, refinedTau) : 0;

  return { f0, harmonicity, hnrDb };
}

function medianAndIqr(values: number[]): { median: number; iqr: number } {
  if (values.length === 0) return { median: 0, iqr: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
  return { median: at(0.5), iqr: Math.max(0, at(0.75) - at(0.25)) };
}

/* --------------------------------------------------- segmenter.py port ---- */

export function segmentAudio(audio: Float32Array, sr: number): Float32Array[] {
  const win = Math.floor(WINDOW_SEC * sr);
  const hop = Math.max(1, win - Math.floor(OVERLAP_SEC * sr));
  const out: Float32Array[] = [];
  if (audio.length <= win) return [audio];
  for (let start = 0; start + win <= audio.length; start += hop) {
    out.push(audio.subarray(start, start + win));
  }
  return out;
}

/* ------------------------------------------- pre-filter quality checks ---- */

function inspectRawQuality(rawAudio: Float32Array, rawSr: number): {
  clippingRatio: number;
  mainsHumDetected: boolean;
  mainsHumHz: number | null;
} {
  let clipped = 0;
  for (let i = 0; i < rawAudio.length; i++) {
    if (Math.abs(rawAudio[i]) >= 0.99) clipped++;
  }
  const clippingRatio = rawAudio.length > 0 ? clipped / rawAudio.length : 0;

  // Check for narrowband 50 Hz or 60 Hz AC mains hum before high-pass filtering
  const checkLen = Math.min(rawAudio.length, 4096);
  let fftSize = 1024;
  while (fftSize < checkLen && fftSize < 4096) fftSize <<= 1;
  const mag = frameMagnitudeSpectrum(rawAudio.subarray(0, checkLen), fftSize);
  const binHz = rawSr / fftSize;

  const bandMean = (lo: number, hi: number) => {
    const b0 = Math.max(1, Math.floor(lo / binHz));
    const b1 = Math.min(mag.length - 1, Math.ceil(hi / binHz));
    let sum = 0;
    let cnt = 0;
    for (let b = b0; b <= b1; b++) { sum += mag[b] * mag[b]; cnt++; }
    return cnt > 0 ? sum / cnt : 0;
  };

  const p50 = bandMean(47, 53);
  const p60 = bandMean(57, 63);
  const pRef = Math.max(bandMean(70, 120), 1e-12);
  const ratio50 = p50 / pRef;
  const ratio60 = p60 / pRef;

  const mainsHumDetected = ratio50 > 12 || ratio60 > 12;
  const mainsHumHz = mainsHumDetected ? (ratio50 >= ratio60 ? 50 : 60) : null;

  return { clippingRatio, mainsHumDetected, mainsHumHz };
}

/* ------------------------------------------------- STFT feature extraction ---- */

const BANDS: Record<string, [number, number]> = {
  "100-200": [100, 200],
  "200-300": [200, 300],
  "300-500": [300, 500],
  "500-800": [500, 800],
  "800-1500": [800, 1500],
  "1500-3000": [1500, 3000],
  "3000-8000": [3000, 8000],
};

function bandPowerSum(
  psd: Float32Array,
  sr: number,
  fftSize: number,
  lo: number,
  hi: number,
  includeUpper = false,
) {
  const binHz = sr / fftSize;
  const startBin = Math.max(1, Math.floor(lo / binHz));
  const endBin = Math.min(psd.length - 1, Math.ceil(hi / binHz));
  let s = 0;
  for (let i = startBin; i <= endBin; i++) {
    const f = i * binHz;
    if (f >= lo && (includeUpper ? f <= hi : f < hi)) {
      s += psd[i];
    }
  }
  return s;
}

/** Check harmonic overtone support at 2*f0 for a candidate piping fundamental f0. */
function harmonicSupportRatio(mag: Float32Array, sr: number, fftSize: number, f0: number): number {
  const binHz = sr / fftSize;
  const peakAround = (freq: number, tolHz = 28) => {
    const b0 = Math.max(1, Math.floor((freq - tolHz) / binHz));
    const b1 = Math.min(mag.length - 1, Math.ceil((freq + tolHz) / binHz));
    let p = 0;
    for (let b = b0; b <= b1; b++) if (mag[b] > p) p = mag[b];
    return p;
  };
  const p1 = peakAround(f0, 25);
  const p2 = peakAround(f0 * 2, 40);
  const noiseFloor = peakAround(f0 * 1.5, 35) + Math.max(p1 * 1e-6, 1e-12);
  return (p1 + 0.7 * p2) / (2 * noiseFloor);
}

export function extractFeatures(
  segment: Float32Array,
  sr: number,
  index: number,
  startSec: number,
  conditioning?: AcousticConditioningContext,
): SegmentFeatures {
  // Time-domain RMS & ZCR
  let sumSq = 0;
  let crossings = 0;
  for (let i = 0; i < segment.length; i++) {
    sumSq += segment[i] * segment[i];
    if (i > 0 && ((segment[i] >= 0 && segment[i - 1] < 0) || (segment[i] < 0 && segment[i - 1] >= 0))) crossings++;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, segment.length));
  const zcr = crossings / Math.max(1, segment.length);

  // Frame-level STFT (N_FFT = 1024, hop = 256, nBins = 513 including Nyquist)
  const fftSize = STFT_N_FFT;
  const hop = STFT_HOP;
  const nBins = (fftSize >> 1) + 1;
  const binHz = sr / fftSize;
  const frameSec = hop / sr;

  const welchPsd = new Float32Array(nBins);
  const frameRawMels: Float32Array[] = [];
  const f0Samples: number[] = [];
  let harmonicitySum = 0;
  let hnrDbSum = 0;
  let yinCount = 0;

  let prevMag: Float32Array | null = null;
  let fluxSum = 0;
  let fluxCount = 0;

  // Frame-level transient tracking for Tooting, Quacking, and Hissing
  const tootFlags: boolean[] = [];
  const quackFlags: boolean[] = [];
  const hissFlags: boolean[] = [];
  let maxPipingSupport = 0;

  const numFrames = segment.length >= fftSize
    ? Math.floor((segment.length - fftSize) / hop) + 1
    : 1;

  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;
    const frame = segment.length >= fftSize
      ? segment.subarray(offset, offset + fftSize)
      : segment;

    const mag = frameMagnitudeSpectrum(frame, fftSize);
    for (let b = 0; b < nBins; b++) welchPsd[b] += mag[b] * mag[b];

    // Normalized spectral flux (positive onset change)
    if (prevMag) {
      let fNorm = 0;
      let fFlux = 0;
      for (let b = 1; b < nBins; b++) {
        fNorm += mag[b];
        const diff = mag[b] - prevMag[b];
        if (diff > 0) fFlux += diff;
      }
      fluxSum += fNorm > 1e-12 ? fFlux / fNorm : 0;
      fluxCount++;
    }
    prevMag = mag;

    // 128-mel raw power per sampled STFT frame (converted with segment-global peak below)
    if (f % 2 === 0 || numFrames <= 8) {
      frameRawMels.push(melPowerSpectrum(mag, sr, fftSize));

      // YIN pitch + HNR
      const yin = estimateYinPitch(frame, sr, 100, 650);
      harmonicitySum += yin.harmonicity;
      hnrDbSum += yin.hnrDb;
      yinCount++;
      if (yin.f0 > 0) f0Samples.push(yin.f0);

      // Harmonic piping verification:
      //   Tooting: f0 in [320, 600] Hz, harmonicity >= 0.55, confirmed 2f0 overtone
      //   Quacking: f0 in [200, 355] Hz, harmonicity >= 0.50, confirmed 2f0 overtone
      const support = yin.f0 >= 200 && yin.f0 <= 600 ? harmonicSupportRatio(mag, sr, fftSize, yin.f0) : 0;
      if (yin.f0 >= 320 && yin.f0 <= 600 && yin.harmonicity >= 0.55 && support >= 1.65) {
        tootFlags.push(true);
        quackFlags.push(false);
        maxPipingSupport = Math.max(maxPipingSupport, Math.min(1, (support - 1.3) / 2.2));
      } else if (yin.f0 >= 200 && yin.f0 < 355 && yin.harmonicity >= 0.50 && support >= 1.55) {
        tootFlags.push(false);
        quackFlags.push(true);
        maxPipingSupport = Math.max(maxPipingSupport, Math.min(1, (support - 1.3) / 2.4));
      } else {
        tootFlags.push(false);
        quackFlags.push(false);
      }

      // Defensive hissing: broadband high-frequency burst (1500–8000 Hz) with low harmonicity
      const fPsd = new Float32Array(nBins);
      let fTot = 0;
      for (let b = 1; b < nBins; b++) { fPsd[b] = mag[b] * mag[b]; fTot += fPsd[b]; }
      const highFrac = fTot > 1e-30 ? bandPowerSum(fPsd, sr, fftSize, 1500, 8000, true) / fTot : 0;
      hissFlags.push(highFrac > 0.42 && yin.harmonicity < 0.38);
    }
  }

  for (let b = 0; b < nBins; b++) welchPsd[b] /= Math.max(1, numFrames);

  // Convert raw 128-mel power frames to dB against the 2-second segment-global peak (matches librosa.power_to_db(S, ref=np.max))
  let segmentMelPeak = 1e-30;
  for (const rawMel of frameRawMels) {
    for (let m = 0; m < rawMel.length; m++) {
      if (rawMel[m] > segmentMelPeak) segmentMelPeak = rawMel[m];
    }
  }
  const frameMfccs: Float32Array[] = frameRawMels.map((rawMel) =>
    mfccFromMel(melPowerToNormDb(rawMel, segmentMelPeak)),
  );

  // Welch magnitude spectrum for denoising + classic spectral descriptors
  const welchMag = new Float32Array(nBins);
  for (let b = 0; b < nBins; b++) welchMag[b] = Math.sqrt(welchPsd[b]);
  const cleanMag = denoise(welchMag, 0.1);
  const cleanPsd = new Float32Array(nBins);
  for (let b = 0; b < nBins; b++) cleanPsd[b] = cleanMag[b] * cleanMag[b];

  let totalPower = 0;
  let rawPowerSum = 0;
  let weightedFreq = 0;
  let entropySum = 0;
  let geomCount = 0;
  let peak = 0;
  let peakBin = 1;

  for (let i = 1; i < nBins; i++) {
    const freq = i * binHz;
    if (freq < BAND_LOW || freq > BAND_HIGH) continue;
    const p = cleanPsd[i];
    totalPower += p;
    rawPowerSum += welchPsd[i];
    weightedFreq += freq * p;
    geomCount++;
    if (p > peak) { peak = p; peakBin = i; }
  }

  const spectralCentroid = totalPower > 0 ? weightedFreq / totalPower : 0;

  // Gain-invariant Wiener spectral flatness on un-zeroed Welch PSD with scale-relative epsilon
  const arithMeanPsd = geomCount > 0 ? rawPowerSum / geomCount : 0;
  const flatnessEps = Math.max(arithMeanPsd * 1e-12, 1e-30);
  let logPsdSum = 0;
  let cumPower = 0;
  let rolloff = 0;
  for (let i = 1; i < nBins; i++) {
    const freq = i * binHz;
    if (freq < BAND_LOW || freq > BAND_HIGH) continue;
    logPsdSum += Math.log(welchPsd[i] + flatnessEps);
    const p = cleanPsd[i];
    cumPower += p;
    if (totalPower > 0 && p > 0) {
      const prob = p / totalPower;
      entropySum -= prob * Math.log2(prob);
    }
    if (rolloff === 0 && cumPower >= 0.85 * totalPower) rolloff = freq;
  }

  const geoMeanPsd = geomCount > 0 ? Math.exp(logPsdSum / Math.max(1, geomCount)) : 0;
  const spectralFlatness = arithMeanPsd > 0 ? Math.min(1, geoMeanPsd / arithMeanPsd) : 0;
  const spectralEntropy = geomCount > 1 ? Math.min(1, entropySum / Math.log2(geomCount)) : 0;
  const spectralFlux = fluxCount > 0 ? fluxSum / fluxCount : 0;

  const bandEnergy: Record<string, number> = {};
  for (const [label, [lo, hi]] of Object.entries(BANDS)) {
    const includeUpper = hi >= BAND_HIGH;
    bandEnergy[label] = totalPower > 0 ? bandPowerSum(cleanPsd, sr, fftSize, lo, hi, includeUpper) / totalPower : 0;
  }

  // OSBH Welch power in [200, 300) Hz and [450, 550) Hz
  const osbhLow = bandPowerSum(cleanPsd, sr, fftSize, 200, 300, false);
  const osbhHigh = bandPowerSum(cleanPsd, sr, fftSize, 450, 550, false);

  // Aggregate MFCCs + TRUE temporal Δ-MFCC across STFT frames
  const nMfcc = frameMfccs[0]?.length ?? 13;
  const meanMfcc = new Array<number>(nMfcc).fill(0);
  for (const fm of frameMfccs) {
    for (let k = 0; k < nMfcc; k++) meanMfcc[k] += fm[k];
  }
  for (let k = 0; k < nMfcc; k++) meanMfcc[k] /= Math.max(1, frameMfccs.length);

  let temporalDeltaSum = 0;
  let temporalDeltaCount = 0;
  for (let t = 1; t < frameMfccs.length - 1; t++) {
    let frameDeltaSq = 0;
    for (let k = 1; k < nMfcc; k++) {
      const d = (frameMfccs[t + 1][k] - frameMfccs[t - 1][k]) * 0.5;
      frameDeltaSq += d * d;
    }
    temporalDeltaSum += Math.sqrt(frameDeltaSq / Math.max(1, nMfcc - 1));
    temporalDeltaCount++;
  }
  const deltaMfccEnergy = temporalDeltaCount > 0 ? temporalDeltaSum / temporalDeltaCount : 0;

  // Count contiguous pulse events (each sampled step = 2 * frameSec ≈ 23.2 ms)
  const stepSec = frameSec * 2;
  const countPulses = (flags: boolean[], minDurSec: number, maxDurSec: number) => {
    let count = 0;
    let run = 0;
    for (let i = 0; i <= flags.length; i++) {
      if (i < flags.length && flags[i]) {
        run++;
      } else if (run > 0) {
        const dur = run * stepSec;
        if (dur >= minDurSec && dur <= maxDurSec) count++;
        run = 0;
      }
    }
    return count;
  };

  const tootingEvents = countPulses(tootFlags, 0.22, 2.0);
  const quackingPulses = countPulses(quackFlags, 0.06, 0.24);
  const quackingEvents = quackingPulses >= 2 ? 1 : 0;
  const hissPulses = countPulses(hissFlags, 0.18, 2.0);
  const hissingDetected = hissPulses > 0;
  const hissFraction = hissFlags.length > 0 ? hissFlags.filter(Boolean).length / hissFlags.length : 0;
  const hissingScore = Number(Math.min(1, hissFraction * 2.2 + (hissingDetected ? 0.35 : 0)).toFixed(3));

  // Combined harmonic piping score (requires both 300–500 Hz prominence AND harmonic overtone confirmation)
  const pipingBandFrac = bandEnergy["300-500"] ?? 0;
  const bandContrast = Math.max(0, pipingBandFrac - ((bandEnergy["200-300"] ?? 0) + (bandEnergy["500-800"] ?? 0)) * 0.35);
  const pipingScore = Number(
    Math.max(
      0,
      Math.min(1, maxPipingSupport * 0.65 + (tootingEvents > 0 || quackingEvents > 0 ? 0.35 : 0) + bandContrast * 0.4),
    ).toFixed(3),
  );

  const { median: fundamentalHz, iqr: fundamentalIqrHz } = medianAndIqr(f0Samples);
  const harmonicity = yinCount > 0 ? harmonicitySum / yinCount : 0;
  const hnrDb = yinCount > 0 ? hnrDbSum / yinCount : -20;

  // Gain-invariant 13-D feature vector (matches FEATURE_NAMES in bee-sound-model.ts)
  const modelVector = [
    spectralCentroid / 1000,
    zcr,
    rolloff / 1000,
    spectralFlatness,
    (bandEnergy["100-200"] ?? 0) + (bandEnergy["200-300"] ?? 0),
    bandEnergy["300-500"] ?? 0,
    (bandEnergy["500-800"] ?? 0) + (bandEnergy["800-1500"] ?? 0),
    (bandEnergy["1500-3000"] ?? 0) + (bandEnergy["3000-8000"] ?? 0),
    meanMfcc[1] / 10,
    meanMfcc[2] / 10,
    meanMfcc[3] / 10,
    Math.min(1.5, deltaMfccEnergy / 4),
    harmonicity,
  ];

  // Build [32 mels x 32 time frames] segment-global normalized Log-Mel patch (pre-dB Mel pooling + area-averaged time pooling)
  let logMel32x32: Float32Array | null = null;
  if (frameRawMels.length >= 2) {
    const rawPatch = new Float32Array(32 * 32);
    const tCount = frameRawMels.length;
    let patchPeak = 1e-30;
    for (let t = 0; t < 32; t++) {
      const tStart = Math.floor((t * tCount) / 32);
      const tEnd = Math.max(tStart + 1, Math.floor(((t + 1) * tCount) / 32));
      const span = tEnd - tStart;
      for (let m = 0; m < 32; m++) {
        const b = m * 4;
        let acc = 0;
        for (let ti = tStart; ti < tEnd; ti++) {
          const fm = frameRawMels[ti];
          acc += (fm[b] + fm[b + 1] + fm[b + 2] + fm[b + 3]) * 0.25;
        }
        const avgPow = acc / span;
        rawPatch[m * 32 + t] = avgPow;
        if (avgPow > patchPeak) patchPeak = avgPow;
      }
    }
    logMel32x32 = melPowerToNormDb(rawPatch, patchPeak);
  }

  return {
    index,
    startSec,
    rms,
    zcr,
    spectralCentroid,
    spectralRolloff: rolloff,
    spectralFlatness,
    spectralEntropy,
    spectralFlux,
    dominantFreq: peakBin * binHz,
    fundamentalHz,
    fundamentalIqrHz,
    harmonicity,
    hnrDb,
    bandEnergy,
    pipingScore,
    tootingEvents,
    quackingEvents,
    hissingScore,
    hissingDetected,
    osbhLow,
    osbhHigh,
    mfcc: meanMfcc.map((v) => Number(v.toFixed(3))),
    deltaMfccEnergy: Number(deltaMfccEnergy.toFixed(4)),
    modelVector: modelVector.map((v) => Number(v.toFixed(4))),
    classification: conditioning || getEdgeRuntimeStatus().checkpointLoaded
      ? classifyWithEdgeRuntime(modelVector, conditioning, logMel32x32)
      : classifyFeatures(modelVector),
  };
}

/* ------------------------------------------- harmonic clade estimation ---- */

const CLADE_PROFILES: { name: string; band: [number, number]; note: string }[] = [
  {
    name: "Apis mellifera (Honey bee clade)",
    band: [180, 270],
    note: "Consistent with Apis mellifera wingbeat/brood-buzz fundamental (180–270 Hz). Subspecies (e.g. A. m. scutellata vs. European lineages) cannot be separated from hive audio alone.",
  },
  {
    name: "Bombus spp. (Bumblebee clade)",
    band: [115, 179],
    note: "Low fundamental (115–179 Hz) characteristic of larger Bombus thorax resonance or low-frequency fanning.",
  },
  {
    name: "Meliponini (Stingless bee clade)",
    band: [271, 460],
    note: "Higher wingbeat fundamental (271–460 Hz) typical of smaller Meliponini or agitated/piping honey bees.",
  },
];

export function identifySpecies(
  fundamentalHz: number,
  harmonicity: number,
  beeConf: number,
): AnalysisResult["species"] {
  if (beeConf < 0.45 || harmonicity < 0.35 || fundamentalHz < 100 || fundamentalHz > 550) {
    return {
      name: "Uncertain / Non-harmonic signal",
      confidence: Number(Math.max(0.1, beeConf * harmonicity).toFixed(3)),
      cladeNote:
        "Abstained: recording lacks a clear harmonic bee fundamental (low harmonicity or non-bee background noise).",
      abstained: true,
    };
  }

  let best = CLADE_PROFILES[0];
  let bestDist = Infinity;
  for (const p of CLADE_PROFILES) {
    const inBand = fundamentalHz >= p.band[0] && fundamentalHz <= p.band[1];
    const mid = (p.band[0] + p.band[1]) / 2;
    const dist = inBand ? 0 : Math.abs(fundamentalHz - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }

  const rawConf = (1 - Math.min(1, bestDist / 200)) * (0.55 + 0.45 * harmonicity);
  return {
    name: best.name,
    confidence: Number(Math.max(0.35, Math.min(0.92, rawConf)).toFixed(3)),
    cladeNote: best.note,
    abstained: false,
  };
}

/* ---------------------------------------------- health_state.py port ---- */

export function classifyHealth(segments: SegmentFeatures[], quality: SignalQualityReport) {
  const scored = segments.map((s) => s.classification);
  const gated = scored.filter((c) => c.beeConfidence >= 0.45);
  const used = gated.length > 0 ? gated : scored;
  const voted = voteClassifications(used);
  const beeShare = scored.length > 0 ? gated.length / scored.length : 0;

  let inconclusive = quality.inconclusive;
  let inconclusiveReason = quality.inconclusiveReason;
  if (!inconclusive && (beeShare < 0.25 || voted.beeConfidence < 0.4)) {
    inconclusive = true;
    inconclusiveReason =
      "Fewer than 25% of windows passed the bee/not-bee acoustic gate. Re-record closer to the hive entrance away from wind, voices, or engines.";
  }

  return {
    state: voted.state,
    confidence: Number((inconclusive ? Math.min(voted.confidence, 0.44) : voted.confidence).toFixed(4)),
    probabilities: voted.probabilities,
    beeConfidence: Number(voted.beeConfidence.toFixed(4)),
    windowsAnalyzed: used.length,
    windowsRejected: scored.length - used.length,
    inconclusive,
    inconclusiveReason,
  };
}

export { HEALTH_CLASSES };

/* --------------------------------------------- event_detector.py port ---- */

export function detectPiping(segments: SegmentFeatures[]) {
  const tootingEvents = segments.reduce((a, s) => a + s.tootingEvents, 0);
  const quackingEvents = segments.reduce((a, s) => a + s.quackingEvents, 0);
  const scoredEvents = segments.filter((s) => s.pipingScore >= 0.6 || s.tootingEvents > 0 || s.quackingEvents > 0);
  const confidence = segments.length ? Math.max(...segments.map((s) => s.pipingScore)) : 0;
  const peakSeg = scoredEvents.sort((a, b) => b.pipingScore - a.pipingScore)[0];
  return {
    detected: tootingEvents > 0 || quackingEvents > 0 || scoredEvents.length > 0,
    confidence: Number(confidence.toFixed(3)),
    events: Math.max(scoredEvents.length, tootingEvents + quackingEvents),
    tootingEvents,
    quackingEvents,
    peakHarmonicHz: peakSeg && peakSeg.fundamentalHz > 0 ? Math.round(peakSeg.fundamentalHz) : null,
  };
}

export function detectHissing(segments: SegmentFeatures[]) {
  const events = segments.filter((s) => s.hissingDetected).length;
  const confidence = segments.length ? Math.max(...segments.map((s) => s.hissingScore)) : 0;
  return {
    detected: events > 0,
    confidence: Number(confidence.toFixed(3)),
    events,
  };
}

/* --------------------------------- evidence-tiered bioacoustic findings ---- */

/**
 * Produces strictly evidence-tiered findings:
 * - `validated-acoustic`: colony behaviors with peer-reviewed acoustic signatures
 *   (queenlessness roar, swarm piping tooting/quacking, defensive hissing, fanning shifts).
 * - `correlative-advisory`: non-specific stress flags prompting physical checks
 *   (acoustics alone CANNOT diagnose AFB, EFB, Nosemosis, or Chalkbrood).
 */
export function inferDiseases(
  agg: AnalysisResult["aggregate"],
  health: { state: HealthState; confidence: number; inconclusive?: boolean },
  piping: AnalysisResult["piping"],
  hissing: AnalysisResult["hissing"],
  osbh: AnalysisResult["osbh"],
): DiseaseRisk[] {
  const b = agg.bandEnergy;
  const low = (b["100-200"] ?? 0) + (b["200-300"] ?? 0);
  const mid = (b["500-800"] ?? 0) + (b["800-1500"] ?? 0);
  const high = (b["1500-3000"] ?? 0) + (b["3000-8000"] ?? 0);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const damp = health.inconclusive ? 0.55 : 1.0;

  const raw: Omit<DiseaseRisk, "severity">[] = [
    {
      name: "Queenlessness / failing queen (acoustic marker)",
      score: clamp(
        ((health.state === "Queenless" ? 0.55 : 0.08) +
          (osbh.thresholdMet ? 0.30 : 0) +
          (low > 0.50 && agg.spectralCentroid < 1100 ? 0.18 : 0) -
          (piping.detected ? 0.2 : 0)) * damp,
      ),
      evidenceTier: "validated-acoustic",
      requiresPhysicalCheck: true,
      rationale:
        "Missing queen pheromone shifts colony hum toward lower centroid and alters the OSBH 500 Hz / 250 Hz Welch power ratio. Confirm by checking brood frames for eggs, open larvae, and emergency queen cells.",
      acousticMarker: `OSBH 500/250 Hz ratio ${osbh.ratio.toFixed(2)}, centroid ${agg.spectralCentroid.toFixed(0)} Hz, low-band ${(low * 100).toFixed(0)}%`,
    },
    {
      name: "Swarm preparation / harmonic queen piping",
      score: clamp(
        ((piping.tootingEvents > 0 ? 0.65 : piping.quackingEvents > 0 ? 0.55 : 0.05) +
          piping.confidence * 0.25 +
          (health.state === "Swarming" ? 0.25 : 0)) * damp,
      ),
      evidenceTier: "validated-acoustic",
      requiresPhysicalCheck: true,
      rationale:
        piping.tootingEvents > 0 || piping.quackingEvents > 0
          ? `Detected harmonic queen piping (${piping.tootingEvents} tooting, ${piping.quackingEvents} quacking) with verified 2f0 overtone support; inspect for capped swarm cells within 24–48 h.`
          : "No verified harmonic tooting or quacking pulses detected in the 200–600 Hz range.",
      acousticMarker: `tooting ${piping.tootingEvents}, quacking ${piping.quackingEvents}, 300–500 Hz ${((b["300-500"] ?? 0) * 100).toFixed(0)}%`,
    },
    {
      name: "Colony agitation / defensive hissing or disturbance",
      score: clamp(
        ((hissing.detected ? 0.55 + hissing.confidence * 0.3 : 0.06) +
          (agg.spectralFlux > 0.35 ? 0.2 : 0) +
          (high > 0.35 && agg.harmonicity < 0.45 ? 0.2 : 0)) * damp,
      ),
      evidenceTier: "validated-acoustic",
      requiresPhysicalCheck: true,
      rationale:
        "Broadband high-frequency bursts with elevated spectral flux and low harmonicity correspond to defensive hissing, robbing, or predator disturbance at the entrance.",
      acousticMarker: `hissing bursts ${hissing.events}, flux ${agg.spectralFlux.toFixed(2)}, high-band ${(high * 100).toFixed(0)}%`,
    },
    {
      name: "Thermoregulation / ventilation fanning shift",
      score: clamp(
        ((agg.spectralEntropy > 0.72 ? 0.30 : 0.08) +
          (mid > 0.38 ? 0.25 : 0) +
          (agg.fundamentalHz >= 185 && agg.fundamentalHz <= 245 && agg.harmonicity > 0.65 ? 0.15 : 0)) * damp,
      ),
      evidenceTier: "validated-acoustic",
      requiresPhysicalCheck: false,
      rationale:
        "Sustained mid-band airflow and steady wingbeat harmonicity indicate strong fanning for hive cooling or nectar dehydration; cross-check ambient heat and shade.",
      acousticMarker: `f0 ${agg.fundamentalHz > 0 ? `${agg.fundamentalHz.toFixed(0)} Hz` : "n/a"}, mid-band ${(mid * 100).toFixed(0)}%, entropy ${agg.spectralEntropy.toFixed(2)}`,
    },
    {
      name: "Non-specific acoustic stress (inspect for Varroa, pests, or brood issues)",
      score: clamp(
        ((health.state === "Stressed" ? 0.45 : 0.08) +
          (agg.spectralFlatness > 0.30 ? 0.25 : 0) +
          (agg.harmonicity < 0.42 ? 0.20 : 0) +
          high * 0.45) * damp,
      ),
      evidenceTier: "correlative-advisory",
      requiresPhysicalCheck: true,
      rationale:
        "Elevated broadband noise and reduced harmonicity signal non-specific colony stress. Bioacoustics alone cannot diagnose Varroa, AFB, EFB, Nosemosis, or Chalkbrood — perform an alcohol/sugar-roll mite wash and visual brood-frame check.",
      acousticMarker: `HNR ${agg.hnrDb.toFixed(1)} dB, flatness ${agg.spectralFlatness.toFixed(2)}, harmonicity ${(agg.harmonicity * 100).toFixed(0)}%`,
    },
  ];

  return raw
    .map((d) => ({
      ...d,
      score: Number(d.score.toFixed(3)),
      severity: (d.score >= 0.6 ? "high" : d.score >= 0.35 ? "moderate" : "low") as DiseaseRisk["severity"],
    }))
    .sort((a, b2) => b2.score - a.score);
}

/* ------------------------------------------------------- orchestration ---- */

export async function decodeAudio(file: Blob): Promise<{ audio: Float32Array; sampleRate: number }> {
  const buf = await file.arrayBuffer();
  const AC: typeof AudioContext =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const decoded = await ctx.decodeAudioData(buf.slice(0));
  const mono = decoded.getChannelData(0);
  const copy = new Float32Array(mono.length);
  copy.set(mono);
  void ctx.close();
  return { audio: copy, sampleRate: decoded.sampleRate };
}

export function analyzeAudio(
  rawAudio: Float32Array,
  rawSr: number,
  conditioning?: AcousticConditioningContext,
): AnalysisResult {
  const rawQuality = inspectRawQuality(rawAudio, rawSr);
  const resampled = resample(rawAudio, rawSr, TARGET_SR);
  const cleaned = bandpass(resampled, TARGET_SR);
  const segs = segmentAudio(cleaned, TARGET_SR);
  const hop = Math.max(1, Math.floor(WINDOW_SEC * TARGET_SR) - Math.floor(OVERLAP_SEC * TARGET_SR));

  const features = segs.map((s, i) => extractFeatures(s, TARGET_SR, i, (i * hop) / TARGET_SR, conditioning));

  const mean = (pick: (f: SegmentFeatures) => number) =>
    features.reduce((a, f) => a + pick(f), 0) / Math.max(1, features.length);

  const bandEnergy: Record<string, number> = {};
  for (const key of Object.keys(BANDS)) bandEnergy[key] = mean((f) => f.bandEnergy[key] ?? 0);

  const validF0s = features.map((f) => f.fundamentalHz).filter((v) => v > 0);
  const { median: fundamentalHz, iqr: fundamentalIqrHz } = medianAndIqr(validF0s);

  const aggregate = {
    rms: mean((f) => f.rms),
    zcr: mean((f) => f.zcr),
    spectralCentroid: mean((f) => f.spectralCentroid),
    spectralRolloff: mean((f) => f.spectralRolloff),
    spectralFlatness: mean((f) => f.spectralFlatness),
    spectralEntropy: mean((f) => f.spectralEntropy),
    spectralFlux: mean((f) => f.spectralFlux),
    dominantFreq: mean((f) => f.dominantFreq),
    fundamentalHz,
    fundamentalIqrHz,
    harmonicity: mean((f) => f.harmonicity),
    hnrDb: mean((f) => f.hnrDb),
    bandEnergy,
  };

  // Estimate clip-level SNR (dB) from frame energy distribution across the cleaned signal
  const frameEnergies: number[] = [];
  for (let off = 0; off + STFT_N_FFT <= cleaned.length; off += STFT_HOP * 2) {
    let e = 0;
    for (let j = 0; j < STFT_N_FFT; j++) {
      const v = cleaned[off + j];
      e += v * v;
    }
    frameEnergies.push(e / STFT_N_FFT);
  }
  frameEnergies.sort((a, b) => a - b);
  const p10 = frameEnergies[Math.floor(frameEnergies.length * 0.1)] || 1e-10;
  const p85 = frameEnergies[Math.floor(frameEnergies.length * 0.85)] || 1e-10;
  // Combine dynamic SNR with harmonicity-based HNR so steady continuous bee buzz (low dynamic variance, high HNR) isn't penalized
  const dynamicSnrDb = 10 * Math.log10(Math.max(p85, 1e-10) / Math.max(p10, 1e-10));
  const effectiveSnrDb = Number(Math.max(dynamicSnrDb, aggregate.hnrDb + 6).toFixed(1));
  const durationSec = Number((cleaned.length / TARGET_SR).toFixed(2));

  let inconclusive = false;
  let inconclusiveReason: string | undefined;
  if (durationSec < 1.8) {
    inconclusive = true;
    inconclusiveReason = "Recording is shorter than 2 seconds; capture 10–30 s at the hive entrance.";
  } else if (rawQuality.clippingRatio > 0.05) {
    inconclusive = true;
    inconclusiveReason = `Heavy microphone clipping detected (${(rawQuality.clippingRatio * 100).toFixed(1)}% clipped samples); move phone 10–15 cm back from the entrance.`;
  } else if (aggregate.rms < 1e-4) {
    inconclusive = true;
    inconclusiveReason = "Signal is near-silent; verify microphone permissions and hive proximity.";
  } else if (effectiveSnrDb < 3.5 && aggregate.harmonicity < 0.35) {
    inconclusive = true;
    inconclusiveReason = `Low signal-to-noise ratio (${effectiveSnrDb} dB) with weak harmonicity; re-record during calmer weather.`;
  }

  const qualityGrade: SignalQualityReport["qualityGrade"] =
    inconclusive || rawQuality.mainsHumDetected
      ? "poor"
      : effectiveSnrDb >= 10 && rawQuality.clippingRatio < 0.01 && aggregate.harmonicity >= 0.45
      ? "good"
      : "fair";

  const quality: SignalQualityReport = {
    snrDb: effectiveSnrDb,
    clippingRatio: Number(rawQuality.clippingRatio.toFixed(4)),
    mainsHumDetected: rawQuality.mainsHumDetected,
    mainsHumHz: rawQuality.mainsHumHz,
    hnrDb: Number(aggregate.hnrDb.toFixed(1)),
    qualityGrade,
    inconclusive,
    inconclusiveReason,
  };

  const health = classifyHealth(features, quality);
  const piping = detectPiping(features);
  const hissing = detectHissing(features);
  const species = identifySpecies(aggregate.fundamentalHz, aggregate.harmonicity, health.beeConfidence);

  // OSBH AudioHealth rule: Welch PSD 450–550 Hz / 200–300 Hz power ratio
  const lowSum = features.reduce((a, f) => a + f.osbhLow, 0);
  const highSum = features.reduce((a, f) => a + f.osbhHigh, 0);
  const osbhRatio = Number((highSum / Math.max(lowSum, 1e-9)).toFixed(3));
  const thresholdMet = osbhRatio >= OSBH_ALERT_RATIO;
  const osbh: AnalysisResult["osbh"] = {
    state: thresholdMet ? "QUEEN_MISSING" : health.inconclusive ? "LOW_ACTIVITY" : "ACTIVE",
    ratio: osbhRatio,
    thresholdMet,
  };

  const diseases = inferDiseases(aggregate, health, piping, hissing, osbh);

  // Welch PSD display spectrum (64 frequency buckets across 100 Hz – 8 kHz)
  const displayPsd = new Float32Array((STFT_N_FFT >> 1) + 1);
  let displayFrames = 0;
  for (let off = 0; off + STFT_N_FFT <= cleaned.length; off += STFT_HOP * 4) {
    const m = frameMagnitudeSpectrum(cleaned.subarray(off, off + STFT_N_FFT), STFT_N_FFT);
    for (let b = 0; b < displayPsd.length; b++) displayPsd[b] += m[b];
    displayFrames++;
  }
  if (displayFrames === 0) {
    const m = frameMagnitudeSpectrum(cleaned, STFT_N_FFT);
    for (let b = 0; b < displayPsd.length; b++) displayPsd[b] = m[b];
  } else {
    for (let b = 0; b < displayPsd.length; b++) displayPsd[b] /= displayFrames;
  }
  const cleanDisplay = denoise(displayPsd, 0.1);
  const binHz = TARGET_SR / STFT_N_FFT;
  const spectrum: { freq: number; magnitude: number }[] = [];
  const buckets = 64;
  const minBin = Math.max(1, Math.floor(BAND_LOW / binHz));
  const maxBin = Math.min(cleanDisplay.length - 1, Math.floor(BAND_HIGH / binHz));
  const per = Math.max(1, Math.floor((maxBin - minBin) / buckets));
  let peakMag = 1e-9;
  for (let i = minBin; i < maxBin; i += per) {
    let s = 0;
    let c = 0;
    for (let j = i; j < i + per && j < maxBin; j++) { s += cleanDisplay[j]; c++; }
    s /= Math.max(1, c);
    peakMag = Math.max(peakMag, s);
    spectrum.push({ freq: Math.round(i * binHz), magnitude: s });
  }
  for (const p of spectrum) p.magnitude = Number((p.magnitude / peakMag).toFixed(4));

  // Downsampled waveform envelope for drawing
  const points = 240;
  const step = Math.max(1, Math.floor(cleaned.length / points));
  const waveform: number[] = [];
  for (let i = 0; i < cleaned.length; i += step) {
    let m = 0;
    for (let j = i; j < i + step && j < cleaned.length; j++) m = Math.max(m, Math.abs(cleaned[j]));
    waveform.push(Number(m.toFixed(4)));
  }

  const meanModelVector: number[] = [];
  for (let d = 0; d < FEATURE_DIM; d++) {
    const avg = features.reduce((acc, f) => acc + (f.modelVector[d] ?? 0), 0) / Math.max(1, features.length);
    meanModelVector.push(Number(avg.toFixed(4)));
  }

  const runtimeProbe = classifyWithEdgeRuntime(meanModelVector, conditioning);
  const runtimeStatus = getEdgeRuntimeStatus();

  return {
    durationSec,
    sampleRate: TARGET_SR,
    segments: features,
    aggregate,
    quality,
    species,
    health,
    piping,
    hissing,
    osbh,
    diseases,
    spectrum,
    waveform,
    meanModelVector,
    conditioningNotes: runtimeProbe.conditioningNotes,
    runtimeEngine: runtimeStatus.engine,
    runtimeStatus,
    inferenceMode: runtimeStatus.checkpointLoaded ? runtimeStatus.engine : conditioning ? "conditioned-dsp-gaussian-v3" : "stft-welch-yin-gaussian-v2",
  };
}

export async function analyzeBlob(
  blob: Blob,
  conditioning?: AcousticConditioningContext,
): Promise<AnalysisResult> {
  await loadEdgeAcousticRuntime().catch(() => {});
  const { audio, sampleRate } = await decodeAudio(blob);
  return analyzeAudio(audio, sampleRate, conditioning);
}

/* --------------------------------- Track B: Orchard Pollination PAM Gate -- */

const PAM_TARGET_SR = 16000;
const PAM_WINDOW_SEC = 1.0;
const PAM_N_FFT = 1024;
const PAM_HOP = 256;
const PAM_MIN_RMS = 1e-4;
const PAM_MAX_WIND_FLATNESS = 0.45;
const PAM_MAX_CICADA_RATIO = 2.5;
const PAM_MAX_RAIN_CREST_DB = 18.0;

export type PollinationPamRejectionReason =
  | "near_silent"
  | "wind_flatness"
  | "cicada_cricket_chorus"
  | "rain_impulse";

export type PollinationPamWindowGate = {
  startSec: number;
  endSec: number;
  passedGate: boolean;
  spectralFlatness: number;
  cicadaRatio: number;
  rainCrestDb: number;
  rejectedReason: PollinationPamRejectionReason | null;
};

export type PollinationPamScreenReport = {
  durationSec: number;
  windowSec: number;
  totalWindows: number;
  validWindows: number;
  rejectedNoiseWindows: number;
  rejectionBreakdown: {
    nearSilent: number;
    windFlatness: number;
    cicadaChorus: number;
    rainImpulse: number;
  };
  evidenceTier: "pollination-telemetry";
  domainValidationStatus: "dsp-screening-no-pam-weights";
  pamWeightsLoaded: false;
  verifiedBuzzWindows: 0;
  sonicationWindows: 0;
  pollinationActivityIndex: null;
  floralSonicationRatio: null;
  disclosure: string;
  waveform: number[];
  windows: PollinationPamWindowGate[];
};

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function screenPollinationPamWindow(
  seg: Float32Array,
  startSec: number,
  endSec: number,
  sr: number,
): PollinationPamWindowGate {
  let sumSq = 0;
  for (let i = 0; i < seg.length; i++) sumSq += seg[i] * seg[i];
  const rms = seg.length > 0 ? Math.sqrt(sumSq / seg.length) : 0;
  if (seg.length < PAM_N_FFT || rms < PAM_MIN_RMS) {
    return {
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      passedGate: false,
      spectralFlatness: 1.0,
      cicadaRatio: 0.0,
      rainCrestDb: 0.0,
      rejectedReason: "near_silent",
    };
  }

  const nBins = (PAM_N_FFT >> 1) + 1;
  const binHz = sr / PAM_N_FFT;
  const meanPsd = new Float64Array(nBins);
  const frameFlatness: number[] = [];
  const frameEnergy: number[] = [];
  let frameCount = 0;

  const flatLoBin = Math.max(1, Math.ceil(100 / binHz));
  const flatHiBin = Math.min(nBins - 1, Math.floor(3500 / binHz));
  const flatCount = Math.max(1, flatHiBin - flatLoBin + 1);

  for (let off = 0; off + PAM_N_FFT <= seg.length; off += PAM_HOP) {
    const mag = frameMagnitudeSpectrum(seg.subarray(off, off + PAM_N_FFT), PAM_N_FFT);
    let totalPow = 0;
    let flatSum = 0;
    for (let b = 0; b < nBins; b++) {
      const p = mag[b] * mag[b];
      meanPsd[b] += p;
      totalPow += p;
      if (b >= flatLoBin && b <= flatHiBin) flatSum += p;
    }
    const arith = flatSum / flatCount;
    const relEps = Math.max(arith * 1e-12, 1e-30);
    let logSum = 0;
    for (let b = flatLoBin; b <= flatHiBin; b++) {
      logSum += Math.log(mag[b] * mag[b] + relEps);
    }
    const geom = Math.exp(logSum / flatCount);
    const flat = arith > 0 ? Math.max(0, Math.min(1, geom / Math.max(arith, 1e-30))) : 1.0;
    frameFlatness.push(flat);
    frameEnergy.push(totalPow / nBins + 1e-12);
    frameCount += 1;
  }

  if (frameCount > 0) {
    for (let b = 0; b < nBins; b++) meanPsd[b] /= frameCount;
  }

  const spectralFlatness = Number(medianOf(frameFlatness).toFixed(4));

  // Cicada / cricket 3.5–7.5 kHz vs flight 140–460 Hz ratio
  let flightSum = 0;
  let flightBins = 0;
  let cicadaSum = 0;
  let cicadaBins = 0;
  for (let b = 0; b < nBins; b++) {
    const f = b * binHz;
    if (f >= 140 && f <= 460) {
      flightSum += meanPsd[b];
      flightBins += 1;
    } else if (f >= 3500 && f <= 7500) {
      cicadaSum += meanPsd[b];
      cicadaBins += 1;
    }
  }
  const flightMean = flightBins > 0 ? flightSum / flightBins : 1e-12;
  const cicadaMean = cicadaBins > 0 ? cicadaSum / cicadaBins : 0;
  const cicadaRatio = Number((cicadaMean / Math.max(flightMean, 1e-12)).toFixed(3));

  const maxFrameE = frameEnergy.length > 0 ? Math.max(...frameEnergy) : 1e-12;
  const medFrameE = Math.max(medianOf(frameEnergy), 1e-12);
  const rainCrestDb = Number((10 * Math.log10(Math.max(maxFrameE, 1e-12) / medFrameE)).toFixed(2));

  let rejectedReason: PollinationPamRejectionReason | null = null;
  if (spectralFlatness >= PAM_MAX_WIND_FLATNESS) {
    rejectedReason = "wind_flatness";
  } else if (cicadaRatio > PAM_MAX_CICADA_RATIO) {
    rejectedReason = "cicada_cricket_chorus";
  } else if (rainCrestDb > PAM_MAX_RAIN_CREST_DB) {
    rejectedReason = "rain_impulse";
  }

  return {
    startSec: Number(startSec.toFixed(2)),
    endSec: Number(endSec.toFixed(2)),
    passedGate: rejectedReason === null,
    spectralFlatness,
    cicadaRatio,
    rainCrestDb,
    rejectedReason,
  };
}

/**
 * Track B Orchard Pollination PAM 1-s sliding-window environmental quality gate.
 * Mirrors `ml/beesound_ai/beesound/pollination_pam.py` (wind flatness <= 0.45,
 * cicada 3.5-7.5 kHz notch <= 2.5x, rain crest <= 18 dB). Strictly withholds
 * pollinator buzz counts and PAI (null) while trained PAM weights are absent.
 */
export function analyzeOrchardPollinationPam(
  pcm: Float32Array,
  sampleRate: number,
): PollinationPamScreenReport {
  const sig = sampleRate !== PAM_TARGET_SR ? resample(pcm, sampleRate, PAM_TARGET_SR) : pcm;
  const sr = PAM_TARGET_SR;
  const durationSec = Number((sig.length / sr).toFixed(2));
  const winSamples = Math.max(PAM_N_FFT, Math.round(PAM_WINDOW_SEC * sr));

  const windows: PollinationPamWindowGate[] = [];
  if (sig.length <= winSamples) {
    windows.push(screenPollinationPamWindow(sig, 0, durationSec, sr));
  } else {
    for (let start = 0; start + winSamples <= sig.length; start += winSamples) {
      const end = start + winSamples;
      windows.push(screenPollinationPamWindow(sig.subarray(start, end), start / sr, end / sr, sr));
    }
  }

  const breakdown = { nearSilent: 0, windFlatness: 0, cicadaChorus: 0, rainImpulse: 0 };
  for (const w of windows) {
    if (w.rejectedReason === "near_silent") breakdown.nearSilent += 1;
    else if (w.rejectedReason === "wind_flatness") breakdown.windFlatness += 1;
    else if (w.rejectedReason === "cicada_cricket_chorus") breakdown.cicadaChorus += 1;
    else if (w.rejectedReason === "rain_impulse") breakdown.rainImpulse += 1;
  }

  const rejectedNoiseWindows = windows.filter((w) => !w.passedGate).length;
  const validWindows = windows.length - rejectedNoiseWindows;

  const points = 240;
  const step = Math.max(1, Math.floor(sig.length / points));
  const waveform: number[] = [];
  for (let i = 0; i < sig.length; i += step) {
    let m = 0;
    for (let j = i; j < i + step && j < sig.length; j++) m = Math.max(m, Math.abs(sig[j]));
    waveform.push(Number(m.toFixed(4)));
  }

  return {
    durationSec,
    windowSec: PAM_WINDOW_SEC,
    totalWindows: windows.length,
    validWindows,
    rejectedNoiseWindows,
    rejectionBreakdown: breakdown,
    evidenceTier: "pollination-telemetry",
    domainValidationStatus: "dsp-screening-no-pam-weights",
    pamWeightsLoaded: false,
    verifiedBuzzWindows: 0,
    sonicationWindows: 0,
    pollinationActivityIndex: null,
    floralSonicationRatio: null,
    disclosure:
      "Track B Orchard PAM environmental quality screening is active (wind, cicada 3.5–7.5 kHz notch, rain crest). Trained pollinator buzz/sonication neural weights are not yet loaded; PAI and buzz counts are intentionally withheld until a calibrated >=90% precision PAM checkpoint is promoted.",
    waveform,
    windows,
  };
}

export async function analyzeBlobPollinationPam(blob: Blob): Promise<PollinationPamScreenReport> {
  const { audio, sampleRate } = await decodeAudio(blob);
  return analyzeOrchardPollinationPam(audio, sampleRate);
}
