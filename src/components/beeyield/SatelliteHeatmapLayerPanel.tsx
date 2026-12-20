import React, { useMemo } from 'react';
import { Polygon, Tooltip } from 'react-leaflet';
import {
  CloudOff,
  Droplets,
  EyeOff,
  Flower2,
  Layers,
  Leaf,
  Loader2,
  RefreshCw,
  Satellite,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getSatelliteCellColor,
  type SatelliteGridCellProperties,
  type SatelliteLayerMode,
  type SatellitePolygonGridResponse,
  type SatelliteTemporalWindow,
  type TemporalWindowKey,
} from '@/services/satelliteGridService';

export interface SatelliteGridMapOverlayProps {
  grid: SatellitePolygonGridResponse | null;
  layerMode: SatelliteLayerMode;
  selectedWindow?: TemporalWindowKey;
}

export interface SatelliteLayerControlBarProps {
  grid: SatellitePolygonGridResponse | null;
  loading: boolean;
  layerMode: SatelliteLayerMode;
  onLayerModeChange: (mode: SatelliteLayerMode) => void;
  selectedWindow: TemporalWindowKey;
  onWindowChange: (window: TemporalWindowKey) => void;
  onRefresh: () => void;
  className?: string;
}

const LAYER_OPTIONS: Array<{
  mode: SatelliteLayerMode;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    mode: 'none',
    label: 'Off',
    shortDesc: 'Hide satellite grid',
    icon: EyeOff,
    activeClass:
      'bg-slate-800 text-white border-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-200',
  },
  {
    mode: 'ndvi',
    label: 'NDVI Vigor',
    shortDesc: 'Canopy greenness (B08/B04)',
    icon: Leaf,
    activeClass:
      'bg-emerald-600 text-white border-emerald-500 shadow-sm shadow-emerald-600/20',
  },
  {
    mode: 'ndmi',
    label: 'NDMI Drought',
    shortDesc: 'Canopy moisture (B08/B11)',
    icon: Droplets,
    activeClass:
      'bg-sky-600 text-white border-sky-500 shadow-sm shadow-sky-600/20',
  },
  {
    mode: 'bloom',
    label: 'Bloom Index',
    shortDesc: '14d ΔNDVI + YBI floral surge',
    icon: Flower2,
    activeClass:
      'bg-amber-500 text-slate-950 border-amber-400 shadow-sm shadow-amber-500/20',
  },
  {
    mode: 'hazards',
    label: 'Hazards',
    shortDesc: 'Drought & canopy stress zones',
    icon: ShieldAlert,
    activeClass:
      'bg-rose-600 text-white border-rose-500 shadow-sm shadow-rose-600/20',
  },
];

const TEMPORAL_WINDOW_SPECS: Array<{ key: TemporalWindowKey; label: string }> = [
  { key: '-30d', label: '-30d' },
  { key: '-15d', label: '-15d' },
  { key: 'latest', label: 'Latest' },
];

const LAYER_LEGENDS: Record<
  Exclude<SatelliteLayerMode, 'none'>,
  { title: string; stops: Array<{ color: string; label: string }> }
> = {
  ndvi: {
    title: 'NDVI Vigor',
    stops: [
      { color: '#b45309', label: '<0.15 Bare' },
      { color: '#eab308', label: '0.30–0.45' },
      { color: '#84cc16', label: '0.45–0.60' },
      { color: '#059669', label: '≥0.75 Dense' },
    ],
  },
  ndmi: {
    title: 'NDMI Moisture',
    stops: [
      { color: '#dc2626', label: '<0.00 Severe' },
      { color: '#f59e0b', label: '0.00–0.20 Stress' },
      { color: '#38bdf8', label: '0.20–0.40 Adequate' },
      { color: '#0284c7', label: '≥0.40 Optimal' },
    ],
  },
  bloom: {
    title: 'Bloom Index',
    stops: [
      { color: '#94a3b8', label: '<25% Low' },
      { color: '#fde047', label: '25–45% Pre' },
      { color: '#f59e0b', label: '65–80% High' },
      { color: '#ec4899', label: '≥80% Peak' },
    ],
  },
  hazards: {
    title: 'Agronomic Hazards',
    stops: [
      { color: '#10b981', label: 'Clear' },
      { color: '#f97316', label: 'Moderate Stress' },
      { color: '#dc2626', label: 'Severe Drought / Drop' },
    ],
  },
};

function findTemporalWindow(
  grid: SatellitePolygonGridResponse | null,
  windowKey: TemporalWindowKey,
): SatelliteTemporalWindow | null {
  if (!grid || !Array.isArray(grid.temporal_windows)) return null;
  return (
    grid.temporal_windows.find(
      (w) => w.key === windowKey || w.window === windowKey,
    ) ?? null
  );
}

function deriveDroughtFromNdmi(ndmi: number | null): string | null {
  if (ndmi == null || !Number.isFinite(ndmi)) return null;
  if (ndmi < 0.0) return 'severe_drought';
  if (ndmi < 0.2) return 'moderate_water_stress';
  if (ndmi < 0.4) return 'adequate_moisture';
  return 'optimal_hydration';
}

function formatDroughtLabel(status: string | null | undefined): string {
  switch (status) {
    case 'severe_drought':
      return 'Severe drought';
    case 'moderate_water_stress':
      return 'Moderate water stress';
    case 'adequate_moisture':
      return 'Adequate moisture';
    case 'optimal_hydration':
      return 'Optimal hydration';
    case 'unknown':
      return 'Unknown';
    default:
      return '—';
  }
}

function formatMetric(value: number | null | undefined, digits = 3, signed = false): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const prefix = signed && value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(digits)}`;
}

function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

function formatShortDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return 'No scene';
  return isoOrDate.slice(0, 10);
}

function toLeafletRing(ring: number[][] | undefined): Array<[number, number]> {
  if (!Array.isArray(ring)) return [];
  const positions: Array<[number, number]> = [];
  for (const coord of ring) {
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const lng = coord[0];
    const lat = coord[1];
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      positions.push([lat, lng]);
    }
  }
  return positions;
}

function getEffectiveCellProperties(
  cellProps: SatelliteGridCellProperties,
  selectedWindow: TemporalWindowKey,
  activeWindow: SatelliteTemporalWindow | null,
): { props: SatelliteGridCellProperties; isWindowComposite: boolean } {
  if (selectedWindow === 'latest') {
    return { props: cellProps, isWindowComposite: false };
  }

  const ndmi = activeWindow?.ndmi ?? null;
  return {
    isWindowComposite: true,
    props: {
      ...cellProps,
      ndvi: activeWindow?.ndvi ?? null,
      evi: activeWindow?.evi ?? null,
      ndmi,
      ndwi: activeWindow?.ndwi ?? null,
      ybi: activeWindow?.ybi ?? null,
      delta_ndvi_14d: activeWindow?.delta_ndvi_14d ?? null,
      bloom_probability: activeWindow?.bloom_probability ?? null,
      drought_status: deriveDroughtFromNdmi(ndmi),
      drought_stress: deriveDroughtFromNdmi(ndmi),
      spectral_status: activeWindow?.spectral_status ?? activeWindow?.status ?? 'no_scene_in_window',
    },
  };
}

/**
 * React-Leaflet map overlay rendering clipped Sentinel-2 L2A polygon grid cells.
 *
 * Strictly zero fabrication: when a cell's spectral metric for the active `layerMode`
 * is `null` (cloud occlusion, STAC scene metadata only, or offline), renders a subtle
 * neutral dashed outline with an honest tooltip rather than fake green/red colors.
 */
export const SatelliteGridMapOverlay: React.FC<SatelliteGridMapOverlayProps> = React.memo(function SatelliteGridMapOverlay({
  grid,
  layerMode,
  selectedWindow = 'latest',
}) {
  const activeWindow = useMemo(
    () => findTemporalWindow(grid, selectedWindow),
    [grid, selectedWindow],
  );

  const renderedCells = useMemo(() => {
    if (!grid || layerMode === 'none') return [];
    const features = grid.grid_geojson?.features;
    if (!Array.isArray(features) || features.length === 0) return [];

    return features
      .map((feature, index) => {
        const exteriorRing = feature.geometry?.coordinates?.[0];
        const positions = toLeafletRing(exteriorRing);
        if (positions.length < 3) return null;

        const { props, isWindowComposite } = getEffectiveCellProperties(
          feature.properties,
          selectedWindow,
          activeWindow,
        );
        const fillColor = getSatelliteCellColor(layerMode, props);
        const hasRealSpectral = fillColor !== null;
        const pathOptions = hasRealSpectral
          ? {
              color: fillColor,
              weight: 1,
              opacity: 0.85,
              fillColor,
              fillOpacity: 0.46,
            }
          : {
              color: '#64748b',
              weight: 1,
              opacity: 0.55,
              dashArray: '3 3',
              fillColor: '#94a3b8',
              fillOpacity: 0.08,
            };

        return {
          key: `${feature.id ?? props.cell_id ?? index}-${layerMode}-${selectedWindow}`,
          positions,
          props,
          hasRealSpectral,
          pathOptions,
          isWindowComposite,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [grid, layerMode, selectedWindow, activeWindow]);

  if (!grid || layerMode === 'none' || renderedCells.length === 0) {
    return null;
  }

  const activeLayerMeta = LAYER_OPTIONS.find((opt) => opt.mode === layerMode);
  const sceneDateLabel = formatShortDate(
    activeWindow?.scene_date ?? grid.latest_scene_date ?? grid.acquired_at,
  );
  const cloudPct = activeWindow?.cloud_cover_pct ?? grid.cloud_cover_pct;
  const isWindowOccluded =
    activeWindow?.optical_cloud_occluded ?? grid.optical_cloud_occluded;

  return (
    <>
      {renderedCells.map(({ key, positions, props, hasRealSpectral, pathOptions, isWindowComposite }) => {
        return (
          <Polygon key={key} positions={positions} pathOptions={pathOptions}>
            <Tooltip sticky direction="top" opacity={0.96}>
              <div className="min-w-[185px] space-y-1 text-[11px] leading-snug text-slate-800">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
                  <span className="font-semibold text-slate-900">
                    {props.cell_id}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {activeLayerMeta?.label ?? layerMode.toUpperCase()}
                  </span>
                </div>

                {hasRealSpectral ? (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-0.5 font-mono text-[10.5px]">
                    <span className="text-slate-500">NDVI</span>
                    <span className="text-right font-semibold text-slate-900">
                      {formatMetric(props.ndvi, 3)}
                    </span>

                    <span className="text-slate-500">EVI</span>
                    <span className="text-right font-semibold text-slate-900">
                      {formatMetric(props.evi, 3)}
                    </span>

                    <span className="text-slate-500">NDMI</span>
                    <span className="text-right font-semibold text-slate-900">
                      {formatMetric(props.ndmi, 3)}
                    </span>

                    <span className="text-slate-500">YBI</span>
                    <span className="text-right font-semibold text-slate-900">
                      {formatMetric(props.ybi, 3)}
                    </span>

                    <span className="text-slate-500">14d ΔNDVI</span>
                    <span className="text-right font-semibold text-slate-900">
                      {formatMetric(props.delta_ndvi_14d, 3, true)}
                    </span>

                    <span className="text-slate-500">Bloom Prob</span>
                    <span className="text-right font-semibold text-slate-900">
                      {props.bloom_probability != null
                        ? `${Math.round(props.bloom_probability * 100)}%`
                        : '—'}
                    </span>

                    <span className="text-slate-500">Moisture</span>
                    <span className="text-right font-sans font-medium text-slate-800">
                      {formatDroughtLabel(props.drought_status ?? props.drought_stress)}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1 pt-0.5">
                    <p className="font-medium text-slate-700">
                      No spectral pixels (cloud/STAC metadata)
                    </p>
                    {isWindowOccluded && (
                      <p className="text-[10px] text-amber-700">
                        Cloud occluded ({formatPercent(cloudPct, 0)}) · SAR recommended
                        {grid.cloud_free_composite_date
                          ? ` · Clear pass ${grid.cloud_free_composite_date}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1 text-[10px] text-slate-500">
                  <span>
                    {sceneDateLabel}
                    {isWindowComposite ? ` (${selectedWindow})` : ''}
                  </span>
                  <span>
                    Cloud: {cloudPct != null ? `${Math.round(cloudPct)}%` : '—'}
                  </span>
                </div>
              </div>
            </Tooltip>
          </Polygon>
        );
      })}
    </>
  );
});

interface StatusBadgeDescriptor {
  label: string;
  toneClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getHonestStatusBadge(
  grid: SatellitePolygonGridResponse | null,
): StatusBadgeDescriptor {
  if (!grid || grid.spectral_status === 'offline_unavailable') {
    return {
      label: 'Offline / Awaiting Scene',
      toneClass:
        'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/35',
      icon: WifiOff,
    };
  }
  if (
    grid.optical_cloud_occluded ||
    grid.spectral_status === 'cloud_occluded_sar_recommended'
  ) {
    return {
      label: 'Cloud Occluded · SAR Recommended',
      toneClass:
        'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
      icon: CloudOff,
    };
  }
  if (grid.spectral_status === 'live_cdse_sentinel2') {
    return {
      label: 'Live Sentinel-2 L2A',
      toneClass:
        'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35',
      icon: Satellite,
    };
  }
  if (grid.spectral_status === 'stac_scene_metadata_only') {
    return {
      label: 'STAC Scene Metadata',
      toneClass:
        'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/35',
      icon: Satellite,
    };
  }
  return {
    label: 'Offline / Awaiting Scene',
    toneClass:
      'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/35',
    icon: WifiOff,
  };
}

/**
 * Compact Tailwind control bar for switching Sentinel-2 L2A polygon layers
 * (`Off`, `NDVI Vigor`, `NDMI Drought`, `Bloom Index`, `Hazards`) and scrubbing
 * across the 3 real temporal windows (`-30d`, `-15d`, `Latest`) with strictly
 * honest spectral status reporting.
 */
export const SatelliteLayerControlBar: React.FC<SatelliteLayerControlBarProps> = ({
  grid,
  loading,
  layerMode,
  onLayerModeChange,
  selectedWindow,
  onWindowChange,
  onRefresh,
  className,
}) => {
  const statusBadge = useMemo(() => getHonestStatusBadge(grid), [grid]);
  const StatusIcon = statusBadge.icon;
  const activeLegend = layerMode !== 'none' ? LAYER_LEGENDS[layerMode] : null;
  const activeWindow = useMemo(
    () => findTemporalWindow(grid, selectedWindow),
    [grid, selectedWindow],
  );

  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200/90 bg-white/95 p-2.5 shadow-sm backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95',
        className,
      )}
    >
      {/* Top row: Header + Honest Status Badge + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span className="text-xs font-semibold tracking-tight text-slate-800 dark:text-slate-100">
            Sentinel-2 Polygon Grid
          </span>
          {grid?.cell_count != null && grid.cell_count > 0 && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {grid.cell_count} cells
            </span>
          )}
          {grid?.cached && (
            <span
              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              title="Loaded from 5-day offline cache"
            >
              5d Cache
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
              statusBadge.toneClass,
            )}
          >
            {loading ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <StatusIcon className="h-3 w-3" />
            )}
            <span>{loading ? 'Syncing Sentinel-2…' : statusBadge.label}</span>
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh Sentinel-2 polygon grid"
            title="Refresh Sentinel-2 scene"
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
            )}
          >
            <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Middle row: Layer Toggle Pills */}
      <div
        role="group"
        aria-label="Satellite spectral layer mode"
        className="flex flex-wrap items-center gap-1"
      >
        {LAYER_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = layerMode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              aria-pressed={active}
              title={option.shortDesc}
              onClick={() => onLayerModeChange(option.mode)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
                active
                  ? option.activeClass
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800',
              )}
            >
              <Icon className="h-3 w-3" />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>

      {/* Temporal Scrubber Row: -30d | -15d | Latest */}
      <div
        role="group"
        aria-label="Temporal Sentinel-2 bloom scrubber"
        className="mt-2 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800"
      >
        {TEMPORAL_WINDOW_SPECS.map(({ key, label }) => {
          const win = findTemporalWindow(grid, key);
          const active = selectedWindow === key;
          const sceneDate = win?.scene_date ? formatShortDate(win.scene_date) : 'No scene';
          const cloudVal = win?.cloud_cover_pct;
          const cloudThreshold = grid?.cloud_occlusion_threshold_pct ?? 30;
          const isCloudy = cloudVal != null && cloudVal > cloudThreshold;

          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onWindowChange(key)}
              className={cn(
                'flex flex-col items-start rounded-lg border px-2 py-1 text-left transition-all',
                active
                  ? 'border-emerald-500/70 bg-emerald-50/80 text-emerald-950 shadow-xs dark:border-emerald-500/60 dark:bg-emerald-950/40 dark:text-emerald-100'
                  : 'border-slate-200/80 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-700/70 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800',
              )}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="text-[11px] font-semibold">{label}</span>
                <span
                  className={cn(
                    'text-[10px] font-medium tabular-nums',
                    isCloudy
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400',
                  )}
                >
                  {cloudVal != null ? `${Math.round(cloudVal)}% cld` : '—'}
                </span>
              </div>
              <span className="truncate text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                {sceneDate}
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Legend & Honest Cloud / Metadata Footnote */}
      {activeLegend && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {activeLegend.title}:
            </span>
            {activeLegend.stops.map((stop) => (
              <span key={stop.label} className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-xs"
                  style={{ backgroundColor: stop.color }}
                />
                <span>{stop.label}</span>
              </span>
            ))}
          </div>

          {grid?.optical_cloud_occluded && grid.cloud_free_composite_date ? (
            <span className="font-medium text-amber-700 dark:text-amber-300">
              Clear composite: {grid.cloud_free_composite_date}
            </span>
          ) : grid?.spectral_status === 'stac_scene_metadata_only' ? (
            <span className="text-sky-700 dark:text-sky-300">
              Scene metadata verified · pixel stats require CDSE credentials
            </span>
          ) : activeWindow?.ndvi != null && selectedWindow !== 'latest' ? (
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {selectedWindow} NDVI {formatMetric(activeWindow.ndvi, 3)}
            </span>
          ) : grid?.summary?.ndvi != null && selectedWindow === 'latest' ? (
            <span className="font-mono text-slate-700 dark:text-slate-300">
              Mean NDVI {formatMetric(grid.summary.ndvi, 3)}
              {grid.summary.ndmi != null ? ` · NDMI ${formatMetric(grid.summary.ndmi, 3)}` : ''}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
};
