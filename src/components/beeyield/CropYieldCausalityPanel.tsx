import React, { useEffect, useMemo, useState } from "react";
import {
  Thermometer,
  Droplets,
  Gauge,
  Wind,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  Sprout,
  TrendingUp,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SCIENTIFIC_CROPS } from "@/lib/pollinationScience";
import {
  loadSharedPollinationContext,
  saveSharedPollinationContext,
  subscribePollinationContext,
  type SharedPollinationContext,
} from "@/lib/pollinationPhenologyAndReports";
import { computeCropYieldCausality } from "@/lib/cropYieldBiophysics";

interface CropYieldCausalityPanelProps {
  /** Optional compact mode hides the top crop selector when parent already has one */
  showCropSelector?: boolean;
  className?: string;
}

export const CropYieldCausalityPanel: React.FC<CropYieldCausalityPanelProps> = ({
  showCropSelector = true,
  className,
}) => {
  const [ctx, setCtx] = useState<SharedPollinationContext>(() =>
    loadSharedPollinationContext()
  );

  useEffect(() => subscribePollinationContext(setCtx), []);

  const update = (patch: Partial<SharedPollinationContext>) => {
    setCtx(saveSharedPollinationContext(patch));
  };

  const causality = useMemo(() => computeCropYieldCausality(ctx), [ctx]);

  const factorBadges = [
    {
      label: "Pollen Temp",
      pct: Math.round(causality.factors.etaPollenTemp * 100),
      sub: `${ctx.ambientTempC}°C`,
    },
    {
      label: "Humidity / VPD",
      pct: Math.round(causality.factors.etaHumidityVpd * 100),
      sub: `${causality.vpdKpa.toFixed(2)} kPa`,
    },
    {
      label: "Nectar Flow",
      pct: Math.round(causality.factors.etaNectarViscosity * 100),
      sub: `${ctx.relativeHumidityPct}% RH`,
    },
    {
      label: "Barometric",
      pct: Math.round(causality.factors.etaBarometric * 100),
      sub: `${ctx.pressureDelta3hHpa >= 0 ? "+" : ""}${ctx.pressureDelta3hHpa.toFixed(1)} hPa`,
    },
    {
      label: "Forage Flight",
      pct: Math.round(causality.factors.etaFlightForage * 100),
      sub: `${ctx.forageFlightRadiusM} m`,
    },
    {
      label: "Bloom Sync",
      pct: Math.round(causality.factors.etaBloomSync * 100),
      sub: `BBCH ${ctx.bbchStage}`,
    },
  ];

  return (
    <section
      className={cn(
        "rounded-2xl border border-emerald-500/30 bg-card shadow-sm overflow-hidden",
        className
      )}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-border bg-emerald-500/5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Sprout className="w-4 h-4 text-emerald-600" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Individual Crop Yield-Causality Engine · Live Weather, VPD, Pressure &amp; Forage Coupling
            </div>
            <h3 className="text-sm sm:text-base font-bold text-foreground mt-0.5">
              {causality.crop.name} (<em>{causality.crop.scientificName}</em>) —{" "}
              <span className="text-emerald-600">
                {causality.realizedYieldKgPerHa.toLocaleString()} kg/ha (+{causality.realizedYieldLiftPct}%)
              </span>
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {showCropSelector && (
            <select
              value={ctx.cropId}
              onChange={(e) => update({ cropId: e.target.value })}
              className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground"
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-background border border-border text-foreground">
            Recoverable Gap:{" "}
            <span className="text-amber-600">
              +{causality.totalRecoverableKg.toLocaleString()} kg (+$
              {causality.totalRecoverableUsd.toLocaleString()})
            </span>
          </span>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Live Synced Microclimate + Forage Flight Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 p-3.5 rounded-xl bg-muted/30 border border-border text-xs">
          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Thermometer className="w-3.5 h-3.5 text-amber-500" /> Temp
              </span>
              <span className="text-foreground font-mono">{ctx.ambientTempC}°C</span>
            </div>
            <input
              type="range"
              min={8}
              max={42}
              step={1}
              value={ctx.ambientTempC}
              onChange={(e) => update({ ambientTempC: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
            <div className="text-[10px] text-muted-foreground">
              Opt {causality.profile.pollenOptMinC}–{causality.profile.pollenOptMaxC}°C
            </div>
          </label>

          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-sky-500" /> Humidity
              </span>
              <span className="text-foreground font-mono">{ctx.relativeHumidityPct}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={98}
              step={1}
              value={ctx.relativeHumidityPct}
              onChange={(e) => update({ relativeHumidityPct: Number(e.target.value) })}
              className="w-full accent-sky-600"
            />
            <div className="text-[10px] text-muted-foreground">
              VPD <strong className="text-foreground">{causality.vpdKpa.toFixed(2)} kPa</strong> (max{" "}
              {causality.profile.maxSafeVpdKpa})
            </div>
          </label>

          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-indigo-500" /> Pressure
              </span>
              <span className="text-foreground font-mono">{ctx.surfacePressureHpa} hPa</span>
            </div>
            <input
              type="range"
              min={800}
              max={1030}
              step={2}
              value={ctx.surfacePressureHpa}
              onChange={(e) => update({ surfacePressureHpa: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
            <div className="text-[10px] text-muted-foreground">Altitude air density</div>
          </label>

          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-purple-500" /> ΔP (3h)
              </span>
              <span className="text-foreground font-mono">
                {ctx.pressureDelta3hHpa >= 0 ? "+" : ""}
                {ctx.pressureDelta3hHpa.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={-6}
              max={4}
              step={0.5}
              value={ctx.pressureDelta3hHpa}
              onChange={(e) => update({ pressureDelta3hHpa: Number(e.target.value) })}
              className="w-full accent-purple-600"
            />
            <div className="text-[10px] text-muted-foreground">
              {causality.baroState === "storm_suppression"
                ? "Storm front drop"
                : causality.baroState === "pre_front_surge"
                ? "Pre-front surge"
                : "Stable"}
            </div>
          </label>

          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-teal-500" /> Wind
              </span>
              <span className="text-foreground font-mono">{ctx.windKmh} km/h</span>
            </div>
            <input
              type="range"
              min={0}
              max={38}
              step={1}
              value={ctx.windKmh}
              onChange={(e) => update({ windKmh: Number(e.target.value) })}
              className="w-full accent-teal-600"
            />
            <div className="text-[10px] text-muted-foreground">Flight shear limit 24 km/h</div>
          </label>

          <label className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Navigation className="w-3.5 h-3.5 text-emerald-500" /> Forage Reach
              </span>
              <span className="text-foreground font-mono">{ctx.forageFlightRadiusM} m</span>
            </div>
            <input
              type="range"
              min={100}
              max={800}
              step={20}
              value={ctx.forageFlightRadiusM}
              onChange={(e) => update({ forageFlightRadiusM: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
            <div className="text-[10px] text-muted-foreground">
              Opt ≤{causality.profile.optimalForageRadiusM} m
            </div>
          </label>
        </div>

        {/* 6 Biophysical Efficiency Multipliers */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {factorBadges.map((f) => {
            const tone =
              f.pct >= 90
                ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                : f.pct >= 72
                ? "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300"
                : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300";
            return (
              <div key={f.label} className={cn("rounded-xl border p-2.5", tone)}>
                <div className="text-[10px] uppercase font-semibold opacity-80">{f.label}</div>
                <div className="text-lg font-extrabold">{f.pct}%</div>
                <div className="text-[10px] opacity-80 font-mono">{f.sub}</div>
              </div>
            );
          })}
        </div>

        {/* Crop-Specific Commercial Yield Components (Unique per Crop!) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-foreground inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              {causality.crop.name} Specific Commercial Yield Components
            </span>
            <span className="text-[11px] text-muted-foreground">
              {causality.profile.reproductiveRiskMechanism}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {causality.yieldComponents.map((comp) => (
              <div
                key={comp.label}
                className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase text-muted-foreground">
                    {comp.label}
                  </span>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold",
                      comp.status === "optimal"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : comp.status === "moderate"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "bg-red-500/15 text-red-700 dark:text-red-300"
                    )}
                  >
                    Target: {comp.target}
                  </span>
                </div>
                <div className="text-xl font-extrabold text-foreground">{comp.value}</div>
                <p className="text-[11px] text-muted-foreground leading-snug">{comp.explanation}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Counterfactual Per-Driver Yield Loss & Recovery Action Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-foreground">
              Exact Yield-Loss Attribution &amp; Crop-Specific Recovery Actions ({ctx.hectares} ha)
            </span>
            <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" /> {causality.profile.physiologyCitation}
            </span>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {causality.attributions.map((attr) => (
              <div
                key={attr.id}
                className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs bg-background/60 hover:bg-muted/20"
              >
                <div className="space-y-0.5 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {attr.severity === "optimal" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle
                        className={cn(
                          "w-3.5 h-3.5 shrink-0",
                          attr.severity === "critical" ? "text-red-500" : "text-amber-500"
                        )}
                      />
                    )}
                    <span className="font-bold text-foreground">{attr.driver}</span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {attr.currentReading} · {attr.efficiencyPct}% eff
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground pl-5">{attr.recoveryAction}</p>
                </div>
                <div className="text-right shrink-0 pl-5 md:pl-0">
                  {attr.kgLostTotal > 0 ? (
                    <>
                      <div className="font-extrabold text-red-600 dark:text-red-400">
                        −{attr.kgLostTotal.toLocaleString()} kg (−{attr.kgLostPerHa} kg/ha)
                      </div>
                      <div className="text-[11px] font-semibold text-muted-foreground">
                        −${attr.usdLostTotal.toLocaleString()} USD recoverable
                      </div>
                    </>
                  ) : (
                    <span className="text-[11px] font-bold text-emerald-600">Optimal (0 kg loss)</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default CropYieldCausalityPanel;
