import React, { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Bug,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Mail,
  MessageSquare,
  Package,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import ShadowModeReviewPanel from "@/components/admin/ShadowModeReviewPanel";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield, supabaseCEBA } from "@/lib/supabase";
import {
  DEFAULT_ADMIN_DIGEST_EMAILS,
  buildAdminDailyDigestHtml,
  computeAdminLivePulse,
  getAdminDigestPreference,
  saveAdminDigestPreference,
  sendAdminDailyDigestEmail,
  synthesizeAdminCebaReply,
} from "@/services/adminCebaService";

async function resolveAdminAuthSession(): Promise<{ token: string; email: string }> {
  for (const client of [supabaseCEBA, supabaseBeeYield, supabase]) {
    try {
      const sessionResp = await (client as any)?.auth?.getSession?.();
      const session = sessionResp?.data?.session;
      if (session?.access_token) {
        return {
          token: String(session.access_token),
          email: String(session.user?.email || ""),
        };
      }
    } catch {
      // try next client
    }
  }
  return { token: "", email: "" };
}

interface AdminCebaAITabProps {
  orders: any[];
  contacts: any[];
  subscribers: any[];
  pollinationRequests: any[];
  onNavigateTab: (tab: string) => void;
}

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
};

const QUICK_PROMPTS = [
  "Generate today's executive daily digest",
  "Summarize new & pending orders",
  "Triage new contacts & inquiries",
  "Show new newsletter signups",
];

export const AdminCebaAITab: React.FC<AdminCebaAITabProps> = ({
  orders,
  contacts,
  subscribers,
  pollinationRequests,
  onNavigateTab,
}) => {
  const pulse = useMemo(
    () =>
      computeAdminLivePulse({
        orders,
        contacts,
        subscribers,
        pollinationRequests,
      }),
    [orders, contacts, subscribers, pollinationRequests]
  );

  const [pref, setPref] = useState(() => getAdminDigestPreference());
  const [customEmail, setCustomEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"operations" | "shadow_mode">("operations");
  const [adminToken, setAdminToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void resolveAdminAuthSession().then(({ token }) => {
      if (!cancelled) setAdminToken(token || null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      content: buildAdminDailyDigestHtml(
        computeAdminLivePulse({ orders, contacts, subscribers, pollinationRequests })
      ).markdown,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? input).trim();
    if (!q || thinking) return;
    if (!promptText) setInput("");

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: q,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setThinking(true);

    const deterministicReply = synthesizeAdminCebaReply(q, pulse);
    try {
      const { token, email: adminEmail } = await resolveAdminAuthSession();
      const adminPulseMarkdown = buildAdminDailyDigestHtml(pulse).markdown;
      const priorTurns = messages
        .filter((m) => m.id !== "welcome" && (m.role === "user" || m.role === "assistant"))
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const resp = await fetch("/api/public/beegpt", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [...priorTurns, { role: "user", content: q }],
          promptVariant: "admin_ops",
          telemetryContext: {
            adminPulse: adminPulseMarkdown,
            user: {
              isGuest: false,
              email: adminEmail || undefined,
            },
          },
        }),
      });

      if (resp.ok && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let acc = "";
        let done = false;
        const aId = `a_${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: aId,
            role: "assistant",
            content: "",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
        while (!done) {
          const { done: rd, value } = await reader.read();
          if (rd) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) !== -1) {
            let line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (!line.startsWith("data: ")) continue;
            const j = line.slice(6).trim();
            if (j === "[DONE]") {
              done = true;
              break;
            }
            try {
              const parsed = JSON.parse(j);
              const chunk = parsed.choices?.[0]?.delta?.content;
              if (chunk) {
                acc += chunk;
                setMessages((prev) =>
                  prev.map((m) => (m.id === aId ? { ...m, content: acc } : m))
                );
              }
            } catch {
              // partial chunk
            }
          }
        }
        if (!acc.trim()) {
          setMessages((prev) =>
            prev.map((m) => (m.id === aId ? { ...m, content: deterministicReply } : m))
          );
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: "assistant",
            content: deterministicReply,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          content: deterministicReply,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const toggleRecipient = (email: string) => {
    const exists = pref.recipients.includes(email);
    const nextList = exists
      ? pref.recipients.filter((e) => e !== email)
      : [...pref.recipients, email];
    const updated = saveAdminDigestPreference({
      recipients: nextList.length > 0 ? nextList : [...DEFAULT_ADMIN_DIGEST_EMAILS],
    });
    setPref(updated);
  };

  const addCustomRecipient = () => {
    const trimmed = customEmail.trim().toLowerCase();
    if (!trimmed || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(trimmed)) {
      toast.error("Enter a valid email address");
      return;
    }
    if (!pref.recipients.includes(trimmed)) {
      const updated = saveAdminDigestPreference({
        recipients: [...pref.recipients, trimmed],
      });
      setPref(updated);
    }
    setCustomEmail("");
    toast.success(`Added ${trimmed} to daily digest recipients`);
  };

  const handleSendDigestNow = async () => {
    setSendingEmail(true);
    const res = await sendAdminDailyDigestEmail({
      pulse,
      recipients: pref.recipients,
    });
    setSendingEmail(false);
    setPref(getAdminDigestPreference());
    if (res.ok) {
      toast.success(res.message);
    } else {
      toast.warning(`${res.message} — you can copy or open it via email below.`);
    }
  };

  const handleCopyDigest = () => {
    const { markdown } = buildAdminDailyDigestHtml(pulse);
    navigator.clipboard?.writeText(markdown);
    toast.success("Daily executive digest copied to clipboard");
  };

  const handleMailtoFallback = () => {
    const { subject, markdown } = buildAdminDailyDigestHtml(pulse);
    const to = pref.recipients.join(",");
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(markdown)}`;
  };

  return (
    <div className="space-y-6">
      {/* Sub-tab Switcher: Operations & Digest vs PRD-16 Shadow Mode Control Plane */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/80 bg-muted/40">
        <button
          type="button"
          onClick={() => setActiveSubTab("operations")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeSubTab === "operations"
              ? "bg-white dark:bg-card text-foreground shadow-xs border border-border/70"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#1B9157]" />
          Ceba Operations &amp; Digest
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSubTab("shadow_mode");
            void resolveAdminAuthSession().then(({ token }) => setAdminToken(token || null));
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeSubTab === "shadow_mode"
              ? "bg-white dark:bg-card text-foreground shadow-xs border border-border/70"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
          PRD-16 Shadow Mode Control Plane
        </button>
      </div>

      {activeSubTab === "shadow_mode" && (
        <ShadowModeReviewPanel adminToken={adminToken} />
      )}

      <div className={activeSubTab === "operations" ? "space-y-6" : "hidden"}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/80 bg-white dark:bg-card p-5 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-[#1B9157] shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              Ceba AI · Admin Operations Copilot
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Live triage for new orders, contact inquiries, newsletter signups &amp; automated daily emails to timothy@beeyield.com and info@beeyield.com
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSendDigestNow}
          disabled={sendingEmail}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
        >
          {sendingEmail ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Mail className="w-4 h-4" />
          )}
          Send Daily Digest Email Now
        </button>
      </div>

      {/* Live 4-Card Admin Operations Pulse */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab("orders")}
          className="text-left rounded-2xl border border-border/80 bg-white dark:bg-card p-4 hover:border-amber-400 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>New Orders (24h)</span>
            <Package className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-foreground tabular-nums mt-1.5">
            {pulse.orders24h.length}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {pulse.pendingOrders.length} pending · KES {pulse.orders24hRevenueKes.toLocaleString()}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("contact")}
          className="text-left rounded-2xl border border-border/80 bg-white dark:bg-card p-4 hover:border-[#1B9157]/60 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>New Contacts (24h)</span>
            <MessageSquare className="w-4 h-4 text-[#1B9157]" />
          </div>
          <div className="text-2xl font-bold text-foreground tabular-nums mt-1.5">
            {pulse.contacts24h.length}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {pulse.openContacts.length} open / {pulse.totalContactsCount} total
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("newsletter")}
          className="text-left rounded-2xl border border-border/80 bg-white dark:bg-card p-4 hover:border-sky-400 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Newsletter Signups (24h)</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-foreground tabular-nums mt-1.5">
            {pulse.subscribers24h.length}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {pulse.totalSubscribersCount} total subscribers
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("pollination")}
          className="text-left rounded-2xl border border-border/80 bg-white dark:bg-card p-4 hover:border-[#1B9157]/60 transition-all shadow-xs cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>Pollination Leads (24h)</span>
            <Bug className="w-4 h-4 text-[#1B9157]" />
          </div>
          <div className="text-2xl font-bold text-foreground tabular-nums mt-1.5">
            {pulse.pollination24h.length}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {pulse.pendingPollination.length} pending / {pulse.totalPollinationCount} total
          </div>
        </button>
      </div>

      {/* Main Split: Ceba AI Copilot Chat + Daily Email Scheduler */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Ceba AI Admin Chat */}
        <div className="lg:col-span-8 rounded-2xl border border-border/80 bg-white dark:bg-card flex flex-col overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F3] dark:bg-muted/30">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Bot className="w-4 h-4 text-[#1B9157]" />
              Ceba AI Admin Assistant
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => handleAsk(qp)}
                  className="px-2.5 py-1 rounded-full border border-border bg-white dark:bg-background hover:border-[#1B9157]/50 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 space-y-4 max-h-[440px] overflow-y-auto custom-scrollbar">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#1B9157] text-white whitespace-pre-wrap shadow-xs"
                      : "bg-[#FAF8F3] dark:bg-muted/50 border border-border text-foreground"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <MarkdownRenderer content={m.content} />
                  ) : (
                    <div>{m.content}</div>
                  )}
                  <div
                    className={`text-[10px] mt-1.5 ${
                      m.role === "user" ? "text-emerald-100" : "text-muted-foreground"
                    }`}
                  >
                    {m.role === "user" ? "Admin" : "Ceba AI"} · {m.timestamp}
                  </div>
                </div>
              </div>
            ))}
            {thinking && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B9157]" />
                Ceba AI is analyzing live Admin Portal records...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="p-3 border-t border-border flex items-center gap-2 bg-[#FAF8F3]/60 dark:bg-background/60"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Ceba AI about pending orders, new contacts, newsletter signups, or revenue..."
              className="flex-1 h-10 rounded-xl border border-border bg-white dark:bg-background px-3.5 text-xs text-foreground outline-none focus:border-[#1B9157]"
            />
            <button
              type="submit"
              disabled={thinking || !input.trim()}
              className="h-10 px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>

        {/* Right: Daily Email Digest Controls */}
        <div className="lg:col-span-4 rounded-2xl border border-border/80 bg-white dark:bg-card p-5 space-y-4 shadow-xs h-fit">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Mail className="w-4 h-4 text-amber-500" />
              Daily Admin Email Digest
            </h3>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={pref.enabled}
                onChange={(e) => {
                  const updated = saveAdminDigestPreference({ enabled: e.target.checked });
                  setPref(updated);
                  toast.success(
                    e.target.checked
                      ? "Daily Ceba AI admin email enabled"
                      : "Daily Ceba AI admin email paused"
                  );
                }}
                className="accent-emerald-600"
              />
              <span>Auto-send</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <Clock className="w-3 h-3" /> Daily Dispatch Time (EAT)
            </label>
            <input
              type="time"
              value={pref.sendTimeEat}
              onChange={(e) => setPref(saveAdminDigestPreference({ sendTimeEat: e.target.value }))}
              className="w-full h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
            />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-muted-foreground">
              Verified BeeYield Recipients
            </p>
            {Array.from(new Set([...DEFAULT_ADMIN_DIGEST_EMAILS, ...pref.recipients])).map(
              (email) => (
                <label
                  key={email}
                  className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs cursor-pointer"
                >
                  <span className="font-medium text-foreground">{email}</span>
                  <input
                    type="checkbox"
                    checked={pref.recipients.includes(email)}
                    onChange={() => toggleRecipient(email)}
                    className="accent-emerald-600"
                  />
                </label>
              )
            )}
            <div className="flex gap-1.5 pt-1">
              <input
                type="email"
                value={customEmail}
                onChange={(e) => setCustomEmail(e.target.value)}
                placeholder="Add another admin email..."
                className="flex-1 h-8 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <button
                type="button"
                onClick={addCustomRecipient}
                className="px-3 h-8 rounded-lg border border-border bg-muted hover:bg-muted/80 text-xs font-semibold"
              >
                Add
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-[11px] text-muted-foreground space-y-1">
            <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Included Automatically Every Day
            </div>
            <p>
              New &amp; pending Shop orders, new Contact messages, new Newsletter signups, and
              Pollination requests.
            </p>
            {pref.lastSentAt && (
              <p className="text-[10px] font-mono pt-1">
                Last sent: {new Date(pref.lastSentAt).toLocaleString()}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyDigest}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Digest
            </button>
            <button
              type="button"
              onClick={handleMailtoFallback}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold"
            >
              <Mail className="w-3.5 h-3.5" />
              Open in Mail
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

export default AdminCebaAITab;
