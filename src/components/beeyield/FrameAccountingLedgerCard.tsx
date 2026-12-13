import React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Layers,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { FrameAccountingLedger } from "@/lib/pollinationCalculations";

export interface FrameAccountingLedgerCardProps {
  ledger: FrameAccountingLedger;
  targetFpa: number;
  totalAcres: number;
  /** Optional callback allowing the beekeeper to adjust per-hive Bee or Brood frame counts */
  onAdjustHiveFrames?: (hiveId: string, field: "beeFrames" | "broodFrames", delta: number) => void;
}

export const FrameAccountingLedgerCard: React.FC<FrameAccountingLedgerCardProps> = ({
  ledger,
  targetFpa,
  totalAcres,
  onAdjustHiveFrames,
}) => {
  if (!ledger.hasData) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-foreground">
              Per-Hive Frame-by-Frame Accounting (Frames Per Acre Model)
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
            <WifiOff className="w-3 h-3" />
            No IoT · No Frame Data
          </span>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Every frame in every hive (adult bee frames, brood frames driving pollen demand, food stores, and empty frames) is accounted for once IoT hive sensors are connected. Connect an ApiSense or PLIP device to populate live frame-level FPA accounting.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Accounted Bee Frames</div>
            <div className="text-base font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Brood Frames (Pollen)</div>
            <div className="text-base font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Effective FPA</div>
            <div className="text-base font-bold text-foreground">—</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Target Total Frames</div>
            <div className="text-base font-bold text-foreground">
              {totalAcres > 0 ? `${ledger.targetTotalFrames} fr` : "—"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const fpaMet = ledger.effectiveFpa >= targetFpa;

  return (
    <div className="rounded-2xl border border-emerald-500/25 bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-foreground">
              Per-Hive Frame-by-Frame Accounting (Frames Per Acre Model)
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Every frame across {ledger.hiveCount} IoT-synced hive{ledger.hiveCount === 1 ? "" : "s"} accounted for · Grade-A standard ≥ 8 bee frames &amp; ≥ 4 brood frames (Delaplane &amp; Mayer 2000)
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${
            fpaMet
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
              : "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30"
          }`}
        >
          {fpaMet ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
          {fpaMet
            ? `FPA Target Met (+${Math.abs(ledger.frameSurplusOrDeficit)} fr surplus)`
            : `${Math.abs(ledger.frameSurplusOrDeficit)} Effective Frames Short`}
        </span>
      </div>

      {/* Top 5 Frame Accounting Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <div className="rounded-xl border border-border bg-muted/20 p-3">
          <div className="text-[11px] text-muted-foreground">Accounted Bee Frames</div>
          <div className="text-lg font-bold text-foreground">
            {ledger.totalBeeFrames}
            <span className="text-[11px] font-normal text-muted-foreground"> / {ledger.totalBoxCapacityFrames} slots</span>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/20 p-3">
          <div className="text-[11px] text-muted-foreground">Brood Frames (Pollen)</div>
          <div className="text-lg font-bold text-amber-600">
            {ledger.totalBroodFrames}
            <span className="text-[11px] font-normal text-muted-foreground"> fr</span>
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
          <div className="text-[11px] text-muted-foreground">Effective Pollinating</div>
          <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
            {ledger.totalEffectivePollinatingFrames}
            <span className="text-[11px] font-normal text-muted-foreground"> fr</span>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/20 p-3">
          <div className="text-[11px] text-muted-foreground">Effective FPA / Target</div>
          <div className="text-lg font-bold text-foreground">
            {ledger.effectiveFpa}
            <span className="text-[11px] font-normal text-muted-foreground"> / {targetFpa} FPA</span>
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
          <div className="text-[11px] text-muted-foreground flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-emerald-600" />
            FPA Benefit
          </div>
          <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
            {ledger.equivalentBoxesSavedVsWeak > 0
              ? `${ledger.equivalentBoxesSavedVsWeak} fewer boxes`
              : `${ledger.gradeAHives}/${ledger.hiveCount} Grade-A`}
          </div>
        </div>
      </div>

      {/* Per-Hive Frame Inventory Table */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Hive</th>
              <th className="px-3 py-2.5 font-semibold">Box Slots</th>
              <th className="px-3 py-2.5 font-semibold">Bee Frames</th>
              <th className="px-3 py-2.5 font-semibold">Brood Frames</th>
              <th className="px-3 py-2.5 font-semibold">Food</th>
              <th className="px-3 py-2.5 font-semibold">Empty</th>
              <th className="px-3 py-2.5 font-semibold">IoT Health</th>
              <th className="px-3 py-2.5 font-semibold">Eff. Frames</th>
              <th className="px-3 py-2.5 font-semibold">Grade</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {ledger.perHiveRows.map((row) => (
              <tr key={row.hiveId} className="hover:bg-muted/20">
                <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                  {row.hiveName}
                </td>
                <td className="px-3 py-2 text-muted-foreground tabular-nums">{row.boxCapacityFrames}</td>
                <td className="px-3 py-2 tabular-nums">
                  <div className="inline-flex items-center gap-1.5">
                    {onAdjustHiveFrames && (
                      <button
                        type="button"
                        onClick={() => onAdjustHiveFrames(row.hiveId, "beeFrames", -1)}
                        className="w-5 h-5 rounded border border-border hover:bg-muted flex items-center justify-center"
                        aria-label={`Decrease bee frames for ${row.hiveName}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    )}
                    <span className="font-bold text-foreground w-5 text-center">{row.beeFrames}</span>
                    {onAdjustHiveFrames && (
                      <button
                        type="button"
                        onClick={() => onAdjustHiveFrames(row.hiveId, "beeFrames", 1)}
                        className="w-5 h-5 rounded border border-border hover:bg-muted flex items-center justify-center"
                        aria-label={`Increase bee frames for ${row.hiveName}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  <div className="inline-flex items-center gap-1.5">
                    {onAdjustHiveFrames && (
                      <button
                        type="button"
                        onClick={() => onAdjustHiveFrames(row.hiveId, "broodFrames", -1)}
                        className="w-5 h-5 rounded border border-border hover:bg-muted flex items-center justify-center"
                        aria-label={`Decrease brood frames for ${row.hiveName}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    )}
                    <span className="font-bold text-amber-600 w-5 text-center">{row.broodFrames}</span>
                    {onAdjustHiveFrames && (
                      <button
                        type="button"
                        onClick={() => onAdjustHiveFrames(row.hiveId, "broodFrames", 1)}
                        className="w-5 h-5 rounded border border-border hover:bg-muted flex items-center justify-center"
                        aria-label={`Increase brood frames for ${row.hiveName}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 text-muted-foreground tabular-nums">{row.foodFrames}</td>
                <td className="px-3 py-2 text-muted-foreground tabular-nums">{row.emptyFrames}</td>
                <td className="px-3 py-2 tabular-nums">
                  {row.healthScore !== null ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck className="w-3 h-3" />
                      {row.healthScore}%
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2 font-bold text-foreground tabular-nums">
                  {row.effectivePollinatingFrames}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      row.grade === "Grade A"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : row.grade === "Grade B"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {row.grade}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/30 font-bold text-foreground border-t border-border">
            <tr>
              <td className="px-3 py-2">Total ({ledger.hiveCount} Hives)</td>
              <td className="px-3 py-2 tabular-nums">{ledger.totalBoxCapacityFrames}</td>
              <td className="px-3 py-2 tabular-nums">{ledger.totalBeeFrames}</td>
              <td className="px-3 py-2 text-amber-600 tabular-nums">{ledger.totalBroodFrames}</td>
              <td className="px-3 py-2 tabular-nums">{ledger.totalFoodFrames}</td>
              <td className="px-3 py-2 tabular-nums">{ledger.totalEmptyFrames}</td>
              <td className="px-3 py-2 text-muted-foreground text-[11px]">IoT Synced</td>
              <td className="px-3 py-2 text-emerald-700 dark:text-emerald-300 tabular-nums">
                {ledger.totalEffectivePollinatingFrames}
              </td>
              <td className="px-3 py-2 text-[11px]">
                {ledger.gradeAHives}A / {ledger.belowGradeHives} below
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
