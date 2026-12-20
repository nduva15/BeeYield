import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  Info,
  Radio,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';
import { useViewMode } from '@/contexts/ViewModeContext';
import {
  ActionPlaybook,
  UrgencyTier,
  getPlaybookSteps,
  getPlaybookText,
} from '@/lib/beekeeper-playbook';

export interface ActionPlaybookCardProps {
  playbook: ActionPlaybook;
  compact?: boolean;
  onAction?: (actionType: string) => void;
  className?: string;
}

const URGENCY_STYLES: Record<
  UrgencyTier,
  {
    card: string;
    pill: string;
    iconColor: string;
    stepBadge: string;
    cta: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  act_now_24h: {
    card: 'border-red-500/40 bg-red-50/30 dark:bg-red-950/15',
    pill: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35',
    iconColor: 'text-red-600 dark:text-red-400',
    stepBadge: 'bg-red-600 text-white',
    cta: 'bg-red-600 hover:bg-red-700 text-white',
    Icon: ShieldAlert,
  },
  inspect_48h: {
    card: 'border-amber-500/40 bg-amber-50/30 dark:bg-amber-950/15',
    pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    iconColor: 'text-amber-600 dark:text-amber-400',
    stepBadge: 'bg-amber-600 text-white',
    cta: 'bg-amber-600 hover:bg-amber-700 text-white',
    Icon: AlertTriangle,
  },
  watch_week: {
    card: 'border-sky-500/35 bg-sky-50/25 dark:bg-sky-950/15',
    pill: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30',
    iconColor: 'text-sky-600 dark:text-sky-400',
    stepBadge: 'bg-sky-600 text-white',
    cta: 'bg-sky-600 hover:bg-sky-700 text-white',
    Icon: Eye,
  },
  routine_clear: {
    card: 'border-emerald-500/35 bg-emerald-50/25 dark:bg-emerald-950/15',
    pill: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    stepBadge: 'bg-emerald-600 text-white',
    cta: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    Icon: CheckCircle2,
  },
};

export const ActionPlaybookCard: React.FC<ActionPlaybookCardProps> = ({
  playbook,
  compact = false,
  onAction,
  className,
}) => {
  const { language } = useLanguage();
  const { isProView } = useViewMode();

  const isSw = (language || '').toLowerCase().startsWith('sw');

  const urgencyLabel = getPlaybookText(playbook.urgencyLabel, language);
  const headline = getPlaybookText(playbook.headline, language);
  const signaling = getPlaybookText(playbook.whatBeesAreSignaling, language);
  const whyItMatters = getPlaybookText(playbook.whyItMatters, language);
  const steps = getPlaybookSteps(playbook.steps, language);
  const checklist = getPlaybookSteps(playbook.inspectionChecklist, language);
  const doNotDo = getPlaybookSteps(playbook.doNotDo, language);
  const confidencePlain = getPlaybookText(playbook.confidencePlain, language);
  const ctaLabel = playbook.primaryCta ? getPlaybookText(playbook.primaryCta.label, language) : null;

  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [techOpen, setTechOpen] = useState<boolean>(isProView);
  const [compactChecklistOpen, setCompactChecklistOpen] = useState<boolean>(!compact);

  // Reset checklist progress when switching to a different playbook card
  useEffect(() => {
    setCheckedItems({});
  }, [playbook.id]);

  // Sync technical drawer default when user switches between Field View and Pro View
  useEffect(() => {
    setTechOpen(isProView);
  }, [isProView]);

  const toggleChecklistItem = (index: number) => {
    setCheckedItems((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const checkedCount = checklist.reduce((acc, _, idx) => acc + (checkedItems[idx] ? 1 : 0), 0);
  const totalChecklist = checklist.length;
  const checklistProgressPct = totalChecklist > 0 ? Math.round((checkedCount / totalChecklist) * 100) : 0;

  const styles = URGENCY_STYLES[playbook.urgency] ?? URGENCY_STYLES.watch_week;
  const UrgencyIcon = styles.Icon;
  const hasTechnicalDetails = Boolean(playbook.technicalDetails && playbook.technicalDetails.length > 0);

  return (
    <article
      className={cn(
        'rounded-2xl border shadow-xs transition-all flex flex-col',
        compact ? 'p-3.5 gap-3' : 'p-4 sm:p-5 gap-4',
        styles.card,
        className,
      )}
      data-playbook-id={playbook.id}
      data-playbook-urgency={playbook.urgency}
    >
      {/* Header: Urgency pill + optional sensor badge + plain headline */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border',
              styles.pill,
            )}
          >
            <UrgencyIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{urgencyLabel}</span>
          </span>

          {playbook.sensorsConnected === false && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-background/80 text-muted-foreground border border-border">
              <Radio className="w-3 h-3 shrink-0 opacity-70" />
              <span>
                {isSw ? 'Ukaguzi wa mkono / picha / sauti' : 'Manual / photo / audio check'}
              </span>
            </span>
          )}
        </div>

        <h3
          className={cn(
            'font-display font-bold text-foreground tracking-tight leading-snug',
            compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg',
          )}
        >
          {headline}
        </h3>
      </div>

      {/* What the bees are signaling + Why it matters */}
      <div
        className={cn(
          'grid gap-2.5 rounded-xl bg-background/75 border border-border/70',
          compact ? 'p-3' : 'p-3.5 sm:grid-cols-2 sm:gap-4',
        )}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Sparkles className={cn('w-3.5 h-3.5 shrink-0', styles.iconColor)} />
            <span>{isSw ? 'Nyuki wanaashiria nini' : 'What the bees are signaling'}</span>
          </div>
          <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">{signaling}</p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Info className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            <span>{isSw ? 'Kwa nini ni muhimu' : 'Why it matters'}</span>
          </div>
          <p className="text-xs sm:text-sm text-foreground/85 leading-relaxed">{whyItMatters}</p>
        </div>
      </div>

      {/* Numbered Steps: What to do right now */}
      {steps.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-foreground/80">
            {isSw ? 'Hatua za kuchukua sasa' : 'What to do right now'}
          </h4>
          <ol className="space-y-2">
            {steps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-foreground leading-relaxed">
                <span
                  className={cn(
                    'mt-0.5 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0',
                    styles.stepBadge,
                  )}
                >
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Interactive Checkable Hive Inspection Checklist */}
      {totalChecklist > 0 && (
        <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCompactChecklistOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-foreground/85 hover:text-foreground transition-colors text-left"
              aria-expanded={compactChecklistOpen}
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{isSw ? 'Orodha ya ukaguzi wa mzinga' : 'Hive inspection checklist'}</span>
              {compact &&
                (compactChecklistOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                ))}
            </button>

            <span
              className={cn(
                'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                checkedCount === totalChecklist
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-muted/70 text-muted-foreground border-border',
              )}
            >
              {checkedCount}/{totalChecklist} {isSw ? 'zimekaguliwa' : 'checked'}
            </span>
          </div>

          {/* Subtle progress bar */}
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                checkedCount === totalChecklist ? 'bg-emerald-500' : 'bg-amber-500',
              )}
              style={{ width: `${checklistProgressPct}%` }}
            />
          </div>

          {compactChecklistOpen && (
            <ul className="space-y-1.5 pt-0.5">
              {checklist.map((item, idx) => {
                const isChecked = Boolean(checkedItems[idx]);
                const inputId = `${playbook.id}-chk-${idx}`;
                return (
                  <li key={idx}>
                    <label
                      htmlFor={inputId}
                      className={cn(
                        'flex items-start gap-2.5 p-1.5 rounded-lg cursor-pointer select-none transition-colors hover:bg-muted/50 text-xs sm:text-sm',
                        isChecked ? 'text-muted-foreground line-through' : 'text-foreground/90',
                      )}
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleChecklistItem(idx)}
                        className="mt-0.5 h-4 w-4 rounded border-border accent-emerald-600 cursor-pointer shrink-0"
                      />
                      <span className="leading-snug">{item}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Red Safety Guardrail Box: What NOT to do */}
      {doNotDo.length > 0 && (
        <div className="rounded-xl border border-red-500/40 bg-red-50/80 dark:bg-red-950/35 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>{isSw ? 'Usifanye haya (Usalama)' : 'What NOT to do'}</span>
          </div>
          <ul className="space-y-1">
            {doNotDo.map((warning, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs sm:text-sm text-red-900 dark:text-red-200 leading-relaxed"
              >
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400 shrink-0" />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Footer: Confidence badge + Technical details drawer + optional Primary CTA */}
      <div className="flex flex-col gap-2.5 pt-1 border-t border-border/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background/80 border border-border text-[11px] sm:text-xs font-medium text-muted-foreground">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{confidencePlain}</span>
          </span>

          <div className="flex items-center gap-2 ml-auto">
            {hasTechnicalDetails && (
              <button
                type="button"
                onClick={() => setTechOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background/75 hover:bg-muted/70 text-[11px] font-medium text-muted-foreground transition-colors"
                aria-expanded={techOpen}
              >
                <Wrench className="w-3 h-3 shrink-0" />
                <span>{isSw ? 'Maelezo ya kiufundi' : 'Technical details'}</span>
                {techOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {playbook.primaryCta && ctaLabel && onAction && (
              <button
                type="button"
                onClick={() => onAction(playbook.primaryCta!.actionType)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer',
                  styles.cta,
                )}
              >
                <span>{ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Technical Details Drawer (collapsed in Field View, open in Pro View) */}
        {hasTechnicalDetails && techOpen && (
          <div className="rounded-xl border border-border/80 bg-background/85 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {playbook.technicalDetails!.map((detail, idx) => (
                <div
                  key={`${detail.label}-${idx}`}
                  className="flex flex-col rounded-lg bg-muted/40 px-2.5 py-1.5 border border-border/50"
                >
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                    {detail.label}
                  </span>
                  <span className="text-xs font-mono font-semibold text-foreground break-words">
                    {detail.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};
