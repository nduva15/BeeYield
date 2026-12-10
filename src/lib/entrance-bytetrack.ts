/**
 * PRD-09 Browser-Native BeeTrack v2.0 Multi-Object Tracker (TypeScript)
 * =====================================================================
 * Mirrors `services/ml-api/app/tracker.py` for offline / WebGPU / WASM
 * client-side hive-entrance tracking (zero backend latency, zero upload bandwidth).
 *
 * Implements:
 *  - Constant-velocity prediction + 2-stage ByteTrack association
 *    (high-conf >= 0.45 + low-conf 0.15..0.45 motion-blur recovery)
 *  - Hysteresis-band Virtual Entrance Gate (IN / OUT / Guard-Fanning)
 *  - A. m. scutellata biological ruler (11.5 mm) px/mm auto-calibration
 *  - Physical resolution gating (1.5 traffic, 2.0 wasp, 3.0 pollen, 5.0 macro mite)
 *  - Temporal k-of-n track-level attribute voting & kinematic tortuosity
 */

import type { BeeDetection, EntranceTrackResponse } from "@/services/imageAnalysisService";

export const SCUTELLATA_WORKER_LENGTH_MM = 11.5;
export const MIN_PX_PER_MM_TRAFFIC = 1.5;
export const MIN_PX_PER_MM_PREDATOR = 2.0;
export const MIN_PX_PER_MM_POLLEN = 3.0;
export const MIN_PX_PER_MM_MACRO_MITE = 5.0;

export interface EntranceGateConfig {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  inwardSide: "top" | "bottom" | "left" | "right";
}

export interface BrowserTrackerOptions {
  fps?: number;
  imageWidth?: number;
  imageHeight?: number;
  gate?: EntranceGateConfig;
  explicitPxPerMm?: number | null;
  iouThreshold?: number;
  highConfThresh?: number;
  lowConfThresh?: number;
  minHits?: number;
}

interface InternalTrack {
  trackId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  hits: number;
  age: number;
  missed: number;
  labels: string[];
  healthTags: string[];
  confidences: number[];
  healthConfidences: number[];
  centroids: Array<[number, number]>;
  maxConfidence: number;
  lastConfirmedSide: -1 | 0 | 1;
  crossedIn: boolean;
  crossedOut: boolean;
}

function bboxIoU(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const inter = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
  if (inter <= 0) return 0;
  const areaA = Math.max(1, a.width * a.height);
  const areaB = Math.max(1, b.width * b.height);
  return inter / (areaA + areaB - inter);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? 0.5 * (sorted[mid - 1] + sorted[mid])
    : sorted[mid];
}

function signedGateDistancePx(
  gate: EntranceGateConfig,
  cx: number,
  cy: number,
  imgW: number,
  imgH: number
): number {
  const p1x = gate.x1 * imgW;
  const p1y = gate.y1 * imgH;
  const p2x = gate.x2 * imgW;
  const p2y = gate.y2 * imgH;
  const dx = p2x - p1x;
  const dy = p2y - p1y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return 0;
  let nx = -dy / len;
  let ny = dx / len;
  if (gate.inwardSide === "top" && ny > 0) {
    nx = -nx;
    ny = -ny;
  } else if (gate.inwardSide === "bottom" && ny < 0) {
    nx = -nx;
    ny = -ny;
  } else if (gate.inwardSide === "left" && nx > 0) {
    nx = -nx;
    ny = -ny;
  } else if (gate.inwardSide === "right" && nx < 0) {
    nx = -nx;
    ny = -ny;
  }
  return (cx - p1x) * nx + (cy - p1y) * ny;
}

export class BrowserEntranceByteTracker {
  private readonly fps: number;
  private readonly maxMissed: number;
  private readonly gate: EntranceGateConfig;
  private readonly explicitPxPerMm: number | null;
  private readonly iouThreshold: number;
  private readonly highConfThresh: number;
  private readonly lowConfThresh: number;
  private readonly minHits: number;

  private imgW: number;
  private imgH: number;
  private nextId = 1;
  private framesSeen = 0;
  private inCount = 0;
  private outCount = 0;
  private active: InternalTrack[] = [];
  private finished: InternalTrack[] = [];
  private workerLengthsPx: number[] = [];

  constructor(options: BrowserTrackerOptions = {}) {
    this.fps = Math.max(1, options.fps ?? 15);
    this.maxMissed = Math.max(3, Math.round(0.4 * this.fps));
    this.imgW = options.imageWidth ?? 640;
    this.imgH = options.imageHeight ?? 480;
    this.gate = options.gate ?? {
      x1: 0,
      y1: 0.5,
      x2: 1,
      y2: 0.5,
      inwardSide: "top",
    };
    this.explicitPxPerMm = options.explicitPxPerMm ?? null;
    this.iouThreshold = options.iouThreshold ?? 0.25;
    this.highConfThresh = options.highConfThresh ?? 0.45;
    this.lowConfThresh = options.lowConfThresh ?? 0.15;
    this.minHits = Math.max(1, options.minHits ?? 3);
  }

  private medianBeePx(): number {
    return this.workerLengthsPx.length > 0 ? median(this.workerLengthsPx) : 32;
  }

  private estimatePxPerMm(): number | null {
    if (this.explicitPxPerMm != null) return this.explicitPxPerMm;
    if (this.workerLengthsPx.length >= 3) {
      return median(this.workerLengthsPx) / SCUTELLATA_WORKER_LENGTH_MM;
    }
    return null;
  }

  private updateGateCrossing(trk: InternalTrack): void {
    const [cx, cy] = trk.centroids[trk.centroids.length - 1];
    const d = signedGateDistancePx(this.gate, cx, cy, this.imgW, this.imgH);
    const hysteresis = Math.max(6, 0.35 * this.medianBeePx());
    const currSide: -1 | 0 | 1 = d > hysteresis ? 1 : d < -hysteresis ? -1 : 0;
    if (currSide === 0) return;

    if (trk.lastConfirmedSide === 0) {
      trk.lastConfirmedSide = currSide;
      return;
    }
    if (trk.hits >= this.minHits) {
      if (trk.lastConfirmedSide === -1 && currSide === 1 && !trk.crossedIn) {
        trk.crossedIn = true;
        this.inCount += 1;
      } else if (trk.lastConfirmedSide === 1 && currSide === -1 && !trk.crossedOut) {
        trk.crossedOut = true;
        this.outCount += 1;
      }
    }
    trk.lastConfirmedSide = currSide;
  }

  private matchStage(
    trackIndices: number[],
    detIndices: number[],
    predicted: Map<number, { x: number; y: number; width: number; height: number }>,
    detections: BeeDetection[],
    maxCost: number,
    useDistanceBlend: boolean
  ): { matches: Array<[number, number]>; unmatchedTracks: number[]; unmatchedDets: number[] } {
    const beePx = Math.max(16, this.medianBeePx());
    const pairs: Array<{ cost: number; tIdx: number; dIdx: number }> = [];

    for (const tIdx of trackIndices) {
      const pbox = predicted.get(tIdx)!;
      const pcx = pbox.x + 0.5 * pbox.width;
      const pcy = pbox.y + 0.5 * pbox.height;
      for (const dIdx of detIndices) {
        const dbox = detections[dIdx].bbox;
        const iou = bboxIoU(pbox, dbox);
        const dcx = dbox.x + 0.5 * dbox.width;
        const dcy = dbox.y + 0.5 * dbox.height;
        const distNorm = Math.hypot(dcx - pcx, dcy - pcy) / (1.8 * beePx);
        const cost = useDistanceBlend
          ? 0.65 * (1 - iou) + 0.35 * Math.min(1.5, distNorm)
          : 1 - iou;
        if ((iou >= this.iouThreshold || (useDistanceBlend && distNorm <= 0.95)) && cost <= maxCost) {
          pairs.push({ cost, tIdx, dIdx });
        }
      }
    }

    pairs.sort((a, b) => a.cost - b.cost);
    const usedT = new Set<number>();
    const usedD = new Set<number>();
    const matches: Array<[number, number]> = [];
    for (const p of pairs) {
      if (usedT.has(p.tIdx) || usedD.has(p.dIdx)) continue;
      usedT.add(p.tIdx);
      usedD.add(p.dIdx);
      matches.push([p.tIdx, p.dIdx]);
    }
    return {
      matches,
      unmatchedTracks: trackIndices.filter((t) => !usedT.has(t)),
      unmatchedDets: detIndices.filter((d) => !usedD.has(d)),
    };
  }

  public update(detections: BeeDetection[]): BeeDetection[] {
    this.framesSeen += 1;
    for (const det of detections) {
      this.imgW = Math.max(this.imgW, det.bbox.x + det.bbox.width);
      this.imgH = Math.max(this.imgH, det.bbox.y + det.bbox.height);
      const lbl = (det.label || "bee").toLowerCase();
      if (lbl.includes("bee") && !lbl.includes("wasp") && !lbl.includes("ant")) {
        const major = Math.max(det.bbox.width, det.bbox.height);
        if (major >= 10) this.workerLengthsPx.push(major);
      }
    }

    const predicted = new Map<number, { x: number; y: number; width: number; height: number }>();
    this.active.forEach((trk, idx) => {
      trk.age += 1;
      trk.missed += 1;
      predicted.set(idx, {
        x: Math.max(0, trk.x + trk.vx),
        y: Math.max(0, trk.y + trk.vy),
        width: trk.width,
        height: trk.height,
      });
    });

    const highDets: number[] = [];
    const lowDets: number[] = [];
    detections.forEach((det, idx) => {
      if (det.confidence >= this.highConfThresh) highDets.push(idx);
      else if (det.confidence >= this.lowConfThresh) lowDets.push(idx);
    });

    const allT = this.active.map((_, i) => i);
    const s1 = this.matchStage(allT, highDets, predicted, detections, 0.8, true);
    const confirmedUnmatched = s1.unmatchedTracks.filter((i) => this.active[i].hits >= this.minHits);
    const s2 = this.matchStage(
      confirmedUnmatched,
      lowDets,
      predicted,
      detections,
      1 - Math.max(0.15, this.iouThreshold - 0.05),
      false
    );

    const assignments: BeeDetection[] = [];
    for (const [tIdx, dIdx] of [...s1.matches, ...s2.matches]) {
      const trk = this.active[tIdx];
      const det = detections[dIdx];
      trk.vx = 0.6 * trk.vx + 0.4 * (det.bbox.x - trk.x);
      trk.vy = 0.6 * trk.vy + 0.4 * (det.bbox.y - trk.y);
      trk.x = det.bbox.x;
      trk.y = det.bbox.y;
      trk.width = det.bbox.width;
      trk.height = det.bbox.height;
      trk.hits += 1;
      trk.missed = 0;
      trk.maxConfidence = Math.max(trk.maxConfidence, det.confidence);
      trk.confidences.push(det.confidence);
      trk.labels.push((det.label || "bee").toLowerCase());
      if (det.health) {
        trk.healthTags.push(det.health.toLowerCase());
        trk.healthConfidences.push(det.health_confidence ?? det.confidence);
      }
      trk.centroids.push([det.bbox.x + 0.5 * det.bbox.width, det.bbox.y + 0.5 * det.bbox.height]);
      this.updateGateCrossing(trk);
      assignments.push({ ...det, id: trk.trackId });
    }

    for (const dIdx of s1.unmatchedDets) {
      const det = detections[dIdx];
      const trk: InternalTrack = {
        trackId: this.nextId++,
        x: det.bbox.x,
        y: det.bbox.y,
        width: det.bbox.width,
        height: det.bbox.height,
        vx: 0,
        vy: 0,
        hits: 1,
        age: 0,
        missed: 0,
        labels: [(det.label || "bee").toLowerCase()],
        healthTags: det.health ? [det.health.toLowerCase()] : [],
        confidences: [det.confidence],
        healthConfidences: det.health ? [det.health_confidence ?? det.confidence] : [],
        centroids: [[det.bbox.x + 0.5 * det.bbox.width, det.bbox.y + 0.5 * det.bbox.height]],
        maxConfidence: det.confidence,
        lastConfirmedSide: 0,
        crossedIn: false,
        crossedOut: false,
      };
      this.updateGateCrossing(trk);
      this.active.push(trk);
      assignments.push({ ...det, id: trk.trackId });
    }

    const stillActive: InternalTrack[] = [];
    for (const trk of this.active) {
      if (trk.missed > this.maxMissed) this.finished.push(trk);
      else stillActive.push(trk);
    }
    this.active = stillActive;
    return assignments;
  }

  private tagVotePassed(
    trk: InternalTrack,
    keywords: string[],
    minVotes: number,
    minConf: number
  ): boolean {
    let votes = 0;
    trk.labels.forEach((lbl, idx) => {
      const conf = trk.confidences[idx] ?? trk.maxConfidence;
      if (conf >= minConf && keywords.some((k) => lbl.includes(k))) votes += 1;
    });
    trk.healthTags.forEach((tag, idx) => {
      const conf = trk.healthConfidences[idx] ?? trk.maxConfidence;
      if (conf >= minConf && keywords.some((k) => tag.includes(k))) votes += 1;
    });
    return votes >= minVotes;
  }

  public summarize(): Omit<
    EntranceTrackResponse,
    "success" | "frames_processed" | "average_health_score" | "processing_time_ms" | "detector_mode" | "classifier_mode" | "frame_summaries"
  > {
    const allTracks = [...this.finished, ...this.active];
    const confirmed =
      this.framesSeen < this.minHits
        ? allTracks
        : allTracks.filter((t) => t.hits >= this.minHits);

    const pxPerMm = this.estimatePxPerMm();
    const durationS = this.framesSeen > 0 ? Number((this.framesSeen / this.fps).toFixed(3)) : 0;
    const beePx = this.medianBeePx();

    const suppressed: string[] = [];
    const canPollen = pxPerMm == null || pxPerMm >= MIN_PX_PER_MM_POLLEN;
    const canPredator = pxPerMm == null || pxPerMm >= MIN_PX_PER_MM_PREDATOR;
    const canMacroMite = pxPerMm != null && pxPerMm >= MIN_PX_PER_MM_MACRO_MITE;
    if (!canPollen) suppressed.push("pollen_corbiculae (<3.0 px/mm)");
    if (!canPredator) suppressed.push("wasp_predator (<2.0 px/mm)");
    if (!canMacroMite) suppressed.push("entrance_varroa_dwv (<5.0 px/mm macro required)");

    let pollenTracks = 0;
    let varroaAlerts = 0;
    let dwvAlerts = 0;
    let waspAlerts = 0;
    let antOrShbAlerts = 0;
    let guardFanningTracks = 0;
    const tortuosities: number[] = [];

    const minGuardFrames = Math.max(this.minHits + 2, Math.round(1.5 * this.fps));
    for (const trk of confirmed) {
      const kPollen = trk.hits < 5 ? 2 : 3;
      if (canPollen && this.tagVotePassed(trk, ["pollen"], kPollen, 0.55)) pollenTracks += 1;
      if (canMacroMite && this.tagVotePassed(trk, ["varroa", "mite"], 2, 0.8)) varroaAlerts += 1;
      if (canMacroMite && this.tagVotePassed(trk, ["deformed", "dwv"], 2, 0.75)) dwvAlerts += 1;
      if (canPredator && this.tagVotePassed(trk, ["wasp", "hornet"], 2, 0.7)) waspAlerts += 1;
      if (canPredator && this.tagVotePassed(trk, ["ant", "beetle", "shb"], 2, 0.65)) antOrShbAlerts += 1;

      let pathLen = 0;
      for (let i = 1; i < trk.centroids.length; i++) {
        pathLen += Math.hypot(
          trk.centroids[i][0] - trk.centroids[i - 1][0],
          trk.centroids[i][1] - trk.centroids[i - 1][1]
        );
      }
      const first = trk.centroids[0];
      const last = trk.centroids[trk.centroids.length - 1];
      const netDisp = Math.hypot(last[0] - first[0], last[1] - first[1]);
      if (trk.centroids.length >= 3) {
        tortuosities.push(netDisp < 1 ? Math.min(10, Math.max(1, pathLen)) : Math.min(10, pathLen / netDisp));
      }
      if (trk.hits >= minGuardFrames && netDisp < 1.5 * beePx) {
        guardFanningTracks += 1;
      }
    }

    const scaleToMin = durationS > 0 ? 60 / durationS : 0;
    const inRateBpm = Number((this.inCount * scaleToMin).toFixed(2));
    const outRateBpm = Number((this.outCount * scaleToMin).toFixed(2));
    const netFlux = this.inCount - this.outCount;
    const pfr = canPollen && this.inCount > 0 ? Number(Math.min(1, pollenTracks / this.inCount).toFixed(4)) : null;
    const meanTortuosity =
      tortuosities.length > 0
        ? Number((tortuosities.reduce((s, v) => s + v, 0) / tortuosities.length).toFixed(3))
        : 1.0;

    const totalCrossings = this.inCount + this.outCount;
    let behaviorState = "low_activity";
    if (waspAlerts > 0 || antOrShbAlerts > 0) {
      behaviorState = "predator_defense";
    } else if (
      this.outCount >= 5 &&
      this.outCount / Math.max(totalCrossings, 1) >= 0.85 &&
      meanTortuosity < 1.5
    ) {
      behaviorState = "swarm_or_absconding_outflow";
    } else if (
      confirmed.length >= 6 &&
      meanTortuosity >= 2.6 &&
      Math.abs(netFlux) / Math.max(totalCrossings, 1) <= 0.25
    ) {
      behaviorState = "orientation_flight";
    } else if (totalCrossings > 0) {
      behaviorState = "active_foraging";
    } else if (guardFanningTracks > 0) {
      behaviorState = "guarding_or_fanning";
    }

    const opticalGateStatus =
      this.fps < 10
        ? "sub_nyquist_fps_warning"
        : pxPerMm != null && pxPerMm < MIN_PX_PER_MM_TRAFFIC
          ? "low_spatial_resolution"
          : "optimal";

    return {
      unique_tracks: confirmed.length,
      pollen_carriers: pollenTracks,
      varroa_alerts: varroaAlerts,
      dwv_alerts: dwvAlerts,
      wasp_invaders: waspAlerts,
      ant_or_shb_alerts: antOrShbAlerts,
      fps: Number(this.fps.toFixed(2)),
      duration_s: durationS,
      px_per_mm: pxPerMm != null ? Number(pxPerMm.toFixed(2)) : null,
      in_count: this.inCount,
      out_count: this.outCount,
      net_flux: netFlux,
      in_rate_bpm: inRateBpm,
      out_rate_bpm: outRateBpm,
      pollen_foraging_ratio: pfr,
      guard_fanning_tracks: guardFanningTracks,
      mean_tortuosity: meanTortuosity,
      behavior_state: behaviorState,
      optical_gate_status: opticalGateStatus,
      suppressed_metrics: suppressed,
      gate_line: {
        x1: this.gate.x1,
        y1: this.gate.y1,
        x2: this.gate.x2,
        y2: this.gate.y2,
        inward_side: this.gate.inwardSide,
      },
    };
  }
}
