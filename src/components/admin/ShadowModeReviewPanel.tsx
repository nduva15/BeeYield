import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  Clock,
  Activity,
} from "lucide-react";
import { toast } from "sonner";
import { supabaseBeeYield } from "@/lib/supabase";
import { API_V1_URL, getAuthHeaders } from "@/services/api";

export interface ShadowModeReviewPanelProps {
  adminToken?: string | null;
  className?: string;
}

type TriageVerdict = "swarm_confirmed" | "abscond_confirmed" | "false_alarm";

interface ShadowGateRunRow {
  run_id: string;
  user_id?: string | null;
  cohort_label: string;
  num_hives: number | null;
  num_apiaries: number | null;
  window_start_utc?: string | null;
  window_end_utc?: string | null;
  roc_auc_7d?: number | null;
  roc_auc_14d?: number | null;
  lead_5_7d_recall?: number | null;
  swarm_vs_abscond_f1?: number | null;
  track_confusion_rate?: number | null;
  false_alarms_per_hive_mo?: number | null;
  critical_sms_fa_per_hive_mo?: number | null;
  ece_10bin?: number | null;
  brier_pre?: number | null;
  brier_post?: number | null;
  stats_payload_json?: Record<string, unknown> | null;
  gate_passed?: boolean | null;
  recommended_rollout_mode?: string | null;
  evaluated_at?: string | null;
}

interface AlertRolloutPolicyRow {
  policy_id: string;
  user_id?: string | null;
  apiary_id?: string | null;
  track: string;
  rollout_mode: string;
  min_lead_recall_gate?: number | null;
  max_fa_per_hive_mo_gate?: number | null;
  max_ece_10bin_gate?: number | null;
  promotion_reason?: string | null;
  updated_at?: string | null;
}

interface ReviewQueueItem {
  key: string;
  sourceKind: "active_learning_samples" | "fusion_decisions";
  sampleId: string | null;
  decisionId: string | null;
  hiveLabel: string;
  track: "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | null;
  rawLabel: string;
  probability: number | null;
  shadowMode: boolean;
  timestamp: string | null;
  verdict: string | null;
  verificationStatus: string | null;
  reason: string | null;
}

interface GateEvaluationItem {
  id: string;
  title: string;
  threshold: string;
  actual: string;
  status: "pass" | "fail" | "pending";
}

function isFiniteReal(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: string; message?: string; status?: number };
  const code = String(rec.code || "").toUpperCase();
  const msg = String(rec.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    rec.status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

function getBeeYieldRestConfig(): { url: string; anonKey: string } | null {
  const url =
    import.meta.env.VITE_SUPABASE_URL_BEEYIELD ||
    import.meta.env.VITE_SUPABASE_URL ||
    "";
  const anonKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY_BEEYIELD ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    "";
  if (!url || !anonKey) return null;
  return { url: url.replace(/\/+$/, ""), anonKey };
}

/**
 * Strictly READ-ONLY GET helper against PostgREST using Bearer token,
 * falling back to supabaseBeeYield read-only .select() when env vars are absent.
 */
async function readOnlySelect<T>(
  table: string,
  restQuery: string,
  adminToken: string | null | undefined,
  fallbackFn: () => Promise<T[]>
): Promise<T[]> {
  const cfg = getBeeYieldRestConfig();
  if (cfg && adminToken) {
    try {
      const resp = await fetch(`${cfg.url}/rest/v1/${table}?${restQuery}`, {
        method: "GET",
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${adminToken}`,
          Accept: "application/json",
        },
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => []);
        return Array.isArray(data) ? (data as T[]) : [];
      }
      if (resp.status === 404 || resp.status === 401 || resp.status === 403) {
        return [];
      }
    } catch {
      // fall through to client read-only query
    }
  }
  try {
    return await fallbackFn();
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.warn(`Read-only query skipped for ${table}:`, err);
    }
    return [];
  }
}

function classifyTrack(rawTrack?: string | null, rawLabel?: string | null): "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | null {
  const combined = `${rawTrack || ""} ${rawLabel || ""}`.toLowerCase();
  if (combined.includes("swarm")) return "SWARM_REPRODUCTIVE";
  if (combined.includes("abscond")) return "ABSCOND_STRESS";
  return null;
}

function normalizeProb(value: unknown): number | null {
  if (!isFiniteReal(value) || value < 0 || value > 1) return null;
  return value;
}

function formatPct(value: unknown): string {
  return isFiniteReal(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

function formatRate(value: unknown): string {
  return isFiniteReal(value) ? `${value.toFixed(2)}/hive/mo` : "—";
}

function formatVerdictLabel(verdict: string | null): string {
  switch ((verdict || "").toLowerCase()) {
    case "swarm_confirmed":
      return "Swarm Confirmed";
    case "abscond_confirmed":
    case "absconding_confirmed":
      return "Absconding";
    case "false_alarm":
      return "False Alarm";
    default:
      return verdict || "";
  }
}

/**
 * Evaluates display status against exact PRD-16 thresholds in ml/fusion/shadow_gate.py.
 * Never fabricates values or turns missing/non-finite fields into PASS.
 */
function buildGateMatrix(run: ShadowGateRunRow | null): GateEvaluationItem[] {
  const stats =
    run?.stats_payload_json && typeof run.stats_payload_json === "object"
      ? run.stats_payload_json
      : {};
  const checks =
    stats.checks && typeof stats.checks === "object"
      ? (stats.checks as Record<string, unknown>)
      : {};

  // Gate 1: Verified Episodes >= 30 across >= 2 apiaries & >= 2 hive types
  const verifiedEpisodes = isFiniteReal(stats.verified_episodes) ? stats.verified_episodes : null;
  const disjointApiaries = isFiniteReal(run?.num_apiaries)
    ? run.num_apiaries
    : isFiniteReal(stats.disjoint_apiaries)
      ? stats.disjoint_apiaries
      : null;
  const hiveTypes = isFiniteReal(stats.hive_types) ? stats.hive_types : null;
  let g1Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (verifiedEpisodes !== null && disjointApiaries !== null && hiveTypes !== null) {
      g1Status =
        Number.isInteger(verifiedEpisodes) &&
        verifiedEpisodes >= 30 &&
        Number.isInteger(disjointApiaries) &&
        disjointApiaries >= 2 &&
        Number.isInteger(hiveTypes) &&
        hiveTypes >= 2
          ? "pass"
          : "fail";
    } else if (typeof checks.gate_1_cohort_coverage === "boolean") {
      g1Status = checks.gate_1_cohort_coverage ? "pass" : "fail";
    }
  }
  const g1Actual = run
    ? `${verifiedEpisodes !== null ? verifiedEpisodes : "—"} ep · ${disjointApiaries !== null ? disjointApiaries : "—"} apiaries · ${hiveTypes !== null ? hiveTypes : "—"} hive types`
    : "—";

  // Gate 2: 5–7d Swarm Recall >= 70%
  const recall = normalizeProb(run?.lead_5_7d_recall);
  let g2Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (recall !== null) {
      g2Status = recall >= 0.7 ? "pass" : "fail";
    } else if (typeof checks.gate_2_swarm_recall_5_7d === "boolean") {
      g2Status = checks.gate_2_swarm_recall_5_7d ? "pass" : "fail";
    }
  }

  // Gate 3: False Alarms <= 1.0/hive/mo (Critical <= 0.5/hive/mo)
  const faRate =
    isFiniteReal(run?.false_alarms_per_hive_mo) && run.false_alarms_per_hive_mo >= 0
      ? run.false_alarms_per_hive_mo
      : null;
  const critFaRate =
    isFiniteReal(run?.critical_sms_fa_per_hive_mo) && run.critical_sms_fa_per_hive_mo >= 0
      ? run.critical_sms_fa_per_hive_mo
      : null;
  let g3Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (faRate !== null && critFaRate !== null) {
      g3Status = faRate <= 1.0 && critFaRate <= 0.5 ? "pass" : "fail";
    } else if (typeof checks.gate_3_false_alarm_sla === "boolean") {
      g3Status = checks.gate_3_false_alarm_sla ? "pass" : "fail";
    }
  }
  const g3Actual = run ? `${formatRate(faRate)} (Crit: ${formatRate(critFaRate)})` : "—";

  // Gate 4: Swarm-vs-Absconding F1 >= 85% (Confusion < 10%)
  const f1 = normalizeProb(run?.swarm_vs_abscond_f1);
  const confusion = normalizeProb(run?.track_confusion_rate);
  let g4Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (f1 !== null && confusion !== null) {
      g4Status = f1 >= 0.85 && confusion < 0.1 ? "pass" : "fail";
    } else if (typeof checks.gate_4_track_separation === "boolean") {
      g4Status = checks.gate_4_track_separation ? "pass" : "fail";
    }
  }
  const g4Actual = run ? `F1 ${formatPct(f1)} · Confusion ${formatPct(confusion)}` : "—";

  // Gate 5: 10-bin ECE <= 0.04 & Brier Calibrated < Raw
  const ece = normalizeProb(run?.ece_10bin);
  const brierCal = isFiniteReal(run?.brier_post) && run.brier_post >= 0 ? run.brier_post : null;
  const brierRaw = isFiniteReal(run?.brier_pre) && run.brier_pre >= 0 ? run.brier_pre : null;
  let g5Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (ece !== null && brierCal !== null && brierRaw !== null) {
      g5Status = ece <= 0.04 && brierCal < brierRaw ? "pass" : "fail";
    } else if (typeof checks.gate_5_calibration_brier === "boolean") {
      g5Status = checks.gate_5_calibration_brier ? "pass" : "fail";
    }
  }
  const g5Actual = run
    ? `ECE ${ece !== null ? ece.toFixed(4) : "—"} · Brier ${brierCal !== null ? brierCal.toFixed(4) : "—"} vs ${brierRaw !== null ? brierRaw.toFixed(4) : "—"}`
    : "—";

  // Gate 6: Clock Sync Valid >= 98%
  const clockSync = normalizeProb(stats.clock_sync_valid_pct);
  let g6Status: "pass" | "fail" | "pending" = "pending";
  if (run) {
    if (clockSync !== null) {
      g6Status = clockSync >= 0.98 ? "pass" : "fail";
    } else if (typeof checks.gate_6_clock_sync === "boolean") {
      g6Status = checks.gate_6_clock_sync ? "pass" : "fail";
    }
  }

  return [
    {
      id: "gate_1",
      title: "1. Cohort Coverage",
      threshold: "Verified Episodes >= 30 across >= 2 apiaries & >= 2 hive types",
      actual: g1Actual,
      status: g1Status,
    },
    {
      id: "gate_2",
      title: "2. 5–7d Swarm Lead Recall",
      threshold: "5–7d Swarm Recall >= 70%",
      actual: run ? formatPct(recall) : "—",
      status: g2Status,
    },
    {
      id: "gate_3",
      title: "3. False-Alarm SLA",
      threshold: "False Alarms <= 1.0/hive/mo (Critical <= 0.5/hive/mo)",
      actual: g3Actual,
      status: g3Status,
    },
    {
      id: "gate_4",
      title: "4. Dual-Track Separation",
      threshold: "Swarm-vs-Absconding F1 >= 85% (Confusion < 10%)",
      actual: g4Actual,
      status: g4Status,
    },
    {
      id: "gate_5",
      title: "5. Probability Calibration",
      threshold: "10-bin ECE <= 0.04 & Brier Calibrated < Raw",
      actual: g5Actual,
      status: g5Status,
    },
    {
      id: "gate_6",
      title: "6. Zero-Drift Clock Sync",
      threshold: "Clock Sync Valid >= 98%",
      actual: run ? formatPct(clockSync) : "—",
      status: g6Status,
    },
  ];
}

export const ShadowModeReviewPanel: React.FC<ShadowModeReviewPanelProps> = ({
  adminToken,
  className = "",
}) => {
  const [loading, setLoading] = useState(false);
  const [latestRun, setLatestRun] = useState<ShadowGateRunRow | null>(null);
  const [policies, setPolicies] = useState<AlertRolloutPolicyRow[]>([]);
  const [queueItems, setQueueItems] = useState<ReviewQueueItem[]>([]);
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);

  const loadGovernanceAndQueue = useCallback(async () => {
    setLoading(true);
    setQueueNote(null);
    try {
      const [runs, policyRows, fusionRows, queueResp] = await Promise.all([
        readOnlySelect<ShadowGateRunRow>(
          "shadow_release_gate_runs",
          "select=run_id,user_id,cohort_label,num_hives,num_apiaries,window_start_utc,window_end_utc,roc_auc_7d,roc_auc_14d,lead_5_7d_recall,swarm_vs_abscond_f1,track_confusion_rate,false_alarms_per_hive_mo,critical_sms_fa_per_hive_mo,ece_10bin,brier_pre,brier_post,stats_payload_json,gate_passed,recommended_rollout_mode,evaluated_at&order=evaluated_at.desc&limit=1",
          adminToken,
          async () => {
            if (!supabaseBeeYield) return [];
            const { data, error } = await supabaseBeeYield
              .from("shadow_release_gate_runs")
              .select(
                "run_id,user_id,cohort_label,num_hives,num_apiaries,window_start_utc,window_end_utc,roc_auc_7d,roc_auc_14d,lead_5_7d_recall,swarm_vs_abscond_f1,track_confusion_rate,false_alarms_per_hive_mo,critical_sms_fa_per_hive_mo,ece_10bin,brier_pre,brier_post,stats_payload_json,gate_passed,recommended_rollout_mode,evaluated_at"
              )
              .order("evaluated_at", { ascending: false })
              .limit(1);
            if (error) {
              if (!isMissingSchemaError(error)) console.warn("shadow_release_gate_runs:", error.message);
              return [];
            }
            return (data as ShadowGateRunRow[]) || [];
          }
        ),
        readOnlySelect<AlertRolloutPolicyRow>(
          "alert_rollout_policies",
          "select=policy_id,user_id,apiary_id,track,rollout_mode,min_lead_recall_gate,max_fa_per_hive_mo_gate,max_ece_10bin_gate,promotion_reason,updated_at&order=updated_at.desc&limit=20",
          adminToken,
          async () => {
            if (!supabaseBeeYield) return [];
            const { data, error } = await supabaseBeeYield
              .from("alert_rollout_policies")
              .select(
                "policy_id,user_id,apiary_id,track,rollout_mode,min_lead_recall_gate,max_fa_per_hive_mo_gate,max_ece_10bin_gate,promotion_reason,updated_at"
              )
              .order("updated_at", { ascending: false })
              .limit(20);
            if (error) {
              if (!isMissingSchemaError(error)) console.warn("alert_rollout_policies:", error.message);
              return [];
            }
            return (data as AlertRolloutPolicyRow[]) || [];
          }
        ),
        readOnlySelect<Record<string, unknown>>(
          "fusion_decisions",
          "select=decision_id,user_id,hive_id,status,severity,fused_prob,alert_track,p_swarm_reproductive,p_abscond_stress,shadow_mode,farmer_verdict,created_at,evaluated_at,evidence_json&shadow_mode=eq.true&order=created_at.desc&limit=25",
          adminToken,
          async () => {
            if (!supabaseBeeYield) return [];
            const { data, error } = await supabaseBeeYield
              .from("fusion_decisions")
              .select(
                "decision_id,user_id,hive_id,status,severity,fused_prob,alert_track,p_swarm_reproductive,p_abscond_stress,shadow_mode,farmer_verdict,created_at,evaluated_at,evidence_json"
              )
              .eq("shadow_mode", true)
              .order("created_at", { ascending: false })
              .limit(25);
            if (error) {
              if (!isMissingSchemaError(error)) console.warn("fusion_decisions (shadow):", error.message);
              return [];
            }
            return (data as Record<string, unknown>[]) || [];
          }
        ),
        (async (): Promise<{ rows: Record<string, unknown>[]; note: string | null }> => {
          try {
            const baseAuth = await getAuthHeaders("/active-learning/queue");
            const headers: Record<string, string> = {
              Accept: "application/json",
              ...baseAuth,
            };
            if (adminToken) {
              headers.Authorization = `Bearer ${adminToken}`;
            }
            if (!headers.Authorization) {
              return { rows: [], note: "Sign in as an authenticated admin/field officer to load live active-learning samples." };
            }
            const resp = await fetch(`${API_V1_URL}/active-learning/queue?limit=50`, {
              method: "GET",
              headers,
            });
            if (!resp.ok) {
              if (resp.status === 401 || resp.status === 403) {
                return { rows: [], note: `Active-learning queue unauthorized (HTTP ${resp.status}).` };
              }
              if (resp.status === 503) {
                return { rows: [], note: "Active-learning queue service temporarily unavailable (HTTP 503)." };
              }
              return { rows: [], note: `Active-learning queue unavailable (HTTP ${resp.status}).` };
            }
            const json = await resp.json().catch(() => null);
            const rows = Array.isArray(json?.items) ? (json.items as Record<string, unknown>[]) : [];
            return {
              rows,
              note: json?.storage_status === "unavailable" ? "Active-learning storage currently unavailable." : null,
            };
          } catch {
            return { rows: [], note: "Offline or unreachable: live active-learning queue could not be loaded." };
          }
        })(),
      ]);

      setLatestRun(runs.length > 0 ? runs[0] : null);
      setPolicies(policyRows);
      setQueueNote(queueResp.note);

      const seenSampleIds = new Set<string>();
      const combined: ReviewQueueItem[] = [];

      for (const row of queueResp.rows) {
        const sampleId = String(row.sample_id || row.sampleId || "").trim() || null;
        if (sampleId) seenSampleIds.add(sampleId);
        const evidence =
          row.evidence_json && typeof row.evidence_json === "object"
            ? (row.evidence_json as Record<string, unknown>)
            : null;
        const verStatus = String(row.verification_status || row.status || "pending");
        const rawVerdict =
          (typeof row.verdict === "string" && row.verdict !== "pending" ? row.verdict : null) ||
          (typeof row.verified_label === "string" && verStatus === "farmer_verified" ? row.verified_label : null);
        const rawTrack =
          typeof row.alert_track === "string"
            ? row.alert_track
            : typeof evidence?.alert_track === "string"
              ? evidence.alert_track
              : null;
        const rawLabel = String(row.predicted_label || row.predictedLabel || "review_pending");
        const probRaw = row.fused_probability !== undefined && row.fused_probability !== null ? row.fused_probability : row.confidence;
        const isShadow = row.shadow_mode === true || evidence?.shadow_mode === true;

        combined.push({
          key: `al:${sampleId || combined.length}`,
          sourceKind: "active_learning_samples",
          sampleId,
          decisionId: typeof evidence?.decision_id === "string" ? evidence.decision_id : null,
          hiveLabel: String(row.hive_name || row.hiveName || row.hive_id || row.hiveId || "Unlinked Hive"),
          track: classifyTrack(rawTrack, rawLabel),
          rawLabel,
          probability: normalizeProb(probRaw),
          shadowMode: isShadow,
          timestamp: typeof row.created_at === "string" ? row.created_at : typeof row.capturedAt === "string" ? row.capturedAt : null,
          verdict: rawVerdict,
          verificationStatus: verStatus,
          reason: typeof evidence?.reason === "string" ? evidence.reason : null,
        });
      }

      for (const fd of fusionRows) {
        const evidence =
          fd.evidence_json && typeof fd.evidence_json === "object"
            ? (fd.evidence_json as Record<string, unknown>)
            : null;
        const linkedSampleId =
          typeof evidence?.sample_id === "string" && evidence.sample_id.trim()
            ? evidence.sample_id.trim()
            : null;
        if (linkedSampleId && seenSampleIds.has(linkedSampleId)) continue;

        const track = classifyTrack(
          typeof fd.alert_track === "string" ? fd.alert_track : null,
          typeof fd.status === "string" ? fd.status : null
        );
        let probability: number | null = null;
        if (track === "SWARM_REPRODUCTIVE" && normalizeProb(fd.p_swarm_reproductive) !== null) {
          probability = normalizeProb(fd.p_swarm_reproductive);
        } else if (track === "ABSCOND_STRESS" && normalizeProb(fd.p_abscond_stress) !== null) {
          probability = normalizeProb(fd.p_abscond_stress);
        } else {
          probability = normalizeProb(fd.fused_prob);
        }
        const verdict =
          typeof fd.farmer_verdict === "string" && fd.farmer_verdict !== "pending" ? fd.farmer_verdict : null;

        combined.push({
          key: `fd:${String(fd.decision_id || combined.length)}`,
          sourceKind: "fusion_decisions",
          sampleId: linkedSampleId,
          decisionId: typeof fd.decision_id === "string" ? fd.decision_id : null,
          hiveLabel: String(
            (typeof evidence?.hive_name === "string" && evidence.hive_name) || fd.hive_id || "Unlinked Hive"
          ),
          track,
          rawLabel: String(fd.status || fd.alert_track || "shadow_decision"),
          probability,
          shadowMode: fd.shadow_mode === true,
          timestamp:
            typeof fd.evaluated_at === "string"
              ? fd.evaluated_at
              : typeof fd.created_at === "string"
                ? fd.created_at
                : null,
          verdict,
          verificationStatus: verdict ? "farmer_verified" : "pending",
          reason: typeof evidence?.reason === "string" ? evidence.reason : null,
        });
      }

      combined.sort((a, b) => {
        const ta = a.timestamp ? Date.parse(a.timestamp) : 0;
        const tb = b.timestamp ? Date.parse(b.timestamp) : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      });

      setQueueItems(combined);
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadGovernanceAndQueue();
  }, [loadGovernanceAndQueue]);

  const gateMatrix = useMemo(() => buildGateMatrix(latestRun), [latestRun]);

  const passedCount = gateMatrix.filter((g) => g.status === "pass").length;
  const allGatesPassed = Boolean(latestRun && latestRun.gate_passed === true && passedCount === 6);

  const handleVerify = async (item: ReviewQueueItem, verdict: TriageVerdict) => {
    if (!item.sampleId) {
      toast.error("Cannot verify: this shadow decision has no linked active-learning sample_id.");
      return;
    }
    setVerifyingKey(`${item.key}:${verdict}`);
    try {
      const baseAuth = await getAuthHeaders("/active-learning/verify");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...baseAuth,
      };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      if (!headers.Authorization) {
        toast.error("Missing authenticated Bearer token.");
        return;
      }

      const resp = await fetch(`${API_V1_URL}/active-learning/verify`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          sample_id: item.sampleId,
          verdict,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.json().catch(() => null);
        const detail = typeof errBody?.detail === "string" ? errBody.detail : "";
        if (resp.status === 404) {
          toast.error(detail || "Sample not found for this account.");
        } else if (resp.status === 401 || resp.status === 403) {
          toast.error(detail || "Unauthorized — verify your admin/field-officer session.");
        } else if (resp.status === 503) {
          toast.error(detail || "Verification service temporarily unavailable.");
        } else {
          toast.error(detail || `Verification failed (HTTP ${resp.status}).`);
        }
        return;
      }

      const payload = await resp.json().catch(() => null);
      if (payload && payload.persisted === false && payload.storage_status === "error") {
        toast.error("Verification could not be persisted to the database.");
        return;
      }

      setQueueItems((prev) =>
        prev.map((row) =>
          row.key === item.key
            ? {
                ...row,
                verdict,
                verificationStatus: "farmer_verified",
              }
            : row
        )
      );
      toast.success(`Officer verdict saved: ${formatVerdictLabel(verdict)}`);
    } catch {
      toast.error("Network error submitting verification.");
    } finally {
      setVerifyingKey(null);
    }
  };

  const pendingItemsCount = queueItems.filter((item) => !item.verdict).length;

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Header & Mandatory Read-Only Governance Lock Badge */}
      <div className="rounded-2xl border border-border/80 bg-white dark:bg-card p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-foreground">
                PRD-16 Shadow Mode &amp; 6-Gate Graduation Control Plane
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Fail-closed graduation audit matching <span className="font-mono">ml/fusion/shadow_gate.py</span> &amp; Field-Officer Shadow Review Queue
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadGovernanceAndQueue()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Audit
          </button>
        </div>

        {/* Explicit Governance RLS Compliance Banner */}
        <div className="flex items-center gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 px-3.5 py-2.5 text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Read-only: promotion requires service_role / verified admin RPC after all 6 gates pass.</span>
        </div>
      </div>

      {/* Latest Gate Run Status Summary */}
      <div className="rounded-2xl border border-border/80 bg-white dark:bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-foreground">
              6-Gate Shadow → Live Graduation Matrix
            </h4>
            {latestRun ? (
              <p className="text-[11.5px] text-muted-foreground mt-0.5">
                Cohort: <span className="font-mono font-semibold text-foreground">{latestRun.cohort_label}</span>
                {latestRun.evaluated_at ? ` · Evaluated ${new Date(latestRun.evaluated_at).toLocaleString()}` : ""}
              </p>
            ) : (
              <p className="text-[11.5px] text-amber-700 dark:text-amber-300 font-semibold mt-0.5">
                No cohort run yet — HOLD in shadow_field_officer
              </p>
            )}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
              allGatesPassed
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-amber-50 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/60 dark:text-amber-200"
            }`}
          >
            {allGatesPassed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
            {allGatesPassed
              ? "ELIGIBLE FOR PROMOTION (6/6)"
              : latestRun
                ? `HOLD · shadow_field_officer (${passedCount}/6 passed)`
                : "HOLD · shadow_field_officer (0/6 evaluated)"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {gateMatrix.map((gate) => {
            const isPass = gate.status === "pass";
            const isFail = gate.status === "fail";
            const cardBorder = isPass
              ? "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20"
              : isFail
                ? "border-rose-200 dark:border-rose-800/70 bg-rose-50/40 dark:bg-rose-950/20"
                : "border-border bg-muted/25";
            const badgeClass = isPass
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
              : isFail
                ? "bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200"
                : "bg-stone-200/80 text-stone-700 dark:bg-stone-800 dark:text-stone-300";

            return (
              <div key={gate.id} className={`rounded-xl border p-3.5 space-y-1.5 ${cardBorder}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">{gate.title}</span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${badgeClass}`}>
                    {isPass ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Pass
                      </>
                    ) : isFail ? (
                      <>
                        <XCircle className="w-3 h-3" /> Fail
                      </>
                    ) : (
                      <>
                        <Clock className="w-3 h-3" /> Hold
                      </>
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">{gate.threshold}</p>
                <p className="text-xs font-mono font-semibold text-foreground tabular-nums pt-0.5">
                  Actual: {gate.actual}
                </p>
              </div>
            );
          })}
        </div>

        {/* Read-Only Rollout Policies Table */}
        <div className="pt-2 border-t border-border/80 space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Active Alert Rollout Policies (Read-Only)
          </h5>
          {policies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
              Default policy: <span className="font-mono font-semibold text-foreground">shadow_field_officer</span> (no override rows returned).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {policies.map((p) => (
                <div
                  key={p.policy_id}
                  className="rounded-xl border border-border bg-muted/20 px-3.5 py-2.5 text-xs flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-foreground">{p.track}</span>
                    <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800 text-stone-800 dark:text-stone-200 font-mono text-[10.5px] font-bold">
                      {p.rollout_mode}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Scope: {p.apiary_id || "Global default"} · Recall ≥{" "}
                    {isFiniteReal(p.min_lead_recall_gate) ? `${(p.min_lead_recall_gate * 100).toFixed(0)}%` : "—"} · FA ≤{" "}
                    {isFiniteReal(p.max_fa_per_hive_mo_gate) ? p.max_fa_per_hive_mo_gate.toFixed(2) : "—"} · ECE ≤{" "}
                    {isFiniteReal(p.max_ece_10bin_gate) ? p.max_ece_10bin_gate.toFixed(2) : "—"}
                  </div>
                  {p.promotion_reason && (
                    <div className="text-[10.5px] text-muted-foreground">Reason: {p.promotion_reason}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Field-Officer Shadow Review Queue */}
      <div className="rounded-2xl border border-border/80 bg-white dark:bg-card p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-600" />
            <h4 className="text-sm font-bold text-foreground">
              Field-Officer Shadow Review Queue
            </h4>
            <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10.5px] font-mono font-semibold tabular-nums">
              {pendingItemsCount} pending / {queueItems.length} total
            </span>
          </div>
        </div>

        {queueNote && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11.5px] text-amber-800 dark:text-amber-200">
            {queueNote}
          </div>
        )}

        {loading && queueItems.length === 0 ? (
          <div className="p-6 text-xs text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#1B9157]" />
            Loading shadow review queue...
          </div>
        ) : queueItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
            No pending shadow-mode or active-learning review items returned.
          </div>
        ) : (
          <div className="space-y-2.5">
            {queueItems.map((item) => {
              const isSwarm = item.track === "SWARM_REPRODUCTIVE";
              const isAbscond = item.track === "ABSCOND_STRESS";
              const trackClass = isSwarm
                ? "bg-amber-50 text-amber-800 ring-1 ring-emerald-300 dark:bg-amber-950/50 dark:text-amber-200"
                : isAbscond
                  ? "bg-red-50 text-red-700 ring-1 ring-orange-300 dark:bg-red-950/50 dark:text-red-200"
                  : "bg-stone-100 text-stone-700 ring-1 ring-stone-200 dark:bg-stone-800 dark:text-stone-300";
              const trackLabel = isSwarm
                ? "Reproductive Swarm"
                : isAbscond
                  ? "Stress Absconding"
                  : item.rawLabel;
              const busySwarm = verifyingKey === `${item.key}:swarm_confirmed`;
              const busyAbscond = verifyingKey === `${item.key}:abscond_confirmed`;
              const busyFalse = verifyingKey === `${item.key}:false_alarm`;
              const anyBusy = busySwarm || busyAbscond || busyFalse;

              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${trackClass}`}>
                        {trackLabel}
                      </span>
                      {item.shadowMode && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 ring-1 ring-stone-300 dark:bg-stone-800 dark:text-stone-300">
                          <Eye className="w-3 h-3" />
                          Shadow Mode
                        </span>
                      )}
                      {item.probability !== null && (
                        <span className="text-[10.5px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                          {(item.probability * 100).toFixed(1)}%
                        </span>
                      )}
                      <span className="text-xs font-bold text-foreground truncate">{item.hiveLabel}</span>
                      <span className="text-[10.5px] font-mono text-muted-foreground">({item.sourceKind})</span>
                    </div>
                    {item.timestamp && (
                      <span className="text-[10.5px] font-mono text-muted-foreground shrink-0">
                        {new Date(item.timestamp).toLocaleString()}
                      </span>
                    )}
                  </div>

                  {item.reason && (
                    <p className="text-[11.5px] text-muted-foreground">{item.reason}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {item.verdict ? (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {formatVerdictLabel(item.verdict)}
                      </span>
                    ) : !item.sampleId ? (
                      <span className="text-[11px] text-muted-foreground">
                        No linked active-learning sample_id — read-only shadow record.
                      </span>
                    ) : (
                      <span className="text-[10.5px] font-mono text-muted-foreground">
                        sample_id: {item.sampleId}
                      </span>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => void handleVerify(item, "swarm_confirmed")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800/70 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busySwarm && <Loader2 className="w-3 h-3 animate-spin" />}
                        Swarm Confirmed
                      </button>
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => void handleVerify(item, "abscond_confirmed")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 dark:bg-red-950/40 dark:hover:bg-red-950/70 dark:text-red-200 dark:border-red-800/70 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busyAbscond && <Loader2 className="w-3 h-3 animate-spin" />}
                        Absconding
                      </button>
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => void handleVerify(item, "false_alarm")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 dark:text-stone-200 dark:border-stone-700 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busyFalse && <Loader2 className="w-3 h-3 animate-spin" />}
                        False Alarm
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ShadowModeReviewPanel;
