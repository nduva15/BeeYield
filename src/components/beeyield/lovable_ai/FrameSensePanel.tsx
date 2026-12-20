import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Grid2x2,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  ALL_CELL_CLASSES,
  FRAMESENSE_CELL_META,
  type FrameSenseAnalysis,
  type FrameSenseCellClass,
} from "@/lib/framesense-engine";
import {
  FrameSenseDotOverlay,
  type FrameSenseDot,
  type FrameSenseDotCategory,
  type FrameSenseDotPayload,
  type FrameSenseIssueBox,
} from "./FrameSenseDotOverlay";
import { openPrintablePollinationCertificate } from "@/lib/pollinationCertificate";
import { useBeeYieldWorkspace } from "@/contexts/BeeYieldWorkspaceContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useViewMode } from "@/contexts/ViewModeContext";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import { buildFrameSensePlaybooks } from "@/lib/beekeeper-playbook";
import {
  computeColonyTrend,
  listHiveFrameSenseHistory,
  saveFrameSenseInspection,
} from "@/services/frameSensePersistenceService";

export interface FrameSenseThreePassMeta {
  pipelineMode?: "mode_a" | "mode_b";
  resolutionMode?: "standard" | "hd";
  imageWidth?: number;
  imageHeight?: number;
  visibleCells?: number;
  beeOccludedCells?: number;
  totalFrameCells?: number;
  beeCoveragePct?: number;
  droneBroodPct?: number;
  targetStatus?: Record<string, string>;
  issues?: FrameSenseIssueBox[];
}

export interface FrameSensePanelProps {
  imageUrl: string;
  analysis: FrameSenseAnalysis;
  hiveId?: string;
  hiveType?: "langstroth" | "ktbh" | "log";
  orchardName?: string;
  cropType?: string;
  county?: string;
  locale?: "en" | "sw";
  isEnhancingAi?: boolean;
  onEnhanceWithAi?: () => void;
  onRetake?: () => void;
  /** Optional 3-pass resolution, occlusion, and issue metadata (strictly backward-compatible) */
  threePassMeta?: FrameSenseThreePassMeta;
}

const CELL_CLASS_TO_DOT_CATEGORY: Record<
  FrameSenseCellClass,
  { category: FrameSenseDotCategory; layer: FrameSenseDot["layer"] }
> = {
  capped_worker_brood: { category: "healthy_capped_brood", layer: "brood_health" },
  open_larvae: { category: "healthy_larva", layer: "brood_health" },
  eggs: { category: "egg", layer: "brood_health" },
  drone_brood: { category: "healthy_capped_brood", layer: "brood_health" },
  capped_honey: { category: "nectar_honey_cell", layer: "stores" },
  nectar: { category: "nectar_honey_cell", layer: "stores" },
  bee_bread_pollen: { category: "pollen_cell", layer: "stores" },
  empty_cell: { category: "empty_cell", layer: "stores" },
};

type LayerFocus = "grid" | "comb" | "cells" | "queen" | "bees";

export const FrameSensePanel: React.FC<FrameSensePanelProps> = ({
  imageUrl,
  analysis,
  hiveId = "KIB-001",
  hiveType = "ktbh",
  orchardName,
  cropType,
  county,
  locale,
  isEnhancingAi = false,
  onEnhanceWithAi,
  onRetake,
  threePassMeta,
}) => {
  const workspace = useBeeYieldWorkspace();
  const { language } = useLanguage();
  const { isProView } = useViewMode();
  const effectiveLocale: "en" | "sw" =
    locale ?? ((language || "").toLowerCase().startsWith("sw") ? "sw" : "en");
  const [focus, setFocus] = useState<LayerFocus>("grid");
  const [hiddenClasses, setHiddenClasses] = useState<Set<FrameSenseCellClass>>(new Set());
  const [inspectionMode, setInspectionMode] = useState<"quick" | "complete">("quick");
  const [sessionFrames, setSessionFrames] = useState<FrameSenseAnalysis[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isSavingTimeline, setIsSavingTimeline] = useState<boolean>(false);
  const [showCombLayer, setShowCombLayer] = useState<boolean>(true);
  const [showBeeCentroids, setShowBeeCentroids] = useState<boolean>(true);
  const [showIssuesLayer, setShowIssuesLayer] = useState<boolean>(true);
  const [showTechSpecs, setShowTechSpecs] = useState<boolean>(isProView);

  useEffect(() => {
    setShowTechSpecs(isProView);
  }, [isProView]);

  const actionPlaybooks = useMemo(() => {
    if (Array.isArray(analysis.actionPlaybooks) && analysis.actionPlaybooks.length > 0) {
      return analysis.actionPlaybooks;
    }
    return buildFrameSensePlaybooks(analysis);
  }, [analysis]);

  const handleSaveToTimeline = async () => {
    setIsSavingTimeline(true);
    try {
      const saved = await saveFrameSenseInspection(hiveId, analysis, {
        hiveType,
        inspectionMode,
      });
      const history = await listHiveFrameSenseHistory(hiveId);
      const trend = computeColonyTrend(history);
      setSaveFeedback(
        `${saved.syncedToCloud ? "Saved to Supabase" : "Saved offline"} • ${trend.trendNarrative}`,
      );
    } finally {
      setIsSavingTimeline(false);
    }
  };

  const handlePrintCertificate = () => {
    const resolvedOrchardName =
      orchardName?.trim() ||
      workspace?.selectedApiary?.name?.trim() ||
      "Managed Apiary";
    const resolvedCropType =
      cropType?.trim() ||
      workspace?.selectedApiary?.forage_type?.trim() ||
      "Mixed Agricultural Forage";
    const resolvedCounty =
      county?.trim() ||
      workspace?.selectedApiary?.county?.trim() ||
      workspace?.selectedApiary?.location_name?.trim() ||
      "East Africa";

    openPrintablePollinationCertificate({
      orchardName: resolvedOrchardName,
      cropType: resolvedCropType,
      county: resolvedCounty,
      hiveId,
      hiveType,
      analysis,
    });
  };

  const isSw = effectiveLocale === "sw";

  const toggleClass = (cls: FrameSenseCellClass) => {
    setHiddenClasses((prev) => {
      const next = new Set(prev);
      if (next.has(cls)) next.delete(cls);
      else next.add(cls);
      return next;
    });
  };

  const visibleCells = useMemo(
    () => analysis.cells.filter((c) => !hiddenClasses.has(c.cellClass)),
    [analysis.cells, hiddenClasses],
  );

  const polygonPoints = useMemo(
    () => analysis.combPolygon.map(([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`).join(" "),
    [analysis.combPolygon],
  );

  // Mode A (<1600px) vs Mode B (>=1600px) vs Unverified resolution gate
  const resolutionBadge = useMemo(() => {
    const w =
      typeof threePassMeta?.imageWidth === "number" &&
      Number.isFinite(threePassMeta.imageWidth) &&
      threePassMeta.imageWidth > 0
        ? threePassMeta.imageWidth
        : null;
    const h =
      typeof threePassMeta?.imageHeight === "number" &&
      Number.isFinite(threePassMeta.imageHeight) &&
      threePassMeta.imageHeight > 0
        ? threePassMeta.imageHeight
        : null;
    const maxDim = w !== null || h !== null ? Math.max(w ?? 0, h ?? 0) : null;

    if (
      threePassMeta?.pipelineMode === "mode_a" ||
      (maxDim !== null && maxDim < 1600) ||
      (threePassMeta?.pipelineMode == null && threePassMeta?.resolutionMode === "standard")
    ) {
      return {
        kind: "mode_a" as const,
        label: "Mode A Std (<1600px) • Varroa/Eggs: INSUFFICIENT_RESOLUTION",
        tip: isSw ? "Tuma picha HD (~30 cm)" : "Send HD close-up (~30 cm)",
      };
    }
    if (
      threePassMeta?.pipelineMode === "mode_b" ||
      (maxDim !== null && maxDim >= 1600) ||
      (threePassMeta?.pipelineMode == null && threePassMeta?.resolutionMode === "hd")
    ) {
      return {
        kind: "mode_b" as const,
        label: "Mode B HD • 3-Pass Active",
        tip: null,
      };
    }
    return {
      kind: "unverified" as const,
      label: "Resolution: Unverified",
      tip: null,
    };
  }, [isSw, threePassMeta?.imageHeight, threePassMeta?.imageWidth, threePassMeta?.pipelineMode, threePassMeta?.resolutionMode]);

  // Occlusion-corrected colony metrics strip (strictly real values or "—")
  const occlusionMetrics = useMemo(() => {
    const visibleCellsVal =
      typeof threePassMeta?.visibleCells === "number" &&
      Number.isFinite(threePassMeta.visibleCells)
        ? Math.round(threePassMeta.visibleCells)
        : analysis.totalCells > 0
          ? analysis.totalCells
          : null;

    const totalFrameCellsVal =
      typeof threePassMeta?.totalFrameCells === "number" &&
      Number.isFinite(threePassMeta.totalFrameCells)
        ? Math.round(threePassMeta.totalFrameCells)
        : null;

    const beeOccludedCellsVal =
      typeof threePassMeta?.beeOccludedCells === "number" &&
      Number.isFinite(threePassMeta.beeOccludedCells)
        ? Math.round(threePassMeta.beeOccludedCells)
        : totalFrameCellsVal !== null && visibleCellsVal !== null
          ? Math.max(0, totalFrameCellsVal - visibleCellsVal)
          : null;

    const beeCoveragePctVal =
      typeof threePassMeta?.beeCoveragePct === "number" &&
      Number.isFinite(threePassMeta.beeCoveragePct)
        ? `${threePassMeta.beeCoveragePct.toFixed(1)}%`
        : null;

    const droneBroodRaw =
      typeof threePassMeta?.droneBroodPct === "number" &&
      Number.isFinite(threePassMeta.droneBroodPct)
        ? threePassMeta.droneBroodPct
        : typeof analysis.droneBroodPct === "number" &&
            Number.isFinite(analysis.droneBroodPct)
          ? analysis.droneBroodPct
          : analysis.totalCells > 0 &&
              Number.isFinite(analysis.areaPercentages.drone_brood)
            ? analysis.areaPercentages.drone_brood
            : null;

    return {
      visibleCells: visibleCellsVal !== null ? String(visibleCellsVal) : "—",
      beeOccludedCells: beeOccludedCellsVal !== null ? String(beeOccludedCellsVal) : "—",
      beeCoveragePct: beeCoveragePctVal ?? "—",
      droneBroodPct: droneBroodRaw !== null ? `${droneBroodRaw.toFixed(1)}%` : "—",
    };
  }, [analysis.areaPercentages.drone_brood, analysis.droneBroodPct, analysis.totalCells, threePassMeta]);

  // Build real FrameSenseDotOverlay payload + high-contrast issue/queen boxes
  const overlayIssues = useMemo<FrameSenseIssueBox[]>(() => {
    const list: FrameSenseIssueBox[] = [];
    if (Array.isArray(threePassMeta?.issues)) {
      list.push(...threePassMeta.issues);
    }
    const hasMetaQueenCells = list.some(
      (item) => item.kind === "queen_cell" || item.kind === "queen_cup",
    );
    if (!hasMetaQueenCells) {
      for (const q of analysis.queenCells) {
        list.push({
          label: q.kind === "queen_cell" ? (isSw ? "Seli ya Malkia" : "Queen Cell") : isSw ? "Kikombe cha Malkia" : "Queen Cup",
          x1: q.x1,
          y1: q.y1,
          x2: q.x2,
          y2: q.y2,
          confidence: q.confidence,
          kind: q.kind,
        });
      }
    }
    return list;
  }, [analysis.queenCells, isSw, threePassMeta?.issues]);

  const dotOverlayPayload = useMemo<FrameSenseDotPayload>(() => {
    const imgW =
      typeof threePassMeta?.imageWidth === "number" &&
      Number.isFinite(threePassMeta.imageWidth) &&
      threePassMeta.imageWidth > 0
        ? threePassMeta.imageWidth
        : 1000;
    const imgH =
      typeof threePassMeta?.imageHeight === "number" &&
      Number.isFinite(threePassMeta.imageHeight) &&
      threePassMeta.imageHeight > 0
        ? threePassMeta.imageHeight
        : 1000;

    const dots: FrameSenseDot[] = [];
    const countsByCategory: Record<string, number> = {};
    const addCount = (cat: string) => {
      countsByCategory[cat] = (countsByCategory[cat] ?? 0) + 1;
    };

    visibleCells.forEach((cell, idx) => {
      const mapping = CELL_CLASS_TO_DOT_CATEGORY[cell.cellClass];
      const meta = FRAMESENSE_CELL_META[cell.cellClass];
      addCount(mapping.category);
      dots.push({
        id: `cell-${idx}`,
        layer: mapping.layer,
        category: mapping.category,
        xNorm: cell.x,
        yNorm: cell.y,
        calibratedProb: cell.confidence,
        labelEn: meta.labelEn,
        labelSw: meta.labelSw,
        requiresPhysicalConfirmation: false,
        sourceBox: null,
        subLabel: null,
      });
    });

    analysis.beeBoxes.forEach((box, idx) => {
      const category: FrameSenseDotCategory =
        box.caste === "queen"
          ? "queen_bee"
          : box.caste === "drone"
            ? "drone_bee"
            : "worker_bee";
      const labelEn =
        box.caste === "queen"
          ? "Queen Bee"
          : box.caste === "drone"
            ? "Drone Bee"
            : "Worker Bee";
      const labelSw =
        box.caste === "queen"
          ? "Malkia"
          : box.caste === "drone"
            ? "Nyuki Dume"
            : "Nyuki Mfanyakazi";
      addCount(category);
      dots.push({
        id: `bee-${idx}`,
        layer: "organisms",
        category,
        xNorm: (box.x1 + box.x2) * 0.5,
        yNorm: (box.y1 + box.y2) * 0.5,
        calibratedProb: box.confidence,
        labelEn,
        labelSw,
        requiresPhysicalConfirmation: box.caste === "queen",
        sourceBox: {
          x1: box.x1 * imgW,
          y1: box.y1 * imgH,
          x2: box.x2 * imgW,
          y2: box.y2 * imgH,
        },
        subLabel: null,
      });
    });

    const isModeB = resolutionBadge.kind === "mode_b";
    const healthyBroodCells =
      analysis.cellCounts.capped_worker_brood +
      analysis.cellCounts.open_larvae +
      analysis.cellCounts.eggs;

    return {
      imageWidth: imgW,
      imageHeight: imgH,
      scale: {
        pxPerMm: null,
        method: "uncalibrated",
        canDetectBees: true,
        canDetectMitesAndLesions: isModeB,
        canDetectEggs: isModeB,
        eggParallaxZoneRadiusNorm: 0.3,
        guidance: {
          en: resolutionBadge.kind === "mode_a" ? "Send HD close-up (~30 cm) for varroa and egg detection." : null,
          sw: resolutionBadge.kind === "mode_a" ? "Tuma picha HD (~30 cm) kuona varroa na mayai." : null,
        },
      },
      countsByCategory,
      colonyHealthIndicators: {
        visibleBees: analysis.totalBees,
        queenSpotted: analysis.queenDetected,
        eggsConfirmed: isModeB ? analysis.indicators.eggsPresent : "move_closer_macro_required",
        healthyBroodCells,
        suspectedDiseaseCells: 0,
        verifiedMiteDots: 0,
        broodCellHealthRatio: null,
      },
      suppressedCategories:
        resolutionBadge.kind === "mode_a" ? ["varroa_mite", "egg"] : [],
      dots,
    };
  }, [analysis, resolutionBadge.kind, threePassMeta?.imageHeight, threePassMeta?.imageWidth, visibleCells]);

  // Surface-area-weighted multi-frame inspection summary (Quick = 1 frame / 2 sides, Complete = 3 frames / 6 sides)
  const sessionSummary = useMemo(() => {
    if (sessionFrames.length === 0) return null;
    const valid = sessionFrames.filter((f) => f.combFound && f.combAreaFraction > 0);
    if (valid.length === 0) return null;
    const totalW = valid.reduce((s, f) => s + f.combAreaFraction, 0);
    const brood = valid.reduce((s, f) => s + f.broodAreaPct * f.combAreaFraction, 0) / totalW;
    const reserves = valid.reduce((s, f) => s + f.reservesAreaPct * f.combAreaFraction, 0) / totalW;
    const empty = valid.reduce((s, f) => s + f.emptyAreaPct * f.combAreaFraction, 0) / totalW;
    const unread = valid.reduce((s, f) => s + f.unreadPct * f.combAreaFraction, 0) / totalW;
    const totalBees = valid.reduce((s, f) => s + f.totalBees, 0);
    const totalCells = valid.reduce((s, f) => s + f.totalCells, 0);
    return {
      count: valid.length,
      brood: brood.toFixed(1),
      reserves: reserves.toFixed(1),
      empty: empty.toFixed(1),
      unread: unread.toFixed(1),
      totalBees,
      totalCells,
    };
  }, [sessionFrames]);

  const renderLayerCard = (layer: Exclude<LayerFocus, "grid">, large = false) => {
    const badgeText =
      layer === "comb"
        ? analysis.combFound
          ? isSw
            ? "1 Sega limeonekana"
            : "1 Comb found"
          : isSw
            ? "1 Hakuna sega"
            : "1 No comb"
        : layer === "cells"
          ? `${isSw ? "2 Seli za sega" : "2 Comb cells"}: ${visibleCells.length}`
          : layer === "queen"
            ? `${isSw ? "3 Seli za malkia" : "3 Queen cells"}: ${
                analysis.queenCellCount + analysis.queenCupCount === 0
                  ? isSw
                    ? "hakuna"
                    : "none"
                  : `${analysis.queenCellCount} cell / ${analysis.queenCupCount} cup`
              }`
            : `${isSw ? "4 Nyuki" : "4 Bees"}: ${analysis.totalBees}`;

    return (
      <div
        key={layer}
        onClick={() => setFocus(focus === layer ? "grid" : layer)}
        className={`group relative overflow-hidden rounded-xl border border-stone-200 bg-stone-950 cursor-pointer transition-all hover:ring-2 hover:ring-amber-500/70 ${
          large ? "aspect-[16/10]" : "aspect-[4/3]"
        }`}
      >
        <img
          src={imageUrl}
          alt={badgeText}
          className="h-full w-full object-cover select-none"
        />

        {/* SVG Vector Overlay */}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* Layer 1: Comb Polygon Mask */}
          {layer === "comb" && analysis.combFound && polygonPoints && (
            <polygon
              points={polygonPoints}
              fill="rgba(74, 222, 128, 0.42)"
              stroke="#22c55e"
              strokeWidth={4}
            />
          )}

          {/* Layer 2: Colored Hexagonal Cell Dots */}
          {layer === "cells" &&
            visibleCells.map((cell, idx) => {
              const meta = FRAMESENSE_CELL_META[cell.cellClass];
              const r = Math.max(5.5, Math.min(13, cell.r * 1000));
              return (
                <circle
                  key={idx}
                  cx={cell.x * 1000}
                  cy={cell.y * 1000}
                  r={r}
                  fill={meta.color}
                  fillOpacity={0.9}
                  stroke="#111827"
                  strokeWidth={1.6}
                />
              );
            })}

          {/* Layer 3: Queen Cells & Queen Cups */}
          {layer === "queen" &&
            analysis.queenCells.map((q, idx) => {
              const isCell = q.kind === "queen_cell";
              const stroke = isCell ? "#ef4444" : "#f59e0b";
              const x = q.x1 * 1000;
              const y = q.y1 * 1000;
              const w = (q.x2 - q.x1) * 1000;
              const h = (q.y2 - q.y1) * 1000;
              return (
                <g key={idx}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={isCell ? "rgba(239,68,68,0.18)" : "rgba(245,158,11,0.18)"}
                    stroke={stroke}
                    strokeWidth={3.5}
                    rx={6}
                  />
                  <rect x={x} y={Math.max(0, y - 24)} width={135} height={22} fill={stroke} rx={4} />
                  <text
                    x={x + 6}
                    y={Math.max(15, y - 8)}
                    fill="#ffffff"
                    fontSize={13}
                    fontWeight="700"
                  >
                    {isCell ? "queen cell" : "queen cup"} {q.confidence.toFixed(2)}
                  </text>
                </g>
              );
            })}

          {/* Layer 4: Bee Census Boxes (Worker / Drone / Queen) */}
          {layer === "bees" &&
            analysis.beeBoxes.map((b, idx) => {
              const color =
                b.caste === "queen" ? "#a855f7" : b.caste === "drone" ? "#f97316" : "#ef4444";
              const x = b.x1 * 1000;
              const y = b.y1 * 1000;
              const w = (b.x2 - b.x1) * 1000;
              const h = (b.y2 - b.y1) * 1000;
              return (
                <g key={idx}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.4}
                    rx={3}
                  />
                  <rect x={x} y={Math.max(0, y - 18)} width={76} height={16} fill={color} rx={2} />
                  <text
                    x={x + 4}
                    y={Math.max(12, y - 5)}
                    fill="#ffffff"
                    fontSize={11}
                    fontWeight="700"
                  >
                    {b.caste} {b.confidence.toFixed(2)}
                  </text>
                </g>
              );
            })}
        </svg>

        {/* Top-left dark pill badge matching FrameSense */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-md bg-stone-900/90 px-2.5 py-1 text-xs font-semibold text-white shadow backdrop-blur-sm">
          <span>{badgeText}</span>
        </div>

        {/* Expand hint */}
        <div className="absolute right-2.5 top-2.5 rounded-md bg-stone-900/75 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-3.5 w-3.5" />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              {isSw
                ? "BeeYield FrameSense — Uchambuzi wa Tabaka 4 za Sega"
                : "BeeYield FrameSense — 4-Layer Comb, Cell-Dot & Bee Census"}
            </h3>
            {analysis.aiEnhanced && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                <Sparkles className="h-3 w-3" />
                AI Fused
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500">
            {isProView
              ? isSw
                ? "Asilimia ni sehemu ya eneo la sega (jumla 100% na sehemu isiyosomeka) kulingana na mbinu ya Liebefeld & COLOSS."
                : "Surface-area proportions summing to 100% (including striped Unread area) — Liebefeld & COLOSS BEEBOOK standard."
              : isSw
                ? "Huonyesha mabuu, akiba ya asali na chavua, seli za malkia, na idadi ya nyuki kwenye fremu hii."
                : "Shows brood, honey & pollen stores, queen cells, and bee count on this frame."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onEnhanceWithAi && (
            <button
              type="button"
              onClick={onEnhanceWithAi}
              disabled={isEnhancingAi}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {isEnhancingAi ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {isEnhancingAi
                ? isSw
                  ? "Inachambua AI..."
                  : "Running AI..."
                : isSw
                  ? "Boresha na AI"
                  : "Enhance with AI"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setFocus("grid")}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              focus === "grid"
                ? "border-stone-900 bg-stone-900 text-white"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            {isSw ? "Tabaka 4" : "4-Layer Grid"}
          </button>
        </div>
      </div>

      {/* <60% Readability Warning */}
      {analysis.reshootRecommended && analysis.reshootReason && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{analysis.reshootReason}</span>
          </div>
          {onRetake && (
            <button
              type="button"
              onClick={onRetake}
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              {isSw ? "Piga Picha Tena" : "Retake Frame"}
            </button>
          )}
        </div>
      )}

      {/* 5 Instant FrameSense Indicators */}
      <div className="flex flex-wrap gap-1.5">
        {[
          {
            active: analysis.indicators.eggsPresent,
            label: isSw ? "Mayai (<siku 3)" : "Eggs present (<3d)",
            tone: "blue",
          },
          {
            active: analysis.indicators.broodPresent,
            label: isSw ? "Mayai/Mabuu" : "Brood present",
            tone: "pink",
          },
          {
            active: analysis.indicators.droneBroodPresent,
            label: isSw ? "Mayai ya Madume" : "Drone brood",
            tone: "orange",
          },
          {
            active: analysis.indicators.reservesPresent,
            label: isSw ? "Hifadhi (Asali/Chavua)" : "Reserves present",
            tone: "amber",
          },
          {
            active: analysis.indicators.queenCellsPresent,
            label: isSw ? "Seli za Malkia (Tahadhari ya Kuhama)" : "Queen cells (swarm risk)",
            tone: "red",
          },
        ].map((ind) => (
          <span
            key={ind.label}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              ind.active
                ? ind.tone === "red"
                  ? "bg-red-100 text-red-800 border border-red-200"
                  : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-stone-100 text-stone-500 border border-stone-200"
            }`}
          >
            {ind.tone === "red" && ind.active ? (
              <Crown className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            {ind.label}
          </span>
        ))}
      </div>

      {/* Prominent Action Playbooks + Safety Guardrail */}
      {actionPlaybooks.length > 0 && (
        <div className="space-y-3">
          {actionPlaybooks.slice(0, 2).map((pb) => (
            <ActionPlaybookCard
              key={pb.id}
              playbook={pb}
              compact
              onAction={(actionType) => {
                if (actionType === "retake_photo") {
                  onRetake?.();
                } else if (actionType === "log_inspection") {
                  void handleSaveToTimeline();
                }
              }}
            />
          ))}
        </div>
      )}

      {/* Prominent Single-Photo Requeen Safety Guardrail */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <p className="leading-relaxed font-medium">
          {isSw
            ? "Usalama wa Mzinga: USIBADILISHE malkia kwa picha moja ya sega pekee — thibitisha mayai mapya kwenye fremu 2–3 za katikati kwanza."
            : "Safety Guardrail: Do NOT requeen from a single comb photo — confirm fresh eggs across 2–3 central brood frames first."}
        </p>
      </div>

      {/* Field-Friendly Photo Tip when Standard Resolution */}
      {!isProView && resolutionBadge.kind === "mode_a" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>
            {isSw
              ? "Picha ya kawaida: seli na nyuki wakubwa wamehesabiwa, lakini piga picha ya karibu ya HD (~30 cm) ili kuona Varroa na mayai madogo."
              : "Standard photo: brood and adult bees are counted, but take a closer HD photo (~30 cm) to spot tiny Varroa mites or eggs."}
          </span>
        </div>
      )}

      {/* Collapsible Technical Photo Specs (collapsed in Field View, auto-open in Pro View) */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTechSpecs((v) => !v)}
          aria-expanded={showTechSpecs}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-stone-800 hover:bg-stone-100/80 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>{isSw ? "Vipimo vya Kiufundi vya Picha" : "Technical Photo Specs"}</span>
            <span className="text-[11px] font-normal text-stone-500 hidden sm:inline">
              (PRD-01 Optical Gate · Resolution Mode · Occlusion Census)
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 shrink-0">
            {showTechSpecs ? (isSw ? "Ficha" : "Hide") : isSw ? "Onyesha" : "Show"}
            {showTechSpecs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </span>
        </button>

        {showTechSpecs && (
          <div className="p-3.5 pt-2 border-t border-stone-200 space-y-3">
            {/* Mode A vs Mode B Resolution Badge */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                  resolutionBadge.kind === "mode_a"
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : resolutionBadge.kind === "mode_b"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-stone-300 bg-stone-100 text-stone-700"
                }`}
              >
                {resolutionBadge.kind === "mode_a" ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                ) : resolutionBadge.kind === "mode_b" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Layers className="h-3.5 w-3.5 text-stone-500 shrink-0" />
                )}
                {resolutionBadge.label}
              </span>
              {resolutionBadge.tip && (
                <span className="text-xs font-medium text-amber-800">
                  {resolutionBadge.tip}
                </span>
              )}
            </div>

            {/* Occlusion-Corrected Colony Metrics Strip */}
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-center text-xs">
              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <dt className="text-xs text-stone-500">
                  {isSw ? "Seli Zinazoonekana" : "Visible Cells"}
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-stone-900 font-mono">
                  {occlusionMetrics.visibleCells}
                </dd>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <dt className="text-xs text-stone-500">
                  {isSw ? "Seli Zilizofichwa na Nyuki" : "Bee-Occluded Cells"}
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-stone-900 font-mono">
                  {occlusionMetrics.beeOccludedCells}
                </dd>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <dt className="text-xs text-stone-500">
                  {isSw ? "Asilimia ya Nyuki" : "Bee Coverage %"}
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-stone-900 font-mono">
                  {occlusionMetrics.beeCoveragePct}
                </dd>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <dt className="text-xs text-stone-500">
                  {isSw ? "Mayai ya Madume %" : "Drone Brood %"}
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-stone-900 font-mono">
                  {occlusionMetrics.droneBroodPct}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      {/* 3-Pass Interactive Overlay & Layer Visibility Toggles */}
      <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="3-Pass overlay layers">
          <button
            type="button"
            aria-pressed={showCombLayer}
            onClick={() => setShowCombLayer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              showCombLayer
                ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {isSw ? "Sega + Kufichwa" : "Comb + Occlusion"}
          </button>
          <button
            type="button"
            aria-pressed={showBeeCentroids}
            onClick={() => setShowBeeCentroids((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              showBeeCentroids
                ? "border-cyan-500 bg-cyan-50 text-cyan-950"
                : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {isSw ? "Vitovu vya Nyuki" : "Bee Centroids"}
          </button>
          <button
            type="button"
            aria-pressed={showIssuesLayer}
            onClick={() => setShowIssuesLayer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              showIssuesLayer
                ? "border-rose-500 bg-rose-50 text-rose-900"
                : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {isSw ? "Kasoro + Malkia" : "Issues + Queen"}
          </button>
        </div>

        <FrameSenseDotOverlay
          imageSrc={imageUrl}
          payload={dotOverlayPayload}
          locale={effectiveLocale}
          showCombLayer={showCombLayer}
          showBeeCentroids={showBeeCentroids}
          showIssuesLayer={showIssuesLayer}
          beeRenderStyle="centroid"
          issues={overlayIssues}
          combPolygon={analysis.combPolygon}
          defaultLayers={{
            threats: true,
            organisms: true,
            brood_health: true,
            stores: true,
          }}
        />
      </div>

      {/* 2x2 Four-Layer Visual Overlay Grid or Focused Single Layer */}
      {focus === "grid" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {renderLayerCard("comb")}
          {renderLayerCard("cells")}
          {renderLayerCard("queen")}
          {renderLayerCard("bees")}
        </div>
      ) : (
        <div className="space-y-2">
          {renderLayerCard(focus, true)}
          <div className="flex flex-wrap gap-1.5">
            {(["comb", "cells", "queen", "bees"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setFocus(l)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                  focus === l
                    ? "bg-amber-600 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 100%-Normalized Comb Area Bar (with Striped Unread Segment) */}
      <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-stone-800">
            {isSw ? "Mgawanyo wa Eneo la Sega (100%)" : "Comb Surface Area Breakdown (100%)"}
          </span>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            <span className="text-pink-700">Brood: {analysis.broodAreaPct}%</span>
            <span className="text-amber-700">Reserves: {analysis.reservesAreaPct}%</span>
            <span className="text-cyan-700">Empty: {analysis.emptyAreaPct}%</span>
            <span className="text-slate-600">Unread: {analysis.unreadPct}%</span>
          </div>
        </div>

        <div className="flex h-6 w-full overflow-hidden rounded-lg border border-stone-300 bg-white">
          {ALL_CELL_CLASSES.map((cls) => {
            const pct = analysis.areaPercentages[cls];
            if (pct <= 0) return null;
            const meta = FRAMESENSE_CELL_META[cls];
            return (
              <div
                key={cls}
                style={{ width: `${pct}%`, backgroundColor: meta.color }}
                title={`${isSw ? meta.labelSw : meta.labelEn}: ${pct}% (${analysis.cellCounts[cls]} cells)`}
                className="h-full transition-all"
              />
            );
          })}
          {analysis.unreadPct > 0 && (
            <div
              style={{
                width: `${analysis.unreadPct}%`,
                backgroundImage:
                  "repeating-linear-gradient(45deg, #cbd5e1, #cbd5e1 6px, #64748b 6px, #64748b 12px)",
              }}
              title={`Unread (covered by bees, glare, or blur): ${analysis.unreadPct}%`}
              className="h-full transition-all"
            />
          )}
        </div>

        {/* Interactive Cell Dot Legend & Counts (click to toggle dots on Layer 2) */}
        <div className="grid grid-cols-2 gap-1.5 pt-1 sm:grid-cols-4">
          {ALL_CELL_CLASSES.map((cls) => {
            const meta = FRAMESENSE_CELL_META[cls];
            const hidden = hiddenClasses.has(cls);
            return (
              <button
                key={cls}
                type="button"
                onClick={() => toggleClass(cls)}
                className={`flex items-center justify-between rounded-lg border px-2 py-1 text-left text-xs transition-opacity ${
                  hidden
                    ? "border-stone-200 bg-stone-100 opacity-45"
                    : "border-stone-200 bg-white hover:border-amber-400"
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-stone-800/40"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="truncate font-medium text-stone-700">
                    {isSw ? meta.labelSw : meta.labelEn}
                  </span>
                </span>
                <span className="ml-1 shrink-0 font-bold text-stone-900">
                  {analysis.areaPercentages[cls]}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bee Census & AI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
          <div className="text-lg font-bold text-stone-900">{analysis.workersCount}</div>
          <div className="text-xs text-stone-500">{isSw ? "Nyuki Wafanyakazi" : "Workers"}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
          <div className="text-lg font-bold text-stone-900">{analysis.dronesCount}</div>
          <div className="text-xs text-stone-500">{isSw ? "Nyuki Madume" : "Drones"}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
          <div className="text-lg font-bold text-stone-900">
            {analysis.queenDetected ? "1" : "0"}
          </div>
          <div className="text-xs text-stone-500">{isSw ? "Malkia" : "Queen"}</div>
        </div>
      </div>

      {analysis.aiSummary && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
          <span className="font-semibold">FrameSense AI: </span>
          {analysis.aiSummary}
        </div>
      )}

      {/* Multi-Frame Inspection Aggregator (Quick: 1 frame vs Complete: 3 frames) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={inspectionMode}
            onChange={(e) => setInspectionMode(e.target.value as "quick" | "complete")}
            className="h-9 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800"
          >
            <option value="quick">
              {isSw ? "Ukaguzi wa Haraka (Fremu 1)" : "Quick Inspection (1 Central Frame)"}
            </option>
            <option value="complete">
              {isSw ? "Ukaguzi Kamili (Fremu 3)" : "Complete Inspection (3 Frames)"}
            </option>
          </select>
          <button
            type="button"
            onClick={() => setSessionFrames((prev) => [...prev, analysis])}
            className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 text-xs font-semibold text-white hover:bg-stone-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {isSw ? "Ongeza kwenye Ukaguzi" : "Add Side to Inspection"}
          </button>
          <button
            type="button"
            onClick={() => void handleSaveToTimeline()}
            disabled={isSavingTimeline}
            className="h-9 inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {isSw ? "Hifadhi Historia" : "Save to Hive Timeline"}
          </button>
          <button
            type="button"
            onClick={handlePrintCertificate}
            className="h-9 inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
          >
            <Award className="h-3.5 w-3.5" />
            {isSw ? "Cheti cha Uchavushaji (PDF)" : "Pollination Certificate (PDF)"}
          </button>
          {sessionFrames.length > 0 && (
            <button
              type="button"
              onClick={() => setSessionFrames([])}
              className="h-9 inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-2.5 text-xs text-stone-600 hover:bg-stone-100"
            >
              <Trash2 className="h-3 w-3" />
              Clear ({sessionFrames.length})
            </button>
          )}
        </div>

        {sessionSummary && (
          <div className="text-xs font-semibold text-stone-700">
            {sessionSummary.count} side(s) weighted: Brood {sessionSummary.brood}% • Reserves{" "}
            {sessionSummary.reserves}% • Empty {sessionSummary.empty}% • {sessionSummary.totalBees} bees
          </div>
        )}
      </div>

      {saveFeedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          {saveFeedback}
        </div>
      )}
    </div>
  );
};
