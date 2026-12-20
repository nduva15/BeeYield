import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Crown,
  FolderGit2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import {
  fetchSwarmGovernance,
  getStaticSwarmGovernanceTopology,
  type SwarmGovernanceTopology,
} from "@/lib/swarm-governance";

export function SwarmGovernancePanel() {
  const [topology, setTopology] = useState<SwarmGovernanceTopology>(() =>
    getStaticSwarmGovernanceTopology(),
  );
  const [source, setSource] = useState<"live_api" | "static_fallback">("static_fallback");
  const [loading, setLoading] = useState(false);

  const loadTopology = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchSwarmGovernance(signal);
      if (!signal?.aborted) {
        setTopology(res.topology);
        setSource(res.source);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTopology(controller.signal);
    return () => controller.abort();
  }, [loadTopology]);

  const { overall_supervisor: overall, swarms, invariants, latest_oversight_report: report } =
    topology;

  return (
    <div
      className="rounded-2xl border border-border bg-card p-6 space-y-5"
      data-testid="swarm-governance-panel"
    >
      {/* Header & Invariant Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Users className="w-4 h-4 text-honey" />
            <h3 className="font-sans text-base font-bold text-foreground">
              Engineering Swarm &amp; Supervisor Governance
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                invariants.valid
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
                  : "bg-red-500/10 text-red-500 border-red-500/25"
              }`}
            >
              {invariants.valid ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              {invariants.valid
                ? `Invariants Verified (${invariants.swarms_checked} Swarms · ${invariants.unique_owned_files} Disjoint Files)`
                : `${invariants.violations.length} Invariant Violation(s)`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Per-edit autonomous swarms with mid-level and senior roles, Swarm Supervisors, Swarm
            Assistants, and an Overall Supervisor overseeing cross-swarm integrity.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs px-2.5 py-1 rounded-lg border border-border bg-background text-muted-foreground">
            {source === "live_api" ? "Live API" : "Verified Parity"}
          </span>
          <button
            type="button"
            onClick={() => void loadTopology()}
            disabled={loading}
            className="h-8 px-3 rounded-lg border border-border bg-background hover:border-honey/50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-honey ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Overall Supervisor Banner */}
      <div className="rounded-xl border border-honey/30 bg-honey/5 p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-honey/15 text-honey border border-honey/30 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-foreground">{overall.name}</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-honey/15 text-honey border border-honey/25">
                  {overall.title}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{overall.mandate}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs font-semibold text-muted-foreground mr-1">Powers:</span>
          {overall.powers.map((power) => (
            <span
              key={power}
              className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold uppercase tracking-wide bg-background border border-honey/30 text-foreground"
            >
              {power}
            </span>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            {report.senior_specialists} Senior · {report.mid_specialists} Mid-Level Specialists
          </span>
        </div>
      </div>

      {/* Per-Swarm Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {swarms.map((swarm) => (
          <div
            key={swarm.swarm_id}
            className="rounded-xl border border-border bg-background/50 p-4 space-y-3 hover:border-honey/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold text-honey">{swarm.swarm_id}</span>
                  <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    {swarm.status}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-foreground mt-1">{swarm.edit_scope}</h4>
              </div>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                <FolderGit2 className="w-3.5 h-3.5 text-honey" />
                {swarm.owned_files.length} files
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-lg border border-border/70 bg-card/70 space-y-0.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-honey flex items-center gap-1">
                  <UserCheck className="w-3 h-3" /> Swarm Supervisor
                </div>
                <div className="font-semibold text-foreground">{swarm.supervisor.title}</div>
                <div className="text-muted-foreground line-clamp-2">{swarm.supervisor.charter}</div>
              </div>

              <div className="p-2.5 rounded-lg border border-border/70 bg-card/70 space-y-0.5">
                <div className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                  Swarm Assistant
                </div>
                <div className="font-semibold text-foreground">{swarm.assistant.title}</div>
                <div className="text-muted-foreground line-clamp-2">{swarm.assistant.charter}</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Mid &amp; Senior Specialist Roles ({swarm.specialists.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {swarm.specialists.map((sp) => (
                  <span
                    key={sp.role_id}
                    title={sp.charter}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                      sp.level === "senior"
                        ? "bg-amber-500/10 text-foreground border-amber-500/30"
                        : "bg-muted/50 text-foreground border-border"
                    }`}
                  >
                    <span className="font-semibold">{sp.title}</span>
                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.2 rounded bg-background border border-border text-muted-foreground">
                      {sp.level}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default SwarmGovernancePanel;
