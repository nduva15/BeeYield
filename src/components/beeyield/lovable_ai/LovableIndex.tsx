import { streamBeeGpt } from "@/lib/beegpt-stream";
import {
  getCebaTelemetryContext,
  buildCebaContextPrompt,
  compactCebaTelemetryContext,
  tryBuildDirectUserDataPointsReply,
  CebaTelemetryContext,
} from "@/lib/ceba-intelligence";
import { supabaseBeeYield, supabaseCEBA, supabaseShop } from "@/lib/supabase";
import { analyzeBlob } from "@/lib/bee-sound";
import { buildCebaAcousticSummary, type CebaBeeSoundReport } from "@/lib/bee-sound-ceba";
import { startTransition, useState, useRef, useEffect, useCallback, useMemo } from "react";
import { deferInputTask } from "@/lib/yieldToMain";
import {
  Send,
  Loader2,
  Image,
  Mic,
  MicOff,
  X,
  User,
  Sun,
  Moon,
  History,
  ChevronDown,
  Download,
  Bug,
  HeartPulse,
  BarChart3,
  Flower2,
  Calculator,
  Target,
  MapPin,
  Plane,
  Sprout,
  Menu,
  LogIn,
  LogOut,
  ClipboardList,
  AudioLines,
  Plug,
  LifeBuoy,
  Settings as SettingsIcon,
  Package,
  CheckSquare,
  Compass,
  Camera,
  Sparkles,
  MessageCircle,
} from "lucide-react";
import { toast } from "sonner";
import beeyieldLogo from "@/assets/Logo.png";
import { useTheme } from "@/hooks/use-theme";
import { useDeviceId } from "@/hooks/use-device-id";
import { useAuth as useLocalAuth } from "@/hooks/use-auth";
import { useAuth as useGlobalAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { useVoiceInput } from "@/hooks/use-voice-input";
import { supabase } from "@/integrations/supabase/client";
import {
  listCebaConversations,
  loadCebaMessages,
  createCebaConversation,
  saveCebaMessage,
  renameCebaConversation,
  deleteCebaConversation,
  clearAllCebaConversations,
  readCachedConversations,
  CEBA_HISTORY_UPDATED_EVENT,
  type CebaHistoryUpdatedDetail,
} from "@/lib/ceba-chat-history";
import ChatHistory, { type Conversation } from "./ChatHistory";
import AboutModal from "./AboutModal";
import MessageActions from "./MessageActions";
import MarkdownRenderer from "./MarkdownRenderer";
import BeeDiseasesPage from "./BeeDiseasesPage";
import PollinationCharts from "./PollinationCharts";

import PrecisionDrilldown from "./PrecisionDrilldown";
import { HivePlacementMap } from "./LazyMaps";
import BeeFlightTracker from "./BeeFlightTracker";
import BloomPhenology from "./BloomPhenology";
import { MOAView } from "./LazyMaps";
import ToolSidebar, { type ToolGroup } from "./ToolSidebar";

import PollinationPlanning from "./PollinationPlanning";
import PollinationCalcs from "./PollinationCalcs";
import AlertsPage from "./AlertsPage";
import MOACompare from "./MOACompare";
import VarroaSimulator from "./VarroaSimulator";
import ApiariesPage from "./ApiariesPage";
import YieldProjection from "./YieldProjection";
import InspectionsPage from "./InspectionsPage";
import TasksPage from "./TasksPage";
import ForageZonesPage from "./ForageZonesPage";
import HarvestsPage from "./HarvestsPage";
import SoundAnalysis from "./SoundAnalysis";
import PhotoTriageView from "./PhotoTriageView";
import IntegrationsPage from "./IntegrationsPage";
import SettingsPage from "./SettingsPage";
import HiveHealthDashboard from "./HiveHealthDashboard";
import SupportPage from "./SupportPage";
import { imageAnalysisService, type ImageAnalysisResponse } from "@/services/imageAnalysisService";
import BeeVisionDotCanvas, { buildCebaVisionSummary } from "@/components/beeyield/BeeVisionDotCanvas";
import { recommendCebaTools, TOOL_CATALOG, type CebaToolId } from "@/lib/cebaToolLinks";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source_channel?: string | null;
  imagePreview?: string;
  beeVisionResult?: ImageAnalysisResponse;
  audioName?: string;
};

const SUGGESTIONS = [
  "What is the current activity and status of my hives?",
  "Show my harvest records, honey yields, and certified batches",
  "What is the outside weather for each hive and foraging flight viability?",
  "Show IoT sensor data for my synced Apisense devices",
  "Explain Varroa destructor — lifecycle, damage, and all treatment options",
  "Compare all 300 plus honey varieties and their medicinal properties",
  "Precision pollination data — which crops need bees and economic value?",
  "List every bee disease with cause, symptoms, and cure",
  "What causes Colony Collapse Disorder and what are the solutions?",
  "Explain bee venom therapy and apitherapy research",
  "How does the waggle dance work and what did Karl von Frisch discover?",
  "Compare all hive types: Langstroth, Warré, Flow Hive, Top-Bar and more",
];

const MAX_SERVER_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_SERVER_AUDIO_BYTES = 6 * 1024 * 1024;
const DEFAULT_IMAGE_PROMPT =
  "Analyze this attached hive photo for brood health, Varroa indicators, and comb condition.";
const DEFAULT_AUDIO_PROMPT =
  "Analyze this attached hive audio recording for swarming, queen state, and colony stress.";

async function resolveSupabaseAccessToken(): Promise<string | null> {
  const clients = [supabaseBeeYield, supabaseCEBA, supabaseShop, supabase];
  for (const client of clients) {
    if (!client?.auth?.getSession) continue;
    try {
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (typeof token === "string" && token.trim()) {
        return token.trim();
      }
    } catch {
      // try next client
    }
  }
  return null;
}

async function streamBeeyield(
  messages: { role: string; content: string }[],
  imageBase64: string | null,
  imageType: string | null,
  audioBase64: string | null,
  audioType: string | null,
  promptVariant: string,
  telemetryContext: CebaTelemetryContext | undefined,
  onDelta: (text: string) => void,
  onDone: () => void,
  onError: (err: string) => void,
) {
  const accessToken = await resolveSupabaseAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const resp = await fetch("/api/public/beegpt", {
    method: "POST",
    headers,
    body: JSON.stringify({
      messages,
      imageBase64,
      imageType,
      audioBase64,
      audioType,
      promptVariant,
      telemetryContext,
    }),
  });

  if (!resp.ok) {
    try {
      const lastMsg = [...messages].reverse().find(m => m.role === 'user');
      const userPrompt = typeof lastMsg?.content === 'string' ? lastMsg.content : "Ceba AI analysis";
      await streamBeeGpt(userPrompt, (delta) => onDelta(delta), {
        variant: promptVariant as any,
        telemetryContext,
      });
      onDone();
      return;
    } catch {
      onError("Ceba AI service is temporarily reconnecting. Please retry.");
      return;
    }
  }
  if (!resp.body) {
    onError("No response body");
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let done = false;

  while (!done) {
    const { done: rdDone, value } = await reader.read();
    if (rdDone) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) !== -1) {
      let line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!line.startsWith("data: ")) continue;
      const json = line.slice(6).trim();
      if (json === "[DONE]") {
        done = true;
        break;
      }
      try {
        const parsed = JSON.parse(json);
        const c = parsed.choices?.[0]?.delta?.content as string | undefined;
        if (c) onDelta(c);
      } catch {
        /* partial */
      }
    }
  }
  onDone();
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface IndexProps {
  embedded?: boolean;
  initialMessage?: string;
  onInitialMessageConsumed?: () => void;
  onTabChange?: (tab: string) => void;
}

export default function Index({ embedded = false, initialMessage, onInitialMessageConsumed, onTabChange }: IndexProps = {}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const deviceId = useDeviceId();
    const globalAuth = useGlobalAuth();
  const localAuth = useLocalAuth();

  const user = globalAuth?.user || globalAuth?.beeyieldUser || localAuth?.user || null;
  const profile = localAuth?.profile || (user ? {
    id: user.id,
    email: user.email,
    full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Beekeeper',
    phone: user.phone || null,
    country: null
  } : null);
  const globalSignOut = globalAuth?.signOut;
  const localSignOut = localAuth?.signOut;
  const signOut = useCallback(async () => {
    const fn = globalSignOut || localSignOut;
    if (fn) await fn();
  }, [globalSignOut, localSignOut]);
  const navigate = useNavigate();

  // Conversation state
  const [conversationId, setConversationId] = useState<string | null>(null);
  const conversationIdRef = useRef<string | null>(conversationId);
  conversationIdRef.current = conversationId;
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    readCachedConversations(user?.id, deviceId),
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [diseasesOpen, setDiseasesOpen] = useState(false);
  const [pollinationOpen, setPollinationOpen] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [drilldownOpen, setDrilldownOpen] = useState(false);
  const [siteMapOpen, setSiteMapOpen] = useState(false);
  const [flightTrackerOpen, setFlightTrackerOpen] = useState(false);
  const [bloomPhenologyOpen, setBloomPhenologyOpen] = useState(false);
  const [moaOpen, setMoaOpen] = useState(false);

  const [toolsOpen, setToolsOpen] = useState(true);


  const [pollinationPlanningOpen, setPollinationPlanningOpen] = useState(false);
  const [pollinationCalcsOpen, setPollinationCalcsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [moaCompareOpen, setMoaCompareOpen] = useState(false);
  const [varroaSimOpen, setVarroaSimOpen] = useState(false);
  const [apiariesOpen, setApiariesOpen] = useState(false);
  const [yieldProjectionOpen, setYieldProjectionOpen] = useState(false);
  const [inspectionsOpen, setInspectionsOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [forageZonesOpen, setForageZonesOpen] = useState(false);
  const [harvestsOpen, setHarvestsOpen] = useState(false);
  const [soundAnalysisOpen, setSoundAnalysisOpen] = useState(false);
  const [photoTriageOpen, setPhotoTriageOpen] = useState(false);
  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [healthDashOpen, setHealthDashOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [promptVariant, setPromptVariant] = useState<
    "baseline" | "bloom" | "flight" | "bloom_flight"
  >("baseline");

  // Media state
  const [attachedImage, setAttachedImage] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [attachedAudio, setAttachedAudio] = useState<File | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messageSeq = useRef(0);
  const nextMessageId = useCallback(() => `m_${++messageSeq.current}`, []);

  // Voice input
  const handleVoiceResult = useCallback((text: string) => {
    setInput((prev) => (prev ? prev + " " + text : text));
    toast.success("Voice captured");
  }, []);
  const {
    isListening,
    isSupported: voiceSupported,
    toggleListening,
  } = useVoiceInput(handleVoiceResult);

  const openCebaToolById = useCallback((toolId: CebaToolId) => {
    if (onTabChange) {
      const tool = TOOL_CATALOG[toolId];
      if (tool?.dashboardTab) {
        onTabChange(tool.dashboardTab);
        return;
      }
    }
    switch (toolId) {
      case "bloom-phenology": setBloomPhenologyOpen(true); break;
      case "forage-zones": setForageZonesOpen(true); break;
      case "pollination-planning": setPollinationPlanningOpen(true); break;
      case "pollination-calcs": setPollinationCalcsOpen(true); break;
      case "precision-drilldown": setDrilldownOpen(true); break;
      case "harvests": setHarvestsOpen(true); break;
      case "sound-analysis": setSoundAnalysisOpen(true); break;
      case "photo-triage": setPhotoTriageOpen(true); break;
      case "hive-health": setHealthDashOpen(true); break;
      case "varroa-sim": setVarroaSimOpen(true); break;
      case "flight-tracker": setFlightTrackerOpen(true); break;
      case "apiaries": setApiariesOpen(true); break;
      case "inspections": setInspectionsOpen(true); break;
      case "alerts": setAlertsOpen(true); break;
    }
  }, [onTabChange]);

  const loadConversations = useCallback(async () => {
    const list = await listCebaConversations(user?.id, deviceId);
    setConversations(list);
  }, [user?.id, deviceId]);

  const loadConversation = useCallback(async (id: string) => {
    const loaded = await loadCebaMessages(id, user?.id, deviceId);
    setMessages(
      loaded.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        source_channel: m.source_channel ?? null,
      })),
    );
    setConversationId(id);
  }, [user?.id, deviceId]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleHistoryUpdated = (event: Event) => {
      const custom = event as CustomEvent<CebaHistoryUpdatedDetail | undefined>;
      void loadConversations();
      const updatedConvId = custom?.detail?.conversationId;
      if (updatedConvId && conversationId && updatedConvId === conversationId) {
        void loadConversation(updatedConvId);
      }
    };
    const handleFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void loadConversations();
      if (conversationId) {
        void loadConversation(conversationId);
      }
    };
    window.addEventListener(CEBA_HISTORY_UPDATED_EVENT, handleHistoryUpdated);
    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);
    return () => {
      window.removeEventListener(CEBA_HISTORY_UPDATED_EVENT, handleHistoryUpdated);
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
    };
  }, [loadConversations, loadConversation, conversationId]);

  useEffect(() => {
    const uid = user?.id;
    const sb = (supabaseBeeYield || supabase) as any;
    if (!uid || !sb?.channel) return;
    let channel: any = null;
    try {
      channel = sb
        .channel(`ceba-history-wa-${uid}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "conversations",
            filter: `user_id=eq.${uid}`,
          },
          () => {
            void loadConversations();
          },
        )
        .subscribe();
    } catch {
      // Realtime optional fallback; focus/event sync covers updates cleanly
    }
    return () => {
      if (channel && typeof sb.removeChannel === "function") {
        try {
          sb.removeChannel(channel);
        } catch {
          // ignore cleanup error
        }
      }
    };
  }, [user?.id, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const saveMessage = async (convId: string, role: "user" | "assistant", content: string) => {
    await saveCebaMessage(convId, role, content, user?.id, deviceId);
  };

  const createConversation = async (title: string): Promise<string> => {
    const conv = await createCebaConversation(title, user?.id, deviceId);
    setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
    return conv.id;
  };

  const clearAttachments = useCallback(() => {
    setAttachedImage(null);
    setImagePreviewUrl(null);
    setAttachedAudio(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
    if (audioInputRef.current) audioInputRef.current.value = "";
  }, []);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image must be under 10 MB");
      return;
    }
    deferInputTask(() => {
      const url = URL.createObjectURL(file);
      startTransition(() => {
        setAttachedImage(file);
        setImagePreviewUrl(url);
        setAttachedAudio(null);
      });
      if (audioInputRef.current) audioInputRef.current.value = "";
      if (file.size > MAX_SERVER_IMAGE_BYTES) {
        toast.warning(
          `Image attached (${(file.size / (1024 * 1024)).toFixed(1)} MB): exceeds 4 MB raw upload cap — structured BeeVision CV analysis will be sent to Ceba AI.`,
        );
      }
    });
  };

  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      toast.error("Audio must be under 20 MB");
      return;
    }
    deferInputTask(() => {
      startTransition(() => {
        setAttachedAudio(file);
        setAttachedImage(null);
        setImagePreviewUrl(null);
      });
      if (file.size > MAX_SERVER_AUDIO_BYTES) {
        toast.warning(
          `Audio attached (${(file.size / (1024 * 1024)).toFixed(1)} MB): exceeds 6 MB raw upload cap — local BeeSound DSP analysis will be sent to Ceba AI.`,
        );
      } else {
        toast.success(`Audio attached: ${file.name}`);
      }
    });
  };

  const lastConsumedMessageRef = useRef<string | null>(null);
  const sendRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    const trimmed = initialMessage?.trim() || "";
    if (!trimmed) {
      lastConsumedMessageRef.current = null;
      return;
    }
    if (lastConsumedMessageRef.current === trimmed) return;
    lastConsumedMessageRef.current = trimmed;
    // Start a fresh focused Ceba AI run for the clicked notification so it streams immediately
    sendRef.current(trimmed);
    onInitialMessageConsumed?.();
  }, [initialMessage, onInitialMessageConsumed]);

  const send = async (text: string) => {
    const trimmedInput = text.trim();
    if ((!trimmedInput && !attachedImage && !attachedAudio) || isLoading) return;

    const effectiveText =
      trimmedInput ||
      (attachedImage
        ? DEFAULT_IMAGE_PROMPT
        : attachedAudio
          ? DEFAULT_AUDIO_PROMPT
          : trimmedInput);

    const pendingImage = attachedImage;
    const pendingImagePreview = imagePreviewUrl;
    const pendingAudio = attachedAudio;

    setIsLoading(true);

    let imgBase64: string | null = null;
    let imgType: string | null = null;
    let audioBase64: string | null = null;
    let audioType: string | null = null;
    let beeVisionResult: ImageAnalysisResponse | undefined;
    let beeSoundReport: CebaBeeSoundReport | undefined;

    try {
      if (pendingImage) {
        if (pendingImage.size <= MAX_SERVER_IMAGE_BYTES) {
          imgBase64 = await fileToBase64(pendingImage);
          imgType = pendingImage.type;
        } else {
          toast.warning(
            `Image exceeds the 4 MB server upload limit (${(pendingImage.size / (1024 * 1024)).toFixed(1)} MB); sending structured BeeVision CV metrics instead.`,
          );
        }
        try {
          const visionForm = new FormData();
          visionForm.append("image", pendingImage);
          visionForm.append("enable_tta", "true");
          beeVisionResult = await imageAnalysisService.analyzeImage(visionForm, {
            analysis_type: "full",
          });
        } catch (visionErr) {
          console.warn("BeeVision photo scan unavailable; continuing with Ceba AI:", visionErr);
        }
      }
      if (pendingAudio) {
        try {
          const acousticAnalysis = await analyzeBlob(pendingAudio);
          beeSoundReport = buildCebaAcousticSummary(acousticAnalysis);
        } catch (soundErr) {
          console.warn("Local BeeSound DSP unavailable; continuing with Ceba AI:", soundErr);
        }
        if (pendingAudio.size <= MAX_SERVER_AUDIO_BYTES) {
          audioBase64 = await fileToBase64(pendingAudio);
          audioType = pendingAudio.type || "audio/wav";
        } else {
          toast.warning(
            `Audio exceeds the 6 MB server upload limit (${(pendingAudio.size / (1024 * 1024)).toFixed(1)} MB); sending structured BeeSound DSP metrics instead.`,
          );
        }
      }
    } catch (mediaErr) {
      console.warn("Failed to process attached media:", mediaErr);
      toast.error("Could not read attached media file.");
      setIsLoading(false);
      return;
    }

    const userMsg: Message = {
      id: nextMessageId(),
      role: "user",
      content: effectiveText,
      imagePreview: pendingImagePreview || undefined,
      beeVisionResult,
      audioName: pendingAudio?.name,
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    clearAttachments();

    // Create or reuse conversation
    let convId = conversationId;
    if (!convId) {
      try {
        const title = effectiveText.length > 50 ? effectiveText.slice(0, 50) + "…" : effectiveText;
        convId = await createConversation(title);
        setConversationId(convId);
      } catch {
        toast.error("Failed to save conversation");
      }
    }

    // Save user message
    if (convId) saveMessage(convId, "user", effectiveText);

    let telemetryContext: CebaTelemetryContext | undefined;
    let telemetryPrompt = "";
    try {
      telemetryContext = await getCebaTelemetryContext(user, profile);
      telemetryPrompt = `\n\n${buildCebaContextPrompt(telemetryContext, effectiveText)}`;
    } catch (e) {
      console.warn("Failed to get Ceba telemetry context:", e);
    }

    // Direct, zero-hallucination answer for per-user hourly & daily data points reports (e.g. "13:00 pm today")
    if (!imgBase64 && !audioBase64 && !beeVisionResult && !beeSoundReport) {
      const directDataPointsReply = tryBuildDirectUserDataPointsReply(effectiveText, telemetryContext);
      if (directDataPointsReply) {
        setMessages((p) => [
          ...p,
          { id: nextMessageId(), role: "assistant" as const, content: directDataPointsReply },
        ]);
        setIsLoading(false);
        if (convId) {
          void saveMessage(convId, "assistant", directDataPointsReply).then(() => loadConversations());
        }
        return;
      }
    }

    const beeVisionSummaryText = beeVisionResult ? buildCebaVisionSummary(beeVisionResult) : null;
    const structuredBeeVisionReport = beeVisionResult
      ? {
          summary_text: beeVisionSummaryText,
          health_score: beeVisionResult.results.health_score,
          health_status: beeVisionResult.results.health_status,
          bee_count: beeVisionResult.results.bee_count,
          pest_count: (beeVisionResult.results as any).pest_count ?? null,
          disease_indicators: (beeVisionResult.results.disease_indicators || []).slice(0, 8),
          scientific_metrics: beeVisionResult.results.scientific_metrics ?? null,
          recommendations: (beeVisionResult.results.recommendations || []).slice(0, 4),
        }
      : null;

    if (beeVisionSummaryText) {
      telemetryPrompt += `\n\n${beeVisionSummaryText}`;
    }
    if (beeSoundReport?.summary_text) {
      telemetryPrompt += `\n\n${beeSoundReport.summary_text}`;
    }

    const outboundTelemetryContext: CebaTelemetryContext | undefined = telemetryContext
      ? compactCebaTelemetryContext({
          ...telemetryContext,
          beeVisionReport: structuredBeeVisionReport ?? telemetryContext.beeVisionReport ?? null,
          beeSoundReport: beeSoundReport ?? telemetryContext.beeSoundReport ?? null,
        })
      : structuredBeeVisionReport || beeSoundReport
        ? ({
            hives: [],
            apiaries: [],
            harvests: [],
            batches: [],
            weatherByApiary: {},
            syncedDevices: [],
            latestReadings: [],
            forageZones: [],
            sensorDeltas: [],
            anomalies: [],
            beeVisionReport: structuredBeeVisionReport,
            beeSoundReport: beeSoundReport ?? null,
            timestamp: new Date().toISOString(),
            user: {
              id: user?.id,
              email: user?.email,
              name: profile?.full_name || "Guest Beekeeper",
              isTimothy: false,
              isGuest: !user?.id,
              totalHives: 0,
              activeHives: 0,
              totalYieldKg: 0,
              totalBatches: 0,
            },
          } as CebaTelemetryContext)
        : undefined;

    const history = newMessages.map((m, idx) => {
      if (idx === newMessages.length - 1 && telemetryPrompt) {
        return { role: m.role, content: `${m.content}${telemetryPrompt}` };
      }
      return { role: m.role, content: m.content };
    });
    let assistantContent = "";

    try {
      await streamBeeyield(
        history,
        imgBase64,
        imgType,
        audioBase64,
        audioType,
        promptVariant,
        outboundTelemetryContext,
        (chunk) => {
          assistantContent += chunk;
          setMessages((p) => {
            const last = p[p.length - 1];
            if (last?.role === "assistant") {
              return p.map((m, i) =>
                i === p.length - 1 ? { ...m, content: assistantContent } : m,
              );
            }
            return [
              ...p,
              { id: nextMessageId(), role: "assistant" as const, content: assistantContent },
            ];
          });
        },
        () => {
          setIsLoading(false);
          // Save assistant message and refresh history list
          if (convId && assistantContent) {
            void saveMessage(convId, "assistant", assistantContent).then(() => loadConversations());
          }
        },
        (err) => {
          toast.error(err);
          setIsLoading(false);
        },
      );
    } catch {
      toast.error("Failed to connect to Ceba AI");
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const resetChat = useCallback(() => {
    setMessages([]);
    setInput("");
    setConversationId(null);
    clearAttachments();
  }, [clearAttachments]);

  const handleDeleteConversation = useCallback((id: string) => {
    startTransition(() => {
      if (conversationIdRef.current === id) resetChat();
      setConversations((prev) => prev.filter((c) => c.id !== id));
    });
    const uid = user?.id;
    window.setTimeout(() => {
      void deleteCebaConversation(id, uid, deviceId).then(() => {
        toast.success("Chat deleted");
      });
    }, 0);
  }, [resetChat, user?.id, deviceId]);

  const handleClearAllConversations = useCallback(() => {
    startTransition(() => {
      resetChat();
      setConversations([]);
    });
    const uid = user?.id;
    window.setTimeout(() => {
      void clearAllCebaConversations(uid, deviceId).then(() => {
        toast.success("All Ceba AI chats cleared");
      });
    }, 0);
  }, [resetChat, user?.id, deviceId]);

  const handleCloseHistory = useCallback(() => setHistoryOpen(false), []);
  const handleNewFromHistory = useCallback(() => {
    resetChat();
    setHistoryOpen(false);
  }, [resetChat]);

  const handleRenameConversation = useCallback((id: string, newTitle: string) => {
    startTransition(() => {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c)),
      );
    });
    const uid = user?.id;
    window.setTimeout(() => {
      void renameCebaConversation(id, newTitle, uid, deviceId).then(() => {
        void loadConversations();
      });
    }, 0);
  }, [user?.id, deviceId, loadConversations]);

  const handleCloseTools = useCallback(() => setToolsOpen(false), []);

  const toolGroups: ToolGroup[] = useMemo(() => [
    {
      label: "Apiary operations",
      items: [
        {
          id: "apiaries-weather",
          label: "Apiaries & Live Weather",
          icon: Compass,
          onClick: () => setApiariesOpen(true),
        },
        {
          id: "hive-health",
          label: "Hive Health Dashboard",
          icon: HeartPulse,
          onClick: () => setHealthDashOpen(true),
        },
        {
          id: "inspections",
          label: "Inspections & Diagnostics",
          icon: ClipboardList,
          onClick: () => setInspectionsOpen(true),
        },
        {
          id: "tasks",
          label: "My Tasks & Schedules",
          icon: CheckSquare,
          onClick: () => setTasksOpen(true),
        },
        {
          id: "sound-analysis",
          label: "Sound Analysis",
          icon: AudioLines,
          onClick: () => setSoundAnalysisOpen(true),
        },
        {
          id: "photo-triage",
          label: "Image Analysis",
          icon: Camera,
          onClick: () => setPhotoTriageOpen(true),
        },
        { id: "alerts", label: "Alerts", icon: Bug, onClick: () => setAlertsOpen(true) },
        { id: "site-map", label: "Hive Placement Map", icon: MapPin, onClick: () => setSiteMapOpen(true) },
      ],
    },
    {
      label: "Yield & pollination",
      items: [
        { id: "harvests", label: "Harvest Logs & Verification", icon: Package, onClick: () => setHarvestsOpen(true) },
        {
          id: "yield-projection",
          label: "Harvest & Yield Projection",
          icon: BarChart3,
          onClick: () => setYieldProjectionOpen(true),
        },
        {
          id: "precision-drilldown",
          label: "Precision Pollination Drilldown",
          icon: Target,
          onClick: () => setDrilldownOpen(true),
        },
        {
          id: "pollination-planning",
          label: "Pollination Planning",
          icon: Target,
          onClick: () => setPollinationPlanningOpen(true),
        },
        {
          id: "pollination-calcs",
          label: "Pollination Calcs",
          icon: Calculator,
          onClick: () => setPollinationCalcsOpen(true),
        },
        {
          id: "pollination-analytics",
          label: "Pollination Data & Charts",
          icon: BarChart3,
          onClick: () => setPollinationOpen(true),
        },
      ],
    },
    {
      label: "Bloom & flight",
      items: [
        { id: "bloom-phenology", label: "Bloom Phenology", icon: Sprout, onClick: () => setBloomPhenologyOpen(true) },
        {
          id: "flight-tracker",
          label: "Bee Flight & Activity Tracker",
          icon: Plane,
          onClick: () => setFlightTrackerOpen(true),
        },
        { id: "forage-zones", label: "Forage Zones & Floral Resources", icon: Flower2, onClick: () => setForageZonesOpen(true) },
      ],
    },
    {
      label: "Knowledge & reference",
      items: [
        { id: "varroa-simulator", label: "Varroa Simulator", icon: HeartPulse, onClick: () => setVarroaSimOpen(true) },
      ],
    },
    {
      label: "Business & devices",
      items: [
        {
          id: "integrations",
          label: "Integrations (Shopify, QuickBooks, eTIMS)",
          icon: Plug,
          onClick: () => setIntegrationsOpen(true),
        },
        { id: "support", label: "Support & Tickets", icon: LifeBuoy, onClick: () => setSupportOpen(true) },
        {
          id: "settings",
          label: "Settings — Control Center",
          icon: SettingsIcon,
          onClick: () => setSettingsOpen(true),
        },
        user
          ? {
              id: "sign-out",
              label: `Sign out${profile?.full_name ? ` (${profile.full_name})` : ""}`,
              icon: LogOut,
              onClick: () => void signOut(),
            }
          : { id: "auth", label: "Sign in / Sign up", icon: LogIn, onClick: () => navigate("/auth?next=/") },
      ],
    },
  ], [user, profile?.full_name, signOut, navigate]);

  return (
    <div className="flex h-screen w-full bg-background honeycomb-bg overflow-hidden">
      {!embedded && <ToolSidebar groups={toolGroups} open={toolsOpen} onClose={handleCloseTools} />}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Header */}
        <header className="flex-shrink-0 border-b border-border bg-sidebar px-4 py-3 flex items-center justify-between relative z-20">
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                data-ceba-history-trigger="true"
                aria-expanded={historyOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setHistoryOpen((prev) => {
                    const next = !prev;
                    if (next) void loadConversations();
                    return next;
                  });
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border hover:border-primary/50 transition-all text-muted-foreground hover:text-foreground bg-muted"
                title="Chat history"
              >
                <History className="w-4 h-4" />
                <span className="text-xs font-medium">History</span>
                {conversations.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-[#f59e0b] text-xs font-bold leading-none">
                    {conversations.length}
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${historyOpen ? "rotate-180" : ""}`} />
              </button>
              <ChatHistory
                conversations={conversations}
                activeId={conversationId}
                onSelect={loadConversation}
                onNew={handleNewFromHistory}
                onDelete={handleDeleteConversation}
                onClearAll={handleClearAllConversations}
                onRename={handleRenameConversation}
                isOpen={historyOpen}
                onClose={handleCloseHistory}
                align="left"
              />
            </div>
            <img src={beeyieldLogo} alt="Ceba AI" className="h-9 w-auto" />
            <div className="hidden sm:block">
              <div className="font-sans font-bold text-foreground text-base leading-tight">
                Ceba AI
              </div>
              <div className="text-xs text-muted-foreground">
                Live Hive Activity, Harvest Batches, Weather & IoT Sensor Intelligence
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setToolsOpen((v) => !v)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border hover:border-primary/50 transition-all text-muted-foreground hover:text-foreground bg-muted"
              title={toolsOpen ? "Hide tools" : "Show tools"}
            >
              <Menu className="w-4 h-4" />
              <span className="text-xs font-medium hidden sm:inline">Tools</span>
            </button>
            {messages.length > 0 && (
              <button
                onClick={() => {
                  const text = messages
                    .map((m) => `${m.role === "user" ? "You" : "Ceba AI"}: ${m.content}`)
                    .join("\n\n");
                  const blob = new Blob([text], { type: "text/plain" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `ceba-chat-${new Date().toISOString().slice(0, 10)}.txt`;
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success("Chat exported");
                }}
                className="w-8 h-8 rounded-lg border border-border hover:border-primary/50 flex items-center justify-center transition-all text-muted-foreground hover:text-foreground"
                title="Export chat"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            <select
              value={promptVariant}
              onChange={(e) => setPromptVariant(e.target.value as typeof promptVariant)}
              className="bg-white border border-border rounded-lg px-2 py-1.5 text-xs text-foreground hover:border-primary/50 shadow-sm"
              title="Ceba AI focus mode"
            >
              <option value="baseline">AI: Baseline</option>
              <option value="bloom">AI: Bloom-only</option>
              <option value="flight">AI: Flight-only</option>
              <option value="bloom_flight">AI: Bloom + Flight</option>
            </select>
            <button
              onClick={toggleTheme}
              className="w-8 h-8 rounded-lg border border-border hover:border-primary/50 flex items-center justify-center transition-all text-muted-foreground hover:text-foreground"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={resetChat}
              className="text-xs text-muted-foreground hover:text-foreground border border-border hover:border-primary/50 px-3 py-1.5 rounded-lg transition-all"
            >
              New Chat
            </button>
          </div>
        </header>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto custom-scroll px-4 py-6 space-y-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in max-w-3xl mx-auto w-full">
              <img src={beeyieldLogo} alt="Ceba AI" className="h-16 w-auto mb-4 opacity-90" />
              <h1 className="font-sans text-3xl font-bold text-honey mb-2">
                Welcome to Ceba AI
              </h1>
              <p className="text-muted-foreground max-w-xl mb-6 text-sm leading-relaxed">
                Your precision apicultural copilot for live hive activity, honey harvest records,
                traceable batches, outside weather for every hive location, and real-time IoT sensor data.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="text-left px-3 py-2.5 rounded-lg text-xs border border-border hover:border-primary/50 hover:bg-muted transition-all text-muted-foreground hover:text-foreground leading-relaxed"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`group flex gap-3 max-w-4xl mx-auto w-full ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full overflow-hidden flex items-center justify-center bg-background border border-border shadow-sm">
                  <img src={beeyieldLogo} alt="Ceba AI" className="w-6 h-6 object-contain" />
                </div>
              )}
              <div className="flex flex-col gap-1 max-w-[80%]">
                {msg.imagePreview && msg.beeVisionResult ? (
                  <div className="rounded-xl border border-amber-500/30 bg-card p-2.5 space-y-2 self-end w-full max-w-md">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-500">
                        Image Analysis Overlay
                      </span>
                      <span className="font-mono text-muted-foreground">
                        Health {msg.beeVisionResult.results.health_score}/100 • {msg.beeVisionResult.results.bee_count} markers
                      </span>
                    </div>
                    <BeeVisionDotCanvas
                      imageUrl={msg.imagePreview}
                      detections={msg.beeVisionResult.results.detections || []}
                      scientificMetrics={msg.beeVisionResult.results.scientific_metrics}
                      overlayMode="dots_and_boxes"
                      maxHeightClass="max-h-64"
                      showLegend={true}
                    />
                  </div>
                ) : msg.imagePreview ? (
                  <img
                    src={msg.imagePreview}
                    alt="Attached"
                    className="rounded-lg max-h-48 object-contain border border-border self-end"
                  />
                ) : null}
                {msg.audioName && (
                  <div className="text-xs text-muted-foreground bg-muted border border-border rounded-lg px-3 py-1.5 self-end flex items-center gap-2">
                    <Mic className="w-3 h-3" />
                    {msg.audioName}
                  </div>
                )}
                {msg.source_channel === "whatsapp" && (
                  <div className={`flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 ${msg.role === "user" ? "self-end" : "self-start"}`}>
                    <MessageCircle className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </div>
                )}
                <div
                  className={`px-4 py-3 text-sm leading-relaxed ${msg.role === "user" ? "chat-user whitespace-pre-wrap" : "chat-assistant"}`}
                >
                  {msg.role === "assistant" ? (
                    <MarkdownRenderer content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>
                {msg.role === "assistant" && msg.content && (
                  <>
                    <MessageActions content={msg.content} />
                    {(() => {
                      const suggestedTools = recommendCebaTools(msg.content, 4);
                      if (suggestedTools.length === 0) return null;
                      return (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mr-0.5">
                            Open Tool:
                          </span>
                          {suggestedTools.map((tool) => (
                            <button
                              key={tool.id}
                              type="button"
                              title={tool.shortHint}
                              onClick={() => openCebaToolById(tool.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-800 transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3 text-emerald-600" />
                              {tool.label}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
              {msg.role === "user" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-muted border border-border flex items-center justify-center">
                  <User className="w-4 h-4 text-muted-foreground" />
                </div>
              )}
            </div>
          ))}

          {isLoading && messages[messages.length - 1]?.role === "user" && (
            <div className="flex gap-3 justify-start max-w-4xl mx-auto w-full">
              <div className="flex-shrink-0 w-8 h-8 rounded-full overflow-hidden bg-background border border-border flex items-center justify-center shadow-sm">
                <img src={beeyieldLogo} alt="Ceba AI" className="w-6 h-6 object-contain" />
              </div>
              <div className="chat-assistant px-4 py-3 flex items-center gap-1">
                <span className="typing-dot w-2 h-2 rounded-full bg-primary inline-block" />
                <span className="typing-dot w-2 h-2 rounded-full bg-primary inline-block" />
                <span className="typing-dot w-2 h-2 rounded-full bg-primary inline-block" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div className="flex-shrink-0 border-t border-border bg-sidebar px-4 pb-4 pt-3">
          {messages.length > 0 && (
            <div className="flex gap-2 flex-wrap mb-3 max-w-4xl mx-auto">
              {SUGGESTIONS.slice(0, 3).map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="text-xs px-2 py-1 rounded-full border border-border hover:border-primary/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
                >
                  {s.length > 40 ? s.slice(0, 40) + "…" : s}
                </button>
              ))}
            </div>
          )}

          {(attachedImage || attachedAudio) && (
            <div className="flex items-center gap-3 mb-3 max-w-4xl mx-auto">
              {imagePreviewUrl && (
                <div className="relative">
                  <img
                    src={imagePreviewUrl}
                    alt="Attached"
                    className="h-16 w-16 object-cover rounded-lg border border-border"
                  />
                  <button
                    onClick={() => {
                      setAttachedImage(null);
                      setImagePreviewUrl(null);
                      if (imageInputRef.current) imageInputRef.current.value = "";
                    }}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center"
                    aria-label="Remove attached image"
                    title="Remove attached image"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              {attachedAudio && (
                <div className="flex items-center gap-2 bg-muted border border-border rounded-lg px-3 py-2 text-xs text-muted-foreground">
                  <Mic className="w-3.5 h-3.5 text-honey" />
                  <span className="max-w-[200px] truncate">{attachedAudio.name}</span>
                  <button
                    onClick={() => {
                      setAttachedAudio(null);
                      if (audioInputRef.current) audioInputRef.current.value = "";
                    }}
                    className="ml-1 text-muted-foreground hover:text-foreground"
                    aria-label="Remove attached audio"
                    title="Remove attached audio"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2 items-end max-w-4xl mx-auto">
            <div className="flex flex-col gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-9 h-9 rounded-xl border border-border bg-muted hover:border-primary/50 hover:bg-muted/80 flex items-center justify-center transition-all text-muted-foreground hover:text-honey"
                title="Attach image"
              >
                <Image className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="w-9 h-9 rounded-xl border border-border bg-muted hover:border-primary/50 hover:bg-muted/80 flex items-center justify-center transition-all text-muted-foreground hover:text-honey"
                title="Attach audio file"
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Ceba AI anything about hives activity, harvest batches, outside weather, IoT sensors, bees..."
              className="flex-1 bg-muted border border-border rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-all resize-none min-h-[48px] max-h-[140px]"
              rows={1}
              disabled={isLoading}
              style={{ height: "auto" }}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = "auto";
                el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
              }}
            />

            {/* Voice input button */}
            {voiceSupported && (
              <button
                type="button"
                onClick={toggleListening}
                className={`flex-shrink-0 w-11 h-11 rounded-xl border flex items-center justify-center transition-all ${
                  isListening
                    ? "bg-destructive text-destructive-foreground border-destructive animate-pulse"
                    : "border-border bg-muted text-muted-foreground hover:text-honey hover:border-primary/50"
                }`}
                title={isListening ? "Stop listening" : "Voice input"}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            <button
              type="submit"
              disabled={(!input.trim() && !attachedImage && !attachedAudio) || isLoading}
              className="flex-shrink-0 w-11 h-11 rounded-xl bg-gradient-amber text-primary-foreground flex items-center justify-center hover:opacity-90 disabled:opacity-40 transition-all shadow-sm"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={handleImageSelect}
            aria-label="Attach image"
            title="Attach image"
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/mp3,audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/m4a,audio/*"
            className="hidden"
            onChange={handleAudioSelect}
            aria-label="Attach audio"
            title="Attach audio"
          />

          <div className="text-center text-xs text-muted-foreground mt-2 max-w-4xl mx-auto space-y-1">
            <p>
              Ceba AI — Real-Time Hive Activity, Harvest Batches, Weather & IoT Sensor Intelligence
              science
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground/80">
              <span className="text-amber-400 font-semibold uppercase tracking-wider text-xs">Partners:</span>
              <span className="text-foreground/80">Farmers</span>
              <span>•</span>
              <a href="https://apisense.ai/en" target="_blank" rel="noopener noreferrer" className="hover:text-amber-400 transition-colors">Apisense</a>
              <span>•</span>
              <a href="https://intelligenthives.eu/" target="_blank" rel="noopener noreferrer" className="hover:text-amber-400 transition-colors">Intelligent Hives</a>
            </div>
          </div>
        </div>
      </div>

      {/* Modals rendered conditionally only when open to prevent crashing the main view */}
      {aboutOpen && <AboutModal open={aboutOpen} onOpenChange={setAboutOpen} />}
      {diseasesOpen && <BeeDiseasesPage isOpen={diseasesOpen} onClose={() => setDiseasesOpen(false)} />}
      {pollinationOpen && <PollinationCharts isOpen={pollinationOpen} onClose={() => setPollinationOpen(false)} />}

      {(calculatorOpen || yieldProjectionOpen) && (
        <YieldProjection
          isOpen={calculatorOpen || yieldProjectionOpen}
          onClose={() => {
            setCalculatorOpen(false);
            setYieldProjectionOpen(false);
          }}
          onOpenPlanning={() => setPollinationPlanningOpen(true)}
        />
      )}
      {drilldownOpen && (
        <PrecisionDrilldown
          isOpen={drilldownOpen}
          onClose={() => setDrilldownOpen(false)}
          onOpenPlanning={() => setPollinationPlanningOpen(true)}
        />
      )}
      {siteMapOpen && <HivePlacementMap isOpen={siteMapOpen} onClose={() => setSiteMapOpen(false)} />}
      {flightTrackerOpen && <BeeFlightTracker isOpen={flightTrackerOpen} onClose={() => setFlightTrackerOpen(false)} />}
      {bloomPhenologyOpen && <BloomPhenology isOpen={bloomPhenologyOpen} onClose={() => setBloomPhenologyOpen(false)} />}
      {moaOpen && <MOAView isOpen={moaOpen} onClose={() => setMoaOpen(false)} />}
      {pollinationPlanningOpen && (
        <PollinationPlanning
          isOpen={pollinationPlanningOpen}
          onClose={() => setPollinationPlanningOpen(false)}
        />
      )}
      {pollinationCalcsOpen && (
        <PollinationCalcs
          isOpen={pollinationCalcsOpen}
          onClose={() => setPollinationCalcsOpen(false)}
        />
      )}
      {alertsOpen && <AlertsPage isOpen={alertsOpen} onClose={() => setAlertsOpen(false)} />}
      {moaCompareOpen && <MOACompare isOpen={moaCompareOpen} onClose={() => setMoaCompareOpen(false)} />}
      {varroaSimOpen && <VarroaSimulator isOpen={varroaSimOpen} onClose={() => setVarroaSimOpen(false)} />}
      {inspectionsOpen && <InspectionsPage isOpen={inspectionsOpen} onClose={() => setInspectionsOpen(false)} />}
      {tasksOpen && <TasksPage isOpen={tasksOpen} onClose={() => setTasksOpen(false)} />}
      {forageZonesOpen && <ForageZonesPage isOpen={forageZonesOpen} onClose={() => setForageZonesOpen(false)} />}
      {harvestsOpen && <HarvestsPage isOpen={harvestsOpen} onClose={() => setHarvestsOpen(false)} />}
      {soundAnalysisOpen && <SoundAnalysis isOpen={soundAnalysisOpen} onClose={() => setSoundAnalysisOpen(false)} />}
      {photoTriageOpen && <PhotoTriageView isOpen={photoTriageOpen} onClose={() => setPhotoTriageOpen(false)} />}
      {integrationsOpen && <IntegrationsPage isOpen={integrationsOpen} onClose={() => setIntegrationsOpen(false)} />}
      {settingsOpen && <SettingsPage isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />}
      {healthDashOpen && <HiveHealthDashboard isOpen={healthDashOpen} onClose={() => setHealthDashOpen(false)} />}
      {supportOpen && <SupportPage isOpen={supportOpen} onClose={() => setSupportOpen(false)} />}
      {apiariesOpen && <ApiariesPage isOpen={apiariesOpen} onClose={() => setApiariesOpen(false)} />}
    </div>
  );
}
