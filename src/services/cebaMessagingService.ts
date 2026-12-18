import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/services/api';

export type MessagingChannel = 'whatsapp' | 'sms' | 'telegram' | 'imessage';

export type MessagingLanguage = 'auto' | 'en' | 'sw';

export type MessageDirection = 'inbound' | 'outbound';

export type MessageCategory =
  | 'ceba_chat'
  | 'daily_briefing'
  | 'weather_alert'
  | 'hive_alert'
  | 'hourly_report'
  | 'proactive_recipe'
  | 'agent_action'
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
  preferred_language: MessagingLanguage | string;
  timezone?: string;
  quiet_hours_start?: number | null;
  quiet_hours_end?: number | null;
  metadata?: Record<string, unknown>;
  last_inbound_at?: string | null;
  last_outbound_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ChannelEntry {
  channel: MessagingChannel;
  binding: ChannelBinding;
  provider_status: ChannelProviderStatus;
}

export interface MessagingChannelsResponse {
  channels?:
    | (ChannelBinding | ChannelEntry)[]
    | Record<MessagingChannel, { binding?: ChannelBinding; provider_status?: ChannelProviderStatus }>;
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
  metadata?: Record<string, unknown>;
  created_at: string;
}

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
  patch: Partial<ChannelBinding> & { phone?: string | null; handle?: string | null }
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
