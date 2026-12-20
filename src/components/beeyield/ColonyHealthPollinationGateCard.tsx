import { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, AlertTriangle, Microscope, Camera, Radio } from "lucide-react";
import {
  evaluateColonyHealthGate,
  subscribeColonyHealthGate,
  type ColonyHealthGateResult,
} from "@/lib/colony-health-pollination-gate";
import { useViewMode } from "@/contexts/ViewModeContext";
import { useLanguage } from "@/contexts/LanguageContext";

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
  const { isFieldView } = useViewMode();
  const { language } = useLanguage();
  const isSw = (language || "").toLowerCase().startsWith("sw");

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

  const plainReadinessHeadline =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? isSw
        ? "Mizinga Iko Tayari kwa Uchavushaji"
        : "Pollination Ready — Strong, Healthy Colonies"
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? isSw
          ? "Kagua & Tibu Kabla ya Kupeleka Shambani"
          : "Check & Treat Before Farm Delivery"
        : isSw
          ? "Zuia — Tibu Kundi Kwanza Kabla ya Uchavushaji"
          : "Hold Delivery — Treat Colony First";

  const plainStrengthBadge =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? isSw
        ? `Nguvu ya uchavushaji: ${gate.effectiveForcePct}% (Nzuri)`
        : `Pollination strength: ${gate.effectiveForcePct}% (Ready)`
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? isSw
          ? `Nguvu ya uchavushaji: ${gate.effectiveForcePct}% (Inahitaji uangalizi)`
          : `Pollination strength: ${gate.effectiveForcePct}% (Needs check)`
        : isSw
          ? `Nguvu ya uchavushaji: ${gate.effectiveForcePct}% (Dhaifu)`
          : `Pollination strength: ${gate.effectiveForcePct}% (Hold)`;

  const plainMiteLabel =
    gate.varroaStatus === "critical"
      ? isSw
        ? `Varroa: Juu (${gate.varroaLoadPct}%)`
        : `Mites: High (${gate.varroaLoadPct}%)`
      : gate.varroaStatus === "warning"
        ? isSw
          ? `Varroa: Angalia (${gate.varroaLoadPct}%)`
          : `Mites: Watch (${gate.varroaLoadPct}%)`
        : isSw
          ? `Varroa: Salama (${gate.varroaLoadPct}%)`
          : `Mites: Low (${gate.varroaLoadPct}%)`;

  const plainSummaryNote =
    gate.certificationGrade === "GRADE_A_CERTIFIED"
      ? isSw
        ? "Kundi lina kiwango salama cha wadudu wa Varroa na nguvu nzuri ya uchavushaji wa mazao."
        : "Colonies are healthy with low mite levels and ready to deliver strong crop pollination."
      : gate.certificationGrade === "TREAT_BEFORE_DEPLOY"
        ? isSw
          ? "Kuna dalili za wastani za msongo au wadudu — fanya ukaguzi wa fremu na Varroa kabla ya kupeleka mizinga shambani."
          : "Complete a quick Varroa check and brood-frame photo before moving colonies to a farm."
        : isSw
          ? "Usipeleke mizinga hii kwa mkulima bado — tibu wadudu wa Varroa na kagua nguvu ya mabuu kwanza."
          : "Keep these hives in your home yard until mite levels drop and brood strength recovers.";

  return (
    <div className={`rounded-2xl border p-4 ${tone} space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
          <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
          <span>
            {isFieldView
              ? plainReadinessHeadline
              : `Healthy Bees = Healthy Pollination: ${gate.gradeLabel}`}
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
              isFieldView ? "" : "font-mono"
            } ${accentBadge}`}
          >
            {isFieldView
              ? plainStrengthBadge
              : `η_health = ${gate.healthMultiplier} (${gate.effectiveForcePct}% force)`}
          </span>
        </div>
        {onTabChange && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onTabChange("varroa-simulator")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background text-foreground hover:border-emerald-500/50 hover:bg-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Microscope className="w-3.5 h-3.5 text-amber-600" />
              {isFieldView ? plainMiteLabel : `Varroa (${gate.varroaLoadPct}%)`}
            </button>
            <button
              type="button"
              onClick={() => onTabChange("beevision-lab")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-neutral-50 dark:bg-background text-foreground hover:border-emerald-500/50 hover:bg-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-600" />
              {isFieldView
                ? gate.frameSense.avgBroodAreaPct !== null
                  ? isSw
                    ? `Mabuu: ${gate.frameSense.avgBroodAreaPct}%`
                    : `Brood photo: ${gate.frameSense.avgBroodAreaPct}%`
                  : isSw
                    ? "Piga Picha ya Fremu"
                    : "Check Brood Photo"
                : `FrameSense (${gate.frameSense.avgBroodAreaPct !== null ? `${gate.frameSense.avgBroodAreaPct}% brood` : "Scan"})`}
            </button>
            {gate.iotDevicesSynced > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                <Radio className="w-3.5 h-3.5 text-emerald-600" />
                {isFieldView
                  ? `${gate.iotDevicesSynced} ${isSw ? "Sensa" : gate.iotDevicesSynced === 1 ? "Sensor" : "Sensors"}${gate.iotBroodTempC !== null ? ` · ${gate.iotBroodTempC.toFixed(1)}°C` : ""}`
                  : `${gate.iotDevicesSynced} IoT${gate.iotBroodTempC !== null ? ` · ${gate.iotBroodTempC.toFixed(1)}°C` : ""}`}
              </span>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <p className="text-xs text-muted-foreground leading-relaxed">
          {isFieldView
            ? plainSummaryNote
            : `${gate.customerGuaranteeNote} ${gate.actionItems[0]}`}
        </p>
      )}
    </div>
  );
}
