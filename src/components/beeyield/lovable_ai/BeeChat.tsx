import { streamBeeGpt, type CebaLanguage } from "@/lib/beegpt-stream";
import { compressPhotoForCeba, speakCebaText, stopCebaSpeech } from "@/lib/ceba-image-utils";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Send,
  Loader2,
  User,
  Sparkles,
  Copy,
  Check,
  RotateCcw,
  History,
  Trash2,
  BellRing,
  X,
  ChevronDown,
  Languages,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Camera,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { runCebaDailyBriefing } from "@/services/cebaDailyBriefingService";
import MarkdownRenderer from "./MarkdownRenderer";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  imagePreview?: string;
};

type ChatSession = {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
};

const SUGGESTIONS_BY_LANG: Record<CebaLanguage, { category: string; prompt: string }[]> = {
  en: [
    {
      category: "Treatment & Varroa IPM",
      prompt: "Suggest a honey-flow-safe treatment plan for Varroa, AFB/EFB, chalkbrood, SHB, and wax moth (with thresholds and temperature limits).",
    },
    {
      category: "Syrup & Dearth Feeding",
      prompt: "Give me a sugar syrup feeding guide (1:1 vs 2:1 weight ratios, HMF-safe mixing, dusk feeding to prevent robbing, and pollen patties).",
    },
    {
      category: "Frame & Comb Analysis",
      prompt: "Run a 6-point brood frame analysis (brood solidity, eggs/larvae, queen cells, honey/pollen arc, pests, plus treatment & syrup actions).",
    },
    {
      category: "East Africa • Absconding",
      prompt: "Why do East African honeybee colonies abscond in dryland heat (>38°C), and how do I stop it?",
    },
    {
      category: "East Africa Pollination",
      prompt: "Give me an East African pollination stocking-rate table (hives/acre, bloom timing, spray rules) for mango, avocado, macadamia, coffee, and sunflower.",
    },
    {
      category: "Apiary Co-Pilot",
      prompt: "Give me today's apiary, hive, weather, and wind operations checklist.",
    },
  ],
  sw: [
    {
      category: "Matibabu & Varroa IPM",
      prompt: "Pendekeza mpango salama wa matibabu ya Varroa, magonjwa ya kizazi (AFB/EFB, chalkbrood), SHB, na nondo wa nta bila kuchafua asali.",
    },
    {
      category: "Sharubati & Kulisha Nyuki",
      prompt: "Nipe mwongozo wa sharubati ya sukari (uwiano 1:1 dhidi ya 2:1, kuchanganya bila kuchemsha kwa usalama wa HMF, kulisha jioni kuzuia wizi, na protini).",
    },
    {
      category: "Uchambuzi wa Fremu & Sega",
      prompt: "Fanya uchambuzi wa hatua 6 wa fremu ya kizazi (uthabiti wa sega, mayai/lava, vyumba vya malkia, akiba ya asali/chavua, wadudu, matibabu na sharubati).",
    },
    {
      category: "Kuzuia Nyuki Kuhama",
      prompt: "Kwa nini nyuki wa Afrika Mashariki huhama mizinga wakati wa joto kali au kiangazi, na nifanyeje kuwazuia?",
    },
    {
      category: "Uchavushaji wa Mazao",
      prompt: "Nipe jedwali la uchavushaji (idadi ya mizinga kwa ekari, muda wa kuweka, na usalama wa dawa) kwa maembe, parachichi, makadamia, kahawa, na alizeti.",
    },
    {
      category: "Msaidizi wa Shamba",
      prompt: "Nipe orodha ya ukaguzi wa leo wa mizinga yangu, hali ya hewa, upepo, na hatua muhimu za kuchukua.",
    },
  ],
};

const UI_COPY: Record<
  CebaLanguage,
  {
    history: string;
    chatHistoryTitle: string;
    emptyHistory: string;
    runUpdate: string;
    newChat: string;
    badge: string;
    heroTitle: string;
    heroSubtitle: string;
    placeholder: string;
    analyzing: string;
    copy: string;
    copied: string;
    copiedToast: string;
    copyErrToast: string;
    signInBriefErr: string;
    briefSuccessToast: string;
    briefErrToast: string;
    connectErrToast: string;
  }
> = {
  en: {
    history: "History",
    chatHistoryTitle: "Chat History",
    emptyHistory: "Your saved CEBA AI sessions will appear here.",
    runUpdate: "Run Apiary Update",
    newChat: "New Chat",
    badge: "CEBA AI • East African Apiculture & Pollination Co-Pilot",
    heroTitle: "Ask CEBA AI Anything About Your Apiary",
    heroSubtitle:
      "Trained for East African apiculture: honey-flow-safe treatments, 1:1 & 2:1 syrup feeding, 6-point brood frame analysis (upload a comb photo), pollination, and live weather briefings.",
    placeholder: "Ask CEBA AI about treatments, syrup ratios, frame analysis (or attach a comb photo), pollination, or hives...",
    analyzing: "CEBA AI is analyzing...",
    copy: "Copy",
    copied: "Copied",
    copiedToast: "Copied response",
    copyErrToast: "Could not copy text",
    signInBriefErr: "Sign in to generate a personalized apiary & weather briefing.",
    briefSuccessToast: "Daily apiary & weather update posted to Notifications",
    briefErrToast: "Could not generate apiary update",
    connectErrToast: "Failed to connect to CEBA AI",
  },
  sw: {
    history: "Historia",
    chatHistoryTitle: "Historia ya Mazungumzo",
    emptyHistory: "Mazungumzo yako yaliyohifadhiwa na CEBA AI yataonekana hapa.",
    runUpdate: "Ripoti ya Leo",
    newChat: "Mazungumzo Mapya",
    badge: "CEBA AI • Msaidizi wa Ufugaji Nyuki na Uchavushaji Afrika Mashariki",
    heroTitle: "Muulize CEBA AI Chochote Kuhusu Nyuki na Shamba Lako",
    heroSubtitle:
      "Imeandaliwa kwa ufugaji nyuki wa Afrika Mashariki: matibabu salama, sharubati ya 1:1 na 2:1, uchambuzi wa fremu ya sega (piga picha), uchavushaji, na hali ya hewa.",
    placeholder: "Uliza CEBA AI kuhusu matibabu, sharubati ya sukari, uchambuzi wa fremu (au ambatanisha picha), uchavushaji, au mizinga...",
    analyzing: "CEBA AI inachambua...",
    copy: "Nakili",
    copied: "Imenakiliwa",
    copiedToast: "Jibu limenakiliwa",
    copyErrToast: "Imeshindikana kunakili maandishi",
    signInBriefErr: "Ingia kwenye akaunti yako ili kupata ripoti ya mizinga na hali ya hewa.",
    briefSuccessToast: "Ripoti ya leo ya mizinga na hali ya hewa imetumwa kwenye Arifa",
    briefErrToast: "Imeshindikana kutengeneza ripoti ya leo",
    connectErrToast: "Imeshindikana kuunganisha na CEBA AI",
  },
};

function langStorageKey(userId: string) {
  return `beeyield_ceba_lang_${userId || "guest"}`;
}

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
  language: CebaLanguage,
  onDelta: (text: string) => void,
  onDone: () => void,
  onError: (err: string) => void,
  image?: { dataUrl: string; mimeType: string } | null
) {
  try {
    const userPrompt = messages[messages.length - 1]?.content || "CEBA AI assistance";
    await streamBeeGpt(userPrompt, onDelta, {
      history: messages.slice(0, -1),
      language,
      imageBase64: image?.dataUrl,
      imageType: image?.mimeType,
    });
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
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [attachedPhoto, setAttachedPhoto] = useState<{ dataUrl: string; mimeType: string; sizeKb: number } | null>(null);
  const recognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<CebaLanguage>(() => {
    if (typeof window === "undefined") return "en";
    const saved = localStorage.getItem(langStorageKey(userId));
    return saved === "sw" ? "sw" : "en";
  });
  const historyDropdownRef = useRef<HTMLDivElement>(null);
  const copy = UI_COPY[lang];
  const suggestions = SUGGESTIONS_BY_LANG[lang];

  const handleSetLang = (nextLang: CebaLanguage) => {
    setLang(nextLang);
    try {
      localStorage.setItem(langStorageKey(userId), nextLang);
    } catch {
      // ignore storage errors
    }
  };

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
      toast.success(copy.copiedToast);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      toast.error(copy.copyErrToast);
    }
  };

  const handleRunDailyBrief = async () => {
    if (!userId) {
      toast.error(copy.signInBriefErr);
      return;
    }
    setRunningBrief(true);
    try {
      const brief = await runCebaDailyBriefing(userId, { force: true, farmerName });
      if (brief) {
        const userMsg: Message = {
          id: nextMessageId(),
          role: "user",
          content:
            lang === "sw"
              ? "Tengeneza ripoti yangu ya leo ya mizinga, hali ya hewa na upepo"
              : "Run my daily CEBA AI apiary, hive, weather & wind update",
        };
        const aiMsg: Message = { id: nextMessageId(), role: "assistant", content: brief.markdownReport };
        const nextMsgs = [...messages, userMsg, aiMsg];
        setMessages(nextMsgs);
        saveCurrentSession(nextMsgs, activeSessionId);
        toast.success(copy.briefSuccessToast);
      }
    } catch {
      toast.error(copy.briefErrToast);
    } finally {
      setRunningBrief(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCebaSpeech();
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error(
        lang === "sw"
          ? "Kivinjari hiki hakitumii sauti. Tumia Chrome au Edge."
          : "Voice input is not supported in this browser. Try Chrome or Edge."
      );
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = lang === "sw" ? "sw-KE" : "en-KE";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    rec.onerror = () => {
      setIsListening(false);
      toast.error(
        lang === "sw"
          ? "Imeshindikana kusikia sauti. Jaribu tena."
          : "Could not capture voice input. Please try again."
      );
    };
    rec.onresult = (event: any) => {
      const transcript = String(event?.results?.[0]?.[0]?.transcript || "").trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(lang === "sw" ? "Tafadhali chagua picha halali." : "Please select an image file.");
      return;
    }
    try {
      const compressed = await compressPhotoForCeba(file, 2048, 0.88);
      setAttachedPhoto({
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        sizeKb: compressed.sizeKb,
      });
    } catch {
      toast.error(lang === "sw" ? "Imeshindikana kusoma picha." : "Could not process photo.");
    }
  };

  const toggleSpeakMessage = (id: string, content: string) => {
    if (speakingId === id) {
      stopCebaSpeech();
      setSpeakingId(null);
      return;
    }
    const ok = speakCebaText(content, lang, () => setSpeakingId(null));
    if (ok) {
      setSpeakingId(id);
    } else {
      toast.error(lang === "sw" ? "Sauti haipatikani kwenye kifaa hiki." : "Speech playback is unavailable on this device.");
    }
  };

  const send = async (text: string) => {
    const trimmed = text.trim();
    if ((!trimmed && !attachedPhoto) || isLoading) return;
    const effectiveText =
      trimmed ||
      (lang === "sw"
        ? "Chambua picha hii ya mzinga/sega/maua: tambua dalili za magonjwa (Varroa, Foulbrood, Chalkbrood), wadudu (nondo wa nta, SHB, siafu), au hatua ya uchavushaji, kisha nipe hatua za kuchukua."
        : "Analyze this apiary/comb/bloom photo: diagnose any bee diseases (Varroa, AFB/EFB, Chalkbrood), pests (wax moth, SHB, siafu), comb readiness, or crop bloom pollination stage, and give a field action checklist.");

    const currentPhoto = attachedPhoto;
    const userMsg: Message = {
      id: nextMessageId(),
      role: "user",
      content: effectiveText,
      imagePreview: currentPhoto?.dataUrl,
    };
    const nextWithUser = [...messages, userMsg];
    const sid = saveCurrentSession(nextWithUser, activeSessionId);
    setMessages(nextWithUser);
    setInput("");
    setAttachedPhoto(null);
    setIsLoading(true);

    const history = nextWithUser.map((m) => ({ role: m.role, content: m.content }));
    let assistantContent = "";
    const aiId = nextMessageId();

    try {
      await streamBeeGPT(
        history,
        lang,
        (accumulated) => {
          assistantContent = accumulated;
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
            if (autoSpeak) {
              const ok = speakCebaText(assistantContent, lang, () => setSpeakingId(null));
              if (ok) setSpeakingId(aiId);
            }
          }
        },
        (err) => {
          toast.error(err);
          setIsLoading(false);
        },
        currentPhoto
      );
    } catch {
      toast.error(copy.connectErrToast);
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
                <span className="hidden sm:inline">{copy.history}</span>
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
                      <span className="text-xs font-bold text-foreground">{copy.chatHistoryTitle} ({sessions.length})</span>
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
                        {copy.emptyHistory}
                      </p>
                    ) : (
                      sessions.map((s) => (
                        <div
                          key={s.id}
                          className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-colors ${activeSessionId === s.id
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
            <div
              role="group"
              aria-label="CEBA AI Language"
              className="inline-flex items-center rounded-lg border border-border/70 bg-background p-0.5 text-[11px] font-semibold"
            >
              <Languages className="w-3 h-3 text-amber-500 mx-1.5 hidden sm:inline" />
              <button
                type="button"
                onClick={() => handleSetLang("en")}
                className={`px-2 py-1 rounded-md transition-colors ${lang === "en"
                    ? "bg-amber-500 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleSetLang("sw")}
                className={`px-2 py-1 rounded-md transition-colors ${lang === "sw"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                SW
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopCebaSpeech();
                setAutoSpeak((v) => !v);
              }}
              className={`inline-flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors ${autoSpeak
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300 font-semibold"
                  : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              title={
                lang === "sw"
                  ? "Soma majibu kwa sauti kiotomatiki (bila kutumia mikono)"
                  : "Hands-free auto-read answers aloud"
              }
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{lang === "sw" ? "Sauti" : "Voice"}</span>
            </button>
            {userId && (
              <button
                type="button"
                onClick={() => void handleRunDailyBrief()}
                disabled={runningBrief || isLoading}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
                title={copy.runUpdate}
              >
                {runningBrief ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copy.runUpdate}</span>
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
                <span className="hidden sm:inline">{copy.newChat}</span>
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
                {copy.badge}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight mb-2">
                {copy.heroTitle}
              </h2>
              <p className="text-muted-foreground max-w-xl mb-7 text-xs sm:text-sm leading-relaxed">
                {copy.heroSubtitle}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
                {suggestions.map((s) => (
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
                className={`group relative rounded-2xl px-4 py-3.5 shadow-xs ${msg.role === "user"
                    ? "max-w-[82%] bg-emerald-600 text-white text-sm leading-relaxed"
                    : "flex-1 max-w-[92%] bg-card border border-border/80 text-foreground"
                  }`}
              >
                {msg.role === "assistant" ? (
                  <>
                    <MarkdownRenderer content={msg.content} />
                    <div className="mt-3 pt-2 border-t border-border/40 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleSpeakMessage(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-md hover:bg-muted transition-colors"
                      >
                        {speakingId === msg.id ? (
                          <>
                            <VolumeX className="w-3 h-3 text-amber-500" />
                            {lang === "sw" ? "Simamisha" : "Stop"}
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            {lang === "sw" ? "Sikiliza" : "Listen"}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyMessage(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-md hover:bg-muted transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            {copy.copied}
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            {copy.copy}
                          </>
                        )}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    {msg.imagePreview && (
                      <img
                        src={msg.imagePreview}
                        alt="Uploaded apiary photo"
                        className="max-h-48 rounded-xl border border-white/20 object-cover"
                      />
                    )}
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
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
                <span>{copy.analyzing}</span>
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
                {suggestions.slice(0, 3).map((s) => (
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
            {attachedPhoto && (
              <div className="mb-2.5 inline-flex items-center gap-2.5 p-2 rounded-xl border border-amber-500/30 bg-amber-500/5">
                <img
                  src={attachedPhoto.dataUrl}
                  alt="Attached comb or crop photo"
                  className="w-12 h-12 rounded-lg object-cover border border-border"
                />
                <div className="text-xs">
                  <p className="font-semibold text-foreground">
                    {lang === "sw" ? "Picha iko tayari kwa uchambuzi" : "Photo ready for AI triage"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{attachedPhoto.sizeKb} KB · JPEG</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedPhoto(null)}
                  className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                  aria-label="Remove photo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {isListening && (
              <div className="mb-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                {lang === "sw" ? "Inasikiliza kwa Kiswahili (sw-KE)..." : "Listening in English (en-KE)..."}
              </div>
            )}
            <form onSubmit={handleSubmit} className="flex gap-2 items-center">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="p-3 rounded-xl border border-border bg-background hover:border-amber-500/50 hover:bg-amber-500/5 text-muted-foreground hover:text-foreground transition-all shrink-0"
                title={lang === "sw" ? "Piga au pakia picha ya sega, wadudu, au maua" : "Snap or upload comb, pest, or bloom photo"}
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleVoiceInput}
                disabled={isLoading}
                className={`p-3 rounded-xl border transition-all shrink-0 ${isListening
                    ? "bg-red-500 border-red-500 text-white animate-pulse"
                    : "border-border bg-background hover:border-amber-500/50 hover:bg-amber-500/5 text-muted-foreground hover:text-foreground"
                  }`}
                title={lang === "sw" ? "Ongea kwa Kiswahili (sw-KE)" : "Speak hands-free (en-KE / sw-KE)"}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={copy.placeholder}
                className="flex-1 bg-background border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/15 transition-all min-w-0"
                disabled={isLoading}
              />
              <Button
                type="submit"
                disabled={(!input.trim() && !attachedPhoto) || isLoading}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 shadow-sm shrink-0"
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
