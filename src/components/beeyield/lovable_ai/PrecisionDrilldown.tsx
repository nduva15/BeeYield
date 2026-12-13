import { useState, useMemo, useEffect } from "react";
import { X, Target, Compass, FlaskConical, AlertTriangle, Flower2, Sparkles, Wind } from "lucide-react";
import {
  SCIENTIFIC_CROPS,
  computeForageFlightBiophysics,
  computeScientificYieldProof,
  computeSpatialVisitationField,
  getScientificCrop,
} from "@/lib/pollinationScience";
import {
  buildCebaPollinationPrompt,
  getLinkedBloomPhenology,
  saveLinkedPollinationScenario,
  subscribeBloomPollinationSync,
  type LinkedBloomPhenology,
} from "@/lib/bloom-pollination-bridge";
import { ColonyHealthPollinationGateCard } from "@/components/beeyield/ColonyHealthPollinationGateCard";
import {
  BBCH_STAGE_META,
  evaluateBloomPhenologySync,
  loadSharedPollinationContext,
  saveSharedPollinationContext,
  type BbchFloralStage,
} from "@/lib/pollinationPhenologyAndReports";
import { getEmpiricalCropBenchmark } from "@/lib/pollinationBenchmarks";
import { CropYieldCausalityPanel } from "../CropYieldCausalityPanel";

interface Props {
  embedded?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onOpenPlanning?: () => void;
  onTabChange?: (tab: string, message?: string) => void;
}

const COMPASS_DIRS = [
  { label: "N", deg: 0 },
  { label: "NE", deg: 45 },
  { label: "E", deg: 90 },
  { label: "SE", deg: 135 },
  { label: "S", deg: 180 },
  { label: "SW", deg: 225 },
  { label: "W", deg: 270 },
  { label: "NW", deg: 315 },
];

function bearingLabel(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function saturationColor(pct: number): string {
  if (pct >= 90) return "#10b981"; // emerald-500
  if (pct >= 75) return "#84cc16"; // lime-500
  if (pct >= 60) return "#f59e0b"; // amber-500
  return "#ef4444"; // red-500 cold spot
}

const inputCls =
  "w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground";

export default function PrecisionDrilldown({
  isOpen,
  onClose,
  embedded = false,
  onOpenPlanning,
  onTabChange,
}: Props) {
  const initialCtx = useMemo(() => loadSharedPollinationContext(), []);
  const [linkedBloom, setLinkedBloom] = useState<LinkedBloomPhenology | null>(() =>
    getLinkedBloomPhenology()
  );
  const [cropId, setCropId] = useState(() => getLinkedBloomPhenology()?.cropId || initialCtx.cropId || "mango");
  const [acres, setAcres] = useState(Math.max(1, Math.round(initialCtx.hectares / 0.404686)));
  const [hives, setHives] = useState(initialCtx.hives || 36);
  const [framesPerHive, setFramesPerHive] = useState(initialCtx.framesPerHive || 8);
  const [bbchStage, setBbchStage] = useState<BbchFloralStage>(initialCtx.bbchStage || 61);
  const [fieldShape, setFieldShape] = useState<
    "square" | "rectangular_2x1" | "long_strip_4x1"
  >("rectangular_2x1");
  const [ambientTempC, setAmbientTempC] = useState(initialCtx.ambientTempC || 29);

  useEffect(() => {
    return subscribeBloomPollinationSync(() => {
      const latest = getLinkedBloomPhenology();
      setLinkedBloom(latest);
      if (latest?.cropId) setCropId(latest.cropId);
    });
  }, []);
  const [windKmh, setWindKmh] = useState(initialCtx.windKmh || 12);
  const [windDirDeg, setWindDirDeg] = useState(initialCtx.windFromDeg || 90);
  const [orientationDeg, setOrientationDeg] = useState(125);
  const [competingFloraPct, setCompetingFloraPct] = useState(Math.round((initialCtx.competingFloraPressure ?? 0.2) * 100));
  const [edgeBufferM, setEdgeBufferM] = useState(20);

  const crop = useMemo(() => getScientificCrop(cropId), [cropId]);

  const phenologyEval = useMemo(
    () =>
      evaluateBloomPhenologySync({
        cropIdOrName: crop.id,
        bbchStage,
        ambientTempC,
        windKmh,
        observedDailyBfhHours: initialCtx.observedDailyBfhHours,
      }),
    [crop.id, bbchStage, ambientTempC, windKmh, initialCtx.observedDailyBfhHours]
  );

  // Keep shared pollination context synced when user edits Precision Drilldown
  useEffect(() => {
    saveSharedPollinationContext({
      cropId: crop.id,
      hectares: Math.max(0.4, Math.round(acres * 0.404686 * 10) / 10),
      hives,
      framesPerHive,
      bbchStage,
      ambientTempC,
      windKmh,
      windFromDeg: windDirDeg,
      competingFloraPressure: competingFloraPct / 100,
    });
  }, [crop.id, acres, hives, framesPerHive, bbchStage, ambientTempC, windKmh, windDirDeg, competingFloraPct]);

  const analysis = useMemo(() => {
    const hectares = acres * 0.404686;
    const totalArea = acres * 4046.86;
    const ratio =
      fieldShape === "square" ? 1 : fieldShape === "rectangular_2x1" ? 2 : 4;
    const L = Math.sqrt(totalArea * ratio);
    const W = L / ratio;

    // Cunningham (2016): optimal drop spacing <= 1.5 * lambda prevents inner-field cold spots
    const targetSpacing = Math.round(crop.decayLambdaM * 1.45);
    const dropsAlongL = Math.max(1, Math.round(L / targetSpacing));
    const dropsAlongW = Math.max(1, Math.round(W / targetSpacing));
    const totalDrops = dropsAlongL * dropsAlongW;
    const hivesPerDrop = Math.max(1, Math.round(hives / totalDrops));

    // Downwind + morning sun entrance alignment bonus
    const downwind = (windDirDeg + 180) % 360;
    const rawDelta = Math.abs(orientationDeg - downwind);
    const angleFromDownwind = Math.min(rawDelta, 360 - rawDelta);
    const windAlignScore = Math.cos((angleFromDownwind * Math.PI) / 180);
    const morningSunScore = Math.max(
      0,
      Math.cos(((orientationDeg - 120) * Math.PI) / 180)
    );

    const spatial = computeSpatialVisitationField({
      L,
      W,
      dropsAlongL,
      dropsAlongW,
      hives,
      edgeBufferM,
      crop,
      windKmh,
      ambientTempC,
      framesPerHive,
      competingFloraPressure: competingFloraPct / 100,
    });

    const proof = computeScientificYieldProof({
      crop,
      hectares,
      hives,
      framesPerHive,
      ambientTempC,
      windKmh,
      competingFloraPressure: competingFloraPct / 100,
      spatialCoverageFactor: Math.min(
        1,
        Math.max(0.4, spatial.meanSaturationPct / 100) * (0.7 + 0.3 * phenologyEval.syncIndex)
      ),
    });

    return {
      hectares,
      totalArea,
      L,
      W,
      targetSpacing,
      dropsAlongL,
      dropsAlongW,
      totalDrops,
      hivesPerDrop,
      angleFromDownwind,
      windAlignScore,
      morningSunScore,
      spatial,
      proof,
    };
  }, [
    acres,
    hives,
    framesPerHive,
    crop,
    fieldShape,
    ambientTempC,
    windKmh,
    windDirDeg,
    orientationDeg,
    competingFloraPct,
    edgeBufferM,
  ]);

  if (!isOpen && !embedded) return null;

  const { spatial, proof } = analysis;
  const flight = computeForageFlightBiophysics({
    crop,
    ambientTempC,
    windKmh,
    relativeHumidityPct: 55,
    framesPerHive,
  });
  const hivesPerAcre = Number((hives / Math.max(0.5, acres)).toFixed(2));
  const framesPerAcre = Number(((hives * framesPerHive) / Math.max(0.5, acres)).toFixed(1));

  return (
    <div
      className={
        embedded
          ? "w-full space-y-6"
          : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"
      }
    >
      <div className={embedded ? "w-full space-y-6" : "max-w-5xl mx-auto p-6 space-y-6"}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Target className="w-7 h-7 text-amber-500" />
            <div>
              <h1 className="font-display text-2xl font-bold text-foreground">
                Precision Pollination Spatial Drilldown
              </h1>
              <p className="text-xs text-muted-foreground">
                2D Cunningham (2016) Exponential Decay Field V(d) = V₀·e^(−d/λ) &amp; Cold-Spot Yield Audit
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onTabChange && (
              <>
                <button
                  type="button"
                  onClick={() => onTabChange("bloom-phenology")}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 text-xs font-semibold"
                >
                  <Flower2 className="w-3.5 h-3.5" />
                  Bloom Phenology
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange("pollination-calcs")}
                  className="px-3 h-9 rounded-lg border border-border hover:border-emerald-500/50 text-xs font-semibold"
                >
                  Calculations
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const scenario = saveLinkedPollinationScenario({
                      sourceTool: "precision-drilldown",
                      cropId: crop.id,
                      cropName: crop.name,
                      acres,
                      hectares: analysis.hectares,
                      hives,
                      framesPerHive,
                      hivesPerAcre,
                      framesPerAcre,
                      recommendedHivesPerAcre: flight.recommendedHivesPerAcre,
                      optimalHives: proof.optimalHivesFor90Saturation,
                      gapHives: proof.optimalHivesFor90Saturation - hives,
                      ambientTempC,
                      windKmh,
                      relativeHumidityPct: 55,
                      competingFloraPct,
                      stigmaticSaturationPct: spatial.meanSaturationPct,
                      yieldLiftPct: proof.yieldLiftPct,
                      yieldLiftLowPct: proof.yieldLiftLowPct,
                      yieldLiftHighPct: proof.yieldLiftHighPct,
                      optimalClusterSpacingM: flight.optimalClusterSpacingM,
                      effectiveForagingRadiusM: flight.effectiveForagingRadiusM,
                      effectiveFlightHoursPerDay: flight.effectiveFlightHoursPerDay,
                      flightStatus: flight.flightStatus,
                    });
                    onTabChange(
                      "assistant",
                      buildCebaPollinationPrompt({ bloom: linkedBloom, scenario })
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Ask Ceba AI
                </button>
              </>
            )}
            {onOpenPlanning && (
              <button
                onClick={onOpenPlanning}
                className="px-3 h-9 rounded-lg border border-primary/40 text-primary hover:bg-primary/10 text-xs font-medium"
              >
                Open Pollination Planning
              </button>
            )}
            {!embedded && (
              <button
                onClick={onClose}
                className="w-9 h-9 rounded-lg border border-border hover:border-primary/50 flex items-center justify-center text-muted-foreground hover:text-foreground"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Linked Bloom Phenology & A. m. scutellata Flight Biophysics Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs space-y-1">
            <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Flower2 className="w-3.5 h-3.5" />
              Linked Bloom Phenology:{" "}
              {linkedBloom ? `${linkedBloom.cropName} · ${linkedBloom.stageLabel}` : `${crop.name} (BBCH ${bbchStage})`}
            </div>
            <p className="text-muted-foreground">
              {linkedBloom
                ? linkedBloom.deploymentAction
                : `Introduce hives at ${crop.introBloomPct}. Diurnal peak: ${flight.diurnalPeakWindow}.`}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs space-y-1">
            <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5" />
                Hives/Acre &amp; Flight Biophysics
              </span>
              <span className="uppercase text-[10px] px-2 py-0.5 rounded-full bg-emerald-600/15">
                {flight.flightStatus} · {flight.effectiveFlightHoursPerDay} h/d
              </span>
            </div>
            <p className="text-muted-foreground">
              <b>{hivesPerAcre} hives/ac</b> ({framesPerAcre} frames/ac vs target {flight.recommendedHivesPerAcre} hives/ac) · 80% reach{" "}
              <b>{flight.effectiveForagingRadiusM} m</b> · Spacing <b>&le;{flight.optimalClusterSpacingM} m</b>
            </p>
          </div>
        </div>

        {/* Bloom Phenology × Flight Synchronization Strip */}
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Flower2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-foreground">
                Bloom × Flight Sync: {Math.round(phenologyEval.syncIndex * 100)}% · {phenologyEval.stageMeta.code} ({phenologyEval.stageMeta.label})
              </div>
              <div className="text-[11px] text-muted-foreground">
                EPP: <strong className="text-foreground">{phenologyEval.effectivePollinationPeriodDays}d</strong> (Ovule {phenologyEval.ovuleLongevityDays}d − Tube {phenologyEval.pollenTubeDays}d) · Diurnal Overlap: <strong className="text-foreground">{phenologyEval.overlappingBfhHours}h / {phenologyEval.receptivityWindowHours}h</strong> · Target: <strong className="text-foreground">{getEmpiricalCropBenchmark(crop.id).targetBeeHoursPerHaDay} Bee-Hrs/ha/day</strong> ({getEmpiricalCropBenchmark(crop.id).targetVisitsPer100FlowersMin} visits/100 flw/min)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-muted-foreground">BBCH Stage:</span>
            <select
              value={bbchStage}
              onChange={(e) => setBbchStage(Number(e.target.value) as BbchFloralStage)}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
            >
              {(Object.keys(BBCH_STAGE_META) as unknown as BbchFloralStage[]).map((code) => {
                const n = Number(code) as BbchFloralStage;
                return (
                  <option key={n} value={n}>
                    {BBCH_STAGE_META[n].code} — {BBCH_STAGE_META[n].label}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <ColonyHealthPollinationGateCard onTabChange={onTabChange} />

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 rounded-2xl border border-border bg-card">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Crop</span>
            <select
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              className={inputCls}
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (λ={c.decayLambdaM}m)
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Field Shape</span>
            <select
              value={fieldShape}
              onChange={(e) =>
                setFieldShape(e.target.value as typeof fieldShape)
              }
              className={inputCls}
            >
              <option value="square">Square (1:1)</option>
              <option value="rectangular_2x1">Rectangular (2:1)</option>
              <option value="long_strip_4x1">Long Strip (4:1)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Acres</span>
              <input
                type="number"
                min={1}
                value={acres}
                onChange={(e) => setAcres(Math.max(1, +e.target.value || 1))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-muted-foreground">Hives</span>
              <input
                type="number"
                min={1}
                value={hives}
                onChange={(e) => setHives(Math.max(1, +e.target.value || 1))}
                className={inputCls}
              />
            </label>
          </div>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Colony Strength: {framesPerHive} frames/hive
            </span>
            <input
              type="range"
              min={4}
              max={10}
              value={framesPerHive}
              onChange={(e) => setFramesPerHive(+e.target.value)}
              className="w-full accent-amber-500 mt-1"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Ambient Temp: {ambientTempC}°C (η_T={proof.etaTemp})
            </span>
            <input
              type="range"
              min={10}
              max={42}
              value={ambientTempC}
              onChange={(e) => setAmbientTempC(+e.target.value)}
              className="w-full accent-amber-500 mt-1"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Wind: {windKmh} km/h (λ_eff={spatial.effectiveLambdaM}m)
            </span>
            <input
              type="range"
              min={0}
              max={38}
              value={windKmh}
              onChange={(e) => setWindKmh(+e.target.value)}
              className="w-full accent-amber-500 mt-1"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Competing Flora: {competingFloraPct}% (η_C={proof.etaCompetition})
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={competingFloraPct}
              onChange={(e) => setCompetingFloraPct(+e.target.value)}
              className="w-full accent-amber-500 mt-1"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Entrance Bearing: {orientationDeg}° ({bearingLabel(orientationDeg)}) • Buffer: {edgeBufferM}m
            </span>
            <input
              type="range"
              min={0}
              max={359}
              value={orientationDeg}
              onChange={(e) => setOrientationDeg(+e.target.value)}
              className="w-full accent-amber-500 mt-1"
            />
          </label>

          <div className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Prevailing Wind FROM: {bearingLabel(windDirDeg)} ({windDirDeg}°)
            </span>
            <div className="grid grid-cols-4 gap-1">
              {COMPASS_DIRS.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setWindDirDeg(d.deg)}
                  className={`text-[11px] py-1 rounded border font-semibold ${
                    windDirDeg === d.deg
                      ? "border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-card p-3.5">
            <p className="text-[11px] text-muted-foreground">Field Dimensions</p>
            <p className="text-lg font-bold text-foreground font-mono">
              {analysis.L.toFixed(0)} × {analysis.W.toFixed(0)} m
            </p>
            <p className="text-[11px] text-muted-foreground">{analysis.hectares.toFixed(1)} ha</p>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
              Mean Stigmatic Saturation
            </p>
            <p className="text-lg font-bold text-foreground font-mono">
              {spatial.meanSaturationPct}%
            </p>
            <p className="text-[11px] text-muted-foreground">
              Yield lift: +{proof.yieldLiftPct}%
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3.5">
            <p className="text-[11px] text-muted-foreground">Cold-Spot Area (&lt;75%)</p>
            <p
              className={`text-lg font-bold font-mono ${
                spatial.coldSpotPct > 15 ? "text-rose-600" : "text-emerald-600"
              }`}
            >
              {spatial.coldSpotPct}% of field
            </p>
            <p className="text-[11px] text-muted-foreground">
              λ_eff = {spatial.effectiveLambdaM} m
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
              Drop Grid ({analysis.totalDrops} drops)
            </p>
            <p className="text-lg font-bold text-foreground font-mono">
              {analysis.hivesPerDrop} hives / drop
            </p>
            <p className="text-[11px] text-muted-foreground">
              {analysis.dropsAlongL} × {analysis.dropsAlongW} @ {analysis.targetSpacing} m
            </p>
          </div>
        </div>

        {/* Live 2D Spatial Saturation Heatmap */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Compass className="w-4 h-4 text-amber-500" />
                2D Spatial Pollination Saturation Heatmap ({analysis.L.toFixed(0)}m × {analysis.W.toFixed(0)}m)
              </h3>
              <p className="text-xs text-muted-foreground">
                Each grid cell computes exponential decay from all {analysis.totalDrops} hive drop pads (white circles).
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> ≥90%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-lime-500" /> 75–89%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> 60–74%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-500" /> &lt;60% Cold Spot
              </span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${spatial.gridCols * 30} ${spatial.gridRows * 24}`}
            className="w-full max-h-72 rounded-xl border border-border bg-slate-950"
          >
            {spatial.cells.map((cell) => (
              <g key={`${cell.col}-${cell.row}`}>
                <rect
                  x={cell.col * 30 + 1}
                  y={cell.row * 24 + 1}
                  width={28}
                  height={22}
                  rx={3}
                  fill={saturationColor(cell.saturationPct)}
                  fillOpacity={0.85}
                />
                <text
                  x={cell.col * 30 + 15}
                  y={cell.row * 24 + 15}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="bold"
                  fill="#090d16"
                >
                  {cell.saturationPct}%
                </text>
              </g>
            ))}

            {/* Plotted Hive Drops */}
            {spatial.dropPoints.map((dp, idx) => {
              const px = (dp.xM / Math.max(1, analysis.L)) * (spatial.gridCols * 30);
              const py = (dp.yM / Math.max(1, analysis.W)) * (spatial.gridRows * 24);
              return (
                <g key={`drop-${idx}`}>
                  <circle
                    cx={px}
                    cy={py}
                    r={7}
                    fill="#0f172a"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <text
                    x={px}
                    y={py + 3}
                    textAnchor="middle"
                    fontSize="7"
                    fontWeight="bold"
                    fill="#fbbf24"
                  >
                    {dp.hives}
                  </text>
                </g>
              );
            })}
          </svg>

          {spatial.coldSpotPct > 15 && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Inner-Field Deficit Detected ({spatial.coldSpotPct}% of field &lt;75%):</strong>{" "}
                Increase hives to <strong>{proof.optimalHivesFor90Saturation}</strong> (or upgrade colony
                strength to ≥8 frames) so inner rows clear the 75% pollination threshold.
              </span>
            </div>
          )}
        </div>

        {/* Individual Crop Weather, VPD, Pressure & Forage Yield Causality */}
        <CropYieldCausalityPanel showCropSelector={false} />

        {/* Worked Scientific Equations */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-2 text-xs text-muted-foreground">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-amber-500" />
            Step-by-Step Biophysical Placement &amp; Yield Proof
          </h3>
          <p>
            1. <strong>Spatial Exponential Decay (Cunningham 2016):</strong> Base decay length λ ={" "}
            <span className="font-mono text-foreground">{crop.decayLambdaM} m</span> compressed by wind
            ({windKmh} km/h, η_W={proof.etaWind}) to λ_eff ={" "}
            <span className="font-mono text-foreground">{spatial.effectiveLambdaM} m</span>. Drops placed at
            ≤1.45·λ ({analysis.targetSpacing} m) with ≥{edgeBufferM} m edge buffer.
          </p>
          <p>
            2. <strong>Active Forager Workforce (Delaplane &amp; Mayer 2000):</strong> {hives} hives ×{" "}
            {framesPerHive} frames × 1,800 bees × 30% foragers × env ({proof.combinedEnvEfficiency}) ={" "}
            <span className="font-mono text-foreground">
              {proof.activeForagersPerHa.toLocaleString()} active foragers/ha
            </span>
            .
          </p>
          <p>
            3. <strong>Klein (2007) Yield Proof:</strong> D = {crop.dependencyD} ({crop.dependencyTier}) →
            Predicted yield <span className="font-mono text-foreground">{proof.predictedYieldKgPerHa.toLocaleString()} kg/ha</span>{" "}
            (+{proof.yieldLiftPct}%, 95% CI +{proof.yieldLiftLowPct}%–+{proof.yieldLiftHighPct}%) vs wild-only baseline.
          </p>
          <p className="text-[11px] italic pt-1 border-t border-border/60">
            Citation: {crop.citation} · {crop.biologyNote}
          </p>
        </div>
      </div>
    </div>
  );
}
