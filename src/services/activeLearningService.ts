/**
 * Phase 4 Full-Stack Continuous Active-Learning Service
 *
 * Bridges BeeVision / FrameSense field captures to:
 * - Backend: GET /api/v1/active-learning/queue & POST /api/v1/active-learning/verify
 * - Offline resilience: localStorage queue + 1-tap sync + Phase 2 JSONL export
 */

import { supabase } from "@/integrations/supabase/client";

export type ActiveLearningVerdict = "confirmed" | "false_alarm" | "unsure";
export type HiveTypeStratum = "langstroth" | "ktbh" | "log";
export type LightingBucket = "dawn" | "noon" | "dusk";

export interface ActiveLearningQueueItem {
  sampleId: string;
  hiveId: string;
  hiveName: string;
  predictedLabel: string;
  confidence: number; // 0..1
  reason: string;
  capturedAt: string;
  hiveType: HiveTypeStratum;
  lightingBucket: LightingBucket;
  status: "pending" | "verified_local" | "synced";
  verdict?: ActiveLearningVerdict;
  washMitesPer300Bees?: number | null;
  notes?: string;
}

const STORAGE_KEY = "beeyield_active_learning_queue_v1";

function detectLightingBucket(date = new Date()): LightingBucket {
  const hour = date.getHours();
  if (hour < 10) return "dawn";
  if (hour < 16) return "noon";
  return "dusk";
}

export function loadActiveLearningQueue(): ActiveLearningQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveActiveLearningQueue(items: ActiveLearningQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Enqueues a scan for farmer ground-truth verification whenever calibrated
 * confidence lies in the PRD-06 uncertainty band [0.50, 0.85] or an alert fired.
 */
export function maybeEnqueueActiveLearningSample(params: {
  sampleId: string;
  hiveId?: string;
  hiveName?: string;
  predictedLabel: string;
  confidence: number;
  hasAlert?: boolean;
  hiveType?: HiveTypeStratum;
}): ActiveLearningQueueItem | null {
  const conf = Number.isFinite(params.confidence) ? params.confidence : 0;
  const isUncertain = conf >= 0.5 && conf <= 0.85;
  if (!isUncertain && !params.hasAlert) return null;

  const existing = loadActiveLearningQueue();
  if (existing.some((item) => item.sampleId === params.sampleId)) {
    return existing.find((item) => item.sampleId === params.sampleId) || null;
  }

  const item: ActiveLearningQueueItem = {
    sampleId: params.sampleId,
    hiveId: params.hiveId || "unlinked-hive",
    hiveName: params.hiveName || "Unlinked Hive",
    predictedLabel: params.predictedLabel,
    confidence: Number(conf.toFixed(3)),
    reason: isUncertain
      ? `Uncertainty band (${Math.round(conf * 100)}% confidence)`
      : `Alert verification (${params.predictedLabel})`,
    capturedAt: new Date().toISOString(),
    hiveType: params.hiveType || "langstroth",
    lightingBucket: detectLightingBucket(),
    status: "pending",
  };

  saveActiveLearningQueue([item, ...existing]);
  return item;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // proceed without auth header
  }
  return headers;
}

/**
 * Submits a 1-tap farmer verification (Confirmed / False Alarm / Unsure)
 * + optional COLOSS 300-bee alcohol wash count to POST /api/v1/active-learning/verify.
 * Persists locally if offline so it can be synced or exported for Phase 2 training.
 */
export async function submitActiveLearningVerification(params: {
  sampleId: string;
  verdict: ActiveLearningVerdict;
  washMitesPer300Bees?: number | null;
  notes?: string;
}): Promise<{ synced: boolean; items: ActiveLearningQueueItem[] }> {
  const current = loadActiveLearningQueue();
  const target = current.find((i) => i.sampleId === params.sampleId);
  if (!target) return { synced: false, items: current };

  const updatedTarget: ActiveLearningQueueItem = {
    ...target,
    verdict: params.verdict,
    washMitesPer300Bees: params.washMitesPer300Bees ?? null,
    notes: params.notes,
    status: "verified_local",
  };

  let synced = false;
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch("/api/v1/active-learning/verify", {
      method: "POST",
      headers,
      body: JSON.stringify({
        sample_id: updatedTarget.sampleId,
        hive_id: updatedTarget.hiveId,
        hive_type: updatedTarget.hiveType,
        lighting_bucket: updatedTarget.lightingBucket,
        verdict: params.verdict,
        wash_mites_per_300_bees: params.washMitesPer300Bees ?? null,
        notes: params.notes || null,
        captured_at: updatedTarget.capturedAt,
      }),
    });
    if (resp.ok) {
      synced = true;
      updatedTarget.status = "synced";
    }
  } catch {
    // offline — stays queued as verified_local
  }

  const next = current.map((i) => (i.sampleId === params.sampleId ? updatedTarget : i));
  saveActiveLearningQueue(next);
  return { synced, items: next };
}

/**
 * Exports all farmer-verified samples as a JSONL file directly consumable by
 * Phase 2 `ml/training/phase2_kenyan_domain_adapt.py`.
 */
export function exportVerifiedSamplesAsJsonl(items: ActiveLearningQueueItem[]): string {
  const verified = items.filter((i) => i.verdict === "confirmed" || i.verdict === "false_alarm");
  return verified
    .map((i) =>
      JSON.stringify({
        sample_id: i.sampleId,
        hive_id: i.hiveId,
        hive_type: i.hiveType,
        lighting_bucket: i.lightingBucket,
        verdict: i.verdict,
        predicted_label: i.predictedLabel,
        confidence: i.confidence,
        wash_mites_per_300_bees: i.washMitesPer300Bees ?? null,
        captured_at: i.capturedAt,
      }),
    )
    .join("\n");
}
