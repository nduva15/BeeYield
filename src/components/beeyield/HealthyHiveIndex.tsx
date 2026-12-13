import React from 'react';
import { ShieldCheck, Activity, AlertCircle, CheckCircle2, Award, Download, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { glass, PageHeader } from './GlassTheme';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import beeyieldService from '@/services/beeyieldService';
import { imageAnalysisService } from '@/services/imageAnalysisService';
import {
    evaluateColonyPollinationHealth,
    type PollinationHealthAssessment,
} from '@/lib/healthPollinationBridge';
import {
    pollinationEpuService,
    type AuditCheckpoint,
    type PollinationEpuAuditRecord,
    type PollinationSlaSwapRecord,
    type PollinationYieldProofRecord,
} from '@/services/pollinationEpuService';

interface HealthyHiveIndexProps {
    onTabChange: (tab: string, message?: string, action?: string) => void;
}

const HealthyHiveIndex: React.FC<HealthyHiveIndexProps> = ({ onTabChange }) => {
    const [generatingCert, setGeneratingCert] = React.useState(false);
    const [auditMetrics, setAuditMetrics] = React.useState<any[]>([]);
    const [criticalExceptions, setCriticalExceptions] = React.useState<any[]>([]);
    const [pollinationHealth, setPollinationHealth] = React.useState<PollinationHealthAssessment | null>(null);
    const [checkpoint, setCheckpoint] = React.useState<AuditCheckpoint>('day0_dropoff');
    const [orchardName, setOrchardName] = React.useState('Kibwezi Export Block A');
    const [baselineYield, setBaselineYield] = React.useState(9500);
    const [actualYield, setActualYield] = React.useState(11400);
    const [savedAudits, setSavedAudits] = React.useState<PollinationEpuAuditRecord[]>(() => pollinationEpuService.listLocalAudits());
    const [savedSwaps, setSavedSwaps] = React.useState<PollinationSlaSwapRecord[]>(() => pollinationEpuService.listLocalSwaps());
    const [savedYields, setSavedYields] = React.useState<PollinationYieldProofRecord[]>(() => pollinationEpuService.listLocalYieldProofs());
    const [loading, setLoading] = React.useState(true);
    const [isOffline, setIsOffline] = React.useState(false);

    const LS_KEY = "beeyield_healthy_hive_cache_v1";

    const readCache = React.useCallback(() => {
        try {
            const raw = localStorage.getItem(LS_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch { return null; }
    }, []);

    const writeCache = React.useCallback((data: any) => {
        try {
            localStorage.setItem(LS_KEY, JSON.stringify(data));
        } catch { /* ignore */ }
    }, []);

    React.useEffect(() => {
        const loadAuditData = async () => {
            setLoading(true);
            setIsOffline(false);
            try {
                const [readings, tasks, visionHistory] = await Promise.all([
                    beeyieldService.getAcousticReadings(undefined, 7),
                    beeyieldService.getTasks(),
                    imageAnalysisService.getHistory({ limit: 5 }).catch(() => null),
                ]);

                // Map metrics strictly from real readings — zero fabricated defaults
                const hasReadings = readings.length > 0;
                const avgHealth = hasReadings
                    ? Math.round(readings.reduce((sum, r) => sum + (Number(r.health_index) || 0), 0) / readings.length)
                    : 0;
                const tempReadings = readings.filter((r) => typeof r.temperature === 'number');
                const avgTemp = tempReadings.length
                    ? tempReadings.reduce((sum, r) => sum + Number(r.temperature), 0) / tempReadings.length
                    : null;

                const visionItems = visionHistory?.items ?? [];
                const hasVision = visionItems.length > 0;
                const latestVisionScore = hasVision ? Number(visionItems[0].health_score ?? 80) : null;

                const epuAssessment = evaluateColonyPollinationHealth({
                    sound: {
                        available: hasReadings,
                        healthIndex: hasReadings ? avgHealth : null,
                    },
                    vision: {
                        available: hasVision,
                        varroaIlePct: latestVisionScore != null && latestVisionScore < 65 ? 3.2 : 0.0,
                    },
                    entrance: {
                        available: false,
                    },
                    iot: {
                        available: avgTemp != null,
                        broodTempC: avgTemp,
                    },
                });
                setPollinationHealth(epuAssessment);

                const metrics = [
                    {
                        label: 'Colony Strength',
                        value: hasReadings ? String(avgHealth) : '—',
                        unit: hasReadings ? 'Index' : '',
                        status: hasReadings ? (avgHealth >= 75 ? 'Optimal' : 'Monitor') : 'No Data',
                        method: 'Sensor Sweep',
                        detail: hasReadings ? 'Computed from your recorded hive readings.' : 'Pair a sensor or log an acoustic audit to populate.',
                        score: avgHealth,
                    },
                    {
                        label: 'Brood Stability',
                        value: avgTemp != null ? avgTemp.toFixed(1) : '—',
                        unit: avgTemp != null ? '°C' : '',
                        status: avgTemp != null ? (avgTemp >= 33 && avgTemp <= 36.5 ? 'Stable' : 'Alert') : 'No Data',
                        method: 'Thermal Scan',
                        detail: avgTemp != null ? 'Average brood-nest temperature from connected sensors.' : 'No brood temperature sensors connected yet.',
                        score: avgTemp != null ? (avgTemp >= 33 && avgTemp <= 36.5 ? 95 : 60) : 0,
                    },
                    {
                        label: 'Recorded Readings',
                        value: String(readings.length),
                        unit: 'logs',
                        status: hasReadings ? 'Active' : 'Empty',
                        method: 'Pulse Check',
                        detail: 'Verified telemetry and acoustic entries in the last 7 days.',
                        score: hasReadings ? 100 : 0,
                    },
                ];

                const exceptions = (tasks || [])
                    .filter(t => !t.is_completed && (t.priority === 'High' || t.priority === 'high'))
                    .map(t => ({ title: t.title, detail: t.description || 'No extra detail provided.', action: 'View Task' }))
                    .slice(0, 2);

                if (exceptions.length === 0) {
                    exceptions.push({ title: 'No Critical Alerts', detail: 'The audit system found no urgent issues in your apiaries.', action: 'Status OK' } as any);
                }

                setAuditMetrics(metrics);
                setCriticalExceptions(exceptions);
                writeCache({ metrics, exceptions, timestamp: Date.now() });

            } catch (err) {
                console.error("Failed to load audit data", err);
                const cached = readCache();
                if (cached) {
                    setAuditMetrics(cached.metrics);
                    setCriticalExceptions(cached.exceptions);
                    setIsOffline(true);
                    toast.info("Offline: Showing last audit summary");
                }
            } finally {
                setLoading(false);
            }
        };
        loadAuditData();
    }, [readCache, writeCache]);

    const handleDownloadCert = async () => {
        if (generatingCert) return;
        setGeneratingCert(true);
        const tid = toast.loading('Generating production certificate…');
        try {
            const { data, error } = await beeyieldService.generateReport({
                report_type: 'audit',
                parameters: {
                    scope_days: 90,
                    sections: ['overview', 'apiaries', 'hives', 'inspections'],
                },
                file_format: 'PDF',
            } as any);
            if (error || !data?.id) throw error || new Error('Report job could not be created');

            const status = await beeyieldService.waitForReport(String(data.id), { timeoutMs: 90_000 });
            if (status?.file_url) window.open(status.file_url, '_blank');
            toast.success('Certificate ready', { id: tid });
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Certificate generation failed', { id: tid });
        } finally {
            setGeneratingCert(false);
        }
    };

    if (loading && !isOffline) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
                <Activity className="w-8 h-8 animate-spin text-[#1B9157]" />
                <span className="text-sm font-semibold text-muted-foreground">Compiling audit summary…</span>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className={glass.page}
        >
            <PageHeader
                icon={ShieldCheck}
                label="Compliance"
                title={<>Production <span className="text-[#1B9157]">Audit</span></>}
                subtitle="Health & production transparency certification and welfare assessment."
                color="text-[#1B9157]"
                bg="bg-emerald-50 dark:bg-emerald-500/15"
                borderColor="border-emerald-200 dark:border-emerald-500/30"
                actions={
                    <button
                        id="download-cert-btn"
                        onClick={handleDownloadCert}
                        disabled={generatingCert}
                        className={cn(glass.btnPrimary, "h-10 min-w-[200px] shadow-sm")}
                        aria-label="Download Health Certificate"
                    >
                        {generatingCert ? (
                            <>
                                <Activity className="w-4 h-4 mr-2 animate-spin" />
                                Generating...
                            </>
                        ) : (
                            <>
                                <Download className="w-4 h-4 mr-2" />
                                Download Certificate
                            </>
                        )}
                    </button>
                }
            />

            {isOffline && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between shadow-sm mb-6">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center">
                            <Info className="w-4 h-4 text-amber-600" />
                        </div>
                        <p className="text-sm font-semibold text-amber-700">Offline mode: Displaying last known audit status.</p>
                    </div>
                </div>
            )}

            {/* Audit Metrics */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 relative z-10">
                {auditMetrics.map((metric, i) => (
                    <motion.div
                        key={i}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.1 }}
                        className={cn(glass.section, "p-6 flex flex-col group bg-white dark:bg-card rounded-2xl")}
                    >
                        <div className="flex items-center justify-between mb-5">
                            <span className="text-xs font-bold text-muted-foreground">{metric.label}</span>
                            <CheckCircle2 className="w-4 h-4 text-[#1B9157]" />
                        </div>

                        <div className="flex items-baseline gap-1 mb-2">
                            <span className="text-4xl font-bold text-foreground tabular-nums tracking-tighter">{metric.value}</span>
                            <span className="text-sm font-bold text-muted-foreground">{metric.unit}</span>
                        </div>

                        <div className="flex items-center gap-2 mb-4">
                            <Activity className="w-3 h-3 text-[#1B9157]" />
                            <span className="text-xs font-bold text-[#1B9157]">{metric.method}</span>
                        </div>

                        <p className="text-xs text-muted-foreground leading-relaxed flex-1 border-l-2 border-[#1B9157]/30 pl-3">
                            {metric.detail}
                        </p>

                        <div className="mt-5 pt-4 border-t border-border/70 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-muted-foreground">Score</span>
                            <div className="flex items-center gap-3">
                                <div className="h-1.5 w-16 bg-neutral-100 dark:bg-muted rounded-full overflow-hidden">
                                    <div className="h-full bg-[#1B9157] rounded-full transition-all" style={{ width: `${metric.score}%` }} />
                                </div>
                                <span className="text-sm font-bold text-foreground tabular-nums">{Math.round(metric.score)}</span>
                            </div>
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Bee-Health -> Effective Pollination Units (EPU) Bridge */}
            {pollinationHealth && (
                <div className={cn(glass.section, "p-6 bg-white mt-8 space-y-5 relative z-10")}>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B9157]">
                                Live Health → Pollination EPU Bridge
                            </p>
                            <h3 className="text-lg font-bold text-foreground">
                                {pollinationHealth.grade}
                            </h3>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-right">
                                <p className="text-[10px] font-bold uppercase text-amber-800">Effective Pollination Units</p>
                                <p className="text-xl font-black font-mono text-amber-900">
                                    {pollinationHealth.multipliers.epuPerHive.toFixed(2)} EPU ({pollinationHealth.multipliers.epuEfficiencyPct}%)
                                </p>
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-right">
                                <p className="text-[10px] font-bold uppercase text-slate-500">4-Modality Audit</p>
                                <p className="text-xl font-black font-mono text-slate-900">
                                    {pollinationHealth.auditCompletenessPct}%
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        {[
                            { k: 'Brood / Queen (M_brood)', v: pollinationHealth.multipliers.mBrood },
                            { k: 'Disease / Varroa (M_disease)', v: pollinationHealth.multipliers.mDisease },
                            { k: 'Climate / Heat (M_climate)', v: pollinationHealth.multipliers.mClimate },
                            { k: 'Traffic / Swarm (M_traffic)', v: pollinationHealth.multipliers.mTraffic },
                        ].map((m) => (
                            <div key={m.k} className="rounded-xl border border-border/70 bg-muted/20 p-3">
                                <p className="text-[11px] text-muted-foreground">{m.k}</p>
                                <p className="mt-1 text-lg font-bold font-mono text-foreground">{m.v.toFixed(2)}×</p>
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-bold text-muted-foreground">Active Modalities:</span>
                        {pollinationHealth.activeModalities.length > 0 ? (
                            pollinationHealth.activeModalities.map((mod) => (
                                <span key={mod} className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-800">
                                    {mod}
                                </span>
                            ))
                        ) : (
                            <span className="text-muted-foreground italic">No live sensor/AI audits recorded yet</span>
                        )}
                        {pollinationHealth.missingModalities.map((mod) => (
                            <span key={mod} className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-medium text-slate-500">
                                + Add {mod}
                            </span>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-1.5">
                            <p className="font-bold text-emerald-900">Grower Pollination SLA Advisory</p>
                            {pollinationHealth.growerActions.map((a, idx) => (
                                <p key={idx} className="text-emerald-800">• {a}</p>
                            ))}
                            <p className="text-[11px] text-emerald-700 pt-1 font-medium">
                                Spray Window: {pollinationHealth.spraySafeWindowAdvisory}
                            </p>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-1.5">
                            <p className="font-bold text-amber-900">Beekeeper Clinical Action</p>
                            {pollinationHealth.beekeeperActions.map((a, idx) => (
                                <p key={idx} className="text-amber-900/90">• {a}</p>
                            ))}
                            <div className="flex flex-wrap gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => onTabChange('sound-analysis')}
                                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                                >
                                    Run BeeSound
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('beevision')}
                                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                                >
                                    Run BeeVision / BeeTrack
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onTabChange('precision-pollination')}
                                    className="rounded-lg bg-[#1B9157] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#157a48]"
                                >
                                    Open Pollination Planner
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* 3-Checkpoint EPU Audit, 24h SLA Swap & Post-Harvest Yield-Lift Proof (+5% to +30%) */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-border/60 text-xs">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                            <p className="font-bold text-slate-900">1. Log 3-Checkpoint Pollination Audit (Auto 24h SLA Swap)</p>
                            <div className="flex flex-wrap gap-2">
                                <input
                                    type="text"
                                    value={orchardName}
                                    onChange={(e) => setOrchardName(e.target.value)}
                                    placeholder="Orchard / Block name"
                                    className="flex-1 min-w-[140px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                />
                                <select
                                    value={checkpoint}
                                    onChange={(e) => setCheckpoint(e.target.value as AuditCheckpoint)}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                                >
                                    <option value="day0_dropoff">Day 0 Drop-Off</option>
                                    <option value="day7_midbloom">Day 7 Mid-Bloom</option>
                                    <option value="day14_pullout">Day 14 Pull-Out</option>
                                </select>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const res = await pollinationEpuService.saveCheckpointAudit({
                                            hiveId: 'APIARY-AGGREGATE',
                                            orchardName: orchardName || 'Orchard Block A',
                                            cropId: 'avocado',
                                            checkpoint,
                                            assessment: pollinationHealth,
                                        });
                                        setSavedAudits(pollinationEpuService.listLocalAudits());
                                        if (res.autoSwap) {
                                            setSavedSwaps(pollinationEpuService.listLocalSwaps());
                                            toast.warning(`24h Weak-Hive SLA Swap triggered (${res.autoSwap.trigger_anomaly_code})`);
                                        } else {
                                            toast.success(`Saved ${checkpoint.replace('_', ' ')} EPU audit (${res.audit.epu_efficiency_pct}%)`);
                                        }
                                    }}
                                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
                                >
                                    Save Audit
                                </button>
                            </div>
                            <p className="text-[11px] text-slate-600">
                                Recorded audits: <strong>{savedAudits.length}</strong> · Active 24h SLA swaps: <strong>{savedSwaps.length}</strong>
                            </p>
                        </div>

                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
                            <p className="font-bold text-emerald-950">2. Post-Harvest Verified Yield Lift Proof (Target +5% to +30%)</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <label className="text-[11px] text-emerald-900">
                                    Baseline kg/ha
                                    <input
                                        type="number"
                                        value={baselineYield}
                                        onChange={(e) => setBaselineYield(Number(e.target.value) || 1)}
                                        className="ml-1.5 w-20 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono text-xs"
                                    />
                                </label>
                                <label className="text-[11px] text-emerald-900">
                                    Harvest kg/ha
                                    <input
                                        type="number"
                                        value={actualYield}
                                        onChange={(e) => setActualYield(Number(e.target.value) || 0)}
                                        className="ml-1.5 w-20 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono text-xs"
                                    />
                                </label>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const proof = await pollinationEpuService.saveYieldProof({
                                            orchardName: orchardName || 'Orchard Block A',
                                            cropId: 'avocado',
                                            regionAez: 'east_africa_savannah',
                                            areaHa: 10,
                                            physicalHives: 35,
                                            meanEpuDelivered: pollinationHealth.multipliers.epuPerHive,
                                            baselineYieldKgPerHa: baselineYield,
                                            actualYieldKgPerHa: actualYield,
                                            farmgatePriceUsdPerKg: 0.95,
                                            harvestSeason: new Date().getFullYear().toString(),
                                        });
                                        setSavedYields(pollinationEpuService.listLocalYieldProofs());
                                        toast.success(`Verified Yield Lift: ${proof.verified_yield_lift_pct >= 0 ? '+' : ''}${proof.verified_yield_lift_pct}% ($${proof.revenue_lift_usd.toLocaleString()})`);
                                    }}
                                    className="rounded-lg bg-[#1B9157] px-3 py-1.5 font-bold text-white hover:bg-[#157a48]"
                                >
                                    Record Harvest Proof
                                </button>
                            </div>
                            {savedYields.length > 0 && (
                                <p className="text-[11px] font-mono font-semibold text-emerald-800">
                                    Latest Proof ({savedYields[0].orchard_name}): {savedYields[0].verified_yield_lift_pct >= 0 ? '+' : ''}{savedYields[0].verified_yield_lift_pct}% yield lift (${savedYields[0].revenue_lift_usd.toLocaleString()} USD)
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Critical Exceptions */}
            <div className={cn(glass.section, "p-0 overflow-hidden bg-white mt-12")}>
                <div className="px-5 py-4 border-b border-red-100 flex items-center gap-3 bg-red-50/50">
                    <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center border border-red-200 shadow-sm">
                        <AlertCircle className="w-4 h-4 text-red-500" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-foreground">Maintenance Alerts</h3>
                        <p className="text-[11px] font-bold text-muted-foreground">Live Status Notifications</p>
                    </div>
                </div>

                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {criticalExceptions.map((alert, i) => (
                        <div key={i} className="p-5 rounded-xl border border-red-100 bg-red-50/30 group relative overflow-hidden">
                            <h4 className="text-sm font-bold text-red-600 mb-2">{alert.title}</h4>
                            <p className="text-[11px] text-muted-foreground leading-relaxed mb-4 font-medium">
                                {alert.detail}
                            </p>
                            <button 
                                onClick={() => onTabChange('yard-operations')}
                                className="h-8 px-4 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 transition-colors flex items-center gap-2"
                                aria-label={`Resolve alert: ${alert.title}`}
                            >
                                {alert.action}
                            </button>
                        </div>
                    ))}
                </div>
            </div>

            {/* Certification Footer */}
            <div className={cn(glass.card, "p-8 bg-gradient-to-br from-[#1A1A1A] to-[#2A2A2A] text-white border-transparent relative overflow-hidden group mt-12")}>
                <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-[#F1C40F]/10 rounded-full blur-[120px] -mr-64 -mt-64 pointer-events-none" />

                <div className="flex flex-col md:flex-row items-center gap-10 relative z-10">
                    <div className="w-20 h-20 rounded-2xl bg-[#F1C40F] flex items-center justify-center shrink-0 shadow-[0_0_30px_rgba(241,196,15,0.3)]">
                        <Award className="w-10 h-10 text-foreground" />
                    </div>
                    <div className="flex-1 space-y-4">
                        <div className="space-y-1">
                            <h3 className="text-xl font-bold tracking-tight">Supply Chain <span className="text-[#F1C40F]">Transparency</span></h3>
                            <p className="text-xs font-bold text-[#F1C40F]/60 uppercase tracking-wide">BeeYield Verified · 2026 AUDIT COMPLIANT</p>
                        </div>
                        <p className="text-sm font-medium opacity-80 leading-relaxed pl-6 border-l-2 border-[#F1C40F]/40">
                            Our certificate confirms your operation provides a safe, pesticide-managed, and nutrient-rich environment for bees, meeting global welfare standards.
                        </p>
                        <div className="flex flex-wrap gap-4 pt-2">
                            {['Contract Standards', 'Welfare Verified'].map(tag => (
                                <div key={tag} className="flex items-center gap-2 px-3 py-1.5 bg-muted/ border border-border/ rounded-full">
                                    <CheckCircle2 className="w-3 h-3 text-[#F1C40F]" />
                                    <span className="text-xs font-bold uppercase tracking-wider">{tag}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

export default HealthyHiveIndex;

