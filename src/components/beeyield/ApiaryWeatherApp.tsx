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
  Compass,
  Droplet,
  Eye,
  Gauge,
  Leaf,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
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
  { id: "ke-kibwezi", name: "Kibwezi", region: "Makueni", country: "Kenya", latitude: -2.4167, longitude: 37.9667 },
  { id: "ke-nakuru", name: "Nakuru", region: "Nakuru", country: "Kenya", latitude: -0.3031, longitude: 36.08 },
  { id: "ke-eldoret", name: "Eldoret", region: "Uasin Gishu", country: "Kenya", latitude: 0.5143, longitude: 35.2698 },
  { id: "ke-kisumu", name: "Kisumu", region: "Kisumu", country: "Kenya", latitude: -0.0917, longitude: 34.768 },
  { id: "ke-mombasa", name: "Mombasa", region: "Mombasa", country: "Kenya", latitude: -4.0435, longitude: 39.6682 },
  { id: "ke-nyeri", name: "Nyeri", region: "Nyeri", country: "Kenya", latitude: -0.4167, longitude: 36.95 },
  { id: "tz-arusha", name: "Arusha", region: "Arusha", country: "Tanzania", latitude: -3.3869, longitude: 36.683 },
  { id: "ug-kampala", name: "Kampala", region: "Central Region", country: "Uganda", latitude: 0.3476, longitude: 32.5825 },
];

type RadarOverlay = "radar" | "rain" | "wind" | "temp" | "clouds";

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

function getUvBadge(uv?: number | null): { label: string; color: string } {
  if (uv === undefined || uv === null) return { label: "N/A", color: "text-white/50" };
  if (uv < 3) return { label: "LOW", color: "text-emerald-300" };
  if (uv < 6) return { label: "MODERATE", color: "text-amber-300" };
  if (uv < 8) return { label: "HIGH", color: "text-orange-300" };
  if (uv < 11) return { label: "VERY HIGH", color: "text-rose-300" };
  return { label: "EXTREME", color: "text-fuchsia-300" };
}

function getBeaufortLabel(windKph: number | null): string {
  if (windKph === null) return "AWAITING DATA";
  if (windKph < 2) return "CALM";
  if (windKph < 6) return "LIGHT AIR";
  if (windKph < 12) return "LIGHT BREEZE";
  if (windKph < 20) return "GENTLE BREEZE";
  if (windKph < 29) return "MODERATE BREEZE";
  if (windKph < 39) return "FRESH BREEZE";
  return "STRONG WIND";
}

function formatShortDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return "";
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function formatLocalDayTime(localtime?: string): string {
  if (localtime) {
    const [dPart, tPart] = localtime.split(" ");
    if (dPart && tPart) {
      const [y, m, d] = dPart.split("-").map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      if (!Number.isNaN(dt.getTime())) {
        const weekday = dt.toLocaleDateString("en-US", { weekday: "long" });
        return `${weekday} ${tPart.slice(0, 5)}`;
      }
    }
  }
  const now = new Date();
  return `${now.toLocaleDateString("en-US", { weekday: "long" })} ${now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })}`;
}

function renderConditionGlyph(code: number, isDay: boolean = true, sizeClass = "w-5 h-5") {
  if (!isDay && (code === 0 || code === 1)) {
    return <Moon className={cn(sizeClass, "text-amber-200 fill-amber-200")} />;
  }
  switch (code) {
    case 0:
    case 1:
      return <Sun className={cn(sizeClass, "text-amber-300 fill-amber-300")} />;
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

export const ApiaryWeatherApp: React.FC<ApiaryWeatherAppProps> = ({
  weather: propWeather,
  latitude,
  longitude,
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
  const [unit, setUnit] = useState<"C" | "F">("C");
  const [radarOverlay, setRadarOverlay] = useState<RadarOverlay>("radar");
  const [showAgriDetails, setShowAgriDetails] = useState(!compact);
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

  const fmtTemp = (tempC?: number | null): string => {
    if (tempC === undefined || tempC === null || !Number.isFinite(tempC)) return "--°";
    const val = unit === "F" ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
    return `${val}°`;
  };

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
          (s) =>
            s.id === loc.id ||
            (Math.abs(s.latitude - loc.latitude) < 0.01 && Math.abs(s.longitude - loc.longitude) < 0.01)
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
    }, 260);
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
    activeCustomLocation?.name ||
    locationTitle ||
    weather?.locationName ||
    "My location";

  const displaySubtitle = customWeather
    ? [customWeather.region, customWeather.country].filter(Boolean).join(", ")
    : locationSubtitle || [weather?.region, weather?.country].filter(Boolean).join(", ");

  const mapLat = activeCustomLocation?.latitude ?? latitude ?? -1.2921;
  const mapLon = activeCustomLocation?.longitude ?? longitude ?? 36.8219;

  const windyUrl =
    `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm` +
    `&metricTemp=${unit === "F" ? "%C2%B0F" : "%C2%B0C"}&metricWind=km%2Fh` +
    `&zoom=7&overlay=${radarOverlay}&product=ecmwf&level=surface` +
    `&lat=${mapLat.toFixed(4)}&lon=${mapLon.toFixed(4)}&detailLat=${mapLat.toFixed(4)}&detailLon=${mapLon.toFixed(4)}&marker=true`;

  // Global weekly range for temperature bars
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

  // 24-hour rain probability bars (from hourly chanceOfRain or derived from precipMm)
  const rainBars = useMemo(() => {
    const raw = (weather?.hourly || []).slice(0, 24);
    return raw.map((h, idx) => {
      const explicitPct = typeof h.chanceOfRain === "number" ? h.chanceOfRain : null;
      const precipDerived =
        explicitPct !== null
          ? explicitPct
          : h.precipMm && h.precipMm > 0
            ? Math.min(95, Math.max(35, Math.round(35 + h.precipMm * 30)))
            : h.code >= 51
              ? 60
              : 0;
      return {
        key: `${h.time}-${idx}`,
        hourLabel: idx === 0 ? "Now" : h.time.slice(0, 2),
        fullTime: h.time,
        pct: Math.max(0, Math.min(100, precipDerived)),
        precipMm: h.precipMm ?? 0,
      };
    });
  }, [weather?.hourly]);

  const peakRainPct = useMemo(
    () => rainBars.reduce((acc, item) => Math.max(acc, item.pct), 0),
    [rainBars]
  );

  // Brief live outlook sentence under Current Conditions
  const outlookText = useMemo(() => {
    if (!weather) return isLoading ? "Fetching live weather telemetry..." : "Tap Sync GPS or select a place.";
    if (weather.weatherCode >= 51 || (weather.currentPrecipMm ?? 0) >= 0.05) {
      return peakRainPct >= 50
        ? "Rain continuing over the next several hours. Expect low bee flight."
        : "Light rain or drizzle detected. Foraging slows until skies clear.";
    }
    if (weather.currentWind >= 25) {
      return "Gusty wind conditions. Bee flight distance may be restricted.";
    }
    if (weather.currentTemp >= 15 && weather.currentTemp <= 34) {
      return "Favorable temperature and wind for active colony foraging.";
    }
    return weather.conditionText;
  }, [weather, isLoading, peakRainPct]);

  const uvVal = weather?.uvIndex ?? null;
  const uvBadge = getUvBadge(uvVal);
  const humidityVal = weather?.currentHumidity ?? null;
  const feelsLikeVal = weather?.feelsLikeC ?? weather?.currentTemp ?? null;
  const windSpeedVal = weather?.currentWind ?? null;
  const windDeg = weather?.windDegree ?? 0;
  const windCardinal = weather?.windDir || "--";
  const aqi = weather?.airQuality;
  const agri = weather?.agriculture;
  const weeklyDays = (weather?.daily || []).slice(0, 7);
  const hourlyCards = (weather?.hourly || []).slice(0, 24);

  const radarOverlays: Array<{ id: RadarOverlay; label: string }> = [
    { id: "radar", label: "Radar" },
    { id: "rain", label: "Rain" },
    { id: "wind", label: "Wind" },
    { id: "temp", label: "Temp" },
    { id: "clouds", label: "Clouds" },
  ];

  return (
    <div
      className={cn(
        "rounded-3xl bg-gradient-to-b from-[#081C3A] via-[#0F2F5E] to-[#26609E] text-white shadow-2xl border border-white/12 overflow-hidden relative",
        className
      )}
    >
      <div className={cn("relative z-10 space-y-4", compact ? "p-3.5 sm:p-4" : "p-4 sm:p-6")}>
        {/* ─── Top Bar: Your Places + Quick Controls ─── */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">
              Your Places
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {headerRightExtra}
              {onCropChange && (
                <div className="flex items-center gap-1 bg-white/10 border border-white/15 rounded-full px-2.5 h-8">
                  <Sprout className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <select
                    value={selectedCrop}
                    onChange={(e) => onCropChange(e.target.value)}
                    aria-label="Agriculture crop profile"
                    className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
                  >
                    {SUPPORTED_AGRI_CROPS.map((c) => (
                      <option key={c.id} value={c.id} className="text-neutral-900 bg-white">
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="inline-flex items-center rounded-full bg-white/10 border border-white/15 p-0.5 h-8">
                <button
                  type="button"
                  onClick={() => setUnit("C")}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer",
                    unit === "C" ? "bg-white text-[#0F2F5E]" : "text-white/75 hover:text-white"
                  )}
                >
                  °C
                </button>
                <button
                  type="button"
                  onClick={() => setUnit("F")}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer",
                    unit === "F" ? "bg-white text-[#0F2F5E]" : "text-white/75 hover:text-white"
                  )}
                >
                  °F
                </button>
              </div>
              {onSyncGps && (
                <button
                  type="button"
                  onClick={onSyncGps}
                  disabled={isSyncingGps}
                  className={cn(
                    "h-8 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                    syncedGps
                      ? "bg-emerald-400/20 border-emerald-300/35 text-emerald-100 hover:bg-emerald-400/30"
                      : "bg-white/10 border-white/15 text-white hover:bg-white/20"
                  )}
                  title="Sync live GPS location"
                >
                  <MapPin className={cn("w-3.5 h-3.5", isSyncingGps && "animate-pulse")} />
                  <span className="hidden sm:inline">
                    {isSyncingGps ? "Locating..." : syncedGps ? "GPS" : "Sync GPS"}
                  </span>
                </button>
              )}
              {(onRefresh || activeCustomLocation) && (
                <button
                  type="button"
                  onClick={handleRefreshClick}
                  disabled={effectiveLoading}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
                  title="Refresh live weather"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", effectiveLoading && "animate-spin")} />
                </button>
              )}
            </div>
          </div>

          {/* Your Places Pill Strip (Matches Screenshot Top Strip) */}
          {allowCitySearch && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveCustomLocation(null);
                  setCustomWeather(null);
                  setSearchError(null);
                }}
                className={cn(
                  "shrink-0 inline-flex items-center gap-2.5 rounded-2xl px-3.5 py-2 border transition-all cursor-pointer",
                  !customWeather
                    ? "bg-white text-[#0D2142] border-white shadow-md"
                    : "bg-white/8 text-white border-white/15 hover:bg-white/15"
                )}
              >
                <span className="text-xl font-light tabular-nums leading-none">
                  {!customWeather ? fmtTemp(weather?.currentTemp) : fmtTemp(propWeather?.currentTemp)}
                </span>
                <div className="text-left leading-tight">
                  <p className="text-xs font-bold truncate max-w-[130px]">
                    {locationTitle || "My location"}
                  </p>
                  <p className={cn("text-[10px] truncate", !customWeather ? "text-[#0D2142]/65" : "text-white/65")}>
                    {weather?.lastUpdated || "Live GPS"}
                  </p>
                </div>
              </button>

              {savedLocations.map((loc) => {
                const isSelected = activeCustomLocation?.id === loc.id;
                return (
                  <div
                    key={loc.id}
                    className={cn(
                      "shrink-0 inline-flex items-center rounded-2xl border transition-all",
                      isSelected
                        ? "bg-white text-[#0D2142] border-white shadow-md"
                        : "bg-white/8 text-white border-white/15 hover:bg-white/15"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => selectLocation(loc, false)}
                      className="pl-3.5 pr-2 py-2 text-left leading-tight cursor-pointer"
                    >
                      <p className="text-xs font-bold">{loc.name}</p>
                      <p className={cn("text-[10px]", isSelected ? "text-[#0D2142]/65" : "text-white/65")}>
                        {loc.country || loc.region || "Saved"}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSavedLocation(loc.id)}
                      aria-label={`Remove ${loc.name}`}
                      className="pr-2.5 pl-1 py-2 opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setShowSearch((v) => !v)}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 border border-white/20 bg-white/6 hover:bg-white/14 text-xs font-semibold text-white/90 transition-colors cursor-pointer"
              >
                <Plus className={cn("w-3.5 h-3.5 transition-transform", showSearch && "rotate-45")} />
                Add a place
              </button>
            </div>
          )}

          {/* Worldwide City / Coordinates Autocomplete Drawer */}
          {showSearch && (
            <div className="bg-[#0B1D3A]/90 border border-white/15 rounded-2xl p-3 space-y-2.5 shadow-lg">
              <form onSubmit={handleCitySearch} className="flex items-center gap-2">
                <Search className="w-4 h-4 text-white/60 ml-1 shrink-0" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search any city, town, or lat,lon worldwide (e.g. Nairobi, Meru, Arusha, London)..."
                  className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-white/50 focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={customSearching}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  {customSearching ? "Loading..." : "Add"}
                </button>
              </form>

              {searchingSuggestions && (
                <p className="text-[11px] text-white/65 px-1">Searching global locations...</p>
              )}

              {searchSuggestions.length > 0 && (
                <div className="divide-y divide-white/10 rounded-xl bg-[#07152B]/80 border border-white/10 overflow-hidden">
                  {searchSuggestions.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => selectLocation(hit, true)}
                      className="w-full px-3 py-2 text-left hover:bg-white/10 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{hit.name}</p>
                        <p className="text-[10px] text-white/65 truncate">
                          {[hit.region, hit.country].filter(Boolean).join(", ")}
                          {hit.elevation !== undefined ? ` · ${hit.elevation}m asl` : ""}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono text-white/55 shrink-0">
                        {hit.latitude.toFixed(2)}°, {hit.longitude.toFixed(2)}°
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_LOCATIONS.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => selectLocation(loc, true)}
                    className="rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white/90 transition-colors cursor-pointer"
                  >
                    {loc.name}, {loc.country}
                  </button>
                ))}
              </div>
            </div>
          )}

          {searchError && <p className="text-xs text-rose-200 px-1">{searchError}</p>}
          {error && !weather && (
            <div className="rounded-2xl bg-rose-500/20 border border-rose-300/35 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <p className="text-xs text-rose-100 leading-snug">{error}</p>
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="shrink-0 px-3 py-1 rounded-full bg-white/20 hover:bg-white/30 text-xs font-semibold text-white cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {/* ─── Row 1: 3-Column Bento Hero (Current Conditions | Weekly | Radar by Windy) ─── */}
        <div className={cn("grid gap-4", compact ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 lg:grid-cols-3")}>
          {/* Column 1: Current Conditions */}
          <div className="flex flex-col space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-white/80">Current Conditions</span>
              {weather?.elevationM !== undefined && (
                <span className="text-[11px] text-white/55 font-mono">{weather.elevationM}m asl</span>
              )}
            </div>
            <div className="flex-1 rounded-3xl bg-[#16305E]/75 backdrop-blur-md border border-white/12 p-5 flex flex-col justify-between gap-4 min-h-[296px]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                    {displayTitle}
                  </h3>
                  <p className="text-xs text-white/70 mt-0.5 truncate">
                    {formatLocalDayTime(weather?.localtime)}
                    {displaySubtitle ? ` · ${displaySubtitle}` : ""}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                  {weather ? (
                    renderConditionGlyph(weather.weatherCode, weather.isDay ?? true, "w-7 h-7")
                  ) : (
                    <CloudSun className="w-7 h-7 text-amber-300" />
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline gap-3">
                  <span className="text-6xl font-light tracking-tighter tabular-nums leading-none">
                    {fmtTemp(weather?.currentTemp)}
                  </span>
                  <span className="text-base font-medium text-white/95">
                    {weather?.conditionText || (effectiveLoading ? "Syncing..." : "Unavailable")}
                  </span>
                </div>
                <p className="text-xs text-white/75 leading-relaxed">{outlookText}</p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white/10 border border-white/10 py-2.5 px-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">Feels like</p>
                  <p className="text-base font-bold text-white tabular-nums mt-0.5">{fmtTemp(feelsLikeVal)}</p>
                </div>
                <div className="rounded-2xl bg-white/10 border border-white/10 py-2.5 px-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">High</p>
                  <p className="text-base font-bold text-white tabular-nums mt-0.5">{fmtTemp(weather?.todayMax)}</p>
                </div>
                <div className="rounded-2xl bg-white/10 border border-white/10 py-2.5 px-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">Low</p>
                  <p className="text-base font-bold text-white tabular-nums mt-0.5">{fmtTemp(weather?.todayMin)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Column 2: Weekly (7 days) */}
          <div className="flex flex-col space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-300" />
                Weekly
              </span>
              <span className="text-[11px] text-white/55">{weeklyDays.length || 7} days</span>
            </div>
            <div className="flex-1 rounded-3xl bg-[#16305E]/75 backdrop-blur-md border border-white/12 px-4 py-3 flex flex-col justify-center min-h-[296px]">
              {weeklyDays.length > 0 ? (
                <div className="divide-y divide-white/10">
                  {weeklyDays.map((dayItem, idx) => {
                    const span = Math.max(1, globalMax - globalMin);
                    const leftPct = Math.max(0, Math.min(82, ((dayItem.min - globalMin) / span) * 100));
                    const widthPct = Math.max(14, Math.min(100 - leftPct, ((dayItem.max - dayItem.min) / span) * 100));
                    const curTemp = weather?.currentTemp;
                    const curDotPct =
                      idx === 0 && curTemp !== undefined
                        ? Math.max(0, Math.min(100, ((curTemp - dayItem.min) / Math.max(1, dayItem.max - dayItem.min)) * 100))
                        : null;

                    return (
                      <div key={`${dayItem.day}-${idx}`} className="py-2 first:pt-0.5 last:pb-0.5 grid grid-cols-12 items-center gap-1.5 text-xs">
                        <div className="col-span-4 leading-tight min-w-0">
                          <p className="font-semibold text-white truncate">{dayItem.day}</p>
                          {dayItem.date && (
                            <p className="text-[10px] text-white/55">{formatShortDate(dayItem.date)}</p>
                          )}
                        </div>
                        <div className="col-span-2 flex justify-center">
                          {renderConditionGlyph(dayItem.code, true, "w-4 h-4")}
                        </div>
                        <span className="col-span-1 text-right text-white/75 tabular-nums font-medium">
                          {fmtTemp(dayItem.min)}
                        </span>
                        <div className="col-span-3 px-1">
                          <div className="h-1.5 w-full rounded-full bg-white/15 relative">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-orange-400 relative"
                              style={{ marginLeft: `${leftPct}%`, width: `${widthPct}%` }}
                            >
                              {curDotPct !== null && (
                                <span
                                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow border border-orange-400"
                                  style={{ left: `${curDotPct}%` }}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="col-span-2 text-right font-bold text-white tabular-nums">
                          {fmtTemp(dayItem.max)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-white/60 text-center py-8">Loading 7-day forecast...</p>
              )}
            </div>
          </div>

          {/* Column 3: Live Radar by Windy */}
          <div className={cn("flex flex-col space-y-1.5", compact && "lg:col-span-2")}>
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-semibold text-white/80">Radar</span>
              <div className="flex items-center gap-1">
                {radarOverlays.map((ov) => (
                  <button
                    key={ov.id}
                    type="button"
                    onClick={() => setRadarOverlay(ov.id)}
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors cursor-pointer",
                      radarOverlay === ov.id
                        ? "bg-white text-[#0F2F5E]"
                        : "bg-white/10 text-white/75 hover:bg-white/20"
                    )}
                  >
                    {ov.label}
                  </button>
                ))}
                <span className="text-[11px] text-white/55 ml-1 hidden sm:inline">by Windy</span>
              </div>
            </div>
            <div className="flex-1 rounded-3xl bg-[#16305E]/75 border border-white/12 overflow-hidden flex flex-col min-h-[296px]">
              <iframe
                key={`${mapLat.toFixed(3)}-${mapLon.toFixed(3)}-${radarOverlay}-${unit}`}
                title={`Live Windy.com ${radarOverlay} radar map`}
                src={windyUrl}
                className="w-full flex-1 min-h-[270px] border-0 block"
                loading="lazy"
                allowFullScreen
              />
            </div>
          </div>
        </div>

        {/* ─── Row 2: Chance of Rain (24-Hour Bar Chart) ─── */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-white/85">Chance of Rain</span>
            <span className="text-xs font-semibold text-sky-200 tabular-nums">
              Peak {peakRainPct}%
            </span>
          </div>
          <div className="rounded-3xl bg-[#16305E]/75 backdrop-blur-md border border-white/12 p-4 space-y-2">
            {rainBars.length > 0 ? (
              <>
                <div className="flex items-end gap-2 h-28">
                  <div className="flex flex-col justify-between h-full text-[10px] text-white/50 tabular-nums pr-1 py-0.5 shrink-0">
                    <span>100%</span>
                    <span>50%</span>
                    <span>0%</span>
                  </div>
                  <div className="flex-1 grid gap-1 items-end h-full border-b border-white/15 pb-0.5" style={{ gridTemplateColumns: `repeat(${rainBars.length}, minmax(0, 1fr))` }}>
                    {rainBars.map((bar) => (
                      <div
                        key={bar.key}
                        className="h-full flex items-end group relative"
                        title={`${bar.fullTime}: ${bar.pct}% rain (${bar.precipMm} mm)`}
                      >
                        <div
                          className="w-full rounded-t-md bg-gradient-to-t from-sky-400/80 to-cyan-300/95 transition-all group-hover:brightness-110"
                          style={{ height: `${Math.max(bar.pct > 0 ? 6 : 2, bar.pct)}%`, opacity: bar.pct > 0 ? 1 : 0.25 }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between pl-8 text-[10px] text-white/60 font-mono">
                  <span>{rainBars[0]?.hourLabel}</span>
                  <span>{rainBars[Math.floor(rainBars.length * 0.25)]?.hourLabel}</span>
                  <span>{rainBars[Math.floor(rainBars.length * 0.5)]?.hourLabel}</span>
                  <span>{rainBars[Math.floor(rainBars.length * 0.75)]?.hourLabel}</span>
                  <span>{rainBars[rainBars.length - 1]?.hourLabel}</span>
                </div>
                <p className="text-[11px] text-white/60">
                  Each bar is one hour, starting now and running 24 hours ahead.
                </p>
              </>
            ) : (
              <p className="text-xs text-white/60 py-6 text-center">
                Sync coordinates to load the 24-hour precipitation chart.
              </p>
            )}
          </div>
        </div>

        {/* ─── Row 3: Hourly Pill Strip ─── */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-white/85">Hourly</span>
            <span className="text-[11px] text-white/55">Next 24 hours</span>
          </div>
          <div className="rounded-3xl bg-[#1B427A]/65 backdrop-blur-md border border-white/12 p-3">
            {hourlyCards.length > 0 ? (
              <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-1 touch-pan-x">
                {hourlyCards.map((slot, idx) => (
                  <div
                    key={`${slot.time}-${idx}`}
                    className={cn(
                      "shrink-0 w-[68px] rounded-2xl py-2.5 px-2 flex flex-col items-center justify-between gap-1.5 text-center border transition-colors",
                      idx === 0
                        ? "bg-white/22 border-white/35"
                        : "bg-white/8 border-white/10 hover:bg-white/14"
                    )}
                  >
                    <span className="text-[11px] font-semibold text-white/90">
                      {idx === 0 ? "Now" : slot.time.slice(0, 2)}
                    </span>
                    <div className="h-6 flex items-center justify-center">
                      {renderConditionGlyph(slot.code, slot.isDay ?? true, "w-5 h-5")}
                    </div>
                    <span className="text-sm font-bold text-white tabular-nums">
                      {fmtTemp(slot.temp)}
                    </span>
                    <span className="text-[10px] text-sky-200/90 tabular-nums">
                      {slot.chanceOfRain !== undefined
                        ? `${slot.chanceOfRain}%`
                        : slot.precipMm && slot.precipMm > 0
                          ? `${slot.precipMm}mm`
                          : "0%"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-white/60 py-4 text-center">Loading hourly forecast...</p>
            )}
          </div>
        </div>

        {/* ─── Row 4: Wind Compass + A Closer Look (5×2 Grid) ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Wind Card */}
          <div className="lg:col-span-4 flex flex-col space-y-1.5">
            <span className="text-xs font-semibold text-white/85 px-1">Wind</span>
            <div className="flex-1 rounded-3xl bg-[#2764A3]/65 backdrop-blur-md border border-white/15 p-4 flex items-center justify-between gap-3">
              <div className="flex flex-col items-center gap-1.5">
                <svg viewBox="0 0 96 96" className="w-24 h-24">
                  <circle cx="48" cy="48" r="42" fill="rgba(255,255,255,0.10)" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
                  <text x="48" y="18" textAnchor="middle" fill="rgba(255,255,255,0.9)" fontSize="9" fontWeight="700">N</text>
                  <text x="48" y="85" textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize="9" fontWeight="600">S</text>
                  <text x="15" y="51" textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize="9" fontWeight="600">W</text>
                  <text x="81" y="51" textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize="9" fontWeight="600">E</text>
                  <g transform={`rotate(${windDeg} 48 48)`}>
                    <line x1="48" y1="68" x2="48" y2="26" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
                    <polygon points="48,20 43,30 53,30" fill="#38BDF8" />
                  </g>
                  <circle cx="48" cy="48" r="4.5" fill="#FFFFFF" />
                </svg>
                <span className="text-[10px] font-bold tracking-wider text-white/85">
                  {getBeaufortLabel(windSpeedVal)}
                </span>
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                <div className="rounded-2xl bg-white/12 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase text-white/70 flex items-center gap-1">
                    <Wind className="w-3 h-3 text-sky-200" /> Wind
                  </span>
                  <span className="text-xs font-bold text-white tabular-nums">
                    {windSpeedVal !== null ? `${windSpeedVal.toFixed(1)} km/h` : "--"}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/12 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase text-white/70">Gusts</span>
                  <span className="text-xs font-bold text-white tabular-nums">
                    {weather?.gustKph !== undefined ? `${weather.gustKph.toFixed(1)} km/h` : "--"}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/12 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase text-white/70 flex items-center gap-1">
                    <Compass className="w-3 h-3 text-sky-200" /> Dir
                  </span>
                  <span className="text-xs font-bold text-white truncate" title={expandWindDirection(windCardinal)}>
                    {windCardinal}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* A Closer Look (10-tile Metric Grid) */}
          <div className="lg:col-span-8 flex flex-col space-y-1.5">
            <span className="text-xs font-semibold text-white/85 px-1">A Closer Look</span>
            <div className="flex-1 rounded-3xl bg-[#2764A3]/65 backdrop-blur-md border border-white/15 p-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Droplet className="w-4 h-4 text-sky-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Humidity</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {humidityVal !== null ? `${humidityVal}%` : "--"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Thermometer className="w-4 h-4 text-cyan-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Dew Point</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {fmtTemp(weather?.dewpointC)}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Gauge className="w-4 h-4 text-sky-200" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Pressure</p>
                <p className="text-sm font-bold text-white tabular-nums">
                  {weather?.currentPressureHpa !== undefined ? `${Math.round(weather.currentPressureHpa)} hPa` : "--"}
                </p>
                {weather?.surfacePressureHpa !== undefined && (
                  <p className="text-[9px] text-white/60 tabular-nums">
                    Sfc {Math.round(weather.surfacePressureHpa)} hPa
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Eye className="w-4 h-4 text-indigo-200" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Visibility</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {weather?.visKm !== undefined ? `${weather.visKm} km` : "--"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Cloud className="w-4 h-4 text-slate-200" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Cloud Cover</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {weather?.cloudPct !== undefined ? `${weather.cloudPct}%` : "--"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Sun className="w-4 h-4 text-amber-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">UV Index</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {uvVal !== null ? Math.round(uvVal) : "--"}
                </p>
                <p className={cn("text-[9px] font-bold tracking-wider", uvBadge.color)}>{uvBadge.label}</p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Leaf className="w-4 h-4 text-emerald-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Air Quality</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {aqi?.aqiValue ?? "--"}
                </p>
                <p className="text-[9px] font-bold uppercase text-amber-200 truncate max-w-full">
                  {aqi?.category || "N/A"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Sunrise className="w-4 h-4 text-amber-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Sunrise</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {weather?.sunrise || "--:--"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Sunset className="w-4 h-4 text-orange-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">Sunset</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {weather?.sunset || "--:--"}
                </p>
              </div>

              <div className="rounded-2xl bg-white/10 border border-white/10 p-3 flex flex-col items-center justify-center text-center gap-1">
                <Sprout className="w-4 h-4 text-emerald-300" />
                <p className="text-[10px] font-semibold uppercase text-white/65">VPD / Soil</p>
                <p className="text-sm font-bold text-white tabular-nums">
                  {weather?.vpdKpa !== undefined ? `${weather.vpdKpa} kPa` : "--"}
                </p>
                {weather?.soil?.temp6cmC !== undefined && (
                  <p className="text-[9px] text-white/65 tabular-nums">
                    Soil {weather.soil.temp6cmC}°C
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ─── Row 5: Collapsible Bee Forage, Spray-Safety & Soil Agronomy Card ─── */}
        {(agri || weather?.soil) && (
          <div className="rounded-3xl bg-[#16346B]/60 backdrop-blur-md border border-white/12 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAgriDetails((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sprout className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-white">
                  Bee Forage, Spray Safety &amp; Soil Microclimate
                </span>
                {agri?.crop && agri.crop !== "none" && (
                  <span className="rounded-full bg-emerald-400/20 border border-emerald-300/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-100">
                    {agri.crop}
                  </span>
                )}
              </div>
              <ChevronRight
                className={cn("w-4 h-4 text-white/70 transition-transform", showAgriDetails && "rotate-90")}
              />
            </button>

            {showAgriDetails && (
              <div className="px-4 pb-4 pt-1 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-white/10 p-3 space-y-1">
                  <p className="text-[11px] text-white/70 flex items-center gap-1">
                    <Wind className="w-3 h-3 text-sky-300" /> Spray Window
                  </p>
                  <p className="text-sm font-bold text-white capitalize">
                    {agri?.currentSpray || "Check"} · {agri?.sprayGoodHours ?? 0}h good
                  </p>
                  <p className="text-[10px] text-white/65 truncate">
                    {weather?.wind80mKph !== undefined
                      ? `80m canopy: ${weather.wind80mKph} km/h`
                      : agri?.currentSprayReason?.replace(/_/g, " ") || "Live wind check"}
                  </p>
                </div>

                <div className="rounded-2xl bg-white/10 p-3 space-y-1">
                  <p className="text-[11px] text-white/70 flex items-center gap-1">
                    <Thermometer className="w-3 h-3 text-amber-300" /> Growing Degree Days
                  </p>
                  <p className="text-sm font-bold text-white tabular-nums">
                    {agri?.todayGdd !== undefined ? `${agri.todayGdd.toFixed(1)} GDD` : "--"}
                  </p>
                  <p className="text-[10px] text-white/65">
                    Heat stress: {agri?.heatStressHours ?? 0}h
                  </p>
                </div>

                <div className="rounded-2xl bg-white/10 p-3 space-y-1">
                  <p className="text-[11px] text-white/70 flex items-center gap-1">
                    <Droplet className="w-3 h-3 text-cyan-300" /> ET₀ &amp; Soil Moisture
                  </p>
                  <p className="text-sm font-bold text-white tabular-nums">
                    {agri?.et0Mm !== undefined ? `${agri.et0Mm.toFixed(1)} mm ET₀` : "--"}
                  </p>
                  <p className="text-[10px] text-white/65 tabular-nums">
                    {weather?.soil?.moisture3to9 !== undefined
                      ? `Root moisture: ${(weather.soil.moisture3to9 * 100).toFixed(0)}%`
                      : agri?.waterBalanceMm !== undefined
                        ? `Balance: ${agri.waterBalanceMm > 0 ? "+" : ""}${agri.waterBalanceMm.toFixed(1)} mm`
                        : "--"}
                  </p>
                </div>

                <div className="rounded-2xl bg-white/10 p-3 space-y-1">
                  <p className="text-[11px] text-white/70 flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-rose-300" /> Fungal / Leaf Wet
                  </p>
                  <p className="text-sm font-bold text-white capitalize">
                    {agri?.diseaseRisk || "Low"} risk
                  </p>
                  <p className="text-[10px] text-white/65">
                    Leaf wet: {agri?.leafWetHours ?? 0}h · PM2.5 {aqi?.pm2_5 ?? "--"}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Attribution Footer (Windy.com Embed Terms + MET Norway + Open-Meteo) ─── */}
        <div className="text-center space-y-1 pt-1">
          <p className="text-[11px] text-white/65 leading-relaxed">
            The live radar map is an embedded widget from{" "}
            <a
              href="https://www.windy.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-sky-200 hover:text-white"
            >
              Windy.com
            </a>
            , used under their embed terms. The map, its data and its branding belong to Windy and its own data providers.
          </p>
          <p className="text-[11px] text-white/50">
            Weather telemetry powered by{" "}
            <span className="font-semibold text-white/75">{weather?.source || "MET Norway (Yr.no) + Open-Meteo"}</span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default ApiaryWeatherApp;
