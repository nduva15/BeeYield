import { streamBeeGpt } from "@/lib/beegpt-stream";
import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Loader2, User, Sparkles, Copy, Check, RotateCcw, History, Trash2, BellRing, X, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { runCebaDailyBriefing } from "@/services/cebaDailyBriefingService";
import MarkdownRenderer from "./MarkdownRenderer";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type ChatSession = {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
};

const SUGGESTIONS = [
  {
    category: "BeeYield Platform",
    prompt: "What does BeeYield do? Give me an overview with links to your key pages.",
  },
  {
    category: "Apiary Co-Pilot",
    prompt: "Give me today's apiary, hive, weather, and wind operations checklist.",
  },
  {
    category: "Pathology & IPM",
    prompt: "Compare Varroa destructor treatment protocols (organic vs synthetic) in a table with temperature limits and honey-flow rules.",
  },
  {
    category: "Honey Quality",
    prompt: "Create a comparison table of Codex Alimentarius and KEBS honey quality standards (moisture, HMF, diastase, sucrose).",
  },
  {
    category: "Pollination",
    prompt: "Provide a pollination stocking-rate table (hives per acre, bloom window, flight temp) for avocado, macadamia, sunflower, and almonds.",
  },
  {
    category: "Hive Engineering",
    prompt: "Compare Langstroth, Kenyan Top-Bar (KTBH), and Flow hives in a structured table for East African commercial beekeeping.",
  },
];

function sessionsStorageKey(userId: string) {
  return `beeyield_ceba_sessions_${userId || "guest"}`;
}

function loadSessions(userId: string): ChatSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(sessionsStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSessions(userId: string, sessions: ChatSession[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(sessionsStorageKey(userId), JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

async function streamBeeGPT(
  messages: { role: string; content: string }[],
  onDelta: (text: string) => void,
  onDone: () => void,
  onError: (err: string) => void
) {
  try {
    const userPrompt = messages[messages.length - 1]?.content || "CEBA AI assistance";
    await streamBeeGpt(userPrompt, onDelta, { history: messages.slice(0, -1) as any });
    onDone();
  } catch (err: any) {
    onError(err?.message || "CEBA AI is momentarily busy. Please try again.");
  }
}

export default function BeeChat() {
  const { user, beeyieldUser } = useAuth();
  const activeUser = beeyieldUser || user;
  const userId = activeUser?.id || "";
  const farmerName =
    activeUser?.user_metadata?.full_name ||
    activeUser?.user_metadata?.name ||
    (activeUser?.email ? activeUser.email.split("@")[0] : "Beekeeper");

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [runningBrief, setRunningBrief] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!historyOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (historyDropdownRef.current?.contains(target)) return;
      setHistoryOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [historyOpen]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messageSeq = useRef(0);
  const nextMessageId = () => `m_${Date.now()}_${++messageSeq.current}`;

  useEffect(() => {
    const loaded = loadSessions(userId);
    setSessions(loaded);
    setActiveSessionId(null);
    setMessages([]);
  }, [userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const saveCurrentSession = useCallback(
    (nextMessages: Message[], existingId: string | null) => {
      if (nextMessages.length === 0) return existingId;
      const sid = existingId || `sess_${Date.now()}`;
      const firstUser = nextMessages.find((m) => m.role === "user")?.content || "CEBA AI Session";
      const title = firstUser.length > 52 ? `${firstUser.slice(0, 52)}…` : firstUser;
      const entry: ChatSession = {
        id: sid,
        title,
        updatedAt: new Date().toISOString(),
        messages: nextMessages,
      };
      setSessions((prev) => {
        const next = [entry, ...prev.filter((s) => s.id !== sid)];
        persistSessions(userId, next);
        return next;
      });
      setActiveSessionId(sid);
      return sid;
    },
    [userId]
  );

  const copyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      toast.success("Copied response");
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      toast.error("Could not copy text");
    }
  };

  const handleRunDailyBrief = async () => {
    if (!userId) {
      toast.error("Sign in to generate a personalized apiary & weather briefing.");
      return;
    }
    setRunningBrief(true);
    try {
      const brief = await runCebaDailyBriefing(userId, { force: true, farmerName });
      if (brief) {
        const userMsg: Message = { id: nextMessageId(), role: "user", content: "Run my daily CEBA AI apiary, hive, weather & wind update" };
        const aiMsg: Message = { id: nextMessageId(), role: "assistant", content: brief.markdownReport };
        const nextMsgs = [...messages, userMsg, aiMsg];
        setMessages(nextMsgs);
        saveCurrentSession(nextMsgs, activeSessionId);
        toast.success("Daily apiary & weather update posted to Notifications");
      }
    } catch {
      toast.error("Could not generate apiary update");
    } finally {
      setRunningBrief(false);
    }
  };

  const send = async (text: string) => {
    if (!text.trim() || isLoading) return;
    const userMsg: Message = { id: nextMessageId(), role: "user", content: text.trim() };
    const nextWithUser = [...messages, userMsg];
    const sid = saveCurrentSession(nextWithUser, activeSessionId);
    setMessages(nextWithUser);
    setInput("");
    setIsLoading(true);

    const history = nextWithUser.map((m) => ({ role: m.role, content: m.content }));
    let assistantContent = "";
    const aiId = nextMessageId();

    try {
      await streamBeeGPT(
        history,
        (chunk) => {
          assistantContent += chunk;
          setMessages((p) => {
            const last = p[p.length - 1];
            if (last?.id === aiId) {
              return p.map((m) => (m.id === aiId ? { ...m, content: assistantContent } : m));
            }
            return [...p, { id: aiId, role: "assistant", content: assistantContent }];
          });
        },
        () => {
          setIsLoading(false);
          if (assistantContent.trim()) {
            saveCurrentSession(
              [...nextWithUser, { id: aiId, role: "assistant", content: assistantContent }],
              sid
            );
          }
        },
        (err) => {
          toast.error(err);
          setIsLoading(false);
        }
      );
    } catch {
      toast.error("Failed to connect to CEBA AI");
      setIsLoading(false);
    }
  };

  const deleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persistSessions(userId, next);
      return next;
    });
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <div className="flex h-full bg-background/40 relative overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/70 bg-card/70 backdrop-blur-sm gap-2 relative z-20">
          <div className="flex items-center gap-2 min-w-0">
            <div ref={historyDropdownRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={historyOpen}
                aria-haspopup="menu"
                onClick={() => setHistoryOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border/70 hover:bg-muted transition-colors shrink-0"
                title="Toggle chat history"
              >
                <History className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden sm:inline">History</span>
                {sessions.length > 0 && (
                  <span className="text-[10px] font-bold px-1.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {sessions.length}
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${historyOpen ? "rotate-180" : ""}`} />
              </button>

              {/* In-container Session History Dropdown */}
              {historyOpen && (
                <div
                  role="menu"
                  aria-label="CEBA AI Chat History"
                  className="absolute left-0 top-full mt-2 z-40 w-72 sm:w-80 max-w-[calc(100vw-2rem)] max-h-[min(26rem,65vh)] rounded-2xl border border-border bg-card shadow-xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between bg-muted/30">
                    <div className="flex items-center gap-2">
                      <History className="w-3.5 h-3.5 text-amber-500" />
                      <span className="text-xs font-bold text-foreground">Chat History ({sessions.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(false)}
                      className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
                      aria-label="Close history"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto custom-scroll p-2 space-y-1">
                    {sessions.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-8 px-3">
                        Your saved CEBA AI sessions will appear here.
                      </p>
                    ) : (
                      sessions.map((s) => (
                        <div
                          key={s.id}
                          className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                            activeSessionId === s.id
                              ? "bg-amber-500/15 text-foreground font-semibold border border-amber-500/30"
                              : "hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                          }`}
                          onClick={() => {
                            setActiveSessionId(s.id);
                            setMessages(s.messages);
                            setHistoryOpen(false);
                          }}
                        >
                          <div className="flex-1 min-w-0">
                            <p className="truncate">{s.title}</p>
                            <p className="text-[10px] text-muted-foreground/80">
                              {new Date(s.updatedAt).toLocaleDateString()} · {s.messages.length} msgs
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteSession(s.id);
                            }}
                            className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded hover:text-red-500 transition-opacity"
                            title="Delete session"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-bold text-foreground truncate">CEBA AI</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {userId && (
              <button
                type="button"
                onClick={() => void handleRunDailyBrief()}
                disabled={runningBrief || isLoading}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
                title="Generate today's weather, wind & hive brief and post to Notifications"
              >
                {runningBrief ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Run Apiary Update</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveSessionId(null);
                  setMessages([]);
                }}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border/70 hover:bg-muted transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6 space-y-5">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center min-h-full text-center py-6 max-w-3xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 shadow-lg shadow-amber-500/20 flex items-center justify-center text-2xl mb-4">
                🐝
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] font-semibold text-amber-700 dark:text-amber-300 mb-3">
                <Sparkles className="w-3 h-3" />
                CEBA AI • Apiary Co-Pilot &amp; Bee Intelligence
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight mb-2">
                Ask CEBA AI Anything About Your Apiary
              </h2>
              <p className="text-muted-foreground max-w-xl mb-7 text-xs sm:text-sm leading-relaxed">
                Daily weather &amp; wind briefings, WOAH/IPM disease protocols, Codex &amp; KEBS honey grading tables, pollination stocking rates, and direct links to every BeeYield tool.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.prompt}
                    type="button"
                    onClick={() => void send(s.prompt)}
                    className="group p-3.5 rounded-xl border border-border/80 bg-card hover:border-amber-500/50 hover:bg-amber-500/5 transition-all shadow-xs"
                  >
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                      {s.category}
                    </span>
                    <span className="block text-xs text-foreground/85 group-hover:text-foreground leading-snug">
                      {s.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 max-w-4xl mx-auto ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-sm shadow-sm mt-0.5">
                  🐝
                </div>
              )}
              <div
                className={`group relative rounded-2xl px-4 py-3.5 shadow-xs ${
                  msg.role === "user"
                    ? "max-w-[82%] bg-emerald-600 text-white text-sm leading-relaxed"
                    : "flex-1 max-w-[92%] bg-card border border-border/80 text-foreground"
                }`}
              >
                {msg.role === "assistant" ? (
                  <>
                    <MarkdownRenderer content={msg.content} />
                    <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => void copyMessage(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-md hover:bg-muted transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
              {msg.role === "user" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-xl bg-muted border border-border flex items-center justify-center mt-0.5">
                  <User className="w-4 h-4 text-muted-foreground" />
                </div>
              )}
            </div>
          ))}

          {isLoading && messages[messages.length - 1]?.role === "user" && (
            <div className="flex gap-3 max-w-4xl mx-auto justify-start">
              <div className="flex-shrink-0 w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-sm shadow-sm">
                🐝
              </div>
              <div className="bg-card border border-border/80 rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                <span>CEBA AI is analyzing...</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="border-t border-border/80 bg-card/80 backdrop-blur-sm p-3.5 sm:p-4">
          <div className="max-w-4xl mx-auto">
            {messages.length > 0 && (
              <div className="flex gap-1.5 flex-wrap mb-2.5">
                {SUGGESTIONS.slice(0, 3).map((s) => (
                  <button
                    key={s.category}
                    type="button"
                    onClick={() => void send(s.prompt)}
                    className="text-[11px] px-2.5 py-1 rounded-full border border-border/80 bg-background hover:border-amber-500/50 hover:bg-amber-500/5 text-muted-foreground hover:text-foreground transition-all"
                  >
                    {s.category}
                  </button>
                ))}
              </div>
            )}
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask CEBA AI about your hives, weather, BeeYield pages, Varroa IPM, or honey grading..."
                className="flex-1 bg-background border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/15 transition-all"
                disabled={isLoading}
              />
              <Button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 shadow-sm"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
