/**
 * BeeYield Live GPS Coordinate Persistence & Cross-View Sync Service
 * ==================================================================
 * Whenever a user syncs GPS coordinates anywhere in the platform (Apiaries,
 * Hive Health, Forage Zones, Onboarding, or Site Details), this service:
 *   1. Validates and persists the coordinates to localStorage (global + per-apiary).
 *   2. Updates the linked apiary (or primary apiary) in Supabase via `beeyieldService.updateApiary`.
 *   3. Invalidates React Query caches (`apiaries`, `hives`, `apiary-live-weather`, `weather`).
 *   4. Broadcasts `beeyield:gps-synced` and `beeyield_apiary_updated` window events so
 *      every open dashboard view immediately updates to the synced coordinates.
 */

import { queryClient } from "@/components/QueryClientProvider";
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
      return parsed as SyncedGpsRecord;
    }
  } catch {
    // Ignore storage read errors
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
  let targetApiaryId = params.apiaryId || undefined;
  let persistedToCloud = false;

  // 1. Resolve primary apiary if none was explicitly provided, then persist to Supabase
  try {
    if (!targetApiaryId) {
      const apiaries = await beeyieldService.getApiaries();
      const firstReal = apiaries.find((a) => a?.id && UUID_RE.test(a.id));
      if (firstReal?.id) {
        targetApiaryId = firstReal.id;
      }
    }

    if (targetApiaryId && UUID_RE.test(targetApiaryId)) {
      const res = await beeyieldService.updateApiary(targetApiaryId, {
        latitude: roundedLat,
        longitude: roundedLon,
      });
      if (!res?.error) {
        persistedToCloud = true;
      }
    }
  } catch {
    // Non-blocking offline fallback — local persistence & live broadcast still execute below
  }

  const record: SyncedGpsRecord = {
    latitude: roundedLat,
    longitude: roundedLon,
    apiaryId: targetApiaryId,
    apiaryName: params.apiaryName || undefined,
    source: params.source || "gps",
    syncedAt: new Date().toISOString(),
    persistedToCloud,
  };

  // 2. Persist locally (global + per-apiary override)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LAST_GPS_KEY, JSON.stringify(record));
      if (targetApiaryId) {
        const mapRaw = window.localStorage.getItem(APIARY_GPS_MAP_KEY);
        const existingMap = mapRaw ? JSON.parse(mapRaw) : {};
        existingMap[targetApiaryId] = record;
        window.localStorage.setItem(APIARY_GPS_MAP_KEY, JSON.stringify(existingMap));
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  // 3. Invalidate apiaries + weather caches & broadcast live GPS sync events
  notifyBeeYieldDataUpdated("apiaries");
  void queryClient.invalidateQueries({ queryKey: ["apiary-live-weather"] });
  void queryClient.invalidateQueries({ queryKey: ["weather"] });

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(GPS_SYNCED_EVENT, { detail: record }));
      window.dispatchEvent(
        new CustomEvent("beeyield_apiary_updated", {
          detail: { apiaryId: targetApiaryId, latitude: roundedLat, longitude: roundedLon },
        }),
      );
    } catch {
      // Ignore event errors
    }
  }

  return record;
}
