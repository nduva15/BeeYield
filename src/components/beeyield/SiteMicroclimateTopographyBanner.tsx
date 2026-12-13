import React, { useEffect, useState, useCallback } from "react";
import {
  AlertTriangle,
  Compass,
  Droplets,
  Loader2,
  MapPin,
  Mountain,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchSiteMicroclimateAndTopography,
  type SiteMicroclimateSnapshot,
} from "@/lib/site-microclimate-topography";
import {
  getLastSyncedGps,
  subscribeToGpsSync,
  syncGpsCoordinates,
} from "@/services/gpsSyncService";
import { beeyieldService } from "@/services/beeyieldService";

export interface SiteMicroclimateTopographyBannerProps {
  /** Optional explicit coordinates; falls back to user's synced GPS / primary apiary */
  latitude?: number | null;
  longitude?: number | null;
  /** Callback fired whenever live site weather, elevation, VPD, topography & anomalies update */
  onSnapshotReady?: (snapshot: SiteMicroclimateSnapshot) => void;
  /** Optional button to push live Temp/Wind/RH directly into parent calculator inputs */
  onApplyLiveToModel?: (snapshot: SiteMicroclimateSnapshot) => void;
  compact?: boolean;
}

const DEFAULT_LAT = -2.409;
const DEFAULT_LNG = 37.967;

export const SiteMicroclimateTopographyBanner: React.FC<SiteMicroclimateTopographyBannerProps> = ({
  latitude,
  longitude,
  onSnapshotReady,
  onApplyLiveToModel,
  compact = false,
}) => {
  const [coords, setCoords] = useState<{ lat: number; lng: number; label: string }>(() => {
    if (typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return { lat: latitude, lng: longitude, label: "Site Coordinates" };
    }
    const gps = getLastSyncedGps();
    if (gps) {
      return { lat: gps.latitude, lng: gps.longitude, label: gps.apiaryName || "Synced GPS Site" };
    }
    return { lat: DEFAULT_LAT, lng: DEFAULT_LNG, label: "Kibwezi Baseline" };
  });

  const [snapshot, setSnapshot] = useState<SiteMicroclimateSnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  // Resolve user's real primary apiary coordinates on mount if no explicit coords were passed
  useEffect(() => {
    if (typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      setCoords((prev) =>
        Math.abs(prev.lat - latitude) > 0.0001 || Math.abs(prev.lng - longitude) > 0.0001
          ? { lat: latitude, lng: longitude, label: prev.label }
          : prev,
      );
      return;
    }
    let alive = true;
    (async () => {
      try {
        const gps = getLastSyncedGps();
        if (gps) return; // Synced GPS takes priority
        const apiaries = await beeyieldService.getApiaries();
        const withCoords = apiaries.find(
          (a) => typeof a.latitude === "number" && typeof a.longitude === "number",
        );
        if (alive && withCoords && withCoords.latitude != null && withCoords.longitude != null) {
          setCoords({
            lat: Number(withCoords.latitude),
            lng: Number(withCoords.longitude),
            label: withCoords.name || "Primary Apiary",
          });
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      alive = false;
    };
  }, [latitude, longitude]);

  // Stay synced with global GPS updates across the app
  useEffect(() => {
    return subscribeToGpsSync((rec) => {
      setCoords({
        lat: rec.latitude,
        lng: rec.longitude,
        label: rec.apiaryName || "Synced GPS Site",
      });
    });
  }, []);

  const loadSnapshot = useCallback(
    async (latVal: number, lngVal: number) => {
      setLoading(true);
      try {
        const data = await fetchSiteMicroclimateAndTopography(latVal, lngVal);
        setSnapshot(data);
        onSnapshotReady?.(data);
      } finally {
        setLoading(false);
      }
    },
    [onSnapshotReady],
  );

  useEffect(() => {
    void loadSnapshot(coords.lat, coords.lng);
  }, [coords.lat, coords.lng, loadSnapshot]);

  const handleSyncGps = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation not supported by your browser");
      return;
    }
    toast.info("Locking live GPS & Copernicus 90m elevation...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng, label: "Live Device GPS" });
        void syncGpsCoordinates({ latitude: lat, longitude: lng, source: "pollination_site_banner" });
        toast.success(`Site topography & weather synced (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      },
      (err) => toast.error("Could not acquire GPS", { description: err.message }),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-[#1B9157] shrink-0">
            <Mountain className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">
              Live Site Microclimate, Topography &amp; Anomaly Guard · {coords.label}
            </p>
            <p className="text-[11px] text-muted-foreground font-mono truncate">
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              {snapshot ? ` · ${snapshot.source}` : " · Loading Copernicus DEM & Open-Meteo..."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {snapshot && onApplyLiveToModel && (
            <button
              type="button"
              onClick={() => {
                onApplyLiveToModel(snapshot);
                toast.success("Applied live site Temp, RH, Wind & Topography to model");
              }}
              className="px-3 py-1.5 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              Apply Live Weather to Model
            </button>
          )}
          <button
            type="button"
            onClick={handleSyncGps}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background hover:bg-neutral-100 dark:hover:bg-muted text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
          >
            <MapPin className="w-3 h-3 text-amber-600" />
            Sync GPS
          </button>
          <button
            type="button"
            onClick={() => void loadSnapshot(coords.lat, coords.lng)}
            disabled={loading}
            className="p-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background hover:bg-neutral-100 dark:hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Refresh site topography & weather"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {snapshot && (
        <>
          <div className={`grid gap-2.5 ${compact ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"}`}>
            <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground">
                <Mountain className="w-3 h-3 text-[#1B9157]" />
                Elevation
              </div>
              <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">{snapshot.topography.elevationM} m</p>
              <p className="text-[10px] text-muted-foreground">Lapse {snapshot.topography.lapseRateOffsetC}°C</p>
            </div>

            <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground">
                <Compass className="w-3 h-3 text-amber-600" />
                Slope / Aspect
              </div>
              <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                {snapshot.topography.slopePct}% · {snapshot.topography.aspectCardinal}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">{snapshot.topography.landformLabel}</p>
            </div>

            <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground">
                <Thermometer className="w-3 h-3 text-orange-500" />
                Temp (Min–Max)
              </div>
              <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">{snapshot.temperatureC}°C</p>
              <p className="text-[10px] text-muted-foreground">
                {snapshot.tempMinTodayC}–{snapshot.tempMaxTodayC}°C
              </p>
            </div>

            <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground">
                <Droplets className="w-3 h-3 text-sky-600" />
                RH &amp; VPD
              </div>
              <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                {snapshot.relativeHumidityPct}% · {snapshot.vpdKpa} kPa
              </p>
              <p className="text-[10px] text-muted-foreground">
                {snapshot.vpdKpa >= 2.5 ? "High evaporation" : "Healthy nectar moisture"}
              </p>
            </div>

            {!compact && (
              <>
                <div className="rounded-xl border border-border/70 bg-[#FAF8F3] dark:bg-muted/30 p-3">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground">
                    <Wind className="w-3 h-3 text-indigo-500" />
                    Wind / Gusts
                  </div>
                  <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                    {snapshot.windKmh} / {snapshot.windGustsKmh} km/h
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Terrain ×{snapshot.topography.windExposureMultiplier}
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50/50 dark:bg-emerald-500/10 p-3">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="w-3 h-3 text-[#1B9157]" />
                    Site Factor
                  </div>
                  <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                    {Math.round(snapshot.combinedSiteMultiplier * 100)}%
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {snapshot.anomalies.length} active anomal{snapshot.anomalies.length === 1 ? "y" : "ies"}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Active Microclimate & Topographic Anomalies */}
          {snapshot.anomalies.length > 0 ? (
            <div className="space-y-1.5">
              {snapshot.anomalies.map((anom) => (
                <div
                  key={anom.code}
                  className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                    anom.severity === "critical"
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      {anom.title} <span className="font-mono font-normal">({anom.metric})</span>
                    </p>
                    <p className="text-[11px] opacity-90">
                      {anom.impact} <strong>Action:</strong> {anom.mitigation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Zero microclimate or topographic anomalies detected · Recommended entrance orientation:{" "}
              <strong>{snapshot.topography.recommendedEntranceBearing}</strong>
            </p>
          )}
        </>
      )}
    </div>
  );
};

export default SiteMicroclimateTopographyBanner;
