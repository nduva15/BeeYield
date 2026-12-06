import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, AudioWaveform, Mic, Square, Upload, Loader2, Sparkles, Save, Trash2,
  Activity, ShieldAlert, Radio, Crown, FileDown, Cpu, Info, GitBranch, ExternalLink,
  Play, Disc3, Gauge, CheckCircle2, Database, AlertTriangle, TrendingUp, ClipboardCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import { analyzeBlob, REFERENCE_CLIPS, type AnalysisResult, type DiseaseRisk, type ReferenceClip } from "@/lib/bee-sound";
import { computeHiveBaselineDrift, type HistoricalAcousticScan } from "@/lib/bee-sound-baseline";
import { MODEL_META, BEE_SOUND_REPO_URL, CORPUS_MANIFEST } from "@/lib/bee-sound-model";
import { downloadReportPdf, safeName, type ReportSection } from "@/lib/report-pdf";
import { streamBeeGpt } from "@/lib/beegpt-stream";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { toast } from "sonner";
import { autoSyncRecord } from "@/lib/integration-sync";
import { syncScanWithBeeYieldAi } from "@/lib/beeyield-ai-scan-sync";
import { useAuth } from "@/hooks/use-auth";
import { resolveUserHives, type UnifiedHive } from "@/lib/user-hives";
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
  osbhRatio?: number;
  osbhState?: string;
  qualitySummary?: string;
  fundamentalSummary?: string;
  baselineSummary?: string;
  notes?: string | null;
  ai?: string | null;
}) {
  const sections: ReportSection[] = [
    {
      type: "kv",
      heading: "Result & On-Device Data",
      rows: [
        ["Lead Farmer / Apiarist", "Apiary Owner"],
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
        ...(opts.osbhState ? [["OSBH Health State", opts.osbhState] as [string, string]] : []),
        ...(opts.osbhRatio !== undefined ? [["OSBH Alert Ratio (500Hz/250Hz)", `${opts.osbhRatio.toFixed(2)} (Alert threshold ≥ 0.60)`] as [string, string]] : []),
        ["Training Dataset Scale", MODEL_META.totalTrainingSamples],
        ["Model Architecture", MODEL_META.architecture],
        ["Model Benchmark", MODEL_META.benchmarkF1],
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
      heading: "Model & Pipeline Provenance",
      rows: [
        ["Model Engine", MODEL_META.name],
        ["Upstream Repository", MODEL_META.repositoryUrl],
        ["Version", MODEL_META.version],
        ["Runs on", MODEL_META.runsOn],
        ["Signal pipeline", MODEL_META.pipeline],
        ["Target Classes", MODEL_META.classes.join(", ")],
        ["OSBH Engine Rule", MODEL_META.osbhEngine.queenlessThreshold],
      ],
    },
    { type: "text", heading: "How the confidence score is computed", body: MODEL_META.confidence.headline },
    { type: "list", heading: "Scoring steps", items: [...MODEL_META.confidence.steps] },
    { type: "list", heading: "Reading the score", items: [...MODEL_META.confidence.reading] },
    { type: "text", heading: "Limitations & Edge Execution", body: `${MODEL_META.weights}\n\n${MODEL_META.confidence.caveat}` },
    ...(opts.notes ? [{ type: "text" as const, heading: "Notes", body: opts.notes }] : []),
    ...(opts.ai ? [{ type: "text" as const, heading: "AI interpretation", body: opts.ai }] : []),
  ];
  downloadReportPdf({
    kind: "acoustic audit",
    title: `Acoustic audit — ${opts.hive}`,
    subtitle: `Recorded ${opts.when} · ${opts.durationSec.toFixed(1)} s · ${opts.segments} scored window(s) · BEE-SOUND-ANALYSIS DSP`,
    badge: `${opts.state.toUpperCase()} · ${(opts.confidence * 100).toFixed(0)}%`,
    fileName: `beeyield-acoustic-${safeName(opts.hive)}-${safeName(opts.when)}.pdf`,
    sections,
  });
}

function ModelCard() {
  return (
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer text-xs font-semibold text-honey flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5" /> Model card &amp; BEE-SOUND-ANALYSIS edge pipeline
        </span>
        <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-mono">
          <GitBranch className="w-3 h-3 text-honey" /> nduva15/BEE-SOUND-ANALYSIS
        </span>
      </summary>
      <div className="mt-3 space-y-3.5 text-[11px] text-muted-foreground">
        {/* Upstream Repo Card */}
        <div className="rounded-lg border border-honey/30 bg-honey/5 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-foreground font-semibold flex items-center gap-1.5 text-xs">
              <GitBranch className="w-3.5 h-3.5 text-honey" /> Upstream Repository: nduva15/BEE-SOUND-ANALYSIS
            </p>
            <p className="text-[11px] text-muted-foreground">
              Edge-quantized bioacoustic DSP pipeline for on-device bee health &amp; disease diagnostics.
            </p>
          </div>
          <a
            href={BEE_SOUND_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-honey text-black hover:bg-honey/90 transition-colors shadow-sm"
          >
            <span>View on GitHub</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Calibration corpora & provenance */}
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
              <Database className="w-4 h-4 text-amber-400" />
              <span>Calibration corpora &amp; provenance</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
              Corpus-calibrated · not benchmarked
            </span>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {CORPUS_MANIFEST.calibration} Per-class Gaussian statistics inform a {MODEL_META.featureDim}-feature classifier; no neural network was trained and no held-out F1 has been measured yet.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <div className="rounded-md border border-border/60 bg-background/80 p-2 text-center">
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Features</p>
              <p className="text-xs font-bold text-foreground">{MODEL_META.featureDim}</p>
            </div>
            <div className="rounded-md border border-border/60 bg-background/80 p-2 text-center">
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Classes</p>
              <p className="text-xs font-bold text-foreground">{MODEL_META.classes.length}</p>
            </div>
            <div className="rounded-md border border-border/60 bg-background/80 p-2 text-center col-span-2 sm:col-span-1">
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Held-out F1</p>
              <p className="text-xs font-bold text-amber-400">Not yet measured</p>
            </div>
          </div>

          {/* Corpora List */}
          <div className="space-y-1.5 pt-1">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Source corpora (public)</p>
            <div className="grid sm:grid-cols-2 gap-1.5">
              {CORPUS_MANIFEST.corpora.map((c) => (
                <a
                  key={c.name}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-md border border-border/70 bg-background/90 hover:border-amber-500/50 transition-colors block text-[10px]"
                >
                  <div className="flex items-center justify-between font-semibold text-foreground">
                    <span className="truncate max-w-[170px] pointer-events-none select-none">{c.name.split(" (")[0]}</span>
                    <span className="text-amber-400 font-mono">{c.samples === null ? "n/r" : `${c.samples.toLocaleString()} w`}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">{c.role}</p>
                </a>
              ))}
            </div>
            <p className="text-[9px] text-muted-foreground">n/r = window count not recorded in this repository.</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-2">
          {[
            ["Model", MODEL_META.name],
            ["Version", MODEL_META.version],
            ["Repository", MODEL_META.repositoryName],
            ["Runs on", MODEL_META.runsOn],
            ["Feature dimensions", `${MODEL_META.featureDim} MFCC + delta statistics`],
            ["States", MODEL_META.classes.join(" · ")],
            ["Noise gate", MODEL_META.gate],
            ["OSBH Rule", MODEL_META.osbhEngine.queenlessThreshold],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-border bg-background p-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground/70">{k}</p>
              <p className="text-foreground">{v}</p>
            </div>
          ))}
        </div>

        <div>
          <p className="text-foreground font-medium mb-1">Upstream Pipeline Modules &amp; Training Scripts</p>
          <div className="grid sm:grid-cols-2 gap-1.5">
            {MODEL_META.repoModules.map((m) => (
              <a
                key={m.name}
                href={m.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg border border-border bg-background hover:border-honey/40 transition-colors block text-[11px] group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground group-hover:text-honey flex items-center gap-1">
                    {m.name} <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                  </span>
                  <span className="text-[9px] font-mono text-muted-foreground">{m.path.split("/").pop()}</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">{m.desc}</p>
              </a>
            ))}
          </div>
        </div>

        <p><span className="text-foreground font-medium">Signal pipeline: </span>{MODEL_META.pipeline}</p>

        <div className="rounded-lg border border-honey/25 bg-honey/5 p-3">
          <p className="text-foreground font-medium flex items-center gap-1.5 mb-1"><Info className="w-3.5 h-3.5 text-honey" /> Confidence &amp; Scoring Calibration</p>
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
  const deviceId = useDeviceId();
  const { user, profile } = useAuth();
  const [hiveLabel, setHiveLabel] = useState("");
  const [userHives, setUserHives] = useState<UnifiedHive[]>([]);
  const [syncedOnly, setSyncedOnly] = useState(false);
  const [notes, setNotes] = useState("");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<SavedAnalysis[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [loadingClip, setLoadingClip] = useState<string | null>(null);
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

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const syncedHives = useMemo(() => {
    return userHives.filter((h) => Boolean(h.hasSensor || h.sensorSerial));
  }, [userHives]);

  const otherHives = useMemo(() => {
    return userHives.filter((h) => !h.hasSensor && !h.sensorSerial);
  }, [userHives]);

  const selectedHiveObj = useMemo(() => {
    return userHives.find((h) => (h.code || h.hive_code || h.name) === hiveLabel || h.id === hiveLabel);
  }, [userHives, hiveLabel]);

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

  useEffect(() => {
    void loadEdgeAcousticRuntime().then(setRuntimeStatus);
  }, []);

  useEffect(() => {
    if (!selectedHiveObj?.id || !user?.id) {
      setRecentInspections([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await (supabase as any)
          .from("inspections")
          .select("id,date,health_status,health_rating,queen_seen,eggs_seen,queen_cells_seen,varroa_mite_count,brood_pattern,notes")
          .eq("hive_id", selectedHiveObj.id)
          .order("date", { ascending: false })
          .limit(3);
        if (!cancelled && Array.isArray(data)) setRecentInspections(data);
      } catch {
        if (!cancelled) setRecentInspections([]);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedHiveObj?.id, user?.id]);

  const loadHistory = useCallback(async () => {
    let query = supabase
      .from("sound_analyses")
      .select("id,hive_label,recorded_at,duration_sec,health_state,health_confidence,piping_detected,piping_confidence,segments,features,disease_predictions,ai_insights,notes")
      .order("recorded_at", { ascending: false })
      .limit(40);
    if (user?.id) {
      query = query.eq("user_id", user.id);
    } else {
      query = query.eq("device_id", deviceId);
    }
    const { data } = await query;
    setHistory((data as SavedAnalysis[]) ?? []);
  }, [deviceId, user?.id]);

  const baselineDrift = useMemo(
    () => (result ? computeHiveBaselineDrift(result, hiveLabel, history) : null),
    [result, hiveLabel, history],
  );

  const crossHiveDiff = useMemo(
    () =>
      result
        ? computeApiaryCrossHiveDifferential(
            hiveLabel,
            result.health.inconclusive ? "Inconclusive" : result.health.state,
            history,
            selectedHiveObj?.apiary_id || null,
          )
        : null,
    [result, hiveLabel, history, selectedHiveObj?.apiary_id],
  );

  const triageQuestions = useMemo(
    () => (result ? getFieldTriageQuestions(result) : []),
    [result],
  );

  const loadUserHives = useCallback(async () => {
    try {
      let remoteHives: UnifiedHive[] = [];
      if (user?.id) {
        const [hivesRes, devicesRes] = await Promise.all([
          (supabase as any)
            .from("hives")
            .select("id, name, hive_code, apiary_id, apiaries(name)")
            .eq("user_id", user.id)
            .limit(200),
          (supabase as any)
            .from("devices")
            .select("id, hive_id, serial, device_kind, status")
            .eq("user_id", user.id)
            .limit(200),
        ]);

        const devByHive = new Map<string, { serial: string; status: string }>();
        if (Array.isArray(devicesRes.data)) {
          devicesRes.data.forEach((d: any) => {
            if (d.hive_id) devByHive.set(d.hive_id, { serial: d.serial, status: d.status });
          });
        }

        if (Array.isArray(hivesRes.data) && hivesRes.data.length > 0) {
          remoteHives = hivesRes.data.map((h: any) => {
            const dev = devByHive.get(h.id);
            return {
              id: h.id,
              name: h.name,
              code: h.hive_code,
              hive_code: h.hive_code,
              apiary_id: h.apiary_id,
              apiary_name: h.apiaries?.name,
              hasSensor: Boolean(dev?.serial),
              sensorSerial: dev?.serial,
            };
          });
        }
      }

      const resolved = resolveUserHives(user, profile, remoteHives);
      setUserHives(resolved);

      const sensorHives = resolved.filter((h) => Boolean(h.hasSensor || h.sensorSerial));
      const targetHive = sensorHives[0] || resolved[0];
      const targetCode = targetHive?.code || targetHive?.hive_code || targetHive?.name || "";

      setHiveLabel((prev) => (!prev || prev === "BY-H001" ? targetCode : prev));
    } catch {
      const resolved = resolveUserHives(user, profile, []);
      setUserHives(resolved);
      const sensorHives = resolved.filter((h) => Boolean(h.hasSensor || h.sensorSerial));
      const targetCode = sensorHives[0]?.code || resolved[0]?.code || "";
      setHiveLabel((prev) => (!prev || prev === "BY-H001" ? targetCode : prev));
    }
  }, [user, profile]);

  useEffect(() => {
    if (isOpen || embedded) {
      void loadHistory();
      void loadUserHives();
    }
  }, [isOpen, embedded, loadHistory, loadUserHives]);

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

  useEffect(() => { if (result) drawStatic(result.waveform); }, [result, drawStatic]);

  const runAnalysis = async (blob: Blob) => {
    setAnalyzing(true);
    setAiText("");
    setSavedScanId(null);
    setTriageAnswers({});
    try {
      const res = await analyzeBlob(blob, conditioning);
      setResult(res);
      setRuntimeStatus(getEdgeRuntimeStatus());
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

  const loadReferenceClip = async (clip: ReferenceClip) => {
    try {
      setLoadingClip(clip.id);
      setActiveClipId(clip.id);
      toast.info(`Fetching official BEE-SOUND-ANALYSIS sample: ${clip.name}…`);
      const resp = await fetch(clip.url);
      if (!resp.ok) throw new Error(`Failed to load ${clip.filename}`);
      const blob = await resp.blob();
      await runAnalysis(blob);
      toast.success(`Loaded dataset reference: ${clip.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load reference sample");
    } finally {
      setLoadingClip(null);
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

      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime });
        stopEverything();
        void runAnalysis(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      toast.error("Microphone permission denied");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const runAi = async () => {
    if (!result) return;
    setAiLoading(true);
    setAiText("");
    const drift = baselineDrift ?? computeHiveBaselineDrift(result, hiveLabel, history);
    const crossHive =
      crossHiveDiff ??
      computeApiaryCrossHiveDifferential(
        hiveLabel,
        result.health.inconclusive ? "Inconclusive" : result.health.state,
        history,
        selectedHiveObj?.apiary_id || null,
      );
    const packet = {
      hiveLabel: hiveLabel || "Hive",
      apiaryName: selectedHiveObj?.apiary_name,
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
      const apiRes = await fetch("/api/v1/acoustic/ceba-triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
    const { data: saved, error } = await (supabase as any).from("sound_analyses").insert({
      ...(user?.id ? { user_id: user.id } : {}),
      ...(selectedHiveObj?.id && /^[0-9a-f-]{36}$/i.test(selectedHiveObj.id) ? { hive_id: selectedHiveObj.id } : {}),
      ...(selectedHiveObj?.apiary_id && /^[0-9a-f-]{36}$/i.test(selectedHiveObj.apiary_id) ? { apiary_id: selectedHiveObj.apiary_id } : {}),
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
      model_version: runtimeStatus.version,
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
        mfcc: result.segments[0]?.mfcc ?? [],
        spectrum: result.spectrum,
        osbh: result.osbh,
        osbhRatio: result.osbh.ratio,
      },
      disease_predictions: result.diseases,
      ai_insights: aiText || null,
      notes: notes || null,
    }).select("id").single();
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    if (saved?.id) setSavedScanId(saved.id);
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
        osbhState: result.osbh.state,
        osbhRatio: result.osbh.ratio,
      },
    });

    void syncScanWithBeeYieldAi({
      scanType: "acoustic_audio",
      scanTitle: `Acoustic Audio Scan (${result.health.state})`,
      hiveId: "",
      hiveCode: hiveLabel,
      timestamp: new Date().toLocaleDateString(),
      metrics: {
        "Health State": result.health.state,
        "Health Confidence": `${(result.health.confidence * 100).toFixed(0)}%`,
        "Bee Presence": `${(result.health.beeConfidence * 100).toFixed(0)}%`,
        "Queen Piping": result.piping.detected ? "Detected" : "Not Detected",
        "Spectral Centroid": `${Math.round(result.aggregate.spectralCentroid)} Hz`,
      },
      rawFindings: notes || result.diseases.slice(0, 3).map((d) => `${d.name} ${(d.score * 100).toFixed(0)}%`).join("; "),
    });

    void loadHistory();
  };

  const remove = async (id: string) => {
    await supabase.from("sound_analyses").delete().eq("id", id);
    void loadHistory();
  };

  if (!isOpen && !embedded) return null;

  return (
    <div className={embedded ? "w-full space-y-6" : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"}>
      <div className={embedded ? "w-full space-y-6" : "max-w-6xl mx-auto p-6"}>
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <AudioWaveform className="w-7 h-7 text-honey flex-shrink-0" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-2xl font-bold text-honey">Acoustic Audit</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Cpu className="w-3 h-3" /> On-Device DSP
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Corpus-calibrated · not yet benchmarked
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Bee-sound disease detection — BEE-SOUND-ANALYSIS pipeline running on-device (22.05 kHz Web Audio DSP)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={BEE_SOUND_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card/80 hover:bg-card hover:border-honey/50 text-xs font-semibold text-foreground transition-all shadow-sm"
              title="Official nduva15/BEE-SOUND-ANALYSIS repository on GitHub"
            >
              <GitBranch className="w-3.5 h-3.5 text-honey" />
              <span>nduva15/BEE-SOUND-ANALYSIS</span>
              <ExternalLink className="w-3 h-3 text-muted-foreground ml-0.5" />
            </a>
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg border border-border hover:bg-card">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scanner */}
        <div className="rounded-xl border border-border bg-card p-5 mb-6">
          <div className="flex flex-wrap items-end gap-3 mb-4">
            <div className="space-y-1.5 min-w-[280px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-honey animate-pulse" />
                  Hive binding
                </span>
                {syncedHives.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSyncedOnly((prev) => !prev)}
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold transition-colors border ${
                      syncedOnly
                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/25"
                        : "bg-muted text-muted-foreground border-border hover:text-foreground"
                    }`}
                    title={
                      syncedOnly
                        ? "Filtered to sensor-synced hives. Click to show all apiary hives."
                        : "Showing all hives. Click to filter only to sensor-synced hives."
                    }
                  >
                    ⚡ {syncedOnly ? `${syncedHives.length} Sensors Synced` : "Show all hives"}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={hiveLabel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHiveLabel(val);
                    const matched = userHives.find((h) => (h.code || h.hive_code || h.name) === val || h.id === val);
                    if (matched?.sensorSerial) {
                      toast.info(`Bound to ${val} • Hardware IoT Device ${matched.sensorSerial} active`);
                    }
                  }}
                  className="bg-background border border-border rounded-lg px-2.5 py-1.5 text-sm font-semibold text-foreground focus:ring-1 focus:ring-honey/50 focus:border-honey"
                >
                  {syncedOnly && syncedHives.length > 0 ? (
                    syncedHives.map((h) => {
                      const code = h.code || h.hive_code || h.name;
                      return (
                        <option key={h.id} value={code}>
                          ⚡ {code} ({h.sensorSerial || "Sensor Synced"}) — {h.name}
                        </option>
                      );
                    })
                  ) : (
                    <>
                      {syncedHives.length === 0 ? (
                        userHives.map((h) => {
                          const code = h.code || h.hive_code || h.name;
                          return (
                            <option key={h.id} value={code}>
                              {code} — {h.name}
                            </option>
                          );
                        })
                      ) : (
                        <>
                          <optgroup label="⚡ Sensors Synced (Active Data Gateway)">
                            {syncedHives.map((h) => {
                              const code = h.code || h.hive_code || h.name;
                              return (
                                <option key={h.id} value={code}>
                                  ⚡ {code} ({h.sensorSerial || "Sensor Synced"}) — {h.name}
                                </option>
                              );
                            })}
                          </optgroup>
                          {otherHives.length > 0 && (
                            <optgroup label="Other Apiary Hives (No Sensor)">
                              {otherHives.map((h) => {
                                const code = h.code || h.hive_code || h.name;
                                return (
                                  <option key={h.id} value={code}>
                                    {code} — {h.name}
                                  </option>
                                );
                              })}
                            </optgroup>
                          )}
                        </>
                      )}
                    </>
                  )}
                </select>
                {selectedHiveObj?.sensorSerial && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 whitespace-nowrap">
                    <Cpu className="w-3 h-3" />
                    {selectedHiveObj.sensorSerial}
                  </span>
                )}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-full text-[11px] border ${recording ? "text-red-400 border-red-500/40 bg-red-500/10" : analyzing ? "text-honey border-honey/40 bg-honey/10" : "text-muted-foreground border-border"}`}>
                {recording ? `Recording ${elapsed}s` : analyzing ? "Analysing…" : result ? "Scan complete" : "Scanner standby"}
              </span>
            </div>
          </div>

          {/* Dataset Reference Samples */}
          {REFERENCE_CLIPS.length > 0 && (
          <div className="rounded-lg border border-honey/20 bg-honey/[0.04] p-3 mb-4 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Disc3 className="w-3.5 h-3.5 text-honey animate-spin" style={{ animationDuration: "8s" }} />
                <span className="text-xs font-semibold text-foreground">
                  Official BEE-SOUND-ANALYSIS Reference Audio Samples
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-honey/10 text-honey border border-honey/20 font-mono">
                  data/raw_audio/osbh_reference
                </span>
              </div>
              <a
                href={`${BEE_SOUND_REPO_URL}/tree/main/data/raw_audio/osbh_reference`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-muted-foreground hover:text-honey flex items-center gap-1 transition-colors"
                title="Browse dataset audio files in GitHub repository"
              >
                <span>Browse repo audio folds</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Test the on-device DSP pipeline instantly with canonical bee acoustics from the research repository:
            </p>
            <div className="grid sm:grid-cols-3 gap-2 pt-1">
              {REFERENCE_CLIPS.map((clip) => {
                const isSelected = activeClipId === clip.id;
                const isLoading = loadingClip === clip.id;
                return (
                  <button
                    key={clip.id}
                    type="button"
                    disabled={analyzing || recording || isLoading}
                    onClick={() => void loadReferenceClip(clip)}
                    className={`text-left p-2.5 rounded-lg border transition-all text-xs flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? "border-honey bg-honey/15 shadow-sm ring-1 ring-honey/40"
                        : "border-border hover:border-honey/40 bg-card hover:bg-card/80"
                    } disabled:opacity-50`}
                  >
                    <div className="flex items-center justify-between w-full gap-2">
                      <span className="font-semibold text-foreground flex items-center gap-1.5 truncate pointer-events-none select-none">
                        {isLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-honey flex-shrink-0" />
                        ) : (
                          <Play className="w-3 h-3 text-honey flex-shrink-0" />
                        )}
                        <span className="truncate pointer-events-none select-none">{clip.name}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-bold border flex-shrink-0 ${
                          clip.expectedState === "Healthy"
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : clip.expectedState === "Swarming"
                            ? "text-honey border-honey/30 bg-honey/10"
                            : "text-orange-400 border-orange-500/30 bg-orange-500/10"
                        }`}
                      >
                        {clip.expectedState}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground line-clamp-2">
                      {clip.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          <div className="mb-3 space-y-2.5">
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
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void runAnalysis(f); e.target.value = ""; }} />
            {analyzing && <span className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Running DSP chain…</span>}
          </div>

          {/* Reference Audio Benchmark Clips */}
          {REFERENCE_CLIPS.length > 0 && (
          <div className="mt-4 pt-3 border-t border-border">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                <Disc3 className="w-3.5 h-3.5 text-honey animate-spin" style={{ animationDuration: "6s" }} />
                Or test benchmark audio clips from nduva15/BEE-SOUND-ANALYSIS:
              </span>
              <a
                href={`${BEE_SOUND_REPO_URL}/tree/main/data/raw_audio/osbh_reference`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] text-honey hover:underline flex items-center gap-1 font-mono"
              >
                <span>Browse repo audio</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              {REFERENCE_CLIPS.map((clip) => (
                <button
                  key={clip.id}
                  type="button"
                  disabled={recording || analyzing || loadingClip !== null}
                  onClick={() => void loadReferenceClip(clip)}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    activeClipId === clip.id
                      ? "border-honey bg-honey/15 shadow-sm ring-1 ring-honey/40"
                      : "border-border bg-background hover:bg-card hover:border-honey/40"
                  } disabled:opacity-50`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="font-semibold text-xs text-foreground flex items-center gap-1.5 truncate pointer-events-none select-none">
                      {loadingClip === clip.id ? (
                        <Loader2 className="w-3 h-3 animate-spin text-honey shrink-0" />
                      ) : (
                        <Play className="w-3 h-3 text-honey shrink-0" />
                      )}
                      <span className="truncate pointer-events-none select-none">{clip.name}</span>
                    </span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                      clip.expectedState === "Healthy" ? "text-emerald-400 bg-emerald-500/10 border border-emerald-500/20" :
                      clip.expectedState === "Queenless" ? "text-orange-400 bg-orange-500/10 border border-orange-500/20" :
                      "text-honey bg-honey/10 border border-honey/20"
                    }`}>
                      {clip.expectedState}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground line-clamp-2 leading-tight">
                    {clip.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
          )}

          <p className="mt-3 text-[11px] text-muted-foreground">
            Record 10–30 s at the hive entrance with the phone 10 cm from the flight board. Zero-phase 100 Hz–8 kHz bandpass,
            STFT (1024/256) Welch PSD, YIN harmonic pitch &amp; HNR, and harmonic overtone-verified queen piping (tooting vs. quacking).
          </p>
        </div>

        {/* Results */}
        {result && (
          <div className="space-y-4 mb-6">
            {/* Quality / Abstention Banner */}
            {(result.health.inconclusive || result.quality.mainsHumDetected || result.quality.qualityGrade === "poor") && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-amber-300">
                    {result.health.inconclusive ? "Inconclusive scan — classification abstained" : "Recording quality advisory"}
                  </p>
                  <p className="text-muted-foreground">
                    {result.health.inconclusiveReason ||
                      (result.quality.mainsHumDetected
                        ? `Detected ${result.quality.mainsHumHz} Hz electrical mains hum; move away from power lines/inverters and re-record.`
                        : "Low signal-to-noise ratio or clipping detected. Re-record 10 cm from the flight board.")}
                  </p>
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className={`rounded-xl border p-4 ${result.health.inconclusive ? "text-amber-400 border-amber-500/40 bg-amber-500/10" : stateTone(result.health.state)}`}>
                <span className="text-[11px] uppercase tracking-wide opacity-80 flex items-center gap-1"><Activity className="w-3 h-3" /> Health state</span>
                <p className="mt-1 font-display text-2xl font-bold">
                  {result.health.inconclusive ? "Inconclusive" : result.health.state}
                </p>
                <p className="text-[11px] opacity-80">
                  {result.health.inconclusive
                    ? `Tentative: ${result.health.state} (${(result.health.confidence * 100).toFixed(0)}%)`
                    : `${(result.health.confidence * 100).toFixed(1)}% confidence`}
                </p>
                <p className="mt-1 text-[10px] opacity-70">
                  Gain-invariant 13-D STFT/MFCC · {result.health.windowsAnalyzed} window(s) scored
                  {result.health.windowsRejected > 0 ? `, ${result.health.windowsRejected} rejected` : ""} · bee
                  presence {(result.health.beeConfidence * 100).toFixed(0)}%
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-honey" /> OSBH State
                  </span>
                  <a
                    href="https://github.com/nduva15/BEE-SOUND-ANALYSIS/blob/main/BeeSound_Analysis/modules/osbh_engine.py"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[9px] font-mono text-muted-foreground hover:text-honey flex items-center gap-0.5"
                    title="View osbh_engine.py in repository"
                  >
                    <span>osbh_engine</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </span>
                <p className={`mt-1 font-display text-2xl font-bold ${
                  result.osbh.state === "ACTIVE"
                    ? "text-emerald-400"
                    : result.osbh.state === "QUEEN_MISSING"
                    ? "text-orange-400"
                    : "text-amber-400"
                }`}>
                  {result.osbh.state.replace("_", " ")}
                </p>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>500/250Hz: <strong className="text-foreground">{result.osbh.ratio.toFixed(2)}</strong></span>
                  <span className="text-[10px] opacity-75">alert: ≥ 0.60</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-border overflow-hidden">
                  <div
                    className={`h-full ${result.osbh.thresholdMet ? "bg-orange-400" : "bg-emerald-400"}`}
                    style={{ width: `${Math.min(100, Math.max(5, (result.osbh.ratio / 1.0) * 100))}%` }}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1"><Crown className="w-3 h-3" /> Queen piping</span>
                <p className={`mt-1 font-display text-2xl font-bold ${result.piping.detected ? "text-honey" : "text-muted-foreground"}`}>
                  {result.piping.detected ? "Detected" : "None"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {result.piping.tootingEvents} toot · {result.piping.quackingEvents} quack · {(result.piping.confidence * 100).toFixed(0)}%
                </p>
                {result.piping.peakHarmonicHz && (
                  <p className="text-[10px] text-honey/80 mt-0.5">Harmonic peak {result.piping.peakHarmonicHz} Hz</p>
                )}
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1"><Radio className="w-3 h-3" /> YIN Pitch (f0)</span>
                <p className="mt-1 font-display text-2xl font-bold text-honey">
                  {result.aggregate.fundamentalHz > 0 ? `${result.aggregate.fundamentalHz.toFixed(0)} Hz` : `${result.aggregate.dominantFreq.toFixed(0)} Hz`}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {result.aggregate.fundamentalHz > 0 ? `±${result.aggregate.fundamentalIqrHz.toFixed(0)} Hz IQR · ` : ""}{result.species.name}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Signal quality</span>
                <p className={`mt-1 font-display text-2xl font-bold uppercase ${
                  result.quality.qualityGrade === "good" ? "text-emerald-400" : result.quality.qualityGrade === "fair" ? "text-honey" : "text-red-400"
                }`}>
                  {result.quality.qualityGrade}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  SNR {result.quality.snrDb.toFixed(1)} dB · HNR {result.quality.hnrDb.toFixed(1)} dB
                </p>
                <p className="text-[10px] text-muted-foreground/80 mt-0.5">
                  {result.durationSec}s · {result.segments.length} windows @ {result.sampleRate} Hz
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
                  : "border-border bg-card"
              }`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-honey" /> Per-hive longitudinal baseline ({hiveLabel || "Hive"})
                  </p>
                  <div className="flex items-center gap-1.5">
                    {baselineDrift.diurnalMatched && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                        Diurnal ±3h matched
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded-full border border-border bg-background text-muted-foreground font-mono">
                      {baselineDrift.status === "ready"
                        ? `${baselineDrift.driftScore.toFixed(2)}σ · ${baselineDrift.scansUsed} scans`
                        : `${baselineDrift.scansUsed}/${baselineDrift.minScansRequired} scans`}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">{baselineDrift.summary}</p>
                {baselineDrift.metrics.length > 0 && (
                  <div className="mt-2.5 grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    {baselineDrift.metrics.map((m) => (
                      <div key={m.metric} className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]">
                        <p className="text-[10px] text-muted-foreground truncate">{m.metric}</p>
                        <p className="font-semibold text-foreground">
                          {m.current}{m.unit} <span className="text-[10px] font-normal text-muted-foreground">(base {m.baselineMedian}{m.unit})</span>
                        </p>
                        <p className={`text-[10px] font-mono ${Math.abs(m.zScore) >= 2 ? "text-amber-400" : "text-emerald-400"}`}>
                          {m.zScore > 0 ? "+" : ""}{m.zScore}σ
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Spectrum */}
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Welch PSD spectral signature (100 Hz – 8 kHz)</p>
              <div className="flex items-end gap-[2px] h-24">
                {result.spectrum.map((s) => (
                  <div key={s.freq} title={`${s.freq} Hz`} style={{ height: `${Math.max(2, s.magnitude * 100)}%` }}
                    className="flex-1 rounded-t bg-honey/70" />
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                <span>100 Hz</span><span>2 kHz</span><span>4 kHz</span><span>8 kHz</span>
              </div>
            </div>

            {/* Feature table */}
            <div className="rounded-xl border border-border bg-card p-4 grid md:grid-cols-3 gap-x-6 gap-y-2 text-xs">
              {[
                ["Spectral centroid", `${result.aggregate.spectralCentroid.toFixed(0)} Hz`],
                ["Spectral rolloff (85%)", `${result.aggregate.spectralRolloff.toFixed(0)} Hz`],
                ["Spectral flatness / entropy", `${result.aggregate.spectralFlatness.toFixed(3)} / ${result.aggregate.spectralEntropy.toFixed(3)}`],
                ["YIN harmonicity / HNR", `${(result.aggregate.harmonicity * 100).toFixed(0)}% · ${result.aggregate.hnrDb.toFixed(1)} dB`],
                ["Spectral flux / ZCR", `${result.aggregate.spectralFlux.toFixed(3)} · ${result.aggregate.zcr.toFixed(4)}`],
                ["Clipping / Defensive hissing", `${(result.quality.clippingRatio * 100).toFixed(2)}% · ${result.hissing.detected ? `${result.hissing.events} win` : "None"}`],
              ].map(([k, v]) => (
                <p key={k as string} className="flex justify-between border-b border-border/50 pb-1">
                  <span className="text-muted-foreground">{k}</span><span className="text-foreground font-medium">{v}</span>
                </p>
              ))}
            </div>

            {/* Evidence-Tiered Findings */}
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-sm font-semibold text-honey flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> Bioacoustic findings &amp; inspection advisories
                </p>
                <span className="text-[10px] text-muted-foreground">
                  Peer-reviewed acoustic markers separated from physical-inspection advisories
                </span>
              </div>
              <div className="space-y-2">
                {result.diseases.map((d) => (
                  <div key={d.name} className="rounded-lg border border-border bg-background p-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground">{d.name}</span>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] uppercase ${sevTone(d.severity)}`}>{d.severity}</span>
                      {d.evidenceTier === "validated-acoustic" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px]">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Validated acoustic
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-400 text-[10px]">
                          <ClipboardCheck className="w-2.5 h-2.5" /> Correlative — physical check required
                        </span>
                      )}
                      <span className="ml-auto text-xs text-honey font-semibold">{(d.score * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-border overflow-hidden">
                      <div className="h-full bg-honey" style={{ width: `${d.score * 100}%` }} />
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">{d.rationale}</p>
                    <p className="text-[10px] text-muted-foreground/70 mt-0.5">Marker — {d.acousticMarker}</p>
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
                  osbhRatio: result.osbh?.ratio,
                  osbhState: result.osbh?.state,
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
              hiveId={selectedHiveObj?.id && /^[0-9a-f-]{36}$/i.test(selectedHiveObj.id) ? selectedHiveObj.id : null}
              apiaryId={selectedHiveObj?.apiary_id && /^[0-9a-f-]{36}$/i.test(selectedHiveObj.apiary_id) ? selectedHiveObj.apiary_id : null}
              soundAnalysisId={savedScanId}
              conditioning={conditioning}
              runtimeStatus={runtimeStatus}
              userId={user?.id}
            />

            <ModelCard />
          </div>
        )}

        {/* History */}
        <h2 className="font-display text-lg text-honey mb-2">Scan archive</h2>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">No archived scans yet.</p>
        ) : (
          <div className="space-y-2">
            {history.map((h) => {
              const top = (Array.isArray(h.disease_predictions) ? (h.disease_predictions as Disease[])[0] : null);
              return (
                <div key={h.id} className="rounded-xl border border-border bg-card p-3 flex flex-wrap items-center gap-3 text-xs">
                  <span className={`px-2 py-0.5 rounded-full border text-[11px] ${stateTone(h.health_state)}`}>{h.health_state}</span>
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
