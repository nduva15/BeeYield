/// <reference lib="webworker" />

import { analyzeAudio, type AnalysisResult } from "../lib/bee-sound";
import { loadEdgeAcousticRuntime, type AcousticConditioningContext } from "../lib/bee-sound-runtime";

type WorkerRequest = {
  id: number;
  pcmBuffer: ArrayBuffer;
  sampleRate: number;
  context?: AcousticConditioningContext;
};

type WorkerResponse =
  | { id: number; ok: true; result: AnalysisResult }
  | { id: number; ok: false; error: string };

let runtimeLoaded = false;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, pcmBuffer, sampleRate, context } = event.data;
  try {
    if (!runtimeLoaded) {
      await loadEdgeAcousticRuntime().catch(() => {});
      runtimeLoaded = true;
    }
    const pcm = new Float32Array(pcmBuffer);
    const result = analyzeAudio(pcm, sampleRate, context);
    const response: WorkerResponse = { id, ok: true, result };
    self.postMessage(response);
  } catch (err: any) {
    const response: WorkerResponse = {
      id,
      ok: false,
      error: err?.message || "Edge DSP worker analysis failed",
    };
    self.postMessage(response);
  }
};
