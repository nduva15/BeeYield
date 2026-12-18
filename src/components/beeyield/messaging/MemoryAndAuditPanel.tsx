import React, { useMemo, useState } from 'react';
import {
  Brain,
  Clock,
  CloudSun,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Send,
  Sun,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  CebaActionLog,
  CebaMemory,
  MemoryCategory,
  MessageCategory,
  MessagingChannel,
  UnifiedMessage,
} from '@/services/cebaMessagingService';
import {
  CHANNEL_META,
  MESSAGING_CHANNELS,
  formatRelativeTime,
  getCategoryLabel,
  isActionCategory,
  isCebaCategory,
  isProactiveCategory,
  renderMessagingFormattedText,
} from '@/components/beeyield/messaging/messagingUtils';

type ChannelFilter = 'all' | MessagingChannel;
type CategoryFilter = 'all' | 'ceba' | 'proactive' | 'actions';

const MEMORY_CATEGORIES: { value: MemoryCategory; label: string }[] = [
  { value: 'preference', label: 'Preference' },
  { value: 'apiary_fact', label: 'Apiary Fact' },
  { value: 'hive_fact', label: 'Hive Fact' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'goal', label: 'Goal' },
  { value: 'general', label: 'General' },
];

export interface MemoryAndAuditPanelProps {
  selectedChannel: MessagingChannel;
  onSelectChannel: (channel: MessagingChannel) => void;
  messages: UnifiedMessage[];
  memories: CebaMemory[];
  actionLogs: CebaActionLog[];
  dispatchingCategory: MessageCategory | null;
  savingMemory: boolean;
  deletingMemoryId: string | null;
  onQuickDispatch: (
    channel: MessagingChannel,
    category: MessageCategory,
    label: string,
    body?: string
  ) => Promise<void>;
  onSaveMemory: (payload: {
    content: string;
    category: MemoryCategory;
    is_pinned: boolean;
  }) => Promise<boolean>;
  onTogglePinMemory: (memory: CebaMemory) => Promise<void>;
  onDeleteMemory: (memoryId: string) => Promise<void>;
}

export const MemoryAndAuditPanel: React.FC<MemoryAndAuditPanelProps> = ({
  selectedChannel,
  onSelectChannel,
  messages,
  memories,
  actionLogs,
  dispatchingCategory,
  savingMemory,
  deletingMemoryId,
  onQuickDispatch,
  onSaveMemory,
  onTogglePinMemory,
  onDeleteMemory,
}) => {
  const [customMessage, setCustomMessage] = useState('');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const [memoryContent, setMemoryContent] = useState('');
  const [memoryCategory, setMemoryCategory] = useState<MemoryCategory>('preference');
  const [memoryPinned, setMemoryPinned] = useState(true);

  const selectedMeta = CHANNEL_META[selectedChannel];

  const filteredHistoryMessages = useMemo(() => {
    let list = [...messages].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (channelFilter !== 'all') {
      list = list.filter((m) => (m.channel || 'whatsapp') === channelFilter);
    }
    if (categoryFilter === 'ceba') {
      list = list.filter(isCebaCategory);
    } else if (categoryFilter === 'proactive') {
      list = list.filter(isProactiveCategory);
    } else if (categoryFilter === 'actions') {
      list = list.filter(isActionCategory);
    }
    return list;
  }, [messages, channelFilter, categoryFilter]);

  const sortedMemories = useMemo(
    () =>
      [...memories].sort((a, b) => {
        if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
          return a.is_pinned ? -1 : 1;
        }
        return (
          new Date(b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updated_at || a.created_at || 0).getTime()
        );
      }),
    [memories]
  );

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = memoryContent.trim();
    if (!content || savingMemory) return;
    const ok = await onSaveMemory({
      content,
      category: memoryCategory,
      is_pinned: memoryPinned,
    });
    if (ok) {
      setMemoryContent('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Channel Dispatch Target Selector & Quick-Dispatch Cards */}
      <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">Manual Dispatch Channel</h3>
          <p className="text-xs text-muted-foreground">
            Choose which verified channel receives manual briefings and custom updates below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {MESSAGING_CHANNELS.map((ch) => {
            const chMeta = CHANNEL_META[ch];
            const active = selectedChannel === ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => onSelectChannel(ch)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                  active
                    ? 'bg-stone-900 text-white border-stone-900 dark:bg-emerald-600 dark:border-emerald-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                )}
              >
                {chMeta.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            category: 'daily_briefing' as MessageCategory,
            title: 'Daily Briefing',
            desc: 'Send today’s morning colony health, apiary flight score, and priority task list.',
            icon: Sun,
            accent:
              'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60',
          },
          {
            category: 'weather_alert' as MessageCategory,
            title: 'Live Weather & Flight Update',
            desc: 'Send live wind speed, temperature, rain probability, and bee flight status.',
            icon: CloudSun,
            accent:
              'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60',
          },
          {
            category: 'hourly_report' as MessageCategory,
            title: 'Hourly Data Points Summary',
            desc: 'Send the latest hourly microclimate, flight verdict, and NDVI forage summary.',
            icon: Clock,
            accent:
              'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60',
          },
        ].map((card) => {
          const Icon = card.icon;
          const busy = dispatchingCategory === card.category;
          return (
            <div
              key={card.category}
              className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div
                  className={cn(
                    'w-9 h-9 rounded-xl border flex items-center justify-center',
                    card.accent
                  )}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-foreground">{card.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{card.desc}</p>
              </div>
              <button
                type="button"
                disabled={dispatchingCategory !== null}
                onClick={() =>
                  void onQuickDispatch(selectedChannel, card.category, card.title)
                }
                className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Send via {selectedMeta.shortLabel}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Custom Message Composer */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            Custom {selectedMeta.label} Update
          </h3>
          <p className="text-xs text-muted-foreground">
            Compose a custom dispatch or field note to your verified {selectedMeta.label} address.
          </p>
        </div>
        <textarea
          rows={3}
          value={customMessage}
          onChange={(e) => setCustomMessage(e.target.value)}
          placeholder="Write a custom field update, inspection note, or reminder..."
          className="w-full p-3 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-y"
        />
        <div className="flex justify-end">
          <button
            type="button"
            disabled={dispatchingCategory !== null || !customMessage.trim()}
            onClick={async () => {
              const txt = customMessage.trim();
              if (!txt) return;
              await onQuickDispatch(selectedChannel, 'system', 'Custom Message', txt);
              setCustomMessage('');
            }}
            className="h-9 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {dispatchingCategory === 'system' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Send via {selectedMeta.shortLabel}</span>
          </button>
        </div>
      </div>

      {/* Persistent Memory + Agentic Action Audit Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Persistent Cross-Session Memory */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-card overflow-hidden flex flex-col">
          <div className="p-4 border-b border-border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-foreground">
                  Persistent CEBA Memory ({memories.length})
                </h3>
              </div>
              <span className="text-[11px] text-muted-foreground">Cross-session &amp; user-isolated</span>
            </div>

            <form onSubmit={handleAddMemory} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={memoryContent}
                  onChange={(e) => setMemoryContent(e.target.value)}
                  placeholder='Add memory (e.g. "My Kibwezi yard uses 10-frame Langstroth hives")'
                  className="flex-1 h-9 px-3 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <Select
                  value={memoryCategory}
                  onValueChange={(val) => setMemoryCategory(val as MemoryCategory)}
                >
                  <SelectTrigger className="h-9 w-full sm:w-[130px] text-xs">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    {MEMORY_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMemoryPinned((p) => !p)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer',
                    memoryPinned
                      ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-border bg-background text-muted-foreground'
                  )}
                >
                  <Pin className="w-3 h-3" />
                  <span>{memoryPinned ? 'Pinned' : 'Not pinned'}</span>
                </button>

                <button
                  type="submit"
                  disabled={savingMemory || !memoryContent.trim()}
                  className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingMemory ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Save Memory</span>
                </button>
              </div>
            </form>
          </div>

          <div className="divide-y divide-border max-h-[360px] overflow-y-auto">
            {sortedMemories.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No saved memories yet. Say “Remember that...” in chat or add a fact above.
              </div>
            ) : (
              sortedMemories.map((mem) => {
                const deleting = deletingMemoryId === mem.id;
                return (
                  <div
                    key={mem.id}
                    className="p-3.5 flex items-start justify-between gap-3 hover:bg-muted/20"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {mem.is_pinned && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-[10px] font-semibold inline-flex items-center gap-1">
                            <Pin className="w-2.5 h-2.5" />
                            Pinned
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-semibold">
                          {mem.category.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          via {mem.source_channel}
                        </span>
                      </div>
                      <p className="text-xs text-foreground leading-relaxed">{mem.content}</p>
                      {(mem.updated_at || mem.created_at) && (
                        <p className="text-[10px] text-muted-foreground">
                          Updated {formatRelativeTime(mem.updated_at || mem.created_at)}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void onTogglePinMemory(mem)}
                        className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
                        title={mem.is_pinned ? 'Unpin memory' : 'Pin memory'}
                      >
                        {mem.is_pinned ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void onDeleteMemory(mem.id)}
                        className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 cursor-pointer disabled:opacity-50"
                        title="Delete memory"
                      >
                        {deleting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Recent Agentic Action Log */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-card overflow-hidden flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-foreground">
                Agentic Action Log ({actionLogs.length})
              </h3>
            </div>
            <span className="text-[11px] text-muted-foreground">Real DB writes &amp; tool calls</span>
          </div>

          <div className="divide-y divide-border max-h-[420px] overflow-y-auto">
            {actionLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No agentic actions logged yet. Try creating a task, note, inspection, or rule in CEBA AI Chat.
              </div>
            ) : (
              actionLogs.map((log) => (
                <div key={log.id} className="p-3.5 space-y-1.5 hover:bg-muted/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <code className="px-2 py-0.5 rounded bg-stone-900 text-amber-300 dark:bg-stone-800 text-[11px] font-mono font-bold">
                        {log.tool_name}
                      </code>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-semibold border',
                          log.status === 'executed'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                        )}
                      >
                        {log.status}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        via {log.channel}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {formatRelativeTime(log.created_at)}
                    </span>
                  </div>

                  <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-2">
                    {log.target_table && (
                      <span>
                        Table: <strong className="text-foreground">{log.target_table}</strong>
                      </span>
                    )}
                    {typeof log.result_json?.message === 'string' && (
                      <span className="truncate">{log.result_json.message}</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Unified Multi-Channel Delivery Log */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">Unified Multi-Channel Delivery Log</h3>
            <p className="text-xs text-muted-foreground">
              Inbound &amp; outbound messages across all channels ({filteredHistoryMessages.length})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Channel filter */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-border w-fit">
              {(
                [
                  { id: 'all', label: 'All Channels' },
                  { id: 'whatsapp', label: 'WhatsApp' },
                  { id: 'sms', label: 'SMS' },
                  { id: 'telegram', label: 'Telegram' },
                  { id: 'imessage', label: 'iMessage' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setChannelFilter(f.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                    channelFilter === f.id
                      ? 'bg-white dark:bg-stone-800 text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Category filter */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-border w-fit">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'ceba', label: 'CEBA AI' },
                  { id: 'proactive', label: 'Proactive' },
                  { id: 'actions', label: 'Actions' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCategoryFilter(f.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                    categoryFilter === f.id
                      ? 'bg-white dark:bg-stone-800 text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredHistoryMessages.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No delivery records match these filters yet.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredHistoryMessages.map((msg) => {
              const status = (msg.status || 'sent').toLowerCase();
              const ch = (msg.channel || 'whatsapp') as MessagingChannel;
              const chMeta = CHANNEL_META[ch] || CHANNEL_META.whatsapp;
              const addr = msg.address || msg.phone_e164;

              return (
                <div
                  key={msg.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                          chMeta.badgeClass
                        )}
                      >
                        {chMeta.label}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                          msg.direction === 'inbound'
                            ? 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                        )}
                      >
                        {msg.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                        {getCategoryLabel(msg)}
                      </span>
                      {addr && (
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {addr}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-foreground whitespace-pre-wrap break-words leading-relaxed">
                      {renderMessagingFormattedText(msg.body)}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-[11px] text-muted-foreground">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-md font-semibold capitalize border',
                        status === 'failed'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                          : status === 'dry_run'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      )}
                    >
                      {status.replace(/_/g, ' ')}
                    </span>
                    <span title={msg.created_at}>{formatRelativeTime(msg.created_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
