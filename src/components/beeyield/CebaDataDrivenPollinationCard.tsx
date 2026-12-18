import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Compass,
  Droplets,
  Satellite,
  Sparkles,
  Sun,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { type LiveWeatherData } from "@/services/weatherService";
import {
  DAILY_DATAPOINTS_UPDATED_EVENT,
  fetchHiveSatelliteForage,
  type HiveSatelliteForagePayload,
} from "@/services/hourlyDataPointService";
import {
  buildCebaTrainedPollinationProfile,
  type CebaTrainedPollinationProfile,
} from "@/lib/ceba-daily-training-bridge";

export interface CebaDataDrivenPollinationCardProps {
  apiaryName?: string;
  latitude?: number | null;
  longitude?: number | null;
  hivesCount?: number;
  weather?: LiveWeatherData | null;
  cropName?: string;
  /** Called when the user clicks "Match Plan to Live Data" (or once on first live load if autoApply=true) */
  onApplyProfile?: (profile: CebaTrainedPollinationProfile) => void;
  onApplyLiveCalibration?: (profile: CebaTrainedPollinationProfile) => void;
  autoApply?: boolean;
  onAskCeba?: (prompt: string) => void;
  className?: string;
}

export const CebaDataDrivenPollinationCard: React.FC<CebaDataDrivenPollinationCardProps> = ({
  apiaryName,
  latitude,
  longitude,
  hivesCount,
  weather,
  cropName,
  onApplyProfile,
  onApplyLiveCalibration,
  autoApply = false,
  onAskCeba,
  className = "",
}) => {
  const applyHandler = onApplyLiveCalibration || onApplyProfile;
  const { user, beeyieldUser } = useAuth();
  const effectiveUserId = beeyieldUser?.id || user?.id || "guest-farmer";

  const [forage, setForage] = useState<HiveSatelliteForagePayload | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [applied, setApplied] = useState(false);
  const autoAppliedRef = useRef(false);

  // Isolate state across account switches on shared devices
  useEffect(() => {
    autoAppliedRef.current = false;
    setApplied(false);
    setForage(null);
  }, [effectiveUserId]);

  // Fetch live Copernicus Sentinel-2 L2A satellite forage for the exact apiary GPS
  useEffect(() => {
    if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return;
    }
    let cancelled = false;
    fetchHiveSatelliteForage(latitude, longitude)
      .then((res) => {
        if (!cancelled) setForage(res);
      })
      .catch(() => {
        // graceful degradation
      });
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude]);

  // React immediately when new hourly/daily data points are recorded
  useEffect(() => {
    const onUpdated = () => setRefreshTick((t) => t + 1);
    window.addEventListener(DAILY_DATAPOINTS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(DAILY_DATAPOINTS_UPDATED_EVENT, onUpdated);
  }, []);

  const profile = useMemo<CebaTrainedPollinationProfile>(
    () =>
      buildCebaTrainedPollinationProfile({
        userId: effectiveUserId,
        apiaryName,
        latitude,
        longitude,
        hivesCount,
        weather,
        forage,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveUserId, apiaryName, latitude, longitude, hivesCount, weather, forage, refreshTick]
  );

  // Auto-apply live data once when real weather or Sentinel-2 data arrives
  useEffect(() => {
    if (!autoApply || !applyHandler || autoAppliedRef.current) return;
    if (weather || forage?.satellite_status === "valid") {
      autoAppliedRef.current = true;
      applyHandler(profile);
      setApplied(true);
    }
  }, [autoApply, applyHandler, weather, forage, profile]);

  const handleApply = () => {
    if (!applyHandler) return;
    applyHandler(profile);
    setApplied(true);
  };

  const handleAsk = () => {
    if (!onAskCeba) return;
    const prompt =
      `Using my daily trained data points (${profile.dailyDataPointsToday.toLocaleString()} live points today, ` +
      `${profile.avgOptimalFlightHours}h optimal flight/day, ` +
      `${profile.ndviForage1500m !== null ? `Sentinel-2 NDVI ${profile.ndviForage1500m.toFixed(2)}, ` : ""}` +
      `soil moisture ${profile.latestSoilMoisturePct ?? "n/a"}%), ` +
      `how should I match hive stocking, pad spacing, and deployment timing for ${cropName || "my target crop"} at ${profile.apiaryName}?`;
    onAskCeba(prompt);
  };

  const readinessTone =
    profile.pollinationReadinessLabel === "High"
      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
      : profile.pollinationReadinessLabel === "Moderate"
        ? "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30"
        : "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25";

  return (
    <div className={`rounded-2xl border border-border bg-card shadow-xs p-4 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Brain className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              CEBA AI · Daily Data-Driven Pollination Match
            </span>
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${readinessTone}`}>
              Readiness {profile.pollinationReadinessScore}/100 ({profile.pollinationReadinessLabel})
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
              Auto-trained daily · {profile.dailyDataPointsToday > 0 ? `${profile.dailyDataPointsToday.toLocaleString()} pts today` : `${profile.cumulativeTrainedPoints.toLocaleString()} hive-hrs`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{profile.advisoryHeadline}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {applyHandler && (
            <button
              type="button"
              onClick={handleApply}
              className="h-8 px-3 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {applied ? "Matched to Live Data" : "Apply Live Data"}
            </button>
          )}
          {onAskCeba && (
            <button
              type="button"
              onClick={handleAsk}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Ask CEBA AI
            </button>
          )}
        </div>
      </div>

      {/* Live Data Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Sun className="w-3 h-3 text-amber-600" /> Flight Window
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums">{profile.avgOptimalFlightHours} h/day</p>
          <p className="text-[10px] text-muted-foreground">Stocking {profile.recommendedHiveDensityMultiplier}×</p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Satellite className="w-3 h-3 text-emerald-600" /> Sentinel-2 NDVI (1.5km)
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {profile.ndviForage1500m !== null
              ? profile.ndviForage1500m.toFixed(2)
              : typeof latitude !== "number" || typeof longitude !== "number"
                ? "Awaiting GPS"
                : profile.satelliteStatus === "cloud_masked"
                  ? "Cloud-masked"
                  : "Pending pass"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {profile.ndviDelta14d !== null
              ? `14d trend ${profile.ndviDelta14d >= 0 ? "+" : ""}${profile.ndviDelta14d.toFixed(3)}`
              : `Competing flora ~${profile.recommendedCompetingFloraPct}%`}
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Droplets className="w-3 h-3 text-amber-600" /> Canopy &amp; Soil Moisture
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {profile.latestSoilMoisturePct !== null ? `${profile.latestSoilMoisturePct}%` : "—"}
            {profile.ndmiCanopyMoisture !== null ? ` · NDMI ${profile.ndmiCanopyMoisture.toFixed(2)}` : ""}
          </p>
          <p className="text-[10px] text-muted-foreground capitalize">Dearth risk: {profile.forageDearthRisk}</p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border px-3 py-2">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Compass className="w-3 h-3 text-emerald-600" /> Pad Spacing &amp; Flora
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums">
            {Math.round(profile.recommendedDropSpacingFactor * 100)}% spacing
          </p>
          <p className="text-[10px] text-muted-foreground">Competing flora ~{profile.recommendedCompetingFloraPct}%</p>
        </div>
      </div>

      {/* Actionable Daily Steps */}
      <div className="rounded-xl bg-muted/25 border border-border px-3 py-2 space-y-1">
        {profile.advisoryReasons.slice(0, 2).map((reason, i) => (
          <p key={i} className="text-[11px] text-muted-foreground">
            • {reason}
          </p>
        ))}
        <p className="text-[11px] font-medium text-foreground pt-0.5">
          Recommended action: {profile.actionableSteps[0]}
        </p>
      </div>
    </div>
  );
};

export default CebaDataDrivenPollinationCard;
