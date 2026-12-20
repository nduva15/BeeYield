import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Download,
  Droplets,
  FileJson,
  FileText,
  Hexagon,
  LayoutGrid,
  MapPin,
  Radio,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Sprout,
  Sun,
  Table2,
  Trees,
  Waves,
  Wind,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { type LiveWeatherData } from "@/services/weatherService";
import {
  fetchHiveSatelliteForage,
  getCebaTrainedPointCount,
  getStoredUserDailyReports,
  getUserTodayCombinedDailyTotal,
  syncUserHourlyDataPointsAndTrainCeba,
  type HiveSatelliteForagePayload,
  type HourlyHiveDataPoint,
  type StoredUserDailyReport,
} from "@/services/hourlyDataPointService";
import { CebaTrainingReportsPanel } from "@/components/beeyield/CebaTrainingReportsPanel";
import { exportCsvFile, exportJsonFile } from "@/lib/dashboardExport";
import { useViewMode } from "@/contexts/ViewModeContext";
import { ActionPlaybookCard } from "@/components/beeyield/ActionPlaybookCard";
import { buildSatelliteForagePlaybook } from "@/lib/beekeeper-playbook";

export interface UserHourlyDataHubProps {
  apiaryId: string;
  apiaryName: string;
  latitude: number;
  longitude: number;
  hives: Array<{ id: string; name?: string | null; hive_code?: string | null }>;
  weather: LiveWeatherData | null;
  className?: string;
}

const VERDICT_STYLES: Record<
  HourlyHiveDataPoint["flight_verdict"],
  { label: string; pill: string; heatCell: string }
> = {
  optimal: {
    label: "Good Flight",
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    heatCell: "bg-emerald-500",
  },
  moderate: {
    label: "Fair Flight",
    pill: "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30",
    heatCell: "bg-amber-400",
  },
  restricted: {
    label: "Bees Inside",
    pill: "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25",
    heatCell: "bg-rose-500",
  },
  night: {
    label: "Night Rest",
    pill: "bg-muted text-muted-foreground border-border",
    heatCell: "bg-stone-400/50 dark:bg-stone-600",
  },
};

type MetricGroupId = "all" | "weather" | "wind" | "soil" | "aqi" | "satellite";

interface HourlyMatrixMetric {
  group: Exclude<MetricGroupId, "all">;
  label: string;
  unit: string;
  render: (pt: HourlyHiveDataPoint) => React.ReactNode;
}

// Hoisted to module scope so switching tabs/hives never reallocates 46 row descriptors & closures
const HOURLY_MATRIX_METRICS: HourlyMatrixMetric[] = [
  // Flight Activity (Live Weather + Satellite Biophysical Model — Zero Hardcoded Values)
  { group: "weather", label: "Bee Flight Status", unit: "live model", render: (pt) => (<span className={cn("inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-semibold whitespace-nowrap", VERDICT_STYLES[pt.flight_verdict].pill)}>{VERDICT_STYLES[pt.flight_verdict].label}</span>) },
  { group: "weather", label: "Flight Efficiency", unit: "%", render: (pt) => <span className="font-bold text-emerald-700 dark:text-emerald-400">{pt.flight_efficiency_pct}%</span> },
  { group: "weather", label: "Effective Forage Radius", unit: "m", render: (pt) => <span>{pt.effective_forage_radius_m > 0 ? `${pt.effective_forage_radius_m}m` : "0m"}</span> },
  { group: "weather", label: "Temperature (2m)", unit: "°C", render: (pt) => <span className="font-bold text-foreground">{pt.temp_c}°</span> },
  { group: "weather", label: "Feels Like", unit: "°C", render: (pt) => <span>{pt.feels_like_c !== null ? `${pt.feels_like_c}°` : "—"}</span> },
  { group: "weather", label: "Dew Point (2m)", unit: "°C", render: (pt) => <span>{pt.dewpoint_c !== null ? `${pt.dewpoint_c}°` : "—"}</span> },
  { group: "weather", label: "Relative Humidity", unit: "%", render: (pt) => <span>{pt.humidity_pct !== null ? `${pt.humidity_pct}%` : "—"}</span> },
  { group: "weather", label: "VPD (Nectar Drying)", unit: "kPa", render: (pt) => <span>{pt.vpd_kpa !== null ? pt.vpd_kpa : "—"}</span> },
  { group: "weather", label: "Total Precipitation", unit: "mm", render: (pt) => <span className={(pt.precip_mm ?? 0) > 0 ? "font-bold text-sky-600 dark:text-sky-400" : ""}>{pt.precip_mm ?? 0}</span> },
  { group: "weather", label: "Rain / Showers", unit: "mm", render: (pt) => <span>{pt.rain_mm !== null || pt.showers_mm !== null ? `${pt.rain_mm ?? 0}/${pt.showers_mm ?? 0}` : "—"}</span> },
  { group: "weather", label: "Rain Probability", unit: "%", render: (pt) => <span>{pt.rain_prob_pct !== null ? `${pt.rain_prob_pct}%` : "—"}</span> },
  { group: "weather", label: "Sunlight (Solar GHI)", unit: "W/m²", render: (pt) => <span>{pt.shortwave_radiation_wm2 !== null ? pt.shortwave_radiation_wm2 : "—"}</span> },
  { group: "weather", label: "UV Index", unit: "idx", render: (pt) => <span>{pt.uv_index !== null ? pt.uv_index : "—"}</span> },
  { group: "weather", label: "ET₀ Evapotranspiration", unit: "mm", render: (pt) => <span>{pt.et0_mm !== null ? pt.et0_mm : "—"}</span> },
  // Wind, Pressure & Clouds
  { group: "wind", label: "Wind Speed (10m)", unit: "km/h", render: (pt) => <span>{pt.wind_10m_kph !== null ? pt.wind_10m_kph : "—"}</span> },
  { group: "wind", label: "Wind Gusts (10m)", unit: "km/h", render: (pt) => <span>{pt.wind_gust_kph !== null ? pt.wind_gust_kph : "—"}</span> },
  { group: "wind", label: "Canopy Wind (80m)", unit: "km/h", render: (pt) => <span>{pt.wind_80m_kph !== null ? pt.wind_80m_kph : "—"}</span> },
  { group: "wind", label: "Wind Direction", unit: "dir", render: (pt) => <span>{pt.wind_dir || "—"}</span> },
  { group: "wind", label: "Sea-Level Pressure", unit: "hPa", render: (pt) => <span>{pt.pressure_msl_hpa !== null ? Math.round(pt.pressure_msl_hpa) : "—"}</span> },
  { group: "wind", label: "Surface Pressure", unit: "hPa", render: (pt) => <span>{pt.surface_pressure_hpa !== null ? Math.round(pt.surface_pressure_hpa) : "—"}</span> },
  { group: "wind", label: "Cloud Cover (Total)", unit: "%", render: (pt) => <span>{pt.cloud_pct !== null ? `${pt.cloud_pct}%` : "—"}</span> },
  { group: "wind", label: "Clouds (Low / Mid / High)", unit: "%", render: (pt) => <span>{pt.cloud_low_pct !== null ? `${pt.cloud_low_pct}/${pt.cloud_mid_pct ?? 0}/${pt.cloud_high_pct ?? 0}` : "—"}</span> },
  { group: "wind", label: "Visibility", unit: "km", render: (pt) => <span>{pt.visibility_km !== null ? pt.visibility_km : "—"}</span> },
  // Soil (All 4 Temp Depths + 5 Moisture Depths)
  { group: "soil", label: "Soil Temp (0 cm)", unit: "°C", render: (pt) => <span>{pt.soil_temp_0cm_c !== null ? `${pt.soil_temp_0cm_c}°` : "—"}</span> },
  { group: "soil", label: "Soil Temp (6 cm)", unit: "°C", render: (pt) => <span>{pt.soil_temp_6cm_c !== null ? `${pt.soil_temp_6cm_c}°` : "—"}</span> },
  { group: "soil", label: "Soil Temp (18 cm)", unit: "°C", render: (pt) => <span>{pt.soil_temp_18cm_c !== null ? `${pt.soil_temp_18cm_c}°` : "—"}</span> },
  { group: "soil", label: "Soil Temp (54 cm)", unit: "°C", render: (pt) => <span>{pt.soil_temp_54cm_c !== null ? `${pt.soil_temp_54cm_c}°` : "—"}</span> },
  { group: "soil", label: "Soil Moisture (0–1 cm)", unit: "%", render: (pt) => <span>{pt.soil_moisture_0_to_1 !== null ? `${Math.round(pt.soil_moisture_0_to_1 * 100)}%` : "—"}</span> },
  { group: "soil", label: "Soil Moisture (1–3 cm)", unit: "%", render: (pt) => <span>{pt.soil_moisture_1_to_3 !== null ? `${Math.round(pt.soil_moisture_1_to_3 * 100)}%` : "—"}</span> },
  { group: "soil", label: "Soil Moisture (3–9 cm)", unit: "%", render: (pt) => <span>{pt.soil_moisture_3_to_9 !== null ? `${Math.round(pt.soil_moisture_3_to_9 * 100)}%` : "—"}</span> },
  { group: "soil", label: "Soil Moisture (9–27 cm)", unit: "%", render: (pt) => <span>{pt.soil_moisture_9_to_27 !== null ? `${Math.round(pt.soil_moisture_9_to_27 * 100)}%` : "—"}</span> },
  { group: "soil", label: "Soil Moisture (27–81 cm)", unit: "%", render: (pt) => <span>{pt.soil_moisture_27_to_81 !== null ? `${Math.round(pt.soil_moisture_27_to_81 * 100)}%` : "—"}</span> },
  // Air Quality (All 7 Pollutants)
  { group: "aqi", label: "Air Quality (US AQI)", unit: "idx", render: (pt) => <span>{pt.us_aqi !== null ? pt.us_aqi : "—"}</span> },
  { group: "aqi", label: "PM2.5 / PM10", unit: "µg/m³", render: (pt) => <span>{pt.pm2_5 !== null ? `${pt.pm2_5}/${pt.pm10 ?? "—"}` : "—"}</span> },
  { group: "aqi", label: "Ozone (O₃) / NO₂", unit: "µg/m³", render: (pt) => <span>{pt.o3 !== null ? `${pt.o3}/${pt.no2 ?? "—"}` : "—"}</span> },
  { group: "aqi", label: "CO / SO₂", unit: "µg/m³", render: (pt) => <span>{pt.co !== null ? `${pt.co}/${pt.so2 ?? "—"}` : "—"}</span> },
  // Exact GPS & Satellite / Landscape Forage Data Points
  { group: "satellite", label: "Exact Hive GPS", unit: "lat,lon", render: (pt) => <span className="font-mono text-[10px]">{pt.latitude.toFixed(3)},{pt.longitude.toFixed(3)}</span> },
  { group: "satellite", label: "Cropland / Woodland", unit: "%", render: (pt) => <span>{pt.cropland_share_pct !== null ? `${Math.round(pt.cropland_share_pct)}/${Math.round(pt.woodland_forage_pct ?? 0)}` : "—"}</span> },
  { group: "satellite", label: "Mapped Forage Zones", unit: "count", render: (pt) => <span>{pt.mapped_forage_features}</span> },
  { group: "satellite", label: "Sentinel-2 NDVI (250m)", unit: "index", render: (pt) => <span>{pt.ndvi_core_250m !== null ? pt.ndvi_core_250m.toFixed(2) : "—"}</span> },
  { group: "satellite", label: "Sentinel-2 NDVI (1.5km)", unit: "index", render: (pt) => <span>{pt.ndvi_forage_1500m !== null ? pt.ndvi_forage_1500m.toFixed(2) : "—"}</span> },
  { group: "satellite", label: "14-Day NDVI Trend", unit: "ΔNDVI", render: (pt) => <span>{pt.ndvi_delta_14d !== null ? `${pt.ndvi_delta_14d >= 0 ? "+" : ""}${pt.ndvi_delta_14d.toFixed(3)}` : "—"}</span> },
  { group: "satellite", label: "Canopy Moisture (NDMI)", unit: "index", render: (pt) => <span>{pt.ndmi_canopy_moisture !== null ? pt.ndmi_canopy_moisture.toFixed(2) : "—"}</span> },
  { group: "satellite", label: "EVI / Surface Water NDWI", unit: "index", render: (pt) => <span>{pt.evi_forage_1500m !== null ? `${pt.evi_forage_1500m.toFixed(2)}/${pt.ndwi_surface_water?.toFixed(2) ?? "—"}` : "—"}</span> },
  { group: "satellite", label: "Bloom Index / Cloud %", unit: "idx/%", render: (pt) => <span>{pt.yellowness_bloom_index !== null ? `${pt.yellowness_bloom_index.toFixed(2)} / ${pt.satellite_cloud_cover_pct ?? "—"}%` : "—"}</span> },
  { group: "satellite", label: "Live Measurements / Hr", unit: "pts", render: (pt) => <span className="font-semibold text-emerald-700 dark:text-emerald-400">{pt.measured_variables_count}</span> },
];

// Yield past the interaction paint frame before heavy React tree swaps so button clicks stay <16ms INP
function runAfterPaintTransition(fn: () => void) {
  requestAnimationFrame(() => {
    setTimeout(() => {
      React.startTransition(fn);
    }, 0);
  });
}

const HourlyMatrixTable = React.memo<{
  activeHiveName: string;
  filteredHourly: HourlyHiveDataPoint[];
  metricGroup: MetricGroupId;
}>(({ activeHiveName, filteredHourly, metricGroup }) => {
  const visibleMetrics = useMemo(
    () =>
      metricGroup === "all"
        ? HOURLY_MATRIX_METRICS
        : HOURLY_MATRIX_METRICS.filter((m) => m.group === metricGroup),
    [metricGroup]
  );

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card [content-visibility:auto] [contain-intrinsic-size:auto_900px]">
      <table className="w-full text-left text-[11px] border-collapse">
        <thead className="bg-muted/50 border-b border-border">
          <tr>
            <th className="sticky left-0 z-10 bg-muted px-3 py-2 font-semibold text-foreground min-w-[175px] border-r border-border">
              {activeHiveName ? `${activeHiveName} · Hourly` : "Data Point (Every Hour)"}
            </th>
            {filteredHourly.map((pt, idx) => (
              <th
                key={`hdr-${pt.observed_hour}-${idx}`}
                className="px-2.5 py-2 text-center font-bold text-foreground tabular-nums whitespace-nowrap min-w-[60px]"
              >
                {pt.hour_label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {visibleMetrics.map((metric) => (
            <tr key={metric.label} className="hover:bg-muted/25">
              <td className="sticky left-0 z-10 bg-card px-3 py-2 font-semibold text-foreground border-r border-border whitespace-nowrap">
                <span>{metric.label}</span>
                <span className="ml-1 text-[10px] font-normal text-muted-foreground">({metric.unit})</span>
              </td>
              {filteredHourly.map((pt, idx) => (
                <td
                  key={`${metric.label}-${pt.observed_hour}-${idx}`}
                  className="px-2.5 py-2 text-center text-muted-foreground tabular-nums whitespace-nowrap"
                >
                  {metric.render(pt)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
HourlyMatrixTable.displayName = "HourlyMatrixTable";

export const UserHourlyDataHub: React.FC<UserHourlyDataHubProps> = ({
  apiaryId,
  apiaryName,
  latitude,
  longitude,
  hives,
  weather,
  className,
}) => {
  const { user, beeyieldUser } = useAuth();
  const { isProView } = useViewMode();
  const effectiveUserId = beeyieldUser?.id || user?.id || "guest-farmer";
  const effectiveEmail = user?.email || beeyieldUser?.email || undefined;

  const [activeTab, setActiveTab] = useState<"hourly" | "forage" | "reports">("hourly");
  const [hourlyView, setHourlyView] = useState<"matrix" | "cards" | "table">("matrix");
  const [showFullMatrix, setShowFullMatrix] = useState<boolean>(isProView);
  const [hourlyFilter, setHourlyFilter] = useState<"all" | "optimal" | "risk">("all");
  const [metricGroup, setMetricGroup] = useState<"all" | "weather" | "wind" | "soil" | "aqi" | "satellite">("all");
  const [expandedHourIdx, setExpandedHourIdx] = useState<number | null>(0);
  const [copiedReportId, setCopiedReportId] = useState<string | null>(null);
  const [selectedHiveId, setSelectedHiveId] = useState<string>("");
  const [forage, setForage] = useState<HiveSatelliteForagePayload | null>(null);
  const [loadingForage, setLoadingForage] = useState<boolean>(false);
  const [hourlyPoints, setHourlyPoints] = useState<HourlyHiveDataPoint[]>([]);
  const [dailyReports, setDailyReports] = useState<StoredUserDailyReport[]>(() =>
    getStoredUserDailyReports(effectiveUserId)
  );
  const [cebaCount, setCebaCount] = useState<number>(() => getCebaTrainedPointCount(effectiveUserId));
  const [syncing, setSyncing] = useState<boolean>(false);

  useEffect(() => {
    setShowFullMatrix(isProView);
  }, [isProView]);

  const satellitePlaybook = useMemo(() => {
    const latestDearthRisk = dailyReports[0]?.forage_dearth_risk;
    const ndmi =
      typeof forage?.ndmi_canopy_moisture === "number" && Number.isFinite(forage.ndmi_canopy_moisture)
        ? forage.ndmi_canopy_moisture
        : null;
    const ndvi =
      typeof forage?.ndvi_forage_1500m === "number" && Number.isFinite(forage.ndvi_forage_1500m)
        ? forage.ndvi_forage_1500m
        : typeof forage?.ndvi_core_250m === "number" && Number.isFinite(forage.ndvi_core_250m)
          ? forage.ndvi_core_250m
          : null;
    const bloomPhase =
      typeof forage?.yellowness_bloom_index === "number" && forage.yellowness_bloom_index >= 0.15
        ? "peak_bloom"
        : typeof forage?.ndvi_delta_14d === "number" && forage.ndvi_delta_14d > 0.03
          ? "greenup"
          : undefined;
    const droughtStatus =
      ndmi !== null && ndmi < 0
        ? "severe"
        : ndmi !== null && ndmi < 0.1
          ? "moderate"
          : undefined;

    return buildSatelliteForagePlaybook({
      status: forage?.satellite_status ?? "awaiting_pass",
      droughtStatus,
      bloomPhase,
      ndvi,
      ndmi,
      dearthRisk: latestDearthRisk,
      county: apiaryName,
    });
  }, [apiaryName, dailyReports, forage]);

  // Fetch exact-GPS surrounding crop, forage ring & 3x3 spatial heatmap whenever coordinates change
  useEffect(() => {
    let cancelled = false;
    setLoadingForage(true);
    fetchHiveSatelliteForage(latitude, longitude)
      .then((res) => {
        if (!cancelled) setForage(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingForage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude]);

  // Automatically record per-user, per-hive hourly data points, daily report, notification & CEBA AI training
  // and keep them automatically updated every 15 minutes while the user is in the dashboard.
  useEffect(() => {
    if (!weather) return;
    let cancelled = false;
    const runSync = () => {
      setSyncing(true);
      syncUserHourlyDataPointsAndTrainCeba({
        userId: effectiveUserId,
        userEmail: effectiveEmail,
        apiaryId,
        apiaryName,
        latitude,
        longitude,
        hives,
        weather,
        forage,
      })
        .then(({ hourlyPoints: pts, cebaQueued }) => {
          if (cancelled) return;
          setHourlyPoints(pts);
          setCebaCount(cebaQueued);
          setDailyReports(getStoredUserDailyReports(effectiveUserId));
        })
        .finally(() => {
          if (!cancelled) setSyncing(false);
        });
    };
    runSync();
    const intervalId = setInterval(runSync, 15 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [effectiveUserId, effectiveEmail, apiaryId, apiaryName, latitude, longitude, hives, weather, forage]);

  const hiveChoices = useMemo(
    () =>
      hives.map((h) => ({
        id: h.id,
        name: h.name || h.hive_code || "Hive",
      })),
    [hives]
  );

  const activeHiveId =
    selectedHiveId && hiveChoices.some((h) => h.id === selectedHiveId)
      ? selectedHiveId
      : hiveChoices[0]?.id || "";
  const activeHiveName = hiveChoices.find((h) => h.id === activeHiveId)?.name || "";

  const visibleHourly = useMemo(
    () => hourlyPoints.filter((p) => p.hive_id === activeHiveId).slice(0, 24),
    [hourlyPoints, activeHiveId]
  );

  // O(N) pre-indexed daily point total per hive so rendering 20+ hive pills is O(1) per pill
  const hiveDailyTotalsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const pt of hourlyPoints) {
      map.set(pt.hive_id, (map.get(pt.hive_id) || 0) + (pt.measured_variables_count || 0));
    }
    return map;
  }, [hourlyPoints]);

  const filteredHourly = useMemo(() => {
    if (hourlyFilter === "optimal") return visibleHourly.filter((p) => p.flight_verdict === "optimal");
    if (hourlyFilter === "risk") return visibleHourly.filter((p) => p.flight_verdict === "restricted" || p.flight_verdict === "moderate");
    return visibleHourly;
  }, [visibleHourly, hourlyFilter]);

  // Precompute apiary-wide daily totals independently of selected hive so hive switching is O(24)
  const apiaryDailySummary = useMemo(() => {
    const apiaryDailyTotal = hourlyPoints.reduce(
      (acc, pt) => acc + (pt.measured_variables_count || 0),
      0
    );
    const avgVarsPerHour =
      hourlyPoints.length > 0 ? Math.round(apiaryDailyTotal / hourlyPoints.length) : 0;
    const userCombined = getUserTodayCombinedDailyTotal(
      effectiveUserId,
      hourlyPoints[0]?.report_date
    );
    return {
      totalDailyPoints: hourlyPoints.length,
      apiaryDailyDataPointsTotal: apiaryDailyTotal,
      avgVarsPerHour,
      userAllApiariesDailyTotal: Math.max(apiaryDailyTotal, userCombined.dailyDataPointsTotal),
      userApiariesCount: Math.max(1, userCombined.apiariesCount),
    };
  }, [hourlyPoints, effectiveUserId]);

  const handleTabClick = useCallback((nextTab: "hourly" | "forage" | "reports") => {
    runAfterPaintTransition(() => setActiveTab(nextTab));
  }, []);

  const handleHiveSelect = useCallback((hiveId: string) => {
    runAfterPaintTransition(() => setSelectedHiveId(hiveId));
  }, []);

  const handleHourlyFilterChange = useCallback((nextFilter: "all" | "optimal" | "risk") => {
    runAfterPaintTransition(() => setHourlyFilter(nextFilter));
  }, []);

  const handleHourlyViewChange = useCallback((nextView: "matrix" | "cards" | "table") => {
    runAfterPaintTransition(() => setHourlyView(nextView));
  }, []);

  const handleMetricGroupChange = useCallback((nextGroup: MetricGroupId) => {
    runAfterPaintTransition(() => setMetricGroup(nextGroup));
  }, []);

  // Plain-language "Today at a Glance" executive story computed from the 24 hourly points
  const dayStory = useMemo(() => {
    if (visibleHourly.length === 0) return null;
    const optimalHours = visibleHourly.filter((p) => p.flight_verdict === "optimal");
    const riskHours = visibleHourly.filter((p) => p.flight_verdict === "restricted");
    const calmNightHours = visibleHourly.filter(
      (p) => !p.is_day && (p.wind_10m_kph ?? 0) < 15 && (p.precip_mm ?? 0) < 0.2
    );
    const peakTempPt = visibleHourly.reduce((best, cur) => (cur.temp_c > best.temp_c ? cur : best), visibleHourly[0]);
    const peakRainPt = visibleHourly.reduce(
      (best, cur) => ((cur.precip_mm ?? 0) > (best.precip_mm ?? 0) ? cur : best),
      visibleHourly[0]
    );
    const bestWindow =
      optimalHours.length > 0
        ? `${optimalHours[0].hour_label} – ${optimalHours[optimalHours.length - 1].hour_label} (${optimalHours.length}h)`
        : "No full optimal window today";
    const sprayWindow =
      calmNightHours.length > 0
        ? `${calmNightHours[0].hour_label} – ${calmNightHours[calmNightHours.length - 1].hour_label} (night/calm)`
        : "Check wind & rain before spraying";

    const activeHiveDailyTotal = visibleHourly.reduce(
      (acc, pt) => acc + (pt.measured_variables_count || 0),
      0
    );

    return {
      bestWindow,
      sprayWindow,
      optimalCount: optimalHours.length,
      riskCount: riskHours.length,
      peakTempText: `${peakTempPt.temp_c}°C at ${peakTempPt.hour_label}`,
      rainText:
        (peakRainPt.precip_mm ?? 0) > 0
          ? `${peakRainPt.precip_mm} mm around ${peakRainPt.hour_label}`
          : "No heavy rain expected",
      ...apiaryDailySummary,
      activeHiveDailyDataPoints: activeHiveDailyTotal,
    };
  }, [visibleHourly, apiaryDailySummary]);

  const nectarFlowReadiness = useMemo(() => {
    const optimalHoursCount = visibleHourly.filter((p) => p.flight_verdict === "optimal").length;
    const daytimeTemps = visibleHourly.filter((p) => p.is_day).map((p) => p.temp_c);
    const meanDayTempC =
      daytimeTemps.length > 0
        ? daytimeTemps.reduce((acc, t) => acc + t, 0) / daytimeTemps.length
        : weather?.tempC ?? null;
    const totalPrecipMm = visibleHourly.reduce((acc, p) => acc + (p.precip_mm ?? 0), 0);

    const hasValidSatellite =
      forage?.satellite_status === "valid" &&
      typeof forage?.ndmi_canopy_moisture === "number" &&
      Number.isFinite(forage.ndmi_canopy_moisture);
    const ndmi = hasValidSatellite ? Number(forage!.ndmi_canopy_moisture) : null;

    if (!hasValidSatellite || ndmi === null) {
      let weatherTier = "Weather Constrained";
      let tone = "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30";
      if (optimalHoursCount >= 6 && totalPrecipMm < 3) {
        weatherTier = "Favorable Weather Window";
        tone = "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/25";
      } else if (optimalHoursCount >= 3 && totalPrecipMm < 8) {
        weatherTier = "Moderate Weather Window";
      }
      return {
        mode: "weather_only" as const,
        statusLabel: isProView ? "Weather-Only (Awaiting CDSE)" : "Live Weather Mode",
        readinessTier: weatherTier,
        tone,
        ndmi: null,
        optimalHoursCount,
        meanDayTempC: meanDayTempC !== null ? Number(meanDayTempC.toFixed(1)) : null,
        detail: isProView
          ? `Live weather: ${optimalHoursCount}h optimal flight${meanDayTempC !== null ? ` · ${meanDayTempC.toFixed(1)}°C daytime avg` : ""}. Satellite NDMI awaiting CDSE pass.`
          : `Live weather: ${optimalHoursCount}h good bee flight${meanDayTempC !== null ? ` · ${meanDayTempC.toFixed(1)}°C daytime avg` : ""}. Waiting for next clear sky satellite update.`,
      };
    }

    let readinessTier = "Moderate Nectar Flow";
    let tone = "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30";
    if (ndmi >= 0.15 && optimalHoursCount >= 5 && totalPrecipMm < 5) {
      readinessTier = "High Nectar Flow Readiness";
      tone = "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/25";
    } else if (ndmi < 0 || optimalHoursCount < 2) {
      readinessTier = "Moisture / Weather Constrained";
      tone = "bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-500/25";
    }

    return {
      mode: "weather_and_satellite" as const,
      statusLabel: isProView ? "Live Weather + Sentinel-2 NDMI" : "Live Weather + Satellite Greenery",
      readinessTier,
      tone,
      ndmi,
      optimalHoursCount,
      meanDayTempC: meanDayTempC !== null ? Number(meanDayTempC.toFixed(1)) : null,
      detail: isProView
        ? `Sentinel-2 NDMI ${ndmi.toFixed(2)} + ${optimalHoursCount}h optimal flight${meanDayTempC !== null ? ` · ${meanDayTempC.toFixed(1)}°C daytime avg` : ""}.`
        : `Plant moisture looks ${ndmi >= 0.15 ? "good" : ndmi < 0 ? "dry" : "moderate"} with ${optimalHoursCount}h good bee flight${meanDayTempC !== null ? ` · ${meanDayTempC.toFixed(1)}°C daytime avg` : ""}.`,
    };
  }, [visibleHourly, weather?.tempC, forage, isProView]);

  const exportCsv = () => {
    if (visibleHourly.length === 0) return;
    const headers = [
      "report_date",
      "hour",
      "hive_name",
      "latitude",
      "longitude",
      "temp_c",
      "dewpoint_c",
      "humidity_pct",
      "vpd_kpa",
      "wind_10m_kph",
      "wind_80m_kph",
      "wind_gust_kph",
      "pressure_msl_hpa",
      "surface_pressure_hpa",
      "precip_mm",
      "rain_prob_pct",
      "cloud_pct",
      "et0_mm",
      "soil_temp_6cm_c",
      "soil_moisture_3_to_9",
      "us_aqi",
      "flight_verdict",
      "plain_advice",
    ];
    const rows = visibleHourly.map((p) => [
      p.report_date,
      p.hour_label,
      p.hive_name,
      p.latitude,
      p.longitude,
      p.temp_c,
      p.dewpoint_c ?? "",
      p.humidity_pct ?? "",
      p.vpd_kpa ?? "",
      p.wind_10m_kph ?? "",
      p.wind_80m_kph ?? "",
      p.wind_gust_kph ?? "",
      p.pressure_msl_hpa ?? "",
      p.surface_pressure_hpa ?? "",
      p.precip_mm ?? "",
      p.rain_prob_pct ?? "",
      p.cloud_pct ?? "",
      p.et0_mm ?? "",
      p.soil_temp_6cm_c ?? "",
      p.soil_moisture_3_to_9 ?? "",
      p.us_aqi ?? "",
      p.flight_verdict,
      p.plain_advice,
    ]);
    exportCsvFile(
      `beeyield-hourly-datapoints-${apiaryName.toLowerCase().replace(/\s+/g, "-")}.csv`,
      headers,
      rows,
    );
  };

  const exportJson = () => {
    const slug = apiaryName.toLowerCase().replace(/\s+/g, "-") || "apiary";
    const satelliteValid = forage?.satellite_status === "valid";
    exportJsonFile(`beeyield-hourly-forage-${slug}.json`, {
      exported_at: new Date().toISOString(),
      sensors_connected: false,
      apiary: {
        id: apiaryId,
        name: apiaryName,
        latitude,
        longitude,
      },
      active_hive: {
        id: activeHiveId,
        name: activeHiveName,
      },
      nectar_flow_readiness: nectarFlowReadiness,
      satellite_provenance: {
        provider: forage?.satellite_provider ?? "Copernicus Sentinel-2 L2A (CDSE)",
        satellite_status: forage?.satellite_status ?? "awaiting_cdse_credentials",
        satellite_scene_date: forage?.satellite_scene_date ?? null,
        scene_age_days: forage?.scene_age_days ?? null,
        cloud_cover_pct: forage?.cloud_cover_pct ?? null,
        ndvi_core_250m: satelliteValid ? (forage?.ndvi_core_250m ?? null) : null,
        ndvi_forage_1500m: satelliteValid ? (forage?.ndvi_forage_1500m ?? null) : null,
        ndvi_delta_14d: satelliteValid ? (forage?.ndvi_delta_14d ?? null) : null,
        evi_forage_1500m: satelliteValid ? (forage?.evi_forage_1500m ?? null) : null,
        ndmi_canopy_moisture: satelliteValid ? (forage?.ndmi_canopy_moisture ?? null) : null,
        ndwi_surface_water: satelliteValid ? (forage?.ndwi_surface_water ?? null) : null,
        yellowness_bloom_index: satelliteValid ? (forage?.yellowness_bloom_index ?? null) : null,
      },
      spatial_heatmap_3x3: forage?.spatial_heatmap ?? [],
      forage_features: forage?.features ?? [],
      hourly_rows: visibleHourly,
    });
  };

  const copyReportText = async (rep: StoredUserDailyReport) => {
    const text = [
      `BeeYield Daily Apiary Report — ${rep.apiary_name} (${rep.report_date})`,
      `GPS: ${rep.latitude.toFixed(4)}°, ${rep.longitude.toFixed(4)}° | Hives: ${rep.hives_tracked} (${rep.hourly_points_count} hourly data points)`,
      `Temp: ${rep.min_temp_c}°C – ${rep.max_temp_c}°C | Good Bee Flight: ${rep.optimal_flight_hours}h`,
      `Rain: ${rep.rain_mm} mm | Max Wind: ${rep.max_wind_kph ?? "--"} km/h | GDD: ${rep.gdd ?? "--"}`,
      `Soil Moisture: ${rep.soil_moisture_pct ?? "--"}% | ET0: ${rep.et0_mm ?? "--"} mm | Dearth Risk: ${rep.forage_dearth_risk}`,
      `Summary: ${rep.summary_text}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReportId(rep.id);
      setTimeout(() => setCopiedReportId((cur) => (cur === rep.id ? null : cur)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!weather) return null;

  return (
    <section className={cn("rounded-2xl border border-border bg-card shadow-xs p-4 sm:p-5 space-y-4", className)}>
      {/* Header + Auto CEBA AI Training Status */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-semibold text-foreground tracking-tight">
              Your Hourly Hive Data Points &amp; Forage Map
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <Brain className="w-3 h-3" />
              {isProView
                ? `CEBA AI Auto-Training: ${cebaCount} pts`
                : `Ceba Learning Active · ${cebaCount} hourly records`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-mono">
              GPS {latitude.toFixed(5)}°, {longitude.toFixed(5)}°
            </span>
            <span>·</span>
            <span>{hiveChoices.length} hive(s) tracked hourly</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Radio className="w-3 h-3" />{" "}
              {isProView
                ? "No IoT sensor data faked"
                : "Live local weather & GPS map (no hive sensor needed)"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hiveChoices.length > 1 && (
            <select
              value={activeHiveId}
              onChange={(e) => handleHiveSelect(e.target.value)}
              aria-label="Select hive for hourly data points"
              className="h-8 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground"
            >
              {hiveChoices.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="h-8 px-3 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="h-8 px-3 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#1B9157]" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Plain-Language "Today at a Glance" Executive Story Strip */}
      {dayStory && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 space-y-0.5">
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5 shrink-0" /> Best Bee Flight Window
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground tabular-nums">{dayStory.bestWindow}</p>
            <p className="text-[10px] text-muted-foreground">Peak heat: {dayStory.peakTempText}</p>
          </div>

          <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 space-y-0.5">
            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> Bee-Safe Spray Window
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground tabular-nums">{dayStory.sprayWindow}</p>
            <p className="text-[10px] text-muted-foreground">Avoid spraying while bees are flying</p>
          </div>

          <div className="rounded-xl bg-muted/40 border border-border p-3 space-y-0.5">
            <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 shrink-0 text-amber-600" /> Weather Watch
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground">{dayStory.rainText}</p>
            <p className="text-[10px] text-muted-foreground">
              {dayStory.riskCount > 0 ? `${dayStory.riskCount} restricted hour(s) today` : "Smooth daytime flying"}
            </p>
          </div>

          <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 space-y-0.5">
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Hexagon className="w-3.5 h-3.5 shrink-0 text-emerald-600" /> Your Daily Data Points Total
            </p>
            <p className="text-xs sm:text-sm font-bold text-foreground tabular-nums">
              {dayStory.userAllApiariesDailyTotal.toLocaleString()} live points today
            </p>
            <p className="text-[10px] text-muted-foreground tabular-nums">
              {dayStory.activeHiveDailyDataPoints.toLocaleString()} pts/hive × {hiveChoices.length} hive{hiveChoices.length === 1 ? "" : "s"} ({dayStory.totalDailyPoints.toLocaleString()} hive-hrs)
              {dayStory.userApiariesCount > 1 ? ` · ${dayStory.userApiariesCount} apiaries` : ""}
            </p>
          </div>
        </div>
      )}

      {/* Nectar Flow Readiness Indicator (Live Weather + Valid Sentinel-2 NDMI Only) */}
      <div className="rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Droplets className="w-4 h-4 text-[#1B9157] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-foreground">Nectar Flow Readiness:</span>
              <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold", nectarFlowReadiness.tone)}>
                {nectarFlowReadiness.readinessTier}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">{nectarFlowReadiness.detail}</p>
          </div>
        </div>
        <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground shrink-0">
          {nectarFlowReadiness.statusLabel}
        </span>
      </div>

      {/* Per-Hive Switcher Strip (Every Registered Hive in This Apiary) */}
      {hiveChoices.length > 0 ? (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1">
          <span className="shrink-0 text-[11px] font-semibold text-muted-foreground pr-1">
            {apiaryName} Hives ({hiveChoices.length}):
          </span>
          {hiveChoices.slice(0, 20).map((h) => {
            const selected = h.id === activeHiveId;
            const hivePtsTotal = hiveDailyTotalsMap.get(h.id) || 0;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => handleHiveSelect(h.id)}
                className={cn(
                  "shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer touch-manipulation",
                  selected
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-muted/40 text-foreground border-border hover:bg-muted"
                )}
              >
                <Hexagon className="w-3 h-3" />
                <span>{h.name}</span>
                {hivePtsTotal > 0 && (
                  <span className={cn("text-[10px] tabular-nums", selected ? "text-amber-100" : "text-muted-foreground")}>
                    · {hivePtsTotal.toLocaleString()} pts
                  </span>
                )}
              </button>
            );
          })}
          {hiveChoices.length > 20 && (
            <span className="shrink-0 text-[10px] text-muted-foreground px-1">
              +{hiveChoices.length - 20} more (use dropdown above)
            </span>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
          No hives registered in <span className="font-semibold text-foreground">{apiaryName}</span> yet. Add a hive in your apiary to start recording per-hive, per-hour data points (zero fake hives generated).
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 border-b border-border pb-2.5 overflow-x-auto no-scrollbar">
        {[
          { id: "hourly" as const, label: "Hourly Data (24h)", icon: Clock },
          { id: "forage" as const, label: "GPS Crop, Forage & Heatmap", icon: Satellite },
          { id: "reports" as const, label: `Saved Daily Reports (${dailyReports.length})`, icon: FileText },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabClick(t.id)}
              className={cn(
                "shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer touch-manipulation select-none",
                active
                  ? "bg-[#1B9157] text-white border-[#1B9157]"
                  : "bg-muted/40 text-foreground border-border hover:bg-muted"
              )}
            >
              <Icon className="w-3.5 h-3.5 pointer-events-none" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Hourly Data Points (24h) */}
      {activeTab === "hourly" && (
        <div className="space-y-3">
          {/* Compact 24-hour Bee Flight Heatmap Strip */}
          <div className="rounded-xl bg-muted/30 border border-border p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">24-Hour Bee Flight Heatmap</span>
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Good</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" /> Fair</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Stay Inside</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-stone-400" /> Night</span>
              </div>
            </div>
            <div className="grid grid-cols-12 sm:grid-cols-24 gap-1">
              {visibleHourly.map((pt, idx) => (
                <button
                  key={`${pt.observed_hour}-${idx}`}
                  type="button"
                  onClick={() => {
                    runAfterPaintTransition(() => {
                      setHourlyFilter("all");
                      setHourlyView("cards");
                      setExpandedHourIdx(idx);
                    });
                  }}
                  title={`${pt.hour_label}: ${pt.temp_c}°C, wind ${pt.wind_10m_kph ?? 0} km/h, rain ${pt.precip_mm ?? 0} mm — ${pt.plain_advice}`}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className={cn(
                      "w-full h-5 rounded-sm transition-transform group-hover:scale-105",
                      VERDICT_STYLES[pt.flight_verdict].heatCell,
                      expandedHourIdx === idx && "ring-2 ring-foreground/60"
                    )}
                  />
                  <span className="text-[9px] text-muted-foreground tabular-nums">
                    {pt.hour_label.slice(0, 2)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Filter Pills + Cards / Full Table View Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "all" as const, label: `All 24h (${visibleHourly.length})` },
                { id: "optimal" as const, label: `Best Flight (${visibleHourly.filter((p) => p.flight_verdict === "optimal").length})` },
                { id: "risk" as const, label: `Rain / Wind Risk (${visibleHourly.filter((p) => p.flight_verdict === "restricted" || p.flight_verdict === "moderate").length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleHourlyFilterChange(f.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer touch-manipulation",
                    hourlyFilter === f.id
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                      : "bg-background border-border text-muted-foreground hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-full border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => handleHourlyViewChange("matrix")}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer touch-manipulation",
                  hourlyView === "matrix" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                )}
              >
                <Clock className="w-3 h-3" /> Per Data Point
              </button>
              <button
                type="button"
                onClick={() => handleHourlyViewChange("cards")}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer touch-manipulation",
                  hourlyView === "cards" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                )}
              >
                <LayoutGrid className="w-3 h-3" /> Cards
              </button>
              <button
                type="button"
                onClick={() => handleHourlyViewChange("table")}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer touch-manipulation",
                  hourlyView === "table" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                )}
              >
                <Table2 className="w-3 h-3" /> Table
              </button>
            </div>
          </div>

          {/* View 0 (Default): Every Hour × Every Data Point Matrix (Collapsed by default in Field View, open in Pro View) */}
          {hourlyView === "matrix" ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-3.5 py-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">
                    Full 46-Metric Hourly Weather, Soil &amp; Forage Matrix
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {showFullMatrix
                      ? "Showing all live hourly weather, wind, soil depth, air quality, and satellite columns."
                      : "Tucked away to keep Field View easy to scan — open anytime to inspect all 46 hourly readings."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runAfterPaintTransition(() => setShowFullMatrix((v) => !v))}
                  aria-expanded={showFullMatrix}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card hover:bg-muted px-3 py-1.5 text-xs font-semibold text-foreground transition-colors cursor-pointer shrink-0"
                >
                  <Table2 className="w-3.5 h-3.5 text-[#1B9157]" />
                  <span>
                    {showFullMatrix ? "Hide full 46-metric hourly table" : "Show full 46-metric hourly table"}
                  </span>
                  {showFullMatrix ? (
                    <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                  )}
                </button>
              </div>

              {showFullMatrix && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: "all" as const, label: "All Data Points (46)" },
                      { id: "weather" as const, label: "Flight, Weather & Sun" },
                      { id: "wind" as const, label: "Wind, Pressure & Clouds" },
                      { id: "soil" as const, label: "Soil (All 9 Depths)" },
                      { id: "aqi" as const, label: "Air Quality (7)" },
                      { id: "satellite" as const, label: "Satellite & GPS Forage" },
                    ].map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleMetricGroupChange(g.id)}
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer touch-manipulation",
                          metricGroup === g.id
                            ? "bg-[#1B9157] text-white border-[#1B9157]"
                            : "bg-muted/35 text-muted-foreground border-border hover:text-foreground"
                        )}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>

                  <HourlyMatrixTable
                    activeHiveName={activeHiveName}
                    filteredHourly={filteredHourly}
                    metricGroup={metricGroup}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Showing all live non-sensor hourly data points from MET Norway (Yr.no) + Open-Meteo (weather, sunlight, wind, pressure, 9 soil depths, and air quality). Hardware-only hive readings (internal hive temp/humidity/light, weight, entrance traffic, acoustics) stay excluded until physical sensors are connected.
                  </p>
                </>
              )}
            </div>
          ) : hourlyView === "cards" ? (
            <div className="space-y-2">
              {filteredHourly.length > 0 ? (
                filteredHourly.map((pt, idx) => {
                  const st = VERDICT_STYLES[pt.flight_verdict];
                  const isOpen = expandedHourIdx === idx;
                  return (
                    <div
                      key={`${pt.observed_hour}-${idx}`}
                      className="rounded-xl border border-border bg-muted/20 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => React.startTransition(() => setExpandedHourIdx(isOpen ? null : idx))}
                        className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-sm font-bold text-foreground tabular-nums w-12 shrink-0">
                            {pt.hour_label}
                          </span>
                          <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0", st.pill)}>
                            {st.label}
                          </span>
                          <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                            {pt.plain_advice}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
                          <span className="font-bold text-foreground">{pt.temp_c}°C</span>
                          <span className="text-muted-foreground">{pt.wind_10m_kph ?? 0} km/h</span>
                          <span className="text-muted-foreground">{pt.precip_mm ?? 0} mm</span>
                          <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-3.5 pb-3 pt-2 border-t border-border bg-card space-y-2">
                          <p className="text-xs text-foreground">{pt.plain_advice}</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            <div className="rounded-lg bg-muted/35 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Temp / Dew / Humidity</p>
                              <p className="font-semibold text-foreground tabular-nums">
                                {pt.temp_c}°C · Dew {pt.dewpoint_c ?? "--"}° · {pt.humidity_pct ?? "--"}%
                              </p>
                            </div>
                            <div className="rounded-lg bg-muted/35 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Wind 10m / 80m / Gusts</p>
                              <p className="font-semibold text-foreground tabular-nums">
                                {pt.wind_10m_kph ?? "--"} / {pt.wind_80m_kph ?? "--"} / {pt.wind_gust_kph ?? "--"} km/h
                              </p>
                            </div>
                            <div className="rounded-lg bg-muted/35 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Pressure / VPD / ET₀</p>
                              <p className="font-semibold text-foreground tabular-nums">
                                {pt.pressure_msl_hpa ? `${Math.round(pt.pressure_msl_hpa)} hPa` : "--"} · {pt.vpd_kpa ?? "--"} kPa · ET₀ {pt.et0_mm ?? "--"}
                              </p>
                            </div>
                            <div className="rounded-lg bg-muted/35 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Soil (6cm / Moisture) · AQI</p>
                              <p className="font-semibold text-foreground tabular-nums">
                                {pt.soil_temp_6cm_c ?? "--"}°C · {pt.soil_moisture_3_to_9 !== null ? `${Math.round(pt.soil_moisture_3_to_9 * 100)}%` : "--"} · AQI {pt.us_aqi ?? "--"}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No hours match this filter today.
                </p>
              )}
            </div>
          ) : (
            /* View B: Full 8-Column Scientific Table */
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/45 text-[11px] text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Hour</th>
                    <th className="px-3 py-2 font-semibold">Bee Advice</th>
                    <th className="px-3 py-2 font-semibold">Temp / Dew</th>
                    <th className="px-3 py-2 font-semibold">Humidity / VPD</th>
                    <th className="px-3 py-2 font-semibold">Wind / 80m</th>
                    <th className="px-3 py-2 font-semibold">Pressure</th>
                    <th className="px-3 py-2 font-semibold">Rain / ET₀</th>
                    <th className="px-3 py-2 font-semibold">Soil (6cm / Moist)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredHourly.map((pt, idx) => {
                    const st = VERDICT_STYLES[pt.flight_verdict];
                    return (
                      <tr key={`${pt.observed_hour}-${idx}`} className="hover:bg-muted/30">
                        <td className="px-3 py-2 font-semibold text-foreground tabular-nums whitespace-nowrap">
                          {pt.hour_label}
                        </td>
                        <td className="px-3 py-2 min-w-[200px]">
                          <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold mr-1.5", st.pill)}>
                            {st.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground">{pt.plain_advice}</span>
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-foreground">{pt.temp_c}°C</span>
                          {pt.dewpoint_c !== null && (
                            <span className="text-muted-foreground"> / {pt.dewpoint_c}°</span>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {pt.humidity_pct !== null ? `${pt.humidity_pct}%` : "--"}
                          {pt.vpd_kpa !== null ? ` · ${pt.vpd_kpa} kPa` : ""}
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {pt.wind_10m_kph ?? "--"} km/h
                          {pt.wind_80m_kph !== null ? ` (${pt.wind_80m_kph})` : ""}
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {pt.pressure_msl_hpa !== null ? `${Math.round(pt.pressure_msl_hpa)} hPa` : "--"}
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {pt.precip_mm ?? 0} mm
                          {pt.et0_mm !== null ? ` · ET₀ ${pt.et0_mm}` : ""}
                        </td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {pt.soil_temp_6cm_c !== null ? `${pt.soil_temp_6cm_c}°C` : "--"}
                          {pt.soil_moisture_3_to_9 !== null ? ` · ${Math.round(pt.soil_moisture_3_to_9 * 100)}%` : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Exact GPS Crop, Forage Map & Radial Heatmap */}
      {activeTab === "forage" && (
        <div className="space-y-4">
          <ActionPlaybookCard playbook={satellitePlaybook} compact />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Interactive Exact-GPS Radial Forage Map */}
          <div className="rounded-xl bg-muted/30 border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Exact GPS Foraging Radius Map (250 m &amp; 1.5 km)
                </p>
                <p className="text-[11px] text-muted-foreground font-mono">
                  Center: {latitude.toFixed(5)}°, {longitude.toFixed(5)}°
                </p>
              </div>
              {loadingForage && <RefreshCw className="w-4 h-4 animate-spin text-muted-foreground" />}
            </div>

            <div className="flex justify-center">
              <svg viewBox="0 0 260 260" className="w-full max-w-[280px] h-auto">
                <circle cx="130" cy="130" r="112" fill="rgba(27,145,87,0.06)" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="4 4" />
                <circle cx="130" cy="130" r="65" fill="rgba(245,158,11,0.06)" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="3 3" />
                <circle cx="130" cy="130" r="24" fill="rgba(245,158,11,0.14)" stroke="#D97706" strokeWidth="1.5" />

                <text x="130" y="13" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="9" fontWeight="700">N · 1.5km</text>
                <text x="130" y="254" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">S</text>
                <text x="10" y="133" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">W</text>
                <text x="250" y="133" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">E</text>

                {(forage?.features || []).slice(0, 30).map((f) => {
                  const normR = Math.min(108, Math.max(12, (f.distance_m / 1500) * 108));
                  const rad = ((f.bearing_deg - 90) * Math.PI) / 180;
                  const cx = 130 + normR * Math.cos(rad);
                  const cy = 130 + normR * Math.sin(rad);
                  const color =
                    f.category === "crop"
                      ? "#D97706"
                      : f.category === "woodland" || f.category === "forage_meadow"
                        ? "#1B9157"
                        : "#0284C7";
                  return (
                    <g key={f.id}>
                      <circle cx={cx} cy={cy} r="5.5" fill={color} fillOpacity="0.25" />
                      <circle cx={cx} cy={cy} r="3" fill={color}>
                        <title>{`${f.name} (${f.label}) · ${f.distance_m} m`}</title>
                      </circle>
                    </g>
                  );
                })}

                <circle cx="130" cy="130" r="6" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Crops ({forage?.feature_counts.crop ?? 0})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1B9157]" /> Woodland &amp; Forage ({(forage?.feature_counts.woodland ?? 0) + (forage?.feature_counts.forage_meadow ?? 0)})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Water ({forage?.feature_counts.water ?? 0})</span>
            </div>
          </div>

          {/* Satellite NDVI/NDMI + 3x3 Live Spatial Heatmap + Surrounding Landscape List */}
          <div className="space-y-3">
            <div className="rounded-xl bg-muted/30 border border-border p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Satellite className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Copernicus Sentinel-2 (10 m Satellite)
                </span>
                <span className="rounded-full bg-background border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {forage?.satellite_status === "valid"
                    ? "Live Pass"
                    : isProView
                      ? "Awaiting CDSE Key"
                      : "Waiting for clear sky"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">NDVI (250m)</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.ndvi_core_250m !== null && forage?.ndvi_core_250m !== undefined ? forage.ndvi_core_250m.toFixed(2) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">NDVI (1.5km)</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.ndvi_forage_1500m !== null && forage?.ndvi_forage_1500m !== undefined ? forage.ndvi_forage_1500m.toFixed(2) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">Moisture NDMI</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.ndmi_canopy_moisture !== null && forage?.ndmi_canopy_moisture !== undefined ? forage.ndmi_canopy_moisture.toFixed(2) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">EVI Canopy</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.evi_forage_1500m !== null && forage?.evi_forage_1500m !== undefined ? forage.evi_forage_1500m.toFixed(2) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">Water NDWI</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.ndwi_surface_water !== null && forage?.ndwi_surface_water !== undefined ? forage.ndwi_surface_water.toFixed(2) : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-card border border-border p-2">
                  <p className="text-[10px] text-muted-foreground">14d ΔNDVI</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {forage?.ndvi_delta_14d !== null && forage?.ndvi_delta_14d !== undefined
                      ? `${forage.ndvi_delta_14d > 0 ? "+" : ""}${forage.ndvi_delta_14d.toFixed(2)}`
                      : "—"}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {forage?.satellite_scene_date
                  ? `Latest clear Sentinel-2 pass: ${forage.satellite_scene_date} (${forage.scene_age_days ?? 0}d ago).`
                  : isProView
                    ? "Zero fake NDVI numbers: add CDSE_CLIENT_ID & CDSE_CLIENT_SECRET in Vercel to activate live 10 m Sentinel-2 passes."
                    : "Satellite greenery updates automatically after the next clear sky pass — BeeYield never guesses missing readings."}
              </p>
              <div className="rounded-lg border border-border bg-card px-2.5 py-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <span className="font-semibold text-foreground inline-flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-[#1B9157]" />
                  Nectar Flow Readiness
                </span>
                <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", nectarFlowReadiness.tone)}>
                  {nectarFlowReadiness.statusLabel}
                </span>
              </div>
            </div>

            {(forage?.spatial_heatmap || []).length === 9 && (
              <div className="rounded-xl bg-muted/30 border border-border p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground">
                    Live 3×3 Spatial Microclimate Heatmap (~1.3 km grid)
                  </p>
                  <span className="text-[10px] text-muted-foreground">Temp · Soil Moist · Elev</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {forage!.spatial_heatmap!.map((cell) => {
                    const moist = cell.soil_moisture_pct ?? 20;
                    const tone =
                      moist >= 28
                        ? "bg-emerald-500/15 border-emerald-500/35"
                        : moist >= 15
                          ? "bg-amber-500/12 border-amber-500/30"
                          : "bg-rose-500/12 border-rose-500/30";
                    return (
                      <div
                        key={cell.cell}
                        title={`${cell.cell} (${cell.latitude}°, ${cell.longitude}°): ${cell.temp_c ?? "--"}°C, Soil ${cell.soil_moisture_pct ?? "--"}%, Elev ${cell.elevation_m ?? "--"}m`}
                        className={cn(
                          "rounded-lg border p-2 text-center space-y-0.5",
                          tone,
                          cell.cell === "Hive" && "ring-2 ring-amber-500/60"
                        )}
                      >
                        <p className="text-[10px] font-bold text-foreground">{cell.cell}</p>
                        <p className="text-xs font-bold text-foreground tabular-nums">
                          {cell.temp_c !== null ? `${cell.temp_c}°C` : "--"}
                        </p>
                        <p className="text-[10px] text-muted-foreground tabular-nums">
                          {cell.soil_moisture_pct !== null ? `${Math.round(cell.soil_moisture_pct)}% soil` : "--"}
                          {cell.elevation_m !== null ? ` · ${cell.elevation_m}m` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl bg-muted/30 border border-border p-3.5 space-y-2">
              <p className="text-xs font-semibold text-foreground">Mapped Surrounding Crops, Trees &amp; Water</p>
              {(forage?.features || []).length > 0 ? (
                <div className="max-h-48 overflow-y-auto divide-y divide-border/70 text-xs">
                  {forage!.features.slice(0, 12).map((f) => (
                    <div key={f.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0 truncate text-foreground">
                        {f.category === "crop" ? (
                          <Sprout className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        ) : f.category === "water" ? (
                          <Waves className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        ) : (
                          <Trees className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                        <span className="truncate font-medium">{f.name}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {f.distance_m} m
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  {isProView
                    ? "No mapped OpenStreetMap crop/woodland polygons within 1.5 km of these coordinates yet. Exact GPS soil, solar, and weather telemetry remain active."
                    : "No nearby crop or woodland areas are mapped yet for this location. Live local soil, sunlight, and weather updates remain active."}
                </p>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 3: Saved Daily Reports & CEBA AI Training Queue */}
      {activeTab === "reports" && (
        <div className="space-y-3">
          <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {isProView
                  ? "CEBA AI Automatic Hourly Training Active"
                  : "Updated hourly — your hive records help improve BeeYield advice"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isProView
                  ? "Every hourly weather, soil, air-quality, and landscape data point for your hives is stored in your daily reports, sent to your Notification Center, and queued to train CEBA AI automatically."
                  : "Hourly weather, soil, and forage updates for your hives are saved in your daily reports and shared in your Notification Center so Ceba gives sharper local advice."}
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {syncing
                ? "Syncing..."
                : isProView
                  ? `${cebaCount} hourly points queued`
                  : `${cebaCount} hourly records saved`}
            </span>
          </div>

          {dailyReports.length > 0 ? (
            <div className="space-y-2.5">
              {dailyReports.map((rep) => {
                const flightPct = Math.min(100, Math.round((rep.optimal_flight_hours / 12) * 100));
                const dearthBadge =
                  rep.forage_dearth_risk === "high"
                    ? "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25"
                    : rep.forage_dearth_risk === "moderate"
                      ? "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30"
                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";
                return (
                  <div key={rep.id} className="rounded-xl bg-muted/30 border border-border p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-1.5">
                          <Hexagon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          {rep.report_date} · {rep.apiary_name}
                        </span>
                        <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize", dearthBadge)}>
                          {rep.forage_dearth_risk} dearth risk
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyReportText(rep)}
                        className="h-7 px-2.5 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedReportId === rep.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Share Summary
                          </>
                        )}
                      </button>
                    </div>

                    <p className="text-xs text-muted-foreground">{rep.summary_text}</p>

                    {/* Visual Flight Hours Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Daily Bee Flight Window</span>
                        <span className="font-semibold text-foreground tabular-nums">
                          {rep.optimal_flight_hours}h / 12h daylight ({flightPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#1B9157] to-emerald-400"
                          style={{ width: `${flightPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                      <div className="rounded-lg bg-card border border-border px-2.5 py-1.5">
                        <p className="text-[10px] text-muted-foreground">Temp &amp; GDD</p>
                        <p className="font-semibold text-foreground">
                          {rep.min_temp_c}°–{rep.max_temp_c}°C · {rep.gdd ?? "--"} GDD
                        </p>
                      </div>
                      <div className="rounded-lg bg-card border border-border px-2.5 py-1.5">
                        <p className="text-[10px] text-muted-foreground">Rain &amp; Wind</p>
                        <p className="font-semibold text-foreground">
                          {rep.rain_mm} mm · {rep.max_wind_kph ?? "--"} km/h
                        </p>
                      </div>
                      <div className="rounded-lg bg-card border border-border px-2.5 py-1.5">
                        <p className="text-[10px] text-muted-foreground">Soil &amp; ET₀</p>
                        <p className="font-semibold text-foreground">
                          {rep.soil_moisture_pct ?? "--"}% · ET₀ {rep.et0_mm ?? "--"} mm
                        </p>
                      </div>
                      <div className="rounded-lg bg-card border border-border px-2.5 py-1.5">
                        <p className="text-[10px] text-muted-foreground">Hives &amp; Points</p>
                        <p className="font-semibold text-foreground">
                          {rep.hives_tracked} hive(s) · {rep.hourly_points_count} pts
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Your daily reports will appear here automatically as hourly data points sync.
            </p>
          )}

          {/* Live CEBA AI Training Proof & Audit Reports (automatically visible to timothynduva349@gmail.com) */}
          <CebaTrainingReportsPanel />
        </div>
      )}
    </section>
  );
};

export default UserHourlyDataHub;
