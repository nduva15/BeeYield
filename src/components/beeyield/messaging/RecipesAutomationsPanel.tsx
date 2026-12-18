import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Cpu,
  Flame,
  Flower2,
  Loader2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Wind,
  Zap,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  CebaAutomation,
  MessagingChannel,
  ProactiveRunResult,
  RecipePreset,
} from '@/services/cebaMessagingService';
import {
  CHANNEL_META,
  MESSAGING_CHANNELS,
  formatHourLabel,
  formatRelativeTime,
} from '@/components/beeyield/messaging/messagingUtils';

const FALLBACK_PRESETS: RecipePreset[] = [
  {
    slug: 'morning_apiary_brief',
    name: 'Morning Apiary Brief',
    description: 'Daily morning weather, flight window & colony status briefing.',
    trigger_type: 'schedule',
    action_type: 'send_briefing',
    schedule_hour: 7,
    cooldown_minutes: 1440,
  },
  {
    slug: 'high_wind_heat_alert',
    name: 'High Wind & Heat Alert',
    description: 'Alert when wind >= 25 km/h, temp >= 36°C, temp < 12°C, or rain >= 1.5 mm.',
    trigger_type: 'weather_threshold',
    action_type: 'send_alert',
    cooldown_minutes: 360,
  },
  {
    slug: 'forage_dearth_watch',
    name: 'Forage Dearth Watch',
    description: 'Alert when forage dearth risk is high or 1500m NDVI drops below 0.30.',
    trigger_type: 'forage_dearth',
    action_type: 'send_alert',
    cooldown_minutes: 720,
  },
  {
    slug: 'due_inspection_reminder',
    name: 'Due Inspection Reminder',
    description: 'Proactive reminder when hive tasks or inspections are due today or overdue.',
    trigger_type: 'task_due',
    action_type: 'send_alert',
    cooldown_minutes: 720,
  },
  {
    slug: 'hourly_telemetry_digest',
    name: 'Hourly Telemetry Digest',
    description: 'Digest of hourly microclimate, flight hours & forage datapoints.',
    trigger_type: 'hourly_datapoint',
    action_type: 'send_briefing',
    cooldown_minutes: 360,
  },
];

const NL_RULE_EXAMPLES = [
  'Alert me on Telegram if wind > 25 km/h',
  'Every morning at 6am send me a Swahili briefing',
  'Text me when temperature drops below 12C',
  'Remind me about due hive tasks',
];

function getPresetIcon(slug: string) {
  switch (slug) {
    case 'morning_apiary_brief':
      return Sun;
    case 'high_wind_heat_alert':
      return Wind;
    case 'forage_dearth_watch':
      return Flower2;
    case 'due_inspection_reminder':
      return BellRing;
    case 'hourly_telemetry_digest':
      return Clock;
    default:
      return Zap;
  }
}

export interface RecipesAutomationsPanelProps {
  presets: RecipePreset[];
  recipes: CebaAutomation[];
  proactiveResult: ProactiveRunResult | null;
  runningProactive: boolean;
  creatingRecipe: boolean;
  mutatingRecipeId: string | null;
  onInstallPreset: (slug: string, channelPref: MessagingChannel | 'auto') => Promise<void>;
  onCreateNaturalRule: (rule: string, channelPref: MessagingChannel | 'auto') => Promise<boolean>;
  onToggleRecipe: (recipe: CebaAutomation) => Promise<void>;
  onDeleteRecipe: (recipeId: string) => Promise<void>;
  onRunProactiveCheck: (options: {
    force: boolean;
    channel?: MessagingChannel;
  }) => Promise<void>;
}

export const RecipesAutomationsPanel: React.FC<RecipesAutomationsPanelProps> = ({
  presets,
  recipes,
  proactiveResult,
  runningProactive,
  creatingRecipe,
  mutatingRecipeId,
  onInstallPreset,
  onCreateNaturalRule,
  onToggleRecipe,
  onDeleteRecipe,
  onRunProactiveCheck,
}) => {
  const [ruleInput, setRuleInput] = useState('');
  const [ruleChannel, setRuleChannel] = useState<MessagingChannel | 'auto'>('auto');
  const [proactiveChannel, setProactiveChannel] = useState<MessagingChannel | 'auto'>('auto');
  const [forceProactive, setForceProactive] = useState(true);

  const effectivePresets = presets.length > 0 ? presets : FALLBACK_PRESETS;

  const installedSlugs = useMemo(
    () => new Set(recipes.map((r) => r.slug).filter((s): s is string => Boolean(s))),
    [recipes]
  );

  const handleRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ruleInput.trim();
    if (!trimmed || creatingRecipe) return;
    const ok = await onCreateNaturalRule(trimmed, ruleChannel);
    if (ok) {
      setRuleInput('');
    }
  };

  const proactiveRuns = proactiveResult?.runs || proactiveResult?.results || [];

  return (
    <div className="space-y-5">
      {/* Proactive Outreach Trigger & Live Results */}
      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/60 via-card to-card dark:from-emerald-950/25 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Proactive Outreach Engine (“Texts You First”)</span>
            </div>
            <h2 className="text-base font-bold text-foreground">
              Evaluate Triggers &amp; Send Proactive Alerts Now
            </h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              CEBA evaluates your real apiaries, weather thresholds, forage NDVI, due tasks, and installed recipes without waiting for an inbound user message.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={proactiveChannel}
              onValueChange={(val) => setProactiveChannel(val as MessagingChannel | 'auto')}
            >
              <SelectTrigger className="h-9 w-[150px] text-xs bg-background">
                <SelectValue placeholder="Channel" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto (Primary)</SelectItem>
                {MESSAGING_CHANNELS.map((ch) => (
                  <SelectItem key={ch} value={ch}>
                    {CHANNEL_META[ch].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none px-2">
              <Checkbox
                checked={forceProactive}
                onCheckedChange={(checked) => setForceProactive(Boolean(checked))}
              />
              <span>Bypass quiet hours</span>
            </label>

            <button
              type="button"
              disabled={runningProactive}
              onClick={() =>
                void onRunProactiveCheck({
                  force: forceProactive,
                  channel: proactiveChannel === 'auto' ? undefined : proactiveChannel,
                })
              }
              className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {runningProactive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Flame className="w-3.5 h-3.5" />
              )}
              <span>Run Proactive Check Now</span>
            </button>
          </div>
        </div>

        {proactiveResult && (
          <div className="rounded-xl border border-border bg-card/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800">
                  Evaluated: {proactiveResult.evaluated ?? proactiveRuns.length}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold border border-sky-200 dark:border-sky-800">
                  Dispatched: {proactiveResult.dispatched ?? proactiveResult.sent ?? 0}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-semibold border border-stone-200 dark:border-stone-700">
                  Suppressed: {proactiveResult.suppressed ?? 0}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-mono text-[11px] font-semibold">
                <Cpu className="w-3 h-3" />
                <span>sensors_connected: {String(proactiveResult.sensors_connected)}</span>
              </span>
            </div>

            {proactiveRuns.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No threshold triggers matched your current apiary &amp; weather conditions.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {proactiveRuns.map((run, idx) => {
                  const rawStatus = run.status || (run.matched === false ? 'not_triggered' : 'evaluated');
                  const suppressed = rawStatus.startsWith('suppressed') || rawStatus === 'not_triggered';
                  const title =
                    run.name || (run.run_kind || run.trigger_type || 'automation').replace(/_/g, ' ');
                  const statusText = rawStatus.replace(/_/g, ' ');
                  const bodyText = run.message || run.summary || run.reason;
                  return (
                    <div
                      key={`${run.dedupe_key || run.recipe_id || run.run_kind || 'run'}-${idx}`}
                      className="rounded-lg border border-border bg-background/70 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground capitalize">
                          {title}
                          {run.channel ? ` · ${run.channel}` : ''}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-semibold border',
                            suppressed
                              ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                              : rawStatus === 'failed'
                                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          )}
                        >
                          {statusText}
                        </span>
                      </div>
                      {bodyText && (
                        <p className="text-xs text-muted-foreground line-clamp-3">{bodyText}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Natural-Language Rule Builder */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <h3 className="text-sm font-bold text-foreground">Natural-Language Rule Builder</h3>
        </div>
        <p className="text-xs text-muted-foreground">
          Describe a condition and delivery channel in plain English or Kiswahili — CEBA compiles it into a persistent proactive automation.
        </p>

        <form onSubmit={handleRuleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={ruleInput}
            onChange={(e) => setRuleInput(e.target.value)}
            placeholder='e.g. "Alert me on Telegram if wind > 25 km/h"'
            className="flex-1 h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />

          <Select
            value={ruleChannel}
            onValueChange={(val) => setRuleChannel(val as MessagingChannel | 'auto')}
          >
            <SelectTrigger className="h-10 w-full sm:w-[155px] text-xs">
              <SelectValue placeholder="Channel" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto Channel</SelectItem>
              {MESSAGING_CHANNELS.map((ch) => (
                <SelectItem key={ch} value={ch}>
                  {CHANNEL_META[ch].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <button
            type="submit"
            disabled={creatingRecipe || !ruleInput.trim()}
            className="h-10 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {creatingRecipe ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>Create Rule</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {NL_RULE_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setRuleInput(ex)}
              className="px-2.5 py-1 rounded-full border border-border bg-muted/40 hover:bg-muted text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {/* One-Tap Poke-Style Preset Recipe Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">One-Tap Apiculture Recipes</h3>
            <p className="text-xs text-muted-foreground">
              Install battle-tested proactive apiculture workflows in one click.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {effectivePresets.map((preset) => {
            const PresetIcon = getPresetIcon(preset.slug);
            const alreadyInstalled = installedSlugs.has(preset.slug);
            const busy = mutatingRecipeId === `preset:${preset.slug}`;

            return (
              <div
                key={preset.slug}
                className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                      <PresetIcon className="w-4 h-4" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/50 text-muted-foreground">
                      {preset.trigger_type.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-foreground">{preset.name}</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {preset.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy || creatingRecipe}
                  onClick={() => void onInstallPreset(preset.slug, ruleChannel)}
                  className={cn(
                    'h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50',
                    alreadyInstalled
                      ? 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70'
                      : 'bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                  )}
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : alreadyInstalled ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>{alreadyInstalled ? 'Installed (Add Another)' : '1-Tap Install'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Automations List */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Active Automations &amp; Recipes ({recipes.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Pause, resume, or remove automated briefings and threshold rules.
            </p>
          </div>
        </div>

        {recipes.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No active automations yet. Install a preset recipe or write a natural-language rule above.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {recipes.map((recipe) => {
              const busy = mutatingRecipeId === recipe.id;
              return (
                <div
                  key={recipe.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground">{recipe.name}</span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold border',
                          recipe.enabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        )}
                      >
                        {recipe.enabled ? 'Active' : 'Paused'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/40 text-muted-foreground">
                        {recipe.source.replace(/_/g, ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-background text-muted-foreground">
                        Channel: {recipe.channel_preference || 'auto'}
                      </span>
                    </div>

                    {(recipe.natural_language_rule || recipe.description) && (
                      <p className="text-xs text-muted-foreground">
                        {recipe.natural_language_rule || recipe.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span>Trigger: {recipe.trigger_type.replace(/_/g, ' ')}</span>
                      {recipe.schedule_hour !== null && recipe.schedule_hour !== undefined && (
                        <span>Hour: {formatHourLabel(recipe.schedule_hour)} UTC</span>
                      )}
                      <span>Cooldown: {recipe.cooldown_minutes}m</span>
                      {recipe.last_triggered_at && (
                        <span>Last triggered {formatRelativeTime(recipe.last_triggered_at)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onToggleRecipe(recipe)}
                      className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : recipe.enabled ? (
                        <Pause className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>{recipe.enabled ? 'Pause' : 'Resume'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteRecipe(recipe.id)}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30 hover:bg-red-100/70 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                      title="Delete automation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
