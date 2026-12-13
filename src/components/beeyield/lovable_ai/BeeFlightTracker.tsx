import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Compass,
  Info,
  Loader2,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDeviceId } from "@/hooks/use-device-id";
import { useApiaries } from "@/hooks/useApiaries";
import { beeyieldService } from "@/services/beeyieldService";
import { getLastSyncedGps } from "@/services/gpsSyncService";
import { saveSharedPollinationContext } from "@/lib/pollinationPhenologyAndReports";
import {
  deleteFlightObservation,
  ENTRANCE_BEHAVIOR_OPTIONS,
  evaluateFlightObservation,
  fetchLiveFlightWeather,
  FLIGHT_OBS_UPDATED_EVENT,
  loadFlightObservations,
  persistFlightObservation,
  type EntranceBehaviorTag,
  type LiveFlightWeatherContext,
  type SavedFlightObservation,
} from "@/lib/flightAnomalyEngine";
import { toast } from "sonner";

const COMPASS_DIRS = [
  { label: "N (0°)", deg: 0 },
  { label: "NE (45°)", deg: 45 },
  { label: "E (90°)", deg: 90 },
  { label: "SE (135°)", deg: 135 },
  { label: "S (180°)", deg: 180 },
  { label: "SW (225°)", deg: 225 },
  { label: "W (270°)", deg: 270 },
  { label: "NW (315°)", deg: 315 },
];

export default function BeeFlightTracker({
  isOpen,
  onClose,
  embedded = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
}) {
  const deviceId = useDeviceId();
  const { data: apiaries = [] } = useApiaries();

  const [logs, setLogs] = useState<SavedFlightObservation[]>([]);
  const [userHives, setUserHives] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedHiveOption, setSelectedHiveOption] = useState("__custom__");
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  // Real hive / GPS / live weather state (no fake hardcoded defaults)
  const [hiveLabel, setHiveLabel] = useState("");
  const [hiveLat, setHiveLat] = useState("");
  const [hiveLng, setHiveLng] = useState("");
  const [weatherSummary, setWeatherSummary] = useState("");
  const [liveWeather, setLiveWeather] = useState<LiveFlightWeatherContext | null>(null);
  const [fetchingWeather, setFetchingWeather] = useState(false);

  // Dual-button field counter (15s / 30s / 60s) + manual override
  const [sampleWindowSec, setSampleWindowSec] = useState<15 | 30 | 60>(60);
  const [returningTaps, setReturningTaps] = useState(0);
  const [pollenTaps, setPollenTaps] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [counting, setCounting] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [bpm, setBpm] = useState(0);
  const [pollen, setPollen] = useState(0);
  const [exitingBpm, setExitingBpm] = useState("");
  const [behaviorTag, setBehaviorTag] = useState<EntranceBehaviorTag>("normal_foraging");
  const [distance, setDistance] = useState(500);
  const [flightBearingDeg, setFlightBearingDeg] = useState(90);
  const [florage, setFlorage] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const timerStartRef = useRef<number | null>(null);
  const carriedElapsedRef = useRef<number>(0);
  const returningTapsRef = useRef<number>(0);
  const pollenTapsRef = useRef<number>(0);

  useEffect(() => {
    returningTapsRef.current = returningTaps;
    pollenTapsRef.current = pollenTaps;
  }, [returningTaps, pollenTaps]);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    let active = true;
    beeyieldService
      .getHives()
      .then((rows: any[]) => {
        if (!active || !Array.isArray(rows) || rows.length === 0) return;
        const mapped = rows.map((h, i) => ({
          id: String(h.id || i),
          name: String(h.name || h.hive_code || `Hive ${i + 1}`),
        }));
        setUserHives(mapped);
        setSelectedHiveOption((cur) => (cur === "__custom__" ? mapped[0].name : cur));
        setHiveLabel((cur) => cur || mapped[0].name);
      })
      .catch(() => {
        // Offline or unauthenticated — keep custom input
      });
    return () => {
      active = false;
    };
  }, [isOpen, embedded]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    const list = await loadFlightObservations(deviceId, 40);
    setLogs(list);
    setLoading(false);
  }, [deviceId]);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    fetchLogs();
    window.addEventListener(FLIGHT_OBS_UPDATED_EVENT, fetchLogs);
    return () => window.removeEventListener(FLIGHT_OBS_UPDATED_EVENT, fetchLogs);
  }, [isOpen, embedded, fetchLogs]);

  // Auto-populate real user apiary/GPS coordinates when opening the tracker
  useEffect(() => {
    if (!isOpen && !embedded) return;
    const syncedGps = getLastSyncedGps();
    const firstApiary = apiaries[0];
    if (!hiveLabel) {
      setHiveLabel(firstApiary?.name ? `${firstApiary.name} — Hive 1` : "Hive 1");
    }
    if (!hiveLat && !hiveLng) {
      const lat = firstApiary?.latitude ?? syncedGps?.latitude;
      const lng = firstApiary?.longitude ?? syncedGps?.longitude;
      if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && !(Number(lat) === 0 && Number(lng) === 0)) {
        setHiveLat(Number(lat).toFixed(5));
        setHiveLng(Number(lng).toFixed(5));
      }
    }
  }, [isOpen, embedded, apiaries, hiveLabel, hiveLat, hiveLng]);

  const handleSyncLiveWeather = useCallback(async () => {
    const lat = Number(hiveLat);
    const lng = Number(hiveLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      toast.error("Enter or GPS-lock apiary coordinates first to load real weather.");
      return;
    }
    setFetchingWeather(true);
    try {
      const wx = await fetchLiveFlightWeather(lat, lng);
      setLiveWeather(wx);
      setWeatherSummary(wx.summaryText);
      toast.success(`Live weather loaded: ${wx.summaryText}`);
    } catch {
      toast.error("Could not fetch Open-Meteo live weather.");
    } finally {
      setFetchingWeather(false);
    }
  }, [hiveLat, hiveLng]);

  const captureBrowserGps = () => {
    if (!navigator.geolocation) {
      toast.error("Browser geolocation is unavailable on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setHiveLat(lat.toFixed(5));
        setHiveLng(lng.toFixed(5));
        try {
          const wx = await fetchLiveFlightWeather(lat, lng);
          setLiveWeather(wx);
          setWeatherSummary(wx.summaryText);
          toast.success(`GPS & live weather locked (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        } catch {
          toast.success(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        }
      },
      () => toast.error("Location permission denied — enter coordinates manually.")
    );
  };

  // Drift-free field timer — uses refs so rapid button taps never restart the interval
  useEffect(() => {
    if (!counting) return;
    timerStartRef.current = Date.now();
    const interval = window.setInterval(() => {
      if (timerStartRef.current == null) return;
      const total = carriedElapsedRef.current + (Date.now() - timerStartRef.current) / 1000;
      if (total >= sampleWindowSec) {
        carriedElapsedRef.current = sampleWindowSec;
        setElapsedSec(sampleWindowSec);
        setCounting(false);
        const factor = 60 / sampleWindowSec;
        const finalBpm = Math.round(returningTapsRef.current * factor);
        const finalPollen = Math.min(finalBpm, Math.round(pollenTapsRef.current * factor));
        setBpm(finalBpm);
        setPollen(finalPollen);
        toast.success(`${sampleWindowSec}s count complete: ${finalBpm} bees/min (${finalPollen} with pollen)`);
      } else {
        setElapsedSec(Math.floor(total));
      }
    }, 200);
    return () => {
      if (timerStartRef.current != null) {
        carriedElapsedRef.current = Math.min(
          sampleWindowSec,
          carriedElapsedRef.current + (Date.now() - timerStartRef.current) / 1000
        );
        timerStartRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [counting, sampleWindowSec]);

  const resetCounter = (newWindow?: 15 | 30 | 60) => {
    setCounting(false);
    timerStartRef.current = null;
    carriedElapsedRef.current = 0;
    setElapsedSec(0);
    setReturningTaps(0);
    setPollenTaps(0);
    setManualMode(false);
    if (newWindow) setSampleWindowSec(newWindow);
  };

  const scaleTaps = (taps: number) => {
    if (taps === 0) return 0;
    const sec = counting
      ? Math.max(5, elapsedSec || 1)
      : elapsedSec > 0
      ? elapsedSec
      : sampleWindowSec;
    return Math.round((taps / sec) * 60);
  };

  const effectiveBpm = manualMode ? bpm : scaleTaps(returningTaps);
  const effectivePollen = Math.min(effectiveBpm, manualMode ? pollen : scaleTaps(pollenTaps));

  const previousBaselineBpm = useMemo(() => {
    const sameHive = logs.filter(
      (l) => l.hive_label.toLowerCase() === hiveLabel.trim().toLowerCase() && l.bees_per_minute > 0
    );
    if (sameHive.length === 0) return null;
    const vals = sameHive.slice(0, 5).map((l) => l.bees_per_minute).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  }, [logs, hiveLabel]);

  const evaluation = useMemo(
    () =>
      evaluateFlightObservation({
        hiveLabel,
        beesPerMinute: effectiveBpm,
        pollenLoads: effectivePollen,
        exitingPerMinute: exitingBpm.trim() !== "" ? Number(exitingBpm) : null,
        sampleDurationSec: manualMode ? 60 : Math.max(1, elapsedSec || sampleWindowSec),
        targetWindowSec: sampleWindowSec,
        isManualEntry: manualMode,
        behaviorTag,
        flightDistanceM: distance,
        flightBearingDeg,
        florageSource: florage,
        weatherSummary,
        weather: liveWeather ?? undefined,
        hiveLat: hiveLat ? Number(hiveLat) : null,
        hiveLng: hiveLng ? Number(hiveLng) : null,
        notes,
        previousBaselineBpm,
      }),
    [
      hiveLabel,
      effectiveBpm,
      effectivePollen,
      exitingBpm,
      manualMode,
      elapsedSec,
      sampleWindowSec,
      behaviorTag,
      distance,
      flightBearingDeg,
      florage,
      weatherSummary,
      liveWeather,
      hiveLat,
      hiveLng,
      notes,
      previousBaselineBpm,
    ]
  );

  const handleSave = async () => {
    if (!evaluation.isPlausible) {
      toast.error(evaluation.blockingErrors[0] || "Fix validation issues before saving.");
      return;
    }
    setSaving(true);
    const { record, errorMessage } = await persistFlightObservation({
      deviceId,
      input: {
        hiveLabel,
        beesPerMinute: effectiveBpm,
        pollenLoads: effectivePollen,
        exitingPerMinute: exitingBpm.trim() !== "" ? Number(exitingBpm) : null,
        sampleDurationSec: manualMode ? 60 : Math.max(1, elapsedSec || sampleWindowSec),
        behaviorTag,
        flightDistanceM: distance,
        flightBearingDeg,
        florageSource: florage,
        weatherSummary,
        weather: liveWeather ?? undefined,
        hiveLat: hiveLat ? Number(hiveLat) : null,
        hiveLng: hiveLng ? Number(hiveLng) : null,
        notes,
      },
      evaluation,
    });

    if (behaviorTag === "normal_foraging" && effectiveBpm > 0) {
      saveSharedPollinationContext({ observedBpm: effectiveBpm });
    }

    setSaving(false);
    setShowAdd(false);
    setNotes("");
    resetCounter();
    fetchLogs();

    if (record.syncStatus === "local_only") {
      toast.warning(`Saved locally on device (${effectiveBpm} bpm). Cloud sync pending: ${errorMessage || "offline"}`);
    } else {
      toast.success(`Saved verified observation (${effectiveBpm} bpm, ${evaluation.pollenForagingRatioPct}% pollen)`);
    }
  };

  const deleteLog = async (id: string) => {
    await deleteFlightObservation(deviceId, id);
    setLogs((prev) => prev.filter((l) => l.id !== id));
    toast.success("Observation removed");
  };

  const chartData = useMemo(
    () =>
      [...logs]
        .reverse()
        .slice(-14)
        .map((l) => ({
          time: new Date(l.observed_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
          bpm: l.bees_per_minute,
          pollen: l.pollen_loads,
        })),
    [logs]
  );

  const avgBpm = logs.length
    ? Math.round(logs.reduce((s, l) => s + l.bees_per_minute, 0) / logs.length)
    : 0;
  const avgPollenRatio = logs.length
    ? Math.round(
        logs.reduce(
          (s, l) => s + (l.bees_per_minute > 0 ? (l.pollen_loads / l.bees_per_minute) * 100 : 0),
          0
        ) / logs.length
      )
    : 0;
  const anomalyLogCount = logs.filter(
    (l) =>
      (l.anomalies && l.anomalies.length > 0) ||
      (l.ai_insights && /CRITICAL|WARNING|Robbing|Swarm|Pesticide|Low Pollen/i.test(l.ai_insights))
  ).length;

  if (!isOpen && !embedded) return null;

  const secondsLeft = Math.max(0, sampleWindowSec - elapsedSec);

  const content = (
    <motion.div
      initial={embedded ? false : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className={
        embedded
          ? "w-full bg-card border border-border rounded-2xl flex flex-col overflow-hidden"
          : "w-full max-w-4xl max-h-[90vh] bg-card border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      }
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/30">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">
              Bee Flight &amp; Activity Tracker
            </h2>
            <p className="text-xs text-muted-foreground">
              Realistic entrance counter, Pollen Foraging Ratio &amp; live anomaly checks (synced to Flight Map)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAdd ? "Close Form" : "Add Observation"}
          </button>
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-muted/40 border border-border rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Observations
            </div>
            <div className="text-xl font-bold text-foreground mt-0.5">{logs.length}</div>
          </div>
          <div className="bg-muted/40 border border-border rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Avg Returning
            </div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">
              {avgBpm} <span className="text-xs font-normal text-muted-foreground">bees/min</span>
            </div>
          </div>
          <div className="bg-muted/40 border border-border rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Avg Pollen Ratio
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {avgPollenRatio}%
            </div>
          </div>
          <div className="bg-muted/40 border border-border rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Flagged Anomalies
            </div>
            <div className="text-xl font-bold text-foreground mt-0.5">{anomalyLogCount}</div>
          </div>
        </div>

        {/* Guided Add Observation Form */}
        {showAdd && (
          <div className="bg-muted/30 border border-amber-500/35 rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground">
                Log Scientifically Validated Entrance Observation
              </h3>
              <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${evaluation.activityBand.tone}`}>
                {evaluation.activityBand.label}
              </span>
            </div>

            {/* Quick Field SOP */}
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs text-muted-foreground flex items-start gap-2">
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <span>
                Stand <strong className="text-foreground">beside</strong> the hive entrance (08:30–11:30 or 14:30–16:30). Pick <strong className="text-foreground">15s</strong> for heavy traffic or <strong className="text-foreground">60s</strong> for calm hives. Tap <strong className="text-foreground">+1 With Pollen</strong> for bees carrying pollen loads so pollen never exceeds returning count.
              </span>
            </div>

            {/* Dual Counter Panel */}
            <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {([15, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => resetCounter(sec)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                        sampleWindowSec === sec
                          ? "bg-emerald-600 text-white border-emerald-500"
                          : "bg-background border-border text-muted-foreground"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                  <span className="text-xs font-mono text-muted-foreground ml-1">
                    {counting ? `${secondsLeft}s remaining` : `${elapsedSec}/${sampleWindowSec}s`}
                  </span>
                </div>
                <div className="text-xs font-mono font-bold text-foreground">
                  {effectiveBpm} bees/min · {effectivePollen} pollen ({evaluation.pollenForagingRatioPct}%)
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setManualMode(false);
                    if (!counting && secondsLeft === 0) resetCounter();
                    setReturningTaps((c) => c + 1);
                    if (!counting) setCounting(true);
                  }}
                  className="h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  +1 Returning Bee ({returningTaps - pollenTaps})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualMode(false);
                    if (!counting && secondsLeft === 0) resetCounter();
                    setReturningTaps((c) => c + 1);
                    setPollenTaps((p) => p + 1);
                    if (!counting) setCounting(true);
                  }}
                  className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  +1 Returning WITH Pollen ({pollenTaps})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCounting((c) => !c)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold inline-flex items-center gap-1"
                >
                  {counting ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {counting ? "Pause" : "Start Timer"}
                </button>
                <button
                  type="button"
                  onClick={() => resetCounter()}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!manualMode) {
                      setBpm(effectiveBpm);
                      setPollen(effectivePollen);
                    }
                    setManualMode((m) => !m);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                    manualMode
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                      : "border-border bg-background text-foreground"
                  }`}
                >
                  {manualMode ? "Using Manual Numbers" : "Enter Numbers Manually"}
                </button>
              </div>
            </div>

            {/* Structured Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Target Hive
                </label>
                {userHives.length > 0 ? (
                  <div className="space-y-1.5">
                    <select
                      value={selectedHiveOption}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSelectedHiveOption(v);
                        if (v !== "__custom__") setHiveLabel(v);
                      }}
                      className="w-full h-9 px-2.5 rounded-xl bg-background border border-border text-xs text-foreground"
                    >
                      {userHives.map((h) => (
                        <option key={h.id} value={h.name}>
                          {h.name}
                        </option>
                      ))}
                      <option value="__custom__">+ Custom hive name...</option>
                    </select>
                    {selectedHiveOption === "__custom__" && (
                      <input
                        value={hiveLabel}
                        onChange={(e) => setHiveLabel(e.target.value)}
                        placeholder="e.g. Kibwezi KTBH-04"
                        className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    value={hiveLabel}
                    onChange={(e) => setHiveLabel(e.target.value)}
                    placeholder="e.g. Kibwezi KTBH-04"
                    className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground"
                  />
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Observed Entrance Behavior
                </label>
                <select
                  value={behaviorTag}
                  onChange={(e) => setBehaviorTag(e.target.value as EntranceBehaviorTag)}
                  className="w-full h-9 px-2.5 rounded-xl bg-background border border-border text-xs text-foreground"
                >
                  {ENTRANCE_BEHAVIOR_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Live Weather
                  </label>
                  <button
                    type="button"
                    onClick={handleSyncLiveWeather}
                    disabled={fetchingWeather}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    {fetchingWeather ? <Loader2 className="w-3 h-3 animate-spin" /> : <CloudSun className="w-3 h-3" />}
                    Auto-Fill
                  </button>
                </div>
                <input
                  value={weatherSummary}
                  onChange={(e) => setWeatherSummary(e.target.value)}
                  placeholder="Click Auto-Fill for Open-Meteo"
                  className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground"
                />
              </div>

              {manualMode && (
                <>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Returning Bees / min
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={bpm}
                      onChange={(e) => {
                        const next = Math.max(0, Number(e.target.value) || 0);
                        setBpm(next);
                        if (pollen > next) setPollen(next);
                      }}
                      className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-mono text-foreground"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Pollen Loads / min (≤ {bpm})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={bpm}
                      value={pollen}
                      onChange={(e) => setPollen(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-mono text-foreground"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Exiting / min (optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={exitingBpm}
                  onChange={(e) => setExitingBpm(e.target.value)}
                  placeholder="For swarm outflow check"
                  className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-mono text-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Forage Bearing &amp; Distance (m)
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={flightBearingDeg}
                    onChange={(e) => setFlightBearingDeg(Number(e.target.value))}
                    className="w-1/2 h-9 px-2 rounded-xl bg-background border border-border text-xs text-foreground"
                  >
                    {COMPASS_DIRS.map((d) => (
                      <option key={d.deg} value={d.deg}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={6000}
                    step={50}
                    value={distance}
                    onChange={(e) => setDistance(Math.max(0, Number(e.target.value) || 0))}
                    className="w-1/2 h-9 px-2.5 rounded-xl bg-background border border-border text-xs font-mono text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Primary Flora / Crop
                </label>
                <input
                  value={florage}
                  onChange={(e) => setFlorage(e.target.value)}
                  placeholder="e.g. Acacia, Mango, Sunflower"
                  className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground"
                />
              </div>
            </div>

            {/* GPS Coordinates */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                  Hive Latitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={hiveLat}
                  onChange={(e) => setHiveLat(e.target.value)}
                  placeholder="-2.4078"
                  className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                  Hive Longitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={hiveLng}
                  onChange={(e) => setHiveLng(e.target.value)}
                  placeholder="37.9658"
                  className="w-full h-8 px-2.5 rounded-lg bg-background border border-border text-xs font-mono text-foreground"
                />
              </div>
              <button
                type="button"
                onClick={captureBrowserGps}
                className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Use Device GPS + Weather
              </button>
            </div>

            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (pollen color, shade, ants, nearby spraying)..."
              className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs text-foreground"
            />

            {/* Pre-save Validation & Anomaly Preview */}
            {evaluation.blockingErrors.length > 0 && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                  Fix unrealistic entries before saving:
                </div>
                {evaluation.blockingErrors.map((err) => (
                  <div key={err}>• {err}</div>
                ))}
              </div>
            )}

            {evaluation.anomalies.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Anomalies Detected ({evaluation.anomalies.length})
                </div>
                {evaluation.anomalies.map((a) => (
                  <div
                    key={a.code}
                    className={`rounded-xl border p-2.5 text-xs ${
                      a.severity === "critical"
                        ? "border-red-500/35 bg-red-500/10"
                        : a.severity === "warning"
                        ? "border-amber-500/35 bg-amber-500/10"
                        : "border-sky-500/30 bg-sky-500/10"
                    }`}
                  >
                    <div className="font-bold text-foreground">{a.title}</div>
                    <div className="text-muted-foreground mt-0.5">{a.impact}</div>
                    <div className="text-foreground font-medium mt-0.5">Action: {a.action}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Plausible observation · No biosecurity or weather-mismatch anomalies detected.</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3.5 py-2 rounded-xl text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !evaluation.isPlausible}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Verified Observation"}
              </button>
            </div>
          </div>
        )}

        {/* Activity Trend Chart */}
        {chartData.length > 1 && (
          <div className="bg-muted/30 border border-border rounded-2xl p-4">
            <div className="text-xs font-bold text-foreground mb-3">
              Flight Activity &amp; Pollen Return Trend
            </div>
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="bpm"
                  name="Returning Bees/Min"
                  stroke="#f59e0b"
                  fill="#f59e0b"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="pollen"
                  name="Pollen Loads/Min"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Observation Ledger */}
        {loading ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Activity className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-foreground">No flight observations logged yet</p>
            <p className="text-xs mt-1">
              Click <strong className="text-foreground">Add Observation</strong> to run a guided 15s/30s/60s entrance count with live anomaly checks.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map((l) => {
              const pfr =
                l.bees_per_minute > 0
                  ? Math.round((l.pollen_loads / l.bees_per_minute) * 100)
                  : 0;
              return (
                <div
                  key={l.id}
                  className="bg-muted/30 border border-border rounded-xl p-3 flex items-start justify-between gap-3"
                >
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-foreground">{l.hive_label}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono font-bold">
                        {l.bees_per_minute} bpm
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-mono font-bold">
                        {l.pollen_loads} pollen ({pfr}%)
                      </span>
                      {l.flight_distance_m != null && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Compass className="w-3 h-3" />
                          {l.flight_distance_m}m
                        </span>
                      )}
                      {l.weather && <span className="text-muted-foreground">· {l.weather}</span>}
                    </div>
                    {l.florage_source && (
                      <div className="text-xs text-muted-foreground">Flora: {l.florage_source}</div>
                    )}
                    {l.ai_insights && (
                      <div className="text-xs text-foreground/90 flex items-start gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{l.ai_insights}</span>
                      </div>
                    )}
                    {l.notes && (
                      <div className="text-[11px] text-muted-foreground italic">{l.notes}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(l.observed_at).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteLog(l.id)}
                      className="p-1 text-muted-foreground hover:text-destructive"
                      title="Delete observation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      {content}
    </div>
  );
}
