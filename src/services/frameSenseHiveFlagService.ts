/**
 * FrameSense -> Hive Automatic Flagging & User-End Sync Service
 * =============================================================
 * Whenever a FrameSense analysis linked to a specific hive detects Varroa mites
 * or comb/colony irregularities (DWV, AFB/EFB, chalkbrood, SHB, wax moth,
 * spotty brood <75%, queen cells, or robbing), this service automatically:
 *   1. Persists the per-hive flag in localStorage (instant offline/refresh state).
 *   2. Updates the linked hive record in Supabase (`status: "needs_attention"` or `"active"`)
 *      and logs an inspection/alert record when flagged.
 *   3. Invalidates React Query `"hives"` cache via `notifyBeeYieldDataUpdated("hives")`
 *      and broadcasts a live `beeyield:framesense-hive-flag` window event so hive cards
 *      update immediately on the user's screen.
 */

import { beeyieldService } from "@/services/beeyieldService";
import { notifyBeeYieldDataUpdated } from "@/lib/beeyield-data-sync";
import { supabase } from "@/integrations/supabase/client";
import type { ImageAnalysisResponse } from "@/services/imageAnalysisService";
import type { FrameSenseAnalysis as EngineFrameSenseAnalysis } from "@/lib/framesense-engine";

export type HiveFlagSeverity = "healthy" | "warning" | "critical";

export interface FrameSenseIrregularityItem {
  code:
    | "varroa_mites"
    | "dwv"
    | "foulbrood"
    | "brood_irregularity"
    | "pest_intrusion"
    | "queen_swarm_risk"
    | "low_reserves";
  label: string;
  severity: "warning" | "critical";
  detail: string;
}

export interface HiveFrameSenseFlag {
  hiveId: string;
  hiveCode: string;
  flagged: boolean;
  severity: HiveFlagSeverity;
  miteDetected: boolean;
  miteCount: number;
  varroaIlePct: number | null;
  broodPct: number | null;
  flags: FrameSenseIrregularityItem[];
  summary: string;
  recommendedAction: string;
  updatedAt: string;
  source: "framesense_tool" | "framesense_panel" | "beevision_cv";
}

const HIVE_FLAGS_STORAGE_KEY = "beeyield_framesense_hive_flags_v1";
export const FRAMESENSE_HIVE_FLAG_EVENT = "beeyield:framesense-hive-flag";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getAllHiveFrameSenseFlags(): Record<string, HiveFrameSenseFlag> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(HIVE_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getHiveFrameSenseFlag(
  hiveId?: string | null,
  hiveCode?: string | null,
): HiveFrameSenseFlag | null {
  const all = getAllHiveFrameSenseFlags();
  if (hiveId && all[hiveId]) return all[hiveId];
  if (hiveCode) {
    const lower = hiveCode.toLowerCase();
    const match = Object.values(all).find(
      (item) => item.hiveCode.toLowerCase() === lower || item.hiveId.toLowerCase() === lower,
    );
    if (match) return match;
  }
  return null;
}

export function subscribeToHiveFrameSenseFlags(
  listener: (flags: Record<string, HiveFrameSenseFlag>) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener(getAllHiveFrameSenseFlags());
  window.addEventListener(FRAMESENSE_HIVE_FLAG_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(FRAMESENSE_HIVE_FLAG_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/**
 * Evaluates a real BeeVision / `/api/v1/image/analyze` response for mites and irregularities.
 */
export function evaluateCvAnalysisForHiveFlags(params: {
  hiveId: string;
  hiveCode: string;
  cv: ImageAnalysisResponse;
  source?: HiveFrameSenseFlag["source"];
}): HiveFrameSenseFlag {
  const { hiveId, hiveCode, cv, source = "framesense_tool" } = params;
  const flags: FrameSenseIrregularityItem[] = [];
  const res = cv.results;

  const detections = Array.isArray(res?.detections) ? res.detections : [];
  const indicators = Array.isArray(res?.disease_indicators) ? res.disease_indicators : [];
  const predictedLabel = res?.predicted_health_display_name || res?.predicted_health_class || res?.health_status || "";

  const labelText = [
    predictedLabel,
    ...indicators.map((i) => i.disease || ""),
    ...detections.map((d) => `${d.label || ""} ${d.health || ""}`),
  ]
    .join(" ")
    .toLowerCase();

  const miteDets = detections.filter((d) =>
    /varroa|mite/i.test(`${d.label || ""} ${d.health || ""}`),
  );
  const miteIndicator = indicators.find((i) => /varroa|mite/i.test(i.disease || ""));
  const varroaIlePct =
    typeof res?.scientific_metrics?.varroa_ile_pct === "number"
      ? res.scientific_metrics.varroa_ile_pct
      : null;

  const miteDetected =
    miteDets.length > 0 ||
    Boolean(miteIndicator && miteIndicator.probability >= 0.35) ||
    (varroaIlePct !== null && varroaIlePct >= 2.0) ||
    /varroa/.test(predictedLabel.toLowerCase());

  const miteCount = Math.max(
    miteDets.length,
    miteIndicator?.affected_bees?.length || 0,
    miteDetected ? 1 : 0,
  );

  if (miteDetected) {
    const isCriticalMite =
      (varroaIlePct !== null && varroaIlePct >= 3.0) ||
      miteCount >= 2 ||
      res?.health_status === "Critical" ||
      /high|critical/i.test(miteIndicator?.severity || "");
    flags.push({
      code: "varroa_mites",
      label: "Varroa Mites Detected",
      severity: isCriticalMite ? "critical" : "warning",
      detail:
        varroaIlePct !== null
          ? `Visual ILE ${varroaIlePct.toFixed(1)}% (${miteCount} detection${miteCount === 1 ? "" : "s"}). Confirm with COLOSS 300-bee alcohol/soap wash.`
          : `${miteCount} Varroa mite detection${miteCount === 1 ? "" : "s"} flagged on comb/bees. Confirm with 300-bee wash before treatment.`,
    });
  }

  if (/deformed\s*wing|\bdwv\b/i.test(labelText)) {
    flags.push({
      code: "dwv",
      label: "Deformed Wing (DWV)",
      severity: "critical",
      detail: "Deformed wing signs detected — strongly correlated with elevated Varroa load.",
    });
  }

  if (/foulbrood|\bafb\b|\befb\b/i.test(labelText)) {
    flags.push({
      code: "foulbrood",
      label: "Suspected Foulbrood",
      severity: "critical",
      detail: "Brood capping irregularity consistent with AFB/EFB. Perform matchstick ropiness test and isolate tools.",
    });
  }

  if (/chalkbrood|sacbrood|spotty\s*brood|brood\s*anomal|disease/i.test(labelText)) {
    flags.push({
      code: "brood_irregularity",
      label: "Brood Pattern Irregularity",
      severity: "warning",
      detail: "Irregular or stressed brood pattern flagged — check hygienic uncapping, nutrition, and comb age.",
    });
  }

  if (/small\s*hive\s*beetle|\bshb\b|wax\s*moth|\bant\b|robbing|wasp|invader/i.test(labelText)) {
    flags.push({
      code: "pest_intrusion",
      label: "Hive Pest / Robbing Irregularity",
      severity: /robbing|wasp|beetle|shb/i.test(labelText) ? "critical" : "warning",
      detail: "Pest or robbing activity detected on frame/entrance — inspect traps, entrance reducer, and stand moats.",
    });
  }

  if (
    flags.length === 0 &&
    (res?.health_status === "Critical" || res?.health_status === "Warning")
  ) {
    flags.push({
      code: "brood_irregularity",
      label: predictedLabel || "Colony Irregularity",
      severity: res.health_status === "Critical" ? "critical" : "warning",
      detail: indicators[0]?.disease || "FrameSense vision flagged a non-healthy colony indicator.",
    });
  }

  const flagged = flags.length > 0;
  const severity: HiveFlagSeverity = !flagged
    ? "healthy"
    : flags.some((f) => f.severity === "critical")
      ? "critical"
      : "warning";

  const summary = flagged
    ? flags.map((f) => f.label).join(" • ")
    : "No mites or comb irregularities detected";

  const recommendedAction =
    res?.recommendations?.[0] ||
    (miteDetected
      ? "Run a COLOSS 300-bee alcohol/soap wash and apply honey-flow-safe organic IPM if >=2%."
      : flagged
        ? "Inspect brood frames, verify queenrightness, and check food stores."
        : "Maintain routine 14-day FrameSense monitoring.");

  return {
    hiveId,
    hiveCode,
    flagged,
    severity,
    miteDetected,
    miteCount,
    varroaIlePct,
    broodPct: null,
    flags,
    summary,
    recommendedAction,
    updatedAt: new Date().toISOString(),
    source,
  };
}

/**
 * Evaluates a 4-layer FrameSense engine result (`FrameSensePanel`) for irregularities.
 */
export function evaluateEngineAnalysisForHiveFlags(params: {
  hiveId: string;
  hiveCode?: string;
  analysis: EngineFrameSenseAnalysis;
  miteDetected?: boolean;
  miteCount?: number;
}): HiveFrameSenseFlag {
  const { hiveId, analysis, miteDetected = false, miteCount = 0 } = params;
  const hiveCode = params.hiveCode || hiveId;
  const flags: FrameSenseIrregularityItem[] = [];

  const summaryText = (analysis.aiSummary || "").toLowerCase();
  const hasMiteSignal = miteDetected || miteCount > 0 || /varroa|mite/i.test(summaryText);

  if (hasMiteSignal) {
    flags.push({
      code: "varroa_mites",
      label: "Varroa Mites Flagged",
      severity: "critical",
      detail: "Mite signs detected on comb analysis — verify with a COLOSS 300-bee alcohol/soap wash.",
    });
  }

  if (analysis.combFound && analysis.broodAreaPct > 0 && analysis.broodAreaPct < 35 && analysis.emptyAreaPct > 35) {
    flags.push({
      code: "brood_irregularity",
      label: "Spotty / Low Brood Solidity",
      severity: "warning",
      detail: `Brood area ${analysis.broodAreaPct.toFixed(1)}% with ${analysis.emptyAreaPct.toFixed(1)}% empty cells — check Varroa uncapping, nutrition, and queen laying.`,
    });
  }

  if (analysis.queenCellCount > 0) {
    flags.push({
      code: "queen_swarm_risk",
      label: `${analysis.queenCellCount} Queen Cell${analysis.queenCellCount > 1 ? "s" : ""} Spotted`,
      severity: "warning",
      detail: "Charged queen cells detected — check for swarm preparation or supersedure.",
    });
  }

  if (analysis.combFound && analysis.reservesAreaPct < 10) {
    flags.push({
      code: "low_reserves",
      label: "Low Food Reserves (<10%)",
      severity: "warning",
      detail: `Food reserves at ${analysis.reservesAreaPct.toFixed(1)}% — consider 2:1 dusk syrup feeding if no honey supers are on.`,
    });
  }

  const flagged = flags.length > 0;
  const severity: HiveFlagSeverity = !flagged
    ? "healthy"
    : flags.some((f) => f.severity === "critical")
      ? "critical"
      : "warning";

  return {
    hiveId,
    hiveCode,
    flagged,
    severity,
    miteDetected: hasMiteSignal,
    miteCount: hasMiteSignal ? Math.max(1, miteCount) : 0,
    varroaIlePct: null,
    broodPct: analysis.broodAreaPct,
    flags,
    summary: flagged ? flags.map((f) => f.label).join(" • ") : "Healthy comb balance",
    recommendedAction: hasMiteSignal
      ? "Confirm Varroa load with a 300-bee alcohol/soap wash and run honey-flow-safe IPM."
      : flagged
        ? flags[0].detail
        : "Continue routine inspection cadence.",
    updatedAt: new Date().toISOString(),
    source: "framesense_panel",
  };
}

/**
 * Automatically persists the flag to the linked hive, updates Supabase hive status &
 * alerts, invalidates React Query caches, and notifies the live UI.
 */
export async function syncFrameSenseFlagsToHive(
  flag: HiveFrameSenseFlag,
): Promise<HiveFrameSenseFlag> {
  // 1. Persist locally keyed by hiveId so UI reflects flag immediately & offline
  if (typeof window !== "undefined") {
    try {
      const existing = getAllHiveFrameSenseFlags();
      existing[flag.hiveId] = flag;
      window.localStorage.setItem(HIVE_FLAGS_STORAGE_KEY, JSON.stringify(existing));
      window.dispatchEvent(
        new CustomEvent(FRAMESENSE_HIVE_FLAG_EVENT, { detail: flag }),
      );
    } catch {
      // Ignore storage errors
    }
  }

  // 2. Update linked hive status in Supabase when hiveId is a real backend UUID
  if (UUID_RE.test(flag.hiveId)) {
    try {
      const nextStatus = flag.flagged ? "needs_attention" : "active";
      await beeyieldService.updateHive(flag.hiveId, {
        status: nextStatus,
        notes: flag.flagged
          ? `[FrameSense Flag ${flag.updatedAt.slice(0, 10)}] ${flag.summary} — ${flag.recommendedAction}`
          : undefined,
      } as any);
      notifyBeeYieldDataUpdated("hives");
    } catch {
      // Non-blocking (offline or read-only demo hive)
    }
  }

  // 3. Log alert record to Supabase when flagged (non-blocking)
  if (flag.flagged && supabase) {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData?.user?.id;
      if (userId) {
        await (supabase as any).from("inspections").insert({
          user_id: userId,
          hive_id: UUID_RE.test(flag.hiveId) ? flag.hiveId : null,
          hive_label: flag.hiveCode,
          colony_health: flag.severity === "critical" ? "Critical" : "Monitor",
          notes: `[Auto-Flagged by FrameSense] ${flag.summary}`,
          ai_insights: flag.recommendedAction,
          inspected_on: flag.updatedAt.slice(0, 10),
        });
      }
    } catch {
      // Non-blocking
    }
  }

  return flag;
}
