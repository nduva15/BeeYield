import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/services/api';
import { beeyieldService } from '@/services/beeyieldService';
import { isApiarySyncedToLiveGps } from '@/services/gpsSyncService';
import { fetchLiveWeather } from '@/services/weatherService';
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

export interface DashboardWeatherSnapshot {
  apiaryId?: string;
  apiaryName?: string;
  outsideTemp?: number;
  feelsLikeC?: number;
  outsideHumidity?: number;
  outsideWind?: number;
  gustKph?: number;
  outsidePrecipMm?: number;
  pressureAtm?: number;
  pressureHpa?: number;
  surfacePressureHpa?: number;
  pressureDelta3hHpa?: number;
  pressureTrend?: 'rising' | 'steady' | 'falling' | 'rapid_drop';
  vpdKpa?: number;
  uvIndex?: number;
  cloudPct?: number;
  todayMin?: number;
  todayMax?: number;
  sunrise?: string;
  sunset?: string;
  conditionText?: string;
  aqiValue?: number;
  weatherSource?: string;
}

export async function getLiveDashboardWeatherSnapshot(): Promise<DashboardWeatherSnapshot | null> {
  try {
    const apiaries = await beeyieldService.getApiaries().catch(() => []);
    if (!Array.isArray(apiaries) || apiaries.length === 0) return null;
    const primary = apiaries[0] as any;
    const syncedGps = isApiarySyncedToLiveGps(primary?.id, primary?.latitude, primary?.longitude);
    const rawLat = syncedGps?.latitude ?? primary?.latitude ?? primary?.lat;
    const rawLon = syncedGps?.longitude ?? primary?.longitude ?? primary?.lng;
    const lat = typeof rawLat === 'number' ? rawLat : rawLat != null && String(rawLat).trim() !== '' ? Number(rawLat) : NaN;
    const lon = typeof rawLon === 'number' ? rawLon : rawLon != null && String(rawLon).trim() !== '' ? Number(rawLon) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return null;
    }
    const wx = await fetchLiveWeather(lat, lon);
    const pressureHpa = wx.currentPressureHpa;
    const pressureAtm =
      wx.pressureAtm ??
      (typeof pressureHpa === 'number' ? Number((pressureHpa / 1013.25).toFixed(2)) : undefined);
    return {
      apiaryId: primary?.id ? String(primary.id) : undefined,
      apiaryName: primary?.name ? String(primary.name) : wx.locationName || 'Primary Apiary',
      outsideTemp: wx.currentTemp,
      feelsLikeC: wx.feelsLikeC,
      outsideHumidity: wx.currentHumidity,
      outsideWind: wx.currentWind,
      gustKph: wx.gustKph,
      outsidePrecipMm: wx.currentPrecipMm,
      pressureAtm,
      pressureHpa,
      surfacePressureHpa: wx.surfacePressureHpa,
      pressureDelta3hHpa: wx.pressureDelta3hHpa,
      pressureTrend: wx.pressureTrend,
      vpdKpa: wx.vpdKpa,
      uvIndex: wx.uvIndex,
      cloudPct: wx.cloudPct,
      todayMin: wx.todayMin,
      todayMax: wx.todayMax,
      sunrise: wx.sunrise,
      sunset: wx.sunset,
      conditionText: wx.conditionText,
      aqiValue: wx.airQuality?.aqiValue,
      weatherSource: wx.source,
    };
  } catch {
    return null;
  }
}

export interface SendChannelMessagePayload {
  channel?: MessagingChannel;
  category?: MessageCategory;
  message?: string;
  language?: MessagingLanguage;
  dashboard_weather?: DashboardWeatherSnapshot | null;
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
  dashboard_weather?: DashboardWeatherSnapshot | null;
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
  conversation_id?: string | null;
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
  mediaType: 'image' | 'audio' | 'document';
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
  media_type: 'image' | 'audio' | 'document';
  analysis: Record<string, unknown>;
  fusion?: Record<string, unknown> | null;
  reply: string;
  transcript?: string | null;
  quick_reply_buttons?: Array<{ id: string; title: string }>;
  escalated?: boolean;
  escalation_id?: string | null;
  delivered?: boolean;
  delivery?: Record<string, unknown> | null;
  conversation_id?: string | null;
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
  const body: Record<string, unknown> = {
    channel: payload.channel,
    category: payload.category,
    message: payload.message,
    language: payload.language,
  };
  if (payload.dashboard_weather) {
    body.dashboard_weather = payload.dashboard_weather;
  }
  return apiPost<SendChannelMessageResponse>('/messaging/send', body);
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
  if (payload.dashboard_weather) {
    body.dashboard_weather = payload.dashboard_weather;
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

// ============================================================================
// 5-Pillar Extensions: JsonLogic Recipes, Co-op Sharing, Field Scheduler,
// Colony Watchdog & Episodic Memory, and CEBA Kitchen
// ============================================================================

export interface CompileJsonLogicResponse {
  ok?: boolean;
  compiled: {
    name: string;
    trigger_type: string;
    action_type: string;
    channel_preference: string;
    farm_block?: string | null;
    target_recipient?: string;
    jsonlogic: Record<string, unknown>;
    condition_json: Record<string, unknown>;
    human_summary: string;
    detected_signals: string[];
  };
  sample_matched?: boolean | null;
  sample_result?: unknown;
  sensors_connected?: boolean;
}

export interface SharedRecipePack {
  id?: string;
  share_code: string;
  title: string;
  description?: string | null;
  crop_type?: string | null;
  season_tag?: string | null;
  version?: string;
  clone_count?: number;
  is_public?: boolean;
  rules_json?: Array<Record<string, unknown>>;
  jsonlogic_json?: Record<string, unknown>;
  created_at?: string;
}

export interface ScheduledJob {
  id: string;
  title: string;
  job_type?: string;
  hive_name?: string | null;
  farm_block?: string | null;
  crop_type?: string | null;
  due_at: string;
  scheduled_for?: string;
  timezone?: string;
  channel?: string;
  status: string;
  notes?: string | null;
  instructions?: string | null;
  created_at?: string;
  dispatched_at?: string | null;
  completed_at?: string | null;
}

export interface VoiceToLogResult {
  ok?: boolean;
  utterance?: string;
  language?: string;
  feeding_logs: Array<{ hive_name?: string | null; feed_type?: string; amount?: string | null; notes?: string | null; summary?: string }>;
  observations: Array<{ hive_name?: string | null; observation?: string; severity?: string; queen_cells_count?: number | null; summary?: string }>;
  created_job?: ScheduledJob | null;
  created_jobs?: ScheduledJob[];
  reply?: string;
  reply_text?: string;
  sensors_connected?: boolean;
}

export interface MorningChecklistResponse {
  ok?: boolean;
  generated_at?: string;
  summary_text?: string;
  checklist_text?: string;
  groups: Array<{
    group_name: string;
    items: Array<{
      id?: string;
      title: string;
      hive_name?: string | null;
      farm_block?: string | null;
      priority?: string;
      due_time?: string | null;
      detail?: string | null;
      completed?: boolean;
    }>;
  }>;
  sensors_connected?: boolean;
}

export interface HiveEpisode {
  id: string;
  hive_name: string;
  episode_type?: string;
  severity: string;
  summary: string;
  followup_prompt?: string | null;
  followup_due_at?: string | null;
  followup_status: string;
  metrics_snapshot?: Record<string, unknown> | null;
  created_at: string;
  verified_at?: string | null;
}

export interface WatchdogEvaluationResult {
  hive_name?: string;
  severity: string;
  alert_title?: string;
  farmer_message: string;
  reasons?: string[];
  recommended_actions?: string[];
  actions?: Array<{ id: string; label: string }>;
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

export interface CropRecipePack {
  slug: string;
  crop_type: string;
  name: string;
  version: string;
  description: string;
  json_logic_rule: Record<string, unknown>;
  deployed_blocks?: string[];
  installed?: boolean;
}

export interface HardwareDevice {
  id: string;
  device_uid: string;
  name: string;
  protocol: string;
  device_type: string;
  hive_name?: string | null;
  farm_block?: string | null;
  mqtt_topic?: string | null;
  status?: string;
  last_seen_at?: string | null;
  created_at?: string;
}

export interface TelemetryIngestResult {
  ok?: boolean;
  device_uid?: string;
  sensors_connected: boolean;
  matched_recipes?: Array<{ slug?: string; name: string; matched?: boolean; message?: string }>;
  watchdog_alert?: { severity?: string; alert_title?: string; farmer_message?: string } | null;
  normalized_metrics?: Record<string, unknown>;
}

export interface TraceabilityHook {
  id: string;
  name: string;
  hook_type: string;
  target_url?: string | null;
  enabled: boolean;
  last_dispatched_at?: string | null;
  created_at?: string;
}

export interface TraceabilityDispatchResult {
  hook_type: string;
  status?: string;
  qr_batch_code?: string | null;
  sha256_digest?: string | null;
  signed_erp_payload?: Record<string, unknown> | null;
  payout_preview?: {
    amount_kes: number;
    weight_kg: number;
    rate_kes_per_kg: number;
    phone: string;
    reference?: string;
  } | null;
  message?: string;
}

function normalizeJob(raw: Record<string, unknown>): ScheduledJob {
  return {
    id: String(raw.id || ''),
    title: String(raw.title || 'Scheduled Task'),
    job_type: raw.job_type ? String(raw.job_type) : undefined,
    hive_name: raw.hive_name ? String(raw.hive_name) : null,
    farm_block: raw.farm_block ? String(raw.farm_block) : null,
    crop_type: raw.crop_type ? String(raw.crop_type) : null,
    due_at: String(raw.due_at || raw.scheduled_for || new Date().toISOString()),
    scheduled_for: raw.scheduled_for ? String(raw.scheduled_for) : undefined,
    timezone: raw.timezone ? String(raw.timezone) : undefined,
    channel: raw.channel ? String(raw.channel) : 'whatsapp',
    status: String(raw.status || 'pending'),
    notes: raw.notes ? String(raw.notes) : raw.instructions ? String(raw.instructions) : raw.description ? String(raw.description) : null,
    created_at: raw.created_at ? String(raw.created_at) : undefined,
    dispatched_at: raw.dispatched_at ? String(raw.dispatched_at) : null,
    completed_at: raw.completed_at ? String(raw.completed_at) : null,
  };
}

function normalizeEpisode(raw: Record<string, unknown>): HiveEpisode {
  return {
    id: String(raw.id || ''),
    hive_name: String(raw.hive_name || 'Primary Hive'),
    episode_type: raw.episode_type ? String(raw.episode_type) : undefined,
    severity: String(raw.severity || 'medium'),
    summary: String(raw.summary || ''),
    followup_prompt: raw.followup_prompt ? String(raw.followup_prompt) : null,
    followup_due_at: raw.followup_due_at ? String(raw.followup_due_at) : null,
    followup_status: String(raw.followup_status || 'none'),
    metrics_snapshot: (raw.metrics_json as Record<string, unknown>) || (raw.metrics_snapshot as Record<string, unknown>) || null,
    created_at: String(raw.created_at || raw.observed_at || new Date().toISOString()),
    verified_at: raw.resolved_at ? String(raw.resolved_at) : raw.verified_at ? String(raw.verified_at) : null,
  };
}

export async function compileNaturalLanguageJsonLogic(
  rule: string,
  sampleData?: Record<string, unknown>
): Promise<CompileJsonLogicResponse> {
  const raw = await apiPost<Record<string, unknown>>('/messaging/recipes/compile', {
    rule,
    natural_language_rule: rule,
    ...(sampleData ? { sample_data: sampleData } : {}),
  });
  const evaluation = raw.evaluation as Record<string, unknown> | undefined;
  return {
    ok: Boolean(raw.valid ?? true),
    compiled: {
      name: String(raw.name || rule.slice(0, 80)),
      trigger_type: String(raw.trigger_type || 'webhook_event'),
      action_type: String(raw.action_type || 'send_alert'),
      channel_preference: String(raw.channel_preference || 'auto'),
      farm_block: raw.farm_block ? String(raw.farm_block) : null,
      target_recipient: raw.target_recipient ? String(raw.target_recipient) : undefined,
      jsonlogic: ((raw.jsonlogic_json || raw.jsonlogic) as Record<string, unknown>) || {},
      condition_json: (raw.condition_json as Record<string, unknown>) || {},
      human_summary: String(raw.human_summary || ''),
      detected_signals: Array.isArray(raw.detected_signals) ? (raw.detected_signals as string[]) : [],
    },
    sample_matched: evaluation ? Boolean(evaluation.matched) : null,
    sample_result: evaluation?.result,
    sensors_connected: Boolean(raw.sensors_connected),
  };
}

export async function listSharedRecipePacks(): Promise<{ packs: SharedRecipePack[]; count?: number }> {
  return apiGet<{ packs: SharedRecipePack[]; count?: number }>('/messaging/recipes/shared');
}

export async function shareRecipeToCoop(
  recipeId: string,
  payload: { title?: string; crop_type?: string; season_tag?: string; is_public?: boolean } = {}
): Promise<{ pack: SharedRecipePack; share_code: string }> {
  return apiPost<{ pack: SharedRecipePack; share_code: string }>(
    `/messaging/recipes/${encodeURIComponent(recipeId)}/share`,
    payload
  );
}

export async function cloneSharedRecipePack(
  shareCode: string,
  farmBlocks: string[] = ['Default'],
  channelPreference: MessagingChannel | 'auto' = 'auto'
): Promise<{ cloned_count?: number; recipes?: CebaAutomation[] }> {
  return apiPost<{ cloned_count?: number; recipes?: CebaAutomation[] }>(
    `/messaging/recipes/shared/${encodeURIComponent(shareCode)}/clone`,
    { farm_blocks: farmBlocks, channel_preference: channelPreference }
  );
}

export async function listScheduledJobs(): Promise<ScheduledJob[]> {
  const res = await apiGet<{ jobs?: Array<Record<string, unknown>> }>('/scheduler/jobs');
  return Array.isArray(res?.jobs) ? res.jobs.map(normalizeJob) : [];
}

export async function submitVoiceToLog(
  utterance: string,
  channel: MessagingChannel = 'whatsapp'
): Promise<VoiceToLogResult> {
  const raw = await apiPost<Record<string, unknown>>('/scheduler/voice-to-log', {
    utterance,
    channel,
  });
  const createdJobs = Array.isArray(raw.created_jobs)
    ? (raw.created_jobs as Array<Record<string, unknown>>).map(normalizeJob)
    : [];
  const feedingLogs = Array.isArray(raw.feeding_logs)
    ? (raw.feeding_logs as Array<Record<string, unknown>>).map((f) => ({
        hive_name: f.hive_name ? String(f.hive_name) : null,
        feed_type: f.feed_type ? String(f.feed_type) : undefined,
        amount: f.amount ? String(f.amount) : null,
        notes: f.summary ? String(f.summary) : f.notes ? String(f.notes) : null,
        summary: f.summary ? String(f.summary) : undefined,
      }))
    : [];
  const observations = Array.isArray(raw.observations)
    ? (raw.observations as Array<Record<string, unknown>>).map((o) => ({
        hive_name: o.hive_name ? String(o.hive_name) : null,
        observation: o.summary ? String(o.summary) : o.observation_type ? String(o.observation_type) : undefined,
        severity: o.severity ? String(o.severity) : undefined,
        queen_cells_count: typeof o.queen_cell_count === 'number' ? o.queen_cell_count : null,
        summary: o.summary ? String(o.summary) : undefined,
      }))
    : [];
  return {
    ok: Boolean(raw.ok ?? true),
    utterance,
    language: raw.language ? String(raw.language) : undefined,
    feeding_logs: feedingLogs,
    observations,
    created_jobs: createdJobs,
    created_job: createdJobs[0] ?? null,
    reply: raw.reply_text ? String(raw.reply_text) : raw.reply ? String(raw.reply) : undefined,
    sensors_connected: Boolean(raw.sensors_connected),
  };
}

export async function createPollinationPlan(payload: {
  farm_block: string;
  crop_type: string;
  bloom_start_date: string;
  bloom_end_date: string;
  hive_count: number;
  spray_scheduled_at?: string;
  spray_chemical?: string;
}): Promise<{ farm_block: string; crop_type: string; scheduled_jobs: ScheduledJob[]; summary?: string }> {
  const raw = await apiPost<Record<string, unknown>>('/scheduler/pollination-plan', payload);
  const jobs = Array.isArray(raw.jobs)
    ? (raw.jobs as Array<Record<string, unknown>>).map(normalizeJob)
    : [];
  return {
    farm_block: payload.farm_block,
    crop_type: payload.crop_type,
    scheduled_jobs: jobs,
    summary: `Scheduled ${jobs.length} pollination & spray safety tasks for ${payload.farm_block}.`,
  };
}

export async function getMorningChecklist(): Promise<MorningChecklistResponse> {
  const raw = await apiGet<Record<string, unknown>>('/scheduler/morning-checklist');
  const mapItems = (arr: unknown) =>
    Array.isArray(arr)
      ? (arr as Array<Record<string, unknown>>).map((it) => ({
          id: it.id ? String(it.id) : undefined,
          title: String(it.title || ''),
          hive_name: it.hive_name ? String(it.hive_name) : null,
          farm_block: it.farm_block ? String(it.farm_block) : null,
          priority: it.severity ? String(it.severity) : it.priority ? String(it.priority) : undefined,
          due_time: it.when_local ? String(it.when_local) : it.due_date ? String(it.due_date) : null,
        }))
      : [];
  return {
    ok: Boolean(raw.ok ?? true),
    summary_text: raw.checklist_text ? String(raw.checklist_text) : undefined,
    checklist_text: raw.checklist_text ? String(raw.checklist_text) : undefined,
    groups: [
      { group_name: 'Frames to Check', items: mapItems(raw.frames_to_check) },
      { group_name: 'Feeding & Water', items: mapItems(raw.feeding_and_water) },
      { group_name: 'Pollination & Spray Safety', items: mapItems(raw.pollination_and_spray) },
      { group_name: 'Supers & Follow-Ups', items: mapItems(raw.supers_and_followups) },
    ],
    sensors_connected: Boolean(raw.sensors_connected),
  };
}

export async function dispatchDueScheduledJobs(): Promise<{ evaluated?: number; dispatched?: number; jobs?: ScheduledJob[]; sensors_connected?: boolean }> {
  return apiPost('/scheduler/dispatch-due', { force: true });
}

export async function completeScheduledJob(jobId: string): Promise<ScheduledJob> {
  const res = await apiPatch<{ job?: Record<string, unknown> }>(
    `/scheduler/jobs/${encodeURIComponent(jobId)}`,
    { status: 'completed' }
  );
  return normalizeJob(res?.job || { id: jobId, status: 'completed' });
}

export async function deleteScheduledJob(jobId: string): Promise<{ deleted?: boolean }> {
  return apiDelete(`/scheduler/jobs/${encodeURIComponent(jobId)}`);
}

export async function listHiveEpisodes(): Promise<HiveEpisode[]> {
  const res = await apiGet<{ episodes?: Array<Record<string, unknown>> }>('/watchdog/episodes');
  return Array.isArray(res?.episodes) ? res.episodes.map(normalizeEpisode) : [];
}

export async function evaluateColonyWatchdog(
  input: Record<string, unknown>
): Promise<WatchdogEvaluationResult> {
  const raw = await apiPost<Record<string, unknown>>('/watchdog/evaluate', {
    ...input,
    force: true,
  });
  const alerts = Array.isArray(raw.alerts) ? (raw.alerts as Array<Record<string, unknown>>) : [];
  const firstAlert = alerts[0] || {};
  const rawButtons = Array.isArray(raw.buttons) ? (raw.buttons as Array<Record<string, unknown>>) : [];
  const recordedEps = Array.isArray(raw.recorded_episodes)
    ? (raw.recorded_episodes as Array<Record<string, unknown>>)
    : [];

  return {
    hive_name: raw.hive_name ? String(raw.hive_name) : String(input.hive_name || ''),
    severity: String(firstAlert.severity || (alerts.length > 0 ? 'urgent' : 'info')),
    alert_title: firstAlert.alert_type
      ? String(firstAlert.alert_type).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : alerts.length > 0
        ? 'Colony Watchdog Alert'
        : 'Colony Status Healthy',
    farmer_message: String(
      raw.message || firstAlert.message || 'No immediate anomalies detected for this colony.'
    ),
    reasons: alerts.map((a) => String(a.alert_type || a.message || '')).filter(Boolean),
    actions: rawButtons.map((b) => ({
      id: String(b.id || ''),
      label: String(b.title || b.label || ''),
    })),
    episode_created: recordedEps[0] ? normalizeEpisode(recordedEps[0]) : null,
    sensors_connected: Boolean(raw.sensors_connected),
  };
}

export async function runWatchdogAction(
  actionId: string,
  hiveName?: string
): Promise<WatchdogActionResult> {
  let mapped = actionId;
  const hive = hiveName || 'Hive 12';
  if (actionId === 'full_metrics') mapped = `wd_full_metrics:${hive}`;
  else if (actionId === 'log_inspection') mapped = `wd_log_inspection:${hive}`;
  else if (actionId === 'call_field_officer') mapped = `wd_call_officer:${hive}`;

  const raw = await apiPost<Record<string, unknown>>('/watchdog/action', {
    action_id: mapped,
    channel: 'whatsapp',
  });
  return {
    action_id: String(raw.action || mapped),
    status: raw.ok ? 'executed' : 'failed',
    title: raw.action ? String(raw.action).replace(/^wd_/, '').replace(/_/g, ' ') : undefined,
    message: String(raw.reply || raw.error || 'Action completed'),
    escalated_to: raw.escalation_id ? `Field Officer (#${String(raw.escalation_id).slice(0, 8)})` : null,
    sensors_connected: Boolean(raw.sensors_connected),
  };
}

export async function checkDueWatchdogFollowups(): Promise<{ checked?: number; nudged?: number }> {
  return apiPost('/watchdog/check-followups', {});
}

export async function verifyHiveEpisode(episodeId: string): Promise<HiveEpisode> {
  const res = await apiPatch<{ episode?: Record<string, unknown> }>(
    `/watchdog/episodes/${encodeURIComponent(episodeId)}`,
    { followup_status: 'verified' }
  );
  return normalizeEpisode(res?.episode || { id: episodeId, followup_status: 'verified' });
}

export async function listKitchenCropPacks(): Promise<CropRecipePack[]> {
  const res = await apiGet<{ crop_packs?: Array<Record<string, unknown>> }>('/kitchen/crop-packs');
  const packs = Array.isArray(res?.crop_packs) ? res.crop_packs : [];
  return packs.map((p) => ({
    slug: String(p.slug || ''),
    crop_type: String(p.crop || p.crop_type || ''),
    name: String(p.name || ''),
    version: `v${String(p.version || '1.0.0').replace(/^v/, '')}`,
    description: String(p.description || ''),
    json_logic_rule:
      (Array.isArray(p.rules) && p.rules[0] && (p.rules[0] as Record<string, unknown>).jsonlogic_json
        ? ((p.rules[0] as Record<string, unknown>).jsonlogic_json as Record<string, unknown>)
        : {}) || {},
  }));
}

export async function deployKitchenCropPack(
  slug: string,
  farmBlocks: string[]
): Promise<{ deployed_count?: number; installed_count?: number }> {
  const raw = await apiPost<Record<string, unknown>>(
    `/kitchen/crop-packs/${encodeURIComponent(slug)}/deploy`,
    {
      farm_blocks: farmBlocks,
      channel_preference: 'whatsapp',
    }
  );
  const count = Number(raw.installed_count ?? raw.deployed_count ?? farmBlocks.length);
  return {
    deployed_count: count,
    installed_count: count,
  };
}

export async function listKitchenDevices(): Promise<HardwareDevice[]> {
  const res = await apiGet<{ devices?: HardwareDevice[] }>('/kitchen/devices');
  return Array.isArray(res?.devices) ? res.devices : [];
}

export async function registerKitchenDevice(payload: {
  device_uid: string;
  name: string;
  protocol: string;
  device_type: string;
  hive_name?: string;
  farm_block?: string;
  mqtt_topic?: string;
}): Promise<HardwareDevice> {
  const res = await apiPost<{ device?: HardwareDevice }>('/kitchen/devices', payload);
  return (res?.device || res) as HardwareDevice;
}

export async function ingestKitchenTelemetry(payload: {
  device_uid: string;
  protocol?: string;
  payload: Record<string, unknown>;
}): Promise<TelemetryIngestResult> {
  const raw = await apiPost<Record<string, unknown>>('/kitchen/ingest/telemetry', {
    device_uid: payload.device_uid,
    protocol: payload.protocol,
    ...payload.payload,
  });
  const wd = (raw.watchdog as Record<string, unknown>) || null;
  const wdAlerts = wd && Array.isArray(wd.alerts) ? (wd.alerts as Array<Record<string, unknown>>) : [];
  return {
    ok: true,
    device_uid: payload.device_uid,
    sensors_connected: Boolean(raw.sensors_connected ?? true),
    matched_recipes: Array.isArray(raw.matched_recipes)
      ? (raw.matched_recipes as TelemetryIngestResult['matched_recipes'])
      : [],
    watchdog_alert:
      wd && wdAlerts.length > 0
        ? {
            severity: String(wdAlerts[0].severity || 'high'),
            alert_title: String(wdAlerts[0].alert_type || 'Watchdog Alert'),
            farmer_message: String(wd.message || wdAlerts[0].message || ''),
          }
        : null,
    normalized_metrics: ((raw.normalized as Record<string, unknown>)?.metrics as Record<string, unknown>) || (raw.normalized as Record<string, unknown>),
  };
}

export async function listKitchenHooks(): Promise<TraceabilityHook[]> {
  const res = await apiGet<{ hooks?: TraceabilityHook[] }>('/kitchen/hooks');
  return Array.isArray(res?.hooks) ? res.hooks : [];
}

export async function createKitchenHook(payload: {
  name: string;
  hook_type: string;
  target_url?: string;
}): Promise<TraceabilityHook> {
  return apiPost<TraceabilityHook>('/kitchen/hooks', payload);
}

export async function dispatchKitchenHook(payload: {
  hook_type: string;
  hook_id?: string;
  batch_weight_kg?: number;
  moisture_pct?: number;
  floral_source?: string;
  target_url?: string;
  kes_per_kg?: number;
  farmer_phone?: string;
}): Promise<TraceabilityDispatchResult> {
  const raw = await apiPost<Record<string, unknown>>('/kitchen/hooks/dispatch', {
    hook_type: payload.hook_type,
    hook_id: payload.hook_id,
    weight_kg: payload.batch_weight_kg,
    moisture_pct: payload.moisture_pct,
    floral_source: payload.floral_source,
    target_url: payload.target_url,
    rate_kes_per_kg: payload.kes_per_kg,
    phone_e164: payload.farmer_phone,
    live_dispatch: false,
  });
  const daraja = raw.daraja_b2c_request as Record<string, unknown> | undefined;
  return {
    hook_type: String(raw.hook_type || payload.hook_type),
    status: raw.status ? String(raw.status) : undefined,
    qr_batch_code: raw.batch_code ? String(raw.batch_code) : null,
    sha256_digest: raw.integrity_digest ? String(raw.integrity_digest) : null,
    signed_erp_payload: (raw.payload_preview as Record<string, unknown>) || null,
    payout_preview:
      raw.payout_kes !== undefined
        ? {
            amount_kes: Number(raw.payout_kes),
            weight_kg: Number(raw.weight_kg ?? payload.batch_weight_kg ?? 0),
            rate_kes_per_kg: Number(raw.rate_kes_per_kg ?? payload.kes_per_kg ?? 0),
            phone: String(raw.phone_e164 || payload.farmer_phone || ''),
            reference: daraja?.OriginatorConversationID ? String(daraja.OriginatorConversationID) : undefined,
          }
        : null,
    message: raw.qr_url ? `QR Traceability URL: ${String(raw.qr_url)}` : undefined,
  };
}
