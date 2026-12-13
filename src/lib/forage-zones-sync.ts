/**
 * Customer-scoped Forage Zone helpers (replaces legacy Florage DB sync).
 * Purely manages local Forage Zone storage keys and apiary-to-zone auto-linking
 * with zero dependency on the removed `florage_plants` database table.
 */

const KNOWN_FORAGE_DEFAULTS: Record<string, { bloom: string; radius: number }> = {
  acacia: { bloom: "Nov–Feb & Jul–Aug", radius: 2500 },
  neem: { bloom: "Mar–May & Sep–Nov", radius: 1500 },
  maize: { bloom: "Jun–Aug & Dec–Jan", radius: 1200 },
  mango: { bloom: "Jul–Sep (Eastern Kenya)", radius: 1000 },
  "forest multifloral": { bloom: "Year-round post-rains", radius: 3000 },
  sunflower: { bloom: "Jul–Aug", radius: 1200 },
  lavender: { bloom: "Jun–Aug", radius: 600 },
  macadamia: { bloom: "Aug–Sep", radius: 800 },
  coffee: { bloom: "Sep–Oct (E. Africa)", radius: 600 },
  eucalyptus: { bloom: "Year-round (varies)", radius: 2000 },
  citrus: { bloom: "Mar–May", radius: 1000 },
  avocado: { bloom: "Mar–May", radius: 700 },
  baobab: { bloom: "May–Jul", radius: 2000 },
  croton: { bloom: "Mar–May", radius: 1800 },
  moringa: { bloom: "Year-round (intermittent)", radius: 1000 },
  clover: { bloom: "May–Sep", radius: 800 },
  borage: { bloom: "Jun–Sep", radius: 800 },
};

export function parseForageNames(rawForage?: string | null): string[] {
  if (!rawForage) return [];
  return rawForage
    .split(/[,;&•+/\n]|(?:\s+and\s+)/i)
    .map((s) => s.trim().replace(/^[-*•\s]+/, ""))
    .filter((s) => s.length > 1 && s.toLowerCase() !== "and" && s.toLowerCase() !== "&");
}

function resolveZoneDefaults(plantName: string): { bloom: string; radius: number } {
  const lower = plantName.trim().toLowerCase();
  const matchedKey = Object.keys(KNOWN_FORAGE_DEFAULTS).find(
    (k) => lower.includes(k) || k.includes(lower)
  );
  return matchedKey
    ? KNOWN_FORAGE_DEFAULTS[matchedKey]
    : { bloom: "Seasonal Bloom / Active Apiary Forage", radius: 1200 };
}

export function getCustomerForageZonesStorageKey(
  userId?: string | null,
  deviceId?: string | null
): string {
  const owner = (userId || deviceId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `beeyield_local_forage_zones_v2_${owner}`;
}

export function getCustomerDismissedAutoZonesKey(
  userId?: string | null,
  deviceId?: string | null
): string {
  const owner = (userId || deviceId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `beeyield_dismissed_auto_forage_zones_v1_${owner}`;
}

export function getDismissedAutoZoneIds(
  userId?: string | null,
  deviceId?: string | null
): Set<string> {
  try {
    const raw = localStorage.getItem(getCustomerDismissedAutoZonesKey(userId, deviceId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function markAutoZoneDismissed(
  zoneId: string,
  userId?: string | null,
  deviceId?: string | null
): void {
  try {
    const key = getCustomerDismissedAutoZonesKey(userId, deviceId);
    const set = getDismissedAutoZoneIds(userId, deviceId);
    set.add(zoneId);
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // Non-blocking
  }
}

export interface AutoSyncApiaryInput {
  id: string;
  name: string;
  location_name?: string | null;
  forage_type?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface SyncedForageZoneRecord {
  id: string;
  user_id?: string;
  apiary_id?: string | null;
  zone_name: string;
  flora_type: string;
  latitude?: number | null;
  longitude?: number | null;
  radius_km?: number | null;
  density_score?: number | null;
  season?: string | null;
  notes?: string | null;
  ai_insights?: string | null;
  created_at?: string;
  updated_at?: string | null;
}

export function ensureApiaryForageZones(
  apiaries: AutoSyncApiaryInput[],
  existingZones: SyncedForageZoneRecord[],
  userId?: string | null,
  deviceId?: string | null
): SyncedForageZoneRecord[] {
  const dismissed = getDismissedAutoZoneIds(userId, deviceId);
  const existingByApiaryId = new Set(
    existingZones.map((z) => z.apiary_id).filter(Boolean) as string[]
  );
  const existingIds = new Set(existingZones.map((z) => z.id));

  const created: SyncedForageZoneRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const ap of apiaries) {
    if (!ap?.id || !ap?.name) continue;
    const floraRaw = (ap.forage_type || "").trim();
    if (!floraRaw) continue;

    const autoId = `auto-apiary-zone-${ap.id}`;
    if (dismissed.has(autoId) || existingIds.has(autoId) || existingByApiaryId.has(ap.id)) {
      continue;
    }

    const plants = parseForageNames(floraRaw);
    const primaryProfile = plants.length > 0 ? resolveZoneDefaults(plants[0]) : null;
    const radiusKm = primaryProfile
      ? Math.max(0.5, Math.min(6.0, Number((primaryProfile.radius / 1000).toFixed(1))))
      : 2.0;

    const zone: SyncedForageZoneRecord = {
      id: autoId,
      user_id: userId || undefined,
      apiary_id: ap.id,
      zone_name: `${ap.name} — Apiary Forage`,
      flora_type: floraRaw,
      latitude: ap.latitude ?? null,
      longitude: ap.longitude ?? null,
      radius_km: radiusKm,
      density_score: 0.75,
      season: primaryProfile?.bloom || "Current Bloom Peak",
      notes: ap.location_name
        ? `Auto-linked from apiary "${ap.name}" (${ap.location_name}). Edit or adjust radius/density anytime.`
        : `Auto-linked from apiary "${ap.name}". Edit or adjust radius/density anytime.`,
      created_at: nowIso,
      updated_at: nowIso,
    };

    created.push(zone);
    existingIds.add(autoId);
    existingByApiaryId.add(ap.id);
  }

  if (created.length > 0) {
    try {
      const storageKey = getCustomerForageZonesStorageKey(userId, deviceId);
      const raw = localStorage.getItem(storageKey);
      const stored: SyncedForageZoneRecord[] = raw ? JSON.parse(raw) : [];
      const storedIds = new Set(Array.isArray(stored) ? stored.map((z) => z.id) : []);
      const merged = [
        ...created.filter((z) => !storedIds.has(z.id)),
        ...(Array.isArray(stored) ? stored : []),
      ];
      localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {
      // Non-blocking
    }
  }

  return [...created, ...existingZones];
}
