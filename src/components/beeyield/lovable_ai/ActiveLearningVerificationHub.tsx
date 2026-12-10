import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  CloudOff,
  HelpCircle,
  RefreshCw,
  Volume2,
  XCircle,
} from "lucide-react";
import {
  type AppLocale,
  CLINICAL_DISCLOSURE,
  type HiveType,
  type LightingBucket,
  type VerificationVerdict,
  listPendingVerifications,
  saveOfflineVerification,
  syncPendingVerifications,
} from "../../../lib/beevision-offline-db";

export interface ActiveLearningQueueItem {
  sample_id: string;
  hive_id: string;
  hive_type: HiveType;
  lighting_bucket: LightingBucket;
  image_uri?: string | null;
  audio_uri?: string | null;
  captured_at: string;
  tentative_hypothesis?: {
    status?: string;
    fused_probability?: number;
    disagreement_score?: number;
    recommended_action?: string;
  };
}

export interface ActiveLearningVerificationHubProps {
  apiBaseUrl?: string;
  authToken?: string;
  hiveIdFilter?: string;
  locale?: AppLocale;
}

const I18N = {
  en: {
    title: "Active Learning Verification Hub",
    subtitle: "PRD-06 / PRD-07 — 1-Tap Farmer Ground-Truth & COLOSS Wash Sync",
    refresh: "Refresh Queue",
    syncOffline: "Sync Offline",
    empty: "No borderline or cross-modal disagreement samples awaiting verification.",
    confirmed: "Confirmed",
    falseAlarm: "False Alarm",
    unsure: "Unsure",
    washLabel: "COLOSS 300-bee wash mites (optional)",
    queenSeen: "Queen or fresh eggs seen",
    notesPlaceholder: "Field notes (e.g., ants on stand, chalkbrood mummies)...",
    savedOffline: "Saved offline — will sync automatically on 3G/Wi-Fi.",
    syncedOk: "Verified & tagged for hive-disjoint retraining.",
  },
  sw: {
    title: "Kituo cha Uthibitisho wa AI (Active Learning)",
    subtitle: "PRD-06 / PRD-07 — Uthibitisho wa Mfugaji na Kipimo cha COLOSS",
    refresh: "Onyesha Upya",
    syncOffline: "Tuma Zilizohifadhiwa",
    empty: "Hakuna sampuli za utata zinazosubiri uthibitisho kwa sasa.",
    confirmed: "Imethibitishwa",
    falseAlarm: "Tahadhari ya Uongo",
    unsure: "Sina Uhakika",
    washLabel: "Kupe wa Varroa kwa nyuki 300 (hiari)",
    queenSeen: "Malkia au mayai mapya yameonekana",
    notesPlaceholder: "Maelezo ya shambani...",
    savedOffline: "Imehifadhiwa bila mtandao — itatumwa mtandao ukirudi.",
    syncedOk: "Imethibitishwa na kuhifadhiwa kuboresha mafunzo ya AI.",
  },
} as const;

export const ActiveLearningVerificationHub: React.FC<
  ActiveLearningVerificationHubProps
> = ({ apiBaseUrl = "", authToken, hiveIdFilter, locale = "en" }) => {
  const t = I18N[locale];
  const [items, setItems] = useState<ActiveLearningQueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [washBySample, setWashBySample] = useState<Record<string, string>>({});
  const [queenBySample, setQueenBySample] = useState<Record<string, boolean>>({});
  const [notesBySample, setNotesBySample] = useState<Record<string, string>>({});

  const refreshOfflineCount = useCallback(async () => {
    try {
      const pending = await listPendingVerifications();
      setPendingOfflineCount(pending.length);
    } catch {
      // IndexedDB unavailable in SSR/headless environments
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (hiveIdFilter) params.set("hive_id", hiveIdFilter);
      const url = `${apiBaseUrl}/api/v1/active-learning/queue${params.toString() ? `?${params.toString()}` : ""}`;
      const res = await fetch(url, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: ActiveLearningQueueItem[] };
        setItems(data.items ?? []);
      }
    } catch {
      // Keep existing list when offline
    } finally {
      setLoading(false);
      await refreshOfflineCount();
    }
  }, [apiBaseUrl, authToken, hiveIdFilter, refreshOfflineCount]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const handleVerdict = async (
    item: ActiveLearningQueueItem,
    verdict: VerificationVerdict
  ) => {
    const rawWash = washBySample[item.sample_id]?.trim();
    const washVal = rawWash ? Math.max(0, Math.min(300, Number.parseInt(rawWash, 10))) : null;
    const record = {
      id: `hub-${item.sample_id}-${Date.now()}`,
      sampleId: item.sample_id,
      hiveId: item.hive_id,
      hiveType: item.hive_type || "ktbh",
      lightingBucket: item.lighting_bucket || "shade",
      verdict,
      washMitesPer300Bees: Number.isFinite(washVal) ? washVal : null,
      queenOrEggsSeen: queenBySample[item.sample_id] ?? null,
      notes: notesBySample[item.sample_id] ?? "",
      createdAtIso: new Date().toISOString(),
      synced: false,
    };

    try {
      await saveOfflineVerification(record);
    } catch {
      // Fallback to direct POST if IndexedDB unavailable
    }

    const syncRes = await syncPendingVerifications(
      `${apiBaseUrl}/api/v1/active-learning/verify`,
      authToken
    ).catch(() => ({ syncedCount: 0, remainingCount: 1 }));

    setItems((prev) => prev.filter((x) => x.sample_id !== item.sample_id));
    setStatusMsg(syncRes.syncedCount > 0 ? t.syncedOk : t.savedOffline);
    await refreshOfflineCount();
  };

  const handleManualSync = async () => {
    const res = await syncPendingVerifications(
      `${apiBaseUrl}/api/v1/active-learning/verify`,
      authToken
    ).catch(() => ({ syncedCount: 0, remainingCount: pendingOfflineCount }));
    setPendingOfflineCount(res.remainingCount);
    if (res.syncedCount > 0) {
      setStatusMsg(`${t.syncedOk} (${res.syncedCount})`);
      await fetchQueue();
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">{t.title}</h2>
          <p className="text-xs text-slate-500">{t.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {pendingOfflineCount > 0 && (
            <button
              type="button"
              onClick={() => void handleManualSync()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <CloudOff className="h-3.5 w-3.5" />
              {t.syncOffline} ({pendingOfflineCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => void fetchQueue()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t.refresh}
          </button>
        </div>
      </div>

      {statusMsg && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          {statusMsg}
        </p>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
          {t.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const hyp = item.tentative_hypothesis ?? {};
            const rawWash = washBySample[item.sample_id] ?? "";
            const washNum = rawWash ? Number.parseInt(rawWash, 10) : NaN;
            const washPct = Number.isFinite(washNum)
              ? ((washNum / 300) * 100).toFixed(1)
              : null;

            return (
              <div
                key={item.sample_id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">
                      {item.hive_id}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                      {hyp.status ?? "active_learning_queue"}
                    </span>
                    {hyp.fused_probability != null && (
                      <span className="font-mono text-slate-600">
                        P={Math.round(hyp.fused_probability * 100)}%
                      </span>
                    )}
                    {hyp.disagreement_score != null && (
                      <span className="font-mono text-rose-700">
                        Δ={hyp.disagreement_score.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {item.hive_type} · {item.lighting_bucket}
                  </span>
                </div>

                {hyp.recommended_action && (
                  <p className="text-xs text-slate-700">{hyp.recommended_action}</p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {item.image_uri && (
                    <img
                      src={item.image_uri}
                      alt={`Sample ${item.sample_id}`}
                      className="h-24 w-24 rounded-lg border border-slate-200 object-cover"
                    />
                  )}
                  {item.audio_uri && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <Volume2 className="h-4 w-4 text-amber-600" />
                      <audio controls src={item.audio_uri} className="h-8" />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-600">
                      {t.washLabel}
                      {washPct && (
                        <strong className="ml-1 font-mono text-amber-800">
                          ({washPct}%)
                        </strong>
                      )}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={rawWash}
                      onChange={(e) =>
                        setWashBySample((prev) => ({
                          ...prev,
                          [item.sample_id]: e.target.value,
                        }))
                      }
                      placeholder="0 - 300"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <label className="flex items-center gap-2 pt-4 text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(queenBySample[item.sample_id])}
                      onChange={(e) =>
                        setQueenBySample((prev) => ({
                          ...prev,
                          [item.sample_id]: e.target.checked,
                        }))
                      }
                    />
                    <span>{t.queenSeen}</span>
                  </label>

                  <input
                    type="text"
                    value={notesBySample[item.sample_id] ?? ""}
                    onChange={(e) =>
                      setNotesBySample((prev) => ({
                        ...prev,
                        [item.sample_id]: e.target.value,
                      }))
                    }
                    placeholder={t.notesPlaceholder}
                    className="mt-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleVerdict(item, "confirmed")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t.confirmed}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerdict(item, "false_alarm")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t.falseAlarm}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerdict(item, "unsure")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    {t.unsure}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="border-t border-slate-200 pt-2 text-[11px] text-slate-500">
        {CLINICAL_DISCLOSURE[locale]}
      </p>
    </section>
  );
};
