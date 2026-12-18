import { API_V1_URL, apiGet, apiPost, apiPut } from '@/services/api';

export type WhatsAppLanguage = 'auto' | 'en' | 'sw' | 'sheng';

export type PreferredLanguage = WhatsAppLanguage;

export type WhatsAppMessageDirection = 'inbound' | 'outbound';

export type WhatsAppMessageCategory =
  | 'ceba_chat'
  | 'daily_briefing'
  | 'weather_alert'
  | 'hive_alert'
  | 'hourly_report'
  | 'utility_template'
  | 'media_diagnosis'
  | 'escalation'
  | 'verification'
  | 'system'
  | string;

export interface WhatsAppProviderStatus {
  provider: 'meta_cloud' | 'twilio' | 'dry_run' | string;
  configured: boolean;
  api_version?: string;
  phone_number_id?: string;
  from?: string;
  display_phone?: string | null;
  required_env_vars?: string[];
}

export interface WhatsAppSettings {
  id?: string;
  user_id?: string;
  phone_e164: string | null;
  phone_verified: boolean;
  enabled: boolean;
  daily_briefing_enabled: boolean;
  daily_briefing_hour: number;
  weather_alerts_enabled: boolean;
  hive_alerts_enabled: boolean;
  hourly_report_enabled: boolean;
  ceba_chat_enabled: boolean;
  preferred_language: WhatsAppLanguage | string;
  voice_reply_enabled?: boolean;
  timezone?: string;
  quiet_hours_start?: number | null;
  quiet_hours_end?: number | null;
  last_inbound_at?: string | null;
  last_outbound_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type WhatsAppSettingsUpdate = Partial<WhatsAppSettings> & {
  phone?: string | null;
  voice_reply_enabled?: boolean;
  timezone?: string;
};

export interface WhatsApp24hWindowStatus {
  open: boolean;
  hoursRemaining: number;
  label: string;
  requiresTemplate: boolean;
}

export interface WhatsAppSettingsResponse {
  settings: WhatsAppSettings;
  provider_status: WhatsAppProviderStatus;
  sensors_connected?: boolean;
}

export interface WhatsAppMessage {
  id: string;
  user_id?: string;
  phone_e164?: string | null;
  direction: WhatsAppMessageDirection;
  category: WhatsAppMessageCategory;
  body: string;
  provider?: string | null;
  status?: 'queued' | 'sent' | 'delivered' | 'read' | 'dry_run' | 'failed' | string;
  provider_message_id?: string | null;
  ceba_provider?: string | null;
  media_type?: string;
  media_url?: string | null;
  media_mime_type?: string | null;
  reply_audio_url?: string | null;
  template_name?: string | null;
  media_analysis_json?: Record<string, unknown> | null;
  created_at: string;
}

export interface WhatsAppSendPayload {
  category?: WhatsAppMessageCategory;
  message?: string;
  language?: WhatsAppLanguage;
}

export interface WhatsAppDeliveryResult {
  ok?: boolean;
  sent?: boolean;
  provider?: string;
  status?: string;
  provider_message_id?: string | null;
  chunks?: number;
  error?: string;
}

export interface WhatsAppSendResponse {
  status?: string;
  delivery?: WhatsAppDeliveryResult;
  message?: WhatsAppMessage;
  sensors_connected?: boolean;
}

export interface WhatsAppVerifyRequestResponse {
  status: string;
  phone_e164: string;
  expires_at: string;
  provider?: string;
  delivery_status?: string;
  dry_run_code?: string | null;
}

export interface WhatsAppVerifyConfirmResponse {
  verified: boolean;
  settings: WhatsAppSettings;
  sensors_connected?: boolean;
}

export interface WhatsAppCebaTestResponse {
  reply: string;
  whatsapp_chunks?: string[];
  ceba_provider?: string;
  sensors_connected?: boolean;
  sent?: boolean;
  delivery?: WhatsAppDeliveryResult | null;
  conversation_id?: string | null;
}

export interface WhatsAppMessagesResponse {
  messages: WhatsAppMessage[];
  count?: number;
  sensors_connected?: boolean;
}

const WHATSAPP_24H_WINDOW_MS = 24 * 60 * 60 * 1000;

export function computeWhatsApp24hWindow(
  lastInboundAt?: string | null
): WhatsApp24hWindowStatus {
  if (!lastInboundAt) {
    return {
      open: false,
      hoursRemaining: 0,
      label: 'Window closed — Utility Template required',
      requiresTemplate: true,
    };
  }

  const parsedMs = Date.parse(lastInboundAt);
  if (Number.isNaN(parsedMs)) {
    return {
      open: false,
      hoursRemaining: 0,
      label: 'Window closed — Utility Template required',
      requiresTemplate: true,
    };
  }

  const elapsedMs = Math.max(0, Date.now() - parsedMs);
  const remainingMs = Math.max(0, WHATSAPP_24H_WINDOW_MS - elapsedMs);

  if (remainingMs <= 0) {
    return {
      open: false,
      hoursRemaining: 0,
      label: '24h window expired — Utility Template required',
      requiresTemplate: true,
    };
  }

  const rawHours = remainingMs / (60 * 60 * 1000);
  const hoursRemaining = Math.max(0.1, Math.round(rawHours * 10) / 10);
  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60000));
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const label =
    hrs > 0
      ? `Open · ${hrs}h ${mins}m remaining`
      : `Open · ${mins}m remaining`;

  return {
    open: true,
    hoursRemaining,
    label,
    requiresTemplate: false,
  };
}

export async function getWhatsAppSettings(): Promise<WhatsAppSettingsResponse> {
  return apiGet<WhatsAppSettingsResponse>('/whatsapp/settings');
}

export async function updateWhatsAppSettings(
  patch: WhatsAppSettingsUpdate
): Promise<WhatsAppSettingsResponse> {
  return apiPut<WhatsAppSettingsResponse>('/whatsapp/settings', patch);
}

export async function requestWhatsAppVerification(
  phone?: string
): Promise<WhatsAppVerifyRequestResponse> {
  const payload = phone && phone.trim() ? { phone_e164: phone.trim() } : {};
  return apiPost<WhatsAppVerifyRequestResponse>('/whatsapp/verify/request', payload);
}

export async function confirmWhatsAppVerification(
  code: string
): Promise<WhatsAppVerifyConfirmResponse> {
  return apiPost<WhatsAppVerifyConfirmResponse>('/whatsapp/verify/confirm', {
    code: code.trim(),
  });
}

export async function sendWhatsAppUpdate(
  payload: WhatsAppSendPayload
): Promise<WhatsAppSendResponse> {
  return apiPost<WhatsAppSendResponse>('/whatsapp/send', payload);
}

export async function askCebaOnWhatsApp(
  message: string,
  deliverToWhatsapp = false,
  language: WhatsAppLanguage = 'auto'
): Promise<WhatsAppCebaTestResponse> {
  return apiPost<WhatsAppCebaTestResponse>('/whatsapp/ceba-test', {
    prompt: message.trim(),
    message: message.trim(),
    send_to_whatsapp: deliverToWhatsapp,
    language,
  });
}

export interface WhatsAppPublicInfo {
  bot_phone_e164: string | null;
  bot_wa_digits: string | null;
  bot_configured: boolean;
  display_name: string;
  wa_me_url: string;
  vcard_url: string;
  prefilled_text?: string;
  provider_status: WhatsAppProviderStatus;
}

export interface WhatsAppConnectLinkResponse {
  token: string;
  expires_at: string;
  prefilled_text: string;
  wa_me_url: string;
  bot_phone_e164: string | null;
  bot_configured: boolean;
  vcard_url: string;
  provider_status: WhatsAppProviderStatus;
}

export interface WhatsAppPublicStartPayload {
  phone: string;
  name?: string;
  county?: string;
  language?: WhatsAppLanguage;
}

export interface WhatsAppPublicStartResponse {
  ok: boolean;
  phone_e164: string;
  delivery: WhatsAppDeliveryResult & { formatted_body?: string; dry_run?: boolean };
  preview_message: string;
  wa_me_url: string;
  vcard_url: string;
  bot_configured: boolean;
  provider_status: WhatsAppProviderStatus;
}

export function getWhatsAppVCardUrl(): string {
  return `${API_V1_URL}/whatsapp/contact.vcf`;
}

export async function getWhatsAppPublicInfo(): Promise<WhatsAppPublicInfo> {
  return apiGet<WhatsAppPublicInfo>('/whatsapp/public-info');
}

export async function createWhatsAppConnectLink(): Promise<WhatsAppConnectLinkResponse> {
  return apiPost<WhatsAppConnectLinkResponse>('/whatsapp/connect-link', {});
}

export async function startWhatsAppOnPhone(
  payload: WhatsAppPublicStartPayload
): Promise<WhatsAppPublicStartResponse> {
  return apiPost<WhatsAppPublicStartResponse>('/whatsapp/public-start', payload);
}

export async function getWhatsAppMessages(
  limit = 50
): Promise<WhatsAppMessagesResponse> {
  return apiGet<WhatsAppMessagesResponse>(
    `/whatsapp/messages?limit=${encodeURIComponent(String(limit))}`
  );
}

export interface WhatsAppAccountSyncPayload {
  phone?: string;
  source?: string;
}

export interface WhatsAppAccountSyncResponse {
  ok: boolean;
  matched: boolean;
  synced: boolean;
  user_id: string;
  email: string | null;
  account_name: string;
  phone_e164: string | null;
  phone_verified: boolean;
  matched_source: string | null;
  total_apiaries: number;
  total_hives: number;
  dashboard_url: string;
  settings: WhatsAppSettings;
  provider_status: WhatsAppProviderStatus;
  sensors_connected: boolean;
}

export async function syncWhatsAppAccountPhone(
  payload: WhatsAppAccountSyncPayload = {}
): Promise<WhatsAppAccountSyncResponse> {
  return apiPost<WhatsAppAccountSyncResponse>('/whatsapp/sync-account-phone', payload);
}
