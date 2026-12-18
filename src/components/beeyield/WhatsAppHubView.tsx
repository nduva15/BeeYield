import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  CloudSun,
  ExternalLink,
  History,
  Info,
  Loader2,
  MessageCircle,
  Moon,
  Phone,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Terminal,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { PageHeader } from '@/components/beeyield/GlassTheme';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  askCebaOnWhatsApp,
  confirmWhatsAppVerification,
  getWhatsAppMessages,
  getWhatsAppSettings,
  requestWhatsAppVerification,
  sendWhatsAppUpdate,
  updateWhatsAppSettings,
  type WhatsAppLanguage,
  type WhatsAppMessage,
  type WhatsAppMessageCategory,
  type WhatsAppProviderStatus,
  type WhatsAppSettings,
} from '@/services/whatsappService';

export interface WhatsAppHubViewProps {
  onTabChange?: (tab: string, message?: string, action?: string) => void;
  embedded?: boolean;
}

type SubTab = 'setup' | 'ceba' | 'dispatch';
type HistoryFilter = 'all' | 'ceba' | 'alerts';

const DEFAULT_SETTINGS: WhatsAppSettings = {
  phone_e164: null,
  phone_verified: false,
  enabled: false,
  daily_briefing_enabled: true,
  daily_briefing_hour: 7,
  weather_alerts_enabled: true,
  hive_alerts_enabled: true,
  hourly_report_enabled: false,
  ceba_chat_enabled: true,
  preferred_language: 'auto',
  quiet_hours_start: null,
  quiet_hours_end: null,
};

const BRIEFING_HOURS = Array.from({ length: 17 }, (_, i) => i + 5); // 05:00 - 21:00
const ALL_HOURS = Array.from({ length: 24 }, (_, i) => i);

const QUICK_PROMPTS: { label: string; prompt: string }[] = [
  {
    label: "Today's hourly data points report",
    prompt: "Today's hourly data points report",
  },
  {
    label: 'Can my bees fly right now?',
    prompt: 'Can my bees fly right now?',
  },
  {
    label: 'Varroa & hive health checklist',
    prompt: 'Varroa & hive health checklist',
  },
  {
    label: 'Ripoti ya leo kwa Kiswahili',
    prompt: 'Ripoti ya leo kwa Kiswahili',
  },
];

const SUPPORTED_COMMANDS: { cmd: string; desc: string }[] = [
  { cmd: 'BRIEF', desc: 'Instant daily colony & weather briefing' },
  { cmd: 'STATUS', desc: 'Live apiary, hive & flight window check' },
  { cmd: '1 / 2', desc: 'Confirm (1) or mark false alarm (2) on alerts' },
  { cmd: 'STOP', desc: 'Pause all outbound WhatsApp messages' },
  { cmd: 'START', desc: 'Resume outbound WhatsApp alerts & briefs' },
];

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const withBody = err as { responseBody?: { error?: string; detail?: string; message?: string }; message?: string };
    const apiErr = withBody.responseBody?.error || withBody.responseBody?.detail || withBody.responseBody?.message;
    if (apiErr) return apiErr;
    if (withBody.message) return withBody.message;
  }
  return fallback;
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function renderWhatsAppFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(1, -1)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getProviderBadgeMeta(provider: WhatsAppProviderStatus | null): {
  label: string;
  isLive: boolean;
} {
  if (!provider || !provider.configured || provider.provider === 'dry_run') {
    return {
      label: 'Dry-Run Preview — Add Meta/Twilio env vars to send live',
      isLive: false,
    };
  }
  const name = (provider.provider || '').toLowerCase();
  if (name === 'meta_cloud' || name === 'meta') {
    return { label: 'Meta Cloud API Live', isLive: true };
  }
  if (name === 'twilio') {
    return { label: 'Twilio Live', isLive: true };
  }
  return {
    label: 'Dry-Run Preview — Add Meta/Twilio env vars to send live',
    isLive: false,
  };
}

function formatMessageTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return format(d, 'HH:mm');
  } catch {
    return '';
  }
}

function formatRelativeTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return '';
  }
}

function isCebaMessage(msg: WhatsAppMessage): boolean {
  const cat = (msg.category || '').toLowerCase();
  return msg.direction === 'inbound' || cat === 'ceba_chat';
}

function isAlertOrBriefingMessage(msg: WhatsAppMessage): boolean {
  const cat = (msg.category || '').toLowerCase();
  return (
    cat === 'daily_briefing' ||
    cat === 'weather_alert' ||
    cat === 'hive_alert' ||
    cat === 'hourly_report'
  );
}

function getCategoryLabel(msg: WhatsAppMessage): string {
  const cat = (msg.category || '').toLowerCase();
  switch (cat) {
    case 'daily_briefing':
      return 'Daily Briefing';
    case 'weather_alert':
      return 'Weather & Flight';
    case 'hive_alert':
      return 'Colony Alert';
    case 'hourly_report':
      return 'Hourly Data';
    case 'ceba_chat':
      return 'CEBA AI';
    case 'verification':
      return 'Verification';
    case 'system':
      return 'System Update';
    default:
      return msg.direction === 'inbound' ? 'Inbound' : 'Outbound';
  }
}

const WhatsAppHubView: React.FC<WhatsAppHubViewProps> = ({ embedded = false }) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('setup');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [settings, setSettings] = useState<WhatsAppSettings>(DEFAULT_SETTINGS);
  const [provider, setProvider] = useState<WhatsAppProviderStatus | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [previewMessages, setPreviewMessages] = useState<WhatsAppMessage[]>([]);

  // Setup & verification state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [dryRunCode, setDryRunCode] = useState<string | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [confirmingOtp, setConfirmingOtp] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // CEBA AI chat state
  const [cebaPrompt, setCebaPrompt] = useState('');
  const [deliverToWhatsapp, setDeliverToWhatsapp] = useState(false);
  const [askingCeba, setAskingCeba] = useState(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Send Update & History state
  const [dispatchingCategory, setDispatchingCategory] = useState<WhatsAppMessageCategory | null>(null);
  const [customMessage, setCustomMessage] = useState('');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setLoadError(null);
    try {
      const [settingsRes, messagesRes] = await Promise.all([
        getWhatsAppSettings(),
        getWhatsAppMessages(50).catch(() => ({ messages: [] as WhatsAppMessage[] })),
      ]);

      if (settingsRes?.settings) {
        const merged = { ...DEFAULT_SETTINGS, ...settingsRes.settings };
        setSettings(merged);
        setPhoneInput(merged.phone_e164 || '');
      }
      setProvider(settingsRes?.provider_status ?? null);
      setMessages(Array.isArray(messagesRes?.messages) ? messagesRes.messages : []);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load WhatsApp configuration');
      setLoadError(msg);
      if (!silent) {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const refreshMessages = useCallback(async () => {
    try {
      const res = await getWhatsAppMessages(50);
      setMessages(Array.isArray(res?.messages) ? res.messages : []);
    } catch {
      // non-blocking refresh
    }
  }, []);

  const providerBadge = useMemo(() => getProviderBadgeMeta(provider), [provider]);

  const waMeHref = useMemo(() => {
    const raw = provider?.display_phone?.trim();
    if (!raw) return null;
    const digits = raw.replace(/[^\d]/g, '');
    return digits ? `https://wa.me/${digits}` : null;
  }, [provider?.display_phone]);

  const orderedThreadMessages = useMemo(() => {
    const combined = [...messages, ...previewMessages];
    return combined.sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages, previewMessages]);

  const filteredHistoryMessages = useMemo(() => {
    const desc = [...messages].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (historyFilter === 'ceba') return desc.filter(isCebaMessage);
    if (historyFilter === 'alerts') return desc.filter(isAlertOrBriefingMessage);
    return desc;
  }, [messages, historyFilter]);

  const handlePatchSettings = async (patch: Partial<WhatsAppSettings>, successToast?: string) => {
    const prev = settings;
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    setSavingSettings(true);
    try {
      const res = await updateWhatsAppSettings(patch);
      if (res?.settings) {
        setSettings({ ...DEFAULT_SETTINGS, ...res.settings });
      }
      if (res?.provider_status) {
        setProvider(res.provider_status);
      }
      if (successToast) toast.success(successToast);
    } catch (err) {
      setSettings(prev);
      toast.error(getApiErrorMessage(err, 'Failed to save WhatsApp settings'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSavePreferences = async () => {
    await handlePatchSettings(
      {
        preferred_language: settings.preferred_language,
        enabled: settings.enabled,
        daily_briefing_enabled: settings.daily_briefing_enabled,
        daily_briefing_hour: settings.daily_briefing_hour,
        weather_alerts_enabled: settings.weather_alerts_enabled,
        hive_alerts_enabled: settings.hive_alerts_enabled,
        hourly_report_enabled: settings.hourly_report_enabled,
        ceba_chat_enabled: settings.ceba_chat_enabled,
        quiet_hours_start: settings.quiet_hours_start ?? null,
        quiet_hours_end: settings.quiet_hours_end ?? null,
      },
      'WhatsApp alert preferences saved'
    );
  };

  const handleSaveAndRequestOtp = async () => {
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      toast.error('Enter a WhatsApp phone number first (e.g. +254 7XX XXX XXX or 07XX...)');
      return;
    }
    setRequestingOtp(true);
    try {
      const res = await requestWhatsAppVerification(trimmed);
      setOtpRequested(true);
      setDryRunCode(res.dry_run_code ?? null);
      setSettings((prev) => ({
        ...prev,
        phone_e164: res.phone_e164 || trimmed,
        phone_verified: false,
      }));
      if (res.phone_e164) {
        setPhoneInput(res.phone_e164);
      }
      toast.success(
        res.dry_run_code
          ? `Dry-run verification code generated: ${res.dry_run_code}`
          : '6-digit verification code sent to your WhatsApp'
      );
      void refreshMessages();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not send verification code'));
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      toast.error('Enter the 6-digit verification code');
      return;
    }
    setConfirmingOtp(true);
    try {
      const res = await confirmWhatsAppVerification(code);
      if (res.settings) {
        setSettings({ ...DEFAULT_SETTINGS, ...res.settings });
      } else {
        setSettings((prev) => ({
          ...prev,
          phone_verified: Boolean(res.verified),
          enabled: Boolean(res.verified) || prev.enabled,
        }));
      }
      if (res.verified) {
        setOtpRequested(false);
        setOtpInput('');
        setDryRunCode(null);
        toast.success('WhatsApp number verified!');
      } else {
        toast.error('Verification code did not match');
      }
      void refreshMessages();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid or expired verification code'));
    } finally {
      setConfirmingOtp(false);
    }
  };

  const handleQuickDispatch = async (
    category: WhatsAppMessageCategory,
    label: string,
    body?: string
  ) => {
    setDispatchingCategory(category);
    try {
      const res = await sendWhatsAppUpdate({
        category,
        message: body,
        language: (settings.preferred_language as WhatsAppLanguage) || 'auto',
      });
      const isDry =
        res.status === 'dry_run' ||
        res.delivery?.provider === 'dry_run' ||
        res.delivery?.status === 'dry_run';
      if (isDry) {
        toast.success(`${label} logged in Dry-Run preview`);
      } else {
        toast.success(`${label} dispatched to WhatsApp`);
      }
      if (category === 'system' && body) {
        setCustomMessage('');
      }
      await refreshMessages();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to send ${label}`));
    } finally {
      setDispatchingCategory(null);
    }
  };

  const handleAskCeba = async (promptText?: string) => {
    const query = (promptText ?? cebaPrompt).trim();
    if (!query) return;
    setAskingCeba(true);
    try {
      const res = await askCebaOnWhatsApp(
        query,
        deliverToWhatsapp,
        (settings.preferred_language as WhatsAppLanguage) || 'auto'
      );
      if (!promptText) setCebaPrompt('');

      const deliveredOnWhatsapp = Boolean(deliverToWhatsapp && settings.phone_verified && res.delivery);
      if (deliveredOnWhatsapp) {
        // Add user prompt bubble to preview and refresh persisted outbound message
        const nowIso = new Date().toISOString();
        setPreviewMessages((prev) => [
          ...prev,
          {
            id: `preview-in-${Date.now()}`,
            direction: 'inbound',
            category: 'ceba_chat',
            body: query,
            status: 'delivered',
            created_at: nowIso,
          },
        ]);
        await refreshMessages();
        const isDry = res.delivery?.provider === 'dry_run' || res.delivery?.status === 'dry_run';
        toast.success(isDry ? 'CEBA replied & logged (Dry-Run)' : 'CEBA reply sent to your WhatsApp');
      } else {
        const nowMs = Date.now();
        setPreviewMessages((prev) => [
          ...prev,
          {
            id: `preview-in-${nowMs}`,
            direction: 'inbound',
            category: 'ceba_chat',
            body: query,
            status: 'delivered',
            created_at: new Date(nowMs).toISOString(),
          },
          {
            id: `preview-out-${nowMs + 1}`,
            direction: 'outbound',
            category: 'ceba_chat',
            body: res.reply,
            status: 'dry_run',
            ceba_provider: res.ceba_provider,
            created_at: new Date(nowMs + 1).toISOString(),
          },
        ]);
        toast.success('CEBA generated a WhatsApp-formatted reply');
      }

      setTimeout(() => {
        threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'CEBA WhatsApp request failed'));
    } finally {
      setAskingCeba(false);
    }
  };

  const alertToggles: {
    key: keyof Pick<
      WhatsAppSettings,
      | 'enabled'
      | 'daily_briefing_enabled'
      | 'weather_alerts_enabled'
      | 'hive_alerts_enabled'
      | 'hourly_report_enabled'
      | 'ceba_chat_enabled'
    >;
    title: string;
    description: string;
    highlight?: boolean;
  }[] = [
    {
      key: 'enabled',
      title: 'Master Enabled',
      description: 'Global on/off switch for all BeeYield WhatsApp alerts, briefings, and bot replies.',
      highlight: true,
    },
    {
      key: 'daily_briefing_enabled',
      title: 'Daily Morning Briefing',
      description: 'Scheduled apiary weather window, colony health summary, and today’s top field priority.',
    },
    {
      key: 'weather_alerts_enabled',
      title: 'Weather & Wind Flight Alerts',
      description: 'Early alerts for high wind gusts, rain onset, heat stress, and flight window closures.',
    },
    {
      key: 'hive_alerts_enabled',
      title: 'Hive & Colony Alerts',
      description: 'Swarm risk, queenless indicators, brood temperature drift, and Varroa threshold warnings.',
    },
    {
      key: 'hourly_report_enabled',
      title: 'Hourly Data Points Summary',
      description: 'Digest of hourly microclimate, VPM flight, and sensor data points across your apiaries.',
    },
    {
      key: 'ceba_chat_enabled',
      title: '2-Way CEBA AI Chat on WhatsApp',
      description: 'Ask CEBA questions directly from WhatsApp in English or Kiswahili and use quick commands.',
    },
  ];

  return (
    <div className={cn('w-full space-y-5 sm:space-y-6 pb-10', !embedded && 'p-4 sm:p-6')}>
      {/* Header */}
      <PageHeader
        icon={MessageCircle}
        label="WhatsApp & CEBA Bot"
        color="text-emerald-600 dark:text-emerald-400"
        bg="bg-emerald-50 dark:bg-emerald-500/15"
        borderColor="border-emerald-200 dark:border-emerald-500/30"
        title={
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            WhatsApp Alerts &amp; 2-Way CEBA AI
          </span>
        }
        subtitle="Receive morning colony briefings, wind & swarm alerts, hourly data digests, and chat directly with CEBA in English or Kiswahili."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleQuickDispatch('daily_briefing', 'Daily Briefing')}
              disabled={dispatchingCategory !== null || loading}
              className="h-9 px-3.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {dispatchingCategory === 'daily_briefing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Send Daily Briefing Now</span>
            </button>

            {waMeHref && (
              <a
                href={waMeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Open WhatsApp</span>
                <ExternalLink className="w-3 h-3 opacity-75" />
              </a>
            )}

            <button
              type="button"
              onClick={() => void loadAll(true)}
              disabled={refreshing}
              className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted/60 text-foreground text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              title="Refresh WhatsApp status and history"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {/* Status Strip */}
      <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Provider status badge */}
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
              providerBadge.isLive
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
            )}
          >
            <Radio className={cn('w-3.5 h-3.5', providerBadge.isLive ? 'text-emerald-500' : 'text-amber-500')} />
            <span>{providerBadge.label}</span>
          </span>

          {/* Phone verification badge */}
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
              settings.phone_verified
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                : settings.phone_e164
                  ? 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-700'
            )}
          >
            {settings.phone_verified ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Phone className="w-3.5 h-3.5" />
            )}
            <span>
              {settings.phone_verified
                ? `Verified · ${settings.phone_e164}`
                : settings.phone_e164
                  ? `Pending Verification · ${settings.phone_e164}`
                  : 'No WhatsApp number linked'}
            </span>
          </span>

          {settings.phone_verified && !settings.enabled && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span>Paused (Reply START or toggle Master Enabled)</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {provider?.display_phone && (
            <span className="font-mono text-stone-600 dark:text-stone-300">
              Bot Line: <strong className="text-foreground">{provider.display_phone}</strong>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            Briefing at{' '}
            <strong className="text-foreground">
              {formatHourLabel(settings.daily_briefing_hour ?? 7)} UTC
            </strong>
          </span>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-700/50 p-3.5 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAll(false)}
            className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-500 shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* 3 Pill Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-border bg-stone-100/80 dark:bg-stone-900/60 w-fit max-w-full">
        {(
          [
            { id: 'setup', label: 'Setup & Alerts', icon: Sliders },
            { id: 'ceba', label: 'CEBA AI on WhatsApp', icon: Bot },
            { id: 'dispatch', label: 'Send Update & History', icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer',
                active
                  ? 'bg-stone-900 text-white dark:bg-emerald-600 shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-stone-800/70'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">Loading WhatsApp workspace...</p>
        </div>
      ) : (
        <>
          {/* TAB 1: SETUP & ALERTS */}
          {activeSubTab === 'setup' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Column: Phone Verification & Schedule */}
              <div className="lg:col-span-5 space-y-5">
                {/* Phone & OTP Card */}
                <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                        <Phone className="w-4 h-4 text-emerald-600" />
                        WhatsApp Number &amp; Verification
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        Link your Kenyan or international WhatsApp number (+254 7XX XXX XXX or 07XX...).
                      </p>
                    </div>
                    {settings.phone_verified && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold border border-emerald-200 dark:border-emerald-700/60 shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="wa-phone-input" className="text-xs font-semibold text-foreground">
                      WhatsApp Phone Number
                    </label>
                    <input
                      id="wa-phone-input"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+254 7XX XXX XXX or 07XX XXX XXX"
                      className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveAndRequestOtp()}
                    disabled={requestingOtp}
                    className="w-full h-10 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {requestingOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>Save &amp; Request Verification Code</span>
                  </button>

                  {dryRunCode && (
                    <div className="rounded-xl border border-amber-300/70 bg-amber-50/80 dark:bg-amber-950/35 dark:border-amber-700/60 p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                        <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Dry-Run Verification Preview</span>
                      </div>
                      <p className="text-xs text-amber-800 dark:text-amber-300">
                        No live provider configured yet. Click to autofill preview code:{' '}
                        <button
                          type="button"
                          onClick={() => setOtpInput(dryRunCode)}
                          className="font-mono font-bold px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/60 text-amber-950 dark:text-amber-100 hover:underline cursor-pointer"
                          title="Click to autofill code"
                        >
                          {dryRunCode}
                        </button>
                      </p>
                    </div>
                  )}

                  {(otpRequested || (settings.phone_e164 && !settings.phone_verified)) && (
                    <form onSubmit={handleConfirmOtp} className="pt-2 border-t border-border space-y-2.5">
                      <label htmlFor="wa-otp-input" className="text-xs font-semibold text-foreground block">
                        Enter 6-Digit Verification Code
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="wa-otp-input"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/[^\d]/g, ''))}
                          placeholder="123456"
                          className="flex-1 h-10 px-3 rounded-lg border border-border bg-background text-sm font-mono tracking-widest text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                        <button
                          type="submit"
                          disabled={confirmingOtp || otpInput.trim().length !== 6}
                          className="h-10 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {confirmingOtp ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Confirm</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Language, Briefing Time & Quiet Hours */}
                <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                      <Sun className="w-4 h-4 text-amber-500" />
                      Language &amp; Delivery Window
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1">
                      Set preferred language, daily briefing hour, and optional quiet hours.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Language</label>
                      <Select
                        value={settings.preferred_language || 'auto'}
                        onValueChange={(val) =>
                          setSettings((prev) => ({ ...prev, preferred_language: val as WhatsAppLanguage }))
                        }
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select language" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Auto (Match message)</SelectItem>
                          <SelectItem value="en">English (en)</SelectItem>
                          <SelectItem value="sw">Kiswahili (sw)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Daily Briefing Hour</label>
                      <Select
                        value={String(settings.daily_briefing_hour ?? 7)}
                        onValueChange={(val) =>
                          setSettings((prev) => ({ ...prev, daily_briefing_hour: Number(val) }))
                        }
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select hour" />
                        </SelectTrigger>
                        <SelectContent>
                          {BRIEFING_HOURS.map((h) => (
                            <SelectItem key={h} value={String(h)}>
                              {formatHourLabel(h)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border/70 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Moon className="w-3.5 h-3.5 text-stone-500" />
                      <span>Quiet Hours (Optional)</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">Start</span>
                        <Select
                          value={
                            settings.quiet_hours_start !== null &&
                            settings.quiet_hours_start !== undefined
                              ? String(settings.quiet_hours_start)
                              : 'none'
                          }
                          onValueChange={(val) =>
                            setSettings((prev) => ({
                              ...prev,
                              quiet_hours_start: val === 'none' ? null : Number(val),
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="Off" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Off</SelectItem>
                            {ALL_HOURS.map((h) => (
                              <SelectItem key={h} value={String(h)}>
                                {formatHourLabel(h)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">End</span>
                        <Select
                          value={
                            settings.quiet_hours_end !== null &&
                            settings.quiet_hours_end !== undefined
                              ? String(settings.quiet_hours_end)
                              : 'none'
                          }
                          onValueChange={(val) =>
                            setSettings((prev) => ({
                              ...prev,
                              quiet_hours_end: val === 'none' ? null : Number(val),
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="Off" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Off</SelectItem>
                            {ALL_HOURS.map((h) => (
                              <SelectItem key={h} value={String(h)}>
                                {formatHourLabel(h)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSavePreferences()}
                    disabled={savingSettings}
                    className="w-full h-9 px-4 rounded-xl border border-border bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-foreground text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {savingSettings ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    <span>Save Schedule &amp; Preferences</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Notification Toggles */}
              <div className="lg:col-span-7">
                <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-foreground">Alert &amp; Briefing Channels</h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Choose which BeeYield telemetry alerts and CEBA AI digests are sent to WhatsApp.
                      </p>
                    </div>
                    {savingSettings && (
                      <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Saving...
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {alertToggles.map((item) => {
                      const checked = Boolean(settings[item.key]);
                      return (
                        <div
                          key={item.key}
                          className={cn(
                            'flex items-center justify-between gap-4 p-3.5 rounded-xl border transition-colors',
                            item.highlight
                              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-border bg-background/60 hover:bg-muted/30'
                          )}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-sm font-semibold text-foreground">{item.title}</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                          <Switch
                            checked={checked}
                            aria-label={item.title}
                            onCheckedChange={(val) =>
                              void handlePatchSettings(
                                { [item.key]: val } as Partial<WhatsAppSettings>,
                                `${item.title} ${val ? 'enabled' : 'paused'}`
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CEBA AI ON WHATSAPP */}
          {activeSubTab === 'ceba' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Mobile-style WhatsApp Thread */}
              <div className="lg:col-span-8 rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
                {/* WhatsApp Top Bar */}
                <div className="px-4 py-3 bg-[#075E54] text-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-emerald-500/30 border border-white/20 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-tight truncate">CEBA Apiculture AI</p>
                      <p className="text-[11px] text-emerald-100/90 truncate">
                        BeeYield WhatsApp Copilot · EN / Kiswahili
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshMessages()}
                    className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                    title="Refresh thread"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>

                {/* Chat Thread Canvas */}
                <div className="flex-1 min-h-[340px] max-h-[480px] overflow-y-auto p-4 space-y-3 bg-[#EFEAE2] dark:bg-stone-950/90">
                  {orderedThreadMessages.length === 0 ? (
                    <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4 space-y-2">
                      <div className="w-11 h-11 rounded-2xl bg-white/80 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-center">
                        <MessageCircle className="w-5 h-5 text-emerald-600" />
                      </div>
                      <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                        No WhatsApp messages yet
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm">
                        Send a quick prompt below to preview how CEBA responds on WhatsApp, or check the box to deliver directly to your verified phone.
                      </p>
                    </div>
                  ) : (
                    orderedThreadMessages.map((msg) => {
                      const isInbound = msg.direction === 'inbound';
                      const status = (msg.status || 'sent').toLowerCase();
                      return (
                        <div
                          key={msg.id}
                          className={cn('flex', isInbound ? 'justify-end' : 'justify-start')}
                        >
                          <div
                            className={cn(
                              'max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-xs text-xs sm:text-[13px] leading-relaxed',
                              isInbound
                                ? 'bg-[#D9FDD3] dark:bg-emerald-900/70 text-stone-900 dark:text-stone-100 rounded-tr-xs'
                                : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 border border-stone-200/70 dark:border-stone-800 rounded-tl-xs'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                {isInbound ? 'You' : `CEBA · ${getCategoryLabel(msg)}`}
                              </span>
                              {status === 'dry_run' && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                                  Preview
                                </span>
                              )}
                            </div>

                            <div className="whitespace-pre-wrap break-words">
                              {renderWhatsAppFormattedText(msg.body)}
                            </div>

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
                        </div>
                      );
                    })
                  )}
                  <div ref={threadEndRef} />
                </div>

                {/* Quick Prompt Chips & Composer */}
                <div className="p-4 border-t border-border bg-card space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_PROMPTS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={askingCeba}
                        onClick={() => void handleAskCeba(chip.prompt)}
                        className="px-2.5 py-1.5 rounded-full border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-emerald-500/50 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 text-[11px] font-semibold text-stone-700 dark:text-stone-200 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAskCeba();
                    }}
                    className="space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={cebaPrompt}
                        onChange={(e) => setCebaPrompt(e.target.value)}
                        placeholder="Ask CEBA anything about your hives, weather, or Kiswahili report..."
                        className="flex-1 h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <button
                        type="submit"
                        disabled={askingCeba || !cebaPrompt.trim()}
                        className="h-10 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {askingCeba ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>Ask CEBA</span>
                      </button>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                      <Checkbox
                        checked={deliverToWhatsapp}
                        onCheckedChange={(checked) => setDeliverToWhatsapp(Boolean(checked))}
                      />
                      <span>Also deliver reply to my WhatsApp</span>
                    </label>
                  </form>
                </div>
              </div>

              {/* Supported WhatsApp Commands Reference */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-amber-500" />
                    <h3 className="text-sm font-bold text-foreground">Supported WhatsApp Commands</h3>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Text any of these keywords to your BeeYield WhatsApp number for instant field actions, or ask any free-form apiculture question.
                  </p>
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
          )}

          {/* TAB 3: SEND UPDATE & HISTORY */}
          {activeSubTab === 'dispatch' && (
            <div className="space-y-5">
              {/* Quick-Dispatch Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    category: 'daily_briefing' as WhatsAppMessageCategory,
                    title: 'Daily Briefing',
                    desc: 'Send today’s morning colony health, apiary flight score, and priority task list.',
                    icon: Sun,
                    accent:
                      'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60',
                  },
                  {
                    category: 'weather_alert' as WhatsAppMessageCategory,
                    title: 'Live Weather & Flight Update',
                    desc: 'Send live wind speed, temperature, rain probability, and bee flight status.',
                    icon: CloudSun,
                    accent:
                      'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60',
                  },
                  {
                    category: 'hourly_report' as WhatsAppMessageCategory,
                    title: 'Hourly Data Points Summary',
                    desc: 'Send the latest hourly microclimate, VPM activity, and sensor readings summary.',
                    icon: Clock,
                    accent:
                      'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  const busy = dispatchingCategory === card.category;
                  return (
                    <div
                      key={card.category}
                      className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className={cn('w-9 h-9 rounded-xl border flex items-center justify-center', card.accent)}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-sm font-bold text-foreground">{card.title}</h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">{card.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={dispatchingCategory !== null}
                        onClick={() => void handleQuickDispatch(card.category, card.title)}
                        className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>Send Now</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Custom Message Composer */}
              <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Custom WhatsApp Update</h3>
                  <p className="text-xs text-muted-foreground">
                    Compose a custom dispatch or field note to your verified WhatsApp number.
                  </p>
                </div>
                <textarea
                  rows={3}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="Write a custom field update, inspection note, or reminder..."
                  className="w-full p-3 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={dispatchingCategory !== null || !customMessage.trim()}
                    onClick={() =>
                      void handleQuickDispatch('system', 'Custom Message', customMessage.trim())
                    }
                    className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {dispatchingCategory === 'system' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Send Custom Message</span>
                  </button>
                </div>
              </div>

              {/* Filterable Delivery Log */}
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Delivery Log</h3>
                    <p className="text-xs text-muted-foreground">
                      Recent inbound &amp; outbound WhatsApp messages ({filteredHistoryMessages.length})
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-border w-fit">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'ceba', label: 'CEBA AI' },
                        { id: 'alerts', label: 'Alerts & Briefings' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setHistoryFilter(f.id)}
                        className={cn(
                          'px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                          historyFilter === f.id
                            ? 'bg-white dark:bg-stone-800 text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredHistoryMessages.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    No WhatsApp delivery records match this filter yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {filteredHistoryMessages.map((msg) => {
                      const status = (msg.status || 'sent').toLowerCase();
                      return (
                        <div
                          key={msg.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-muted/20 transition-colors"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                                  msg.direction === 'inbound'
                                    ? 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                                )}
                              >
                                {msg.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                                {getCategoryLabel(msg)}
                              </span>
                              {msg.phone_e164 && (
                                <span className="text-[11px] font-mono text-muted-foreground">
                                  {msg.phone_e164}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-foreground whitespace-pre-wrap break-words leading-relaxed">
                              {renderWhatsAppFormattedText(msg.body)}
                            </p>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-[11px] text-muted-foreground">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-md font-semibold capitalize border',
                                status === 'failed'
                                  ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                  : status === 'dry_run'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              )}
                            >
                              {status.replace('_', ' ')}
                            </span>
                            <span title={msg.created_at}>{formatRelativeTime(msg.created_at)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default WhatsAppHubView;
