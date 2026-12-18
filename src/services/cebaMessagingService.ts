import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/services/api';
import {
  computeWhatsApp24hWindow,
  type WhatsApp24hWindowStatus,
} from '@/services/whatsappService';

export { computeWhatsApp24hWindow, type WhatsApp24hWindowStatus };

export type MessagingChannel = 'whatsapp' | 'sms' | 'telegram' | 'imessage';

export type MessagingLanguage = 'auto' | 'en' | 'sw' | 'sheng';

export type PreferredLanguage = MessagingLanguage;

export type MessageDirection = 'inbound' | 'outbound';

export type MessageCategory =
  | 'ceba_chat'
  | 'daily_briefing'
  | 'weather_alert'
  | 'hive_alert'
  | 'hourly_report'
  | 'proactive_recipe'
  | 'agent_action'
  | 'utility_template'
  | 'media_diagnosis'
  | 'escalation'
  | 'verification'
  | 'system'
  | string;

export type AutomationSource = 'preset' | 'natural_language' | 'custom';

export type AutomationTriggerType =
  | 'schedule'
  | 'weather_threshold'
  | 'hourly_datapoint'
  | 'forage_dearth'
  | 'task_due'
  | 'webhook_event';

export type AutomationActionType =
  | 'send_briefing'
  | 'send_alert'
  | 'create_task'
  | 'add_note'
  | 'run_ceba_prompt';

export type MemoryCategory =
  | 'preference'
  | 'apiary_fact'
  | 'hive_fact'
  | 'schedule'
  | 'goal'
  | 'general';

export interface ChannelProviderStatus {
  channel?: MessagingChannel;
  provider:
    | 'meta_cloud'
    | 'twilio'
    | 'twilio_sms'
    | 'africastalking'
    | 'telegram_bot'
    | 'imessage_relay'
    | 'dry_run'
    | string;
  configured: boolean;
  display_phone?: string | null;
  bot_username?: string | null;
  from?: string | null;
  api_version?: string;
  required_env_vars?: string[];
}

export interface ChannelBinding {
  id?: string;
  user_id?: string;
  channel: MessagingChannel;
  address: string | null;
  display_label?: string | null;
  verified: boolean;
  enabled: boolean;
  daily_briefing_enabled: boolean;
  daily_briefing_hour: number;
  weather_alerts_enabled: boolean;
  hive_alerts_enabled: boolean;
  hourly_report_enabled: boolean;
  ceba_chat_enabled: boolean;
  proactive_enabled: boolean;
  preferred_language: PreferredLanguage | string;
  voice_reply_enabled?: boolean;
  timezone?: string;
  quiet_hours_start?: number | null;
  quiet_hours_end?: number | null;
  metadata?: Record<string, unknown>;
  last_inbound_at?: string | null;
  last_outbound_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type ChannelUpdatePayload = Partial<ChannelBinding> & {
  phone?: string | null;
  handle?: string | null;
  voice_reply_enabled?: boolean;
  timezone?: string;
};

export interface ChannelEntry {
  channel: MessagingChannel;
  binding: ChannelBinding;
  provider_status: ChannelProviderStatus;
}

export type ChannelResponseEntry =
  | ChannelEntry
  | (ChannelBinding & {
      binding?: ChannelBinding | null;
      provider_status?: ChannelProviderStatus | null;
    });

export interface MessagingChannelsResponse {
  channels?:
    | ChannelResponseEntry[]
    | Partial<
        Record<
          MessagingChannel,
          | ChannelBinding
          | {
              binding?: ChannelBinding | null;
              provider_status?: ChannelProviderStatus | null;
            }
        >
      >;
  bindings?: ChannelBinding[];
  providers?: Record<string, ChannelProviderStatus>;
  provider_statuses?: Record<string, ChannelProviderStatus>;
  sensors_connected?: boolean;
}

export interface UpdateChannelResponse {
  channel?: MessagingChannel;
  binding?: ChannelBinding;
  settings?: ChannelBinding;
  provider_status?: ChannelProviderStatus;
  sensors_connected?: boolean;
}

export interface ChannelVerifyRequestResponse {
  status: string;
  channel?: MessagingChannel;
  address?: string;
  phone_e164?: string;
  expires_at?: string;
  provider?: string;
  delivery_status?: string;
  dry_run_code?: string | null;
  sensors_connected?: boolean;
}

export interface ChannelVerifyConfirmResponse {
  verified: boolean;
  channel?: MessagingChannel;
  binding?: ChannelBinding;
  settings?: ChannelBinding;
  sensors_connected?: boolean;
}

export interface ChannelDeliveryResult {
  ok?: boolean;
  sent?: boolean;
  channel?: MessagingChannel;
  provider?: string;
  status?: string;
  provider_message_id?: string | null;
  chunks?: number;
  error?: string;
}

export interface UnifiedMessage {
  id: string;
  user_id?: string;
  channel: MessagingChannel;
  address?: string | null;
  phone_e164?: string | null;
  direction: MessageDirection;
  category: MessageCategory;
  body: string;
  provider?: string | null;
  provider_message_id?: string | null;
  status?: 'queued' | 'sent' | 'delivered' | 'read' | 'received' | 'failed' | 'dry_run' | string;
  ceba_provider?: string | null;
  media_type?: string;
  media_url?: string | null;
  media_mime_type?: string | null;
  reply_audio_url?: string | null;
  template_name?: string | null;
  media_analysis_json?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export type CebaMessageRecord = UnifiedMessage;

export interface UnifiedMessagesResponse {
  messages: UnifiedMessage[];
  count?: number;
  channel?: MessagingChannel | string | null;
  sensors_connected?: boolean;
}

export interface SendChannelMessagePayload {
  channel?: MessagingChannel;
  category?: MessageCategory;
  message?: string;
  language?: MessagingLanguage;
}

export interface SendChannelMessageResponse {
  status?: string;
  channel?: MessagingChannel;
  delivery?: ChannelDeliveryResult;
  message?: UnifiedMessage;
  sensors_connected?: boolean;
}

export interface AgentToolExecutionResult {
  handled?: boolean;
  tool_name: string;
  status: 'executed' | 'rejected' | 'failed' | string;
  arguments?: Record<string, unknown>;
  result?: Record<string, unknown>;
  reply?: string;
  target_table?: string | null;
  target_id?: string | null;
  sensors_connected?: boolean;
}

export interface CebaMessagingTestPayload {
  channel?: MessagingChannel;
  prompt: string;
  message?: string;
  language?: MessagingLanguage;
  execute_tools?: boolean;
  deliver?: boolean;
  image_base64?: string;
  image_type?: string;
}

export interface CebaMessagingTestResponse {
  reply: string;
  channel?: MessagingChannel;
  chunks?: string[];
  whatsapp_chunks?: string[];
  ceba_provider?: string;
  sensors_connected?: boolean;
  sent?: boolean;
  delivery?: ChannelDeliveryResult | null;
  tool_result?: AgentToolExecutionResult | null;
  action?: AgentToolExecutionResult | null;
  memories_used?: number;
  buttons?: Array<{ id: string; title: string }>;
  image_analyzed?: boolean;
}

export interface CebaAutomation {
  id: string;
  user_id?: string;
  slug?: string | null;
  name: string;
  description?: string | null;
  source: AutomationSource | string;
  trigger_type: AutomationTriggerType | string;
  condition_json: Record<string, unknown>;
  natural_language_rule?: string | null;
  action_type: AutomationActionType | string;
  action_payload: Record<string, unknown>;
  channel_preference: MessagingChannel | 'auto' | string;
  schedule_hour?: number | null;
  cooldown_minutes: number;
  enabled: boolean;
  last_evaluated_at?: string | null;
  last_triggered_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RecipePreset {
  slug: string;
  name: string;
  description: string;
  trigger_type: AutomationTriggerType | string;
  condition_json?: Record<string, unknown>;
  action_type: AutomationActionType | string;
  schedule_hour?: number | null;
  cooldown_minutes?: number;
  example_rule?: string;
  category?: string;
}

export interface RecipePresetsResponse {
  presets: RecipePreset[];
  sensors_connected?: boolean;
}

export interface RecipesListResponse {
  recipes?: CebaAutomation[];
  automations?: CebaAutomation[];
  count?: number;
  sensors_connected?: boolean;
}

export interface CreateRecipePayload {
  preset_slug?: string;
  slug?: string;
  natural_language_rule?: string;
  rule?: string;
  name?: string;
  description?: string;
  trigger_type?: AutomationTriggerType;
  condition_json?: Record<string, unknown>;
  action_type?: AutomationActionType;
  action_payload?: Record<string, unknown>;
  channel_preference?: MessagingChannel | 'auto';
  schedule_hour?: number | null;
  cooldown_minutes?: number;
  enabled?: boolean;
}

export interface RecipeMutationResponse {
  recipe?: CebaAutomation;
  automation?: CebaAutomation;
  sensors_connected?: boolean;
}

export interface CebaMemory {
  id: string;
  user_id?: string;
  memory_key: string;
  category: MemoryCategory | string;
  content: string;
  source_channel: string;
  confidence?: number;
  is_pinned: boolean;
  last_used_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MemoriesListResponse {
  memories: CebaMemory[];
  count?: number;
  sensors_connected?: boolean;
}

export interface SaveMemoryPayload {
  memory_key?: string;
  category?: MemoryCategory;
  content: string;
  is_pinned?: boolean;
  source_channel?: string;
}

export interface SaveMemoryResponse {
  memory: CebaMemory;
  sensors_connected?: boolean;
}

export interface CebaActionLog {
  id: string;
  user_id?: string;
  channel: MessagingChannel | 'dashboard' | 'api' | string;
  tool_name: string;
  arguments_json: Record<string, unknown>;
  result_json: Record<string, unknown>;
  status: 'executed' | 'rejected' | 'failed' | string;
  target_table?: string | null;
  target_id?: string | null;
  created_at: string;
}

export interface ActionLogsListResponse {
  actions?: CebaActionLog[];
  action_logs?: CebaActionLog[];
  count?: number;
  sensors_connected?: boolean;
}

export interface ProactiveRunItem {
  id?: string;
  recipe_id?: string;
  automation_id?: string | null;
  name?: string | null;
  trigger_type?: string;
  matched?: boolean;
  run_kind?: string;
  dedupe_key?: string;
  channel?: MessagingChannel | string;
  status?:
    | 'sent'
    | 'dry_run'
    | 'suppressed_quiet_hours'
    | 'suppressed_cooldown'
    | 'suppressed_disabled'
    | 'failed'
    | 'not_triggered'
    | 'evaluated'
    | string;
  message?: string | null;
  summary?: string | null;
  reason?: string | null;
  delivery?: ChannelDeliveryResult | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
}

export interface ProactiveRunPayload {
  force?: boolean;
  channel?: MessagingChannel;
  dry_run_preview?: boolean;
}

export interface ProactiveRunResult {
  status?: string;
  user_id?: string;
  channel?: MessagingChannel | string | null;
  dry_run_preview?: boolean;
  evaluated?: number;
  dispatched?: number;
  sent?: number;
  suppressed?: number;
  runs?: ProactiveRunItem[];
  results?: ProactiveRunItem[];
  sensors_connected: boolean;
  evaluated_at?: string;
}

export interface MetaTemplateQuickReplyButton {
  id: string;
  title: string;
}

export interface MetaUtilityTemplate {
  name: string;
  category: 'UTILITY' | 'SERVICE' | 'AUTHENTICATION' | 'MARKETING' | string;
  title: string;
  body_preview: string;
  variables: string[];
  quick_reply_buttons: Array<{ id: string; title: string }>;
  kenya_rate_usd: number;
  use_case: string;
}

export interface MetaUtilityTemplatesResponse {
  templates: MetaUtilityTemplate[];
  window: {
    open: boolean;
    hours_remaining: number;
    requires_template: boolean;
  };
}

export type EscalationSeverity = 'low' | 'medium' | 'high' | 'critical';

export type EscalationStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';

export interface AgronomistEscalation {
  id: string;
  user_id: string;
  hive_id?: string | null;
  hive_name?: string | null;
  channel: MessagingChannel | string;
  reason: string;
  severity: EscalationSeverity | string;
  status: EscalationStatus | string;
  media_type?: string | null;
  media_url?: string | null;
  media_analysis_json?: Record<string, unknown> | null;
  ai_summary?: string | null;
  agronomist_notes?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface CebaMediaTestPayload {
  channel: MessagingChannel;
  mediaType: 'image' | 'audio';
  mediaBase64: string;
  mimeType: string;
  filename?: string;
  hiveId?: string;
  hiveName?: string;
  caption?: string;
  deliverToChannel?: boolean;
}

export interface CebaMediaTestResponse {
  ok: boolean;
  media_type: 'image' | 'audio';
  analysis: Record<string, unknown>;
  fusion?: Record<string, unknown> | null;
  reply: string;
  transcript?: string | null;
  quick_reply_buttons?: Array<{ id: string; title: string }>;
  escalated?: boolean;
  escalation_id?: string | null;
  delivered?: boolean;
  delivery?: Record<string, unknown> | null;
}

export interface SendMetaUtilityTemplatePayload {
  templateName: string;
  variables?: string[];
  channel?: MessagingChannel;
}

export interface SendMetaUtilityTemplateResponse {
  ok: boolean;
  delivery: Record<string, unknown>;
  template_name: string;
}

export interface CreateAgronomistEscalationPayload {
  reason: string;
  severity?: EscalationSeverity;
  hiveId?: string;
  hiveName?: string;
  aiSummary?: string;
  mediaType?: string;
}

export interface UpdateAgronomistEscalationPayload {
  status?: EscalationStatus;
  agronomist_notes?: string;
}

export const DEFAULT_META_UTILITY_TEMPLATES: MetaUtilityTemplate[] = [
  {
    name: 'hive_critical_alert',
    category: 'UTILITY',
    title: 'Colony Critical Health & Pest Alert',
    body_preview:
      'URGENT {{1}}: {{2}} detected ({{3}}). Recommended action: {{4}}.',
    variables: ['hive_name', 'alert_type', 'evidence_summary', 'recommended_action'],
    quick_reply_buttons: [
      { id: 'ack_alert', title: 'Inspecting Now' },
      { id: 'confirm_kweli', title: '1/Kweli Confirmed' },
      { id: 'ipm_steps', title: 'IPM Action Steps' },
    ],
    kenya_rate_usd: 0.004,
    use_case:
      'Urgent Varroa, robbing, swarm, or brood pathology alert outside the 24h window.',
  },
  {
    name: 'daily_apiary_brief',
    category: 'UTILITY',
    title: 'Daily Apiary Briefing',
    body_preview:
      'Daily Apiary Brief ({{1}}): {{2}} hives monitored, {{3}} active alerts. Weather: {{4}}.',
    variables: ['date_label', 'hive_count', 'alert_count', 'weather_summary'],
    quick_reply_buttons: [
      { id: 'view_hives', title: 'Hive Status' },
      { id: 'view_alerts', title: 'Active Alerts' },
      { id: 'forage_weather', title: 'Forage Weather' },
    ],
    kenya_rate_usd: 0.004,
    use_case:
      'Scheduled morning summary of hives, active alerts, and bee flight weather.',
  },
  {
    name: 'inspection_reminder',
    category: 'UTILITY',
    title: 'Hive Inspection Reminder',
    body_preview:
      'Inspection Reminder for {{1}}: {{2}} due by {{3}}. Best East Africa window: 06:30-09:00 EAT.',
    variables: ['hive_name', 'inspection_task', 'due_date'],
    quick_reply_buttons: [
      { id: 'log_done', title: 'Done Inspecting' },
      { id: 'send_photo', title: 'Send Comb Photo' },
      { id: 'snooze_48h', title: 'Remind in 48h' },
    ],
    kenya_rate_usd: 0.004,
    use_case: 'Proactive reminder for due brood, queen, or super inspections.',
  },
  {
    name: 'harvest_readiness',
    category: 'UTILITY',
    title: 'Harvest Readiness Notice',
    body_preview:
      'Harvest Readiness for {{1}}: {{2}} kg net gain. Confirm >=80% capped cells and <18.5% refractometer moisture before extracting.',
    variables: ['hive_name', 'net_gain_kg'],
    quick_reply_buttons: [
      { id: 'harvest_checklist', title: 'Harvest Checklist' },
      { id: 'log_harvest', title: 'Log Harvest' },
      { id: 'honey_prices', title: 'Honey Prices' },
    ],
    kenya_rate_usd: 0.004,
    use_case:
      'Notifies the farmer when colony weight gain indicates honey harvest readiness.',
  },
  {
    name: 'sensor_offline_warning',
    category: 'UTILITY',
    title: 'IoT Sensor Offline Warning',
    body_preview:
      'Sensor Offline on {{1}}: No telemetry for {{2}} hours (last battery {{3}}%). Check solar panel & SIM signal.',
    variables: ['hive_name', 'offline_hours', 'last_battery_pct'],
    quick_reply_buttons: [
      { id: 'fix_sensor', title: 'Fix Sensor' },
      { id: 'manual_photo', title: 'Send Photo Check' },
      { id: 'mute_24h', title: 'Mute 24h' },
    ],
    kenya_rate_usd: 0.004,
    use_case:
      'Alerts when a linked ApiSense hardware node stops reporting telemetry.',
  },
  {
    name: 'media_diagnostic_alert',
    category: 'UTILITY',
    title: 'BeeVision / BeeSound Diagnostic Alert',
    body_preview:
      'BeeYield Diagnostic ({{1}}): {{2}} — {{3}}. Next step: {{4}}.',
    variables: ['hive_name', 'modality_label', 'finding_summary', 'next_step'],
    quick_reply_buttons: [
      { id: 'confirm_kweli', title: '1/Kweli Confirmed' },
      { id: 'send_audio', title: 'Send Hive Audio' },
      { id: 'coloss_wash', title: '300-Bee Wash' },
    ],
    kenya_rate_usd: 0.004,
    use_case:
      'Follow-up alert summarizing a comb-photo or hive-audio screening result.',
  },
];

function cloneDefaultMetaUtilityTemplates(): MetaUtilityTemplate[] {
  return DEFAULT_META_UTILITY_TEMPLATES.map((tpl) => ({
    ...tpl,
    variables: [...tpl.variables],
    quick_reply_buttons: tpl.quick_reply_buttons.map((btn) => ({ ...btn })),
  }));
}

export interface CebaWebhookKey {
  id: string;
  label: string;
  key_prefix: string;
  revoked: boolean;
  last_used_at: string | null;
  created_at: string;
}

export interface WebhookKeysListResponse {
  keys: CebaWebhookKey[];
  count?: number;
  sensors_connected?: boolean;
}

export interface CreateWebhookKeyResponse {
  key: CebaWebhookKey;
  api_key: string;
  webhook_url: string;
  sensors_connected?: boolean;
}

export interface InboundApiWebhookPayload {
  event_type?: string;
  message?: string;
  channel?: MessagingChannel;
  force?: boolean;
  event_id?: string;
  event?: Record<string, unknown>;
}

export async function getMessagingChannels(): Promise<MessagingChannelsResponse> {
  return apiGet<MessagingChannelsResponse>('/messaging/channels');
}

export async function updateMessagingChannel(
  channel: MessagingChannel,
  patch: ChannelUpdatePayload
): Promise<UpdateChannelResponse> {
  return apiPut<UpdateChannelResponse>(`/messaging/channels/${encodeURIComponent(channel)}`, patch);
}

export async function requestChannelVerification(
  channel: MessagingChannel,
  address?: string
): Promise<ChannelVerifyRequestResponse> {
  const clean = address?.trim();
  const payload = clean ? { address: clean } : {};
  return apiPost<ChannelVerifyRequestResponse>(
    `/messaging/channels/${encodeURIComponent(channel)}/verify/request`,
    payload
  );
}

export async function confirmChannelVerification(
  channel: MessagingChannel,
  code: string
): Promise<ChannelVerifyConfirmResponse> {
  return apiPost<ChannelVerifyConfirmResponse>(
    `/messaging/channels/${encodeURIComponent(channel)}/verify/confirm`,
    { code: code.trim() }
  );
}

export async function sendChannelMessage(
  payload: SendChannelMessagePayload
): Promise<SendChannelMessageResponse> {
  return apiPost<SendChannelMessageResponse>('/messaging/send', payload);
}

export async function testCebaMessaging(
  payload: CebaMessagingTestPayload
): Promise<CebaMessagingTestResponse> {
  const trimmed = payload.prompt.trim();
  const body: Record<string, unknown> = {
    channel: payload.channel || 'whatsapp',
    prompt: trimmed,
    message: (payload.message || trimmed).trim(),
    language: payload.language || 'auto',
    execute_tools: payload.execute_tools ?? true,
    deliver: payload.deliver ?? false,
  };
  if (payload.image_base64) {
    body.image_base64 = payload.image_base64;
    if (payload.image_type) {
      body.image_type = payload.image_type;
    }
  }
  return apiPost<CebaMessagingTestResponse>('/messaging/ceba-test', body);
}

export async function getUnifiedMessages(
  channel?: MessagingChannel | 'all',
  limit = 50
): Promise<UnifiedMessagesResponse> {
  const params: Record<string, unknown> = { limit };
  if (channel && channel !== 'all') {
    params.channel = channel;
  }
  return apiGet<UnifiedMessagesResponse>('/messaging/messages', params);
}

export async function getRecipePresets(): Promise<RecipePresetsResponse> {
  return apiGet<RecipePresetsResponse>('/messaging/recipes/presets');
}

export async function listRecipes(): Promise<RecipesListResponse> {
  return apiGet<RecipesListResponse>('/messaging/recipes');
}

export async function createRecipe(
  payload: CreateRecipePayload
): Promise<RecipeMutationResponse> {
  return apiPost<RecipeMutationResponse>('/messaging/recipes', payload);
}

export async function updateRecipe(
  recipeId: string,
  patch: Partial<
    Pick<
      CebaAutomation,
      | 'name'
      | 'description'
      | 'enabled'
      | 'channel_preference'
      | 'schedule_hour'
      | 'cooldown_minutes'
      | 'condition_json'
      | 'action_payload'
    >
  >
): Promise<RecipeMutationResponse> {
  return apiPatch<RecipeMutationResponse>(
    `/messaging/recipes/${encodeURIComponent(recipeId)}`,
    patch
  );
}

export async function deleteRecipe(
  recipeId: string
): Promise<{ deleted?: boolean; ok?: boolean; id?: string; sensors_connected?: boolean }> {
  return apiDelete(`/messaging/recipes/${encodeURIComponent(recipeId)}`);
}

export async function listMemories(): Promise<MemoriesListResponse> {
  return apiGet<MemoriesListResponse>('/messaging/memories');
}

export async function saveMemory(
  payload: SaveMemoryPayload
): Promise<SaveMemoryResponse> {
  return apiPost<SaveMemoryResponse>('/messaging/memories', payload);
}

export async function deleteMemory(
  memoryId: string
): Promise<{ deleted?: boolean; ok?: boolean; sensors_connected?: boolean }> {
  return apiDelete(`/messaging/memories/${encodeURIComponent(memoryId)}`);
}

export async function listActionLogs(limit = 30): Promise<ActionLogsListResponse> {
  return apiGet<ActionLogsListResponse>('/messaging/actions', { limit });
}

export async function executeAgentTool(
  toolName: string,
  args: Record<string, unknown> = {},
  channel: MessagingChannel | 'dashboard' = 'dashboard'
): Promise<AgentToolExecutionResult> {
  return apiPost<AgentToolExecutionResult>('/messaging/tools/execute', {
    tool_name: toolName,
    arguments: args,
    channel,
  });
}

export async function runProactiveOutreach(
  payload: ProactiveRunPayload = {}
): Promise<ProactiveRunResult> {
  return apiPost<ProactiveRunResult>('/messaging/proactive/run', payload);
}

export async function analyzeCebaMedia(
  payload: CebaMediaTestPayload
): Promise<CebaMediaTestResponse> {
  return apiPost<CebaMediaTestResponse>('/messaging/ceba-media-test', {
    channel: payload.channel,
    media_type: payload.mediaType,
    media_base64: payload.mediaBase64,
    mime_type: payload.mimeType,
    filename: payload.filename,
    hive_id: payload.hiveId,
    hive_name: payload.hiveName,
    caption: payload.caption,
    deliver_to_channel: payload.deliverToChannel ?? false,
  });
}

export async function listMetaUtilityTemplates(): Promise<MetaUtilityTemplatesResponse> {
  try {
    const res = await apiGet<Partial<MetaUtilityTemplatesResponse>>('/messaging/templates');
    const templates =
      Array.isArray(res?.templates) && res.templates.length > 0
        ? res.templates
        : cloneDefaultMetaUtilityTemplates();
    const win = res?.window;
    return {
      templates,
      window: {
        open: Boolean(win?.open),
        hours_remaining: typeof win?.hours_remaining === 'number' ? win.hours_remaining : 0,
        requires_template:
          typeof win?.requires_template === 'boolean' ? win.requires_template : !win?.open,
      },
    };
  } catch (err: unknown) {
    const status = (err as { status?: number } | null)?.status;
    if (status === undefined || status === 404 || status >= 500) {
      return {
        templates: cloneDefaultMetaUtilityTemplates(),
        window: {
          open: false,
          hours_remaining: 0,
          requires_template: true,
        },
      };
    }
    throw err;
  }
}

export async function sendMetaUtilityTemplate(
  payload: SendMetaUtilityTemplatePayload
): Promise<SendMetaUtilityTemplateResponse> {
  return apiPost<SendMetaUtilityTemplateResponse>('/messaging/send-template', {
    template_name: payload.templateName,
    variables: payload.variables ?? [],
    channel: payload.channel ?? 'whatsapp',
  });
}

export async function listAgronomistEscalations(): Promise<AgronomistEscalation[]> {
  const res = await apiGet<
    | AgronomistEscalation[]
    | { escalations?: AgronomistEscalation[]; items?: AgronomistEscalation[] }
  >('/messaging/escalations');
  if (Array.isArray(res)) {
    return res;
  }
  if (res && typeof res === 'object') {
    if (Array.isArray(res.escalations)) return res.escalations;
    if (Array.isArray(res.items)) return res.items;
  }
  return [];
}

export async function createAgronomistEscalation(
  payload: CreateAgronomistEscalationPayload
): Promise<AgronomistEscalation> {
  const res = await apiPost<
    AgronomistEscalation | { escalation?: AgronomistEscalation; item?: AgronomistEscalation }
  >('/messaging/escalations', {
    reason: payload.reason.trim(),
    severity: payload.severity ?? 'medium',
    hive_id: payload.hiveId,
    hive_name: payload.hiveName?.trim() || undefined,
    ai_summary: payload.aiSummary?.trim() || undefined,
    media_type: payload.mediaType,
  });
  if (res && typeof res === 'object' && 'escalation' in res && res.escalation) {
    return res.escalation;
  }
  if (res && typeof res === 'object' && 'item' in res && res.item) {
    return res.item;
  }
  return res as AgronomistEscalation;
}

export async function updateAgronomistEscalation(
  id: string,
  patch: UpdateAgronomistEscalationPayload
): Promise<AgronomistEscalation> {
  const res = await apiPatch<
    AgronomistEscalation | { escalation?: AgronomistEscalation; item?: AgronomistEscalation }
  >(`/messaging/escalations/${encodeURIComponent(id)}`, patch);
  if (res && typeof res === 'object' && 'escalation' in res && res.escalation) {
    return res.escalation;
  }
  if (res && typeof res === 'object' && 'item' in res && res.item) {
    return res.item;
  }
  return res as AgronomistEscalation;
}

export async function listWebhookKeys(): Promise<WebhookKeysListResponse> {
  return apiGet<WebhookKeysListResponse>('/messaging/webhook-keys');
}

export async function createWebhookKey(label: string): Promise<CreateWebhookKeyResponse> {
  return apiPost<CreateWebhookKeyResponse>('/messaging/webhook-keys', {
    label: label.trim(),
  });
}

export async function revokeWebhookKey(
  keyId: string
): Promise<{
  revoked?: boolean;
  deleted?: boolean;
  ok?: boolean;
  id?: string;
  sensors_connected?: boolean;
}> {
  return apiDelete(`/messaging/webhook-keys/${encodeURIComponent(keyId)}`);
}

export async function testInboundApiWebhook(
  payload: InboundApiWebhookPayload = {}
): Promise<ProactiveRunResult> {
  return apiPost<ProactiveRunResult>('/messaging/inbound/api-message', payload);
}
