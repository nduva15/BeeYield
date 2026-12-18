/**
 * BeeYield PRD-10 (BV-GEO-v4.0) Pillar C — Clipped Farm-Polygon Satellite Grid Service.
 *
 * Interfaces directly with `POST /api/v1/satellite/polygon-grid` (`api/_satellite_polygon_grid.py`).
 *
 * Design guarantees:
 * 1. Exact contract alignment with Agent 3's FastAPI Sentinel-2 L2A polygon grid endpoint
 *    (CDSE Statistical API primary + credential-free Element84 STAC fallback).
 * 2. Offline-first 5-day `localStorage` caching (`beeyield_satellite_grid_cache_v1`) keyed
 *    by deterministic polygon hash so rural apiaries keep working without connectivity.
 * 3. STRICT ZERO FABRICATED DATA: never fabricates NDVI, EVI, NDMI, NDWI, YBI, or bloom
 *    indices when offline, cloud-occluded, or limited to STAC scene metadata.
 */

import { supabase } from '@/integrations/supabase/client';
import { supabaseBeeYield, supabaseCEBA } from '@/lib/supabase';

export const SATELLITE_GRID_CACHE_STORAGE_KEY = 'beeyield_satellite_grid_cache_v1';
export const SATELLITE_GRID_CACHE_TTL_MS = 5 * 24 * 60 * 60 * 1000; // 5 days (Sentinel-2 revisit cycle)

const DEFAULT_CELL_SIZE_M = 100;
const DEFAULT_LOOKBACK_DAYS = 45;
const DEFAULT_MAX_CELLS = 64;
const MAX_CACHED_POLYGONS = 25;
const REQUEST_TIMEOUT_MS = 15_000;

export type SatelliteLayerMode = 'none' | 'ndvi' | 'ndmi' | 'bloom' | 'hazards';

export type TemporalWindowKey = '-30d' | '-15d' | 'latest';

export type SatelliteSpectralStatus =
  | 'live_cdse_sentinel2'
  | 'stac_scene_metadata_only'
  | 'cloud_occluded_sar_recommended'
  | 'offline_unavailable'
  | 'no_scene_in_window';

export type DroughtStressLevel =
  | 'severe_drought'
  | 'moderate_water_stress'
  | 'adequate_moisture'
  | 'optimal_hydration'
  | 'unknown';

export interface SatellitePolygonPoint {
  lat: number;
  lng: number;
}

export interface SatelliteGridCellProperties {
  cell_id: string;
  lat: number;
  lng: number;
  /** Exact backend property alias (`center_lat`) from `api/_satellite_polygon_grid.py` */
  center_lat?: number;
  /** Exact backend property alias (`center_lng`) from `api/_satellite_polygon_grid.py` */
  center_lng?: number;
  row?: number;
  col?: number;
  cell_size_m?: number;
  area_m2?: number;
  clipped?: boolean;
  ndvi: number | null;
  evi: number | null;
  ndmi: number | null;
  ndwi: number | null;
  ybi: number | null;
  delta_ndvi_14d: number | null;
  bloom_probability: number | null;
  drought_status: DroughtStressLevel | string | null;
  /** Exact backend property alias (`drought_stress`) from `api/_satellite_polygon_grid.py` */
  drought_stress?: DroughtStressLevel | string | null;
  spectral_status?: SatelliteSpectralStatus | string | null;
}

export interface SatelliteGridGeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface SatelliteGridGeoJsonFeature {
  type: 'Feature';
  id?: string;
  geometry: SatelliteGridGeoJsonPolygon;
  properties: SatelliteGridCellProperties;
}

export interface SatelliteGridFeatureCollection {
  type: 'FeatureCollection';
  features: SatelliteGridGeoJsonFeature[];
}

export interface SatelliteTemporalWindow {
  key: TemporalWindowKey;
  /** Exact backend property alias (`window`) from `api/_satellite_polygon_grid.py` */
  window?: TemporalWindowKey;
  label: string;
  target_date?: string | null;
  scene_id?: string | null;
  acquired_at?: string | null;
  scene_date: string | null;
  cloud_cover_pct: number | null;
  is_cloud_free?: boolean | null;
  optical_cloud_occluded?: boolean;
  ndvi: number | null;
  evi: number | null;
  ndmi: number | null;
  ndwi?: number | null;
  ybi?: number | null;
  delta_ndvi_14d?: number | null;
  bloom_probability: number | null;
  spectral_status: SatelliteSpectralStatus | string;
  /** Exact backend property alias (`status`) from `api/_satellite_polygon_grid.py` */
  status?: SatelliteSpectralStatus | string;
}

export interface SatelliteBloomEvaluation {
  delta_ndvi_14d: number | null;
  phase: string;
  trend: string;
  bloom_probability: number | null;
  advisory: string;
}

export interface SatelliteDroughtStressEvaluation {
  status: DroughtStressLevel | string;
  severity: string | null;
  drought_stressed: boolean | null;
  is_severe: boolean | null;
  ndmi: number | null;
  nectar_risk: string;
  advisory: string;
}

export interface SatelliteGridSummary {
  ndvi: number | null;
  evi: number | null;
  ndmi: number | null;
  ndwi: number | null;
  ybi: number | null;
  delta_ndvi_14d: number | null;
  bloom_probability: number | null;
  bloom_evaluation?: SatelliteBloomEvaluation | null;
  drought_stress?: SatelliteDroughtStressEvaluation | null;
  scene_count?: number;
  cloud_free_scene_count?: number;
}

export interface SatelliteSceneSummary {
  scene_id: string | null;
  source: string | null;
  collection: string | null;
  acquired_at: string | null;
  scene_date: string | null;
  cloud_cover_pct: number | null;
  scl_clear_pct: number | null;
  is_cloud_free: boolean | null;
  platform: string | null;
  mgrs_tile: string | null;
}

export interface SatelliteGridCacheMeta {
  hit: boolean;
  layer: 'live' | 'memory' | 'supabase' | 'localStorage' | 'offline' | string;
  ttl_seconds: number;
  cached_at: string | null;
  expires_at: string | null;
}

export interface SatellitePolygonGridResponse {
  polygon_hash: string;
  source: string;
  provider?: string;
  spectral_status: SatelliteSpectralStatus | string;
  discovery_error?: string | null;
  acquired_at: string | null;
  latest_scene_id?: string | null;
  latest_scene_date?: string | null;
  cloud_cover_pct: number | null;
  cloud_occlusion_threshold_pct?: number;
  optical_cloud_occluded: boolean;
  sar_fallback_recommended: boolean;
  cloud_free_composite_date: string | null;
  sar_continuity_note?: string | null;
  polygon_area_m2?: number;
  polygon_area_ha?: number;
  bbox?: [number, number, number, number];
  centroid?: SatellitePolygonPoint;
  requested_cell_size_m?: number;
  effective_cell_size_m?: number;
  cell_count?: number;
  max_cells?: number;
  lookback_days?: number;
  grid_geojson: SatelliteGridFeatureCollection;
  cells: SatelliteGridCellProperties[];
  temporal_windows: SatelliteTemporalWindow[];
  scenes?: SatelliteSceneSummary[];
  summary: SatelliteGridSummary;
  cached: boolean;
  cache?: SatelliteGridCacheMeta;
  sensors_connected?: false;
  generated_at?: string;
}

export interface FetchSatellitePolygonGridParams {
  polygon: Array<{ lat: number; lng: number }>;
  cellSizeM?: number;
  lookbackDays?: number;
  apiaryId?: string;
  maxCells?: number;
  forceRefresh?: boolean;
}

interface StoredCacheEntry {
  polygon_hash: string;
  request_key: string;
  cached_at: number;
  expires_at: number;
  payload: SatellitePolygonGridResponse;
}

interface StoredCacheEnvelope {
  version: 1;
  entries: Record<string, StoredCacheEntry>;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toNullableNumber(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

function toNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolvePolygonGridEndpoint(): string {
  const customBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (customBase) {
    const clean = customBase.replace(/\/+$/, '');
    return clean.endsWith('/api/v1')
      ? `${clean}/satellite/polygon-grid`
      : `${clean}/api/v1/satellite/polygon-grid`;
  }
  return '/api/v1/satellite/polygon-grid';
}

async function getBearerAccessToken(): Promise<string | null> {
  for (const client of [supabaseBeeYield, supabaseCEBA, supabase]) {
    try {
      const resp = await (client as any)?.auth?.getSession?.();
      const token = resp?.data?.session?.access_token;
      if (typeof token === 'string' && token.trim().length > 0) {
        return token.trim();
      }
    } catch {
      // Try next Supabase client safely
    }
  }
  return null;
}

function normalizeOpenPolygonRing(
  polygon: Array<{ lat: number; lng: number }>,
): Array<[number, number]> {
  const cleaned: Array<[number, number]> = [];
  for (const pt of polygon || []) {
    if (!pt || !isFiniteNumber(pt.lat) || !isFiniteNumber(pt.lng)) continue;
    if (pt.lat < -90 || pt.lat > 90 || pt.lng < -180 || pt.lng > 180) continue;
    const lat = Number(pt.lat.toFixed(6));
    const lng = Number(pt.lng.toFixed(6));
    const prev = cleaned[cleaned.length - 1];
    if (!prev || prev[0] !== lat || prev[1] !== lng) {
      cleaned.push([lat, lng]);
    }
  }
  if (
    cleaned.length >= 2 &&
    cleaned[0][0] === cleaned[cleaned.length - 1][0] &&
    cleaned[0][1] === cleaned[cleaned.length - 1][1]
  ) {
    cleaned.pop();
  }
  return cleaned;
}

function fallbackDeterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >>> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Compute a deterministic polygon hash matching `api/_satellite_polygon_grid.py`'s
 * canonical 6-decimal open-ring SHA-256 format when Web Crypto is available.
 */
export async function computeLocalPolygonHash(
  polygon: Array<{ lat: number; lng: number }>,
): Promise<string> {
  const ring = normalizeOpenPolygonRing(polygon);
  const canonical = JSON.stringify(ring);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(canonical);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back to deterministic non-crypto hash in insecure/test contexts
  }
  return fallbackDeterministicHash(canonical);
}

function buildOfflineTemporalWindows(): SatelliteTemporalWindow[] {
  const specs: Array<{ key: TemporalWindowKey; label: string }> = [
    { key: '-30d', label: 'T-30 Days' },
    { key: '-15d', label: 'T-15 Days' },
    { key: 'latest', label: 'Latest Pass' },
  ];
  return specs.map(({ key, label }) => ({
    key,
    window: key,
    label,
    target_date: null,
    scene_id: null,
    acquired_at: null,
    scene_date: null,
    cloud_cover_pct: null,
    is_cloud_free: null,
    optical_cloud_occluded: false,
    ndvi: null,
    evi: null,
    ndmi: null,
    ndwi: null,
    ybi: null,
    delta_ndvi_14d: null,
    bloom_probability: null,
    spectral_status: 'offline_unavailable',
    status: 'offline_unavailable',
  }));
}

function buildOfflineUnavailableResponse(
  polygonHash: string,
  reason: string,
  cellSizeM: number,
  lookbackDays: number,
  maxCells: number = DEFAULT_MAX_CELLS,
): SatellitePolygonGridResponse {
  const nowIso = new Date().toISOString();
  return {
    polygon_hash: polygonHash,
    source: 'sentinel-2-l2a',
    provider: 'Unavailable (Offline / Unreachable)',
    spectral_status: 'offline_unavailable',
    discovery_error: reason,
    acquired_at: null,
    latest_scene_id: null,
    latest_scene_date: null,
    cloud_cover_pct: null,
    cloud_occlusion_threshold_pct: 30,
    optical_cloud_occluded: false,
    sar_fallback_recommended: false,
    cloud_free_composite_date: null,
    sar_continuity_note: null,
    requested_cell_size_m: cellSizeM,
    effective_cell_size_m: cellSizeM,
    cell_count: 0,
    max_cells: maxCells,
    lookback_days: lookbackDays,
    grid_geojson: {
      type: 'FeatureCollection',
      features: [],
    },
    cells: [],
    temporal_windows: buildOfflineTemporalWindows(),
    scenes: [],
    summary: {
      ndvi: null,
      evi: null,
      ndmi: null,
      ndwi: null,
      ybi: null,
      delta_ndvi_14d: null,
      bloom_probability: null,
      bloom_evaluation: null,
      drought_stress: null,
      scene_count: 0,
      cloud_free_scene_count: 0,
    },
    cached: false,
    cache: {
      hit: false,
      layer: 'offline',
      ttl_seconds: Math.round(SATELLITE_GRID_CACHE_TTL_MS / 1000),
      cached_at: null,
      expires_at: null,
    },
    sensors_connected: false,
    generated_at: nowIso,
  };
}

function normalizeCellProperties(raw: Record<string, unknown>, fallbackIndex: number): SatelliteGridCellProperties {
  const lat = isFiniteNumber(raw.lat)
    ? raw.lat
    : isFiniteNumber(raw.center_lat)
      ? raw.center_lat
      : 0;
  const lng = isFiniteNumber(raw.lng)
    ? raw.lng
    : isFiniteNumber(raw.center_lng)
      ? raw.center_lng
      : 0;
  const droughtStatus = toNullableString(raw.drought_status) ?? toNullableString(raw.drought_stress);

  return {
    cell_id: toNullableString(raw.cell_id) ?? `cell_${fallbackIndex}`,
    lat,
    lng,
    center_lat: isFiniteNumber(raw.center_lat) ? raw.center_lat : lat,
    center_lng: isFiniteNumber(raw.center_lng) ? raw.center_lng : lng,
    row: isFiniteNumber(raw.row) ? raw.row : undefined,
    col: isFiniteNumber(raw.col) ? raw.col : undefined,
    cell_size_m: isFiniteNumber(raw.cell_size_m) ? raw.cell_size_m : undefined,
    area_m2: isFiniteNumber(raw.area_m2) ? raw.area_m2 : undefined,
    clipped: typeof raw.clipped === 'boolean' ? raw.clipped : undefined,
    ndvi: toNullableNumber(raw.ndvi),
    evi: toNullableNumber(raw.evi),
    ndmi: toNullableNumber(raw.ndmi),
    ndwi: toNullableNumber(raw.ndwi),
    ybi: toNullableNumber(raw.ybi),
    delta_ndvi_14d: toNullableNumber(raw.delta_ndvi_14d),
    bloom_probability: toNullableNumber(raw.bloom_probability),
    drought_status: droughtStatus,
    drought_stress: droughtStatus,
    spectral_status: toNullableString(raw.spectral_status),
  };
}

function normalizeTemporalWindow(raw: Record<string, unknown>): SatelliteTemporalWindow | null {
  const rawKey = toNullableString(raw.key) ?? toNullableString(raw.window);
  if (rawKey !== '-30d' && rawKey !== '-15d' && rawKey !== 'latest') {
    return null;
  }
  const status =
    toNullableString(raw.spectral_status) ??
    toNullableString(raw.status) ??
    'no_scene_in_window';

  return {
    key: rawKey,
    window: rawKey,
    label:
      toNullableString(raw.label) ??
      (rawKey === '-30d' ? 'T-30 Days' : rawKey === '-15d' ? 'T-15 Days' : 'Latest Pass'),
    target_date: toNullableString(raw.target_date),
    scene_id: toNullableString(raw.scene_id),
    acquired_at: toNullableString(raw.acquired_at),
    scene_date: toNullableString(raw.scene_date),
    cloud_cover_pct: toNullableNumber(raw.cloud_cover_pct),
    is_cloud_free: typeof raw.is_cloud_free === 'boolean' ? raw.is_cloud_free : null,
    optical_cloud_occluded: Boolean(raw.optical_cloud_occluded),
    ndvi: toNullableNumber(raw.ndvi),
    evi: toNullableNumber(raw.evi),
    ndmi: toNullableNumber(raw.ndmi),
    ndwi: toNullableNumber(raw.ndwi),
    ybi: toNullableNumber(raw.ybi),
    delta_ndvi_14d: toNullableNumber(raw.delta_ndvi_14d),
    bloom_probability: toNullableNumber(raw.bloom_probability),
    spectral_status: status,
    status,
  };
}

/**
 * Normalize raw JSON from `POST /api/v1/satellite/polygon-grid` into a strongly
 * typed `SatellitePolygonGridResponse` while preserving every backend field.
 */
export function normalizeSatelliteGridResponse(
  raw: Record<string, unknown>,
  fallbackHash = '',
): SatellitePolygonGridResponse {
  const rawGeo = (raw.grid_geojson ?? {}) as Record<string, unknown>;
  const rawFeatures = Array.isArray(rawGeo.features) ? rawGeo.features : [];

  const features: SatelliteGridGeoJsonFeature[] = [];
  for (let i = 0; i < rawFeatures.length; i += 1) {
    const feat = rawFeatures[i];
    if (!feat || typeof feat !== 'object') continue;
    const featObj = feat as Record<string, unknown>;
    const geom = featObj.geometry as Record<string, unknown> | undefined;
    if (!geom || geom.type !== 'Polygon' || !Array.isArray(geom.coordinates)) continue;
    const props = normalizeCellProperties(
      (featObj.properties && typeof featObj.properties === 'object'
        ? (featObj.properties as Record<string, unknown>)
        : {}),
      i,
    );
    features.push({
      type: 'Feature',
      id: toNullableString(featObj.id) ?? props.cell_id,
      geometry: {
        type: 'Polygon',
        coordinates: geom.coordinates as number[][][],
      },
      properties: props,
    });
  }

  const rawCells = Array.isArray(raw.cells) ? raw.cells : null;
  const cells: SatelliteGridCellProperties[] = rawCells
    ? rawCells
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => normalizeCellProperties(item, idx))
    : features.map((f) => f.properties);

  const rawWindows = Array.isArray(raw.temporal_windows) ? raw.temporal_windows : [];
  const temporalWindows = rawWindows
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .map((w) => normalizeTemporalWindow(w))
    .filter((w): w is SatelliteTemporalWindow => w !== null);

  const rawSummary =
    raw.summary && typeof raw.summary === 'object'
      ? (raw.summary as Record<string, unknown>)
      : {};

  const rawCache =
    raw.cache && typeof raw.cache === 'object'
      ? (raw.cache as Record<string, unknown>)
      : null;

  const cacheHit = Boolean(raw.cached ?? rawCache?.hit ?? false);
  const spectralStatus = toNullableString(raw.spectral_status) ?? 'offline_unavailable';

  return {
    polygon_hash: toNullableString(raw.polygon_hash) ?? fallbackHash,
    source: toNullableString(raw.source) ?? 'sentinel-2-l2a',
    provider: toNullableString(raw.provider) ?? undefined,
    spectral_status: spectralStatus,
    discovery_error: toNullableString(raw.discovery_error),
    acquired_at: toNullableString(raw.acquired_at),
    latest_scene_id: toNullableString(raw.latest_scene_id),
    latest_scene_date: toNullableString(raw.latest_scene_date),
    cloud_cover_pct: toNullableNumber(raw.cloud_cover_pct),
    cloud_occlusion_threshold_pct: isFiniteNumber(raw.cloud_occlusion_threshold_pct)
      ? raw.cloud_occlusion_threshold_pct
      : 30,
    optical_cloud_occluded: Boolean(raw.optical_cloud_occluded),
    sar_fallback_recommended: Boolean(raw.sar_fallback_recommended),
    cloud_free_composite_date: toNullableString(raw.cloud_free_composite_date),
    sar_continuity_note: toNullableString(raw.sar_continuity_note),
    polygon_area_m2: isFiniteNumber(raw.polygon_area_m2) ? raw.polygon_area_m2 : undefined,
    polygon_area_ha: isFiniteNumber(raw.polygon_area_ha) ? raw.polygon_area_ha : undefined,
    bbox: Array.isArray(raw.bbox) && raw.bbox.length === 4 ? (raw.bbox as [number, number, number, number]) : undefined,
    centroid:
      raw.centroid && typeof raw.centroid === 'object'
        ? (raw.centroid as SatellitePolygonPoint)
        : undefined,
    requested_cell_size_m: isFiniteNumber(raw.requested_cell_size_m)
      ? raw.requested_cell_size_m
      : undefined,
    effective_cell_size_m: isFiniteNumber(raw.effective_cell_size_m)
      ? raw.effective_cell_size_m
      : undefined,
    cell_count: isFiniteNumber(raw.cell_count) ? raw.cell_count : features.length,
    max_cells: isFiniteNumber(raw.max_cells) ? raw.max_cells : undefined,
    lookback_days: isFiniteNumber(raw.lookback_days) ? raw.lookback_days : undefined,
    grid_geojson: {
      type: 'FeatureCollection',
      features,
    },
    cells,
    temporal_windows: temporalWindows,
    scenes: Array.isArray(raw.scenes) ? (raw.scenes as SatelliteSceneSummary[]) : undefined,
    summary: {
      ndvi: toNullableNumber(rawSummary.ndvi),
      evi: toNullableNumber(rawSummary.evi),
      ndmi: toNullableNumber(rawSummary.ndmi),
      ndwi: toNullableNumber(rawSummary.ndwi),
      ybi: toNullableNumber(rawSummary.ybi),
      delta_ndvi_14d: toNullableNumber(rawSummary.delta_ndvi_14d),
      bloom_probability: toNullableNumber(rawSummary.bloom_probability),
      bloom_evaluation:
        rawSummary.bloom_evaluation && typeof rawSummary.bloom_evaluation === 'object'
          ? (rawSummary.bloom_evaluation as SatelliteBloomEvaluation)
          : null,
      drought_stress:
        rawSummary.drought_stress && typeof rawSummary.drought_stress === 'object'
          ? (rawSummary.drought_stress as SatelliteDroughtStressEvaluation)
          : null,
      scene_count: isFiniteNumber(rawSummary.scene_count) ? rawSummary.scene_count : undefined,
      cloud_free_scene_count: isFiniteNumber(rawSummary.cloud_free_scene_count)
        ? rawSummary.cloud_free_scene_count
        : undefined,
    },
    cached: cacheHit,
    cache: rawCache
      ? {
          hit: cacheHit,
          layer: toNullableString(rawCache.layer) ?? 'live',
          ttl_seconds: isFiniteNumber(rawCache.ttl_seconds)
            ? rawCache.ttl_seconds
            : Math.round(SATELLITE_GRID_CACHE_TTL_MS / 1000),
          cached_at: toNullableString(rawCache.cached_at),
          expires_at: toNullableString(rawCache.expires_at),
        }
      : undefined,
    sensors_connected: false,
    generated_at: toNullableString(raw.generated_at) ?? undefined,
  };
}

function readCacheEnvelope(): StoredCacheEnvelope {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { version: 1, entries: {} };
  }
  try {
    const raw = window.localStorage.getItem(SATELLITE_GRID_CACHE_STORAGE_KEY);
    if (!raw) return { version: 1, entries: {} };
    const parsed = JSON.parse(raw) as Partial<StoredCacheEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.entries || typeof parsed.entries !== 'object') {
      return { version: 1, entries: {} };
    }
    return { version: 1, entries: parsed.entries };
  } catch {
    return { version: 1, entries: {} };
  }
}

function writeCacheEnvelope(envelope: StoredCacheEnvelope): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const now = Date.now();
    const validEntries = Object.entries(envelope.entries)
      .filter(([, entry]) => entry && typeof entry.expires_at === 'number' && entry.expires_at > now)
      .sort((a, b) => (b[1].cached_at ?? 0) - (a[1].cached_at ?? 0))
      .slice(0, MAX_CACHED_POLYGONS);

    const pruned: StoredCacheEnvelope = {
      version: 1,
      entries: Object.fromEntries(validEntries),
    };
    window.localStorage.setItem(SATELLITE_GRID_CACHE_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore quota or private-mode localStorage errors
  }
}

function getCachedPolygonGrid(
  requestKey: string,
): SatellitePolygonGridResponse | null {
  const envelope = readCacheEnvelope();
  const now = Date.now();
  const entry = envelope.entries[requestKey];
  if (!entry || !entry.payload || typeof entry.expires_at !== 'number' || entry.expires_at <= now) {
    return null;
  }
  if (entry.payload.spectral_status === 'offline_unavailable') {
    return null;
  }
  return {
    ...entry.payload,
    cached: true,
    cache: {
      hit: true,
      layer: 'localStorage',
      ttl_seconds: Math.round(SATELLITE_GRID_CACHE_TTL_MS / 1000),
      cached_at: new Date(entry.cached_at).toISOString(),
      expires_at: new Date(entry.expires_at).toISOString(),
    },
  };
}

function saveCachedPolygonGrid(
  polygonHash: string,
  requestKey: string,
  payload: SatellitePolygonGridResponse,
): void {
  if (payload.spectral_status === 'offline_unavailable') return;
  const envelope = readCacheEnvelope();
  const now = Date.now();
  const record: StoredCacheEntry = {
    polygon_hash: payload.polygon_hash || polygonHash,
    request_key: requestKey,
    cached_at: now,
    expires_at: now + SATELLITE_GRID_CACHE_TTL_MS,
    payload,
  };
  envelope.entries[requestKey] = record;
  writeCacheEnvelope(envelope);
}

/**
 * Clear locally cached polygon satellite grids (useful for manual reset or testing).
 */
export function clearSatelliteGridCache(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SATELLITE_GRID_CACHE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetch a clipped farm-polygon Sentinel-2 L2A spectral grid from
 * `POST /api/v1/satellite/polygon-grid` with 5-day offline-first localStorage caching.
 *
 * Strictly zero fabricated NDVI/NDMI/bloom values when offline or unreachable.
 */
export async function fetchSatellitePolygonGrid(
  params: FetchSatellitePolygonGridParams,
): Promise<SatellitePolygonGridResponse> {
  const cellSizeM = isFiniteNumber(params.cellSizeM) && params.cellSizeM > 0
    ? params.cellSizeM
    : DEFAULT_CELL_SIZE_M;
  const lookbackDays = isFiniteNumber(params.lookbackDays)
    ? Math.max(15, Math.min(90, Math.round(params.lookbackDays)))
    : DEFAULT_LOOKBACK_DAYS;
  const maxCells =
    isFiniteNumber(params.maxCells) && params.maxCells >= 1
      ? Math.min(256, Math.round(params.maxCells))
      : DEFAULT_MAX_CELLS;
  const forceRefresh = Boolean(params.forceRefresh);

  const openRing = normalizeOpenPolygonRing(params.polygon);
  const localHash = await computeLocalPolygonHash(params.polygon);
  const requestKey = `${localHash}:${cellSizeM.toFixed(1)}:${lookbackDays}:${maxCells}`;

  if (openRing.length < 3) {
    return buildOfflineUnavailableResponse(
      localHash,
      'invalid_polygon_fewer_than_3_vertices',
      cellSizeM,
      lookbackDays,
      maxCells,
    );
  }

  const cachedHit = getCachedPolygonGrid(requestKey);
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOffline) {
    if (cachedHit) return cachedHit;
    return buildOfflineUnavailableResponse(
      localHash,
      'browser_offline',
      cellSizeM,
      lookbackDays,
      maxCells,
    );
  }

  if (!forceRefresh && cachedHit) {
    return cachedHit;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const bearerToken = await getBearerAccessToken();
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }

  const body: Record<string, unknown> = {
    polygon: openRing,
    cell_size_m: cellSizeM,
    lookback_days: lookbackDays,
    max_cells: maxCells,
  };
  if (params.apiaryId && params.apiaryId.trim().length > 0) {
    body.apiary_id = params.apiaryId.trim();
  }
  if (forceRefresh) {
    body.force_refresh = true;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    : null;

  try {
    const response = await fetch(resolvePolygonGridEndpoint(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller?.signal,
    });

    if (!response.ok) {
      if (cachedHit) return cachedHit;
      return buildOfflineUnavailableResponse(
        localHash,
        `http_${response.status}`,
        cellSizeM,
        lookbackDays,
        maxCells,
      );
    }

    const rawJson = (await response.json()) as Record<string, unknown>;
    if (!rawJson || typeof rawJson !== 'object') {
      if (cachedHit) return cachedHit;
      return buildOfflineUnavailableResponse(
        localHash,
        'invalid_json_response',
        cellSizeM,
        lookbackDays,
        maxCells,
      );
    }

    const normalized = normalizeSatelliteGridResponse(rawJson, localHash);
    if (normalized.spectral_status !== 'offline_unavailable') {
      saveCachedPolygonGrid(localHash, requestKey, normalized);
    }
    return normalized;
  } catch (err) {
    if (cachedHit) return cachedHit;
    const reason = err instanceof Error && err.name === 'AbortError' ? 'request_timeout' : 'network_unreachable';
    return buildOfflineUnavailableResponse(localHash, reason, cellSizeM, lookbackDays, maxCells);
  } finally {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  }
}

/**
 * Pure color mapper for a satellite grid cell given the active `SatelliteLayerMode`.
 *
 * Strictly returns `null` when `mode === 'none'` or when the requested spectral
 * observation is `null` / non-finite, ensuring Leaflet renders a neutral outline
 * instead of fabricated green/red heatmaps.
 */
export function getSatelliteCellColor(
  mode: SatelliteLayerMode,
  props: SatelliteGridCellProperties,
): string | null {
  if (!props || mode === 'none') return null;

  if (mode === 'ndvi') {
    const ndvi = props.ndvi;
    if (!isFiniteNumber(ndvi)) return null;
    if (ndvi < 0.15) return '#b45309'; // bare soil / dormant
    if (ndvi < 0.30) return '#d97706'; // sparse vegetation
    if (ndvi < 0.45) return '#eab308'; // emerging canopy
    if (ndvi < 0.60) return '#84cc16'; // healthy vegetation
    if (ndvi < 0.75) return '#22c55e'; // vigorous canopy
    return '#059669'; // peak dense canopy
  }

  if (mode === 'ndmi') {
    const ndmi = props.ndmi;
    if (!isFiniteNumber(ndmi)) return null;
    if (ndmi < 0.0) return '#dc2626'; // severe drought
    if (ndmi < 0.2) return '#f59e0b'; // moderate water stress
    if (ndmi < 0.4) return '#38bdf8'; // adequate moisture
    return '#0284c7'; // optimal hydration
  }

  if (mode === 'bloom') {
    const bloomProb = props.bloom_probability;
    if (isFiniteNumber(bloomProb)) {
      if (bloomProb < 0.25) return '#94a3b8'; // minimal bloom activity
      if (bloomProb < 0.45) return '#fde047'; // pre-bloom green-up
      if (bloomProb < 0.65) return '#facc15'; // active bloom onset
      if (bloomProb < 0.80) return '#f59e0b'; // strong bloom window
      return '#ec4899'; // peak floral bloom hotspot
    }
    const ybi = props.ybi;
    if (isFiniteNumber(ybi)) {
      if (ybi < 0.08) return '#94a3b8';
      if (ybi < 0.16) return '#fde047';
      if (ybi < 0.26) return '#facc15';
      if (ybi < 0.35) return '#f59e0b';
      return '#ec4899';
    }
    return null;
  }

  if (mode === 'hazards') {
    const drought = (props.drought_status ?? props.drought_stress ?? null)?.toLowerCase() ?? null;
    const ndmi = props.ndmi;
    const deltaNdvi = props.delta_ndvi_14d;
    const hasDroughtLabel = Boolean(drought && drought !== 'unknown');
    const hasRealMetric = hasDroughtLabel || isFiniteNumber(ndmi) || isFiniteNumber(deltaNdvi);
    if (!hasRealMetric) return null;

    if (
      drought === 'severe_drought' ||
      (isFiniteNumber(ndmi) && ndmi < 0.0) ||
      (isFiniteNumber(deltaNdvi) && deltaNdvi <= -0.08)
    ) {
      return '#dc2626'; // severe drought or sharp canopy drop
    }
    if (
      drought === 'moderate_water_stress' ||
      (isFiniteNumber(ndmi) && ndmi < 0.2) ||
      (isFiniteNumber(deltaNdvi) && deltaNdvi <= -0.03)
    ) {
      return '#f97316'; // moderate moisture deficit or post-bloom decline
    }
    return '#10b981'; // low hazard / stable hydrated canopy
  }

  return null;
}
