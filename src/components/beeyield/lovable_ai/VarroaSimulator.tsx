import { useEffect, useMemo, useState } from "react";
import {
  X,
  Microscope,
  Save,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Activity,
  SlidersHorizontal,
  Syringe,
  GitCompare,
} from "lucide-react";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import { saveVarroaGateSnapshot } from "@/lib/colony-health-pollination-gate";
import { cn } from "@/lib/utils";
import {
  PRESET_IPM_STRATEGIES,
  SUBSPECIES_PROFILES,
  TREATMENT_LIBRARY,
  runExpertVarroaSimulation,
  type BeeSubspecies,
  type DiagnosticMethod,
  type ScheduledTreatment,
  type TreatmentTypeId,
} from "@/lib/varroaBiophysics";

export interface VarroaSimulatorProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string) => void;
}

type SimTab = "simulation" | "colony" | "treatments" | "compare";

export default function VarroaSimulator({
  isOpen = true,
  onClose,
  embedded = false,
  onTabChange,
}: VarroaSimulatorProps) {
  const deviceId = useDeviceId();
  const [activeTab, setActiveTab] = useState<SimTab>("simulation");

  // Colony & COLOSS Diagnostic Inputs
  const [days, setDays] = useState(180);
  const [subspecies, setSubspecies] = useState<BeeSubspecies>("scutellata");
  const [initialAdultBees, setInitialAdultBees] = useState(24000);
  const [broodIntensity, setBroodIntensity] = useState(0.75);
  const [droneBroodPct, setDroneBroodPct] = useState(10);
  const [immigrationMitesPerDay, setImmigrationMitesPerDay] = useState(1.5);
  const [ambientTempC, setAmbientTempC] = useState(28);
  const [honeySupersOn, setHoneySupersOn] = useState(true);
  const [diagnosticMethod, setDiagnosticMethod] = useState<DiagnosticMethod>("alcohol_wash_300");
  const [diagnosticCount, setDiagnosticCount] = useState(6);

  // IPM Treatment Schedule
  const [treatments, setTreatments] = useState<ScheduledTreatment[]>([
    { id: "t1", day: 45, type: "oa_vapor_3x" },
  ]);

  const simInputs = useMemo(
    () => ({
      days,
      subspecies,
      initialAdultBees,
      broodIntensity,
      droneBroodFraction: droneBroodPct / 100,
      immigrationMitesPerDay,
      ambientTempC,
      honeySupersOn,
      diagnosticMethod,
      diagnosticCount,
      treatments,
    }),
    [
      days,
      subspecies,
      initialAdultBees,
      broodIntensity,
      droneBroodPct,
      immigrationMitesPerDay,
      ambientTempC,
      honeySupersOn,
      diagnosticMethod,
      diagnosticCount,
      treatments,
    ]
  );

  const result = useMemo(() => runExpertVarroaSimulation(simInputs, 25), [simInputs]);

  const strategyComparison = useMemo(() => {
    return PRESET_IPM_STRATEGIES.map((strat) => {
      const sim = runExpertVarroaSimulation(
        { ...simInputs, treatments: strat.treatments },
        0
      );
      return {
        ...strat,
        sim,
      };
    });
  }, [simInputs]);

  // Sync live simulation output into BeeYield's Pollination Health Gate
  useEffect(() => {
    saveVarroaGateSnapshot({
      currentLoadPct: result.diagnostic.phoreticPct,
      peakLoadPct: result.peakWashLoadPct,
      projectedBees: result.finalAdultBees,
      treatmentCount: treatments.length,
      mode: "det",
    });
  }, [
    result.diagnostic.phoreticPct,
    result.peakWashLoadPct,
    result.finalAdultBees,
    treatments.length,
  ]);

  const addTreatment = () => {
    setTreatments((cur) => [
      ...cur,
      {
        id: `t-${Date.now().toString(36)}`,
        day: Math.min(days - 10, 90),
        type: "oa_vapor_3x",
      },
    ]);
  };

  const updateTreatment = (id: string, patch: Partial<ScheduledTreatment>) => {
    setTreatments((cur) => cur.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeTreatment = (id: string) => {
    setTreatments((cur) => cur.filter((t) => t.id !== id));
  };

  const saveRun = async () => {
    const { error } = await supabase.from("varroa_simulations").insert([
      {
        device_id: deviceId,
        mode: "expert_2compartment",
        label: `${SUBSPECIES_PROFILES[subspecies].id} · start ${result.diagnostic.phoreticPct}% · peak ${result.peakWashLoadPct}%`,
        params: simInputs as never,
        results: {
          peak_load: result.peakWashLoadPct,
          final_load: result.finalWashLoadPct,
          peak_dwv: result.peakDwvPrevalencePct,
          survives: result.colonySurvives,
          days_to_action: result.daysToActionThreshold,
        } as never,
      },
    ]);
    if (error) toast.error(error.message);
    else toast.success("Varroa IPM simulation saved");
  };

  if (!isOpen && !embedded) return null;

  const content = (
    <div className="w-full max-w-full space-y-5 pb-16">
      {/* Clean Header */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 shrink-0">
            <Microscope className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
              Varroa Mite &amp; Hive Health Forecast
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              See how mites grow on bees and inside sealed brood, and test treatments before you apply them.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onTabChange && (
            <button
              type="button"
              onClick={() => onTabChange("pollination-engine")}
              className="h-10 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Pollination Planner
            </button>
          )}
          <button
            type="button"
            onClick={saveRun}
            className="h-10 px-3.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Run
          </button>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-10 h-10 rounded-xl border border-border hover:bg-muted flex items-center justify-center text-muted-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 4 Crisp KPI Cards (2x2 on phone, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Current Mite Level</div>
          <div
            className={cn(
              "text-xl sm:text-2xl font-bold tabular-nums",
              result.diagnostic.phoreticPct >= 3
                ? "text-red-600"
                : result.diagnostic.phoreticPct >= 2
                ? "text-amber-600"
                : "text-emerald-600"
            )}
          >
            {result.diagnostic.phoreticPct.toFixed(1)}%
          </div>
          <div className="text-xs text-muted-foreground">
            {result.diagnostic.initialPhoreticMites} on bees · {result.diagnostic.initialBroodMites} in brood
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Highest Mite Level ({days}d)</div>
          <div
            className={cn(
              "text-xl sm:text-2xl font-bold tabular-nums",
              result.peakWashLoadPct >= 5
                ? "text-red-600"
                : result.peakWashLoadPct >= 3
                ? "text-amber-600"
                : "text-emerald-600"
            )}
          >
            {result.peakWashLoadPct.toFixed(1)}%
          </div>
          <div className="text-xs text-muted-foreground">
            {result.daysToActionThreshold !== null
              ? `Needs treatment by Day ${result.daysToActionThreshold}`
              : "Stays in the safe zone (under 3%)"}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Hive Survival &amp; Virus Risk</div>
          <div
            className={cn(
              "text-xl sm:text-2xl font-bold tabular-nums",
              result.colonySurvives ? "text-emerald-600" : "text-red-600"
            )}
          >
            {result.colonySurvives ? "Safe & Strong" : `At Risk (Day ${result.daysToCollapse})`}
          </div>
          <div className="text-xs text-muted-foreground">
            Wing virus risk {result.peakDwvPrevalencePct}% · {result.finalAdultBees.toLocaleString()} bees
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
          <div className="text-xs text-muted-foreground">Pollination Ready?</div>
          <div
            className={cn(
              "text-xl sm:text-2xl font-bold",
              result.pollinationReadyAtEnd ? "text-emerald-600" : "text-amber-600"
            )}
          >
            {result.pollinationReadyAtEnd ? "Yes — Ready" : "Not Yet"}
          </div>
          <div className="text-xs text-muted-foreground">
            Needs under 2% mites &amp; strong colony
          </div>
        </div>
      </div>

      {/* Treatment Safety Warnings (only shown if triggered) */}
      {result.safetyWarnings.length > 0 && (
        <div className="space-y-2">
          {result.safetyWarnings.map((w, idx) => (
            <div
              key={`${w.treatmentId}-${idx}`}
              className={cn(
                "rounded-xl border p-3.5 flex items-start gap-2.5 text-xs sm:text-sm",
                w.severity === "critical"
                  ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              )}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>{w.treatmentName} (Day {w.day}):</strong> {w.message}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mobile-First Segmented Tabs */}
      <div className="border-b border-border flex gap-1 overflow-x-auto">
        {[
          { id: "simulation" as const, label: "Forecast Charts", Icon: Activity },
          { id: "colony" as const, label: "Hive & Mite Test", Icon: SlidersHorizontal },
          { id: "treatments" as const, label: `Treatments (${treatments.length})`, Icon: Syringe },
          { id: "compare" as const, label: "Compare Plans", Icon: GitCompare },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={cn(
              "h-10 px-3.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 -mb-px shrink-0 transition-colors",
              activeTab === id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Simulation Charts */}
      {activeTab === "simulation" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Mite Level Over Time (Best to Worst Case)
              </h3>
              <p className="text-xs text-muted-foreground">
                Red 3% line = time to treat · Shaded band shows normal weather &amp; brood variation
              </p>
            </div>
            <div className="h-[270px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <ReferenceLine y={3} stroke="#ef4444" strokeDasharray="4 4" label={{ value: "3% Treat", fontSize: 10, fill: "#ef4444" }} />
                  <Area type="monotone" dataKey="loadP90" name="Worst Case" stroke="none" fill="#f59e0b" fillOpacity={0.16} />
                  <Area type="monotone" dataKey="washLoadPct" name="Expected Mite %" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.22} strokeWidth={2.5} />
                  <Area type="monotone" dataKey="loadP10" name="Best Case" stroke="none" fill="hsl(var(--card))" fillOpacity={0.6} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Where Mites Are: On Bees vs. Hidden in Sealed Brood
              </h3>
              <p className="text-xs text-muted-foreground">
                Oxalic acid only kills mites on adult bees — mites inside wax cells stay protected until they hatch
              </p>
            </div>
            <div className="h-[270px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="broodMites" stackId="1" name="Hidden in Sealed Brood" stroke="#ef4444" fill="#ef4444" fillOpacity={0.28} />
                  <Area type="monotone" dataKey="phoreticMites" stackId="1" name="On Adult Bees" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.28} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-2 lg:col-span-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Bee Colony Size vs. Deformed Wing Virus Risk (%)
              </h3>
              <p className="text-xs text-muted-foreground">
                High mites spread wing virus that cuts bee lifespan in half — treat early before bees die off
              </p>
            </div>
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <Line yAxisId="left" type="monotone" dataKey="adultBees" name="Adult Bees" stroke="#10b981" strokeWidth={2.5} dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="dwvPrevalencePct" name="Wing Virus Risk %" stroke="#dc2626" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: COLOSS Diagnostics & Colony Parameters */}
      {activeTab === "colony" && (
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-semibold text-muted-foreground">How You Checked for Mites</span>
              <select
                value={diagnosticMethod}
                onChange={(e) => setDiagnosticMethod(e.target.value as DiagnosticMethod)}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="alcohol_wash_300">Alcohol / Soap Wash (300 bees)</option>
                <option value="sugar_roll_300">Powdered Sugar Shake (300 bees)</option>
                <option value="sticky_board_24h">24-Hour Sticky Board Drop</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-muted-foreground">
                Mites Counted ({diagnosticCount} = {result.diagnostic.phoreticPct}% level)
              </span>
              <input
                type="number"
                min={0}
                max={120}
                value={diagnosticCount}
                onChange={(e) => setDiagnosticCount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-muted-foreground">Honeybee Subspecies / Stock</span>
              <select
                value={subspecies}
                onChange={(e) => setSubspecies(e.target.value as BeeSubspecies)}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              >
                {Object.values(SUBSPECIES_PROFILES).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between font-semibold text-muted-foreground">
                <span>Brood Rearing Intensity</span>
                <span className="font-mono text-foreground">{Math.round(broodIntensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={broodIntensity}
                onChange={(e) => setBroodIntensity(Number(e.target.value))}
                className="w-full h-2 accent-primary"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between font-semibold text-muted-foreground">
                <span>Drone Brood Share</span>
                <span className="font-mono text-foreground">{droneBroodPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={1}
                value={droneBroodPct}
                onChange={(e) => setDroneBroodPct(Number(e.target.value))}
                className="w-full h-2 accent-primary"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between font-semibold text-muted-foreground">
                <span>External Drift / Robbing</span>
                <span className="font-mono text-foreground">{immigrationMitesPerDay} mites/d</span>
              </div>
              <input
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={immigrationMitesPerDay}
                onChange={(e) => setImmigrationMitesPerDay(Number(e.target.value))}
                className="w-full h-2 accent-primary"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between font-semibold text-muted-foreground">
                <span>Ambient Temperature</span>
                <span className="font-mono text-foreground">{ambientTempC}°C</span>
              </div>
              <input
                type="range"
                min={5}
                max={40}
                step={1}
                value={ambientTempC}
                onChange={(e) => setAmbientTempC(Number(e.target.value))}
                className="w-full h-2 accent-primary"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-muted-foreground">Starting Adult Bees / Horizon</span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={6000}
                  max={60000}
                  step={2000}
                  value={initialAdultBees}
                  onChange={(e) => setInitialAdultBees(Math.max(6000, Number(e.target.value) || 20000))}
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                />
                <input
                  type="number"
                  min={60}
                  max={365}
                  step={30}
                  value={days}
                  onChange={(e) => setDays(Math.min(365, Math.max(60, Number(e.target.value) || 180)))}
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                />
              </div>
            </label>

            <div className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-3.5 py-2.5">
              <div>
                <div className="text-sm font-semibold text-foreground">Honey Supers On</div>
                <div className="text-xs text-muted-foreground">Enforces super-safe miticide rules</div>
              </div>
              <input
                type="checkbox"
                checked={honeySupersOn}
                onChange={(e) => setHoneySupersOn(e.target.checked)}
                className="w-5 h-5 accent-primary"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground pt-2 border-t border-border">
            {SUBSPECIES_PROFILES[subspecies].notes}
          </p>
        </div>
      )}

      {/* TAB 3: IPM Treatment Schedule */}
      {activeTab === "treatments" && (
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Planned Treatments</h3>
              <p className="text-xs text-muted-foreground">
                We check temperature safety, honey super safety, and whether the treatment reaches mites inside brood
              </p>
            </div>
            <button
              type="button"
              onClick={addTreatment}
              className="h-10 px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>

          {treatments.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-border text-sm text-muted-foreground text-center">
              No treatments scheduled (Untreated Control). Tap <strong>Add</strong> to test an IPM protocol.
            </div>
          ) : (
            <div className="space-y-3">
              {treatments.map((tr) => {
                const spec = TREATMENT_LIBRARY[tr.type];
                return (
                  <div
                    key={tr.id}
                    className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <select
                        value={tr.type}
                        onChange={(e) => updateTreatment(tr.id, { type: e.target.value as TreatmentTypeId })}
                        className="flex-1 h-10 rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground"
                      >
                        {Object.values(TREATMENT_LIBRARY).map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.name}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>Day</span>
                          <input
                            type="number"
                            min={1}
                            max={days - 1}
                            value={tr.day}
                            onChange={(e) => updateTreatment(tr.id, { day: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-20 h-10 rounded-xl border border-border bg-background px-2.5 text-sm text-foreground"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => removeTreatment(tr.id)}
                          aria-label="Remove treatment"
                          className="w-10 h-10 rounded-xl border border-border hover:bg-destructive/10 hover:text-destructive flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                      <span>Kills mites on bees: <strong className="text-foreground">{spec.phoreticEfficacyPct}%</strong></span>
                      <span>· Reaches sealed brood: <strong className="text-foreground">{spec.broodPenetrationPct}%</strong></span>
                      <span>· Safe temp: <strong className="text-foreground">{spec.minTempC}–{spec.maxTempC}°C</strong></span>
                      <span>· Honey supers: <strong className={spec.honeySuperSafe ? "text-emerald-600" : "text-red-600"}>{spec.honeySuperSafe ? "Safe" : "Remove first"}</strong></span>
                    </div>
                    <p className="text-xs text-muted-foreground">{spec.notes}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Strategy Comparison */}
      {activeTab === "compare" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {strategyComparison.map(({ id, name, description, treatments: stratT, sim }) => (
            <div
              key={id}
              className="rounded-2xl border border-border bg-card p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">{name}</h3>
                  <span
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[11px] font-semibold",
                      sim.colonySurvives
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "bg-red-500/10 text-red-700 dark:text-red-300"
                    )}
                  >
                    {sim.colonySurvives ? "Survives" : `Collapse Day ${sim.daysToCollapse}`}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-muted/30 border border-border">
                  <div className="text-muted-foreground">Peak Wash</div>
                  <div className="font-bold text-foreground">{sim.peakWashLoadPct}%</div>
                </div>
                <div className="p-2.5 rounded-xl bg-muted/30 border border-border">
                  <div className="text-muted-foreground">Peak DWV</div>
                  <div className="font-bold text-foreground">{sim.peakDwvPrevalencePct}%</div>
                </div>
                <div className="p-2.5 rounded-xl bg-muted/30 border border-border">
                  <div className="text-muted-foreground">End Bees</div>
                  <div className="font-bold text-foreground">{(sim.finalAdultBees / 1000).toFixed(1)}k</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setTreatments(stratT.map((t) => ({ ...t })));
                  setActiveTab("simulation");
                  toast.success(`Loaded "${name}" into simulator`);
                }}
                className="w-full h-10 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                Apply Strategy to Simulator
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 z-50 bg-background/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-card border border-border rounded-2xl w-full max-w-6xl shadow-2xl p-4 sm:p-6 overflow-y-auto max-h-[92vh] my-auto">
        {content}
      </div>
    </div>
  );
}
