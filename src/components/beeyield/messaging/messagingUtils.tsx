import React from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { MessageCircle, MessageSquare, Send as TelegramIcon, Smartphone } from 'lucide-react';
import type {
  ChannelBinding,
  ChannelProviderStatus,
  MessagingChannel,
  UnifiedMessage,
} from '@/services/cebaMessagingService';

// CEBA messaging is strictly WhatsApp-only across BeeYield.
export const MESSAGING_CHANNELS: MessagingChannel[] = ['whatsapp'];

export interface ChannelMeta {
  id: MessagingChannel;
  label: string;
  shortLabel: string;
  addressLabel: string;
  placeholder: string;
  helperText: string;
  badgeClass: string;
  accentText: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CHANNEL_META: Record<MessagingChannel, ChannelMeta> = {
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp',
    shortLabel: 'WhatsApp',
    addressLabel: 'WhatsApp Phone Number',
    placeholder: '+254 7XX XXX XXX or 07XX XXX XXX',
    helperText: 'Link your Kenyan or international WhatsApp number in E.164 format.',
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    icon: MessageCircle,
  },
  sms: {
    id: 'sms',
    label: 'SMS',
    shortLabel: 'SMS',
    addressLabel: 'SMS Mobile Number',
    placeholder: '+254 7XX XXX XXX or 07XX XXX XXX',
    helperText: 'Works offline in low-connectivity yards via Twilio SMS or Africa’s Talking.',
    badgeClass:
      'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60',
    accentText: 'text-sky-600 dark:text-sky-400',
    icon: MessageSquare,
  },
  telegram: {
    id: 'telegram',
    label: 'Telegram',
    shortLabel: 'Telegram',
    addressLabel: 'Telegram Chat ID or @username',
    placeholder: '@beekeeper_handle or 123456789',
    helperText: 'Enter your numeric Telegram chat_id (including negative group IDs) or @username.',
    badgeClass:
      'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    icon: TelegramIcon,
  },
  imessage: {
    id: 'imessage',
    label: 'iMessage',
    shortLabel: 'iMessage',
    addressLabel: 'iMessage Phone or Apple ID Email',
    placeholder: '+14155550123 or keeper@icloud.com',
    helperText: 'Link your E.164 phone number or Apple ID email for iMessage relay alerts.',
    badgeClass:
      'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60',
    accentText: 'text-blue-600 dark:text-blue-400',
    icon: Smartphone,
  },
};

export function createDefaultBinding(channel: MessagingChannel): ChannelBinding {
  return {
    channel,
    address: null,
    display_label: null,
    verified: false,
    enabled: false,
    daily_briefing_enabled: true,
    daily_briefing_hour: 7,
    weather_alerts_enabled: true,
    hive_alerts_enabled: true,
    hourly_report_enabled: false,
    ceba_chat_enabled: true,
    proactive_enabled: true,
    preferred_language: 'auto',
    timezone: 'Africa/Nairobi',
    quiet_hours_start: null,
    quiet_hours_end: null,
  };
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const withBody = err as {
      responseBody?: { error?: string; detail?: string; message?: string };
      message?: string;
    };
    const apiErr =
      withBody.responseBody?.error ||
      withBody.responseBody?.detail ||
      withBody.responseBody?.message;
    if (apiErr) return apiErr;
    if (withBody.message) return withBody.message;
  }
  return fallback;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function renderMessagingFormattedText(text: string): React.ReactNode {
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

export function getProviderBadgeMeta(
  channel: MessagingChannel,
  provider: ChannelProviderStatus | null | undefined
): { label: string; isLive: boolean } {
  if (!provider || !provider.configured || provider.provider === 'dry_run') {
    switch (channel) {
      case 'sms':
        return {
          label: 'Dry-Run Preview — Add Twilio SMS / Africa’s Talking keys to send live',
          isLive: false,
        };
      case 'telegram':
        return {
          label: 'Dry-Run Preview — Add TELEGRAM_BOT_TOKEN to send live',
          isLive: false,
        };
      case 'imessage':
        return {
          label: 'Dry-Run Preview — Add IMESSAGE_RELAY_URL / Apple MFB token to send live',
          isLive: false,
        };
      default:
        return {
          label: 'Dry-Run Preview — Add Meta/Twilio env vars to send live',
          isLive: false,
        };
    }
  }
  const name = (provider.provider || '').toLowerCase();
  if (name === 'meta_cloud' || name === 'meta') return { label: 'Meta Cloud API Live', isLive: true };
  if (name === 'twilio') return { label: 'Twilio WhatsApp Live', isLive: true };
  if (name === 'twilio_sms') return { label: 'Twilio SMS Live', isLive: true };
  if (name === 'africastalking') return { label: 'Africa’s Talking SMS Live', isLive: true };
  if (name === 'telegram_bot') return { label: 'Telegram Bot API Live', isLive: true };
  if (name === 'imessage_relay') return { label: 'iMessage Relay Live', isLive: true };
  return { label: `${provider.provider} Live`, isLive: true };
}

export function formatMessageTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return format(d, 'HH:mm');
  } catch {
    return '';
  }
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return '';
  }
}

export function getCategoryLabel(msg: Pick<UnifiedMessage, 'category' | 'direction'>): string {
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
    case 'proactive_recipe':
      return 'Proactive Recipe';
    case 'agent_action':
      return 'Agentic Action';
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

export function isCebaCategory(msg: UnifiedMessage): boolean {
  const cat = (msg.category || '').toLowerCase();
  return msg.direction === 'inbound' || cat === 'ceba_chat';
}

export function isProactiveCategory(msg: UnifiedMessage): boolean {
  const cat = (msg.category || '').toLowerCase();
  return (
    cat === 'daily_briefing' ||
    cat === 'weather_alert' ||
    cat === 'hive_alert' ||
    cat === 'hourly_report' ||
    cat === 'proactive_recipe'
  );
}

export function isActionCategory(msg: UnifiedMessage): boolean {
  const cat = (msg.category || '').toLowerCase();
  return cat === 'agent_action';
}
