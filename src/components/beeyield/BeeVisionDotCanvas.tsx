import React, { useEffect, useMemo, useRef } from 'react';
import type { BeeDetection, ImageAnalysisResponse, ScientificMetrics } from '@/services/imageAnalysisService';
import { CLINICAL_DISCLOSURE } from '@/lib/beevision-offline-db';
import {
  COMB_CELL_META,
  COMB_CELL_ORDER,
  drawCombCellDots,
  summarizeCombCellDots,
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
  { key: 'healthy', label: 'Healthy / Pollen Bee', color: '#22c55e', halo: 'rgba(34, 197, 94, 0.32)' },
  { key: 'critical', label: 'Varroa / Foulbrood / Robbing', color: '#ef4444', halo: 'rgba(239, 68, 68, 0.35)' },
  { key: 'warning', label: 'Deformed Wing (DWV) / SHB', color: '#f97316', halo: 'rgba(249, 115, 22, 0.35)' },
  { key: 'stress', label: 'Ants / Colony Stress', color: '#eab308', halo: 'rgba(234, 179, 8, 0.35)' },
  { key: 'queen', label: 'Queenless / Brood Issue', color: '#a855f7', halo: 'rgba(168, 85, 247, 0.35)' },
  { key: 'target', label: 'Detected Bee / Target', color: '#3b82f6', halo: 'rgba(59, 130, 246, 0.32)' },
];

export function classifyDotCategory(label?: string | null): DotCategoryStyle {
  const key = (label || '').toLowerCase();
  if (key.includes('healthy') || key.includes('pollen')) return DOT_LEGEND_CATEGORIES[0];
  if (
    key.includes('varroa') ||
    key.includes('foulbrood') ||
    key.includes('robbing') ||
    key.includes('wasp') ||
    key.includes('hornet')
  ) {
    return DOT_LEGEND_CATEGORIES[1];
  }
  if (key.includes('dwv') || key.includes('deformed') || key.includes('beetle') || key.includes('shb')) {
    return DOT_LEGEND_CATEGORIES[2];
  }
  if (key.includes('ant') || key.includes('chalkbrood') || key.includes('warning')) {
    return DOT_LEGEND_CATEGORIES[3];
  }
  if (key.includes('queen') || key.includes('brood')) {
    return DOT_LEGEND_CATEGORIES[4];
  }
  return DOT_LEGEND_CATEGORIES[5];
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
      .join(', ') || '0 localized object boxes';

  const sci = r.scientific_metrics;
  const extVision = vision as ImageAnalysisResponse & {
    brood_solidity_pct?: number | null;
    calibrated_px_per_mm?: number | null;
    layer2_status?: string | null;
    clinical_disclosure?: string | null;
  };
  const lines = [
    `[BeeVision Scientific CV Report]`,
    `Colony Health Score: ${r.health_score}/100 (${r.health_status})`,
    `Localized Detections: ${r.bee_count} (${dotSummary})`,
    `Disease / Colony Indicators: ${diseaseLine}`,
  ];
  if (typeof extVision.brood_solidity_pct === 'number') {
    lines.push(
      `Layer-2 Brood Solidity: ${extVision.brood_solidity_pct.toFixed(1)}%` +
        (typeof extVision.calibrated_px_per_mm === 'number'
          ? ` (auto-calibrated ${extVision.calibrated_px_per_mm.toFixed(1)} px/mm)`
          : '')
    );
  }
  if (sci) {
    const oq = sci.optical_quality;
    const gateLabel =
      oq.gate_evaluated === false || oq.gate_passed === null
        ? 'UNAVAILABLE'
        : oq.gate_passed
          ? 'PASS'
          : 'WARN';
    const sharpText = oq.sharpness_tenengrad !== null ? String(oq.sharpness_tenengrad) : 'N/A';
    const glareText = oq.glare_pct !== null ? `${oq.glare_pct}%` : 'N/A';
    const qText = oq.quality_score !== null ? String(oq.quality_score) : 'N/A';
    lines.push(
      `Optical Quality Gate: ${gateLabel} (Tenengrad=${sharpText}, Glare=${glareText}, Q=${qText})`,
      `Varroa ILE: ${sci.varroa_ile_pct}% (n=${sci.sample_size_n ?? r.bee_count ?? 0}, 95% Wilson CI: ${sci.varroa_ci_95_pct[0]}%–${sci.varroa_ci_95_pct[1]}%)`,
      `Epistemic Uncertainty: H=${sci.mean_entropy_bits} bits (H_norm=${sci.normalized_entropy ?? 0}, TTA σ=${sci.tta_disagreement_std ?? 0}, Margin=${sci.top2_margin ?? 0})`,
      ...(sci.abstained && sci.abstention_reason ? [`Selective Prediction: ABSTAINED — ${sci.abstention_reason}`] : []),
      ...(sci.sample_size_warning ? [`Sample Size Warning: ${sci.sample_size_warning}`] : []),
      `COLOSS BeeBook Tier: ${sci.coloss_tier} — ${sci.coloss_protocol}`,
      `Clinical Disclosure: ${sci.clinical_disclosure}`
    );
  } else {
    lines.push(`Top Recommendations: ${(r.recommendations || []).slice(0, 2).join(' | ')}`);
    if (indicators.length > 0 || extVision.clinical_disclosure) {
      lines.push(`Clinical Disclosure: ${extVision.clinical_disclosure || CLINICAL_DISCLOSURE.en}`);
    }
  }
  return lines.join('\n');
}

interface BeeVisionDotCanvasProps {
  imageUrl: string;
  detections: BeeDetection[];
  /** Strictly from a real comb-cell segmentation model — never synthesized from bee boxes */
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

  // Only compute comb cell summary when REAL comb-cell segmentation annotations are provided
  const realCellSummary = useMemo(
    () => (cellAnnotations && cellAnnotations.length > 0 ? summarizeCombCellDots(cellAnnotations) : null),
    [cellAnnotations]
  );

  // PRD-07 Section 3.2: Always surface verbatim clinical disclosure when Varroa/DWV/brood threats appear
  const hasClinicalScreeningThreat = useMemo(
    () =>
      (detections || []).some((d) =>
        /varroa|mite|dwv|deformed|foulbrood|afb|efb|brood|suspect|lesion/i.test(
          `${d.label || ''} ${d.health || ''}`
        )
      ) || Boolean(realCellSummary && realCellSummary.counts.anomaly > 0),
    [detections, realCellSummary]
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

      // 1. Render real comb-cell segmentation dots ONLY if explicitly provided by a segmentation model
      if ((overlayMode === 'dots' || overlayMode === 'dots_and_boxes') && cellAnnotations && cellAnnotations.length > 0) {
        drawCombCellDots(ctx, cellAnnotations, canvas.width, canvas.height, 0.94);
      }

      // 2. Render real object-detector detections (never fabricated or remapped to comb cells)
      if (!detections?.length) return;

      const minDim = Math.min(canvas.width, canvas.height);
      const lineW = Math.max(2, Math.round(minDim / 240));
      const dotRadius = Math.max(7, Math.round(minDim / 42));
      const haloRadius = Math.round(dotRadius * 1.6);
      const fontSize = Math.max(11, Math.round(minDim / 42));
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

      detections.forEach((det) => {
        const { x, y, width, height } = det.bbox;
        const label = det.health || det.label || 'Bee';
        const detConf = (det.health_confidence ?? det.confidence) || 0;
        const confPct = Math.round(detConf * 100);
        const style = classifyDotCategory(label);

        if (overlayMode === 'boxes' || overlayMode === 'dots_and_boxes') {
          ctx.strokeStyle = style.color;
          ctx.lineWidth = lineW;
          ctx.strokeRect(x, y, width, height);
        }

        if (overlayMode === 'dots' || overlayMode === 'dots_and_boxes') {
          const cx = Math.round(x + width / 2);
          const cy = Math.round(y + height / 2);

          ctx.beginPath();
          ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
          ctx.fillStyle = style.halo;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
          ctx.fillStyle = style.color;
          ctx.fill();
          ctx.lineWidth = Math.max(2, Math.round(dotRadius * 0.22));
          if (detConf < 0.75) {
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#fde047';
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = '#ffffff';
          }
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(det.id), cx, cy + 1);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }

        if (overlayMode === 'boxes' || overlayMode === 'dots_and_boxes') {
          const caption = `#${det.id} ${label} ${confPct}%`;
          const textW = ctx.measureText(caption).width + 10;
          const textH = fontSize + 7;
          const tagX = Math.max(4, Math.min(canvas.width - textW - 4, x));
          const tagY = Math.max(4, y - textH - 2);

          ctx.fillStyle = style.color;
          ctx.fillRect(tagX, tagY, textW, textH);
          ctx.fillStyle = '#090d16';
          ctx.fillText(caption, tagX + 5, tagY + fontSize + 1);
        }
      });
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl, detections, cellAnnotations, overlayMode]);

  return (
    <div className="space-y-2.5">
      <div className={`relative overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center ${maxHeightClass}`}>
        <canvas ref={canvasRef} className={`max-w-full ${maxHeightClass} object-contain`} />
      </div>

      {/* Only show Comb Cell Map when real comb-segmentation annotations exist */}
      {showLegend && realCellSummary && realCellSummary.totalCells > 0 && (
        <div className="rounded-xl border border-border/70 bg-muted/25 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">
              Verified Comb Cell Segmentation ({realCellSummary.totalCells} cells)
            </span>
            {realCellSummary.broodSolidityPct !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                  realCellSummary.broodSolidityPct >= 75
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                }`}
              >
                Brood Solidity: {realCellSummary.broodSolidityPct.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {COMB_CELL_ORDER.filter((cls) => realCellSummary.counts[cls] > 0).map((cls) => {
              const meta = COMB_CELL_META[cls];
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
                  <span className="font-mono text-muted-foreground">{realCellSummary.counts[cls]}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Detection Legend (when object detections exist) */}
      {showLegend && !realCellSummary && detections.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-xs text-muted-foreground">
          {DOT_LEGEND_CATEGORIES.map((cat) => (
            <span key={cat.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block ring-1 ring-white shadow-sm shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              <span>{cat.label}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-amber-500">
            <span className="w-2.5 h-2.5 rounded-full inline-block border border-dashed border-amber-400 shrink-0" />
            <span>Uncertain (&lt;75% conf)</span>
          </span>
        </div>
      )}

      {showLegend && !realCellSummary && detections.length === 0 && scientificMetrics && (
        <p className="text-xs text-muted-foreground px-1">
          No localized object boxes returned (custom YOLO detector weights not mounted or no targets above threshold) — zero simulated dots drawn.
        </p>
      )}

      {scientificMetrics && (
        <div className="rounded-xl border border-border bg-muted/25 p-3 space-y-2 text-xs">
          {scientificMetrics.abstained && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-amber-700 dark:text-amber-300 font-medium leading-snug">
              {scientificMetrics.abstention_reason ||
                'Scientific Abstention: epistemic uncertainty exceeded selective-prediction threshold. Diagnosis withheld.'}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const oq = scientificMetrics.optical_quality;
              const notEvaluated = oq.gate_evaluated === false || oq.gate_passed === null;
              const badgeClass = notEvaluated
                ? 'bg-muted text-muted-foreground border-border'
                : oq.gate_passed
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
              return (
                <span className={`px-2 py-0.5 rounded-full font-semibold border ${badgeClass}`}>
                  Optical Gate: {notEvaluated ? 'N/A' : oq.gate_passed ? 'PASS' : 'WARN'}
                  {!notEvaluated && (
                    <>
                      {' '}
                      (Tenengrad {oq.sharpness_tenengrad ?? '–'} • Glare {oq.glare_pct ?? '–'}%)
                    </>
                  )}
                </span>
              );
            })()}
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-foreground">
              Varroa ILE: {scientificMetrics.varroa_ile_pct}% (n={scientificMetrics.sample_size_n ?? 0}, 95% CI{' '}
              {scientificMetrics.varroa_ci_95_pct[0]}–{scientificMetrics.varroa_ci_95_pct[1]}%)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-muted-foreground">
              H_norm={scientificMetrics.normalized_entropy ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-muted-foreground">
              TTA σ={scientificMetrics.tta_disagreement_std ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-card border border-border font-mono text-muted-foreground">
              Margin={scientificMetrics.top2_margin ?? 0}
            </span>
          </div>
          {scientificMetrics.sample_size_warning && (
            <p className="text-xs text-amber-600 dark:text-amber-400 leading-snug">
              {scientificMetrics.sample_size_warning}
            </p>
          )}
          <p className="text-foreground font-medium">
            COLOSS Tier: <span className="text-amber-500">{scientificMetrics.coloss_tier}</span> —{' '}
            <span className="font-normal text-muted-foreground">{scientificMetrics.coloss_protocol}</span>
          </p>
          <p className="text-xs text-muted-foreground leading-snug border-t border-border/60 pt-1.5">
            {scientificMetrics.clinical_disclosure || CLINICAL_DISCLOSURE.en}
          </p>
        </div>
      )}

      {!scientificMetrics && hasClinicalScreeningThreat && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground leading-snug">
          {CLINICAL_DISCLOSURE.en}
        </div>
      )}
    </div>
  );
}
