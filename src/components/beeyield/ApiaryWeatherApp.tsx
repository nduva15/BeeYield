import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplet,
  Leaf,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
  Sun,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  expandWindDirection,
  fetchWeatherByQuery,
  fetchWeatherForLocation,
  LiveWeatherData,
  searchWeatherLocations,
  SUPPORTED_AGRI_CROPS,
  type WeatherLocationOption,
} from "@/services/weatherService";

const SAVED_LOCATIONS_KEY = "beeyield_saved_weather_locations_v1";

const QUICK_LOCATIONS: WeatherLocationOption[] = [
  { id: "ke-nairobi", name: "Nairobi", region: "Nairobi", country: "Kenya", latitude: -1.2921, longitude: 36.8219 },
  { id: "ke-nakuru", name: "Nakuru", region: "Nakuru", country: "Kenya", latitude: -0.3031, longitude: 36.08 },
  { id: "ke-eldoret", name: "Eldoret", region: "Uasin Gishu", country: "Kenya", latitude: 0.5143, longitude: 35.2698 },
  { id: "ke-kisumu", name: "Kisumu", region: "Kisumu", country: "Kenya", latitude: -0.0917, longitude: 34.768 },
  { id: "ke-mombasa", name: "Mombasa", region: "Mombasa", country: "Kenya", latitude: -4.0435, longitude: 39.6682 },
  { id: "ke-nyeri", name: "Nyeri", region: "Nyeri", country: "Kenya", latitude: -0.4167, longitude: 36.95 },
  { id: "tz-arusha", name: "Arusha", region: "Arusha", country: "Tanzania", latitude: -3.3869, longitude: 36.683 },
  { id: "ug-kampala", name: "Kampala", region: "Central Region", country: "Uganda", latitude: 0.3476, longitude: 32.5825 },
];

function loadSavedLocations(): WeatherLocationOption[] {
  try {
    const raw = localStorage.getItem(SAVED_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface ApiaryWeatherAppProps {
  weather: LiveWeatherData | null;
  latitude?: number;
  longitude?: number;
  locationTitle?: string;
  locationSubtitle?: string;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onSyncGps?: () => void;
  isSyncingGps?: boolean;
  syncedGps?: boolean;
  selectedCrop?: string;
  onCropChange?: (crop: string) => void;
  headerRightExtra?: React.ReactNode;
  allowCitySearch?: boolean;
  compact?: boolean;
  className?: string;
}

function getUvLabel(uv?: number | null): string {
  if (uv === undefined || uv === null) return "N/A";
  if (uv < 3) return "Weak";
  if (uv < 6) return "Moderate";
  if (uv < 8) return "High";
  if (uv < 11) return "Very High";
  return "Extreme";
}

function renderConditionGlyph(code: number, isDay: boolean = true, sizeClass = "w-5 h-5") {
  if (!isDay && (code === 0 || code === 1)) {
    return <Moon className={cn(sizeClass, "text-amber-300 fill-amber-300")} />;
  }
  switch (code) {
    case 0:
    case 1:
      return <Sun className={cn(sizeClass, "text-amber-400 fill-amber-400")} />;
    case 2:
      return <CloudSun className={cn(sizeClass, "text-amber-300")} />;
    case 3:
      return <Cloud className={cn(sizeClass, "text-slate-200 fill-slate-200/80")} />;
    case 45:
    case 48:
      return <CloudFog className={cn(sizeClass, "text-slate-200")} />;
    case 51:
    case 53:
    case 55:
      return <CloudDrizzle className={cn(sizeClass, "text-sky-300")} />;
    case 61:
    case 63:
    case 65:
    case 80:
    case 81:
    case 82:
      return <CloudRain className={cn(sizeClass, "text-sky-300")} />;
    case 95:
    case 96:
    case 99:
      return <CloudLightning className={cn(sizeClass, "text-amber-300")} />;
    default:
      return <CloudSun className={cn(sizeClass, "text-amber-300")} />;
  }
}

/**
 * Parse "HH:MM" into minutes since midnight
 */
function parseMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const parts = hhmm.split(":").map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  return parts[0] * 60 + parts[1];
}

export const ApiaryWeatherApp: React.FC<ApiaryWeatherAppProps> = ({
  weather: propWeather,
  locationTitle,
  locationSubtitle,
  isLoading = false,
  error = null,
  onRefresh,
  onSyncGps,
  isSyncingGps = false,
  syncedGps = false,
  selectedCrop = "none",
  onCropChange,
  headerRightExtra,
  allowCitySearch = true,
  compact = false,
  className,
}) => {
  const [expandedForecast, setExpandedForecast] = useState(false);
  const [expandedAqi, setExpandedAqi] = useState(false);
  const [showAgriDetails, setShowAgriDetails] = useState(true);
  const [showSearch, setShowSearch] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [searchSuggestions, setSearchSuggestions] = useState<WeatherLocationOption[]>([]);
  const [searchingSuggestions, setSearchingSuggestions] = useState(false);
  const [savedLocations, setSavedLocations] = useState<WeatherLocationOption[]>(() => loadSavedLocations());
  const [activeCustomLocation, setActiveCustomLocation] = useState<WeatherLocationOption | null>(null);
  const [customWeather, setCustomWeather] = useState<LiveWeatherData | null>(null);
  const [customSearching, setCustomSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const weather = customWeather || propWeather;
  const effectiveLoading = isLoading || customSearching;

  const persistSavedLocations = (next: WeatherLocationOption[]) => {
    setSavedLocations(next);
    try {
      localStorage.setItem(SAVED_LOCATIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const selectLocation = async (loc: WeatherLocationOption, saveToPinned = true) => {
    setCustomSearching(true);
    setSearchError(null);
    setActiveCustomLocation(loc);
    try {
      const data = await fetchWeatherForLocation(loc, { forceRefresh: false, days: 7, crop: selectedCrop });
      setCustomWeather(data);
      setShowSearch(false);
      setSearchInput("");
      setSearchSuggestions([]);
      if (saveToPinned) {
        const exists = savedLocations.some(
          (s) => s.id === loc.id || (Math.abs(s.latitude - loc.latitude) < 0.01 && Math.abs(s.longitude - loc.longitude) < 0.01)
        );
        if (!exists) {
          persistSavedLocations([loc, ...savedLocations].slice(0, 8));
        }
      }
    } catch (err: any) {
      setSearchError(err?.message || "Could not load weather for location");
    } finally {
      setCustomSearching(false);
    }
  };

  const removeSavedLocation = (id: string) => {
    const next = savedLocations.filter((l) => l.id !== id);
    persistSavedLocations(next);
    if (activeCustomLocation?.id === id) {
      setActiveCustomLocation(null);
      setCustomWeather(null);
    }
  };

  // Debounced live autocomplete for any city/town worldwide
  useEffect(() => {
    if (!showSearch) return;
    const q = searchInput.trim();
    if (q.length < 2 || /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(q)) {
      setSearchSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingSuggestions(true);
      try {
        const hits = await searchWeatherLocations(q, 6);
        if (!cancelled) setSearchSuggestions(hits);
      } catch {
        if (!cancelled) setSearchSuggestions([]);
      } finally {
        if (!cancelled) setSearchingSuggestions(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput, showSearch]);

  // Re-fetch active custom location if crop profile changes
  useEffect(() => {
    if (!activeCustomLocation) return;
    let cancelled = false;
    fetchWeatherForLocation(activeCustomLocation, { forceRefresh: false, days: 7, crop: selectedCrop })
      .then((data) => {
        if (!cancelled) setCustomWeather(data);
      })
      .catch(() => {
        // keep last valid snapshot
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCrop, activeCustomLocation]);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    if (searchSuggestions.length > 0) {
      await selectLocation(searchSuggestions[0], true);
      return;
    }
    setCustomSearching(true);
    setSearchError(null);
    try {
      const data = await fetchWeatherByQuery(q, { forceRefresh: true, days: 7, crop: selectedCrop });
      setCustomWeather(data);
      setShowSearch(false);
    } catch (err: any) {
      setSearchError(err?.message || "Could not find location");
    } finally {
      setCustomSearching(false);
    }
  };

  const handleRefreshClick = async () => {
    if (activeCustomLocation) {
      setCustomSearching(true);
      setSearchError(null);
      try {
        const data = await fetchWeatherForLocation(activeCustomLocation, {
          forceRefresh: true,
          days: 7,
          crop: selectedCrop,
        });
        setCustomWeather(data);
      } catch (err: any) {
        setSearchError(err?.message || "Could not refresh weather");
      } finally {
        setCustomSearching(false);
      }
      return;
    }
    onRefresh?.();
  };

  const displayTitle =
    customWeather?.locationName ||
    locationTitle ||
    weather?.locationName ||
    "Apiary Weather";

  const displaySubtitle =
    customWeather
      ? [customWeather.region, customWeather.country].filter(Boolean).join(", ")
      : locationSubtitle ||
        [weather?.region, weather?.country].filter(Boolean).join(", ");

  // Compute global min/max across daily forecast for accurate range bars
  const { globalMin, globalMax } = useMemo(() => {
    const days = weather?.daily || [];
    if (days.length === 0) return { globalMin: 15, globalMax: 35 };
    const mins = days.map((d) => d.min);
    const maxs = days.map((d) => d.max);
    return {
      globalMin: Math.min(...mins) - 1,
      globalMax: Math.max(...maxs) + 1,
    };
  }, [weather?.daily]);

  // Build 24-hour curve items with an inserted Sunset marker when sunset falls within the sequence
  const hourlyPlot = useMemo(() => {
    const raw = (weather?.hourly || []).slice(0, 12);
    if (raw.length === 0) return [];
    const sunsetStr = weather?.sunset;
    const sunsetMins = parseMinutes(sunsetStr);

    type PlotItem = {
      key: string;
      label: string;
      topLabel: string;
      temp: number;
      code: number;
      isDay: boolean;
      windKph: number;
      isNow?: boolean;
      isSunset?: boolean;
      spray?: string;
    };

    const items: PlotItem[] = [];
    let sunsetInserted = false;

    raw.forEach((h, idx) => {
      const hMins = parseMinutes(h.time);
      const nextH = raw[idx + 1];
      const nextMins = nextH ? parseMinutes(nextH.time) : null;

      items.push({
        key: `${h.time}-${idx}`,
        label: idx === 0 ? "Now" : h.time,
        topLabel: `${h.temp}°`,
        temp: h.temp,
        code: h.code,
        isDay: h.isDay ?? true,
        windKph: h.windKph ?? weather?.currentWind ?? 0,
        isNow: idx === 0,
        spray: h.spray,
      });

      if (
        !sunsetInserted &&
        sunsetStr &&
        sunsetMins !== null &&
        hMins !== null &&
        nextMins !== null &&
        sunsetMins > hMins &&
        sunsetMins < nextMins
      ) {
        sunsetInserted = true;
        items.push({
          key: `sunset-${sunsetStr}`,
          label: sunsetStr,
          topLabel: "Sunset",
          temp: Math.round((h.temp + nextH.temp) / 2),
          code: 0,
          isDay: false,
          windKph: h.windKph ?? weather?.currentWind ?? 0,
          isSunset: true,
        });
      }
    });

    return items;
  }, [weather]);

  // SVG smooth spline path for 24-hour temperature curve
  const hourlyCurve = useMemo(() => {
    const count = hourlyPlot.length;
    if (count === 0) return { width: 600, points: [] as { x: number; y: number }[], path: "" };
    const colWidth = 76;
    const width = Math.max(420, count * colWidth);
    const temps = hourlyPlot.map((p) => p.temp);
    const minT = Math.min(...temps);
    const maxT = Math.max(...temps);
    const span = Math.max(4, maxT - minT);

    const points = hourlyPlot.map((p, idx) => {
      const x = idx * colWidth + colWidth / 2;
      const norm = (p.temp - minT) / span;
      const y = 44 - norm * 24; // y between 20 and 44
      return { x, y };
    });

    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    return { width, colWidth, points, path: d };
  }, [hourlyPlot]);

  // Compute gauge parameters (never fabricate numbers when live telemetry is unavailable)
  const uvVal = weather?.uvIndex ?? null;
  const uvNorm = uvVal !== null ? Math.max(0, Math.min(1, uvVal / 11)) : 0;
  const humidityVal = weather?.currentHumidity ?? null;
  const feelsLikeVal = weather?.feelsLikeC ?? weather?.currentTemp ?? null;
  const feelsNorm = feelsLikeVal !== null ? Math.max(0, Math.min(1, (feelsLikeVal - 5) / 40)) : 0.5;
  const windSpeedVal = weather?.currentWind ?? null;
  const windDeg = weather?.windDegree ?? 0;
  const windCardinal = weather?.windDir ? expandWindDirection(weather.windDir) : "Wind";
  const pressureAtm =
    weather?.pressureAtm ??
    (weather?.currentPressureHpa ? Number((weather.currentPressureHpa / 1013.25).toFixed(2)) : null);
  const pressureNorm =
    weather?.currentPressureHpa !== undefined
      ? Math.max(0.08, Math.min(0.95, (weather.currentPressureHpa - 960) / 80))
      : 0.5;

  // Sun progress between sunrise and sunset using the apiary's own localtime when available
  const sunProgress = useMemo(() => {
    const sr = parseMinutes(weather?.sunrise);
    const ss = parseMinutes(weather?.sunset);
    if (sr === null || ss === null) return 0.5;
    let cur: number | null = null;
    if (weather?.localtime && weather.localtime.includes(" ")) {
      cur = parseMinutes(weather.localtime.split(" ")[1]);
    }
    if (cur === null) {
      const now = new Date();
      cur = now.getHours() * 60 + now.getMinutes();
    }
    if (cur <= sr) return 0.05;
    if (cur >= ss) return 0.95;
    return Math.max(0.05, Math.min(0.95, (cur - sr) / Math.max(1, ss - sr)));
  }, [weather?.sunrise, weather?.sunset, weather?.localtime]);

  const visibleDays = expandedForecast ? (weather?.daily || []) : (weather?.daily || []).slice(0, 3);
  const aqi = weather?.airQuality;
  const agri = weather?.agriculture;

  // Bee foraging status badge
  const beeFlightStatus = useMemo(() => {
    if (!weather) return { label: "Awaiting Data", tone: "bg-muted text-muted-foreground border-border" };
    if (weather.currentTemp >= 14 && weather.currentTemp <= 36 && weather.currentWind < 28 && (weather.currentPrecipMm ?? 0) < 0.5) {
      return {
        label: "Optimal Bee Flight",
        tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
      };
    }
    if ((weather.currentPrecipMm ?? 0) >= 0.5 || weather.currentWind >= 28) {
      return {
        label: "Restricted Flight",
        tone: "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30",
      };
    }
    return {
      label: "Moderate Flight",
      tone: "bg-stone-500/10 text-stone-700 dark:text-stone-300 border-stone-500/25",
    };
  }, [weather]);

  // Helper for SVG arc path (240° sweep)
  const describeArc = (cx: number, cy: number, r: number, startAngle: number, endAngle: number) => {
    const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad(endAngle));
    const y1 = cy + r * Math.sin(rad(endAngle));
    const x2 = cx + r * Math.cos(rad(startAngle));
    const y2 = cy + r * Math.sin(rad(startAngle));
    const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
    return `M ${x2} ${y2} A ${r} ${r} 0 ${largeArc} 1 ${x1} ${y1}`;
  };

  // UV indicator dot coordinates along the 240° arc (-120° to +120°)
  const uvAngleRad = (((-120 + uvNorm * 240) - 90) * Math.PI) / 180;
  const uvDotX = 36 + 26 * Math.cos(uvAngleRad);
  const uvDotY = 38 + 26 * Math.sin(uvAngleRad);

  // Real feel needle angle (-120° to +120°)
  const feelsAngle = -120 + feelsNorm * 240;

  // Sun dot along quadratic curve M 8 44 Q 42 4, 76 44
  const sunT = sunProgress;
  const sunDotX = (1 - sunT) * (1 - sunT) * 8 + 2 * (1 - sunT) * sunT * 42 + sunT * sunT * 76;
  const sunDotY = (1 - sunT) * (1 - sunT) * 44 + 2 * (1 - sunT) * sunT * 4 + sunT * sunT * 44;

  return (
    <div
      className={cn(
        "rounded-3xl bg-card text-foreground shadow-sm border border-border overflow-hidden relative",
        className
      )}
    >
      {/* Subtle warm honey ambient tint */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/8 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/6 blur-3xl" />

      <div className={cn("relative z-10 space-y-3.5", compact ? "p-4" : "p-4 sm:p-5")}>
        {/* ─── Top Bar (Location + Controls) ─── */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground truncate">
                {displayTitle}
              </h3>
              {customWeather && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomWeather(null);
                    setActiveCustomLocation(null);
                    setSearchInput("");
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-muted hover:bg-muted/80 border border-border px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                  title="Return to apiary weather"
                >
                  Apiary <X className="w-3 h-3" />
                </button>
              )}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  beeFlightStatus.tone
                )}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                {beeFlightStatus.label}
              </span>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5 truncate">
              <MapPin className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate">{displaySubtitle || "Open-Meteo Live Telemetry"}</span>
              {weather?.elevationM !== undefined && (
                <span className="text-muted-foreground/80 text-[11px] shrink-0">
                  · {weather.elevationM}m asl
                </span>
              )}
              {weather?.lastUpdated && (
                <span className="text-muted-foreground/75 font-mono text-[11px] shrink-0">
                  · {weather.lastUpdated}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {headerRightExtra}
            {onSyncGps && (
              <button
                type="button"
                onClick={onSyncGps}
                disabled={isSyncingGps}
                className={cn(
                  "h-8 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                  syncedGps
                    ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
                    : "bg-background border-border text-foreground hover:bg-muted/60"
                )}
                title="Sync live GPS location"
              >
                <MapPin className={cn("w-3.5 h-3.5", isSyncingGps && "animate-pulse")} />
                <span className="hidden sm:inline">{isSyncingGps ? "Locating..." : syncedGps ? "GPS" : "Sync GPS"}</span>
              </button>
            )}
            {allowCitySearch && (
              <button
                type="button"
                onClick={() => setShowSearch((v) => !v)}
                className={cn(
                  "h-8 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                  showSearch
                    ? "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-400"
                    : "bg-background hover:bg-muted/60 border-border text-foreground"
                )}
                title="Search any city, town, or coordinates worldwide"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Locations</span>
              </button>
            )}
            {(onRefresh || activeCustomLocation) && (
              <button
                type="button"
                onClick={handleRefreshClick}
                disabled={effectiveLoading}
                className="w-8 h-8 rounded-full bg-background hover:bg-muted/60 border border-border text-foreground flex items-center justify-center transition-colors cursor-pointer"
                title="Refresh weather"
              >
                <RefreshCw className={cn("w-3.5 h-3.5", effectiveLoading && "animate-spin")} />
              </button>
            )}
          </div>
        </div>

        {/* Multi-Location Switcher Strip (Apiary + Pinned Locations + Quick Add) */}
        {allowCitySearch && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1">
            <button
              type="button"
              onClick={() => {
                setActiveCustomLocation(null);
                setCustomWeather(null);
                setSearchError(null);
              }}
              className={cn(
                "shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer",
                !customWeather
                  ? "bg-[#1B9157] text-white border-[#1B9157]"
                  : "bg-muted/50 text-foreground border-border hover:bg-muted"
              )}
            >
              <MapPin className="w-3 h-3" />
              {locationTitle || "My Apiary"}
            </button>

            {savedLocations.map((loc) => {
              const isSelected = activeCustomLocation?.id === loc.id;
              return (
                <div
                  key={loc.id}
                  className={cn(
                    "shrink-0 inline-flex items-center rounded-full border text-[11px] font-semibold transition-colors",
                    isSelected
                      ? "bg-[#1B9157] text-white border-[#1B9157]"
                      : "bg-muted/50 text-foreground border-border hover:bg-muted"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectLocation(loc, false)}
                    className="pl-2.5 pr-1.5 py-1 cursor-pointer"
                  >
                    {loc.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSavedLocation(loc.id)}
                    aria-label={`Remove ${loc.name}`}
                    className="pr-2 pl-0.5 py-1 opacity-65 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium bg-background hover:bg-muted/60 border border-dashed border-border text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add location
            </button>
          </div>
        )}

        {/* Worldwide City / Coordinates Search & Autocomplete Drawer */}
        {showSearch && (
          <div className="bg-muted/40 border border-border rounded-2xl p-2.5 space-y-2.5">
            <form onSubmit={handleCitySearch} className="flex items-center gap-2">
              <Search className="w-4 h-4 text-muted-foreground ml-1 shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search any city, town, or lat,lon worldwide (e.g. Nairobi, Meru, Arusha, London)..."
                className="flex-1 bg-transparent text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={customSearching}
                className="px-3 py-1.5 rounded-xl bg-[#1B9157] hover:bg-[#157a48] text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {customSearching ? "Loading..." : "Go"}
              </button>
            </form>

            {searchingSuggestions && (
              <p className="text-[11px] text-muted-foreground px-1">Searching Open-Meteo global locations...</p>
            )}

            {searchSuggestions.length > 0 && (
              <div className="divide-y divide-border rounded-xl bg-card border border-border overflow-hidden">
                {searchSuggestions.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => selectLocation(hit, true)}
                    className="w-full px-3 py-2 text-left hover:bg-muted/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{hit.name}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {[hit.region, hit.country].filter(Boolean).join(", ")}
                        {hit.elevation !== undefined ? ` · ${hit.elevation}m asl` : ""}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                      {hit.latitude.toFixed(2)}°, {hit.longitude.toFixed(2)}°
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground px-1">Quick locations</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_LOCATIONS.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => selectLocation(loc, true)}
                    className="rounded-full bg-card hover:bg-muted border border-border px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                  >
                    {loc.name}, {loc.country}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {searchError && <p className="text-xs text-rose-600 dark:text-rose-400 px-1">{searchError}</p>}
        {error && !weather && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs text-rose-700 dark:text-rose-300 leading-snug">{error}</p>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="shrink-0 px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Hero Temp Strip */}
        <div className="flex items-end justify-between gap-4 px-1 py-1">
          <div className="flex items-center gap-3.5">
            <div className="text-5xl sm:text-6xl font-light tracking-tighter tabular-nums leading-none text-foreground">
              {weather?.currentTemp !== undefined ? `${weather.currentTemp}°` : "--°"}
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm sm:text-base font-semibold text-foreground">
                {weather ? renderConditionGlyph(weather.weatherCode, weather.isDay ?? true, "w-4 h-4") : null}
                <span>{weather?.conditionText || (isLoading ? "Loading live weather..." : error ? "Weather unavailable" : "Awaiting live data")}</span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {weather?.todayMin ?? "--"}° / {weather?.todayMax ?? "--"}° · Real feel {feelsLikeVal !== null ? `${feelsLikeVal}°` : "--°"}
              </p>
            </div>
          </div>

          {onCropChange && (
            <div className="flex items-center gap-1.5 bg-muted/50 border border-border rounded-full px-2.5 py-1">
              <Sprout className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <select
                value={selectedCrop}
                onChange={(e) => onCropChange(e.target.value)}
                aria-label="Agriculture crop profile"
                className="bg-transparent text-xs font-medium text-foreground focus:outline-none cursor-pointer"
              >
                {SUPPORTED_AGRI_CROPS.map((c) => (
                  <option key={c.id} value={c.id} className="text-neutral-900 bg-white">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* ─── Card 1: 7-Day Forecast ─── */}
        <div className="rounded-2xl bg-muted/30 border border-border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-muted-foreground">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>7-day forecast</span>
            </div>
            <button
              type="button"
              onClick={() => setExpandedForecast((v) => !v)}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              {expandedForecast ? "Less details" : "Full daily data"}
              <ChevronRight className={cn("w-3.5 h-3.5 transition-transform", expandedForecast && "rotate-90")} />
            </button>
          </div>

          <div className="divide-y divide-border/70">
            {visibleDays.map((dayItem, idx) => {
              const span = Math.max(1, globalMax - globalMin);
              const leftPct = Math.max(0, Math.min(85, ((dayItem.min - globalMin) / span) * 100));
              const widthPct = Math.max(12, Math.min(100 - leftPct, ((dayItem.max - dayItem.min) / span) * 100));
              const curTemp = weather?.currentTemp;
              const curDotPct =
                idx === 0 && curTemp !== undefined
                  ? Math.max(0, Math.min(100, ((curTemp - dayItem.min) / Math.max(1, dayItem.max - dayItem.min)) * 100))
                  : null;

              return (
                <div key={`${dayItem.day}-${idx}`} className="py-2.5 first:pt-1 last:pb-1 space-y-1.5">
                  <div className="grid grid-cols-12 items-center gap-2 text-sm">
                    <span className="col-span-4 font-medium text-foreground truncate">{dayItem.day}</span>
                    <div className="col-span-2 flex justify-center">
                      {renderConditionGlyph(dayItem.code, true, "w-5 h-5")}
                    </div>
                    <span className="col-span-2 text-right text-muted-foreground font-medium tabular-nums">
                      {dayItem.min}°
                    </span>
                    <div className="col-span-2 px-1">
                      <div className="h-1.5 w-full rounded-full bg-muted relative overflow-visible">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 relative"
                          style={{ marginLeft: `${leftPct}%`, width: `${widthPct}%` }}
                        >
                          {curDotPct !== null && (
                            <span
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-card shadow border-2 border-amber-500"
                              style={{ left: `${curDotPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="col-span-2 text-right font-semibold text-foreground tabular-nums">
                      {dayItem.max}°
                    </span>
                  </div>

                  {expandedForecast && (
                    <div className="mt-1.5 rounded-xl bg-card border border-border/80 p-2.5 space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {dayItem.conditionText || "Forecast"}{dayItem.date ? ` · ${dayItem.date}` : ""}
                        </span>
                        {dayItem.apparentMin !== undefined && dayItem.apparentMax !== undefined && (
                          <span className="tabular-nums">
                            Feels {dayItem.apparentMin}° / {dayItem.apparentMax}°
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="rounded-lg bg-muted/40 px-2 py-1.5">
                          <p className="text-[10px] text-muted-foreground">Rain &amp; Prob</p>
                          <p className="font-semibold text-foreground tabular-nums">
                            {dayItem.rainMm !== undefined ? `${dayItem.rainMm} mm` : "--"}
                            {dayItem.chanceOfRain !== undefined ? ` · ${dayItem.chanceOfRain}%` : ""}
                          </p>
                          {dayItem.precipitationHours !== undefined && (
                            <p className="text-[10px] text-muted-foreground tabular-nums">
                              {dayItem.precipitationHours}h wet
                            </p>
                          )}
                        </div>

                        <div className="rounded-lg bg-muted/40 px-2 py-1.5">
                          <p className="text-[10px] text-muted-foreground">Wind &amp; Gusts</p>
                          <p className="font-semibold text-foreground tabular-nums">
                            {dayItem.maxWindKph !== undefined ? `${dayItem.maxWindKph} km/h` : "--"}
                            {dayItem.dominantWindDir ? ` ${dayItem.dominantWindDir}` : ""}
                          </p>
                          {dayItem.maxGustKph !== undefined && (
                            <p className="text-[10px] text-muted-foreground tabular-nums">
                              Gusts {dayItem.maxGustKph} km/h
                            </p>
                          )}
                        </div>

                        <div className="rounded-lg bg-muted/40 px-2 py-1.5">
                          <p className="text-[10px] text-muted-foreground">Sun &amp; UV</p>
                          <p className="font-semibold text-foreground tabular-nums">
                            UV {dayItem.uv !== undefined ? dayItem.uv : "--"}
                            {dayItem.sunshineHours !== undefined ? ` · ${dayItem.sunshineHours}h sun` : ""}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {dayItem.sunrise || "--:--"} – {dayItem.sunset || "--:--"}
                            {dayItem.daylightHours !== undefined ? ` (${dayItem.daylightHours}h)` : ""}
                          </p>
                        </div>

                        <div className="rounded-lg bg-muted/40 px-2 py-1.5">
                          <p className="text-[10px] text-muted-foreground">ET₀ · GDD · Solar</p>
                          <p className="font-semibold text-foreground tabular-nums">
                            {dayItem.et0Mm !== undefined ? `${dayItem.et0Mm} mm` : "--"}
                            {dayItem.gdd !== undefined ? ` · ${dayItem.gdd.toFixed(1)} GDD` : ""}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {dayItem.waterBalanceMm !== undefined
                              ? `Bal ${dayItem.waterBalanceMm > 0 ? "+" : ""}${dayItem.waterBalanceMm} mm`
                              : ""}
                            {dayItem.shortwaveRadiationMj !== undefined
                              ? `${dayItem.waterBalanceMm !== undefined ? " · " : ""}${dayItem.shortwaveRadiationMj} MJ/m²`
                              : ""}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setExpandedForecast((v) => !v)}
            className="w-full py-2 rounded-xl bg-background hover:bg-muted border border-border text-xs sm:text-sm font-semibold text-foreground transition-colors cursor-pointer"
          >
            {expandedForecast ? "Collapse 7-day forecast" : "Expand full 7-day forecast"}
          </button>
        </div>

        {/* ─── Card 2: 24-Hour Forecast with Curved Temperature Spline ─── */}
        <div className="rounded-2xl bg-muted/30 border border-border p-4 space-y-2">
          <p className="text-xs sm:text-sm font-medium text-muted-foreground">24-hour forecast</p>

          {hourlyPlot.length > 0 ? (
            <div className="overflow-x-auto no-scrollbar pb-1 touch-pan-x -mx-1 px-1">
              <div style={{ width: `${hourlyCurve.width}px` }} className="relative">
                {/* Top Temperature / Sunset Labels */}
                <div className="grid" style={{ gridTemplateColumns: `repeat(${hourlyPlot.length}, 1fr)` }}>
                  {hourlyPlot.map((item) => (
                    <div key={`lbl-${item.key}`} className="text-center">
                      <span
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          item.isSunset ? "text-amber-600 dark:text-amber-400 text-xs font-semibold" : "text-foreground"
                        )}
                      >
                        {item.topLabel}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Smooth Honey-Amber Spline SVG */}
                <svg
                  viewBox={`0 0 ${hourlyCurve.width} 58`}
                  className="w-full h-14 overflow-visible"
                  aria-label="24-hour temperature curve"
                >
                  <defs>
                    <linearGradient id="tempCurveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#F59E0B" />
                      <stop offset="50%" stopColor="#D97706" />
                      <stop offset="100%" stopColor="#EA580C" />
                    </linearGradient>
                  </defs>
                  {hourlyCurve.path && (
                    <path
                      d={hourlyCurve.path}
                      fill="none"
                      stroke="url(#tempCurveGrad)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  )}
                  {hourlyCurve.points[0] && (
                    <>
                      <line
                        x1={hourlyCurve.points[0].x}
                        y1={hourlyCurve.points[0].y + 5}
                        x2={hourlyCurve.points[0].x}
                        y2={58}
                        stroke="currentColor"
                        strokeOpacity="0.25"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                      <circle
                        cx={hourlyCurve.points[0].x}
                        cy={hourlyCurve.points[0].y}
                        r="4.2"
                        fill="#FFFFFF"
                        stroke="#D97706"
                        strokeWidth="1.8"
                      />
                    </>
                  )}
                </svg>

                {/* Icons, Wind Speeds, Time Labels */}
                <div className="grid gap-y-1.5" style={{ gridTemplateColumns: `repeat(${hourlyPlot.length}, 1fr)` }}>
                  {hourlyPlot.map((item) => (
                    <div key={`meta-${item.key}`} className="flex flex-col items-center gap-1 text-center">
                      <div className="h-6 flex items-center justify-center">
                        {renderConditionGlyph(item.code, item.isDay, "w-5 h-5")}
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                        {item.windKph.toFixed(1)}km/h
                      </span>
                      <span className="text-xs font-medium text-foreground whitespace-nowrap">
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Sync coordinates to load the 24-hour temperature curve.
            </p>
          )}
        </div>

        {/* ─── Card 3: 2x3 Visual Metric Gauge Grid ─── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {/* 1. UV Gauge */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">UV</p>
              <p className="text-xl font-semibold text-foreground mt-0.5">{getUvLabel(uvVal)}</p>
            </div>
            <div className="flex justify-end">
              <svg viewBox="0 0 72 68" className="w-16 h-16">
                <defs>
                  <linearGradient id="uvArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="35%" stopColor="#F59E0B" />
                    <stop offset="68%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#9333EA" />
                  </linearGradient>
                </defs>
                <path
                  d={describeArc(36, 38, 26, -120, 120)}
                  fill="none"
                  stroke="url(#uvArcGrad)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <circle cx={uvDotX} cy={uvDotY} r="4" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
                <text x="36" y="44" textAnchor="middle" fill="currentColor" fontSize="17" fontWeight="600">
                  {uvVal !== null ? Math.round(uvVal) : "--"}
                </text>
              </svg>
            </div>
          </div>

          {/* 2. Humidity Gauge */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Humidity</p>
              <p className="text-2xl font-semibold text-foreground mt-0.5 tabular-nums">
                {humidityVal !== null ? `${humidityVal}%` : "--%"}
              </p>
            </div>
            <div className="flex justify-end">
              <svg viewBox="0 0 72 68" className="w-16 h-16">
                <path
                  d={describeArc(36, 38, 25, -135, 135)}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.14"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <path
                  d={describeArc(36, 38, 25, -135, -135 + Math.max(8, ((humidityVal ?? 0) / 100) * 270))}
                  fill="none"
                  stroke="#1B9157"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <g transform="translate(28, 29)">
                  <Droplet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 fill-emerald-600/20" />
                </g>
              </svg>
            </div>
          </div>

          {/* 3. Real Feel Gauge */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Real feel</p>
              <p className="text-2xl font-semibold text-foreground mt-0.5 tabular-nums">
                {feelsLikeVal !== null ? `${feelsLikeVal}°` : "--°"}
              </p>
            </div>
            <div className="flex justify-end">
              <svg viewBox="0 0 72 68" className="w-16 h-16">
                <path d={describeArc(36, 38, 25, -125, -35)} fill="none" stroke="#10B981" strokeWidth="4.5" strokeLinecap="round" />
                <path d={describeArc(36, 38, 25, -25, 35)} fill="none" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
                <path d={describeArc(36, 38, 25, 45, 125)} fill="none" stroke="#EA580C" strokeWidth="4.5" strokeLinecap="round" />
                <g transform={`rotate(${feelsAngle} 36 38)`}>
                  <line x1="36" y1="38" x2="36" y2="17" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </g>
                <circle cx="36" cy="38" r="4" fill="#FFFFFF" stroke="currentColor" strokeWidth="2" />
              </svg>
            </div>
          </div>

          {/* 4. Wind Compass */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{windCardinal}</p>
              <p className="text-2xl font-semibold text-foreground mt-0.5 tabular-nums">
                {windSpeedVal !== null ? windSpeedVal.toFixed(1) : "--"}
              </p>
              {weather?.gustKph !== undefined && (
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  Gusts {weather.gustKph.toFixed(1)} km/h
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <svg viewBox="0 0 76 76" className="w-16 h-16">
                <circle cx="38" cy="38" r="30" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" strokeDasharray="2 3" />
                <text x="38" y="16" textAnchor="middle" fill="currentColor" fillOpacity="0.8" fontSize="8" fontWeight="700">N</text>
                <text x="38" y="65" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="8" fontWeight="600">S</text>
                <text x="14" y="41" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="8" fontWeight="600">W</text>
                <text x="62" y="41" textAnchor="middle" fill="currentColor" fillOpacity="0.65" fontSize="8" fontWeight="600">E</text>
                <g transform={`rotate(${windDeg} 38 38)`}>
                  <line x1="38" y1="54" x2="38" y2="20" stroke="#D97706" strokeWidth="2" />
                  <polygon points="38,16 34,24 42,24" fill="#D97706" />
                </g>
                <circle cx="38" cy="38" r="12" fill="#D97706" />
                <text x="38" y="41" textAnchor="middle" fill="#FFFFFF" fontSize="7.5" fontWeight="700">km/h</text>
              </svg>
            </div>
          </div>

          {/* 5. Sunset / Sunrise Arc */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Sunset</p>
              <p className="text-2xl font-semibold text-foreground mt-0.5 tabular-nums">
                {weather?.sunset || "--:--"}
              </p>
            </div>
            <div className="flex flex-col items-end">
              <svg viewBox="0 0 84 56" className="w-20 h-14">
                <line x1="6" y1="42" x2="78" y2="42" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1" />
                <path
                  d="M 8 44 Q 42 4, 76 44"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx={sunDotX} cy={sunDotY} r="4" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
                <text x="8" y="54" fill="currentColor" fillOpacity="0.7" fontSize="8.5" fontWeight="500">
                  {weather?.sunrise || "--:--"}
                </text>
                <text x="76" y="54" textAnchor="end" fill="currentColor" fillOpacity="0.7" fontSize="8.5" fontWeight="500">
                  {weather?.sunset || "--:--"}
                </text>
              </svg>
            </div>
          </div>

          {/* 6. Pressure Gauge */}
          <div className="rounded-2xl bg-muted/30 border border-border p-4 flex flex-col justify-between min-h-[146px]">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Pressure</p>
              <p className="text-2xl font-semibold text-foreground mt-0.5 tabular-nums">
                {pressureAtm !== null ? pressureAtm.toFixed(2) : "--"}
              </p>
              {weather?.currentPressureHpa !== undefined && (
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {Math.round(weather.currentPressureHpa)} hPa MSL
                  {weather.pressureDelta3hHpa !== undefined
                    ? ` (${weather.pressureDelta3hHpa > 0 ? "+" : ""}${weather.pressureDelta3hHpa})`
                    : ""}
                </p>
              )}
              {weather?.surfacePressureHpa !== undefined && (
                <p className="text-[10px] text-muted-foreground/75 tabular-nums">
                  Surface {Math.round(weather.surfacePressureHpa)} hPa
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <svg viewBox="0 0 72 68" className="w-16 h-16">
                <path
                  d={describeArc(36, 36, 24, -140, 140)}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.14"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d={describeArc(36, 36, 24, -140, -140 + pressureNorm * 280)}
                  fill="none"
                  stroke="#1B9157"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d={
                    weather?.pressureTrend === "rising"
                      ? "M 36 44 L 36 28 M 30 34 L 36 28 L 42 34"
                      : "M 36 28 L 36 44 M 30 38 L 36 44 L 42 38"
                  }
                  fill="none"
                  stroke="#1B9157"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <text x="36" y="61" textAnchor="middle" fill="currentColor" fillOpacity="0.7" fontSize="9.5" fontWeight="600">
                  atm
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* ─── Card 4: Air Quality (AQI) Bar ─── */}
        <div className="rounded-2xl bg-muted/30 border border-border overflow-hidden">
          <button
            type="button"
            onClick={() => setExpandedAqi((v) => !v)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-muted/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-base font-semibold text-foreground tabular-nums">
                AQI {aqi?.aqiValue ?? "--"}
              </span>
              {aqi?.category && (
                <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {aqi.category}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              Full air quality forecast
              <ChevronRight className={cn("w-4 h-4 transition-transform", expandedAqi && "rotate-90")} />
            </span>
          </button>

          {expandedAqi && aqi && (
            <div className="px-4 pb-4 pt-2 border-t border-border grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                { label: "PM2.5", val: `${aqi.pm2_5} µg/m³` },
                { label: "PM10", val: `${aqi.pm10} µg/m³` },
                { label: "O₃", val: `${aqi.o3} µg/m³` },
                { label: "NO₂", val: `${aqi.no2} µg/m³` },
                { label: "CO", val: `${aqi.co} µg/m³` },
                { label: "SO₂", val: `${aqi.so2} µg/m³` },
              ].map((m) => (
                <div key={m.label} className="rounded-xl bg-card border border-border p-2">
                  <p className="text-[10px] font-semibold text-muted-foreground">{m.label}</p>
                  <p className="text-xs font-bold text-foreground mt-0.5 tabular-nums">{m.val}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ─── Card 5: Agriculture & Bee Forage Intelligence ─── */}
        {agri && (
          <div className="rounded-2xl bg-muted/30 border border-border overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAgriDetails((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-foreground">
                  Agriculture &amp; Bee Forage Intelligence
                </span>
                {agri.crop && agri.crop !== "none" && (
                  <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                    {agri.crop}
                  </span>
                )}
              </div>
              <ChevronRight className={cn("w-4 h-4 text-muted-foreground transition-transform", showAgriDetails && "rotate-90")} />
            </button>

            {showAgriDetails && (
              <div className="px-4 pb-4 pt-2 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Wind className="w-3 h-3 text-amber-600 dark:text-amber-400" /> Spray Window
                  </p>
                  <p className="text-sm font-bold text-foreground capitalize">
                    {agri.currentSpray || "Check"} · {agri.sprayGoodHours ?? 0}h good
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {agri.currentSprayReason
                      ? agri.currentSprayReason.replace(/_/g, " ")
                      : `${agri.sprayMarginalHours ?? 0}h marginal`}
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Thermometer className="w-3 h-3 text-amber-600 dark:text-amber-400" /> Growing Degree Days
                  </p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {agri.todayGdd !== undefined ? `${agri.todayGdd.toFixed(1)} GDD` : "--"}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Heat stress: {agri.heatStressHours ?? 0}h
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Droplet className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> ET₀ &amp; Water Balance
                  </p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {agri.et0Mm !== undefined ? `${agri.et0Mm.toFixed(1)} mm` : "--"}
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    Balance: {agri.waterBalanceMm !== undefined ? `${agri.waterBalanceMm > 0 ? "+" : ""}${agri.waterBalanceMm.toFixed(1)} mm` : "--"}
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-rose-500" /> Fungal / Leaf Wet
                  </p>
                  <p className="text-sm font-bold text-foreground capitalize">
                    {agri.diseaseRisk || "Low"} risk
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Leaf wet: {agri.leafWetHours ?? 0}h today
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Card 5b: Atmospheric, Dew Point, VPD & Soil Microclimate ─── */}
        {weather &&
          (weather.dewpointC !== undefined ||
            weather.vpdKpa !== undefined ||
            weather.soil !== undefined ||
            weather.cloudPct !== undefined) && (
            <div className="rounded-2xl bg-muted/30 border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudSun className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-foreground">
                    Atmospheric, Wind &amp; Soil Microclimate
                  </span>
                </div>
                {weather.timezone && (
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {weather.timezone}
                    {weather.daylightHours !== undefined ? ` · ${weather.daylightHours}h daylight` : ""}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground">Dew Point &amp; VPD</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {weather.dewpointC !== undefined ? `${weather.dewpointC}°C` : "--"}
                    {weather.vpdKpa !== undefined ? ` · ${weather.vpdKpa} kPa` : ""}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {weather.vpdKpa === undefined
                      ? "Nectar moisture balance"
                      : weather.vpdKpa < 0.4
                        ? "Humid air (slow drying)"
                        : weather.vpdKpa <= 1.6
                          ? "Ideal nectar & pollen VPD"
                          : "Dry air (fast nectar evap)"}
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground">Wind Gusts &amp; 80m</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {weather.gustKph !== undefined ? `${weather.gustKph} km/h` : "--"}
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    {weather.wind80mKph !== undefined ? `80m canopy: ${weather.wind80mKph} km/h` : "10m gust peak"}
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground">Clouds &amp; Visibility</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {weather.cloudPct !== undefined ? `${weather.cloudPct}%` : "--"}
                    {weather.visKm !== undefined ? ` · ${weather.visKm} km` : ""}
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    {weather.cloudLowPct !== undefined
                      ? `L ${weather.cloudLowPct}% · M ${weather.cloudMidPct ?? 0}% · H ${weather.cloudHighPct ?? 0}%`
                      : "Sky cover"}
                  </p>
                </div>

                <div className="rounded-xl bg-card border border-border p-3 space-y-1">
                  <p className="text-[11px] text-muted-foreground">Soil (0–18 cm)</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {weather.soil?.temp6cmC !== undefined
                      ? `${weather.soil.temp6cmC}°C`
                      : weather.soil?.temp0cmC !== undefined
                        ? `${weather.soil.temp0cmC}°C`
                        : "--"}
                  </p>
                  <p className="text-[10px] text-muted-foreground tabular-nums">
                    {weather.soil?.moisture3to9 !== undefined
                      ? `Moisture ${(weather.soil.moisture3to9 * 100).toFixed(0)}% (3–9cm)`
                      : weather.soil?.moisture0to1 !== undefined
                        ? `Moisture ${(weather.soil.moisture0to1 * 100).toFixed(0)}% (top)`
                        : "Root-zone bloom feed"}
                  </p>
                </div>
              </div>
            </div>
          )}

        {/* Footer Attribution */}
        <div className="rounded-2xl bg-muted/30 border border-border px-3.5 py-2.5 text-[11px] text-muted-foreground leading-relaxed space-y-1">
          <p className="font-semibold text-foreground">
            Open-Meteo{weather?.source ? ` · ${weather.source}` : ""}
          </p>
          <p>
            Forecasts, hourly and daily conditions, air quality and place search come from{" "}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-amber-700 dark:text-amber-400 hover:text-foreground"
            >
              Open-Meteo
            </a>
            , which aggregates data from national weather services including NOAA, DWD, Meteo-France and ECMWF.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ApiaryWeatherApp;
