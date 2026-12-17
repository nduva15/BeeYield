import { apiGet, apiPost, apiPut } from '@/services/api';

export type WhatsAppLanguage = 'auto' | 'en' | 'sw';

export type WhatsAppMessageDirection = 'inbound' | 'outbound';

export type WhatsAppMessageCategory =
  | 'ceba_chat'
  | 'daily_briefing'
  | 'weather_alert'
  | 'hive_alert'
  | 'hourly_report'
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
  quiet_hours_start?: number | null;
  quiet_hours_end?: number | null;
  last_inbound_at?: string | null;
  last_outbound_at?: string | null;
  created_at?: string;
  updated_at?: string;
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
}

export interface WhatsAppMessagesResponse {
  messages: WhatsAppMessage[];
  count?: number;
  sensors_connected?: boolean;
}

export async function getWhatsAppSettings(): Promise<WhatsAppSettingsResponse> {
  return apiGet<WhatsAppSettingsResponse>('/whatsapp/settings');
}

export async function updateWhatsAppSettings(
  patch: Partial<WhatsAppSettings> & { phone?: string | null }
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

export async function getWhatsAppMessages(
  limit = 50
): Promise<WhatsAppMessagesResponse> {
  return apiGet<WhatsAppMessagesResponse>(
    `/whatsapp/messages?limit=${encodeURIComponent(String(limit))}`
  );
}
