import React, { useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Volume2,
  Weight,
} from "lucide-react";
import {
  type AppLocale,
  CLINICAL_DISCLOSURE,
  type EventDecisionStatus,
  type HiveFusionSnapshot,
} from "../../../lib/beevision-offline-db";

export interface HiveAnalysisCopilotPanelProps {
  snapshot: HiveFusionSnapshot;
  locale?: AppLocale;
  apiBaseUrl?: string;
  authToken?: string;
}

interface CopilotCitation {
  metric: string;
  value: string;
}

interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CopilotCitation[];
  includeClinicalDisclosure?: boolean;
  offlineFallback?: boolean;
}

type PresetWorkflow = "triage_briefing" | "root_cause_trend" | "ipm_playbook";

const COPILOT_TEXT = {
  en: {
    header: "CEBA Grounded Apiculture Copilot",
    policyLock: "Read-only sensor context · Cannot override SMS gates",
    corroborated: "Corroborated Multi-Sensor Verdict",
    watchSuppressed:
      "Single-sensor watch_list — SMS suppressed until corroborated to prevent A. m. scutellata absconding.",
    workflowBriefing: "Morning Triage Briefing",
    workflowRootCause: "Explain Root-Cause Trend",
    workflowIpm: "Zero-Chemical IPM Playbook",
    placeholder: "Ask about this hive's phenology, swarming, or Varroa trend...",
    send: "Analyze",
    thinking: "Analyzing corroborated fusion telemetry...",
    offlineNotice: "Offline deterministic summary (3G unavailable)",
    citationsLabel: "Sensor Citations",
  },
  sw: {
    header: "Msaidizi wa Uchambuzi wa AI wa CEBA",
    policyLock: "Hutumia data halisi za sensa pekee · Hawezi kubadili tahadhari za SMS",
    corroborated: "Uamuzi Uliothibitishwa na Sensa Nyingi",
    watchSuppressed:
      "Tahadhari ya sensa moja (watch_list) — SMS imezuiwa ili kuepuka kufungua mzinga bila sababu.",
    workflowBriefing: "Muhtasari wa Asubuhi",
    workflowRootCause: "Eleza Chanzo cha Mwenendo",
    workflowIpm: "Mwongozo wa IPM Bila Kemikali",
    placeholder: "Uliza kuhusu hali ya joto, uzito, sauti, au Varroa wa mzinga huu...",
    send: "Chambua",
    thinking: "Inachambua data za sensa zilizothibitishwa...",
    offlineNotice: "Muhtasari wa nje ya mtandao (hakuna 3G)",
    citationsLabel: "Vyanzo vya Sensa",
  },
} as const;

const STATUS_BADGE: Record<EventDecisionStatus, string> = {
  healthy: "bg-emerald-100 text-emerald-900",
  watch_list: "bg-slate-200 text-slate-900",
  active_learning_queue: "bg-indigo-100 text-indigo-900",
  varroa_action: "bg-amber-100 text-amber-950",
  queenless_alert: "bg-amber-100 text-amber-950",
  dearth_absconding_risk: "bg-orange-100 text-orange-950",
  cast_swarm_alert: "bg-orange-100 text-orange-950",
  swarm_urgent: "bg-red-100 text-red-900",
  swarm_departed: "bg-red-100 text-red-900",
  disturbance_urgent: "bg-red-100 text-red-900",
  robbing_critical: "bg-red-600 text-white",
};

function extractSensorCitations(snapshot: HiveFusionSnapshot): CopilotCitation[] {
  const out: CopilotCitation[] = [];
  const m = snapshot.metrics;
  if (m.wcrawGPerDay != null) {
    out.push({ metric: "WCRAW", value: `${m.wcrawGPerDay.toFixed(1)} g/day` });
  }
  if (m.thermoregulationIndex != null) {
    out.push({ metric: "TI", value: m.thermoregulationIndex.toFixed(2) });
  }
  if (m.broodTempC != null) {
    out.push({ metric: "Brood Temp", value: `${m.broodTempC.toFixed(1)}°C` });
  }
  if (m.ileMitesPer100Bees != null) {
    out.push({
      metric: "ILE",
      value: `${m.ileMitesPer100Bees.toFixed(1)}/100 bees`,
    });
  }
  if (m.broodSolidityPct != null) {
    out.push({
      metric: "Brood Solidity",
      value: `${m.broodSolidityPct.toFixed(1)}%`,
    });
  }
  if (m.roaringHours != null && m.roaringHours > 0) {
    out.push({ metric: "Roaring", value: `${m.roaringHours.toFixed(1)}h` });
  }
  return out;
}

function buildOfflineGroundedSummary(
  snapshot: HiveFusionSnapshot,
  workflow: PresetWorkflow | "custom",
  locale: AppLocale
): string {
  const m = snapshot.metrics;
  const probPct = Math.round(snapshot.fusedProbability * 100);
  const mods = snapshot.activeModalities.join(", ") || "none";

  if (locale === "sw") {
    if (workflow === "ipm_playbook") {
      return `Mzinga ${snapshot.hiveName} (${snapshot.hiveType.toUpperCase()}): Hali ni ${snapshot.status} (P=${probPct}%, sensa: ${mods}). Hatua salama bila kemikali: ${snapshot.recommendedAction} Kagua vizuizi vya siafu na kivuli kabla ya kufungua mzinga.`;
    }
    return `Mzinga ${snapshot.hiveName}: Hali ya sasa ni ${snapshot.status} (P=${probPct}%, sensa hai: ${mods}). ${snapshot.recommendedAction}${
      m.thermoregulationIndex != null
        ? ` Kiwango cha udhibiti wa joto (TI) ni ${m.thermoregulationIndex.toFixed(2)}.`
        : ""
    }${
      m.wcrawGPerDay != null
        ? ` Mwenendo wa uzito (WCRAW) ni ${m.wcrawGPerDay.toFixed(1)} g/siku.`
        : ""
    }`;
  }

  if (workflow === "ipm_playbook") {
    return `Hive ${snapshot.hiveName} (${snapshot.hiveType.toUpperCase()}) is in state "${snapshot.status}" (P_fused=${probPct}%, active sensors: ${mods}). Priority zero-chemical action: ${snapshot.recommendedAction} Keep brood box closed unless multi-sensor evidence confirms physical inspection is required.`;
  }

  return `Hive ${snapshot.hiveName} currently evaluates as "${snapshot.status}" (P_fused=${probPct}%, active sensors: ${mods}). ${snapshot.recommendedAction}${
    m.thermoregulationIndex != null
      ? ` Brood Thermoregulation Index (TI) is ${m.thermoregulationIndex.toFixed(2)}.`
      : ""
  }${
    m.wcrawGPerDay != null
      ? ` Meikle 25h weight trend (WCRAW) is ${m.wcrawGPerDay.toFixed(1)} g/day.`
      : ""
  }`;
}

export const HiveAnalysisCopilotPanel: React.FC<HiveAnalysisCopilotPanelProps> = ({
  snapshot,
  locale = "en",
  apiBaseUrl = "",
  authToken,
}) => {
  const t = COPILOT_TEXT[locale];
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const baseCitations = useMemo(() => extractSensorCitations(snapshot), [snapshot]);

  const needsDisclosureForTopic = (text: string): boolean => {
    const lowered = text.toLowerCase();
    return (
      snapshot.status === "varroa_action" ||
      snapshot.status === "queenless_alert" ||
      /varroa|mite|dwv|afb|efb|brood|harvest|honey|moisture|kupe|asali/.test(lowered)
    );
  };

  const runAnalysis = async (
    promptText: string,
    workflow: PresetWorkflow | "custom"
  ) => {
    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/ai/copilot/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          hive_id: snapshot.hiveId,
          decision_id: snapshot.decisionId,
          locale,
          language: locale,
          hive_type: snapshot.hiveType,
          workflow,
          question: promptText,
          grounded_snapshot: snapshot,
        }),
      });

      if (!res.ok) {
        throw new Error(`Copilot HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        answer?: string;
        analysis?: string;
        citations?: CopilotCitation[] | string[];
        requires_clinical_disclosure?: boolean;
      };

      const answerText = data.answer || data.analysis || buildOfflineGroundedSummary(snapshot, workflow, locale);
      const parsedCitations: CopilotCitation[] = Array.isArray(data.citations) && data.citations.length > 0
        ? data.citations.map((c) => {
            if (typeof c === "string") {
              const [metric, ...rest] = c.split("=");
              return { metric: metric || "metric", value: rest.join("=") || "" };
            }
            return c;
          })
        : baseCitations;

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: answerText,
          citations: parsedCitations,
          includeClinicalDisclosure:
            Boolean(data.requires_clinical_disclosure) ||
            needsDisclosureForTopic(promptText + " " + answerText),
        },
      ]);
    } catch {
      const offlineAnswer = buildOfflineGroundedSummary(snapshot, workflow, locale);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: offlineAnswer,
          citations: baseCitations,
          includeClinicalDisclosure: needsDisclosureForTopic(promptText),
          offlineFallback: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isLoading) return;
    setQuestion("");
    void runAnalysis(trimmed, "custom");
  };

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-4">
      {/* Header + Read-Only Policy Guardrail */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Bot className="h-5 w-5 text-amber-600" />
            {t.header}
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1">
            <Lock className="h-3 w-3" />
            {t.policyLock}
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
            STATUS_BADGE[snapshot.status]
          }`}
        >
          {snapshot.status.replace(/_/g, " ")} ·{" "}
          {Math.round(snapshot.fusedProbability * 100)}%
        </span>
      </div>

      {/* Corroboration & Voting Modalities Strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            {snapshot.corroborated ? t.corroborated : t.watchSuppressed}
          </span>
          <span className="text-[11px] text-slate-500">
            Edge Node: {snapshot.thermalMode}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 text-[11px]">
          {snapshot.activeModalities.includes("vision") && (
            <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-700">
              <Activity className="h-3 w-3 text-amber-600" /> Vision v3.0
            </span>
          )}
          {snapshot.activeModalities.includes("sound") && (
            <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-700">
              <Volume2 className="h-3 w-3 text-indigo-600" /> Sound v5.0
            </span>
          )}
          {snapshot.activeModalities.includes("thermal") && (
            <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-700">
              <Thermometer className="h-3 w-3 text-rose-600" /> ApiSense
            </span>
          )}
          {snapshot.activeModalities.includes("weight") && (
            <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-700">
              <Weight className="h-3 w-3 text-emerald-600" /> PLIP Scale
            </span>
          )}
        </div>
      </div>

      {/* One-Click Grounded Analytical Workflows */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void runAnalysis(t.workflowBriefing, "triage_briefing")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-600" />
          {t.workflowBriefing}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void runAnalysis(t.workflowRootCause, "root_cause_trend")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
        >
          {t.workflowRootCause}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void runAnalysis(t.workflowIpm, "ipm_playbook")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
        >
          {t.workflowIpm}
        </button>
      </div>

      {/* Grounded Conversation Feed */}
      <div className="min-h-[180px] max-h-[360px] overflow-y-auto space-y-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500">
            {snapshot.recommendedAction}
          </p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl p-3 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "ml-8 bg-amber-600 text-white"
                  : "mr-4 border border-slate-200 bg-white text-slate-800 space-y-2"
              }`}
            >
              {msg.offlineFallback && (
                <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {t.offlineNotice}
                </span>
              )}
              <p className="whitespace-pre-line">{msg.content}</p>

              {msg.citations && msg.citations.length > 0 && (
                <div className="pt-1 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    {t.citationsLabel}:
                  </span>
                  {msg.citations.map((c, idx) => (
                    <span
                      key={`${c.metric}-${idx}`}
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-700"
                    >
                      {c.metric}={c.value}
                    </span>
                  ))}
                </div>
              )}

              {msg.includeClinicalDisclosure && (
                <p className="rounded-lg bg-slate-100 p-2 text-[11px] text-slate-600">
                  {CLINICAL_DISCLOSURE[locale]}
                </p>
              )}
            </div>
          ))
        )}

        {isLoading && (
          <p className="text-xs italic text-slate-500">{t.thinking}</p>
        )}
      </div>

      {/* Natural-Language Telemetry Q&A Input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t.placeholder}
          className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={isLoading || !question.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
        >
          <Send className="h-3.5 w-3.5" />
          {t.send}
        </button>
      </form>
    </aside>
  );
};

export default HiveAnalysisCopilotPanel;
