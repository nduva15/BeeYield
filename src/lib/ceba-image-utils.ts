/**
 * Client-side image compression and speech helpers shared by CEBA AI BeeChat
 * and the dedicated Photo Triage Analysis Tool.
 */

export interface CompressedPhoto {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKb: number;
}

/**
 * Compresses a camera or gallery File to a mobile-friendly JPEG (<= maxDim px)
 * so rural 3G/4G uploads to CEBA AI multimodal vision stay fast and reliable.
 */
export async function compressPhotoForCeba(
  file: File,
  maxDim = 1024,
  quality = 0.82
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
    };
  }
  ctx.drawImage(img, 0, 0, width, height);
  const mimeType = "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, quality);
  return {
    dataUrl,
    mimeType,
    width,
    height,
    sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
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
