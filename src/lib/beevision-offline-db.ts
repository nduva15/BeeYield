export type AppLocale = "en" | "sw";
export type HiveType = "langstroth" | "ktbh" | "log";
export type LightingBucket = "dawn" | "noon_glare" | "shade" | "dusk";
export type OpticalGateTier = "optimal" | "fair" | "rejected";
export type VerificationVerdict = "confirmed" | "false_alarm" | "unsure";

export type EventDecisionStatus =
  | "healthy"
  | "swarm_urgent"
  | "swarm_departed"
  | "cast_swarm_alert"
  | "queenless_alert"
  | "dearth_absconding_risk"
  | "disturbance_urgent"
  | "robbing_critical"
  | "varroa_action"
  | "watch_list"
  | "active_learning_queue";

export type AlertSeverity =
  | "none"
  | "watch_list"
  | "active_learning_queue"
  | "advisory"
  | "urgent_sms"
  | "critical_sms";

export type QueenCellType =
  | "play_cup"
  | "swarm_margin"
  | "supersedure_or_emergency_face"
  | "unknown";

export interface OpticalGateReport {
  tier: OpticalGateTier;
  tenengradScore: number;
  glarePct: number;
  shadowPct: number;
  clippedPct: number;
  meanLuminance: number;
  oodBeeCombProb: number;
  medianMichelsonContrast?: number;
  partialShadeSpread?: number;
  harshPartialShade?: boolean;
  qualityScore?: number;
  latencyMs?: number;
  alertEligible?: boolean;
  oodSource?: string;
  resolution_mode?: "standard" | "hd";
  degraded_resolution?: boolean;
  varroa_egg_confidence?: "normal" | "low";
  resolution_advisory?: string | null;
  pipeline_mode?: "mode_a" | "mode_b";
  target_status?: Record<string, string>;
  px_per_mm?: number | null;
  egg_cone_eligible?: boolean;
  causeCode:
    | "ok"
    | "blur"
    | "glare"
    | "low_light"
    | "partial_shade"
    | "ood_non_hive"
    | "fair_advisory"
    | "invalid_frame";
  coaching: Record<AppLocale, string>;
}

export interface DetectionBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
  className:
    | "bee_body"
    | "queen_bee"
    | "drone_bee"
    | "queen_cell"
    | "queen_cup"
    | "capped_queen_cell"
    | "varroa"
    | "varroa_mite"
    | "deformed_wing_bee"
    | "dwv_bee"
    | "abnormal_larva"
    | "chalkbrood_mummy"
    | "wax_moth_gallery"
    | "small_hive_beetle"
    | "ant"
    | "wasp_predator"
    | (string & {});
}

export interface MiteCropEvidence {
  id: string;
  imageDataUrl: string; // Native 128x128 px crop
  phoreticVarroaProb: number;
  deformedWingProb: number;
  chalkbroodProb: number;
  sourceBox: { x1: number; y1: number; x2: number; y2: number };
}

export interface BroodSolidityReport {
  broodSolidityPct: number;
  status: "healthy_solid" | "monitor" | "colony_comb_stress_advisory";
  rankedHypotheses: string[];
  advisoryMessage: string;
  droneBroodPct?: number;
}

export interface PollinatorPredictionItem {
  label: string;
  prob: number;
  isBeneficialPollinator: boolean;
}

export interface PollinatorSafetyResult {
  pollinatorDetected: boolean;
  speciesLabel: string | null;
  calibratedProb: number;
  spraySafetyLock?: boolean;
  modelAvailable?: boolean;
  advisory?: Record<AppLocale, string>;
  topPredictions?: PollinatorPredictionItem[];
  reason?: string;
}

export interface QueenAnalysisReport {
  queenDetected: boolean;
  queenProb: number | null;
  retinueWorkerCount: number;
  queenCropDataUrl: string | null;
  queenBox: { x1: number; y1: number; x2: number; y2: number } | null;
  queenCellCount: number;
  queenCupCount?: number;
  queenCellType?: QueenCellType;
  status: "queen_confirmed_visual" | "queen_cells_spotted" | "not_visible_in_frame";
  advisoryMessage: string;
}

export interface BeeCountReport {
  totalVisibleBees: number;
  workerCount: number;
  droneCount: number;
  queenCount: number;
  combCoveragePct: number;
  crowdingLevel: "sparse" | "moderate" | "crowded_occluded";
  liebefeldEstimatedMin: number;
  liebefeldEstimatedMax: number;
  droneRatioPct: number;
  varroaPer100VisibleBees: number | null;
}

export type FrameSenseDotLayer = "organisms" | "threats" | "brood_health" | "stores";

export type FrameSenseDotCategory =
  | "worker_bee"
  | "drone_bee"
  | "queen_bee"
  | "queen_cell"
  | "varroa_mite"
  | "dwv_bee"
  | "hive_pest"
  | "egg"
  | "healthy_larva"
  | "healthy_capped_brood"
  | "drone_brood"
  | "pollen_cell"
  | "nectar_honey_cell"
  | "empty_cell"
  | "suspected_disease_cell";

export interface FrameSenseScaleReport {
  pxPerMm: number | null;
  method: string;
  canDetectBees: boolean;
  canDetectMitesAndLesions: boolean;
  canDetectEggs: boolean;
  eggParallaxZoneRadiusNorm: number;
  guidance: {
    en: string | null;
    sw: string | null;
  };
}

export interface FrameSenseDot {
  id: string;
  layer: FrameSenseDotLayer;
  category: FrameSenseDotCategory;
  xNorm: number;
  yNorm: number;
  calibratedProb: number;
  labelEn: string;
  labelSw: string;
  requiresPhysicalConfirmation: boolean;
  sourceBox: { x1: number; y1: number; x2: number; y2: number } | null;
  subLabel: string | null;
}

export interface FrameSenseColonyHealthIndicators {
  visibleBees: number;
  queenSpotted: boolean;
  eggsConfirmed: boolean | "move_closer_macro_required";
  healthyBroodCells: number;
  droneBroodCells?: number;
  droneBroodPct?: number;
  suspectedDiseaseCells: number;
  verifiedMiteDots: number;
  broodCellHealthRatio: number | null;
  broodSolidityPct?: number | null;
}

export interface FrameSenseDotPayload {
  imageWidth: number;
  imageHeight: number;
  scale: FrameSenseScaleReport;
  countsByCategory: Record<string, number>;
  colonyHealthIndicators: FrameSenseColonyHealthIndicators;
  suppressedCategories: string[];
  dots: FrameSenseDot[];
}

export interface CombTriageApiResponse {
  sampleId: string;
  hiveId: string;
  tileCount: number;
  imageWidth: number;
  imageHeight: number;
  opticalGate?: OpticalGateReport | null;
  detections: DetectionBox[];
  miteCrops: MiteCropEvidence[];
  pathologyProbs: Record<string, number>;
  broodReport: BroodSolidityReport | null;
  queenAnalysis?: QueenAnalysisReport;
  beeCount?: BeeCountReport;
  framesenseDots?: FrameSenseDotPayload | null;
  combPolygon?: Array<[number, number]>;
  droneBroodPct?: number;
  pass1CellCensus?: Record<string, number>;
  overlayImageB64?: string | null;
  queuedForActiveLearning: boolean;
  requiresClinicalDisclosure: boolean;
  clinicalDisclosure?: string | null;
  abstained?: boolean;
  modelInfo?: Record<string, unknown>;
}

export interface HiveFusionSnapshot {
  decisionId: string;
  hiveId: string;
  hiveName: string;
  hiveType: HiveType;
  timestampIso: string;
  status: EventDecisionStatus;
  severity: AlertSeverity;
  fusedProbability: number;
  activeModalities: Array<"vision" | "sound" | "thermal" | "weight">;
  disagreementScore: number;
  corroborated: boolean;
  recommendedAction: string;
  thermalMode: "nominal" | "throttled" | "suspended" | "night_sleep";
  metrics: {
    wcrawGPerDay?: number | null;
    negativeWcrawDays?: number | null;
    waAmplitudeKg?: number | null;
    thermoregulationIndex?: number | null;
    broodTempC?: number | null;
    ferrariTempDropC?: number | null;
    roaringHours?: number | null;
    ileMitesPer100Bees?: number | null;
    confirmedVarroaBursts?: number | null;
    broodSolidityPct?: number | null;
    pollenReturnRatio?: number | null;
    foragerFluxRatio?: number | null;
  };
}

export interface PendingVerificationRecord {
  id: string;
  sampleId: string;
  hiveId: string;
  hiveType: HiveType;
  lightingBucket: LightingBucket;
  verdict: VerificationVerdict;
  washMitesPer300Bees: number | null;
  queenOrEggsSeen: boolean | null;
  notes: string;
  createdAtIso: string;
  synced: boolean;
  /** Numeric mirror (0 = pending, 1 = synced) for W3C-valid IndexedDB index key. */
  syncedNum?: 0 | 1;
}

export const CLINICAL_DISCLOSURE: Record<AppLocale, string> = {
  en: "Screening aid only: BeeVision and Edge Sound do not replace confirmatory physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or refractometer <18.5% honey moisture testing).",
  sw: "Msaada wa uchunguzi wa awali pekee: BeeVision na Edge Sound hazichukui nafasi ya vipimo halisi vya shambani (kipimo cha COLOSS cha nyuki 300 kwa pombe/sabuni kwa Varroa, kipimo cha kijiti kwa AFB/EFB, au refractometer <18.5% kwa unyevu wa asali).",
};

// ---------------------------------------------------------------------------
// PRD-01 Pure-TS Optical Quality & Bee/Comb OOD Gate (parity with optical_gate.py)
// ---------------------------------------------------------------------------

export const OPTICAL_GATE_COACHING: Record<OpticalGateReport["causeCode"], Record<AppLocale, string>> = {
  ok: {
    en: "Optimal focus and indirect lighting — ready for full SAHI Varroa, queen, and brood solidity analysis.",
    sw: "Ukali wa picha na mwanga ni bora — tayari kwa uchambuzi kamili wa Varroa, malkia, na uthabiti wa sega.",
  },
  fair_advisory: {
    en: "Fair optical quality — advisory output enabled; automated alerts require multi-frame confirmation or Edge Sound corroboration.",
    sw: "Ubora wa picha ni wa wastani — ushauri pekee utatolewa; tahadhari rasmi inahitaji uthibitisho wa picha zaidi au sauti ya Edge Sound.",
  },
  blur: {
    en: "Image is blurry — hold camera steady at 15-25 cm perpendicular to the brood comb and tap to focus before shooting.",
    sw: "Picha ina ukungu — shika simu imara umbali wa sm 15-25 sawa na sega kisha gusa skrini kulenga kabla ya kupiga.",
  },
  glare: {
    en: "Too much glare on wet nectar — angle the frame 30 degrees away from direct noon sun and turn off flash.",
    sw: "Mwanga mkali kwenye asali mbichi — geuza fremu nyuzi 30 mbali na jua la moja kwa moja na uzime tochi.",
  },
  low_light: {
    en: "Frame is too dark in deep comb shadow — move into brighter indirect daylight without using harsh flash.",
    sw: "Picha ina giza mno kwenye kivuli cha sega — sogeza fremu kwenye mwanga wa kawaida wa mchana bila kutumia tochi kali.",
  },
  partial_shade: {
    en: "Harsh half-sun / half-shadow across the comb — shade the entire frame evenly with your body or hive lid and re-shoot.",
    sw: "Mwanga na kivuli vikali vinagawanya sega — funika fremu yote kwa kivuli sawa kwa mwili wako au kifuniko cha mzinga kisha piga tena.",
  },
  ood_non_hive: {
    en: "No hive entrance, bees, or brood comb detected — fill the frame with the comb or hive entrance at 15-25 cm.",
    sw: "Hakuna nyuki, mlango wa mzinga, au sega lililoonekana — jaza picha na sega au mlango wa mzinga umbali wa sm 15-25.",
  },
  invalid_frame: {
    en: "Camera frame could not be read — clean lens and capture again.",
    sw: "Picha haikuweza kusomeka — safisha lenzi ya kamera kisha piga tena.",
  },
};

function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (Math.max(0, Math.min(100, p)) / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function downscaleRgbaBilinear(
  rgba: Uint8ClampedArray | Uint8Array,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): Uint8ClampedArray {
  if (srcW === targetW && srcH === targetH) {
    return rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba);
  }
  const out = new Uint8ClampedArray(targetW * targetH * 4);
  const yDenom = Math.max(1, targetH - 1);
  const xDenom = Math.max(1, targetW - 1);
  for (let y = 0; y < targetH; y++) {
    const sy = (y * (srcH - 1)) / yDenom;
    const y0 = Math.floor(sy);
    const y1 = Math.min(y0 + 1, srcH - 1);
    const wy = sy - y0;
    for (let x = 0; x < targetW; x++) {
      const sx = (x * (srcW - 1)) / xDenom;
      const x0 = Math.floor(sx);
      const x1 = Math.min(x0 + 1, srcW - 1);
      const wx = sx - x0;
      const i00 = (y0 * srcW + x0) * 4;
      const i01 = (y0 * srcW + x1) * 4;
      const i10 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;
      const o = (y * targetW + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = rgba[i00 + c] * (1 - wx) + rgba[i01 + c] * wx;
        const bot = rgba[i10 + c] * (1 - wx) + rgba[i11 + c] * wx;
        out[o + c] = Math.round(top * (1 - wy) + bot * wy);
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Pure pixel-level PRD-01 Optical Quality & OOD Gate evaluator matching
 * `ml/beehealth_ai/beehealth/optical_gate.py` (512px short-edge normalization,
 * central-70% ROI Sobel Tenengrad, glare >248, shadow <10, 64x64 tile Michelson
 * contrast & partial-shade spread >=0.56, and heuristic bee/comb OOD fallback).
 */
export function evaluateOpticalGateFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: {
    oodProbOverride?: number | null;
    referenceShortEdge?: number;
    pxPerMm?: number | null;
    maxEdgeDist?: number | null;
  }
): OpticalGateReport {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const rawPxMm =
    typeof options?.pxPerMm === "number" && Number.isFinite(options.pxPerMm) && options.pxPerMm > 0
      ? options.pxPerMm
      : null;

  if (
    !rgba ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 16 ||
    height < 16 ||
    rgba.length < width * height * 4
  ) {
    const dt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return {
      tier: "rejected",
      tenengradScore: 0,
      glarePct: 0,
      shadowPct: 0,
      clippedPct: 0,
      meanLuminance: 0,
      medianMichelsonContrast: 0,
      partialShadeSpread: 0,
      harshPartialShade: false,
      oodBeeCombProb: 0,
      qualityScore: 0,
      latencyMs: Number(dt.toFixed(2)),
      alertEligible: false,
      oodSource: "invalid_frame",
      resolution_mode: "hd",
      degraded_resolution: false,
      varroa_egg_confidence: "normal",
      resolution_advisory: null,
      pipeline_mode: "mode_b",
      target_status: {},
      px_per_mm: rawPxMm,
      egg_cone_eligible: false,
      causeCode: "invalid_frame",
      coaching: OPTICAL_GATE_COACHING.invalid_frame,
    };
  }

  const longEdge = Math.max(width, height);
  let resolution_mode: "standard" | "hd" = "hd";
  let pipeline_mode: "mode_a" | "mode_b" = "mode_b";
  let degraded_resolution = false;
  let varroa_egg_confidence: "normal" | "low" = "normal";
  let resolution_advisory: string | null = null;
  let egg_cone_eligible = false;
  let target_status: Record<string, string>;

  if (longEdge < 1600) {
    resolution_mode = "standard";
    pipeline_mode = "mode_a";
    degraded_resolution = true;
    varroa_egg_confidence = "low";
    target_status = {
      varroa_mite: "INSUFFICIENT_RESOLUTION",
      eggs: "INSUFFICIENT_RESOLUTION",
      abnormal_larva: "INSUFFICIENT_RESOLUTION",
    };
    resolution_advisory =
      "Standard-resolution photo detected (<1,600 px long edge). Cell composition and adult bee counts are available, but send an HD close-up (15-25 cm / ~30 cm) for reliable Varroa mite or egg checks. / Picha ina ubora wa kawaida (<1,600 px) — piga picha ya karibu ya HD (sm 15-25) kwa ukaguzi wa Varroa na mayai.";
  } else if (rawPxMm !== null && rawPxMm < 4.5) {
    degraded_resolution = true;
    varroa_egg_confidence = "low";
    target_status = {
      varroa_mite: "INSUFFICIENT_RESOLUTION",
      eggs: "INSUFFICIENT_RESOLUTION",
      abnormal_larva: "INSUFFICIENT_RESOLUTION",
    };
    resolution_advisory = `Spatial resolution ${rawPxMm.toFixed(1)} px/mm is below the 4.5 px/mm Pass 3 threshold — re-shoot closer at 15-25 cm (~30 cm macro) for reliable Varroa mite, lesion, and egg detection.`;
  } else if (rawPxMm !== null && rawPxMm < 8.0) {
    target_status = {
      varroa_mite: "evaluated",
      eggs: "INSUFFICIENT_RESOLUTION",
      abnormal_larva: "evaluated",
    };
    resolution_advisory = `Spatial scale ${rawPxMm.toFixed(1)} px/mm supports Varroa and brood lesions, but egg checks require >= 8.0 px/mm (15-25 cm macro close-up).`;
  } else if (rawPxMm !== null) {
    const coneOk =
      options?.maxEdgeDist == null || Number(options.maxEdgeDist) <= 0.3;
    egg_cone_eligible = Boolean(coneOk);
    target_status = {
      varroa_mite: "evaluated",
      eggs: coneOk ? "evaluated" : "INSUFFICIENT_RESOLUTION",
      abnormal_larva: "evaluated",
    };
    resolution_advisory = coneOk
      ? null
      : "Uncapped cells outside central 60% parallax cone (radius > 0.30). Center cells at 15-25 cm for egg checks.";
  } else {
    target_status = {
      varroa_mite: "evaluated",
      eggs: "INSUFFICIENT_RESOLUTION",
      abnormal_larva: "evaluated",
    };
  }

  const refShort = options?.referenceShortEdge ?? 512;
  const curShort = Math.min(width, height);
  const scale = curShort === refShort ? 1 : refShort / Math.max(1, curShort);
  const nw = Math.max(64, Math.round(width * scale));
  const nh = Math.max(64, Math.round(height * scale));
  const normRgba = downscaleRgbaBilinear(rgba, width, height, nw, nh);

  const totalPx = nw * nh;
  const gray = new Float32Array(totalPx);
  let glareCnt = 0;
  let shadowCnt = 0;
  let lumSum = 0;
  let warmCnt = 0;
  let foliageSkyCnt = 0;

  for (let i = 0; i < totalPx; i++) {
    const idx = i * 4;
    const r = normRgba[idx];
    const g = normRgba[idx + 1];
    const b = normRgba[idx + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = y;
    lumSum += y;
    if (y > 248.0) glareCnt += 1;
    if (y < 10.0) shadowCnt += 1;
    if (r >= g * 0.95 && g >= b * 0.92 && r > b + 8.0 && y > 22.0 && y < 238.0) {
      warmCnt += 1;
    }
    const isGreen = g > r * 1.12 && g > b * 1.12;
    const isSky = b > r * 1.18 && b > g * 1.05;
    if (isGreen || isSky) {
      foliageSkyCnt += 1;
    }
  }

  const glarePct = (glareCnt / totalPx) * 100.0;
  const shadowPct = (shadowCnt / totalPx) * 100.0;
  const clippedPct = glarePct + shadowPct;
  const meanLuminance = lumSum / totalPx;

  // Central 70% ROI Sobel Tenengrad
  const y1 = Math.max(1, Math.floor(nh * 0.15));
  const y2 = Math.min(nh - 1, Math.ceil(nh * 0.85));
  const x1 = Math.max(1, Math.floor(nw * 0.15));
  const x2 = Math.min(nw - 1, Math.ceil(nw * 0.85));
  let energySum = 0;
  let energyCount = 0;
  for (let y = y1; y < y2; y++) {
    const rowPrev = (y - 1) * nw;
    const rowCur = y * nw;
    const rowNext = (y + 1) * nw;
    for (let x = x1; x < x2; x++) {
      const tl = gray[rowPrev + x - 1];
      const tc = gray[rowPrev + x];
      const tr = gray[rowPrev + x + 1];
      const ml = gray[rowCur + x - 1];
      const mr = gray[rowCur + x + 1];
      const bl = gray[rowNext + x - 1];
      const bc = gray[rowNext + x];
      const br = gray[rowNext + x + 1];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      energySum += gx * gx + gy * gy;
      energyCount += 1;
    }
  }
  const tenengrad = energyCount > 0 ? Math.sqrt(energySum / energyCount) * 0.72 : 0;

  // Non-overlapping 64x64 tile Michelson contrast & partial-shade luminance spread
  const tileSize = 64;
  const rows = Math.floor(nh / tileSize);
  const cols = Math.floor(nw / tileSize);
  let medianMichelson = 0;
  let shadeSpread = 0;
  if (rows > 0 && cols > 0) {
    const tileContrasts: number[] = [];
    const tileMeans: number[] = [];
    const tileBuf = new Array<number>(tileSize * tileSize);
    for (let tr = 0; tr < rows; tr++) {
      for (let tc = 0; tc < cols; tc++) {
        let k = 0;
        let tSum = 0;
        for (let dy = 0; dy < tileSize; dy++) {
          const base = (tr * tileSize + dy) * nw + tc * tileSize;
          for (let dx = 0; dx < tileSize; dx++) {
            const v = gray[base + dx];
            tileBuf[k++] = v;
            tSum += v;
          }
        }
        tileBuf.sort((a, b) => a - b);
        const p95 = percentileSorted(tileBuf, 95);
        const p05 = percentileSorted(tileBuf, 5);
        tileContrasts.push((p95 - p05) / (p95 + p05 + 1e-6));
        tileMeans.push(tSum / (tileSize * tileSize * 255.0));
      }
    }
    tileContrasts.sort((a, b) => a - b);
    tileMeans.sort((a, b) => a - b);
    medianMichelson = percentileSorted(tileContrasts, 50);
    shadeSpread = percentileSorted(tileMeans, 90) - percentileSorted(tileMeans, 10);
  } else {
    const allSorted = Array.from(gray).sort((a, b) => a - b);
    const p95 = percentileSorted(allSorted, 95);
    const p05 = percentileSorted(allSorted, 5);
    medianMichelson = (p95 - p05) / (p95 + p05 + 1e-6);
  }
  const harshPartialShade = shadeSpread >= 0.56;

  let oodProb: number;
  let oodSource: string;
  if (typeof options?.oodProbOverride === "number" && Number.isFinite(options.oodProbOverride)) {
    oodProb = clampNum(options.oodProbOverride, 0, 1);
    oodSource = "custom_override";
  } else {
    const warmFrac = warmCnt / totalPx;
    const foliageOrSkyFrac = foliageSkyCnt / totalPx;
    const textureBonus = clampNum((medianMichelson - 0.1) * 0.55, 0, 0.22);
    oodProb = clampNum(0.35 + 0.72 * warmFrac + textureBonus - 0.65 * foliageOrSkyFrac, 0.05, 0.96);
    oodSource = "heuristic_fallback";
  }

  let tier: OpticalGateTier;
  let causeCode: OpticalGateReport["causeCode"];
  if (oodProb < 0.65) {
    tier = "rejected";
    causeCode = "ood_non_hive";
  } else if (glarePct > 8.5 || (clippedPct > 12.0 && glarePct >= shadowPct)) {
    tier = "rejected";
    causeCode = "glare";
  } else if (shadowPct > 12.0 || meanLuminance < 22.0) {
    tier = "rejected";
    causeCode = "low_light";
  } else if (tenengrad < 38.0) {
    tier = "rejected";
    causeCode = "blur";
  } else if (harshPartialShade && clippedPct > 8.0) {
    tier = "rejected";
    causeCode = "partial_shade";
  } else if (
    tenengrad >= 60.0 &&
    clippedPct <= 8.0 &&
    oodProb >= 0.75 &&
    medianMichelson >= 0.24 &&
    !harshPartialShade
  ) {
    tier = "optimal";
    causeCode = "ok";
  } else {
    tier = "fair";
    causeCode = harshPartialShade ? "partial_shade" : "fair_advisory";
  }

  const sharpS = clampNum((tenengrad - 25.0) / 55.0, 0, 1);
  const clipS = clampNum(1.0 - clippedPct / 16.0, 0, 1);
  const contrastS = clampNum((medianMichelson - 0.08) / 0.35, 0, 1);
  const shadeS = clampNum(1.0 - Math.max(0, shadeSpread - 0.25) / 0.5, 0, 1);
  const oodS = clampNum((oodProb - 0.45) / 0.5, 0, 1);
  const rawQuality = 0.32 * sharpS + 0.22 * clipS + 0.14 * contrastS + 0.1 * shadeS + 0.22 * oodS;
  const qualityScore =
    tier === "rejected"
      ? Math.min(rawQuality, 0.3)
      : tier === "fair"
      ? clampNum(rawQuality, 0.45, 0.72)
      : clampNum(rawQuality, 0.75, 1.0);

  const latencyMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  return {
    tier,
    tenengradScore: Number(tenengrad.toFixed(2)),
    glarePct: Number(glarePct.toFixed(2)),
    shadowPct: Number(shadowPct.toFixed(2)),
    clippedPct: Number(clippedPct.toFixed(2)),
    meanLuminance: Number(meanLuminance.toFixed(2)),
    medianMichelsonContrast: Number(medianMichelson.toFixed(3)),
    partialShadeSpread: Number(shadeSpread.toFixed(3)),
    harshPartialShade,
    oodBeeCombProb: Number(oodProb.toFixed(4)),
    qualityScore: Number(qualityScore.toFixed(3)),
    latencyMs: Number(latencyMs.toFixed(2)),
    alertEligible: tier === "optimal",
    oodSource,
    resolution_mode,
    degraded_resolution,
    varroa_egg_confidence,
    resolution_advisory,
    pipeline_mode,
    target_status,
    px_per_mm: rawPxMm !== null ? Number(rawPxMm.toFixed(2)) : null,
    egg_cone_eligible,
    causeCode,
    coaching: OPTICAL_GATE_COACHING[causeCode],
  };
}

// ---------------------------------------------------------------------------
// Pollinator Spray-Safety Interlock (BV-SCI-PRD-v3.1 Section 2.2(5) & Sec 5)
// ---------------------------------------------------------------------------

export const POLLINATOR_SPRAY_SAFETY_FLOOR = 0.45;

export const FARM_INSECT_15_CLASSES: readonly string[] = [
  "Africanized Honey Bees (Killer Bees)",
  "Aphids",
  "Armyworms",
  "Brown Marmorated Stink Bugs",
  "Cabbage Loopers",
  "Citrus Canker",
  "Colorado Potato Beetles",
  "Corn Borers",
  "Corn Earworms",
  "Fall Armyworms",
  "Fruit Flies",
  "Spider Mites",
  "Thrips",
  "Tomato Hornworms",
  "Western Corn Rootworms",
];

export const BENEFICIAL_POLLINATOR_PATTERNS: readonly RegExp[] = [
  /apis\s*mellifera/i,
  /honey\s*bee/i,
  /africanized.*bee/i,
  /melipon/i,
  /stingless\s*bee/i,
  /bumble\s*bee/i,
];

export function isBeneficialPollinatorLabel(label: string): boolean {
  return BENEFICIAL_POLLINATOR_PATTERNS.some((re) => re.test(label));
}

export const POLLINATOR_SPRAY_LOCK_ADVISORY: Record<AppLocale, string> = {
  en: "Do Not Spray / Pollinators Active — beneficial bees detected at >= 45% calibrated probability. Delay chemical spraying until evening after foraging ceases.",
  sw: "Usinyunyize Dawa / Nyuki Wapo Shambani — nyuki wachavushaji wameonekana (>= 45%). Subiri hadi jioni baada ya nyuki kurudi mzingani kabla ya kunyunyiza dawa.",
};

/**
 * Pure pollinator spray-safety interlock decision helper.
 * Triggers hard `spraySafetyLock = true` whenever calibrated beneficial
 * pollinator probability meets or exceeds `threshold` (default 0.45).
 */
export function evaluatePollinatorSpraySafety(
  classProbs: Record<string, number>,
  threshold: number = POLLINATOR_SPRAY_SAFETY_FLOOR
): PollinatorSafetyResult {
  const entries = Object.entries(classProbs || {})
    .filter(([, p]) => typeof p === "number" && Number.isFinite(p))
    .map(([label, prob]) => ({
      label,
      prob: clampNum(prob, 0, 1),
      isBeneficialPollinator: isBeneficialPollinatorLabel(label),
    }))
    .sort((a, b) => b.prob - a.prob);

  if (entries.length === 0) {
    return {
      pollinatorDetected: false,
      spraySafetyLock: false,
      modelAvailable: false,
      speciesLabel: null,
      calibratedProb: 0,
      topPredictions: [],
      reason: "no_insect_onnx_weights_deployed",
    };
  }

  const bestPollinator = entries.find((e) => e.isBeneficialPollinator) ?? null;
  // Sum probability mass across all mutually-exclusive beneficial pollinator classes (e.g. Apis + Meliponini)
  const pollinatorProb = clampNum(
    entries.reduce((sum, e) => (e.isBeneficialPollinator ? sum + e.prob : sum), 0),
    0,
    1
  );
  const triggered = pollinatorProb >= threshold;

  return {
    pollinatorDetected: triggered,
    spraySafetyLock: triggered,
    modelAvailable: true,
    speciesLabel: bestPollinator ? bestPollinator.label : null,
    calibratedProb: Number(pollinatorProb.toFixed(4)),
    advisory: triggered ? POLLINATOR_SPRAY_LOCK_ADVISORY : undefined,
    topPredictions: entries.slice(0, 5),
    reason: triggered ? "beneficial_pollinator_above_safety_floor" : "below_safety_floor",
  };
}

const DB_NAME = "beeyield_ai_offline_v3";
const DB_VERSION = 2;
const STORE_VERIFICATIONS = "pending_verifications";

function normalizeLightingBucket(bucket: string): LightingBucket {
  if (bucket === "noon") return "noon_glare";
  if (bucket === "dawn" || bucket === "noon_glare" || bucket === "shade" || bucket === "dusk") {
    return bucket;
  }
  return "noon_glare";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable in this runtime."));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORE_VERIFICATIONS)) {
        store = db.createObjectStore(STORE_VERIFICATIONS, { keyPath: "id" });
        store.createIndex("by_synced", "syncedNum", { unique: false });
        store.createIndex("by_hive", "hiveId", { unique: false });
      } else {
        const tx = request.transaction;
        if (!tx) return;
        store = tx.objectStore(STORE_VERIFICATIONS);
        if (store.indexNames.contains("by_synced")) {
          store.deleteIndex("by_synced");
        }
        store.createIndex("by_synced", "syncedNum", { unique: false });
        // Backfill numeric syncedNum on existing v1 records
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const rec = cursor.value as PendingVerificationRecord;
          const syncedNum: 0 | 1 = rec.synced ? 1 : 0;
          if (rec.syncedNum !== syncedNum) {
            cursor.update({ ...rec, syncedNum });
          }
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function saveOfflineVerification(
  record: PendingVerificationRecord
): Promise<void> {
  const db = await openOfflineDb();
  const normalized: PendingVerificationRecord = {
    ...record,
    lightingBucket: normalizeLightingBucket(record.lightingBucket),
    syncedNum: record.synced ? 1 : 0,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
    tx.objectStore(STORE_VERIFICATIONS).put(normalized);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to store verification."));
  });
  db.close();
}

export async function listPendingVerifications(): Promise<PendingVerificationRecord[]> {
  const db = await openOfflineDb();
  const records = await new Promise<PendingVerificationRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readonly");
    const store = tx.objectStore(STORE_VERIFICATIONS);
    if (store.indexNames.contains("by_synced") && typeof IDBKeyRange !== "undefined") {
      const idxReq = store.index("by_synced").getAll(IDBKeyRange.only(0));
      idxReq.onsuccess = () => {
        const indexed = (idxReq.result as PendingVerificationRecord[]) ?? [];
        resolve(indexed.filter((r) => !r.synced));
      };
      idxReq.onerror = () => reject(idxReq.error ?? new Error("Failed to read pending verifications."));
      return;
    }
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result as PendingVerificationRecord[]) ?? [];
      resolve(all.filter((r) => !r.synced));
    };
    req.onerror = () => reject(req.error ?? new Error("Failed to read pending verifications."));
  });
  db.close();
  return records;
}

export async function markVerificationSynced(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
    const store = tx.objectStore(STORE_VERIFICATIONS);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as PendingVerificationRecord | undefined;
      if (existing) {
        store.put({ ...existing, synced: true, syncedNum: 1 });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to mark verification synced."));
  });
  db.close();
}

export async function syncPendingVerifications(
  endpoint?: string,
  authToken?: string
): Promise<{ syncedCount: number; remainingCount: number }> {
  const pending = await listPendingVerifications();
  if (pending.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  let targetEndpoint = endpoint;
  let resolvedHeaders: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const apiMod = await import("@/services/api");
    if (!targetEndpoint) {
      targetEndpoint = `${apiMod.API_V1_URL}/active-learning/verify`;
    }
    if (!authToken) {
      const auth = await apiMod.getAuthHeaders();
      resolvedHeaders = { ...auth, "Content-Type": "application/json" };
    }
  } catch {
    if (!targetEndpoint) {
      targetEndpoint = "/api/v1/active-learning/verify";
    }
  }
  if (authToken) {
    resolvedHeaders.Authorization = `Bearer ${authToken}`;
  }

  let syncedCount = 0;
  for (const item of pending) {
    try {
      const res = await fetch(targetEndpoint, {
        method: "POST",
        headers: resolvedHeaders,
        body: JSON.stringify({
          item_id: item.sampleId,
          sample_id: item.sampleId,
          hive_id: (item.hiveId || "").trim() || "unknown_hive",
          hive_type: item.hiveType,
          lighting_bucket: normalizeLightingBucket(item.lightingBucket),
          verdict: item.verdict,
          verified_label: item.verdict,
          is_true_positive: item.verdict === "confirmed",
          alcohol_wash_mites_per_100: item.washMitesPer300Bees != null ? Number(((item.washMitesPer300Bees / 300) * 100).toFixed(2)) : null,
          wash_mites_per_300_bees: item.washMitesPer300Bees,
          queen_or_eggs_seen: item.queenOrEggsSeen,
          farmer_notes: (item.notes ?? "").slice(0, 500),
          notes: (item.notes ?? "").slice(0, 500),
          captured_at: item.createdAtIso,
        }),
      });
      if (res.ok) {
        await markVerificationSynced(item.id);
        syncedCount += 1;
      }
    } catch {
      break;
    }
  }

  return {
    syncedCount,
    remainingCount: Math.max(0, pending.length - syncedCount),
  };
}
