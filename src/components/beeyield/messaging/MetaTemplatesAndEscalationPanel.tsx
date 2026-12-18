import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_META_UTILITY_TEMPLATES,
  computeWhatsApp24hWindow,
  type AgronomistEscalation,
  type EscalationSeverity,
  type MetaUtilityTemplate,
} from '@/services/cebaMessagingService';
import { formatRelativeTime } from '@/components/beeyield/messaging/messagingUtils';

export interface MetaTemplatesAndEscalationPanelProps {
  lastInboundAt?: string | null;
  verified: boolean;
  templates: MetaUtilityTemplate[];
  escalations: AgronomistEscalation[];
  loading?: boolean;
  onSendTemplate: (templateName: string, variables: string[]) => Promise<void>;
  onCreateEscalation: (payload: {
    reason: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    hiveName?: string;
  }) => Promise<void>;
  onUpdateEscalation: (
    id: string,
    status: 'in_review' | 'resolved' | 'dismissed'
  ) => Promise<void>;
  onRefresh: () => void;
}

type EscalationFilter = 'all' | 'active' | 'closed';

const SEVERITY_OPTIONS: Array<{
  value: EscalationSeverity;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'low',
    label: 'Low',
    activeClass:
      'bg-stone-900 text-white border-stone-900 dark:bg-stone-200 dark:text-stone-900 dark:border-stone-200',
  },
  {
    value: 'medium',
    label: 'Medium',
    activeClass:
      'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500',
  },
  {
    value: 'high',
    label: 'High',
    activeClass:
      'bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:border-amber-500',
  },
  {
    value: 'critical',
    label: 'Critical',
    activeClass:
      'bg-rose-600 text-white border-rose-600 dark:bg-rose-500 dark:border-rose-500',
  },
];

function getSeverityBadgeClass(severity: string): string {
  switch ((severity || '').toLowerCase()) {
    case 'critical':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60';
    case 'high':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
    case 'medium':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800/70 dark:text-stone-300 dark:border-stone-700';
  }
}

function getStatusBadgeMeta(status: string): { label: string; className: string } {
  switch ((status || '').toLowerCase()) {
    case 'in_review':
      return {
        label: 'In Review',
        className:
          'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
      };
    case 'resolved':
      return {
        label: 'Resolved',
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
      };
    case 'dismissed':
      return {
        label: 'Dismissed',
        className:
          'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800/60 dark:text-stone-400 dark:border-stone-700',
      };
    default:
      return {
        label: 'Open',
        className:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
      };
  }
}

function renderTemplateBodyPreview(
  bodyPreview: string,
  variableLabels: string[],
  variableValues: string[]
): React.ReactNode {
  const parts = bodyPreview.split(/(\{\{\d+\}\})/g);
  return parts.map((part, idx) => {
    const match = /^\{\{(\d+)\}\}$/.exec(part);
    if (!match) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    const varIndex = Number(match[1]) - 1;
    const typedValue = (variableValues[varIndex] || '').trim();
    const label = variableLabels[varIndex] || `Var ${match[1]}`;
    if (typedValue) {
      return (
        <span
          key={idx}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 font-semibold text-[11px]"
        >
          {typedValue}
        </span>
      );
    }
    return (
      <span
        key={idx}
        className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-amber-100/80 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-mono text-[11px]"
      >
        {`{{${match[1]}: ${label}}}`}
      </span>
    );
  });
}

function formatDiagnosticLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function extractMediaDiagnosticPills(
  escalation: AgronomistEscalation
): Array<{ label: string; value: string; tone: 'neutral' | 'emerald' | 'amber' | 'rose' }> {
  const pills: Array<{
    label: string;
    value: string;
    tone: 'neutral' | 'emerald' | 'amber' | 'rose';
  }> = [];

  const rawAnalysis = escalation.media_analysis_json;
  if (!rawAnalysis || typeof rawAnalysis !== 'object') {
    return pills;
  }

  const rawRecord = rawAnalysis as Record<string, unknown>;
  const analysis =
    rawRecord.analysis && typeof rawRecord.analysis === 'object'
      ? (rawRecord.analysis as Record<string, unknown>)
      : rawRecord;
  const fusionObj =
    rawRecord.fusion && typeof rawRecord.fusion === 'object'
      ? (rawRecord.fusion as Record<string, unknown>)
      : analysis.fusion && typeof analysis.fusion === 'object'
        ? (analysis.fusion as Record<string, unknown>)
        : null;

  const pickString = (
    source: Record<string, unknown> | null,
    ...keys: string[]
  ): string | null => {
    if (!source) return null;
    for (const key of keys) {
      const val = source[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
    return null;
  };

  const predictedHealthClass = pickString(analysis, 'predicted_health_class');
  if (predictedHealthClass) {
    const lower = predictedHealthClass.toLowerCase();
    pills.push({
      label: 'Health Class',
      value: formatDiagnosticLabel(predictedHealthClass),
      tone: lower === 'healthy' ? 'emerald' : 'amber',
    });
  } else {
    const finding = pickString(
      analysis,
      'primary_finding',
      'diagnosis',
      'predicted_class',
      'label',
      'acoustic_state',
      'classification'
    );
    if (finding) {
      pills.push({
        label: 'Finding',
        value: formatDiagnosticLabel(finding),
        tone: 'amber',
      });
    }
  }

  const varroaIleRaw = analysis.varroa_ile_pct;
  if (typeof varroaIleRaw === 'number' && Number.isFinite(varroaIleRaw)) {
    pills.push({
      label: 'Varroa ILE',
      value: `${varroaIleRaw.toFixed(2)}%`,
      tone: varroaIleRaw > 3 ? 'rose' : varroaIleRaw >= 2 ? 'amber' : 'emerald',
    });
  } else {
    const varroa = analysis.varroa_count ?? analysis.mites_detected;
    if (typeof varroa === 'number' && Number.isFinite(varroa)) {
      pills.push({
        label: 'Varroa',
        value: String(varroa),
        tone: varroa > 0 ? 'rose' : 'emerald',
      });
    }
  }

  const confidenceRaw = analysis.confidence ?? analysis.score ?? analysis.probability;
  if (typeof confidenceRaw === 'number' && Number.isFinite(confidenceRaw)) {
    const pct = confidenceRaw <= 1 ? Math.round(confidenceRaw * 100) : Math.round(confidenceRaw);
    pills.push({
      label: 'Confidence',
      value: `${pct}%`,
      tone: pct >= 80 ? 'emerald' : 'neutral',
    });
  }

  const fusionStatus = pickString(
    fusionObj,
    'status',
    'alert_code',
    'fused_state',
    'decision',
    'state'
  );
  if (fusionStatus) {
    const upper = fusionStatus.toUpperCase();
    const tone =
      upper.includes('URGENT') || upper.includes('CRITICAL') || upper.includes('ROBBING')
        ? 'rose'
        : upper === 'HEALTHY'
          ? 'emerald'
          : 'amber';
    pills.push({
      label: 'Fusion',
      value: formatDiagnosticLabel(fusionStatus),
      tone,
    });
  }

  const risk = pickString(analysis, 'coloss_tier', 'risk_level', 'risk', 'triage_level');
  if (risk) {
    const lower = risk.toLowerCase();
    const tone =
      lower.includes('tier 3') || lower.includes('crit') || lower.includes('high')
        ? 'rose'
        : lower.includes('tier 2') || lower.includes('mod') || lower.includes('med')
          ? 'amber'
          : 'emerald';
    pills.push({ label: 'Risk', value: risk, tone });
  }

  const queenStatus = pickString(analysis, 'queen_status', 'queen_state');
  if (queenStatus) {
    pills.push({ label: 'Queen', value: formatDiagnosticLabel(queenStatus), tone: 'neutral' });
  }

  const dominantHz = analysis.dominant_hz ?? analysis.peak_frequency_hz;
  if (typeof dominantHz === 'number' && Number.isFinite(dominantHz)) {
    pills.push({
      label: 'Peak Freq',
      value: `${Math.round(dominantHz)} Hz`,
      tone: 'neutral',
    });
  }

  return pills.slice(0, 6);
}

export const MetaTemplatesAndEscalationPanel: React.FC<
  MetaTemplatesAndEscalationPanelProps
> = ({
  lastInboundAt,
  verified,
  templates,
  escalations,
  loading = false,
  onSendTemplate,
  onCreateEscalation,
  onUpdateEscalation,
  onRefresh,
}) => {
  const [clockTick, setClockTick] = useState(0);
  const [variableValuesByTemplate, setVariableValuesByTemplate] = useState<
    Record<string, string[]>
  >({});
  const [sendingTemplateName, setSendingTemplateName] = useState<string | null>(null);
  const [lastSentTemplateName, setLastSentTemplateName] = useState<string | null>(null);

  const [escalationFilter, setEscalationFilter] = useState<EscalationFilter>('all');
  const [hiveNameInput, setHiveNameInput] = useState('');
  const [severityInput, setSeverityInput] = useState<EscalationSeverity>('high');
  const [reasonInput, setReasonInput] = useState('');
  const [creatingEscalation, setCreatingEscalation] = useState(false);
  const [updatingEscalationKey, setUpdatingEscalationKey] = useState<string | null>(null);

  useEffect(() => {
    if (!lastInboundAt) return undefined;
    const timer = window.setInterval(() => {
      setClockTick((prev) => prev + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [lastInboundAt]);

  const windowStatus = useMemo(() => {
    void clockTick;
    return computeWhatsApp24hWindow(lastInboundAt);
  }, [lastInboundAt, clockTick]);

  const displayTemplates = useMemo(
    () => (templates.length > 0 ? templates : DEFAULT_META_UTILITY_TEMPLATES),
    [templates]
  );

  const escalationCounts = useMemo(() => {
    let active = 0;
    let closed = 0;
    for (const esc of escalations) {
      const st = (esc.status || 'open').toLowerCase();
      if (st === 'resolved' || st === 'dismissed') {
        closed += 1;
      } else {
        active += 1;
      }
    }
    return { total: escalations.length, active, closed };
  }, [escalations]);

  const filteredEscalations = useMemo(() => {
    const filtered = escalations.filter((esc) => {
      const st = (esc.status || 'open').toLowerCase();
      const isClosed = st === 'resolved' || st === 'dismissed';
      if (escalationFilter === 'active') return !isClosed;
      if (escalationFilter === 'closed') return isClosed;
      return true;
    });

    return [...filtered].sort((a, b) => {
      const aClosed = a.status === 'resolved' || a.status === 'dismissed' ? 1 : 0;
      const bClosed = b.status === 'resolved' || b.status === 'dismissed' ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [escalations, escalationFilter]);

  const handleVariableChange = (templateName: string, index: number, value: string) => {
    setVariableValuesByTemplate((prev) => {
      const current = [...(prev[templateName] || [])];
      current[index] = value;
      return { ...prev, [templateName]: current };
    });
  };

  const handleSendTemplateClick = async (template: MetaUtilityTemplate) => {
    if (!verified || sendingTemplateName !== null) return;
    const typedVars = variableValuesByTemplate[template.name] || [];
    const resolvedVars = template.variables.map(
      (varLabel, idx) => (typedVars[idx] || '').trim() || varLabel
    );

    setSendingTemplateName(template.name);
    try {
      await onSendTemplate(template.name, resolvedVars);
      setLastSentTemplateName(template.name);
    } finally {
      setSendingTemplateName(null);
    }
  };

  const handleCreateEscalationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = reasonInput.trim();
    if (!reason || creatingEscalation) return;

    setCreatingEscalation(true);
    try {
      await onCreateEscalation({
        reason,
        severity: severityInput,
        hiveName: hiveNameInput.trim() || undefined,
      });
      setReasonInput('');
      setHiveNameInput('');
      setSeverityInput('high');
    } finally {
      setCreatingEscalation(false);
    }
  };

  const handleUpdateStatus = async (
    id: string,
    status: 'in_review' | 'resolved' | 'dismissed'
  ) => {
    const key = `${id}:${status}`;
    if (updatingEscalationKey !== null) return;
    setUpdatingEscalationKey(key);
    try {
      await onUpdateEscalation(id, status);
    } finally {
      setUpdatingEscalationKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: 24-Hour Meta Customer Service Window Banner */}
      <div
        className={cn(
          'rounded-2xl border p-4 sm:p-5 transition-colors',
          windowStatus.open
            ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30'
            : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30'
        )}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border',
                  windowStatus.open
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/60 dark:text-emerald-200 dark:border-emerald-700'
                    : 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/60 dark:text-amber-200 dark:border-amber-700'
                )}
              >
                <span
                  className={cn(
                    'w-2 h-2 rounded-full',
                    windowStatus.open ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  )}
                />
                {windowStatus.open
                  ? '24h Customer Service Window · OPEN'
                  : '24h Customer Service Window · EXPIRED'}
              </span>

              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border',
                  windowStatus.open
                    ? 'bg-white/80 dark:bg-stone-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                    : 'bg-white/80 dark:bg-stone-900/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                )}
              >
                <Clock className="w-3.5 h-3.5" />
                {windowStatus.label}
              </span>

              {verified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/75 dark:bg-stone-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  <ShieldCheck className="w-3 h-3" />
                  WhatsApp Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/75 dark:bg-stone-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                  <AlertTriangle className="w-3 h-3" />
                  Unverified — Preview Only
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed max-w-3xl">
              {windowStatus.open ? (
                <>
                  Free-form CEBA AI replies, Kiswahili/Sheng voice notes, and brood photo
                  diagnostics are active at{' '}
                  <strong className="font-semibold">$0.00 Service rate</strong>
                  {lastInboundAt ? (
                    <>
                      {' '}
                      (last inbound reply{' '}
                      <span className="font-medium">{formatRelativeTime(lastInboundAt)}</span>).
                    </>
                  ) : (
                    '.'
                  )}
                </>
              ) : (
                <>
                  Outside Meta&apos;s 24-hour customer-initiated window, outbound messages must use
                  an approved <strong className="font-semibold">Utility Template</strong>. Every
                  BeeYield template includes{' '}
                  <strong className="font-semibold">Quick Reply buttons</strong> — the moment the
                  beekeeper taps any button, a fresh free 24-hour Service Window re-opens
                  automatically.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <div className="rounded-xl border border-border/80 bg-background/90 px-3.5 py-2.5 space-y-1 min-w-[205px]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Kenya 2026 Meta Rate Card
              </div>
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="text-muted-foreground">Utility Template</span>
                <span className="font-mono font-bold text-foreground">$0.0040</span>
              </div>
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="text-muted-foreground">Service (24h Window)</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  $0.00 Free
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="h-10 px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 2: Meta Utility Template Gallery */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-foreground">
                Meta Utility Template Gallery ({displayTemplates.length})
              </h3>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Pre-approved Utility templates with interactive Quick Reply chips that re-open free
              24-hour CEBA conversations on tap.
            </p>
          </div>
          {!verified && (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              Verify your WhatsApp number in Setup to enable live template dispatch.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displayTemplates.map((template) => {
            const typedVars = variableValuesByTemplate[template.name] || [];
            const isSending = sendingTemplateName === template.name;
            const wasJustSent = lastSentTemplateName === template.name && !isSending;

            return (
              <div
                key={template.name}
                className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-4 hover:border-emerald-300/70 dark:hover:border-emerald-800/70 transition-colors"
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-foreground truncate">
                        {template.title}
                      </h4>
                      <div className="font-mono text-[11px] text-muted-foreground truncate mt-0.5">
                        {template.name}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                        {template.category}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border border-border bg-muted/60 text-foreground">
                        ${template.kenya_rate_usd.toFixed(4)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {template.use_case}
                  </p>

                  {/* WhatsApp Bubble Preview + Quick Reply Chips */}
                  <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5">
                    <div className="text-xs text-foreground leading-relaxed whitespace-pre-wrap">
                      {renderTemplateBodyPreview(
                        template.body_preview,
                        template.variables,
                        typedVars
                      )}
                    </div>

                    {template.quick_reply_buttons.length > 0 && (
                      <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40 space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Quick Reply Chips (Re-opens 24h Window)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {template.quick_reply_buttons.map((btn) => (
                            <span
                              key={btn.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shadow-2xs"
                            >
                              <CornerDownRight className="w-3 h-3 shrink-0 opacity-75" />
                              {btn.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Variable Input Preview */}
                  {template.variables.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-muted-foreground">
                        Template Variables
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {template.variables.map((varLabel, idx) => (
                          <div key={`${template.name}-var-${idx}`} className="space-y-1">
                            <label
                              htmlFor={`tpl-${template.name}-${idx}`}
                              className="block text-[10px] font-mono text-muted-foreground truncate"
                            >
                              {`{{${idx + 1}}} ${varLabel}`}
                            </label>
                            <input
                              id={`tpl-${template.name}-${idx}`}
                              type="text"
                              value={typedVars[idx] || ''}
                              onChange={(e) =>
                                handleVariableChange(template.name, idx, e.target.value)
                              }
                              placeholder={varLabel}
                              className="w-full h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Footer */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground">
                    {wasJustSent ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        Template dispatched
                      </span>
                    ) : windowStatus.requiresTemplate ? (
                      'Recommended while 24h window is closed'
                    ) : (
                      'Ready for 1-tap WhatsApp dispatch'
                    )}
                  </span>

                  <button
                    type="button"
                    disabled={!verified || sendingTemplateName !== null}
                    onClick={() => void handleSendTemplateClick(template)}
                    className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    {isSending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{verified ? 'Send Template' : 'Verify to Send'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Human Agronomist Escalation Queue */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Stethoscope className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h3 className="text-sm font-bold text-foreground">
                Human Agronomist Escalation Queue
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60">
                {escalationCounts.active} Active
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-muted text-muted-foreground border border-border">
                {escalationCounts.closed} Closed
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Escalate high-risk brood, pest, or acoustic anomalies from WhatsApp CEBA directly to a
              human beekeeping agronomist for triage.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${escalationCounts.total})` },
                { id: 'active', label: `Active (${escalationCounts.active})` },
                { id: 'closed', label: `Closed (${escalationCounts.closed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEscalationFilter(tab.id)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                  escalationFilter === tab.id
                    ? 'bg-stone-900 text-white border-stone-900 dark:bg-emerald-600 dark:border-emerald-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Escalate Form */}
        <form
          onSubmit={(e) => void handleCreateEscalationSubmit(e)}
          className="rounded-xl border border-border bg-muted/30 p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Quick Escalate Case</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 space-y-1">
              <label
                htmlFor="esc-hive-name"
                className="block text-[11px] font-semibold text-muted-foreground"
              >
                Hive / Apiary (optional)
              </label>
              <input
                id="esc-hive-name"
                type="text"
                value={hiveNameInput}
                onChange={(e) => setHiveNameInput(e.target.value)}
                placeholder="e.g. HIVE-04 · Rift Valley Yard"
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="md:col-span-8 space-y-1">
              <span className="block text-[11px] font-semibold text-muted-foreground">
                Severity
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {SEVERITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSeverityInput(opt.value)}
                    className={cn(
                      'h-9 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                      severityInput === opt.value
                        ? opt.activeClass
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder="Describe the colony symptom, pest observation, or photo/audio concern to escalate..."
              className="flex-1 h-10 px-3 rounded-xl border border-border bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <button
              type="submit"
              disabled={!reasonInput.trim() || creatingEscalation}
              className="h-10 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              {creatingEscalation ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>Escalate Case</span>
            </button>
          </div>
        </form>

        {/* Escalation Queue List */}
        {loading && escalations.length === 0 ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-xs">Loading agronomist escalations...</span>
          </div>
        ) : filteredEscalations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-8 px-4 text-center space-y-1.5">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
            <p className="text-sm font-semibold text-foreground">
              {escalationFilter === 'all'
                ? 'No agronomist escalations yet'
                : `No ${escalationFilter} escalations`}
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              High-risk brood photos, queenless audio alerts, or manual farmer escalations will
              appear here with diagnostic pills and 1-tap review actions.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEscalations.map((esc) => {
              const statusMeta = getStatusBadgeMeta(esc.status);
              const mediaPills = extractMediaDiagnosticPills(esc);
              const normalizedStatus = (esc.status || 'open').toLowerCase();
              const isRowBusy =
                updatingEscalationKey !== null &&
                updatingEscalationKey.startsWith(`${esc.id}:`);

              return (
                <div
                  key={esc.id}
                  className="rounded-xl border border-border bg-background p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border',
                            getSeverityBadgeClass(esc.severity)
                          )}
                        >
                          {esc.severity}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                            statusMeta.className
                          )}
                        >
                          {statusMeta.label}
                        </span>
                        {esc.hive_name && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-muted text-foreground border border-border">
                            {esc.hive_name}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium uppercase bg-muted/60 text-muted-foreground border border-border">
                          {esc.channel}
                        </span>
                        {esc.media_type && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                            {esc.media_type === 'audio' ? (
                              <Mic className="w-3 h-3" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            {esc.media_type}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-semibold text-foreground leading-snug">
                        {esc.reason}
                      </p>
                    </div>

                    <div className="text-[11px] text-muted-foreground shrink-0">
                      {formatRelativeTime(esc.created_at) || esc.created_at}
                      {esc.resolved_at && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                          Resolved {formatRelativeTime(esc.resolved_at)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* AI Summary */}
                  {esc.ai_summary && (
                    <div className="rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-xs text-muted-foreground flex items-start gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{esc.ai_summary}</span>
                    </div>
                  )}

                  {/* Media Diagnostic Summary Pills */}
                  {mediaPills.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {mediaPills.map((pill) => (
                        <span
                          key={`${esc.id}-${pill.label}`}
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border',
                            pill.tone === 'rose' &&
                              'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
                            pill.tone === 'amber' &&
                              'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
                            pill.tone === 'emerald' &&
                              'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
                            pill.tone === 'neutral' &&
                              'bg-muted/60 text-foreground border-border'
                          )}
                        >
                          <span className="text-muted-foreground">{pill.label}:</span>
                          <span className="font-semibold">{pill.value}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Agronomist Notes */}
                  {esc.agronomist_notes && (
                    <div className="text-xs text-foreground/85 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 rounded-lg px-3 py-2">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        Agronomist Note:{' '}
                      </span>
                      {esc.agronomist_notes}
                    </div>
                  )}

                  {/* 1-Tap Triage Action Buttons */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/60">
                    <button
                      type="button"
                      disabled={normalizedStatus === 'in_review' || isRowBusy}
                      onClick={() => void handleUpdateStatus(esc.id, 'in_review')}
                      className="h-8 px-3 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      {updatingEscalationKey === `${esc.id}:in_review` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>Mark In Review</span>
                    </button>

                    <button
                      type="button"
                      disabled={normalizedStatus === 'resolved' || isRowBusy}
                      onClick={() => void handleUpdateStatus(esc.id, 'resolved')}
                      className="h-8 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      {updatingEscalationKey === `${esc.id}:resolved` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Resolve</span>
                    </button>

                    <button
                      type="button"
                      disabled={normalizedStatus === 'dismissed' || isRowBusy}
                      onClick={() => void handleUpdateStatus(esc.id, 'dismissed')}
                      className="h-8 px-3 rounded-lg border border-border bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      {updatingEscalationKey === `${esc.id}:dismissed` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      <span>Dismiss</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default MetaTemplatesAndEscalationPanel;
