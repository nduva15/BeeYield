import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deferInputTask, yieldToNextPaint } from "@/lib/yieldToMain";
import {
  X, AudioWaveform, Mic, Square, Upload, Loader2, Sparkles, Save, Trash2,
  Activity, ShieldAlert, Radio, Crown, FileDown, Cpu, Info, AlertTriangle,
  TrendingUp, CheckCircle2, ClipboardCheck, ChevronDown, ChevronUp, Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { subscribeToBeeYieldDataUpdates } from "@/lib/beeyield-data-sync";
import { useDeviceId } from "@/hooks/use-device-id";
import {
  analyzeBlobPollinationPam,
  type AnalysisResult,
  type DiseaseRisk,
  type PollinationPamScreenReport,
} from "@/lib/bee-sound";
import { analyzeBlobOffThread } from "@/lib/bee-sound-worker-client";
import {
  enqueueAcousticScan,
  flushAcousticOfflineQueue,
  getResolvedServerScanId,
  listQueuedAcousticItems,
} from "@/lib/bee-sound-offline-queue";
import { pushCebaAcousticNotification } from "@/services/cebaDailyBriefingService";
import { supabaseBeeYield } from "@/lib/supabase";
import { computeHiveBaselineDrift, type HistoricalAcousticScan } from "@/lib/bee-sound-baseline";
import { MODEL_META } from "@/lib/bee-sound-model";
import { downloadReportPdf, safeName, type ReportSection } from "@/lib/report-pdf";
import { streamBeeGpt } from "@/lib/beegpt-stream";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { toast } from "sonner";
import { autoSyncRecord } from "@/lib/integration-sync";
import { useAuth } from "@/contexts/AuthContext";
import beeyieldService from "@/services/beeyieldService";
import {
  getEdgeRuntimeStatus,
  loadEdgeAcousticRuntime,
  type AcousticConditioningContext,
  type BeeSubspecies,
  type EdgeRuntimeStatus,
  type HiveBoxType,
  type MicPlacement,
} from "@/lib/bee-sound-runtime";
import { LiveAcousticCoach, type LiveQualityMetrics } from "@/lib/bee-sound-live-coach";
import {
  buildCebaAcousticPrompt,
  buildDeterministicCebaAcousticBriefing,
  computeApiaryCrossHiveDifferential,
  getFieldTriageQuestions,
  type RecentInspectionSummary,
} from "@/lib/bee-sound-ceba";
import {
  AcousticDomainControls,
  CebaTriageChecklistStrip,
  GroundTruthVerificationCard,
  LiveQualityCoachStrip,
} from "@/components/beeyield/AcousticV3Extensions";
import { MultiHorizonSwarmCard } from "@/components/beeyield/MultiHorizonSwarmCard";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import { buildAcousticPlaybook } from "@/lib/beekeeper-playbook";
import { useLanguage } from "@/contexts/LanguageContext";
import { useViewMode } from "@/contexts/ViewModeContext";

type SavedAnalysis = {
  id: string;
  hive_label: string;
  recorded_at: string;
  duration_sec: number;
  health_state: string;
  health_confidence: number;
  piping_detected: boolean;
  piping_confidence: number;
  segments: number;
  features?: HistoricalAcousticScan["features"];
  disease_predictions: unknown;
  ai_insights: string | null;
  notes: string | null;
};

type Disease = Partial<DiseaseRisk> & {
  name: string;
  score: number;
  severity: string;
  rationale: string;
  acousticMarker: string;
};

function stateTone(s: string) {
  if (s === "Healthy") return "text-emerald-400 border-emerald-500/30 bg-emerald-500/10";
  if (s === "Swarming") return "text-honey border-honey/30 bg-honey/10";
  if (s === "Queenless") return "text-orange-400 border-orange-500/30 bg-orange-500/10";
  return "text-red-400 border-red-500/30 bg-red-500/10";
}

function sevTone(s: string) {
  if (s === "high") return "text-red-400 bg-red-500/10 border-red-500/30";
  if (s === "moderate") return "text-honey bg-honey/10 border-honey/30";
  return "text-emerald-400 bg-emerald-500/10 border-emerald-500/30";
}

function auditPdf(opts: {
  hive: string;
  when: string;
  state: string;
  confidence: number;
  segments: number;
  durationSec: number;
  piping: string;
  diseases: Disease[];
  qualitySummary?: string;
  fundamentalSummary?: string;
  baselineSummary?: string;
  notes?: string | null;
  ai?: string | null;
}) {
  const sections: ReportSection[] = [
    {
      type: "kv",
      heading: "Result",
      rows: [
        ["Beekeeper", "Apiary Owner"],
        ["Hive", opts.hive],
        ["Recorded at", opts.when],
        ["Health state", opts.state],
        ["Confidence", `${(opts.confidence * 100).toFixed(1)}%`],
        ["Queen piping", opts.piping],
        ["Clip length", `${opts.durationSec.toFixed(1)} s`],
        ["Windows scored", String(opts.segments)],
        ...(opts.qualitySummary ? [["Signal quality", opts.qualitySummary] as [string, string]] : []),
        ...(opts.fundamentalSummary ? [["YIN fundamental pitch", opts.fundamentalSummary] as [string, string]] : []),
        ...(opts.baselineSummary ? [["Per-hive longitudinal drift", opts.baselineSummary] as [string, string]] : []),
      ],
    },
    ...(opts.diseases.length > 0
      ? [{
        type: "bars" as const,
        heading: "Bioacoustic findings & inspection advisories",
        rows: opts.diseases.map((d) => ({
          label: `${d.name} (${d.severity}${d.evidenceTier === "correlative-advisory" ? " · physical check" : ""})`,
          pct: d.score,
        })),
      },
      {
        type: "list" as const,
        heading: "Acoustic evidence & provenance tier",
        items: opts.diseases.map(
          (d) =>
            `${d.name} [${d.evidenceTier === "validated-acoustic" ? "Validated acoustic" : "Correlative advisory"}]: ${d.acousticMarker} — ${d.rationale}`,
        ),
      }]
      : []),
    {
      type: "kv",
      heading: "Ceba AI Sound Analysis",
      rows: [
        ["System", MODEL_META.name],
        ["Runs on", MODEL_META.runsOn],
        ["Screening process", MODEL_META.pipeline],
        ["Classes", MODEL_META.classes.join(", ")],
      ],
    },
    { type: "text", heading: "How the confidence score is computed", body: MODEL_META.confidence.headline },
    { type: "list", heading: "Scoring steps", items: [...MODEL_META.confidence.steps] },
    { type: "list", heading: "Reading the score", items: [...MODEL_META.confidence.reading] },
    { type: "text", heading: "Limitations", body: `${MODEL_META.weights}\n\n${MODEL_META.confidence.caveat}` },
    ...(opts.notes ? [{ type: "text" as const, heading: "Notes", body: opts.notes }] : []),
    ...(opts.ai ? [{ type: "text" as const, heading: "AI interpretation", body: opts.ai }] : []),
  ];
  downloadReportPdf({
    kind: "acoustic audit",
    title: `Acoustic audit — ${opts.hive}`,
    subtitle: `Recorded ${opts.when} · ${opts.durationSec.toFixed(1)} s · ${opts.segments} scored window(s)`,
    badge: `${opts.state.toUpperCase()} · ${(opts.confidence * 100).toFixed(0)}%`,
    fileName: `beeyield-acoustic-${safeName(opts.hive)}-${safeName(opts.when)}.pdf`,
    sections,
  });
}

function ModelCard() {
  return (
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer text-xs font-semibold text-honey flex items-center gap-1.5">
        <Cpu className="w-3.5 h-3.5" /> How Ceba AI Sound Analysis &amp; confidence work
      </summary>
      <div className="mt-3 space-y-3 text-xs text-muted-foreground">
        <div className="grid sm:grid-cols-2 gap-2">
          {[
            ["System", MODEL_META.name],
            ["Runs on", MODEL_META.runsOn],
            ["States", MODEL_META.classes.join(" · ")],
            ["Noise gate", MODEL_META.gate],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-border bg-background p-2">
              <p className="text-xs uppercase tracking-wide text-muted-foreground/70">{k}</p>
              <p className="text-foreground">{v}</p>
            </div>
          ))}
        </div>
        <p><span className="text-foreground font-medium">Screening process: </span>{MODEL_META.pipeline}</p>
        <div className="rounded-lg border border-honey/25 bg-honey/5 p-3">
          <p className="text-foreground font-medium flex items-center gap-1.5 mb-1"><Info className="w-3.5 h-3.5 text-honey" /> Confidence</p>
          <p>{MODEL_META.confidence.headline}</p>
          <ol className="mt-2 space-y-1 list-decimal list-inside">
            {MODEL_META.confidence.steps.map((t) => <li key={t}>{t}</li>)}
          </ol>
          <ul className="mt-2 space-y-1 list-disc list-inside">
            {MODEL_META.confidence.reading.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
        <p className="opacity-80">{MODEL_META.weights}</p>
        <p className="text-honey">{MODEL_META.confidence.caveat}</p>
      </div>
    </details>
  );
}

export default function SoundAnalysis({
  isOpen,
  onClose,
  embedded = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { isProView } = useViewMode();
  const locale: "en" | "sw" = (language || "").toLowerCase().startsWith("sw") ? "sw" : "en";
  const deviceId = useDeviceId();
  const [showTechMetrics, setShowTechMetrics] = useState<boolean>(isProView);
  const [hiveLabel, setHiveLabel] = useState("BY-H001");
  const [userHives, setUserHives] = useState<Array<{ id: string; code: string; name?: string; apiary_name?: string }>>([]);
  const [isCustomHive, setIsCustomHive] = useState(false);
  const [notes, setNotes] = useState("");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [captureMode, setCaptureMode] = useState<"in_hive" | "orchard_pollination">("in_hive");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [pamReport, setPamReport] = useState<PollinationPamScreenReport | null>(null);
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<SavedAnalysis[]>([]);
  const [savedScanId, setSavedScanId] = useState<string | null>(null);
  const [subspecies, setSubspecies] = useState<BeeSubspecies>("apis_mellifera_scutellata");
  const [hiveType, setHiveType] = useState<HiveBoxType>("Langstroth");
  const [micPlacement, setMicPlacement] = useState<MicPlacement>("entrance");
  const [ambientTemp, setAmbientTemp] = useState<string>("26");
  const [runtimeStatus, setRuntimeStatus] = useState<EdgeRuntimeStatus>(() => getEdgeRuntimeStatus());
  const [liveMetrics, setLiveMetrics] = useState<LiveQualityMetrics | null>(null);
  const [triageAnswers, setTriageAnswers] = useState<Record<string, string>>({});
  const [recentInspections, setRecentInspections] = useState<RecentInspectionSummary[]>([]);
  const coachRef = useRef<LiveAcousticCoach | null>(null);

  useEffect(() => {
    setShowTechMetrics(isProView);
  }, [isProView]);

  const acousticPlaybook = useMemo(() => {
    if (!result) return null;
    const stateForPlaybook = result.health.inconclusive ? "inconclusive" : result.health.state;
    return buildAcousticPlaybook(stateForPlaybook, result.health.confidence, {
      queenPiping: result.piping.detected,
      tooting: result.piping.tootingEvents > 0,
      quacking: result.piping.quackingEvents > 0,
      snr_db: `${result.quality.snrDb.toFixed(1)} dB`,
      hnr: `${result.quality.hnrDb.toFixed(1)} dB`,
      ...(result.aggregate.fundamentalHz > 0
        ? { pitch_f0_hz: `${result.aggregate.fundamentalHz.toFixed(0)} Hz` }
        : {}),
      osbh_ratio: result.osbh.ratio.toFixed(2),
    });
  }, [result]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    const fetchHives = async () => {
      try {
        const options: Array<{ id: string; code: string; name?: string; apiary_name?: string }> = [];
        const seen = new Set<string>();

        const addOption = (id: string, code: string, name?: string, apiary_name?: string) => {
          const cleanCode = (code || id || "").trim().toUpperCase();
          if (cleanCode && !seen.has(cleanCode)) {
            seen.add(cleanCode);
            options.push({
              id: String(id || cleanCode),
              code: cleanCode,
              name: name && name !== cleanCode ? name : undefined,
              apiary_name,
            });
          }
        };

        // 1. Fetch user-specific hives from Supabase
        if (user?.id) {
          try {
            const { data: sbHives } = await (supabase as any)
              .from("hives")
              .select("id, name, hive_code, apiary_id, apiaries(name)")
              .eq("user_id", user.id)
              .limit(100);

            if (Array.isArray(sbHives)) {
              for (const h of sbHives) {
                addOption(h.id, h.hive_code || h.name, h.name, h.apiaries?.name);
              }
            }
          } catch {
            // non-blocking
          }
        }

        // 2. Fetch from local cache or local storage
        try {
          const cached = localStorage.getItem("beeyield_cached_hives") || localStorage.getItem("beeyield_hives");
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              for (const h of parsed) {
                if (!user?.id || !h.user_id || h.user_id === user.id) {
                  addOption(h.id, h.hive_code || h.name, h.name, h.apiary_name || h.apiary);
                }
              }
            }
          }
        } catch { }

        // 3. Fallback to beeyieldService.getHives()
        try {
          const svcHives = await beeyieldService.getHives();
          if (Array.isArray(svcHives)) {
            for (const h of svcHives) {
              if (!user?.id || !(h as any).user_id || (h as any).user_id === user.id) {
                addOption(h.id, h.hive_code || (h as any).name, (h as any).name, (h as any).apiary_name);
              }
            }
          }
        } catch { }

        if (!mounted) return;
        setUserHives(options);

        if (options.length > 0) {
          setHiveLabel((curr) => (curr && options.some((o) => o.code === curr) ? curr : options[0].code));
        }
      } catch (err) {
        console.error("Failed to load hives for SoundAnalysis:", err);
      }
    };

    void fetchHives();
    const unsubscribe = subscribeToBeeYieldDataUpdates(() => {
      void fetchHives();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [user]);

  const conditioning = useMemo<AcousticConditioningContext>(() => {
    const n = Number(ambientTemp);
    return {
      subspecies,
      hiveType,
      micPlacement,
      ambientTempC: ambientTemp.trim() !== "" && Number.isFinite(n) ? n : null,
      recordedHour: new Date().getHours(),
    };
  }, [subspecies, hiveType, micPlacement, ambientTemp]);

  const activeHiveObj = useMemo(
    () => userHives.find((h) => h.code === hiveLabel || h.id === hiveLabel) || null,
    [userHives, hiveLabel],
  );

  useEffect(() => {
    void loadEdgeAcousticRuntime().then(setRuntimeStatus);
  }, []);

  useEffect(() => {
    if (!activeHiveObj?.id || !user?.id) {
      setRecentInspections([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await (supabase as any)
          .from("inspections")
          .select("id,date,health_status,health_rating,queen_seen,eggs_seen,queen_cells_seen,varroa_mite_count,brood_pattern,notes")
          .eq("hive_id", activeHiveObj.id)
          .order("date", { ascending: false })
          .limit(3);
        if (!cancelled && Array.isArray(data)) setRecentInspections(data);
      } catch {
        if (!cancelled) setRecentInspections([]);
      }
    })();
    return () => { cancelled = true; };
  }, [activeHiveObj?.id, user?.id]);

  const activeSb = (supabaseBeeYield || supabase) as any;
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const loadHistory = useCallback(async () => {
    let query = activeSb
      .from("sound_analyses")
      .select("id,hive_label,recorded_at,duration_sec,health_state,health_confidence,piping_detected,piping_confidence,mic_placement,segments,features,disease_predictions,ai_insights,notes")
      .order("recorded_at", { ascending: false })
      .limit(40);
    if (user?.id) {
      query = query.eq("user_id", user.id);
    } else {
      query = query.eq("device_id", deviceId);
    }
    const { data } = await query;
    setHistory((data as SavedAnalysis[]) ?? []);
  }, [activeSb, deviceId, user?.id]);

  // Auto-flush offline IndexedDB acoustic queue whenever connectivity returns
  useEffect(() => {
    if (!user?.id) {
      setPendingOfflineCount(0);
      return;
    }
    const refreshQueue = async () => {
      const queued = await listQueuedAcousticItems(user.id);
      setPendingOfflineCount(queued.length);
      if (queued.length > 0 && typeof navigator !== "undefined" && navigator.onLine) {
        const res = await flushAcousticOfflineQueue(activeSb, user.id);
        setPendingOfflineCount(res.remaining);
        if (res.resolvedIds && Object.keys(res.resolvedIds).length > 0) {
          setSavedScanId((curr) => (curr && res.resolvedIds[curr] ? res.resolvedIds[curr] : curr));
        }
        if (res.synced > 0) {
          toast.success(`Synced ${res.synced} offline acoustic record(s) to cloud`);
          void loadHistory();
        }
      }
    };
    void refreshQueue();
    const onOnline = () => { void refreshQueue(); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [activeSb, loadHistory, user?.id]);

  const baselineDrift = useMemo(
    () => (result ? computeHiveBaselineDrift(result, hiveLabel, history, new Date(), micPlacement) : null),
    [result, hiveLabel, history, micPlacement],
  );

  const crossHiveDiff = useMemo(
    () =>
      result
        ? computeApiaryCrossHiveDifferential(
            hiveLabel,
            result.health.inconclusive ? "Inconclusive" : result.health.state,
            history,
          )
        : null,
    [result, hiveLabel, history],
  );

  const triageQuestions = useMemo(
    () => (result ? getFieldTriageQuestions(result) : []),
    [result],
  );

  useEffect(() => { if (isOpen) void loadHistory(); }, [isOpen, loadHistory]);

  const stopEverything = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    rafRef.current = null;
    timerRef.current = null;
    coachRef.current?.stop();
    coachRef.current = null;
    setLiveMetrics(null);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
  }, []);

  useEffect(() => () => stopEverything(), [stopEverything]);
  useEffect(() => { if (!isOpen) stopEverything(); }, [isOpen, stopEverything]);

  const drawLive = (analyser: AnalyserNode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const buf = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(buf);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const bars = 72;
      const step = Math.floor(buf.length / bars);
      for (let i = 0; i < bars; i++) {
        let v = 0;
        for (let j = i * step; j < (i + 1) * step; j++) v = Math.max(v, buf[j]);
        const bh = Math.max(2, (v / 255) * h * 0.92);
        const x = (i / bars) * w;
        ctx.fillStyle = `hsl(${42 - (v / 255) * 20} 95% ${45 + (v / 255) * 20}%)`;
        ctx.fillRect(x + 1, (h - bh) / 2, w / bars - 2, bh);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  };

  const drawStatic = useCallback((wave: number[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const peak = Math.max(...wave, 0.001);
    wave.forEach((v, i) => {
      const bh = Math.max(2, (v / peak) * h * 0.9);
      const x = (i / wave.length) * w;
      ctx.fillStyle = "hsl(42 95% 55% / 0.85)";
      ctx.fillRect(x, (h - bh) / 2, Math.max(1, w / wave.length - 1), bh);
    });
  }, []);

  useEffect(() => {
    if (captureMode === "orchard_pollination" && pamReport) drawStatic(pamReport.waveform);
    else if (captureMode === "in_hive" && result) drawStatic(result.waveform);
  }, [captureMode, result, pamReport, drawStatic]);

  const runAnalysis = async (blob: Blob) => {
    startTransition(() => {
      setAnalyzing(true);
      setAiText("");
      setSavedScanId(null);
      setTriageAnswers({});
    });
    await yieldToNextPaint();
    try {
      const loadedStatus = await loadEdgeAcousticRuntime().catch(() => getEdgeRuntimeStatus());
      setRuntimeStatus(loadedStatus);

      if (captureMode === "orchard_pollination") {
        const pam = await analyzeBlobPollinationPam(blob);
        setResult(null);
        setPamReport(pam);
        toast.success(
          `Orchard PAM gate complete — ${pam.validWindows}/${pam.totalWindows} clean 1-s window(s) (DSP screening only; PAM weights not loaded)`,
        );
        return;
      }

      setPamReport(null);
      const res = await analyzeBlobOffThread(blob, conditioning);
      setResult(res);
      setRuntimeStatus(res.runtimeStatus ?? loadedStatus);
      toast.success(
        res.health.inconclusive
          ? "Recording inconclusive — see quality guidance"
          : `Acoustic scan complete — ${res.health.state} (${Math.round(res.health.confidence * 100)}%)`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not decode this audio");
    } finally {
      setAnalyzing(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const AC: typeof AudioContext =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      drawLive(analyser);
      const coach = new LiveAcousticCoach();
      coachRef.current = coach;
      coach.start(stream, (m) => setLiveMetrics(m));

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedMime =
        typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
          : undefined;
      const rec = supportedMime ? new MediaRecorder(stream, { mimeType: supportedMime }) : new MediaRecorder(stream);
      const effectiveMime = supportedMime || rec.mimeType || "audio/webm";
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: effectiveMime });
        stopEverything();
        void runAnalysis(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch (err: any) {
      stopEverything();
      setRecording(false);
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        toast.error("Microphone permission denied");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        toast.error("No microphone detected on this device");
      } else {
        toast.error(err?.message || "Could not start audio recorder on this browser");
      }
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    } else {
      stopEverything();
    }
    setRecording(false);
  };

  const runAi = async () => {
    if (!result) return;
    setAiLoading(true);
    setAiText("");
    const drift = baselineDrift ?? computeHiveBaselineDrift(result, hiveLabel, history, new Date(), micPlacement);
    const crossHive =
      crossHiveDiff ??
      computeApiaryCrossHiveDifferential(
        hiveLabel,
        result.health.inconclusive ? "Inconclusive" : result.health.state,
        history,
      );
    const packet = {
      hiveLabel: hiveLabel || "Hive",
      apiaryName: activeHiveObj?.apiary_name,
      analysis: result,
      drift,
      conditioning,
      runtime: runtimeStatus,
      recentInspections,
      crossHive,
    };
    const prompt = buildCebaAcousticPrompt(packet, {
      ...triageAnswers,
      ...(notes.trim() ? { beekeeper_notes: notes.trim() } : {}),
    });
    try {
      const { data: sessionData } = await activeSb.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (accessToken) {
        const apiRes = await fetch("/api/v1/acoustic/ceba-triage", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ prompt }),
        });
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data?.ok && data?.analysis) {
            setAiText(data.analysis);
            setAiLoading(false);
            return;
          }
        }
      }
    } catch {
      // Fall through to streaming Ceba AI
    }
    try {
      const streamed = await streamBeeGpt(prompt, setAiText);
      if (!streamed || streamed.trim().length < 40) {
        setAiText(buildDeterministicCebaAcousticBriefing(packet));
      }
    } catch {
      setAiText(buildDeterministicCebaAcousticBriefing(packet));
    } finally {
      setAiLoading(false);
    }
  };

  const save = async () => {
    if (!result) return;
    setSaving(true);
    const payload = {
      ...(user?.id ? { user_id: user.id } : {}),
      ...(activeHiveObj?.id && /^[0-9a-f-]{36}$/i.test(activeHiveObj.id) ? { hive_id: activeHiveObj.id } : {}),
      device_id: deviceId,
      hive_label: hiveLabel,
      duration_sec: result.durationSec,
      sample_rate: result.sampleRate,
      segments: result.segments.length,
      health_state: result.health.inconclusive ? "Inconclusive" : result.health.state,
      health_confidence: result.health.confidence,
      piping_detected: result.piping.detected,
      piping_confidence: result.piping.confidence,
      inference_mode: result.inferenceMode,
      hive_type: hiveType,
      subspecies,
      mic_placement: micPlacement,
      ambient_temp_c: conditioning.ambientTempC ?? null,
      baseline_drift_score: baselineDrift?.status === "ready" ? baselineDrift.driftScore : null,
      model_version: result.runtimeStatus?.version ?? runtimeStatus.version,
      features: {
        aggregate: result.aggregate,
        quality: result.quality,
        species: result.species,
        probabilities: result.health.probabilities,
        beeConfidence: result.health.beeConfidence,
        windowsAnalyzed: result.health.windowsAnalyzed,
        windowsRejected: result.health.windowsRejected,
        piping: result.piping,
        hissing: result.hissing,
        osbh: result.osbh,
        osbhRatio: result.osbh.ratio,
        mfcc: result.segments[0]?.mfcc ?? [],
        spectrum: result.spectrum,
      },
      disease_predictions: result.diseases,
      ai_insights: aiText || null,
      notes: notes || null,
    };

    if (typeof navigator !== "undefined" && !navigator.onLine && user?.id) {
      const localId = await enqueueAcousticScan(user.id, payload);
      if (localId) setSavedScanId(localId);
      setPendingOfflineCount((c) => c + 1);
      setSaving(false);
      toast.info("Offline: scan saved locally and queued for automatic cloud sync");
      return;
    }

    const { data: saved, error } = await activeSb.from("sound_analyses").insert(payload).select("id").single();
    setSaving(false);
    if (error) {
      if (user?.id) {
        const localId = await enqueueAcousticScan(user.id, payload);
        if (localId) setSavedScanId(localId);
        setPendingOfflineCount((c) => c + 1);
        toast.info("Network unavailable — scan queued offline and will auto-sync");
      } else {
        toast.error(error.message);
      }
      return;
    }
    if (saved?.id) setSavedScanId(saved.id);
    if (user?.id) {
      pushCebaAcousticNotification(user.id, {
        hiveLabel,
        healthState: result.health.inconclusive ? "Inconclusive" : result.health.state,
        confidence: result.health.confidence,
        pipingDetected: result.piping.detected,
        driftScore: baselineDrift?.status === "ready" ? baselineDrift.driftScore : null,
        driftSeverity: baselineDrift?.severity,
      });
    }
    toast.success("Scan archived");
    void autoSyncRecord({
      deviceId,
      kind: "acoustic",
      recordId: saved?.id ?? crypto.randomUUID(),
      hiveLabel: hiveLabel,
      title: `Acoustic audit — ${result.health.state} (${(result.health.confidence * 100).toFixed(0)}% confidence)`,
      summary: result.diseases.slice(0, 3).map((d) => `${d.name} ${(d.score * 100).toFixed(0)}%`).join("; "),
      status: result.health.state,
      occurredAt: new Date().toISOString().slice(0, 10),
      metrics: {
        durationSec: result.durationSec,
        windowsAnalyzed: result.health.windowsAnalyzed,
        beePresence: Number((result.health.beeConfidence * 100).toFixed(0)),
        pipingDetected: result.piping.detected,
        centroidHz: Math.round(result.aggregate.spectralCentroid),
        species: result.species.name,
      },
    });
    void loadHistory();
  };

  const remove = async (id: string) => {
    await activeSb.from("sound_analyses").delete().eq("id", id);
    void loadHistory();
  };

  if (!isOpen && !embedded) return null;

  return (
    <div className={embedded ? "w-full space-y-6" : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"}>
      <div className={embedded ? "w-full space-y-6" : "max-w-6xl mx-auto p-6"}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <AudioWaveform className="w-7 h-7 text-honey" />
            <div>
              <h1 className="font-sans text-2xl font-bold text-honey">Sound Analysis</h1>
              <p className="text-xs text-muted-foreground">
                On-device bee-sound health &amp; disease detection
              </p>
            </div>
          </div>
          {!embedded && (
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg border border-border hover:bg-card">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scanner */}
        <div className="rounded-xl border border-border bg-card p-5 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-border/60">
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
              <button
                type="button"
                disabled={recording || analyzing}
                onClick={() => setCaptureMode("in_hive")}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors disabled:opacity-50 ${
                  captureMode === "in_hive"
                    ? "bg-honey text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Track A · In-Hive Health
              </button>
              <button
                type="button"
                disabled={recording || analyzing}
                onClick={() => setCaptureMode("orchard_pollination")}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors disabled:opacity-50 ${
                  captureMode === "orchard_pollination"
                    ? "bg-emerald-600 text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Track B · Orchard Pollination PAM
              </button>
            </div>
            <span className="text-xs font-mono text-muted-foreground">
              {isProView
                ? captureMode === "in_hive"
                  ? "In-hive STFT/YIN colony screening"
                  : "pollination-telemetry · dsp-screening-no-pam-weights"
                : captureMode === "in_hive"
                  ? "On-device hive sound check"
                  : "Orchard flower sound check"}
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-3 mb-4">
            <div className="text-xs space-y-1 min-w-[240px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground font-medium">Hive binding</span>
                {isCustomHive ? (
                  <button
                    type="button"
                    onClick={() => setIsCustomHive(false)}
                    className="text-xs text-honey hover:underline"
                  >
                    Select from hives
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCustomHive(true)}
                    className="text-xs text-muted-foreground hover:text-foreground underline decoration-dotted"
                  >
                    Custom code
                  </button>
                )}
              </div>

              {!isCustomHive ? (
                <select
                  value={hiveLabel}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setIsCustomHive(true);
                    } else {
                      setHiveLabel(e.target.value);
                    }
                  }}
                  aria-label="Select user hive"
                  title="Select user hive"
                  className="block w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-honey font-medium"
                >
                  {userHives.map((h) => (
                    <option key={h.id || h.code} value={h.code}>
                      {h.code}{h.name ? ` • ${h.name}` : ''}{h.apiary_name ? ` (${h.apiary_name})` : ''}
                    </option>
                  ))}
                  {userHives.length === 0 && <option value="BY-H001">BY-H001 (Default)</option>}
                  <option value="__custom__">+ Enter custom hive code...</option>
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Enter hive code (e.g. BY-H001)"
                  value={hiveLabel}
                  onChange={(e) => setHiveLabel(e.target.value)}
                  className="block w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-sm font-medium"
                  autoFocus
                />
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-full text-xs border ${recording ? "text-red-400 border-red-500/40 bg-red-500/10" : analyzing ? "text-honey border-honey/40 bg-honey/10" : "text-muted-foreground border-border"}`}>
                {recording ? `Recording ${elapsed}s` : analyzing ? "Analysing off-thread…" : result ? "Scan complete" : "Scanner standby"}
              </span>
              {pendingOfflineCount > 0 && user?.id && (
                <button
                  type="button"
                  disabled={syncingOffline}
                  onClick={async () => {
                    setSyncingOffline(true);
                    const res = await flushAcousticOfflineQueue(activeSb, user.id);
                    setPendingOfflineCount(res.remaining);
                    if (res.resolvedIds && Object.keys(res.resolvedIds).length > 0) {
                      setSavedScanId((curr) => (curr && res.resolvedIds[curr] ? res.resolvedIds[curr] : curr));
                    }
                    setSyncingOffline(false);
                    if (res.synced > 0) {
                      toast.success(`Synced ${res.synced} offline acoustic record(s)`);
                      void loadHistory();
                    } else {
                      toast.info("Still offline — queued items will sync automatically");
                    }
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                >
                  {syncingOffline ? "Syncing…" : `${pendingOfflineCount} offline queued · Sync`}
                </button>
              )}
            </div>
          </div>

          <div className="mb-3 space-y-2.5">
            {captureMode === "in_hive" ? (
              <>
                <AcousticDomainControls
                  subspecies={subspecies}
                  onSubspeciesChange={setSubspecies}
                  hiveType={hiveType}
                  onHiveTypeChange={setHiveType}
                  micPlacement={micPlacement}
                  onMicPlacementChange={setMicPlacement}
                  ambientTemp={ambientTemp}
                  onAmbientTempChange={setAmbientTemp}
                  runtimeStatus={runtimeStatus}
                />
                {(runtimeStatus.checkpointQuarantined || runtimeStatus.beeGateQuarantined) && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-amber-700 dark:text-amber-300">
                        {isProView
                          ? "Neural checkpoint quarantined — deterministic DSP screening active"
                          : "Using verified on-device sound screening"}
                      </p>
                      <p className="text-muted-foreground">
                        {isProView
                          ? `${
                              runtimeStatus.checkpointQuarantined
                                ? `Candidate checkpoint ${runtimeStatus.quarantinedVersion ?? "artifact"} is quarantined (${runtimeStatus.quarantineReason ?? "below 0.65 LOHO Macro-F1 promotion floor"}). Active scoring runs on ${runtimeStatus.engine} (${runtimeStatus.version}) with no unverified neural weights.`
                                : `Active engine: ${runtimeStatus.engine} (${runtimeStatus.version}).`
                            }${
                              runtimeStatus.beeGateQuarantined
                                ? " Deployed TBON bee gate is also quarantined; gain-invariant DSP bee gating is active."
                                : ""
                            }`
                          : "BeeYield uses proven sound-pattern rules on your device and never relies on unverified AI guesses. Always confirm alerts by checking inside the hive."}
                      </p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1.5">
                <p className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  {isProView
                    ? "Track B Orchard & Canopy Pollination PAM (1-s Sliding Environmental Gate)"
                    : "Orchard Blossom Sound Check"}
                </p>
                <p className="text-muted-foreground">
                  {isProView
                    ? "Hold the microphone 15–30 cm from flowering orchard blossoms for 30–60 s in calm air. Each 1-s window is screened against wind flatness (≤ 0.45), cicada/cricket 3.5–7.5 kHz chorus (≤ 2.5×), and rain impulse crest (≤ 18 dB). Trained PAM pollinator weights are not yet loaded — no synthetic buzz counts or PAI values will be fabricated."
                    : "Hold your phone 15–30 cm from flowering trees for 30–60 seconds in calm weather. BeeYield checks that the recording is clear of wind, cicadas, and rain — automated blossom counts are coming soon and are never guessed."}
                </p>
              </div>
            )}
            {recording && <LiveQualityCoachStrip metrics={liveMetrics} />}
          </div>

          <div className="rounded-lg border border-border bg-background p-3 mb-4">
            <canvas ref={canvasRef} width={1100} height={140} className="w-full h-[140px]" />
          </div>

          <div className="flex flex-wrap gap-2">
            {!recording ? (
              <button onClick={startRecording} disabled={analyzing}
                className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50">
                <Mic className="w-3.5 h-3.5" /> Record sample
              </button>
            ) : (
              <button onClick={stopRecording}
                className="px-3 py-2 rounded-lg bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5">
                <Square className="w-3.5 h-3.5" /> Stop & analyse
              </button>
            )}
            <button onClick={() => fileRef.current?.click()} disabled={recording || analyzing}
              className="px-3 py-2 rounded-lg border border-honey/50 text-honey text-xs flex items-center gap-1.5 disabled:opacity-50">
              <Upload className="w-3.5 h-3.5" /> Upload audio
            </button>
            <input ref={fileRef} type="file" accept="audio/*" className="hidden" aria-label="Upload hive audio"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) deferInputTask(() => runAnalysis(f));
              }} />
            {analyzing && <span className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Running DSP chain…</span>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {isProView
              ? captureMode === "in_hive"
                ? "Record 10–30 s at the hive entrance with the phone 10 cm from the flight board. Zero-phase 100 Hz–8 kHz bandpass, STFT (1024/256) Welch PSD, YIN harmonic pitch & HNR, and harmonic overtone-verified queen piping (tooting vs. quacking)."
                : "Orchard PAM mode: record 30–60 s near blooming canopy away from heavy wind or power lines. Evaluates 1-s sliding environmental quality gates (wind flatness, cicada 3.5–7.5 kHz notch, rain crest) under pollination-telemetry provenance."
              : captureMode === "in_hive"
                ? "Record 10–30 seconds holding your phone about 10 cm from the hive entrance in calm weather, shielding the microphone from wind."
                : "Record 30–60 seconds near blooming flowers away from strong wind or power lines to check audio clarity."}
          </p>
        </div>

        {/* Track B Orchard Pollination PAM Results */}
        {captureMode === "orchard_pollination" && pamReport && (
          <div className="space-y-4 mb-6">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-700 dark:text-amber-300">
                  {isProView
                    ? `DSP Environmental Screening Only · PAM Neural Weights Not Loaded (${pamReport.domainValidationStatus})`
                    : "Audio Clarity Check Only — Pollination Score Coming Soon"}
                </p>
                <p className="text-muted-foreground">
                  {isProView
                    ? pamReport.disclosure
                    : "This clip passed the outdoor background-noise check. Automated orchard pollinator counting is still being validated, so no pollination index is guessed."}
                </p>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-600 dark:text-emerald-400">
                <span className="text-xs uppercase tracking-wide opacity-80">Clean recording seconds</span>
                <p className="mt-1 font-sans text-2xl font-bold">
                  {pamReport.validWindows} / {pamReport.totalWindows}
                </p>
                <p className="text-xs opacity-80">{pamReport.durationSec}s recorded</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-xs uppercase tracking-wide text-muted-foreground">Noisy seconds skipped</span>
                <p className="mt-1 font-sans text-2xl font-bold text-amber-500">
                  {pamReport.rejectedNoiseWindows}
                </p>
                <p className="text-xs text-muted-foreground">
                  Wind {pamReport.rejectionBreakdown.windFlatness} · Insects {pamReport.rejectionBreakdown.cicadaChorus} · Rain {pamReport.rejectionBreakdown.rainImpulse} · Quiet {pamReport.rejectionBreakdown.nearSilent}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-xs uppercase tracking-wide text-muted-foreground">Pollination score</span>
                <p className="mt-1 font-sans text-2xl font-bold text-muted-foreground">Not scored yet</p>
                <p className="text-xs text-muted-foreground">
                  Waiting for validated orchard pollinator counter
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTechMetrics((v) => !v)}
                aria-expanded={showTechMetrics}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wrench className="w-3.5 h-3.5 text-honey" />
                  Technical Sound Metrics (Orchard PAM Gate)
                </span>
                {showTechMetrics ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
              </button>
              {showTechMetrics && (
                <div className="px-4 pb-4 pt-2 border-t border-border grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-lg border border-border bg-background p-2.5">
                    <p className="text-[11px] text-muted-foreground">Pollination Activity Index</p>
                    <p className="font-mono font-semibold text-foreground">PAI = null</p>
                    <p className="text-[11px] text-muted-foreground">pamWeightsLoaded: false</p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-2.5">
                    <p className="text-[11px] text-muted-foreground">Buzz / Sonication</p>
                    <p className="font-mono font-semibold text-foreground">0 / 0</p>
                    <p className="text-[11px] text-muted-foreground">Tier: {pamReport.evidenceTier}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-2.5">
                    <p className="text-[11px] text-muted-foreground">Sample Rate / Gate</p>
                    <p className="font-mono font-semibold text-foreground">16 kHz · 1-s sliding</p>
                    <p className="text-[11px] text-muted-foreground">{pamReport.domainValidationStatus}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-2.5">
                    <p className="text-[11px] text-muted-foreground">Promotion Floor</p>
                    <p className="font-mono font-semibold text-foreground">&ge;90% precision</p>
                    <p className="text-[11px] text-muted-foreground">Zero synthetic PAI fabrication</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Results */}
        {captureMode === "in_hive" && result && (
          <div className="space-y-4 mb-6">
            {/* Quality / Abstention Banner */}
            {(result.health.inconclusive || result.quality.mainsHumDetected || result.quality.qualityGrade === "poor") && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    {result.health.inconclusive ? "Recording unclear — please record again" : "Recording quality tip"}
                  </p>
                  <p className="text-muted-foreground">
                    {result.health.inconclusiveReason ||
                      (result.quality.mainsHumDetected
                        ? `Electrical hum (${result.quality.mainsHumHz} Hz) interfered with the recording; step away from power lines or inverters and record again.`
                        : "Background noise was too loud. Record again 10 cm from the hive entrance with your hand shielding the wind.")}
                  </p>
                </div>
              </div>
            )}

            {/* Plain-Language Beekeeper Action Playbook right near the top of findings */}
            {acousticPlaybook && (
              <ActionPlaybookCard
                playbook={acousticPlaybook}
                onAction={(actionType) => {
                  if (actionType === "record_audio") {
                    void startRecording();
                  } else {
                    void runAi();
                  }
                }}
              />
            )}

            {/* Plain-Language Primary Summary Cards */}
            <div className={isProView ? "grid md:grid-cols-4 gap-3" : "grid md:grid-cols-3 gap-3"}>
              <div className={`rounded-xl border p-4 ${result.health.inconclusive ? "text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10" : stateTone(result.health.state)}`}>
                <span className="text-xs uppercase tracking-wide opacity-80 flex items-center gap-1"><Activity className="w-3 h-3" /> Colony sound</span>
                <p className="mt-1 font-sans text-2xl font-bold">
                  {result.health.inconclusive ? "Unclear clip" : result.health.state}
                </p>
                <p className="text-xs opacity-80">
                  {result.health.inconclusive
                    ? `Tentative hint: ${result.health.state} (${(result.health.confidence * 100).toFixed(0)}%)`
                    : `${(result.health.confidence * 100).toFixed(0)}% match`}
                </p>
                {isProView && (
                  <p className="mt-1 text-xs opacity-70">
                    Gain-invariant 13-D STFT/MFCC · {result.health.windowsAnalyzed} window(s) scored
                    {result.health.windowsRejected > 0 ? `, ${result.health.windowsRejected} rejected` : ""} · bee
                    presence {(result.health.beeConfidence * 100).toFixed(0)}%
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-xs uppercase tracking-wide text-muted-foreground flex items-center gap-1"><Crown className="w-3 h-3" /> Queen piping</span>
                <p className={`mt-1 font-sans text-2xl font-bold ${result.piping.detected ? "text-honey" : "text-muted-foreground"}`}>
                  {result.piping.detected ? "Heard" : "Not heard"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {result.piping.detected
                    ? `${result.piping.tootingEvents} queen toot · ${result.piping.quackingEvents} reply call`
                    : "No new-queen piping calls detected"}
                </p>
                {isProView && result.piping.peakHarmonicHz && (
                  <p className="text-xs text-honey/80 mt-0.5">Harmonic peak {result.piping.peakHarmonicHz} Hz</p>
                )}
              </div>
              {isProView && (
                <div className="rounded-xl border border-border bg-card p-4">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground flex items-center gap-1"><Radio className="w-3 h-3" /> YIN Pitch (f0)</span>
                  <p className="mt-1 font-sans text-2xl font-bold text-honey">
                    {result.aggregate.fundamentalHz > 0 ? `${result.aggregate.fundamentalHz.toFixed(0)} Hz` : `${result.aggregate.dominantFreq.toFixed(0)} Hz`}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {result.aggregate.fundamentalHz > 0 ? `±${result.aggregate.fundamentalIqrHz.toFixed(0)} Hz IQR · ` : ""}{result.species.name}
                  </p>
                </div>
              )}
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-xs uppercase tracking-wide text-muted-foreground">Recording clarity</span>
                <p className={`mt-1 font-sans text-2xl font-bold uppercase ${
                  result.quality.qualityGrade === "good" ? "text-emerald-500 dark:text-emerald-400" : result.quality.qualityGrade === "fair" ? "text-honey" : "text-red-500 dark:text-red-400"
                }`}>
                  {result.quality.qualityGrade}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isProView
                    ? `SNR ${result.quality.snrDb.toFixed(1)} dB · HNR ${result.quality.hnrDb.toFixed(1)} dB`
                    : `${result.durationSec}s clip · ${Math.round(result.health.beeConfidence * 100)}% bee buzz detected`}
                </p>
                {isProView && (
                  <p className="text-xs text-muted-foreground/80 mt-0.5">
                    {result.durationSec}s · {result.segments.length} windows @ {result.sampleRate} Hz
                  </p>
                )}
              </div>
            </div>

            {/* Multi-Horizon Acoustic Swarm & Absconding Watch (dynamic locale from useLanguage) */}
            <MultiHorizonSwarmCard
              stft14_28dProb={null}
              melMfcc3_7dProb={null}
              piping0_72hProb={
                !result.health.inconclusive && Number.isFinite(result.piping.confidence)
                  ? result.piping.confidence
                  : null
              }
              pSwarmReproductive={null}
              pAbscondStress={null}
              swarmStage={
                result.piping.detected && !result.health.inconclusive ? "watch" : null
              }
              abscondStage={null}
              shadowMode={true}
              locale={locale}
              hiveLabel={hiveLabel || undefined}
            />

            {/* Collapsible Technical Sound Metrics Drawer (collapsed in Field View, auto-open in Pro View) */}
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTechMetrics((v) => !v)}
                aria-expanded={showTechMetrics}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wrench className="w-3.5 h-3.5 text-honey shrink-0" />
                  <span>Technical Sound Metrics</span>
                  <span className="text-[11px] font-normal text-muted-foreground hidden sm:inline">
                    (YIN f0, Welch PSD, OSBH 500/250 Hz, SNR/HNR, ±σ baseline drift)
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                  {showTechMetrics ? "Hide" : "Show"}
                  {showTechMetrics ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {showTechMetrics && (
                <div className="p-4 pt-2 border-t border-border space-y-4">
                  {/* DSP Summary Row (YIN f0 + SNR/HNR) */}
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-lg border border-border bg-background p-2.5">
                      <p className="text-[11px] text-muted-foreground">YIN Pitch (f0)</p>
                      <p className="font-mono font-semibold text-honey">
                        {result.aggregate.fundamentalHz > 0 ? `${result.aggregate.fundamentalHz.toFixed(0)} Hz` : `${result.aggregate.dominantFreq.toFixed(0)} Hz`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {result.aggregate.fundamentalHz > 0 ? `±${result.aggregate.fundamentalIqrHz.toFixed(0)} Hz IQR · ` : ""}{result.species.name}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background p-2.5">
                      <p className="text-[11px] text-muted-foreground">SNR / HNR</p>
                      <p className="font-mono font-semibold text-foreground">
                        {result.quality.snrDb.toFixed(1)} dB · {result.quality.hnrDb.toFixed(1)} dB
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {result.segments.length} windows @ {result.sampleRate} Hz
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background p-2.5">
                      <p className="text-[11px] text-muted-foreground">OSBH 500/250 Hz ratio</p>
                      <p className="font-mono font-semibold text-foreground">
                        {result.osbh.ratio.toFixed(2)} ({result.osbh.state.replace("_", " ")})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        13-D STFT/MFCC · {result.health.windowsAnalyzed} scored
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background p-2.5">
                      <p className="text-[11px] text-muted-foreground">Runtime / Calibration</p>
                      <p className="font-mono font-semibold text-foreground truncate">
                        {runtimeStatus.engine} ({runtimeStatus.version})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {runtimeStatus.checkpointQuarantined ? "LOHO quarantine active" : "Calibrated ECE gate"}
                      </p>
                    </div>
                  </div>

                  {/* Per-Hive Longitudinal Baseline Drift */}
                  {baselineDrift && (
                    <div className={`rounded-xl border p-4 ${
                      baselineDrift.severity === "significant"
                        ? "border-red-500/35 bg-red-500/5"
                        : baselineDrift.severity === "watch"
                        ? "border-amber-500/35 bg-amber-500/5"
                        : "border-border bg-background"
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-honey" /> Per-hive longitudinal baseline ({hiveLabel || "Hive"})
                        </p>
                        <div className="flex items-center gap-1.5">
                          {baselineDrift.diurnalMatched && (
                            <span className="text-xs px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                              Diurnal ±3h matched
                            </span>
                          )}
                          <span className="text-xs px-2 py-0.5 rounded-full border border-border bg-card text-muted-foreground font-mono">
                            {baselineDrift.status === "ready"
                              ? `${baselineDrift.driftScore.toFixed(2)}σ · ${baselineDrift.scansUsed} scans`
                              : `${baselineDrift.scansUsed}/${baselineDrift.minScansRequired} scans`}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">{baselineDrift.summary}</p>
                      {baselineDrift.placementMismatchWarning && (
                        <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                          {baselineDrift.placementMismatchWarning}
                        </p>
                      )}
                      {baselineDrift.metrics.length > 0 && (
                        <div className="mt-2.5 grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
                          {baselineDrift.metrics.map((m) => (
                            <div key={m.metric} className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs">
                              <p className="text-xs text-muted-foreground truncate">{m.metric}</p>
                              <p className="font-semibold text-foreground">
                                {m.current}{m.unit} <span className="text-xs font-normal text-muted-foreground">(base {m.baselineMedian}{m.unit})</span>
                              </p>
                              <p className={`text-xs font-mono ${Math.abs(m.zScore) >= 2 ? "text-amber-400" : "text-emerald-400"}`}>
                                {m.zScore > 0 ? "+" : ""}{m.zScore}σ
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Spectrum */}
                  <div className="rounded-xl border border-border bg-background p-4">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2">Welch PSD spectral signature (100 Hz – 8 kHz)</p>
                    <div className="flex items-end gap-[2px] h-24">
                      {result.spectrum.map((s) => (
                        <div key={s.freq} title={`${s.freq} Hz`} style={{ height: `${Math.max(2, s.magnitude * 100)}%` }}
                          className="flex-1 rounded-t bg-honey/70" />
                      ))}
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span>100 Hz</span><span>2 kHz</span><span>4 kHz</span><span>8 kHz</span>
                    </div>
                  </div>

                  {/* Feature table */}
                  <div className="rounded-xl border border-border bg-background p-4 grid md:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                    {[
                      ["Spectral centroid", `${result.aggregate.spectralCentroid.toFixed(0)} Hz`],
                      ["Spectral rolloff (85%)", `${result.aggregate.spectralRolloff.toFixed(0)} Hz`],
                      ["Spectral flatness / entropy", `${result.aggregate.spectralFlatness.toFixed(3)} / ${result.aggregate.spectralEntropy.toFixed(3)}`],
                      ["YIN harmonicity / HNR", `${(result.aggregate.harmonicity * 100).toFixed(0)}% · ${result.aggregate.hnrDb.toFixed(1)} dB`],
                      ["OSBH 500/250 Hz ratio", `${result.osbh.ratio.toFixed(2)} (${result.osbh.state.replace("_", " ")})`],
                      ["Clipping / Defensive hissing", `${(result.quality.clippingRatio * 100).toFixed(2)}% · ${result.hissing.detected ? `${result.hissing.events} win` : "None"}`],
                    ].map(([k, v]) => (
                      <p key={k as string} className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground">{k}</span><span className="text-foreground font-medium">{v}</span>
                      </p>
                    ))}
                  </div>

                  <ModelCard />
                </div>
              )}
            </div>

            {/* Evidence-Tiered Findings */}
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-sm font-semibold text-honey flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> Bioacoustic findings &amp; inspection advisories
                </p>
                <span className="text-xs text-muted-foreground">
                  Peer-reviewed acoustic markers separated from physical-inspection advisories
                </span>
              </div>
              <div className="space-y-2">
                {result.diseases.map((d) => (
                  <div key={d.name} className="rounded-lg border border-border bg-background p-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground">{d.name}</span>
                      <span className={`px-2 py-0.5 rounded-full border text-xs uppercase ${sevTone(d.severity)}`}>{d.severity}</span>
                      {d.evidenceTier === "validated-acoustic" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-xs">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Validated acoustic
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs">
                          <ClipboardCheck className="w-2.5 h-2.5" /> Correlative — physical check required
                        </span>
                      )}
                      <span className="ml-auto text-xs text-honey font-semibold">{(d.score * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-border overflow-hidden">
                      <div className="h-full bg-honey" style={{ width: `${d.score * 100}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{d.rationale}</p>
                    <p className="text-xs text-muted-foreground/70 mt-0.5">Marker — {d.acousticMarker}</p>
                  </div>
                ))}
              </div>
            </div>

            <label className="text-xs space-y-1 block">
              <span className="text-muted-foreground">Scan notes</span>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
                placeholder="Recorded 08:40, hive was inspected 3 days ago…"
                className="w-full bg-card border border-border rounded-lg px-2 py-1.5" />
            </label>

            <div className="flex flex-wrap gap-2">
              <button onClick={runAi} disabled={aiLoading}
                className="px-3 py-2 rounded-lg border border-honey/50 text-honey text-xs flex items-center gap-1.5 disabled:opacity-50">
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} AI pathology report
              </button>
              <button onClick={save} disabled={saving}
                className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Archive scan
              </button>
              <button
                onClick={() => auditPdf({
                  hive: hiveLabel || "Unlabelled hive",
                  when: new Date().toLocaleString(),
                  state: result.health.state,
                  confidence: result.health.confidence,
                  segments: result.health.windowsAnalyzed,
                  durationSec: result.durationSec,
                  piping: result.piping.detected
                    ? `Detected: ${result.piping.tootingEvents} tooting, ${result.piping.quackingEvents} quacking (${(result.piping.confidence * 100).toFixed(0)}%)`
                    : "Not detected",
                  diseases: result.diseases,
                  qualitySummary: `${result.quality.qualityGrade.toUpperCase()} · SNR ${result.quality.snrDb.toFixed(1)} dB · HNR ${result.quality.hnrDb.toFixed(1)} dB · clipping ${(result.quality.clippingRatio * 100).toFixed(2)}%`,
                  fundamentalSummary: result.aggregate.fundamentalHz > 0
                    ? `${result.aggregate.fundamentalHz.toFixed(0)} ± ${result.aggregate.fundamentalIqrHz.toFixed(0)} Hz (harmonicity ${(result.aggregate.harmonicity * 100).toFixed(0)}%)`
                    : `Unvoiced (dominant peak ${result.aggregate.dominantFreq.toFixed(0)} Hz)`,
                  baselineSummary: baselineDrift?.summary,
                  notes,
                  ai: aiText,
                })}
                className="px-3 py-2 rounded-lg border border-honey/50 text-honey text-xs flex items-center gap-1.5">
                <FileDown className="w-3.5 h-3.5" /> Download PDF report
              </button>
            </div>

            <CebaTriageChecklistStrip
              questions={triageQuestions}
              answers={triageAnswers}
              onAnswer={(id, ans) => setTriageAnswers((prev) => ({ ...prev, [id]: ans }))}
              crossHive={crossHiveDiff}
              onAskCeba={runAi}
              loading={aiLoading}
            />

            {aiText && (
              <div className="rounded-xl border border-honey/20 bg-card p-4">
                <MarkdownRenderer content={aiText} />
              </div>
            )}

            <GroundTruthVerificationCard
              analysis={result}
              hiveLabel={hiveLabel}
              hiveId={activeHiveObj?.id && /^[0-9a-f-]{36}$/i.test(activeHiveObj.id) ? activeHiveObj.id : null}
              soundAnalysisId={savedScanId ? (getResolvedServerScanId(savedScanId, user?.id) ?? savedScanId) : null}
              conditioning={conditioning}
              runtimeStatus={runtimeStatus}
              userId={user?.id}
            />
          </div>
        )}

        {/* History */}
        <h2 className="font-sans text-lg text-honey mb-2">Scan archive</h2>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">No archived scans yet.</p>
        ) : (
          <div className="space-y-2">
            {history.map((h) => {
              const top = (Array.isArray(h.disease_predictions) ? (h.disease_predictions as Disease[])[0] : null);
              return (
                <div key={h.id} className="rounded-xl border border-border bg-card p-3 flex flex-wrap items-center gap-3 text-xs">
                  <span className={`px-2 py-0.5 rounded-full border text-xs ${stateTone(h.health_state)}`}>{h.health_state}</span>
                  <span className="font-semibold text-foreground">{h.hive_label}</span>
                  <span className="text-muted-foreground">{new Date(h.recorded_at).toLocaleString()}</span>
                  <span className="text-muted-foreground">{h.duration_sec}s · {h.segments} windows</span>
                  {h.piping_detected && <span className="text-honey">piping</span>}
                  {top && <span className="text-muted-foreground truncate max-w-[240px]">top risk: {top.name} {(top.score * 100).toFixed(0)}%</span>}
                  <button
                    onClick={() => auditPdf({
                      hive: h.hive_label,
                      when: new Date(h.recorded_at).toLocaleString(),
                      state: h.health_state,
                      confidence: h.health_confidence,
                      segments: h.segments,
                      durationSec: h.duration_sec,
                      piping: h.piping_detected
                        ? `Detected (${(h.piping_confidence * 100).toFixed(0)}%)`
                        : "Not detected",
                      diseases: Array.isArray(h.disease_predictions) ? (h.disease_predictions as Disease[]) : [],
                      notes: h.notes,
                      ai: h.ai_insights,
                    })}
                    className="ml-auto text-honey flex items-center gap-1" aria-label="Download PDF report">
                    <FileDown className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button onClick={() => remove(h.id)} aria-label="Delete scan" className="text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
