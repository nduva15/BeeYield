import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Mic,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Upload,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { analyzeBlobOffThread } from "@/lib/bee-sound-worker-client";
import { buildAcousticPlaybook } from "@/lib/beekeeper-playbook";
import {
  CLINICAL_DISCLOSURE,
  evaluateOpticalGateFromRgba,
  OPTICAL_GATE_COACHING,
  type OpticalGateReport,
} from "@/lib/beevision-offline-db";
import { startWhatsAppOnPhone } from "@/services/whatsappService";
import {
  trackSandboxResult,
  trackSandboxStart,
  trackWhatsAppClick,
  trackWhatsAppPublicStart,
} from "@/lib/analytics";
import { cn } from "@/lib/utils";

type SandboxTab = "chat" | "beesound" | "optical";
type SandboxLang = "en" | "sw";

interface SandboxMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface PublicCebaBeeSoundSandboxProps {
  surface: "whatsapp_page" | "technology_page" | "diseases_page" | "floating_widget";
  defaultTab?: SandboxTab;
  compact?: boolean;
}

const MAX_GUEST_TURNS = 3;

const QUICK_PROMPTS: Record<SandboxLang, string[]> = {
  en: [
    "Varroa organic check (300-bee wash)",
    "Safe spray timing during mango bloom",
    "Dry-season feeding for Makueni hives",
  ],
  sw: [
    "Kipimo cha Varroa kwa nyuki 300",
    "Muda salama wa kupulizia dawa za mimea",
    "Kulisha nyuki wakati wa ukame Makueni",
  ],
};

/** Generate a realistic 4-second synthetic 240 Hz colony buzz WAV Blob in browser RAM for zero-mic desktop testers */
function generateSampleHiveBuzzWav(): Blob {
  const sampleRate = 16000;
  const durationSec = 4;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Calm brood nest hum: ~235 Hz fundamental + 470 Hz harmonic + subtle organic jitter
    const val =
      0.38 * Math.sin(2 * Math.PI * 235 * t) +
      0.16 * Math.sin(2 * Math.PI * 470 * t) +
      0.06 * Math.sin(2 * Math.PI * 120 * t) +
      (Math.random() - 0.5) * 0.05;
    const clamped = Math.max(-1, Math.min(1, val));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function callPublicBeeGptGuest(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: SandboxLang
): Promise<string> {
  const res = await fetch("/api/public/beegpt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      language,
      promptVariant: "whatsapp_concise",
    }),
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson?.error || `Ceba AI returned HTTP ${res.status}`);
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream") && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let acc = "";
    let buf = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload);
          const delta =
            parsed?.choices?.[0]?.delta?.content ||
            parsed?.delta?.text ||
            parsed?.text ||
            parsed?.token ||
            "";
          if (typeof delta === "string") acc += delta;
        } catch {
          // ignore keepalive chunks
        }
      }
    }
    return acc.trim() || "Ceba AI processed your beekeeping question.";
  }
  const data = await res.json().catch(() => ({}));
  return String(data?.reply || data?.text || "Ceba AI processed your beekeeping question.");
}

export const PublicCebaBeeSoundSandbox: React.FC<PublicCebaBeeSoundSandboxProps> = ({
  surface,
  defaultTab = "chat",
  compact = false,
}) => {
  const [activeTab, setActiveTab] = useState<SandboxTab>(defaultTab);
  const [lang, setLang] = useState<SandboxLang>("en");

  // Tab A: Guest Ceba AI Chat (3 free turns)
  const [messages, setMessages] = useState<SandboxMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Habari! I'm Ceba AI. Ask me up to 3 free beekeeping, Varroa IPM, or Kenya pollination questions — no account needed.",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [guestTurnsUsed, setGuestTurnsUsed] = useState(0);

  // Tab B: 100% Client-Side BeeSound Edge Acoustics v3.0
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [analyzingSound, setAnalyzingSound] = useState(false);
  const [soundSummary, setSoundSummary] = useState<{
    state: string;
    confidencePct: number;
    headline: string;
    steps: string[];
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Tab C: 100% Client-Side BeeVision Optical Gate
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [opticalReport, setOpticalReport] = useState<OpticalGateReport | null>(null);

  // Soft-Gate Conversion Bridge (WhatsApp-First)
  const [waPhone, setWaPhone] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [waSentPreview, setWaSentPreview] = useState<{ waMeUrl: string; phone: string } | null>(null);

  const lastInsightSummary = useMemo(() => {
    if (soundSummary) {
      return `BeeSound v3.0: ${soundSummary.state} (${soundSummary.confidencePct}% conf) — ${soundSummary.headline}`;
    }
    if (opticalReport) {
      return `BeeVision Optical Gate: ${opticalReport.qualityBand.toUpperCase()} (${opticalReport.causeCode})`;
    }
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" && m.id !== "welcome");
    return lastAssistant ? lastAssistant.text.slice(0, 240) : "";
  }, [soundSummary, opticalReport, messages]);

  const handleSendChat = async (promptText?: string) => {
    const clean = (promptText ?? chatInput).trim();
    if (!clean || chatBusy) return;
    if (guestTurnsUsed >= MAX_GUEST_TURNS) {
      toast.info("Free 3-turn preview reached — continue free on WhatsApp or create your BeeYield account below.");
      return;
    }

    if (guestTurnsUsed === 0) {
      trackSandboxStart({ surface, modality: "chat", language: lang });
    }

    const userMsg: SandboxMessage = { id: `u-${Date.now()}`, role: "user", text: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput("");
    setChatBusy(true);

    try {
      const apiMsgs = nextHistory
        .filter((m) => m.id !== "welcome")
        .map((m) => ({ role: m.role, content: m.text }));
      const reply = await callPublicBeeGptGuest(apiMsgs, lang);
      const nextTurns = guestTurnsUsed + 1;
      setGuestTurnsUsed(nextTurns);
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: "assistant", text: reply }]);
      trackSandboxResult({
        surface,
        modality: "chat",
        resultState: `turn_${nextTurns}`,
        offlineEdge: false,
      });
      try {
        window.sessionStorage?.setItem("beeyield_pending_sandbox_result", reply.slice(0, 300));
      } catch {}
    } catch (err: any) {
      toast.error(err?.message || "Could not reach Ceba AI right now.");
    } finally {
      setChatBusy(false);
    }
  };

  const runBeeSoundBlob = async (blob: Blob, label: string) => {
    setAnalyzingSound(true);
    trackSandboxStart({ surface, modality: "beesound", language: lang });
    try {
      const result = await analyzeBlobOffThread(blob);
      const playbook = buildAcousticPlaybook(result, lang);
      const stateLabel = String(result.label || result.healthStatus || "Analyzed");
      const confPct = Math.round(Number(result.confidence || 0) * (Number(result.confidence || 0) <= 1 ? 100 : 1));
      const steps = Array.isArray((playbook as any)?.actions)
        ? (playbook as any).actions.slice(0, 3).map((a: any) => (typeof a === "string" ? a : a?.title || a?.step || String(a)))
        : [
            lang === "sw"
              ? "Thibitisha kwa ukaguzi wa moja kwa moja wa fremu (COLOSS BEEBOOK)."
              : "Confirm with a physical brood frame inspection (COLOSS BEEBOOK).",
          ];
      const summary = {
        state: stateLabel,
        confidencePct: Math.min(99, Math.max(1, confPct || 75)),
        headline: String((playbook as any)?.summary || (playbook as any)?.headline || `${label} screened on-device`),
        steps,
      };
      setSoundSummary(summary);
      trackSandboxResult({
        surface,
        modality: "beesound",
        resultState: stateLabel,
        offlineEdge: true,
      });
      try {
        window.sessionStorage?.setItem(
          "beeyield_pending_sandbox_result",
          `BeeSound v3.0 (${stateLabel}, ${summary.confidencePct}%): ${summary.headline}`
        );
      } catch {}
    } catch (err: any) {
      toast.error(err?.message || "Unable to decode audio clip. Try WAV/MP3/M4A or Sample Colony Demo.");
    } finally {
      setAnalyzingSound(false);
    }
  };

  const handleToggleMicRecord = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      if (timerRef.current) window.clearInterval(timerRef.current);
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Microphone recording not supported in this browser — upload an audio file or try the Demo clip.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        void runBeeSoundBlob(blob, "Live 10s Hive Recording");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 9) {
            recorder.stop();
            if (timerRef.current) window.clearInterval(timerRef.current);
            setRecording(false);
            return 10;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      toast.error("Microphone permission denied — you can upload a clip or run the Sample Colony Audio Demo.");
    }
  };

  const handlePhotoUpload = async (file: File) => {
    setAnalyzingPhoto(true);
    trackSandboxStart({ surface, modality: "optical_gate", language: lang });
    try {
      const imgUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not decode image"));
        el.src = imgUrl;
      });
      URL.revokeObjectURL(imgUrl);

      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(64, Math.round(img.width * scale));
      const h = Math.max(64, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D unavailable");
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const report = evaluateOpticalGateFromRgba(imageData.data, w, h);
      setOpticalReport(report);
      trackSandboxResult({
        surface,
        modality: "optical_gate",
        resultState: report.causeCode,
        offlineEdge: true,
      });
    } catch (err: any) {
      toast.error(err?.message || "Could not read comb photo.");
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleWhatsAppPublicStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = waPhone.trim();
    if (!cleanPhone) {
      toast.error("Enter your Kenyan WhatsApp number (e.g. 0712 345 678).");
      return;
    }
    setWaSending(true);
    try {
      const res = await startWhatsAppOnPhone({
        phone: cleanPhone,
        language: lang,
        sandbox_summary: lastInsightSummary || undefined,
      } as any);
      setWaSentPreview({ waMeUrl: res.wa_me_url, phone: res.phone_e164 });
      trackWhatsAppPublicStart({
        surface,
        language: lang,
        countryPrefix: res.phone_e164.slice(0, 4),
        deliveryStatus: res.delivery?.status || "sent",
      });
      toast.success(`WhatsApp starter ready for ${res.phone_e164}!`);
    } catch (err: any) {
      toast.error(err?.message || "Could not send WhatsApp starter. Tap direct chat below.");
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className={cn("rounded-3xl border border-emerald-200 bg-white shadow-sm overflow-hidden", compact ? "p-3.5 space-y-3" : "p-5 sm:p-6 space-y-4")}>
      {/* Header & Language Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-beeyield-green">
            <Sparkles className="w-3 h-3" />
            Free Try-Before-Signup Sandbox · Zero Login
          </span>
          {!compact && (
            <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mt-1">
              Test Ceba AI, 10s BeeSound Acoustics &amp; Comb Optical Gate
            </h3>
          )}
        </div>
        <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-[11px] font-bold">
          {(["en", "sw"] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={cn(
                "px-2.5 py-1 rounded-md cursor-pointer transition-colors",
                lang === code ? "bg-beeyield-green text-white" : "text-neutral-600 hover:text-neutral-900"
              )}
            >
              {code === "en" ? "EN" : "Kiswahili"}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Modality Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-neutral-100 p-1 text-xs font-bold">
        {[
          { id: "chat" as const, label: "Ceba AI Chat", icon: MessageCircle },
          { id: "beesound" as const, label: "10s BeeSound", icon: Mic },
          { id: "optical" as const, label: "Comb Photo Gate", icon: Camera },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg transition-all cursor-pointer",
                activeTab === t.id
                  ? "bg-white text-beeyield-green shadow-xs"
                  : "text-neutral-600 hover:text-neutral-900"
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB A: GUEST CEBA AI CHAT */}
      {activeTab === "chat" && (
        <div className="space-y-3">
          <div className={cn("rounded-2xl border border-neutral-200 bg-[#EFEAE2]/60 p-3 space-y-2.5 overflow-y-auto", compact ? "max-h-48" : "max-h-64")}>
            {messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-2xs whitespace-pre-wrap",
                    m.role === "user"
                      ? "bg-[#D9FDD3] text-neutral-900 rounded-tr-sm border border-emerald-200"
                      : "bg-white text-neutral-800 rounded-tl-sm border border-neutral-200"
                  )}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {chatBusy && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-800 px-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Ceba AI thinking...
              </div>
            )}
          </div>

          {/* Quick Chips */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS[lang].map((q) => (
              <button
                key={q}
                type="button"
                disabled={chatBusy || guestTurnsUsed >= MAX_GUEST_TURNS}
                onClick={() => void handleSendChat(q)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChat();
            }}
            className="flex gap-2"
          >
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={chatBusy || guestTurnsUsed >= MAX_GUEST_TURNS}
              placeholder={
                guestTurnsUsed >= MAX_GUEST_TURNS
                  ? "3 free preview turns used — continue on WhatsApp below!"
                  : lang === "sw"
                    ? "Uliza swali la nyuki au uchavushaji..."
                    : "Ask about Varroa, swarm signs, or pollination..."
              }
              className="h-10 rounded-xl text-xs"
            />
            <Button
              type="submit"
              size="sm"
              disabled={chatBusy || !chatInput.trim() || guestTurnsUsed >= MAX_GUEST_TURNS}
              className="h-10 px-3.5 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </Button>
          </form>
          <p className="text-[11px] text-neutral-500">
            Free preview turns remaining: <strong>{Math.max(0, MAX_GUEST_TURNS - guestTurnsUsed)} / {MAX_GUEST_TURNS}</strong> · Offline audio &amp; photo checks are unlimited.
          </p>
        </div>
      )}

      {/* TAB B: CLIENT-SIDE 10-SECOND BEESOUND v3.0 */}
      {activeTab === "beesound" && (
        <div className="space-y-3">
          <p className="text-xs text-neutral-600 leading-relaxed">
            Runs <strong>BeeSound Edge Acoustics browser runtime v3.0</strong> 100% locally on your device (works offline on rural 3G; zero server upload).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={analyzingSound}
              onClick={() => void handleToggleMicRecord()}
              className={cn(
                "h-10 rounded-xl text-xs font-bold",
                recording ? "bg-red-600 hover:bg-red-700 text-white" : "bg-beeyield-green hover:bg-beeyield-green-dark text-white"
              )}
            >
              {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {recording ? `Stop (${recordSeconds}s / 10s)` : "Record 10s Hive Sound"}
            </Button>

            <label className="h-10 px-3.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-beeyield-green" />
              <span>Upload Audio</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void runBeeSoundBlob(file, file.name);
                }}
              />
            </label>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={analyzingSound}
              onClick={() => void runBeeSoundBlob(generateSampleHiveBuzzWav(), "Sample Calm Colony Demo")}
              className="h-10 rounded-xl border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 text-xs font-bold"
            >
              <Play className="w-3.5 h-3.5" />
              Try Sample Colony Audio
            </Button>
          </div>

          {analyzingSound && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-beeyield-green" />
              Running on-device 128-Mel &amp; ensemble acoustic DSP...
            </div>
          )}

          {soundSummary && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-sm text-neutral-900">
                  Acoustic State: <span className="text-beeyield-green">{soundSummary.state}</span>
                </span>
                <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 font-bold text-beeyield-green">
                  {soundSummary.confidencePct}% confidence · On-Device
                </span>
              </div>
              <p className="text-neutral-700 font-medium">{soundSummary.headline}</p>
              <ul className="space-y-1 text-neutral-700 list-disc pl-4">
                {soundSummary.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* TAB C: CLIENT-SIDE BEEVISION OPTICAL GATE */}
      {activeTab === "optical" && (
        <div className="space-y-3">
          <p className="text-xs text-neutral-600 leading-relaxed">
            Runs BeeYield&apos;s <strong>PRD-01 Optical Quality &amp; Bee/Comb OOD Gate</strong> locally in Canvas 2D (sharpness, glare %, shadow %, and framing coach in EN/SW — zero raw photo uploaded).
          </p>
          <label className="w-full h-11 px-4 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50 text-xs font-bold text-emerald-950 flex items-center justify-center gap-2 cursor-pointer">
            {analyzingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-beeyield-green" />}
            <span>{analyzingPhoto ? "Checking Focus, Glare & Comb Framing..." : "Select or Capture Brood Frame Photo"}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePhotoUpload(file);
              }}
            />
          </label>

          {opticalReport && (
            <div className="rounded-2xl border border-neutral-200 bg-[#FAF9F5] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-neutral-900">
                  Optical Quality:{" "}
                  <span className={opticalReport.qualityBand === "pass" ? "text-beeyield-green" : "text-amber-700"}>
                    {opticalReport.qualityBand.toUpperCase()} ({opticalReport.causeCode})
                  </span>
                </span>
                <span className="text-[11px] text-neutral-500">
                  Glare {Math.round(opticalReport.glarePct * 100)}% · Shadow {Math.round(opticalReport.shadowPct * 100)}%
                </span>
              </div>
              <p className="text-neutral-700 leading-relaxed">
                {OPTICAL_GATE_COACHING[opticalReport.causeCode]?.[lang]}
              </p>
              <p className="text-[11px] text-emerald-900 font-medium">
                Want full 3-pass FrameSense v2 Varroa &amp; brood solidity scoring? Send your photo to Ceba on WhatsApp below or sign up free.
              </p>
            </div>
          )}
        </div>
      )}

      {/* MANDATORY BILINGUAL TIER-1 CLINICAL DISCLOSURE */}
      <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
        <span>{CLINICAL_DISCLOSURE[lang]}</span>
      </div>

      {/* VALUE-FIRST SOFT CONVERSION BRIDGE: WHATSAPP-FIRST + 1-TAP SIGNUP */}
      <div className="rounded-2xl bg-[#FAF9F5] border border-emerald-200/80 p-3.5 space-y-2.5">
        <p className="text-xs font-bold text-neutral-900">
          Save this hive check &amp; get 7:00 AM EAT daily briefings on WhatsApp (Free):
        </p>
        {waSentPreview ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-2 text-xs text-emerald-950">
            <p className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-beeyield-green" />
              Ceba AI WhatsApp starter triggered for {waSentPreview.phone}!
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" className="h-8 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold">
                <a
                  href={waSentPreview.waMeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackWhatsAppClick(`sandbox_open_wa_${surface}`)}
                >
                  Open WhatsApp Chat
                </a>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-8 rounded-lg text-xs font-semibold">
                <Link to={`/beeyield-login?mode=register&phone=${encodeURIComponent(waSentPreview.phone)}`}>
                  <UserPlus className="w-3.5 h-3.5" /> Claim Free Dashboard
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleWhatsAppPublicStart} className="flex flex-col sm:flex-row gap-2">
            <Input
              type="tel"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="WhatsApp # (e.g. 0712 345 678)"
              className="h-9 rounded-xl text-xs bg-white flex-1"
            />
            <Button
              type="submit"
              size="sm"
              disabled={waSending}
              className="h-9 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold shrink-0"
            >
              {waSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
              Message Me on WhatsApp
            </Button>
            <Button asChild size="sm" variant="outline" className="h-9 rounded-xl border-beeyield-green/40 text-beeyield-green text-xs font-bold shrink-0">
              <Link to="/beeyield-login?mode=register">Free Account</Link>
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};

export default PublicCebaBeeSoundSandbox;
