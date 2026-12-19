import React from "react";
import {
  Activity,
  AlertTriangle,
  Crown,
  GitBranch,
  Lock,
  Radio,
  ShieldAlert,
} from "lucide-react";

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
    heading: "Multi-Horizon Acoustic Swarm & Absconding Watch",
    hivePrefix: "Hive",
    shadowBadge: "Shadow Mode: Field-Officer Review Only (PRD-16 6-Gate Lock)",
    awaitingBaseline: "Awaiting baseline",
    horizonStft: "14–28d STFT Watch",
    horizonMel: "3–7d Mel/MFCC Confirm",
    horizonPiping: "0–72h Queen Piping",
    reproductiveTitle: "Reproductive Swarming",
    reproductiveAction:
      "Inspect queen cells, split colony, or add honey super today.",
    reproductiveTag: "Strong Colony Track",
    abscondTitle: "Stress Absconding Risk",
    abscondAction:
      "DO NOT split. Grease ant guards, add shade & clean water, narrow entrance, check dearth/pests.",
    abscondTag: "Stress Intervention Track",
    stageLabels: {
      none: "None",
      watch: "Watch",
      prepare: "Prepare",
      imminent: "Imminent",
      departed: "Departed",
    } as Record<SwarmHorizonStage, string>,
  },
  sw: {
    heading: "Ufuatiliaji wa Sauti wa Hatari ya Kugawanyika na Kuhama",
    hivePrefix: "Mzinga",
    shadowBadge: "Shadow Mode: Field-Officer Review Only (PRD-16 6-Gate Lock)",
    awaitingBaseline: "Inasubiri msingi",
    horizonStft: "14–28d STFT Watch",
    horizonMel: "3–7d Mel/MFCC Confirm",
    horizonPiping: "0–72h Queen Piping",
    reproductiveTitle: "Kugawanyika kwa Kundi",
    reproductiveAction:
      "Kagua seli za malkia, gawa mzinga au ongeza super leo.",
    reproductiveTag: "Mkondo wa Kundi Lenye Nguvu",
    abscondTitle: "Hatari ya Kuhama kwa Msongo",
    abscondAction:
      "USIGAWE mzinga. Paka grisi kuzuia siafu, weka kivuli na maji safi, punguza mlango, kagua ukame/wadudu.",
    abscondTag: "Mkondo wa Msongo",
    stageLabels: {
      none: "Hakuna",
      watch: "Fuatilia",
      prepare: "Jiandae",
      imminent: "Karibu",
      departed: "Limeondoka",
    } as Record<SwarmHorizonStage, string>,
  },
} as const;

function sanitizeProb(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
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
  locale = "en",
  hiveLabel,
}) => {
  const t = I18N[locale];
  const isShadowActive = shadowMode !== false;

  const horizons = [
    {
      key: "stft",
      label: t.horizonStft,
      icon: Activity,
      prob: sanitizeProb(stft14_28dProb),
    },
    {
      key: "mel",
      label: t.horizonMel,
      icon: Radio,
      prob: sanitizeProb(melMfcc3_7dProb),
    },
    {
      key: "piping",
      label: t.horizonPiping,
      icon: Crown,
      prob: sanitizeProb(piping0_72hProb),
    },
  ];

  const reproProb = sanitizeProb(pSwarmReproductive);
  const abscondProb = sanitizeProb(pAbscondStress);

  return (
    <section
      aria-label={t.heading}
      className="rounded-xl border border-border bg-card p-4 space-y-4"
    >
      {/* Header + Shadow Mode Pill */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
            <Radio className="h-4 w-4 text-honey shrink-0" />
            <span>{t.heading}</span>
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
            {t.shadowBadge}
          </span>
        )}
      </div>

      {/* 3-Horizon Acoustic Watch Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {horizons.map(({ key, label, icon: Icon, prob }) => (
          <div
            key={key}
            className="rounded-lg border border-border bg-background p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 truncate">
                <Icon className="h-3.5 w-3.5 text-honey shrink-0" />
                <span className="truncate">{label}</span>
              </span>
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

      {/* Decoupled Dual-Track Advisory Cards (Strict Opposite Actions) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* SWARM_REPRODUCTIVE */}
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <GitBranch className="h-4 w-4 text-emerald-500 shrink-0" />
              <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
                SWARM_REPRODUCTIVE
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {swarmStage && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold uppercase ${stageBadgeClass(swarmStage)}`}
                >
                  {t.stageLabels[swarmStage]}
                </span>
              )}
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

        {/* ABSCOND_STRESS */}
        <div className="rounded-xl border border-red-500/35 bg-red-500/5 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-red-500 shrink-0" />
              <span className="text-xs font-mono font-bold text-red-700 dark:text-red-300">
                ABSCOND_STRESS
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {abscondStage && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold uppercase ${stageBadgeClass(abscondStage)}`}
                >
                  {t.stageLabels[abscondStage]}
                </span>
              )}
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
    </section>
  );
};

export default MultiHorizonSwarmCard;
