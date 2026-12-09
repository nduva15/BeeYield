/**
 * BeeVision Active-Learning Ground-Truth Queue & Per-Hive Longitudinal Baseline
 * ==============================================================================
 * Exact visual parity with Edge Sound Analysis (`bee-sound-offline-queue.ts` &
 * `bee-sound-baseline.ts`):
 *   1. Stores 1-tap physical inspection verification labels (`confirmed`,
 *      `false_alarm`, `uncertain`) per user offline in localStorage, with JSONL
 *      export for Kenyan/East African hive fine-tuning (PRD Section 5).
 *   2. Tracks per-hive longitudinal visual scan history to flag recurring alerts
 *      or optical quality drops (`Stable`, `Watch`, `Alert Escalation`).
 */

export type VisionVerificationVerdict = "confirmed" | "false_alarm" | "uncertain";

export interface VisionGroundTruthEntry {
  id: string;
  userId: string;
  scanId: string;
  hiveLabel: string;
  hiveType: string;
  county: string;
  mode: string;
  opticalVerdict: string;
  sharpnessScore: number;
  aiHeadline: string;
  verdict: VisionVerificationVerdict;
  correctedLabel?: string;
  createdAt: string;
}

export interface HiveVisualBaselineSummary {
  hiveLabel: string;
  totalScans: number;
  confirmedAlerts: number;
  falseAlarms: number;
  avgSharpness: number;
  trendStatus: "Stable" | "Watch" | "Alert Escalation";
  lastScanAt: string | null;
}

function gtKey(userId: string): string {
  return `beeyield_beevision_ground_truth_${userId || "guest"}`;
}

export function loadVisionGroundTruthQueue(userId: string): VisionGroundTruthEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(gtKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVisionGroundTruthEntry(
  userId: string,
  entry: Omit<VisionGroundTruthEntry, "id" | "userId" | "createdAt">
): VisionGroundTruthEntry[] {
  const existing = loadVisionGroundTruthQueue(userId);
  const full: VisionGroundTruthEntry = {
    ...entry,
    id: `vgt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: userId || "guest",
    createdAt: new Date().toISOString(),
  };
  const next = [full, ...existing.filter((e) => e.scanId !== entry.scanId)].slice(0, 200);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(gtKey(userId), JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

/** Exports verified local Kenyan hive labels as JSONL ready for BeeHealthAI fine-tuning. */
export function exportVisionGroundTruthJsonl(userId: string): string {
  const items = loadVisionGroundTruthQueue(userId);
  return items.map((item) => JSON.stringify(item)).join("\n");
}

/** Computes a per-hive longitudinal visual trend & baseline summary. */
export function computeHiveVisualBaseline(
  userId: string,
  hiveLabel: string
): HiveVisualBaselineSummary {
  const target = (hiveLabel || "Default Hive").trim().toLowerCase();
  const all = loadVisionGroundTruthQueue(userId).filter(
    (e) => (e.hiveLabel || "Default Hive").trim().toLowerCase() === target
  );

  if (all.length === 0) {
    return {
      hiveLabel: hiveLabel || "Default Hive",
      totalScans: 0,
      confirmedAlerts: 0,
      falseAlarms: 0,
      avgSharpness: 0,
      trendStatus: "Stable",
      lastScanAt: null,
    };
  }

  const confirmedAlerts = all.filter((e) => e.verdict === "confirmed" && e.mode !== "comb").length;
  const falseAlarms = all.filter((e) => e.verdict === "false_alarm").length;
  const avgSharpness = Math.round(
    all.reduce((s, e) => s + (Number(e.sharpnessScore) || 0), 0) / all.length
  );

  // Recent 3 scans determine escalation status
  const recent3 = all.slice(0, 3);
  const recentConfirmed = recent3.filter((e) => e.verdict === "confirmed" && (e.mode === "brood" || e.mode === "pests" || e.mode === "farm_insects")).length;
  const recentUncertain = recent3.filter((e) => e.verdict === "uncertain").length;

  let trendStatus: HiveVisualBaselineSummary["trendStatus"] = "Stable";
  if (recentConfirmed >= 2) {
    trendStatus = "Alert Escalation";
  } else if (recentConfirmed === 1 || recentUncertain >= 2) {
    trendStatus = "Watch";
  }

  return {
    hiveLabel: hiveLabel || "Default Hive",
    totalScans: all.length,
    confirmedAlerts,
    falseAlarms,
    avgSharpness,
    trendStatus,
    lastScanAt: all[0]?.createdAt || null,
  };
}
