import React, { useEffect, useMemo, useRef } from 'react';
import type { BeeDetection, ImageAnalysisResponse, ScientificMetrics } from '@/services/imageAnalysisService';
import {
  COMB_CELL_META,
  COMB_CELL_ORDER,
  drawCombCellDots,
  summarizeCombCellDots,
  type CombCellClass,
  type CombCellDot,
} from '@/lib/comb-cell-dot-overlay';

export type VisionOverlayMode = 'dots' | 'dots_and_boxes' | 'boxes' | 'none';

export interface DotCategoryStyle {
  key: string;
  label: string;
  color: string;
  halo: string;
}

export const DOT_LEGEND_CATEGORIES: DotCategoryStyle[] = [
  { key: 'capped_honey', label: 'Capped Honey / Nectar', color: '#eab308', halo: 'rgba(234, 179, 8, 0.35)' },
  { key: 'capped_brood', label: 'Capped Worker Brood', color: '#ec4899', halo: 'rgba(236, 72, 153, 0.35)' },
  { key: 'open_larvae', label: 'Open Larvae', color: '#a855f7', halo: 'rgba(168, 85, 247, 0.35)' },
  { key: 'eggs', label: 'Eggs / Young Brood', color: '#3b82f6', halo: 'rgba(59, 130, 246, 0.35)' },
  { key: 'pollen', label: 'Pollen / Bee Bread', color: '#14b8a6', halo: 'rgba(20, 184, 166, 0.35)' },
  { key: 'empty_cell', label: 'Empty Cell / Healthy', color: '#22c55e', halo: 'rgba(34, 197, 94, 0.32)' },
  { key: 'anomaly', label: 'Varroa / Suspect Cell', color: '#ef4444', halo: 'rgba(239, 68, 68, 0.35)' },
];

function labelToCombCellClass(label?: string | null): CombCellClass {
  const key = (label || '').toLowerCase();
  if (key.includes('honey') || key.includes('nectar')) return 'capped_honey';
  if (key.includes('capped') || key.includes('brood')) return 'capped_brood';
  if (key.includes('larva') || key.includes('queen')) return 'open_larvae';
  if (key.includes('egg')) return 'eggs';
  if (key.includes('pollen')) return 'pollen';
  if (
    key.includes('varroa') ||
    key.includes('foulbrood') ||
    key.includes('robbing') ||
    key.includes('wasp') ||
    key.includes('hornet') ||
    key.includes('dwv') ||
    key.includes('deformed') ||
    key.includes('beetle') ||
    key.includes('shb') ||
    key.includes('ant') ||
    key.includes('chalkbrood') ||
    key.includes('anomaly') ||
    key.includes('suspect')
  ) {
    return 'anomaly';
  }
  if (key.includes('empty') || key.includes('healthy')) return 'empty_cell';
  return 'eggs';
}

export function classifyDotCategory(label?: string | null): DotCategoryStyle {
  const cls = labelToCombCellClass(label);
  const idx = COMB_CELL_ORDER.indexOf(cls);
  return DOT_LEGEND_CATEGORIES[idx >= 0 ? idx : 3];
}

export function buildCebaVisionSummary(vision: ImageAnalysisResponse): string {
  const r = vision.results;
  const indicators = r.disease_indicators || [];
  const diseaseLine =
    indicators.length > 0
      ? indicators
          .map((d) => `${d.disease} (${Math.round(d.probability * 100)}%, ${d.severity})`)
          .join('; ')
      : 'No acute pest or disease markers above threshold';

  const dotCounts: Record<string, number> = {};
  (r.detections || []).forEach((d) => {
    const cat = classifyDotCategory(d.health || d.label);
    dotCounts[cat.label] = (dotCounts[cat.label] || 0) + 1;
  });
  const dotSummary =
    Object.entries(dotCounts)
      .map(([lbl, cnt]) => `${cnt}× ${lbl}`)
      .join(', ') || '0 markers';

  const sci = r.scientific_metrics;
  const lines = [
    `[BeeVision Scientific CV Report]`,
    `Colony Health Score: ${r.health_score}/100 (${r.health_status})`,
    `Spatial Markers: ${r.bee_count} (${dotSummary})`,
    `Disease / Colony Indicators: ${diseaseLine}`,
  ];
  if (sci) {
    lines.push(
      `Optical Quality Gate: ${sci.optical_quality.gate_passed ? 'PASS' : 'WARN'} (Tenengrad=${sci.optical_quality.sharpness_tenengrad}, Glare=${sci.optical_quality.glare_pct}%, Q=${sci.optical_quality.quality_score})`,
      `Varroa ILE: ${sci.varroa_ile_pct}% (95% Wilson CI: ${sci.varroa_ci_95_pct[0]}%–${sci.varroa_ci_95_pct[1]}%) | Entropy: ${sci.mean_entropy_bits} bits`,
      `COLOSS BeeBook Tier: ${sci.coloss_tier} — ${sci.coloss_protocol}`,
      `Clinical Disclosure: ${sci.clinical_disclosure}`
    );
  } else {
    lines.push(`Top Recommendations: ${(r.recommendations || []).slice(0, 2).join(' | ')}`);
  }
  return lines.join('\n');
}

interface BeeVisionDotCanvasProps {
  imageUrl: string;
  detections: BeeDetection[];
  cellAnnotations?: CombCellDot[];
  scientificMetrics?: ScientificMetrics | null;
  overlayMode?: VisionOverlayMode;
  maxHeightClass?: string;
  showLegend?: boolean;
}

export default function BeeVisionDotCanvas({
  imageUrl,
  detections,
  cellAnnotations,
  scientificMetrics,
  overlayMode = 'dots_and_boxes',
  maxHeightClass = 'max-h-[460px]',
  showLegend = true,
}: BeeVisionDotCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Convert real AI/CV detections or cell_annotations into dots — NEVER guess synthetic grids
  const aiDots = useMemo<CombCellDot[]>(() => {
    if (cellAnnotations && cellAnnotations.length > 0) {
      return cellAnnotations;
    }
    if (!detections?.length) return [];
    return detections.map((det) => {
      const { x, y, width, height } = det.bbox;
      return {
        x: x + width / 2,
        y: y + height / 2,
        radius: Math.max(4, Math.min(width, height) * 0.36),
        cellClass: labelToCombCellClass(det.health || det.label),
        confidence: (det.health_confidence ?? det.confidence) || 0,
        normalized: false,
      };
    });
  }, [cellAnnotations, detections]);

  const cellSummary = useMemo(
    () => (aiDots.length > 0 ? summarizeCombCellDots(aiDots) : null),
    [aiDots]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      if (overlayMode === 'none') return;

      // 1. Render crisp white-ringed circular dots strictly from AI/CV model outputs
      if ((overlayMode === 'dots' || overlayMode === 'dots_and_boxes') && aiDots.length > 0) {
        drawCombCellDots(ctx, aiDots, canvas.width, canvas.height, 0.94);
      }

      // 2. Optional bounding boxes & compact labels when boxes mode is active
      if (!detections?.length || (overlayMode !== 'boxes' && overlayMode !== 'dots_and_boxes')) {
        return;
      }

      const minDim = Math.min(canvas.width, canvas.height);
      const lineW = Math.max(2, Math.round(minDim / 240));
      const fontSize = Math.max(11, Math.round(minDim / 42));
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

      detections.forEach((det) => {
        const { x, y, width, height } = det.bbox;
        const label = det.health || det.label || 'Bee';
        const confPct = Math.round(((det.health_confidence ?? det.confidence) || 0) * 100);
        const style = classifyDotCategory(label);

        ctx.strokeStyle = style.color;
        ctx.lineWidth = lineW;
        ctx.strokeRect(x, y, width, height);

        const caption = `#${det.id} ${label} ${confPct}%`;
        const textW = ctx.measureText(caption).width + 10;
        const textH = fontSize + 7;
        const tagX = Math.max(4, Math.min(canvas.width - textW - 4, x));
        const tagY = Math.max(4, y - textH - 2);

        ctx.fillStyle = style.color;
        ctx.fillRect(tagX, tagY, textW, textH);
        ctx.fillStyle = '#090d16';
        ctx.fillText(caption, tagX + 5, tagY + fontSize + 1);
      });
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl, detections, aiDots, overlayMode]);

  return (
    <div className="space-y-2.5">
      <div className={`relative overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center ${maxHeightClass}`}>
        <canvas ref={canvasRef} className={`max-w-full ${maxHeightClass} object-contain`} />
      </div>

      {showLegend && cellSummary && cellSummary.totalCells > 0 && (
        <div className="rounded-xl border border-border/70 bg-muted/25 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">
              AI Cell &amp; Target Markers ({cellSummary.totalCells})
            </span>
            {cellSummary.broodSolidityPct !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  cellSummary.broodSolidityPct >= 75
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                }`}
              >
                Brood Solidity: {cellSummary.broodSolidityPct.toFixed(1)}%
                {cellSummary.broodSolidityPct < 75 ? ' • Colony & Comb Stress Advisory' : ''}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {COMB_CELL_ORDER.filter((cls) => cellSummary.counts[cls] > 0).map((cls) => {
              const meta = COMB_CELL_META[cls];
              const count = cellSummary.counts[cls];
              return (
                <span
                  key={cls}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-card border border-border/60 text-foreground"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block ring-1 ring-white shadow-sm shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>{meta.shortLabel}</span>
                  <span className="font-mono text-muted-foreground">{count}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {showLegend && (!cellSummary || cellSummary.totalCells === 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-[11px] text-muted-foreground">
          {DOT_LEGEND_CATEGORIES.map((cat) => (
            <span key={cat.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block ring-1 ring-white shadow-sm shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              <span>{cat.label}</span>
            </span>
          ))}
        </div>
      )}

      {scientificMetrics && (
        <div className="rounded-xl border border-border bg-muted/25 p-3 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-full font-semibold border ${
                scientificMetrics.optical_quality.gate_passed
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
              }`}
            >
              Optical Gate: {scientificMetrics.optical_quality.gate_passed ? 'PASS' : 'WARN'} (Tenengrad{' '}
              {scientificMetrics.optical_quality.sharpness_tenengrad} • Glare {scientificMetrics.optical_quality.glare_pct}%)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-foreground">
              Varroa ILE: {scientificMetrics.varroa_ile_pct}% (95% CI {scientificMetrics.varroa_ci_95_pct[0]}–{scientificMetrics.varroa_ci_95_pct[1]}%)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-muted-foreground">
              H={scientificMetrics.mean_entropy_bits} bits
            </span>
          </div>
          <p className="text-foreground font-medium">
            COLOSS Tier: <span className="text-amber-500">{scientificMetrics.coloss_tier}</span> —{' '}
            <span className="font-normal text-muted-foreground">{scientificMetrics.coloss_protocol}</span>
          </p>
          <p className="text-[10px] text-muted-foreground leading-snug border-t border-border/60 pt-1.5">
            {scientificMetrics.clinical_disclosure}
          </p>
        </div>
      )}
    </div>
  );
}
