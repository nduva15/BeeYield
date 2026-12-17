/**
 * Offline-First IndexedDB Sync Queue for Edge Sound Analysis & Active Learning.
 *
 * Allows rural beekeepers to record acoustic scans and submit 1-tap physical
 * hive inspection verifications with zero internet connectivity. Items are
 * strictly scoped per `userId` and auto-sync to Supabase when online.
 */

const DB_NAME = "beeyield_acoustic_offline_v1";
const DB_VERSION = 1;
const STORE_NAME = "queue";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export type QueuedAcousticItem =
  | {
      id: string;
      localClientId?: string;
      userId: string;
      kind: "sound_analysis";
      payload: Record<string, any>;
      createdAt: string;
    }
  | {
      id: string;
      userId: string;
      kind: "ground_truth_label";
      soundAnalysisId: string;
      labelPayload: Record<string, any>;
      createdAt: string;
    };

const flushInFlightByUser = new Map<string, Promise<{ synced: number; remaining: number }>>();
const resolvedLocalScanIds = new Map<string, string>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putItem(item: QueuedAcousticItem): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function deleteItem(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function listQueuedAcousticItems(userId: string): Promise<QueuedAcousticItem[]> {
  if (!userId) return [];
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = Array.isArray(req.result) ? (req.result as QueuedAcousticItem[]) : [];
      resolve(all.filter((item) => item && item.userId === userId));
    };
    req.onerror = () => resolve([]);
  });
}

export async function enqueueAcousticScan(userId: string, payload: Record<string, any>): Promise<string> {
  if (!userId) return "";
  const localClientId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await putItem({
    id: `scan_${localClientId}`,
    localClientId,
    userId,
    kind: "sound_analysis",
    payload: { ...payload, user_id: userId },
    createdAt: new Date().toISOString(),
  });
  return localClientId;
}

export async function enqueueGroundTruthLabel(
  userId: string,
  soundAnalysisId: string,
  labelPayload: Record<string, any>,
): Promise<void> {
  if (!userId) return;
  const cleanPayload = {
    ...labelPayload,
    user_id: userId,
    sound_analysis_id: isUuid(soundAnalysisId) ? soundAnalysisId : null,
  };
  await putItem({
    id: `label_${soundAnalysisId}_${Date.now()}`,
    userId,
    kind: "ground_truth_label",
    soundAnalysisId,
    labelPayload: cleanPayload,
    createdAt: new Date().toISOString(),
  });
}

async function runFlushAcousticOfflineQueue(
  sbClient: any,
  userId: string,
): Promise<{ synced: number; remaining: number }> {
  if (!sbClient || !userId || (typeof navigator !== "undefined" && !navigator.onLine)) {
    const items = await listQueuedAcousticItems(userId);
    return { synced: 0, remaining: items.length };
  }

  const items = await listQueuedAcousticItems(userId);
  // Sync parent sound_analysis rows first so localClientId -> server UUID mappings exist for dependent labels
  const ordered = [
    ...items.filter((i) => i.kind === "sound_analysis"),
    ...items.filter((i) => i.kind === "ground_truth_label"),
  ];
  let synced = 0;

  for (const item of ordered) {
    try {
      if (item.kind === "sound_analysis") {
        const { data: inserted, error } = await sbClient
          .from("sound_analyses")
          .insert(item.payload)
          .select("id")
          .single();
        if (!error) {
          if (item.localClientId && inserted?.id && isUuid(inserted.id)) {
            resolvedLocalScanIds.set(item.localClientId, inserted.id);
          }
          await deleteItem(item.id);
          synced += 1;
        }
      } else if (item.kind === "ground_truth_label") {
        const mappedId = resolvedLocalScanIds.get(item.soundAnalysisId) ?? item.soundAnalysisId;
        const resolvedUuid = isUuid(mappedId) ? mappedId : null;
        const payloadToInsert = {
          ...item.labelPayload,
          sound_analysis_id: resolvedUuid,
        };
        const { error: lblErr } = await sbClient
          .from("acoustic_ground_truth_labels")
          .insert(payloadToInsert);
        if (!lblErr) {
          if (resolvedUuid) {
            const { error: updErr } = await sbClient
              .from("sound_analyses")
              .update({
                ground_truth_label: item.labelPayload.verified_label,
                verified_by_inspection: true,
                verified_at: new Date().toISOString(),
              })
              .eq("id", resolvedUuid)
              .eq("user_id", userId);
            if (updErr) {
              console.warn("Failed to link offline ground-truth label to sound_analyses:", updErr.message || updErr);
            }
          }
          await deleteItem(item.id);
          synced += 1;
        }
      }
    } catch {
      // Keep item in queue for next retry when connectivity stabilizes
    }
  }

  const remaining = (await listQueuedAcousticItems(userId)).length;
  return { synced, remaining };
}

export async function flushAcousticOfflineQueue(
  sbClient: any,
  userId: string,
): Promise<{ synced: number; remaining: number }> {
  if (!userId) return { synced: 0, remaining: 0 };
  const existing = flushInFlightByUser.get(userId);
  if (existing) return existing;

  const task = runFlushAcousticOfflineQueue(sbClient, userId).finally(() => {
    flushInFlightByUser.delete(userId);
  });
  flushInFlightByUser.set(userId, task);
  return task;
}
