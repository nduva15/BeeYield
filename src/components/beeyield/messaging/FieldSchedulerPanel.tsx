import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Droplets,
  Flower2,
  Loader2,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { CHANNEL_META, formatRelativeTime } from '@/components/beeyield/messaging/messagingUtils';

export type SchedulerChannel = 'whatsapp' | 'sms' | 'telegram' | 'imessage';

export type ScheduledJobStatus = 'pending' | 'dispatched' | 'completed' | 'cancelled' | string;

export type PollinationCropType = 'avocado' | 'macadamia' | 'coffee' | 'sunflower' | 'melons';

export interface ScheduledJob {
  id: string;
  title: string;
  job_type?: string;
  hive_name?: string | null;
  farm_block?: string | null;
  due_at: string;
  channel?: SchedulerChannel | string;
  status: ScheduledJobStatus;
  notes?: string | null;
  created_at?: string;
  dispatched_at?: string | null;
  completed_at?: string | null;
}

export interface VoiceExtractedFeedingLog {
  hive_name?: string | null;
  feed_type?: string;
  amount?: string | null;
  notes?: string | null;
}

export interface VoiceExtractedObservation {
  hive_name?: string | null;
  observation?: string;
  severity?: string;
  queen_cells_count?: number | null;
}

export interface VoiceToLogResult {
  utterance?: string;
  language?: string;
  feeding_logs: VoiceExtractedFeedingLog[];
  observations: VoiceExtractedObservation[];
  created_job?: ScheduledJob | null;
  created_jobs?: ScheduledJob[];
  reply?: string;
  sensors_connected?: boolean;
}

export interface PollinationPlanInput {
  farm_block: string;
  crop_type: PollinationCropType;
  bloom_start_date: string;
  bloom_end_date: string;
  hive_count: number;
  spray_scheduled_at?: string;
  spray_chemical?: string;
}

export interface PollinationPlanResult {
  farm_block: string;
  crop_type: string;
  scheduled_jobs: ScheduledJob[];
  summary?: string;
}

export interface MorningChecklistItem {
  id?: string;
  title: string;
  hive_name?: string | null;
  farm_block?: string | null;
  priority?: 'high' | 'medium' | 'low' | string;
  due_time?: string | null;
  detail?: string | null;
  completed?: boolean;
}

export interface MorningChecklistGroup {
  group_name: string;
  items: MorningChecklistItem[];
}

export interface MorningChecklistResponse {
  generated_at?: string;
  summary_text?: string;
  groups: MorningChecklistGroup[];
  sensors_connected?: boolean;
}

export interface DispatchDueJobsResult {
  evaluated?: number;
  dispatched?: number;
  jobs?: ScheduledJob[];
  sensors_connected?: boolean;
}

export interface FieldSchedulerPanelProps {
  jobs: ScheduledJob[];
  checklist: MorningChecklistResponse | null;
  apiaries?: Array<{ id?: string; name?: string | null }>;
  hives?: Array<{ id?: string; hive_code?: string | null; name?: string | null; nickname?: string | null }>;
  voiceResult?: VoiceToLogResult | null;
  pollinationResult?: PollinationPlanResult | null;
  dispatchResult?: DispatchDueJobsResult | null;
  submittingVoice?: boolean;
  creatingPollination?: boolean;
  refreshingChecklist?: boolean;
  dispatchingDue?: boolean;
  mutatingJobId?: string | null;
  onVoiceToLog: (
    utterance: string,
    channel: SchedulerChannel
  ) => Promise<VoiceToLogResult | boolean | void>;
  onCreatePollinationPlan: (
    plan: PollinationPlanInput
  ) => Promise<PollinationPlanResult | boolean | void>;
  onRefreshChecklist: () => Promise<void>;
  onDispatchDueJobs: () => Promise<void>;
  onCompleteJob: (jobId: string) => Promise<void>;
  onDeleteJob: (jobId: string) => Promise<void>;
}

interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionResultAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const VOICE_EXAMPLES: { label: string; text: string }[] = [
  {
    label: 'EN: Feeding + Queen Check',
    text: 'Fed primary hive sugar syrup and observed queen cells—remind me to re-check on Thursday at 6 AM',
  },
  {
    label: 'SW: Kulisha + Kukagua Malkia',
    text: 'Nimelisha mzinga sharubati ya sukari na nimeona seli za malkia—nikumbushe kukagua Alhamisi saa 12 asubuhi',
  },
];

const CROP_OPTIONS: { value: PollinationCropType; label: string }[] = [
  { value: 'avocado', label: 'Avocado (Hass / Fuerte)' },
  { value: 'macadamia', label: 'Macadamia' },
  { value: 'coffee', label: 'Coffee (Arabica / Robusta)' },
  { value: 'sunflower', label: 'Sunflower' },
  { value: 'melons', label: 'Melons / Cucurbits' },
];

const CANONICAL_CHECKLIST_GROUPS = [
  'Frames to Check',
  'Feeding & Water',
  'Pollination & Spray Safety',
  'Supers & Follow-Ups',
] as const;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getJobStatusBadgeClass(status: ScheduledJobStatus): string {
  switch (status.toLowerCase()) {
    case 'completed':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
    case 'dispatched':
      return 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60';
    case 'cancelled':
      return 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700';
    default:
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
  }
}

function formatDueAt(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const FieldSchedulerPanel: React.FC<FieldSchedulerPanelProps> = ({
  jobs,
  checklist,
  apiaries = [],
  hives = [],
  voiceResult,
  pollinationResult,
  dispatchResult,
  submittingVoice = false,
  creatingPollination = false,
  refreshingChecklist = false,
  dispatchingDue = false,
  mutatingJobId = null,
  onVoiceToLog,
  onCreatePollinationPlan,
  onRefreshChecklist,
  onDispatchDueJobs,
  onCompleteJob,
  onDeleteJob,
}) => {
  // Voice-to-Log state
  const [utterance, setUtterance] = useState('');
  const [voiceChannel, setVoiceChannel] = useState<SchedulerChannel>('whatsapp');
  const [isListening, setIsListening] = useState(false);
  const [localVoiceResult, setLocalVoiceResult] = useState<VoiceToLogResult | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  // Pollination & Spray Safety state (sourced from real user apiaries/hives when available)
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const twoWeeksIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  }, []);
  const [farmBlock, setFarmBlock] = useState(() => String(apiaries[0]?.name || '').trim());
  const [cropType, setCropType] = useState<PollinationCropType>('avocado');
  const [bloomStartDate, setBloomStartDate] = useState(todayIso);
  const [bloomEndDate, setBloomEndDate] = useState(twoWeeksIso);
  const [hiveCount, setHiveCount] = useState(() => (hives.length > 0 ? String(hives.length) : ''));
  const [sprayScheduledAt, setSprayScheduledAt] = useState('');
  const [sprayChemical, setSprayChemical] = useState('');
  const [localPollinationResult, setLocalPollinationResult] =
    useState<PollinationPlanResult | null>(null);

  // Checklist copy state
  const [copiedChecklist, setCopiedChecklist] = useState(false);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const effectiveVoiceResult = voiceResult ?? localVoiceResult;
  const effectivePollinationResult = pollinationResult ?? localPollinationResult;

  const toggleSpeechCapture = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.info('Voice dictation is not supported in this browser; type or paste your field note.');
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-KE';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const transcripts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            transcripts.push(item[0].transcript);
          }
        }
        const combined = transcripts.join(' ').trim();
        if (combined) {
          setUtterance(combined);
        }
      };
      recognition.onerror = () => {
        setIsListening(false);
        toast.error('Microphone capture interrupted. You can continue typing your field log.');
      };
      recognition.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      toast.error('Unable to start browser speech recognition.');
    }
  };

  const handleVoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = utterance.trim();
    if (!trimmed || submittingVoice) return;
    const res = await onVoiceToLog(trimmed, voiceChannel);
    if (res && typeof res === 'object') {
      setLocalVoiceResult(res);
      setUtterance('');
    } else if (res === true) {
      setUtterance('');
    }
  };

  const handlePollinationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmBlock.trim() || !bloomStartDate || !bloomEndDate || creatingPollination) return;
    const parsedHives = Math.max(1, Number.parseInt(hiveCount, 10) || 1);
    const payload: PollinationPlanInput = {
      farm_block: farmBlock.trim(),
      crop_type: cropType,
      bloom_start_date: bloomStartDate,
      bloom_end_date: bloomEndDate,
      hive_count: parsedHives,
      spray_scheduled_at: sprayScheduledAt.trim() || undefined,
      spray_chemical: sprayChemical.trim() || undefined,
    };
    const res = await onCreatePollinationPlan(payload);
    if (res && typeof res === 'object') {
      setLocalPollinationResult(res);
    }
  };

  const normalizedChecklistGroups = useMemo(() => {
    const incoming = checklist?.groups ?? [];
    const byName = new Map<string, MorningChecklistGroup>();
    for (const grp of incoming) {
      byName.set(grp.group_name.toLowerCase(), grp);
    }

    const ordered: MorningChecklistGroup[] = CANONICAL_CHECKLIST_GROUPS.map((name) => {
      const found = byName.get(name.toLowerCase());
      return found ?? { group_name: name, items: [] };
    });

    // Include any extra backend groups not in canonical list
    for (const grp of incoming) {
      const exists = CANONICAL_CHECKLIST_GROUPS.some(
        (c) => c.toLowerCase() === grp.group_name.toLowerCase()
      );
      if (!exists) {
        ordered.push(grp);
      }
    }
    return ordered;
  }, [checklist]);

  const handleCopyChecklist = async () => {
    const lines: string[] = ['BeeYield Morning Field Prep Checklist'];
    if (checklist?.generated_at) {
      lines.push(`Generated: ${formatDueAt(checklist.generated_at)}`);
    }
    for (const grp of normalizedChecklistGroups) {
      lines.push('');
      lines.push(`[${grp.group_name}]`);
      if (grp.items.length === 0) {
        lines.push('  - None scheduled');
      } else {
        for (const item of grp.items) {
          const scope = [item.hive_name, item.farm_block].filter(Boolean).join(' · ');
          const timePart = item.due_time ? ` (${item.due_time})` : '';
          lines.push(`  - ${item.title}${scope ? ` [${scope}]` : ''}${timePart}`);
        }
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedChecklist(true);
      toast.success('Morning field checklist copied to clipboard');
      setTimeout(() => setCopiedChecklist(false), 2000);
    } catch {
      toast.error('Unable to copy checklist');
    }
  };

  const createdJobsFromVoice = useMemo(() => {
    if (!effectiveVoiceResult) return [];
    const list: ScheduledJob[] = [];
    if (effectiveVoiceResult.created_job) list.push(effectiveVoiceResult.created_job);
    if (effectiveVoiceResult.created_jobs) {
      for (const j of effectiveVoiceResult.created_jobs) {
        if (!list.some((existing) => existing.id === j.id)) {
          list.push(j);
        }
      }
    }
    return list;
  }, [effectiveVoiceResult]);

  return (
    <div className="space-y-5">
      {/* 1. Voice-to-Log Composer */}
      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/60 via-card to-card dark:from-emerald-950/25 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <Mic className="w-4 h-4 text-amber-500" />
              <span>Pillar 3 · Voice-to-Log &amp; Field Scheduler</span>
            </div>
            <h2 className="text-base font-bold text-foreground">
              Hands-Free Field Note &amp; Reminder Composer
            </h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              Speak or type natural English or Kiswahili updates in the apiary—CEBA extracts feeding logs, queen-cell observations, and schedules follow-up reminders automatically.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select
              value={voiceChannel}
              onValueChange={(v) => setVoiceChannel(v as SchedulerChannel)}
            >
              <SelectTrigger className="h-9 w-[150px] rounded-xl text-xs bg-background">
                <SelectValue placeholder="Channel" />
              </SelectTrigger>
              <SelectContent>
                {(['whatsapp', 'sms', 'telegram'] as SchedulerChannel[]).map((ch) => (
                  <SelectItem key={ch} value={ch} className="text-xs">
                    {CHANNEL_META[ch].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <form onSubmit={handleVoiceSubmit} className="space-y-3">
          <div className="relative">
            <textarea
              rows={3}
              value={utterance}
              onChange={(e) => setUtterance(e.target.value)}
              placeholder='Speak or type a field observation and reminder...'
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 pr-12 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-y"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleSpeechCapture}
                title={isListening ? 'Stop voice dictation' : 'Dictate field note'}
                className={cn(
                  'absolute right-2.5 bottom-2.5 w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer',
                  isListening
                    ? 'bg-red-500 text-white border-red-600 animate-pulse'
                    : 'bg-muted/70 hover:bg-muted text-foreground border-border'
                )}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {VOICE_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => setUtterance(ex.text)}
                  className="px-2.5 py-1 rounded-full border border-border bg-muted/40 hover:bg-muted text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  {ex.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={submittingVoice || !utterance.trim()}
              className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {submittingVoice ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Extract Log &amp; Schedule</span>
            </button>
          </div>
        </form>

        {effectiveVoiceResult && (
          <div className="rounded-xl border border-border bg-card/95 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Extracted Structured Field Actions</span>
              </div>
              {effectiveVoiceResult.language && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/50 text-muted-foreground uppercase">
                  Lang: {effectiveVoiceResult.language}
                </span>
              )}
            </div>

            {effectiveVoiceResult.reply && (
              <p className="text-xs text-foreground bg-muted/40 rounded-lg p-2.5 border border-border">
                {effectiveVoiceResult.reply}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Feeding Logs */}
              <div className="rounded-lg border border-border bg-background/70 p-3 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-amber-500" />
                  <span>Feeding Logs ({effectiveVoiceResult.feeding_logs?.length || 0})</span>
                </p>
                {effectiveVoiceResult.feeding_logs?.length ? (
                  <ul className="space-y-1 text-xs">
                    {effectiveVoiceResult.feeding_logs.map((f, idx) => (
                      <li key={idx} className="text-foreground">
                        <strong>{f.hive_name || 'Apiary'}</strong>: {f.feed_type || 'Feeding'}
                        {f.amount ? ` (${f.amount})` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No feeding event detected.</p>
                )}
              </div>

              {/* Observations */}
              <div className="rounded-lg border border-border bg-background/70 p-3 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Observations ({effectiveVoiceResult.observations?.length || 0})</span>
                </p>
                {effectiveVoiceResult.observations?.length ? (
                  <ul className="space-y-1 text-xs">
                    {effectiveVoiceResult.observations.map((obs, idx) => (
                      <li key={idx} className="text-foreground">
                        <strong>{obs.hive_name || 'Hive'}</strong>: {obs.observation}
                        {obs.queen_cells_count != null
                          ? ` (${obs.queen_cells_count} queen cells)`
                          : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No brood observation extracted.</p>
                )}
              </div>

              {/* Created Reminders */}
              <div className="rounded-lg border border-border bg-background/70 p-3 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5 text-sky-600" />
                  <span>Created Reminders ({createdJobsFromVoice.length})</span>
                </p>
                {createdJobsFromVoice.length ? (
                  <ul className="space-y-1 text-xs">
                    {createdJobsFromVoice.map((job) => (
                      <li key={job.id} className="text-foreground">
                        <span className="font-semibold">{job.title}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          Due: {formatDueAt(job.due_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No follow-up reminder scheduled.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Pollination & Spray Safety Coordinator */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Flower2 className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-foreground">
              Pollination &amp; Spray Safety Coordinator
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Schedule pre-bloom hive placement, mid-bloom pollination checks, and automatic 12-hour + 2-hour advance chemical spray warnings.
          </p>
        </div>

        <form onSubmit={handlePollinationSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Farm Block</span>
            <input
              type="text"
              value={farmBlock}
              onChange={(e) => setFarmBlock(e.target.value)}
              placeholder="Apiary or farm block"
              required
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Crop Type</span>
            <Select
              value={cropType}
              onValueChange={(v) => setCropType(v as PollinationCropType)}
            >
              <SelectTrigger className="h-9 rounded-xl text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CROP_OPTIONS.map((c) => (
                  <SelectItem key={c.value} value={c.value} className="text-xs">
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Bloom Start Date</span>
            <input
              type="date"
              value={bloomStartDate}
              onChange={(e) => setBloomStartDate(e.target.value)}
              required
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Bloom End Date</span>
            <input
              type="date"
              value={bloomEndDate}
              onChange={(e) => setBloomEndDate(e.target.value)}
              required
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Hive Count</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={hiveCount}
              onChange={(e) => setHiveCount(e.target.value)}
              required
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Planned Spray Time (optional)
            </span>
            <input
              type="datetime-local"
              value={sprayScheduledAt}
              onChange={(e) => setSprayScheduledAt(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Spray Chemical (optional)
            </span>
            <input
              type="text"
              value={sprayChemical}
              onChange={(e) => setSprayChemical(e.target.value)}
              placeholder="e.g. Copper fungicide"
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={creatingPollination || !farmBlock.trim()}
              className="w-full h-9 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {creatingPollination ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CalendarClock className="w-3.5 h-3.5" />
              )}
              <span>Schedule Pollination Plan</span>
            </button>
          </div>
        </form>

        {effectivePollinationResult && (
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-800 dark:text-emerald-300">
                Pollination Plan Active: {effectivePollinationResult.farm_block} ·{' '}
                {effectivePollinationResult.crop_type}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold">
                {effectivePollinationResult.scheduled_jobs.length} milestones scheduled
              </span>
            </div>
            {effectivePollinationResult.summary && (
              <p className="text-xs text-muted-foreground">{effectivePollinationResult.summary}</p>
            )}
          </div>
        )}
      </div>

      {/* 3. Morning Field Prep Checklist */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-foreground">Morning Field Prep Checklist</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Daily inspection priorities grouped by apiary workflow for morning crew handoffs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshingChecklist}
              onClick={() => void onRefreshChecklist()}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshingChecklist && 'animate-spin')} />
              <span>Refresh Checklist</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyChecklist()}
              className="h-8 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-100/80 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedChecklist ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedChecklist ? 'Copied' : 'Copy Checklist'}</span>
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {normalizedChecklistGroups.map((group) => (
            <div
              key={group.group_name}
              className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">{group.group_name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/50 text-muted-foreground">
                  {group.items.length}
                </span>
              </div>

              {group.items.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No open items in {group.group_name.toLowerCase()} today.
                </p>
              ) : (
                <ul className="space-y-2">
                  {group.items.map((item, idx) => (
                    <li
                      key={item.id || `${group.group_name}-${idx}`}
                      className="rounded-lg border border-border/80 bg-card p-2.5 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{item.title}</span>
                        {item.priority && (
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0',
                              item.priority === 'high'
                                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            )}
                          >
                            {item.priority}
                          </span>
                        )}
                      </div>
                      {(item.hive_name || item.farm_block || item.due_time || item.detail) && (
                        <p className="text-[11px] text-muted-foreground">
                          {[item.hive_name, item.farm_block, item.due_time, item.detail]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 4. Scheduled Jobs Queue */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Scheduled Jobs Queue ({jobs.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Upcoming voice reminders, pollination placements, and advance spray-safety dispatches.
            </p>
          </div>

          <button
            type="button"
            disabled={dispatchingDue}
            onClick={() => void onDispatchDueJobs()}
            className="h-9 px-3.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0 self-start sm:self-center"
          >
            {dispatchingDue ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>Dispatch Due Now</span>
          </button>
        </div>

        {dispatchResult && (
          <div className="px-4 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/25 border-b border-border flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-emerald-800 dark:text-emerald-300">
              Dispatch Sweep: {dispatchResult.dispatched ?? 0} sent
            </span>
            {dispatchResult.evaluated != null && (
              <span className="text-muted-foreground">
                Evaluated: {dispatchResult.evaluated}
              </span>
            )}
          </div>
        )}

        {jobs.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No scheduled field jobs yet. Dictate a voice note or create a pollination plan above.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {jobs.map((job) => {
              const busy = mutatingJobId === job.id;
              const isCompleted = job.status === 'completed';
              return (
                <div
                  key={job.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground">{job.title}</span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize',
                          getJobStatusBadgeClass(job.status)
                        )}
                      >
                        {job.status}
                      </span>
                      {job.job_type && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/40 text-muted-foreground">
                          {job.job_type.replace(/_/g, ' ')}
                        </span>
                      )}
                      {job.channel && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-background text-muted-foreground">
                          {job.channel}
                        </span>
                      )}
                    </div>

                    {job.notes && <p className="text-xs text-muted-foreground">{job.notes}</p>}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Due {formatDueAt(job.due_at)}
                      </span>
                      {job.hive_name && <span>Hive: {job.hive_name}</span>}
                      {job.farm_block && <span>Block: {job.farm_block}</span>}
                      {job.dispatched_at && (
                        <span>Dispatched {formatRelativeTime(job.dispatched_at)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy || isCompleted}
                      onClick={() => void onCompleteJob(job.id)}
                      className="h-8 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/80 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isCompleted ? 'Completed' : 'Complete'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteJob(job.id)}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30 hover:bg-red-100/70 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                      title="Delete scheduled job"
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
