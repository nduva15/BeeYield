import { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, AlertTriangle, Microscope, Camera, Radio } from "lucide-react";
import {
  evaluateColonyHealthGate,
  subscribeColonyHealthGate,
  type ColonyHealthGateResult,
} from "@/lib/colony-health-pollination-gate";

interface Props {
  iotBroodTempC?: number | null;
  iotDevicesSynced?: number;
  onTabChange?: (tab: string, message?: string) => void;
  compact?: boolean;
}

export function ColonyHealthPollinationGateCard({
  iotBroodTempC = null,
  iotDevicesSynced = 0,
  onTabChange,
  compact = false,
}: Props) {
  const [gate, setGate] = useState<ColonyHealthGateResult>(() =>
    evaluateColonyHealthGate({ iotBroodTempC, iotDevicesSynced })
  );

  useEffect(() => {
    const refresh = () =>
      setGate(evaluateColonyHealthGate({ iotBroodTempC, iotDevicesSynced }));
    refresh();
    return subscribeColonyHealthGate(refresh);
  }, [iotBroodTempC, iotDevicesSynced]);

  const tone =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? "border-emerald-200 dark:border-emerald-500/35 bg-white dark:bg-card shadow-xs border-l-4 border-l-[#1B9157]"
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? "border-amber-200 dark:border-amber-500/40 bg-white dark:bg-card shadow-xs border-l-4 border-l-amber-500"
        : "border-rose-200 dark:border-rose-500/45 bg-white dark:bg-card shadow-xs border-l-4 border-l-rose-500";

  const accentBadge =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30"
        : "bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30";

  const iconColor =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? "text-[#1B9157]"
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? "text-amber-600"
        : "text-rose-600";

  const Icon =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? ShieldCheck
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? AlertTriangle
        : ShieldAlert;

  return (
    <div className={`rounded-2xl border p-4 ${tone} space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
          <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
          <span>Healthy Bees = Healthy Pollination: {gate.gradeLabel}</span>
          <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-mono font-semibold ${accentBadge}`}>
            η_health = {gate.healthMultiplier} ({gate.effectiveForcePct}% force)
          </span>
        </div>
        {onTabChange && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onTabChange("varroa-simulator")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background text-foreground hover:border-emerald-500/50 hover:bg-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Microscope className="w-3.5 h-3.5 text-amber-600" />
              Varroa ({gate.varroaLoadPct}%)
            </button>
            <button
              type="button"
              onClick={() => onTabChange("beevision-lab")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background text-foreground hover:border-emerald-500/50 hover:bg-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-600" />
              FrameSense ({gate.frameSense.avgBroodAreaPct !== null ? `${gate.frameSense.avgBroodAreaPct}% brood` : "Scan"})
            </button>
            {gate.iotDevicesSynced > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                <Radio className="w-3.5 h-3.5 text-emerald-600" />
                {gate.iotDevicesSynced} IoT
                {gate.iotBroodTempC !== null ? ` · ${gate.iotBroodTempC.toFixed(1)}°C` : ""}
              </span>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <p className="text-xs text-muted-foreground leading-relaxed">
          {gate.customerGuaranteeNote} {gate.actionItems[0]}
        </p>
      )}
    </div>
  );
}
