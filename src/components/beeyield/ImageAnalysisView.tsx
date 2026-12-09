import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
    Camera, Info, Trash2, Activity, Bot,
    Search, Clock, ChevronRight, ShieldAlert, CheckCircle2, ClipboardList
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { imageAnalysisService, type BeeHealthModelStatus } from '@/services/imageAnalysisService';
import { glass } from './GlassTheme';
import { RefreshCw } from 'lucide-react';
import { BeeYieldCard, BeeYieldPageHeader, BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';

interface ImageAnalysisViewProps {
    onTabChange: (tab: string) => void;
}

interface DetectionRecord {
    id: number;
    confidence: number; // 0..1
    health: string;
    label: string;
    bbox: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
}

const ImageAnalysisView: React.FC<ImageAnalysisViewProps> = ({ onTabChange }) => {
    const [selectedImage, setSelectedImage] = React.useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
    const [isAnalyzing, setIsAnalyzing] = React.useState(false);
    const [results, setResults] = React.useState<any>(null);
    const [isDragging, setIsDragging] = React.useState(false);
    const [confidenceThreshold, setConfidenceThreshold] = React.useState([40]);
    const [overlapThreshold, setOverlapThreshold] = React.useState([50]);
    const [displayMode, setDisplayMode] = React.useState("Label + confidence");
    const [error, setError] = React.useState<string | null>(null);
    const [realtimeCount, setRealtimeCount] = React.useState(0);
    const [recentDetections, setRecentDetections] = React.useState<any[]>([]);
    const [beeHealthStatus, setBeeHealthStatus] = React.useState<BeeHealthModelStatus | null>(null);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    React.useEffect(() => {
        loadHistory();
        imageAnalysisService.getBeeHealthModelStatus().then(setBeeHealthStatus);
    }, []);

    const loadHistory = async () => {
        const history = await imageAnalysisService.listAnalyses({ limit: 5, offset: 0 });
        setRecentDetections(history.items || []);
    };

    const handleFile = (file: File) => {
        if (file && file.type.startsWith('image/')) {
            setSelectedImage(file);
            setPreviewUrl(URL.createObjectURL(file));
            setError(null);
            setResults(null);
            toast.success("Image uploaded successfully");
            handleStartAnalysis(file);
        } else {
            toast.error("Please upload a valid image file");
        }
    };

    const clearImage = () => {
        setSelectedImage(null);
        setPreviewUrl(null);
        setResults(null);
        setError(null);
    };

    const handleStartAnalysis = async (fileOverride?: File) => {
        const targetFile = fileOverride || selectedImage;
        if (!targetFile) return;

        setIsAnalyzing(true);
        setResults(null);
        setError(null);
        setRealtimeCount(0);

        try {
            const formData = new FormData();
            formData.append('image', targetFile);

            const result = await imageAnalysisService.analyzeImage(formData, {
                confidence: confidenceThreshold[0] / 100,
                overlap: overlapThreshold[0] / 100,
                analysis_type: 'full'
            });

            if (result.success) {
                setResults({
                    ...result.results,
                    beesCounted: result.results.bee_count,
                    overallConfidence: Math.round(result.results.confidence * 100),
                    annotatedImageUrl: result.annotated_image_url
                });

                // Show the annotated image if available
                if (result.annotated_image_url) {
                    setPreviewUrl(result.annotated_image_url);
                }

                toast.success("Analysis complete", {
                    description: `${result.results.bee_count} bees identified and status verified.`
                });

                loadHistory();
            } else {
                throw new Error("Analysis failed on server");
            }
        } catch (err) {
            console.error("Analysis Error:", err);
            setError("Analysis Failed");
            const errMsg = err instanceof Error ? err.message : "Could not complete image analysis.";
            toast.error("Analysis Error", {
                description: errMsg,
                duration: 8000
            });
        } finally {
            setIsAnalyzing(false);
        }
    };

    const instructions = [
        { label: 'Upload a photo', description: 'Use a clear, well-lit image of the hive/frames.' },
        { label: 'Run analysis', description: 'We’ll look for patterns that may indicate pests or stress.' },
        { label: 'Check confidence', description: 'Higher confidence usually means a clearer image.' },
        { label: 'Avoid duplicates', description: 'We try not to count the same thing twice.' },
        { label: 'Review highlights', description: 'Focus on the marked areas in the image.' },
        { label: 'Health check', description: 'This is a guide—not a medical diagnosis.' },
        { label: 'Record results', description: 'Save notes so you can compare over time.' },
        { label: 'Clear history', description: 'Remove old uploads from this session if needed.' },
    ];

    return (
        <BeeYieldPageShell>
            {/* Page Header */}
            <BeeYieldPageHeader
                icon={Camera}
                label="Photo analysis"
                title="Photo analysis"
                subtitle="Upload a photo and we’ll help spot pests or stress signals."
                actions={
                    <div className={cn(glass.badge, "px-3 py-1.5 border-border/ bg-[#F4D03F]/5 text-[#F4D03F]")}>
                        {beeHealthStatus?.onnx_deployed
                            ? `BeeHealthAI v${beeHealthStatus.package_version} ONNX`
                            : 'BeeHealthAI v2.0 Screening'}
                    </div>
                }
            />

            {/* Instruction Card */}
            <BeeYieldCard className="mb-8">
                <div className="flex items-center gap-3 mb-6 border-b border-border/ pb-4">
                    <div className="w-8 h-8 bg-[#F4D03F]/10 rounded-lg flex items-center justify-center border border-border/">
                        <Info className="w-4 h-4 text-[#F4D03F]" />
                    </div>
                    <h2 className={glass.sectionTitle}>How it works</h2>
                </div>

                <div className="space-y-6">
                    <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                        <Activity className="w-3 h-3 text-[#F4D03F]/40" />
                            <span>Guide only — not a medical diagnosis</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-x-12 gap-y-6 pt-2">
                        {instructions.map((item, idx) => (
                            <div key={idx} className="flex flex-col gap-1.5 border-l-2 border-border/ pl-4 py-1">
                                <h4 className="text-sm font-semibold text-foreground">{item.label}</h4>
                                <p className={cn(glass.microLabel, "text-muted-foreground/70")}>{item.description}</p>
                            </div>
                        ))}
                    </div>

                    {/* BeeHealthAI v2.0 Scientific Provenance & Lab-vs-Field Limitations */}
                    <div className="mt-4 pt-4 border-t border-border/ space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                                {beeHealthStatus?.onnx_deployed ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                ) : (
                                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                                )}
                                <span>
                                    BeeHealthAI v{beeHealthStatus?.package_version || '2.0.0'} — 6-Class BeeImage Taxonomy
                                </span>
                            </div>
                            <span className={cn(glass.microLabel, "text-muted-foreground")}>
                                {beeHealthStatus?.onnx_deployed
                                    ? `ONNX Active (${beeHealthStatus.onnx_filename || 'beehealth_v2.onnx'} · ${beeHealthStatus.tta_views}-view TTA)`
                                    : beeHealthStatus?.ml_api_configured
                                        ? 'Remote ML Vision API Configured'
                                        : 'Awaiting Trained ONNX Checkpoint (ml/beehealth_ai)'}
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            {(beeHealthStatus?.taxonomy || [
                                { key: 'healthy', display_name: 'Healthy' },
                                { key: 'varroa_small_hive_beetles', display_name: 'Varroa / Small Hive Beetles' },
                                { key: 'ant_problems', display_name: 'Ant Problems' },
                                { key: 'few_varroa_hive_beetles', display_name: 'Few Varroa / Hive Beetles' },
                                { key: 'hive_being_robbed', display_name: 'Hive Being Robbed' },
                                { key: 'missing_queen', display_name: 'Missing Queen' },
                            ]).map((cls) => (
                                <span
                                    key={cls.key}
                                    className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted/60 text-foreground border border-border/60"
                                >
                                    {cls.display_name}
                                </span>
                            ))}
                        </div>

                        {beeHealthStatus?.verified_cv_metrics && Object.keys(beeHealthStatus.verified_cv_metrics).length > 0 && (
                            <div className="flex flex-wrap gap-3 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                                <span className="font-semibold">Verified 5-Fold CV Artifact:</span>
                                {Object.entries(beeHealthStatus.verified_cv_metrics).map(([k, v]) => (
                                    <span key={k} className="font-mono">
                                        {k}: {typeof v === 'number' ? v.toFixed(4) : String(v)}
                                    </span>
                                ))}
                            </div>
                        )}

                        <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                            {beeHealthStatus?.limitations_disclosure ||
                                'Scientific Limitations Disclosure: High cross-validation accuracy on the public BeeImage dataset (controlled photography) does not guarantee equivalent field accuracy across East African Apis mellifera scutellata colonies or varied mobile lighting without local validation. Confirm alerts with physical brood inspection and a 300-bee mite wash.'}
                        </p>
                    </div>
                </div>
            </BeeYieldCard>

            {/* Upload Area */}
            {!previewUrl && (
                <div
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(glass.card, "w-full min-h-[260px] border-dashed border-2 flex flex-col items-center justify-center gap-4 cursor-pointer hover:border-border/ transition-all bg-muted/ shadow-inner p-5")}
                >
                    <input
                        id="bee-image-upload"
                        name="bee-image-upload"
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        accept="image/*"
                        aria-label="Upload bee image"
                        onChange={(e) => e.target.files && handleFile(e.target.files[0])}
                    />
                    <div className="w-16 h-16 rounded-2xl bg-[#F4D03F]/5 flex items-center justify-center border border-border/ group-hover:scale-110 transition-transform">
                        <Camera className="w-8 h-8 text-[#F4D03F]/60" />
                    </div>
                    <div className="text-center space-y-2">
                        <h3 className="text-sm font-semibold text-foreground">Choose a photo</h3>
                        <p className={glass.microLabel}>Click to upload, or drop a file here.</p>
                    </div>
                </div>
            )}

            {/* Results Section */}
            {previewUrl && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-in fade-in duration-500">
                    <div className="lg:col-span-6 space-y-6">
                        <BeeYieldCard className="p-4 relative">
                            <div className="min-h-[300px] flex items-center justify-center bg-muted/ rounded-xl overflow-hidden border border-border/">
                                <img src={previewUrl} alt="Analyzed" className="w-full h-full object-contain max-h-[500px]" />
                                {isAnalyzing && (
                                    <div className="absolute inset-0 bg-muted/ backdrop-blur-sm flex flex-col items-center justify-center z-10">
                                        {realtimeCount > 0 ? (
                                            <>
                                                <div className="text-6xl font-black text-[#F4D03F] drop-shadow-sm">{realtimeCount}</div>
                                                <div className={cn(glass.badge, "mt-2")}>Detected</div>
                                            </>
                                        ) : (
                                            <RefreshCw className="w-8 h-8 text-[#F4D03F] animate-spin" />
                                        )}
                                    </div>
                                )}
                            </div>
                        </BeeYieldCard>

                        <div className="flex justify-start">
                            <button onClick={clearImage} className={cn(glass.btnSecondary, "h-9 px-6 font-semibold text-sm rounded-xl")}>
                                Clear
                            </button>
                        </div>

                        {results && (
                            <BeeYieldCard>
                                <div className="space-y-6">
                                    <div className="flex items-center gap-3 pb-4 border-b border-border/">
                                        <div className="w-8 h-8 bg-[#F4D03F]/10 rounded-lg flex items-center justify-center border border-border/"><Activity className="w-4 h-4 text-[#F4D03F]" /></div>
                                        <h3 className={glass.sectionTitle}>Signal Confidence</h3>
                                    </div>
                                    <div className="flex items-center justify-between gap-6">
                                        <Label className={glass.microLabel}>Spectral Health Index</Label>
                                        <div className="flex-1 h-2 rounded-full bg-muted/ overflow-hidden border border-border/">
                                            <div className="h-full bg-gradient-to-r from-[#F4D03F] to-[#1B9157]" style={{ width: `${results.overallConfidence}%` }} />
                                        </div>
                                        <span className="text-[10px] font-black text-foreground">{results.overallConfidence}%</span>
                                    </div>

                                    {results.health_probabilities && Object.keys(results.health_probabilities).length > 0 && (
                                        <div className="pt-4 border-t border-border/ space-y-2.5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-semibold text-foreground">
                                                    BeeHealthAI 6-Class Distribution
                                                </span>
                                                {results.predicted_health_display_name && (
                                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F4D03F]/15 text-[#F4D03F] border border-[#F4D03F]/30">
                                                        {results.predicted_health_display_name}
                                                    </span>
                                                )}
                                            </div>
                                            {Object.entries(results.health_probabilities as Record<string, number>)
                                                .sort(([, a], [, b]) => Number(b) - Number(a))
                                                .map(([clsKey, prob]) => {
                                                    const pct = Math.round(Math.max(0, Math.min(1, Number(prob))) * 1000) / 10;
                                                    const display =
                                                        beeHealthStatus?.taxonomy?.find((t) => t.key === clsKey)?.display_name ||
                                                        clsKey.replace(/_/g, ' ');
                                                    const isTop = clsKey === results.predicted_health_class;
                                                    return (
                                                        <div key={clsKey} className="space-y-1">
                                                            <div className="flex items-center justify-between text-[11px]">
                                                                <span className={cn("font-medium", isTop ? "text-foreground font-semibold" : "text-muted-foreground")}>
                                                                    {display}
                                                                </span>
                                                                <span className="font-mono tabular-nums text-foreground">{pct.toFixed(1)}%</span>
                                                            </div>
                                                            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                                                <div
                                                                    className={cn(
                                                                        "h-full rounded-full transition-all",
                                                                        clsKey === 'healthy' ? "bg-emerald-500" : isTop ? "bg-amber-500" : "bg-muted-foreground/40"
                                                                    )}
                                                                    style={{ width: `${Math.min(100, pct)}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    )}

                                    {Array.isArray(results.recommendations) && results.recommendations.length > 0 && (
                                        <div className="pt-4 border-t border-border/ space-y-2">
                                            <span className="text-xs font-semibold text-foreground">Recommended Field Actions</span>
                                            <ul className="space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
                                                {results.recommendations.slice(0, 4).map((rec: string, idx: number) => (
                                                    <li key={idx}>{rec}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    <div className="pt-3 border-t border-border/ flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => onTabChange('assistant')}
                                            className={cn(glass.btnPrimary, "h-8 px-3 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5")}
                                        >
                                            <Bot className="w-3.5 h-3.5" />
                                            Triage with Ceba AI
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onTabChange('inspection')}
                                            className={cn(glass.btnSecondary, "h-8 px-3 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5")}
                                        >
                                            <ClipboardList className="w-3.5 h-3.5" />
                                            Log Physical Inspection
                                        </button>
                                    </div>
                                </div>
                            </BeeYieldCard>
                        )}
                    </div>

                    <div className="lg:col-span-6 space-y-6">
                        {isAnalyzing ? (
                            <BeeYieldCard className="h-full flex flex-col justify-center items-center text-center space-y-6 min-h-[400px]">
                                <div className="w-16 h-16 rounded-2xl bg-[#F4D03F]/10 flex items-center justify-center border border-border/">
                                    <Bot className="w-8 h-8 text-[#F4D03F]" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className={glass.sectionTitle}>Processing...</h3>
                                    <p className={glass.microLabel}>
                                        Identifying patterns and detecting health anomalies.
                                    </p>
                                </div>
                                <div className="w-full max-w-[240px] h-1.5 rounded-full bg-muted/ overflow-hidden">
                                    <div className="h-full bg-[#F4D03F] w-1/3 animate-ping" />
                                </div>
                            </BeeYieldCard>
                        ) : error ? (
                            <BeeYieldCard className="h-full flex flex-col justify-center items-center text-center space-y-6 min-h-[400px]">
                                <div className="w-16 h-16 rounded-2xl bg-red-500/5 flex items-center justify-center border border-red-500/10">
                                    <Bot className="w-8 h-8 text-red-500/50" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className={cn(glass.sectionTitle, "text-red-500/60")}>Couldn’t analyze that image</h3>
                                    <p className={cn(glass.microLabel, "max-w-[200px]")}>
                                        The image is unclear or partially blocked. Try a sharper photo with better light.
                                    </p>
                                </div>
                                <button onClick={clearImage} className={cn(glass.btnSecondary, "h-9 px-8 text-sm font-semibold rounded-xl border-red-500/20")}>
                                    Try again
                                </button>
                            </BeeYieldCard>
                        ) : results ? (
                            <BeeYieldCard className="space-y-6">
                                <div className="flex items-center justify-between border-b border-border/ pb-4">
                                    <h3 className={glass.sectionTitle}>Results</h3>
                                    <div className="flex items-center gap-3">
                                        <span className={glass.microLabel}>Total Count</span>
                                        <div className="w-8 h-8 rounded-lg bg-[#F4D03F]/10 text-[#F4D03F] flex items-center justify-center font-bold text-xs border border-border/">
                                            {results.beesCounted}
                                        </div>
                                    </div>
                                </div>

                                    <div className="space-y-6">
                                        <div className="space-y-4">
                                            <div className="flex items-center justify-between">
                                                <Label className={glass.microLabel}>Confidence Threshold</Label>
                                                <span className="text-[10px] font-black text-foreground tabular-nums">{confidenceThreshold}%</span>
                                            </div>
                                            <Slider value={confidenceThreshold} onValueChange={setConfidenceThreshold} max={100} step={1} className="py-2" />
                                        </div>

                                        <div className="space-y-4">
                                            <div className="flex items-center justify-between">
                                                <Label className={glass.microLabel}>Overlap Suppression</Label>
                                                <span className="text-[10px] font-black text-foreground tabular-nums">{overlapThreshold}%</span>
                                            </div>
                                            <Slider value={overlapThreshold} onValueChange={setOverlapThreshold} max={100} step={1} className="py-2" />
                                        </div>

                                        <div className="space-y-2">
                                            <Label className={glass.microLabel}>Display</Label>
                                            <Select value={displayMode} onValueChange={setDisplayMode}>
                                                <SelectTrigger className={cn(glass.select, "h-9 border-border/ bg-muted/ text-[10px] font-black")}>
                                                    <SelectValue placeholder="Select display mode…" />
                                                </SelectTrigger>
                                                <SelectContent className={glass.selectContent}>
                                                    <SelectItem value="Label + confidence" className="text-sm font-semibold">Label + confidence</SelectItem>
                                                    <SelectItem value="Label only" className="text-sm font-semibold">Label only</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                <div className="pt-4 border-t border-border/">
                                    <div className="rounded-xl border border-border/ overflow-hidden bg-muted/ backdrop-blur-sm shadow-sm">
                                        <table className="w-full text-[9px] font-black border-collapse">
                                            <thead>
                                                <tr className="bg-muted/ border-b border-border/ text-muted-foreground">
                                                    <th className="px-3 py-2.5 text-left font-black">#</th>
                                                    <th className="px-3 py-2.5 text-left font-black">Confidence</th>
                                                    <th className="px-3 py-2.5 text-left font-black">Label</th>
                                                    <th className="px-3 py-2.5 text-left font-black">Position</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/20">
                                                {results.detections.slice(0, 6).map((det: DetectionRecord, idx: number) => (
                                                    <tr key={det.id} className="hover:bg-muted/ transition-colors text-foreground">
                                                        <td className="px-3 py-2.5 text-gray-300">{(idx + 1).toString().padStart(2, '0')}</td>
                                                        <td className="px-3 py-2.5 tabular-nums">{Math.round((det.confidence || 0) * 100)}%</td>
                                                        <td className="px-3 py-2.5">
                                                            <span className={cn(
                                                                "px-1.5 py-0.5 rounded bg-[#F4D03F]/10 text-[#F4D03F] border border-border/",
                                                                det.health && det.health.toLowerCase() !== 'healthy' && "bg-red-500/10 text-red-500 border-red-500/10"
                                                            )}>
                                                                {det.health || det.label || 'Unknown'}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2.5 text-muted-foreground/70 font-mono">[{det.bbox?.x ?? 0},{det.bbox?.y ?? 0}]</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </BeeYieldCard>
                        ) : !isAnalyzing && (
                            <div className="space-y-6">
                                <BeeYieldCard className="p-8 flex flex-col justify-center items-center text-center space-y-6 md:min-h-[250px]">
                                    <div className="w-12 h-12 rounded-2xl bg-[#F4D03F]/10 flex items-center justify-center border border-border/">
                                        <Activity className="w-5 h-5 text-[#F4D03F]" />
                                    </div>
                                    <h3 className={glass.sectionTitle}>Scanner Standby</h3>
                                    <button onClick={() => handleStartAnalysis()} className={cn(glass.btnPrimary, "h-10 px-10 text-sm font-semibold rounded-xl w-full max-w-xs")}>
                                        Analyze photo
                                    </button>
                                </BeeYieldCard>

                                {recentDetections.length > 0 && (
                                    <BeeYieldCard>
                                        <div className="flex items-center justify-between mb-4 border-b border-border/ pb-3">
                                            <h3 className={glass.sectionTitle}>
                                                History
                                            </h3>
                                        </div>
                                        <div className="space-y-3">
                                            {recentDetections.slice(0, 3).map((item, i) => (
                                                <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-border/ bg-muted/ hover:bg-muted/ transition-colors">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-lg border border-border/ bg-muted/ overflow-hidden">
                                                            {item.thumbnail_url ? (
                                                                <img src={item.thumbnail_url} alt="Thumbnail" className="w-full h-full object-cover" />
                                                            ) : (
                                                                <div className="w-full h-full bg-black/5" />
                                                            )}
                                                        </div>
                                                        <div>
                                                            <p className="text-sm font-semibold text-foreground">Entry {i + 1}</p>
                                                            <p className={glass.microLabel}>{new Date(item.created_at).toLocaleDateString()}</p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-sm font-semibold text-[#F4D03F]">{item.health_score}% score</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </BeeYieldCard>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </BeeYieldPageShell>
    );
};

export default ImageAnalysisView;

