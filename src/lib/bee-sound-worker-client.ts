/**
 * Non-blocking Web Worker client for BeeYield Edge Sound Analysis.
 *
 * Decodes audio on the main thread (WebAudio AudioContext), then transfers the
 * raw PCM Float32Array zero-copy to a dedicated module Web Worker so all heavy
 * DSP (decimation, Butterworth filtfilt, STFT, 128-Mel, MFCC, YIN HNR, piping SED,
 * and ensemble inference) executes off the UI thread at 60fps.
 *
 * Automatically falls back to main-thread execution if Web Workers are unavailable.
 */

import { analyzeAudio, decodeAudio, type AnalysisResult } from "./bee-sound";
import type { AcousticConditioningContext } from "./bee-sound-runtime";

let sharedWorker: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;

const pending = new Map<
  number,
  { resolve: (r: AnalysisResult) => void; reject: (err: Error) => void }
>();

function getOrCreateWorker(): Worker | null {
  if (workerFailed || typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL("../workers/beeSoundDsp.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<any>) => {
      const msg = event.data;
      const entry = pending.get(msg?.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.result as AnalysisResult);
      } else {
        entry.reject(new Error(msg.error || "DSP worker error"));
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      sharedWorker?.terminate();
      sharedWorker = null;
      pending.forEach((entry) => entry.reject(new Error("DSP worker crashed")));
      pending.clear();
    };
    sharedWorker = worker;
    return sharedWorker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export async function analyzeBlobOffThread(
  file: Blob,
  context?: AcousticConditioningContext,
): Promise<AnalysisResult> {
  const { audio, sampleRate } = await decodeAudio(file);
  const worker = getOrCreateWorker();
  if (!worker) {
    return analyzeAudio(audio, sampleRate, context);
  }

  // Copy buffer before transferring so we can safely fall back if worker fails
  const transferable = audio.slice().buffer;
  const id = nextRequestId++;

  try {
    return await new Promise<AnalysisResult>((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        pending.delete(id);
        reject(new Error("DSP worker timeout"));
      }, 45000);

      pending.set(id, {
        resolve: (res) => {
          window.clearTimeout(timeoutId);
          resolve(res);
        },
        reject: (err) => {
          window.clearTimeout(timeoutId);
          reject(err);
        },
      });

      worker.postMessage({ id, pcmBuffer: transferable, sampleRate, context }, [transferable]);
    });
  } catch {
    return analyzeAudio(audio, sampleRate, context);
  }
}
