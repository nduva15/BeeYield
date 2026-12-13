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
      ? "border-emerald-500/35 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200"
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
        : "border-rose-500/45 bg-rose-500/10 text-rose-900 dark:text-rose-200";

  const Icon =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? ShieldCheck
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? AlertTriangle
        : ShieldAlert;

  return (
    <div className={`rounded-2xl border p-3.5 ${tone} space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold">
          <Icon className="w-4 h-4 shrink-0" />
          <span>Healthy Bees = Healthy Pollination: {gate.gradeLabel}</span>
          <span className="px-2 py-0.5 rounded-full bg-background/70 border border-current/20 text-[10px] font-mono">
            η_health = {gate.healthMultiplier} ({gate.effectiveForcePct}% force)
          </span>
        </div>
        {onTabChange && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onTabChange("varroa-simulator")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background/90 text-foreground hover:border-emerald-500/50 text-[11px] font-semibold"
            >
              <Microscope className="w-3 h-3 text-amber-600" />
              Varroa ({gate.varroaLoadPct}%)
            </button>
            <button
              type="button"
              onClick={() => onTabChange("beevision-lab")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background/90 text-foreground hover:border-emerald-500/50 text-[11px] font-semibold"
            >
              <Camera className="w-3 h-3 text-emerald-600" />
              FrameSense ({gate.frameSense.avgBroodAreaPct !== null ? `${gate.frameSense.avgBroodAreaPct}% brood` : "Scan"})
            </button>
            {gate.iotDevicesSynced > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-background/80 border border-border text-[11px] text-foreground font-medium">
                <Radio className="w-3 h-3 text-emerald-600" />
                {gate.iotDevicesSynced} IoT
                {gate.iotBroodTempC !== null ? ` · ${gate.iotBroodTempC.toFixed(1)}°C` : ""}
              </span>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <p className="text-[11px] opacity-90 leading-relaxed">
          {gate.customerGuaranteeNote} {gate.actionItems[0]}
        </p>
      )}
    </div>
  );
}
