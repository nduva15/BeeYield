import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Server,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { imageAnalysisService, type VisionModelStatus } from '@/services/imageAnalysisService';
import { API_V1_URL } from '@/services/api';
import { supabase } from '@/lib/supabase';

interface ServiceCheck {
  label: string;
  ok: boolean;
  detail: string;
  latencyMs?: number;
}

export default function SystemDiagnosticsPanel({ embedded = false }: { embedded?: boolean }) {
  const [checking, setChecking] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [checks, setChecks] = useState<ServiceCheck[]>([]);
  const [mlStatus, setMlStatus] = useState<VisionModelStatus | null>(null);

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

    setChecks(nextChecks);
    setChecking(false);
  }, []);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  return (
    <div className={`w-full ${embedded ? '' : 'max-w-4xl mx-auto p-4 sm:p-6'} space-y-5`}>
      <div className="rounded-2xl border border-border bg-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-500">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">System &amp; API Diagnostics</h2>
            <p className="text-xs text-muted-foreground">
              Live health checks for Supabase, Core Backend API, BeeVision ML API, and browser network state
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              online
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
            }`}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {online ? 'Online' : 'Offline Mode'}
          </span>
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border text-xs font-medium hover:bg-muted transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {checks.map((c) => (
          <div key={c.label} className="rounded-2xl border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground flex items-center gap-2">
                {c.label.includes('Supabase') ? (
                  <Database className="w-4 h-4 text-amber-500" />
                ) : c.label.includes('Vision') ? (
                  <Cpu className="w-4 h-4 text-amber-500" />
                ) : (
                  <Server className="w-4 h-4 text-amber-500" />
                )}
                {c.label}
              </span>
              {c.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">{c.detail}</p>
            {c.latencyMs !== undefined && (
              <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                Latency: {c.latencyMs} ms
              </p>
            )}
          </div>
        ))}
      </div>

      {mlStatus && (
        <div className="rounded-2xl border border-border bg-card p-4 text-xs space-y-2">
          <p className="font-semibold text-foreground">Loaded BeeVision Classes ({mlStatus.classifier_classes.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {mlStatus.classifier_classes.map((cls) => (
              <span key={cls} className="px-2.5 py-1 rounded-lg bg-muted text-foreground capitalize">
                {cls}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
