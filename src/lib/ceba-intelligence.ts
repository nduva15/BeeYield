/**
 * Ceba AI Apicultural Intelligence & Real-Time Telemetry Context Engine
 * 
 * Strict User Isolation & Domain Synthesis:
 * 1. User-Aware Context Resolution:
 *    - If Timothy Nduva: Full canonical portfolio (184 Managed Langstroth Hives in Kibwezi,
 *      184 active producing colonies, exactly 843.0 kg KEBS export certified
 *      raw honey across 423 batches 2020–2026, IoT Apisense nodes).
 *    - If a New User / Other User: Strictly loads and displays THEIR OWN records (their apiaries,
 *      their hives, their harvest batches, their sensor nodes). NEVER leaks Timothy's data
 *      or dummy Kibwezi records.
 *    - If a New User has 0 records: Acknowledges fresh workspace and provides onboarding guidance.
 * 2. Live Telemetry Synthesis:
 *    - Hives Activity & Colony Diagnostics
 *    - Certified Honey Batches & Extraction Logs
 *    - Outside Weather for Apiary Locations
 *    - Synced IoT Sensor Nodes & Telemetry
 */

import { beeyieldService, Hive, Apiary, Harvest, BatchView, SensorReading } from "@/services/beeyieldService";
import { API_BASE_URL } from "@/services/api";
import { fetchLiveWeather, LiveWeatherData } from "@/services/weatherService";
import { apisenseSyncManager } from "@/services/ApisenseSyncManager";
import { PublicTraceabilityBatch } from "@/services/traceabilityService";
import { offlineTelemetry } from "@/services/offlineTelemetryCache";
import {
  isTimothyUser,
  getAuthenticatedUserName,
  UserLike,
  ProfileLike,
} from "@/lib/user-hives";
import { supabaseBeeYield, supabaseCEBA, supabaseShop } from "@/lib/supabase";
import { isClientPersonalAccountQuery, matchClientKnowledgeAnswer } from "@/lib/ceba-knowledge";
import { buildScientificRagContext } from "@/lib/ceba-scientific-corpus";
import {
  SCIENTIFIC_CROPS,
  computeForageFlightBiophysics,
  computeScientificYieldProof,
  getCropPhenologyProfile,
  getScientificCrop,
} from "@/lib/pollinationScience";
import {
  type LinkedBloomPhenology,
  type LinkedPollinationScenario,
} from "@/lib/bloom-pollination-bridge";
import {
  type ColonyHealthGateResult,
  type FrameSenseGateSummary,
  type VarroaGateSnapshot,
} from "@/lib/colony-health-pollination-gate";
import {
  ensureApiaryForageZones,
  getCustomerForageZonesStorageKey,
  type SyncedForageZoneRecord,
} from "@/lib/forage-zones-sync";
import {
  buildCebaTrainedPollinationProfile,
  type CebaTrainedPollinationProfile,
} from "@/lib/ceba-daily-training-bridge";
import { type CebaBeeSoundReport } from "@/lib/bee-sound-ceba";
import {
  buildUserHourlyHiveDataPoints,
  fetchHiveSatelliteForage,
  getStoredUserDailyReports,
  type HourlyHiveDataPoint,
  type StoredUserDailyReport,
} from "@/services/hourlyDataPointService";

export interface HiveWeatherSummary {
  apiaryId: string;
  apiaryName: string;
  latitude: number;
  longitude: number;
  outsideTemp: number;
  outsideHumidity: number;
  outsideWind: number;
  pressureHpa?: number;
  pressureDelta3hHpa?: number;
  pressureTrend?: "rising" | "steady" | "falling" | "rapid_drop";
  precipMm?: number;
  next24hRainMm?: number;
  tempSwingC?: number;
  nectarBrixOutlook?: string;
  conditionText: string;
  todayMin: number;
  todayMax: number;
  flightViability: "optimal" | "moderate" | "restricted" | "grounded";
  flightViabilityReason: string;
}

export interface CebaSensorDelta {
  hiveId: string;
  hiveCode: string;
  tempDeltaC: number | null;
  humidityDeltaPct: number | null;
  pressureDeltaHpa: number | null;
  weightDeltaKg: number | null;
  wcrawGPerDay: number | null;
  windowHours: number;
  sampleCount: number;
}

export interface CebaTelemetryAnomaly {
  severity: "critical" | "warning" | "info";
  category: "thermal" | "humidity" | "pressure" | "weight" | "acoustic" | "weather" | "hardware" | "harvest";
  target: string;
  metric: string;
  summary: string;
  recommendedAction: string;
}

export interface SyncedDeviceMetric {
  serial: string;
  name: string;
  hiveId?: string;
  hiveCode?: string;
  syncStatus: string;
  connectionType: string;
  /** Telemetry values are null when the device has not reported them (never placeholder numbers). */
  batteryPct: number | null;
  rssiDbm: number | null;
  broodTempC: number | null;
  internalHumidityPct: number | null;
  hiveWeightKg: number | null;
  acousticHz: number | null;
  pressureHpa?: number;
  acousticVerdict: string | null;
  lastReport: string | null;
}

export interface CebaUserInfo {
  id?: string;
  email?: string;
  name: string;
  isTimothy: boolean;
  isGuest: boolean;
  totalHives: number;
  activeHives: number;
  totalYieldKg: number;
  totalBatches: number;
}

export interface CebaSoundAnalysisSummary {
  id: string;
  hive_label: string;
  recorded_at: string;
  health_state: string | null;
  health_confidence: number | null;
  piping_detected: boolean;
  notes?: string | null;
}

export interface CebaVisionAnalysisSummary {
  id: string;
  hive_id?: string | null;
  analysis_type?: string | null;
  bee_count?: number | null;
  pest_count?: number | null;
  health_score?: number | null;
  health_status?: string | null;
  overall_confidence?: number | null;
  disease_indicators?: unknown[];
  recommendations?: string[];
  created_at: string;
}

export interface CebaInspectionSummary {
  id: string;
  hive_id?: string | null;
  hive_code?: string | null;
  inspection_date: string;
  health_status?: string | null;
  health_rating?: number | null;
  queen_seen?: boolean | null;
  eggs_seen?: boolean | null;
  queen_cells_seen?: boolean | null;
  varroa_mite_count?: number | null;
  brood_pattern?: string | null;
  notes?: string | null;
}

export interface CebaTelemetryContext {
  hives: Hive[];
  apiaries: Apiary[];
  harvests: Harvest[];
  batches: (BatchView | PublicTraceabilityBatch)[];
  weatherByApiary: Record<string, HiveWeatherSummary>;
  syncedDevices: SyncedDeviceMetric[];
  latestReadings: SensorReading[];
  forageZones: SyncedForageZoneRecord[];
  sensorDeltas: CebaSensorDelta[];
  anomalies: CebaTelemetryAnomaly[];
  bloomPhenology?: LinkedBloomPhenology | null;
  pollinationScenario?: LinkedPollinationScenario | null;
  /** Strictly this authenticated user's own stored daily data-point reports (trailing 30 days) */
  userDailyReports?: StoredUserDailyReport[];
  /** Strictly this authenticated user's today 24-hour per-hour live data points (00:00-23:00) */
  userHourlyDataPoints?: HourlyHiveDataPoint[];
  /** Latest 5 user-scoped BeeSound acoustic analyses */
  recentSoundAnalyses?: CebaSoundAnalysisSummary[];
  /** Latest 5 user-scoped BeeVision image analyses */
  recentVisionAnalyses?: CebaVisionAnalysisSummary[];
  /** Latest 5 user-scoped physical hive inspections */
  recentInspections?: CebaInspectionSummary[];
  /** Structured daily trained weather/soil/Sentinel-2 profile */
  dailyTrainedProfile?: CebaTrainedPollinationProfile | null;
  /** Scoped Colony Health Gate summary (Varroa + FrameSense + IoT) */
  healthGate?: ColonyHealthGateResult | null;
  /** Optional per-turn multimodal CV report attached by chat UI */
  beeVisionReport?: string | Record<string, unknown> | null;
  /** Optional per-turn multimodal BeeSound DSP report attached by chat UI */
  beeSoundReport?: CebaBeeSoundReport | string | Record<string, unknown> | null;
  /** Optional admin operations pulse markdown (server-verified admin sessions only) */
  adminPulse?: string | null;
  timestamp: string;
  user: CebaUserInfo;
}

const SCOPED_BLOOM_KEY = "beeyield_linked_bloom_phenology_v1";
const SCOPED_SCENARIO_KEY = "beeyield_linked_pollination_scenario_v1";
const SCOPED_VARROA_KEY = "beeyield_varroa_pollination_gate_v1";
const SCOPED_FRAMESENSE_KEY = "beeyield_framesense_history_v1";

/**
 * Reads a user-scoped localStorage bridge record (`${baseKey}:${userId || "guest"}`).
 * Never leaks another user's unscoped record on shared cooperative tablets.
 */
export function readUserScopedBridgeRecord<T>(baseKey: string, userId?: string | null): T | null {
  if (typeof window === "undefined") return null;
  const scope = userId && String(userId).trim() ? String(userId).trim() : "guest";
  try {
    const scopedRaw = localStorage.getItem(`${baseKey}:${scope}`);
    if (scopedRaw) {
      return JSON.parse(scopedRaw) as T;
    }
    // Only fall back to legacy unscoped key if explicitly tagged with this exact userId.
    if (scope !== "guest") {
      const legacyRaw = localStorage.getItem(baseKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (parsed && typeof parsed === "object") {
          if (Array.isArray(parsed)) {
            const owned = parsed.filter((item: any) => item && item.userId === scope);
            return owned.length > 0 ? (owned as unknown as T) : null;
          }
          if ((parsed as any).userId === scope) {
            return parsed as T;
          }
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function readScopedLinkedBloom(userId?: string | null): LinkedBloomPhenology | null {
  if (!userId) return null;
  return readUserScopedBridgeRecord<LinkedBloomPhenology>(SCOPED_BLOOM_KEY, userId);
}

function readScopedLinkedPollination(userId?: string | null): LinkedPollinationScenario | null {
  if (!userId) return null;
  return readUserScopedBridgeRecord<LinkedPollinationScenario>(SCOPED_SCENARIO_KEY, userId);
}

function readScopedFrameSenseSummary(userId?: string | null): FrameSenseGateSummary {
  const empty: FrameSenseGateSummary = {
    inspectionCount: 0,
    latestHiveId: null,
    avgBroodAreaPct: null,
    avgReservesAreaPct: null,
    queenDetectedRatePct: null,
    eggsPresent: null,
    latestInspectedAt: null,
  };
  if (!userId) return empty;
  const records = readUserScopedBridgeRecord<any[]>(SCOPED_FRAMESENSE_KEY, userId);
  if (!Array.isArray(records) || records.length === 0) return empty;
  const recent = records.slice(0, 10);
  const avgBrood =
    recent.reduce((sum: number, r: any) => sum + (Number(r.broodAreaPct) || 0), 0) / recent.length;
  const avgReserves =
    recent.reduce((sum: number, r: any) => sum + (Number(r.reservesAreaPct) || 0), 0) / recent.length;
  const queenHits = recent.filter((r: any) => Boolean(r.queenDetected || r.eggsPresent)).length;
  const latest = recent[0];
  return {
    inspectionCount: records.length,
    latestHiveId: latest?.hiveId || null,
    avgBroodAreaPct: Number(avgBrood.toFixed(1)),
    avgReservesAreaPct: Number(avgReserves.toFixed(1)),
    queenDetectedRatePct: Math.round((queenHits / recent.length) * 100),
    eggsPresent: latest?.eggsPresent ?? null,
    latestInspectedAt: latest?.inspectedAt || null,
  };
}

function evaluateScopedColonyHealthGate(options: {
  userId?: string | null;
  iotBroodTempC?: number | null;
  iotDevicesSynced?: number;
  varroaOverridePct?: number | null;
}): ColonyHealthGateResult {
  const varroaSnap = options.userId
    ? readUserScopedBridgeRecord<VarroaGateSnapshot>(SCOPED_VARROA_KEY, options.userId)
    : null;
  const frameSense = readScopedFrameSenseSummary(options.userId);
  const varroaLoadPct = options.varroaOverridePct ?? varroaSnap?.currentLoadPct ?? 0.6;
  const varroaPeakPct = varroaSnap?.peakLoadPct ?? varroaLoadPct;
  const iotBroodTempC = options.iotBroodTempC ?? null;
  const iotDevicesSynced = options.iotDevicesSynced ?? 0;

  let varroaStatus: "safe" | "warning" | "critical" = "safe";
  let varroaFactor = 1.0;
  if (varroaLoadPct >= 3.0 || varroaPeakPct >= 4.0) {
    varroaStatus = "critical";
    varroaFactor = 0.52;
  } else if (varroaLoadPct >= 1.5 || varroaPeakPct >= 2.5) {
    varroaStatus = "warning";
    varroaFactor = 0.8;
  } else if (varroaLoadPct <= 1.0) {
    varroaFactor = 1.03;
  }

  let broodFactor = 1.0;
  if (frameSense.avgBroodAreaPct !== null) {
    if (frameSense.avgBroodAreaPct < 25) broodFactor = 0.72;
    else if (frameSense.avgBroodAreaPct < 40) broodFactor = 0.88;
    else if (frameSense.avgBroodAreaPct >= 55) broodFactor = 1.03;
  }

  let thermalFactor = 1.0;
  if (iotBroodTempC !== null) {
    if (iotBroodTempC < 32.0 || iotBroodTempC > 37.5) thermalFactor = 0.78;
    else if (iotBroodTempC < 33.5 || iotBroodTempC > 36.5) thermalFactor = 0.92;
  }

  const healthMultiplier = Number(
    Math.max(0.35, Math.min(1.05, varroaFactor * broodFactor * thermalFactor)).toFixed(2)
  );
  const effectiveForcePct = Math.round(healthMultiplier * 100);

  const actionItems: string[] = [];
  if (varroaStatus === "critical") {
    actionItems.push(
      `Varroa load (${varroaLoadPct.toFixed(1)}% / peak ${varroaPeakPct.toFixed(1)}%) exceeds 3.0% economic collapse threshold — run organic IPM treatment before customer dispatch.`
    );
  } else if (varroaStatus === "warning") {
    actionItems.push(
      `Varroa load (${varroaLoadPct.toFixed(1)}%) approaching 2.0% threshold — schedule Varroa Simulator IPM intervention prior to bloom.`
    );
  } else {
    actionItems.push(
      `Varroa load (${varroaLoadPct.toFixed(1)}%) within Grade-A customer pollination standard (<1.5%).`
    );
  }

  if (frameSense.inspectionCount === 0) {
    actionItems.push(
      "Log a FrameSense comb scan to certify capped brood area & queenright status for customer audit."
    );
  } else if ((frameSense.avgBroodAreaPct ?? 0) < 40) {
    actionItems.push(
      `FrameSense brood area (${frameSense.avgBroodAreaPct}%) is below 40% Grade-A benchmark — boost protein/forage or pair with stronger frames.`
    );
  } else {
    actionItems.push(
      `FrameSense verified ${frameSense.avgBroodAreaPct}% brood area across ${frameSense.inspectionCount} scan(s) (${frameSense.queenDetectedRatePct ?? 100}% queenright).`
    );
  }

  if (iotBroodTempC !== null && (iotBroodTempC < 33.0 || iotBroodTempC > 36.8)) {
    actionItems.push(
      `IoT brood core (${iotBroodTempC.toFixed(1)}°C) drifting from 34.5–35.5°C optimal band — inspect ventilation/shade.`
    );
  }

  let certificationGrade: ColonyHealthGateResult["certificationGrade"] = "GRADE_A_CERTIFIED";
  let gradeLabel = "Grade-A Certified Healthy for Customer Pollination";
  let customerGuaranteeNote =
    "Colonies meet BeeYield's healthy-bee pollination guarantee (<1.5% Varroa, healthy brood thermometry, verified comb strength).";

  if (varroaStatus === "critical" || healthMultiplier < 0.65) {
    certificationGrade = "HOLD_QUARANTINE";
    gradeLabel = "HOLD — Quarantine & Treat Before Customer Dispatch";
    customerGuaranteeNote =
      "Do not dispatch to customer farms until Varroa load and brood vitality return to Grade-A standards.";
  } else if (varroaStatus === "warning" || healthMultiplier < 0.9) {
    certificationGrade = "TREAT_BEFORE_DEPLOY";
    gradeLabel = "Watch — Verify FrameSense & Varroa IPM Before Dispatch";
    customerGuaranteeNote =
      "Moderate health drag detected; complete pre-bloom Varroa/FrameSense verification to deliver full pollination yield lift.";
  }

  return {
    certificationGrade,
    gradeLabel,
    healthMultiplier,
    effectiveForcePct,
    varroaLoadPct: Number(varroaLoadPct.toFixed(1)),
    varroaPeakPct: Number(varroaPeakPct.toFixed(1)),
    varroaStatus,
    frameSense,
    iotBroodTempC,
    iotDevicesSynced,
    customerGuaranteeNote,
    actionItems,
  };
}

// In-memory weather cache to prevent rate-limiting Open-Meteo
const weatherCache = new Map<string, { data: HiveWeatherSummary; cachedAt: number }>();
const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Formats an optional sensor value; absent readings render as N/A instead of an invented number. */
const nz = (v: number | null | undefined, unit = ""): string => (v === null || v === undefined ? "N/A" : `${v}${unit}`);

/**
 * Automatically detects the currently active user session across Supabase and local storage
 */
async function resolveActiveUser(
  explicitUser?: UserLike | null,
  explicitProfile?: ProfileLike | null
): Promise<{ user: UserLike | null; profile: ProfileLike | null }> {
  if (explicitUser || explicitProfile) {
    return { user: explicitUser || null, profile: explicitProfile || null };
  }

  // 1. Check window.localStorage for stored user
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem("beeyield_local_user");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.user || parsed?.profile) {
          return { user: parsed.user || null, profile: parsed.profile || null };
        }
      }
    } catch { }

    // 2. Check supabase auth tokens in localStorage
    try {
      const extraKeys = ["beeyield_user", "beeyield_auth_user", "supabase.auth.token"];
      for (const ek of extraKeys) {
        const raw = localStorage.getItem(ek);
        if (raw) {
          const parsed = JSON.parse(raw);
          const u = parsed?.user || parsed?.currentSession?.user || parsed;
          if (u?.id || u?.email) {
            return { user: u, profile: parsed?.profile || null };
          }
        }
      }

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith("sb-") && k.endsWith("-auth-token"))) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            const user = parsed?.user || parsed?.currentSession?.user;
            if (user) {
              return { user, profile: null };
            }
          }
        }
      }
    } catch { }
  }

  // 3. Check Supabase clients directly
  try {
    const { data } = await supabaseBeeYield.auth.getUser();
    if (data?.user) return { user: data.user, profile: null };
  } catch { }

  try {
    const { data } = await supabaseCEBA.auth.getUser();
    if (data?.user) return { user: data.user, profile: null };
  } catch { }

  try {
    const { data } = await supabaseShop.auth.getUser();
    if (data?.user) return { user: data.user, profile: null };
  } catch { }

  return { user: null, profile: null };
}

/**
 * Gathers and synthesizes live apicultural telemetry with strict user isolation:
 * - Timothy Nduva: Full 184 Langstroth hives in Kibwezi, exactly 843.0 kg harvests (423 batches 2020-2026)
 * - New User / Other User: Strictly their own records (never shows another user's data)
 */
export async function getCebaTelemetryContext(
  explicitUser?: UserLike | null,
  explicitProfile?: ProfileLike | null
): Promise<CebaTelemetryContext> {
  const nowIso = new Date().toISOString();

  // 1. Resolve user identity and authorization scope
  const { user: activeUser, profile: activeProfile } = await resolveActiveUser(explicitUser, explicitProfile);
  const isTimothy = isTimothyUser(activeUser, activeProfile);
  const isGuest = !isTimothy && !activeUser?.id;

  // 2. Fetch remote records from BeeYield service
  const [
    apiariesRes,
    hivesRes,
    harvestsRes,
    batchesRes,
    devicesRes,
    readingsRes,
  ] = await Promise.all([
    beeyieldService.getApiaries().catch(() => []),
    beeyieldService.getHives().catch(() => []),
    beeyieldService.getHarvests().catch(() => []),
    beeyieldService.getBatches().catch(() => []),
    beeyieldService.getDevices().catch(() => []),
    beeyieldService.getSensorReadings(undefined, 20).catch(() => []),
  ]);

  let apiaries: Apiary[] = [];
  let hives: Hive[] = [];
  let harvests: Harvest[] = [];
  let batches: (BatchView | PublicTraceabilityBatch)[] = [];

  if (!isGuest) {
    // Strictly load the signed-in user's live database records (zero hardcoded fallback data)
    apiaries = Array.isArray(apiariesRes) ? apiariesRes : [];
    hives = Array.isArray(hivesRes) ? hivesRes : [];
    harvests = Array.isArray(harvestsRes) ? harvestsRes : [];
    batches = Array.isArray(batchesRes) ? batchesRes : [];
  } else {
    // -------------------------------------------------------------
    // GUEST / UNAUTHENTICATED
    // -------------------------------------------------------------
    apiaries = [];
    hives = [];
    harvests = [];
    batches = [];
  }

  // 3. User metadata & summary calculations
  const totalYieldKg = harvests.reduce((acc, h) => acc + (Number(h.quantity_kg) || 0), 0);
  const activeHivesCount = hives.filter((h) => h.status !== "inactive" && h.status !== "dormant" && h.status !== "STANDBY").length;

  const resolvedName = isTimothy
    ? "Timothy Nduva"
    : (getAuthenticatedUserName(activeUser, activeProfile) || activeUser?.email?.split("@")[0] || (isGuest ? "Guest Beekeeper" : "Beekeeper"));

  const userInfo: CebaUserInfo = {
    id: activeUser?.id ?? undefined,
    email: activeUser?.email || (isTimothy ? "info@beeyield.com" : undefined),
    name: resolvedName,
    isTimothy,
    isGuest,
    totalHives: hives.length,
    activeHives: activeHivesCount,
    totalYieldKg: Number(totalYieldKg.toFixed(2)),
    totalBatches: batches.length || harvests.length,
  };

  // 4. Resolve outside weather for each apiary that has real coordinates.
  //    If a live lookup fails the apiary is omitted — no placeholder weather is invented.
  const weatherByApiary: Record<string, HiveWeatherSummary> = {};
  let primaryLiveWeather: LiveWeatherData | null = null;
  let primaryApiaryForHourly: Apiary | null = null;
  for (const apiary of apiaries) {
    const rawLat = apiary.latitude ?? (apiary as any).lat;
    const rawLon = apiary.longitude ?? (apiary as any).lng;
    const lat = typeof rawLat === "number" ? rawLat : rawLat !== null && rawLat !== undefined && String(rawLat).trim() !== "" ? Number(rawLat) : NaN;
    const lon = typeof rawLon === "number" ? rawLon : rawLon !== null && rawLon !== undefined && String(rawLon).trim() !== "" ? Number(rawLon) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (!primaryApiaryForHourly) primaryApiaryForHourly = { ...apiary, latitude: lat, longitude: lon };
    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const cached = weatherCache.get(cacheKey);

    if (cached && Date.now() - cached.cachedAt < WEATHER_CACHE_TTL_MS) {
      weatherByApiary[apiary.id] = cached.data;
      if (!primaryLiveWeather) {
        try {
          primaryLiveWeather = await fetchLiveWeather(lat, lon);
        } catch {
          // ignore
        }
      }
      continue;
    }

    try {
      const live = await fetchLiveWeather(lat, lon);
      if (!primaryLiveWeather) primaryLiveWeather = live;
      const summary = evaluateFlightWeather(apiary.id, apiary.name, lat, lon, live);
      weatherCache.set(cacheKey, { data: summary, cachedAt: Date.now() });
      weatherByApiary[apiary.id] = summary;
    } catch {
      // Live weather unavailable for this apiary right now.
    }
  }

  // 5. IoT Sensor Telemetry & Hardware Nodes — real readings only; missing values stay null.
  const syncedDevices: SyncedDeviceMetric[] = [];
  if (!isGuest) {
    const userHiveIds = new Set(hives.map((h) => h.id));
    const userHiveCodes = new Set(hives.map((h) => (h.hive_code || "").toLowerCase()));

    // 1. Paired Apisense hardware from apisenseSyncManager
    try {
      const pairedApisense = apisenseSyncManager.getAllDevices();
      if (Array.isArray(pairedApisense)) {
        pairedApisense.forEach((d: any) => {
          const dHiveId = d.hiveId || d.hive_id;
          const dHiveCode = d.hiveCode || d.hive_code;
          const dSerial = d.serial || d.serial_number;
          // Known demo/test unit that is not part of the founder's fleet.
          if (isTimothy && String(dSerial || "") === "H26110038001") return;
          const isLinkedToUser =
            !dHiveId ||
            userHiveIds.has(dHiveId) ||
            userHiveCodes.has((dHiveCode || "").toLowerCase()) ||
            hives.length === 0;

          if (isLinkedToUser && !syncedDevices.some((s) => s.serial === dSerial)) {
            syncedDevices.push({
              serial: dSerial,
              name: d.name || d.device_name || `Apisense IoT Device ${dSerial}`,
              hiveId: dHiveId,
              hiveCode: dHiveCode || hives.find((h) => h.id === dHiveId)?.hive_code || "Assigned",
              syncStatus: d.syncStatus || d.sync_status || "unknown",
              connectionType: d.connectionType || d.connection_type || "unknown",
              batteryPct: d.batteryPct ?? d.battery_percentage ?? null,
              rssiDbm: d.rssiDbm ?? d.rssi_dbm ?? null,
              broodTempC: d.telemetry?.broodTemperatureC ?? d.raw_telemetry?.broodTemperatureC ?? null,
              internalHumidityPct: d.telemetry?.internalHumidityPct ?? d.raw_telemetry?.internalHumidityPct ?? null,
              hiveWeightKg: d.telemetry?.hiveWeightKg ?? d.raw_telemetry?.hiveWeightKg ?? null,
              acousticHz: d.telemetry?.dominantAcousticHz ?? d.raw_telemetry?.dominantAcousticHz ?? null,
              pressureHpa: d.telemetry?.pressureHpa ?? d.raw_telemetry?.pressureHpa ?? d.raw_telemetry?.pressure_hpa ?? undefined,
              acousticVerdict: d.telemetry?.acousticDiagnosticVerdict || d.raw_telemetry?.acousticDiagnosticVerdict || null,
              lastReport: d.lastSyncTime || d.last_report || d.last_measurement || null,
            });
          }
        });
      }
    } catch { }

    // 2. Database IoT devices from /iot/devices
    if (Array.isArray(devicesRes) && devicesRes.length > 0) {
      devicesRes.forEach((d: any) => {
        const serial = d.device_code || d.serial_number || d.serial || d.id;
        if (!syncedDevices.some((s) => s.serial === serial)) {
          const matchingReading = (Array.isArray(readingsRes) ? readingsRes : []).find(
            (r: any) => r.hive_id === d.hive_id || r.device_id === d.id
          );
          syncedDevices.push({
            serial,
            name: d.device_name || d.name || `Apisense IoT Device ${serial}`,
            hiveId: d.hive_id,
            hiveCode: d.hive_code || hives.find((h) => h.id === d.hive_id)?.hive_code || "Assigned",
            syncStatus: d.status || "unknown",
            connectionType: d.connection_type || "unknown",
            batteryPct: d.battery_level ?? null,
            rssiDbm: d.rssi ?? null,
            broodTempC: matchingReading?.temperature ?? d.temp_c ?? null,
            internalHumidityPct: matchingReading?.humidity ?? d.humidity_pct ?? null,
            hiveWeightKg: matchingReading?.weight ?? d.weight_kg ?? null,
            acousticHz: (matchingReading as any)?.acoustics?.frequency ?? (matchingReading?.readings as any)?.dominant_frequency_hz ?? null,
            pressureHpa: (matchingReading as any)?.pressure ?? (matchingReading as any)?.pressure_hpa ?? (matchingReading?.readings as any)?.pressure_hpa ?? d.pressure_hpa ?? undefined,
            acousticVerdict: (matchingReading as any)?.acoustics?.status || (matchingReading?.readings as any)?.acoustic_verdict || null,
            lastReport: (matchingReading as any)?.recorded_at || matchingReading?.timestamp || d.last_ping || d.last_seen || null,
          });
        }
      });
    }

    // 3. Hives flagged as sensor-equipped but without a paired device record: list them with
    //    whatever the hive record itself carries; unknown values stay null.
    hives.forEach((h) => {
      if (h.has_sensors && !syncedDevices.some((s) => s.hiveId === h.id || s.hiveCode === h.hive_code)) {
        syncedDevices.push({
          serial: `SEN-${h.hive_code || h.id.slice(0, 6)}`,
          name: `Sentinel Sensor (${h.hive_code})`,
          hiveId: h.id,
          hiveCode: h.hive_code,
          syncStatus: "unknown",
          connectionType: "unknown",
          batteryPct: null,
          rssiDbm: null,
          broodTempC: h.latest_temp ?? null,
          internalHumidityPct: h.latest_humidity ?? null,
          hiveWeightKg: h.latest_weight ?? null,
          acousticHz: null,
          acousticVerdict: null,
          lastReport: null,
        });
      }
    });
  }

  // 6. Sensor reading snapshots
  let latestReadings: SensorReading[] = Array.isArray(readingsRes) ? readingsRes : [];
  if (!latestReadings.length && isTimothy) {
    const cachedSnap = offlineTelemetry.getSnapshot<SensorReading[]>("sensor_readings_all_50_anon");
    if (cachedSnap.isAvailable && cachedSnap.data) {
      latestReadings = cachedSnap.data;
    }
  }

  // 7. Customer-scoped Forage Zones (strictly isolated per user + auto-synced from user's apiaries)
  let forageZones: SyncedForageZoneRecord[] = [];
  if (!isGuest && typeof window !== "undefined") {
    try {
      const fzKey = getCustomerForageZonesStorageKey(activeUser?.id, null);
      const rawFz = localStorage.getItem(fzKey);
      const parsedFz: SyncedForageZoneRecord[] = rawFz ? JSON.parse(rawFz) : [];
      const ownedFz = Array.isArray(parsedFz)
        ? parsedFz.filter((z) => !activeUser?.id || !z.user_id || z.user_id === activeUser.id)
        : [];
      forageZones = ensureApiaryForageZones(
        apiaries.map((a: any) => ({
          id: a.id,
          name: a.name,
          location_name: a.location_name || a.location || null,
          forage_type: a.forage_type || a.primary_forage || null,
          latitude: a.latitude ?? null,
          longitude: a.longitude ?? null,
        })),
        ownedFz,
        activeUser?.id,
        null
      );
    } catch {
      forageZones = [];
    }
  }

  // 8. Compute per-hive IoT deltas (Temp, Humidity, Pressure, Weight & WCRAW g/day) + Anomalies
  const sensorDeltas = computeSensorDeltas(latestReadings, hives);
  const anomalies = detectTelemetryAnomalies(syncedDevices, hives, sensorDeltas, weatherByApiary);

  // 9. Load strictly THIS authenticated user's trailing 30-day daily data-point reports (Supabase + local)
  const dailyMap = new Map<string, StoredUserDailyReport>();
  const localDaily = getStoredUserDailyReports(userInfo.id || userInfo.email);
  for (const r of localDaily) {
    dailyMap.set(`${r.report_date}::${r.apiary_id}`, r);
  }
  if (!userInfo.isGuest && userInfo.id) {
    try {
      const sbAny = supabaseBeeYield as any;
      if (sbAny && typeof sbAny.from === "function") {
        const { data: sbReports } = await sbAny
          .from("user_daily_reports")
          .select("*")
          .eq("user_id", userInfo.id)
          .order("report_date", { ascending: false })
          .limit(30);
        if (Array.isArray(sbReports)) {
          for (const r of sbReports) {
            const hrs = Number(r.hourly_points_count || 0);
            const avgVars = r.satellite_status === "valid" ? 48 : 39;
            const key = `${r.report_date}::${r.apiary_id || r.apiary_name || "default"}`;
            if (!dailyMap.has(key)) {
              dailyMap.set(key, {
                id: String(r.id || key),
                user_id: String(r.user_id),
                user_email: userInfo.email,
                apiary_id: String(r.apiary_id || "default"),
                apiary_name: String(r.apiary_name || "Apiary"),
                report_date: String(r.report_date),
                latitude: Number(r.latitude || 0),
                longitude: Number(r.longitude || 0),
                hives_tracked: Number(r.hives_tracked || 0),
                hourly_points_count: hrs,
                daily_datapoints_total: hrs * avgVars,
                avg_variables_per_hour: avgVars,
                min_temp_c: Number(r.min_temp_c ?? 0),
                max_temp_c: Number(r.max_temp_c ?? 0),
                optimal_flight_hours: Number(r.optimal_flight_hours ?? 0),
                rain_mm: Number(r.rain_mm ?? 0),
                max_wind_kph: r.max_wind_kph != null ? Number(r.max_wind_kph) : null,
                gdd: r.gdd != null ? Number(r.gdd) : null,
                et0_mm: r.et0_mm != null ? Number(r.et0_mm) : null,
                water_balance_mm: r.water_balance_mm != null ? Number(r.water_balance_mm) : null,
                avg_vpd_kpa: r.avg_vpd_kpa != null ? Number(r.avg_vpd_kpa) : null,
                soil_moisture_pct: r.soil_moisture_pct != null ? Number(r.soil_moisture_pct) : null,
                satellite_status: String(r.satellite_status || "awaiting_cdse_credentials"),
                ndvi_forage_1500m: r.ndvi_forage_1500m != null ? Number(r.ndvi_forage_1500m) : null,
                forage_dearth_risk: (r.forage_dearth_risk as "low" | "moderate" | "high") || "low",
                summary_text: String(r.summary_text || ""),
                ceba_training_synced: true,
                updated_at: String(r.updated_at || nowIso),
              });
            }
          }
        }
      }
    } catch {
      // graceful fallback to local reports
    }
  }
  const userDailyReports = Array.from(dailyMap.values()).sort((a, b) =>
    (b.report_date || "").localeCompare(a.report_date || "")
  );

  // 10. Build strictly THIS user's 24-hour live per-hour data points (00:00–23:00)
  //     using live weather + cached Copernicus Sentinel-2 L2A satellite forage
  let userHourlyDataPoints: HourlyHiveDataPoint[] = [];
  if (!isGuest) {
    const fallbackReport = userDailyReports[0];
    const targetLat = primaryApiaryForHourly?.latitude ?? (fallbackReport && Number.isFinite(fallbackReport.latitude) ? fallbackReport.latitude : null);
    const targetLon = primaryApiaryForHourly?.longitude ?? (fallbackReport && Number.isFinite(fallbackReport.longitude) ? fallbackReport.longitude : null);
    const targetApiaryId = primaryApiaryForHourly?.id || fallbackReport?.apiary_id || "primary";
    if (targetLat !== null && targetLon !== null) {
      try {
        const liveW = primaryLiveWeather || (await fetchLiveWeather(targetLat, targetLon).catch(() => null));
        if (liveW) {
          const forage = await fetchHiveSatelliteForage(targetLat, targetLon).catch(() => null);
          const repHive =
            hives.find((h) => h.apiary_id === targetApiaryId) ||
            hives[0] ||
            { id: "rep-hive-1", hive_code: "Hive 1" };
          userHourlyDataPoints = buildUserHourlyHiveDataPoints({
            userId: userInfo.id || userInfo.email || "user",
            apiaryId: targetApiaryId,
            hives: [{ id: repHive.id, name: repHive.hive_code || (repHive as any).name || "Hive 1", hive_code: repHive.hive_code }],
            latitude: targetLat,
            longitude: targetLon,
            weather: liveW,
            forage,
          });
        }
      } catch {
        userHourlyDataPoints = [];
      }
    }
  }

  // 11. Fetch latest 5 user-scoped sound_analyses, image_analyses, and physical inspections (P1-04)
  let recentSoundAnalyses: CebaSoundAnalysisSummary[] = [];
  let recentVisionAnalyses: CebaVisionAnalysisSummary[] = [];
  let recentInspections: CebaInspectionSummary[] = [];
  if (!isGuest && userInfo.id) {
    const sbAny = supabaseBeeYield as any;
    const [soundRes, visionRes, inspRes] = await Promise.all([
      sbAny && typeof sbAny.from === "function"
        ? sbAny
            .from("sound_analyses")
            .select("id,hive_label,recorded_at,health_state,health_confidence,piping_detected,notes,user_id")
            .eq("user_id", userInfo.id)
            .order("recorded_at", { ascending: false })
            .limit(5)
            .then((r: any) => (Array.isArray(r?.data) ? r.data : []))
            .catch(() => [])
        : Promise.resolve([]),
      sbAny && typeof sbAny.from === "function"
        ? sbAny
            .from("image_analyses")
            .select("id,hive_id,analysis_type,bee_count,pest_count,health_score,health_status,overall_confidence,disease_indicators,recommendations,created_at,user_id")
            .eq("user_id", userInfo.id)
            .order("created_at", { ascending: false })
            .limit(5)
            .then((r: any) => (Array.isArray(r?.data) ? r.data : []))
            .catch(() => [])
        : Promise.resolve([]),
      beeyieldService.getInspections().catch(() => []),
    ]);

    recentSoundAnalyses = soundRes
      .filter((s: any) => s && (!s.user_id || s.user_id === userInfo.id))
      .slice(0, 5)
      .map((s: any) => ({
        id: String(s.id || ""),
        hive_label: String(s.hive_label || "Hive"),
        recorded_at: String(s.recorded_at || nowIso),
        health_state: s.health_state ?? null,
        health_confidence: typeof s.health_confidence === "number" ? s.health_confidence : null,
        piping_detected: Boolean(s.piping_detected),
        notes: s.notes ?? null,
      }));

    recentVisionAnalyses = visionRes
      .filter((v: any) => v && (!v.user_id || v.user_id === userInfo.id))
      .slice(0, 5)
      .map((v: any) => ({
        id: String(v.id || ""),
        hive_id: v.hive_id ?? null,
        analysis_type: v.analysis_type ?? null,
        bee_count: typeof v.bee_count === "number" ? v.bee_count : null,
        pest_count: typeof v.pest_count === "number" ? v.pest_count : null,
        health_score: typeof v.health_score === "number" ? v.health_score : null,
        health_status: v.health_status ?? null,
        overall_confidence: typeof v.overall_confidence === "number" ? Number(v.overall_confidence) : null,
        disease_indicators: Array.isArray(v.disease_indicators) ? v.disease_indicators : [],
        recommendations: Array.isArray(v.recommendations) ? v.recommendations : [],
        created_at: String(v.created_at || nowIso),
      }));

    const sortedInsp = (Array.isArray(inspRes) ? inspRes : [])
      .filter((ins: any) => ins && (!ins.user_id || ins.user_id === userInfo.id))
      .sort((a: any, b: any) => {
        const da = Date.parse(String(a.inspection_date || a.date || a.created_at || "")) || 0;
        const db = Date.parse(String(b.inspection_date || b.date || b.created_at || "")) || 0;
        return db - da;
      });
    recentInspections = sortedInsp.slice(0, 5).map((ins: any) => ({
      id: String(ins.id || ""),
      hive_id: ins.hive_id ?? null,
      hive_code: hives.find((h) => h.id === ins.hive_id)?.hive_code ?? ins.hive_code ?? null,
      inspection_date: String(ins.inspection_date || ins.date || ins.created_at || ""),
      health_status: ins.health_status ?? null,
      health_rating: typeof ins.health_rating === "number" ? ins.health_rating : null,
      queen_seen: typeof ins.queen_seen === "boolean" ? ins.queen_seen : null,
      eggs_seen: typeof ins.eggs_seen === "boolean" ? ins.eggs_seen : null,
      queen_cells_seen: typeof ins.queen_cells_seen === "boolean" ? ins.queen_cells_seen : null,
      varroa_mite_count: typeof ins.varroa_mite_count === "number" ? ins.varroa_mite_count : null,
      brood_pattern: ins.brood_pattern ?? null,
      notes: ins.notes ?? null,
    }));
  }

  const scopedBloom = !isGuest ? readScopedLinkedBloom(userInfo.id) : null;
  const scopedScenario = !isGuest ? readScopedLinkedPollination(userInfo.id) : null;
  const firstWeatherSummary = Object.values(weatherByApiary)[0];
  const scopedHealthGate = !isGuest
    ? evaluateScopedColonyHealthGate({
        userId: userInfo.id,
        iotBroodTempC: syncedDevices.find((d) => d.broodTempC !== null)?.broodTempC ?? null,
        iotDevicesSynced: syncedDevices.length,
      })
    : null;
  const scopedDailyTrainedProfile = !isGuest
    ? buildCebaTrainedPollinationProfile({
        userId: userInfo.id || userInfo.email,
        apiaryName: apiaries[0]?.name || firstWeatherSummary?.apiaryName,
        latitude: firstWeatherSummary?.latitude ?? null,
        longitude: firstWeatherSummary?.longitude ?? null,
        hivesCount: hives.length,
        weather: primaryLiveWeather,
        sensorsConnected: syncedDevices.length > 0,
      })
    : null;

  return {
    hives,
    apiaries,
    harvests,
    batches,
    weatherByApiary,
    syncedDevices,
    latestReadings,
    forageZones,
    sensorDeltas,
    anomalies,
    bloomPhenology: scopedBloom,
    pollinationScenario: scopedScenario,
    userDailyReports,
    userHourlyDataPoints,
    recentSoundAnalyses,
    recentVisionAnalyses,
    recentInspections,
    dailyTrainedProfile: scopedDailyTrainedProfile,
    healthGate: scopedHealthGate,
    timestamp: nowIso,
    user: userInfo,
  };
}

function computeSensorDeltas(readings: SensorReading[], hives: Hive[]): CebaSensorDelta[] {
  if (!readings.length) return [];
  const byHive = new Map<string, SensorReading[]>();
  for (const r of readings) {
    const key = r.hive_id || (r as any).device_id || "unknown";
    if (!byHive.has(key)) byHive.set(key, []);
    byHive.get(key)!.push(r);
  }

  const deltas: CebaSensorDelta[] = [];
  for (const [hiveId, list] of byHive.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => {
      const ta = Date.parse((a as any).recorded_at || a.timestamp || "") || 0;
      const tb = Date.parse((b as any).recorded_at || b.timestamp || "") || 0;
      return ta - tb;
    });
    const oldest = sorted[0];
    const newest = sorted[sorted.length - 1];
    const tOld = Date.parse((oldest as any).recorded_at || oldest.timestamp || "") || 0;
    const tNew = Date.parse((newest as any).recorded_at || newest.timestamp || "") || 0;
    const windowHours = Math.max(0.5, Number(((tNew - tOld) / 3_600_000).toFixed(1)));

    const num = (v: any): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const oldTemp = num(oldest.temperature);
    const newTemp = num(newest.temperature);
    const oldHum = num(oldest.humidity);
    const newHum = num(newest.humidity);
    const oldPres = num((oldest as any).pressure ?? (oldest as any).pressure_hpa ?? (oldest.readings as any)?.pressure_hpa);
    const newPres = num((newest as any).pressure ?? (newest as any).pressure_hpa ?? (newest.readings as any)?.pressure_hpa);
    const oldWt = num(oldest.weight);
    const newWt = num(newest.weight);

    const weightDeltaKg = oldWt !== null && newWt !== null ? Number((newWt - oldWt).toFixed(2)) : null;
    const wcrawGPerDay =
      weightDeltaKg !== null && windowHours >= 1
        ? Math.round((weightDeltaKg * 1000 * 24) / windowHours)
        : null;

    const hiveCode = hives.find((h) => h.id === hiveId)?.hive_code || hiveId.slice(0, 10);
    deltas.push({
      hiveId,
      hiveCode,
      tempDeltaC: oldTemp !== null && newTemp !== null ? Number((newTemp - oldTemp).toFixed(2)) : null,
      humidityDeltaPct: oldHum !== null && newHum !== null ? Number((newHum - oldHum).toFixed(1)) : null,
      pressureDeltaHpa: oldPres !== null && newPres !== null ? Number((newPres - oldPres).toFixed(1)) : null,
      weightDeltaKg,
      wcrawGPerDay,
      windowHours,
      sampleCount: sorted.length,
    });
  }
  return deltas;
}

function detectTelemetryAnomalies(
  devices: SyncedDeviceMetric[],
  hives: Hive[],
  deltas: CebaSensorDelta[],
  weatherByApiary: Record<string, HiveWeatherSummary>
): CebaTelemetryAnomaly[] {
  const anomalies: CebaTelemetryAnomaly[] = [];

  for (const d of devices) {
    const label = d.hiveCode || d.name || d.serial;
    if (d.broodTempC !== null) {
      if (d.broodTempC >= 37.0) {
        anomalies.push({
          severity: "critical",
          category: "thermal",
          target: label,
          metric: `${d.broodTempC}°C`,
          summary: `Brood nest overheating (${d.broodTempC}°C >= 37.0°C threshold).`,
          recommendedAction: "Provide immediate canopy shade, top ventilation, and a clean water trough within 20 m.",
        });
      } else if (d.broodTempC <= 32.0) {
        anomalies.push({
          severity: "critical",
          category: "thermal",
          target: label,
          metric: `${d.broodTempC}°C`,
          summary: `Chilled brood / thermoregulation drop (${d.broodTempC}°C <= 32.0°C).`,
          recommendedAction: "Check queenrightness and brood cluster size; reduce entrance width and avoid opening during cool hours.",
        });
      }
    }

    if (d.internalHumidityPct !== null) {
      if (d.internalHumidityPct > 75) {
        anomalies.push({
          severity: "warning",
          category: "humidity",
          target: label,
          metric: `${d.internalHumidityPct}% RH`,
          summary: `High internal hive humidity (${d.internalHumidityPct}% > 75%): chalkbrood & honey fermentation risk.`,
          recommendedAction: "Improve top ventilation and delay honey extraction until moisture drops below 18.5% on refractometer.",
        });
      } else if (d.internalHumidityPct < 40) {
        anomalies.push({
          severity: "warning",
          category: "humidity",
          target: label,
          metric: `${d.internalHumidityPct}% RH`,
          summary: `Low brood-nest humidity (${d.internalHumidityPct}% < 40%): egg/larval desiccation risk.`,
          recommendedAction: "Supply shaded clean water nearby to assist colony evaporative humidity regulation.",
        });
      }
    }

    if (d.acousticHz !== null) {
      if (d.acousticHz >= 450) {
        anomalies.push({
          severity: "critical",
          category: "acoustic",
          target: label,
          metric: `${d.acousticHz} Hz`,
          summary: `Ferrari prime swarm acoustic band (${d.acousticHz} Hz in 500-600 Hz zone).`,
          recommendedAction: "Inspect immediately for charged swarm cells, split colony or stage a bait hive nearby.",
        });
      } else if (d.acousticHz >= 270) {
        anomalies.push({
          severity: "warning",
          category: "acoustic",
          target: label,
          metric: `${d.acousticHz} Hz`,
          summary: `Elevated hive agitation frequency (${d.acousticHz} Hz >= 270 Hz).`,
          recommendedAction: "Inspect for robbing, safari ants (siafu), honey badger disturbance, or queenlessness.",
        });
      }
    }

    if (d.batteryPct !== null && d.batteryPct < 20) {
      anomalies.push({
        severity: "warning",
        category: "hardware",
        target: label,
        metric: `${d.batteryPct}% battery`,
        summary: `Low IoT sensor battery (${d.batteryPct}%) on ${d.serial}.`,
        recommendedAction: "Check solar panel angle/shade or recharge node battery before telemetry drops offline.",
      });
    }
  }

  for (const dl of deltas) {
    if (dl.weightDeltaKg !== null && dl.weightDeltaKg <= -1.0) {
      anomalies.push({
        severity: "critical",
        category: "weight",
        target: dl.hiveCode,
        metric: `${dl.weightDeltaKg} kg / ${dl.windowHours}h`,
        summary: `Sudden hive weight drop (${dl.weightDeltaKg} kg): swarm departure, robbing, or physical disturbance.`,
        recommendedAction: "Cross-check acoustics & inspect stand immediately for swarm cluster or robbing.",
      });
    } else if (dl.wcrawGPerDay !== null && dl.wcrawGPerDay <= -80) {
      anomalies.push({
        severity: "warning",
        category: "weight",
        target: dl.hiveCode,
        metric: `${dl.wcrawGPerDay} g/day`,
        summary: `Negative WCRAW weight trend (${dl.wcrawGPerDay} g/day): active dearth store depletion.`,
        recommendedAction: "Check food arc (<4 kg stores -> feed 2:1 sugar syrup at dusk to prevent A. m. scutellata absconding).",
      });
    } else if (dl.wcrawGPerDay !== null && dl.wcrawGPerDay >= 400) {
      anomalies.push({
        severity: "info",
        category: "harvest",
        target: dl.hiveCode,
        metric: `+${dl.wcrawGPerDay} g/day`,
        summary: `Strong nectar flow surge (+${dl.wcrawGPerDay} g/day) detected on hive scale.`,
        recommendedAction: "Add honey super before brood nest becomes honey-bound; plan harvest when >=75-85% capped & <18.5% moisture.",
      });
    }

    if (dl.tempDeltaC !== null && dl.tempDeltaC <= -1.5) {
      anomalies.push({
        severity: "warning",
        category: "thermal",
        target: dl.hiveCode,
        metric: `${dl.tempDeltaC}°C / ${dl.windowHours}h`,
        summary: `Sharp brood temperature drop (${dl.tempDeltaC}°C): possible Ferrari pre-swarm dip or brood chill.`,
        recommendedAction: "Corroborate with acoustic band and hive weight trend.",
      });
    }
  }

  for (const w of Object.values(weatherByApiary)) {
    if (w.pressureTrend === "rapid_drop" || (w.pressureDelta3hHpa !== undefined && w.pressureDelta3hHpa <= -3.0)) {
      anomalies.push({
        severity: "warning",
        category: "pressure",
        target: w.apiaryName,
        metric: `${w.pressureHpa ?? "?"} hPa (${w.pressureDelta3hHpa} hPa/3h)`,
        summary: `Rapid barometric pressure drop at ${w.apiaryName}: incoming storm rush & imminent foraging lockdown.`,
        recommendedAction: "Delay hive inspections, honey harvesting, and queen manipulations until pressure stabilizes.",
      });
    }
    if (w.outsideTemp >= 36) {
      anomalies.push({
        severity: "warning",
        category: "weather",
        target: w.apiaryName,
        metric: `${w.outsideTemp}°C ambient`,
        summary: `High ambient heat (${w.outsideTemp}°C) triggering water-cooling diversion & reduced pollination visits.`,
        recommendedAction: "Verify shaded hive stands and refill clean apiary water stations.",
      });
    }
    if (w.flightViability === "grounded") {
      anomalies.push({
        severity: "warning",
        category: "weather",
        target: w.apiaryName,
        metric: `${w.conditionText}, ${w.outsideWind} km/h`,
        summary: `Foraging grounded at ${w.apiaryName}: ${w.flightViabilityReason}`,
        recommendedAction: "Expect zero pollination visits today; watch for swarm burst on the first warm high-pressure day after rain.",
      });
    }
  }

  for (const h of hives) {
    if (devices.some((d) => d.hiveId === h.id)) continue;
    if (typeof h.latest_temp === "number" && (h.latest_temp >= 37.0 || h.latest_temp <= 32.0)) {
      anomalies.push({
        severity: "warning",
        category: "thermal",
        target: h.hive_code,
        metric: `${h.latest_temp}°C`,
        summary: `Hive ${h.hive_code} internal temperature outside 32–37°C brood envelope.`,
        recommendedAction: "Inspect brood nest thermoregulation and ventilation.",
      });
    }
  }

  return anomalies;
}

/**
 * Assesses weather conditions for honeybee foraging viability
 */
function evaluateFlightWeather(
  apiaryId: string,
  apiaryName: string,
  lat: number,
  lon: number,
  live: LiveWeatherData
): HiveWeatherSummary {
  const temp = live.currentTemp;
  const wind = live.currentWind;
  const humidity = live.currentHumidity;
  const condition = live.conditionText;

  let viability: "optimal" | "moderate" | "restricted" | "grounded" = "optimal";
  let reason = "Ideal flight temperature (>18°C) and calm wind (<15 km/h).";

  if (temp < 10 || wind > 35 || condition.toLowerCase().includes("rain") || condition.toLowerCase().includes("thunder")) {
    viability = "grounded";
    reason = `Adverse flight weather: ${condition} with ${temp}°C and ${wind} km/h wind limits bees to inside hive cluster.`;
  } else if (temp < 15 || wind > 25) {
    viability = "restricted";
    reason = `Chilly/gusty conditions (${temp}°C, ${wind} km/h wind). Foraging restricted to <400m perimeter.`;
  } else if (temp > 38 || humidity < 20 || wind > 18) {
    viability = "moderate";
    reason = `Moderate thermal stress (${temp}°C) or wind (${wind} km/h). Increased water-forager activity expected.`;
  }

  const pressureHpa = live.currentPressureHpa;
  const pressureDelta3hHpa = live.pressureDelta3hHpa;
  const pressureTrend = live.pressureTrend;
  const precipMm = live.currentPrecipMm;
  const next24hRainMm = live.next24hRainMm;
  const tempSwingC = Number((live.todayMax - live.todayMin).toFixed(1));

  let nectarBrixOutlook = "Optimal 30–50% Brix nectar window (balanced uptake & evaporation).";
  if ((precipMm ?? 0) > 0.5 || humidity >= 82) {
    nectarBrixOutlook = "High RH / rain dilutes floral nectar (<25% Brix) & slows honey ripening (>19% moisture risk).";
  } else if (temp >= 35 && humidity <= 32) {
    nectarBrixOutlook = "Hot/dry evaporation concentrates nectar (>60% Brix viscous); bees prioritize water collection.";
  } else if (humidity >= 60 && temp >= 18 && temp <= 26) {
    nectarBrixOutlook = "Ideal morning pollen adherence & moderate-high nectar secretion window.";
  }

  if (pressureTrend === "rapid_drop") {
    reason += ` Rapid barometric drop (${pressureDelta3hHpa} hPa/3h) signals incoming storm rush & flight lockdown.`;
  }

  return {
    apiaryId,
    apiaryName,
    latitude: lat,
    longitude: lon,
    outsideTemp: temp,
    outsideHumidity: humidity,
    outsideWind: wind,
    pressureHpa,
    pressureDelta3hHpa,
    pressureTrend,
    precipMm,
    next24hRainMm,
    tempSwingC,
    nectarBrixOutlook,
    conditionText: condition,
    todayMin: live.todayMin,
    todayMax: live.todayMax,
    flightViability: viability,
    flightViabilityReason: reason,
  };
}

/**
 * Builds the comprehensive prompt context string to prepend to user queries,
 * enforcing strict user data isolation and personalization.
 */
/** Returns a bounded telemetry payload safe to send over HTTP to LLM endpoints. */
export function compactCebaTelemetryContext(ctx: CebaTelemetryContext): CebaTelemetryContext {
  return {
    ...ctx,
    hives: ctx.hives.slice(0, 15),
    harvests: ctx.harvests.slice(0, 10),
    batches: ctx.batches.slice(0, 10),
    latestReadings: ctx.latestReadings.slice(0, 15),
    forageZones: (ctx.forageZones || []).slice(0, 12),
    sensorDeltas: (ctx.sensorDeltas || []).slice(0, 15),
    anomalies: (ctx.anomalies || []).slice(0, 15),
    userDailyReports: (ctx.userDailyReports || []).slice(0, 7),
    userHourlyDataPoints: (ctx.userHourlyDataPoints || []).slice(0, 24),
    recentSoundAnalyses: (ctx.recentSoundAnalyses || []).slice(0, 5),
    recentVisionAnalyses: (ctx.recentVisionAnalyses || []).slice(0, 5),
    recentInspections: (ctx.recentInspections || []).slice(0, 5),
    dailyTrainedProfile: ctx.dailyTrainedProfile ?? null,
    healthGate: ctx.healthGate ?? null,
    beeVisionReport: ctx.beeVisionReport ?? null,
    beeSoundReport: ctx.beeSoundReport ?? null,
    adminPulse: ctx.adminPulse ?? null,
  };
}

export function buildCebaContextPrompt(ctx: CebaTelemetryContext, query?: string): string {
  const { user } = ctx;
  const ragBlock = buildScientificRagContext(query);

  // -------------------------------------------------------------
  // PROMPT FOR NEW USER / OTHER USER: STRICT DATA ISOLATION
  // -------------------------------------------------------------
  if (!user.isGuest) {
    const shownHives = ctx.hives.slice(0, 15);
    const userHives = shownHives.map((h) => {
      const apiaryName = ctx.apiaries.find((a) => a.id === h.apiary_id)?.name || h.apiary_name || "Primary Apiary";
      return `• **${h.hive_code}** (${apiaryName}): Architecture: ${h.hive_type || "Langstroth"} | Status: ${h.status || "active"} | Frames: ${h.frame_count || 10} (${h.brood_frames || 0} brood) | Sensors: ${h.has_sensors ? "Installed" : "None"} | Internal Temp: ${h.latest_temp ?? "N/A"}°C | Humidity: ${h.latest_humidity ?? "N/A"}% | Weight: ${h.latest_weight ?? "N/A"} kg`;
    }).join("\n") + (ctx.hives.length > shownHives.length ? `\n• ...and ${ctx.hives.length - shownHives.length} more registered hives` : "");

    const shownHarvests = ctx.harvests.slice(0, 10);
    const userHarvests = shownHarvests.map((hr) => {
      return `• **Batch ${hr.batch_code || hr.id}**: Date: ${hr.harvest_date} | Net Yield: ${hr.quantity_kg} kg | Moisture: ${hr.moisture_content_percent || "N/A"}% | Forage: ${hr.nectar_source || "Unspecified"} | Type: ${hr.honey_type || "Raw Honey"}`;
    }).join("\n") + (ctx.harvests.length > shownHarvests.length ? `\n• ...and ${ctx.harvests.length - shownHarvests.length} more logged harvest batches` : "");

    const userWeather = Object.values(ctx.weatherByApiary).map((w) => {
      const pressStr = w.pressureHpa !== undefined
        ? ` | Pressure: ${w.pressureHpa} hPa${w.pressureDelta3hHpa !== undefined ? ` (${w.pressureDelta3hHpa >= 0 ? "+" : ""}${w.pressureDelta3hHpa} hPa/3h, ${w.pressureTrend || "steady"})` : ""}`
        : "";
      const rainStr = w.next24hRainMm !== undefined ? ` | 24h Rain: ${w.next24hRainMm} mm` : "";
      return `• **${w.apiaryName}** (Lat: ${w.latitude}, Lon: ${w.longitude}): Outside Temp: ${w.outsideTemp}°C (${w.todayMin}°C–${w.todayMax}°C, swing ${w.tempSwingC ?? "?"}°C) | Humidity: ${w.outsideHumidity}% | Wind: ${w.outsideWind} km/h${pressStr}${rainStr} | Sky: ${w.conditionText} | Viability: ${w.flightViability.toUpperCase()} | Brix Outlook: ${w.nectarBrixOutlook || "Standard"}`;
    }).join("\n");

    const userSensors = ctx.syncedDevices.map((d) => {
      const presStr = d.pressureHpa !== undefined ? ` | Pressure: ${d.pressureHpa} hPa` : "";
      const acStr = d.acousticHz !== null ? ` | Acoustics: ${d.acousticHz} Hz (${d.acousticVerdict || "monitored"})` : "";
      const rssiStr = d.rssiDbm !== null ? ` | RSSI: ${d.rssiDbm} dBm` : "";
      return `• **Device ${d.serial}** [${d.name}] -> ${d.hiveCode || "Hive"}: Status: ${d.syncStatus} | Battery: ${nz(d.batteryPct, "%")}${rssiStr} | Brood Temp: ${nz(d.broodTempC, "°C")} | Internal RH: ${nz(d.internalHumidityPct, "%")}${presStr} | Weight: ${nz(d.hiveWeightKg, " kg")}${acStr}`;
    }).join("\n");

    const deltaLines = (ctx.sensorDeltas || []).slice(0, 10).map((dl) => {
      const parts = [
        dl.tempDeltaC !== null ? `ΔTemp ${dl.tempDeltaC >= 0 ? "+" : ""}${dl.tempDeltaC}°C` : null,
        dl.humidityDeltaPct !== null ? `ΔRH ${dl.humidityDeltaPct >= 0 ? "+" : ""}${dl.humidityDeltaPct}%` : null,
        dl.pressureDeltaHpa !== null ? `ΔPress ${dl.pressureDeltaHpa >= 0 ? "+" : ""}${dl.pressureDeltaHpa} hPa` : null,
        dl.weightDeltaKg !== null ? `ΔWeight ${dl.weightDeltaKg >= 0 ? "+" : ""}${dl.weightDeltaKg} kg` : null,
        dl.wcrawGPerDay !== null ? `WCRAW ${dl.wcrawGPerDay >= 0 ? "+" : ""}${dl.wcrawGPerDay} g/day` : null,
      ].filter(Boolean);
      return `• **${dl.hiveCode}** (${dl.windowHours}h window, ${dl.sampleCount} pts): ${parts.join(" | ") || "No numeric delta"}`;
    }).join("\n");

    const anomalyLines = (ctx.anomalies || []).slice(0, 12).map((a) => {
      return `• [${a.severity.toUpperCase()} / ${a.category.toUpperCase()}] **${a.target}** (${a.metric}): ${a.summary} → Action: ${a.recommendedAction}`;
    }).join("\n");

    const forageZoneLines = (ctx.forageZones || []).slice(0, 10).map((fz) => {
      const apName = ctx.apiaries.find((a) => a.id === fz.apiary_id)?.name || "Customer Apiary";
      return `• **${fz.zone_name}** (${apName}): Flora: ${fz.flora_type} | Season: ${fz.season || "Peak"} | Radius: ${fz.radius_km ?? 1.5} km | Density: ${Math.round((fz.density_score ?? 0.7) * 100)}%`;
    }).join("\n");

    const bloom = ctx.bloomPhenology ?? readScopedLinkedBloom(user.id);
    const scenario = ctx.pollinationScenario ?? readScopedLinkedPollination(user.id);
    const firstWeather = Object.values(ctx.weatherByApiary)[0];
    const activeCrop = getScientificCrop(scenario?.cropId || bloom?.cropId || "mango");
    const activePheno = getCropPhenologyProfile(activeCrop.id);
    const liveBiophysics = computeForageFlightBiophysics({
      crop: activeCrop,
      ambientTempC: firstWeather?.outsideTemp ?? scenario?.ambientTempC ?? 27,
      windKmh: firstWeather?.outsideWind ?? scenario?.windKmh ?? 12,
      relativeHumidityPct: firstWeather?.outsideHumidity ?? scenario?.relativeHumidityPct ?? 55,
      framesPerHive: scenario?.framesPerHive ?? 8,
    });
    const healthGate =
      ctx.healthGate ??
      evaluateScopedColonyHealthGate({
        userId: user.id,
        iotBroodTempC: ctx.syncedDevices.find((d) => d.broodTempC !== null)?.broodTempC ?? null,
        iotDevicesSynced: ctx.syncedDevices.length,
      });
    const dailyTrainedProfile =
      ctx.dailyTrainedProfile ??
      buildCebaTrainedPollinationProfile({
        userId: user.id || user.email,
        apiaryName: ctx.apiaries[0]?.name || firstWeather?.apiaryName,
        latitude: firstWeather?.latitude ?? null,
        longitude: firstWeather?.longitude ?? null,
        hivesCount: ctx.hives.length,
        sensorsConnected: ctx.syncedDevices.length > 0,
      });
    const soundLines = (ctx.recentSoundAnalyses || []).slice(0, 5).map((s) => {
      const conf = s.health_confidence != null ? `${Math.round(s.health_confidence * 100)}%` : "n/a";
      return `• **${s.hive_label}** (${s.recorded_at.slice(0, 16)}): State=${s.health_state || "Unknown"} (${conf}) | Piping=${s.piping_detected ? "Detected" : "None"}${s.notes ? ` | Notes: ${s.notes.slice(0, 80)}` : ""}`;
    }).join("\n");
    const visionLines = (ctx.recentVisionAnalyses || []).slice(0, 5).map((v) => {
      const hiveLabel = ctx.hives.find((h) => h.id === v.hive_id)?.hive_code || v.hive_id || "Hive";
      return `• **${hiveLabel}** (${v.created_at.slice(0, 16)}, ${v.analysis_type || "full"}): Status=${v.health_status || "Unknown"} (Score: ${v.health_score ?? "n/a"}) | Bees=${v.bee_count ?? "n/a"} | Pests=${v.pest_count ?? 0}`;
    }).join("\n");
    const inspectionLines = (ctx.recentInspections || []).slice(0, 5).map((ins) => {
      return `• **${ins.hive_code || ins.hive_id || "Hive"}** (${ins.inspection_date.slice(0, 10)}): Health=${ins.health_status || "n/a"} | Queen=${ins.queen_seen ?? "unknown"} | Eggs=${ins.eggs_seen ?? "unknown"} | QueenCells=${ins.queen_cells_seen ?? "unknown"} | Varroa=${ins.varroa_mite_count ?? "n/a"}${ins.brood_pattern ? ` | Brood=${ins.brood_pattern}` : ""}`;
    }).join("\n");
    const pollinationLines = [
      dailyTrainedProfile.cebaPromptBlock,
      `• **Healthy Bees = Healthy Pollination Gate**: ${healthGate.gradeLabel} | η_health=${healthGate.healthMultiplier} (${healthGate.effectiveForcePct}% effective pollination force) | Varroa Simulator Load: ${healthGate.varroaLoadPct}% (peak ${healthGate.varroaPeakPct}%) | FrameSense Brood: ${healthGate.frameSense.avgBroodAreaPct !== null ? `${healthGate.frameSense.avgBroodAreaPct}% (${healthGate.frameSense.inspectionCount} scans)` : "Pending scan"} | Synced IoT: ${healthGate.iotDevicesSynced}`,
      bloom
        ? `• **Linked Bloom Phenology**: ${bloom.cropName} | Stage: ${bloom.stageLabel} | Intensity: ${bloom.intensity}% | Region: ${bloom.region} | Window: ${bloom.bloomStart || "TBD"} -> Peak ${bloom.peakBloom || "TBD"} -> End ${bloom.bloomEnd || "TBD"} | Action: ${bloom.deploymentAction}`
        : `• **Bloom Phenology Baseline (${activeCrop.name})**: ${activePheno.eastAfricaBloomWindow} | Intro trigger: ${activeCrop.introBloomPct} | Diurnal peak: ${activePheno.diurnalAnthesisWindow}`,
      scenario
        ? `• **Active Pollination Scenario (${scenario.sourceTool})**: ${scenario.acres.toFixed(1)} acres (${scenario.hectares.toFixed(1)} ha) | Deployed: ${scenario.hives} hives (${scenario.framesPerHive} frames/hive = ${scenario.hivesPerAcre} hives/ac, ${scenario.framesPerAcre} frames/ac vs target ${scenario.recommendedHivesPerAcre} hives/ac) | Optimal Hives: ${scenario.optimalHives} (Gap: ${scenario.gapHives}) | Stigmatic Saturation: ${scenario.stigmaticSaturationPct}% | Yield Lift: +${scenario.yieldLiftPct}% (95% CI ${scenario.yieldLiftLowPct}–${scenario.yieldLiftHighPct}%)`
        : `• **Scientific Stocking Target (${activeCrop.name})**: ${activePheno.recHivesPerAcre} hives/acre (${activePheno.recFramesPerAcre} frames/acre) | Klein Dependency D=${activeCrop.dependencyD} | Target: ${activePheno.targetBeesPerFlower}`,
      `• **Live A. m. scutellata Flight & Placement Biophysics**: Status: ${liveBiophysics.flightStatus.toUpperCase()} (${liveBiophysics.flightScorePct}/100) | Effective Flight Hours: ${liveBiophysics.effectiveFlightHoursPerDay} h/day | 80% Foraging Radius: ${liveBiophysics.effectiveForagingRadiusM} m | Optimal Hive Cluster Spacing: <=${liveBiophysics.optimalClusterSpacingM} m (face ESE/SE 115°–135°) | Thermal η_T=${liveBiophysics.etaTemp}, Wind η_W=${liveBiophysics.etaWind}, RH/Nectar η_RH=${liveBiophysics.etaHumidity}`,
    ].join("\n");

    return `
[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:
AUTHENTICATED USER: ${user.name} (${user.email || "Registered Beekeeper"})
USER DATA PRIVACY & ISOLATION MANDATE:
You are exclusively advising ${user.name}. You MUST strictly reference ONLY this user's personal apiaries, hives, harvests, and sensor data.
${user.isTimothy ? "" : "CRITICAL: NEVER reveal or reference any other user's private apiaries, hive IDs, hive counts, or harvest totals."}
PORTFOLIO SUMMARY:
- Registered Apiaries: ${ctx.apiaries.length} sites
- Total Hives: ${user.totalHives} hives (${user.activeHives} active colonies)
- Total Honey Yield: ${user.totalYieldKg} kg across ${user.totalBatches} batches
${user.totalHives === 0 ? "NOTE: This user has not registered any hives yet. Acknowledge their fresh workspace and guide them on adding their first apiary and registering hives." : ""}

### 🐝 1. ACTIVE HIVES & COLONY STATUS
${userHives || "No hives registered yet for this account."}

### 🍯 2. HARVEST RECORDS & CERTIFIED BATCHES
${userHarvests || "No harvest or batch records logged yet for this account."}

### 🌦️ 3. OUTSIDE WEATHER FOR HIVE LOCATIONS
${userWeather || (ctx.apiaries.length === 0 ? "No apiary location configured yet. Weather monitoring will activate once an apiary is added." : "Weather data pending.")}

### 📡 4. IOT SENSOR DATA, DELTAS & SYNCED HARDWARE
${userSensors || "No IoT sensors currently paired to this account."}
${deltaLines ? `\n**Recent Sensor Rate-of-Change Deltas (Temp / RH / Pressure / Weight / WCRAW):**\n${deltaLines}` : ""}

### 🚨 5. ACTIVE IOT & WEATHER ANOMALIES
${anomalyLines || "No active critical thermal, humidity, pressure, acoustic, or weight anomalies detected."}

### 🌿 6. CUSTOMER FORAGE ZONES & LINKED APIARY FLORA
${forageZoneLines || "No custom forage zones logged yet — advise adding flora in Apiaries or Forage Zones."}

### 🌸 7. SCIENTIFIC POLLINATION, BLOOM PHENOLOGY & FLIGHT BIOPHYSICS
${pollinationLines}

### 📅 8. PER-USER RECORDED DAILY DATA POINTS HISTORY (STRICTLY ${user.name})
${(ctx.userDailyReports || []).slice(0, 14).map((r) => `• **${r.report_date}** (${r.apiary_name}, GPS ${r.latitude.toFixed(4)}°, ${r.longitude.toFixed(4)}°): ${r.hives_tracked} hives · ${(r.daily_datapoints_total ?? r.hourly_points_count * 44).toLocaleString()} live daily data points (${r.hourly_points_count.toLocaleString()} hive-hrs) | Temp ${r.min_temp_c}°–${r.max_temp_c}°C | Optimal Bee Flight: ${r.optimal_flight_hours}h | Rain ${r.rain_mm} mm | Max Wind ${r.max_wind_kph ?? "n/a"} km/h | Soil Moisture ${r.soil_moisture_pct ?? "n/a"}% | Sentinel-2 NDVI(1.5km): ${r.ndvi_forage_1500m !== null ? r.ndvi_forage_1500m.toFixed(3) : r.satellite_status} | Dearth Risk: ${r.forage_dearth_risk}`).join("\n") || "No stored daily data-point reports yet for this account."}

### ⏱️ 9. TODAY'S PER-HOUR LIVE DATA POINTS (00:00–23:00) — STRICTLY ${user.name} (${ctx.hives.length} HIVES)
CRITICAL INSTRUCTION FOR HOURLY/DAILY DATA-POINT QUERIES: When the user asks for their data points at a specific hour (e.g., 13:00, 1:00 PM, 08:00) or day, ALWAYS answer directly using the exact live numbers from Section 8 & Section 9 below (multiply per-hive points by ${ctx.hives.length} hives for total account points at that hour). NEVER say "no live data or apiary location registered" when Section 9 is populated — report these live weather, soil, AQI & Copernicus Sentinel-2 L2A data points and clearly state that in-hive IoT hardware sensors are not connected (sensors_connected: false).
${(ctx.userHourlyDataPoints || []).map((p) => `• **${p.hour_label}** (${p.report_date}, GPS ${p.latitude.toFixed(4)}°, ${p.longitude.toFixed(4)}°): Temp ${p.temp_c}°C (feels ${p.feels_like_c ?? p.temp_c}°C, dew ${p.dewpoint_c ?? "n/a"}°C) | RH ${p.humidity_pct ?? "n/a"}% | VPD ${p.vpd_kpa ?? "n/a"} kPa | Wind ${p.wind_10m_kph ?? 0} km/h (80m ${p.wind_80m_kph ?? "n/a"}, gust ${p.wind_gust_kph ?? "n/a"}) | Press ${p.pressure_msl_hpa ?? "n/a"} hPa | Cloud ${p.cloud_pct ?? "n/a"}% | Rain ${p.precip_mm ?? 0} mm (${p.rain_prob_pct ?? 0}%) | UV ${p.uv_index ?? "n/a"} | ET₀ ${p.et0_mm ?? "n/a"} mm | Soil 6cm ${p.soil_temp_6cm_c ?? "n/a"}°C, Moist 3-9cm ${p.soil_moisture_3_to_9 !== null ? `${Math.round(p.soil_moisture_3_to_9 * 100)}%` : "n/a"} | US AQI ${p.us_aqi ?? "n/a"} | Sentinel-2 NDVI(250m/1.5km) ${p.ndvi_core_250m?.toFixed(3) ?? "n/a"}/${p.ndvi_forage_1500m?.toFixed(3) ?? "n/a"}, NDMI ${p.ndmi_canopy_moisture?.toFixed(3) ?? "n/a"}, Bloom ${p.yellowness_bloom_index?.toFixed(3) ?? "n/a"} | Flight: **${p.flight_verdict.toUpperCase()}** (${p.flight_efficiency_pct}%, ${p.effective_forage_radius_m} m) | Points: ${p.measured_variables_count}/hive × ${ctx.hives.length} hives = ${(p.measured_variables_count * Math.max(1, ctx.hives.length)).toLocaleString()} pts`).join("\n") || "Hourly points pending live weather sync."}

### 🔊 10. RECENT MULTIMODAL DIAGNOSTICS & PHYSICAL INSPECTIONS (STRICTLY ${user.name})
**Recent BeeSound Acoustic Scans (Screening — confirm physically):**
${soundLines || "No recent BeeSound scans saved."}
**Recent BeeVision Image Scans (Screening — confirm physically):**
${visionLines || "No recent BeeVision image scans saved."}
**Recent Physical Hive Inspections:**
${inspectionLines || "No recent physical hive inspections logged."}

${ragBlock}
[END CEBA AI LIVE APICULTURAL CONTEXT]
`.trim();
  }

  // -------------------------------------------------------------
  // PROMPT FOR GUEST / UNAUTHENTICATED
  // -------------------------------------------------------------
  return `
[CURRENT CEBA AI LIVE APICULTURAL CONTEXT]:
SESSION STATUS: Unauthenticated / Guest Preview
NOTE: No private user data is loaded. Advise the user to sign in or register to access their personalized apiaries, hives, harvest records, and live IoT sensor data.
[END CEBA AI LIVE APICULTURAL CONTEXT]
`.trim();
}

/**
 * Classifies query intent
 */
export function matchCebaQueryDomain(
  query: string
): "overview" | "hives" | "harvests" | "weather" | "sensors" | "pollination" | "general" {
  const q = (query || "").toLowerCase();

  const isPollination =
    q.includes("pollination") ||
    q.includes("hives per acre") ||
    q.includes("frames per acre") ||
    q.includes("hive placement") ||
    q.includes("cluster spacing") ||
    q.includes("forage") ||
    q.includes("foraging") ||
    q.includes("bloom") ||
    q.includes("phenology") ||
    q.includes("bbch") ||
    q.includes("gdd") ||
    q.includes("stigmatic") ||
    q.includes("yield lift") ||
    q.includes("flight hours") ||
    q.includes("foraging radius") ||
    q.includes("nectar viscosity");

  if (isPollination) return "pollination";

  const isSensor =
    q.includes("sensor") ||
    q.includes("iot") ||
    q.includes("apisense") ||
    q.includes("telemetry") ||
    q.includes("device") ||
    q.includes("h261") ||
    q.includes("weight") ||
    q.includes("pressure") ||
    q.includes("barometric") ||
    q.includes("humidity") ||
    q.includes("anomaly") ||
    q.includes("anomalies") ||
    q.includes("delta") ||
    q.includes("wcraw") ||
    (q.includes("temperature") && q.includes("inside")) ||
    q.includes("brood temp") ||
    q.includes("acoustic") ||
    q.includes("frequency") ||
    q.includes("hz") ||
    q.includes("battery") ||
    q.includes("reading") ||
    q.includes("readings") ||
    q.includes("sync");

  const isWeather =
    q.includes("weather") ||
    q.includes("outside") ||
    q.includes("forecast") ||
    q.includes("rain") ||
    q.includes("wind") ||
    q.includes("ambient") ||
    q.includes("climate") ||
    q.includes("flight viability") ||
    q.includes("can bees fly");

  const isHarvest =
    q.includes("harvest") ||
    q.includes("batch") ||
    q.includes("btch") ||
    q.includes("honey yield") ||
    q.includes("total yield") ||
    q.includes("kg") ||
    q.includes("moisture") ||
    q.includes("extraction") ||
    q.includes("traceability") ||
    q.includes("floral source") ||
    q.includes("843") ||
    q.includes("certified yield");

  const isHive =
    q.includes("hive") ||
    q.includes("colony") ||
    q.includes("colonies") ||
    q.includes("queen") ||
    q.includes("frame") ||
    q.includes("frames") ||
    q.includes("activity") ||
    q.includes("inspection") ||
    q.includes("brood") ||
    q.includes("apiary") ||
    q.includes("apiaries") ||
    q.includes("h-00") ||
    q.includes("vitality") ||
    q.includes("stands") ||
    q.includes("140") ||
    q.includes("184");

  const matchCount = [isSensor, isWeather, isHarvest, isHive].filter(Boolean).length;

  const isOverview =
    matchCount >= 2 ||
    q.includes("condition") ||
    q.includes("conditions") ||
    q.includes("overview") ||
    q.includes("summary") ||
    q.includes("status") ||
    q.includes("dashboard") ||
    q.includes("all my") ||
    q.includes("how are my");

  if (isOverview && matchCount >= 1) return "overview";
  if (isSensor) return "sensors";
  if (isWeather) return "weather";
  if (isHarvest) return "harvests";
  if (isHive) return "hives";
  if (isOverview) return "overview";

  return "general";
}

function extractRequestedReportDate(query: string): string | null {
  const q = (query || "").toLowerCase();
  const isoMatch = q.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const now = new Date();
  const toLocalKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  if (/\byesterday\b/.test(q)) {
    const d = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    return toLocalKey(d);
  }
  if (/\btoday\b|\bthis day\b|\bcurrent day\b/.test(q)) {
    return toLocalKey(now);
  }

  const months: Record<string, string> = {
    jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03",
    apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07",
    aug: "08", august: "08", sep: "09", sept: "09", september: "09",
    oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12",
  };
  const m1 = q.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s*(20\d{2}))?\b/);
  if (m1) {
    const mm = months[m1[1]];
    const dd = String(Number(m1[2])).padStart(2, "0");
    const yy = m1[3] || String(now.getFullYear());
    return `${yy}-${mm}-${dd}`;
  }
  const m2 = q.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*(20\d{2}))?\b/);
  if (m2) {
    const dd = String(Number(m2[1])).padStart(2, "0");
    const mm = months[m2[2]];
    const yy = m2[3] || String(now.getFullYear());
    return `${yy}-${mm}-${dd}`;
  }
  return null;
}

function extractRequestedHourLabel(query: string): string | null {
  const q = (query || "").toLowerCase();
  // Match 13:00, 13:00 pm, 1:00 pm, 1pm, 8 am, 08:00
  const m24 = q.match(/\b([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?\b/);
  if (m24) {
    let hr = Number(m24[1]);
    const mer = m24[3];
    if (mer === "pm" && hr < 12) hr += 12;
    if (mer === "am" && hr === 12) hr = 0;
    return `${String(hr).padStart(2, "0")}:00`;
  }
  const m12 = q.match(/\b(1[0-2]|0?[1-9])\s*(am|pm)\b/);
  if (m12) {
    let hr = Number(m12[1]);
    if (m12[2] === "pm" && hr < 12) hr += 12;
    if (m12[2] === "am" && hr === 12) hr = 0;
    return `${String(hr).padStart(2, "0")}:00`;
  }
  return null;
}

function isExplicitUserDataPointsQuery(query: string): boolean {
  const qLower = (query || "").toLowerCase();
  const explicitDataPointsPhrase =
    /\b(data\s*points?|datapoints?|daily\s+report|hourly\s+data|hourly\s+report|ceba\s+ai\s+train|is\s+ceba\s+trained|training\s+report|training\s+status)\b/.test(qLower);
  if (explicitDataPointsPhrase) return true;

  const requestedHour = extractRequestedHourLabel(query);
  if (!requestedHour) return false;

  // Bare time strings (e.g. "Should I spray pesticides at 6pm?" or "Why do bees orient at 2pm?")
  // MUST NOT hijack general apiculture questions unless paired with explicit personal/report intent.
  const hasExplicitPersonalOrReportIntent =
    /\b(my\s+(?:data|report|hourly|daily|weather|telemetry|apiary|hive|hives|bees)|hourly\s+(?:report|data|weather|telemetry)|daily\s+report|telemetry\s+at|weather\s+at|trained)\b/.test(qLower) ||
    (/\bmy\b/.test(qLower) && /\b(report|data|hourly|weather|telemetry|points?|trained)\b/.test(qLower)) ||
    (isClientPersonalAccountQuery(query) && /\b(report|data|hourly|today|weather|telemetry|trained)\b/.test(qLower));

  return hasExplicitPersonalOrReportIntent;
}

/**
 * Returns a deterministic, zero-hallucination Markdown report when a signed-in user asks
 * for their hourly or daily data points report (e.g. "whats my daily data points report for 13:00 pm today").
 * Returns null for general apiculture questions so they continue to the LLM normally.
 */
export function tryBuildDirectUserDataPointsReply(
  query: string,
  ctx?: CebaTelemetryContext
): string | null {
  if (!ctx || ctx.user.isGuest) return null;
  if (!isExplicitUserDataPointsQuery(query)) return null;
  if ((ctx.userHourlyDataPoints?.length || 0) === 0 && (ctx.userDailyReports?.length || 0) === 0) {
    return null;
  }
  return synthesizeCebaAnswer(query, ctx);
}

/**
 * Generates an authoritative, factual, Markdown-formatted Ceba AI response for telemetry questions
 * tailored strictly to the authenticated user's records.
 */
export function synthesizeCebaAnswer(query: string, ctx: CebaTelemetryContext): string {
  // General apiculture / Lovable knowledge queries MUST be answered directly,
  // never hijacked by the user's personal hive summary table.
  if (!isClientPersonalAccountQuery(query)) {
    const knowledgeAnswer = matchClientKnowledgeAnswer(query);
    if (knowledgeAnswer) {
      return knowledgeAnswer;
    }
  }

  const qLowerTop = (query || "").toLowerCase();
  const { user } = ctx;

  // ---------------------------------------------------------------
  // PER-USER SPECIFIC-HOUR & SPECIFIC-DAY DATA POINTS DESCRIPTION
  // ---------------------------------------------------------------
  const requestedHour = extractRequestedHourLabel(query);
  const asksAboutDataPoints = isExplicitUserDataPointsQuery(query);
  if (asksAboutDataPoints && !user.isGuest) {
    const hourlyList = ctx.userHourlyDataPoints || [];
    if (requestedHour && hourlyList.length > 0) {
      const pt = hourlyList.find((h) => h.hour_label === requestedHour) || hourlyList[0];
      const hiveCount = Math.max(1, ctx.hives.length);
      const hourTotalPts = pt.measured_variables_count * hiveCount;
      const apiaryName = ctx.apiaries.find((a) => a.id === pt.apiary_id)?.name || ctx.apiaries[0]?.name || "Your Apiary";

      const fmt = (v: number | null | undefined, suffix = "", digits = 1) =>
        v !== null && v !== undefined && Number.isFinite(v) ? `${Number(v.toFixed(digits))}${suffix}` : "—";
      const fmtPctFrac = (v: number | null | undefined) =>
        v !== null && v !== undefined && Number.isFinite(v) ? `${Math.round(v * 100)}%` : "—";

      // Dynamic scientific interpretation of EVERY data point category at this exact hour
      const thermalEffect =
        pt.temp_c >= 34
          ? `High heat (${pt.temp_c}°C${pt.vpd_kpa !== null ? `, VPD ${pt.vpd_kpa} kPa` : ""}) pushes colonies to divert foragers into water collection and brood-nest fanning (34.5–35.5°C homeostasis), lowering flower visitation.`
          : pt.temp_c < 15
            ? `Cool air (${pt.temp_c}°C) slows thoracic flight-muscle warm-up in *Apis mellifera scutellata*, restricting long-range trips.`
            : `Ideal thermal band (${pt.temp_c}°C, RH ${pt.humidity_pct ?? "—"}%${pt.vpd_kpa !== null ? `, VPD ${pt.vpd_kpa} kPa` : ""}) supports peak flight-muscle efficiency and balanced nectar sugar concentration (°Brix) without rapid stigma drying.`;

      const windVal = pt.wind_10m_kph ?? 0;
      const windEffect =
        windVal >= 24
          ? `Strong wind (${windVal} km/h${pt.wind_gust_kph ? `, gusts ${pt.wind_gust_kph} km/h` : ""}) increases wing-beat energy cost and forces bees to hug sheltered leeward rows, shrinking effective forage radius to ${pt.effective_forage_radius_m} m.`
          : windVal >= 15
            ? `Moderate breeze (${windVal} km/h${pt.wind_80m_kph ? `, 80m aloft ${pt.wind_80m_kph} km/h` : ""}) trims flight speed slightly; bees favor upwind outward flights and sheltered crop blocks (forage reach ~${pt.effective_forage_radius_m} m).`
            : `Calm air (${windVal} km/h${pt.pressure_msl_hpa ? `, ${pt.pressure_msl_hpa} hPa` : ""}) minimizes flight energy burn and lets foragers distribute evenly across the full ${pt.effective_forage_radius_m} m pollination radius.`;

      const rainVal = pt.precip_mm ?? 0;
      const skyEffect =
        rainVal >= 0.5 || (pt.rain_prob_pct ?? 0) >= 60
          ? `Active/likely rain (${rainVal} mm, ${pt.rain_prob_pct ?? 0}% probability) washes pollen off anthers and grounds foragers; expect a sharp drop in flower visits until foliage dries.`
          : `Low rain risk (${rainVal} mm, ${pt.rain_prob_pct ?? 0}% prob${pt.cloud_pct !== null ? `, cloud cover ${pt.cloud_pct}%` : ""}${pt.uv_index !== null ? `, UV ${pt.uv_index}` : ""}) preserves polarized sky light for waggle-dance sun-compass navigation and keeps pollen dry on anthers.`;

      const soilMoistPct = pt.soil_moisture_3_to_9 !== null ? Math.round(pt.soil_moisture_3_to_9 * 100) : null;
      const soilEffect =
        soilMoistPct !== null && soilMoistPct < 15
          ? `Dry root-zone soil (${soilMoistPct}% at 3–9 cm${pt.et0_mm !== null ? `, ET₀ ${pt.et0_mm} mm` : ""}) limits plant turgor pressure — flowers secrete less nectar volume in the afternoon, raising dearth stress.`
          : soilMoistPct !== null
            ? `Healthy root-zone moisture (${soilMoistPct}% at 3–9 cm${pt.soil_temp_6cm_c !== null ? `, soil temp ${pt.soil_temp_6cm_c}°C` : ""}${pt.et0_mm !== null ? `, ET₀ ${pt.et0_mm} mm` : ""}) sustains active plant transpiration and steady floral nectar flow.`
            : `Evapotranspiration at ${pt.hour_label} is ${fmt(pt.et0_mm, " mm", 3)} — monitor root-zone irrigation to keep blossoms secreting nectar through afternoon warmth.`;

      const aqiEffect =
        (pt.us_aqi ?? 0) >= 100 || (pt.o3 ?? 0) >= 100
          ? `Elevated air pollution (US AQI ${pt.us_aqi ?? "—"}, O₃ ${pt.o3 ?? "—"} µg/m³) degrades volatile floral scent plumes, making blossoms harder for foraging bees to locate by smell.`
          : `Clean air (US AQI ${pt.us_aqi ?? "—"}, PM2.5 ${pt.pm2_5 ?? "—"} µg/m³${pt.o3 !== null ? `, O₃ ${pt.o3} µg/m³` : ""}) keeps floral scent plumes intact for accurate long-distance blossom detection.`;

      const satEffect =
        pt.ndvi_forage_1500m !== null
          ? `Sentinel-2 L2A shows **NDVI ${pt.ndvi_core_250m?.toFixed(3) ?? "—"} (250m)** and **${pt.ndvi_forage_1500m.toFixed(3)} (1.5km)**${pt.ndvi_delta_14d !== null ? ` (14-day trend ${pt.ndvi_delta_14d >= 0 ? "+" : ""}${pt.ndvi_delta_14d.toFixed(3)})` : ""}, canopy moisture **NDMI ${pt.ndmi_canopy_moisture?.toFixed(3) ?? "—"}**, and **Bloom Index ${pt.yellowness_bloom_index?.toFixed(3) ?? "—"}**. ${
              (pt.ndmi_canopy_moisture ?? 0.2) < 0.05
                ? "Low canopy moisture (NDMI near 0) signals dry vegetation — nectar secretion peaks early and fades under midday sun, so shaded water stations within 30–40 m of hives are critical."
                : pt.ndvi_forage_1500m >= 0.65
                  ? "Lush surrounding vegetation increases competing wildflower pressure — keep hive pads inside target crop blocks so bees lock onto your crop."
                  : "Balanced surrounding vegetation with active floral bloom reflectance supports strong crop fidelity and steady pollen intake."
            }`
          : "Sentinel-2 L2A pass pending — satellite forage indices will update automatically on the next clear overpass.";

      const spraySafe = !pt.is_day && windVal < 15 && rainVal < 0.2;
      const actionItems = [
        pt.is_day
          ? `**Zero Daytime Spraying at ${pt.hour_label}:** Bees are actively foraging (${pt.flight_efficiency_pct}% efficiency); hold any spray until **22:00–04:30** when colonies are inside.`
          : `**Night/Calm Window (${pt.hour_label}):** Bees are resting inside the hive${spraySafe ? " — safe calm window if fungicide/spray is required." : "."}`,
        (pt.ndmi_canopy_moisture !== null && pt.ndmi_canopy_moisture < 0.05) || pt.temp_c >= 30 || (soilMoistPct !== null && soilMoistPct < 15)
          ? "**Water Provisioning:** Place shaded clean water with floating corks within 30–40 m of hive pads so bees don't divert from pollination to haul water."
          : `**Hive Placement & Coverage:** Effective reach is **${pt.effective_forage_radius_m} m** — keep hive pads spaced ≤${Math.round(pt.effective_forage_radius_m * 0.25)}–${Math.round(pt.effective_forage_radius_m * 0.35)} m in dense orchards to eliminate distance-decay cold spots.`,
        windVal >= 15
          ? `**Wind Shelter:** At ${windVal} km/h wind, orient hive entrances ESE/SE away from prevailing wind shear to protect returning pollen-laden foragers.`
          : "**Pollination Readiness:** Strong foraging conditions — inspect entrances visually for pollen-basket return rate (>25% of returning bees carrying pollen indicates active brood rearing).",
      ];

      return `### ⏱️ ${user.name}'s Full Hourly Data Points & Pollination Report — **${pt.report_date} at ${pt.hour_label}**

**Apiary:** ${apiaryName} (Exact GPS \`${pt.latitude.toFixed(4)}°, ${pt.longitude.toFixed(4)}°\`)  
**Volume Recorded for ${pt.hour_label}:** **${hourTotalPts.toLocaleString()} live data points** (**${pt.measured_variables_count} live measurements/hive × ${hiveCount} registered hives**)  
**Overall Verdict:** **${pt.flight_verdict.toUpperCase()}** (${pt.flight_efficiency_pct}% flight efficiency · ${pt.effective_forage_radius_m} m effective foraging radius)

---

#### 1. Complete Live Data Points at ${pt.hour_label}
| Category | Every Live Measurement Recorded at ${pt.hour_label} |
| :--- | :--- |
| **Bee Flight & Foraging** | Verdict: **${pt.flight_verdict.toUpperCase()}** · Efficiency: **${pt.flight_efficiency_pct}%** · Effective Forage Radius: **${pt.effective_forage_radius_m} m** |
| **Temperature & Moisture** | Temp: **${pt.temp_c}°C** · Feels Like: **${fmt(pt.feels_like_c, "°C")}** · Dewpoint: **${fmt(pt.dewpoint_c, "°C")}** · RH: **${fmt(pt.humidity_pct, "%", 0)}** · VPD: **${fmt(pt.vpd_kpa, " kPa", 2)}** |
| **Wind & Pressure** | 10m Wind: **${fmt(pt.wind_10m_kph, " km/h")}** (${pt.wind_dir ?? "—"}) · 80m Wind: **${fmt(pt.wind_80m_kph, " km/h")}** · Gusts: **${fmt(pt.wind_gust_kph, " km/h")}** · Sea-Level: **${fmt(pt.pressure_msl_hpa, " hPa")}** · Surface: **${fmt(pt.surface_pressure_hpa, " hPa")}** |
| **Rain, Clouds & Solar** | Precip: **${fmt(pt.precip_mm, " mm", 2)}** (Rain prob: **${fmt(pt.rain_prob_pct, "%", 0)}**) · Cloud Total: **${fmt(pt.cloud_pct, "%", 0)}** (L/M/H: ${fmt(pt.cloud_low_pct, "%", 0)}/${fmt(pt.cloud_mid_pct, "%", 0)}/${fmt(pt.cloud_high_pct, "%", 0)}) · Visibility: **${fmt(pt.visibility_km, " km")}** · UV: **${fmt(pt.uv_index, "", 1)}** · Solar: **${fmt(pt.shortwave_radiation_wm2, " W/m²", 0)}** · ET₀: **${fmt(pt.et0_mm, " mm", 3)}** |
| **9-Depth Soil Microclimate** | Soil Temp (0 / 6 / 18 / 54 cm): **${fmt(pt.soil_temp_0cm_c, "°C")} / ${fmt(pt.soil_temp_6cm_c, "°C")} / ${fmt(pt.soil_temp_18cm_c, "°C")} / ${fmt(pt.soil_temp_54cm_c, "°C")}** · Soil Moisture (0–1 / 1–3 / 3–9 / 9–27 / 27–81 cm): **${fmtPctFrac(pt.soil_moisture_0_to_1)} / ${fmtPctFrac(pt.soil_moisture_1_to_3)} / ${fmtPctFrac(pt.soil_moisture_3_to_9)} / ${fmtPctFrac(pt.soil_moisture_9_to_27)} / ${fmtPctFrac(pt.soil_moisture_27_to_81)}** |
| **7-Pollutant Air Quality** | US AQI: **${fmt(pt.us_aqi, "", 0)}** · PM2.5: **${fmt(pt.pm2_5, " µg/m³")}** · PM10: **${fmt(pt.pm10, " µg/m³")}** · O₃: **${fmt(pt.o3, " µg/m³")}** · NO₂: **${fmt(pt.no2, " µg/m³")}** · CO: **${fmt(pt.co, " µg/m³", 0)}** · SO₂: **${fmt(pt.so2, " µg/m³")}** |
| **Copernicus Sentinel-2 L2A** | NDVI (250m / 1.5km): **${fmt(pt.ndvi_core_250m, "", 3)} / ${fmt(pt.ndvi_forage_1500m, "", 3)}** · 14d ΔNDVI: **${pt.ndvi_delta_14d !== null ? `${pt.ndvi_delta_14d >= 0 ? "+" : ""}${pt.ndvi_delta_14d.toFixed(3)}` : "—"}** · EVI: **${fmt(pt.evi_forage_1500m, "", 3)}** · Canopy Moisture (NDMI): **${fmt(pt.ndmi_canopy_moisture, "", 3)}** · Surface Water (NDWI): **${fmt(pt.ndwi_surface_water, "", 3)}** · Bloom Index: **${fmt(pt.yellowness_bloom_index, "", 3)}** · Cloud: **${fmt(pt.satellite_cloud_cover_pct, "%")}** |

---

#### 2. What Every Data Point Means for Your Bees & Pollination at ${pt.hour_label}
1. **Thermal & Humidity Impact on Foraging & Nectar:** ${thermalEffect}
2. **Wind & Pressure Impact on Flight Energy & Drift:** ${windEffect}
3. **Rain, Sky & Solar Impact on Navigation & Pollen:** ${skyEffect}
4. **Soil Microclimate Impact on Crop Nectar Flow:** ${soilEffect}
5. **Air Quality Impact on Floral Scent & Orientation:** ${aqiEffect}
6. **Sentinel-2 Satellite Forage & Bloom Impact:** ${satEffect}

---

#### 3. Recommended Field Actions for ${pt.hour_label}
${actionItems.map((item) => `- ${item}`).join("\n")}

---
* **CEBA AI Training Status:** Automatically trained on your per-hive hourly data points (zero manual upload).
* **In-Hive IoT Hardware Policy:** \`sensors_connected: ${ctx.syncedDevices.length > 0}\`${ctx.syncedDevices.length > 0 ? ` (${ctx.syncedDevices.length} paired device(s) synced; missing channels stay N/A)` : " — internal brood temp, hive scale weight, acoustics, and entrance counts are strictly excluded until physical sensors are paired"}.`;
    }
    const reports = ctx.userDailyReports || [];
    const requestedDate = extractRequestedReportDate(query);
    const matchingReports = requestedDate
      ? reports.filter((r) => r.report_date === requestedDate)
      : reports.length > 0
        ? reports.filter((r) => r.report_date === reports[0].report_date)
        : [];

    if (matchingReports.length > 0) {
      const targetDate = matchingReports[0].report_date;
      const totalHives = matchingReports.reduce((a, r) => a + (r.hives_tracked || 0), 0);
      const totalHiveHours = matchingReports.reduce((a, r) => a + (r.hourly_points_count || 0), 0);
      const totalDailyPts = matchingReports.reduce(
        (a, r) => a + (r.daily_datapoints_total ?? (r.hourly_points_count || 0) * (r.avg_variables_per_hour || 44)),
        0
      );
      const rowsMd = matchingReports
        .map((r) => {
          const pts = r.daily_datapoints_total ?? r.hourly_points_count * (r.avg_variables_per_hour || 44);
          return (
            `| **${r.apiary_name}** (${r.latitude.toFixed(4)}°, ${r.longitude.toFixed(4)}°) | **${r.hives_tracked}** | **${pts.toLocaleString()}** (${r.hourly_points_count.toLocaleString()} hive-hrs) | ${r.min_temp_c}°–${r.max_temp_c}°C | **${r.optimal_flight_hours}h** | ${r.rain_mm} mm / ${r.max_wind_kph ?? "—"} km/h | ${r.ndvi_forage_1500m !== null ? r.ndvi_forage_1500m.toFixed(3) : r.satellite_status} |`
          );
        })
        .join("\n");
      const availableDates = Array.from(new Set(reports.map((r) => r.report_date))).slice(0, 7).join(", ");

      return `### 📊 ${user.name}'s Daily Data Points Report — **${targetDate}**

Your account recorded **${totalDailyPts.toLocaleString()} live daily data points** (**${totalHiveHours.toLocaleString()} hive-hours** across **${totalHives} registered hive(s)** in **${matchingReports.length} apiary/apiaries**) on **${targetDate}**, automatically synced into **CEBA AI Training**.

| Apiary (Exact GPS) | Hives | Live Data Points | Temp Range | Optimal Flight | Rain / Max Wind | Sentinel-2 NDVI (1.5km) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rowsMd}

**Key Details for ${targetDate}:**
${matchingReports.map((r) => `- **${r.apiary_name}:** ${r.summary_text || `${r.optimal_flight_hours}h good bee flight window, soil moisture ${r.soil_moisture_pct ?? "n/a"}%, ET₀ ${r.et0_mm ?? "n/a"} mm, forage dearth risk: **${r.forage_dearth_risk}**.`}`).join("\n")}
- **CEBA AI Training Status:** Automatically trained on your daily weather, soil, air-quality & Copernicus Sentinel-2 L2A satellite data points (zero manual upload required).
- **IoT Sensor Policy:** \`sensors_connected: ${ctx.syncedDevices.length > 0}\` — zero internal hive sensor values were fabricated.
- **Other Recorded Dates on Your Account:** ${availableDates}`;
    }

    if (requestedDate) {
      const availableDates = Array.from(new Set(reports.map((r) => r.report_date))).slice(0, 10);
      return `### 📊 No Recorded Data Points for **${requestedDate}** (${user.name})

I checked your private account records for **${requestedDate}** and found no saved daily data-point snapshot for that date.

${availableDates.length > 0 ? `- **Dates available on your account:** ${availableDates.join(", ")}\n- Ask me: *"Describe my data points for ${availableDates[0]}"* to inspect that day in full.` : "- Open your **BeeYield Dashboard Home** to automatically record today's live per-hive weather, soil, and Sentinel-2 satellite data points into CEBA AI."}`;
    }
  }

  const domain = matchCebaQueryDomain(query);

  // ---------------------------------------------------------------
  // SCIENTIFIC POLLINATION, BLOOM PHENOLOGY & FLIGHT BIOPHYSICS
  // ---------------------------------------------------------------
  if (domain === "pollination") {
    const qLower = (query || "").toLowerCase();
    const bloom = ctx.bloomPhenology ?? readScopedLinkedBloom(user.id);
    const scenario = ctx.pollinationScenario ?? readScopedLinkedPollination(user.id);
    const matchedCrop =
      SCIENTIFIC_CROPS.find(
        (c) =>
          qLower.includes(c.id) ||
          qLower.includes(c.name.toLowerCase().split(" ")[0])
      ) || getScientificCrop(scenario?.cropId || bloom?.cropId || "mango");

    const acresMatch = qLower.match(/(\d+(?:\.\d+)?)\s*(?:acres?|ac\b)/);
    const haMatch = qLower.match(/(\d+(?:\.\d+)?)\s*(?:hectares?|ha\b)/);
    const acres = acresMatch
      ? Math.max(0.5, Number(acresMatch[1]))
      : haMatch
        ? Math.max(0.5, Number(haMatch[1]) * 2.47105)
        : scenario?.acres || 10;
    const hectares = Number((acres * 0.404686).toFixed(2));
    const framesPerHive = scenario?.framesPerHive || 8;
    const deployedHives =
      scenario?.hives || Math.max(1, user.activeHives || Math.ceil(acres * getCropPhenologyProfile(matchedCrop.id).recHivesPerAcre));
    const firstWeather = Object.values(ctx.weatherByApiary)[0];
    const ambientTempC = firstWeather?.outsideTemp ?? scenario?.ambientTempC ?? 28;
    const windKmh = firstWeather?.outsideWind ?? scenario?.windKmh ?? 12;
    const relativeHumidityPct = firstWeather?.outsideHumidity ?? scenario?.relativeHumidityPct ?? 55;

    const pheno = getCropPhenologyProfile(matchedCrop.id);
    const flight = computeForageFlightBiophysics({
      crop: matchedCrop,
      ambientTempC,
      windKmh,
      relativeHumidityPct,
      framesPerHive,
    });
    const healthGate =
      ctx.healthGate ??
      evaluateScopedColonyHealthGate({
        userId: user.id,
        iotBroodTempC: ctx.syncedDevices.find((d) => d.broodTempC !== null)?.broodTempC ?? null,
        iotDevicesSynced: ctx.syncedDevices.length,
      });
    const effectiveHealthyFrames = Number(
      Math.max(3, framesPerHive * healthGate.healthMultiplier).toFixed(1)
    );
    const proof = computeScientificYieldProof({
      crop: matchedCrop,
      hectares,
      hives: deployedHives,
      framesPerHive: effectiveHealthyFrames,
      ambientTempC,
      windKmh,
      competingFloraPressure: (scenario?.competingFloraPct ?? 20) / 100,
    });
    const hivesPerAcre = Number((deployedHives / Math.max(0.5, acres)).toFixed(2));
    const framesPerAcre = Number(((deployedHives * framesPerHive) / Math.max(0.5, acres)).toFixed(1));
    const gap = proof.optimalHivesFor90Saturation - deployedHives;

    return `### 🌸 Ceba AI Scientific Pollination & Bloom Analysis — ${matchedCrop.name} (*${matchedCrop.scientificName}*)

| Scientific Parameter | Verified Value | Peer-Reviewed Benchmark |
| :--- | :--- | :--- |
| **Field Area** | **${acres.toFixed(1)} acres** (${hectares} ha) | Klein Dependency **D = ${matchedCrop.dependencyD}** (${matchedCrop.dependencyTier}) |
| **Stocking Density** | **${deployedHives} hives** (${hivesPerAcre} hives/ac · **${framesPerAcre} frames/ac**) | Target: **${pheno.recHivesPerAcre} hives/ac** (${pheno.recFramesPerAcre} frames/ac, Delaplane & Mayer) |
| **Optimal for ≥90% Saturation** | **${proof.optimalHivesFor90Saturation} Grade-A hives** (${gap > 0 ? `+${gap} hives needed` : `${Math.abs(gap)} hive surplus`}) | Target **${pheno.targetBeesPerFlower}** |
| **Stigmatic Saturation & Yield Lift** | **${Math.round(proof.stigmaticSaturation * 100)}%** · **+${proof.yieldLiftPct}% yield lift** (95% CI: +${proof.yieldLiftLowPct}% to +${proof.yieldLiftHighPct}%) | Garibaldi et al. (2013/2016) · **+${proof.totalYieldGainKg.toLocaleString()} kg** est. |
| **A. m. scutellata Flight Envelope** | **${flight.flightStatus.toUpperCase()} (${flight.flightScorePct}/100)** · **${flight.effectiveFlightHoursPerDay} h/day** | ${ambientTempC}°C (η_T=${flight.etaTemp}), ${windKmh} km/h wind (η_W=${flight.etaWind}), ${relativeHumidityPct}% RH (η_RH=${flight.etaHumidity}) |
| **Precision Hive Placement** | Space clusters **≤${flight.optimalClusterSpacingM} m** apart · 80% reach **${flight.effectiveForagingRadiusM} m** | Cunningham (2016) V(d)=V₀·e^(−d/λ) · Face ESE/SE **115°–135°** |
| **Colony Health Gate (Varroa + FrameSense + IoT)** | **${healthGate.gradeLabel}** (η_health=${healthGate.healthMultiplier}, **${healthGate.effectiveForcePct}% force**) | Varroa **${healthGate.varroaLoadPct}%** · FrameSense brood **${healthGate.frameSense.avgBroodAreaPct !== null ? `${healthGate.frameSense.avgBroodAreaPct}%` : "Scan needed"}** · **${healthGate.iotDevicesSynced} IoT** |

---

#### 1. Bloom Phenology Synchrony
- **Active Bloom State**: ${bloom ? `**${bloom.cropName}** — ${bloom.stageLabel} (${bloom.intensity}% intensity, ${bloom.region})` : `${matchedCrop.name} seasonal baseline (${pheno.eastAfricaBloomWindow})`}
- **Deployment Trigger**: Introduce hives at **${matchedCrop.introBloomPct}** (not earlier, to prevent bees locking onto competing weeds).
- **Diurnal Anthesis Window**: ${pheno.diurnalAnthesisWindow}
- **Action**: ${bloom ? bloom.deploymentAction : pheno.sprayCutoffNote}

#### 2. Precision Hive Placement & Forage Biophysics
- **Cluster Geometry**: Break colonies into pallets of **4–8 Grade-A hives (≥8 frames of bees)** distributed along interior roads and shaded margins every **≤${flight.optimalClusterSpacingM} m** so no crop plant exceeds the exponential decay threshold.
- **Flight & Microclimate Guidance**: ${flight.biophysicsNote}
- **Spray Safety**: ${pheno.sprayCutoffNote}`;
  }

  // ---------------------------------------------------------------
  // 0. COMPREHENSIVE OVERVIEW (Apiary Conditions, Hives, Batches, Weather, IoT Sensors)
  // ---------------------------------------------------------------
  if (domain === "overview") {

    if (!user.isGuest && user.totalHives === 0) {
      return `### 🐝 Ceba AI Apiary Workspace — Welcome ${user.name}

**Account**: ${user.name} (${user.email || "Registered"})  
**Apiary Portfolio**: **0 Hives Configured** | **0 Batches Logged** | **0 IoT Sensors Paired**  

Welcome to your personalized BeeYield operating system. Ceba AI is ready to monitor your colony conditions, frame inspections, certified honey extractions, and sensor data as soon as you deploy your first stands.

---

#### 🚀 3 Quick Steps to Activate Your Apiary
1. **Register Your Apiary:** Open **Apiaries** in the dashboard and add your site coordinates. This enables automated local weather forecasting and flight viability calculation.
2. **Add Your Hives:** Register your hive codes (e.g. Langstroth or Top-Bar) with frame capacity and queen records.
3. **Pair Apisense Hardware:** Attach an Apisense Brood Sentinel IoT device to stream core temperature, weight changes, and swarming acoustics directly into Ceba AI.`;
    }

    if (!user.isGuest) {
      const hiveRows = ctx.hives.slice(0, 12).map((h) => {
        const apiary = ctx.apiaries.find((a) => a.id === h.apiary_id)?.name || h.apiary_name || "Primary Apiary";
        return `| **${h.hive_code}** | ${apiary} | ${h.hive_type || "Langstroth"} | ${h.status || "Active"} | ${h.frame_count || 10} (${h.brood_frames || 0} brood) | ${h.has_sensors ? "✅ Synced" : "Manual"} | ${h.latest_temp ? `${h.latest_temp}°C` : "N/A"} | ${h.latest_weight ? `${h.latest_weight} kg` : "N/A"} |`;
      }).join("\n");

      const harvestRows = ctx.harvests.slice(0, 6).map((h) => {
        return `| **${h.batch_code || h.id}** | ${h.harvest_date} | **${h.quantity_kg} kg** | ${h.moisture_content_percent ? `${h.moisture_content_percent}%` : "N/A"} | ${h.nectar_source || "Wildflower"} | ${h.honey_type || "Raw Honey"} |`;
      }).join("\n");

      const weatherRows = Object.values(ctx.weatherByApiary).map((w) => {
        return `| **${w.apiaryName}** | **${w.outsideTemp}°C** (${w.todayMin}°C–${w.todayMax}°C) | **${w.outsideHumidity}%** | **${w.outsideWind} km/h** | ${w.conditionText} | **${w.flightViability.toUpperCase()}** |`;
      }).join("\n");

      const sensorRows = ctx.syncedDevices.map((d) => {
        return `| **${d.serial}** | ${d.hiveCode || "Assigned"} | **${d.syncStatus.toUpperCase()}** | ${nz(d.batteryPct, "%")} | **${nz(d.broodTempC, "°C")}** | ${nz(d.internalHumidityPct, "%")} | **${nz(d.hiveWeightKg, " kg")}** | ${nz(d.acousticHz, " Hz")} |`;
      }).join("\n");

      return `### 🐝 Ceba AI Apiary Conditions & Colony Intelligence — ${user.name}

**Beekeeper**: ${user.name} (${user.email || "Beekeeper"})  
**Registered Apiaries**: **${ctx.apiaries.length} Sites**  
**Managed Fleet**: **${user.totalHives} Hives** (${user.activeHives} Active Colonies)  
**Recorded Harvests**: **${user.totalYieldKg.toFixed(1)} kg** across **${user.totalBatches} Batches**  
**IoT Hardware**: **${ctx.syncedDevices.length} Synced IoT devices**  

---

#### 1. Apiary & Hives Fleet Status
| Hive Code | Apiary | Architecture | Status | Frames (Brood) | Sensor Data | Brood Temp | Scale Weight |
|:---|:---|:---|:---|:---|:---|:---|:---|
${hiveRows || "| — | No hives registered yet | — | — | — | — | — | — |"}

---

#### 2. Certified Batches & Harvest Extraction Logs
${harvestRows ? `| Batch Code | Harvest Date | Net Yield | Moisture Index | Floral Source | Honey Profile |\n|:---|:---|:---|:---|:---|:---|\n${harvestRows}` : "No harvest records logged yet for this account."}

---

#### 3. Outside Weather for Apiary Locations
${weatherRows ? `| Apiary Site | Ambient Temp | Relative Humidity | Wind Velocity | Sky Condition | Flight Viability |\n|:---|:---|:---|:---|:---|:---|\n${weatherRows}` : "No apiary locations configured yet. Add your apiary coordinates to view microclimate weather."}

---

#### 4. IoT Sensor Data & Synced Hardware
${sensorRows ? `| Device Serial | Linked Stand | Status | Battery | Brood Temp | Core Humidity | Hive Weight | Acoustic Frequency |\n|:---|:---|:---|:---|:---|:---|:---|:---|\n${sensorRows}` : "No active Apisense hardware sensors paired. Pair devices in the Devices menu to stream real-time data."}

---

#### 5. Apiary Management Directives
1. **Colony Inspections:** Maintain routine frame checks during active forage flows.
2. **Data Synchronization:** Keep Apisense Sentinel IoT devices charged for continuous temperature and acoustic diagnostics.`;
    }

    return `### 🐝 Ceba AI Apiary Intelligence (Guest Preview)

You are currently in guest preview mode. Sign in to your BeeYield account to view your personalized apiary fleet, hive health diagnostics, harvest batches, and live IoT sensor data.`;
  }

  // ---------------------------------------------------------------
  // 1. HIVES DOMAIN
  // ---------------------------------------------------------------
  if (domain === "hives") {

    if (!user.isGuest && user.totalHives === 0) {
      return `### 🐝 Ceba AI Hive Diagnostic — Welcome ${user.name}

**Account Status**: Active Beekeeper Workspace (${user.email || "Registered"})  
**Managed Stands**: **0 Hives Configured**  

You currently do not have any hives registered under your account. Ceba AI is ready to monitor your colony metrics, frame inspections, and sensor data as soon as you deploy your first stands.

---

#### 🚀 3 Steps to Deploy Your Apiary in BeeYield
1. **Add Your First Apiary:** Navigate to **Apiaries** in the dashboard and register your site location to enable localized microclimate and floral bloom tracking.
2. **Register Hive Stands:** Add your hive codes (e.g. Langstroth 10-Frame or Top-Bar) and designate colony health and frame capacity.
3. **Connect IoT Hardware:** Attach Apisense Brood Sentinels to your active colonies for automated temperature, acoustic swarming alerts, and scale monitoring.`;
    }

    if (!user.isGuest && user.totalHives > 0) {
      const rows = ctx.hives.slice(0, 15).map((h) => {
        const apiary = ctx.apiaries.find((a) => a.id === h.apiary_id)?.name || h.apiary_name || "Primary Apiary";
        return `| **${h.hive_code}** | ${apiary} | ${h.hive_type || "Langstroth"} | ${h.status || "Active"} | ${h.frame_count || 10} (${h.brood_frames || 0} brood) | ${h.has_sensors ? "✅ Synced" : "Manual"} | ${h.latest_temp ? `${h.latest_temp}°C` : "N/A"} | ${h.latest_weight ? `${h.latest_weight} kg` : "N/A"} |`;
      }).join("\n");

      return `### 🐝 Ceba AI Hive Diagnostic — ${user.name}

**Account**: ${user.name} (${user.email || "Beekeeper"})  
**Managed Stands**: **${user.totalHives} Hives Configured** (${user.activeHives} Active Colonies)  
**Registered Apiaries**: ${ctx.apiaries.length} Sites  

---

#### 1. Hive Fleet Overview & Activity Matrix
| Hive Code | Apiary | Architecture | Status | Frames (Brood) | Sensor Data | Brood Temp | Scale Weight |
|:---|:---|:---|:---|:---|:---|:---|:---|
${rows}

---

#### 2. Apiary Management Directives
1. **Inspection Cadence:** Maintain biweekly frame inspections during nectar flows to assess brood pattern solidity and super space.
2. **Pest Monitoring:** Inspect bottom boards for Varroa mite counts and small hive beetles.`;
    }

    return `### 🐝 Ceba AI Hive Intelligence (Guest Preview)

You are currently in guest preview mode. Sign in to your BeeYield account to view your personalized apiary fleet, hive health diagnostics, and sensor data.`;
  }

  // ---------------------------------------------------------------
  // 2. HARVESTS DOMAIN
  // ---------------------------------------------------------------
  if (domain === "harvests") {

    if (!user.isGuest && user.totalYieldKg === 0) {
      return `### 🍯 Ceba AI Harvest Records — ${user.name}

**Account**: ${user.name} (${user.email || "Registered"})  
**Cumulative Output**: **0.0 kg** (No honey harvest records logged yet)  

You do not have any honey extraction or certified batch records recorded yet under this account.

---

#### 📝 How to Log Your First Extraction
1. **Harvest Ripe Comb:** Ensure frames are at least 75% capped with ripe honey before uncapping.
2. **Record Extraction:** Go to **Harvests** in the dashboard and enter batch date, net weight in kilograms, moisture content %, and floral nectar source.
3. **Issue Traceability QR:** BeeYield will issue a verified cryptographic batch code for your retail jars.`;
    }

    if (!user.isGuest && user.totalYieldKg > 0) {
      const rows = ctx.harvests.slice(0, 10).map((h) => {
        return `| **${h.batch_code || h.id}** | ${h.harvest_date} | **${h.quantity_kg} kg** | ${h.moisture_content_percent ? `${h.moisture_content_percent}%` : "N/A"} | ${h.nectar_source || "Wildflower"} | ${h.honey_type || "Raw Honey"} | ${h.is_verified ? "✅ Verified" : "Pending"} |`;
      }).join("\n");

      return `### 🍯 Ceba AI Harvest Records — ${user.name}

**Account**: ${user.name} (${user.email || "Beekeeper"})  
**Cumulative Output**: **${user.totalYieldKg.toFixed(1)} kg Certified Yield** across **${user.totalBatches} batches**  

---

#### 1. Certified Honey Batches & Extraction Log
| Batch Code | Harvest Date | Net Yield | Moisture Index | Floral Source | Honey Profile | Verification |
|:---|:---|:---|:---|:---|:---|:---|
${rows}

---

#### 2. Annual Production
${(() => {
          const byYear = new Map<string, { kg: number; batches: number }>();
          ctx.harvests.forEach((h) => {
            const y = String(h.harvest_date || "").slice(0, 4) || "Unknown";
            const cur = byYear.get(y) || { kg: 0, batches: 0 };
            cur.kg += Number(h.quantity_kg) || 0;
            cur.batches += 1;
            byYear.set(y, cur);
          });
          const lines = Array.from(byYear.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([y, v]) => `| **${y}** | ${v.kg.toFixed(1)} kg | ${v.batches} |`);
          return `| Year | Recorded Yield | Batches |\n|:---|:---|:---|\n${lines.join("\n")}`;
        })()}

---

#### 3. Quality Audit
* Figures above are computed from the logged batch records; moisture shows N/A where none was recorded.`;
    }

    return `### 🍯 Ceba AI Harvest Intelligence (Guest Preview)

Sign in to your BeeYield account to view your registered honey harvests, certified batch codes, and moisture analysis.`;
  }

  // ---------------------------------------------------------------
  // 3. WEATHER DOMAIN
  // ---------------------------------------------------------------
  if (domain === "weather") {
    const weatherList = Object.values(ctx.weatherByApiary);
    if (weatherList.length > 0) {
      const rows = weatherList.map((w) => {
        const pres = w.pressureHpa !== undefined
          ? `${w.pressureHpa} hPa (${w.pressureTrend || "steady"})`
          : "N/A";
        return `| **${w.apiaryName}** | **${w.outsideTemp}°C** (${w.todayMin}–${w.todayMax}°C) | **${w.outsideHumidity}%** | **${w.outsideWind} km/h** | ${pres} | ${w.next24hRainMm ?? 0} mm | ${w.conditionText} | **${w.flightViability.toUpperCase()}** |`;
      }).join("\n");

      const primary = weatherList[0];
      const weatherAnomalies = (ctx.anomalies || []).filter((a) => a.category === "weather" || a.category === "pressure");
      const anomalyBlock = weatherAnomalies.length
        ? `\n\n#### 3. Active Weather & Barometric Anomalies\n${weatherAnomalies.map((a) => `* **[${a.severity.toUpperCase()}] ${a.target} (${a.metric}):** ${a.summary} → *${a.recommendedAction}*`).join("\n")}`
        : "";
      return `### 🌦️ Ceba AI Outside Weather, Barometric Pressure & Foraging Viability

**Apiary Microclimate Grid**: Live Open-Meteo Data  
**Primary Apiary**: **${primary.apiaryName}** (${primary.outsideTemp}°C, RH ${primary.outsideHumidity}%, Pressure: ${primary.pressureHpa ?? "N/A"} hPa, Wind: ${primary.outsideWind} km/h, ${primary.conditionText})  

---

#### 1. Outside Weather & Pressure by Apiary Location
| Apiary Site | Ambient Temp | RH | Wind | Barometric Pressure | 24h Rain | Sky Condition | Flight Viability |
|:---|:---|:---|:---|:---|:---|:---|:---|
${rows}

---

#### 2. Foraging Flight & Nectar Brix Analysis
* **Status:** **${primary.flightViability.toUpperCase()}** — ${primary.flightViabilityReason}
* **Nectar °Brix Outlook:** ${primary.nectarBrixOutlook || "Standard nectar secretion conditions."}${anomalyBlock}`;
    }

    return `### 🌦️ Ceba AI Outside Weather & Foraging Viability

**Status**: No Apiary Location Configured  

To receive live microclimate data, ambient temperature ranges, and foraging flight viability assessments, please configure your apiary coordinates in the **Apiaries** dashboard.`;
  }

  // ---------------------------------------------------------------
  // 4. SENSORS DOMAIN
  // ---------------------------------------------------------------
  if (domain === "sensors") {

    if (!user.isGuest && ctx.syncedDevices.length === 0) {
      return `### 📡 Ceba AI IoT Sensor Data — ${user.name}

**Status**: No Synced IoT Devices Found  

Your account currently has no active Apisense Brood Sentinels or scale data hardware paired.

---

#### 🔌 Pairing an Apisense Sentinel IoT Device
1. Power on your Apisense Brood Sentinel near your hive stand.
2. In the BeeYield dashboard, navigate to **Devices** and click **Scan for Sensors**.
3. Select your device via Bluetooth LE or LoRaWAN to begin streaming core temperature, weight, and acoustic diagnostics.`;
    }

    if (!user.isGuest && ctx.syncedDevices.length > 0) {
      const rows = ctx.syncedDevices.map((d) => {
        return `| **${d.serial}** | ${d.hiveCode || "Assigned"} | **${d.syncStatus.toUpperCase()}** | ${nz(d.batteryPct, "%")} | **${nz(d.broodTempC, "°C")}** | ${nz(d.internalHumidityPct, "%")} | ${nz(d.pressureHpa ?? null, " hPa")} | **${nz(d.hiveWeightKg, " kg")}** | ${nz(d.acousticHz, " Hz")} |`;
      }).join("\n");

      const deltaBlock = (ctx.sensorDeltas || []).length > 0
        ? `\n\n#### 2. Recent Rate-of-Change Deltas (Temp / RH / Pressure / Weight / WCRAW)\n| Hive | Window | ΔTemp | ΔRH | ΔPressure | ΔWeight | Est. WCRAW |\n|:---|:---|:---|:---|:---|:---|:---|\n${ctx.sensorDeltas.slice(0, 10).map((dl) => `| **${dl.hiveCode}** | ${dl.windowHours}h | ${dl.tempDeltaC !== null ? `${dl.tempDeltaC >= 0 ? "+" : ""}${dl.tempDeltaC}°C` : "N/A"} | ${dl.humidityDeltaPct !== null ? `${dl.humidityDeltaPct >= 0 ? "+" : ""}${dl.humidityDeltaPct}%` : "N/A"} | ${dl.pressureDeltaHpa !== null ? `${dl.pressureDeltaHpa >= 0 ? "+" : ""}${dl.pressureDeltaHpa} hPa` : "N/A"} | ${dl.weightDeltaKg !== null ? `${dl.weightDeltaKg >= 0 ? "+" : ""}${dl.weightDeltaKg} kg` : "N/A"} | ${dl.wcrawGPerDay !== null ? `${dl.wcrawGPerDay >= 0 ? "+" : ""}${dl.wcrawGPerDay} g/day` : "N/A"} |`).join("\n")}`
        : "";

      const anomalyBlock = (ctx.anomalies || []).length > 0
        ? `\n\n#### 3. Active IoT & Weather Anomalies (${ctx.anomalies.length})\n${ctx.anomalies.slice(0, 10).map((a) => `* **[${a.severity.toUpperCase()} · ${a.category.toUpperCase()}] ${a.target} (${a.metric}):** ${a.summary} → *${a.recommendedAction}*`).join("\n")}`
        : "\n\n#### 3. Active IoT & Weather Anomalies\n* All monitored hives are within nominal brood temperature (32–37°C), humidity (40–75%), weight, and acoustic envelopes.";

      return `### 📡 Ceba AI IoT Sensor Telemetry, Deltas & Anomalies — ${user.name}

**Active Synced IoT Devices**: **${ctx.syncedDevices.length} Hardware Devices Synchronized**  

---

#### 1. Live Synced Device Fleet Data
| Device Serial | Linked Stand | Status | Battery | Brood Temp | Core RH | Pressure | Hive Weight | Acoustic Hz |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|
${rows}${deltaBlock}${anomalyBlock}`;
    }

    return `### 📡 Ceba AI IoT Sensor Data (Guest Preview)

Sign in to your account to view live data from your paired Apisense hardware IoT devices.`;
  }

  // ---------------------------------------------------------------
  // 5. GENERAL DOMAIN
  // ---------------------------------------------------------------

  if (!user.isGuest) {
    return `### 🐝 Ceba AI Apicultural Intelligence — ${user.name}

Welcome, ${user.name}. Ceba AI is personalized to your apiary workspace:
* **Hives Registered:** ${user.totalHives} Managed Hives (${user.activeHives} active colonies) across ${ctx.apiaries.length} apiaries.
* **Harvest Output:** ${user.totalYieldKg} kg recorded across ${user.totalBatches} batches.
* **IoT Hardware:** ${ctx.syncedDevices.length} synced IoT devices.

${user.totalHives === 0 ? "You can register your first apiary and hives in the dashboard to start automated monitoring." : "Ask me for colony health diagnostics, harvest records, local foraging weather, or sensor data!"}`;
  }

  return `### 🐝 Ceba AI Apicultural Intelligence

Welcome to Ceba AI. Sign in to your BeeYield account to access personalized colony diagnostics, harvest records, and live sensor data for your apiaries.`;
}

/**
 * PRD v2.4 JSON Context Schema
 */
export interface CebaScopedContextPayload {
  account_context: {
    user_id: string;
    tenant_id: string;
    user_name: string;
    role: string;
  };
  active_apiaries: Array<{
    apiary_id: string;
    apiary_name: string;
    hive_count: number;
    /** null when no live weather node/reading exists for this apiary. */
    inland_weather_node: {
      node_id: string;
      temp_c: number;
      humidity_pct: number;
      barometric_press_hpa: number | null;
      bloom_status: string | null;
    } | null;
  }>;
  queried_hives_telemetry: Array<{
    hive_id: string;
    hive_name: string;
    colony_vigour_score: number | null;
    /** Values are null when no sensor reading exists — never placeholder numbers. */
    in_hive_metrics: {
      brood_temp_c: number | null;
      humidity_pct: number | null;
      weight_kg: number | null;
      daily_weight_delta_kg: number | null;
      acoustic_frequency_hz: number | null;
      pest_flag: string;
    };
  }>;
  active_harvest_batches: Array<{
    batch_id: string;
    crop_type: string;
    target_harvest_date: string;
    compliance_passport_status: string;
  }>;
}

/**
 * Builds the structured JSON payload strictly matching PRD Section 5 schema.
 * Every value is derived from the user's own records; unknowns are null.
 */
export function buildCebaScopedContextPayload(ctx: CebaTelemetryContext): CebaScopedContextPayload {
  const isTimothy = ctx.user.isTimothy;
  const tenantId = isTimothy ? "tnt_kibwezi_farm" : (ctx.user.id ? `tnt_${ctx.user.id}` : "tnt_guest");

  const activeApiaries = ctx.apiaries.map((ap) => {
    const weather = ctx.weatherByApiary[ap.id];
    return {
      apiary_id: ap.id,
      apiary_name: ap.name,
      hive_count: ap.hive_count ?? ctx.hives.filter((h) => h.apiary_id === ap.id).length,
      inland_weather_node: weather
        ? {
          node_id: `node_w_${ap.id.slice(0, 4)}`,
          temp_c: weather.outsideTemp,
          humidity_pct: weather.outsideHumidity,
          barometric_press_hpa: weather.pressureHpa ?? null,
          bloom_status: ctx.bloomPhenology?.stageLabel ?? null,
        }
        : null,
    };
  });

  const queriedHivesTelemetry = ctx.hives.map((h, idx) => {
    const matchedDev = ctx.syncedDevices.find((d) => d.hiveId === h.id || d.hiveCode === h.hive_code);
    const matchedDelta = (ctx.sensorDeltas || []).find((dl) => dl.hiveId === h.id || dl.hiveCode === h.hive_code);
    const hiveAnomaly = (ctx.anomalies || []).find((a) => a.target === h.hive_code || a.target === matchedDev?.hiveCode);
    return {
      hive_id: h.id || `hv_${idx + 1}`,
      hive_name: (h as any).hive_name || (h as any).nickname || (h as any).name || h.hive_code || `Hive #${idx + 1}`,
      colony_vigour_score: null,
      in_hive_metrics: {
        brood_temp_c: matchedDev?.broodTempC ?? h.latest_temp ?? null,
        humidity_pct: matchedDev?.internalHumidityPct ?? h.latest_humidity ?? null,
        weight_kg: matchedDev?.hiveWeightKg ?? h.latest_weight ?? null,
        daily_weight_delta_kg: matchedDelta?.weightDeltaKg ?? null,
        acoustic_frequency_hz: matchedDev?.acousticHz ?? null,
        pest_flag: hiveAnomaly ? `${hiveAnomaly.category}: ${hiveAnomaly.summary}` : "No pest data recorded",
      },
    };
  });

  const activeHarvestBatches = ctx.batches.slice(0, 3).map((b: any) => ({
    batch_id: b.batch_code || b.id || "",
    crop_type: b.honey_type || "Honey",
    target_harvest_date: b.harvest_date || "",
    compliance_passport_status: (b.verified ?? b.is_verified ?? b.blockchain_verified) ? "Verified" : "Pending",
  }));

  return {
    account_context: {
      user_id: ctx.user.id || "usr_anon",
      tenant_id: tenantId,
      user_name: ctx.user.name,
      role: isTimothy ? "Owner" : "Commercial Farmer",
    },
    active_apiaries: activeApiaries,
    queried_hives_telemetry: queriedHivesTelemetry,
    active_harvest_batches: activeHarvestBatches,
  };
}

export interface StandardizedDiagnosticResponse {
  alert_level: "INFO" | "WARNING" | "CRITICAL";
  primary_issue: string;
  formatted_rationale: string;
  action_plan: string[];
  telemetry_snapshot: Record<string, string | number>;
}

export interface CebaChatResponse {
  response: string;
  context_payload: CebaScopedContextPayload;
  latency_ms: number;
  model: string;
  audit_logged?: boolean;
  target_decision?: "STUDENT" | "TEACHER";
  routing_reason?: string;
  standardized_response?: StandardizedDiagnosticResponse;
}

/**
 * Executes a scoped CEBA AI query against the configured FastAPI `/ceba/chat` endpoint
 * (`API_BASE_URL`), with automatic serverless fallback to `/api/public/beegpt` when the
 * FastAPI backend is not mounted (e.g., Vercel serverless deployments).
 */
export async function executeCebaScopedChat(
  query: string,
  token?: string
): Promise<CebaChatResponse> {
  const startedAt = Date.now();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const primaryUrl = `${API_BASE_URL}/ceba/chat`;
  try {
    const res = await fetch(primaryUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ query }),
    });

    if (res.ok) {
      return await res.json();
    }
    // Only fall back when the FastAPI route is unmounted or unavailable (404/405/502/503)
    if (![404, 405, 502, 503].includes(res.status)) {
      throw new Error(`CEBA AI Chat failed with status ${res.status}`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("CEBA AI Chat failed with status")) {
      throw err;
    }
  }

  // Verified serverless fallback via /api/public/beegpt using live scoped context
  const ctx = await getCebaTelemetryContext();
  const contextPayload = buildCebaScopedContextPayload(ctx);
  const compactCtx = compactCebaTelemetryContext(ctx);

  try {
    const fallbackResp = await fetch("/api/public/beegpt", {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages: [{ role: "user", content: query }],
        promptVariant: "baseline",
        telemetryContext: compactCtx,
      }),
    });

    if (fallbackResp.ok && fallbackResp.body) {
      const reader = fallbackResp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      let done = false;
      while (!done) {
        const { done: rd, value } = await reader.read();
        if (rd) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const payloadStr = line.slice(6).trim();
          if (payloadStr === "[DONE]") {
            done = true;
            break;
          }
          try {
            const parsed = JSON.parse(payloadStr);
            const chunk = parsed?.choices?.[0]?.delta?.content;
            if (typeof chunk === "string") acc += chunk;
          } catch {
            // partial JSON line
          }
        }
      }
      if (acc.trim()) {
        const providerModel =
          fallbackResp.headers.get("X-Ceba-Model") ||
          fallbackResp.headers.get("X-Ceba-Provider") ||
          "ceba-serverless-sse";
        return {
          response: acc.trim(),
          context_payload: contextPayload,
          latency_ms: Date.now() - startedAt,
          model: providerModel,
          audit_logged: false,
          target_decision: "TEACHER",
          routing_reason: "serverless_beegpt_fallback",
        };
      }
    }
  } catch {
    // Fall through to deterministic grounded synthesis
  }

  return {
    response: synthesizeCebaAnswer(query, ctx),
    context_payload: contextPayload,
    latency_ms: Date.now() - startedAt,
    model: "deterministic-local-synthesis",
    audit_logged: false,
    target_decision: "STUDENT",
    routing_reason: "deterministic_offline_fallback",
  };
}


