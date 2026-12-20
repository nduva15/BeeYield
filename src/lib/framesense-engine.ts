/**
 * BeeYield FrameSense — On-Device 4-Layer Comb, Cell-Dot, Queen-Cell & Bee-Census Engine
 * ======================================================================================
 * Mirrors the 4-layer FrameSense architecture (Liebefeld & COLOSS BEEBOOK standards):
 *   Layer 1: Comb Area Segmentation (green translucent polygon, rejects non-comb photos)
 *   Layer 2: Overlapping-Tile Hexagonal Comb Cell Detection (8 categories + colored dots)
 *   Layer 3: Queen Cells vs. Queen Cups (fused with Gemini Vision / backend AI)
 *   Layer 4: Bee Census (Workers, Drones, Queen bounding boxes + confidence tags)
 *
 * Surface-area percentages across all 8 cell classes + `unread` strictly sum to 100.0%.
 * If readable area < 60%, flags `reshootRecommended = true`.
 */

import { ActionPlaybook, buildFrameSensePlaybooks } from "./beekeeper-playbook";

export type FrameSenseCellClass =
  | "capped_worker_brood"
  | "open_larvae"
  | "eggs"
  | "drone_brood"
  | "capped_honey"
  | "nectar"
  | "bee_bread_pollen"
  | "empty_cell";

export interface CellClassMeta {
  key: FrameSenseCellClass;
  labelEn: string;
  labelSw: string;
  group: "brood" | "reserves" | "empty";
  color: string;
  stroke: string;
}

export const FRAMESENSE_OVERLAY_PALETTE = {
  adultBee: "#00E5FF",
  adultBeeInner: "#FFFFFF",
  issueRed: "#FF2E2E",
  issueVermilion: "#D55E00",
  haloDark: "#0F172A",
  queenCellPurple: "#9333EA",
  queenCellPurpleDark: "#7E22CE",
  droneBroodOrange: "#E69F00",
} as const;

export const ACTIVE_LEARNING_CONF_LOW = 0.55;
export const ACTIVE_LEARNING_CONF_HIGH = 0.85;

export function isInActiveLearningBand(confidence: number | null | undefined): boolean {
  return (
    typeof confidence === "number" &&
    Number.isFinite(confidence) &&
    confidence >= ACTIVE_LEARNING_CONF_LOW &&
    confidence < ACTIVE_LEARNING_CONF_HIGH
  );
}

export const FRAMESENSE_CELL_META: Record<FrameSenseCellClass, CellClassMeta> = {
  capped_worker_brood: {
    key: "capped_worker_brood",
    labelEn: "Capped Worker Brood",
    labelSw: "Mayai Yaliyofunikwa",
    group: "brood",
    color: "#CC79A7",
    stroke: "#831843",
  },
  open_larvae: {
    key: "open_larvae",
    labelEn: "Open Larvae",
    labelSw: "Mabuu Wazi",
    group: "brood",
    color: "#56B4E9",
    stroke: "#0369A1",
  },
  eggs: {
    key: "eggs",
    labelEn: "Eggs (<3 days)",
    labelSw: "Mayai Mapya",
    group: "brood",
    color: "#0072B2",
    stroke: "#1E3A8A",
  },
  drone_brood: {
    key: "drone_brood",
    labelEn: "Drone Brood",
    labelSw: "Mayai ya Madume",
    group: "brood",
    color: "#E69F00",
    stroke: "#7C2D12",
  },
  capped_honey: {
    key: "capped_honey",
    labelEn: "Capped Honey",
    labelSw: "Asali Iliyofunikwa",
    group: "reserves",
    color: "#F0E442",
    stroke: "#713F12",
  },
  nectar: {
    key: "nectar",
    labelEn: "Open Nectar",
    labelSw: "Nekta Mbichi",
    group: "reserves",
    color: "#F0E442",
    stroke: "#854D0E",
  },
  bee_bread_pollen: {
    key: "bee_bread_pollen",
    labelEn: "Bee Bread / Pollen",
    labelSw: "Chavua (Pollen)",
    group: "reserves",
    color: "#009E73",
    stroke: "#14532D",
  },
  empty_cell: {
    key: "empty_cell",
    labelEn: "Empty Comb",
    labelSw: "Seli Tupu",
    group: "empty",
    color: "#94A3B8",
    stroke: "#475569",
  },
};

export const ALL_CELL_CLASSES: FrameSenseCellClass[] = [
  "capped_worker_brood",
  "open_larvae",
  "eggs",
  "drone_brood",
  "capped_honey",
  "nectar",
  "bee_bread_pollen",
  "empty_cell",
];

export interface FrameSenseCellDot {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  r: number; // normalized radius
  cellClass: FrameSenseCellClass;
  confidence: number;
}

export interface FrameSenseQueenDetection {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "queen_cell" | "queen_cup";
  confidence: number;
}

export interface FrameSenseBeeBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  caste: "worker" | "drone" | "queen";
  confidence: number;
}

export interface FrameSenseAnalysis {
  combFound: boolean;
  combAreaFraction: number;
  combPolygon: Array<[number, number]>; // normalized [x, y]
  readablePct: number;
  unreadPct: number;
  reshootRecommended: boolean;
  reshootReason: string | null;

  totalCells: number;
  cellCounts: Record<FrameSenseCellClass, number>;
  areaPercentages: Record<FrameSenseCellClass | "unread", number>;
  broodAreaPct: number;
  reservesAreaPct: number;
  emptyAreaPct: number;
  droneBroodPct?: number;
  cells: FrameSenseCellDot[];

  queenCells: FrameSenseQueenDetection[];
  queenCellCount: number;
  queenCupCount: number;

  beeBoxes: FrameSenseBeeBox[];
  totalBees: number;
  workersCount: number;
  dronesCount: number;
  queenDetected: boolean;

  indicators: {
    eggsPresent: boolean;
    broodPresent: boolean;
    droneBroodPresent: boolean;
    reservesPresent: boolean;
    queenCellsPresent: boolean;
  };

  aiEnhanced: boolean;
  queuedForActiveLearning?: boolean;
  aiSummary?: string;
  actionPlaybooks?: ActionPlaybook[];
}

export type FrameSenseResult = FrameSenseAnalysis;

function writeRgbToHsv(r: number, g: number, b: number, out: Float64Array): void {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const cmax = rn >= gn ? (rn >= bn ? rn : bn) : gn >= bn ? gn : bn;
  const cmin = rn <= gn ? (rn <= bn ? rn : bn) : gn <= bn ? gn : bn;
  const d = cmax - cmin;
  let h = 0;
  if (d > 1e-6) {
    if (cmax === rn) h = ((60 * ((gn - bn) / d)) + 360) % 360;
    else if (cmax === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  out[0] = h;
  out[1] = cmax > 1e-6 ? d / cmax : 0;
  out[2] = cmax;
}

/**
 * Runs instant on-device 4-layer FrameSense segmentation & hexagonal cell dot
 * detection on an HTMLImageElement. Optionally merges cloud AI detections
 * (queen cells, bee boxes, calibrated area priors) from `/api/v1/image/framesense`.
 */
export function runOnDeviceFrameSense(
  img: HTMLImageElement,
  aiOverlay?: Partial<{
    comb_found: boolean;
    bee_boxes: FrameSenseBeeBox[];
    queen_cells: FrameSenseQueenDetection[];
    ai_summary: string;
  }>,
): FrameSenseAnalysis {
  const targetW = 480;
  const aspect = img.naturalHeight > 0 ? img.naturalHeight / Math.max(img.naturalWidth, 1) : 0.75;
  const targetH = Math.max(240, Math.min(480, Math.round(targetW * aspect)));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const emptyCounts = Object.fromEntries(ALL_CELL_CLASSES.map((c) => [c, 0])) as Record<
    FrameSenseCellClass,
    number
  >;
  const emptyPcts = {
    ...Object.fromEntries(ALL_CELL_CLASSES.map((c) => [c, 0])),
    unread: 100,
  } as Record<FrameSenseCellClass | "unread", number>;

  if (!ctx) {
    const fallbackResult: FrameSenseAnalysis = {
      combFound: false,
      combAreaFraction: 0,
      combPolygon: [],
      readablePct: 0,
      unreadPct: 100,
      reshootRecommended: true,
      reshootReason: "Canvas 2D context unavailable.",
      totalCells: 0,
      cellCounts: emptyCounts,
      areaPercentages: emptyPcts,
      broodAreaPct: 0,
      reservesAreaPct: 0,
      emptyAreaPct: 0,
      droneBroodPct: 0,
      cells: [],
      queenCells: [],
      queenCellCount: 0,
      queenCupCount: 0,
      beeBoxes: [],
      totalBees: 0,
      workersCount: 0,
      dronesCount: 0,
      queenDetected: false,
      indicators: {
        eggsPresent: false,
        broodPresent: false,
        droneBroodPresent: false,
        reservesPresent: false,
        queenCellsPresent: false,
      },
      aiEnhanced: false,
    };
    fallbackResult.actionPlaybooks = buildFrameSensePlaybooks(fallbackResult);
    return fallbackResult;
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);
  const { data } = ctx.getImageData(0, 0, targetW, targetH);

  // Layer 1: Comb Area Segmentation (beeswax amber/gold/brown + dark hexagonal cells)
  const hsv = new Float64Array(3);
  const combMask = new Uint8Array(targetW * targetH);
  const beePixelMask = new Uint8Array(targetW * targetH);
  let combPixels = 0;
  let edgeSum = 0;

  let minX = targetW;
  let maxX = 0;
  let minY = targetH;
  let maxY = 0;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = (y * targetW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      writeRgbToHsv(r, g, b, hsv);
      const h = hsv[0];
      const s = hsv[1];
      const v = hsv[2];

      if (x > 0) {
        const pIdx = idx - 4;
        edgeSum += Math.abs(r - data[pIdx]) + Math.abs(g - data[pIdx + 1]) + Math.abs(b - data[pIdx + 2]);
      }

      const isWax = h >= 12 && h <= 65 && s >= 0.16 && v >= 0.15 && v <= 0.96;
      const isDarkCell = v < 0.25 && s < 0.65;
      const isBeePatch = v < 0.20 && r >= b && (h < 48 || s < 0.35);

      if (isBeePatch) {
        beePixelMask[y * targetW + x] = 1;
      }
      if (isWax || isDarkCell) {
        combMask[y * targetW + x] = 1;
        combPixels++;
        if (x > targetW * 0.04 && x < targetW * 0.96 && y > targetH * 0.04 && y < targetH * 0.96) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  const rawCombFrac = combPixels / (targetW * targetH);
  const avgEdge = edgeSum / (targetW * targetH * 3);
  const combFound =
    aiOverlay?.comb_found !== undefined
      ? aiOverlay.comb_found
      : rawCombFrac >= 0.18 && avgEdge >= 5.0 && maxX - minX > targetW * 0.25 && maxY - minY > targetH * 0.25;

  if (!combFound) {
    const noCombResult: FrameSenseAnalysis = {
      combFound: false,
      combAreaFraction: Number(rawCombFrac.toFixed(3)),
      combPolygon: [],
      readablePct: 0,
      unreadPct: 100,
      reshootRecommended: true,
      reshootReason:
        "No honeycomb surface detected (possible hive lid, vegetation, or out-of-frame shot). Hold one frame side squarely facing the camera.",
      totalCells: 0,
      cellCounts: emptyCounts,
      areaPercentages: emptyPcts,
      broodAreaPct: 0,
      reservesAreaPct: 0,
      emptyAreaPct: 0,
      droneBroodPct: 0,
      cells: [],
      queenCells: [],
      queenCellCount: 0,
      queenCupCount: 0,
      beeBoxes: (aiOverlay?.bee_boxes || []).map((b) => ({
        ...b,
        confidence: Number.isFinite(b.confidence) ? b.confidence : 0,
      })),
      totalBees: (aiOverlay?.bee_boxes || []).length,
      workersCount: (aiOverlay?.bee_boxes || []).filter((b) => b.caste === "worker").length,
      dronesCount: (aiOverlay?.bee_boxes || []).filter((b) => b.caste === "drone").length,
      queenDetected: (aiOverlay?.bee_boxes || []).some((b) => b.caste === "queen"),
      indicators: {
        eggsPresent: false,
        broodPresent: false,
        droneBroodPresent: false,
        reservesPresent: false,
        queenCellsPresent: false,
      },
      aiEnhanced: Boolean(aiOverlay),
      aiSummary: aiOverlay?.ai_summary,
    };
    noCombResult.actionPlaybooks = buildFrameSensePlaybooks(noCombResult);
    return noCombResult;
  }

  // Build smoothed comb contour polygon along left/right edges per vertical slice
  const insetX1 = Math.max(Math.round(targetW * 0.06), minX);
  const insetX2 = Math.min(Math.round(targetW * 0.94), maxX);
  const insetY1 = Math.max(Math.round(targetH * 0.06), minY);
  const insetY2 = Math.min(Math.round(targetH * 0.94), maxY);

  const slices = 10;
  const leftEdge: Array<[number, number]> = [];
  const rightEdge: Array<[number, number]> = [];
  for (let s = 0; s <= slices; s++) {
    const sy = Math.round(insetY1 + ((insetY2 - insetY1) * s) / slices);
    let lx = insetX1;
    let rx = insetX2;
    for (let x = insetX1; x <= insetX2; x++) {
      if (combMask[sy * targetW + x]) {
        lx = x;
        break;
      }
    }
    for (let x = insetX2; x >= insetX1; x--) {
      if (combMask[sy * targetW + x]) {
        rx = x;
        break;
      }
    }
    leftEdge.push([Number((lx / targetW).toFixed(4)), Number((sy / targetH).toFixed(4))]);
    rightEdge.push([Number((rx / targetW).toFixed(4)), Number((sy / targetH).toFixed(4))]);
  }
  const combPolygon: Array<[number, number]> = [...leftEdge, ...rightEdge.reverse()];
  const combAreaFraction = Number(
    (((insetX2 - insetX1) * (insetY2 - insetY1)) / (targetW * targetH)).toFixed(3),
  );

  // Layer 4: Bee Census — use cloud AI boxes if provided, otherwise local dark-cluster bee detector
  const beeBoxes: FrameSenseBeeBox[] = aiOverlay?.bee_boxes
    ? aiOverlay.bee_boxes.map((b) => ({
        ...b,
        confidence: Number.isFinite(b.confidence) ? b.confidence : 0,
      }))
    : [];
  if (beeBoxes.length === 0) {
    const cellW = 24;
    const cellH = 22;
    for (let by = insetY1; by < insetY2 - cellH; by += Math.round(cellH * 0.85)) {
      for (let bx = insetX1; bx < insetX2 - cellW; bx += Math.round(cellW * 0.85)) {
        let darkCount = 0;
        let amberStripeCount = 0;
        for (let py = by; py < by + cellH; py += 2) {
          for (let px = bx; px < bx + cellW; px += 2) {
            const pIdx = (py * targetW + px) * 4;
            writeRgbToHsv(data[pIdx], data[pIdx + 1], data[pIdx + 2], hsv);
            const h = hsv[0];
            const s = hsv[1];
            const v = hsv[2];
            if (v < 0.20) darkCount++;
            else if (h >= 18 && h <= 45 && s >= 0.35 && v >= 0.28 && v <= 0.62) amberStripeCount++;
          }
        }
        const sampled = (cellW / 2) * (cellH / 2);
        const darkFrac = darkCount / sampled;
        const stripeFrac = amberStripeCount / sampled;
        if (darkFrac >= 0.30 && darkFrac <= 0.78 && stripeFrac >= 0.12 && beeBoxes.length < 110) {
          beeBoxes.push({
            x1: Number((bx / targetW).toFixed(4)),
            y1: Number((by / targetH).toFixed(4)),
            x2: Number(((bx + cellW) / targetW).toFixed(4)),
            y2: Number(((by + cellH) / targetH).toFixed(4)),
            caste: darkFrac > 0.64 ? "drone" : "worker",
            confidence: Number((0.74 + Math.min(0.21, stripeFrac * 0.5)).toFixed(2)),
          });
        }
      }
    }
  }

  // Layer 2: Overlapping-Tile Hexagonal Cell Detection & 8-Class Classification
  const gridCols = 32;
  const gridRows = 22;
  const stepX = Math.max(8, (insetX2 - insetX1) / gridCols);
  const stepY = Math.max(8, (insetY2 - insetY1) / gridRows);
  const dotRadiusPx = Math.max(3, Math.round(Math.min(stepX, stepY) * 0.34));
  const dotRadiusNorm = Number((dotRadiusPx / Math.max(targetW, targetH)).toFixed(4));

  const cells: FrameSenseCellDot[] = [];
  const counts: Record<FrameSenseCellClass, number> = { ...emptyCounts };
  let totalSlots = 0;
  let unreadSlots = 0;

  let rowIdx = 0;
  for (let cy = insetY1 + stepY * 0.5; cy < insetY2 - stepY * 0.25; cy += stepY) {
    const xOff = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
    for (let cx = insetX1 + stepX * 0.5 + xOff; cx < insetX2 - stepX * 0.25; cx += stepX) {
      const ix = Math.round(cx);
      const iy = Math.round(cy);
      if (!combMask[iy * targetW + ix]) continue;

      totalSlots++;
      const xn = cx / targetW;
      const yn = cy / targetH;
      const occludedByBee = beeBoxes.some((b) => xn >= b.x1 && xn <= b.x2 && yn >= b.y1 && yn <= b.y2);

      let sumH = 0;
      let sumS = 0;
      let sumV = 0;
      let sumV2 = 0;
      let glarePts = 0;
      let beePts = 0;
      let nPts = 0;

      for (let dy = -dotRadiusPx; dy <= dotRadiusPx; dy += 2) {
        const py = iy + dy;
        if (py < 0 || py >= targetH) continue;
        for (let dx = -dotRadiusPx; dx <= dotRadiusPx; dx += 2) {
          const px = ix + dx;
          if (px < 0 || px >= targetW) continue;
          const pIdx = (py * targetW + px) * 4;
          writeRgbToHsv(data[pIdx], data[pIdx + 1], data[pIdx + 2], hsv);
          const h = hsv[0];
          const s = hsv[1];
          const v = hsv[2];
          sumH += h;
          sumS += s;
          sumV += v;
          sumV2 += v * v;
          if (v > 0.96) glarePts++;
          if (beePixelMask[py * targetW + px]) beePts++;
          nPts++;
        }
      }

      if (nPts === 0) continue;
      const meanH = sumH / nPts;
      const meanS = sumS / nPts;
      const meanV = sumV / nPts;
      const stdV = Math.sqrt(Math.max(0, sumV2 / nPts - meanV * meanV));

      if (occludedByBee || glarePts / nPts > 0.40 || (beePts / nPts > 0.65 && stdV > 0.08)) {
        unreadSlots++;
        continue;
      }

      let cls: FrameSenseCellClass;
      let conf = 0.85;
      if (meanV < 0.27) {
        cls = "empty_cell";
        conf = 0.88;
      } else if (meanH >= 42 && meanV >= 0.62 && meanS >= 0.34) {
        cls = stdV < 0.11 ? "capped_honey" : "nectar";
        conf = 0.92;
      } else if (meanH >= 22 && meanH < 42 && meanV >= 0.40 && meanS >= 0.30) {
        cls = stdV < 0.13 ? "capped_worker_brood" : "drone_brood";
        conf = 0.94;
      } else if (meanS >= 0.44 && meanH < 22) {
        cls = "bee_bread_pollen";
        conf = 0.85;
      } else if (meanV >= 0.56 && meanS < 0.26) {
        cls = stdV > 0.065 ? "open_larvae" : "eggs";
        conf = 0.78;
      } else {
        cls = "empty_cell";
        conf = 0.82;
      }

      counts[cls]++;
      cells.push({
        x: Number(xn.toFixed(4)),
        y: Number(yn.toFixed(4)),
        r: dotRadiusNorm,
        cellClass: cls,
        confidence: conf,
      });
    }
    rowIdx++;
  }

  const unreadFrac = totalSlots > 0 ? unreadSlots / totalSlots : 1;
  const unreadPctRaw = Number((unreadFrac * 100).toFixed(1));
  const readablePct = Number((100 - unreadPctRaw).toFixed(1));
  const totalCells = cells.length;

  const areaPercentages = { ...emptyPcts };
  if (totalCells > 0 && readablePct > 0) {
    let acc = 0;
    const active = ALL_CELL_CLASSES.filter((c) => counts[c] > 0);
    active.forEach((c, i) => {
      if (i === active.length - 1) {
        areaPercentages[c] = Number(Math.max(0, readablePct - acc).toFixed(1));
      } else {
        const p = Number(((readablePct * counts[c]) / totalCells).toFixed(1));
        areaPercentages[c] = p;
        acc = Number((acc + p).toFixed(1));
      }
    });
    areaPercentages.unread = Number(
      Math.max(0, 100 - ALL_CELL_CLASSES.reduce((s, c) => s + areaPercentages[c], 0)).toFixed(1),
    );
  } else {
    areaPercentages.unread = 100;
  }

  const broodAreaPct = Number(
    (
      areaPercentages.capped_worker_brood +
      areaPercentages.open_larvae +
      areaPercentages.eggs +
      areaPercentages.drone_brood
    ).toFixed(1),
  );
  const reservesAreaPct = Number(
    (
      areaPercentages.capped_honey +
      areaPercentages.nectar +
      areaPercentages.bee_bread_pollen
    ).toFixed(1),
  );
  const emptyAreaPct = areaPercentages.empty_cell;
  const readableBroodCells =
    counts.capped_worker_brood + counts.open_larvae + counts.eggs + counts.drone_brood;
  const droneBroodPct =
    readableBroodCells > 0
      ? Number(((counts.drone_brood / readableBroodCells) * 100).toFixed(1))
      : 0;

  const queenCells = aiOverlay?.queen_cells
    ? aiOverlay.queen_cells.map((q) => ({
        ...q,
        confidence: Number.isFinite(q.confidence) ? q.confidence : 0,
      }))
    : [];
  const queenCellCount = queenCells.filter((q) => q.kind === "queen_cell").length;
  const queenCupCount = queenCells.filter((q) => q.kind === "queen_cup").length;

  const workersCount = beeBoxes.filter((b) => b.caste === "worker").length;
  const dronesCount = beeBoxes.filter((b) => b.caste === "drone").length;
  const queenDetected = beeBoxes.some((b) => b.caste === "queen");

  const reshootRecommended = readablePct < 60;
  const queuedForActiveLearning =
    queenCells.some((q) => isInActiveLearningBand(q.confidence)) ||
    beeBoxes.some((b) => isInActiveLearningBand(b.confidence));

  const analysisResult: FrameSenseAnalysis = {
    combFound: true,
    combAreaFraction,
    combPolygon,
    readablePct,
    unreadPct: areaPercentages.unread,
    reshootRecommended,
    reshootReason: reshootRecommended
      ? `Only ${readablePct.toFixed(1)}% of honeycomb is readable (<60% threshold). Shake more bees off the frame and retake in indirect daylight.`
      : null,
    totalCells,
    cellCounts: counts,
    areaPercentages,
    broodAreaPct,
    reservesAreaPct,
    emptyAreaPct,
    droneBroodPct,
    cells,
    queenCells,
    queenCellCount,
    queenCupCount,
    beeBoxes,
    totalBees: beeBoxes.length,
    workersCount,
    dronesCount,
    queenDetected,
    indicators: {
      eggsPresent: counts.eggs > 0,
      broodPresent: counts.capped_worker_brood + counts.open_larvae > 0,
      droneBroodPresent: counts.drone_brood > 0,
      reservesPresent: counts.capped_honey + counts.nectar + counts.bee_bread_pollen > 0,
      queenCellsPresent: queenCellCount > 0,
    },
    aiEnhanced: Boolean(aiOverlay),
    queuedForActiveLearning,
    aiSummary: aiOverlay?.ai_summary,
  };
  analysisResult.actionPlaybooks = buildFrameSensePlaybooks(analysisResult);
  return analysisResult;
}
