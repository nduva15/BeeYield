/**
 * BeeVision Comb-Cell Dot Renderer (PRD-02 Mode B)
 * =================================================
 * Pure renderer for AI/CV-detected comb cell annotations (`CombCellDot[]`).
 * Draws crisp white-ringed circular dots strictly from model outputs — never
 * fabricates or guesses synthetic grid dots on the client.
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
  x: number; // pixel x (or normalized 0..1 when normalized=true)
  y: number; // pixel y (or normalized 0..1 when normalized=true)
  radius?: number;
  cellClass: CombCellClass;
  confidence: number;
  normalized?: boolean;
}

export interface CombCellSummary {
  totalCells: number;
  counts: Record<CombCellClass, number>;
  broodSolidityPct: number | null;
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

export function summarizeCombCellDots(dots: CombCellDot[]): CombCellSummary {
  const counts: Record<CombCellClass, number> = {
    capped_honey: 0,
    capped_brood: 0,
    open_larvae: 0,
    eggs: 0,
    pollen: 0,
    empty_cell: 0,
    anomaly: 0,
  };
  for (const dot of dots) {
    if (dot.cellClass in counts) {
      counts[dot.cellClass]++;
    }
  }
  const broodArcTotal = counts.capped_brood + counts.empty_cell + counts.anomaly;
  const broodSolidityPct =
    broodArcTotal > 0 ? Math.round((counts.capped_brood / broodArcTotal) * 1000) / 10 : null;
  return {
    totalCells: dots.length,
    counts,
    broodSolidityPct,
  };
}

/**
 * Draw crisp circular cell dots with a dark outer halo + white inner ring
 * strictly at AI/CV-detected coordinates.
 */
export function drawCombCellDots(
  ctx: CanvasRenderingContext2D,
  dots: CombCellDot[],
  canvasWidth: number,
  canvasHeight: number,
  opacity = 0.92
): void {
  if (!dots.length) return;
  const defaultRadius = Math.max(4, Math.min(canvasWidth, canvasHeight) * 0.011);

  ctx.save();
  ctx.globalAlpha = opacity;

  for (const dot of dots) {
    const meta = COMB_CELL_META[dot.cellClass];
    if (!meta) continue;
    const cx = dot.normalized ? dot.x * canvasWidth : dot.x;
    const cy = dot.normalized ? dot.y * canvasHeight : dot.y;
    const r = Math.max(3, dot.radius ?? defaultRadius);
    const borderW = Math.max(1.2, r * 0.22);

    // Subtle dark outer halo for contrast on bright wax
    ctx.beginPath();
    ctx.arc(cx, cy, r + borderW * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fill();

    // Vivid class-colored dot fill
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.fill();

    // Crisp white outline ring (dashed amber if model confidence < 75%)
    ctx.lineWidth = borderW;
    if (dot.confidence < 0.75) {
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = '#fde047';
    } else {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}
