import { API_BASE_URL } from "@/services/api";

export type SupervisorPower = "report" | "hire" | "fire" | "advise" | "oversee";
export type SpecialistLevel = "mid" | "senior";

export interface OverallSupervisorProfile {
  supervisor_id: string;
  name: string;
  title: string;
  powers: SupervisorPower[];
  mandate: string;
  status: string;
}

export interface SwarmRoleCharter {
  role_id: string;
  title: string;
  charter: string;
  level: string;
  status: string;
}

export interface SpecialistRoleCharter extends SwarmRoleCharter {
  level: SpecialistLevel;
}

export interface SwarmAdvisoryRecord {
  advisory_id: string;
  target_swarm_id: string;
  topic: string;
  guidance: string;
  issued_by: string;
  issued_at: string;
}

export interface SwarmUnitGovernance {
  swarm_id: string;
  edit_scope: string;
  owned_files: string[];
  supervisor: SwarmRoleCharter;
  assistant: SwarmRoleCharter;
  specialists: SpecialistRoleCharter[];
  advisories: SwarmAdvisoryRecord[];
  status: string;
}

export interface SwarmInvariantStatus {
  valid: boolean;
  checked_at: string;
  swarms_checked: number;
  unique_owned_files: number;
  overlapping_files: Record<string, string[]>;
  violations: string[];
}

export interface SwarmOversightSummaryRow {
  swarm_id: string;
  edit_scope: string;
  status: string;
  supervisor: string;
  assistant: string;
  active_specialists: number;
  senior_specialists: number;
  mid_specialists: number;
  owned_files_count: number;
  advisories_count: number;
}

export interface SwarmOversightReport {
  report_id: string;
  generated_at: string;
  overall_supervisor: string;
  powers: SupervisorPower[];
  swarms_count: number;
  total_active_specialists: number;
  senior_specialists: number;
  mid_specialists: number;
  hired_events: number;
  fired_events: number;
  audit_events_count: number;
  invariants: SwarmInvariantStatus;
  swarms: SwarmOversightSummaryRow[];
}

export interface SwarmGovernanceTopology {
  status: string;
  overall_supervisor: OverallSupervisorProfile;
  swarms: SwarmUnitGovernance[];
  invariants: SwarmInvariantStatus;
  latest_oversight_report: SwarmOversightReport;
  audit_events_count: number;
}

export interface SwarmGovernanceFetchResult {
  topology: SwarmGovernanceTopology;
  source: "live_api" | "static_fallback";
}

export const OVERALL_SUPERVISOR_STATIC: OverallSupervisorProfile = {
  supervisor_id: "overall-supervisor-01",
  name: "Chief AI & Engineering Supervisor",
  title: "Overall Supervisor of Swarm Supervisors",
  powers: ["report", "hire", "fire", "advise", "oversee"],
  mandate:
    "Reports progress and risks, hires mid/senior specialists, fires or replaces blocked/underperforming roles, advises Swarm Supervisors on architecture and research, and oversees cross-swarm integration and Gate 1 verification.",
  status: "active",
};

export const STATIC_SWARM_UNITS: SwarmUnitGovernance[] = [
  {
    swarm_id: "swarm-r1-models",
    edit_scope: "R1 Sensor, Acoustic & Satellite Models",
    owned_files: [
      "ml/beesound_ai/beesound/calibration_v5.py",
      "ml/fusion/benchmark_sensor_acoustic_satellite.py",
      "ml/fusion/artifacts/sensor_acoustic_satellite_validation.json",
      "api/_acoustic_edge.py",
      "api/_satellite_polygon_grid.py",
      "src/lib/multimodal-colony-fusion.ts",
      "ml/tests/test_sensor_acoustic_satellite_r1.py",
      "api/tests/test_r1_acoustic_satellite_models.py",
    ],
    supervisor: {
      role_id: "r1-supervisor",
      title: "Senior Biological Intelligence Supervisor",
      level: "senior",
      charter:
        "Owns R1 sensor, acoustic, and satellite model integrity, calibration gates, and zero-fabrication compliance.",
      status: "active",
    },
    assistant: {
      role_id: "r1-assistant",
      title: "ML Validation Assistant",
      level: "mid",
      charter:
        "Prepares reproducible calibration fixtures, tracks benchmark JSON artifacts, and verifies cross-modal contracts.",
      status: "active",
    },
    specialists: [
      {
        role_id: "r1-bioacoustics-sr",
        title: "Senior Bioacoustics Researcher",
        level: "senior",
        charter:
          "Maintains EdgeSoundPipelineV5 calibration, Track B Pollination PAM scoring, and acoustic quarantine guards.",
        status: "active",
      },
      {
        role_id: "r1-fusion-sr",
        title: "Senior Multimodal Fusion Engineer",
        level: "senior",
        charter:
          "Owns sensor/acoustic/satellite fusion logic, thermal/weight phenology tracks, and validation benchmarks.",
        status: "active",
      },
      {
        role_id: "r1-satellite-mid",
        title: "Mid-Level Satellite EO Engineer",
        level: "mid",
        charter:
          "Maintains polygon-grid agronomic summaries, core/forage drop-point audits, and cloud-masking guards.",
        status: "active",
      },
    ],
    advisories: [],
    status: "active",
  },
  {
    swarm_id: "swarm-r2-dashboard",
    edit_scope: "R2 BeeYield Dashboard Tools",
    owned_files: [
      "api/_dashboard_command.py",
      "src/lib/dashboardExport.ts",
      "src/pages/BeeCalculatorSuite.tsx",
      "src/components/beeyield/UserHourlyDataHub.tsx",
      "src/components/beeyield/ReportsExportsView.tsx",
      "src/components/beeyield/DashboardCommandPalette.tsx",
      "src/components/beeyield/DashboardHomeView.tsx",
      "api/tests/test_dashboard_command_r2.py",
    ],
    supervisor: {
      role_id: "r2-supervisor",
      title: "Senior Frontend Systems Supervisor",
      level: "senior",
      charter:
        "Owns dashboard UX stability, system diagnostics visibility, export sanitization, and regression-free command navigation.",
      status: "active",
    },
    assistant: {
      role_id: "r2-assistant",
      title: "Dashboard QA Assistant",
      level: "mid",
      charter:
        "Verifies TypeScript parity, CSV formula-injection safety, and optional backend status integration.",
      status: "active",
    },
    specialists: [
      {
        role_id: "r2-react-arch-sr",
        title: "Senior React/Telemetry Architect",
        level: "senior",
        charter:
          "Owns DashboardHomeView live diagnostics, UserHourlyDataHub nectar readiness, and DashboardCommandPalette.",
        status: "active",
      },
      {
        role_id: "r2-export-calc-mid",
        title: "Mid-Level Export & Calculator Engineer",
        level: "mid",
        charter:
          "Maintains finite clamping in BeeCalculatorSuite, safe JSON/CSV export helpers, and offline report fallback.",
        status: "active",
      },
    ],
    advisories: [],
    status: "active",
  },
  {
    swarm_id: "swarm-r3-ceba-vercel",
    edit_scope: "R3 Ceba Hourly Training & Daily Manifest",
    owned_files: [
      "vercel.json",
      "api/_ceba_training_pipeline.py",
      "api/_satellite_hourly.py",
      "supabase/migrations/20261220090000_ceba_hourly_training_manifests.sql",
      "src/components/beeyield/CebaTrainingReportsPanel.tsx",
      "api/tests/test_ceba_hourly_training_vercel.py",
    ],
    supervisor: {
      role_id: "r3-supervisor",
      title: "Senior Cloud & Data Platform Supervisor",
      level: "senior",
      charter:
        "Owns Vercel cron reliability, anti-hallucination training gates, daily SHA-256 manifests, and concise update outputs.",
      status: "active",
    },
    assistant: {
      role_id: "r3-assistant",
      title: "Pipeline Ops Assistant",
      level: "mid",
      charter:
        "Tracks Supabase schema RLS alignment, cold-start read-back tests, and hourly/daily summary formatting.",
      status: "active",
    },
    specialists: [
      {
        role_id: "r3-vercel-sr",
        title: "Senior Serverless/Vercel Backend Engineer",
        level: "senior",
        charter:
          "Maintains pure-stdlib Vercel training endpoints, CRON_SECRET/sole-admin auth, and PII-free summaries.",
        status: "active",
      },
      {
        role_id: "r3-pipeline-mid",
        title: "Mid-Level Data Pipeline & Supabase Engineer",
        level: "mid",
        charter:
          "Owns Supabase REST read/write helpers, RLS migration integrity, and CebaTrainingReportsPanel integration.",
        status: "active",
      },
    ],
    advisories: [],
    status: "active",
  },
  {
    swarm_id: "swarm-r4-team",
    edit_scope: "R4 Timothy Chief AI Officer & CEO Update",
    owned_files: [
      "src/pages/Team.tsx",
      "src/components/beeyield/LeadershipSection.tsx",
      "index.html",
      "public/llms.txt",
      "public/index.md",
      "scripts/generate-geo-seo.mjs",
      "public/llms-full.txt",
      "src/pages/PollinationServices.tsx",
      "src/pages/PrecisionPollination.tsx",
      "src/pages/CropsWePollinate.tsx",
      "src/pages/Diseases.tsx",
      "src/pages/InLandPollinationPlatform.tsx",
      "src/pages/OurStory.tsx",
      "src/components/beeyield/lovable_ai/BeeDiseasesPage.tsx",
      "src/lib/swahili/kamusiDiagnosticsAI.ts",
      "src/lib/esg-report.ts",
      "src/lib/impact-report.ts",
      "src/data/blogPosts.ts",
      "backend/app/api/api_v1/endpoints/company.py",
      "api/tests/test_team_timothy_r4.py",
    ],
    supervisor: {
      role_id: "r4-supervisor",
      title: "Senior Brand & Content Governance Supervisor",
      level: "senior",
      charter:
        "Ensures Timothy Nduva's Chief AI Officer and CEO titles and verbatim Biological Intelligence text remain consistent everywhere.",
      status: "active",
    },
    assistant: {
      role_id: "r4-assistant",
      title: "SEO & Structured-Data Assistant",
      level: "mid",
      charter:
        "Checks JSON-LD, llms.txt/llms-full.txt synchronization, and bilingual Swahili attribution parity.",
      status: "active",
    },
    specialists: [
      {
        role_id: "r4-content-sr",
        title: "Senior Frontend Content Engineer",
        level: "senior",
        charter:
          "Maintains Team, LeadershipSection, OurStory, and report templates with exact leadership copy.",
        status: "active",
      },
      {
        role_id: "r4-geo-seo-mid",
        title: "Mid-Level Schema/GEO-SEO Engineer",
        level: "mid",
        charter:
          "Maintains index.html structured data, GEO-SEO generation scripts, and backend company team endpoint.",
        status: "active",
      },
    ],
    advisories: [],
    status: "active",
  },
  {
    swarm_id: "swarm-r5-governance",
    edit_scope: "R5 Swarm Governance Module, Docs & API Integration",
    owned_files: [
      "api/_swarm_governance.py",
      "api/index.py",
      "src/lib/swarm-governance.ts",
      "src/components/beeyield/SwarmGovernancePanel.tsx",
      "src/components/beeyield/lovable_ai/SettingsPage.tsx",
      "docs/SWARM_SUPERVISOR_GOVERNANCE.md",
      "api/tests/test_swarm_governance.py",
    ],
    supervisor: {
      role_id: "r5-supervisor",
      title: "Senior Platform Governance Supervisor",
      level: "senior",
      charter:
        "Owns Wave 2 integration, swarm invariant verification, Overall Supervisor powers, and governance documentation.",
      status: "active",
    },
    assistant: {
      role_id: "r5-assistant",
      title: "Governance Audit Assistant",
      level: "mid",
      charter:
        "Tracks disjoint ownership audits, API contract parity between Python and TypeScript, and pytest isolation.",
      status: "active",
    },
    specialists: [
      {
        role_id: "r5-dist-sys-sr",
        title: "Senior Distributed Systems Architect",
        level: "senior",
        charter:
          "Designs invariant validation, hire/fire/advise/oversee state transitions, and api/index.py route registration.",
        status: "active",
      },
      {
        role_id: "r5-gov-test-mid",
        title: "Mid-Level Governance & API Test Engineer",
        level: "mid",
        charter:
          "Maintains SwarmGovernancePanel UI integration, sole-admin route concealment, and governance unit/API tests.",
        status: "active",
      },
    ],
    advisories: [],
    status: "active",
  },
];

export function validateStaticSwarmInvariants(
  swarms: SwarmUnitGovernance[] = STATIC_SWARM_UNITS,
  overall: OverallSupervisorProfile = OVERALL_SUPERVISOR_STATIC,
): SwarmInvariantStatus {
  const violations: string[] = [];
  const requiredPowers: SupervisorPower[] = ["report", "hire", "fire", "advise", "oversee"];

  if (overall.status !== "active") {
    violations.push("Overall supervisor must be active.");
  }
  for (const power of requiredPowers) {
    if (!overall.powers.includes(power)) {
      violations.push(`Overall supervisor missing power '${power}'.`);
    }
  }

  const ownersByFile: Record<string, string[]> = {};
  for (const unit of swarms) {
    if (!unit.supervisor || unit.supervisor.status !== "active") {
      violations.push(`Swarm '${unit.swarm_id}' missing active supervisor.`);
    }
    if (!unit.assistant || unit.assistant.status !== "active") {
      violations.push(`Swarm '${unit.swarm_id}' missing active assistant.`);
    }
    const activeSpecs = unit.specialists.filter((sp) => sp.status === "active");
    if (activeSpecs.length < 1) {
      violations.push(`Swarm '${unit.swarm_id}' requires >= 1 active specialist.`);
    }
    for (const sp of unit.specialists) {
      if (sp.level !== "mid" && sp.level !== "senior") {
        violations.push(`Swarm '${unit.swarm_id}' specialist '${sp.role_id}' has invalid level.`);
      }
    }
    for (const filePath of unit.owned_files) {
      const list = ownersByFile[filePath] ?? [];
      list.push(unit.swarm_id);
      ownersByFile[filePath] = list;
    }
  }

  const overlapping: Record<string, string[]> = {};
  for (const [filePath, owners] of Object.entries(ownersByFile)) {
    if (owners.length > 1) {
      overlapping[filePath] = owners;
      violations.push(`Disjoint file violation on '${filePath}' across ${owners.join(", ")}.`);
    }
  }

  return {
    valid: violations.length === 0,
    checked_at: new Date().toISOString(),
    swarms_checked: swarms.length,
    unique_owned_files: Object.keys(ownersByFile).length,
    overlapping_files: overlapping,
    violations,
  };
}

export function getStaticSwarmGovernanceTopology(): SwarmGovernanceTopology {
  const invariants = validateStaticSwarmInvariants(STATIC_SWARM_UNITS, OVERALL_SUPERVISOR_STATIC);
  const swarmSummaries: SwarmOversightSummaryRow[] = STATIC_SWARM_UNITS.map((u) => {
    const activeSpecs = u.specialists.filter((s) => s.status === "active");
    const sr = activeSpecs.filter((s) => s.level === "senior").length;
    const mid = activeSpecs.filter((s) => s.level === "mid").length;
    return {
      swarm_id: u.swarm_id,
      edit_scope: u.edit_scope,
      status: u.status,
      supervisor: u.supervisor.title,
      assistant: u.assistant.title,
      active_specialists: activeSpecs.length,
      senior_specialists: sr,
      mid_specialists: mid,
      owned_files_count: u.owned_files.length,
      advisories_count: u.advisories.length,
    };
  });

  const totalSpecialists = swarmSummaries.reduce((acc, s) => acc + s.active_specialists, 0);
  const seniorCount = swarmSummaries.reduce((acc, s) => acc + s.senior_specialists, 0);
  const midCount = swarmSummaries.reduce((acc, s) => acc + s.mid_specialists, 0);

  return {
    status: invariants.valid ? "active" : "degraded",
    overall_supervisor: OVERALL_SUPERVISOR_STATIC,
    swarms: STATIC_SWARM_UNITS,
    invariants,
    latest_oversight_report: {
      report_id: "gov-report-static-parity",
      generated_at: invariants.checked_at,
      overall_supervisor: OVERALL_SUPERVISOR_STATIC.name,
      powers: [...OVERALL_SUPERVISOR_STATIC.powers],
      swarms_count: STATIC_SWARM_UNITS.length,
      total_active_specialists: totalSpecialists,
      senior_specialists: seniorCount,
      mid_specialists: midCount,
      hired_events: 0,
      fired_events: 0,
      audit_events_count: 0,
      invariants,
      swarms: swarmSummaries,
    },
    audit_events_count: 0,
  };
}

export async function fetchSwarmGovernance(signal?: AbortSignal): Promise<SwarmGovernanceFetchResult> {
  const endpoint = `${API_BASE_URL}/swarms/governance`;
  try {
    const resp = await fetch(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });
    if (resp.ok) {
      const data = (await resp.json()) as Partial<SwarmGovernanceTopology> | null;
      if (
        data &&
        typeof data === "object" &&
        data.overall_supervisor &&
        Array.isArray(data.swarms) &&
        data.invariants
      ) {
        return {
          topology: data as SwarmGovernanceTopology,
          source: "live_api",
        };
      }
    }
  } catch {
    // Graceful static parity fallback when offline or running static preview
  }
  return {
    topology: getStaticSwarmGovernanceTopology(),
    source: "static_fallback",
  };
}
