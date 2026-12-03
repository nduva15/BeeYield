/**
 * Extract the exact 13 in-app DSP features from labelled PCM .wav files so
 * scripts/eval-bee-sound.ts (and optional Gaussian fitting) use the exact same
 * signal chain as the browser (src/lib/bee-sound.ts -> analyzeAudio).
 *
 * Usage:
 *   # Directory mode (subfolders named Healthy, Queenless, Swarming, Stressed):
 *   npx tsx scripts/extract-bee-sound-features.ts --dir path/to/wavs --out features.csv [--fit]
 *
 *   # Single-file smoke test:
 *   npx tsx scripts/extract-bee-sound-features.ts --file backend/test_audio.wav --label Healthy --out features.csv
 *
 * Output CSV format matches scripts/eval-bee-sound.ts:
 *   f0,f1,...,f12,label
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { analyzeAudio, HEALTH_CLASSES, type HealthState } from "../src/lib/bee-sound";
import { FEATURE_DIM } from "../src/lib/bee-sound-model";

/** Pure-Node PCM / IEEE-float WAV decoder (returns mono Float32Array + sampleRate). */
function decodeWav(buf: Buffer): { audio: Float32Array; sampleRate: number } {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a valid RIFF/WAVE file");
  }
  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 22050;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      audioFormat = buf.readUInt16LE(body);
      numChannels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataOffset = body;
      dataSize = Math.min(size, buf.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }

  if (dataOffset < 0) throw new Error("WAV file missing data chunk");
  const bytesPerSample = bitsPerSample / 8;
  const frameSize = bytesPerSample * numChannels;
  const numFrames = Math.floor(dataSize / frameSize);
  const mono = new Float32Array(numFrames);

  for (let i = 0; i < numFrames; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = dataOffset + i * frameSize + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += buf.readFloatLE(pos);
      } else if (bitsPerSample === 16) {
        sum += buf.readInt16LE(pos) / 32768;
      } else if (bitsPerSample === 8) {
        sum += (buf.readUInt8(pos) - 128) / 128;
      } else if (bitsPerSample === 24) {
        const b0 = buf.readUInt8(pos);
        const b1 = buf.readUInt8(pos + 1);
        const b2 = buf.readInt8(pos + 2);
        sum += ((b2 << 16) | (b1 << 8) | b0) / 8388608;
      } else if (bitsPerSample === 32) {
        sum += buf.readInt32LE(pos) / 2147483648;
      } else {
        throw new Error(`Unsupported WAV format=${audioFormat} bits=${bitsPerSample}`);
      }
    }
    mono[i] = sum / numChannels;
  }

  return { audio: mono, sampleRate };
}

function getArg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : undefined;
}

const dirArg = getArg("--dir");
const fileArg = getArg("--file");
const labelArg = getArg("--label") as HealthState | undefined;
const outArg = getArg("--out") ?? "features.csv";
const fitFlag = process.argv.includes("--fit");
const gateFlag = process.argv.includes("--bee-gate");

const inputs: { wavPath: string; label: HealthState }[] = [];

if (fileArg) {
  if (!labelArg || !HEALTH_CLASSES.includes(labelArg)) {
    console.error(`--label must be one of: ${HEALTH_CLASSES.join(", ")}`);
    process.exit(1);
  }
  inputs.push({ wavPath: fileArg, label: labelArg });
} else if (dirArg) {
  for (const cls of HEALTH_CLASSES) {
    const clsDir = path.join(dirArg, cls);
    try {
      if (!statSync(clsDir).isDirectory()) continue;
    } catch {
      continue;
    }
    for (const entry of readdirSync(clsDir)) {
      if (entry.toLowerCase().endsWith(".wav")) {
        inputs.push({ wavPath: path.join(clsDir, entry), label: cls });
      }
    }
  }
} else {
  console.error("Usage: npx tsx scripts/extract-bee-sound-features.ts --dir <wav_root> --out features.csv [--fit] [--bee-gate]");
  console.error("   or: npx tsx scripts/extract-bee-sound-features.ts --file <clip.wav> --label Healthy --out features.csv");
  process.exit(1);
}

if (inputs.length === 0) {
  console.error("No .wav files found.");
  process.exit(1);
}

const header = [...Array.from({ length: FEATURE_DIM }, (_, i) => `f${i}`), "label"].join(",");
const lines: string[] = [header];
const byClass: Record<HealthState, number[][]> = {
  Healthy: [],
  Queenless: [],
  Swarming: [],
  Stressed: [],
};

let filesOk = 0;
for (const { wavPath, label } of inputs) {
  try {
    const { audio, sampleRate } = decodeWav(readFileSync(wavPath));
    const res = analyzeAudio(audio, sampleRate);
    for (const seg of res.segments) {
      if (gateFlag && seg.classification.beeConfidence < 0.5) continue;
      lines.push([...seg.modelVector.map((v) => v.toFixed(4)), label].join(","));
      byClass[label].push(seg.modelVector);
    }
    filesOk++;
  } catch (err) {
    console.warn(`Skipped ${wavPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

writeFileSync(outArg, lines.join("\n") + "\n", "utf8");
const totalWindows = lines.length - 1;
console.log(`Extracted ${totalWindows} windows from ${filesOk}/${inputs.length} WAV file(s) -> ${outArg}`);

if (fitFlag && totalWindows > 0) {
  const fitted: Record<string, { mean: number[]; std: number[]; prior: number; windows: number }> = {};
  for (const cls of HEALTH_CLASSES) {
    const rows = byClass[cls];
    if (rows.length === 0) continue;
    const mean = new Array(FEATURE_DIM).fill(0);
    for (const r of rows) for (let i = 0; i < FEATURE_DIM; i++) mean[i] += r[i];
    for (let i = 0; i < FEATURE_DIM; i++) mean[i] /= rows.length;
    const std = new Array(FEATURE_DIM).fill(0);
    for (const r of rows) for (let i = 0; i < FEATURE_DIM; i++) std[i] += (r[i] - mean[i]) ** 2;
    for (let i = 0; i < FEATURE_DIM; i++) std[i] = Math.max(0.01, Math.sqrt(std[i] / rows.length));
    fitted[cls] = {
      mean: mean.map((v) => Number(v.toFixed(4))),
      std: std.map((v) => Number(v.toFixed(4))),
      prior: Number((rows.length / totalWindows).toFixed(4)),
      windows: rows.length,
    };
  }
  console.log("\nFitted Gaussian stats (use ONLY on a training split; benchmark on a separate held-out split):");
  console.log(JSON.stringify(fitted, null, 2));
}
