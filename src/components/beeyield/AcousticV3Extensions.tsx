import React, { useState } from 'react';
import {
    Radio,
    Thermometer,
    CheckCircle2,
    ClipboardCheck,
    Loader2,
    Sparkles,
    Layers,
    ShieldCheck,
    Download,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabaseBeeYield, supabaseShop } from '@/lib/supabase';
import { enqueueGroundTruthLabel } from '@/lib/bee-sound-offline-queue';
import type { AnalysisResult, HealthState } from '@/lib/bee-sound';
import type { LiveQualityMetrics } from '@/lib/bee-sound-live-coach';
import type {
    AcousticConditioningContext,
    BeeSubspecies,
    EdgeRuntimeStatus,
    HiveBoxType,
    MicPlacement,
} from '@/lib/bee-sound-runtime';
import type { ApiaryCrossHiveDifferential, CebaTriageQuestion } from '@/lib/bee-sound-ceba';

type GroundTruthLabel = HealthState | 'Noise_NonBee';

export const SUBSPECIES_CHOICES: { value: BeeSubspecies; label: string }[] = [
    { value: 'apis_mellifera_scutellata', label: 'A. m. scutellata (East Africa)' },
    { value: 'apis_mellifera_monticola', label: 'A. m. monticola (Highland)' },
    { value: 'apis_mellifera_ligustica', label: 'A. m. ligustica (Italian)' },
    { value: 'apis_mellifera_carnica', label: 'A. m. carnica (Carniolan)' },
    { value: 'unknown', label: 'Mixed / Unspecified' },
];

export const HIVE_BOX_CHOICES: HiveBoxType[] = ['Langstroth', 'Kenyan Top-Bar', 'Log Hive', 'Flow Hive', 'Other'];

export const MIC_CHOICES: { value: MicPlacement; label: string }[] = [
    { value: 'entrance', label: 'Entrance (~10 cm)' },
    { value: 'under_lid', label: 'Under Lid' },
    { value: 'brood_internal', label: 'Internal Brood' },
    { value: 'ambient_1m', label: 'Ambient (~1 m)' },
];

export const AcousticDomainControls: React.FC<{
    subspecies: BeeSubspecies;
    onSubspeciesChange: (v: BeeSubspecies) => void;
    hiveType: HiveBoxType;
    onHiveTypeChange: (v: HiveBoxType) => void;
    micPlacement: MicPlacement;
    onMicPlacementChange: (v: MicPlacement) => void;
    ambientTemp: string;
    onAmbientTempChange: (v: string) => void;
    runtimeStatus: EdgeRuntimeStatus;
}> = ({
    subspecies,
    onSubspeciesChange,
    hiveType,
    onHiveTypeChange,
    micPlacement,
    onMicPlacementChange,
    ambientTemp,
    onAmbientTempChange,
    runtimeStatus,
}) => (
    <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1B9157]" />
                Edge v4 Domain Conditioning &amp; Provenance
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
                Engine: {runtimeStatus.engine} ({runtimeStatus.version})
                {runtimeStatus.lohoBenchmark
                    ? ` · LOHO PR-AUC ${(runtimeStatus.lohoBenchmark.macroPrAuc * 100).toFixed(1)}% · ECE ${runtimeStatus.lohoBenchmark.ece10Bin.toFixed(3)}`
                    : ''}
                {runtimeStatus.beeGateBenchmark
                    ? ` · TBON Gate ${(runtimeStatus.beeGateBenchmark.lohoPrAuc * 100).toFixed(1)}%`
                    : ''}
            </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
                value={subspecies}
                onChange={(e) => onSubspeciesChange(e.target.value as BeeSubspecies)}
                className="h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
                aria-label="Honeybee subspecies"
            >
                {SUBSPECIES_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                ))}
            </select>
            <select
                value={hiveType}
                onChange={(e) => onHiveTypeChange(e.target.value as HiveBoxType)}
                className="h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
                aria-label="Hive box type"
            >
                {HIVE_BOX_CHOICES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                ))}
            </select>
            <select
                value={micPlacement}
                onChange={(e) => onMicPlacementChange(e.target.value as MicPlacement)}
                className="h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
                aria-label="Microphone placement"
            >
                {MIC_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                ))}
            </select>
            <div className="relative">
                <Thermometer className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={ambientTemp}
                    onChange={(e) => onAmbientTempChange(e.target.value)}
                    placeholder="Temp °C"
                    aria-label="Ambient temperature Celsius"
                    className="w-full h-9 rounded-lg border border-border bg-background pl-7 pr-2 text-xs font-medium text-foreground"
                />
            </div>
        </div>
    </div>
);

export const LiveQualityCoachStrip: React.FC<{ metrics: LiveQualityMetrics | null }> = ({ metrics }) => {
    if (!metrics) return null;
    const tone =
        metrics.status === 'good'
            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
            : metrics.status === 'fair'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : 'border-red-500/35 bg-red-500/10 text-red-900 dark:text-red-200';
    return (
        <div className={`rounded-xl border p-3 text-xs space-y-1.5 ${tone}`}>
            <div className="flex items-center justify-between font-bold">
                <span className="flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    Live Quality Coach: {metrics.coachTip}
                </span>
                <span className="font-mono text-[11px] uppercase">
                    SNR {metrics.snrDb} dB · Bee {Math.round(metrics.beeBandLock * 100)}% · Clip {(metrics.clippingRatio * 100).toFixed(1)}%
                    {metrics.windWarning ? ` · Wind ${metrics.windRatio}x` : ''}
                </span>
            </div>
        </div>
    );
};

export const CebaTriageChecklistStrip: React.FC<{
    questions: CebaTriageQuestion[];
    answers: Record<string, string>;
    onAnswer: (id: string, ans: string) => void;
    crossHive: ApiaryCrossHiveDifferential | null;
    onAskCeba: () => void;
    loading: boolean;
}> = ({ questions, answers, onAnswer, crossHive, onAskCeba, loading }) => (
    <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#1B9157]" />
                    Ceba AI Multi-Modal Field Triage
                </p>
                {crossHive && (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Layers className="w-3 h-3 text-[#1B9157]" />
                        {crossHive.summary}
                    </p>
                )}
            </div>
            <button
                type="button"
                onClick={onAskCeba}
                disabled={loading}
                className="px-3 py-1.5 rounded-lg bg-[#1B9157] hover:bg-[#1B9157]/90 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {loading ? 'Analyzing...' : 'Analyze with Ceba AI'}
            </button>
        </div>

        <div className="space-y-2">
            {questions.map((q) => (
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
                                onClick={() => onAnswer(q.id, ans)}
                                className={`px-2.5 py-1 rounded-md border text-[11px] font-bold transition-colors ${
                                    answers[q.id] === ans
                                        ? 'bg-[#1B9157] text-white border-[#1B9157]'
                                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {ans}
                            </button>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    </div>
);

export const GroundTruthVerificationCard: React.FC<{
    analysis: AnalysisResult;
    hiveLabel: string;
    hiveId?: string | null;
    apiaryId?: string | null;
    soundAnalysisId?: string | null;
    conditioning: AcousticConditioningContext;
    runtimeStatus: EdgeRuntimeStatus;
    userId?: string | null;
}> = ({
    analysis,
    hiveLabel,
    hiveId,
    apiaryId,
    soundAnalysisId,
    conditioning,
    runtimeStatus,
    userId,
}) => {
    const sb = supabaseBeeYield || supabaseShop;
    const [verifiedLabel, setVerifiedLabel] = useState<GroundTruthLabel>(
        analysis.health.inconclusive ? 'Noise_NonBee' : analysis.health.state,
    );
    const [queenSeen, setQueenSeen] = useState<boolean | null>(null);
    const [eggsSeen, setEggsSeen] = useState<boolean | null>(null);
    const [swarmCellsSeen, setSwarmCellsSeen] = useState<boolean | null>(null);
    const [pestsSeen, setPestsSeen] = useState<boolean | null>(null);
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    const handleSave = async () => {
        if (!analysis.meanModelVector) return;
        setSaving(true);
        try {
            const payload = {
                sound_analysis_id: soundAnalysisId || null,
                hive_id: hiveId || null,
                apiary_id: apiaryId || null,
                hive_code: hiveLabel || 'HIVE',
                predicted_state: analysis.health.inconclusive ? 'Inconclusive' : analysis.health.state,
                predicted_confidence: analysis.health.confidence,
                verified_label: verifiedLabel,
                queen_seen: queenSeen,
                eggs_seen: eggsSeen,
                swarm_cells_seen: swarmCellsSeen,
                pests_or_robbing_seen: pestsSeen,
                hive_type: conditioning.hiveType || 'Langstroth',
                subspecies: conditioning.subspecies || 'apis_mellifera_scutellata',
                mic_placement: conditioning.micPlacement || 'entrance',
                ambient_temp_c: conditioning.ambientTempC ?? null,
                snr_db: analysis.quality.snrDb,
                feature_vector: analysis.meanModelVector,
                osbh_ratio: analysis.osbh.ratio,
                fundamental_hz: analysis.aggregate.fundamentalHz,
                model_version: runtimeStatus.version,
                triage_notes: notes.trim() || null,
                consent_for_training: true,
            };

            let ok = false;
            if (sb) {
                try {
                    const { data: sData } = await sb.auth.getSession();
                    const token = sData?.session?.access_token;
                    if (token) {
                        const res = await fetch('/api/v1/acoustic/ground-truth', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify(payload),
                        });
                        if (res.ok) ok = true;
                    }
                } catch {
                    // Fallback to direct Supabase insert
                }

                if (!ok && userId) {
                    const { error } = await (sb as any)
                        .from('acoustic_ground_truth_labels')
                        .insert({ ...payload, user_id: userId });
                    if (!error) ok = true;
                }
            }

            if (ok) {
                setSaved(true);
                toast.success('Verified physical finding saved for LOHO model retraining!');
            } else if (userId) {
                await enqueueGroundTruthLabel(userId, soundAnalysisId || `local_${Date.now()}`, payload);
                setSaved(true);
                toast.info('Offline: verification label queued locally and will auto-sync when online.');
            } else {
                toast.error('Sign in to save verification labels.');
            }
        } finally {
            setSaving(false);
        }
    };

    const handleExportScientificReport = () => {
        const md = [
            `# BeeYield BeeSound — Scientific Acoustic Field Report`,
            `- **Hive:** ${hiveLabel}`,
            `- **Timestamp:** ${new Date().toISOString()}`,
            `- **Engine:** ${runtimeStatus.engine} (${runtimeStatus.version})`,
            runtimeStatus.lohoBenchmark
                ? `- **Hive-Disjoint LOHO Benchmark:** Macro-F1 ${(runtimeStatus.lohoBenchmark.macroF1 * 100).toFixed(1)}%, PR-AUC ${(runtimeStatus.lohoBenchmark.macroPrAuc * 100).toFixed(1)}%, ECE ${runtimeStatus.lohoBenchmark.ece10Bin.toFixed(3)} (${runtimeStatus.lohoBenchmark.windowCount.toLocaleString()} windows across ${runtimeStatus.lohoBenchmark.hiveCount} hives)`
                : null,
            runtimeStatus.beeGateBenchmark
                ? `- **TBON Bee/Non-Bee Gate:** PR-AUC ${(runtimeStatus.beeGateBenchmark.lohoPrAuc * 100).toFixed(1)}% (${runtimeStatus.beeGateBenchmark.clipCount.toLocaleString()} clips)`
                : null,
            `- **Context:** ${conditioning.hiveType || 'Langstroth'} · *${conditioning.subspecies || 'apis_mellifera_scutellata'}* · Mic: ${conditioning.micPlacement || 'entrance'}${typeof conditioning.ambientTempC === 'number' ? ` · ${conditioning.ambientTempC}°C` : ''}`,
            ``,
            `## Quantitative Biomarkers`,
            `| Biomarker | Measured | Reference / Threshold |`,
            `|---|---|---|`,
            `| Predicted State | **${analysis.health.inconclusive ? 'Inconclusive' : analysis.health.state}** (${Math.round(analysis.health.confidence * 100)}%) | Calibrated probability |`,
            `| Fundamental Wingbeat (f0) | ${analysis.aggregate.fundamentalHz} ± ${analysis.aggregate.fundamentalIqrHz} Hz | 180–285 Hz (*A. m. scutellata*) |`,
            `| Harmonic-to-Noise Ratio (HNR) | ${analysis.aggregate.hnrDb} dB | >= 6.0 dB |`,
            `| OSBH 500/250 Hz Ratio | ${analysis.osbh.ratio} | >= 0.60 queen-missing alert |`,
            `| Queen Piping | ${analysis.piping.detected ? `${analysis.piping.tootingEvents} tooting / ${analysis.piping.quackingEvents} quacking` : 'None'} | 320–550 Hz / 200–355 Hz |`,
            `| Defensive Hissing | ${analysis.hissing.detected ? `${analysis.hissing.events} bursts` : 'None'} | 1.5–8 kHz broadband |`,
            `| Signal Quality | ${analysis.quality.qualityGrade} (SNR ${analysis.quality.snrDb} dB, clipping ${(analysis.quality.clippingRatio * 100).toFixed(1)}%) | SNR >= 4 dB |`,
            ``,
            `## Peer-Reviewed References`,
            `- Michelsen et al. (1986) — Queen piping harmonic structure in *Apis mellifera*.`,
            `- Ferrari et al. (2008, *Comput. Electron. Agric.*) — Swarming acoustic frequency shifts.`,
            `- Nolasco et al. (2019, *IEEE/ACM TASLP* — NU-Hive) & Terenzi et al. (2020, *Ecol. Inform.* — OSBH).`,
            `- Hepburn & Radloff (1998) — *Apis mellifera scutellata* bioacoustics & swarming ecology.`,
            `- Dietemann et al. (2013, *COLOSS BEEBOOK*) — Physical brood & Varroa verification standards.`,
        ]
            .filter((line) => line !== null)
            .join('\n');

        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `beeyield-beesound-${hiveLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.md`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Scientific acoustic report downloaded (.md)');
    };

    const osbhAlert = analysis.osbh.ratio >= 0.6;
    const hnrGood = analysis.aggregate.hnrDb >= 6;
    const f0InRange = analysis.aggregate.fundamentalHz >= 180 && analysis.aggregate.fundamentalHz <= 285;

    return (
        <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3.5">
            {/* Live Peer-Reviewed Acoustic Biomarker & Evidence-Tier Panel */}
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#1B9157]" />
                        Peer-Reviewed Acoustic Biomarkers &amp; Evidence Tiers
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">
                        Tier A: Acoustics · Tier B: Confounders · Tier C: Physical Check
                    </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className={`rounded-lg border px-2.5 py-1.5 ${osbhAlert ? 'border-amber-500/40 bg-amber-500/10' : 'border-emerald-500/30 bg-emerald-500/5'}`}>
                        <div className="text-[10px] text-muted-foreground font-semibold">OSBH 500/250 Hz</div>
                        <div className="font-mono font-extrabold text-foreground">{analysis.osbh.ratio}</div>
                        <div className="text-[9px] text-muted-foreground">{osbhAlert ? '≥0.60 queen-missing' : '<0.60 normal'}</div>
                    </div>
                    <div className={`rounded-lg border px-2.5 py-1.5 ${f0InRange ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/10'}`}>
                        <div className="text-[10px] text-muted-foreground font-semibold">Wingbeat f0</div>
                        <div className="font-mono font-extrabold text-foreground">{analysis.aggregate.fundamentalHz} Hz</div>
                        <div className="text-[9px] text-muted-foreground">Ref 180–285 Hz</div>
                    </div>
                    <div className={`rounded-lg border px-2.5 py-1.5 ${hnrGood ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/10'}`}>
                        <div className="text-[10px] text-muted-foreground font-semibold">Harmonicity (HNR)</div>
                        <div className="font-mono font-extrabold text-foreground">{analysis.aggregate.hnrDb} dB</div>
                        <div className="text-[9px] text-muted-foreground">{hnrGood ? '≥6 dB clear lock' : 'Noisy / broadband'}</div>
                    </div>
                    <div className={`rounded-lg border px-2.5 py-1.5 ${analysis.piping.detected || analysis.hissing.detected ? 'border-amber-500/40 bg-amber-500/10' : 'border-border/70 bg-background/60'}`}>
                        <div className="text-[10px] text-muted-foreground font-semibold">Piping / Hissing</div>
                        <div className="font-mono font-extrabold text-foreground">
                            {analysis.piping.detected ? `${analysis.piping.tootingEvents}T/${analysis.piping.quackingEvents}Q` : '0'} · {analysis.hissing.events}H
                        </div>
                        <div className="text-[9px] text-muted-foreground">Michelsen 1986 SED</div>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#1B9157]" />
                    <div>
                        <h4 className="text-xs font-bold text-foreground">
                            Verify Physical Finding (Active Learning Loop)
                        </h4>
                        <p className="text-[11px] text-muted-foreground">
                            Label what you observed in the brood frames to calibrate future East African LOHO accuracy.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleExportScientificReport}
                    className="h-8 px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                    title="Download Markdown scientific acoustic report"
                >
                    <Download className="w-3.5 h-3.5" />
                    Export Report (.md)
                </button>
            </div>

            {saved ? (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#1B9157] shrink-0" />
                    Ground-truth label ({verifiedLabel}) saved with this clip&apos;s 13-D acoustic feature vector.
                </div>
            ) : (
                <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                        {(['Healthy', 'Queenless', 'Swarming', 'Stressed', 'Noise_NonBee'] as GroundTruthLabel[]).map((lbl) => (
                            <button
                                key={lbl}
                                type="button"
                                onClick={() => setVerifiedLabel(lbl)}
                                className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                                    verifiedLabel === lbl
                                        ? 'bg-[#1B9157] text-white border-[#1B9157]'
                                        : 'bg-muted/30 border-border text-foreground hover:bg-muted/60'
                                }`}
                            >
                                {lbl === 'Noise_NonBee' ? 'Noise / Non-Bee' : lbl}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                        {[
                            { label: 'Queen seen', val: queenSeen, set: setQueenSeen },
                            { label: 'Day-old eggs', val: eggsSeen, set: setEggsSeen },
                            { label: 'Swarm cells', val: swarmCellsSeen, set: setSwarmCellsSeen },
                            { label: 'Pests / robbing', val: pestsSeen, set: setPestsSeen },
                        ].map((it) => (
                            <button
                                key={it.label}
                                type="button"
                                onClick={() => it.set(it.val === true ? false : true)}
                                className={`px-2.5 py-1 rounded-lg border font-semibold ${
                                    it.val === true
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
                                        : 'bg-background border-border text-muted-foreground'
                                }`}
                            >
                                {it.val === true ? '✓ ' : ''}{it.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Optional physical inspection notes..."
                            className="flex-1 h-9 rounded-lg border border-border bg-background px-3 text-xs"
                        />
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="h-9 px-3.5 rounded-lg bg-[#1B9157] hover:bg-[#1B9157]/90 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                        >
                            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            Save Verified Ground Truth
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
