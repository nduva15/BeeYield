import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deferInputTask, yieldToNextPaint } from '@/lib/yieldToMain';
import {
  Activity,
  AlertTriangle,
  Bug,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileVideo,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  ScanEye,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  Video,
  Wrench,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useViewMode } from '@/contexts/ViewModeContext';
import { ActionPlaybookCard } from '@/components/beeyield/ActionPlaybookCard';
import {
  type ActionPlaybook,
  buildWatchdogAlertPlaybook,
} from '@/lib/beekeeper-playbook';
import {
  imageAnalysisService,
  type AnalysisHistoryItem,
  type CropClassificationResponse,
  type CropExplanationResponse,
  type EntranceTrackResponse,
  type ImageAnalysisResponse,
  type VisionModelStatus,
} from '@/services/imageAnalysisService';
import BeeVisionDotCanvas, {
  buildCebaVisionSummary,
  type VisionOverlayMode,
} from '@/components/beeyield/BeeVisionDotCanvas';
import {
  evaluateCvAnalysisForHiveFlags,
  syncFrameSenseFlagsToHive,
} from '@/services/frameSenseHiveFlagService';
import {
  exportVerifiedSamplesAsJsonl,
  loadActiveLearningQueue,
  maybeEnqueueActiveLearningSample,
  submitActiveLearningVerification,
  type ActiveLearningQueueItem,
  type ActiveLearningVerdict,
} from '@/services/activeLearningService';
import { CLINICAL_DISCLOSURE, type AppLocale } from '@/lib/beevision-offline-db';

type LabTab = 'scanner' | 'classifier' | 'tracker';
type GateGeometryMode = 'langstroth_line' | 'ktbh_polygon';

interface EntrancePreFlightGate {
  status: 'pass' | 'warn' | 'rejected';
  durationS: number;
  targetFps: number;
  width: number;
  height: number;
  tenengrad: number;
  glarePct: number;
  reasonsEn: string[];
  reasonsSw: string[];
}

interface EntranceOfflineFallbackReport {
  framesSampled: number;
  effectiveFps: number;
  durationS: number;
  meanTenengrad: number;
  meanGlarePct: number;
  meanFrameMotionPct: number;
  onnxWeightsAvailable: boolean;
  onnxModelPath: string;
  gateGeometry: GateGeometryMode;
  backendError: string;
  guidanceEn: string;
  guidanceSw: string;
}

const ENTRANCE_ONNX_MODEL_URL = '/models/bee_entrance_yolo11n.int8.onnx';
const GATE_PERSIST_PREFIX = 'beeyield_beetrack_gate_v2_';

/**
 * Computes real Sobel Tenengrad sharpness and specular glare (%) on a Canvas 2D frame
 * for PRD-09 Stage 0 Pre-Flight Optical Gate.
 */
function measureCanvasOpticalMetrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): { tenengrad: number; glarePct: number } {
  const { data } = ctx.getImageData(0, 0, width, height);
  const totalPx = Math.max(1, width * height);
  const gray = new Float32Array(totalPx);
  let glareCount = 0;
  for (let i = 0; i < totalPx; i++) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    if (lum > 245) glareCount += 1;
  }

  let gradSum = 0;
  let gradCount = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 160));
  for (let y = 1; y < height - 1; y += step) {
    const rowUp = (y - 1) * width;
    const rowMid = y * width;
    const rowDn = (y + 1) * width;
    for (let x = 1; x < width - 1; x += step) {
      const gx =
        -gray[rowUp + x - 1] +
        gray[rowUp + x + 1] -
        2 * gray[rowMid + x - 1] +
        2 * gray[rowMid + x + 1] -
        gray[rowDn + x - 1] +
        gray[rowDn + x + 1];
      const gy =
        -gray[rowUp + x - 1] -
        2 * gray[rowUp + x] -
        gray[rowUp + x + 1] +
        gray[rowDn + x - 1] +
        2 * gray[rowDn + x] +
        gray[rowDn + x + 1];
      gradSum += (gx * gx + gy * gy) / 16.0;
      gradCount += 1;
    }
  }
  const tenengrad = gradCount > 0 ? Math.sqrt(gradSum / gradCount) : 0;
  return {
    tenengrad: Math.round(tenengrad * 10) / 10,
    glarePct: Math.round((glareCount / totalPx) * 1000) / 10,
  };
}

function evaluateEntrancePreFlight(params: {
  durationS: number;
  targetFps: number;
  width: number;
  height: number;
  tenengrad: number;
  glarePct: number;
}): EntrancePreFlightGate {
  const reasonsEn: string[] = [];
  const reasonsSw: string[] = [];
  let status: 'pass' | 'warn' | 'rejected' = 'pass';

  if (params.durationS < 2.0) {
    status = 'rejected';
    reasonsEn.push(
      `Clip duration is ${params.durationS.toFixed(1)}s (< 2.0s minimum). Record a steady 3–8 second entrance clip.`
    );
    reasonsSw.push(
      `Muda wa video ni sekunde ${params.durationS.toFixed(1)} (chini ya sekunde 2.0). Rekodi video tulivu ya sekunde 3–8.`
    );
  }
  if (params.targetFps < 10) {
    status = 'rejected';
    reasonsEn.push(
      `Sampling rate ${params.targetFps} FPS is below the 10 FPS Nyquist floor; bees jump between frames and break tracking.`
    );
    reasonsSw.push(
      `Kasi ya ${params.targetFps} FPS iko chini ya kiwango cha 10 FPS; nyuki wataruka kati ya fremu na kuvunja ufuatiliaji.`
    );
  } else if (params.targetFps < 15 && status !== 'rejected') {
    status = 'warn';
    reasonsEn.push(
      `Target ${params.targetFps} FPS is below the 15 FPS optimal rate for A. m. scutellata landing-board walking speed.`
    );
    reasonsSw.push(
      `Kasi ya ${params.targetFps} FPS iko chini ya kiwango bora cha 15 FPS kwa nyuki wanaotembea kwenye mlango wa mzinga.`
    );
  }
  if (params.tenengrad < 12.0) {
    status = 'rejected';
    reasonsEn.push(
      `Severe focus/motion blur detected (Tenengrad ${params.tenengrad.toFixed(1)} < 12). Brace phone 25–45 cm from the entrance.`
    );
    reasonsSw.push(
      `Ukungu mkubwa umegunduliwa (Tenengrad ${params.tenengrad.toFixed(1)} < 12). Shikilia simu kwa utulivu sm 25–45 kutoka mlangoni.`
    );
  } else if (params.tenengrad < 32.0 && status !== 'rejected') {
    status = 'warn';
    reasonsEn.push(
      `Moderate blur (Tenengrad ${params.tenengrad.toFixed(1)}). Macro Varroa/DWV detection requires Tenengrad ≥ 60 and ≥ 5.0 px/mm.`
    );
    reasonsSw.push(
      `Ukungu kidogo (Tenengrad ${params.tenengrad.toFixed(1)}). Kutambua Varroa/DWV kunahitaji picha kali (Tenengrad ≥ 60).`
    );
  }
  if (params.glarePct > 22.0 && status !== 'rejected') {
    status = 'warn';
    reasonsEn.push(
      `High midday glare (${params.glarePct.toFixed(1)}%). Shade the entrance board slightly to improve pollen-pellet recall.`
    );
    reasonsSw.push(
      `Mwanga mkali wa jua (${params.glarePct.toFixed(1)}%). Weka kivuli kidogo kwenye mlango ili kuona chavua vizuri.`
    );
  }

  return {
    status,
    durationS: Math.round(params.durationS * 100) / 100,
    targetFps: params.targetFps,
    width: params.width,
    height: params.height,
    tenengrad: params.tenengrad,
    glarePct: params.glarePct,
    reasonsEn,
    reasonsSw,
  };
}

async function probeEntranceOnnxWeights(): Promise<boolean> {
  try {
    const res = await fetch(ENTRANCE_ONNX_MODEL_URL, { method: 'HEAD' });
    const ct = res.headers.get('content-type') || '';
    // Avoid false positive when SPA dev/static server returns index.html on missing asset
    return res.ok && !ct.includes('text/html');
  } catch {
    return false;
  }
}

function buildCebaEntranceSummary(track: EntranceTrackResponse): string {
  const pfrText =
    track.pollen_foraging_ratio != null ? `${Math.round(track.pollen_foraging_ratio * 100)}%` : 'N/A (scale gated)';
  const lines = [
    `[PRD-09 BeeTrack v2.0 Entrance Telemetry]`,
    `Behavior State: ${(track.behavior_state || 'low_activity').replace(/_/g, ' ')}`,
    `Sampling: ${track.fps ?? 0} FPS · ${track.duration_s ?? 0}s · ${track.px_per_mm != null ? `${track.px_per_mm.toFixed(1)} px/mm` : 'uncalibrated scale'}`,
    `Flux: IN ${track.in_count ?? 0} (${(track.in_rate_bpm ?? 0).toFixed(1)} bees/min) | OUT ${track.out_count ?? 0} (${(track.out_rate_bpm ?? 0).toFixed(1)} bees/min) | Net ${(track.net_flux ?? 0).toFixed(1)} bees/min`,
    `Pollen Foraging Ratio (PFR): ${pfrText} (${track.pollen_carriers} pollen tracks)`,
    `Confirmed Tracks: ${track.unique_tracks} (Guard/Fanning: ${track.guard_fanning_tracks ?? 0}, Mean Tortuosity: ${track.mean_tortuosity?.toFixed(2) ?? '1.00'})`,
    `Temporal k-of-n Alerts: Varroa=${track.varroa_alerts}, DWV=${track.dwv_alerts}, Wasp=${track.wasp_invaders}, Ant/SHB=${track.ant_or_shb_alerts}`,
  ];
  if (track.varroa_alerts > 0 || track.dwv_alerts > 0) {
    lines.push(`Clinical Disclosure: ${CLINICAL_DISCLOSURE.en}`);
  }
  return lines.join('\n');
}

const LABEL_COLORS: Record<string, string> = {
  healthy: '#22c55e',
  'healthy (pollen)': '#10b981',
  varroa: '#ef4444',
  'varroa mite': '#dc2626',
  'varroa / shb': '#ef4444',
  'varroa / shb (early)': '#f59e0b',
  'deformed wing (dwv)': '#f97316',
  'wasp / hornet invader': '#ef4444',
  'ant intrusion': '#eab308',
  'robbing behavior': '#ef4444',
  'missing queen indicator': '#a855f7',
};

function colorForLabel(label?: string | null): string {
  if (!label) return '#f59e0b';
  const key = label.toLowerCase();
  if (LABEL_COLORS[key]) return LABEL_COLORS[key];
  if (key.includes('healthy') || key.includes('pollen')) return '#22c55e';
  if (key.includes('varroa') || key.includes('foulbrood') || key.includes('wasp')) return '#ef4444';
  if (key.includes('dwv') || key.includes('deformed') || key.includes('robbing')) return '#f97316';
  return '#f59e0b';
}

function severityClasses(severity: string): string {
  switch (severity.toLowerCase()) {
    case 'critical':
      return 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30';
    case 'high':
      return 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30';
    case 'medium':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
    default:
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
  }
}

export interface BeeVisionCVLabProps {
  embedded?: boolean;
  onClose?: () => void;
  onTabChange?: (tab: string, message?: string) => void;
  hives?: Array<{
    id: string;
    hive_code?: string | null;
    name?: string | null;
    hive_number?: string | null;
    code?: string | null;
    label?: string | null;
    hive_type?: string | null;
    apiary_id?: string | null;
  }>;
  apiaries?: Array<{ id: string; name?: string | null }>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getHiveDisplayLabel(
  h?: {
    id: string;
    hive_code?: string | null;
    name?: string | null;
    hive_number?: string | null;
    code?: string | null;
    label?: string | null;
    hive_type?: string | null;
  } | null,
): string {
  if (!h) return 'Hive';
  const primary =
    (h.hive_code && !UUID_PATTERN.test(h.hive_code) && h.hive_code) ||
    (h.name && !UUID_PATTERN.test(h.name) && h.name) ||
    (h.hive_number && !UUID_PATTERN.test(h.hive_number) && h.hive_number) ||
    (h.code && !UUID_PATTERN.test(h.code) && h.code) ||
    (h.label && !UUID_PATTERN.test(h.label) && h.label) ||
    `Hive #${h.id.slice(0, 6).toUpperCase()}`;
  return h.hive_type ? `${primary} (${h.hive_type})` : primary;
}

const OFFLINE_SCAN_QUEUE_KEY = 'beeyield_beevision_offline_queue_v1';

interface QueuedScan {
  id: string;
  filename: string;
  hiveId: string;
  apiaryId: string;
  queuedAt: string;
  dataUrl: string;
}

function buildVisionFindingPlaybook(
  findingLabel: string,
  confidenceScore: number,
  technicalDetails: Array<{ label: string; value: string }> = [],
): ActionPlaybook {
  const norm = (findingLabel || 'healthy').toLowerCase();
  const prob = Number.isFinite(confidenceScore)
    ? confidenceScore > 1
      ? Math.min(1, confidenceScore / 100)
      : Math.max(0, confidenceScore)
    : 0.5;

  if (norm.includes('varroa') || norm.includes('mite') || norm.includes('dwv') || norm.includes('deformed wing')) {
    const base = buildWatchdogAlertPlaybook(
      'varroa',
      prob >= 0.7 ? 'critical' : 'warning',
      `Photo check flagged ${findingLabel} — confirm with a 300-bee alcohol or sugar wash before treating.`,
      false,
    );
    return {
      ...base,
      id: `vision-varroa-${Math.round(prob * 100)}`,
      technicalDetails: [...(base.technicalDetails || []), ...technicalDetails],
      sourceEngine: 'beevision',
    };
  }

  if (norm.includes('robb') || norm.includes('wasp') || norm.includes('hornet') || norm.includes('ant') || norm.includes('beetle') || norm.includes('shb')) {
    const base = buildWatchdogAlertPlaybook(
      norm.includes('robb') ? 'robbing' : 'pest',
      prob >= 0.65 ? 'critical' : 'warning',
      `Entrance/comb check flagged ${findingLabel}. Reduce hive entrance and protect stands.`,
      false,
    );
    return {
      ...base,
      id: `vision-pest-${Math.round(prob * 100)}`,
      technicalDetails: [...(base.technicalDetails || []), ...technicalDetails],
      sourceEngine: 'beevision',
    };
  }

  if (norm.includes('queen')) {
    return {
      id: 'vision-queen-check',
      category: 'queen_health',
      urgency: 'inspect_48h',
      urgencyLabel: {
        en: 'Inspect within 48 hours',
        sw: 'Kagua ndani ya saa 48',
      },
      headline: {
        en: 'Possible missing queen sign — check 2–3 middle brood frames for fresh eggs',
        sw: 'Dalili ya kukosekana kwa malkia — kagua fremu 2–3 za katikati kuona mayai mapya',
      },
      whatBeesAreSignaling: {
        en: 'A single photo flagged a queen-health indicator, which needs a direct brood-box check to confirm.',
        sw: 'Picha moja imeonyesha dalili ya tatizo la malkia, ambayo inahitaji kuthibitishwa kwa kukagua fremu za mabuu.',
      },
      whyItMatters: {
        en: 'Confirming eggs early prevents unnecessary requeening while protecting colony strength if the queen was lost.',
        sw: 'Kuthibitisha mayai mapema huzuia kumbadilisha malkia bila sababu huku ukilinda nguvu ya kundi.',
      },
      steps: {
        en: [
          'Open the brood box in calm weather and inspect 2–3 central frames for single upright eggs.',
          'Look on the middle face of the comb for smooth emergency queen cells before buying or introducing a new queen.',
          'If no eggs and no queen cells exist, add a test frame of fresh eggs from a strong hive.',
        ],
        sw: [
          'Fungua kisanduku cha mabuu hali ikiwa tulivu na kagua fremu 2–3 za katikati kuona mayai moja moja.',
          'Angalia katikati ya sega kuona seli za dharura za malkia kabla ya kuingiza malkia mpya.',
          'Kama hakuna mayai wala seli za malkia, weka fremu yenye mayai mapya kutoka mzinga imara.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Fresh single eggs checked on at least 2 central frames',
          'Middle of comb checked for emergency replacement queen cells',
          'Hive sound checked for calm hum vs restless roar',
        ],
        sw: [
          'Mayai mapya yamekaguliwa kwenye angalau fremu 2 za katikati',
          'Katikati ya sega kumekaguliwa kuona seli za dharura za malkia',
          'Sauti ya mzinga imekaguliwa kuona kama ni tulivu au ina mvumo mkubwa',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT requeen from a single photo alone — always inspect brood frames first.',
          'Do NOT destroy queen cells on the middle face of the comb.',
        ],
        sw: [
          'USIBADILISHE malkia kwa picha moja pekee — kagua fremu za mabuu kwanza.',
          'USIHARIBU seli za malkia zilizoko katikati ya sega.',
        ],
      },
      confidencePlain: {
        en: 'Photo advisory — confirm inside the hive before requeening',
        sw: 'Ushauri wa picha — thibitisha ndani ya mzinga kabla ya kubadilisha malkia',
      },
      confidenceScore: prob,
      sensorsConnected: false,
      technicalDetails,
      sourceEngine: 'beevision',
    };
  }

  return {
    id: 'vision-healthy',
    category: 'comb_health',
    urgency: 'routine_clear',
    urgencyLabel: {
      en: 'All clear — routine care',
      sw: 'Hali ni salama — matunzo ya kawaida',
    },
    headline: {
      en: 'Bees look calm and healthy in this check',
      sw: 'Nyuki wanaonekana wenye afya na utulivu kwenye ukaguzi huu',
    },
    whatBeesAreSignaling: {
      en: 'No major visible Varroa mites, deformed wings, wasps, or robbing signs crossed the alert limit.',
      sw: 'Hakuna dalili kubwa za Varroa, mabawa yaliyoharibika, nyigu au wizi wa asali zilizozidi kiwango cha tahadhari.',
    },
    whyItMatters: {
      en: 'Saving regular healthy photo checks builds a clear baseline so future changes stand out early.',
      sw: 'Kuhifadhi picha za afya mara kwa mara hujenga kumbukumbu ili mabadiliko ya baadaye yaonekane mapema.',
    },
    steps: {
      en: [
        'Continue your regular 14-day brood-box checks and seasonal Varroa washes.',
        'Keep clean water nearby and hive stand ant guards fresh.',
      ],
      sw: [
        'Endelea na ukaguzi wako wa kawaida kila siku 14 na vipimo vya msimu vya Varroa.',
        'Weka maji safi karibu na hakikisha vizuizi vya siafu viko sawa.',
      ],
    },
    inspectionChecklist: {
      en: [
        'Returning bees carrying pollen pellets steadily',
        'Hive entrance clear with calm guard bees',
      ],
      sw: [
        'Nyuki wanaorudi wanaleta chavua miguuni',
        'Mlango wa mzinga uko wazi na nyuki walinzi ni watulivu',
      ],
    },
    doNotDo: {
      en: [
        'Do NOT apply chemical miticides when no pest threshold has been reached.',
        'Do NOT spray pesticides near the apiary while bees are flying.',
      ],
      sw: [
        'USITUMIE dawa za kemikali wakati hakuna kiwango cha hatari cha wadudu.',
        'USINYUNYIZIE dawa za kuua wadudu karibu na mizinga nyuki wanaporuka.',
      ],
    },
    confidencePlain: {
      en: 'Clear visual check — continue normal care',
      sw: 'Ukaguzi wa picha uko salama — endelea na matunzo ya kawaida',
    },
    confidenceScore: Math.max(0.75, prob),
    sensorsConnected: false,
    technicalDetails,
    sourceEngine: 'beevision',
  };
}

export default function BeeVisionCVLab({ embedded = false, onTabChange, hives = [], apiaries = [] }: BeeVisionCVLabProps) {
  const { language } = useLanguage();
  const { isProView } = useViewMode();
  const isSw = (language || '').toLowerCase().startsWith('sw');
  const [showTechMetrics, setShowTechMetrics] = useState<boolean>(isProView);
  const [activeTab, setActiveTab] = useState<LabTab>('scanner');
  const [modelStatus, setModelStatus] = useState<VisionModelStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Hive & Apiary context + Scan history + Offline queue
  const [selectedApiaryId, setSelectedApiaryId] = useState<string>('');
  const [selectedHiveId, setSelectedHiveId] = useState<string>('');
  const [scanHistory, setScanHistory] = useState<AnalysisHistoryItem[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<QueuedScan[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_SCAN_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Tab 1: Frame & Hive Scanner state
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [confidence, setConfidence] = useState(0.35);
  const [overlap, setOverlap] = useState(0.45);
  const [analysisType, setAnalysisType] = useState<'full' | 'detection_only' | 'health_only'>('full');
  const [enableTta, setEnableTta] = useState(true);
  const [overlayMode, setOverlayMode] = useState<VisionOverlayMode>('dots_and_boxes');
  const [cebaFollowup, setCebaFollowup] = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ImageAnalysisResponse | null>(null);

  // Tab 2: Single-Bee Crop Classifier state
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropPreviewUrl, setCropPreviewUrl] = useState<string | null>(null);
  const [cropTta, setCropTta] = useState(true);
  const [cropGradCam, setCropGradCam] = useState(true);
  const [cropLoading, setCropLoading] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const [cropResult, setCropResult] = useState<(CropClassificationResponse & Partial<CropExplanationResponse>) | null>(null);

  // Tab 3: PRD-09 BeeTrack v2.0 Entrance Video / Camera Tracker state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [burstFps, setBurstFps] = useState(15);
  const [burstSeconds, setBurstSeconds] = useState(3);
  const [gateGeometry, setGateGeometry] = useState<GateGeometryMode>('langstroth_line');
  const [gatePosNorm, setGatePosNorm] = useState(0.5);
  const [ktbhZone, setKtbhZone] = useState<{ x1: number; y1: number; x2: number; y2: number }>({
    x1: 0.15,
    y1: 0.2,
    x2: 0.85,
    y2: 0.55,
  });
  const [inwardSide, setInwardSide] = useState<'top' | 'bottom' | 'left' | 'right'>('top');
  const [trackLocale, setTrackLocale] = useState<AppLocale>(() =>
    (language || '').toLowerCase().startsWith('sw') ? 'sw' : 'en'
  );
  const [preFlightGate, setPreFlightGate] = useState<EntrancePreFlightGate | null>(null);

  useEffect(() => {
    setShowTechMetrics(isProView);
  }, [isProView]);

  useEffect(() => {
    setTrackLocale((language || '').toLowerCase().startsWith('sw') ? 'sw' : 'en');
  }, [language]);

  const scannerPlaybook = useMemo<ActionPlaybook | null>(() => {
    if (!scanResult) return null;
    const topIndicator = scanResult.results.disease_indicators[0];
    const finding =
      topIndicator?.disease ||
      scanResult.results.predicted_health_class ||
      scanResult.results.health_status ||
      'healthy';
    const conf =
      topIndicator?.probability ??
      scanResult.results.confidence ??
      scanResult.results.health_score / 100;
    return buildVisionFindingPlaybook(finding, conf, [
      { label: 'Health Score', value: `${scanResult.results.health_score}/100` },
      { label: 'Detections', value: String(scanResult.results.bee_count) },
      { label: 'Latency', value: `${scanResult.processing_time_ms}ms` },
    ]);
  }, [scanResult]);

  const cropPlaybook = useMemo<ActionPlaybook | null>(() => {
    if (!cropResult) return null;
    return buildVisionFindingPlaybook(cropResult.display_label, cropResult.confidence, [
      { label: 'Predicted Class', value: cropResult.display_label },
      { label: 'Confidence', value: `${(cropResult.confidence * 100).toFixed(1)}%` },
      { label: 'Latency', value: `${cropResult.processing_time_ms}ms` },
    ]);
  }, [cropResult]);

  const [browserFallbackReport, setBrowserFallbackReport] = useState<EntranceOfflineFallbackReport | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<EntranceTrackResponse | null>(null);

  const trackerPlaybook = useMemo<ActionPlaybook | null>(() => {
    if (!trackResult) return null;
    let finding = trackResult.behavior_state || 'healthy';
    let conf = 0.78;
    if (trackResult.varroa_alerts > 0 || trackResult.dwv_alerts > 0) {
      finding = 'varroa_dwv';
      conf = 0.8;
    } else if (trackResult.wasp_invaders > 0 || trackResult.ant_or_shb_alerts > 0) {
      finding = 'wasp_ant_pest';
      conf = 0.8;
    }
    return buildVisionFindingPlaybook(finding, conf, [
      { label: 'IN / OUT Count', value: `${trackResult.in_count ?? 0} / ${trackResult.out_count ?? 0}` },
      {
        label: 'Pollen Ratio (PFR)',
        value:
          trackResult.pollen_foraging_ratio != null
            ? `${Math.round(trackResult.pollen_foraging_ratio * 100)}%`
            : 'N/A',
      },
      { label: 'Confirmed Tracks', value: String(trackResult.unique_tracks) },
    ]);
  }, [trackResult]);
  const [cameraActive, setCameraActive] = useState(false);
  const [alQueue, setAlQueue] = useState<ActiveLearningQueueItem[]>(() => loadActiveLearningQueue());
  const [alWashCount, setAlWashCount] = useState<string>('');
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const skipNextGateSaveRef = useRef<boolean>(true);

  const refreshModelStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const status = await imageAnalysisService.getModelStatus();
      setModelStatus(status);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshModelStatus();
  }, [refreshModelStatus]);

  useEffect(() => {
    let active = true;
    imageAnalysisService
      .listAnalyses({
        hive_id: selectedHiveId || undefined,
        apiary_id: selectedApiaryId || undefined,
        limit: 8,
      })
      .then((res) => {
        if (active && res?.items) setScanHistory(res.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedHiveId, selectedApiaryId]);

  const persistQueue = useCallback((next: QueuedScan[]) => {
    setOfflineQueue(next);
    try {
      localStorage.setItem(OFFLINE_SCAN_QUEUE_KEY, JSON.stringify(next.slice(0, 10)));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const filteredHives = selectedApiaryId
    ? hives.filter((h) => !h.apiary_id || h.apiary_id === selectedApiaryId)
    : hives;

  // Cleanup preview object URLs & camera stream
  useEffect(() => {
    return () => {
      if (scanPreviewUrl) URL.revokeObjectURL(scanPreviewUrl);
      if (cropPreviewUrl) URL.revokeObjectURL(cropPreviewUrl);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [scanPreviewUrl, cropPreviewUrl]);

  const handleSelectScanFile = (file: File | null, autoAnalyze = false) => {
    if (!file) return;
    if (scanPreviewUrl) URL.revokeObjectURL(scanPreviewUrl);
    const nextUrl = URL.createObjectURL(file);
    startTransition(() => {
      setScanFile(file);
      setScanPreviewUrl(nextUrl);
      setScanResult(null);
      setScanError(null);
    });
    if (autoAnalyze) {
      void handleRunScan(file);
    }
  };

  const handleRunScan = async (fileOverride?: File) => {
    const targetFile = fileOverride || scanFile;
    if (!targetFile) return;
    setScanLoading(true);
    setScanError(null);
    try {
      const formData = new FormData();
      formData.append('image', targetFile);
      formData.append('enable_tta', String(enableTta));
      if (selectedHiveId) formData.append('hive_id', selectedHiveId);
      if (selectedApiaryId) formData.append('apiary_id', selectedApiaryId);
      const res = await imageAnalysisService.analyzeImage(formData, {
        confidence,
        overlap,
        analysis_type: analysisType,
      });
      setScanResult(res);
      const linkedHive = selectedHiveId ? hives.find((h) => h.id === selectedHiveId) : undefined;
      const hiveCode = linkedHive
        ? getHiveDisplayLabel(linkedHive)
        : selectedHiveId
          ? `Hive #${selectedHiveId.slice(0, 6).toUpperCase()}`
          : 'Unlinked Hive';
      if (selectedHiveId) {
        const hiveFlag = evaluateCvAnalysisForHiveFlags({
          hiveId: selectedHiveId,
          hiveCode,
          cv: res,
          source: 'beevision_cv',
        });
        void syncFrameSenseFlagsToHive(hiveFlag);
      }
      const predictedLabel = res.results.predicted_health_class || res.results.health_status || 'unknown';
      const predictedConf = Number(res.results.confidence ?? 0);
      const varroaCount = Number(
        res.results.varroa_count ??
          (res.results.detections || []).filter((d) => /varroa|mite/i.test(`${d.label} ${d.health ?? ''}`)).length
      );
      const queuedAl = maybeEnqueueActiveLearningSample({
        sampleId: res.analysis_id || `scan-${Date.now()}`,
        hiveId: selectedHiveId || 'unlinked-hive',
        hiveName: hiveCode,
        predictedLabel,
        confidence: predictedConf,
        hasAlert: predictedLabel.toLowerCase() !== 'healthy' || varroaCount > 0,
      });
      if (queuedAl) {
        setAlQueue(loadActiveLearningQueue());
      }
      setScanHistory((prev) => [
        {
          id: res.analysis_id,
          bee_count: res.results.bee_count,
          health_score: res.results.health_score,
          health_status: res.results.health_status,
          created_at: res.created_at,
          hive_id: selectedHiveId || null,
          apiary_id: selectedApiaryId || null,
        },
        ...prev.filter((item) => item.id !== res.analysis_id),
      ].slice(0, 8));
    } catch (err: any) {
      setScanError(err?.message || 'Failed to analyze image. You can queue this photo offline and retry later.');
    } finally {
      setScanLoading(false);
    }
  };

  const handleQueueOffline = async () => {
    if (!scanFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const item: QueuedScan = {
        id: `q-${Date.now()}`,
        filename: scanFile.name,
        hiveId: selectedHiveId,
        apiaryId: selectedApiaryId,
        queuedAt: new Date().toISOString(),
        dataUrl: String(reader.result || ''),
      };
      persistQueue([item, ...offlineQueue]);
    };
    reader.readAsDataURL(scanFile);
  };

  const handleSyncOfflineQueue = async () => {
    if (!offlineQueue.length) return;
    setScanLoading(true);
    setScanError(null);
    const remaining: QueuedScan[] = [];
    for (const item of offlineQueue) {
      try {
        const blob = await (await fetch(item.dataUrl)).blob();
        const formData = new FormData();
        formData.append('image', blob, item.filename);
        formData.append('enable_tta', String(enableTta));
        if (item.hiveId) formData.append('hive_id', item.hiveId);
        if (item.apiaryId) formData.append('apiary_id', item.apiaryId);
        const res = await imageAnalysisService.analyzeImage(formData, {
          confidence,
          overlap,
          analysis_type: analysisType,
        });
        setScanResult(res);
        const targetHiveId = item.hiveId || selectedHiveId;
        const linkedHive = targetHiveId ? hives.find((h) => h.id === targetHiveId) : undefined;
        const hiveCode = linkedHive
          ? getHiveDisplayLabel(linkedHive)
          : targetHiveId
            ? `Hive #${targetHiveId.slice(0, 6).toUpperCase()}`
            : 'Unlinked Hive';
        if (targetHiveId) {
          const hiveFlag = evaluateCvAnalysisForHiveFlags({
            hiveId: targetHiveId,
            hiveCode,
            cv: res,
            source: 'beevision_cv',
          });
          void syncFrameSenseFlagsToHive(hiveFlag);
        }
        const predictedLabel = res.results.predicted_health_class || res.results.health_status || 'unknown';
        const predictedConf = Number(res.results.confidence ?? 0);
        const varroaCount = Number(
          res.results.varroa_count ??
            (res.results.detections || []).filter((d) => /varroa|mite/i.test(`${d.label} ${d.health ?? ''}`)).length
        );
        const queuedAl = maybeEnqueueActiveLearningSample({
          sampleId: res.analysis_id || `scan-${Date.now()}`,
          hiveId: targetHiveId || 'unlinked-hive',
          hiveName: hiveCode,
          predictedLabel,
          confidence: predictedConf,
          hasAlert: predictedLabel.toLowerCase() !== 'healthy' || varroaCount > 0,
        });
        if (queuedAl) {
          setAlQueue(loadActiveLearningQueue());
        }
      } catch {
        remaining.push(item);
      }
    }
    persistQueue(remaining);
    setScanLoading(false);
  };

  const handleSelectCropFile = (file: File | null) => {
    if (!file) return;
    if (cropPreviewUrl) URL.revokeObjectURL(cropPreviewUrl);
    const nextUrl = URL.createObjectURL(file);
    startTransition(() => {
      setCropFile(file);
      setCropPreviewUrl(nextUrl);
      setCropResult(null);
      setCropError(null);
    });
  };

  const handleRunCropClassifier = async () => {
    if (!cropFile) return;
    setCropLoading(true);
    setCropError(null);
    try {
      const res = cropGradCam
        ? await imageAnalysisService.explainCrop(cropFile, {
            enable_tta: cropTta,
            filename: cropFile.name,
          })
        : await imageAnalysisService.classifyCrop(cropFile, {
            enable_tta: cropTta,
            filename: cropFile.name,
          });
      setCropResult(res);
    } catch (err: any) {
      setCropError(err?.message || 'Crop classification failed. Check that services/ml-api is reachable.');
    } finally {
      setCropLoading(false);
    }
  };

  // Load persisted per-hive Virtual Entrance Gate geometry (PRD-09 Section 6.1)
  // Uses skipNextGateSaveRef so switching hives never overwrites the target hive's saved gate with stale state.
  useEffect(() => {
    const hiveKey = selectedHiveId || 'default';
    const defaultKtbh = { x1: 0.15, y1: 0.2, x2: 0.85, y2: 0.55 };
    skipNextGateSaveRef.current = true;
    try {
      const raw = localStorage.getItem(`${GATE_PERSIST_PREFIX}${hiveKey}`);
      if (!raw) {
        setGateGeometry('langstroth_line');
        setGatePosNorm(0.5);
        setInwardSide('top');
        setKtbhZone(defaultKtbh);
      } else {
        const saved = JSON.parse(raw);
        setGateGeometry(
          saved.gateGeometry === 'ktbh_polygon' ? 'ktbh_polygon' : 'langstroth_line'
        );
        setGatePosNorm(typeof saved.gatePosNorm === 'number' ? saved.gatePosNorm : 0.5);
        setInwardSide(
          ['top', 'bottom', 'left', 'right'].includes(saved.inwardSide) ? saved.inwardSide : 'top'
        );
        setKtbhZone(
          saved.ktbhZone && typeof saved.ktbhZone.x1 === 'number' ? saved.ktbhZone : defaultKtbh
        );
      }
    } catch {
      setGateGeometry('langstroth_line');
      setGatePosNorm(0.5);
      setInwardSide('top');
      setKtbhZone(defaultKtbh);
    }
  }, [selectedHiveId]);

  useEffect(() => {
    if (skipNextGateSaveRef.current) {
      skipNextGateSaveRef.current = false;
      return;
    }
    const hiveKey = selectedHiveId || 'default';
    try {
      localStorage.setItem(
        `${GATE_PERSIST_PREFIX}${hiveKey}`,
        JSON.stringify({ gateGeometry, gatePosNorm, inwardSide, ktbhZone })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedHiveId, gateGeometry, gatePosNorm, inwardSide, ktbhZone]);

  // Re-evaluate pre-flight FPS gate whenever burstFps slider moves
  useEffect(() => {
    setPreFlightGate((prev) =>
      prev
        ? evaluateEntrancePreFlight({
            durationS: prev.durationS,
            targetFps: burstFps,
            width: prev.width,
            height: prev.height,
            tenengrad: prev.tenengrad,
            glarePct: prev.glarePct,
          })
        : null
    );
  }, [burstFps]);

  const buildGateCoords = () => {
    if (gateGeometry === 'ktbh_polygon') {
      return {
        gate_x1: ktbhZone.x1,
        gate_y1: ktbhZone.y2,
        gate_x2: ktbhZone.x2,
        gate_y2: ktbhZone.y2,
        inward_side: 'top' as const,
      };
    }
    const isHorizontal = inwardSide === 'top' || inwardSide === 'bottom';
    return isHorizontal
      ? { gate_x1: 0.0, gate_y1: gatePosNorm, gate_x2: 1.0, gate_y2: gatePosNorm, inward_side: inwardSide }
      : { gate_x1: gatePosNorm, gate_y1: 0.0, gate_x2: gatePosNorm, gate_y2: 1.0, inward_side: inwardSide };
  };

  /**
   * PRD-09 Nyquist Contiguous Burst Sampler:
   * Extracts consecutive frames at 12-20 FPS (dt = 50-83 ms) rather than
   * uniformly sub-sampling the entire video (~1 FPS), preserving inter-frame
   * IoU overlap so ByteTrack + Kalman can compute valid IN/OUT flux.
   */
  const sampleContiguousBurstFromVideoFile = async (
    file: File,
    targetFps: number,
    windowSec: number
  ): Promise<{
    blobs: Blob[];
    effectiveFps: number;
    durationS: number;
    meanTenengrad: number;
    meanGlarePct: number;
    meanFrameMotionPct: number;
  }> => {
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error('Could not decode video file.'));
      });

      const rawDuration = video.duration;
      const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.max(0.2, rawDuration) : Math.max(0.5, windowSec);
      const effectiveWindow = Math.min(duration, Math.max(0.5, windowSec));
      const frameCount = Math.min(150, Math.max(5, Math.round(effectiveWindow * targetFps)));
      const dt = effectiveWindow / frameCount;
      const effectiveFps = frameCount / Math.max(effectiveWindow, 0.1);

      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1280, Math.max(640, video.videoWidth || 960));
      canvas.height = Math.round(canvas.width * ((video.videoHeight || 540) / (video.videoWidth || 960)));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      const blobs: Blob[] = [];
      let tenSum = 0;
      let glareSum = 0;
      let opticalCount = 0;
      let prevSampleLuma: Float32Array | null = null;
      let motionSum = 0;
      let motionPairs = 0;
      const sampleStride = Math.max(1, Math.floor(frameCount / 6));

      for (let i = 0; i < frameCount; i++) {
        const targetTime = Math.max(0, Math.min(duration - 0.02, i * dt));
        if (Math.abs(video.currentTime - targetTime) >= 0.001) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (!done) {
                done = true;
                video.onseeked = null;
                resolve();
              }
            };
            video.onseeked = finish;
            video.currentTime = targetTime;
            window.setTimeout(finish, 1500);
          });
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        if (i % sampleStride === 0) {
          const metrics = measureCanvasOpticalMetrics(ctx, canvas.width, canvas.height);
          tenSum += metrics.tenengrad;
          glareSum += metrics.glarePct;
          opticalCount += 1;

          // Coarse luma diff on 64x36 grid for genuine client-side motion-activity audit
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          const stepX = Math.max(1, Math.floor(canvas.width / 64));
          const stepY = Math.max(1, Math.floor(canvas.height / 36));
          const curLuma = new Float32Array(64 * 36);
          let k = 0;
          for (let y = 0; y < 36; y++) {
            const py = Math.min(canvas.height - 1, y * stepY);
            for (let x = 0; x < 64; x++) {
              const px = Math.min(canvas.width - 1, x * stepX);
              const off = (py * canvas.width + px) * 4;
              curLuma[k++] = 0.299 * imgData[off] + 0.587 * imgData[off + 1] + 0.114 * imgData[off + 2];
            }
          }
          if (prevSampleLuma) {
            let changed = 0;
            for (let j = 0; j < curLuma.length; j++) {
              if (Math.abs(curLuma[j] - prevSampleLuma[j]) > 14) changed += 1;
            }
            motionSum += (changed / curLuma.length) * 100.0;
            motionPairs += 1;
          }
          prevSampleLuma = curLuma;
        }

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
        if (blob) blobs.push(blob);
      }
      return {
        blobs,
        effectiveFps,
        durationS: effectiveWindow,
        meanTenengrad: opticalCount > 0 ? Math.round((tenSum / opticalCount) * 10) / 10 : 0,
        meanGlarePct: opticalCount > 0 ? Math.round((glareSum / opticalCount) * 10) / 10 : 0,
        meanFrameMotionPct: motionPairs > 0 ? Math.round((motionSum / motionPairs) * 10) / 10 : 0,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleSelectVideoFile = async (file: File | null) => {
    startTransition(() => {
      setVideoFile(file);
      setVideoPreviewUrl(null);
      setTrackError(null);
      setTrackResult(null);
      setPreFlightGate(null);
      setBrowserFallbackReport(null);
    });
    if (!file) return;
    await yieldToNextPaint();
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error('Could not decode video preview.'));
      });
      const durationS =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : burstSeconds;
      const vWidth = video.videoWidth || 640;
      const vHeight = video.videoHeight || 360;

      const seekTarget = Math.min(0.2, Math.max(0, durationS * 0.15));
      if (Math.abs(video.currentTime - seekTarget) >= 0.001) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              video.onseeked = null;
              resolve();
            }
          };
          video.onseeked = finish;
          video.currentTime = seekTarget;
          window.setTimeout(finish, 1500);
        });
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(640, vWidth);
      canvas.height = Math.round(canvas.width * (vHeight / vWidth));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await yieldToNextPaint();
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const previewDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const optical = measureCanvasOpticalMetrics(ctx, canvas.width, canvas.height);
        const gateReport = evaluateEntrancePreFlight({
          durationS,
          targetFps: burstFps,
          width: vWidth,
          height: vHeight,
          tenengrad: optical.tenengrad,
          glarePct: optical.glarePct,
        });
        startTransition(() => {
          setVideoPreviewUrl(previewDataUrl);
          setPreFlightGate(gateReport);
        });
      }
    } catch {
      // Preview is optional; tracking will report decode errors if any
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleRunVideoTracking = async () => {
    if (!videoFile) return;
    if (preFlightGate?.status === 'rejected') {
      const msgs = trackLocale === 'sw' ? preFlightGate.reasonsSw : preFlightGate.reasonsEn;
      setTrackError(msgs.join(' '));
      return;
    }
    setTrackLoading(true);
    setTrackError(null);
    setBrowserFallbackReport(null);
    try {
      const gate = buildGateCoords();
      // 1. Prefer direct server-side OpenCV burst decoding (/api/v1/video/track-entrance)
      try {
        const directRes = await imageAnalysisService.trackEntranceVideo(videoFile, {
          confidence,
          overlap,
          target_fps: burstFps,
          burst_seconds: burstSeconds,
          ...gate,
        });
        setTrackResult(directRes);
        return;
      } catch {
        // Fall back to client-side contiguous burst frame extraction
      }

      const sampled = await sampleContiguousBurstFromVideoFile(
        videoFile,
        burstFps,
        burstSeconds
      );
      if (sampled.blobs.length === 0) throw new Error('No frames could be extracted from video.');
      try {
        const res = await imageAnalysisService.trackEntranceSequence(sampled.blobs, {
          confidence,
          overlap,
          enable_tta: false,
          fps: Number(sampled.effectiveFps.toFixed(2)),
          ...gate,
        });
        setTrackResult(res);
      } catch (backendErr: any) {
        // PRD-09 Section 6.2 honest offline/browser fallback: never fabricate tracks without mounted weights
        const weightsAvailable = await probeEntranceOnnxWeights();
        setTrackResult(null);
        setBrowserFallbackReport({
          framesSampled: sampled.blobs.length,
          effectiveFps: Math.round(sampled.effectiveFps * 10) / 10,
          durationS: Math.round(sampled.durationS * 100) / 100,
          meanTenengrad: sampled.meanTenengrad,
          meanGlarePct: sampled.meanGlarePct,
          meanFrameMotionPct: sampled.meanFrameMotionPct,
          onnxWeightsAvailable: weightsAvailable,
          onnxModelPath: ENTRANCE_ONNX_MODEL_URL,
          gateGeometry,
          backendError: backendErr?.message || 'Cloud service unreachable',
          guidanceEn:
            'Ceba AI cloud video analysis is temporarily offline. Local video optical quality was verified with zero synthetic counts.',
          guidanceSw:
            'Uchambuzi wa video mtandaoni haupatikani kwa sasa. Ubora wa video umepimwa bila kubuni idadi ya nyuki.',
        });
      }
    } catch (err: any) {
      setTrackError(err?.message || 'Entrance tracking failed.');
    } finally {
      setTrackLoading(false);
    }
  };

  const toggleCamera = async () => {
    if (cameraActive) {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      setCameraActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      mediaStreamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoElRef.current) {
          videoElRef.current.srcObject = stream;
          videoElRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setTrackError('Camera permission denied or no camera available.');
    }
  };

  const handleCaptureCameraBurst = async () => {
    const videoEl = videoElRef.current;
    if (!videoEl || !cameraActive) return;
    setTrackLoading(true);
    setTrackError(null);
    setBrowserFallbackReport(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoEl.videoWidth || 640;
      canvas.height = videoEl.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const frames: Blob[] = [];
      let tenSum = 0;
      let glareSum = 0;
      let opticalCount = 0;
      const intervalMs = Math.round(1000 / Math.max(10, Math.min(15, burstFps)));
      const burstCount = Math.min(60, Math.max(15, Math.round(burstSeconds * (1000 / intervalMs))));
      const sampleStride = Math.max(1, Math.floor(burstCount / 5));
      const tStart = performance.now();
      for (let i = 0; i < burstCount; i++) {
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        if (i % sampleStride === 0) {
          const metrics = measureCanvasOpticalMetrics(ctx, canvas.width, canvas.height);
          tenSum += metrics.tenengrad;
          glareSum += metrics.glarePct;
          opticalCount += 1;
        }
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
        if (blob) frames.push(blob);
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      const elapsedSec = Math.max(0.2, (performance.now() - tStart) / 1000);
      const measuredFps = frames.length / elapsedSec;
      const meanTenengrad = opticalCount > 0 ? Math.round((tenSum / opticalCount) * 10) / 10 : 0;
      const meanGlarePct = opticalCount > 0 ? Math.round((glareSum / opticalCount) * 10) / 10 : 0;

      const gateReport = evaluateEntrancePreFlight({
        durationS: elapsedSec,
        targetFps: Math.round(measuredFps),
        width: canvas.width,
        height: canvas.height,
        tenengrad: meanTenengrad,
        glarePct: meanGlarePct,
      });
      setPreFlightGate(gateReport);
      if (gateReport.status === 'rejected') {
        const msgs = trackLocale === 'sw' ? gateReport.reasonsSw : gateReport.reasonsEn;
        setTrackError(msgs.join(' '));
        return;
      }

      try {
        const res = await imageAnalysisService.trackEntranceSequence(frames, {
          confidence,
          overlap,
          enable_tta: false,
          fps: Number(measuredFps.toFixed(2)),
          ...buildGateCoords(),
        });
        setTrackResult(res);
      } catch (backendErr: any) {
        const weightsAvailable = await probeEntranceOnnxWeights();
        setTrackResult(null);
        setBrowserFallbackReport({
          framesSampled: frames.length,
          effectiveFps: Math.round(measuredFps * 10) / 10,
          durationS: Math.round(elapsedSec * 100) / 100,
          meanTenengrad,
          meanGlarePct,
          meanFrameMotionPct: 0,
          onnxWeightsAvailable: weightsAvailable,
          onnxModelPath: ENTRANCE_ONNX_MODEL_URL,
          gateGeometry,
          backendError: backendErr?.message || 'Cloud service unreachable',
          guidanceEn:
            'Ceba AI cloud video analysis is temporarily offline. Live burst optical quality was verified locally with zero synthetic counts.',
          guidanceSw:
            'Uchambuzi wa video mtandaoni haupatikani kwa sasa. Ubora wa picha umepimwa bila kubuni idadi ya nyuki.',
        });
      }
    } catch (err: any) {
      setTrackError(err?.message || 'Live burst tracking failed.');
    } finally {
      setTrackLoading(false);
    }
  };

  return (
    <div className={`w-full ${embedded ? '' : 'max-w-7xl mx-auto p-4 sm:p-6'} space-y-6`}>
      {/* Header */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-500">
              <ScanEye className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Image Analysis
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Varroa mites, Deformed Wing Virus (DWV), pollen foragers, wasps, brood health &amp; hive-entrance tracking
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              modelStatus
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {modelStatus
              ? (modelStatus.status === 'ready' ? 'Ceba AI Vision Ready' : 'Ceba AI Vision Standby')
              : 'On-Device Screening Ready'}
          </span>
          <button
            type="button"
            onClick={refreshModelStatus}
            disabled={statusLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {[
          { id: 'scanner' as LabTab, label: 'Frame & Hive Scanner', icon: Camera },
          { id: 'classifier' as LabTab, label: 'BeeImage Crop Classifier', icon: Sparkles },
          { id: 'tracker' as LabTab, label: 'Entrance Video Tracker', icon: Video },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FRAME & HIVE SCANNER */}
      {activeTab === 'scanner' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Upload & Controls */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-foreground flex items-center gap-2">
                  <Upload className="w-4 h-4 text-amber-500" />
                  Upload Bee or Brood Frame Photo
                </h2>
                {scanPreviewUrl && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-background p-0.5 text-xs">
                    {([
                      { id: 'dots_and_boxes', label: 'Dots + Boxes' },
                      { id: 'dots', label: 'Dots Only' },
                      { id: 'none', label: 'Hide' },
                    ] as Array<{ id: VisionOverlayMode; label: string }>).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOverlayMode(opt.id)}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                          overlayMode === opt.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <label className="block border-2 border-dashed border-border hover:border-amber-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-muted/20">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    e.target.value = '';
                    if (file) deferInputTask(() => handleSelectScanFile(file));
                  }}
                />
                <Camera className="w-8 h-8 mx-auto mb-2 text-amber-500/80" />
                <p className="text-sm font-medium text-foreground">
                  {scanFile ? scanFile.name : 'Click to choose a bee, entrance, or brood frame photo'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Supports JPG, PNG, WebP up to 15 MB
                </p>
              </label>

              {/* Direct 1-Tap Rear Camera Capture + Auto-Analyze */}
              <label className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    e.target.value = '';
                    if (file) deferInputTask(() => handleSelectScanFile(file, true));
                  }}
                />
                <Camera className="w-4 h-4" />
                Capture &amp; Analyze Photo with Camera
              </label>

              {/* Apiary & Hive Context Selector */}
              {(apiaries.length > 0 || hives.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={selectedApiaryId}
                    onChange={(e) => {
                      setSelectedApiaryId(e.target.value);
                      setSelectedHiveId('');
                    }}
                    className="bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground"
                  >
                    <option value="">All Apiaries (Optional)</option>
                    {apiaries.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name || a.id}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedHiveId}
                    onChange={(e) => setSelectedHiveId(e.target.value)}
                    className="bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground"
                  >
                    <option value="">Link to Hive (Optional)</option>
                    {filteredHives.map((h) => (
                      <option key={h.id} value={h.id}>
                        {getHiveDisplayLabel(h)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Collapsible Technical Vision Controls (collapsed in Field View, auto-open in Pro View) */}
              <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowTechMetrics((v) => !v)}
                  aria-expanded={showTechMetrics}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{isSw ? 'Mipangilio ya Kiufundi ya Picha' : 'Technical Vision Metrics'}</span>
                    <span className="text-[11px] font-normal text-muted-foreground hidden sm:inline">
                      (Confidence · IoU Overlap · 4-View TTA)
                    </span>
                  </span>
                  {showTechMetrics ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                </button>

                {showTechMetrics && (
                  <div className="p-3.5 pt-2 border-t border-border space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground flex justify-between">
                          <span>Confidence Threshold</span>
                          <span className="text-foreground font-mono">{confidence.toFixed(2)}</span>
                        </label>
                        <input
                          type="range"
                          min={0.1}
                          max={0.9}
                          step={0.05}
                          value={confidence}
                          onChange={(e) => setConfidence(parseFloat(e.target.value))}
                          className="w-full accent-amber-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground flex justify-between">
                          <span>IoU Overlap</span>
                          <span className="text-foreground font-mono">{overlap.toFixed(2)}</span>
                        </label>
                        <input
                          type="range"
                          min={0.1}
                          max={0.9}
                          step={0.05}
                          value={overlap}
                          onChange={(e) => setOverlap(parseFloat(e.target.value))}
                          className="w-full accent-amber-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <select
                        value={analysisType}
                        onChange={(e) => setAnalysisType(e.target.value as any)}
                        className="bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground"
                      >
                        <option value="full">Full Analysis (Detection + Health Screening)</option>
                        <option value="detection_only">Detection Only</option>
                        <option value="health_only">Whole-Image Health Only</option>
                      </select>

                      <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableTta}
                          onChange={(e) => setEnableTta(e.target.checked)}
                          className="rounded accent-amber-500"
                        />
                        4-View TTA (Higher Accuracy)
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!scanFile || scanLoading}
                onClick={() => void handleRunScan()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
              >
                {scanLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isProView ? 'Running CV Pipeline...' : isSw ? 'Inachambua Picha...' : 'Checking Hive Photo...'}
                  </>
                ) : (
                  <>
                    <ScanEye className="w-4 h-4" />
                    Analyze Hive Photo
                  </>
                )}
              </button>

              {scanError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{scanError}</span>
                  </div>
                  {scanFile && (
                    <button
                      type="button"
                      onClick={handleQueueOffline}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 font-medium hover:bg-amber-500/30"
                    >
                      Save Photo to Offline Queue
                    </button>
                  )}
                </div>
              )}

              {offlineQueue.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs flex items-center justify-between gap-2">
                  <span className="text-amber-700 dark:text-amber-300 font-medium">
                    {offlineQueue.length} photo(s) queued offline
                  </span>
                  <button
                    type="button"
                    onClick={handleSyncOfflineQueue}
                    disabled={scanLoading}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400"
                  >
                    Sync Now
                  </button>
                </div>
              )}

              {/* Phase 4: Active-Learning 1-Tap Farmer Ground-Truth Verification Queue */}
              {alQueue.length > 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      Active-Learning Ground Truth ({alQueue.filter((i) => i.status === 'pending').length} pending)
                    </span>
                    {alQueue.some((i) => i.verdict === 'confirmed' || i.verdict === 'false_alarm') && (
                      <button
                        type="button"
                        onClick={() => {
                          const jsonl = exportVerifiedSamplesAsJsonl(alQueue);
                          const blob = new Blob([jsonl], { type: 'application/x-ndjson' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `kenyan_verified_active_learning_${Date.now()}.jsonl`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-background hover:bg-emerald-500/10 font-semibold text-[11px]"
                      >
                        Export Phase 2 JSONL
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={alWashCount}
                      onChange={(e) => setAlWashCount(e.target.value)}
                      placeholder="Optional COLOSS 300-bee wash mites"
                      className="flex-1 bg-background border border-border rounded-lg px-2.5 py-1 text-[11px]"
                    />
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {alQueue.slice(0, 4).map((item) => (
                      <div key={item.sampleId} className="p-2.5 rounded-lg border border-border/70 bg-background/80 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground truncate">
                            {item.hiveName} · {item.predictedLabel} ({Math.round(item.confidence * 100)}%)
                          </span>
                          <span className="text-[10px] uppercase font-bold text-muted-foreground">
                            {item.status === 'synced' ? 'Synced' : item.status === 'verified_local' ? 'Verified (Local)' : 'Pending'}
                          </span>
                        </div>
                        {item.status === 'pending' && (
                          <div className="flex flex-wrap gap-1.5">
                            {(['confirmed', 'false_alarm', 'unsure'] as ActiveLearningVerdict[]).map((v) => (
                              <button
                                key={v}
                                type="button"
                                onClick={async () => {
                                  const mites = alWashCount.trim() ? Number(alWashCount) : null;
                                  const res = await submitActiveLearningVerification({
                                    sampleId: item.sampleId,
                                    verdict: v,
                                    washMitesPer300Bees: Number.isFinite(mites as number) ? mites : null,
                                  });
                                  setAlQueue(res.items);
                                }}
                                className="px-2 py-1 rounded-md border border-border hover:border-emerald-500/50 text-[11px] font-semibold capitalize"
                              >
                                {v.replace('_', ' ')}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {scanHistory.length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-5 space-y-2.5">
                <h3 className="font-semibold text-sm text-foreground">Recent Hive Scan History</h3>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {scanHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/30 border border-border/50"
                    >
                      <div>
                        <span className="font-semibold text-foreground">{item.health_status}</span>
                        <span className="text-muted-foreground ml-2">
                          Score {item.health_score}/100 • {item.bee_count} det.
                        </span>
                      </div>
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.created_at ? new Date(item.created_at).toLocaleTimeString() : 'Just now'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recommendations Card */}
            {scanResult && (
              <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Actionable Beekeeping Recommendations
                </h3>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  {scanResult.results.recommendations.map((rec, i) => (
                    <li key={i} className="p-2.5 rounded-lg bg-muted/40 border border-border/60 text-foreground">
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Annotated Colored-Dot Canvas + Results */}
          <div className="xl:col-span-7 space-y-4">
            <div className="rounded-2xl border border-border bg-card p-4">
              {scanPreviewUrl ? (
                <BeeVisionDotCanvas
                  imageUrl={scanPreviewUrl}
                  detections={scanResult?.results?.detections || []}
                  scientificMetrics={scanResult?.results?.scientific_metrics}
                  overlayMode={overlayMode}
                  showLegend={true}
                />
              ) : (
                <div className="h-64 rounded-xl bg-muted/30 border border-dashed border-border flex flex-col items-center justify-center text-muted-foreground text-sm gap-2">
                  <ScanEye className="w-8 h-8 opacity-40" />
                  <span>Color-coded dot markers for bees, hive &amp; diseases will appear here</span>
                </div>
              )}
            </div>

            {/* Plain-Language Action Playbook for Primary Photo Finding */}
            {scannerPlaybook && (
              <ActionPlaybookCard
                playbook={scannerPlaybook}
                compact
                onAction={
                  onTabChange
                    ? () =>
                        onTabChange(
                          'assistant',
                          scanResult
                            ? `${buildCebaVisionSummary(scanResult)}\n\nPlease help me follow up on this hive photo finding.`
                            : 'Help me inspect my hive after a photo check.'
                        )
                    : undefined
                }
              />
            )}

            {/* Embedded Ceba AI Vision Copilot */}
            {scanResult && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-amber-500" />
                    Ceba AI Vision Copilot
                  </h3>
                  {onTabChange && (
                    <button
                      type="button"
                      onClick={() =>
                        onTabChange(
                          'assistant',
                          `${buildCebaVisionSummary(scanResult)}\n\nPlease explain these colored-dot findings and recommend next field steps.`
                        )
                      }
                      className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Open Full Ceba AI Chat →
                    </button>
                  )}
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-foreground/90 bg-card/80 border border-border rounded-xl p-3 leading-relaxed">
                  {buildCebaVisionSummary(scanResult)}
                </pre>
                {onTabChange && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cebaFollowup}
                      onChange={(e) => setCebaFollowup(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && cebaFollowup.trim()) {
                          onTabChange(
                            'assistant',
                            `${buildCebaVisionSummary(scanResult)}\n\nFarmer question: ${cebaFollowup.trim()}`
                          );
                          setCebaFollowup('');
                        }
                      }}
                      placeholder="Ask Ceba AI about these colored dots, Varroa treatment, or colony state..."
                      className="flex-1 bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      disabled={!cebaFollowup.trim()}
                      onClick={() => {
                        onTabChange(
                          'assistant',
                          `${buildCebaVisionSummary(scanResult)}\n\nFarmer question: ${cebaFollowup.trim()}`
                        );
                        setCebaFollowup('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Ask Ceba
                    </button>
                  </div>
                )}
              </div>
            )}

            {scanResult && (
              <>
                <div className={isProView ? 'grid grid-cols-2 sm:grid-cols-4 gap-3' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'}>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground uppercase">Health Score</p>
                    <p className="text-2xl font-bold text-foreground mt-0.5">
                      {scanResult.results.health_score}/100
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground uppercase">Status</p>
                    <p className="text-lg font-bold text-amber-500 mt-1">
                      {scanResult.results.health_status}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground uppercase">
                      {isProView ? 'Detections' : 'Bees Spotted'}
                    </p>
                    <p className="text-2xl font-bold text-foreground mt-0.5">
                      {scanResult.results.bee_count}
                    </p>
                  </div>
                  {isProView && (
                    <div className="rounded-xl border border-border bg-card p-3.5">
                      <p className="text-xs text-muted-foreground uppercase">Latency</p>
                      <p className="text-2xl font-bold text-foreground mt-0.5">
                        {scanResult.processing_time_ms}ms
                      </p>
                    </div>
                  )}
                </div>

                {/* Disease Indicators */}
                <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    Disease &amp; Pest Indicators
                  </h3>
                  {scanResult.results.disease_indicators.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      No Varroa, DWV, wasp, or brood disease indicators triggered above threshold.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {scanResult.results.disease_indicators.map((ind, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-border bg-muted/20"
                        >
                          <div>
                            <p className="text-sm font-semibold text-foreground">{ind.disease}</p>
                            <p className="text-xs text-muted-foreground">
                              Affected detections: {ind.affected_bees.map((id) => `#${id}`).join(', ')}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-semibold text-foreground">
                              {Math.round(ind.probability * 100)}%
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${severityClasses(ind.severity)}`}>
                              {ind.severity}
                            </span>
                          </div>
                        </div>
                      ))}
                      {!scanResult.results.scientific_metrics && (
                        <p className="text-xs text-muted-foreground leading-snug pt-1 border-t border-border/60">
                          {CLINICAL_DISCLOSURE.en}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BEEIMAGE CROP CLASSIFIER */}
      {activeTab === 'classifier' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Single-Bee Health Classifier (BeeImage)
            </h2>
            <p className="text-xs text-muted-foreground">
              Best for close-up single-bee photos. Runs multi-view Ceba AI health screening for higher field reliability.
            </p>
            <label className="block border-2 border-dashed border-border hover:border-amber-500/60 rounded-xl p-6 text-center cursor-pointer bg-muted/20">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  e.target.value = '';
                  if (file) deferInputTask(() => handleSelectCropFile(file));
                }}
              />
              {cropPreviewUrl ? (
                <img src={cropPreviewUrl} alt="Bee crop preview" className="max-h-48 mx-auto rounded-lg object-contain" />
              ) : (
                <>
                  <Bug className="w-8 h-8 mx-auto mb-2 text-amber-500/80" />
                  <p className="text-sm font-medium text-foreground">Upload single-bee crop</p>
                </>
              )}
            </label>

            <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTechMetrics((v) => !v)}
                aria-expanded={showTechMetrics}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{isSw ? 'Mipangilio ya Kiufundi (TTA / Grad-CAM)' : 'Technical Vision Metrics'}</span>
                </span>
                {showTechMetrics ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
              </button>
              {showTechMetrics && (
                <div className="p-3.5 pt-2 border-t border-border flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cropTta}
                      onChange={(e) => setCropTta(e.target.checked)}
                      className="rounded accent-amber-500"
                    />
                    Enable 4-View Test-Time Augmentation (TTA)
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cropGradCam}
                      onChange={(e) => setCropGradCam(e.target.checked)}
                      className="rounded accent-amber-500"
                    />
                    Generate Grad-CAM Visual Explanation Heatmap
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!cropFile || cropLoading}
              onClick={handleRunCropClassifier}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm"
            >
              {cropLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {cropLoading ? 'Classifying...' : 'Classify Bee Health'}
            </button>

            {cropError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {cropError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
            <h3 className="font-semibold text-foreground">
              {isProView ? 'Class Confidence Breakdown' : isSw ? 'Matokeo ya Afya ya Nyuki' : 'Single-Bee Health Result'}
            </h3>
            {cropResult ? (
              <div className="space-y-4">
                {cropPlaybook && (
                  <ActionPlaybookCard playbook={cropPlaybook} compact />
                )}

                <div className="p-4 rounded-xl bg-muted/30 border border-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Top Finding</p>
                    <p className="text-xl font-bold text-foreground">{cropResult.display_label}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-mono font-bold text-amber-500">
                      {(cropResult.confidence * 100).toFixed(0)}%
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {isProView
                        ? `Ceba AI Vision • ${cropResult.processing_time_ms}ms`
                        : 'Ceba AI Visual Check'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/15 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTechMetrics((v) => !v)}
                    aria-expanded={showTechMetrics}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>Technical Vision Metrics (Grad-CAM &amp; Class Scores)</span>
                    </span>
                    {showTechMetrics ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                  </button>

                  {showTechMetrics && (
                    <div className="p-3.5 pt-2 border-t border-border space-y-4">
                      {cropResult.heatmap_data_url && (
                        <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">Grad-CAM Attention Overlay</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {cropResult.explanation_method}
                            </span>
                          </div>
                          <img
                            src={cropResult.heatmap_data_url}
                            alt="Grad-CAM explanation heatmap"
                            className="max-h-56 mx-auto rounded-lg object-contain border border-border"
                          />
                        </div>
                      )}

                      <div className="space-y-2.5">
                        {Object.entries(cropResult.probabilities)
                          .sort((a, b) => b[1] - a[1])
                          .map(([cls, prob]) => (
                            <div key={cls} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="capitalize text-foreground font-medium">{cls}</span>
                                <span className="font-mono text-muted-foreground">{(prob * 100).toFixed(1)}%</span>
                              </div>
                              <div className="h-2 rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-amber-500 transition-all"
                                  style={{ width: `${Math.max(1, prob * 100)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground py-12 text-center">
                Upload a bee image and run classification to inspect per-class probabilities.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ENTRANCE VIDEO / CAMERA TRACKER */}
      {activeTab === 'tracker' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-foreground flex items-center gap-2">
                <Video className="w-4 h-4 text-amber-500" />
                {isProView
                  ? 'BeeTrack v2.0 Scientific Entrance Tracker'
                  : trackLocale === 'sw'
                    ? 'Ukaguzi wa Video ya Mlango wa Mzinga'
                    : 'Hive Entrance Video Check'}
              </h2>
              <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold">
                {(['en', 'sw'] as AppLocale[]).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setTrackLocale(loc)}
                    className={`px-2 py-0.5 rounded-md uppercase transition-colors ${
                      trackLocale === loc
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {isProView
                ? trackLocale === 'sw'
                  ? 'Inachukua fremu mfululizo (12–20 FPS) na kufuatilia nyuki kwa ByteTrack + Kalman pamoja na Lango la Mlango wa Mzinga (Langstroth au KTBH) kupima mtiririko wa IN/OUT, uwiano wa chavua (PFR), na arifa za wadudu.'
                  : 'Extracts a contiguous Nyquist-rate burst (12–20 FPS) and runs ByteTrack + 8-state Kalman tracking with a hysteresis Virtual Entrance Gate (Langstroth slit or KTBH multi-hole zone) to measure IN/OUT flux, Pollen Foraging Ratio (PFR), tortuosity, and k-of-n pest alerts.'
                : trackLocale === 'sw'
                  ? 'Rekodi video tulivu ya sekunde 3–8 kwenye mlango wa mzinga kuona idadi ya nyuki wanaoingia na kutoka, chavua inayokuja, na dalili za wadudu.'
                  : 'Record a steady 3–8 second video of your hive entrance to check incoming and outgoing bee traffic, pollen coming in, and any pests at the doorway.'}
            </p>

            <label className="block border-2 border-dashed border-border hover:border-amber-500/60 rounded-xl p-5 text-center cursor-pointer bg-muted/20">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  e.target.value = '';
                  if (file) deferInputTask(() => handleSelectVideoFile(file));
                }}
              />
              <FileVideo className="w-7 h-7 mx-auto mb-1.5 text-amber-500/80" />
              <p className="text-sm font-medium text-foreground">
                {videoFile ? videoFile.name : 'Upload hive-entrance clip (.mp4 / .webm)'}
              </p>
            </label>

            {/* Pre-Flight Video Clarity Check */}
            {preFlightGate && (
              <div
                className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                  preFlightGate.status === 'rejected'
                    ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                    : preFlightGate.status === 'warn'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {isProView ? 'Stage 0 Optical & FPS Gate:' : 'Video Clarity Check:'}{' '}
                    <span className="uppercase">{preFlightGate.status}</span>
                  </span>
                  {isProView && (
                    <span className="font-mono text-[11px]">
                      {preFlightGate.durationS}s · {preFlightGate.targetFps} FPS · Tenengrad{' '}
                      {preFlightGate.tenengrad} · Glare {preFlightGate.glarePct}%
                    </span>
                  )}
                </div>
                {(trackLocale === 'sw' ? preFlightGate.reasonsSw : preFlightGate.reasonsEn).map(
                  (msg, idx) => (
                    <p key={idx} className="leading-snug">
                      {msg}
                    </p>
                  )
                )}
              </div>
            )}

            {/* Collapsible Technical Tracking Controls (Burst FPS / Virtual Gate) */}
            <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTechMetrics((v) => !v)}
                aria-expanded={showTechMetrics}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Technical Vision Metrics &amp; Gate Settings</span>
                </span>
                {showTechMetrics ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
              </button>

              {showTechMetrics && (
                <div className="p-3.5 pt-2 border-t border-border space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground flex justify-between">
                        <span>Burst FPS</span>
                        <span className="font-mono text-foreground">{burstFps} FPS</span>
                      </label>
                      <input
                        type="range"
                        min={10}
                        max={20}
                        step={1}
                        value={burstFps}
                        onChange={(e) => setBurstFps(parseInt(e.target.value, 10))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground flex justify-between">
                        <span>Burst Window</span>
                        <span className="font-mono text-foreground">{burstSeconds}s ({Math.min(150, burstFps * burstSeconds)} fr)</span>
                      </label>
                      <input
                        type="range"
                        min={2}
                        max={8}
                        step={1}
                        value={burstSeconds}
                        onChange={(e) => setBurstSeconds(parseInt(e.target.value, 10))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-background/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground">Virtual Entrance Gate</span>
                      <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11px] font-medium">
                        <button
                          type="button"
                          onClick={() => setGateGeometry('langstroth_line')}
                          className={`px-2 py-0.5 rounded ${
                            gateGeometry === 'langstroth_line'
                              ? 'bg-amber-500 text-slate-950 font-semibold'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Langstroth Line
                        </button>
                        <button
                          type="button"
                          onClick={() => setGateGeometry('ktbh_polygon')}
                          className={`px-2 py-0.5 rounded ${
                            gateGeometry === 'ktbh_polygon'
                              ? 'bg-amber-500 text-slate-950 font-semibold'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          KTBH Multi-Hole
                        </button>
                      </div>
                    </div>

                    {gateGeometry === 'langstroth_line' ? (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Inward Direction</span>
                          <select
                            value={inwardSide}
                            onChange={(e) => setInwardSide(e.target.value as 'top' | 'bottom' | 'left' | 'right')}
                            className="rounded-md border border-border bg-background px-2 py-0.5 text-xs"
                          >
                            <option value="top">IN = Top (↑)</option>
                            <option value="bottom">IN = Bottom (↓)</option>
                            <option value="left">IN = Left (←)</option>
                            <option value="right">IN = Right (→)</option>
                          </select>
                        </div>
                        <label className="text-xs text-muted-foreground flex justify-between">
                          <span>Gate Position</span>
                          <span className="font-mono text-foreground">{Math.round(gatePosNorm * 100)}%</span>
                        </label>
                        <input
                          type="range"
                          min={0.15}
                          max={0.85}
                          step={0.05}
                          value={gatePosNorm}
                          onChange={(e) => setGatePosNorm(parseFloat(e.target.value))}
                          className="w-full accent-amber-500"
                        />
                      </>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="space-y-0.5 text-muted-foreground">
                          <span className="flex justify-between">
                            <span>Zone Top</span>
                            <span className="font-mono text-foreground">{Math.round(ktbhZone.y1 * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0.05}
                            max={0.65}
                            step={0.05}
                            value={ktbhZone.y1}
                            onChange={(e) => {
                              const y1 = parseFloat(e.target.value);
                              setKtbhZone((z) => ({ ...z, y1, y2: Math.max(z.y2, y1 + 0.15) }));
                            }}
                            className="w-full accent-amber-500"
                          />
                        </label>
                        <label className="space-y-0.5 text-muted-foreground">
                          <span className="flex justify-between">
                            <span>Zone Bottom</span>
                            <span className="font-mono text-foreground">{Math.round(ktbhZone.y2 * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0.25}
                            max={0.9}
                            step={0.05}
                            value={ktbhZone.y2}
                            onChange={(e) => {
                              const y2 = parseFloat(e.target.value);
                              setKtbhZone((z) => ({ ...z, y2, y1: Math.min(z.y1, y2 - 0.15) }));
                            }}
                            className="w-full accent-amber-500"
                          />
                        </label>
                      </div>
                    )}

                    {videoPreviewUrl && (
                      <div className="relative overflow-hidden rounded-lg border border-border bg-black">
                        <img
                          src={videoPreviewUrl}
                          alt="Entrance gate alignment preview"
                          className="block w-full h-auto opacity-90"
                        />
                        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                          {gateGeometry === 'ktbh_polygon' ? (
                            <polygon
                              points={`${ktbhZone.x1 * 100},${ktbhZone.y1 * 100} ${ktbhZone.x2 * 100},${ktbhZone.y1 * 100} ${ktbhZone.x2 * 100},${ktbhZone.y2 * 100} ${ktbhZone.x1 * 100},${ktbhZone.y2 * 100}`}
                              fill="rgba(245, 158, 11, 0.22)"
                              stroke="#f59e0b"
                              strokeWidth={1.6}
                              strokeDasharray="4 2"
                            />
                          ) : inwardSide === 'top' || inwardSide === 'bottom' ? (
                            <line
                              x1={0}
                              y1={gatePosNorm * 100}
                              x2={100}
                              y2={gatePosNorm * 100}
                              stroke="#f59e0b"
                              strokeWidth={1.6}
                              strokeDasharray="4 2"
                            />
                          ) : (
                            <line
                              x1={gatePosNorm * 100}
                              y1={0}
                              x2={gatePosNorm * 100}
                              y2={100}
                              stroke="#f59e0b"
                              strokeWidth={1.6}
                              strokeDasharray="4 2"
                            />
                          )}
                        </svg>
                        <span className="pointer-events-none absolute top-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-xs font-mono text-amber-300">
                          {gateGeometry === 'ktbh_polygon'
                            ? 'KTBH ZONE (Ω_in)'
                            : `IN: ${inwardSide.toUpperCase()}`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!videoFile || trackLoading || preFlightGate?.status === 'rejected'}
                onClick={handleRunVideoTracking}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs"
              >
                {trackLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Track Video Clip
              </button>
              <button
                type="button"
                onClick={toggleCamera}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-border text-xs font-medium hover:bg-muted"
              >
                <Camera className="w-4 h-4" />
                {cameraActive ? 'Stop Cam' : 'Live Cam'}
              </button>
            </div>

            {cameraActive && (
              <div className="space-y-2">
                <video ref={videoElRef} className="w-full rounded-xl bg-black max-h-56 object-cover" muted playsInline />
                <button
                  type="button"
                  disabled={trackLoading}
                  onClick={handleCaptureCameraBurst}
                  className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                >
                  Capture &amp; Track Live Entrance Burst
                </button>
              </div>
            )}

            {trackError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {trackError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-4">
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-500" />
              {isProView ? 'Entrance Tracking Telemetry' : 'Hive Entrance Activity'}
            </h3>
            {trackResult ? (
              <div className="space-y-4">
                {trackerPlaybook && (
                  <ActionPlaybookCard
                    playbook={trackerPlaybook}
                    compact
                    onAction={
                      onTabChange
                        ? () =>
                            onTabChange(
                              'assistant',
                              `${buildCebaEntranceSummary(trackResult)}\n\nPlease interpret this hive entrance activity and recommend next field steps.`
                            )
                        : undefined
                    }
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2 text-xs">
                  <span className="font-semibold text-foreground capitalize">
                    Activity: {(trackResult.behavior_state || 'low_activity').replace(/_/g, ' ')}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {isProView && (
                      <span className="font-mono text-xs text-muted-foreground">
                        {trackResult.fps ?? burstFps} FPS · {trackResult.duration_s ?? 0}s ·{' '}
                        {trackResult.px_per_mm != null ? `${trackResult.px_per_mm.toFixed(1)} px/mm` : 'uncalibrated scale'} ·{' '}
                        tortuosity {trackResult.mean_tortuosity?.toFixed(2) ?? '1.00'}
                      </span>
                    )}
                    {onTabChange && (
                      <button
                        type="button"
                        onClick={() =>
                          onTabChange(
                            'assistant',
                            `${buildCebaEntranceSummary(trackResult)}\n\nPlease interpret this hive entrance activity and recommend next field steps.`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-500/25"
                      >
                        <MessageSquare className="w-3 h-3" />
                        Ask Ceba AI
                      </button>
                    )}
                  </div>
                </div>

                {(trackResult.varroa_alerts > 0 || trackResult.dwv_alerts > 0) && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 leading-snug">
                    {CLINICAL_DISCLOSURE[trackLocale]}
                  </div>
                )}

                {isProView && trackResult.suppressed_metrics && trackResult.suppressed_metrics.length > 0 && (
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-800 dark:text-cyan-300">
                    Resolution-gated off at current camera distance: {trackResult.suppressed_metrics.join(', ')}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-border bg-emerald-500/10">
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      {isProView ? 'IN Flux' : 'Bees Returning'}
                    </p>
                    <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                      {trackResult.in_count ?? 0}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {(trackResult.in_rate_bpm ?? 0).toFixed(1)} bees/min
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-sky-500/10">
                    <p className="text-xs text-sky-700 dark:text-sky-400">
                      {isProView ? 'OUT Flux' : 'Bees Leaving'}
                    </p>
                    <p className="text-2xl font-bold text-sky-700 dark:text-sky-400">
                      {trackResult.out_count ?? 0}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {(trackResult.out_rate_bpm ?? 0).toFixed(1)} bees/min
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-amber-500/10">
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      {isProView ? 'Pollen Ratio (PFR)' : 'Pollen Carriers'}
                    </p>
                    <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                      {trackResult.pollen_foraging_ratio != null
                        ? `${Math.round(trackResult.pollen_foraging_ratio * 100)}%`
                        : 'N/A'}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {trackResult.pollen_carriers} pollen bees
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <p className="text-xs text-muted-foreground">Health Score</p>
                    <p className="text-2xl font-bold text-foreground">{trackResult.average_health_score}/100</p>
                    <p className="text-xs text-muted-foreground">
                      {trackResult.varroa_alerts + trackResult.dwv_alerts + trackResult.wasp_invaders} pest flags
                    </p>
                  </div>
                </div>

                {/* Collapsible Technical Vision Metrics (Track counts, k-of-n alerts, per-frame table) */}
                <div className="rounded-xl border border-border bg-muted/15 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTechMetrics((v) => !v)}
                    aria-expanded={showTechMetrics}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>Technical Vision Metrics (Tracks, k-of-n Pest Alerts &amp; Frame Table)</span>
                    </span>
                    {showTechMetrics ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                  </button>

                  {showTechMetrics && (
                    <div className="p-3.5 pt-2 border-t border-border space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl border border-border bg-muted/20">
                          <p className="text-xs text-muted-foreground">Confirmed Tracks</p>
                          <p className="text-2xl font-bold text-foreground">{trackResult.unique_tracks}</p>
                          <p className="text-xs font-mono text-muted-foreground">
                            {trackResult.guard_fanning_tracks ?? 0} guard/fan
                          </p>
                        </div>
                        <div className="p-3 rounded-xl border border-border bg-red-500/10">
                          <p className="text-xs text-red-600 dark:text-red-400">Varroa (k-of-n)</p>
                          <p className="text-2xl font-bold text-red-600 dark:text-red-400">{trackResult.varroa_alerts}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-border bg-orange-500/10">
                          <p className="text-xs text-orange-600 dark:text-orange-400">DWV (k-of-n)</p>
                          <p className="text-2xl font-bold text-orange-600 dark:text-orange-400">{trackResult.dwv_alerts}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-border bg-amber-500/10">
                          <p className="text-xs text-amber-600 dark:text-amber-400">Wasp Invaders</p>
                          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{trackResult.wasp_invaders}</p>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="border-b border-border text-muted-foreground">
                              <th className="py-2 pr-3">Frame</th>
                              <th className="py-2 pr-3">Detections</th>
                              <th className="py-2 pr-3">Health Score</th>
                              <th className="py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {trackResult.frame_summaries.map((f) => (
                              <tr key={f.frame_index} className="border-b border-border/50">
                                <td className="py-2 pr-3 font-mono">#{f.frame_index + 1}</td>
                                <td className="py-2 pr-3">{f.bee_count}</td>
                                <td className="py-2 pr-3 font-mono">{f.health_score}</td>
                                <td className="py-2">{f.health_status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : browserFallbackReport ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-800 dark:text-amber-300">
                      {isProView
                        ? 'Offline / On-Device Pre-Flight Audit (Zero Synthetic Counts)'
                        : 'Offline Video Check (No Bee Counts Guessed)'}
                    </span>
                  </div>
                  <p className="text-foreground leading-snug">
                    {trackLocale === 'sw'
                      ? browserFallbackReport.guidanceSw
                      : browserFallbackReport.guidanceEn}
                  </p>
                </div>

                {showTechMetrics && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <p className="text-muted-foreground">Burst Frames</p>
                      <p className="text-xl font-bold text-foreground mt-0.5">
                        {browserFallbackReport.framesSampled}
                      </p>
                      <p className="font-mono text-muted-foreground">
                        {browserFallbackReport.effectiveFps} FPS · {browserFallbackReport.durationS}s
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <p className="text-muted-foreground">Mean Tenengrad</p>
                      <p className="text-xl font-bold text-foreground mt-0.5">
                        {browserFallbackReport.meanTenengrad}
                      </p>
                      <p className="font-mono text-muted-foreground">
                        {browserFallbackReport.meanTenengrad >= 60 ? 'Macro-sharp' : 'Standard'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <p className="text-muted-foreground">Specular Glare</p>
                      <p className="text-xl font-bold text-foreground mt-0.5">
                        {browserFallbackReport.meanGlarePct}%
                      </p>
                      <p className="font-mono text-muted-foreground">
                        {browserFallbackReport.meanGlarePct <= 22 ? 'Acceptable' : 'High glare'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-muted/20">
                      <p className="text-muted-foreground">Frame Motion</p>
                      <p className="text-xl font-bold text-foreground mt-0.5">
                        {browserFallbackReport.meanFrameMotionPct}%
                      </p>
                      <p className="font-mono text-muted-foreground">
                        {browserFallbackReport.gateGeometry === 'ktbh_polygon' ? 'KTBH Zone' : 'Langstroth'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground py-12 text-center">
                Upload a hive-entrance video or capture a live camera burst to track bee activity and pest alerts.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
