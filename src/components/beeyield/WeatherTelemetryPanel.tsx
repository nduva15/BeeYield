import React from "react";
import { CloudSun } from "lucide-react";
import { cn } from "@/lib/utils";
import { glass } from "./GlassTheme";
import { ApiaryWeatherSummary } from "@/services/beeyieldService";
import { fetchLiveWeather, LiveWeatherData } from "@/services/weatherService";
import { ApiaryWeatherApp } from "./ApiaryWeatherApp";

type WeatherTelemetryPanelProps = {
  summary?: ApiaryWeatherSummary | null;
  isLoading?: boolean;
  title?: string;
  compact?: boolean;
  className?: string;
};

const WeatherTelemetryPanel: React.FC<WeatherTelemetryPanelProps> = ({
  summary,
  isLoading,
  title = "Weather data",
  compact = false,
  className,
}) => {
  const [liveWeather, setLiveWeather] = React.useState<LiveWeatherData | null>(null);
  const [weatherError, setWeatherError] = React.useState<string | null>(null);
  const [selectedCrop, setSelectedCrop] = React.useState<string>("none");
  const [fetching, setFetching] = React.useState<boolean>(false);

  const lat = (summary as any)?.latitude ?? (summary as any)?.location?.latitude ?? -2.4167;
  const lon = (summary as any)?.longitude ?? (summary as any)?.location?.longitude ?? 37.9667;

  const loadWeather = React.useCallback(
    async (forceRefresh = false) => {
      setFetching(true);
      setWeatherError(null);
      try {
        const data = await fetchLiveWeather(Number(lat), Number(lon), {
          forceRefresh,
          crop: selectedCrop,
        });
        setLiveWeather(data);
      } catch (e: any) {
        console.warn("WeatherTelemetryPanel fetch error:", e);
        setWeatherError(e?.message || "Unable to fetch live weather");
      } finally {
        setFetching(false);
      }
    },
    [lat, lon, selectedCrop]
  );

  React.useEffect(() => {
    loadWeather(false);
  }, [loadWeather]);

  if (isLoading && !liveWeather) {
    return (
      <div className={cn(glass.section, className)}>
        <div className={glass.sectionHeader}>
          <div className="flex items-center gap-2">
            <CloudSun className="w-4 h-4 text-primary animate-pulse" />
            <div className="h-4 w-32 rounded bg-muted animate-pulse" />
          </div>
        </div>
        <div className="p-5">
          <div className="grid gap-4 grid-cols-2 md:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-32 rounded-2xl bg-muted/20 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <ApiaryWeatherApp
      weather={liveWeather}
      latitude={Number(lat)}
      longitude={Number(lon)}
      locationTitle={liveWeather?.locationName || title}
      locationSubtitle={
        liveWeather?.country
          ? `${liveWeather.region ? `${liveWeather.region}, ` : ""}${liveWeather.country}`
          : `${Number(lat).toFixed(4)}°, ${Number(lon).toFixed(4)}°`
      }
      isLoading={fetching}
      error={weatherError}
      onRefresh={() => loadWeather(true)}
      selectedCrop={selectedCrop}
      onCropChange={setSelectedCrop}
      compact={compact}
      className={className}
    />
  );
};

export default WeatherTelemetryPanel;
