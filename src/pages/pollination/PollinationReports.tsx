import React, { useEffect, useMemo, useState } from "react";
import {
  FileBarChart,
  Download,
  CheckCircle2,
  AlertTriangle,
  Flower2,
  MapPin,
  TrendingUp,
  Printer,
  FileJson,
  BookOpen,
  Compass,
  Thermometer,
  Wind,
  Sparkles,
  Award,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { glass, PageHeader } from "@/components/beeyield/GlassTheme";
import { SCIENTIFIC_CROPS } from "@/lib/pollinationScience";
import {
  BBCH_STAGE_META,
  buildExpertPollinationReport,
  exportExpertReportCsv,
  exportExpertReportHtml,
  loadSharedPollinationContext,
  saveSharedPollinationContext,
  subscribePollinationContext,
  type BbchFloralStage,
  type SharedPollinationContext,
} from "@/lib/pollinationPhenologyAndReports";
import {
  computeEnterprisePollinationMetrics,
  EMPIRICAL_CROP_BENCHMARKS,
} from "@/lib/pollinationBenchmarks";
import { computeCropYieldCausality } from "@/lib/cropYieldBiophysics";
import { CropYieldCausalityPanel } from "@/components/beeyield/CropYieldCausalityPanel";

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PollinationReports: React.FC = () => {
  const [ctx, setCtx] = useState<SharedPollinationContext>(() => loadSharedPollinationContext());

  useEffect(() => subscribePollinationContext(setCtx), []);

  const updateCtx = (patch: Partial<SharedPollinationContext>) => {
    const next = saveSharedPollinationContext(patch);
    setCtx(next);
  };

  const report = useMemo(() => buildExpertPollinationReport(ctx), [ctx]);
  const enterprise = useMemo(() => computeEnterprisePollinationMetrics(report), [report]);
  const causality = useMemo(() => computeCropYieldCausality(ctx), [ctx]);

  const exportExtras = useMemo(
    () => ({
      vpdKpa: causality.vpdKpa,
      certificateId: enterprise.certificateId,
      complianceStatus: enterprise.complianceStatus,
      colonyGrade: enterprise.colonyGrade,
      deliveredBeeHoursPerHaDay: enterprise.deliveredBeeHoursPerHaDay,
      targetBeeHoursPerHaDay: enterprise.targetBeeHoursPerHaDay,
      qualityPackoutScore: enterprise.qualityPackoutScore,
      realizedYieldKgPerHa: causality.realizedYieldKgPerHa,
      yieldComponents: causality.yieldComponents,
      attributions: causality.attributions,
    }),
    [causality, enterprise]
  );

  const handlePrintHtml = () => {
    const html = exportExpertReportHtml(report, exportExtras);
    const win = window.open("", "_blank");
    if (!win) {
      downloadTextFile(html, `${report.reportId}.html`, "text/html;charset=utf-8;");
      toast.success("Downloaded Expert Report HTML (popup blocked — open to print PDF)");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
    toast.success(`Opened printable Expert Pollination Report (${report.reportId})`);
  };

  const handleExportCsv = () => {
    const csv = exportExpertReportCsv(report, exportExtras);
    downloadTextFile(csv, `${report.reportId}-geodata.csv`, "text/csv;charset=utf-8;");
    toast.success("Exported Expert Pollination Audit & GPS Pad Geodata (.CSV)");
  };

  const handleExportJson = () => {
    downloadTextFile(
      JSON.stringify(report, null, 2),
      `${report.reportId}-audit.json`,
      "application/json;charset=utf-8;"
    );
    toast.success("Exported full Scientific Audit JSON Bundle");
  };

  const readinessTone =
    report.readinessScore >= 85
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : report.readinessScore >= 70
      ? "bg-lime-500/10 text-lime-700 dark:text-lime-300 border-lime-500/30"
      : report.readinessScore >= 52
      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
      : "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className={cn(glass.page, "space-y-6")}
    >
      <PageHeader
        icon={FileBarChart}
        label="Expert Agronomic Reports"
        title={
          <>
            Expert <span className="text-primary">Pollination Reports</span>
          </>
        }
        subtitle="Live peer-reviewed yield proof, Bloom Phenology (GDD/BBCH/EPP) synchronization, CEBA AI anisotropic GPS drop pads, and ranked yield-improvement levers."
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={handlePrintHtml} className={cn(glass.btnPrimary, "gap-2")}>
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button onClick={handleExportCsv} className={cn(glass.btnSecondary, "gap-2")}>
              <Download className="w-4 h-4 text-primary" />
              Export CSV
            </button>
            <button onClick={handleExportJson} className={cn(glass.btnSecondary, "gap-2")}>
              <FileJson className="w-4 h-4 text-primary" />
              Audit JSON
            </button>
          </div>
        }
      />

      {/* Synchronized Field & Weather Parameter Bar */}
      <section className={cn(glass.section, "p-4 sm:p-5 space-y-4 relative z-10")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Sparkles className="w-4 h-4 text-primary" />
            Live Synced Orchard &amp; Phenology Parameters (Updates All Tools)
          </div>
          <span className={cn("px-3 py-1 rounded-full text-xs font-bold border", readinessTone)}>
            Pollination Readiness: {report.readinessScore}/100 · {report.readinessGrade}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Crop</span>
            <select
              value={ctx.cropId}
              onChange={(e) => updateCtx({ cropId: e.target.value })}
              className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
            >
              {SCIENTIFIC_CROPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Bloom Stage (BBCH)</span>
            <select
              value={ctx.bbchStage}
              onChange={(e) => updateCtx({ bbchStage: Number(e.target.value) as BbchFloralStage })}
              className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
            >
              {(Object.keys(BBCH_STAGE_META) as unknown as BbchFloralStage[]).map((code) => {
                const n = Number(code) as BbchFloralStage;
                return (
                  <option key={n} value={n}>
                    {BBCH_STAGE_META[n].code} ({BBCH_STAGE_META[n].openBloomPct}%)
                  </option>
                );
              })}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Orchard Area (ha)</span>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={ctx.hectares}
              onChange={(e) => updateCtx({ hectares: Math.max(0.5, Number(e.target.value) || 0.5) })}
              className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Deployed Hives</span>
            <input
              type="number"
              min={1}
              value={ctx.hives}
              onChange={(e) => updateCtx({ hives: Math.max(1, Number(e.target.value) || 1) })}
              className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Frames / Hive</span>
            <input
              type="number"
              min={4}
              max={10}
              value={ctx.framesPerHive}
              onChange={(e) =>
                updateCtx({ framesPerHive: Math.min(10, Math.max(4, Number(e.target.value) || 8)) })
              }
              className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-muted-foreground">Temp °C / Wind km/h</span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                value={ctx.ambientTempC}
                onChange={(e) => updateCtx({ ambientTempC: Number(e.target.value) || 25 })}
                className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
                title="Ambient Temperature °C"
              />
              <input
                type="number"
                value={ctx.windKmh}
                onChange={(e) => updateCtx({ windKmh: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full h-9 rounded-lg border border-border bg-background px-2 text-foreground"
                title="Wind Speed km/h"
              />
            </div>
          </label>
        </div>
      </section>

      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 relative z-10">
        <div className={cn(glass.section, "p-5 space-y-1")}>
          <div className={glass.microLabel}>Projected Yield Lift (Garibaldi 2013)</div>
          <div className="text-2xl font-extrabold text-emerald-600">
            +{report.yieldProof.yieldLiftPct}%
          </div>
          <div className="text-xs text-muted-foreground">
            95% Ecological CI: +{report.yieldProof.yieldLiftLowPct}% to +{report.yieldProof.yieldLiftHighPct}%
          </div>
        </div>

        <div className={cn(glass.section, "p-5 space-y-1")}>
          <div className={glass.microLabel}>Incremental Harvest &amp; Value</div>
          <div className="text-2xl font-extrabold text-foreground">
            +{report.yieldProof.totalYieldGainKg.toLocaleString()} kg
          </div>
          <div className="text-xs text-muted-foreground">
            +${report.yieldProof.grossRevenueLiftUsd.toLocaleString()} USD · Net ROI{" "}
            <strong className="text-emerald-600">{report.yieldProof.netRoiRatio.toFixed(1)}×</strong>
          </div>
        </div>

        <div className={cn(glass.section, "p-5 space-y-1")}>
          <div className={glass.microLabel}>Delivered Bee-Hours / ha / day</div>
          <div className="text-2xl font-extrabold text-primary">
            {enterprise.deliveredBeeHoursPerHaDay}
            <span className="text-xs font-semibold text-muted-foreground"> / {enterprise.targetBeeHoursPerHaDay}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {enterprise.beeHoursFulfillmentPct}% target · {enterprise.estimatedVisitsPer100FlowersMin} visits/100 flw/min
          </div>
        </div>

        <div className={cn(glass.section, "p-5 space-y-1")}>
          <div className={glass.microLabel}>Quality / Export Packout Score</div>
          <div className="text-2xl font-extrabold text-foreground">
            {enterprise.qualityPackoutScore}/100
          </div>
          <div className="text-xs text-muted-foreground">
            {enterprise.colonyGrade} ({enterprise.colonyStrengthPctOfStandard}% USDA std)
          </div>
        </div>

        <div className={cn(glass.section, "p-5 space-y-1")}>
          <div className={glass.microLabel}>Bloom × Flight Sync (EPP Audit)</div>
          <div className="text-2xl font-extrabold text-amber-600">
            {Math.round(report.phenology.syncIndex * 100)}%
          </div>
          <div className="text-xs text-muted-foreground">
            {report.phenology.overlappingBfhHours}h BFH · EPP {report.phenology.effectivePollinationPeriodDays}d ·{" "}
            {report.phenology.stageMeta.code}
          </div>
        </div>
      </div>

      {/* Grower Pollination Verification Certificate & Active SLA Risk Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 relative z-10">
        {/* Auditable Verification Certificate */}
        <section className={cn(glass.section, "p-5 space-y-4 border-emerald-500/30")}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Grower Pollination Verification Certificate
                </h3>
                <p className="text-[11px] text-muted-foreground font-mono">
                  {enterprise.certificateId} · Export Packhouse &amp; Contract Proof
                </p>
              </div>
            </div>
            <span
              className={cn(
                "px-2.5 py-1 rounded-full text-[10px] font-bold border",
                enterprise.complianceStatus.startsWith("CERTIFIED")
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  : enterprise.complianceStatus.startsWith("CONDITIONAL")
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30"
              )}
            >
              {enterprise.complianceStatus}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
              <div className="text-[10px] uppercase text-muted-foreground">Seasonal Bee-Hours / ha</div>
              <div className="font-bold text-foreground mt-0.5">
                {enterprise.projectedSeasonalBeeHoursPerHa.toLocaleString()} Bee-Hrs/ha
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
              <div className="text-[10px] uppercase text-muted-foreground">Colony Pollination Grade</div>
              <div className="font-bold text-foreground mt-0.5">{enterprise.colonyGrade}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/40 border border-border col-span-2">
              <div className="text-[10px] uppercase text-muted-foreground">Published Quality &amp; Packout Proof ({enterprise.benchmark.cropName})</div>
              <div className="font-medium text-foreground mt-0.5">{enterprise.benchmark.qualityPackoutImpact}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{enterprise.benchmark.wildSynergyNote}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Published benchmark ({enterprise.benchmark.literatureRef}):{" "}
              <strong>{enterprise.benchmark.publishedYieldLiftRange}</strong> · {enterprise.benchmark.fruitSetImpact}
            </span>
          </div>
        </section>

        {/* Active Pollination SLA Risk Alerts */}
        <section className={cn(glass.section, "p-5 space-y-3")}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-foreground">
                Active Pollination SLA Deficit Alerts ({enterprise.slaAlerts.length})
              </h3>
            </div>
            <span className="text-[11px] text-muted-foreground">Real-time Field Blind-Spot Guard</span>
          </div>

          {enterprise.slaAlerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-3 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div>
                <strong>Zero Active SLA Breaches.</strong> In-field Bee-Hours, Grade-A colony strength, spatial coverage, and bloom synchronization all meet export pollination standards.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {enterprise.slaAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={cn(
                    "p-3 rounded-xl border text-xs space-y-1",
                    alert.severity === "critical"
                      ? "bg-red-500/10 border-red-500/30"
                      : "bg-amber-500/10 border-amber-500/30"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{alert.title}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-background/80 border border-border">
                      <Clock className="w-3 h-3" /> Act in {alert.slaDeadlineHours}h
                    </span>
                  </div>
                  <div className="text-muted-foreground">{alert.metric}</div>
                  <div className="text-foreground font-medium">{alert.action}</div>
                  <div className="text-[11px] font-bold text-red-600 dark:text-red-400">
                    Yield at Risk: −{alert.kgAtRisk.toLocaleString()} kg (−${alert.usdAtRisk.toLocaleString()} USD)
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Two-Column Deep Audits: Bloom Phenology + Spatial Placement */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 relative z-10">
        {/* Bloom Phenology & Flight Audit */}
        <section className={cn(glass.section, "overflow-hidden")}>
          <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-emerald-500/5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                <Flower2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  Bloom Phenology &amp; EPP Synchronization Audit
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Williams (1965) EPP × Vicens &amp; Bosch (2000) Flight Envelope
                </p>
              </div>
            </div>
            <span className={cn(glass.badge, "bg-emerald-500/10 text-emerald-600 border-emerald-500/20")}>
              {report.phenology.stageMeta.code}
            </span>
          </div>
          <div className="p-5 space-y-3 text-xs">
            {[
              { label: "Floral Stage", value: `${report.phenology.stageMeta.label} (${report.phenology.stageMeta.openBloomPct}% open)` },
              { label: "Daily Thermal Time (GDD)", value: `+${report.phenology.dailyGdd} °C·d (T_base ${report.phenology.phenology.baseTempC}°C)` },
              {
                label: "Effective Pollination Period (EPP)",
                value: `${report.phenology.effectivePollinationPeriodDays} days (Ovule ${report.phenology.ovuleLongevityDays}d − Pollen tube ${report.phenology.pollenTubeDays}d)`,
              },
              {
                label: "Diurnal Flight × Stigma Overlap",
                value: `${report.phenology.overlappingBfhHours}h / ${report.phenology.receptivityWindowHours}h (${report.phenology.phenology.peakReceptivityStartHour}:00–${report.phenology.phenology.peakReceptivityEndHour}:00)`,
              },
              { label: "East Africa Bloom Window", value: report.phenology.phenology.eastAfricaWindow },
            ].map((row, idx) => (
              <div key={idx} className="flex justify-between gap-4 py-2 border-b border-border last:border-b-0">
                <span className="text-muted-foreground font-medium">{row.label}</span>
                <span className="font-semibold text-foreground text-right">{row.value}</span>
              </div>
            ))}
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-foreground leading-relaxed">
              <strong className="text-amber-700 dark:text-amber-300">Agronomic Prescription:</strong>{" "}
              {report.phenology.prescription}
            </div>
          </div>
        </section>

        {/* CEBA AI Anisotropic Spatial Coverage Audit */}
        <section className={cn(glass.section, "overflow-hidden")}>
          <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-primary/5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                <MapPin className="w-4 h-4 text-primary" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  CEBA AI Forage-Pattern &amp; GPS Pad Audit
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Cunningham (2016) Decay + Riley (2005) Upwind Odor-Plume Vector
                </p>
              </div>
            </div>
            <span className={cn(glass.badge, "py-1")}>
              {report.spatialPlacement.pads.length} Optimal Pads
            </span>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                <div className="text-[10px] text-muted-foreground uppercase">Mean Coverage</div>
                <div className="text-base font-bold text-emerald-600">
                  {report.spatialPlacement.meanFieldSaturationPct}%
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                <div className="text-[10px] text-muted-foreground uppercase">Cold Spots (&lt;75%)</div>
                <div className="text-base font-bold text-foreground">
                  {report.spatialPlacement.coldSpotPct}%
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-muted/40 border border-border">
                <div className="text-[10px] text-muted-foreground uppercase">Decay λ_eff</div>
                <div className="text-base font-bold text-primary">
                  {report.spatialPlacement.effectiveDecayLambdaM} m
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground text-left">
                    <th className="py-2 pr-2">Pad</th>
                    <th className="py-2 pr-2">GPS Coordinates</th>
                    <th className="py-2 pr-2">Hives</th>
                    <th className="py-2 pr-2">Entrance</th>
                    <th className="py-2 text-right">Sat %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {report.spatialPlacement.pads.slice(0, 8).map((pad) => (
                    <tr key={pad.id} className="hover:bg-muted/20">
                      <td className="py-2 pr-2 font-semibold text-foreground">Pad #{pad.id}</td>
                      <td className="py-2 pr-2 font-mono text-[11px] text-muted-foreground">
                        {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}
                      </td>
                      <td className="py-2 pr-2 font-semibold">{pad.hivesAllocated}</td>
                      <td className="py-2 pr-2">
                        <span className="inline-flex items-center gap-1">
                          <Compass className="w-3 h-3 text-primary" />
                          {pad.entranceBearingDeg}° {pad.entranceCompass}
                        </span>
                      </td>
                      <td className="py-2 text-right font-bold text-emerald-600">
                        {pad.localSaturationPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Individual Crop Weather, Humidity/VPD, Barometric Pressure & Forage Causality */}
      <div className="relative z-10">
        <CropYieldCausalityPanel showCropSelector={false} />
      </div>

      {/* Counterfactual Yield-Improvement Levers (How to Unlock More Yield) */}
      <section className={cn(glass.section, "overflow-hidden relative z-10")}>
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Counterfactual Yield-Improvement Levers (Ranked by Marginal Revenue)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Quantified extra harvest unlocked by fixing each biophysical bottleneck
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Thermometer className="w-3.5 h-3.5" /> {ctx.ambientTempC}°C
            </span>
            <span className="inline-flex items-center gap-1">
              <Wind className="w-3.5 h-3.5" /> {ctx.windKmh} km/h
            </span>
          </div>
        </div>

        <div className="divide-y divide-border">
          {report.improvementLevers.length === 0 ? (
            <div className="p-6 flex items-center gap-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              All colony strength, stocking density, bloom timing, and weed-competition levers are at optimal scientific thresholds.
            </div>
          ) : (
            report.improvementLevers.map((lever) => (
              <div
                key={lever.id}
                className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn(glass.badge, "text-[10px]")}>{lever.category}</span>
                    <span className="text-sm font-bold text-foreground">{lever.title}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">Shift:</strong> {lever.currentState} →{" "}
                    <strong className="text-emerald-600">{lever.targetState}</strong>
                  </p>
                  <p className="text-[11px] text-muted-foreground">{lever.scientificBasis}</p>
                </div>
                <div className="flex md:flex-col items-end justify-between shrink-0 text-right">
                  <div className="text-base font-extrabold text-emerald-600">
                    +{lever.projectedAdditionalKg.toLocaleString()} kg
                  </div>
                  <div className="text-xs font-semibold text-foreground">
                    +${lever.projectedAdditionalUsd.toLocaleString()} USD
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Peer-Reviewed Crop Pollination Research Benchmarks */}
      <section className={cn(glass.section, "p-5 space-y-3 relative z-10 overflow-hidden")}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="w-4 h-4 text-primary" />
            Peer-Reviewed Global &amp; East African Crop Pollination Benchmarks
          </div>
          <span className="text-[11px] text-muted-foreground">Click any crop to switch live audit</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3">Crop</th>
                <th className="py-2 pr-3">Published Yield Lift</th>
                <th className="py-2 pr-3">Target Bee-Hrs/ha/d</th>
                <th className="py-2 pr-3">Target Visits/100 Flw/Min</th>
                <th className="py-2 pr-3">Quality &amp; Packout Effect</th>
                <th className="py-2">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.values(EMPIRICAL_CROP_BENCHMARKS).map((b) => (
                <tr
                  key={b.cropId}
                  onClick={() => updateCtx({ cropId: b.cropId })}
                  className={cn(
                    "cursor-pointer transition-colors hover:bg-muted/30",
                    ctx.cropId === b.cropId && "bg-emerald-500/10"
                  )}
                >
                  <td className="py-2 pr-3 font-bold text-foreground whitespace-nowrap">{b.cropName}</td>
                  <td className="py-2 pr-3 font-semibold text-emerald-600">{b.publishedYieldLiftRange}</td>
                  <td className="py-2 pr-3 font-mono">{b.targetBeeHoursPerHaDay}</td>
                  <td className="py-2 pr-3 font-mono">{b.targetVisitsPer100FlowersMin}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{b.qualityPackoutImpact}</td>
                  <td className="py-2 text-[11px] text-muted-foreground whitespace-nowrap">{b.literatureRef}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Peer-Reviewed Citations Footer */}
      <section className={cn(glass.section, "p-5 space-y-2 relative z-10")}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <BookOpen className="w-4 h-4 text-primary" />
          Peer-Reviewed Scientific Methodology &amp; Citations ({report.reportId})
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] text-muted-foreground list-disc pl-4">
          {report.citations.map((c, idx) => (
            <li key={idx}>{c}</li>
          ))}
        </ul>
      </section>
    </motion.div>
  );
};

export default PollinationReports;
