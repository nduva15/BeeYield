import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  Camera,
  CheckCircle2,
  CloudRain,
  Cpu,
  Gauge,
  Loader2,
  MapPin,
  ShieldCheck,
  Sprout,
  Video,
} from "lucide-react";
import { SCIENTIFIC_CROPS } from "@/lib/pollinationScience";
import {
  computeHealthAdjustedYieldImpact,
  evaluateColonyPollinationHealth,
  fetchFarmMicroclimate,
  type FarmMicroclimateSnapshot,
  type MultimodalColonyHealthSnapshot,
} from "@/lib/healthPollinationBridge";
import { AFRICAN_REGIONS_LIST } from "@/lib/africanRegionsPollination";

const FARM_PRESETS = AFRICAN_REGIONS_LIST.map((r) => ({
  label: r.regionName.replace("East African & ", "EA ").replace("East Africa ", "EA ").replace("East African ", "EA "),
  lat: r.sampleCoords.lat,
  lon: r.sampleCoords.lon,
}));

type ScenarioId =
  | "healthy_grade_a"
  | "varroa_dwv"
  | "queenless_brood_break"
  | "hive_air_nosema"
  | "dryland_heat"
  | "mid_bloom_swarm";

interface HealthScenario {
  id: ScenarioId;
  label: string;
  shortTag: string;
  detectedBy: string;
  snapshot: MultimodalColonyHealthSnapshot;
  ambientTempC: number;
}

const HEALTH_SCENARIOS: HealthScenario[] = [
  {
    id: "healthy_grade_a",
    label: "Verified Grade-A Colony",
    shortTag: "Optimal SLA",
    detectedBy: "BeeSound + FrameSense + BeeTrack + ApiSense",
    ambientTempC: 26,
    snapshot: {
      sound: { available: true, healthIndex: 92, queenlessRoaringProb: 0.04 },
      vision: { available: true, framesOfBees: 8, broodAreaPct: 44, eggsConfirmed: true, varroaIlePct: 0.6, dwvProb: 0.03 },
      entrance: { available: true, inRateBpm: 58, outRateBpm: 56, pollenForagingRatio: 0.31, fai: 1.05, behaviorState: "active_foraging" },
      iot: { available: true, broodTempC: 34.8, thermoregulationIndex: 0.93, ambientTempC: 26, windKmh: 9 },
    },
  },
  {
    id: "varroa_dwv",
    label: "Unchecked Varroa (3.8% ILE) + DWV",
    shortTag: "Pathogen Drag",
    detectedBy: "BeeVision Stage-2 Micro-Verifier",
    ambientTempC: 26,
    snapshot: {
      sound: { available: true, healthIndex: 62 },
      vision: { available: true, framesOfBees: 7, broodAreaPct: 26, varroaIlePct: 3.8, dwvProb: 0.81 },
      entrance: { available: true, inRateBpm: 32, outRateBpm: 34, pollenForagingRatio: 0.14, fai: 0.68, behaviorState: "active_foraging" },
      iot: { available: true, broodTempC: 34.1, thermoregulationIndex: 0.82, ambientTempC: 26, windKmh: 9 },
    },
  },
  {
    id: "queenless_brood_break",
    label: "Queenless / Brood Break",
    shortTag: "Pollen Collapse",
    detectedBy: "BeeSound Roaring + ApiSense TI < 0.65",
    ambientTempC: 26,
    snapshot: {
      sound: { available: true, healthIndex: 48, queenlessRoaringProb: 0.88 },
      vision: { available: true, framesOfBees: 7, broodAreaPct: 12, eggsConfirmed: false, varroaIlePct: 1.0 },
      entrance: { available: true, inRateBpm: 26, outRateBpm: 27, pollenForagingRatio: 0.06, fai: 0.58, behaviorState: "active_foraging" },
      iot: { available: true, broodTempC: 32.6, thermoregulationIndex: 0.58, ambientTempC: 26, windKmh: 9 },
    },
  },
  {
    id: "hive_air_nosema",
    label: "Sub-Clinical Nosema & Chalkbrood",
    shortTag: "Early Hive-Air",
    detectedBy: "ApiSense VOC + Temp Quantiles (Stasiowska 2026)",
    ambientTempC: 26,
    snapshot: {
      sound: { available: true, healthIndex: 68 },
      vision: { available: true, framesOfBees: 7.5, broodAreaPct: 28, varroaIlePct: 1.1 },
      entrance: { available: true, inRateBpm: 35, outRateBpm: 37, pollenForagingRatio: 0.16, fai: 0.72, behaviorState: "active_foraging" },
      iot: { available: true, broodTempC: 33.4, thermoregulationIndex: 0.76, ambientTempC: 26, windKmh: 9, nosemaAlert: true, chalkbroodAlert: true },
    },
  },
  {
    id: "dryland_heat",
    label: "Dryland Heat Stress (38°C)",
    shortTag: "Water Diversion",
    detectedBy: "ApiSense Brood Temp + Ambient Weather",
    ambientTempC: 38,
    snapshot: {
      sound: { available: true, healthIndex: 74 },
      vision: { available: true, framesOfBees: 8, broodAreaPct: 38, varroaIlePct: 0.8 },
      entrance: { available: true, inRateBpm: 40, outRateBpm: 42, pollenForagingRatio: 0.07, fai: 0.65, behaviorState: "guarding_or_fanning" },
      iot: { available: true, broodTempC: 37.3, thermoregulationIndex: 0.84, ambientTempC: 38, windKmh: 12 },
    },
  },
  {
    id: "mid_bloom_swarm",
    label: "Mid-Bloom Swarm / Absconding",
    shortTag: "Workforce Loss",
    detectedBy: "PRD-05 Fusion (Sound + PLIP Weight + BeeTrack)",
    ambientTempC: 26,
    snapshot: {
      sound: { available: true, healthIndex: 55, swarm500HzProb: 0.91 },
      vision: { available: true, framesOfBees: 5, broodAreaPct: 30, queenCellCount: 4, varroaIlePct: 1.0 },
      entrance: { available: true, inRateBpm: 8, outRateBpm: 145, pollenForagingRatio: 0.05, fai: 1.4, behaviorState: "swarm_or_absconding_outflow" },
      iot: { available: true, broodTempC: 33.9, thermoregulationIndex: 0.79, ambientTempC: 26, windKmh: 9, suddenExodusDetected: true },
    },
  },
];

export const HealthToPollinationShowcase: React.FC = () => {
  const [cropId, setCropId] = useState<string>("avocado");
  const [areaHa, setAreaHa] = useState<number>(10);
  const [scenarioId, setScenarioId] = useState<ScenarioId>("varroa_dwv");
  const [persona, setPersona] = useState<"grower" | "beekeeper">("grower");
  const [liveClimate, setLiveClimate] = useState<FarmMicroclimateSnapshot | null>(null);
  const [climateLoading, setClimateLoading] = useState<boolean>(false);
  const [climateError, setClimateError] = useState<string | null>(null);
  const [farmLabel, setFarmLabel] = useState<string>("Scenario Baseline (26°C)");

  const loadFarmClimate = async (lat: number, lon: number, label: string) => {
    setClimateLoading(true);
    setClimateError(null);
    try {
      const snap = await fetchFarmMicroclimate(lat, lon);
      setLiveClimate(snap);
      setFarmLabel(label);
    } catch (err: any) {
      setClimateError(err?.message || "Could not fetch live farm microclimate.");
    } finally {
      setClimateLoading(false);
    }
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) {
      setClimateError("Geolocation is not supported in this browser.");
      return;
    }
    setClimateLoading(true);
    setClimateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void loadFarmClimate(
          pos.coords.latitude,
          pos.coords.longitude,
          `My Farm (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`
        );
      },
      () => {
        setClimateLoading(false);
        setClimateError("Location permission denied. Select a regional preset above.");
      },
      { timeout: 8000 }
    );
  };

  const crop = useMemo(
    () => SCIENTIFIC_CROPS.find((c) => c.id === cropId) ?? SCIENTIFIC_CROPS[0],
    [cropId]
  );
  const scenario = useMemo(
    () => HEALTH_SCENARIOS.find((s) => s.id === scenarioId) ?? HEALTH_SCENARIOS[0],
    [scenarioId]
  );

  const effectiveSnapshot = useMemo<MultimodalColonyHealthSnapshot>(() => {
    if (!liveClimate) return scenario.snapshot;
    return {
      ...scenario.snapshot,
      iot: {
        ...(scenario.snapshot.iot ?? { available: true }),
        available: true,
        ambientTempC: liveClimate.temperatureC,
        relativeHumidityPct: liveClimate.relativeHumidityPct,
        surfacePressureHpa: liveClimate.surfacePressureHpa,
        pressureDelta3hHpa: liveClimate.pressureDelta3hHpa,
        windKmh: liveClimate.windKmh,
        precipitationMmHr: liveClimate.precipitationMmHr,
        solarRadiationWm2: liveClimate.solarRadiationWm2,
        elevationM: liveClimate.elevationM,
      },
    };
  }, [liveClimate, scenario.snapshot]);

  const physicalHives = Math.max(2, Math.round(crop.recHivesPerHa * areaHa));
  const assessment = useMemo(
    () => evaluateColonyPollinationHealth(effectiveSnapshot),
    [effectiveSnapshot]
  );
  const yieldImpact = useMemo(
    () =>
      computeHealthAdjustedYieldImpact({
        crop,
        areaHa,
        physicalHives,
        epuPerHive: assessment.multipliers.epuPerHive,
        ambientTempC: liveClimate?.temperatureC ?? scenario.ambientTempC,
        windKmh: liveClimate?.windKmh ?? 9,
      }),
    [areaHa, assessment.multipliers.epuPerHive, crop, liveClimate, physicalHives, scenario.ambientTempC]
  );

  return (
    <section className="py-20 bg-white border-y border-neutral-200/70" id="health-pollination-science">
      <div className="container mx-auto px-4 max-w-6xl space-y-12">
        <div className="max-w-3xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            4-Modality Health → Pollination Science
          </span>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-neutral-900">
            Growers Don’t Buy Wooden Boxes.{" "}
            <span className="text-beeyield-green">They Buy Effective Pollination Units.</span>
          </h2>
          <p className="text-neutral-600 text-sm md:text-base leading-relaxed">
            Every pathology or stress state inside a hive directly reduces flower visitation and marketable fruit set.
            BeeYield links <strong>BeeSound</strong>, <strong>BeeVision / FrameSense</strong>,{" "}
            <strong>BeeTrack v2.0</strong>, and <strong>ApiSense / PLIP IoT</strong> into one live{" "}
            <strong>Effective Pollination Unit (EPU)</strong> score—so weak hives are caught and swapped before bloom is lost.
          </p>
        </div>

        {/* 4-Modality Pipeline Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: AudioWaveform,
              title: "BeeSound Acoustics",
              metric: "Queenlessness · Swarm 500–600 Hz",
              impact: "Detects queen loss & brood breaks that cut pollen foraging 40–55%.",
            },
            {
              icon: Camera,
              title: "BeeVision & FrameSense",
              metric: "Varroa ILE % · Brood Solidity",
              impact: "Verifies Grade-A brood frames & flags Varroa/DWV navigation loss.",
            },
            {
              icon: Video,
              title: "BeeTrack v2.0 Entrance",
              metric: "IN/OUT Flux · Pollen Ratio (PFR)",
              impact: "Measures real flower traffic, circadian FAI, and safe spray windows.",
            },
            {
              icon: Cpu,
              title: "ApiSense & PLIP IoT",
              metric: "Brood TI · Hive-Air VOC · Weight",
              impact: "Catches Nosema, Chalkbrood, dryland heat diversion & swarm exodus.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-3xl border border-neutral-200/80 bg-white p-5 shadow-xs hover:shadow-md transition-shadow space-y-2.5"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200/70 text-[#1B9157]">
                <item.icon className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-neutral-900">{item.title}</h3>
              <p className="text-[11px] font-mono font-semibold text-emerald-700">{item.metric}</p>
              <p className="text-xs text-neutral-600 leading-relaxed">{item.impact}</p>
            </div>
          ))}
        </div>

        {/* Interactive Biophysical Health -> Yield Simulator */}
        <div className="rounded-3xl border border-neutral-200/80 bg-[#F9F7F2] shadow-xs p-5 sm:p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200/80 pb-5">
            <div>
              <h3 className="text-lg font-bold text-neutral-900 flex items-center gap-2">
                <Sprout className="h-5 w-5 text-beeyield-green" />
                Interactive Bee-Health → Crop Yield Impact Simulator
              </h3>
              <p className="text-xs text-neutral-600 mt-0.5">
                Mechanistic Garibaldi (2013) + Klein (2007) + Delaplane &amp; Mayer (2000) EPU model
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={cropId}
                onChange={(e) => setCropId(e.target.value)}
                aria-label="Select crop"
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900"
              >
                {SCIENTIFIC_CROPS.slice(0, 8).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (D={Math.round(c.dependencyD * 100)}%)
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs">
                <span className="text-neutral-500 font-medium">Orchard:</span>
                <input
                  type="range"
                  min={2}
                  max={50}
                  step={2}
                  value={areaHa}
                  onChange={(e) => setAreaHa(Number(e.target.value))}
                  className="w-24 accent-emerald-700"
                />
                <span className="font-mono font-bold text-neutral-900">{areaHa} ha</span>
              </div>
            </div>
          </div>

          {/* Location-Agnostic Live Farm Microclimate Bar (Any GPS on Earth) */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-900">
                <MapPin className="h-4 w-4 text-beeyield-green" />
                <span>Live Farm Atmosphere &amp; Elevation:</span>
                <span className="font-mono text-emerald-800">{farmLabel}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={climateLoading}
                  onClick={handleUseMyGps}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {climateLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <MapPin className="h-3 w-3" />}
                  Use My Farm GPS
                </button>
                {FARM_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    disabled={climateLoading}
                    onClick={() => void loadFarmClimate(p.lat, p.lon, p.label)}
                    className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 text-[11px] font-semibold text-neutral-700 hover:border-emerald-400"
                  >
                    {p.label}
                  </button>
                ))}
                {liveClimate && (
                  <button
                    type="button"
                    onClick={() => {
                      setLiveClimate(null);
                      setFarmLabel("Scenario Baseline (26°C)");
                    }}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-neutral-500 hover:text-neutral-900"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {climateError && (
              <p className="text-[11px] text-rose-700">{climateError}</p>
            )}

            {liveClimate && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px] font-mono">
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2">
                  <div className="text-neutral-500">Temp / RH</div>
                  <div className="font-bold text-neutral-900">{liveClimate.temperatureC}°C · {liveClimate.relativeHumidityPct}%</div>
                </div>
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2">
                  <div className="text-neutral-500">VPD (Nectar)</div>
                  <div className="font-bold text-neutral-900">{liveClimate.vpdKpa.toFixed(2)} kPa</div>
                </div>
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2">
                  <div className="text-neutral-500 flex items-center gap-1"><Gauge className="h-3 w-3" /> Pressure</div>
                  <div className="font-bold text-neutral-900">
                    {liveClimate.surfacePressureHpa} hPa ({liveClimate.pressureDelta3hHpa >= 0 ? "+" : ""}{liveClimate.pressureDelta3hHpa})
                  </div>
                </div>
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2">
                  <div className="text-neutral-500 flex items-center gap-1"><CloudRain className="h-3 w-3" /> Wind / Rain</div>
                  <div className="font-bold text-neutral-900">{liveClimate.windKmh} km/h · {liveClimate.precipitationMmHr} mm</div>
                </div>
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2">
                  <div className="text-neutral-500">Elevation / Solar</div>
                  <div className="font-bold text-neutral-900">{liveClimate.elevationM} m · {liveClimate.solarRadiationWm2} W/m²</div>
                </div>
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2">
                  <div className="text-emerald-700">24h Eff. Flight</div>
                  <div className="font-bold text-emerald-900">{liveClimate.effectivePollinationHours24h} hrs</div>
                </div>
              </div>
            )}
            {liveClimate && (
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-[11px] text-emerald-950 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Auto-Detected AEZ &amp; Subspecies:</strong> {liveClimate.regionProfile.regionName} ·{" "}
                    <em>{liveClimate.regionProfile.subspecies}</em>
                  </span>
                  <span className="font-mono text-[10px] text-emerald-800">
                    Ruler: {liveClimate.regionProfile.workerLengthMm} mm bee / {liveClimate.regionProfile.cellPitchMm} mm cell ·
                    Absconding: {liveClimate.regionProfile.abscondingRiskTier}
                  </span>
                </div>
                <p className="text-emerald-900">
                  <strong>Biosecurity &amp; Regional Note:</strong> {liveClimate.regionProfile.biosecurityNote}
                </p>
                <p className="text-emerald-800">
                  <strong>Optimal Spray-Safe Window:</strong> {liveClimate.safestSprayWindowLocal}
                </p>
              </div>
            )}
          </div>

          {/* Scenario Buttons */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
            {HEALTH_SCENARIOS.map((s) => {
              const active = s.id === scenarioId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScenarioId(s.id)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-emerald-700 bg-emerald-900 text-white shadow-sm"
                      : "border-neutral-200 bg-white text-neutral-800 hover:border-emerald-400"
                  }`}
                >
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${active ? "text-amber-300" : "text-emerald-700"}`}>
                    {s.shortTag}
                  </p>
                  <p className="mt-1 text-xs font-semibold leading-snug">{s.label}</p>
                </button>
              );
            })}
          </div>

          {/* Live Biophysical Output */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white border border-neutral-200 p-4">
                <p className="text-[11px] text-neutral-500">EPU Efficiency</p>
                <p className="text-2xl font-black font-mono text-neutral-900">
                  {assessment.multipliers.epuEfficiencyPct}%
                </p>
                <p className="text-[10px] text-neutral-500 mt-1">
                  {assessment.multipliers.epuPerHive.toFixed(2)} EPU / hive
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4">
                <p className="text-[11px] text-neutral-500">Effective Hives Delivered</p>
                <p className="text-2xl font-black font-mono text-emerald-700">
                  {yieldImpact.effectiveHivesEquivalent}
                  <span className="text-sm font-normal text-neutral-400"> / {physicalHives}</span>
                </p>
                <p className="text-[10px] text-neutral-500 mt-1">
                  {yieldImpact.replacementHivesNeeded > 0
                    ? `+${yieldImpact.replacementHivesNeeded} swap hives needed`
                    : "Full contract SLA met"}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4">
                <p className="text-[11px] text-neutral-500">Flower Saturation</p>
                <p className="text-2xl font-black font-mono text-neutral-900">
                  {yieldImpact.actualSaturationPct}%
                </p>
                <p className="text-[10px] text-neutral-500 mt-1">
                  Grade-A benchmark: {yieldImpact.healthyGradeASaturationPct}%
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4">
                <p className="text-[11px] text-neutral-500">Projected Yield</p>
                <p className="text-xl font-black font-mono text-neutral-900">
                  {yieldImpact.actualYieldKgPerHa.toLocaleString()} kg/ha
                </p>
                <p className="text-[10px] text-neutral-500 mt-1">
                  Grade-A: {yieldImpact.healthyGradeAYieldKgPerHa.toLocaleString()} kg/ha
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:col-span-2">
                <p className="text-[11px] font-bold text-amber-900">
                  Revenue Protected by Early Detection ({areaHa} ha {crop.name})
                </p>
                <p className="text-2xl font-black font-mono text-amber-950">
                  ${yieldImpact.revenueAtRiskUsd.toLocaleString()} USD
                </p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  {yieldImpact.yieldGapKgTotal.toLocaleString()} kg harvest gap avoided • Detected by{" "}
                  <strong>{scenario.detectedBy}</strong>
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Readiness Verdict
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                  {assessment.grade}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                <div className="rounded-lg bg-neutral-50 p-2 border border-neutral-200">
                  <div className="text-neutral-500">Brood</div>
                  <div className="font-bold">{assessment.multipliers.mBrood.toFixed(2)}×</div>
                </div>
                <div className="rounded-lg bg-neutral-50 p-2 border border-neutral-200">
                  <div className="text-neutral-500">Disease</div>
                  <div className="font-bold">{assessment.multipliers.mDisease.toFixed(2)}×</div>
                </div>
                <div className="rounded-lg bg-neutral-50 p-2 border border-neutral-200">
                  <div className="text-neutral-500">Climate</div>
                  <div className="font-bold">{assessment.multipliers.mClimate.toFixed(2)}×</div>
                </div>
                <div className="rounded-lg bg-neutral-50 p-2 border border-neutral-200">
                  <div className="text-neutral-500">Traffic</div>
                  <div className="font-bold">{assessment.multipliers.mTraffic.toFixed(2)}×</div>
                </div>
              </div>

              {assessment.anomalies.length > 0 ? (
                <div className="space-y-1.5 text-xs text-rose-800 bg-rose-50/70 border border-rose-200 rounded-xl p-3">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" /> Active Anomalies ({assessment.anomalies.length})
                  </p>
                  {assessment.anomalies.slice(0, 3).map((anom) => (
                    <p key={anom.code} className="text-[11px] leading-snug">
                      • <strong>{anom.title}:</strong> {anom.mitigation}
                    </p>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Zero biological bottlenecks — colony delivers full contract pollination power.
                </div>
              )}

              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPersona("grower")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                    persona === "grower"
                      ? "bg-neutral-900 text-white"
                      : "bg-neutral-100 text-neutral-600"
                  }`}
                >
                  Grower SLA View
                </button>
                <button
                  type="button"
                  onClick={() => setPersona("beekeeper")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                    persona === "beekeeper"
                      ? "bg-amber-600 text-white"
                      : "bg-neutral-100 text-neutral-600"
                  }`}
                >
                  Beekeeper Action View
                </button>
              </div>
              <div className="text-xs text-neutral-700 space-y-1">
                {(persona === "grower" ? assessment.growerActions : assessment.beekeeperActions).map(
                  (act, i) => (
                    <p key={i} className="leading-snug flex items-start gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-beeyield-green shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </p>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default HealthToPollinationShowcase;
