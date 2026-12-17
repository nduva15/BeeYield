import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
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
} from 'lucide-react';
import {
  imageAnalysisService,
  type AnalysisHistoryItem,
  type BeeDetection,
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

type LabTab = 'scanner' | 'classifier' | 'tracker';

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

export default function BeeVisionCVLab({ embedded = false, onTabChange, hives = [], apiaries = [] }: BeeVisionCVLabProps) {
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
  const [gatePosNorm, setGatePosNorm] = useState(0.5);
  const [inwardSide, setInwardSide] = useState<'top' | 'bottom' | 'left' | 'right'>('top');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<EntranceTrackResponse | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [alQueue, setAlQueue] = useState<ActiveLearningQueueItem[]>(() => loadActiveLearningQueue());
  const [alWashCount, setAlWashCount] = useState<string>('');
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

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
    setScanFile(file);
    setScanPreviewUrl(URL.createObjectURL(file));
    setScanResult(null);
    setScanError(null);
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
    setCropFile(file);
    setCropPreviewUrl(URL.createObjectURL(file));
    setCropResult(null);
    setCropError(null);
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

  const buildGateCoords = () => {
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
  ): Promise<{ blobs: Blob[]; effectiveFps: number }> => {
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

      const duration = Math.max(0.2, video.duration || 1);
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
      for (let i = 0; i < frameCount; i++) {
        const targetTime = Math.min(duration - 0.02, i * dt);
        video.currentTime = Math.max(0, targetTime);
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
        if (blob) blobs.push(blob);
      }
      return { blobs, effectiveFps };
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleSelectVideoFile = async (file: File | null) => {
    setVideoFile(file);
    setVideoPreviewUrl(null);
    setTrackError(null);
    if (!file) return;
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
      if ((video.duration || 0) < 1.0) {
        setTrackError('Video is shorter than 1.0s — record at least 3-5 seconds at >=15 FPS for valid IN/OUT flux.');
      }
      video.currentTime = Math.min(0.1, Math.max(0, (video.duration || 0.2) * 0.1));
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(640, video.videoWidth || 640);
      canvas.height = Math.round(canvas.width * ((video.videoHeight || 360) / (video.videoWidth || 640)));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        setVideoPreviewUrl(canvas.toDataURL('image/jpeg', 0.8));
      }
    } catch {
      // Preview is optional; tracking will report decode errors if any
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleRunVideoTracking = async () => {
    if (!videoFile) return;
    setTrackLoading(true);
    setTrackError(null);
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

      const { blobs, effectiveFps } = await sampleContiguousBurstFromVideoFile(
        videoFile,
        burstFps,
        burstSeconds
      );
      if (blobs.length === 0) throw new Error('No frames could be extracted from video.');
      const res = await imageAnalysisService.trackEntranceSequence(blobs, {
        confidence,
        overlap,
        enable_tta: false,
        fps: Number(effectiveFps.toFixed(2)),
        ...gate,
      });
      setTrackResult(res);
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
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoEl.videoWidth || 640;
      canvas.height = videoEl.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const frames: Blob[] = [];
      const intervalMs = Math.round(1000 / Math.max(10, Math.min(15, burstFps)));
      const burstCount = Math.min(60, Math.max(15, Math.round(burstSeconds * (1000 / intervalMs))));
      const tStart = performance.now();
      for (let i = 0; i < burstCount; i++) {
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
        if (blob) frames.push(blob);
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      const elapsedSec = Math.max(0.2, (performance.now() - tStart) / 1000);
      const measuredFps = frames.length / elapsedSec;
      const res = await imageAnalysisService.trackEntranceSequence(frames, {
        confidence,
        overlap,
        enable_tta: false,
        fps: Number(measuredFps.toFixed(2)),
        ...buildGateCoords(),
      });
      setTrackResult(res);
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
              ? `${modelStatus.detector_mode} + ${modelStatus.classifier_mode} (${modelStatus.device})`
              : 'ML API Offline / Local Fallback'}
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
                  onChange={(e) => handleSelectScanFile(e.target.files?.[0] || null)}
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
                  onChange={(e) => handleSelectScanFile(e.target.files?.[0] || null, true)}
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

              {/* Inference Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <select
                  value={analysisType}
                  onChange={(e) => setAnalysisType(e.target.value as any)}
                  className="bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground"
                >
                  <option value="full">Full Pipeline (YOLO + Health Classifier)</option>
                  <option value="detection_only">Detection Only (YOLO)</option>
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

              <button
                type="button"
                disabled={!scanFile || scanLoading}
                onClick={() => void handleRunScan()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
              >
                {scanLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Running CV Pipeline...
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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                    <p className="text-xs text-muted-foreground uppercase">Detections</p>
                    <p className="text-2xl font-bold text-foreground mt-0.5">
                      {scanResult.results.bee_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground uppercase">Latency</p>
                    <p className="text-2xl font-bold text-foreground mt-0.5">
                      {scanResult.processing_time_ms}ms
                    </p>
                  </div>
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
              Best for close-up single-bee photos. Uses EfficientNetV2 / Swin / MobileNetV3 trained with class weighting and 4-view Test-Time Augmentation.
            </p>
            <label className="block border-2 border-dashed border-border hover:border-amber-500/60 rounded-xl p-6 text-center cursor-pointer bg-muted/20">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleSelectCropFile(e.target.files?.[0] || null)}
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

            <div className="flex flex-col gap-2">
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
            <h3 className="font-semibold text-foreground">Class Confidence Breakdown</h3>
            {cropResult ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-muted/30 border border-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Top Prediction</p>
                    <p className="text-xl font-bold text-foreground">{cropResult.display_label}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-mono font-bold text-amber-500">
                      {(cropResult.confidence * 100).toFixed(1)}%
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {cropResult.classifier_mode} • TTA {cropResult.tta_enabled ? 'ON' : 'OFF'} • {cropResult.processing_time_ms}ms
                    </p>
                  </div>
                </div>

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
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <Video className="w-4 h-4 text-amber-500" />
              BeeTrack v2.0 Scientific Entrance Tracker
            </h2>
            <p className="text-xs text-muted-foreground">
              Extracts a contiguous Nyquist-rate burst (12–20 FPS) and runs ByteTrack + 8-state Kalman tracking with a hysteresis Virtual Entrance Gate to measure IN/OUT flux, Pollen Foraging Ratio (PFR), tortuosity, and k-of-n pest alerts.
            </p>

            <label className="block border-2 border-dashed border-border hover:border-amber-500/60 rounded-xl p-5 text-center cursor-pointer bg-muted/20">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={(e) => void handleSelectVideoFile(e.target.files?.[0] || null)}
              />
              <FileVideo className="w-7 h-7 mx-auto mb-1.5 text-amber-500/80" />
              <p className="text-sm font-medium text-foreground">
                {videoFile ? videoFile.name : 'Upload hive-entrance clip (.mp4 / .webm)'}
              </p>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground flex justify-between">
                  <span>Burst FPS</span>
                  <span className="font-mono text-foreground">{burstFps} FPS</span>
                </label>
                <input
                  type="range"
                  min={12}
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

            <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Virtual Entrance Gate</span>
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
              {videoPreviewUrl && (
                <div className="relative overflow-hidden rounded-lg border border-border bg-black">
                  <img
                    src={videoPreviewUrl}
                    alt="Entrance gate alignment preview"
                    className="block w-full h-auto opacity-90"
                  />
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                    {inwardSide === 'top' || inwardSide === 'bottom' ? (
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
                    IN: {inwardSide.toUpperCase()}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!videoFile || trackLoading}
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
              Entrance Tracking Telemetry
            </h3>
            {trackResult ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2 text-xs">
                  <span className="font-semibold text-foreground capitalize">
                    Behavior: {(trackResult.behavior_state || 'low_activity').replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {trackResult.fps ?? burstFps} FPS · {trackResult.duration_s ?? 0}s ·{' '}
                    {trackResult.px_per_mm != null ? `${trackResult.px_per_mm.toFixed(1)} px/mm` : 'uncalibrated scale'} ·{' '}
                    tortuosity {trackResult.mean_tortuosity?.toFixed(2) ?? '1.00'}
                  </span>
                </div>

                {trackResult.suppressed_metrics && trackResult.suppressed_metrics.length > 0 && (
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-800 dark:text-cyan-300">
                    Resolution-gated off at current camera distance: {trackResult.suppressed_metrics.join(', ')}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-border bg-emerald-500/10">
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">IN Flux</p>
                    <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                      {trackResult.in_count ?? 0}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {(trackResult.in_rate_bpm ?? 0).toFixed(1)} bees/min
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-sky-500/10">
                    <p className="text-xs text-sky-700 dark:text-sky-400">OUT Flux</p>
                    <p className="text-2xl font-bold text-sky-700 dark:text-sky-400">
                      {trackResult.out_count ?? 0}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {(trackResult.out_rate_bpm ?? 0).toFixed(1)} bees/min
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-border bg-amber-500/10">
                    <p className="text-xs text-amber-700 dark:text-amber-400">Pollen Ratio (PFR)</p>
                    <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                      {trackResult.pollen_foraging_ratio != null
                        ? `${Math.round(trackResult.pollen_foraging_ratio * 100)}%`
                        : 'N/A'}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground">
                      {trackResult.pollen_carriers} pollen tracks
                    </p>
                  </div>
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
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <p className="text-xs text-muted-foreground">Avg Health Score</p>
                    <p className="text-2xl font-bold text-foreground">{trackResult.average_health_score}/100</p>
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
