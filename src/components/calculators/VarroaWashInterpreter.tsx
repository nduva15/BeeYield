import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  History,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { glass } from '../beeyield/GlassTheme';

type SeasonContextId = 'year_round' | 'pre_flow' | 'post_harvest';

interface SeasonContextOption {
  id: SeasonContextId;
  label: string;
  thresholdPct: number;
  helper: string;
}

interface SavedVarroaWashRecord {
  id: string;
  recordedAt: string;
  miteCount: number;
  sampleSize: number;
  ratePct: number;
  contextLabel: string;
  urgencyLabel: string;
}

const WASH_HISTORY_KEY = 'beeyield_varroa_wash_history';

const SEASON_CONTEXTS: SeasonContextOption[] = [
  {
    id: 'year_round',
    label: 'Year-round / East African brood cycle',
    thresholdPct: 3.0,
    helper: 'Act above 3.0% mites per 100 bees to protect continuous brood rearing.',
  },
  {
    id: 'pre_flow',
    label: 'Before main honey flow / pollination',
    thresholdPct: 2.0,
    helper: 'Act above 2.0% so treatments finish cleanly before honey supers go on.',
  },
  {
    id: 'post_harvest',
    label: 'Post-harvest / dry-spell recovery',
    thresholdPct: 3.0,
    helper: 'Act above 3.0% so bees rebuild strong brood without virus pressure.',
  },
];

function readSavedHistory(): SavedVarroaWashRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WASH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function persistSavedHistory(items: SavedVarroaWashRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WASH_HISTORY_KEY, JSON.stringify(items.slice(0, 8)));
  } catch {
    // ignore quota / private-mode storage errors
  }
}

function createVarroaWashRecord(params: {
  miteCount: number;
  sampleSize: number;
  ratePct: number;
  contextLabel: string;
  urgencyLabel: string;
}): SavedVarroaWashRecord {
  const now = new Date();
  return {
    id: `wash-${now.getTime()}`,
    recordedAt: now.toLocaleString(),
    miteCount: params.miteCount,
    sampleSize: params.sampleSize,
    ratePct: params.ratePct,
    contextLabel: params.contextLabel,
    urgencyLabel: params.urgencyLabel,
  };
}

function formatVarroaWashSummary(params: {
  infestationRate: number;
  parsedMites: number;
  parsedBees: number;
  contextLabel: string;
  thresholdPct: number;
  urgencyLabel: string;
  actionSteps: string[];
}): string {
  return [
    `BeeYield Varroa Wash Summary (${new Date().toLocaleDateString()})`,
    `Result: ${params.infestationRate.toFixed(1)}% (${params.parsedMites} mites / ${params.parsedBees} bees)`,
    `Context: ${params.contextLabel} (action limit ${params.thresholdPct.toFixed(1)}%)`,
    `Urgency: ${params.urgencyLabel}`,
    `Next Steps:`,
    ...params.actionSteps.map((s, i) => `${i + 1}. ${s}`),
  ].join('\n');
}

const VarroaWashInterpreter: React.FC = () => {
  const [miteCount, setMiteCount] = React.useState('4');
  const [sampleSize, setSampleSize] = React.useState('300');
  const [seasonContext, setSeasonContext] = React.useState<SeasonContextId>('year_round');
  const [checkedSteps, setCheckedSteps] = React.useState<Record<number, boolean>>({});
  const [copiedSummary, setCopiedSummary] = React.useState(false);
  const [savedHistory, setSavedHistory] = React.useState<SavedVarroaWashRecord[]>(() =>
    readSavedHistory(),
  );

  const activeContext =
    SEASON_CONTEXTS.find((c) => c.id === seasonContext) ?? SEASON_CONTEXTS[0];

  const parsedMites = Math.max(0, Number.parseInt(miteCount, 10) || 0);
  const parsedBees = Math.max(1, Number.parseInt(sampleSize, 10) || 1);
  const infestationRate = (parsedMites / parsedBees) * 100;

  const tier: 'critical' | 'watch' | 'clear' =
    infestationRate >= activeContext.thresholdPct
      ? 'critical'
      : infestationRate >= Math.max(1.5, activeContext.thresholdPct - 1.0)
        ? 'watch'
        : 'clear';

  const urgencyLabel =
    tier === 'critical'
      ? 'Act within 48 hours'
      : tier === 'watch'
        ? 'Inspect again within 7–14 days'
        : 'All clear — routine care';

  const guidanceHeadline =
    tier === 'critical'
      ? 'Mite level is above the safe limit — treat this colony within 48 hours'
      : tier === 'watch'
        ? 'Mite level is rising — plan a follow-up check and treatment window soon'
        : 'Mite level is currently low — keep up regular monitoring';

  const guidanceExplanation =
    tier === 'critical'
      ? 'This wash count exceeds the action limit for your current beekeeping cycle. Unchecked Varroa mites spread wing viruses and weaken brood year-round — whether during dry spells, post-harvest recovery, or ahead of pollination.'
      : tier === 'watch'
        ? 'Mites are building up toward the action limit. Re-test 2–3 hives in the same apiary within 1–2 weeks and prepare an approved organic treatment before nectar flow begins.'
        : 'Your wash count is safely below the action limit. Keep washing a sample of nurse bees every 4–6 weeks (or before placing honey supers) so mites never catch you by surprise.';

  const actionSteps = React.useMemo(() => {
    if (tier === 'critical') {
      return [
        'Wash 1–2 additional hives in the same apiary to confirm whether the whole yard needs treatment together.',
        'Check honey supers first: remove surplus supers before applying treatments that are not labeled for honey-on use.',
        'Apply an approved treatment suited to your daytime temperatures (e.g., oxalic acid dribble/vapor during low brood, thymol gel, or temperature-safe formic strips).',
        'Run a follow-up sugar-roll or alcohol wash 14–21 days after treatment to verify mite levels dropped below 2%.',
      ];
    }
    if (tier === 'watch') {
      return [
        'Record this hive count and check 1–2 neighboring hives in the same apiary for comparison.',
        'Inspect brood frames for chewed pupae or bees with deformed wings.',
        'Schedule a repeat wash in 10–14 days and prepare your preferred organic miticide ahead of the next flow.',
      ];
    }
    return [
      'Save this reading to your hive history as your healthy baseline.',
      'Continue checking brood health and repeating a Varroa wash every 4–6 weeks.',
      'Keep hive stands clean and watch for drifting robber bees from untreated nearby hives.',
    ];
  }, [tier]);

  const safetyGuardrails =
    tier === 'critical'
      ? [
          'Do NOT apply formic acid during hot midday weather above label temperature limits — it can harm the queen and open brood.',
          'Do NOT leave supers on the hive if your chosen treatment requires a honey-withdrawal period.',
        ]
      : [
          'Do NOT treat unnecessarily when mite counts are well below threshold — save treatments for when counts rise.',
        ];

  React.useEffect(() => {
    setCheckedSteps({});
  }, [tier, seasonContext]);

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const checkedCount = actionSteps.reduce(
    (acc, _, idx) => acc + (checkedSteps[idx] ? 1 : 0),
    0,
  );

  const handleSaveToLocalHistory = () => {
    const newRecord = createVarroaWashRecord({
      miteCount: parsedMites,
      sampleSize: parsedBees,
      ratePct: Number(infestationRate.toFixed(1)),
      contextLabel: activeContext.label,
      urgencyLabel,
    });
    const next = [newRecord, ...savedHistory].slice(0, 8);
    setSavedHistory(next);
    persistSavedHistory(next);
    toast.success(`Saved ${infestationRate.toFixed(1)}% Varroa wash to your local history`);
  };

  const handleDeleteRecord = (id: string) => {
    const next = savedHistory.filter((item) => item.id !== id);
    setSavedHistory(next);
    persistSavedHistory(next);
    toast.success('Removed wash record from local history');
  };

  const handleCopySummary = async () => {
    const text = formatVarroaWashSummary({
      infestationRate,
      parsedMites,
      parsedBees,
      contextLabel: activeContext.label,
      thresholdPct: activeContext.thresholdPct,
      urgencyLabel,
      actionSteps,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      toast.success('Copied Varroa wash summary & action steps');
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      toast.info('Wash summary ready — clipboard unavailable in this browser');
    }
  };

  const barMarkerPct = Math.min(100, (activeContext.thresholdPct / 10) * 100);
  const currentFillPct = Math.min(100, (infestationRate / 10) * 100);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Input Form */}
        <Card className={cn(glass.card, 'bg-white/40 dark:bg-card border-[#F4D03F]/20 backdrop-blur-md')}>
          <CardHeader className="px-5 py-4 border-b border-border bg-muted/20">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#F4D03F]/15 flex items-center justify-center border border-[#F4D03F]/25 shadow-sm">
                <History className="w-4 h-4 text-amber-600 dark:text-[#F4D03F]" />
              </div>
              <div className="space-y-0.5">
                <CardTitle className="text-sm font-bold text-foreground">
                  Varroa Wash Calculator
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Enter your alcohol wash or sugar-roll count (~300 nurse bees = ½ cup)
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground block">
                  Mites counted
                </label>
                <Input
                  type="number"
                  min={0}
                  value={miteCount}
                  onChange={(e) => setMiteCount(e.target.value)}
                  className={cn(glass.input, 'h-10 text-base font-bold')}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground block">
                  Bees sampled
                </label>
                <Input
                  type="number"
                  min={1}
                  value={sampleSize}
                  onChange={(e) => setSampleSize(e.target.value)}
                  className={cn(glass.input, 'h-10 text-base font-bold')}
                />
              </div>
            </div>

            {/* Year-round / East African & Seasonal Beekeeping Context Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground block">
                Colony cycle &amp; management window
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {SEASON_CONTEXTS.map((ctx) => {
                  const selected = ctx.id === seasonContext;
                  return (
                    <button
                      key={ctx.id}
                      type="button"
                      onClick={() => setSeasonContext(ctx.id)}
                      className={cn(
                        'w-full text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer',
                        selected
                          ? 'border-amber-500/50 bg-amber-500/10 text-foreground'
                          : 'border-border bg-background/70 text-muted-foreground hover:bg-muted/40',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{ctx.label}</span>
                        <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                          Action limit: {ctx.thresholdPct.toFixed(1)}%
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{ctx.helper}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Visual Threshold Gauge (0% to 10% scale) */}
            <div className="space-y-2 pt-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-muted-foreground">Action limit gauge</span>
                <span className="font-bold text-foreground">
                  {infestationRate.toFixed(1)}% vs {activeContext.thresholdPct.toFixed(1)}% limit
                </span>
              </div>
              <div className="h-2.5 w-full bg-muted rounded-full relative overflow-hidden border border-border">
                <div
                  className={cn(
                    'h-full transition-all duration-300',
                    tier === 'critical'
                      ? 'bg-red-500'
                      : tier === 'watch'
                        ? 'bg-amber-500'
                        : 'bg-[#1B9157]',
                  )}
                  style={{ width: `${currentFillPct}%` }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-foreground/70"
                  style={{ left: `${barMarkerPct}%` }}
                  title={`Action limit: ${activeContext.thresholdPct.toFixed(1)}%`}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>0% Low</span>
                <span>{activeContext.thresholdPct.toFixed(1)}% Action limit</span>
                <span>10%+ Severe</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveToLocalHistory}
                className={cn(
                  glass.btnPrimary,
                  'flex-1 min-w-[180px] h-10 text-xs font-semibold tracking-normal cursor-pointer',
                )}
              >
                <Save className="w-4 h-4" />
                Save Wash to Local History
              </button>
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="h-10 px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-4 h-4 text-[#1B9157]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Summary</span>
                  </>
                )}
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Interpretation Results & Interactive Action Guide */}
        <div className="space-y-5">
          <Card
            className={cn(
              glass.card,
              'flex flex-col items-center justify-center py-8 px-5 transition-all duration-300 border-2 text-center',
              tier === 'critical'
                ? 'border-red-500/35 bg-red-50/40 dark:bg-red-950/20'
                : tier === 'watch'
                  ? 'border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-[#1B9157]/35 bg-emerald-50/30 dark:bg-emerald-950/20',
            )}
          >
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border mb-2',
                tier === 'critical'
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35'
                  : tier === 'watch'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35'
                    : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35',
              )}
            >
              <Clock className="w-3.5 h-3.5" />
              {urgencyLabel}
            </span>

            <h4 className="text-xs font-semibold text-muted-foreground">
              Measured Mites per 100 Bees
            </h4>
            <div className="flex items-end gap-1 my-1.5">
              <span
                className={cn(
                  'text-6xl font-bold tabular-nums tracking-tight',
                  tier === 'critical'
                    ? 'text-red-600 dark:text-red-400'
                    : tier === 'watch'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-[#1B9157] dark:text-emerald-400',
                )}
              >
                {infestationRate.toFixed(1)}
              </span>
              <span className="text-2xl font-bold mb-1.5 text-foreground">%</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {parsedMites} mites found in {parsedBees} sampled bees
            </p>
          </Card>

          <Card className={cn(glass.card, 'bg-card border-border shadow-md p-5 space-y-4')}>
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center border shrink-0',
                  tier === 'critical'
                    ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    : tier === 'watch'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400',
                )}
              >
                {tier === 'clear' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-foreground">BeeYield Mite Care Guide</h3>
                <p className="text-xs font-semibold text-foreground/90">{guidanceHeadline}</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              {guidanceExplanation}
            </p>

            {/* Interactive Checkable Action Steps */}
            <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Step-by-step action checklist
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {checkedCount}/{actionSteps.length} checked
                </span>
              </div>
              <ul className="space-y-1.5">
                {actionSteps.map((step, idx) => {
                  const isChecked = Boolean(checkedSteps[idx]);
                  const inputId = `varroa-step-${tier}-${idx}`;
                  return (
                    <li key={inputId}>
                      <label
                        htmlFor={inputId}
                        className={cn(
                          'flex items-start gap-2.5 p-1.5 rounded-lg cursor-pointer hover:bg-muted/50 text-xs leading-snug select-none',
                          isChecked ? 'text-muted-foreground line-through' : 'text-foreground',
                        )}
                      >
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleStep(idx)}
                          className="mt-0.5 h-4 w-4 rounded border-border accent-[#1B9157] cursor-pointer shrink-0"
                        />
                        <span>{step}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Safety Guardrail */}
            <div className="rounded-xl border border-red-500/35 bg-red-50/70 dark:bg-red-950/30 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-300">
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>Safety reminder</span>
              </div>
              <ul className="space-y-1 text-xs text-red-900 dark:text-red-200 leading-relaxed">
                {safetyGuardrails.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="w-4 h-4 text-[#1B9157] shrink-0" />
                <span>
                  Based on your observed wash sample — confirm across 2–3 hives in the same apiary
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSummary ? (
                  <Check className="w-3.5 h-3.5 text-[#1B9157]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedSummary ? 'Copied Plan' : 'Copy Action Plan'}</span>
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* Saved Local Wash History */}
      {savedHistory.length > 0 && (
        <Card className={cn(glass.card, 'bg-card border-border p-4 space-y-2.5')}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#1B9157]" />
              Recent Local Wash Records ({savedHistory.length})
            </h4>
            <span className="text-[11px] text-muted-foreground">Saved on this device</span>
          </div>
          <div className="divide-y divide-border/70">
            {savedHistory.map((item) => (
              <div
                key={item.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-foreground tabular-nums">{item.ratePct}%</span>
                  <span className="text-muted-foreground">
                    ({item.miteCount} mites / {item.sampleSize} bees)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[11px]">
                    {item.urgencyLabel}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{item.recordedAt}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRecord(item.id)}
                  aria-label="Delete wash record"
                  className="p-1 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

export default VarroaWashInterpreter;

