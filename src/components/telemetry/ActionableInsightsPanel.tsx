import React, { useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Sparkles,
    ArrowRight,
    TrendingUp,
    ShieldAlert,
    Clock,
    ClipboardCheck,
    ChevronDown,
    ChevronUp,
    Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ActionableInsight, evaluateAgronomicInsights, AgronomicTelemetryInputs } from '@/lib/agronomicInsights';
import { useViewMode } from '@/contexts/ViewModeContext';
import { useLanguage } from '@/contexts/LanguageContext';

interface ActionableInsightsPanelProps {
    inputs: AgronomicTelemetryInputs;
    onActionClick?: (actionType: string, insight: ActionableInsight) => void;
    className?: string;
}

interface UrgencyWindowMeta {
    en: string;
    sw: string;
    pillClass: string;
}

function getUrgencyWindowMeta(insight: ActionableInsight): UrgencyWindowMeta {
    if (insight.severity === 'critical') {
        return {
            en: 'Act Today (<24h)',
            sw: 'Chukua Hatua Leo (<24h)',
            pillClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35',
        };
    }
    if (insight.severity === 'warning') {
        return {
            en: 'Inspect in 24-48h',
            sw: 'Kagua ndani ya Saa 24-48',
            pillClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
        };
    }
    if (insight.severity === 'opportunity') {
        return {
            en: 'Act in 48h Window',
            sw: 'Chukua Hatua ndani ya Saa 48',
            pillClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35',
        };
    }
    return {
        en: 'Watch This Week',
        sw: 'Fuatilia Wiki Hii',
        pillClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/35',
    };
}

const INSIGHT_CHECKLISTS: Record<string, { en: string[]; sw: string[] }> = {
    'varroa-infestation': {
        en: [
            'Check adult worker bees for small reddish-brown mites or shriveled wings',
            'Confirm whether honey supers are on before choosing a honey-safe organic treatment',
            'Run a 300-bee sugar roll or alcohol wash to record baseline mite rate',
            'Schedule a follow-up mite count 14 days after treatment',
        ],
        sw: [
            'Kagua nyuki kuona wadudu wadogo wekundu (Varroa) au mabawa yaliyokunjamana',
            'Hakikisha kama visanduku vya asali vipo kabla ya kutumia dawa salama',
            'Pima kiwango cha Varroa kwa sampuli ya nyuki 300 ili urekodi hali ya awali',
            'Panga ukaguzi wa pili wa Varroa siku 14 baada ya matibabu',
        ],
    },
    'weight-loss-alert': {
        en: [
            'Watch the hive entrance for fighting bees or erratic darting (robbing signs)',
            'Lift outer frames to check remaining honey & pollen stores',
            'Narrow the entrance to 1-2 bee spaces if robbing is suspected',
            'Check hive stand legs for safari ants or predator disturbance',
        ],
        sw: [
            'Angalia mlango wa mzinga kuona kama nyuki wanapigana (wizi wa asali)',
            'Inua fremu za pembeni kukagua akiba ya asali na chavua iliyobaki',
            'Punguza mlango ubaki nafasi ya nyuki 1-2 kama kuna wizi wa asali',
            'Kagua miguu ya stendi kuona siafu au usumbufu wa wanyama',
        ],
    },
    'battery-low-alert': {
        en: [
            'Wipe dust or bird droppings off the solar panel surface',
            'Check panel angle for direct unobstructed sunlight',
            'Inspect power cable connectors and swap battery cell if below 15%',
        ],
        sw: [
            'Futa vumbi kwenye paneli ya jua ya kifaa',
            'Hakikisha paneli inapata jua la moja kwa moja bila kivuli',
            'Kagua waya za umeme na badilisha betri ikiwa chini ya 15%',
        ],
    },
    'swarm-imminent': {
        en: [
            'Inspect bottom edges of brood frames for peanut-shaped swarm queen cells',
            'Verify whether the old queen or fresh single eggs are still present',
            'Check if the brood nest is crowded or honey-bound',
            'Prepare a spare nuc box or extra honey super before splitting',
        ],
        sw: [
            'Kagua kingo za chini za fremu kuona seli za malkia za kugawanyika',
            'Thibitisha kama malkia wa zamani au mayai mapya bado yapo',
            'Angalia kama kiota cha mabuu kimebanwa na asali au nyuki wengi',
            'Andaa kisanduku cha ziada kabla ya kugawanya au kuongeza nafasi',
        ],
    },
    'brood-chilling': {
        en: [
            'Check hive lid and joints for rainwater leaks or cold wind drafts',
            'Remove excess empty supers so bees only heat the frames they cover',
            'Inspect center brood frames for fresh single eggs and a live queen',
            'Verify bees have enough honey stores right next to the brood nest',
        ],
        sw: [
            'Kagua kifuniko na kuta za mzinga kuona uvujaji wa maji au upepo baridi',
            'Ondoa visanduku vitupu vya ziada ili nyuki wapate joto kirahisi',
            'Kagua fremu za katikati kuona mayai mapya na uwepo wa malkia',
            'Hakikisha kuna akiba ya asali karibu na kiota cha mabuu',
        ],
    },
    'pollination-deficit': {
        en: [
            'Count bees visiting open flowers for 2 minutes across 3 orchard rows',
            'Check wind speed, shade, and nearby water access for hive stands',
            'Confirm no recent daytime pesticide sprays occurred near the crop',
        ],
        sw: [
            'Hesabu nyuki wanaotua kwenye maua kwa dakika 2 katika mistari 3',
            'Kagua upepo, kivuli na maji ya kunywa karibu na mizinga',
            'Hakikisha hakuna dawa za wadudu zilizonyunyiziwa mchana karibu na shamba',
        ],
    },
    'honey-flow-super': {
        en: [
            'Check top brood frames — add a super once 70-80% of comb is filled',
            'Confirm drawn comb or foundation frames are clean and wax-moth free',
            'Verify bees have clear entrance access for heavy foraging traffic',
        ],
        sw: [
            'Kagua fremu za juu — ongeza kisanduku cha asali zikijaa 70-80%',
            'Hakikisha fremu mpya ni safi bila nondo wa nta',
            'Thibitisha mlango uko wazi vizuri kwa nyuki wanaoleta nekta nyingi',
        ],
    },
    'moisture-ventilation': {
        en: [
            'Inspect inner cover and top corners for water droplets or mold',
            'Tilt hive stand slightly forward so rainwater drains out the entrance',
            'Clear tall damp grass around the stand and open upper air vent',
        ],
        sw: [
            'Kagua ndani ya kifuniko na pembe za juu kuona matone ya maji au ukungu',
            'Inamisha mzinga kidogo mbele ili maji ya mvua yatoke mlangoni',
            'Fyeka nyasi ndefu zenye unyevu na fungua tundu la hewa la juu',
        ],
    },
    'night-disturbance': {
        en: [
            'Inspect hive stand legs, straps, and ground tracks for honey badgers or ants',
            'Confirm hive lid is latched securely and cannot be nudged open',
            'Verify entrance reducer is intact against nighttime robber pests',
        ],
        sw: [
            'Kagua stendi, mikanda na nyayo chini kuona nyegere au siafu',
            'Hakikisha kifuniko kimefungwa imara na hakiwezi kufunguliwa kirahisi',
            'Thibitisha kipunguza mlango kipo salama dhidi ya wadudu wa usiku',
        ],
    },
    'no-device-connected': {
        en: [
            'Watch hive entrance for 2 minutes for steady pollen-carrying bees',
            'Check ant guards, shade, and nearby clean water source',
            'Record a quick frame photo or 10-second sound check in BeeYield',
        ],
        sw: [
            'Angalia mlangoni kwa dakika 2 kuona nyuki wanaoleta chavua',
            'Kagua vizuizi vya siafu, kivuli na maji safi ya kunywa',
            'Piga picha ya fremu au rekodi sauti ya sekunde 10 kwenye BeeYield',
        ],
    },
    'all-optimal': {
        en: [
            'Confirm steady foraging traffic and pollen coming into the entrance',
            'Check that hive shade, water, and ant barriers remain in good shape',
        ],
        sw: [
            'Thibitisha nyuki wanaruka vizuri na kuleta chavua mlangoni',
            'Kagua kuwa kivuli, maji na vizuizi vya siafu bado viko imara',
        ],
    },
};

const DEFAULT_CHECKLIST = {
    en: [
        'Observe entrance traffic for 2 minutes before opening the hive',
        'Check brood pattern, food stores, and hive stand pest barriers',
    ],
    sw: [
        'Angalia nyuki mlangoni kwa dakika 2 kabla ya kufungua mzinga',
        'Kagua mabuu, akiba ya chakula na vizuizi vya wadudu kwenye stendi',
    ],
};

export const ActionableInsightsPanel: React.FC<ActionableInsightsPanelProps> = ({
    inputs,
    onActionClick,
    className
}) => {
    const { isFieldView, isProView } = useViewMode();
    const { language } = useLanguage();
    const isSw = (language || '').toLowerCase().startsWith('sw');

    const insights = evaluateAgronomicInsights(inputs);
    const [expandedChecklists, setExpandedChecklists] = useState<Record<string, boolean>>({});
    const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
    const [expandedTech, setExpandedTech] = useState<Record<string, boolean>>({});

    const toggleChecklistOpen = (insightId: string) => {
        setExpandedChecklists((prev) => ({ ...prev, [insightId]: !prev[insightId] }));
    };

    const toggleStep = (key: string) => {
        setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    const toggleTech = (insightId: string) => {
        setExpandedTech((prev) => ({ ...prev, [insightId]: !prev[insightId] }));
    };

    const getSeverityStyles = (severity: ActionableInsight['severity']) => {
        switch (severity) {
            case 'critical':
                return {
                    badge: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30',
                    border: 'border-red-500/40 bg-red-50/20 dark:bg-red-950/10',
                    icon: ShieldAlert,
                    iconColor: 'text-red-500',
                    btn: 'bg-red-600 hover:bg-red-700 text-white'
                };
            case 'warning':
                return {
                    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
                    border: 'border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/10',
                    icon: AlertTriangle,
                    iconColor: 'text-amber-500',
                    btn: 'bg-amber-600 hover:bg-amber-700 text-white'
                };
            case 'opportunity':
                return {
                    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
                    border: 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/10',
                    icon: TrendingUp,
                    iconColor: 'text-emerald-500',
                    btn: 'bg-emerald-600 hover:bg-emerald-700 text-white'
                };
            default:
                return {
                    badge: 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30',
                    border: 'border-border bg-card',
                    icon: CheckCircle2,
                    iconColor: 'text-emerald-500',
                    btn: 'bg-stone-800 hover:bg-stone-900 text-white dark:bg-stone-700'
                };
        }
    };

    return (
        <div className={cn("space-y-4", className)}>
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                        <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                        <h3 className="font-display font-bold text-sm sm:text-base text-foreground tracking-tight">
                            {isFieldView
                                ? isSw
                                    ? 'Vipaumbele vya Hatua za Mizinga'
                                    : 'Hive Action Priorities'
                                : 'Agronomic Diagnostic Engine'}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            {isFieldView
                                ? isSw
                                    ? 'Hatua wazi za kuchukua kulingana na hali ya mizinga na sensa zako'
                                    : 'Clear urgency windows, steps, and inspection checklists for your hives'
                                : 'Translating raw multi-spectral sensor data into immediate farm actions'}
                        </p>
                    </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                    {insights.length} {isFieldView ? (isSw ? 'HATUA' : insights.length === 1 ? 'ACTION' : 'ACTIONS') : 'INSIGHTS'}
                </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-1">
                {insights.map((insight) => {
                    const styles = getSeverityStyles(insight.severity);
                    const Icon = styles.icon;
                    const urgency = getUrgencyWindowMeta(insight);
                    const checklistObj = INSIGHT_CHECKLISTS[insight.id] || DEFAULT_CHECKLIST;
                    const checklistItems = isSw ? checklistObj.sw : checklistObj.en;
                    const isChecklistOpen =
                        expandedChecklists[insight.id] !== undefined
                            ? expandedChecklists[insight.id]
                            : insight.severity === 'critical';
                    const checkedCount = checklistItems.reduce(
                        (acc, _, idx) => acc + (checkedSteps[`${insight.id}:${idx}`] ? 1 : 0),
                        0,
                    );
                    const isTechOpen = isProView || Boolean(expandedTech[insight.id]);

                    return (
                        <div
                            key={insight.id}
                            className={cn(
                                "rounded-2xl border p-4 sm:p-5 shadow-xs transition-all flex flex-col justify-between gap-4",
                                styles.border
                            )}
                        >
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap items-start justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className={cn("p-1.5 rounded-lg bg-background border shadow-2xs shrink-0", styles.iconColor)}>
                                            <Icon className="w-4 h-4" />
                                        </div>
                                        <h4 className="font-display font-bold text-sm text-foreground">
                                            {insight.title}
                                        </h4>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                        <span className={cn("inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border", urgency.pillClass)}>
                                            <Clock className="w-3 h-3 shrink-0" />
                                            <span>{isSw ? urgency.sw : urgency.en}</span>
                                        </span>
                                        {isProView && (
                                            <span className={cn("px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border", styles.badge)}>
                                                {insight.severity}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Plain English Diagnosis */}
                                <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed font-medium">
                                    {insight.plainEnglishDiagnosis}
                                </p>

                                {/* Technical metric summary: prominent in Pro View, tucked into subtle secondary detail in Field View */}
                                {isProView ? (
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background/80 border border-border text-[11px] font-mono text-muted-foreground">
                                        <span>Sensor Trigger:</span>
                                        <span className="font-semibold text-foreground">{insight.technicalMetric}</span>
                                    </div>
                                ) : (
                                    <div className="space-y-1.5">
                                        <button
                                            type="button"
                                            onClick={() => toggleTech(insight.id)}
                                            aria-expanded={isTechOpen}
                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                        >
                                            <Wrench className="w-3 h-3" />
                                            <span>
                                                {isSw ? 'Kipimo cha sensa' : 'Sensor detail'}
                                            </span>
                                            {isTechOpen ? (
                                                <ChevronUp className="w-3 h-3" />
                                            ) : (
                                                <ChevronDown className="w-3 h-3" />
                                            )}
                                        </button>
                                        {isTechOpen && (
                                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background/70 border border-border/70 text-[11px] font-mono text-muted-foreground">
                                                <span>{insight.technicalMetric}</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Interactive Expandable Physical Inspection Checklist */}
                                <div className="rounded-xl border border-border/70 bg-background/75 p-3 space-y-2">
                                    <button
                                        type="button"
                                        onClick={() => toggleChecklistOpen(insight.id)}
                                        aria-expanded={isChecklistOpen}
                                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                                    >
                                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                            <ClipboardCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                            <span>
                                                {isSw ? 'Orodha ya ukaguzi wa mzinga' : 'Physical inspection checklist'}
                                            </span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 shrink-0">
                                            <span
                                                className={cn(
                                                    "px-2 py-0.5 rounded-full text-[11px] font-semibold border",
                                                    checkedCount === checklistItems.length
                                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                        : "bg-muted/70 text-muted-foreground border-border"
                                                )}
                                            >
                                                {checkedCount}/{checklistItems.length}
                                            </span>
                                            {isChecklistOpen ? (
                                                <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                                            ) : (
                                                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                                            )}
                                        </span>
                                    </button>

                                    {isChecklistOpen && (
                                        <ul className="space-y-1.5 pt-1 border-t border-border/50">
                                            {checklistItems.map((step, idx) => {
                                                const stepKey = `${insight.id}:${idx}`;
                                                const checked = Boolean(checkedSteps[stepKey]);
                                                return (
                                                    <li key={stepKey}>
                                                        <label
                                                            htmlFor={`insight-chk-${stepKey}`}
                                                            className={cn(
                                                                "flex items-start gap-2 p-1 rounded-lg cursor-pointer select-none hover:bg-muted/50 text-xs transition-colors",
                                                                checked ? "text-muted-foreground line-through" : "text-foreground/90"
                                                            )}
                                                        >
                                                            <input
                                                                id={`insight-chk-${stepKey}`}
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() => toggleStep(stepKey)}
                                                                className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-emerald-600 cursor-pointer shrink-0"
                                                            />
                                                            <span className="leading-snug">{step}</span>
                                                        </label>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </div>
                            </div>

                            {/* Recommended Action & CTA */}
                            <div className="pt-3 border-t border-border/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                <div className="text-xs text-muted-foreground">
                                    <strong className="text-foreground">
                                        {isFieldView ? (isSw ? 'Hatua inayopendekezwa:' : 'Next step:') : 'Prescription:'}
                                    </strong>{' '}
                                    {insight.recommendedAction}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => onActionClick?.(insight.actionType, insight)}
                                    className={cn(
                                        "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs active:scale-95 transition-all shrink-0 cursor-pointer",
                                        styles.btn
                                    )}
                                >
                                    <span>{insight.actionLabel}</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
