import { useState, useEffect, useCallback } from "react";
import {
  X,
  Bell,
  Plus,
  Trash2,
  BellRing,
  BellOff,
  Check,
  AlertTriangle,
  ShieldAlert,
  Info,
  Sparkles,
  ArrowRight,
  Zap,
  RefreshCw,
  CheckCircle2,
  Eye,
  Loader2,
  Activity,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { API_V1_URL, getAuthHeaders } from "@/services/api";
import { useDeviceId } from "@/hooks/use-device-id";
import { toast } from "sonner";
import { notifyFieldError } from "@/lib/fieldErrorTranslator";
import { formatOrchardTime } from "@/lib/fieldTimezone";
import {
  buildNotificationCebaPrompt,
  resolveNotificationAction,
} from "@/lib/cebaNotificationPrompt";
import { useViewMode } from "@/contexts/ViewModeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import {
  buildDualTrackPlaybook,
  humanizeAlertMetric,
} from "@/lib/beekeeper-playbook";
import { sanitizeFarmerText } from "@/lib/plainEnglish";

type AlertRule = {
  id: string;
  hive_label: string;
  metric: string;
  comparator: string;
  threshold: number;
  window_hours: number;
  enabled: boolean;
};

type AlertEvent = {
  id: string;
  hive_label: string;
  metric: string;
  value: number | null;
  message: string;
  acknowledged: boolean;
  created_at: string;
};

type TriageVerdict = "swarm_confirmed" | "abscond_confirmed" | "false_alarm";

type FusionDecisionRow = {
  decision_id: string;
  user_id?: string | null;
  hive_id: string;
  status?: string | null;
  severity?: string | null;
  fused_prob?: number | null;
  alert_track?: string | null;
  p_swarm_reproductive?: number | null;
  p_abscond_stress?: number | null;
  swarm_stage?: string | null;
  abscond_stage?: string | null;
  shadow_mode?: boolean | null;
  farmer_verdict?: string | null;
  verdict_source?: string | null;
  created_at?: string | null;
  evaluated_at?: string | null;
  evidence_json?: Record<string, unknown> | null;
};

type ActiveLearningQueueRow = {
  sample_id?: string;
  sampleId?: string;
  hive_id?: string;
  hiveId?: string;
  hive_name?: string;
  hiveName?: string;
  predicted_label?: string;
  predictedLabel?: string;
  fused_probability?: number | null;
  confidence?: number | null;
  verification_status?: string | null;
  verified_label?: string | null;
  status?: string | null;
  verdict?: string | null;
  shadow_mode?: boolean | null;
  alert_track?: string | null;
  created_at?: string | null;
  capturedAt?: string | null;
  evidence_json?: Record<string, unknown> | null;
};

type UnifiedTriageItem = {
  key: string;
  sourceKind: "fusion_decision" | "active_learning_queue";
  sampleId: string | null;
  decisionId: string | null;
  hiveLabel: string;
  track: "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | null;
  stage: string | null;
  rawLabel: string;
  probability: number | null;
  shadowMode: boolean;
  timestamp: string | null;
  verdict: string | null;
  verificationStatus: string | null;
  reason: string | null;
};

function inferDualTrackStage(stage: string | null, probability: number | null): string {
  if (stage && stage.trim() && stage.toLowerCase() !== "none") {
    return stage.trim().toLowerCase();
  }
  const p = probability ?? 0.6;
  if (p >= 0.8) return "imminent";
  if (p >= 0.55) return "prepare";
  return "watch";
}

function isFiniteRealNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: string; message?: string; status?: number };
  const code = String(record.code || "").toUpperCase();
  const msg = String(record.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    record.status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

function classifyTrack(rawTrack?: string | null, rawLabel?: string | null): "SWARM_REPRODUCTIVE" | "ABSCOND_STRESS" | null {
  const combined = `${rawTrack || ""} ${rawLabel || ""}`.toLowerCase();
  if (combined.includes("swarm")) return "SWARM_REPRODUCTIVE";
  if (combined.includes("abscond")) return "ABSCOND_STRESS";
  return null;
}

function normalizeProbability(value: unknown): number | null {
  if (!isFiniteRealNumber(value)) return null;
  if (value < 0 || value > 1) return null;
  return value;
}

function formatVerdictBadge(verdict: string | null): string {
  switch ((verdict || "").toLowerCase()) {
    case "swarm_confirmed":
      return "Swarm Confirmed";
    case "abscond_confirmed":
    case "absconding_confirmed":
      return "Absconding Confirmed";
    case "false_alarm":
      return "False Alarm";
    case "confirmed":
      return "Confirmed";
    case "unsure":
      return "Unsure";
    default:
      return verdict || "";
  }
}

async function resolveTriageSession(): Promise<{ userId: string | null; accessToken: string | null }> {
  const candidates = [supabaseBeeYield, supabase];
  for (const client of candidates) {
    try {
      const resp = await client?.auth?.getSession?.();
      const session = resp?.data?.session;
      if (session?.user?.id) {
        return {
          userId: String(session.user.id),
          accessToken: session.access_token ? String(session.access_token) : null,
        };
      }
    } catch {
      // gracefully try next client
    }
  }
  return { userId: null, accessToken: null };
}

const METRICS = [
  { value: "predicted_bees_per_min", label: "Predicted bees/min" },
  { value: "actual_bees_per_min", label: "Actual bees/min" },
  { value: "wind_kmh", label: "Wind speed (km/h)" },
  { value: "temp_c", label: "Temperature (°C)" },
  { value: "precip_mm", label: "Precipitation (mm)" },
  { value: "bloom_intensity", label: "Bloom intensity (%)" },
];

const EMPTY_RULE = {
  hive_label: "Hive 1",
  metric: "predicted_bees_per_min",
  comparator: "lt",
  threshold: 30,
  window_hours: 48,
  enabled: true,
};

export default function AlertsPage({
  isOpen,
  onClose,
  embedded = false,
  onTabChange,
}: {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string, action?: string) => void;
}) {
  const deviceId = useDeviceId();
  const { isFieldView, isProView } = useViewMode();
  const { language } = useLanguage();
  const isSw = (language || "").toLowerCase().startsWith("sw");
  const locale: "en" | "sw" = isSw ? "sw" : "en";
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [draft, setDraft] = useState(EMPTY_RULE);
  const [pushPerm, setPushPerm] = useState<NotificationPermission>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "default",
  );
  const [triageItems, setTriageItems] = useState<UnifiedTriageItem[]>([]);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageSignedIn, setTriageSignedIn] = useState<boolean | null>(null);
  const [triageToken, setTriageToken] = useState<string | null>(null);
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);
  const [triageNote, setTriageNote] = useState<string | null>(null);

  const loadTriageFeed = useCallback(async () => {
    setTriageLoading(true);
    setTriageNote(null);
    try {
      const session = await resolveTriageSession();
      if (!session.userId) {
        setTriageSignedIn(false);
        setTriageToken(null);
        setTriageItems([]);
        return;
      }
      setTriageSignedIn(true);
      setTriageToken(session.accessToken);

      const fusionPromise = (async (): Promise<FusionDecisionRow[]> => {
        if (!supabaseBeeYield) return [];
        try {
          const { data, error } = await supabaseBeeYield
            .from("fusion_decisions")
            .select(
              "decision_id,user_id,hive_id,status,severity,fused_prob,alert_track,p_swarm_reproductive,p_abscond_stress,swarm_stage,abscond_stage,shadow_mode,farmer_verdict,verdict_source,created_at,evaluated_at,evidence_json"
            )
            .eq("user_id", session.userId)
            .order("created_at", { ascending: false })
            .limit(20);
          if (error) {
            if (!isMissingSchemaError(error)) {
              console.warn("fusion_decisions read skipped:", error.message);
            }
            return [];
          }
          return Array.isArray(data) ? (data as FusionDecisionRow[]) : [];
        } catch (err) {
          if (!isMissingSchemaError(err)) {
            console.warn("fusion_decisions fetch failed:", err);
          }
          return [];
        }
      })();

      const queuePromise = (async (): Promise<{ rows: ActiveLearningQueueRow[]; unavailable: boolean }> => {
        try {
          const baseAuth = await getAuthHeaders("/active-learning/queue");
          const headers: Record<string, string> = {
            Accept: "application/json",
            ...baseAuth,
          };
          if (session.accessToken) {
            headers.Authorization = `Bearer ${session.accessToken}`;
          }
          if (!headers.Authorization) {
            return { rows: [], unavailable: false };
          }
          const resp = await fetch(`${API_V1_URL}/active-learning/queue`, {
            method: "GET",
            headers,
          });
          if (!resp.ok) {
            return { rows: [], unavailable: resp.status === 503 };
          }
          const payload = await resp.json().catch(() => null);
          const rows = Array.isArray(payload?.items) ? (payload.items as ActiveLearningQueueRow[]) : [];
          return { rows, unavailable: payload?.storage_status === "unavailable" };
        } catch {
          return { rows: [], unavailable: true };
        }
      })();

      const [fusionRows, queueResult] = await Promise.all([fusionPromise, queuePromise]);
      const seenSampleIds = new Set<string>();
      const unified: UnifiedTriageItem[] = [];

      for (const q of queueResult.rows) {
        const sampleId = (q.sample_id || q.sampleId || "").trim() || null;
        if (sampleId) seenSampleIds.add(sampleId);
        const evidence = q.evidence_json && typeof q.evidence_json === "object" ? q.evidence_json : null;
        const rawTrack = q.alert_track || (typeof evidence?.alert_track === "string" ? evidence.alert_track : null);
        const rawLabel = q.predicted_label || q.predictedLabel || "review_pending";
        const track = classifyTrack(rawTrack, rawLabel);
        const rawProb =
          q.fused_probability !== undefined && q.fused_probability !== null
            ? q.fused_probability
            : q.confidence;
        const shadowFlag = q.shadow_mode === true || evidence?.shadow_mode === true;
        const rawVerdict =
          (q.verdict && q.verdict !== "pending" ? q.verdict : null) ||
          (q.verified_label && q.verification_status === "farmer_verified" ? q.verified_label : null);

        unified.push({
          key: `al:${sampleId || q.hive_id || unified.length}`,
          sourceKind: "active_learning_queue",
          sampleId,
          decisionId: typeof evidence?.decision_id === "string" ? evidence.decision_id : null,
          hiveLabel: String(q.hive_name || q.hiveName || q.hive_id || q.hiveId || "Unlinked Hive"),
          track,
          stage:
            typeof evidence?.stage === "string"
              ? evidence.stage
              : typeof evidence?.swarm_stage === "string" && track === "SWARM_REPRODUCTIVE"
                ? evidence.swarm_stage
                : typeof evidence?.abscond_stage === "string" && track === "ABSCOND_STRESS"
                  ? evidence.abscond_stage
                  : null,
          rawLabel,
          probability: normalizeProbability(rawProb),
          shadowMode: shadowFlag,
          timestamp: q.created_at || q.capturedAt || null,
          verdict: rawVerdict,
          verificationStatus: q.verification_status || q.status || null,
          reason: typeof evidence?.reason === "string" ? evidence.reason : null,
        });
      }

      for (const row of fusionRows) {
        const evidence = row.evidence_json && typeof row.evidence_json === "object" ? row.evidence_json : null;
        const linkedSampleId =
          typeof evidence?.sample_id === "string" && evidence.sample_id.trim()
            ? evidence.sample_id.trim()
            : null;
        if (linkedSampleId && seenSampleIds.has(linkedSampleId)) continue;

        const track = classifyTrack(row.alert_track, row.status);
        let probability: number | null = null;
        if (track === "SWARM_REPRODUCTIVE" && normalizeProbability(row.p_swarm_reproductive) !== null) {
          probability = normalizeProbability(row.p_swarm_reproductive);
        } else if (track === "ABSCOND_STRESS" && normalizeProbability(row.p_abscond_stress) !== null) {
          probability = normalizeProbability(row.p_abscond_stress);
        } else {
          probability = normalizeProbability(row.fused_prob);
        }

        const verdictVal =
          row.farmer_verdict && row.farmer_verdict !== "pending" ? row.farmer_verdict : null;

        unified.push({
          key: `fd:${row.decision_id}`,
          sourceKind: "fusion_decision",
          sampleId: linkedSampleId,
          decisionId: row.decision_id,
          hiveLabel: String(
            (typeof evidence?.hive_name === "string" && evidence.hive_name) || row.hive_id || "Unlinked Hive"
          ),
          track,
          stage:
            track === "SWARM_REPRODUCTIVE"
              ? row.swarm_stage || null
              : track === "ABSCOND_STRESS"
                ? row.abscond_stage || null
                : null,
          rawLabel: String(row.status || row.alert_track || "fusion_decision"),
          probability,
          shadowMode: row.shadow_mode === true,
          timestamp: row.evaluated_at || row.created_at || null,
          verdict: verdictVal,
          verificationStatus: verdictVal ? "farmer_verified" : "pending",
          reason: typeof evidence?.reason === "string" ? evidence.reason : null,
        });
      }

      unified.sort((a, b) => {
        const ta = a.timestamp ? Date.parse(a.timestamp) : 0;
        const tb = b.timestamp ? Date.parse(b.timestamp) : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      });

      setTriageItems(unified);
      if (queueResult.unavailable && fusionRows.length === 0) {
        setTriageNote("Live active-learning queue is currently offline. Showing synced records only.");
      }
    } catch {
      setTriageItems([]);
      setTriageNote("Triage feed could not be loaded while offline.");
    } finally {
      setTriageLoading(false);
    }
  }, []);

  const submitTriageVerdict = async (item: UnifiedTriageItem, verdict: TriageVerdict) => {
    if (!item.sampleId) {
      toast.error("Cannot verify yet: no linked active-learning sample ID for this item.");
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
      if (triageToken) {
        headers.Authorization = `Bearer ${triageToken}`;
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
          toast.error(detail || "Sample not found for your account.");
        } else if (resp.status === 401) {
          toast.error(detail || "Session expired — please sign in again.");
        } else if (resp.status === 503) {
          toast.error(detail || "Verification service is temporarily unavailable.");
        } else {
          toast.error(detail || `Verification failed (HTTP ${resp.status}).`);
        }
        return;
      }

      const payload = await resp.json().catch(() => null);
      if (payload && payload.persisted === false && payload.storage_status === "error") {
        toast.error("Database refused the verification update. Please retry.");
        return;
      }

      setTriageItems((prev) =>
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
      toast.success(`Saved ground truth: ${formatVerdictBadge(verdict)}`);
    } catch {
      toast.error("Network error while submitting ground-truth verdict.");
    } finally {
      setVerifyingKey(null);
    }
  };

  const load = useCallback(async () => {
    try {
      const [{ data: r, error: errR }, { data: e, error: errE }] = await Promise.all([
        supabase.from("alert_rules").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }),
        supabase.from("alert_events").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(50),
      ]);
      if (errR) notifyFieldError(errR, "Unable to load alert rules");
      if (errE) notifyFieldError(errE, "Unable to load recent data events");
      setRules((r as AlertRule[]) || []);
      setEvents((e as AlertEvent[]) || []);
    } catch (err) {
      notifyFieldError(err, "Field alert sync interrupted");
    }
  }, [deviceId]);

  useEffect(() => {
    if (isOpen) {
      load();
      loadTriageFeed();
    }
  }, [isOpen, load, loadTriageFeed]);

  const requestPush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.error("Browser notifications not supported on this mobile device");
      return;
    }
    const res = await Notification.requestPermission();
    setPushPerm(res);
    if (res === "granted") toast.success("Browser push notifications enabled!");
  };

  const addRule = async () => {
    const { error } = await supabase.from("alert_rules").insert({
      device_id: deviceId,
      ...draft,
    });
    if (error) {
      notifyFieldError(error, "Could not save alert rule");
      return;
    }
    toast.success("Alert rule created successfully");
    setShowNew(false);
    setDraft(EMPTY_RULE);
    load();
  };

  const deleteRule = async (id: string) => {
    const { error } = await supabase.from("alert_rules").delete().eq("id", id);
    if (error) {
      notifyFieldError(error, "Could not remove alert rule");
      return;
    }
    toast.success("Rule removed");
    load();
  };

  const toggleRule = async (r: AlertRule) => {
    const { error } = await supabase.from("alert_rules").update({ enabled: !r.enabled }).eq("id", r.id);
    if (error) {
      notifyFieldError(error, "Could not update rule status");
      return;
    }
    load();
  };

  const ackEvent = async (id: string) => {
    const { error } = await supabase.from("alert_events").update({ acknowledged: true }).eq("id", id);
    if (error) {
      notifyFieldError(error, "Could not acknowledge event");
      return;
    }
    load();
  };

  const testFire = async (r: AlertRule) => {
    const msg = `TEST: ${r.hive_label} ${METRICS.find((m) => m.value === r.metric)?.label} ${cmpLabel(r.comparator)} ${r.threshold}`;
    await supabase.from("alert_events").insert({
      device_id: deviceId,
      rule_id: r.id,
      hive_label: r.hive_label,
      metric: r.metric,
      value: r.threshold,
      message: msg,
    });
    toast.warning(msg);
    if (pushPerm === "granted") new Notification("BeeYield Alert", { body: msg, icon: "/favicon.ico" });
    load();
  };

  if (!isOpen) return null;

  const content = (
    <div className="font-noti w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-stone-900 dark:text-white">
              Alerts &amp; Notifications
            </h2>
            <p className="text-[12.5px] text-stone-500 dark:text-stone-400">
              Threshold rules for colony activity, weather, and bloom conditions
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pushPerm !== "granted" ? (
            <button
              onClick={requestPush}
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 text-stone-700 dark:text-stone-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-emerald-600" />
              Enable push
            </button>
          ) : (
            <span className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-semibold flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              Push active
            </span>
          )}
          <button
            onClick={() => setShowNew(true)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>New rule</span>
          </button>
          {!embedded && (
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showNew && (
        <div className="p-5 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FAF9F6] dark:bg-stone-900/60 space-y-4">
          <h3 className="font-bold text-sm tracking-[-0.01em] text-stone-900 dark:text-white">
            Create alert rule
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Hive label
              <input
                value={draft.hive_label}
                onChange={(e) => setDraft({ ...draft, hive_label: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-sm text-stone-900 dark:text-white"
              />
            </label>
            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Metric
              <select
                value={draft.metric}
                onChange={(e) => setDraft({ ...draft, metric: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-sm text-stone-900 dark:text-white"
              >
                {METRICS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Comparator
              <select
                value={draft.comparator}
                onChange={(e) => setDraft({ ...draft, comparator: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-sm text-stone-900 dark:text-white"
              >
                <option value="lt">Below</option>
                <option value="gt">Above</option>
                <option value="eq">Equals</option>
              </select>
            </label>
            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Threshold
              <input
                type="number"
                step="0.1"
                value={draft.threshold}
                onChange={(e) => setDraft({ ...draft, threshold: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-sm font-mono tabular-nums text-stone-900 dark:text-white"
              />
            </label>
            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Window (hours)
              <input
                type="number"
                value={draft.window_hours}
                onChange={(e) => setDraft({ ...draft, window_hours: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-sm font-mono tabular-nums text-stone-900 dark:text-white"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              onClick={addRule}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              Save rule
            </button>
            <button
              onClick={() => {
                setShowNew(false);
                setDraft(EMPTY_RULE);
              }}
              className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <div>
          <h3 className="text-xs uppercase tracking-wider text-stone-400 font-semibold mb-2.5">
            Active rules ({rules.length})
          </h3>
          <div className="space-y-2.5">
            {rules.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 text-xs text-stone-500 text-center">
                No alert rules configured yet.
              </div>
            )}
            {rules.map((r) => (
              <div
                key={r.id}
                className={`p-3.5 rounded-2xl border transition-all ${
                  r.enabled
                    ? "border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900/70 shadow-2xs"
                    : "border-stone-200/60 dark:border-stone-800/50 bg-stone-50/70 dark:bg-stone-900/30 opacity-60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="text-[13.5px] font-bold tracking-[-0.01em] text-stone-900 dark:text-white">
                      {r.hive_label}
                    </div>
                    <div className="text-[12px] text-stone-500 dark:text-stone-400">
                      {METRICS.find((m) => m.value === r.metric)?.label || humanizeAlertMetric(r.metric, locale)}{" "}
                      {cmpLabel(r.comparator)}{" "}
                      <span className="font-mono font-semibold text-stone-900 dark:text-white tabular-nums">
                        {r.threshold}
                      </span>{" "}
                      · <span className="font-mono tabular-nums">{r.window_hours}h</span> window
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => testFire(r)}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      title="Test rule"
                    >
                      <Zap className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => toggleRule(r)}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      title={r.enabled ? "Disable" : "Enable"}
                    >
                      {r.enabled ? <BellRing className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => deleteRule(r.id)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      title="Delete rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs uppercase tracking-wider text-stone-400 font-semibold">
              Recent events ({events.length})
            </h3>
            <span className="text-[10.5px] font-mono text-stone-400">Orchard Solar Time</span>
          </div>
          <div className="space-y-2.5">
            {events.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 text-xs text-stone-500 text-center">
                No events yet. All colony vitals are within target parameters.
              </div>
            )}
            {events.map((e) => {
              const metric = (e.metric || "").toLowerCase();
              const val = e.value;
              const isCritical =
                (metric.includes("temp") && val !== null && (val < 32 || val > 38)) ||
                (metric.includes("bees_per_min") && val !== null && val < 5);
              const isWarning =
                !isCritical &&
                (metric.includes("wind") || metric.includes("temp") || metric.includes("precip") || metric.includes("bloom"));

              const cardClass = e.acknowledged
                ? "border-stone-200/70 dark:border-stone-800/60 bg-stone-50/50 dark:bg-stone-900/30 opacity-60"
                : isCritical
                  ? "border-rose-200 dark:border-rose-900/60 bg-white dark:bg-stone-900/80 shadow-2xs"
                  : isWarning
                    ? "border-amber-200/90 dark:border-amber-900/50 bg-white dark:bg-stone-900/80 shadow-2xs"
                    : "border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900/80";

              const badgeClass = isCritical
                ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300"
                : isWarning
                  ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300";

              const iconWrapClass = isCritical
                ? "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80"
                : isWarning
                  ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80"
                  : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80";

              const tierLabel = isCritical ? "Critical" : isWarning ? "Attention" : "Advisory";
              const Icon = isCritical ? ShieldAlert : isWarning ? AlertTriangle : Info;
              const directAction = resolveNotificationAction({
                title: `${tierLabel} · ${e.hive_label}`,
                message: e.message,
                metric: e.metric,
                hiveLabel: e.hive_label,
                category: "threshold-alert",
              });

              return (
                <div key={e.id} className={`p-4 rounded-2xl border ${cardClass} transition-all`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${iconWrapClass}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${badgeClass}`}>
                            {tierLabel}
                          </span>
                          <span className="text-[13.5px] font-bold tracking-[-0.01em] text-stone-900 dark:text-white truncate">
                            {e.hive_label}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-stone-400">
                            · {humanizeAlertMetric(e.metric, locale)}
                            {isProView && (
                              <span className="ml-1 font-mono text-[11px] text-stone-400">
                                ({e.metric})
                              </span>
                            )}
                          </span>
                        </div>

                        <p className="text-[12.5px] text-stone-700 dark:text-stone-300 leading-relaxed">
                          {e.message}
                        </p>

                        <div className="text-xs text-stone-400 font-mono tabular-nums">
                          {formatOrchardTime(e.created_at, "full")}
                        </div>

                        {onTabChange && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onTabChange(directAction.tab)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <span>{directAction.label}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const prompt = buildNotificationCebaPrompt({
                                  title: `${tierLabel} alert · ${e.hive_label}`,
                                  message: e.message,
                                  severity: isCritical ? "critical" : isWarning ? "warning" : "info",
                                  category: "threshold-alert",
                                  hiveLabel: e.hive_label,
                                  metric: e.metric,
                                  createdAt: e.created_at,
                                });
                                onTabChange("assistant", prompt, "notification-assist");
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-50 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3 text-emerald-600" />
                              <span>Ask Ceba</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {!e.acknowledged && (
                      <button
                        type="button"
                        onClick={() => ackEvent(e.id)}
                        className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-900 shrink-0 cursor-pointer active:scale-95 transition-all"
                        title="Acknowledge"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Multimodal Triage & Dual-Track Feed (PRD-16) */}
      <section className="space-y-3 pt-2 border-t border-stone-200/80 dark:border-stone-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-[-0.01em] text-stone-900 dark:text-white">
                {isFieldView
                  ? isSw
                    ? "Tahadhari za Kugawanyika na Msongo wa Mzinga"
                    : "Colony Swarm & Stress Alerts"
                  : "Multimodal Triage & Dual-Track Feed"}
              </h3>
              <p className="text-[11.5px] text-stone-500 dark:text-stone-400">
                {isFieldView
                  ? isSw
                    ? "Soma hatua salama kisha thibitisha ulichoona mzingani"
                    : "Read the safe action steps below, then confirm what you saw at the hive"
                  : "Owner-scoped fusion decisions & active-learning ground-truth verification"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadTriageFeed}
            disabled={triageLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${triageLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {triageNote && (
          <div className="px-3 py-2 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-[11.5px] text-amber-800 dark:text-amber-200">
            {triageNote}
          </div>
        )}

        {triageSignedIn === false ? (
          <div className="p-5 rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 bg-[#FAF9F6] dark:bg-stone-900/40 text-xs text-stone-600 dark:text-stone-400 text-center">
            Sign in to view your colony&apos;s multimodal triage decisions and submit ground-truth feedback.
          </div>
        ) : triageLoading && triageItems.length === 0 ? (
          <div className="p-5 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900/60 text-xs text-stone-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            Loading colony alerts...
          </div>
        ) : triageItems.length === 0 ? (
          <div className="p-5 rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 text-xs text-stone-500 text-center">
            No multimodal triage decisions or pending active-learning samples for this account yet.
          </div>
        ) : (
          <div className="space-y-3">
            {triageItems.map((item) => {
              const isSwarm = item.track === "SWARM_REPRODUCTIVE";
              const isAbscond = item.track === "ABSCOND_STRESS";
              const trackClass = isSwarm
                ? "bg-amber-50 text-amber-800 ring-1 ring-emerald-300/80 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-emerald-700/70"
                : isAbscond
                  ? "bg-red-50 text-red-700 ring-1 ring-orange-300/80 dark:bg-red-950/50 dark:text-red-200 dark:ring-orange-700/70"
                  : "bg-stone-100 text-stone-700 ring-1 ring-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-700";
              const trackLabel = isFieldView
                ? isSwarm
                  ? isSw
                    ? "Nyuki Wanajiandaa Kugawanyika"
                    : "Colony Preparing to Swarm"
                  : isAbscond
                    ? isSw
                      ? "Hatari ya Msongo — Nyuki Wanaweza Kuhama"
                      : "Stress Alert — Colony May Leave"
                    : humanizeAlertMetric(item.rawLabel, locale)
                : isSwarm
                  ? "SWARM_REPRODUCTIVE · Reproductive Swarm"
                  : isAbscond
                    ? "ABSCOND_STRESS · Stress Absconding"
                    : item.rawLabel;
              const dualTrackPlaybook =
                isSwarm || isAbscond
                  ? buildDualTrackPlaybook(
                      isSwarm ? "swarm" : "absconding",
                      inferDualTrackStage(item.stage, item.probability),
                      item.probability ?? 0.65,
                      item.reason ? [item.reason] : [],
                    )
                  : null;
              const isVerified = Boolean(item.verdict);
              const busySwarm = verifyingKey === `${item.key}:swarm_confirmed`;
              const busyAbscond = verifyingKey === `${item.key}:abscond_confirmed`;
              const busyFalse = verifyingKey === `${item.key}:false_alarm`;
              const anyBusy = busySwarm || busyAbscond || busyFalse;

              return (
                <div
                  key={item.key}
                  className="p-4 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900/75 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full ${trackClass}`}>
                        {trackLabel}
                      </span>
                      {item.shadowMode && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 ring-1 ring-stone-300/80 dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-600">
                          <Eye className="w-3 h-3" />
                          {isFieldView
                            ? isSw
                              ? "Onyo la Mapema — Tafadhali Thibitisha"
                              : "Early Preview — Please Confirm"
                            : "Shadow Mode: Field-Officer Review Only (PRD-16 6-Gate Lock)"}
                        </span>
                      )}
                      {item.probability !== null && isProView && (
                        <span className="text-[10.5px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/70">
                          {(item.probability * 100).toFixed(1)}%
                        </span>
                      )}
                      <span className="text-[13px] font-bold text-stone-900 dark:text-white truncate">
                        {item.hiveLabel}
                      </span>
                    </div>
                    {item.timestamp && (
                      <span className="text-[11px] font-mono text-stone-400 tabular-nums shrink-0">
                        {formatOrchardTime(item.timestamp, "full")}
                      </span>
                    )}
                  </div>

                  {item.reason && (
                    <p className="text-[12px] text-stone-600 dark:text-stone-300 leading-relaxed">
                      {isFieldView ? sanitizeFarmerText(item.reason) : item.reason}
                    </p>
                  )}

                  {/* Inline Dual-Track Action Playbook directly above Ground-Truth Verification */}
                  {dualTrackPlaybook && (
                    <ActionPlaybookCard
                      playbook={dualTrackPlaybook}
                      compact
                      onAction={
                        onTabChange
                          ? (actionType) => {
                              if (actionType === "log_inspection") {
                                onTabChange("inspections", item.hiveLabel);
                              } else {
                                onTabChange("inspections");
                              }
                            }
                          : undefined
                      }
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {isVerified ? (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {formatVerdictBadge(item.verdict)}
                      </span>
                    ) : !item.sampleId ? (
                      <span className="text-[11px] text-stone-500 dark:text-stone-400">
                        {isFieldView
                          ? isSw
                            ? "Inasubiri rekodi ya ukaguzi ili kuthibitisha."
                            : "Waiting for linked check record before verification."
                          : "Awaiting linked active-learning sample for verification."}
                      </span>
                    ) : isFieldView ? (
                      <span className="text-[11px] text-stone-500 dark:text-stone-400">
                        {isSw
                          ? "Thibitisha ulichoona mzingani:"
                          : "Confirm what you saw at the hive:"}
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono text-stone-400">
                        sample: {item.sampleId}
                      </span>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => submitTriageVerdict(item, "swarm_confirmed")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800/70 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busySwarm && <Loader2 className="w-3 h-3 animate-spin" />}
                        Swarm Confirmed
                      </button>
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => submitTriageVerdict(item, "abscond_confirmed")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 dark:bg-red-950/40 dark:hover:bg-red-950/70 dark:text-red-200 dark:border-red-800/70 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busyAbscond && <Loader2 className="w-3 h-3 animate-spin" />}
                        Absconding
                      </button>
                      <button
                        type="button"
                        disabled={!item.sampleId || anyBusy}
                        onClick={() => submitTriageVerdict(item, "false_alarm")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 dark:text-stone-200 dark:border-stone-700 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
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
      </section>

      <div className="p-3.5 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-[#FAF9F6] dark:bg-stone-900/50 text-[12px] text-stone-600 dark:text-stone-400 leading-relaxed">
        <span className="font-semibold text-stone-900 dark:text-white">How alerts work:</span> Activity Forecaster writes daily forecast snapshots; opening the Forecaster or Alerts re-evaluates rules against the latest predictions, weather, and bloom conditions.
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white dark:bg-[#161513] border border-stone-200/80 dark:border-stone-800 rounded-2xl w-full max-w-5xl shadow-2xl p-5 sm:p-6 overflow-y-auto max-h-[90vh] my-auto">
        {content}
      </div>
    </div>
  );
}

function cmpLabel(c: string) {
  return c === "lt" ? "<" : c === "gt" ? ">" : "=";
}

// Exported helper for the Forecaster to call when it produces a new prediction.
// Dedupes per (rule, snapshot date, hive) so the same forecast doesn't fire repeatedly.
export async function evaluateAlerts(
  deviceId: string,
  sample: { hive_label: string; metric: string; value: number; snapshotDate?: string }
) {
  const { data: rules } = await supabase
    .from("alert_rules")
    .select("*")
    .eq("device_id", deviceId)
    .eq("enabled", true)
    .eq("metric", sample.metric)
    .eq("hive_label", sample.hive_label);
  if (!rules || rules.length === 0) return;
  const snapshot = sample.snapshotDate || new Date().toISOString().slice(0, 10);
  for (const r of rules as AlertRule[]) {
    const v = sample.value;
    const fires =
      (r.comparator === "lt" && v < r.threshold) ||
      (r.comparator === "gt" && v > r.threshold) ||
      (r.comparator === "eq" && Math.abs(v - r.threshold) < 0.01);
    if (!fires) continue;
    const dedupe_key = `${r.id}|${snapshot}|${r.hive_label}`;
    const msg = `${r.hive_label}: ${sample.metric} = ${v.toFixed(1)} (${cmpLabel(r.comparator)} ${r.threshold})`;
    const { data: inserted, error } = await supabase
      .from("alert_events")
      .insert({
        device_id: deviceId,
        rule_id: r.id,
        hive_label: r.hive_label,
        metric: r.metric,
        value: v,
        message: msg,
        dedupe_key,
        snapshot_date: snapshot,
      })
      .select("id");
    if (error) {
      if ((error as { code?: string }).code !== "23505") console.warn("alert insert", error);
      continue;
    }
    if (!inserted || inserted.length === 0) continue;
    toast.warning(msg);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("BeeYield Alert", { body: msg, icon: "/favicon.ico", tag: dedupe_key });
    }
  }
}
