import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deferInputTask, yieldToMain, yieldToNextPaint } from "@/lib/yieldToMain";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Eye,
  HelpCircle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import {
  FRAMESENSE_OVERLAY_PALETTE,
  type FrameSenseAnalysis,
  isInActiveLearningBand,
  runOnDeviceFrameSense,
} from "../../../lib/framesense-engine";
import { FrameSensePanel } from "./FrameSensePanel";
import { useLanguage } from "@/contexts/LanguageContext";
import { useViewMode } from "@/contexts/ViewModeContext";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import {
  type ActionPlaybook,
  buildWatchdogAlertPlaybook,
} from "@/lib/beekeeper-playbook";
import { FrameSenseDotOverlay } from "./FrameSenseDotOverlay";
import {
  type AppLocale,
  CLINICAL_DISCLOSURE,
  type CombTriageApiResponse,
  type DetectionBox,
  type FrameSenseDot,
  type FrameSenseDotCategory,
  type FrameSenseDotLayer,
  type FrameSenseDotPayload,
  type HiveType,
  type LightingBucket,
  type MiteCropEvidence,
  OPTICAL_GATE_COACHING,
  type OpticalGateReport,
  type PollinatorSafetyResult,
  type VerificationVerdict,
  listPendingVerifications,
  saveOfflineVerification,
  syncPendingVerifications,
} from "../../../lib/beevision-offline-db";

export interface PhotoTriageViewProps {
  hiveId?: string;
  hiveName?: string;
  hiveType?: HiveType;
  locale?: AppLocale;
  onLocaleChange?: (locale: AppLocale) => void;
  apiBaseUrl?: string;
  authToken?: string;
  /** Backwards-compatible modal/embedded props for LovableIndex */
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string) => void;
  /** Optional hook to run on-device 15-class beevision-insect-runtime.ts */
  runPollinatorRuntime?: (img: HTMLImageElement) => Promise<PollinatorSafetyResult>;
  /** Optional hook to run on-device MobileNetV3-Small Bee/Comb OOD ONNX/WASM gate */
  runOodGate?: (canvas: HTMLCanvasElement) => Promise<number>;
  onTriageComplete?: (result: CombTriageApiResponse) => void;
}

const I18N = {
  en: {
    title: "Hive Photo Check",
    titlePro: "Image Analysis (v3.0)",
    subtitle: "Check brood health, queen cells, and Varroa mites from a frame photo",
    subtitlePro: "PRD-01 Optical Gate, SAHI Mite Cropper & Brood Solidity Framing",
    captureCta: "Capture or Upload Comb / Crop Photo",
    uploadDeviceCta: "Upload from Device",
    takePhotoCta: "Take Photo",
    uploadNewCta: "Upload Photo",
    reshootCta: "Take Photo",
    analyzeCta: "Analyze Comb & Brood Photo",
    analyzeCtaPro: "Run SAHI Comb & Brood Analysis",
    analyzing: "Checking comb photo...",
    analyzingPro: "Running SAHI tiled inference...",
    opticalGate: "Photo Clarity Check",
    opticalGatePro: "Optical Quality & OOD Gate",
    sharpness: "Tenengrad Sharpness",
    glareShadow: "Glare / Shadow Clip",
    oodProb: "Bee/Comb OOD",
    tierOptimal: "Clear — Ready for Check",
    tierOptimalPro: "Optimal — Alert Eligible",
    tierFair: "Fair — Advisory Only",
    tierRejected: "Unclear — Re-Shoot Required",
    tierRejectedPro: "Rejected — Re-Shoot Required",
    sprayLockTitle: "POLLINATORS ACTIVE — DO NOT SPRAY",
    sprayLockBody:
      "Beneficial honeybees or stingless bees detected above the 0.45 safety interlock floor. Delay pesticide application until foraging ceases at dusk.",
    overlayToggle: "Show Boxes",
    overlayTogglePro: "SAHI Boxes",
    miteGalleryTitle: "Close-Up Bee Inspection",
    miteGalleryTitlePro: "128×128 px Native Mite Crop Verification",
    miteGallerySubtitle:
      "Inspect close-up bee photos to separate real Varroa mites from dark propolis specks.",
    broodTitle: "Brood Pattern Check",
    broodTitlePro: "Capped-Brood Solidity Biometrics",
    broodNoRequeen:
      "Safety Guardrail: Do NOT requeen from a single comb photo. East African honeybees naturally uncap stressed brood at high rates — confirm with a brood-box check and hive sound scan first.",
    broodNoRequeenPro:
      "Scientific Guardrail: Do NOT requeen from a single comb photo. East African A. m. scutellata hygienically uncaps stressed brood at high rates — confirm with Edge Sound v5.0 & ApiSense TI.",
    verifyTitle: "1-Tap Farmer Ground-Truth Verification (Offline Ready)",
    verifyConfirmed: "Confirmed",
    verifyFalseAlarm: "False Alarm",
    verifyUnsure: "Unsure",
    washInputLabel: "Optional: 300-bee alcohol/soap wash mite count",
    washInputLabelPro: "Optional: COLOSS 300-bee alcohol/soap wash count",
    queenSeenLabel: "Queen or fresh single eggs seen during inspection",
    offlineSaved: "Saved on this device — will sync automatically when signal returns.",
    offlineSavedPro: "Saved to offline IndexedDB — will auto-sync when 3G returns.",
    syncedNow: "Ground-truth verification synced for Kenyan hive fine-tuning.",
    pendingSync: "pending offline sync",
    syncBtn: "Sync Now",
    offlineBadge: "Offline Mode",
    onlineBadge: "Online",
  },
  sw: {
    title: "Ukaguzi wa Picha ya Mzinga",
    titlePro: "Uchambuzi wa Picha — Image Analysis (v3.0)",
    subtitle: "Kagua afya ya mabuu, seli za malkia na Varroa kupitia picha ya fremu",
    subtitlePro: "Kipimo cha Ubora wa Picha, Ukuzaji wa Varroa na Hali ya Mayai",
    captureCta: "Piga au Pakia Picha ya Sega / Shamba",
    uploadDeviceCta: "Pakia Kutoka Kifaa",
    takePhotoCta: "Piga Picha",
    uploadNewCta: "Pakia Picha",
    reshootCta: "Piga Tena",
    analyzeCta: "Chambua Picha ya Sega na Mabuu",
    analyzeCtaPro: "Fanya Uchambuzi wa SAHI wa Sega",
    analyzing: "Inachambua picha ya sega...",
    analyzingPro: "Inachambua picha kwa vipande vya SAHI...",
    opticalGate: "Ukaguzi wa Uwazi wa Picha",
    opticalGatePro: "Kipimo cha Ubora wa Picha na OOD",
    sharpness: "Ukali wa Picha (Tenengrad)",
    glareShadow: "Mwanga Mkali / Kivuli",
    oodProb: "Uhakika wa Nyuki/Sega",
    tierOptimal: "Wazi — Tayari kwa Ukaguzi",
    tierOptimalPro: "Bora — Inafaa kwa Tahadhari",
    tierFair: "Wastani — Ushauri Pekee",
    tierRejected: "Haiko Wazi — Piga Tena",
    tierRejectedPro: "Imekataliwa — Piga Tena",
    sprayLockTitle: "NYUKI WAPO SHAMBANI — USINYUNYIZE DAWA",
    sprayLockBody:
      "Nyuki wa asali au nyuki wasiouma wameonekana (juu ya kiwango cha usalama 0.45). Ahirisha kunyunyiza dawa hadi jioni nyuki watakaporudi mzingani.",
    overlayToggle: "Onyesha Alama",
    overlayTogglePro: "Mistari ya SAHI",
    miteGalleryTitle: "Ukaguzi wa Karibu wa Nyuki",
    miteGalleryTitlePro: "Picha Zilizokuzwa (128×128 px) za Kuthibitisha Varroa",
    miteGallerySubtitle:
      "Kagua nyuki waliokuzwa ili kutofautisha kupe halisi wa Varroa na madoa ya gundi ya propolis.",
    broodTitle: "Hali ya Mpangilio wa Mabuu",
    broodTitlePro: "Uthabiti wa Sega la Mayai Yaliyofunikwa",
    broodNoRequeen:
      "Tahadhari ya Usalama: USIBADILISHE malkia kwa picha moja ya sega pekee. Nyuki wa Afrika Mashariki hufunua seli zilizoathirika kwa haraka — thibitisha kwa kukagua fremu 2–3 na sauti ya mzinga kwanza.",
    broodNoRequeenPro:
      "Tahadhari ya Kisayansi: USIBADILISHE malkia kwa picha moja ya sega pekee. Nyuki wa Afrika Mashariki (A. m. scutellata) hufunua seli zilizoathirika kwa haraka — thibitisha na sauti ya Edge Sound na joto la ApiSense.",
    verifyTitle: "Uthibitisho wa Mfugaji wa Kubonyeza Mara Moja (Hufanya Kazi Bila Mtandao)",
    verifyConfirmed: "Imethibitishwa",
    verifyFalseAlarm: "Tahadhari ya Uongo",
    verifyUnsure: "Sina Uhakika",
    washInputLabel: "Hiari: Idadi ya Varroa kwenye kipimo cha nyuki 300",
    washInputLabelPro: "Hiari: Idadi ya Varroa kwa kipimo cha COLOSS (nyuki 300)",
    queenSeenLabel: "Malkia au mayai mapya yameonekana ukaguapo",
    offlineSaved: "Imehifadhiwa kwenye kifaa hiki — itatumwa kiotomatiki mtandao ukirudi.",
    offlineSavedPro: "Imehifadhiwa kwenye kifaa (IndexedDB) — itatumwa kiotomatiki mtandao ukirudi.",
    syncedNow: "Uthibitisho umetumwa kuboresha AI ya mizinga ya Kenya.",
    pendingSync: "zinasubiri kutumwa",
    syncBtn: "Tuma Sasa",
    offlineBadge: "Bila Mtandao",
    onlineBadge: "Mtandaoni",
  },
} as const;

function inferLightingBucket(): LightingBucket {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 9) return "dawn";
  if (hour >= 11 && hour < 15) return "noon_glare";
  if (hour >= 16 && hour < 19) return "dusk";
  return "shade";
}

function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (Math.max(0, Math.min(100, p)) / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function histogramPercentile(hist: Uint32Array, total: number, p: number): number {
  if (total <= 0) return 0;
  const target = (Math.max(0, Math.min(100, p)) / 100) * (total - 1);
  let cumulative = 0;
  for (let bin = 0; bin < 256; bin += 1) {
    cumulative += hist[bin];
    if (cumulative > target) {
      return bin;
    }
  }
  return 255;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

async function evaluateClientOpticalGate(
  img: HTMLImageElement,
  runOodGate?: (canvas: HTMLCanvasElement) => Promise<number>
): Promise<OpticalGateReport> {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const longEdge = Math.max(natW, natH);
  const degradedResolution = longEdge < 1600;
  const resolutionMode: "standard" | "hd" = degradedResolution ? "standard" : "hd";
  const pipelineMode: "mode_a" | "mode_b" = degradedResolution ? "mode_a" : "mode_b";
  const varroaEggConfidence: "normal" | "low" = degradedResolution ? "low" : "normal";
  const targetStatus: Record<string, string> = degradedResolution
    ? {
        varroa_mite: "INSUFFICIENT_RESOLUTION",
        eggs: "INSUFFICIENT_RESOLUTION",
        abnormal_larva: "INSUFFICIENT_RESOLUTION",
      }
    : {
        varroa_mite: "evaluated",
        eggs: "INSUFFICIENT_RESOLUTION",
        abnormal_larva: "evaluated",
      };
  const resolutionAdvisory: string | null = degradedResolution
    ? "Standard-resolution photo detected (<1,600 px long edge). Cell composition and adult bee counts are available, but send an HD close-up (15-25 cm / ~30 cm) for reliable Varroa mite or egg checks."
    : null;

  const shortEdge = Math.min(natW, natH);
  const scale = shortEdge > 0 ? 512 / shortEdge : 1;
  const w = Math.max(64, Math.round(natW * scale));
  const h = Math.max(64, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("2D canvas context unavailable.");
  }
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);
  const totalPixels = w * h;
  const gray = new Float32Array(totalPixels);

  let glareCount = 0;
  let shadowCount = 0;
  let lumSum = 0;
  let warmCombOrBeePixels = 0;
  let foliageOrSkyPixels = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = y;
    lumSum += y;
    if (y > 248) glareCount += 1;
    if (y < 10) shadowCount += 1;
    if (r >= g * 0.95 && g >= b * 0.92 && r > b + 8 && y > 22 && y < 238) {
      warmCombOrBeePixels += 1;
    }
    const isGreen = g > r * 1.12 && g > b * 1.12;
    const isSky = b > r * 1.18 && b > g * 1.05;
    if (isGreen || isSky) {
      foliageOrSkyPixels += 1;
    }
  }

  const xStart = Math.max(1, Math.floor(w * 0.15));
  const xEnd = Math.min(w - 1, Math.ceil(w * 0.85));
  const yStart = Math.max(1, Math.floor(h * 0.15));
  const yEnd = Math.min(h - 1, Math.ceil(h * 0.85));

  let gradEnergySum = 0;
  let roiCount = 0;
  for (let y = yStart; y < yEnd; y += 1) {
    const rowUp = (y - 1) * w;
    const rowMid = y * w;
    const rowDn = (y + 1) * w;
    for (let x = xStart; x < xEnd; x += 1) {
      const gx =
        -gray[rowUp + x - 1] +
        gray[rowUp + x + 1] -
        2 * gray[rowMid + x - 1] +
        2 * gray[rowMid + x + 1] -
        gray[rowDn + x - 1] +
        gray[rowDn + x + 1];
      const gy =
        -gray[rowUp + x - 1] -
        2 * gray[rowUp + x] -
        gray[rowUp + x + 1] +
        gray[rowDn + x - 1] +
        2 * gray[rowDn + x] +
        gray[rowDn + x + 1];
      gradEnergySum += gx * gx + gy * gy;
      roiCount += 1;
    }
  }

  const tenengradScore = roiCount > 0 ? Math.sqrt(gradEnergySum / roiCount) * 0.72 : 0;
  const glarePct = (100 * glareCount) / Math.max(totalPixels, 1);
  const shadowPct = (100 * shadowCount) / Math.max(totalPixels, 1);
  const clippedPct = glarePct + shadowPct;
  const meanLuminance = lumSum / Math.max(totalPixels, 1);

  // Yield between full-frame Sobel pass and tile contrast pass on large frames
  if (totalPixels > 120_000) {
    await yieldToMain();
  }

  // Non-overlapping 64x64 tile Michelson contrast & partial-shade luminance spread
  // Uses an O(256) luminance histogram per tile instead of O(n log n) boxed float sorting.
  const tileSize = 64;
  const tilePixelCount = tileSize * tileSize;
  const tileHist = new Uint32Array(256);
  const rows = Math.floor(h / tileSize);
  const cols = Math.floor(w / tileSize);
  let medianMichelson = 0;
  let shadeSpread = 0;
  if (rows > 0 && cols > 0) {
    const tileContrasts: number[] = [];
    const tileMeans: number[] = [];
    for (let tr = 0; tr < rows; tr += 1) {
      for (let tc = 0; tc < cols; tc += 1) {
        tileHist.fill(0);
        let tSum = 0;
        for (let dy = 0; dy < tileSize; dy += 1) {
          const base = (tr * tileSize + dy) * w + tc * tileSize;
          for (let dx = 0; dx < tileSize; dx += 1) {
            const v = gray[base + dx];
            tileHist[Math.min(255, Math.max(0, Math.round(v)))] += 1;
            tSum += v;
          }
        }
        const p95 = histogramPercentile(tileHist, tilePixelCount, 95);
        const p05 = histogramPercentile(tileHist, tilePixelCount, 5);
        tileContrasts.push((p95 - p05) / (p95 + p05 + 1e-6));
        tileMeans.push(tSum / (tilePixelCount * 255.0));
      }
    }
    tileContrasts.sort((a, b) => a - b);
    tileMeans.sort((a, b) => a - b);
    medianMichelson = percentileSorted(tileContrasts, 50);
    shadeSpread = percentileSorted(tileMeans, 90) - percentileSorted(tileMeans, 10);
  } else {
    tileHist.fill(0);
    for (let i = 0; i < totalPixels; i += 1) {
      tileHist[Math.min(255, Math.max(0, Math.round(gray[i])))] += 1;
    }
    const p95 = histogramPercentile(tileHist, totalPixels, 95);
    const p05 = histogramPercentile(tileHist, totalPixels, 5);
    medianMichelson = (p95 - p05) / (p95 + p05 + 1e-6);
  }
  const harshPartialShade = shadeSpread >= 0.56;

  let oodBeeCombProb: number;
  let oodSource: string;
  if (runOodGate) {
    oodBeeCombProb = clampNum(await runOodGate(canvas), 0, 1);
    oodSource = "custom_callable";
  } else {
    const warmFrac = warmCombOrBeePixels / Math.max(totalPixels, 1);
    const foliageOrSkyFrac = foliageOrSkyPixels / Math.max(totalPixels, 1);
    const textureBonus = clampNum((medianMichelson - 0.1) * 0.55, 0, 0.22);
    oodBeeCombProb = clampNum(
      0.35 + 0.72 * warmFrac + textureBonus - 0.65 * foliageOrSkyFrac,
      0.05,
      0.96
    );
    oodSource = "heuristic_fallback";
  }

  let tier: OpticalGateReport["tier"];
  let causeCode: OpticalGateReport["causeCode"];
  if (oodBeeCombProb < 0.65) {
    tier = "rejected";
    causeCode = "ood_non_hive";
  } else if (glarePct > 8.5 || (clippedPct > 12 && glarePct >= shadowPct)) {
    tier = "rejected";
    causeCode = "glare";
  } else if (shadowPct > 12 || meanLuminance < 22) {
    tier = "rejected";
    causeCode = "low_light";
  } else if (tenengradScore < 38) {
    tier = "rejected";
    causeCode = "blur";
  } else if (harshPartialShade && clippedPct > 8) {
    tier = "rejected";
    causeCode = "partial_shade";
  } else if (
    tenengradScore >= 60 &&
    clippedPct <= 8 &&
    oodBeeCombProb >= 0.75 &&
    medianMichelson >= 0.24 &&
    !harshPartialShade
  ) {
    tier = "optimal";
    causeCode = "ok";
  } else {
    tier = "fair";
    causeCode = harshPartialShade ? "partial_shade" : "fair_advisory";
  }

  const sharpS = clampNum((tenengradScore - 25) / 55, 0, 1);
  const clipS = clampNum(1 - clippedPct / 16, 0, 1);
  const contrastS = clampNum((medianMichelson - 0.08) / 0.35, 0, 1);
  const shadeS = clampNum(1 - Math.max(0, shadeSpread - 0.25) / 0.5, 0, 1);
  const oodS = clampNum((oodBeeCombProb - 0.45) / 0.5, 0, 1);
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
    tenengradScore: Number(tenengradScore.toFixed(2)),
    glarePct: Number(glarePct.toFixed(2)),
    shadowPct: Number(shadowPct.toFixed(2)),
    clippedPct: Number(clippedPct.toFixed(2)),
    meanLuminance: Number(meanLuminance.toFixed(2)),
    medianMichelsonContrast: Number(medianMichelson.toFixed(3)),
    partialShadeSpread: Number(shadeSpread.toFixed(3)),
    harshPartialShade,
    oodBeeCombProb: Number(oodBeeCombProb.toFixed(4)),
    qualityScore: Number(qualityScore.toFixed(3)),
    latencyMs: Number(latencyMs.toFixed(2)),
    alertEligible: tier === "optimal",
    oodSource,
    resolution_mode: resolutionMode,
    degraded_resolution: degradedResolution,
    varroa_egg_confidence: varroaEggConfidence,
    resolution_advisory: resolutionAdvisory,
    pipeline_mode: pipelineMode,
    target_status: targetStatus,
    px_per_mm: null,
    egg_cone_eligible: false,
    causeCode,
    coaching: OPTICAL_GATE_COACHING[causeCode],
  };
}

function buildClientFallbackDots(
  detections: DetectionBox[],
  imgW: number,
  imgH: number
): FrameSenseDotPayload {
  const safeW = Math.max(imgW, 1);
  const safeH = Math.max(imgH, 1);
  const workerLens = detections
    .filter((d) => d.className === "bee_body")
    .map((d) => Math.max(d.x2 - d.x1, d.y2 - d.y1))
    .filter((len) => len >= 16)
    .sort((a, b) => a - b);

  const pxPerMm =
    workerLens.length >= 3
      ? Number((workerLens[Math.floor(workerLens.length / 2)] / 11.5).toFixed(2))
      : null;

  const minPxPerMm: Record<string, number> = {
    worker_bee: 1.8,
    drone_bee: 1.8,
    queen_bee: 1.8,
    queen_cell: 2.0,
    hive_pest: 3.5,
    varroa_mite: 4.5,
  };
  const confThresholds: Record<string, number> = {
    worker_bee: 0.45,
    drone_bee: 0.5,
    queen_bee: 0.78,
    queen_cell: 0.55,
    hive_pest: 0.5,
    varroa_mite: 0.75,
  };
  const labels: Record<string, [string, string, FrameSenseDotLayer]> = {
    worker_bee: ["Worker Bee", "Nyuki Mfanyakazi", "organisms"],
    drone_bee: ["Drone Bee", "Nyuki Dume", "organisms"],
    queen_bee: ["Queen Bee", "Malkia", "organisms"],
    queen_cell: ["Queen Cell", "Seli ya Malkia", "brood_health"],
    hive_pest: ["Hive Pest (SHB/Ant/Wasp)", "Mdudu Mharibifu (SHB/Siafu/Nyigu)", "threats"],
    varroa_mite: ["Varroa Mite (Verify Crop)", "Kupe wa Varroa (Kagua Picha)", "threats"],
  };
  const detMap: Record<string, FrameSenseDotCategory> = {
    bee_body: "worker_bee",
    drone_bee: "drone_bee",
    queen_bee: "queen_bee",
    queen_cell: "queen_cell",
    small_hive_beetle: "hive_pest",
    ant: "hive_pest",
    wasp_predator: "hive_pest",
    varroa: "varroa_mite",
  };

  const suppressed = new Set<string>();
  const rawDots: Array<FrameSenseDot & { xPx: number; yPx: number }> = [];
  let seq = 0;

  for (const det of detections) {
    const cat = detMap[det.className];
    if (!cat) continue;
    if (det.score < (confThresholds[cat] ?? 0.5)) continue;
    if (pxPerMm !== null && pxPerMm < (minPxPerMm[cat] ?? 1.8)) {
      suppressed.add(cat);
      continue;
    }
    seq += 1;
    const cx = 0.5 * (det.x1 + det.x2);
    const cy = 0.5 * (det.y1 + det.y2);
    const [labelEn, labelSw, layer] = labels[cat];
    rawDots.push({
      id: `dot-${cat}-${seq}`,
      layer,
      category: cat,
      xPx: cx,
      yPx: cy,
      xNorm: Math.min(1, Math.max(0, cx / safeW)),
      yNorm: Math.min(1, Math.max(0, cy / safeH)),
      calibratedProb: det.score,
      labelEn,
      labelSw,
      requiresPhysicalConfirmation: cat === "varroa_mite",
      sourceBox: { x1: det.x1, y1: det.y1, x2: det.x2, y2: det.y2 },
      subLabel: cat === "hive_pest" ? det.className : null,
    });
  }

  const minDedupPx = pxPerMm !== null ? Math.max(6, 0.35 * 4.9 * pxPerMm) : 10;
  rawDots.sort((a, b) => b.calibratedProb - a.calibratedProb);
  const kept: Array<FrameSenseDot & { xPx: number; yPx: number }> = [];
  for (const cand of rawDots) {
    const tooClose = kept.some(
      (prev) =>
        prev.category === cand.category &&
        Math.hypot(prev.xPx - cand.xPx, prev.yPx - cand.yPx) < minDedupPx
    );
    if (!tooClose) kept.push(cand);
  }

  const dots: FrameSenseDot[] = kept.map(({ xPx: _x, yPx: _y, ...rest }) => rest);
  const countsByCategory: Record<string, number> = {};
  for (const d of dots) {
    countsByCategory[d.category] = (countsByCategory[d.category] ?? 0) + 1;
  }

  const canDetectEggs = pxPerMm !== null && pxPerMm >= 8.0;
  const visibleBees =
    (countsByCategory.worker_bee ?? 0) +
    (countsByCategory.drone_bee ?? 0) +
    (countsByCategory.queen_bee ?? 0);

  return {
    imageWidth: safeW,
    imageHeight: safeH,
    scale: {
      pxPerMm,
      method: pxPerMm !== null ? "scutellata_bee_length" : "uncalibrated",
      canDetectBees: pxPerMm === null || pxPerMm >= 1.8,
      canDetectMitesAndLesions: pxPerMm !== null && pxPerMm >= 4.5,
      canDetectEggs,
      eggParallaxZoneRadiusNorm: 0.3,
      guidance: canDetectEggs
        ? { en: null, sw: null }
        : {
            en: "Egg dots disabled at full-frame distance (cell-wall parallax hides eggs). Take a macro close-up at 8-14 cm straight above uncapped cells to detect eggs.",
            sw: "Alama za mayai zimezimwa kwa picha ya fremu nzima. Piga picha ya karibu (sm 8-14) moja kwa moja juu ya seli wazi ili kuona mayai mapya.",
          },
    },
    countsByCategory,
    colonyHealthIndicators: {
      visibleBees,
      queenSpotted: (countsByCategory.queen_bee ?? 0) > 0,
      eggsConfirmed: canDetectEggs ? false : "move_closer_macro_required",
      healthyBroodCells: 0,
      suspectedDiseaseCells: 0,
      verifiedMiteDots: countsByCategory.varroa_mite ?? 0,
      broodCellHealthRatio: null,
    },
    suppressedCategories: Array.from(suppressed).sort(),
    dots,
  };
}

function cropNative128(
  img: HTMLImageElement,
  box: { x1: number; y1: number; x2: number; y2: number }
): string {
  const cx = 0.5 * (box.x1 + box.x2);
  const cy = 0.5 * (box.y1 + box.y2);
  const side = Math.max(box.x2 - box.x1, box.y2 - box.y1) * 1.24;
  const half = Math.max(side * 0.5, 24);

  const sx = Math.max(0, Math.floor(cx - half));
  const sy = Math.max(0, Math.floor(cy - half));
  const sw = Math.min(img.naturalWidth - sx, Math.ceil(half * 2));
  const sh = Math.min(img.naturalHeight - sy, Math.ceil(half * 2));

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx || sw <= 0 || sh <= 0) return "";
  ctx.fillStyle = "#727272";
  ctx.fillRect(0, 0, 128, 128);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 128, 128);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export const PhotoTriageView: React.FC<PhotoTriageViewProps> = ({
  hiveId = "default-hive",
  hiveName = "Active Hive",
  hiveType = "ktbh",
  locale: controlledLocale,
  onLocaleChange,
  apiBaseUrl = (import.meta as any).env?.VITE_ML_API_URL || "",
  authToken,
  isOpen = true,
  onClose,
  embedded = true,
  runPollinatorRuntime,
  runOodGate,
  onTriageComplete,
}) => {
  const { language: dashboardLanguage } = useLanguage();
  const { isProView } = useViewMode();
  const [internalLocale, setInternalLocale] = useState<AppLocale>(
    (dashboardLanguage || "").toLowerCase().startsWith("sw") ? "sw" : "en"
  );
  useEffect(() => {
    if (!controlledLocale) {
      setInternalLocale(
        (dashboardLanguage || "").toLowerCase().startsWith("sw") ? "sw" : "en"
      );
    }
  }, [controlledLocale, dashboardLanguage]);
  const locale = controlledLocale ?? internalLocale;
  const t = I18N[locale];
  const [showTechMetrics, setShowTechMetrics] = useState<boolean>(isProView);

  useEffect(() => {
    setShowTechMetrics(isProView);
  }, [isProView]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const selectionSeqRef = useRef<number>(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [opticalReport, setOpticalReport] = useState<OpticalGateReport | null>(null);
  const [spraySafety, setSpraySafety] = useState<PollinatorSafetyResult | null>(null);
  const [triageResult, setTriageResult] = useState<CombTriageApiResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSahiBoxes, setShowSahiBoxes] = useState(true);
  const [selectedCrop, setSelectedCrop] = useState<MiteCropEvidence | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [washCountInput, setWashCountInput] = useState<string>("");
  const [queenSeen, setQueenSeen] = useState<boolean | null>(null);
  const [verificationStatus, setVerificationStatus] = useState<string | null>(null);
  const [frameSenseResult, setFrameSenseResult] = useState<FrameSenseAnalysis | null>(null);
  const [isEnhancingFrameSense, setIsEnhancingFrameSense] = useState<boolean>(false);

  const refreshPendingQueue = useCallback(async () => {
    try {
      const pending = await listPendingVerifications();
      setPendingCount(pending.length);
    } catch {
      // Ignore if IndexedDB is blocked
    }
  }, []);

  const handleManualSync = useCallback(async () => {
    try {
      const { syncedCount, remainingCount } = await syncPendingVerifications(
        `${apiBaseUrl.replace(/\/+$/, "")}/api/v1/active-learning/verify`,
        authToken
      );
      setPendingCount(remainingCount);
      if (syncedCount > 0) {
        setVerificationStatus(t.syncedNow);
      }
    } catch {
      // Retain queue safely
    }
  }, [apiBaseUrl, authToken, t.syncedNow]);

  useEffect(() => {
    void refreshPendingQueue();
    const onOnline = () => {
      setIsOnline(true);
      void handleManualSync();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleManualSync, refreshPendingQueue]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setLocale = (next: AppLocale) => {
    setInternalLocale(next);
    onLocaleChange?.(next);
  };

  const processSelectedFile = async (file: File) => {
    const seq = ++selectionSeqRef.current;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    startTransition(() => {
      setSelectedFile(file);
      setPreviewUrl(objectUrl);
      setTriageResult(null);
      setSelectedCrop(null);
      setVerificationStatus(null);
      setErrorMsg(null);
      setOpticalReport(null);
      setFrameSenseResult(null);
    });

    const img = new Image();
    img.src = objectUrl;
    if (typeof img.decode === "function") {
      try {
        await img.decode();
      } catch {
        await new Promise<void>((resolve, reject) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Could not decode image."));
        });
      }
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not decode image."));
      });
    }
    if (seq !== selectionSeqRef.current) return;
    loadedImageRef.current = img;

    // Yield to paint the preview before running heavy client-side canvas gates
    await yieldToNextPaint();
    if (seq !== selectionSeqRef.current) return;

    const gate = await evaluateClientOpticalGate(img, runOodGate);
    if (seq !== selectionSeqRef.current) return;
    startTransition(() => {
      setOpticalReport(gate);
    });

    await yieldToMain();
    if (seq !== selectionSeqRef.current) return;

    // Run instant on-device 4-layer FrameSense (Comb, Colored Cell Dots, Queen Cells, Bee Census)
    try {
      const localFs = runOnDeviceFrameSense(img);
      if (seq !== selectionSeqRef.current) return;
      startTransition(() => {
        setFrameSenseResult(localFs);
      });
    } catch {
      if (seq !== selectionSeqRef.current) return;
      startTransition(() => {
        setFrameSenseResult(null);
      });
    }

    if (runPollinatorRuntime) {
      await yieldToMain();
      if (seq !== selectionSeqRef.current) return;
      try {
        const safety = await runPollinatorRuntime(img);
        if (seq !== selectionSeqRef.current) return;
        startTransition(() => {
          setSpraySafety(safety);
        });
      } catch {
        if (seq !== selectionSeqRef.current) return;
        startTransition(() => {
          setSpraySafety(null);
        });
      }
    } else {
      startTransition(() => {
        setSpraySafety(null);
      });
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    deferInputTask(() => processSelectedFile(file));
  };

  const handleDropPhoto = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    await processSelectedFile(file);
  };

  const handleEnhanceFrameSenseWithAi = async () => {
    if (!selectedFile || !loadedImageRef.current) return;
    setIsEnhancingFrameSense(true);
    try {
      const form = new FormData();
      form.append("image", selectedFile);
      form.append("hive_id", hiveId);
      const base = apiBaseUrl ? apiBaseUrl.replace(/\/+$/, "") : "";
      const resp = await fetch(`${base}/api/v1/image/framesense`, {
        method: "POST",
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        body: form,
      });
      if (resp.ok) {
        const aiData = await resp.json();
        const fused = runOnDeviceFrameSense(loadedImageRef.current, aiData);
        setFrameSenseResult(fused);
      }
    } catch {
      // Keep instant on-device FrameSense result gracefully
    } finally {
      setIsEnhancingFrameSense(false);
    }
  };

  const handleRunServerSahiTriage = async () => {
    if (!selectedFile || !opticalReport || opticalReport.tier === "rejected") return;
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const form = new FormData();
      form.append("image", selectedFile);
      form.append("hive_id", hiveId);
      form.append("hive_type", hiveType);
      form.append("lighting_bucket", inferLightingBucket());
      form.append("optical_tier", opticalReport.tier);
      form.append("tenengrad_score", opticalReport.tenengradScore.toFixed(2));
      form.append("ood_prob", opticalReport.oodBeeCombProb.toFixed(3));
      if (opticalReport.pipeline_mode) {
        form.append("mode", opticalReport.pipeline_mode);
      }

      const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/ai/triage/comb-photo`, {
        method: "POST",
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        body: form,
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        const rejectedOg = errPayload?.detail?.opticalGate as OpticalGateReport | undefined;
        if (res.status === 422 && rejectedOg) {
          setOpticalReport((prev) => (prev ? { ...prev, ...rejectedOg, tier: "rejected" } : rejectedOg));
          const coachMsg =
            rejectedOg.coaching?.[locale] ||
            errPayload?.detail?.message ||
            "Optical quality gate rejected frame.";
          throw new Error(coachMsg);
        }
        throw new Error(`Triage API returned HTTP ${res.status}`);
      }
      const raw = (await res.json()) as any;
      const detections: DetectionBox[] = Array.isArray(raw.detections)
        ? raw.detections
        : (raw.results?.detections || []).map((d: any) => ({
            x1: d.bbox?.x ?? 0,
            y1: d.bbox?.y ?? 0,
            x2: (d.bbox?.x ?? 0) + (d.bbox?.width ?? 50),
            y2: (d.bbox?.y ?? 0) + (d.bbox?.height ?? 50),
            score:
              typeof d.health_confidence === "number"
                ? d.health_confidence
                : typeof d.confidence === "number"
                  ? d.confidence
                  : 0,
            className: String(d.health || d.label || "").toLowerCase().includes("varroa")
              ? "varroa_mite"
              : String(d.health || "").toLowerCase().includes("beetle")
                ? "small_hive_beetle"
                : String(d.health || "").toLowerCase().includes("ant")
                  ? "ant"
                  : String(d.health || "").toLowerCase().includes("wasp")
                    ? "wasp_predator"
                    : "bee_body",
          }));

      const rawCrops: MiteCropEvidence[] = Array.isArray(raw.miteCrops) ? raw.miteCrops : [];

      const hydratedCrops: MiteCropEvidence[] = rawCrops.map((crop) => ({
        ...crop,
        imageDataUrl:
          crop.imageDataUrl ||
          (loadedImageRef.current
            ? cropNative128(loadedImageRef.current, crop.sourceBox)
            : ""),
      }));

      const imgW = raw.imageWidth || loadedImageRef.current?.naturalWidth || 640;
      const imgH = raw.imageHeight || loadedImageRef.current?.naturalHeight || 480;
      const framesenseDots: FrameSenseDotPayload =
        raw.framesenseDots ??
        raw.frameSenseDots ??
        buildClientFallbackDots(detections, imgW, imgH);

      const serverOpticalGate: OpticalGateReport | null = raw.opticalGate ?? null;
      if (serverOpticalGate) {
        setOpticalReport((prev) => (prev ? { ...prev, ...serverOpticalGate } : serverOpticalGate));
      }

      const confCandidates: number[] = [
        ...detections
          .map((d) => d.score)
          .filter((s) => typeof s === "number" && Number.isFinite(s) && s > 0),
        ...Object.values((raw.pathologyProbs || {}) as Record<string, unknown>).filter(
          (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
        ),
      ];
      if (typeof raw.queenAnalysis?.queenProb === "number" && raw.queenAnalysis.queenProb > 0) {
        confCandidates.push(raw.queenAnalysis.queenProb);
      }
      const peakConf = confCandidates.length > 0 ? Math.max(...confCandidates) : 0;
      const queuedForActiveLearning =
        isInActiveLearningBand(peakConf) || Boolean(raw.queuedForActiveLearning);

      const finalResult: CombTriageApiResponse = {
        sampleId: raw.sampleId || raw.analysis_id || `sample-${Date.now()}`,
        hiveId: raw.hiveId || hiveId,
        tileCount: raw.tileCount || detections.length || 1,
        imageWidth: imgW,
        imageHeight: imgH,
        opticalGate: serverOpticalGate,
        detections,
        miteCrops: hydratedCrops,
        pathologyProbs: raw.pathologyProbs || {},
        broodReport: raw.broodReport || null,
        queenAnalysis: raw.queenAnalysis,
        beeCount: raw.beeCount,
        framesenseDots,
        combPolygon: Array.isArray(raw.combPolygon) ? raw.combPolygon : undefined,
        droneBroodPct: typeof raw.droneBroodPct === "number" ? raw.droneBroodPct : undefined,
        pass1CellCensus: raw.pass1CellCensus,
        overlayImageB64: raw.overlayImageB64 ?? null,
        queuedForActiveLearning,
        requiresClinicalDisclosure: raw.requiresClinicalDisclosure ?? true,
        clinicalDisclosure: raw.clinicalDisclosure ?? null,
        abstained: Boolean(raw.abstained),
        modelInfo: raw.modelInfo,
      };
      setTriageResult(finalResult);
      onTriageComplete?.(finalResult);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Network error — optical gate passed locally, retry SAHI upload when 3G returns."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOneTapVerify = async (
    verdict: VerificationVerdict,
    extraNote?: string
  ) => {
    const sampleId =
      triageResult?.sampleId ?? `local-${hiveId}-${Date.now().toString(36)}`;
    const parsedWash =
      washCountInput.trim() === "" ? null : Math.max(0, Number(washCountInput));

    const noteParts = [
      opticalReport ? `optical=${opticalReport.tier}` : "",
      extraNote ?? "",
    ].filter(Boolean);

    const record = {
      id: `${sampleId}-${Date.now()}`,
      sampleId,
      hiveId,
      hiveType,
      lightingBucket: inferLightingBucket(),
      verdict,
      washMitesPer300Bees: Number.isFinite(parsedWash) ? parsedWash : null,
      queenOrEggsSeen: queenSeen,
      notes: noteParts.join("; "),
      createdAtIso: new Date().toISOString(),
      synced: false,
    };

    await saveOfflineVerification(record);
    await refreshPendingQueue();

    if (isOnline) {
      const { syncedCount } = await syncPendingVerifications(
        `${apiBaseUrl.replace(/\/+$/, "")}/api/v1/active-learning/verify`,
        authToken
      );
      setVerificationStatus(syncedCount > 0 ? t.syncedNow : t.offlineSaved);
      await refreshPendingQueue();
    } else {
      setVerificationStatus(t.offlineSaved);
    }
  };

  const tierBadgeStyles = useMemo(() => {
    if (!opticalReport) return "";
    if (opticalReport.tier === "optimal") {
      return "bg-emerald-50 border-emerald-300 text-emerald-900";
    }
    if (opticalReport.tier === "fair") {
      return "bg-amber-50 border-amber-300 text-amber-900";
    }
    return "bg-rose-50 border-rose-300 text-rose-900";
  }, [opticalReport]);

  const activeOpticalGate = triageResult?.opticalGate ?? opticalReport;
  const showModeAAdvisoryBanner =
    Boolean(activeOpticalGate?.degraded_resolution) && activeOpticalGate?.tier !== "rejected";

  const triagePeakConfidence = useMemo(() => {
    if (!triageResult) return null;
    const candidates: number[] = [
      ...triageResult.detections
        .map((d) => d.score)
        .filter((s) => typeof s === "number" && Number.isFinite(s) && s > 0),
      ...Object.values(triageResult.pathologyProbs || {}).filter(
        (v) => typeof v === "number" && Number.isFinite(v) && v > 0
      ),
    ];
    if (
      typeof triageResult.queenAnalysis?.queenProb === "number" &&
      triageResult.queenAnalysis.queenProb > 0
    ) {
      candidates.push(triageResult.queenAnalysis.queenProb);
    }
    return candidates.length > 0 ? Math.max(...candidates) : null;
  }, [triageResult]);

  const showActiveLearningQueuedBanner = Boolean(
    triageResult &&
      (isInActiveLearningBand(triagePeakConfidence) ||
        triageResult.queuedForActiveLearning === true)
  );

  const triagePlaybook = useMemo<ActionPlaybook | null>(() => {
    if (!triageResult) return null;
    const varroaCount =
      triageResult.miteCrops.length +
      triageResult.detections.filter((d) => d.className.toLowerCase().includes("varroa")).length;
    const pestDet = triageResult.detections.find((d) =>
      /ant|wasp|beetle/i.test(d.className)
    );
    const queenCells = triageResult.queenAnalysis?.queenCellCount ?? 0;
    const broodStress = triageResult.broodReport?.status === "colony_comb_stress_advisory";

    if (varroaCount > 0) {
      return buildWatchdogAlertPlaybook(
        "varroa",
        varroaCount >= 3 ? "critical" : "warning",
        `Detected ${varroaCount} suspected Varroa mite cue(s) on comb photo — confirm with a 300-bee alcohol/sugar wash before treating.`,
        false,
      );
    }
    if (pestDet) {
      return buildWatchdogAlertPlaybook(
        pestDet.className,
        "warning",
        `Hive pest (${pestDet.className.replace(/_/g, " ")}) spotted on comb photo.`,
        false,
      );
    }
    if (queenCells > 0) {
      return buildWatchdogAlertPlaybook(
        triageResult.queenAnalysis?.queenCellType === "swarm_margin" ? "swarm" : "queen_health",
        "warning",
        `${queenCells} queen cell(s) spotted on comb photo. Inspect frame position before taking action.`,
        false,
      );
    }
    if (broodStress) {
      return {
        id: "photo-triage-brood-stress",
        category: "brood_disease",
        urgency: "inspect_48h",
        urgencyLabel: {
          en: "Inspect within 48 hours",
          sw: "Kagua ndani ya saa 48",
        },
        headline: {
          en: "Spotty brood pattern spotted — check food, mites, and queen laying",
          sw: "Mpangilio wa mabuu una mapengo — kagua chakula, Varroa na utagaji wa malkia",
        },
        whatBeesAreSignaling: {
          en: "The brood comb has open gaps between capped cells. Bees may be uncapping stressed larvae, running low on pollen, or showing mite pressure.",
          sw: "Sega la mabuu lina mapengo kati ya seli zilizofunikwa. Nyuki wanaweza kuwa wanafunua mabuu yenye msongo, wanakosa chavua, au wana Varroa.",
        },
        whyItMatters: {
          en: "Finding the root cause early prevents colony dwindling without mistakenly replacing a healthy local queen.",
          sw: "Kugundua chanzo mapema huzuia kundi kudhoofika bila kumbadilisha malkia mzuri kimakosa.",
        },
        steps: {
          en: [
            "Inspect 2–3 central brood frames for tiny single eggs standing upright at the bottom of open cells.",
            "Run a 300-bee sugar-roll or alcohol wash to check whether Varroa mites are driving hygienic uncapping.",
            "Check pollen and honey stores; feed pollen supplement or 1:1 syrup during dry spells if frames are light.",
          ],
          sw: [
            "Kagua fremu 2–3 za katikati za mabuu kuona mayai madogo meupe yaliyosimama chini ya seli.",
            "Fanya kipimo cha kuosha nyuki 300 kujua kama Varroa ndio chanzo cha seli kufunuliwa.",
            "Kagua akiba ya chavua na asali; ongeza lishe wakati wa kiangazi kama fremu ni nyepesi.",
          ],
        },
        inspectionChecklist: {
          en: [
            "Fresh single eggs visible on 2–3 central frames",
            "Larvae look pearly white and curled (not sunken or discolored)",
            "At least 2 frames of honey and pollen stores present",
          ],
          sw: [
            "Mayai mapya moja moja yanaonekana kwenye fremu 2–3 za katikati",
            "Mabuu ni meupe yenye afya (hayajabadilika rangi)",
            "Kuna angalau fremu 2 za akiba ya asali na chavua",
          ],
        },
        doNotDo: {
          en: [
            "Do NOT requeen from a single comb photo — East African bees naturally uncap stressed brood at high rates.",
            "Do NOT treat with harsh chemicals before confirming Varroa counts with a wash.",
          ],
          sw: [
            "USIBADILISHE malkia kwa picha moja ya sega pekee — nyuki wa Afrika Mashariki hufunua seli zilizoathirika kwa haraka.",
            "USITUMIE dawa kali kabla ya kuthibitisha kiwango cha Varroa kwa kipimo cha kuosha.",
          ],
        },
        confidencePlain: {
          en: "Advisory check — confirm across 2–3 brood frames in the hive",
          sw: "Ushauri wa awali — thibitisha kwenye fremu 2–3 ndani ya mzinga",
        },
        sensorsConnected: false,
        sourceEngine: "photo-triage",
      };
    }
    return buildWatchdogAlertPlaybook(
      "healthy",
      "info",
      "Comb photo looks clean with no high-risk pests detected.",
      false,
    );
  }, [triageResult]);

  if (!embedded && !isOpen) return null;

  const showClinicalFooter =
    triageResult?.requiresClinicalDisclosure ||
    (triageResult?.miteCrops.length ?? 0) > 0 ||
    triageResult?.broodReport?.status === "colony_comb_stress_advisory";

  const content = (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-600" />
            {isProView ? t.titlePro : t.title}
          </h2>
          <p className="text-xs text-slate-500">
            {hiveName} ({hiveId} · {hiveType.toUpperCase()}) — {isProView ? t.subtitlePro : t.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
              isOnline
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-200 text-slate-800"
            }`}
          >
            {isOnline ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
            {isOnline ? t.onlineBadge : t.offlineBadge}
          </span>

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => void handleManualSync()}
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {pendingCount} {t.pendingSync} · {t.syncBtn}
            </button>
          )}

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setLocale("en")}
              className={`rounded-md px-2 py-1 ${
                locale === "en" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLocale("sw")}
              className={`rounded-md px-2 py-1 ${
                locale === "sw" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              SW
            </button>
          </div>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {spraySafety?.pollinatorDetected && spraySafety.calibratedProb >= 0.45 && (
        <div
          role="alert"
          className="rounded-xl border-2 border-red-600 bg-red-50 p-4 text-red-950 flex items-start gap-3"
        >
          <ShieldAlert className="h-6 w-6 shrink-0 text-red-600 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold tracking-wide">{t.sprayLockTitle}</p>
            <p className="text-xs leading-relaxed">
              {t.sprayLockBody} ({spraySafety.speciesLabel ?? "Apis mellifera"} ·{" "}
              {Math.round(spraySafety.calibratedProb * 100)}%)
            </p>
          </div>
        </div>
      )}

      {/* Device gallery / file picker (no capture attribute so mobile opens Photos/Files) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />
      {/* Direct rear camera capture */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      {!previewUrl ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => void handleDropPhoto(e)}
          className="w-full rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-6 sm:p-8 text-center transition hover:bg-amber-50/70"
        >
          <Upload className="mx-auto h-8 w-8 text-amber-600 mb-2" />
          <span className="block text-sm font-semibold text-slate-900">{t.captureCta}</span>
          <span className="mt-1 block text-xs text-slate-500">
            {isProView
              ? "15–25 cm · Indirect daylight · Zero-upload Optical Gate runs locally"
              : locale === "sw"
                ? "Shika simu sm 15–25 kwenye mwanga mzuri wa kivuli · Ukaguzi wa ubora unafanyika kwenye simu yako"
                : "Hold phone 15–25 cm away in open shade · Photo clarity check runs right on your device"}
          </span>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              {t.uploadDeviceCta}
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs transition cursor-pointer"
            >
              <Camera className="h-4 w-4 text-amber-600" />
              {t.takePhotoCta}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-2">
            {triageResult?.framesenseDots ? (
              <>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 shadow-xs hover:bg-amber-100 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t.uploadNewCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {t.reshootCta}
                  </button>
                </div>
                <FrameSenseDotOverlay
                  imageSrc={previewUrl}
                  payload={triageResult.framesenseDots}
                  locale={locale}
                  onDotVerify={async (fb) => {
                    await saveOfflineVerification({
                      id: `${triageResult.sampleId}-${fb.dotId}`,
                      sampleId: `${triageResult.sampleId}:${fb.dotId}`,
                      hiveId,
                      hiveType,
                      lightingBucket: inferLightingBucket(),
                      verdict: fb.verdict === "correct" ? "confirmed" : "false_alarm",
                      washMitesPer300Bees: null,
                      queenOrEggsSeen:
                        fb.category === "queen_bee" || fb.category === "egg"
                          ? fb.verdict === "correct"
                          : null,
                      notes: `framesense_dot=${fb.category}@${Math.round(fb.calibratedProb * 100)}%`,
                      createdAtIso: new Date().toISOString(),
                      synced: false,
                    });
                    await refreshPendingQueue();
                    if (isOnline) {
                      void handleManualSync();
                    }
                  }}
                />
              </>
            ) : (
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Hive comb capture"
                  className="w-full max-h-[420px] object-contain mx-auto"
                />
                {triageResult && showSahiBoxes && triageResult.detections.length > 0 && (
                  <svg
                    viewBox={`0 0 ${triageResult.imageWidth} ${triageResult.imageHeight}`}
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    {triageResult.detections.map((box, idx) => {
                      const stroke =
                        box.className === "queen_bee"
                          ? FRAMESENSE_OVERLAY_PALETTE.queenCellPurple
                          : box.className === "queen_cell" ||
                              box.className === "queen_cup" ||
                              box.className === "capped_queen_cell"
                            ? FRAMESENSE_OVERLAY_PALETTE.queenCellPurpleDark
                            : box.className === "drone_bee"
                              ? "#2563eb"
                              : box.className !== "bee_body"
                                ? FRAMESENSE_OVERLAY_PALETTE.issueRed
                                : FRAMESENSE_OVERLAY_PALETTE.adultBee;
                      return (
                        <g key={`${box.className}-${idx}`}>
                          <rect
                            x={box.x1}
                            y={box.y1}
                            width={Math.max(1, box.x2 - box.x1)}
                            height={Math.max(1, box.y2 - box.y1)}
                            fill="none"
                            stroke={stroke}
                            strokeWidth={Math.max(2, triageResult.imageWidth / 320)}
                          />
                          <text
                            x={box.x1}
                            y={Math.max(16, box.y1 - 6)}
                            fill={stroke}
                            fontSize={Math.max(14, triageResult.imageWidth / 45)}
                            fontWeight="bold"
                          >
                            {box.className} {Math.round(box.score * 100)}%
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}

                <div className="absolute top-3 right-3 flex items-center gap-2">
                  {triageResult && (
                    <button
                      type="button"
                      onClick={() => setShowSahiBoxes((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-white backdrop-blur"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {isProView ? t.overlayTogglePro : t.overlayToggle} ({triageResult.detections.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/95 px-2.5 py-1 text-xs font-semibold text-white shadow hover:bg-amber-600 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t.uploadNewCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-900 shadow hover:bg-white cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {t.reshootCta}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between gap-3">
            {opticalReport && (
              <div className={`rounded-xl border p-4 space-y-3 ${tierBadgeStyles}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {isProView ? t.opticalGatePro : t.opticalGate}
                  </span>
                  <span className="text-xs font-semibold">
                    {opticalReport.tier === "optimal"
                      ? isProView
                        ? t.tierOptimalPro
                        : t.tierOptimal
                      : opticalReport.tier === "fair"
                        ? t.tierFair
                        : isProView
                          ? t.tierRejectedPro
                          : t.tierRejected}
                  </span>
                </div>

                <p className="text-sm font-medium leading-snug">
                  {opticalReport.coaching[locale]}
                </p>

                {/* Collapsible Technical Vision Metrics Drawer (auto-open in Pro View) */}
                <div className="rounded-lg border border-black/10 bg-white/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTechMetrics((v) => !v)}
                    aria-expanded={showTechMetrics}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:bg-white/80 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                      <span>
                        {locale === "sw" ? "Vipimo vya Kiufundi vya Picha" : "Technical Vision Metrics"}
                      </span>
                    </span>
                    {showTechMetrics ? (
                      <ChevronUp className="h-3.5 w-3.5 text-slate-600" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-600" />
                    )}
                  </button>
                  {showTechMetrics && (
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center p-2.5 pt-1 border-t border-black/10">
                      <div className="rounded-lg bg-white/85 p-2">
                        <dt className="text-xs opacity-75">{t.sharpness}</dt>
                        <dd className="text-sm font-bold">
                          {opticalReport.tenengradScore.toFixed(1)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-white/85 p-2">
                        <dt className="text-xs opacity-75">{t.glareShadow}</dt>
                        <dd className="text-sm font-bold">
                          {opticalReport.clippedPct.toFixed(1)}%
                        </dd>
                      </div>
                      <div className="rounded-lg bg-white/85 p-2">
                        <dt className="text-xs opacity-75">{t.oodProb}</dt>
                        <dd className="text-sm font-bold">
                          {Math.round(opticalReport.oodBeeCombProb * 100)}%
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>
              </div>
            )}

            {showModeAAdvisoryBanner && (
              <div
                role="status"
                className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {isProView
                      ? locale === "sw"
                        ? "Hali ya Mode A (<1,600 px) — Ubora Mdogo wa Varroa na Mayai"
                        : "Mode A (<1,600 px) Advisory — Low Varroa & Egg Resolution"
                      : locale === "sw"
                        ? "Picha ya kawaida — piga ya karibu ya HD kuona Varroa na mayai"
                        : "Standard photo — take a closer HD photo for Varroa & eggs"}
                  </p>
                  <p className="leading-relaxed">
                    {locale === "sw"
                      ? "Picha hii ya ubora wa kawaida inatosha kuhesabu seli na nyuki wakubwa, lakini kwa Varroa, mabuu yaliyoathirika, na mayai piga picha ya karibu ya HD (sm 15–25)."
                      : isProView
                        ? activeOpticalGate?.resolution_advisory ||
                          "Standard-resolution frame detected (<1,600 px). Cell census and adult bee counts are available, but re-shoot as an HD close-up (15–25 cm / ~30 cm) for reliable Varroa mite or egg checks."
                        : "Cell layout and adult bee counts are ready, but take a closer clear photo (15–25 cm) to reliably spot tiny Varroa mites or eggs."}
                  </p>
                </div>
              </div>
            )}

            {showActiveLearningQueuedBanner && isProView && (
              <div
                role="status"
                className="rounded-xl border border-purple-300 bg-purple-50 px-3.5 py-2.5 text-xs text-purple-950 flex items-start gap-2.5"
              >
                <HelpCircle className="h-4 w-4 shrink-0 text-purple-700 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    {locale === "sw"
                      ? "Imewekwa Kwenye Foleni ya Active Learning [55%–85%)"
                      : "Queued for Active Learning Verification [0.55, 0.85)"}
                  </p>
                  <p className="leading-relaxed">
                    {locale === "sw"
                      ? "Uhakika wa AI uko kwenye ukanda wa kusita au mfano umehitaji uthibitisho — tumia vitufe vya uthibitisho hapo chini kuboresha mfano wa Kenya."
                      : "Model confidence lies in the [0.55, 0.85) uncertainty band or requires confirmation — submit 1-tap farmer ground truth below."}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!opticalReport || opticalReport.tier === "rejected" || isAnalyzing}
              onClick={() => void handleRunServerSahiTriage()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Sparkles className="h-4 w-4" />
              {isAnalyzing
                ? isProView
                  ? t.analyzingPro
                  : t.analyzing
                : isProView
                  ? t.analyzeCtaPro
                  : t.analyzeCta}
            </button>

            {errorMsg && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {errorMsg}
              </p>
            )}
          </div>
        </div>
      )}

      {previewUrl && frameSenseResult && (
        <FrameSensePanel
          imageUrl={previewUrl}
          analysis={frameSenseResult}
          hiveId={hiveId}
          hiveType={hiveType}
          locale={locale}
          isEnhancingAi={isEnhancingFrameSense}
          onEnhanceWithAi={isOnline ? () => void handleEnhanceFrameSenseWithAi() : undefined}
          onRetake={() => fileInputRef.current?.click()}
        />
      )}

      {triagePlaybook && (
        <ActionPlaybookCard playbook={triagePlaybook} />
      )}

      {triageResult && triageResult.queenAnalysis && triageResult.beeCount && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Queen Spotter Card (Asymmetric Scientific Framing) */}
          <div
            className={`md:col-span-6 rounded-xl border p-4 space-y-3 ${
              triageResult.queenAnalysis.queenDetected
                ? "border-purple-300 bg-purple-50/70"
                : triageResult.queenAnalysis.queenCellCount > 0
                  ? "border-cyan-300 bg-cyan-50/60"
                  : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {locale === "sw"
                  ? "Uchunguzi wa Malkia na Seli za Malkia"
                  : "Queen Spotter & Queen Cells"}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  triageResult.queenAnalysis.queenDetected
                    ? "bg-purple-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {triageResult.queenAnalysis.queenDetected
                  ? locale === "sw"
                    ? `Malkia Ameonekana (${Math.round((triageResult.queenAnalysis.queenProb ?? 0) * 100)}%)`
                    : `Queen Spotted (${Math.round((triageResult.queenAnalysis.queenProb ?? 0) * 100)}%)`
                  : locale === "sw"
                    ? "Hajaonekana Kwenye Picha Hii"
                    : "Not Visible in Frame"}
              </span>
            </div>

            <div className="flex items-start gap-3">
              {triageResult.queenAnalysis.queenCropDataUrl && (
                <img
                  src={triageResult.queenAnalysis.queenCropDataUrl}
                  alt="Zoomed 128px detected queen bee"
                  className="h-24 w-24 shrink-0 rounded-lg border-2 border-purple-500 object-cover shadow-xs"
                />
              )}
              <div className="space-y-1.5 text-xs text-slate-700">
                <p>{triageResult.queenAnalysis.advisoryMessage}</p>
                <div className="flex flex-wrap gap-2 pt-1 font-mono text-xs">
                  {triageResult.queenAnalysis.queenDetected && (
                    <span className="rounded bg-white px-2 py-0.5 border border-purple-200 text-purple-900">
                      Retinue: {triageResult.queenAnalysis.retinueWorkerCount} workers
                    </span>
                  )}
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200 text-slate-700">
                    {locale === "sw" ? "Seli za Malkia" : "Queen Cells"}:{" "}
                    {triageResult.queenAnalysis.queenCellCount}
                  </span>
                  {typeof triageResult.queenAnalysis.queenCupCount === "number" && (
                    <span className="rounded bg-white px-2 py-0.5 border border-slate-200 text-slate-700">
                      {locale === "sw" ? "Vikombe" : "Queen Cups"}:{" "}
                      {triageResult.queenAnalysis.queenCupCount}
                    </span>
                  )}
                  {triageResult.queenAnalysis.queenCellType &&
                    triageResult.queenAnalysis.queenCellType !== "unknown" && (
                      <span className="rounded bg-purple-100 px-2 py-0.5 border border-purple-200 text-purple-900">
                        {triageResult.queenAnalysis.queenCellType}
                      </span>
                    )}
                </div>
                {(triageResult.queenAnalysis.queenCellCount > 0 ||
                  (triageResult.queenAnalysis.queenCupCount ?? 0) > 0) &&
                  triageResult.queenAnalysis.queenCellType !== "swarm_margin" && (
                    <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                      {locale === "sw"
                        ? "USIHARIBU seli za malkia — kundi linaweza kuwa linabadilisha malkia au halina malkia."
                        : "DO NOT destroy/cull queen cells — colony may be superseding, requeening, or queenless."}
                    </p>
                  )}
              </div>
            </div>
          </div>

          {/* Frame Bee Count & COLOSS Liebefeld Density Card */}
          <div className="md:col-span-6 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {locale === "sw"
                  ? "Idadi ya Nyuki Kwenye Fremu"
                  : "Frame Bee Count & Density"}
              </h3>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                {triageResult.beeCount.totalVisibleBees}{" "}
                {locale === "sw" ? "nyuki wanaoonekana" : "visible bees"}
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2">
                <dt className="text-xs text-slate-500">
                  {locale === "sw" ? "Wafanyakazi" : "Workers"}
                </dt>
                <dd className="text-sm font-bold text-slate-900">
                  {triageResult.beeCount.workerCount}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <dt className="text-xs text-slate-500">
                  {locale === "sw" ? "Madume (Drones)" : "Drones"}
                </dt>
                <dd className="text-sm font-bold text-blue-700">
                  {triageResult.beeCount.droneCount} ({triageResult.beeCount.droneRatioPct}%)
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <dt className="text-xs text-slate-500">
                  {locale === "sw" ? "Ufunikaji" : "Comb Coverage"}
                </dt>
                <dd className="text-sm font-bold text-emerald-800">
                  {triageResult.beeCount.combCoveragePct}%
                </dd>
              </div>
            </dl>

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>
                {locale === "sw"
                  ? `Kadirio la Liebefeld (${hiveType.toUpperCase()}):`
                  : `Liebefeld Frame Estimate (${hiveType.toUpperCase()}):`}{" "}
                <strong className="font-mono text-slate-900">
                  {triageResult.beeCount.liebefeldEstimatedMin}–
                  {triageResult.beeCount.liebefeldEstimatedMax} bees
                </strong>
              </span>
              {triageResult.beeCount.varroaPer100VisibleBees != null && (
                <span className="font-mono font-semibold text-rose-700">
                  Varroa: {triageResult.beeCount.varroaPer100VisibleBees}/100 bees
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {triageResult && triageResult.miteCrops.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {isProView ? t.miteGalleryTitlePro : t.miteGalleryTitle}
            </h3>
            <p className="text-xs text-slate-600">{t.miteGallerySubtitle}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {triageResult.miteCrops.map((crop) => {
              const isSelected = selectedCrop?.id === crop.id;
              return (
                <button
                  key={crop.id}
                  type="button"
                  onClick={() => setSelectedCrop(crop)}
                  className={`rounded-lg border bg-white p-1.5 text-left transition ${
                    isSelected
                      ? "border-amber-600 ring-2 ring-amber-300"
                      : "border-slate-200 hover:border-amber-400"
                  }`}
                >
                  <img
                    src={crop.imageDataUrl}
                    alt={`Native 128px bee crop ${crop.id}`}
                    className="h-24 w-full rounded object-cover"
                  />
                  <div className="mt-1.5 space-y-0.5 text-xs">
                    <div className="flex justify-between font-semibold text-rose-700">
                      <span>Varroa</span>
                      <span>{Math.round(crop.phoreticVarroaProb * 100)}%</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>DWV</span>
                      <span>{Math.round(crop.deformedWingProb * 100)}%</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {triageResult?.broodReport && (
        <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {isProView ? t.broodTitlePro : t.broodTitle}
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                triageResult.broodReport.status === "healthy_solid"
                  ? "bg-emerald-100 text-emerald-800"
                  : triageResult.broodReport.status === "monitor"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-orange-100 text-orange-900"
              }`}
            >
              {triageResult.broodReport.broodSolidityPct.toFixed(1)}%
            </span>
          </div>

          <p className="text-xs text-slate-700">{triageResult.broodReport.advisoryMessage}</p>

          {(triageResult.broodReport.droneBroodPct ?? triageResult.droneBroodPct) != null && (
            <p className="text-xs font-mono text-slate-700">
              {locale === "sw" ? "Mabuu ya Madume" : "Drone Brood"}:{" "}
              {(triageResult.broodReport.droneBroodPct ?? triageResult.droneBroodPct ?? 0).toFixed(1)}%
            </p>
          )}

          {triageResult.broodReport.rankedHypotheses.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
              {triageResult.broodReport.rankedHypotheses.map((hyp, i) => (
                <li key={i}>{hyp}</li>
              ))}
            </ul>
          )}

          {triageResult.broodReport.status === "colony_comb_stress_advisory" && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <span>{isProView ? t.broodNoRequeenPro : t.broodNoRequeen}</span>
            </div>
          )}
        </div>
      )}

      {opticalReport && opticalReport.tier !== "rejected" && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">{t.verifyTitle}</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-600">
                {isProView ? t.washInputLabelPro : t.washInputLabel}
              </span>
              <input
                type="number"
                min={0}
                max={300}
                value={washCountInput}
                onChange={(e) => setWashCountInput(e.target.value)}
                placeholder="e.g. 6"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900"
              />
            </label>

            <label className="flex items-center gap-2 pt-4 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={queenSeen === true}
                onChange={(e) => setQueenSeen(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-amber-600"
              />
              <span>{t.queenSeenLabel}</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleOneTapVerify("confirmed")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              {t.verifyConfirmed}
            </button>
            <button
              type="button"
              onClick={() => void handleOneTapVerify("false_alarm")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <XCircle className="h-4 w-4" />
              {t.verifyFalseAlarm}
            </button>
            <button
              type="button"
              onClick={() => void handleOneTapVerify("unsure")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <HelpCircle className="h-4 w-4" />
              {t.verifyUnsure}
            </button>
          </div>

          {verificationStatus && (
            <p className="text-xs font-medium text-emerald-800">{verificationStatus}</p>
          )}
        </div>
      )}

      {showClinicalFooter && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-700 leading-relaxed">
          {CLINICAL_DISCLOSURE[locale]}
        </div>
      )}
    </section>
  );

  if (!embedded) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
        <div className="w-full max-w-4xl my-auto">{content}</div>
      </div>
    );
  }

  return content;
};

export default PhotoTriageView;
