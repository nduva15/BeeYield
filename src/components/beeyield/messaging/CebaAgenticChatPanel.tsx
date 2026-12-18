import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  CheckCheck,
  Cpu,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import type {
  AgentToolExecutionResult,
  ChannelBinding,
  MessagingChannel,
  UnifiedMessage,
} from '@/services/cebaMessagingService';
import {
  CHANNEL_META,
  MESSAGING_CHANNELS,
  formatMessageTime,
  getCategoryLabel,
  renderMessagingFormattedText,
} from '@/components/beeyield/messaging/messagingUtils';

const QUICK_PROMPTS: { label: string; prompt: string; kind: 'qa' | 'agent' }[] = [
  {
    label: 'Create task: Inspect hives tomorrow',
    prompt: 'Create task: Inspect hives tomorrow',
    kind: 'agent',
  },
  {
    label: 'Add note: Acacia bloom started',
    prompt: 'Add note: Acacia bloom started',
    kind: 'agent',
  },
  {
    label: 'Remember I prefer Kiswahili',
    prompt: 'Remember that I prefer Kiswahili',
    kind: 'agent',
  },
  {
    label: 'Create rule: alert if wind > 25 km/h',
    prompt: 'Create recipe: alert me if wind > 25 km/h',
    kind: 'agent',
  },
  {
    label: "Today's hourly data points report",
    prompt: "Today's hourly data points report",
    kind: 'qa',
  },
  {
    label: 'Can my bees fly right now?',
    prompt: 'Can my bees fly right now?',
    kind: 'qa',
  },
  {
    label: 'Varroa & hive health checklist',
    prompt: 'Varroa & hive health checklist',
    kind: 'qa',
  },
  {
    label: 'Ripoti ya leo kwa Kiswahili',
    prompt: 'Ripoti ya leo kwa Kiswahili',
    kind: 'qa',
  },
  {
    label: 'Log harvest 12 kg Acacia',
    prompt: 'Log harvest 12 kg Acacia moisture 17.5%',
    kind: 'agent',
  },
  {
    label: 'Andika ukaguzi (Kiswahili)',
    prompt: 'Andika ukaguzi wa mzinga HIVE-01: afya njema',
    kind: 'agent',
  },
];

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface AttachedImageState {
  imageBase64: string;
  imageType: string;
  previewUrl: string;
  fileName: string;
  sizeBytes: number;
}

const BUTTON_ID_COMMAND_MAP: Record<string, string> = {
  cmd_brief: 'BRIEF',
  cmd_status: 'STATUS',
  cmd_confirm: '1',
  cmd_false: '2',
  cmd_help: 'HELP',
};

function resolveButtonPrompt(btn: { id: string; title: string }): string {
  return BUTTON_ID_COMMAND_MAP[btn.id] || btn.title || btn.id;
}

function getMessageQuickButtons(
  msg: ChatPreviewMessage
): Array<{ id: string; title: string }> {
  const raw =
    msg.buttons ??
    (Array.isArray(msg.metadata?.buttons) ? msg.metadata.buttons : undefined);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is { id: string; title: string } =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { title?: unknown }).title === 'string'
  );
}

const SUPPORTED_COMMANDS: { cmd: string; desc: string }[] = [
  { cmd: 'BRIEF', desc: 'Instant daily colony & weather briefing' },
  { cmd: 'STATUS', desc: 'Live apiary, hive & flight window check' },
  { cmd: '1 / 2', desc: 'Confirm (1) or mark false alarm (2) on alerts' },
  { cmd: 'STOP', desc: 'Pause outbound messages on this channel' },
  { cmd: 'START', desc: 'Resume outbound alerts & briefings' },
];

const AGENTIC_EXAMPLES: { action: string; example: string }[] = [
  { action: 'log_inspection', example: 'Log inspection for HIVE-01: healthy, queen seen, 0 varroa' },
  { action: 'create_task', example: 'Remind me tomorrow to check brood frames' },
  { action: 'add_note', example: 'Add note: Shade nets installed at main yard' },
  { action: 'manage_recipe', example: 'Create recipe: alert me on Telegram if wind > 25 km/h' },
  { action: 'manage_memory', example: 'Remember my yard uses 10-frame Langstroth hives' },
];

export interface ChatPreviewMessage extends UnifiedMessage {
  toolResult?: AgentToolExecutionResult | null;
  buttons?: Array<{ id: string; title: string }>;
  imageAnalyzed?: boolean;
  attachmentPreviewUrl?: string;
}

export interface CebaAgenticChatPanelProps {
  selectedChannel: MessagingChannel;
  onSelectChannel: (channel: MessagingChannel) => void;
  bindingsByChannel: Record<MessagingChannel, ChannelBinding>;
  messages: UnifiedMessage[];
  previewMessages: ChatPreviewMessage[];
  askingCeba: boolean;
  sensorsConnected: boolean;
  onRefreshMessages: () => Promise<void>;
  onSendCebaPrompt: (
    prompt: string,
    options: {
      deliver: boolean;
      executeTools: boolean;
      imageBase64?: string;
      imageType?: string;
      attachmentPreviewUrl?: string;
    }
  ) => Promise<void>;
}

export const CebaAgenticChatPanel: React.FC<CebaAgenticChatPanelProps> = ({
  selectedChannel,
  onSelectChannel,
  bindingsByChannel,
  messages,
  previewMessages,
  askingCeba,
  sensorsConnected,
  onRefreshMessages,
  onSendCebaPrompt,
}) => {
  const [cebaPrompt, setCebaPrompt] = useState('');
  const [deliverToChannel, setDeliverToChannel] = useState(false);
  const [executeTools, setExecuteTools] = useState(true);
  const [attachedImage, setAttachedImage] = useState<AttachedImageState | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const meta = CHANNEL_META[selectedChannel];
  const binding = bindingsByChannel[selectedChannel];

  const orderedThreadMessages = useMemo(() => {
    const channelMsgs: ChatPreviewMessage[] = messages.filter(
      (m) => (m.channel || 'whatsapp') === selectedChannel
    );
    const channelPreviews = previewMessages.filter(
      (m) => (m.channel || 'whatsapp') === selectedChannel
    );
    return [...channelMsgs, ...channelPreviews].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages, previewMessages, selectedChannel]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error('Please select a JPEG, PNG, or WebP comb/bee image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Image exceeds the 4 MB limit. Choose a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        toast.error('Could not read selected image.');
        return;
      }
      const imageBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
      setAttachedImage({
        imageBase64,
        imageType: file.type || 'image/jpeg',
        previewUrl: dataUrl,
        fileName: file.name,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => {
      toast.error('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPrompt = async (promptText?: string) => {
    if (askingCeba) return;
    const usingComposer = !promptText;
    const pendingImage = usingComposer ? attachedImage : null;
    const query =
      (promptText ?? cebaPrompt).trim() ||
      (pendingImage ? 'Analyze this comb/bee photo for colony health and Varroa.' : '');
    if (!query) return;

    if (usingComposer) {
      setCebaPrompt('');
      setAttachedImage(null);
    }

    await onSendCebaPrompt(query, {
      deliver: deliverToChannel,
      executeTools,
      imageBase64: pendingImage?.imageBase64,
      imageType: pendingImage?.imageType,
      attachmentPreviewUrl: pendingImage?.previewUrl,
    });
    setTimeout(() => {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Mobile-style Multi-Channel Chat Thread */}
      <div className="lg:col-span-8 rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
        {/* Top Bar with Channel Selector & Real-Data Grounding Badge */}
        <div className="px-4 py-3 bg-[#075E54] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-emerald-500/30 border border-white/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight truncate">
                CEBA Agentic Copilot · {meta.label}
              </p>
              <p className="text-[11px] text-emerald-100/90 truncate">
                Real Apiary &amp; Weather Grounding · EN / Kiswahili · Memory Enabled
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl">
              {MESSAGING_CHANNELS.map((ch) => {
                const chMeta = CHANNEL_META[ch];
                const active = selectedChannel === ch;
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => onSelectChannel(ch)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                      active
                        ? 'bg-white text-stone-900'
                        : 'text-emerald-100 hover:bg-white/10'
                    )}
                  >
                    {chMeta.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void onRefreshMessages()}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title="Refresh thread"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict Real-Data Grounding Banner */}
        <div className="px-4 py-2 bg-stone-50 dark:bg-stone-900/80 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-stone-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Grounded strictly in your verified apiaries, hives, tasks, notes &amp; Open-Meteo weather.
            </span>
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-mono font-semibold"
            data-sensors-connected={String(sensorsConnected)}
          >
            <Cpu className="w-3 h-3" />
            <span>sensors_connected: {String(sensorsConnected)}</span>
          </span>
        </div>

        {/* Chat Thread Canvas */}
        <div className="flex-1 min-h-[340px] max-h-[480px] overflow-y-auto p-4 space-y-3 bg-[#EFEAE2] dark:bg-stone-950/90">
          {orderedThreadMessages.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4 space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-white/80 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-center">
                <MessageCircle className="w-5 h-5 text-emerald-600" />
              </div>
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                No {meta.label} messages yet
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md">
                Try an agentic action chip below (create a task, save a note, build a rule, or save a memory) or ask CEBA an apiculture question.
              </p>
            </div>
          ) : (
            orderedThreadMessages.map((msg) => {
              const isInbound = msg.direction === 'inbound';
              const status = (msg.status || 'sent').toLowerCase();
              const metaToolName =
                msg.toolResult?.tool_name ||
                (typeof msg.metadata?.tool_name === 'string' ? msg.metadata.tool_name : undefined);
              const metaToolStatus =
                msg.toolResult?.status ||
                (typeof msg.metadata?.tool_status === 'string' ? msg.metadata.tool_status : undefined);
              const imageAnalyzed = Boolean(
                msg.imageAnalyzed || msg.metadata?.image_analyzed
              );
              const quickButtons = !isInbound ? getMessageQuickButtons(msg) : [];

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col',
                    isInbound ? 'items-end' : 'items-start'
                  )}
                >
                  <div
                    className={cn(
                      'max-w-[85%] sm:max-w-[76%] rounded-2xl px-3.5 py-2.5 shadow-xs text-xs sm:text-[13px] leading-relaxed',
                      isInbound
                        ? 'bg-[#D9FDD3] dark:bg-emerald-900/70 text-stone-900 dark:text-stone-100 rounded-tr-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 border border-stone-200/70 dark:border-stone-800 rounded-tl-xs'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {isInbound ? `You · ${meta.shortLabel}` : `CEBA · ${getCategoryLabel(msg)}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {imageAnalyzed && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold border border-amber-200/80 dark:border-amber-800/60">
                            <Camera className="w-2.5 h-2.5" />
                            <span>Photo analyzed</span>
                          </span>
                        )}
                        {metaToolName && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-semibold border border-emerald-200/80 dark:border-emerald-800/60">
                            <Wrench className="w-2.5 h-2.5" />
                            <span>
                              {metaToolName}
                              {metaToolStatus ? ` (${metaToolStatus})` : ''}
                            </span>
                          </span>
                        )}
                        {status === 'dry_run' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                            Preview
                          </span>
                        )}
                      </div>
                    </div>

                    {msg.attachmentPreviewUrl && (
                      <div className="mb-2">
                        <img
                          src={msg.attachmentPreviewUrl}
                          alt="Attached comb or bee photo"
                          className="max-h-36 rounded-xl border border-stone-200/80 dark:border-stone-700 object-cover"
                        />
                      </div>
                    )}

                    <div className="whitespace-pre-wrap break-words">
                      {renderMessagingFormattedText(msg.body)}
                    </div>

                    <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-stone-500 dark:text-stone-400">
                      <span>{formatMessageTime(msg.created_at)}</span>
                      {!isInbound && (
                        <>
                          {status === 'failed' ? (
                            <AlertTriangle className="w-3 h-3 text-red-500" />
                          ) : status === 'read' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                          ) : status === 'delivered' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-stone-400" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-stone-400" />
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {quickButtons.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5 max-w-[85%] sm:max-w-[76%]">
                      {quickButtons.map((btn) => (
                        <button
                          key={`${msg.id}-${btn.id}-${btn.title}`}
                          type="button"
                          disabled={askingCeba}
                          onClick={() => void handleSubmitPrompt(resolveButtonPrompt(btn))}
                          className="px-2.5 py-1 rounded-full border border-emerald-300/80 dark:border-emerald-700/70 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {btn.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Quick Action & Q&A Chips + Composer */}
        <div className="p-4 border-t border-border bg-card space-y-3">
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Agentic Actions &amp; Quick Prompts
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={askingCeba}
                  onClick={() => void handleSubmitPrompt(chip.prompt)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-full border text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center gap-1',
                    chip.kind === 'agent'
                      ? 'border-emerald-300/70 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                      : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-emerald-500/50 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 text-stone-700 dark:text-stone-200'
                  )}
                >
                  {chip.kind === 'agent' && <Wrench className="w-3 h-3 shrink-0" />}
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitPrompt();
            }}
            className="space-y-2.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageSelect}
              className="hidden"
              aria-label="Attach comb or bee photo"
            />

            {attachedImage && (
              <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30">
                <img
                  src={attachedImage.previewUrl}
                  alt={attachedImage.fileName}
                  className="w-10 h-10 rounded-lg object-cover border border-amber-200 dark:border-amber-800 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate max-w-[180px]">
                    {attachedImage.fileName}
                  </p>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400">
                    {(attachedImage.sizeBytes / 1024).toFixed(0)} KB · Comb / bee photo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="p-1 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/50 text-stone-600 dark:text-stone-300 cursor-pointer"
                  aria-label="Remove attached photo"
                  title="Remove photo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={askingCeba}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  'h-10 w-10 rounded-xl border border-border bg-background hover:bg-muted/60 text-stone-600 dark:text-stone-300 inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer',
                  attachedImage && 'border-amber-400 text-amber-600 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/30'
                )}
                title="Attach comb or bee photo (JPEG, PNG, WebP, max 4 MB)"
                aria-label="Attach comb or bee photo"
              >
                <Camera className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={cebaPrompt}
                onChange={(e) => setCebaPrompt(e.target.value)}
                placeholder={`Ask CEBA or run an action on ${meta.label} (e.g. "Remind me tomorrow to feed HIVE-01")...`}
                className="flex-1 h-10 px-3.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <button
                type="submit"
                disabled={askingCeba || (!cebaPrompt.trim() && !attachedImage)}
                className="h-10 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {askingCeba ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Send</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                <Checkbox
                  checked={executeTools}
                  onCheckedChange={(checked) => setExecuteTools(Boolean(checked))}
                />
                <span>Execute agentic tools &amp; persistent memory</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                <Checkbox
                  checked={deliverToChannel}
                  onCheckedChange={(checked) => setDeliverToChannel(Boolean(checked))}
                />
                <span>
                  Also deliver reply to my {meta.label}
                  {!binding.verified ? ' (verify channel first for live dispatch)' : ''}
                </span>
              </label>
            </div>
          </form>
        </div>
      </div>

      {/* Right Column: Supported Commands & Agentic Capabilities */}
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-foreground">Chat-First Agentic Actions</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            CEBA turns natural-language messages into real account mutations scoped strictly to your apiaries and hives.
          </p>
          <div className="space-y-2">
            {AGENTIC_EXAMPLES.map((item) => (
              <button
                key={item.action}
                type="button"
                onClick={() => setCebaPrompt(item.example)}
                className="w-full text-left p-2.5 rounded-lg border border-border bg-background/60 hover:bg-muted/40 transition-colors space-y-1 cursor-pointer"
              >
                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold">
                  {item.action}
                </span>
                <p className="text-xs text-muted-foreground leading-snug">“{item.example}”</p>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-foreground">Quick Text Keywords</h3>
          </div>
          <div className="space-y-2">
            {SUPPORTED_COMMANDS.map((item) => (
              <div
                key={item.cmd}
                className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-background/60"
              >
                <code className="px-2 py-0.5 rounded bg-stone-900 text-amber-300 dark:bg-stone-800 text-[11px] font-mono font-bold shrink-0">
                  {item.cmd}
                </code>
                <span className="text-xs text-muted-foreground leading-snug">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
