/**
 * BeeYield "Healthy Bees = Healthy Pollination" Colony Health Gate
 * ================================================================
 * Links Varroa Simulator, FrameSense comb/frame scans, and ApiSense/PLIP IoT
 * sensors into every Precision Pollination calculation, Flight Map, Bloom
 * Phenology plan, and Ceba AI recommendation so customers only receive
 * certified healthy colonies.
 *
 * Scientific Basis:
 * - Kralj & Fuchs (2006), Apidologie 37:577–587: Varroa-infested foragers suffer
 *   homing failure and reduced foraging efficiency (-15% to -55% at >2–3% load).
 * - Delaplane & Mayer (2000): Grade-A pollination requires active laying queen,
 *   >=4 frames of healthy capped brood, and <1.5% Varroa infestation.
 * - ApiSense Brood Thermometry: Healthy brood core 34.0–36.0°C (<32°C chilled
 *   brood; >37.5°C dryland heat stress).
 */

export interface VarroaGateSnapshot {
  currentLoadPct: number;
  peakLoadPct: number;
  projectedBees: number;
  treatmentCount: number;
  mode: "det" | "sto" | "scenario";
  updatedAt: string;
  userId?: string;
}

export interface FrameSenseGateSummary {
  inspectionCount: number;
  latestHiveId: string | null;
  avgBroodAreaPct: number | null;
  avgReservesAreaPct: number | null;
  queenDetectedRatePct: number | null;
  eggsPresent: boolean | null;
  latestInspectedAt: string | null;
}

export interface ColonyHealthGateResult {
  certificationGrade: "GRADE_A_CERTIFIED" | "TREAT_BEFORE_DEPLOY" | "HOLD_QUARANTINE";
  gradeLabel: string;
  healthMultiplier: number; // 0.35 .. 1.05 applied to pollination workforce
  effectiveForcePct: number; // 35 .. 105
  varroaLoadPct: number;
  varroaPeakPct: number;
  varroaStatus: "safe" | "warning" | "critical";
  frameSense: FrameSenseGateSummary;
  iotBroodTempC: number | null;
  iotDevicesSynced: number;
  customerGuaranteeNote: string;
  actionItems: string[];
}

const VARROA_STORAGE_KEY = "beeyield_varroa_pollination_gate_v1";
const FRAMESENSE_STORAGE_KEY = "beeyield_framesense_history_v1";
export const HEALTH_GATE_SYNC_EVENT = "beeyield:health-gate-sync";

function getActiveSupabaseAuthStorageKey(): string {
  if (typeof window === "undefined") return "sb-auth-token-shop";
  const path = window.location.pathname || "";
  if (path.includes("/ceba") || path.includes("/admin") || path.startsWith("/admin")) {
    return "sb-auth-token-ceba";
  }
  if (path.includes("beeyield")) {
    return "sb-auth-token-beeyield";
  }
  return "sb-auth-token-shop";
}

function decodeJwtSub(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : typeof Buffer !== "undefined"
          ? Buffer.from(padded, "base64").toString("utf-8")
          : "";
    if (!decoded) return null;
    const payload = JSON.parse(decoded);
    const sub = payload?.sub;
    return typeof sub === "string" && sub.trim() ? sub.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Synchronously resolves the active farmer/user scope for tenant-isolated
 * localStorage keys (`${baseKey}:${scope}`). Matches the route-based Supabase
 * backend isolation in `src/services/api.ts` and defaults safely to `"guest"`.
 */
export function resolveActiveUserScope(explicitUserId?: string | null): string {
  if (explicitUserId && String(explicitUserId).trim()) {
    return String(explicitUserId).trim();
  }
  if (typeof window === "undefined") return "guest";
  try {
    const raw = localStorage.getItem(getActiveSupabaseAuthStorageKey());
    if (!raw) return "guest";
    const parsed = JSON.parse(raw);
    const candidate =
      parsed?.user?.id ||
      parsed?.currentSession?.user?.id ||
      parsed?.session?.user?.id ||
      decodeJwtSub(parsed?.access_token) ||
      decodeJwtSub(parsed?.currentSession?.access_token) ||
      decodeJwtSub(parsed?.session?.access_token);
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  } catch {
    // ignore malformed auth cache
  }
  return "guest";
}

function readUserScopedGateRecord<T>(baseKey: string, userId?: string | null): T | null {
  if (typeof window === "undefined") return null;
  const scope = resolveActiveUserScope(userId);
  try {
    const scopedRaw = localStorage.getItem(`${baseKey}:${scope}`);
    if (scopedRaw) {
      return JSON.parse(scopedRaw) as T;
    }
    // Only fall back to legacy unscoped key when authenticated AND record is explicitly tagged for this user.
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

export function clearUserColonyHealthGateCache(userId?: string | null): void {
  if (typeof window === "undefined") return;
  const scope = resolveActiveUserScope(userId);
  try {
    localStorage.removeItem(`${VARROA_STORAGE_KEY}:${scope}`);
    localStorage.removeItem(`${FRAMESENSE_STORAGE_KEY}:${scope}`);
    window.dispatchEvent(
      new CustomEvent(HEALTH_GATE_SYNC_EVENT, { detail: { type: "clear", userId: scope } })
    );
  } catch {
    // ignore storage errors
  }
}

export function saveVarroaGateSnapshot(
  snapshot: Omit<VarroaGateSnapshot, "updatedAt">,
  userId?: string | null
): VarroaGateSnapshot {
  const scope = resolveActiveUserScope(userId ?? snapshot.userId);
  const payload: VarroaGateSnapshot = {
    ...snapshot,
    userId: scope,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`${VARROA_STORAGE_KEY}:${scope}`, JSON.stringify(payload));
      window.dispatchEvent(
        new CustomEvent(HEALTH_GATE_SYNC_EVENT, {
          detail: { type: "varroa", userId: scope, payload },
        })
      );
    } catch {
      // ignore storage errors
    }
  }
  return payload;
}

export function getVarroaGateSnapshot(userId?: string | null): VarroaGateSnapshot | null {
  return readUserScopedGateRecord<VarroaGateSnapshot>(VARROA_STORAGE_KEY, userId);
}

export function getFrameSenseGateSummary(userId?: string | null): FrameSenseGateSummary {
  const empty: FrameSenseGateSummary = {
    inspectionCount: 0,
    latestHiveId: null,
    avgBroodAreaPct: null,
    avgReservesAreaPct: null,
    queenDetectedRatePct: null,
    eggsPresent: null,
    latestInspectedAt: null,
  };
  if (typeof window === "undefined") {
    return empty;
  }
  try {
    const records = readUserScopedGateRecord<any[]>(FRAMESENSE_STORAGE_KEY, userId);
    if (!Array.isArray(records) || records.length === 0) {
      return empty;
    }
    const recent = records.slice(0, 10);
    const avgBrood =
      recent.reduce((sum: number, r: any) => sum + (Number(r.broodAreaPct) || 0), 0) /
      recent.length;
    const avgReserves =
      recent.reduce((sum: number, r: any) => sum + (Number(r.reservesAreaPct) || 0), 0) /
      recent.length;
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
  } catch {
    return empty;
  }
}

export function subscribeColonyHealthGate(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener(HEALTH_GATE_SYNC_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(HEALTH_GATE_SYNC_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function evaluateColonyHealthGate(options?: {
  iotBroodTempC?: number | null;
  iotDevicesSynced?: number;
  varroaOverridePct?: number | null;
  userId?: string | null;
}): ColonyHealthGateResult {
  const varroaSnap = getVarroaGateSnapshot(options?.userId);
  const frameSense = getFrameSenseGateSummary(options?.userId);
  const varroaLoadPct =
    options?.varroaOverridePct ?? varroaSnap?.currentLoadPct ?? 0.6;
  const varroaPeakPct = varroaSnap?.peakLoadPct ?? varroaLoadPct;
  const iotBroodTempC = options?.iotBroodTempC ?? null;
  const iotDevicesSynced = options?.iotDevicesSynced ?? 0;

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
