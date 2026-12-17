import React, { useEffect, useMemo, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Compass,
  Hexagon,
  Satellite,
  Sparkles,
  Sun,
  Wind,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { type LiveWeatherData } from "@/services/weatherService";
import {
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
  /** Optional callback to apply live daily data directly into pollination calculator / planning inputs */
  onApplyLiveCalibration?: (profile: CebaTrainedPollinationProfile) => void;
  /** Optional callback to jump into CEBA AI chat pre-loaded with today's trained data points */
  onAskCeba?: (prompt: string) => void;
  className?: string;
}

const VERDICT_META: Record<
  CebaTrainedPollinationProfile["pollinationReadinessVerdict"],
  { label: string; cls: string }
> = {
  optimal: {
    label: "Optimal Pollination Match",
    cls: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
  },
  adjust_density: {
    label: "Adjust Hive Density / Spacing",
    cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30",
  },
  weather_hold: {
    label: "Weather Hold Advisory",
    cls: "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25",
  },
};

export const CebaDataDrivenPollinationCard: React.FC<CebaDataDrivenPollinationCardProps> = ({
  apiaryName,
  latitude,
  longitude,
  hivesCount,
  weather,
  cropName,
  onApplyLiveCalibration,
  onAskCeba,
  className = "",
}) => {
  const { user, beeyieldUser } = useAuth();
  const effectiveUserId = beeyieldUser?.id || user?.id || "guest-farmer";
  const [forage, setForage] = useState<HiveSatelliteForagePayload | null>(null);
  const [applied, setApplied] = useState(false);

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
        // graceful fallback
      });
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude]);

  const profile = useMemo(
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
    [effectiveUserId, apiaryName, latitude, longitude, hivesCount, weather, forage]
  );

  const verdict = VERDICT_META[profile.pollinationReadinessVerdict];

  const handleApply = () => {
    if (!onApplyLiveCalibration) return;
    onApplyLiveCalibration(profile);
    setApplied(true);
    setTimeout(() => setApplied(false), 3000);
  };

  const handleAskCeba = () => {
    if (!onAskCeba) return;
    const targetCrop = cropName || "my target crop";
    const prompt =
      `Using my trained daily data points for ${profile.apiaryName} (${profile.reportDate}: ` +
      `${profile.ambientTempC}°C, wind ${profile.windKmh} km/h, ${profile.optimalFlightHours}h optimal flight, ` +
      `Sentinel-2 1.5km NDVI ${profile.ndviForage1500m ?? "pending"}, competing flora ~${profile.derivedCompetingFloraPct}%, ` +
      `hive density multiplier ${profile.hiveDensityMultiplier}×), how should I match my ${profile.hivesTracked || hivesCount || "current"} hives ` +
      `and pad spacing (≤${profile.recommendedDropSpacingM} m) for maximum ${targetCrop} pollination yield today?`;
    onAskCeba(prompt);
  };

  return (
    <section
      className={`rounded-2xl border border-emerald-500/25 bg-card shadow-xs p-4 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-foreground">
              <Brain className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              CEBA AI Daily Data-Matched Pollination Advisory
            </span>
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${verdict.cls}`}>
              {verdict.label}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Automatically trained daily on your live weather, soil, AQI &amp; Copernicus Sentinel-2 L2A data points
            {profile.todayTrainedDataPoints > 0
              ? ` · ${profile.todayTrainedDataPoints.toLocaleString()} live points today (${profile.cumulativeTrainedHiveHours.toLocaleString()} hive-hrs queued)`
              : " · Syncs automatically every day"}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onApplyLiveCalibration && (
            <button
              type="button"
              onClick={handleApply}
              className="h-8 px-3 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {applied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Applied Live Data
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Apply Live Data to Plan
                </>
              )}
            </button>
          )}
          {onAskCeba && (
            <button
              type="button"
              onClick={handleAskCeba}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Brain className="w-3.5 h-3.5 text-emerald-600" />
              Ask CEBA AI
            </button>
          )}
        </div>
      </div>

      {/* Live Data-Matched Calibration KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-xl bg-muted/35 border border-border p-2.5">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Hexagon className="w-3 h-3 text-amber-600" /> Data Hive Multiplier
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
            {profile.hiveDensityMultiplier.toFixed(2)}×
          </p>
          <p className="text-[10px] text-muted-foreground">
            {profile.optimalFlightHours}h optimal flight today
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-2.5">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Compass className="w-3 h-3 text-amber-600" /> Target Pad Spacing
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
            ≤{profile.recommendedDropSpacingM} m
          </p>
          <p className="text-[10px] text-muted-foreground">
            {profile.ambientTempC}°C · {profile.windKmh} km/h wind
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-2.5">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Satellite className="w-3 h-3 text-emerald-600" /> Sentinel-2 NDVI (1.5km)
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
            {profile.ndviForage1500m !== null ? profile.ndviForage1500m.toFixed(2) : "Syncing..."}
          </p>
          <p className="text-[10px] text-muted-foreground">
            Competing flora ~{profile.derivedCompetingFloraPct}%
          </p>
        </div>

        <div className="rounded-xl bg-muted/35 border border-border p-2.5">
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Sun className="w-3 h-3 text-amber-600" /> Canopy &amp; Soil
          </p>
          <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
            {profile.ndmiCanopyMoisture !== null
              ? `NDMI ${profile.ndmiCanopyMoisture.toFixed(2)}`
              : profile.soilMoisturePct !== null
                ? `Soil ${profile.soilMoisturePct}%`
                : "Live"}
          </p>
          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
            <Wind className="w-2.5 h-2.5" />
            {profile.ndviDelta14d !== null
              ? `14d ΔNDVI ${profile.ndviDelta14d >= 0 ? "+" : ""}${profile.ndviDelta14d.toFixed(3)}`
              : `Dearth risk: ${profile.forageDearthRisk}`}
          </p>
        </div>
      </div>

      {/* Actionable Daily Advice from CEBA AI */}
      <div className="space-y-1">
        {profile.actionableRecommendations.map((rec, i) => (
          <p key={i} className="text-xs text-foreground/90 leading-relaxed flex items-start gap-1.5">
            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
            <span>{rec}</span>
          </p>
        ))}
      </div>
    </section>
  );
};

export default CebaDataDrivenPollinationCard;
