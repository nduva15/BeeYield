import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Clock,
  Cpu,
  ExternalLink,
  History,
  Loader2,
  MessageCircle,
  Phone,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/beeyield/GlassTheme';
import { cn } from '@/lib/utils';
import {
  confirmChannelVerification,
  createRecipe,
  createWebhookKey,
  deleteMemory,
  deleteRecipe,
  getMessagingChannels,
  getRecipePresets,
  getUnifiedMessages,
  listActionLogs,
  listMemories,
  listRecipes,
  listWebhookKeys,
  requestChannelVerification,
  revokeWebhookKey,
  runProactiveOutreach,
  saveMemory,
  sendChannelMessage,
  testCebaMessaging,
  testInboundApiWebhook,
  updateMessagingChannel,
  updateRecipe,
  type CebaActionLog,
  type CebaAutomation,
  type CebaMemory,
  type CebaWebhookKey,
  type ChannelBinding,
  type ChannelProviderStatus,
  type CreateWebhookKeyResponse,
  type MemoryCategory,
  type MessageCategory,
  type MessagingChannel,
  type MessagingChannelsResponse,
  type MessagingLanguage,
  type ProactiveRunResult,
  type RecipePreset,
  type UnifiedMessage,
} from '@/services/cebaMessagingService';
import {
  getWhatsAppMessages,
  getWhatsAppSettings,
  type WhatsAppSettings,
} from '@/services/whatsappService';
import { ChannelSetupPanel } from '@/components/beeyield/messaging/ChannelSetupPanel';
import {
  CebaAgenticChatPanel,
  type ChatPreviewMessage,
} from '@/components/beeyield/messaging/CebaAgenticChatPanel';
import { RecipesAutomationsPanel } from '@/components/beeyield/messaging/RecipesAutomationsPanel';
import { MemoryAndAuditPanel } from '@/components/beeyield/messaging/MemoryAndAuditPanel';
import {
  CHANNEL_META,
  MESSAGING_CHANNELS,
  createDefaultBinding,
  formatHourLabel,
  getApiErrorMessage,
  getProviderBadgeMeta,
} from '@/components/beeyield/messaging/messagingUtils';

export interface WhatsAppHubViewProps {
  onTabChange?: (tab: string, message?: string, action?: string) => void;
  embedded?: boolean;
}

type SubTab = 'setup' | 'ceba' | 'recipes' | 'dispatch';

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
    quiet_hours_start: wa.quiet_hours_start ?? null,
    quiet_hours_end: wa.quiet_hours_end ?? null,
    last_inbound_at: wa.last_inbound_at ?? null,
    last_outbound_at: wa.last_outbound_at ?? null,
    created_at: wa.created_at,
    updated_at: wa.updated_at,
  };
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
      const ch = entry.channel;
      if (!ch || !MESSAGING_CHANNELS.includes(ch)) continue;
      const rawBinding = 'binding' in entry && entry.binding ? entry.binding : (entry as ChannelBinding);
      bindings[ch] = {
        ...createDefaultBinding(ch),
        ...rawBinding,
        channel: ch,
      };
      if ('provider_status' in entry && entry.provider_status) {
        providers[ch] = entry.provider_status;
      }
    }
  } else if (res.channels && typeof res.channels === 'object') {
    for (const ch of MESSAGING_CHANNELS) {
      const entry = res.channels[ch];
      if (entry?.binding) {
        bindings[ch] = { ...createDefaultBinding(ch), ...entry.binding, channel: ch };
      }
      if (entry?.provider_status) {
        providers[ch] = entry.provider_status;
      }
    }
  }

  if (Array.isArray(res.bindings)) {
    for (const b of res.bindings) {
      if (b?.channel && MESSAGING_CHANNELS.includes(b.channel)) {
        bindings[b.channel] = { ...createDefaultBinding(b.channel), ...b, channel: b.channel };
      }
    }
  }

  const providerMap = res.provider_statuses || res.providers;
  if (providerMap && typeof providerMap === 'object') {
    for (const ch of MESSAGING_CHANNELS) {
      if (providerMap[ch]) {
        providers[ch] = providerMap[ch];
      }
    }
  }

  return { bindings, providers };
}

const WhatsAppHubView: React.FC<WhatsAppHubViewProps> = ({ embedded = false }) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('setup');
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
  const [inboundWebhookResult, setInboundWebhookResult] = useState<ProactiveRunResult | null>(null);
  const [latestCreatedKey, setLatestCreatedKey] = useState<CreateWebhookKeyResponse | null>(null);

  const [savingSettings, setSavingSettings] = useState(false);
  const [askingCeba, setAskingCeba] = useState(false);
  const [dispatchingCategory, setDispatchingCategory] = useState<MessageCategory | null>(null);
  const [runningProactive, setRunningProactive] = useState(false);
  const [creatingRecipe, setCreatingRecipe] = useState(false);
  const [mutatingRecipeId, setMutatingRecipeId] = useState<string | null>(null);
  const [savingMemory, setSavingMemory] = useState(false);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [creatingWebhookKey, setCreatingWebhookKey] = useState(false);
  const [revokingWebhookKeyId, setRevokingWebhookKeyId] = useState<string | null>(null);
  const [testingInboundWebhook, setTestingInboundWebhook] = useState(false);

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
        webhookKeysRes,
      ] = await Promise.all([
        getMessagingChannels().catch(() => null),
        getUnifiedMessages('all', 60).catch(() => null),
        getRecipePresets().catch(() => null),
        listRecipes().catch(() => null),
        listMemories().catch(() => null),
        listActionLogs(30).catch(() => null),
        listWebhookKeys().catch(() => null),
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
      setWebhookKeys(Array.isArray(webhookKeysRes?.keys) ? webhookKeysRes.keys : []);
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

  const refreshMessages = useCallback(async () => {
    try {
      const res = await getUnifiedMessages('all', 60);
      setMessages(
        (res?.messages || []).map((m) => ({
          ...m,
          channel: (m.channel || 'whatsapp') as MessagingChannel,
        }))
      );
    } catch {
      // non-blocking refresh
    }
  }, []);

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

  const refreshWebhookKeys = useCallback(async () => {
    try {
      const res = await listWebhookKeys();
      setWebhookKeys(Array.isArray(res?.keys) ? res.keys : []);
    } catch {
      // non-blocking
    }
  }, []);

  const activeBinding = bindingsByChannel[selectedChannel];
  const activeProvider = providersByChannel[selectedChannel];
  const activeMeta = CHANNEL_META[selectedChannel];
  const providerBadge = useMemo(
    () => getProviderBadgeMeta(selectedChannel, activeProvider),
    [selectedChannel, activeProvider]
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
          [channel]: { ...createDefaultBinding(channel), ...updated, channel },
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
      const res = await sendChannelMessage({
        channel,
        category,
        message: body,
        language: (binding.preferred_language as MessagingLanguage) || 'auto',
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
      const res = await testCebaMessaging({
        channel: selectedChannel,
        prompt,
        language: (activeBinding.preferred_language as MessagingLanguage) || 'auto',
        execute_tools: options.executeTools,
        deliver: options.deliver,
        image_base64: options.imageBase64,
        image_type: options.imageType,
      });

      if (typeof res.sensors_connected === 'boolean') {
        setSensorsConnected(res.sensors_connected);
      }

      const toolResult = res.tool_result || res.action || null;
      const delivered = Boolean(options.deliver && activeBinding.verified && res.delivery);
      const nowMs = Date.now();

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
            ceba_provider: res.ceba_provider,
            toolResult,
            buttons: res.buttons,
            imageAnalyzed: res.image_analyzed ?? Boolean(options.imageBase64),
            created_at: new Date(nowMs + 1).toISOString(),
          },
        ]);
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

  return (
    <div className={cn('w-full space-y-5 sm:space-y-6 pb-10', !embedded && 'p-4 sm:p-6')}>
      {/* Header */}
      <PageHeader
        icon={MessageCircle}
        label="CEBA Messaging Hub"
        color="text-emerald-600 dark:text-emerald-400"
        bg="bg-emerald-50 dark:bg-emerald-500/15"
        borderColor="border-emerald-200 dark:border-emerald-500/30"
        title={
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Unified CEBA Messaging, Recipes &amp; Memory
          </span>
        }
        subtitle="Proactive outreach, natural-language automations, chat-first agentic actions, and persistent memory across WhatsApp, SMS, Telegram & iMessage."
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

      {/* 4 Pill Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-border bg-stone-100/80 dark:bg-stone-900/60 w-fit max-w-full">
        {(
          [
            { id: 'setup', label: 'Setup & Channels', icon: Sliders },
            { id: 'ceba', label: 'CEBA AI Chat', icon: Bot },
            { id: 'recipes', label: 'Recipes & Automations', icon: Zap },
            { id: 'dispatch', label: 'Memory & History', icon: History },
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
          <p className="text-xs font-medium">Loading CEBA Messaging Hub...</p>
        </div>
      ) : (
        <>
          {activeSubTab === 'setup' && (
            <ChannelSetupPanel
              selectedChannel={selectedChannel}
              onSelectChannel={setSelectedChannel}
              bindingsByChannel={bindingsByChannel}
              providersByChannel={providersByChannel}
              savingSettings={savingSettings}
              onPatchChannel={handlePatchChannel}
              onUpdateLocalBinding={handleUpdateLocalBinding}
              onRequestVerification={handleRequestVerification}
              onConfirmVerification={handleConfirmVerification}
            />
          )}

          {activeSubTab === 'ceba' && (
            <CebaAgenticChatPanel
              selectedChannel={selectedChannel}
              onSelectChannel={setSelectedChannel}
              bindingsByChannel={bindingsByChannel}
              messages={messages}
              previewMessages={previewMessages}
              askingCeba={askingCeba}
              sensorsConnected={sensorsConnected}
              onRefreshMessages={refreshMessages}
              onSendCebaPrompt={handleSendCebaPrompt}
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
        </>
      )}
    </div>
  );
};

export default WhatsAppHubView;
