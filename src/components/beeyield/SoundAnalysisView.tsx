import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import {
    Mic2,
    Upload,
    Square,
    AlertCircle,
    Activity,
    ShieldCheck,
    ArrowRight,
    Terminal,
    Zap,
    Radio,
    Waves,
    GaugeCircle,
    Sparkles,
    CheckCircle2,
    AlertTriangle,
    TrendingUp,
    Cpu,
    ClipboardCheck,
    Thermometer,
    Loader2,
    Crown,
    Info,
    Layers,
} from 'lucide-react';
import { Dialog, DialogContent } from './lovable_ai/ui/dialog';
import { toast } from 'sonner';
import { glass } from './GlassTheme';
import { motion, AnimatePresence } from 'framer-motion';
import { Label as UiLabel } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import beeyieldService, { Hive } from '@/services/beeyieldService';
import { useAuth } from '@/hooks/useAuth';
import { supabaseBeeYield, supabaseShop } from '@/lib/supabase';
import { analyzeBlob, type AnalysisResult, type HealthState } from '@/lib/bee-sound';
import {
    computeHiveBaselineDrift,
    type HiveBaselineDriftReport,
    type HistoricalAcousticScan,
} from '@/lib/bee-sound-baseline';
import {
    getEdgeRuntimeStatus,
    loadEdgeAcousticRuntime,
    type AcousticConditioningContext,
    type BeeSubspecies,
    type EdgeRuntimeStatus,
    type HiveBoxType,
    type MicPlacement,
} from '@/lib/bee-sound-runtime';
import { LiveAcousticCoach, type LiveQualityMetrics } from '@/lib/bee-sound-live-coach';
import {
    buildCebaAcousticPrompt,
    buildDeterministicCebaAcousticBriefing,
    computeApiaryCrossHiveDifferential,
    getFieldTriageQuestions,
    type ApiaryCrossHiveDifferential,
    type CebaAcousticContextPacket,
    type RecentInspectionSummary,
} from '@/lib/bee-sound-ceba';
import { streamBeeGpt } from '@/lib/beegpt-stream';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import {
    BeeYieldBadge,
    BeeYieldCard,
    BeeYieldPageHeader,
    BeeYieldPageShell,
    BeeYieldSection,
    BeeYieldSectionHeader,
} from '@/components/beeyield/BeeYieldUI';

interface SoundAnalysisViewProps {
    onTabChange?: (tab: string, message?: string, action?: string) => void;
    isOpen?: boolean;
    onClose?: () => void;
    embedded?: boolean;
}

const IDLE_BARS = [18, 26, 36, 48, 56, 46, 38, 30, 22, 32, 44, 58, 66, 52, 40, 32, 24, 34, 46, 54, 62, 48, 34, 22];
const TARGET_RECORD_SECONDS = 12;

type GroundTruthLabel = HealthState | 'Noise_NonBee';

const SUBSPECIES_OPTIONS: { value: BeeSubspecies; label: string }[] = [
    { value: 'apis_mellifera_scutellata', label: 'A. m. scutellata (East Africa)' },
    { value: 'apis_mellifera_monticola', label: 'A. m. monticola (Highland)' },
    { value: 'apis_mellifera_ligustica', label: 'A. m. ligustica (Italian)' },
    { value: 'apis_mellifera_carnica', label: 'A. m. carnica (Carniolan)' },
    { value: 'unknown', label: 'Mixed / Unspecified' },
];

const HIVE_TYPE_OPTIONS: HiveBoxType[] = ['Langstroth', 'Kenyan Top-Bar', 'Log Hive', 'Flow Hive', 'Other'];

const MIC_PLACEMENT_OPTIONS: { value: MicPlacement; label: string }[] = [
    { value: 'entrance', label: 'Hive Entrance (~10 cm)' },
    { value: 'under_lid', label: 'Under Top Cover / Lid' },
    { value: 'brood_internal', label: 'Internal Brood Mic' },
    { value: 'ambient_1m', label: 'Ambient (~1 m away)' },
];

const SoundAnalysisView: React.FC<SoundAnalysisViewProps> = ({
    onTabChange,
    isOpen = true,
    onClose = () => {},
    embedded = false,
}) => {
    const { user } = useAuth();
    const sb = supabaseBeeYield || supabaseShop;

    // Recording & analysis state
    const [recording, setRecording] = useState(false);
    const [recordSeconds, setRecordSeconds] = useState(0);
    const [liveMetrics, setLiveMetrics] = useState<LiveQualityMetrics | null>(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
    const [savedAnalysisId, setSavedAnalysisId] = useState<string | null>(null);

    // Hive binding & domain conditioning
    const [hives, setHives] = useState<Hive[]>([]);
    const [selectedHiveId, setSelectedHiveId] = useState<string>('');
    const [subspecies, setSubspecies] = useState<BeeSubspecies>('apis_mellifera_scutellata');
    const [hiveType, setHiveType] = useState<HiveBoxType>('Langstroth');
    const [micPlacement, setMicPlacement] = useState<MicPlacement>('entrance');
    const [ambientTempInput, setAmbientTempInput] = useState<string>('26');

    // Runtime, baseline, cross-hive & inspection history
    const [runtimeStatus, setRuntimeStatus] = useState<EdgeRuntimeStatus>(() => getEdgeRuntimeStatus());
    const [scanHistory, setScanHistory] = useState<HistoricalAcousticScan[]>([]);
    const [recentInspections, setRecentInspections] = useState<RecentInspectionSummary[]>([]);

    // Ceba AI Co-Pilot state
    const [triageAnswers, setTriageAnswers] = useState<Record<string, string>>({});
    const [cebaLoading, setCebaLoading] = useState(false);
    const [cebaResponse, setCebaResponse] = useState<string>('');
    const [cebaProvider, setCebaProvider] = useState<string>('');

    // Physical ground-truth verification loop
    const [verifiedLabel, setVerifiedLabel] = useState<GroundTruthLabel>('Healthy');
    const [queenSeen, setQueenSeen] = useState<boolean | null>(null);
    const [eggsSeen, setEggsSeen] = useState<boolean | null>(null);
    const [swarmCellsSeen, setSwarmCellsSeen] = useState<boolean | null>(null);
    const [pestsSeen, setPestsSeen] = useState<boolean | null>(null);
    const [triageNotes, setTriageNotes] = useState('');
    const [savingTruth, setSavingTruth] = useState(false);
    const [truthSaved, setTruthSaved] = useState(false);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const coachRef = useRef<LiveAcousticCoach | null>(null);
    const recordIntervalRef = useRef<number | null>(null);
    const autoStopTimerRef = useRef<number | null>(null);

    const selectedHive = useMemo(
        () => hives.find((h) => h.id === selectedHiveId) || null,
        [hives, selectedHiveId],
    );

    const selectedHiveLabel = useMemo(() => {
        if (!selectedHive) return 'Unbound Hive';
        return (selectedHive.hive_code || (selectedHive as any).name || selectedHive.id).toUpperCase();
    }, [selectedHive]);

    const parsedAmbientTemp = useMemo(() => {
        const n = Number(ambientTempInput);
        return ambientTempInput.trim() !== '' && Number.isFinite(n) ? n : null;
    }, [ambientTempInput]);

    const conditioning = useMemo<AcousticConditioningContext>(
        () => ({
            subspecies,
            hiveType,
            micPlacement,
            ambientTempC: parsedAmbientTemp,
            recordedHour: new Date().getHours(),
        }),
        [subspecies, hiveType, micPlacement, parsedAmbientTemp],
    );

    // Load edge runtime status, user's hives, and historical acoustic scans
    useEffect(() => {
        let mounted = true;

        void loadEdgeAcousticRuntime().then((status) => {
            if (mounted) setRuntimeStatus(status);
        });

        const loadWorkspaceData = async () => {
            try {
                const data = await beeyieldService.getHives();
                if (!mounted) return;
                const userHives = (data || []).filter((h) =>
                    !user?.id ? false : !h.user_id || h.user_id === user.id,
                );
                setHives(userHives);
                if (!selectedHiveId && userHives.length > 0) {
                    setSelectedHiveId(userHives[0].id);
                }
            } catch {
                // Keep offline edge analysis usable even without hive metadata
            }

            if (sb && user?.id) {
                try {
                    const { data: scans } = await (sb as any)
                        .from('sound_analyses')
                        .select('id,hive_label,apiary_id,recorded_at,health_state,features')
                        .eq('user_id', user.id)
                        .order('recorded_at', { ascending: false })
                        .limit(80);
                    if (mounted && Array.isArray(scans)) {
                        setScanHistory(scans);
                    }
                } catch {
                    // Non-blocking if table not yet migrated
                }
            }
        };

        void loadWorkspaceData();

        return () => {
            mounted = false;
            stopCaptureResources();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);

    // Sync hive box type & recent physical inspections whenever selected hive changes
    useEffect(() => {
        if (!selectedHive) {
            setRecentInspections([]);
            return;
        }
        const rawType = String((selectedHive as any).hive_type || '').toLowerCase();
        if (rawType.includes('top') || rawType.includes('ktbh')) setHiveType('Kenyan Top-Bar');
        else if (rawType.includes('log')) setHiveType('Log Hive');
        else if (rawType.includes('flow')) setHiveType('Flow Hive');
        else if (rawType.includes('langstroth')) setHiveType('Langstroth');

        if (!sb || !user?.id) return;
        let cancelled = false;
        (async () => {
            try {
                const { data } = await (sb as any)
                    .from('inspections')
                    .select('id,date,health_status,health_rating,queen_seen,eggs_seen,queen_cells_seen,varroa_mite_count,brood_pattern,notes')
                    .eq('hive_id', selectedHive.id)
                    .order('date', { ascending: false })
                    .limit(3);
                if (!cancelled && Array.isArray(data)) {
                    setRecentInspections(data);
                }
            } catch {
                if (!cancelled) setRecentInspections([]);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [selectedHive, sb, user?.id]);

    const stopCaptureResources = useCallback(() => {
        if (recordIntervalRef.current !== null) {
            window.clearInterval(recordIntervalRef.current);
            recordIntervalRef.current = null;
        }
        if (autoStopTimerRef.current !== null) {
            window.clearTimeout(autoStopTimerRef.current);
            autoStopTimerRef.current = null;
        }
        coachRef.current?.stop();
        coachRef.current = null;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
    }, []);

    const driftReport = useMemo<HiveBaselineDriftReport | null>(() => {
        if (!analysis) return null;
        return computeHiveBaselineDrift(analysis, selectedHiveLabel, scanHistory);
    }, [analysis, selectedHiveLabel, scanHistory]);

    const crossHiveDiff = useMemo<ApiaryCrossHiveDifferential | null>(() => {
        if (!analysis) return null;
        return computeApiaryCrossHiveDifferential(
            selectedHiveLabel,
            analysis.health.inconclusive ? 'Inconclusive' : analysis.health.state,
            scanHistory,
            (selectedHive as any)?.apiary_id || null,
        );
    }, [analysis, selectedHiveLabel, scanHistory, selectedHive]);

    const triageQuestions = useMemo(
        () => (analysis ? getFieldTriageQuestions(analysis) : []),
        [analysis],
    );

    const buildContextPacket = useCallback(
        (res: AnalysisResult): CebaAcousticContextPacket => {
            const drift = computeHiveBaselineDrift(res, selectedHiveLabel, scanHistory);
            const crossHive = computeApiaryCrossHiveDifferential(
                selectedHiveLabel,
                res.health.inconclusive ? 'Inconclusive' : res.health.state,
                scanHistory,
                (selectedHive as any)?.apiary_id || null,
            );
            return {
                hiveLabel: selectedHiveLabel,
                apiaryName: (selectedHive as any)?.apiary_name || undefined,
                analysis: res,
                drift,
                conditioning,
                runtime: runtimeStatus,
                recentInspections,
                crossHive,
            };
        },
        [selectedHiveLabel, selectedHive, scanHistory, conditioning, runtimeStatus, recentInspections],
    );

    const runCebaAnalysis = useCallback(
        async (targetAnalysis?: AnalysisResult, answers?: Record<string, string>) => {
            const active = targetAnalysis || analysis;
            if (!active) return;

            setCebaLoading(true);
            const packet = buildContextPacket(active);
            const prompt = buildCebaAcousticPrompt(packet, answers ?? triageAnswers);

            try {
                // 1. Try dedicated Vercel Ceba Acoustic Triage endpoint (Gemini-powered)
                const res = await fetch('/api/v1/acoustic/ceba-triage', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ prompt }),
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data?.ok && data?.analysis) {
                        setCebaResponse(data.analysis);
                        setCebaProvider('Ceba AI (Gemini Multi-Modal)');
                        setCebaLoading(false);
                        return;
                    }
                }
            } catch {
                // Fall through to streaming Ceba AI or deterministic scientific briefing
            }

            // 2. Fallback to streaming BeeGPT if configured, else instant deterministic scientific briefing
            let streamed = '';
            try {
                await new Promise<void>((resolve, reject) => {
                    void streamBeeGpt({
                        messages: [{ role: 'user', content: prompt }],
                        onDelta: (chunk) => {
                            streamed += chunk;
                            setCebaResponse(streamed);
                            setCebaProvider('Ceba AI Live Stream');
                        },
                        onDone: () => resolve(),
                        onError: (err) => reject(err),
                    });
                });
                if (streamed.trim().length > 40) {
                    setCebaLoading(false);
                    return;
                }
            } catch {
                // Fall back to deterministic scientific briefing
            }

            setCebaResponse(buildDeterministicCebaAcousticBriefing(packet));
            setCebaProvider('Ceba AI Offline Scientific Engine');
            setCebaLoading(false);
        },
        [analysis, buildContextPacket, triageAnswers],
    );

    const persistAcousticScan = useCallback(
        async (res: AnalysisResult, drift: HiveBaselineDriftReport) => {
            if (!sb || !user?.id) return null;
            try {
                const payload = {
                    user_id: user.id,
                    hive_id: selectedHive?.id || null,
                    apiary_id: (selectedHive as any)?.apiary_id || null,
                    hive_label: selectedHiveLabel,
                    recorded_at: new Date().toISOString(),
                    duration_sec: res.durationSec,
                    health_state: res.health.inconclusive ? 'Inconclusive' : res.health.state,
                    health_confidence: res.health.confidence,
                    piping_detected: res.piping.detected,
                    piping_confidence: res.piping.confidence,
                    segments: res.segments.length,
                    features: {
                        aggregate: res.aggregate,
                        osbhRatio: res.osbh.ratio,
                        quality: res.quality,
                        meanModelVector: res.meanModelVector,
                    },
                    disease_predictions: res.diseases,
                    hive_type: hiveType,
                    subspecies,
                    mic_placement: micPlacement,
                    ambient_temp_c: parsedAmbientTemp,
                    baseline_drift_score: drift.status === 'ready' ? drift.driftScore : null,
                    model_version: runtimeStatus.version,
                };
                const { data, error } = await (sb as any)
                    .from('sound_analyses')
                    .insert(payload)
                    .select('id,hive_label,apiary_id,recorded_at,health_state,features')
                    .maybeSingle();
                if (!error && data) {
                    setSavedAnalysisId(data.id);
                    setScanHistory((prev) => [data, ...prev]);
                    return data.id as string;
                }
            } catch {
                // Non-blocking persistence
            }
            return null;
        },
        [sb, user?.id, selectedHive, selectedHiveLabel, hiveType, subspecies, micPlacement, parsedAmbientTemp, runtimeStatus.version],
    );

    const analyzeBlobInput = useCallback(
        async (blob: Blob) => {
            if (analyzing) return;
            setAnalyzing(true);
            setAnalysis(null);
            setSavedAnalysisId(null);
            setCebaResponse('');
            setTriageAnswers({});
            setTruthSaved(false);

            const toastId = toast.loading('Running Edge STFT / Welch / YIN bioacoustic pipeline...');
            try {
                const res = await analyzeBlob(blob, conditioning);
                setAnalysis(res);
                setRuntimeStatus(getEdgeRuntimeStatus());
                setVerifiedLabel(res.health.inconclusive ? 'Noise_NonBee' : res.health.state);

                const drift = computeHiveBaselineDrift(res, selectedHiveLabel, scanHistory);
                await persistAcousticScan(res, drift);

                if (res.health.inconclusive) {
                    toast.warning('Recording inconclusive — see quality guidance', { id: toastId });
                } else {
                    toast.success(
                        `Edge scan complete: ${res.health.state} (${Math.round(res.health.confidence * 100)}%)`,
                        { id: toastId },
                    );
                }

                // Automatically run Ceba AI multi-modal acoustic briefing
                void runCebaAnalysis(res, {});
            } catch (error: any) {
                console.error('Edge acoustic analysis failed:', error);
                toast.error(error?.message || 'Failed to decode or analyze audio file', { id: toastId });
            } finally {
                setAnalyzing(false);
            }
        },
        [analyzing, conditioning, selectedHiveLabel, scanHistory, persistAcousticScan, runCebaAnalysis],
    );

    const stopRecording = useCallback(() => {
        try {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                mediaRecorderRef.current.stop();
            }
        } catch {
            // ignore
        } finally {
            setRecording(false);
            stopCaptureResources();
        }
    }, [stopCaptureResources]);

    const handleToggleRecord = async () => {
        if (recording) {
            stopRecording();
            return;
        }
        if (analyzing) return;

        try {
            if (!navigator.mediaDevices?.getUserMedia) {
                toast.error('Microphone capture is not supported in this browser.');
                return;
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                },
            });
            streamRef.current = stream;

            const coach = new LiveAcousticCoach();
            coachRef.current = coach;
            coach.start(stream, (metrics) => setLiveMetrics(metrics));

            const recorder = new MediaRecorder(stream);
            mediaRecorderRef.current = recorder;
            const chunks: BlobPart[] = [];

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) chunks.push(event.data);
            };

            recorder.onstop = async () => {
                stopCaptureResources();
                setRecording(false);
                setLiveMetrics(null);
                const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
                if (blob.size > 0) {
                    await analyzeBlobInput(blob);
                }
            };

            setRecordSeconds(0);
            setRecording(true);
            recorder.start(250);

            recordIntervalRef.current = window.setInterval(() => {
                setRecordSeconds((s) => s + 1);
            }, 1000);

            autoStopTimerRef.current = window.setTimeout(() => {
                stopRecording();
            }, TARGET_RECORD_SECONDS * 1000);
        } catch (error) {
            console.error(error);
            stopCaptureResources();
            setRecording(false);
            toast.error('Could not access microphone. Please allow audio permissions.');
        }
    };

    const handleSaveGroundTruth = async () => {
        if (!analysis || !analysis.meanModelVector) return;
        setSavingTruth(true);
        try {
            const payload = {
                sound_analysis_id: savedAnalysisId,
                hive_id: selectedHive?.id || null,
                apiary_id: (selectedHive as any)?.apiary_id || null,
                hive_code: selectedHiveLabel,
                predicted_state: analysis.health.inconclusive ? 'Inconclusive' : analysis.health.state,
                predicted_confidence: analysis.health.confidence,
                verified_label: verifiedLabel,
                queen_seen: queenSeen,
                eggs_seen: eggsSeen,
                swarm_cells_seen: swarmCellsSeen,
                pests_or_robbing_seen: pestsSeen,
                hive_type: hiveType,
                subspecies,
                mic_placement: micPlacement,
                ambient_temp_c: parsedAmbientTemp,
                snr_db: analysis.quality.snrDb,
                feature_vector: analysis.meanModelVector,
                osbh_ratio: analysis.osbh.ratio,
                fundamental_hz: analysis.aggregate.fundamentalHz,
                model_version: runtimeStatus.version,
                triage_notes: triageNotes.trim() || null,
                consent_for_training: true,
            };

            let saved = false;
            if (sb) {
                try {
                    const { data: sessData } = await sb.auth.getSession();
                    const token = sessData?.session?.access_token;
                    if (token) {
                        const resp = await fetch('/api/v1/acoustic/ground-truth', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify(payload),
                        });
                        if (resp.ok) saved = true;
                    }
                } catch {
                    // Fall through to direct Supabase insert
                }

                if (!saved && user?.id) {
                    const { error } = await (sb as any)
                        .from('acoustic_ground_truth_labels')
                        .insert({ ...payload, user_id: user.id });
                    if (!error) saved = true;
                }
            }

            if (saved) {
                setTruthSaved(true);
                toast.success('Verified ground truth saved! This scan will strengthen LOHO accuracy.');
            } else {
                toast.error('Could not save ground-truth label. Please sign in and verify database migrations.');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save verification label');
        } finally {
            setSavingTruth(false);
        }
    };

    const displayBars = useMemo(() => {
        if (recording && liveMetrics) return liveMetrics.bars;
        if (analysis && analysis.spectrum.length > 0) {
            const step = Math.max(1, Math.floor(analysis.spectrum.length / 24));
            const out: number[] = [];
            for (let i = 0; i < 24; i++) {
                const pt = analysis.spectrum[Math.min(i * step, analysis.spectrum.length - 1)];
                out.push(Math.max(10, Math.round((pt?.magnitude ?? 0.1) * 100)));
            }
            return out;
        }
        return IDLE_BARS;
    }, [recording, liveMetrics, analysis]);

    const stateBadgeTone = (state?: string, inconclusive?: boolean) => {
        if (inconclusive) return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
        if (state === 'Healthy') return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
        if (state === 'Swarming') return 'bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-500/40';
        if (state === 'Queenless') return 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30';
        return 'bg-red-500/15 text-red-800 dark:text-red-300 border-red-500/30';
    };

    const content = (
        <BeeYieldPageShell embedded={embedded}>
            <BeeYieldPageHeader
                icon={Zap}
                label="Edge Bioacoustics v3 + Ceba AI"
                title="Scientific Sound Analysis"
                subtitle="On-device STFT/Welch/YIN analysis with live SNR coaching, East African subspecies conditioning, diurnal baseline drift, and Ceba AI hive-context triage."
                onBack={onClose}
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <BeeYieldBadge className="px-3 py-1.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                            <Cpu className="w-3.5 h-3.5 mr-1.5 inline" />
                            {runtimeStatus.engine === 'onnx-web'
                                ? 'ONNX Edge v3'
                                : runtimeStatus.engine === 'trained-ensemble-json'
                                    ? `Calibrated Ensemble (${runtimeStatus.lohoBenchmark ? `LOHO F1 ${(runtimeStatus.lohoBenchmark.macroF1 * 100).toFixed(1)}%` : runtimeStatus.version})`
                                    : 'Conditioned DSP v3'}
                        </BeeYieldBadge>
                        {analysis && !analysis.health.inconclusive && analysis.health.state !== 'Healthy' && onTabChange && (
                            <button
                                type="button"
                                onClick={() => onTabChange('inspection')}
                                className={glass.btnSecondary}
                            >
                                Log Full Inspection
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                }
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* LEFT COLUMN: Capture, Domain Conditioning & Live Quality Coach */}
                <div className="space-y-6 lg:col-span-4">
                    <BeeYieldSection className="p-5">
                        <BeeYieldSectionHeader
                            icon={Terminal}
                            title="Capture & Domain Context"
                            subtitle="12s calibrated capture with hive-specific acoustic conditioning"
                        />

                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <UiLabel className={glass.microLabel}>Hive Binding</UiLabel>
                                <select
                                    value={selectedHiveId}
                                    onChange={(e) => setSelectedHiveId(e.target.value)}
                                    className="w-full h-10 rounded-xl border border-border bg-muted/30 px-3 text-sm font-semibold text-foreground outline-none focus:border-primary"
                                    aria-label="Select hive for analysis"
                                >
                                    <option value="">Unbound / Field Sample</option>
                                    {hives.map((hive) => (
                                        <option key={hive.id} value={hive.id}>
                                            {(hive.hive_code || hive.id).toUpperCase()}
                                            {(hive as any).name ? ` • ${(hive as any).name}` : ''}
                                            {(hive as any).apiary_name ? ` (${(hive as any).apiary_name})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <UiLabel className={glass.microLabel}>Hive Type</UiLabel>
                                    <select
                                        value={hiveType}
                                        onChange={(e) => setHiveType(e.target.value as HiveBoxType)}
                                        className="w-full h-10 rounded-xl border border-border bg-muted/30 px-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary"
                                    >
                                        {HIVE_TYPE_OPTIONS.map((opt) => (
                                            <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1.5">
                                    <UiLabel className={glass.microLabel}>Ambient °C</UiLabel>
                                    <div className="relative">
                                        <Thermometer className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="number"
                                            step="0.5"
                                            min="0"
                                            max="50"
                                            value={ambientTempInput}
                                            onChange={(e) => setAmbientTempInput(e.target.value)}
                                            className="w-full h-10 rounded-xl border border-border bg-muted/30 pl-8 pr-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary"
                                            placeholder="26"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                                <div className="space-y-1.5">
                                    <UiLabel className={glass.microLabel}>Honeybee Subspecies</UiLabel>
                                    <select
                                        value={subspecies}
                                        onChange={(e) => setSubspecies(e.target.value as BeeSubspecies)}
                                        className="w-full h-10 rounded-xl border border-border bg-muted/30 px-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary"
                                    >
                                        {SUBSPECIES_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1.5">
                                    <UiLabel className={glass.microLabel}>Mic Placement</UiLabel>
                                    <select
                                        value={micPlacement}
                                        onChange={(e) => setMicPlacement(e.target.value as MicPlacement)}
                                        className="w-full h-10 rounded-xl border border-border bg-muted/30 px-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary"
                                    >
                                        {MIC_PLACEMENT_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={handleToggleRecord}
                                    disabled={analyzing}
                                    className={cn(
                                        glass.btnPrimary,
                                        'h-11 rounded-xl justify-center text-sm font-bold',
                                        recording && 'bg-red-600 border-red-700 text-white hover:bg-red-700',
                                    )}
                                >
                                    {recording ? (
                                        <>
                                            <Square className="w-4 h-4 fill-current" />
                                            Stop Capture ({recordSeconds}s / {TARGET_RECORD_SECONDS}s)
                                        </>
                                    ) : (
                                        <>
                                            <Mic2 className="w-4 h-4" />
                                            Record 12s Edge Sample
                                        </>
                                    )}
                                </button>

                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="audio/*"
                                    className="hidden"
                                    aria-label="Upload hive audio for analysis"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) void analyzeBlobInput(file);
                                        if (fileInputRef.current) fileInputRef.current.value = '';
                                    }}
                                />

                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={analyzing || recording}
                                    className={cn(glass.btnSecondary, 'h-11 rounded-xl justify-center text-sm')}
                                >
                                    <Upload className="w-4 h-4" />
                                    Upload WAV / MP3 / OGG / M4A
                                </button>
                            </div>

                            {/* Live Pre-Capture Quality Coach */}
                            <AnimatePresence>
                                {recording && liveMetrics && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        className={cn(
                                            'rounded-2xl border p-3.5 space-y-2.5 text-xs',
                                            liveMetrics.status === 'good'
                                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                                                : liveMetrics.status === 'fair'
                                                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-200'
                                                    : 'border-red-500/35 bg-red-500/10 text-red-950 dark:text-red-200',
                                        )}
                                    >
                                        <div className="flex items-center justify-between font-bold">
                                            <span className="flex items-center gap-1.5">
                                                <Radio className="w-3.5 h-3.5 animate-pulse" />
                                                Live Quality Coach
                                            </span>
                                            <span className="uppercase text-[10px] tracking-wider">
                                                {liveMetrics.status}
                                            </span>
                                        </div>
                                        <p className="font-medium leading-snug">{liveMetrics.coachTip}</p>
                                        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono">
                                            <div className="rounded-lg bg-background/60 px-2 py-1">
                                                SNR: <strong>{liveMetrics.snrDb} dB</strong>
                                            </div>
                                            <div className="rounded-lg bg-background/60 px-2 py-1">
                                                Bee: <strong>{Math.round(liveMetrics.beeBandLock * 100)}%</strong>
                                            </div>
                                            <div className="rounded-lg bg-background/60 px-2 py-1">
                                                Clip: <strong>{(liveMetrics.clippingRatio * 100).toFixed(1)}%</strong>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </BeeYieldSection>

                    {/* Model Provenance & Honest Calibration Card */}
                    <BeeYieldCard className="space-y-3 p-4">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#1B9157]" />
                                Model Provenance
                            </span>
                            <Badge variant="outline" className="text-[10px] font-mono">
                                {runtimeStatus.version}
                            </Badge>
                        </div>
                        {runtimeStatus.lohoBenchmark ? (
                            <div className="grid grid-cols-2 gap-2 text-xs">
                                <div className="rounded-xl bg-muted/40 p-2.5">
                                    <p className="text-[10px] text-muted-foreground uppercase">LOHO Macro-F1</p>
                                    <p className="font-black text-base text-[#1B9157]">
                                        {(runtimeStatus.lohoBenchmark.macroF1 * 100).toFixed(1)}%
                                    </p>
                                </div>
                                <div className="rounded-xl bg-muted/40 p-2.5">
                                    <p className="text-[10px] text-muted-foreground uppercase">10-bin ECE</p>
                                    <p className="font-black text-base text-foreground">
                                        {runtimeStatus.lohoBenchmark.ece10Bin.toFixed(3)}
                                    </p>
                                </div>
                                <p className="col-span-2 text-[11px] text-muted-foreground">
                                    Evaluated hive-disjoint across <strong>{runtimeStatus.lohoBenchmark.hiveCount}</strong> hives ({runtimeStatus.lohoBenchmark.windowCount} windows).
                                </p>
                            </div>
                        ) : (
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Running deterministic <strong>STFT + Welch PSD + YIN f0/HNR</strong> with East African subspecies &amp; cavity conditioning. Verify field scans below to build your LOHO-calibrated ensemble checkpoint.
                            </p>
                        )}
                    </BeeYieldCard>
                </div>

                {/* RIGHT COLUMN: Live Spectrum, Scientific Biomarkers, Ceba AI Co-Pilot & Ground-Truth Loop */}
                <div className="space-y-6 lg:col-span-8">
                    {/* Live FFT / Welch PSD Spectrum + Verdict */}
                    <BeeYieldSection className="p-5 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                                    {recording ? 'Live WebAudio FFT (100 Hz – 4 kHz)' : 'Welch Power Spectral Density (100 Hz – 8 kHz)'}
                                </p>
                                <h3 className="text-lg font-extrabold text-foreground mt-0.5 flex items-center gap-2">
                                    <Waves className="w-5 h-5 text-[#1B9157]" />
                                    {selectedHiveLabel}
                                    {analysis && (
                                        <span
                                            className={cn(
                                                'text-xs font-bold px-2.5 py-0.5 rounded-full border',
                                                stateBadgeTone(analysis.health.state, analysis.health.inconclusive),
                                            )}
                                        >
                                            {analysis.health.inconclusive
                                                ? 'Inconclusive'
                                                : `${analysis.health.state} · ${Math.round(analysis.health.confidence * 100)}%`}
                                        </span>
                                    )}
                                </h3>
                            </div>
                            {analysis && (
                                <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                                    <span>{analysis.durationSec}s</span>
                                    <span>·</span>
                                    <span>SNR {analysis.quality.snrDb} dB</span>
                                    <span>·</span>
                                    <span className="uppercase font-bold">{analysis.quality.qualityGrade}</span>
                                </div>
                            )}
                        </div>

                        {/* Spectrum Bars */}
                        <div className="h-36 rounded-2xl border border-border/80 bg-gradient-to-b from-emerald-500/[0.04] to-amber-500/[0.04] px-4 py-3 flex items-end justify-between gap-1.5">
                            {displayBars.map((height, idx) => (
                                <motion.div
                                    key={idx}
                                    className={cn(
                                        'flex-1 rounded-t-md transition-colors',
                                        recording
                                            ? liveMetrics?.status === 'poor'
                                                ? 'bg-red-500/80'
                                                : 'bg-[#1B9157]/85'
                                            : analysis?.health.inconclusive
                                                ? 'bg-amber-500/70'
                                                : analysis?.health.state === 'Healthy'
                                                    ? 'bg-[#1B9157]/80'
                                                    : analysis
                                                        ? 'bg-amber-600/80'
                                                        : 'bg-muted-foreground/25',
                                    )}
                                    animate={{ height: `${Math.max(8, Math.min(100, height))}%` }}
                                    transition={{ duration: 0.14 }}
                                />
                            ))}
                        </div>

                        {analyzing && (
                            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3.5 text-sm font-semibold">
                                <Loader2 className="w-4 h-4 animate-spin text-[#1B9157]" />
                                Extracting 128-mel MFCCs, YIN harmonic f0, overtone piping SED, and diurnal baseline drift...
                            </div>
                        )}

                        {/* Inconclusive Abstention Banner */}
                        {analysis?.health.inconclusive && (
                            <div className="rounded-2xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
                                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                                <div className="space-y-1 text-xs">
                                    <p className="font-bold text-amber-950 dark:text-amber-200">
                                        Scientific Quality Gate Abstained (Inconclusive)
                                    </p>
                                    <p className="text-amber-900/90 dark:text-amber-300 leading-relaxed">
                                        {analysis.health.inconclusiveReason}
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Calibrated Probabilities + Scientific Biomarkers */}
                        {analysis && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    {(['Healthy', 'Queenless', 'Swarming', 'Stressed'] as HealthState[]).map((cls) => {
                                        const pct = Math.round((analysis.health.probabilities[cls] ?? 0) * 100);
                                        const isWinner = !analysis.health.inconclusive && analysis.health.state === cls;
                                        return (
                                            <div
                                                key={cls}
                                                className={cn(
                                                    'rounded-2xl border p-3 space-y-1.5',
                                                    isWinner
                                                        ? 'border-[#1B9157]/40 bg-[#1B9157]/[0.06]'
                                                        : 'border-border/70 bg-muted/20',
                                                )}
                                            >
                                                <div className="flex items-center justify-between text-xs font-bold">
                                                    <span>{cls}</span>
                                                    <span className="font-mono">{pct}%</span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full',
                                                            cls === 'Healthy'
                                                                ? 'bg-[#1B9157]'
                                                                : cls === 'Swarming'
                                                                    ? 'bg-amber-500'
                                                                    : cls === 'Queenless'
                                                                        ? 'bg-orange-500'
                                                                        : 'bg-red-500',
                                                        )}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                    <div className="rounded-xl border border-border/70 bg-card p-3">
                                        <p className="text-[10px] font-bold uppercase text-muted-foreground">Fundamental f₀</p>
                                        <p className="mt-1 font-black text-sm">
                                            {analysis.aggregate.fundamentalHz} ± {analysis.aggregate.fundamentalIqrHz} Hz
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">HNR {analysis.aggregate.hnrDb} dB</p>
                                    </div>
                                    <div className="rounded-xl border border-border/70 bg-card p-3">
                                        <p className="text-[10px] font-bold uppercase text-muted-foreground">OSBH 500/250 Ratio</p>
                                        <p className={cn('mt-1 font-black text-sm', analysis.osbh.thresholdMet && 'text-orange-600')}>
                                            {analysis.osbh.ratio}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {analysis.osbh.thresholdMet ? '≥ 0.60 queen-missing cue' : 'Normal (< 0.60)'}
                                        </p>
                                    </div>
                                    <div className="rounded-xl border border-border/70 bg-card p-3">
                                        <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                                            <Crown className="w-3 h-3 text-amber-500" /> Queen Piping
                                        </p>
                                        <p className="mt-1 font-black text-sm">
                                            {analysis.piping.detected
                                                ? `${analysis.piping.tootingEvents}T / ${analysis.piping.quackingEvents}Q`
                                                : 'None'}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {analysis.hissing.detected ? `Hissing (${analysis.hissing.events})` : 'No hissing bursts'}
                                        </p>
                                    </div>
                                    <div className="rounded-xl border border-border/70 bg-card p-3">
                                        <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                                            <TrendingUp className="w-3 h-3 text-[#1B9157]" /> Diurnal Drift
                                        </p>
                                        <p className="mt-1 font-black text-sm">
                                            {driftReport?.status === 'ready' ? `${driftReport.driftScore}σ` : `${driftReport?.scansUsed ?? 0}/3 scans`}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {driftReport?.status === 'ready' ? driftReport.severity : 'Building baseline'}
                                        </p>
                                    </div>
                                </div>

                                {/* Cross-hive & Conditioning notes */}
                                <div className="flex flex-wrap gap-2 text-[11px]">
                                    {crossHiveDiff && (
                                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1 text-muted-foreground">
                                            <Layers className="w-3.5 h-3.5 text-[#1B9157]" />
                                            {crossHiveDiff.summary}
                                        </span>
                                    )}
                                    {(analysis.conditioningNotes || []).map((note, idx) => (
                                        <span
                                            key={idx}
                                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1 text-emerald-800 dark:text-emerald-300"
                                        >
                                            <Info className="w-3 h-3" />
                                            {note}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </BeeYieldSection>

                    {/* CEBA AI MULTI-MODAL ACOUSTIC CO-PILOT */}
                    {analysis && (
                        <BeeYieldSection className="p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <BeeYieldSectionHeader
                                    icon={Sparkles}
                                    title="Ceba AI Multi-Modal Acoustic Co-Pilot"
                                    subtitle="Combines acoustic biomarkers, per-hive diurnal drift, inspection history, and sibling-hive differentials"
                                />
                                <button
                                    type="button"
                                    onClick={() => void runCebaAnalysis(analysis, triageAnswers)}
                                    disabled={cebaLoading}
                                    className={cn(glass.btnPrimary, 'h-9 px-3.5 text-xs rounded-xl')}
                                >
                                    {cebaLoading ? (
                                        <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            Analyzing...
                                        </>
                                    ) : (
                                        <>
                                            <Sparkles className="w-3.5 h-3.5" />
                                            Re-run with Triage Answers
                                        </>
                                    )}
                                </button>
                            </div>

                            {/* Interactive 3-Question Field Triage */}
                            {triageQuestions.length > 0 && (
                                <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-3">
                                    <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                                        Quick Field Triage (Optional — refines Ceba AI verdict)
                                    </p>
                                    <div className="space-y-2.5">
                                        {triageQuestions.map((q) => (
                                            <div key={q.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-foreground">{q.question}</p>
                                                    <p className="text-[11px] text-muted-foreground">{q.whyItMatters}</p>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {(['Yes', 'No', 'Unsure'] as const).map((ans) => (
                                                        <button
                                                            key={ans}
                                                            type="button"
                                                            onClick={() =>
                                                                setTriageAnswers((prev) => ({ ...prev, [q.id]: ans }))
                                                            }
                                                            className={cn(
                                                                'px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors',
                                                                triageAnswers[q.id] === ans
                                                                    ? 'bg-[#1B9157] text-white border-[#1B9157]'
                                                                    : 'bg-background border-border text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            {ans}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Ceba AI Output */}
                            <div className="rounded-2xl border border-emerald-500/20 bg-card p-4">
                                {cebaLoading && !cebaResponse ? (
                                    <div className="flex items-center gap-2.5 text-sm text-muted-foreground py-4">
                                        <Loader2 className="w-4 h-4 animate-spin text-[#1B9157]" />
                                        Ceba AI is correlating acoustic spectrum with hive history and apiary context...
                                    </div>
                                ) : cebaResponse ? (
                                    <div className="space-y-2">
                                        {cebaProvider && (
                                            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-muted-foreground pb-2 border-b border-border/60">
                                                <span>{cebaProvider}</span>
                                                <span>Evidence-tiered bioacoustics</span>
                                            </div>
                                        )}
                                        <div className="prose prose-sm dark:prose-invert max-w-none">
                                            <MarkdownRenderer content={cebaResponse} />
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        </BeeYieldSection>
                    )}

                    {/* CLOSED-LOOP PHYSICAL GROUND-TRUTH VERIFICATION (LOHO ACTIVE LEARNING) */}
                    {analysis && (
                        <BeeYieldSection className="p-5 space-y-4">
                            <BeeYieldSectionHeader
                                icon={ClipboardCheck}
                                title="Verify Physical Finding (Active Learning)"
                                subtitle="Confirm what you observed in the hive to strengthen East African LOHO model accuracy"
                            />

                            {truthSaved ? (
                                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-center gap-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                                    <CheckCircle2 className="w-5 h-5 text-[#1B9157] shrink-0" />
                                    Verified ground-truth label ({verifiedLabel}) saved with this scan&apos;s 13-D acoustic vector for future LOHO retraining.
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex flex-wrap gap-2">
                                        {(['Healthy', 'Queenless', 'Swarming', 'Stressed', 'Noise_NonBee'] as GroundTruthLabel[]).map((lbl) => (
                                            <button
                                                key={lbl}
                                                type="button"
                                                onClick={() => setVerifiedLabel(lbl)}
                                                className={cn(
                                                    'px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors',
                                                    verifiedLabel === lbl
                                                        ? 'bg-[#1B9157] text-white border-[#1B9157]'
                                                        : 'bg-muted/30 border-border text-foreground hover:bg-muted/60',
                                                )}
                                            >
                                                {lbl === 'Noise_NonBee' ? 'Noise / Non-Bee' : lbl}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap gap-3 text-xs">
                                        {[
                                            { label: 'Queen seen', val: queenSeen, set: setQueenSeen },
                                            { label: 'Day-old eggs', val: eggsSeen, set: setEggsSeen },
                                            { label: 'Swarm cells', val: swarmCellsSeen, set: setSwarmCellsSeen },
                                            { label: 'Pests / robbing', val: pestsSeen, set: setPestsSeen },
                                        ].map((item) => (
                                            <button
                                                key={item.label}
                                                type="button"
                                                onClick={() => item.set(item.val === true ? false : true)}
                                                className={cn(
                                                    'px-3 py-1.5 rounded-xl border font-semibold transition-colors',
                                                    item.val === true
                                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
                                                        : 'bg-background border-border text-muted-foreground',
                                                )}
                                            >
                                                {item.val === true ? '✓ ' : ''}{item.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-col sm:flex-row gap-2.5">
                                        <input
                                            type="text"
                                            value={triageNotes}
                                            onChange={(e) => setTriageNotes(e.target.value)}
                                            placeholder="Optional field notes (e.g. 2 capped swarm cells on frame 4, strong acacia flow)..."
                                            className="flex-1 h-10 rounded-xl border border-border bg-muted/30 px-3 text-xs font-medium text-foreground outline-none focus:border-primary"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleSaveGroundTruth}
                                            disabled={savingTruth}
                                            className={cn(glass.btnPrimary, 'h-10 px-4 rounded-xl text-xs font-bold shrink-0')}
                                        >
                                            {savingTruth ? (
                                                <>
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    Saving...
                                                </>
                                            ) : (
                                                <>
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                    Save Verified Ground Truth
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </BeeYieldSection>
                    )}

                    {/* Empty standby guidance */}
                    {!analysis && !analyzing && (
                        <BeeYieldCard className="p-6 text-center space-y-2.5">
                            <Activity className="w-8 h-8 text-[#1B9157] mx-auto opacity-80" />
                            <h4 className="font-bold text-foreground">Ready for Scientific Edge Acoustic Capture</h4>
                            <p className="text-xs text-muted-foreground max-w-lg mx-auto leading-relaxed">
                                Select your hive and domain settings on the left, then record a <strong>12-second sample</strong> ~10 cm from the entrance (or upload a recording). The Live Quality Coach checks SNR, clipping, and 50/60 Hz hum in real time, then Ceba AI correlates the spectrum with your hive&apos;s inspection history.
                            </p>
                        </BeeYieldCard>
                    )}
                </div>
            </div>
        </BeeYieldPageShell>
    );

    if (embedded) return content;

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto p-0 bg-transparent border-none shadow-none">
                {content}
            </DialogContent>
        </Dialog>
    );
};

export default SoundAnalysisView;
