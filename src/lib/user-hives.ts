import { CANONICAL_APIARY_NAME, CANONICAL_APIARY_LOCATION, normalizeApiaryName } from "./apiary-normalization";
export { CANONICAL_APIARY_NAME, CANONICAL_APIARY_LOCATION, normalizeApiaryName };

export interface UserLike {
  id?: string | null;
  email?: string | null;
  user_metadata?: Record<string, any> | null;
}

export interface ProfileLike {
  id?: string | null;
  email?: string | null;
  full_name?: string | null;
}

export interface UnifiedHive {
  id: string;
  name: string;
  hive_code?: string;
  code?: string;
  status?: string;
  hasColony?: boolean;
  apiary_id?: string;
  apiary_name?: string;
  apiary?: string;
  hasSensor?: boolean;
  sensorSerial?: string;
  colonyStrength?: string;
  colonyAvailability?: string;
  queenBreedingYear?: number;
  queenStatus?: string;
  max_brood_frames?: number;
  frame_count?: number;
}

export interface UnifiedApiary {
  id: string;
  name: string;
  location?: string;
  location_name?: string;
  region?: string;
  county?: string;
  latitude?: number;
  longitude?: number;
  active_hives?: number;
  total_hives?: number;
  acres?: number;
  forage_type?: string;
}

/**
 * Multi-tenant strict DB isolation:
 * Hardcoded founder/canonical portfolio injection is disabled so EVERY user
 * (including admin/founder accounts) sees strictly their own database records
 * scoped by their authenticated Supabase `user_id`.
 */
export function isTimothyUser(_user?: UserLike | null, _profile?: ProfileLike | null): boolean {
  return false;
}

/**
 * Returns formatted display name for logged in or signed up user.
 * Defaults to Timothy Nduva as our sole primary user.
 */
export function getAuthenticatedUserName(user?: UserLike | null, profile?: ProfileLike | null): string | null {
  let effectiveUser = user;
  let effectiveProfile = profile;

  if (!effectiveUser && !effectiveProfile && typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem("beeyield_local_user");
      if (stored) {
        const parsed = JSON.parse(stored);
        effectiveUser = parsed?.user;
        effectiveProfile = parsed?.profile;
      }
    } catch { }
  }

  // 1. Profile full name
  if (effectiveProfile?.full_name?.trim()) {
    return effectiveProfile.full_name.trim();
  }

  // 2. User metadata fields
  const meta = effectiveUser?.user_metadata;
  if (meta?.full_name?.trim()) return meta.full_name.trim();
  if (meta?.name?.trim()) return meta.name.trim();
  if (meta?.user_name?.trim()) return meta.user_name.trim();
  if (meta?.first_name?.trim()) {
    const last = meta.last_name?.trim() ? ` ${meta.last_name.trim()}` : "";
    return `${meta.first_name.trim()}${last}`;
  }

  // 3. User email username formatted
  const email = effectiveUser?.email || effectiveProfile?.email;
  if (email && email.includes("@")) {
    const raw = email.split("@")[0].replace(/[._-]/g, " ").trim();
    if (raw) {
      return raw
        .split(" ")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }
  }

  // 4. Timothy Lead Beekeeper check
  if (isTimothyUser(effectiveUser, effectiveProfile)) {
    return "Timothy Nduva (Lead Beekeeper)";
  }

  if (effectiveUser?.id) {
    return "Apiary Owner";
  }

  return "Beekeeper";
}

// Timothy Nduva operates 184 managed Langstroth hive stands in Kibwezi with zero hardware IoT sensors connected so far
const KIBWEZI_DEVICE_MAP: Record<string, { serial: string; hasSensor: boolean }> = {};

/**
 * Zero hardcoded hives: all hives must come strictly from the user's live Supabase database.
 */
export const CANONICAL_TIMOTHY_HIVES: UnifiedHive[] = [];

/**
 * Empty placeholder shell preserved only for legacy type compatibility — never injected into live lists.
 */
export const CANONICAL_TIMOTHY_APIARY: UnifiedApiary = {
  id: "",
  name: "",
  location: "",
  location_name: "",
  region: "",
  county: "",
  latitude: 0,
  longitude: 0,
  active_hives: 0,
  total_hives: 0,
  acres: 0,
  forage_type: "",
};

/**
 * Resolve hives for a user strictly from live database/remote records (zero hardcoded fallback hives).
 */
export function resolveUserHives(
  _user?: UserLike | null,
  _profile?: ProfileLike | null,
  remoteOrCustomHives: UnifiedHive[] = []
): UnifiedHive[] {
  return Array.isArray(remoteOrCustomHives) ? remoteOrCustomHives : [];
}

export interface HiveHealthRecordSeed {
  id: string;
  hive_name: string;
  record_type: "inspection" | "acoustic" | "varroa" | "asian_hornet";
  recorded_at: string;
  health_index?: number;
  varroa_count?: number;
  asian_hornet_count?: number;
  temperature_c?: number;
  humidity_pct?: number;
  weight_kg?: number;
  notes?: string;
  colony_strength?: string;
  colonyAvailability?: string;
  inspector?: string;
  sensor_serial?: string;
}

export const TIMOTHY_DEFAULT_HEALTH_RECORDS: HiveHealthRecordSeed[] = [];

/**
 * Resolve apiaries strictly from live database/remote records (zero hardcoded fallback apiaries).
 */
export function resolveUserApiaries(
  _user?: UserLike | null,
  _profile?: ProfileLike | null,
  remoteOrCustomApiaries: UnifiedApiary[] = []
): UnifiedApiary[] {
  return Array.isArray(remoteOrCustomApiaries) ? remoteOrCustomApiaries : [];
}

