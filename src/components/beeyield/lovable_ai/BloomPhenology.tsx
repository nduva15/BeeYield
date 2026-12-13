import { useEffect, useState, useCallback, useMemo } from "react";
import {
  X,
  Flower2,
  Plus,
  Loader2,
  FileSpreadsheet,
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  Thermometer,
  Wind,
  Droplets,
  BookOpen,
  Download,
  MapPin,
  Clock,
  Layers,
  AlertTriangle,
  Sun,
} from "lucide-react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import MarkdownRenderer from "./MarkdownRenderer";
import {
  BBCH_STAGES,
  POLLINATION_CONTRACT_CHECKLIST,
  SCIENTIFIC_CROPS,
  buildScientificPhenologyMarkdown,
  computeYieldAndFieldPlan,
  evaluateBloomSynchrony,
  type BbchStageCode,
  type CompetitiveBloomLevel,
  type DailyWeatherInput,
} from "@/lib/bloom-phenology-science";
import {
  getLastSyncedGps,
  subscribeToGpsSync,
  syncGpsCoordinates,
} from "@/services/gpsSyncService";
import {
  saveSharedPollinationContext,
  type BbchFloralStage,
} from "@/lib/pollinationPhenologyAndReports";
import {
  buildCebaPollinationPrompt,
  saveLinkedBloomPhenology,
} from "@/lib/bloom-pollination-bridge";
import { ColonyHealthPollinationGateCard } from "@/components/beeyield/ColonyHealthPollinationGateCard";
import { SiteMicroclimateTopographyBanner } from "@/components/beeyield/SiteMicroclimateTopographyBanner";
import type { SiteMicroclimateSnapshot } from "@/lib/site-microclimate-topography";

type Obs = {
  id: string;
  crop: string;
  region: string;
  bloom_start: string | null;
  peak_bloom: string | null;
  bloom_end: string | null;
  intensity: number;
  notes: string | null;
  ai_insights: string | null;
  created_at: string;
  observed_on: string;
  zone_label: string | null;
  anchor_lat: number | null;
  anchor_lng: number | null;
  run_id: string | null;
  version_id: string | null;
};

type RunRow = { id: string; crop: string; created_at: string };
type RunVersion = { id: string; version_label: string; created_at: string };

const DEFAULT_LAT = -2.409;
const DEFAULT_LNG = 37.967;

async function fetchOpenMeteo7Day(lat: number, lng: number): Promise<DailyWeatherInput[]> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,windspeed_10m_max,cloudcover_mean` +
    `&timezone=auto&forecast_days=7`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();
  const d = data?.daily;
  if (!d || !Array.isArray(d.time)) throw new Error("Missing daily forecast array");

  return d.time.map((date: string, i: number) => ({
    date,
    tMinC: Number(d.temperature_2m_min?.[i] ?? 16),
    tMaxC: Number(d.temperature_2m_max?.[i] ?? 28),
    windMaxKmh: Number(d.windspeed_10m_max?.[i] ?? 14),
    precipMm: Number(d.precipitation_sum?.[i] ?? 0),
    cloudPct: Number(d.cloudcover_mean?.[i] ?? 35),
  }));
}

export default function BloomPhenology({
  isOpen,
  onClose,
  embedded = false,
  onTabChange,
}: {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string) => void;
}) {
  const deviceId = useDeviceId();
  const [obs, setObs] = useState<Obs[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [versions, setVersions] = useState<RunVersion[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState("current");

  // Scientific Phenology State
  const [cropId, setCropId] = useState<string>(SCIENTIFIC_CROPS[0].id);
  const [currentBbch, setCurrentBbch] = useState<BbchStageCode>(61);
  const [accumulatedGdd, setAccumulatedGdd] = useState<number>(195);
  const [acreage, setAcreage] = useState<number>(10);
  const [framesPerHive, setFramesPerHive] = useState<number>(10);
  const [deployedHives, setDeployedHives] = useState<number>(20);
  const [maxTreeDistanceM, setMaxTreeDistanceM] = useState<number>(180);
  const [competitiveBloom, setCompetitiveBloom] = useState<CompetitiveBloomLevel>("moderate");
  const [checkedAudits, setCheckedAudits] = useState<Record<string, boolean>>({});

  // Location & Live Weather Forecast
  const initialGps = getLastSyncedGps();
  const [region, setRegion] = useState("Kibwezi / Makueni, Kenya");
  const [anchorLat, setAnchorLat] = useState(
    initialGps ? initialGps.latitude.toFixed(4) : String(DEFAULT_LAT),
  );
  const [anchorLng, setAnchorLng] = useState(
    initialGps ? initialGps.longitude.toFixed(4) : String(DEFAULT_LNG),
  );
  const [forecastDays, setForecastDays] = useState<DailyWeatherInput[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherSource, setWeatherSource] = useState<string>("Open-Meteo 7-Day");
  const [siteSnapshot, setSiteSnapshot] = useState<SiteMicroclimateSnapshot | null>(null);

  // Field Observation Log Form
  const [observedOn, setObservedOn] = useState(new Date().toISOString().slice(0, 10));
  const [zoneLabel, setZoneLabel] = useState("");
  const [bloomStart, setBloomStart] = useState("");
  const [peakBloom, setPeakBloom] = useState("");
  const [bloomEnd, setBloomEnd] = useState("");
  const [intensity, setIntensity] = useState(70);
  const [notes, setNotes] = useState("");

  // Ceba AI & Persistence
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedCrop = useMemo(
    () => SCIENTIFIC_CROPS.find((c) => c.id === cropId) || SCIENTIFIC_CROPS[0],
    [cropId],
  );

  // Keep accumulated GDD aligned with selected crop's BBCH stage when switching crops
  const handleSelectCrop = (nextId: string) => {
    setCropId(nextId);
    const nextCrop = SCIENTIFIC_CROPS.find((c) => c.id === nextId);
    if (nextCrop) {
      if (currentBbch <= 55) setAccumulatedGdd(Math.round(nextCrop.gddToBbch61 * 0.55));
      else if (currentBbch === 59) setAccumulatedGdd(Math.round(nextCrop.gddToBbch61 * 0.85));
      else if (currentBbch <= 61) setAccumulatedGdd(nextCrop.gddToBbch61);
      else if (currentBbch === 65) setAccumulatedGdd(nextCrop.gddToBbch65);
      else setAccumulatedGdd(nextCrop.gddToBbch67);
    }
  };

  const handleSelectBbch = (code: BbchStageCode) => {
    setCurrentBbch(code);
    if (code === 51) setAccumulatedGdd(Math.round(selectedCrop.gddToBbch61 * 0.35));
    else if (code === 55) setAccumulatedGdd(Math.round(selectedCrop.gddToBbch61 * 0.65));
    else if (code === 59) setAccumulatedGdd(Math.round(selectedCrop.gddToBbch61 * 0.88));
    else if (code === 60) setAccumulatedGdd(Math.round(selectedCrop.gddToBbch61 * 0.96));
    else if (code === 61) setAccumulatedGdd(selectedCrop.gddToBbch61);
    else if (code === 65) setAccumulatedGdd(selectedCrop.gddToBbch65);
    else if (code === 67) setAccumulatedGdd(selectedCrop.gddToBbch67);
    else setAccumulatedGdd(Math.round(selectedCrop.gddToBbch67 * 1.12));
  };

  // Fetch live Open-Meteo 7-day forecast for thermal-time GDD & Bee-Foraging Hours
  const loadWeather = useCallback(async (latVal: number, lngVal: number) => {
    setWeatherLoading(true);
    try {
      const days = await fetchOpenMeteo7Day(latVal, lngVal);
      setForecastDays(days);
      setWeatherSource("Live Open-Meteo 7-Day Forecast");
    } catch {
      const today = new Date();
      const fallback: DailyWeatherInput[] = Array.from({ length: 7 }, (_, i) => {
        const dt = new Date(today.getTime() + i * 86400000).toISOString().slice(0, 10);
        return { date: dt, tMinC: 17, tMaxC: 29, windMaxKmh: 15, precipMm: 0, cloudPct: 30 };
      });
      setForecastDays(fallback);
      setWeatherSource("Regional Baseline (Offline)");
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const lat = Number(anchorLat);
    const lng = Number(anchorLng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      void loadWeather(lat, lng);
    }
  }, [isOpen, embedded, anchorLat, anchorLng, loadWeather]);

  // Listen to global GPS sync updates
  useEffect(() => {
    return subscribeToGpsSync((rec) => {
      setAnchorLat(rec.latitude.toFixed(4));
      setAnchorLng(rec.longitude.toFixed(4));
    });
  }, []);

  const handleSyncGps = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation not supported by this browser");
      return;
    }
    toast.info("Syncing GPS coordinates for live GDD & foraging forecast...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setAnchorLat(String(lat));
        setAnchorLng(String(lng));
        void syncGpsCoordinates({ latitude: lat, longitude: lng, source: "bloom_phenology" });
        toast.success(`GPS synced (${lat}, ${lng}) — updating 7-day GDD & BFH`);
      },
      (err) => toast.error("GPS sync failed", { description: err.message }),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const load = useCallback(async () => {
    const [obsRes, runRes] = await Promise.all([
      supabase
        .from("bloom_observations")
        .select("*")
        .eq("device_id", deviceId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("harvest_runs")
        .select("id,crop,created_at")
        .eq("device_id", deviceId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (obsRes.data) setObs(obsRes.data as Obs[]);
    if (runRes.data) setRuns(runRes.data as RunRow[]);
  }, [deviceId]);

  useEffect(() => {
    if (isOpen || embedded) void load();
  }, [isOpen, embedded, load]);

  useEffect(() => {
    if (!selectedRunId) {
      setVersions([]);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("harvest_run_versions")
        .select("id,version_label,created_at")
        .eq("run_id", selectedRunId)
        .order("created_at", { ascending: false });
      setVersions((data || []) as RunVersion[]);
    })();
  }, [selectedRunId]);

  // Core Scientific Synchrony Evaluation
  const assessment = useMemo(
    () =>
      evaluateBloomSynchrony({
        crop: selectedCrop,
        currentBbchCode: currentBbch,
        accumulatedGdd,
        forecastDays,
        acreage,
        framesPerHive,
      }),
    [selectedCrop, currentBbch, accumulatedGdd, forecastDays, acreage, framesPerHive],
  );

  // Mechanistic Yield-Lift, Spatial Decay & Competitive-Bloom Simulation
  const yieldPlan = useMemo(
    () =>
      computeYieldAndFieldPlan({
        crop: selectedCrop,
        acreage,
        deployedHives,
        framesPerHive,
        avgForagingHours: assessment.avgForagingHours,
        maxTreeDistanceM,
        competitiveBloom,
      }),
    [
      selectedCrop,
      acreage,
      deployedHives,
      framesPerHive,
      assessment.avgForagingHours,
      maxTreeDistanceM,
      competitiveBloom,
    ],
  );

  const toggleAuditItem = (id: string) => {
    setCheckedAudits((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Sync live Bloom Phenology, BFH & weather into the shared cross-tool Pollination Context
  useEffect(() => {
    const mappedBbch: BbchFloralStage =
      currentBbch <= 59
        ? 59
        : currentBbch <= 61
        ? 61
        : currentBbch < 65
        ? 63
        : currentBbch === 65
        ? 65
        : currentBbch === 67
        ? 67
        : 69;
    const todayWeather = forecastDays[0];
    const meanTemp = todayWeather
      ? Math.round(((todayWeather.tMinC + todayWeather.tMaxC) / 2) * 10) / 10
      : 27;
    const wind = todayWeather ? Math.round(todayWeather.windMaxKmh) : 14;
    const precip = todayWeather ? todayWeather.precipMm : 0;

    saveSharedPollinationContext({
      cropId: selectedCrop.id,
      region,
      hectares: Math.max(0.5, Math.round(acreage * 0.404686 * 10) / 10),
      hives: Math.max(1, assessment.weatherAdjustedHives),
      framesPerHive: Math.min(10, Math.max(4, framesPerHive)),
      ambientTempC: meanTemp,
      windKmh: wind,
      precipMm: precip,
      bbchStage: mappedBbch,
      bloomIntensityPct: intensity,
      observedDailyBfhHours: assessment.avgForagingHours,
    });
  }, [
    selectedCrop.id,
    region,
    acreage,
    framesPerHive,
    currentBbch,
    intensity,
    forecastDays,
    assessment.weatherAdjustedHives,
    assessment.avgForagingHours,
  ]);

  const runAI = async () => {
    setAiLoading(true);
    setAiText("");
    try {
      const prompt =
        `As CEBA AI (BeeYield's apiculture & pollination scientist), deliver an expert Bloom Phenology & Pollination Synchrony Briefing for **${selectedCrop.name} (*${selectedCrop.scientificName}*)** in **${region}** (${anchorLat}, ${anchorLng}).\n\n` +
        `Scientific Inputs:\n` +
        `- Current BBCH Stage: BBCH ${assessment.currentBbch.code} (${assessment.currentBbch.name}, ${assessment.currentBbch.openBloomPct} open bloom)\n` +
        `- Klein et al. (2007) Dependence: ${selectedCrop.kleinDependence} (${selectedCrop.yieldLossWithoutBees})\n` +
        `- Thermal Time: ${accumulatedGdd} GDD accumulated (T_base ${selectedCrop.tBaseC}°C / T_upper ${selectedCrop.tUpperC}°C), forecast +${assessment.avgDailyGdd} GDD/day\n` +
        `- Effective Pollination Period (EPP): ${selectedCrop.eppDays[0]}–${selectedCrop.eppDays[1]} days | EPP Synchrony Risk: ${assessment.eppRisk} (${assessment.synchronyScore}/100)\n` +
        `- Forecast Bee-Foraging Hours (BFH): ${assessment.avgForagingHours} h/day\n` +
        `- Acreage: ${acreage} acres @ ${framesPerHive} frames/hive -> Recommended ${assessment.weatherAdjustedHives} hives (${assessment.recommendedFramesTotal} active frames)\n` +
        `- Spray Lockout: ${assessment.sprayLockMessage}\n` +
        `- Field Notes: ${notes || "(none)"}\n\n` +
        `Provide: (1) Exact move-in / move-out timing & thermal-shift risks, (2) Floral biology & competitor-forage management (including dichogamy or morning window if applicable), (3) Weather-adjusted hive placement & pallet spacing plan, (4) Spray-safety compliance checklist, and (5) Honeybee nutrition / heat-mitigation actions.`;

      const resp = await fetch("/api/public/beegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: prompt }],
          promptVariant: "bloom-flight",
        }),
      });
      if (!resp.ok || !resp.body) {
        toast.error("AI request failed. Please try again.");
        setAiLoading(false);
        return;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      let done = false;
      while (!done) {
        const { done: rd, value } = await reader.read();
        if (rd) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const j = line.slice(6).trim();
          if (j === "[DONE]") {
            done = true;
            break;
          }
          try {
            const p = JSON.parse(j);
            const c = p.choices?.[0]?.delta?.content;
            if (c) {
              acc += c;
              setAiText(acc);
            }
          } catch {
            /* partial */
          }
        }
      }
    } catch {
      toast.error("AI generation failed. Please try again.");
    } finally {
      setAiLoading(false);
    }
  };

  const saveObs = async () => {
    setSaving(true);
    const structuredNotes = `[BBCH ${currentBbch} | GDD ${accumulatedGdd} | BFH ${assessment.avgForagingHours}h/d | ${assessment.weatherAdjustedHives} hives/${acreage}ac] ${notes}`.trim();
    const { error } = await supabase.from("bloom_observations").insert({
      device_id: deviceId,
      crop: selectedCrop.name,
      region,
      run_id: selectedRunId || null,
      version_id: selectedVersionId !== "current" ? selectedVersionId : null,
      observed_on: observedOn,
      zone_label: zoneLabel || null,
      anchor_lat: anchorLat ? Number(anchorLat) : null,
      anchor_lng: anchorLng ? Number(anchorLng) : null,
      bloom_start: bloomStart || null,
      peak_bloom: peakBloom || null,
      bloom_end: bloomEnd || null,
      intensity,
      notes: structuredNotes || null,
      ai_insights: aiText || null,
    });
    setSaving(false);
    if (error) {
      toast.error("Save failed");
      return;
    }
    saveLinkedBloomPhenology({
      cropIdOrName: selectedCrop.id,
      region,
      zoneLabel,
      observedOn,
      bloomStart: bloomStart || null,
      peakBloom: peakBloom || null,
      bloomEnd: bloomEnd || null,
      intensity,
      anchorLat: anchorLat ? Number(anchorLat) : null,
      anchorLng: anchorLng ? Number(anchorLng) : null,
      notes: structuredNotes || null,
    });
    toast.success("Scientific bloom observation saved & synced to Pollination + Ceba AI");
    void load();
  };

  const syncBloomToBridge = () =>
    saveLinkedBloomPhenology({
      cropIdOrName: selectedCrop.id,
      region,
      zoneLabel,
      observedOn,
      bloomStart: bloomStart || null,
      peakBloom: peakBloom || null,
      bloomEnd: bloomEnd || null,
      intensity,
      anchorLat: anchorLat ? Number(anchorLat) : null,
      anchorLng: anchorLng ? Number(anchorLng) : null,
      notes: notes || null,
    });

  useEffect(() => {
    saveLinkedBloomPhenology({
      cropIdOrName: selectedCrop.id,
      region,
      zoneLabel,
      observedOn,
      bloomStart: bloomStart || null,
      peakBloom: peakBloom || null,
      bloomEnd: bloomEnd || null,
      intensity,
      anchorLat: anchorLat ? Number(anchorLat) : null,
      anchorLng: anchorLng ? Number(anchorLng) : null,
      notes: notes || null,
    });
  }, [selectedCrop.id, region, zoneLabel, observedOn, bloomStart, peakBloom, bloomEnd, intensity, anchorLat, anchorLng, notes]);

  const exportMarkdownReport = () => {
    const md = buildScientificPhenologyMarkdown({
      assessment,
      region,
      acreage,
      framesPerHive,
      accumulatedGdd,
      notes,
    });
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `beeyield-bloom-phenology-${selectedCrop.id}-${Date.now()}.md`;
    a.click();
    toast.success("Scientific Phenology Report (.md) exported");
  };

  const exportCSV = () => {
    const rows = [
      ["crop", "region", "bloom_start", "peak_bloom", "bloom_end", "intensity", "notes", "created_at"],
      ...obs.map((o) => [
        o.crop,
        o.region,
        o.bloom_start || "",
        o.peak_bloom || "",
        o.bloom_end || "",
        String(o.intensity),
        (o.notes || "").replace(/\n/g, " "),
        o.created_at,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `beeyield-bloom-${Date.now()}.csv`;
    a.click();
    toast.success("Bloom CSV exported");
  };

  if (!isOpen && !embedded) return null;

  const kleinBadgeColor =
    selectedCrop.kleinDependence === "Essential"
      ? "bg-rose-500/15 text-rose-700 border-rose-500/30"
      : selectedCrop.kleinDependence === "High"
        ? "bg-amber-500/15 text-amber-800 border-amber-500/30"
        : "bg-emerald-500/15 text-emerald-700 border-emerald-500/30";

  return (
    <div
      className={
        embedded
          ? "w-full space-y-6"
          : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"
      }
    >
      <div className={embedded ? "w-full space-y-6" : "max-w-6xl mx-auto p-6 space-y-6"}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600">
              <Flower2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2 flex-wrap">
                Bloom Phenology &amp; Pollination Synchrony
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                  BBCH · GDD · EPP · BFH
                </span>
              </h1>
              <p className="text-xs text-muted-foreground">
                Peer-reviewed thermal-time bloom models (Delaplane &amp; Mayer 2000 · Klein et al. 2007 · Meier BBCH · Williams EPP)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncGps}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-600" />
              Sync GPS
            </button>
            <button
              type="button"
              onClick={exportMarkdownReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              Export Report (.md)
            </button>
            {!embedded && (
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-lg border border-border hover:border-primary/50 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Connected Pollination & Ceba AI Action Bar */}
        {onTabChange && (
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs text-muted-foreground">
              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                Live Bloom Sync Active:
              </span>{" "}
              {selectedCrop.name} (BBCH {currentBbch} · {intensity}% intensity · GDD {accumulatedGdd}) is linked to Pollination Tools &amp; Ceba AI.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  syncBloomToBridge();
                  onTabChange("pollination-engine");
                }}
                className="px-3 py-1.5 rounded-lg border border-border bg-card hover:border-emerald-500/50 text-xs font-semibold"
              >
                Pollination Planner
              </button>
              <button
                type="button"
                onClick={() => {
                  syncBloomToBridge();
                  onTabChange("precision-drilldown");
                }}
                className="px-3 py-1.5 rounded-lg border border-border bg-card hover:border-emerald-500/50 text-xs font-semibold"
              >
                Drill-Down Grid
              </button>
              <button
                type="button"
                onClick={() => {
                  syncBloomToBridge();
                  onTabChange("pollination-calcs");
                }}
                className="px-3 py-1.5 rounded-lg border border-border bg-card hover:border-emerald-500/50 text-xs font-semibold"
              >
                Pollination Calcs
              </button>
              <button
                type="button"
                onClick={() => {
                  const synced = syncBloomToBridge();
                  onTabChange(
                    "assistant",
                    buildCebaPollinationPrompt({
                      bloom: synced,
                      questionFocus: `Current BBCH ${currentBbch}, GDD ${accumulatedGdd}, ${acreage} acres, ${framesPerHive} frames/hive, avg BFH ${assessment.avgForagingHours}h/day.${
                        siteSnapshot
                          ? ` Site elevation ${siteSnapshot.topography.elevationM}m (${siteSnapshot.topography.landform.replace("_", " ")}, slope ${siteSnapshot.topography.slopePct}% ${siteSnapshot.topography.aspectCardinal}), VPD ${siteSnapshot.vpdKpa.toFixed(2)} kPa, RH ${Math.round(siteSnapshot.relativeHumidityPct)}%, wind gusts ${Math.round(siteSnapshot.windGustsKmh)} km/h, active anomalies: ${siteSnapshot.anomalies.map((a) => a.title).join("; ") || "none"}.`
                          : ""
                      }`,
                    })
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Ask Ceba AI
              </button>
            </div>
          </div>
        )}

        {/* Live Site Microclimate, Copernicus 90m DEM Topography & Anomaly Guard */}
        <SiteMicroclimateTopographyBanner
          latitude={Number.isFinite(Number(anchorLat)) ? Number(anchorLat) : null}
          longitude={Number.isFinite(Number(anchorLng)) ? Number(anchorLng) : null}
          onSnapshotReady={setSiteSnapshot}
        />

        <ColonyHealthPollinationGateCard onTabChange={onTabChange} />

        {/* Spray-Safety Interlock Banner */}
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            assessment.sprayLockStatus === "strict_no_spray"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200"
              : assessment.sprayLockStatus === "buffer_72h"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
          }`}
        >
          {assessment.sprayLockStatus === "strict_no_spray" ? (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
          ) : assessment.sprayLockStatus === "buffer_72h" ? (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
          ) : (
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
          )}
          <div className="space-y-0.5 text-xs">
            <p className="font-bold">{assessment.sprayLockMessage}</p>
            <p className="opacity-85">
              Recommended hive action: {assessment.currentBbch.hiveAction}
            </p>
          </div>
        </div>

        {/* Primary Scientific Controls Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl border border-border bg-card">
          <Field label="Crop Species (12 Peer-Reviewed)">
            <select
              value={cropId}
              onChange={(e) => handleSelectCrop(e.target.value)}
              className="w-full rounded-lg bg-background border border-border px-3 py-2 text-xs font-semibold"
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label={`Accumulated GDD (Base ${selectedCrop.tBaseC}°C)`}>
            <input
              type="number"
              min={0}
              max={1500}
              value={accumulatedGdd}
              onChange={(e) => setAccumulatedGdd(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-lg bg-background border border-border px-3 py-2 text-xs font-mono"
            />
          </Field>

          <Field label="Orchard / Field Acreage">
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={acreage}
              onChange={(e) => setAcreage(Math.max(0.5, Number(e.target.value) || 1))}
              className="w-full rounded-lg bg-background border border-border px-3 py-2 text-xs font-mono"
            />
          </Field>

          <Field label="Colony Strength (Frames/Hive)">
            <select
              value={framesPerHive}
              onChange={(e) => setFramesPerHive(Number(e.target.value))}
              className="w-full rounded-lg bg-background border border-border px-3 py-2 text-xs font-semibold"
            >
              <option value={8}>8 Frames (Standard Min.)</option>
              <option value={10}>10 Frames (Strong Single)</option>
              <option value={16}>16 Frames (BeeYield Double — +30% Force)</option>
            </select>
          </Field>

          <Field label="Region & Coordinates">
            <div className="flex gap-1.5">
              <input
                value={anchorLat}
                onChange={(e) => setAnchorLat(e.target.value)}
                placeholder="Lat"
                className="w-1/2 rounded-lg bg-background border border-border px-2 py-2 text-xs font-mono"
              />
              <input
                value={anchorLng}
                onChange={(e) => setAnchorLng(e.target.value)}
                placeholder="Lng"
                className="w-1/2 rounded-lg bg-background border border-border px-2 py-2 text-xs font-mono"
              />
            </div>
          </Field>
        </div>

        {/* Interactive BBCH 51-69 Phenological Stage Stepper */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                BBCH Universal Phenological Stage (Meier 2001)
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Select observed orchard stage to compute exact GDD countdown, EPP synchrony &amp; spray lockout.
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${kleinBadgeColor}`}>
              Klein et al. (2007): {selectedCrop.kleinDependence} ({selectedCrop.yieldLossWithoutBees} loss w/o bees)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {BBCH_STAGES.map((st) => {
              const active = st.code === currentBbch;
              const isMoveIn = st.code === selectedCrop.placementBbch;
              return (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => handleSelectBbch(st.code)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? "border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/40"
                      : "border-border bg-background hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black text-foreground">
                      BBCH {st.code}
                    </span>
                    {isMoveIn && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700">
                        MOVE-IN
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-semibold text-foreground/90 mt-1 line-clamp-2 leading-tight">
                    {st.name}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{st.openBloomPct}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scientific KPI Summary Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
              <span>Hive Move-In (BBCH {selectedCrop.placementBbch})</span>
              <Clock className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-black text-emerald-600">
              {assessment.daysToMoveIn === 0 ? "ACTIVE NOW" : `${assessment.daysToMoveIn} Days`}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Trigger: {selectedCrop.placementTriggerPct} · Peak in{" "}
              {assessment.daysToPeak === 0 ? "Active" : `${assessment.daysToPeak}d`}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
              <span>EPP × Foraging Synchrony</span>
              <Sun className="w-4 h-4 text-amber-600" />
            </div>
            <p
              className={`text-2xl font-black ${
                assessment.eppRisk === "High"
                  ? "text-rose-600"
                  : assessment.eppRisk === "Moderate"
                    ? "text-amber-600"
                    : "text-emerald-600"
              }`}
            >
              {assessment.synchronyScore}/100 ({assessment.eppRisk} Risk)
            </p>
            <p className="text-[11px] text-muted-foreground">
              EPP: {selectedCrop.eppDays[0]}–{selectedCrop.eppDays[1]} days · Avg {assessment.avgForagingHours} BFH/day
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
              <span>Weather-Adjusted Stocking</span>
              <Layers className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-black text-foreground">
              {assessment.weatherAdjustedHives} Hives
            </p>
            <p className="text-[11px] text-muted-foreground">
              {assessment.recommendedFramesTotal} active frames ({acreage} ac @ {framesPerHive} fr/hive)
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase">
              <span>Thermal Rate (GDD/Day)</span>
              <Thermometer className="w-4 h-4 text-orange-500" />
            </div>
            <p className="text-2xl font-black text-orange-600">
              +{assessment.avgDailyGdd} GDD/d
            </p>
            <p className="text-[11px] text-muted-foreground">
              T_base {selectedCrop.tBaseC}°C · T_upper {selectedCrop.tUpperC}°C · {weatherSource}
            </p>
          </div>
        </div>

        {/* 7-Day Live GDD & Bee-Foraging Hours Chart + Floral Biology Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: 7-Day GDD & BFH Chart + Daily Table */}
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  7-Day Thermal Time (GDD) &amp; Bee-Foraging Hours (BFH)
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {assessment.eppRiskReason}
                </p>
              </div>
              {weatherLoading && <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" />}
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={assessment.forecastRows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar yAxisId="right" dataKey="foragingHours" name="Bee-Foraging Hours (h)" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Line yAxisId="left" type="monotone" dataKey="dailyGdd" name="Daily GDD" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] uppercase text-muted-foreground text-left">
                    <th className="py-1.5 pr-2">Date</th>
                    <th className="py-1.5 pr-2">Temp</th>
                    <th className="py-1.5 pr-2">Wind</th>
                    <th className="py-1.5 pr-2">Rain</th>
                    <th className="py-1.5 pr-2">GDD</th>
                    <th className="py-1.5">BFH / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {assessment.forecastRows.map((row) => (
                    <tr key={row.date}>
                      <td className="py-1.5 pr-2 font-mono">{row.date.slice(5)}</td>
                      <td className="py-1.5 pr-2">
                        {row.tMinC.toFixed(0)}–{row.tMaxC.toFixed(0)}°C
                      </td>
                      <td className="py-1.5 pr-2">
                        <span className="inline-flex items-center gap-1">
                          <Wind className="w-3 h-3 text-muted-foreground" />
                          {row.windMaxKmh.toFixed(0)} km/h
                        </span>
                      </td>
                      <td className="py-1.5 pr-2">
                        <span className="inline-flex items-center gap-1">
                          <Droplets className="w-3 h-3 text-sky-500" />
                          {row.precipMm.toFixed(1)} mm
                        </span>
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-amber-700 font-semibold">
                        +{row.dailyGdd}
                      </td>
                      <td className="py-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.flightStatus === "Optimal"
                              ? "bg-emerald-500/15 text-emerald-700"
                              : row.flightStatus === "Restricted"
                                ? "bg-amber-500/15 text-amber-700"
                                : "bg-rose-500/15 text-rose-700"
                          }`}
                        >
                          {row.foragingHours}h · {row.flightStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Floral Biology, Dichogamy & Citations */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
                Floral Biology &amp; Pollination Mechanics
              </p>
              <h2 className="text-base font-bold text-foreground">
                {selectedCrop.name}{" "}
                <span className="text-xs italic font-normal text-muted-foreground">
                  ({selectedCrop.scientificName})
                </span>
              </h2>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">Nectar &amp; Pollen Profile: </span>
                <span className="text-muted-foreground">{selectedCrop.nectarProfile}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">Visits Required: </span>
                <span className="text-muted-foreground">{selectedCrop.visitsPerFlower}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">Peak Foraging Window: </span>
                <span className="text-muted-foreground">{selectedCrop.peakForagingWindow}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">Pollenizer Layout (UC ANR / FAO): </span>
                <span className="text-muted-foreground">{selectedCrop.pollenizerRatio}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">Pallet Spacing (Delaplane &amp; Mayer): </span>
                <span className="text-muted-foreground">{selectedCrop.palletSpacing}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="font-bold text-foreground">East Africa / Seasonal Window: </span>
                <span className="text-muted-foreground">{selectedCrop.eastAfricaSeason}</span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {selectedCrop.floralBiologyNotes}
            </p>

            {/* Avocado Synchronous Dichogamy Matrix (Davenport 1986; Ish-Am 1998) */}
            {selectedCrop.dichogamy && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2 text-xs">
                <p className="font-bold text-emerald-800 dark:text-emerald-300">
                  Synchronous Protogynous Dichogamy (Type A × Type B)
                </p>
                <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                  <div className="p-2 rounded-lg bg-background border border-border">
                    <p className="font-bold text-foreground">{selectedCrop.dichogamy.typeALabel}</p>
                    <p className="text-muted-foreground">{selectedCrop.dichogamy.typeAMorning}</p>
                    <p className="text-muted-foreground">{selectedCrop.dichogamy.typeAAfternoon}</p>
                  </div>
                  <div className="p-2 rounded-lg bg-background border border-border">
                    <p className="font-bold text-foreground">{selectedCrop.dichogamy.typeBLabel}</p>
                    <p className="text-muted-foreground">{selectedCrop.dichogamy.typeBMorning}</p>
                    <p className="text-muted-foreground">{selectedCrop.dichogamy.typeBAfternoon}</p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  <strong>Optimal Temp:</strong> {selectedCrop.dichogamy.optimalTempC}.{" "}
                  {selectedCrop.dichogamy.coolDisruptionNote}
                </p>
              </div>
            )}

            {/* Peer-Reviewed Citations */}
            <div className="pt-2 border-t border-border space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5" />
                Peer-Reviewed Sources
              </p>
              <ul className="space-y-1 text-[11px] text-muted-foreground">
                {selectedCrop.citations.map((cite) => (
                  <li key={cite}>• {cite}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Yield-Lift Biophysics Simulator + Pollination Contract Audit */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Interactive Yield, Spatial Decay & Competition Simulator */}
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                  Garibaldi (2013/2016) · Cunningham (2016) · Klein (2007)
                </p>
                <h2 className="text-sm font-bold text-foreground">
                  Yield-Achievement, Spatial Decay &amp; Competitive Bloom Simulator
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDeployedHives(assessment.weatherAdjustedHives)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 text-[11px] font-bold"
              >
                Auto-Set Optimal ({assessment.weatherAdjustedHives} Hives)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label={`Hives Deployed (${deployedHives} hives)`}>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={deployedHives}
                  onChange={(e) => setDeployedHives(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg bg-background border border-border px-3 py-1.5 text-xs font-mono"
                />
              </Field>
              <Field label={`Max Tree Distance (${maxTreeDistanceM} m · λ=${selectedCrop.decayLambdaM} m)`}>
                <input
                  type="range"
                  min={50}
                  max={500}
                  step={10}
                  value={maxTreeDistanceM}
                  onChange={(e) => setMaxTreeDistanceM(Number(e.target.value))}
                  className="w-full mt-2 accent-emerald-600"
                />
              </Field>
              <Field label="Competing Flora / Weeds">
                <select
                  value={competitiveBloom}
                  onChange={(e) => setCompetitiveBloom(e.target.value as CompetitiveBloomLevel)}
                  className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="low">Low (Mowed / Weed-Free)</option>
                  <option value="moderate">Moderate (Border Flora)</option>
                  <option value="high">High (Citrus / Wildflowers Nearby)</option>
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Pollination Saturation</p>
                <p className={`text-xl font-black mt-0.5 ${yieldPlan.pollinationSaturationPct >= 85 ? "text-emerald-600" : yieldPlan.pollinationSaturationPct >= 65 ? "text-amber-600" : "text-rose-600"}`}>
                  {yieldPlan.pollinationSaturationPct}%
                </p>
                <p className="text-[10px] text-muted-foreground">Spatial: {yieldPlan.spatialRetentionPct}%</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Predicted Yield Lift</p>
                <p className="text-xl font-black text-emerald-600 mt-0.5">
                  +{(yieldPlan.yieldGainKg / 1000).toFixed(1)} t
                </p>
                <p className="text-[10px] text-muted-foreground">+{yieldPlan.yieldLiftPct}% vs. no bees</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Est. Revenue Lift</p>
                <p className="text-xl font-black text-amber-600 mt-0.5">
                  ${yieldPlan.revenueLiftUsd.toLocaleString()}
                </p>
                <p className="text-[10px] text-muted-foreground">≈ KES {yieldPlan.revenueLiftKes.toLocaleString()}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Surplus Honey / Drops</p>
                <p className="text-xl font-black text-foreground mt-0.5">
                  {yieldPlan.surplusHoneyKg} kg
                </p>
                <p className="text-[10px] text-muted-foreground">{yieldPlan.recommendedDrops} pallet drop{yieldPlan.recommendedDrops === 1 ? "" : "s"}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-xl border border-border bg-background">
                <span className="font-bold text-foreground">Spatial Coverage: </span>
                <span className="text-muted-foreground">{yieldPlan.spatialAdvice}</span>
              </div>
              <div className="p-2.5 rounded-xl border border-border bg-background">
                <span className="font-bold text-foreground">Foraging Fidelity &amp; Competition: </span>
                <span className="text-muted-foreground">{yieldPlan.competitionAdvice}</span>
              </div>
            </div>
          </div>

          {/* Right: Farmer + Beekeeper Pollination Contract Audit Checklist */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
                  UC ANR · FAO · ICIPE Standards
                </p>
                <h2 className="text-sm font-bold text-foreground">
                  Pollination Contract &amp; Field Audit
                </h2>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-600">
                {Object.values(checkedAudits).filter(Boolean).length}/{POLLINATION_CONTRACT_CHECKLIST.length} Ready
              </span>
            </div>

            <div className="space-y-2">
              {POLLINATION_CONTRACT_CHECKLIST.map((item) => {
                const checked = Boolean(checkedAudits[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleAuditItem(item.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 ${
                      checked
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : "border-border bg-background hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="mt-0.5 accent-emerald-600 pointer-events-none"
                    />
                    <div className="space-y-0.5 text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-foreground">{item.title}</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {item.role}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug">{item.detail}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Field Observation Logger & Ceba AI Briefing */}
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Log Field Bloom Observation &amp; Run CEBA AI Phenology Briefing
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Records link directly to your saved pollination runs and export cleanly to CSV.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={runAI}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs disabled:opacity-50"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Run CEBA AI Briefing
              </button>
              <button
                type="button"
                onClick={saveObs}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Save Observation
              </button>
              {obs.length > 0 && (
                <button
                  type="button"
                  onClick={exportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export CSV ({obs.length})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Field label="Region / Apiary">
              <input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label="Observed On">
              <input
                type="date"
                value={observedOn}
                onChange={(e) => setObservedOn(e.target.value)}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label="Bloom Start">
              <input
                type="date"
                value={bloomStart}
                onChange={(e) => setBloomStart(e.target.value)}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label="Peak Bloom">
              <input
                type="date"
                value={peakBloom}
                onChange={(e) => setPeakBloom(e.target.value)}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label="Bloom End">
              <input
                type="date"
                value={bloomEnd}
                onChange={(e) => setBloomEnd(e.target.value)}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label={`Bloom Intensity (${intensity}%)`}>
              <input
                type="range"
                min={0}
                max={100}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                className="w-full mt-2 accent-amber-500"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Linked Pollination Run (Optional)">
              <select
                value={selectedRunId}
                onChange={(e) => {
                  setSelectedRunId(e.target.value);
                  setSelectedVersionId("current");
                }}
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              >
                <option value="">Standalone observation</option>
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.crop} ({r.created_at.slice(0, 10)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Zone / Block Label">
              <input
                value={zoneLabel}
                onChange={(e) => setZoneLabel(e.target.value)}
                placeholder="e.g., Block B — Hass/Fuerte Row 4"
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
            <Field label="Field Notes">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Competing weeds, morning bee count, spray cutoff..."
                className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
              />
            </Field>
          </div>

          {versions.length > 0 && (
            <div className="max-w-xs">
              <Field label="Run Version">
                <select
                  value={selectedVersionId}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className="w-full rounded-lg bg-background border border-border px-2.5 py-1.5 text-xs"
                >
                  <option value="current">Current version</option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          {aiText && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
              <MarkdownRenderer content={aiText} />
            </div>
          )}

          {obs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-border">
              <h3 className="text-xs font-bold text-foreground">
                Saved Field Observations ({obs.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {obs.slice(0, 6).map((o) => (
                  <div
                    key={o.id}
                    className="p-3 rounded-xl border border-border bg-muted/20 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-foreground">
                      <span>{o.crop}</span>
                      <span className="font-mono text-[11px] text-amber-600">{o.intensity}%</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {o.region} · {o.observed_on}
                      {o.zone_label ? ` · ${o.zone_label}` : ""}
                    </p>
                    {o.notes && <p className="text-[11px] text-foreground/80 line-clamp-2">{o.notes}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
