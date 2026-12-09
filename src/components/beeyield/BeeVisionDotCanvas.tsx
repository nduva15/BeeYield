import React, { useEffect, useRef } from 'react';
import type { BeeDetection, ImageAnalysisResponse, ScientificMetrics } from '@/services/imageAnalysisService';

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
  { key: 'hive', label: 'Hive / Bee Target', color: '#3b82f6', halo: 'rgba(59, 130, 246, 0.32)' },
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
  scientificMetrics?: ScientificMetrics | null;
  overlayMode?: VisionOverlayMode;
  maxHeightClass?: string;
  showLegend?: boolean;
}

export default function BeeVisionDotCanvas({
  imageUrl,
  detections,
  scientificMetrics,
  overlayMode = 'dots_and_boxes',
  maxHeightClass = 'max-h-[460px]',
  showLegend = true,
}: BeeVisionDotCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      if (overlayMode === 'none' || !detections?.length) return;

      const minDim = Math.min(canvas.width, canvas.height);
      const lineW = Math.max(2, Math.round(minDim / 240));
      const dotRadius = Math.max(8, Math.round(minDim / 38));
      const haloRadius = Math.round(dotRadius * 1.65);
      const fontSize = Math.max(11, Math.round(minDim / 42));
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

      detections.forEach((det) => {
        const { x, y, width, height } = det.bbox;
        const label = det.health || det.label || 'Bee';
        const confPct = Math.round(((det.health_confidence ?? det.confidence) || 0) * 100);
        const style = classifyDotCategory(label);

        // Optional bounding box outline
        if (overlayMode === 'boxes' || overlayMode === 'dots_and_boxes') {
          ctx.strokeStyle = style.color;
          ctx.lineWidth = lineW;
          ctx.strokeRect(x, y, width, height);
        }

        // Colored dot marker at detection center
        if (overlayMode === 'dots' || overlayMode === 'dots_and_boxes') {
          const cx = Math.round(x + width / 2);
          const cy = Math.round(y + height / 2);

          // Translucent halo ring
          ctx.beginPath();
          ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
          ctx.fillStyle = style.halo;
          ctx.fill();

          // Crisp colored dot with confidence-aware ring (solid >= 75%, dashed amber if uncertain)
          const detConf = (det.health_confidence ?? det.confidence) || 0;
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

          // Index number inside dot
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(det.id), cx, cy + 1);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }

        // Compact pill label near top-left of region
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
  }, [imageUrl, detections, overlayMode]);

  return (
    <div className="space-y-2.5">
      <div className={`relative overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center ${maxHeightClass}`}>
        <canvas ref={canvasRef} className={`max-w-full ${maxHeightClass} object-contain`} />
      </div>
      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-[11px] text-muted-foreground">
          {DOT_LEGEND_CATEGORIES.map((cat) => (
            <span key={cat.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block ring-2 ring-white/40 shrink-0"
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
