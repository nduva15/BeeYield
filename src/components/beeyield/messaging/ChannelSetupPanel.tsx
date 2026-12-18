import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Globe,
  Info,
  Loader2,
  Moon,
  Radio,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  ChannelBinding,
  ChannelProviderStatus,
  MessagingChannel,
  MessagingLanguage,
} from '@/services/cebaMessagingService';
import {
  CHANNEL_META,
  MESSAGING_CHANNELS,
  formatHourLabel,
  getProviderBadgeMeta,
} from '@/components/beeyield/messaging/messagingUtils';

const BRIEFING_HOURS = Array.from({ length: 17 }, (_, i) => i + 5); // 05:00 - 21:00
const ALL_HOURS = Array.from({ length: 24 }, (_, i) => i);
const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: 'Africa/Nairobi', label: 'Africa/Nairobi (EAT · UTC+3)' },
  { value: 'Africa/Kampala', label: 'Africa/Kampala (EAT · UTC+3)' },
  { value: 'Africa/Dar_es_Salaam', label: 'Africa/Dar_es_Salaam (EAT · UTC+3)' },
  { value: 'Africa/Kigali', label: 'Africa/Kigali (CAT · UTC+2)' },
  { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg (SAST · UTC+2)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Europe/London', label: 'Europe/London' },
  { value: 'America/New_York', label: 'America/New_York' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles' },
];

export interface ChannelSetupPanelProps {
  selectedChannel: MessagingChannel;
  onSelectChannel: (channel: MessagingChannel) => void;
  bindingsByChannel: Record<MessagingChannel, ChannelBinding>;
  providersByChannel: Record<MessagingChannel, ChannelProviderStatus | null>;
  savingSettings: boolean;
  onPatchChannel: (
    channel: MessagingChannel,
    patch: Partial<ChannelBinding>,
    successToast?: string
  ) => Promise<void>;
  onUpdateLocalBinding: (channel: MessagingChannel, patch: Partial<ChannelBinding>) => void;
  onRequestVerification: (channel: MessagingChannel, address: string) => Promise<string | null>;
  onConfirmVerification: (channel: MessagingChannel, code: string) => Promise<boolean>;
}

export const ChannelSetupPanel: React.FC<ChannelSetupPanelProps> = ({
  selectedChannel,
  onSelectChannel,
  bindingsByChannel,
  providersByChannel,
  savingSettings,
  onPatchChannel,
  onUpdateLocalBinding,
  onRequestVerification,
  onConfirmVerification,
}) => {
  const binding = bindingsByChannel[selectedChannel];
  const provider = providersByChannel[selectedChannel];
  const meta = CHANNEL_META[selectedChannel];
  const Icon = meta.icon;
  const providerMeta = getProviderBadgeMeta(selectedChannel, provider);

  const [addressInput, setAddressInput] = useState(binding.address || '');
  const [otpInput, setOtpInput] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [dryRunCode, setDryRunCode] = useState<string | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [confirmingOtp, setConfirmingOtp] = useState(false);

  useEffect(() => {
    setAddressInput(binding.address || '');
    setOtpInput('');
    setOtpRequested(false);
    setDryRunCode(null);
  }, [selectedChannel, binding.address]);

  const handleRequestOtp = async () => {
    setRequestingOtp(true);
    try {
      const code = await onRequestVerification(selectedChannel, addressInput.trim());
      setOtpRequested(true);
      setDryRunCode(code);
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpInput.trim())) return;
    setConfirmingOtp(true);
    try {
      const verified = await onConfirmVerification(selectedChannel, otpInput.trim());
      if (verified) {
        setOtpRequested(false);
        setOtpInput('');
        setDryRunCode(null);
      }
    } finally {
      setConfirmingOtp(false);
    }
  };

  const handleSavePreferences = async () => {
    await onPatchChannel(
      selectedChannel,
      {
        preferred_language: binding.preferred_language,
        timezone: binding.timezone || 'Africa/Nairobi',
        enabled: binding.enabled,
        proactive_enabled: binding.proactive_enabled,
        daily_briefing_enabled: binding.daily_briefing_enabled,
        daily_briefing_hour: binding.daily_briefing_hour,
        weather_alerts_enabled: binding.weather_alerts_enabled,
        hive_alerts_enabled: binding.hive_alerts_enabled,
        hourly_report_enabled: binding.hourly_report_enabled,
        ceba_chat_enabled: binding.ceba_chat_enabled,
        quiet_hours_start: binding.quiet_hours_start ?? null,
        quiet_hours_end: binding.quiet_hours_end ?? null,
      },
      `${meta.label} preferences saved`
    );
  };

  const alertToggles: {
    key: keyof Pick<
      ChannelBinding,
      | 'enabled'
      | 'proactive_enabled'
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
      title: `Master Enabled (${meta.shortLabel})`,
      description: `Global on/off switch for all BeeYield alerts, briefings, and bot replies on ${meta.label}.`,
      highlight: true,
    },
    {
      key: 'proactive_enabled',
      title: 'Proactive CEBA Outreach',
      description: 'Allow CEBA to initiate scheduled briefings, threshold alerts, and user-defined recipes first.',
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
      description: 'Colony health reminders, Varroa checks, and forage dearth warnings from real apiary records.',
    },
    {
      key: 'hourly_report_enabled',
      title: 'Hourly Data Points Summary',
      description: 'Digest of hourly microclimate, flight verdict, and NDVI forage datapoints across your apiaries.',
    },
    {
      key: 'ceba_chat_enabled',
      title: `2-Way CEBA AI Chat on ${meta.shortLabel}`,
      description: 'Ask CEBA questions, log inspections, add notes, create tasks, and save memories from your thread.',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Multi-Channel Selector Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {MESSAGING_CHANNELS.map((ch) => {
          const chMeta = CHANNEL_META[ch];
          const ChIcon = chMeta.icon;
          const chBinding = bindingsByChannel[ch];
          const chProvider = providersByChannel[ch];
          const chLive = Boolean(chProvider?.configured && chProvider.provider !== 'dry_run');
          const active = selectedChannel === ch;

          return (
            <button
              key={ch}
              type="button"
              onClick={() => onSelectChannel(ch)}
              className={cn(
                'text-left rounded-xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5',
                active
                  ? 'border-emerald-500/60 bg-emerald-50/40 dark:bg-emerald-950/25 ring-2 ring-emerald-500/20'
                  : 'border-border bg-card hover:bg-muted/40'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                  <ChIcon className={cn('w-4 h-4', chMeta.accentText)} />
                  <span>{chMeta.label}</span>
                </span>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-semibold border',
                    chBinding.verified
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                      : chBinding.address
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-700'
                  )}
                >
                  {chBinding.verified ? 'Verified' : chBinding.address ? 'Pending' : 'Unlinked'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate font-mono">
                  {chBinding.address || 'Not configured'}
                </span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Radio
                    className={cn('w-3 h-3', chLive ? 'text-emerald-500' : 'text-amber-500')}
                  />
                  <span>{chLive ? 'Live' : 'Dry-Run'}</span>
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Channel Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Address Linking, Verification & Schedule */}
        <div className="lg:col-span-5 space-y-5">
          {/* Binding & OTP Card */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Icon className={cn('w-4 h-4', meta.accentText)} />
                  <span>{meta.label} Address &amp; Verification</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-1">{meta.helperText}</p>
              </div>
              {binding.verified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold border border-emerald-200 dark:border-emerald-700/60 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-muted/40 border-border text-muted-foreground">
              <Radio
                className={cn(
                  'w-3 h-3 shrink-0',
                  providerMeta.isLive ? 'text-emerald-500' : 'text-amber-500'
                )}
              />
              <span>{providerMeta.label}</span>
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`channel-address-${selectedChannel}`}
                className="text-xs font-semibold text-foreground"
              >
                {meta.addressLabel}
              </label>
              <input
                id={`channel-address-${selectedChannel}`}
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder={meta.placeholder}
                className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRequestOtp()}
              disabled={requestingOtp || !addressInput.trim()}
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
                  No live {meta.label} provider configured yet. Click to autofill code:{' '}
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

            {(otpRequested || (binding.address && !binding.verified)) && (
              <form onSubmit={handleConfirmOtp} className="pt-2 border-t border-border space-y-2.5">
                <label
                  htmlFor={`channel-otp-${selectedChannel}`}
                  className="text-xs font-semibold text-foreground block"
                >
                  Enter 6-Digit Verification Code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`channel-otp-${selectedChannel}`}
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
                Configure {meta.label} language, daily briefing hour, and quiet hours.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Language</label>
                <Select
                  value={binding.preferred_language || 'auto'}
                  onValueChange={(val) =>
                    onUpdateLocalBinding(selectedChannel, {
                      preferred_language: val as MessagingLanguage,
                    })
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
                  value={String(binding.daily_briefing_hour ?? 7)}
                  onValueChange={(val) =>
                    onUpdateLocalBinding(selectedChannel, {
                      daily_briefing_hour: Number(val),
                    })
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

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                <span>Timezone</span>
              </label>
              <Select
                value={binding.timezone || 'Africa/Nairobi'}
                onValueChange={(val) =>
                  onUpdateLocalBinding(selectedChannel, {
                    timezone: val,
                  })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select timezone" />
                </SelectTrigger>
                <SelectContent>
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="pt-2 border-t border-border/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Moon className="w-3.5 h-3.5 text-stone-500" />
                  <span>Quiet Hours (Optional)</span>
                </div>
                <span className="text-[11px] text-muted-foreground font-mono">
                  {binding.timezone || 'Africa/Nairobi'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Start (Local)</span>
                  <Select
                    value={
                      binding.quiet_hours_start !== null &&
                      binding.quiet_hours_start !== undefined
                        ? String(binding.quiet_hours_start)
                        : 'none'
                    }
                    onValueChange={(val) =>
                      onUpdateLocalBinding(selectedChannel, {
                        quiet_hours_start: val === 'none' ? null : Number(val),
                      })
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
                  <span className="text-[11px] text-muted-foreground">End (Local)</span>
                  <Select
                    value={
                      binding.quiet_hours_end !== null &&
                      binding.quiet_hours_end !== undefined
                        ? String(binding.quiet_hours_end)
                        : 'none'
                    }
                    onValueChange={(val) =>
                      onUpdateLocalBinding(selectedChannel, {
                        quiet_hours_end: val === 'none' ? null : Number(val),
                      })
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
                <h2 className="text-base font-bold text-foreground">
                  Alert &amp; Proactive Channels ({meta.label})
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Control proactive outreach, telemetry alerts, and agentic CEBA AI chat on {meta.label}.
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
                const checked = Boolean(binding[item.key]);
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
                        void onPatchChannel(
                          selectedChannel,
                          { [item.key]: val } as Partial<ChannelBinding>,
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
    </div>
  );
};
