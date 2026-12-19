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

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^\s*\n](?:[^*\n]*[^\s*\n])?\*|_[^\s_\n](?:[^_\n]*[^\s_\n])?_|~[^\s~\n](?:[^~\n]*[^\s~\n])?~|https?:\/\/[^\s<>]+)/g;

const URL_TRAILING_PUNCT_RE = /[.,;:!?)]+$/;

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    const start = match.index;
    const raw = match[0];

    // Avoid italicizing underscores inside identifiers like snake_case_var
    if (raw.startsWith('_') && raw.endsWith('_')) {
      const prevChar = start > 0 ? text[start - 1] : '';
      const nextChar = start + raw.length < text.length ? text[start + raw.length] : '';
      if (/[A-Za-z0-9]/.test(prevChar) || /[A-Za-z0-9]/.test(nextChar)) {
        continue;
      }
    }

    if (start > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${tokenIdx++}`}>
          {text.slice(lastIndex, start)}
        </React.Fragment>
      );
    }

    const key = `${keyPrefix}-m-${tokenIdx++}`;
    if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      nodes.push(
        <code
          key={key}
          className="bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20 rounded px-1 py-0.5 text-[0.9em] font-mono"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInlineFormatting(raw.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInlineFormatting(raw.slice(1, -1), `${key}-b`)}
        </strong>
      );
    } else if (raw.startsWith('_') && raw.endsWith('_') && raw.length > 2) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineFormatting(raw.slice(1, -1), `${key}-i`)}
        </em>
      );
    } else if (raw.startsWith('~') && raw.endsWith('~') && raw.length > 2) {
      nodes.push(
        <span key={key} className="line-through opacity-80">
          {renderInlineFormatting(raw.slice(1, -1), `${key}-s`)}
        </span>
      );
    } else if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const trailingMatch = raw.match(URL_TRAILING_PUNCT_RE);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const url = trailing ? raw.slice(0, -trailing.length) : raw;
      nodes.push(
        <a
          key={key}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-amber-600 dark:text-amber-400 underline underline-offset-2 hover:opacity-80 transition-opacity break-all"
        >
          {url}
        </a>
      );
      if (trailing) {
        nodes.push(
          <React.Fragment key={`${key}-p`}>{trailing}</React.Fragment>
        );
      }
    } else {
      nodes.push(<React.Fragment key={key}>{raw}</React.Fragment>);
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-end`}>
        {text.slice(lastIndex)}
      </React.Fragment>
    );
  }

  return nodes;
}

export function renderMessagingFormattedText(text: string): React.ReactNode {
  if (!text) return null;

  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line spacer (collapse consecutive blank lines)
    if (!line.trim()) {
      if (blocks.length > 0 && i < lines.length - 1) {
        blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      }
      i++;
      continue;
    }

    // Horizontal rule (---, ***, ___)
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-1.5 border-stone-200 dark:border-stone-700" />);
      i++;
      continue;
    }

    // Markdown headings (#, ##, ###, ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingClass =
        level === 1
          ? 'text-sm font-bold text-foreground mt-1.5 mb-0.5'
          : level === 2
            ? 'text-[13px] font-bold text-foreground mt-1.5 mb-0.5'
            : 'text-xs font-bold text-foreground mt-1 mb-0.5';
      blocks.push(
        <div key={`h-${i}`} className={headingClass}>
          {renderInlineFormatting(headingMatch[2].trim(), `h-${i}`)}
        </div>
      );
      i++;
      continue;
    }

    // Markdown table (header row + | --- | separator + data rows)
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$/.test(lines[i + 1])
    ) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const startIdx = i;
      const headers = parseCells(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseCells(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${startIdx}`}
          className="my-1.5 overflow-x-auto rounded-lg border border-stone-200/80 dark:border-stone-700"
        >
          <table className="w-full text-left text-[11px] border-collapse">
            <thead className="bg-stone-100/90 dark:bg-stone-800/80">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={`th-${startIdx}-${hIdx}`} className="px-2 py-1 font-semibold text-foreground border-b border-stone-200/80 dark:border-stone-700">
                    {renderInlineFormatting(h, `th-${startIdx}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={`tr-${startIdx}-${rIdx}`} className="border-b last:border-b-0 border-stone-100 dark:border-stone-800">
                  {row.map((cell, cIdx) => (
                    <td key={`td-${startIdx}-${rIdx}-${cIdx}`} className="px-2 py-1 align-top">
                      {renderInlineFormatting(cell, `td-${startIdx}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Group consecutive > blockquote lines into one amber callout
    const bqMatch = line.match(/^\s*>\s?(.*)$/);
    if (bqMatch) {
      const quoteLines: string[] = [bqMatch[1]];
      const startIdx = i;
      i++;
      while (i < lines.length) {
        const nextBq = lines[i].match(/^\s*>\s?(.*)$/);
        if (!nextBq) break;
        quoteLines.push(nextBq[1]);
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${startIdx}`}
          className="border-l-2 border-amber-500 bg-amber-500/10 rounded-r-md pl-2.5 pr-2 py-1 my-1 space-y-0.5"
        >
          {quoteLines.map((ql, qIdx) => (
            <div key={`bq-${startIdx}-${qIdx}`} className="leading-relaxed break-words">
              {ql.trim() ? renderInlineFormatting(ql, `bq-${startIdx}-${qIdx}`) : <div className="h-1" />}
            </div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Bullet list row (• , - , * )
    const bulletMatch = line.match(/^\s*(?:•|-|\*)\s+(.+)$/);
    if (bulletMatch) {
      blocks.push(
        <div key={`b-${i}`} className="flex items-start gap-2 pl-0.5">
          <span
            aria-hidden="true"
            className="mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
          />
          <div className="min-w-0 flex-1 leading-relaxed break-words">
            {renderInlineFormatting(bulletMatch[1], `b-${i}`)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // Numbered list row (1. , 2. )
    const numMatch = line.match(/^\s*(\d+)\.\s+(.+)$/);
    if (numMatch) {
      blocks.push(
        <div key={`n-${i}`} className="flex items-start gap-2 pl-0.5">
          <span className="shrink-0 font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
            {numMatch[1]}.
          </span>
          <div className="min-w-0 flex-1 leading-relaxed break-words">
            {renderInlineFormatting(numMatch[2], `n-${i}`)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // Normal paragraph line
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed break-words">
        {renderInlineFormatting(line, `p-${i}`)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1">{blocks}</div>;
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
