import { streamBeeGpt } from "@/lib/beegpt-stream";
import { useState, useRef, useEffect } from "react";
import { Send, Loader2, User, Sparkles, Copy, Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import MarkdownRenderer from "./MarkdownRenderer";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const SUGGESTIONS = [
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
  {
    category: "Colony Feeding",
    prompt: "Explain 1:1 vs 2:1 sugar syrup feeding ratios, pollen patties, and robbing prevention with a seasonal schedule table.",
  },
  {
    category: "Diagnostics",
    prompt: "Build a diagnostic symptom-and-action table for AFB, EFB, Nosema, Chalkbrood, Small Hive Beetle, and Wax Moth.",
  },
];

async function streamBeeGPT(
  messages: { role: string; content: string }[],
  onDelta: (text: string) => void,
  onDone: () => void,
  onError: (err: string) => void
) {
  try {
    const userPrompt = messages[messages.length - 1]?.content || "Ceba AI assistance";
    await streamBeeGpt(userPrompt, onDelta, { history: messages.slice(0, -1) as any });
    onDone();
  } catch (err: any) {
    onError(err?.message || "Ceba AI is momentarily busy. Please try again.");
  }
}

export default function BeeChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messageSeq = useRef(0);
  const nextMessageId = () => `m_${++messageSeq.current}`;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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

  const send = async (text: string) => {
    if (!text.trim() || isLoading) return;
    const userMsg: Message = { id: nextMessageId(), role: "user", content: text.trim() };
    setMessages((p) => [...p, userMsg]);
    setInput("");
    setIsLoading(true);

    const history = [...messages, userMsg].map((m) => ({ role: m.role, content: m.content }));
    let assistantContent = "";

    try {
      await streamBeeGPT(
        history,
        (chunk) => {
          assistantContent += chunk;
          setMessages((p) => {
            const last = p[p.length - 1];
            if (last?.role === "assistant") {
              return p.map((m, i) => (i === p.length - 1 ? { ...m, content: assistantContent } : m));
            }
            return [...p, { id: nextMessageId(), role: "assistant", content: assistantContent }];
          });
        },
        () => setIsLoading(false),
        (err) => {
          toast.error(err);
          setIsLoading(false);
        }
      );
    } catch {
      toast.error("Failed to connect to Ceba AI");
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <div className="flex flex-col h-full bg-background/40">
      {/* Header bar when conversation is active */}
      {messages.length > 0 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/70 bg-card/70 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-bold text-foreground">CEBA AI</span>
            <span className="text-[11px] text-muted-foreground hidden sm:inline">
              Apiculture, Pathology, Pollination & Honey Science
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMessages([])}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-lg border border-border/70 hover:bg-muted transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            New Chat
          </button>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6 space-y-5">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center min-h-full text-center py-6 max-w-3xl mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 shadow-lg shadow-amber-500/20 flex items-center justify-center text-2xl mb-4">
              🐝
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] font-semibold text-amber-700 dark:text-amber-300 mb-3">
              <Sparkles className="w-3 h-3" />
              CEBA AI • Apiculture & Pollination Intelligence
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight mb-2">
              Ask CEBA AI Anything About Beekeeping
            </h2>
            <p className="text-muted-foreground max-w-xl mb-7 text-xs sm:text-sm leading-relaxed">
              Structured tables, WOAH/IPM disease protocols, Codex &amp; KEBS honey grading, crop pollination stocking rates, and hive management tailored to your apiary.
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
              placeholder="Ask CEBA AI about Varroa IPM, honey grading, pollination rates, hive management..."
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
  );
}
