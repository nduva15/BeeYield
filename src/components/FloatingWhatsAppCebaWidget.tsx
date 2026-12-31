import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { deferAfterPaint, deferInputTask, yieldToNextPaint } from '@/lib/yieldToMain';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Camera,
  CheckCheck,
  ExternalLink,
  FileAudio,
  FileText,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Mic,
  Minimize2,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Square,
  UserCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { isSoleAdminEmail } from '@/config/constants';
import { isEmailVerifiedUser } from '@/lib/emailVerification';
import BeeYieldLoginForm from '@/components/auth/beeyield/BeeYieldLoginForm';
import BeeYieldRegisterForm from '@/components/auth/beeyield/BeeYieldRegisterForm';
import BeeYieldForgotPasswordForm from '@/components/auth/beeyield/BeeYieldForgotPasswordForm';
import {
  analyzeCebaMedia,
  getLiveDashboardWeatherSnapshot,
  getUnifiedMessages,
  testCebaMessaging,
  type MessagingLanguage,
  type UnifiedMessage,
} from '@/services/cebaMessagingService';
import {
  syncWhatsAppAccountPhone,
  type WhatsAppAccountSyncResponse,
} from '@/services/whatsappService';
import { recordWhatsAppTurnInLocalHistory } from '@/lib/ceba-chat-history';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { PublicCebaBeeSoundSandbox } from '@/components/beeyield/PublicCebaBeeSoundSandbox';
import { trackLead, trackWhatsAppClick } from '@/lib/analytics';
import { cn } from '@/lib/utils';

type FloatingQuickButton = {
  id: string;
  title: string;
};

type FloatingMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
  mediaType?: 'image' | 'audio' | 'document';
  mediaPreviewUrl?: string;
  mediaName?: string;
  analysis?: Record<string, unknown> | null;
  fusion?: Record<string, unknown> | null;
  quickButtons?: FloatingQuickButton[];
};

const ACCOUNT_QUICK_CHIPS: Array<{
  label: string;
  message: string;
  language?: MessagingLanguage;
}> = [
  { label: '🐝 My Hive Status', message: 'STATUS', language: 'en' },
  { label: '📊 Daily Brief', message: 'BRIEF', language: 'en' },
  {
    label: '🇰🇪 Hali ya Mizinga',
    message: 'Habari Ceba AI, niambie hali ya mizinga yangu na hali ya hewa leo',
    language: 'sw',
  },
  {
    label: '🔥 Sheng Check',
    message: 'Sasa Ceba AI, mizinga yangu iko aje leo na kuna kazi yoyote?',
    language: 'sheng',
  },
];

const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

function formatTimeLabel(iso?: string | null): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read media file'));
    reader.readAsDataURL(file);
  });
}

function strField(obj: Record<string, unknown> | null | undefined, ...keys: string[]): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function numField(obj: Record<string, unknown> | null | undefined, ...keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function normalizeQuickButtons(raw: unknown): FloatingQuickButton[] {
  if (!Array.isArray(raw)) return [];
  const out: FloatingQuickButton[] = [];
  for (let i = 0; i < raw.length && out.length < 3; i += 1) {
    const item = raw[i];
    if (typeof item === 'string' && item.trim()) {
      out.push({ id: `qb_${i}`, title: item.trim().slice(0, 20) });
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const title = typeof rec.title === 'string' ? rec.title.trim() : '';
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `qb_${i}`;
      if (title) out.push({ id, title: title.slice(0, 20) });
    }
  }
  return out;
}

function unwrapMediaJson(raw: unknown): {
  analysis: Record<string, unknown> | null;
  fusion: Record<string, unknown> | null;
} {
  if (!raw || typeof raw !== 'object') return { analysis: null, fusion: null };
  const rec = raw as Record<string, unknown>;
  const nestedAnalysis =
    rec.analysis && typeof rec.analysis === 'object'
      ? (rec.analysis as Record<string, unknown>)
      : rec;
  const nestedFusion =
    rec.fusion && typeof rec.fusion === 'object'
      ? (rec.fusion as Record<string, unknown>)
      : nestedAnalysis.fusion && typeof nestedAnalysis.fusion === 'object'
        ? (nestedAnalysis.fusion as Record<string, unknown>)
        : null;
  return { analysis: nestedAnalysis, fusion: nestedFusion };
}

function unifiedToFloatingMessage(row: UnifiedMessage): FloatingMessage {
  const { analysis, fusion } = unwrapMediaJson(row.media_analysis_json);
  const rawMediaType = String(row.media_type || '').toLowerCase();
  const mediaType: 'image' | 'audio' | 'document' | undefined =
    rawMediaType === 'image'
      ? 'image'
      : rawMediaType === 'document'
        ? 'document'
        : rawMediaType === 'audio' || rawMediaType === 'voice'
          ? 'audio'
          : undefined;
  return {
    id: row.id || `hist-${row.created_at || Date.now()}`,
    role: row.direction === 'inbound' ? 'user' : 'assistant',
    text: String(row.body || ''),
    time: formatTimeLabel(row.created_at),
    mediaType,
    analysis,
    fusion,
  };
}

function buildWelcomeMessage(displayName: string): FloatingMessage {
  return {
    id: 'welcome-user-ceba',
    role: 'assistant',
    time: formatTimeLabel(),
    text:
      `🐝 *Karibu, ${displayName}!*\n\n` +
      'You are signed in to your private BeeYield account. Ask about *your hives, apiaries, tasks, or weather* (English, Kiswahili, or Sheng), upload a *comb photo*, or record a *voice note / hive buzz*.',
    quickButtons: [
      { id: 'btn_status', title: 'STATUS' },
      { id: 'btn_brief', title: 'BRIEF' },
      { id: 'btn_help', title: 'HELP' },
    ],
  };
}

function renderDiagnosticSummary(msg: FloatingMessage) {
  const analysis = msg.analysis;
  const fusion = msg.fusion;
  if (!analysis && !fusion) return null;

  const healthClass = strField(analysis, 'predicted_health_class', 'health_class');
  const varroaIle = numField(analysis, 'varroa_ile_pct');
  const colossTier = strField(analysis, 'coloss_tier');
  const transcript = strField(analysis, 'transcript');
  const acousticState = strField(analysis, 'acoustic_state');
  const status = strField(analysis, 'status');
  const fusionStatus = strField(fusion, 'status', 'alert_code', 'decision');
  const disclosure = strField(analysis, 'clinical_disclosure');

  const hasAnyMetric = Boolean(
    healthClass ||
    varroaIle !== null ||
    colossTier ||
    transcript ||
    acousticState ||
    fusionStatus ||
    status === 'optical_quality_rejected',
  );
  if (!hasAnyMetric) return null;

  return (
    <div className="mt-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 p-2 text-[11px] text-slate-800 space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        {status === 'optical_quality_rejected' && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
            Optical Gate: Retake Needed
          </span>
        )}
        {healthClass && (
          <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-emerald-900 border border-emerald-200">
            Health: {healthClass}
          </span>
        )}
        {varroaIle !== null && (
          <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-800">
            Varroa ILE: {varroaIle.toFixed(1)}%
          </span>
        )}
        {colossTier && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
            COLOSS: {colossTier}
          </span>
        )}
        {acousticState && (
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-900">
            Audio: {acousticState}
          </span>
        )}
        {fusionStatus && (
          <span className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-900">
            Fusion: {fusionStatus}
          </span>
        )}
      </div>
      {transcript && (
        <p className="italic text-slate-700">
          &ldquo;{transcript}&rdquo;
        </p>
      )}
      {disclosure && (
        <p className="text-[10px] leading-snug text-slate-500 border-t border-emerald-200/60 pt-1">
          {disclosure}
        </p>
      )}
    </div>
  );
}

const MemoMarkdownBody = React.memo(function MemoMarkdownBody({
  content,
}: {
  content: string;
}) {
  return (
    <div className="break-words">
      <MarkdownRenderer content={content} />
    </div>
  );
});

interface FloatingMessageItemProps {
  msg: FloatingMessage;
  quickButtonsDisabled: boolean;
  onQuickButtonClick: (title: string) => void;
}

const FloatingMessageItem = React.memo(function FloatingMessageItem({
  msg,
  quickButtonsDisabled,
  onQuickButtonClick,
}: FloatingMessageItemProps) {
  const isUser = msg.role === 'user';
  return (
    <div
      className={cn(
        'flex flex-col [content-visibility:auto] [contain-intrinsic-size:auto_72px]',
        isUser ? 'items-end' : 'items-start',
      )}
    >
      <div
        className={cn(
          'max-w-[88%] rounded-xl px-3 py-2 text-[13px] leading-relaxed shadow-sm',
          isUser
            ? 'rounded-tr-none bg-[#DCF8C6] text-slate-900'
            : 'rounded-tl-none bg-white text-slate-900',
        )}
      >
        {msg.mediaPreviewUrl && msg.mediaType === 'image' && (
          <img
            src={msg.mediaPreviewUrl}
            alt={msg.mediaName || 'Uploaded hive image'}
            width={320}
            height={180}
            loading="lazy"
            decoding="async"
            className="mb-1.5 max-h-40 w-full rounded-lg object-cover border border-black/10"
          />
        )}
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
        ) : (
          <MemoMarkdownBody content={msg.text} />
        )}
        {renderDiagnosticSummary(msg)}
        <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
          <span>{msg.time}</span>
          {isUser && <CheckCheck className="h-3 w-3 text-sky-500" />}
        </div>
      </div>

      {!isUser && msg.quickButtons && msg.quickButtons.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[88%]">
          {msg.quickButtons.map((btn) => (
            <button
              key={`${msg.id}-${btn.id}`}
              type="button"
              disabled={quickButtonsDisabled}
              onClick={() => onQuickButtonClick(btn.title)}
              className="rounded-lg border border-emerald-600/30 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#075E54] shadow-sm transition hover:bg-emerald-50 disabled:opacity-50"
            >
              {btn.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

type FloatingComposerBarProps = {
  busy: boolean;
  recording: boolean;
  recordSeconds: number;
  hasPendingMedia: boolean;
  clearSignal: number;
  draftRef: React.MutableRefObject<string>;
  onSubmitDraft: (draft: string) => void;
  onToggleMic: () => void;
  onPickImage: () => void;
  onPickDocument: () => void;
  onPickAudio: () => void;
};

const FloatingComposerBar = React.memo(function FloatingComposerBar({
  busy,
  recording,
  recordSeconds,
  hasPendingMedia,
  clearSignal,
  draftRef,
  onSubmitDraft,
  onToggleMic,
  onPickImage,
  onPickDocument,
  onPickAudio,
}: FloatingComposerBarProps) {
  const [draft, setDraft] = useState('');

  useEffect(() => {
    setDraft('');
    draftRef.current = '';
  }, [clearSignal, draftRef]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    draftRef.current = val;
    setDraft(val);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const current = draftRef.current;
    onSubmitDraft(current);
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="flex items-center gap-1.5 border-t border-black/10 bg-[#F0F0F0] px-2 py-2"
    >
      <button
        type="button"
        disabled={busy || recording}
        onClick={onPickImage}
        title="Upload comb/hive photo (BeeVision + FrameSense)"
        className="rounded-full p-2 text-slate-600 transition hover:bg-neutral-200/60 hover:text-[#075E54] disabled:opacity-40"
      >
        <Camera className="h-4 w-4" />
      </button>

      <button
        type="button"
        disabled={busy || recording}
        onClick={onPickDocument}
        title="Upload document (PDF, CSV, TXT, Word, Excel)"
        className="rounded-full p-2 text-slate-600 transition hover:bg-neutral-200/60 hover:text-sky-700 disabled:opacity-40"
      >
        <FileText className="h-4 w-4" />
      </button>

      <button
        type="button"
        disabled={busy || recording}
        onClick={onPickAudio}
        title="Upload audio file (MP3, WAV, OGG, M4A)"
        className="rounded-full p-2 text-slate-600 transition hover:bg-neutral-200/60 hover:text-[#075E54] disabled:opacity-40"
      >
        <FileAudio className="h-4 w-4" />
      </button>

      <input
        type="text"
        value={draft}
        onChange={handleChange}
        disabled={busy || recording}
        placeholder={
          recording
            ? `Recording audio… ${recordSeconds}s`
            : hasPendingMedia
              ? 'Add caption (optional)...'
              : 'Message Ceba AI (EN / SW / Sheng)...'
        }
        className="flex-1 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#075E54] focus:outline-none"
      />

      <button
        type="button"
        disabled={busy}
        onClick={onToggleMic}
        title={recording ? 'Stop & send audio' : 'Record voice note or hive buzz'}
        className={cn(
          'rounded-full p-2 transition disabled:opacity-40',
          recording
            ? 'bg-rose-600 text-white animate-pulse hover:bg-rose-700'
            : 'text-slate-600 hover:bg-neutral-200/60 hover:text-[#075E54]',
        )}
      >
        {recording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4" />}
      </button>

      <button
        type="submit"
        disabled={busy || recording || (!draft.trim() && !hasPendingMedia)}
        title="Send"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition hover:bg-[#1EB958] disabled:opacity-40"
      >
        <Send className="h-3.5 w-3.5" />
      </button>
    </form>
  );
});

export const FloatingWhatsAppCebaWidget: React.FC = React.memo(() => {
  const location = useLocation();
  const navigate = useNavigate();
  const { beeyieldUser, beeyieldSession, beeyieldAccess, beeyieldAccessLoading, signOut } = useAuth();
  const userId = beeyieldUser?.id ?? null;
  const hasVerifiedBeeYieldUser = Boolean(
    userId && beeyieldSession?.access_token && isEmailVerifiedUser(beeyieldUser),
  );
  const isAuthenticated = Boolean(
    hasVerifiedBeeYieldUser &&
      (isSoleAdminEmail(beeyieldUser?.email) || beeyieldAccess === true),
  );
  const needsBeeYieldActivation = Boolean(
    hasVerifiedBeeYieldUser &&
      !beeyieldAccessLoading &&
      !isSoleAdminEmail(beeyieldUser?.email) &&
      beeyieldAccess === false,
  );
  const currentRoute = `${location.pathname}${location.search}`;
  const widgetReturnTo =
    currentRoute &&
    currentRoute.startsWith('/') &&
    !currentRoute.startsWith('//') &&
    !['/beeyield-login', '/login', '/signup', '/auth'].some(
      (p) => currentRoute === p || currentRoute.startsWith(`${p}?`),
    )
      ? currentRoute
      : '/beeyield-dashboard?tab=whatsapp';
  const whatsappReturnToQuery = encodeURIComponent('/beeyield-dashboard?tab=whatsapp');
  const userDisplayName =
    String(
      beeyieldUser?.user_metadata?.full_name ||
        beeyieldUser?.user_metadata?.first_name ||
        beeyieldUser?.email?.split('@')[0] ||
        'Beekeeper',
    ).trim() || 'Beekeeper';

  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<MessagingLanguage>('auto');
  const [clearSignal, setClearSignal] = useState(0);
  const draftRef = useRef('');
  const setInput = useCallback((next: string) => {
    draftRef.current = next;
    if (next === '') {
      setClearSignal((n) => n + 1);
    }
  }, []);
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingMedia, setPendingMedia] = useState<{
    file: File;
    kind: 'image' | 'audio' | 'document';
    previewUrl?: string;
  } | null>(null);
  const [messages, setMessages] = useState<FloatingMessage[]>([]);

  // BeeYield Dashboard auth mode & guest try-free tab inside widget
  const [guestDrawerTab, setGuestDrawerTab] = useState<'try' | 'signin'>('try');
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot-password'>('login');

  // Avoid double-FAB overlap on <1024px organic pages where MobileOrganicStickyBar is mounted
  const isOrganicStickyMobileRoute =
    /^\/(blogs\/.+|crops\/.+|pollination\/.+|diseases\/.+|honey\/.+|do-bees-|how-many-|how-much-|how-to-|is-beeyield-|is-precision-|can-bees-|what-is-|why-do-|where-does-|are-beeyield-)/i.test(
      location.pathname,
    );

  // Linked BeeYield Dashboard Account <-> WhatsApp Phone state
  const [accountLink, setAccountLink] = useState<WhatsAppAccountSyncResponse | null>(null);
  const [syncingAccount, setSyncingAccount] = useState(false);
  const [linkPhoneInput, setLinkPhoneInput] = useState('');
  const [linkingPhone, setLinkingPhone] = useState(false);

  const metaPhone = String(
    beeyieldUser?.user_metadata?.whatsapp_phone || beeyieldUser?.user_metadata?.phone || '',
  ).trim();

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const cancelPendingToggleRef = useRef<(() => void) | null>(null);

  const scheduleSetOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    cancelPendingToggleRef.current?.();
    cancelPendingToggleRef.current = deferAfterPaint(() => {
      cancelPendingToggleRef.current = null;
      startTransition(() => {
        setOpen(next);
      });
    });
  }, []);

  const scheduleSetAuthMode = useCallback((mode: 'login' | 'register' | 'forgot-password') => {
    deferAfterPaint(() => {
      startTransition(() => setAuthMode(mode));
    });
  }, []);

  const loadAccountHistory = useCallback(async () => {
    if (!isAuthenticated || !userId) {
      startTransition(() => setMessages([]));
      return;
    }
    startTransition(() => setLoadingHistory(true));
    try {
      const res = await getUnifiedMessages('whatsapp', 25);
      const rows = Array.isArray(res?.messages) ? res.messages : [];
      if (rows.length > 0) {
        const ordered = [...rows]
          .sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime())
          .map(unifiedToFloatingMessage);
        startTransition(() => setMessages(ordered));
      } else {
        startTransition(() => setMessages([buildWelcomeMessage(userDisplayName)]));
      }
    } catch {
      startTransition(() => setMessages([buildWelcomeMessage(userDisplayName)]));
    } finally {
      startTransition(() => setLoadingHistory(false));
    }
  }, [isAuthenticated, userId, userDisplayName]);

  const syncLinkedAccount = useCallback(async (explicitPhone?: string) => {
    if (!isAuthenticated || !userId) {
      startTransition(() => setAccountLink(null));
      return;
    }
    startTransition(() => setSyncingAccount(true));
    try {
      const res = await syncWhatsAppAccountPhone({
        phone: explicitPhone || metaPhone || undefined,
        source: explicitPhone ? 'floating_widget' : 'login',
      });
      startTransition(() => {
        setAccountLink(res);
        if (res.phone_e164) {
          setLinkPhoneInput(res.phone_e164);
        }
      });
    } catch {
      // keep existing UI state if backend is restarting
    } finally {
      startTransition(() => setSyncingAccount(false));
    }
  }, [isAuthenticated, userId, metaPhone]);

  // Strictly clear & reload messages + account phone link whenever signed-in account changes
  useEffect(() => {
    if (!isAuthenticated || !userId) {
      setMessages([]);
      setAccountLink(null);
      setLinkPhoneInput('');
      setInput('');
      setPendingMedia((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      return;
    }
    if (!open) return;
    // Let the dialog shell paint first before kicking off network/state sync
    const cancel = deferAfterPaint(() => {
      void syncLinkedAccount();
      void loadAccountHistory();
    });
    return cancel;
  }, [isAuthenticated, userId, open, loadAccountHistory, syncLinkedAccount, setInput]);

  const sendAccountTextRef = useRef<(text: string, overrideLang?: MessagingLanguage) => Promise<void>>(
    async () => {},
  );
  const sendAccountMediaRef = useRef<
    (
      file: Blob,
      kind: 'image' | 'audio' | 'document',
      filename: string,
      caption: string,
      previewUrl?: string,
    ) => Promise<void>
  >(async () => {});
  const handleQuickButtonClick = useCallback((title: string) => {
    deferInputTask(() => sendAccountTextRef.current(title));
  }, []);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    const el = scrollRef.current;
    const rafId = window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [messages, open, busy]);

  useEffect(() => {
    return () => {
      cancelPendingToggleRef.current?.();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const clearPendingMedia = () => {
    if (pendingMedia?.previewUrl) {
      URL.revokeObjectURL(pendingMedia.previewUrl);
    }
    setPendingMedia(null);
  };

  const handleLinkPhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkPhoneInput.trim();
    if (!raw || linkingPhone) return;
    setLinkingPhone(true);
    try {
      const res = await syncWhatsAppAccountPhone({
        phone: raw,
        source: 'floating_widget',
      });
      setAccountLink(res);
      toast.success(`Linked ${res.phone_e164 || raw} to your BeeYield Dashboard & Ceba AI WhatsApp!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to link WhatsApp number';
      toast.error(msg);
    } finally {
      setLinkingPhone(false);
    }
  };

  const handleSignOut = async () => {
    await signOut('beeyield');
    setMessages([]);
    setAccountLink(null);
    clearPendingMedia();
    toast.info('Signed out of Ceba AI WhatsApp.');
  };

  const sendAccountText = async (text: string, overrideLang?: MessagingLanguage) => {
    const cleanText = text.trim();
    if (!cleanText || busy || !isAuthenticated) return;

    const targetLang = overrideLang || language;
    const userMsg: FloatingMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      time: formatTimeLabel(),
      text: cleanText,
    };
    startTransition(() => {
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setBusy(true);
    });

    try {
      // Allow browser to paint the cleared input, optimistic bubble, and spinner before network work
      await yieldToNextPaint();
      const dashboardWeather = await getLiveDashboardWeatherSnapshot().catch(() => null);
      const res = await testCebaMessaging({
        prompt: cleanText,
        message: cleanText,
        channel: 'whatsapp',
        language: targetLang,
        execute_tools: true,
        deliver: false,
        dashboard_weather: dashboardWeather,
      });
      const replyText =
        (typeof res.reply === 'string' && res.reply.trim()) ||
        'Ceba AI processed your request.';
      const createdAt = new Date().toISOString();
      startTransition(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            time: formatTimeLabel(),
            text: replyText,
            quickButtons: normalizeQuickButtons(res.buttons),
          },
        ]);
      });
      window.setTimeout(() => {
        recordWhatsAppTurnInLocalHistory({
          userId,
          conversationId: res.conversation_id,
          userPrompt: cleanText,
          assistantReply: replyText,
          createdAt,
        });
      }, 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Ceba AI server';
      toast.error(msg);
      startTransition(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            time: formatTimeLabel(),
            text: `⚠️ ${msg}`,
          },
        ]);
      });
    } finally {
      startTransition(() => setBusy(false));
    }
  };

  const sendAccountMedia = async (
    file: Blob,
    kind: 'image' | 'audio' | 'document',
    filename: string,
    caption: string,
    previewUrl?: string,
  ) => {
    if (!isAuthenticated || busy) return;
    if (file.size > MAX_MEDIA_BYTES) {
      toast.error('File exceeds the 10 MB upload limit.');
      return;
    }

    const userMsg: FloatingMessage = {
      id: `um-${Date.now()}`,
      role: 'user',
      time: formatTimeLabel(),
      mediaType: kind,
      mediaPreviewUrl: previewUrl,
      mediaName: filename,
      text:
        caption.trim() ||
        (kind === 'image'
          ? `📷 Uploaded comb/hive photo (${filename})`
          : kind === 'document'
            ? `📄 Uploaded document (${filename})`
            : `🎙️ Sent audio (${filename})`),
    };
    startTransition(() => {
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setPendingMedia(null);
      setBusy(true);
    });

    try {
      // Allow browser to paint the optimistic attachment bubble & spinner before base64 encoding
      await yieldToNextPaint();
      const b64 = await readFileAsBase64(file);
      const ext = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() || '' : '';
      const docExtMime: Record<string, string> = {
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
      const mimeType =
        file.type ||
        (kind === 'image'
          ? 'image/jpeg'
          : kind === 'document'
            ? docExtMime[ext] || 'application/pdf'
            : 'audio/webm');
      const res = await analyzeCebaMedia({
        mediaType: kind,
        mediaBase64: b64,
        mimeType,
        filename,
        caption: caption.trim() || undefined,
        channel: 'whatsapp',
        deliverToChannel: false,
      });
      const analysis = (res.analysis || null) as Record<string, unknown> | null;
      const fusion = (res.fusion || null) as Record<string, unknown> | null;
      const replyText = String(res.reply || 'Media analyzed.');
      const historyPrompt =
        res.transcript && typeof res.transcript === 'string' && res.transcript.trim()
          ? `${userMsg.text}\n🎙️ "${res.transcript.trim()}"`
          : userMsg.text;
      const createdAt = new Date().toISOString();
      startTransition(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: `am-${Date.now()}`,
            role: 'assistant',
            time: formatTimeLabel(),
            mediaType: kind,
            text: replyText,
            analysis,
            fusion,
            quickButtons: normalizeQuickButtons(res.quick_reply_buttons),
          },
        ]);
      });
      window.setTimeout(() => {
        recordWhatsAppTurnInLocalHistory({
          userId,
          conversationId: res.conversation_id,
          userPrompt: historyPrompt,
          assistantReply: replyText,
          createdAt,
        });
      }, 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Media analysis failed';
      toast.error(msg);
      startTransition(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: `errm-${Date.now()}`,
            role: 'assistant',
            time: formatTimeLabel(),
            text: `⚠️ ${msg}`,
          },
        ]);
      });
    } finally {
      startTransition(() => setBusy(false));
    }
  };

  const handleSubmitDraft = useCallback(
    (rawDraft: string) => {
      if (!isAuthenticated || busy) return;
      if (pendingMedia) {
        const { file, kind, previewUrl } = pendingMedia;
        deferInputTask(() => sendAccountMediaRef.current(file, kind, file.name, rawDraft, previewUrl));
        return;
      }
      deferInputTask(() => sendAccountTextRef.current(rawDraft));
    },
    [isAuthenticated, busy, pendingMedia],
  );

  const handleFilePick = (kind: 'image' | 'audio' | 'document', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_MEDIA_BYTES) {
      toast.error('Please pick a file smaller than 10 MB.');
      return;
    }
    deferInputTask(() => {
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
      startTransition(() => {
        clearPendingMedia();
        setPendingMedia({ file, kind, previewUrl });
      });
    });
  };

  const handleToggleMic = async () => {
    if (!isAuthenticated) return;
    if (recording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Microphone recording is not supported in this browser. Use audio upload instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordSeconds(0);
        if (blob.size > 200) {
          void sendAccountMedia(blob, 'audio', `voice-note-${Date.now()}.webm`, draftRef.current);
        } else {
          toast.info('Recording was too short. Hold for 2 to 5 seconds and try again.');
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      toast.error('Microphone permission denied. Allow mic access or upload an audio file.');
    }
  };

  sendAccountTextRef.current = sendAccountText;
  sendAccountMediaRef.current = sendAccountMedia;

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end font-sans">
      {open && (
        <div
          className="mb-3 flex h-[580px] max-h-[82vh] w-[390px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-emerald-900/15 bg-[#ECE5DD] shadow-2xl"
          role="dialog"
          aria-label="Ceba AI WhatsApp Agent"
        >
          {/* WhatsApp Header */}
          <div className="flex items-center justify-between bg-[#075E54] px-3.5 py-2.5 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-inner">
                <MessageCircle className="h-5 w-5" />
                <span
                  className={cn(
                    'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#075E54]',
                    isAuthenticated ? 'bg-lime-300' : 'bg-amber-300',
                  )}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold leading-tight">Ceba AI · WhatsApp</span>
                  {isAuthenticated ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-400/25 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-100">
                      <UserCheck className="h-2.5 w-2.5" />
                      Private
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-400/25 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-100">
                      Free Try
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-emerald-100/85">
                  {isAuthenticated
                    ? `${beeyieldUser?.email || userDisplayName}`
                    : 'Try Ceba AI & 10s BeeSound free — or sign in'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {isAuthenticated && (
                <>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as MessagingLanguage)}
                    aria-label="Response language"
                    className="rounded-md bg-white/15 px-1.5 py-1 text-[11px] font-medium text-white outline-none hover:bg-white/25"
                  >
                    <option value="auto" className="text-slate-900">Auto</option>
                    <option value="en" className="text-slate-900">EN</option>
                    <option value="sw" className="text-slate-900">SW</option>
                    <option value="sheng" className="text-slate-900">Sheng</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => deferInputTask(() => loadAccountHistory())}
                    title="Refresh my WhatsApp history"
                    className="rounded-md p-1.5 text-emerald-100 hover:bg-white/15 cursor-pointer touch-manipulation"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', loadingHistory && 'animate-spin')} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deferInputTask(() => handleSignOut())}
                    title="Sign out"
                    className="rounded-md p-1.5 text-emerald-100 hover:bg-white/15 cursor-pointer touch-manipulation"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => scheduleSetOpen(false)}
                title="Minimize"
                className="rounded-md p-1.5 text-emerald-100 hover:bg-white/15 cursor-pointer touch-manipulation"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* UNAUTHENTICATED VALUE-FIRST DRAWER: Default 'Try Ceba AI Free / Quick Help' + Secondary 'Sign In' */}
          {!isAuthenticated ? (
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#F7F5F0] p-3.5">
              {/* Top 2-Tab Switcher */}
              {!needsBeeYieldActivation && (
                <div className="grid grid-cols-2 rounded-xl bg-white border border-emerald-900/10 p-1 text-xs font-bold shadow-2xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setGuestDrawerTab('try')}
                    className={cn(
                      'rounded-lg py-1.5 transition-colors cursor-pointer touch-manipulation',
                      guestDrawerTab === 'try'
                        ? 'bg-beeyield-green text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    Try Ceba AI Free
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestDrawerTab('signin')}
                    className={cn(
                      'rounded-lg py-1.5 transition-colors cursor-pointer touch-manipulation',
                      guestDrawerTab === 'signin'
                        ? 'bg-[#075E54] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    Apiary Sign In
                  </button>
                </div>
              )}

              {needsBeeYieldActivation ? (
                <div className="my-auto rounded-2xl border border-amber-300/80 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Activate your BeeYield Dashboard workspace
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Signed in as <strong>{beeyieldUser?.email}</strong>. Activate your BeeYield Dashboard workspace to access Ceba AI WhatsApp, apiaries, and hives.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate('/beeyield-dashboard?tab=whatsapp');
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-beeyield-green px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-beeyield-green/90 cursor-pointer"
                    >
                      Activate BeeYield Workspace
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Sign in with a different BeeYield account
                    </button>
                  </div>
                </div>
              ) : guestDrawerTab === 'try' ? (
                <div className="space-y-3">
                  {/* 3-Path Quick Intent Router */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <Link
                      to="/pollination-request"
                      onClick={() => scheduleSetOpen(false)}
                      className="rounded-xl bg-white border border-emerald-200 px-2 py-2 text-center text-[11px] font-bold text-emerald-950 hover:bg-emerald-50 transition-colors"
                    >
                      Hive Quote
                    </Link>
                    <Link
                      to="/shop"
                      onClick={() => scheduleSetOpen(false)}
                      className="rounded-xl bg-white border border-amber-200 px-2 py-2 text-center text-[11px] font-bold text-amber-950 hover:bg-amber-50 transition-colors"
                    >
                      Raw Honey
                    </Link>
                    <a
                      href="https://wa.me/254742004187?text=Hello%20BeeYield%20Team%2C%20I%20would%20like%20assistance%20with%20pollination%2C%20bee%20health%2C%20or%20raw%20honey."
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        trackWhatsAppClick('floating_widget_direct');
                        trackLead({ source: 'floating_widget_whatsapp', currency: 'KES', value: 1 });
                      }}
                      className="rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] px-2 py-2 text-center text-[11px] font-bold text-white transition-colors"
                    >
                      Team Chat
                    </a>
                  </div>

                  {/* Zero-Auth Live Ceba AI + 10s BeeSound + Optical Gate Sandbox */}
                  <PublicCebaBeeSoundSandbox surface="floating_widget" defaultTab="chat" compact />
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm space-y-3.5">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-[#075E54]">
                      <Lock className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        BeeYield Dashboard {authMode === 'register' ? 'Sign Up' : authMode === 'forgot-password' ? 'Reset Password' : 'Sign In'}
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                        Ceba AI WhatsApp uses your <strong>BeeYield Dashboard</strong> account so hive alerts, comb scans, and hourly reports stay linked to your apiaries.
                      </p>
                    </div>
                  </div>

                  {authMode !== 'forgot-password' && (
                    <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => scheduleSetAuthMode('login')}
                        className={cn(
                          'rounded-lg py-1.5 transition-colors cursor-pointer touch-manipulation',
                          authMode === 'login'
                            ? 'bg-white text-[#075E54] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900',
                        )}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => scheduleSetAuthMode('register')}
                        className={cn(
                          'rounded-lg py-1.5 transition-colors cursor-pointer touch-manipulation',
                          authMode === 'register'
                            ? 'bg-white text-[#075E54] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900',
                        )}
                      >
                        Sign Up
                      </button>
                    </div>
                  )}

                  {authMode === 'login' && (
                    <BeeYieldLoginForm
                      compact
                      idPrefix="wa-widget-login"
                      returnTo={widgetReturnTo}
                      onSuccess={() => toast.success('Signed in to BeeYield! Loading your Ceba AI WhatsApp…')}
                      onSwitchToRegister={() => setAuthMode('register')}
                      onForgotPassword={() => setAuthMode('forgot-password')}
                    />
                  )}

                  {authMode === 'register' && (
                    <BeeYieldRegisterForm
                      compact
                      idPrefix="wa-widget-reg"
                      returnTo={widgetReturnTo}
                      onSuccess={() => {
                        toast.success('BeeYield account created! Sign in to open Ceba AI WhatsApp.');
                        setAuthMode('login');
                      }}
                      onSwitchToLogin={() => setAuthMode('login')}
                    />
                  )}

                  {authMode === 'forgot-password' && (
                    <BeeYieldForgotPasswordForm
                      compact
                      idPrefix="wa-widget-forgot"
                      onBackToLogin={() => setAuthMode('login')}
                    />
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/beeyield-login?returnTo=${whatsappReturnToQuery}`);
                      }}
                      className="font-semibold text-[#075E54] hover:underline cursor-pointer"
                    >
                      Open BeeYield Sign In Page →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/beeyield-login?mode=register&returnTo=${whatsappReturnToQuery}`);
                      }}
                      className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                    >
                      Full Sign Up
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Account Isolation, Dashboard Link & Quick Chips Bar */}
              <div className="border-b border-black/10 bg-[#F7F5F0] px-2.5 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-800 truncate">
                    <ShieldCheck className="h-3 w-3 shrink-0" />
                    {accountLink?.phone_e164 ? (
                      <span className="truncate">
                        {accountLink.phone_e164} · {accountLink.total_apiaries} Apiar{accountLink.total_apiaries === 1 ? 'y' : 'ies'} · {accountLink.total_hives} Hive{accountLink.total_hives === 1 ? '' : 's'}
                      </span>
                    ) : syncingAccount ? (
                      <span>Matching BeeYield account…</span>
                    ) : (
                      <span className="truncate">Scoped to {userDisplayName}&apos;s Account</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate('/beeyield-dashboard');
                    }}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#075E54] hover:bg-emerald-200 cursor-pointer"
                  >
                    Dashboard
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                </div>

                {/* For email-signup accounts without a linked phone yet: 1-tap WhatsApp linking */}
                {!syncingAccount && accountLink && !accountLink.phone_e164 && (
                  <form
                    onSubmit={handleLinkPhoneSubmit}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1.5"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <input
                      type="tel"
                      value={linkPhoneInput}
                      onChange={(e) => setLinkPhoneInput(e.target.value)}
                      placeholder="Link WhatsApp (+2547...)"
                      className="min-w-0 flex-1 bg-transparent text-[11px] text-slate-900 placeholder:text-amber-700/70 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={linkingPhone || !linkPhoneInput.trim()}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-[#075E54] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#064d45] disabled:opacity-50"
                    >
                      <Link2 className="h-2.5 w-2.5" />
                      {linkingPhone ? 'Linking…' : 'Link'}
                    </button>
                  </form>
                )}

                <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {ACCOUNT_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={busy}
                      onClick={() => deferInputTask(() => sendAccountText(chip.message, chip.language))}
                      className="shrink-0 rounded-full border border-emerald-700/20 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-950 shadow-sm transition hover:bg-emerald-50 disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Authenticated Individual Chat Thread */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(7, 94, 84, 0.06) 1px, transparent 1px)',
                  backgroundSize: '16px 16px',
                }}
              >
                {loadingHistory && messages.length === 0 ? (
                  <div className="flex items-center justify-center py-10 text-xs text-slate-500 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#075E54]" />
                    <span>Loading your WhatsApp history…</span>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const hasQuickButtons = Boolean(
                      msg.role === 'assistant' && msg.quickButtons && msg.quickButtons.length > 0,
                    );
                    return (
                      <FloatingMessageItem
                        key={msg.id}
                        msg={msg}
                        quickButtonsDisabled={hasQuickButtons ? busy : false}
                        onQuickButtonClick={handleQuickButtonClick}
                      />
                    );
                  })
                )}

                {busy && (
                  <div className="flex items-start">
                    <div className="inline-flex items-center gap-2 rounded-xl rounded-tl-none bg-white px-3 py-2 text-xs text-slate-600 shadow-sm">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#075E54]" />
                      <span>Ceba AI is checking your apiary data…</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Pending Media Preview */}
              {pendingMedia && (
                <div className="flex items-center justify-between border-t border-black/10 bg-emerald-50 px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {pendingMedia.previewUrl ? (
                      <img
                        src={pendingMedia.previewUrl}
                        alt="Preview"
                        width={32}
                        height={32}
                        loading="lazy"
                        decoding="async"
                        className="h-8 w-8 rounded object-cover border border-emerald-300"
                      />
                    ) : pendingMedia.kind === 'document' ? (
                      <FileText className="h-5 w-5 shrink-0 text-sky-700" />
                    ) : (
                      <FileAudio className="h-5 w-5 shrink-0 text-emerald-700" />
                    )}
                    <span className="truncate font-medium text-emerald-950">
                      {pendingMedia.file.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={clearPendingMedia}
                    className="rounded p-1 text-slate-500 hover:bg-emerald-100 hover:text-slate-900"
                    title="Remove attachment"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Authenticated Multimodal Composer */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFilePick('image', e)}
              />
              <input
                ref={documentInputRef}
                type="file"
                accept=".pdf,.txt,.csv,.md,.json,.doc,.docx,.xls,.xlsx,application/pdf,text/plain,text/csv,text/markdown,application/json,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => handleFilePick('document', e)}
              />
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.opus,.m4a,.webm,.aac,.amr"
                className="hidden"
                onChange={(e) => handleFilePick('audio', e)}
              />
              <FloatingComposerBar
                busy={busy}
                recording={recording}
                recordSeconds={recordSeconds}
                hasPendingMedia={Boolean(pendingMedia)}
                clearSignal={clearSignal}
                draftRef={draftRef}
                onSubmitDraft={handleSubmitDraft}
                onToggleMic={() => void handleToggleMic()}
                onPickImage={() => imageInputRef.current?.click()}
                onPickDocument={() => documentInputRef.current?.click()}
                onPickAudio={() => audioInputRef.current?.click()}
              />
            </>
          )}
        </div>
      )}

      {/* Floating WhatsApp Trigger Pill (hidden on <1024px organic pages where MobileOrganicStickyBar handles bottom bar) */}
      <button
        type="button"
        onClick={() => scheduleSetOpen((prev) => !prev)}
        aria-label={open ? 'Close Ceba AI WhatsApp' : 'Open Ceba AI WhatsApp'}
        className={cn(
          'group relative items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-bold text-white shadow-[0_8px_28px_rgba(37,211,102,0.45)] transition-colors hover:bg-[#1EBE5B] active:scale-[0.98] cursor-pointer touch-manipulation select-none',
          isOrganicStickyMobileRoute && !open ? 'hidden lg:flex' : 'flex',
        )}
      >
        {open ? (
          <X className="h-5 w-5 pointer-events-none" />
        ) : (
          <MessageCircle className="h-5 w-5 pointer-events-none" />
        )}
        <span className="pointer-events-none">{open ? 'Close Ceba AI' : 'Ceba AI WhatsApp'}</span>
        {!open && (
          <span className="flex h-2.5 w-2.5 pointer-events-none">
            <span className="absolute inline-flex h-2.5 w-2.5 animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
          </span>
        )}
      </button>
    </div>
  );
});
FloatingWhatsAppCebaWidget.displayName = 'FloatingWhatsAppCebaWidget';

export default FloatingWhatsAppCebaWidget;
