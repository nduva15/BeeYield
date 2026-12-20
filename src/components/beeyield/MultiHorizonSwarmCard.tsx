import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Clock,
  Crown,
  GitBranch,
  Lock,
  Radio,
  ShieldAlert,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useViewMode } from "@/contexts/ViewModeContext";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import { buildDualTrackPlaybook } from "@/lib/beekeeper-playbook";

export type SwarmHorizonStage =
  | "none"
  | "watch"
  | "prepare"
  | "imminent"
  | "departed";

export interface MultiHorizonSwarmCardProps {
  stft14_28dProb?: number | null;
  melMfcc3_7dProb?: number | null;
  piping0_72hProb?: number | null;
  pSwarmReproductive?: number | null;
  pAbscondStress?: number | null;
  swarmStage?: SwarmHorizonStage | null;
  abscondStage?: SwarmHorizonStage | null;
  shadowMode?: boolean;
  locale?: "en" | "sw";
  hiveLabel?: string;
}

const I18N = {
  en: {
    headingField: "Swarming & Absconding Early-Warning Watch",
    headingPro: "Multi-Horizon Acoustic Swarm & Absconding Watch",
    hivePrefix: "Hive",
    shadowBadgeField: "Preview Check — Confirm inside the hive before acting",
    shadowBadgePro: "Shadow Mode: Field-Officer Review Only (PRD-16 6-Gate Lock)",
    awaitingBaseline: "Listening for baseline",
    horizonStftField: "2–4 Week Early Trend",
    horizonStftPro: "14–28d STFT Watch",
    horizonMelField: "3–7 Day Sound Confirm",
    horizonMelPro: "3–7d Mel/MFCC Confirm",
    horizonPipingField: "0–72 Hour Queen Calls",
    horizonPipingPro: "0–72h Queen Piping",
    reproductiveBadgeField: "Healthy Swarming Track",
    reproductiveBadgePro: "SWARM_REPRODUCTIVE",
    reproductiveTitle: "Reproductive Swarming (Strong & Crowded)",
    reproductiveAction:
      "Inspect queen cells, split colony, or add honey super today.",
    reproductiveTag: "Strong Colony Track",
    abscondBadgeField: "Stress Absconding Track",
    abscondBadgePro: "ABSCOND_STRESS",
    abscondTitle: "Stress Absconding Risk (Hive Under Stress)",
    abscondAction:
      "DO NOT split. Grease ant guards, add shade & clean water, narrow entrance, check dearth/pests.",
    abscondTag: "Stress Intervention Track",
    guardrailBanner:
      "Opposite actions matter: a swarming colony is strong and needs space or a split — an absconding colony is stressed and must NEVER be split.",
    playbookToggleLabel: "Action guide:",
    swarmGuideTab: "Swarming Guide (Split / Add Space)",
    abscondGuideTab: "Absconding Guide (DO NOT Split)",
    stageLabels: {
      none: "None",
      watch: "Watch",
      prepare: "Prepare",
      imminent: "Imminent",
      departed: "Departed",
    } as Record<SwarmHorizonStage, string>,
    urgencyWindows: {
      none: "Routine care",
      watch: "Watch this week",
      prepare: "Inspect within 48 hours",
      imminent: "Act within 24 hours",
      departed: "Act now — check nearby trees",
    } as Record<SwarmHorizonStage, string>,
  },
  sw: {
    headingField: "Ufuatiliaji wa Mapema wa Kugawanyika na Kuhama",
    headingPro: "Ufuatiliaji wa Sauti wa Hatari ya Kugawanyika na Kuhama",
    hivePrefix: "Mzinga",
    shadowBadgeField: "Ukaguzi wa Awali — Thibitisha ndani ya mzinga kabla ya hatua",
    shadowBadgePro: "Shadow Mode: Field-Officer Review Only (PRD-16 6-Gate Lock)",
    awaitingBaseline: "Inasubiri msingi wa sauti",
    horizonStftField: "Mwelekeo wa Wiki 2–4",
    horizonStftPro: "14–28d STFT Watch",
    horizonMelField: "Uthibitisho wa Siku 3–7",
    horizonMelPro: "3–7d Mel/MFCC Confirm",
    horizonPipingField: "Sauti za Malkia (Saa 0–72)",
    horizonPipingPro: "0–72h Queen Piping",
    reproductiveBadgeField: "Mkondo wa Kugawanyika kwa Nguvu",
    reproductiveBadgePro: "SWARM_REPRODUCTIVE",
    reproductiveTitle: "Kugawanyika kwa Kundi (Lenye Nguvu)",
    reproductiveAction:
      "Kagua seli za malkia, gawa mzinga au ongeza super leo.",
    reproductiveTag: "Mkondo wa Kundi Lenye Nguvu",
    abscondBadgeField: "Mkondo wa Kuhama kwa Msongo",
    abscondBadgePro: "ABSCOND_STRESS",
    abscondTitle: "Hatari ya Kuhama kwa Msongo",
    abscondAction:
      "USIGAWE mzinga. Paka grisi kuzuia siafu, weka kivuli na maji safi, punguza mlango, kagua ukame/wadudu.",
    abscondTag: "Mkondo wa Msongo",
    guardrailBanner:
      "Hatua ni kinyume kabisa: kundi linalogawanyika lina nguvu na linahitaji nafasi au kugawanywa — kundi lenye msongo wa kuhama USILIGAWE kamwe.",
    playbookToggleLabel: "Mwongozo wa hatua:",
    swarmGuideTab: "Mwongozo wa Kugawanyika (Gawa / Ongeza Nafasi)",
    abscondGuideTab: "Mwongozo wa Kuhama (USIGAWE)",
    stageLabels: {
      none: "Hakuna",
      watch: "Fuatilia",
      prepare: "Jiandae",
      imminent: "Karibu",
      departed: "Limeondoka",
    } as Record<SwarmHorizonStage, string>,
    urgencyWindows: {
      none: "Matunzo ya kawaida",
      watch: "Fuatilia wiki hii",
      prepare: "Kagua ndani ya saa 48",
      imminent: "Chukua hatua ndani ya saa 24",
      departed: "Chukua hatua sasa — kagua miti jirani",
    } as Record<SwarmHorizonStage, string>,
  },
} as const;

const STAGE_SEVERITY: Record<SwarmHorizonStage, number> = {
  none: 0,
  watch: 1,
  prepare: 2,
  imminent: 3,
  departed: 4,
};

function sanitizeProb(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

function inferStageFromProb(
  stage: SwarmHorizonStage | null | undefined,
  prob: number | null,
): SwarmHorizonStage {
  if (stage) return stage;
  if (prob === null) return "none";
  if (prob >= 0.72) return "imminent";
  if (prob >= 0.45) return "prepare";
  if (prob >= 0.25) return "watch";
  return "none";
}

function probBarColor(prob: number): string {
  if (prob >= 0.7) return "bg-red-500";
  if (prob >= 0.4) return "bg-amber-500";
  return "bg-emerald-500";
}

function probTextColor(prob: number): string {
  if (prob >= 0.7) return "text-red-500 dark:text-red-400";
  if (prob >= 0.4) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

function stageBadgeClass(stage: SwarmHorizonStage): string {
  if (stage === "imminent" || stage === "departed") {
    return "border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-300";
  }
  if (stage === "prepare") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300";
  }
  if (stage === "watch") {
    return "border-honey/40 bg-honey/15 text-amber-700 dark:text-honey";
  }
  return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
}

export const MultiHorizonSwarmCard: React.FC<MultiHorizonSwarmCardProps> = ({
  stft14_28dProb = null,
  melMfcc3_7dProb = null,
  piping0_72hProb = null,
  pSwarmReproductive = null,
  pAbscondStress = null,
  swarmStage = null,
  abscondStage = null,
  shadowMode = true,
  locale,
  hiveLabel,
}) => {
  const { language } = useLanguage();
  const { isProView } = useViewMode();

  const effectiveLocale: "en" | "sw" =
    locale ?? ((language || "").toLowerCase().startsWith("sw") ? "sw" : "en");
  const t = I18N[effectiveLocale];
  const isShadowActive = shadowMode !== false;

  const stftProb = sanitizeProb(stft14_28dProb);
  const melProb = sanitizeProb(melMfcc3_7dProb);
  const pipingProb = sanitizeProb(piping0_72hProb);
  const reproProb = sanitizeProb(pSwarmReproductive);
  const abscondProb = sanitizeProb(pAbscondStress);

  const effectiveSwarmStage = inferStageFromProb(swarmStage, reproProb ?? pipingProb);
  const effectiveAbscondStage = inferStageFromProb(abscondStage, abscondProb);

  const recommendedTrack: "swarm" | "absconding" = useMemo(() => {
    const absScore = STAGE_SEVERITY[effectiveAbscondStage] + (abscondProb ?? 0);
    const swmScore = STAGE_SEVERITY[effectiveSwarmStage] + (reproProb ?? pipingProb ?? 0);
    if (absScore > swmScore && (effectiveAbscondStage !== "none" || (abscondProb ?? 0) > 0)) {
      return "absconding";
    }
    return "swarm";
  }, [abscondProb, effectiveAbscondStage, effectiveSwarmStage, pipingProb, reproProb]);

  const [selectedTrack, setSelectedTrack] = useState<"swarm" | "absconding">(recommendedTrack);

  useEffect(() => {
    setSelectedTrack(recommendedTrack);
  }, [recommendedTrack]);

  const activePlaybook = useMemo(() => {
    if (selectedTrack === "absconding") {
      const stageForPlaybook =
        effectiveAbscondStage !== "none" ? effectiveAbscondStage : "watch";
      return buildDualTrackPlaybook(
        "absconding",
        stageForPlaybook,
        abscondProb ?? (effectiveAbscondStage !== "none" ? 0.55 : 0.35),
        [],
        false,
      );
    }
    const stageForPlaybook =
      effectiveSwarmStage !== "none" ? effectiveSwarmStage : "watch";
    return buildDualTrackPlaybook(
      "swarm",
      stageForPlaybook,
      reproProb ?? pipingProb ?? (effectiveSwarmStage !== "none" ? 0.55 : 0.35),
      [],
      false,
    );
  }, [
    abscondProb,
    effectiveAbscondStage,
    effectiveSwarmStage,
    pipingProb,
    reproProb,
    selectedTrack,
  ]);

  const horizons = [
    {
      key: "stft",
      label: isProView ? t.horizonStftPro : t.horizonStftField,
      techBadge: "STFT 14–28d",
      icon: Activity,
      prob: stftProb,
    },
    {
      key: "mel",
      label: isProView ? t.horizonMelPro : t.horizonMelField,
      techBadge: "Mel/MFCC 3–7d",
      icon: Radio,
      prob: melProb,
    },
    {
      key: "piping",
      label: isProView ? t.horizonPipingPro : t.horizonPipingField,
      techBadge: "Piping 0–72h",
      icon: Crown,
      prob: pipingProb,
    },
  ];

  const heading = isProView ? t.headingPro : t.headingField;
  const shadowText = isProView ? t.shadowBadgePro : t.shadowBadgeField;

  return (
    <section
      aria-label={heading}
      className="rounded-xl border border-border bg-card p-4 space-y-4"
    >
      {/* Header + Advisory Pill */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
            <Radio className="h-4 w-4 text-honey shrink-0" />
            <span>{heading}</span>
            {hiveLabel && (
              <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-mono font-normal text-muted-foreground">
                {t.hivePrefix}: {hiveLabel}
              </span>
            )}
          </h3>
        </div>

        {isShadowActive && (
          <span
            data-testid="shadow-mode-pill"
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300"
          >
            <Lock className="h-3 w-3 shrink-0" />
            {shadowText}
          </span>
        )}
      </div>

      {/* 3-Horizon Acoustic Watch Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {horizons.map(({ key, label, techBadge, icon: Icon, prob }) => (
          <div
            key={key}
            className="rounded-lg border border-border bg-background p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 truncate">
                <Icon className="h-3.5 w-3.5 text-honey shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              {isProView && (
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground shrink-0">
                  {techBadge}
                </span>
              )}
            </div>

            {prob === null ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t.awaitingBaseline}
                </p>
                <div className="h-1.5 w-full rounded-full bg-border/70" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <p
                  className={`font-mono text-lg font-bold leading-none ${probTextColor(prob)}`}
                >
                  {Math.round(prob * 100)}%
                </p>
                <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
                  <div
                    className={`h-full transition-all ${probBarColor(prob)}`}
                    style={{ width: `${Math.round(prob * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Opposite-Action Safety Guardrail Banner */}
      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed font-medium">{t.guardrailBanner}</p>
      </div>

      {/* Decoupled Dual-Track Advisory Cards (Strict Opposite Actions) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Reproductive Swarming Track */}
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <GitBranch className="h-4 w-4 text-emerald-500 shrink-0" />
              <span
                className={
                  isProView
                    ? "text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300"
                    : "text-xs font-bold text-emerald-700 dark:text-emerald-300"
                }
              >
                {isProView ? t.reproductiveBadgePro : t.reproductiveBadgeField}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stageBadgeClass(effectiveSwarmStage)}`}
              >
                <Clock className="h-3 w-3 shrink-0" />
                {isProView
                  ? t.stageLabels[effectiveSwarmStage]
                  : t.urgencyWindows[effectiveSwarmStage]}
              </span>
              <span className="font-mono text-xs font-bold text-foreground">
                {reproProb === null
                  ? t.awaitingBaseline
                  : `${Math.round(reproProb * 100)}%`}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {t.reproductiveTitle}
              <span className="ml-1.5 font-normal text-muted-foreground">
                · {t.reproductiveTag}
              </span>
            </p>
            <p className="text-xs leading-relaxed text-emerald-900 dark:text-emerald-100 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-2 font-medium">
              {t.reproductiveAction}
            </p>
          </div>
        </div>

        {/* Stress Absconding Track */}
        <div className="rounded-xl border border-red-500/35 bg-red-500/5 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-red-500 shrink-0" />
              <span
                className={
                  isProView
                    ? "text-xs font-mono font-bold text-red-700 dark:text-red-300"
                    : "text-xs font-bold text-red-700 dark:text-red-300"
                }
              >
                {isProView ? t.abscondBadgePro : t.abscondBadgeField}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stageBadgeClass(effectiveAbscondStage)}`}
              >
                <Clock className="h-3 w-3 shrink-0" />
                {isProView
                  ? t.stageLabels[effectiveAbscondStage]
                  : t.urgencyWindows[effectiveAbscondStage]}
              </span>
              <span className="font-mono text-xs font-bold text-foreground">
                {abscondProb === null
                  ? t.awaitingBaseline
                  : `${Math.round(abscondProb * 100)}%`}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 text-red-500 shrink-0" />
              <span>{t.abscondTitle}</span>
              <span className="font-normal text-muted-foreground">
                · {t.abscondTag}
              </span>
            </p>
            <p className="text-xs leading-relaxed text-red-900 dark:text-red-100 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-2 font-medium">
              {t.abscondAction}
            </p>
          </div>
        </div>
      </div>

      {/* Embedded Action Playbook with Opposite-Action Guardrail */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {t.playbookToggleLabel}
          </span>
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-background p-0.5 gap-1">
            <button
              type="button"
              onClick={() => setSelectedTrack("swarm")}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                selectedTrack === "swarm"
                  ? "bg-emerald-600 text-white"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.swarmGuideTab}
            </button>
            <button
              type="button"
              onClick={() => setSelectedTrack("absconding")}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                selectedTrack === "absconding"
                  ? "bg-red-600 text-white"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.abscondGuideTab}
            </button>
          </div>
        </div>

        <ActionPlaybookCard playbook={activePlaybook} compact />
      </div>
    </section>
  );
};

export default MultiHorizonSwarmCard;
