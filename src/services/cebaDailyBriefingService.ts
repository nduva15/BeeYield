import { beeyieldService } from "@/services/beeyieldService";
import { getLastSyncedGps } from "@/services/gpsSyncService";
import { resolveEastAfricaCountyBloomAlert } from "@/lib/eastAfricaBloomAlerts";

export interface CebaBriefingPreference {
  enabled: boolean;
  /** 24-hour local time string, e.g. "07:00" */
  time: string;
}

export interface CebaNotification {
  id: string;
  userId: string;
  title: string;
  summary: string;
  markdownReport: string;
  severity: "info" | "warning" | "critical";
  category: "daily-briefing" | "weather-wind" | "hive-alert" | "bloom-spray";
  apiaryName?: string;
  apiaryCount: number;
  hiveCount: number;
  weather?: {
    tempC: number | null;
    minC: number | null;
    maxC: number | null;
    windKmh: number | null;
    maxWindKmh: number | null;
    humidityPct: number | null;
    rainMm: number | null;
    flightStatus: "Optimal" | "Moderate" | "Restricted" | "Unavailable";
  };
  created_at: string;
  dateKey: string;
  read: boolean;
  directives?: string[];
}

export const CEBA_NOTIS_EVENT = "beeyield-ceba-notifications-updated";

const DEFAULT_PREF: CebaBriefingPreference = {
  enabled: true,
  time: "07:00",
};

function prefKey(userId: string): string {
  return `beeyield_ceba_briefing_pref_${userId}`;
}

function notisKey(userId: string): string {
  return `beeyield_ceba_notis_${userId}`;
}

function lastRunKey(userId: string): string {
  return `beeyield_ceba_briefing_last_date_${userId}`;
}

function localDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function currentLocalHHMM(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function getCebaBriefingPreference(userId?: string | null): CebaBriefingPreference {
  if (!userId || typeof window === "undefined") return DEFAULT_PREF;
  try {
    const raw = localStorage.getItem(prefKey(userId));
    if (!raw) return DEFAULT_PREF;
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed?.enabled !== false,
      time: typeof parsed?.time === "string" && /^\d{2}:\d{2}$/.test(parsed.time) ? parsed.time : DEFAULT_PREF.time,
    };
  } catch {
    return DEFAULT_PREF;
  }
}

export function setCebaBriefingPreference(userId: string, next: Partial<CebaBriefingPreference>): CebaBriefingPreference {
  const merged = { ...getCebaBriefingPreference(userId), ...next };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(prefKey(userId), JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent(CEBA_NOTIS_EVENT, { detail: { userId } }));
    } catch {
      // ignore storage quota errors
    }
  }
  return merged;
}

export function getCebaNotifications(userId?: string | null): CebaNotification[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(notisKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => n && n.userId === userId) : [];
  } catch {
    return [];
  }
}

function saveCebaNotifications(userId: string, list: CebaNotification[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(notisKey(userId), JSON.stringify(list.slice(0, 30)));
    window.dispatchEvent(new CustomEvent(CEBA_NOTIS_EVENT, { detail: { userId } }));
  } catch {
    // ignore
  }
}

export function markCebaNotificationRead(userId: string, id: string): CebaNotification[] {
  const updated = getCebaNotifications(userId).map((n) => (n.id === id ? { ...n, read: true } : n));
  saveCebaNotifications(userId, updated);
  return updated;
}

export function markAllCebaNotificationsRead(userId: string): CebaNotification[] {
  const updated = getCebaNotifications(userId).map((n) => ({ ...n, read: true }));
  saveCebaNotifications(userId, updated);
  return updated;
}

export function dismissCebaNotification(userId: string, id: string): CebaNotification[] {
  const updated = getCebaNotifications(userId).filter((n) => n.id !== id);
  saveCebaNotifications(userId, updated);
  return updated;
}

/**
 * Publishes an Edge Sound Analysis hive alert into the user's personal Notifications bell
 * whenever a scan flags Queenless, Swarming, Stressed, piping, or significant baseline drift.
 */
export function pushCebaAcousticNotification(
  userId: string,
  params: {
    hiveLabel: string;
    healthState: string;
    confidence: number;
    pipingDetected?: boolean;
    driftScore?: number | null;
    driftSeverity?: "normal" | "watch" | "significant";
  },
): CebaNotification | null {
  if (!userId || typeof window === "undefined") return null;
  const state = params.healthState || "Unknown";
  const isCritical = state === "Queenless" || state === "Swarming" || params.driftSeverity === "significant";
  const isWarning = state === "Stressed" || Boolean(params.pipingDetected) || params.driftSeverity === "watch";
  if (!isCritical && !isWarning) return null;

  const today = localDateKey();
  const pct = Math.round((params.confidence || 0) * 100);
  const driftTxt = params.driftScore != null ? ` · Drift ${params.driftScore.toFixed(1)}σ` : "";
  const pipingTxt = params.pipingDetected ? " · Queen piping detected" : "";

  const noti: CebaNotification = {
    id: `ceba-acoustic-${Date.now()}`,
    userId,
    title: `Acoustic Alert · ${params.hiveLabel || "Hive"} (${state})`,
    summary: `${state} (${pct}% conf)${pipingTxt}${driftTxt} — Inspect colony and verify finding in Sound Analysis.`,
    markdownReport: `### CEBA AI Acoustic Alert — ${params.hiveLabel}\n- **Verdict:** ${state} (${pct}% confidence)\n- **Action:** Inspect brood frames when ambient temperature is ≥12°C and submit a 1-tap verification label.`,
    severity: isCritical ? "critical" : "warning",
    category: "hive-alert",
    apiaryCount: 0,
    hiveCount: 1,
    created_at: new Date().toISOString(),
    dateKey: today,
    read: false,
  };

  const existing = getCebaNotifications(userId);
  saveCebaNotifications(userId, [noti, ...existing]);
  return noti;
}

/**
 * Publishes a high-precision BeeVision visual alert into the user's personal
 * Notifications bell (exact parity with Edge Sound Analysis acoustic alerts).
 */
export function pushCebaVisionNotification(
  userId: string,
  params: {
    hiveLabel: string;
    modeLabel: string;
    headline: string;
    confidencePct?: number | null;
    severity?: "warning" | "critical";
  },
): CebaNotification | null {
  if (!userId || typeof window === "undefined") return null;
  const today = localDateKey();
  const confTxt = params.confidencePct != null ? ` (${Math.round(params.confidencePct)}% conf)` : "";
  const noti: CebaNotification = {
    id: `ceba-vision-${Date.now()}`,
    userId,
    title: `BeeVision Alert · ${params.hiveLabel || "Hive"} — ${params.modeLabel}`,
    summary: `${params.headline}${confTxt} — Confirmed via BeeVision IoT Edge Triage.`,
    markdownReport: `### BeeVision Field Alert — ${params.hiveLabel}\n- **Module:** ${params.modeLabel}\n- **Finding:** ${params.headline}${confTxt}\n- **Action:** Verify physically when ambient temperature >= 12°C and log ground-truth feedback in BeeVision.`,
    severity: params.severity || "warning",
    category: "hive-alert",
    apiaryCount: 0,
    hiveCount: 1,
    created_at: new Date().toISOString(),
    dateKey: today,
    read: false,
  };
  const existing = getCebaNotifications(userId);
  saveCebaNotifications(userId, [noti, ...existing]);
  return noti;
}

async function fetchApiaryWeatherAndWind(lat: number, lon: number) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_sum` +
    `&timezone=auto&forecast_days=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
  const data = await res.json();
  const tempC = typeof data?.current?.temperature_2m === "number" ? Math.round(data.current.temperature_2m * 10) / 10 : null;
  const windKmh = typeof data?.current?.wind_speed_10m === "number" ? Math.round(data.current.wind_speed_10m * 10) / 10 : null;
  const humidityPct = typeof data?.current?.relative_humidity_2m === "number" ? Math.round(data.current.relative_humidity_2m) : null;
  const rainMm = typeof data?.current?.precipitation === "number" ? Math.round(data.current.precipitation * 10) / 10 : 0;
  const minC = typeof data?.daily?.temperature_2m_min?.[0] === "number" ? Math.round(data.daily.temperature_2m_min[0]) : null;
  const maxC = typeof data?.daily?.temperature_2m_max?.[0] === "number" ? Math.round(data.daily.temperature_2m_max[0]) : null;
  const maxWindKmh = typeof data?.daily?.wind_speed_10m_max?.[0] === "number" ? Math.round(data.daily.wind_speed_10m_max[0]) : null;

  let flightStatus: "Optimal" | "Moderate" | "Restricted" | "Unavailable" = "Unavailable";
  if (tempC != null) {
    if (tempC < 12 || (windKmh != null && windKmh >= 30) || (rainMm != null && rainMm >= 1.5)) {
      flightStatus = "Restricted";
    } else if (tempC < 15 || tempC > 36 || (windKmh != null && windKmh >= 20) || (rainMm != null && rainMm > 0.2)) {
      flightStatus = "Moderate";
    } else {
      flightStatus = "Optimal";
    }
  }

  return { tempC, minC, maxC, windKmh, maxWindKmh, humidityPct, rainMm, flightStatus };
}

/**
 * Generates a daily CEBA AI Apiary & Weather/Wind briefing strictly for `userId`
 * and stores it in their personal Notifications feed.
 */
export async function runCebaDailyBriefing(
  userId: string,
  options: { force?: boolean; farmerName?: string } = {}
): Promise<CebaNotification | null> {
  if (!userId || typeof window === "undefined") return null;

  const pref = getCebaBriefingPreference(userId);
  const today = localDateKey();

  if (!options.force) {
    if (!pref.enabled) return null;
    const lastDate = localStorage.getItem(lastRunKey(userId));
    if (lastDate === today) return null;
    if (currentLocalHHMM() < pref.time) return null;
  }

  const [apiariesRes, hivesRes, harvestsRes] = await Promise.all([
    beeyieldService.getApiaries().catch(() => []),
    beeyieldService.getHives().catch(() => []),
    beeyieldService.getHarvests().catch(() => []),
  ]);

  const userApiaries = (Array.isArray(apiariesRes) ? apiariesRes : []).filter(
    (a: any) => !a?.user_id || a.user_id === userId
  );
  const userHives = (Array.isArray(hivesRes) ? hivesRes : []).filter(
    (h: any) => !h?.user_id || h.user_id === userId
  );
  const userHarvests = (Array.isArray(harvestsRes) ? harvestsRes : []).filter(
    (hr: any) => !hr?.user_id || hr.user_id === userId
  );

  const coordApiary = userApiaries.find(
    (a: any) => a?.latitude != null && a?.longitude != null && Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude))
  );
  const syncedGps = getLastSyncedGps(coordApiary?.id || userApiaries[0]?.id);
  const weatherLat = syncedGps?.latitude ?? (coordApiary ? Number(coordApiary.latitude) : null);
  const weatherLon = syncedGps?.longitude ?? (coordApiary ? Number(coordApiary.longitude) : null);

  let weather: CebaNotification["weather"] = undefined;
  if (weatherLat != null && weatherLon != null && Number.isFinite(weatherLat) && Number.isFinite(weatherLon)) {
    try {
      weather = await fetchApiaryWeatherAndWind(weatherLat, weatherLon);
    } catch {
      weather = undefined;
    }
  }

  const activeHives = userHives.filter((h: any) => String(h?.status || "active").toLowerCase() !== "inactive").length;
  const totalHarvestKg = userHarvests.reduce((s: number, h: any) => s + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0), 0);

  let severity: "info" | "warning" | "critical" = "info";
  const directives: string[] = [];

  if (userApiaries.length === 0) {
    directives.push("Add your first apiary with GPS coordinates so CEBA AI can track live local temperature, wind speed, and foraging windows.");
  }
  if (userHives.length === 0) {
    directives.push("Register your hives to enable per-colony inspection reminders and harvest tracking.");
  }

  if (weather) {
    if (weather.tempC != null && weather.tempC < 12) {
      severity = "critical";
      directives.push(`Cold brood alert (${weather.tempC}°C): Do NOT open hives or pull brood frames below 12°C.`);
    } else if (weather.flightStatus === "Restricted") {
      severity = "warning";
      directives.push(
        `Restricted foraging window (Temp: ${weather.tempC ?? "—"}°C, Wind: ${weather.windKmh ?? "—"} km/h, Rain: ${weather.rainMm ?? 0} mm). Check entrance reducers and postpone open-hive inspections.`
      );
    } else if (weather.flightStatus === "Moderate") {
      severity = "warning";
      directives.push(
        `Moderate flight conditions (Temp: ${weather.tempC ?? "—"}°C, Wind: ${weather.windKmh ?? "—"} km/h). Keep inspections brief and avoid chilling brood.`
      );
    } else {
      directives.push(
        `Optimal foraging & inspection window (${weather.tempC ?? "—"}°C, wind ${weather.windKmh ?? "—"} km/h, RH ${weather.humidityPct ?? "—"}%). Good day for routine brood/Varroa checks.`
      );
    }
  } else if (userApiaries.length > 0) {
    directives.push("Save latitude & longitude on your apiary to receive daily live weather and wind alerts.");
  }

  const apiaryLabel = coordApiary?.name || userApiaries[0]?.name || "Your Apiary";
  const locationLookupText = [
    coordApiary?.location_name,
    coordApiary?.name,
    userApiaries[0]?.location_name,
    userApiaries[0]?.name,
  ]
    .filter(Boolean)
    .join(" ");
  const countyBloomAlert = resolveEastAfricaCountyBloomAlert(locationLookupText);
  if (countyBloomAlert) {
    if (countyBloomAlert.isPeakBloom && severity === "info") {
      severity = "warning";
    }
    directives.push(
      `County Bloom & Spray Safety (${countyBloomAlert.county} · ${countyBloomAlert.seasonLabel}): ${countyBloomAlert.sprayDirectiveEn}`
    );
  }
  const apiaryCountLabel = `${userApiaries.length} ${userApiaries.length === 1 ? "Apiary" : "Apiaries"}`;
  const hiveCountLabel = `${userHives.length} ${userHives.length === 1 ? "Hive" : "Hives"}`;
  const weatherLine = weather
    ? `${weather.tempC ?? "—"}°C · Wind ${weather.windKmh ?? "—"} km/h · RH ${weather.humidityPct ?? "—"}% · Flight: ${weather.flightStatus}`
    : `${apiaryCountLabel} · ${hiveCountLabel} · Add GPS coordinates for live wind & weather`;

  const greetingName = options.farmerName || "Beekeeper";
  const bloomSection = countyBloomAlert
    ? [
        "",
        `### East African County Bloom & Spray-Safety Alert (${countyBloomAlert.county}, ${countyBloomAlert.country})`,
        `- **Season:** ${countyBloomAlert.seasonLabel}`,
        `- **Key Crops in Focus:** ${countyBloomAlert.cropsInFocus.join(", ")}`,
        `- **Indigenous Forage Trees:** ${countyBloomAlert.nativeTrees.join(", ")}`,
        `- **Stocking Rate Tip:** ${countyBloomAlert.hivesPerAcreTip}`,
        `- **Spray Safety (EN):** ${countyBloomAlert.sprayDirectiveEn}`,
        `- **Tahadhari ya Dawa (SW):** ${countyBloomAlert.sprayDirectiveSw}`,
      ]
    : [];

  const markdownReport = [
    `## CEBA AI Daily Apiary Brief — ${today}`,
    `> **Severity:** ${severity.toUpperCase()} — ${apiaryLabel} (${userHives.length} hives, ${activeHives} active)`,
    "",
    "| Metric | Today's Status |",
    "|---|---|",
    `| Apiary | ${apiaryLabel} (${userApiaries.length} total) |`,
    `| Managed Hives | ${userHives.length} (${activeHives} active) |`,
    `| Logged Harvests | ${totalHarvestKg.toFixed(1)} kg (${userHarvests.length} batches) |`,
    `| Ambient Temp | ${weather?.tempC != null ? `${weather.tempC}°C (Range ${weather.minC ?? "—"}°–${weather.maxC ?? "—"}°C)` : "Not configured"} |`,
    `| Wind Speed | ${weather?.windKmh != null ? `${weather.windKmh} km/h (Peak ${weather.maxWindKmh ?? "—"} km/h)` : "Not configured"} |`,
    `| Humidity / Rain | ${weather?.humidityPct != null ? `${weather.humidityPct}% RH · ${weather.rainMm ?? 0} mm rain` : "Not configured"} |`,
    `| Flight Window | ${weather?.flightStatus || "Awaiting coordinates"} |`,
    ...bloomSection,
    "",
    `### Today's Field Directives for ${greetingName}`,
    ...directives.map((d, i) => `${i + 1}. ${d}`),
  ].join("\n");

  const notification: CebaNotification = {
    id: `ceba-brief-${today}-${Date.now()}`,
    userId,
    title: weather
      ? `Daily Brief · ${apiaryLabel} (${weather.tempC ?? "—"}°C, ${weather.windKmh ?? "—"} km/h)`
      : `Daily Apiary Brief · ${apiaryCountLabel}, ${hiveCountLabel}`,
    summary: weatherLine,
    markdownReport,
    directives,
    severity,
    category: weather ? "weather-wind" : "daily-briefing",
    apiaryName: apiaryLabel,
    apiaryCount: userApiaries.length,
    hiveCount: userHives.length,
    weather,
    created_at: new Date().toISOString(),
    dateKey: today,
    read: false,
  };

  const existing = getCebaNotifications(userId);
  const newItems: CebaNotification[] = [notification];

  // Also publish a dedicated weekly County Bloom & Spray-Safety Alert notification when matched
  if (countyBloomAlert) {
    const weekKey = `${today.slice(0, 7)}-W${Math.ceil(new Date().getDate() / 7)}`;
    const alreadyHasWeekly = existing.some(
      (n) => n.category === "bloom-spray" && n.dateKey === weekKey && n.apiaryName === countyBloomAlert.county
    );
    if (options.force || !alreadyHasWeekly) {
      newItems.push({
        id: `ceba-bloom-${weekKey}-${Date.now()}`,
        userId,
        title: countyBloomAlert.titleEn,
        summary: `${countyBloomAlert.summaryEn} | SW: ${countyBloomAlert.summarySw}`,
        markdownReport: [
          `## ${countyBloomAlert.titleEn}`,
          `> **Season:** ${countyBloomAlert.seasonLabel}`,
          "",
          `- **Crops:** ${countyBloomAlert.cropsInFocus.join(", ")}`,
          `- **Native Forage:** ${countyBloomAlert.nativeTrees.join(", ")}`,
          `- **Stocking Rate:** ${countyBloomAlert.hivesPerAcreTip}`,
          `- **Spray Safety (EN):** ${countyBloomAlert.sprayDirectiveEn}`,
          `- **Tahadhari ya Dawa (SW):** ${countyBloomAlert.sprayDirectiveSw}`,
        ].join("\n"),
        severity: countyBloomAlert.severity,
        category: "bloom-spray",
        apiaryName: countyBloomAlert.county,
        apiaryCount: userApiaries.length,
        hiveCount: userHives.length,
        created_at: new Date().toISOString(),
        dateKey: weekKey,
        read: false,
      });
    }
  }

  // Replace an earlier auto-brief from the exact same day if non-forced, otherwise prepend
  const nextList = options.force
    ? [...newItems, ...existing]
    : [...newItems, ...existing.filter((n) => n.dateKey !== today || n.category !== notification.category)];

  saveCebaNotifications(userId, nextList);
  try {
    localStorage.setItem(lastRunKey(userId), today);
  } catch {
    // ignore
  }

  return notification;
}
