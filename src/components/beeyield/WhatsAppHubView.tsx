import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deferAfterPaint } from '@/lib/yieldToMain';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  Camera,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MessageCircle,
  Mic,
  Phone,
  Radar,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Terminal,
  Webhook,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/beeyield/GlassTheme';
import { useAuth } from '@/contexts/AuthContext';
import { recordWhatsAppTurnInLocalHistory } from '@/lib/ceba-chat-history';
import { cn } from '@/lib/utils';
import { beeyieldService, type Apiary, type Hive } from '@/services/beeyieldService';
import {
  DEFAULT_META_UTILITY_TEMPLATES,
  analyzeCebaMedia,
  checkDueWatchdogFollowups,
  cloneSharedRecipePack,
  compileNaturalLanguageJsonLogic,
  completeScheduledJob,
  computeWhatsApp24hWindow,
  confirmChannelVerification,
  createAgronomistEscalation,
  createKitchenHook,
  createPollinationPlan,
  createRecipe,
  createWebhookKey,
  deleteMemory,
  deleteRecipe,
  deleteScheduledJob,
  deployKitchenCropPack,
  dispatchDueScheduledJobs,
  dispatchKitchenHook,
  evaluateColonyWatchdog,
  getLiveDashboardWeatherSnapshot,
  getMessagingChannels,
  getMorningChecklist,
  getRecipePresets,
  getUnifiedMessages,
  ingestKitchenTelemetry,
  listActionLogs,
  listAgronomistEscalations,
  listHiveEpisodes,
  listKitchenCropPacks,
  listKitchenDevices,
  listKitchenHooks,
  listMemories,
  listMetaUtilityTemplates,
  listRecipes,
  listScheduledJobs,
  listSharedRecipePacks,
  listWebhookKeys,
  registerKitchenDevice,
  requestChannelVerification,
  revokeWebhookKey,
  runProactiveOutreach,
  runWatchdogAction,
  saveMemory,
  sendChannelMessage,
  sendMetaUtilityTemplate,
  shareRecipeToCoop,
  submitVoiceToLog,
  testCebaMessaging,
  testInboundApiWebhook,
  updateAgronomistEscalation,
  updateMessagingChannel,
  updateRecipe,
  verifyHiveEpisode,
  type AgronomistEscalation,
  type CebaActionLog,
  type CebaAutomation,
  type CebaMemory,
  type CebaWebhookKey,
  type ChannelBinding,
  type ChannelProviderStatus,
  type CompileJsonLogicResponse,
  type CreateWebhookKeyResponse,
  type CropRecipePack,
  type EscalationSeverity,
  type HardwareDevice,
  type HiveEpisode,
  type MemoryCategory,
  type MessageCategory,
  type MessagingChannel,
  type MessagingChannelsResponse,
  type MessagingLanguage,
  type MetaUtilityTemplate,
  type MorningChecklistResponse,
  type ProactiveRunResult,
  type RecipePreset,
  type ScheduledJob,
  type SharedRecipePack,
  type TelemetryIngestResult,
  type TraceabilityDispatchResult,
  type TraceabilityHook,
  type UnifiedMessage,
  type VoiceToLogResult,
  type WatchdogActionResult,
  type WatchdogEvaluationResult,
} from '@/services/cebaMessagingService';
import {
  getWhatsAppMessages,
  getWhatsAppSettings,
  type WhatsAppSettings,
} from '@/services/whatsappService';
import { ChannelSetupPanel } from '@/components/beeyield/messaging/ChannelSetupPanel';
import {
  CebaAgenticChatPanel,
  type CebaDiagnosticEscalationInput,
  type CebaMediaSendInput,
  type ChatPreviewMessage,
} from '@/components/beeyield/messaging/CebaAgenticChatPanel';
import { RecipesAutomationsPanel } from '@/components/beeyield/messaging/RecipesAutomationsPanel';
import { MemoryAndAuditPanel } from '@/components/beeyield/messaging/MemoryAndAuditPanel';
import { MetaTemplatesAndEscalationPanel } from '@/components/beeyield/messaging/MetaTemplatesAndEscalationPanel';
import { FieldSchedulerPanel } from '@/components/beeyield/messaging/FieldSchedulerPanel';
import { ColonyWatchdogPanel } from '@/components/beeyield/messaging/ColonyWatchdogPanel';
import { CebaKitchenPanel } from '@/components/beeyield/messaging/CebaKitchenPanel';
import { WhatsAppPhoneConnectCard } from '@/components/beeyield/messaging/WhatsAppPhoneConnectCard';
import {
  CHANNEL_META,
  createDefaultBinding,
  formatHourLabel,
  getApiErrorMessage,
  getProviderBadgeMeta,
} from '@/components/beeyield/messaging/messagingUtils';

export interface WhatsAppHubViewProps {
  onTabChange?: (tab: string, message?: string, action?: string) => void;
  embedded?: boolean;
}

type SubTab =
  | 'setup'
  | 'ceba'
  | 'recipes'
  | 'scheduler'
  | 'watchdog'
  | 'kitchen'
  | 'dispatch'
  | 'templates';

const BILINGUAL_QUICK_COMMANDS: {
  cmd: string;
  copyText: string;
  desc: string;
}[] = [
  {
    cmd: 'HALI / STATUS',
    copyText: 'HALI',
    desc: 'Live apiary, hive & flight window check',
  },
  {
    cmd: 'MUHTASARI / BRIEF',
    copyText: 'MUHTASARI',
    desc: 'Instant daily colony & weather briefing',
  },
  {
    cmd: 'MSAADA / HELP',
    copyText: 'MSAADA',
    desc: 'Show all commands, photo & voice scan tips',
  },
  {
    cmd: 'KUMBUSHA / REMIND',
    copyText: 'KUMBUSHA',
    desc: 'Create a hive inspection or feeding reminder',
  },
  {
    cmd: 'KUMBUKA / REMEMBER',
    copyText: 'KUMBUKA',
    desc: 'Save a persistent apiary or hive memory',
  },
  {
    cmd: 'LUGHA SW / EN',
    copyText: 'LUGHA SW',
    desc: 'Switch CEBA replies to Kiswahili or English',
  },
  {
    cmd: 'ACHA / STOP',
    copyText: 'ACHA',
    desc: 'Pause outbound alerts & daily briefings',
  },
  {
    cmd: 'ANZA / START',
    copyText: 'ANZA',
    desc: 'Resume outbound alerts & daily briefings',
  },
];

function createInitialBindings(): Record<MessagingChannel, ChannelBinding> {
  return {
    whatsapp: createDefaultBinding('whatsapp'),
    sms: createDefaultBinding('sms'),
    telegram: createDefaultBinding('telegram'),
    imessage: createDefaultBinding('imessage'),
  };
}

function createInitialProviders(): Record<MessagingChannel, ChannelProviderStatus | null> {
  return {
    whatsapp: null,
    sms: null,
    telegram: null,
    imessage: null,
  };
}

function whatsappSettingsToBinding(wa: Partial<WhatsAppSettings>): ChannelBinding {
  return {
    ...createDefaultBinding('whatsapp'),
    id: wa.id,
    user_id: wa.user_id,
    channel: 'whatsapp',
    address: wa.phone_e164 ?? null,
    verified: Boolean(wa.phone_verified),
    enabled: Boolean(wa.enabled),
    daily_briefing_enabled: wa.daily_briefing_enabled ?? true,
    daily_briefing_hour: wa.daily_briefing_hour ?? 7,
    weather_alerts_enabled: wa.weather_alerts_enabled ?? true,
    hive_alerts_enabled: wa.hive_alerts_enabled ?? true,
    hourly_report_enabled: wa.hourly_report_enabled ?? false,
    ceba_chat_enabled: wa.ceba_chat_enabled ?? true,
    proactive_enabled: true,
    preferred_language: wa.preferred_language || 'auto',
    voice_reply_enabled: Boolean(wa.voice_reply_enabled),
    quiet_hours_start: wa.quiet_hours_start ?? null,
    quiet_hours_end: wa.quiet_hours_end ?? null,
    last_inbound_at: wa.last_inbound_at ?? null,
    last_outbound_at: wa.last_outbound_at ?? null,
    created_at: wa.created_at,
    updated_at: wa.updated_at,
  };
}

const ALL_BINDING_CHANNELS: readonly MessagingChannel[] = [
  'whatsapp',
  'sms',
  'telegram',
  'imessage',
];

function isValidMessagingChannel(value: unknown): value is MessagingChannel {
  return (
    typeof value === 'string' &&
    (ALL_BINDING_CHANNELS as readonly string[]).includes(value)
  );
}

function hydrateChannelEntry(
  ch: MessagingChannel,
  entry: unknown,
  bindings: Record<MessagingChannel, ChannelBinding>,
  providers: Record<MessagingChannel, ChannelProviderStatus | null>
): void {
  if (!entry || typeof entry !== 'object') return;
  const record = entry as Partial<ChannelBinding> & {
    binding?: ChannelBinding | null;
    provider_status?: ChannelProviderStatus | null;
  };

  if (record.binding && typeof record.binding === 'object') {
    bindings[ch] = {
      ...createDefaultBinding(ch),
      ...record.binding,
      channel: ch,
    };
  } else {
    const flatBinding: Partial<ChannelBinding> = { ...record };
    delete (flatBinding as Record<string, unknown>).binding;
    delete (flatBinding as Record<string, unknown>).provider_status;
    if (Object.keys(flatBinding).length > 0) {
      bindings[ch] = {
        ...createDefaultBinding(ch),
        ...flatBinding,
        channel: ch,
      };
    }
  }

  if (record.provider_status && typeof record.provider_status === 'object') {
    providers[ch] = record.provider_status;
  }
}

function normalizeChannelsResponse(res: MessagingChannelsResponse): {
  bindings: Record<MessagingChannel, ChannelBinding>;
  providers: Record<MessagingChannel, ChannelProviderStatus | null>;
} {
  const bindings = createInitialBindings();
  const providers = createInitialProviders();

  if (Array.isArray(res.channels)) {
    for (const entry of res.channels) {
      if (!entry || typeof entry !== 'object') continue;
      if (isValidMessagingChannel(entry.channel)) {
        hydrateChannelEntry(entry.channel, entry, bindings, providers);
      }
    }
  } else if (res.channels && typeof res.channels === 'object') {
    const channelMap = res.channels as Partial<Record<MessagingChannel, unknown>>;
    for (const ch of ALL_BINDING_CHANNELS) {
      if (channelMap[ch]) {
        hydrateChannelEntry(ch, channelMap[ch], bindings, providers);
      }
    }
  }

  if (Array.isArray(res.bindings)) {
    for (const b of res.bindings) {
      if (b && isValidMessagingChannel(b.channel)) {
        bindings[b.channel] = { ...createDefaultBinding(b.channel), ...b, channel: b.channel };
      }
    }
  }

  const providerMap = res.provider_statuses || res.providers;
  if (providerMap && typeof providerMap === 'object') {
    for (const ch of ALL_BINDING_CHANNELS) {
      if (providerMap[ch]) {
        providers[ch] = providerMap[ch];
      }
    }
  }

  return { bindings, providers };
}

const WhatsAppHubView: React.FC<WhatsAppHubViewProps> = ({ embedded = false }) => {
  const { beeyieldUser, user } = useAuth();
  const authUserId = beeyieldUser?.id || user?.id || null;
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('setup');
  const [displaySubTab, setDisplaySubTab] = useState<SubTab>('setup');
  const cancelSubTabRef = useRef<(() => void) | null>(null);
  const handleSubTabChange = useCallback((nextTab: SubTab) => {
    setDisplaySubTab(nextTab);
    cancelSubTabRef.current?.();
    cancelSubTabRef.current = deferAfterPaint(() => {
      cancelSubTabRef.current = null;
      startTransition(() => setActiveSubTab(nextTab));
    });
  }, []);
  useEffect(() => {
    return () => {
      cancelSubTabRef.current?.();
    };
  }, []);
  const [selectedChannel, setSelectedChannel] = useState<MessagingChannel>('whatsapp');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sensorsConnected, setSensorsConnected] = useState(false);

  const [bindingsByChannel, setBindingsByChannel] = useState<
    Record<MessagingChannel, ChannelBinding>
  >(createInitialBindings);
  const [providersByChannel, setProvidersByChannel] = useState<
    Record<MessagingChannel, ChannelProviderStatus | null>
  >(createInitialProviders);

  const [messages, setMessages] = useState<UnifiedMessage[]>([]);
  const [previewMessages, setPreviewMessages] = useState<ChatPreviewMessage[]>([]);
  const [presets, setPresets] = useState<RecipePreset[]>([]);
  const [recipes, setRecipes] = useState<CebaAutomation[]>([]);
  const [memories, setMemories] = useState<CebaMemory[]>([]);
  const [actionLogs, setActionLogs] = useState<CebaActionLog[]>([]);
  const [webhookKeys, setWebhookKeys] = useState<CebaWebhookKey[]>([]);
  const [proactiveResult, setProactiveResult] = useState<ProactiveRunResult | null>(null);
  const [metaTemplates, setMetaTemplates] = useState<MetaUtilityTemplate[]>(
    DEFAULT_META_UTILITY_TEMPLATES
  );
  const [escalations, setEscalations] = useState<AgronomistEscalation[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [inboundWebhookResult, setInboundWebhookResult] = useState<ProactiveRunResult | null>(null);
  const [latestCreatedKey, setLatestCreatedKey] = useState<CreateWebhookKeyResponse | null>(null);

  const [savingSettings, setSavingSettings] = useState(false);
  const [askingCeba, setAskingCeba] = useState(false);
  const [sendingMedia, setSendingMedia] = useState(false);
  const [dispatchingCategory, setDispatchingCategory] = useState<MessageCategory | null>(null);
  const [runningProactive, setRunningProactive] = useState(false);
  const [creatingRecipe, setCreatingRecipe] = useState(false);
  const [mutatingRecipeId, setMutatingRecipeId] = useState<string | null>(null);
  const [savingMemory, setSavingMemory] = useState(false);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [windowClockTick, setWindowClockTick] = useState(0);
  const [creatingWebhookKey, setCreatingWebhookKey] = useState(false);
  const [revokingWebhookKeyId, setRevokingWebhookKeyId] = useState<string | null>(null);
  const [testingInboundWebhook, setTestingInboundWebhook] = useState(false);

  // 5-Pillar State: Recipes Co-op/JsonLogic, Field Scheduler, Watchdog, Kitchen
  const [sharedPacks, setSharedPacks] = useState<SharedRecipePack[]>([]);
  const [compiledPreview, setCompiledPreview] = useState<CompileJsonLogicResponse | null>(null);
  const [compilingJsonLogic, setCompilingJsonLogic] = useState(false);
  const [sharingRecipeId, setSharingRecipeId] = useState<string | null>(null);
  const [cloningShareCode, setCloningShareCode] = useState<string | null>(null);

  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>([]);
  const [morningChecklist, setMorningChecklist] = useState<MorningChecklistResponse | null>(null);
  const [voiceResult, setVoiceResult] = useState<VoiceToLogResult | null>(null);
  const [submittingVoice, setSubmittingVoice] = useState(false);
  const [creatingPollination, setCreatingPollination] = useState(false);
  const [refreshingChecklist, setRefreshingChecklist] = useState(false);
  const [dispatchingDue, setDispatchingDue] = useState(false);
  const [mutatingJobId, setMutatingJobId] = useState<string | null>(null);

  const [hiveEpisodes, setHiveEpisodes] = useState<HiveEpisode[]>([]);
  const [watchdogEvalResult, setWatchdogEvalResult] = useState<WatchdogEvaluationResult | null>(null);
  const [watchdogActionResult, setWatchdogActionResult] = useState<WatchdogActionResult | null>(null);
  const [evaluatingWatchdog, setEvaluatingWatchdog] = useState(false);
  const [runningWatchdogActionId, setRunningWatchdogActionId] = useState<string | null>(null);
  const [sweepingFollowups, setSweepingFollowups] = useState(false);
  const [verifyingEpisodeId, setVerifyingEpisodeId] = useState<string | null>(null);

  const [cropPacks, setCropPacks] = useState<CropRecipePack[]>([]);
  const [kitchenDevices, setKitchenDevices] = useState<HardwareDevice[]>([]);
  const [kitchenHooks, setKitchenHooks] = useState<TraceabilityHook[]>([]);
  const [userApiaries, setUserApiaries] = useState<Apiary[]>([]);
  const [userHives, setUserHives] = useState<Hive[]>([]);
  const [telemetryResult, setTelemetryResult] = useState<TelemetryIngestResult | null>(null);
  const [hookDispatchResult, setHookDispatchResult] = useState<TraceabilityDispatchResult | null>(null);
  const [deployingPackSlug, setDeployingPackSlug] = useState<string | null>(null);
  const [registeringDevice, setRegisteringDevice] = useState(false);
  const [ingestingTelemetry, setIngestingTelemetry] = useState(false);
  const [creatingKitchenHook, setCreatingKitchenHook] = useState(false);
  const [dispatchingKitchenHook, setDispatchingKitchenHook] = useState(false);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setLoadError(null);

    try {
      const [
        channelsRes,
        messagesRes,
        presetsRes,
        recipesRes,
        memoriesRes,
        actionsRes,
        templatesRes,
        escalationsRes,
        webhookKeysRes,
        sharedPacksRes,
        jobsRes,
        checklistRes,
        episodesRes,
        cropPacksRes,
        devicesRes,
        hooksRes,
        apiariesRes,
        hivesRes,
      ] = await Promise.all([
        getMessagingChannels().catch(() => null),
        getUnifiedMessages('all', 60).catch(() => null),
        getRecipePresets().catch(() => null),
        listRecipes().catch(() => null),
        listMemories().catch(() => null),
        listActionLogs(30).catch(() => null),
        listMetaUtilityTemplates().catch(() => null),
        listAgronomistEscalations().catch(() => null),
        listWebhookKeys().catch(() => null),
        listSharedRecipePacks().catch(() => null),
        listScheduledJobs().catch(() => null),
        getMorningChecklist().catch(() => null),
        listHiveEpisodes().catch(() => null),
        listKitchenCropPacks().catch(() => null),
        listKitchenDevices().catch(() => null),
        listKitchenHooks().catch(() => null),
        beeyieldService.getApiaries().catch(() => []),
        beeyieldService.getHives().catch(() => []),
      ]);

      if (channelsRes) {
        const normalized = normalizeChannelsResponse(channelsRes);
        setBindingsByChannel(normalized.bindings);
        setProvidersByChannel(normalized.providers);
        if (typeof channelsRes.sensors_connected === 'boolean') {
          setSensorsConnected(channelsRes.sensors_connected);
        }
      } else {
        // Fallback to legacy WhatsApp settings endpoint if unified /messaging/channels fails
        const waSettings = await getWhatsAppSettings();
        if (waSettings?.settings) {
          setBindingsByChannel((prev) => ({
            ...prev,
            whatsapp: whatsappSettingsToBinding(waSettings.settings),
          }));
        }
        if (waSettings?.provider_status) {
          setProvidersByChannel((prev) => ({
            ...prev,
            whatsapp: waSettings.provider_status,
          }));
        }
        if (typeof waSettings?.sensors_connected === 'boolean') {
          setSensorsConnected(waSettings.sensors_connected);
        }
      }

      if (messagesRes?.messages) {
        setMessages(
          messagesRes.messages.map((m) => ({
            ...m,
            channel: (m.channel || 'whatsapp') as MessagingChannel,
          }))
        );
      } else {
        const waMsgs = await getWhatsAppMessages(50).catch(() => ({ messages: [] }));
        setMessages(
          (waMsgs.messages || []).map((m) => ({
            ...m,
            channel: 'whatsapp' as MessagingChannel,
            address: m.phone_e164 ?? null,
          }))
        );
      }

      setPresets(Array.isArray(presetsRes?.presets) ? presetsRes.presets : []);
      setRecipes(
        Array.isArray(recipesRes?.recipes)
          ? recipesRes.recipes
          : Array.isArray(recipesRes?.automations)
            ? recipesRes.automations
            : []
      );
      setMemories(Array.isArray(memoriesRes?.memories) ? memoriesRes.memories : []);
      setActionLogs(
        Array.isArray(actionsRes?.actions)
          ? actionsRes.actions
          : Array.isArray(actionsRes?.action_logs)
            ? actionsRes.action_logs
            : []
      );
      if (Array.isArray(templatesRes?.templates) && templatesRes.templates.length > 0) {
        setMetaTemplates(templatesRes.templates);
      }
      if (Array.isArray(escalationsRes)) {
        setEscalations(escalationsRes);
      }
      setWebhookKeys(Array.isArray(webhookKeysRes?.keys) ? webhookKeysRes.keys : []);
      if (Array.isArray(sharedPacksRes?.packs)) setSharedPacks(sharedPacksRes.packs);
      if (Array.isArray(jobsRes)) setScheduledJobs(jobsRes);
      if (checklistRes) setMorningChecklist(checklistRes);
      if (Array.isArray(episodesRes)) setHiveEpisodes(episodesRes);
      if (Array.isArray(cropPacksRes)) setCropPacks(cropPacksRes);
      if (Array.isArray(devicesRes)) {
        setKitchenDevices(devicesRes);
        if (devicesRes.length > 0) setSensorsConnected(true);
      }
      if (Array.isArray(hooksRes)) setKitchenHooks(hooksRes);
      setUserApiaries(Array.isArray(apiariesRes) ? apiariesRes : []);
      setUserHives(Array.isArray(hivesRes) ? hivesRes : []);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load CEBA Messaging Hub');
      setLoadError(msg);
      if (!silent) toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const fetchAndSyncMessages = useCallback(async (): Promise<UnifiedMessage[] | null> => {
    try {
      const res = await getUnifiedMessages('all', 60);
      const normalized = (res?.messages || []).map((m) => ({
        ...m,
        channel: (m.channel || 'whatsapp') as MessagingChannel,
      }));
      setMessages(normalized);
      return normalized;
    } catch {
      return null;
    }
  }, []);

  const refreshMessages = useCallback(async (): Promise<void> => {
    await fetchAndSyncMessages();
  }, [fetchAndSyncMessages]);

  const refreshRecipes = useCallback(async () => {
    try {
      const res = await listRecipes();
      setRecipes(
        Array.isArray(res?.recipes)
          ? res.recipes
          : Array.isArray(res?.automations)
            ? res.automations
            : []
      );
    } catch {
      // non-blocking
    }
  }, []);

  const refreshMemories = useCallback(async () => {
    try {
      const res = await listMemories();
      setMemories(Array.isArray(res?.memories) ? res.memories : []);
    } catch {
      // non-blocking
    }
  }, []);

  const refreshActionLogs = useCallback(async () => {
    try {
      const res = await listActionLogs(30);
      setActionLogs(
        Array.isArray(res?.actions)
          ? res.actions
          : Array.isArray(res?.action_logs)
            ? res.action_logs
            : []
      );
    } catch {
      // non-blocking
    }
  }, []);

  const refreshEscalations = useCallback(async () => {
    try {
      const items = await listAgronomistEscalations();
      if (Array.isArray(items)) {
        setEscalations(items);
      }
    } catch {
      // non-blocking
    }
  }, []);

  const refreshWebhookKeys = useCallback(async () => {
    try {
      const res = await listWebhookKeys();
      setWebhookKeys(Array.isArray(res?.keys) ? res.keys : []);
    } catch {
      // non-blocking
    }
  }, []);

  const refreshTemplatesAndEscalations = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const [templatesRes, escalationsRes] = await Promise.all([
        listMetaUtilityTemplates().catch(() => null),
        listAgronomistEscalations().catch(() => null),
      ]);
      if (Array.isArray(templatesRes?.templates) && templatesRes.templates.length > 0) {
        setMetaTemplates(templatesRes.templates);
      }
      if (Array.isArray(escalationsRes)) {
        setEscalations(escalationsRes);
      }
    } finally {
      setLoadingTemplates(false);
    }
  }, []);
  const activeBinding = bindingsByChannel[selectedChannel];
  const activeProvider = providersByChannel[selectedChannel];
  const activeMeta = CHANNEL_META[selectedChannel];
  const providerBadge = useMemo(
    () => getProviderBadgeMeta(selectedChannel, activeProvider),
    [selectedChannel, activeProvider]
  );

  useEffect(() => {
    if (!activeBinding?.last_inbound_at) return undefined;
    const timer = window.setInterval(() => {
      setWindowClockTick((prev) => prev + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [activeBinding?.last_inbound_at]);

  const meta24hWindow = useMemo(() => {
    void windowClockTick;
    return computeWhatsApp24hWindow(activeBinding?.last_inbound_at);
  }, [activeBinding?.last_inbound_at, windowClockTick]);

  const activeEscalationsCount = useMemo(
    () =>
      escalations.filter((esc) => {
        const st = (esc.status || 'open').toLowerCase();
        return st !== 'resolved' && st !== 'dismissed';
      }).length,
    [escalations]
  );

  const waMeHref = useMemo(() => {
    const waProv = providersByChannel.whatsapp;
    const raw = waProv?.display_phone?.trim();
    if (!raw) return null;
    const digits = raw.replace(/[^\d]/g, '');
    return digits ? `https://wa.me/${digits}` : null;
  }, [providersByChannel.whatsapp]);

  const handleUpdateLocalBinding = useCallback(
    (channel: MessagingChannel, patch: Partial<ChannelBinding>) => {
      setBindingsByChannel((prev) => ({
        ...prev,
        [channel]: { ...prev[channel], ...patch },
      }));
    },
    []
  );

  const handlePatchChannel = async (
    channel: MessagingChannel,
    patch: Partial<ChannelBinding>,
    successToast?: string
  ) => {
    const prevBinding = bindingsByChannel[channel];
    setBindingsByChannel((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], ...patch },
    }));
    setSavingSettings(true);
    try {
      const res = await updateMessagingChannel(channel, patch);
      const updated = res?.binding || res?.settings;
      if (updated) {
        setBindingsByChannel((prev) => ({
          ...prev,
          [channel]: {
            ...createDefaultBinding(channel),
            ...prev[channel],
            ...updated,
            preferred_language:
              updated.preferred_language ||
              patch.preferred_language ||
              prev[channel].preferred_language,
            voice_reply_enabled:
              typeof updated.voice_reply_enabled === 'boolean'
                ? updated.voice_reply_enabled
                : typeof patch.voice_reply_enabled === 'boolean'
                  ? patch.voice_reply_enabled
                  : prev[channel].voice_reply_enabled,
            channel,
          },
        }));
      }
      if (res?.provider_status) {
        setProvidersByChannel((prev) => ({
          ...prev,
          [channel]: res.provider_status ?? prev[channel],
        }));
      }
      if (successToast) toast.success(successToast);
    } catch (err) {
      setBindingsByChannel((prev) => ({
        ...prev,
        [channel]: prevBinding,
      }));
      toast.error(getApiErrorMessage(err, `Failed to save ${CHANNEL_META[channel].label} settings`));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRequestVerification = async (
    channel: MessagingChannel,
    address: string
  ): Promise<string | null> => {
    if (!address) {
      toast.error(`Enter your ${CHANNEL_META[channel].addressLabel} first.`);
      return null;
    }
    try {
      const res = await requestChannelVerification(channel, address);
      const resolvedAddr = res.address || res.phone_e164 || address;
      setBindingsByChannel((prev) => ({
        ...prev,
        [channel]: {
          ...prev[channel],
          address: resolvedAddr,
          verified: false,
        },
      }));
      toast.success(
        res.dry_run_code
          ? `Dry-run verification code generated: ${res.dry_run_code}`
          : `6-digit verification code sent via ${CHANNEL_META[channel].label}`
      );
      void refreshMessages();
      return res.dry_run_code ?? null;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not send verification code'));
      return null;
    }
  };

  const handleConfirmVerification = async (
    channel: MessagingChannel,
    code: string
  ): Promise<boolean> => {
    try {
      const res = await confirmChannelVerification(channel, code);
      const updated = res.binding || res.settings;
      if (updated) {
        setBindingsByChannel((prev) => ({
          ...prev,
          [channel]: { ...createDefaultBinding(channel), ...updated, channel },
        }));
      } else {
        setBindingsByChannel((prev) => ({
          ...prev,
          [channel]: {
            ...prev[channel],
            verified: Boolean(res.verified),
            enabled: Boolean(res.verified) || prev[channel].enabled,
          },
        }));
      }
      if (res.verified) {
        toast.success(`${CHANNEL_META[channel].label} verified!`);
      } else {
        toast.error('Verification code did not match');
      }
      void refreshMessages();
      return Boolean(res.verified);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid or expired verification code'));
      return false;
    }
  };

  const handleQuickDispatch = async (
    channel: MessagingChannel,
    category: MessageCategory,
    label: string,
    body?: string
  ) => {
    setDispatchingCategory(category);
    try {
      const binding = bindingsByChannel[channel];
      const dashboardWeather = await getLiveDashboardWeatherSnapshot().catch(() => null);
      const res = await sendChannelMessage({
        channel,
        category,
        message: body,
        language: (binding.preferred_language as MessagingLanguage) || 'auto',
        dashboard_weather: dashboardWeather,
      });
      if (typeof res.sensors_connected === 'boolean') {
        setSensorsConnected(res.sensors_connected);
      }
      const isDry =
        res.status === 'dry_run' ||
        res.delivery?.provider === 'dry_run' ||
        res.delivery?.status === 'dry_run';
      toast.success(
        isDry
          ? `${label} logged in ${CHANNEL_META[channel].label} Dry-Run preview`
          : `${label} dispatched via ${CHANNEL_META[channel].label}`
      );
      await refreshMessages();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to send ${label}`));
    } finally {
      setDispatchingCategory(null);
    }
  };

  const handleSendCebaPrompt = async (
    prompt: string,
    options: {
      deliver: boolean;
      executeTools: boolean;
      imageBase64?: string;
      imageType?: string;
      attachmentPreviewUrl?: string;
    }
  ) => {
    setAskingCeba(true);
    try {
      const dashboardWeather = await getLiveDashboardWeatherSnapshot().catch(() => null);
      const res = await testCebaMessaging({
        channel: selectedChannel,
        prompt,
        language: (activeBinding.preferred_language as MessagingLanguage) || 'auto',
        execute_tools: options.executeTools,
        deliver: options.deliver,
        image_base64: options.imageBase64,
        image_type: options.imageType,
        dashboard_weather: dashboardWeather,
      });

      if (typeof res.sensors_connected === 'boolean') {
        setSensorsConnected(res.sensors_connected);
      }

      const toolResult = res.tool_result || res.action || null;
      const delivered = Boolean(options.deliver && activeBinding.verified && res.delivery);
      const nowMs = Date.now();

      if (selectedChannel === 'whatsapp') {
        recordWhatsAppTurnInLocalHistory({
          userId: authUserId,
          conversationId: res.conversation_id,
          userPrompt: prompt,
          assistantReply: res.reply,
          createdAt: new Date(nowMs).toISOString(),
        });
      }

      if (delivered) {
        setPreviewMessages((prev) => [
          ...prev,
          {
            id: `preview-in-${nowMs}`,
            channel: selectedChannel,
            direction: 'inbound',
            category: 'ceba_chat',
            body: prompt,
            status: 'delivered',
            attachmentPreviewUrl: options.attachmentPreviewUrl,
            created_at: new Date(nowMs).toISOString(),
          },
        ]);
        await refreshMessages();
        const isDry = res.delivery?.provider === 'dry_run' || res.delivery?.status === 'dry_run';
        toast.success(
          isDry
            ? `CEBA replied & logged (${activeMeta.label} Dry-Run)`
            : `CEBA reply sent via ${activeMeta.label}`
        );
      } else {
        setPreviewMessages((prev) => [
          ...prev,
          {
            id: `preview-in-${nowMs}`,
            channel: selectedChannel,
            direction: 'inbound',
            category: 'ceba_chat',
            body: prompt,
            status: 'delivered',
            attachmentPreviewUrl: options.attachmentPreviewUrl,
            created_at: new Date(nowMs).toISOString(),
          },
          {
            id: `preview-out-${nowMs + 1}`,
            channel: selectedChannel,
            direction: 'outbound',
            category: toolResult ? 'agent_action' : 'ceba_chat',
            body: res.reply,
            status: 'dry_run',
            toolResult,
            buttons: res.buttons,
            imageAnalyzed: res.image_analyzed ?? Boolean(options.imageBase64),
            created_at: new Date(nowMs + 1).toISOString(),
          },
        ]);
        void refreshMessages();
        toast.success(
          toolResult
            ? `CEBA executed ${toolResult.tool_name} (${toolResult.status})`
            : res.image_analyzed
              ? `CEBA analyzed photo & generated ${activeMeta.label} reply`
              : `CEBA generated a ${activeMeta.label} reply`
        );
      }

      if (toolResult) {
        void Promise.all([refreshRecipes(), refreshMemories(), refreshActionLogs()]);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'CEBA messaging request failed'));
    } finally {
      setAskingCeba(false);
    }
  };

  const handleSendMedia = async (payload: CebaMediaSendInput) => {
    setSendingMedia(true);
    const requestStartedMs = Date.now();
    try {
      const res = await analyzeCebaMedia({
        channel: selectedChannel,
        mediaType: payload.mediaType,
        mediaBase64: payload.mediaBase64,
        mimeType: payload.mimeType,
        filename: payload.filename,
        hiveName: payload.hiveName,
        caption: payload.caption,
        deliverToChannel: payload.deliverToChannel,
      });

      const [syncedMessages] = await Promise.all([
        fetchAndSyncMessages(),
        res.escalated ? refreshEscalations() : Promise.resolve(),
      ]);

      const nowMs = Date.now();
      const normalizedReply = (res.reply || '').trim();
      const inboundLabel =
        payload.mediaType === 'image'
          ? `Sent comb photo${payload.filename ? `: ${payload.filename}` : ''}${payload.hiveName ? ` (${payload.hiveName})` : ''}${payload.caption ? `\n${payload.caption}` : ''}`
          : payload.mediaType === 'document'
            ? `Sent document${payload.filename ? `: ${payload.filename}` : ''}${payload.hiveName ? ` (${payload.hiveName})` : ''}${payload.caption ? `\n${payload.caption}` : ''}`
            : `Sent audio clip${payload.filename ? `: ${payload.filename}` : ''}${payload.hiveName ? ` (${payload.hiveName})` : ''}${payload.caption ? `\n${payload.caption}` : ''}`;

      if (selectedChannel === 'whatsapp') {
        const historyPrompt =
          res.transcript && typeof res.transcript === 'string' && res.transcript.trim()
            ? `${inboundLabel}\n🎙️ "${res.transcript.trim()}"`
            : inboundLabel;
        recordWhatsAppTurnInLocalHistory({
          userId: authUserId,
          conversationId: res.conversation_id,
          userPrompt: historyPrompt,
          assistantReply: res.reply,
          createdAt: new Date(requestStartedMs).toISOString(),
        });
      }

      const matchedPersistedOutbound = Array.isArray(syncedMessages)
        ? syncedMessages.find((m) => {
            if ((m.channel || 'whatsapp') !== selectedChannel) return false;
            if (m.direction !== 'outbound') return false;
            const msgTime = new Date(m.created_at).getTime();
            const isRecent = Number.isFinite(msgTime) && msgTime >= requestStartedMs - 30_000;
            if (!isRecent) return false;
            if (normalizedReply && (m.body || '').trim() === normalizedReply) return true;
            if (m.media_type === res.media_type && Boolean(m.media_analysis_json)) return true;
            return false;
          })
        : undefined;

      const matchedPersistedInbound = Array.isArray(syncedMessages)
        ? syncedMessages.some((m) => {
            if ((m.channel || 'whatsapp') !== selectedChannel) return false;
            if (m.direction !== 'inbound') return false;
            const msgTime = new Date(m.created_at).getTime();
            const isRecent = Number.isFinite(msgTime) && msgTime >= requestStartedMs - 30_000;
            return isRecent && m.media_type === payload.mediaType;
          })
        : false;

      if (matchedPersistedOutbound) {
        const outboundMs = new Date(matchedPersistedOutbound.created_at).getTime();
        const inboundTs = Number.isFinite(outboundMs)
          ? Math.min(requestStartedMs, outboundMs - 1000)
          : requestStartedMs;
        setPreviewMessages((prev) => {
          const cleaned = prev.filter(
            (item) =>
              !(
                item.id.startsWith('media-out-') &&
                (item.channel || 'whatsapp') === selectedChannel &&
                normalizedReply &&
                (item.body || '').trim() === normalizedReply
              )
          );
          if (matchedPersistedInbound) {
            return cleaned;
          }
          return [
            ...cleaned,
            {
              id: `media-in-${requestStartedMs}`,
              channel: selectedChannel,
              direction: 'inbound',
              category: 'media_diagnosis',
              media_type: payload.mediaType,
              media_mime_type: payload.mimeType,
              body: inboundLabel,
              status: 'delivered',
              created_at: new Date(inboundTs).toISOString(),
            },
          ];
        });
      } else {
        const mergedAnalysis: Record<string, unknown> = {
          ...(res.analysis || {}),
          ...(res.transcript && !res.analysis?.transcript ? { transcript: res.transcript } : {}),
          ...(res.quick_reply_buttons && !res.analysis?.quick_reply_buttons
            ? { quick_reply_buttons: res.quick_reply_buttons }
            : {}),
        };

        setPreviewMessages((prev) => {
          const next = [...prev];
          if (!matchedPersistedInbound) {
            next.push({
              id: `media-in-${requestStartedMs}`,
              channel: selectedChannel,
              direction: 'inbound',
              category: 'media_diagnosis',
              media_type: payload.mediaType,
              media_mime_type: payload.mimeType,
              body: inboundLabel,
              status: 'delivered',
              created_at: new Date(requestStartedMs).toISOString(),
            });
          }
          next.push({
            id: `media-out-${nowMs + 1}`,
            channel: selectedChannel,
            direction: 'outbound',
            category: 'media_diagnosis',
            media_type: res.media_type,
            body: res.reply,
            status: res.delivered ? 'sent' : 'dry_run',
            media_analysis_json: {
              analysis: mergedAnalysis,
              fusion: res.fusion ?? null,
            },
            fusion: res.fusion ?? null,
            quick_reply_buttons: res.quick_reply_buttons,
            escalated: res.escalated,
            escalation_id: res.escalation_id,
            created_at: new Date(Math.max(nowMs + 1, requestStartedMs + 1)).toISOString(),
          });
          return next;
        });
      }

      if (res.escalated) {
        toast.warning(
          `${payload.mediaType === 'image' ? 'Comb photo' : 'Audio'} analyzed — high-risk finding auto-escalated to Human Agronomist`
        );
      } else {
        toast.success(
          `${payload.mediaType === 'image' ? 'FrameSense + BeeVision' : 'Edge Sound v5.0'} analysis complete`
        );
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Multimodal CEBA analysis failed'));
    } finally {
      setSendingMedia(false);
    }
  };

  const handleSendMetaTemplate = async (templateName: string, variables: string[]) => {
    try {
      const res = await sendMetaUtilityTemplate({
        templateName,
        variables,
        channel: selectedChannel,
      });
      const isDry =
        res.delivery?.provider === 'dry_run' || res.delivery?.status === 'dry_run';
      toast.success(
        isDry
          ? `Utility template "${templateName}" logged in Dry-Run preview`
          : `Utility template "${templateName}" dispatched via WhatsApp`
      );
      await refreshMessages();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to dispatch template ${templateName}`));
      throw err;
    }
  };

  const handleCreateEscalation = async (payload: {
    reason: string;
    severity: EscalationSeverity;
    hiveName?: string;
    aiSummary?: string;
    mediaType?: string;
  }) => {
    try {
      await createAgronomistEscalation({
        reason: payload.reason,
        severity: payload.severity,
        hiveName: payload.hiveName,
        aiSummary: payload.aiSummary,
        mediaType: payload.mediaType,
      });
      toast.success('Case escalated to Human Agronomist queue');
      await refreshEscalations();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to create agronomist escalation'));
      throw err;
    }
  };

  const handleEscalateFromChat = async (payload: CebaDiagnosticEscalationInput) => {
    await handleCreateEscalation({
      reason: payload.reason,
      severity: payload.severity,
      hiveName: payload.hiveName,
      aiSummary: payload.aiSummary,
      mediaType: payload.mediaType,
    });
  };

  const handleUpdateEscalation = async (
    id: string,
    status: 'in_review' | 'resolved' | 'dismissed'
  ) => {
    try {
      await updateAgronomistEscalation(id, { status });
      toast.success(
        status === 'resolved'
          ? 'Escalation marked as resolved'
          : status === 'in_review'
            ? 'Escalation marked in review'
            : 'Escalation dismissed'
      );
      await refreshEscalations();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update escalation status'));
      throw err;
    }
  };

  const handleInstallPreset = async (slug: string, channelPref: MessagingChannel | 'auto') => {
    setMutatingRecipeId(`preset:${slug}`);
    try {
      await createRecipe({
        preset_slug: slug,
        slug,
        channel_preference: channelPref,
      });
      toast.success('Recipe installed');
      await refreshRecipes();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to install recipe'));
    } finally {
      setMutatingRecipeId(null);
    }
  };

  const handleCreateNaturalRule = async (
    rule: string,
    channelPref: MessagingChannel | 'auto'
  ): Promise<boolean> => {
    setCreatingRecipe(true);
    try {
      await createRecipe({
        natural_language_rule: rule,
        rule,
        channel_preference: channelPref,
      });
      toast.success('Natural-language automation created');
      await refreshRecipes();
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not compile automation rule'));
      return false;
    } finally {
      setCreatingRecipe(false);
    }
  };

  const handleToggleRecipe = async (recipe: CebaAutomation) => {
    setMutatingRecipeId(recipe.id);
    try {
      await updateRecipe(recipe.id, { enabled: !recipe.enabled });
      toast.success(recipe.enabled ? 'Automation paused' : 'Automation resumed');
      await refreshRecipes();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update automation'));
    } finally {
      setMutatingRecipeId(null);
    }
  };

  const handleDeleteRecipe = async (recipeId: string) => {
    setMutatingRecipeId(recipeId);
    try {
      await deleteRecipe(recipeId);
      toast.success('Automation deleted');
      await refreshRecipes();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete automation'));
    } finally {
      setMutatingRecipeId(null);
    }
  };

  const handleRunProactiveCheck = async (options: {
    force: boolean;
    dryRunPreview?: boolean;
    channel?: MessagingChannel;
  }) => {
    setRunningProactive(true);
    try {
      const res = await runProactiveOutreach({
        force: options.force,
        dry_run_preview: Boolean(options.dryRunPreview),
        channel: options.channel,
      });
      setProactiveResult(res);
      if (typeof res.sensors_connected === 'boolean') {
        setSensorsConnected(res.sensors_connected);
      }
      const dispatched = res.dispatched ?? res.sent ?? 0;
      const evaluated = res.evaluated ?? res.runs?.length ?? res.results?.length ?? 0;
      toast.success(
        options.dryRunPreview
          ? `Dry-run preview evaluated ${evaluated} trigger(s) — zero messages sent`
          : `Proactive check finished (${dispatched} dispatched)`
      );
      if (!options.dryRunPreview) {
        await refreshMessages();
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Proactive outreach check failed'));
    } finally {
      setRunningProactive(false);
    }
  };

  const handleCreateWebhookKey = async (label: string): Promise<boolean> => {
    setCreatingWebhookKey(true);
    try {
      const created = await createWebhookKey(label);
      setLatestCreatedKey(created);
      toast.success(`Webhook key "${created.key.label}" generated`);
      await refreshWebhookKeys();
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to generate webhook key'));
      return false;
    } finally {
      setCreatingWebhookKey(false);
    }
  };

  const handleRevokeWebhookKey = async (keyId: string) => {
    setRevokingWebhookKeyId(keyId);
    try {
      await revokeWebhookKey(keyId);
      if (latestCreatedKey?.key.id === keyId) {
        setLatestCreatedKey(null);
      }
      toast.success('Webhook key revoked');
      await refreshWebhookKeys();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to revoke webhook key'));
    } finally {
      setRevokingWebhookKeyId(null);
    }
  };

  const handleTestInboundWebhook = async (channel?: MessagingChannel) => {
    setTestingInboundWebhook(true);
    try {
      const res = await testInboundApiWebhook({
        event_type: 'webhook_event',
        message: 'Test event from BeeYield Kitchen Connectors',
        channel,
      });
      setInboundWebhookResult(res);
      if (typeof res.sensors_connected === 'boolean') {
        setSensorsConnected(res.sensors_connected);
      }
      const dispatched = res.dispatched ?? res.sent ?? 0;
      toast.success(`Test webhook event processed (${dispatched} dispatched)`);
      await Promise.all([refreshMessages(), refreshWebhookKeys()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Test webhook event failed'));
    } finally {
      setTestingInboundWebhook(false);
    }
  };

  const handleSaveMemory = async (payload: {
    content: string;
    category: MemoryCategory;
    is_pinned: boolean;
  }): Promise<boolean> => {
    setSavingMemory(true);
    try {
      await saveMemory({
        content: payload.content,
        category: payload.category,
        is_pinned: payload.is_pinned,
        source_channel: 'dashboard',
      });
      toast.success('Memory saved');
      await refreshMemories();
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save memory'));
      return false;
    } finally {
      setSavingMemory(false);
    }
  };

  const handleTogglePinMemory = async (mem: CebaMemory) => {
    setDeletingMemoryId(mem.id);
    try {
      await saveMemory({
        memory_key: mem.memory_key,
        category: mem.category as MemoryCategory,
        content: mem.content,
        is_pinned: !mem.is_pinned,
        source_channel: mem.source_channel || 'dashboard',
      });
      await refreshMemories();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update memory'));
    } finally {
      setDeletingMemoryId(null);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    setDeletingMemoryId(memoryId);
    try {
      await deleteMemory(memoryId);
      toast.success('Memory deleted');
      await refreshMemories();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete memory'));
    } finally {
      setDeletingMemoryId(null);
    }
  };

  const handleCopyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard
        .writeText(cmd)
        .then(() => toast.success(`Copied command: ${cmd}`))
        .catch(() => toast.info(`Send "${cmd}" to CEBA on WhatsApp`));
    } else {
      toast.info(`Send "${cmd}" to CEBA on WhatsApp`);
    }
  };

  // --- Pillar 2: JsonLogic Compile & Co-op Recipe Sharing ---
  const handleCompileJsonLogic = async (rule: string) => {
    setCompilingJsonLogic(true);
    try {
      const res = await compileNaturalLanguageJsonLogic(rule);
      setCompiledPreview(res);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to compile JsonLogic rule'));
    } finally {
      setCompilingJsonLogic(false);
    }
  };

  const handleShareRecipe = async (recipe: CebaAutomation) => {
    setSharingRecipeId(recipe.id);
    try {
      const res = await shareRecipeToCoop(recipe.id, { title: recipe.name });
      toast.success(`Shared to Co-op library (${res.share_code})`);
      const packsRes = await listSharedRecipePacks().catch(() => null);
      if (packsRes?.packs) setSharedPacks(packsRes.packs);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to share recipe'));
    } finally {
      setSharingRecipeId(null);
    }
  };

  const handleCloneSharedPack = async (shareCode: string, farmBlocks: string[]) => {
    setCloningShareCode(shareCode);
    try {
      const res = await cloneSharedRecipePack(shareCode, farmBlocks, 'whatsapp');
      toast.success(`Cloned ${res.cloned_count ?? farmBlocks.length} automation(s) to your account`);
      await refreshRecipes();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to clone shared recipe'));
    } finally {
      setCloningShareCode(null);
    }
  };

  // --- Pillar 3: Field Scheduler ---
  const refreshSchedulerState = async () => {
    const [jobsRes, checkRes] = await Promise.all([
      listScheduledJobs().catch(() => null),
      getMorningChecklist().catch(() => null),
    ]);
    if (jobsRes) setScheduledJobs(jobsRes);
    if (checkRes) setMorningChecklist(checkRes);
  };

  const handleVoiceToLog = async (utterance: string, channel: MessagingChannel) => {
    setSubmittingVoice(true);
    try {
      const res = await submitVoiceToLog(utterance, channel);
      setVoiceResult(res);
      toast.success('Voice note logged & reminder scheduled');
      await refreshSchedulerState();
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Voice-to-log failed'));
      return false;
    } finally {
      setSubmittingVoice(false);
    }
  };

  const handleCreatePollinationPlan = async (plan: {
    farm_block: string;
    crop_type: string;
    bloom_start_date: string;
    bloom_end_date: string;
    hive_count: number;
    spray_scheduled_at?: string;
    spray_chemical?: string;
  }) => {
    setCreatingPollination(true);
    try {
      const res = await createPollinationPlan(plan);
      toast.success(res.summary || 'Pollination & spray safety schedule created');
      await refreshSchedulerState();
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to schedule pollination plan'));
      return false;
    } finally {
      setCreatingPollination(false);
    }
  };

  const handleRefreshChecklist = async () => {
    setRefreshingChecklist(true);
    try {
      const res = await getMorningChecklist();
      setMorningChecklist(res);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to refresh morning checklist'));
    } finally {
      setRefreshingChecklist(false);
    }
  };

  const handleDispatchDueJobs = async () => {
    setDispatchingDue(true);
    try {
      const res = await dispatchDueScheduledJobs();
      toast.success(`Dispatched ${res.dispatched ?? 0} due field reminder(s)`);
      await Promise.all([refreshSchedulerState(), refreshMessages()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to dispatch due jobs'));
    } finally {
      setDispatchingDue(false);
    }
  };

  const handleCompleteJob = async (jobId: string) => {
    setMutatingJobId(jobId);
    try {
      await completeScheduledJob(jobId);
      toast.success('Field task marked complete');
      await refreshSchedulerState();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to complete job'));
    } finally {
      setMutatingJobId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setMutatingJobId(jobId);
    try {
      await deleteScheduledJob(jobId);
      toast.success('Scheduled job deleted');
      await refreshSchedulerState();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete job'));
    } finally {
      setMutatingJobId(null);
    }
  };

  // --- Pillar 4: Colony Watchdog & Episodic Memory ---
  const handleEvaluateWatchdog = async (input: Record<string, unknown>) => {
    setEvaluatingWatchdog(true);
    try {
      const res = await evaluateColonyWatchdog(input);
      setWatchdogEvalResult(res);
      const eps = await listHiveEpisodes().catch(() => null);
      if (eps) setHiveEpisodes(eps);
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Watchdog evaluation failed'));
      return false;
    } finally {
      setEvaluatingWatchdog(false);
    }
  };

  const handleWatchdogAction = async (
    actionId: string,
    context?: { hive_name?: string; episode_id?: string }
  ) => {
    setRunningWatchdogActionId(actionId);
    try {
      const res = await runWatchdogAction(
        actionId,
        context?.hive_name || watchdogEvalResult?.hive_name
      );
      setWatchdogActionResult(res);
      toast.success('Watchdog action executed');
      if (actionId.includes('call') || actionId.includes('officer')) {
        await refreshEscalations();
      }
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to execute watchdog action'));
      return false;
    } finally {
      setRunningWatchdogActionId(null);
    }
  };

  const handleCheckFollowups = async () => {
    setSweepingFollowups(true);
    try {
      const res = await checkDueWatchdogFollowups();
      toast.success(`Checked follow-ups (${res.nudged ?? 0} nudged)`);
      const eps = await listHiveEpisodes().catch(() => null);
      if (eps) setHiveEpisodes(eps);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Follow-up sweep failed'));
    } finally {
      setSweepingFollowups(false);
    }
  };

  const handleVerifyEpisode = async (episodeId: string) => {
    setVerifyingEpisodeId(episodeId);
    try {
      await verifyHiveEpisode(episodeId);
      toast.success('Episode verified & closed');
      const eps = await listHiveEpisodes().catch(() => null);
      if (eps) setHiveEpisodes(eps);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to verify episode'));
    } finally {
      setVerifyingEpisodeId(null);
    }
  };

  // --- Pillar 5: CEBA Kitchen ---
  const handleDeployCropPack = async (slug: string, farmBlocks: string[]) => {
    setDeployingPackSlug(slug);
    try {
      const res = await deployKitchenCropPack(slug, farmBlocks);
      toast.success(`Deployed ${res.deployed_count ?? farmBlocks.length} crop pack rules`);
      await refreshRecipes();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to deploy crop pack'));
    } finally {
      setDeployingPackSlug(null);
    }
  };

  const handleRegisterDevice = async (device: {
    device_uid: string;
    name: string;
    protocol: string;
    device_type: string;
    hive_name?: string;
    farm_block?: string;
    mqtt_topic?: string;
  }) => {
    setRegisteringDevice(true);
    try {
      await registerKitchenDevice(device);
      toast.success(`Registered hardware node ${device.device_uid}`);
      const devs = await listKitchenDevices().catch(() => null);
      if (devs) setKitchenDevices(devs);
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to register hardware device'));
      return false;
    } finally {
      setRegisteringDevice(false);
    }
  };

  const handleIngestTelemetry = async (input: {
    device_uid: string;
    protocol?: string;
    payload: Record<string, unknown>;
  }) => {
    setIngestingTelemetry(true);
    try {
      const res = await ingestKitchenTelemetry(input);
      setTelemetryResult(res);
      setSensorsConnected(res.sensors_connected);
      toast.success('Telemetry ingested & evaluated');
      const [devs, eps] = await Promise.all([
        listKitchenDevices().catch(() => null),
        listHiveEpisodes().catch(() => null),
      ]);
      if (devs) setKitchenDevices(devs);
      if (eps) setHiveEpisodes(eps);
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Telemetry ingestion failed'));
      return false;
    } finally {
      setIngestingTelemetry(false);
    }
  };

  const handleCreateKitchenHook = async (hook: {
    name: string;
    hook_type: string;
    target_url?: string;
  }) => {
    setCreatingKitchenHook(true);
    try {
      await createKitchenHook(hook);
      toast.success('Traceability/ERP hook saved');
      const hs = await listKitchenHooks().catch(() => null);
      if (hs) setKitchenHooks(hs);
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to create Kitchen hook'));
      return false;
    } finally {
      setCreatingKitchenHook(false);
    }
  };

  const handleDispatchKitchenHook = async (input: {
    hook_type: string;
    hook_id?: string;
    batch_weight_kg?: number;
    moisture_pct?: number;
    floral_source?: string;
    target_url?: string;
    kes_per_kg?: number;
    farmer_phone?: string;
  }) => {
    setDispatchingKitchenHook(true);
    try {
      const res = await dispatchKitchenHook(input);
      setHookDispatchResult(res);
      toast.success(`Kitchen hook ${res.status || 'completed'}`);
      return res;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Kitchen hook dispatch failed'));
      return false;
    } finally {
      setDispatchingKitchenHook(false);
    }
  };

  return (
    <div className={cn('w-full space-y-5 sm:space-y-6 pb-10', !embedded && 'p-4 sm:p-6')}>
      {/* Header */}
      <PageHeader
        icon={MessageCircle}
        label="WhatsApp-Only CEBA Agent"
        color="text-emerald-600 dark:text-emerald-400"
        bg="bg-emerald-50 dark:bg-emerald-500/15"
        borderColor="border-emerald-200 dark:border-emerald-500/30"
        title={
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            CEBA AI on WhatsApp
          </span>
        }
        subtitle="Poke-style proactive WhatsApp briefings, weather & pollination alerts, comb photo & voice note scanning, bilingual quick commands, and persistent farm memory."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void handleQuickDispatch(selectedChannel, 'daily_briefing', 'Daily Briefing')
              }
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
              title="Refresh messaging hub"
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
          <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border', activeMeta.badgeClass)}>
            <activeMeta.icon className="w-3.5 h-3.5" />
            <span>{activeMeta.label}</span>
          </span>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
              providerBadge.isLive
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
            )}
          >
            <Radio
              className={cn(
                'w-3.5 h-3.5',
                providerBadge.isLive ? 'text-emerald-500' : 'text-amber-500'
              )}
            />
            <span>{providerBadge.label}</span>
          </span>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
              activeBinding.verified
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
            )}
          >
            {activeBinding.verified ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Phone className="w-3.5 h-3.5" />
            )}
            <span>
              {activeBinding.verified
                ? `Verified · ${activeBinding.address}`
                : activeBinding.address
                  ? `Pending Verification · ${activeBinding.address}`
                  : `No ${activeMeta.label} address linked`}
            </span>
          </span>

          <button
            type="button"
            onClick={() => handleSubTabChange('templates')}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
              meta24hWindow.open
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60 hover:bg-amber-100/80 dark:hover:bg-amber-950/70'
            )}
            title={meta24hWindow.label}
          >
            <span
              className={cn(
                'w-2 h-2 rounded-full shrink-0',
                meta24hWindow.open ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              )}
            />
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {meta24hWindow.open
                ? `24h Meta Window · ${meta24hWindow.hoursRemaining}h left`
                : '24h Window Closed — Utility Template Required'}
            </span>
          </button>

          {activeBinding.verified && !activeBinding.enabled && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span>Paused (Reply START or toggle Master Enabled)</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-muted/60 border border-border">
            <Cpu className="w-3 h-3 text-amber-500" />
            <span>sensors_connected: {String(sensorsConnected)}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            Briefing at{' '}
            <strong className="text-foreground">
              {formatHourLabel(activeBinding.daily_briefing_hour ?? 7)} ·{' '}
              {activeBinding.timezone || 'Africa/Nairobi'}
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

      {/* WhatsApp Photo & Voice Note AI Scanning + Bilingual Quick Commands */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Photo & Voice Note AI Scanning Card */}
        <div className="xl:col-span-6 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/50 via-card to-card dark:from-emerald-950/20 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    WhatsApp Photo, Document &amp; Audio AI Scanning
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Instant BeeVision photos, PDF/CSV/Word/Excel document reading &amp; BeeSound audio inside WhatsApp
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                No App Required
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-background/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Comb &amp; Bee Photo</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                    BeeVision AI
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Send a comb or bee photo on WhatsApp for instant Varroa mite, brood health, DWV &amp; pest analysis.
                </p>
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Tip: Hold phone 15–25 cm from the comb in indirect daylight.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Mic className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>10–15s Hive Voice Note</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                    BeeSound AI
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Send a 10–15s hive voice note on WhatsApp for instant queenless, swarming &amp; colony stress detection.
                </p>
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  Tip: Record 10 cm from the hive entrance in calm weather.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
            <span className="text-[11px] text-muted-foreground">
              Replies automatically in Kiswahili or English based on your language setting.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSubTabChange('ceba')}
                className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5 text-emerald-600" />
                <span>Try in CEBA AI Chat</span>
              </button>
              {waMeHref && (
                <a
                  href={waMeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Send on WhatsApp</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bilingual Quick Commands Card */}
        <div className="xl:col-span-6 rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Terminal className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Bilingual Quick Commands (Kiswahili &amp; English)
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Text any keyword directly to CEBA on WhatsApp — tap a command to copy
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/50 text-muted-foreground">
              SW / EN Supported
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {BILINGUAL_QUICK_COMMANDS.map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => handleCopyCommand(item.copyText)}
                title={`Copy ${item.copyText}`}
                className="group text-left p-2.5 rounded-lg border border-border bg-background/60 hover:bg-muted/50 hover:border-emerald-400/60 transition-colors flex flex-col gap-1 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="px-2 py-0.5 rounded bg-stone-900 text-amber-300 dark:bg-stone-800 text-[11px] font-mono font-bold">
                    {item.cmd}
                  </code>
                  <Copy className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <span className="text-[11px] text-muted-foreground leading-snug">
                  {item.desc}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pillar (1) Connected Farm & Apiary Data Sources Strip */}
      <div className="rounded-xl border border-border bg-card/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-foreground">Connected Farm &amp; Apiary Sources:</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            'ApiSense In-Hive Sensors',
            'PLIP Solar Microclimate',
            'FrameSense Comb Photos',
            'Local Weather Feeds',
            'Harvest Ledgers',
            'Pollination Schedules',
          ].map((src) => (
            <span
              key={src}
              className="px-2 py-0.5 rounded-full border border-border bg-background text-muted-foreground font-medium"
            >
              {src}
            </span>
          ))}
        </div>
      </div>

      {/* 8 Pill Sub-Tabs (Full 5-Pillar CEBA Suite) */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-border bg-stone-100/80 dark:bg-stone-900/60 w-fit max-w-full">
        {(
          [
            { id: 'setup', label: 'Phone Connect & Alerts', icon: Sliders },
            { id: 'ceba', label: 'CEBA Chat', icon: Bot },
            { id: 'recipes', label: 'CEBA Recipes', icon: Zap },
            { id: 'scheduler', label: 'Field Scheduler', icon: CalendarClock },
            { id: 'watchdog', label: 'Colony Watchdog', icon: Radar },
            { id: 'kitchen', label: 'CEBA Kitchen', icon: Webhook },
            { id: 'dispatch', label: 'Memory & History', icon: History },
            { id: 'templates', label: 'Templates & Escalations', icon: FileText },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = displaySubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSubTabChange(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer touch-manipulation select-none',
                active
                  ? 'bg-stone-900 text-white dark:bg-emerald-600 shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-stone-800/70'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.id === 'templates' && activeEscalationsCount > 0 && (
                <span
                  className={cn(
                    'px-1.5 py-0.25 rounded-full text-[10px] font-bold',
                    active
                      ? 'bg-amber-400 text-stone-950'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  )}
                >
                  {activeEscalationsCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">Loading CEBA Messaging Hub...</p>
        </div>
      ) : (
        <>
          {activeSubTab === 'setup' && (
            <div className="space-y-5">
              <WhatsAppPhoneConnectCard
                isAuthenticated={true}
                initialPhone={activeBinding.address}
                onRequestVerification={(phone) => handleRequestVerification('whatsapp', phone)}
              />
              <ChannelSetupPanel
                selectedChannel="whatsapp"
                onSelectChannel={() => setSelectedChannel('whatsapp')}
                bindingsByChannel={bindingsByChannel}
                providersByChannel={providersByChannel}
                savingSettings={savingSettings}
                onPatchChannel={handlePatchChannel}
                onUpdateLocalBinding={handleUpdateLocalBinding}
                onRequestVerification={handleRequestVerification}
                onConfirmVerification={handleConfirmVerification}
              />
            </div>
          )}

          {activeSubTab === 'ceba' && (
            <CebaAgenticChatPanel
              selectedChannel={selectedChannel}
              onSelectChannel={setSelectedChannel}
              bindingsByChannel={bindingsByChannel}
              messages={messages}
              previewMessages={previewMessages}
              askingCeba={askingCeba}
              sendingMedia={sendingMedia}
              sensorsConnected={sensorsConnected}
              lastInboundAt={activeBinding.last_inbound_at}
              onRefreshMessages={refreshMessages}
              onSendCebaPrompt={handleSendCebaPrompt}
              onSendMedia={handleSendMedia}
              onEscalateDiagnostic={handleEscalateFromChat}
            />
          )}

          {activeSubTab === 'recipes' && (
            <RecipesAutomationsPanel
              presets={presets}
              recipes={recipes}
              proactiveResult={proactiveResult}
              runningProactive={runningProactive}
              creatingRecipe={creatingRecipe}
              mutatingRecipeId={mutatingRecipeId}
              webhookKeys={webhookKeys}
              creatingWebhookKey={creatingWebhookKey}
              revokingWebhookKeyId={revokingWebhookKeyId}
              testingInboundWebhook={testingInboundWebhook}
              latestCreatedKey={latestCreatedKey}
              inboundWebhookResult={inboundWebhookResult}
              onInstallPreset={handleInstallPreset}
              onCreateNaturalRule={handleCreateNaturalRule}
              onToggleRecipe={handleToggleRecipe}
              onDeleteRecipe={handleDeleteRecipe}
              onRunProactiveCheck={handleRunProactiveCheck}
              onCreateWebhookKey={handleCreateWebhookKey}
              onRevokeWebhookKey={handleRevokeWebhookKey}
              onDismissCreatedKey={() => setLatestCreatedKey(null)}
              onTestInboundWebhook={handleTestInboundWebhook}
              sharedPacks={sharedPacks}
              compiledPreview={compiledPreview}
              compilingJsonLogic={compilingJsonLogic}
              sharingRecipeId={sharingRecipeId}
              cloningShareCode={cloningShareCode}
              apiaryNames={userApiaries.map((a) => a.name).filter(Boolean)}
              onCompileJsonLogic={handleCompileJsonLogic}
              onShareRecipe={handleShareRecipe}
              onCloneSharedPack={handleCloneSharedPack}
            />
          )}

          {activeSubTab === 'scheduler' && (
            <FieldSchedulerPanel
              jobs={scheduledJobs}
              checklist={morningChecklist}
              voiceResult={voiceResult}
              submittingVoice={submittingVoice}
              creatingPollination={creatingPollination}
              refreshingChecklist={refreshingChecklist}
              dispatchingDue={dispatchingDue}
              mutatingJobId={mutatingJobId}
              apiaries={userApiaries}
              hives={userHives}
              onVoiceToLog={handleVoiceToLog}
              onCreatePollinationPlan={handleCreatePollinationPlan}
              onRefreshChecklist={handleRefreshChecklist}
              onDispatchDueJobs={handleDispatchDueJobs}
              onCompleteJob={handleCompleteJob}
              onDeleteJob={handleDeleteJob}
            />
          )}

          {activeSubTab === 'watchdog' && (
            <ColonyWatchdogPanel
              episodes={hiveEpisodes}
              hives={userHives}
              evaluationResult={watchdogEvalResult}
              actionResult={watchdogActionResult}
              evaluating={evaluatingWatchdog}
              runningActionId={runningWatchdogActionId}
              sweepingFollowups={sweepingFollowups}
              verifyingEpisodeId={verifyingEpisodeId}
              onEvaluateWatchdog={(input) => handleEvaluateWatchdog(input as unknown as Record<string, unknown>)}
              onWatchdogAction={handleWatchdogAction}
              onCheckFollowups={handleCheckFollowups}
              onVerifyEpisode={handleVerifyEpisode}
            />
          )}

          {activeSubTab === 'kitchen' && (
            <CebaKitchenPanel
              cropPacks={cropPacks}
              devices={kitchenDevices}
              hooks={kitchenHooks}
              hives={userHives}
              apiaries={userApiaries}
              defaultPhone={bindingsByChannel.whatsapp?.address || undefined}
              telemetryResult={telemetryResult}
              dispatchResult={hookDispatchResult}
              deployingPackSlug={deployingPackSlug}
              registeringDevice={registeringDevice}
              ingestingTelemetry={ingestingTelemetry}
              creatingHook={creatingKitchenHook}
              dispatchingHook={dispatchingKitchenHook}
              onDeployCropPack={handleDeployCropPack}
              onRegisterDevice={handleRegisterDevice}
              onIngestTelemetry={handleIngestTelemetry}
              onCreateHook={handleCreateKitchenHook}
              onDispatchHook={handleDispatchKitchenHook}
            />
          )}

          {activeSubTab === 'dispatch' && (
            <MemoryAndAuditPanel
              selectedChannel={selectedChannel}
              onSelectChannel={setSelectedChannel}
              messages={messages}
              memories={memories}
              actionLogs={actionLogs}
              dispatchingCategory={dispatchingCategory}
              savingMemory={savingMemory}
              deletingMemoryId={deletingMemoryId}
              onQuickDispatch={handleQuickDispatch}
              onSaveMemory={handleSaveMemory}
              onTogglePinMemory={handleTogglePinMemory}
              onDeleteMemory={handleDeleteMemory}
            />
          )}

          {activeSubTab === 'templates' && (
            <MetaTemplatesAndEscalationPanel
              lastInboundAt={activeBinding.last_inbound_at}
              verified={activeBinding.verified}
              templates={metaTemplates}
              escalations={escalations}
              loading={loadingTemplates}
              onSendTemplate={handleSendMetaTemplate}
              onCreateEscalation={handleCreateEscalation}
              onUpdateEscalation={handleUpdateEscalation}
              onRefresh={() => void refreshTemplatesAndEscalations()}
            />
          )}
        </>
      )}
    </div>
  );
};

export default WhatsAppHubView;
