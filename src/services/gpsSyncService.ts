/**
 * BeeYield Live GPS Coordinate Persistence & Cross-View Sync Service
 * ==================================================================
 * Whenever a user syncs GPS coordinates anywhere in the platform (Apiaries,
 * Dashboard Home, Hive Health, Forage Zones, Onboarding, or Site Details):
 *   1. Validates and persists coordinates to localStorage (global + per-apiary)
 *      AND patches cached `beeyield_user_apiaries_*` lists so stale cache never
 *      overwrites live GPS coordinates.
 *   2. Persists coordinates to Supabase (`beeyieldService.updateApiary` + direct
 *      Supabase fallback on `apiaries`) so live location survives reload & devices.
 *   3. Patches and invalidates React Query caches (`apiaries`, `beeyield`,
 *      `apiary-live-weather`, `weather`).
 *   4. Broadcasts `beeyield:gps-synced` and `beeyield_apiary_updated` window events
 *      so every open dashboard view immediately displays "Live GPS Synced".
 */

import { queryClient } from "@/components/QueryClientProvider";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { notifyBeeYieldDataUpdated } from "@/lib/beeyield-data-sync";
import { beeyieldService } from "@/services/beeyieldService";

export interface SyncedGpsRecord {
  latitude: number;
  longitude: number;
  apiaryId?: string;
  apiaryName?: string;
  source: string;
  syncedAt: string;
  persistedToCloud: boolean;
}

const LAST_GPS_KEY = "beeyield_synced_gps_v1";
const APIARY_GPS_MAP_KEY = "beeyield_apiary_gps_overrides_v1";
export const GPS_SYNCED_EVENT = "beeyield:gps-synced";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getLastSyncedGps(apiaryId?: string | null): SyncedGpsRecord | null {
  if (typeof window === "undefined") return null;
  try {
    if (apiaryId) {
      const mapRaw = window.localStorage.getItem(APIARY_GPS_MAP_KEY);
      if (mapRaw) {
        const parsedMap = JSON.parse(mapRaw);
        if (parsedMap && typeof parsedMap === "object" && parsedMap[apiaryId]) {
          return parsedMap[apiaryId] as SyncedGpsRecord;
        }
      }
    }
    const raw = window.localStorage.getItem(LAST_GPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.latitude === "number" &&
      typeof parsed.longitude === "number"
    ) {
      // If a specific apiaryId was requested and the global record explicitly targets a different apiary,
      // only return it if the global record has no apiaryId or matches the requested apiaryId.
      if (apiaryId && parsed.apiaryId && parsed.apiaryId !== apiaryId) {
        return null;
      }
      return parsed as SyncedGpsRecord;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function isApiarySyncedToLiveGps(
  apiaryId?: string | null,
  apiaryLat?: number | null,
  apiaryLon?: number | null,
): SyncedGpsRecord | null {
  const rec = getLastSyncedGps(apiaryId);
  if (rec) return rec;
  // Also match global synced GPS if its coordinates match this apiary's stored coordinates
  const globalRec = getLastSyncedGps(null);
  if (
    globalRec &&
    apiaryLat != null &&
    apiaryLon != null &&
    Math.abs(Number(apiaryLat) - globalRec.latitude) < 0.002 &&
    Math.abs(Number(apiaryLon) - globalRec.longitude) < 0.002
  ) {
    return globalRec;
  }
  return null;
}

export function subscribeToGpsSync(
  listener: (record: SyncedGpsRecord) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<SyncedGpsRecord>)?.detail;
    if (detail && typeof detail.latitude === "number" && typeof detail.longitude === "number") {
      listener(detail);
      return;
    }
    const fallback = getLastSyncedGps();
    if (fallback) listener(fallback);
  };
  window.addEventListener(GPS_SYNCED_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(GPS_SYNCED_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function patchCachedApiaryCoordinates(
  targetApiaryId: string | undefined,
  latitude: number,
  longitude: number,
  syncedAt: string,
): void {
  if (typeof window === "undefined") return;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (
        !key ||
        (!key.startsWith("beeyield_user_apiaries_") && key !== "beeyield_cached_apiaries")
      ) {
        continue;
      }
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) continue;

      let changed = false;
      const updated = parsed.map((item: any, idx: number) => {
        const matches = targetApiaryId
          ? String(item?.id) === String(targetApiaryId)
          : idx === 0;
        if (!matches) return item;
        changed = true;
        return {
          ...item,
          latitude,
          longitude,
          gps_synced: true,
          gps_synced_at: syncedAt,
        };
      });
      if (changed) {
        window.localStorage.setItem(key, JSON.stringify(updated));
      }
    }
  } catch {
    // Ignore localStorage parse/quota errors
  }
}

function patchQueryClientApiaries(
  targetApiaryId: string | undefined,
  latitude: number,
  longitude: number,
): void {
  try {
    const updater = (old: unknown) => {
      if (!Array.isArray(old)) return old;
      return old.map((item: any, idx: number) => {
        const matches = targetApiaryId
          ? String(item?.id) === String(targetApiaryId)
          : idx === 0;
        if (!matches) return item;
        return {
          ...item,
          latitude,
          longitude,
        };
      });
    };
    queryClient.setQueriesData({ queryKey: ["apiaries"] }, updater);
    queryClient.setQueriesData({ queryKey: ["beeyield", "apiaries"] }, updater);
  } catch {
    // Non-blocking cache patch
  }
}

export async function syncGpsCoordinates(params: {
  latitude: number;
  longitude: number;
  apiaryId?: string | null;
  apiaryName?: string | null;
  source?: string;
}): Promise<SyncedGpsRecord | null> {
  const lat = Number(params.latitude);
  const lon = Number(params.longitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }

  const roundedLat = Number(lat.toFixed(6));
  const roundedLon = Number(lon.toFixed(6));
  const syncedAt = new Date().toISOString();
  let targetApiaryId = params.apiaryId || undefined;
  let targetApiaryName = params.apiaryName || undefined;
  let persistedToCloud = false;

  // 1. Resolve primary apiary if none was explicitly provided, then persist to Supabase
  try {
    if (!targetApiaryId) {
      const apiaries = await beeyieldService.getApiaries();
      const firstReal = apiaries.find((a) => a?.id && UUID_RE.test(a.id)) || apiaries[0];
      if (firstReal?.id) {
        targetApiaryId = firstReal.id;
        targetApiaryName = targetApiaryName || firstReal.name;
      }
    }

    if (targetApiaryId && UUID_RE.test(targetApiaryId)) {
      const res = await beeyieldService.updateApiary(targetApiaryId, {
        latitude: roundedLat,
        longitude: roundedLon,
      });
      if (!res?.error) {
        persistedToCloud = true;
      } else {
        // Direct Supabase fallback if REST / beeyieldService path errored
        const activeSb = supabaseBeeYield || supabase;
        const { error: directErr } = await (activeSb as any)
          .from("apiaries")
          .update({ latitude: roundedLat, longitude: roundedLon })
          .eq("id", targetApiaryId);
        if (!directErr) {
          persistedToCloud = true;
        }
      }
    }
  } catch {
    // Non-blocking offline fallback — local persistence & live broadcast still execute below
  }

  const record: SyncedGpsRecord = {
    latitude: roundedLat,
    longitude: roundedLon,
    apiaryId: targetApiaryId,
    apiaryName: targetApiaryName,
    source: params.source || "gps",
    syncedAt,
    persistedToCloud,
  };

  // 2. Persist locally (global + per-apiary override + cached apiary lists)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LAST_GPS_KEY, JSON.stringify(record));
      if (targetApiaryId) {
        const mapRaw = window.localStorage.getItem(APIARY_GPS_MAP_KEY);
        const existingMap = mapRaw ? JSON.parse(mapRaw) : {};
        existingMap[targetApiaryId] = record;
        window.localStorage.setItem(APIARY_GPS_MAP_KEY, JSON.stringify(existingMap));
      }
      patchCachedApiaryCoordinates(targetApiaryId, roundedLat, roundedLon, syncedAt);
    } catch {
      // Ignore storage quota errors
    }
  }

  // 3. Patch & invalidate React Query apiaries + weather caches & broadcast live GPS sync events
  patchQueryClientApiaries(targetApiaryId, roundedLat, roundedLon);
  notifyBeeYieldDataUpdated("apiaries");
  void queryClient.invalidateQueries({ queryKey: ["apiaries"] });
  void queryClient.invalidateQueries({ queryKey: ["beeyield", "apiaries"] });
  void queryClient.invalidateQueries({ queryKey: ["apiary-live-weather"] });
  void queryClient.invalidateQueries({ queryKey: ["weather"] });

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(GPS_SYNCED_EVENT, { detail: record }));
      window.dispatchEvent(
        new CustomEvent("beeyield_apiary_updated", {
          detail: {
            apiaryId: targetApiaryId,
            latitude: roundedLat,
            longitude: roundedLon,
            gpsSynced: true,
            syncedAt,
          },
        }),
      );
    } catch {
      // Ignore event errors
    }
  }

  return record;
}
