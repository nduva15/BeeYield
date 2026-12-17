/// <reference lib="webworker" />

import { analyzeAudio, type AnalysisResult } from "../lib/bee-sound";
import {
  getEdgeRuntimeStatus,
  loadEdgeAcousticRuntime,
  type AcousticConditioningContext,
  type EdgeRuntimeStatus,
} from "../lib/bee-sound-runtime";

type WorkerRequest = {
  id: number;
  pcmBuffer: ArrayBuffer;
  sampleRate: number;
  context?: AcousticConditioningContext;
};

type WorkerResponse =
  | { id: number; ok: true; result: AnalysisResult; runtimeStatus: EdgeRuntimeStatus }
  | { id: number; ok: false; error: string };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, pcmBuffer, sampleRate, context } = event.data;
  try {
    const runtimeStatus = await loadEdgeAcousticRuntime().catch(() => getEdgeRuntimeStatus());
    const pcm = new Float32Array(pcmBuffer);
    const result = analyzeAudio(pcm, sampleRate, context);
    const actualStatus = result.runtimeStatus ?? runtimeStatus;
    const response: WorkerResponse = {
      id,
      ok: true,
      result: { ...result, runtimeStatus: actualStatus },
      runtimeStatus: actualStatus,
    };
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
