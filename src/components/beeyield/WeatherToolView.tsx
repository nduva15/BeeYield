import React, { useCallback, useEffect, useState } from "react";
import { CloudSun, MapPin } from "lucide-react";
import { BeeYieldPageHeader, BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { ApiaryWeatherApp } from "@/components/beeyield/ApiaryWeatherApp";
import { DailyPollinationWeatherBanner } from "@/components/beeyield/DailyPollinationWeatherBanner";
import { UserHourlyDataHub } from "@/components/beeyield/UserHourlyDataHub";
import { useApiaries, useHives } from "@/hooks/useHives";
import { useSelectedApiary } from "@/hooks/useSelectedApiary";
import { fetchLiveWeather, LiveWeatherData } from "@/services/weatherService";
import {
  isApiarySyncedToLiveGps,
  syncGpsCoordinates,
  type SyncedGpsRecord,
} from "@/services/gpsSyncService";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { glass } from "./GlassTheme";
import { toast } from "sonner";

const DEFAULT_LAT = -2.4167; // Kibwezi, Kenya
const DEFAULT_LON = 37.9667;

export const WeatherToolView: React.FC<{ onTabChange?: (tab: string) => void }> = ({
  onTabChange,
}) => {
  const { data: apiaries = [] } = useApiaries();
  const { selectedApiaryId, setSelectedApiaryId } = useSelectedApiary();
  const activeApiary =
    apiaries.find((a) => a.id === selectedApiaryId) || apiaries[0] || null;
  const { data: apiaryHives = [] } = useHives(activeApiary?.id);

  const [selectedCrop, setSelectedCrop] = useState<string>("none");
  const [weather, setWeather] = useState<LiveWeatherData | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncingGps, setIsSyncingGps] = useState<boolean>(false);
  const [syncedGps, setSyncedGps] = useState<SyncedGpsRecord | null>(() =>
    isApiarySyncedToLiveGps(activeApiary?.id, activeApiary?.latitude, activeApiary?.longitude)
  );

  const lat = syncedGps?.latitude ?? activeApiary?.latitude ?? DEFAULT_LAT;
  const lon = syncedGps?.longitude ?? activeApiary?.longitude ?? DEFAULT_LON;

  const loadWeather = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      setWeatherError(null);
      try {
        const data = await fetchLiveWeather(Number(lat), Number(lon), {
          forceRefresh,
          crop: selectedCrop,
          days: 7,
        });
        setWeather(data);
        if (forceRefresh) {
          toast.success("Weather & Agriculture forecast updated");
        }
      } catch (err: any) {
        const msg = err?.message || "Failed to refresh weather";
        setWeatherError(msg);
        toast.error(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [lat, lon, selectedCrop]
  );

  useEffect(() => {
    loadWeather(false);
  }, [loadWeather]);

  const handleSyncGps = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Geolocation is not supported by your browser.");
      return;
    }
    setIsSyncingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const rec = await syncGpsCoordinates({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            apiaryId: activeApiary?.id,
            apiaryName: activeApiary?.name,
            source: "weather_tool",
          });
          if (rec) {
            setSyncedGps(rec);
            toast.success(
              `Synced to live GPS: ${rec.latitude.toFixed(4)}°, ${rec.longitude.toFixed(4)}°`
            );
          }
        } finally {
          setIsSyncingGps(false);
        }
      },
      (err) => {
        setIsSyncingGps(false);
        toast.error(`Could not detect GPS: ${err.message}`);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  }, [activeApiary?.id, activeApiary?.name]);

  return (
    <BeeYieldPageShell className="space-y-6 pb-20">
      <BeeYieldPageHeader
        icon={CloudSun}
        label="Open-Meteo Live Weather & Agronomy"
        title={
          <>
            Live Apiary <span className="text-amber-500">Weather</span>
          </>
        }
        subtitle="7-day forecast, 24-hour temperature curve, wind gusts & 80m flow, humidity & VPD, sea-level/surface pressure, soil moisture, AQI, and spray-safety windows."
        onBack={onTabChange ? () => onTabChange("home") : undefined}
      />

      <div className="max-w-4xl mx-auto space-y-5">
        <DailyPollinationWeatherBanner
          weather={weather}
          locationLabel={activeApiary?.name || weather?.locationName || "Kibwezi"}
          hives={apiaryHives}
          isLoading={isLoading}
        />

        <ApiaryWeatherApp
          weather={weather}
          latitude={Number(lat)}
          longitude={Number(lon)}
          locationTitle={activeApiary?.name || weather?.locationName || "Kibwezi"}
          locationSubtitle={
            [
              activeApiary?.location_name || weather?.locationName,
              `${Number(lat).toFixed(4)}°, ${Number(lon).toFixed(4)}°`,
            ]
              .filter(Boolean)
              .join(" · ")
          }
          isLoading={isLoading}
          error={weatherError}
          onRefresh={() => loadWeather(true)}
          onSyncGps={handleSyncGps}
          isSyncingGps={isSyncingGps}
          syncedGps={!!syncedGps}
          selectedCrop={selectedCrop}
          onCropChange={setSelectedCrop}
          allowCitySearch={true}
          headerRightExtra={
            apiaries.length > 0 ? (
              <div className="min-w-[140px]">
                <Select
                  value={activeApiary?.id || ""}
                  onValueChange={(id) => {
                    setSelectedApiaryId(id);
                    setSyncedGps(null);
                  }}
                >
                  <SelectTrigger className="h-8 rounded-full border border-border bg-background text-xs font-semibold text-foreground px-3">
                    <MapPin className="w-3 h-3 mr-1 shrink-0" />
                    <SelectValue placeholder="Select apiary" />
                  </SelectTrigger>
                  <SelectContent className={glass.selectContent}>
                    {apiaries.map((a) => (
                      <SelectItem key={a.id} value={a.id} className="text-xs font-semibold">
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null
          }
        />

        <UserHourlyDataHub
          apiaryId={activeApiary?.id || "default-apiary"}
          apiaryName={activeApiary?.name || weather?.locationName || "Kibwezi"}
          latitude={Number(lat)}
          longitude={Number(lon)}
          hives={apiaryHives}
          weather={weather}
        />
      </div>
    </BeeYieldPageShell>
  );
};

export default WeatherToolView;
