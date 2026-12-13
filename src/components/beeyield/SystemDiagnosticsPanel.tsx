import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AudioLines,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  ScanEye,
  Server,
  ShieldAlert,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { imageAnalysisService, type VisionModelStatus } from '@/services/imageAnalysisService';
import {
  dashboardCommandService,
  type DashboardSystemStatus,
} from '@/services/dashboardCommandService';
import { getLatestAiScans } from '@/lib/beeyield-ai-scan-sync';
import { API_V1_URL } from '@/services/api';
import { supabase } from '@/lib/supabase';

interface ServiceCheck {
  label: string;
  ok: boolean;
  detail: string;
  latencyMs?: number;
}

export default function SystemDiagnosticsPanel({
  embedded = false,
  onTabChange,
}: {
  embedded?: boolean;
  onTabChange?: (tab: string) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [checks, setChecks] = useState<ServiceCheck[]>([]);
  const [mlStatus, setMlStatus] = useState<VisionModelStatus | null>(null);
  const [systemStatus, setSystemStatus] = useState<DashboardSystemStatus | null>(null);
  const [cachedScansCount, setCachedScansCount] = useState<number>(() => getLatestAiScans().length);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const runDiagnostics = useCallback(async () => {
    setChecking(true);
    const nextChecks: ServiceCheck[] = [];

    // 1) Supabase client check
    const hasSupabaseUrl = Boolean((import.meta as any).env?.VITE_SUPABASE_URL);
    const hasSupabaseClient = Boolean(supabase);
    nextChecks.push({
      label: 'Supabase Database & Auth',
      ok: hasSupabaseUrl && hasSupabaseClient,
      detail:
        hasSupabaseUrl && hasSupabaseClient
          ? 'Client initialized with configured VITE_SUPABASE_URL'
          : 'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in environment',
    });

    // 2) Core BeeYield Backend API check
    const backendRoot = API_V1_URL.replace(/\/api\/v1\/?$/, '');
    const tBackend = performance.now();
    try {
      const resp = await fetch(`${backendRoot}/health`, { method: 'GET' });
      const latencyMs = Math.round(performance.now() - tBackend);
      nextChecks.push({
        label: 'BeeYield Core Backend API',
        ok: resp.ok,
        detail: resp.ok ? `Reachable at ${backendRoot} (HTTP ${resp.status})` : `HTTP ${resp.status} from ${backendRoot}`,
        latencyMs,
      });
    } catch {
      nextChecks.push({
        label: 'BeeYield Core Backend API',
        ok: false,
        detail: `Unreachable at ${backendRoot} (check backend server or VITE_API_URL)`,
      });
    }

    // 3) BeeVision ML API check
    const tMl = performance.now();
    const status = await imageAnalysisService.getModelStatus();
    const mlLatency = Math.round(performance.now() - tMl);
    setMlStatus(status);
    nextChecks.push({
      label: 'BeeVision Computer Vision ML API',
      ok: Boolean(status && status.status === 'ready'),
      detail: status
        ? `Ready (${status.classifier_mode} | TTA ${status.tta_enabled ? 'ON' : 'OFF'} | ${status.device})`
        : 'Offline (start services/ml-api on port 8002 and set VITE_ML_API_URL)',
      latencyMs: status ? mlLatency : undefined,
    });

    // 4) Unified BeeYield Command Center AI & Infrastructure Status
    const tCmd = performance.now();
    const cmdStatus = await dashboardCommandService.getSystemStatus();
    const cmdLatency = Math.round(performance.now() - tCmd);
    setSystemStatus(cmdStatus);
    setCachedScansCount(getLatestAiScans().length);
    nextChecks.push({
      label: 'Unified AI Governance API',
      ok: Boolean(cmdStatus && cmdStatus.status === 'operational'),
      detail: cmdStatus
        ? `BeeHealthAI v${cmdStatus.vision.version} (${cmdStatus.vision.onnx_deployed ? 'ONNX active' : 'awaiting ONNX'}) · BeeSound ${cmdStatus.acoustic.engine}`
        : 'Command Center status endpoint unreachable',
      latencyMs: cmdStatus ? cmdLatency : undefined,
    });

    setChecks(nextChecks);
    setChecking(false);
  }, []);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  return (
    <div className={`w-full ${embedded ? '' : 'max-w-4xl mx-auto p-4 sm:p-6'} space-y-5`}>
      <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#1B9157] dark:text-emerald-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">System &amp; API Diagnostics</h2>
            <p className="text-xs text-muted-foreground">
              Live health checks for Supabase, Core Backend API, BeeVision ML API, and browser network state
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              online
                ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30'
            }`}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {online ? 'Online' : 'Offline Mode'}
          </span>
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-border bg-neutral-50 dark:bg-background text-xs font-semibold text-foreground hover:bg-neutral-100 dark:hover:bg-muted transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {checks.map((c) => (
          <div key={c.label} className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4 space-y-2 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  {c.label.includes('Supabase') ? (
                    <Database className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : c.label.includes('Vision') ? (
                    <Cpu className="w-4 h-4 text-[#1B9157] shrink-0" />
                  ) : (
                    <Server className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span className="leading-snug">{c.label}</span>
                </span>
                {c.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1B9157] shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{c.detail}</p>
            </div>
            {c.latencyMs !== undefined && (
              <p className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 pt-1">
                Latency: {c.latencyMs} ms
              </p>
            )}
          </div>
        ))}
      </div>

      {mlStatus && (
        <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4 text-xs space-y-2">
          <p className="font-bold text-foreground">Loaded BeeVision Classes ({mlStatus.classifier_classes.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {mlStatus.classifier_classes.map((cls) => (
              <span key={cls} className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] dark:bg-muted border border-border/70 text-foreground font-medium capitalize">
                {cls}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Unified BeeHealthAI v2.0 + BeeSound Edge + Infrastructure & Active Learning Strip */}
      {systemStatus && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-foreground flex items-center gap-2">
                <ScanEye className="w-4 h-4 text-[#1B9157]" />
                {systemStatus.vision.system} v{systemStatus.vision.version}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  systemStatus.vision.onnx_deployed
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                }`}
              >
                {systemStatus.vision.onnx_deployed
                  ? `ONNX Active (${systemStatus.vision.onnx_filename})`
                  : 'ONNX Pending Training'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {systemStatus.vision.class_count}-class BeeImage taxonomy · {systemStatus.vision.tta_views}-view TTA
              {systemStatus.vision.backbone ? ` · Backbone: ${systemStatus.vision.backbone}` : ''}
            </p>
            {systemStatus.vision.limitations_disclosure && (
              <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                <span>{systemStatus.vision.limitations_disclosure}</span>
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-foreground flex items-center gap-2">
                <AudioLines className="w-4 h-4 text-amber-600" />
                BeeSound Edge Acoustic ({systemStatus.acoustic.version})
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  systemStatus.acoustic.checkpoint_loaded
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                }`}
              >
                {systemStatus.acoustic.checkpoint_loaded ? systemStatus.acoustic.engine : 'DSP Fallback'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] dark:bg-muted border border-border/70 text-foreground font-medium">
                CNPG RW Pooler: {systemStatus.infrastructure.cnpg_rw_configured ? 'Configured' : 'Supabase Primary'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] dark:bg-muted border border-border/70 text-foreground font-medium">
                Ceba Gemini: {systemStatus.infrastructure.ceba_gemini_configured ? 'Configured' : 'Deterministic Fallback'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] dark:bg-muted border border-border/70 text-foreground font-medium">
                Cached Field AI Scans: {cachedScansCount}
              </span>
            </div>

            {onTabChange && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onTabChange('active-learning-hub')}
                  className="px-3.5 py-1.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Open Active Learning Hub
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('hardware-ops-ota')}
                  className="px-3.5 py-1.5 rounded-xl bg-neutral-50 dark:bg-muted hover:bg-neutral-100 dark:hover:bg-muted/80 border border-border text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  Hardware Ops &amp; OTA
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
