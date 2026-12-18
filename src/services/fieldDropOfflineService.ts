/**
 * BeeYield PRD-10 Pillar C — Offline Field-Drop & Compass Geospatial Service
 * ==========================================================================
 * Provides offline-first localStorage caching for precision hive placement
 * plans and physical hive-drop confirmations (works in Airplane Mode / zero
 * cellular signal), plus pure WGS84 Haversine/bearing math and resilient
 * cloud sync to `public.hives` + BeeYield's live GPS coordinate bus.
 */

import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { notifyBeeYieldDataUpdated } from "@/lib/beeyield-data-sync";
import { syncGpsCoordinates } from "@/services/gpsSyncService";

export const OFFLINE_PLACEMENT_PLANS_KEY = "beeyield_offline_placement_plans_v1";
export const OFFLINE_HIVE_DROPS_KEY = "beeyield_offline_hive_drops_v1";
export const FIELD_DROP_UPDATED_EVENT = "beeyield:field-drop-updated";

const EARTH_RADIUS_METERS = 6_371_000;
const MAX_CACHED_PLANS = 50;
const MAX_STORED_DROPS = 500;

const COMPASS_16 = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;

export type HiveDropSyncStatus = "pending_sync" | "synced";

export interface CachedPlacementPad {
  id: string;
  lat: number;
  lng: number;
  hivesAllocated: number;
  entranceBearingDeg: number;
  entranceCompass?: string;
  rationale?: string;
  [key: string]: unknown;
}

export interface CachedPlacementPlan {
  id: string;
  name?: string;
  apiaryId?: string;
  cropName?: string;
  totalHives?: number;
  pads: CachedPlacementPad[];
  savedAt: string;
  metadata?: Record<string, unknown>;
}

export type CachePlacementPlanInput = Omit<CachedPlacementPlan, "savedAt"> & {
  savedAt?: string;
};

export interface HiveDropConfirmation {
  id: string;
  padId: string;
  hiveId?: string;
  hiveName?: string;
  apiaryId?: string;
  apiaryName?: string;
  targetLat: number;
  targetLng: number;
  actualLat: number;
  actualLng: number;
  distanceErrorM: number;
  targetEntranceBearingDeg: number;
  measuredHeadingDeg?: number;
  confirmedAt: string;
  status: HiveDropSyncStatus;
  syncedAt?: string;
  lastSyncError?: string;
}

export interface QueueHiveDropInput {
  id?: string;
  padId: string;
  hiveId?: string;
  hiveName?: string;
  apiaryId?: string;
  apiaryName?: string;
  targetLat: number;
  targetLng: number;
  actualLat: number;
  actualLng: number;
  distanceErrorM?: number;
  targetEntranceBearingDeg: number;
  measuredHeadingDeg?: number;
  confirmedAt?: string;
}

export interface SyncPendingDropsResult {
  attempted: number;
  syncedCount: number;
  pendingCount: number;
  offline: boolean;
  syncedIds: string[];
  errors: Array<{ id: string; reason: string }>;
}

/* ─── Pure Geospatial Helpers ─── */

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Normalize any bearing angle into [0, 360).
 */
export function normalizeBearing(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

/**
 * Signed shortest angular turn from `currentHeadingDeg` to `targetBearingDeg`
 * in (-180, 180]. Positive means turn clockwise (right); negative means
 * counter-clockwise (left).
 */
export function angularDifferenceDegrees(
  currentHeadingDeg: number,
  targetBearingDeg: number,
): number {
  if (!Number.isFinite(currentHeadingDeg) || !Number.isFinite(targetBearingDeg)) {
    return 0;
  }
  const diff = ((targetBearingDeg - currentHeadingDeg + 540) % 360) - 180;
  return diff === -180 ? 180 : diff;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return 0;
  }
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const a =
    sinDLat * sinDLat +
    Math.cos(rLat1) * Math.cos(rLat2) * sinDLng * sinDLng;
  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Initial forward azimuth (bearing) in degrees [0, 360) from (lat1, lng1) to (lat2, lng2).
 */
export function computeBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return 0;
  }
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);
  const dLng = toRadians(lng2 - lng1);

  const y = Math.sin(dLng) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);
  const bearingDeg = (Math.atan2(y, x) * 180) / Math.PI;
  return normalizeBearing(bearingDeg);
}

/**
 * Convert a bearing in degrees to a 16-point compass cardinal label (e.g. 122 -> "ESE").
 */
export function bearingToCompass(deg: number): string {
  const normalized = normalizeBearing(deg);
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_16[idx] ?? "N";
}

/* ─── Resilient Storage Helpers ─── */

function getStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Storage access blocked (private browsing / sandboxed context)
  }
  return null;
}

function safeReadJson<T>(key: string, fallback: T): T {
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function generateConfirmationId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `drop-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function dispatchFieldDropUpdated(detail: { pendingCount: number; totalCount: number }): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(FIELD_DROP_UPDATED_EVENT, { detail }));
  } catch {
    // Ignore event dispatch failures
  }
}

function isValidDropRecord(item: unknown): item is HiveDropConfirmation {
  if (!item || typeof item !== "object") return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    r.id.length > 0 &&
    typeof r.padId === "string" &&
    typeof r.targetLat === "number" &&
    Number.isFinite(r.targetLat) &&
    typeof r.targetLng === "number" &&
    Number.isFinite(r.targetLng) &&
    typeof r.actualLat === "number" &&
    Number.isFinite(r.actualLat) &&
    typeof r.actualLng === "number" &&
    Number.isFinite(r.actualLng) &&
    typeof r.distanceErrorM === "number" &&
    Number.isFinite(r.distanceErrorM) &&
    typeof r.targetEntranceBearingDeg === "number" &&
    Number.isFinite(r.targetEntranceBearingDeg) &&
    typeof r.confirmedAt === "string" &&
    (r.status === "pending_sync" || r.status === "synced")
  );
}

function isValidPlacementPlan(item: unknown): item is CachedPlacementPlan {
  if (!item || typeof item !== "object") return false;
  const p = item as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    p.id.length > 0 &&
    Array.isArray(p.pads) &&
    typeof p.savedAt === "string"
  );
}

/* ─── Offline Placement Plan Cache ─── */

/**
 * Load all placement plans cached for offline field access.
 * Gracefully recovers to `[]` if localStorage is unavailable or corrupted.
 */
export function loadCachedPlacementPlans(): CachedPlacementPlan[] {
  const raw = safeReadJson<unknown>(OFFLINE_PLACEMENT_PLANS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidPlacementPlan);
}

/**
 * Save or update a placement plan in localStorage for offline field use.
 */
export function cachePlacementPlanOffline(
  plan: CachePlacementPlanInput,
): CachedPlacementPlan {
  const normalizedPads: CachedPlacementPad[] = (Array.isArray(plan.pads) ? plan.pads : []).map(
    (pad) => ({
      ...pad,
      entranceBearingDeg: normalizeBearing(Number(pad.entranceBearingDeg) || 0),
      entranceCompass:
        pad.entranceCompass || bearingToCompass(Number(pad.entranceBearingDeg) || 0),
    }),
  );

  const normalizedPlan: CachedPlacementPlan = {
    ...plan,
    id: plan.id || `plan-${Date.now()}`,
    pads: normalizedPads,
    savedAt: plan.savedAt || new Date().toISOString(),
  };

  const existing = loadCachedPlacementPlans().filter((p) => p.id !== normalizedPlan.id);
  const next = [normalizedPlan, ...existing].slice(0, MAX_CACHED_PLANS);
  safeWriteJson(OFFLINE_PLACEMENT_PLANS_KEY, next);
  return normalizedPlan;
}

/* ─── Offline Hive-Drop Confirmation Queue ─── */

/**
 * Load all hive-drop confirmations (both pending_sync and synced).
 */
export function loadAllHiveDrops(): HiveDropConfirmation[] {
  const raw = safeReadJson<unknown>(OFFLINE_HIVE_DROPS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidDropRecord);
}

/**
 * Load only hive-drop confirmations still waiting to sync to Supabase.
 */
export function loadPendingHiveDrops(): HiveDropConfirmation[] {
  return loadAllHiveDrops().filter((drop) => drop.status === "pending_sync");
}

function saveAllHiveDrops(drops: HiveDropConfirmation[]): void {
  const trimmed = drops.slice(0, MAX_STORED_DROPS);
  safeWriteJson(OFFLINE_HIVE_DROPS_KEY, trimmed);
  const pendingCount = trimmed.filter((d) => d.status === "pending_sync").length;
  dispatchFieldDropUpdated({ pendingCount, totalCount: trimmed.length });
}

/**
 * Queue a physical hive-drop confirmation locally in localStorage so it is
 * guaranteed safe even in Airplane Mode or with zero cellular signal.
 */
export function queueHiveDropConfirmation(
  input: QueueHiveDropInput,
): HiveDropConfirmation {
  const targetLat = Number(input.targetLat);
  const targetLng = Number(input.targetLng);
  const actualLat = Number(input.actualLat);
  const actualLng = Number(input.actualLng);

  const computedError =
    typeof input.distanceErrorM === "number" && Number.isFinite(input.distanceErrorM)
      ? Math.max(0, input.distanceErrorM)
      : haversineDistanceMeters(targetLat, targetLng, actualLat, actualLng);

  const measuredHeading =
    typeof input.measuredHeadingDeg === "number" && Number.isFinite(input.measuredHeadingDeg)
      ? Number(normalizeBearing(input.measuredHeadingDeg).toFixed(1))
      : undefined;

  const confirmation: HiveDropConfirmation = {
    id: input.id || generateConfirmationId(),
    padId: input.padId,
    ...(input.hiveId ? { hiveId: input.hiveId } : {}),
    ...(input.hiveName ? { hiveName: input.hiveName } : {}),
    ...(input.apiaryId ? { apiaryId: input.apiaryId } : {}),
    ...(input.apiaryName ? { apiaryName: input.apiaryName } : {}),
    targetLat: Number(targetLat.toFixed(6)),
    targetLng: Number(targetLng.toFixed(6)),
    actualLat: Number(actualLat.toFixed(6)),
    actualLng: Number(actualLng.toFixed(6)),
    distanceErrorM: Number(computedError.toFixed(1)),
    targetEntranceBearingDeg: Number(normalizeBearing(input.targetEntranceBearingDeg).toFixed(1)),
    ...(measuredHeading !== undefined ? { measuredHeadingDeg: measuredHeading } : {}),
    confirmedAt: input.confirmedAt || new Date().toISOString(),
    status: "pending_sync",
  };

  const existing = loadAllHiveDrops().filter((d) => d.id !== confirmation.id);
  saveAllHiveDrops([confirmation, ...existing]);
  return confirmation;
}

/**
 * Subscribe to local or cross-tab changes in the offline hive-drop queue.
 */
export function subscribeToFieldDropUpdates(
  listener: (pendingCount: number) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ pendingCount?: number }>)?.detail;
    if (typeof detail?.pendingCount === "number") {
      listener(detail.pendingCount);
      return;
    }
    listener(loadPendingHiveDrops().length);
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === OFFLINE_HIVE_DROPS_KEY) {
      listener(loadPendingHiveDrops().length);
    }
  };
  window.addEventListener(FIELD_DROP_UPDATED_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(FIELD_DROP_UPDATED_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}

function isLikelySchemaOrOfflineError(error: unknown): string {
  if (!error) return "Unknown sync error";
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const errObj = error as { code?: string; message?: string; details?: string };
    const code = errObj.code ? `[${errObj.code}] ` : "";
    if (errObj.message) return `${code}${errObj.message}`;
    if (errObj.details) return `${code}${errObj.details}`;
  }
  return "Unable to reach Supabase";
}

/**
 * Attempt to sync all `'pending_sync'` hive-drop confirmations to `public.hives`
 * (persisting `latitude`, `longitude`, `entrance_bearing_deg`, `placed_at`,
 * `placement_pad_id` when `hiveId` is provided) and broadcast coordinates via
 * `syncGpsCoordinates(...)`.
 *
 * Gracefully retains `'pending_sync'` if offline, unauthenticated, or if the
 * precision placement columns have not yet been migrated on `public.hives`.
 */
export async function syncPendingHiveDrops(): Promise<SyncPendingDropsResult> {
  const allDrops = loadAllHiveDrops();
  const pendingDrops = allDrops.filter((d) => d.status === "pending_sync");

  if (pendingDrops.length === 0) {
    return {
      attempted: 0,
      syncedCount: 0,
      pendingCount: 0,
      offline: typeof navigator !== "undefined" && navigator.onLine === false,
      syncedIds: [],
      errors: [],
    };
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      attempted: pendingDrops.length,
      syncedCount: 0,
      pendingCount: pendingDrops.length,
      offline: true,
      syncedIds: [],
      errors: [],
    };
  }

  const activeSb = supabaseBeeYield || supabase;
  const syncedIds: string[] = [];
  const errors: Array<{ id: string; reason: string }> = [];
  const updatedById = new Map<string, HiveDropConfirmation>();

  for (const drop of pendingDrops) {
    const bearingToPersist = Number(
      normalizeBearing(
        typeof drop.measuredHeadingDeg === "number" && Number.isFinite(drop.measuredHeadingDeg)
          ? drop.measuredHeadingDeg
          : drop.targetEntranceBearingDeg,
      ).toFixed(1),
    );

    if (drop.hiveId) {
      if (!activeSb) {
        const reason = "Supabase client not initialized";
        errors.push({ id: drop.id, reason });
        updatedById.set(drop.id, { ...drop, status: "pending_sync", lastSyncError: reason });
        continue;
      }

      try {
        const updatePayload = {
          latitude: Number(drop.actualLat.toFixed(6)),
          longitude: Number(drop.actualLng.toFixed(6)),
          entrance_bearing_deg: bearingToPersist,
          placed_at: drop.confirmedAt,
          placement_pad_id: drop.padId,
        };

        const { error: dbError } = await (activeSb as any)
          .from("hives")
          .update(updatePayload)
          .eq("id", drop.hiveId);

        if (dbError) {
          const reason = isLikelySchemaOrOfflineError(dbError);
          errors.push({ id: drop.id, reason });
          updatedById.set(drop.id, {
            ...drop,
            status: "pending_sync",
            lastSyncError: reason,
          });
          continue;
        }

        // Broadcast updated coordinates across BeeYield views
        try {
          await syncGpsCoordinates({
            latitude: drop.actualLat,
            longitude: drop.actualLng,
            apiaryId: drop.apiaryId,
            apiaryName: drop.apiaryName,
            source: "field-drop",
          });
        } catch {
          // Non-blocking GPS broadcast; hive record already persisted
        }

        const syncedRecord: HiveDropConfirmation = {
          ...drop,
          status: "synced",
          syncedAt: new Date().toISOString(),
          lastSyncError: undefined,
        };
        updatedById.set(drop.id, syncedRecord);
        syncedIds.push(drop.id);
      } catch (err) {
        const reason = isLikelySchemaOrOfflineError(err);
        errors.push({ id: drop.id, reason });
        updatedById.set(drop.id, {
          ...drop,
          status: "pending_sync",
          lastSyncError: reason,
        });
      }
    } else {
      // Pad-level drop without an assigned hiveId: broadcast coordinates via GPS sync service
      try {
        const gpsRecord = await syncGpsCoordinates({
          latitude: drop.actualLat,
          longitude: drop.actualLng,
          apiaryId: drop.apiaryId,
          apiaryName: drop.apiaryName,
          source: "field-drop",
        });

        if (gpsRecord?.persistedToCloud) {
          updatedById.set(drop.id, {
            ...drop,
            status: "synced",
            syncedAt: new Date().toISOString(),
            lastSyncError: undefined,
          });
          syncedIds.push(drop.id);
        } else {
          const reason = "Cloud sync pending (offline or no linked cloud apiary)";
          errors.push({ id: drop.id, reason });
          updatedById.set(drop.id, {
            ...drop,
            status: "pending_sync",
            lastSyncError: reason,
          });
        }
      } catch (err) {
        const reason = isLikelySchemaOrOfflineError(err);
        errors.push({ id: drop.id, reason });
        updatedById.set(drop.id, {
          ...drop,
          status: "pending_sync",
          lastSyncError: reason,
        });
      }
    }
  }

  // Merge updates back into the latest localStorage snapshot so concurrent drops aren't lost
  const latestAll = loadAllHiveDrops();
  const merged = latestAll.map((item) => updatedById.get(item.id) ?? item);
  saveAllHiveDrops(merged);

  if (syncedIds.length > 0) {
    notifyBeeYieldDataUpdated("hives");
  }

  const remainingPending = merged.filter((d) => d.status === "pending_sync").length;

  return {
    attempted: pendingDrops.length,
    syncedCount: syncedIds.length,
    pendingCount: remainingPending,
    offline: false,
    syncedIds,
    errors,
  };
}
