/**
 * Phase 4 Full-Stack Continuous Active-Learning Service
 *
 * Bridges BeeVision / FrameSense field captures to:
 * - Backend: GET /api/v1/active-learning/queue & POST /api/v1/active-learning/verify
 * - Offline resilience: localStorage queue + 1-tap sync + Phase 2 JSONL export
 */

import { API_V1_URL, getAuthHeaders } from "@/services/api";
import { resolveActiveUserScope } from "@/lib/colony-health-pollination-gate";

export type ActiveLearningVerdict = "confirmed" | "false_alarm" | "unsure";
export type HiveTypeStratum = "langstroth" | "ktbh" | "log";
export type LightingBucket = "dawn" | "noon_glare" | "shade" | "dusk";

export interface ActiveLearningQueueItem {
  sampleId: string;
  hiveId: string;
  hiveName: string;
  apiaryId?: string | null;
  userId?: string;
  predictedLabel: string;
  confidence: number; // 0..1
  reason: string;
  capturedAt: string;
  hiveType: HiveTypeStratum;
  lightingBucket: LightingBucket;
  status: "pending" | "verified_local" | "synced";
  verdict?: ActiveLearningVerdict;
  washMitesPer300Bees?: number | null;
  queenOrEggsSeen?: boolean | null;
  notes?: string;
}

const STORAGE_KEY = "beeyield_active_learning_queue_v1";

function detectLightingBucket(date = new Date()): LightingBucket {
  const hour = date.getHours();
  if (hour < 10) return "dawn";
  if (hour < 16) return "noon_glare";
  return "dusk";
}

export function normalizeLightingBucket(bucket?: string | null): LightingBucket {
  const normalized = (bucket ?? "").trim().toLowerCase();
  if (normalized === "noon" || normalized === "noon_glare") return "noon_glare";
  if (normalized === "dawn") return "dawn";
  if (normalized === "shade") return "shade";
  if (normalized === "dusk") return "dusk";
  return detectLightingBucket();
}

function getScopedStorageKey(userId?: string | null): { scope: string; key: string } {
  const scope = resolveActiveUserScope(userId);
  return { scope, key: `${STORAGE_KEY}:${scope}` };
}

function normalizeQueueItem(item: ActiveLearningQueueItem, scope: string): ActiveLearningQueueItem {
  return {
    ...item,
    userId: item.userId || scope,
    lightingBucket: normalizeLightingBucket(item.lightingBucket),
  };
}

export function loadActiveLearningQueue(userId?: string | null): ActiveLearningQueueItem[] {
  if (typeof window === "undefined") return [];
  const { scope, key } = getScopedStorageKey(userId);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((item) => normalizeQueueItem(item, scope))
        : [];
    }
    // Safe legacy migration/isolation: only adopt legacy unscoped records explicitly owned by this user.
    if (scope !== "guest") {
      const legacyRaw = localStorage.getItem(STORAGE_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          const owned = parsed
            .filter((item: any) => item && item.userId === scope)
            .map((item) => normalizeQueueItem(item, scope));
          if (owned.length > 0) {
            saveActiveLearningQueue(owned, scope);
            return owned;
          }
        }
      }
    }
    return [];
  } catch {
    return [];
  }
}

function saveActiveLearningQueue(items: ActiveLearningQueueItem[], userId?: string | null): void {
  if (typeof window === "undefined") return;
  const { scope, key } = getScopedStorageKey(userId);
  try {
    const normalized = items.slice(0, 100).map((item) => normalizeQueueItem(item, scope));
    localStorage.setItem(key, JSON.stringify(normalized));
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
  apiaryId?: string | null;
  userId?: string | null;
  predictedLabel: string;
  confidence: number;
  hasAlert?: boolean;
  hiveType?: HiveTypeStratum;
  lightingBucket?: LightingBucket | string;
}): ActiveLearningQueueItem | null {
  const conf = Number.isFinite(params.confidence) ? params.confidence : 0;
  const isUncertain = conf >= 0.5 && conf <= 0.85;
  if (!isUncertain && !params.hasAlert) return null;

  const scope = resolveActiveUserScope(params.userId);
  const existing = loadActiveLearningQueue(scope);
  if (existing.some((item) => item.sampleId === params.sampleId)) {
    return existing.find((item) => item.sampleId === params.sampleId) || null;
  }

  const item: ActiveLearningQueueItem = {
    sampleId: params.sampleId,
    hiveId: params.hiveId || "unlinked-hive",
    hiveName: params.hiveName || "Unlinked Hive",
    apiaryId: params.apiaryId ?? null,
    userId: scope,
    predictedLabel: params.predictedLabel,
    confidence: Number(conf.toFixed(3)),
    reason: isUncertain
      ? `Uncertainty band (${Math.round(conf * 100)}% confidence)`
      : `Alert verification (${params.predictedLabel})`,
    capturedAt: new Date().toISOString(),
    hiveType: params.hiveType || "langstroth",
    lightingBucket: params.lightingBucket
      ? normalizeLightingBucket(params.lightingBucket)
      : detectLightingBucket(),
    status: "pending",
  };

  saveActiveLearningQueue([item, ...existing], scope);
  return item;
}

async function postVerificationItem(item: ActiveLearningQueueItem): Promise<boolean> {
  if (!item.verdict) return false;
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...authHeaders,
  };
  const resp = await fetch(`${API_V1_URL}/active-learning/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      sample_id: item.sampleId,
      hive_id: item.hiveId,
      apiary_id: item.apiaryId ?? null,
      hive_type: item.hiveType,
      lighting_bucket: normalizeLightingBucket(item.lightingBucket),
      verdict: item.verdict,
      wash_mites_per_300_bees: item.washMitesPer300Bees ?? null,
      queen_or_eggs_seen: item.queenOrEggsSeen ?? null,
      notes: (item.notes ?? "").slice(0, 500),
      captured_at: item.capturedAt,
    }),
  });
  return resp.ok;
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
  queenOrEggsSeen?: boolean | null;
  notes?: string;
  userId?: string | null;
}): Promise<{ synced: boolean; items: ActiveLearningQueueItem[] }> {
  const scope = resolveActiveUserScope(params.userId);
  const current = loadActiveLearningQueue(scope);
  const target = current.find((i) => i.sampleId === params.sampleId);
  if (!target) return { synced: false, items: current };

  const sanitizedNotes = (params.notes ?? "").slice(0, 500);
  const updatedTarget: ActiveLearningQueueItem = {
    ...target,
    userId: scope,
    lightingBucket: normalizeLightingBucket(target.lightingBucket),
    verdict: params.verdict,
    washMitesPer300Bees: params.washMitesPer300Bees ?? null,
    queenOrEggsSeen: params.queenOrEggsSeen ?? target.queenOrEggsSeen ?? null,
    notes: sanitizedNotes,
    status: "verified_local",
  };

  let synced = false;
  try {
    synced = await postVerificationItem(updatedTarget);
    if (synced) {
      updatedTarget.status = "synced";
    }
  } catch {
    // offline — stays queued as verified_local
  }

  const next = current.map((i) => (i.sampleId === params.sampleId ? updatedTarget : i));
  saveActiveLearningQueue(next, scope);
  return { synced, items: next };
}

/**
 * Retries all offline `verified_local` active-learning items against
 * `${API_V1_URL}/active-learning/verify` using route-scoped auth headers.
 */
export async function syncPendingActiveLearningQueue(
  userId?: string | null,
): Promise<{ syncedCount: number; remainingPending: number; items: ActiveLearningQueueItem[] }> {
  const scope = resolveActiveUserScope(userId);
  const current = loadActiveLearningQueue(scope);
  let syncedCount = 0;

  const updated: ActiveLearningQueueItem[] = [];
  for (const item of current) {
    if (item.status === "verified_local" && item.verdict) {
      try {
        const ok = await postVerificationItem(item);
        if (ok) {
          syncedCount += 1;
          updated.push({
            ...item,
            lightingBucket: normalizeLightingBucket(item.lightingBucket),
            status: "synced",
          });
          continue;
        }
      } catch {
        // remain verified_local for next retry
      }
    }
    updated.push(item);
  }

  saveActiveLearningQueue(updated, scope);
  const remainingPending = updated.filter((i) => i.status === "verified_local").length;
  return { syncedCount, remainingPending, items: updated };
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
        apiary_id: i.apiaryId ?? null,
        hive_type: i.hiveType,
        lighting_bucket: normalizeLightingBucket(i.lightingBucket),
        verdict: i.verdict,
        verification_status: "farmer_verified",
        predicted_label: i.predictedLabel,
        confidence: i.confidence,
        wash_mites_per_300_bees: i.washMitesPer300Bees ?? null,
        queen_or_eggs_seen: i.queenOrEggsSeen ?? null,
        captured_at: i.capturedAt,
      }),
    )
    .join("\n");
}
