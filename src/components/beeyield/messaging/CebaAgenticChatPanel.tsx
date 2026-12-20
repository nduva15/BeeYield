import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { deferInputTask, yieldToNextPaint } from '@/lib/yieldToMain';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Bot,
  Camera,
  Check,
  CheckCheck,
  Clock,
  CornerDownRight,
  Cpu,
  FileAudio,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Mic,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Stethoscope,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { cn } from '@/lib/utils';
import {
  computeWhatsApp24hWindow,
  type AgentToolExecutionResult,
  type ChannelBinding,
  type EscalationSeverity,
  type MessagingChannel,
  type UnifiedMessage,
} from '@/services/cebaMessagingService';
import {
  CHANNEL_META,
  formatMessageTime,
  getCategoryLabel,
  renderMessagingFormattedText,
} from '@/components/beeyield/messaging/messagingUtils';

const MAX_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB limit matching backend media pipeline

const QUICK_PROMPTS: { label: string; prompt: string; kind: 'qa' | 'agent' }[] = [
  {
    label: 'Create task: Inspect hives tomorrow',
    prompt: 'Create task: Inspect hives tomorrow',
    kind: 'agent',
  },
  {
    label: 'Add note: Acacia bloom started',
    prompt: 'Add note: Acacia bloom started',
    kind: 'agent',
  },
  {
    label: 'Remember I prefer Kiswahili',
    prompt: 'Remember that I prefer Kiswahili',
    kind: 'agent',
  },
  {
    label: 'Create rule: alert if wind > 25 km/h',
    prompt: 'Create recipe: alert me if wind > 25 km/h',
    kind: 'agent',
  },
  {
    label: "Today's hourly data points report",
    prompt: "Today's hourly data points report",
    kind: 'qa',
  },
  {
    label: 'Can my bees fly right now?',
    prompt: 'Can my bees fly right now?',
    kind: 'qa',
  },
  {
    label: 'Varroa & hive health checklist',
    prompt: 'Varroa & hive health checklist',
    kind: 'qa',
  },
  {
    label: 'Ripoti ya leo kwa Kiswahili',
    prompt: 'Ripoti ya leo kwa Kiswahili',
    kind: 'qa',
  },
  {
    label: 'Log harvest 12 kg Acacia',
    prompt: 'Log harvest 12 kg Acacia moisture 17.5%',
    kind: 'agent',
  },
  {
    label: 'Andika ukaguzi (Kiswahili)',
    prompt: 'Andika ukaguzi wa mzinga HIVE-01: afya njema',
    kind: 'agent',
  },
];

interface AttachedMediaDraft {
  mediaType: 'image' | 'audio' | 'document';
  mediaBase64: string;
  mimeType: string;
  filename: string;
  sizeBytes: number;
  previewUrl?: string;
}

const DOC_EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const AUDIO_EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  m4a: 'audio/mp4',
  webm: 'audio/webm',
  aac: 'audio/aac',
  amr: 'audio/amr',
};

const IMAGE_EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
};

function inferUploadMimeAndType(
  file: File,
  preferredType?: 'image' | 'audio' | 'document'
): { mediaType: 'image' | 'audio' | 'document'; mimeType: string } | null {
  const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
  const ext = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() || '' : '';

  if (rawMime.startsWith('image/') || ext in IMAGE_EXTENSION_MIME_MAP) {
    if (preferredType && preferredType !== 'image') return null;
    return { mediaType: 'image', mimeType: rawMime || IMAGE_EXTENSION_MIME_MAP[ext] || 'image/jpeg' };
  }
  if (rawMime.startsWith('audio/') || ext in AUDIO_EXTENSION_MIME_MAP) {
    if (preferredType && preferredType !== 'audio') return null;
    return { mediaType: 'audio', mimeType: rawMime || AUDIO_EXTENSION_MIME_MAP[ext] || 'audio/mpeg' };
  }
  const docMimes = new Set(Object.values(DOC_EXTENSION_MIME_MAP));
  if (docMimes.has(rawMime) || ext in DOC_EXTENSION_MIME_MAP) {
    if (preferredType && preferredType !== 'document') return null;
    return {
      mediaType: 'document',
      mimeType: docMimes.has(rawMime) ? rawMime : DOC_EXTENSION_MIME_MAP[ext] || 'application/pdf',
    };
  }
  return null;
}

const BUTTON_ID_COMMAND_MAP: Record<string, string> = {
  cmd_brief: 'BRIEF',
  cmd_status: 'STATUS',
  cmd_confirm: '1',
  cmd_false: '2',
  cmd_help: 'HELP',
};

function resolveButtonPrompt(btn: { id: string; title: string }): string {
  return BUTTON_ID_COMMAND_MAP[btn.id] || btn.title || btn.id;
}

function getMessageQuickButtons(
  msg: ChatPreviewMessage
): Array<{ id: string; title: string }> {
  const raw =
    msg.buttons ??
    (Array.isArray(msg.metadata?.buttons) ? msg.metadata.buttons : undefined);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is { id: string; title: string } =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { title?: unknown }).title === 'string'
  );
}

const SUPPORTED_COMMANDS: { cmd: string; desc: string }[] = [
  { cmd: 'BRIEF', desc: 'Instant daily colony & weather briefing' },
  { cmd: 'STATUS', desc: 'Live apiary, hive & flight window check' },
  { cmd: '1 / 2', desc: 'Confirm (1) or mark false alarm (2) on alerts' },
  { cmd: 'STOP', desc: 'Pause outbound messages on this channel' },
  { cmd: 'START', desc: 'Resume outbound alerts & briefings' },
];

const AGENTIC_EXAMPLES: { action: string; example: string }[] = [
  { action: 'log_inspection', example: 'Log inspection for HIVE-01: healthy, queen seen, 0 varroa' },
  { action: 'create_task', example: 'Remind me tomorrow to check brood frames' },
  { action: 'add_note', example: 'Add note: Shade nets installed at main yard' },
  { action: 'manage_recipe', example: 'Create recipe: alert me on WhatsApp/Telegram if wind > 25 km/h' },
  { action: 'manage_memory', example: 'Remember my yard uses 10-frame Langstroth hives' },
];

export interface CebaMediaSendInput {
  mediaType: 'image' | 'audio' | 'document';
  mediaBase64: string;
  mimeType: string;
  filename?: string;
  hiveName?: string;
  caption?: string;
  deliverToChannel: boolean;
}

export interface CebaDiagnosticEscalationInput {
  reason: string;
  severity: EscalationSeverity;
  hiveName?: string;
  aiSummary?: string;
  mediaType?: string;
}

export interface ChatPreviewMessage extends UnifiedMessage {
  toolResult?: AgentToolExecutionResult | null;
  quick_reply_buttons?: Array<{ id: string; title: string }>;
  fusion?: Record<string, unknown> | null;
  escalated?: boolean;
  escalation_id?: string | null;
  buttons?: Array<{ id: string; title: string }>;
  imageAnalyzed?: boolean;
  attachmentPreviewUrl?: string;
}

export interface CebaAgenticChatPanelProps {
  selectedChannel: MessagingChannel;
  onSelectChannel: (channel: MessagingChannel) => void;
  bindingsByChannel: Record<MessagingChannel, ChannelBinding>;
  messages: UnifiedMessage[];
  previewMessages: ChatPreviewMessage[];
  askingCeba: boolean;
  sensorsConnected: boolean;
  lastInboundAt?: string | null;
  sendingMedia?: boolean;
  onRefreshMessages: () => Promise<void>;
  onSendCebaPrompt: (
    prompt: string,
    options: {
      deliver: boolean;
      executeTools: boolean;
      imageBase64?: string;
      imageType?: string;
      attachmentPreviewUrl?: string;
    }
  ) => Promise<void>;
  onSendMedia?: (payload: CebaMediaSendInput) => Promise<void>;
  onEscalateDiagnostic?: (payload: CebaDiagnosticEscalationInput) => Promise<void>;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read media file'));
    reader.readAsDataURL(blob);
  });
}

function formatSnakeLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatRecordingTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readStringField(
  obj: Record<string, unknown> | null | undefined,
  ...keys: string[]
): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function readNumberField(
  obj: Record<string, unknown> | null | undefined,
  ...keys: string[]
): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function unwrapMediaAnalysis(msg: ChatPreviewMessage): {
  analysis: Record<string, unknown> | null;
  fusionObj: Record<string, unknown> | null;
} {
  const rawAnalysis =
    msg.media_analysis_json && typeof msg.media_analysis_json === 'object'
      ? (msg.media_analysis_json as Record<string, unknown>)
      : null;
  const nestedAnalysis =
    rawAnalysis?.analysis && typeof rawAnalysis.analysis === 'object'
      ? (rawAnalysis.analysis as Record<string, unknown>)
      : null;
  const analysis = nestedAnalysis ?? rawAnalysis;
  const fusionObj =
    (msg.fusion && typeof msg.fusion === 'object'
      ? (msg.fusion as Record<string, unknown>)
      : null) ||
    (rawAnalysis?.fusion && typeof rawAnalysis.fusion === 'object'
      ? (rawAnalysis.fusion as Record<string, unknown>)
      : null) ||
    (analysis?.fusion && typeof analysis.fusion === 'object'
      ? (analysis.fusion as Record<string, unknown>)
      : null);

  return { analysis, fusionObj };
}

function getFusionBadgeClass(status: string, severity: string | null): string {
  const sev = (severity || '').toLowerCase();
  const upper = status.toUpperCase();
  if (
    sev === 'critical' ||
    upper.includes('URGENT') ||
    upper.includes('CRITICAL') ||
    upper.includes('ROBBING')
  ) {
    return 'border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200';
  }
  if (
    sev === 'high' ||
    upper.includes('ACTION') ||
    upper.includes('ALERT') ||
    upper.includes('QUEENLESS')
  ) {
    return 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200';
  }
  if (upper === 'HEALTHY') {
    return 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200';
  }
  return 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200';
}

function readQuickReplyButtons(
  msg: ChatPreviewMessage,
  analysis: Record<string, unknown> | null
): Array<{ id: string; title: string }> {
  const sources: unknown[] = [
    msg.quick_reply_buttons,
    analysis?.quick_reply_buttons,
    msg.metadata?.quick_reply_buttons,
  ];
  for (const src of sources) {
    if (!Array.isArray(src) || src.length === 0) continue;
    const parsed: Array<{ id: string; title: string }> = [];
    for (let i = 0; i < src.length; i += 1) {
      const item = src[i];
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const title = typeof rec.title === 'string' ? rec.title.trim() : '';
        if (!title) continue;
        const id =
          typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `qr_${i + 1}`;
        parsed.push({ id, title });
      }
    }
    if (parsed.length > 0) return parsed;
  }
  return [];
}

function getSeverityBadgeClass(severity: string): string {
  switch ((severity || '').toLowerCase()) {
    case 'critical':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70';
    case 'high':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70';
    case 'medium':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70';
    default:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
  }
}

function getColossTierBadgeClass(tier: string): string {
  const lower = tier.toLowerCase();
  if (lower.includes('tier 3') || lower.includes('critical') || lower.includes('action')) {
    return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-800';
  }
  if (lower.includes('tier 2') || lower.includes('caution') || lower.includes('warn')) {
    return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800';
  }
  return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-800';
}

function getAudioKindLabel(raw: string | null): string {
  switch ((raw || '').toLowerCase()) {
    case 'voice_note':
      return 'Voice Note';
    case 'hive_audio':
      return 'Hive Audio';
    case 'mixed':
      return 'Voice + Hive Audio';
    default:
      return 'Hive Audio';
  }
}

function getDspModeLabel(raw: string | null): string {
  switch ((raw || '').toLowerCase()) {
    case 'voice_transcription_only':
      return 'EN/SW/Sheng Transcription';
    case 'unavailable':
      return 'Audio Screening Unavailable';
    default:
      return 'Acoustic Screening';
  }
}

function formatLanguageCode(raw: string | null): string | null {
  switch ((raw || '').toLowerCase()) {
    case 'en':
      return 'English';
    case 'sw':
      return 'Kiswahili';
    case 'sheng':
      return 'Sheng';
    default:
      return null;
  }
}

function extractEcoacousticEntries(
  analysis: Record<string, unknown> | null
): Array<{ key: string; value: string }> {
  const raw = analysis?.ecoacoustic_indices;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [];
  }
  const entries: Array<{ key: string; value: string }> = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      const displayVal = Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(2);
      entries.push({ key: k.toUpperCase(), value: displayVal });
    }
  }
  return entries.slice(0, 6);
}

export const CebaAgenticChatPanel: React.FC<CebaAgenticChatPanelProps> = ({
  selectedChannel,
  bindingsByChannel,
  messages,
  previewMessages,
  askingCeba,
  sensorsConnected,
  lastInboundAt,
  sendingMedia = false,
  onRefreshMessages,
  onSendCebaPrompt,
  onSendMedia,
  onEscalateDiagnostic,
}) => {
  const [cebaPrompt, setCebaPrompt] = useState('');
  const [hiveNameInput, setHiveNameInput] = useState('');
  const [deliverToChannel, setDeliverToChannel] = useState(false);
  const [executeTools, setExecuteTools] = useState(true);
  const [attachedMedia, setAttachedMedia] = useState<AttachedMediaDraft | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [escalatingMsgId, setEscalatingMsgId] = useState<string | null>(null);
  const [escalatedMsgIds, setEscalatedMsgIds] = useState<Record<string, boolean>>({});
  const [clockTick, setClockTick] = useState(0);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);

  const meta = CHANNEL_META[selectedChannel];
  const binding = bindingsByChannel[selectedChannel];
  const effectiveLastInboundAt =
    lastInboundAt !== undefined ? lastInboundAt : (binding?.last_inbound_at ?? null);

  useEffect(() => {
    if (!effectiveLastInboundAt) return undefined;
    const timer = window.setInterval(() => {
      setClockTick((prev) => prev + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [effectiveLastInboundAt]);

  const windowStatus = useMemo(() => {
    void clockTick;
    return computeWhatsApp24hWindow(effectiveLastInboundAt);
  }, [effectiveLastInboundAt, clockTick]);

  // Clean up object URLs on attachment change / unmount
  useEffect(() => {
    const url = attachedMedia?.previewUrl;
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [attachedMedia?.previewUrl]);

  // Clean up mic stream & timer on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore stop error on unmount
        }
      }
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          track.stop();
        }
        mediaStreamRef.current = null;
      }
    };
  }, []);

  const orderedThreadMessages = useMemo(() => {
    const channelMsgs: ChatPreviewMessage[] = messages.filter(
      (m) => (m.channel || 'whatsapp') === selectedChannel
    );
    const persistedIds = new Set(channelMsgs.map((m) => m.id));
    const channelPreviews = previewMessages.filter((preview) => {
      if ((preview.channel || 'whatsapp') !== selectedChannel) return false;
      if (persistedIds.has(preview.id)) return false;
      if (
        preview.id.startsWith('media-out-') ||
        preview.id.startsWith('preview-in-') ||
        preview.id.startsWith('preview-out-')
      ) {
        const previewBody = (preview.body || '').trim();
        const previewMs = new Date(preview.created_at).getTime();
        const isDuplicatePersisted = channelMsgs.some((persisted) => {
          if (persisted.direction !== preview.direction) return false;
          if (!previewBody || (persisted.body || '').trim() !== previewBody) return false;
          const persistedMs = new Date(persisted.created_at).getTime();
          if (!Number.isFinite(previewMs) || !Number.isFinite(persistedMs)) return true;
          return Math.abs(persistedMs - previewMs) <= 120_000;
        });
        if (isDuplicatePersisted) return false;
      }
      return true;
    });
    return [...channelMsgs, ...channelPreviews].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages, previewMessages, selectedChannel]);

  const scrollToBottom = () => {
    setTimeout(() => {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const isBusy = askingCeba || sendingMedia;

  const handleClearAttachment = () => {
    setAttachedMedia(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (documentInputRef.current) documentInputRef.current.value = '';
    if (audioInputRef.current) audioInputRef.current.value = '';
  };

  const attachFileObject = async (
    file: File,
    preferredType?: 'image' | 'audio' | 'document'
  ) => {
    if (file.size > MAX_MEDIA_BYTES) {
      toast.error(`File is too large (${formatFileSize(file.size)}). Maximum size is 10 MB.`);
      return;
    }

    const inferred = inferUploadMimeAndType(file, preferredType);
    if (!inferred) {
      toast.error(
        preferredType
          ? `Please select a valid ${preferredType} file.`
          : 'Unsupported file type. Upload a photo, document (PDF/CSV/TXT/DOCX/XLSX), or audio file.'
      );
      return;
    }

    try {
      await yieldToNextPaint();
      const base64 = await blobToBase64(file);
      const previewUrl =
        inferred.mediaType === 'image' ? URL.createObjectURL(file) : undefined;
      startTransition(() => {
        setAttachedMedia({
          mediaType: inferred.mediaType,
          mediaBase64: base64,
          mimeType: inferred.mimeType,
          filename: file.name,
          sizeBytes: file.size,
          previewUrl,
        });
      });
    } catch {
      toast.error(`Could not read ${inferred.mediaType} file. Please try again.`);
    }
  };

  const handleFileSelected = (
    event: React.ChangeEvent<HTMLInputElement>,
    mediaType: 'image' | 'audio' | 'document'
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    deferInputTask(() => attachFileObject(file, mediaType));
  };

  const stopMicTracks = () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  const handleToggleMicRecording = async () => {
    if (isRecording) {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
      setIsRecording(false);
      return;
    }

    if (isBusy) return;

    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      toast.error(
        'Live microphone recording is not supported in this browser. Use the Audio File Upload button instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/ogg;codecs=opus',
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedMime =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recordingChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          recordingChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        stopMicTracks();
        const chunks = recordingChunksRef.current;
        recordingChunksRef.current = [];
        setIsRecording(false);
        setRecordingSeconds(0);

        if (chunks.length === 0) {
          toast.error('No audio was captured. Please try recording again.');
          return;
        }

        const rawMime = (recorder.mimeType || supportedMime || 'audio/webm')
          .split(';')[0]
          .trim();
        const blob = new Blob(chunks, { type: rawMime || 'audio/webm' });

        if (blob.size > MAX_MEDIA_BYTES) {
          toast.error('Recorded clip exceeds 10 MB limit. Please record a shorter 10-15s clip.');
          return;
        }

        const ext = rawMime.includes('ogg')
          ? 'ogg'
          : rawMime.includes('mp4')
            ? 'm4a'
            : 'webm';
        const filename = `hive-voice-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;

        void (async () => {
          try {
            const mediaBase64 = await blobToBase64(blob);
            if (onSendMedia) {
              const caption = cebaPrompt.trim() || undefined;
              const hiveName = hiveNameInput.trim() || undefined;
              if (caption) setCebaPrompt('');
              await onSendMedia({
                mediaType: 'audio',
                mediaBase64,
                mimeType: rawMime || 'audio/webm',
                filename,
                hiveName,
                caption,
                deliverToChannel,
              });
              scrollToBottom();
            } else {
              setAttachedMedia({
                mediaType: 'audio',
                mediaBase64,
                mimeType: rawMime || 'audio/webm',
                filename,
                sizeBytes: blob.size,
              });
              toast.info('Audio clip recorded and attached.');
            }
          } catch {
            toast.error('Failed to process recorded audio clip.');
          }
        })();
      };

      recorder.onerror = () => {
        stopMicTracks();
        setIsRecording(false);
        setRecordingSeconds(0);
        toast.error('Microphone recording stopped unexpectedly.');
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      stopMicTracks();
      setIsRecording(false);
      setRecordingSeconds(0);
      const name = (err as { name?: string } | null)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        toast.error(
          'Microphone permission denied. Allow microphone access or upload an audio file instead.'
        );
      } else {
        toast.error(
          'Unable to access microphone. Use the Audio Upload button to analyze a recording.'
        );
      }
    }
  };

  const handleSubmitPrompt = async (promptText?: string) => {
    if (isBusy) return;

    // If user explicitly clicked a quick chip or quick-reply button, always send text prompt
    if (promptText !== undefined) {
      const query = promptText.trim();
      if (!query) return;
      await onSendCebaPrompt(query, {
        deliver: deliverToChannel,
        executeTools,
      });
      scrollToBottom();
      return;
    }

    // If media is attached, submit via multimodal pipeline (or image fallback on onSendCebaPrompt)
    if (attachedMedia) {
      const draft = attachedMedia;
      const caption = cebaPrompt.trim() || undefined;
      const hiveName = hiveNameInput.trim() || undefined;
      handleClearAttachment();
      setCebaPrompt('');
      if (onSendMedia) {
        await onSendMedia({
          mediaType: draft.mediaType,
          mediaBase64: draft.mediaBase64,
          mimeType: draft.mimeType,
          filename: draft.filename,
          hiveName,
          caption,
          deliverToChannel,
        });
        scrollToBottom();
        return;
      }
      if (draft.mediaType === 'image') {
        await onSendCebaPrompt(
          caption || 'Analyze this comb/bee photo for colony health and Varroa.',
          {
            deliver: deliverToChannel,
            executeTools,
            imageBase64: draft.mediaBase64,
            imageType: draft.mimeType,
            attachmentPreviewUrl: draft.previewUrl,
          }
        );
        scrollToBottom();
        return;
      }
      toast.error('Multimodal audio analysis handler is not configured.');
      return;
    }

    const query = cebaPrompt.trim();
    if (!query) return;
    setCebaPrompt('');
    await onSendCebaPrompt(query, {
      deliver: deliverToChannel,
      executeTools,
    });
    scrollToBottom();
  };

  const handleEscalateClick = async (
    msgId: string,
    payload: CebaDiagnosticEscalationInput
  ) => {
    if (!onEscalateDiagnostic || escalatingMsgId !== null) return;
    setEscalatingMsgId(msgId);
    try {
      await onEscalateDiagnostic(payload);
      setEscalatedMsgIds((prev) => ({ ...prev, [msgId]: true }));
    } finally {
      setEscalatingMsgId(null);
    }
  };

  const renderDiagnosticCard = (msg: ChatPreviewMessage) => {
    const { analysis, fusionObj } = unwrapMediaAnalysis(msg);

    const rawMediaType = (
      msg.media_type ||
      readStringField(analysis, 'media_type') ||
      ''
    ).toLowerCase();

    const analysisStatus = readStringField(analysis, 'status');
    const isOpticalQualityRejected =
      analysisStatus === 'optical_quality_rejected' ||
      Boolean(analysis?.optical_quality_rejected);

    const isTemplate =
      rawMediaType === 'template' ||
      Boolean(msg.template_name) ||
      (msg.category || '').toLowerCase() === 'utility_template' ||
      (msg.category || '').toLowerCase() === 'template_alert';

    const isImage =
      rawMediaType === 'image' ||
      Boolean(
        analysis &&
          ('predicted_health_class' in analysis ||
            'varroa_ile_pct' in analysis ||
            'coloss_tier' in analysis ||
            'brood_area_pct' in analysis ||
            'optical_quality_rejected' in analysis ||
            isOpticalQualityRejected)
      );

    const isAudio =
      rawMediaType === 'audio' ||
      Boolean(
        analysis &&
          ('audio_kind' in analysis ||
            'acoustic_state' in analysis ||
            'dsp_mode' in analysis ||
            'ecoacoustic_indices' in analysis ||
            (!isImage && Boolean(readStringField(analysis, 'transcript'))))
      );

    const isDocument =
      rawMediaType === 'document' ||
      Boolean(analysis && ('document_kind' in analysis || 'extracted_excerpt' in analysis));

    if (msg.direction === 'inbound') {
      if (!isImage && !isAudio && !isDocument) return null;
      return (
        <div className="mb-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-600/15 dark:bg-emerald-400/15 text-emerald-900 dark:text-emerald-200 text-[11px] font-semibold">
          {isImage ? (
            <ImageIcon className="w-3 h-3 shrink-0" />
          ) : isDocument ? (
            <FileText className="w-3 h-3 shrink-0" />
          ) : (
            <AudioLines className="w-3 h-3 shrink-0" />
          )}
          <span>
            {isImage
              ? 'Comb / Bee Photo Attached'
              : isDocument
                ? 'Farm / Apiary Document Attached'
                : 'Hive Audio / Voice Clip Attached'}
          </span>
        </div>
      );
    }

    if (!analysis && !fusionObj && !isTemplate && !isImage && !isAudio && !isDocument) {
      return null;
    }

    const severityRaw = (
      readStringField(analysis, 'severity') ||
      readStringField(fusionObj, 'severity') ||
      'low'
    ).toLowerCase();
    const severityNormalized: EscalationSeverity =
      severityRaw === 'critical' ||
      severityRaw === 'high' ||
      severityRaw === 'medium' ||
      severityRaw === 'low'
        ? severityRaw
        : 'low';
    const fusionSeverity = readStringField(fusionObj, 'severity');
    const shouldEscalateFlag =
      Boolean(analysis?.should_escalate) ||
      severityNormalized === 'high' ||
      severityNormalized === 'critical' ||
      (fusionSeverity || '').toLowerCase() === 'critical';
    const isAlreadyEscalated = Boolean(
      msg.escalated || msg.metadata?.escalated || escalatedMsgIds[msg.id]
    );

    const hiveName =
      readStringField(analysis, 'hive_name', 'hive_id') ||
      readStringField(msg.metadata, 'hive_name', 'hive_id');
    const confidenceRaw = readNumberField(analysis, 'confidence', 'score', 'probability');
    const confidencePct =
      confidenceRaw !== null
        ? Math.round(confidenceRaw <= 1 ? confidenceRaw * 100 : confidenceRaw)
        : null;
    const clinicalDisclosure = readStringField(analysis, 'clinical_disclosure');
    const transcriptText =
      readStringField(analysis, 'transcript') || readStringField(msg.metadata, 'transcript');

    const fusionAlert = readStringField(
      fusionObj,
      'status',
      'alert_code',
      'fused_state',
      'decision',
      'state',
      'classification'
    );

    const escalationReason =
      readStringField(analysis, 'escalation_reason', 'biological_interpretation') ||
      readStringField(fusionObj, 'recommended_action') ||
      (isImage
        ? `High-priority BeeVision finding (${readStringField(analysis, 'predicted_health_class', 'health_status') || 'brood/pest anomaly'})`
        : `High-priority BeeSound finding (${readStringField(analysis, 'acoustic_state') || 'colony acoustic alert'})`);

    return (
      <div className="mt-2 space-y-2">
        {isTemplate && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>
              Meta Utility Template
              {msg.template_name ? ` · ${msg.template_name}` : ''}
            </span>
          </div>
        )}

        {isDocument && analysis && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/80 dark:bg-stone-950/60 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/60">
                  <FileText className="w-3 h-3" />
                  CEBA Document Reader
                </span>
                {readStringField(analysis, 'document_kind') && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-background border border-border text-foreground uppercase">
                    {readStringField(analysis, 'document_kind')}
                  </span>
                )}
              </div>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border',
                  getSeverityBadgeClass(severityNormalized)
                )}
              >
                {severityNormalized}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              {readStringField(analysis, 'filename') && (
                <span className="font-semibold text-foreground">{readStringField(analysis, 'filename')}</span>
              )}
              {readNumberField(analysis, 'word_count') !== null && (
                <span>{readNumberField(analysis, 'word_count')} words</span>
              )}
              {readNumberField(analysis, 'row_count') !== null && (
                <span>{readNumberField(analysis, 'row_count')} rows</span>
              )}
            </div>
            {Array.isArray(analysis.detected_signals) && analysis.detected_signals.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {(analysis.detected_signals as unknown[]).slice(0, 5).map((sig, sIdx) => (
                  <span
                    key={`${msg.id}-sig-${sIdx}`}
                    className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    {formatSnakeLabel(String(sig))}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {isImage && analysis && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/80 dark:bg-stone-950/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/60">
                  <Camera className="w-3 h-3" />
                  FrameSense + BeeVision
                </span>
                {hiveName && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-background border border-border text-foreground">
                    {hiveName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {readStringField(analysis, 'coloss_tier') && (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                      getColossTierBadgeClass(readStringField(analysis, 'coloss_tier') || '')
                    )}
                  >
                    {readStringField(analysis, 'coloss_tier')}
                  </span>
                )}
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border',
                    getSeverityBadgeClass(severityNormalized)
                  )}
                >
                  {severityNormalized}
                </span>
              </div>
            </div>

            {analysisStatus === 'vision_provider_unavailable' || isOpticalQualityRejected ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                {isOpticalQualityRejected
                  ? 'Optical quality gate did not pass — retake a sharper comb photo in indirect daylight.'
                  : 'Image diagnostic service is temporarily unavailable — please try again shortly.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(readStringField(analysis, 'predicted_health_class') ||
                  readStringField(analysis, 'health_status')) && (
                  <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                    <div className="text-[10px] text-muted-foreground font-medium">
                      Health Class
                    </div>
                    <div className="text-[11px] font-bold text-foreground truncate">
                      {formatSnakeLabel(
                        readStringField(analysis, 'predicted_health_class') ||
                          readStringField(analysis, 'health_status') ||
                          ''
                      )}
                    </div>
                  </div>
                )}

                {readNumberField(analysis, 'varroa_ile_pct') !== null && (
                  <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                    <div className="text-[10px] text-muted-foreground font-medium">
                      Varroa ILE %
                    </div>
                    <div className="text-[11px] font-mono font-bold text-foreground">
                      {(readNumberField(analysis, 'varroa_ile_pct') as number).toFixed(2)}%
                    </div>
                  </div>
                )}

                {readNumberField(analysis, 'brood_area_pct') !== null && (
                  <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                    <div className="text-[10px] text-muted-foreground font-medium">
                      Brood Area %
                    </div>
                    <div className="text-[11px] font-mono font-bold text-foreground">
                      {(readNumberField(analysis, 'brood_area_pct') as number).toFixed(1)}%
                    </div>
                  </div>
                )}

                {confidencePct !== null && (
                  <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                    <div className="text-[10px] text-muted-foreground font-medium">
                      Confidence
                    </div>
                    <div className="text-[11px] font-mono font-bold text-foreground">
                      {confidencePct}%
                    </div>
                  </div>
                )}
              </div>
            )}

            {clinicalDisclosure && (
              <p className="text-[10px] text-muted-foreground leading-snug pt-1 border-t border-border/60">
                {clinicalDisclosure}
              </p>
            )}
          </div>
        )}

        {isAudio && analysis && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/80 dark:bg-stone-950/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800/60">
                  <AudioLines className="w-3 h-3" />
                  {getAudioKindLabel(readStringField(analysis, 'audio_kind'))}
                </span>

                {readStringField(analysis, 'dsp_mode') && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60">
                    <Activity className="w-3 h-3" />
                    {getDspModeLabel(readStringField(analysis, 'dsp_mode'))}
                  </span>
                )}
              </div>

              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border',
                  getSeverityBadgeClass(severityNormalized)
                )}
              >
                {severityNormalized}
              </span>
            </div>

            {transcriptText && (
              <div className="rounded-lg border-l-2 border-emerald-500 bg-background/90 px-2.5 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-muted-foreground">
                  <span>Transcript</span>
                  {formatLanguageCode(readStringField(analysis, 'detected_language')) && (
                    <span className="px-1.5 py-0.25 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold">
                      {formatLanguageCode(readStringField(analysis, 'detected_language'))}
                    </span>
                  )}
                </div>
                <p className="text-xs italic text-foreground leading-snug">
                  “{transcriptText}”
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {readStringField(analysis, 'acoustic_state') && (
                <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                  <div className="text-[10px] text-muted-foreground font-medium">
                    Acoustic State
                  </div>
                  <div className="text-[11px] font-bold text-foreground truncate">
                    {formatSnakeLabel(readStringField(analysis, 'acoustic_state') || '')}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate">
                    {readStringField(analysis, 'acoustic_state')}
                  </div>
                </div>
              )}

              {confidencePct !== null && (
                <div className="rounded-lg border border-border bg-background/90 px-2.5 py-1.5">
                  <div className="text-[10px] text-muted-foreground font-medium">
                    Confidence
                  </div>
                  <div className="text-[11px] font-mono font-bold text-foreground">
                    {confidencePct}%
                  </div>
                </div>
              )}
            </div>

            {(() => {
              const ecoEntries = extractEcoacousticEntries(analysis);
              if (ecoEntries.length === 0) return null;
              return (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ecoacoustic Indices
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ecoEntries.map((item) => (
                      <span
                        key={item.key}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background text-[10px] font-mono"
                      >
                        <span className="text-muted-foreground">{item.key}:</span>
                        <span className="font-bold text-foreground">{item.value}</span>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {clinicalDisclosure && (
              <p className="text-[10px] text-muted-foreground leading-snug pt-1 border-t border-border/60">
                {clinicalDisclosure}
              </p>
            )}
          </div>
        )}

        {fusionAlert && (
          <div
            className={cn(
              'inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold',
              getFusionBadgeClass(fusionAlert, fusionSeverity)
            )}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Vision + Sound Fusion: {formatSnakeLabel(fusionAlert)}</span>
          </div>
        )}

        {shouldEscalateFlag && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {isAlreadyEscalated ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Stethoscope className="w-3.5 h-3.5" />
                <span>Escalated to Human Agronomist</span>
              </span>
            ) : onEscalateDiagnostic ? (
              <button
                type="button"
                disabled={escalatingMsgId !== null}
                onClick={() =>
                  void handleEscalateClick(msg.id, {
                    reason: escalationReason,
                    severity: severityNormalized === 'critical' ? 'critical' : 'high',
                    hiveName: hiveName || undefined,
                    aiSummary: msg.body.slice(0, 400),
                    mediaType: isImage ? 'image' : isAudio ? 'audio' : undefined,
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {escalatingMsgId === msg.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                <span>Escalate to Agronomist</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Mobile-style Multi-Channel Chat Thread */}
      <div
        className={cn(
          'lg:col-span-8 rounded-2xl border bg-card overflow-hidden flex flex-col transition-colors',
          isDragActive ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-border'
        )}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragActive) setIsDragActive(true);
        }}
        onDragLeave={() => setIsDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            void attachFileObject(dropped);
          }
        }}
      >
        {/* Top Bar with 24h Meta Session Window Pill */}
        <div className="px-4 py-3 bg-[#075E54] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-emerald-500/30 border border-white/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight truncate">
                CEBA Agentic Copilot · {meta.label}
              </p>
              <p className="text-[11px] text-emerald-100/90 truncate">
                Vision + Sound Parity · EN / Kiswahili / Sheng · Persistent Memory
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live 24-Hour Meta Session Window Pill */}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border',
                windowStatus.open
                  ? 'bg-emerald-500/25 border-emerald-300/60 text-emerald-50'
                  : 'bg-amber-500/25 border-amber-300/70 text-amber-100'
              )}
              title={windowStatus.label}
            >
              <span
                className={cn(
                  'w-2 h-2 rounded-full shrink-0',
                  windowStatus.open ? 'bg-emerald-300 animate-pulse' : 'bg-amber-300'
                )}
              />
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                {windowStatus.open
                  ? `24h Window Open · ${windowStatus.hoursRemaining}h left`
                  : '24h Window Closed — Utility Template Required'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => void onRefreshMessages()}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title="Refresh thread"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict Real-Data Grounding Banner */}
        <div className="px-4 py-2 bg-stone-50 dark:bg-stone-900/80 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-stone-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Grounded strictly in your verified apiaries, hives, tasks, notes &amp; Open-Meteo weather.
            </span>
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-mono font-semibold"
            data-sensors-connected={String(sensorsConnected)}
          >
            <Cpu className="w-3 h-3" />
            <span>sensors_connected: {String(sensorsConnected)}</span>
          </span>
        </div>

        {/* Chat Thread Canvas */}
        <div className="flex-1 min-h-[340px] max-h-[500px] overflow-y-auto p-4 space-y-3 bg-[#EFEAE2] dark:bg-stone-950/90">
          {orderedThreadMessages.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4 space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-white/80 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-center">
                <MessageCircle className="w-5 h-5 text-emerald-600" />
              </div>
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                No {meta.label} messages yet
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md">
                Send a comb photo, record a hive sound or voice note, try an agentic action chip below, or ask CEBA in English, Kiswahili, or Sheng.
              </p>
            </div>
          ) : (
            orderedThreadMessages.map((msg) => {
              const isInbound = msg.direction === 'inbound';
              const status = (msg.status || 'sent').toLowerCase();
              const metaToolName =
                msg.toolResult?.tool_name ||
                (typeof msg.metadata?.tool_name === 'string' ? msg.metadata.tool_name : undefined);
              const metaToolStatus =
                msg.toolResult?.status ||
                (typeof msg.metadata?.tool_status === 'string' ? msg.metadata.tool_status : undefined);
              const { analysis: unwrappedAnalysis } = unwrapMediaAnalysis(msg);
              const quickReplyButtons = !isInbound
                ? readQuickReplyButtons(msg, unwrappedAnalysis)
                : [];
              const imageAnalyzed = Boolean(
                msg.imageAnalyzed || msg.metadata?.image_analyzed
              );
              const quickButtons = !isInbound ? getMessageQuickButtons(msg) : [];

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col',
                    isInbound ? 'items-end' : 'items-start'
                  )}
                >
                  <div
                    className={cn(
                      'max-w-[88%] sm:max-w-[78%] rounded-2xl px-3.5 py-2.5 shadow-xs text-xs sm:text-[13px] leading-relaxed',
                      isInbound
                        ? 'bg-[#D9FDD3] dark:bg-emerald-900/70 text-stone-900 dark:text-stone-100 rounded-tr-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 border border-stone-200/70 dark:border-stone-800 rounded-tl-xs'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {isInbound ? `You · ${meta.shortLabel}` : `CEBA · ${getCategoryLabel(msg)}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {imageAnalyzed && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold border border-amber-200/80 dark:border-amber-800/60">
                            <Camera className="w-2.5 h-2.5" />
                            <span>Photo analyzed</span>
                          </span>
                        )}
                        {metaToolName && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-semibold border border-emerald-200/80 dark:border-emerald-800/60">
                            <Wrench className="w-2.5 h-2.5" />
                            <span>
                              {metaToolName}
                              {metaToolStatus ? ` (${metaToolStatus})` : ''}
                            </span>
                          </span>
                        )}
                        {status === 'dry_run' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                            Preview
                          </span>
                        )}
                      </div>
                    </div>

                    {isInbound && renderDiagnosticCard(msg)}

                    {msg.attachmentPreviewUrl && (
                      <div className="mb-2">
                        <img
                          src={msg.attachmentPreviewUrl}
                          alt="Attached comb or bee photo"
                          className="max-h-36 rounded-xl border border-stone-200/80 dark:border-stone-700 object-cover"
                        />
                      </div>
                    )}

                    {isInbound ? (
                      <div className="whitespace-pre-wrap break-words">
                        {renderMessagingFormattedText(msg.body)}
                      </div>
                    ) : (
                      <div className="break-words">
                        <MarkdownRenderer content={msg.body} />
                      </div>
                    )}

                    {!isInbound && renderDiagnosticCard(msg)}

                    {quickReplyButtons.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-stone-200/70 dark:border-stone-800 flex flex-wrap gap-1.5">
                        {quickReplyButtons.map((btn) => (
                          <button
                            key={`${msg.id}-${btn.id}`}
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSubmitPrompt(btn.title)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <CornerDownRight className="w-3 h-3 shrink-0 opacity-75" />
                            <span>{btn.title}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-stone-500 dark:text-stone-400">
                      <span>{formatMessageTime(msg.created_at)}</span>
                      {!isInbound && (
                        <>
                          {status === 'failed' ? (
                            <AlertTriangle className="w-3 h-3 text-red-500" />
                          ) : status === 'read' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                          ) : status === 'delivered' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-stone-400" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-stone-400" />
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {quickButtons.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5 max-w-[85%] sm:max-w-[76%]">
                      {quickButtons.map((btn) => (
                        <button
                          key={`${msg.id}-${btn.id}-${btn.title}`}
                          type="button"
                          disabled={askingCeba}
                          onClick={() => void handleSubmitPrompt(resolveButtonPrompt(btn))}
                          className="px-2.5 py-1 rounded-full border border-emerald-300/80 dark:border-emerald-700/70 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {btn.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Quick Action & Q&A Chips + Full Multimodal Composer */}
        <div className="p-4 border-t border-border bg-card space-y-3">
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Agentic Actions &amp; Quick Prompts
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSubmitPrompt(chip.prompt)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-full border text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center gap-1',
                    chip.kind === 'agent'
                      ? 'border-emerald-300/70 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                      : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-emerald-500/50 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 text-stone-700 dark:text-stone-200'
                  )}
                >
                  {chip.kind === 'agent' && <Wrench className="w-3 h-3 shrink-0" />}
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitPrompt();
            }}
            className="space-y-2.5"
          >
            {/* Hidden Multimodal File Inputs */}
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'image')}
            />
            <input
              ref={documentInputRef}
              type="file"
              accept=".pdf,.txt,.csv,.md,.json,.doc,.docx,.xls,.xlsx,application/pdf,text/plain,text/csv,text/markdown,application/json,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'document')}
            />
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.opus,.m4a,.webm,.aac,.amr"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'audio')}
            />

            {/* Attached Media Preview Pill + Optional Hive Name */}
            {attachedMedia && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {attachedMedia.previewUrl ? (
                    <img
                      src={attachedMedia.previewUrl}
                      alt={attachedMedia.filename}
                      className="w-10 h-10 rounded-lg object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
                    />
                  ) : attachedMedia.mediaType === 'document' ? (
                    <div className="w-10 h-10 rounded-lg bg-sky-100 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-sky-700 dark:text-sky-300" />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0">
                      <FileAudio className="w-5 h-5 text-amber-700 dark:text-amber-300" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-foreground truncate">
                        {attachedMedia.filename}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-background border border-border text-[10px] font-semibold text-muted-foreground shrink-0">
                        {attachedMedia.mediaType === 'image'
                          ? 'Photo · BeeVision'
                          : attachedMedia.mediaType === 'document'
                            ? 'Document · CEBA Reader'
                            : 'Audio · EdgeSound v5'}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {formatFileSize(attachedMedia.sizeBytes)} · Add an optional hive name or caption below, then click Send.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={hiveNameInput}
                    onChange={(e) => setHiveNameInput(e.target.value)}
                    placeholder="Hive name (e.g. HIVE-01)"
                    className="h-8 w-40 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <button
                    type="button"
                    onClick={handleClearAttachment}
                    className="h-8 w-8 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
                    title="Remove attachment"
                    aria-label="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Active Recording Indicator */}
            {isRecording && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  <span>
                    Recording voice note / hive sound ({formatRecordingTimer(recordingSeconds)})...
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggleMicRecording()}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop &amp; Analyze</span>
                </button>
              </div>
            )}

            {/* Multimodal Composer Row */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={isBusy || isRecording}
                onClick={() => imageInputRef.current?.click()}
                className="h-10 w-10 rounded-xl border border-border bg-background hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-400/60 text-emerald-700 dark:text-emerald-400 inline-flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                title="Upload or capture comb/brood/bee photo (FrameSense + BeeVision)"
                aria-label="Upload or capture comb photo"
              >
                <Camera className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={isBusy || isRecording}
                onClick={() => documentInputRef.current?.click()}
                className="h-10 w-10 rounded-xl border border-border bg-background hover:bg-sky-50 dark:hover:bg-sky-950/40 hover:border-sky-400/60 text-sky-700 dark:text-sky-400 inline-flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                title="Upload farm/apiary document (PDF, CSV, TXT, Word, Excel)"
                aria-label="Upload document"
              >
                <FileText className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={isBusy || isRecording}
                onClick={() => audioInputRef.current?.click()}
                className="h-10 w-10 rounded-xl border border-border bg-background hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-400/60 text-amber-700 dark:text-amber-400 inline-flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                title="Upload hive audio recording or voice note (Edge Sound v5.0)"
                aria-label="Upload audio clip"
              >
                <FileAudio className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleToggleMicRecording()}
                className={cn(
                  'h-10 w-10 rounded-xl border inline-flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0',
                  isRecording
                    ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700 animate-pulse'
                    : 'border-border bg-background hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-400/60 text-stone-700 dark:text-stone-300'
                )}
                title={
                  isRecording
                    ? 'Stop recording and submit audio'
                    : 'Record live voice note or hive sound'
                }
                aria-label={isRecording ? 'Stop recording' : 'Record live audio'}
              >
                {isRecording ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
              <input
                type="text"
                value={cebaPrompt}
                onChange={(e) => setCebaPrompt(e.target.value)}
                placeholder={
                  attachedMedia
                    ? `Optional caption for ${attachedMedia.filename}...`
                    : `Ask CEBA in EN/SW/Sheng or run an action on ${meta.label}...`
                }
                className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />

              <button
                type="submit"
                disabled={isBusy || isRecording || (!cebaPrompt.trim() && !attachedMedia)}
                className="h-10 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{sendingMedia ? 'Analyzing...' : 'Send'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                <Checkbox
                  checked={executeTools}
                  onCheckedChange={(checked) => setExecuteTools(Boolean(checked))}
                />
                <span>Execute agentic tools &amp; persistent memory</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                <Checkbox
                  checked={deliverToChannel}
                  onCheckedChange={(checked) => setDeliverToChannel(Boolean(checked))}
                />
                <span>
                  Also deliver reply to my {meta.label}
                  {!binding.verified ? ' (verify channel first for live dispatch)' : ''}
                </span>
              </label>
            </div>
          </form>
        </div>
      </div>

      {/* Right Column: Supported Commands & Agentic Capabilities */}
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-foreground">Chat-First Agentic Actions</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            CEBA turns natural-language messages, comb photos, and hive audio clips into verified diagnostics and account mutations scoped strictly to your apiaries.
          </p>
          <div className="space-y-2">
            {AGENTIC_EXAMPLES.map((item) => (
              <button
                key={item.action}
                type="button"
                onClick={() => setCebaPrompt(item.example)}
                className="w-full text-left p-2.5 rounded-lg border border-border bg-background/60 hover:bg-muted/40 transition-colors space-y-1 cursor-pointer"
              >
                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold">
                  {item.action}
                </span>
                <p className="text-xs text-muted-foreground leading-snug">“{item.example}”</p>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-foreground">Quick Text Keywords</h3>
          </div>
          <div className="space-y-2">
            {SUPPORTED_COMMANDS.map((item) => (
              <div
                key={item.cmd}
                className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background/60"
              >
                <code className="px-2 py-0.5 rounded bg-stone-900 text-amber-300 dark:bg-stone-800 text-[11px] font-mono font-bold shrink-0">
                  {item.cmd}
                </code>
                <span className="text-xs text-muted-foreground leading-snug">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
