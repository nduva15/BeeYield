/**
 * Client-side image compression and speech helpers shared by CEBA AI BeeChat
 * and the dedicated Photo Triage Analysis Tool.
 */

export interface OpticalQualityMetrics {
  sharpnessScore: number; // 0..100 normalized Laplacian variance proxy
  brightnessScore: number; // 0..100 mean luminance
  contrastScore: number; // 0..100 luminance stddev proxy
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
  // Sample a downscaled grayscale grid (max 256px wide) for fast on-device Laplacian sharpness & luminance
  const sw = Math.min(256, width);
  const sh = Math.max(8, Math.round((height / Math.max(width, 1)) * sw));
  const tmp = document.createElement("canvas");
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext("2d");
  if (!tctx) {
    return {
      sharpnessScore: 70,
      brightnessScore: 55,
      contrastScore: 55,
      verdict: "Fair",
      guidanceEn: "Optical quality check unavailable; ensure comb or blossom is in sharp macro focus.",
      guidanceSw: "Kipimo cha ubora wa picha hakipatikani; hakikisha picha iko wazi bila ukungu.",
    };
  }
  tctx.drawImage(ctx.canvas, 0, 0, sw, sh);
  const data = tctx.getImageData(0, 0, sw, sh).data;
  const gray = new Float32Array(sw * sh);
  let sum = 0;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const g = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    gray[i] = g;
    sum += g;
  }
  const mean = sum / Math.max(gray.length, 1);
  let varSum = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / Math.max(gray.length, 1));

  // 4-neighbor discrete Laplacian variance
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = y * sw + x;
      const lap = -4 * gray[idx] + gray[idx - 1] + gray[idx + 1] + gray[idx - sw] + gray[idx + sw];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / Math.max(lapCount, 1);
  const lapVar = Math.max(0, lapSqSum / Math.max(lapCount, 1) - lapMean * lapMean);

  const sharpnessScore = Math.min(100, Math.round(Math.log1p(lapVar) * 14));
  const brightnessScore = Math.min(100, Math.round((mean / 255) * 100));
  const contrastScore = Math.min(100, Math.round((std / 80) * 100));

  let verdict: OpticalQualityMetrics["verdict"] = "Optimal";
  let guidanceEn = "Sharp macro focus & balanced exposure — suitable for brood-cell, mite, and floral inspection.";
  let guidanceSw = "Picha iko wazi na mwanga mzuri — inafaa kwa uchunguzi wa seli za mayai, wadudu, na maua.";

  if (sharpnessScore < 38 || brightnessScore < 18 || brightnessScore > 92) {
    verdict = "Blurry / Low-Light";
    guidanceEn =
      sharpnessScore < 38
        ? "Low macro sharpness detected — hold phone steady 15–25 cm from comb or flower and tap to focus."
        : brightnessScore < 18
          ? "Image is underexposed — angle comb toward indirect daylight (avoid direct noon glare)."
          : "Image is overexposed — shade the comb slightly so wax cappings and larvae remain visible.";
    guidanceSw =
      sharpnessScore < 38
        ? "Picha ina ukungu — shikilia simu kwa utulivu sm 15–25 kutoka sega au ua kisha gusa kulenga."
        : brightnessScore < 18
          ? "Mwanga ni mdogo — elekeza sega kwenye mwanga wa asili wa mchana bila kivuli kizito."
          : "Mwanga ni mwingi sana — weka kivuli kidogo ili seli za nta na mabuu vionekane wazi.";
  } else if (sharpnessScore < 58 || contrastScore < 35) {
    verdict = "Fair";
    guidanceEn = "Usable image; a closer well-lit macro shot will improve fine pest/capping differential accuracy.";
    guidanceSw = "Picha inafaa; picha ya karibu zaidi yenye mwanga mzuri itaongeza usahihi wa uchunguzi.";
  }

  return { sharpnessScore, brightnessScore, contrastScore, verdict, guidanceEn, guidanceSw };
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
