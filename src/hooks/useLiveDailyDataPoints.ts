import { useCallback, useEffect, useState } from "react";
import {
  DAILY_DATAPOINTS_UPDATED_EVENT,
  fetchPublicDailyDataPoints,
  type PublicDailyDataPointsSummary,
} from "@/services/hourlyDataPointService";

export interface LiveDailyDataPointsState {
  summary: PublicDailyDataPointsSummary | null;
  combinedDailyDataPoints: number;
  /** Exact live combined count when users have synced today; falls back to "2,000+" only before first sync */
  formattedDailyCount: string;
  isLive: boolean;
  totalUsersReporting: number;
  totalHivesTracked: number;
  reportDate: string;
}

/**
 * Shared live hook linking the public frontend daily data points counters
 * (PollinationServices, OurStory, Impact, Team) directly to the combined
 * all-users daily data points total reported in AdminDashboard & /api/v1/public/daily-datapoints.
 */
const PUBLIC_DP_CACHE_KEY = "beeyield_public_daily_dp_v1";

function readCachedPublicDaily(): PublicDailyDataPointsSummary | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PUBLIC_DP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.combined_daily_datapoints === "number") {
      return parsed as PublicDailyDataPointsSummary;
    }
  } catch {
    // ignore
  }
  return null;
}

export function useLiveDailyDataPoints(): LiveDailyDataPointsState {
  const [summary, setSummary] = useState<PublicDailyDataPointsSummary | null>(() =>
    readCachedPublicDaily()
  );

  const load = useCallback(async () => {
    try {
      const data = await fetchPublicDailyDataPoints();
      setSummary(data);
      if (typeof window !== "undefined" && data.combined_daily_datapoints > 0) {
        try {
          sessionStorage.setItem(PUBLIC_DP_CACHE_KEY, JSON.stringify(data));
        } catch {
          // ignore
        }
      }
    } catch {
      // keep previous summary
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    const onUpdated = () => load();
    window.addEventListener(DAILY_DATAPOINTS_UPDATED_EVENT, onUpdated);
    return () => {
      clearInterval(timer);
      window.removeEventListener(DAILY_DATAPOINTS_UPDATED_EVENT, onUpdated);
    };
  }, [load]);

  const combined = summary?.combined_daily_datapoints ?? 0;
  const isLive = combined > 0;
  const formattedDailyCount = isLive ? combined.toLocaleString() : "2,000+";

  return {
    summary,
    combinedDailyDataPoints: combined,
    formattedDailyCount,
    isLive,
    totalUsersReporting: summary?.total_users_reporting ?? 0,
    totalHivesTracked: summary?.total_hives_tracked ?? 0,
    reportDate: summary?.report_date ?? "",
  };
}
