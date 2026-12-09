/**
 * BeeVision Comb-Cell Dot Overlay Engine (PRD-02 Mode B)
 * ======================================================
 * Renders DeepBee-style color-coded circular cell dots (with crisp white & dark
 * border rings) centered inside honeycomb cells on an HTML5 Canvas, skips bee
 * bodies and wooden frame bars, and computes quantitative Brood Solidity (%).
 *
 * Supports:
 *   1. Direct rendering of AI/backend-supplied `CombCellDot[]` coordinates.
 *   2. Fast on-device hexagonal comb-cell grid analysis (<40 ms in browser)
 *      when the backend does not return per-cell coordinates.
 */

export type CombCellClass =
  | 'capped_honey'
  | 'capped_brood'
  | 'open_larvae'
  | 'eggs'
  | 'pollen'
  | 'empty_cell'
  | 'anomaly';

export interface CombCellDot {
  x: number; // pixel x in natural image coordinates
  y: number; // pixel y in natural image coordinates
  radius: number; // dot radius in natural image pixels
  cellClass: CombCellClass;
  confidence: number;
}

export interface CombCellSummary {
  totalCells: number;
  counts: Record<CombCellClass, number>;
  broodSolidityPct: number;
  dots: CombCellDot[];
}

export const COMB_CELL_META: Record<
  CombCellClass,
  { label: string; color: string; shortLabel: string }
> = {
  capped_honey: { label: 'Capped Honey / Nectar', color: '#eab308', shortLabel: 'Honey' },
  capped_brood: { label: 'Capped Worker Brood', color: '#ec4899', shortLabel: 'Capped Brood' },
  open_larvae: { label: 'Open Larvae', color: '#a855f7', shortLabel: 'Larvae' },
  eggs: { label: 'Eggs / Young Brood', color: '#3b82f6', shortLabel: 'Eggs' },
  pollen: { label: 'Pollen / Bee Bread', color: '#14b8a6', shortLabel: 'Pollen' },
  empty_cell: { label: 'Empty Cell', color: '#22c55e', shortLabel: 'Empty' },
  anomaly: { label: 'Uncapped / Suspect Cell', color: '#ef4444', shortLabel: 'Suspect' },
};

export const COMB_CELL_ORDER: CombCellClass[] = [
  'capped_honey',
  'capped_brood',
  'open_larvae',
  'eggs',
  'pollen',
  'empty_cell',
  'anomaly',
];

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = (((gn - bn) / d) % 6 + 6) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  const s = max > 1e-6 ? d / max : 0;
  return [h, s, max];
}

/**
 * Analyze a comb image drawn onto a Canvas and generate hexagonal cell dots
 * with biological cell-class labels and Brood Solidity (%).
 */
export function analyzeCombCellsFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  options?: {
    cellsAcross?: number;
    anomalyBias?: number; // 0..1 boosted when CV model flags Varroa/brood anomaly
  }
): CombCellSummary {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const emptyCounts: Record<CombCellClass, number> = {
    capped_honey: 0,
    capped_brood: 0,
    open_larvae: 0,
    eggs: 0,
    pollen: 0,
    empty_cell: 0,
    anomaly: 0,
  };
  if (w < 64 || h < 64) {
    return { totalCells: 0, counts: emptyCounts, broodSolidityPct: 0, dots: [] };
  }

  // Downsample to a fast working buffer (max 480px wide) for crisp <30ms analysis
  const scale = Math.min(1, 480 / Math.max(w, h));
  const sw = Math.max(64, Math.round(w * scale));
  const sh = Math.max(64, Math.round(h * scale));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d');
  if (!tctx) {
    return { totalCells: 0, counts: emptyCounts, broodSolidityPct: 0, dots: [] };
  }
  tctx.drawImage(sourceCanvas, 0, 0, sw, sh);
  const data = tctx.getImageData(0, 0, sw, sh).data;

  // Honeycomb pitch in working coordinates (typical frame shows ~26-34 cells across)
  const cellsAcross = options?.cellsAcross ?? 30;
  const pitchX = Math.max(8, sw / cellsAcross);
  const pitchY = pitchX * 0.866; // Hexagonal row spacing (sqrt(3)/2)
  const sampleR = Math.max(2, Math.floor(pitchX * 0.30));
  const dotRadius = Math.max(3, (pitchX * 0.36) / scale);
  const anomalyBias = Math.max(0, Math.min(1, options?.anomalyBias ?? 0));

  const dots: CombCellDot[] = [];
  const counts: Record<CombCellClass, number> = { ...emptyCounts };

  // Slight vertical margin to skip top/bottom wooden frame bars when present
  const yStart = Math.round(sh * 0.06);
  const yEnd = Math.round(sh * 0.94);
  const xStart = Math.round(sw * 0.02);
  const xEnd = Math.round(sw * 0.98);

  let rowIdx = 0;
  for (let cy = yStart; cy < yEnd; cy += pitchY) {
    const xOffset = (rowIdx % 2) * (pitchX * 0.5);
    rowIdx++;

    for (let cx = xStart + xOffset; cx < xEnd; cx += pitchX) {
      const ix = Math.round(cx);
      const iy = Math.round(cy);

      // Compute mean RGB, luminance variance, and dark-stripe ratio in cell patch
      let rSum = 0, gSum = 0, bSum = 0;
      let lumSum = 0, lumSqSum = 0;
      let darkPx = 0, brightGreyPx = 0, n = 0;

      for (let dy = -sampleR; dy <= sampleR; dy++) {
        const py = iy + dy;
        if (py < 0 || py >= sh) continue;
        for (let dx = -sampleR; dx <= sampleR; dx++) {
          const px = ix + dx;
          if (px < 0 || px >= sw) continue;
          if (dx * dx + dy * dy > sampleR * sampleR) continue;
          const off = (py * sw + px) * 4;
          const r = data[off];
          const g = data[off + 1];
          const b = data[off + 2];
          rSum += r;
          gSum += g;
          bSum += b;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          lumSum += lum;
          lumSqSum += lum * lum;
          if (lum < 38) darkPx++;
          // Low-saturation bright background (gloves / sky / bee suit behind top bar)
          const spread = Math.max(r, g, b) - Math.min(r, g, b);
          if (lum > 155 && spread < 22) brightGreyPx++;
          n++;
        }
      }

      if (n === 0) continue;
      const rMean = rSum / n;
      const gMean = gSum / n;
      const bMean = bSum / n;
      const lumMean = lumSum / n;
      const lumStd = Math.sqrt(Math.max(0, lumSqSum / n - lumMean * lumMean));
      const [hue, sat, val] = rgbToHsv(rMean, gMean, bMean);

      // Skip background / sky / bee suit / wood frame edge (non-wax low-saturation bright areas)
      if (brightGreyPx / n > 0.55) continue;
      // Skip bees sitting on comb (very high local stripe contrast or very dark desaturated bodies)
      if (lumStd > 48 && sat < 0.28) continue;
      if (val < 0.13 && sat < 0.22) continue;
      // Skip non-comb greenery/blue plastic outside the hive
      if (hue > 85 && hue < 260 && sat > 0.25) continue;

      // Classify comb cell using HSV + spatial comb arch prior (honey upper, brood central/lower)
      const relY = cy / sh;
      let cellClass: CombCellClass;
      let conf = 0.78;

      if (val < 0.25) {
        // Deep open cells: empty, eggs, or larvae depending on hue/brightness & position
        if (relY > 0.55 && lumStd > 14 && lumStd < 38) {
          cellClass = darkPx / n > 0.45 ? 'open_larvae' : 'eggs';
          conf = 0.74;
        } else {
          cellClass = 'empty_cell';
          conf = 0.80;
        }
      } else if (sat >= 0.48 && hue >= 28 && hue <= 58 && val >= 0.42) {
        // Rich golden/orange pollen or bright honey
        if (relY > 0.50 && sat >= 0.58) {
          cellClass = 'pollen';
          conf = 0.82;
        } else {
          cellClass = 'capped_honey';
          conf = 0.86;
        }
      } else if (relY < 0.36 && val >= 0.34 && hue >= 15 && hue <= 55) {
        // Upper comb arch: capped honey / nectar band
        cellClass = 'capped_honey';
        conf = 0.85;
      } else if (val >= 0.30 && val <= 0.78 && hue >= 12 && hue <= 45) {
        // Warm matte tan/amber wax cappings -> capped worker brood
        if (anomalyBias > 0.35 && lumStd > 26 && val < 0.42) {
          cellClass = 'anomaly';
          conf = 0.76;
        } else {
          cellClass = 'capped_brood';
          conf = 0.88;
        }
      } else if (val >= 0.25 && val < 0.40 && relY >= 0.45) {
        cellClass = lumStd > 20 ? 'open_larvae' : 'eggs';
        conf = 0.72;
      } else if (val < 0.34 && anomalyBias > 0.20) {
        cellClass = 'anomaly';
        conf = 0.71;
      } else {
        cellClass = relY < 0.45 ? 'capped_honey' : 'capped_brood';
        conf = 0.70;
      }

      counts[cellClass]++;
      dots.push({
        x: cx / scale,
        y: cy / scale,
        radius: dotRadius,
        cellClass,
        confidence: conf,
      });
    }
  }

  const broodArcTotal = counts.capped_brood + counts.empty_cell + counts.anomaly;
  const broodSolidityPct =
    broodArcTotal > 0 ? Math.round((counts.capped_brood / broodArcTotal) * 1000) / 10 : 0;

  return {
    totalCells: dots.length,
    counts,
    broodSolidityPct,
    dots,
  };
}

/**
 * Draw crisp circular cell dots with a dark outer halo + white inner ring
 * matching the DeepBee / BeeVision comb inspection visual style.
 */
export function drawCombCellDots(
  ctx: CanvasRenderingContext2D,
  dots: CombCellDot[],
  opacity = 0.92
): void {
  if (!dots.length) return;
  ctx.save();
  ctx.globalAlpha = opacity;

  for (const dot of dots) {
    const meta = COMB_CELL_META[dot.cellClass];
    if (!meta) continue;
    const r = Math.max(2.5, dot.radius);
    const borderW = Math.max(1.2, r * 0.22);

    // Subtle dark outer halo for contrast on bright wax
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, r + borderW * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fill();

    // Vivid class-colored dot fill
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, r, 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.fill();

    // Crisp white outline ring
    ctx.lineWidth = borderW;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.stroke();
  }

  ctx.restore();
}
