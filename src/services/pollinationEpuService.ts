/**
 * BeeYield Pollination EPU Audit, 24h SLA Swap & Yield-Lift Proof Service
 * =======================================================================
 * Implements the longitudinal data flywheel from Section 4.2 of
 * `docs/BEEYIELD_HEALTH_POLLINATION_SCIENTIFIC_REPORT.md`:
 *   1. Day 0 Drop-Off / Day 7 Mid-Bloom / Day 14 Pull-Out 4-modality EPU audits
 *   2. Automated 24-hour weak-hive / swarm-exodus SLA swap tickets
 *   3. Post-harvest block-level Verified Yield Lift % (target +5% to +30%)
 *
 * Persists to Supabase (`pollination_epu_audits`, `pollination_sla_swaps`,
 * `pollination_yield_proofs`) with automatic offline `localStorage` fallback.
 */

import { supabase } from "@/integrations/supabase/client";
import type { PollinationHealthAssessment } from "@/lib/healthPollinationBridge";
import type { RegionalSubspeciesProfile } from "@/lib/africanRegionsPollination";

export type AuditCheckpoint = "day0_dropoff" | "day7_midbloom" | "day14_pullout" | "ad_hoc";

export interface PollinationEpuAuditRecord {
  id: string;
  hive_id: string;
  orchard_name: string;
  crop_id: string;
  checkpoint: AuditCheckpoint;
  region_aez: string;
  subspecies: string;
  epu_per_hive: number;
  epu_efficiency_pct: number;
  m_brood: number;
  m_disease: number;
  m_climate: number;
  m_traffic: number;
  readiness_grade: string;
  active_modalities: string[];
  vpd_kpa: number | null;
  pressure_delta_3h_hpa: number | null;
  created_at: string;
}

export interface PollinationSlaSwapRecord {
  id: string;
  hive_id: string;
  orchard_block: string;
  trigger_anomaly_code: string;
  epu_at_trigger: number;
  status: "triggered" | "dispatched" | "replaced" | "verified";
  replacement_hive_id?: string | null;
  sla_deadline_at: string;
  created_at: string;
}

export interface PollinationYieldProofRecord {
  id: string;
  orchard_name: string;
  crop_id: string;
  region_aez: string;
  area_ha: number;
  physical_hives: number;
  mean_epu_delivered: number;
  baseline_yield_kg_per_ha: number;
  actual_yield_kg_per_ha: number;
  verified_yield_lift_pct: number;
  farmgate_price_usd_per_kg: number;
  revenue_lift_usd: number;
  harvest_season: string;
  created_at: string;
}

const LS_AUDITS = "beeyield_epu_audits_v1";
const LS_SWAPS = "beeyield_sla_swaps_v1";
const LS_YIELDS = "beeyield_yield_proofs_v1";

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

export const pollinationEpuService = {
  async saveCheckpointAudit(params: {
    hiveId: string;
    orchardName: string;
    cropId: string;
    checkpoint: AuditCheckpoint;
    assessment: PollinationHealthAssessment;
    region?: RegionalSubspeciesProfile | null;
    pressureDelta3hHpa?: number | null;
  }): Promise<{ audit: PollinationEpuAuditRecord; autoSwap: PollinationSlaSwapRecord | null }> {
    const nowIso = new Date().toISOString();
    const userId = await getCurrentUserId();
    const m = params.assessment.multipliers;

    const record: PollinationEpuAuditRecord = {
      id: `audit-${Date.now()}`,
      hive_id: params.hiveId,
      orchard_name: params.orchardName,
      crop_id: params.cropId,
      checkpoint: params.checkpoint,
      region_aez: params.region?.id ?? "east_africa_savannah",
      subspecies: params.region?.subspecies ?? "Apis mellifera scutellata",
      epu_per_hive: m.epuPerHive,
      epu_efficiency_pct: m.epuEfficiencyPct,
      m_brood: m.mBrood,
      m_disease: m.mDisease,
      m_climate: m.mClimate,
      m_traffic: m.mTraffic,
      readiness_grade: params.assessment.grade,
      active_modalities: params.assessment.activeModalities,
      vpd_kpa: params.assessment.vpdKpa,
      pressure_delta_3h_hpa: params.pressureDelta3hHpa ?? null,
      created_at: nowIso,
    };

    if (userId) {
      const { data } = await (supabase as any)
        .from("pollination_epu_audits")
        .insert({
          user_id: userId,
          hive_id: record.hive_id,
          orchard_name: record.orchard_name,
          crop_id: record.crop_id,
          checkpoint: record.checkpoint,
          region_aez: record.region_aez,
          subspecies: record.subspecies,
          epu_per_hive: record.epu_per_hive,
          epu_efficiency_pct: record.epu_efficiency_pct,
          m_brood: record.m_brood,
          m_disease: record.m_disease,
          m_climate: record.m_climate,
          m_traffic: record.m_traffic,
          readiness_grade: record.readiness_grade,
          active_modalities: record.active_modalities,
          vpd_kpa: record.vpd_kpa,
          pressure_delta_3h_hpa: record.pressure_delta_3h_hpa,
          anomalies: params.assessment.anomalies,
        })
        .select("id")
        .single();
      if (data?.id) record.id = String(data.id);
    }

    const existing = readLocal<PollinationEpuAuditRecord>(LS_AUDITS);
    writeLocal(LS_AUDITS, [record, ...existing]);

    // Auto-trigger 24-hour weak-hive swap SLA if colony fails readiness gate
    let autoSwap: PollinationSlaSwapRecord | null = null;
    if (params.assessment.grade === "Hold / Swap Required" || m.epuPerHive < 0.55) {
      const topAnomaly = params.assessment.anomalies[0]?.code ?? "LOW_EPU_BELOW_SLA";
      autoSwap = await this.triggerSlaSwap({
        hiveId: params.hiveId,
        orchardBlock: params.orchardName || "Block A",
        triggerAnomalyCode: topAnomaly,
        epuAtTrigger: m.epuPerHive,
        auditId: record.id,
      });
    }

    return { audit: record, autoSwap };
  },

  async triggerSlaSwap(params: {
    hiveId: string;
    orchardBlock: string;
    triggerAnomalyCode: string;
    epuAtTrigger: number;
    auditId?: string;
  }): Promise<PollinationSlaSwapRecord> {
    const now = new Date();
    const deadline = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const userId = await getCurrentUserId();

    const swap: PollinationSlaSwapRecord = {
      id: `swap-${Date.now()}`,
      hive_id: params.hiveId,
      orchard_block: params.orchardBlock,
      trigger_anomaly_code: params.triggerAnomalyCode,
      epu_at_trigger: params.epuAtTrigger,
      status: "triggered",
      sla_deadline_at: deadline,
      created_at: now.toISOString(),
    };

    if (userId) {
      const { data } = await (supabase as any)
        .from("pollination_sla_swaps")
        .insert({
          user_id: userId,
          hive_id: swap.hive_id,
          orchard_block: swap.orchard_block,
          trigger_anomaly_code: swap.trigger_anomaly_code,
          epu_at_trigger: swap.epu_at_trigger,
          status: swap.status,
          sla_deadline_at: swap.sla_deadline_at,
        })
        .select("id")
        .single();
      if (data?.id) swap.id = String(data.id);
    }

    const existing = readLocal<PollinationSlaSwapRecord>(LS_SWAPS);
    writeLocal(LS_SWAPS, [swap, ...existing]);
    return swap;
  },

  async saveYieldProof(params: {
    orchardName: string;
    cropId: string;
    regionAez: string;
    areaHa: number;
    physicalHives: number;
    meanEpuDelivered: number;
    baselineYieldKgPerHa: number;
    actualYieldKgPerHa: number;
    farmgatePriceUsdPerKg: number;
    harvestSeason: string;
  }): Promise<PollinationYieldProofRecord> {
    const liftPct = Number(
      (
        ((params.actualYieldKgPerHa - params.baselineYieldKgPerHa) /
          Math.max(1, params.baselineYieldKgPerHa)) *
        100
      ).toFixed(2)
    );
    const revenueLiftUsd = Math.round(
      (params.actualYieldKgPerHa - params.baselineYieldKgPerHa) *
        params.areaHa *
        params.farmgatePriceUsdPerKg
    );
    const userId = await getCurrentUserId();

    const proof: PollinationYieldProofRecord = {
      id: `yield-${Date.now()}`,
      orchard_name: params.orchardName,
      crop_id: params.cropId,
      region_aez: params.regionAez,
      area_ha: params.areaHa,
      physical_hives: params.physicalHives,
      mean_epu_delivered: params.meanEpuDelivered,
      baseline_yield_kg_per_ha: params.baselineYieldKgPerHa,
      actual_yield_kg_per_ha: params.actualYieldKgPerHa,
      verified_yield_lift_pct: liftPct,
      farmgate_price_usd_per_kg: params.farmgatePriceUsdPerKg,
      revenue_lift_usd: revenueLiftUsd,
      harvest_season: params.harvestSeason,
      created_at: new Date().toISOString(),
    };

    if (userId) {
      const { data } = await (supabase as any)
        .from("pollination_yield_proofs")
        .insert({
          user_id: userId,
          orchard_name: proof.orchard_name,
          crop_id: proof.crop_id,
          region_aez: proof.region_aez,
          area_ha: proof.area_ha,
          physical_hives: proof.physical_hives,
          mean_epu_delivered: proof.mean_epu_delivered,
          baseline_yield_kg_per_ha: proof.baseline_yield_kg_per_ha,
          actual_yield_kg_per_ha: proof.actual_yield_kg_per_ha,
          farmgate_price_usd_per_kg: proof.farmgate_price_usd_per_kg,
          harvest_season: proof.harvest_season,
        })
        .select("id")
        .single();
      if (data?.id) proof.id = String(data.id);
    }

    const existing = readLocal<PollinationYieldProofRecord>(LS_YIELDS);
    writeLocal(LS_YIELDS, [proof, ...existing]);
    return proof;
  },

  listLocalAudits(): PollinationEpuAuditRecord[] {
    return readLocal<PollinationEpuAuditRecord>(LS_AUDITS);
  },

  listLocalSwaps(): PollinationSlaSwapRecord[] {
    return readLocal<PollinationSlaSwapRecord>(LS_SWAPS);
  },

  listLocalYieldProofs(): PollinationYieldProofRecord[] {
    return readLocal<PollinationYieldProofRecord>(LS_YIELDS);
  },
};
