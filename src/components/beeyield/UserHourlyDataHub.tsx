import React, { useEffect, useMemo, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  FileText,
  Hexagon,
  MapPin,
  Radio,
  RefreshCw,
  Satellite,
  Sprout,
  Trees,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { type LiveWeatherData } from "@/services/weatherService";
import {
  fetchHiveSatelliteForage,
  getCebaTrainedPointCount,
  getStoredUserDailyReports,
  syncUserHourlyDataPointsAndTrainCeba,
  type HiveSatelliteForagePayload,
  type HourlyHiveDataPoint,
  type StoredUserDailyReport,
} from "@/services/hourlyDataPointService";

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
  const effectiveUserId = beeyieldUser?.id || user?.id || "guest-farmer";
  const effectiveEmail = user?.email || beeyieldUser?.email || undefined;

  const [activeTab, setActiveTab] = useState<"hourly" | "forage" | "reports">("hourly");
  const [selectedHiveId, setSelectedHiveId] = useState<string>("");
  const [forage, setForage] = useState<HiveSatelliteForagePayload | null>(null);
  const [loadingForage, setLoadingForage] = useState<boolean>(false);
  const [hourlyPoints, setHourlyPoints] = useState<HourlyHiveDataPoint[]>([]);
  const [dailyReports, setDailyReports] = useState<StoredUserDailyReport[]>(() =>
    getStoredUserDailyReports(effectiveUserId)
  );
  const [cebaCount, setCebaCount] = useState<number>(() => getCebaTrainedPointCount(effectiveUserId));
  const [syncing, setSyncing] = useState<boolean>(false);

  // Fetch exact-GPS surrounding crop & forage ring whenever coordinates change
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

  // Automatically record per-user hourly data points, daily report, notification & CEBA AI training
  useEffect(() => {
    if (!weather) return;
    let cancelled = false;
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
    return () => {
      cancelled = true;
    };
  }, [effectiveUserId, effectiveEmail, apiaryId, apiaryName, latitude, longitude, hives, weather, forage]);

  const hiveChoices = useMemo(() => {
    if (hives.length > 0) {
      return hives.map((h) => ({ id: h.id, name: h.name || h.hive_code || "Hive" }));
    }
    return [{ id: `${apiaryId}-primary`, name: "Primary Apiary Site" }];
  }, [hives, apiaryId]);

  const activeHiveId = selectedHiveId && hiveChoices.some((h) => h.id === selectedHiveId)
    ? selectedHiveId
    : hiveChoices[0]?.id || "";

  const visibleHourly = useMemo(
    () => hourlyPoints.filter((p) => p.hive_id === activeHiveId).slice(0, 24),
    [hourlyPoints, activeHiveId]
  );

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
    const rows = visibleHourly.map((p) =>
      [
        p.report_date,
        p.hour_label,
        `"${p.hive_name}"`,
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
        `"${p.plain_advice}"`,
      ].join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `beeyield-hourly-datapoints-${apiaryName.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
              CEBA AI Auto-Training: {cebaCount} pts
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
              <Radio className="w-3 h-3" /> No IoT sensor data faked
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hiveChoices.length > 1 && (
            <select
              value={activeHiveId}
              onChange={(e) => setSelectedHiveId(e.target.value)}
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
        </div>
      </div>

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
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer",
                active
                  ? "bg-[#1B9157] text-white border-[#1B9157]"
                  : "bg-muted/40 text-foreground border-border hover:bg-muted"
              )}
            >
              <Icon className="w-3.5 h-3.5" />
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
                <div
                  key={`${pt.observed_hour}-${idx}`}
                  title={`${pt.hour_label}: ${pt.temp_c}°C, wind ${pt.wind_10m_kph ?? 0} km/h, rain ${pt.precip_mm ?? 0} mm — ${pt.plain_advice}`}
                  className="flex flex-col items-center gap-1"
                >
                  <div className={cn("w-full h-5 rounded-sm", VERDICT_STYLES[pt.flight_verdict].heatCell)} />
                  <span className="text-[9px] text-muted-foreground tabular-nums">
                    {pt.hour_label.slice(0, 2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Plain-Language Hourly Table */}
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
                {visibleHourly.map((pt, idx) => {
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
        </div>
      )}

      {/* TAB 2: Exact GPS Crop, Forage Map & Radial Heatmap */}
      {activeTab === "forage" && (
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
                {/* 1.5 km outer forage ring */}
                <circle cx="130" cy="130" r="112" fill="rgba(27,145,87,0.06)" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="4 4" />
                {/* 750 m mid ring */}
                <circle cx="130" cy="130" r="65" fill="rgba(245,158,11,0.06)" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="3 3" />
                {/* 250 m core crop ring */}
                <circle cx="130" cy="130" r="24" fill="rgba(245,158,11,0.14)" stroke="#D97706" strokeWidth="1.5" />

                {/* Cardinal Labels */}
                <text x="130" y="13" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="9" fontWeight="700">N · 1.5km</text>
                <text x="130" y="254" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">S</text>
                <text x="10" y="133" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">W</text>
                <text x="250" y="133" textAnchor="middle" fill="currentColor" fillOpacity="0.55" fontSize="9">E</text>

                {/* Plotted Real Surrounding Crops, Woodlands & Water by Bearing & Distance */}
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

                {/* Center Hive Marker */}
                <circle cx="130" cy="130" r="6" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Crops ({forage?.feature_counts.crop ?? 0})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1B9157]" /> Woodland &amp; Forage ({(forage?.feature_counts.woodland ?? 0) + (forage?.feature_counts.forage_meadow ?? 0)})</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Water ({forage?.feature_counts.water ?? 0})</span>
            </div>
          </div>

          {/* Satellite NDVI/NDMI + Surrounding Landscape List */}
          <div className="space-y-3">
            <div className="rounded-xl bg-muted/30 border border-border p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Satellite className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Copernicus Sentinel-2 (10 m Satellite)
                </span>
                <span className="rounded-full bg-background border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {forage?.satellite_status === "valid" ? "Live Pass" : "Awaiting CDSE Key"}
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
                  : "Zero fake NDVI numbers: add CDSE_CLIENT_ID & CDSE_CLIENT_SECRET in Vercel to activate live 10 m Sentinel-2 passes."}
              </p>
            </div>

            {/* Live 3x3 GPS Spatial Microclimate Heatmap (Open-Meteo Multi-Coordinate Grid) */}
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
                  No mapped OpenStreetMap crop/woodland polygons within 1.5 km of these coordinates yet. Exact GPS soil, solar, and weather telemetry remain active.
                </p>
              )}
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
                CEBA AI Automatic Hourly Training Active
              </p>
              <p className="text-[11px] text-muted-foreground">
                Every hourly weather, soil, air-quality, and landscape data point for your hives is stored in your daily reports, sent to your Notification Center, and queued to train CEBA AI automatically.
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {syncing ? "Syncing..." : `${cebaCount} hourly points queued`}
            </span>
          </div>

          {dailyReports.length > 0 ? (
            <div className="space-y-2">
              {dailyReports.map((rep) => (
                <div key={rep.id} className="rounded-xl bg-muted/30 border border-border p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Hexagon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      {rep.report_date} · {rep.apiary_name} ({rep.hives_tracked} hive{rep.hives_tracked === 1 ? "" : "s"})
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {rep.hourly_points_count} hourly pts · GPS {rep.latitude.toFixed(4)}°, {rep.longitude.toFixed(4)}°
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{rep.summary_text}</p>
                  <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground tabular-nums">
                    <span>Temp {rep.min_temp_c}°–{rep.max_temp_c}°C</span>
                    <span>Flight {rep.optimal_flight_hours}h</span>
                    <span>Rain {rep.rain_mm} mm</span>
                    {rep.gdd !== null && <span>GDD {rep.gdd}</span>}
                    {rep.et0_mm !== null && <span>ET₀ {rep.et0_mm} mm</span>}
                    {rep.soil_moisture_pct !== null && <span>Soil {rep.soil_moisture_pct}%</span>}
                    <span className="capitalize">Dearth risk: {rep.forage_dearth_risk}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Your daily reports will appear here automatically as hourly data points sync.
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default UserHourlyDataHub;
