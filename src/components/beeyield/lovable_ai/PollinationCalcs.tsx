import { useState, useEffect, useMemo } from "react";
import {
  X,
  Calculator,
  Truck,
  Sprout,
  Calendar,
  Sparkles,
  Loader2,
  FlaskConical,
  TrendingUp,
  AlertTriangle,
  Flower2,
  MapPin,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import {
  SCIENTIFIC_CROPS,
  computeForageFlightBiophysics,
  computeScientificYieldProof,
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
import { CropYieldCausalityPanel } from "@/components/beeyield/CropYieldCausalityPanel";
import { evaluateColonyHealthGate } from "@/lib/colony-health-pollination-gate";
import { SiteMicroclimateTopographyBanner } from "@/components/beeyield/SiteMicroclimateTopographyBanner";
import type { SiteMicroclimateSnapshot } from "@/lib/site-microclimate-topography";
import { beeyieldService } from "@/services/beeyieldService";
import {
  fetchLiveIoTColonyHealth,
  summarizeIoTColonyHealth,
  type IoTColonyHealthSummary,
} from "@/lib/iot-colony-health-sync";
import { IoTColonyHealthStatusCard } from "@/components/beeyield/IoTColonyHealthStatusCard";
import { computeFrameAccountingLedger } from "@/lib/pollinationCalculations";
import { FrameAccountingLedgerCard } from "@/components/beeyield/FrameAccountingLedgerCard";
import { CebaDataDrivenPollinationCard } from "@/components/beeyield/CebaDataDrivenPollinationCard";
import {
  loadSharedPollinationContext,
  subscribePollinationContext,
  type PreciseHivePlacementSnapshot,
} from "@/lib/pollinationPhenologyAndReports";

export default function PollinationCalcs({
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
  const initialSharedCtx = useMemo(() => loadSharedPollinationContext(), []);
  const [precisePlacement, setPrecisePlacement] = useState<PreciseHivePlacementSnapshot | null>(
    () => initialSharedCtx.precisePlacement
  );
  const [linkedBloom, setLinkedBloom] = useState<LinkedBloomPhenology | null>(() =>
    getLinkedBloomPhenology()
  );
  const [cropId, setCropId] = useState(
    () =>
      initialSharedCtx.precisePlacement?.cropId ||
      getLinkedBloomPhenology()?.cropId ||
      initialSharedCtx.cropId ||
      "mango"
  );
  const [hectares, setHectares] = useState(
    () => initialSharedCtx.precisePlacement?.hectares || initialSharedCtx.hectares || 10
  );
  const [currentHives, setCurrentHives] = useState(
    () => initialSharedCtx.precisePlacement?.totalHives || initialSharedCtx.hives || 30
  );
  const [framesPerHive, setFramesPerHive] = useState(
    () => initialSharedCtx.precisePlacement?.framesPerHive || initialSharedCtx.framesPerHive || 8
  );
  const [ambientTempC, setAmbientTempC] = useState(
    () => initialSharedCtx.precisePlacement?.ambientTempC || initialSharedCtx.ambientTempC || 28
  );
  const [windKmh, setWindKmh] = useState(
    () => initialSharedCtx.precisePlacement?.windKmh || initialSharedCtx.windKmh || 12
  );
  const [relativeHumidityPct, setRelativeHumidityPct] = useState(
    () => initialSharedCtx.relativeHumidityPct || 55
  );
  const [competingFloraPct, setCompetingFloraPct] = useState(
    () => initialSharedCtx.precisePlacement?.competingFloraPct ?? 20
  );
  const [transportKm, setTransportKm] = useState(45);
  const [hivesPerTruck, setHivesPerTruck] = useState(48);
  const [costPerKm, setCostPerKm] = useState(2.2);
  const [hiveRentalUsd, setHiveRentalUsd] = useState(65);
  const [bloomStart, setBloomStart] = useState<string>(
    () => getLinkedBloomPhenology()?.bloomStart || new Date().toISOString().slice(0, 10)
  );
  const [aiNarrative, setAiNarrative] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [siteSnapshot, setSiteSnapshot] = useState<SiteMicroclimateSnapshot | null>(null);
  const [autoAppliedSite, setAutoAppliedSite] = useState(false);
  const [userRegistryHiveCount, setUserRegistryHiveCount] = useState<number | null>(null);
  const [iotHealth, setIotHealth] = useState<IoTColonyHealthSummary>(() =>
    summarizeIoTColonyHealth([], []),
  );
  const [iotLoading, setIotLoading] = useState(false);
  const [frameOverrides, setFrameOverrides] = useState<Record<string, { beeFrames?: number; broodFrames?: number }>>({});

  const accountedHives = useMemo(
    () =>
      iotHealth.hiveUnits.map((h) => {
        const key = h.hiveId || "";
        const ov = key ? frameOverrides[key] : undefined;
        if (!ov) return h;
        const cap = h.boxCapacityFrames ?? 10;
        const nextBee = Math.max(0, Math.min(cap, ov.beeFrames ?? h.frameCount));
        const nextBrood = Math.max(0, Math.min(nextBee, ov.broodFrames ?? h.broodFrames ?? Math.round(nextBee * 0.5)));
        return { ...h, frameCount: nextBee, broodFrames: nextBrood };
      }),
    [iotHealth.hiveUnits, frameOverrides],
  );

  const handleAdjustHiveFrames = (hiveId: string, field: "beeFrames" | "broodFrames", delta: number) => {
    const base = accountedHives.find((h) => h.hiveId === hiveId);
    if (!base) return;
    const cap = base.boxCapacityFrames ?? 10;
    const curBee = base.frameCount;
    const curBrood = base.broodFrames ?? Math.round(curBee * 0.5);
    const nextBee = field === "beeFrames" ? Math.max(0, Math.min(cap, curBee + delta)) : curBee;
    const nextBrood = field === "broodFrames" ? Math.max(0, Math.min(nextBee, curBrood + delta)) : Math.min(nextBee, curBrood);
    setFrameOverrides((prev) => ({
      ...prev,
      [hiveId]: { beeFrames: nextBee, broodFrames: nextBrood },
    }));
  };

  const crop = useMemo(() => getScientificCrop(cropId), [cropId]);

  const frameLedger = useMemo(
    () =>
      computeFrameAccountingLedger(
        accountedHives,
        Number((hectares * 2.47105).toFixed(1)),
        Math.round(crop.recHivesPerHa * 0.404686 * framesPerHive) || 12,
      ),
    [accountedHives, hectares, crop.recHivesPerHa, framesPerHive],
  );

  const refreshIoTHealth = async () => {
    setIotLoading(true);
    try {
      const summary = await fetchLiveIoTColonyHealth(framesPerHive);
      setIotHealth(summary);
      if (summary.hasConnectedIoT && summary.connectedDeviceCount > 0) {
        setCurrentHives(summary.connectedDeviceCount);
      }
    } finally {
      setIotLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    beeyieldService
      .getHives()
      .then((hives) => {
        if (active && Array.isArray(hives) && hives.length > 0) {
          setUserRegistryHiveCount(hives.length);
        }
      })
      .catch(() => {
        // non-blocking if user is unauthenticated or offline
      });
    fetchLiveIoTColonyHealth(8).then((summary) => {
      if (!active) return;
      setIotHealth(summary);
      if (summary.hasConnectedIoT && summary.connectedDeviceCount > 0) {
        setCurrentHives(summary.connectedDeviceCount);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const applySiteSnapshot = (snap: SiteMicroclimateSnapshot, silent = false) => {
    setSiteSnapshot(snap);
    setAmbientTempC(Math.round(snap.temperatureC));
    setWindKmh(Math.round(snap.windKmh * snap.topography.windExposureMultiplier));
    setRelativeHumidityPct(Math.round(snap.relativeHumidityPct));
    if (!silent) {
      toast.success(
        `Applied live weather & terrain (${Math.round(snap.temperatureC)}°C, ${Math.round(snap.relativeHumidityPct)}% RH, VPD ${snap.vpdKpa.toFixed(2)} kPa, ${snap.topography.elevationM}m elev.)`,
      );
    }
  };

  const applyPrecisePlacement = (p: PreciseHivePlacementSnapshot, silent = false) => {
    setPrecisePlacement(p);
    setCropId(p.cropId);
    setHectares(Math.max(0.4, Number(p.hectares.toFixed(1))));
    setCurrentHives(Math.max(1, p.totalHives));
    setFramesPerHive(p.framesPerHive);
    setAmbientTempC(Math.round(p.ambientTempC));
    setWindKmh(Math.round(p.windKmh));
    setCompetingFloraPct(Math.round(p.competingFloraPct));
    if (!silent) {
      toast.success(
        `Applied ${p.pads.length} GPS hive pads (${p.totalHives} hives · ${p.meanFieldSaturationPct}% spatial coverage) to calculations.`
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

  useEffect(() => {
    return subscribeBloomPollinationSync(() => {
      const latest = getLinkedBloomPhenology();
      setLinkedBloom(latest);
      if (latest?.cropId) setCropId(latest.cropId);
      if (latest?.bloomStart) setBloomStart(latest.bloomStart);
    });
  }, []);

  const calc = useMemo(() => {
    const acres = Number((hectares * 2.47105).toFixed(1));
    const flight = computeForageFlightBiophysics({
      crop,
      ambientTempC,
      windKmh,
      relativeHumidityPct,
      framesPerHive,
    });
    const healthGate = evaluateColonyHealthGate();
    // Healthy bees = healthy colonies: combine inspection gate with live IoT colony health when connected
    const iotMultiplier =
      iotHealth.hasConnectedIoT && iotHealth.colonyHealthMultiplier !== null
        ? iotHealth.colonyHealthMultiplier
        : 1.0;
    const effectiveHealthyFrames = Number(
      Math.max(3, framesPerHive * healthGate.healthMultiplier * iotMultiplier).toFixed(1)
    );
    const spatialCoverageFactor =
      precisePlacement != null
        ? Math.min(1, Math.max(0.35, precisePlacement.meanFieldSaturationPct / 100))
        : 1.0;
    const proof = computeScientificYieldProof({
      crop,
      hectares,
      hives: currentHives,
      framesPerHive: effectiveHealthyFrames,
      ambientTempC,
      windKmh,
      competingFloraPressure: competingFloraPct / 100,
      spatialCoverageFactor,
      hiveCostUsd: hiveRentalUsd,
    });
    const hivesPerAcre = Number((currentHives / Math.max(0.5, acres)).toFixed(2));
    const framesPerAcre = Number(((currentHives * effectiveHealthyFrames) / Math.max(0.5, acres)).toFixed(1));

    const gap = proof.optimalHivesFor90Saturation - currentHives;
    const expectedHoneyKg = Math.round(
      crop.surplusHoneyKgPerHa * hectares * proof.combinedEnvEfficiency
    );
    const trucksNeeded = Math.max(
      1,
      Math.ceil(Math.max(currentHives, proof.optimalHivesFor90Saturation) / Math.max(1, hivesPerTruck))
    );
    const transportCost = Math.round(trucksNeeded * transportKm * 2 * costPerKm);
    const totalProgrammeCostUsd = proof.hiveInvestmentUsd + transportCost;
    const netProfitUsd = proof.grossRevenueLiftUsd - totalProgrammeCostUsd;
    const netRoi =
      totalProgrammeCostUsd > 0
        ? Number((proof.grossRevenueLiftUsd / totalProgrammeCostUsd).toFixed(2))
        : 0;

    // Bloom & deployment timeline
    const start = new Date(bloomStart || new Date().toISOString().slice(0, 10));
    const setDate = new Date(start);
    setDate.setDate(start.getDate() - 1);
    const peakDate = new Date(start);
    peakDate.setDate(start.getDate() + Math.floor(crop.bloomDays / 2));
    const removeDate = new Date(start);
    removeDate.setDate(start.getDate() + crop.bloomDays + 2);
    const extractDate = new Date(removeDate);
    extractDate.setDate(removeDate.getDate() + 7);

    const timeline = [
      { label: `Introduce hives (${crop.introBloomPct})`, date: setDate, icon: "🚚" },
      { label: "Bloom start", date: start, icon: "🌸" },
      { label: "Peak bloom & stigmatic check", date: peakDate, icon: "🌺" },
      { label: "Remove hives (petal fall +2d)", date: removeDate, icon: "🚛" },
      { label: "50/50 surplus honey check (<18.5% moisture)", date: extractDate, icon: "🍯" },
    ];

    return {
      acres,
      flight,
      hivesPerAcre,
      framesPerAcre,
      spatialCoverageFactor,
      proof,
      gap,
      expectedHoneyKg,
      trucksNeeded,
      transportCost,
      totalProgrammeCostUsd,
      netProfitUsd,
      netRoi,
      timeline,
    };
  }, [
    crop,
    hectares,
    currentHives,
    framesPerHive,
    ambientTempC,
    windKmh,
    relativeHumidityPct,
    competingFloraPct,
    transportKm,
    hivesPerTruck,
    costPerKm,
    hiveRentalUsd,
    bloomStart,
    iotHealth.hasConnectedIoT,
    iotHealth.colonyHealthMultiplier,
    precisePlacement,
  ]);

  const askAi = async () => {
    setLoadingAi(true);
    setAiNarrative("");
    const p = calc.proof;
    const prompt = `You are a pollination scientist and contracting agronomist. Given verified biophysical outputs:
Crop: ${crop.name} (${crop.scientificName}), Klein Dependency D=${crop.dependencyD}, V95=${crop.visitsFor95Set} visits/flower, Area=${hectares} ha, Deployed=${currentHives} hives (${framesPerHive} frames/hive), Optimal for 90% saturation=${p.optimalHivesFor90Saturation} hives, Gap=${calc.gap}, Temp=${ambientTempC}°C (eta_temp=${p.etaTemp}), Wind=${windKmh} km/h (eta_wind=${p.etaWind}), RH=${relativeHumidityPct}%, Competing flora=${competingFloraPct}% (eta_comp=${p.etaCompetition}), Realized visits/flower=${p.realizedVisitsPerFlower}, Stigmatic saturation=${Math.round(p.stigmaticSaturation * 100)}%, Yield lift=+${p.yieldLiftPct}% (95% CI ${p.yieldLiftLowPct}–${p.yieldLiftHighPct}%), Net ROI=${calc.netRoi}x${
      siteSnapshot
        ? `, Elevation=${siteSnapshot.topography.elevationM}m, Slope=${siteSnapshot.topography.slopePct}% (${siteSnapshot.topography.aspectCardinal}), Landform=${siteSnapshot.topography.landform}, VPD=${siteSnapshot.vpdKpa.toFixed(2)}kPa, Gusts=${Math.round(siteSnapshot.windGustsKmh)}km/h, Anomalies=${siteSnapshot.anomalies.map((a) => a.title).join("; ") || "None"}`
        : ""
    }.
In <=200 words give a strictly grounded tactical plan referencing ONLY these numbers: (1) stocking gap action, (2) microclimate/competition mitigation, (3) pesticide & transport safety, (4) physical verification method.`;

    const streamFallbackContractPlan = async () => {
      const plan = `### Scientific Pollination Assessment: ${crop.name} (${crop.scientificName})
- **Pollination Adequacy Score**: **${p.pollinationAdequacyScore} / 100** (${Math.round(p.stigmaticSaturation * 100)}% stigmatic saturation at **${p.realizedVisitsPerFlower} visits/flower** vs V95 = ${crop.visitsFor95Set})
- **Stocking Requirement**: **${p.optimalHivesFor90Saturation} hives** (${framesPerHive} frames/hive) for ≥90% saturation | **Gap**: ${calc.gap > 0 ? `+${calc.gap} hives short` : `${Math.abs(calc.gap)} hive surplus`}
- **Mechanistic Yield Proof (Klein 2007 / Garibaldi 2013)**: **+${p.yieldLiftPct}%** (95% ecological CI: **+${p.yieldLiftLowPct}% to +${p.yieldLiftHighPct}%**, +${p.totalYieldGainKg.toLocaleString()} kg across ${hectares} ha)
- **Economics**: +$${p.grossRevenueLiftUsd.toLocaleString()} gross crop lift vs $${calc.totalProgrammeCostUsd.toLocaleString()} total hive + transport cost (**${calc.netRoi}× ROI**)

---
1. **Gap & Strength Action**: ${calc.gap > 0 ? `Add ${calc.gap} Grade-A (≥8-frame) colonies or boost colony strength to ≥8 frames to close the stigmatic saturation deficit.` : "Current colony density satisfies ≥90% stigmatic saturation; focus on uniform spatial drops."}
2. **Microclimate & Competition**: Thermal factor η_T=${p.etaTemp}, wind factor η_W=${p.etaWind}, competing flora η_C=${p.etaCompetition}${siteSnapshot ? `, Elevation ${siteSnapshot.topography.elevationM}m (${siteSnapshot.topography.landform.replace("_", " ")}), VPD ${siteSnapshot.vpdKpa.toFixed(2)} kPa` : ""}. ${siteSnapshot && siteSnapshot.anomalies.length > 0 ? `Active anomalies: ${siteSnapshot.anomalies.map((a) => `${a.title} (${a.mitigation})`).join(" | ")}` : ambientTempC >= 34 ? "High dryland heat (>34°C): shade hives and place water stations within 40 m to reduce water-foraging diversion." : "Temperature within optimal foraging band."} ${competingFloraPct >= 30 && crop.nectarAttractiveness < 6 ? "Mow competing flowering weeds inside orchard rows before hive arrival." : ""}
3. **Transport & Biosecurity**: Move ${calc.trucksNeeded} truck(s) (${transportKm} km) strictly at night (21:00–04:30) with screened ventilation; enforce 48h grower spray notice and zero daytime insecticide application.
4. **Field Verification**: Confirm visits/flower via 5-minute midday transect counts across 10 trees/plots and bag 20 control panicles/flowers to measure true on-farm yield lift.`;
      const words = plan.split(/(\s+)/);
      let acc = "";
      for (let i = 0; i < words.length; i += 6) {
        acc += words.slice(i, i + 6).join("");
        setAiNarrative(acc);
        await new Promise((r) => setTimeout(r, 10));
      }
      toast.success("Scientific pollination brief generated");
    };

    try {
      const resp = await fetch("/api/public/beegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: prompt }],
          promptVariant: "baseline",
        }),
      });
      if (!resp.ok || !resp.body) {
        await streamFallbackContractPlan();
        return;
      }
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let acc = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const ln of lines) {
          if (!ln.startsWith("data: ")) continue;
          const data = ln.slice(6).trim();
          if (data === "[DONE]") break;
          try {
            const j = JSON.parse(data);
            const delta = j.choices?.[0]?.delta?.content;
            if (delta) {
              acc += delta;
              setAiNarrative(acc);
            }
          } catch {
            // ignore partial SSE chunks
          }
        }
      }
      if (!acc) await streamFallbackContractPlan();
    } catch {
      await streamFallbackContractPlan();
    } finally {
      setLoadingAi(false);
    }
  };

  if (!isOpen && !embedded) return null;

  const p = calc.proof;
  const maxCurveX = Math.max(
    ...p.responseCurve.map((pt) => pt.hivesPerHa),
    1
  );
  const currentHivesPerHa = currentHives / Math.max(0.1, hectares);
  const currentDotX = Math.min(280, (currentHivesPerHa / maxCurveX) * 280);
  const currentDotY = 110 - p.stigmaticSaturation * 95;
  const curvePath = p.responseCurve
    .map((pt, idx) => {
      const x = (pt.hivesPerHa / maxCurveX) * 280;
      const y = 110 - (pt.saturationPct / 100) * 95;
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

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
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-[#1B9157] shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-sans text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Scientific Pollination Calculators &amp; Yield Proof
              </h1>
              <p className="text-xs text-muted-foreground">
                Klein et al. (2007) Dependency · Garibaldi et al. (2013) Stigmatic Saturation · Delaplane &amp; Mayer (2000) Forager Workforce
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
                  onClick={() => onTabChange("precision-drilldown")}
                  className="px-3 h-9 rounded-lg border border-border hover:border-emerald-500/50 text-xs font-semibold"
                >
                  Drill-Down Grid
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const scenario = saveLinkedPollinationScenario({
                      sourceTool: "pollination-calcs",
                      cropId: crop.id,
                      cropName: crop.name,
                      acres: calc.acres,
                      hectares,
                      hives: currentHives,
                      framesPerHive,
                      hivesPerAcre: calc.hivesPerAcre,
                      framesPerAcre: calc.framesPerAcre,
                      recommendedHivesPerAcre: calc.flight.recommendedHivesPerAcre,
                      optimalHives: calc.proof.optimalHivesFor90Saturation,
                      gapHives: calc.gap,
                      ambientTempC,
                      windKmh,
                      relativeHumidityPct,
                      competingFloraPct,
                      stigmaticSaturationPct: Math.round(calc.proof.stigmaticSaturation * 100),
                      yieldLiftPct: calc.proof.yieldLiftPct,
                      yieldLiftLowPct: calc.proof.yieldLiftLowPct,
                      yieldLiftHighPct: calc.proof.yieldLiftHighPct,
                      netRoi: calc.netRoi,
                      optimalClusterSpacingM: calc.flight.optimalClusterSpacingM,
                      effectiveForagingRadiusM: calc.flight.effectiveForagingRadiusM,
                      effectiveFlightHoursPerDay: calc.flight.effectiveFlightHoursPerDay,
                      flightStatus: calc.flight.flightStatus,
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
            {userRegistryHiveCount !== null && (
              <button
                type="button"
                onClick={() => {
                  setCurrentHives(userRegistryHiveCount);
                  toast.success(`Loaded ${userRegistryHiveCount} hives from your BeeYield registry`);
                }}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 text-xs font-semibold"
              >
                Use My Hives ({userRegistryHiveCount})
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

        {/* CEBA AI Daily Data-Trained Pollination Calibration */}
        <CebaDataDrivenPollinationCard
          apiaryName={siteSnapshot ? `${siteSnapshot.latitude.toFixed(3)}, ${siteSnapshot.longitude.toFixed(3)}` : undefined}
          latitude={siteSnapshot?.latitude ?? null}
          longitude={siteSnapshot?.longitude ?? null}
          hivesCount={userRegistryHiveCount ?? currentHives}
          cropName={cropId}
          onApplyLiveCalibration={(prof) => {
            setAmbientTempC(Math.round(prof.ambientTempC));
            setWindKmh(Math.round(prof.windKmh));
            setRelativeHumidityPct(Math.round(prof.relativeHumidityPct));
            setCompetingFloraPct(Math.round(prof.derivedCompetingFloraPct));
            toast.success(
              `Applied today's trained daily data points (${Math.round(prof.ambientTempC)}°C, ${Math.round(prof.windKmh)} km/h wind, ${prof.derivedCompetingFloraPct}% competing flora from Sentinel-2 NDVI) to Pollination Calculators.`
            );
          }}
          onAskCeba={onTabChange ? (prompt) => onTabChange("assistant", prompt) : undefined}
        />

        {/* Precise Hive Placement Sync Banner (Removes 100%-Symmetry Assumption) */}
        {precisePlacement && precisePlacement.pads.length > 0 ? (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-foreground">
                  Synced with Precise Hive Placement ({precisePlacement.pads.length} GPS pads · {precisePlacement.totalHives} hives · {precisePlacement.hectares} ha)
                </div>
                <div className="text-muted-foreground">
                  Calculations use actual non-symmetrical field coverage (<strong className="text-foreground">{precisePlacement.meanFieldSaturationPct}%</strong> saturation · <strong className="text-foreground">{precisePlacement.coldSpotPct}%</strong> cold spots · λ = {precisePlacement.effectiveDecayLambdaM} m) instead of uniform grid symmetry.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => applyPrecisePlacement(precisePlacement, false)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                Re-Sync Pads
              </button>
              {onTabChange && (
                <button
                  type="button"
                  onClick={() => onTabChange("site-map")}
                  className="px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground"
                >
                  Edit Placement
                </button>
              )}
            </div>
          </div>
        ) : onTabChange ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Currently assuming uniform field coverage (100% spatial symmetry). Place GPS hive pads to factor in real field shape and cold spots.
            </span>
            <button
              type="button"
              onClick={() => onTabChange("site-map")}
              className="px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-500/15"
            >
              Open Hive Placement Map
            </button>
          </div>
        ) : null}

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

        {/* Strict IoT Colony Health Sync (Healthy Bees = Healthy Colonies · No IoT, No Data) */}
        <IoTColonyHealthStatusCard
          summary={iotHealth}
          loading={iotLoading}
          onRefresh={() => void refreshIoTHealth()}
        />

        {/* Per-Hive Frame-by-Frame Accounting & Frames-Per-Acre Benefits Ledger */}
        <FrameAccountingLedgerCard
          ledger={frameLedger}
          targetFpa={Math.round(crop.recHivesPerHa * 0.404686 * framesPerHive) || 12}
          totalAcres={calc.acres}
          onAdjustHiveFrames={handleAdjustHiveFrames}
        />

        {/* Linked Bloom Phenology & A. m. scutellata Flight Biophysics Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs space-y-1">
            <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Flower2 className="w-3.5 h-3.5" />
              Bloom Phenology Link:{" "}
              {linkedBloom ? `${linkedBloom.cropName} · ${linkedBloom.stageLabel}` : `${crop.name} (${crop.introBloomPct})`}
            </div>
            <p className="text-muted-foreground">
              {linkedBloom
                ? linkedBloom.deploymentAction
                : `Diurnal peak: ${calc.flight.diurnalPeakWindow}.`}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs space-y-1">
            <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5" />
                Hives/Acre &amp; Flight Biophysics ({calc.acres} ac)
              </span>
              <span className="uppercase text-xs px-2 py-0.5 rounded-full bg-emerald-600/15">
                {calc.flight.flightStatus} · {calc.flight.effectiveFlightHoursPerDay} h/d
              </span>
            </div>
            <p className="text-muted-foreground">
              <b>{calc.hivesPerAcre} hives/ac</b> ({calc.framesPerAcre} frames/ac vs target{" "}
              {calc.flight.recommendedHivesPerAcre} hives/ac) · Spacing{" "}
              <b>&le;{calc.flight.optimalClusterSpacingM} m</b> · 80% reach{" "}
              <b>{calc.flight.effectiveForagingRadiusM} m</b>
            </p>
          </div>
        </div>

        <ColonyHealthPollinationGateCard onTabChange={onTabChange} />

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 p-5 rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Crop Species</span>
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
            <span className="font-semibold text-muted-foreground">Orchard / Field Area (ha)</span>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={hectares}
              onChange={(e) => setHectares(Math.max(0.5, +e.target.value || 1))}
              className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Deployed Hives</span>
            <input
              type="number"
              min={0}
              value={currentHives}
              onChange={(e) => setCurrentHives(Math.max(0, +e.target.value || 0))}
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
              className="w-full accent-amber-500 mt-2"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Bloom Temp: {ambientTempC}°C (η_T={p.etaTemp})
            </span>
            <input
              type="range"
              min={10}
              max={42}
              value={ambientTempC}
              onChange={(e) => setAmbientTempC(+e.target.value)}
              className="w-full accent-amber-500 mt-2"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Avg Wind: {windKmh} km/h (η_W={p.etaWind})
            </span>
            <input
              type="range"
              min={0}
              max={38}
              value={windKmh}
              onChange={(e) => setWindKmh(+e.target.value)}
              className="w-full accent-amber-500 mt-2"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">
              Competing Wild Flora: {competingFloraPct}% (η_C={p.etaCompetition})
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={competingFloraPct}
              onChange={(e) => setCompetingFloraPct(+e.target.value)}
              className="w-full accent-amber-500 mt-2"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-muted-foreground">Bloom Start Date</span>
            <input
              type="date"
              value={bloomStart}
              onChange={(e) => setBloomStart(e.target.value)}
              className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
            />
          </label>
        </div>

        {/* Scientific Proof KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-card shadow-xs p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Projected Yield Lift
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              +{p.yieldLiftPct}%
            </p>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              95% CI: +{p.yieldLiftLowPct}% – +{p.yieldLiftHighPct}%
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-white dark:bg-card shadow-xs p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              Stigmatic Saturation S(v)
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {Math.round(p.stigmaticSaturation * 100)}%
            </p>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              {p.realizedVisitsPerFlower} / {crop.visitsFor95Set} visits/flower
            </p>
          </div>

          <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Optimal Hives (≥90% Set)
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {p.optimalHivesFor90Saturation} hives
            </p>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              {calc.gap > 0 ? `+${calc.gap} short` : `${Math.abs(calc.gap)} surplus`} · {p.activeForagersPerHa.toLocaleString()} foragers/ha
            </p>
          </div>

          <div className="rounded-2xl border border-border/80 bg-white dark:bg-card shadow-xs p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Agronomic ROI
            </p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {calc.netRoi}×
            </p>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              +${p.grossRevenueLiftUsd.toLocaleString()} vs ${calc.totalProgrammeCostUsd.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Scientific Saturation Curve + Equation Proof */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Diminishing-Returns Pollination Response Curve
              </h3>
              <span className="text-xs font-mono text-muted-foreground">
                S(v) = 1 − e^(−ln(20)·v / V95)
              </span>
            </div>

            <svg viewBox="0 0 320 140" className="w-full h-44">
              <g transform="translate(28, 10)">
                {/* 90% target line */}
                <line
                  x1="0"
                  y1={110 - 0.9 * 95}
                  x2="280"
                  y2={110 - 0.9 * 95}
                  stroke="#10b981"
                  strokeDasharray="4 3"
                  strokeWidth="1"
                />
                <text x="278" y={110 - 0.9 * 95 - 3} textAnchor="end" fontSize="8" fill="#10b981">
                  90% saturation target
                </text>

                {/* Axes */}
                <line x1="0" y1="110" x2="280" y2="110" stroke="currentColor" strokeOpacity="0.25" />
                <line x1="0" y1="10" x2="0" y2="110" stroke="currentColor" strokeOpacity="0.25" />

                {/* Response curve */}
                <path d={curvePath} fill="none" stroke="#f59e0b" strokeWidth="2.5" />

                {/* Current deployment point */}
                <circle cx={currentDotX} cy={currentDotY} r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
                <text
                  x={Math.min(230, Math.max(8, currentDotX + 8))}
                  y={Math.max(18, currentDotY - 4)}
                  fontSize="9"
                  fontWeight="bold"
                  fill="currentColor"
                >
                  You ({currentHivesPerHa.toFixed(1)}/ha → {Math.round(p.stigmaticSaturation * 100)}%)
                </text>

                <text x="140" y="126" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.65">
                  Stocking Density (Hives / ha)
                </text>
              </g>
            </svg>

            <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-1 text-muted-foreground">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-amber-500" />
                Mechanistic Proof ({crop.citation})
              </p>
              <p>
                <strong>Klein et al. (2007) Dependency:</strong> D ={" "}
                <span className="font-mono text-foreground">{crop.dependencyD}</span> ({crop.dependencyTier}).
                Unpollinated baseline = <span className="font-mono text-foreground">{p.unpollinatedYieldKgPerHa.toLocaleString()} kg/ha</span> →
                Predicted = <span className="font-mono text-foreground">{p.predictedYieldKgPerHa.toLocaleString()} kg/ha</span> (+{p.managedYieldGainKgPerHa.toLocaleString()} kg/ha from managed bees).
              </p>
              <p>{crop.biologyNote}</p>
            </div>
          </div>

          {/* Logistics, Cost & Bloom Timeline */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-500" />
              Transport, Economics &amp; Bloom Schedule
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Distance (km)</span>
                <input
                  type="number"
                  min={0}
                  value={transportKm}
                  onChange={(e) => setTransportKm(Math.max(0, +e.target.value || 0))}
                  className="w-full h-8 rounded border border-border bg-background px-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Hives/truck</span>
                <input
                  type="number"
                  min={1}
                  value={hivesPerTruck}
                  onChange={(e) => setHivesPerTruck(Math.max(1, +e.target.value || 1))}
                  className="w-full h-8 rounded border border-border bg-background px-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Hive $/season</span>
                <input
                  type="number"
                  min={0}
                  value={hiveRentalUsd}
                  onChange={(e) => setHiveRentalUsd(Math.max(0, +e.target.value || 0))}
                  className="w-full h-8 rounded border border-border bg-background px-2"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-muted/40 p-2.5">
                <p className="text-xs text-muted-foreground">Round-trip transport</p>
                <p className="font-mono font-bold text-foreground">
                  {calc.trucksNeeded} truck(s) · ${calc.transportCost}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-2.5">
                <p className="text-xs text-muted-foreground">Surplus Honey (50/50)</p>
                <p className="font-mono font-bold text-foreground">
                  ~{calc.expectedHoneyKg} kg
                </p>
              </div>
            </div>

            {ambientTempC >= 35 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Dryland heat stress ({ambientTempC}°C): foragers divert to water collection for
                  evaporative brood cooling (η_T={p.etaTemp}). Provide shaded hives &amp; water within 40 m.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-500" />
                Bloom &amp; Harvest Timeline ({crop.bloomDays}d bloom)
              </p>
              {calc.timeline.map((step) => (
                <div
                  key={step.label}
                  className="flex items-center justify-between text-xs py-1 border-b border-border/50 last:border-none"
                >
                  <span>
                    {step.icon} {step.label}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {step.date.toISOString().slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Individual Crop Weather, VPD, Barometric Pressure & Forage Yield Causality */}
        <CropYieldCausalityPanel showCropSelector={false} />

        {/* AI Scientific Brief */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Grounded Agronomist Action Plan
              </h3>
              <p className="text-xs text-muted-foreground">
                Strictly bound to the computed Klein/Garibaldi biophysical metrics above.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void askAi()}
              disabled={loadingAi}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs px-4 py-2.5 disabled:opacity-60"
            >
              {loadingAi ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {loadingAi ? "Generating..." : "Generate Scientific Brief"}
            </button>
          </div>
          {aiNarrative && (
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs whitespace-pre-wrap leading-relaxed text-foreground">
              {aiNarrative}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
