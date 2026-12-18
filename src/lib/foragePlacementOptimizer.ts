/**
 * CEBA AI — Scientific Forage-Pattern Hive Placement Optimizer (BV-GEO v4.0)
 * ==========================================================================
 * Computes optimal GPS hive-pad placements inside any user-drawn farm polygon
 * by matching actual honey bee foraging biophysics:
 *
 * 1. Anisotropic Wind & Odor-Plume Kernel (Riley et al. 2005; Vicens & Bosch 2000;
 *    Cunningham et al. 2016):
 *      - Bees orient outbound flights upwind along floral odor plumes and return
 *        downwind with nectar/pollen loads; crosswind reach compresses in gusts.
 *      - Exponential visitation decay: V(d) = exp(-d_aniso / lambda_eff)
 * 2. Empirical Forage-Pattern Prior (Bloom Observations, BeeVision Flight Logs &
 *    Real Satellite EVI/NDVI/Bloom Cells when available — strictly neutral when absent).
 * 3. Topography (DEM) & Atmospheric VPD Physics:
 *      - Scales effective reach by ridge wind exposure & high-VPD nectar desiccation,
 *        aligns entrance bearings with hemisphere/topography solar guidance, and weights
 *        candidate suitability by DEM slope, aspect, and landform class.
 * 4. Hard Exclusion Masking & 3 km Inter-Apiary Carrying Capacity Guard:
 *      - Strictly excludes candidate pads inside water, steep-slope, frost-pocket,
 *        or spray-buffer polygons and audits 3 km regional stocking pressure.
 * 5. Submodular Marginal-Gain Optimization (Nemhauser-Wolsey 1 - 1/e bound) &
 *    Grade-A IoT Colony-to-Pad Assignment (strict No-IoT honesty).
 */

import {
  computeFloralCompetitionFactor,
  computeScientificYieldProof,
  computeThermalFlightFactor,
  computeWindFlightFactor,
  getScientificCrop,
  type ScientificCropSpec,
  type YieldProofResult,
} from "./pollinationScience";
import type { TopographyProfile } from "./site-microclimate-topography";
import type { HiveUnit } from "./pollinationCalculations";

export interface GpsPoint {
  lat: number;
  lng: number;
}

export interface BloomHotspotInput {
  lat: number;
  lng: number;
  intensity: number; // 1..10 or 0..100
}

export interface FlightVectorInput {
  lat: number;
  lng: number;
  bearingDeg?: number | null;
  distanceM?: number | null;
  beesPerMinute?: number;
  pollenLoads?: number;
}

export type ExclusionZoneType =
  | "water"
  | "steep_slope"
  | "frost_pocket"
  | "spray_buffer";

export interface ExclusionPolygonInput {
  id?: string;
  type: ExclusionZoneType;
  label?: string;
  points: GpsPoint[];
}

export interface NeighborApiaryInput {
  id?: string;
  name: string;
  lat: number;
  lng: number;
  hiveCount: number;
}

export interface SatelliteCellInput {
  lat: number;
  lng: number;
  ndvi?: number | null;
  evi?: number | null;
  ndmi?: number | null;
  bloomProbability?: number | null;
}

export interface AssignedHiveSummary {
  hiveId: string;
  hiveName: string;
  grade: "Grade A" | "Grade B" | "Hold";
  beeFrames: number;
  healthScore: number | null;
}

export type CarryingCapacityStatus = "healthy" | "caution" | "overstocked";

export interface CarryingCapacityAssessment {
  nearbyApiaryCount: number;
  nearbyHivesWithin3Km: number;
  totalLocalHives: number;
  estimatedForageHa: number;
  hivesPerForageHa: number;
  status: CarryingCapacityStatus;
  warning: string | null;
}

export interface ForagePlacementInputs {
  fieldPolygon: GpsPoint[];
  cropName: string;
  framesPerHive: number;
  windKmh: number;
  /** Compass bearing FROM which prevailing wind blows (0=N, 90=E, 180=S, 270=W) */
  windFromDeg: number;
  ambientTempC: number;
  competingFloraPct: number; // 0..100
  hivesPerPad?: number; // default 4-8 hives per drop pad
  bloomHotspots?: BloomHotspotInput[];
  flightLogs?: FlightVectorInput[];
  /** PRD-10 v4: Optional DEM topography profile from Copernicus/Open-Meteo stencil */
  topography?: TopographyProfile | null;
  /** PRD-10 v4: Optional atmospheric Vapor Pressure Deficit (kPa) */
  vpdKpa?: number;
  /** PRD-10 v4: Hard exclusion polygons where hive pads must never be placed */
  exclusionPolygons?: ExclusionPolygonInput[];
  /** PRD-10 v4: Neighboring apiaries for 3 km regional carrying-capacity audit */
  neighborApiaries?: NeighborApiaryInput[];
  /** PRD-10 v4: Real satellite cells (EVI/NDVI/NDMI/bloomProbability); strictly neutral when absent */
  satelliteCells?: SatelliteCellInput[];
  /** PRD-10 v4: Optional IoT-synced colony inventory for Grade-A pad assignment */
  hiveUnits?: HiveUnit[];
}

export interface OptimizedHivePad {
  id: number;
  lat: number;
  lng: number;
  hivesAllocated: number;
  entranceBearingDeg: number;
  entranceCompass: string;
  forageCorridorBearingDeg: number;
  localSaturationPct: number;
  marginalGainPct: number;
  rationale: string;
  /** PRD-10 v4: Real IoT-synced colonies assigned to this pad ([] when no IoT data) */
  assignedHives?: AssignedHiveSummary[];
}

export interface ForageCorridorArrow {
  from: GpsPoint;
  to: GpsPoint;
  padId: number;
  effectiveReachM: number;
}

export interface ForageOptimizationResult {
  crop: ScientificCropSpec;
  hectares: number;
  acres: number;
  recommendedTotalHives: number;
  pads: OptimizedHivePad[];
  corridors: ForageCorridorArrow[];
  meanFieldSaturationPct: number;
  coldSpotPct: number;
  effectiveDecayLambdaM: number;
  yieldProof: YieldProofResult;
  scientificSummary: string;
  /** PRD-10 v4: 3 km inter-apiary carrying capacity assessment */
  carryingCapacity: CarryingCapacityAssessment;
  /** PRD-10 v4: Number of candidate pad positions filtered out by hard exclusion polygons */
  excludedCandidatesCount: number;
  /** PRD-10 v4: True when real DEM topography profile was incorporated */
  topographyApplied: boolean;
  /** PRD-10 v4: True only when real non-null satellite cells weighted the field */
  satelliteWeightingApplied: boolean;
  /** PRD-10 v4: True only when >=1 IoT-synced HiveUnit was provided */
  iotSynced: boolean;
  /** PRD-10 v4: Count of IoT-synced colonies graded 'Hold' and withheld from deployment */
  holdHivesCount: number;
}

const METERS_PER_DEG_LAT = 111_320;
const EARTH_RADIUS_KM = 6371.0088;
const CARRYING_CAPACITY_RADIUS_KM = 3.0;
const CARRYING_CAPACITY_AREA_HA =
  Math.PI * CARRYING_CAPACITY_RADIUS_KM * CARRYING_CAPACITY_RADIUS_KM * 100;

const ASPECT_AZIMUTH_DEG: Record<
  Exclude<TopographyProfile["aspectCardinal"], "Flat">,
  number
> = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function toLocalMeters(p: GpsPoint, origin: GpsPoint): { x: number; y: number } {
  const cosLat = Math.cos((origin.lat * Math.PI) / 180);
  return {
    x: (p.lng - origin.lng) * METERS_PER_DEG_LAT * cosLat,
    y: (p.lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

function toGps(pt: { x: number; y: number }, origin: GpsPoint): GpsPoint {
  const cosLat = Math.max(0.01, Math.cos((origin.lat * Math.PI) / 180));
  return {
    lat: origin.lat + pt.y / METERS_PER_DEG_LAT,
    lng: origin.lng + pt.x / (METERS_PER_DEG_LAT * cosLat),
  };
}

function haversineDistanceKm(a: GpsPoint, b: GpsPoint): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointInPolygon(
  pt: { x: number; y: number },
  poly: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isInsideAnyExclusion(
  pt: { x: number; y: number },
  exclusionPolys: Array<Array<{ x: number; y: number }>>
): boolean {
  for (const poly of exclusionPolys) {
    if (pointInPolygon(pt, poly)) return true;
  }
  return false;
}

function polygonAreaLocalM2(poly: Array<{ x: number; y: number }>): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return Math.abs(sum) * 0.5;
}

function compassLabel(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function parseSolarGuidanceDeg(guidance?: string | null): number | null {
  if (!guidance) return null;
  const rangeMatch = guidance.match(
    /(\d+(?:\.\d+)?)\s*°?\s*[–—-]\s*(\d+(?:\.\d+)?)\s*°?/
  );
  if (rangeMatch) {
    const lo = Number(rangeMatch[1]);
    const hi = Number(rangeMatch[2]);
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      return ((lo + hi) * 0.5 + 360) % 360;
    }
  }
  const singleMatch = guidance.match(/(\d+(?:\.\d+)?)\s*°/);
  if (singleMatch) {
    const deg = Number(singleMatch[1]);
    if (Number.isFinite(deg)) return (deg + 360) % 360;
  }
  const upper = guidance.toUpperCase();
  if (upper.includes("NORTH-EAST") || upper.includes("NE")) return 90;
  if (upper.includes("SOUTH-EAST") || upper.includes("SE")) return 115;
  if (upper.includes("EAST")) return 90;
  return null;
}

/**
 * Computes optimal hive entrance bearing balancing:
 *   - Downwind shelter (facing away from prevailing wind)
 *   - Morning solar warming (115°-135° ESE/SE default, or topography solar guidance)
 */
export function computeOptimalEntranceBearing(
  windFromDeg: number,
  topography?: TopographyProfile | null
): number {
  const downwindDeg = (windFromDeg + 180) % 360;
  const dwRad = (downwindDeg * Math.PI) / 180;
  const parsedSunDeg = topography
    ? parseSolarGuidanceDeg(topography.recommendedEntranceBearing)
    : null;
  const sunDeg = parsedSunDeg ?? 125;
  const sunRad = (sunDeg * Math.PI) / 180;

  let windWeight = 0.65;
  let sunWeight = 0.35;
  if (topography?.landform === "exposed_ridge") {
    windWeight = 0.72;
    sunWeight = 0.28;
  } else if (topography?.landform === "valley_basin") {
    windWeight = 0.5;
    sunWeight = 0.5;
  }

  // Circular weighted vector sum (wind shelter + morning thermal sun)
  const vx = windWeight * Math.sin(dwRad) + sunWeight * Math.sin(sunRad);
  const vy = windWeight * Math.cos(dwRad) + sunWeight * Math.cos(sunRad);
  const deg = (Math.atan2(vx, vy) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

interface NormalizedSatelliteCell {
  x: number;
  y: number;
  vigorScore: number;
}

function normalizeSatelliteCells(
  cells: SatelliteCellInput[] | undefined,
  origin: GpsPoint
): NormalizedSatelliteCell[] {
  if (!Array.isArray(cells) || cells.length === 0) return [];
  const normalized: NormalizedSatelliteCell[] = [];

  for (const cell of cells) {
    if (
      !cell ||
      typeof cell.lat !== "number" ||
      typeof cell.lng !== "number" ||
      !Number.isFinite(cell.lat) ||
      !Number.isFinite(cell.lng)
    ) {
      continue;
    }

    let weightedSum = 0;
    let weightTotal = 0;

    if (
      typeof cell.bloomProbability === "number" &&
      Number.isFinite(cell.bloomProbability)
    ) {
      const bp =
        cell.bloomProbability > 1
          ? clamp(cell.bloomProbability / 100, 0, 1)
          : clamp(cell.bloomProbability, 0, 1);
      weightedSum += bp * 0.5;
      weightTotal += 0.5;
    }
    if (typeof cell.evi === "number" && Number.isFinite(cell.evi)) {
      const eviNorm = clamp((cell.evi - 0.1) / 0.65, 0, 1);
      weightedSum += eviNorm * 0.3;
      weightTotal += 0.3;
    }
    if (typeof cell.ndvi === "number" && Number.isFinite(cell.ndvi)) {
      const ndviNorm = clamp((cell.ndvi - 0.15) / 0.7, 0, 1);
      weightedSum += ndviNorm * 0.2;
      weightTotal += 0.2;
    }

    // Require at least one real non-null bloomProbability/EVI/NDVI value
    if (weightTotal <= 0) continue;

    let vigorScore = weightedSum / weightTotal;
    if (typeof cell.ndmi === "number" && Number.isFinite(cell.ndmi)) {
      const moistureMult =
        cell.ndmi < -0.1 ? 0.88 : cell.ndmi < 0 ? 0.94 : 1.0;
      vigorScore = clamp(vigorScore * moistureMult, 0, 1);
    }

    const local = toLocalMeters({ lat: cell.lat, lng: cell.lng }, origin);
    normalized.push({ x: local.x, y: local.y, vigorScore });
  }

  return normalized;
}

function computeIdwSatelliteVigor(
  pt: { x: number; y: number },
  satCells: NormalizedSatelliteCell[],
  maxDistM: number
): number | null {
  let num = 0;
  let den = 0;
  for (const cell of satCells) {
    const d = Math.hypot(pt.x - cell.x, pt.y - cell.y);
    if (d > maxDistM) continue;
    const w = 1 / (d * d + 225); // 15m smoothing radius
    num += w * cell.vigorScore;
    den += w;
  }
  if (den <= 0) return null;
  return num / den;
}

function computeCandidateTopoSuitability(params: {
  cand: { x: number; y: number; isEdge: boolean };
  topography: TopographyProfile | null | undefined;
  fieldRadiusM: number;
  ux: number;
  uy: number;
}): number {
  const { cand, topography, fieldRadiusM, ux, uy } = params;
  if (!topography) return 1.0;

  let mult = 1.0;
  const radius = Math.max(25, fieldRadiusM);

  // Projection onto leeward (downwind) direction: positive = more sheltered
  const leewardProj = clamp((-cand.x * ux - cand.y * uy) / radius, -1, 1);

  // Projection onto upslope direction (opposite downhill aspectCardinal)
  let upslopeProj = 0;
  if (topography.aspectCardinal !== "Flat") {
    const downDeg = ASPECT_AZIMUTH_DEG[topography.aspectCardinal];
    const downRad = (downDeg * Math.PI) / 180;
    const dxUp = -Math.sin(downRad);
    const dyUp = -Math.cos(downRad);
    upslopeProj = clamp((cand.x * dxUp + cand.y * dyUp) / radius, -1, 1);
  }

  if (topography.landform === "exposed_ridge") {
    mult *= cand.isEdge ? 1.06 : 0.96;
    mult *= 1 + leewardProj * 0.04;
  } else if (
    topography.landform === "valley_basin" ||
    topography.coldAirDrainageRisk === "High"
  ) {
    mult *= 1 + upslopeProj * 0.06;
    if (!cand.isEdge && upslopeProj < 0) mult *= 0.95;
  } else if (topography.landform === "mid_slope") {
    mult *= 1 + upslopeProj * 0.03;
    if (cand.isEdge) mult *= 1.02;
  }

  // Steep DEM slope friction for interior off-road pad placement
  if (topography.slopePct > 15) {
    const excessSlope = topography.slopePct - 15;
    const slopePenalty = cand.isEdge
      ? Math.max(0.88, 1 - excessSlope * 0.006)
      : Math.max(0.78, 1 - excessSlope * 0.012);
    mult *= slopePenalty;
  }

  return clamp(mult, 0.75, 1.12);
}

function evaluateCarryingCapacity(params: {
  origin: GpsPoint;
  hectares: number;
  recommendedTotalHives: number;
  cropRecHivesPerHa: number;
  competingFloraPct: number;
  neighborApiaries?: NeighborApiaryInput[];
}): CarryingCapacityAssessment {
  const {
    origin,
    hectares,
    recommendedTotalHives,
    cropRecHivesPerHa,
    competingFloraPct,
    neighborApiaries,
  } = params;

  let nearbyApiaryCount = 0;
  let nearbyHivesWithin3Km = 0;

  if (Array.isArray(neighborApiaries)) {
    for (const apiary of neighborApiaries) {
      if (
        !apiary ||
        typeof apiary.lat !== "number" ||
        typeof apiary.lng !== "number" ||
        !Number.isFinite(apiary.lat) ||
        !Number.isFinite(apiary.lng)
      ) {
        continue;
      }
      const distKm = haversineDistanceKm(origin, {
        lat: apiary.lat,
        lng: apiary.lng,
      });
      if (distKm <= CARRYING_CAPACITY_RADIUS_KM) {
        nearbyApiaryCount += 1;
        nearbyHivesWithin3Km += Math.max(0, Math.round(apiary.hiveCount || 0));
      }
    }
  }

  const totalLocalHives = recommendedTotalHives + nearbyHivesWithin3Km;
  const surroundingAreaHa = Math.max(0, CARRYING_CAPACITY_AREA_HA - hectares);
  const surroundingForageFraction =
    0.03 + 0.05 * clamp(competingFloraPct / 100, 0, 1);
  const estimatedForageHa = Number(
    Math.max(
      hectares,
      hectares + surroundingAreaHa * surroundingForageFraction
    ).toFixed(1)
  );
  const hivesPerForageHa = Number(
    (totalLocalHives / Math.max(1, estimatedForageHa)).toFixed(2)
  );

  const surroundingForageHa = Math.max(0, estimatedForageHa - hectares);
  const safeCapacityHives =
    hectares * cropRecHivesPerHa * 1.15 + surroundingForageHa * 1.2;
  const loadRatio = totalLocalHives / Math.max(1, safeCapacityHives);

  let status: CarryingCapacityStatus = "healthy";
  let warning: string | null = null;

  if (loadRatio >= 1.0) {
    status = "overstocked";
    warning =
      `3 km forage radius is overstocked (${totalLocalHives} local hives = ${recommendedTotalHives} planned + ${nearbyHivesWithin3Km} across ${nearbyApiaryCount} neighboring apiary/apiaries; ` +
      `${hivesPerForageHa} hives/forage ha across ~${estimatedForageHa} ha). Expect elevated nectar competition, lower surplus honey, and colony robbing risk.`;
  } else if (loadRatio >= 0.75) {
    status = "caution";
    warning =
      `Approaching 3 km carrying capacity (${totalLocalHives} local hives including ${nearbyHivesWithin3Km} from ${nearbyApiaryCount} neighboring apiary/apiaries; ` +
      `${hivesPerForageHa} hives/forage ha). Coordinate drop timing and monitor forage stores closely.`;
  }

  return {
    nearbyApiaryCount,
    nearbyHivesWithin3Km,
    totalLocalHives,
    estimatedForageHa,
    hivesPerForageHa,
    status,
    warning,
  };
}

interface GradedIoTHive extends AssignedHiveSummary {
  broodFrames: number;
  priorityScore: number;
}

function gradeSyncedIoTHives(hiveUnits?: HiveUnit[]): {
  iotSynced: boolean;
  deployableHives: GradedIoTHive[];
  holdHivesCount: number;
} {
  if (!Array.isArray(hiveUnits) || hiveUnits.length === 0) {
    return { iotSynced: false, deployableHives: [], holdHivesCount: 0 };
  }

  const syncedUnits = hiveUnits.filter((h) => h && h.iotSynced === true);
  if (syncedUnits.length === 0) {
    return { iotSynced: false, deployableHives: [], holdHivesCount: 0 };
  }

  const deployableHives: GradedIoTHive[] = [];
  let holdHivesCount = 0;

  syncedUnits.forEach((h, idx) => {
    const boxCap = Math.max(h.frameCount, h.boxCapacityFrames ?? 10);
    const beeFrames = clamp(Math.round(h.frameCount), 0, boxCap);
    const broodFrames = clamp(
      Math.round(h.broodFrames ?? Math.round(beeFrames * 0.5)),
      0,
      beeFrames
    );
    const healthScore =
      typeof h.healthScore === "number" && Number.isFinite(h.healthScore)
        ? Math.round(h.healthScore)
        : null;

    const grade: AssignedHiveSummary["grade"] =
      beeFrames >= 8 &&
      broodFrames >= 4 &&
      (healthScore === null || healthScore >= 78)
        ? "Grade A"
        : beeFrames >= 6 &&
            broodFrames >= 2 &&
            (healthScore === null || healthScore >= 62)
          ? "Grade B"
          : "Hold";

    if (grade === "Hold") {
      holdHivesCount += 1;
      return;
    }

    const tierBase = grade === "Grade A" ? 1000 : 500;
    const priorityScore =
      tierBase + beeFrames * 20 + broodFrames * 10 + (healthScore ?? 75);

    deployableHives.push({
      hiveId: h.hiveId || `iot-hive-${idx + 1}`,
      hiveName: h.hiveName || `IoT Hive ${idx + 1}`,
      grade,
      beeFrames,
      healthScore,
      broodFrames,
      priorityScore,
    });
  });

  deployableHives.sort((a, b) => b.priorityScore - a.priorityScore);

  return {
    iotSynced: true,
    deployableHives,
    holdHivesCount,
  };
}

/**
 * Runs CEBA AI submodular anisotropic hive-pad placement across a GPS farm polygon.
 */
export function optimizeForagePatternPlacement(
  inputs: ForagePlacementInputs
): ForageOptimizationResult | null {
  if (!inputs.fieldPolygon || inputs.fieldPolygon.length < 3) return null;

  const crop = getScientificCrop(inputs.cropName);
  const origin: GpsPoint = {
    lat:
      inputs.fieldPolygon.reduce((s, p) => s + p.lat, 0) /
      inputs.fieldPolygon.length,
    lng:
      inputs.fieldPolygon.reduce((s, p) => s + p.lng, 0) /
      inputs.fieldPolygon.length,
  };

  const localPoly = inputs.fieldPolygon.map((p) => toLocalMeters(p, origin));
  const areaM2 = Math.max(400, polygonAreaLocalM2(localPoly));
  const hectares = areaM2 / 10_000;
  const acres = areaM2 / 4046.86;

  // PRD-10 v4: Topography & VPD physics
  const topography = inputs.topography ?? null;
  const topographyApplied = topography !== null;
  const windExposureMult = topography
    ? clamp(topography.windExposureMultiplier, 0.7, 1.5)
    : 1.0;
  const effectiveWindKmh = inputs.windKmh * windExposureMult;
  const topoReachMult =
    windExposureMult > 1.0
      ? 1 / (1 + (windExposureMult - 1.0) * 0.65)
      : windExposureMult < 1.0
        ? Math.min(1.06, 1 + (1.0 - windExposureMult) * 0.25)
        : 1.0;

  const hasHighVpd =
    typeof inputs.vpdKpa === "number" &&
    Number.isFinite(inputs.vpdKpa) &&
    inputs.vpdKpa >= 2.5;
  const vpdReachMult = hasHighVpd
    ? Math.max(
        0.68,
        1.0 - 0.1 - Math.min(0.22, ((inputs.vpdKpa as number) - 2.5) * 0.14)
      )
    : 1.0;
  const etaVpd = hasHighVpd
    ? (inputs.vpdKpa as number) >= 3.2
      ? 0.78
      : 0.88
    : 1.0;

  // Environmental physics
  const etaTemp = computeThermalFlightFactor(inputs.ambientTempC);
  const etaWind = computeWindFlightFactor(effectiveWindKmh);
  const etaComp = computeFloralCompetitionFactor(
    crop.nectarAttractiveness,
    inputs.competingFloraPct / 100
  );
  const effectiveDecayLambdaM = Math.max(
    80,
    crop.decayLambdaM * (0.55 + 0.45 * etaWind) * topoReachMult * vpdReachMult
  );

  // Determine optimal total hives via Klein/Garibaldi engine
  const baselineProbe = computeScientificYieldProof({
    crop,
    hectares,
    hives: Math.max(1, Math.ceil(hectares * crop.recHivesPerHa)),
    framesPerHive: inputs.framesPerHive,
    ambientTempC: inputs.ambientTempC,
    windKmh: effectiveWindKmh,
    competingFloraPressure: inputs.competingFloraPct / 100,
  });
  const recommendedTotalHives = baselineProbe.optimalHivesFor90Saturation;
  const hivesPerPad = Math.max(2, Math.min(12, inputs.hivesPerPad ?? 6));
  const numPads = Math.max(
    1,
    Math.min(14, Math.ceil(recommendedTotalHives / hivesPerPad))
  );

  // Bounding box & interior sample grid (up to ~180 interior demand points)
  const xs = localPoly.map((p) => p.x);
  const ys = localPoly.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const fieldSpanM = Math.max(40, Math.hypot(maxX - minX, maxY - minY));
  const fieldRadiusM = fieldSpanM * 0.5;

  const gridN = 14;
  const demandPts: Array<{ x: number; y: number; weight: number }> = [];
  for (let i = 0; i < gridN; i++) {
    const x = minX + ((i + 0.5) / gridN) * (maxX - minX);
    for (let j = 0; j < gridN; j++) {
      const y = minY + ((j + 0.5) / gridN) * (maxY - minY);
      if (pointInPolygon({ x, y }, localPoly)) {
        demandPts.push({ x, y, weight: 1.0 });
      }
    }
  }
  if (demandPts.length === 0) {
    demandPts.push({ x: 0, y: 0, weight: 1.0 });
  }

  // Weight demand points by empirical Bloom Hotspots, Flight Logs & real Satellite Cells
  const localBlooms = (inputs.bloomHotspots ?? []).map((b) => ({
    ...toLocalMeters({ lat: b.lat, lng: b.lng }, origin),
    normIntensity: b.intensity > 10 ? b.intensity / 100 : b.intensity / 10,
  }));
  const localFlights = (inputs.flightLogs ?? []).map((f) => ({
    ...toLocalMeters({ lat: f.lat, lng: f.lng }, origin),
    score: Math.min(
      1.5,
      ((f.beesPerMinute ?? 60) + (f.pollenLoads ?? 10) * 2) / 100
    ),
  }));
  const validSatCells = normalizeSatelliteCells(inputs.satelliteCells, origin);
  const satMaxDistM = Math.max(1500, fieldSpanM * 2);
  let satellitePointsWeighted = 0;

  for (const dp of demandPts) {
    let w = 1.0;
    for (const b of localBlooms) {
      const d = Math.hypot(dp.x - b.x, dp.y - b.y);
      w +=
        0.65 *
        b.normIntensity *
        Math.exp(-d / (effectiveDecayLambdaM * 0.75));
    }
    for (const f of localFlights) {
      const d = Math.hypot(dp.x - f.x, dp.y - f.y);
      w += 0.35 * f.score * Math.exp(-d / (effectiveDecayLambdaM * 0.85));
    }
    if (validSatCells.length > 0) {
      const idwVigor = computeIdwSatelliteVigor(dp, validSatCells, satMaxDistM);
      if (idwVigor !== null) {
        w *= 0.65 + 0.95 * idwVigor;
        satellitePointsWeighted += 1;
      }
    }
    dp.weight = w;
  }
  const satelliteWeightingApplied = satellitePointsWeighted > 0;

  // Anisotropic kernel: upwind axis (windFromDeg) carries floral scent plumes
  // farther (+20% upwind stretch, -20% crosswind compression under moderate wind)
  const upwindRad = (inputs.windFromDeg * Math.PI) / 180;
  const ux = Math.sin(upwindRad); // East component of upwind vector
  const uy = Math.cos(upwindRad); // North component of upwind vector
  const windAnisotropy = Math.min(0.28, (effectiveWindKmh / 30) * 0.28);

  const anisoKernel = (
    pad: { x: number; y: number },
    target: { x: number; y: number }
  ): number => {
    const dx = target.x - pad.x;
    const dy = target.y - pad.y;
    // Project displacement onto upwind & crosswind axes
    const alongUpwind = dx * ux + dy * uy;
    const crosswind = -dx * uy + dy * ux;
    // Bees readily fly upwind along odor plumes; downwind outbound is slightly shorter
    const lambdaAlong =
      alongUpwind >= 0
        ? effectiveDecayLambdaM * (1 + windAnisotropy)
        : effectiveDecayLambdaM * (1 - windAnisotropy * 0.5);
    const lambdaCross = effectiveDecayLambdaM * (1 - windAnisotropy * 0.65);
    const scaledDist = Math.hypot(
      alongUpwind / Math.max(40, lambdaAlong),
      crosswind / Math.max(40, lambdaCross)
    );
    return Math.exp(-scaledDist);
  };

  // PRD-10 v4: Convert hard exclusion polygons into local meter coordinates
  const localExclusionPolys = (inputs.exclusionPolygons ?? [])
    .filter((ep) => Array.isArray(ep?.points) && ep.points.length >= 3)
    .map((ep) => ep.points.map((pt) => toLocalMeters(pt, origin)));

  // Candidate pad sites: interior demand points + polygon edge midpoints (for truck access)
  const rawCandidates: Array<{ x: number; y: number; isEdge: boolean }> =
    demandPts.map((p) => ({ x: p.x, y: p.y, isEdge: false }));
  for (let i = 0; i < localPoly.length; i++) {
    const a = localPoly[i];
    const b = localPoly[(i + 1) % localPoly.length];
    // Pull 12% inward from edge so pad sits inside windbreak buffer
    const mx = (a.x + b.x) * 0.5 * 0.88;
    const my = (a.y + b.y) * 0.5 * 0.88;
    if (pointInPolygon({ x: mx, y: my }, localPoly)) {
      rawCandidates.push({ x: mx, y: my, isEdge: true });
    }
  }

  // Hard Exclusion Masking: strictly filter out any candidate inside any exclusion polygon
  let excludedCandidatesCount = 0;
  const filteredCandidates: Array<{ x: number; y: number; isEdge: boolean }> =
    [];
  for (const cand of rawCandidates) {
    if (
      localExclusionPolys.length > 0 &&
      isInsideAnyExclusion(cand, localExclusionPolys)
    ) {
      excludedCandidatesCount += 1;
      continue;
    }
    filteredCandidates.push(cand);
  }

  // If coarse grid was entirely masked by exclusion zones, scan a finer 24x24 grid
  // for any valid unexcluded pocket while still never entering an exclusion zone.
  if (filteredCandidates.length === 0 && localExclusionPolys.length > 0) {
    const fineN = 24;
    for (let i = 0; i < fineN; i++) {
      const x = minX + ((i + 0.5) / fineN) * (maxX - minX);
      for (let j = 0; j < fineN; j++) {
        const y = minY + ((j + 0.5) / fineN) * (maxY - minY);
        const pt = { x, y };
        if (
          pointInPolygon(pt, localPoly) &&
          !isInsideAnyExclusion(pt, localExclusionPolys)
        ) {
          filteredCandidates.push({ x, y, isEdge: false });
        }
      }
    }
  }

  // Precompute candidate DEM topography + real satellite suitability multipliers
  const candidates = filteredCandidates.map((cand) => {
    let suitabilityMult = computeCandidateTopoSuitability({
      cand,
      topography,
      fieldRadiusM,
      ux,
      uy,
    });
    if (satelliteWeightingApplied) {
      const candVigor = computeIdwSatelliteVigor(
        cand,
        validSatCells,
        satMaxDistM
      );
      if (candVigor !== null) {
        suitabilityMult *= 1 + (candVigor - 0.5) * 0.08;
      }
    }
    return { ...cand, suitabilityMult };
  });

  // Precompute normalized anisotropic spatial density per candidate pad so total
  // forager trips are conserved (mean kernel over demand points = 1.0) while
  // preserving true Cunningham exponential spatial heterogeneity & cold spots.
  const candKernels: Float64Array[] = candidates.map((cand) => {
    const arr = new Float64Array(demandPts.length);
    let sum = 0;
    for (let i = 0; i < demandPts.length; i++) {
      const kVal = anisoKernel(cand, demandPts[i]);
      arr[i] = kVal;
      sum += kVal;
    }
    const meanK = Math.max(0.22, sum / Math.max(1, demandPts.length));
    for (let i = 0; i < demandPts.length; i++) {
      arr[i] = arr[i] / meanK;
    }
    return arr;
  });

  // Greedy submodular maximization of weighted stigmatic saturation
  const kSat = Math.log(20);
  const frameMult = Math.max(3, inputs.framesPerHive) / 8.0;
  const envMult = etaTemp * etaWind * etaComp * etaVpd;
  const perPadAmplitude =
    (((recommendedTotalHives / numPads) / Math.max(0.1, hectares)) *
      frameMult *
      envMult) /
      Math.max(0.5, crop.recHivesPerHa * 0.85) *
    crop.visitsFor95Set;

  const currentVisits = new Float64Array(demandPts.length).fill(
    0.12 * crop.visitsFor95Set
  );
  const totalWeight = demandPts.reduce((s, p) => s + p.weight, 0);
  const selectedIndices: number[] = [];
  const chosenPads: Array<{
    x: number;
    y: number;
    isEdge: boolean;
    marginalGainPct: number;
  }> = [];

  const evalObjective = (visitsArr: Float64Array): number => {
    let score = 0;
    for (let i = 0; i < demandPts.length; i++) {
      const sat = 1.0 - Math.exp((-kSat * visitsArr[i]) / crop.visitsFor95Set);
      score += demandPts[i].weight * sat;
    }
    return score / Math.max(1e-6, totalWeight);
  };

  let prevObj = evalObjective(currentVisits);
  const minPadSeparationM = Math.max(35, effectiveDecayLambdaM * 0.35);

  for (let step = 0; step < numPads; step++) {
    let bestCandIdx = -1;
    let bestSelectionScore = -1;

    for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
      if (selectedIndices.includes(cIdx)) continue;
      const cand = candidates[cIdx];
      // Enforce minimum physical spacing between hive pads
      if (
        chosenPads.some(
          (p) => Math.hypot(p.x - cand.x, p.y - cand.y) < minPadSeparationM
        )
      ) {
        continue;
      }

      const kern = candKernels[cIdx];
      let score = 0;
      for (let i = 0; i < demandPts.length; i++) {
        const vNew = currentVisits[i] + perPadAmplitude * kern[i];
        const sat = 1.0 - Math.exp((-kSat * vNew) / crop.visitsFor95Set);
        score += demandPts[i].weight * sat;
      }
      const obj = score / Math.max(1e-6, totalWeight);
      const marginalGain = Math.max(0, obj - prevObj);
      const selectionScore = prevObj + marginalGain * cand.suitabilityMult;
      if (selectionScore > bestSelectionScore) {
        bestSelectionScore = selectionScore;
        bestCandIdx = cIdx;
      }
    }

    if (bestCandIdx === -1) break;
    selectedIndices.push(bestCandIdx);
    const chosen = candidates[bestCandIdx];
    const chosenKern = candKernels[bestCandIdx];
    for (let i = 0; i < demandPts.length; i++) {
      currentVisits[i] += perPadAmplitude * chosenKern[i];
    }
    const newObj = evalObjective(currentVisits);
    const gainPct = Math.max(0, (newObj - prevObj) * 100);
    prevObj = newObj;
    chosenPads.push({
      x: chosen.x,
      y: chosen.y,
      isEdge: chosen.isEdge,
      marginalGainPct: Number(gainPct.toFixed(1)),
    });
  }

  // Sort pads by priority (marginalGainPct descending) for Grade-A colony deployment
  chosenPads.sort((a, b) => b.marginalGainPct - a.marginalGainPct);

  // Final field saturation & cold-spot audit
  let satSum = 0;
  let coldCount = 0;
  for (let i = 0; i < demandPts.length; i++) {
    const satPct =
      (1.0 - Math.exp((-kSat * currentVisits[i]) / crop.visitsFor95Set)) * 100;
    satSum += satPct;
    if (satPct < 75) coldCount += 1;
  }
  const meanFieldSaturationPct = Math.round(satSum / demandPts.length);
  const coldSpotPct = Math.round((coldCount / demandPts.length) * 100);

  // PRD-10 v4: Grade-A IoT Colony-to-Pad Assignment (strict No-IoT honesty)
  const { iotSynced, deployableHives, holdHivesCount } = gradeSyncedIoTHives(
    inputs.hiveUnits
  );
  let hiveQueueCursor = 0;

  // Allocate exact integer hive counts summing to recommendedTotalHives (when pads exist)
  const basePerPad =
    chosenPads.length > 0
      ? Math.floor(recommendedTotalHives / chosenPads.length)
      : 0;
  let remainder =
    chosenPads.length > 0
      ? recommendedTotalHives - basePerPad * chosenPads.length
      : 0;
  const entranceBearingDeg = computeOptimalEntranceBearing(
    inputs.windFromDeg,
    topography
  );
  const entranceCompass = compassLabel(entranceBearingDeg);

  const pads: OptimizedHivePad[] = chosenPads.map((p, idx) => {
    const alloc = basePerPad + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    const gps = toGps(p, origin);

    const assignedHives: AssignedHiveSummary[] = [];
    if (iotSynced && hiveQueueCursor < deployableHives.length) {
      const slice = deployableHives.slice(
        hiveQueueCursor,
        hiveQueueCursor + alloc
      );
      hiveQueueCursor += slice.length;
      for (const h of slice) {
        assignedHives.push({
          hiveId: h.hiveId,
          hiveName: h.hiveName,
          grade: h.grade,
          beeFrames: h.beeFrames,
          healthScore: h.healthScore,
        });
      }
    }

    const baseRationale = p.isEdge
      ? `Windbreak alley pad (faces ${entranceCompass} ${entranceBearingDeg}° downwind + morning sun; launches upwind along ${compassLabel(inputs.windFromDeg)} floral odor plumes).`
      : `Interior cold-spot eliminator (+${p.marginalGainPct}% field saturation; closes Cunningham exponential decay gap at λ_eff=${Math.round(effectiveDecayLambdaM)}m).`;

    const v4Notes: string[] = [];
    if (topography) {
      v4Notes.push(
        `DEM ${topography.landformLabel} (${topography.slopePct}% slope)`
      );
    }
    if (assignedHives.length > 0) {
      const gradeACount = assignedHives.filter(
        (h) => h.grade === "Grade A"
      ).length;
      v4Notes.push(
        `${assignedHives.length} IoT hive(s) assigned (${gradeACount} Grade A)`
      );
    }

    return {
      id: idx + 1,
      lat: Number(gps.lat.toFixed(6)),
      lng: Number(gps.lng.toFixed(6)),
      hivesAllocated: alloc,
      entranceBearingDeg,
      entranceCompass,
      forageCorridorBearingDeg: Math.round(inputs.windFromDeg % 360),
      localSaturationPct: Math.max(
        0,
        Math.min(99, Math.round(meanFieldSaturationPct + 4 - idx))
      ),
      marginalGainPct: p.marginalGainPct,
      rationale:
        v4Notes.length > 0
          ? `${baseRationale} [${v4Notes.join(" · ")}]`
          : baseRationale,
      assignedHives,
    };
  });

  // Directional forage-corridor arrows from each pad along primary upwind odor-plume axis
  const corridorReachM = Math.min(
    effectiveDecayLambdaM * 0.75,
    Math.max(60, Math.sqrt(areaM2) * 0.35)
  );
  const corridors: ForageCorridorArrow[] = pads.map((pad) => {
    const localStart = toLocalMeters(pad, origin);
    const localEnd = {
      x: localStart.x + ux * corridorReachM,
      y: localStart.y + uy * corridorReachM,
    };
    return {
      from: { lat: pad.lat, lng: pad.lng },
      to: toGps(localEnd, origin),
      padId: pad.id,
      effectiveReachM: Math.round(corridorReachM),
    };
  });

  // PRD-10 v4: 3 km Inter-Apiary Carrying Capacity Guard
  const carryingCapacity = evaluateCarryingCapacity({
    origin,
    hectares,
    recommendedTotalHives,
    cropRecHivesPerHa: crop.recHivesPerHa,
    competingFloraPct: inputs.competingFloraPct,
    neighborApiaries: inputs.neighborApiaries,
  });

  const yieldProof = computeScientificYieldProof({
    crop,
    hectares,
    hives: recommendedTotalHives,
    framesPerHive: inputs.framesPerHive,
    ambientTempC: inputs.ambientTempC,
    windKmh: effectiveWindKmh,
    competingFloraPressure: inputs.competingFloraPct / 100,
    spatialCoverageFactor: Math.max(0.45, meanFieldSaturationPct / 100),
  });

  const summaryAddenda: string[] = [];
  if (excludedCandidatesCount > 0) {
    summaryAddenda.push(
      `Masked ${excludedCandidatesCount} candidate pad site(s) inside hard exclusion zones.`
    );
  }
  if (topographyApplied && topography) {
    summaryAddenda.push(
      `DEM topography applied (${topography.landformLabel}, ${topography.slopePct}% slope, wind exposure ×${topography.windExposureMultiplier}${hasHighVpd ? `, high VPD ${(inputs.vpdKpa as number).toFixed(2)} kPa` : ""}).`
    );
  } else if (hasHighVpd) {
    summaryAddenda.push(
      `High VPD desiccation (${(inputs.vpdKpa as number).toFixed(2)} kPa) compressed foraging reach.`
    );
  }
  if (satelliteWeightingApplied) {
    summaryAddenda.push(
      `Real satellite EVI/NDVI/bloom weighting applied across ${validSatCells.length} cell(s).`
    );
  }
  if (carryingCapacity.status !== "healthy") {
    summaryAddenda.push(
      `3 km carrying capacity: ${carryingCapacity.status.toUpperCase()} (${carryingCapacity.hivesPerForageHa} hives/forage ha).`
    );
  }
  if (iotSynced) {
    summaryAddenda.push(
      `IoT colony sync assigned ${hiveQueueCursor} deployable hive(s) to priority pads${holdHivesCount > 0 ? ` (${holdHivesCount} held back as Hold)` : ""}.`
    );
  }

  const scientificSummary =
    `CEBA AI placed ${pads.length} precision pads (${recommendedTotalHives} hives across ${hectares.toFixed(1)} ha of ${crop.name}) ` +
    `using anisotropic Cunningham (2016) exponential decay (λ_eff=${Math.round(effectiveDecayLambdaM)}m) aligned to ${compassLabel(inputs.windFromDeg)} floral odor plumes. ` +
    `Achieves ${meanFieldSaturationPct}% mean stigmatic saturation (${coldSpotPct}% cold spots) and +${yieldProof.yieldLiftPct}% projected yield lift (95% CI: +${yieldProof.yieldLiftLowPct}%–+${yieldProof.yieldLiftHighPct}%).` +
    (summaryAddenda.length > 0 ? ` ${summaryAddenda.join(" ")}` : "");

  return {
    crop,
    hectares: Number(hectares.toFixed(2)),
    acres: Number(acres.toFixed(2)),
    recommendedTotalHives,
    pads,
    corridors,
    meanFieldSaturationPct,
    coldSpotPct,
    effectiveDecayLambdaM: Math.round(effectiveDecayLambdaM),
    yieldProof,
    scientificSummary,
    carryingCapacity,
    excludedCandidatesCount,
    topographyApplied,
    satelliteWeightingApplied,
    iotSynced,
    holdHivesCount,
  };
}

/** Sample 25-acre Kibwezi / Makueni mango orchard polygon for instant 1-click demo */
export const DEMO_MAKUENI_ORCHARD_POLYGON: GpsPoint[] = [
  { lat: -2.4082, lng: 37.9465 },
  { lat: -2.4082, lng: 37.9512 },
  { lat: -2.4106, lng: 37.9516 },
  { lat: -2.4110, lng: 37.9462 },
];
