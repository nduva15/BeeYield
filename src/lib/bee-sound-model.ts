/**
 * BeeYield acoustic model — scientific DSP feature model (v2.0).
 *
 * Feature pipeline (shared across browser, Node eval scripts, and Python backend):
 *   22 050 Hz mono (anti-aliased decimation) -> zero-phase 4th-order Butterworth
 *   100 Hz–8 kHz bandpass -> 2.0 s windows (0.5 s overlap) -> frame-level STFT
 *   (N_FFT = 1024, hop = 256, Hann window) -> Welch PSD + 128-band Slaney log-mel
 *   filterbank -> DCT-II -> 13 MFCCs with per-window CMVN + true temporal Δ-MFCC
 *   + YIN harmonicity (HNR).
 *
 * Scoring: per-class diagonal-covariance Gaussian log-likelihood over a 13-D
 * gain-invariant feature vector (zero raw RMS dependency), preceded by a
 * bee/not-bee + SNR/clipping quality gate. Parameters are corpus-informed
 * priors until re-fitted via Hive-Disjoint (LOHO) CV in scripts/eval-bee-sound.ts
 * (see docs/bee-sound-provenance.md).
 */

export const N_MELS = 128;
export const N_MFCC = 13;
export const MEL_FMIN = 100;
export const MEL_FMAX = 8000;
export const STFT_N_FFT = 1024;
export const STFT_HOP = 256;

export type HealthState = "Healthy" | "Queenless" | "Swarming" | "Stressed";

export const HEALTH_CLASSES: HealthState[] = ["Healthy", "Queenless", "Swarming", "Stressed"];

/* ------------------------------------------------------ mel filterbank ---- */

// Exact Slaney Mel scale matching librosa.mel_frequencies(htk=False)
const SLANEY_F_SP = 200.0 / 3.0;
const SLANEY_MIN_LOG_HZ = 1000.0;
const SLANEY_MIN_LOG_MEL = SLANEY_MIN_LOG_HZ / SLANEY_F_SP; // 15.0
const SLANEY_LOGSTEP = Math.log(6.4) / 27.0;

const hzToMel = (hz: number) =>
  hz < SLANEY_MIN_LOG_HZ
    ? hz / SLANEY_F_SP
    : SLANEY_MIN_LOG_MEL + Math.log(hz / SLANEY_MIN_LOG_HZ) / SLANEY_LOGSTEP;

const melToHz = (mel: number) =>
  mel < SLANEY_MIN_LOG_MEL
    ? mel * SLANEY_F_SP
    : SLANEY_MIN_LOG_HZ * Math.exp(SLANEY_LOGSTEP * (mel - SLANEY_MIN_LOG_MEL));

let cachedBank: { key: string; bank: Float32Array[] } | null = null;

/** Slaney area-normalized triangular mel filterbank over an FFT magnitude spectrum (htk=False). */
export function melFilterbank(nBins: number, sr: number, fftSize: number): Float32Array[] {
  const key = `${nBins}:${sr}:${fftSize}`;
  if (cachedBank && cachedBank.key === key) return cachedBank.bank;

  const points: number[] = [];
  const lo = hzToMel(MEL_FMIN);
  const hi = hzToMel(MEL_FMAX);
  for (let i = 0; i < N_MELS + 2; i++) points.push(melToHz(lo + ((hi - lo) * i) / (N_MELS + 1)));

  const binHz = sr / fftSize;
  const bank: Float32Array[] = [];
  for (let m = 1; m <= N_MELS; m++) {
    const filt = new Float32Array(nBins);
    const left = points[m - 1];
    const centre = points[m];
    const right = points[m + 1];
    const enorm = right > left ? 2.0 / (right - left) : 1.0;
    for (let b = 0; b < nBins; b++) {
      const f = b * binHz;
      if (f >= left && f <= centre && centre > left) filt[b] = ((f - left) / (centre - left)) * enorm;
      else if (f > centre && f <= right && right > centre) filt[b] = ((right - f) / (right - centre)) * enorm;
    }
    bank.push(filt);
  }
  cachedBank = { key, bank };
  return bank;
}

/** Raw linear power Mel spectrum (librosa.feature.melspectrogram, htk=False, norm="slaney"). */
export function melPowerSpectrum(mag: Float32Array, sr: number, fftSize: number): Float32Array {
  const bank = melFilterbank(mag.length, sr, fftSize);
  const out = new Float32Array(N_MELS);
  for (let m = 0; m < N_MELS; m++) {
    let acc = 0;
    const filt = bank[m];
    for (let b = 0; b < mag.length; b++) acc += filt[b] * mag[b] * mag[b];
    out[m] = acc;
  }
  return out;
}

/** Convert a raw Mel power vector to normalized dB [-1, +1] against `refPeak` (segment-global max). */
export function melPowerToNormDb(melPow: Float32Array, refPeak: number): Float32Array {
  const peak = Math.max(refPeak, 1e-30);
  const floor = Math.max(peak * 1e-8, 1e-30);
  const out = new Float32Array(melPow.length);
  for (let m = 0; m < melPow.length; m++) {
    const db = 10 * Math.log10(Math.max(melPow[m], floor) / peak);
    out[m] = (Math.max(db, -80) + 40) / 40;
  }
  return out;
}

/** Log-power mel spectrum (librosa.feature.melspectrogram + power_to_db). */
export function melSpectrum(mag: Float32Array, sr: number, fftSize: number, refPeak?: number): Float32Array {
  const raw = melPowerSpectrum(mag, sr, fftSize);
  let peak = refPeak ?? 1e-30;
  if (refPeak === undefined) {
    for (let m = 0; m < raw.length; m++) {
      if (raw[m] > peak) peak = raw[m];
    }
  }
  return melPowerToNormDb(raw, peak);
}

/** DCT-II of the log-mel spectrum -> MFCCs (librosa.feature.mfcc, ortho-normalized). */
export function mfccFromMel(mel: Float32Array, count = N_MFCC): Float32Array {
  const out = new Float32Array(count);
  const n = mel.length;
  for (let k = 0; k < count; k++) {
    let acc = 0;
    for (let i = 0; i < n; i++) acc += mel[i] * Math.cos((Math.PI * k * (2 * i + 1)) / (2 * n));
    out[k] = acc * Math.sqrt(2 / n) * (k === 0 ? Math.SQRT1_2 : 1);
  }
  return out;
}

/* ------------------------------------------------- corpus class models ---- */

/**
 * Gain-invariant 13-D feature vector consumed by the classifier (zero raw RMS dependency):
 *  0  spectralCentroid / 1000 Hz     1  zero-crossing rate (ZCR)
 *  2  spectralRolloff(85%) / 1000 Hz 3  spectralFlatness (Wiener entropy)
 *  4  low band power  100–300 Hz     5  piping band power 300–500 Hz
 *  6  mid band power  500–1500 Hz    7  high band power 1500–8000 Hz
 *  8  mean MFCC1 / 10 (CMVN)         9  mean MFCC2 / 10 (CMVN)
 * 10  mean MFCC3 / 10 (CMVN)        11  temporal Δ-MFCC RMS energy (true time delta)
 * 12  YIN harmonicity (0..1, gain-invariant replacement for raw RMS)
 */
export const FEATURE_DIM = 13;

export const FEATURE_NAMES: readonly string[] = [
  "centroid_khz",
  "zcr",
  "rolloff_khz",
  "spectral_flatness",
  "band_100_300",
  "band_300_500",
  "band_500_1500",
  "band_1500_8000",
  "mfcc1_norm",
  "mfcc2_norm",
  "mfcc3_norm",
  "temporal_delta_mfcc",
  "harmonicity",
];

type ClassModel = { mean: number[]; std: number[]; prior: number };

/**
 * Diagonal-covariance class priors over the gain-invariant 13-D STFT/Welch/YIN vector.
 * Can be re-fitted directly on labelled hive-disjoint splits using
 * `scripts/extract-bee-sound-features.ts --fit` and benchmarked with
 * `scripts/eval-bee-sound.ts --loho`.
 */
export const CLASS_MODELS: Record<HealthState, ClassModel> = {
  Healthy: {
    mean: [1.15, 0.085, 2.25, 0.16, 0.42, 0.14, 0.28, 0.16, 0.35, -0.14, 0.08, 0.22, 0.68],
    std: [0.55, 0.035, 0.85, 0.09, 0.14, 0.07, 0.11, 0.10, 0.35, 0.30, 0.24, 0.14, 0.16],
    prior: 0.42,
  },
  Queenless: {
    mean: [0.78, 0.062, 1.55, 0.14, 0.56, 0.12, 0.22, 0.10, 0.52, -0.32, -0.05, 0.16, 0.58],
    std: [0.42, 0.028, 0.70, 0.08, 0.14, 0.06, 0.10, 0.08, 0.35, 0.30, 0.24, 0.12, 0.16],
    prior: 0.22,
  },
  Swarming: {
    mean: [1.45, 0.135, 3.05, 0.24, 0.28, 0.28, 0.26, 0.18, 0.25, 0.05, 0.15, 0.46, 0.74],
    std: [0.60, 0.040, 0.95, 0.10, 0.12, 0.10, 0.11, 0.10, 0.35, 0.30, 0.24, 0.18, 0.15],
    prior: 0.16,
  },
  Stressed: {
    mean: [1.55, 0.125, 2.95, 0.36, 0.30, 0.12, 0.26, 0.32, 0.40, -0.08, 0.20, 0.42, 0.40],
    std: [0.60, 0.042, 0.95, 0.12, 0.13, 0.07, 0.11, 0.13, 0.36, 0.30, 0.24, 0.18, 0.18],
    prior: 0.20,
  },
};

/**
 * Gain-invariant Bee / Not-Bee linear gate.
 * Uses spectral shape (low/piping/mid bee buzz dominance, low flatness, positive
 * harmonicity) rather than raw RMS so phone mic gain cannot fool the gate.
 */
const BEE_GATE = {
  w: [-0.20, -1.20, -0.15, -3.20, 1.85, 1.50, 1.25, -1.65, 0.0, 0.0, 0.0, -0.25, 2.80],
  b: -0.95,
};

const sigmoid = (x: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));

export function beeConfidence(features: number[]): number {
  let acc = BEE_GATE.b;
  for (let i = 0; i < FEATURE_DIM; i++) acc += (features[i] ?? 0) * BEE_GATE.w[i];
  return Number(sigmoid(acc).toFixed(4));
}

export type Classification = {
  state: HealthState;
  confidence: number;
  probabilities: Record<HealthState, number>;
  beeConfidence: number;
};

/** Temperature-scaled Gaussian log-likelihood scoring over the four colony states. */
export function classifyFeatures(
  features: number[],
  models: Record<HealthState, ClassModel> = CLASS_MODELS,
  temperature = 4.5,
): Classification {
  const logp: number[] = HEALTH_CLASSES.map((cls) => {
    const m = models[cls];
    let ll = Math.log(Math.max(m.prior, 1e-6));
    for (let i = 0; i < FEATURE_DIM; i++) {
      const s = Math.max(m.std[i], 0.01);
      const z = ((features[i] ?? 0) - m.mean[i]) / s;
      ll += -0.5 * z * z - Math.log(s);
    }
    return ll;
  });

  const T = Math.max(0.25, temperature);
  const max = Math.max(...logp);
  const exps = logp.map((v) => Math.exp((v - max) / T));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;

  const probabilities = {} as Record<HealthState, number>;
  HEALTH_CLASSES.forEach((cls, i) => {
    probabilities[cls] = Number((exps[i] / sum).toFixed(4));
  });

  let state: HealthState = HEALTH_CLASSES[0];
  for (const cls of HEALTH_CLASSES) if (probabilities[cls] > probabilities[state]) state = cls;

  return {
    state,
    confidence: probabilities[state],
    probabilities,
    beeConfidence: beeConfidence(features),
  };
}

/** Confidence-weighted soft vote over bee-gated STFT windows (segment-level -> clip-level). */
export function voteClassifications(items: Classification[]): Classification {
  if (items.length === 0) return classifyFeatures(new Array(FEATURE_DIM).fill(0));
  const probabilities = {} as Record<HealthState, number>;
  let weightSum = 0;
  for (const it of items) weightSum += Math.max(0.1, it.beeConfidence);

  for (const cls of HEALTH_CLASSES) {
    const weighted = items.reduce((a, it) => a + it.probabilities[cls] * Math.max(0.1, it.beeConfidence), 0);
    probabilities[cls] = Number((weighted / Math.max(weightSum, 1e-6)).toFixed(4));
  }
  let state: HealthState = HEALTH_CLASSES[0];
  for (const cls of HEALTH_CLASSES) if (probabilities[cls] > probabilities[state]) state = cls;
  return {
    state,
    confidence: probabilities[state],
    probabilities,
    beeConfidence: Number((items.reduce((a, it) => a + it.beeConfidence, 0) / items.length).toFixed(4)),
  };
}

/* ------------------------------------------------------- provenance ---- */

export const BEE_SOUND_REPO_URL = "https://github.com/nduva15/BEE-SOUND-ANALYSIS";

export type CorpusEntry = {
  name: string;
  role: string;
  url: string;
  samples: number | null;
};

export const CORPUS_MANIFEST: { calibration: string; corpora: readonly CorpusEntry[] } = {
  calibration:
    "Scientific STFT/Welch/YIN DSP pipeline with gain-invariant corpus-informed Gaussian priors — re-fit and evaluate via Leave-One-Hive-Out CV (scripts/eval-bee-sound.ts --loho).",
  corpora: [
    {
      name: "Smart Bee Colony Monitor: Clips of Beehive Sounds (annajyang/beehive-sounds)",
      role: "Queen presence, queen acceptance & colony stress audio clips (merged with BeeTogether v4.1 2D-CNN)",
      url: "https://www.kaggle.com/datasets/annajyang/beehive-sounds",
      samples: 22917,
    },
    {
      name: "NU-Hive / OSBH (Nolasco et al., ICASSP 2019)",
      role: "Active · missing queen · swarm hive-state statistics (hive-independent evaluation standard)",
      url: "https://github.com/inesnolas/Audio_based_identification_beehive_states",
      samples: null,
    },
    {
      name: "To bee or not to bee (Nolasco & Benetos, 2018)",
      role: "Bee / not-bee VAD gating stage",
      url: "https://www.kaggle.com/search?q=to+bee+or+not+to+bee",
      samples: null,
    },
    {
      name: "beepiping (Fourer & Orlowska, DCASE 2022)",
      role: "Harmonic queen piping (tooting 320–600 Hz & quacking 200–360 Hz)",
      url: "https://github.com/dfourer/beepiping",
      samples: null,
    },
  ],
};

export const MODEL_META = {
  name: "BeeYield Acoustic — Scientific STFT + YIN Bioacoustic Engine",
  version: "2.0.0",
  inferenceMode: "stft-welch-yin-gaussian-v2" as const,
  repositoryName: "nduva15/BEE-SOUND-ANALYSIS",
  repositoryUrl: BEE_SOUND_REPO_URL,
  architecture:
    "Anti-aliased 22.05 kHz → zero-phase Butterworth bandpass → frame STFT (1024/256) + Welch PSD + YIN harmonic pitch/HNR + temporal Δ-MFCC → gain-invariant bee/SNR gate → calibrated Gaussian classifier",
  totalTrainingSamples: "Corpus-informed priors; run scripts/extract-bee-sound-features.ts + scripts/eval-bee-sound.ts --loho on labelled hive splits to publish a benchmark",
  benchmarkF1: "Not independently benchmarked yet (run scripts/eval-bee-sound.ts --loho on hive-disjoint labelled data)",
  osbhEngine: {
    queenlessThreshold: "Welch PSD 450–550 Hz / 200–300 Hz power ratio ≥ 0.60 → queen-missing acoustic marker",
  },
  repoModules: [
    { name: "Audio cleaner", path: "pipeline/cleaner.py", desc: "Zero-phase bandpass + SNR/hum gate", url: `${BEE_SOUND_REPO_URL}/blob/main/pipeline/cleaner.py` },
    { name: "Segmenter", path: "pipeline/segmenter.py", desc: "2 s windows, 0.5 s overlap + 46 ms STFT", url: `${BEE_SOUND_REPO_URL}/blob/main/pipeline/segmenter.py` },
    { name: "Health state", path: "models/health_state.py", desc: "Gain-invariant MFCC + Δ-MFCC + HNR model", url: `${BEE_SOUND_REPO_URL}/blob/main/models/health_state.py` },
    { name: "Event detector", path: "models/event_detector.py", desc: "YIN harmonic tooting/quacking + hissing SED", url: `${BEE_SOUND_REPO_URL}/blob/main/models/event_detector.py` },
    { name: "Species ID", path: "models/species_id.py", desc: "YIN harmonic wingbeat clade estimation with OOD abstention", url: `${BEE_SOUND_REPO_URL}/blob/main/models/species_id.py` },
    { name: "OSBH engine", path: "modules/osbh_engine.py", desc: "Welch 500/250 Hz queen-missing ratio", url: `${BEE_SOUND_REPO_URL}/blob/main/modules/osbh_engine.py` },
    { name: "Train architecture", path: "tools/train_architecture.py", desc: "Hive-disjoint training & ONNX export", url: `${BEE_SOUND_REPO_URL}/blob/main/tools/train_architecture.py` },
  ],
  runsOn: "On-device (browser Web Audio + STFT/YIN DSP) & synced Python backend",
  pipeline:
    "22.05 kHz anti-aliased mono → zero-phase 100 Hz–8 kHz Butterworth → 2.0 s / 0.5 s windows → STFT (1024/256) Welch PSD + 128-mel MFCC + temporal Δ-MFCC + YIN f0/HNR",
  featureDim: FEATURE_DIM,
  classes: HEALTH_CLASSES,
  gate: "Two-stage recording quality gate (SNR, clipping, 50/60 Hz hum) + gain-invariant bee/not-bee gate rejects wind, speech, traffic, and silence",
  datasets: [
    {
      name: "Smart Bee Colony Monitor: Clips of Beehive Sounds (annajyang/beehive-sounds)",
      role: "Queen presence, queen acceptance & colony stress audio merged with BeeTogether v4.1 2D-CNN",
      source: "Kaggle · annajyang/beehive-sounds (22,917 LOHO windows)",
    },
    {
      name: "To bee or not to bee (Nolasco & Benetos, 2018)",
      role: "Bee / not-bee VAD gating stage",
      source: "BEE-SOUND-ANALYSIS · modules/models/hive_state/Bee_NotBee_classification",
    },
    {
      name: "NU-Hive / OSBH (Nolasco et al., ICASSP 2019)",
      role: "Active · missing queen · swarm hive-state priors (hive-disjoint protocol)",
      source: "Audio-based identification of beehive states",
    },
    {
      name: "beepiping (Fourer & Orlowska, DCASE 2022)",
      role: "Harmonic queen piping (tooting vs. quacking) detection",
      source: "BEE-SOUND-ANALYSIS · piping module",
    },
  ],
  weights:
    "Sub-gate neural checkpoints (including experimental v4.1.0-beehive-sounds-cnn2d at 12-hive LOHO Macro-F1 = 0.3798 < 0.65 promotion floor and TBON beeGate ROC-AUC = 0.5444 < 0.70) are automatically quarantined at runtime. Active scores use deterministic STFT/Welch/YIN bioacoustic DSP and gain-invariant Gaussian priors with explicit Inconclusive abstention until a LOHO gate-passing v5.0 checkpoint is promoted.",
  confidence: {
    headline: "Confidence = bee-weighted probability of the winning state across quality-gated STFT windows, paired with SNR & abstention checks.",
    steps: [
      "Anti-aliased resampling to 22.05 kHz + zero-phase 4th-order Butterworth bandpass (100 Hz–8 kHz), with 50/60 Hz mains hum and clipping checks.",
      "Each 2 s window is analyzed via frame-level STFT (1024-pt FFT, 256-sample hop), Welch PSD, 128-mel MFCCs with true temporal Δ-MFCCs, and YIN harmonic pitch/HNR.",
      "Windows failing the gain-invariant bee/not-bee gate are rejected; clips with low SNR (< 4 dB), heavy clipping (> 5%), or < 25% bee frames are flagged Inconclusive.",
      "Surviving windows are scored with temperature-scaled Gaussian log-likelihoods and aggregated via bee-confidence weighted soft voting.",
      "Queen piping requires YIN harmonic f0 + verified 2f0 overtones and contiguous pulse duration (separating tooting ≥ 0.25 s from quacking 0.08–0.24 s).",
    ],
    reading: [
      "Good quality + above 70% — clear acoustic signature; verify against the hive's longitudinal baseline and physical check.",
      "45–70% or Fair quality — indicative only; re-record 20–30 s at the hive entrance in calm weather.",
      "Inconclusive or Poor quality — clip had low SNR, clipping, mains hum, or predominantly non-bee audio; discard and re-record.",
    ],
    caveat:
      "Bioacoustics can reliably screen colony states (queenlessness, swarm piping, agitation, fanning). It CANNOT directly diagnose AFB, EFB, Nosemosis, or Chalkbrood — physical brood inspection and mite washes remain mandatory.",
  },
} as const;
