import { useState, useMemo, useEffect } from "react";
import {
  X,
  Calculator,
  Sparkles,
  Loader2,
  MapPin,
  ShieldAlert,
  FlaskConical,
  Sprout,
} from "lucide-react";
import { toast } from "sonner";
import MarkdownRenderer from "./MarkdownRenderer";
import {
  SCIENTIFIC_CROPS,
  computeScientificYieldProof,
  getScientificCrop,
  type ScientificCropSpec,
  type YieldProofResult,
} from "@/lib/pollinationScience";
import { SiteMicroclimateTopographyBanner } from "@/components/beeyield/SiteMicroclimateTopographyBanner";
import type { SiteMicroclimateSnapshot } from "@/lib/site-microclimate-topography";
import { CropYieldCausalityPanel } from "@/components/beeyield/CropYieldCausalityPanel";
import {
  loadSharedPollinationContext,
  subscribePollinationContext,
  type PreciseHivePlacementSnapshot,
} from "@/lib/pollinationPhenologyAndReports";

function generateScientificPollinationPlan({
  crop,
  acres,
  region,
  framesPerHive,
  ambientTempC,
  windKmh,
  competingFloraPct,
  selectedBuffers,
  proof,
  siteSnapshot,
  precisePlacement,
}: {
  crop: ScientificCropSpec;
  acres: number;
  region: string;
  framesPerHive: number;
  ambientTempC: number;
  windKmh: number;
  competingFloraPct: number;
  selectedBuffers: string[];
  proof: YieldProofResult;
  siteSnapshot?: SiteMicroclimateSnapshot | null;
  precisePlacement?: PreciseHivePlacementSnapshot | null;
}): string {
  const ha = (acres * 0.404686).toFixed(1);
  const dropSpacing = Math.round((precisePlacement?.effectiveDecayLambdaM ?? crop.decayLambdaM) * 1.45);
  const totalCost = proof.hiveInvestmentUsd;
  const placementBlock =
    precisePlacement && precisePlacement.pads.length > 0
      ? `\n\n#### Exact GPS Hive Placement Pads (Non-Symmetrical Field Polygon — Zero Grid Guesswork)\n* **Linked Spatial Coverage**: **${precisePlacement.meanFieldSaturationPct}%** mean field saturation · **${precisePlacement.coldSpotPct}%** cold spots (<75%) · **${precisePlacement.pads.length} GPS pad(s)** (${precisePlacement.totalHives} hives) · Wind-adjusted decay $\\lambda_{eff} = ${precisePlacement.effectiveDecayLambdaM}\\text{ m}$\n${precisePlacement.pads
          .map(
            (p) =>
              `* **Pad #${p.id}**: \`${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}\` — **${p.hivesAllocated} hives**, entrance **${p.entranceBearingDeg}° (${p.entranceCompass})**, local saturation **${p.localSaturationPct}%**${p.rationale ? ` (${p.rationale})` : ""}`
          )
          .join("\n")}`
      : "";
  const topoLine = siteSnapshot
    ? `\n**Site Topography & Microclimate (Copernicus 90m DEM + Open-Meteo)**: **${siteSnapshot.topography.elevationM} m** elevation · **${siteSnapshot.topography.slopePct}%** slope (${siteSnapshot.topography.aspectCardinal}) · **${siteSnapshot.topography.landform.replace("_", " ")}** · VPD **${siteSnapshot.vpdKpa.toFixed(2)} kPa** · RH **${Math.round(siteSnapshot.relativeHumidityPct)}%** · Wind gusts **${Math.round(siteSnapshot.windGustsKmh)} km/h** · Site Factor **${Math.round(siteSnapshot.combinedSiteMultiplier * 100)}%**`
    : "";
  const anomalyBlock =
    siteSnapshot && siteSnapshot.anomalies.length > 0
      ? `\n\n#### Active Site Microclimate & Topographic Anomalies\n${siteSnapshot.anomalies
          .map((a) => `* **[${a.severity.toUpperCase()}] ${a.title} (${a.metric})**: ${a.impact} → *Action:* ${a.mitigation}`)
          .join("\n")}`
      : "";
  const entranceAdvice = siteSnapshot
    ? siteSnapshot.topography.recommendedEntranceBearing
    : "East / South-East (110°–125°) away from prevailing wind for 30–45 min earlier morning flight";

  return `### Scientific Pollination Deployment Plan: ${crop.name} (${crop.scientificName})

**Region**: ${region} | **Area**: ${acres} acres (${ha} ha) | **Colony Grade**: ${framesPerHive} frames/hive  
**Klein et al. (2007) Pollination Dependency ($D$)**: **${crop.dependencyD}** (${crop.dependencyTier}) | **Reference**: *${crop.citation}*  
**Recommended Stocking (≥90% Stigmatic Saturation)**: **${proof.optimalHivesFor90Saturation} hives** (${(proof.optimalHivesFor90Saturation / Math.max(0.1, acres * 0.404686)).toFixed(1)} hives/ha)  
**Projected Yield Lift**: **+${proof.yieldLiftPct}%** (95% ecological CI: **+${proof.yieldLiftLowPct}% to +${proof.yieldLiftHighPct}%**; **+${proof.totalYieldGainKg.toLocaleString()} kg** total crop gain)  
**Biophysical Modifiers**: Thermal $\\eta_T$ = **${proof.etaTemp}** (${ambientTempC}°C) · Wind $\\eta_W$ = **${proof.etaWind}** (${windKmh} km/h) · Floral Competition $\\eta_C$ = **${proof.etaCompetition}** (${competingFloraPct}% simultaneous weed bloom)${topoLine}${anomalyBlock}

---

#### 1. Bloom Synchrony & Exponential-Decay Placement (Cunningham 2016)
* **Introduction Trigger**: Deploy colonies at **${crop.introBloomPct}**. Introducing before 10% bloom locks scout bees onto competing weeds; introducing after 25% sacrifices primary king-bloom fruit sizing.
* **Drop Spacing**: Space clusters of **4–8 hives** every **${dropSpacing} m** ($\\le 1.45 \\times \\lambda$, where $\\lambda = ${crop.decayLambdaM}\\text{ m}$) so inner rows stay above 75% stigmatic saturation (**${proof.realizedVisitsPerFlower} / ${crop.visitsFor95Set} visits/flower**).
* **Entrance Orientation & Microclimate**: ${entranceAdvice}. Elevate hives 20 cm on greased ant-guard stands and place shaded water stations within 40 m.${placementBlock}

---

#### 2. Floral Competition vs. Off-Season Nutritional Buffers (Free 1993)
* **During Crop Bloom (Eliminate Competition)**: ${crop.nectarAttractiveness < 6 ? `${crop.name} has low-to-moderate nectar attractiveness (${crop.nectarAttractiveness}/10). Mow or suppress competing flowering weeds inside orchard rows before hive arrival so foragers stay locked on target flowers.` : `${crop.name} has high nectar attractiveness (${crop.nectarAttractiveness}/10), giving strong natural floral fidelity.`}
* **Pre- & Post-Bloom Buffer Species**: Establish staggered off-season forage strips (**${selectedBuffers.join(", ") || "Acacia / Clover / Phacelia margins"}**) that bloom *before* and *after* the ${crop.bloomDays}-day crop window to sustain brood protein without competing during anthesis.

---

#### 3. Zero-Harm Pesticide & Colony Health Interlock
* **Strict Pollinator Spray Interlock**: Enforce 48-hour grower spray notifications and **zero daytime spraying** during active bloom. Any essential low-toxicity fungicide must be applied strictly between **22:00 and 04:30** when bees are inside the hive.
* **Colony Health Standard**: Inspect arriving units for ≥8 frames of bees, ≥4 frames of capped brood, active queen, and **<2% Varroa** via physical COLOSS 300-bee alcohol/soap wash (BeeVision optical screening is an advisory aid only).
* **Field Proof Protocol**: Bag 20 control flowers/panicles (pollinator-excluded) across 5 rows and compare fruit set and fruit weight at harvest against 20 open-pollinated flowers to verify real on-farm lift.

---

#### 4. Transparent Agronomic ROI (Zero Hardcoded Multipliers)
* **Unpollinated Baseline**: ${proof.unpollinatedYieldKgPerHa.toLocaleString()} kg/ha → **Predicted Yield**: **${proof.predictedYieldKgPerHa.toLocaleString()} kg/ha** (+${proof.managedYieldGainKgPerHa.toLocaleString()} kg/ha attributable to managed bees).
* **Gross Crop Revenue Lift**: **+$${proof.grossRevenueLiftUsd.toLocaleString()} USD** (@ $${crop.farmgatePriceUsdPerKg.toFixed(2)}/kg farmgate) vs. **$${totalCost.toLocaleString()} USD** colony investment.
* **Net Agronomic ROI**: **${proof.netRoiRatio}×** return per dollar invested.`;
}

export default function PollinationPlanning({
  isOpen,
  onClose,
  embedded = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
}) {
  const initialCtx = useMemo(() => loadSharedPollinationContext(), []);
  const [precisePlacement, setPrecisePlacement] = useState<PreciseHivePlacementSnapshot | null>(
    () => initialCtx.precisePlacement
  );
  const [cropId, setCropId] = useState(() => initialCtx.precisePlacement?.cropId || initialCtx.cropId || "mango");
  const [acres, setAcres] = useState(() =>
    Math.max(1, Math.round(initialCtx.precisePlacement?.acres || initialCtx.hectares / 0.404686 || 40))
  );
  const [region, setRegion] = useState(initialCtx.region || "Makueni County, Kenya");
  const [framesPerHive, setFramesPerHive] = useState(
    () => initialCtx.precisePlacement?.framesPerHive || initialCtx.framesPerHive || 8
  );
  const [ambientTempC, setAmbientTempC] = useState(
    () => initialCtx.precisePlacement?.ambientTempC || initialCtx.ambientTempC || 29
  );
  const [windKmh, setWindKmh] = useState(
    () => initialCtx.precisePlacement?.windKmh || initialCtx.windKmh || 12
  );
  const [competingFloraPct, setCompetingFloraPct] = useState(
    () => initialCtx.precisePlacement?.competingFloraPct ?? Math.round((initialCtx.competingFloraPressure ?? 0.2) * 100)
  );
  const [selectedBuffers, setSelectedBuffers] = useState<string[]>([
    "Clover (White)",
    "Phacelia",
  ]);
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [siteSnapshot, setSiteSnapshot] = useState<SiteMicroclimateSnapshot | null>(null);
  const [autoAppliedSite, setAutoAppliedSite] = useState(false);

  const applyPrecisePlacement = (p: PreciseHivePlacementSnapshot, silent = false) => {
    setPrecisePlacement(p);
    setCropId(p.cropId);
    setAcres(Math.max(1, Math.round(p.acres)));
    setFramesPerHive(p.framesPerHive);
    setAmbientTempC(Math.round(p.ambientTempC));
    setWindKmh(Math.round(p.windKmh));
    setCompetingFloraPct(Math.round(p.competingFloraPct));
    if (!silent) {
      toast.success(
        `Synced ${p.pads.length} GPS hive pads (${p.totalHives} hives, ${p.meanFieldSaturationPct}% real saturation) into Pollination Planning.`
      );
    }
  };

  useEffect(() => {
    return subscribePollinationContext((ctx) => {
      if (ctx.precisePlacement) {
        applyPrecisePlacement(ctx.precisePlacement, true);
      }
    });
  }, []);

  const applySiteSnapshot = (snap: SiteMicroclimateSnapshot, silent = false) => {
    setSiteSnapshot(snap);
    setAmbientTempC(Math.round(snap.temperatureC));
    setWindKmh(Math.round(snap.windKmh * snap.topography.windExposureMultiplier));
    if (!silent) {
      toast.success(
        `Applied live site weather (${Math.round(snap.temperatureC)}°C, ${Math.round(snap.windKmh * snap.topography.windExposureMultiplier)} km/h effective wind, ${snap.topography.elevationM}m elev.)`,
      );
    }
  };

  const crop = useMemo(() => getScientificCrop(cropId), [cropId]);

  const proof = useMemo(() => {
    const hectares = acres * 0.404686;
    const spatialCoverageFactor =
      precisePlacement != null
        ? Math.min(1, Math.max(0.35, precisePlacement.meanFieldSaturationPct / 100))
        : 1.0;
    const targetHives =
      precisePlacement && precisePlacement.totalHives > 0
        ? precisePlacement.totalHives
        : computeScientificYieldProof({
            crop,
            hectares,
            hives: Math.max(1, Math.ceil(hectares * crop.recHivesPerHa)),
            framesPerHive,
            ambientTempC,
            windKmh,
            competingFloraPressure: competingFloraPct / 100,
            spatialCoverageFactor,
          }).optimalHivesFor90Saturation;
    return computeScientificYieldProof({
      crop,
      hectares,
      hives: targetHives,
      framesPerHive,
      ambientTempC,
      windKmh,
      competingFloraPressure: competingFloraPct / 100,
      spatialCoverageFactor,
    });
  }, [crop, acres, framesPerHive, ambientTempC, windKmh, competingFloraPct, precisePlacement]);

  const toggleBuffer = (name: string) => {
    setSelectedBuffers((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const runAI = async () => {
    setAiLoading(true);
    setAiText("");
    const streamFallbackPlan = async () => {
      const plan = generateScientificPollinationPlan({
        crop,
        acres,
        region,
        framesPerHive,
        ambientTempC,
        windKmh,
        competingFloraPct,
        selectedBuffers,
        proof,
        siteSnapshot,
        precisePlacement,
      });
      const words = plan.split(/(\s+)/);
      let acc = "";
      for (let i = 0; i < words.length; i += 8) {
        acc += words.slice(i, i + 8).join("");
        setAiText(acc);
        await new Promise((r) => setTimeout(r, 10));
      }
      toast.success("Scientific deployment plan generated");
    };

    const prompt = `As BeeYield Scientific Agronomist, write a pollination plan for ${crop.name} (${crop.scientificName}) on ${acres} acres in ${region}.
Use ONLY these computed biophysical metrics:
- Klein Dependency D=${crop.dependencyD}, V95=${crop.visitsFor95Set} visits/flower, decay lambda=${crop.decayLambdaM}m
- Optimal hives for >=90% saturation: ${proof.optimalHivesFor90Saturation} hives (${framesPerHive} frames/hive)
- Active foragers/ha: ${proof.activeForagersPerHa}, Stigmatic saturation: ${Math.round(proof.stigmaticSaturation * 100)}%
- Yield lift: +${proof.yieldLiftPct}% (95% CI +${proof.yieldLiftLowPct}% to +${proof.yieldLiftHighPct}%), +${proof.totalYieldGainKg} kg, ROI=${proof.netRoiRatio}x
- Off-season buffer flora: ${selectedBuffers.join(", ") || "none"}, Competing weed pressure: ${competingFloraPct}%${
      siteSnapshot
        ? `\n- Live Site Topography & Microclimate: ${siteSnapshot.topography.elevationM}m elevation, ${siteSnapshot.topography.slopePct}% slope (${siteSnapshot.topography.aspectCardinal}), landform=${siteSnapshot.topography.landform}, VPD=${siteSnapshot.vpdKpa.toFixed(2)} kPa, RH=${Math.round(siteSnapshot.relativeHumidityPct)}%, wind gusts=${Math.round(siteSnapshot.windGustsKmh)} km/h, active anomalies=${siteSnapshot.anomalies.map((a) => a.title).join("; ") || "none"}`
        : ""
    }
Cover: (1) Bloom synchrony & placement, (2) Floral competition vs off-season buffers, (3) Pesticide spray-safety interlock & physical verification, (4) ROI.`;

    try {
      const resp = await fetch("/api/public/beegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: prompt }],
          promptVariant: "bloom_flight",
        }),
      });
      if (!resp.ok || !resp.body) {
        await streamFallbackPlan();
        return;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const j = line.slice(6).trim();
          if (j === "[DONE]") break;
          try {
            const parsed = JSON.parse(j);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              acc += delta;
              setAiText(acc);
            }
          } catch {
            // ignore partial SSE
          }
        }
      }
      if (!acc) await streamFallbackPlan();
    } catch {
      await streamFallbackPlan();
    } finally {
      setAiLoading(false);
    }
  };

  if (!isOpen && !embedded) return null;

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
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Calculator className="w-7 h-7 text-amber-500" />
            <div>
              <h1 className="font-sans text-2xl font-bold text-foreground">
                Scientific Pollination Planning &amp; Bloom Synchrony
              </h1>
              <p className="text-xs text-muted-foreground">
                Separates simultaneous floral competition (Free 1993) from off-season nutritional buffers · Zero-harm pesticide interlock
              </p>
            </div>
          </div>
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

        {/* Live Site Microclimate, Copernicus DEM Topography & Anomaly Guard */}
        <SiteMicroclimateTopographyBanner
          onSnapshotReady={(snap) => {
            setSiteSnapshot(snap);
            if (!autoAppliedSite) {
              setAutoAppliedSite(true);
              applySiteSnapshot(snap, true);
            }
          }}
          onApplyLiveToModel={(snap) => applySiteSnapshot(snap, false)}
        />

        {/* Precise Hive Placement Sync Banner */}
        {precisePlacement && precisePlacement.pads.length > 0 && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-foreground">
                  Synced with Precise GPS Hive Placement ({precisePlacement.pads.length} pads · {precisePlacement.totalHives} hives · {precisePlacement.acres} ac)
                </div>
                <div className="text-muted-foreground">
                  Real non-symmetrical field coverage: <strong className="text-foreground">{precisePlacement.meanFieldSaturationPct}%</strong> mean saturation · <strong className="text-foreground">{precisePlacement.coldSpotPct}%</strong> cold spots · Effective decay λ = {precisePlacement.effectiveDecayLambdaM} m (no uniform grid guesswork).
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => applyPrecisePlacement(precisePlacement, false)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0"
            >
              Re-Sync GPS Pads
            </button>
          </div>
        )}

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 rounded-2xl border border-border bg-card">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Target Crop</span>
            <select
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (D={c.dependencyD})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Total Acreage (ac)</span>
            <input
              type="number"
              min={1}
              value={acres}
              onChange={(e) => setAcres(Math.max(1, +e.target.value || 1))}
              className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Sourcing Region</span>
            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
            />
          </label>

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
              Bloom Temp: {ambientTempC}°C · Wind: {windKmh} km/h
            </span>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <input
                type="range"
                min={10}
                max={42}
                value={ambientTempC}
                onChange={(e) => setAmbientTempC(+e.target.value)}
                className="w-full accent-amber-500"
              />
              <input
                type="range"
                min={0}
                max={38}
                value={windKmh}
                onChange={(e) => setWindKmh(+e.target.value)}
                className="w-full accent-amber-500"
              />
            </div>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Simultaneous Competing Weeds: {competingFloraPct}% (η_C={proof.etaCompetition})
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
        </div>

        {/* Scientific Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
            <p className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-300">
              Precision Stocking (≥90% Set)
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {proof.optimalHivesFor90Saturation} hives
            </p>
            <p className="text-xs text-muted-foreground font-mono">
              Intro at: {crop.introBloomPct}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <p className="text-xs font-semibold uppercase text-emerald-700 dark:text-emerald-300">
              Proven Yield Lift
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              +{proof.yieldLiftPct}%
            </p>
            <p className="text-xs text-muted-foreground font-mono">
              95% CI: +{proof.yieldLiftLowPct}% – +{proof.yieldLiftHighPct}%
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Incremental Crop Mass
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              +{proof.totalYieldGainKg.toLocaleString()} kg
            </p>
            <p className="text-xs text-muted-foreground font-mono">
              +${proof.grossRevenueLiftUsd.toLocaleString()} gross value
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Net Agronomic ROI
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {proof.netRoiRatio}×
            </p>
            <p className="text-xs text-muted-foreground font-mono">
              Klein D={crop.dependencyD} · {Math.round(proof.stigmaticSaturation * 100)}% sat
            </p>
          </div>
        </div>

        {/* Individual Crop Weather, VPD, Barometric Pressure & Forage Yield Causality */}
        <CropYieldCausalityPanel showCropSelector={false} />

        {/* Pre/Post-Bloom Buffer Selector + Pesticide Safety Banner */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 space-y-2.5">
            <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Sprout className="w-4 h-4 text-emerald-600" />
              Off-Season Nutritional Buffer Flora (Pre- &amp; Post-Bloom Only)
            </p>
            <p className="text-xs text-muted-foreground">
              Scientifically separated from in-bloom weeds: select hedgerow/cover species that
              nourish colonies before &amp; after {crop.name} flowering without competing during anthesis.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                "Black Locust",
                "Manuka",
                "Sidr",
                "Sunflower",
                "Almond",
                "Apple",
                "Canola",
                "Linden",
                "Eucalyptus",
                "White Clover",
                "Borage",
                "Phacelia",
                "Coffee",
                "Mango",
              ].map((name) => {
                const active = selectedBuffers.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleBuffer(name)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                      active
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-2">
            <p className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              Mandatory Pollinator Spray-Safety Interlock
            </p>
            <p className="text-xs text-foreground/90 leading-relaxed">
              Zero daytime insecticide or systemic spraying during the{" "}
              <strong>{crop.bloomDays}-day</strong> flowering window. Require 48-hour grower
              notice; emergency low-toxicity applications restricted to{" "}
              <strong>22:00–04:30</strong>.
            </p>
            <p className="text-xs text-muted-foreground flex items-center gap-1 pt-1">
              <FlaskConical className="w-3.5 h-3.5 text-amber-500" />
              {crop.citation}
            </p>
          </div>
        </div>

        {/* Generate Scientific Plan */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Generate Evidence-Backed Field Deployment Plan
              </h3>
              <p className="text-xs text-muted-foreground">
                Includes bloom timing, spatial drop spacing, floral competition control, and bagged-flower yield proof protocol.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runAI()}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs px-4 py-2.5 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {aiLoading ? "Building Plan..." : "Generate Scientific Plan"}
            </button>
          </div>

          {aiText && (
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm">
              <MarkdownRenderer content={aiText} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
