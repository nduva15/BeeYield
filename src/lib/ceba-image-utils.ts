/**
 * Client-side image compression and speech helpers shared by CEBA AI BeeChat
 * and the dedicated Photo Triage Analysis Tool.
 */

export interface OpticalQualityMetrics {
  sharpnessScore: number; // 0..100 resolution-normalized Tenengrad score
  brightnessScore: number; // 0..100 mean luminance
  contrastScore: number; // 0..100 luminance stddev proxy
  glarePct: number; // % pixels > 248 (wet nectar glare)
  shadowPct: number; // % pixels < 10 (deep comb shadow)
  clippedPct: number; // glarePct + shadowPct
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
  // PRD v3.0: normalize short edge to 512px (capped at 512) for resolution-invariant Tenengrad + glare/shadow clipping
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
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const g = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    gray[i] = g;
    sum += g;
    if (g > 248) glareCount++;
    else if (g < 10) shadowCount++;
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

  // Sobel Tenengrad gradient energy (gx^2 + gy^2)
  let tenSum = 0;
  let tenCount = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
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

  let verdict: OpticalQualityMetrics["verdict"] = "Optimal";
  let guidanceEn = "Optimal Tenengrad macro sharpness & low glare — cleared for brood-cell, mite, and floral analysis.";
  let guidanceSw = "Picha iko wazi kabisa bila mwanga uliopitiliza — tayari kwa uchunguzi wa mayai, Varroa, na maua.";

  if (sharpnessScore < 38 || clippedPct > 12) {
    verdict = "Blurry / Low-Light";
    guidanceEn =
      glarePct > 8
        ? `Too much glare on wet comb (${glarePct}% clipped) — angle 30° off direct sun and re-shoot.`
        : shadowPct > 8
          ? `Deep comb shadow (${shadowPct}% dark) — tilt comb into indirect daylight so cells are visible.`
          : "Low Tenengrad sharpness (motion blur) — hold steady 15–25 cm from comb and tap to focus.";
    guidanceSw =
      glarePct > 8
        ? `Mwanga mkali umezidi kwenye sega (${glarePct}%) — geuza pembe ya digrii 30 mbali na jua kali.`
        : shadowPct > 8
          ? `Kivuli kizito kimeziba seli (${shadowPct}%) — elekeza sega kwenye mwanga wa asili wa mchana.`
          : "Picha ina ukungu — shikilia simu kwa utulivu sm 15–25 kutoka sega kisha gusa kulenga.";
  } else if (sharpnessScore < 60 || clippedPct > 8 || contrastScore < 35) {
    verdict = "Fair";
    guidanceEn = "Fair optical quality — advisory only; a sharper indirect-light shot improves fine mite/capping precision.";
    guidanceSw = "Ubora wa wastani — inafaa kwa ushauri; picha iliyo wazi zaidi itaongeza usahihi wa uchunguzi.";
  }

  return { sharpnessScore, brightnessScore, contrastScore, glarePct, shadowPct, clippedPct, verdict, guidanceEn, guidanceSw };
}

/**
 * Compresses a camera or gallery File to a mobile-friendly JPEG (<= maxDim px)
 * and runs an on-device Laplacian sharpness & luminance optical quality gate.
 */
export async function compressPhotoForCeba(
  file: File,
  maxDim = 1024,
  quality = 0.84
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
