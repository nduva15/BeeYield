import { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  Sparkles,
  Square,
  Trash2,
  ShieldCheck,
  Lock,
  ThumbsUp,
  ThumbsDown,
  LogIn,
  Globe,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import {
  streamShopCebaChat,
  submitShopCebaFeedback,
  fetchShopCebaContext,
  type ShopCebaLanguage,
  type ShopCebaMessage,
} from "@/services/shopCebaService";

export interface ShopCebaAssistantProps {
  accessToken?: string | null;
  isAuthenticated: boolean;
  customerName?: string | null;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  onRequireSignIn?: () => void;
  compact?: boolean;
}

interface ChatMessage extends ShopCebaMessage {
  id: string;
  insightId?: string | null;
  intent?: string | null;
  financialBlocked?: boolean;
  error?: boolean;
  feedback?: "up" | "down" | null;
  feedbackSubmitting?: boolean;
}

const QUICK_ACTIONS: Record<ShopCebaLanguage, string[]> = {
  en: [
    "Track my latest order",
    "Check payment status",
    "Delivery timelines",
    "M-Pesa / Card help",
  ],
  sw: [
    "Fuatilia oda yangu ya mwisho",
    "Angalia hali ya malipo",
    "Muda wa usafirishaji",
    "Msaada wa M-Pesa / Kadi",
  ],
};

function makeId(prefix = "msg"): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ShopCebaAssistant({
  accessToken,
  isAuthenticated,
  customerName,
  initialPrompt,
  onInitialPromptConsumed,
  onRequireSignIn,
  compact = false,
}: ShopCebaAssistantProps) {
  const [language, setLanguage] = useState<ShopCebaLanguage>("en");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [ordersCount, setOrdersCount] = useState<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastConsumedPromptRef = useRef<string | null>(null);

  // Clean up any in-flight stream on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Load lightweight customer context count when authenticated
  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !accessToken) {
      setOrdersCount(null);
      return;
    }
    fetchShopCebaContext(accessToken)
      .then((ctx) => {
        if (!active || !ctx) return;
        if (typeof ctx.orders_count === "number") {
          setOrdersCount(ctx.orders_count);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, accessToken]);

  // Auto-scroll to bottom on new messages / streaming chunks
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
  }, []);

  const handleClearChat = useCallback(() => {
    handleStop();
    setMessages([]);
    setInput("");
  }, [handleStop]);

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt || isStreaming) return;

      const userMsg: ChatMessage = {
        id: makeId("user"),
        role: "user",
        content: prompt,
      };
      const assistantMsgId = makeId("asst");
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
      };

      const historyPayload: ShopCebaMessage[] = [
        ...messages
          .filter((m) => !m.error && m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: prompt },
      ];

      setInput("");
      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        await streamShopCebaChat({
          messages: historyPayload,
          accessToken: isAuthenticated ? accessToken : null,
          language,
          signal: controller.signal,
          onMeta: (meta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      insightId: meta.insightId ?? m.insightId,
                      intent: meta.intent ?? m.intent,
                      financialBlocked:
                        meta.financialBlocked ?? m.financialBlocked,
                    }
                  : m
              )
            );
          },
          onDelta: (chunk) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + chunk }
                  : m
              )
            );
          },
        });
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId && !m.content.trim()
                ? {
                    ...m,
                    content:
                      language === "sw"
                        ? "_Jibu limesimamishwa._"
                        : "_Response stopped._",
                  }
                : m
            )
          );
        } else {
          const fallbackMessage =
            err?.message ||
            (language === "sw"
              ? "Samahani, CEBA AI haipatikani kwa sasa. Tafadhali jaribu tena baadaye."
              : "Sorry, CEBA AI is temporarily unavailable. Please try again in a moment.");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, content: fallbackMessage, error: true }
                : m
            )
          );
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [accessToken, isAuthenticated, isStreaming, language, messages]
  );

  // Consume contextual initialPrompt (e.g., from "Ask CEBA about this order")
  useEffect(() => {
    const trimmed = initialPrompt?.trim();
    if (!trimmed) {
      lastConsumedPromptRef.current = null;
      return;
    }
    if (lastConsumedPromptRef.current === trimmed || isStreaming) return;
    lastConsumedPromptRef.current = trimmed;
    onInitialPromptConsumed?.();
    void sendPrompt(trimmed);
  }, [initialPrompt, isStreaming, onInitialPromptConsumed, sendPrompt]);

  const handleFeedback = useCallback(
    async (messageId: string, rating: "up" | "down") => {
      const target = messages.find((m) => m.id === messageId);
      if (!target || target.feedback || target.feedbackSubmitting) return;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, feedbackSubmitting: true } : m
        )
      );

      try {
        if (target.insightId) {
          await submitShopCebaFeedback({
            insightId: target.insightId,
            rating,
            accessToken: isAuthenticated ? accessToken : null,
          });
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, feedback: rating, feedbackSubmitting: false }
              : m
          )
        );
      } catch {
        // Still record visual state gracefully if feedback endpoint is temporarily unreachable
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, feedback: rating, feedbackSubmitting: false }
              : m
          )
        );
      }
    },
    [accessToken, isAuthenticated, messages]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isStreaming) {
        void sendPrompt(input);
      }
    }
  };

  const quickActions = QUICK_ACTIONS[language];
  const firstName = customerName?.trim().split(/\s+/)[0] || null;

  return (
    <div
      className={cn(
        "flex flex-col bg-card border border-border rounded-2xl overflow-hidden shadow-sm",
        compact ? "h-full rounded-none border-0 shadow-none" : "min-h-[600px] h-[calc(100vh-260px)] max-h-[820px]"
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "border-b border-border bg-gradient-to-r from-amber-500/10 via-background to-emerald-500/10 shrink-0",
          compact ? "px-4 py-3 pr-10" : "px-5 py-4"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-foreground truncate">
                CEBA AI Shop Assistant
              </h3>
              <p className="text-[11px] text-muted-foreground truncate">
                {language === "sw"
                  ? "Msaidizi wako wa oda, ufuatiliaji na malipo"
                  : "Your personal orders, tracking & payment guide"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* EN / SW Language Toggle */}
            <div
              className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-[11px] font-bold"
              role="group"
              aria-label="Assistant language"
            >
              <Globe className="w-3 h-3 text-muted-foreground mx-1 hidden sm:block" />
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={cn(
                  "px-2 py-0.5 rounded-md transition-colors cursor-pointer",
                  language === "en"
                    ? "bg-amber-500 text-black shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage("sw")}
                className={cn(
                  "px-2 py-0.5 rounded-md transition-colors cursor-pointer",
                  language === "sw"
                    ? "bg-amber-500 text-black shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                SW
              </button>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title={language === "sw" ? "Futa mazungumzo" : "Clear chat"}
                aria-label="Clear chat"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Privacy Badge */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {isAuthenticated ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                Private to your account — only your orders, tracking &amp; payments
              </span>
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/25">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Guest mode — sign in to view your orders &amp; tracking</span>
              </span>
              {onRequireSignIn && (
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-black transition-colors cursor-pointer"
                >
                  <LogIn className="w-3 h-3" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          )}
          {isAuthenticated && typeof ordersCount === "number" && (
            <span className="text-[11px] font-mono text-muted-foreground">
              {ordersCount} {ordersCount === 1 ? "order" : "orders"} in scope
            </span>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-2 py-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h4 className="font-display text-base font-bold text-foreground">
                {language === "sw"
                  ? `Karibu${firstName ? `, ${firstName}` : ""}! Nikusaidie vipi leo?`
                  : `Hi${firstName ? `, ${firstName}` : ""}! How can I help with your order?`}
              </h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {language === "sw"
                  ? "CEBA AI inakusaidia na oda zako binafsi, ufuatiliaji wa usafirishaji, malipo (M-Pesa / kadi) na bidhaa za asali. Haionyeshi taarifa za kifedha za kampuni."
                  : "CEBA AI helps with your personal orders, delivery tracking, payments, and honey products. It does not display company financials."}
              </p>
            </div>

            {/* Quick-action chips */}
            <div className="flex flex-wrap justify-center gap-2 max-w-lg pt-1">
              {quickActions.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendPrompt(chip)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium border border-border bg-muted/40 hover:bg-amber-500/10 hover:border-amber-500/40 hover:text-amber-800 dark:hover:text-amber-300 text-foreground transition-colors cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const isEmptyStreaming =
                !isUser && !msg.content && isStreaming;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-1",
                    isUser ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "rounded-2xl px-3.5 py-2.5 text-sm shadow-xs",
                      compact ? "max-w-[92%]" : "max-w-[85%] sm:max-w-[78%]",
                      isUser
                        ? "bg-amber-500 text-stone-950 font-medium rounded-br-md"
                        : msg.error
                          ? "bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 rounded-bl-md"
                          : "bg-muted/50 border border-border text-foreground rounded-bl-md"
                    )}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap break-words leading-relaxed text-[13.5px]">
                        {msg.content}
                      </p>
                    ) : isEmptyStreaming ? (
                      <div className="flex items-center gap-1.5 py-1 px-1 text-muted-foreground">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                        <span className="text-[11px] ml-1">
                          {language === "sw" ? "Inafikiri..." : "Checking your shop data..."}
                        </span>
                      </div>
                    ) : msg.error ? (
                      <div className="flex items-start gap-2 text-xs leading-relaxed">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{msg.content}</span>
                      </div>
                    ) : (
                      <MarkdownRenderer content={msg.content} />
                    )}
                  </div>

                  {/* Scope guard badge if server blocked a financial question */}
                  {!isUser && msg.financialBlocked && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] text-amber-700 dark:text-amber-400 px-1.5">
                      <Lock className="w-3 h-3" />
                      Company financials are restricted in Shop CEBA AI.
                    </span>
                  )}

                  {/* Feedback buttons for completed assistant messages */}
                  {!isUser && msg.content && !msg.error && !isStreaming && (
                    <div className="flex items-center gap-1.5 px-1">
                      {msg.feedback ? (
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                          Thanks for helping improve CEBA AI
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={msg.feedbackSubmitting}
                            onClick={() => void handleFeedback(msg.id, "up")}
                            className="p-1 rounded-md text-muted-foreground hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50 cursor-pointer"
                            title="Helpful"
                            aria-label="Thumbs up"
                          >
                            {msg.feedbackSubmitting ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ThumbsUp className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={msg.feedbackSubmitting}
                            onClick={() => void handleFeedback(msg.id, "down")}
                            className="p-1 rounded-md text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors disabled:opacity-50 cursor-pointer"
                            title="Needs improvement"
                            aria-label="Thumbs down"
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Quick chips strip when conversation is active */}
      {messages.length > 0 && !compact && (
        <div className="px-4 py-2 border-t border-border/60 bg-muted/20 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {quickActions.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isStreaming}
              onClick={() => void sendPrompt(chip)}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border border-border bg-background hover:bg-amber-500/10 hover:border-amber-500/40 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Input Composer */}
      <div className="p-3 border-t border-border bg-background shrink-0 space-y-2">
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            placeholder={
              language === "sw"
                ? "Uliza kuhusu oda yako, usafirishaji au malipo..."
                : "Ask about your order, tracking, or payment..."
            }
            className="flex-1 resize-none max-h-28 min-h-[40px] rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-amber-500/70 focus:ring-1 focus:ring-amber-500/30 transition-all disabled:opacity-60"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={handleStop}
              className="h-10 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors shrink-0 cursor-pointer"
              title="Stop generating"
              aria-label="Stop generating"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendPrompt(input)}
              disabled={!input.trim()}
              className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-muted disabled:text-muted-foreground text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
              title="Send message"
              aria-label="Send message"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </div>

        <p className="text-[10.5px] text-muted-foreground text-center leading-tight">
          {language === "sw"
            ? "Inashughulikia oda, ufuatiliaji, malipo na bidhaa za asali pekee (haionyeshi fedha za kampuni)."
            : "Scoped to personal orders, delivery tracking, payments & honey products (no company financials)."}
        </p>
      </div>
    </div>
  );
}
