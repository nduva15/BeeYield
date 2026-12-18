import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Crown,
  Grid2x2,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  ALL_CELL_CLASSES,
  FRAMESENSE_CELL_META,
  type FrameSenseAnalysis,
  type FrameSenseCellClass,
} from "@/lib/framesense-engine";
import { openPrintablePollinationCertificate } from "@/lib/pollinationCertificate";
import { useBeeYieldWorkspace } from "@/contexts/BeeYieldWorkspaceContext";
import {
  computeColonyTrend,
  listHiveFrameSenseHistory,
  saveFrameSenseInspection,
} from "@/services/frameSensePersistenceService";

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
}

type LayerFocus = "grid" | "comb" | "cells" | "queen" | "bees";

export const FrameSensePanel: React.FC<FrameSensePanelProps> = ({
  imageUrl,
  analysis,
  hiveId = "KIB-001",
  hiveType = "ktbh",
  orchardName,
  cropType,
  county,
  locale = "en",
  isEnhancingAi = false,
  onEnhanceWithAi,
  onRetake,
}) => {
  const workspace = useBeeYieldWorkspace();
  const [focus, setFocus] = useState<LayerFocus>("grid");
  const [hiddenClasses, setHiddenClasses] = useState<Set<FrameSenseCellClass>>(new Set());
  const [inspectionMode, setInspectionMode] = useState<"quick" | "complete">("quick");
  const [sessionFrames, setSessionFrames] = useState<FrameSenseAnalysis[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isSavingTimeline, setIsSavingTimeline] = useState<boolean>(false);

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

  const isSw = locale === "sw";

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
            {isSw
              ? "Asilimia ni sehemu ya eneo la sega (jumla 100% na sehemu isiyosomeka) kulingana na mbinu ya Liebefeld & COLOSS."
              : "Surface-area proportions summing to 100% (including striped Unread area) — Liebefeld & COLOSS BEEBOOK standard."}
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
