import React, { useEffect, useMemo, useState } from "react";
import {
  FileBarChart,
  Download,
  CheckCircle2,
  AlertTriangle,
  Printer,
  FileJson,
  Compass,
  Award,
  Clock,
  SlidersHorizontal,
} from "lucide-react";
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

type ReportTab = "overview" | "weather" | "pads" | "benchmarks";

const PollinationReports: React.FC = () => {
  const [ctx, setCtx] = useState<SharedPollinationContext>(() => loadSharedPollinationContext());
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const [showParams, setShowParams] = useState(false);

  useEffect(() => subscribePollinationContext(setCtx), []);

  const updateCtx = (patch: Partial<SharedPollinationContext>) => {
    setCtx(saveSharedPollinationContext(patch));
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
      toast.success("Downloaded report HTML (open to print PDF)");
      return;
    }
    try {
      win.opener = null;
    } catch {
      // Ignore read-only opener errors in restricted environments
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  const handleExportCsv = () => {
    const csv = exportExpertReportCsv(report, exportExtras);
    downloadTextFile(csv, `${report.reportId}-geodata.csv`, "text/csv;charset=utf-8;");
    toast.success("Exported CSV report");
  };

  const handleExportJson = () => {
    downloadTextFile(
      JSON.stringify({ report, enterprise, causality }, null, 2),
      `${report.reportId}-audit.json`,
      "application/json;charset=utf-8;"
    );
    toast.success("Exported JSON audit");
  };

  const statusTone = enterprise.complianceStatus.startsWith("CERTIFIED")
    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
    : enterprise.complianceStatus.startsWith("CONDITIONAL")
    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
    : "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30";

  return (
    <div className={cn(glass.page, "space-y-5 pb-16")}>
      <PageHeader
        icon={FileBarChart}
        label="Pollination Report"
        title="Farm Pollination Report"
        subtitle={`${report.crop.name} · ${ctx.hectares} ha · ${ctx.hives} hives · ${report.phenology.stageMeta.label}`}
        actions={
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowParams((s) => !s)}
              className="h-10 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showParams ? "Hide Inputs" : "Edit Inputs"}
            </button>
            <button
              type="button"
              onClick={handlePrintHtml}
              className="h-10 px-3.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-10 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="h-10 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5"
            >
              <FileJson className="w-3.5 h-3.5" />
              JSON
            </button>
          </div>
        }
      />

      {/* Collapsible Field Parameter Editor (Clean 2-col on phone, 6-col on desktop) */}
      {showParams && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Crop</span>
              <select
                value={ctx.cropId}
                onChange={(e) => updateCtx({ cropId: e.target.value })}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              >
                {SCIENTIFIC_CROPS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Bloom stage</span>
              <select
                value={ctx.bbchStage}
                onChange={(e) => updateCtx({ bbchStage: Number(e.target.value) as BbchFloralStage })}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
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

            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Area (ha)</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={ctx.hectares}
                onChange={(e) => updateCtx({ hectares: Math.max(0.5, Number(e.target.value) || 0.5) })}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Hives</span>
              <input
                type="number"
                min={1}
                value={ctx.hives}
                onChange={(e) => updateCtx({ hives: Math.max(1, Number(e.target.value) || 1) })}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Frames / hive</span>
              <input
                type="number"
                min={4}
                max={10}
                value={ctx.framesPerHive}
                onChange={(e) =>
                  updateCtx({ framesPerHive: Math.min(10, Math.max(4, Number(e.target.value) || 8)) })
                }
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-muted-foreground">Temp (°C)</span>
              <input
                type="number"
                value={ctx.ambientTempC}
                onChange={(e) => updateCtx({ ambientTempC: Number(e.target.value) || 25 })}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
          </div>
        </section>
      )}

      {/* 4 Crisp KPI Cards (2x2 on phone, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Expected Harvest</div>
          <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
            {causality.realizedYieldKgPerHa.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">kg/ha</span>
          </div>
          <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            +{causality.realizedYieldLiftPct}% · +${causality.realizedGrossRevenueLiftUsd.toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Active Bee Hours / Day</div>
          <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
            {enterprise.deliveredBeeHoursPerHaDay}
            <span className="text-xs font-normal text-muted-foreground"> / {enterprise.targetBeeHoursPerHaDay}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {enterprise.estimatedVisitsPer100FlowersMin} bee visits / 100 flowers / min
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Pollination Score</div>
          <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
            {report.readinessScore}/100
          </div>
          <div className="text-xs text-muted-foreground truncate">
            {enterprise.colonyGrade.split(" (")[0]} · Fruit quality {enterprise.qualityPackoutScore}/100
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Bloom &amp; Bee Match</div>
          <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
            {Math.round(report.phenology.syncIndex * 100)}%
          </div>
          <div className="text-xs text-muted-foreground">
            {report.phenology.overlappingBfhHours} good bee hrs/day · Flowers open {report.phenology.effectivePollinationPeriodDays}d
          </div>
        </div>
      </div>

      {/* Scrollable Mobile-First Report Tabs */}
      <div className="border-b border-border flex gap-1 overflow-x-auto">
        {[
          { id: "overview" as const, label: "Summary & Actions" },
          { id: "weather" as const, label: "Weather & Harvest" },
          { id: "pads" as const, label: `Hive Drop Spots (${report.spatialPlacement?.pads.length ?? 0})` },
          { id: "benchmarks" as const, label: "Crop Guides" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "h-10 px-4 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors",
              activeTab === tab.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Certificate, SLA Alerts & Ranked Yield Levers */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Verification Certificate */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Award className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-foreground">Verification Certificate</h3>
                    <p className="text-xs text-muted-foreground font-mono truncate">
                      {enterprise.certificateId}
                    </p>
                  </div>
                </div>
                <span className={cn("px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0", statusTone)}>
                  {enterprise.complianceStatus.split(" (")[0]}
                </span>
              </div>

              <dl className="divide-y divide-border text-xs sm:text-sm">
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-muted-foreground">Seasonal Bee-Hours</dt>
                  <dd className="font-semibold text-foreground">{enterprise.projectedSeasonalBeeHoursPerHa.toLocaleString()} / ha</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-muted-foreground">Colony Grade</dt>
                  <dd className="font-semibold text-foreground">{enterprise.colonyGrade}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-muted-foreground">Bloom Window</dt>
                  <dd className="font-semibold text-foreground text-right">{report.phenology.phenology.eastAfricaWindow}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-muted-foreground">Packout Effect</dt>
                  <dd className="font-medium text-foreground text-right max-w-[60%]">{enterprise.benchmark.qualityPackoutImpact}</dd>
                </div>
              </dl>
            </section>

            {/* SLA Deficit Alerts */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">
                  Urgent Field Actions ({enterprise.slaAlerts.length})
                </h3>
                <span className="text-xs text-muted-foreground">Fix to protect harvest</span>
              </div>

              {enterprise.slaAlerts.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 flex items-center gap-3 text-sm text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>Everything is on track — bee activity, hive strength, coverage, and bloom timing look great.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {enterprise.slaAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-xl border border-border bg-background/60 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle
                            className={cn(
                              "w-4 h-4 shrink-0",
                              alert.severity === "critical" ? "text-red-500" : "text-amber-500"
                            )}
                          />
                          <span className="text-xs sm:text-sm font-semibold text-foreground">
                            {alert.title}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground shrink-0">
                          <Clock className="w-3 h-3" /> {alert.slaDeadlineHours}h
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground pl-6">{alert.action}</p>
                      <div className="text-xs font-semibold text-red-600 dark:text-red-400 pl-6">
                        At risk: −{alert.kgAtRisk.toLocaleString()} kg (−${alert.usdAtRisk.toLocaleString()})
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Ranked Improvement Levers */}
          <section className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">How to Boost Your Harvest</h3>
              <span className="text-xs text-muted-foreground">Sorted by highest extra income</span>
            </div>
            <div className="divide-y divide-border">
              {report.improvementLevers.length === 0 ? (
                <div className="p-5 text-sm text-muted-foreground">
                  All parameters are currently within optimal scientific bounds.
                </div>
              ) : (
                report.improvementLevers.map((lever) => (
                  <div
                    key={lever.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-foreground">{lever.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {lever.currentState} → <span className="text-foreground font-medium">{lever.targetState}</span>
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{lever.projectedAdditionalKg.toLocaleString()} kg
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        +${lever.projectedAdditionalUsd.toLocaleString()}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Crop Weather, VPD, Pressure & Forage Yield Causality */}
      {activeTab === "weather" && <CropYieldCausalityPanel showCropSelector={true} />}

      {/* Tab 3: GPS Pads (Mobile Cards + Desktop Table) */}
      {activeTab === "pads" && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
          {!report.spatialPlacement ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center space-y-1.5">
              <div className="text-sm font-semibold text-foreground">No orchard polygon linked</div>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Draw or link a field boundary in the Hive Placement Map to compute anisotropic GPS hive drop spots and cold-spot coverage for this report.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <div className="text-xs text-muted-foreground">Coverage</div>
                  <div className="text-lg font-bold text-emerald-600">
                    {report.spatialPlacement.meanFieldSaturationPct}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <div className="text-xs text-muted-foreground">Cold Spots</div>
                  <div className="text-lg font-bold text-foreground">
                    {report.spatialPlacement.coldSpotPct}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <div className="text-xs text-muted-foreground">Decay λ_eff</div>
                  <div className="text-lg font-bold text-foreground">
                    {report.spatialPlacement.effectiveDecayLambdaM} m
                  </div>
                </div>
              </div>

              {/* Mobile Stacked Pad Cards */}
              <div className="space-y-2.5 md:hidden">
                {report.spatialPlacement.pads.map((pad) => (
                  <div
                    key={pad.id}
                    className="rounded-xl border border-border bg-background/60 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-semibold text-foreground">
                        Pad #{pad.id} · {pad.hivesAllocated} hives
                      </div>
                      <div className="text-xs font-mono text-muted-foreground truncate">
                        {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-emerald-600">{pad.localSaturationPct}%</div>
                      <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        <Compass className="w-3 h-3" /> {pad.entranceBearingDeg}° {pad.entranceCompass}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Pad</th>
                      <th className="py-2 pr-3">GPS Coordinates</th>
                      <th className="py-2 pr-3">Hives</th>
                      <th className="py-2 pr-3">Entrance Bearing</th>
                      <th className="py-2 text-right">Local Saturation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.spatialPlacement.pads.map((pad) => (
                      <tr key={pad.id} className="hover:bg-muted/20">
                        <td className="py-2.5 pr-3 font-semibold">Pad #{pad.id}</td>
                        <td className="py-2.5 pr-3 font-mono text-xs text-muted-foreground">
                          {pad.lat.toFixed(5)}, {pad.lng.toFixed(5)}
                        </td>
                        <td className="py-2.5 pr-3">{pad.hivesAllocated}</td>
                        <td className="py-2.5 pr-3">
                          <span className="inline-flex items-center gap-1 text-xs">
                            <Compass className="w-3.5 h-3.5 text-primary" />
                            {pad.entranceBearingDeg}° {pad.entranceCompass}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-semibold text-emerald-600">
                          {pad.localSaturationPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Tab 4: Peer-Reviewed Crop Benchmarks (Mobile Cards + Desktop Table) */}
      {activeTab === "benchmarks" && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">Published Crop Benchmarks</h3>
            <span className="text-xs text-muted-foreground">Tap any crop to switch audit</span>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-2.5 md:hidden">
            {Object.values(EMPIRICAL_CROP_BENCHMARKS).map((b) => (
              <button
                key={b.cropId}
                type="button"
                onClick={() => updateCtx({ cropId: b.cropId })}
                className={cn(
                  "w-full text-left rounded-xl border p-3.5 space-y-1 transition-colors",
                  ctx.cropId === b.cropId
                    ? "border-primary bg-primary/5"
                    : "border-border bg-background/60"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-foreground">{b.cropName}</span>
                  <span className="text-xs font-mono text-muted-foreground">
                    {b.targetBeeHoursPerHaDay} Bee-Hrs/d
                  </span>
                </div>
                <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {b.publishedYieldLiftRange}
                </div>
                <div className="text-xs text-muted-foreground">{b.qualityPackoutImpact}</div>
              </button>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3">Crop</th>
                  <th className="py-2 pr-3">Published Yield Lift</th>
                  <th className="py-2 pr-3">Bee-Hrs/ha/d</th>
                  <th className="py-2 pr-3">Visits/100 Flw/m</th>
                  <th className="py-2 pr-3">Packout Effect</th>
                  <th className="py-2">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Object.values(EMPIRICAL_CROP_BENCHMARKS).map((b) => (
                  <tr
                    key={b.cropId}
                    onClick={() => updateCtx({ cropId: b.cropId })}
                    className={cn(
                      "cursor-pointer hover:bg-muted/30 transition-colors",
                      ctx.cropId === b.cropId && "bg-primary/5"
                    )}
                  >
                    <td className="py-2.5 pr-3 font-semibold text-foreground whitespace-nowrap">{b.cropName}</td>
                    <td className="py-2.5 pr-3 font-medium text-emerald-600">{b.publishedYieldLiftRange}</td>
                    <td className="py-2.5 pr-3 font-mono">{b.targetBeeHoursPerHaDay}</td>
                    <td className="py-2.5 pr-3 font-mono">{b.targetVisitsPer100FlowersMin}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{b.qualityPackoutImpact}</td>
                    <td className="py-2.5 text-muted-foreground whitespace-nowrap">{b.literatureRef}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

export default PollinationReports;
