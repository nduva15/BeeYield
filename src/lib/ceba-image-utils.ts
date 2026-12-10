/**
 * Client-side image compression and speech helpers shared by CEBA AI BeeChat
 * and the dedicated Photo Triage Analysis Tool.
 */

export interface OpticalQualityMetrics {
  sharpnessScore: number; // 0..100 central-70% ROI Tenengrad score at 512px short edge
  brightnessScore: number; // 0..100 mean luminance
  contrastScore: number; // 0..100 luminance stddev proxy
  glarePct: number; // % pixels > 248 (wet nectar glare)
  shadowPct: number; // % pixels < 10 (deep comb shadow)
  clippedPct: number; // glarePct + shadowPct
  tileMichelsonContrast?: number; // 0..1 local 64x64 tile Michelson contrast
  partialShadeDetected?: boolean;
  oodScore?: number; // 0..1 Bee/Comb OOD probability
  verdict: "Optimal" | "Fair" | "Blurry / Low-Light";
  guidanceEn: string;
  guidanceSw: string;
}

export interface CompressedPhoto {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKb: number;
  optical: OpticalQualityMetrics;
}

function computeOpticalQuality(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): OpticalQualityMetrics {
  // PRD-01 (BV-OPT-v3.0): normalize short edge to 512px, evaluate central-70% ROI Tenengrad + 64x64 tile Michelson + OOD prior
  const shortEdge = Math.min(width, height);
  const scale = shortEdge > 0 ? Math.min(1, 512 / shortEdge) : 1;
  const sw = Math.max(8, Math.round(width * scale));
  const sh = Math.max(8, Math.round(height * scale));
  const tmp = document.createElement("canvas");
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext("2d");
  if (!tctx) {
    return {
      sharpnessScore: 70,
      brightnessScore: 55,
      contrastScore: 55,
      glarePct: 0,
      shadowPct: 0,
      clippedPct: 0,
      tileMichelsonContrast: 0.5,
      partialShadeDetected: false,
      oodScore: 0.8,
      verdict: "Fair",
      guidanceEn: "Optical quality check unavailable; ensure comb or blossom is in sharp macro focus.",
      guidanceSw: "Kipimo cha ubora wa picha hakipatikani; hakikisha picha iko wazi bila ukungu.",
    };
  }
  tctx.drawImage(ctx.canvas, 0, 0, sw, sh);
  const data = tctx.getImageData(0, 0, sw, sh).data;
  const gray = new Float32Array(sw * sh);
  let sum = 0;
  let glareCount = 0;
  let shadowCount = 0;
  let blueDomCount = 0;
  let greenDomCount = 0;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const r = data[p];
    const gCh = data[p + 1];
    const b = data[p + 2];
    const g = 0.299 * r + 0.587 * gCh + 0.114 * b;
    gray[i] = g;
    sum += g;
    if (g > 248) glareCount++;
    else if (g < 10) shadowCount++;
    if (b > r + 25 && b > gCh + 15) blueDomCount++;
    if (gCh > r + 22 && gCh > b + 22) greenDomCount++;
  }
  const totalPx = Math.max(gray.length, 1);
  const mean = sum / totalPx;
  const glarePct = Math.round((glareCount / totalPx) * 1000) / 10;
  const shadowPct = Math.round((shadowCount / totalPx) * 1000) / 10;
  const clippedPct = Math.round((glarePct + shadowPct) * 10) / 10;

  let varSum = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / totalPx);

  // Central 70% ROI Sobel Tenengrad gradient energy (15% margin on each edge)
  const yStart = Math.max(1, Math.floor(sh * 0.15));
  const yEnd = Math.min(sh - 1, Math.ceil(sh * 0.85));
  const xStart = Math.max(1, Math.floor(sw * 0.15));
  const xEnd = Math.min(sw - 1, Math.ceil(sw * 0.85));
  let tenSum = 0;
  let tenCount = 0;
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const tl = gray[(y - 1) * sw + (x - 1)];
      const tc = gray[(y - 1) * sw + x];
      const tr = gray[(y - 1) * sw + (x + 1)];
      const ml = gray[y * sw + (x - 1)];
      const mr = gray[y * sw + (x + 1)];
      const bl = gray[(y + 1) * sw + (x - 1)];
      const bc = gray[(y + 1) * sw + x];
      const br = gray[(y + 1) * sw + (x + 1)];
      const gx = (-tl + tr - 2 * ml + 2 * mr - bl + br) / 8;
      const gy = (-tl - 2 * tc - tr + bl + 2 * bc + br) / 8;
      tenSum += gx * gx + gy * gy;
      tenCount++;
    }
  }
  const tenMean = tenSum / Math.max(tenCount, 1);
  const sharpnessScore = Math.min(100, Math.round(Math.log1p(tenMean) * 18));
  const brightnessScore = Math.min(100, Math.round((mean / 255) * 100));
  const contrastScore = Math.min(100, Math.round((std / 80) * 100));

  // Local 64x64 tile Michelson contrast + harsh partial-shade check
  const tileMeans: number[] = [];
  let michelsonSum = 0;
  for (let ty = 0; ty <= sh - 64; ty += 64) {
    for (let tx = 0; tx <= sw - 64; tx += 64) {
      let tMin = 255;
      let tMax = 0;
      let tSum = 0;
      for (let yy = ty; yy < ty + 64; yy++) {
        const rowOff = yy * sw;
        for (let xx = tx; xx < tx + 64; xx++) {
          const val = gray[rowOff + xx];
          if (val < tMin) tMin = val;
          if (val > tMax) tMax = val;
          tSum += val;
        }
      }
      michelsonSum += (tMax - tMin) / Math.max(tMax + tMin, 1e-6);
      tileMeans.push(tSum / (64 * 64));
    }
  }
  const tileMichelsonContrast = tileMeans.length ? Math.round((michelsonSum / tileMeans.length) * 100) / 100 : 0.5;
  tileMeans.sort((a, b) => a - b);
  const lumSpread =
    tileMeans.length >= 4
      ? tileMeans[Math.floor(tileMeans.length * 0.9)] - tileMeans[Math.floor(tileMeans.length * 0.1)]
      : 0;
  const partialShadeDetected = lumSpread >= 115;

  // Lightweight chromatic/texture OOD Bee/Comb prior
  const oodScore =
    blueDomCount / totalPx > 0.45 || greenDomCount / totalPx > 0.5
      ? 0.25
      : sharpnessScore < 12
        ? 0.4
        : 0.85;

  let verdict: OpticalQualityMetrics["verdict"] = "Optimal";
  let guidanceEn = "Tier 1 (Optimal) — sharp central-70% ROI & low glare; cleared for Varroa, brood & floral analysis.";
  let guidanceSw = "Daraja la 1 (Bora Kabisa) — picha iko wazi na mwanga mzuri; tayari kwa uchunguzi wa Varroa na mayai.";

  if (sharpnessScore < 38 || clippedPct > 12 || oodScore < 0.65) {
    verdict = "Blurry / Low-Light";
    guidanceEn =
      oodScore < 0.65
        ? "No hive entrance, bees, or comb detected (OOD) — frame the brood comb or entrance closely."
        : glarePct > 8
          ? `Too much glare on wet nectar (${glarePct}%) — angle frame 30° away from sun.`
          : shadowPct > 8
            ? `Deep comb shadow (${shadowPct}% dark) — tilt comb into indirect daylight so cells are visible.`
            : "Low central-ROI Tenengrad sharpness (blur) — hold steady 15–20 cm from comb and tap to focus.";
    guidanceSw =
      oodScore < 0.65
        ? "Hakuna nyuki au sega lililoonekana (OOD) — piga picha ya sega au mlango wa mzinga kwa karibu."
        : glarePct > 8
          ? `Mwanga mkali kwenye asali (${glarePct}%) — geuza fremu kidogo mbali na jua.`
          : shadowPct > 8
            ? `Kivuli kizito kimeziba seli (${shadowPct}%) — elekeza sega kwenye mwanga wa asili wa mchana.`
            : "Picha ina ukungu — shikilia simu kwa utulivu sm 15–20 kutoka sega kisha gusa kulenga.";
  } else if (sharpnessScore < 60 || clippedPct > 8 || partialShadeDetected || contrastScore < 35) {
    verdict = "Fair";
    guidanceEn = partialShadeDetected
      ? "Harsh partial shade across comb — move frame fully into indirect shade for Tier-1 accuracy."
      : "Tier 2 (Fair) — advisory only; a sharper indirect-light shot improves fine mite/capping precision.";
    guidanceSw = partialShadeDetected
      ? "Kivuli nusu kwenye sega — hamisha fremu yote kwenye kivuli cha kawaida."
      : "Daraja la 2 (Wastani) — inafaa kwa ushauri; picha iliyo wazi zaidi itaongeza usahihi.";
  }

  return {
    sharpnessScore,
    brightnessScore,
    contrastScore,
    glarePct,
    shadowPct,
    clippedPct,
    tileMichelsonContrast,
    partialShadeDetected,
    oodScore,
    verdict,
    guidanceEn,
    guidanceSw,
  };
}

/**
 * Compresses a camera or gallery File to a high-resolution JPEG (<= maxDim px,
 * defaulting to 2048 px to preserve >= 1.8 px/mm full-frame comb cell detail
 * before SAHI tiling) and runs an on-device optical quality gate.
 */
export async function compressPhotoForCeba(
  file: File,
  maxDim = 2048,
  quality = 0.88
): Promise<CompressedPhoto> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Invalid image file"));
    el.src = rawDataUrl;
  });

  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type || "image/jpeg",
      width: img.width,
      height: img.height,
      sizeKb: Math.round((rawDataUrl.length * 0.75) / 1024),
      optical: {
        sharpnessScore: 70,
        brightnessScore: 55,
        contrastScore: 55,
        glarePct: 0,
        shadowPct: 0,
        clippedPct: 0,
        verdict: "Fair",
        guidanceEn: "Ensure comb or blossom is in clear focus.",
        guidanceSw: "Hakikisha picha iko wazi bila ukungu.",
      },
    };
  }
  ctx.drawImage(img, 0, 0, width, height);
  const optical = computeOpticalQuality(ctx, width, height);
  const mimeType = "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, quality);
  return {
    dataUrl,
    mimeType,
    width,
    height,
    sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
    optical,
  };
}

/** Strips Markdown syntax so Web Speech Synthesis reads CEBA AI answers cleanly. */
export function stripMarkdownForSpeech(md: string): string {
  return (md || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s*/gm, "")
    .replace(/\|/g, ", ")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Speaks text using browser Web Speech Synthesis in Kiswahili (sw-KE) or English (en-KE). */
export function speakCebaText(
  text: string,
  lang: "en" | "sw",
  onEnd?: () => void
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return false;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean.slice(0, 2400));
  const targetLocale = lang === "sw" ? "sw-KE" : "en-KE";
  utterance.lang = targetLocale;
  utterance.rate = lang === "sw" ? 0.96 : 1.0;

  const voices = window.speechSynthesis.getVoices?.() || [];
  const preferred =
    voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang === "sw" ? "sw" : "en-ke")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang === "sw" ? "sw" : "en"));
  if (preferred) {
    utterance.voice = preferred;
  }
  if (onEnd) {
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
  }
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopCebaSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
