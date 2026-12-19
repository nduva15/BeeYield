import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Crosshair,
  Crown,
  Eye,
  Grid2x2,
  Info,
  Ruler,
  SlidersHorizontal,
  X,
  XCircle,
} from "lucide-react";
import {
  type AppLocale,
  CLINICAL_DISCLOSURE,
} from "../../../lib/beevision-offline-db";

export type DotLayer = "threats" | "organisms" | "brood_health" | "stores";
export type OverlayViewMode = "clean_dots" | "cell_boxes";

export type FrameSenseDotCategory =
  | "worker_bee"
  | "drone_bee"
  | "queen_bee"
  | "queen_cell"
  | "varroa_mite"
  | "dwv_bee"
  | "hive_pest"
  | "egg"
  | "healthy_larva"
  | "healthy_capped_brood"
  | "pollen_cell"
  | "nectar_honey_cell"
  | "empty_cell"
  | "suspected_disease_cell";

export type DotFeedbackVerdict = "correct" | "wrong";

export interface FrameSenseScaleReport {
  pxPerMm: number | null;
  method: string;
  canDetectBees: boolean;
  canDetectMitesAndLesions: boolean;
  canDetectEggs: boolean;
  eggParallaxZoneRadiusNorm: number;
  guidance: {
    en: string | null;
    sw: string | null;
  };
}

export interface FrameSenseDot {
  id: string;
  layer: DotLayer;
  category: FrameSenseDotCategory;
  xNorm: number;
  yNorm: number;
  calibratedProb: number;
  labelEn: string;
  labelSw: string;
  requiresPhysicalConfirmation: boolean;
  sourceBox: { x1: number; y1: number; x2: number; y2: number } | null;
  subLabel: string | null;
}

export interface FrameSenseColonyHealthIndicators {
  visibleBees: number;
  queenSpotted: boolean;
  eggsConfirmed: boolean | "move_closer_macro_required";
  healthyBroodCells: number;
  suspectedDiseaseCells: number;
  verifiedMiteDots: number;
  broodCellHealthRatio: number | null;
}

export interface FrameSenseDotPayload {
  imageWidth: number;
  imageHeight: number;
  scale: FrameSenseScaleReport;
  countsByCategory: Record<string, number>;
  colonyHealthIndicators: FrameSenseColonyHealthIndicators;
  suppressedCategories: string[];
  dots: FrameSenseDot[];
}

export interface DotFeedbackSubmission {
  dotId: string;
  category: FrameSenseDotCategory;
  verdict: DotFeedbackVerdict;
  calibratedProb: number;
  xNorm: number;
  yNorm: number;
  cropDataUrl: string;
}

export interface FrameSenseIssueBox {
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  confidence?: number;
  kind?: "issue" | "queen_cell" | "queen_cup" | "queen_bee";
}

export interface FrameSenseDotOverlayProps {
  imageSrc: string;
  payload: FrameSenseDotPayload;
  locale?: AppLocale;
  /** Optional handler to forward 1-tap dot verifications to active-learning API or IndexedDB */
  onDotVerify?: (feedback: DotFeedbackSubmission) => void | Promise<void>;
  /** Visibility gate for comb mask, brood/store cell dots, and egg cone (default true) */
  showCombLayer?: boolean;
  /** Visibility gate for worker/drone bee markers (default true) */
  showBeeCentroids?: boolean;
  /** Visibility gate for issues, threats, queen cells/cups, and queen bee box (default true) */
  showIssuesLayer?: boolean;
  /** Render worker/drone bees as crisp cyan centroid rings or bounding boxes (default "centroid") */
  beeRenderStyle?: "centroid" | "box";
  /** Optional high-contrast issue and queen bounding boxes */
  issues?: FrameSenseIssueBox[];
  /** Optional normalized [x, y] comb boundary polygon */
  combPolygon?: Array<[number, number]>;
  /** Optional initial layer toggle overrides (preserves legacy defaults when omitted) */
  defaultLayers?: Partial<Record<DotLayer, boolean>>;
  className?: string;
}

function resolveBoxToPixels(
  box: { x1: number; y1: number; x2: number; y2: number },
  imgW: number,
  imgH: number
): { x: number; y: number; w: number; h: number } {
  const isNormalized =
    box.x1 >= -0.01 &&
    box.y1 >= -0.01 &&
    box.x2 <= 1.01 &&
    box.y2 <= 1.01 &&
    Math.abs(box.x2 - box.x1) <= 1.01 &&
    Math.abs(box.y2 - box.y1) <= 1.01;
  const rx1 = isNormalized ? box.x1 * imgW : box.x1;
  const ry1 = isNormalized ? box.y1 * imgH : box.y1;
  const rx2 = isNormalized ? box.x2 * imgW : box.x2;
  const ry2 = isNormalized ? box.y2 * imgH : box.y2;
  const x = Math.max(0, Math.min(imgW, Math.min(rx1, rx2)));
  const y = Math.max(0, Math.min(imgH, Math.min(ry1, ry2)));
  const w = Math.max(6, Math.min(imgW - x, Math.abs(rx2 - rx1)));
  const h = Math.max(6, Math.min(imgH - y, Math.abs(ry2 - ry1)));
  return { x, y, w, h };
}

interface DotVisualSpec {
  fill: string;
  shape: "circle" | "diamond" | "ring" | "cross";
  scaleMultiplier: number;
}

const DOT_STYLES: Record<FrameSenseDotCategory, DotVisualSpec> = {
  worker_bee: { fill: "#f59e0b", shape: "circle", scaleMultiplier: 0.9 },
  drone_bee: { fill: "#2563eb", shape: "circle", scaleMultiplier: 1.05 },
  queen_bee: { fill: "#9333ea", shape: "diamond", scaleMultiplier: 1.55 },
  queen_cell: { fill: "#7c3aed", shape: "ring", scaleMultiplier: 1.45 },
  varroa_mite: { fill: "#dc2626", shape: "ring", scaleMultiplier: 1.35 },
  dwv_bee: { fill: "#db2777", shape: "circle", scaleMultiplier: 1.15 },
  hive_pest: { fill: "#ea580c", shape: "diamond", scaleMultiplier: 1.25 },
  suspected_disease_cell: { fill: "#b91c1c", shape: "cross", scaleMultiplier: 1.3 },
  egg: { fill: "#06b6d4", shape: "ring", scaleMultiplier: 1.15 },
  healthy_larva: { fill: "#14b8a6", shape: "circle", scaleMultiplier: 0.95 },
  healthy_capped_brood: { fill: "#10b981", shape: "circle", scaleMultiplier: 0.9 },
  pollen_cell: { fill: "#eab308", shape: "circle", scaleMultiplier: 0.85 },
  nectar_honey_cell: { fill: "#fde047", shape: "circle", scaleMultiplier: 0.85 },
  empty_cell: { fill: "#94a3b8", shape: "circle", scaleMultiplier: 0.78 },
};

const I18N = {
  en: {
    layerThreats: "Threats",
    layerBees: "Bees",
    layerBroodEggs: "Brood & Eggs",
    layerStores: "Stores",
    showAllDots: "Overlay",
    viewCleanDots: "Clean Dots",
    viewCellBoxes: "Cell Boxes",
    minConfLabel: "Min Conf",
    eggConeGuide: "Parallax-safe egg cone (central 60%)",
    scaleUncalibrated: "Scale uncalibrated",
    visibleBees: "Visible Bees",
    queenLabel: "Queen",
    queenSpotted: "Spotted",
    queenNotSeen: "Not in frame",
    eggsLabel: "Eggs",
    eggsSeen: "Detected",
    eggsMacroNeeded: "Move closer (10 cm)",
    eggsNone: "None in cone",
    healthyBrood: "Healthy Brood",
    mitesFlagged: "Varroa Dots",
    tapHint: "Tap any marker to inspect its native 128×128 px crop and verify.",
    popoverTitle: "128×128 px Native Verification Crop",
    confidence: "Calibrated Confidence",
    correctBtn: "Correct",
    wrongBtn: "Wrong (False Positive)",
    savedCorrect: "Marked Correct — queued for Kenyan hive dataset",
    savedWrong: "Marked Wrong — queued as hard negative",
    physicalVerifyBadge: "Requires physical field confirmation",
    suppressedLabel: "Resolution-gated off at current distance:",
  },
  sw: {
    layerThreats: "Hatari",
    layerBees: "Nyuki",
    layerBroodEggs: "Mayai na Sega",
    layerStores: "Hifadhi",
    showAllDots: "Onyesha",
    viewCleanDots: "Alama Safi",
    viewCellBoxes: "Visanduku vya Seli",
    minConfLabel: "Uhakika",
    eggConeGuide: "Eneo salama la kuona mayai (katikati 60%)",
    scaleUncalibrated: "Kipimo hakijarekebishwa",
    visibleBees: "Nyuki Wanaoonekana",
    queenLabel: "Malkia",
    queenSpotted: "Ameonekana",
    queenNotSeen: "Hayupo pichani",
    eggsLabel: "Mayai",
    eggsSeen: "Yameonekana",
    eggsMacroNeeded: "Sogea karibu (sm 10)",
    eggsNone: "Hayakuonekana",
    healthyBrood: "Sega Lenye Afya",
    mitesFlagged: "Alama za Varroa",
    tapHint: "Gusa alama yoyote kukuza picha halisi (128×128 px) na kuthibitisha.",
    popoverTitle: "Picha Halisi Iliyokuzwa (128×128 px)",
    confidence: "Uhakika Uliorekebishwa",
    correctBtn: "Sahihi",
    wrongBtn: "Si Sahihi (Kosa)",
    savedCorrect: "Imethibitishwa Sahihi — imehifadhiwa kuboresha AI",
    savedWrong: "Imewekwa Si Sahihi — itasaidia kuondoa makosa",
    physicalVerifyBadge: "Inahitaji uthibitisho halisi wa shambani",
    suppressedLabel: "Zimezimwa kwa sababu ya umbali wa picha:",
  },
} as const;

/**
 * Extracts an unobstructed 128x128 px native crop around a tapped dot directly
 * from the full-resolution HTMLImageElement (avoids downscaled blur).
 */
function extractDotNativeCrop128(
  img: HTMLImageElement | null,
  dot: FrameSenseDot,
  pxPerMm: number | null
): string {
  if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) return "";

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  let sx: number;
  let sy: number;
  let side: number;

  if (dot.sourceBox) {
    // Scale sourceBox coordinates in case displayed payload dimensions differ from natural size
    const cx = dot.xNorm * natW;
    const cy = dot.yNorm * natH;
    const bw = Math.max(16, dot.sourceBox.x2 - dot.sourceBox.x1);
    const bh = Math.max(16, dot.sourceBox.y2 - dot.sourceBox.y1);
    side = Math.max(bw, bh) * 1.3;
    sx = Math.round(cx - side * 0.5);
    sy = Math.round(cy - side * 0.5);
  } else {
    // Cell-level dot: capture ~14 mm window (~3 hexagonal scutellata cells)
    const cx = dot.xNorm * natW;
    const cy = dot.yNorm * natH;
    const physicalSide = pxPerMm ? pxPerMm * 14.0 : Math.min(natW, natH) * 0.08;
    side = Math.min(Math.max(physicalSide, 56), 240);
    sx = Math.round(cx - side * 0.5);
    sy = Math.round(cy - side * 0.5);
  }

  const clampedX = Math.max(0, Math.min(natW - 1, sx));
  const clampedY = Math.max(0, Math.min(natH - 1, sy));
  const sw = Math.max(1, Math.min(natW - clampedX, Math.round(side)));
  const sh = Math.max(1, Math.min(natH - clampedY, Math.round(side)));

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, 128, 128);
  ctx.drawImage(img, clampedX, clampedY, sw, sh, 0, 0, 128, 128);
  return canvas.toDataURL("image/jpeg", 0.94);
}

export const FrameSenseDotOverlay: React.FC<FrameSenseDotOverlayProps> = ({
  imageSrc,
  payload,
  locale = "en",
  onDotVerify,
  showCombLayer = true,
  showBeeCentroids = true,
  showIssuesLayer = true,
  beeRenderStyle = "centroid",
  issues = [],
  combPolygon,
  defaultLayers,
  className = "",
}) => {
  const t = I18N[locale];
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Default preset: Threats + Brood/Eggs + Stores ON for full-frame comb maps;
  // dense Bees OFF until toggled (Queen markers stay pinned when Threats or Bees is active).
  const [layers, setLayers] = useState<Record<DotLayer, boolean>>({
    threats: defaultLayers?.threats ?? true,
    organisms: defaultLayers?.organisms ?? false,
    brood_health: defaultLayers?.brood_health ?? true,
    stores: defaultLayers?.stores ?? true,
  });
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [viewMode, setViewMode] = useState<OverlayViewMode>("clean_dots");
  const [minConfidence, setMinConfidence] = useState<number>(0.5);
  const [selectedDot, setSelectedDot] = useState<FrameSenseDot | null>(null);
  const [selectedCropUrl, setSelectedCropUrl] = useState<string>("");
  const [verdictsByDotId, setVerdictsByDotId] = useState<
    Record<string, DotFeedbackVerdict>
  >({});

  const toggleLayer = (layer: DotLayer) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const layerCounts = useMemo(() => {
    const counts: Record<DotLayer, number> = {
      threats: 0,
      organisms: 0,
      brood_health: 0,
      stores: 0,
    };
    for (const d of payload.dots) {
      if (d.calibratedProb >= minConfidence) {
        counts[d.layer] += 1;
      }
    }
    return counts;
  }, [minConfidence, payload.dots]);

  const visibleDots = useMemo(() => {
    if (!overlayVisible) return [];
    return payload.dots.filter((d) => {
      if (d.calibratedProb < minConfidence) return false;
      // Pin spotted Queen marker whenever Threats or Bees is enabled and issues layer is on
      if (d.category === "queen_bee") {
        return showIssuesLayer && (layers.organisms || layers.threats);
      }
      if (d.layer === "brood_health" || d.layer === "stores") {
        return showCombLayer && layers[d.layer];
      }
      if (d.layer === "organisms") {
        return showBeeCentroids && layers.organisms;
      }
      if (d.layer === "threats") {
        return showIssuesLayer && layers.threats;
      }
      return layers[d.layer];
    });
  }, [
    layers,
    minConfidence,
    overlayVisible,
    payload.dots,
    showBeeCentroids,
    showCombLayer,
    showIssuesLayer,
  ]);

  const handleSelectDot = useCallback(
    (dot: FrameSenseDot) => {
      const cropUrl = extractDotNativeCrop128(
        imgRef.current,
        dot,
        payload.scale.pxPerMm
      );
      setSelectedDot(dot);
      setSelectedCropUrl(cropUrl);
    },
    [payload.scale.pxPerMm]
  );

  const handleFeedback = async (verdict: DotFeedbackVerdict) => {
    if (!selectedDot) return;
    setVerdictsByDotId((prev) => ({ ...prev, [selectedDot.id]: verdict }));
    await onDotVerify?.({
      dotId: selectedDot.id,
      category: selectedDot.category,
      verdict,
      calibratedProb: selectedDot.calibratedProb,
      xNorm: selectedDot.xNorm,
      yNorm: selectedDot.yNorm,
      cropDataUrl: selectedCropUrl,
    });
  };

  // Proportional SVG marker sizing across 8MP-48MP frames
  const imgW = Math.max(payload.imageWidth, 1);
  const imgH = Math.max(payload.imageHeight, 1);
  const baseRadius = Math.max(5.5, Math.min(imgW, imgH) * 0.0085);
  const haloWidth = Math.max(1.8, baseRadius * 0.28);
  const eggConeRadiusPx =
    Math.min(imgW, imgH) * payload.scale.eggParallaxZoneRadiusNorm;

  const health = payload.colonyHealthIndicators;
  const resolutionGuidance = payload.scale.guidance[locale];

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Layer Toggle Bar + Physical Scale Calibration Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOverlayVisible((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              overlayVisible
                ? "border-slate-800 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {t.showAllDots}
          </button>

          {(
            [
              {
                key: "threats" as const,
                label: t.layerThreats,
                activeCls: "border-rose-500 bg-rose-50 text-rose-900",
                dotColor: "#dc2626",
              },
              {
                key: "organisms" as const,
                label: t.layerBees,
                activeCls: "border-amber-500 bg-amber-50 text-amber-950",
                dotColor: "#f59e0b",
              },
              {
                key: "brood_health" as const,
                label: t.layerBroodEggs,
                activeCls: "border-emerald-500 bg-emerald-50 text-emerald-950",
                dotColor: "#10b981",
              },
              {
                key: "stores" as const,
                label: t.layerStores,
                activeCls: "border-yellow-500 bg-yellow-50 text-yellow-950",
                dotColor: "#eab308",
              },
            ] as const
          ).map((item) => {
            const isOn = layers[item.key] && overlayVisible;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (!overlayVisible) setOverlayVisible(true);
                  toggleLayer(item.key);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  isOn
                    ? item.activeCls
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                }`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border border-white shadow-xs"
                  style={{ backgroundColor: item.dotColor }}
                />
                <span>{item.label}</span>
                <span className="font-mono text-xs opacity-80">
                  ({layerCounts[item.key]})
                </span>
              </button>
            );
          })}
        </div>

        {/* Auto-Calibrated px/mm Scale Readout */}
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-mono text-slate-700">
          <Ruler className="h-3.5 w-3.5 text-amber-600" />
          {payload.scale.pxPerMm != null
            ? `${payload.scale.pxPerMm.toFixed(1)} px/mm (${payload.scale.method})`
            : t.scaleUncalibrated}
        </span>
      </div>

      {/* View Mode Toggle (Clean Dots vs. Translucent Cell Boxes) + Confidence Threshold Slider */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
        <div
          role="group"
          aria-label="Overlay view mode"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
        >
          <button
            type="button"
            onClick={() => setViewMode("clean_dots")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === "clean_dots"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CircleDot className="h-3.5 w-3.5" />
            {t.viewCleanDots}
          </button>
          <button
            type="button"
            onClick={() => setViewMode("cell_boxes")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === "cell_boxes"
                ? "bg-amber-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            {t.viewCellBoxes}
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span className="font-medium whitespace-nowrap">{t.minConfLabel}</span>
          <input
            type="range"
            min={0.3}
            max={0.85}
            step={0.05}
            value={minConfidence}
            onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
            aria-label={t.minConfLabel}
            className="w-28 sm:w-36 accent-amber-600 cursor-pointer"
          />
          <span className="w-10 text-right font-mono text-xs font-semibold text-slate-900">
            {minConfidence.toFixed(2)}
          </span>
        </label>
      </div>

      {/* Bilingual Resolution / Macro Egg Distance Prompt */}
      {resolutionGuidance && (
        <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 px-3.5 py-2.5 text-xs text-cyan-950 flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 text-cyan-700 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-medium leading-snug">{resolutionGuidance}</p>
            {payload.suppressedCategories.length > 0 && (
              <p className="text-xs text-cyan-800">
                {t.suppressedLabel}{" "}
                <span className="font-mono">
                  {payload.suppressedCategories.join(", ")}
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Tight-Wrapped Comb Image + 1:1 Aligned White-Halo SVG Dot Overlay */}
      <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
        <img
          ref={imgRef}
          src={imageSrc}
          alt="FrameSense analyzed comb"
          crossOrigin="anonymous"
          className="block w-full h-auto select-none"
        />

        {overlayVisible && (
          <svg
            viewBox={`0 0 ${imgW} ${imgH}`}
            className="absolute inset-0 h-full w-full"
            aria-label="FrameSense spatial dot overlay"
          >
            {/* Optional Comb Polygon Mask (3-Pass Comb + Occlusion Layer) */}
            {showCombLayer && combPolygon && combPolygon.length >= 3 && (
              <polygon
                pointerEvents="none"
                points={combPolygon
                  .map(([px, py]) => `${(px * imgW).toFixed(1)},${(py * imgH).toFixed(1)}`)
                  .join(" ")}
                fill="rgba(34, 197, 94, 0.18)"
                stroke="#22c55e"
                strokeWidth={Math.max(2, haloWidth * 1.1)}
              />
            )}

            {/* Central 60% Egg Parallax-Safe Viewing Cone (Macro Mode Only) */}
            {showCombLayer && payload.scale.canDetectEggs && layers.brood_health && (
              <g pointerEvents="none">
                <circle
                  cx={imgW * 0.5}
                  cy={imgH * 0.5}
                  r={eggConeRadiusPx}
                  fill="none"
                  stroke="#06b6d4"
                  strokeOpacity={0.75}
                  strokeWidth={Math.max(2, haloWidth * 0.9)}
                  strokeDasharray={`${baseRadius * 1.4} ${baseRadius}`}
                />
                <text
                  x={imgW * 0.5}
                  y={Math.max(22, imgH * 0.5 - eggConeRadiusPx - baseRadius)}
                  textAnchor="middle"
                  fill="#cffafe"
                  stroke="#0f172a"
                  strokeWidth={Math.max(2.5, haloWidth)}
                  paintOrder="stroke"
                  fontSize={Math.max(14, baseRadius * 1.65)}
                  fontWeight="600"
                >
                  {t.eggConeGuide}
                </text>
              </g>
            )}

            {/* Grounded Markers: Clean Dots OR Translucent Cell Boxes (no opaque text banners) */}
            {visibleDots.map((dot) => {
              const style = DOT_STYLES[dot.category] ?? {
                fill: "#94a3b8",
                shape: "circle" as const,
                scaleMultiplier: 0.85,
              };
              const cx = dot.xNorm * imgW;
              const cy = dot.yNorm * imgH;
              const r = baseRadius * style.scaleMultiplier;
              const isSelected = selectedDot?.id === dot.id;
              const verdict = verdictsByDotId[dot.id];
              const label = locale === "sw" ? dot.labelSw : dot.labelEn;

              // Compute translucent cell box bounds when viewMode === "cell_boxes"
              const fallbackSide =
                payload.scale.pxPerMm != null
                  ? Math.max(8, payload.scale.pxPerMm * 4.9)
                  : Math.max(12, baseRadius * 2.4);
              const resolvedDotBox = dot.sourceBox
                ? resolveBoxToPixels(dot.sourceBox, imgW, imgH)
                : {
                    x: cx - fallbackSide * 0.5,
                    y: cy - fallbackSide * 0.5,
                    w: fallbackSide,
                    h: fallbackSide,
                  };
              const boxX = resolvedDotBox.x;
              const boxY = resolvedDotBox.y;
              const boxW = resolvedDotBox.w;
              const boxH = resolvedDotBox.h;
              const boxStroke = Math.max(1.2, haloWidth * 0.7);

              const isAdultBee =
                dot.category === "worker_bee" || dot.category === "drone_bee";
              const isQueenBee = dot.category === "queen_bee";
              const queenBoxSide = Math.max(baseRadius * 4.2, 26);
              const qBox = dot.sourceBox
                ? resolveBoxToPixels(dot.sourceBox, imgW, imgH)
                : {
                    x: Math.max(0, cx - queenBoxSide * 0.5),
                    y: Math.max(0, cy - queenBoxSide * 0.5),
                    w: Math.min(imgW, queenBoxSide),
                    h: Math.min(imgH, queenBoxSide),
                  };

              return (
                <g
                  key={dot.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${label} ${Math.round(dot.calibratedProb * 100)}%`}
                  onClick={() => handleSelectDot(dot)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectDot(dot);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  {isQueenBee ? (
                    <>
                      {/* Queen always keeps a high-contrast bounding box */}
                      <rect
                        x={qBox.x}
                        y={qBox.y}
                        width={qBox.w}
                        height={qBox.h}
                        rx={Math.max(3, haloWidth * 1.4)}
                        fill="rgba(255, 184, 0, 0.16)"
                        stroke={isSelected ? "#ffffff" : "#FFB800"}
                        strokeWidth={Math.max(2.4, haloWidth * 1.35)}
                      />
                      <rect
                        x={qBox.x}
                        y={Math.max(0, qBox.y - Math.max(16, baseRadius * 2.1))}
                        width={Math.max(58, baseRadius * 8.2)}
                        height={Math.max(16, baseRadius * 2)}
                        rx={3}
                        fill="#FFB800"
                      />
                      <text
                        x={qBox.x + 5}
                        y={Math.max(12, qBox.y - Math.max(4, baseRadius * 0.55))}
                        fill="#0f172a"
                        fontSize={Math.max(11, baseRadius * 1.25)}
                        fontWeight="700"
                      >
                        {locale === "sw" ? "Malkia" : "Queen"}
                      </text>
                    </>
                  ) : isAdultBee && beeRenderStyle === "centroid" ? (
                    <>
                      {/* Dense-frame readable bee marker: crisp cyan ring + white center dot */}
                      <circle cx={cx} cy={cy} r={r * 2.2} fill="transparent" />
                      {isSelected && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r * 1.95}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={haloWidth * 1.15}
                          strokeDasharray={`${r * 0.6} ${r * 0.4}`}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r * 1.1}
                        fill="none"
                        stroke="#0F172A"
                        strokeOpacity={verdict === "wrong" ? 0.25 : 0.72}
                        strokeWidth={haloWidth * 1.95}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r * 1.1}
                        fill="none"
                        stroke="#00E5FF"
                        strokeOpacity={verdict === "wrong" ? 0.3 : 0.98}
                        strokeWidth={haloWidth * 1.05}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={Math.max(1.8, r * 0.42)}
                        fill="#FFFFFF"
                        fillOpacity={verdict === "wrong" ? 0.35 : 1}
                      />
                    </>
                  ) : isAdultBee && beeRenderStyle === "box" ? (
                    <rect
                      x={boxX}
                      y={boxY}
                      width={boxW}
                      height={boxH}
                      rx={Math.min(boxW, boxH) * 0.14}
                      fill="rgba(0, 229, 255, 0.12)"
                      stroke={isSelected ? "#ffffff" : "#00E5FF"}
                      strokeOpacity={verdict === "wrong" ? 0.3 : 0.92}
                      strokeWidth={isSelected ? boxStroke * 1.8 : Math.max(1.5, boxStroke)}
                    />
                  ) : viewMode === "cell_boxes" ? (
                    <>
                      <rect
                        x={boxX}
                        y={boxY}
                        width={boxW}
                        height={boxH}
                        rx={Math.min(boxW, boxH) * 0.16}
                        fill={style.fill}
                        fillOpacity={verdict === "wrong" ? 0.08 : 0.28}
                        stroke={isSelected ? "#ffffff" : style.fill}
                        strokeOpacity={verdict === "wrong" ? 0.3 : 0.92}
                        strokeWidth={isSelected ? boxStroke * 1.9 : boxStroke}
                      />
                      {isSelected && (
                        <rect
                          x={boxX - boxStroke}
                          y={boxY - boxStroke}
                          width={boxW + boxStroke * 2}
                          height={boxH + boxStroke * 2}
                          rx={Math.min(boxW, boxH) * 0.18}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={boxStroke}
                          strokeDasharray={`${boxStroke * 3} ${boxStroke * 2}`}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      {/* Generous invisible touch target for mobile field screens */}
                      <circle cx={cx} cy={cy} r={r * 2.2} fill="transparent" />

                      {/* Active selection highlight ring */}
                      {isSelected && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r * 1.85}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={haloWidth * 1.15}
                          strokeDasharray={`${r * 0.6} ${r * 0.4}`}
                        />
                      )}

                      {/* Shape renderer with high-contrast white outer halo */}
                      {style.shape === "circle" && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill={style.fill}
                          fillOpacity={verdict === "wrong" ? 0.3 : 0.92}
                          stroke="#ffffff"
                          strokeWidth={haloWidth}
                        />
                      )}

                      {style.shape === "diamond" && (
                        <polygon
                          points={`${cx},${cy - r * 1.25} ${cx + r * 1.25},${cy} ${cx},${cy + r * 1.25} ${cx - r * 1.25},${cy}`}
                          fill={style.fill}
                          fillOpacity={verdict === "wrong" ? 0.3 : 0.95}
                          stroke="#ffffff"
                          strokeWidth={haloWidth}
                          strokeLinejoin="round"
                        />
                      )}

                      {style.shape === "ring" && (
                        <>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={r * 1.15}
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth={haloWidth * 2.1}
                            strokeOpacity={verdict === "wrong" ? 0.35 : 0.95}
                          />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={r * 1.15}
                            fill="none"
                            stroke={style.fill}
                            strokeWidth={haloWidth * 1.15}
                            strokeOpacity={verdict === "wrong" ? 0.35 : 1}
                          />
                        </>
                      )}

                      {style.shape === "cross" && (
                        <>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={r * 1.05}
                            fill={style.fill}
                            fillOpacity={verdict === "wrong" ? 0.3 : 0.92}
                            stroke="#ffffff"
                            strokeWidth={haloWidth}
                          />
                          <line
                            x1={cx - r * 0.5}
                            y1={cy - r * 0.5}
                            x2={cx + r * 0.5}
                            y2={cy + r * 0.5}
                            stroke="#ffffff"
                            strokeWidth={haloWidth * 0.95}
                            strokeLinecap="round"
                          />
                          <line
                            x1={cx + r * 0.5}
                            y1={cy - r * 0.5}
                            x2={cx - r * 0.5}
                            y2={cy + r * 0.5}
                            stroke="#ffffff"
                            strokeWidth={haloWidth * 0.95}
                            strokeLinecap="round"
                          />
                        </>
                      )}
                    </>
                  )}
                </g>
              );
            })}

            {/* High-Contrast Issues (#FF2E2E) and Queen Cells/Cups/Queen (#FFB800) */}
            {showIssuesLayer &&
              issues.map((issue, idx) => {
                const isQueenKind =
                  issue.kind === "queen_cell" ||
                  issue.kind === "queen_cup" ||
                  issue.kind === "queen_bee";
                const stroke = isQueenKind ? "#FFB800" : "#FF2E2E";
                const fill = isQueenKind
                  ? "rgba(255, 184, 0, 0.14)"
                  : "rgba(255, 46, 46, 0.16)";
                const textColor = isQueenKind ? "#0f172a" : "#ffffff";
                const rect = resolveBoxToPixels(issue, imgW, imgH);
                const confStr =
                  typeof issue.confidence === "number" &&
                  Number.isFinite(issue.confidence)
                    ? ` ${Math.round(
                        issue.confidence <= 1
                          ? issue.confidence * 100
                          : issue.confidence
                      )}%`
                    : "";
                const tagText = `${issue.label}${confStr}`;
                const fontSize = Math.max(11, baseRadius * 1.25);
                const tagH = Math.max(16, fontSize * 1.45);
                const tagW = Math.max(54, tagText.length * fontSize * 0.62 + 12);
                const tagY = Math.max(0, rect.y - tagH - 2);

                return (
                  <g key={`issue-${idx}-${issue.label}`} pointerEvents="none">
                    <rect
                      x={rect.x}
                      y={rect.y}
                      width={rect.w}
                      height={rect.h}
                      rx={Math.max(3, haloWidth * 1.2)}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={Math.max(2.4, haloWidth * 1.35)}
                    />
                    <rect
                      x={rect.x}
                      y={tagY}
                      width={Math.min(imgW - rect.x, tagW)}
                      height={tagH}
                      rx={3}
                      fill={stroke}
                    />
                    <text
                      x={rect.x + 6}
                      y={tagY + tagH * 0.72}
                      fill={textColor}
                      fontSize={fontSize}
                      fontWeight="700"
                    >
                      {tagText}
                    </text>
                  </g>
                );
              })}
          </svg>
        )}
      </div>

      {/* Tap-a-Dot Native 128x128 px Verification Popover Card */}
      {selectedDot ? (
        <div
          role="dialog"
          aria-label={t.popoverTitle}
          className="rounded-xl border-2 border-amber-400 bg-white p-4 shadow-md space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white shadow-sm ring-1 ring-slate-300"
                style={{ backgroundColor: DOT_STYLES[selectedDot.category].fill }}
              />
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {locale === "sw" ? selectedDot.labelSw : selectedDot.labelEn}
                </h4>
                <p className="text-xs text-slate-500">
                  {t.popoverTitle}
                  {selectedDot.subLabel ? ` · ${selectedDot.subLabel}` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDot(null)}
              aria-label="Close dot inspector"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-start gap-4">
            {/* Native 128x128 px Unobstructed Zoom Crop with Subtle Center Reticle */}
            <div className="relative h-32 w-32 shrink-0 overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-900">
              {selectedCropUrl ? (
                <img
                  src={selectedCropUrl}
                  alt="Native 128x128 crop"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                  128×128 px
                </div>
              )}
              <Crosshair className="pointer-events-none absolute inset-0 m-auto h-6 w-6 text-white/75 drop-shadow" />
            </div>

            <div className="flex-1 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800">
                  {t.confidence}: {Math.round(selectedDot.calibratedProb * 100)}%
                </span>
                {selectedDot.requiresPhysicalConfirmation && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 font-semibold text-rose-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t.physicalVerifyBadge}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleFeedback("correct")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    verdictsByDotId[selectedDot.id] === "correct"
                      ? "bg-emerald-700 text-white ring-2 ring-emerald-300"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t.correctBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleFeedback("wrong")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    verdictsByDotId[selectedDot.id] === "wrong"
                      ? "bg-rose-700 text-white ring-2 ring-rose-300"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  }`}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {t.wrongBtn}
                </button>
              </div>

              {verdictsByDotId[selectedDot.id] && (
                <p className="text-xs font-medium text-emerald-800">
                  {verdictsByDotId[selectedDot.id] === "correct"
                    ? t.savedCorrect
                    : t.savedWrong}
                </p>
              )}

              {selectedDot.requiresPhysicalConfirmation && (
                <p className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-xs text-slate-600 leading-relaxed">
                  {CLINICAL_DISCLOSURE[locale]}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <Crosshair className="h-3.5 w-3.5 text-amber-600" />
          {t.tapHint}
        </p>
      )}

      {/* Honest Composite Colony Health Indicators Strip */}
      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-xs text-slate-500">{t.visibleBees}</dt>
          <dd className="mt-0.5 text-sm font-bold text-slate-900">
            {health.visibleBees}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-xs text-slate-500 flex items-center justify-center gap-1">
            <Crown className="h-3 w-3 text-purple-600" />
            {t.queenLabel}
          </dt>
          <dd
            className={`mt-0.5 text-xs font-bold ${
              health.queenSpotted ? "text-purple-700" : "text-slate-600"
            }`}
          >
            {health.queenSpotted ? t.queenSpotted : t.queenNotSeen}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-xs text-slate-500">{t.eggsLabel}</dt>
          <dd
            className={`mt-0.5 text-xs font-bold ${
              health.eggsConfirmed === true
                ? "text-cyan-700"
                : health.eggsConfirmed === "move_closer_macro_required"
                  ? "text-amber-700"
                  : "text-slate-600"
            }`}
          >
            {health.eggsConfirmed === true
              ? t.eggsSeen
              : health.eggsConfirmed === "move_closer_macro_required"
                ? t.eggsMacroNeeded
                : t.eggsNone}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-xs text-slate-500">{t.healthyBrood}</dt>
          <dd className="mt-0.5 text-sm font-bold text-emerald-700">
            {health.healthyBroodCells}
            {health.broodCellHealthRatio != null && (
              <span className="ml-1 text-xs font-normal text-slate-500">
                ({Math.round(health.broodCellHealthRatio * 100)}%)
              </span>
            )}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-xs text-slate-500">{t.mitesFlagged}</dt>
          <dd
            className={`mt-0.5 text-sm font-bold ${
              health.verifiedMiteDots > 0 ? "text-rose-700" : "text-slate-900"
            }`}
          >
            {health.verifiedMiteDots}
          </dd>
        </div>
      </dl>
    </div>
  );
};
