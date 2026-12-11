/**
 * BeeYield Longitudinal FrameSense Persistence & Trend Service (Step #2)
 * ======================================================================
 * Persists every FrameSense 4-layer inspection to Supabase (`framesense_inspections`)
 * with automatic offline localStorage fallback, and computes multi-inspection colony
 * trends (only flagging changes exceeding normal frame-to-frame variance).
 */

import { supabase } from "@/integrations/supabase/client";
import type { FrameSenseAnalysis } from "@/lib/framesense-engine";
import {
  evaluateEngineAnalysisForHiveFlags,
  syncFrameSenseFlagsToHive,
} from "@/services/frameSenseHiveFlagService";

export interface LongitudinalFrameSenseRecord {
  id: string;
  hiveId: string;
  hiveType: "langstroth" | "ktbh" | "log";
  inspectionMode: "quick" | "complete";
  broodAreaPct: number;
  reservesAreaPct: number;
  emptyAreaPct: number;
  unreadPct: number;
  totalCells: number;
  workersCount: number;
  dronesCount: number;
  queenDetected: boolean;
  queenCellCount: number;
  eggsPresent: boolean;
  inspectedAt: string;
  syncedToCloud: boolean;
}

export interface ColonyTrendSummary {
  inspectionCount: number;
  broodDeltaPct: number | null;
  reservesDeltaPct: number | null;
  beeDelta: number | null;
  significantChangeFlag: boolean;
  trendNarrative: string;
}

const LOCAL_STORAGE_KEY = "beeyield_framesense_history_v1";

function readLocalHistory(): LongitudinalFrameSenseRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(records: LongitudinalFrameSenseRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveFrameSenseInspection(
  hiveId: string,
  analysis: FrameSenseAnalysis,
  options?: {
    hiveType?: "langstroth" | "ktbh" | "log";
    inspectionMode?: "quick" | "complete";
    apiaryName?: string;
  },
): Promise<LongitudinalFrameSenseRecord> {
  const hiveType = options?.hiveType ?? "ktbh";
  const inspectionMode = options?.inspectionMode ?? "quick";
  const nowIso = new Date().toISOString();
  let synced = false;
  let recordId = `fs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id;
    if (userId) {
      const { data, error } = await (supabase as any)
        .from("framesense_inspections")
        .insert({
          user_id: userId,
          hive_id: hiveId,
          apiary_name: options?.apiaryName ?? null,
          hive_type: hiveType,
          inspection_mode: inspectionMode,
          comb_found: analysis.combFound,
          comb_area_fraction: analysis.combAreaFraction,
          readable_pct: analysis.readablePct,
          unread_pct: analysis.unreadPct,
          brood_area_pct: analysis.broodAreaPct,
          reserves_area_pct: analysis.reservesAreaPct,
          empty_area_pct: analysis.emptyAreaPct,
          total_cells: analysis.totalCells,
          workers_count: analysis.workersCount,
          drones_count: analysis.dronesCount,
          queen_detected: analysis.queenDetected,
          queen_cell_count: analysis.queenCellCount,
          queen_cup_count: analysis.queenCupCount,
          eggs_present: analysis.indicators.eggsPresent,
          ai_enhanced: analysis.aiEnhanced,
          cell_counts_json: analysis.cellCounts,
          area_percentages_json: analysis.areaPercentages,
          ai_summary: analysis.aiSummary ?? null,
          inspected_at: nowIso,
        })
        .select("id")
        .single();

      if (!error && data?.id) {
        recordId = String(data.id);
        synced = true;
      }
    }
  } catch {
    // Offline fallback — stored locally below
  }

  const record: LongitudinalFrameSenseRecord = {
    id: recordId,
    hiveId,
    hiveType,
    inspectionMode,
    broodAreaPct: analysis.broodAreaPct,
    reservesAreaPct: analysis.reservesAreaPct,
    emptyAreaPct: analysis.emptyAreaPct,
    unreadPct: analysis.unreadPct,
    totalCells: analysis.totalCells,
    workersCount: analysis.workersCount,
    dronesCount: analysis.dronesCount,
    queenDetected: analysis.queenDetected,
    queenCellCount: analysis.queenCellCount,
    eggsPresent: analysis.indicators.eggsPresent,
    inspectedAt: nowIso,
    syncedToCloud: synced,
  };

  const existing = readLocalHistory().filter((r) => r.id !== record.id);
  writeLocalHistory([record, ...existing]);

  // Automatically evaluate irregularities and flag the linked hive on user end
  const hiveFlag = evaluateEngineAnalysisForHiveFlags({
    hiveId,
    hiveCode: hiveId,
    analysis,
  });
  void syncFrameSenseFlagsToHive(hiveFlag);

  return record;
}

export async function listHiveFrameSenseHistory(
  hiveId: string,
): Promise<LongitudinalFrameSenseRecord[]> {
  const local = readLocalHistory().filter((r) => r.hiveId === hiveId);
  try {
    const { data, error } = await (supabase as any)
      .from("framesense_inspections")
      .select("*")
      .eq("hive_id", hiveId)
      .order("inspected_at", { ascending: false })
      .limit(30);

    if (!error && Array.isArray(data) && data.length > 0) {
      const cloud: LongitudinalFrameSenseRecord[] = data.map((row: any) => ({
        id: String(row.id),
        hiveId: String(row.hive_id),
        hiveType: row.hive_type || "ktbh",
        inspectionMode: row.inspection_mode || "quick",
        broodAreaPct: Number(row.brood_area_pct || 0),
        reservesAreaPct: Number(row.reserves_area_pct || 0),
        emptyAreaPct: Number(row.empty_area_pct || 0),
        unreadPct: Number(row.unread_pct || 0),
        totalCells: Number(row.total_cells || 0),
        workersCount: Number(row.workers_count || 0),
        dronesCount: Number(row.drones_count || 0),
        queenDetected: Boolean(row.queen_detected),
        queenCellCount: Number(row.queen_cell_count || 0),
        eggsPresent: Boolean(row.eggs_present),
        inspectedAt: String(row.inspected_at || row.created_at),
        syncedToCloud: true,
      }));
      const cloudIds = new Set(cloud.map((c) => c.id));
      return [...cloud, ...local.filter((l) => !cloudIds.has(l.id))];
    }
  } catch {
    // Offline fallback
  }
  return local;
}

export function computeColonyTrend(
  history: LongitudinalFrameSenseRecord[],
): ColonyTrendSummary {
  if (history.length < 2) {
    return {
      inspectionCount: history.length,
      broodDeltaPct: null,
      reservesDeltaPct: null,
      beeDelta: null,
      significantChangeFlag: false,
      trendNarrative:
        history.length === 1
          ? "Baseline inspection recorded. Capture a follow-up frame in 14 days to track colony development."
          : "No inspections saved yet for this hive.",
    };
  }

  const latest = history[0];
  const prev = history[1];
  const broodDelta = Number((latest.broodAreaPct - prev.broodAreaPct).toFixed(1));
  const reservesDelta = Number((latest.reservesAreaPct - prev.reservesAreaPct).toFixed(1));
  const beeDelta =
    latest.workersCount + latest.dronesCount - (prev.workersCount + prev.dronesCount);

  // Flag only when change exceeds normal frame-to-frame variance (>=12% brood or >=15% reserves)
  const significant = Math.abs(broodDelta) >= 12 || Math.abs(reservesDelta) >= 15;
  let narrative = `Brood ${broodDelta >= 0 ? "+" : ""}${broodDelta}%, Reserves ${
    reservesDelta >= 0 ? "+" : ""
  }${reservesDelta}% vs. prior inspection.`;
  if (broodDelta <= -12) {
    narrative += " Significant brood contraction — check queen laying, Varroa, and nectar dearth.";
  } else if (broodDelta >= 12) {
    narrative += " Strong brood expansion — prepare supering or swarm prevention.";
  }

  return {
    inspectionCount: history.length,
    broodDeltaPct: broodDelta,
    reservesDeltaPct: reservesDelta,
    beeDelta,
    significantChangeFlag: significant,
    trendNarrative: narrative,
  };
}
