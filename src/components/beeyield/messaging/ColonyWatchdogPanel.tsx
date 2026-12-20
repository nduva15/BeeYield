import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  History,
  Loader2,
  PhoneCall,
  Radar,
  Radio,
  ShieldAlert,
  Thermometer,
  Waves,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  formatRelativeTime,
  renderMessagingFormattedText,
} from '@/components/beeyield/messaging/messagingUtils';
import { useViewMode } from '@/contexts/ViewModeContext';
import { ActionPlaybookCard } from '@/components/beeyield/ActionPlaybookCard';
import { buildWatchdogAlertPlaybook } from '@/lib/beekeeper-playbook';

export interface WatchdogActionButton {
  id: string;
  label: string;
}

export interface WatchdogEvaluationInput {
  hive_name: string;
  weight_delta_24h_kg?: number | null;
  brood_temp_c?: number | null;
  brood_temp_swing_c?: number | null;
  acoustic_peak_hz?: number | null;
  acoustic_event?: string | null;
  varroa_mites_per_100?: number | null;
  forage_dearth_risk?: 'low' | 'moderate' | 'high' | 'critical' | string;
  planned_harvest_date?: string | null;
}

export interface HiveEpisode {
  id: string;
  hive_name: string;
  episode_type?: string;
  severity: 'info' | 'warning' | 'urgent' | 'critical' | string;
  summary: string;
  followup_prompt?: string | null;
  followup_due_at?: string | null;
  followup_status: 'scheduled' | 'nudged' | 'verified' | string;
  metrics_snapshot?: Record<string, unknown> | null;
  created_at: string;
  verified_at?: string | null;
}

export interface WatchdogEvaluationResult {
  hive_name?: string;
  severity: 'info' | 'warning' | 'urgent' | 'critical' | string;
  alert_title?: string;
  farmer_message: string;
  reasons?: string[];
  recommended_actions?: string[];
  actions?: WatchdogActionButton[];
  episode_created?: HiveEpisode | null;
  sensors_connected?: boolean;
}

export interface WatchdogActionResult {
  action_id: string;
  status?: string;
  title?: string;
  message: string;
  metrics?: Record<string, string | number | boolean | null>;
  created_task_id?: string | null;
  escalated_to?: string | null;
  sensors_connected?: boolean;
}

export interface FollowupSweepResult {
  checked?: number;
  nudged?: number;
  episodes?: HiveEpisode[];
  sensors_connected?: boolean;
}

export interface ColonyWatchdogPanelProps {
  episodes: HiveEpisode[];
  hives?: Array<{ id?: string; hive_code?: string | null; name?: string | null; nickname?: string | null }>;
  evaluationResult?: WatchdogEvaluationResult | null;
  actionResult?: WatchdogActionResult | null;
  sweepResult?: FollowupSweepResult | null;
  evaluating?: boolean;
  runningActionId?: string | null;
  sweepingFollowups?: boolean;
  verifyingEpisodeId?: string | null;
  onEvaluateWatchdog: (
    input: WatchdogEvaluationInput
  ) => Promise<WatchdogEvaluationResult | boolean | void>;
  onWatchdogAction: (
    actionId: string,
    context?: { hive_name?: string; episode_id?: string }
  ) => Promise<WatchdogActionResult | boolean | void>;
  onCheckFollowups: () => Promise<void>;
  onVerifyEpisode: (episodeId: string) => Promise<void>;
}

const DEFAULT_ACTIONS: WatchdogActionButton[] = [
  { id: 'full_metrics', label: 'Full Metrics' },
  { id: 'log_inspection', label: 'Log Inspection' },
  { id: 'call_field_officer', label: 'Call Field Officer' },
];

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function getSeverityBadgeClass(severity: string): string {
  switch (severity.toLowerCase()) {
    case 'critical':
    case 'urgent':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60';
    case 'warning':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
    default:
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
  }
}

function getFollowupBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'verified':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
    case 'nudged':
      return 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60';
    default:
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
  }
}

function getActionIcon(actionId: string) {
  switch (actionId) {
    case 'full_metrics':
      return Activity;
    case 'log_inspection':
      return ClipboardCheck;
    case 'call_field_officer':
      return PhoneCall;
    default:
      return AlertTriangle;
  }
}

export const ColonyWatchdogPanel: React.FC<ColonyWatchdogPanelProps> = ({
  episodes,
  hives = [],
  evaluationResult,
  actionResult,
  sweepResult,
  evaluating = false,
  runningActionId = null,
  sweepingFollowups = false,
  verifyingEpisodeId = null,
  onEvaluateWatchdog,
  onWatchdogAction,
  onCheckFollowups,
  onVerifyEpisode,
}) => {
  const { isProView } = useViewMode();

  const realHiveNames = React.useMemo(
    () =>
      hives
        .map((h) => String(h.hive_code || h.nickname || h.name || '').trim())
        .filter(Boolean),
    [hives]
  );

  const [hiveName, setHiveName] = useState(() => realHiveNames[0] || '');
  const [weightDelta, setWeightDelta] = useState('');
  const [broodTempC, setBroodTempC] = useState('');
  const [broodTempSwingC, setBroodTempSwingC] = useState('');
  const [acousticPeakHz, setAcousticPeakHz] = useState('');
  const [acousticEvent, setAcousticEvent] = useState('none');
  const [varroaMites, setVarroaMites] = useState('');
  const [forageDearthRisk, setForageDearthRisk] = useState('low');
  const [plannedHarvestDate, setPlannedHarvestDate] = useState('');

  React.useEffect(() => {
    if (!hiveName && realHiveNames.length > 0) {
      setHiveName(realHiveNames[0]);
    }
  }, [hiveName, realHiveNames]);

  const [localEvalResult, setLocalEvalResult] = useState<WatchdogEvaluationResult | null>(null);
  const [localActionResult, setLocalActionResult] = useState<WatchdogActionResult | null>(null);

  const effectiveEvalResult = evaluationResult ?? localEvalResult;
  const effectiveActionResult = actionResult ?? localActionResult;

  const handleEvaluateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hiveName.trim() || evaluating) return;
    const payload: WatchdogEvaluationInput = {
      hive_name: hiveName.trim(),
      weight_delta_24h_kg: parseOptionalNumber(weightDelta),
      brood_temp_c: parseOptionalNumber(broodTempC),
      brood_temp_swing_c: parseOptionalNumber(broodTempSwingC),
      acoustic_peak_hz: parseOptionalNumber(acousticPeakHz),
      acoustic_event: acousticEvent === 'none' ? null : acousticEvent,
      varroa_mites_per_100: parseOptionalNumber(varroaMites),
      forage_dearth_risk: forageDearthRisk || undefined,
      planned_harvest_date: plannedHarvestDate.trim() || null,
    };

    const res = await onEvaluateWatchdog(payload);
    if (res && typeof res === 'object') {
      setLocalEvalResult(res);
    }
  };

  const handleActionClick = async (actionId: string) => {
    if (runningActionId) return;
    const res = await onWatchdogAction(actionId, {
      hive_name: effectiveEvalResult?.hive_name || hiveName.trim(),
      episode_id: effectiveEvalResult?.episode_created?.id,
    });
    if (res && typeof res === 'object') {
      setLocalActionResult(res);
    }
  };

  const actionButtons =
    effectiveEvalResult?.actions && effectiveEvalResult.actions.length > 0
      ? effectiveEvalResult.actions
      : DEFAULT_ACTIONS;

  const watchdogPlaybook = useMemo(() => {
    if (!effectiveEvalResult) return null;
    const rawContext = [
      effectiveEvalResult.episode_created?.episode_type,
      effectiveEvalResult.alert_title,
      ...(effectiveEvalResult.reasons || []),
      acousticEvent !== 'none' ? acousticEvent : '',
      forageDearthRisk !== 'low' ? `forage_dearth_${forageDearthRisk}` : '',
      effectiveEvalResult.farmer_message,
    ]
      .filter(Boolean)
      .join(' ');
    return buildWatchdogAlertPlaybook(
      rawContext || 'colony_watchdog',
      effectiveEvalResult.severity,
      effectiveEvalResult.farmer_message,
      effectiveEvalResult.sensors_connected,
    );
  }, [effectiveEvalResult, acousticEvent, forageDearthRisk]);

  return (
    <div className="space-y-5">
      {/* 1. Live Colony & Farm Watchdog Simulator / Evaluator */}
      <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-gradient-to-br from-amber-50/50 via-card to-card dark:from-amber-950/20 p-5 space-y-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
            <Radar className="w-4 h-4 text-amber-500" />
            <span>Pillar 4 · Colony &amp; Farm Watchdog</span>
          </div>
          <h2 className="text-base font-bold text-foreground">
            Multi-Sensor Anomaly Evaluator &amp; One-Tap Farmer Alerts
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            Combine hive weight drops, brood thermal swings, 100–1,000 Hz acoustics, and Varroa counts into straight-talking WhatsApp alerts with instant triage buttons.
          </p>
        </div>

        {/* Real User Hive Quick-Pick Chips */}
        {realHiveNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground">Your Hives:</span>
            {realHiveNames.slice(0, 8).map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setHiveName(name)}
                className={cn(
                  'px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer',
                  hiveName === name
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-muted/50 hover:bg-muted text-foreground'
                )}
              >
                {name}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleEvaluateSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Hive Name</span>
            <input
              type="text"
              value={hiveName}
              onChange={(e) => setHiveName(e.target.value)}
              required
              placeholder="Enter hive code or name"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              24h Weight Delta (kg)
            </span>
            <input
              type="number"
              step="0.1"
              value={weightDelta}
              onChange={(e) => setWeightDelta(e.target.value)}
              placeholder="Observed kg change"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <Thermometer className="w-3 h-3 text-amber-500" />
              <span>Brood Temp (°C)</span>
            </span>
            <input
              type="number"
              step="0.1"
              value={broodTempC}
              onChange={(e) => setBroodTempC(e.target.value)}
              placeholder="Measured °C"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Brood Temp Swing (°C)
            </span>
            <input
              type="number"
              step="0.1"
              value={broodTempSwingC}
              onChange={(e) => setBroodTempSwingC(e.target.value)}
              placeholder="24h swing °C"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <Waves className="w-3 h-3 text-emerald-600" />
              <span>Acoustic Peak (Hz)</span>
            </span>
            <input
              type="number"
              step="1"
              min={50}
              max={2000}
              value={acousticPeakHz}
              onChange={(e) => setAcousticPeakHz(e.target.value)}
              placeholder="Peak Hz"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Acoustic Event Class
            </span>
            <Select value={acousticEvent} onValueChange={setAcousticEvent}>
              <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none" className="text-xs">
                  None / Unclassified
                </SelectItem>
                <SelectItem value="normal" className="text-xs">
                  Normal Hum
                </SelectItem>
                <SelectItem value="swarming" className="text-xs">
                  Swarming (450–650 Hz)
                </SelectItem>
                <SelectItem value="queenless" className="text-xs">
                  Queenless / Piping
                </SelectItem>
                <SelectItem value="robbery" className="text-xs">
                  Robbing / Agitation
                </SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Varroa Mites / 100 Bees
            </span>
            <input
              type="number"
              step="0.1"
              min={0}
              value={varroaMites}
              onChange={(e) => setVarroaMites(e.target.value)}
              placeholder="e.g. 4.5"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Forage Dearth Risk
            </span>
            <Select value={forageDearthRisk} onValueChange={setForageDearthRisk}>
              <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="low" className="text-xs">
                  Low
                </SelectItem>
                <SelectItem value="moderate" className="text-xs">
                  Moderate
                </SelectItem>
                <SelectItem value="high" className="text-xs">
                  High
                </SelectItem>
                <SelectItem value="critical" className="text-xs">
                  Critical
                </SelectItem>
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Planned Harvest Date (optional)
            </span>
            <input
              type="date"
              value={plannedHarvestDate}
              onChange={(e) => setPlannedHarvestDate(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-1">
            <button
              type="submit"
              disabled={evaluating || !hiveName.trim()}
              className="h-9 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {evaluating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>Evaluate Colony Watchdog</span>
            </button>
          </div>
        </form>

        {/* Farmer Alert Output + One-Tap WhatsApp Action Buttons */}
        {effectiveEvalResult && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border',
                    getSeverityBadgeClass(effectiveEvalResult.severity)
                  )}
                >
                  {effectiveEvalResult.severity}
                </span>
                <span className="text-xs font-bold text-foreground">
                  {effectiveEvalResult.alert_title ||
                    `${effectiveEvalResult.hive_name || hiveName} Watchdog Assessment`}
                </span>
              </div>

              {effectiveEvalResult.sensors_connected !== undefined && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold',
                    isProView
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 font-mono'
                      : 'bg-muted/60 text-muted-foreground border-border',
                  )}
                >
                  {isProView ? (
                    <>
                      <Cpu className="w-3 h-3" />
                      <span>sensors_connected: {String(effectiveEvalResult.sensors_connected)}</span>
                    </>
                  ) : (
                    <>
                      <Radio className="w-3 h-3" />
                      <span>
                        {effectiveEvalResult.sensors_connected
                          ? 'Live Hive Sensor Connected'
                          : 'Manual / Weather Check — No hive sensor attached'}
                      </span>
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
              <div className="space-y-3">
                <div className="rounded-xl bg-[#0B141A] text-stone-100 p-3.5 border border-white/10 text-xs leading-relaxed whitespace-pre-line">
                  {renderMessagingFormattedText(effectiveEvalResult.farmer_message)}
                </div>

                {effectiveEvalResult.reasons && effectiveEvalResult.reasons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveEvalResult.reasons.map((reason, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-0.5 rounded-md bg-muted/60 border border-border text-[11px] text-muted-foreground"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground mr-1">
                    One-Tap WhatsApp Actions:
                  </span>
                  {actionButtons.map((btn) => {
                    const Icon = getActionIcon(btn.id);
                    const busy = runningActionId === btn.id;
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        disabled={Boolean(runningActionId)}
                        onClick={() => void handleActionClick(btn.id)}
                        className="h-8 px-3 rounded-xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Icon className="w-3.5 h-3.5" />
                        )}
                        <span>{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {watchdogPlaybook && (
                <ActionPlaybookCard
                  playbook={watchdogPlaybook}
                  compact
                  onAction={(actionType) => {
                    const mappedAction =
                      actionType === 'log_inspection'
                        ? 'log_inspection'
                        : actionType === 'call_field_officer'
                          ? 'call_field_officer'
                          : 'log_inspection';
                    void handleActionClick(mappedAction);
                  }}
                />
              )}
            </div>

            {effectiveActionResult && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    {effectiveActionResult.title ||
                      `Action Result (${effectiveActionResult.action_id.replace(/_/g, ' ')})`}
                  </span>
                  {effectiveActionResult.status && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200">
                      {effectiveActionResult.status}
                    </span>
                  )}
                </div>
                <p className="text-xs text-foreground whitespace-pre-line">
                  {renderMessagingFormattedText(effectiveActionResult.message)}
                </p>
                {effectiveActionResult.metrics && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                    {Object.entries(effectiveActionResult.metrics).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-lg border border-border bg-background/80 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="text-muted-foreground block capitalize">
                          {k.replace(/_/g, ' ')}
                        </span>
                        <span className="font-semibold text-foreground">{String(v ?? '—')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Per-Hive Episodic Memory Timeline */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-foreground">
                Per-Hive Episodic Memory Timeline ({episodes.length})
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Tracks colony incidents and 2-week post-treatment follow-ups for your registered hives.
            </p>
          </div>

          <button
            type="button"
            disabled={sweepingFollowups}
            onClick={() => void onCheckFollowups()}
            className="h-9 px-3.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0 self-start sm:self-center"
          >
            {sweepingFollowups ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BellRing className="w-3.5 h-3.5" />
            )}
            <span>Run Follow-Up Nudge Sweep</span>
          </button>
        </div>

        {sweepResult && (
          <div className="px-4 py-2.5 bg-sky-50/70 dark:bg-sky-950/25 border-b border-border flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-sky-800 dark:text-sky-300">
              Follow-Up Sweep: {sweepResult.nudged ?? 0} nudged
            </span>
            {sweepResult.checked != null && (
              <span className="text-muted-foreground">Checked: {sweepResult.checked}</span>
            )}
          </div>
        )}

        {episodes.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No colony watchdog episodes recorded yet. Evaluate a scenario above to start per-hive episodic tracking.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {episodes.map((ep) => {
              const verifying = verifyingEpisodeId === ep.id;
              const isVerified = ep.followup_status === 'verified';
              return (
                <div
                  key={ep.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground">{ep.hive_name}</span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase',
                          getSeverityBadgeClass(ep.severity)
                        )}
                      >
                        {ep.severity}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize',
                          getFollowupBadgeClass(ep.followup_status)
                        )}
                      >
                        {ep.followup_status}
                      </span>
                      {ep.episode_type && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/40 text-muted-foreground">
                          {ep.episode_type.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-foreground">{ep.summary}</p>

                    {ep.followup_prompt && (
                      <div className="rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        <strong>Follow-Up Prompt:</strong> {ep.followup_prompt}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span>Logged {formatRelativeTime(ep.created_at) || ep.created_at}</span>
                      {ep.followup_due_at && (
                        <span>
                          Follow-up due {formatRelativeTime(ep.followup_due_at) || ep.followup_due_at}
                        </span>
                      )}
                      {ep.verified_at && (
                        <span>Verified {formatRelativeTime(ep.verified_at)}</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={verifying || isVerified}
                    onClick={() => void onVerifyEpisode(ep.id)}
                    className="h-8 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/80 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {verifying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isVerified ? 'Verified' : 'Mark Verified'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
